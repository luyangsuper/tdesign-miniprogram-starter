/**
 * 补写 chinesebqb 的 lib_groups（上传时分组未落库会导致源页只有「全部」）
 *
 *   node scripts/library-import/repair-chinesebqb-groups.mjs
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const CACHE = path.join(__dirname, 'out', 'chinesebqb');

const SKIP_FOLDER_RE = /反港独|港独|台独|疆独|藏独/i;
const SOURCE_ID = 'chinesebqb';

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

function shortTitle(title) {
  const t = String(title || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!t) return '未命名';
  const cleaned = t
    .replace(/^[\w]+\s*表情包三巨头\s*/u, '')
    .replace(/表情包三巨头\s*/gu, '')
    .trim();
  return (cleaned || t).slice(0, 16);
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

async function main() {
  const indexPath = path.join(CACHE, 'index.json');
  const searchPath = path.join(CACHE, 'search.json');
  if (!fs.existsSync(indexPath) || !fs.existsSync(searchPath)) {
    throw new Error('缺少缓存 catalog，请先跑一次 upload-chinesebqb');
  }
  const index = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
  const searchItems = JSON.parse(fs.readFileSync(searchPath, 'utf8'));
  const cats = Array.isArray(index.categories) ? index.categories : [];

  const counts = new Map();
  for (const it of searchItems) {
    if (!it || !it.folder) continue;
    counts.set(it.folder, (counts.get(it.folder) || 0) + 1);
  }

  const groups = [];
  cats.forEach((c, i) => {
    if (!c || !c.folder) return;
    if (SKIP_FOLDER_RE.test(c.folder) || SKIP_FOLDER_RE.test(c.title || '')) {
      return;
    }
    const slug = String(c.slug || `bqb-${c.number || i}`).toLowerCase();
    groups.push({
      key: slug,
      title: shortTitle(c.title || c.folder),
      // 与 catalog 顺序一致（新主题在前）；listGroups orderBy sort asc
      sort: (i + 1) * 10,
      itemCount: counts.get(c.folder) || Number(c.count) || 0,
    });
  });

  console.log(`[repair] groups=${groups.length}`);

  const tcb = await import('@cloudbase/node-sdk');
  const app = tcb.default.init({
    env: process.env.TCB_ENV,
    secretId: process.env.TCB_SECRET_ID,
    secretKey: process.env.TCB_SECRET_KEY,
  });
  const db = app.database();
  const now = Date.now();

  let ok = 0;
  let fail = 0;
  for (const g of groups) {
    const docId = `${SOURCE_ID}_${g.key}`;
    try {
      // eslint-disable-next-line no-await-in-loop
      const op = await upsertDoc(
        db,
        'lib_groups',
        docId,
        {
          sourceId: SOURCE_ID,
          externalKey: g.key,
          title: g.title,
          emoji: '',
          sort: g.sort,
          itemCount: g.itemCount,
          status: 'published',
          updatedAt: now,
        },
        { createdAt: now },
      );
      ok += 1;
      if (ok <= 3 || ok % 20 === 0) {
        console.log(`[repair] ${op} ${docId} ${g.title} x${g.itemCount}`);
      }
    } catch (e) {
      fail += 1;
      console.warn(`[fail] ${docId}`, e.message || e);
    }
  }

  // 校验
  const after = await db
    .collection('lib_groups')
    .where({ sourceId: SOURCE_ID })
    .count();
  console.log(`[repair] wrote ok=${ok} fail=${fail}; db count=${after.total}`);

  await db.collection('lib_sources').doc(SOURCE_ID).update({
    groupCount: after.total || groups.length,
    updatedAt: now,
  });
  console.log('[repair] source.groupCount updated');
}

main().catch((e) => {
  console.error('[repair-chinesebqb-groups]', e.message || e);
  process.exit(1);
});
