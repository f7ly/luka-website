/**
 * DOM helpers and safe HTML templates.
 *
 * Every page renders through the `html` tagged template. Interpolated values are
 * escaped automatically, so data from the database or a visitor can never turn
 * into markup. Nested templates (and arrays of them) are inserted as-is, and
 * `raw()` marks a trusted string (for example an inline SVG icon).
 */

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ESCAPES[c]);

/** A string that is already safe to insert as HTML. */
class SafeHTML {
  constructor(value) { this.value = value; }
  toString() { return this.value; }
}

export const raw = (value) => new SafeHTML(String(value ?? ''));

function toHTML(value) {
  if (value === null || value === undefined || value === false) return '';
  if (value instanceof SafeHTML) return value.value;
  if (Array.isArray(value)) return value.map(toHTML).join('');
  return escape(value);
}

/** Tagged template: html`<b>${name}</b>` escapes `name`. */
export function html(strings, ...values) {
  let out = strings[0];
  values.forEach((value, i) => { out += toHTML(value) + strings[i + 1]; });
  return new SafeHTML(out);
}

/** Replace an element's content with a template. */
export function render(target, template) {
  const element = typeof target === 'string' ? $(target) : target;
  if (element) {
    element.innerHTML = toHTML(template);
    // Pages check their own fields; the browser's built-in check blocks saving with an unclear bubble.
    element.querySelectorAll('form').forEach((form) => { form.noValidate = true; });
  }
  return element;
}

/** Read a form into a plain object (files excluded unless asked for). */
export function formValues(form, { keepFiles = false } = {}) {
  const values = {};
  for (const [key, value] of new FormData(form)) {
    if (!keepFiles && value instanceof File) continue;
    values[key] = value;
  }
  return values;
}

/** First chosen file of a file input inside `form`, or null. */
export const fileOf = (form, name) => form.elements.namedItem(name)?.files?.[0] || null;
