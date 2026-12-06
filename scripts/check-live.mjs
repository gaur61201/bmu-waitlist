// After each deploy (job "check" in .github/workflows/deploy.yml): is the live site up, and wired
// to the right signup endpoint? Read-only: it never submits a signup or writes to the sheet.
//   1. The home page answers 200.
//   2. The site's JavaScript holds exactly one Apps Script /exec URL: SHEET_ENDPOINT in src/config.ts.
//   3. A GET of that URL (redirects followed) answers {"ok":true,"service":"bmu-waitlist"}.
// Exits with 1 if any step fails, so the run fails and GitHub sends its failure email.
//
//   node scripts/check-live.mjs
import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath } from 'node:url';
import { SHEET_ENDPOINT, SITE_URL } from '../src/config.ts';

/** What the Apps Script's doGet answers (apps-script/Code.gs). */
export const HEALTHY_REPLY = { ok: true, service: 'bmu-waitlist' };

const TRIES = 3;
const RETRY_MS = 10_000;
const TIMEOUT_MS = 20_000;

/** Every Apps Script web app /exec URL in some JavaScript, each once. */
export function appsScriptUrls(js) {
  const found = js.match(/https:\/\/script\.google\.com\/(?:a\/macros\/[^/\s"'`]+|macros)\/s\/[\w-]+\/exec\b/g);
  return [...new Set(found ?? [])];
}

/** A page's inline scripts (not JSON data) and the URLs of the scripts it loads. */
export function scriptsOf(html, pageUrl) {
  const inline = [];
  const urls = [];
  for (const [, attributes, body] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const src = /\bsrc=["']?([^"'\s>]+)/i.exec(attributes)?.[1];
    if (src) urls.push(new URL(src, pageUrl).href);
    else if (!/\btype=["']?application\/(?:ld\+)?json/i.test(attributes)) inline.push(body);
  }
  for (const [tag] of html.matchAll(/<link\b[^>]*\brel=["']?modulepreload[^>]*>/gi)) {
    const href = /\bhref=["']?([^"'\s>]+)/i.exec(tag)?.[1];
    if (href) urls.push(new URL(href, pageUrl).href);
  }
  return { inline, urls };
}

/** Relative imports in a script ("./x.js", import("../y.js")), as absolute URLs. */
export function importsOf(js, scriptUrl) {
  return [...js.matchAll(/(?:import|from)\s*\(?\s*["'](\.{1,2}\/[^"']+)["']/g)].map(([, spec]) => new URL(spec, scriptUrl).href);
}

/** Exactly {"ok":true,"service":"bmu-waitlist"}: no other fields, no other values. */
export function isHealthyReply(text) {
  try {
    return isDeepStrictEqual(JSON.parse(text), HEALTHY_REPLY);
  } catch {
    return false;
  }
}

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

/** GET with a time limit, tried up to 3 times (10 s apart) while it fails or isn't 200. */
async function get(url) {
  let problem = '';
  for (let attempt = 1; attempt <= TRIES; attempt++) {
    if (attempt > 1) await wait(RETRY_MS);
    try {
      const res = await fetch(url, {
        redirect: 'follow',
        headers: { 'cache-control': 'no-cache' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const text = await res.text();
      if (res.status === 200) return text;
      problem = `HTTP ${res.status}`;
    } catch (error) {
      problem = error instanceof Error ? error.message : String(error);
    }
    console.log(`  try ${attempt} of ${TRIES}: ${url} → ${problem}`);
  }
  throw new Error(`${url} → ${problem}`);
}

/** All JavaScript the home page runs: inline scripts, loaded scripts and what they import. */
async function siteJavaScript(pageUrl, html) {
  const { inline, urls } = scriptsOf(html, pageUrl);
  const origin = new URL(pageUrl).origin;
  const code = [...inline];
  const seen = new Set();
  const queue = [...urls];
  while (queue.length > 0) {
    const url = queue.shift();
    if (seen.has(url) || new URL(url).origin !== origin) continue;
    seen.add(url);
    const js = await get(url);
    code.push(js);
    queue.push(...importsOf(js, url));
  }
  return { code: code.join('\n'), files: seen.size, inline: inline.length };
}

async function main() {
  let failed = false;
  const step = async (name, run) => {
    try {
      console.log(`✓ ${name}: ${await run()}`);
    } catch (error) {
      failed = true;
      const message = error instanceof Error ? error.message : String(error);
      console.log(`✗ ${name}: ${message}`);
      // Shown on the run's summary page. %, CR and LF must be escaped in a workflow command.
      const annotation = `${name}: ${message}`.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
      console.log(`::error::${annotation}`);
    }
  };

  // A fresh copy, not one a cache kept from before this deploy.
  const home = new URL(`/?deploy-check=${Date.now()}`, SITE_URL).href;
  let html = '';

  await step('1. home page answers 200', async () => {
    html = await get(home);
    return `${SITE_URL}/ (${html.length} bytes)`;
  });

  await step("2. the site's JavaScript holds exactly the /exec URL from src/config.ts", async () => {
    if (!html) throw new Error('skipped: no home page');
    const { code, files, inline } = await siteJavaScript(home, html);
    const found = appsScriptUrls(code);
    if (found.length !== 1 || found[0] !== SHEET_ENDPOINT) {
      throw new Error(`expected only ${SHEET_ENDPOINT}, found ${found.length ? found.join(', ') : 'none'}`);
    }
    return `found it in ${inline} inline script(s) and ${files} file(s), and no other`;
  });

  await step('3. the Apps Script answers {"ok":true,"service":"bmu-waitlist"} to a GET', async () => {
    const reply = await get(SHEET_ENDPOINT);
    if (!isHealthyReply(reply)) throw new Error(`unexpected reply: ${reply.slice(0, 200)}`);
    return reply.trim();
  });

  if (failed) process.exit(1);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
