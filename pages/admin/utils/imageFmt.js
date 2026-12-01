/**
 * 图片扩展名 / 文件头识别（手机端 chooseMedia 常无扩展名或误报 jpg）
 */

export function fileFmtFromName(path) {
  const m = String(path || '')
    .toLowerCase()
    .match(/\.([a-z0-9]+)(?:\?|$)/);
  let ext = (m && m[1]) || '';
  if (ext === 'jpeg') ext = 'jpg';
  if (['gif', 'png', 'jpg', 'webp', 'mp4', 'mov', 'webm'].includes(ext)) {
    return ext;
  }
  return '';
}

/**
 * @param {string} path 本地临时路径
 * @returns {Promise<string>} gif|png|jpg|webp|''
 */
export function sniffImageFmt(path) {
  return new Promise((resolve) => {
    try {
      const fs = wx.getFileSystemManager();
      fs.readFile({
        filePath: path,
        position: 0,
        length: 16,
        success: (res) => {
          try {
            const buf = res.data;
            const u8 =
              buf instanceof ArrayBuffer
                ? new Uint8Array(buf)
                : buf && buf.buffer
                  ? new Uint8Array(
                      buf.buffer,
                      buf.byteOffset || 0,
                      Math.min(16, buf.byteLength || 0),
                    )
                  : null;
            if (!u8 || u8.length < 3) {
              resolve('');
              return;
            }
            if (u8[0] === 0x47 && u8[1] === 0x49 && u8[2] === 0x46) {
              resolve('gif');
              return;
            }
            if (
              u8[0] === 0x89 &&
              u8[1] === 0x50 &&
              u8[2] === 0x4e &&
              u8[3] === 0x47
            ) {
              resolve('png');
              return;
            }
            if (u8[0] === 0xff && u8[1] === 0xd8 && u8[2] === 0xff) {
              resolve('jpg');
              return;
            }
            if (
              u8.length >= 12 &&
              u8[0] === 0x52 &&
              u8[1] === 0x49 &&
              u8[2] === 0x46 &&
              u8[3] === 0x46 &&
              u8[8] === 0x57 &&
              u8[9] === 0x45 &&
              u8[10] === 0x42 &&
              u8[11] === 0x50
            ) {
              resolve('webp');
              return;
            }
            resolve('');
          } catch (e) {
            resolve('');
          }
        },
        fail: () => resolve(''),
      });
    } catch (e) {
      resolve('');
    }
  });
}

/**
 * 优先文件头，再文件名；视频跳过嗅探。
 * @param {string} localPath
 * @param {{ name?: string, isVideo?: boolean, fallback?: string }} [opts]
 */
export async function resolveLocalImageExt(localPath, opts = {}) {
  const fallback = String(opts.fallback || 'png').replace(/^\./, '') || 'png';
  if (opts.isVideo) {
    return (
      fileFmtFromName(opts.name || '') ||
      fileFmtFromName(localPath) ||
      'mp4'
    );
  }
  const sniffed = await sniffImageFmt(localPath);
  if (sniffed) return sniffed;
  return (
    fileFmtFromName(opts.name || '') ||
    fileFmtFromName(localPath) ||
    fallback
  );
}
