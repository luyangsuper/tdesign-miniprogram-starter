import { callFunction } from '~/utils/cloud';
import { encodeGifski } from '~/utils/gifskiEncode';
import { decodeGifToFrames } from './gifDecode';
import { getTextFxAnimCost, getTextFxStaticCost } from '~/utils/textFxCosts';
import { getCustomNavMetrics } from '~/utils/systemInfo';
import { applyThemeToPage, getThemeStyle, isDarkMode } from '~/utils/theme';
import {
  addToFavorites,
  shareAppMessage,
  shareTimeline,
  showShareMenu,
} from '~/utils/share';
import {
  DEFAULT_TEXT_FX_CONFIG,
  TEXT_FX_BG_EFFECTS,
  TEXT_FX_EFFECTS,
  TEXT_FX_PRESETS,
  TEXT_FX_SIZE_PRESETS,
  renderTextFxFrame,
} from './textFxEngine';
import {
  ensureTextFxUnlocked,
  getTextFxAdCount,
  isVipOrAdmin,
} from './textFxGate';

const QUICK_EMOJIS = ['🔥', '😂', '🎉', '✨', '👍', '❤️', '🐶', '💪'];
const COLOR_SWATCHES = ['#FF4D6D', '#3A86FF', '#07C160', '#FFD166', '#8338EC', '#111827', '#FFFFFF'];
const STROKE_SWATCHES = ['#FFFFFF', '#111827', '#0B132B', '#FF4D6D', '#3A86FF', '#FFD166', '#E9FFDB'];
const SHADOW_SWATCHES = ['rgba(0, 0, 0, 0.35)', '#FF2A85', '#00F5D4', '#70E000', '#3A86FF', '#FFD166', '#F15BB5'];
const BG_MODES = [
  { id: 'checker', label: '透明格' },
  { id: 'white', label: '白底' },
  { id: 'black', label: '黑底' },
];
const ALIGN_OPTIONS = [
  { id: 'left', label: '居左' },
  { id: 'center', label: '居中' },
  { id: 'right', label: '居右' },
];

