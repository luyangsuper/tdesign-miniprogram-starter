import { callFunction } from '~/utils/cloud';
import { ensureAlbumAuth, saveRemoteMediaToAlbum } from '~/utils/download';
import {
  canAttemptDownload,
  getCachedEntitlement,
  setCachedEntitlement,
} from '~/utils/entitlement';
import { resolveDownloadCostKey } from '~/utils/pricing';
import { isEmojiType, normalizeContentType } from '~/utils/contentType';
import { canBeAdmin, isPreviewAsUser } from '~/utils/auth';

async function refundDownloadCharge(fromVip, fromPoints, onEntitlement) {
  if (!fromVip && !fromPoints) return;
  try {
    const refund = await callFunction('getEmojiDownload', {
      action: 'refund',
      fromVip,
      fromPoints,
    });
    if (refund.entitlement) {
      setCachedEntitlement(refund.entitlement);
      if (typeof onEntitlement === 'function') onEntitlement(refund.entitlement);
    }
  } catch (refundErr) {
    console.warn('[refundDownload]', refundErr.message || refundErr);
  }
}

/**
 * 下载并保存一张/一段；成功返回扣费信息，失败抛错。
 * @param {{
 *   packId: string,
 *   index: number,
 *   variant?: 'static'|'anim',
 *   contentType?: string,
 *   skipAuth?: boolean,
 *   onEntitlement?: Function,
 *   onDownloadCount?: Function
 * }} opts
 */
export async function downloadOne(opts = {}) {
  const packId = opts.packId;
  const index = Number(opts.index);
  const contentType = normalizeContentType(opts.contentType);
  const emojiOnly = isEmojiType(contentType);
  const variant = emojiOnly && opts.variant === 'anim' ? 'anim' : 'static';
  const costKey = resolveDownloadCostKey(contentType, variant);
  const onEntitlement = opts.onEntitlement;
  const onDownloadCount = opts.onDownloadCount;
  const onStage = typeof opts.onStage === 'function' ? opts.onStage : null;

  if (!packId || Number.isNaN(index) || index < 0) {
    throw new Error('参数错误');
  }

  if (!opts.skipAuth) {
    if (onStage) onStage({ stage: 'auth', percent: 8, subtitle: '校验相册权限…' });
    await ensureAlbumAuth();
  }

  if (onStage) onStage({ stage: 'fetch', percent: 22, subtitle: '获取高清原图链接…' });
  const res = await callFunction(
    'getEmojiDownload',
    {
      packId,
      index,
      variant,
      // 仅管理员预览普通用户时带上，云端才会按非管理员翻倍计价
      previewAsUser: !!(canBeAdmin() && isPreviewAsUser()),
    },
    { timeout: 30000 },
  );

  const url = res.data && res.data.url;
  const fromVip = Number((res.data && res.data.fromVip) || 0);
  const fromPoints = Number((res.data && res.data.fromPoints) || 0);
  const mediaKind =
    (res.data && res.data.mediaKind) ||
    (contentType === 'video' ? 'video' : 'image');
  const reportVariant =
    (res.data && res.data.variant) || (emojiOnly ? variant : contentType);
  if (!url) throw new Error('未获取到下载链接');

  if (res.data.entitlement) {
    setCachedEntitlement(res.data.entitlement);
    if (typeof onEntitlement === 'function') onEntitlement(res.data.entitlement);
  }

  if (onStage) onStage({ stage: 'downloading', percent: 30, subtitle: '正在下载原图…' });
  try {
    await saveRemoteMediaToAlbum(url, mediaKind, (p) => {
      if (!onStage) return;
      if (p.stage === 'downloading') {
        const mapped = Math.round(30 + (Math.max(0, Math.min(100, p.percent || 0)) * 60) / 100);
        onStage({
          stage: 'downloading',
          percent: mapped,
          subtitle: `下载原图中 ${Math.round(p.percent || 0)}%…`,
        });
      } else if (p.stage === 'saving') {
        onStage({ stage: 'saving', percent: 94, subtitle: '写入系统相册…' });
      } else if (p.stage === 'done') {
        onStage({ stage: 'done', percent: 100, subtitle: '已保存到相册' });
      }
    });
  } catch (saveErr) {
    await refundDownloadCharge(fromVip, fromPoints, onEntitlement);
    throw saveErr;
  }

  let downloadCount;
  try {
    const report = await callFunction('reportDownload', {
      packId,
      index,
      variant: reportVariant,
      grantType: (res.data && res.data.grantType) || '',
    });
    downloadCount = report.data && report.data.downloadCount;
    if (typeof downloadCount === 'number' && typeof onDownloadCount === 'function') {
      onDownloadCount(downloadCount, packId);
    }
  } catch (reportErr) {
    console.warn('[reportDownload]', reportErr.message || reportErr);
  }

  return {
    cost: Number((res.data && res.data.cost) || 0),
    fromVip,
    fromPoints,
    grantType: (res.data && res.data.grantType) || '',
    variant: reportVariant,
    contentType,
    costKey,
    downloadCount,
    packId,
    index,
  };
}

