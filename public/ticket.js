(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);

  const ticketView = $('#ticketView');
  const errorView = $('#errorView');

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

  // ✅ التاريخ بتوقيت السعودية بأرقام إنجليزية
  const formatDate = (iso) => {
    if (!iso) return '—';
    try {
      const d = new Date(iso);
      return d.toLocaleString('en-GB', {
        timeZone: 'Asia/Riyadh',
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true
      }).replace(',', '');
    } catch { return iso; }
  };

  const statusLabels = { open: 'مفتوحة', in_progress: 'قيد المعالجة', closed: 'مغلقة' };
  const subjectLabels = { collab: 'تعاون', inquiry: 'استفسار', issue: 'مشكلة تقنية' };

  function showError(title, msg) {
    ticketView.classList.add('hidden');
    errorView.classList.remove('hidden');
    $('#errorTitle').textContent = title;
    $('#errorMessage').textContent = msg;
  }

  async function loadTicket(id, isAdmin = false) {
    try {
      const data = await request(`/api/public/tickets/${encodeURIComponent(id)}`);
      renderTicket(data.ticket, isAdmin);
    } catch (err) {
      showError('التذكرة غير موجودة', err.message || 'تأكد من الرقم.');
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

    // ===== 1. رسالة الزائر الأصلية =====
    let originalMsg = `
      <div class="message user">
        <div class="message-head">
          <span>${escapeHtml(ticket.name)}</span>
          <span>${formatDate(ticket.created_at)}</span>
        </div>
        <div class="message-body">${escapeHtml(ticket.message)}</div>
    `;
    if (ticket.image_url) {
      originalMsg += `<img src="${escapeHtml(ticket.image_url)}" alt="مرفق" class="ticket-image">`;
    }
    originalMsg += `</div>`;
    messages.push({ html: originalMsg, time: ticket.created_at });

    // ===== 2. رد الإدارة =====
    if (ticket.admin_reply) {
      let adminMsg = `
        <div class="message admin">
          <div class="message-head">
            <span>فريق LuKa</span>
            <span>${formatDate(ticket.admin_reply_at || ticket.updated_at)}</span>
          </div>
          <div class="message-body">${escapeHtml(ticket.admin_reply)}</div>
      `;
      if (ticket.admin_image_url) {
        adminMsg += `<img src="${escapeHtml(ticket.admin_image_url)}" alt="مرفق الإدارة" class="ticket-image">`;
      }
      adminMsg += `</div>`;
      messages.push({ html: adminMsg, time: ticket.admin_reply_at || ticket.updated_at });
    }

    // ===== 3. ردود الزائر اللاحقة (مع الصور) =====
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
            messages.push({ html: replyHtml, time: r.at });
          });
        }
      } catch {}
    }

    // ✅ ترتيب الرسائل من الأقدم للأحدث
    messages.sort((a, b) => new Date(a.time) - new Date(b.time));
    conversation.innerHTML = messages.map(m => m.html).join('');

    // ===== التحكم =====
    const replyBox = $('#replyBox');
    const adminControls = $('#adminControls');

    if (isAdmin) {
      replyBox.classList.add('hidden');
      adminControls.classList.remove('hidden');
      renderAdminControls(ticket, adminControls);
    } else {
      adminControls.classList.add('hidden');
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

    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ==========================================
  // Admin Controls
  // ==========================================
  function renderAdminControls(ticket, container) {
    if (ticket.status === 'open') {
      container.innerHTML = `
        <h3>📥 تذكرة جديدة</h3>
        <p style="color:#888;font-size:13px;">قم باستلام التذكرة للبدء بالرد.</p>
        <button id="adminReceiveBtn" class="primary" style="padding:12px 24px;background:#4ade80;color:#000;">استلام التذكرة</button>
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
      container.innerHTML = `
        <h3>✍️ أضف رداً (كأدمن)</h3>
        <textarea id="adminReplyMessage" placeholder="اكتب ردك..." rows="4" style="width:100%;min-height:100px;margin:10px 0;background:#090909;border:1px solid #333;color:#fff;padding:12px;border-radius:6px;font-size:13px;resize:vertical;"></textarea>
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
        if (!confirm('إغلاق التذكرة؟ (سيتم حذفها بعد 24 ساعة)')) return;
        await request(`/api/admin/tickets/${ticket.id}`, {
          method: 'PUT',
          body: JSON.stringify({ status: 'closed' })
        });
        loadTicket(ticket.id, true);
      });
    } 
    else if (ticket.status === 'closed') {
      container.innerHTML = `
        <h3>🔒 التذكرة مغلقة</h3>
        <p style="color:#888;font-size:13px;">لا يمكن إضافة ردود جديدة.</p>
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

  // ==========================================
  // الزائر: صورة + رد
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
    } catch (err) {
      status.textContent = err.message || 'حدث خطأ.';
      status.style.color = '#ff8585';
    } finally {
      $('#sendReply').disabled = false;
    }
  });

  // ==========================================
  // Boot
  // ==========================================
  const urlId = new URLSearchParams(location.search).get('id');
  const isAdmin = new URLSearchParams(location.search).get('admin') === '1';

  if (urlId) {
    loadTicket(urlId, isAdmin);
  } else {
    showError('الرابط غير صحيح', 'يرجى فتح التذكرة من خلال الرابط الذي حصلت عليه عند الإرسال.');
  }

})();
