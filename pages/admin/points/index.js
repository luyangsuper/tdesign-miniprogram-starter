import { callFunction } from '~/utils/cloud';
import { guardAdminPage } from '~/utils/auth';
import { applyThemeToPage, getThemeStyle } from '~/utils/theme';
import {
  defaultAdRewardDailyMax,
  defaultAdRewardPoints,
  defaultCheckinPoints,
  defaultHomeFeedAdEvery,
  defaultLibraryGridAdEvery,
  defaultOaBonusPoints,
  defaultSaveAdRewardDailyMax,
  defaultSaveAdRewardPoints,
  defaultWelcomeGiftPoints,
} from '~/utils/giftHint';
import { setHomeFeedAdEvery, setLibraryGridAdEvery } from '~/utils/nativeAd';
import {
  applyLibraryAdSaveFromSettings,
  setLibraryAdSavePointsPerAd,
} from '~/utils/libraryAdSave';
import { applyDownloadCostsFromSettings, downloadCost } from '~/utils/pricing';
import { applyPackIntroDealFromSettings } from '~/utils/packIntroPricing';
import {
  applyBeadCostsFromSettings,
  BEAD_ADVANCED_COST,
  BEAD_EXPORT_COST,
  getBeadAdvancedCost,
  getBeadExportCost,
} from '~/utils/beadCosts';
import {
  applyImageToolCostsFromSettings,
  IMAGE_EXPORT_COST,
  getImageExportCost,
} from '~/utils/imageToolCosts';
import { applyTextFxCostsFromSettings } from '~/utils/textFxCosts';
import {
  DAILY_CLEAR_BONUS,
  DAILY_MAX_CLEARS,
  DIFFICULTIES,
  decorateDifficulty,
  mergeDifficulties,
} from './puzzleDefaults';

function defaultPuzzleRows() {
  return DIFFICULTIES.map((d) => ({
    grid: d.grid,
    label: d.label,
    reward: String(d.reward),
    icon: d.icon,
    color: d.color,
  }));
}

function mapPuzzleRows(list) {
  return mergeDifficulties(list).map((d) => ({
    grid: d.grid,
    label: d.label,
    reward: String(d.reward),
    icon: d.icon,
    color: d.color,
  }));
}

