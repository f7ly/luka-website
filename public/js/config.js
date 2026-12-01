/** Site settings, API paths and the maintenance switch. */
export const MAINTENANCE_MODE = true;

// Preview mode: LuKa Studio opens "/?preview=1" in a frame and passes unsaved
// edits through localStorage, so the owner sees changes before publishing.
export const PREVIEW_MODE = new URLSearchParams(window.location.search).get('preview') === '1';
export function previewDraft() {
  if (!PREVIEW_MODE) return null;
  try {
    const draft = JSON.parse(localStorage.getItem('luka_studio_preview') || 'null');
    if (!draft || typeof draft.settings !== 'object' || Date.now() - Number(draft.at || 0) > 60 * 60 * 1000) return null;
    return draft.settings;
  } catch { return null; }
}

// Resolves with the site settings once they arrive (or null on failure).
export let resolveSiteSettings;
export const siteSettingsReady = new Promise(resolve => { resolveSiteSettings = resolve; });
export async function maintenanceEnabled() {
  const settings = await Promise.race([siteSettingsReady, new Promise(resolve => setTimeout(() => resolve(null), 4000))]);
  const value = String(settings?.maintenance_mode || '');
  if (value === 'on') return true;
  if (value === 'off') return false;
  return MAINTENANCE_MODE;
}

export const CONFIG = {
  animations: {
    preloaderMinTime: 10000,
    preloaderFallback: 15000,
    cursorDotSpeed: 0.5,
    cursorFollowerSpeed: 0.15,
    revealThreshold: 0.15,
    magneticStrength: 0.3,
  },
  api: {
    publicData: '/api/public',
    youtube: '/api/youtube',
    spotify: '/api/spotify',
    appleMusic: '/api/apple-music',
    tickets: '/api/public/tickets',
    timeout: 12000,
  },
  features: {
    customCursor: true,
    magneticButtons: true,
    scrollProgress: true,
    revealAnimations: true,
    youtubeIntegration: true,
    ticketForm: true,
    themeToggle: true,
    langToggle: true,
  },
  debug: false,
};

export const SELECTORS = {
  preloader: '#preloader',
  cursor: '#cursor',
  cursorFollower: '#cursorFollower',
  menuBtn: '#menuBtn',
  nav: '#nav',
  header: '.header',
  revealElements: '.reveal',
  magneticButtons: '.magnetic, .btn-circle',
  playButtons: '.play-btn',
  ticketForm: '#ticketForm',
  formStatus: '#formStatus',
  submitBtn: '.btn-submit',
  ytVideoWrap: '.yt-video-wrap',
  ytGrid: '.yt-grid',
  ytPlaceholder: '.yt-video-placeholder',
  anchorLinks: 'a[href^="#"]',
  latestVideoTitle: '#latestVideoTitle',
  myTicketsBtn: '#myTicketsBtn',
  themeToggle: '#themeToggle',
  langToggle: '#langToggle',
  playerBar: '#audioPlayerBar',
  playPauseBtn: '#playPauseTrack',
  prevBtn: '#prevTrack',
  nextBtn: '#nextTrack',
  playerProgress: '#playerProgress',
  playerTimeCurrent: '#playerCurrentTime',
  playerTimeDuration: '#playerDuration',
  playerTitle: '#playerTrackTitle',
};
