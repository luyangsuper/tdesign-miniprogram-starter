/**
 * 音效：只用云临时链播放（打包已 ignore 本地 mp3）。
 * 故意与 lottery/puzzle 各留一份：放 utils/ 会被主包未引用审计卡住。
 *
 * 切勿先把 ignore 掉的本地路径赋给 InnerAudio.src，否则会刷
 * readFile:fail permission denied。
 */
import {
  packStaticFileId,
  peekPackStaticUrl,
  resolvePackStaticUrl,
} from '~/utils/packStatic';

function isPlayableUrl(url) {
  const s = String(url || '').trim();
  return /^https?:\/\//i.test(s) || s.startsWith('wxfile://');
}

export function makeRemoteAudio(localPath, volume) {
  const ctx = wx.createInnerAudioContext({ useWebAudioImplement: true });
  ctx.volume = volume;
  ctx.obeyMuteSwitch = true;
  let ready = false;
  let pendingPlay = false;
  const local = String(localPath || '').trim();
  const cloudBacked = !!packStaticFileId(local);

  const playNow = () => {
    try {
      ctx.stop();
    } catch (e) {
      /* ignore */
    }
    try {
      ctx.seek(0);
    } catch (e) {
      /* ignore */
    }
    try {
      ctx.play();
    } catch (e) {
      /* ignore */
    }
  };

  const markReady = (url) => {
    const next = String(url || '').trim();
    if (!next) return false;
    // 已上云：禁止回退本地包路径
    if (cloudBacked && !isPlayableUrl(next)) return false;
    if (!cloudBacked && !isPlayableUrl(next) && next !== local) return false;
    if (next !== ctx.src) ctx.src = next;
    ready = true;
    return true;
  };

  const cached = peekPackStaticUrl(local);
  if (isPlayableUrl(cached)) {
    markReady(cached);
  } else if (!cloudBacked && local) {
    // 未登记上云：开发期仍可用包内路径
    markReady(local);
  }

  if (!ready && local) {
    resolvePackStaticUrl(local)
      .then((url) => {
        if (!markReady(url) && !cloudBacked) markReady(local);
        if (pendingPlay && ready) {
          pendingPlay = false;
          playNow();
        }
      })
      .catch(() => {
        if (!cloudBacked) markReady(local);
      });
  }

  return {
    ctx,
    play() {
      if (!ready) {
        pendingPlay = true;
        return;
      }
      playNow();
    },
    destroy() {
      try {
        ctx.stop();
        ctx.destroy();
      } catch (e) {
        /* ignore */
      }
    },
  };
}
