/**
 * 趣图铺子 · 云函数名 → 自建 Fastify 5 REST API 统一路由桥
 *
 * 作用：
 * - 让现有 35+ 页面/组件零改动，只需把 config.js 的 useSelfHostedApi 改为 true
 *   即可整体切到 https://api.supersun.top/api/v1/* + https://cdn.supersun.top/*
 * - 将 REST 响应适配成原云函数约定的 { ok, data } 返回结构
 * - 尚未迁入的冷门/后台云函数，若 wx.cloud 仍可用会自动平滑回退
 */
import {
  apiGet,
  apiLogin,
  apiPost,
  resolveMediaUrl,
} from '~/utils/api';

function buildEntitlementFromUser(user) {
  const u = user || {};
  const vipExpireAt = Number(u.vipExpireAt) || null;
  const isVip = Boolean(u.isVip) || (vipExpireAt ? vipExpireAt > Date.now() : false);
  const vipMonthQuota = Math.max(0, Number(u.vipMonthQuota) || 0);
  const points = Math.max(0, Number(u.points) || 0);
  return {
    isVip,
    vipExpireAt,
    vipMonthQuota,
    vipQuotaPeriod: String(u.vipQuotaPeriod || ''),
    monthlyQuota: 48,
    points,
    canDownload: vipMonthQuota + points > 0,
  };
}

function adaptPackItem(p) {
  if (!p) return p;
  const id = String(p.id || p._id || '');
  const previewUrls = Array.isArray(p.previewUrls) ? p.previewUrls : [];
  const thumbUrls = Array.isArray(p.thumbUrls) ? p.thumbUrls : [];
  return {
    ...p,
    _id: id,
    id,
    coverUrl: p.coverUrl || '',
    coverThumbUrl: p.coverThumbUrl || p.coverUrl || '',
    previewUrls,
    previewThumbUrls: thumbUrls.length ? thumbUrls : previewUrls,
    emojiCount: Number(p.emojiCount) || 0,
    downloadCount: Number(p.downloadCount) || 0,
    viewCount: Number(p.viewCount) || 0,
    hasAnim: Boolean(p.hasAnim),
  };
}

