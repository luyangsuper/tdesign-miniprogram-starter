/**
 * 解析「已上云、打包 ignore」的静态资源：只返回可播/可显的临时 https。
 * 已登记上云的资源失败时不要回退本地路径（ignore 后会 readFile permission denied）。
 */
import { getTempFileURLs } from '~/utils/cloud';
import { peekTempUrl, rememberTempUrl } from '~/utils/tempUrlCache';
import { PACK_STATIC_FILE_IDS } from '~/utils/packStaticAssets';

function normPath(p) {
  const s = String(p || '').trim();
  if (!s) return '';
  if (s.startsWith('cloud://') || /^https?:\/\//i.test(s)) return s;
  return s.startsWith('/') ? s : `/${s}`;
}

export function packStaticFileId(localPath) {
  const key = normPath(localPath);
  if (!key) return '';
  return String(PACK_STATIC_FILE_IDS[key] || '').trim();
}

/** 同步：本地 / 已缓存临时链；cloud 未缓存时返回空，调用方应再 await resolve */
export function peekPackStaticUrl(localPath) {
  const key = normPath(localPath);
  if (!key) return '';
  if (/^https?:\/\//i.test(key) || key.startsWith('wxfile://')) return key;
  const fid = packStaticFileId(key);
  if (!fid) return key;
  return peekTempUrl(fid) || '';
}

/**
 * @param {string} localPath 如 /pages/tools/answerbook/sfx/open.mp3
 * @returns {Promise<string>} https 或本地回退
 */
export async function resolvePackStaticUrl(localPath) {
  const key = normPath(localPath);
  if (!key) return '';
  if (/^https?:\/\//i.test(key) || key.startsWith('wxfile://')) return key;
  const fid = packStaticFileId(key);
  if (!fid) return key;
  const cached = peekTempUrl(fid);
  if (cached) return cached;
  try {
    const urls = await getTempFileURLs([fid]);
    const url = String((urls && urls[0]) || '').trim();
    if (url) {
      rememberTempUrl(fid, url);
      return url;
    }
  } catch (e) {
    console.warn('[packStatic] resolve', key, e);
  }
  // 已上云：勿回退本地，避免 ignore 资源触发 permission denied
  return '';
}

/**
 * 批量解析；返回与入参等长的 url 数组
 * @param {string[]} localPaths
 */
export async function resolvePackStaticUrls(localPaths) {
  const keys = (localPaths || []).map(normPath);
  const fids = [];
  const fidIndex = [];
  keys.forEach((key, i) => {
    const fid = packStaticFileId(key);
    if (fid && !peekTempUrl(fid)) {
      fids.push(fid);
      fidIndex.push(i);
    }
  });
  if (fids.length) {
    try {
      const urls = await getTempFileURLs(fids);
      fids.forEach((fid, j) => {
        const url = String((urls && urls[j]) || '').trim();
        if (url) rememberTempUrl(fid, url);
      });
    } catch (e) {
      console.warn('[packStatic] batch', e);
    }
  }
  return Promise.all(keys.map((key) => resolvePackStaticUrl(key)));
}

export default {
  packStaticFileId,
  peekPackStaticUrl,
  resolvePackStaticUrl,
  resolvePackStaticUrls,
};
