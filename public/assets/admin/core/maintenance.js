/**
 * Maintenance mode: stored as the `maintenance_mode` setting ('on' / 'off').
 * The public site reads it; a site that never saved it stays in maintenance.
 */
import { api } from './api.js';
import { $ } from './dom.js';
import { t } from './i18n.js';
import { can } from './session.js';
import { confirmAction, toast } from './ui.js';

let enabled = null;
const listeners = new Set();

export const isOn = () => enabled;
export const onMaintenanceChange = (listener) => listeners.add(listener);
export const fromSettings = (settings) => String(settings?.maintenance_mode || 'on') !== 'off';

function publish(value) {
  enabled = value;
  renderPill();
  listeners.forEach((listener) => listener(value));
}

export async function loadMaintenance() {
  try {
    const { settings } = await api('/api/admin/settings', { background: true });
    publish(fromSettings(settings));
  } catch {
    $('#siteState').hidden = true;
  }
}

/** Asks first; returns true when the setting changed. */
export async function setMaintenance(on) {
  if (!can('managers')) throw new Error(t('Only the owner or an admin can change maintenance mode.'));
  const question = on
    ? t('Turn maintenance on? Visitors will see the maintenance screen.')
    : t('Turn maintenance off? Everyone will see the full website.');
  if (!(await confirmAction(question))) return false;
  await api('/api/admin/settings', { method: 'PUT', body: { maintenance_mode: on ? 'on' : 'off' } });
  publish(on);
  toast(on ? t('Maintenance is on') : t('The website is live'));
  return true;
}

export function renderPill() {
  const pill = $('#siteState');
  if (!pill || enabled === null) return;
  pill.hidden = false;
  pill.classList.toggle('is-maintenance', enabled);
  $('#siteStateText').textContent = enabled ? t('Maintenance on') : t('Website is live');
}
