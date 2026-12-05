// Shared validation cases. validation.test.mjs runs every case through BOTH
// src/lib/validate.ts (the site) and validate() in apps-script/Code.gs (Google).
// `invalid` lists the fields that must be rejected, in field order. [] means valid.

const many = (n, ch = 'a') => ch.repeat(n);

export const founder = (over = {}) => ({
  role: 'founder',
  full_name: 'Sara Ahmad',
  business_name: 'Date Box',
  email: 'sara@example.com',
  whatsapp: '+965 5000 0000',
  stage: 'idea',
  sector: 'food_beverage',
  sector_other: '',
  investor_type: '',
  src: 'direct',
  user_agent: 'Mozilla/5.0 (test)',
  company_website: '',
  elapsed_ms: 12000,
  ...over,
});

export const investor = (over = {}) => ({
  role: 'investor',
  full_name: 'Omar Khalid',
  business_name: '',
  email: 'omar@example.com',
  whatsapp: '',
  stage: '',
  sector: '',
  sector_other: '',
  investor_type: 'angel',
  src: 'linkedin',
  user_agent: 'Mozilla/5.0 (test)',
  company_website: '',
  elapsed_ms: 9000,
  ...over,
});

/** @type {Array<[name: string, payload: unknown, invalid: string[]]>} */
export const cases = [
  // ---------- valid ----------
  ['founder, all fields', founder(), []],
  ['founder, no WhatsApp', founder({ whatsapp: '' }), []],
  ['founder, stage registered', founder({ stage: 'registered' }), []],
  ['founder, stage revenue', founder({ stage: 'revenue' }), []],
  ['founder, sector beauty_wellness', founder({ sector: 'beauty_wellness' }), []],
  ['founder, sector retail_ecommerce', founder({ sector: 'retail_ecommerce' }), []],
  ['founder, sector franchise', founder({ sector: 'franchise' }), []],
  ['founder, sector health', founder({ sector: 'health' }), []],
  ['founder, sector services', founder({ sector: 'services' }), []],
  ['founder, sector tech_apps', founder({ sector: 'tech_apps' }), []],
  ['founder, sector other with text', founder({ sector: 'other', sector_other: 'Logistics' }), []],
  ['founder, sector_other 60 chars', founder({ sector: 'other', sector_other: many(60) }), []],
  ['investor, angel', investor(), []],
  ['investor, family_office', investor({ investor_type: 'family_office' }), []],
  ['investor, fund', investor({ investor_type: 'fund' }), []],
  ['investor, other', investor({ investor_type: 'other' }), []],
  ['investor with WhatsApp', investor({ whatsapp: '96550000000' }), []],
  ['name 2 chars', founder({ full_name: 'Al' }), []],
  ['name 80 chars', founder({ full_name: many(80) }), []],
  ['name with spaces around is trimmed', founder({ full_name: '  Sara  ' }), []],
  ['Arabic name', founder({ full_name: 'سارة أحمد' }), []],
  ['business 2 chars', founder({ business_name: 'AB' }), []],
  ['business 100 chars', founder({ business_name: many(100) }), []],
  ['email 120 chars', founder({ email: many(108) + '@example.com' }), []],
  ['email with plus and subdomain', founder({ email: 'sara+waitlist@mail.example.co' }), []],
  ['WhatsApp 8 digits', founder({ whatsapp: '50000000' }), []],
  ['WhatsApp 15 digits with +', founder({ whatsapp: '+123456789012345' }), []],
  ['WhatsApp with extra spaces', founder({ whatsapp: '+965 5 000 0000' }), []],
  ['src 30 chars', founder({ src: many(30) }), []],
  ['src with dash, underscore, digits', founder({ src: 'wa-group_2' }), []],
  ['empty user agent', founder({ user_agent: '' }), []],
  ['user agent 300 chars', founder({ user_agent: many(300) }), []],
  ['elapsed 0 (bot check is separate)', founder({ elapsed_ms: 0 }), []],

  // ---------- invalid: whole payload ----------
  ['payload null', null, ['payload']],
  ['payload array', [], ['payload']],
  ['payload string', 'hello', ['payload']],
  ['payload number', 42, ['payload']],

  // ---------- invalid: empty forms ----------
  [
    'empty founder form',
    founder({ full_name: '', business_name: '', email: '', whatsapp: '', stage: '', sector: '' }),
    ['full_name', 'business_name', 'email', 'stage', 'sector'],
  ],
  [
    'empty investor form',
    investor({ full_name: '', email: '', investor_type: '' }),
    ['full_name', 'email', 'investor_type'],
  ],

  // ---------- role ----------
  ['role missing', founder({ role: undefined }), ['role']],
  ['role unknown', founder({ role: 'admin' }), ['role']],
  ['role not a string', founder({ role: 1 }), ['role']],

  // ---------- full_name ----------
  ['name 1 char', founder({ full_name: 'A' }), ['full_name']],
  ['name only spaces', founder({ full_name: '   ' }), ['full_name']],
  ['name 81 chars', founder({ full_name: many(81) }), ['full_name']],
  ['name with newline', founder({ full_name: 'Sara\nAhmad' }), ['full_name']],
  ['name with tab', founder({ full_name: 'Sara\tAhmad' }), ['full_name']],
  ['name not a string', founder({ full_name: 42 }), ['full_name']],
  ['name null', founder({ full_name: null }), ['full_name']],

  // ---------- business_name ----------
  ['business 1 char', founder({ business_name: 'A' }), ['business_name']],
  ['business 101 chars', founder({ business_name: many(101) }), ['business_name']],
  ['business missing for founder', founder({ business_name: undefined }), ['business_name']],
  ['investor with business name', investor({ business_name: 'Date Box' }), ['business_name']],

  // ---------- email ----------
  ['email no @', founder({ email: 'sara' }), ['email']],
  ['email no domain', founder({ email: 'sara@' }), ['email']],
  ['email no dot', founder({ email: 'sara@example' }), ['email']],
  ['email trailing dot', founder({ email: 'sara@example.' }), ['email']],
  ['email one-letter ending', founder({ email: 'sara@example.c' }), ['email']],
  ['email with space', founder({ email: 'sara @example.com' }), ['email']],
  ['email no local part', founder({ email: '@example.com' }), ['email']],
  ['email two @', founder({ email: 'sara@@example.com' }), ['email']],
  ['email 121 chars', founder({ email: many(109) + '@example.com' }), ['email']],
  ['email not a string', founder({ email: ['sara@example.com'] }), ['email']],

  // ---------- whatsapp ----------
  ['WhatsApp 7 digits', founder({ whatsapp: '1234567' }), ['whatsapp']],
  ['WhatsApp 16 digits', founder({ whatsapp: '1234567890123456' }), ['whatsapp']],
  ['WhatsApp with dashes', founder({ whatsapp: '+965-5000-0000' }), ['whatsapp']],
  ['WhatsApp with letter', founder({ whatsapp: '+965 5000 000a' }), ['whatsapp']],
  ['WhatsApp with brackets', founder({ whatsapp: '(965) 50000000' }), ['whatsapp']],
  ['WhatsApp over 30 chars', founder({ whatsapp: '+' + ' 1'.repeat(15) }), ['whatsapp']],
  ['WhatsApp as a number', founder({ whatsapp: 96550000000 }), ['whatsapp']],

  // ---------- stage ----------
  ['founder without stage', founder({ stage: '' }), ['stage']],
  ['founder unknown stage', founder({ stage: 'seed' }), ['stage']],
  ['investor with stage', investor({ stage: 'idea' }), ['stage']],

  // ---------- sector ----------
  ['founder without sector', founder({ sector: '' }), ['sector']],
  ['founder unknown sector', founder({ sector: 'crypto' }), ['sector']],
  ['investor with sector', investor({ sector: 'health' }), ['sector']],

  // ---------- sector_other ----------
  ['sector other, empty text', founder({ sector: 'other', sector_other: '' }), ['sector_other']],
  ['sector other, only spaces', founder({ sector: 'other', sector_other: '   ' }), ['sector_other']],
  ['sector other, 61 chars', founder({ sector: 'other', sector_other: many(61) }), ['sector_other']],
  ['sector health with other text', founder({ sector: 'health', sector_other: 'x' }), ['sector_other']],
  ['investor with sector_other', investor({ sector_other: 'x' }), ['sector_other']],

  // ---------- investor_type ----------
  ['investor without type', investor({ investor_type: '' }), ['investor_type']],
  ['investor unknown type', investor({ investor_type: 'vc' }), ['investor_type']],
  ['founder with investor type', founder({ investor_type: 'angel' }), ['investor_type']],

  // ---------- src ----------
  ['src uppercase', founder({ src: 'LinkedIn' }), ['src']],
  ['src empty', founder({ src: '' }), ['src']],
  ['src with space', founder({ src: 'a b' }), ['src']],
  ['src 31 chars', founder({ src: many(31) }), ['src']],
  ['src with dots and slash', founder({ src: '../etc' }), ['src']],
  ['src missing', founder({ src: undefined }), ['src']],

  // ---------- user_agent / company_website / elapsed_ms ----------
  ['user agent 301 chars', founder({ user_agent: many(301) }), ['user_agent']],
  ['user agent not a string', founder({ user_agent: 123 }), ['user_agent']],
  ['honeypot over 200 chars', founder({ company_website: many(201) }), ['company_website']],
  ['elapsed as a string', founder({ elapsed_ms: '5000' }), ['elapsed_ms']],
  ['elapsed negative', founder({ elapsed_ms: -1 }), ['elapsed_ms']],
  ['elapsed not whole', founder({ elapsed_ms: 1.5 }), ['elapsed_ms']],
  ['elapsed null', founder({ elapsed_ms: null }), ['elapsed_ms']],
  ['elapsed missing', founder({ elapsed_ms: undefined }), ['elapsed_ms']],
  ['elapsed too large', founder({ elapsed_ms: 1e11 }), ['elapsed_ms']],

  // ---------- several at once ----------
  ['bad email and bad number', founder({ email: 'x', whatsapp: '12' }), ['email', 'whatsapp']],
];
