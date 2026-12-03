/**
 * 把偏大的包内静态资源上传到云存储，写出 fileID 清单，便于 packOptions.ignore 瘦身。
 *
 * 用法：
 *   node scripts/upload-pack-static.mjs
 *
 * 需要 .env：TCB_ENV / TCB_SECRET_ID / TCB_SECRET_KEY
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import tcb from '@cloudbase/node-sdk';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function loadDotEnv() {
  const envPath = path.join(ROOT, '.env');
  if (!fs.existsSync(envPath)) return;
  const text = fs.readFileSync(envPath, 'utf8');
  text.split(/\r?\n/).forEach((line) => {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m) return;
    const key = m[1];
    let val = m[2];
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = val;
  });
}

loadDotEnv();

function walkFiles(dir, pred) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walkFiles(p, pred));
    else if (!pred || pred(p)) out.push(p);
  }
  return out;
}

function toPosix(rel) {
  return rel.split(path.sep).join('/');
}

/** 相对小程序根的本地路径（带前导 /）→ 云路径 */
function collectTargets() {
  const targets = [];
  const add = (abs, cloudPath) => {
    if (!fs.existsSync(abs)) return;
    const rel = '/' + toPosix(path.relative(ROOT, abs));
    targets.push({ abs, rel, cloudPath });
  };

  add(
    path.join(ROOT, 'wasm/gifski/gifski_wasm_bg.wasm'),
    'assets/pack-static/wasm/gifski_wasm_bg.wasm',
  );

  // 节日粒子仍留主包（首屏装饰要同步路径）；定价图可上云
  walkFiles(path.join(ROOT, 'static/pricing'), (p) =>
    /\.(png|jpe?g|webp)$/i.test(p),
  ).forEach((abs) => {
    const rel = toPosix(path.relative(ROOT, abs));
    add(abs, `assets/pack-static/${rel}`);
  });

  walkFiles(path.join(ROOT, 'static/fonts'), (p) =>
    /\.(woff2?|ttf|otf)$/i.test(p),
  ).forEach((abs) => {
    const rel = toPosix(path.relative(ROOT, abs));
    add(abs, `assets/pack-static/${rel}`);
  });

  const sfxRoots = [
    'pages/tools/answerbook/sfx',
    'pages/lottery/static/sfx',
    'pages/puzzle/sfx',
    'pages/admin/static/lottery',
  ];
  sfxRoots.forEach((dir) => {
    walkFiles(path.join(ROOT, dir), (p) => /\.(mp3|wav|m4a)$/i.test(p)).forEach(
      (abs) => {
        const rel = toPosix(path.relative(ROOT, abs));
        add(abs, `assets/pack-static/${rel}`);
      },
    );
  });

  // 管理端抽奖装饰图（与 lottery/static 重复）
  walkFiles(path.join(ROOT, 'pages/lottery/static'), (p) =>
    /\.(png|jpe?g|webp)$/i.test(p),
  ).forEach((abs) => {
    const rel = toPosix(path.relative(ROOT, abs));
    add(abs, `assets/pack-static/${rel}`);
  });
  walkFiles(path.join(ROOT, 'pages/admin/static/lottery'), (p) =>
    /\.(png|jpe?g|webp)$/i.test(p),
  ).forEach((abs) => {
    const rel = toPosix(path.relative(ROOT, abs));
    add(abs, `assets/pack-static/${rel}`);
  });

  return targets;
}

function writeManifest(map) {
  const outPath = path.join(ROOT, 'utils/packStaticAssets.js');
  const keys = Object.keys(map).sort();
  const body = keys
    .map((k) => `  ${JSON.stringify(k)}: ${JSON.stringify(map[k])},`)
    .join('\n');
  const text = `/**
 * 包外静态资源 fileID（由 scripts/upload-pack-static.mjs 生成）
 * 本地文件仍保留在仓库，打包时用 packOptions.ignore 排除。
 */
export const PACK_STATIC_FILE_IDS = {
${body}
};

export default PACK_STATIC_FILE_IDS;
`;
  fs.writeFileSync(outPath, text, 'utf8');
  console.log('wrote', path.relative(ROOT, outPath), keys.length, 'entries');
}

async function main() {
  const env = process.env.TCB_ENV || '';
  const secretId = process.env.TCB_SECRET_ID || '';
  const secretKey = process.env.TCB_SECRET_KEY || '';
  if (!env || !secretId || !secretKey) {
    throw new Error('缺少 TCB_ENV / TCB_SECRET_ID / TCB_SECRET_KEY');
  }
  const app = tcb.init({ env, secretId, secretKey });
  const targets = collectTargets();
  console.log('upload targets', targets.length);
  const map = {};
  for (const t of targets) {
    const buf = fs.readFileSync(t.abs);
    process.stdout.write(`↑ ${t.rel} (${(buf.length / 1024).toFixed(1)}KB) … `);
    const res = await app.uploadFile({
      cloudPath: t.cloudPath,
      fileContent: buf,
    });
    const fileID = String(res.fileID || res.fileId || '').trim();
    if (!fileID) throw new Error(`upload failed: ${t.cloudPath}`);
    map[t.rel] = fileID;
    console.log('ok');
  }
  writeManifest(map);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
