/**
 * Counts tickets waiting for a reply every second (while the tab is visible),
 * shows the number in the menu and the browser tab, and announces new ones.
 */
import { api } from './api.js';
import { t } from './i18n.js';
import { can } from './session.js';
import { isWaiting } from './tickets.js';
import { toast } from './ui.js';

const INTERVAL_MS = 1_000;
let busy = false;
let timer = 0;
let waiting = 0;
let primed = false;
const listeners = new Set();

export const waitingCount = () => waiting;
export const onWaitingChange = (listener) => listeners.add(listener);

function publish(count) {
  const grew = primed && count > waiting;
  waiting = count;
  primed = true;
  document.title = `${count ? `(${count}) ` : ''}LuKa Studio`;
  listeners.forEach((listener) => listener(count));
  if (grew) toast(t('New message waiting for a reply'));
}

/** Pages that already loaded the tickets can report the count directly. */
export const reportTickets = (tickets) => publish(tickets.filter(isWaiting).length);

async function poll() {
  if (document.hidden || busy) return;
  busy = true;
  try {
    const { tickets = [] } = await api('/api/admin/tickets', { background: true });
    reportTickets(tickets);
  } catch { /* offline for a moment: try again next second */ } finally { busy = false; }
}

export function startWatching() {
  stopWatching();
  if (!can('tickets')) return;
  poll();
  timer = setInterval(poll, INTERVAL_MS);
}

export function stopWatching() {
  clearInterval(timer);
  primed = false;
  waiting = 0;
}
