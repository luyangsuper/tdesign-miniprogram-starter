/**
 * 轻量纯 JS GIF87a / GIF89a 逐帧解码器（适配微信小程序 OffscreenCanvas）
 */

function readSubBlocks(u8, offset) {
  const chunks = [];
  let total = 0;
  let pos = offset;
  while (pos < u8.length) {
    const size = u8[pos++];
    if (!size) break;
    const end = Math.min(u8.length, pos + size);
    const slice = u8.subarray(pos, end);
    chunks.push(slice);
    total += slice.length;
    pos = end;
  }
  const out = new Uint8Array(total);
  let p = 0;
  for (let i = 0; i < chunks.length; i += 1) {
    out.set(chunks[i], p);
    p += chunks[i].length;
  }
  return { data: out, nextOffset: pos };
}

function lzwDecode(minCodeSize, data, pixelCount) {
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  let codeSize = minCodeSize + 1;
  let dictSize = eoiCode + 1;
  let codeMask = (1 << codeSize) - 1;

  const prefix = new Int32Array(4096);
  const suffix = new Uint8Array(4096);
  const stack = new Uint8Array(4096);

  const resetDict = () => {
    codeSize = minCodeSize + 1;
    dictSize = eoiCode + 1;
    codeMask = (1 << codeSize) - 1;
    for (let i = 0; i < clearCode; i += 1) {
      prefix[i] = -1;
      suffix[i] = i;
    }
  };
  resetDict();

  const out = new Uint8Array(pixelCount);
  let outPos = 0;
  let bitBuf = 0;
  let bitCount = 0;
  let bytePos = 0;
  let prevCode = -1;
  let firstChar = 0;

  while (outPos < pixelCount) {
    while (bitCount < codeSize && bytePos < data.length) {
      bitBuf |= data[bytePos++] << bitCount;
      bitCount += 8;
    }
    if (bitCount < codeSize) break;

    const code = bitBuf & codeMask;
    bitBuf >>>= codeSize;
    bitCount -= codeSize;

    if (code === clearCode) {
      resetDict();
      prevCode = -1;
      continue;
    }
    if (code === eoiCode) break;

    let inCode = code;
    let stackTop = 0;

    if (code >= dictSize) {
      if (prevCode < 0) break;
      stack[stackTop++] = firstChar;
      inCode = prevCode;
    }

    while (inCode >= clearCode && stackTop < 4096) {
      stack[stackTop++] = suffix[inCode];
      inCode = prefix[inCode];
    }
    firstChar = suffix[inCode];
    stack[stackTop++] = firstChar;

    for (let i = stackTop - 1; i >= 0 && outPos < pixelCount; i -= 1) {
      out[outPos++] = stack[i];
    }

    if (prevCode >= 0 && dictSize < 4096) {
      prefix[dictSize] = prevCode;
      suffix[dictSize] = firstChar;
      dictSize += 1;
      if (dictSize > codeMask && codeSize < 12) {
        codeSize += 1;
        codeMask = (1 << codeSize) - 1;
      }
    }
    prevCode = code;
  }

  return out;
}

function deinterlace(indices, w, h) {
  const out = new Uint8Array(w * h);
  const starts = [0, 4, 2, 1];
  const steps = [8, 8, 4, 2];
  let srcRow = 0;
  for (let pass = 0; pass < 4; pass += 1) {
    for (let y = starts[pass]; y < h; y += steps[pass]) {
      out.set(indices.subarray(srcRow * w, (srcRow + 1) * w), y * w);
      srcRow += 1;
    }
  }
  return out;
}

/**
 * 解码 GIF ArrayBuffer 为 OffscreenCanvas 帧序列；非多帧 GIF 返回 []
 */
