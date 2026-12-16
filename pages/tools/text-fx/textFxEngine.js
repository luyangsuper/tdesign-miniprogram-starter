/**
 * 微信小程序 Canvas 2D 文字/图文特效渲染引擎
 */

export const TEXT_FX_EFFECTS = [
  { id: 'kinetic-wave', icon: '〰️', label: '波浪律动', animated: true },
  { id: 'spring-bounce', icon: '🫧', label: '果冻弹跳', animated: true },
  { id: 'particle-burst', icon: '✨', label: '粒子聚散', animated: true },
  { id: 'glitch-rgb', icon: '⚡', label: '故障脉冲', animated: true },
  { id: 'neon-pulse', icon: '🌟', label: '霓虹呼吸', animated: true },
  { id: 'liquid-warp', icon: '💧', label: '液态波纹', animated: true },
  { id: 'typewriter-pop', icon: '⌨️', label: '逐字弹出', animated: true },
  { id: 'rainbow-flow', icon: '🌈', label: '流光渐变', animated: true },
  { id: 'static', icon: '🖼️', label: '静态质感', animated: false },
];

export const TEXT_FX_BG_EFFECTS = [
  { id: 'none', icon: '🚫', label: '无氛围' },
  { id: 'confetti-cannon', icon: '🎊', label: '双侧礼炮' },
  { id: 'confetti-rain', icon: '🌧️', label: '彩纸飘落' },
  { id: 'party-sparkles', icon: '✨', label: '派对星芒' },
  { id: 'party-fireworks', icon: '🎆', label: '烟花绽放' },
  { id: 'snow-drift', icon: '❄️', label: '浪漫飘雪' },
  { id: 'floating-bubbles', icon: '🫧', label: '梦幻泡泡' },
];

export const TEXT_FX_PRESETS = [
  {
    id: 'received',
    label: '收到！',
    patch: {
      text: '收到！',
      effectId: 'spring-bounce',
      color: '#FF4D6D',
      gradientColor2: '#FFB703',
      fillMode: 'gradient',
      strokeEnabled: true,
      strokeColor: '#FFFFFF',
      strokeWidth: 8,
      fontSize: 120,
    },
  },
  {
    id: 'good-morning',
    label: '早安打工人',
    patch: {
      text: '早安\n打工人',
      effectId: 'kinetic-wave',
      color: '#3A86FF',
      gradientColor2: '#8338EC',
      fillMode: 'gradient',
      strokeEnabled: true,
      strokeColor: '#FFFFFF',
      strokeWidth: 7,
      fontSize: 96,
    },
  },
  {
    id: 'cyber-666',
    label: '赛博 666',
    patch: {
      text: '666',
      effectId: 'glitch-rgb',
      color: '#00F5D4',
      fillMode: 'solid',
      strokeEnabled: false,
      shadowEnabled: true,
      shadowColor: '#F15BB5',
      shadowBlur: 18,
      fontSize: 148,
    },
  },
  {
    id: 'neon-night',
    label: '夜宵走起',
    patch: {
      text: '夜宵走起',
      effectId: 'neon-pulse',
      color: '#FF2A85',
      fillMode: 'solid',
      strokeEnabled: true,
      strokeColor: '#FFE6F2',
      strokeWidth: 3,
      shadowEnabled: true,
      shadowColor: '#FF2A85',
      shadowBlur: 24,
      fontSize: 96,
    },
  },
  {
    id: 'particles-wow',
    label: '粒子消散',
    patch: {
      text: 'WOW',
      effectId: 'particle-burst',
      color: '#FFD166',
      gradientColor2: '#06D6A0',
      fillMode: 'gradient',
      strokeEnabled: false,
      fontSize: 136,
    },
  },
  {
    id: 'liquid-moyu',
    label: '摸鱼中',
    patch: {
      text: '摸鱼中...',
      effectId: 'liquid-warp',
      color: '#00BBF9',
      gradientColor2: '#00F5D4',
      fillMode: 'gradient',
      strokeEnabled: true,
      strokeColor: '#0B132B',
      strokeWidth: 6,
      fontSize: 96,
    },
  },
  {
    id: 'get-rich',
    label: '暴富',
    patch: {
      text: '暴富',
      effectId: 'spring-bounce',
      color: '#FFD166',
      gradientColor2: '#EF476F',
      fillMode: 'gradient',
      strokeEnabled: true,
      strokeColor: '#7A001F',
      strokeWidth: 8,
      fontSize: 144,
    },
  },
  {
    id: 'no-anxiety',
    label: '禁止蕉绿',
    patch: {
      text: '禁止蕉绿',
      effectId: 'neon-pulse',
      color: '#38B000',
      fillMode: 'solid',
      strokeEnabled: true,
      strokeColor: '#E9FFDB',
      strokeWidth: 4,
      shadowEnabled: true,
      shadowColor: '#70E000',
      shadowBlur: 22,
      fontSize: 96,
    },
  },
  {
    id: 'congrats-confetti',
    label: '恭喜发财',
    patch: {
      text: '恭喜发财',
      effectId: 'spring-bounce',
      bgEffectId: 'confetti-cannon',
      color: '#FF4D6D',
      gradientColor2: '#FFB703',
      fillMode: 'gradient',
      strokeEnabled: true,
      strokeColor: '#FFFFFF',
      strokeWidth: 7,
      fontSize: 102,
    },
  },
  {
    id: 'happy-party',
    label: '太棒啦',
    patch: {
      text: '太棒啦！',
      effectId: 'kinetic-wave',
      bgEffectId: 'party-sparkles',
      color: '#8338EC',
      gradientColor2: '#FF006E',
      fillMode: 'gradient',
      strokeEnabled: true,
      strokeColor: '#FFFFFF',
      strokeWidth: 7,
      fontSize: 104,
    },
  },
];

