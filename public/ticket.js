(() => {
  'use strict';

  // دالة مساعدة لاختيار العناصر
  const $ = (s, r = document) => r.querySelector(s);

  const ticketView = $('#ticketView');
  const errorView = $('#errorView');

  // دالة مساعدة لطلب البيانات من السيرفر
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

  // حماية الموقع من ثغرات XSS
  const escapeHtml = (str) => String(str ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

  // ✅ تنسيق التاريخ: تم إصلاحه بالكامل (بدون سنة، وبدون أرقام ملتصقة، وباللغة العربية)
  const formatDate = (iso) => {
    if (!iso) return '—';
    try {
      const d = new Date(iso);
      if (isNaN(d.getTime())) return '—';
      
      // استخدام اللغة العربية (ar-SA) لإظهار الشهر بالعربي (نوفمبر)
      // إزالة السنة تماماً لتجنب ظهور 2026
      // استخدام replace لتنظيف أي رموز غريبة
      return d.toLocaleString('ar-SA', {
        timeZone: 'Asia/Riyadh',
        month: 'long',  // الشهر بالكامل (نوفمبر)
        day: 'numeric', // اليوم (5)
        hour: '2-digit', // الساعة
        minute: '2-digit', // الدقيقة
        hour12: true // صباحاً / مساءً
      }).replace('،', ' · '); // استبدال الفاصلة العربية بنقطة للفصل بين التاريخ والوقت
    } catch { 
      return iso; 
    }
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

  // دالة مساعدة لإنشاء هيكل الرسالة
  function buildMessage({ name, time, message, image_url, type }) {
    let html = `
      <div class="message ${type}">
        <div class="message-head">
          <span>${escapeHtml(name)}</span>
          <span class="message-time">${formatDate(time)}</span>
        </div>
        <div class="message-body">${escapeHtml(message)}</div>
    `;
    if (image_url) {
      html += `<img src="${escapeHtml(image_url)}" alt="مرفق" class="ticket-image">`;
    }
    html += `</div>`;
    return html;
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

    // 1. رسالة الزائر الأصلية
    messages.push({
      html: buildMessage({
        name: ticket.name,
        time: ticket.created_at,
        message: ticket.message,
        image_url: ticket.image_url,
        type: 'user'
      }),
      time: ticket.created_at
    });

    // 2. رد الإدارة
    if (ticket.admin_reply) {
      messages.push({
        html: buildMessage({
          name: 'فريق LuKa',
          time: ticket.admin_reply_at || ticket.updated_at,
          message: ticket.admin_reply,
          image_url: ticket.admin_image_url,
          type: 'admin'
        }),
        time: ticket.admin_reply_at || ticket.updated_at
      });
    }

    // 3. ردود الزائر اللاحقة
    if (ticket.user_replies) {
      try {
        const replies = JSON.parse(ticket.user_replies);
        if (Array.isArray(replies)) {
          replies.forEach(r => {
            messages.push({
              html: buildMessage({
                name: ticket.name,
                time: r.at,
                message: r.message,
                image_url: r.image_url,
                type: 'user'
              }),
              time: r.at
            });
          });
        }
      } catch (e) {
        console.warn('خطأ في قراءة ردود المستخدم', e);
      }
    }

    // ترتيب الرسائل من الأقدم للأحدث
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
        <p class="text-muted">قم باستلام التذكرة للبدء بالرد.</p>
        <button id="adminReceiveBtn" class="primary btn-receive">استلام التذكرة</button>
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
        <textarea id="adminReplyMessage" class="admin-textarea" placeholder="اكتب ردك..." rows="4"></textarea>
        <div class="admin-actions">
          <button id="adminSendReply" class="primary">إرسال الرد</button>
          <button id="adminCloseTicket" class="ghost btn-close-ticket">✅ إغلاق التذكرة</button>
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
        <p class="text-muted">لا يمكن إضافة ردود جديدة.</p>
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
