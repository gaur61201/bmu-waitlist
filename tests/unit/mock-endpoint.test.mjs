// The local mock answers like Google: 302 to a one-time URL, CORS header, no preflight.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { parseCsv } from '../../scripts/gas-harness.mjs';
import { startMock } from '../../scripts/mock-endpoint.mjs';
import { founder } from './validation-cases.mjs';

describe('mock endpoint', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mock-'));
  const csvPath = join(dir, 'rows.csv');
  let mock;

  before(async () => {
    mock = await startMock({ port: 0, csvPath, quiet: true });
  });

  after(async () => {
    await mock.close();
    rmSync(dir, { recursive: true, force: true });
  });

  test('GET is the health check', async () => {
    const res = await fetch(mock.url);
    assert.equal(res.headers.get('access-control-allow-origin'), '*');
    assert.deepEqual(await res.json(), { ok: true, service: 'bmu-waitlist' });
  });

  test('OPTIONS (a CORS preflight) is refused, like Apps Script', async () => {
    const res = await fetch(mock.url, { method: 'OPTIONS' });
    assert.equal(res.status, 405);
  });

  test('POST answers 302 to a one-time URL with the CORS header', async () => {
    const res = await fetch(mock.url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(founder({ email: 'redirect@example.com' })),
      redirect: 'manual',
    });
    assert.equal(res.status, 302);
    assert.equal(res.headers.get('access-control-allow-origin'), '*');
    const echo = new URL(res.headers.get('location'), mock.url);
    assert.deepEqual(await (await fetch(echo)).json(), { ok: true });
    assert.equal((await fetch(echo)).status, 404, 'one-time URL');
  });

  test('POST following redirects saves a CSV row through the real Code.gs', async () => {
    const res = await fetch(mock.url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(founder({ email: 'csv@example.com', src: 'share' })),
    });
    assert.deepEqual(await res.json(), { ok: true });
    const rows = parseCsv(readFileSync(csvPath, 'utf8'));
    assert.equal(rows[0][0], 'timestamp');
    const row = rows.find((r) => r[4] === 'csv@example.com');
    assert.ok(row, 'row written');
    assert.equal(row[10], 'share');
    assert.ok(mock.stats.posts >= 1);
  });
});
