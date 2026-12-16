const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

exports.main = async (event = {}) => {
  const { OPENID } = cloud.getWXContext();
  const action = String(event.action || 'msg').trim();

  if (action === 'msg') {
    const content = String(event.content || '').trim();
    if (!content) return { ok: true };

    try {
      const res = await cloud.openapi.security.msgSecCheck({
        openid: OPENID,
        scene: 2,
        version: 2,
        content,
      });
      const suggest = res && res.result && res.result.suggest;
      if (suggest && suggest !== 'pass') {
        return {
          ok: false,
          code: 'RISKY_CONTENT',
          message: '输入文字包含敏感内容，请修改后重试',
        };
      }
      return { ok: true };
    } catch (err) {
      const code = err && (err.errCode || err.code);
      if (code === 87014) {
        return {
          ok: false,
          code: 'RISKY_CONTENT',
          message: '输入文字包含敏感内容，请修改后重试',
        };
      }
      // 兼容旧版调用方式
      try {
        await cloud.openapi.security.msgSecCheck({ content });
        return { ok: true };
      } catch (err2) {
        if (err2 && (err2.errCode === 87014 || err2.code === 87014)) {
          return {
            ok: false,
            code: 'RISKY_CONTENT',
            message: '输入文字包含敏感内容，请修改后重试',
          };
        }
        return {
          ok: false,
          code: 'CHECK_FAILED',
          message: (err2 && err2.errMsg) || '内容安全检测失败',
        };
      }
    }
  }

  if (action === 'img') {
    const base64 = String(event.base64 || '');
    const contentType = String(event.contentType || 'image/jpeg');
    if (!base64) {
      return { ok: false, code: 'BAD_PARAM', message: '缺少图片数据' };
    }
    try {
      const buf = Buffer.from(base64, 'base64');
      await cloud.openapi.security.imgSecCheck({
        media: {
          contentType,
          value: buf,
        },
      });
      return { ok: true };
    } catch (err) {
      const code = err && (err.errCode || err.code);
      if (code === 87014) {
        return {
          ok: false,
          code: 'RISKY_IMAGE',
          message: '图片包含违规内容，请更换图片',
        };
      }
      return {
        ok: false,
        code: 'CHECK_FAILED',
        message: (err && err.errMsg) || '图片安全检测失败',
      };
    }
  }

  return { ok: false, code: 'BAD_PARAM', message: '未知检测类型' };
};
