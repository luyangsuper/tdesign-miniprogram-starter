/**
 * 音效：优先用云临时链（打包已 ignore 本地 mp3），失败回退本地路径。
 */
import { resolvePackStaticUrl } from '~/utils/packStatic';

export function makeRemoteAudio(localPath, volume) {
  const ctx = wx.createInnerAudioContext({ useWebAudioImplement: true });
  ctx.volume = volume;
  ctx.obeyMuteSwitch = true;
  let ready = false;
  let pendingPlay = false;
  const local = String(localPath || '').trim();
  ctx.src = local;
  resolvePackStaticUrl(local).then((url) => {
    const next = String(url || local).trim();
    if (next && next !== ctx.src) ctx.src = next;
    ready = true;
    if (pendingPlay) {
      pendingPlay = false;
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
    }
  });
  return {
    ctx,
    play() {
      if (!ready && !ctx.src) {
        pendingPlay = true;
        return;
      }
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