export const TEXT_FX_SIZE_PRESETS = [
  { id: '240', label: '240×240 微信表情', width: 240, height: 240 },
  { id: '512', label: '512×512 高清方图', width: 512, height: 512 },
  { id: '512x256', label: '512×256 单行贴纸', width: 512, height: 256 },
  { id: '640x240', label: '640×240 长条弹幕', width: 640, height: 240 },
];

export const TEXT_FX_FONTS = [
  { id: 'sans', label: '系统黑体', stack: '"PingFang SC", "Microsoft YaHei", sans-serif' },
  { id: 'serif', label: '系统宋体', stack: '"Songti SC", "SimSun", serif' },
  { id: 'round', label: '圆体风格', stack: '"PingFang SC", "Hiragino Sans GB", sans-serif' },
  { id: 'mono', label: '等宽英文', stack: '"Courier New", monospace' },
];

export const DEFAULT_TEXT_FX_CONFIG = {
  text: '收到！',
  inlineImageScale: 1.15,
  fontId: 'sans',
  fontSize: 120,
  lineHeight: 1.2,
  letterSpacing: 2,
  align: 'center',
  fillMode: 'gradient',
  color: '#FF4D6D',
  gradientColor2: '#FFB703',
  gradientAngle: 135,
  strokeEnabled: true,
  strokeColor: '#FFFFFF',
  strokeWidth: 8,
  shadowEnabled: false,
  shadowColor: 'rgba(0, 0, 0, 0.28)',
  shadowBlur: 12,
  backgroundMode: 'transparent',
  backgroundColor: '#111827',
  effectId: 'spring-bounce',
  bgEffectId: 'none',
  effectSpeed: 1,
  effectIntensity: 1,
  bgDensity: 1,
  bgIntensity: 1,
  bgOpacity: 1,
  canvasWidth: 512,
  canvasHeight: 512,
};

function createOffscreen(w, h) {
  return wx.createOffscreenCanvas({ type: '2d', width: w, height: h });
}

let scratchCanvas = null;
let scratchW = 0;
let scratchH = 0;
let particleCache = null;

function getScratchCanvas(w, h) {
  if (!scratchCanvas || scratchW !== w || scratchH !== h) {
    scratchCanvas = createOffscreen(w, h);
    scratchW = w;
    scratchH = h;
  }
  return scratchCanvas;
}

function getFontStack(fontId) {
  const hit = TEXT_FX_FONTS.find((f) => f.id === fontId);
  return (hit && hit.stack) || TEXT_FX_FONTS[0].stack;
}

function buildFontString(config) {
  const size = Math.max(12, Math.round(config.fontSize || 96));
  return `700 ${size}px ${getFontStack(config.fontId)}`;
}

function hslToRgbString(h, s, l) {
  const hh = ((h % 360) + 360) % 360;
  const ss = s / 100;
  const ll = l / 100;
  const c = (1 - Math.abs(2 * ll - 1)) * ss;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = ll - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hh < 60) { r = c; g = x; }
  else if (hh < 120) { r = x; g = c; }
  else if (hh < 180) { g = c; b = x; }
  else if (hh < 240) { g = x; b = c; }
  else if (hh < 300) { r = x; b = c; }
  else { r = c; b = x; }
  return `rgb(${Math.round((r + m) * 255)},${Math.round((g + m) * 255)},${Math.round((b + m) * 255)})`;
}

