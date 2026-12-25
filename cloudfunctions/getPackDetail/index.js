const cloud = require('wx-server-sdk');
const { resolveTempUrls } = require('./tempUrlCache');
const { normalizeContentType, isEmojiType, contentTypeLabel } = require('./contentType');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;

const FALLBACK_ADMINS = ['oOtg0xqcOEHgBAL7u3M7g9S8ln2c'];

const VIDEO_EXT_RE = /\.(mp4|mov|m4v|avi|mkv|3gp|webm)$/i;

function isVideoFileID(fileID = '') {
  return VIDEO_EXT_RE.test(String(fileID || '').split('?')[0]);
}

function splitPreviewFileIDs(pack = {}) {
  const raw = pack.previewFileIDs || [];
  const images = raw.filter((id) => id && !isVideoFileID(id));
  const fromList = raw.find((id) => id && isVideoFileID(id)) || '';
  const previewVideoFileID = String(pack.previewVideoFileID || fromList || '').trim();
  return { previewFileIDs: images, previewVideoFileID };
}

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

/**
 * 轻量详情：封面 + 预览临时链；原图 URL 走 resolveSlotUrls 按需加载
 */
async function getDetail(packId, OPENID) {
  const doc = await db.collection('packs').doc(packId).get();
  const pack = doc.data;
  if (!pack || pack.status !== 'published') {
    return { ok: false, code: 'NOT_FOUND', message: '合集不存在' };
  }

  const contentType = normalizeContentType(pack.contentType);
  const emojiFileIDs = pack.emojiFileIDs || [];
  // 暂时屏蔽预览视频展示：只保留预览图
  const { previewFileIDs } = splitPreviewFileIDs(pack);
  const emojiAnimFileIDs = isEmojiType(contentType) ? pack.emojiAnimFileIDs || [] : [];
  const slotCount = Math.max(emojiFileIDs.length, emojiAnimFileIDs.length);
  const emojiCount = emojiFileIDs.length;
  const rawMeanings = Array.isArray(pack.emojiMeanings) ? pack.emojiMeanings : [];
  const rawAnimMeanings = Array.isArray(pack.emojiAnimMeanings) ? pack.emojiAnimMeanings : [];
  const emojiMeanings = emojiFileIDs.map((_, i) => String(rawMeanings[i] || '').trim());
  const emojiAnimMeanings = emojiAnimFileIDs.map((fid, i) =>
    String(fid || '').trim() ? String(rawAnimMeanings[i] || '').trim() : '',
  );
  const pairKeys = Array.isArray(pack.pairKeys) ? pack.pairKeys : [];
  const rawTemplates = Array.isArray(pack.emojiTemplates) ? pack.emojiTemplates : [];
  const rawAnimTemplates = Array.isArray(pack.emojiAnimTemplates) ? pack.emojiAnimTemplates : [];
  const isValidTpl = (t) =>
    !!(t && t.bgFileID && Array.isArray(t.textSlots) && t.textSlots.length);
  const hasAnimTextTemplate =
    !!pack.hasAnimTextTemplate || rawAnimTemplates.some(isValidTpl);
  const hasTextTemplate =
    !!pack.hasTextTemplate || rawTemplates.some(isValidTpl) || hasAnimTextTemplate;
  const editableAnimSlotIndices = Array.isArray(pack.editableAnimSlotIndices)
    ? pack.editableAnimSlotIndices
        .map((n) => Math.floor(Number(n)))
        .filter((n) => !Number.isNaN(n) && n >= 0)
    : rawAnimTemplates.reduce((acc, t, i) => {
        if (isValidTpl(t)) acc.push(i);
        return acc;
      }, []);

  const urlMap = await resolveTempUrls(cloud, [
    pack.coverFileID,
    ...previewFileIDs,
  ]);

  const previewUrls = previewFileIDs.map((id) => urlMap[id] || '');
  const previewVideoUrl = '';
  const hasAnimAny =
    isEmojiType(contentType) && emojiAnimFileIDs.some((id) => String(id || '').trim());
  const defaultLabel =
    contentType === 'video' ? '视频' : contentType === 'avatar' ? '头像' : '原图';
  // 视频可不传封面：详情顶图用首张预览图
  const coverUrl =
    urlMap[pack.coverFileID] ||
    (contentType === 'video' ? previewUrls.find(Boolean) || '' : '') ||
    '';
  const slots = Array.from({ length: slotCount }, (_, i) => {
    const staticId = String(emojiFileIDs[i] || '').trim();
    const animId = String(emojiAnimFileIDs[i] || '').trim();
    const meaning = emojiMeanings[i] || '';
    const animMeaning = emojiAnimMeanings[i] || '';
    const fallbackLabel = pairKeys[i] ? `#${pairKeys[i]}` : `${defaultLabel} ${i + 1}`;
    return {
      index: i,
      pairKey: pairKeys[i] || '',
      meaning,
      animMeaning,
      // 视频槽无独立预览图时用封面作缩略，避免把视频 URL 塞进 image
      previewUrl: previewUrls[i] || (contentType === 'video' ? coverUrl : ''),
      staticUrl: '',
      animUrl: '',
      hasStatic: !!staticId,
      hasAnim: isEmojiType(contentType) && !!animId,
      hasTemplate: isValidTpl(rawTemplates[i]),
      template: isValidTpl(rawTemplates[i]) ? rawTemplates[i] : null,
      hasAnimTemplate: isEmojiType(contentType) && isValidTpl(rawAnimTemplates[i]),
      animTemplate:
        isEmojiType(contentType) && isValidTpl(rawAnimTemplates[i])
          ? rawAnimTemplates[i]
          : null,
      staticReady: false,
      animReady: false,
      mediaKind: contentType === 'video' ? 'video' : 'image',
      label: meaning || animMeaning ? `${i + 1} · ${meaning || animMeaning}` : fallbackLabel,
    };
  });

  // 浏览量：打开详情 +1；不 await，避免拖慢详情首包
  const viewCount = Math.max(0, Number(pack.viewCount) || 0) + 1;
  Promise.resolve(
    db.collection('packs').doc(packId).update({
      viewCount: _.inc(1),
      updatedAt: Date.now(),
    }),
  ).catch((e) => {
    console.warn('[getPackDetail] viewCount', (e && e.message) || e);
  });

  const admin = isAdminOpenid(OPENID);
  /** 绝对毫秒：兼容 Date / 时间戳 / 数字字符串，供限时价对齐 */
  const toMs = (v) => {
    if (v == null || v === '') return 0;
    if (typeof v === 'number') return Number.isFinite(v) && v > 0 ? v : 0;
    if (v instanceof Date) {
      const t = v.getTime();
      return Number.isFinite(t) && t > 0 ? t : 0;
    }
    if (typeof v === 'object') {
      if (typeof v.toDate === 'function') {
        try {
          const t = v.toDate().getTime();
          return Number.isFinite(t) && t > 0 ? t : 0;
        } catch (e) {
          /* ignore */
        }
      }
      if (v.$date != null) {
        const n = Number(v.$date);
        return Number.isFinite(n) && n > 0 ? n : 0;
      }
    }
    const n = Date.parse(String(v));
    return Number.isFinite(n) && n > 0 ? n : 0;
  };
  const publishedAt = toMs(pack.publishedAt);
  const createdAt = toMs(pack.createdAt);

  const normCost = (v) => {
    if (v == null || v === '') return null;
    const n = Math.floor(Number(v));
    return Number.isFinite(n) && n >= 1 ? Math.min(999, n) : null;
  };

  const data = {
    _id: pack._id,
    title: pack.title,
    description: pack.description || '',
    contentType,
    contentTypeName: contentTypeLabel(contentType),
    categoryId: pack.categoryId || '',
    categoryName: pack.categoryName || '',
    costStatic: normCost(pack.costStatic),
    costAnim: isEmojiType(contentType) ? normCost(pack.costAnim) : null,
    coverUrl,
    previewUrls,
    previewVideoUrl,
    pairKeys,
    emojiMeanings,
    emojiAnimMeanings,
    slots,
    hasAnimAny,
    hasTextTemplate,
    hasAnimTextTemplate,
    editableAnimSlotIndices,
    emojiCount,
    downloadCount: pack.downloadCount || 0,
    viewCount,
    /** 限时价锚点：优先 publishedAt，否则 createdAt（绝对毫秒） */
    publishedAt: publishedAt || createdAt || 0,
    createdAt: createdAt || 0,
  };

  if (admin) {
    data.staticDriveUrl = pack.staticDriveUrl || '';
    data.animDriveUrl = pack.animDriveUrl || '';
  }

  return { ok: true, data };
}

