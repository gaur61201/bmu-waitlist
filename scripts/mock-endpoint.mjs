// Local stand-in for the Google Apps Script web app.
//
// Runs the real apps-script/Code.gs (Google services stubbed, rows appended to a CSV) and
// copies how Google answers a browser:
//   POST  -> runs doPost, then 302 redirect to a one-time /echo/<id> URL (like script.googleusercontent.com)
//   GET   /echo/<id> -> the JSON reply, once
//   GET   anything else -> doGet health check
//   OPTIONS -> 405, because Apps Script can't answer a CORS preflight either
// Every response carries Access-Control-Allow-Origin: *.
//
// Run:  node scripts/mock-endpoint.mjs [--port 8787] [--csv mock-signups.csv] [--lan] [--delay 0]

import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { csvStore, loadAppsScript } from './gas-harness.mjs';

const MAX_BODY_BYTES = 100_000;

/**
 * Starts the mock. Resolves once it is listening.
 * @param {object} [options]
 * @param {number} [options.port=8787]
 * @param {string} [options.host='127.0.0.1'] use '0.0.0.0' to reach it from a phone on the same Wi-Fi
 * @param {string} [options.csvPath='mock-signups.csv']
 * @param {number} [options.delayMs=0] wait before answering a POST (lets tests see the "Sending…" state)
 * @param {boolean} [options.quiet=false]
 */
export async function startMock(options = {}) {
  const port = options.port ?? 8787;
  const host = options.host ?? '127.0.0.1';
  const csvPath = resolve(options.csvPath ?? 'mock-signups.csv');
  const delayMs = options.delayMs ?? 0;
  const log = options.quiet ? () => {} : (...args) => console.log('[mock]', ...args);

  const gas = loadAppsScript({ store: csvStore(csvPath), console: options.quiet ? undefined : console });
  const replies = new Map();
  const stats = { posts: 0, bodies: [] };

  const send = (res, status, headers = {}, body = '') => {
    res.writeHead(status, { 'Access-Control-Allow-Origin': '*', ...headers });
    res.end(body);
  };

  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);

    if (req.method === 'OPTIONS') return send(res, 405, { 'Content-Type': 'text/plain' }, 'Method not allowed');

    if (req.method === 'GET' && url.pathname.startsWith('/echo/')) {
      const id = url.pathname.slice('/echo/'.length);
      const body = replies.get(id);
      if (!body) return send(res, 404, { 'Content-Type': 'text/plain' }, 'Gone');
      replies.delete(id);
      return send(res, 200, { 'Content-Type': 'application/json; charset=utf-8' }, body);
    }

    if (req.method === 'GET') {
      return send(res, 200, { 'Content-Type': 'application/json; charset=utf-8' }, JSON.stringify(gas.doGet().body));
    }

    if (req.method !== 'POST') return send(res, 405, { 'Content-Type': 'text/plain' }, 'Method not allowed');

    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) req.destroy();
      else chunks.push(chunk);
    });
    req.on('end', async () => {
      stats.posts++;
      const contents = Buffer.concat(chunks).toString('utf8');
      stats.bodies.push(contents);
      if (delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
      const reply = JSON.stringify(gas.doPost(contents).body);
      log(`POST ${req.headers['content-type'] ?? '(no content-type)'} -> ${reply}`);
      const id = randomUUID();
      replies.set(id, reply);
      send(res, 302, { Location: `/echo/${id}` });
    });
  });

  await new Promise((ok, fail) => {
    server.once('error', fail);
    server.listen(port, host, ok);
  });
  const actualPort = /** @type {import('node:net').AddressInfo} */ (server.address()).port;
  log(`listening on http://${host === '0.0.0.0' ? 'localhost' : host}:${actualPort}  (rows -> ${csvPath})`);

  return {
    url: `http://${host === '0.0.0.0' ? '127.0.0.1' : host}:${actualPort}`,
    csvPath,
    stats,
    close: () =>
      new Promise((ok) => {
        server.closeAllConnections?.();
        server.close(() => ok());
      }),
  };
}

// ---------- CLI ----------

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const value = (flag, fallback) => {
    const i = args.indexOf(flag);
    return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
  };
  const root = fileURLToPath(new URL('..', import.meta.url));
  await startMock({
    port: Number(value('--port', 8787)),
    host: args.includes('--lan') ? '0.0.0.0' : '127.0.0.1',
    csvPath: resolve(root, value('--csv', 'mock-signups.csv')),
    delayMs: Number(value('--delay', 0)),
  });
}