function buildFillStyle(ctx, config, width, height, hueShiftDeg = 0, forceRainbow = false) {
  if (config.fillMode === 'solid' && !forceRainbow) {
    return config.color;
  }
  const rad = ((config.gradientAngle || 135) * Math.PI) / 180;
  const cx = width / 2;
  const cy = height / 2;
  const halfLen = Math.max(width, height) * 0.45;
  const dx = Math.cos(rad) * halfLen;
  const dy = Math.sin(rad) * halfLen;
  const grad = ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);

  if (forceRainbow) {
    for (let i = 0; i <= 4; i += 1) {
      const stop = i / 4;
      const hue = (hueShiftDeg + stop * 300) % 360;
      grad.addColorStop(stop, hslToRgbString(hue, 92, 62));
    }
    return grad;
  }

  grad.addColorStop(0, config.color);
  grad.addColorStop(1, config.gradientColor2 || '#FFB703');
  return grad;
}

function splitGraphemes(text) {
  if (!text) return [];
  if (typeof Intl !== 'undefined' && Intl.Segmenter) {
    try {
      const seg = new Intl.Segmenter('zh-Hans', { granularity: 'grapheme' });
      return Array.from(seg.segment(text), (s) => s.segment);
    } catch (e) {
      /* fallback */
    }
  }
  return Array.from(text);
}

const INLINE_IMAGE_RE = /\[(?:图|img)(\d+)\]/gi;

function sampleInlineAssetFrame(entry, elapsedMs) {
  if (!entry) return null;
  if (entry.frames && entry.frames.length > 0) {
    if (entry.frames.length === 1 || !entry.totalDurationMs) {
      return entry.frames[0];
    }
    const pos =
      ((elapsedMs % entry.totalDurationMs) + entry.totalDurationMs) %
      entry.totalDurationMs;
    let acc = 0;
    for (let i = 0; i < entry.frames.length; i += 1) {
      acc += entry.frames[i].delayMs;
      if (pos < acc) return entry.frames[i];
    }
    return entry.frames[entry.frames.length - 1];
  }
  if (entry.image) {
    return {
      source: entry.image,
      width: entry.width || entry.image.width || 1,
      height: entry.height || entry.image.height || 1,
    };
  }
  return null;
}

function tokenizeParagraph(ctx, paragraph, config, inlineImages, elapsedMs = 0) {
  if (!paragraph) return [];
  const tokens = [];
  let lastIndex = 0;
  INLINE_IMAGE_RE.lastIndex = 0;
  let match;

  const pushText = (seg) => {
    const chars = splitGraphemes(seg);
    for (let i = 0; i < chars.length; i += 1) {
      const ch = chars[i];
      tokens.push({
        kind: 'text',
        char: ch,
        width: ctx.measureText(ch).width,
      });
    }
  };

  while ((match = INLINE_IMAGE_RE.exec(paragraph)) !== null) {
    if (match.index > lastIndex) {
      pushText(paragraph.slice(lastIndex, match.index));
    }
    const id = match[1] || '';
    const entry = inlineImages && inlineImages[id];
    const frame = sampleInlineAssetFrame(entry, elapsedMs);
    if (frame && frame.source) {
      const iw = frame.width || 1;
      const ih = frame.height || 1;
      const targetH = Math.max(16, config.fontSize * (config.inlineImageScale || 1.15));
      const ratio = iw / ih;
      const drawW = Math.min(targetH * 2.4, targetH * ratio);
      const drawH = drawW / ratio;
      tokens.push({
        kind: 'image',
        img: frame.source,
        drawW,
        drawH,
        width: drawW,
      });
    } else {
      pushText(match[0]);
    }
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < paragraph.length) {
    pushText(paragraph.slice(lastIndex));
  }
  return tokens;
}

function wrapTokenLine(tokens, maxWidth, letterSpacing) {
  if (!tokens.length) return [[]];
  const lines = [];
  let current = [];
  let currentWidth = 0;

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    const nextWidth =
      current.length === 0 ? token.width : currentWidth + letterSpacing + token.width;
    if (current.length > 0 && nextWidth > maxWidth) {
      lines.push(current);
      current = [token];
      currentWidth = token.width;
    } else {
      current.push(token);
      currentWidth = nextWidth;
    }
  }
  if (current.length > 0 || lines.length === 0) {
    lines.push(current);
  }
  return lines;
}

