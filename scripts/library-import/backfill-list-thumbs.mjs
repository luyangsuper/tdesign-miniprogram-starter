/**
 * 给已入库素材补 files.listThumb（从已有 gif/webp/png 临时链下载再生成）。
 *
 *   node scripts/library-import/backfill-list-thumbs.mjs --limit 30
 *   node scripts/library-import/backfill-list-thumbs.mjs --source fluent-emoji --concurrency 6
 */

import fs from 'fs';
import http from 'http';
import https from 'https';
import path from 'path';
import { fileURLToPath } from 'url';
import { makeListThumbWebp } from './make-list-thumb.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');

function loadDotEnvSync() {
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

loadDotEnvSync();

function parseArgs(argv) {
  const out = { limit: 0, concurrency: 6, source: '', dry: false };
  for (let i = 2; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--limit') out.limit = Math.max(0, Number(argv[++i]) || 0);
    else if (a === '--concurrency')
      out.concurrency = Math.max(1, Math.min(12, Number(argv[++i]) || 6));
    else if (a === '--source') out.source = String(argv[++i] || '').trim();
    else if (a === '--dry') out.dry = true;
  }
  return out;
}

function httpGetBuffer(url) {
  return new Promise((resolve, reject) => {
    const lib = /^http:\/\//i.test(url) ? http : https;
    const req = lib.get(url, { timeout: 90000 }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        httpGetBuffer(res.headers.location).then(resolve, reject);
        return;
      }
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error(`HTTP ${res.statusCode}`));
        return;
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve(Buffer.concat(chunks)));
    });
    req.on('error', reject);
  });
}

async function mapPool(items, concurrency, fn) {
  let i = 0;
  async function worker() {
    while (i < items.length) {
      const idx = i;
      i += 1;
      // eslint-disable-next-line no-await-in-loop
      await fn(items[idx], idx);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length || 1) }, () =>
      worker(),
    ),
  );
}

async function main() {
  const args = parseArgs(process.argv);
  const tcb = await import('@cloudbase/node-sdk');
  const app = tcb.default.init({
    env: process.env.TCB_ENV,
    secretId: process.env.TCB_SECRET_ID,
    secretKey: process.env.TCB_SECRET_KEY,
  });
  const db = app.database();

  const where = { status: 'published' };
  if (args.source) where.sourceId = args.source;

  // 多页扫：缺 listThumb 的条目
  const batch = 100;
  let skip = 0;
  const todo = [];
  for (;;) {
    // eslint-disable-next-line no-await-in-loop
    const res = await db
      .collection('lib_items')
      .where(where)
      .skip(skip)
      .limit(batch)
      .get();
    const rows = res.data || [];
    if (!rows.length) break;
    rows.forEach((row) => {
      const files = row.files || {};
      if (files.listThumb) return;
      if (!(files.gif || files.webp || files.png)) return;
      todo.push(row);
    });
    skip += rows.length;
    if (rows.length < batch) break;
    if (args.limit > 0 && todo.length >= args.limit) break;
  }

  const list = args.limit > 0 ? todo.slice(0, args.limit) : todo;
  console.log(`[backfill-list-thumb] candidates=${list.length} dry=${args.dry}`);

  let ok = 0;
  let fail = 0;
  await mapPool(list, args.concurrency, async (row) => {
    const files = { ...(row.files || {}) };
    const srcId = files.gif || files.webp || files.png;
    try {
      const temp = await app.getTempFileURL({ fileList: [srcId] });
      const url =
        (temp.fileList && temp.fileList[0] && temp.fileList[0].tempFileURL) ||
        '';
      if (!url) throw new Error('no temp url');
      const buf = await httpGetBuffer(url);
      if (args.dry) {
        ok += 1;
        return;
      }
      const thumb = await makeListThumbWebp(buf, {
        animated: !!(files.gif || files.webp),
      });
      const stem = String(row.externalKey || row._id || 'item').replace(
        /[^\w.-]+/g,
        '_',
      );
      const cloudPath = `library/${row.sourceId}/${stem}/${stem}.list.webp`;
      const up = await app.uploadFile({ cloudPath, fileContent: thumb });
      const fileID = up.fileID || up.fileId || '';
      if (!fileID) throw new Error('upload fail');
      files.listThumb = fileID;
      await db
        .collection('lib_items')
        .doc(row._id)
        .update({
          files,
          previewFileID: fileID,
          updatedAt: Date.now(),
        });
      ok += 1;
      if (ok % 20 === 0) console.log(`[backfill] ok=${ok} fail=${fail}`);
    } catch (e) {
      fail += 1;
      console.warn(`[fail] ${row._id}`, (e && e.message) || e);
    }
  });

  console.log(`[backfill-list-thumb] done ok=${ok} fail=${fail}`);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
