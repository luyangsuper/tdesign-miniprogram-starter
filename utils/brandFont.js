/**
 * 品牌展示数字字体：Space Grotesk Bold（OFL）
 * 优先云临时链 / 本地缓存；失败静默回退系统字体。
 */

import { resolvePackStaticUrl } from '~/utils/packStatic';

const FONT_FAMILY = 'Space Grotesk';
const FONT_PATH = '/static/fonts/space-grotesk-700.woff';
const FONT_MIME = 'font/woff';
const FONT_CACHE = `${wx.env.USER_DATA_PATH}/space-grotesk-700.woff`;

let loading = null;
let loaded = false;

function buildDataSource(base64) {
  return `url("data:${FONT_MIME};charset=utf-8;base64,${base64}")`;
}

function loadFromSource(source) {
  return new Promise((resolve) => {
    if (typeof wx.loadFontFace !== 'function') {
      resolve(false);
      return;
    }
    wx.loadFontFace({
      global: true,
      family: FONT_FAMILY,
      source,
      desc: { style: 'normal', weight: '700' },
      scopes: ['webview', 'native'],
      success() {
        loaded = true;
        resolve(true);
      },
      fail() {
        resolve(false);
      },
    });
  });
}

function readBase64(filePath) {
  return new Promise((resolve) => {
    try {
      const fs = wx.getFileSystemManager();
      fs.readFile({
        filePath,
        encoding: 'base64',
        success: (res) => resolve(res && res.data ? String(res.data) : ''),
        fail: () => resolve(''),
      });
    } catch (e) {
      resolve('');
    }
  });
}

function downloadToCache(url) {
  return new Promise((resolve) => {
    if (!url || !/^https?:\/\//i.test(url)) {
      resolve('');
      return;
    }
    wx.downloadFile({
      url,
      filePath: FONT_CACHE,
      success: (res) => {
        if (res && (res.statusCode === 200 || res.statusCode === 304)) {
          resolve(FONT_CACHE);
          return;
        }
        resolve(res && res.tempFilePath ? res.tempFilePath : '');
      },
      fail: () => resolve(''),
    });
  });
}

/**
 * App.onLaunch 调用一次即可；失败静默，页面回退系统字体。
 */
export function ensureBrandDisplayFont() {
  if (loaded) return Promise.resolve(true);
  if (loading) return loading;
  loading = (async () => {
    const remote = await resolvePackStaticUrl(FONT_PATH);
    let filePath = '';
    try {
      const fs = wx.getFileSystemManager();
      fs.accessSync(FONT_CACHE);
      filePath = FONT_CACHE;
    } catch (e) {
      filePath = await downloadToCache(remote);
    }
    const candidates = [filePath, FONT_PATH, FONT_PATH.replace(/^\//, '')].filter(
      Boolean,
    );
    for (let i = 0; i < candidates.length; i += 1) {
      const base64 = await readBase64(candidates[i]);
      if (!base64) continue;
      const ok = await loadFromSource(buildDataSource(base64));
      if (ok) return true;
    }
    if (remote && /^https?:\/\//i.test(remote)) {
      const ok = await loadFromSource(`url("${remote}")`);
      if (ok) return true;
    }
    return loadFromSource(`url("${FONT_PATH}")`);
  })().finally(() => {
    loading = null;
  });
  return loading;
}

export function brandDisplayFontFamily() {
  return FONT_FAMILY;
}
