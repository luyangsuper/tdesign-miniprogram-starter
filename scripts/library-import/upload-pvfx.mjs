/**
 * PVFX Foundry 入库：精灵表 → gifski 高清 GIF → lib_items。
 * 一效果一条；颜色变体进 meta.variants（与 particlefx 同结构，小程序不用改）。
 *
 * 用法：
 *   node scripts/library-import/upload-pvfx.mjs --limit 2
 *   node scripts/library-import/upload-pvfx.mjs --resume
 *   node scripts/library-import/upload-pvfx.mjs --only-id impacts/hit-spark
 *   node scripts/library-import/upload-pvfx.mjs --only-category fire
 *   node scripts/library-import/upload-pvfx.mjs --dir "D:/path/to/foundry"
 *   node scripts/library-import/upload-pvfx.mjs --skip-encode   # 只用本地已转好的 GIF
 *   node scripts/library-import/upload-pvfx.mjs --reencode      # 强制重转 GIF 并重传（修循环等）
 *   node scripts/library-import/upload-pvfx.mjs --dry
 *
 * 需要：.env 里 TCB_ENV / TCB_SECRET_ID / TCB_SECRET_KEY
 * 画质：gifski quality=100 + 最近邻整数放大，尽量保像素风
 * 循环：素材库预览默认无限循环（--once 才保留原版 one-shot）
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import sharp from 'sharp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const OUT_DIR = path.join(__dirname, 'out', 'pvfx');
const DEFAULT_FOUNDRY = path.join(OUT_DIR, 'foundry');
const GIF_DIR = path.join(OUT_DIR, 'gifs');
const PROGRESS_PATH = path.join(OUT_DIR, 'progress.json');

const SOURCE = {
  id: 'pvfx',
  title: '像素特效素材',
  subtitle: '动图',
  desc: '像素风游戏特效动图，点开可选颜色 · PVFX Foundry CC0',
  formatsDefault: ['gif'],
  sort: 65,
  costs: { anim: 4, static: 4 },
  status: 'published',
  enabled: true,
};

const CAT_TITLE = {
  ambient: '氛围',
  arcane: '奥术',
  crafting: '制作',
  emotes: '表情',
  explosions: '爆炸',
  fire: '火焰',
  holy: '神圣',
  ice: '冰霜',
  impacts: '受击',
  lightning: '闪电',
  melee: '近战',
  movement: '移动',
  nature: '自然',
  projectiles: '投射',
  scifi: '科幻',
  shadow: '暗影',
  smoke: '烟雾',
  status: '状态',
  telegraphs: '预警',
  ui: '界面',
  water: '水系',
  wind: '风系',
};

/** gifski quality 1–100，项目默认 100 */
const GIFSKI_QUALITY = 100;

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

function parseArgs(argv) {
  const out = {
    limit: 0,
    resume: true,
    skipEncode: false,
    skipUpload: false,
    reencode: false,
    /** 默认无限循环；true 时按 pack.json loop 保留 one-shot */
    respectOnce: false,
    dry: false,
    onlyId: '',
    onlyCategory: '',
    dir: DEFAULT_FOUNDRY,
    scale: 0,
  };
  for (let i = 2; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--limit') out.limit = Math.max(0, Number(argv[++i]) || 0);
    else if (a === '--resume') out.resume = true;
    else if (a === '--no-resume') out.resume = false;
    else if (a === '--skip-encode') out.skipEncode = true;
    else if (a === '--skip-upload') out.skipUpload = true;
    else if (a === '--reencode') out.reencode = true;
    else if (a === '--once') out.respectOnce = true;
    else if (a === '--dry') out.dry = true;
    else if (a === '--only-id') out.onlyId = String(argv[++i] || '').trim();
    else if (a === '--only-category')
      out.onlyCategory = String(argv[++i] || '').trim();
    else if (a === '--dir') out.dir = String(argv[++i] || '').trim();
    else if (a === '--scale') out.scale = Math.max(1, Number(argv[++i]) || 0);
  }
  if (out.reencode) out.resume = false;
  return out;
}

