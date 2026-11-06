(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  let items = [];
  let tickets = [];
  let ticketFilter = 'all';

  const editor = $('#editor');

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
    if (!res.ok) throw new Error(data.error || 'Request failed');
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
      if (isNaN(d.getTime())) return '—';
      return d.toLocaleString('en-GB', {
        timeZone: 'Asia/Riyadh',
        month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true
      });
    } catch { return iso; }
  };

  // ==========================================
  // Navigation Logic (Sidebar)
  // ==========================================
  $$('.nav-item[data-section]').forEach(btn => {
    btn.addEventListener('click', () => {
      $$('.nav-item').forEach(b => b.classList.remove('active'));
      $$('.section').forEach(s => s.classList.remove('active'));
      btn.classList.add('active');
      
      const targetSection = $('#' + btn.dataset.section);
      if (targetSection) targetSection.classList.add('active');

      // Load data when switching tabs
      if (btn.dataset.section === 'content') loadItems();
      if (btn.dataset.section === 'tickets') loadTickets();
    });
  });

  // ==========================================
  // Content Editor
  // ==========================================
  const newItemBtn = $('#newItem');
  const cancelEditBtn = $('#cancelEdit');
  
  if (newItemBtn) newItemBtn.addEventListener('click', () => openEditor());
  if (cancelEditBtn) cancelEditBtn.addEventListener('click', () => editor.classList.add('hidden'));

  function openEditor(item = null) {
    if (!editor) return;
    $('#contentForm').reset();
    $('#itemId').value = item?.id || '';
    $('#kind').value = item?.kind || 'release';
    $('#title').value = item?.title || '';
    $('#description').value = item?.description || '';
    $('#externalUrl').value = item?.external_url || '';
    $('#artworkUrl').value = item?.artwork_url || '';
    $('#sortOrder').value = item?.sort_order ?? 0;
    $('#published').checked = item ? Number(item.published) !== 0 : true;
    $('#editorTitle').textContent = item ? 'Edit Content' : 'Add New Content';
    editor.classList.remove('hidden');
    editor.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function loadItems() {
    try {
      const data = await request('/api/admin/content');
      items = data.content || [];
      renderItems();
    } catch (error) {
      const container = $('#items');
      if (container) container.innerHTML = '<div class="empty">Failed to load content.</div>';
    }
  }

  function renderItems() {
    const container = $('#items');
    if (!container) return;

    if (!items.length) {
      container.innerHTML = '<div class="empty">No content added yet.</div>';
      return;
    }

    container.innerHTML = items.map((item) => {
      const title = escapeHtml(item.title || 'Untitled');
      const kind = item.kind === 'release' ? 'Music' : 'Visual';
      const visible = Number(item.published) !== 0 ? 'Published' : 'Hidden';
      const media = item.file_url || item.external_url || item.artwork_url || '#';
      
      return `
        <article class="item-card panel">
          <div class="item-header">
            <div><span class="badge">${kind}</span><h3>${title}</h3></div>
            <span class="status-pill">${visible}</span>
          </div>
          <p>${escapeHtml(item.description || 'No description')}</p>
          <div class="item-meta">
            <a href="${escapeHtml(media)}" target="_blank" rel="noopener">View ↗</a>
            <button class="ghost small" type="button" data-edit="${item.id}">Edit</button>
            <button class="ghost danger small" type="button" data-delete="${item.id}">Delete</button>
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
        if (!confirm('Are you sure you want to delete this item?')) return;
        try {
          await request(`/api/admin/content/${button.dataset.delete}`, { method: 'DELETE' });
          loadItems();
        } catch (error) { alert(error.message); }
      });
    });
  }

  const contentForm = $('#contentForm');
  if (contentForm) {
    contentForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      $('#formError').textContent = '';
      const saveBtn = $('#saveItem');
      saveBtn.disabled = true;
      $('#uploadStatus').textContent = 'Saving content...';

      try {
        const id = val('itemId');
        const payload = {
          kind: val('kind'), title: val('title'), description: val('description'),
          file_url: '', external_url: val('externalUrl'), artwork_url: val('artworkUrl'),
          sort_order: Number(val('sortOrder')) || 0, published: $('#published').checked ? 1 : 0
        };

        const fileInput = $('#mediaFile');
        if (fileInput.files && fileInput.files[0]) {
          const formData = new FormData();
          formData.append('file', fileInput.files[0]);
          const upload = await request('/api/admin/upload', { method: 'POST', body: formData });
          payload.file_url = upload.url || '';
        }

        if (id) await request(`/api/admin/content/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
        else await request('/api/admin/content', { method: 'POST', body: JSON.stringify(payload) });

        editor.classList.add('hidden');
        contentForm.reset();
        loadItems();
      } catch (error) {
        $('#formError').textContent = error.message;
      } finally {
        saveBtn.disabled = false;
        $('#uploadStatus').textContent = '';
      }
    });
  }

  // ==========================================
  // Settings & Sections
  // ==========================================
  async function loadSettings() {
    try {
      const data = await request('/api/admin/settings');
      const settings = data.settings || {};
      
      const allKeys = [
        'artist_name', 'artist_bio', 'youtube', 'instagram', 'x', 'apple_music', 'spotify',
        'hero_subtitle', 'hero_title_1', 'hero_title_2', 'hero_desc',
        'music_title', 'music_desc', 'youtube_title', 'streaming_title', 'support_title', 'support_desc'
      ];

      allKeys.forEach((key) => {
        const el = $('#' + key);
        if (el) el.value = settings[key] || '';
      });

    } catch (error) { console.error("Failed to load settings"); }
  }

  // Save Settings (Links)
  const settingsForm = $('#settingsForm');
  if (settingsForm) {
    settingsForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const body = {};
      ['artist_name', 'artist_bio', 'youtube', 'instagram', 'x', 'apple_music', 'spotify'].forEach((key) => {
        const el = $('#' + key); if (el) body[key] = el.value;
      });
      try {
        await request('/api/admin/settings', { method: 'PUT', body: JSON.stringify(body) });
        $('#settingsStatus').textContent = 'Saved ✓';
        setTimeout(() => { $('#settingsStatus').textContent = ''; }, 3000);
      } catch (error) { $('#settingsStatus').textContent = error.message; }
    });
  }

  // Save Sections (Texts)
  const sectionsForm = $('#sectionsForm');
  if (sectionsForm) {
    sectionsForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const body = {};
      ['hero_subtitle', 'hero_title_1', 'hero_title_2', 'hero_desc', 'music_title', 'music_desc', 'youtube_title', 'streaming_title', 'support_title', 'support_desc'].forEach((key) => {
        const el = $('#' + key); if (el) body[key] = el.value;
      });
      try {
        await request('/api/admin/settings', { method: 'PUT', body: JSON.stringify(body) });
        $('#sectionsStatus').textContent = 'Texts Saved ✓';
        setTimeout(() => { $('#sectionsStatus').textContent = ''; }, 3000);
      } catch (error) { $('#sectionsStatus').textContent = error.message; }
    });
  }

  // ==========================================
  // Tickets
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
    }
  }

  function updateTicketBadge() {
    const openCount = tickets.filter((t) => t.status === 'open').length;
    const badge = $('#ticketBadge');
    if (badge) { badge.textContent = openCount; badge.classList.toggle('hidden', openCount === 0); }
  }

  function renderTickets() {
    const list = $('#ticketsList');
    if (!list) return;
    let filtered = tickets;
    if (ticketFilter !== 'all') filtered = tickets.filter((t) => t.status === ticketFilter);

    if (!filtered.length) {
      list.innerHTML = `<div class="empty">${ticketFilter === 'all' ? 'No tickets found.' : 'No tickets in this status.'}</div>`;
      return;
    }

    const statusLabels = { open: 'Open', in_progress: 'In Progress', closed: 'Closed' };
    const subjectLabels = { collab: 'Collaboration', inquiry: 'Inquiry', issue: 'Technical Issue' };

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
        <div class="ticket-actions">
          <button class="primary compact" data-view="${t.id}" style="width:100%;">💬 Open Ticket & Manage</button>
        </div>
      </article>
    `).join('');

    $$('[data-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        window.location.href = `/ticket.html?id=${btn.dataset.view}&admin=1`;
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

  const refreshBtn = $('#refreshTickets');
  if (refreshBtn) refreshBtn.addEventListener('click', loadTickets);

  // Boot
  loadItems();
  loadSettings();
  loadTickets();

})();