const ROUTES = {
  async login() {
    const res = await apiLogin();
    const u = res.user || {};
    return {
      ok: true,
      openid: u.openid || '',
      isAdmin: Boolean(u.isAdmin),
      nickName: u.nickName || '',
      avatarFileID: u.avatarFileID || '',
      avatarUrl: u.avatarUrl || '',
      entitlement: buildEntitlementFromUser(u),
      welcomeGift: res.welcomeGift || null,
      pendingPointGifts: [],
      pendingLotteryInvites: [],
      pendingLotteryResults: [],
    };
  },

  async listCategories(data = {}) {
    const contentType = String(data.contentType || 'all').trim() || 'all';
    const res = await apiGet('/api/v1/public/categories', { contentType });
    const cats = Array.isArray(res.categories) ? res.categories : [];
    const filters = [
      { id: 'all', name: '全部', label: '全部', count: Number(res.allCount) || 0 },
      ...cats.map((c) => ({
        id: c.id,
        name: c.name,
        label: c.label || c.name,
        count: Number(c.count) || 0,
      })),
    ];
    if ((Number(res.uncategorizedCount) || 0) > 0) {
      filters.push({
        id: 'uncategorized',
        name: '未分类',
        label: '未分类',
        count: Number(res.uncategorizedCount) || 0,
      });
    }
    return {
      ok: true,
      data: {
        categories: cats,
        filters,
        contentType,
        cached: false,
      },
    };
  },

  async listPacks(data = {}) {
    const query = {
      page: Number(data.page) || 1,
      pageSize: Math.min(60, Math.max(1, Number(data.pageSize) || 12)),
      sort: data.sort === 'hot' ? 'hot' : 'latest',
    };
    if (data.contentType) query.contentType = data.contentType;
    if (data.categoryId) query.categoryId = data.categoryId;
    if (Array.isArray(data.categoryIds) && data.categoryIds.length) {
      query.categoryIds = data.categoryIds.join(',');
    }
    if (data.keyword) query.keyword = String(data.keyword).trim();
    const res = await apiGet('/api/v1/public/packs', query);
    return {
      ok: true,
      data: {
        list: (Array.isArray(res.list) ? res.list : []).map(adaptPackItem),
        page: Number(res.page) || 1,
        pageSize: Number(res.pageSize) || query.pageSize,
        total: Number(res.total) || 0,
        hasMore: Boolean(res.hasMore),
        mode: query.sort,
      },
    };
  },

  async getPackDetail(data = {}) {
    const packId = String(data.packId || data.id || '').trim();
    const res = await apiGet(`/api/v1/public/packs/${encodeURIComponent(packId)}`);
    const pack = res.pack || {};
    const slots = Array.isArray(pack.slots) ? pack.slots : [];

    if (data.action === 'resolveSlotUrls') {
      const wantAnim = data.variant === 'anim';
      const indexes = Array.isArray(data.indexes) ? data.indexes : slots.map((s) => s.index);
      const urls = {};
      indexes.forEach((idx) => {
        const s = slots[Number(idx)];
        if (!s) return;
        urls[idx] = wantAnim ? s.animUrl || '' : s.staticUrl || '';
      });
      return { ok: true, data: { urls, variant: wantAnim ? 'anim' : 'static' } };
    }

    return {
      ok: true,
      data: {
        ...adaptPackItem(pack),
        slots: slots.map((s) => ({
          ...s,
          staticReady: Boolean(s.staticUrl),
          animReady: Boolean(s.animUrl),
        })),
      },
    };
  },

  async listLibrary(data = {}) {
    const action = String(data.action || 'sources');
    if (action === 'sources') {
      const res = await apiGet('/api/v1/public/library/sources');
      return { ok: true, data: { sources: res.sources || [] } };
    }
    if (action === 'groups') {
      const sid = encodeURIComponent(String(data.sourceId || ''));
      const res = await apiGet(`/api/v1/public/library/sources/${sid}/groups`);
      return { ok: true, data: { groups: res.groups || [] } };
    }
    if (action === 'items' || action === 'search') {
      const res = await apiGet('/api/v1/public/library/items', {
        sourceId: data.sourceId,
        groupKey: data.groupKey || '',
        keyword: data.keyword || '',
        page: Number(data.page) || 1,
        pageSize: Math.min(100, Math.max(1, Number(data.pageSize) || 40)),
      });
      return {
        ok: true,
        data: {
          items: res.items || [],
          page: res.page,
          pageSize: res.pageSize,
          total: res.total,
          hasMore: res.hasMore,
        },
      };
    }
    return null;
  },

  async userFavorite(data = {}) {
    const action = String(data.action || 'list');
    if (action === 'status') {
      const res = await apiGet(
        '/api/v1/user/favorites/status',
        { packId: data.packId || '' },
        { auth: true },
      );
      return { ok: true, favorited: Boolean(res.favorited) };
    }
    if (action === 'toggle') {
      const res = await apiPost(
        '/api/v1/user/favorites/toggle',
        { packId: data.packId },
        { auth: true },
      );
      return { ok: true, favorited: Boolean(res.favorited) };
    }
    if (action === 'list') {
      const res = await apiGet(
        '/api/v1/user/favorites',
        { page: Number(data.page) || 1, pageSize: Number(data.pageSize) || 20 },
        { auth: true },
      );
      return { ok: true, data: res };
    }
    return null;
  },

  async userHistory(data = {}) {
    const action = String(data.action || 'listPointsLogs');
    if (action === 'listPointsLogs') {
      const res = await apiGet(
        '/api/v1/user/points-logs',
        { page: Number(data.page) || 1, pageSize: Number(data.pageSize) || 30 },
        { auth: true },
      );
      return { ok: true, data: res, ...res };
    }
    return null;
  },

  async userCheckin(data = {}) {
    const action = String(data.action || 'status');
    if (action === 'status') {
      return apiGet('/api/v1/user/checkin/status', undefined, { auth: true });
    }
    if (action === 'checkin') {
      return apiPost('/api/v1/user/checkin', {}, { auth: true });
    }
    return null;
  },

  async userEntitlement(data = {}) {
    const action = String(data.action || 'get');
    if (action === 'get' || action === 'adRewardStatus') {
      return apiGet('/api/v1/user/entitlement', undefined, { auth: true });
    }
    if (action === 'redeem') {
      return apiPost('/api/v1/user/redeem', { code: data.code }, { auth: true });
    }
    if (action === 'claimAdReward') {
      return apiPost(
        '/api/v1/user/ad-reward/claim',
        { slot: data.slot || 'reward' },
        { auth: true },
      );
    }
    return null;
  },

  async getEmojiDownload(data = {}) {
    if (data.action === 'refund') {
      return apiPost(
        '/api/v1/downloads/pack/refund',
        {
          packId: data.packId,
          fromVip: Number(data.fromVip) || 0,
          fromPoints: Number(data.fromPoints) || 0,
        },
        { auth: true },
      );
    }
    return apiPost(
      '/api/v1/downloads/pack',
      {
        packId: data.packId,
        index: Number(data.index) || 0,
        variant: data.variant || 'static',
        previewAsUser: Boolean(data.previewAsUser),
      },
      { auth: true },
    );
  },

  async reportDownload(data = {}) {
    return apiPost(
      '/api/v1/downloads/pack/report',
      {
        packId: data.packId,
        index: Number(data.index) || 0,
        variant: data.variant || 'static',
        grantType: data.grantType || '',
      },
      { auth: true },
    );
  },

  async getLibraryDownload(data = {}) {
    if (data.action === 'refund') return null;
    return apiPost(
      '/api/v1/downloads/library',
      {
        itemId: data.itemId,
        format: data.format || 'gif',
        payVia: data.payVia || 'points',
      },
      { auth: true },
    );
  },

  async submitFeedback(data = {}) {
    return apiPost(
      '/api/v1/feedback',
      {
        content: data.content,
        contact: data.contact || '',
        images: Array.isArray(data.images) ? data.images : [],
      },
      { auth: false },
    );
  },

  async userAchievement(data = {}) {
    if ((data.action || 'list') === 'list') {
      return apiGet('/api/v1/user/achievements', undefined, { auth: true });
    }
    return null;
  },

  async gridLottery(data = {}) {
    const action = String(data.action || 'get');
    if (action === 'get') {
      return apiGet('/api/v1/grid-lottery');
    }
    if (action === 'draw') {
      return apiPost('/api/v1/grid-lottery/draw', {}, { auth: true });
    }
    return null;
  },

  async userLottery(data = {}) {
    const action = String(data.action || 'list');
    if (action === 'list') {
      return apiGet('/api/v1/lotteries');
    }
    if (action === 'detail' && data.lotteryId) {
      return apiGet(`/api/v1/lotteries/${encodeURIComponent(data.lotteryId)}`);
    }
    if (action === 'join' && data.lotteryId) {
      return apiPost(
        `/api/v1/lotteries/${encodeURIComponent(data.lotteryId)}/join`,
        {},
        { auth: true },
      );
    }
    return null;
  },

  async puzzleGame(data = {}) {
    const action = String(data.action || '');
    if (action === 'ranks' || action === 'rank') {
      return apiGet('/api/v1/puzzle/ranks', {
        dateKey: data.dateKey || '',
        grid: data.grid || '',
        mode: data.mode || '',
      });
    }
    if (action === 'submit' || action === 'finish') {
      return apiPost('/api/v1/puzzle/submit', data, { auth: true });
    }
    return null;
  },

  async festivalConfig(data = {}) {
    if ((data.action || 'get') === 'get') {
      return apiGet('/api/v1/public/config/festival');
    }
    return null;
  },

  async packMoodConfig(data = {}) {
    if ((data.action || 'get') === 'get') {
      return apiGet('/api/v1/public/config/pack_mood');
    }
    return null;
  },
};

export async function dispatchCloudFunctionViaApi(name, data = {}, fallbackFn) {
  const handler = ROUTES[name];
  if (typeof handler === 'function') {
    const result = await handler(data);
    if (result !== null && result !== undefined) {
      return result;
    }
  }
  if (typeof fallbackFn === 'function') {
    return fallbackFn();
  }
  const err = new Error(`自建 API 尚未实现云函数接口：${name}`);
  err.code = 'API_ROUTE_NOT_MAPPED';
  throw err;
}

export function resolveTempUrlsViaCdn(fileList = []) {
  return (fileList || []).map((id) => resolveMediaUrl(id));
}
