const cloud = require('wx-server-sdk');
const https = require('https');
const http = require('http');
const {
  DEFAULT_MODELS,
  CLOUDBASE_EXPERIENCE_MODELS,
  CLOUDBASE_VISION_MODELS,
  CLOUDBASE_VISION_MODEL,
  mergeCloudbaseModels,
  cloudbaseModelOptions,
  normalizeBaseURL,
  looksMaskedApiKey,
  normalizeModels,
  getAiDoc,
  saveAiDoc,
  publicAiDoc,
  getActiveProvider,
  mergeProviders,
  normalizeProvider,
  isCloudbaseProvider,
} = require('./aiSettings');

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV,
  timeout: 60000,
});
const db = cloud.database();

function getCloudAiModel() {
  if (!cloud.ai || typeof cloud.ai !== 'function') {
    const err = new Error(
      '当前 wx-server-sdk 过旧，不支持 cloud.ai()。请把 generatePackCopy 依赖升级到 ≥3.0.5 并重新「云端安装依赖」部署',
    );
    err.code = 'SDK_TOO_OLD';
    throw err;
  }
  const ai = cloud.ai();
  return ai.createModel('cloudbase');
}

const FALLBACK_ADMINS = ['oOtg0xqcOEHgBAL7u3M7g9S8ln2c'];

function getAdminList() {
  const fromEnv = process.env.ADMIN_OPENIDS || '';
  if (fromEnv.trim()) {
    return fromEnv.split(',').map((s) => s.trim()).filter(Boolean);
  }
  return FALLBACK_ADMINS;
}

function assertAdmin(openid) {
  return !!openid && getAdminList().includes(openid);
}

function isNetworkBlocked(err) {
  const msg = String((err && (err.message || err.errMsg)) || err || '');
  const code = err && err.code;
  return (
    code === 'ENOTFOUND' ||
    code === 'ECONNRESET' ||
    code === 'ETIMEDOUT' ||
    code === 'ECONNREFUSED' ||
    code === 'EAI_AGAIN' ||
    /ENOTFOUND|ECONNRESET|ETIMEDOUT|ECONNREFUSED|socket hang up|network|超时|timeout|getaddrinfo/i.test(
      msg,
    )
  );
}

function networkBlockedError(base) {
  const err = new Error(
    `云函数无法访问文案接口（${base || '-'}）。请检查 baseURL、API Key，或换一套可用配置`,
  );
  err.code = 'AI_BLOCKED';
  return err;
}

function guessMime(fileID, fileContentType) {
  if (fileContentType && /^image\//i.test(fileContentType)) return fileContentType;
  const lower = String(fileID || '').toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  return 'image/jpeg';
}

function httpRequest(url, options = {}) {
  const method = options.method || 'GET';
  const body = options.body;
  const wait = Math.max(3000, Number(options.timeoutMs) || 15000);
  const lib = /^http:\/\//i.test(url) ? http : https;
  return new Promise((resolve, reject) => {
    let settled = false;
    const done = (fn, arg) => {
      if (settled) return;
      settled = true;
      fn(arg);
    };
    const headers = Object.assign({}, options.headers || {});
    const payload = body ? (Buffer.isBuffer(body) ? body : Buffer.from(body)) : null;
    if (payload) {
      headers['Content-Length'] = payload.length;
    }
    const req = lib.request(
      url,
      {
        method,
        headers,
        timeout: wait,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          done(resolve, {
            statusCode: res.statusCode || 0,
            text: Buffer.concat(chunks).toString('utf8'),
          });
        });
      },
    );
    req.on('error', (e) => done(reject, e));
    req.on('timeout', () => {
      req.destroy();
      const err = new Error('请求超时');
      err.code = 'ETIMEDOUT';
      done(reject, err);
    });
    if (payload) req.write(payload);
    req.end();
  });
}

function httpsJson(url, body, timeoutMs, headers) {
  return httpRequest(url, {
    method: 'POST',
    timeoutMs,
    headers: Object.assign({ 'Content-Type': 'application/json' }, headers || {}),
    body: JSON.stringify(body),
  }).then((res) => {
    let json = null;
    try {
      json = res.text ? JSON.parse(res.text) : {};
    } catch (e) {
      throw new Error(`文案服务响应异常：${String(res.text || '').slice(0, 120)}`);
    }
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return json;
    }
    const msg =
      (json.error && json.error.message) ||
      String(res.text || '').slice(0, 200) ||
      `HTTP ${res.statusCode}`;
    const err = new Error(msg);
    err.status = res.statusCode;
    err.retryable =
      res.statusCode === 429 ||
      res.statusCode === 503 ||
      /quota|rate|limit|insufficient|余额|balance/i.test(msg);
    throw err;
  });
}

