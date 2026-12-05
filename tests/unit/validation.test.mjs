// Drift guard: every shared case goes through the site's validate() and Code.gs validate().
// Any difference between them, or from the expected result, fails.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import * as site from '../../src/lib/validate.ts';
import { en } from '../../src/content/en.ts';
import { loadAppsScript } from '../../scripts/gas-harness.mjs';
import { cases } from './validation-cases.mjs';

const gas = loadAppsScript();

describe('site and Apps Script validate() agree on every shared case', () => {
  for (const [name, payload, expected] of cases) {
    test(name, () => {
      const fromSite = site.validate(payload);
      const fromGas = gas.validate(payload);
      assert.deepEqual(fromSite, fromGas, `site ${JSON.stringify(fromSite)} vs Code.gs ${JSON.stringify(fromGas)}`);
      assert.deepEqual(fromSite, expected);
    });
  }
});

describe('allowed values and limits match', () => {
  for (const name of ['ROLES', 'STAGES', 'SECTORS', 'INVESTOR_TYPES', 'LIMITS', 'FIELD_ORDER']) {
    test(name, () => assert.deepEqual(gas.run(name), JSON.parse(JSON.stringify(site[name]))));
  }

  test('SRC_PATTERN', () => assert.equal(gas.run('SRC_PATTERN.source'), site.SRC_PATTERN.source));
});

describe('every allowed value has a label in the strings file', () => {
  test('stages', () => assert.deepEqual(Object.keys(en.form.stages), [...site.STAGES]));
  test('sectors', () => assert.deepEqual(Object.keys(en.form.sectors), [...site.SECTORS]));
  test('investor types', () => assert.deepEqual(Object.keys(en.form.investorTypes), [...site.INVESTOR_TYPES]));
  test('roles', () => assert.deepEqual(Object.keys(en.form.roles), [...site.ROLES]));
});
