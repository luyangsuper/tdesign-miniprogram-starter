/**
 * 微信小程序端纯 JS 可改字模板离线渲染引擎（Offscreen Canvas 2D，零依赖）。
 * 与 PC 端 videoToEmoji/lib/text-template-render.ts 算法对齐：
 * - 支持 5 种贴合模式：rect / rotate / quad / curve8（20x12 Coons 曲面）/ arc（抛物线弧形排字）
 * - 支持纯 2D 高通纹理融合（textureBlend）、SAM 2 抗锯齿掩码裁剪（useMaskClip）、前景遮罩层
 * - 支持描边、阴影、自动字号（autoFit）、中文换行、水平/垂直光学居中
 */

function clamp(n, min, max) {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

function hexToRgba(hex, alpha) {
  const clean = String(hex || '').trim().replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) {
    return `rgba(0, 0, 0, ${clamp(alpha, 0, 1)})`;
  }
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${clamp(alpha, 0, 1)})`;
}

function edgeLength(ax, ay, bx, by) {
  return Math.hypot(bx - ax, by - ay);
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function defaultEdgeMidpoints(quad) {
  return [
    { x: (quad[0].x + quad[1].x) * 0.5, y: (quad[0].y + quad[1].y) * 0.5 },
    { x: (quad[1].x + quad[2].x) * 0.5, y: (quad[1].y + quad[2].y) * 0.5 },
    { x: (quad[2].x + quad[3].x) * 0.5, y: (quad[2].y + quad[3].y) * 0.5 },
    { x: (quad[3].x + quad[0].x) * 0.5, y: (quad[3].y + quad[0].y) * 0.5 },
  ];
}

function edgeBezierControl(a, mid, b) {
  return {
    x: 2 * mid.x - (a.x + b.x) * 0.5,
    y: 2 * mid.y - (a.y + b.y) * 0.5,
  };
}

function evalQuadBezier(a, c, b, t) {
  const mt = 1 - t;
  return {
    x: mt * mt * a.x + 2 * mt * t * c.x + t * t * b.x,
    y: mt * mt * a.y + 2 * mt * t * c.y + t * t * b.y,
  };
}

function evalCoonsPatch(quad, midpoints, u, v) {
  const p0 = quad[0];
  const p1 = quad[1];
  const p2 = quad[2];
  const p3 = quad[3];

  const cTop = edgeBezierControl(p0, midpoints[0], p1);
  const cRight = edgeBezierControl(p1, midpoints[1], p2);
  const cBot = edgeBezierControl(p3, midpoints[2], p2);
  const cLeft = edgeBezierControl(p0, midpoints[3], p3);

  const top = evalQuadBezier(p0, cTop, p1, u);
  const bot = evalQuadBezier(p3, cBot, p2, u);
  const left = evalQuadBezier(p0, cLeft, p3, v);
  const right = evalQuadBezier(p1, cRight, p2, v);

  const bilX =
    (1 - u) * (1 - v) * p0.x +
    u * (1 - v) * p1.x +
    u * v * p2.x +
    (1 - u) * v * p3.x;
  const bilY =
    (1 - u) * (1 - v) * p0.y +
    u * (1 - v) * p1.y +
    u * v * p2.y +
    (1 - u) * v * p3.y;

  return {
    x: (1 - v) * top.x + v * bot.x + (1 - u) * left.x + u * right.x - bilX,
    y: (1 - v) * top.y + v * bot.y + (1 - u) * left.y + u * right.y - bilY,
  };
}

/** 求解 8x8 线性方程组（高斯列主元消元），返回逆单应性矩阵（dst -> src） */
function solveHomography(srcPts, dstPts) {
  const A = [];
  const b = [];
  for (let i = 0; i < 4; i++) {
    const sx = srcPts[i][0];
    const sy = srcPts[i][1];
    const dx = dstPts[i][0];
    const dy = dstPts[i][1];
    A.push([dx, dy, 1, 0, 0, 0, -sx * dx, -sx * dy]);
    b.push(sx);
    A.push([0, 0, 0, dx, dy, 1, -sy * dx, -sy * dy]);
    b.push(sy);
  }

  const n = 8;
  for (let col = 0; col < n; col++) {
    let pivot = col;
    let maxVal = Math.abs(A[col][col]);
    for (let row = col + 1; row < n; row++) {
      const v = Math.abs(A[row][col]);
      if (v > maxVal) {
        maxVal = v;
        pivot = row;
      }
    }
    if (maxVal < 1e-10) return null;
    if (pivot !== col) {
      const tmpRow = A[col];
      A[col] = A[pivot];
      A[pivot] = tmpRow;
      const tmpB = b[col];
      b[col] = b[pivot];
      b[pivot] = tmpB;
    }
    const diag = A[col][col];
    for (let j = col; j < n; j++) A[col][j] /= diag;
    b[col] /= diag;
    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = A[row][col];
      if (Math.abs(factor) < 1e-12) continue;
      for (let j = col; j < n; j++) A[row][j] -= factor * A[col][j];
      b[row] -= factor * b[col];
    }
  }
  return [b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7], 1];
}

function createOffscreen(w, h) {
  return wx.createOffscreenCanvas({
    type: '2d',
    width: Math.max(2, Math.round(w)),
    height: Math.max(2, Math.round(h)),
  });
}

function buildFontStack(fontId) {
  if (fontId === 'smiley-sans') {
    return '"SmileySans", "PingFang SC", "Helvetica Neue", sans-serif';
  }
  return '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
}

function wrapParagraph(ctx, paragraph, maxWidth) {
  if (!paragraph) return [''];
  const lines = [];
  let current = '';
  const tokens = paragraph.match(/[A-Za-z0-9'’_-]+|\s+|./gu) || Array.from(paragraph);

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const candidate = current + token;
    if (current && ctx.measureText(candidate).width > maxWidth) {
      const trimmed = current.trimEnd();
      if (trimmed) lines.push(trimmed);
      const nextStart = token.trimStart();
      if (nextStart && ctx.measureText(nextStart).width > maxWidth) {
        let part = '';
        const chars = Array.from(nextStart);
        for (let ci = 0; ci < chars.length; ci++) {
          const ch = chars[ci];
          if (part && ctx.measureText(part + ch).width > maxWidth) {
            lines.push(part);
            part = ch;
          } else {
            part += ch;
          }
        }
        current = part;
      } else {
        current = nextStart;
      }
    } else {
      current = candidate;
    }
  }
  if (current || lines.length === 0) lines.push(current.trimEnd());
  return lines;
}

function balanceLineSplit(ctx, text, targetLines) {
  const chars = Array.from(String(text || ''));
  if (chars.length <= targetLines || targetLines <= 1) return [String(text || '')];
  const totalW = ctx.measureText(text).width;
  if (totalW <= 0) return [String(text || '')];
  const targetW = totalW / targetLines;
  const lines = [];
  let current = '';
  let rem = targetLines;

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const leftCount = chars.length - i;
    if (current && rem > 1 && leftCount >= rem - 1) {
      const cw = ctx.measureText(current).width;
      const nw = ctx.measureText(current + ch).width;
      if (cw >= targetW * 0.65 && Math.abs(cw - targetW) <= Math.abs(nw - targetW)) {
        lines.push(current.trimEnd());
        current = ch.trimStart();
        rem -= 1;
        continue;
      }
    }
    current += ch;
  }
  if (current) lines.push(current.trimEnd());
  return lines.length ? lines : [String(text || '')];
}

function layoutSlotText(ctx, text, innerW, innerH, slot, scale, fontScale) {
  const style = slot.style || {};
  const lineHeightRatio = Number(style.lineHeight) || 1.18;
  const strokePad = (Number(style.strokeWidth) || 0) * scale * 2;
  const effW = Math.max(6, innerW - strokePad);
  const effH = Math.max(6, innerH - strokePad);
  const maxFontPx = Math.max(8, (Number(style.maxFontSize) || 42) * scale * fontScale);
  const autoMinPx = Math.max(6, Math.min(effH * 0.5, 8 * scale));
  const minFontPx = style.autoFit === false
    ? Math.max(6, Math.min(maxFontPx, (Number(style.minFontSize) || 12) * scale))
    : autoMinPx;
  const fontStack = buildFontStack(style.fontId);
  const rawText = String(text || '').replace(/\r\n/g, '\n');
  const paragraphs = rawText.split('\n');
  const hasExplicitNewline = paragraphs.length > 1;

  const measureExplicitLines = (fontSize, lines) => {
    const fontCss = `600 ${fontSize}px ${fontStack}`;
    ctx.font = fontCss;
    // Always measure with left alignment for consistent width metrics across runtimes
    ctx.textAlign = 'left';
    const lineHeightPx = fontSize * lineHeightRatio;
    let maxW = 0;
    const lineMetrics = lines.map((line) => {
      const w = ctx.measureText(line || ' ').width;
      if (w > maxW) maxW = w;
      return { line, width: w };
    });
    const totalInkH =
      lines.length <= 1 ? fontSize : (lines.length - 1) * lineHeightPx + fontSize;
    return {
      fontSize,
      fontCss,
      lines,
      lineMetrics,
      lineHeightPx,
      totalInkH,
      fits: maxW <= effW + 0.5 && totalInkH <= effH + 0.5,
    };
  };

  const measureWithSize = (fontSize, allowWrap) => {
    const fontCss = `600 ${fontSize}px ${fontStack}`;
    ctx.font = fontCss;
    ctx.textAlign = 'left';
    const lines = [];
    for (let i = 0; i < paragraphs.length; i++) {
      if (allowWrap) {
        const wrapped = wrapParagraph(ctx, paragraphs[i], effW);
        if (wrapped.length > 1 && paragraphs[i].trim()) {
          const balanced = balanceLineSplit(ctx, paragraphs[i], wrapped.length);
          for (let bi = 0; bi < balanced.length; bi++) lines.push(balanced[bi]);
        } else {
          for (let wi = 0; wi < wrapped.length; wi++) lines.push(wrapped[wi]);
        }
      } else {
        lines.push(paragraphs[i]);
      }
    }
    return measureExplicitLines(fontSize, lines);
  };

  if (style.autoFit === false) {
    return measureWithSize(maxFontPx, style.wrap !== false);
  }

  const tryBinary = (allowWrap) => {
    let lo = minFontPx;
    let hi = Math.max(maxFontPx, Math.min(effH * 0.92, effW * 0.92));
    let best = measureWithSize(lo, allowWrap);
    for (let iter = 0; iter < 14; iter++) {
      const mid = (lo + hi) * 0.5;
      const res = measureWithSize(mid, allowWrap);
      if (res.fits) {
        best = res;
        lo = mid;
      } else {
        hi = mid;
      }
    }
    return best;
  };

  if (style.wrap === false) return tryBinary(false);

  const single = tryBinary(false);
  // 宽横幅（如路牌）且无手动换行时，若单行仍清晰可读则优先保持一行不折断
  if (!hasExplicitNewline && single.fits && effW > effH * 1.8) {
    const minReadable = Math.max(minFontPx, effH * 0.34);
    if (single.fontSize >= minReadable) return single;
  }

  const wrapped = tryBinary(true);
  // 若自动换行产生孤字且单行相差不大，优先用更干净的单行
  if (!hasExplicitNewline && wrapped.lines.length > 1) {
    const lastLen = Array.from(wrapped.lines[wrapped.lines.length - 1] || '').length;
    if (lastLen <= 1 && single.fits && single.fontSize >= wrapped.fontSize * 0.55) {
      return single;
    }
  }
  return wrapped.fontSize >= single.fontSize * 1.08 ? wrapped : single;
}

function applyShadow(ctx, style, scale) {
  if (style.shadowEnabled) {
    ctx.shadowColor = hexToRgba(style.shadowColor || '#000000', style.shadowOpacity ?? 0.45);
    ctx.shadowBlur = (Number(style.shadowBlur) || 0) * scale;
    ctx.shadowOffsetX = (Number(style.shadowOffsetX) || 0) * scale;
    ctx.shadowOffsetY = (Number(style.shadowOffsetY) || 0) * scale;
  } else {
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
  }
}

function clearShadow(ctx) {
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;
}

function renderSlotTextOffscreen(slot, text, width, height, scale, override) {
  const style = { ...(slot.style || {}), ...(override.style || {}) };
  const canvas = createOffscreen(width, height);
  const ctx = canvas.getContext('2d');
  const padX = canvas.width * clamp(Number(style.padding ?? 0.06), 0, 0.25);
  const padY = canvas.height * clamp(Number(style.padding ?? 0.06), 0, 0.25);
  const innerW = Math.max(4, canvas.width - padX * 2);
  const innerH = Math.max(4, canvas.height - padY * 2);

  const layout = layoutSlotText(ctx, text, innerW, innerH, { ...slot, style }, scale, override.fontScale || 1);
  ctx.font = layout.fontCss;
  // Use middle baseline + explicit center/left/right anchor (avoids WeChat OffscreenCanvas
  // actualBoundingBoxLeft/Right drift when switching textAlign between measure and draw)
  ctx.textBaseline = 'middle';
  ctx.textAlign = style.align || 'center';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;

  const lineCount = layout.lineMetrics.length;
  let firstCenterY = canvas.height * 0.5 - ((lineCount - 1) * layout.lineHeightPx) * 0.5;
  if (style.verticalAlign === 'top') {
    firstCenterY = padY + layout.fontSize * 0.5;
  } else if (style.verticalAlign === 'bottom') {
    firstCenterY = padY + innerH - (lineCount - 1) * layout.lineHeightPx - layout.fontSize * 0.5;
  }

  let anchorX = canvas.width * 0.5;
  if (style.align === 'left') anchorX = padX;
  else if (style.align === 'right') anchorX = canvas.width - padX;

  const strokeWidth = (Number(style.strokeWidth) || 0) * scale;
  for (let i = 0; i < lineCount; i++) {
    const lm = layout.lineMetrics[i];
    const centerY = firstCenterY + i * layout.lineHeightPx;

    applyShadow(ctx, style, scale);
    if (strokeWidth > 0) {
      ctx.strokeStyle = style.strokeColor || '#ffffff';
      ctx.lineWidth = strokeWidth * 2;
      ctx.strokeText(lm.line, anchorX, centerY);
    }
    ctx.fillStyle = style.color || '#2b2b2b';
    ctx.fillText(lm.line, anchorX, centerY);
  }
  clearShadow(ctx);
  return canvas;
}

function renderArcSlotTextOffscreen(slot, text, width, height, scale, arcBend, override) {
  const style = { ...(slot.style || {}), ...(override.style || {}) };
  const canvas = createOffscreen(width, height);
  const ctx = canvas.getContext('2d');
  const padX = canvas.width * clamp(Number(style.padding ?? 0.06), 0, 0.25);
  const padY = canvas.height * clamp(Number(style.padding ?? 0.06), 0, 0.25);
  const innerW = Math.max(4, canvas.width - padX * 2);
  const innerH = Math.max(4, canvas.height - padY * 2);
  const bend = clamp(arcBend, -1, 1);
  const maxSagPx = innerH * 0.36 * Math.abs(bend);
  const effH = Math.max(8, innerH - maxSagPx * 0.65);

  const layout = layoutSlotText(ctx, text, innerW, effH, { ...slot, style }, scale, override.fontScale || 1);
  ctx.font = layout.fontCss;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;

  const strokeWidth = (Number(style.strokeWidth) || 0) * scale;
  const halfSpan = innerW * 0.5;
  const centerX = canvas.width * 0.5;
  const sag = -bend * Math.min(innerH * 0.42, innerW * 0.24);
  const blockH = layout.lineMetrics.length * layout.lineHeightPx;
  const firstCenterY =
    style.verticalAlign === 'top'
      ? padY + maxSagPx * 0.45 + layout.lineHeightPx * 0.5
      : style.verticalAlign === 'bottom'
        ? padY + innerH - maxSagPx * 0.45 - blockH + layout.lineHeightPx * 0.5
        : canvas.height * 0.5 - blockH * 0.5 + layout.lineHeightPx * 0.5 - sag * 0.35;

  const drawPass = (pass) => {
    for (let li = 0; li < layout.lineMetrics.length; li++) {
      const lm = layout.lineMetrics[li];
      const chars = Array.from(lm.line);
      if (!chars.length) continue;
      const widths = chars.map((ch) => Math.max(0.5, ctx.measureText(ch).width));
      const totalW = widths.reduce((sum, w) => sum + w, 0);
      const baseCenterY = firstCenterY + li * layout.lineHeightPx;
      let cursorX = centerX - totalW * 0.5;
      if (style.align === 'left') cursorX = padX;
      else if (style.align === 'right') cursorX = canvas.width - padX - totalW;

      for (let ci = 0; ci < chars.length; ci++) {
        const ch = chars[ci];
        const cw = widths[ci];
        const gx = cursorX + cw * 0.5;
        cursorX += cw;
        const u = halfSpan > 1 ? clamp((gx - centerX) / halfSpan, -1.15, 1.15) : 0;
        const gy = baseCenterY + sag * (1 - u * u);
        const angle = Math.atan(halfSpan > 1 ? (sag * (-2 * u)) / halfSpan : 0);

        ctx.save();
        ctx.translate(gx, gy);
        ctx.rotate(angle);
        if (pass === 'stroke') {
          ctx.strokeStyle = style.strokeColor || '#ffffff';
          ctx.lineWidth = strokeWidth * 2;
          ctx.strokeText(ch, 0, 0);
        } else {
          ctx.fillStyle = style.color || '#2b2b2b';
          ctx.fillText(ch, 0, 0);
        }
        ctx.restore();
      }
    }
  };

  applyShadow(ctx, style, scale);
  if (strokeWidth > 0) drawPass('stroke');
  drawPass('fill');
  clearShadow(ctx);
  return canvas;
}

function warpCanvasToQuad(source, dstQuadPx, targetW, targetH) {
  const sw = source.width;
  const sh = source.height;
  if (sw < 2 || sh < 2) return null;

  const minX = Math.max(0, Math.floor(Math.min(...dstQuadPx.map((p) => p[0])) - 1));
  const minY = Math.max(0, Math.floor(Math.min(...dstQuadPx.map((p) => p[1])) - 1));
  const maxX = Math.min(targetW, Math.ceil(Math.max(...dstQuadPx.map((p) => p[0])) + 1));
  const maxY = Math.min(targetH, Math.ceil(Math.max(...dstQuadPx.map((p) => p[1])) + 1));
  const outW = maxX - minX;
  const outH = maxY - minY;
  if (outW < 2 || outH < 2) return null;

  const h = solveHomography(
    [
      [0, 0],
      [sw, 0],
      [sw, sh],
      [0, sh],
    ],
    dstQuadPx,
  );
  if (!h) return null;

  const sCtx = source.getContext('2d');
  const srcData = sCtx.getImageData(0, 0, sw, sh).data;
  const outCanvas = createOffscreen(outW, outH);
  const oCtx = outCanvas.getContext('2d');
  const dstImg = oCtx.createImageData(outW, outH);
  const dstData = dstImg.data;

  const [h0, h1, h2, h3, h4, h5, h6, h7, h8] = h;

  for (let y = 0; y < outH; y++) {
    const dy = minY + y + 0.5;
    const rowOffset = y * outW * 4;
    const h1y = h1 * dy + h2;
    const h4y = h4 * dy + h5;
    const h7y = h7 * dy + h8;

    for (let x = 0; x < outW; x++) {
      const dx = minX + x + 0.5;
      const denom = h6 * dx + h7y;
      if (Math.abs(denom) < 1e-6) continue;
      const sx = (h0 * dx + h1y) / denom - 0.5;
      const sy = (h3 * dx + h4y) / denom - 0.5;
      if (sx < -1 || sy < -1 || sx > sw || sy > sh) continue;

      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const fx = sx - x0;
      const fy = sy - y0;

      let pr = 0;
      let pg = 0;
      let pb = 0;
      let pa = 0;
      const sample = (px, py, w) => {
        if (px < 0 || py < 0 || px >= sw || py >= sh) return;
        const idx = (py * sw + px) * 4;
        const a = srcData[idx + 3] / 255;
        if (a === 0) return;
        const wa = w * a;
        pr += srcData[idx] * wa;
        pg += srcData[idx + 1] * wa;
        pb += srcData[idx + 2] * wa;
        pa += wa;
      };
      sample(x0, y0, (1 - fx) * (1 - fy));
      sample(x0 + 1, y0, fx * (1 - fy));
      sample(x0, y0 + 1, (1 - fx) * fy);
      sample(x0 + 1, y0 + 1, fx * fy);

      if (pa <= 0.002) continue;
      const outIdx = rowOffset + x * 4;
      dstData[outIdx] = Math.round(Math.min(255, pr / pa));
      dstData[outIdx + 1] = Math.round(Math.min(255, pg / pa));
      dstData[outIdx + 2] = Math.round(Math.min(255, pb / pa));
      dstData[outIdx + 3] = Math.round(Math.min(255, pa * 255));
    }
  }
  oCtx.putImageData(dstImg, 0, 0);
  return { canvas: outCanvas, offsetX: minX, offsetY: minY };
}

function drawTexturedTriangle(ctx, source, sx0, sy0, sx1, sy1, sx2, sy2, dx0, dy0, dx1, dy1, dx2, dy2) {
  const denom = sx0 * (sy1 - sy2) - sy0 * (sx1 - sx2) + (sx1 * sy2 - sx2 * sy1);
  if (Math.abs(denom) < 1e-6) return;
  const a = (dx0 * (sy1 - sy2) - sy0 * (dx1 - dx2) + (dx1 * sy2 - dx2 * sy1)) / denom;
  const b = (dy0 * (sy1 - sy2) - sy0 * (dy1 - dy2) + (dy1 * sy2 - dy2 * sy1)) / denom;
  const c = (sx0 * (dx1 - dx2) - dx0 * (sx1 - sx2) + (sx1 * dx2 - sx2 * dx1)) / denom;
  const d = (sx0 * (dy1 - dy2) - dy0 * (sx1 - sx2) + (sx1 * dy2 - sx2 * dy1)) / denom;
  const e =
    (sx0 * (sy1 * dx2 - sy2 * dx1) - sy0 * (sx1 * dx2 - sx2 * dx1) + dx0 * (sx1 * sy2 - sx2 * sy1)) /
    denom;
  const f =
    (sx0 * (sy1 * dy2 - sy2 * dy1) - sy0 * (sx1 * dy2 - sx2 * dy1) + dy0 * (sx1 * sy2 - sx2 * sy1)) /
    denom;

  const cx = (dx0 + dx1 + dx2) / 3;
  const cy = (dy0 + dy1 + dy2) / 3;
  const grow = (px, py) => {
    const vx = px - cx;
    const vy = py - cy;
    const len = Math.hypot(vx, vy);
    if (len < 1e-3) return [px, py];
    const k = 0.65 / len;
    return [px + vx * k, py + vy * k];
  };
  const [g0x, g0y] = grow(dx0, dy0);
  const [g1x, g1y] = grow(dx1, dy1);
  const [g2x, g2y] = grow(dx2, dy2);

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(g0x, g0y);
  ctx.lineTo(g1x, g1y);
  ctx.lineTo(g2x, g2y);
  ctx.closePath();
  ctx.clip();
  ctx.transform(a, b, c, d, e, f);
  ctx.drawImage(source, 0, 0);
  ctx.restore();
}

function warpCanvasToCoonsPatch(source, quad, midpoints, targetW, targetH) {
  const sw = source.width;
  const sh = source.height;
  if (sw < 2 || sh < 2) return null;
  const cols = 18;
  const rows = 10;
  const grid = [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (let r = 0; r <= rows; r++) {
    const v = r / rows;
    const rowPts = [];
    for (let c = 0; c <= cols; c++) {
      const p = evalCoonsPatch(quad, midpoints, c / cols, v);
      const px = p.x * targetW;
      const py = p.y * targetH;
      if (px < minX) minX = px;
      if (py < minY) minY = py;
      if (px > maxX) maxX = px;
      if (py > maxY) maxY = py;
      rowPts.push([px, py]);
    }
    grid.push(rowPts);
  }

  const ox = Math.max(0, Math.floor(minX - 2));
  const oy = Math.max(0, Math.floor(minY - 2));
  const ex = Math.min(targetW, Math.ceil(maxX + 2));
  const ey = Math.min(targetH, Math.ceil(maxY + 2));
  const outW = ex - ox;
  const outH = ey - oy;
  if (outW < 2 || outH < 2) return null;

  const outCanvas = createOffscreen(outW, outH);
  const oCtx = outCanvas.getContext('2d');
  for (let r = 0; r < rows; r++) {
    const sy0 = (r / rows) * sh;
    const sy1 = ((r + 1) / rows) * sh;
    const rowA = grid[r];
    const rowB = grid[r + 1];
    for (let c = 0; c < cols; c++) {
      const sx0 = (c / cols) * sw;
      const sx1 = ((c + 1) / cols) * sw;
      const d00 = rowA[c];
      const d10 = rowA[c + 1];
      const d01 = rowB[c];
      const d11 = rowB[c + 1];
      drawTexturedTriangle(oCtx, source, sx0, sy0, sx1, sy0, sx1, sy1, d00[0] - ox, d00[1] - oy, d10[0] - ox, d10[1] - oy, d11[0] - ox, d11[1] - oy);
      drawTexturedTriangle(oCtx, source, sx0, sy0, sx1, sy1, sx0, sy1, d00[0] - ox, d00[1] - oy, d11[0] - ox, d11[1] - oy, d01[0] - ox, d01[1] - oy);
    }
  }
  return { canvas: outCanvas, offsetX: ox, offsetY: oy };
}

export function buildAlphaMaskCanvas(maskImg, w, h) {
  const raw = createOffscreen(w, h);
  const rCtx = raw.getContext('2d');
  rCtx.drawImage(maskImg, 0, 0, w, h);
  const img = rCtx.getImageData(0, 0, w, h);
  const d = img.data;
  let hasAlpha = false;
  const step = Math.max(4, Math.floor(d.length / 4 / 256) * 4);
  for (let i = 3; i < d.length; i += step) {
    if (d[i] < 250) {
      hasAlpha = true;
      break;
    }
  }
  for (let i = 0; i < d.length; i += 4) {
    const a = hasAlpha ? d[i + 3] / 255 : (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
    d[i] = 255;
    d[i + 1] = 255;
    d[i + 2] = 255;
    d[i + 3] = Math.round(smoothstep(0.32, 0.68, a) * 255);
  }
  rCtx.putImageData(img, 0, 0);
  return raw;
}

export function buildTextureField(bgImg, origW, origH) {
  const maxEdge = 480;
  const s = Math.max(origW, origH) > maxEdge ? maxEdge / Math.max(origW, origH) : 1;
  const w = Math.max(4, Math.round(origW * s));
  const h = Math.max(4, Math.round(origH * s));
  const c = createOffscreen(w, h);
  const ctx = c.getContext('2d');
  ctx.drawImage(bgImg, 0, 0, w, h);
  const raw = ctx.getImageData(0, 0, w, h).data;
  const n = w * h;
  const lum = new Float32Array(n);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const k = i * 4;
    const v = 0.299 * raw[k] + 0.587 * raw[k + 1] + 0.114 * raw[k + 2];
    lum[i] = v;
    sum += v;
  }
  const mean = Math.max(24, sum / n);
  const r = 4;
  const tmp = new Float32Array(n);
  const local = new Float32Array(n);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let acc = 0;
      let cnt = 0;
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w - 1, x + r);
      for (let xx = x0; xx <= x1; xx++) {
        acc += lum[row + xx];
        cnt++;
      }
      tmp[row + x] = acc / cnt;
    }
  }
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      let acc = 0;
      let cnt = 0;
      const y0 = Math.max(0, y - r);
      const y1 = Math.min(h - 1, y + r);
      for (let yy = y0; yy <= y1; yy++) {
        acc += tmp[yy * w + x];
        cnt++;
      }
      local[y * w + x] = acc / cnt;
    }
  }
  const detail = new Float32Array(n);
  const macro = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const lm = Math.max(24, local[i]);
    detail[i] = clamp(lum[i] / lm, 0.58, 1.42);
    macro[i] = clamp(lm / mean, 0.76, 1.16);
  }
  return { w, h, detail, macro };
}

function applyTextureBlend(target, offsetX, offsetY, outW, outH, field, strength) {
  if (!field || strength <= 0.005) return;
  const ctx = target.getContext('2d');
  const tw = target.width;
  const th = target.height;
  const img = ctx.getImageData(0, 0, tw, th);
  const d = img.data;
  const sx = field.w / Math.max(1, outW);
  const sy = field.h / Math.max(1, outH);
  const maxX = field.w - 1;
  const maxY = field.h - 1;
  const k = clamp(strength, 0, 1);

  for (let y = 0; y < th; y++) {
    const fy = clamp(Math.round((offsetY + y) * sy), 0, maxY);
    const fRow = fy * field.w;
    const dRow = y * tw * 4;
    for (let x = 0; x < tw; x++) {
      const i = dRow + x * 4;
      if (d[i + 3] === 0) continue;
      const fx = clamp(Math.round((offsetX + x) * sx), 0, maxX);
      const fi = fRow + fx;
      const det = 1 + (field.detail[fi] - 1) * 1.45;
      const mac = 1 + (field.macro[fi] - 1) * 0.55;
      const mult = clamp(det * mac, 0.55, 1.45);
      const lift = Math.max(0, det - 1) * 95;
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      d[i] = Math.round(r + (clamp(r * mult + lift * (1 - r / 255), 0, 255) - r) * k);
      d[i + 1] = Math.round(g + (clamp(g * mult + lift * (1 - g / 255), 0, 255) - g) * k);
      d[i + 2] = Math.round(b + (clamp(b * mult + lift * (1 - b / 255), 0, 255) - b) * k);
    }
  }
  ctx.putImageData(img, 0, 0);
}

export function loadOffscreenImage(canvas, src) {
  return new Promise((resolve, reject) => {
    const img = canvas.createImage();
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err || new Error('图片加载失败'));
    img.src = src;
  });
}

/**
 * 离屏渲染并返回 PNG Data URL（可直接绑定给原生 <image src="..." />）
 */
function drawPreviewWatermark(ctx, outW, outH, text) {
  const label = String(text || '趣图铺子 · 预览').trim();
  if (!label) return;
  const fontSize = Math.max(13, Math.round(Math.min(outW, outH) * 0.052));
  const stepX = Math.max(fontSize * 6.4, outW * 0.42);
  const stepY = Math.max(fontSize * 3.8, outH * 0.25);
  const diag = Math.hypot(outW, outH);

  ctx.save();
  ctx.translate(outW * 0.5, outH * 0.5);
  ctx.rotate((-24 * Math.PI) / 180);
  ctx.font = `600 ${fontSize}px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
  ctx.lineWidth = Math.max(1.5, fontSize * 0.09);
  ctx.fillStyle = 'rgba(30, 41, 59, 0.16)';

  const rows = Math.ceil(diag / stepY) + 2;
  const cols = Math.ceil(diag / stepX) + 2;
  for (let r = -rows; r <= rows; r++) {
    const y = r * stepY;
    const shiftX = r % 2 === 0 ? 0 : stepX * 0.5;
    for (let c = -cols; c <= cols; c++) {
      const x = c * stepX + shiftX;
      ctx.strokeText(label, x, y);
      ctx.fillText(label, x, y);
    }
  }
  ctx.restore();
}

