import config from '~/config';

/**
 * @param {'reward'|'save'|'checkin'|'puzzleHintLight'|'puzzleHintStrong'} [slot]
 * - reward/save/checkin/puzzleHintStrong → 全站 30s 激励位
 * - puzzleHintLight → 拼图轻提示专用位
 */
export function getRewardedAdUnitId(slot = 'reward') {
  const key = String(slot || 'reward').trim();
  if (key === 'puzzleHintLight') {
    return String(config.puzzleHintLightAdUnitId || '').trim() || '';
  }
  return String(config.rewardedAdUnitId || '').trim() || '';
}

/** 是否已配置对应激励广告位 */
export function isRewardedAdReady(slot = 'reward') {
  return !!getRewardedAdUnitId(slot);
}

/** 页面级：按广告位 ID 缓存实例 */
const pageAdMap = new WeakMap();

function getPageAd(page, unitId) {
  if (!page || !unitId || !wx.createRewardedVideoAd) return null;

  let byUnit = pageAdMap.get(page);
  if (!byUnit) {
    byUnit = new Map();
    pageAdMap.set(page, byUnit);
  }
  if (byUnit.has(unitId)) return byUnit.get(unitId);

  const ad = wx.createRewardedVideoAd({ adUnitId: unitId });
  byUnit.set(unitId, ad);
  return ad;
}

function normalizeRewardSlot(raw) {
  const s = String(raw || '').trim();
  if (
    s === 'save' ||
    s === 'checkin' ||
    s === 'puzzleHintLight' ||
    s === 'puzzleHintStrong'
  ) {
    return s;
  }
  return 'reward';
}

/**
 * 播放激励广告并返回原因（区分未打开 / 未看完 / 成功）。
 * @param {{ page?: any, slot?: string, unitId?: string }} [opts]
 * @returns {Promise<{ ok: boolean, reason: 'ended'|'skipped'|'error'|'unavailable' }>}
 */
export function showRewardedAdResult(opts = {}) {
  const slot = normalizeRewardSlot(opts.slot);
  const unitId = String(
    opts.unitId ||
      getRewardedAdUnitId(slot === 'puzzleHintStrong' ? 'reward' : slot),
  ).trim();
  if (!unitId || !wx.createRewardedVideoAd) {
    return Promise.resolve({ ok: false, reason: 'unavailable' });
  }

  return new Promise((resolve) => {
    let settled = false;
    let shown = false;
    const finish = (ok, reason) => {
      if (settled) return;
      settled = true;
      resolve({ ok: !!ok, reason });
    };

    const page =
      opts.page ||
      (typeof getCurrentPages === 'function'
        ? getCurrentPages().slice(-1)[0]
        : null);
    const ad =
      getPageAd(page, unitId) || wx.createRewardedVideoAd({ adUnitId: unitId });

    const onClose = (res) => {
      ad.offClose(onClose);
      ad.offError(onError);
      if (!shown) {
        finish(false, 'error');
        return;
      }
      if (res && res.isEnded) finish(true, 'ended');
      else finish(false, 'skipped');
    };

    const onError = (err) => {
      console.error('[ad]', slot, err);
      ad.offClose(onClose);
      ad.offError(onError);
      finish(false, 'error');
    };

    ad.onClose(onClose);
    ad.onError(onError);

    const markShownAndShow = () =>
      ad.show().then(() => {
        shown = true;
      });

    markShownAndShow().catch(() =>
      ad
        .load()
        .then(() => markShownAndShow())
        .catch(onError),
    );
  });
}

/**
 * 播放激励视频广告。
 * @param {{ page?: any, slot?: 'reward'|'save'|'checkin'|'puzzleHintLight'|'puzzleHintStrong', unitId?: string, silent?: boolean }} [opts]
 * @returns {Promise<boolean>} 是否完整观看
 */
export async function showRewardedAd(opts = {}) {
  const silent = !!opts.silent;
  const res = await showRewardedAdResult(opts);
  if (res.ok) return true;
  if (silent) return false;
  if (res.reason === 'unavailable') {
    wx.showToast({
      title: !wx.createRewardedVideoAd
        ? '当前基础库不支持激励广告'
        : '暂未配置广告，请先兑换',
      icon: 'none',
    });
  } else if (res.reason === 'error') {
    wx.showToast({ title: '广告未能打开，请稍后重试', icon: 'none' });
  }
  // skipped：由业务决定是否提示「需看完」
  return false;
}

/** @deprecated 使用 isRewardedAdReady */
export function isDownloadReady() {
  return isRewardedAdReady('save');
}

/** 插屏广告位 */
export function getInterstitialAdUnitId(slot = 'puzzleStart') {
  const key = String(slot || 'puzzleStart').trim();
  if (key === 'puzzleStart') {
    return String(config.puzzleInterstitialAdUnitId || '').trim() || '';
  }
  return String(config.puzzleInterstitialAdUnitId || '').trim() || '';
}

export function isInterstitialAdReady(slot = 'puzzleStart') {
  return !!getInterstitialAdUnitId(slot);
}

/** 页面级插屏实例缓存 */
const pageInterstitialMap = new WeakMap();

function getPageInterstitialAd(page, unitId) {
  if (!page || !unitId || !wx.createInterstitialAd) return null;
  let byUnit = pageInterstitialMap.get(page);
  if (!byUnit) {
    byUnit = new Map();
    pageInterstitialMap.set(page, byUnit);
  }
  if (byUnit.has(unitId)) return byUnit.get(unitId);
  const ad = wx.createInterstitialAd({ adUnitId: unitId });
  byUnit.set(unitId, ad);
  return ad;
}

/**
 * 展示插屏广告。失败/关闭都不阻断业务（resolve 恒为是否成功弹出）。
 * @param {{ page?: any, slot?: 'puzzleStart', unitId?: string }} [opts]
 * @returns {Promise<boolean>}
 */
export function showInterstitialAd(opts = {}) {
  const slot = String(opts.slot || 'puzzleStart').trim() || 'puzzleStart';
  const unitId = String(opts.unitId || getInterstitialAdUnitId(slot)).trim();
  if (!unitId || !wx.createInterstitialAd) {
    return Promise.resolve(false);
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      resolve(!!ok);
    };

    const page =
      opts.page ||
      (typeof getCurrentPages === 'function'
        ? getCurrentPages().slice(-1)[0]
        : null);
    const ad =
      getPageInterstitialAd(page, unitId) ||
      wx.createInterstitialAd({ adUnitId: unitId });

    const onClose = () => {
      ad.offClose(onClose);
      ad.offError(onError);
      finish(true);
    };
    const onError = (err) => {
      console.warn('[interstitial]', slot, err);
      ad.offClose(onClose);
      ad.offError(onError);
      finish(false);
    };

    ad.onClose(onClose);
    ad.onError(onError);

    ad
      .show()
      .catch(() =>
        ad
          .load()
          .then(() => ad.show())
          .catch(onError),
      );
  });
}
