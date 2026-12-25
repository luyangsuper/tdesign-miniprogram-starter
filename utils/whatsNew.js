/**
 * 版本更新说明：顶栏「趣图铺子」红点提示，点击查看；确认后本版本不再提示。
 * 发版时改 APP_VERSION + RELEASES 对应条目即可。
 */

const STORAGE_KEY = 'whats_new_seen_version';

/**
 * 与 package.json version 对齐；发版必改。
 * 未在 RELEASES 里登记的版本不会出红点。
 */
export const APP_VERSION = '3.12.0';

/**
 * @typedef {{ version: string, title?: string, items: string[] }} WhatsNewRelease
 * @type {WhatsNewRelease[]}
 */
export const RELEASES = [
  {
    version: '3.12.0',
    title: '更新说明',
    items: [
      '全新上线「改字表情」：支持静态与动态 GIF 表情自定义文字，首页与详情页新增「可改字」标识，一点即改',
      '搜索体验升级：输入关键词即可实时套用生成「改字表情」预览，支持「换一批」，点图直达精修保存',
      '改字弹窗支持左右滑动切换表情、预设文案一键选用，预览含防盗水印、保存为无水印高清图 / 动图',
      '会员专享「随机文案」推荐（每张表情限一次），轻松配出有趣文案',
      '改字保存接入通用进度弹窗，实时展示合成与保存进度；同步优化包月续费额度立即到账',
      '搜索结果更精准（剔除简介误命中，输入即刷新），并修复活动奖励弹窗重复弹出等问题',
    ],
  },
  {
    version: '3.11.0',
    title: '更新说明',
    items: [
      '合集详情定价升级：支持按不同合集展示专属静图 / 动图积分价，限时优惠与会员价一目了然',
      '「文字表情」工具全面适配暗黑模式与系统主题色，夜间制作更护眼顺手',
      '优化合集详情加载与保存体验，修复若干细节问题',
    ],
  },
  {
    version: '3.10.0',
    title: '更新说明',
    items: [
      '趣味工坊重磅上线「文字表情」制作工具：支持 9 种动态文字特效与快捷表情预设',
      '新增 6 种可叠加背景氛围（双侧礼炮、彩纸飘落、派对星芒、烟花绽放、浪漫飘雪、梦幻泡泡），支持调节密度、尺寸与透明度',
      '首页搜索智能联动：输入关键词即可实时预览 4 种文字表情，点击直达编辑导出',
      '支持导出透明底 PNG 静图与高画质 GIF 动图，一键保存相册；支持积分或看激励广告免费解锁',
      'VIP 会员专享图文混排：支持在文字中插入自定义图片一起生成动态表情',
    ],
  },
  {
    version: '3.9.0',
    title: '更新说明',
    items: [
      '全面优化页面切换与加载流畅度，图标与权益素材本地化，切页更跟手、更省流量',
      '首页列表改用分段增量加载，下拉翻页更顺滑',
      '合集封面与推荐卡片支持自动重试，加载占位更清晰',
      '详情页竖长封面图支持自适应高度铺满展示，减少左右留白',
      '图片工具箱列表升级为功能徽章卡片，分类一目了然',
    ],
  },
  {
    version: '3.8.0',
    title: '更新说明',
    items: [
      '首页搜索升级：支持直接搜索合集内单张表情的含义，找图更精准',
      '搜索命中合集时优先展示对应的动态表情，并标注命中的表情文案',
      '搜索界面更清爽：输入关键词时自动收起推荐入口，素材库命中区统一卡片底色',
      '合集详情页精简展示：去掉多余的「原图 1」编号行，浏览和保存更利落',
      '静/动合集槽位展示优化：仅静态或仅动态的表情各自清晰呈现，互不干扰',
    ],
  },
  {
    version: '3.7.0',
    title: '更新说明',
    items: [
      '首页新增「今日趣图」：当天上新可横滑预览，点「查看全部」进全部趣图',
      '趣图支持单张定价；免费更轻量展示，首页入口用「精选」角标',
      '素材库付费保存可二选一：看广告直存，或直接花积分',
      '广告条数按标价折算（默认每条抵 2 积分，例如 4 分需连看 2 条）',
      '保存弹层改为「看广告 / N积分」两个按钮，路径更清楚',
      '会员权益新增合集五折：合集保存原图始终按会员价扣积分',
    ],
  },
  {
    version: '3.6.0',
    title: '更新说明',
    items: [
      '「我的」新增成就装扮：签到、保存等进度解锁头像框，可随时佩戴切换',
      '头像框衣橱支持成就 / 会员专属 / 选购，装扮一眼换上',
      '像素头像工坊上线：拼眼睛、身体与配色，可导出静态或动态头像',
      '首页搜索边输边找素材库图片，回车再查合集，找图更快',
      '合集卡新增人气氛围：爆火、飙升、新发布等角标与动效',
      '素材库继续扩容：动态表情、梗图、粒子特效等分区浏览；免费 GIF 可发给好友',
      '趣味工坊图片工具加码：旋转、圆角、EXIF、指定大小压缩等',
      '「我的收藏」改版：合集预览格更清晰，管理更顺手',
    ],
  },
  {
    version: '3.5.0',
    title: '更新说明',
    items: [
      '素材库上新：更多表情、梗图、粒子特效等有趣素材',
      '首页合集预览与素材入口优化，浏览更清晰好找',
      '趣味工坊新增一批图片工具：压缩、裁剪、转 GIF、水印等',
      '素材支持发给好友（免费 GIF）、搜索直达，体验更顺手',
      '修复若干显示与返回问题，滚动更稳、加载更省',
    ],
  },
  {
    version: '3.4.0',
    title: '更新说明',
    items: [
      '新增「趣味拼图」：用合集图玩滑动拼图，通关就能领积分',
      '支持计时冲榜与限时挑战，日榜靠前还有额外积分奖励',
      '轻松上手又好玩，每天都能来几局攒积分',
    ],
  },
];

