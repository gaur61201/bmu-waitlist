/**
 * @OnlyCurrentDoc
 *
 * Waitlist signups: Google Apps Script web app.
 *
 * Bound to the private signup Google Sheet (Extensions > Apps Script), so it holds no
 * sheet ID. The site POSTs a JSON string with Content-Type text/plain (no CORS preflight);
 * every reply is JSON. Setup and deploy steps: apps-script/README.md.
 *
 * validate() must stay in step with src/lib/validate.ts in the site repo:
 * tests/unit/validation.test.mjs runs the same cases through both.
 */

const SITE_NAME = 'BMU'; // Must match src/config.ts (a unit test checks).
const SERVICE_NAME = 'bmu-waitlist';
const SHEET_NAME = 'Signups';
const TIME_ZONE = 'Asia/Kuwait';
const MIN_FILL_MS = 3000; // Must match src/config.ts (a unit test checks).
const RATE_LIMIT = 60; // More than this many valid submits...
const RATE_WINDOW_SECONDS = 60; // ...in one window replies "busy". Junk and bot requests don't count.
const MAX_BODY_CHARS = 5000;
const LOCK_WAIT_MS = 10000;

const COLUMNS = [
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

// ---------- Validation (same rules as src/lib/validate.ts) ----------

const ROLES = ['founder', 'investor'];
const STAGES = ['idea', 'registered', 'revenue'];
const SECTORS = [
  'food_beverage',
  'beauty_wellness',
  'retail_ecommerce',
  'franchise',
  'health',
  'services',
  'tech_apps',
  'other',
];
const INVESTOR_TYPES = ['angel', 'family_office', 'fund', 'other'];

const LIMITS = {
  full_name: [2, 80],
  business_name: [2, 100],
  email: 120,
  whatsapp: 30,
  whatsappDigits: [8, 15],
  sector_other: 60,
  src: 30,
  user_agent: 300,
  company_website: 200,
  elapsed_ms: 1e10,
};

const FIELD_ORDER = [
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
  'company_website',
  'elapsed_ms',
];

const CONTROL_CHARS = /[\u0000-\u001F\u007F]/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)*\.[^\s@.]{2,}$/;
const PHONE_PATTERN = /^[0-9 +]+$/;
const SRC_PATTERN = /^[a-z0-9_-]{1,30}$/;

/**
 * Pure check of a signup payload. Returns the invalid fields in FIELD_ORDER;
 * an empty array means valid. ['payload'] means it is not an object at all.
 */
function validate(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return ['payload'];
  const bad = {};

  // Trimmed string, '' when missing, null when present but not a string.
  const text = (key) => {
    const v = payload[key];
    if (v === undefined) return '';
    return typeof v === 'string' ? v.trim() : null;
  };
  const oneOf = (list, value) => value !== null && list.indexOf(value) !== -1;
  const within = (value, min, max) =>
    value !== null && value.length >= min && value.length <= max && !CONTROL_CHARS.test(value);

  const role = text('role');
  if (!oneOf(ROLES, role)) bad.role = true;

  if (!within(text('full_name'), LIMITS.full_name[0], LIMITS.full_name[1])) bad.full_name = true;

  const email = text('email');
  if (email === null || !isEmail_(email)) bad.email = true;

  const whatsapp = text('whatsapp');
  if (whatsapp === null || (whatsapp !== '' && !isPhone_(whatsapp))) bad.whatsapp = true;

  const business = text('business_name');
  const stage = text('stage');
  const sector = text('sector');
  const sectorOther = text('sector_other');
  const investorType = text('investor_type');

  if (role === 'founder') {
    if (!within(business, LIMITS.business_name[0], LIMITS.business_name[1])) bad.business_name = true;
    if (!oneOf(STAGES, stage)) bad.stage = true;
    if (!oneOf(SECTORS, sector)) bad.sector = true;
    if (sector === 'other' ? !within(sectorOther, 1, LIMITS.sector_other) : sectorOther !== '') {
      bad.sector_other = true;
    }
    if (investorType !== '') bad.investor_type = true;
  } else if (role === 'investor') {
    if (business !== '') bad.business_name = true;
    if (stage !== '') bad.stage = true;
    if (sector !== '') bad.sector = true;
    if (sectorOther !== '') bad.sector_other = true;
    if (!oneOf(INVESTOR_TYPES, investorType)) bad.investor_type = true;
  }

  const src = text('src');
  if (src === null || !SRC_PATTERN.test(src)) bad.src = true;

  if (!within(text('user_agent'), 0, LIMITS.user_agent)) bad.user_agent = true;

  const honeypot = text('company_website');
  if (honeypot === null || honeypot.length > LIMITS.company_website) bad.company_website = true;

  const elapsed = payload.elapsed_ms;
  if (
    typeof elapsed !== 'number' ||
    !Number.isInteger(elapsed) ||
    elapsed < 0 ||
    elapsed > LIMITS.elapsed_ms
  ) {
    bad.elapsed_ms = true;
  }

  return FIELD_ORDER.filter((f) => bad[f] === true);
}

function isPhone_(value) {
  const digits = value.replace(/[^0-9]/g, '').length;
  return (
    value.length <= LIMITS.whatsapp &&
    PHONE_PATTERN.test(value) &&
    digits >= LIMITS.whatsappDigits[0] &&
    digits <= LIMITS.whatsappDigits[1]
  );
}