export function decodeGifToFrames(arrayBuffer) {
  const u8 = new Uint8Array(arrayBuffer);
  if (u8.length < 13) return [];
  const sig = String.fromCharCode(u8[0], u8[1], u8[2]);
  if (sig !== 'GIF') return [];

  const width = u8[6] | (u8[7] << 8);
  const height = u8[8] | (u8[9] << 8);
  if (!width || !height) return [];

  const packed = u8[10];
  const hasGct = (packed & 0x80) !== 0;
  const gctSize = hasGct ? 1 << ((packed & 0x07) + 1) : 0;
  let pos = 13;
  const gct = hasGct ? u8.subarray(pos, pos + gctSize * 3) : null;
  pos += gctSize * 3;

  const compCanvas = wx.createOffscreenCanvas({ type: '2d', width, height });
  const compCtx = compCanvas.getContext('2d');
  const patchCanvas = wx.createOffscreenCanvas({ type: '2d', width: 1, height: 1 });
  const patchCtx = patchCanvas.getContext('2d');

  const frames = [];
  let gce = { delayMs: 100, transparentIndex: -1, disposal: 0 };

  while (pos < u8.length) {
    const block = u8[pos++];
    if (block === 0x3b) break;

    if (block === 0x21) {
      const label = u8[pos++];
      if (label === 0xf9) {
        const blockSize = u8[pos++];
        const gcePacked = u8[pos];
        const delay = u8[pos + 1] | (u8[pos + 2] << 8);
        const transIdx = u8[pos + 3];
        gce = {
          delayMs: Math.max(20, (delay > 0 ? delay : 10) * 10),
          transparentIndex: (gcePacked & 0x01) !== 0 ? transIdx : -1,
          disposal: (gcePacked >> 2) & 0x07,
        };
        pos += blockSize;
        while (pos < u8.length && u8[pos] !== 0) {
          pos += 1 + u8[pos];
        }
        pos += 1;
      } else {
        const skipped = readSubBlocks(u8, pos);
        pos = skipped.nextOffset;
      }
      continue;
    }

    if (block === 0x2c) {
      const left = u8[pos] | (u8[pos + 1] << 8);
      const top = u8[pos + 2] | (u8[pos + 3] << 8);
      const fw = u8[pos + 4] | (u8[pos + 5] << 8);
      const fh = u8[pos + 6] | (u8[pos + 7] << 8);
      const imgPacked = u8[pos + 8];
      pos += 9;

      const hasLct = (imgPacked & 0x80) !== 0;
      const interlaced = (imgPacked & 0x40) !== 0;
      const lctSize = hasLct ? 1 << ((imgPacked & 0x07) + 1) : 0;
      const palette = hasLct ? u8.subarray(pos, pos + lctSize * 3) : gct;
      pos += lctSize * 3;

      const minCodeSize = u8[pos++];
      const lzw = readSubBlocks(u8, pos);
      pos = lzw.nextOffset;

      if (!palette || !fw || !fh) {
        gce = { delayMs: 100, transparentIndex: -1, disposal: 0 };
        continue;
      }

      let indices = lzwDecode(minCodeSize, lzw.data, fw * fh);
      if (interlaced) indices = deinterlace(indices, fw, fh);

      let prevSnapshot = null;
      if (gce.disposal === 3) {
        prevSnapshot = compCtx.getImageData(0, 0, width, height);
      }

      patchCanvas.width = fw;
      patchCanvas.height = fh;
      const imgData = patchCtx.createImageData(fw, fh);
      const rgba = imgData.data;
      for (let i = 0; i < fw * fh; i += 1) {
        const idx = indices[i];
        const o = i * 4;
        if (idx === gce.transparentIndex) {
          rgba[o + 3] = 0;
        } else {
          const p = idx * 3;
          rgba[o] = palette[p] || 0;
          rgba[o + 1] = palette[p + 1] || 0;
          rgba[o + 2] = palette[p + 2] || 0;
          rgba[o + 3] = 255;
        }
      }
      patchCtx.putImageData(imgData, 0, 0);
      compCtx.drawImage(patchCanvas, left, top);

      const frameCanvas = wx.createOffscreenCanvas({ type: '2d', width, height });
      frameCanvas.getContext('2d').drawImage(compCanvas, 0, 0);
      frames.push({
        source: frameCanvas,
        width,
        height,
        delayMs: gce.delayMs,
      });

      if (gce.disposal === 2) {
        compCtx.clearRect(left, top, fw, fh);
      } else if (gce.disposal === 3 && prevSnapshot) {
        compCtx.putImageData(prevSnapshot, 0, 0);
      }
      gce = { delayMs: 100, transparentIndex: -1, disposal: 0 };
    }
  }

  return frames.length > 1 ? frames : [];
}