function resolveCredential(doc, event = {}) {
  const providerId = String((event && event.providerId) || '').trim();
  const eventType = String((event && event.type) || '').trim().toLowerCase();
  let baseURL = normalizeBaseURL((event && event.baseURL) || '');
  let apiKey = String((event && event.apiKey) || '').trim();
  let model = String((event && event.model) || '').trim();
  let name = '';

  let provider = null;
  if (providerId) {
    provider = (doc.providers || []).find((p) => p.id === providerId) || null;
  }
  const eventHintsCloudbase =
    eventType === 'cloudbase' ||
    baseURL === 'cloudbase' ||
    providerId === 'cloudbase_experience';

  if (!provider && !eventHintsCloudbase && !baseURL && !apiKey) {
    provider = getActiveProvider(doc);
  }

  let type = 'custom';
  if (provider) {
    name = provider.name;
    if (eventHintsCloudbase || isCloudbaseProvider(provider)) {
      type = 'cloudbase';
      baseURL = 'cloudbase';
      apiKey = '';
    } else {
      type = 'custom';
      if (!baseURL) baseURL = provider.baseURL;
      if (!apiKey || looksMaskedApiKey(apiKey)) apiKey = provider.apiKey;
    }
    if (!model) model = provider.model || (provider.models && provider.models[0]) || '';
  } else if (eventHintsCloudbase) {
    type = 'cloudbase';
    baseURL = 'cloudbase';
    apiKey = '';
    name = '云开发体验模型';
    if (!model) model = CLOUDBASE_VISION_MODEL;
  }

  return {
    provider,
    providerId: (provider && provider.id) || providerId || '',
    type,
    name,
    baseURL,
    apiKey,
    model,
  };
}

async function fetchCloudbaseModels() {
  const models = mergeCloudbaseModels();
  return {
    ok: true,
    data: {
      baseURL: 'cloudbase',
      statusCode: 200,
      models,
      modelOptions: cloudbaseModelOptions(models),
      visionModels: CLOUDBASE_VISION_MODELS.slice(),
      tip: `已刷新成长计划 ${models.length} 个方案。支持看图：${CLOUDBASE_VISION_MODELS.join(' / ')}`,
    },
  };
}

