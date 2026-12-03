/**
 * Microsoft Fluent Emoji（github.com/microsoft/fluentui-emoji）3D PNG 入库
 *
 * 只取 Default / 无肤色变体的 3D 静图（MIT）。肤色其它档可后续再扩展。
 *
 * 用法：
 *   node scripts/library-import/upload-fluentui.mjs --dry --limit 5
 *   node scripts/library-import/upload-fluentui.mjs --limit 30 --concurrency 8
 *   node scripts/library-import/upload-fluentui.mjs --resume
 *   node scripts/library-import/upload-fluentui.mjs --fresh   # 重拉 GitHub 目录树
 *
 * 需要 .env：TCB_ENV / TCB_SECRET_ID / TCB_SECRET_KEY
 */

import fs from 'fs';
import path from 'path';
import https from 'https';
import http from 'http';
import { fileURLToPath } from 'url';
import { makeListThumbWebp } from './make-list-thumb.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const OUT = path.join(__dirname, 'out', 'fluentui');
const CATALOG_PATH = path.join(OUT, 'catalog.json');
const PROGRESS_PATH = path.join(OUT, 'progress.json');

const REPO = 'microsoft/fluentui-emoji';
const TREE_URL = `https://api.github.com/repos/${REPO}/git/trees/main?recursive=1`;
const RAW_BASE = `https://raw.githubusercontent.com/${REPO}/main/`;
const JSDELIVR_BASE = `https://cdn.jsdelivr.net/gh/${REPO}@main/`;

const SKIN_DIRS = new Set([
  'Default',
  'Light',
  'Medium-Light',
  'Medium',
  'Medium-Dark',
  'Dark',
]);

const SOURCE = {
  id: 'fluentui',
  title: '微软 Fluent 表情',
  subtitle: '3D',
  desc: '微软 Fluent 立体静图 · MIT · github.com/microsoft/fluentui-emoji',
  uiTemplate: 'animated_multiformat',
  formatsDefault: ['png'],
  sort: 25,
  enabled: true,
  status: 'published',
  costs: { anim: 2, static: 2 },
  meta: {
    kind: 'fluentui',
    license: 'MIT',
    attribution: 'Microsoft Fluent Emoji',
    homepage: 'https://github.com/microsoft/fluentui-emoji',
  },
};

const GROUPS = [
  { key: 'smileys', title: '笑脸与情绪', emoji: '😊', sort: 10 },
  { key: 'people', title: '人物', emoji: '👋', sort: 20 },
  { key: 'animals', title: '动物与自然', emoji: '🐾', sort: 30 },
  { key: 'food', title: '饮食', emoji: '🍕', sort: 40 },
  { key: 'travel', title: '旅行与地点', emoji: '🚀', sort: 50 },
  { key: 'activities', title: '活动与事件', emoji: '🎉', sort: 60 },
  { key: 'objects', title: '物品', emoji: '💡', sort: 70 },
  { key: 'symbols', title: '符号', emoji: '✅', sort: 80 },
  { key: 'flags', title: '旗帜', emoji: '🏁', sort: 90 },
];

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
    resume: true,
    onlySlug: '',
  };
  for (let i = 2; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--limit') out.limit = Math.max(0, Number(argv[++i]) || 0);
    else if (a === '--concurrency')
      out.concurrency = Math.max(1, Math.min(16, Number(argv[++i]) || 8));
    else if (a === '--no-skip') out.skipExisting = false;
    else if (a === '--dry') out.dry = true;
    else if (a === '--fresh') out.fresh = true;
    else if (a === '--resume') out.resume = true;
    else if (a === '--no-resume') out.resume = false;
    else if (a === '--only-slug') out.onlySlug = String(argv[++i] || '').trim();
  }
  return out;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function ensureDir(p) {
  if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
}

