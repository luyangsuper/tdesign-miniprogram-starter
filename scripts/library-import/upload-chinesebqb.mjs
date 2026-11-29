/**
 * ChineseBQB 表情包导入（zhaoolee/ChineseBQB 开放 catalog）
 *
 * 索引：https://zhaoolee.com/ChineseBQB/catalog/{index,search}.json
 * 原图：https://zhaoolee.com/ChineseBQB/{src}
 *
 * 用法：
 *   node scripts/library-import/upload-chinesebqb.mjs --dry --limit 5
 *   node scripts/library-import/upload-chinesebqb.mjs --limit 30 --concurrency 8
 *   node scripts/library-import/upload-chinesebqb.mjs --category 罗翔
 *   node scripts/library-import/upload-chinesebqb.mjs --concurrency 8
 *   node scripts/library-import/upload-chinesebqb.mjs --fresh   # 重拉索引
 *
 * 需要 .env：TCB_ENV / TCB_SECRET_ID / TCB_SECRET_KEY
 */

import fs from 'fs';
import path from 'path';
import https from 'https';
import http from 'http';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const OUT = path.join(__dirname, 'out');
const CACHE = path.join(OUT, 'chinesebqb');

const CDN_BASE = 'https://zhaoolee.com/ChineseBQB/';
const INDEX_URL = `${CDN_BASE}catalog/index.json`;
const SEARCH_URL = `${CDN_BASE}catalog/search.json`;

/** 微信小程序审核高风险：政治敏感分类跳过 */
const SKIP_FOLDER_RE = /反港独|港独|台独|疆独|藏独/i;

const SOURCE = {
  id: 'chinesebqb',
  title: '中文表情包博物馆',
  subtitle: '合集',
  desc: '115 主题 · 约 5800 张 · 来自 ChineseBQB 开源整理',
  uiTemplate: 'animated_multiformat',
  formatsDefault: ['gif', 'png', 'jpg', 'webp'],
  sort: 55,
  enabled: true,
  status: 'published',
  costs: { anim: 0, static: 0 },
  meta: {
    kind: 'chinesebqb',
    license: '原素材未统一授权；版权归各权利人；仓库仅作整理展示',
    attribution: 'zhaoolee/ChineseBQB',
    homepage: 'https://github.com/zhaoolee/ChineseBQB',
  },
};

function loadDotEnv() {
  for (const p of [path.join(ROOT, '.env'), path.join(__dirname, '.env.tcb')]) {
    if (!fs.existsSync(p)) continue;
    fs.readFileSync(p, 'utf8')
      .split(/\r?\n/)
      .forEach((line) => {
        const s = line.trim();
        if (!s || s.startsWith('#')) return;
        const i = s.indexOf('=');
        if (i <= 0) return;
        const k = s.slice(0, i).trim();
        let v = s.slice(i + 1).trim();
        if (
          (v.startsWith('"') && v.endsWith('"')) ||
          (v.startsWith("'") && v.endsWith("'"))
        ) {
          v = v.slice(1, -1);
        }
        if (!process.env[k]) process.env[k] = v;
      });
  }
}

loadDotEnv();

function parseArgs(argv) {
  const out = {
    limit: 0,
    concurrency: 8,
    skipExisting: true,
    dry: false,
    fresh: false,
    category: '',
  };
  for (let i = 2; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--limit') out.limit = Math.max(0, Number(argv[++i]) || 0);
    else if (a === '--concurrency')
      out.concurrency = Math.max(1, Math.min(16, Number(argv[++i]) || 8));
    else if (a === '--no-skip') out.skipExisting = false;
    else if (a === '--dry') out.dry = true;
    else if (a === '--fresh') out.fresh = true;
    else if (a === '--category') out.category = String(argv[++i] || '').trim();
  }
  return out;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function ensureDir(p) {
  if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
}

function fileFmt(nameOrPath) {
  const ext = path
    .extname(String(nameOrPath || ''))
    .toLowerCase()
    .replace(/^\./, '');
  if (ext === 'jpeg') return 'jpg';
  if (['gif', 'webp', 'png', 'jpg'].includes(ext)) return ext;
  return '';
}

function shortTitle(title) {
  const t = String(title || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!t) return '未命名';
  // 去掉「表情包三巨头」等前缀噪音，保留中文核心名
  const cleaned = t
    .replace(/^[\w]+\s*表情包三巨头\s*/u, '')
    .replace(/表情包三巨头\s*/gu, '')
    .trim();
  return (cleaned || t).slice(0, 16);
}

async function httpGetBufferFetch(url, timeoutMs = 90000) {
  if (typeof fetch !== 'function') throw new Error('no fetch');
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'emojiShare-library-import/1.0',
        Accept: '*/*',
      },
      signal: ctrl ? ctrl.signal : undefined,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
    return Buffer.from(await res.arrayBuffer());
  } catch (e) {
    if (e && e.name === 'AbortError') throw new Error(`下载超时 ${url}`);
    throw e;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function httpGetBufferLegacy(url, redirectLeft = 4) {
  return new Promise((resolve, reject) => {
    const lib = /^http:\/\//i.test(url) ? http : https;
    const req = lib.get(
      url,
      {
        headers: {
          'User-Agent': 'emojiShare-library-import/1.0',
          Accept: '*/*',
        },
        timeout: 90000,
      },
      (res) => {
        if (
          res.statusCode >= 300 &&
          res.statusCode < 400 &&
          res.headers.location &&
          redirectLeft > 0
        ) {
          res.resume();
          httpGetBufferLegacy(res.headers.location, redirectLeft - 1).then(
            resolve,
            reject,
          );
          return;
        }
        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error(`HTTP ${res.statusCode} ${url}`));
          return;
        }
        const chunks = [];
        res.on('data', (d) => chunks.push(d));
        res.on('end', () => resolve(Buffer.concat(chunks)));
      },
    );
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error(`下载超时 ${url}`));
    });
  });
}