/**
 * 按需解析若干槽位原图临时链（仅当前变体，省 CDN）
 * event.indexes: number[]，最多 40
 * event.variant: 'static' | 'anim'
 */
async function resolveSlotUrls(packId, indexes, variant) {
  const doc = await db.collection('packs').doc(packId).get();
  const pack = doc.data;
  if (!pack || pack.status !== 'published') {
    return { ok: false, code: 'NOT_FOUND', message: '合集不存在' };
  }

  const wantAnim = variant === 'anim';
  const emojiFileIDs = pack.emojiFileIDs || [];
  const emojiAnimFileIDs = pack.emojiAnimFileIDs || [];
  const slotCount = Math.max(emojiFileIDs.length, emojiAnimFileIDs.length);

  const raw = Array.isArray(indexes) ? indexes : [];
  const idxList = Array.from(
    new Set(
      raw
        .map((n) => Math.floor(Number(n)))
        .filter((n) => !Number.isNaN(n) && n >= 0 && n < slotCount),
    ),
  ).slice(0, 40);

  if (!idxList.length) {
    return { ok: true, data: { slots: [], variant: wantAnim ? 'anim' : 'static' } };
  }

  const fileIds = [];
  idxList.forEach((i) => {
    if (wantAnim) {
      const animId = String(emojiAnimFileIDs[i] || '').trim();
      if (animId) fileIds.push(animId);
    } else {
      const staticId = String(emojiFileIDs[i] || '').trim();
      if (staticId) fileIds.push(staticId);
    }
  });

  const urlMap = await resolveTempUrls(cloud, fileIds);
  const slots = idxList.map((i) => {
    const staticId = String(emojiFileIDs[i] || '').trim();
    const animId = String(emojiAnimFileIDs[i] || '').trim();
    if (wantAnim) {
      return {
        index: i,
        animUrl: (animId && urlMap[animId]) || '',
        hasAnim: !!animId,
        animReady: true,
      };
    }
    return {
      index: i,
      staticUrl: (staticId && urlMap[staticId]) || '',
      hasAnim: !!animId,
      staticReady: true,
    };
  });

  return {
    ok: true,
    data: { slots, variant: wantAnim ? 'anim' : 'static' },
  };
}

