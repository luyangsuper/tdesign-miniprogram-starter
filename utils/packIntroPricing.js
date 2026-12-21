/**
 * 合集限时价（与云端 getEmojiDownload/packIntroPricing 对齐）。
 * 上架 N 天内全体按基础价（限时五折），过后恢复原价（×mul）；会员/管理员始终五折。素材库不走此规则。
 */

import { downloadCost, resolveDownloadCostKey } from '~/utils/pricing';

const STORAGE_KEY = 'pack_intro_deal_v1';
const DAY_MS = 24 * 60 * 60 * 1000;

const DEFAULT_DEAL = {
  enabled: true,
  days: 3,
  mul: 2,
};

let runtimeDeal = { ...DEFAULT_DEAL };

export function toPackTimeMs(v) {
  if (v == null || v === '') return 0;
  if (typeof v === 'number') return Number.isFinite(v) && v > 0 ? v : 0;
  if (v instanceof Date) {
    const t = v.getTime();
    return Number.isFinite(t) && t > 0 ? t : 0;
  }
  if (typeof v === 'object') {
    if (v.$date != null) {
      const n = Number(v.$date);
      return Number.isFinite(n) && n > 0 ? n : 0;
    }
  }
  const n = Date.parse(String(v));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function packPublishedAtMs(pack = {}) {
  return toPackTimeMs(pack.publishedAt) || toPackTimeMs(pack.createdAt) || 0;
}

function readStoredDeal() {
  try {
    const raw = wx.getStorageSync(STORAGE_KEY);
    if (!raw || typeof raw !== 'object') return null;
    return raw;
  } catch (e) {
    return null;
  }
}

export function getPackIntroDeal() {
  return { ...runtimeDeal };
}

/** login / 管理端下发后写入 */
export function applyPackIntroDealFromSettings(settings = {}) {
  const src = settings && typeof settings === 'object' ? settings : {};
  const enabled =
    src.packIntroDealEnabled != null
      ? src.packIntroDealEnabled !== false
      : src.enabled != null
        ? src.enabled !== false
        : DEFAULT_DEAL.enabled;
  const days = Math.max(
    1,
    Math.min(
      30,
      Math.floor(
        Number(
          src.packIntroDealDays != null ? src.packIntroDealDays : src.days,
        ) || DEFAULT_DEAL.days,
      ),
    ),
  );
  const mul = Math.max(
    1,
    Math.min(
      10,
      Math.floor(
        Number(
          src.packPostIntroCostMul != null
            ? src.packPostIntroCostMul
            : src.mul,
        ) || DEFAULT_DEAL.mul,
      ),
    ),
  );
  runtimeDeal = { enabled, days, mul };
  try {
    wx.setStorageSync(STORAGE_KEY, runtimeDeal);
  } catch (e) {
    /* ignore */
  }
  return getPackIntroDeal();
}

function ensureDealLoaded() {
  /* runtimeDeal 模块加载时已灌本地缓存；登录 / 管理端会再 apply */
}

export function isInPackIntroWindow(pack, nowMs = Date.now()) {
  ensureDealLoaded();
  const deal = getPackIntroDeal();
  if (!deal.enabled) return true;
  const at = packPublishedAtMs(pack);
  if (!at) return false;
  return nowMs - at < deal.days * DAY_MS;
}

/**
 * @returns {{
 *   cost: number,
 *   baseCost: number,
 *   listCost: number,
 *   savePts: number,
 *   doubled: boolean,
 *   inIntro: boolean,
 *   dealOn: boolean,
 *   publishedAt: number,
 *   introEndsAt: number,
 *   remainMs: number,
 *   remainShort: string,
 *   remainText: string,
 *   laterLabel: string,
 *   badgeText: string,
 *   hintText: string,
 *   priceLabel: string,
 *   compareText: string,
 *   compareKind: ''|'later'|'member'|'guest',
 * }}
 */
export function normalizePackCostOverride(v) {
  if (v == null || v === '') return null;
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n) || n < 1) return null;
  return Math.min(999, n);
}

export function resolvePackBaseCostOverride(pack, costKey) {
  if (!pack || typeof pack !== 'object') return null;
  const raw = costKey === 'anim' ? pack.costAnim : pack.costStatic;
  return normalizePackCostOverride(raw);
}

