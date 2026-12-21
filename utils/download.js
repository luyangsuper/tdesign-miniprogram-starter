function saveToAlbumWithRetry(apiName, filePath, retries = 1) {
  return new Promise((resolve, reject) => {
    wx[apiName]({
      filePath,
      success: resolve,
      fail: (err) => {
        const msg = (err && (err.errMsg || err.message)) || '保存到相册失败';
        const isAuthDeny = /auth|deny|authorize|cancel/i.test(msg);
        if (!isAuthDeny && retries > 0) {
          setTimeout(() => {
            saveToAlbumWithRetry(apiName, filePath, retries - 1)
              .then(resolve)
              .catch(reject);
          }, 350);
          return;
        }
        reject(new Error(msg));
      },
    });
  });
}

/** 下载网络图片并保存到系统相册（一次一张，支持实时进度回调） */
export function saveRemoteImageToAlbum(url, onProgress) {
  return new Promise((resolve, reject) => {
    if (!url) {
      reject(new Error('没有可保存的图片'));
      return;
    }

    const emit = typeof onProgress === 'function' ? onProgress : null;
    const task = wx.downloadFile({
      url,
      success: (res) => {
        if (res.statusCode !== 200 || !res.tempFilePath) {
          reject(new Error('下载失败'));
          return;
        }
        if (emit) emit({ stage: 'saving', percent: 95 });
        saveToAlbumWithRetry('saveImageToPhotosAlbum', res.tempFilePath, 1)
          .then((r) => {
            if (emit) emit({ stage: 'done', percent: 100 });
            resolve(r);
          })
          .catch(reject);
      },
      fail: (err) =>
        reject(new Error((err && (err.errMsg || err.message)) || '下载失败')),
    });

    if (emit && task && typeof task.onProgressUpdate === 'function') {
      task.onProgressUpdate((p) => {
        const raw = Number(p && p.progress);
        if (Number.isFinite(raw)) {
          emit({ stage: 'downloading', percent: Math.max(0, Math.min(100, raw)) });
        }
      });
    }
  });
}

/** 下载网络视频并保存到系统相册（一次一段，支持实时进度回调） */
export function saveRemoteVideoToAlbum(url, onProgress) {
  return new Promise((resolve, reject) => {
    if (!url) {
      reject(new Error('没有可保存的视频'));
      return;
    }

    const emit = typeof onProgress === 'function' ? onProgress : null;
    const task = wx.downloadFile({
      url,
      success: (res) => {
        if (res.statusCode !== 200 || !res.tempFilePath) {
          reject(new Error('下载失败'));
          return;
        }
        if (emit) emit({ stage: 'saving', percent: 95 });
        saveToAlbumWithRetry('saveVideoToPhotosAlbum', res.tempFilePath, 1)
          .then((r) => {
            if (emit) emit({ stage: 'done', percent: 100 });
            resolve(r);
          })
          .catch(reject);
      },
      fail: (err) =>
        reject(new Error((err && (err.errMsg || err.message)) || '下载失败')),
    });

    if (emit && task && typeof task.onProgressUpdate === 'function') {
      task.onProgressUpdate((p) => {
        const raw = Number(p && p.progress);
        if (Number.isFinite(raw)) {
          emit({ stage: 'downloading', percent: Math.max(0, Math.min(100, raw)) });
        }
      });
    }
  });
}

/** @param {'image'|'video'} [mediaKind] */
export function saveRemoteMediaToAlbum(url, mediaKind, onProgress) {
  if ((mediaKind || 'image') === 'video') {
    return saveRemoteVideoToAlbum(url, onProgress);
  }
  return saveRemoteImageToAlbum(url, onProgress);
}

/** 确保有「保存到相册」权限 */
export function ensureAlbumAuth() {
  return new Promise((resolve, reject) => {
    wx.getSetting({
      success: (setting) => {
        if (setting.authSetting['scope.writePhotosAlbum']) {
          resolve(true);
          return;
        }
        wx.authorize({
          scope: 'scope.writePhotosAlbum',
          success: () => resolve(true),
          fail: () => {
            wx.showModal({
              title: '需要相册权限',
              content: '请在设置中开启「保存到相册」权限',
              confirmText: '去设置',
              success: (modal) => {
                if (modal.confirm) {
                  wx.openSetting({
                    success: (s) => {
                      if (s.authSetting['scope.writePhotosAlbum']) resolve(true);
                      else reject(new Error('未授权相册'));
                    },
                    fail: reject,
                  });
                } else {
                  reject(new Error('未授权相册'));
                }
              },
            });
          },
        });
      },
      fail: reject,
    });
  });
}
