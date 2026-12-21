/**
 * 合集保存限时价：上架 N 天内非会员原价，过后翻倍；会员/管理员始终原价。
 * 时间用绝对毫秒（publishedAt → createdAt），勿用无时区日期字符串。
 */

const DAY_MS = 24 * 60 * 60 * 1000;

function toMs(v) {
  if (v == null || v === '') return 0;
  if (typeof v === 'number') {
    return Number.isFinite(v) && v > 0 ? v : 0;
  }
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
}

/** 上架时刻：优先 publishedAt，否则 createdAt；都没有视为已过窗口（旧合集翻倍） */
function packPublishedAtMs(pack = {}) {
  return toMs(pack.publishedAt) || toMs(pack.createdAt) || 0;
}

function introDealFromSettings(settings = {}) {
  const enabled = settings.packIntroDealEnabled !== false;
  const days = Math.max(
    1,
    Math.min(30, Math.floor(Number(settings.packIntroDealDays) || 3)),
  );
  const mul = Math.max(
    1,
    Math.min(10, Math.floor(Number(settings.packPostIntroCostMul) || 2)),
  );
  return { enabled, days, mul };
}

function isInPackIntroWindow(pack, settings, nowMs = Date.now()) {
  const { enabled, days } = introDealFromSettings(settings);
  if (!enabled) return true;
  const at = packPublishedAtMs(pack);
  if (!at) return false;
  return nowMs - at < days * DAY_MS;
}

function normalizePackCostOverride(v) {
  if (v == null || v === '') return null;
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n) || n < 1) return null;
  return Math.min(999, n);
}

/** 合集级基础价覆盖：anim 读 pack.costAnim，其余（static/wallpaper/avatar/video）读 pack.costStatic */
function resolvePackBaseCostOverride(pack, costKey) {
  if (!pack || typeof pack !== 'object') return null;
  const raw = costKey === 'anim' ? pack.costAnim : pack.costStatic;
  return normalizePackCostOverride(raw);
}

/**
 * @returns {{
 *   cost: number,
 *   baseCost: number,
 *   doubled: boolean,
 *   inIntro: boolean,
 *   publishedAt: number,
 *   introEndsAt: number,
 *   remainMs: number,
 * }}
 */
function resolvePackDownloadCost({
  baseCost,
  costKey,
  pack,
  settings,
  isVip,
  isAdmin,
  nowMs = Date.now(),
} = {}) {
  const override = resolvePackBaseCostOverride(pack, costKey);
  const base = Math.max(1, Math.floor(Number(override != null ? override : baseCost) || 1));
  const { enabled, days, mul } = introDealFromSettings(settings);
  const publishedAt = packPublishedAtMs(pack);
  const introEndsAt = publishedAt > 0 ? publishedAt + days * DAY_MS : 0;
  const inIntro = isInPackIntroWindow(pack, settings, nowMs);
  const remainMs =
    inIntro && introEndsAt > nowMs ? Math.max(0, introEndsAt - nowMs) : 0;

  if (!enabled || isVip || isAdmin || inIntro || mul <= 1) {
    return {
      cost: base,
      baseCost: base,
      doubled: false,
      inIntro: !enabled ? true : inIntro,
      publishedAt,
      introEndsAt,
      remainMs: !enabled ? 0 : remainMs,
    };
  }
  return {
    cost: base * mul,
    baseCost: base,
    doubled: true,
    inIntro: false,
    publishedAt,
    introEndsAt,
    remainMs: 0,
  };
}

module.exports = {
  DAY_MS,
  toMs,
  packPublishedAtMs,
  introDealFromSettings,
  isInPackIntroWindow,
  normalizePackCostOverride,
  resolvePackBaseCostOverride,
  resolvePackDownloadCost,
};
