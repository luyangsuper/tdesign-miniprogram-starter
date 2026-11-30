const cloud = require('wx-server-sdk');
const {
  buildEntitlement,
  consumeDownload,
  downloadCost,
  refundDownload,
  syncVipMonthQuota,
} = require('./membership');
const { recordPointsLog } = require('./pointsLog');
const { resolveTempUrls } = require('./tempUrlCache');
const { getPointsSettings, downloadCostsFromSettings } = require('./pointsSettings');
const {
  resolveLibraryCostKey,
  libraryKindLabel,
  isLibraryAnimFormat,
} = require('./contentType');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;
const FALLBACK_ADMINS = ['oOtg0xqcOEHgBAL7u3M7g9S8ln2c'];

const ALLOWED_FORMATS = new Set(['gif', 'webp', 'lottie', 'png', 'svg', 'jpg', 'jpeg']);

function getAdminList() {
  const fromEnv = process.env.ADMIN_OPENIDS || '';
  if (fromEnv.trim()) {
    return fromEnv.split(',').map((s) => s.trim()).filter(Boolean);
  }
  return FALLBACK_ADMINS;
}

function isAdminOpenid(openid) {
  return !!openid && getAdminList().includes(openid);
}

function normalizeFormat(value) {
  const t = String(value || '')
    .trim()
    .toLowerCase();
  if (t === 'json' || t === 'lottie.json') return 'lottie';
  return t;
}

function isHttpUrl(v) {
  return /^https?:\/\//i.test(String(v || '').trim());
}

async function ensureUser(openid) {
  const ref = db.collection('users').doc(openid);
  try {
    const snap = await ref.get();
    return { ref, data: snap.data || {} };
  } catch (e) {
    return {
      ref,
      data: { openid, points: 0, vipExpireAt: null },
    };
  }
}

/**
 * 素材库单价表：
 * - 全局默认 libraryAnim=4 / libraryStatic=2（app_config/points）
 * - lib_sources.costs = { anim, static } 可按仓库覆盖（后续其它源用）
 */
async function resolveLibraryCostMap(sourceId) {
  let map = downloadCostsFromSettings({});
  try {
    const settings = await getPointsSettings(db);
    map = downloadCostsFromSettings(settings);
  } catch (e) {
    /* defaults */
  }

  const sid = String(sourceId || '').trim();
  if (sid) {
    try {
      const snap = await db.collection('lib_sources').doc(sid).get();
      const costs = (snap.data && snap.data.costs) || null;
      if (costs && typeof costs === 'object') {
        const anim = Number(costs.anim);
        const stil = Number(costs.static);
        // 允许 0：按源免费（如 CC BY-NC-SA 萌芽图库）
        if (Number.isFinite(anim) && anim >= 0) {
          map.libraryAnim = Math.min(999, Math.floor(anim));
        }
        if (Number.isFinite(stil) && stil >= 0) {
          map.libraryStatic = Math.min(999, Math.floor(stil));
        }
      }
    } catch (e) {
      /* ignore */
    }
  }
  return map;
}

function denyGrant(user, costKey, costMap, format) {
  const cost = downloadCost(costKey, costMap);
  const vipMonthQuota = Math.max(0, Number(user.vipMonthQuota) || 0);
  const points = Math.max(0, Number(user.points) || 0);
  const kind = libraryKindLabel(format);
  return {
    ok: false,
    code: 'NO_GRANT',
    message:
      vipMonthQuota + points > 0
        ? `积分不足：${kind}需 ${cost} 积分，本月额度 ${vipMonthQuota}、积分 ${points}`
        : '暂无法下载，请兑换包月会员或积分',
    entitlement: buildEntitlement(user),
  };
}

function canAfford(user, costKey, costMap) {
  const cost = downloadCost(costKey, costMap);
  const vipMonthQuota = Math.max(0, Number(user.vipMonthQuota) || 0);
  const points = Math.max(0, Number(user.points) || 0);
  return vipMonthQuota + points >= cost;
}

