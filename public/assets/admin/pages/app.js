/**
 * The iPhone app: a live preview inside a phone frame. It runs the app's web build
 * with the same songs and settings as the website.
 */
import { html, render } from '../core/dom.js';
import { t } from '../core/i18n.js';
import { button, pageHeading } from '../core/ui.js';

const SRC = '/app-preview/';

function load(view) {
  render(view, html`
    ${pageHeading(t('App'), {
      intro: t('How the iPhone app looks with your current songs. Tap around: everything works except the lock screen and alerts, which need the real app.'),
      actions: [button(t('Reload'), { action: 'reload-app' }), button(t('Open full screen'), { action: 'open-app' })],
    })}
    <div class="phone-stage">
      <div class="phone">
        <iframe id="appPreview" src="${SRC}" title="${t('App')}" loading="lazy"></iframe>
      </div>
    </div>`);
}

export default {
  id: 'app',
  title: 'App',
  group: 'site',
  access: 'workspace',
  icon: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
  load,
  actions: {
    'reload-app': () => { const frame = document.getElementById('appPreview'); if (frame) frame.src = SRC; },
    'open-app': () => window.open(SRC, '_blank', 'noopener'),
  },
};
