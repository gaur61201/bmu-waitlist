// Size budget: all HTML + CSS + JS in dist/ must be under 50 KB together (uncompressed,
// fonts and images not counted). Run after a build: `npm run test:e2e` makes a test build, and
// `npm run build` works once the real endpoint is set. Exits 1 when over budget.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const BUDGET_BYTES = 50 * 1024;
const dist = fileURLToPath(new URL('../dist', import.meta.url));

if (!existsSync(dist)) {
  console.error('No dist/ folder. Run `npm run test:e2e` (test build) or `npm run build` first.');
  process.exit(1);
}

const walk = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });

const counted = walk(dist).filter((f) => /\.(html|css|js|mjs)$/.test(f));
const kb = (n) => `${(n / 1024).toFixed(1)} KB`;

let total = 0;
let totalGzip = 0;
console.log('Counted files (uncompressed / gzip):');
for (const file of counted.sort()) {
  const data = readFileSync(file);
  const gz = gzipSync(data).length;
  total += data.length;
  totalGzip += gz;
  console.log(`  ${relative(dist, file).replaceAll('\\', '/').padEnd(70)} ${kb(data.length).padStart(9)} ${kb(gz).padStart(9)}`);
}

// What one visit to the home page downloads (HTML + its CSS + JS).
const home = readFileSync(join(dist, 'index.html'), 'utf8');
const homeAssets = [...home.matchAll(/(?:href|src)="(\/_astro\/[^"]+\.(?:css|js))"/g)].map((m) => m[1]);
const homeBytes =
  Buffer.byteLength(home) + homeAssets.reduce((sum, a) => sum + statSync(join(dist, a)).size, 0);

console.log(`\nWhole site, HTML + CSS + JS: ${kb(total)} (gzip ${kb(totalGzip)}) of ${kb(BUDGET_BYTES)} budget`);
console.log(`Home page visit, HTML + CSS + JS: ${kb(homeBytes)}`);

if (total > BUDGET_BYTES) {
  console.error(`Over budget by ${kb(total - BUDGET_BYTES)}.`);
  process.exit(1);
}
console.log('Within budget.');
