const DEFAULTS = {
  welcomeGiftPoints: 18,
  checkinPoints: 1,
  oaBonusPoints: 1,
  /** ????????30s????0 ?? */
  adRewardPoints: 1,
  /** ??????????0 ?? */
  adRewardDailyMax: 5,
  /** ????????????? 30s??????????0 ?? */
  saveAdRewardPoints: 1,
  /** ?????????0 ????????????1 ?? */
  saveAdRewardDailyMax: 8,
  /** ????????????????????0=??????6?? */
  homeFeedAdEvery: 6,
  /** ??????????????????0=??????8??6 */
  libraryGridAdEvery: 12,
  /** 素材库看广告直存每日上限；0=关闭 */
  libraryAdSaveDailyMax: 40,
  /** 每条广告抵多少积分 */
  libraryAdSavePointsPerAd: 2,
  /** ??????????config.downloadCosts ??????*/
  costStatic: 1,
  costAnim: 2,
  costWallpaper: 4,
  costAvatar: 4,
  costVideo: 8,
  /** 合集限时价：上架 N 天内非会员原价，过后 *mul；会员/管理员始终原价；素材库不走此规则 */
  packIntroDealEnabled: true,
  packIntroDealDays: 3,
  packPostIntroCostMul: 2,
  /** ???? ? ????????/ ?????????*/
  costBeadExport: 4,
  costBeadAdvanced: 1,
  /** ???? ? ???????????????*/
  costImageExport: 2,
  costTextFxStatic: 2,
  costTextFxAnim: 4,
  /** ???????????????????*/
  costAvatarCreate: 2,
  /** ?????????? lib_sources.costs ????? */
  costLibraryAnim: 4,
  costLibraryStatic: 2,
};

function clampPoints(n, fallback) {
  const v = Number(n);
  if (Number.isNaN(v)) return fallback;
  return Math.max(0, Math.min(9999, Math.floor(v)));
}

function clampDailyMax(n, fallback) {
  const v = Number(n);
  if (Number.isNaN(v)) return fallback;
  return Math.max(0, Math.min(50, Math.floor(v)));
}

function clampHomeFeedAdEvery(n, fallback) {
  const v = Number(n);
  if (Number.isNaN(v)) return fallback;
  return Math.max(0, Math.min(20, Math.floor(v)));
}

function clampLibraryGridAdEvery(n, fallback) {
  const v = Number(n);
  if (Number.isNaN(v)) return fallback;
  if (v === 0) return 0;
  return Math.max(4, Math.min(40, Math.floor(v)));
}

function clampLibraryAdSaveDailyMax(n, fallback) {
  const v = Number(n);
  if (Number.isNaN(v)) return fallback;
  return Math.max(0, Math.min(100, Math.floor(v)));
}

function clampLibraryAdSavePointsPerAd(n, fallback) {
  const v = Number(n);
  if (Number.isNaN(v)) return fallback;
  return Math.max(1, Math.min(99, Math.floor(v)));
}

/** ????????1???????? */
function clampPackIntroDealDays(n, fallback) {
  const v = Number(n);
  if (Number.isNaN(v)) return fallback;
  return Math.max(1, Math.min(30, Math.floor(v)));
}

function clampPackPostIntroCostMul(n, fallback) {
  const v = Number(n);
  if (Number.isNaN(v)) return fallback;
  return Math.max(1, Math.min(10, Math.floor(v)));
}

function clampDownloadCost(n, fallback) {
  const v = Number(n);
  if (Number.isNaN(v)) return fallback;
  return Math.max(1, Math.min(999, Math.floor(v)));
}

