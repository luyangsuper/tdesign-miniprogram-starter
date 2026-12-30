import { callFunction, getTempFileURLs } from '~/utils/cloud';
import {
  buildAlphaMaskCanvas,
  buildTextureField,
  loadOffscreenImage,
  renderTemplateToDataUrl,
} from '~/utils/textTemplateRender';
import {
  prefetchPackDetail,
  warmSubpackages,
} from '~/utils/navPrefetch';
import {
  forgetTempUrl,
  packCoverCacheKey,
  packPreviewCacheKey,
  peekTempUrl,
  rememberTempUrl,
  reuseTempUrl,
} from '~/utils/tempUrlCache';
import {
  formatBatchResultTip,
  runBatchDownload,
} from '~/utils/batchDownload';
import { getOpenId, resolveIsAdmin } from '~/utils/auth';
import {
  CATEGORY_FILTER_ALL,
  categoryTagStyle,
  metaTagStyle,
} from '~/utils/categories';
import {
  ensurePackMoodOverlayUrls,
  resolvePackMood,
} from '~/utils/packMood';
import {
  CONTENT_TYPE_ALL,
  coerceBrowseContentType,
  contentTypeChipStyle,
  contentTypeColorStyle,
  contentTypeFilterLabel,
  contentTypeFilterOptions,
  contentTypeIconSrc,
  contentTypeLabel,
  formatItemCount,
  isEmojiType,
  normalizeContentType,
} from '~/utils/contentType';
import {
  getCachedEntitlement,
  setCachedEntitlement,
  spendablePoints,
} from '~/utils/entitlement';
import { promptSaveAdForPoints } from '~/utils/adReward';
import {
  applyHomeFeedAdEveryFromSettings,
  applyLibraryGridAdEveryFromSettings,
  getNativeHomeFeedAdUnitId,
  resolveHomeFeedAdEvery,
  shouldShowHomeFeedAds,
} from '~/utils/nativeAd';
import { applyLibraryAdSaveFromSettings } from '~/utils/libraryAdSave';
import {
  applyPendingPointGifts,
  formatGiftAffordLine,
  markActivityGiftsAcked,
  summarizePendingPointGifts,
} from '~/utils/giftHint';
import {
  getPendingWhatsNew,
  getWhatsNewPanel,
  markWhatsNewSeen,
} from '~/utils/whatsNew';
import {
  applyPendingLotteryInvites,
  applyPendingLotteryResults,
} from '~/utils/lotteryHint';
import {
  applyDownloadCostsFromSettings,
  downloadCost,
  downloadCostForPack,
} from '~/utils/pricing';
import { applyBeadCostsFromSettings } from '~/utils/beadCosts';
import { applyImageToolCostsFromSettings } from '~/utils/imageToolCosts';
import { applyTextFxCostsFromSettings } from '~/utils/textFxCosts';
import { getCustomNavMetrics, getWindowInfoSafe } from '~/utils/systemInfo';
import { resolvePreviewRowCount } from '~/utils/previewRowCount';
import {
  requestNewPackSubscribe,
  shouldShowNewPackGuide,
} from '~/utils/subscribe';
import {
  applyThemeToPage,
  applyThemeToTabBar,
  getThemeBrand,
  getThemeStyle,
  resolveCategorySwatch,
} from '~/utils/theme';
import {
  clearHomeSnapshot,
  readHomeSnapshot,
  writeHomeSnapshot,
} from '~/utils/homeSnapshot';
import {
  getHomePref,
  reorderFiltersByPref,
  resolveHomePrefCategoryId,
} from '~/utils/homePref';
import {
  addToFavorites,
  shareAppMessage,
  shareTimeline,
} from '~/utils/share';
import {
  getActiveFestival,
  getFestivalAssets,
  notifyFestivalAccessChange,
} from '~/utils/festival';
const CONFIRM_ICONS = {
  warn: '/static/emoji/warn.png',
  static: '/static/emoji/static.png',
  anim: '/static/emoji/anim.png',
};

/** 表情/头像 → 四预览行；壁纸 → 封面卡 */
function isPreviewRowPack(pack) {
  if (!pack || pack.isAd) return false;
  const t = String(pack.contentType || 'emoji').trim() || 'emoji';
  return t === 'emoji' || t === 'avatar';
}

function enrichPreviewRowPack(pack, rowCount = 4) {
  if (!pack) return pack;
  const slotsWanted = Math.max(3, Math.min(6, Number(rowCount) || 4));
  const cover = String(pack.coverUrl || '').trim();
  const rawUrls = Array.isArray(pack.previewUrls)
    ? pack.previewUrls.map((u) => String(u || '').trim())
    : [];
  const rawIds = Array.isArray(pack.previewFileIDs)
    ? pack.previewFileIDs.map((id) => String(id || '').trim())
    : [];
  // 不再用封面拼图灌满空槽；保留 url/fileID 下标对齐（换签中可能短暂无 url）
  const rawReload = Array.isArray(pack.previewReloadKeys)
    ? pack.previewReloadKeys.map((n) => Number(n) || 0)
    : [];
  const previewUrls = [];
  const previewFileIDs = [];
  const previewReloadKeys = [];
  const slotN = Math.min(slotsWanted, Math.max(rawUrls.length, rawIds.length));
  for (let i = 0; i < slotN; i += 1) {
    const url = rawUrls[i] || '';
    const fileID = rawIds[i] || '';
    if (!url && !fileID) continue;
    previewUrls.push(url);
    previewFileIDs.push(fileID);
    previewReloadKeys.push(rawReload[i] || 0);
  }
  const emojiCount = Math.max(0, Number(pack.emojiCount) || 0);
  const previewCount = Math.max(
    0,
    Number(pack.previewCount) || emojiCount || previewUrls.length || 0,
  );
  const gridTotal = emojiCount > 0 ? emojiCount : previewCount;
  const slotShown = previewUrls.length;
  // 末格盖 +N：总数减去前面完整露出的张数
  const moreCount =
    slotShown > 0 && gridTotal > slotShown
      ? Math.max(0, gridTotal - (slotShown - 1))
      : slotShown > 0 && gridTotal > slotsWanted
        ? Math.max(0, gridTotal - (slotsWanted - 1))
        : 0;
  const contentType = normalizeContentType(pack.contentType);
  const createdAt = Number(pack.createdAt) || 0;
  const countUnit =
    contentType === 'avatar' || contentType === 'video' ? '个' : '张';
  const countText =
    String(pack.countText || '').trim() ||
    (gridTotal > 0 ? `${gridTotal} ${countUnit}` : '');
  const categoryName = String(pack.categoryName || '').trim();
  const categoryId = String(pack.categoryId || '').trim();
  const hasTextTemplate = !!pack.hasTextTemplate;
  const mood = resolvePackMood(pack);
  return {
    ...pack,
    contentType,
    contentTypeName:
      String(pack.contentTypeName || '').trim() || contentTypeLabel(contentType),
    categoryId,
    categoryName,
    categoryTagStyle: categoryName
      ? categoryTagStyle(categoryId, categoryName)
      : '',
    /** 动图标签：与角色分类同一套 t-tag light + 彩色底 */
    animTagStyle: metaTagStyle('count'),
    previewUrls,
    previewFileIDs,
    previewReloadKeys,
    previewSlots: previewUrls.map((url, i) => ({
      url,
      fileID: previewFileIDs[i] || '',
      cacheKey: pack._id ? `packPreview:${pack._id}:${i}` : '',
      key: `${previewFileIDs[i] || 'p'}-${i}-${previewReloadKeys[i] || 0}`,
      showMore: moreCount > 0 && i === previewUrls.length - 1,
    })),
    previewCount,
    emojiCount,
    moreCount,
    previewRowCount: slotsWanted,
    hasAnim: !!pack.hasAnim,
    hasTextTemplate,
    mood,
    moodId: mood ? mood.id : '',
    isNew: !!(mood && mood.id === 'fresh'),
    isHot: !!(mood && (mood.id === 'viral' || mood.id === 'popular')),
    createdAt,
    countText,
    coverFileID: pack.coverFileID || '',
    coverUrl: cover,
  };
}

/**
 * 混合信息流：
 * - 纯壁纸 → wall-grid（两列封面卡）
 * - 其它 → 按条：row（表情/头像）/ card（壁纸）+ 可选通栏广告
 */
function buildFeedBlocks(list, columnCount, every, showAds, previewRowCount = 4) {
  const items = (list || []).filter(Boolean);
  const insertAds = !!showAds && Number(every) > 0;
  const adEvery = Math.max(1, Number(every) || 6);

  const allWallpaper =
    items.length > 0 &&
    items.every((p) => String(p.contentType || '') === 'wallpaper');

  if (allWallpaper) {
    const packs = [];
    let adSeq = 0;
    items.forEach((p, i) => {
      packs.push(p);
      if (insertAds && (i + 1) % adEvery === 0 && i + 1 < items.length) {
        packs.push({
          _id: `feed-ad-${adSeq}`,
          key: `ad-${adSeq}`,
          isAd: true,
          hidden: false,
        });
        adSeq += 1;
      }
    });
    return [{ key: 'wall-all', type: 'wall-grid', packs }];
  }

  const blocks = [];
  let adSeq = 0;
  items.forEach((p, i) => {
    if (isPreviewRowPack(p)) {
      const pack = enrichPreviewRowPack(p, previewRowCount);
      blocks.push({
        key: `row-${pack._id}`,
        type: 'row',
        pack,
      });
    } else {
      blocks.push({
        key: `card-${p._id}`,
        type: 'card',
        pack: p,
      });
    }
    if (insertAds && (i + 1) % adEvery === 0 && i + 1 < items.length) {
      blocks.push({
        key: `ad-${adSeq}`,
        type: 'ad',
        isAd: true,
        hidden: false,
      });
      adSeq += 1;
    }
  });
  return blocks;
}

/** 列表元数据内存缓存；封面链另用 tempUrlCache，过期则静默换签 */
const LIST_CACHE_TTL = 2 * 60 * 1000;
/** 瀑布流滚过该高度（px）后显示回到顶部 */
const BACK_TOP_VISIBLE = 400;
/** 节流同步 scrollTop 给 t-back-top，避免每帧 setData */
const BACK_TOP_SYNC_MS = 80;