function layoutMixedItems(ctx, config, width, height, inlineImages, elapsedMs = 0) {
  const strokePad = config.strokeEnabled ? config.strokeWidth : 0;
  const paddingX = Math.max(18, Math.round(width * 0.07) + strokePad);
  const maxLineWidth = Math.max(40, width - paddingX * 2);

  const paragraphs = String(config.text || ' ').split(/\r?\n/);
  const wrappedLines = [];
  for (let i = 0; i < paragraphs.length; i += 1) {
    const tokens = tokenizeParagraph(ctx, paragraphs[i], config, inlineImages, elapsedMs);
    const wrapped = wrapTokenLine(tokens, maxLineWidth, config.letterSpacing);
    for (let j = 0; j < wrapped.length; j += 1) {
      wrappedLines.push(wrapped[j]);
    }
  }

  const lineHeights = wrappedLines.map((line) => {
    let maxImgH = 0;
    for (let i = 0; i < line.length; i += 1) {
      if (line[i].kind === 'image' && line[i].drawH > maxImgH) {
        maxImgH = line[i].drawH;
      }
    }
    return Math.max(config.fontSize * config.lineHeight, maxImgH * 1.08);
  });

  const totalHeight = lineHeights.reduce((s, h) => s + h, 0);
  let cursorY = (height - totalHeight) / 2;
  const items = [];
  let globalIndex = 0;

  for (let lineIndex = 0; lineIndex < wrappedLines.length; lineIndex += 1) {
    const line = wrappedLines[lineIndex];
    const lineH = lineHeights[lineIndex];
    let totalLineWidth = Math.max(0, line.length - 1) * config.letterSpacing;
    for (let i = 0; i < line.length; i += 1) {
      totalLineWidth += line[i].width;
    }

    let cursorX = width / 2 - totalLineWidth / 2;
    if (config.align === 'left') cursorX = paddingX;
    else if (config.align === 'right') cursorX = width - paddingX - totalLineWidth;

    const lineCenterY = cursorY + lineH / 2;
    for (let charIndex = 0; charIndex < line.length; charIndex += 1) {
      const tok = line[charIndex];
      items.push({
        ...tok,
        x: cursorX + tok.width / 2,
        y: lineCenterY,
        globalIndex,
      });
      cursorX += tok.width + config.letterSpacing;
      globalIndex += 1;
    }
    cursorY += lineH;
  }

  return { items, totalCount: Math.max(1, globalIndex) };
}

function drawStyledItem(ctx, item, config, fillStyle, tintColor) {
  if (config.shadowEnabled && !tintColor) {
    ctx.shadowColor = config.shadowColor;
    ctx.shadowBlur = config.shadowBlur;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = Math.max(2, Math.round(config.shadowBlur * 0.25));
  } else {
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
  }

  if (item.kind === 'image') {
    ctx.drawImage(item.img, -item.drawW / 2, -item.drawH / 2, item.drawW, item.drawH);
    return;
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (config.strokeEnabled && config.strokeWidth > 0 && !tintColor) {
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.lineWidth = config.strokeWidth * 2;
    ctx.strokeStyle = config.strokeColor;
    ctx.strokeText(item.char, 0, 0);
  }

  ctx.fillStyle = tintColor || fillStyle;
  ctx.fillText(item.char, 0, 0);
}

function renderStaticLayer(ctx, config, width, height, inlineImages, elapsedMs = 0, tintColor) {
  ctx.font = buildFontString(config);
  const { items } = layoutMixedItems(ctx, config, width, height, inlineImages, elapsedMs);
  const fillStyle = tintColor || buildFillStyle(ctx, config, width, height);
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    ctx.save();
    ctx.translate(item.x, item.y);
    drawStyledItem(ctx, item, config, fillStyle, tintColor);
    ctx.restore();
  }
}

function getOrBuildParticles(config, width, height, inlineImages, inlineImagesKey, elapsedMs = 0) {
  const frameBucket = inlineImages
    ? Object.keys(inlineImages)
        .map((id) => {
          const entry = inlineImages[id];
          const f = sampleInlineAssetFrame(entry, elapsedMs);
          return entry && entry.frames && f ? `${id}:${entry.frames.indexOf(f)}` : id;
        })
        .join(',')
    : '';
  const key = JSON.stringify([
    config.text,
    config.inlineImageScale,
    inlineImagesKey || '',
    frameBucket,
    config.fontId,
    config.fontSize,
    config.lineHeight,
    config.letterSpacing,
    config.align,
    config.fillMode,
    config.color,
    config.gradientColor2,
    config.strokeEnabled,
    config.strokeColor,
    config.strokeWidth,
    width,
    height,
  ]);
  if (particleCache && particleCache.key === key) {
    return particleCache.points;
  }

  const off = getScratchCanvas(width, height);
  const octx = off.getContext('2d');
  octx.clearRect(0, 0, width, height);
  renderStaticLayer(octx, { ...config, shadowEnabled: false }, width, height, inlineImages, elapsedMs);

  const img = octx.getImageData(0, 0, width, height).data;
  const step = Math.max(3, Math.round(Math.min(width, height) / 96));
  const points = [];

  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const idx = (y * width + x) * 4;
      const a = img[idx + 3] || 0;
      if (a > 36) {
        const hash = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
        const frac = hash - Math.floor(hash);
        points.push({
          x,
          y,
          r: img[idx] || 255,
          g: img[idx + 1] || 255,
          b: img[idx + 2] || 255,
          a: a / 255,
          phase: frac * Math.PI * 2,
          angle: frac * Math.PI * 2,
          radius: step * (0.48 + (frac % 0.35)),
        });
      }
    }
  }
  particleCache = { key, points };
  return points;
}

