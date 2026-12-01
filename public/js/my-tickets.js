/** The floating My tickets button. */
import { SELECTORS } from './config.js';
import { $ } from './utils.js';


export const MyTickets = {
  STORAGE_KEY: 'luka_my_tickets',
  // Saved tickets are {id, key} pairs; the key is what lets this device open them.
  getSaved() {
    try {
      const raw = JSON.parse(localStorage.getItem(this.STORAGE_KEY) || '[]');
      return Array.isArray(raw)
        ? raw.filter(item => item && /^\d+$/.test(String(item.id)) && /^[A-Za-z0-9_-]{32}$/.test(String(item.key)))
        : [];
    } catch { return []; }
  },
  save(ticketId, ticketKey) {
    try {
      const tickets = this.getSaved().filter(item => String(item.id) !== String(ticketId));
      tickets.unshift({ id: String(ticketId), key: String(ticketKey) });
      localStorage.setItem(this.STORAGE_KEY, JSON.stringify(tickets.slice(0, 10)));
    } catch {}
  },
  initButton() {
    const btn = $(SELECTORS.myTicketsBtn);
    if (!btn) return;
    const saved = this.getSaved();
    if (saved.length === 0) { btn.classList.add('hidden'); return; }
    btn.classList.remove('hidden');
    const newBtn = btn.cloneNode(true);
    btn.parentNode.replaceChild(newBtn, btn);
    newBtn.addEventListener('click', (e) => {
      e.preventDefault();
      window.location.href = '/ticket.html';
    });
  },
};
