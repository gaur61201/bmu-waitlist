// All visible English copy. An Arabic file later uses the same shape (type Strings).
// "{email}" marks where the contact email link goes.
import { CONTACT_EMAIL, SITE_NAME, SITE_URL } from '../config.ts';

export const en = {
  meta: {
    homeTitle: `${SITE_NAME} · Verified founders. Private investors.`,
    description:
      'Early access for founders and investors in Kuwait. Founders pitch in a short video. Investors stay private.',
    privacyTitle: `Privacy note · ${SITE_NAME}`,
    notFoundTitle: `Page not found · ${SITE_NAME}`,
    ogImageAlt: `${SITE_NAME}: Verified founders. Private investors.`,
  },

  header: {
    tagline: 'Kuwait · Early access',
    // The small gold button in the bar that slides in once the hero has scrolled away.
    stickyCta: 'Get early access',
  },

  // The slow strip of sectors under the hero (names come from form.sectors).
  ticker: {
    label: 'Sectors',
    // The strip is one big button: tap, click or Enter pauses and plays it.
    pause: 'Pause sector list',
    play: 'Play sector list',
  },

  hero: {
    title: 'Verified founders. Private investors.',
    sub: 'Founders pitch in a short video. Investors browse privately and choose who they talk to. Kuwait first.',
    founderCta: "I'm a founder: get early access",
    investorCta: "I'm an investor: request an invitation",
    note: 'Free for founders. Investors join by invitation.',
  },

  points: [
    {
      icon: 'video',
      title: 'A short video, not a 40-page deck',
      body: "Show what you're building, in your own words.",
    },
    {
      icon: 'verified',
      title: 'Every founder is verified',
      body: `Checked by ${SITE_NAME} before investors see them.`,
    },
    {
      icon: 'private',
      title: 'Investors stay private',
      body: 'They choose who they talk to. No cold messages.',
    },
  ],

  walkthrough: {
    title: 'See how it works',
    note: '56 seconds · tap for sound',
    videoLabel: `${SITE_NAME} walkthrough video`,
    play: 'Play video',
    pause: 'Pause video',
    replay: 'Replay video',
    // Shown on the sound button while the video is muted.
    tapForSound: 'Tap for sound',
    mute: 'Mute sound',
    // The video ends with "Send them this.": phones open the share sheet, elsewhere the link is copied.
    share: 'Share',
    linkCopied: 'Link copied',
  },

  form: {
    title: 'Join early access',
    lead: 'Takes under a minute.',
    roleGroupLabel: "I'm joining as",
    roles: { founder: 'Founder', investor: 'Investor' },
    labels: {
      full_name: 'Full name',
      business_name: 'Business name',
      email: 'Email',
      whatsapp: 'WhatsApp number',
      stage: 'Stage',
      sector: 'Sector',
      sector_other: 'Your sector',
      investor_type: 'Investor type',
    },
    optional: 'Optional',
    whatsappPlaceholder: '+965 5000 0000',
    stages: {
      idea: 'Just an idea',
      registered: 'Registered company',
      revenue: 'Earning revenue',
    },
    sectorPlaceholder: 'Choose a sector',
    sectors: {
      food_beverage: 'Food & beverage',
      beauty_wellness: 'Beauty & wellness',
      retail_ecommerce: 'Retail & e-commerce',
      franchise: 'Franchise',
      health: 'Health',
      services: 'Services',
      tech_apps: 'Tech & apps',
      other: 'Other',
    },
    investorTypes: {
      angel: 'Angel',
      family_office: 'Family office',
      fund: 'Fund',
      other: 'Other',
    },
    consent: `We'll only use this to contact you about ${SITE_NAME} early access. We never share it.`,
    privacyLink: 'Privacy note',
    submit: { founder: 'Get early access', investor: 'Request an invitation' },
    sending: 'Sending…',
    noscript: 'This form needs JavaScript. You can also email {email}.',
    // Hidden from people (off-screen, aria-hidden); only bots fill it in.
    honeypotLabel: 'Leave this empty',
  },

  errors: {
    full_name: 'Please enter your name.',
    business_name: 'Please enter your business name.',
    email: 'Please enter a valid email.',
    whatsapp: 'Please check this number.',
    choose: 'Please choose one.',
    sector_other: 'Please tell us your sector.',
    send: 'Something went wrong. Please try again, or email {email}.',
  },

  success: {
    title: "You're on the list.",
    body: "We'll be in touch.",
    shareLead: 'Know a founder who should be here?',
    shareButton: 'Share on WhatsApp',
    shareText: `Founders in Kuwait: get early access to ${SITE_NAME}. Verified founders, private investors. ${SITE_URL}/?src=share`,
  },

  footer: {
    disclaimer: `${SITE_NAME} connects founders and investors. It doesn't handle money or offer investments.`,
    privacy: 'Privacy',
    place: (year: number) => `Kuwait · ${year}`,
  },

  privacy: {
    title: 'Privacy note',
    items: [
      {
        label: 'What we collect:',
        text: 'your name, email, WhatsApp number if you give it, and either your business name, stage and sector (founders) or your investor type (investors). We also save which link you came from and your browser type.',
      },
      { label: 'Why:', text: `only to contact you about early access to ${SITE_NAME}.` },
      {
        label: 'Who sees it:',
        text: `only the ${SITE_NAME} team. It's stored in a private Google Sheet.`,
      },
      {
        label: '',
        text: 'When you sign up, we also get an email with your details. Google (which stores the sheet) and GitHub (which hosts this site) may keep basic technical logs, such as IP addresses.',
      },
      { label: '', text: 'We never sell or share it. No ads, no tracking cookies.' },
      {
        label: 'How long we keep it:',
        text: 'until early access is over, or until you ask us to delete it, whichever comes first.',
      },
      {
        label: 'To delete your data:',
        text: "email {email} and we'll delete it within 7 days.",
      },
    ],
    lastUpdated: 'Last updated: 5 December 2026',
  },

  notFound: {
    title: "This page doesn't exist.",
    back: `Back to ${SITE_NAME}`,
  },

  a11y: {
    opensWhatsApp: '(opens WhatsApp)',
  },
};

export type Strings = typeof en;
