/**
 * Every page in the studio, in menu order.
 *
 * A page is a module whose default export looks like:
 *   {
 *     id: 'work',                 // address: /admin#/work
 *     title: 'My work',           // English; Arabic comes from locales/ar.js
 *     group: 'music',             // menu section (separated by a line)
 *     access: 'workspace',        // role group from core/session.js
 *     icon: '<path …/>',          // inner SVG markup, 24×24 stroke icon
 *     load(view, params),         // render the page into `view`
 *     actions: { name(id, el) },  // buttons with data-action="name"
 *     forms: { formId(form) },    // <form id="formId"> submits
 *   }
 */
import home from './home.js';
import work from './work.js';
import credits from './credits.js';
import player from './player.js';
import files from './files.js';
import website from './website.js';
import profile from './profile.js';
import accounts from './accounts.js';
import app from './app.js';
import numbers from './numbers.js';
import promo from './promo.js';
import milestones from './milestones.js';
import youtube from './youtube.js';
import tickets from './tickets.js';
import team from './team.js';
import history from './history.js';
import server from './server.js';
import whatsapp from './whatsapp.js';
import verify from './verify.js';

export default [
  home,
  work, credits, player, files,
  website, profile, accounts, app,
  numbers, promo, milestones, youtube,
  tickets, verify, team, history, whatsapp, server,
];
