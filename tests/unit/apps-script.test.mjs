// Behaviour of apps-script/Code.gs, run in a Node vm with stubbed Google services.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { MIN_FILL_MS, SITE_NAME } from '../../src/config.ts';
import { loadAppsScript, memoryStore } from '../../scripts/gas-harness.mjs';
import { founder, investor } from './validation-cases.mjs';

const HEADER = [
  'timestamp',
  'role',
  'full_name',
  'business_name',
  'email',
  'whatsapp',
  'stage',
  'sector',
  'sector_other',
  'investor_type',
  'src',
  'user_agent',
];

describe('constants match src/config.ts', () => {
  test('SITE_NAME', () => assert.equal(loadAppsScript().run('SITE_NAME'), SITE_NAME));
  test('MIN_FILL_MS', () => assert.equal(loadAppsScript().run('MIN_FILL_MS'), MIN_FILL_MS));
});

describe('doGet', () => {
  test('health check replies JSON', () => {
    const res = loadAppsScript().doGet();
    assert.equal(res.mimeType, 'application/json');
    assert.deepEqual(res.body, { ok: true, service: 'bmu-waitlist' });
  });
});

describe('doPost: saving', () => {
  test('founder: creates the Signups tab with a header, then one row', () => {
    const gas = loadAppsScript();
    const res = gas.doPost(founder({ src: 'share' }));
    assert.equal(res.mimeType, 'application/json');
    assert.deepEqual(res.body, { ok: true });
    const rows = gas.store.rows;
    assert.deepEqual(rows[0], HEADER);
    assert.equal(gas.calls.frozenRows, 1);
    assert.equal(rows.length, 2);
    const row = rows[1];
    assert.match(row[0], /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+03:00$/, 'timestamp in Kuwait time');
    assert.deepEqual(row.slice(1), [
      'founder',
      'Sara Ahmad',
      'Date Box',
      'sara@example.com',
      "'+965 5000 0000",
      'idea',
      'food_beverage',
      '',
      '',
      'share',
      'Mozilla/5.0 (test)',
    ]);
  });

  test('investor row leaves founder fields empty', () => {
    const gas = loadAppsScript();
    gas.doPost(investor({ investor_type: 'family_office' }));
    const row = gas.store.rows[1];
    assert.deepEqual(row.slice(1), [
      'investor',
      'Omar Khalid',
      '',
      'omar@example.com',
      '',
      '',
      '',
      '',
      'family_office',
      'linkedin',
      'Mozilla/5.0 (test)',
    ]);
  });

  test('trims text before saving', () => {
    const gas = loadAppsScript();
    gas.doPost(founder({ full_name: '  Sara  ', email: ' sara@example.com ' }));
    assert.equal(gas.store.rows[1][2], 'Sara');
    assert.equal(gas.store.rows[1][4], 'sara@example.com');
  });

  test('existing tab without a header gets one', () => {
    const gas = loadAppsScript({ store: memoryStore([]) });
    gas.doPost(founder());
    assert.deepEqual(gas.store.rows[0], HEADER);
    assert.equal(gas.store.rows.length, 2);
  });

  test('uses the lock and always releases it', () => {
    const gas = loadAppsScript();
    gas.doPost(founder());
    assert.equal(gas.calls.lockWaits, 1);
    assert.equal(gas.calls.lockReleases, 1);
  });

  test('lock timeout replies server error and writes nothing', () => {
    const gas = loadAppsScript({ lockFails: true });
    assert.deepEqual(gas.doPost(founder()).body, { ok: false, error: 'server' });
    assert.equal(gas.store.rows, null);
  });
});

describe('doPost: formula-injection guard', () => {
  test('values starting with = + - @ get a leading apostrophe', () => {
    const gas = loadAppsScript();
    gas.doPost(founder({ full_name: '=HYPERLINK("x")', business_name: '+Plus', sector: 'other', sector_other: '-cmd' }));
    const row = gas.store.rows[1];
    assert.equal(row[2], `'=HYPERLINK("x")`);
    assert.equal(row[3], "'+Plus");
    assert.equal(row[8], "'-cmd");
  });

  test('email starting with @ is rejected by validation anyway; = in local part is guarded', () => {
    const gas = loadAppsScript();
    assert.deepEqual(gas.doPost(founder({ email: '=x@example.com' })).body, { ok: true });
    assert.equal(gas.store.rows[1][4], "'=x@example.com");
  });

  test('WhatsApp number without + is still stored as text', () => {
    const gas = loadAppsScript();
    gas.doPost(founder({ whatsapp: '0096550000000' }));
    assert.equal(gas.store.rows[1][5], "'0096550000000");
  });
});

describe('doPost: silent drops (reply ok, write nothing, no email)', () => {
  test('honeypot filled', () => {
    const gas = loadAppsScript();
    assert.deepEqual(gas.doPost(founder({ company_website: 'http://spam.example' })).body, { ok: true });
    assert.equal(gas.store.rows, null);
    assert.equal(gas.mail.length, 0);
  });

  test('honeypot filled even when the rest is invalid', () => {
    const gas = loadAppsScript();
    assert.deepEqual(gas.doPost({ company_website: 'x' }).body, { ok: true });
    assert.equal(gas.store.rows, null);
  });

  test('faster than MIN_FILL_MS', () => {
    const gas = loadAppsScript();
    assert.deepEqual(gas.doPost(founder({ elapsed_ms: MIN_FILL_MS - 1 })).body, { ok: true });
    assert.equal(gas.store.rows, null);
  });

  test('exactly MIN_FILL_MS is accepted', () => {
    const gas = loadAppsScript();
    gas.doPost(founder({ elapsed_ms: MIN_FILL_MS }));
    assert.equal(gas.store.rows.length, 2);
  });
});