async function httpGetBuffer(url) {
  if (typeof fetch === 'function') return httpGetBufferFetch(url);
  return httpGetBufferLegacy(url);
}

async function httpGetBufferRetry(url, tries = 3) {
  let lastErr;
  for (let i = 0; i < tries; i += 1) {
    try {
      // eslint-disable-next-line no-await-in-loop
      return await httpGetBuffer(url);
    } catch (e) {
      lastErr = e;
      const msg = String((e && e.message) || e);
      const retryable =
        /HTTP 403|HTTP 429|下载超时|ECONNRESET|ETIMEDOUT|fetch failed|AggregateError|AbortError/i.test(
          msg,
        );
      if (!retryable || i === tries - 1) break;
      // eslint-disable-next-line no-await-in-loop
      await sleep(500 * (i + 1) * (i + 1));
    }
  }
  throw lastErr;
}

async function createCloudApp() {
  const env =
    process.env.TCB_ENV ||
    process.env.CLOUDBASE_ENV ||
    'cloud1-d4g0731mc55f853ef';
  const secretId =
    process.env.TCB_SECRET_ID || process.env.TENCENTCLOUD_SECRETID || '';
  const secretKey =
    process.env.TCB_SECRET_KEY || process.env.TENCENTCLOUD_SECRETKEY || '';
  if (!secretId || !secretKey) {
    throw new Error('缺少 TCB_SECRET_ID / TCB_SECRET_KEY（写在项目根 .env）');
  }
  const tcb = await import('@cloudbase/node-sdk');
  return tcb.default.init({ env, secretId, secretKey });
}

async function uploadBuffer(app, buf, cloudPath) {
  const result = await app.uploadFile({ cloudPath, fileContent: buf });
  return result.fileID || result.fileId || '';
}

async function mapPool(items, concurrency, worker) {
  const ret = new Array(items.length);
  let cursor = 0;
  async function run() {
    for (;;) {
      const i = cursor;
      cursor += 1;
      if (i >= items.length) return;
      ret[i] = await worker(items[i], i);
    }
  }
  const n = Math.min(concurrency, items.length || 1);
  await Promise.all(Array.from({ length: n }, () => run()));
  return ret;
}

function unwrapDoc(snap) {
  let data = snap && snap.data;
  if (Array.isArray(data)) data = data[0] || null;
  if (!data || typeof data !== 'object') return null;
  if (!Object.keys(data).length) return null;
  return data;
}

async function readDoc(db, collection, docId) {
  try {
    const snap = await db.collection(collection).doc(docId).get();
    return unwrapDoc(snap);
  } catch (e) {
    return null;
  }
}

async function upsertDoc(db, collection, docId, data, createExtra = {}) {
  const existing = await readDoc(db, collection, docId);
  const ref = db.collection(collection).doc(docId);
  if (existing) {
    await ref.update(data);
    return 'update';
  }
  await ref.set({ ...data, ...createExtra });
  return 'set';
}

async function ensureSource(db, source, groupCount) {
  const now = Date.now();
  await upsertDoc(
    db,
    'lib_sources',
    source.id,
    { ...source, updatedAt: now },
    {
      itemCount: 0,
      groupCount: Number(groupCount) || 0,
      downloadCount: 0,
      createdAt: now,
    },
  );
}

