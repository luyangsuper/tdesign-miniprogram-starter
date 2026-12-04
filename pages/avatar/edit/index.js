import { callFunction, uploadFile } from '~/utils/cloud';
import {
  getOpenId,
  resolveIsAdmin,
  isPreviewAsUser,
  getUserProfile,
  applyLoginResult,
} from '~/utils/auth';
import {
  getCachedEntitlement,
  setCachedEntitlement,
  spendablePoints,
} from '~/utils/entitlement';
import { resolvePixabotParams } from '~/utils/avatar';
import {
  buildCategoryTabs,
  buildPartOptions,
  decodeId,
  encodeCombo,
  HUE_PRESETS,
  isValidId,
  loadLastPixabot,
  normalizePalette,
  parsePixabotIdFromFileID,
  randomCombo,
  randomPalette,
  saveLastPixabot,
} from '../utils/pixabotParts';
import {
  PIXABOT_EXPORT_SIZE,
  renderPixabotGif,
  renderPixabotPng,
  resolvePixabotRenderSize,
} from '../utils/pixabotRender';
import { getCustomNavMetrics } from '~/utils/systemInfo';
import { applyThemeToPage, getThemeStyle } from '~/utils/theme';

Page({
  data: {
    themeStyle: '',
    navHeight: 64,
    navBarStyle: '--td-navbar-padding-top:20px;--td-navbar-height:44px',
    pixabotId: '2156',
    pixabotCombo: { eyes: 2, heads: 1, body: 5, top: 6 },
    pixabotCategory: 'eyes',
    pixabotCategoryTabs: buildCategoryTabs(),
    pixabotPartOptions: buildPartOptions('eyes'),
    pixabotSelectedIndex: 2,
    pixabotPreviewUrl: '',
    pixabotCost: 2,
    pixabotFormat: 'png',
    pixabotFormatTabs: [
      { id: 'png', label: 'PNG' },
      { id: 'gif', label: 'GIF' },
      { id: 'json', label: 'JSON' },
    ],
    pixabotFormatHint: 'PNG：设为静态头像需积分',
    pixabotSetLabel: '设为静态头像 · 2 积分',
    pixabotSetting: false,
    pixabotPreviewLoading: false,
    pixabotCanAnimate: false,
    pixabotHue: 0,
    pixabotSaturate: 1,
    pixabotHuePresetId: '0',
    pixabotHuePresets: HUE_PRESETS,
    savingProfile: false,
  },

  onLoad() {
    this._pageActive = true;
    this.syncThemeUi();
    this.updateNavHeight();
    this.bootEditor();
  },

  onShow() {
    this._pageActive = true;
    this.syncThemeUi();
  },

  onHide() {
    this._pageActive = false;
  },

  onUnload() {
    this._pageActive = false;
    this._pixabotPreviewToken = (this._pixabotPreviewToken || 0) + 1;
  },

  syncThemeUi() {
    applyThemeToPage(this);
    this.setData({ themeStyle: getThemeStyle() });
  },

  updateNavHeight() {
    try {
      const m = getCustomNavMetrics();
      this.setData({
        navHeight: m.navHeight,
        navBarStyle: m.navBarStyle,
      });
    } catch (e) {
      this.setData({
        navHeight: 64,
        navBarStyle: '--td-navbar-padding-top:20px;--td-navbar-height:44px',
      });
    }
  },

  onBack() {
    const pages = getCurrentPages();
    if (pages.length > 1) return;
    wx.switchTab({ url: '/pages/my/index' });
  },

  closeEditor() {
    this._pixabotPreviewToken = (this._pixabotPreviewToken || 0) + 1;
    const pages = getCurrentPages();
    if (pages.length > 1) {
      wx.navigateBack();
      return;
    }
    wx.switchTab({ url: '/pages/my/index' });
  },

  goPricing() {
    try {
      const app = getApp();
      if (app) app._pendingOpenPricing = true;
    } catch (e) {
      /* ignore */
    }
    this.closeEditor();
  },

  canUseAnimatedAvatar() {
    const ent = getCachedEntitlement() || {};
    if (ent.isVip) return true;
    return !!resolveIsAdmin() && !isPreviewAsUser();
  },

  pixabotPaletteOpts() {
    return normalizePalette({
      hue: this.data.pixabotHue,
      saturate: this.data.pixabotSaturate,
    });
  },

  matchHuePresetId(hue, saturate) {
    const p = normalizePalette({ hue, saturate });
    const hit = HUE_PRESETS.find(
      (item) =>
        item.hue === p.hue &&
        Math.abs(Number(item.saturate) - p.saturate) < 0.05,
    );
    return hit ? hit.id : '';
  },

  /**
   * @param {object} combo
   * @param {string} [category]
   * @param {{ hue?: number, saturate?: number }} [paletteOverride]
   */
  async applyPixabotCombo(combo, category, paletteOverride) {
    const next = {
      eyes: Number(combo.eyes) || 0,
      heads: Number(combo.heads) || 0,
      body: Number(combo.body) || 0,
      top: Number(combo.top) || 0,
    };
    const id = encodeCombo(next);
    const cat = category || this.data.pixabotCategory || 'eyes';
    this._pixabotCombo = next;
    const token = (this._pixabotPreviewToken = (this._pixabotPreviewToken || 0) + 1);
    const palette = normalizePalette(
      paletteOverride != null ? paletteOverride : this.pixabotPaletteOpts(),
    );
    const wantGif = (this.data.pixabotFormat || 'png') === 'gif';

    await new Promise((resolve) => {
      this.setData(
        {
          pixabotCombo: next,
          pixabotId: id,
          pixabotPartOptions: buildPartOptions(cat),
          pixabotSelectedIndex: Number(next[cat]) || 0,
          pixabotHue: palette.hue,
          pixabotSaturate: palette.saturate,
          pixabotHuePresetId: this.matchHuePresetId(palette.hue, palette.saturate),
          pixabotPreviewLoading: true,
        },
        resolve,
      );
    });

    try {
      const previewSize = resolvePixabotRenderSize({ cssRpx: 280 });
      const pngPath = await renderPixabotPng(next, {
        size: previewSize,
        bg: '#f3f4f6',
        ...palette,
      });
      if (token !== this._pixabotPreviewToken) return;
      this.setData({
        pixabotPreviewUrl: pngPath,
        pixabotPreviewLoading: false,
      });
      if (!wantGif) return;
      const gifSize = resolvePixabotRenderSize({ cssRpx: 280, max: 384 });
      renderPixabotGif(next, { size: gifSize, bg: '#f3f4f6', ...palette })
        .then((gifPath) => {
          if (token !== this._pixabotPreviewToken) return;
          if (!this._pageActive) return;
          this.setData({ pixabotPreviewUrl: gifPath });
        })
        .catch((err) => {
          /* GIF 失败保留 PNG 预览；只提示一次，避免换部件刷屏 */
          if (this._gifFailToasted) return;
          this._gifFailToasted = true;
          const tip = String((err && err.message) || '动图预览失败').slice(0, 40);
          wx.showToast({ title: tip, icon: 'none' });
        });
    } catch (err) {
      if (token !== this._pixabotPreviewToken) return;
      this.setData({ pixabotPreviewLoading: false });
      wx.showToast({
        title: ((err && err.message) || '预览失败').slice(0, 40),
        icon: 'none',
      });
    }
  },

  pixabotFormatMeta(format, cost, canAnimate) {
    const c = Math.max(1, Number(cost) || Number(this.data.pixabotCost) || 2);
    const anim =
      typeof canAnimate === 'boolean' ? canAnimate : this.canUseAnimatedAvatar();
    const fmt = format === 'gif' || format === 'json' ? format : 'png';
    if (fmt === 'gif') {
      return {
        pixabotFormat: 'gif',
        pixabotCanAnimate: anim,
        pixabotFormatHint: anim
          ? `GIF：设为动态头像 · ${c} 积分`
          : 'GIF：动态头像仅会员可设',
        pixabotSetLabel: anim ? `设为动态头像 · ${c} 积分` : '开通会员后可设',
      };
    }
    if (fmt === 'json') {
      return {
        pixabotFormat: 'json',
        pixabotCanAnimate: anim,
        pixabotFormatHint: 'JSON：复制部件组合（免费）',
        pixabotSetLabel: '复制 JSON',
      };
    }
    return {
      pixabotFormat: 'png',
      pixabotCanAnimate: anim,
      pixabotFormatHint: `PNG：设为静态头像 · ${c} 积分`,
      pixabotSetLabel: `设为静态头像 · ${c} 积分`,
    };
  },

  refreshPixabotExportLabel() {
    const meta = this.pixabotFormatMeta(
      this.data.pixabotFormat,
      this.data.pixabotCost,
      this.data.pixabotCanAnimate,
    );
    this.setData({
      pixabotFormatHint: meta.pixabotFormatHint,
      pixabotSetLabel: meta.pixabotSetLabel,
      pixabotCanAnimate: meta.pixabotCanAnimate,
    });
  },

  emitEntitlementChange() {
    try {
      const app = getApp();
      if (app && app.eventBus) app.eventBus.emit('entitlementChange');
    } catch (e) {
      /* ignore */
    }
  },

  async ensureAvatarPoints({ animated = false } = {}) {
    const cost = Math.max(1, Number(this.data.pixabotCost) || 2);
    const ent = getCachedEntitlement() || {};
    if (animated && !this.canUseAnimatedAvatar()) {
      const go = await new Promise((resolve) => {
        wx.showModal({
          title: '会员专属',
          content: '动态头像仅包月会员可用，要去看看会员吗？',
          confirmText: '去看看',
          cancelText: '取消',
          success: (r) => resolve(!!r.confirm),
          fail: () => resolve(false),
        });
      });
      if (go) this.goPricing();
      return { ok: false };
    }
    const bal = spendablePoints(ent);
    if (bal < cost) {
      const go = await new Promise((resolve) => {
        wx.showModal({
          title: '积分不足',
          content: `设头像需 ${cost} 积分，当前可用 ${bal}。去开通或买积分？`,
          confirmText: '去看看',
          cancelText: '取消',
          success: (r) => resolve(!!r.confirm),
          fail: () => resolve(false),
        });
      });
      if (go) this.goPricing();
      return { ok: false };
    }
    const spend = await callFunction('userEntitlement', {
      action: 'spendFeature',
      feature: 'avatarCreate',
      animated: !!animated,
    });
    if (spend && spend.ok === false) {
      if (spend.code === 'VIP_REQUIRED') {
        const go = await new Promise((resolve) => {
          wx.showModal({
            title: '会员专属',
            content: spend.message || '动态头像仅会员可用',
            confirmText: '去看看',
            cancelText: '取消',
            success: (r) => resolve(!!r.confirm),
            fail: () => resolve(false),
          });
        });
        if (go) this.goPricing();
      } else {
        wx.showToast({
          title: (spend.message || '扣费失败').slice(0, 40),
          icon: 'none',
        });
      }
      return { ok: false, spend };
    }
    if (spend && spend.entitlement) {
      setCachedEntitlement(spend.entitlement);
      this.emitEntitlementChange();
    }
    return { ok: true, spend, cost };
  },

  resolvePixabotOpenState() {
    const last = loadLastPixabot();
    if (last) {
      return {
        combo: last.combo,
        hue: last.hue,
        saturate: last.saturate,
        format: last.format || 'png',
      };
    }
    const cached = getUserProfile() || {};
    const fromFile = parsePixabotIdFromFileID(cached.avatarFileID || '');
    if (fromFile && isValidId(fromFile)) {
      return {
        combo: decodeId(fromFile),
        hue: 0,
        saturate: 1,
        format: 'png',
      };
    }
    const openid = getOpenId() || '';
    const seeded = resolvePixabotParams(openid);
    return {
      combo: decodeId(seeded.id),
      hue: Number(seeded.hue) || 0,
      saturate: 1.25,
      format: this.data.pixabotFormat || 'png',
    };
  },

  bootEditor() {
    const boot = this.resolvePixabotOpenState();
    const combo = boot.combo;
    const hue = boot.hue;
    const saturate = boot.saturate;
    const ent = getCachedEntitlement() || {};
    const cost = Math.max(
      1,
      Number(ent.costAvatarCreate || this.data.pixabotCost || 2) || 2,
    );
    const canAnimate = this.canUseAnimatedAvatar();
    const formatMeta = this.pixabotFormatMeta(
      boot.format || this.data.pixabotFormat || 'png',
      cost,
      canAnimate,
    );
    this.setData({
      pixabotCategory: 'eyes',
      pixabotCost: cost,
      pixabotCanAnimate: canAnimate,
      pixabotPartOptions: buildPartOptions('eyes'),
      pixabotHue: hue,
      pixabotSaturate: saturate,
      pixabotHuePresetId: this.matchHuePresetId(hue, saturate),
      pixabotHuePresets: HUE_PRESETS,
      pixabotPreviewUrl: '',
      ...formatMeta,
    });
    this.applyPixabotCombo(combo, 'eyes', { hue, saturate });
    callFunction('userEntitlement', { action: 'get' })
      .then((res) => {
        if (res && res.entitlement) setCachedEntitlement(res.entitlement);
        const nextEnt = (res && res.entitlement) || getCachedEntitlement() || {};
        const nextCost = Math.max(
          1,
          Number(
            (res && res.costAvatarCreate) != null
              ? res.costAvatarCreate
              : nextEnt.costAvatarCreate || this.data.pixabotCost || 2,
          ) || 2,
        );
        const nextAnim = this.canUseAnimatedAvatar();
        const meta = this.pixabotFormatMeta(this.data.pixabotFormat, nextCost, nextAnim);
        this.setData({
          pixabotCost: nextCost,
          pixabotCanAnimate: nextAnim,
          ...meta,
        });
        if (res && res.entitlement) this.emitEntitlementChange();
      })
      .catch(() => {});
  },

  onPixabotFormatChange(e) {
    const format =
      (e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.format) ||
      (e.target && e.target.dataset && e.target.dataset.format) ||
      'png';
    const meta = this.pixabotFormatMeta(
      format,
      this.data.pixabotCost,
      this.canUseAnimatedAvatar(),
    );
    this.setData(meta, () => {
      if (meta.pixabotFormat === 'json') return;
      this.applyPixabotCombo(
        this._pixabotCombo || this.data.pixabotCombo,
        this.data.pixabotCategory || 'eyes',
        this.pixabotPaletteOpts(),
      );
    });
  },

  onPixabotCopyId() {
    const id = String(this.data.pixabotId || '').trim();
    if (!id) return;
    wx.setClipboardData({
      data: id,
      success: () => wx.showToast({ title: '已复制 ID', icon: 'success' }),
    });
  },

  onPixabotCategoryChange(e) {
    const id =
      (e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.id) ||
      '';
    if (!id || id === this.data.pixabotCategory) return;
    const combo = this.data.pixabotCombo || {};
    this.setData({
      pixabotCategory: id,
      pixabotPartOptions: buildPartOptions(id),
      pixabotSelectedIndex: Number(combo[id]) || 0,
    });
  },

  onPixabotPartPick(e) {
    if (this.data.pixabotSetting) return;
    const index = Number(e.currentTarget.dataset.index);
    if (!Number.isFinite(index) || index < 0) return;
    const cat = this.data.pixabotCategory || 'eyes';
    const combo = { ...(this._pixabotCombo || this.data.pixabotCombo || {}) };
    if (Number(combo[cat]) === index) return;
    combo[cat] = index;
    this.applyPixabotCombo(combo);
  },

  onPixabotHuePick(e) {
    if (this.data.pixabotSetting) return;
    const id =
      (e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.id) ||
      '';
    const preset = HUE_PRESETS.find((item) => item.id === id);
    if (!preset) return;
    if (
      preset.id === this.data.pixabotHuePresetId &&
      preset.hue === this.data.pixabotHue
    ) {
      return;
    }
    this.applyPixabotCombo(this._pixabotCombo || this.data.pixabotCombo, null, {
      hue: preset.hue,
      saturate: preset.saturate,
    });
  },

  onPixabotShuffle() {
    if (this.data.pixabotSetting) return;
    const palette = randomPalette();
    const combo = randomCombo();
    this.applyPixabotCombo(combo, this.data.pixabotCategory || 'eyes', palette);
  },

  copyPixabotJson() {
    const id = String(this.data.pixabotId || '').trim();
    const combo = this._pixabotCombo || this.data.pixabotCombo || {};
    const palette = this.pixabotPaletteOpts();
    const payload = JSON.stringify(
      {
        id,
        eyes: Number(combo.eyes) || 0,
        heads: Number(combo.heads) || 0,
        body: Number(combo.body) || 0,
        top: Number(combo.top) || 0,
        hue: palette.hue,
        saturate: palette.saturate,
      },
      null,
      2,
    );
    wx.setClipboardData({
      data: payload,
      success: () => wx.showToast({ title: '已复制 JSON', icon: 'success' }),
    });
  },

  async saveProfile(patch) {
    if (this.data.savingProfile) return;
    this.setData({ savingProfile: true });
    try {
      const res = await callFunction('login', {
        action: 'updateProfile',
        ...patch,
      });
      applyLoginResult(res);
      this.emitEntitlementChange();
      wx.showToast({ title: '已更新', icon: 'success' });
    } catch (e) {
      wx.showToast({ title: e.message || '保存失败', icon: 'none' });
      throw e;
    } finally {
      this.setData({ savingProfile: false });
    }
  },

  /** 设为资料头像（扣积分） */
  async onPixabotSetAvatar() {
    if (this.data.pixabotSetting) return;
    const id = String(this.data.pixabotId || '').trim();
    if (!id) return;
    const format = this.data.pixabotFormat || 'png';
    if (format === 'json') {
      this.copyPixabotJson();
      return;
    }

    const animated = format === 'gif';
    if (animated && !this.canUseAnimatedAvatar()) {
      await this.ensureAvatarPoints({ animated: true });
      return;
    }

    const combo = this._pixabotCombo || this.data.pixabotCombo;
    const palette = this.pixabotPaletteOpts();
    this.setData({ pixabotSetting: true, pixabotPreviewLoading: true });
    wx.showLoading({ title: animated ? '设为动图头像' : '设为头像', mask: true });
    try {
      const paidKey = `set:${id}:${format}:${palette.hue}:${palette.saturate}`;
      if (this._pixabotPaidId !== paidKey) {
        const paid = await this.ensureAvatarPoints({ animated });
        if (!paid.ok) return;
        this._pixabotPaidId = paidKey;
      }

      const openid = getOpenId() || 'anon';
      const exportSize = PIXABOT_EXPORT_SIZE;
      const filePath = animated
        ? await renderPixabotGif(combo, {
            size: exportSize,
            bg: '#f3f4f6',
            ...palette,
          })
        : await renderPixabotPng(combo, {
            size: exportSize,
            bg: '#f3f4f6',
            ...palette,
          });
      const ext = animated ? 'gif' : 'png';
      const cloudPath = `avatars/${openid}_pixabot_${id}_${Date.now()}.${ext}`;
      const fileID = await uploadFile(cloudPath, filePath);
      await this.saveProfile({ avatarFileID: fileID });
      saveLastPixabot({
        id,
        hue: palette.hue,
        saturate: palette.saturate,
        format: animated ? 'gif' : 'png',
      });
      this._pixabotPaidId = '';
      this.closeEditor();
    } catch (err) {
      wx.showToast({
        title: (err && err.message ? err.message : '设置失败').slice(0, 40),
        icon: 'none',
      });
    } finally {
      this.setData({ pixabotSetting: false, pixabotPreviewLoading: false });
      this.refreshPixabotExportLabel();
      wx.hideLoading();
    }
  },

  /** 微信头像：免费上传 */
  async onChooseAvatar(e) {
    const tempPath = e.detail && e.detail.avatarUrl;
    if (!tempPath || this.data.pixabotSetting) return;
    this.setData({ pixabotSetting: true });
    wx.showLoading({ title: '上传头像', mask: true });
    try {
      const openid = getOpenId() || 'anon';
      const cloudPath = `avatars/${openid}_${Date.now()}.jpg`;
      const fileID = await uploadFile(cloudPath, tempPath);
      await this.saveProfile({ avatarFileID: fileID });
      this.closeEditor();
    } catch (err) {
      wx.showToast({ title: (err && err.message) || '头像上传失败', icon: 'none' });
    } finally {
      this.setData({ pixabotSetting: false });
      wx.hideLoading();
    }
  },
});