function normalizeSettings(raw = {}) {
  return {
    welcomeGiftPoints: clampPoints(raw.welcomeGiftPoints, DEFAULTS.welcomeGiftPoints),
    checkinPoints: clampPoints(raw.checkinPoints, DEFAULTS.checkinPoints),
    oaBonusPoints: clampPoints(raw.oaBonusPoints, DEFAULTS.oaBonusPoints),
    adRewardPoints: clampPoints(raw.adRewardPoints, DEFAULTS.adRewardPoints),
    adRewardDailyMax: clampDailyMax(
      raw.adRewardDailyMax,
      DEFAULTS.adRewardDailyMax,
    ),
    saveAdRewardPoints: clampPoints(
      raw.saveAdRewardPoints,
      DEFAULTS.saveAdRewardPoints,
    ),
    saveAdRewardDailyMax: clampDailyMax(
      raw.saveAdRewardDailyMax,
      DEFAULTS.saveAdRewardDailyMax,
    ),
    homeFeedAdEvery: clampHomeFeedAdEvery(
      raw.homeFeedAdEvery,
      DEFAULTS.homeFeedAdEvery,
    ),
    libraryGridAdEvery: clampLibraryGridAdEvery(
      raw.libraryGridAdEvery,
      DEFAULTS.libraryGridAdEvery,
    ),
    libraryAdSaveDailyMax: clampLibraryAdSaveDailyMax(
      raw.libraryAdSaveDailyMax,
      DEFAULTS.libraryAdSaveDailyMax,
    ),
    libraryAdSavePointsPerAd: clampLibraryAdSavePointsPerAd(
      raw.libraryAdSavePointsPerAd,
      DEFAULTS.libraryAdSavePointsPerAd,
    ),
    costStatic: clampDownloadCost(raw.costStatic, DEFAULTS.costStatic),
    costAnim: clampDownloadCost(raw.costAnim, DEFAULTS.costAnim),
    costWallpaper: clampDownloadCost(raw.costWallpaper, DEFAULTS.costWallpaper),
    costAvatar: clampDownloadCost(raw.costAvatar, DEFAULTS.costAvatar),
    costVideo: clampDownloadCost(raw.costVideo, DEFAULTS.costVideo),
    packIntroDealEnabled: raw.packIntroDealEnabled !== false,
    packIntroDealDays: clampPackIntroDealDays(
      raw.packIntroDealDays,
      DEFAULTS.packIntroDealDays,
    ),
    packPostIntroCostMul: clampPackPostIntroCostMul(
      raw.packPostIntroCostMul,
      DEFAULTS.packPostIntroCostMul,
    ),
    costBeadExport: clampDownloadCost(
      raw.costBeadExport,
      DEFAULTS.costBeadExport,
    ),
    costBeadAdvanced: clampDownloadCost(
      raw.costBeadAdvanced,
      DEFAULTS.costBeadAdvanced,
    ),
    costImageExport: clampDownloadCost(
      raw.costImageExport,
      DEFAULTS.costImageExport,
    ),
    costTextFxStatic: clampDownloadCost(
      raw.costTextFxStatic,
      DEFAULTS.costTextFxStatic,
    ),
    costTextFxAnim: clampDownloadCost(
      raw.costTextFxAnim,
      DEFAULTS.costTextFxAnim,
    ),
    costAvatarCreate: clampDownloadCost(
      raw.costAvatarCreate,
      DEFAULTS.costAvatarCreate,
    ),
    costLibraryAnim: clampDownloadCost(
      raw.costLibraryAnim,
      DEFAULTS.costLibraryAnim,
    ),
    costLibraryStatic: clampDownloadCost(
      raw.costLibraryStatic,
      DEFAULTS.costLibraryStatic,
    ),
  };
}

function downloadCostsFromSettings(settings = {}) {
  const s = normalizeSettings(settings);
  return {
    static: s.costStatic,
    anim: s.costAnim,
    wallpaper: s.costWallpaper,
    avatar: s.costAvatar,
    video: s.costVideo,
    libraryAnim: s.costLibraryAnim,
    libraryStatic: s.costLibraryStatic,
  };
}

async function getPointsSettings(db) {
  try {
    const snap = await db.collection('app_config').doc('points').get();
    return normalizeSettings((snap && snap.data) || {});
  } catch (e) {
    return { ...DEFAULTS };
  }
}

async function ensureAppConfigCollection(db) {
  try {
    await db.createCollection('app_config');
  } catch (e) {
    /* ?????? */
  }
}