function loadJson(p, fallback) {
  try {
    if (!fs.existsSync(p)) return fallback;
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch (_) {
    return fallback;
  }
}

function saveJson(p, data) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

function slugifyId(id) {
  return String(id || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 96);
}

/** 像素风：按原尺寸选整数放大，小图放大更多 */
function pickScale(w, h, forced) {
  if (forced > 0) return forced;
  const m = Math.max(Number(w) || 0, Number(h) || 0);
  if (m <= 40) return 4;
  if (m <= 72) return 3;
  if (m <= 112) return 2;
  return 1;
}

let _gifskiEncode = null;

async function getGifskiEncode() {
  if (_gifskiEncode) return _gifskiEncode;
  const encodeJs = path.join(ROOT, 'node_modules/gifski-wasm/dist/encode.js');
  const wasmPath = path.join(
    ROOT,
    'node_modules/gifski-wasm/pkg/gifski_wasm_bg.wasm',
  );
  const { encode: _encode, init } = await import(pathToFileURL(encodeJs).href);
  await init(await WebAssembly.compile(fs.readFileSync(wasmPath)));
  _gifskiEncode = _encode;
  return _gifskiEncode;
}

async function sheetToGif({
  sheetPath,
  frameW,
  frameH,
  frameCount,
  frameMs,
  loop,
  scale,
  outPath,
}) {
  if (!fs.existsSync(sheetPath)) {
    throw new Error(`缺少 sheet: ${sheetPath}`);
  }
  const meta = await sharp(sheetPath).metadata();
  const cols = Math.max(1, Math.floor((meta.width || 1) / frameW) || 8);
  const n = Math.max(1, Number(frameCount) || 1);
  const delay = Math.max(20, Math.min(2000, Number(frameMs) || 80));
  const s = pickScale(frameW, frameH, scale);
  const outW = frameW * s;
  const outH = frameH * s;

  const frames = [];
  const delays = [];
  for (let i = 0; i < n; i += 1) {
    const left = (i % cols) * frameW;
    const top = Math.floor(i / cols) * frameH;
    if (left + frameW > (meta.width || 0) || top + frameH > (meta.height || 0)) {
      break;
    }
    // eslint-disable-next-line no-await-in-loop
    const buf = await sharp(sheetPath)
      .extract({ left, top, width: frameW, height: frameH })
      .resize(outW, outH, { kernel: sharp.kernel.nearest })
      .ensureAlpha()
      .raw()
      .toBuffer();
    frames.push(buf);
    delays.push(delay);
  }
  if (!frames.length) throw new Error('未能切出任何帧');
  if (frames.length === 1) {
    frames.push(frames[0]);
    delays.push(delays[0]);
  }

  const encode = await getGifskiEncode();
  // gifski：repeat <0 无限循环；>=0 有限次（0=只播一遍）
  // 素材库预览默认一律循环，避免受击/爆炸等 one-shot 播完就停
  const repeat = loop ? -1 : 0;
  const gif = await encode({
    frames,
    width: outW,
    height: outH,
    frameDurations: delays,
    quality: GIFSKI_QUALITY,
    repeat,
  });
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, Buffer.from(gif));
  return { bytes: fs.statSync(outPath).size, width: outW, height: outH, scale: s };
}

function litGridSheet(foundryRoot, relSheet) {
  return path.join(foundryRoot, relSheet);
}

