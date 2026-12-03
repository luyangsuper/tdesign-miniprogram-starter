import { makeRemoteAudio } from '~/utils/remoteAudio';

const MUTE_KEY = 'lotterySoundMuted';

const SRC = {
  tick: '/pages/lottery/static/sfx/tick.mp3',
  start: '/pages/lottery/static/sfx/start.mp3',
  win: '/pages/lottery/static/sfx/win.mp3',
  miss: '/pages/lottery/static/sfx/miss.mp3',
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

function createLotteryAudio() {
  let muted = readMuted();
  const start = makeRemoteAudio(SRC.start, 0.7);
  const win = makeRemoteAudio(SRC.win, 0.85);
  const miss = makeRemoteAudio(SRC.miss, 0.75);
  const ticks = [
    makeRemoteAudio(SRC.tick, 1),
    makeRemoteAudio(SRC.tick, 1),
    makeRemoteAudio(SRC.tick, 1),
    makeRemoteAudio(SRC.tick, 1),
  ];
  let tickI = 0;

  return {
    isMuted() {
      return muted;
    },

    setMuted(next) {
      muted = !!next;
      writeMuted(muted);
    },

    playStart() {
      if (muted) return;
      start.play();
    },

    playTick() {
      if (muted) return;
      const a = ticks[tickI % ticks.length];
      tickI += 1;
      a.play();
    },

    playWin() {
      if (muted) return;
      win.play();
    },

    playMiss() {
      if (muted) return;
      miss.play();
    },

    unduck() {},

    destroy() {
      [start, win, miss, ...ticks].forEach((a) => a.destroy());
    },
  };
}

export function getLotteryAudio() {
  if (!singleton) singleton = createLotteryAudio();
  return singleton;
}

export function destroyLotteryAudio() {
  if (!singleton) return;
  singleton.destroy();
  singleton = null;
}
