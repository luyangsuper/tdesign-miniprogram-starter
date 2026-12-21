/**
 * 自定义「保存进度」悬浮 HUD 组件（替代原生 wx.showLoading / 保存结果 wx.showToast）。
 * 支持单张实时下载百分比、批量连续进度、预览缩略图、成功/失败微动效与深浅色自适应。
 *
 * 页面调用方式（this.selectComponent('#saveHud')）：
 *   hud.start({ title, subtitle, thumb, total, current, percent, indeterminate })
 *   hud.update({ title, subtitle, thumb, total, current, percent, indeterminate })
 *   hud.succeed({ title, subtitle, autoHideMs })
 *   hud.fail({ title, subtitle, autoHideMs })
 *   hud.hide()
 */

function clampPercent(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function buildRingStyle(percent, status) {
  const deg = Math.round((clampPercent(percent) / 100) * 360);
  if (status === 'error') {
    return `background: conic-gradient(#ff4d4f ${deg}deg, rgba(255, 77, 79, 0.16) ${deg}deg 360deg);`;
  }
  return `background: conic-gradient(var(--td-brand-color, #07c160) 0deg, #38d07c ${deg}deg, rgba(7, 193, 96, 0.14) ${deg}deg 360deg);`;
}

Component({
  data: {
    visible: false,
    leaving: false,
    /** 'loading' | 'success' | 'error' */
    status: 'loading',
    title: '正在保存',
    subtitle: '准备中…',
    thumb: '',
    percent: 0,
    indeterminate: true,
    current: 0,
    total: 0,
    batchLabel: '',
    ringStyle: buildRingStyle(0, 'loading'),
  },

  lifetimes: {
    detached() {
      this._clearTimers();
    },
  },

  methods: {
    _clearTimers() {
      if (this._autoHideTimer) {
        clearTimeout(this._autoHideTimer);
        this._autoHideTimer = null;
      }
      if (this._leaveTimer) {
        clearTimeout(this._leaveTimer);
        this._leaveTimer = null;
      }
    },

    noop() {},

    onBackdropTap() {
      // 加载中防误触关闭；完成或失败态轻点即可立刻收起
      if (this.data.status !== 'loading') {
        this.hide();
      }
    },

    start(opts = {}) {
      this._clearTimers();
      const total = Math.max(0, Math.floor(Number(opts.total) || 0));
      const current = Math.max(0, Math.floor(Number(opts.current) || 0));
      const hasPercent = typeof opts.percent === 'number' && Number.isFinite(opts.percent);
      const percent = hasPercent ? clampPercent(opts.percent) : 8;
      const indeterminate = opts.indeterminate != null ? !!opts.indeterminate : !hasPercent;
      const batchLabel = total > 1 ? `${Math.min(current || 1, total)} / ${total}` : '';
      this.setData({
        visible: true,
        leaving: false,
        status: 'loading',
        title: opts.title || (total > 1 ? '批量保存中' : '正在保存原图'),
        subtitle: opts.subtitle || '准备中…',
        thumb: opts.thumb || '',
        percent,
        indeterminate,
        current,
        total,
        batchLabel,
        ringStyle: buildRingStyle(percent, 'loading'),
      });
    },

    update(patch = {}) {
      if (!this.data.visible) {
        this.start(patch);
        return;
      }
      const next = {};
      if (patch.title !== undefined) next.title = patch.title;
      if (patch.subtitle !== undefined) next.subtitle = patch.subtitle;
      if (patch.thumb !== undefined) next.thumb = patch.thumb || '';

      const total =
        patch.total !== undefined
          ? Math.max(0, Math.floor(Number(patch.total) || 0))
          : this.data.total;
      const current =
        patch.current !== undefined
          ? Math.max(0, Math.floor(Number(patch.current) || 0))
          : this.data.current;
      if (patch.total !== undefined) next.total = total;
      if (patch.current !== undefined) next.current = current;
      if (patch.total !== undefined || patch.current !== undefined) {
        next.batchLabel = total > 1 ? `${Math.min(current || 1, total)} / ${total}` : '';
      }

      if (patch.indeterminate !== undefined) {
        next.indeterminate = !!patch.indeterminate;
      }

      if (typeof patch.percent === 'number' && Number.isFinite(patch.percent)) {
        const p = clampPercent(patch.percent);
        // 避免进度条肉眼回跳（除非切了新一轮）
        next.percent = p;
        next.indeterminate = patch.indeterminate != null ? !!patch.indeterminate : false;
        next.ringStyle = buildRingStyle(p, 'loading');
      }

      if (Object.keys(next).length) {
        this.setData(next);
      }
    },

    succeed(opts = {}) {
      this._clearTimers();
      const autoHideMs = Math.max(600, Number(opts.autoHideMs) || 1450);
      this.setData({
        visible: true,
        leaving: false,
        status: 'success',
        title: opts.title || '已保存到相册',
        subtitle: opts.subtitle || '',
        percent: 100,
        indeterminate: false,
        ringStyle: buildRingStyle(100, 'success'),
      });
      this._autoHideTimer = setTimeout(() => {
        this.hide();
      }, autoHideMs);
    },

    fail(opts = {}) {
      this._clearTimers();
      const autoHideMs = Math.max(800, Number(opts.autoHideMs) || 1800);
      this.setData({
        visible: true,
        leaving: false,
        status: 'error',
        title: opts.title || '保存失败',
        subtitle: opts.subtitle || '请稍后重试',
        indeterminate: false,
        ringStyle: buildRingStyle(100, 'error'),
      });
      this._autoHideTimer = setTimeout(() => {
        this.hide();
      }, autoHideMs);
    },

    hide() {
      this._clearTimers();
      if (!this.data.visible) return;
      this.setData({ leaving: true });
      this._leaveTimer = setTimeout(() => {
        this._leaveTimer = null;
        this.setData({
          visible: false,
          leaving: false,
          status: 'loading',
          percent: 0,
          thumb: '',
          batchLabel: '',
        });
      }, 210);
    },
  },
});
