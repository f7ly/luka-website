/**
 * Building blocks every page uses. Each returns an `html` template, so text is
 * always escaped. Pages compose these instead of writing markup by hand.
 */
import { $, html, raw, render } from './dom.js';
import { date, num } from './format.js';
import { t } from './i18n.js';

/* ---------- Layout ---------- */

export const pageHeading = (title, { actions = '' } = {}) => html`
  <header class="page-heading">
    <h2>${title}</h2>
    ${actions ? html`<div class="heading-actions">${actions}</div>` : ''}
  </header>`;

export const panel = (title, body, { note = '', aside = '', className = '' } = {}) => html`
  <section class="panel ${className}">
    ${title ? html`
      <div class="panel-head">
        <div><h3>${title}</h3>${note ? html`<small>${note}</small>` : ''}</div>
        ${aside}
      </div>` : ''}
    ${body}
  </section>`;

export const kpi = (label, value, note = '') => html`
  <article class="kpi"><small>${label}</small><div><strong>${value}</strong>${note ? html`<span>${note}</span>` : ''}</div></article>`;

export const kpis = (items) => html`<div class="grid kpis">${items}</div>`;

export const empty = (title, hint = '') => html`
  <div class="empty-state"><b>${title}</b>${hint ? html`<span>${hint}</span>` : ''}</div>`;

export const notice = (text, { error = false } = {}) =>
  html`<div class="${error ? 'error-banner' : 'notice-banner'}">${text}</div>`;

export const table = (headers, rows) => html`
  <div class="table-wrap">
    <table>
      <thead><tr>${headers.map((h) => html`<th>${h}</th>`)}</tr></thead>
      <tbody>${rows}</tbody>
    </table>
  </div>`;

export const thumb = (src, fallback = 'L') =>
  src ? html`<img class="art-thumb" src="${src}" alt="" loading="lazy">` : html`<div class="art-thumb" aria-hidden="true">${fallback}</div>`;

/* ---------- Buttons ---------- */

/**
 * button('Edit', { action: 'edit', id: 3, kind: 'small' })
 * Clicking it calls the current page's `actions.edit(id, button)`.
 */
export function button(label, { action = '', id = '', kind = '', type = 'button', go = '', form = '' } = {}) {
  return html`<button class="btn ${kind}" type="${type}"
    ${action ? html`data-action="${action}"` : ''}
    ${id !== '' ? html`data-id="${id}"` : ''}
    ${go ? html`data-go="${go}"` : ''}
    ${form ? html`form="${form}"` : ''}>${label}</button>`;
}

/* ---------- Status badges ---------- */

const STATUS = {
  published: ['Published', 'good'], active: ['Active', 'good'], completed: ['Completed', 'good'],
  connected: ['Connected', 'good'], ready: ['Working', 'good'], open: ['Open', 'good'],
  created: ['Created', 'good'], uploaded: ['Uploaded', 'good'], imported: ['Imported', 'good'],
  draft: ['Draft', 'warn'], planned: ['Planned', 'warn'], in_progress: ['In progress', 'warn'],
  paused: ['Paused', 'warn'], invited: ['Invitation sent', 'warn'],
  waiting: ['Waiting for reply', 'bad'], suspended: ['Suspended', 'bad'], failed: ['Failed', 'bad'],
  error: ['Not working', 'bad'], deleted: ['Deleted', 'bad'],
  private: ['Private', ''], closed: ['Closed', ''], disconnected: ['Not connected', ''], updated: ['Updated', ''],
  owner: ['Owner', 'good'], admin: ['Admin', ''], editor: ['Editor', ''], analyst: ['Analyst', ''], support: ['Support', ''],
};

export const statusLabel = (status) => (STATUS[status] ? t(STATUS[status][0]) : String(status || '').replaceAll('_', ' '));

export const badge = (status) => html`<span class="badge ${STATUS[status]?.[1] || ''}">${statusLabel(status)}</span>`;

