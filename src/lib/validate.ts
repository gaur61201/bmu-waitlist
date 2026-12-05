// Signup validation rules (pure, no DOM). apps-script/Code.gs has the same rules in
// validate(); tests/unit/validation.test.mjs runs one shared set of cases through
// both and fails on any difference. Change both together.

export const ROLES = ['founder', 'investor'] as const;
export const STAGES = ['idea', 'registered', 'revenue'] as const;
export const SECTORS = [
  'food_beverage',
  'beauty_wellness',
  'retail_ecommerce',
  'franchise',
  'health',
  'services',
  'tech_apps',
  'other',
] as const;
export const INVESTOR_TYPES = ['angel', 'family_office', 'fund', 'other'] as const;

export type Role = (typeof ROLES)[number];

export const LIMITS = {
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
} as const;

/** Every payload field, in the order errors are reported. */
export const FIELD_ORDER = [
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
] as const;

export type Field = (typeof FIELD_ORDER)[number];
export type Invalid = Field | 'payload';

export interface Payload {
  role: string;
  full_name: string;
  business_name: string;
  email: string;
  whatsapp: string;
  stage: string;
  sector: string;
  sector_other: string;
  investor_type: string;
  src: string;
  user_agent: string;
  company_website: string;
  elapsed_ms: number;
}

const CONTROL_CHARS = /[\u0000-\u001F\u007F]/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)*\.[^\s@.]{2,}$/;
const PHONE_PATTERN = /^[0-9 +]+$/;
export const SRC_PATTERN = /^[a-z0-9_-]{1,30}$/;

const oneOf = (list: readonly string[], value: string | null) => value !== null && list.includes(value);

/** Text length within [min, max] after trimming, with no control characters. null = not a string. */
function within(value: string | null, min: number, max: number): boolean {
  return value !== null && value.length >= min && value.length <= max && !CONTROL_CHARS.test(value);
}

export function isPhone(value: string): boolean {
  const digits = value.replace(/[^0-9]/g, '').length;
  return (
    value.length <= LIMITS.whatsapp &&
    PHONE_PATTERN.test(value) &&
    digits >= LIMITS.whatsappDigits[0] &&
    digits <= LIMITS.whatsappDigits[1]
  );
}

export function isEmail(value: string): boolean {
  return value.length <= LIMITS.email && !CONTROL_CHARS.test(value) && EMAIL_PATTERN.test(value);
}

/** Returns the invalid fields in FIELD_ORDER; an empty list means valid. */
export function validate(payload: unknown): Invalid[] {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return ['payload'];
  const p = payload as Record<string, unknown>;
  const bad = new Set<Field>();

  // Trimmed string, '' when missing, null when present but not a string.
  const text = (key: Field): string | null => {
    const v = p[key];
    if (v === undefined) return '';
    return typeof v === 'string' ? v.trim() : null;
  };

  const role = text('role');
  if (!oneOf(ROLES, role)) bad.add('role');

  if (!within(text('full_name'), LIMITS.full_name[0], LIMITS.full_name[1])) bad.add('full_name');

  const email = text('email');
  if (email === null || !isEmail(email)) bad.add('email');

  const whatsapp = text('whatsapp');
  if (whatsapp === null || (whatsapp !== '' && !isPhone(whatsapp))) bad.add('whatsapp');

  const business = text('business_name');
  const stage = text('stage');
  const sector = text('sector');
  const sectorOther = text('sector_other');
  const investorType = text('investor_type');

  if (role === 'founder') {
    if (!within(business, LIMITS.business_name[0], LIMITS.business_name[1])) bad.add('business_name');
    if (!oneOf(STAGES, stage)) bad.add('stage');
    if (!oneOf(SECTORS, sector)) bad.add('sector');
    if (sector === 'other' ? !within(sectorOther, 1, LIMITS.sector_other) : sectorOther !== '') {
      bad.add('sector_other');
    }
    if (investorType !== '') bad.add('investor_type');
  } else if (role === 'investor') {
    if (business !== '') bad.add('business_name');
    if (stage !== '') bad.add('stage');
    if (sector !== '') bad.add('sector');
    if (sectorOther !== '') bad.add('sector_other');
    if (!oneOf(INVESTOR_TYPES, investorType)) bad.add('investor_type');
  }

  const src = text('src');
  if (src === null || !SRC_PATTERN.test(src)) bad.add('src');

  if (!within(text('user_agent'), 0, LIMITS.user_agent)) bad.add('user_agent');

  const honeypot = text('company_website');
  if (honeypot === null || honeypot.length > LIMITS.company_website) bad.add('company_website');

  const elapsed = p.elapsed_ms;
  if (
    typeof elapsed !== 'number' ||
    !Number.isInteger(elapsed) ||
    elapsed < 0 ||
    elapsed > LIMITS.elapsed_ms
  ) {
    bad.add('elapsed_ms');
  }

  return FIELD_ORDER.filter((f) => bad.has(f));
}
