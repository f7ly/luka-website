/** Round edit and delete buttons at the end of a list row. */
import { html, raw } from '../../core/dom.js';

const ICONS = {
  words: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 11h16M4 16h9"/></svg>',
  edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17z"/><path d="m14 7 3 3"/></svg>',
  remove: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12M10 11v5M14 11v5"/></svg>',
};

ICONS['edit-listener'] = ICONS.edit;

/** With no drawing of its own, the button says its word. */
export const rowButton = (action, id, label, extra = '') => html`
  <button class="row-btn ${ICONS[action] ? '' : 'says'} ${extra}" type="button" data-action="${action}" data-id="${id}" aria-label="${label}" title="${label}">${ICONS[action] ? raw(ICONS[action]) : label}</button>`;