async function fetchModels(baseURL, apiKey, type) {
  if (type === 'cloudbase' || baseURL === 'cloudbase') {
    return fetchCloudbaseModels();
  }
  const base = normalizeBaseURL(baseURL);
  if (!base) {
    return { ok: false, code: 'BAD_PARAM', message: '请填写 baseURL' };
  }
  if (!apiKey) {
    return { ok: false, code: 'NO_KEY', message: '请填写 API Key' };
  }
  const res = await httpRequest(`${base}/models`, {
    method: 'GET',
    timeoutMs: 15000,
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  let body = null;
  try {
    body = res.text ? JSON.parse(res.text) : null;
  } catch (e) {
    body = null;
  }
  if (res.statusCode < 200 || res.statusCode >= 300) {
    const msg =
      (body && body.error && body.error.message) ||
      String(res.text || '').slice(0, 200) ||
      `HTTP ${res.statusCode}`;
    return {
      ok: false,
      code: 'MODELS_FAIL',
      message: `加载模型失败：${msg}`,
      data: { baseURL: base, statusCode: res.statusCode },
    };
  }
  const list = [];
  const rows = (body && body.data) || [];
  if (Array.isArray(rows)) {
    rows.forEach((row) => {
      const id = String((row && (row.id || row.name)) || '').trim();
      if (id) list.push(id);
    });
  }
  const models = normalizeModels(list.length ? list : DEFAULT_MODELS);
  return {
    ok: true,
    data: {
      baseURL: base,
      statusCode: res.statusCode,
      models,
      tip: models.length
        ? `已加载 ${models.length} 个模型，请选择后保存`
        : '接口成功但未返回模型列表',
    },
  };
}

async function pingCloudbase(cred) {
  const modelName = cred.model || CLOUDBASE_VISION_MODEL;
  try {
    const model = getCloudAiModel();
    const result = await model.generateText({
      model: modelName,
      messages: [{ role: 'user', content: '回复两个字：正常' }],
    });
    const text = String((result && result.text) || '').trim();
    const apiOk = !!text && !(result && result.error);
    return {
      ok: true,
      data: {
        base: 'cloudbase',
        statusCode: apiOk ? 200 : 500,
        apiOk,
        providerId: cred.providerId,
        name: cred.name || '云开发体验模型',
        hasKeys: true,
        keyCount: 0,
        model: modelName,
        models: CLOUDBASE_EXPERIENCE_MODELS.slice(0, 8),
        tip: apiOk
          ? `云开发体验模型连通正常（${modelName}）。${
              CLOUDBASE_VISION_MODELS.includes(modelName)
                ? '当前方案支持看图，可用于封面生成'
                : `注意：${modelName} 不支持图片，封面生成会自动改用 ${CLOUDBASE_VISION_MODELS.join(
                    ' / ',
                  )}`
            }`
          : `调用返回异常：${String((result && result.error) || '无文本').slice(0, 120)}。请确认控制台已开通成长计划体验能力`,
        bodyOk: apiOk,
      },
    };
  } catch (e) {
    return {
      ok: false,
      code: e.code || 'PING_FAIL',
      message: `云开发体验不可用：${e.message || e}。请确认：1) 控制台已开通成长计划体验；2) 已开体验模型；3) 已升级并部署 generatePackCopy`,
      data: {
        base: 'cloudbase',
        hasKeys: true,
        providerId: cred.providerId,
        name: cred.name || '云开发体验模型',
      },
    };
  }
}

/** 检测连通性 */
async function pingApi(doc, event = {}) {
  const cred = resolveCredential(doc, event);
  // 云开发体验不走 HTTP + API Key
  if (cred.type === 'cloudbase') {
    return pingCloudbase(cred);
  }
  const base = cred.baseURL;
  if (!base || base === 'cloudbase') {
    return {
      ok: false,
      code: 'NO_CONFIG',
      message: '尚未配置文案服务：可添加「云开发体验」或填写自备 baseURL / API Key',
      data: { base: '', hasKeys: false },
    };
  }
  if (!cred.apiKey) {
    return {
      ok: false,
      code: 'NO_KEY',
      message: '自备接口未配置 API Key（云开发体验模型无需 Key，请用「添加云开发体验」）',
      data: { base, hasKeys: false, providerId: cred.providerId, name: cred.name },
    };
  }
  try {
    const res = await httpRequest(`${base}/models`, {
      method: 'GET',
      timeoutMs: 12000,
      headers: { Authorization: `Bearer ${cred.apiKey}` },
    });
    let body = null;
    try {
      body = res.text ? JSON.parse(res.text) : null;
    } catch (e) {
      body = null;
    }
    const apiOk = res.statusCode >= 200 && res.statusCode < 300;
    const modelsFromApi = [];
    if (apiOk && body && Array.isArray(body.data)) {
      body.data.forEach((row) => {
        const id = String((row && (row.id || row.name)) || '').trim();
        if (id) modelsFromApi.push(id);
      });
    }
    const selected =
      cred.model ||
      (cred.provider && cred.provider.model) ||
      (modelsFromApi[0] || DEFAULT_MODELS[0]);
    return {
      ok: true,
      data: {
        base,
        statusCode: res.statusCode,
        apiOk,
        providerId: cred.providerId,
        name: cred.name || '',
        hasKeys: true,
        keyCount: 1,
        model: selected,
        models: normalizeModels(
          modelsFromApi.length
            ? modelsFromApi
            : (cred.provider && cred.provider.models) || [selected],
        ).slice(0, 8),
        tip: apiOk
          ? `连通正常（${cred.name || base}），可生成文案`
          : `已访问 ${base}，但未通过鉴权（HTTP ${res.statusCode}）。请检查 API Key`,
        raw: String(res.text || '').slice(0, 160),
        bodyOk: !!(body && (body.data || body.object)),
      },
    };
  } catch (e) {
    return {
      ok: false,
      code: 'PING_FAIL',
      message: `无法访问文案接口（${base}）：${e.message || e}`,
      data: {
        base,
        hasKeys: !!cred.apiKey,
        providerId: cred.providerId,
        name: cred.name || '',
      },
    };
  }
}

function extractJsonObject(text) {
  const raw = String(text || '').trim();
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch (e) {
    /* try fenced / substring */
  }
  const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) {
    try {
      return JSON.parse(fence[1].trim());
    } catch (e) {
      /* continue */
    }
  }
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try {
      return JSON.parse(raw.slice(start, end + 1));
    } catch (e) {
      return null;
    }
  }
  return null;
}

const CONTENT_TYPE_LABELS = {
  emoji: '表情',
  wallpaper: '壁纸',
  avatar: '头像',
  video: '视频',
};

function normalizeContentType(value) {
  const t = String(value || '').trim();
  return CONTENT_TYPE_LABELS[t] ? t : 'emoji';
}

function contentTypeLabel(value) {
  return CONTENT_TYPE_LABELS[normalizeContentType(value)];
}

