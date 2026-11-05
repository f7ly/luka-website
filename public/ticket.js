(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);

  const ticketView = $('#ticketView');
  const errorView = $('#errorView');
  const toast = $('#notificationToast');

  // ==========================================
  // HTTP Helper
  // ==========================================
  const request = async (url, opts = {}) => {
    const res = await fetch(url, {
      credentials: 'same-origin',
      ...opts,
      headers: {
        ...(opts.body instanceof FormData ? {} : { 'content-type': 'application/json' }),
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
    collab: 'طلب تنزيل صورة سياره خاصة',
    inquiry: 'استفسار',
    issue: 'مشكلة تقنية'
  };

  // ==========================================
  // Show/Hide views
  // ==========================================
  function showError(title, msg) {
    ticketView.classList.add('hidden');
    errorView.classList.remove('hidden');
    $('#errorTitle').textContent = title;
    $('#errorMessage').textContent = msg;
  }

  function showToast(message) {
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('show');
    setTimeout(() => {
      toast.classList.remove('show');
    }, 4000);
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
    errorView.classList.add('hidden');
    ticketView.classList.remove('hidden');

    $('#ticketTitle').textContent = `#${ticket.id} — ${ticket.name}`;
    $('#ticketMeta').textContent = `${subjectLabels[ticket.subject] || ticket.subject} · ${formatDate(ticket.created_at)}`;

    const status = $('#ticketStatus');
    status.textContent = statusLabels[ticket.status] || ticket.status;
    status.className = `status-badge ${ticket.status}`;

    const conversation = $('#conversation');
    const messages = [];

    // 1. Original user message
    let originalMsgHtml = `
      <div class="message user">
        <div class="message-head">
          <span>أنت (${escapeHtml(ticket.name)})</span>
          <span>${formatDate(ticket.created_at)}</span>
        </div>
        <div class="message-body">${escapeHtml(ticket.message)}</div>
    `;
    if (ticket.image_url) {
      originalMsgHtml += `<img src="${escapeHtml(ticket.image_url)}" alt="مرفق" class="ticket-image">`;
    }
    originalMsgHtml += `</div>`;
    messages.push(originalMsgHtml);

    // 2. Admin reply (with image if any)
    if (ticket.admin_reply) {
      let adminMsgHtml = `
        <div class="message admin">
          <div class="message-head">
            <span>فريق LuKa</span>
            <span>${formatDate(ticket.updated_at || ticket.created_at)}</span>
          </div>
          <div class="message-body">${escapeHtml(ticket.admin_reply)}</div>
      `;
      if (ticket.admin_image_url) {
        adminMsgHtml += `<img src="${escapeHtml(ticket.admin_image_url)}" alt="مرفق الإدارة" class="ticket-image">`;
      }
      adminMsgHtml += `</div>`;
      messages.push(adminMsgHtml);
    }

    // 3. User follow-up replies
    if (ticket.user_replies) {
      try {
        const replies = JSON.parse(ticket.user_replies);
        if (Array.isArray(replies)) {
          replies.forEach(r => {
            let replyHtml = `
              <div class="message user">
                <div class="message-head">
                  <span>أنت (${escapeHtml(ticket.name)})</span>
                  <span>${formatDate(r.at)}</span>
                </div>
                <div class="message-body">${escapeHtml(r.message)}</div>
            `;
            if (r.image_url) {
              replyHtml += `<img src="${escapeHtml(r.image_url)}" alt="مرفق" class="ticket-image">`;
            }
            replyHtml += `</div>`;
            messages.push(replyHtml);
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
      $('#replyImage').value = '';
      $('#imagePreviewName').textContent = '';
    }

    // Show notification toast if admin recently replied
    if (ticket.admin_reply && ticket.admin_reply_at) {
      const lastSeen = localStorage.getItem(`luka_ticket_seen_${ticket.id}`);
      if (lastSeen !== ticket.admin_reply_at) {
        showToast('🔔 تم إضافة رد جديد على تذكرتك!');
        localStorage.setItem(`luka_ticket_seen_${ticket.id}`, ticket.admin_reply_at);
      }
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ==========================================
  // Image preview on selection
  // ==========================================
  $('#replyImage').addEventListener('change', (e) => {
    const file = e.target.files[0];
    const preview = $('#imagePreviewName');
    if (file) {
      preview.textContent = `تم اختيار: ${file.name}`;
      preview.style.color = '#4ade80';
    } else {
      preview.textContent = '';
    }
  });

  // ==========================================
  // Submit reply (with optional image)
  // ==========================================
  $('#sendReply').addEventListener('click', async () => {
    const id = new URLSearchParams(location.search).get('id');
    const message = $('#replyMessage').value.trim();
    const fileInput = $('#replyImage');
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
      let imageUrl = '';

      if (fileInput.files && fileInput.files[0]) {
        const formData = new FormData();
        formData.append('file', fileInput.files[0]);
        const upload = await request('/api/public/upload', {
          method: 'POST',
          body: formData
        });
        imageUrl = upload.url || '';
      }

      await request(`/api/public/tickets/${encodeURIComponent(id)}/reply`, {
        method: 'POST',
        body: JSON.stringify({ message, image_url: imageUrl })
      });

      await loadTicket(id);
      status.textContent = '';
      showToast('✅ تم إرسال ردك بنجاح!');
    } catch (err) {
      status.textContent = err.message || 'حدث خطأ.';
      status.style.color = '#ff8585';
    } finally {
      $('#sendReply').disabled = false;
    }
  });

  // ==========================================
  // Boot: check URL for ?id=
  // ==========================================
  const urlId = new URLSearchParams(location.search).get('id');
  if (urlId) {
    loadTicket(urlId);
  } else {
    showError('الرابط غير صحيح', 'يرجى فتح التذكرة من خلال الرابط الذي حصلت عليه عند الإرسال.');
  }

})();
