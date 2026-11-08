/**
 * Browser-local saved ticket list and ticket shortcut.
 */
export function createMyTickets(dependencies) {
  const { $, SELECTORS } = dependencies;

  const MyTickets = {
    STORAGE_KEY: 'luka_my_tickets',
    getSaved() {
      try { return JSON.parse(localStorage.getItem(this.STORAGE_KEY) || '[]'); } 
      catch { return []; }
    },
    save(ticketId) {
      try {
        const tickets = this.getSaved();
        if (!tickets.some(id => String(id) === String(ticketId))) {
          tickets.unshift(String(ticketId));
          localStorage.setItem(this.STORAGE_KEY, JSON.stringify(tickets.slice(0, 10)));
        }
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
    showList(tickets) {
      const existing = document.getElementById('my-tickets-modal');
      if (existing) existing.remove();
      const modal = document.createElement('div');
      modal.id = 'my-tickets-modal';
      modal.style.cssText = `position: fixed; inset: 0; z-index: 9999; background: rgba(0,0,0,0.92); display: flex; align-items: center; justify-content: center; padding: 20px;`;
      
      const lang = document.documentElement.lang;
      const title = lang === 'en' ? 'My Tickets' : 'تذاكري';
      const ticketText = lang === 'en' ? 'Ticket' : 'تذكرة';
      const trackText = lang === 'en' ? 'Track' : 'تتبع';
      const deleteText = lang === 'en' ? 'Delete' : 'حذف';
      const closeText = lang === 'en' ? 'Close' : 'إغلاق';
      const emptyText = lang === 'en' ? 'No saved tickets.' : 'لا توجد تذاكر محفوظة.';

      modal.innerHTML = `
        <div style="background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:28px;max-width:420px;width:100%;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:20px;">
            <h3 style="margin:0;font-family:var(--font-main);font-size:18px;color:var(--text);">${title}</h3>
            <button id="closeTicketsModal" style="background:none;border:none;color:var(--text-muted);font-size:22px;cursor:pointer;">×</button>
          </div>
          <div style="display:flex;flex-direction:column;gap:8px;max-height:300px;overflow-y:auto;">
            ${tickets.length ? tickets.map(id => `
              <div style="display:flex;align-items:center;gap:8px;background:var(--surface-hover);border:1px solid var(--line);border-radius:8px;padding:8px;">
                <a href="/ticket.html?id=${id}" style="flex:1;padding:6px;color:var(--text);text-decoration:none;display:flex;justify-content:space-between;align-items:center;font-family:var(--font-mono);font-size:12px;">
                  <span>${ticketText} #${id}</span>
                  <span style="color:var(--text-muted);">${trackText} ↗</span>
                </a>
                <button data-remove-ticket="${id}" style="background:none;border:1px solid #ff5555;color:#ff5555;padding:6px 10px;border-radius:6px;cursor:pointer;font-size:11px;">${deleteText}</button>
              </div>
            `).join('') : `<p style="color:var(--text-muted);font-size:12px;text-align:center;">${emptyText}</p>`}
          </div>
          <button id="closeTicketsModal2" style="margin-top:16px;width:100%;padding:10px;background:transparent;border:1px solid var(--line);color:var(--text-muted);border-radius:8px;cursor:pointer;font-size:12px;">${closeText}</button>
        </div>
      `;
      modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });
      document.body.appendChild(modal);

      document.getElementById('closeTicketsModal').addEventListener('click', () => modal.remove());
      document.getElementById('closeTicketsModal2').addEventListener('click', () => modal.remove());

      modal.querySelectorAll('[data-remove-ticket]').forEach(btn => {
        btn.addEventListener('click', () => {
          const idToRemove = btn.dataset.removeTicket;
          const remaining = this.getSaved().filter(id => String(id) !== String(idToRemove));
          localStorage.setItem(this.STORAGE_KEY, JSON.stringify(remaining));
          modal.remove();
          if (remaining.length === 0) {
            $(SELECTORS.myTicketsBtn)?.classList.add('hidden');
          } else {
            this.showList(remaining);
          }
        });
      });
    }
  };

  // ==========================================================================
  // 11. AUDIO PLAYER MODULE — native audio + inline media playback
  // ==========================================================================

  return MyTickets;
}
