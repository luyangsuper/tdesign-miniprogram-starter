/**
 * gifski-wasm（高质量 GIF）微信小程序封装
 * wasm 胶水见 /wasm/gifski；二进制已上云，首次编码时下载到本地缓存。
 *
 * 注意：gifski-wasm 为 AGPL-3.0；至少需要 2 帧才能编码。
 */
import initGifski, { encode as wasmEncode } from '../wasm/gifski/gifski_wasm.js';
import { resolvePackStaticUrl } from '~/utils/packStatic';

const WASM_LOCAL = '/wasm/gifski/gifski_wasm_bg.wasm';
const WASM_CACHE = `${wx.env.USER_DATA_PATH}/gifski_wasm_bg.wasm`;

let ready;

function framesToBuffer(frames) {
  const totalLength = frames.reduce((acc, frame) => {
    const _frame = 'data' in frame ? frame.data : frame;
    return acc + _frame.length;
  }, 0);
  const framesBuffer = new Uint8Array(totalLength);
  let offset = 0;
  frames.forEach((frame) => {
    const _frame = 'data' in frame ? frame.data : frame;
    framesBuffer.set(_frame, offset);
    offset += _frame.length;
  });
  return framesBuffer;
}

function ensureLocalWasmFile(url) {
  return new Promise((resolve) => {
    const fs = wx.getFileSystemManager();
    try {
      fs.accessSync(WASM_CACHE);
      resolve(WASM_CACHE);
      return;
    } catch (e) {
      /* need download */
    }
    if (!url || url === WASM_LOCAL || url.startsWith('/wasm/')) {
      resolve(WASM_LOCAL);
      return;
    }
    wx.downloadFile({
      url,
      filePath: WASM_CACHE,
      success: (res) => {
        if (res && (res.statusCode === 200 || res.statusCode === 304)) {
          resolve(WASM_CACHE);
          return;
        }
        resolve(res && res.tempFilePath ? res.tempFilePath : WASM_LOCAL);
      },
      fail: () => resolve(WASM_LOCAL),
    });
  });
}

export async function ensureGifski() {
  if (!ready) {
    ready = (async () => {
      const remote = await resolvePackStaticUrl(WASM_LOCAL);
      const wasmPath = await ensureLocalWasmFile(remote);
      return initGifski(wasmPath);
    })().catch((err) => {
      ready = null;
      throw err;
    });
  }
  return ready;
}

/**
 * @param {{
 *   frames: Array<Uint8Array|ImageData|{data:Uint8Array|Uint8ClampedArray}>,
 *   width: number,
 *   height: number,
 *   fps?: number,
 *   frameDurations?: number[],
 *   quality?: number,
 *   repeat?: number,
 *   resizeWidth?: number,
 *   resizeHeight?: number,
 * }} options
 * @returns {Promise<Uint8Array>}
 */
export async function encodeGifski(options) {
  await ensureGifski();
  let {
    frames,
    width,
    height,
    fps,
    frameDurations,
    quality = 100,
    repeat,
    resizeWidth,
    resizeHeight,
  } = options || {};

  if (!frames || !frames.length) {
    throw new Error('没有可编码的帧');
  }

  if (frames.length === 1) {
    frames = [frames[0], frames[0]];
    if (!fps && !frameDurations) {
      frameDurations = [100, 100];
    } else if (frameDurations && frameDurations.length === 1) {
      frameDurations = [frameDurations[0], frameDurations[0]];
    }
  }

  if (!fps && !frameDurations) {
    fps = 1;
  }
  if (fps && frameDurations) {
    throw new Error('fps 与 frameDurations 不能同时传');
  }
  if (frameDurations && frameDurations.length !== frames.length) {
    throw new Error('frameDurations 长度必须与帧数一致');
  }

  const framesBuffer = framesToBuffer(frames);
  const durations = frameDurations ? new Uint32Array(frameDurations) : undefined;
  const buffer = await wasmEncode(
    framesBuffer,
    frames.length,
    width,
    height,
    fps,
    durations,
    quality,
    repeat,
    resizeWidth,
    resizeHeight,
  );
  if (!buffer) throw new Error('GIF 编码失败');
  return buffer;
}

export default encodeGifski;