function buildPrompt(categoryName, includeArticle, contentType) {
  const type = normalizeContentType(contentType);
  const typeName = contentTypeLabel(type);
  const theme = String(categoryName || '').trim() || typeName;
  const typeHint =
    type === 'wallpaper'
      ? '这是壁纸合集：文案侧重封面构图、色调、氛围与锁屏/桌面观感，不要写成表情包。'
      : type === 'avatar'
        ? '这是头像合集：文案侧重封面人物气质、五官神态与社交头像场景，不要写成表情包。'
        : type === 'video'
          ? '这是视频合集：文案侧重封面动态感与短视频氛围，不要写成静态表情包。'
          : '这是表情合集：必须先看封面里具体在演什么（表情、动作、道具、分镜），标题和简介都要落到这些画面细节，不要空泛夸「可爱/好用」。';
  const articleBlock = includeArticle
    ? `3. article：适合发「微信公众号」的推文正文（纯文本，可分段），约 280～520 字。
   - 先写封面里在演的戏（动作、道具、分镜），再轻提聊天用法；聊天「适合发什么」最多配菜，不要写成适用场景说明书。
   - 多格封面时至少点到 3 个具体画面细节（例如卷卫生纸、刷地、干饭、晾衣服、裹毯子），读者读完应能想起画面。
   - 语气口语俏皮，可少量 emoji；结尾轻轻引导去小程序「趣图铺子」查看合集。
   - 不要写 Markdown 标题符号 #，不要编造不存在的价格/活动。
   - 禁止万能起手：「打了很长一段解释又删掉 → 翻出表情」；禁止通篇「这张适合回同事/早上缓冲/勿扰」。

只输出一个 JSON 对象，不要其它说明，格式：
{"title":"...","description":"...","article":"..."}`
    : `不要生成公众号长文，也不要输出 article 字段。

只输出一个 JSON 对象，不要其它说明，格式：
{"title":"...","description":"..."}`;

  return `你是微信生态内容运营助手。请仔细观察这张合集封面图，再结合「合集类型」「主题分类」生成中文文案。语气口语俏皮，可点缀少量 emoji，不要堆砌，更不要写成说明书。

【合集类型】
${typeName}

【主题分类（角色/系列名以它为准，禁止改成别的 IP）】
${theme}

【看图要求 · 很重要】
- 先描述封面里实际看到的内容：角色外观、表情情绪、动作姿势、道具、分镜格子里的文字、配色与画风。
- 角色名用主题「${theme}」；若封面有多格表情，抓住 1～2 个最醒目的场面或梗来写标题。
- ${typeHint}
- 禁止套话标题，例如：「超可爱${theme}」「${theme}表情包合集」「甜甜${theme}来啦」「日常表情合集」这类换皮文案。
- 同一主题不同封面，标题必须能区分画面差异（别人只看标题应能猜到封面大概在干嘛）。

要求：
1. title：小程序列表标题，中文约 8～14 字（可另加 0～2 个 emoji），不要引号。
   - 结构优先：「角色/主题 + 封面里的具体场面或梗」，例如「${theme}崩溃翻白眼」「${theme}举手投降」这种信息密度；不要只写「${theme}${typeName}」。
   - 必须能从封面内容推导出来，避免万能形容词堆砌。
2. description：用户可见简介，3～5 句，可换行，合计约 160～280 字（勿超过 300 字）。
   - 第 1 句点明「${theme}」与合集类型；
   - 中间具体写封面格子在演哪些场面（家务、干饭、翻车、嘴硬等，需与画面相符），可轻提聊天用法但不要做成场景目录；
   - 可提画风或配色感受；结尾一句轻轻邀请保存使用；
   - 语气轻松，emoji 总共 3～6 个即可。
${articleBlock}`;
}

function parseCopyResult(text, includeArticle) {
  const parsed = extractJsonObject(text);
  if (!parsed || !parsed.title) {
    throw new Error('模型未返回有效 JSON，请重试');
  }
  return {
    title: String(parsed.title || '')
      .trim()
      .slice(0, 40),
    description: String(parsed.description || '')
      .trim()
      .slice(0, 800),
    article: includeArticle ? String(parsed.article || '').trim() : '',
    includeArticle: !!includeArticle,
  };
}

function buildVisionMessages(mimeType, base64, categoryName, includeArticle, contentType) {
  // 多模态建议图片在前，避免部分模型忽略封面
  return [
    {
      role: 'user',
      content: [
        {
          type: 'image_url',
          image_url: {
            url: `data:${mimeType};base64,${base64}`,
          },
        },
        {
          type: 'text',
          text: buildPrompt(categoryName, includeArticle, contentType),
        },
      ],
    },
  ];
}

async function callCloudbaseOnce(
  modelName,
  mimeType,
  base64,
  categoryName,
  includeArticle,
  contentType,
) {
  const model = getCloudAiModel();
  const result = await model.generateText({
    model: modelName,
    messages: buildVisionMessages(
      mimeType,
      base64,
      categoryName,
      includeArticle,
      contentType,
    ),
    temperature: 0.9,
  });
  if (result && result.error) {
    const err = new Error(
      typeof result.error === 'string'
        ? result.error
        : (result.error && result.error.message) || '云开发文案服务调用失败',
    );
    err.retryable = /quota|rate|limit|并发|busy/i.test(err.message);
    throw err;
  }
  const text = String((result && result.text) || '').trim();
  return parseCopyResult(text, includeArticle);
}