function normalizeVersion(v) {
  return String(v || '')
    .trim()
    .replace(/^v/i, '');
}

export function getSeenWhatsNewVersion() {
  try {
    return normalizeVersion(wx.getStorageSync(STORAGE_KEY));
  } catch (e) {
    return '';
  }
}

export function markWhatsNewSeen(version = APP_VERSION) {
  const v = normalizeVersion(version) || APP_VERSION;
  try {
    wx.setStorageSync(STORAGE_KEY, v);
  } catch (e) {
    /* ignore */
  }
}

/**
 * 当前版本尚未确认过、且 RELEASES 有条目时返回说明；否则 null。
 */
export function getPendingWhatsNew() {
  const current = normalizeVersion(APP_VERSION);
  if (!current) return null;
  if (getSeenWhatsNewVersion() === current) return null;

  const release = RELEASES.find((r) => normalizeVersion(r.version) === current);
  if (!release || !Array.isArray(release.items) || !release.items.length) {
    return null;
  }
  return {
    version: current,
    title: release.title || '更新说明',
    items: release.items.map((t) => String(t || '').trim()).filter(Boolean),
  };
}

function mapReleaseItems(items) {
  return (Array.isArray(items) ? items : [])
    .map((t) => String(t || '').trim())
    .filter(Boolean);
}

/** 任意打开更新说明（含已读版本仍可再看当前版本文案） */
export function getCurrentWhatsNew() {
  const panel = getWhatsNewPanel();
  if (!panel) return null;
  return {
    version: panel.version,
    title: panel.title,
    items: panel.releases[0] ? panel.releases[0].items : [],
    pending: panel.pending,
  };
}

/**
 * 更新说明弹层数据：当前版 + 全部历史；有上一版时带 fromVersion 做「旧 → 新」展示。
 */
export function getWhatsNewPanel() {
  const current = normalizeVersion(APP_VERSION);
  const seen = getSeenWhatsNewVersion();

  const releases = RELEASES.map((r) => {
    const version = normalizeVersion(r.version);
    const items = mapReleaseItems(r.items);
    return {
      version,
      title: r.title || '更新说明',
      items,
    };
  }).filter((r) => r.version && r.items.length);

  if (!releases.length) return null;

  const currentIdx = releases.findIndex((r) => r.version === current);
  const head = currentIdx >= 0 ? releases[currentIdx] : releases[0];
  const headIdx = currentIdx >= 0 ? currentIdx : 0;
  const prevInCatalog =
    headIdx < releases.length - 1 ? releases[headIdx + 1].version : '';

  // 升级箭头：优先用「上次已读」→ 当前；否则用目录里上一版 → 当前
  let fromVersion = '';
  if (seen && seen !== head.version) {
    fromVersion = seen;
  } else if (prevInCatalog) {
    fromVersion = prevInCatalog;
  }

  return {
    title: head.title || '更新说明',
    version: head.version,
    fromVersion,
    showUpgrade: !!fromVersion,
    pending: seen !== head.version,
    releases: releases.map((r, i) => ({
      version: r.version,
      items: r.items,
      isCurrent: r.version === head.version,
      fromVersion: i < releases.length - 1 ? releases[i + 1].version : '',
    })),
  };
}
