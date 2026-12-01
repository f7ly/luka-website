/** Sends the support ticket form. */
import { CONFIG, SELECTORS } from './config.js';
import { MyTickets } from './my-tickets.js';
import { $, $$, fetchJSON, logError } from './utils.js';


export const TicketForm = {
  form: null,
  status: null,
  submitBtn: null,
  isSubmitting: false,

  init() {
    this.watchLanguage();
    if (!CONFIG.features.ticketForm) return;
    this.form = $(SELECTORS.ticketForm);
    this.status = $(SELECTORS.formStatus);
    this.submitBtn = $(SELECTORS.submitBtn, this.form);
    if (!this.form || !this.status) return;
    this.form.addEventListener('submit', (e) => this.handleSubmit(e));
    this.bindFieldEvents();
  },

  bindFieldEvents() {
    $$('input, select, textarea', this.form).forEach((field) => {
      field.addEventListener('input', () => {
        if (this.status.classList.contains('error')) this.clearStatus();
      });
    });
  },

  setStatus(message, type = 'info') {
    this.status.textContent = message;
    this.status.className = `form-status ${type}`;
  },

  /** A status line left in the old language would look broken after a switch. */
  watchLanguage() {
    document.addEventListener('luka:language', () => { if (!this.isSubmitting) this.clearStatus(); });
  },

  clearStatus() {
    this.status.textContent = '';
    this.status.className = 'form-status';
  },

  validate(data) {
    const lang = document.documentElement.lang;
    if (!data.name || data.name.length < 2) {
      this.setStatus(lang === 'en' ? 'Please enter your name.' : 'اكتب اسمك.', 'error');
      return false;
    }
    if (!data.message) {
      this.setStatus(lang === 'en' ? 'Please enter a message.' : 'اكتب رسالتك أولاً.', 'error');
      return false;
    }      return true;
  },

  async handleSubmit(e) {
    e.preventDefault();
    if (this.isSubmitting) return;
    this.clearStatus();
    const data = {
      name: $('#name', this.form)?.value.trim() || '',
      message: $('#message', this.form)?.value.trim() || '',
    };
    if (!this.validate(data)) return;

    this.isSubmitting = true;
    if (this.submitBtn) {
      this.submitBtn.disabled = true;
      this.submitBtn.style.opacity = '0.6';
    }
    
    const lang = document.documentElement.lang;
    this.setStatus(lang === 'en' ? 'Sending…' : 'يرسل…', 'info');

    try {
      const result = await fetchJSON(CONFIG.api.tickets, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      const ticketId = result.ticketId || result.id;
      const ticketKey = result.ticketKey || '';
      if (ticketId && ticketKey) {
        MyTickets.save(ticketId, ticketKey);
        this.setStatus(lang === 'en' ? 'Sent. Opening your ticket…' : 'وصلت. نفتح تذكرتك…', 'success');
        this.form.reset();
        setTimeout(() => {
          window.location.href = `/ticket.html?id=${encodeURIComponent(ticketId)}&key=${encodeURIComponent(ticketKey)}`;
        }, 1200);
      } else {
        throw new Error(lang === 'en' ? 'The ticket was not created. Please try again.' : 'لم يتم إنشاء التذكرة. حاول مرة أخرى.');
      }
    } catch (error) {
      logError('Ticket submission failed:', error);
      this.setStatus(error.message || (lang === 'en' ? 'It didn’t send. Try again.' : 'ما وصلت. جرّب مرة ثانية.'), 'error');
    } finally {
      this.isSubmitting = false;
      if (this.submitBtn) {
        this.submitBtn.disabled = false;
        this.submitBtn.style.opacity = '1';
      }
    }
  },
};
