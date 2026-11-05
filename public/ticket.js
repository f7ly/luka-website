(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);

  const searchView = $('#searchView');
  const ticketView = $('#ticketView');
  const errorView = $('#errorView');
  const searchForm = $('#searchForm');
  const searchId = $('#searchId');
  const searchError = $('#searchError');

  // ==========================================
  // HTTP Helper
  // ==========================================
  const request = async (url, opts = {}) => {
    const res = await fetch(url, {
      credentials: 'same-origin',
      ...opts,
      headers: {
        ...(opts.body ? { 'content-type': 'application/json' } : {}),
        ...(opts.headers || {})
      }
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'تعذر تحميل التذكرة');
    return data;
  };

  const escapeHtml = (str) => String(str ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

  const formatDate = (iso) => {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleString('ar-SA', { dateStyle: 'medium', timeStyle: 'short' });
    } catch { return iso; }
  };

  const statusLabels = {
    open: 'مفتوحة',
    in_progress: 'قيد المعالجة',
    closed: 'مغلقة'
  };

  const subjectLabels = {
    collab: 'تعاون',
    inquiry: 'استفسار',
    issue: 'مشكلة تقنية'
  };

  // ==========================================
  // Show/Hide views
  // ==========================================
  function showSearch() {
    searchView.classList.remove('hidden');
    ticketView.classList.add('hidden');
    errorView.classList.add('hidden');
    searchError.textContent = '';
  }

  function showError(title, msg) {
    searchView.classList.add('hidden');
    ticketView.classList.add('hidden');
    errorView.classList.remove('hidden');
    $('#errorTitle').textContent = title;
    $('#errorMessage').textContent = msg;
  }

  // ==========================================
  // Load & render ticket
  // ==========================================
  async function loadTicket(id) {
    try {
      const data = await request(`/api/public/tickets/${encodeURIComponent(id)}`);
      renderTicket(data.ticket);
    } catch (err) {
      showError('التذكرة غير موجودة', err.message || 'تأكد من الرقم وحاول مرة أخرى.');
    }
  }

  function renderTicket(ticket) {
    searchView.classList.add('hidden');
    errorView.classList.add('hidden');
    ticketView.classList.remove('hidden');

    $('#ticketTitle').textContent = `#${ticket.id} — ${ticket.name}`;
    $('#ticketMeta').textContent = `${subjectLabels[ticket.subject] || ticket.subject} · ${formatDate(ticket.created_at)}`;

    const status = $('#ticketStatus');
    status.textContent = statusLabels[ticket.status] || ticket.status;
    status.className = `status-badge ${ticket.status}`;

    // Build conversation
    const conversation = $('#conversation');
    const messages = [];

    // Original user message
    messages.push(`
      <div class="message user">
        <div class="message-head">
          <span>أنت (${escapeHtml(ticket.name)})</span>
          <span>${formatDate(ticket.created_at)}</span>
        </div>
        <div class="message-body">${escapeHtml(ticket.message)}</div>
      </div>
    `);

    // Admin reply
    if (ticket.admin_reply) {
      messages.push(`
        <div class="message admin">
          <div class="message-head">
            <span>فريق LuKa</span>
            <span>${formatDate(ticket.updated_at || ticket.created_at)}</span>
          </div>
          <div class="message-body">${escapeHtml(ticket.admin_reply)}</div>
        </div>
      `);
    }

    // User follow-up replies
    if (ticket.user_replies) {
      try {
        const replies = JSON.parse(ticket.user_replies);
        if (Array.isArray(replies)) {
          replies.forEach(r => {
            messages.push(`
              <div class="message user">
                <div class="message-head">
                  <span>أنت (${escapeHtml(ticket.name)})</span>
                  <span>${formatDate(r.at)}</span>
                </div>
                <div class="message-body">${escapeHtml(r.message)}</div>
              </div>
            `);
          });
        }
      } catch {}
    }

    conversation.innerHTML = messages.join('');

    // Reply box (only if not closed)
    const replyBox = $('#replyBox');
    if (ticket.status === 'closed') {
      replyBox.classList.add('hidden');
    } else {
      replyBox.classList.remove('hidden');
      $('#replyMessage').value = '';
      $('#replyStatus').textContent = '';
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ==========================================
  // Submit reply
  // ==========================================
  $('#sendReply').addEventListener('click', async () => {
    const id = new URLSearchParams(location.search).get('id');
    const message = $('#replyMessage').value.trim();
    const status = $('#replyStatus');

    if (!id) return;
    if (message.length < 2) {
      status.textContent = 'اكتب رسالة أطول.';
      status.style.color = '#ff8585';
      return;
    }

    $('#sendReply').disabled = true;
    status.textContent = 'جارٍ الإرسال...';
    status.style.color = '#999';

    try {
      await request(`/api/public/tickets/${encodeURIComponent(id)}/reply`, {
        method: 'POST',
        body: JSON.stringify({ message })
      });
      // Reload ticket
      await loadTicket(id);
    } catch (err) {
      status.textContent = err.message || 'حدث خطأ.';
      status.style.color = '#ff8585';
    } finally {
      $('#sendReply').disabled = false;
    }
  });

  // ==========================================
  // Search form
  // ==========================================
  searchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const id = searchId.value.trim();
    if (!id) return;
    history.pushState(null, '', `?id=${encodeURIComponent(id)}`);
    searchError.textContent = '';
    loadTicket(id);
  });

  // ==========================================
  // Back buttons
  // ==========================================
  $('#backToSearch').addEventListener('click', () => {
    history.pushState(null, '', location.pathname);
    showSearch();
  });
  $('#backFromError').addEventListener('click', () => {
    history.pushState(null, '', location.pathname);
    showSearch();
  });

  // ==========================================
  // Boot: check URL for ?id=
  // ==========================================
  const urlId = new URLSearchParams(location.search).get('id');
  if (urlId) {
    loadTicket(urlId);
  } else {
    showSearch();
  }

})();
