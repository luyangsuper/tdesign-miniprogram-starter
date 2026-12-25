import { callFunction } from '~/utils/cloud';
import { getCachedEntitlement, setCachedEntitlement } from '~/utils/entitlement';
import { getThemeStyle } from '~/utils/theme';
import {
  buildAlphaMaskCanvas,
  buildTextureField,
  loadOffscreenImage,
  renderTemplateToDataUrl,
} from '~/utils/textTemplateRender';
import { encodeTemplateFramesToGif } from '~/utils/textTemplateGif';

function downloadToLocal(url) {
  return new Promise((resolve, reject) => {
    if (!url) return resolve('');
    wx.downloadFile({
      url,
      success: (res) => {
        if (res.statusCode === 200 && res.tempFilePath) {
          resolve(res.tempFilePath);
        } else {
          reject(new Error(`下载失败(${res.statusCode})`));
        }
      },
      fail: (err) => reject(err || new Error('下载资源失败')),
    });
  });
}

function writeDataUrlToTempFile(dataUrl) {
  const base64 = String(dataUrl || '').replace(/^data:image\/png;base64,/, '');
  const path = `${wx.env.USER_DATA_PATH}/text-tpl-${Date.now()}.png`;
  wx.getFileSystemManager().writeFileSync(path, base64, 'base64');
  return path;
}

function writeGifBytesToTempFile(bytes) {
  const path = `${wx.env.USER_DATA_PATH}/text-tpl-${Date.now()}.gif`;
  const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  wx.getFileSystemManager().writeFileSync(path, buf);
  return path;
}

