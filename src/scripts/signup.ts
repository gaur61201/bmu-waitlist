// Signup form: role switch, hero buttons, validation, spam checks, sending, success/error.
// No copy lives here: every visible string comes from the page (strings file via Astro).
import { MIN_FILL_MS, SHEET_ENDPOINT } from '../config.ts';
import { resolveSource } from '../lib/source.ts';
import { LIMITS, validate, type Payload, type Role } from '../lib/validate.ts';

const ENDPOINT: string = import.meta.env.PUBLIC_SHEET_ENDPOINT || SHEET_ENDPOINT;
const SEND_TIMEOUT_MS = 20000;

/** Fields a person fills in, in page order (also the order for "focus the first error"). */
const USER_FIELDS = [
  'full_name',
  'business_name',
  'email',
  'whatsapp',
  'stage',
  'sector',
  'sector_other',
  'investor_type',
] as const;
type UserField = (typeof USER_FIELDS)[number];
type Control = HTMLInputElement | HTMLSelectElement;

const form = document.querySelector<HTMLFormElement>('#signup');
if (form) setUp(form);

function setUp(form: HTMLFormElement) {
  const $ = <T extends Element>(selector: string, root: ParentNode = document): T => {
    const el = root.querySelector<T>(selector);
    if (!el) throw new Error(`signup: missing ${selector}`);
    return el;
  };

  const formWrap = $<HTMLElement>('[data-form-wrap]');
  const success = $<HTMLElement>('[data-success]');
  const successTitle = $<HTMLElement>('[data-success-title]', success);
  const sendError = $<HTMLElement>('[data-send-error]', form);
  const sendErrorTemplate = $<HTMLTemplateElement>('[data-send-error-template]', form);
  const submit = $<HTMLButtonElement>('button[type="submit"]', form);
  const submitLabel = $<HTMLElement>('[data-submit-label]', submit);
  const roleInput = $<HTMLInputElement>('input[name="role"]', form);
  const sectorSelect = $<HTMLSelectElement>('select[name="sector"]', form);
  const roleButtons = [...form.querySelectorAll<HTMLButtonElement>('[data-role]')];
  const roleBlocks = [...form.querySelectorAll<HTMLElement>('[data-for-role]')];
  const labels = {
    founder: form.dataset.labelFounder ?? '',
    investor: form.dataset.labelInvestor ?? '',
    sending: form.dataset.labelSending ?? '',
  };

  const fields = Object.fromEntries(
    USER_FIELDS.map((name) => {
      const container = $<HTMLElement>(`[data-field="${name}"]`, form);
      return [
        name,
        {
          container,
          controls: [...container.querySelectorAll<Control>('input, select')],
          error: $<HTMLElement>('.field__error', container),
        },
      ];
    }),
  ) as Record<UserField, { container: HTMLElement; controls: Control[]; error: HTMLElement }>;

  const source = resolveSource(location.search, sessionStorageOrNull());
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  // The browser may restore typed values on back/forward; start from what is in the form.
  let role: Role = roleInput.value === 'investor' ? 'investor' : 'founder';
  let submittedOnce = false;
  let sending = false;

  // ---------- Role and conditional fields ----------

  function setRole(next: Role) {
    if (sending) return; // Never switch the form under a request in flight.
    role = next;
    roleInput.value = next;
    for (const button of roleButtons) button.setAttribute('aria-pressed', String(button.dataset.role === next));
    for (const block of roleBlocks) block.hidden = block.dataset.forRole !== next;
    syncSectorOther();
    if (!sending) submitLabel.textContent = labels[next];
    if (submittedOnce) showFieldErrors(findErrors());
  }

  function syncSectorOther() {
    fields.sector_other.container.hidden = !(role === 'founder' && sectorSelect.value === 'other');
  }

  // ---------- Payload and validation ----------

  const value = (name: string): string => {
    const item = form.elements.namedItem(name) as Control | RadioNodeList | null;
    return item ? item.value : '';
  };

  function buildPayload(): Payload {
    const founder = role === 'founder';
    const sector = founder ? value('sector') : '';
    return {
      role,
      full_name: value('full_name').trim(),
      business_name: founder ? value('business_name').trim() : '',
      email: value('email').trim(),
      whatsapp: value('whatsapp').trim(),
      stage: founder ? value('stage') : '',
      sector,
      sector_other: founder && sector === 'other' ? value('sector_other').trim() : '',
      investor_type: founder ? '' : value('investor_type'),
      src: source,
      user_agent: navigator.userAgent.slice(0, LIMITS.user_agent),
      company_website: value('hp_ref'), // The spam trap; see SignupForm.astro.
      elapsed_ms: Math.min(Math.round(performance.now()), LIMITS.elapsed_ms),
    };
  }

  /** Only the fields a person can fix; src, user agent etc. are always valid from here. */
  function findErrors(payload = buildPayload()): UserField[] {
    const invalid = new Set<string>(validate(payload));
    return USER_FIELDS.filter((name) => invalid.has(name) && isShown(fields[name].container));
  }

  const isShown = (el: HTMLElement) => !el.closest('[hidden]');

  function showFieldErrors(invalid: UserField[]) {
    for (const name of USER_FIELDS) {
      const { controls, error } = fields[name];
      const show = invalid.includes(name);
      error.hidden = !show;
      for (const control of controls) {
        if (show) {
          control.setAttribute('aria-invalid', 'true');
          control.setAttribute('aria-describedby', error.id);
        } else {
          control.removeAttribute('aria-invalid');
          control.removeAttribute('aria-describedby');
        }
      }
    }
  }

  /** One small shake per invalid field, on submit only (not on the re-check while typing). */
  function shake(names: UserField[]) {
    if (reduceMotion.matches) return;
    for (const name of names) {
      const { container } = fields[name];
      container.classList.remove('is-shaking');
      void container.offsetWidth; // restarts the animation if it is still running
      container.classList.add('is-shaking');
    }
  }

  function focusField(name: UserField) {
    const { controls } = fields[name];
    const checked = controls.find((c) => c instanceof HTMLInputElement && c.type === 'radio' && c.checked);
    (checked ?? controls[0])?.focus();
  }

  // ---------- Sending ----------

  function setSending(on: boolean) {
    sending = on;
    submit.disabled = on;
    submitLabel.textContent = on ? labels.sending : labels[role];
    form.setAttribute('aria-busy', String(on));
  }

  async function send(payload: Payload): Promise<boolean> {
    if (!ENDPOINT) return false;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), SEND_TIMEOUT_MS);
    try {
      // text/plain keeps this a "simple" request: no CORS preflight, which Apps Script can't answer.
      // Never mode "no-cors": we need to read the reply to know the row was saved.
      const response = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
        redirect: 'follow',
        signal: controller.signal,
      });
      if (!response.ok) return false;
      const reply: unknown = await response.json();
      return typeof reply === 'object' && reply !== null && (reply as { ok?: unknown }).ok === true;
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  function showSendError() {
    sendError.replaceChildren(sendErrorTemplate.content.cloneNode(true));
  }

  function showSuccess() {
    formWrap.hidden = true;
    success.hidden = false;
    successTitle.focus();
  }

  // ---------- Events ----------

  for (const button of roleButtons) {
    button.addEventListener('click', () => setRole(button.dataset.role === 'investor' ? 'investor' : 'founder'));
  }

  sectorSelect.addEventListener('change', syncSectorOther);

  // After the first submit, re-check on blur (and on change, for radios and the select).
  // With a mouse, blur happens on press: showing or hiding an error line then would move
  // whatever is being clicked before the button is released, and the click would miss.
  // So while a pointer is pressed, the re-check waits until it is released.
  // A native <select> popup can swallow the release, so a click, a key press or a change
  // made in a <select> also counts as released: the flag can never stay stuck. (A text
  // field's own change event fires on that same press, so it must not count.)
  let pointerDown = false;
  let recheckWaiting = false;

  const recheck = () => {
    if (!submittedOnce || sending) return;
    if (pointerDown) {
      recheckWaiting = true;
      return;
    }
    showFieldErrors(findErrors());
  };

  const pointerReleased = () => {
    pointerDown = false;
    if (recheckWaiting) {
      recheckWaiting = false;
      setTimeout(recheck, 0); // After the click that follows this release.
    }
  };

  document.addEventListener('pointerdown', () => (pointerDown = true), true);
  for (const type of ['pointerup', 'pointercancel', 'click', 'keydown']) {
    document.addEventListener(type, pointerReleased, true);
  }
  document.addEventListener(
    'change',
    (event) => {
      if (event.target instanceof HTMLSelectElement) pointerReleased();
    },
    true,
  );
  window.addEventListener('blur', pointerReleased);
  form.addEventListener('focusout', recheck);
  form.addEventListener('change', recheck);
  form.addEventListener('animationend', (event) => {
    if (event.animationName === 'shake' && event.target instanceof HTMLElement) {
      event.target.classList.remove('is-shaking');
    }
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (sending) return;
    submittedOnce = true;
    sendError.replaceChildren();

    const payload = buildPayload();
    const invalid = findErrors(payload);
    showFieldErrors(invalid);
    if (invalid.length > 0) {
      shake(invalid);
      focusField(invalid[0]);
      return;
    }

    // Bots: show the normal success screen, send nothing.
    if (payload.company_website.trim() !== '' || payload.elapsed_ms < MIN_FILL_MS) {
      showSuccess();
      return;
    }

    setSending(true);
    const saved = await send(payload);
    setSending(false);
    if (saved) {
      showSuccess();
    } else {
      showSendError();
      if (document.activeElement === document.body || document.activeElement === null) submit.focus();
    }
  });

  // Hero buttons: pick the role, bring the form into view, focus the first field.
  for (const link of document.querySelectorAll<HTMLAnchorElement>('[data-pick-role]')) {
    link.addEventListener('click', (event) => {
      event.preventDefault();
      const section = document.getElementById('join');
      const behavior: ScrollBehavior = reduceMotion.matches ? 'auto' : 'smooth';
      if (!success.hidden) {
        section?.scrollIntoView({ behavior, block: 'start' });
        successTitle.focus({ preventScroll: true });
        return;
      }
      setRole(link.dataset.pickRole === 'investor' ? 'investor' : 'founder');
      section?.scrollIntoView({ behavior, block: 'start' });
      fields.full_name.controls[0]?.focus({ preventScroll: true });
    });
  }

  setRole(role);
}

function sessionStorageOrNull(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}
