/**
 * 文字表情导出门禁：
 * - 静态图（PNG / 静态 GIF）：默认 2 积分（或看 1 条激励广告解锁）
 * - 动态图（GIF 动图）：默认 4 积分（或看 1 条激励广告解锁）
 * - VIP 专享：插入自定义图片混排
 */
import { showRewardedAd, isRewardedAdReady } from '~/utils/ad';
import { callFunction } from '~/utils/cloud';
import { resolveIsAdmin } from '~/utils/auth';
import {
  getCachedEntitlement,
  setCachedEntitlement,
  spendablePoints,
} from '~/utils/entitlement';
import {
  getTextFxAnimCost,
  getTextFxStaticCost,
} from '~/utils/textFxCosts';

function emitEntitlementChange() {
  try {
    const app = getApp();
    if (app && app.eventBus) app.eventBus.emit('entitlementChange');
  } catch (e) {
    /* ignore */
  }
}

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

function showActionSheetAsync(itemList) {
  return new Promise((resolve) => {
    wx.showActionSheet({
      itemList,
      success: (res) => resolve(res.tapIndex),
      fail: () => resolve(-1),
    });
  });
}

function pickAdSlot() {
  if (isRewardedAdReady('save')) return 'save';
  if (isRewardedAdReady('reward')) return 'reward';
  return '';
}

async function watchAdsInRow(page, count) {
  const n = Math.max(1, Math.floor(Number(count) || 1));
  for (let i = 0; i < n; i += 1) {
    const slot = pickAdSlot();
    if (!slot) {
      wx.showToast({ title: '广告暂不可用，请用积分导出', icon: 'none' });
      return false;
    }
    if (n > 1) {
      const go = await showModalAsync({
        title: `看广告解锁（${i + 1}/${n}）`,
        content:
          i === 0
            ? `需连续看完 ${n} 条广告才能免费解锁。中途退出需重来。`
            : `已完成 ${i}/${n} 条，请继续观看下一条。`,
        confirmText: i === 0 ? '开始观看' : '继续',
        cancelText: '取消',
      });
      if (!go) return false;
    }
    const watched = await showRewardedAd({ page, slot });
    if (!watched) {
      wx.showToast({
        title: n > 1 ? `需连续看完 ${n} 条，已中断` : '需看完广告才能导出',
        icon: 'none',
      });
      return false;
    }
  }
  return true;
}

export function getTextFxAdCount(cost) {
  return Math.max(1, Math.ceil(Number(cost || 2) / 2));
}

export function isVipOrAdmin() {
  if (resolveIsAdmin()) return true;
  const ent = getCachedEntitlement();
  return !!(ent && ent.isVip);
}

export async function ensureTextFxUnlocked({ page, animated }) {
  if (resolveIsAdmin()) return true;

  const feature = animated ? 'textFxAnim' : 'textFxStatic';
  const cost = animated ? getTextFxAnimCost() : getTextFxStaticCost();
  const adCount = getTextFxAdCount(cost);
  const kindLabel = animated ? '动态表情' : '静态表情';

  if (cost <= 0) return true;

  const ent = getCachedEntitlement();
  const balance = spendablePoints(ent);
  const canAd = !!pickAdSlot();

  const actions = [];
  if (canAd) {
    actions.push({
      type: 'ad',
      label: `看 ${adCount} 条广告免费导出${kindLabel}`,
    });
  }
  actions.push({
    type: 'points',
    label: `花 ${cost} 积分导出（当前 ${balance} 积分）`,
  });

  const idx = await showActionSheetAsync(actions.map((a) => a.label));
  if (idx < 0 || !actions[idx]) return false;

  const picked = actions[idx];
  if (picked.type === 'ad') {
    return watchAdsInRow(page, adCount);
  }

  if (balance < cost) {
    wx.showModal({
      title: '积分不足',
      content: `导出${kindLabel}需要 ${cost} 积分，当前可用 ${balance} 积分。可通过看广告免费解锁或前往「我的」获取积分。`,
      confirmText: '去看看',
      cancelText: '取消',
      success: (res) => {
        if (res.confirm) {
          wx.switchTab({ url: '/pages/my/index' });
        }
      },
    });
    return false;
  }

  wx.showLoading({ title: '解锁中...', mask: true });
  try {
    const res = await callFunction('userEntitlement', {
      action: 'spendFeature',
      feature,
      animated: !!animated,
    });
    if (res && res.entitlement) {
      setCachedEntitlement(res.entitlement);
      emitEntitlementChange();
    }
    if (!res || res.ok === false) {
      wx.showToast({ title: (res && res.message) || '扣分失败', icon: 'none' });
      return false;
    }
    return true;
  } catch (err) {
    wx.showToast({ title: (err && err.message) || '解锁失败', icon: 'none' });
    return false;
  } finally {
    wx.hideLoading();
  }
}