/**
 * 跨合集批量下载。
 * @param {{
 *   jobs: Array<{ packId: string, indexes: number[], contentType?: string }>,
 *   variant?: 'static'|'anim',
 *   contentType?: string,
 *   onProgress?: Function,
 *   onEntitlement?: Function,
 *   onDownloadCount?: Function
 * }} opts
 */
export async function runBatchDownload(opts = {}) {
  const defaultType = normalizeContentType(opts.contentType);
  const variant = opts.variant === 'anim' ? 'anim' : 'static';
  const jobs = Array.isArray(opts.jobs) ? opts.jobs : [];
  const tasks = [];
  jobs.forEach((job) => {
    const packId = job && job.packId;
    const indexes = (job && job.indexes) || [];
    const contentType = normalizeContentType(job.contentType || defaultType);
    indexes.forEach((index) => {
      tasks.push({ packId, index: Number(index), contentType });
    });
  });

  const total = tasks.length;
  let okCount = 0;
  let failCount = 0;
  let vipSpent = 0;
  let pointsSpent = 0;
  let stoppedByBalance = false;
  let lastError = '';

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const isNonRetryable = (msg) =>
    /不足|积分|额度|兑换|权益|NO_QUOTA|NO_POINTS|未授权|deny|cancel|无动态|无静态|不存在/i.test(
      String(msg || ''),
    );

  if (!total) {
    return {
      okCount,
      failCount,
      vipSpent,
      pointsSpent,
      stoppedByBalance,
      lastError,
      total,
    };
  }

  await ensureAlbumAuth();

  for (let i = 0; i < tasks.length; i += 1) {
    const task = tasks[i];
    const costKey = resolveDownloadCostKey(task.contentType, variant);
    if (!canAttemptDownload(getCachedEntitlement(), costKey)) {
      stoppedByBalance = true;
      break;
    }

    const emitBatch = (subPercent, subtitle) => {
      if (typeof opts.onProgress !== 'function') return;
      const frac = Math.max(0, Math.min(1, (subPercent || 0) / 100));
      const percent = Math.max(
        1,
        Math.min(99, Math.round(((i + frac) / total) * 100)),
      );
      opts.onProgress({
        current: i + 1,
        total,
        percent,
        subtitle: subtitle || `正在保存第 ${i + 1} / ${total} 项…`,
        packId: task.packId,
        index: task.index,
      });
    };

    emitBatch(5, `准备第 ${i + 1} / ${total} 项…`);

    let succeeded = false;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        if (attempt > 0) {
          emitBatch(10, `第 ${i + 1} 项重试中…`);
          await sleep(450);
        }
        const stat = await downloadOne({
          packId: task.packId,
          index: task.index,
          variant,
          contentType: task.contentType,
          skipAuth: true,
          onEntitlement: opts.onEntitlement,
          onDownloadCount: opts.onDownloadCount,
          onStage: (st) => emitBatch(st.percent, st.subtitle),
        });
        okCount += 1;
        vipSpent += stat.fromVip || 0;
        pointsSpent += stat.fromPoints || 0;
        succeeded = true;
        break;
      } catch (err) {
        const msg = (err && err.message) || '';
        lastError = msg;
        console.error('[batchDownload]', task.packId, task.index, `attempt=${attempt + 1}`, err);
        if (isNonRetryable(msg) || attempt >= 1) {
          failCount += 1;
          if (/不足|积分|额度|兑换|权益|NO_QUOTA|NO_POINTS/i.test(msg)) {
            stoppedByBalance = true;
          }
          break;
        }
      }
    }

    if (stoppedByBalance) break;
    // 批量写入相册间隔一小会儿，避免系统相册连续写入限流
    if (succeeded && i < tasks.length - 1) {
      await sleep(200);
    }
  }

  return {
    okCount,
    failCount,
    vipSpent,
    pointsSpent,
    stoppedByBalance,
    lastError,
    total,
  };
}

/** 汇总批量结果文案 */
export function formatBatchResultTip(stat) {
  const unit = stat.unit || '张';
  const parts = [`成功 ${stat.okCount || 0} ${unit}`];
  if (stat.failCount) {
    parts.push(
      stat.lastError
        ? `失败 ${stat.failCount}（${String(stat.lastError).slice(0, 24)}）`
        : `失败 ${stat.failCount}`,
    );
  }
  if (stat.skippedPacks) parts.push(`跳过 ${stat.skippedPacks} 个无动态合集`);
  if (stat.stoppedByBalance && (stat.okCount || 0) < (stat.total || 0)) {
    parts.push('余额不足已停止');
  }
  if (stat.vipSpent || stat.pointsSpent) {
    const spend = [];
    if (stat.vipSpent) spend.push(`额度 -${stat.vipSpent} 积分`);
    if (stat.pointsSpent) spend.push(`购买积分 -${stat.pointsSpent}`);
    parts.push(spend.join(' · '));
  }
  return parts.join('，');
}
