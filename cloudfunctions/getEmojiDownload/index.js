const cloud = require('wx-server-sdk');
const {
  buildEntitlement,
  consumeDownload,
  downloadCost,
  resolveDownloadCosts,
  refundDownload,
  syncVipMonthQuota,
} = require('./membership');
const { recordPointsLog } = require('./pointsLog');
const { resolveTempUrls } = require('./tempUrlCache');
const {
  normalizeContentType,
  isEmojiType,
  resolveCostKey,
  costKindLabel,
} = require('./contentType');
const { ensureStaticEmojiGifUrl } = require('./ensureGifDownload');
const { getPointsSettings } = require('./pointsSettings');
const { resolvePackDownloadCost } = require('./packIntroPricing');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;

const FALLBACK_ADMINS = ['oOtg0xqcOEHgBAL7u3M7g9S8ln2c'];

function getAdminList() {
  const fromEnv = process.env.ADMIN_OPENIDS || '';
  if (fromEnv.trim()) {
    return fromEnv.split(',').map((s) => s.trim()).filter(Boolean);
  }
  return FALLBACK_ADMINS;
}

/**
 * 下发一张/一段原文件临时链接。
 * 鉴权：本月包月额度 → 购买积分（广告通道关闭）。
 * 先确认原文件可下发，再扣费；相册保存失败可 action=refund 原路退回。
 * 静态表情 PNG：下载前按需转高质量透明 GIF（微信表情包导入），结果缓存到云存储。
 * 不增加 packs.downloadCount（相册保存成功后由 reportDownload 负责）。
 */

async function ensureUser(openid) {
  const ref = db.collection('users').doc(openid);
  try {
    const snap = await ref.get();
    return { ref, data: snap.data || {} };
  } catch (e) {
    // 不抢建 users，避免与 login 见面礼竞态
    return {
      ref,
      data: { openid, points: 0, vipExpireAt: null },
    };
  }
}

function denyGrant(user, cost, kindLabel) {
  const need = Math.max(1, Math.floor(Number(cost) || 1));
  const vipMonthQuota = Math.max(0, Number(user.vipMonthQuota) || 0);
  const points = Math.max(0, Number(user.points) || 0);
  const kind = kindLabel || '原图';
  return {
    ok: false,
    code: 'NO_GRANT',
    message:
      vipMonthQuota + points > 0
        ? `积分不足：${kind}需 ${need} 积分，本月额度 ${vipMonthQuota}、积分 ${points}`
        : '暂无法下载，请兑换包月会员或积分',
    entitlement: buildEntitlement(user),
  };
}

function canAfford(user, cost) {
  const need = Math.max(1, Math.floor(Number(cost) || 1));
  const vipMonthQuota = Math.max(0, Number(user.vipMonthQuota) || 0);
  const points = Math.max(0, Number(user.points) || 0);
  return vipMonthQuota + points >= need;
}

async function handleRefund(openid, event) {
  const fromVip = Number(event.fromVip) || 0;
  const fromPoints = Number(event.fromPoints) || 0;
  const { ref, data: user } = await ensureUser(openid);
  const synced = await syncVipMonthQuota(ref, user, db.serverDate(), db);
  const result = await refundDownload(
    ref,
    synced,
    fromVip,
    fromPoints,
    _,
    db.serverDate(),
  );
  const vip = Math.max(0, Math.floor(Number(fromVip) || 0));
  const pts = Math.max(0, Math.floor(Number(fromPoints) || 0));
  const total = vip + pts;
  if (total > 0) {
    const ent = (result && result.entitlement) || {};
    const balance =
      Math.max(0, Number(ent.points) || 0) +
      Math.max(0, Number(ent.vipMonthQuota) || 0);
    await recordPointsLog(db, {
      openid,
      delta: total,
      balance,
      reason: 'download_refund',
      title: '保存失败退回',
      meta: {
        packId: String(event.packId || '').trim(),
        fromVip: vip,
        fromPoints: pts,
      },
    });
  }
  return result;
}

