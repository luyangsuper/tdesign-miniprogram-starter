import { makeRemoteAudio } from '~/utils/remoteAudio';

const MUTE_KEY = 'puzzleSoundMuted';

const SRC = {
  slide: '/pages/puzzle/sfx/tick.mp3',
  snap: '/pages/puzzle/sfx/start.mp3',
  bounce: '/pages/puzzle/sfx/miss.mp3',
  win: '/pages/puzzle/sfx/win.mp3',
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

function createPuzzleAudio() {
  let muted = readMuted();
  const snap = makeRemoteAudio(SRC.snap, 0.55);
  const bounce = makeRemoteAudio(SRC.bounce, 0.4);
  const win = makeRemoteAudio(SRC.win, 0.8);
  const slides = [
    makeRemoteAudio(SRC.slide, 0.85),
    makeRemoteAudio(SRC.slide, 0.85),
    makeRemoteAudio(SRC.slide, 0.85),
  ];
  let slideI = 0;

  return {
    isMuted() {
      return muted;
    },

    setMuted(next) {
      muted = !!next;
      writeMuted(muted);
    },

    playSlide() {
      if (muted) return;
      const a = slides[slideI % slides.length];
      slideI += 1;
      a.play();
    },

    playSnap() {
      if (muted) return;
      snap.play();
    },

    playBounce() {
      if (muted) return;
      bounce.play();
    },

    playWin() {
      if (muted) return;
      win.play();
    },

    destroy() {
      [snap, bounce, win, ...slides].forEach((a) => a.destroy());
    },
  };
}

export function getPuzzleAudio() {
  if (!singleton) singleton = createPuzzleAudio();
  return singleton;
}

export function destroyPuzzleAudio() {
  if (!singleton) return;
  singleton.destroy();
  singleton = null;
}
