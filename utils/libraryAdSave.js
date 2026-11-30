/** 素材库广告直存：每条广告抵多少积分（向上取整算条数） */
const DEFAULT_POINTS_PER_AD = 2;
const MAX_ADS_PER_SAVE = 5;

let pointsPerAd = DEFAULT_POINTS_PER_AD;

export function getLibraryAdSavePointsPerAd() {
  return Math.max(1, Math.min(99, Math.floor(Number(pointsPerAd) || DEFAULT_POINTS_PER_AD)));
}

export function setLibraryAdSavePointsPerAd(n) {
  const v = Math.floor(Number(n));
  if (!Number.isFinite(v) || v < 1) {
    pointsPerAd = DEFAULT_POINTS_PER_AD;
  } else {
    pointsPerAd = Math.min(99, v);
  }
  return pointsPerAd;
}

export function applyLibraryAdSaveFromSettings(settings = {}) {
  if (!settings || typeof settings !== 'object') return getLibraryAdSavePointsPerAd();
  if (settings.libraryAdSavePointsPerAd != null) {
    return setLibraryAdSavePointsPerAd(settings.libraryAdSavePointsPerAd);
  }
  return getLibraryAdSavePointsPerAd();
}

/** 按标价折算需连续观看的广告条数：4 分 / 每条抵 2 分 → 2 条 */
export function libraryAdCountForCost(cost) {
  const c = Math.max(0, Math.floor(Number(cost) || 0));
  if (c <= 0) return 0;
  const per = getLibraryAdSavePointsPerAd();
  return Math.max(1, Math.min(MAX_ADS_PER_SAVE, Math.ceil(c / per)));
}

export function libraryAdSaveBtnText(cost) {
  const n = libraryAdCountForCost(cost);
  if (n <= 0) return '看广告保存';
  if (n === 1) return '看广告保存';
  return `看${n}条广告`;
}