async function ensureGroups(db, sourceId, groups) {
  const now = Date.now();
  let ok = 0;
  let fail = 0;
  for (const g of groups) {
    const key = String((g && g.key) || '').trim();
    if (!key) continue;
    const docId = `${sourceId}_${key}`;
    try {
      // eslint-disable-next-line no-await-in-loop
      await upsertDoc(
        db,
        'lib_groups',
        docId,
        {
          sourceId,
          externalKey: key,
          title: String((g && g.title) || key),
          emoji: '',
          sort: Number((g && g.sort) || 0),
          status: 'published',
          updatedAt: now,
        },
        { itemCount: 0, createdAt: now },
      );
      ok += 1;
    } catch (e) {
      fail += 1;
      console.warn(`[ensureGroups] ${docId}`, (e && e.message) || e);
    }
  }
  // 校验是否真写进库（此前曾出现「看似成功、库内 0 条」）
  try {
    const c = await db.collection('lib_groups').where({ sourceId }).count();
    console.log(
      `[ensureGroups] ${sourceId} wrote ok=${ok} fail=${fail} db=${c.total}`,
    );
    if ((c.total || 0) < Math.min(ok, 1)) {
      throw new Error(`lib_groups 写入后仍为空（sourceId=${sourceId}）`);
    }
  } catch (e) {
    if (/仍为空/.test(String(e && e.message))) throw e;
    console.warn('[ensureGroups] count', (e && e.message) || e);
  }
}

async function refreshCounts(db, sourceId, groupCount, itemCountHint) {
  try {
    let itemCount = Number(itemCountHint);
    if (!Number.isFinite(itemCount) || itemCount < 0) {
      const c = await db
        .collection('lib_items')
        .where({ sourceId, status: 'published' })
        .count();
      itemCount = c.total;
    }
    await db.collection('lib_sources').doc(sourceId).update({
      itemCount,
      groupCount: Math.max(0, Number(groupCount) || 0),
      updatedAt: Date.now(),
    });
  } catch (e) {
    console.warn(`[refreshCounts] ${sourceId}`, (e && e.message) || e);
  }
}

async function loadJsonCache(url, cacheName, force = false) {
  ensureDir(CACHE);
  const cachePath = path.join(CACHE, cacheName);
  if (!force && fs.existsSync(cachePath)) {
    try {
      const j = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
      console.log(`[cache] reuse ${cacheName}`);
      return j;
    } catch (e) {
      /* fetch */
    }
  }
  console.log(`[fetch] ${url}`);
  const buf = await httpGetBufferRetry(url);
  fs.writeFileSync(cachePath, buf);
  return JSON.parse(buf.toString('utf8'));
}

