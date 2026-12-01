/**
 * LuKa Studio — entry point.
 *
 * Starts the session, the menu and the router, and routes every click and form
 * submit to the page that owns it:
 *   data-action="name"  → currentPage.actions[name](id, element)
 *   <form id="name">    → currentPage.forms[name](form)
 * A few actions belong to the shell itself (sign out, language, menu, search).
 *
 * UI patterns adapted from MIT-licensed satnaing/shadcn-admin and 6sfy/guns.lol.
 */
import { $, $$ } from './core/dom.js';
import { lang, onLangChange, setLang, t, translateStatic } from './core/i18n.js';
import { isOn as maintenanceIsOn, loadMaintenance, renderPill, setMaintenance } from './core/maintenance.js';
import { reduceMotion, replay, startMotion } from './core/motion.js';
import { positionPill, renderNav, setTopTitle } from './core/nav.js';
import { onWaitingChange, startWatching, stopWatching } from './core/notifications.js';
import { closePalette, handlePaletteClick, openPalette } from './core/palette.js';
import { closePreview, handlePreviewClick } from './core/preview.js';
import { watchFileInputs } from './core/dropzone.js';
import { currentPage, go, onPageChange, reload, setUnauthorizedHandler, show, startRouter } from './core/router.js';
import { can, isSignedIn, refreshSession, signIn, signOut } from './core/session.js';
import { closeModal, confirmAction, toast } from './core/ui.js';

/* ---------- Shell actions (available on every page) ---------- */

const shellActions = {
  reload: () => reload(),
  refresh: async (id, el) => {
    if ($('#modalRoot').children.length && !(await confirmAction(t('Refresh the dashboard? Anything you have not saved will be lost.'), { label: t('Refresh') }))) return;
    el.classList.add('is-spinning');
    toast(t('Refreshing…'));
    setTimeout(() => location.reload(), 350);
  },
  logout: () => leaveStudio(),
  menu: () => $('#sidebar').classList.toggle('open'),
  'toggle-lang': () => setLang(lang() === 'ar' ? 'en' : 'ar'),
  command: () => openPalette(),
  'site-state': async () => {
    if (!can('managers')) return go('website');
    const changed = await setMaintenance(!maintenanceIsOn());
    if (changed && currentPage()?.id === 'website') reload();
  },
  'toggle-password': (id, el) => {
    const field = $('#loginPassword');
    const reveal = field.type === 'password';
    field.type = reveal ? 'text' : 'password';
    el.dataset.i18n = reveal ? 'Hide' : 'Show';
    el.textContent = t(el.dataset.i18n);
    field.focus();
  },
};

/* ---------- Language ---------- */

function applyShellLanguage() {
  translateStatic();
  const narrow = window.matchMedia('(max-width:480px)').matches;
  $$('.lang-label').forEach((el) => {
    el.textContent = lang() === 'ar' ? (narrow ? 'EN' : 'English') : (narrow ? 'عربي' : 'العربية');
  });
  document.documentElement.classList.remove('i18n-pending');
}

onLangChange(() => {
  applyShellLanguage();
  if (!isSignedIn()) return;
  renderNav();
  renderPill();
  show();
});

/* ---------- Signing in and out ---------- */

async function enterStudio({ animate = false } = {}) {
  if (animate && !reduceMotion) {
    $('#loginScreen').classList.add('is-leaving');
    await new Promise((resolve) => setTimeout(resolve, 420));
  }
  document.activeElement?.blur();
  $('#loginScreen').hidden = true;
  $('#loginScreen').classList.remove('is-leaving');
  const shell = $('#appShell');
  shell.hidden = false;
  shell.classList.add('is-arriving');
  setTimeout(() => shell.classList.remove('is-arriving'), 900);
  window.scrollTo(0, 0);

  renderNav();
  startWatching();
  loadMaintenance();
  await startRouter();
}

/** Pause before a sign-in goes through, so a saved password filling in does not rush you past the page. */
const LOGIN_WAIT_MS = 4000;
let loginReadyAt = 0;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function showSignIn(message = '') {
  if ($('#loginScreen').hidden) loginReadyAt = Date.now() + LOGIN_WAIT_MS;
  $('#appShell').hidden = true;
  $('#loginScreen').hidden = false;
  $('#loginPassword').value = '';
  const error = $('#loginError');
  error.textContent = message;
  error.hidden = !message;
}