function isEmail_(value) {
  return value.length <= LIMITS.email && !CONTROL_CHARS.test(value) && EMAIL_PATTERN.test(value);
}

// ---------- Web app entry points ----------

/** Health check: open the /exec URL in a browser. */
function doGet() {
  return json_({ ok: true, service: SERVICE_NAME });
}

function doPost(e) {
  try {
    const payload = parseBody_(e);
    if (payload === null) return json_({ ok: false, error: 'invalid' });

    // Bots: pretend it worked, store nothing.
    if (isBot_(payload)) return json_({ ok: true });

    if (validate(payload).length > 0) return json_({ ok: false, error: 'invalid' });

    // Counted only now, so junk requests can't use up the limit and lock real visitors out.
    if (overRateLimit_()) return json_({ ok: false, error: 'busy' });

    const row = toRow_(payload, new Date());
    let added = false;

    const lock = LockService.getScriptLock();
    lock.waitLock(LOCK_WAIT_MS); // Throws if it can't get the lock in time.
    try {
      const sheet = getSheet_();
      if (!isDuplicate_(sheet, row)) {
        sheet.appendRow(row.map((value, i) => toCell_(COLUMNS[i], value)));
        added = true;
      }
    } finally {
      lock.releaseLock();
    }

    if (added) notify_(payload);
    return json_({ ok: true });
  } catch (err) {
    console.error('doPost failed: ' + err);
    return json_({ ok: false, error: 'server' });
  }
}

// ---------- Helpers ----------

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function parseBody_(e) {
  const body = e && e.postData && e.postData.contents;
  if (typeof body !== 'string' || body.length === 0 || body.length > MAX_BODY_CHARS) return null;
  try {
    const parsed = JSON.parse(body);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch (err) {
    return null;
  }
}

function isBot_(payload) {
  const honeypot = payload.company_website;
  const filled = honeypot !== undefined && honeypot !== null && String(honeypot).trim() !== '';
  const tooFast = typeof payload.elapsed_ms === 'number' && payload.elapsed_ms < MIN_FILL_MS;
  return filled || tooFast;
}

/** Counts valid submits in a fixed window. Approximate under heavy concurrency, which is fine here. */
function overRateLimit_() {
  const cache = CacheService.getScriptCache();
  const key = 'rate_' + Math.floor(Date.now() / (RATE_WINDOW_SECONDS * 1000));
  const count = Number(cache.get(key) || 0) + 1;
  cache.put(key, String(count), RATE_WINDOW_SECONDS * 2);
  return count > RATE_LIMIT;
}

/** One sheet row in COLUMNS order. Text is trimmed; fields that don't apply are ''. */
function toRow_(p, now) {
  const clean = (key) => (typeof p[key] === 'string' ? p[key].trim() : '');
  return [
    Utilities.formatDate(now, TIME_ZONE, "yyyy-MM-dd'T'HH:mm:ssXXX"),
    clean('role'),
    clean('full_name'),
    clean('business_name'),
    clean('email'),
    clean('whatsapp'),
    clean('stage'),
    clean('sector'),
    clean('sector_other'),
    clean('investor_type'),
    clean('src'),
    clean('user_agent'),
  ];
}

/** Stops spreadsheet formula injection: a leading = + - or @ becomes text. */
function guardCell_(value) {
  const s = String(value);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

/**
 * Value as written to the sheet. WhatsApp numbers are always forced to text, so Sheets
 * never turns them into numbers (which would drop leading zeros). The apostrophe is
 * hidden in Sheets and not returned by getValues().
 */
function toCell_(column, value) {
  if (column === 'whatsapp' && value !== '') return "'" + value;
  return guardCell_(value);
}

function getSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) sheet = ss.insertSheet(SHEET_NAME);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(COLUMNS);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

/** True when a row with the same email (any case) and role already exists. */
function isDuplicate_(sheet, row) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return false;
  const roleCol = COLUMNS.indexOf('role') + 1;
  const emailCol = COLUMNS.indexOf('email') + 1;
  const values = sheet.getRange(2, roleCol, lastRow - 1, emailCol - roleCol + 1).getValues();
  const role = row[roleCol - 1];
  const email = String(row[emailCol - 1]).toLowerCase();
  return values.some(
    (r) => String(r[0]) === role && String(r[emailCol - roleCol]).trim().toLowerCase() === email,
  );
}

/** Emails the script owner about a new row. A failure here never loses the row. */
function notify_(p) {
  try {
    const to = Session.getEffectiveUser().getEmail();
    if (!to) return;
    const founder = p.role === 'founder';
    const subject = SITE_NAME + ' signup: ' + (founder ? 'Founder' : 'Investor') + ' · ' + p.full_name.trim();
    const lines = [
      'Role: ' + (founder ? 'Founder' : 'Investor'),
      'Name: ' + p.full_name.trim(),
      'Email: ' + p.email.trim(),
      'WhatsApp: ' + ((p.whatsapp || '').trim() || '-'),
    ];
    if (founder) {
      lines.push('Business: ' + p.business_name.trim());
      lines.push('Stage: ' + p.stage);
      lines.push('Sector: ' + p.sector + (p.sector === 'other' ? ' (' + p.sector_other.trim() + ')' : ''));
    } else {
      lines.push('Investor type: ' + p.investor_type);
    }
    lines.push('Source: ' + p.src);
    MailApp.sendEmail(to, subject, lines.join('\n'));
  } catch (err) {
    console.warn('Notification email failed: ' + err);
  }
}