Page({
  data: {
    themeStyle: '',
    loading: true,
    saving: false,
    granting: false,
    repairing: false,
    repairResultText: '',
    schemaVersionText: '',
    welcomeGiftPoints: String(defaultWelcomeGiftPoints()),
    checkinPoints: String(defaultCheckinPoints()),
    oaBonusPoints: String(defaultOaBonusPoints()),
    adRewardPoints: String(defaultAdRewardPoints()),
    adRewardDailyMax: String(defaultAdRewardDailyMax()),
    saveAdRewardPoints: String(defaultSaveAdRewardPoints()),
    saveAdRewardDailyMax: String(defaultSaveAdRewardDailyMax()),
    homeFeedAdEvery: String(defaultHomeFeedAdEvery()),
    libraryGridAdEvery: String(defaultLibraryGridAdEvery()),
    libraryAdSaveDailyMax: '40',
    libraryAdSavePointsPerAd: '2',
    costStatic: String(downloadCost('static')),
    costAnim: String(downloadCost('anim')),
    costWallpaper: String(downloadCost('wallpaper')),
    costAvatar: String(downloadCost('avatar')),
    costVideo: String(downloadCost('video')),
    costLibraryStatic: String(downloadCost('libraryStatic')),
    costLibraryAnim: String(downloadCost('libraryAnim')),
    librarySources: [],
    librarySourcesLoading: false,
    librarySourceSavingId: '',
    costBeadExport: String(getBeadExportCost()),
    costBeadAdvanced: String(getBeadAdvancedCost()),
    costImageExport: String(getImageExportCost()),
    costAvatarCreate: '2',
    packIntroDealEnabled: true,
    packIntroDealDays: '3',
    packPostIntroCostMul: '2',
    puzzleEnabled: true,
    puzzleDailyMax: String(DAILY_MAX_CLEARS),
    puzzleDailyBonus: String(DAILY_CLEAR_BONUS),
    puzzleRankRewardOn: true,
    puzzleRankFirst: '2',
    puzzleRankSecond: '1',
    puzzleRankThird: '1',
    puzzleStreakRewardOn: true,
    puzzleStreakMinDays: '2',
    puzzleStreakReward: '1',
    puzzleDifficulties: defaultPuzzleRows(),
    userCount: 0,
    campaignTitle: '',
    campaignPoints: '10',
    campaigns: [],
  },

  onLoad() {
    this.setData({ themeStyle: getThemeStyle() });
  },

  onShow() {
    if (!guardAdminPage()) return;
    applyThemeToPage(this);
    this.loadSettings();
    this.loadLibrarySources();
    this.loadSchemaInfo();
  },

  librarySourceDirty(row = {}) {
    const mode = row.pricingMode || 'default';
    const savedMode = row.savedMode || 'default';
    if (mode !== savedMode) return true;
    if (mode !== 'custom') return false;
    return (
      String(row.costStatic ?? '') !== String(row.savedCostStatic ?? '') ||
      String(row.costAnim ?? '') !== String(row.savedCostAnim ?? '')
    );
  },

  mapLibrarySource(row = {}, { syncSaved = true } = {}) {
    const costs = row.costs && typeof row.costs === 'object' ? row.costs : null;
    const mode =
      row.pricingMode === 'free' || row.pricingMode === 'custom'
        ? row.pricingMode
        : !costs
          ? 'default'
          : Number(costs.anim) <= 0 && Number(costs.static) <= 0
            ? 'free'
            : 'custom';
    const id = String(row.id || '').trim();
    const metaBits = [
      id,
      `${Number(row.itemCount) || 0} 条`,
      row.status === 'draft' ? '草稿' : '',
      row.enabled === false ? '已停用' : '',
    ].filter(Boolean);
    const costStatic = String(
      costs && Number.isFinite(Number(costs.static))
        ? Math.max(0, Math.floor(Number(costs.static)))
        : row.costStatic != null && row.costStatic !== ''
          ? row.costStatic
          : downloadCost('libraryStatic'),
    );
    const costAnim = String(
      costs && Number.isFinite(Number(costs.anim))
        ? Math.max(0, Math.floor(Number(costs.anim)))
        : row.costAnim != null && row.costAnim !== ''
          ? row.costAnim
          : downloadCost('libraryAnim'),
    );
    const next = {
      id,
      title: String(row.title || '').trim() || id,
      subtitle: String(row.subtitle || '').trim(),
      itemCount: Number(row.itemCount) || 0,
      enabled: row.enabled !== false,
      status: row.status === 'draft' ? 'draft' : 'published',
      pricingMode: mode,
      metaText: metaBits.join(' · '),
      costStatic,
      costAnim,
      savedMode: syncSaved ? mode : row.savedMode || 'default',
      savedCostStatic: syncSaved ? costStatic : String(row.savedCostStatic ?? costStatic),
      savedCostAnim: syncSaved ? costAnim : String(row.savedCostAnim ?? costAnim),
    };
    next.dirty = this.librarySourceDirty(next);
    return next;
  },

  async loadLibrarySources() {
    this.setData({ librarySourcesLoading: true });
    try {
      const res = await callFunction('adminUpsertLibrary', {
        action: 'listSources',
      });
      const list = ((res && res.data && res.data.list) || []).map((row) =>
        this.mapLibrarySource(row),
      );
      this.setData({ librarySources: list });
    } catch (e) {
      this.setData({ librarySources: [] });
      wx.showToast({
        title: (e && e.message) || '素材库列表加载失败',
        icon: 'none',
      });
    } finally {
      this.setData({ librarySourcesLoading: false });
    }
  },

  async loadSettings() {
    this.setData({ loading: true });
    try {
      const [res, puzzleRes] = await Promise.all([
        callFunction('adminManagePoints', { action: 'get' }),
        callFunction('puzzleGame', { action: 'adminGet' }).catch(() => null),
      ]);
      const data = (res && res.data) || {};
      const puzzle = (puzzleRes && puzzleRes.data) || {};
      this.setData({
        welcomeGiftPoints: String(
          data.welcomeGiftPoints != null
            ? data.welcomeGiftPoints
            : defaultWelcomeGiftPoints(),
        ),
        checkinPoints: String(
          data.checkinPoints != null ? data.checkinPoints : defaultCheckinPoints(),
        ),
        oaBonusPoints: String(
          data.oaBonusPoints != null ? data.oaBonusPoints : defaultOaBonusPoints(),
        ),
        adRewardPoints: String(
          data.adRewardPoints != null ? data.adRewardPoints : defaultAdRewardPoints(),
        ),
        adRewardDailyMax: String(
          data.adRewardDailyMax != null
            ? data.adRewardDailyMax
            : defaultAdRewardDailyMax(),
        ),
        saveAdRewardPoints: String(
          data.saveAdRewardPoints != null
            ? data.saveAdRewardPoints
            : defaultSaveAdRewardPoints(),
        ),
        saveAdRewardDailyMax: String(
          data.saveAdRewardDailyMax != null
            ? data.saveAdRewardDailyMax
            : defaultSaveAdRewardDailyMax(),
        ),
        homeFeedAdEvery: String(
          data.homeFeedAdEvery != null
            ? data.homeFeedAdEvery
            : defaultHomeFeedAdEvery(),
        ),
        libraryGridAdEvery: String(
          data.libraryGridAdEvery != null
            ? data.libraryGridAdEvery
            : defaultLibraryGridAdEvery(),
        ),
        libraryAdSaveDailyMax: String(
          data.libraryAdSaveDailyMax != null ? data.libraryAdSaveDailyMax : 40,
        ),
        libraryAdSavePointsPerAd: String(
          data.libraryAdSavePointsPerAd != null
            ? data.libraryAdSavePointsPerAd
            : 2,
        ),
        costStatic: String(
          data.costStatic != null ? data.costStatic : downloadCost('static'),
        ),
        costAnim: String(
          data.costAnim != null ? data.costAnim : downloadCost('anim'),
        ),
        costWallpaper: String(
          data.costWallpaper != null
            ? data.costWallpaper
            : downloadCost('wallpaper'),
        ),
        costAvatar: String(
          data.costAvatar != null ? data.costAvatar : downloadCost('avatar'),
        ),
        costVideo: String(
          data.costVideo != null ? data.costVideo : downloadCost('video'),
        ),
        costLibraryStatic: String(
          data.costLibraryStatic != null
            ? data.costLibraryStatic
            : downloadCost('libraryStatic'),
        ),
        costLibraryAnim: String(
          data.costLibraryAnim != null
            ? data.costLibraryAnim
            : downloadCost('libraryAnim'),
        ),
        costBeadExport: String(
          data.costBeadExport != null ? data.costBeadExport : BEAD_EXPORT_COST,
        ),
        costBeadAdvanced: String(
          data.costBeadAdvanced != null
            ? data.costBeadAdvanced
            : BEAD_ADVANCED_COST,
        ),
        costImageExport: String(
          data.costImageExport != null
            ? data.costImageExport
            : IMAGE_EXPORT_COST,
        ),
        costAvatarCreate: String(
          data.costAvatarCreate != null ? data.costAvatarCreate : 2,
        ),
        packIntroDealEnabled: data.packIntroDealEnabled !== false,
        packIntroDealDays: String(
          data.packIntroDealDays != null ? data.packIntroDealDays : 3,
        ),
        packPostIntroCostMul: String(
          data.packPostIntroCostMul != null ? data.packPostIntroCostMul : 2,
        ),
        puzzleEnabled: puzzle.enabled !== false,
        puzzleDailyMax: String(
          puzzle.dailyMaxClears != null ? puzzle.dailyMaxClears : DAILY_MAX_CLEARS,
        ),
        puzzleDailyBonus: String(
          puzzle.dailyClearBonus != null ? puzzle.dailyClearBonus : DAILY_CLEAR_BONUS,
        ),
        puzzleRankRewardOn: puzzle.rankRewardEnabled !== false,
        puzzleRankFirst: String(
          puzzle.rankRewardFirst != null ? puzzle.rankRewardFirst : 2,
        ),
        puzzleRankSecond: String(
          puzzle.rankRewardSecond != null ? puzzle.rankRewardSecond : 1,
        ),
        puzzleRankThird: String(
          puzzle.rankRewardThird != null ? puzzle.rankRewardThird : 1,
        ),
        puzzleStreakRewardOn: puzzle.streakRewardEnabled !== false,
        puzzleStreakMinDays: String(
          puzzle.streakMinDays != null ? puzzle.streakMinDays : 2,
        ),
        puzzleStreakReward: String(
          puzzle.streakRewardPoints != null ? puzzle.streakRewardPoints : 1,
        ),
        puzzleDifficulties: mapPuzzleRows(puzzle.difficulties),
        userCount: Number(data.userCount) || 0,
        campaigns: Array.isArray(data.campaigns) ? data.campaigns : [],
      });
      applyDownloadCostsFromSettings(data);
      applyPackIntroDealFromSettings(data);
      applyLibraryAdSaveFromSettings(data);
      applyBeadCostsFromSettings(data);
      applyImageToolCostsFromSettings(data);
      applyTextFxCostsFromSettings(data);
    } catch (e) {
      wx.showToast({ title: (e && e.message) || '加载失败', icon: 'none' });
    } finally {
      this.setData({ loading: false });
    }
  },

  onPackIntroDealEnabledChange(e) {
    this.setData({
      packIntroDealEnabled: !!(e && e.detail && e.detail.value),
    });
  },

  onPackIntroDealDaysChange(e) {
    this.setData({
      packIntroDealDays: String((e.detail && e.detail.value) || ''),
    });
  },

  onPackPostIntroCostMulChange(e) {
    this.setData({
      packPostIntroCostMul: String((e.detail && e.detail.value) || ''),
    });
  },

  onPuzzleEnabledChange(e) {
    this.setData({ puzzleEnabled: !!(e && e.detail && e.detail.value) });
  },

  onPuzzleDailyMaxChange(e) {
    this.setData({ puzzleDailyMax: String((e.detail && e.detail.value) || '') });
  },

  onPuzzleDailyBonusChange(e) {
    this.setData({ puzzleDailyBonus: String((e.detail && e.detail.value) || '') });
  },

  onPuzzleRankRewardOnChange(e) {
    this.setData({ puzzleRankRewardOn: !!(e && e.detail && e.detail.value) });
  },

  onPuzzleRankFirstChange(e) {
    this.setData({ puzzleRankFirst: String((e.detail && e.detail.value) || '') });
  },

  onPuzzleRankSecondChange(e) {
    this.setData({ puzzleRankSecond: String((e.detail && e.detail.value) || '') });
  },

  onPuzzleRankThirdChange(e) {
    this.setData({ puzzleRankThird: String((e.detail && e.detail.value) || '') });
  },

  onPuzzleStreakRewardOnChange(e) {
    this.setData({ puzzleStreakRewardOn: !!(e && e.detail && e.detail.value) });
  },

  onPuzzleStreakMinDaysChange(e) {
    this.setData({ puzzleStreakMinDays: String((e.detail && e.detail.value) || '') });
  },

  onPuzzleStreakRewardChange(e) {
    this.setData({ puzzleStreakReward: String((e.detail && e.detail.value) || '') });
  },

  onPuzzleRewardChange(e) {
    const index = Number(e.currentTarget.dataset.index);
    if (!Number.isFinite(index)) return;
    const list = (this.data.puzzleDifficulties || []).map((row, i) =>
      i === index
        ? { ...row, reward: String((e.detail && e.detail.value) || '') }
        : row,
    );
    this.setData({ puzzleDifficulties: list });
  },

  onWelcomeChange(e) {
    this.setData({ welcomeGiftPoints: (e.detail && e.detail.value) || '' });
  },

  onCheckinChange(e) {
    this.setData({ checkinPoints: (e.detail && e.detail.value) || '' });
  },

  onOaBonusChange(e) {
    this.setData({ oaBonusPoints: (e.detail && e.detail.value) || '' });
  },

  onAdRewardPointsChange(e) {
    this.setData({ adRewardPoints: (e.detail && e.detail.value) || '' });
  },

  onAdRewardDailyMaxChange(e) {
    this.setData({ adRewardDailyMax: (e.detail && e.detail.value) || '' });
  },

  onSaveAdRewardPointsChange(e) {
    this.setData({ saveAdRewardPoints: (e.detail && e.detail.value) || '' });
  },

  onSaveAdRewardDailyMaxChange(e) {
    this.setData({ saveAdRewardDailyMax: (e.detail && e.detail.value) || '' });
  },

  onLibraryAdSaveDailyMaxChange(e) {
    this.setData({
      libraryAdSaveDailyMax: (e.detail && e.detail.value) || '',
    });
  },

  onLibraryAdSavePointsPerAdChange(e) {
    this.setData({
      libraryAdSavePointsPerAd: (e.detail && e.detail.value) || '',
    });
  },

  onHomeFeedAdEveryChange(e) {
    this.setData({ homeFeedAdEvery: (e.detail && e.detail.value) || '' });
  },

  onLibraryGridAdEveryChange(e) {
    this.setData({ libraryGridAdEvery: (e.detail && e.detail.value) || '' });
  },

  onCostStaticChange(e) {
    this.setData({ costStatic: (e.detail && e.detail.value) || '' });
  },

  onCostAnimChange(e) {
    this.setData({ costAnim: (e.detail && e.detail.value) || '' });
  },

  onCostWallpaperChange(e) {
    this.setData({ costWallpaper: (e.detail && e.detail.value) || '' });
  },

  onCostAvatarChange(e) {
    this.setData({ costAvatar: (e.detail && e.detail.value) || '' });
  },

  onCostVideoChange(e) {
    this.setData({ costVideo: (e.detail && e.detail.value) || '' });
  },

  onCostLibraryStaticChange(e) {
    this.setData({ costLibraryStatic: (e.detail && e.detail.value) || '' });
  },

  onCostLibraryAnimChange(e) {
    this.setData({ costLibraryAnim: (e.detail && e.detail.value) || '' });
  },

  onLibrarySourceModeChange(e) {
    const id = String((e.currentTarget && e.currentTarget.dataset.id) || '').trim();
    const mode = String(
      (e.currentTarget && e.currentTarget.dataset.mode) || '',
    ).trim();
    if (!id || !mode) return;
    const list = (this.data.librarySources || []).map((row) => {
      if (row.id !== id) return row;
      const next = {
        ...row,
        pricingMode: mode,
      };
      next.dirty = this.librarySourceDirty(next);
      return next;
    });
    this.setData({ librarySources: list });
  },

  onLibrarySourceCostChange(e) {
    const id = String((e.currentTarget && e.currentTarget.dataset.id) || '').trim();
    const field = String(
      (e.currentTarget && e.currentTarget.dataset.field) || '',
    ).trim();
    if (!id || (field !== 'costStatic' && field !== 'costAnim')) return;
    const value = (e.detail && e.detail.value) || '';
    const list = (this.data.librarySources || []).map((row) => {
      if (row.id !== id) return row;
      const next = { ...row, [field]: value };
      next.dirty = this.librarySourceDirty(next);
      return next;
    });
    this.setData({ librarySources: list });
  },

  async onSaveLibrarySource(e) {
    const id = String((e.currentTarget && e.currentTarget.dataset.id) || '').trim();
    if (!id || this.data.librarySourceSavingId) return;
    const row = (this.data.librarySources || []).find((item) => item.id === id);
    if (!row) return;
    const mode = row.pricingMode || 'default';
    let costs;
    if (mode === 'custom') {
      const costStatic = Number(row.costStatic);
      const costAnim = Number(row.costAnim);
      if (
        Number.isNaN(costStatic) ||
        Number.isNaN(costAnim) ||
        costStatic < 0 ||
        costAnim < 0 ||
        costStatic > 999 ||
        costAnim > 999
      ) {
        wx.showToast({ title: '请填写 0～999 的静/动积分', icon: 'none' });
        return;
      }
      costs = {
        static: Math.floor(costStatic),
        anim: Math.floor(costAnim),
      };
    }
    this.setData({ librarySourceSavingId: id });
    try {
      const res = await callFunction('adminUpsertLibrary', {
        action: 'setSourceCosts',
        sourceId: id,
        mode,
        costs,
      });
      const data = (res && res.data) || {};
      const next = this.mapLibrarySource(
        {
          ...row,
          costs: Object.prototype.hasOwnProperty.call(data, 'costs')
            ? data.costs
            : mode === 'default'
              ? null
              : mode === 'free'
                ? { anim: 0, static: 0 }
                : costs,
          pricingMode: data.pricingMode || mode,
        },
        { syncSaved: true },
      );
      const list = (this.data.librarySources || []).map((item) =>
        item.id === id ? next : item,
      );
      this.setData({ librarySources: list });
      wx.showToast({ title: (res && res.message) || '已保存', icon: 'success' });
    } catch (err) {
      wx.showToast({
        title: (err && err.message) || '保存失败',
        icon: 'none',
      });
    } finally {
      this.setData({ librarySourceSavingId: '' });
    }
  },

  onCostBeadExportChange(e) {
    this.setData({ costBeadExport: (e.detail && e.detail.value) || '' });
  },

  onCostBeadAdvancedChange(e) {
    this.setData({ costBeadAdvanced: (e.detail && e.detail.value) || '' });
  },

  onCostImageExportChange(e) {
    this.setData({ costImageExport: (e.detail && e.detail.value) || '' });
  },

  onCostAvatarCreateChange(e) {
    this.setData({ costAvatarCreate: (e.detail && e.detail.value) || '' });
  },

  onCampaignTitleChange(e) {
    this.setData({ campaignTitle: (e.detail && e.detail.value) || '' });
  },

  onCampaignPointsChange(e) {
    this.setData({ campaignPoints: (e.detail && e.detail.value) || '' });
  },

  formatAlignSummary(data) {
    if (!data) return '';
    const ver = data.schemaVersion != null ? `schema v${data.schemaVersion}` : '';
    const parts = ver ? [ver] : [];
    const results = Array.isArray(data.results) ? data.results : [];
    if (results.length) {
      results.forEach((r) => {
        if (r.kind === 'indexes') {
          const fc = r.fieldCounts || {};
          if (data.dryRun) {
            parts.push(
              `${r.label || r.id}：写入时确保 ${fc.planned || r.scanned || 0} 个索引`,
            );
            return;
          }
          const bits = [];
          if (fc.created) bits.push(`新建 ${fc.created}`);
          if (fc.skipped) bits.push(`已有 ${fc.skipped}`);
          if (fc.failed) bits.push(`失败 ${fc.failed}`);
          parts.push(
            bits.length
              ? `${r.label || r.id}：${bits.join(' · ')}`
              : `${r.label || r.id}：已齐`,
          );
          return;
        }
        const verb = data.dryRun ? '需改' : '已改';
        const line = `${r.label || r.id}：扫 ${r.scanned || 0}，${verb} ${r.patched || 0}`;
        const keys = Object.keys(r.fieldCounts || {});
        if (keys.length) {
          parts.push(
            `${line}（${keys
              .map((k) => `${k}×${r.fieldCounts[k]}`)
              .slice(0, 6)
              .join('、')}）`,
          );
        } else {
          parts.push(`${line} · 已齐`);
        }
      });
      return parts.join('\n');
    }
    // 兼容旧返回
    parts.push(
      `合计扫描 ${data.scanned || 0}，${data.dryRun ? '需对齐' : '已对齐'} ${data.patched || 0}`,
    );
    return parts.join('\n');
  },

  async loadSchemaInfo() {
    try {
      const res = await callFunction('adminAlignSchema', { action: 'info' });
      const data = (res && res.data) || {};
      const n = (data.aligners || []).length;
      this.setData({
        schemaVersionText: `当前代码 schema v${data.schemaVersion || '—'} · ${n} 项对齐规则`,
      });
    } catch (e) {
      /* 未部署云函数时忽略 */
    }
  },

  onAlignSchema() {
    if (this.data.repairing || this.data.saving || this.data.granting) return;
    wx.showModal({
      title: '对齐云库结构',
      content:
        '按当前代码 schema 扫描线上数据（合集、积分配置等），缺字段补默认；并确保热门/最新列表复合索引。是否开始？',
      confirmText: '开始扫描',
      success: (r) => {
        if (r.confirm) this.doAlignSchema();
      },
    });
  },

  async doAlignSchema() {
    this.setData({ repairing: true, repairResultText: '' });
    wx.showLoading({ title: '扫描中', mask: true });
    try {
      const scanRes = await callFunction('adminAlignSchema', { action: 'scan' });
      const scanData = (scanRes && scanRes.data) || {};
      if (scanData.schemaVersion != null) {
        this.setData({
          schemaVersionText: `当前代码 schema v${scanData.schemaVersion} · ${(scanData.aligners || []).length} 项对齐规则`,
        });
      }
      wx.hideLoading();

      const need = Number(scanData.patched) || 0;
      if (!need) {
        // 字段已齐：仍一键补索引（幂等）
        wx.showLoading({ title: '补索引中', mask: true });
        const idxRes = await callFunction('adminAlignSchema', {
          action: 'ensureIndexes',
        });
        wx.hideLoading();
        const idxData = (idxRes && idxRes.data) || {};
        const text = [
          this.formatAlignSummary(scanData),
          this.formatAlignSummary({ ...idxData, dryRun: false }),
        ]
          .filter(Boolean)
          .join('\n');
        this.setData({ repairResultText: text || '字段已齐，索引已检查' });
        wx.showModal({
          title: '对齐完成',
          content: text || '字段已齐；索引已检查/补齐。',
          showCancel: false,
        });
        return;
      }

      const confirmed = await new Promise((resolve) => {
        wx.showModal({
          title: '确认写入',
          content: this.formatAlignSummary(scanData),
          confirmText: '写入云库',
          success: (r) => resolve(!!r.confirm),
          fail: () => resolve(false),
        });
      });
      if (!confirmed) return;

      wx.showLoading({ title: '写入中', mask: true });
      const applyRes = await callFunction('adminAlignSchema', {
        action: 'applyAll',
      });
      wx.hideLoading();
      const applyData = (applyRes && applyRes.data) || {};
      const pointsChanged = !!(applyData.points && applyData.points.patched);
      const results = applyData.results || [];
      if (
        pointsChanged ||
        results.some((r) => r.id === 'app_config.points' && r.changed)
      ) {
        await this.loadSettings();
      }
      const text = this.formatAlignSummary({
        ...applyData,
        dryRun: false,
      });
      this.setData({ repairResultText: text });
      wx.showModal({
        title: '对齐完成',
        content: applyRes.message || text || '已完成',
        showCancel: false,
      });
    } catch (e) {
      wx.hideLoading();
      wx.showToast({ title: (e && e.message) || '对齐失败', icon: 'none' });
    } finally {
      this.setData({ repairing: false });
    }
  },

  async onSave() {
    if (this.data.saving || this.data.granting || this.data.repairing) return;
    const welcomeGiftPoints = Number(this.data.welcomeGiftPoints);
    const checkinPoints = Number(this.data.checkinPoints);
    const oaBonusPoints = Number(this.data.oaBonusPoints);
    const adRewardPoints = Number(this.data.adRewardPoints);
    const adRewardDailyMax = Number(this.data.adRewardDailyMax);
    const saveAdRewardPoints = Number(this.data.saveAdRewardPoints);
    const saveAdRewardDailyMax = Number(this.data.saveAdRewardDailyMax);
    const homeFeedAdEvery = Number(this.data.homeFeedAdEvery);
    const libraryGridAdEvery = Number(this.data.libraryGridAdEvery);
    const libraryAdSaveDailyMax = Number(this.data.libraryAdSaveDailyMax);
    const libraryAdSavePointsPerAd = Number(this.data.libraryAdSavePointsPerAd);
    const costStatic = Number(this.data.costStatic);
    const costAnim = Number(this.data.costAnim);
    const costWallpaper = Number(this.data.costWallpaper);
    const costAvatar = Number(this.data.costAvatar);
    const costVideo = Number(this.data.costVideo);
    const costLibraryStatic = Number(this.data.costLibraryStatic);
    const costLibraryAnim = Number(this.data.costLibraryAnim);
    const costBeadExport = Number(this.data.costBeadExport);
    const costBeadAdvanced = Number(this.data.costBeadAdvanced);
    const costImageExport = Number(this.data.costImageExport);
    const costAvatarCreate = Number(this.data.costAvatarCreate);
    const packIntroDealDays = Number(this.data.packIntroDealDays);
    const packPostIntroCostMul = Number(this.data.packPostIntroCostMul);
    const puzzleDailyMax = Number(this.data.puzzleDailyMax);
    const puzzleDailyBonus = Number(this.data.puzzleDailyBonus);
    const puzzleRankFirst = Number(this.data.puzzleRankFirst);
    const puzzleRankSecond = Number(this.data.puzzleRankSecond);
    const puzzleRankThird = Number(this.data.puzzleRankThird);
    const puzzleStreakMinDays = Number(this.data.puzzleStreakMinDays);
    const puzzleStreakReward = Number(this.data.puzzleStreakReward);
    const puzzleDifficulties = (this.data.puzzleDifficulties || []).map((row) =>
      decorateDifficulty(row),
    );
    const costOk = (n) => !Number.isNaN(n) && n >= 1 && n <= 999;
    if (
      Number.isNaN(welcomeGiftPoints) ||
      welcomeGiftPoints < 0 ||
      Number.isNaN(checkinPoints) ||
      checkinPoints < 0 ||
      Number.isNaN(oaBonusPoints) ||
      oaBonusPoints < 0 ||
      Number.isNaN(adRewardPoints) ||
      adRewardPoints < 0 ||
      Number.isNaN(adRewardDailyMax) ||
      adRewardDailyMax < 0 ||
      Number.isNaN(saveAdRewardPoints) ||
      saveAdRewardPoints < 0 ||
      Number.isNaN(saveAdRewardDailyMax) ||
      saveAdRewardDailyMax < 0 ||
      Number.isNaN(homeFeedAdEvery) ||
      homeFeedAdEvery < 0 ||
      homeFeedAdEvery > 20 ||
      Number.isNaN(libraryGridAdEvery) ||
      libraryGridAdEvery < 0 ||
      libraryGridAdEvery > 40 ||
      (libraryGridAdEvery > 0 && libraryGridAdEvery < 4) ||
      Number.isNaN(libraryAdSaveDailyMax) ||
      libraryAdSaveDailyMax < 0 ||
      libraryAdSaveDailyMax > 100 ||
      Number.isNaN(libraryAdSavePointsPerAd) ||
      libraryAdSavePointsPerAd < 1 ||
      libraryAdSavePointsPerAd > 99 ||
      !costOk(costStatic) ||
      !costOk(costAnim) ||
      !costOk(costWallpaper) ||
      !costOk(costAvatar) ||
      !costOk(costVideo) ||
      !costOk(costLibraryStatic) ||
      !costOk(costLibraryAnim) ||
      !costOk(costBeadExport) ||
      !costOk(costBeadAdvanced) ||
      !costOk(costImageExport) ||
      !costOk(costAvatarCreate) ||
      Number.isNaN(packIntroDealDays) ||
      packIntroDealDays < 1 ||
      packIntroDealDays > 30 ||
      Number.isNaN(packPostIntroCostMul) ||
      packPostIntroCostMul < 1 ||
      packPostIntroCostMul > 10 ||
      Number.isNaN(puzzleDailyMax) ||
      puzzleDailyMax < 1 ||
      puzzleDailyMax > 30 ||
      Number.isNaN(puzzleDailyBonus) ||
      puzzleDailyBonus < 0 ||
      puzzleDailyBonus > 99 ||
      Number.isNaN(puzzleRankFirst) ||
      puzzleRankFirst < 0 ||
      puzzleRankFirst > 99 ||
      Number.isNaN(puzzleRankSecond) ||
      puzzleRankSecond < 0 ||
      puzzleRankSecond > 99 ||
      Number.isNaN(puzzleRankThird) ||
      puzzleRankThird < 0 ||
      puzzleRankThird > 99 ||
      Number.isNaN(puzzleStreakMinDays) ||
      puzzleStreakMinDays < 2 ||
      puzzleStreakMinDays > 30 ||
      Number.isNaN(puzzleStreakReward) ||
      puzzleStreakReward < 0 ||
      puzzleStreakReward > 99 ||
      puzzleDifficulties.some((d) => Number.isNaN(d.reward) || d.reward < 0 || d.reward > 99)
    ) {
      wx.showToast({
        title: '请填写有效数字（单价 1～999，拼图次数 1～30）',
        icon: 'none',
      });
      return;
    }
    this.setData({ saving: true });
    try {
      const [res, puzzleRes] = await Promise.all([
        callFunction('adminManagePoints', {
          action: 'set',
          welcomeGiftPoints,
          checkinPoints,
          oaBonusPoints,
          adRewardPoints,
          adRewardDailyMax,
          saveAdRewardPoints,
          saveAdRewardDailyMax,
          homeFeedAdEvery,
          libraryGridAdEvery,
          libraryAdSaveDailyMax,
          libraryAdSavePointsPerAd,
          costStatic,
          costAnim,
          costWallpaper,
          costAvatar,
          costVideo,
          costLibraryStatic,
          costLibraryAnim,
          costBeadExport,
          costBeadAdvanced,
          costImageExport,
          costAvatarCreate,
          packIntroDealEnabled: this.data.packIntroDealEnabled !== false,
          packIntroDealDays,
          packPostIntroCostMul,
        }),
        callFunction('puzzleGame', {
          action: 'adminSave',
          config: {
            enabled: this.data.puzzleEnabled !== false,
            dailyMaxClears: puzzleDailyMax,
            dailyClearBonus: puzzleDailyBonus,
            rankRewardEnabled: this.data.puzzleRankRewardOn !== false,
            rankRewardFirst: puzzleRankFirst,
            rankRewardSecond: puzzleRankSecond,
            rankRewardThird: puzzleRankThird,
            streakRewardEnabled: this.data.puzzleStreakRewardOn !== false,
            streakMinDays: puzzleStreakMinDays,
            streakRewardPoints: puzzleStreakReward,
            difficulties: puzzleDifficulties,
          },
        }),
      ]);
      const data = (res && res.data) || {};
      const puzzle = (puzzleRes && puzzleRes.data) || {};
      const nextEvery = data.homeFeedAdEvery ?? homeFeedAdEvery;
      const nextLibEvery = data.libraryGridAdEvery ?? libraryGridAdEvery;
      setHomeFeedAdEvery(nextEvery);
      setLibraryGridAdEvery(nextLibEvery);
      setLibraryAdSavePointsPerAd(
        data.libraryAdSavePointsPerAd ?? libraryAdSavePointsPerAd,
      );
      applyDownloadCostsFromSettings(data);
      applyPackIntroDealFromSettings(data);
      applyBeadCostsFromSettings(data);
      applyImageToolCostsFromSettings(data);
      applyTextFxCostsFromSettings(data);
      this.setData({
        welcomeGiftPoints: String(data.welcomeGiftPoints ?? welcomeGiftPoints),
        checkinPoints: String(data.checkinPoints ?? checkinPoints),
        oaBonusPoints: String(data.oaBonusPoints ?? oaBonusPoints),
        adRewardPoints: String(data.adRewardPoints ?? adRewardPoints),
        adRewardDailyMax: String(data.adRewardDailyMax ?? adRewardDailyMax),
        saveAdRewardPoints: String(
          data.saveAdRewardPoints ?? saveAdRewardPoints,
        ),
        saveAdRewardDailyMax: String(
          data.saveAdRewardDailyMax ?? saveAdRewardDailyMax,
        ),
        homeFeedAdEvery: String(nextEvery),
        libraryGridAdEvery: String(nextLibEvery),
        libraryAdSaveDailyMax: String(
          data.libraryAdSaveDailyMax ?? libraryAdSaveDailyMax,
        ),
        libraryAdSavePointsPerAd: String(
          data.libraryAdSavePointsPerAd ?? libraryAdSavePointsPerAd,
        ),
        costStatic: String(data.costStatic ?? costStatic),
        costAnim: String(data.costAnim ?? costAnim),
        costWallpaper: String(data.costWallpaper ?? costWallpaper),
        costAvatar: String(data.costAvatar ?? costAvatar),
        costVideo: String(data.costVideo ?? costVideo),
        costLibraryStatic: String(data.costLibraryStatic ?? costLibraryStatic),
        costLibraryAnim: String(data.costLibraryAnim ?? costLibraryAnim),
        costBeadExport: String(data.costBeadExport ?? costBeadExport),
        costBeadAdvanced: String(data.costBeadAdvanced ?? costBeadAdvanced),
        costImageExport: String(data.costImageExport ?? costImageExport),
        costAvatarCreate: String(data.costAvatarCreate ?? costAvatarCreate),
        packIntroDealEnabled: data.packIntroDealEnabled !== false,
        packIntroDealDays: String(
          data.packIntroDealDays != null ? data.packIntroDealDays : packIntroDealDays,
        ),
        packPostIntroCostMul: String(
          data.packPostIntroCostMul != null
            ? data.packPostIntroCostMul
            : packPostIntroCostMul,
        ),
        puzzleEnabled: puzzle.enabled !== false,
        puzzleDailyMax: String(
          puzzle.dailyMaxClears != null ? puzzle.dailyMaxClears : puzzleDailyMax,
        ),
        puzzleDailyBonus: String(
          puzzle.dailyClearBonus != null ? puzzle.dailyClearBonus : puzzleDailyBonus,
        ),
        puzzleRankRewardOn: puzzle.rankRewardEnabled !== false,
        puzzleRankFirst: String(
          puzzle.rankRewardFirst != null ? puzzle.rankRewardFirst : puzzleRankFirst,
        ),
        puzzleRankSecond: String(
          puzzle.rankRewardSecond != null ? puzzle.rankRewardSecond : puzzleRankSecond,
        ),
        puzzleRankThird: String(
          puzzle.rankRewardThird != null ? puzzle.rankRewardThird : puzzleRankThird,
        ),
        puzzleStreakRewardOn: puzzle.streakRewardEnabled !== false,
        puzzleStreakMinDays: String(
          puzzle.streakMinDays != null ? puzzle.streakMinDays : puzzleStreakMinDays,
        ),
        puzzleStreakReward: String(
          puzzle.streakRewardPoints != null
            ? puzzle.streakRewardPoints
            : puzzleStreakReward,
        ),
        puzzleDifficulties: mapPuzzleRows(puzzle.difficulties || puzzleDifficulties),
      });
      wx.showToast({ title: res.message || '已保存', icon: 'success' });
    } catch (e) {
      wx.showToast({ title: (e && e.message) || '保存失败', icon: 'none' });
    } finally {
      this.setData({ saving: false });
    }
  },

  onGrant() {
    if (this.data.granting || this.data.saving || this.data.repairing) return;
    const title = String(this.data.campaignTitle || '').trim();
    const points = Number(this.data.campaignPoints);
    if (!title) {
      wx.showToast({ title: '请填写活动标题', icon: 'none' });
      return;
    }
    if (Number.isNaN(points) || points < 1) {
      wx.showToast({ title: '积分至少为 1', icon: 'none' });
      return;
    }
    const n = this.data.userCount || 0;
    wx.showModal({
      title: '确认发放',
      content: `将给当前已注册的 ${n} 名用户各发放 ${points} 积分（标题：${title}）。从未登录的用户不会收到。是否继续？`,
      confirmText: '确认发放',
      success: (r) => {
        if (r.confirm) this.doGrant(title, points);
      },
    });
  },

  async doGrant(title, points) {
    this.setData({ granting: true });
    wx.showLoading({ title: '发放中', mask: true });
    try {
      const res = await callFunction('adminManagePoints', {
        action: 'grantCampaign',
        title,
        points,
      });
      wx.hideLoading();
      wx.showModal({
        title: '发放完成',
        content: res.message || '已发放',
        showCancel: false,
      });
      this.setData({ campaignTitle: '', campaignPoints: '10' });
      this.loadSettings();
    } catch (e) {
      wx.hideLoading();
      wx.showToast({ title: (e && e.message) || '发放失败', icon: 'none' });
    } finally {
      this.setData({ granting: false });
    }
  },
});
