import { callFunction } from '~/utils/cloud';

/** 本生命周期已发起预热的分包名，避免重复打 loadSubpackage */
const warmed = Object.create(null);

/**
 * 后台预下载分包。未下完就点进分包页时，框架仍会卡住等下载——尽早预热可缩短「点了没反应」。
 */
export function warmSubpackages(names = []) {
  if (typeof wx.loadSubpackage !== 'function') return;
  (Array.isArray(names) ? names : [names]).forEach((raw) => {
    const name = String(raw || '').trim();
    if (!name || warmed[name]) return;
    warmed[name] = true;
    try {
      const task = wx.loadSubpackage({
        name,
        fail: () => {
          warmed[name] = false;
        },
      });
      if (task && typeof task.catch === 'function') {
        task.catch(() => {
          warmed[name] = false;
        });
      }
    } catch (e) {
      warmed[name] = false;
    }
  });
}

let pendingDetail = null;

/**
 * 在 navigateTo 同时发起 getPackDetail，利用「等分包 / 建 WebView」的空隙。
 * 详情页 onLoad 用 takePrefetchedPackDetail 接住，避免再等一轮云函数。
 */
export function prefetchPackDetail(packId) {
  const id = String(packId || '').trim();
  if (!id) return null;
  if (
    pendingDetail &&
    pendingDetail.packId === id &&
    pendingDetail.promise &&
    Date.now() - pendingDetail.at < 15 * 1000
  ) {
    return pendingDetail.promise;
  }
  const promise = callFunction('getPackDetail', { packId: id }).catch((err) => {
    if (pendingDetail && pendingDetail.packId === id) pendingDetail = null;
    throw err;
  });
  pendingDetail = { packId: id, promise, at: Date.now() };
  return promise;
}

/** 详情页取走预取 Promise；无匹配则返回 null */
export function takePrefetchedPackDetail(packId) {
  const id = String(packId || '').trim();
  if (!id || !pendingDetail || pendingDetail.packId !== id) return null;
  if (Date.now() - pendingDetail.at > 15 * 1000) {
    pendingDetail = null;
    return null;
  }
  const { promise } = pendingDetail;
  pendingDetail = null;
  return promise;
}