Page({
  data: {
    themeStyle: '',
    navBarStyle: '',
    isDark: false,
    config: { ...DEFAULT_TEXT_FX_CONFIG },
    effects: TEXT_FX_EFFECTS,
    bgEffects: TEXT_FX_BG_EFFECTS,
    presets: TEXT_FX_PRESETS,
    sizePresets: TEXT_FX_SIZE_PRESETS,
    quickEmojis: QUICK_EMOJIS,
    colorSwatches: COLOR_SWATCHES,
    strokeSwatches: STROKE_SWATCHES,
    shadowSwatches: SHADOW_SWATCHES,
    bgModes: BG_MODES,
    alignOptions: ALIGN_OPTIONS,
    previewBg: 'checker',
    playing: true,
    activeEffectLabel: '果冻弹跳',
    previewBoxW: 220,
    previewBoxH: 220,
    inlineImages: [],
    staticCost: 2,
    animCost: 4,
    staticAdCount: 1,
    animAdCount: 2,
    bgDensityPct: 100,
    bgIntensityPct: 100,
    bgOpacityPct: 100,
  },

  onLoad(options = {}) {
    showShareMenu();
    applyThemeToPage(this);
    const patch = {};
    if (options.text) {
      try {
        patch.text = decodeURIComponent(options.text);
      } catch (e) {
        patch.text = options.text;
      }
    }
    if (options.effect) {
      patch.effectId = options.effect;
    }
    const nextConfig = { ...DEFAULT_TEXT_FX_CONFIG, ...patch };
    this._nextImgId = 1;
    this._inlineMap = {};
    this._inlineKey = '';
    this._pointer = { x: 0, y: 0, active: false };
    this._phase = 0;
    this._lastTs = 0;
    this._rafId = null;
    this._canvas = null;
    this._ctx = null;

    const staticCost = getTextFxStaticCost();
    const animCost = getTextFxAnimCost();
    const { navBarStyle } = getCustomNavMetrics();
    this.setData({
      themeStyle: getThemeStyle(),
      navBarStyle: navBarStyle || '',
      isDark: isDarkMode(),
      config: nextConfig,
      staticCost,
      animCost,
      staticAdCount: getTextFxAdCount(staticCost),
      animAdCount: getTextFxAdCount(animCost),
    });
    this.syncMeta(nextConfig);
  },

  onReady() {
    this.initCanvas();
  },

  onShow() {
    applyThemeToPage(this);
    const staticCost = getTextFxStaticCost();
    const animCost = getTextFxAnimCost();
    this.setData({
      themeStyle: getThemeStyle(),
      isDark: isDarkMode(),
      staticCost,
      animCost,
      staticAdCount: getTextFxAdCount(staticCost),
      animAdCount: getTextFxAdCount(animCost),
    });
    if (this.data.playing && this._canvas && !this._rafId) {
      this.startLoop();
    }
  },

  onHide() {
    this.stopLoop();
  },

  onUnload() {
    this.stopLoop();
  },

  onBack() {
    wx.navigateBack({ delta: 1 });
  },

  syncMeta(config) {
    const eff = TEXT_FX_EFFECTS.find((e) => e.id === config.effectId);
    const maxBox = 188;
    const scale = Math.min(maxBox / config.canvasWidth, maxBox / config.canvasHeight);
    const previewBoxW = Math.max(80, Math.round(config.canvasWidth * scale));
    const previewBoxH = Math.max(80, Math.round(config.canvasHeight * scale));
    this.setData({
      activeEffectLabel: (eff && eff.label) || config.effectId,
      previewBoxW,
      previewBoxH,
      bgDensityPct: Math.round((config.bgDensity != null ? config.bgDensity : 1) * 100),
      bgIntensityPct: Math.round((config.bgIntensity != null ? config.bgIntensity : 1) * 100),
      bgOpacityPct: Math.round((config.bgOpacity != null ? config.bgOpacity : 1) * 100),
    });
    if (this._canvas) {
      this._canvas.width = config.canvasWidth;
      this._canvas.height = config.canvasHeight;
    }
  },

  initCanvas() {
    wx.createSelectorQuery()
      .in(this)
      .select('#textFxCanvas')
      .fields({ node: true, size: true })
      .exec((res) => {
        const node = res && res[0] && res[0].node;
        if (!node) return;
        this._canvas = node;
        this._ctx = node.getContext('2d');
        node.width = this.data.config.canvasWidth;
        node.height = this.data.config.canvasHeight;
        this.startLoop();
      });
  },

  startLoop() {
    if (!this._canvas || !this._ctx) return;
    this.stopLoop();
    this._lastTs = Date.now();
    const tick = () => {
      if (!this._canvas || !this._ctx) return;
      const now = Date.now();
      const dt = now - this._lastTs;
      this._lastTs = now;
      if (this.data.playing) {
        const cycleMs = 2000 / Math.max(0.25, this.data.config.effectSpeed || 1);
        this._phase = (this._phase + dt / cycleMs) % 1;
      }
      renderTextFxFrame(this._ctx, this.data.config, {
        t: this._phase,
        elapsedMs: now,
        pointer: this._pointer,
        inlineImages: this._inlineMap,
        inlineImagesKey: this._inlineKey,
      });
      if (this.data.playing) {
        this._rafId = this._canvas.requestAnimationFrame(tick);
      } else {
        this._rafId = null;
      }
    };
    this._rafId = this._canvas.requestAnimationFrame(tick);
  },

  stopLoop() {
    if (this._rafId && this._canvas && this._canvas.cancelAnimationFrame) {
      this._canvas.cancelAnimationFrame(this._rafId);
    }
    this._rafId = null;
  },

  drawSingleFrame(t = this._phase) {
    if (!this._ctx) return;
    renderTextFxFrame(this._ctx, this.data.config, {
      t,
      pointer: this._pointer,
      inlineImages: this._inlineMap,
      inlineImagesKey: this._inlineKey,
    });
  },

  updateConfig(patch) {
    const next = { ...this.data.config, ...patch };
    this.setData({ config: next });
    this.syncMeta(next);
    if (!this.data.playing) {
      this.drawSingleFrame();
    }
  },

  onSelectBg(e) {
    this.setData({ previewBg: e.currentTarget.dataset.bg });
  },

  onTogglePlay() {
    const next = !this.data.playing;
    this.setData({ playing: next });
    if (next) this.startLoop();
    else this.stopLoop();
  },

  onCanvasTouchMove(e) {
    const touch = e.touches && e.touches[0];
    if (!touch) return;
    wx.createSelectorQuery()
      .in(this)
      .select('#textFxCanvas')
      .boundingClientRect((rect) => {
        if (!rect || !rect.width || !rect.height) return;
        this._pointer = {
          x: ((touch.clientX - rect.left) / rect.width) * this.data.config.canvasWidth,
          y: ((touch.clientY - rect.top) / rect.height) * this.data.config.canvasHeight,
          active: true,
        };
      })
      .exec();
  },

  onCanvasTouchEnd() {
    this._pointer = { ...this._pointer, active: false };
  },

  onApplyPreset(e) {
    const id = e.currentTarget.dataset.id;
    const hit = TEXT_FX_PRESETS.find((p) => p.id === id);
    if (!hit) return;
    const next = {
      ...DEFAULT_TEXT_FX_CONFIG,
      canvasWidth: this.data.config.canvasWidth,
      canvasHeight: this.data.config.canvasHeight,
      fontId: this.data.config.fontId,
      ...hit.patch,
    };
    this.setData({ config: next });
    this.syncMeta(next);
    if (!this.data.playing) {
      this.drawSingleFrame();
    }
  },

  onTextInput(e) {
    this.updateConfig({ text: e.detail.value });
  },

  onInsertEmoji(e) {
    const emoji = e.currentTarget.dataset.emoji || '';
    this.updateConfig({ text: `${this.data.config.text || ''}${emoji}` });
  },

  onInsertToken(e) {
    const token = e.currentTarget.dataset.token || '';
    this.updateConfig({ text: `${this.data.config.text || ''}${token}` });
  },

  async checkImageSecurity(filePath) {
    wx.showLoading({ title: '图片安全检测...', mask: true });
    try {
      let targetPath = filePath;
      try {
        const compressed = await new Promise((resolve, reject) => {
          wx.compressImage({
            src: filePath,
            quality: 45,
            success: resolve,
            fail: reject,
          });
        });
        if (compressed && compressed.tempFilePath) {
          targetPath = compressed.tempFilePath;
        }
      } catch (e) {
        /* 使用原路径回退 */
      }
      const base64 = wx.getFileSystemManager().readFileSync(targetPath, 'base64');
      const res = await callFunction('checkTextFxSecurity', {
        action: 'img',
        base64,
        contentType: 'image/jpeg',
      });
      if (!res || res.ok === false) {
        wx.showToast({
          title: (res && res.message) || '图片包含违规内容，请更换',
          icon: 'none',
        });
        return false;
      }
      return true;
    } catch (err) {
      wx.showToast({ title: '图片安全检测失败，请重试', icon: 'none' });
      return false;
    } finally {
      wx.hideLoading();
    }
  },

  async checkTextSecurity() {
    const cleanText = String(this.data.config.text || '')
      .replace(/\[(?:图|img)\d+\]/gi, '')
      .trim();
    if (!cleanText) return true;

    wx.showLoading({ title: '内容安全检测...', mask: true });
    try {
      const res = await callFunction('checkTextFxSecurity', {
        action: 'msg',
        content: cleanText,
      });
      if (!res || res.ok === false) {
        wx.showToast({
          title: (res && res.message) || '文字包含敏感内容，请修改',
          icon: 'none',
        });
        return false;
      }
      return true;
    } catch (err) {
      wx.showToast({ title: '内容安全检测失败，请重试', icon: 'none' });
      return false;
    } finally {
      wx.hideLoading();
    }
  },

  onInsertImage() {
    if (!isVipOrAdmin()) {
      wx.showModal({
        title: 'VIP 专享功能',
        content: '插入自定义图片与文字混排为 VIP 会员专享能力，是否前往开通？',
        confirmText: '去开通',
        cancelText: '取消',
        success: (res) => {
          if (res.confirm) wx.switchTab({ url: '/pages/my/index' });
        },
      });
      return;
    }

    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success: async (res) => {
        const file = res.tempFiles && res.tempFiles[0];
        if (!file || !this._canvas) return;
        const safe = await this.checkImageSecurity(file.tempFilePath);
        if (!safe) return;

        // 尝试按 GIF 动图拆帧
        let gifFrames = [];
        try {
          const buf = wx.getFileSystemManager().readFileSync(file.tempFilePath);
          if (buf && buf.byteLength) {
            gifFrames = decodeGifToFrames(buf);
          }
        } catch (e) {
          gifFrames = [];
        }

        if (gifFrames.length > 1) {
          const id = String(this._nextImgId);
          this._nextImgId += 1;
          this._inlineMap[id] = {
            frames: gifFrames,
            totalDurationMs: gifFrames.reduce((s, f) => s + f.delayMs, 0),
          };
          const list = [
            ...this.data.inlineImages,
            { id, path: file.tempFilePath },
          ];
          this._inlineKey = list.map((i) => `${i.id}:${i.path}`).join('|');
          this.setData({ inlineImages: list });
          this.updateConfig({ text: `${this.data.config.text || ''}[图${id}]` });
          return;
        }

        const img = this._canvas.createImage();
        img.onload = () => {
          const id = String(this._nextImgId);
          this._nextImgId += 1;
          this._inlineMap[id] = {
            image: img,
            width: img.width || 100,
            height: img.height || 100,
          };
          const list = [
            ...this.data.inlineImages,
            { id, path: file.tempFilePath },
          ];
          this._inlineKey = list.map((i) => `${i.id}:${i.path}`).join('|');
          this.setData({ inlineImages: list });
          this.updateConfig({ text: `${this.data.config.text || ''}[图${id}]` });
        };
        img.src = file.tempFilePath;
      },
    });
  },

  onRemoveInlineImage(e) {
    const id = String(e.currentTarget.dataset.id || '');
    delete this._inlineMap[id];
    const list = this.data.inlineImages.filter((item) => item.id !== id);
    this._inlineKey = list.map((i) => `${i.id}:${i.path}`).join('|');
    const re = new RegExp(`\\[(?:图|img)${id}\\]`, 'gi');
    this.setData({ inlineImages: list });
    this.updateConfig({ text: String(this.data.config.text || '').replace(re, '') });
  },

  onSelectEffect(e) {
    this.updateConfig({ effectId: e.currentTarget.dataset.id });
  },

  onSelectBgEffect(e) {
    this.updateConfig({ bgEffectId: e.currentTarget.dataset.id });
  },

  onBgDensityChange(e) {
    this.updateConfig({ bgDensity: Number(e.detail.value) / 100 });
  },

  onBgIntensityChange(e) {
    this.updateConfig({ bgIntensity: Number(e.detail.value) / 100 });
  },

  onBgOpacityChange(e) {
    this.updateConfig({ bgOpacity: Number(e.detail.value) / 100 });
  },

  onFontSizeChange(e) {
    this.updateConfig({ fontSize: Number(e.detail.value) || 96 });
  },

  onSelectColor(e) {
    this.updateConfig({ color: e.currentTarget.dataset.color, fillMode: 'solid' });
  },

  onToggleStroke(e) {
    this.updateConfig({ strokeEnabled: !!e.detail.value });
  },

  onSelectStrokeColor(e) {
    this.updateConfig({ strokeColor: e.currentTarget.dataset.color });
  },

  onToggleShadow(e) {
    this.updateConfig({ shadowEnabled: !!e.detail.value });
  },

  onSelectShadowColor(e) {
    this.updateConfig({ shadowColor: e.currentTarget.dataset.color });
  },

  onSelectSize(e) {
    const w = Number(e.currentTarget.dataset.w);
    const h = Number(e.currentTarget.dataset.h);
    if (w && h) this.updateConfig({ canvasWidth: w, canvasHeight: h });
  },

  onSelectAlign(e) {
    this.updateConfig({ align: e.currentTarget.dataset.align });
  },

  presentExportedFile(filePath) {
    wx.saveImageToPhotosAlbum({
      filePath,
      success: () => {
        wx.showToast({ title: '已保存到相册', icon: 'success' });
      },
      fail: (err) => {
        const msg = String((err && err.errMsg) || '');
        if (/auth deny|authorize/i.test(msg)) {
          wx.showModal({
            title: '需要相册权限',
            content: '请在设置中开启「保存到相册」权限后重试',
            confirmText: '去设置',
            success: (r) => {
              if (r.confirm) wx.openSetting();
            },
          });
        } else if (!/cancel/i.test(msg)) {
          wx.showToast({ title: '保存失败，请重试', icon: 'none' });
        }
      },
    });
  },

  async onExportStatic() {
    if (!String(this.data.config.text || '').trim()) {
      wx.showToast({ title: '请先输入文字', icon: 'none' });
      return;
    }

    const safe = await this.checkTextSecurity();
    if (!safe) return;

    const formatIdx = await new Promise((resolve) => {
      wx.showActionSheet({
        itemList: ['导出 PNG 静图', '导出静态 GIF'],
        success: (r) => resolve(r.tapIndex),
        fail: () => resolve(-1),
      });
    });
    if (formatIdx < 0) return;

    const ok = await ensureTextFxUnlocked({ page: this, animated: false });
    if (!ok) return;

    const { canvasWidth: w, canvasHeight: h } = this.data.config;
    const off = wx.createOffscreenCanvas({ type: '2d', width: w, height: h });
    const octx = off.getContext('2d');
    renderTextFxFrame(octx, this.data.config, {
      t: this._phase,
      inlineImages: this._inlineMap,
      inlineImagesKey: this._inlineKey,
    });

    if (formatIdx === 0) {
      wx.canvasToTempFilePath({
        canvas: off,
        fileType: 'png',
        success: (res) => this.presentExportedFile(res.tempFilePath),
        fail: () => wx.showToast({ title: 'PNG 导出失败', icon: 'none' }),
      });
      return;
    }

    wx.showLoading({ title: '编码静态 GIF...', mask: true });
    try {
      const rgba = new Uint8Array(octx.getImageData(0, 0, w, h).data);
      const bytes = await encodeGifski({
        frames: [rgba, rgba],
        width: w,
        height: h,
        frameDurations: [100, 100],
        quality: 100,
        repeat: 0,
      });
      const outPath = `${wx.env.USER_DATA_PATH}/text_fx_static_${Date.now()}.gif`;
      wx.getFileSystemManager().writeFileSync(outPath, bytes.buffer);
      wx.hideLoading();
      this.presentExportedFile(outPath);
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: (err && err.message) || 'GIF 导出失败', icon: 'none' });
    }
  },

  async onExportAnim() {
    if (!String(this.data.config.text || '').trim()) {
      wx.showToast({ title: '请先输入文字', icon: 'none' });
      return;
    }

    const safe = await this.checkTextSecurity();
    if (!safe) return;

    const ok = await ensureTextFxUnlocked({ page: this, animated: true });
    if (!ok) return;

    wx.showLoading({ title: '生成动图中...', mask: true });
    try {
      const { canvasWidth: w, canvasHeight: h } = this.data.config;
      const fps = 15;
      const durationMs = 2000;
      const frameCount = Math.max(2, Math.round((durationMs / 1000) * fps));
      const delayMs = Math.round(durationMs / frameCount);

      const off = wx.createOffscreenCanvas({ type: '2d', width: w, height: h });
      const octx = off.getContext('2d');
      const frames = [];
      const frameDurations = [];

      for (let i = 0; i < frameCount; i += 1) {
        const t = i / frameCount;
        renderTextFxFrame(octx, this.data.config, {
          t,
          elapsedMs: t * durationMs,
          inlineImages: this._inlineMap,
          inlineImagesKey: this._inlineKey,
        });
        frames.push(new Uint8Array(octx.getImageData(0, 0, w, h).data));
        frameDurations.push(delayMs);
      }

      const bytes = await encodeGifski({
        frames,
        width: w,
        height: h,
        frameDurations,
        quality: 100,
        repeat: 0,
      });
      const outPath = `${wx.env.USER_DATA_PATH}/text_fx_${Date.now()}.gif`;
      wx.getFileSystemManager().writeFileSync(outPath, bytes.buffer);
      wx.hideLoading();
      this.presentExportedFile(outPath);
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: (err && err.message) || '动图导出失败', icon: 'none' });
    }
  },

  onShareAppMessage() {
    const cfg = this.data.config || {};
    const text = String(cfg.text || '').trim();
    const effect = String(cfg.effectId || '').trim();
    const query = [
      text && text.length <= 24 ? `text=${encodeURIComponent(text)}` : '',
      effect ? `effect=${encodeURIComponent(effect)}` : '',
    ]
      .filter(Boolean)
      .join('&');
    return shareAppMessage({
      title: '文字表情 · 输入文字生成动态表情 GIF',
      path: query
        ? `/pages/tools/text-fx/index?${query}`
        : '/pages/tools/text-fx/index',
    });
  },

  onShareTimeline() {
    return shareTimeline({
      title: '文字表情 · 输入文字生成动态表情 GIF',
    });
  },

  onAddToFavorites() {
    const cfg = this.data.config || {};
    const text = String(cfg.text || '').trim();
    const effect = String(cfg.effectId || '').trim();
    const query = [
      text && text.length <= 24 ? `text=${encodeURIComponent(text)}` : '',
      effect ? `effect=${encodeURIComponent(effect)}` : '',
    ]
      .filter(Boolean)
      .join('&');
    return addToFavorites({
      title: '文字表情 · 趣图铺子',
      query,
    });
  },
});
