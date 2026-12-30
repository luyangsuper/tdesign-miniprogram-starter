import config from '~/config';
import { resolveTempFileURLs } from '~/utils/tempUrlCache';
import { isSelfHostedApiEnabled } from '~/utils/api';
import {
  dispatchCloudFunctionViaApi,
  resolveTempUrlsViaCdn,
} from '~/utils/cloudApiBridge';

function friendlyCloudError(err, name) {
  const msg = (err && (err.errMsg || err.message)) || '';
  const code = err && (err.errCode || err.code);
  if (code === -501000 || /FUNCTION_NOT_FOUND|FunctionName parameter could not be found/i.test(msg)) {
    const e = new Error(`云函数「${name}」未部署，请在开发者工具右键 cloudfunctions/${name} → 上传并部署`);
    e.code = 'FUNCTION_NOT_FOUND';
    return e;
  }
  if (/INVALID_ENV|Environment not found/i.test(msg)) {
    const e = new Error('云环境无效，请检查 config.js 的 cloudEnv');
    e.code = 'INVALID_ENV';
    return e;
  }
  if (
    code === -504003 ||
    /FUNCTIONS_TIME_LIMIT_EXCEEDED|timed out after/i.test(msg)
  ) {
    const e = new Error(
      name === 'generatePackCopy'
        ? '文案生成超时：请把云函数 generatePackCopy 超时改为 60 秒后重试'
        : `云函数「${name}」执行超时，请在云开发控制台调高超时时间`,
    );
    e.code = 'FUNCTIONS_TIME_LIMIT_EXCEEDED';
    return e;
  }
  if (
    code === -504002 ||
    /FUNCTIONS_EXECUTE_FAIL|SyntaxError|Unexpected token/i.test(msg)
  ) {
    const e = new Error(
      `云函数「${name}」代码异常（常为部署了损坏文件）。请在开发者工具对该云函数重新「上传并部署：云端安装依赖」`,
    );
    e.code = 'FUNCTIONS_EXECUTE_FAIL';
    return e;
  }
  const e = new Error((err && err.message) || msg || '请求失败');
  e.code = code;
  return e;
}

/** 调用云函数，统一解包 result；开启 config.useSelfHostedApi 后自动路由到自建 Fastify 5 API */
export function callFunction(name, data = {}, opts = {}) {
  const invokeCloud = () => {
    const payload = { name, data };
    const timeout = Number(opts && opts.timeout);
    if (timeout > 0) {
      payload.config = { ...(opts.config || {}), timeout };
    } else if (opts && opts.config) {
      payload.config = opts.config;
    }
    return wx.cloud
      .callFunction(payload)
      .then((res) => {
        const result = res.result || {};
        if (result.ok === false) {
          const err = new Error(result.message || '请求失败');
          err.code = result.code;
          throw err;
        }
        return result;
      })
      .catch((err) => {
        throw friendlyCloudError(err, name);
      });
  };

  if (isSelfHostedApiEnabled()) {
    const fallback = wx.cloud && typeof wx.cloud.callFunction === 'function' ? invokeCloud : null;
    return dispatchCloudFunctionViaApi(name, data, fallback);
  }
  return invokeCloud();
}

/** 把云存储 fileID 转成临时 https 链接（自建模式下零延迟直接拼接 CDN 域名） */
export function getTempFileURLs(fileList = []) {
  const list = (fileList || []).map((id) => String(id || '').trim());
  if (!list.some(Boolean)) return Promise.resolve([]);

  if (isSelfHostedApiEnabled()) {
    return Promise.resolve(resolveTempUrlsViaCdn(list));
  }

  return resolveTempFileURLs(list, (missIds) =>
    wx.cloud.getTempFileURL({ fileList: missIds }).then((res) => {
      const map = Object.create(null);
      (res.fileList || []).forEach((item) => {
        if (item && item.fileID && item.tempFileURL) {
          map[item.fileID] = item.tempFileURL;
        }
      });
      return missIds.map((id) => map[id] || '');
    }),
  );
}

/** 上传本地文件到云存储，返回 fileID */
export function uploadFile(cloudPath, filePath) {
  return wx.cloud.uploadFile({ cloudPath, filePath }).then((res) => res.fileID);
}

export function ensureCloudReady() {
  if (isSelfHostedApiEnabled()) return;
  if (!wx.cloud) {
    throw new Error('请使用支持云开发的基础库');
  }
  if (!config.cloudEnv) {
    console.warn('[cloud] 未配置 cloudEnv，请在 config.js 填写环境 ID');
  }
}