function mediaUrl(src) {
  const rel = String(src || '')
    .replace(/^\.\//, '')
    .replace(/^\/+/, '');
  return `${CDN_BASE}${rel}`;
}

function hashFromSrc(src) {
  const base = path.basename(String(src || ''), path.extname(String(src || '')));
  return base.slice(0, 40) || 'x';
}

function buildCatalog(index, searchItems) {
  const cats = Array.isArray(index.categories) ? index.categories : [];
  const byFolder = new Map();
  cats.forEach((c, i) => {
    if (!c || !c.folder) return;
    if (SKIP_FOLDER_RE.test(c.folder) || SKIP_FOLDER_RE.test(c.title || '')) {
      console.warn(`[skip-cat] ${c.slug || c.folder}（审核敏感）`);
      return;
    }
    byFolder.set(c.folder, {
      slug: String(c.slug || `bqb-${c.number || i}`).toLowerCase(),
      number: String(c.number || ''),
      title: shortTitle(c.title || c.folder),
      folder: c.folder,
      // 与 catalog 顺序一致（新主题在前）；listGroups orderBy sort asc
      sort: (i + 1) * 10,
    });
  });

  // ensureGroups 认 g.key；这里必须带 key（= slug）
  const groups = [...byFolder.values()]
    .sort((a, b) => a.sort - b.sort)
    .map((g) => ({
      key: g.slug,
      title: g.title,
      sort: g.sort,
      folder: g.folder,
    }));
  const groupBySlug = new Map(groups.map((g) => [g.key, g]));

  const rows = [];
  let skipped = 0;
  for (const it of searchItems || []) {
    const meta = byFolder.get(it.folder);
    if (!meta) {
      skipped += 1;
      continue;
    }
    const fmt = fileFmt(it.src || it.name || it.path);
    if (!fmt) {
      skipped += 1;
      continue;
    }
    const id = String(it.id || hashFromSrc(it.src)).slice(0, 24);
    const stem = String(it.label || path.basename(it.name || '', path.extname(it.name || '')))
      .replace(/[^\w\u4e00-\u9fff-]+/g, '-')
      .slice(0, 40);
    rows.push({
      groupKey: meta.slug,
      categoryTitle: meta.title,
      folder: meta.folder,
      file: `${id}.${fmt}`,
      fmt,
      stem: stem || id,
      externalKey: `${meta.slug}_${id}`.slice(0, 96),
      sort: rows.length + 1,
      url: mediaUrl(it.src),
      animated: !!it.animated,
      width: Number(it.width) || 0,
      height: Number(it.height) || 0,
      bytes: Number(it.bytes) || 0,
    });
  }

  return { groups, groupBySlug, rows, skipped };
}

async function main() {
  const args = parseArgs(process.argv);
  console.log('[upload-chinesebqb]', args);
  ensureDir(OUT);
  ensureDir(CACHE);

  const index = await loadJsonCache(INDEX_URL, 'index.json', !!args.fresh);
  const searchItems = await loadJsonCache(SEARCH_URL, 'search.json', !!args.fresh);
  if (!Array.isArray(searchItems)) {
    throw new Error('search.json 格式异常（期望数组）');
  }

  let { groups, rows, skipped } = buildCatalog(index, searchItems);

  if (args.category) {
    const want = args.category.toLowerCase();
    groups = groups.filter(
      (g) =>
        g.slug === want ||
        g.slug.includes(want) ||
        g.title.includes(args.category) ||
        g.folder.toLowerCase().includes(want),
    );
    const allow = new Set(groups.map((g) => g.slug));
    rows = rows.filter((r) => allow.has(r.groupKey));
    if (!rows.length) {
      throw new Error(`未找到分类 --category ${args.category}`);
    }
  }

  const limited = args.limit > 0 ? rows.slice(0, args.limit) : rows;
  console.log(
    `[chinesebqb] groups=${groups.length} items=${limited.length}/${rows.length} skipped=${skipped} concurrency=${args.concurrency}`,
  );

  if (args.dry) {
    limited.slice(0, 10).forEach((r) => {
      console.log(`[dry] ${r.groupKey}/${r.file} ← ${r.url}`);
    });
    if (limited.length > 10) console.log(`[dry] … 共 ${limited.length} 条`);
    return;
  }

  const app = await createCloudApp();
  const db = app.database();
  await ensureSource(db, SOURCE, groups.length);
  await ensureGroups(db, SOURCE.id, groups);

  let ok = 0;
  let skip = 0;
  let fail = 0;
  let done = 0;

  await mapPool(limited, args.concurrency, async (row) => {
    const docId = `${SOURCE.id}_${row.externalKey}`
      .replace(/[^\w.-]/g, '_')
      .slice(0, 120);
    try {
      const existing = await readDoc(db, 'lib_items', docId);
      const prevFiles = (existing && existing.files) || {};
      const needUpload = !prevFiles[row.fmt] || !args.skipExisting;
      if (!needUpload) {
        skip += 1;
        return;
      }

      const buf = await httpGetBufferRetry(row.url);
      if (!buf || buf.length < 32) {
        fail += 1;
        return;
      }
      const cloudPath = `library/${SOURCE.id}/${row.groupKey}/${row.file}`;
      const fileID = await uploadBuffer(app, buf, cloudPath);
      if (!fileID) {
        fail += 1;
        return;
      }

      const files = { ...prevFiles, [row.fmt]: fileID };
      const now = Date.now();
      await upsertDoc(
        db,
        'lib_items',
        docId,
        {
          sourceId: SOURCE.id,
          groupId: `${SOURCE.id}_${row.groupKey}`,
          groupKey: row.groupKey,
          externalKey: row.externalKey,
          name: `${row.categoryTitle} ${row.stem}`.slice(0, 80),
          tags: [row.categoryTitle, row.stem, 'chinesebqb']
            .filter(Boolean)
            .slice(0, 12),
          previewFileID:
            files.gif || files.webp || files.png || files.jpg || '',
          previewUrl: '',
          files,
          meta: {
            category: row.categoryTitle,
            folder: row.folder,
            file: row.file,
            fmt: row.fmt,
            animated: row.animated,
            width: row.width,
            height: row.height,
            kind: 'chinesebqb',
            license: SOURCE.meta.license,
            attribution: SOURCE.meta.attribution,
            homepage: SOURCE.meta.homepage,
            mirrored: true,
          },
          sort: row.sort,
          status: 'published',
          updatedAt: now,
        },
        { downloadCount: 0, createdAt: now },
      );
      ok += 1;
    } catch (e) {
      fail += 1;
      console.warn(
        `[fail] ${row.groupKey}/${row.file}`,
        (e && e.message) || e,
      );
    } finally {
      done += 1;
      if (done % 25 === 0 || done === limited.length) {
        console.log(
          `[chinesebqb] ${done}/${limited.length} ok=${ok} skip=${skip} fail=${fail}`,
        );
      }
    }
  });

  await refreshCounts(db, SOURCE.id, groups.length, ok + skip);
  console.log(`[chinesebqb] done ok=${ok} skip=${skip} fail=${fail}`);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error('\n[upload-chinesebqb] 失败：', e.message || e);
    process.exit(1);
  });
