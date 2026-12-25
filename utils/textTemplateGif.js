/**
 * 微信小程序端纯 JS 动态改字 GIF 编码器（基于 gifenc，零依赖）。
 * - 直接从 OffscreenCanvas 读取 RGBA 像素，跳过 PNG 中转编解码
 * - 自动检测透明底图，使用 dispose: 2 + transparentIndex 避免残影
 * - 逐帧让出事件循环，避免主线程卡死并实时回报进度
 */
import { GIFEncoder, quantize, applyPalette } from './gifenc';
import { renderTemplateToCanvas } from './textTemplateRender';

const ALPHA_THRESHOLD = 128;

function yieldFrame() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function nearestOpaqueIndex(r, g, b, palette, transparentIndex) {
  let best = -1;
  let bestDist = Infinity;
  for (let i = 0; i < palette.length; i++) {
    if (i === transparentIndex) continue;
    const c = palette[i];
    const dr = r - c[0];
    const dg = g - c[1];
    const db = b - c[2];
    const d = dr * dr + dg * dg + db * db;
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  }
  return best >= 0 ? best : 0;
}

function hasTransparentPixel(data) {
  // 步进采样，快速判断是否为透明底图
  const total = data.length;
  const step = Math.max(4, Math.floor(total / 4 / 2048) * 4);
  for (let i = 3; i < total; i += step) {
    if (data[i] < ALPHA_THRESHOLD) return true;
  }
  return false;
}

/**
 * 将已加载的帧序列与改字模板合成为 GIF 字节数组（Uint8Array）
 */
export async function encodeTemplateFramesToGif({
  template,
  frameImgs,
  fgImg = null,
  alphaMaskCanvas = null,
  textureField = null,
  values = {},
  fps = 10,
  gifPlaybackSpeed = 1,
  maxEdge = 480,
  onProgress = null,
}) {
  if (!template || !Array.isArray(frameImgs) || !frameImgs.length) {
    throw new Error('动图帧尚未就绪');
  }

  const refW = (template.canvas && template.canvas.width) || 512;
  const refH = (template.canvas && template.canvas.height) || 512;
  const targetEdge = Math.min(Math.max(refW, refH), Math.max(120, maxEdge));
  const ratio = targetEdge / Math.max(1, Math.max(refW, refH));
  const outW = Math.max(64, Math.round(refW * ratio));
  const outH = Math.max(64, Math.round(refH * ratio));

  const safeFps = Math.max(1, Math.min(24, Number(fps) || 10));
  const safeSpeed = Math.max(0.25, Math.min(4, Number(gifPlaybackSpeed) || 1));
  const delayMs = Math.max(20, Math.round(1000 / (safeFps * safeSpeed)));

  const encoder = GIFEncoder();
  const total = frameImgs.length;
  let useTransparent = false;

  for (let i = 0; i < total; i++) {
    const rendered = renderTemplateToCanvas({
      template,
      bgImage: frameImgs[i],
      fgImage: fgImg,
      alphaMaskCanvas,
      textureField,
      values,
      colorOverride: '',
      fontScale: 1,
      strokeEnabled: null,
      watermark: false,
      frameIndex: i + 1,
      width: outW,
      height: outH,
    });
    const imgData = rendered.ctx.getImageData(0, 0, outW, outH);
    const data = imgData.data;

    if (i === 0) {
      useTransparent = hasTransparentPixel(data);
    }

    if (useTransparent) {
      // 保留第 255 槽作为透明色，避免不透明像素误变成透明
      const palette = quantize(data, 255, { format: 'rgba4444' });
      const transparentIndex = palette.length;
      palette.push([0, 0, 0]);
      const index = applyPalette(data, palette, 'rgba4444');
      const pixelCount = outW * outH;
      for (let p = 0, k = 0; p < pixelCount; p++, k += 4) {
        if (data[k + 3] < ALPHA_THRESHOLD) {
          index[p] = transparentIndex;
        } else if (index[p] === transparentIndex) {
          index[p] = nearestOpaqueIndex(
            data[k],
            data[k + 1],
            data[k + 2],
            palette,
            transparentIndex,
          );
        }
      }
      encoder.writeFrame(index, outW, outH, {
        palette,
        delay: delayMs,
        transparent: true,
        transparentIndex,
        dispose: 2,
        repeat: 0,
      });
    } else {
      const palette = quantize(data, 256, { format: 'rgb565' });
      const index = applyPalette(data, palette, 'rgb565');
      encoder.writeFrame(index, outW, outH, {
        palette,
        delay: delayMs,
        dispose: 1,
        repeat: 0,
      });
    }

    if (typeof onProgress === 'function') {
      onProgress(i + 1, total);
    }
    if (i < total - 1) {
      await yieldFrame();
    }
  }

  encoder.finish();
  return encoder.bytes();
}
