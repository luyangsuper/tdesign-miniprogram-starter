/**
 * 付费素材保存门禁：看完激励广告直接保存，或花积分保存。
 * 广告条数按标价折算：默认每条抵 2 积分（4 分需连看 2 条）。
 */
import { showRewardedAdResult, isRewardedAdReady } from '~/utils/ad';
import { resolveIsAdmin } from '~/utils/auth';
import { getCachedEntitlement, spendablePoints } from '~/utils/entitlement';
import { libraryAdCountForCost } from '~/utils/libraryAdSave';

function showModalAsync({ title, content, confirmText, cancelText }) {
  return new Promise((resolve) => {
    wx.showModal({
      title: title || '提示',
      content: content || '',
      confirmText: confirmText || '确定',
      cancelText: cancelText || '取消',
      success: (r) => resolve(!!r.confirm),
      fail: () => resolve(false),
    });
  });
}

function pickAdSlot() {
  if (isRewardedAdReady('save')) return 'save';
  if (isRewardedAdReady('reward')) return 'reward';
  return '';
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** 素材库是否可展示「看广告保存」 */
export function isLibraryAdSaveReady() {
  return !!pickAdSlot();
}

/**
 * @returns {Promise<{ ok: boolean, reason?: string }>}
 */
async function watchOneAd(page, { toastSkip = true } = {}) {
  const slot = pickAdSlot();
  if (!slot) {
    wx.showToast({ title: '广告暂不可用，请用积分保存', icon: 'none' });
    return { ok: false, reason: 'unavailable' };
  }
  const res = await showRewardedAdResult({ page, slot });
  if (res.ok) return { ok: true, reason: 'ended' };
  if (res.reason === 'skipped') {
    if (toastSkip) {
      wx.showToast({ title: '需看完广告才能保存', icon: 'none' });
    }
  } else if (res.reason === 'unavailable') {
    wx.showToast({ title: '广告暂不可用，请用积分保存', icon: 'none' });
  } else {
    wx.showToast({ title: '广告未能打开，请稍后重试', icon: 'none' });
  }
  return { ok: false, reason: res.reason || 'error' };
}

async function watchAdsInRow(page, count) {
  const n = Math.max(1, Math.floor(Number(count) || 1));
  for (let i = 0; i < n; i++) {
    if (!pickAdSlot()) {
      wx.showToast({ title: '广告暂不可用，请用积分保存', icon: 'none' });
      return { ok: false, reason: 'unavailable' };
    }
    if (n > 1) {
      const go = await showModalAsync({
        title: `看广告保存（${i + 1}/${n}）`,
        content:
          i === 0
            ? `本素材需连续看完 ${n} 条广告才能保存。中途退出需重来。`
            : `已完成 ${i}/${n}，请继续观看下一条。`,
        confirmText: i === 0 ? '开始观看' : '继续',
        cancelText: '取消',
      });
      if (!go) return { ok: false, reason: 'cancel' };
    }
    const watched = await watchOneAd(page, {
      toastSkip: n === 1,
    });
    if (!watched.ok) {
      if (n > 1 && watched.reason === 'skipped') {
        wx.showToast({
          title: `需连续看完 ${n} 条，已中断`,
          icon: 'none',
        });
      }
      return watched;
    }
  }
  return { ok: true, reason: 'ended' };
}

/**
 * 看广告直存。若页面正开着底部弹层，先收起再播，避免激励视频被挡。
 * @param {any} page
 * @param {{ dismissPopup?: boolean, cost?: number }} [opts]
 */
export async function unlockLibrarySaveByAd(page, opts = {}) {
  if (resolveIsAdmin()) {
    return { ok: true, payVia: 'admin' };
  }

  const cost = Math.max(0, Math.floor(Number(opts.cost) || 0));
  const adCount = Math.max(1, libraryAdCountForCost(cost) || 1);

  const dismissPopup = opts.dismissPopup !== false;
  let reopened = false;
  if (
    dismissPopup &&
    page &&
    page.data &&
    page.data.previewVisible &&
    typeof page.setData === 'function'
  ) {
    // 标记程序收起，避免 visible-change 清掉 activeItem
    page._adGateHidingPreview = true;
    page.setData({ previewVisible: false });
    await sleep(320);
    reopened = true;
  }

  const watched = await watchAdsInRow(page, adCount);
  if (!watched.ok) {
    if (reopened && page && typeof page.setData === 'function') {
      page._adGateHidingPreview = false;
      if (page.data && page.data.activeItem) {
        page.setData({ previewVisible: true });
      }
    }
    return { ok: false, payVia: 'ad', message: watched.reason || 'ad_skip' };
  }
  if (page) page._adGateHidingPreview = false;
  return { ok: true, payVia: 'ad', adCount };
}

/**
 * 花积分保存（按钮已选定路径）
 */
export async function unlockLibrarySaveByPoints(cost, page) {
  const n = Math.max(0, Math.floor(Number(cost) || 0));
  if (n <= 0) return { ok: true, payVia: 'free' };
  if (resolveIsAdmin()) {
    return { ok: true, payVia: 'admin' };
  }

  const bal = spendablePoints();
  if (bal >= n) {
    return { ok: true, payVia: 'points' };
  }

  const adReady = !!pickAdSlot();
  const adCount = libraryAdCountForCost(n);
  const go = await showModalAsync({
    title: '积分不足',
    content:
      `需要 ${n} 积分，当前 ${bal}。` +
      (adReady
        ? adCount > 1
          ? `可改选连续看 ${adCount} 条广告保存。`
          : '可改选看广告直接保存。'
        : '可到「我的」领积分或购买。'),
    confirmText: adReady ? '改看广告' : '去我的',
    cancelText: '取消',
  });
  if (!go) return { ok: false, message: 'cancel' };
  if (adReady) {
    return unlockLibrarySaveByAd(page, { cost: n });
  }
  return { ok: false, message: 'go_my' };
}
