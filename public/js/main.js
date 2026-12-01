/** Starts every part of the site. */
import { Cursor } from './cursor.js';
import { HeaderNavigationMotion } from './header-nav.js';
import { MagneticButtons } from './magnetic.js';
import { MyTickets } from './my-tickets.js';
import { Navigation } from './navigation.js';
import { Player } from './player-bar.js';
import { Preferences } from './preferences.js';
import { Preloader } from './preloader.js';
import { PublicData } from './public-data.js';
import { ScrollReveal } from './reveal.js';
import { ScrollProgress } from './scroll-progress.js';
import { SmoothScroll } from './smooth-scroll.js';
import { TicketForm } from './ticket-form.js';
import { log, logError } from './utils.js';
import { YouTube } from './youtube.js';

function initApp() {
  log('init');

  // Start the loader first: a preference/storage error must never trap the page behind it.
  try { Preloader.init(); } catch (error) { logError('Preloader init failed:', error); }
  const startModule = (name, callback) => {
    try { callback(); }
    catch (error) { logError(name + ' initialization failed:', error); }
  };

  startModule('Header navigation motion', () => HeaderNavigationMotion.init());
  startModule('Preferences', () => Preferences.init());
  startModule('Cursor', () => Cursor.init());
  startModule('Scroll progress', () => ScrollProgress.init());
  startModule('Navigation', () => Navigation.init());
  startModule('Scroll reveal', () => ScrollReveal.init());
  startModule('Magnetic buttons', () => MagneticButtons.init());
  startModule('Ticket form', () => TicketForm.init());
  startModule('Smooth scrolling', () => SmoothScroll.init());
  startModule('My tickets', () => MyTickets.initButton());
  startModule('YouTube', () => YouTube.init());
  startModule('Player', () => Player.bindFeaturedButton());

  // Never let a failed API request or module prevent the rest of the page from working.
  PublicData.load().catch(error => logError('Public data request failed:', error));
  log('ready');
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}

window.addEventListener('error', (e) => logError('Uncaught error:', e.error || e.message));
window.addEventListener('unhandledrejection', (e) => logError('Unhandled rejection:', e.reason));