/* ---------- Form fields ---------- */

const fieldId = (name) => `f_${name}`;
const hintLine = (hint) => (hint ? html`<span class="hint">${hint}</span>` : '');

export const input = (label, name, value = '', { type = 'text', wide = false, placeholder = '', hint = '', required = false } = {}) => html`
  <div class="field ${wide ? 'wide' : ''}">
    <label for="${fieldId(name)}">${label}</label>
    <input id="${fieldId(name)}" name="${name}" type="${type}" value="${value ?? ''}" placeholder="${placeholder}"
      ${type === 'url' || type === 'email' ? raw('dir="ltr"') : ''} ${required ? raw('required') : ''}>
    ${hintLine(hint)}
  </div>`;

export const textarea = (label, name, value = '', { wide = true, placeholder = '', hint = '', rows = 4 } = {}) => html`
  <div class="field ${wide ? 'wide' : ''}">
    <label for="${fieldId(name)}">${label}</label>
    <textarea id="${fieldId(name)}" name="${name}" rows="${rows}" placeholder="${placeholder}">${value ?? ''}</textarea>
    ${hintLine(hint)}
  </div>`;

/** options: [[value, label], …] */
export const select = (label, name, value, options, { wide = false, hint = '' } = {}) => html`
  <div class="field ${wide ? 'wide' : ''}">
    <label for="${fieldId(name)}">${label}</label>
    <select id="${fieldId(name)}" name="${name}">
      ${options.map(([optionValue, optionLabel]) =>
        html`<option value="${optionValue}" ${String(optionValue) === String(value) ? raw('selected') : ''}>${optionLabel}</option>`)}
    </select>
    ${hintLine(hint)}
  </div>`;

/** A row of choices where exactly one is picked. options: [[value, label], …] */
export const segmented = (label, name, value, options, { wide = true } = {}) => html`
  <div class="field ${wide ? 'wide' : ''}">
    <span class="field-label" id="${fieldId(name)}_label">${label}</span>
    <div class="segmented" role="radiogroup" aria-labelledby="${fieldId(name)}_label">
      ${options.map(([optionValue, optionLabel]) => html`
        <label><input type="radio" name="${name}" value="${optionValue}" ${String(optionValue) === String(value) ? raw('checked') : ''}><span>${optionLabel}</span></label>`)}
    </div>
  </div>`;

/** File inputs are turned into drag-and-drop zones automatically (see dropzone.js). */
export const fileInput = (label, name, accept, { hint = '', wide = true, required = false, compact = false, multiple = false } = {}) => html`
  <div class="field ${wide ? 'wide' : ''} ${compact ? 'compact' : ''}">
    <label>${label}</label>
    <input type="file" name="${name}" accept="${accept}" ${required ? raw('required') : ''} ${multiple ? raw('multiple') : ''}>
    ${hintLine(hint)}
  </div>`;

export const toggle = (name, title, description, checked) => html`
  <label class="switch-row">
    <span class="grow"><b>${title}</b>${description ? html`<small>${description}</small>` : ''}</span>
    <span class="switch"><input type="checkbox" name="${name}" value="true" ${checked ? raw('checked') : ''}><span></span></span>
  </label>`;

/** Closes the open dialog (handled by app.js through data-close-modal). */
export const cancelButton = () => html`<button class="btn" type="button" data-close-modal>${t('Cancel')}</button>`;

export const formActions = (...buttons) => html`<div class="form-actions">${buttons}</div>`;

export const statusLine = () => html`<p class="form-status" data-status role="status" aria-live="polite"></p>`;

/* ---------- Dialogs ---------- */

