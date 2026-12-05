// Prints WCAG contrast ratios for the colour pairs the site uses, read straight from the
// tokens in src/styles/global.css. Fails (exit 1) if a text pair is under 4.5:1 or a
// control/focus pair is under 3:1.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const css = readFileSync(fileURLToPath(new URL('../src/styles/global.css', import.meta.url)), 'utf8');
const rootBlock = css.match(/:root\s*{([\s\S]*?)}/)?.[1] ?? '';
const tokens = Object.fromEntries(
  [...rootBlock.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})\b/g)].map(([, name, hex]) => [name, hex.toUpperCase()]),
);

const channel = (c) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => channel(parseInt(hex.slice(i, i + 2), 16)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

// [foreground, background, where it is used]
const TEXT = [
  ['text', 'bg', 'headings, body'],
  ['text', 'surface', 'input text, cards, radio labels'],
  ['text', 'raised', 'selected role button'],
  ['text-secondary', 'bg', 'sub text, footer, notes'],
  ['text-secondary', 'surface', 'card text, unselected role button'],
  ['text-secondary', 'raised', 'secondary text on raised'],
  ['text-placeholder', 'surface', 'placeholder, empty select'],
  ['text-placeholder', 'bg', 'placeholder on page'],
  ['gold', 'bg', 'wordmark, links'],
  ['gold', 'surface', 'links on cards'],
  ['gold-pressed', 'bg', 'link hover'],
  ['on-gold', 'gold', 'primary button'],
  ['on-gold', 'gold-pressed', 'primary button pressed'],
  ['error', 'bg', 'field error messages'],
  ['error', 'surface', 'send error box'],
  ['success', 'bg', 'success colour'],
  ['success', 'surface', 'success colour on cards'],
];

const UI = [
  ['border-input', 'surface', 'input / select / radio card border, inside'],
  ['border-input', 'bg', 'input / select / radio card border, outside'],
  ['gold', 'surface', 'selected card border, focus ring'],
  ['gold', 'bg', 'focus ring'],
  ['error', 'surface', 'invalid field border'],
];

const INFO = [
  ['border', 'bg', 'card and section dividers (decorative)'],
  ['border-strong', 'bg', 'outline button border (text carries the meaning)'],
  ['surface', 'bg', 'card fill (decorative)'],
];

let failed = 0;
const pad = (s, n) => String(s).padEnd(n);

function report(title, pairs, min) {
  console.log(`\n${title}${min ? ` (need ${min}:1)` : ''}`);
  for (const [fg, bg, where] of pairs) {
    if (!tokens[fg] || !tokens[bg]) {
      console.log(`  MISSING token --${!tokens[fg] ? fg : bg}`);
      failed++;
      continue;
    }
    const r = ratio(tokens[fg], tokens[bg]);
    const ok = !min || r >= min;
    if (!ok) failed++;
    const mark = min ? (ok ? 'pass' : 'FAIL') : 'info';
    console.log(`  ${mark}  ${pad(r.toFixed(2) + ':1', 8)} ${pad(`--${fg}`, 19)} on ${pad(`--${bg}`, 15)} ${where}`);
  }
}

report('Text', TEXT, 4.5);
report('Controls and focus', UI, 3);
report('Decorative', INFO, 0);

console.log(failed ? `\n${failed} pair(s) below the minimum.` : '\nAll pairs pass.');
process.exit(failed ? 1 : 0);
