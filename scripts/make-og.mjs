// Makes the share image and icons from SVG. Run once (npm run make:og) and commit the output:
//   public/og.png               1200 × 630 share preview
//   public/apple-touch-icon.png 180 × 180
//   public/favicon.svg
//
// Text comes from src/config.ts and the strings file. The share image and touch icon are drawn
// in the site's own fonts: sharp's bundled FreeType can't read woff2, so Playwright's Chromium
// renders the SVG (at 2×) and sharp scales it down and writes the PNG.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { SITE_NAME } from '../src/config.ts';
import { en } from '../src/content/en.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = (name) => `${root}public/${name}`;

const COLORS = { bg: '#0B0B0D', gold: '#E3B54F', text: '#F4F4F5', secondary: '#A1A6B0' };

const fontData = (pkg, file) =>
  readFileSync(`${root}node_modules/@fontsource-variable/${pkg}/files/${file}`).toString('base64');

const fontFaces = `
@font-face { font-family: 'Space Grotesk'; font-weight: 300 700;
  src: url(data:font/woff2;base64,${fontData('space-grotesk', 'space-grotesk-latin-wght-normal.woff2')}) format('woff2'); }
@font-face { font-family: 'Inter'; font-weight: 100 900;
  src: url(data:font/woff2;base64,${fontData('inter', 'inter-latin-wght-normal.woff2')}) format('woff2'); }`;

const escapeXml = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/** Splits "Verified founders. Private investors." after the first sentence. */
function headlineLines(title) {
  const i = title.indexOf('. ');
  return i === -1 ? [title] : [title.slice(0, i + 1), title.slice(i + 2)];
}

/**
 * Centred layout, so a square crop (some chat apps show one) still keeps the name and headline.
 * Letter-spaced text gets nudged right by half its spacing so it looks centred.
 */
function ogSvg() {
  const [line1, line2 = ''] = headlineLines(en.hero.title);
  const wordmarkSize = 72;
  const spacing = wordmarkSize * 0.08;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <style>${fontFaces}</style>
  <rect width="1200" height="630" fill="${COLORS.bg}"/>
  <text x="${600 + spacing / 2}" y="188" text-anchor="middle" fill="${COLORS.gold}"
    font-family="Space Grotesk" font-weight="700" font-size="${wordmarkSize}" letter-spacing="${spacing}">${escapeXml(SITE_NAME)}</text>
  <rect x="576" y="236" width="48" height="2" fill="${COLORS.gold}"/>
  <text text-anchor="middle" fill="${COLORS.text}" font-family="Space Grotesk" font-weight="600" font-size="64" letter-spacing="-1.28">
    <tspan x="600" y="338">${escapeXml(line1)}</tspan>
    <tspan x="600" y="414">${escapeXml(line2)}</tspan>
  </text>
  <text x="600" y="502" text-anchor="middle" fill="${COLORS.secondary}"
    font-family="Inter" font-weight="500" font-size="28">${escapeXml(en.header.tagline)}</text>
</svg>`;
}

function touchIconSvg() {
  const size = 52;
  const spacing = size * 0.08;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180" viewBox="0 0 180 180">
  <style>${fontFaces}</style>
  <rect width="180" height="180" fill="${COLORS.bg}"/>
  <text x="${90 + spacing / 2}" y="108" text-anchor="middle" fill="${COLORS.gold}"
    font-family="Space Grotesk" font-weight="700" font-size="${size}" letter-spacing="${spacing}">${escapeXml(SITE_NAME)}</text>
</svg>`;
}

/** Favicons can't load web fonts, so this one uses a bold system sans-serif. */
function faviconSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="12" fill="${COLORS.bg}"/>
  <text x="32.5" y="40" text-anchor="middle" fill="${COLORS.gold}" font-family="Arial, Helvetica, sans-serif"
    font-weight="700" font-size="21" letter-spacing="0.5">${escapeXml(SITE_NAME)}</text>
</svg>
`;
}

/** Renders an SVG at 2× in Chromium (real fonts), then sharp scales it to size and writes a PNG. */
async function renderPng(browser, svg, width, height, file) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
  await page.setContent(`<!doctype html><html><body style="margin:0;background:${COLORS.bg}">${svg}</body></html>`);
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  const shot = await page.screenshot({ clip: { x: 0, y: 0, width, height } });
  await page.close();
  await sharp(shot)
    .resize(width, height, { kernel: 'lanczos3' })
    .png({ compressionLevel: 9, palette: true, quality: 95, effort: 10 })
    .toFile(file);
  const meta = await sharp(file).metadata();
  console.log(`${file.replace(root, '')}: ${meta.width} × ${meta.height}, ${readFileSync(file).length} bytes`);
}

const browser = await chromium.launch();
try {
  await renderPng(browser, ogSvg(), 1200, 630, out('og.png'));
  await renderPng(browser, touchIconSvg(), 180, 180, out('apple-touch-icon.png'));
} finally {
  await browser.close();
}
writeFileSync(out('favicon.svg'), faviconSvg());
console.log('public/favicon.svg written');
