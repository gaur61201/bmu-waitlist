// Size budget: each page's HTML plus the CSS and JS it loads must be under 50 KB (uncompressed,
// fonts, images and video not counted). The whole-site total is printed too, for reference.
// Run after a build: `npm run test:e2e` makes a test build, and `npm run build` works once the
// real endpoint is set. Exits 1 when a page is over budget.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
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
const rel = (file) => relative(dist, file).replaceAll('\\', '/');

let total = 0;
let totalGzip = 0;
console.log('Counted files (uncompressed / gzip):');
for (const file of counted.sort()) {
  const data = readFileSync(file);
  const gz = gzipSync(data).length;
  total += data.length;
  totalGzip += gz;
  console.log(`  ${rel(file).padEnd(70)} ${kb(data.length).padStart(9)} ${kb(gz).padStart(9)}`);
}

/** The CSS and JS files a page loads, with the chunks those scripts import, each counted once. */
function assetsOf(html) {
  const found = new Set();
  const visit = (path) => {
    if (found.has(path) || !existsSync(path)) return;
    found.add(path);
    if (!/\.m?js$/.test(path)) return;
    const code = readFileSync(path, 'utf8');
    for (const [, spec] of code.matchAll(/(?:import|from)\s*\(?\s*["'](\.{1,2}\/[^"']+)["']/g)) {
      visit(join(dirname(path), spec));
    }
  };
  for (const [, url] of html.matchAll(/(?:href|src)="(\/[^"]+\.(?:css|m?js))"/g)) visit(join(dist, url));
  return [...found];
}

console.log(`\nWhole site, HTML + CSS + JS: ${kb(total)} (gzip ${kb(totalGzip)}), for reference`);
console.log(`Per page (HTML + the CSS and JS it loads), budget ${kb(BUDGET_BYTES)} each:`);

let over = false;
for (const page of counted.filter((f) => f.endsWith('.html')).sort()) {
  const html = readFileSync(page, 'utf8');
  const bytes = Buffer.byteLength(html) + assetsOf(html).reduce((sum, a) => sum + statSync(a).size, 0);
  const tooBig = bytes > BUDGET_BYTES;
  over ||= tooBig;
  console.log(`  ${rel(page).padEnd(30)} ${kb(bytes).padStart(9)}${tooBig ? `  OVER by ${kb(bytes - BUDGET_BYTES)}` : ''}`);
}

if (over) {
  console.error('A page is over budget.');
  process.exit(1);
}
console.log('Every page is within budget.');