async function callChatOnce(
  baseURL,
  apiKey,
  model,
  mimeType,
  base64,
  categoryName,
  includeArticle,
  contentType,
) {
  const base = normalizeBaseURL(baseURL);
  const url = `${base}/chat/completions`;
  const body = {
    model,
    messages: buildVisionMessages(
      mimeType,
      base64,
      categoryName,
      includeArticle,
      contentType,
    ),
    temperature: 0.9,
    max_tokens: includeArticle ? 1600 : 700,
    response_format: { type: 'json_object' },
  };
  const json = await httpsJson(url, body, 45000, {
    Authorization: `Bearer ${apiKey}`,
  });
  const text =
    json &&
    json.choices &&
    json.choices[0] &&
    json.choices[0].message &&
    json.choices[0].message.content;
  return parseCopyResult(text, includeArticle);
}

function modelsForProvider(provider) {
  if (!provider) return DEFAULT_MODELS.slice();
  const preferred = String(provider.model || '').trim();
  let list = normalizeModels(provider.models || []);
  // 封面看图：云开发体验优先保证走支持图片的方案
  if (isCloudbaseProvider(provider)) {
    const vision = CLOUDBASE_VISION_MODELS.slice();
    const visionSet = new Set(vision);
    if (preferred && visionSet.has(preferred)) {
      list = [preferred, ...vision.filter((m) => m !== preferred)];
    } else if (preferred && !visionSet.has(preferred)) {
      // 选了纯文本方案：先试看图方案，再回退用户所选（避免静默不看图）
      list = [...vision, preferred, ...list.filter((m) => m !== preferred && !visionSet.has(m))];
    } else {
      list = normalizeModels([...vision, ...list]);
    }
    return list.length ? list : [CLOUDBASE_VISION_MODEL];
  }
  if (preferred) {
    return [preferred, ...list.filter((m) => m !== preferred)];
  }
  if (list.length) return list;
  return DEFAULT_MODELS.slice();
}

async function callWithFailover(
  doc,
  mimeType,
  base64,
  categoryName,
  includeArticle,
  contentType,
) {
  const active = getActiveProvider(doc);
  const cloudbase = isCloudbaseProvider(active);
  if (!active || (!cloudbase && !active.apiKey)) {
    const err = new Error(
      '未配置文案服务：请管理员在 Web 后台「文案服务」添加「云开发体验」或自备 Key 后再用',
    );
    err.code = 'NO_KEY';
    throw err;
  }
  const models = modelsForProvider(active);
  if (!models.length) {
    const err = new Error('未选择方案：请先在 Web 后台刷新列表并选择支持看图的方案后保存');
    err.code = 'NO_MODEL';
    throw err;
  }

  let lastErr = null;
  for (let mi = 0; mi < models.length; mi += 1) {
    const model = models[mi];
    try {
      // eslint-disable-next-line no-await-in-loop
      const data = cloudbase
        ? await callCloudbaseOnce(
            model,
            mimeType,
            base64,
            categoryName,
            includeArticle,
            contentType,
          )
        : await callChatOnce(
            active.baseURL,
            active.apiKey,
            model,
            mimeType,
            base64,
            categoryName,
            includeArticle,
            contentType,
          );
      return {
        ...data,
        model,
        providerId: active.id,
        providerName: active.name,
        baseURL: active.baseURL,
        type: cloudbase ? 'cloudbase' : 'custom',
      };
    } catch (e) {
      lastErr = e;
      console.warn(
        `[generatePackCopy] provider=${active.id} model=${model} base=${active.baseURL} fail`,
        e.message || e,
      );
      if (isNetworkBlocked(e)) {
        throw networkBlockedError(active.baseURL);
      }
      if (/not found|invalid|UNSUPPORTED|404|does not support image|不支持.*图/i.test(e.message || '')) {
        continue;
      }
      if (e.retryable) continue;
    }
  }
  if (isNetworkBlocked(lastErr)) {
    throw networkBlockedError(active.baseURL);
  }
  const tip =
    (lastErr && lastErr.retryable) ||
    /quota|rate|429|insufficient|余额|balance|并发/i.test((lastErr && lastErr.message) || '')
      ? cloudbase
        ? '体验模型限流或并发已满（环境约 5 路），请稍后重试'
        : '余额不足或触发限流，请到对应平台充值后再试'
      : (lastErr && lastErr.message) || '文案生成失败';
  const err = new Error(tip);
  err.code = (lastErr && lastErr.code) || 'GEN_FAIL';
  throw err;
}

async function handleGetConfig() {
  const doc = await getAiDoc(db);
  return { ok: true, data: publicAiDoc(doc) };
}

async function handleSaveConfig(event, openid) {
  const existing = await getAiDoc(db);
  const next = mergeProviders(
    existing,
    event.providers,
    event.activeProviderId != null ? event.activeProviderId : existing.activeProviderId,
  );
  const missingKey = next.providers.find((p) => !isCloudbaseProvider(p) && !p.apiKey);
  if (missingKey) {
    return {
      ok: false,
      code: 'NO_KEY',
      message: `「${missingKey.name}」缺少 API Key`,
    };
  }
  const saved = await saveAiDoc(db, next, { openid });
  return {
    ok: true,
    message: '文案服务配置已保存',
    data: publicAiDoc(saved),
  };
}