function shanghaiDayStartMs(nowMs = Date.now()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(nowMs));
  const get = (t) => (parts.find((p) => p.type === t) || {}).value;
  const y = Number(get('year'));
  const m = Number(get('month'));
  const d = Number(get('day'));
  // 上海 0 点相对 UTC
  return Date.UTC(y, m - 1, d) - 8 * 60 * 60 * 1000;
}

/**
 * 客户端不可自称 admin；admin 仅服务端按 OPENID 判定。
 * @returns {'free'|'ad'|'points'}
 */
function normalizePayVia(raw, cost) {
  if (!(cost > 0)) return 'free';
  const v = String(raw || '').trim().toLowerCase();
  if (v === 'ad') return 'ad';
  return 'points';
}

function adUnitsForCost(unitCost, pointsPerAd) {
  const cost = Math.max(0, Math.floor(Number(unitCost) || 0));
  if (cost <= 0) return 0;
  const per = Math.max(1, Math.min(99, Math.floor(Number(pointsPerAd) || 2)));
  return Math.max(1, Math.min(5, Math.ceil(cost / per)));
}

/** 今日广告直存已占用「广告条数」（按 library_logs.adUnits 累加；旧日志按 1） */
async function sumAdUnitsToday(openid) {
  const since = new Date(shanghaiDayStartMs());
  try {
    const snap = await db
      .collection('library_logs')
      .where({
        openid,
        payVia: 'ad',
        createdAt: _.gte(since),
      })
      .limit(200)
      .get();
    const rows = (snap && snap.data) || [];
    return rows.reduce((s, row) => {
      const u = Number(row.adUnits);
      return s + (Number.isFinite(u) && u > 0 ? Math.floor(u) : 1);
    }, 0);
  } catch (e) {
    // 查失败时拒绝广告路径，避免额度「失败即放行」
    return -1;
  }
}

async function writeLibraryLog(row) {
  try {
    await db.collection('library_logs').add({ data: row });
  } catch (e) {
    try {
      await db.createCollection('library_logs');
      await db.collection('library_logs').add({ data: row });
    } catch (err) {
      console.warn('[library_logs] skip', err.message || err);
    }
  }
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
      title: '素材保存失败退回',
      meta: {
        itemId: String(event.itemId || '').trim(),
        fromVip: vip,
        fromPoints: pts,
        library: true,
      },
    });
  }
  return result;
}

