import { makeRemoteAudio } from '../utils/remoteAudio';

const MUTE_KEY = 'answerbookSoundMuted';

const SRC = {
  open: '/pages/tools/answerbook/sfx/open.mp3',
  close: '/pages/tools/answerbook/sfx/close.mp3',
  flip: '/pages/tools/answerbook/sfx/flip.mp3',
  flipA: '/pages/tools/answerbook/sfx/flip-a.mp3',
  flipB: '/pages/tools/answerbook/sfx/flip-b.mp3',
  riffle: '/pages/tools/answerbook/sfx/riffle.mp3',
  reveal: '/pages/tools/answerbook/sfx/reveal.mp3',
};

function readMuted() {
  try {
    return !!wx.getStorageSync(MUTE_KEY);
  } catch (e) {
    return false;
  }
}

function writeMuted(muted) {
  try {
    wx.setStorageSync(MUTE_KEY, !!muted);
  } catch (e) {
    /* ignore */
  }
}

let singleton = null;

function createAnswerbookAudio() {
  let muted = readMuted();
  const open = makeRemoteAudio(SRC.open, 0.85);
  const close = makeRemoteAudio(SRC.close, 0.9);
  const reveal = makeRemoteAudio(SRC.reveal, 0.8);
  const riffle = makeRemoteAudio(SRC.riffle, 0.7);
  const flips = [
    makeRemoteAudio(SRC.flip, 0.78),
    makeRemoteAudio(SRC.flipA, 0.78),
    makeRemoteAudio(SRC.flipB, 0.78),
    makeRemoteAudio(SRC.flip, 0.78),
    makeRemoteAudio(SRC.flipA, 0.78),
  ];
  let flipI = 0;
  let flipTimer = null;
  let riffleStopTimer = null;

  function haltRiffle() {
    if (flipTimer) {
      clearInterval(flipTimer);
      flipTimer = null;
    }
    if (riffleStopTimer) {
      clearTimeout(riffleStopTimer);
      riffleStopTimer = null;
    }
    try {
      riffle.ctx.stop();
    } catch (e) {
      /* ignore */
    }
  }

  return {
    isMuted() {
      return muted;
    },

    setMuted(next) {
      muted = !!next;
      writeMuted(muted);
      if (muted) haltRiffle();
    },

    playOpen() {
      if (muted) return;
      haltRiffle();
      open.play();
    },

    playClose() {
      if (muted) return;
      haltRiffle();
      close.play();
    },

    playRiffle(durationMs) {
      if (muted) return;
      haltRiffle();
      riffle.play();
      const span = Math.max(800, Number(durationMs) || 2000);
      flips[0].play();
      flipI = 1;
      flipTimer = setInterval(() => {
        if (muted) return;
        const a = flips[flipI % flips.length];
        flipI += 1;
        a.play();
      }, 220);
      riffleStopTimer = setTimeout(() => {
        haltRiffle();
      }, span);
    },

    stopRiffle() {
      haltRiffle();
    },

    playReveal() {
      if (muted) return;
      haltRiffle();
      reveal.play();
    },

    destroy() {
      haltRiffle();
      [open, close, reveal, riffle, ...flips].forEach((a) => a.destroy());
    },
  };
}

export function getAnswerbookAudio() {
  if (!singleton) singleton = createAnswerbookAudio();
  return singleton;
}

export function destroyAnswerbookAudio() {
  if (!singleton) return;
  singleton.destroy();
  singleton = null;
}