async function handleSetActive(event, openid) {
  const providerId = String((event && event.providerId) || '').trim();
  if (!providerId) {
    return { ok: false, code: 'BAD_PARAM', message: '缺少 providerId' };
  }
  const existing = await getAiDoc(db);
  if (!(existing.providers || []).some((p) => p.id === providerId)) {
    return { ok: false, code: 'NOT_FOUND', message: '配置不存在' };
  }
  const saved = await saveAiDoc(
    db,
    { ...existing, activeProviderId: providerId },
    { openid },
  );
  return {
    ok: true,
    message: '已切换当前文案服务配置',
    data: publicAiDoc(saved),
  };
}

async function handleSetModel(event, openid) {
  const providerId = String((event && event.providerId) || '').trim();
  const model = String((event && event.model) || '').trim();
  if (!providerId || !model) {
    return { ok: false, code: 'BAD_PARAM', message: '请指定配置与模型' };
  }
  const existing = await getAiDoc(db);
  const providers = (existing.providers || []).map((p) => {
    if (p.id !== providerId) return p;
    const models = normalizeModels([model, ...(p.models || [])]);
    return normalizeProvider({ ...p, model, models }, p);
  });
  if (!providers.some((p) => p.id === providerId)) {
    return { ok: false, code: 'NOT_FOUND', message: '配置不存在' };
  }
  const saved = await saveAiDoc(
    db,
    { ...existing, providers },
    { openid },
  );
  return {
    ok: true,
    message: '已选择模型',
    data: publicAiDoc(saved),
  };
}

async function handleListModels(event) {
  const doc = await getAiDoc(db);
  const cred = resolveCredential(doc, event);
  try {
    const result = await fetchModels(cred.baseURL, cred.apiKey, cred.type);
    if (result.ok && event && event.persist && cred.providerId) {
      const models = result.data.models || [];
      const providers = (doc.providers || []).map((p) => {
        if (p.id !== cred.providerId) return p;
        const model =
          (p.model && models.includes(p.model) ? p.model : '') || models[0] || p.model || '';
        return normalizeProvider({ ...p, models, model }, p);
      });
      const saved = await saveAiDoc(db, { ...doc, providers }, {});
      result.data.config = publicAiDoc(saved);
      result.data.providerId = cred.providerId;
    }
    return result;
  } catch (e) {
    if (isNetworkBlocked(e)) {
      return {
        ok: false,
        code: 'PING_FAIL',
        message: `无法访问 ${cred.baseURL || '-'}：${e.message || e}`,
      };
    }
    return {
      ok: false,
      code: 'MODELS_FAIL',
      message: e.message || '加载模型失败',
    };
  }
}

