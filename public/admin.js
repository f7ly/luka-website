(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  let items = [];
  let tickets = [];
  let ticketFilter = 'all';
  let contentFilter = 'all';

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
  // Navigation Logic & Page Titles
  // ==========================================
  const tabTitles = {
    dashboard: 'Overview',
    content: 'Discography & Visuals',
    pages: 'Site Pages',
    settings: 'Profile & Links',
    tickets: 'Support Inbox'
  };

  $$('.nav-item[data-section]').forEach(btn => {
    btn.addEventListener('click', () => {
      $$('.nav-item').forEach(b => b.classList.remove('active'));
      $$('.section').forEach(s => s.classList.remove('active'));
      btn.classList.add('active');
      
      const targetSection = $('#' + btn.dataset.section);
      if (targetSection) targetSection.classList.add('active');

      // Update Topbar Title
      const titleEl = $('#pageTitle');
      if (titleEl) titleEl.textContent = tabTitles[btn.dataset.section] || 'Control Room';

      // Load data on tab switch
      if (btn.dataset.section === 'content') loadItems();
      if (btn.dataset.section === 'tickets') loadTickets();
    });
  });

  // ==========================================
  // Dashboard Stats Update
  // ==========================================
  function updateDashboardStats() {
    // Content Badge
    const contentBadge = $('#contentBadge');
    if (contentBadge) {
      contentBadge.textContent = items.length;
      contentBadge.style.display = items.length > 0 ? 'inline-block' : 'none';
    }

    // Tickets Badge & Dashboard Count
    const openCount = tickets.filter((t) => t.status === 'open').length;
    const ticketBadge = $('#ticketBadge');
    if (ticketBadge) {
      ticketBadge.textContent = openCount;
      ticketBadge.style.display = openCount > 0 ? 'inline-block' : 'none';
    }
    
    const dashTickets = $('#dashboardTicketsCount');
    if (dashTickets) dashTickets.textContent = openCount;
  }

  // ==========================================
  // Content Editor (Discography)
  // ==========================================
  const newItemBtn = $('#addContentBtn');
  const cancelEditBtn = $('#cancelEditBtn');
  const contentFormWrap = $('#contentFormWrap');
  
  if (newItemBtn) newItemBtn.addEventListener('click', () => {
    $('#contentForm').reset();
    $('#itemId').value = '';
    contentFormWrap.classList.remove('hidden');
    contentFormWrap.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
  
  if (cancelEditBtn) cancelEditBtn.addEventListener('click', () => contentFormWrap.classList.add('hidden'));

  // Content Filters
  $$('#content .btn-filter').forEach(btn => {
    btn.addEventListener('click', () => {
      $$('#content .btn-filter').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const text = btn.textContent.trim().toLowerCase();
      if (text === 'all') contentFilter = 'all';
      else if (text === 'music') contentFilter = 'release';
      else if (text === 'visuals') contentFilter = 'visual';
      renderItems();
    });
  });

  function openEditor(item = null) {
    if (!contentFormWrap) return;
    $('#contentForm').reset();
    $('#itemId').value = item?.id || '';
    $('#kind').value = item?.kind || 'release';
    $('#title').value = item?.title || '';
    $('#description').value = item?.description || '';
    $('#externalUrl').value = item?.external_url || '';
    $('#artworkUrl').value = item?.artwork_url || '';
    $('#sortOrder').value = item?.sort_order ?? 0;
    $('#published').checked = item ? Number(item.published) !== 0 : true;
    contentFormWrap.classList.remove('hidden');
    contentFormWrap.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  async function loadItems() {
    try {
      const data = await request('/api/admin/content');
      items = data.content || [];
      updateDashboardStats();
      renderItems();
    } catch (error) {
      const container = $('#contentList');
      if (container) container.innerHTML = '<div class="empty-state"><p>Failed to load content.</p></div>';
    }
  }

  function renderItems() {
    const container = $('#contentList');
    if (!container) return;

    let filtered = items;
    if (contentFilter !== 'all') {
      filtered = items.filter(i => i.kind === contentFilter);
    }

    if (!filtered.length) {
      container.innerHTML = `<div class="empty-state"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" width="48" height="48"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg><p>No content found. Click "Add New" to get started.</p></div>`;
      return;
    }

    container.innerHTML = filtered.map((item) => {
      const title = escapeHtml(item.title || 'Untitled');
      const kind = item.kind === 'release' ? 'Music' : 'Visual';
      const visible = Number(item.published) !== 0 ? 'Published' : 'Hidden';
      const media = item.file_url || item.external_url || item.artwork_url || '#';
      const statusClass = Number(item.published) !== 0 ? 'published' : 'pending';
      
      return `
        <article class="item-card">
          <div class="item-header">
            <div><span class="badge">${kind}</span><h3>${title}</h3></div>
            <span class="status-pill ${statusClass}">${visible}</span>
          </div>
          <p>${escapeHtml(item.description || 'No description')}</p>
          <div class="item-meta">
            <a href="${escapeHtml(media)}" target="_blank" rel="noopener">View ↗</a>
            <button class="btn btn-ghost" type="button" data-edit="${item.id}">Edit</button>
            <button class="btn btn-ghost danger" type="button" data-delete="${item.id}">Delete</button>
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
      const saveBtn = $('#contentForm button[type="submit"]');
      const originalText = saveBtn.textContent;
      
      saveBtn.disabled = true;
      saveBtn.textContent = 'Saving...';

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

        contentFormWrap.classList.add('hidden');
        contentForm.reset();
        loadItems();
      } catch (error) {
        alert(error.message);
      } finally {
        saveBtn.disabled = false;
        saveBtn.textContent = originalText;
      }
    });
  }

  // ==========================================
  // Settings & Pages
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

  const settingsForm = $('#settingsForm');
  if (settingsForm) {
    settingsForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const btn = settingsForm.querySelector('button[type="submit"]');
      const originalText = btn.textContent;
      btn.textContent = 'Saving...';
      
      const body = {};
      ['artist_name', 'artist_bio', 'youtube', 'instagram', 'x', 'apple_music', 'spotify'].forEach((key) => {
        const el = $('#' + key); if (el) body[key] = el.value;
      });
      
      try {
        await request('/api/admin/settings', { method: 'PUT', body: JSON.stringify(body) });
        $('#settingsStatus').textContent = 'Saved ✓';
        setTimeout(() => { $('#settingsStatus').textContent = ''; }, 3000);
      } catch (error) { alert(error.message); } 
      finally { btn.textContent = originalText; }
    });
  }

  const pagesForm = $('#pagesForm');
  if (pagesForm) {
    pagesForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const btn = pagesForm.querySelector('button[type="submit"]');
      const originalText = btn.textContent;
      btn.textContent = 'Saving...';

      const body = {};
      ['hero_subtitle', 'hero_title_1', 'hero_title_2', 'hero_desc', 'music_title', 'music_desc', 'youtube_title', 'streaming_title', 'support_title', 'support_desc'].forEach((key) => {
        const el = $('#' + key); if (el) body[key] = el.value;
      });

      try {
        await request('/api/admin/settings', { method: 'PUT', body: JSON.stringify(body) });
        $('#pagesStatus').textContent = 'Saved ✓';
        setTimeout(() => { $('#pagesStatus').textContent = ''; }, 3000);
      } catch (error) { alert(error.message); }
      finally { btn.textContent = originalText; }
    });
  }

  // ==========================================
  // Tickets (Support Inbox)
  // ==========================================
  
  // Ticket Filters
  $$('#tickets .btn-filter').forEach(btn => {
    btn.addEventListener('click', () => {
      $$('#tickets .btn-filter').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const text = btn.textContent.trim().toLowerCase();
      
      if (text === 'all tickets') ticketFilter = 'all';
      else if (text === 'open') ticketFilter = 'open';
      else if (text === 'closed') ticketFilter = 'closed';
      
      renderTickets();
    });
  });

  async function loadTickets() {
    try {
      const data = await request('/api/admin/tickets');
      tickets = data.tickets || [];
      updateDashboardStats();
      renderTickets();
    } catch (error) {
      const list = $('#ticketsList');
      if (list) list.innerHTML = `<div class="empty-state"><p>${escapeHtml(error.message)}</p></div>`;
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
      list.innerHTML = `<div class="empty-state"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" width="48" height="48"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg><p>No tickets found.</p></div>`;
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
        <div class="item-meta" style="margin-top:15px; border:none; padding:0;">
          <button class="btn btn-primary" style="width:100%;" data-view="${t.id}">Open Ticket & Manage</button>
        </div>
      </article>
    `).join('');

    $$('[data-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        window.location.href = `/ticket.html?id=${btn.dataset.view}&admin=1`;
      });
    });
  }

  const refreshBtn = $('#refreshTicketsBtn');
  if (refreshBtn) refreshBtn.addEventListener('click', loadTickets);

  // ==========================================
  // Boot / Initialization
  // ==========================================
  loadItems();
  loadSettings();
  loadTickets();

})();
