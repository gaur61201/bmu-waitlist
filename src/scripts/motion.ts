// Motion on the home page: scroll reveals, the sticky header bar, the ticker's pause button and
// off-screen pause, and the faint card spotlight. Everything else (hero, glint, shine, success) is
// CSS only.
//
// Content is never left hidden: global.css hides [data-reveal] only when scripting is on and motion
// is allowed, and shows everything by 2.5 s unless this script has marked the page ready.

const root = document.documentElement;
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

revealOnScroll();
stickyBar();
tickerPause();
cardSpotlight();

/** Adds .is-in once, the first time each [data-reveal] element scrolls into view. */
function revealOnScroll() {
  const items = [...document.querySelectorAll<HTMLElement>('[data-reveal]')];
  // If the CSS fallback has already started showing everything (very slow load), keep it shown.
  const probe = document.querySelector<HTMLElement>('[data-reveal="up"], [data-reveal="scale"]');
  if (probe && getComputedStyle(probe).opacity !== '0') {
    for (const item of items) item.classList.add('is-in');
    root.classList.add('motion-ready');
    return;
  }
  root.classList.add('motion-ready');

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('is-in');
        observer.unobserve(entry.target); // plays once, never again on the way back up
      }
    },
    { threshold: 0.15, rootMargin: '0px 0px -8% 0px' },
  );
  for (const item of items) observer.observe(item);
}

/** The header bar slides in once the hero buttons are above the screen, and away when they're back. */
function stickyBar() {
  const bar = document.querySelector<HTMLElement>('[data-sticky-bar]');
  const heroButtons = document.querySelector('.hero__actions');
  if (!bar || !heroButtons) return;
  new IntersectionObserver(([entry]) => {
    if (!entry) return;
    const show = !entry.isIntersecting && entry.boundingClientRect.top < 0;
    bar.classList.toggle('is-shown', show);
    bar.inert = !show;
  }).observe(heroButtons);
}

/**
 * The ticker: its button (the whole strip) pauses and plays it, and it stops while off screen.
 * It also stops under a mouse pointer, in CSS.
 */
function tickerPause() {
  const ticker = document.querySelector<HTMLElement>('[data-ticker]');
  if (!ticker) return;
  const toggle = ticker.querySelector<HTMLButtonElement>('[data-ticker-toggle]');
  toggle?.addEventListener('click', () => {
    const paused = ticker.classList.toggle('is-paused');
    toggle.setAttribute('aria-label', (paused ? toggle.dataset.labelPlay : toggle.dataset.labelPause) ?? '');
  });
  new IntersectionObserver(([entry]) => {
    if (entry) ticker.classList.toggle('is-offscreen', !entry.isIntersecting);
  }).observe(ticker);
}

/** Desktop only: a faint gold light follows the pointer across the three cards. */
function cardSpotlight() {
  const list = document.querySelector<HTMLElement>('.points__list');
  if (!list || reduceMotion.matches || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  const cards = [...list.querySelectorAll<HTMLElement>('.point')];
  let frame = 0;
  let x = 0;
  let y = 0;
  list.addEventListener('pointermove', (event) => {
    x = event.clientX;
    y = event.clientY;
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      for (const card of cards) {
        const box = card.getBoundingClientRect();
        // CSS variables through the CSSOM: allowed by the Content-Security-Policy.
        card.style.setProperty('--spot-x', `${Math.round(x - box.left)}px`);
        card.style.setProperty('--spot-y', `${Math.round(y - box.top)}px`);
      }
    });
  });
}
