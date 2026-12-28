// The library reads its compiled core from the disk, which isn't there on Cloudflare: here it's given as a module instead.
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const from = new URL('./node_modules/baileys-core/dist/', import.meta.url); const to = new URL('./.core/', import.meta.url);
mkdirSync(to, { recursive: true });
cpSync(new URL('wasm/simd.wasm', from), new URL('simd.wasm', to));
let s = readFileSync(new URL('index.js', from), 'utf8');
const swap = (a, b) => { if (s.split(a).length !== 2) throw new Error('The core changed shape: ' + a.slice(0, 60)); s = s.replace(a, () => b); };
swap('import { readFileSync } from "node:fs";', 'import SIMD from "./simd.wasm";');
swap('return new WebAssembly.Module(readWasm(location));', 'return SIMD;');
swap('return readFileSync(location);', 'return null;');
swap('const simdSupported = !forceNoSimd && WebAssembly.validate(SIMD_PROBE);', 'const simdSupported = true;');
swap('simd: new URL("./wasm/simd.wasm", import.meta.url),', 'simd: "simd",');
swap('nosimd: new URL("./wasm/nosimd.wasm", import.meta.url)', 'nosimd: "simd"');
writeFileSync(new URL('index.js', to), s);