function listCacheKey(categoryId, keyword, contentType) {
  return `${categoryId || 'all'}::${contentType || 'all'}::${String(keyword || '').trim()}`;
}
Page({
  data: {
    enable: false,
    loading: true,
    /** 列表真源在 this._list，避免与 feedPages 双份 setData */
    listCount: 0,
    /** 列表首屏/换筛入场动画开关（短时） */
    feedEnter: false,
    columns: [[], []],
    /** 分段混合信息流：按页二维数组，避免分页追加整表 setData */
    feedPages: [],
    nativeAdUnitId: getNativeHomeFeedAdUnitId(),
    showFeedAds: shouldShowHomeFeedAds(),
    page: 1,
    hasMore: true,
    loadingMore: false,
    /** 壁纸两列卡宽；混合流里单张壁纸卡也用此宽或通栏 */
    columnCount: 2,
    cardWidth: 0,
    fullCardWidth: 0,
    listGap: 6,
    rowGap: 6,
    keyword: '',
    searchExpanded: false,
    searchFocus: false,
    categoryId: CATEGORY_FILTER_ALL,
    contentType: CONTENT_TYPE_ALL,
    contentTypeName: contentTypeFilterLabel(CONTENT_TYPE_ALL),
    contentTypeIconSrc: contentTypeIconSrc(CONTENT_TYPE_ALL),
    contentTypeChipStyle: contentTypeChipStyle(CONTENT_TYPE_ALL),
    contentTypeFilters: contentTypeFilterOptions(),
    contentTypeSheetVisible: false,
    filters: [{ id: 'all', name: '全部', count: 0 }],
    /** filters 对应的 contentType；与当前类型不一致时角标不信 count，避免闪旧数字 */
    filtersContentType: CONTENT_TYPE_ALL,
    /** 当前筛选下的合集数，展示在分类下方，不写进标签 */
    listTotal: 0,
    isAdmin: false,
    deleteDialogVisible: false,
    deletePackId: '',
    deleteTitle: '',
    navHeight: 64,
    navBarStyle: '',
    /** 胶囊按钮几何，用于把「多选」贴在其左侧 */
    menuButton: {
      top: 48,
      height: 32,
      gap: 96,
    },
    /** 导航行搜索几何；展开样式用 searchBoxStyle 拼接，避免 wxml 拼串 */
    navSearchLeft: 12,
    navSearchRight: 160,
    searchBarHeight: 32,
    searchTop: 48,
    searchIconSize: '40rpx',
    searchBoxStyle: '',
    /** 仅固定分类栏高度；导航栏靠 t-navbar placeholder 占位，勿再叠加 */
    fixedOffset: 48,
    subscribeGuideVisible: false,
    themeStyle: '',
    themeBrand: '',
    festivalActive: true,
    festivalId: '',
    festivalClass: '',
    festivalStyle: '',
    festHeaderPx: 88,
    selectMode: false,
    selectedMap: {},
    selectedCount: 0,
    approxCount: 0,
    approxCost: 0,
    batchVariant: 'static',
    /** 批量已锁定的合集类型；空表示尚未选中 */
    batchContentType: '',
    batchTypeName: '',
    batchContentTypeIconSrc: contentTypeIconSrc(CONTENT_TYPE_ALL),
    batchContentTypeColorStyle: contentTypeColorStyle(CONTENT_TYPE_ALL),
    batchShowVariant: true,
    batchUnitLabel: '张',
    batchMetaText: '已选 0 个合集',
    batchSaving: false,
    /** 首页素材库入口右侧随机三图 */
    libBannerThumbs: [],
    /** 今日趣图入口卡（与发现素材同高） */
    dailyFeedList: [],
    dailyFeedLoading: false,
    dailyFeedReady: false,
    dailyFeedDesc: '单张分享 · 点开即存',
    /** 首页搜索命中的素材库条目 */
    libSearchHits: [],
    libSearchLoading: false,
    /** 首页搜索实时合成的静态改字表情（限 6 条，可换一批） */
    tplSearchHits: [],
    tplSearchLoading: false,
    tplSearchPage: 1,
    tplSearchHasMore: false,
    tplSearchTotal: 0,
    confirmVisible: false,
    confirmTitle: '',
    confirmContent: '',
    confirmIcon: '',
    confirmOkText: '确认保存',
    giftVisible: false,
    giftPoints: 0,
    giftAffordLine: '',
    whatsNewVisible: false,
    whatsNewBadge: false,
    whatsNewTitle: '更新说明',
    whatsNewVersion: '',
    whatsNewFromVersion: '',
    whatsNewShowUpgrade: false,
    whatsNewReleases: [],
    activityGiftVisible: false,
    activityGiftTitle: '',
    activityGiftPoints: 0,
    activityGiftAffordLine: '',
    activityGiftTip: '感谢参与趣图铺子活动',
    /** 列表翻页动画：enter-left / enter-right / 空 */
    pageAnim: '',
    /** 跟手位移（px），横滑时内容跟着走 */
    swipeX: 0,
    /** 是否正在跟手拖拽（关 transition） */
    swipeDragging: false,
    /** 横滑时锁住瀑布流纵向滚动，避免双轴抢主线程卡顿 */
    swipeScrollLock: false,
    /** scroll-view 明确高度（px） */
    scrollerHeight: 500,
    /** 仅用于程序化滚回顶部（0 / 0.01 交替，勿跟手写回） */
    scrollerTop: 0,
    /** scroll-into-view 锚点 id，回到顶部兜底 */
    scrollerIntoView: '',
    /** 同步给 t-back-top 判断显隐 */
    listScrollTop: 0,
    backTopVisible: BACK_TOP_VISIBLE,
    /** 分类条横向滚动位置（手动算，留给左侧边距） */
    catScrollLeft: 0,
    /** 滑动露白提示 */
    swipeHintLeft: {
      show: false,
      opacity: 0,
      revealWidth: 0,
      icon: '/static/emoji/swipe-prev.png',
      title: '',
      name: '',
    },
    swipeHintRight: {
      show: false,
      opacity: 0,
      revealWidth: 0,
      icon: '/static/emoji/swipe-next.png',
      title: '',
      name: '',
    },
  },

  _listSeq: 0,
  _catSeq: 0,
  _listCache: null,
  _confirmResolve: null,
  /** 列表区左右滑切分类 */
  _touchStartX: 0,
  _touchStartY: 0,
  _touchTracking: false,
  _touchLocked: '', // '' | 'h' | 'v' — 锁定手势轴，避免斜滑误切
  _swipeSwitching: false,
  _lastSwipeSetAt: 0,
  _listScrollTop: 0,
  _backTopSyncTimer: null,
  _intoViewClearTimer: null,
  _hintMeta: null,
  /** 下拉刷新进行中，防止 refresher-triggered 回写重复进 onRefresh */
  _freshing: false,

  onShow() {
    // 首帧只做轻量同步，保证从二级页返回/切 Tab 先出画面
    applyThemeToPage(this);
    applyThemeToTabBar();
    this.updateLayout();
    this.refreshFestivalDecor();
    // 真机吸顶栏高度偶发首测偏小，回前台再量一次，避免入口卡贴分类
    setTimeout(() => this.measureFixedBar(), 80);
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      const bar = this.getTabBar();
      if (typeof bar.setSelected === 'function') bar.setSelected('home');
      else bar.setData({ value: 'home' });
    }

    if (this._homeShowDeferTimer) {
      clearTimeout(this._homeShowDeferTimer);
      this._homeShowDeferTimer = null;
    }
    const runDeferred = () => {
      this._homeShowDeferTimer = null;
      // refreshAdmin 内已含 refreshFeedAdGate，勿再调一次
      this.refreshAdmin();
      this.loadDailyFeed();
      this.maybeShowWelcomeGift();
      this.syncWhatsNewBadge();
      this.maybeShowActivityGift();
      const now = Date.now();
      if (!this._pendingPullAt || now - this._pendingPullAt > 25 * 1000) {
        this._pendingPullAt = now;
        this.pullPendingActivityGifts();
      }
      this.startActivityGiftPoll();
      this.maybeShowSubscribeGuide();
      try {
        const app = getApp();
        if (this._pendingHomePrefApply) {
          this._pendingHomePrefApply = false;
          if (app.globalData) app.globalData.homeNeedRefresh = false;
          this.applyHomePrefOnBoot({ forceReload: true });
          return;
        }
        if (app.globalData && app.globalData.homeNeedRefresh) {
          app.globalData.homeNeedRefresh = false;
          this.clearListCache();
          clearHomeSnapshot();
          this.loadCategories();
          this.loadList(true, { force: true, forceRefresh: true });
        }
      } catch (e) {
        /* ignore */
      }
    };
    if (typeof wx !== 'undefined' && typeof wx.nextTick === 'function') {
      wx.nextTick(() => {
        this._homeShowDeferTimer = setTimeout(runDeferred, 24);
      });
    } else {
      this._homeShowDeferTimer = setTimeout(runDeferred, 24);
    }
  },

  onHide() {
    if (this._homeShowDeferTimer) {
      clearTimeout(this._homeShowDeferTimer);
      this._homeShowDeferTimer = null;
    }
    this.stopActivityGiftPoll();
  },

  refreshFestivalDecor() {
    const fest = getActiveFestival();
    const nav = Number(this.data.navHeight) || 64;
    /* 顶栏图盖满导航（含状态栏）；上传 4:1，展示跟导航同高 */
    const festHeaderPx = Math.max(48, Math.round(nav));
    const assets = fest ? getFestivalAssets(fest.id) : {};
    /* 无顶栏图时不要透明导航+白字，否则浅底上看不清 */
    const hasBanner = !!(assets && assets.banner);
    const festivalId = fest ? fest.id : '';
    const festivalStyle = fest
      ? [
          `--fest-accent:${fest.accent || 'var(--td-brand-color)'}`,
          hasBanner
            ? `--fest-nav-color:${fest.navColor || '#ffffff'}`
            : '',
        ]
          .filter(Boolean)
          .join(';')
      : '';
    const festivalClass = fest
      ? [hasBanner ? 'home--fest' : '', `home--fest-${fest.id}`]
          .filter(Boolean)
          .join(' ')
      : '';
    if (
      this.data.festivalId === festivalId &&
      this.data.festivalClass === festivalClass &&
      this.data.festivalStyle === festivalStyle &&
      this.data.festHeaderPx === festHeaderPx
    ) {
      return;
    }
    this.setData({
      festivalId,
      festivalClass,
      festivalStyle,
      festHeaderPx,
    });
  },

  onShareAppMessage() {
    return shareAppMessage();
  },

  onShareTimeline() {
    return shareTimeline();
  },

  onAddToFavorites() {
    return addToFavorites();
  },

  /** 拉取云端待弹活动积分 / 抽奖（覆盖「正在用」的用户，不必冷启动） */
  async pullPendingActivityGifts() {
    if (this._pullingActivityGifts || this._closingActivityGift) return;
    this._pullingActivityGifts = true;
    try {
      const [res, lotteryPending] = await Promise.all([
        callFunction('userEntitlement', { action: 'get' }),
        // pending 内会懒开奖，再返回最新队列
        callFunction('userLottery', { action: 'pending' }).catch(() => null),
      ]);
      if (res && res.entitlement) {
        setCachedEntitlement(res.entitlement);
        notifyFestivalAccessChange();
        this.refreshFestivalDecor();
      }
      if (res && res.homeFeedAdEvery != null) {
        applyHomeFeedAdEveryFromSettings(res);
      }
      if (res && res.libraryGridAdEvery != null) {
        applyLibraryGridAdEveryFromSettings(res);
      }
      applyLibraryAdSaveFromSettings(res || {});
      applyDownloadCostsFromSettings(res || {});
      applyBeadCostsFromSettings(res || {});
      applyImageToolCostsFromSettings(res || {});
      applyTextFxCostsFromSettings(res || {});
      // 权益（VIP）或间隔变化后重建分段，避免留下空广告位/段界空白
      this.refreshFeedAdGate();
      applyPendingPointGifts(res && res.pendingPointGifts);
      const lotData = (lotteryPending && lotteryPending.data) || {};
      applyPendingLotteryInvites(
        lotData.pendingLotteryInvites || (res && res.pendingLotteryInvites),
        { replace: true },
      );
      // 结果只信 userLottery.pending（已校验参与）；entitlement 不再带结果
      if (Array.isArray(lotData.pendingLotteryResults)) {
        applyPendingLotteryResults(lotData.pendingLotteryResults, {
          replace: true,
        });
      }
      // 有弹窗占用时只合并队列，不抢焦点；抽奖弹窗由 lottery-host 负责
      if (!this.data.activityGiftVisible) this.maybeShowActivityGift();
    } catch (e) {
      /* ignore */
    } finally {
      this._pullingActivityGifts = false;
    }
  },

  startActivityGiftPoll() {
    this.stopActivityGiftPoll();
    // 停留首页时轻量轮询，管理员刚发放也能很快看到
    this._activityGiftPollTimer = setInterval(() => {
      this.pullPendingActivityGifts();
    }, 15000);
  },

  stopActivityGiftPoll() {
    if (this._activityGiftPollTimer) {
      clearInterval(this._activityGiftPollTimer);
      this._activityGiftPollTimer = null;
    }
  },

  maybeShowWelcomeGift() {
    try {
      const app = getApp();
      const gift = app.globalData && app.globalData.pendingWelcomeGift;
      const points = gift && Number(gift.points);
      if (!points || points <= 0) return;
      if (
        this.data.giftVisible ||
        this.data.whatsNewVisible ||
        this.data.subscribeGuideVisible
      ) {
        return;
      }
      app.globalData.pendingWelcomeGift = null;
      this.setData({
        giftVisible: true,
        giftPoints: points,
        giftAffordLine: formatGiftAffordLine(points),
      });
    } catch (e) {
      /* ignore */
    }
  },

  closeWelcomeGift() {
    const openid = getOpenId();
    if (openid) {
      try {
        wx.setStorageSync(`welcome_gift_shown_${openid}`, 1);
      } catch (e) {
        /* ignore */
      }
    }
    this.setData({ giftVisible: false });
    this.syncWhatsNewBadge();
    this.maybeShowActivityGift();
  },

  /** 不再自动弹更新说明；仅顶栏红点提示 */
  syncWhatsNewBadge() {
    try {
      const pending = !!getPendingWhatsNew();
      if (pending !== this.data.whatsNewBadge) {
        this.setData({ whatsNewBadge: pending });
      }
    } catch (e) {
      /* ignore */
    }
  },

  onBrandTap() {
    this.openWhatsNew();
  },

  openWhatsNew() {
    try {
      const panel = getWhatsNewPanel();
      if (!panel) {
        wx.showToast({ title: '暂无更新说明', icon: 'none' });
        return;
      }
      this.setData({
        whatsNewVisible: true,
        whatsNewTitle: panel.title,
        whatsNewVersion: panel.version,
        whatsNewFromVersion: panel.fromVersion || '',
        whatsNewShowUpgrade: !!panel.showUpgrade,
        whatsNewReleases: panel.releases || [],
      });
    } catch (e) {
      /* ignore */
    }
  },

  closeWhatsNew() {
    if (this._closingWhatsNew) return;
    this._closingWhatsNew = true;
    markWhatsNewSeen(this.data.whatsNewVersion);
    this.setData({ whatsNewVisible: false, whatsNewBadge: false });
    this._closingWhatsNew = false;
    this.maybeShowWelcomeGift();
    this.maybeShowActivityGift();
    this.maybeShowSubscribeGuide();
  },

  onWhatsNewVisibleChange(e) {
    if (!(e.detail && e.detail.visible)) {
      this.closeWhatsNew();
    }
  },

  onGiftVisibleChange(e) {
    if (!(e.detail && e.detail.visible)) {
      this.closeWelcomeGift();
    }
  },

  goCheckinFromGift() {
    this.closeWelcomeGift();
    try {
      const app = getApp();
      if (app.globalData) app.globalData.openCheckinPopup = true;
    } catch (e) {
      /* ignore */
    }
    wx.switchTab({ url: '/pages/my/index' });
  },

  goLibrary() {
    warmSubpackages(['library']);
    wx.navigateTo({ url: '/pages/library/index' });
  },

  goDailyAll() {
    warmSubpackages(['library']);
    wx.navigateTo({
      url: '/pages/library/source/index?sourceId=jinri',
    });
  },

  onDailyTap(e) {
    const id = String(
      (e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.id) ||
        '',
    ).trim();
    const q = id
      ? `sourceId=jinri&itemId=${encodeURIComponent(id)}`
      : 'sourceId=jinri';
    warmSubpackages(['library']);
    wx.navigateTo({ url: `/pages/library/source/index?${q}` });
  },

  async loadDailyFeed() {
    if (this._loadingDailyFeed) return;
    this._loadingDailyFeed = true;
    this.setData({ dailyFeedLoading: true });
    try {
      const res = await callFunction('listLibrary', {
        action: 'dailyFeed',
        limit: 3,
      });
      const data = (res && res.data) || {};
      const source = data.source || {};
      const list = (Array.isArray(data.list) ? data.list : [])
        .map((row) => {
          const costPoints =
            row.costPoints != null && Number.isFinite(Number(row.costPoints))
              ? Math.floor(Number(row.costPoints))
              : null;
          return {
            _id: row._id || row.id || '',
            name: String(row.name || '').trim(),
            previewUrl: String(row.previewUrl || '').trim(),
            previewFileID: String(row.previewFileID || '').trim(),
            costPoints,
            isFree: costPoints != null ? costPoints <= 0 : !!row.isFree,
          };
        })
        .filter((x) => x._id && (x.previewUrl || x.previewFileID))
        .slice(0, 3);
      // 仅「今天」有图才展示入口；todayCount 优先
      const todayCount = Number(source.todayCount);
      const count = Number.isFinite(todayCount) ? todayCount : list.length;
      const desc =
        count > 0 ? `今日上新 ${count} 张 · 点图预览` : '单张分享 · 点开即存';
      this.setData({
        dailyFeedList: list,
        dailyFeedDesc: desc,
        dailyFeedReady: true,
      });
    } catch (e) {
      console.warn('[home dailyFeed]', e);
      this.setData({
        dailyFeedList: [],
        dailyFeedReady: true,
      });
    } finally {
      this._loadingDailyFeed = false;
      this.setData({ dailyFeedLoading: false });
    }
  },

  /**
   * 首页「发现更多有趣素材」右侧三图：每次冷启动随机抽一次，本会话内复用
   */
  async ensureLibBannerThumbs() {
    try {
      const app = getApp();
      const cached =
        app &&
        app.globalData &&
        Array.isArray(app.globalData.homeLibBannerThumbs)
          ? app.globalData.homeLibBannerThumbs
          : null;
      if (cached && cached.length) {
        const slots = cached
          .map((s) =>
            typeof s === 'string'
              ? { url: String(s).trim(), fileId: '' }
              : {
                  url: String((s && s.url) || '').trim(),
                  fileId: String((s && s.fileId) || '').trim(),
                },
          )
          .filter((s) => s.url)
          .slice(0, 3);
        if (
          JSON.stringify(this.data.libBannerThumbs || []) !==
          JSON.stringify(slots)
        ) {
          this.setData({ libBannerThumbs: slots });
        }
        return;
      }
      if (this._loadingLibBannerThumbs) return;
      this._loadingLibBannerThumbs = true;
      const res = await callFunction('listLibrary', {
        action: 'randomPreviews',
        limit: 3,
      });
      const data = (res && res.data) || {};
      let slots = Array.isArray(data.slots) ? data.slots : [];
      if (!slots.length && Array.isArray(data.urls)) {
        slots = data.urls.map((u) => ({ url: u, fileId: '' }));
      }
      slots = slots
        .map((s) => ({
          url: String((s && s.url) || '').trim(),
          fileId: String((s && s.fileId) || '').trim(),
        }))
        .filter((s) => s.url)
        .slice(0, 3);
      if (app && app.globalData) {
        app.globalData.homeLibBannerThumbs = slots;
      }
      this.setData({ libBannerThumbs: slots });
    } catch (e) {
      console.warn('[home lib banner thumbs]', e);
    } finally {
      this._loadingLibBannerThumbs = false;
    }
  },

  maybeShowActivityGift() {
    try {
      if (
        this.data.giftVisible ||
        this.data.whatsNewVisible ||
        this.data.activityGiftVisible ||
        this.data.subscribeGuideVisible
      ) {
        return;
      }
      const app = getApp();
      const list = (app.globalData && app.globalData.pendingActivityGifts) || [];
      const summary = summarizePendingPointGifts(list);
      if (!summary.count || summary.total <= 0) {
        if (app.globalData) app.globalData.pendingActivityGifts = [];
        this._activityGiftAckIds = [];
        return;
      }
      // 多笔合并为一次弹窗；只确认本次展示的 id，轮询新发的留给下次
      this._activityGiftAckIds = summary.ids.slice();
      this.setData({
        activityGiftVisible: true,
        activityGiftTitle: summary.title,
        activityGiftPoints: summary.total,
        activityGiftAffordLine: summary.affordLine,
        activityGiftTip: summary.tip,
      });
    } catch (e) {
      /* ignore */
    }
  },

  async closeActivityGift() {
    if (this._closingActivityGift) return;
    this._closingActivityGift = true;
    const ackIds = Array.isArray(this._activityGiftAckIds)
      ? this._activityGiftAckIds.slice()
      : [];
    this._activityGiftAckIds = [];
    markActivityGiftsAcked(ackIds);
    this.setData({ activityGiftVisible: false });
    try {
      const app = getApp();
      if (app.globalData) {
        const left = (app.globalData.pendingActivityGifts || []).filter(
          (g) => g && g.id && !ackIds.includes(g.id),
        );
        app.globalData.pendingActivityGifts = left;
      }
    } catch (e) {
      /* ignore */
    }
    if (ackIds.length) {
      try {
        await callFunction('userEntitlement', {
          action: 'ackPointGifts',
          giftIds: ackIds,
        });
      } catch (e) {
        /* ignore */
      }
    }
    this._closingActivityGift = false;
    // 关闭后若队列里还有（弹窗期间新发的），再合并弹一次
    this.maybeShowActivityGift();
  },

  onActivityGiftVisibleChange(e) {
    if (!(e.detail && e.detail.visible)) {
      this.closeActivityGift();
    }
  },

  /** 列表真源（不进 setData） */
  getList() {
    return this._list || [];
  },

  onLoad(options) {
    this._listCache = Object.create(null);
    this._list = [];
    this._listSeq = 0;
    this._catSeq = 0;
    // 氛围 GIF 走云存储临时链，不进包体
    this.ensureMoodOverlays();
    this.setData({ themeStyle: getThemeStyle(), themeBrand: getThemeBrand() });
    this._onThemeChange = () => {
      applyThemeToPage(this);
      this.refreshFilterStyles();
    };
    this._onWelcomeGift = () => this.maybeShowWelcomeGift();
    this._onActivityGift = () => this.maybeShowActivityGift();
    this._onAdminViewChange = () => this.refreshAdmin();
    this._onFestivalChange = () => {
      this.refreshFestivalDecor();
      if (typeof this.getTabBar === 'function' && this.getTabBar()) {
        const bar = this.getTabBar();
        if (bar && typeof bar.syncFestival === 'function') bar.syncFestival();
      }
    };
    this._onWaterfallColumnsChange = () => this.applyPreviewRowCount(true);
    this._onPreviewRowCountChange = () => this.applyPreviewRowCount(true);
    this._onHomePrefChange = () => {
      this._pendingHomePrefApply = true;
    };
    try {
      const app = getApp();
      if (app && typeof app.captureOaEntry === 'function') {
        app.captureOaEntry(options || {});
        if (typeof app.claimPendingOaBonus === 'function') {
          app.claimPendingOaBonus();
        }
      }
      if (app && app.eventBus) {
        app.eventBus.on('themeChange', this._onThemeChange);
        app.eventBus.on('welcomeGift', this._onWelcomeGift);
        app.eventBus.on('activityGift', this._onActivityGift);
        app.eventBus.on('adminViewChange', this._onAdminViewChange);
        app.eventBus.on('festivalChange', this._onFestivalChange);
        app.eventBus.on('waterfallColumnsChange', this._onWaterfallColumnsChange);
        app.eventBus.on('previewRowCountChange', this._onPreviewRowCountChange);
        app.eventBus.on('homePrefChange', this._onHomePrefChange);
      }
    } catch (e) {
      /* ignore */
    }
    this.updateNavHeight();
    this.setData({ previewRowCount: resolvePreviewRowCount() });
    this.updateLayout();
    this.updateScrollerHeight();
    // 有保存偏好则先套默认筛选，再出快照壳 / 拉列表（列表优先占网）
    this.applyHomePrefOnBoot();
    this.hydrateFromSnapshot();
    this.loadCategories();
    this.loadList(true);
    // 等固定栏渲染后量高度，给列表留出顶距
    setTimeout(() => this.measureFixedBar(), 50);
    // 预热常用分包（与 preloadRule 互补；点太早时仍可能等下载）
    warmSubpackages(['pack', 'library']);
    // 非首屏请求延后，减少与 listPacks 抢带宽
    if (this._homeBootDeferTimer) clearTimeout(this._homeBootDeferTimer);
    this._homeBootDeferTimer = setTimeout(() => {
      this._homeBootDeferTimer = null;
      this.refreshAdmin();
      this.ensureLibBannerThumbs();
      this.loadDailyFeed();
      this.syncWhatsNewBadge();
    }, 120);
  },

  onUnload() {
    this.stopActivityGiftPoll();
    if (this._homeBootDeferTimer) {
      clearTimeout(this._homeBootDeferTimer);
      this._homeBootDeferTimer = null;
    }
    if (this._backTopSyncTimer) {
      clearTimeout(this._backTopSyncTimer);
      this._backTopSyncTimer = null;
    }
    if (this._intoViewClearTimer) {
      clearTimeout(this._intoViewClearTimer);
      this._intoViewClearTimer = null;
    }
    try {
      const app = getApp();
      if (app && app.eventBus) {
        if (this._onThemeChange) app.eventBus.off('themeChange', this._onThemeChange);
        if (this._onWelcomeGift) app.eventBus.off('welcomeGift', this._onWelcomeGift);
        if (this._onActivityGift) app.eventBus.off('activityGift', this._onActivityGift);
        if (this._onAdminViewChange) app.eventBus.off('adminViewChange', this._onAdminViewChange);
        if (this._onFestivalChange) app.eventBus.off('festivalChange', this._onFestivalChange);
        if (this._onWaterfallColumnsChange) {
          app.eventBus.off('waterfallColumnsChange', this._onWaterfallColumnsChange);
        }
        if (this._onPreviewRowCountChange) {
          app.eventBus.off('previewRowCountChange', this._onPreviewRowCountChange);
        }
        if (this._onHomePrefChange) {
          app.eventBus.off('homePrefChange', this._onHomePrefChange);
        }
      }
    } catch (e) {
      /* ignore */
    }
  },

  async maybeShowSubscribeGuide() {
    // 本会话点过「以后再说」则暂不弹；有额度也不弹；额度用尽再进首页会弹
    if (this._subscribeGuideDismissedSession) return;
    try {
      const show = await shouldShowNewPackGuide();
      if (!show) {
        if (this.data.subscribeGuideVisible) {
          this.setData({ subscribeGuideVisible: false });
        }
        return;
      }
      if (
        this.data.subscribeGuideVisible ||
        this.data.giftVisible ||
        this.data.whatsNewVisible ||
        this.data.activityGiftVisible
      ) {
        return;
      }
      setTimeout(() => {
        if (this._subscribeGuideDismissedSession || this.data.giftVisible) return;
        if (this.data.whatsNewVisible || this.data.activityGiftVisible) return;
        try {
          const app = getApp();
          if (app.globalData && app.globalData.pendingWelcomeGift) return;
          if (
            app.globalData &&
            Array.isArray(app.globalData.pendingActivityGifts) &&
            app.globalData.pendingActivityGifts.length
          ) {
            return;
          }
          if (
            (app.globalData.pendingLotteryInvites || []).length ||
            (app.globalData.pendingLotteryResults || []).length
          ) {
            return;
          }
        } catch (e) {
          /* ignore */
        }
        this.setData({ subscribeGuideVisible: true });
      }, 600);
    } catch (e) {
      /* ignore */
    }
  },

  onSubscribeGuideVisibleChange(e) {
    const visible = !!(e.detail && e.detail.visible);
    this.setData({ subscribeGuideVisible: visible });
    if (!visible) {
      this._subscribeGuideDismissedSession = true;
      this.maybeShowActivityGift();
    }
  },

  onSubscribeGuideLater() {
    this._subscribeGuideDismissedSession = true;
    this.setData({ subscribeGuideVisible: false });
    this.maybeShowActivityGift();
  },

  async onSubscribeGuideConfirm() {
    try {
      const res = await requestNewPackSubscribe();
      this.setData({ subscribeGuideVisible: false });
      if (res.accepted) {
        // 有额度后本会话不再弹
        this._subscribeGuideDismissedSession = false;
        wx.showToast({ title: '已开启提醒', icon: 'success' });
      } else {
        this._subscribeGuideDismissedSession = true;
        wx.showToast({ title: '未开启提醒', icon: 'none' });
      }
      this.maybeShowActivityGift();
    } catch (e) {
      const msg = (e && (e.errMsg || e.message)) || '订阅失败';
      wx.showToast({ title: msg.slice(0, 40), icon: 'none' });
      this.maybeShowActivityGift();
    }
  },

  onResize() {
    this.updateNavHeight();
    this.updateLayout();
    setTimeout(() => this.measureFixedBar(), 50);
    this.updateScrollerHeight();
  },

  /** 自定义导航栏高度（状态栏 + 标题栏）+ 左侧搜索几何 */
  updateNavHeight() {
    try {
      const win = getWindowInfoSafe();
      const menu = wx.getMenuButtonBoundingClientRect();
      const nav = getCustomNavMetrics();
      const navHeight = nav.navHeight;
      const menuGap = Math.max(8, Math.round(win.windowWidth - menu.left + 8));
      const rpx = (win.windowWidth || 375) / 750;
      const navSearchLeft = Math.round(24 * rpx);
      // 多选已挪到分类栏；展开搜索只需避开微信胶囊
      const searchCapsuleGap = Math.round(12 * rpx);
      const navSearchRight = menuGap + searchCapsuleGap;
      // 搜索条用 64rpx 完整胶囊圆角；勿锁成胶囊高度，否则 overflow 会裁成扁椭圆
      const searchBarHeight = Math.max(menu.height, Math.round(64 * rpx));
      const searchTop = Math.round(menu.top + (menu.height - searchBarHeight) / 2);
      // 收起/展开共用图标尺寸：贴近胶囊高度，避免发虚也别留太多内边距
      const iconPx = Math.max(24, Math.round(searchBarHeight * 0.72));
      const searchIconSize = `${iconPx}px`;
      this.setData(
        {
          navHeight,
          navBarStyle: nav.navBarStyle,
          menuButton: {
            top: menu.top,
            height: menu.height,
            gap: menuGap,
          },
          navSearchLeft,
          navSearchRight,
          searchBarHeight,
          searchTop,
          searchIconSize,
          searchBoxStyle: this.buildSearchBoxStyle({
            searchExpanded: this.data.searchExpanded,
            searchTop,
            searchBarHeight,
            navSearchLeft,
            navSearchRight,
            searchIconSize,
          }),
        },
        () => this.refreshFestivalDecor(),
      );
    } catch (e) {
      const fallback = {
        navHeight: 64,
        navBarStyle: '--td-navbar-padding-top:20px;--td-navbar-height:44px',
        menuButton: { top: 48, height: 32, gap: 96 },
        navSearchLeft: 12,
        navSearchRight: 100,
        searchBarHeight: 32,
        searchTop: 48,
        searchIconSize: '24px',
      };
      this.setData(
        {
          ...fallback,
          searchBoxStyle: this.buildSearchBoxStyle({
            searchExpanded: this.data.searchExpanded,
            ...fallback,
          }),
        },
        () => this.refreshFestivalDecor(),
      );
    }
  },

  /** 展开：left+right 限位；收起：固定正方形宽 */
  buildSearchBoxStyle(opts = {}) {
    const searchExpanded =
      opts.searchExpanded != null ? opts.searchExpanded : this.data.searchExpanded;
    const searchTop = opts.searchTop != null ? opts.searchTop : this.data.searchTop;
    const searchBarHeight =
      opts.searchBarHeight != null ? opts.searchBarHeight : this.data.searchBarHeight;
    const navSearchLeft =
      opts.navSearchLeft != null ? opts.navSearchLeft : this.data.navSearchLeft;
    const navSearchRight =
      opts.navSearchRight != null ? opts.navSearchRight : this.data.navSearchRight;
    const searchIconSize = opts.searchIconSize || this.data.searchIconSize;
    const parts = [
      `top:${searchTop}px`,
      `height:${searchBarHeight}px`,
      `left:${navSearchLeft}px`,
      `--td-search-height:${searchBarHeight}px`,
      `--td-search-icon-size:${searchIconSize}`,
    ];
    if (searchExpanded) {
      parts.push(`right:${navSearchRight}px`);
      parts.push('width:auto');
    } else {
      parts.push(`width:${searchBarHeight}px`);
    }
    return parts.join(';');
  },

  /** 主题 Tab：写入 accent，供文字色 / 底横条使用 */
  decorateFilters(list) {
    return (list || []).map((f) => {
      const swatch = resolveCategorySwatch(f.id, f.name);
      return {
        ...f,
        accentColor: swatch.color,
        tabStyle: `--home-cat-accent:${swatch.color}`,
      };
    });
  },

  refreshFilterStyles() {
    const filters = this.data.filters || [];
    if (!filters.length) return;
    this.setData({ filters: this.decorateFilters(filters) });
  },

  measureFixedBar() {
    const query = wx.createSelectorQuery();
    query.select('.home__fixed').boundingClientRect();
    query.exec((res) => {
      const rect = res && res[0];
      if (!rect || !rect.height) return;
      // t-navbar（fixed + placeholder）已占位，这里只需给「吸顶搜索+分类」留高
      const fixedOffset = Math.ceil(rect.height) + 6;
      this.setData({ fixedOffset }, () => {
        this.updateScrollerHeight();
        this.refreshFestivalDecor();
      });
    });
  },

  /** 瀑布流 scroll-view 需要明确高度 */
  updateScrollerHeight() {
    try {
      const win = getWindowInfoSafe();
      const w = win.windowWidth || 375;
      // 与 variable.less @tab-bar-height（90rpx）对齐；勿再多留，否则底栏上方会露出灰条
      const tabBarPx = Math.round((90 / 750) * w);
      const safeBottom =
        win.safeArea && win.screenHeight
          ? Math.max(0, win.screenHeight - win.safeArea.bottom)
          : 0;
      const nav = this.data.navHeight || 64;
      const fixed = this.data.fixedOffset || 80;
      const h =
        (win.windowHeight || 667) - nav - fixed - tabBarPx - safeBottom;
      const scrollerHeight = Math.max(240, Math.floor(h));
      if (scrollerHeight !== this.data.scrollerHeight) {
        this.setData({ scrollerHeight });
      }
    } catch (e) {
      /* ignore */
    }
  },

  
  feedBlocksFrom(list, showAds) {
    const cols = this.data.columnCount || 2;
    const rowN = this.data.previewRowCount || resolvePreviewRowCount();
    return buildFeedBlocks(
      list || this.getList() || [],
      cols,
      resolveHomeFeedAdEvery(cols),
      !!showAds,
      rowN,
    );
  },

  feedPagesFrom(list, showAds) {
    const blocks = this.feedBlocksFrom(list, showAds);
    if (!blocks.length) return [];
    const CHUNK = 12;
    const pages = [];
    for (let i = 0; i < blocks.length; i += CHUNK) {
      pages.push(blocks.slice(i, i + CHUNK));
    }
    return pages;
  },

  applyPreviewRowCount(force) {
    const n = resolvePreviewRowCount();
    if (!force && n === this.data.previewRowCount) return;
    const list = (this.getList() || []).map((item) =>
      isPreviewRowPack(item) ? enrichPreviewRowPack(item, n) : item,
    );
    const showAds = shouldShowHomeFeedAds() && !this.data.selectMode;
    this.setData({
      previewRowCount: n,
      list,
      feedPages: this.feedPagesFrom(list, showAds),
    });
  },

  refreshAdmin() {
    this.setData({ isAdmin: resolveIsAdmin() });
    // 管理员视图 / 预览普通用户切换时同步信息流广告
    this.refreshFeedAdGate();
  },

  updateLayout() {
    const { windowWidth } = getWindowInfoSafe();
    // 壁纸封面卡固定两列；表情行通栏不依赖瀑布列数
    const columnCount = 2;
    const gap = 6;
    const rowGap = 6;
    const cardWidth = Math.floor(
      (windowWidth - gap * 2 - gap * (columnCount - 1)) / columnCount,
    );
    const fullCardWidth = Math.floor(windowWidth - gap * 2);

    const showFeedAds = shouldShowHomeFeedAds();
    const nativeAdUnitId = getNativeHomeFeedAdUnitId();
    const layoutSame =
      this.data.columnCount === columnCount &&
      this.data.cardWidth === cardWidth &&
      this.data.fullCardWidth === fullCardWidth &&
      this.data.listGap === gap &&
      this.data.rowGap === rowGap &&
      this.data.nativeAdUnitId === nativeAdUnitId &&
      this.data.showFeedAds === showFeedAds;
    if (layoutSame && this.data.feedPages && this.data.feedPages.length) {
      return;
    }

    const patch = {
      columnCount,
      cardWidth,
      fullCardWidth,
      listGap: gap,
      rowGap,
      nativeAdUnitId,
      showFeedAds,
    };
    if (this.getList() && this.getList().length) {
      patch.previewRowCount = resolvePreviewRowCount();
      patch.feedPages = this.feedPagesFrom(
        this.getList(),
        showFeedAds && !this.data.selectMode,
      );
    }
    this.setData(patch);
  },

  refreshFeedAdGate() {
    const show = shouldShowHomeFeedAds();
    const unitId = getNativeHomeFeedAdUnitId();
    const adsOn = show && !this.data.selectMode;
    const gateSame =
      this.data.showFeedAds === show && this.data.nativeAdUnitId === unitId;
    const needBlocks = !!(this.getList() && this.getList().length);
    // 广告开关/列数/多选未变时不要重建瀑布流块，避免回首页卡一下
    if (
      gateSame &&
      this._feedAdsOn === adsOn &&
      this._feedBlocksCols === this.data.columnCount &&
      (!needBlocks || (this.data.feedPages && this.data.feedPages.length))
    ) {
      return;
    }
    this._feedAdsOn = adsOn;
    this._feedBlocksCols = this.data.columnCount;
    const patch = {
      showFeedAds: show,
      nativeAdUnitId: unitId,
    };
    if (needBlocks) {
      patch.feedPages = this.feedPagesFrom(this.getList(), adsOn);
    }
    this.setData(patch);
  },

  onFeedAdError(e) {
    const key = e && e.currentTarget && e.currentTarget.dataset
      ? e.currentTarget.dataset.key
      : '';
    if (!key) return;
    const pages = this.data.feedPages || [];
    const patch = {};
    for (let p = 0; p < pages.length; p += 1) {
      const blocks = pages[p] || [];
      for (let idx = 0; idx < blocks.length; idx += 1) {
        const b = blocks[idx];
        if (!b) continue;
        if (b.type === 'ad' && b.key === key) {
          patch[`feedPages[${p}][${idx}].hidden`] = true;
        } else if (b.type === 'wall-grid') {
          const packs = b.packs || [];
          for (let k = 0; k < packs.length; k += 1) {
            const pack = packs[k];
            if (pack && (pack.key === key || pack._id === key)) {
              patch[`feedPages[${p}][${idx}].packs[${k}].hidden`] = true;
            }
          }
        }
      }
    }
    if (Object.keys(patch).length) this.setData(patch);
  },

  /** 氛围 GIF 换签后回填已渲染行的 overlay（冷启动用缓存；管理端换素材后再 force） */
  async ensureMoodOverlays(opts = {}) {
    try {
      await ensurePackMoodOverlayUrls({ force: !!opts.force });
    } catch (e) {
      return;
    }
    const pages = this.data.feedPages || [];
    if (!pages.length) return;
    const rowN = this.data.previewRowCount || resolvePreviewRowCount();
    const patch = {};
    for (let p = 0; p < pages.length; p += 1) {
      const blocks = pages[p] || [];
      for (let idx = 0; idx < blocks.length; idx += 1) {
        const b = blocks[idx];
        if (!b || b.type !== 'row' || !b.pack || !b.pack.moodId) continue;
        const pack = enrichPreviewRowPack(b.pack, rowN);
        if (
          pack &&
          pack.mood &&
          pack.mood.overlay &&
          (!b.pack.mood || b.pack.mood.overlay !== pack.mood.overlay)
        ) {
          patch[`feedPages[${p}][${idx}].pack`] = pack;
        }
      }
    }
    if (Object.keys(patch).length) this.setData(patch);
  },

  filterCount(categoryId) {
    const id = categoryId || this.data.categoryId;
    const ct = this.data.contentType || CONTENT_TYPE_ALL;
    const ft = this.data.filtersContentType;
    // 分类统计尚未对齐当前类型时，不要用旧 count 当角标
    if (ft != null && ft !== ct) return 0;
    const hit = (this.data.filters || []).find((f) => f.id === id);
    return hit ? Number(hit.count) || 0 : 0;
  },

  /** 列表 total 校准分类角标；当前分类为 0 时仍保留选中项，其它 0 分类去掉 */
  syncFilterCount(categoryId, total) {
    const id = categoryId || this.data.categoryId || 'all';
    const n = Math.max(0, Number(total) || 0);
    const filters = this.data.filters || [];
    if (!filters.length) return;
    let changed = false;
    const next = filters
      .map((f) => {
        if (f.id !== id) return f;
        if ((Number(f.count) || 0) === n) return f;
        changed = true;
        return { ...f, count: n };
      })
      .filter(
        (f) => f.id === 'all' || f.id === id || (Number(f.count) || 0) > 0,
      );
    if (next.length !== filters.length) changed = true;
    if (!changed) return;
    this.setData({ filters: this.decorateFilters(next) });
  },

  applyListState(payload) {
    const {
      list,
      page,
      hasMore,
      total,
      loading = false,
      loadingMore = false,
      appendItems,
    } = payload;
    // 避免 coverFileID / coverUrl 为 null 触发组件属性类型警告
    const normalizePack = (item) => {
      if (!item || typeof item !== 'object') return item;
      const base = {
        ...item,
        coverFileID: item.coverFileID || '',
        coverUrl: item.coverUrl || '',
        previewUrls: Array.isArray(item.previewUrls) ? item.previewUrls : [],
        previewFileIDs: Array.isArray(item.previewFileIDs)
          ? item.previewFileIDs
          : [],
        moreCount: Number(item.moreCount) || 0,
      };
      return isPreviewRowPack(base)
        ? enrichPreviewRowPack(base, this.data.previewRowCount || resolvePreviewRowCount())
        : base;
    };
    const safeList = (list || []).map(normalizePack);
    this._list = safeList;
    const showAds = shouldShowHomeFeedAds() && !this.data.selectMode;
    // 不在每次列表更新里写 enable，避免误触 refresher-triggered 抖动
    const patch = {
      listCount: safeList.length,
      showFeedAds: shouldShowHomeFeedAds(),
      nativeAdUnitId: getNativeHomeFeedAdUnitId(),
      page,
      hasMore,
      listTotal: Math.max(0, Number(total) || 0),
      loading,
      loadingMore,
    };
    const existingPages = this.data.feedPages;
    if (
      Array.isArray(appendItems) &&
      appendItems.length > 0 &&
      Array.isArray(existingPages) &&
      existingPages.length > 0
    ) {
      const safeAppend = appendItems.map(normalizePack);
      const nextBlocks = this.feedBlocksFrom(safeAppend, showAds);
      if (nextBlocks.length) {
        patch[`feedPages[${existingPages.length}]`] = nextBlocks;
      }
    } else {
      patch.feedPages = this.feedPagesFrom(safeList, showAds);
    }
    if (Object.prototype.hasOwnProperty.call(payload, 'enable')) {
      patch.enable = payload.enable;
    }
    // 仅整表刷新（reset）播入场，封面换签 / 分页追加不重播
    if (payload.enter === true && !loading && safeList.length > 0) {
      patch.feedEnter = true;
      if (this._feedEnterTimer) clearTimeout(this._feedEnterTimer);
      this._feedEnterTimer = setTimeout(() => {
        this._feedEnterTimer = null;
        if (this.data.feedEnter) this.setData({ feedEnter: false });
      }, 420);
    }
    this.setData(patch);
  },

  clearListCache() {
    this._listCache = Object.create(null);
    clearHomeSnapshot();
    try {
      const app = getApp();
      if (app && app.globalData) {
        app.globalData.homeLibBannerThumbs = null;
      }
    } catch (e) {
      /* ignore */
    }
  },

  /**
   * 冷启动 / 偏好变更：套用已保存的默认筛选。
   * 同步写入 this.data，保证紧随其后的 hydrate / loadList 读到新筛选。
   * @param {{ forceReload?: boolean }} [options]
   */
  applyHomePrefOnBoot(options = {}) {
    const pref = getHomePref();
    // 无偏好：冷启动保持默认；清除偏好后 forceReload 时复位到全部
    if (!pref.saved) {
      this._preferredCategoryIds = [];
      if (!options.forceReload) return;
      const contentType = CONTENT_TYPE_ALL;
      const categoryId = CATEGORY_FILTER_ALL;
      this._catSeq = (this._catSeq || 0) + 1;
      const patch = {
        contentType,
        contentTypeName: contentTypeFilterLabel(contentType),
        contentTypeIconSrc: contentTypeIconSrc(contentType),
        contentTypeChipStyle: contentTypeChipStyle(contentType),
        categoryId,
        listTotal: 0,
        filtersContentType: contentType,
        filters: this.decorateFilters([{ id: 'all', name: '全部', count: 0 }]),
      };
      Object.assign(this.data, patch);
      this.setData(patch, () => {
        this.clearListCache();
        clearHomeSnapshot();
        this.resetListScroll();
        this.loadCategories();
        this.loadList(true, { force: true, forceRefresh: true });
        setTimeout(() => this.measureFixedBar(), 30);
      });
      return;
    }
    const contentType = coerceBrowseContentType(pref.contentType);
    const categoryId = resolveHomePrefCategoryId(pref);
    this._preferredCategoryIds = Array.isArray(pref.categoryIds)
      ? pref.categoryIds.slice()
      : [];
    this._catSeq = (this._catSeq || 0) + 1;
    const patch = {
      contentType,
      contentTypeName: contentTypeFilterLabel(contentType),
      contentTypeIconSrc: contentTypeIconSrc(contentType),
      contentTypeChipStyle: contentTypeChipStyle(contentType),
      categoryId,
      listTotal: 0,
      filtersContentType: contentType,
      filters: this.decorateFilters([{ id: 'all', name: '全部', count: 0 }]),
    };
    // 同步写入，保证紧随其后的 hydrate / loadList 读到新筛选
    Object.assign(this.data, patch);
    this.setData(patch, () => {
      if (options.forceReload) {
        this.clearListCache();
        clearHomeSnapshot();
        this.resetListScroll();
        this.loadCategories();
        this.loadList(true, { force: true, forceRefresh: true });
        setTimeout(() => this.measureFixedBar(), 30);
      }
    });
  },

  /** 二次打开：用本地快照先铺瀑布流，减少白屏 */
  hydrateFromSnapshot() {
    const snap = readHomeSnapshot();
    if (!snap) return;
    const keyword = String(snap.keyword || '').trim();
    if (keyword) return;
    // 旧「视频」筛选快照作废，避免把视频列表误铺成「全部」
    if (String(snap.contentType || '').trim() === 'video') {
      clearHomeSnapshot();
      return;
    }
    const list = snap.list || [];
    if (!list.length) return;

    const pref = getHomePref();
    let categoryId = snap.categoryId || 'all';
    let contentType = coerceBrowseContentType(snap.contentType);

    if (pref.saved) {
      // 有偏好时只接受与偏好一致的壳，避免闪出未偏好筛选
      categoryId = this.data.categoryId || categoryId;
      contentType = coerceBrowseContentType(this.data.contentType || contentType);
      if (
        (snap.categoryId || 'all') !== categoryId ||
        coerceBrowseContentType(snap.contentType) !== contentType
      ) {
        return;
      }
    }

    const cacheKey = listCacheKey(categoryId, keyword, contentType);
    // at=0：快照只铺壳，随后 loadList 必走静默刷新换新签，避免过期封面裂图
    this._listCache[cacheKey] = {
      at: 0,
      list,
      page: snap.page || 2,
      hasMore: !!snap.hasMore,
      total: snap.total || list.length,
    };
    const patch = {
      categoryId,
      contentType,
      contentTypeName: contentTypeFilterLabel(contentType),
      contentTypeIconSrc: contentTypeIconSrc(contentType),
      contentTypeChipStyle: contentTypeChipStyle(contentType),
      keyword: '',
      listTotal: snap.total || list.length,
      loading: false,
    };
    if (Array.isArray(snap.filters) && snap.filters.length) {
      const prefIds =
        this._preferredCategoryIds ||
        (pref.saved && pref.categoryIds) ||
        [];
      patch.filters = this.decorateFilters(
        reorderFiltersByPref(snap.filters, prefIds),
      );
      patch.filtersContentType = contentType;
    }
    this.setData(patch);
    this.applyListState({
      list,
      page: snap.page || 2,
      hasMore: !!snap.hasMore,
      total: snap.total || list.length,
      loading: false,
    });
  },

  persistHomeSnapshot(listState = {}) {
    if (String(this.data.keyword || '').trim()) return;
    writeHomeSnapshot({
      categoryId: this.data.categoryId,
      contentType: this.data.contentType || CONTENT_TYPE_ALL,
      keyword: '',
      list: listState.list || this.getList() || [],
      page: listState.page != null ? listState.page : this.data.page,
      hasMore:
        listState.hasMore != null ? listState.hasMore : this.data.hasMore,
      total: listState.total != null ? listState.total : this.data.listTotal,
      filters: (this.data.filters || []).map((f) => ({
        id: f.id,
        name: f.name,
        count: f.count || 0,
      })),
    });
  },

  async loadCategories() {
    const contentType = this.data.contentType || CONTENT_TYPE_ALL;
    const seq = (this._catSeq = (this._catSeq || 0) + 1);
    try {
      const res = await callFunction('listCategories', { contentType });
      if (seq !== this._catSeq) return;
      if ((this.data.contentType || CONTENT_TYPE_ALL) !== contentType) return;
      const resType = res.data && res.data.contentType;
      // 新云函数会回传 contentType；对不上说明串了类型，丢弃
      if (resType != null && resType !== contentType) return;

      const raw = (res.data && res.data.filters) || [
        { id: 'all', name: '全部', count: 0 },
      ];
      // 标签只保留名称；选中角标用 listTotal（与当前类型一致的统计）
      const filters = raw
        .filter((f) => f.id === 'all' || (f.count || 0) > 0)
        .map((f) => ({
          id: f.id,
          name: f.name || f.label || '',
          count: f.count || 0,
        }));
      const pref = getHomePref();
      const prefIds =
        this._preferredCategoryIds ||
        (pref.saved && Array.isArray(pref.categoryIds) ? pref.categoryIds : []) ||
        [];
      const ordered = reorderFiltersByPref(
        filters.length ? filters : [{ id: 'all', name: '全部', count: 0 }],
        prefIds,
      );
      const next = this.decorateFilters(ordered);
      const patch = { filters: next, filtersContentType: contentType };
      if (!next.some((f) => f.id === this.data.categoryId)) {
        patch.categoryId = 'all';
      }
      // 无搜索词时，用「当前类型」下的分类统计刷新角标，避免闪旧数字
      if (!String(this.data.keyword || '').trim()) {
        const id = patch.categoryId || this.data.categoryId;
        const hit = next.find((f) => f.id === id);
        if (hit) patch.listTotal = hit.count || 0;
      }
      this.setData(patch, () => {
        this.refreshHintMeta();
        setTimeout(() => this.measureFixedBar(), 50);
        this.scrollCategoryIntoView(patch.categoryId || this.data.categoryId);
      });
    } catch (e) {
      if (seq !== this._catSeq) return;
      console.warn('[categories]', e.message || e);
    }
  },

  openSearch() {
    if (this.data.searchExpanded) return;
    this.setData({
      searchExpanded: true,
      searchBoxStyle: this.buildSearchBoxStyle({ searchExpanded: true }),
    });
    // 等宽度过渡后再聚焦，避免键盘把布局顶乱
    setTimeout(() => {
      this.setData({ searchFocus: true });
    }, 280);
  },

  closeSearch() {
    this.setData({
      searchFocus: false,
      searchExpanded: false,
      searchBoxStyle: this.buildSearchBoxStyle({ searchExpanded: false }),
    });
  },

  onSearchChange(e) {
    const keyword = e.detail.value || '';
    this.setData({ keyword });
    if (this._libSearchTimer) clearTimeout(this._libSearchTimer);
    this._libSearchTimer = setTimeout(() => {
      const kw = String(this.data.keyword || '').trim();
      this.loadLibSearch(kw);
      this.renderEditableSearch(kw);
      if (kw !== (this._lastListSearchKw || '')) {
        this._lastListSearchKw = kw;
        this.loadList(true);
      }
    }, 380);
  },

  onSearchSubmit(e) {
    const keyword = (e.detail && e.detail.value) || this.data.keyword || '';
    const kw = String(keyword || '').trim();
    this._lastListSearchKw = kw;
    this.setData({ keyword: kw, searchFocus: false });
    this.clearPackSelection();
    if (this._libSearchTimer) clearTimeout(this._libSearchTimer);
    this.loadList(true);
    this.loadLibSearch(kw);
    this.renderEditableSearch(kw);
  },

  onSearchClear() {
    if (this._libSearchTimer) clearTimeout(this._libSearchTimer);
    this._libSearchSeq = (this._libSearchSeq || 0) + 1;
    this._tplRenderSeq = (this._tplRenderSeq || 0) + 1;
    this._lastListSearchKw = '';
    this.setData({
      keyword: '',
      libSearchHits: [],
      libSearchLoading: false,
      tplSearchHits: [],
      tplSearchLoading: false,
    });
    this.clearPackSelection();
    this.loadList(true);
  },

  _downloadTplAsset(url) {
    return new Promise((resolve) => {
      if (!url) return resolve('');
      wx.downloadFile({
        url,
        success: (res) => {
          resolve(res && res.statusCode === 200 ? res.tempFilePath : '');
        },
        fail: () => resolve(''),
      });
    });
  },

  async ensureEditablePool(page = 1, forceFetch = false) {
    const targetPage = Math.max(1, Number(page) || 1);
    if (!forceFetch && this._tplPool && this._tplPoolPage === targetPage) {
      return this._tplPool;
    }
    const res = await callFunction('listPacks', {
      mode: 'editableTemplates',
      page: targetPage,
      pageSize: 6,
    });
    const data = (res && res.data) || {};
    const list = Array.isArray(data.list) ? data.list : [];
    this._tplPool = list;
    this._tplPoolPage = Number(data.page) || targetPage;
    this.setData({
      tplSearchPage: this._tplPoolPage,
      tplSearchHasMore: !!data.hasMore,
      tplSearchTotal: Number(data.total) || list.length,
    });
    return list;
  },

  async renderEditableSearch(keyword, opts = {}) {
    const kw = String(keyword || '').trim();
    if (!kw) {
      this._tplRenderSeq = (this._tplRenderSeq || 0) + 1;
      this.setData({ tplSearchHits: [], tplSearchLoading: false });
      return;
    }
    const seq = (this._tplRenderSeq = (this._tplRenderSeq || 0) + 1);
    if (!this._tplImgCache) this._tplImgCache = Object.create(null);

    const nextPage = opts.page || this._tplPoolPage || 1;
    const needFetch = !!opts.forceFetch || !this._tplPool || this._tplPoolPage !== nextPage;
    if (needFetch) {
      this.setData({ tplSearchLoading: true });
    }

    let pool = [];
    try {
      pool = await this.ensureEditablePool(nextPage, !!opts.forceFetch);
    } catch (e) {
      if (seq !== this._tplRenderSeq) return;
      this.setData({ tplSearchLoading: false, tplSearchHits: [] });
      return;
    }
    if (seq !== this._tplRenderSeq) return;
    if (!pool.length) {
      this.setData({ tplSearchLoading: false, tplSearchHits: [] });
      return;
    }

    // 先展示占位/动态封面兜底，避免等所有 canvas 合成完才出卡片
    const baseHits = pool.map((it) => ({
      key: `${it.packId}:${it.slotIndex}`,
      packId: it.packId,
      slotIndex: it.slotIndex,
      title: it.title || '改字表情',
      variant: it.variant === 'anim' ? 'anim' : 'static',
      previewUrl: it.variant === 'anim' ? it.coverUrl || '' : '',
    }));
    this.setData({ tplSearchHits: baseHits, tplSearchLoading: false });

    // 逐张顺序离屏合成（220px 缩略图 + 水印 + 让出事件循环），保证输入不卡顿
    for (let i = 0; i < pool.length; i += 1) {
      if (seq !== this._tplRenderSeq) return;
      const item = pool[i];
      if (!item || item.variant !== 'static' || !item.template || !item.bgUrl) continue;
      const cacheKey = `${item.packId}:${item.slotIndex}`;
      try {
        let entry = this._tplImgCache[cacheKey];
        if (!entry) {
          const tpl = item.template;
          const [bgLocal, fgLocal, maskLocal] = await Promise.all([
            this._downloadTplAsset(item.bgUrl),
            item.fgUrl ? this._downloadTplAsset(item.fgUrl) : Promise.resolve(''),
            item.maskUrl ? this._downloadTplAsset(item.maskUrl) : Promise.resolve(''),
          ]);
          if (seq !== this._tplRenderSeq) return;
          if (!bgLocal) continue;
          const refW = (tpl.canvas && tpl.canvas.width) || 512;
          const refH = (tpl.canvas && tpl.canvas.height) || 512;
          const loader = wx.createOffscreenCanvas({ type: '2d', width: refW, height: refH });
          const bgImg = await loadOffscreenImage(loader, bgLocal);
          const fgImg = fgLocal ? await loadOffscreenImage(loader, fgLocal).catch(() => null) : null;
          const maskImg = maskLocal ? await loadOffscreenImage(loader, maskLocal).catch(() => null) : null;
          if (seq !== this._tplRenderSeq) return;
          entry = {
            bgImg,
            fgImg,
            alphaMask: maskImg && tpl.useMaskClip ? buildAlphaMaskCanvas(maskImg, refW, refH) : null,
            textureField: (tpl.textSlots || []).some((s) => s.style && s.style.textureBlend > 0.005)
              ? buildTextureField(bgImg, refW, refH)
              : null,
          };
          this._tplImgCache[cacheKey] = entry;
        }

        const tpl = item.template;
        const refW = (tpl.canvas && tpl.canvas.width) || 512;
        const refH = (tpl.canvas && tpl.canvas.height) || 512;
        const maxEdge = Math.min(220, Math.max(refW, refH));
        const ratio = maxEdge / Math.max(1, Math.max(refW, refH));
        const w = Math.max(64, Math.round(refW * ratio));
        const h = Math.max(64, Math.round(refH * ratio));
        const values = {};
        (tpl.textSlots || []).forEach((s, si) => {
          const maxLen = Math.max(1, Number(s.maxLength) || 20);
          values[s.id] = si === 0 ? kw.slice(0, maxLen) : String(s.defaultText || '');
        });
        const dataUrl = renderTemplateToDataUrl({
          template: tpl,
          bgImage: entry.bgImg,
          fgImage: entry.fgImg,
          alphaMaskCanvas: entry.alphaMask,
          textureField: entry.textureField,
          values,
          watermark: true,
          watermarkText: '趣图铺子 · 预览',
          width: w,
          height: h,
        });
        if (seq !== this._tplRenderSeq) return;
        this.setData({ [`tplSearchHits[${i}].previewUrl`]: dataUrl });
        // 让出一帧，防止连续离屏渲染阻塞主线程
        await new Promise((r) => setTimeout(r, 0));
      } catch (err) {
        /* 单张失败不影响其余卡片 */
      }
    }
  },

  onRefreshEditableSearch() {
    const kw = String(this.data.keyword || '').trim();
    if (!kw || this.data.tplSearchLoading) return;
    const nextPage = this.data.tplSearchHasMore ? (this.data.tplSearchPage || 1) + 1 : 1;
    this.renderEditableSearch(kw, { page: nextPage, forceFetch: true });
  },

  onTplSearchTap(e) {
    const ds = (e.currentTarget && e.currentTarget.dataset) || {};
    const packId = String(ds.packid || '').trim();
    if (!packId) return;
    const slotIndex = Math.max(0, Math.floor(Number(ds.index) || 0));
    const kw = String(this.data.keyword || '').trim();
    const q = [
      `id=${encodeURIComponent(packId)}`,
      `editIndex=${slotIndex}`,
      kw ? `editText=${encodeURIComponent(kw)}` : '',
    ]
      .filter(Boolean)
      .join('&');
    wx.navigateTo({
      url: `/pages/pack/detail/index?${q}`,
      fail: () => wx.showToast({ title: '打不开该表情', icon: 'none' }),
    });
  },

  async loadLibSearch(keyword) {
    const kw = String(keyword || '').trim();
    if (!kw) {
      this._libSearchSeq = (this._libSearchSeq || 0) + 1;
      this.setData({ libSearchHits: [], libSearchLoading: false });
      return;
    }
    const seq = (this._libSearchSeq = (this._libSearchSeq || 0) + 1);
    this.setData({ libSearchLoading: true });
    try {
      const res = await callFunction('listLibrary', {
        action: 'search',
        keyword: kw,
        pageSize: 12,
      });
      if (seq !== this._libSearchSeq) return;
      const list = ((res && res.data && res.data.list) || [])
        .filter((x) => x && x._id)
        .slice(0, 12);
      this.setData({ libSearchHits: list, libSearchLoading: false });
    } catch (e) {
      if (seq !== this._libSearchSeq) return;
      this.setData({ libSearchHits: [], libSearchLoading: false });
    }
  },

  onLibSearchTap(e) {
    const id =
      (e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.id) ||
      '';
    const sourceId =
      (e.currentTarget &&
        e.currentTarget.dataset &&
        e.currentTarget.dataset.sourceid) ||
      '';
    if (!id || !sourceId) return;
    const url = `/pages/library/source/index?sourceId=${encodeURIComponent(
      sourceId,
    )}&itemId=${encodeURIComponent(id)}`;
    wx.navigateTo({
      url,
      fail: () => {
        wx.showToast({ title: '打不开该素材', icon: 'none' });
      },
    });
  },

  goTextFxFromSearch(e) {
    const kw = String(this.data.keyword || '').trim();
    const effect =
      (e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.effect) ||
      'spring-bounce';
    const query = [
      kw ? `text=${encodeURIComponent(kw)}` : '',
      `effect=${encodeURIComponent(effect)}`,
    ]
      .filter(Boolean)
      .join('&');
    wx.navigateTo({
      url: `/pages/tools/text-fx/index?${query}`,
    });
  },

  goLibrarySearchMore() {
    const kw = String(this.data.keyword || '').trim();
    wx.navigateTo({
      url: kw
        ? `/pages/library/index?q=${encodeURIComponent(kw)}`
        : '/pages/library/index',
    });
  },

  onSearchBlur() {
    this.setData({ searchFocus: false });
  },

  onCategoryTap(e) {
    const id =
      (e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.id) ||
      (e.target && e.target.dataset && e.target.dataset.id);
    this.switchCategory(id);
  },

  openContentTypeSheet() {
    this.setData({ contentTypeSheetVisible: true });
  },

  closeContentTypeSheet() {
    if (!this.data.contentTypeSheetVisible) return;
    this.setData({ contentTypeSheetVisible: false });
  },

  onContentTypeSheetVisibleChange(e) {
    const visible = !!(e.detail && e.detail.visible);
    if (!visible && this.data.contentTypeSheetVisible) {
      this.setData({ contentTypeSheetVisible: false });
    }
  },

  onContentTypeSheetPick(e) {
    const id =
      (e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.id) ||
      '';
    this.setData({ contentTypeSheetVisible: false });
    this.applyContentType(id);
  },

  applyContentType(id) {
    if (id === undefined || id === null || id === '') return;
    const next = coerceBrowseContentType(id);
    if (id === 'video') return;
    if (next === this.data.contentType) return;
    this.clearPackSelection();
    // 作废进行中的旧分类请求，避免切类型后旧 filters/count 写回
    this._catSeq = (this._catSeq || 0) + 1;
    this.setData(
      {
        contentType: next,
        contentTypeName: contentTypeFilterLabel(next),
        contentTypeIconSrc: contentTypeIconSrc(next),
        contentTypeChipStyle: contentTypeChipStyle(next),
        // 立刻丢掉上一类型的分类条，避免还能点到「表情里的蜡笔小新」并闪出旧数字
        categoryId: 'all',
        listTotal: 0,
        filtersContentType: next,
        filters: this.decorateFilters([{ id: 'all', name: '全部', count: 0 }]),
      },
      () => {
        this.resetListScroll();
        this.loadCategories();
        this.loadList(true);
        setTimeout(() => this.measureFixedBar(), 30);
      },
    );
  },

  /**
   * 切换分类。
   * dir: -1 左滑进下一项（内容从右入），1 右滑进上一项（内容从左入），0 无方向动画。
   * options.keepSwipe: 保留当前 swipeX（连续翻页用，避免中途归零跳变）。
   */
  switchCategory(id, dir = 0, options = {}) {
    if (id === undefined || id === null || id === '' || id === this.data.categoryId) {
      return false;
    }
    const filters = this.data.filters || [];
    if (!filters.some((f) => f.id === id)) return false;

    const keepSwipe = !!(options && options.keepSwipe);
    // 角标用当前类型下的分类统计；列表返回后再用 total 校准
    const listTotal = this.filterCount(id);
    const pageAnim = dir < 0 ? 'enter-right' : dir > 0 ? 'enter-left' : '';
    this.clearPackSelection();

    const apply = () => {
      const patch = {
        categoryId: id,
        listTotal,
        pageAnim,
      };
      if (!keepSwipe) {
        patch.swipeX = 0;
        patch.swipeDragging = false;
        Object.assign(patch, this.buildSwipeHintPatch(0));
      }
      this.setData(patch, () => {
        this.resetListScroll();
        this.scrollCategoryIntoView(id);
        setTimeout(() => this.measureFixedBar(), 30);
        if (pageAnim) {
          setTimeout(() => {
            if (this.data.pageAnim === pageAnim) {
              this.setData({ pageAnim: '' });
            }
          }, 360);
        }
      });
      this.loadList(true);
    };

    // 先清动画 class，再挂上，保证同方向连续滑也能重播
    if (pageAnim && this.data.pageAnim) {
      this.setData({ pageAnim: '' }, apply);
    } else {
      apply();
    }
    return true;
  },

  categoryIndex(id) {
    const filters = this.data.filters || [];
    return filters.findIndex((f) => f.id === (id || this.data.categoryId));
  },

  /**
   * 仅当分类被挡住时才滚；滚完后左右各留边距，避免选中项贴死左缘。
   */
  scrollCategoryIntoView(id) {
    const targetId = id || this.data.categoryId;
    if (!targetId) return;
    const { windowWidth } = getWindowInfoSafe();
    // 约 48rpx，比原先 24rpx 更松
    const marginPx = Math.max(16, Math.round(((windowWidth || 375) / 750) * 48));

    const run = () => {
      const q = wx.createSelectorQuery();
      q.select('#homeToolbar').boundingClientRect();
      q.select('#homeToolbar').scrollOffset();
      q.select(`#cat-${targetId}`).boundingClientRect();
      q.exec((res) => {
        const bar = res && res[0];
        const off = res && res[1];
        const cat = res && res[2];
        if (!bar || !off || !cat || !cat.width) return;
        const leftBound = bar.left + marginPx;
        const rightBound = bar.right - marginPx;
        let next = off.scrollLeft;
        if (cat.left < leftBound) {
          next = off.scrollLeft + (cat.left - leftBound);
        } else if (cat.right > rightBound) {
          next = off.scrollLeft + (cat.right - rightBound);
        } else {
          return;
        }
        next = Math.max(0, next);
        // 同值时微调，强制 scroll-view 响应
        if (Math.abs(next - (this.data.catScrollLeft || 0)) < 0.5) {
          next = next < 1 ? next + 0.5 : next - 0.5;
        }
        this.setData({ catScrollLeft: next });
      });
    };

    setTimeout(run, 40);
  },

  /** 缓存相邻分类文案，跟手时只改数字字段 */
  refreshHintMeta() {
    const filters = this.data.filters || [];
    const idx = this.categoryIndex();
    const prev = idx > 0 ? filters[idx - 1] : null;
    const next =
      idx >= 0 && idx < filters.length - 1 ? filters[idx + 1] : null;
    this._hintMeta = {
      prevIcon: prev
        ? '/static/emoji/swipe-prev.png'
        : '/static/emoji/swipe-end.png',
      prevTitle: prev ? '上一站' : '到头啦～',
      prevName: prev ? prev.name : '已经是第一个分类',
      nextIcon: next
        ? '/static/emoji/swipe-next.png'
        : '/static/emoji/swipe-end.png',
      nextTitle: next ? '下一站' : '到头啦～',
      nextName: next ? next.name : '滑回去看看别的吧',
    };
  },

  /** 根据 swipeX 生成露白区提示（上一站 / 下一站 / 到头） */
  buildSwipeHintPatch(swipeX) {
    if (!this._hintMeta) this.refreshHintMeta();
    const meta = this._hintMeta;
    const abs = Math.abs(swipeX || 0);
    const opacity = Math.min(1, abs / 56);
    const revealWidth = Math.round(abs);

    if (swipeX > 8) {
      return {
        swipeHintLeft: {
          show: true,
          opacity,
          revealWidth,
          icon: meta.prevIcon,
          title: meta.prevTitle,
          name: meta.prevName,
        },
        swipeHintRight: {
          show: false,
          opacity: 0,
          revealWidth: 0,
          icon: meta.nextIcon,
          title: '',
          name: '',
        },
      };
    }
    if (swipeX < -8) {
      return {
        swipeHintLeft: {
          show: false,
          opacity: 0,
          revealWidth: 0,
          icon: meta.prevIcon,
          title: '',
          name: '',
        },
        swipeHintRight: {
          show: true,
          opacity,
          revealWidth,
          icon: meta.nextIcon,
          title: meta.nextTitle,
          name: meta.nextName,
        },
      };
    }
    return {
      swipeHintLeft: {
        show: false,
        opacity: 0,
        revealWidth: 0,
        icon: meta.prevIcon,
        title: '',
        name: '',
      },
      swipeHintRight: {
        show: false,
        opacity: 0,
        revealWidth: 0,
        icon: meta.nextIcon,
        title: '',
        name: '',
      },
    };
  },

  /** 跟手帧：锁滚动 + 更新位移/提示 */
  buildSwipeMovePatch(swipeX) {
    return {
      swipeX,
      swipeDragging: true,
      swipeScrollLock: true,
      pageAnim: '',
      ...this.buildSwipeHintPatch(swipeX),
    };
  },

  setSwipeScrollLock(locked) {
    if (!!this.data.swipeScrollLock === !!locked) return;
    this.setData({ swipeScrollLock: !!locked });
  },

  resetSwipePane(animated) {
    const clearHints = this.buildSwipeHintPatch(0);
    if (!this.data.swipeX && !this.data.swipeDragging && !this.data.swipeScrollLock) {
      if (this.data.swipeHintLeft.show || this.data.swipeHintRight.show) {
        this.setData(clearHints);
      }
      return;
    }
    this.setData({
      swipeX: 0,
      swipeDragging: !animated,
      swipeScrollLock: false,
      ...clearHints,
    });
    if (animated) {
      setTimeout(() => {
        if (!this.data.swipeX) this.setData({ swipeDragging: false });
      }, 280);
    }
  },

  /** 跟手位移：边界带阻尼 */
  calcSwipeX(dx) {
    const { windowWidth } = getWindowInfoSafe();
    const w = windowWidth || 375;
    const filters = this.data.filters || [];
    const idx = this.categoryIndex();
    const atStart = idx <= 0;
    const atEnd = idx < 0 || idx >= filters.length - 1;
    if ((atStart && dx > 0) || (atEnd && dx < 0)) {
      return Math.round(dx * 0.22);
    }
    const max = w * 0.55;
    return Math.round(Math.max(-max, Math.min(max, dx)));
  },

  /** 按偏移切换相邻分类；dx<0 下一分类，dx>0 上一分类。连续甩出→对侧滑入，避免跳变 */
  switchCategoryBySwipe(dx) {
    if (this._swipeSwitching) return false;
    const filters = this.data.filters || [];
    if (filters.length < 2) return false;
    const idx = this.categoryIndex();
    if (idx < 0) return false;
    const nextIdx = dx < 0 ? idx + 1 : idx - 1;
    if (nextIdx < 0 || nextIdx >= filters.length) return false;

    const { windowWidth } = getWindowInfoSafe();
    const w = windowWidth || 375;
    const outX = dx < 0 ? -w : w;
    const inFrom = dx < 0 ? w : -w;
    const nextId = filters[nextIdx].id;

    this._swipeSwitching = true;
    // 1) 当前页继续滑出屏幕（期间保持锁滚动）
    this.setData({
      swipeX: outX,
      swipeDragging: false,
      swipeScrollLock: true,
      pageAnim: '',
      ...this.buildSwipeHintPatch(outX),
    });

    setTimeout(() => {
      // 2) 瞬移到对侧（无 transition），换分类数据
      this.setData(
        {
          swipeX: inFrom,
          swipeDragging: true,
          swipeScrollLock: true,
          pageAnim: '',
          ...this.buildSwipeHintPatch(0),
        },
        () => {
          this.switchCategory(nextId, 0, { keepSwipe: true });
          this.refreshHintMeta();
          // 3) 等无 transition 的帧落地后，再滑入（过短会吃掉位移）
          setTimeout(() => {
            this.setData({
              swipeX: 0,
              swipeDragging: false,
              swipeScrollLock: false,
            });
            setTimeout(() => {
              this._swipeSwitching = false;
            }, 360);
          }, 48);
        },
      );
    }, 260);
    return true;
  },

  /** 已取消左右滑切分类 */
  onBodyTouchStart() {},
  onBodyTouchMove() {},
  onBodyTouchEnd() {},

  onListScroll(e) {
    const top = e && e.detail && e.detail.scrollTop;
    if (typeof top !== 'number') return;
    this._listScrollTop = top;
    if (this._backTopSyncTimer) return;
    this._backTopSyncTimer = setTimeout(() => {
      this._backTopSyncTimer = null;
      const next = this._listScrollTop || 0;
      if (next === this.data.listScrollTop) return;
      this.setData({ listScrollTop: next });
    }, BACK_TOP_SYNC_MS);
  },

  onBackToTop() {
    this.scrollListToTop();
  },

  /** 列表滚回顶部；scroll-top 同值不生效，故 0/0.01 交替 + into-view 兜底 */
  scrollListToTop() {
    if (this._backTopSyncTimer) {
      clearTimeout(this._backTopSyncTimer);
      this._backTopSyncTimer = null;
    }
    if (this._intoViewClearTimer) {
      clearTimeout(this._intoViewClearTimer);
      this._intoViewClearTimer = null;
    }
    this._listScrollTop = 0;
    const scrollerTop = this.data.scrollerTop === 0 ? 0.01 : 0;
    this.setData({
      scrollerTop,
      listScrollTop: 0,
      scrollerIntoView: '',
    }, () => {
      this.setData({ scrollerIntoView: 'homeScrollerTop' });
      this._intoViewClearTimer = setTimeout(() => {
        this._intoViewClearTimer = null;
        if (this.data.scrollerIntoView === 'homeScrollerTop') {
          this.setData({ scrollerIntoView: '' });
        }
      }, 400);
    });
  },

  /** 列表重置时滚回顶部（分类切换等） */
  resetListScroll() {
    this.scrollListToTop();
  },

  clearPackSelection() {
    const hasSelected =
      this.data.selectedCount || Object.keys(this.data.selectedMap || {}).length;
    if (!hasSelected && !this.data.batchContentType) return;
    this.setData({
      selectedMap: {},
      selectedCount: 0,
      approxCount: 0,
      approxCost: 0,
      batchContentType: '',
      batchTypeName: '',
      batchShowVariant: this.data.selectMode ? false : this.data.batchShowVariant,
      batchUnitLabel: '张',
      batchMetaText: this.data.selectMode
        ? '请选择同一类型的合集'
        : '已选 0 个合集',
      batchVariant: 'static',
    });
  },

  resolveSelectedContentType(selectedMap) {
    const map = selectedMap || {};
    let locked = '';
    (this.getList() || []).some((item) => {
      if (!item || !map[item._id]) return false;
      locked = normalizeContentType(item.contentType);
      return true;
    });
    return locked;
  },

  computeBatchMeta(selectedMap, variant, lockedType) {
    const map = selectedMap || {};
    const type = lockedType || this.resolveSelectedContentType(map);
    const emojiOnly = !type || isEmojiType(type);
    const v = emojiOnly && variant === 'anim' ? 'anim' : 'static';
    let selectedCount = 0;
    let approxCount = 0;
    let approxCost = 0;
    (this.getList() || []).forEach((item) => {
      if (!item || !map[item._id]) return;
      selectedCount += 1;
      const itemType = normalizeContentType(item.contentType);
      if (type && itemType !== type) return;
      const n = Math.max(0, Number(item.emojiCount) || 0);
      approxCount += n;
      approxCost += n * downloadCostForPack(itemType, v);
    });
    const typeName = type ? contentTypeLabel(type) : '';
    const unitLabel =
      type === 'video' || type === 'avatar' ? '个' : '张';
    const countText = type
      ? formatItemCount(approxCount, type)
      : `约 ${approxCount} 张`;
    const metaParts = [`已选 ${selectedCount} 个合集`];
    if (typeName) metaParts.push(typeName);
    if (approxCount) metaParts.push(countText);
    if (approxCost) metaParts.push(`${approxCost} 积分`);
    return {
      selectedCount,
      approxCount,
      approxCost,
      batchContentType: type || '',
      batchTypeName: typeName,
      batchContentTypeIconSrc: type
        ? contentTypeIconSrc(type)
        : contentTypeIconSrc(CONTENT_TYPE_ALL),
      batchContentTypeColorStyle: type
        ? contentTypeColorStyle(type)
        : contentTypeColorStyle(CONTENT_TYPE_ALL),
      batchShowVariant: emojiOnly && !!type,
      batchUnitLabel: unitLabel,
      batchVariant: v,
      batchMetaText: metaParts.join(' · '),
    };
  },

  onToggleSelectMode() {
    if (this.data.batchSaving) return;
    if (this.data.selectMode) {
      const showAds = shouldShowHomeFeedAds();
      this.setData({
        selectMode: false,
        selectedMap: {},
        selectedCount: 0,
        approxCount: 0,
        approxCost: 0,
        batchContentType: '',
        batchTypeName: '',
        batchShowVariant: true,
        batchUnitLabel: '张',
        batchMetaText: '已选 0 个合集',
        batchVariant: 'static',
        showFeedAds: showAds,
        feedPages: this.feedPagesFrom(this.getList(), showAds),
      });
      return;
    }
    // 多选时先藏广告，避免误触、也少占勾选空间
    this.setData({
      selectMode: true,
      selectedMap: {},
      selectedCount: 0,
      approxCount: 0,
      approxCost: 0,
      batchContentType: '',
      batchTypeName: '',
      batchShowVariant: false,
      batchMetaText: '请选择同一类型的合集',
      batchVariant: 'static',
      feedPages: this.feedPagesFrom(this.getList(), false),
    });
  },

  onTogglePack(e) {
    if (!this.data.selectMode || this.data.batchSaving) return;
    const packId = e.detail && e.detail.packId;
    if (!packId) return;
    const pack = (this.getList() || []).find((p) => p && p._id === packId);
    if (!pack) return;
    const packType = normalizeContentType(pack.contentType);
    const selectedMap = { ...(this.data.selectedMap || {}) };
    if (selectedMap[packId]) {
      delete selectedMap[packId];
    } else {
      const locked = this.data.batchContentType;
      if (locked && locked !== packType) {
        wx.showToast({
          title: `只能选同类型：已选「${contentTypeLabel(locked)}」`,
          icon: 'none',
        });
        return;
      }
      selectedMap[packId] = true;
    }
    const meta = this.computeBatchMeta(selectedMap, this.data.batchVariant);
    this.setData({
      selectedMap,
      ...meta,
    });
  },

  onBatchVariantTap(e) {
    if (!this.data.batchShowVariant) return;
    const value =
      (e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.value) ||
      '';
    const batchVariant = value === 'anim' ? 'anim' : 'static';
    if (batchVariant === this.data.batchVariant) return;
    this.setData({
      ...this.computeBatchMeta(this.data.selectedMap, batchVariant),
    });
  },

  confirmAsync(content, options = {}) {
    const {
      title = '确认保存',
      icon = CONFIRM_ICONS.static,
      okText = '确认保存',
    } = options;
    return new Promise((resolve) => {
      if (this._confirmResolve) {
        this._confirmResolve(false);
        this._confirmResolve = null;
      }
      this._confirmResolve = resolve;
      this.setData({
        confirmVisible: true,
        confirmTitle: title,
        confirmContent: content,
        confirmIcon: icon,
        confirmOkText: okText,
      });
    });
  },

  settleConfirm(ok) {
    const resolve = this._confirmResolve;
    this._confirmResolve = null;
    this.setData({ confirmVisible: false });
    if (typeof resolve === 'function') resolve(!!ok);
  },

  onConfirmOk() {
    this.settleConfirm(true);
  },

  onConfirmCancel() {
    this.settleConfirm(false);
  },

  goRedeem() {
    wx.switchTab({ url: '/pages/my/index' });
  },

  /** 积分不足：优先救急广告，否则去「我的」 */
  async offerAdOrRedeem(opts = {}) {
    const res = await promptSaveAdForPoints({
      page: this,
      maxRounds: 2,
      ...opts,
    });
    if (res.action === 'go_my') this.goRedeem();
    return !!res.ok;
  },

  async buildBatchJobs(packIds, variant, lockedType) {
    const jobs = [];
    let skippedPacks = 0;
    let mixedType = false;
    const expected = lockedType ? normalizeContentType(lockedType) : '';
    for (let i = 0; i < packIds.length; i += 1) {
      const packId = packIds[i];
      // eslint-disable-next-line no-await-in-loop
      const res = await callFunction('getPackDetail', { packId });
      const data = (res && res.data) || {};
      const contentType = normalizeContentType(data.contentType);
      if (expected && contentType !== expected) {
        mixedType = true;
        skippedPacks += 1;
        continue;
      }
      const slots = Array.isArray(data.slots) ? data.slots : [];
      let indexes;
      if (variant === 'anim' && contentType === 'emoji') {
        indexes = slots.filter((s) => s && s.hasAnim).map((s) => Number(s.index));
        if (!indexes.length) {
          skippedPacks += 1;
          continue;
        }
      } else if (variant === 'anim' && contentType !== 'emoji') {
        // 非表情合集无动态；批量选「动态」时跳过
        skippedPacks += 1;
        continue;
      } else {
        const count = Math.max(
          0,
          Number(data.emojiCount) || slots.length || 0,
        );
        indexes = slots.length
          ? slots.map((s) => Number(s.index))
          : Array.from({ length: count }, (_, idx) => idx);
      }
      indexes = indexes.filter((n) => !Number.isNaN(n) && n >= 0);
      if (!indexes.length) {
        skippedPacks += 1;
        continue;
      }
      jobs.push({ packId, indexes, contentType });
    }
    return { jobs, skippedPacks, mixedType };
  },

  async onBatchDownload() {
    if (this.data.batchSaving) return;
    const selectedMap = this.data.selectedMap || {};
    const packIds = Object.keys(selectedMap).filter((id) => selectedMap[id]);
    if (!packIds.length) {
      wx.showToast({ title: '请先选择合集', icon: 'none' });
      return;
    }

    const lockedType =
      this.data.batchContentType || this.resolveSelectedContentType(selectedMap);
    // 列表侧再校一遍：禁止不同类型混下
    const mixedInList = (this.getList() || []).some((item) => {
      if (!item || !selectedMap[item._id]) return false;
      return normalizeContentType(item.contentType) !== normalizeContentType(lockedType);
    });
    if (!lockedType || mixedInList) {
      wx.showToast({ title: '请只选择同一类型的合集', icon: 'none' });
      return;
    }

    const variant =
      isEmojiType(lockedType) && this.data.batchVariant === 'anim'
        ? 'anim'
        : 'static';
    // 预检：用勾选合集均价估一把，避免明显不够还进流程
    const preMeta = this.computeBatchMeta(selectedMap, variant, lockedType);
    const minUnit =
      preMeta.approxCount > 0
        ? Math.max(1, Math.floor(preMeta.approxCost / preMeta.approxCount))
        : downloadCostForPack(lockedType, variant);
    if (spendablePoints(getCachedEntitlement()) < minUnit) {
      const ready = await this.offerAdOrRedeem({
        need: minUnit,
        count: 1,
        unitCost: minUnit,
        actionLabel: '保存原文件',
      });
      if (!ready || spendablePoints(getCachedEntitlement()) < minUnit) return;
    }

    const hud = this.selectComponent('#saveHud');
    this.setData({ batchSaving: true });
    if (hud) {
      hud.start({
        title: '正在整理合集',
        subtitle: `读取 ${packIds.length} 个合集的原图清单…`,
        percent: 12,
        indeterminate: true,
      });
    }

    let jobs = [];
    let skippedPacks = 0;
    try {
      const built = await this.buildBatchJobs(packIds, variant, lockedType);
      jobs = built.jobs;
      skippedPacks = built.skippedPacks;
      if (built.mixedType) {
        if (hud) hud.hide();
        this.setData({ batchSaving: false });
        wx.showToast({ title: '请只选择同一类型的合集', icon: 'none' });
        return;
      }
    } catch (err) {
      if (hud) {
        hud.fail({ title: '加载合集失败', subtitle: (err && err.message) || '请稍后重试' });
      } else {
        wx.showToast({ title: (err && err.message) || '加载合集失败', icon: 'none' });
      }
      this.setData({ batchSaving: false });
      return;
    }

    const totalCount = jobs.reduce((sum, j) => sum + (j.indexes || []).length, 0);
    const totalCost = jobs.reduce((sum, j) => {
      const n = (j.indexes || []).length;
      return sum + n * downloadCostForPack(j.contentType, variant);
    }, 0);
    const avgUnit =
      totalCount > 0 ? Math.max(1, Math.round(totalCost / totalCount)) : downloadCost(variant);
    if (hud) hud.hide();

    if (!totalCount) {
      this.setData({ batchSaving: false });
      wx.showToast({
        title: variant === 'anim' ? '所选合集暂无动态原图' : '所选合集没有可下载原图',
        icon: 'none',
      });
      return;
    }

    let spendable = spendablePoints(getCachedEntitlement());
    let canAll = spendable >= totalCost;
    let maxCount = avgUnit > 0 ? Math.floor(spendable / avgUnit) : 0;

    if (!canAll) {
      this.setData({ batchSaving: false });
      const ready = await this.offerAdOrRedeem({
        need: totalCost,
        count: totalCount,
        unitCost: avgUnit,
        actionLabel: `保存 ${totalCount} 项`,
      });
      if (!ready) return;
      spendable = spendablePoints(getCachedEntitlement());
      canAll = spendable >= totalCost;
      maxCount = avgUnit > 0 ? Math.floor(spendable / avgUnit) : 0;
      if (!canAll) {
        await this.confirmAsync(
          `当前 ${spendable} 积分，约够保存 ${maxCount} / ${totalCount} 项（预计共 ${totalCost} 积分）。请减少合集后再下载，或继续看广告补积分。`,
          { title: '积分不太够哦', icon: CONFIRM_ICONS.warn, okText: '去重选' },
        );
        return;
      }
      this.setData({ batchSaving: true });
    }

    const typeName = contentTypeLabel(lockedType);
    const kindLabel =
      variant === 'anim'
        ? '动态 GIF'
        : lockedType === 'video'
          ? '原视频'
          : lockedType === 'avatar'
            ? '头像原图'
            : lockedType === 'wallpaper'
              ? '壁纸原图'
              : '静态原图';
    const kindIcon = variant === 'anim' ? CONFIRM_ICONS.anim : CONFIRM_ICONS.static;
    let confirmText = `将保存 ${jobs.length} 个「${typeName}」合集共 ${totalCount} 项「${kindLabel}」，预计消耗 ${totalCost} 积分（先扣本月额度，再扣积分）。确认后按条扣费并写入相册。`;
    if (skippedPacks) {
      confirmText += `（另有 ${skippedPacks} 个合集无可用原文件将跳过）`;
    }
    const confirmed = await this.confirmAsync(confirmText, {
      title: `保存${kindLabel}`,
      icon: kindIcon,
      okText: '确认保存',
    });
    if (!confirmed) {
      this.setData({ batchSaving: false });
      return;
    }

    if (hud) {
      hud.start({
        title: `批量保存${kindLabel}`,
        subtitle: `准备保存共 ${totalCount} 项…`,
        current: 1,
        total: totalCount,
        percent: 4,
        indeterminate: false,
      });
    }

    let result;
    try {
      result = await runBatchDownload({
        jobs,
        variant,
        onProgress: ({ current, total, percent, subtitle }) => {
          if (hud) {
            hud.update({
              current,
              total,
              percent,
              subtitle,
              indeterminate: false,
            });
          }
        },
      });
    } catch (err) {
      if (hud) {
        hud.fail({ title: '保存失败', subtitle: (err && err.message) || '请稍后重试' });
      } else {
        wx.showToast({ title: (err && err.message) || '保存失败', icon: 'none' });
      }
      this.setData({ batchSaving: false });
      return;
    }

    result.skippedPacks = skippedPacks;
    const tip = formatBatchResultTip(result);
    if (hud) {
      if (result.okCount) {
        hud.succeed({
          title: `已保存 ${result.okCount} 项到相册`,
          subtitle: tip,
          autoHideMs: 2000,
        });
      } else {
        hud.fail({ title: '未能保存', subtitle: tip, autoHideMs: 2200 });
      }
    } else {
      wx.showToast({
        title: tip,
        icon: result.okCount ? 'success' : 'none',
        duration: 2500,
      });
    }

    if (result.okCount) {
      this.setData({
        selectMode: false,
        selectedMap: {},
        selectedCount: 0,
        approxCount: 0,
        approxCost: 0,
        batchSaving: false,
      });
    } else {
      this.setData({ batchSaving: false });
    }

    if (result.stoppedByBalance && !result.okCount) {
      await this.offerAdOrRedeem({
        need: downloadCost(variant),
        count: 1,
        unitCost: downloadCost(variant),
        actionLabel: '继续保存',
      });
    }
  },

  async resolveCoverRatios(list, seq) {
    const out = [];
    for (let i = 0; i < list.length; i += 1) {
      if (seq !== this._listSeq) return null;
      const item = list[i];
      const fromApi = Number(item.coverRatio) || 0;
      if (fromApi > 0.2 && fromApi < 4) {
        out.push({ ...item, coverRatio: fromApi });
        continue;
      }
      let cached = 0;
      try {
        cached = Number(wx.getStorageSync(`coverRatio_${item._id}`)) || 0;
      } catch (err) {
        cached = 0;
      }
      if (cached > 0.2 && cached < 4) {
        out.push({ ...item, coverRatio: cached });
        continue;
      }
      if (!item.coverUrl) {
        out.push({ ...item, coverRatio: 1 });
        continue;
      }
      // 缺比例时用默认值先展示；封面 load 后由 pack-card 派发 ratiochange 纠正
      out.push({ ...item, coverRatio: 1 });
    }
    return out;
  },

  /**
   * 封面实测比例回写：只改对应项，不重排列，避免组件重挂导致封面空白。
   */
  /** 局部回写单个合集字段到 feedPages，避免整表 setData */
  patchPackInFeedPages(packId, updater, extraPatch = {}) {
    const id = String(packId || '').trim();
    const pages = this.data.feedPages || [];
    const patch = { ...extraPatch };
    let hit = false;
    for (let p = 0; p < pages.length; p += 1) {
      const blocks = pages[p] || [];
      for (let idx = 0; idx < blocks.length; idx += 1) {
        const b = blocks[idx];
        if (!b) continue;
        if (b.pack && b.pack._id === id) {
          patch[`feedPages[${p}][${idx}].pack`] = updater(b.pack);
          hit = true;
        } else if (b.type === 'wall-grid' && Array.isArray(b.packs)) {
          for (let k = 0; k < b.packs.length; k += 1) {
            const pk = b.packs[k];
            if (pk && pk._id === id) {
              patch[`feedPages[${p}][${idx}].packs[${k}]`] = updater(pk);
              hit = true;
            }
          }
        }
      }
    }
    if (hit || Object.keys(extraPatch).length) {
      this.setData(patch);
    }
  },

  onCoverRatioChange(e) {
    const detail = (e && e.detail) || {};
    const packId = detail.packId;
    const ratio = Number(detail.coverRatio) || 0;
    if (!packId || !(ratio > 0.2 && ratio < 4)) return;

    const patchItem = (item) =>
      item && item._id === packId ? { ...item, coverRatio: ratio } : item;

    const list = (this.getList() || []).map(patchItem);
    this._list = list;
    this.patchPackInFeedPages(packId, patchItem, { listCount: list.length });

    const cacheKey = listCacheKey(
      this.data.categoryId,
      this.data.keyword,
      this.data.contentType,
    );
    if (this._listCache && this._listCache[cacheKey] && this._listCache[cacheKey].list) {
      this._listCache[cacheKey].list = this._listCache[cacheKey].list.map(patchItem);
    }
  },

  /** 表情/头像行：进详情（多选时改勾选） */
  onOpenPackRow(e) {
    const id =
      (e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.id) ||
      '';
    if (!id) return;
    if (this.data.selectMode) {
      this.onTogglePack({ detail: { packId: id } });
      return;
    }
    warmSubpackages(['pack']);
    prefetchPackDetail(id);
    wx.navigateTo({ url: `/pages/pack/detail/index?id=${id}` });
  },

  /** 单条封面换成新签并刷新瀑布流对应项 */
  patchPackCover(packId, coverUrl, coverFileID) {
    const id = String(packId || '').trim();
    const url = String(coverUrl || '').trim();
    if (!id || !url) return;
    const patchItem = (item) => {
      if (!item || item._id !== id) return item;
      return {
        ...item,
        coverUrl: url,
        coverFileID: coverFileID || item.coverFileID || '',
        slides: [url],
      };
    };
    const list = (this.getList() || []).map(patchItem);
    this._list = list;
    this.patchPackInFeedPages(id, patchItem, { listCount: list.length });
    const cacheKey = listCacheKey(
      this.data.categoryId,
      this.data.keyword,
      this.data.contentType,
    );
    if (this._listCache && this._listCache[cacheKey] && this._listCache[cacheKey].list) {
      this._listCache[cacheKey].list = this._listCache[cacheKey].list.map(patchItem);
    }
  },

  /** 四预览格某一格换成新签 */
  patchPackPreview(packId, index, previewUrl, previewFileID, opts = {}) {
    const id = String(packId || '').trim();
    const i = Number(index);
    if (!id || !Number.isFinite(i) || i < 0) return;
    const url = String(previewUrl || '').trim();
    const forceRemount = !!(opts && opts.forceRemount);
    const patchItem = (item) => {
      if (!item || item._id !== id) return item;
      const urls = Array.isArray(item.previewUrls)
        ? item.previewUrls.slice()
        : [];
      const fileIDs = Array.isArray(item.previewFileIDs)
        ? item.previewFileIDs.slice()
        : [];
      const reloadKeys = Array.isArray(item.previewReloadKeys)
        ? item.previewReloadKeys.slice()
        : [];
      while (urls.length <= i) urls.push('');
      while (fileIDs.length <= i) fileIDs.push('');
      while (reloadKeys.length <= i) reloadKeys.push(0);
      urls[i] = url;
      if (previewFileID) fileIDs[i] = String(previewFileID).trim();
      if (forceRemount) reloadKeys[i] = (Number(reloadKeys[i]) || 0) + 1;
      return {
        ...item,
        previewUrls: urls,
        previewFileIDs: fileIDs,
        previewReloadKeys: reloadKeys,
      };
    };
    const list = (this.getList() || []).map(patchItem);
    this._list = list;
    const rowN = this.data.previewRowCount || resolvePreviewRowCount();
    this.patchPackInFeedPages(
      id,
      (pk) => {
        const next = patchItem(pk);
        return isPreviewRowPack(next) ? enrichPreviewRowPack(next, rowN) : next;
      },
      { listCount: list.length },
    );
    const cacheKey = listCacheKey(
      this.data.categoryId,
      this.data.keyword,
      this.data.contentType,
    );
    if (this._listCache && this._listCache[cacheKey] && this._listCache[cacheKey].list) {
      this._listCache[cacheKey].list = this._listCache[cacheKey].list.map(patchItem);
    }
  },

  /**
   * smart-image 已换签重挂；这里只同步列表/缓存，避免滚动回收后又用旧链。
   */
  onPreviewResign(e) {
    const ds =
      (e && e.currentTarget && e.currentTarget.dataset) ||
      (e && e.target && e.target.dataset) ||
      {};
    const packId = String(ds.packId || '').trim();
    const index = Number(ds.index);
    const next = String((e && e.detail && e.detail.src) || '').trim();
    const fileID = String((e && e.detail && e.detail.fileId) || '').trim();
    if (!packId || !Number.isFinite(index) || index < 0 || !next) return;
    this.patchPackPreview(packId, index, next, fileID, { forceRemount: false });
  },

  /**
   * 封面临时链失效：按 coverFileID 换新签即可。
   * 切勿整表 loadList(true)：翻页后连环 cover error 会把列表打回第一页。
   */
  async onCoverError(e) {
    const detail = (e && e.detail) || {};
    const packId = String(detail.packId || '').trim();
    if (!packId) return;
    const item =
      (this.getList() || []).find((row) => row && row._id === packId) || null;
    const coverFileID = String(
      (item && item.coverFileID) || detail.coverFileID || '',
    ).trim();

    if (packId) forgetTempUrl(packCoverCacheKey(packId));
    if (coverFileID) forgetTempUrl(coverFileID);
    if (!coverFileID) return;

    if (!this._coverResignIds) this._coverResignIds = new Set();
    if (this._coverResignIds.has(packId)) return;
    this._coverResignIds.add(packId);
    try {
      const urls = await getTempFileURLs([coverFileID]);
      const next = String((urls && urls[0]) || '').trim();
      if (next && next !== (item && item.coverUrl)) {
        rememberTempUrl(packCoverCacheKey(packId), next);
        this.patchPackCover(packId, next, coverFileID);
      }
    } catch (err) {
      /* 单张失败保留占位，等用户下拉刷新再整表换签 */
    } finally {
      this._coverResignIds.delete(packId);
    }
  },

  async loadList(reset = false, options = {}) {
    const force = !!(options && options.force);
    let forceRefresh = !!(options && options.forceRefresh);
    if (!this._listCache) this._listCache = Object.create(null);

    const categoryId = this.data.categoryId;
    const contentType = this.data.contentType || CONTENT_TYPE_ALL;
    const keyword = String(this.data.keyword || '').trim();
    const cacheKey = listCacheKey(categoryId, keyword, contentType);

    // 重置时用序号作废进行中的旧请求，避免快切分类写回错数据
    if (reset) {
      this._listSeq += 1;
    }
    const seq = this._listSeq;

    if (reset && !force) {
      const cached = this._listCache[cacheKey];
      if (cached && cached.list && cached.list.length) {
        this.applyListState({
          list: cached.list,
          page: cached.page,
          hasMore: cached.hasMore,
          total: cached.total,
          enter: true,
        });
        const cacheFresh = cached.at > 0 && Date.now() - cached.at < LIST_CACHE_TTL;
        const coversOk =
          cacheFresh &&
          (cached.list || []).every((item) => {
            if (!item || !item._id || !item.coverUrl) return true;
            return !!peekTempUrl(packCoverCacheKey(item._id));
          });
        // 列表与封面链都仍有效才跳过请求；否则静默换签
        if (coversOk) {
          return;
        }
        // 本地链不可用：必须让服务端跳过旧签缓存
        forceRefresh = true;
        // 过期 / 封面链失效：静默后台刷新，不闪整页 loading
      } else {
        this.applyListState({
          list: [],
          page: 1,
          hasMore: true,
          total: keyword ? 0 : this.filterCount(categoryId),
          loading: true,
        });
      }
    } else if (reset && force && !this.getList().length) {
      this.setData({ loading: true, loadingMore: false, page: 1, hasMore: true });
    }

    if (force) forceRefresh = true;

    if (!reset) {
      if (!this.data.hasMore) return;
      if (this.data.loadingMore) return;
      this.setData({ loadingMore: true });
    }

    const page = reset ? 1 : this.data.page;

    try {
      const res = await callFunction('listPacks', {
        page,
        pageSize: 10,
        keyword,
        categoryId,
        contentType,
        // 无搜索：最新为主并插花热门/旧合集；有搜索：纯最新
        mode: keyword ? 'newest' : 'mixed',
        forceRefresh,
      });
      if (seq !== this._listSeq) return;

      const {
        list = [],
        hasMore = false,
        total = 0,
      } = res.data || {};
      const withStableCover = (list || []).map((item) => {
        if (!item || !item._id) return item;
        const previewFileIDs = Array.isArray(item.previewFileIDs)
          ? item.previewFileIDs.map((id) => String(id || '').trim())
          : [];
        const rawPreviews = Array.isArray(item.previewUrls)
          ? item.previewUrls
          : [];
        const previewUrls = rawPreviews.map((url, i) => {
          const u = String(url || '').trim();
          if (!u) return '';
          const key = packPreviewCacheKey(item._id, i);
          const next = forceRefresh
            ? rememberTempUrl(key, u)
            : reuseTempUrl(key, u);
          const fileID = String(previewFileIDs[i] || '').trim();
          if (fileID && next) rememberTempUrl(fileID, next);
          return next;
        });
        if (!item.coverUrl) {
          return {
            ...item,
            coverFileID: item.coverFileID || '',
            coverUrl: '',
            previewFileIDs,
            previewUrls,
          };
        }
        // 强制换签时不要复用客户端旧链（可能 CDN 已拒但 TTL 未到）
        const coverUrl = forceRefresh
          ? rememberTempUrl(packCoverCacheKey(item._id), item.coverUrl)
          : reuseTempUrl(packCoverCacheKey(item._id), item.coverUrl);
        return {
          ...item,
          coverFileID: item.coverFileID || '',
          coverUrl,
          previewFileIDs,
          previewUrls,
        };
      });
      const withRatio = await this.resolveCoverRatios(withStableCover, seq);
      if (!withRatio || seq !== this._listSeq) return;

      // 混排翻页可能把上一页热门又插进来：追加时按 _id 去重
      let incoming = withRatio;
      if (!reset) {
        const seen = new Set(
          (this.getList() || []).map((row) => row && row._id).filter(Boolean),
        );
        incoming = (withRatio || []).filter(
          (row) => row && row._id && !seen.has(row._id),
        );
      }
      const nextList = reset ? withRatio : this.getList().concat(incoming);
      const nextPage = page + 1;
      const nextTotal = Number(total) >= 0 ? Number(total) : nextList.length;

      this._listCache[cacheKey] = {
        at: Date.now(),
        list: nextList,
        page: nextPage,
        hasMore,
        total: nextTotal,
      };

      this.applyListState({
        list: nextList,
        page: nextPage,
        hasMore,
        total: nextTotal,
        // 分页追加：不重排已有列，避免旧卡片重挂封面空白
        appendItems: reset ? null : incoming,
        enter: !!reset,
      });
      // 用列表真实 total 校准分类 count，避免角标残留其它类型的数字
      if (reset && !keyword) {
        this.syncFilterCount(categoryId, nextTotal);
        this.persistHomeSnapshot({
          list: nextList,
          page: nextPage,
          hasMore,
          total: nextTotal,
        });
      }
    } catch (e) {
      if (seq !== this._listSeq) return;
      this.setData({ loading: false, loadingMore: false, enable: false });
      const msg = (e && (e.errMsg || e.message)) || '加载失败';
      if (!/INVALID_ENV|Environment not found|-501000/i.test(msg)) {
        wx.showToast({ title: msg.slice(0, 40), icon: 'none' });
      }
    }
  },

  onRefresherRestore() {
    this._freshing = false;
  },

  onRefresherAbort() {
    this._freshing = false;
    if (this.data.enable) {
      this.setData({ enable: false });
    }
  },

  onRefresh() {
    if (this._freshing) return;
    if (this.data.swipeScrollLock) {
      this._freshing = false;
      if (this.data.enable) this.setData({ enable: false });
      return;
    }
    this._freshing = true;
    if (!this.data.enable) {
      this.setData({ enable: true });
    }
    this.clearPackSelection();
    this.clearListCache();
    this.setData({ libBannerThumbs: [] });
    this.loadCategories();
    this.ensureLibBannerThumbs();
    Promise.resolve(this.loadList(true, { force: true, forceRefresh: true })).finally(() => {
      this._freshing = false;
      this.setData({ enable: false });
    });
  },

  /** scroll-view 触底加载；页级 onReachBottom 在自定义滚动里往往不触发 */
  onScrollToLower() {
    if (this.data.swipeScrollLock) return;
    this.loadList(false);
  },

  onReachBottom() {
    this.loadList(false);
  },

  onEditPack(e) {
    if (!resolveIsAdmin()) return;
    const { packId } = e.detail || {};
    if (!packId) return;
    wx.navigateTo({ url: `/pages/admin/upload/index?id=${packId}` });
  },

  onDeletePack(e) {
    if (!resolveIsAdmin()) return;
    const { packId, title } = e.detail || {};
    if (!packId) return;
    this.setData({
      deleteDialogVisible: true,
      deletePackId: packId,
      deleteTitle: title || '该合集',
    });
  },

  onCancelDelete() {
    this.setData({
      deleteDialogVisible: false,
      deletePackId: '',
      deleteTitle: '',
    });
  },

  async onConfirmDelete() {
    if (!resolveIsAdmin()) {
      this.setData({ deleteDialogVisible: false, deletePackId: '', deleteTitle: '' });
      return;
    }
    const { deletePackId } = this.data;
    this.setData({ deleteDialogVisible: false });
    if (!deletePackId) return;

    wx.showLoading({ title: '删除中', mask: true });
    try {
      await callFunction('adminDeletePack', { packId: deletePackId });
      wx.hideLoading();
      wx.showToast({ title: '已删除', icon: 'success' });
      this.clearListCache();
      this.loadCategories();
      this.loadList(true, { force: true, forceRefresh: true });
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: err.message || '删除失败', icon: 'none' });
    } finally {
      this.setData({ deletePackId: '', deleteTitle: '' });
    }
  },
});