/** Opens a dialog; returns its root element. Escape, × and the backdrop close it. */
export function openModal(title, body) {
  const root = render('#modalRoot', html`
    <div class="modal-backdrop" data-close-modal>
      <section class="modal" role="dialog" aria-modal="true" aria-label="${title}">
        <div class="modal-head">
          <h3>${title}</h3>
          <button class="modal-close" type="button" data-close-modal aria-label="${t('Close')}">×</button>
        </div>
        ${body}
      </section>
    </div>`);
  root.querySelector('input:not([type=hidden]):not([disabled]), select, textarea')?.focus();
  return root.querySelector('.modal');
}

export const closeModal = () => render('#modalRoot', '');

/**
 * Asks a yes/no question in a dialog that matches the studio (the browser's own
 * confirm box looks foreign and cannot be styled). Resolves true or false.
 */
export function confirmAction(message, { danger = false, label = '' } = {}) {
  return new Promise((resolve) => {
    const layer = document.createElement('div');
    layer.className = 'modal-backdrop confirm-layer';
    layer.innerHTML = '<section class="modal confirm-box" role="alertdialog" aria-modal="true"><p class="confirm-text"></p><div class="form-actions"></div></section>';
    layer.querySelector('.confirm-text').textContent = message;
    const actions = layer.querySelector('.form-actions');
    const cancel = Object.assign(document.createElement('button'), { type: 'button', className: 'btn', textContent: t('Cancel') });
    const ok = Object.assign(document.createElement('button'), { type: 'button', className: `btn ${danger ? 'danger' : 'primary'}`, textContent: label || t('Confirm') });
    actions.append(cancel, ok);

    const finish = (answer) => {
      document.removeEventListener('keydown', onKey, true);
      layer.remove();
      resolve(answer);
    };
    const onKey = (event) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      finish(false);
    };
    document.addEventListener('keydown', onKey, true);
    cancel.addEventListener('click', () => finish(false));
    ok.addEventListener('click', () => finish(true));
    layer.addEventListener('click', (event) => { if (event.target === layer) finish(false); });
    document.body.append(layer);
    (danger ? cancel : ok).focus();
  });
}

/* ---------- Toast ---------- */

let toastTimer = 0;
export function toast(message, { error = false } = {}) {
  const node = $('#toast');
  node.textContent = message;
  node.classList.toggle('error', error);
  node.hidden = true;
  void node.offsetWidth; // restart the entrance animation
  node.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { node.hidden = true; }, 4200);
}

/* ---------- Charts ---------- */

/** A line over its days; a day says its number under the pointer or the finger. */
export function lineChart(rows, { valueKey = 'visits', labelKey = 'visit_date', limit = 30 } = {}) {
  if (!rows.length) return empty(t('No visits yet'));
  const shown = rows.slice(-limit).map((row) => ({ day: String(row[labelKey] || '').slice(0, 10), value: Number(row[valueKey] || 0) }));
  const max = Math.max(1, ...shown.map((x) => x.value)) * 1.08;
  const at = shown.map((x, i) => [((i + 0.5) / shown.length) * 100, 100 - (x.value / max) * 100]);
  const line = at.map(([x, y], i) => {
    if (!i) return `M${x.toFixed(2)},${y.toFixed(2)}`;
    const [px, py] = at[i - 1]; const mid = ((px + x) / 2).toFixed(2);
    return `C${mid},${py.toFixed(2)} ${mid},${y.toFixed(2)} ${x.toFixed(2)},${y.toFixed(2)}`;
  }).join(' ');
  const [first, last] = [at[0][0].toFixed(2), at.at(-1)[0].toFixed(2)];
  return html`
    <div class="chart" role="img" aria-label="${t('Visits per day')}">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id="chartFade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".2"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
        <path d="${line} L${last},100 L${first},100Z" fill="url(#chartFade)"/>
        <path d="${line}" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
      </svg>
      <div class="chart-days">${shown.map((x) => html`<i><span dir="auto">${date(x.day)}: ${num(x.value)}</span></i>`)}</div>
    </div>
    <div class="chart-foot"><span dir="auto">${date(shown[0].day)}</span><span dir="auto">${date(shown.at(-1).day)}</span></div>`;
}
