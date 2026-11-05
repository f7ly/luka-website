(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  let items = [];
  let tickets = [];
  let ticketFilter = 'all';

  const editor = $('#editor');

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
    let data = {};
    try { data = await res.json(); } catch {}
    if (!res.ok) throw new Error(data.error || 'تعذر تنفيذ الطلب');
    return data;
  };

  const val = (id) => $('#' + id)?.value ?? '';

  const escapeHtml = (value) =>
    String(value ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));

  const formatDate = (iso) => {
    if (!iso) return '—';
    try {
      const d = new Date(iso);
      return d.toLocaleString('ar-SA', { dateStyle: 'medium', timeStyle: 'short' });
    } catch { return iso; }
  };

  // ==========================================
  // Tabs
  // ==========================================
  $$('.tab').forEach((button) => {
    button.addEventListener('click', () => {
      $$('.tab').forEach((tab) => tab.classList.toggle('active', tab === button));
      const card = button.dataset.tab;
      $('#contentTab').classList.toggle('hidden', card !== 'content');
      $('#linksTab').classList.toggle('hidden', card !== 'links');
      $('#ticketsTab')?.classList.toggle('hidden', card !== 'tickets');
      if (card === 'tickets') loadTickets();
    });
  });

  // ==========================================
  // Content Editor
  // ==========================================
  $('#newItem').addEventListener('click', () => openEditor());
  $('#cancelEdit').addEventListener('click', () => editor.classList.add('hidden'));

  function openEditor(item = null) {
    $('#contentForm').reset();
    $('#itemId').value = item?.id || '';
    $('#kind').value = item?.kind || 'release';
    $('#title').value = item?.title || '';
    $('#description').value = item?.description || '';
    $('#externalUrl').value = item?.external_url || '';
    $('#artworkUrl').value = item?.artwork_url || '';
    $('#sortOrder').value = item?.sort_order ?? 0;
    $('#published').checked = item ? Number(item.published) !== 0 : true;
    $('#editorTitle').textContent = item ? 'تعديل المحتوى' : 'إضافة محتوى جديد';
    editor.classList.remove('hidden');
    editor.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function loadItems() {
    try {
      const data = await request('/api/admin/content');
      items = data.content || [];
      renderItems();
    } catch (error) {
      $('#items').innerHTML = '<div class="empty">تعذّر تحميل المحتوى.</div>';
      console.error(error);
    }
  }

  function renderItems() {
    if (!items.length) {
      $('#items').innerHTML = '<div class="empty">ما أضفت أي محتوى حتى الآن.</div>';
      return;
    }

    $('#items').innerHTML = items.map((item) => {
      const title = escapeHtml(item.title || 'بدون عنوان');
      const kind = item.kind === 'release' ? 'أغنية' : 'مرئي';
      const visible = Number(item.published) !== 0 ? 'مُعروض' : 'مخفي';
      const media = item.file_url || item.external_url || item.artwork_url || '#';
      return `
        <article class="item-card panel">
          <div class="item-header">
            <div>
              <span class="badge">${kind}</span>
              <h3>${title}</h3>
            </div>
            <span class="status-pill">${visible}</span>
          </div>
          <p>${escapeHtml(item.description || 'لا يوجد وصف')}</p>
          <div class="item-meta">
            <a href="${escapeHtml(media)}" target="_blank" rel="noopener">عرض ↗</a>
            <button class="ghost small" type="button" data-edit="${item.id}">تعديل</button>
            <button class="ghost danger small" type="button" data-delete="${item.id}">حذف</button>
          </div>
        </article>
      `;
    }).join('');

    $$('[data-edit]').forEach((button) => {
      button.addEventListener('click', () => {
        const current = items.find((i) => String(i.id) === button.dataset.edit);
        openEditor(current);
      });
    });

    $$('[data-delete]').forEach((button) => {
      button.addEventListener('click', async () => {
        if (!confirm('تأكيد حذف هذا العنصر؟')) return;
        try {
          await request(`/api/admin/content/${button.dataset.delete}`, { method: 'DELETE' });
          loadItems();
        } catch (error) {
          alert(error.message);
        }
      });
    });
  }

  $('#contentForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    $('#formError').textContent = '';

    const saveBtn = $('#saveItem');
    saveBtn.disabled = true;
    $('#uploadStatus').textContent = 'جارٍ حفظ المحتوى...';

    try {
      const id = val('itemId');
      const payload = {
        kind: val('kind'),
        title: val('title'),
        description: val('description'),
        file_url: '',
        external_url: val('externalUrl'),
        artwork_url: val('artworkUrl'),
        sort_order: Number(val('sortOrder')) || 0,
        published: $('#published').checked ? 1 : 0
      };

      const fileInput = $('#mediaFile');
      if (fileInput.files && fileInput.files[0]) {
        const formData = new FormData();
        formData.append('file', fileInput.files[0]);
        const upload = await request('/api/admin/upload', {
          method: 'POST',
          body: formData
        });
        payload.file_url = upload.url || '';
        $('#uploadStatus').textContent = 'تم رفع الملف';
      }

      if (id) {
        await request(`/api/admin/content/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
      } else {
        await request('/api/admin/content', { method: 'POST', body: JSON.stringify(payload) });
      }

      editor.classList.add('hidden');
      $('#contentForm').reset();
      loadItems();
    } catch (error) {
      $('#formError').textContent = error.message;
    } finally {
      saveBtn.disabled = false;
      $('#uploadStatus').textContent = '';
    }
  });

  // ==========================================
  // Settings
  // ==========================================
  async function loadSettings() {
    try {
      const data = await request('/api/admin/settings');
      const settings = data.settings || {};
      ['artist_name', 'artist_bio', 'youtube', 'instagram', 'x', 'apple_music', 'spotify'].forEach((key) => {
        const el = $('#' + key);
        if (el) el.value = settings[key] || '';
      });
    } catch (error) {
      console.error('Settings load failed:', error);
    }
  }

  $('#settingsForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const body = {};
    ['artist_name', 'artist_bio', 'youtube', 'instagram', 'x', 'apple_music', 'spotify'].forEach((key) => {
      const el = $('#' + key);
      if (el) body[key] = el.value;
    });

    try {
      await request('/api/admin/settings', { method: 'PUT', body: JSON.stringify(body) });
      $('#settingsStatus').textContent = 'تم الحفظ ✓';
      setTimeout(() => { $('#settingsStatus').textContent = ''; }, 3000);
    } catch (error) {
      $('#settingsStatus').textContent = error.message;
    }
  });

  // ==========================================
  // TICKETS (ADMIN ONLY)
  // ==========================================
  async function loadTickets() {
    try {
      const data = await request('/api/admin/tickets');
      tickets = data.tickets || [];
      updateTicketBadge();
      renderTickets();
    } catch (error) {
      const list = $('#ticketsList');
      if (list) list.innerHTML = `<div class="empty">${escapeHtml(error.message)}</div>`;
      console.error(error);
    }
  }

  function updateTicketBadge() {
    const openCount = tickets.filter((t) => t.status === 'open').length;
    const badge = $('#ticketBadge');
    if (badge) {
      badge.textContent = openCount;
      badge.classList.toggle('hidden', openCount === 0);
    }
  }

  function renderTickets() {
    const list = $('#ticketsList');
    if (!list) return;

    let filtered = tickets;
    if (ticketFilter !== 'all') {
      filtered = tickets.filter((t) => t.status === ticketFilter);
    }

    if (!filtered.length) {
      list.innerHTML = `<div class="empty">${ticketFilter === 'all' ? 'لا توجد تذاكر حتى الآن.' : 'لا توجد تذاكر بهذه الحالة.'}</div>`;
      return;
    }

    const statusLabels = { open: 'مفتوحة', in_progress: 'قيد المعالجة', closed: 'مغلقة' };
    const subjectLabels = { collab: 'تعاون', inquiry: 'استفسار', issue: 'مشكلة تقنية' };

    list.innerHTML = filtered.map((t) => `
      <article class="ticket-card ${t.status === 'open' ? 'unread' : ''}" data-id="${t.id}">
        <div class="ticket-head">
          <div class="ticket-meta">
            <strong>#${t.id} — ${escapeHtml(t.name)}</strong>
            <small>${escapeHtml(t.email)} · ${formatDate(t.created_at)}</small>
            <span class="ticket-subject-badge">${subjectLabels[t.subject] || t.subject}</span>
          </div>
          <span class="status-pill ${t.status}">${statusLabels[t.status] || t.status}</span>
        </div>
        <div class="ticket-body">${escapeHtml(t.message)}</div>
        
        ${t.image_url ? `<div style="margin-top:10px;"><a href="${escapeHtml(t.image_url)}" target="_blank" rel="noopener" style="color:#4ade80;font-size:12px;">📎 عرض المرفق</a></div>` : ''}
        
        <div class="ticket-actions">
          ${t.status === 'open' 
            ? `<button class="ghost small" data-action="in_progress" data-id="${t.id}">📥 استلام التذكرة</button>` 
            : ''}
          ${t.status === 'in_progress' 
            ? `<button class="ghost small" data-action="closed" data-id="${t.id}">✅ إغلاق التذكرة</button>` 
            : ''}
          ${t.status === 'closed' 
            ? `<button class="ghost small" data-action="open" data-id="${t.id}">🔄 إعادة فتح</button>` 
            : ''}
          <button class="ghost danger small" data-action="delete" data-id="${t.id}">🗑️ حذف</button>
        </div>
        
        ${t.admin_reply ? `<div class="ticket-message"><strong>ردك السابق:</strong><br>${escapeHtml(t.admin_reply)}</div>` : ''}
        
        <form class="reply-form" data-reply-id="${t.id}">
          <textarea placeholder="اكتب ردك للزائر..." name="reply" rows="3">${escapeHtml(t.admin_reply || '')}</textarea>
          <button class="primary compact" type="submit">إرسال الرد</button>
        </form>
      </article>
    `).join('');

    bindTicketActions();
  }

  function bindTicketActions() {
    $$('[data-action]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const action = btn.dataset.action;
        const id = btn.dataset.id;

        if (action === 'delete') {
          if (!confirm('حذف هذه التذكرة نهائياً؟')) return;
          try {
            await request(`/api/admin/tickets/${id}`, { method: 'DELETE' });
            loadTickets();
          } catch (e) { alert(e.message); }
          return;
        }

        try {
          await request(`/api/admin/tickets/${id}`, {
            method: 'PUT',
            body: JSON.stringify({ status: action })
          });
          loadTickets();
        } catch (e) { alert(e.message); }
      });
    });

    $$('[data-reply-id]').forEach((form) => {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const id = form.dataset.replyId;
        const reply = form.querySelector('textarea').value.trim();
        if (reply.length < 2) {
          alert('اكتب رسالة أطول');
          return;
        }
        try {
          await request(`/api/admin/tickets/${id}`, {
            method: 'PUT',
            body: JSON.stringify({ admin_reply: reply })
          });
          loadTickets();
          alert('تم إرسال الرد بنجاح!');
        } catch (err) { alert(err.message); }
      });
    });
  }

  $$('.filter-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      ticketFilter = btn.dataset.filter;
      $$('.filter-btn').forEach((b) => b.classList.toggle('active', b === btn));
      renderTickets();
    });
  });

  $('#refreshTickets')?.addEventListener('click', loadTickets);

  // ==========================================
  // INIT
  // ==========================================
  loadItems();
  loadSettings();
  loadTickets();

})();