function sanitizeSuggestionList(list, maxLength, excludeSet, limit = 6) {
  const cap = Math.max(2, Math.min(40, Math.round(Number(maxLength) || 20)));
  const seen = new Set();
  const out = [];
  for (let i = 0; i < (list || []).length; i += 1) {
    let s = String(list[i] || '')
      .replace(/^[\s\-*•·\d.、)\]】"“”'‘’]+/, '')
      .replace(/["“”'‘’\s]+$/, '')
      .trim();
    if (!s) continue;
    // Drop leaked JSON fragments
    if (/[{}\[\]]/.test(s) || /"suggestions"/i.test(s)) continue;
    if (s.length > cap) s = s.slice(0, cap);
    if (seen.has(s) || (excludeSet && excludeSet.has(s))) continue;
    seen.add(s);
    out.push(s);
    if (out.length >= limit) break;
  }
  return out;
}

function parseTemplateSuggestions(rawText, maxLength, excludeSet, limit = 6) {
  let text = String(rawText || '').trim();
  if (!text) return [];
  // Strip think tags or markdown fences
  text = text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence && fence[1]) text = fence[1].trim();

  const tryJson = (candidate) => {
    try {
      const parsed = JSON.parse(candidate);
      if (Array.isArray(parsed)) return parsed;
      if (parsed && Array.isArray(parsed.suggestions)) return parsed.suggestions;
    } catch (e) {
      /* ignore */
    }
    return null;
  };

  let arr = tryJson(text);
  if (!arr) {
    const m = text.match(/\{[\s\S]*\}/);
    if (m) arr = tryJson(m[0]);
  }
  if (!arr) {
    const arrMatch = text.match(/\[[\s\S]*\]/);
    if (arrMatch) arr = tryJson(arrMatch[0]);
  }
  if (arr) {
    return sanitizeSuggestionList(arr, maxLength, excludeSet, limit);
  }

  // Fallback: split lines only when not looking like truncated JSON
  if (/^\s*[\[{]/.test(text)) return [];
  return sanitizeSuggestionList(text.split(/\r?\n/), maxLength, excludeSet, limit);
}

const USAGE_COLL = 'template_inspiration_usage';

function vipExpireToMs(v) {
  if (v == null || v === '') return 0;
  if (typeof v === 'number') return Number.isFinite(v) && v > 0 ? v : 0;
  if (v instanceof Date) {
    const t = v.getTime();
    return Number.isFinite(t) && t > 0 ? t : 0;
  }
  if (typeof v === 'object') {
    if (typeof v.toDate === 'function') {
      try {
        const t = v.toDate().getTime();
        return Number.isFinite(t) && t > 0 ? t : 0;
      } catch (e) {
        /* ignore */
      }
    }
    if (v.$date != null) {
      const n = Number(v.$date);
      return Number.isFinite(n) && n > 0 ? n : 0;
    }
  }
  const n = Date.parse(String(v));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

async function readInspirationUsage(docId) {
  try {
    const snap = await db.collection(USAGE_COLL).doc(docId).get();
    return snap && snap.data ? snap.data : null;
  } catch (e) {
    return null;
  }
}

async function writeInspirationUsage(docId, data) {
  try {
    await db.collection(USAGE_COLL).doc(docId).set({ data });
  } catch (e) {
    try {
      await db.createCollection(USAGE_COLL);
    } catch (ce) {
      /* ignore if already exists */
    }
    await db.collection(USAGE_COLL).doc(docId).set({ data });
  }
}

async function handleSuggestTemplateText(openid, event) {
  const packId = String(event.packId || '').trim();
  const index = Math.floor(Number(event.index));
  if (!packId || Number.isNaN(index) || index < 0) {
    return { ok: false, code: 'BAD_PARAM', message: '参数错误' };
  }

  // 1. 严格校验会员身份（仅会员可用）
  let user = null;
  try {
    const snap = await db.collection('users').doc(openid).get();
    user = snap && snap.data ? snap.data : null;
  } catch (e) {
    user = null;
  }
  const isVip = !!(user && vipExpireToMs(user.vipExpireAt) > Date.now());
  if (!isVip) {
    return { ok: false, code: 'VIP_ONLY', message: '该功能仅限会员使用' };
  }

  // 2. 每个表情包（按 用户 + 合集 + 槽位）仅限使用一次
  const usageId = `${openid}_${packId}_${index}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  const existing = await readInspirationUsage(usageId);
  if (existing) {
    return {
      ok: true,
      data: {
        suggestions: Array.isArray(existing.suggestions) ? existing.suggestions : [],
        used: true,
        alreadyUsed: true,
      },
    };
  }

  const maxLength = Math.max(2, Math.min(40, Math.round(Number(event.maxLength) || 20)));
  const count = Math.max(3, Math.min(6, Math.round(Number(event.count) || 5)));
  const currentText = String(event.currentText || '').trim().slice(0, 60);
  const defaultText = String(event.defaultText || '').trim().slice(0, 60);
  const label = String(event.label || '').trim().slice(0, 24);
  const prevPresets = Array.isArray(event.presets)
    ? event.presets.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 20)
    : [];

  const excludeSet = new Set([...prevPresets, currentText, defaultText].filter(Boolean));
  const refText = defaultText || currentText;
  const targetLen = refText ? Math.min(maxLength, Math.max(3, refText.length + 2)) : Math.min(maxLength, 10);

  const avoidText = Array.from(excludeSet).slice(0, 12).join('、');
  const prompt = [
    `你是一个幽默、接地气的微信表情包文案创作者。`,
    `请随机生成 ${count} 条适合填在表情包里的短文案。`,
    refText ? `参考原文案的语气与句式：「${refText}」` : '',
    label && !/^文字\s*\d+$/.test(label) ? `文字位说明：${label}` : '',
    `要求：`,
    `1. 每条不超过 ${maxLength} 个字，尽量控制在 ${targetLen} 字左右，适合手机表情包一眼看清。`,
    `2. 风格多样有趣（如打工人吐槽、可爱撒娇、发疯文学、社恐/摸鱼、好友互怼、暖心祝福），接地气不说教。`,
    `3. 不要包含敏感词、政治/低俗/广告内容，不要带引号或序号。`,
    avoidText ? `4. 不要与这些已有文案重复或雷同：${avoidText}。` : '',
    `只输出 JSON：{"suggestions":["文案1","文案2",...]}`,
  ]
    .filter(Boolean)
    .join('\n');

  const modelCandidates = ['deepseek-v4.1-flash', 'hy4', 'hy3', 'hy4-preview'];
  let lastErr = null;
  let aiModel = null;
  try {
    aiModel = getCloudAiModel();
  } catch (e) {
    lastErr = e;
  }

  const finishSuccess = async (suggestions, modelName) => {
    await writeInspirationUsage(usageId, {
      openid,
      packId,
      index,
      suggestions,
      model: modelName || '',
      createdAt: db.serverDate(),
    });
    return {
      ok: true,
      data: {
        suggestions,
        model: modelName || '',
        used: true,
        alreadyUsed: false,
      },
    };
  };

  if (aiModel) {
    for (let i = 0; i < modelCandidates.length; i += 1) {
      const m = modelCandidates[i];
      try {
        // eslint-disable-next-line no-await-in-loop
        const result = await aiModel.generateText({
          model: m,
          messages: [{ role: 'user', content: prompt }],
        });
        const raw = String((result && result.text) || '').trim();
        const suggestions = parseTemplateSuggestions(raw, maxLength, excludeSet, count);
        if (suggestions.length) {
          return await finishSuccess(suggestions, m);
        }
        lastErr = new Error('暂未找到合适文案，请稍后重试');
      } catch (e) {
        lastErr = e;
        console.warn(`[suggestTemplateText] cloudbase model=${m} fail`, e.message || e);
      }
    }
  }

  // Fallback to configured custom OpenAI-compatible provider if available
  try {
    const doc = await getAiDoc(db);
    const active = getActiveProvider(doc);
    if (active && !isCloudbaseProvider(active) && active.baseURL && active.apiKey) {
      const model = active.model || (Array.isArray(active.models) && active.models[0]) || DEFAULT_MODELS[0];
      const endpoint = `${normalizeBaseURL(active.baseURL)}/chat/completions`;
      const res = await httpRequest(endpoint, {
        method: 'POST',
        timeoutMs: 20000,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${active.apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.95,
        }),
      });
      if (res.statusCode >= 200 && res.statusCode < 300) {
        const parsed = JSON.parse(res.text || '{}');
        const content =
          parsed &&
          parsed.choices &&
          parsed.choices[0] &&
          parsed.choices[0].message &&
          parsed.choices[0].message.content;
        const suggestions = parseTemplateSuggestions(content, maxLength, excludeSet, count);
        if (suggestions.length) {
          return await finishSuccess(suggestions, model);
        }
      }
    }
  } catch (e) {
    lastErr = lastErr || e;
    console.warn('[suggestTemplateText] custom provider fail', e.message || e);
  }

  return {
    ok: false,
    code: 'SUGGEST_FAIL',
    message: '文案推荐失败，请稍后重试',
  };
}

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  if (!OPENID) {
    return { ok: false, code: 'NO_OPENID', message: '请先登录' };
  }

  const action = (event && event.action) || 'generate';

  // 会员专属：改字表情随机推荐文案（每个表情包仅限一次）
  if (action === 'suggestTemplateText') {
    try {
      return await handleSuggestTemplateText(OPENID, event || {});
    } catch (e) {
      console.error(e);
      return {
        ok: false,
        code: e.code || 'SUGGEST_FAIL',
        message: '文案推荐失败，请稍后重试',
      };
    }
  }

  if (!assertAdmin(OPENID)) {
    return { ok: false, code: 'FORBIDDEN', message: '无管理权限' };
  }

  try {
    if (action === 'getConfig') {
      return await handleGetConfig();
    }
    if (action === 'saveConfig') {
      return await handleSaveConfig(event, OPENID);
    }
    if (action === 'setActive') {
      return await handleSetActive(event, OPENID);
    }
    if (action === 'setModel') {
      return await handleSetModel(event, OPENID);
    }
    if (action === 'listModels') {
      return await handleListModels(event);
    }
    if (action === 'ping') {
      const doc = await getAiDoc(db);
      return await pingApi(doc, event);
    }

    const coverFileID = (event && event.coverFileID) || '';
    const contentType = normalizeContentType(event && event.contentType);
    const categoryName = String((event && event.categoryName) || '').trim();
    const includeArticle = !!(event && event.includeArticle);
    const promptTheme = categoryName || contentTypeLabel(contentType);
    if (!promptTheme) {
      return { ok: false, code: 'BAD_PARAM', message: '请先选择主题分类' };
    }
    if (!coverFileID || !String(coverFileID).startsWith('cloud://')) {
      return { ok: false, code: 'BAD_PARAM', message: '请先上传封面' };
    }

    const doc = await getAiDoc(db);
    const dl = await cloud.downloadFile({ fileID: coverFileID });
    const buf = dl.fileContent;
    if (!buf || !buf.length) {
      return { ok: false, code: 'EMPTY_FILE', message: '封面下载失败' };
    }
    if (buf.length > 3.5 * 1024 * 1024) {
      return {
        ok: false,
        code: 'TOO_LARGE',
        message: '封面过大，请换一张更小的图再试',
      };
    }
    const mimeType = guessMime(coverFileID, dl.contentType);
    const base64 = buf.toString('base64');
    const data = await callWithFailover(
      doc,
      mimeType,
      base64,
      promptTheme,
      includeArticle,
      contentType,
    );
    return {
      ok: true,
      data: { ...data, categoryName: promptTheme, contentType },
    };
  } catch (e) {
    console.error(e);
    return {
      ok: false,
      code: e.code || 'GEN_FAIL',
      message: e.message || '生成失败',
    };
  }
};