function collectColorJobs(effect) {
  /** @type {Array<{ key: string, label: string, sheetRel: string, hex: string }>} */
  const jobs = [];
  const baseSheet = effect?.artifacts?.lit?.grid?.sheet;
  if (baseSheet) {
    jobs.push({
      key: 'original',
      label: '原色',
      sheetRel: baseSheet,
      hex: '',
    });
  }
  const variants = effect.variants && typeof effect.variants === 'object'
    ? effect.variants
    : {};
  for (const [key, v] of Object.entries(variants)) {
    const sheet = v?.artifacts?.lit?.grid?.sheet;
    if (!sheet) continue;
    const palette = Array.isArray(v.palette) ? v.palette : [];
    jobs.push({
      key: String(key).toLowerCase(),
      label: String(key),
      sheetRel: sheet,
      hex: String(palette[2] || palette[0] || ''),
    });
  }
  return jobs;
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
  return { app: tcb.default.init({ env, secretId, secretKey }), env };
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
  } catch (_) {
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

async function ensureSourceAndGroups(db, groups) {
  const now = Date.now();
  await upsertDoc(
    db,
    'lib_sources',
    SOURCE.id,
    {
      ...SOURCE,
      groupCount: groups.length,
      updatedAt: now,
    },
    {
      itemCount: 0,
      downloadCount: 0,
      createdAt: now,
      previewFileIDs: [],
    },
  );
  for (let i = 0; i < groups.length; i += 1) {
    const g = groups[i];
    const gid = `${SOURCE.id}_${g.key}`;
    // eslint-disable-next-line no-await-in-loop
    await upsertDoc(
      db,
      'lib_groups',
      gid,
      {
        sourceId: SOURCE.id,
        externalKey: g.key,
        title: g.title,
        emoji: '',
        sort: (i + 1) * 10,
        status: 'published',
        updatedAt: now,
      },
      { itemCount: 0, createdAt: now },
    );
  }
}

async function refreshCounts(db, groupCount, itemCount) {
  await db.collection('lib_sources').doc(SOURCE.id).update({
    itemCount: Math.max(0, Number(itemCount) || 0),
    groupCount: Math.max(0, Number(groupCount) || 0),
    status: 'published',
    enabled: true,
    updatedAt: Date.now(),
  });
}

async function samplePreviews(db, limit = 4) {
  try {
    const snap = await db
      .collection('lib_items')
      .where({ sourceId: SOURCE.id, status: 'published' })
      .limit(limit)
      .get();
    const list = Array.isArray(snap?.data) ? snap.data : [];
    const ids = list
      .map((r) => String((r && r.previewFileID) || '').trim())
      .filter(Boolean)
      .slice(0, limit);
    if (!ids.length) return;
    await db.collection('lib_sources').doc(SOURCE.id).update({
      previewFileIDs: ids,
      updatedAt: Date.now(),
    });
  } catch (e) {
    console.warn('[pvfx] sample previews fail', e.message || e);
  }
}

async function uploadGif(app, localPath, effectSlug, colorKey) {
  const cloudPath = `library/pvfx/${effectSlug}/${colorKey}.gif`;
  const buf = fs.readFileSync(localPath);
  const result = await app.uploadFile({ cloudPath, fileContent: buf });
  const fileID = result.fileID || result.fileId || '';
  if (!fileID) throw new Error(`upload failed: ${cloudPath}`);
  return { cloudPath, fileID, bytes: buf.length };
}

async function main() {
  loadDotEnv();
  const args = parseArgs(process.argv);
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.mkdirSync(GIF_DIR, { recursive: true });

  const foundryRoot = path.resolve(args.dir);
  const packPath = path.join(foundryRoot, 'pack.json');
  if (!fs.existsSync(packPath)) {
    throw new Error(`找不到 pack.json：${packPath}`);
  }
  const pack = loadJson(packPath, null);
  if (!pack || !Array.isArray(pack.effects)) {
    throw new Error('pack.json 无效');
  }

  let list = pack.effects.slice();
  if (args.onlyId) {
    const needle = args.onlyId.toLowerCase();
    list = list.filter(
      (e) =>
        String(e.id || '').toLowerCase() === needle ||
        slugifyId(e.id) === slugifyId(needle),
    );
  }
  if (args.onlyCategory) {
    const needle = args.onlyCategory.toLowerCase();
    list = list.filter((e) => String(e.category || '').toLowerCase() === needle);
  }
  if (args.limit > 0) list = list.slice(0, args.limit);
  if (!list.length) throw new Error('没有匹配的效果');

  const groupMap = new Map();
  for (const e of pack.effects) {
    const key = String(e.category || 'other').toLowerCase();
    if (!groupMap.has(key)) {
      groupMap.set(key, {
        key,
        title: CAT_TITLE[key] || e.category || key,
      });
    }
  }
  const groups = Array.from(groupMap.values());

  const progress = loadJson(PROGRESS_PATH, { effects: {} });
  let app = null;
  let db = null;
  if (!args.skipUpload && !args.dry) {
    const cloud = await createCloudApp();
    app = cloud.app;
    db = app.database();
    console.log(`[pvfx] upload → env=${cloud.env}`);
    await ensureSourceAndGroups(db, groups);
  }

  console.log(
    `[pvfx] Foundry ${pack.version || '?'} · 处理 ${list.length}/${pack.effects.length} · gifski q=${GIFSKI_QUALITY}`,
  );

  let ok = 0;
  let skip = 0;
  let fail = 0;

  for (let i = 0; i < list.length; i += 1) {
    const effect = list[i];
    const effectId = String(effect.id || '').trim();
    const slug = slugifyId(effectId);
    const prev = (progress.effects && progress.effects[slug]) || {};
    console.log(`[pvfx] (${i + 1}/${list.length}) ${effectId}`);

    try {
      const size = Array.isArray(effect.size) ? effect.size : [64, 64];
      const frameW = Math.max(1, Number(size[0]) || 64);
      const frameH = Math.max(1, Number(size[1]) || 64);
      const frameCount = Math.max(1, Number(effect.frames) || 1);
      const frameMs = Math.max(20, Number(effect.frame_ms) || 80);
      const loop = args.respectOnce ? !!effect.loop : true;
      const jobs = collectColorJobs(effect);
      if (!jobs.length) {
        console.warn(`[pvfx]   skip（无 lit/grid sheet）`);
        skip += 1;
        continue;
      }

      const effectGifDir = path.join(GIF_DIR, slug);
      fs.mkdirSync(effectGifDir, { recursive: true });
      const variants = args.reencode ? {} : { ...(prev.variants || {}) };
      const colorKeys = [];

      for (const job of jobs) {
        colorKeys.push(job.key);
        const dest = path.join(effectGifDir, `${job.key}.gif`);
        const already =
          !args.reencode &&
          args.resume &&
          fs.existsSync(dest) &&
          fs.statSync(dest).size > 800 &&
          variants[job.key] &&
          variants[job.key].gif;

        if (!args.skipEncode) {
          if (
            !args.reencode &&
            args.resume &&
            fs.existsSync(dest) &&
            fs.statSync(dest).size > 800 &&
            (args.skipUpload || already)
          ) {
            console.log(`[pvfx]   gif ${job.key} (resume local)`);
          } else if (args.reencode || !(args.resume && already && fs.existsSync(dest))) {
            const sheetPath = litGridSheet(foundryRoot, job.sheetRel);
            // eslint-disable-next-line no-await-in-loop
            const enc = await sheetToGif({
              sheetPath,
              frameW,
              frameH,
              frameCount,
              frameMs,
              loop,
              scale: args.scale,
              outPath: dest,
            });
            console.log(
              `[pvfx]   gifski ${job.key} ${enc.width}x${enc.height} ×${enc.scale} (${enc.bytes}B)`,
            );
          }
        }

        if (!args.skipUpload && !args.dry && app) {
          if (!args.reencode && args.resume && variants[job.key]?.gif) {
            continue;
          }
          if (!fs.existsSync(dest)) {
            throw new Error(`缺少本地 GIF: ${dest}`);
          }
          // eslint-disable-next-line no-await-in-loop
          const up = await uploadGif(app, dest, slug, job.key);
          variants[job.key] = {
            gif: up.fileID,
            hex: job.hex || '',
            label: job.label || job.key,
          };
          console.log(`[pvfx]   cloud ${job.key}`);
        } else if (args.dry) {
          variants[job.key] = variants[job.key] || {
            gif: `dry://${slug}/${job.key}.gif`,
            hex: job.hex || '',
            label: job.label || job.key,
          };
        }
      }

      if (!args.skipUpload && !args.dry && db) {
        const defaultColor = colorKeys.includes('original')
          ? 'original'
          : colorKeys[0];
        const defaultGif =
          (variants[defaultColor] && variants[defaultColor].gif) ||
          Object.values(variants)
            .map((v) => v && v.gif)
            .find(Boolean) ||
          '';
        if (!defaultGif) {
          console.warn(`[pvfx]   no gif uploaded`);
          fail += 1;
          continue;
        }
        const docId = `${SOURCE.id}_${slug}`.replace(/[^\w.-]+/g, '_').slice(0, 120);
        const groupKey = String(effect.category || 'other').toLowerCase();
        const now = Date.now();
        const meta = {
          kind: 'pvfx',
          category: effect.category,
          colors: colorKeys,
          defaultColor,
          variants,
          sourceUrl: `https://nerijs.itch.io/pvfx-foundry`,
          effectId,
          loop,
          license: 'CC0-1.0',
        };
        // eslint-disable-next-line no-await-in-loop
        await upsertDoc(
          db,
          'lib_items',
          docId,
          {
            sourceId: SOURCE.id,
            groupId: `${SOURCE.id}_${groupKey}`,
            groupKey,
            externalKey: effectId,
            name: effect.name || slug,
            meaning: String(effect.description || '').slice(0, 200),
            tags: [
              ...(Array.isArray(effect.tags) ? effect.tags : []),
              'pvfx',
              groupKey,
            ].filter(Boolean),
            formats: ['gif'],
            previewFileID: defaultGif,
            previewUrl: '',
            files: { gif: defaultGif },
            meta,
            sort: i,
            status: 'published',
            updatedAt: now,
          },
          { downloadCount: 0, createdAt: now },
        );
      }

      progress.effects[slug] = {
        effectId,
        name: effect.name,
        groupKey: String(effect.category || 'other').toLowerCase(),
        colours: colorKeys.map((k) => {
          const j = jobs.find((x) => x.key === k);
          return { key: k, label: (j && j.label) || k, hex: (j && j.hex) || '' };
        }),
        variants,
        updatedAt: Date.now(),
      };
      saveJson(PROGRESS_PATH, progress);
      ok += 1;
    } catch (e) {
      fail += 1;
      console.error(`[pvfx] fail ${effectId}:`, e.message || e);
      progress.effects[slug] = {
        ...(progress.effects[slug] || {}),
        lastError: String(e.message || e),
        updatedAt: Date.now(),
      };
      saveJson(PROGRESS_PATH, progress);
    }
  }

  if (!args.skipUpload && !args.dry && db) {
    const doneCount = Object.keys(progress.effects || {}).filter((k) => {
      const v = progress.effects[k];
      return v && v.variants && Object.keys(v.variants).length;
    }).length;
    await refreshCounts(db, groups.length, doneCount);
    await samplePreviews(db, 4);
  }

  console.log(`[pvfx] done ok=${ok} skip=${skip} fail=${fail}`);
  process.exit(fail > 0 && ok === 0 ? 1 : 0);
}

main().catch((e) => {
  console.error('[pvfx] fatal', e);
  process.exit(1);
});
