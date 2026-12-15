import { resolveKubaiIconLocalSync } from '~/utils/kubaiIcon';

function parseSize(size) {
  const raw = String(size || '48rpx').trim();
  const m = raw.match(/^([\d.]+)(rpx|px|%)$/i);
  if (!m) return { n: 48, unit: 'rpx', raw };
  const n = parseFloat(m[1]);
  if (!Number.isFinite(n)) return { n: 48, unit: 'rpx', raw };
  return { n, unit: m[2], raw };
}

Component({
  options: {
    styleIsolation: 'apply-shared',
    pureDataPattern: /^_/,
  },
  properties: {
    /** 逻辑名或 Kubai kebab-case（见 utils/kubaiIcon ALIAS） */
    name: {
      type: String,
      value: '',
    },
    size: {
      type: String,
      value: '48rpx',
    },
    /** 六位 hex，可带 #；rgba/CSS var 会归一化。type 不限，避免父级短暂传 null 刷屏 */
    color: {
      type: null,
      value: '#07c160',
    },
    /** 点击播放轻动效（官网 hover 在小程序不可用，改为 tap） */
    motion: {
      type: Boolean,
      value: true,
    },
  },
  data: {
    src: '',
    boxStyle: 'width:48rpx;height:48rpx;',
    playing: false,
  },
  lifetimes: {
    attached() {
      this._attached = true;
      this.syncIcon();
    },
    detached() {
      this._attached = false;
      if (this._playTimer) {
        clearTimeout(this._playTimer);
        this._playTimer = null;
      }
    },
  },
  observers: {
    'name, color, size': function onPropsChange() {
      if (this._attached) {
        this.syncIcon();
      }
    },
  },
  methods: {
    syncIcon() {
      const { name, color, size } = this.properties;
      const { n, unit } = parseSize(size || '48rpx');
      const boxStyle = `width:${n}${unit};height:${n}${unit};`;
      const safeColor =
        color == null || color === '' ? '#07c160' : String(color);
      const src = name ? resolveKubaiIconLocalSync(name, safeColor) : '';
      if (src === this.data.src && boxStyle === this.data.boxStyle) return;
      this.setData({ src, boxStyle });
    },
    onImageError(e) {
      // eslint-disable-next-line no-console
      console.warn('[kubai-icon] image error:', this.data.src, e && e.detail);
    },
    onTap() {
      if (!this.data.motion) return;
      this.play();
    },
    /** 供父级在单元格点击时主动触发 */
    play() {
      if (!this.data.motion) return;
      if (this._playTimer) {
        clearTimeout(this._playTimer);
        this._playTimer = null;
      }
      this.setData({ playing: false }, () => {
        this.setData({ playing: true });
        this._playTimer = setTimeout(() => {
          this._playTimer = null;
          this.setData({ playing: false });
        }, 480);
      });
    },
  },
});