export function resolvePackSaveCost({
  pack,
  contentType,
  variant = 'static',
  isVip = false,
  isAdmin = false,
  nowMs = Date.now(),
} = {}) {
  ensureDealLoaded();
  const deal = getPackIntroDeal();
  const costKey = resolveDownloadCostKey(contentType, variant);
  const override = resolvePackBaseCostOverride(pack, costKey);
  const baseCost =
    override != null ? override : downloadCost(costKey);
  const publishedAt = packPublishedAtMs(pack);
  const introEndsAt = publishedAt > 0 ? publishedAt + deal.days * DAY_MS : 0;
  const inIntro = isInPackIntroWindow(pack, nowMs);
  const remainMs =
    inIntro && introEndsAt > nowMs ? Math.max(0, introEndsAt - nowMs) : 0;
  const privileged = !!(isVip || isAdmin);
  const doubled = !!(deal.enabled && !privileged && !inIntro && deal.mul > 1);
  const cost = doubled ? baseCost * deal.mul : baseCost;
  const listCost = deal.enabled ? baseCost * Math.max(1, deal.mul) : baseCost;
  const savePts = Math.max(0, listCost - baseCost);

  /** 短剩余：29小时 / 约3天 / 12分钟（用于「xx后」） */
  let remainShort = '';
  if (deal.enabled && inIntro && remainMs > 0) {
    const h = Math.floor(remainMs / (60 * 60 * 1000));
    const m = Math.floor((remainMs % (60 * 60 * 1000)) / (60 * 1000));
    if (h >= 48) remainShort = `约${Math.ceil(remainMs / DAY_MS)}天`;
    else if (h >= 1) remainShort = `${h}小时`;
    else remainShort = `${Math.max(1, m)}分钟`;
  }
  const remainText = remainShort ? `剩余 ${remainShort}` : '';
  const laterLabel = remainShort ? `${remainShort}后` : '限时结束后';

  let badgeText = '';
  let compareText = '';
  /** later=划线原价 | member=会员更低高亮 | guest=非会员划线 */
  let compareKind = '';
  let priceLabel = '';

  if (!deal.enabled) {
    badgeText = '';
    priceLabel = `${cost} 积分/张`;
  } else if (inIntro) {
    badgeText = '限时五折';
    priceLabel = `${cost} 积分/张`;
    compareText = `${laterLabel} ${listCost} 积分`;
    compareKind = 'later';
  } else if (privileged) {
    badgeText = savePts > 0 ? `会员省 ${savePts} 分/张` : '会员价';
    priceLabel = `会员 ${cost} 积分/张`;
    compareText = `非会员 ${listCost} 积分`;
    compareKind = 'guest';
  } else {
    badgeText = '会员价更低';
    priceLabel = `${cost} 积分/张`;
    compareText = `会员 ${baseCost} 积分`;
    compareKind = 'member';
  }

  let hintText = '';
  if (!deal.enabled) {
    hintText = `${cost} 积分/项 · 先扣本月额度再扣积分`;
  } else if (privileged) {
    hintText =
      savePts > 0
        ? `会员 ${cost} 积分/项，非会员 ${listCost} 积分（每张省 ${savePts}）· 先扣本月额度再扣积分`
        : `会员价 ${cost} 积分/项 · 先扣本月额度再扣积分`;
  } else if (inIntro) {
    hintText = `限时五折 ${cost} 积分/项（${laterLabel} ${listCost} 积分）· 先扣本月额度再扣积分`;
  } else {
    hintText = `现价 ${cost} 积分/项，会员仅 ${baseCost} 积分（每张省 ${savePts}）· 先扣本月额度再扣积分`;
  }

  return {
    cost,
    baseCost,
    listCost,
    savePts,
    doubled,
    inIntro: !deal.enabled ? true : inIntro,
    dealOn: !!deal.enabled,
    publishedAt,
    introEndsAt,
    remainMs,
    remainShort,
    remainText,
    laterLabel,
    badgeText,
    hintText,
    priceLabel,
    compareText,
    compareKind,
  };
}

// 冷启动读本地缓存
try {
  const stored = readStoredDeal();
  if (stored) runtimeDeal = { ...DEFAULT_DEAL, ...stored };
} catch (e) {
  /* ignore */
}