function loadJson(p, fallback) {
  try {
    if (!fs.existsSync(p)) return fallback;
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch (e) {
    return fallback;
  }
}

function saveJson(p, data) {
  ensureDir(path.dirname(p));
  fs.writeFileSync(p, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

function slugify(s) {
  return String(s || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function unicodeKey(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_')
    .replace(/_fe0f/g, '');
}

function mapGroup(groupName) {
  const g = String(groupName || '').toLowerCase();
  if (g.includes('smiley') || g.includes('emotion')) return 'smileys';
  if (g.includes('people') || g.includes('body')) return 'people';
  if (g.includes('animal') || g.includes('nature')) return 'animals';
  if (g.includes('food') || g.includes('drink')) return 'food';
  if (g.includes('travel') || g.includes('place')) return 'travel';
  if (g.includes('activit')) return 'activities';
  if (g.includes('object')) return 'objects';
  if (g.includes('symbol')) return 'symbols';
  if (g.includes('flag')) return 'flags';
  return 'objects';
}

async function httpGetBuffer(url, redirectLeft = 4) {
  if (typeof fetch === 'function') {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 90000);
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'emojiShare-library-import/1.0',
          Accept: '*/*',
        },
        signal: ctrl.signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
      return Buffer.from(await res.arrayBuffer());
    } finally {
      clearTimeout(timer);
    }
  }
  return new Promise((resolve, reject) => {
    const lib = /^http:\/\//i.test(url) ? http : https;
    const req = lib.get(
      url,
      {
        headers: {
          'User-Agent': 'emojiShare-library-import/1.0',
          Accept: '*/*',
        },
      },
      (res) => {
        if (
          res.statusCode >= 300 &&
          res.statusCode < 400 &&
          res.headers.location &&
          redirectLeft > 0
        ) {
          res.resume();
          httpGetBuffer(res.headers.location, redirectLeft - 1).then(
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
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve(Buffer.concat(chunks)));
      },
    );
    req.on('error', reject);
    req.setTimeout(90000, () => {
      req.destroy(new Error(`下载超时 ${url}`));
    });
  });
}

async function httpGetJson(url) {
  const buf = await httpGetBuffer(url);
  return JSON.parse(buf.toString('utf8'));
}

async function httpGetBufferRetry(url, tries = 3) {
  let last;
  for (let i = 0; i < tries; i += 1) {
    try {
      // eslint-disable-next-line no-await-in-loop
      return await httpGetBuffer(url);
    } catch (e) {
      last = e;
      // eslint-disable-next-line no-await-in-loop
      await sleep(400 * (i + 1));
    }
  }
  throw last || new Error(`下载失败 ${url}`);
}

async function downloadFirstOk(urls) {
  let last;
  for (const url of urls) {
    try {
      // eslint-disable-next-line no-await-in-loop
      return await httpGetBufferRetry(url);
    } catch (e) {
      last = e;
    }
  }
  throw last || new Error('无可用下载地址');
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

async function ensureSource(db, source) {
  const now = Date.now();
  await upsertDoc(
    db,
    'lib_sources',
    source.id,
    { ...source, updatedAt: now },
    {
      itemCount: 0,
      groupCount: GROUPS.length,
      downloadCount: 0,
      createdAt: now,
    },
  );
}

async function ensureGroups(db, sourceId) {
  const now = Date.now();
  for (const g of GROUPS) {
    const gid = `${sourceId}_${g.key}`;
    // eslint-disable-next-line no-await-in-loop
    await upsertDoc(
      db,
      'lib_groups',
      gid,
      {
        sourceId,
        externalKey: g.key,
        title: g.title,
        emoji: g.emoji,
        sort: g.sort,
        status: 'published',
        updatedAt: now,
      },
      { itemCount: 0, createdAt: now },
    );
  }
}

async function refreshCounts(db, sourceId, itemCountHint) {
  let itemCount =
    itemCountHint != null ? Math.max(0, Number(itemCountHint) || 0) : null;
  if (itemCount == null) {
    try {
      const countRes = await db
        .collection('lib_items')
        .where({ sourceId, status: 'published' })
        .count();
      itemCount = countRes.total || 0;
    } catch (e) {
      itemCount = 0;
    }
  }
  try {
    await db.collection('lib_sources').doc(sourceId).update({
      itemCount,
      groupCount: GROUPS.length,
      enabled: true,
      status: 'published',
      updatedAt: Date.now(),
    });
  } catch (e) {
    console.warn('[refreshCounts]', (e && e.message) || e);
  }
}

async function uploadBuffer(app, buf, cloudPath) {
  const res = await app.uploadFile({
    cloudPath,
    fileContent: buf,
  });
  return (res && (res.fileID || res.fileId)) || '';
}

async function mapPool(items, concurrency, fn) {
  const ret = new Array(items.length);
  let i = 0;
  async function worker() {
    while (i < items.length) {
      const idx = i;
      i += 1;
      // eslint-disable-next-line no-await-in-loop
      ret[idx] = await fn(items[idx], idx);
    }
  }
  const n = Math.min(concurrency, items.length || 1);
  await Promise.all(Array.from({ length: n }, () => worker()));
  return ret;
}

/**
 * 从 recursive tree 解析 Default/无肤色 3D PNG
 * path 形如：
 *   assets/Grinning face/3D/grinning_face_3d.png
 *   assets/Waving hand/Default/3D/waving_hand_3d_default.png
 */
function parseTreeToCatalog(tree) {
  const files = Array.isArray(tree && tree.tree) ? tree.tree : [];
  const pngs = files.filter(
    (f) =>
      f &&
      f.type === 'blob' &&
      typeof f.path === 'string' &&
      f.path.startsWith('assets/') &&
      /\/3D\/[^/]+\.png$/i.test(f.path),
  );

  /** @type {Map<string, any>} */
  const byFolder = new Map();

  for (const f of pngs) {
    const parts = f.path.split('/');
    // assets / name / [skin] / 3D / file.png
    if (parts.length < 4 || parts[0] !== 'assets') continue;
    const folderName = parts[1];
    let skin = '';
    let fileName = '';
    if (parts.length === 4 && parts[2] === '3D') {
      skin = '';
      fileName = parts[3];
    } else if (parts.length === 5 && parts[3] === '3D') {
      skin = parts[2];
      fileName = parts[4];
      if (skin !== 'Default') continue; // 只收 Default
    } else {
      continue;
    }

    const folderPath = `assets/${folderName}`;
    const prev = byFolder.get(folderPath) || {
      folder: folderName,
      folderPath,
      skin: skin || 'none',
      pngPath: '',
      metaPath: `${folderPath}/metadata.json`,
    };
    prev.pngPath = f.path;
    prev.skin = skin || 'none';
    prev.fileName = fileName;
    byFolder.set(folderPath, prev);
  }

  return Array.from(byFolder.values()).sort((a, b) =>
    a.folder.localeCompare(b.folder),
  );
}

async function enrichCatalog(rows, concurrency) {
  const zhMap = loadJson(
    path.join(ROOT, 'cloudfunctions/adminUpsertLibrary/zhEmojiNames.json'),
    {},
  );

  let done = 0;
  await mapPool(rows, concurrency, async (row) => {
    try {
      const meta = await httpGetJson(
        `${RAW_BASE}${row.metaPath.split('/').map(encodeURIComponent).join('/')}`,
      );
      row.cldr = String((meta && meta.cldr) || row.folder || '');
      row.glyph = String((meta && meta.glyph) || '');
      row.unicode = String((meta && meta.unicode) || '');
      row.groupName = String((meta && meta.group) || '');
      row.groupKey = mapGroup(row.groupName);
      const uk = unicodeKey(row.unicode);
      row.zhName =
        (uk && zhMap[uk]) ||
        (uk && zhMap[uk.replace(/_/g, ' ')]) ||
        '';
      row.slug = slugify(row.cldr || row.folder) || slugify(row.fileName);
      row.enName = row.cldr || row.folder;
    } catch (e) {
      row.cldr = row.folder;
      row.glyph = '';
      row.unicode = '';
      row.groupKey = 'objects';
      row.zhName = '';
      row.slug = slugify(row.folder);
      row.enName = row.folder;
      row.metaError = String((e && e.message) || e);
    } finally {
      done += 1;
      if (done % 50 === 0 || done === rows.length) {
        console.log(`[meta] ${done}/${rows.length}`);
      }
    }
  });
  return rows;
}

async function loadCatalog(args) {
  ensureDir(OUT);
  if (!args.fresh && fs.existsSync(CATALOG_PATH)) {
    const cached = loadJson(CATALOG_PATH, null);
    if (cached && Array.isArray(cached.items) && cached.items.length) {
      console.log(`[catalog] cache ${cached.items.length}`);
      return cached.items;
    }
  }

  console.log('[catalog] fetching GitHub tree…');
  const tree = await httpGetJson(TREE_URL);
  let items = parseTreeToCatalog(tree);
  console.log(`[catalog] 3D defaults=${items.length}, enrich metadata…`);
  items = await enrichCatalog(items, Math.min(args.concurrency, 10));
  saveJson(CATALOG_PATH, {
    fetchedAt: Date.now(),
    repo: REPO,
    items,
  });
  return items;
}

async function main() {
  const args = parseArgs(process.argv);
  let items = await loadCatalog(args);

  if (args.onlySlug) {
    const needle = args.onlySlug.toLowerCase();
    items = items.filter(
      (x) =>
        String(x.slug || '').toLowerCase() === needle ||
        String(x.folder || '').toLowerCase().includes(needle),
    );
  }

  const progress = args.resume
    ? loadJson(PROGRESS_PATH, { done: {}, fail: {} })
    : { done: {}, fail: {} };

  if (args.skipExisting) {
    items = items.filter((x) => !progress.done[x.slug]);
  }
  if (args.limit > 0) items = items.slice(0, args.limit);

  console.log(
    `[fluentui] upload ${items.length} concurrency=${args.concurrency} dry=${args.dry}`,
  );

  if (args.dry) {
    console.log(
      items
        .slice(0, 8)
        .map(
          (x) =>
            `${x.slug} | ${x.zhName || x.enName} | ${x.groupKey} | ${x.pngPath}`,
        )
        .join('\n'),
    );
    return;
  }

  const tcb = await import('@cloudbase/node-sdk');
  const app = tcb.default.init({
    env: process.env.TCB_ENV,
    secretId: process.env.TCB_SECRET_ID,
    secretKey: process.env.TCB_SECRET_KEY,
  });
  const db = app.database();

  await ensureSource(db, SOURCE);
  await ensureGroups(db, SOURCE.id);

  let ok = 0;
  let skip = 0;
  let fail = 0;
  let done = 0;

  await mapPool(items, args.concurrency, async (row, idx) => {
    const slug = row.slug || slugify(row.folder);
    const docId = `${SOURCE.id}_${slug}`;
    try {
      const existing = await readDoc(db, 'lib_items', docId);
      const prevFiles = (existing && existing.files) || {};
      if (args.skipExisting && prevFiles.png && prevFiles.listThumb) {
        progress.done[slug] = 1;
        skip += 1;
        done += 1;
        return;
      }

      const urls = [
        `${JSDELIVR_BASE}${row.pngPath}`,
        `${RAW_BASE}${row.pngPath
          .split('/')
          .map(encodeURIComponent)
          .join('/')}`,
      ];
      const buf = await downloadFirstOk(urls);
      let files = { ...prevFiles };
      let fileID = prevFiles.png || '';
      if (!fileID) {
        const cloudPath = `library/${SOURCE.id}/${slug}/${slug}.png`;
        fileID = await uploadBuffer(app, buf, cloudPath);
        if (!fileID) throw new Error('upload empty fileID');
        files.png = fileID;
      }
      if (!files.listThumb) {
        try {
          const thumb = await makeListThumbWebp(buf, { animated: false });
          const thumbId = await uploadBuffer(
            app,
            thumb,
            `library/${SOURCE.id}/${slug}/${slug}.list.webp`,
          );
          if (thumbId) files.listThumb = thumbId;
        } catch (e) {
          console.warn(`[listThumb] ${slug}`, (e && e.message) || e);
        }
      }
      const name = row.zhName || row.enName || slug;
      const now = Date.now();
      await upsertDoc(
        db,
        'lib_items',
        docId,
        {
          sourceId: SOURCE.id,
          groupId: `${SOURCE.id}_${row.groupKey || 'objects'}`,
          groupKey: row.groupKey || 'objects',
          externalKey: slug,
          name,
          tags: [name, row.enName, row.glyph, 'fluentui', '3d']
            .filter(Boolean)
            .slice(0, 12),
          previewFileID: files.listThumb || fileID,
          previewUrl: '',
          files,
          meta: {
            slug,
            zhName: row.zhName || '',
            enName: row.enName || '',
            glyph: row.glyph || '',
            unicode: row.unicode || '',
            skin: row.skin || 'none',
            folder: row.folder,
            pngPath: row.pngPath,
            kind: 'fluentui-3d',
            license: 'MIT',
            mirrored: true,
          },
          sort: idx + 1,
          status: 'published',
          updatedAt: now,
        },
        { downloadCount: 0, createdAt: now },
      );

      progress.done[slug] = 1;
      delete progress.fail[slug];
      ok += 1;
    } catch (e) {
      fail += 1;
      progress.fail[slug] = String((e && e.message) || e);
      console.warn(`[fail] ${slug}`, (e && e.message) || e);
    } finally {
      done += 1;
      if (done % 20 === 0 || done === items.length) {
        saveJson(PROGRESS_PATH, progress);
        console.log(
          `[fluentui] ${done}/${items.length} ok=${ok} skip=${skip} fail=${fail}`,
        );
      }
    }
  });

  saveJson(PROGRESS_PATH, progress);
  await refreshCounts(db, SOURCE.id);
  console.log(`[fluentui] done ok=${ok} skip=${skip} fail=${fail}`);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