describe('doPost: rejects', () => {
  test('invalid payload', () => {
    const gas = loadAppsScript();
    assert.deepEqual(gas.doPost(founder({ email: 'nope' })).body, { ok: false, error: 'invalid' });
    assert.equal(gas.store.rows, null);
  });

  test('not JSON', () => {
    assert.deepEqual(loadAppsScript().doPost('not json').body, { ok: false, error: 'invalid' });
  });

  test('JSON array', () => {
    assert.deepEqual(loadAppsScript().doPost('[1,2]').body, { ok: false, error: 'invalid' });
  });

  test('empty body', () => {
    assert.deepEqual(loadAppsScript().doPost('').body, { ok: false, error: 'invalid' });
  });

  test('body over 5000 chars', () => {
    const body = JSON.stringify(founder({ user_agent: 'x'.repeat(6000) }));
    assert.deepEqual(loadAppsScript().doPost(body).body, { ok: false, error: 'invalid' });
  });
});

describe('doPost: duplicates', () => {
  test('same email + role twice: one row, both reply ok, one email', () => {
    const gas = loadAppsScript();
    assert.deepEqual(gas.doPost(founder()).body, { ok: true });
    assert.deepEqual(gas.doPost(founder({ email: 'SARA@example.com', full_name: 'Sara A' })).body, { ok: true });
    assert.equal(gas.store.rows.length, 2);
    assert.equal(gas.mail.length, 1);
  });

  test('same email, other role: two rows', () => {
    const gas = loadAppsScript();
    gas.doPost(founder({ email: 'both@example.com' }));
    gas.doPost(investor({ email: 'both@example.com' }));
    assert.equal(gas.store.rows.length, 3);
  });

  test('guarded email still counts as duplicate', () => {
    const gas = loadAppsScript();
    gas.doPost(founder({ email: '=x@example.com' }));
    gas.doPost(founder({ email: '=x@example.com' }));
    assert.equal(gas.store.rows.length, 2);
  });
});

describe('doPost: throttle', () => {
  const now = Date.UTC(2026, 11, 5, 9, 0, 30);

  test('more than 60 valid submits in one window replies busy', () => {
    const gas = loadAppsScript({ fixedNow: now });
    const replies = [];
    for (let i = 0; i < 61; i++) replies.push(gas.doPost(founder({ email: `p${i}@example.com` })).body);
    assert.deepEqual(replies[59], { ok: true });
    assert.deepEqual(replies[60], { ok: false, error: 'busy' });
    assert.equal(gas.store.rows.length, 61, 'header + 60 rows');
  });

  test('junk, bot and invalid requests do not count', () => {
    const gas = loadAppsScript({ fixedNow: now });
    for (let i = 0; i < 100; i++) {
      assert.deepEqual(gas.doPost('not json').body, { ok: false, error: 'invalid' });
      assert.deepEqual(gas.doPost(founder({ email: `bot${i}@example.com`, company_website: 'x' })).body, { ok: true });
      assert.deepEqual(gas.doPost(founder({ email: `fast${i}@example.com`, elapsed_ms: 10 })).body, { ok: true });
      assert.deepEqual(gas.doPost(founder({ email: 'not-an-email' })).body, { ok: false, error: 'invalid' });
    }
    for (let i = 0; i < 60; i++) {
      assert.deepEqual(gas.doPost(founder({ email: `real${i}@example.com` })).body, { ok: true }, `real submit ${i}`);
    }
    assert.equal(gas.store.rows.length, 61, 'header + 60 rows, no bot rows');
  });

  test('a new window starts a new count', () => {
    const gas = loadAppsScript({ fixedNow: now });
    for (let i = 0; i < 60; i++) gas.doPost(founder({ email: `a${i}@example.com` }));
    assert.deepEqual(gas.doPost(founder({ email: 'late@example.com' })).body, { ok: false, error: 'busy' });
    gas.run(`void (Date.now = () => ${now + 60_000})`);
    assert.deepEqual(gas.doPost(founder({ email: 'late@example.com' })).body, { ok: true });
  });
});

describe('doPost: email notification', () => {
  test('founder email subject and body', () => {
    const gas = loadAppsScript();
    gas.doPost(founder({ sector: 'other', sector_other: 'Logistics' }));
    assert.equal(gas.mail.length, 1);
    const [mail] = gas.mail;
    assert.equal(mail.to, 'owner@example.com');
    assert.equal(mail.subject, `${SITE_NAME} signup: Founder · Sara Ahmad`);
    assert.match(mail.body, /Sector: other \(Logistics\)/);
    assert.match(mail.body, /Source: direct/);
  });

  test('investor email subject', () => {
    const gas = loadAppsScript();
    gas.doPost(investor());
    assert.equal(gas.mail[0].subject, `${SITE_NAME} signup: Investor · Omar Khalid`);
    assert.match(gas.mail[0].body, /Investor type: angel/);
  });

  test('email failure never loses the row', () => {
    const gas = loadAppsScript({ mailFails: true });
    assert.deepEqual(gas.doPost(founder()).body, { ok: true });
    assert.equal(gas.store.rows.length, 2);
  });
});
