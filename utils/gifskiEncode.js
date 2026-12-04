/**
 * gifski-wasm（高质量 GIF）微信小程序封装
 *
 * 重要：WXWebAssembly.instantiate 只接受【代码包内】路径（.wasm / .wasm.br），
 * 不能用云下载到 USER_DATA_PATH 的文件，否则会报 not support …
 *
 * 原始 .wasm 已 packOptions.ignore；包内打的是 brotli：gifski_wasm_bg.wasm.br
 * 注意：gifski-wasm 为 AGPL-3.0；至少需要 2 帧才能编码。
 */
import initGifski, { encode as wasmEncode } from '../wasm/gifski/gifski_wasm.js';

/** 必须是代码包路径；优先 .br（体积约 1/3） */
const WASM_PACKAGE = '/wasm/gifski/gifski_wasm_bg.wasm.br';
const WASM_PACKAGE_FALLBACK = '/wasm/gifski/gifski_wasm_bg.wasm';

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

function friendlyWasmError(err) {
  const msg = String((err && err.message) || err || '');
  if (typeof WXWebAssembly === 'undefined') {
    return new Error('当前环境不支持动图编码，请用真机预览');
  }
  if (/not support/i.test(msg)) {
    return new Error('动图编码不可用，请用真机或升级微信后重试');
  }
  return err instanceof Error ? err : new Error(msg || 'GIF 初始化失败');
}

export async function ensureGifski() {
  if (!ready) {
    ready = (async () => {
      if (typeof WXWebAssembly === 'undefined') {
        throw new Error('当前环境不支持动图编码，请用真机预览');
      }
      try {
        return await initGifski(WASM_PACKAGE);
      } catch (err) {
        try {
          return await initGifski(WASM_PACKAGE_FALLBACK);
        } catch (err2) {
          throw friendlyWasmError(err2 || err);
        }
      }
    })().catch((err) => {
      ready = null;
      throw friendlyWasmError(err);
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