async function resolveTemplateUrls(packId, index, variant) {
  const doc = await db.collection('packs').doc(packId).get();
  const pack = doc.data;
  if (!pack || pack.status !== 'published') {
    return { ok: false, code: 'NOT_FOUND', message: '合集不存在' };
  }
  const wantAnim = variant === 'anim';
  const idx = Math.floor(Number(index));
  const rawTemplates = wantAnim
    ? Array.isArray(pack.emojiAnimTemplates)
      ? pack.emojiAnimTemplates
      : []
    : Array.isArray(pack.emojiTemplates)
      ? pack.emojiTemplates
      : [];
  const tpl = !Number.isNaN(idx) && idx >= 0 ? rawTemplates[idx] : null;
  if (!tpl || !tpl.bgFileID || !Array.isArray(tpl.textSlots) || !tpl.textSlots.length) {
    return { ok: false, code: 'NO_TEMPLATE', message: '该表情未配置改字模板' };
  }
  const frameFileIDs =
    wantAnim && Array.isArray(tpl.frameFileIDs)
      ? tpl.frameFileIDs.filter(Boolean)
      : [];
  const fileIds = [tpl.bgFileID, tpl.fgFileID, tpl.maskFileID, ...frameFileIDs].filter(Boolean);
  const urlMap = await resolveTempUrls(cloud, fileIds);
  const frameUrls = frameFileIDs.map((fid) => urlMap[fid] || '').filter(Boolean);
  return {
    ok: true,
    data: {
      index: idx,
      variant: wantAnim ? 'anim' : 'static',
      template: tpl,
      bgUrl: (tpl.bgFileID && urlMap[tpl.bgFileID]) || '',
      fgUrl: (tpl.fgFileID && urlMap[tpl.fgFileID]) || '',
      maskUrl: (tpl.maskFileID && urlMap[tpl.maskFileID]) || '',
      frameUrls,
      fps: Number(tpl.fps) > 0 ? Number(tpl.fps) : 10,
      gifPlaybackSpeed: Number(tpl.gifPlaybackSpeed) > 0 ? Number(tpl.gifPlaybackSpeed) : 1,
    },
  };
}

exports.main = async (event = {}) => {
  const { OPENID } = cloud.getWXContext();
  const packId = event.packId || event.id;
  if (!packId) {
    return { ok: false, code: 'BAD_PARAM', message: '缺少 packId' };
  }

  try {
    if (event.action === 'resolveSlotUrls') {
      return await resolveSlotUrls(packId, event.indexes, event.variant);
    }
    if (event.action === 'resolveTemplateUrls') {
      return await resolveTemplateUrls(packId, event.index, event.variant);
    }
    return await getDetail(packId, OPENID);
  } catch (e) {
    console.error(e);
    return { ok: false, code: 'DETAIL_FAIL', message: e.message || '加载失败' };
  }
};
