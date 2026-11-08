/**
 * Public support ticket form workflow.
 * Uses injected site services and the local saved-ticket store.
 */
export function createTicketForm(dependencies) {
  const { CONFIG, SELECTORS, $, $$, fetchJSON, logError, MyTickets } = dependencies;

  const TicketForm = {
    form: null,
    status: null,
    submitBtn: null,
    isSubmitting: false,

    init() {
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

    clearStatus() {
      this.status.textContent = '';
      this.status.className = 'form-status';
    },

    validate(data) {
      const lang = document.documentElement.lang;
      if (!data.name || data.name.length < 2) {
        this.setStatus(lang === 'en' ? 'Please enter your full name.' : 'الرجاء إدخال اسمك الكامل.', 'error');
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
      this.setStatus(lang === 'en' ? 'Creating ticket...' : 'جاري إنشاء التذكرة...', 'info');

      try {
        const result = await fetchJSON(CONFIG.api.tickets, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        });
        const ticketId = result.ticketId || result.id;
        if (ticketId) {
          MyTickets.save(ticketId);
          this.setStatus(lang === 'en' ? 'Created! Redirecting...' : 'تم الإنشاء! جاري التوجيه...', 'success');
          this.form.reset();
          setTimeout(() => {
            window.location.href = `/ticket.html?id=${ticketId}`;
          }, 1500);
        }
      } catch (error) {
        logError('Ticket submission failed:', error);
        this.setStatus(error.message || (lang === 'en' ? 'Something went wrong.' : 'حدث خطأ ما.'), 'error');
      } finally {
        this.isSubmitting = false;
        if (this.submitBtn) {
          this.submitBtn.disabled = false;
          this.submitBtn.style.opacity = '1';
        }
      }
    },
  };

  // ==========================================================================

  return TicketForm;
}
