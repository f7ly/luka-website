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

  const statusLabels = { open: 'مفتوحة', in_progress: 'قيد المعالجة', closed: 'مغلقة' };
  const subjectLabels = { collab: 'طلب تنزيل صورة سياره خاصة', inquiry: 'استفسار', issue: 'مشكلة تقنية' };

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
    setTimeout(() => { toast.classList.remove('show'); }, 4000);
  }

  // ==========================================
  // Load & render ticket
  // ==========================================
  async function loadTicket(id, isAdmin = false) {
    try {
      const data = await request(`/api/public/tickets/${encodeURIComponent(id)}`);
      renderTicket(data.ticket, isAdmin);
    } catch (err) {
      showError('التذكرة غير موجودة', err.message || 'تأكد من الرقم وحاول مرة أخرى.');
    }
  }

  function renderTicket(ticket, isAdmin) {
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
          <span>${escapeHtml(ticket.name)}</span>
          <span>${formatDate(ticket.created_at)}</span>
        </div>
        <div class="message-body">${escapeHtml(ticket.message)}</div>
    `;
    if (ticket.image_url) {
      originalMsgHtml += `<img src="${escapeHtml(ticket.image_url)}" alt="مرفق" class="ticket-image">`;
    }
    originalMsgHtml += `</div>`;
    messages.push(originalMsgHtml);

    // 2. Admin reply
    if (ticket.admin_reply) {
      messages.push(`
        <div class="message admin">
          <div class="message-head">
            <span>فريق LuKa</span>
            <span>${formatDate(ticket.admin_reply_at || ticket.updated_at)}</span>
          </div>
          <div class="message-body">${escapeHtml(ticket.admin_reply)}</div>
        </div>
      `);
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
                  <span>${escapeHtml(ticket.name)}</span>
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

    // ==========================================
    // ADMIN CONTROLS
    // ==========================================
    const replyBox = $('#replyBox');

    if (isAdmin) {
      replyBox.classList.remove('hidden');
      
      if (ticket.status === 'open') {
        replyBox.innerHTML = `
          <h3 style="margin:0 0 10px 0;font-size:16px;color:#4ade80;">تذكرة جديدة!</h3>
          <p style="color:#888;font-size:13px;margin-bottom:15px;">قم باستلام التذكرة للبدء بالرد.</p>
          <button id="adminReceiveBtn" class="primary" style="padding:12px 24px;background:#4ade80;color:#000;border:none;">📥 استلام التذكرة</button>
        `;
        $('#adminReceiveBtn').addEventListener('click', async () => {
          await request(`/api/admin/tickets/${ticket.id}`, {
            method: 'PUT',
            body: JSON.stringify({ status: 'in_progress' })
          });
          loadTicket(ticket.id, true);
        });
      } 
      else if (ticket.status === 'in_progress') {
        replyBox.innerHTML = `
          <h3 style="margin:0 0 10px 0;font-size:16px;">أضف رداً (كأدمن)</h3>
          <p style="color:#888;font-size:13px;margin-bottom:15px;">سيرى الزائر ردك فوراً.</p>
          <textarea id="adminReplyMessage" placeholder="اكتب ردك..." rows="4" style="width:100%;background:#090909;border:1px solid #333;color:#fff;padding:12px;border-radius:6px;font-size:13px;resize:vertical;"></textarea>
          <div style="display:flex;gap:10px;align-items:center;margin-top:10px;">
            <button id="adminSendReply" class="primary">إرسال الرد</button>
            <button id="adminCloseTicket" class="ghost" style="color:#f87171;border-color:#f87171;">✅ إغلاق التذكرة</button>
          </div>
        `;
        $('#adminSendReply').addEventListener('click', async () => {
          const msg = $('#adminReplyMessage').value.trim();
          if (msg.length < 2) return alert('اكتب رسالة أطول');
          await request(`/api/admin/tickets/${ticket.id}`, {
            method: 'PUT',
            body: JSON.stringify({ admin_reply: msg })
          });
          loadTicket(ticket.id, true);
        });
        $('#adminCloseTicket').addEventListener('click', async () => {
          if (!confirm('إغلاق التذكرة؟')) return;
          await request(`/api/admin/tickets/${ticket.id}`, {
            method: 'PUT',
            body: JSON.stringify({ status: 'closed' })
          });
          loadTicket(ticket.id, true);
        });
      } 
      else if (ticket.status === 'closed') {
        replyBox.innerHTML = `
          <h3 style="margin:0 0 10px 0;font-size:16px;color:#888;">التذكرة مغلقة</h3>
          <p style="color:#888;font-size:13px;margin-bottom:15px;">لا يمكن إضافة ردود جديدة.</p>
          <button id="adminReopenBtn" class="ghost">🔄 إعادة فتح التذكرة</button>
        `;
        $('#adminReopenBtn').addEventListener('click', async () => {
          await request(`/api/admin/tickets/${ticket.id}`, {
            method: 'PUT',
            body: JSON.stringify({ status: 'in_progress' })
          });
          loadTicket(ticket.id, true);
        });
      }
    } 
    else {
      // Zawaer (regular user) view
      if (ticket.status === 'closed') {
        replyBox.classList.add('hidden');
      } else {
        replyBox.classList.remove('hidden');
        $('#replyMessage').value = '';
        $('#replyStatus').textContent = '';
        $('#replyImage').value = '';
        $('#imagePreviewName').textContent = '';
      }
    }

    // Notification toast for zawaer
    if (!isAdmin && ticket.admin_reply && ticket.admin_reply_at) {
      const lastSeen = localStorage.getItem(`luka_ticket_seen_${ticket.id}`);
      if (lastSeen !== ticket.admin_reply_at) {
        showToast('🔔 تم إضافة رد جديد على تذكرتك!');
        localStorage.setItem(`luka_ticket_seen_${ticket.id}`, ticket.admin_reply_at);
      }
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ==========================================
  // Image preview on selection (for zawaer)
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
  // Submit reply (for zawaer)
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

      await loadTicket(id, false);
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
  // Boot: check URL for ?id= and ?admin=
  // ==========================================
  const urlId = new URLSearchParams(location.search).get('id');
  const isAdmin = new URLSearchParams(location.search).get('admin') === '1';

  if (urlId) {
    loadTicket(urlId, isAdmin);
  } else {
    showError('الرابط غير صحيح', 'يرجى فتح التذكرة من خلال الرابط الذي حصلت عليه عند الإرسال.');
  }

})();