Component({
  properties: {
    visible: {
      type: Boolean,
      value: false,
    },
    packId: {
      type: String,
      value: '',
    },
    /** 'static' | 'anim' */
    variant: {
      type: String,
      value: 'static',
    },
    /** 当前合集中所有可改字槽位的下标列表，例如 [0, 2, 5] */
    editableIndices: {
      type: Array,
      value: [],
    },
    /** 打开弹窗时默认选中的槽位下标 */
    initialIndex: {
      type: Number,
      value: 0,
    },
    /** 外部带入的预填文字（如首页搜索词） */
    initialText: {
      type: String,
      value: '',
    },
    /** 当前合集单张静态保存所需积分（由详情页按合集定价传入，最终以服务端扣费为准） */
    unitCost: {
      type: Number,
      value: 0,
    },
  },

  data: {
    themeStyle: '',
    cursor: 0,
    loading: false,
    error: '',
    rendering: false,
    exporting: false,
    exportText: '',
    inspireBusy: false,
    inspireUsed: false,
    isVip: false,
    previewUrl: '',
    slots: [],
  },

  lifetimes: {
    attached() {
      this._cache = Object.create(null);
      this._activeSlotIndex = -1;
      this._activeVariant = 'static';
      this._reqSeq = 0;
      this._renderTimer = null;
      this._animTimer = null;
      this._animFrame = 0;
      this._touchStartX = 0;
      this._touchStartY = 0;
      this.setData({ themeStyle: getThemeStyle() });
    },
    detached() {
      if (this._renderTimer) {
        clearTimeout(this._renderTimer);
        this._renderTimer = null;
      }
      this.stopAnimLoop();
    },
  },

  observers: {
    'visible, packId, variant, initialIndex, editableIndices': function (visible, packId, variant, initialIndex, editableIndices) {
      if (!visible) return;
      const list = Array.isArray(editableIndices) ? editableIndices : [];
      if (!packId || !list.length) return;
      const v = variant === 'anim' ? 'anim' : 'static';
      const found = list.indexOf(Number(initialIndex));
      const nextCursor = found >= 0 ? found : 0;
      const targetSlotIndex = Number(list[nextCursor]);
      const cacheKey = `${packId}:${v}:${targetSlotIndex}`;
      // 仅在刚打开或切换到新合集/变体/初始槽位时加载，避免输入框输入时触发重刷
      if (this._lastOpenKey === cacheKey) return;
      this._lastOpenKey = cacheKey;
      const ent = getCachedEntitlement();
      this.setData({
        themeStyle: getThemeStyle(),
        cursor: nextCursor,
        isVip: !!(ent && ent.isVip),
      });
      this.loadSlot(targetSlotIndex);
    },
  },

  methods: {
    noop() {},

    stopAnimLoop() {
      if (this._animTimer) {
        clearInterval(this._animTimer);
        this._animTimer = null;
      }
    },

    onClose() {
      this._lastOpenKey = '';
      if (this._renderTimer) {
        clearTimeout(this._renderTimer);
        this._renderTimer = null;
      }
      this.stopAnimLoop();
      this.triggerEvent('close');
    },

    onPrevSlot() {
      const list = this.data.editableIndices || [];
      if (this.data.cursor <= 0 || !list.length) return;
      const nextCursor = this.data.cursor - 1;
      const idx = Number(list[nextCursor]);
      const v = this.data.variant === 'anim' ? 'anim' : 'static';
      this._lastOpenKey = `${this.data.packId}:${v}:${idx}`;
      this.setData({ cursor: nextCursor });
      this.loadSlot(idx);
    },

    onNextSlot() {
      const list = this.data.editableIndices || [];
      if (this.data.cursor >= list.length - 1 || !list.length) return;
      const nextCursor = this.data.cursor + 1;
      const idx = Number(list[nextCursor]);
      const v = this.data.variant === 'anim' ? 'anim' : 'static';
      this._lastOpenKey = `${this.data.packId}:${v}:${idx}`;
      this.setData({ cursor: nextCursor });
      this.loadSlot(idx);
    },

    onPreviewTouchStart(e) {
      const t = e.touches && e.touches[0];
      if (!t) return;
      this._touchStartX = t.clientX;
      this._touchStartY = t.clientY;
    },

    onPreviewTouchEnd(e) {
      const t = e.changedTouches && e.changedTouches[0];
      if (!t) return;
      const dx = t.clientX - this._touchStartX;
      const dy = t.clientY - this._touchStartY;
      if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
      if (dx < 0) this.onNextSlot();
      else this.onPrevSlot();
    },

    onRetry() {
      if (this._activeSlotIndex >= 0) {
        this.loadSlot(this._activeSlotIndex, true);
      }
    },

    buildSlotsView(tpl, valuesMap, aiSuggestionsMap) {
      return (tpl.textSlots || []).map((s, idx) => {
        const maxLength = Math.max(1, Number(s.maxLength) || 20);
        const seen = Object.create(null);
        const presets = [];
        if (Array.isArray(s.presets)) {
          for (let i = 0; i < s.presets.length; i++) {
            const text = String(s.presets[i] || '').trim().slice(0, maxLength);
            if (!text || seen[text]) continue;
            seen[text] = true;
            presets.push(text);
            if (presets.length >= 12) break;
          }
        }
        const aiPresets =
          aiSuggestionsMap && Array.isArray(aiSuggestionsMap[s.id])
            ? aiSuggestionsMap[s.id]
            : [];
        return {
          id: s.id,
          label: s.label || `文字 ${idx + 1}`,
          maxLength,
          defaultText: String(s.defaultText || ''),
          presets,
          aiPresets,
          value:
            valuesMap && Object.prototype.hasOwnProperty.call(valuesMap, s.id)
              ? valuesMap[s.id]
              : String(s.defaultText || ''),
        };
      });
    },

    async loadSlot(slotIndex, forceReload = false) {
      this.stopAnimLoop();
      const v = this.data.variant === 'anim' ? 'anim' : 'static';
      this._activeSlotIndex = slotIndex;
      this._activeVariant = v;
      const key = `${this.data.packId}:${v}:${slotIndex}`;
      const seq = ++this._reqSeq;

      const ent = getCachedEntitlement();
      const cached = !forceReload && this._cache[key];
      if (cached) {
        const presetText = String(this.data.initialText || '').trim();
        if (presetText && Array.isArray(cached.template.textSlots) && cached.template.textSlots.length) {
          const first = cached.template.textSlots[0];
          const maxLen = Math.max(1, Number(first.maxLength) || 20);
          cached.values[first.id] = presetText.slice(0, maxLen);
        }
        this.setData({
          loading: false,
          error: '',
          isVip: !!(ent && ent.isVip),
          inspireUsed: !!cached.inspireUsed,
          slots: this.buildSlotsView(cached.template, cached.values, cached.aiSuggestions),
        });
        this.renderNow(false);
        return;
      }

      this.setData({ loading: true, error: '', previewUrl: '' });
      try {
        // 注意：utils/cloud.js 的 callFunction 返回完整 result（{ ok, data }），模板在 res.data 内
        const res = await callFunction('getPackDetail', {
          action: 'resolveTemplateUrls',
          packId: this.data.packId,
          index: slotIndex,
          variant: v,
        });
        if (seq !== this._reqSeq) return;

        const payload = (res && res.data) || res || {};
        const tpl = payload.template;
        if (!tpl || !payload.bgUrl) {
          throw new Error('该表情未配置可用改字模板');
        }

        const [bgLocal, fgLocal, maskLocal] = await Promise.all([
          downloadToLocal(payload.bgUrl),
          payload.fgUrl ? downloadToLocal(payload.fgUrl).catch(() => '') : Promise.resolve(''),
          payload.maskUrl ? downloadToLocal(payload.maskUrl).catch(() => '') : Promise.resolve(''),
        ]);
        if (seq !== this._reqSeq) return;

        const outW = (tpl.canvas && tpl.canvas.width) || 512;
        const outH = (tpl.canvas && tpl.canvas.height) || 512;
        const loaderCanvas = wx.createOffscreenCanvas({ type: '2d', width: outW, height: outH });

        const bgImg = await loadOffscreenImage(loaderCanvas, bgLocal);
        const fgImg = fgLocal ? await loadOffscreenImage(loaderCanvas, fgLocal).catch(() => null) : null;
        const maskImg = maskLocal ? await loadOffscreenImage(loaderCanvas, maskLocal).catch(() => null) : null;
        if (seq !== this._reqSeq) return;

        let frameImgs = [];
        if (v === 'anim' && Array.isArray(payload.frameUrls) && payload.frameUrls.length) {
          const urls = payload.frameUrls;
          const loaded = new Array(urls.length).fill(null);
          const concurrency = 4;
          for (let i = 0; i < urls.length; i += concurrency) {
            const batch = urls.slice(i, i + concurrency);
            const imgs = await Promise.all(
              batch.map((u) =>
                downloadToLocal(u)
                  .then((p) => (p ? loadOffscreenImage(loaderCanvas, p) : null))
                  .catch(() => null),
              ),
            );
            if (seq !== this._reqSeq) return;
            for (let j = 0; j < imgs.length; j++) {
              loaded[i + j] = imgs[j];
            }
          }
          frameImgs = loaded.filter(Boolean);
        }

        const values = {};
        const presetText = String(this.data.initialText || '').trim();
        (tpl.textSlots || []).forEach((s, i) => {
          const maxLen = Math.max(1, Number(s.maxLength) || 20);
          values[s.id] =
            i === 0 && presetText
              ? presetText.slice(0, maxLen)
              : String(s.defaultText || '');
        });

        const entry = {
          variant: v,
          template: tpl,
          bgImg,
          fgImg,
          frameImgs,
          fps: Number(payload.fps) > 0 ? Number(payload.fps) : 10,
          gifPlaybackSpeed: Number(payload.gifPlaybackSpeed) > 0 ? Number(payload.gifPlaybackSpeed) : 1,
          renderedFrames: [],
          renderedKey: '',
          alphaMask: maskImg && tpl.useMaskClip ? buildAlphaMaskCanvas(maskImg, outW, outH) : null,
          textureField: (tpl.textSlots || []).some((s) => s.style && s.style.textureBlend > 0.005)
            ? buildTextureField(bgImg, outW, outH)
            : null,
          values,
          aiSuggestions: Object.create(null),
          inspireUsed: false,
        };
        this._cache[key] = entry;

        this.setData({
          loading: false,
          error: '',
          isVip: !!(ent && ent.isVip),
          inspireUsed: false,
          slots: this.buildSlotsView(tpl, values, entry.aiSuggestions),
        });
        this.renderNow(false);
      } catch (err) {
        if (seq !== this._reqSeq) return;
        this.setData({
          loading: false,
          error: (err && err.message) || '加载改字模板失败',
        });
      }
    },

    getActiveEntry() {
      const v = this._activeVariant || (this.data.variant === 'anim' ? 'anim' : 'static');
      const key = `${this.data.packId}:${v}:${this._activeSlotIndex}`;
      return this._cache[key] || null;
    },

    startAnimLoop(entry, w, h) {
      this.stopAnimLoop();
      if (!entry || entry.variant !== 'anim' || !entry.frameImgs || entry.frameImgs.length < 2) {
        return;
      }
      const reqKey = `${this.data.packId}:${entry.variant}:${this._activeSlotIndex}`;
      const valuesSig = JSON.stringify(entry.values || {});
      if (entry.renderedKey !== valuesSig) {
        entry.renderedFrames = new Array(entry.frameImgs.length).fill('');
        entry.renderedKey = valuesSig;
      }
      this._animFrame = 0;
      const speed = Math.max(0.25, Math.min(4, entry.gifPlaybackSpeed || 1));
      const fps = Math.max(1, Math.min(24, entry.fps || 10));
      const intervalMs = Math.max(80, Math.round(1000 / (fps * speed)));

      this._animTimer = setInterval(() => {
        if (!this.data.visible) {
          this.stopAnimLoop();
          return;
        }
        const curKey = `${this.data.packId}:${this._activeVariant}:${this._activeSlotIndex}`;
        if (curKey !== reqKey) {
          this.stopAnimLoop();
          return;
        }
        const idx = this._animFrame % entry.frameImgs.length;
        this._animFrame = (idx + 1) % entry.frameImgs.length;
        let dataUrl = entry.renderedFrames[idx];
        if (!dataUrl) {
          try {
            dataUrl = renderTemplateToDataUrl({
              template: entry.template,
              bgImage: entry.frameImgs[idx],
              fgImage: entry.fgImg,
              alphaMaskCanvas: entry.alphaMask,
              textureField: entry.textureField,
              values: entry.values,
              colorOverride: '',
              fontScale: 1,
              strokeEnabled: null,
              watermark: true,
              watermarkText: '趣图铺子 · 预览',
              frameIndex: idx + 1,
              width: w,
              height: h,
            });
            entry.renderedFrames[idx] = dataUrl;
          } catch (err) {
            return;
          }
        }
        this.setData({ previewUrl: dataUrl });
      }, intervalMs);
    },

    scheduleRender() {
      if (this._renderTimer) clearTimeout(this._renderTimer);
      this.setData({ rendering: true });
      this._renderTimer = setTimeout(() => {
        this._renderTimer = null;
        this.renderNow(false);
      }, 120);
    },

    renderNow(fullRes) {
      const entry = this.getActiveEntry();
      if (!entry) return '';
      try {
        const refW = (entry.template.canvas && entry.template.canvas.width) || 512;
        const refH = (entry.template.canvas && entry.template.canvas.height) || 512;
        const maxEdge = fullRes ? refW : Math.min(refW, entry.variant === 'anim' ? 420 : 600);
        const ratio = maxEdge / Math.max(1, refW);
        const w = Math.max(64, Math.round(refW * ratio));
        const h = Math.max(64, Math.round(refH * ratio));
        const isAnim = entry.variant === 'anim' && entry.frameImgs && entry.frameImgs.length > 0;
        const firstBg = isAnim ? entry.frameImgs[0] : entry.bgImg;

        const dataUrl = renderTemplateToDataUrl({
          template: entry.template,
          bgImage: firstBg,
          fgImage: entry.fgImg,
          alphaMaskCanvas: entry.alphaMask,
          textureField: entry.textureField,
          values: entry.values,
          colorOverride: '',
          fontScale: 1,
          strokeEnabled: null,
          watermark: !fullRes,
          watermarkText: '趣图铺子 · 预览',
          frameIndex: isAnim ? 1 : 0,
          width: w,
          height: h,
        });
        this.setData({ previewUrl: dataUrl, rendering: false });
        if (!fullRes && isAnim && entry.frameImgs.length > 1) {
          const valuesSig = JSON.stringify(entry.values || {});
          entry.renderedKey = valuesSig;
          entry.renderedFrames = new Array(entry.frameImgs.length).fill('');
          entry.renderedFrames[0] = dataUrl;
          this.startAnimLoop(entry, w, h);
        } else if (!fullRes) {
          this.stopAnimLoop();
        }
        return dataUrl;
      } catch (err) {
        console.error('[text-template-sheet] render error', err);
        this.setData({ rendering: false });
        wx.showToast({ title: '渲染失败', icon: 'none' });
        return '';
      }
    },

    onSlotInput(e) {
      const entry = this.getActiveEntry();
      if (!entry) return;
      const id = e.currentTarget.dataset.id;
      const value = String((e.detail && e.detail.value) || '');
      entry.values[id] = value;
      const slots = this.data.slots.map((s) => (s.id === id ? { ...s, value } : s));
      this.setData({ slots });
      this.scheduleRender();
    },

    onPickPreset(e) {
      const entry = this.getActiveEntry();
      if (!entry) return;
      const id = e.currentTarget.dataset.id;
      const value = String(e.currentTarget.dataset.text || '');
      entry.values[id] = value;
      const slots = this.data.slots.map((s) => (s.id === id ? { ...s, value } : s));
      this.setData({ slots });
      this.renderNow(false);
    },

    async onAiSuggest(e) {
      const entry = this.getActiveEntry();
      if (!entry || this.data.inspireBusy) return;
      const ent = getCachedEntitlement();
      const isVip = !!(ent && ent.isVip);
      if (isVip !== this.data.isVip) this.setData({ isVip });
      if (!isVip) {
        wx.showToast({ title: '该功能仅限会员使用', icon: 'none' });
        return;
      }
      if (entry.inspireUsed) {
        wx.showToast({ title: '该表情包已推荐过文案（仅限一次）', icon: 'none' });
        return;
      }
      const id = String(e.currentTarget.dataset.id || '');
      const slot = this.data.slots.find((s) => s.id === id);
      if (!slot) return;

      const reqKey = `${this.data.packId}:${this._activeVariant}:${this._activeSlotIndex}`;
      this.setData({ inspireBusy: true });
      try {
        const res = await callFunction(
          'generatePackCopy',
          {
            action: 'suggestTemplateText',
            packId: this.data.packId,
            index: this._activeSlotIndex,
            label: slot.label,
            defaultText: slot.defaultText,
            currentText: slot.value,
            maxLength: slot.maxLength,
            presets: slot.presets || [],
            count: 5,
          },
          { timeout: 25000 },
        );
        const payload = (res && res.data) || res || {};
        const list = Array.isArray(payload.suggestions) ? payload.suggestions : [];
        if (payload.used || payload.alreadyUsed) {
          entry.inspireUsed = true;
        }
        if (list.length) {
          if (!entry.aiSuggestions) entry.aiSuggestions = Object.create(null);
          entry.aiSuggestions[id] = list;
        }
        if (`${this.data.packId}:${this._activeVariant}:${this._activeSlotIndex}` === reqKey) {
          const slots = list.length
            ? this.data.slots.map((s) => (s.id === id ? { ...s, aiPresets: list } : s))
            : this.data.slots;
          this.setData({
            slots,
            inspireUsed: !!entry.inspireUsed,
          });
        }
        if (payload.alreadyUsed) {
          wx.showToast({ title: '该表情包已推荐过文案（仅限一次）', icon: 'none' });
        } else if (list.length) {
          wx.showToast({ title: `已推荐 ${list.length} 条文案`, icon: 'none' });
        } else {
          wx.showToast({ title: '暂未找到合适文案，请稍后重试', icon: 'none' });
        }
      } catch (err) {
        wx.showToast({
          title: (err && err.message) || '文案推荐失败，请稍后重试',
          icon: 'none',
        });
      } finally {
        this.setData({ inspireBusy: false });
      }
    },

    onResetDefault() {
      const entry = this.getActiveEntry();
      if (!entry) return;
      const values = {};
      const slots = this.data.slots.map((s) => {
        values[s.id] = s.defaultText;
        return { ...s, value: s.defaultText };
      });
      entry.values = values;
      this.setData({ slots });
      this.renderNow(false);
    },

    getSaveHud() {
      return this.selectComponent('#saveHud');
    },

    async buildExportTempPath(hud) {
      const entry = this.getActiveEntry();
      if (!entry) throw new Error('模板尚未就绪');
      const joined = Object.values(entry.values || {})
        .map((s) => String(s || '').trim())
        .filter(Boolean)
        .join(' ');
      if (joined) {
        if (hud) hud.update({ percent: 12, subtitle: '校验内容安全…', indeterminate: true });
        await callFunction('checkTextFxSecurity', { action: 'msg', content: joined });
      }
      if (entry.variant === 'anim' && entry.frameImgs && entry.frameImgs.length > 0) {
        this.stopAnimLoop();
        const total = entry.frameImgs.length;
        this.setData({ exportText: `合成动图 0/${total}…` });
        if (hud) {
          hud.update({
            percent: 16,
            subtitle: `合成动图中 0/${total}…`,
            indeterminate: false,
          });
        }
        const bytes = await encodeTemplateFramesToGif({
          template: entry.template,
          frameImgs: entry.frameImgs,
          fgImg: entry.fgImg,
          alphaMaskCanvas: entry.alphaMask,
          textureField: entry.textureField,
          values: entry.values,
          fps: entry.fps,
          gifPlaybackSpeed: entry.gifPlaybackSpeed,
          maxEdge: 480,
          onProgress: (done, all) => {
            const pct = Math.round(16 + (done / Math.max(1, all)) * 64);
            this.setData({ exportText: `合成动图 ${done}/${all}…` });
            if (hud) {
              hud.update({
                percent: pct,
                subtitle: `合成动图中 ${done}/${all}…`,
                indeterminate: false,
              });
            }
          },
        });
        this.setData({ exportText: '保存中…' });
        return writeGifBytesToTempFile(bytes);
      }
      if (hud) hud.update({ percent: 48, subtitle: '生成高清图片…', indeterminate: false });
      const hdUrl = this.renderNow(true);
      if (!hdUrl) throw new Error('图片生成失败');
      return writeDataUrlToTempFile(hdUrl);
    },

    async onSaveAlbum() {
      if (this.data.exporting) return;
      const isAnim = this._activeVariant === 'anim' || this.data.variant === 'anim';
      const hud = this.getSaveHud();
      this.setData({ exporting: true, exportText: isAnim ? '准备合成…' : '保存中…' });
      if (hud) {
        hud.start({
          title: isAnim ? '正在保存动图' : '正在保存原图',
          subtitle: '准备中…',
          thumb: this.data.previewUrl || '',
          percent: 8,
          indeterminate: true,
        });
      }
      let charge = null;
      try {
        // 1. 先过内容安全并生成高清无水印临时文件（审核不通过不扣积分）
        const filePath = await this.buildExportTempPath(hud);

        // 2. 走云端统一计价扣费（读取合集配置的 costStatic / costAnim / 默认单价 / 限时价 / 会员额度）
        if (hud) hud.update({ percent: 84, subtitle: '核验积分…', indeterminate: false });
        const chargeRes = await callFunction('getEmojiDownload', {
          action: 'chargeTemplate',
          packId: this.data.packId,
          index: this._activeSlotIndex,
          variant: this._activeVariant || 'static',
        });
        charge = (chargeRes && chargeRes.data) || chargeRes || {};
        if (charge.entitlement) {
          setCachedEntitlement(charge.entitlement);
          this.triggerEvent('entitlementchange', { entitlement: charge.entitlement });
        }

        // 3. 保存到相册；若用户取消或无权限失败，原路退回已扣积分
        if (hud) hud.update({ percent: 94, subtitle: '写入系统相册…', indeterminate: false });
        await new Promise((resolve, reject) => {
          wx.saveImageToPhotosAlbum({
            filePath,
            success: () => resolve(),
            fail: (err) => reject(err),
          });
        });

        const kind = isAnim ? '动态' : '静态';
        const fromVip = Math.max(0, Number(charge.fromVip) || 0);
        const fromPoints = Math.max(0, Number(charge.fromPoints) || 0);
        const cost = Math.max(0, Number(charge.cost) || fromVip + fromPoints);
        let tip = `已保存${kind}到相册`;
        if (charge.grantType === 'mixed' || (fromVip && fromPoints)) {
          tip = `已保存${kind}（额度 -${fromVip} 积分 · 购买积分 -${fromPoints}）`;
        } else if (charge.grantType === 'vip' || fromVip) {
          tip = `已保存${kind}（本月额度 -${fromVip || cost} 积分）`;
        } else if (charge.grantType === 'points' || fromPoints) {
          tip = `已保存${kind}（-${fromPoints || cost} 积分）`;
        }
        if (hud) {
          hud.succeed({
            title: '已保存到相册',
            subtitle: tip,
          });
        } else {
          wx.showToast({ title: tip, icon: 'success' });
        }
        this.triggerEvent('saved', { stat: charge });
      } catch (err) {
        const msg = (err && (err.errMsg || err.message)) || '';
        const code = err && err.code;
        if (charge && (charge.fromVip > 0 || charge.fromPoints > 0)) {
          try {
            const refundRes = await callFunction('getEmojiDownload', {
              action: 'refund',
              packId: this.data.packId,
              fromVip: charge.fromVip || 0,
              fromPoints: charge.fromPoints || 0,
            });
            const ent = (refundRes && refundRes.entitlement) || (refundRes && refundRes.data && refundRes.data.entitlement);
            if (ent) {
              setCachedEntitlement(ent);
              this.triggerEvent('entitlementchange', { entitlement: ent });
            }
          } catch (refundErr) {
            console.error('[text-template-sheet] refund failed', refundErr);
          }
        }
        if (code === 'NO_GRANT') {
          if (hud) hud.hide();
          this.triggerEvent('entitlementchange');
          wx.showToast({ title: msg || '积分不足', icon: 'none' });
          return;
        }
        if (/cancel/i.test(msg)) {
          if (hud) hud.hide();
          return;
        }
        if (/auth deny/i.test(msg)) {
          if (hud) hud.hide();
          wx.showModal({
            title: '需要相册权限',
            content: '请在设置中允许保存到相册后重试（本次积分已退回）',
            confirmText: '去设置',
            success: (r) => {
              if (r.confirm) wx.openSetting();
            },
          });
          return;
        }
        if (hud) {
          hud.fail({
            title: '保存失败',
            subtitle: (err && err.message) || '请稍后重试',
          });
        } else {
          wx.showToast({ title: (err && err.message) || '保存失败', icon: 'none' });
        }
      } finally {
        this.setData({ exporting: false, exportText: '' });
        if (this.data.visible && (this._activeVariant === 'anim' || this.data.variant === 'anim')) {
          this.renderNow(false);
        }
      }
    },
  },
});
