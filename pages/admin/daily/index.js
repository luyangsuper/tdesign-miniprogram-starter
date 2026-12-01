import { callFunction, uploadFile } from '~/utils/cloud';
import { guardAdminPage } from '~/utils/auth';
import { applyThemeToPage, getThemeStyle } from '~/utils/theme';

const SOURCE_ID = 'jinri';
const PAGE_SIZE = 40;
const DEFAULT_COST = 2;

function fileFmtFromName(path) {
  const m = String(path || '')
    .toLowerCase()
    .match(/\.([a-z0-9]+)(?:\?|$)/);
  let ext = (m && m[1]) || '';
  if (ext === 'jpeg') ext = 'jpg';
  if (['gif', 'png', 'jpg', 'webp'].includes(ext)) return ext;
  return '';
}

/** 读文件头判断真实格式（手机端 temp 路径常无扩展名，且压缩后可能已变成 jpeg） */
function sniffImageFmt(path) {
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
                  ? new Uint8Array(buf.buffer, buf.byteOffset || 0, Math.min(16, buf.byteLength || 0))
                  : null;
            if (!u8 || u8.length < 3) {
              resolve('');
              return;
            }
            // GIF87a / GIF89a
            if (
              u8[0] === 0x47 &&
              u8[1] === 0x49 &&
              u8[2] === 0x46
            ) {
              resolve('gif');
              return;
            }
            // PNG
            if (
              u8[0] === 0x89 &&
              u8[1] === 0x50 &&
              u8[2] === 0x4e &&
              u8[3] === 0x47
            ) {
              resolve('png');
              return;
            }
            // JPEG
            if (u8[0] === 0xff && u8[1] === 0xd8 && u8[2] === 0xff) {
              resolve('jpg');
              return;
            }
            // WEBP: RIFF....WEBP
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

function mapRow(row) {
  const costPoints =
    row.costPoints != null && Number.isFinite(Number(row.costPoints))
      ? Math.max(0, Math.floor(Number(row.costPoints)))
      : DEFAULT_COST;
  return {
    _id: row._id,
    name: row.name || '',
    meaning: row.meaning || row.name || '',
    previewUrl: row.previewUrl || '',
    previewFileID: row.previewFileID || '',
    costPoints,
    costDraft: String(costPoints),
    isFree: costPoints <= 0,
  };
}

Page({
  data: {
    themeStyle: '',
    loading: true,
    loadingMore: false,
    list: [],
    total: 0,
    page: 1,
    hasMore: false,
    keyword: '',
    uploading: false,
    uploadDone: 0,
    uploadTotal: 0,
    editVisible: false,
    editId: '',
    editMeaning: '',
  },

  _searchTimer: null,
  _savingCost: Object.create(null),

  onLoad() {
    this.setData({ themeStyle: getThemeStyle() });
  },

  onShow() {
    if (!guardAdminPage()) return;
    applyThemeToPage(this);
    this.bootstrap();
  },

  onUnload() {
    if (this._searchTimer) clearTimeout(this._searchTimer);
  },

  async bootstrap() {
    try {
      await callFunction('adminUpsertLibrary', { action: 'ensureJinri' });
    } catch (e) {
      console.warn('[daily admin] ensure', e);
    }
    await this.loadList(true);
  },

  async loadList(reset) {
    const page = reset ? 1 : this.data.page;
    if (reset) {
      this.setData({ loading: true, page: 1 });
    } else {
      this.setData({ loadingMore: true });
    }
    try {
      const res = await callFunction('adminUpsertLibrary', {
        action: 'listDailyItems',
        page,
        pageSize: PAGE_SIZE,
        keyword: this.data.keyword,
      });
      const data = (res && res.data) || {};
      const rows = (Array.isArray(data.list) ? data.list : []).map(mapRow);
      const list = reset ? rows : (this.data.list || []).concat(rows);
      const total = Number(data.total) || 0;
      this.setData({
        list,
        total,
        page,
        hasMore: list.length < total,
      });
    } catch (e) {
      wx.showToast({
        title: (e && e.message) || '加载失败',
        icon: 'none',
      });
      if (reset) this.setData({ list: [] });
    } finally {
      this.setData({ loading: false, loadingMore: false });
    }
  },

  loadMore() {
    if (!this.data.hasMore || this.data.loadingMore) return;
    this.setData({ page: this.data.page + 1 }, () => this.loadList(false));
  },

  onSearchChange(e) {
    const keyword = String((e.detail && e.detail.value) || '').trim();
    this.setData({ keyword });
    if (this._searchTimer) clearTimeout(this._searchTimer);
    this._searchTimer = setTimeout(() => this.loadList(true), 320);
  },

  onSearchSubmit() {
    if (this._searchTimer) clearTimeout(this._searchTimer);
    this.loadList(true);
  },

  onSearchClear() {
    this.setData({ keyword: '' }, () => this.loadList(true));
  },

  onCostDraft(e) {
    const index = Number(
      e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.index,
    );
    if (!Number.isFinite(index) || index < 0) return;
    const value = String((e.detail && e.detail.value) || '');
    const key = `list[${index}].costDraft`;
    this.setData({ [key]: value });
  },

  onCostBlur(e) {
    const id = String(
      (e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.id) ||
        '',
    );
    const index = Number(
      e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.index,
    );
    if (!id || !Number.isFinite(index)) return;
    const row = (this.data.list || [])[index];
    if (!row) return;
    const draft = String(row.costDraft == null ? '' : row.costDraft).trim();
    // 清空或非法输入：还原，避免误把空值存成免费 0
    if (!draft) {
      this.setData({ [`list[${index}].costDraft`]: String(row.costPoints) });
      return;
    }
    const n = Math.floor(Number(draft));
    if (!Number.isFinite(n) || n < 0) {
      this.setData({ [`list[${index}].costDraft`]: String(row.costPoints) });
      wx.showToast({ title: '积分须为 ≥0 的数字', icon: 'none' });
      return;
    }
    this.saveCost(id, index, Math.min(999, n));
  },

  onToggleFree(e) {
    const id = String(
      (e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.id) ||
        '',
    );
    const index = Number(
      e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.index,
    );
    if (!id || !Number.isFinite(index)) return;
    const row = (this.data.list || [])[index];
    if (!row) return;
    const next = row.isFree ? DEFAULT_COST : 0;
    this.saveCost(id, index, next);
  },

  async saveCost(id, index, costPoints) {
    if (this._savingCost[id]) return;
    const row = (this.data.list || [])[index];
    if (!row) return;
    if (row.costPoints === costPoints) {
      this.setData({
        [`list[${index}].costDraft`]: String(costPoints),
        [`list[${index}].isFree`]: costPoints <= 0,
      });
      return;
    }
    this._savingCost[id] = true;
    this.setData({
      [`list[${index}].costDraft`]: String(costPoints),
      [`list[${index}].costPoints`]: costPoints,
      [`list[${index}].isFree`]: costPoints <= 0,
    });
    try {
      await callFunction('adminUpsertLibrary', {
        action: 'updateItem',
        itemId: id,
        costPoints,
      });
    } catch (e) {
      wx.showToast({
        title: (e && e.message) || '定价保存失败',
        icon: 'none',
      });
      await this.loadList(true);
    } finally {
      this._savingCost[id] = false;
    }
  },

  onPickUpload() {
    if (this.data.uploading) return;
    // 必须 original：手机端默认压缩会把 GIF 压成静态 JPEG
    wx.chooseMedia({
      count: 9,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      sizeType: ['original'],
      success: (res) => {
        const files = (res.tempFiles || []).filter((f) => f && f.tempFilePath);
        if (!files.length) return;
        this.uploadBatch(files);
      },
    });
  },

  async uploadBatch(files) {
    this.setData({
      uploading: true,
      uploadDone: 0,
      uploadTotal: files.length,
    });
    let ok = 0;
    let fail = 0;
    // eslint-disable-next-line no-restricted-syntax
    for (let i = 0; i < files.length; i += 1) {
      try {
        // eslint-disable-next-line no-await-in-loop
        await this.uploadOne(files[i]);
        ok += 1;
      } catch (e) {
        fail += 1;
        console.warn('[daily upload]', e);
      }
      this.setData({ uploadDone: i + 1 });
    }
    this.setData({ uploading: false });
    wx.showToast({
      title: fail ? `成功 ${ok}，失败 ${fail}` : `已上传 ${ok} 张`,
      icon: fail ? 'none' : 'success',
    });
    await this.loadList(true);
  },

  async uploadOne(file) {
    const path = String(file.tempFilePath || '');
    // 优先文件头；手机 temp 路径常无扩展名，fileType 往往只是 "image"
    let fmt =
      (await sniffImageFmt(path)) ||
      fileFmtFromName(path) ||
      fileFmtFromName(file.name || file.tempFilePath || '');
    if (!fmt) {
      const t = String(file.fileType || file.type || '').toLowerCase();
      if (t.includes('gif')) fmt = 'gif';
      else if (t.includes('png')) fmt = 'png';
      else if (t.includes('webp')) fmt = 'webp';
      else if (t.includes('jpeg') || t.includes('jpg')) fmt = 'jpg';
      else fmt = 'jpg';
    }
    const now = Date.now();
    const stem = `u${now}_${Math.random().toString(36).slice(2, 8)}`;
    const externalKey = `jinri_${now}_${stem}`.slice(0, 96);
    const cloudPath = `library/${SOURCE_ID}/${SOURCE_ID}_${externalKey}.${fmt}`;
    const fileID = String((await uploadFile(cloudPath, path)) || '').trim();
    if (!fileID) throw new Error('上传云存储失败');
    await callFunction('adminUpsertLibrary', {
      action: 'upsertItems',
      sourceId: SOURCE_ID,
      refreshCounts: true,
      items: [
        {
          externalKey,
          // 用户侧展示名；未填含义前用「趣图」，勿把上传 stem 暴露出去
          name: '趣图',
          meaning: '',
          previewFileID: fileID,
          files: { [fmt]: fileID },
          meta: { caption: '', fmt, kind: 'daily-upload' },
          sort: now,
          status: 'published',
          tags: ['jinri', SOURCE_ID],
          costPoints: DEFAULT_COST,
        },
      ],
    });
  },

  onEditMeaning(e) {
    const id = String(
      (e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.id) ||
        '',
    );
    const meaning = String(
      (e.currentTarget &&
        e.currentTarget.dataset &&
        e.currentTarget.dataset.meaning) ||
        '',
    );
    if (!id) return;
    this.setData({
      editVisible: true,
      editId: id,
      editMeaning: meaning,
    });
  },

  onEditMeaningChange(e) {
    this.setData({
      editMeaning: String((e.detail && e.detail.value) || ''),
    });
  },

  closeEdit() {
    this.setData({ editVisible: false, editId: '', editMeaning: '' });
  },

  async confirmEdit() {
    const id = this.data.editId;
    if (!id) return;
    try {
      await callFunction('adminUpsertLibrary', {
        action: 'updateItem',
        itemId: id,
        meaning: this.data.editMeaning,
      });
      const meaning = this.data.editMeaning;
      this.setData({
        editVisible: false,
        list: (this.data.list || []).map((row) =>
          row._id === id
            ? { ...row, meaning, name: meaning || row.name }
            : row,
        ),
      });
      wx.showToast({ title: '已保存', icon: 'success' });
    } catch (e) {
      wx.showToast({
        title: (e && e.message) || '保存失败',
        icon: 'none',
      });
    }
  },

  onDelete(e) {
    const id = String(
      (e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.id) ||
        '',
    );
    if (!id) return;
    wx.showModal({
      title: '删除这张图？',
      content: '会同时删除云存储文件',
      confirmColor: '#e34d59',
      success: async (r) => {
        if (!r.confirm) return;
        try {
          await callFunction('adminUpsertLibrary', {
            action: 'deleteItem',
            itemId: id,
          });
          this.setData({
            list: (this.data.list || []).filter((x) => x._id !== id),
            total: Math.max(0, (this.data.total || 1) - 1),
          });
          wx.showToast({ title: '已删除', icon: 'success' });
        } catch (err) {
          wx.showToast({
            title: (err && err.message) || '删除失败',
            icon: 'none',
          });
        }
      },
    });
  },
});
