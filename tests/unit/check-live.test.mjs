// The post-deploy check (scripts/check-live.mjs): how it finds the site's scripts and the endpoint
// URL, and what counts as a healthy Apps Script reply. No network here.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { appsScriptUrls, importsOf, isHealthyReply, scriptsOf } from '../../scripts/check-live.mjs';
import { SHEET_ENDPOINT } from '../../src/config.ts';

const PAGE = 'https://example.com/?deploy-check=1';

describe('appsScriptUrls', () => {
  test('finds the /exec URL in minified code, each once', () => {
    const js = `const a="${SHEET_ENDPOINT}";fetch("${SHEET_ENDPOINT}",{method:"POST"})`;
    assert.deepEqual(appsScriptUrls(js), [SHEET_ENDPOINT]);
  });

  test('finds every different one, including Workspace (/a/macros/…) URLs', () => {
    const other = 'https://script.google.com/a/macros/example.com/s/AKfycbOther_-1/exec';
    assert.deepEqual(appsScriptUrls(`x="${SHEET_ENDPOINT}";y='${other}'`), [SHEET_ENDPOINT, other]);
  });

  test('ignores the owner-only /dev URL and code without any', () => {
    assert.deepEqual(appsScriptUrls('u="https://script.google.com/macros/s/AKfyc/dev"'), []);
    assert.deepEqual(appsScriptUrls('const mock="http://127.0.0.1:8788"'), []);
  });
});

describe('scriptsOf', () => {
  test('inline scripts and loaded ones, not JSON data', () => {
    const html = [
      '<script type="module">console.log(1)</script>',
      '<script type="module" src="/_astro/page.abc.js"></script>',
      '<link rel="modulepreload" href="/_astro/chunk.def.js">',
      '<script type="application/ld+json">{"@type":"Organization"}</script>',
      '<script type="application/json">{}</script>',
    ].join('');
    assert.deepEqual(scriptsOf(html, PAGE), {
      inline: ['console.log(1)'],
      urls: ['https://example.com/_astro/page.abc.js', 'https://example.com/_astro/chunk.def.js'],
    });
  });
});

describe('importsOf', () => {
  test('static and dynamic relative imports, as absolute URLs', () => {
    const js = 'import{a as b}from"./config.1.js";import"../x/side.js";const m=import("./lazy.2.js");';
    assert.deepEqual(importsOf(js, 'https://example.com/_astro/page.abc.js'), [
      'https://example.com/_astro/config.1.js',
      'https://example.com/x/side.js',
      'https://example.com/_astro/lazy.2.js',
    ]);
  });
});

describe('isHealthyReply', () => {
  test('exactly {"ok":true,"service":"bmu-waitlist"}, in any key order or spacing', () => {
    assert.equal(isHealthyReply('{"ok":true,"service":"bmu-waitlist"}'), true);
    assert.equal(isHealthyReply(' { "service": "bmu-waitlist", "ok": true }\n'), true);
  });

  const unhealthy = [
    ['not ok', '{"ok":false,"service":"bmu-waitlist"}'],
    ['other service', '{"ok":true,"service":"something-else"}'],
    ['extra field', '{"ok":true,"service":"bmu-waitlist","error":"x"}'],
    ['missing field', '{"ok":true}'],
    ['"true" as text', '{"ok":"true","service":"bmu-waitlist"}'],
    ['Google sign-in page', '<!DOCTYPE html><html><title>Sign in</title></html>'],
    ['empty', ''],
  ];
  for (const [name, text] of unhealthy) {
    test(`refuses: ${name}`, () => assert.equal(isHealthyReply(text), false));
  }
});
