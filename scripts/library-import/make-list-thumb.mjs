/**
 * 列表专用小图：最长边约 280 的动/静 WebP，写入 files.listThumb。
 * 依赖 sharp（项目根已有）。
 */

import sharp from 'sharp';

export const LIST_THUMB_EDGE = 280;

/**
 * @param {Buffer} input
 * @param {{ edge?: number, animated?: boolean }} [opts]
 * @returns {Promise<Buffer>}
 */
export async function makeListThumbWebp(input, opts = {}) {
  const edge = Math.max(
    64,
    Math.min(512, Math.floor(Number(opts.edge) || LIST_THUMB_EDGE)),
  );
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input || []);
  if (!buf.length) throw new Error('empty image buffer');

  let pipeline = sharp(buf, {
    animated: opts.animated !== false,
    limitInputPixels: false,
  });
  const meta = await pipeline.metadata();
  const pages = Number(meta.pages) || 1;
  const isAnim = pages > 1;

  pipeline = sharp(buf, {
    animated: isAnim,
    limitInputPixels: false,
  }).resize({
    width: edge,
    height: edge,
    fit: 'inside',
    withoutEnlargement: true,
  });

  // 列表只要缩边，画质尽量贴近原图（不做低质压缩）
  if (isAnim) {
    return pipeline.webp({ quality: 95, effort: 4 }).toBuffer();
  }
  return pipeline.webp({ quality: 95, effort: 4, nearLossless: true }).toBuffer();
}
