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

// Cloudflare's own PBKDF2 stops at 100,000 rounds and linking with a code needs 131,072: that one step is done by @noble/hashes.
const file = new URL('./node_modules/@whiskeysockets/baileys/lib/Utils/crypto.js', import.meta.url); let c = readFileSync(file, 'utf8');
if (!c.includes('@noble/hashes')) {
  const i = c.indexOf('export async function derivePairingCodeKey(pairingCode, salt) {'); const j = c.indexOf('return Buffer.from(derivedBits);\n}', i);
  if (i < 0 || j < 0 || !c.slice(i, j).includes('iterations: 2 << 16')) throw new Error('The code step changed shape');
  c = "import { pbkdf2 } from '@noble/hashes/pbkdf2';\nimport { sha256 as noble256 } from '@noble/hashes/sha2';\n" + c.slice(0, i) + "export async function derivePairingCodeKey(pairingCode, salt) {\n    return Buffer.from(pbkdf2(noble256, new TextEncoder().encode(pairingCode), new Uint8Array(salt), { c: 131072, dkLen: 32 }));\n}" + c.slice(j + 'return Buffer.from(derivedBits);\n}'.length);
  writeFileSync(file, c);
}