const PARTY_COLORS = [
  '#FF4D6D',
  '#FFB703',
  '#06D6A0',
  '#3A86FF',
  '#8338EC',
  '#FF006E',
  '#00F5D4',
];

function seededRand(seed) {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function renderConfettiOverlay(ctx, width, height, t, intensity, density, opacity) {
  const count = Math.max(8, Math.round(48 * density));
  const gravity = height * 1.45;
  for (let i = 0; i < count; i += 1) {
    const r1 = seededRand(i + 1);
    const r2 = seededRand(i + 101);
    const r3 = seededRand(i + 201);
    const r4 = seededRand(i + 301);
    const r5 = seededRand(i + 401);

    const localT = (t + r1) % 1;
    const alpha =
      localT < 0.08
        ? localT / 0.08
        : localT > 0.72
          ? Math.max(0, 1 - (localT - 0.72) / 0.28)
          : 1;
    if (alpha <= 0.01) continue;

    const fromLeft = i % 2 === 0;
    const originX = width * (fromLeft ? 0.28 : 0.72) + (r2 - 0.5) * width * 0.16;
    const originY = height * 0.88;
    const baseAngle = fromLeft ? -Math.PI * 0.36 : -Math.PI * 0.64;
    const angle = baseAngle + (r3 - 0.5) * 0.65;
    const speed = Math.min(width, height) * (1.15 + r4 * 0.85) * Math.min(1.5, 0.7 + intensity * 0.4);
    const vx = Math.cos(angle) * speed;
    const vy = Math.sin(angle) * speed;

    const x = originX + vx * localT * (1 - 0.28 * localT);
    const y = originY + vy * localT + 0.5 * gravity * localT * localT;

    const size = Math.max(5, Math.min(width, height) * (0.018 + r5 * 0.014) * (0.65 + intensity * 0.35));
    const color = PARTY_COLORS[i % PARTY_COLORS.length];
    const tilt = localT * (10 + r2 * 10);
    const spin = localT * (6 + r3 * 8);

    ctx.save();
    ctx.globalAlpha = alpha * 0.92 * opacity;
    ctx.translate(x, y);
    ctx.rotate(spin);
    ctx.scale(Math.cos(tilt), 0.5 + 0.5 * Math.sin(tilt * 1.3));
    ctx.fillStyle = color;

    if (i % 3 === 0) {
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.48, 0, Math.PI * 2);
      ctx.fill();
    } else if (i % 3 === 1) {
      ctx.fillRect(-size * 0.65, -size * 0.32, size * 1.3, size * 0.64);
    } else {
      ctx.fillRect(-size * 0.45, -size * 0.45, size * 0.9, size * 0.9);
    }
    ctx.restore();
  }
}

