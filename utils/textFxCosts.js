/**
 * 文字表情导出解锁单价（管理端「积分与活动」可改）。
 * 静态图（PNG / 静态 GIF）默认 2 积分；动态图（GIF）默认 4 积分。
 */

export const TEXT_FX_STATIC_COST = 2;
export const TEXT_FX_ANIM_COST = 4;

const TEXT_FX_COSTS_KEY = 'text_fx_feature_costs';

function clampCost(n, fallback) {
  const v = Number(n);
  if (Number.isNaN(v)) return fallback;
  return Math.max(0, Math.min(999, Math.floor(v)));
}

function readCosts() {
  let cached = null;
  try {
    cached = wx.getStorageSync(TEXT_FX_COSTS_KEY);
  } catch (e) {
    cached = null;
  }
  return {
    static: TEXT_FX_STATIC_COST,
    anim: TEXT_FX_ANIM_COST,
    ...(cached && typeof cached === 'object' ? cached : {}),
  };
}

export function getTextFxStaticCost() {
  return clampCost(readCosts().static, TEXT_FX_STATIC_COST);
}

export function getTextFxAnimCost() {
  return clampCost(readCosts().anim, TEXT_FX_ANIM_COST);
}

export function applyTextFxCostsFromSettings(settings = {}) {
  if (!settings || typeof settings !== 'object') {
    return { static: getTextFxStaticCost(), anim: getTextFxAnimCost() };
  }
  const next = {
    static: clampCost(settings.costTextFxStatic, getTextFxStaticCost()),
    anim: clampCost(settings.costTextFxAnim, getTextFxAnimCost()),
  };
  try {
    wx.setStorageSync(TEXT_FX_COSTS_KEY, next);
  } catch (e) {
    /* ignore */
  }
  try {
    const app = getApp();
    if (app && app.globalData) app.globalData.textFxFeatureCosts = next;
  } catch (e) {
    /* ignore */
  }
  return next;
}