async function savePointsSettings(db, patch, meta = {}) {
  const prev = await getPointsSettings(db);
  const next = normalizeSettings({
    welcomeGiftPoints:
      patch.welcomeGiftPoints !== undefined && patch.welcomeGiftPoints !== null
        ? patch.welcomeGiftPoints
        : prev.welcomeGiftPoints,
    checkinPoints:
      patch.checkinPoints !== undefined && patch.checkinPoints !== null
        ? patch.checkinPoints
        : prev.checkinPoints,
    oaBonusPoints:
      patch.oaBonusPoints !== undefined && patch.oaBonusPoints !== null
        ? patch.oaBonusPoints
        : prev.oaBonusPoints,
    adRewardPoints:
      patch.adRewardPoints !== undefined && patch.adRewardPoints !== null
        ? patch.adRewardPoints
        : prev.adRewardPoints,
    adRewardDailyMax:
      patch.adRewardDailyMax !== undefined && patch.adRewardDailyMax !== null
        ? patch.adRewardDailyMax
        : prev.adRewardDailyMax,
    saveAdRewardPoints:
      patch.saveAdRewardPoints !== undefined && patch.saveAdRewardPoints !== null
        ? patch.saveAdRewardPoints
        : prev.saveAdRewardPoints,
    saveAdRewardDailyMax:
      patch.saveAdRewardDailyMax !== undefined &&
      patch.saveAdRewardDailyMax !== null
        ? patch.saveAdRewardDailyMax
        : prev.saveAdRewardDailyMax,
    homeFeedAdEvery:
      patch.homeFeedAdEvery !== undefined && patch.homeFeedAdEvery !== null
        ? patch.homeFeedAdEvery
        : prev.homeFeedAdEvery,
    libraryGridAdEvery:
      patch.libraryGridAdEvery !== undefined && patch.libraryGridAdEvery !== null
        ? patch.libraryGridAdEvery
        : prev.libraryGridAdEvery,
    libraryAdSaveDailyMax:
      patch.libraryAdSaveDailyMax !== undefined &&
      patch.libraryAdSaveDailyMax !== null
        ? patch.libraryAdSaveDailyMax
        : prev.libraryAdSaveDailyMax,
    libraryAdSavePointsPerAd:
      patch.libraryAdSavePointsPerAd !== undefined &&
      patch.libraryAdSavePointsPerAd !== null
        ? patch.libraryAdSavePointsPerAd
        : prev.libraryAdSavePointsPerAd,
    costStatic:
      patch.costStatic !== undefined && patch.costStatic !== null
        ? patch.costStatic
        : prev.costStatic,
    costAnim:
      patch.costAnim !== undefined && patch.costAnim !== null
        ? patch.costAnim
        : prev.costAnim,
    costWallpaper:
      patch.costWallpaper !== undefined && patch.costWallpaper !== null
        ? patch.costWallpaper
        : prev.costWallpaper,
    costAvatar:
      patch.costAvatar !== undefined && patch.costAvatar !== null
        ? patch.costAvatar
        : prev.costAvatar,
    costVideo:
      patch.costVideo !== undefined && patch.costVideo !== null
        ? patch.costVideo
        : prev.costVideo,
    costBeadExport:
      patch.costBeadExport !== undefined && patch.costBeadExport !== null
        ? patch.costBeadExport
        : prev.costBeadExport,
    costBeadAdvanced:
      patch.costBeadAdvanced !== undefined && patch.costBeadAdvanced !== null
        ? patch.costBeadAdvanced
        : prev.costBeadAdvanced,
    costImageExport:
      patch.costImageExport !== undefined && patch.costImageExport !== null
        ? patch.costImageExport
        : prev.costImageExport,
    costTextFxStatic:
      patch.costTextFxStatic !== undefined && patch.costTextFxStatic !== null
        ? patch.costTextFxStatic
        : prev.costTextFxStatic,
    costTextFxAnim:
      patch.costTextFxAnim !== undefined && patch.costTextFxAnim !== null
        ? patch.costTextFxAnim
        : prev.costTextFxAnim,
    costAvatarCreate:
      patch.costAvatarCreate !== undefined && patch.costAvatarCreate !== null
        ? patch.costAvatarCreate
        : prev.costAvatarCreate,
    costLibraryAnim:
      patch.costLibraryAnim !== undefined && patch.costLibraryAnim !== null
        ? patch.costLibraryAnim
        : prev.costLibraryAnim,
    costLibraryStatic:
      patch.costLibraryStatic !== undefined && patch.costLibraryStatic !== null
        ? patch.costLibraryStatic
        : prev.costLibraryStatic,
    packIntroDealEnabled:
      patch.packIntroDealEnabled !== undefined && patch.packIntroDealEnabled !== null
        ? patch.packIntroDealEnabled
        : prev.packIntroDealEnabled,
    packIntroDealDays:
      patch.packIntroDealDays !== undefined && patch.packIntroDealDays !== null
        ? patch.packIntroDealDays
        : prev.packIntroDealDays,
    packPostIntroCostMul:
      patch.packPostIntroCostMul !== undefined && patch.packPostIntroCostMul !== null
        ? patch.packPostIntroCostMul
        : prev.packPostIntroCostMul,
  });
  await ensureAppConfigCollection(db);
  try {
    await db
      .collection('app_config')
      .doc('points')
      .set({
        data: {
          ...next,
          updatedAt: db.serverDate(),
          updatedBy: meta.openid || '',
        },
      });
  } catch (e) {
    const msg = String((e && (e.errMsg || e.message)) || e || '');
    if (/COLLECTION_NOT_EXIST|collection not exists|Db or Table not exist/i.test(msg)) {
      await ensureAppConfigCollection(db);
      await db
        .collection('app_config')
        .doc('points')
        .set({
          data: {
            ...next,
            updatedAt: db.serverDate(),
            updatedBy: meta.openid || '',
          },
        });
    } else {
      throw e;
    }
  }
  return next;
}

module.exports = {
  DEFAULTS,
  normalizeSettings,
  getPointsSettings,
  savePointsSettings,
  downloadCostsFromSettings,
  clampPoints,
  clampDownloadCost,
};