async function leaveStudio() {
  stopWatching();
  await signOut();
  showSignIn();
}

async function submitSignIn(form) {
  const identity = $('#loginUsername').value.trim();
  const password = $('#loginPassword').value;
  if (!identity || !password) {
    replay(form, 'shake');
    (identity ? $('#loginPassword') : $('#loginUsername')).focus();
    return;
  }
  const submit = form.querySelector('[type=submit]');
  submit.classList.add('is-busy');
  $('#loginError').hidden = true;
  const label = submit.querySelector('span');
  const original = label?.textContent;
  try {
    const wait = loginReadyAt - Date.now();
    if (wait > 0) {
      if (label) label.textContent = t('Getting ready…');
      form.classList.add('is-waiting');
      await sleep(wait);
    }
    const session = await signIn(identity, password);
    if (!session.authenticated) throw new Error(t('Signed in, but the session could not be confirmed. Try again.'));
    $('#loginPassword').value = '';
    await enterStudio({ animate: true });
  } catch (error) {
    const reason = error.status === 401 || error.status === 403 ? t('Wrong name or password.')
      : error.status === 429 ? t('Too many tries. Wait a few minutes, then try again.')
      : t('Could not sign in. Check your connection and try again.');
    showSignIn(reason);
    replay(form, 'shake');
    $('#loginPassword').focus();
  } finally {
    form.classList.remove('is-waiting');
    if (label && original) label.textContent = original;
    submit.classList.remove('is-busy');
  }
}

/* ---------- Event routing ---------- */

async function guarded(task) {
  try {
    await task();
  } catch (error) {
    if (error.name !== 'AbortError') toast(error.message, { error: true });
  }
}

document.addEventListener('click', (event) => {
  const { target } = event;
  if (handlePreviewClick(event) || handlePaletteClick(event)) return;

  // A tap outside the open phone menu closes it.
  const sidebar = $('#sidebar');
  if (sidebar.classList.contains('open') && !target.closest('#sidebar, [data-action="menu"]')) {
    sidebar.classList.remove('open');
    return;
  }
  if (target.closest('.nav-item')) sidebar.classList.remove('open');

  const closer = target.closest('[data-close-modal]');
  if (closer && (closer === target || closer.tagName === 'BUTTON')) { closeModal(); return; }

  const goTo = target.closest('[data-go]');
  if (goTo) { event.preventDefault(); go(goTo.dataset.go); return; }

  const actionEl = target.closest('[data-action]');
  if (!actionEl) return;
  const name = actionEl.dataset.action;
  const handler = currentPage()?.actions?.[name] || shellActions[name];
  if (handler) guarded(() => handler(actionEl.dataset.id, actionEl));
});

document.addEventListener('submit', (event) => {
  const form = event.target;
  event.preventDefault();
  if (form.id === 'loginForm') { submitSignIn(form); return; }
  const handler = currentPage()?.forms?.[form.id];
  if (!handler) return;
  const submit = form.querySelector('[type=submit]') || $(`[form="${form.id}"][type=submit]`);
  if (submit) submit.disabled = true;
  guarded(() => handler(form)).finally(() => { if (submit?.isConnected) submit.disabled = false; });
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    closeModal();
    closePreview();
    closePalette();
    $('#sidebar').classList.remove('open');
  }
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k' && isSignedIn()) {
    event.preventDefault();
    openPalette();
  }
});

document.addEventListener('keyup', (event) => {
  if (event.target.id === 'loginPassword' && event.getModifierState) {
    $('#capsNote').hidden = !event.getModifierState('CapsLock');
  }
});

/* ---------- Start ---------- */

onPageChange((page) => { renderNav(); setTopTitle(page); });
onWaitingChange(() => renderNav());
setUnauthorizedHandler(() => showSignIn());
window.addEventListener('resize', positionPill);

applyShellLanguage();
watchFileInputs();
startMotion();

refreshSession()
  .then((session) => {
    if (!session.authenticated) return showSignIn();
    if (new URLSearchParams(location.search).get('youtube') === 'connected') toast(t('YouTube channel connected'));
    return enterStudio();
  })
  .catch((error) => showSignIn(error.message || t('The workspace could not start. Refresh the page.')));