function lerpPoint(a, b, t) {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

function lerpQuad(a, b, t) {
  return [
    lerpPoint(a[0], b[0], t),
    lerpPoint(a[1], b[1], t),
    lerpPoint(a[2], b[2], t),
    lerpPoint(a[3], b[3], t),
  ];
}

function lerpMidpoints(a, b, t) {
  return [
    lerpPoint(a[0], b[0], t),
    lerpPoint(a[1], b[1], t),
    lerpPoint(a[2], b[2], t),
    lerpPoint(a[3], b[3], t),
  ];
}

/**
 * 按 1-based 视频帧号插值槽位几何（与 PC 端 lib/text-template.ts 对齐）
 */
export function resolveSlotAtFrame(slot, frameIndex) {
  const kfs = slot && Array.isArray(slot.keyframes) ? slot.keyframes : null;
  if (!kfs || !kfs.length) return slot;
  const f = Math.max(1, Math.round(Number(frameIndex) || 1));

  if (f <= kfs[0].frame) {
    const k = kfs[0];
    return {
      ...slot,
      quad: k.quad,
      edgeMidpoints: k.edgeMidpoints || slot.edgeMidpoints,
      arcBend: k.arcBend != null ? k.arcBend : slot.arcBend,
      ...(k.text !== undefined ? { defaultText: k.text } : {}),
    };
  }
  const last = kfs[kfs.length - 1];
  if (f >= last.frame) {
    return {
      ...slot,
      quad: last.quad,
      edgeMidpoints: last.edgeMidpoints || slot.edgeMidpoints,
      arcBend: last.arcBend != null ? last.arcBend : slot.arcBend,
      ...(last.text !== undefined ? { defaultText: last.text } : {}),
    };
  }

  for (let i = 0; i < kfs.length - 1; i++) {
    const a = kfs[i];
    const b = kfs[i + 1];
    if (f === a.frame) {
      return {
        ...slot,
        quad: a.quad,
        edgeMidpoints: a.edgeMidpoints || slot.edgeMidpoints,
        arcBend: a.arcBend != null ? a.arcBend : slot.arcBend,
        ...(a.text !== undefined ? { defaultText: a.text } : {}),
      };
    }
    if (f === b.frame) {
      return {
        ...slot,
        quad: b.quad,
        edgeMidpoints: b.edgeMidpoints || slot.edgeMidpoints,
        arcBend: b.arcBend != null ? b.arcBend : slot.arcBend,
        ...(b.text !== undefined ? { defaultText: b.text } : {}),
      };
    }
    if (f > a.frame && f < b.frame) {
      const t = (f - a.frame) / Math.max(1, b.frame - a.frame);
      const quad = lerpQuad(a.quad, b.quad, t);
      const midsA = a.edgeMidpoints || defaultEdgeMidpoints(a.quad);
      const midsB = b.edgeMidpoints || defaultEdgeMidpoints(b.quad);
      const edgeMidpoints =
        a.edgeMidpoints || b.edgeMidpoints
          ? lerpMidpoints(midsA, midsB, t)
          : slot.edgeMidpoints;
      const arcA = a.arcBend != null ? a.arcBend : slot.arcBend || 0;
      const arcB = b.arcBend != null ? b.arcBend : slot.arcBend || 0;
      const arcBend =
        a.arcBend !== undefined || b.arcBend !== undefined
          ? arcA + (arcB - arcA) * t
          : slot.arcBend;
      return {
        ...slot,
        quad,
        edgeMidpoints,
        arcBend,
      };
    }
  }
  return slot;
}

export function renderTemplateToCanvas({
  template,
  bgImage,
  fgImage = null,
  alphaMaskCanvas = null,
  textureField = null,
  values = {},
  colorOverride = '',
  fontScale = 1,
  strokeEnabled = null,
  watermark = false,
  watermarkText = '趣图铺子 · 预览',
  frameIndex = 0,
  width,
  height,
}) {
  const outW = Math.max(64, Math.round(width || (template.canvas && template.canvas.width) || 512));
  const outH = Math.max(64, Math.round(height || (template.canvas && template.canvas.height) || 512));
  const canvas = createOffscreen(outW, outH);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, outW, outH);

  if (bgImage) {
    ctx.drawImage(bgImage, 0, 0, outW, outH);
  }

  const refH = (template.canvas && template.canvas.height) || outH;
  const scale = outH / Math.max(1, refH);
  const clipToMask = !!(template.useMaskClip && alphaMaskCanvas);
  const slots = Array.isArray(template.textSlots) ? template.textSlots : [];

  for (let si = 0; si < slots.length; si++) {
    const rawSlot = slots[si];
    const slot = frameIndex > 0 ? resolveSlotAtFrame(rawSlot, frameIndex) : rawSlot;
    const raw = Object.prototype.hasOwnProperty.call(values, slot.id)
      ? values[slot.id]
      : slot.defaultText || '';
    const text = String(raw || '').slice(0, Math.max(1, slot.maxLength || 200));
    if (!text.trim()) continue;

    const q = [
      [slot.quad[0].x * outW, slot.quad[0].y * outH],
      [slot.quad[1].x * outW, slot.quad[1].y * outH],
      [slot.quad[2].x * outW, slot.quad[2].y * outH],
      [slot.quad[3].x * outW, slot.quad[3].y * outH],
    ];
    const rectW = Math.max(
      16,
      Math.max(edgeLength(q[0][0], q[0][1], q[1][0], q[1][1]), edgeLength(q[3][0], q[3][1], q[2][0], q[2][1])),
    );
    const rectH = Math.max(
      16,
      Math.max(edgeLength(q[0][0], q[0][1], q[3][0], q[3][1]), edgeLength(q[1][0], q[1][1], q[2][0], q[2][1])),
    );

    const styleOverride = {};
    if (colorOverride) styleOverride.color = colorOverride;
    if (strokeEnabled === false) styleOverride.strokeWidth = 0;
    else if (strokeEnabled === true && !(slot.style && slot.style.strokeWidth > 0)) {
      styleOverride.strokeWidth = 2.5;
      styleOverride.strokeColor = (slot.style && slot.style.strokeColor) || '#ffffff';
    }
    const override = { style: styleOverride, fontScale: fontScale || 1 };

    const warpMode = slot.warpMode || 'quad';
    const arcBend = Number(slot.arcBend) || 0;
    const textCanvas =
      warpMode === 'arc' && Math.abs(arcBend) > 0.01
        ? renderArcSlotTextOffscreen(slot, text, rectW, rectH, scale, arcBend, override)
        : renderSlotTextOffscreen(slot, text, rectW, rectH, scale, override);

    const warped =
      warpMode === 'curve8'
        ? warpCanvasToCoonsPatch(
            textCanvas,
            slot.quad,
            slot.edgeMidpoints || defaultEdgeMidpoints(slot.quad),
            outW,
            outH,
          )
        : warpCanvasToQuad(textCanvas, q, outW, outH);
    if (!warped) continue;

    const textureBlend = slot.style && typeof slot.style.textureBlend === 'number' ? slot.style.textureBlend : 0;
    if (textureBlend > 0.005 && textureField) {
      applyTextureBlend(warped.canvas, warped.offsetX, warped.offsetY, outW, outH, textureField, textureBlend);
    }

    const blendMode = (slot.style && slot.style.blendMode) || 'source-over';
    const opacity = slot.style && typeof slot.style.opacity === 'number' ? slot.style.opacity : 0.96;

    if (clipToMask && alphaMaskCanvas) {
      const layer = createOffscreen(warped.canvas.width, warped.canvas.height);
      const lCtx = layer.getContext('2d');
      lCtx.drawImage(warped.canvas, 0, 0);
      lCtx.globalCompositeOperation = 'destination-in';
      const sx = alphaMaskCanvas.width / outW;
      const sy = alphaMaskCanvas.height / outH;
      lCtx.drawImage(
        alphaMaskCanvas,
        warped.offsetX * sx,
        warped.offsetY * sy,
        warped.canvas.width * sx,
        warped.canvas.height * sy,
        0,
        0,
        warped.canvas.width,
        warped.canvas.height,
      );
      ctx.save();
      ctx.globalCompositeOperation = blendMode;
      ctx.globalAlpha = opacity;
      ctx.drawImage(layer, warped.offsetX, warped.offsetY);
      ctx.restore();
    } else {
      ctx.save();
      ctx.globalCompositeOperation = blendMode;
      ctx.globalAlpha = opacity;
      ctx.drawImage(warped.canvas, warped.offsetX, warped.offsetY);
      ctx.restore();
    }
  }

  if (template.hasForeground && fgImage) {
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = typeof template.foregroundOpacity === 'number' ? template.foregroundOpacity : 1;
    ctx.drawImage(fgImage, 0, 0, outW, outH);
    ctx.restore();
  }

  if (watermark) {
    drawPreviewWatermark(ctx, outW, outH, watermarkText);
  }

  return { canvas, ctx, width: outW, height: outH };
}

export function renderTemplateToDataUrl(opts) {
  return renderTemplateToCanvas(opts).canvas.toDataURL('image/png');
}
