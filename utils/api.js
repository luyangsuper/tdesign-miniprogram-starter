/**
 * 趣图铺子自建后端 REST API 客户端（Fastify 5 + MongoDB 7 + COS）
 *
 * 特性：
 * - 自动缓存 JWT 到本地 Storage（qutu_jwt_token）
 * - 并发安全的单飞 wx.login() 静默换票（inFlightLogin）
 * - 遇到 401 自动重新登录并重放一次原请求（用户无感知）
 * - resolveMediaUrl() 零延迟将旧 cloud:// 或相对 key 转为 https://cdn.supersun.top/...
 *
 * 启用时机：
 *   等 supersun.top 备案通过并在微信公众平台配置好合法域名后，
 *   将 config.js 的 useSelfHostedApi 改为 true 即可逐步切换。
 */
import config from '~/config';

const TOKEN_STORAGE_KEY = 'qutu_jwt_token';
const USER_STORAGE_KEY = 'qutu_api_user';

let memoryToken = '';
let inFlightLogin = null;

function getApiBase() {
  return String(config.apiBaseUrl || 'https://api.supersun.top').replace(/\/+$/, '');
}

function getCdnBase() {
  return String(config.cdnBaseUrl || 'https://cdn.supersun.top').replace(/\/+$/, '');
}

export function getToken() {
  if (memoryToken) return memoryToken;
  try {
    const t = wx.getStorageSync(TOKEN_STORAGE_KEY);
    if (t) memoryToken = String(t);
  } catch (e) {
    /* ignore */
  }
  return memoryToken;
}

export function setToken(token) {
  memoryToken = token ? String(token) : '';
  try {
    if (memoryToken) wx.setStorageSync(TOKEN_STORAGE_KEY, memoryToken);
    else wx.removeStorageSync(TOKEN_STORAGE_KEY);
  } catch (e) {
    /* ignore */
  }
}

export function clearAuth() {
  setToken('');
  try {
    wx.removeStorageSync(USER_STORAGE_KEY);
  } catch (e) {
    /* ignore */
  }
}

/** 将 cloud:// 或相对路径零延迟转为自有 CDN 固定地址 */
export function resolveMediaUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  let key = '';
  if (s.startsWith('cloud://')) {
    const rest = s.slice('cloud://'.length);
    const slash = rest.indexOf('/');
    key = slash >= 0 ? rest.slice(slash + 1).replace(/^\/+/, '') : '';
  } else {
    key = s.replace(/^\/+/, '');
  }
  if (!key) return '';
  const encoded = key.split('/').map(encodeURIComponent).join('/');
  return `${getCdnBase()}/${encoded}`;
}

function wxLoginCode() {
  return new Promise((resolve, reject) => {
    wx.login({
      success(res) {
        if (res && res.code) resolve(res.code);
        else reject(new Error('wx.login 未返回 code'));
      },
      fail(err) {
        reject(new Error((err && err.errMsg) || 'wx.login 失败'));
      },
    });
  });
}

function rawRequest({ url, method = 'GET', data, header = {}, timeout = 15000 }) {
  return new Promise((resolve, reject) => {
    wx.request({
      url,
      method,
      data,
      header,
      timeout,
      success(res) {
        resolve(res);
      },
      fail(err) {
        reject(new Error((err && err.errMsg) || '网络请求失败'));
      },
    });
  });
}

/** 单飞微信静默登录换取 JWT */
export function apiLogin() {
  if (inFlightLogin) return inFlightLogin;
  inFlightLogin = (async () => {
    const code = await wxLoginCode();
    const res = await rawRequest({
      url: `${getApiBase()}/api/v1/auth/wx-login`,
      method: 'POST',
      data: { code },
      header: { 'Content-Type': 'application/json' },
    });
    const body = (res && res.data) || {};
    if (res.statusCode < 200 || res.statusCode >= 300 || body.ok === false || !body.token) {
      const err = new Error(body.message || `登录失败 (${res.statusCode})`);
      err.code = body.code || 'LOGIN_FAILED';
      throw err;
    }
    setToken(body.token);
    try {
      if (body.user) wx.setStorageSync(USER_STORAGE_KEY, body.user);
    } catch (e) {
      /* ignore */
    }
    return body;
  })().finally(() => {
    inFlightLogin = null;
  });
  return inFlightLogin;
}

/**
 * 统一请求封装
 * @param {string} path 如 '/api/v1/public/packs'
 * @param {object} [opts] { method, data, auth = false, timeout, header }
 */
export async function apiRequest(path, opts = {}) {
  const {
    method = 'GET',
    data,
    auth = false,
    timeout = 15000,
    header = {},
    _retried = false,
  } = opts;

  let token = getToken();
  if (auth && !token) {
    await apiLogin();
    token = getToken();
  }

  const reqHeader = {
    'Content-Type': 'application/json',
    ...header,
  };
  if (token) {
    reqHeader.Authorization = `Bearer ${token}`;
  }

  const url = /^https?:\/\//i.test(path) ? path : `${getApiBase()}${path.startsWith('/') ? path : `/${path}`}`;
  const res = await rawRequest({ url, method, data, header: reqHeader, timeout });

  // Token 过期或失效：静默重新 wx.login() 并重放一次
  if (res.statusCode === 401 && !_retried) {
    setToken('');
    await apiLogin();
    return apiRequest(path, { ...opts, _retried: true });
  }

  const body = (res && res.data) || {};
  if (res.statusCode < 200 || res.statusCode >= 300 || body.ok === false) {
    const err = new Error(body.message || `请求失败 (${res.statusCode})`);
    err.code = body.code || `HTTP_${res.statusCode}`;
    err.statusCode = res.statusCode;
    err.data = body;
    throw err;
  }
  return body;
}

export const apiGet = (path, data, opts = {}) =>
  apiRequest(path, { ...opts, method: 'GET', data });

export const apiPost = (path, data, opts = {}) =>
  apiRequest(path, { ...opts, method: 'POST', data });

export const apiPatch = (path, data, opts = {}) =>
  apiRequest(path, { ...opts, method: 'PATCH', data });

export function isSelfHostedApiEnabled() {
  return Boolean(config.useSelfHostedApi);
}