function drawFourPointStar(ctx, radius) {
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const r = i % 2 === 0 ? radius : radius * 0.36;
    const a = (i * Math.PI) / 4;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

function renderPartySparklesOverlay(ctx, width, height, t, intensity, density, opacity) {
  const count = Math.max(8, Math.round(36 * density));
  const maxR = Math.min(width, height) * 0.48 * Math.min(1.5, 0.7 + intensity * 0.35);

  for (let i = 0; i < count; i += 1) {
    const r1 = seededRand(i + 51);
    const r2 = seededRand(i + 151);
    const r3 = seededRand(i + 251);
    const r4 = seededRand(i + 351);

    const localT = (t + r1) % 1;
    const alpha =
      localT < 0.12
        ? localT / 0.12
        : localT > 0.72
          ? Math.max(0, 1 - (localT - 0.72) / 0.28)
          : 1;
    if (alpha <= 0.01) continue;

    const angle = (i / count) * Math.PI * 2 + (r2 - 0.5) * 0.4;
    const easeOut = 1 - Math.pow(1 - localT, 2.2);
    const dist = maxR * (0.22 + 0.78 * r3) * easeOut;
    const x = width / 2 + Math.cos(angle) * dist;
    const y = height / 2 + Math.sin(angle) * dist + localT * localT * height * 0.08;

    const twinkle = 0.45 + 0.55 * Math.abs(Math.sin(localT * Math.PI * 3 + r4 * 6));
    const size = Math.max(4, Math.min(width, height) * (0.016 + r4 * 0.018)) * twinkle * (0.65 + intensity * 0.35);
    const color = PARTY_COLORS[i % PARTY_COLORS.length];

    ctx.save();
    ctx.globalAlpha = alpha * opacity;
    ctx.translate(x, y);
    ctx.rotate(localT * 4 + r2 * 3);
    ctx.fillStyle = color;

    if (i % 2 === 0) {
      drawFourPointStar(ctx, size);
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function renderConfettiRainOverlay(ctx, width, height, t, intensity, density, opacity) {
  const count = Math.max(8, Math.round(42 * density));
  for (let i = 0; i < count; i += 1) {
    const r1 = seededRand(i + 11);
    const r2 = seededRand(i + 111);
    const r3 = seededRand(i + 211);
    const r4 = seededRand(i + 311);
    const localT = (t + r1) % 1;
    const alpha = localT < 0.1 ? localT / 0.1 : localT > 0.85 ? (1 - localT) / 0.15 : 1;
    const x =
      width * (0.06 + r2 * 0.88) +
      Math.sin(localT * Math.PI * 2 + r3 * 6) * width * 0.06 * intensity;
    const y = -height * 0.08 + localT * height * 1.16;
    const size = Math.max(4, Math.min(width, height) * (0.015 + r4 * 0.012) * (0.65 + intensity * 0.35));

    ctx.save();
    ctx.globalAlpha = alpha * 0.88 * opacity;
    ctx.translate(x, y);
    ctx.rotate(localT * (6 + r3 * 6));
    ctx.scale(Math.cos(localT * 10 + r2 * 5), 1);
    ctx.fillStyle = PARTY_COLORS[i % PARTY_COLORS.length];
    if (i % 2 === 0) {
      ctx.fillRect(-size * 0.6, -size * 0.3, size * 1.2, size * 0.6);
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.45, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function renderFireworksOverlay(ctx, width, height, t, intensity, density, opacity) {
  const bursts = [
    { cx: width * 0.25, cy: height * 0.28, offset: 0.0, color: '#FF4D6D' },
    { cx: width * 0.76, cy: height * 0.26, offset: 0.34, color: '#00F5D4' },
    { cx: width * 0.52, cy: height * 0.22, offset: 0.67, color: '#FFB703' },
  ];
  const maxR = Math.min(width, height) * 0.22 * Math.min(1.5, 0.75 + intensity * 0.35);
  const sparks = Math.max(8, Math.round(14 * density));

  for (let bi = 0; bi < bursts.length; bi += 1) {
    const b = bursts[bi];
    const localT = (t + b.offset) % 1;
    if (localT > 0.78) continue;
    const u = localT / 0.78;
    const alpha = u < 0.15 ? u / 0.15 : Math.max(0, 1 - (u - 0.15) / 0.85);
    const ease = 1 - Math.pow(1 - u, 2.4);
    for (let i = 0; i < sparks; i += 1) {
      const a = (i / sparks) * Math.PI * 2 + bi * 0.4;
      const dist = maxR * ease;
      const x = b.cx + Math.cos(a) * dist;
      const y = b.cy + Math.sin(a) * dist + u * u * height * 0.06;
      const r = Math.max(2, Math.min(width, height) * 0.011 * (1 - u * 0.4) * (0.7 + intensity * 0.3));
      ctx.save();
      ctx.globalAlpha = alpha * 0.9 * opacity;
      ctx.fillStyle = i % 2 === 0 ? b.color : PARTY_COLORS[(i + bi) % PARTY_COLORS.length];
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}

function renderSnowOverlay(ctx, width, height, t, intensity, density, opacity) {
  const count = Math.max(8, Math.round(34 * density));
  for (let i = 0; i < count; i += 1) {
    const r1 = seededRand(i + 71);
    const r2 = seededRand(i + 171);
    const r3 = seededRand(i + 271);
    const localT = (t + r1) % 1;
    const alpha = localT < 0.12 ? localT / 0.12 : localT > 0.85 ? (1 - localT) / 0.15 : 1;
    const x =
      width * (0.04 + r2 * 0.92) +
      Math.sin(localT * Math.PI * 2 + r3 * 6) * width * 0.05 * intensity;
    const y = -height * 0.06 + localT * height * 1.12;
    const radius = Math.max(2, Math.min(width, height) * (0.008 + r3 * 0.01) * (0.65 + intensity * 0.35));

    ctx.save();
    ctx.globalAlpha = alpha * 0.78 * opacity;
    ctx.fillStyle = '#FFFFFF';
    ctx.shadowColor = 'rgba(180, 220, 255, 0.7)';
    ctx.shadowBlur = 4;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function renderBubblesOverlay(ctx, width, height, t, intensity, density, opacity) {
  const count = Math.max(6, Math.round(22 * density));
  for (let i = 0; i < count; i += 1) {
    const r1 = seededRand(i + 91);
    const r2 = seededRand(i + 191);
    const r3 = seededRand(i + 291);
    const localT = (t + r1) % 1;
    const alpha = localT < 0.15 ? localT / 0.15 : localT > 0.82 ? (1 - localT) / 0.18 : 1;
    const x =
      width * (0.08 + r2 * 0.84) +
      Math.sin(localT * Math.PI * 2 + r3 * 5) * width * 0.04 * intensity;
    const y = height * 1.08 - localT * height * 1.16;
    const radius = Math.max(5, Math.min(width, height) * (0.02 + r3 * 0.028) * (0.65 + intensity * 0.35));
    const color = PARTY_COLORS[i % PARTY_COLORS.length];

    ctx.save();
    ctx.globalAlpha = alpha * 0.42 * opacity;
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.5, radius * 0.16);
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.globalAlpha = alpha * 0.14 * opacity;
    ctx.fill();
    ctx.restore();
  }
}

function renderBgEffect(ctx, config, t) {
  const width = config.canvasWidth;
  const height = config.canvasHeight;
  const intensity = config.bgIntensity != null ? config.bgIntensity : 1;
  const density = config.bgDensity != null ? config.bgDensity : 1;
  const opacity = config.bgOpacity != null ? config.bgOpacity : 1;
  switch (config.bgEffectId) {
    case 'confetti-cannon':
      renderConfettiOverlay(ctx, width, height, t, intensity, density, opacity);
      break;
    case 'confetti-rain':
      renderConfettiRainOverlay(ctx, width, height, t, intensity, density, opacity);
      break;
    case 'party-sparkles':
      renderPartySparklesOverlay(ctx, width, height, t, intensity, density, opacity);
      break;
    case 'party-fireworks':
      renderFireworksOverlay(ctx, width, height, t, intensity, density, opacity);
      break;
    case 'snow-drift':
      renderSnowOverlay(ctx, width, height, t, intensity, density, opacity);
      break;
    case 'floating-bubbles':
      renderBubblesOverlay(ctx, width, height, t, intensity, density, opacity);
      break;
    default:
      break;
  }
}

export function renderTextFxFrame(ctx, config, state = {}) {
  const width = config.canvasWidth;
  const height = config.canvasHeight;
  const t = (((state.t || 0) % 1) + 1) % 1;
  const twoPi = Math.PI * 2;
  const intensity = config.effectIntensity || 1;
  const pointer = state.pointer;
  const inlineImages = state.inlineImages;
  const elapsedMs = state.elapsedMs || 0;

  ctx.clearRect(0, 0, width, height);
  if (config.backgroundMode === 'solid') {
    ctx.fillStyle = config.backgroundColor;
    ctx.fillRect(0, 0, width, height);
  }

  if (config.bgEffectId && config.bgEffectId !== 'none') {
    renderBgEffect(ctx, config, t);
  }

  const effect = config.effectId;

  if (effect === 'static') {
    renderStaticLayer(ctx, config, width, height, inlineImages, elapsedMs);
    return;
  }

  if (effect === 'particle-burst') {
    const points = getOrBuildParticles(
      config,
      width,
      height,
      inlineImages,
      state.inlineImagesKey,
      elapsedMs,
    );
    let burstEnv = 0;
    if (t > 0.17 && t < 0.83) {
      const u = (t - 0.17) / 0.66;
      burstEnv = Math.pow(Math.sin(u * Math.PI), 1.6);
    }
    const maxSpread = Math.min(width, height) * 0.24 * intensity;
    const jitterAmp = (0.9 + burstEnv * 2.6) * intensity;

    for (let i = 0; i < points.length; i += 1) {
      const p = points[i];
      let px = p.x + Math.cos(p.angle) * burstEnv * maxSpread * (0.4 + 0.6 * Math.sin(p.phase));
      let py = p.y + Math.sin(p.angle) * burstEnv * maxSpread * (0.4 + 0.6 * Math.cos(p.phase));
      px += Math.sin(t * twoPi + p.phase) * jitterAmp;
      py += Math.cos(t * twoPi + p.phase) * jitterAmp;

      if (pointer && pointer.active) {
        const dx = px - pointer.x;
        const dy = py - pointer.y;
        const dist = Math.hypot(dx, dy);
        const repelRadius = Math.min(width, height) * 0.22;
        if (dist > 0.01 && dist < repelRadius) {
          const force = (1 - dist / repelRadius) * 34 * intensity;
          px += (dx / dist) * force;
          py += (dy / dist) * force;
        }
      }

      const alpha = Math.max(0.15, p.a * (1 - burstEnv * 0.35));
      ctx.fillStyle = `rgba(${p.r},${p.g},${p.b},${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(px, py, p.radius * (1 - burstEnv * 0.25), 0, twoPi);
      ctx.fill();
    }
    return;
  }

  if (effect === 'glitch-rgb') {
    const off = getScratchCanvas(width, height);
    const octx = off.getContext('2d');
    const glitchPulse = Math.sin(t * twoPi * 3) * Math.cos(t * twoPi * 7);
    const activeGlitch = Math.abs(glitchPulse) > 0.45;
    const shift = activeGlitch ? glitchPulse * 14 * intensity : Math.sin(t * twoPi) * 2 * intensity;

    octx.clearRect(0, 0, width, height);
    renderStaticLayer(octx, { ...config, strokeEnabled: false, shadowEnabled: false }, width, height, inlineImages, elapsedMs, 'rgba(255,45,110,0.72)');
    ctx.drawImage(off, shift, -shift * 0.25);

    octx.clearRect(0, 0, width, height);
    renderStaticLayer(octx, { ...config, strokeEnabled: false, shadowEnabled: false }, width, height, inlineImages, elapsedMs, 'rgba(0,245,212,0.72)');
    ctx.drawImage(off, -shift, shift * 0.25);

    octx.clearRect(0, 0, width, height);
    renderStaticLayer(octx, config, width, height, inlineImages, elapsedMs);

    const sliceCount = 12;
    const sliceH = Math.ceil(height / sliceCount);
    for (let i = 0; i < sliceCount; i += 1) {
      const sy = i * sliceH;
      const sh = Math.min(sliceH, height - sy);
      if (sh <= 0) break;
      const wave = Math.sin(t * twoPi * 4 + i * 1.9);
      const dx = activeGlitch && Math.abs(wave) > 0.6 ? wave * 12 * intensity : 0;
      ctx.drawImage(off, 0, sy, width, sh, dx, sy, width, sh);
    }
    return;
  }

  if (effect === 'liquid-warp') {
    const off = getScratchCanvas(width, height);
    const octx = off.getContext('2d');
    octx.clearRect(0, 0, width, height);
    renderStaticLayer(octx, config, width, height, inlineImages, elapsedMs);

    const stripH = 2;
    const amp = 10 * intensity;
    for (let y = 0; y < height; y += stripH) {
      const sh = Math.min(stripH, height - y);
      let dx = Math.sin((y / height) * twoPi * 2.5 + t * twoPi) * amp;
      if (pointer && pointer.active) {
        const dy = Math.abs(y - pointer.y);
        if (dy < height * 0.25) {
          dx += Math.sin((1 - dy / (height * 0.25)) * Math.PI) * 16 * intensity;
        }
      }
      ctx.drawImage(off, 0, y, width, sh, dx, y, width, sh);
    }
    return;
  }

  ctx.font = buildFontString(config);
  const { items, totalCount } = layoutMixedItems(ctx, config, width, height, inlineImages, elapsedMs);
  const isRainbow = effect === 'rainbow-flow';
  const hueShift = isRainbow ? t * 360 : 0;
  const fillStyle = buildFillStyle(ctx, config, width, height, hueShift, isRainbow);

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    const phase = (item.globalIndex / totalCount) * twoPi;
    let dy = 0;
    let scaleX = 1;
    let scaleY = 1;
    let rot = 0;
    let alpha = 1;
    let extraShadowBlur = 0;

    if (effect === 'kinetic-wave') {
      const wave = Math.sin(t * twoPi - phase);
      dy = wave * (config.fontSize * 0.14) * intensity;
      rot = Math.cos(t * twoPi - phase) * 0.09 * intensity;
      const s = 1 + wave * 0.06 * intensity;
      scaleX = s;
      scaleY = s;
    } else if (effect === 'spring-bounce') {
      const localT = (t + item.globalIndex / (totalCount * 1.4)) % 1;
      const jump = Math.max(0, Math.sin(localT * Math.PI * 2));
      dy = -jump * (config.fontSize * 0.22) * intensity;
      const squash = Math.sin(localT * Math.PI * 2);
      scaleX = 1 - squash * 0.12 * intensity;
      scaleY = 1 + squash * 0.14 * intensity;
    } else if (effect === 'neon-pulse') {
      const pulse = 0.55 + 0.45 * Math.sin(t * twoPi - phase * 0.4);
      alpha = 0.78 + 0.22 * pulse;
      extraShadowBlur = (12 + 26 * pulse) * intensity;
    } else if (effect === 'typewriter-pop') {
      const revealWindow = 0.65;
      const threshold = (item.globalIndex / totalCount) * revealWindow;
      if (t < threshold) {
        alpha = 0;
      } else {
        const dt = Math.min(1, (t - threshold) / 0.12);
        const overshoot = dt < 1 ? 0.5 + 0.75 * Math.sin(dt * Math.PI * 0.75) : 1;
        scaleX = overshoot;
        scaleY = overshoot;
        alpha = Math.min(1, dt * 1.5);
      }
    } else if (effect === 'rainbow-flow') {
      dy = Math.sin(t * twoPi + phase) * 4 * intensity;
    }

    if (alpha <= 0.01) continue;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(item.x, item.y + dy);
    ctx.rotate(rot);
    ctx.scale(scaleX, scaleY);

    const frameConfig =
      extraShadowBlur > 0
        ? {
            ...config,
            shadowEnabled: true,
            shadowColor: config.shadowEnabled ? config.shadowColor : config.color,
            shadowBlur: extraShadowBlur,
          }
        : config;

    drawStyledItem(ctx, item, frameConfig, fillStyle);
    ctx.restore();
  }
}