exports.main = async (event = {}) => {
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

  const itemId = String(event.itemId || '').trim();
  const format = normalizeFormat(event.format || 'gif');
  if (!itemId) {
    return { ok: false, code: 'BAD_PARAM', message: '参数错误' };
  }
  if (!ALLOWED_FORMATS.has(format)) {
    return { ok: false, code: 'BAD_FORMAT', message: '不支持的格式' };
  }

  try {
    const doc = await db.collection('lib_items').doc(itemId).get();
    const item = doc.data;
    if (!item || item.status !== 'published') {
      return { ok: false, code: 'NOT_FOUND', message: '素材不存在' };
    }

    const colorKey = String(event.color || event.variant || '')
      .trim()
      .toLowerCase();
    let fileRef = item.files && item.files[format];
    // ParticleFX 等：按颜色从 meta.variants 取链；指定了颜色就不能静默回退原色
    if (colorKey && item.meta && item.meta.variants) {
      const variants = item.meta.variants;
      let variant = variants[colorKey];
      if (!variant) {
        const hitKey = Object.keys(variants).find(
          (k) => String(k).toLowerCase() === colorKey,
        );
        variant = hitKey ? variants[hitKey] : null;
      }
      if (!variant) {
        return { ok: false, code: 'NO_COLOR', message: '该颜色不存在' };
      }
      const fromVariant =
        (typeof variant === 'string' && variant) ||
        (variant && (variant[format] || variant.gif)) ||
        '';
      if (!fromVariant || !String(fromVariant).trim()) {
        return {
          ok: false,
          code: 'NO_FORMAT',
          message: `该颜色没有 ${format.toUpperCase()} 格式`,
        };
      }
      fileRef = fromVariant;
    }
    if (!fileRef || !String(fileRef).trim()) {
      return { ok: false, code: 'NO_FORMAT', message: `该表情没有 ${format.toUpperCase()} 格式` };
    }
    const fileID = String(fileRef).trim();
    const sourceId = String(item.sourceId || '').trim();
    const costKey = resolveLibraryCostKey(format);
    let costMap = await resolveLibraryCostMap(sourceId);
    // 单条覆盖：costPoints 或 item.costs（今日趣图按张定价）
    const itemPointsRaw =
      item.costPoints != null ? Number(item.costPoints) : NaN;
    if (Number.isFinite(itemPointsRaw) && itemPointsRaw >= 0) {
      const p = Math.min(999, Math.floor(itemPointsRaw));
      costMap = { ...costMap, libraryAnim: p, libraryStatic: p };
    } else if (item.costs && typeof item.costs === 'object') {
      const anim = Number(item.costs.anim);
      const stil = Number(item.costs.static);
      if (Number.isFinite(anim) && anim >= 0) {
        costMap = {
          ...costMap,
          libraryAnim: Math.min(999, Math.floor(anim)),
        };
      }
      if (Number.isFinite(stil) && stil >= 0) {
        costMap = {
          ...costMap,
          libraryStatic: Math.min(999, Math.floor(stil)),
        };
      }
    }
    // 客户端静图→GIF：无单条定价时固定 1 积分；有 costPoints 仍按条目价
    const hasItemPoints =
      Number.isFinite(itemPointsRaw) && itemPointsRaw >= 0;
    if (event.convertToGif && !hasItemPoints) {
      costMap = {
        ...costMap,
        libraryStatic: 1,
        libraryAnim: Math.max(1, Number(costMap.libraryAnim) || 1),
      };
    }

    const unitCost = downloadCost(costKey, costMap);
    const adminUser = isAdminOpenid(OPENID);
    // 管理员服务端放行；客户端传 admin 无效
    let payVia = adminUser && unitCost > 0
      ? 'admin'
      : normalizePayVia(event.payVia, unitCost);
    if (adminUser && String(event.payVia || '').trim().toLowerCase() === 'points') {
      // 管理员也可主动走积分（自测）；默认免扣
      payVia = 'admin';
    }

    const { ref, data: user } = await ensureUser(OPENID);
    const synced = await syncVipMonthQuota(ref, user, db.serverDate(), db);

    let adUnits = 0;
    let pointsPerAd = 2;
    if (payVia === 'ad') {
      let adDailyMax = 40;
      try {
        const settings = await getPointsSettings(db);
        adDailyMax = Math.max(0, Number(settings.libraryAdSaveDailyMax) || 0);
        pointsPerAd = Math.max(
          1,
          Number(settings.libraryAdSavePointsPerAd) || 2,
        );
      } catch (e) {
        /* defaults */
      }
      if (adDailyMax <= 0) {
        return {
          ok: false,
          code: 'AD_DISABLED',
          message: '暂未开放看广告保存，请改用积分',
          entitlement: buildEntitlement(synced),
        };
      }
      adUnits = adUnitsForCost(unitCost, pointsPerAd);
      const used = await sumAdUnitsToday(OPENID);
      if (used < 0) {
        return {
          ok: false,
          code: 'AD_UNAVAILABLE',
          message: '广告保存额度暂不可用，请改用积分或稍后重试',
          entitlement: buildEntitlement(synced),
        };
      }
      if (used + adUnits > adDailyMax) {
        return {
          ok: false,
          code: 'AD_LIMIT',
          message: `今日广告保存额度不足（还需 ${adUnits}，剩余 ${Math.max(
            0,
            adDailyMax - used,
          )}），请改用积分`,
          entitlement: buildEntitlement(synced),
        };
      }
    } else if (payVia === 'points' && unitCost > 0 && !canAfford(synced, costKey, costMap)) {
      return denyGrant(synced, costKey, costMap, format);
    }

    let tempUrl = '';
    if (isHttpUrl(fileID)) {
      tempUrl = fileID;
    } else {
      const urlMap = await resolveTempUrls(cloud, [fileID]);
      tempUrl = urlMap[fileID] || '';
    }
    if (!tempUrl) {
      return { ok: false, code: 'URL_FAIL', message: '获取下载链接失败' };
    }

    let auth;
    if (payVia === 'ad' || payVia === 'admin' || unitCost <= 0) {
      auth = {
        ok: true,
        cost: 0,
        fromVip: 0,
        fromPoints: 0,
        grantType:
          payVia === 'admin'
            ? 'admin'
            : payVia === 'ad'
              ? 'ad'
              : 'free',
        entitlement: buildEntitlement(synced),
      };
    } else {
      const freshSnap = await ref.get();
      const freshUser = { ...synced, ...(freshSnap.data || {}) };
      auth = await consumeDownload(
        ref,
        freshUser,
        costKey,
        _,
        db.serverDate(),
        libraryKindLabel(format),
        costMap,
      );
      if (!auth.ok) return auth;
    }

    const fromVip = Math.max(0, Number(auth.fromVip) || 0);
    const fromPoints = Math.max(0, Number(auth.fromPoints) || 0);
    const total = fromVip + fromPoints;
    const itemTitle = String(item.name || item.externalKey || '').trim().slice(0, 40);
    if (total > 0) {
      const ent = auth.entitlement || {};
      await recordPointsLog(db, {
        openid: OPENID,
        delta: -total,
        balance:
          Math.max(0, Number(ent.points) || 0) +
          Math.max(0, Number(ent.vipMonthQuota) || 0),
        reason: 'download',
        title: itemTitle ? `保存素材「${itemTitle}」` : '保存素材',
        meta: {
          itemId,
          sourceId,
          format,
          color: colorKey || '',
          costKey,
          anim: isLibraryAnimFormat(format),
          fromVip,
          fromPoints,
          library: true,
          payVia,
        },
      });
    }

    // 素材库用量日志（含免费 / 广告直存），供管理看板统计
    await writeLibraryLog({
      openid: OPENID,
      itemId,
      sourceId,
      itemTitle,
      format,
      color: colorKey || '',
      cost: Math.max(0, Number(auth.cost) || 0),
      listPrice: unitCost,
      fromVip,
      fromPoints,
      grantType: auth.grantType || '',
      payVia,
      adUnits: payVia === 'ad' ? adUnits : 0,
      createdAt: db.serverDate(),
    });

    try {
      await db.collection('lib_items').doc(itemId).update({
        data: {
          downloadCount: _.inc(1),
          updatedAt: db.serverDate(),
        },
      });
    } catch (e) {
      /* ignore count */
    }
    if (sourceId) {
      try {
        await db.collection('lib_sources').doc(sourceId).update({
          data: {
            downloadCount: _.inc(1),
            updatedAt: db.serverDate(),
          },
        });
      } catch (e) {
        /* ignore */
      }
    }

    const saveToAlbum =
      format === 'gif' ||
      format === 'webp' ||
      format === 'png' ||
      format === 'jpg' ||
      format === 'jpeg';

    try {
      await cloud.callFunction({
        name: 'userAchievement',
        data: { action: 'sync', targetOpenid: OPENID },
      });
    } catch (achErr) {
      console.warn('[achievement] sync', achErr.message || achErr);
    }

    return {
      ok: true,
      data: {
        url: tempUrl,
        format,
        saveToAlbum,
        mediaKind: 'image',
        costKey,
        cost: auth.cost,
        listPrice: unitCost,
        fromVip: auth.fromVip || 0,
        fromPoints: auth.fromPoints || 0,
        grantType: auth.grantType,
        payVia,
        entitlement: auth.entitlement,
        expiresHint: '临时链接，请尽快保存',
      },
    };
  } catch (e) {
    console.error(e);
    return { ok: false, code: 'DOWNLOAD_FAIL', message: e.message || '下载失败' };
  }
};
