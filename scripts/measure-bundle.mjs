// NFR-1305 / NFR-1304: run after `pnpm build`. Prints the sum of gzip sizes of every *.js file
// under .next/static/chunks/ and the sum of sizes of *.woff2 files under .next/static/media/.
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import zlib from 'node:zlib';

const root = path.resolve(import.meta.dirname, '..', '.next', 'static');

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

const js = walk(path.join(root, 'chunks')).filter((f) => f.endsWith('.js'));
const gzipTotal = js.reduce((sum, f) => sum + zlib.gzipSync(fs.readFileSync(f)).length, 0);
const woff2 = walk(path.join(root, 'media')).filter((f) => f.endsWith('.woff2'));
const woff2Total = woff2.reduce((sum, f) => sum + fs.statSync(f).size, 0);

const kb = (n) => (n / 1024).toFixed(2);
process.stdout.write(
  `js gzip total: ${gzipTotal} bytes (${kb(gzipTotal)} KB) over ${js.length} files` + '\n',
);
process.stdout.write(
  `woff2 total: ${woff2Total} bytes (${kb(woff2Total)} KB) over ${woff2.length} files` + '\n',
);
