// Build safety: which signup endpoints a build accepts, and the CSP connect-src it gets.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';
import {
  ALLOW_TEST_ENDPOINT_FLAG,
  GOOGLE_REPLY_ORIGIN,
  connectSources,
  endpointProblem,
  isAppsScriptUrl,
} from '../../src/lib/endpoint.ts';

const LIVE = 'https://script.google.com/macros/s/AKfycbExampleExampleExample/exec';
const MOCK = 'http://127.0.0.1:8788';

describe('endpointProblem', () => {
  test('a deployed Apps Script URL passes, with or without the test flag', () => {
    assert.equal(endpointProblem(LIVE, false), null);
    assert.equal(endpointProblem(LIVE, true), null);
    assert.equal(endpointProblem('https://script.google.com/a/macros/example.com/s/AKfyc/exec', false), null);
  });

  const refused = [
    ['empty', ''],
    ['local mock', MOCK],
    ['localhost', 'http://localhost:8787'],
    ['http Google', LIVE.replace('https:', 'http:')],
    ['owner-only /dev URL', LIVE.replace(/exec$/, 'dev')],
    ['look-alike host', 'https://script.google.com.example.com/macros/s/x/exec'],
    ['other Google host', 'https://docs.google.com/macros/s/x/exec'],
    ['user info in URL', 'https://x@script.google.com/macros/s/x/exec'],
    ['extra port', 'https://script.google.com:8443/macros/s/x/exec'],
    ['not a URL', 'script.google.com/macros/s/x/exec'],
  ];
  for (const [name, endpoint] of refused) {
    test(`refused without the flag: ${name}`, () => {
      assert.equal(isAppsScriptUrl(endpoint), false);
      assert.match(endpointProblem(endpoint, false) ?? '', /SHEET_ENDPOINT/);
    });
  }

  test('the test flag allows the mock, never an empty or non-http endpoint', () => {
    assert.equal(endpointProblem(MOCK, true), null);
    assert.equal(endpointProblem('http://localhost:8787', true), null);
    assert.match(endpointProblem('', true) ?? '', /No signup endpoint/);
    assert.notEqual(endpointProblem('javascript:alert(1)', true), null);
    assert.notEqual(endpointProblem('not a url', true), null);
  });
});

describe('connectSources', () => {
  test('endpoint origin plus Google redirect origin, nothing else', () => {
    assert.deepEqual(connectSources(LIVE), ['https://script.google.com', GOOGLE_REPLY_ORIGIN]);
    assert.deepEqual(connectSources(MOCK), [MOCK, GOOGLE_REPLY_ORIGIN]);
    assert.deepEqual(connectSources(''), [GOOGLE_REPLY_ORIGIN]);
  });
});

describe('astro build', () => {
  test('refuses a mock endpoint when the test flag is not set', () => {
    const root = fileURLToPath(new URL('../../', import.meta.url));
    const env = { ...process.env, PUBLIC_SHEET_ENDPOINT: MOCK };
    delete env[ALLOW_TEST_ENDPOINT_FLAG];
    const result = spawnSync(process.execPath, ['node_modules/astro/bin/astro.mjs', 'build'], {
      cwd: root,
      env,
      encoding: 'utf8',
      timeout: 60_000,
    });
    assert.notEqual(result.status, 0, 'build should fail');
    assert.match(result.stdout + result.stderr, /is not an Apps Script web app URL/);
  });
});
