// Walkthrough video: two buttons instead of the browser's controls (play/pause and sound), a progress
// line, and muted autoplay while at least half of the video is on screen.
// No copy lives here: the button labels come from the page (strings file via Astro).

type PlayResult = 'played' | 'refused' | 'interrupted';

/** How close (above or below the screen) the video must be before it starts buffering. */
const PRELOAD_MARGIN_PX = 800;

const player = document.querySelector<HTMLElement>('[data-walkthrough]');
if (player) setUp(player);

function setUp(player: HTMLElement) {
  const $ = <T extends Element>(selector: string): T => {
    const el = player.querySelector<T>(selector);
    if (!el) throw new Error(`walkthrough: missing ${selector}`);
    return el;
  };

  const video = $<HTMLVideoElement>('video');
  const controls = $<HTMLElement>('[data-video-controls]');
  const playButton = $<HTMLButtonElement>('[data-video-play]');
  const soundButton = $<HTMLButtonElement>('[data-video-sound]');
  const progress = $<HTMLElement>('[data-video-progress]');
  const labels = {
    play: player.dataset.labelPlay ?? '',
    pause: player.dataset.labelPause ?? '',
    replay: player.dataset.labelReplay ?? '',
    tapForSound: player.dataset.labelTapForSound ?? '',
    mute: player.dataset.labelMute ?? '',
  };

  /** The visitor paused it themselves: never start it again for them. */
  let pausedByVisitor = false;
  /** The visitor turned the sound on: keep it on for the rest of the visit. */
  let wantsSound = false;
  /** The browser refused to start it on its own (e.g. iPhone Low Power Mode): stop trying. */
  let autoplayRefused = false;

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const saveData = () =>
    (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
  const mayAutoplay = () => !reducedMotion.matches && !saveData() && !autoplayRefused;

  // Swap the browser's controls for ours. (Without JavaScript the browser's controls stay.)
  video.controls = false;
  video.muted = true;
  controls.hidden = false;

  function render() {
    const state = video.ended ? 'ended' : video.paused ? 'paused' : 'playing';
    player.dataset.state = state;
    player.dataset.muted = String(video.muted);
    playButton.setAttribute(
      'aria-label',
      state === 'ended' ? labels.replay : state === 'paused' ? labels.play : labels.pause,
    );
    soundButton.setAttribute('aria-label', video.muted ? labels.tapForSound : labels.mute);
  }

  function renderProgress() {
    const share = video.duration > 0 ? Math.min(1, video.currentTime / video.duration) : 0;
    progress.style.inlineSize = `${(share * 100).toFixed(2)}%`;
  }

  /** Never throws: a refused play() just leaves the play button showing. */
  async function play(): Promise<PlayResult> {
    try {
      await video.play();
      return 'played';
    } catch (error) {
      // AbortError: paused again before it started (scrolled straight past). Anything else: refused.
      return error instanceof DOMException && error.name === 'AbortError' ? 'interrupted' : 'refused';
    }
  }

  async function autoplay() {
    video.muted = !wantsSound;
    let result = await play();
    if (result === 'refused' && !video.muted) {
      // Sound not allowed without a tap: play muted instead ("Tap for sound" shows again).
      video.muted = true;
      result = await play();
    }
    if (result === 'refused') autoplayRefused = true;
    render();
  }

  /** Play button and a tap on the video: play, pause, or replay after the end. */
  function toggleByVisitor() {
    if (video.paused) {
      pausedByVisitor = false;
      if (video.ended) video.currentTime = 0;
      void play().then(render);
    } else {
      pausedByVisitor = true;
      video.pause();
    }
  }

  playButton.addEventListener('click', toggleByVisitor);
  video.addEventListener('click', toggleByVisitor);
  video.addEventListener('contextmenu', (event) => event.preventDefault());

  soundButton.addEventListener('click', () => {
    video.muted = !video.muted;
    wantsSound = !video.muted;
  });

  video.addEventListener('play', () => {
    player.dataset.started = '';
    render();
  });
  for (const type of ['pause', 'ended', 'volumechange']) video.addEventListener(type, render);
  video.addEventListener('timeupdate', renderProgress);
  video.addEventListener('durationchange', renderProgress);

  // Play muted while at least half of it is on screen; pause once it is fully off screen.
  // Never starts again after the visitor paused it or after it ended.
  new IntersectionObserver(
    ([entry]) => {
      if (!entry) return;
      if (!entry.isIntersecting) {
        if (!video.paused) video.pause();
        return;
      }
      if (entry.intersectionRatio >= 0.5 && video.paused && !video.ended && !pausedByVisitor && mayAutoplay()) {
        void autoplay();
      }
    },
    { threshold: [0, 0.5] },
  ).observe(video);

  // Start buffering once the video is within about 800px of the screen, so a few seconds are ready
  // before autoplay starts. Only after the page itself has loaded, and only if it may autoplay
  // (with reduced motion or Save-Data nothing downloads until the visitor presses play).
  const preloadWhenNear = () => {
    const near = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting) || !mayAutoplay()) return;
        near.disconnect();
        video.preload = 'auto';
      },
      { rootMargin: `${PRELOAD_MARGIN_PX}px 0px` },
    );
    near.observe(video);
  };
  if (document.readyState === 'complete') preloadWhenNear();
  else window.addEventListener('load', preloadWhenNear, { once: true });

  render();
  renderProgress();
}