async function handleChargeTemplate(openid, event) {
  const packId = event.packId;
  const index = Math.floor(Number(event.index));
  const variant = event.variant === 'anim' ? 'anim' : 'static';
  if (!packId || Number.isNaN(index) || index < 0) {
    return { ok: false, code: 'BAD_PARAM', message: '参数错误' };
  }

  const doc = await db.collection('packs').doc(packId).get();
  const pack = doc.data;
  if (!pack || pack.status !== 'published') {
    return { ok: false, code: 'NOT_FOUND', message: '合集不存在' };
  }

  const rawTemplates =
    variant === 'anim'
      ? Array.isArray(pack.emojiAnimTemplates)
        ? pack.emojiAnimTemplates
        : []
      : Array.isArray(pack.emojiTemplates)
        ? pack.emojiTemplates
        : [];
  const tpl = rawTemplates[index];
  if (!tpl || !tpl.bgFileID || !Array.isArray(tpl.textSlots) || !tpl.textSlots.length) {
    return { ok: false, code: 'NO_TEMPLATE', message: '该表情未配置改字模板' };
  }

  const contentType = normalizeContentType(pack.contentType);
  const costKey = resolveCostKey(contentType, variant);
  const kindLabel = costKindLabel(contentType, variant);
  const costMap = await resolveDownloadCosts(db);
  const pointsSettings = await getPointsSettings(db);
  const baseCost = downloadCost(costKey, costMap);

  const { ref, data: user } = await ensureUser(openid);
  const synced = await syncVipMonthQuota(ref, user, db.serverDate(), db);
  const entitlement = buildEntitlement(synced);
  const realAdmin = getAdminList().includes(openid);
  const previewAsUser = realAdmin && !!event.previewAsUser;
  const priced = resolvePackDownloadCost({
    baseCost,
    costKey,
    pack,
    settings: pointsSettings,
    isVip: !!entitlement.isVip,
    isAdmin: realAdmin && !previewAsUser,
  });

  if (!canAfford(synced, priced.cost)) {
    return denyGrant(synced, priced.cost, `改字${kindLabel}`);
  }

  const freshSnap = await ref.get();
  const freshUser = { ...synced, ...(freshSnap.data || {}) };
  const auth = await consumeDownload(
    ref,
    freshUser,
    costKey,
    _,
    db.serverDate(),
    `改字${kindLabel}`,
    costMap,
    priced.cost,
  );
  if (!auth.ok) {
    return auth;
  }

  const fromVip = Math.max(0, Number(auth.fromVip) || 0);
  const fromPoints = Math.max(0, Number(auth.fromPoints) || 0);
  const total = fromVip + fromPoints;
  if (total > 0) {
    const packTitle = String(pack.title || pack.name || '').trim().slice(0, 40);
    const ent = auth.entitlement || {};
    await recordPointsLog(db, {
      openid,
      delta: -total,
      balance:
        Math.max(0, Number(ent.points) || 0) +
        Math.max(0, Number(ent.vipMonthQuota) || 0),
      reason: 'download',
      title: packTitle ? `保存改字「${packTitle}」` : '保存改字表情',
      meta: {
        packId,
        packTitle,
        index,
        variant,
        contentType,
        costKey,
        baseCost: priced.baseCost,
        cost: priced.cost,
        doubled: !!priced.doubled,
        inIntro: !!priced.inIntro,
        fromVip,
        fromPoints,
        template: true,
      },
    });
  }

  return {
    ok: true,
    data: {
      index,
      variant,
      contentType,
      cost: auth.cost,
      fromVip,
      fromPoints,
      grantType: auth.grantType,
      entitlement: auth.entitlement,
    },
  };
}

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();

  if (!OPENID) {
    return { ok: false, code: 'NO_OPENID', message: '请先登录' };
  }

  if (event.action === 'refund') {
    try {
      return await handleRefund(OPENID, event);
    } catch (e) {
      console.error(e);
      return { ok: false, code: 'REFUND_FAIL', message: e.message || '退回积分失败' };
    }
  }

  if (event.action === 'chargeTemplate') {
    try {
      return await handleChargeTemplate(OPENID, event);
    } catch (e) {
      console.error(e);
      return { ok: false, code: 'CHARGE_FAIL', message: e.message || '扣费失败' };
    }
  }

  const packId = event.packId;
  const index = Number(event.index);
  const requestedVariant = event.variant === 'anim' ? 'anim' : 'static';

  if (!packId || Number.isNaN(index) || index < 0) {
    return { ok: false, code: 'BAD_PARAM', message: '参数错误' };
  }

  try {
    const doc = await db.collection('packs').doc(packId).get();
    const pack = doc.data;
    if (!pack || pack.status !== 'published') {
      return { ok: false, code: 'NOT_FOUND', message: '合集不存在' };
    }

    const contentType = normalizeContentType(pack.contentType);
    const emojiOnly = isEmojiType(contentType);
    if (!emojiOnly && requestedVariant === 'anim') {
      return { ok: false, code: 'BAD_PARAM', message: '该合集无动态原图' };
    }
    const variant = emojiOnly ? requestedVariant : 'static';
    const costKey = resolveCostKey(contentType, variant);
    const kindLabel = costKindLabel(contentType, variant);
    const costMap = await resolveDownloadCosts(db);
    const pointsSettings = await getPointsSettings(db);
    const baseCost = downloadCost(costKey, costMap);

    const { ref, data: user } = await ensureUser(OPENID);
    const synced = await syncVipMonthQuota(ref, user, db.serverDate(), db);
    const entitlement = buildEntitlement(synced);
    const realAdmin = getAdminList().includes(OPENID);
    // 管理员「预览普通用户」时按非管理员计价，便于自测翻倍价；非管理员带此标记无效
    const previewAsUser = realAdmin && !!event.previewAsUser;
    const priced = resolvePackDownloadCost({
      baseCost,
      costKey,
      pack,
      settings: pointsSettings,
      isVip: !!entitlement.isVip,
      isAdmin: realAdmin && !previewAsUser,
    });
    if (!canAfford(synced, priced.cost)) {
      return denyGrant(synced, priced.cost, kindLabel);
    }

    const emojiFileIDs = pack.emojiFileIDs || [];
    const emojiAnimFileIDs = pack.emojiAnimFileIDs || [];
    const slotCount = Math.max(emojiFileIDs.length, emojiAnimFileIDs.length);
    if (index >= slotCount) {
      return { ok: false, code: 'OUT_OF_RANGE', message: '原图不存在' };
    }

    let fileID = emojiFileIDs[index];
    if (variant === 'anim') {
      const animId = emojiAnimFileIDs[index];
      if (!animId || !String(animId).trim()) {
        return { ok: false, code: 'NO_ANIM', message: '该张无动态原图' };
      }
      fileID = animId;
    } else if (!fileID || !String(fileID).trim()) {
      return { ok: false, code: 'NO_STATIC', message: '该张无静态原图' };
    }

    // 先确认原图可下发；静态表情 PNG 再按需转 GIF（微信表情包导入需 GIF）
    const urlMap = await resolveTempUrls(cloud, [fileID]);
    let tempUrl = urlMap[fileID] || '';
    if (!tempUrl) {
      return { ok: false, code: 'URL_FAIL', message: '获取下载链接失败' };
    }

    let convertedToGif = false;
    if (emojiOnly && variant === 'static') {
      try {
        const gifRes = await ensureStaticEmojiGifUrl(cloud, db, fileID, tempUrl);
        if (gifRes && gifRes.url) {
          tempUrl = gifRes.url;
          convertedToGif = !!gifRes.converted;
        }
      } catch (gifErr) {
        console.warn('[getEmojiDownload] png→gif', gifErr.message || gifErr);
      }
    }

    const freshSnap = await ref.get();
    const freshUser = { ...synced, ...(freshSnap.data || {}) };
    const auth = await consumeDownload(
      ref,
      freshUser,
      costKey,
      _,
      db.serverDate(),
      kindLabel,
      costMap,
      priced.cost,
    );
    if (!auth.ok) {
      return auth;
    }

    const fromVip = Math.max(0, Number(auth.fromVip) || 0);
    const fromPoints = Math.max(0, Number(auth.fromPoints) || 0);
    const total = fromVip + fromPoints;
    if (total > 0) {
      const packTitle = String(pack.title || pack.name || '').trim().slice(0, 40);
      const ent = auth.entitlement || {};
      await recordPointsLog(db, {
        openid: OPENID,
        delta: -total,
        balance:
          Math.max(0, Number(ent.points) || 0) +
          Math.max(0, Number(ent.vipMonthQuota) || 0),
        reason: 'download',
        title: packTitle ? `保存「${packTitle}」` : '保存原图',
        meta: {
          packId,
          packTitle,
          index,
          variant: emojiOnly ? variant : contentType,
          contentType,
          costKey,
          baseCost: priced.baseCost,
          cost: priced.cost,
          doubled: !!priced.doubled,
          inIntro: !!priced.inIntro,
          fromVip,
          fromPoints,
          convertedToGif,
        },
      });
    }

    const logVariant = emojiOnly ? variant : contentType;

    return {
      ok: true,
      data: {
        url: tempUrl,
        index,
        variant: logVariant,
        contentType,
        mediaKind: contentType === 'video' ? 'video' : 'image',
        convertedToGif,
        cost: auth.cost,
        fromVip: auth.fromVip || 0,
        fromPoints: auth.fromPoints || 0,
        grantType: auth.grantType,
        entitlement: auth.entitlement,
        expiresHint: '临时链接，请尽快保存',
      },
    };
  } catch (e) {
    console.error(e);
    return { ok: false, code: 'DOWNLOAD_FAIL', message: e.message || '下载失败' };
  }
};
