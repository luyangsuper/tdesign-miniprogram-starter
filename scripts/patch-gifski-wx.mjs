/**
 * 把 gifski-wasm 的 wasm-bindgen 胶水改成微信小程序可用（WXWebAssembly + 代码包路径）
 * 并生成 .wasm.br（打进代码包；原始 .wasm 可 ignore）
 */
import fs from 'fs';
import path from 'path';
import { brotliCompressSync, constants } from 'zlib';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const outDir = path.join(ROOT, 'wasm', 'gifski');
const srcJs = path.join(ROOT, 'node_modules', 'gifski-wasm', 'pkg', 'gifski_wasm.js');
const srcWasm = path.join(
  ROOT,
  'node_modules',
  'gifski-wasm',
  'pkg',
  'gifski_wasm_bg.wasm',
);

fs.mkdirSync(outDir, { recursive: true });
fs.copyFileSync(srcWasm, path.join(outDir, 'gifski_wasm_bg.wasm'));

let s = fs.readFileSync(srcJs, 'utf8');
s = s.replace(/WebAssembly/g, 'WXWebAssembly');

s = s.replace(
  /if \(typeof input === 'undefined'\) \{\s*input = new URL\('gifski_wasm_bg\.wasm', import\.meta\.url\);\s*\}/,
  '',
);

s = s.replace(
  /if \(typeof input === 'string' \|\| \(typeof Request === 'function' && input instanceof Request\) \|\| \(typeof URL === 'function' && input instanceof URL\)\) \{\s*input = fetch\(input\);\s*\}/,
  '',
);

const newLoad = `async function __wbg_load(module, imports) {
    // 微信：仅支持代码包内 .wasm / .wasm.br 路径字符串
    if (typeof module !== 'string' || !module) {
        throw new Error('WXWebAssembly 需要代码包内 wasm 路径');
    }
    const result = await WXWebAssembly.instantiate(module, imports);
    if (result instanceof WXWebAssembly.Instance) {
        return { instance: result, module: undefined };
    }
    return result;
}`;

if (!/async function __wbg_load\(/.test(s)) {
  throw new Error('__wbg_load not found');
}
s = s.replace(/async function __wbg_load\([\s\S]*?\n\}/, newLoad);

const newInit = `async function __wbg_init(input) {
    if (wasm !== undefined) return wasm;

    if (input === undefined || input === null || input === '') {
        // 包内默认用 brotli；WXWebAssembly 仅支持代码包路径
        input = '/wasm/gifski/gifski_wasm_bg.wasm.br';
    }
    const imports = __wbg_get_imports();
    __wbg_init_memory(imports);
    const { instance, module } = await __wbg_load(input, imports);
    return __wbg_finalize_init(instance, module);
}`;

if (!/async function __wbg_init\(/.test(s)) {
  throw new Error('__wbg_init not found');
}
s = s.replace(/async function __wbg_init\([\s\S]*?\n\}/, newInit);

fs.writeFileSync(path.join(outDir, 'gifski_wasm.js'), s);

const wasmPath = path.join(outDir, 'gifski_wasm_bg.wasm');
const brPath = path.join(outDir, 'gifski_wasm_bg.wasm.br');
const br = brotliCompressSync(fs.readFileSync(wasmPath), {
  params: { [constants.BROTLI_PARAM_QUALITY]: 11 },
});
fs.writeFileSync(brPath, br);

console.log('ok', {
  wasm: fs.statSync(wasmPath).size,
  br: fs.statSync(brPath).size,
  hasWX: s.includes('WXWebAssembly'),
  hasPath: s.includes('/wasm/gifski/gifski_wasm_bg.wasm.br'),
  noMeta: !s.includes('import.meta'),
  noFetch: !s.includes('fetch(input)'),
});
