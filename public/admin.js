(() => {
  'use strict';

  // LuKa Control Room — admin.js
  // Keeps the existing API routes and HTML IDs/classes intact.

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  const state = {
    items: [],
    tickets: [],
    ticketFilter: 'all',
    contentFilter: 'all',
    search: '',
    selectedItems: new Set(),
    visibilityFilter: 'all',
    sortMode: 'newest',
    loadingItems: false,
    loadingTickets: false,
    analytics: { totalVisits: 0, todayVisits: 0, daily: [] }
  };

  const tabTitles = {
    dashboard: 'Overview',
    youtubeStudio: 'YouTube Studio',
    content: 'Discography',
    pages: 'Site Pages',
    settings: 'Profile & Links',
    tickets: 'Support Inbox'
  };

  // Never let a stalled API request freeze the admin interface indefinitely.
  const REQUEST_TIMEOUT_MS = 15000;

  const request = async (url, options = {}) => {
    const headers = new Headers(options.headers || {});
    const isFormData = options.body instanceof FormData;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    if (options.body && !isFormData && !headers.has('content-type')) {
      headers.set('content-type', 'application/json');
    }

    try {
      const response = await fetch(url, {
        credentials: 'same-origin',
        ...options,
        headers,
        signal: controller.signal
      });

      let data = {};
      try {
        data = await response.json();
      } catch {
        data = {};
      }

      if (!response.ok) {
        throw new Error(data.error || data.message || `Request failed (${response.status})`);
      }

      return data;
    } catch (error) {
      if (error.name === 'AbortError') {
        throw new Error('The server took too long to respond. Please try again.');
      }
      if (error instanceof TypeError) {
        throw new Error('Could not connect to the server. Check your connection and try again.');
      }
      throw error;
    } finally {
      window.clearTimeout(timeout);
    }
  };

  const val = (id) => $('#' + id)?.value ?? '';
  const setText = (selector, value) => {
    const element = $(selector);
    if (element) element.textContent = value;
  };

  const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[char]));

  const safeUrl = (value) => {
    const raw = String(value ?? '').trim();
    if (!raw || raw === '#') return '#';

    try {
      const parsed = new URL(raw, window.location.origin);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return escapeHtml(parsed.href);
      }
    } catch {
      return '#';
    }

    return '#';
  };

  const formatDate = (value) => {
    if (!value) return '—';

    try {
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return '—';

      return date.toLocaleString('en-GB', {
        timeZone: 'Asia/Riyadh',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true
      });
    } catch {
      return '—';
    }
  };

  const setButtonBusy = (button, busy, busyText = 'Saving...') => {
    if (!button) return () => {};

    const originalText = button.textContent;
    const wasDisabled = button.disabled;
    button.disabled = busy;
    button.classList.toggle('is-loading', busy);
    if (busy) button.textContent = busyText;

    return () => {
      button.disabled = wasDisabled;
      button.classList.remove('is-loading');
      // Preserve a deliberate label change made while the request was running.
      if (button.textContent === busyText) button.textContent = originalText;
    };
  };

  const showStatus = (selector, message, isError = false) => {
    const element = $(selector);
    if (!element) return;

    element.textContent = message;
    element.classList.toggle('error', isError);
    element.classList.toggle('success', !isError && Boolean(message));

    if (element._statusTimer) window.clearTimeout(element._statusTimer);
    if (message) {
      element._statusTimer = window.setTimeout(() => {
        element.textContent = '';
        element.classList.remove('error', 'success');
      }, 3500);
    }
  };

  const matchesSearch = (...values) => {
    const query = state.search.trim().toLocaleLowerCase();
    if (!query) return true;

    return values.some((value) =>
      String(value ?? '').toLocaleLowerCase().includes(query)
    );
  };

  // ------------------------------------------------------------
  // Navigation
  // ------------------------------------------------------------

  function activateSection(sectionName) {
    const target = $('#' + sectionName);
    if (!target) return;

    $$('.nav-item[data-section]').forEach((button) => {
      const active = button.dataset.section === sectionName;
      button.classList.toggle('active', active);
      if (active) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });

    $$('.section').forEach((section) => {
      section.classList.toggle('active', section.id === sectionName);
    });

    setText('#pageTitle', tabTitles[sectionName] || 'Control Room');

    if (sectionName === 'content') loadItems();
    if (sectionName === 'tickets') loadTickets();
    if (sectionName === 'youtubeStudio') loadYouTubeStudio();
  }

  $$('.nav-item[data-section]').forEach((button) => {
    button.addEventListener('click', () => activateSection(button.dataset.section));
  });

  // Supports the existing top-bar search field without requiring a new HTML ID.
  const searchInput =
    $('#globalSearch') ||
    $('#searchInput') ||
    $('#adminSearch') ||
    $('.topbar input[type="search"]') ||
    $('.topbar input[placeholder*="Search" i]') ||
    $('.topbar input[placeholder*="search" i]');

  if (searchInput) {
    searchInput.addEventListener('input', () => {
      state.search = searchInput.value || '';
      renderItems();
      renderTickets();
    });

    searchInput.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;

      const activeSection = $('.section.active')?.id;
      if (activeSection === 'content') renderItems();
      else if (activeSection === 'tickets') renderTickets();
    });
  }

  // ------------------------------------------------------------
  // Dashboard statistics and navigation badges
  // ------------------------------------------------------------

  function updateDashboardStats() {
    const publishedItems = state.items.filter((item) => Number(item.published) !== 0);
    const openTickets = state.tickets.filter((ticket) => ticket.status === 'open');
    const activeTickets = state.tickets.filter((ticket) => ticket.status !== 'closed');

    const contentBadge = $('#contentBadge');
    if (contentBadge) {
      contentBadge.textContent = String(state.items.length);
      contentBadge.style.display = state.items.length ? 'inline-flex' : 'none';
    }

    const ticketBadge = $('#ticketBadge');
    if (ticketBadge) {
      ticketBadge.textContent = String(openTickets.length);
      ticketBadge.style.display = openTickets.length ? 'inline-flex' : 'none';
    }

    setText('#dashboardTicketsCount', String(openTickets.length));
    setText('#dashboardVisitorsCount', Number(state.analytics.totalVisits || 0).toLocaleString());
    setText('#dashboardVisitorsToday', 'Today: ' + Number(state.analytics.todayVisits || 0).toLocaleString());
    renderActivity();

    // Update common stat targets when they exist in the supplied dashboard HTML.
    setText('#dashboardReleasesCount', String(state.items.filter((item) => item.kind === 'release').length));
    setText('#dashboardVisualsCount', String(state.items.filter((item) => item.kind === 'visual').length));
    setText('#dashboardOpenTicketsCount', String(activeTickets.length));

    const releasesStat = $('[data-stat="releases"]');
    const visualsStat = $('[data-stat="visuals"]');
    const ticketsStat = $('[data-stat="tickets"]');
    if (releasesStat) releasesStat.textContent = String(state.items.filter((item) => item.kind === 'release').length);
    if (visualsStat) visualsStat.textContent = String(state.items.filter((item) => item.kind === 'visual').length);
    if (ticketsStat) ticketsStat.textContent = String(openTickets.length);
  }

  function renderActivity() {
    const body=$('#activityList'); if(!body)return;
    const entries=[
      ...state.items.map(item=>({action:item.kind==='release'?'Release added':'Visual added',item:item.title||'Untitled',date:item.created_at,status:Number(item.published)?'Published':'Hidden',cls:Number(item.published)?'published':'pending'})),
      ...state.tickets.map(ticket=>({action:'Support ticket received',item:'#'+ticket.id+' — '+(ticket.subject||'Support'),date:ticket.created_at,status:ticket.status==='closed'?'Closed':ticket.status==='in_progress'?'In Progress':'Open',cls:ticket.status==='closed'?'published':'pending'}))
    ].sort((a,b)=>new Date(b.date||0)-new Date(a.date||0)).slice(0,8);
    if(!entries.length){body.innerHTML='<tr><td colspan="4">No activity yet.</td></tr>';return;}
    body.innerHTML=entries.map(e=>`<tr><td>${escapeHtml(e.action)}</td><td>${escapeHtml(e.item)}</td><td>${escapeHtml(formatDate(e.date))}</td><td><span class="status-pill ${e.cls}">${escapeHtml(e.status)}</span></td></tr>`).join('');
  }

  // ------------------------------------------------------------
  // Content editor
  // ------------------------------------------------------------

  const contentForm = $('#contentForm');
  const contentFormWrap = $('#contentFormWrap');
  const newItemButton = $('#addContentBtn');
  const cancelEditButton = $('#cancelEditBtn');

  function closeEditor() {
    if (contentForm) contentForm.reset();
    if (contentFormWrap) {
      contentFormWrap.classList.add('hidden');
      contentFormWrap.setAttribute('aria-hidden', 'true');
    }
    const heading = $('#contentFormTitle') || $('#contentFormWrap .panel-header h3');
    if (heading) heading.textContent = 'Add New Item';
    const saveButton = $('#contentSaveBtn') || $('#contentForm button[type="submit"]');
    if (saveButton) saveButton.textContent = 'Create Item';
    if (newItemButton) newItemButton.setAttribute('aria-expanded', 'false');
  }

  function openEditor(item = null) {
    if (!contentForm || !contentFormWrap) {
      console.error('Discography editor markup is incomplete.');
      return;
    }
    contentForm.reset();
    const fields = {
      itemId: item?.id ?? '',
      kind: item?.kind || 'release',
      title: item?.title || '',
      description: item?.description || '',
      fileUrl: item?.file_url || '',
      externalUrl: item?.external_url || '',
      artworkUrl: item?.artwork_url || '',
      sortOrder: item?.sort_order ?? 0
    };
    Object.entries(fields).forEach(([id, value]) => {
      const element = $('#' + id);
      if (element) element.value = value;
    });
    const published = $('#published');
    if (published) published.checked = item ? Number(item.published) !== 0 : true;
    const fileInput = $('#mediaFile');
    if (fileInput) fileInput.value = '';
    const artworkInput = $('#artworkFile');
    if (artworkInput) artworkInput.value = '';
    const artworkFallback = $('#artworkFileFallback');
    if (artworkFallback) artworkFallback.value = '';
    const visualFile = $('#visualImageFile');
    if (visualFile) visualFile.value = '';
    const currentImage = $('#visualCurrentImagePreview');
    if (currentImage) currentImage.dataset.url = item?.kind === 'visual' ? (item.artwork_url || item.file_url || '') : '';
    updateVisualCropPreview();
    const mode = $('#publishMode');
    if (mode) mode.value = item ? (item.external_url ? 'link' : 'file') : 'link';
    updatePublishMode();
    resetLinkPreview();

    const heading = $('#contentFormTitle') || $('#contentFormWrap .panel-header h3');
    if (heading) heading.textContent = item ? 'Edit Item' : 'Add New Item';
    const saveButton = $('#contentSaveBtn') || $('#contentForm button[type="submit"]');
    if (saveButton) saveButton.textContent = item ? 'Save Changes' : 'Create Item';
    contentFormWrap.classList.remove('hidden');
    contentFormWrap.setAttribute('aria-hidden', 'false');
    if (newItemButton) newItemButton.setAttribute('aria-expanded', 'true');
    contentFormWrap.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (!item) $('#title')?.focus({ preventScroll: true });
  }

  function updatePublishMode() {
    const isVisual = val('kind') === 'visual';
    const mode = val('publishMode') || 'link';
    const linkPanel = $('#linkPublishFields');
    const filePanel = $('#filePublishFields');
    const visualPanel = $('#visualImageFields');
    const methodField = $('#publishMode')?.closest('.input-group');
    if (visualPanel) visualPanel.hidden = !isVisual;
    if (methodField) methodField.hidden = isVisual;
    if (linkPanel) linkPanel.hidden = isVisual || mode !== 'link';
    if (filePanel) filePanel.hidden = isVisual || mode !== 'file';
    const audioInput = $('#mediaFile');
    const coverLink = $('#artworkFile');
    const coverFile = $('#artworkFileFallback');
    const visualFile = $('#visualImageFile');
    if (audioInput) audioInput.disabled = isVisual || mode !== 'file';
    if (coverLink) coverLink.disabled = isVisual || mode !== 'link';
    if (coverFile) coverFile.disabled = isVisual || mode !== 'file';
    if (visualFile) visualFile.disabled = !isVisual;
  }

  function resetLinkPreview() {
    const preview = $('#linkPreview');
    if (preview) preview.hidden = true;
    const status = $('#linkPreviewStatus');
    if (status) status.textContent = '';
  }

  $('#publishMode')?.addEventListener('change', updatePublishMode);
  $('#kind')?.addEventListener('change', updatePublishMode);
  $('#visualImageFile')?.addEventListener('change', updateVisualCropPreview);
  $('#visualImagePreset')?.addEventListener('change', drawVisualCrop);
  $('#visualCropZoom')?.addEventListener('input', (event) => { visualCropZoom = Number(event.target.value) || 1; drawVisualCrop(); });
  $('#visualCropReset')?.addEventListener('click', () => {
    visualCropCenter = { x: 0.5, y: 0.5 }; visualCropZoom = 1;
    const zoom = $('#visualCropZoom'); if (zoom) zoom.value = '1';
    drawVisualCrop();
  });
  const cropCanvas = $('#visualCropCanvas');
  cropCanvas?.addEventListener('pointerdown', (event) => {
    if (!visualCropBitmap) return;
    cropCanvas.setPointerCapture(event.pointerId);
    visualCropDrag = { x: event.clientX, y: event.clientY, center: { ...visualCropCenter } };
  });
  cropCanvas?.addEventListener('pointermove', (event) => {
    if (!visualCropDrag || !visualCropBitmap) return;
    const config = VISUAL_PRESETS[val('visualImagePreset')] || VISUAL_PRESETS.landscape;
    const crop = cropGeometry(visualCropBitmap, config);
    const rect = cropCanvas.getBoundingClientRect();
    visualCropCenter = {
      x: Math.min(1, Math.max(0, visualCropDrag.center.x - (event.clientX - visualCropDrag.x) * crop.sw / rect.width / visualCropBitmap.width)),
      y: Math.min(1, Math.max(0, visualCropDrag.center.y - (event.clientY - visualCropDrag.y) * crop.sh / rect.height / visualCropBitmap.height))
    };
    drawVisualCrop();
  });
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(type => cropCanvas?.addEventListener(type, () => { visualCropDrag = null; }));

  async function fetchLinkPreview() {
    const url = val('externalUrl').trim();
    if (!url) throw new Error('Paste a platform link first.');
    const button = $('#fetchLinkPreviewBtn');
    const restore = setButtonBusy(button, true, 'Fetching...');
    const status = $('#linkPreviewStatus');
    if (status) status.textContent = 'Reading platform details…';
    try {
      const result = await request('/api/media/preview?url=' + encodeURIComponent(url));
      if (!result || result.ok === false) throw new Error(result?.error || 'Could not read this link.');
      const title = String(result.title || '').trim();
      const thumbnail = String(result.thumbnail || '').trim();
      if (result.canonical_url && result.canonical_url !== url) $('#externalUrl').value = result.canonical_url;
      if (title && !val('title').trim()) $('#title').value = title;
      if (thumbnail && !val('artworkUrl').trim()) $('#artworkUrl').value = thumbnail;
      const preview = $('#linkPreview');
      const image = $('#linkPreviewImage');
      if (preview && image && thumbnail) {
        image.src = thumbnail;
        image.hidden = false;
        preview.hidden = false;
      } else if (preview) preview.hidden = true;
      setText('#linkPreviewTitle', title || 'Platform link detected');
      setText('#linkPreviewProvider', result.provider || 'Media platform');
      if (status) status.textContent = thumbnail ? 'Title and cover detected.' : 'Link detected. Add a cover if you want one.';
      return result;
    } finally { restore(); }
  }

  $('#fetchLinkPreviewBtn')?.addEventListener('click', async () => {
    try { await fetchLinkPreview(); }
    catch (error) { const status = $('#linkPreviewStatus'); if (status) status.textContent = error.message || 'Could not fetch link details.'; }
  });

  $('#externalUrl')?.addEventListener('change', async () => {
    if (val('publishMode') !== 'link' || !val('externalUrl').trim()) return;
    try { await fetchLinkPreview(); }
    catch (error) { const status = $('#linkPreviewStatus'); if (status) status.textContent = error.message || 'Add the cover manually if preview is unavailable.'; }
  });

  const VISUAL_PRESETS = {
    landscape: { width: 1920, height: 1080, ratio: 16 / 9, label: '1920 × 1080' },
    story: { width: 1080, height: 1920, ratio: 9 / 16, label: '1080 × 1920' },
    portrait: { width: 1080, height: 1350, ratio: 4 / 5, label: '1080 × 1350' },
    square: { width: 1080, height: 1080, ratio: 1, label: '1080 × 1080' }
  };
  let visualCropBitmap = null;
  let visualCropCenter = { x: 0.5, y: 0.5 };
  let visualCropZoom = 1;
  let visualCropDrag = null;

  function cropGeometry(bitmap, config, zoom = visualCropZoom, center = visualCropCenter) {
    const baseW = bitmap.width / bitmap.height > config.ratio ? bitmap.height * config.ratio : bitmap.width;
    const baseH = baseW / config.ratio;
    const width = baseW / zoom, height = baseH / zoom;
    const cx = Math.min(bitmap.width - width / 2, Math.max(width / 2, center.x * bitmap.width));
    const cy = Math.min(bitmap.height - height / 2, Math.max(height / 2, center.y * bitmap.height));
    return { sx: cx - width / 2, sy: cy - height / 2, sw: width, sh: height };
  }

  function drawVisualCrop() {
    const canvas = $('#visualCropCanvas');
    if (!canvas || !visualCropBitmap) return;
    const config = VISUAL_PRESETS[val('visualImagePreset')] || VISUAL_PRESETS.landscape;
    const width = 720, height = Math.round(width / config.ratio);
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    const preview = $('#visualCropPreview');
    if (preview) preview.style.aspectRatio = String(config.ratio);
    const ctx = canvas.getContext('2d');
    const crop = cropGeometry(visualCropBitmap, config);
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(visualCropBitmap, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, width, height);
    const dimensions = $('#visualCropDimensions');
    if (dimensions) dimensions.textContent = 'Output: ' + config.label + ' · Drag to reposition';
  }

  async function updateVisualCropPreview() {
    const file = $('#visualImageFile')?.files?.[0];
    const preview = $('#visualCropPreview');
    const currentWrap = $('#visualCurrentImage');
    if (file) {
      if (visualCropBitmap?.close) visualCropBitmap.close();
      visualCropBitmap = await createImageBitmap(file);
      visualCropCenter = { x: 0.5, y: 0.5 }; visualCropZoom = 1;
      const zoom = $('#visualCropZoom'); if (zoom) zoom.value = '1';
      if (preview) preview.hidden = false;
      if (currentWrap) currentWrap.hidden = true;
      drawVisualCrop();
    } else {
      if (visualCropBitmap?.close) visualCropBitmap.close();
      visualCropBitmap = null;
      if (preview) preview.hidden = true;
      const currentUrl = $('#visualCurrentImagePreview')?.dataset.url || '';
      if (currentWrap) currentWrap.hidden = !currentUrl;
      const currentImg = $('#visualCurrentImagePreview');
      if (currentImg && currentUrl) currentImg.src = currentUrl;
      const dimensions = $('#visualCropDimensions');
      if (dimensions) dimensions.textContent = 'Choose a new image to crop and replace the current one.';
    }
  }

  async function prepareVisualImage(file) {
    if (!file || !visualCropBitmap) return file;
    const config = VISUAL_PRESETS[val('visualImagePreset')] || VISUAL_PRESETS.landscape;
    const crop = cropGeometry(visualCropBitmap, config);
    const canvas = document.createElement('canvas');
    canvas.width = config.width; canvas.height = config.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Could not prepare the image. Try another image file.');
    context.drawImage(visualCropBitmap, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, config.width, config.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', 0.92));
    if (!blob) throw new Error('Could not create the cropped image.');
    const base = (file.name || 'visual').replace(/\.[^.]+$/, '');
    return new File([blob], base + '-cropped.webp', { type: 'image/webp', lastModified: Date.now() });
  }

  async function uploadAdminMedia(file) {
    if (!file) return '';
    const formData = new FormData();
    formData.append('file', file);
    const result = await request('/api/admin/upload', { method: 'POST', body: formData });
    if (!result.url) throw new Error('Upload failed: the server returned no file URL.');
    return result.url;
  }

  if (newItemButton) {
    newItemButton.type = 'button';
    newItemButton.setAttribute('aria-controls', 'contentFormWrap');
    newItemButton.setAttribute('aria-expanded', 'false');
    newItemButton.addEventListener('click', (event) => {
      event.preventDefault();
      openEditor(null);
    });
  }

  if (cancelEditButton) {
    cancelEditButton.addEventListener('click', closeEditor);
  }

  $$('#content .btn-filter').forEach((button) => {
    button.addEventListener('click', () => {
      $$('#content .btn-filter').forEach((filterButton) => {
        filterButton.classList.toggle('active', filterButton === button);
      });

      const label = button.textContent.trim().toLowerCase();
      state.contentFilter =
        label.includes('music') ? 'release' :
        label === 'visuals' ? 'visual' : 'all';

      renderItems();
    });
  });

  let itemsLoadPromise = null;
  async function loadItems(force = false) {
    if (itemsLoadPromise && !force) return itemsLoadPromise;
    const container = $('#contentList');
    if (container && !state.items.length) {
      container.innerHTML = '<div class="empty-state"><p>Loading content...</p></div>';
    }
    state.loadingItems = true;
    const currentPromise = (async () => {
      try {
        const data = await request('/api/admin/content');
        state.items = Array.isArray(data.content) ? data.content : [];
        updateDashboardStats();
        renderItems();
        renderFeaturedReleaseOptions();
        return state.items;
      } catch (error) {
        if (container) {
          container.innerHTML = `<div class="empty-state"><p>${escapeHtml(error.message || 'Failed to load content.')}</p><button class="btn btn-ghost" type="button" id="retryContentBtn">Try again</button></div>`;
          $('#retryContentBtn')?.addEventListener('click', () => loadItems(true), { once: true });
        }
        throw error;
      }
    })();
    itemsLoadPromise = currentPromise;
    try {
      return await currentPromise;
    } finally {
      if (itemsLoadPromise === currentPromise) itemsLoadPromise = null;
      state.loadingItems = false;
    }
  }

  function renderFeaturedReleaseOptions() {
    const select = $('#featured_content_id');
    if (!select) return;
    const selected = select.dataset.savedValue || select.value;
    const releases = state.items
      .filter((item) => item.kind === 'release' && Number(item.published) === 1)
      .sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0));
    // Settings and Discography load independently; retain the saved ID until releases arrive.
    if (!releases.length && selected) {
      select.dataset.savedValue = selected;
      return;
    }
    select.innerHTML = '<option value="">Automatically use the first published release</option>' +
      releases.map((item) => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.title || 'Untitled release')}</option>`).join('');
    if (releases.some((item) => String(item.id) === selected)) select.value = selected;
    delete select.dataset.savedValue;
  }

  function getVisibleItems() {
    let items = [...state.items];
    if (state.contentFilter !== 'all') items = items.filter(item => item.kind === state.contentFilter);
    if (state.visibilityFilter === 'published') items = items.filter(item => Number(item.published) === 1);
    if (state.visibilityFilter === 'hidden') items = items.filter(item => Number(item.published) !== 1);
    items = items.filter(item => matchesSearch(item.title, item.description, item.kind, item.external_url, item.file_url, item.artwork_url));
    const sorters = {
      newest: (a,b) => new Date(b.created_at || 0) - new Date(a.created_at || 0),
      oldest: (a,b) => new Date(a.created_at || 0) - new Date(b.created_at || 0),
      title: (a,b) => String(a.title || '').localeCompare(String(b.title || ''), undefined, { sensitivity: 'base' }),
      order: (a,b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0)
    };
    return items.sort(sorters[state.sortMode] || sorters.newest);
  }

  function updateBulkBar(visible = getVisibleItems()) {
    const bar = $('#contentBulkBar');
    const count = $('#contentSelectionCount');
    const selectAll = $('#contentSelectAll');
    const selectedVisible = visible.filter(item => state.selectedItems.has(String(item.id)));
    if (bar) bar.hidden = !state.selectedItems.size;
    if (count) count.textContent = selectedVisible.length + ' selected';
    if (selectAll) {
      selectAll.checked = visible.length > 0 && selectedVisible.length === visible.length;
      selectAll.indeterminate = selectedVisible.length > 0 && selectedVisible.length < visible.length;
    }
  }

  function renderItems() {
    const container = $('#contentList');
    if (!container) return;
    const filtered = getVisibleItems();
    if (!filtered.length) {
      const message = state.search ? 'No content matches your search.' : 'No content found. Click "Add New" to get started.';
      container.innerHTML = '<div class="empty-state"><p>' + escapeHtml(message) + '</p></div>';
      updateBulkBar(filtered);
      return;
    }
    container.innerHTML = filtered.map(item => {
      const id = escapeHtml(item.id);
      const title = escapeHtml(item.title || 'Untitled');
      const kind = item.kind === 'release' ? 'Music' : 'Visual';
      const published = Number(item.published) === 1;
      const mediaValue = item.kind === 'visual' ? (item.artwork_url || item.file_url) : (item.file_url || item.external_url || item.artwork_url);
      const media = safeUrl(mediaValue);
      const checked = state.selectedItems.has(String(item.id)) ? 'checked' : '';
      const image = item.artwork_url || (item.kind === 'visual' ? item.file_url : '');
      return `
        <article class="item-card ${checked ? 'is-selected' : ''}" data-item-card="${id}">
          <label class="item-select"><input type="checkbox" data-select-item="${id}" ${checked} aria-label="Select ${title}"></label>
          ${image ? `<div class="item-artwork"><img src="${safeUrl(image)}" alt="" loading="lazy"></div>` : ''}
          <div class="item-header"><div><span class="badge">${kind}</span><h3>${title}</h3></div>
          <span class="status-pill ${published ? 'published' : 'pending'}">${published ? 'Published' : 'Hidden draft'}</span></div>
          <p>${escapeHtml(item.description || 'No description')}</p>
          <div class="item-meta"><small>Order: ${Number(item.sort_order) || 0} · ID: ${id}</small>
            <a href="${media}" target="_blank" rel="noopener noreferrer" ${media === '#' ? 'aria-disabled="true" tabindex="-1"' : ''}>Preview ↗</a>
            <button class="btn btn-ghost" type="button" data-edit="${id}">Edit</button>
            <button class="btn btn-ghost danger" type="button" data-delete="${id}">Delete</button>
          </div>
        </article>`;
    }).join('');
    updateBulkBar(filtered);
  }

  // Delegated actions remain attached while cards are re-rendered.
  const contentList = $('#contentList');
  if (contentList) {
    contentList.addEventListener('change', event => {
      const checkbox = event.target.closest('[data-select-item]');
      if (!checkbox) return;
      if (checkbox.checked) state.selectedItems.add(checkbox.dataset.selectItem);
      else state.selectedItems.delete(checkbox.dataset.selectItem);
      renderItems();
    });
    contentList.addEventListener('click', async (event) => {
      const target = event.target instanceof Element ? event.target : event.target?.parentElement;
      const editButton = target?.closest('[data-edit]');
      const deleteButton = target?.closest('[data-delete]');
      if (editButton) {
        event.preventDefault();
        const item = state.items.find((entry) => String(entry.id) === String(editButton.dataset.edit));
        if (!item) {
          window.alert('This item is no longer in the list. Refreshing content...');
          await loadItems(true);
          return;
        }
        openEditor(item);
        return;
      }
      if (deleteButton) {
        event.preventDefault();
        const id = deleteButton.dataset.delete;
        if (!id || deleteButton.disabled) return;
        if (!window.confirm('Delete this item permanently?')) return;
        const restoreButton = setButtonBusy(deleteButton, true, 'Deleting...');
        try {
          await request(`/api/admin/content/${encodeURIComponent(id)}`, { method: 'DELETE' });
          state.items = state.items.filter((item) => String(item.id) !== String(id));
          updateDashboardStats();
          renderItems();
          renderFeaturedReleaseOptions();
          if (String(val('itemId')) === String(id)) closeEditor();
          showStatus('#contentStatus', 'Item deleted successfully.');
        } catch (error) {
          window.alert(error.message || 'Could not delete this item.');
          restoreButton();
        }
      }
    });
  }

  if (contentForm) {
    contentForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (contentForm.dataset.submitting === '1') return;
      const saveButton = $('#contentSaveBtn') || $('#contentForm button[type="submit"]');
      const restoreButton = setButtonBusy(saveButton, true, 'Publishing...');
      contentForm.dataset.submitting = '1';
      try {
        const id = val('itemId').trim();
        const kind = val('kind');
        const title = val('title').trim();
        const mode = val('publishMode') || 'link';
        if (!['release', 'visual'].includes(kind)) throw new Error('Choose a valid content type.');
        if (!title) throw new Error('Add a song or content title first.');
        if (!['link', 'file'].includes(mode)) throw new Error('Choose a publishing method.');
        const payload = {
          kind, title, description: val('description').trim(),
          file_url: '', external_url: '', artwork_url: '',
          sort_order: Number(val('sortOrder')) || 0,
          published: $('#published')?.checked ? 1 : 0
        };
        const existingItem = id ? state.items.find((item) => String(item.id) === String(id)) : null;
        if (kind === 'visual') {
          const imageFile = $('#visualImageFile')?.files?.[0];
          const preparedImage = imageFile ? await prepareVisualImage(imageFile) : null;
          const imageUrl = await uploadAdminMedia(preparedImage);
          payload.artwork_url = imageUrl || existingItem?.artwork_url || existingItem?.file_url || '';
          if (!payload.artwork_url) throw new Error('Choose an image file first.');
          payload.file_url = '';
          payload.external_url = '';
        } else if (mode === 'link') {
          const link = val('externalUrl').trim();
          if (!link) throw new Error('Paste the platform link first.');
          payload.external_url = link;
          if (!val('artworkUrl').trim()) { try { await fetchLinkPreview(); } catch {} }
          payload.artwork_url = val('artworkUrl').trim();
          const customCover = $('#artworkFile')?.files?.[0];
          if (customCover) payload.artwork_url = await uploadAdminMedia(customCover);
        } else {
          const audioFile = $('#mediaFile')?.files?.[0];
          const audioUrl = await uploadAdminMedia(audioFile);
          payload.file_url = audioUrl || val('fileUrl').trim();
          if (!payload.file_url) throw new Error('Choose an audio file or paste an existing audio URL.');
          const coverFile = $('#artworkFileFallback')?.files?.[0];
          const coverUrl = await uploadAdminMedia(coverFile);
          payload.artwork_url = coverUrl || existingItem?.artwork_url || '';
        }
        const result = id
          ? await request('/api/admin/content/' + encodeURIComponent(id), { method: 'PUT', body: JSON.stringify(payload) })
          : await request('/api/admin/content', { method: 'POST', body: JSON.stringify(payload) });
        if (result?.ok === false) throw new Error(result.error || 'The server did not save this item.');
        closeEditor();
        await loadItems(true);
        showStatus('#contentStatus', id ? 'Changes saved successfully.' : 'Published successfully.');
      } catch (error) {
        window.alert(error.message || 'Could not publish this item.');
      } finally {
        delete contentForm.dataset.submitting;
        restoreButton();
      }
    });
  }

  $('#contentVisibilityFilter')?.addEventListener('change', event => {
    state.visibilityFilter = event.target.value;
    renderItems();
  });
  $('#contentSort')?.addEventListener('change', event => {
    state.sortMode = event.target.value;
    renderItems();
  });
  $('#refreshContentBtn')?.addEventListener('click', () => loadItems(true));
  $('#contentSelectAll')?.addEventListener('change', event => {
    getVisibleItems().forEach(item => event.target.checked ? state.selectedItems.add(String(item.id)) : state.selectedItems.delete(String(item.id)));
    renderItems();
  });
  $('#contentBulkBar')?.addEventListener('click', async event => {
    const button = event.target.closest('[data-bulk-action]');
    if (!button) return;
    const action = button.dataset.bulkAction;
    if (action === 'clear') { state.selectedItems.clear(); renderItems(); return; }
    const ids = [...state.selectedItems].filter(id => state.items.some(item => String(item.id) === id));
    if (!ids.length) return;
    if (action === 'delete' && !window.confirm('Permanently delete ' + ids.length + ' selected item(s)? This cannot be undone.')) return;
    const restore = setButtonBusy(button, true, 'Working...');
    const failures = [];
    try {
      for (const id of ids) {
        try {
          if (action === 'delete') {
            await request('/api/admin/content/' + encodeURIComponent(id), { method: 'DELETE' });
            state.items = state.items.filter(item => String(item.id) !== id);
          } else {
            const item = state.items.find(entry => String(entry.id) === id);
            if (!item) continue;
            const payload = {
              kind: item.kind, title: item.title, description: item.description || '',
              file_url: item.file_url || '', external_url: item.external_url || '',
              artwork_url: item.artwork_url || '', sort_order: Number(item.sort_order) || 0,
              published: action === 'publish' ? 1 : 0
            };
            await request('/api/admin/content/' + encodeURIComponent(id), { method: 'PUT', body: JSON.stringify(payload) });
            item.published = payload.published;
          }
          state.selectedItems.delete(id);
        } catch (error) { failures.push({ id, error: error.message }); }
      }
      updateDashboardStats(); renderItems(); renderFeaturedReleaseOptions();
      showStatus('#contentStatus', failures.length ? 'Completed with ' + failures.length + ' error(s). Refresh and review failed items.' : 'Bulk action completed.');
    } finally { restore(); }
  });

  document.addEventListener('keydown', event => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault(); searchInput?.focus();
    }
    if (event.key === 'Escape' && state.selectedItems.size) {
      state.selectedItems.clear(); renderItems();
    }
  });

  // ------------------------------------------------------------
  // YouTube Studio — channel intelligence and website controls
  // ------------------------------------------------------------

  const youtubeStudioState = { data: null, feed: 'latest', loading: false, search: '', sort: 'default' };
  const formatCompact = value => {
    const number = Number(value || 0);
    if (!Number.isFinite(number)) return '0';
    return new Intl.NumberFormat('en', { notation: number >= 1000 ? 'compact' : 'standard', maximumFractionDigits: 1 }).format(number);
  };

  function renderYouTubeStudio() {
    const data = youtubeStudioState.data;
    if (!data) return;
    const latest = Array.isArray(data.latest) ? data.latest : [];
    const popular = Array.isArray(data.popular) ? data.popular : [];
    let selected = [...(youtubeStudioState.feed === 'popular' ? popular : latest)];
    const query = youtubeStudioState.search.trim().toLocaleLowerCase();
    if (query) selected = selected.filter(video => String(video.title || '').toLocaleLowerCase().includes(query));
    if (youtubeStudioState.sort === 'views') selected.sort((a,b) => Number(b.views || 0) - Number(a.views || 0));
    if (youtubeStudioState.sort === 'newest') selected.sort((a,b) => Date.parse(b.publishedAt || 0) - Date.parse(a.publishedAt || 0));
    if (youtubeStudioState.sort === 'title') selected.sort((a,b) => String(a.title || '').localeCompare(String(b.title || '')));
    const top = [...popular].sort((a,b) => Number(b.views || 0) - Number(a.views || 0))[0];
    setText('#ytChannelName', data.channelTitle || 'Channel connected');
    setText('#ytChannelStatus', data.enabled ? 'Channel feed connected' : 'Channel connection needs attention');
    setText('#ytLatestCount', String(latest.length));
    setText('#ytTopViews', top ? formatCompact(top.views) : '—');
    setText('#ytTopTitle', top?.title || 'No video data returned');
    setText('#ytFeedStatus', data.enabled ? 'Connected' : 'Unavailable');
    setText('#ytFeedMessage', data.error || (data.enabled ? 'YouTube Data API response received' : 'Check channel URL and API configuration'));
    const channelLink = safeUrl(data.channelUrl || val('ytStudioChannel') || 'https://youtube.com');
    const open = $('#youtubeStudioOpenChannel');
    if (open) open.href = channelLink === '#' ? 'https://youtube.com' : channelLink;
    const list = $('#youtubeStudioVideos');
    if (!list) return;
    if (!selected.length) {
      list.innerHTML = `<div class="studio-empty">${escapeHtml(data.error || 'No videos were returned for this feed.')}</div>`;
      return;
    }
    list.innerHTML = selected.map((video,index) => {
      const link = safeUrl(video.url);
      const thumb = safeUrl(video.thumbnail);
      return `<article class="studio-video"><span class="studio-video-rank">${String(index+1).padStart(2,'0')}</span><img src="${thumb}" alt="" loading="lazy"><div class="studio-video-copy"><b>${escapeHtml(video.title || 'Untitled video')}</b><small>${video.publishedAt ? formatDate(video.publishedAt) : 'YouTube upload'}${video.views !== undefined ? ' · ' + formatCompact(video.views) + ' views' : ''}</small></div><div class="studio-video-actions"><button type="button" class="btn btn-ghost" data-yt-copy="${escapeHtml(video.url || '')}">Copy link</button><a class="btn btn-ghost" href="${link}" target="_blank" rel="noopener noreferrer" ${link === '#' ? 'aria-disabled="true"' : ''}>Open ↗</a></div></article>`;
    }).join('');
  }

  async function loadYouTubeStudio() {
    if (youtubeStudioState.loading) return;
    youtubeStudioState.loading = true;
    const button = $('#youtubeStudioRefresh');
    const restore = setButtonBusy(button, true, 'Refreshing...');
    try {
      const data = await request('/api/youtube');
      youtubeStudioState.data = data;
      renderYouTubeStudio();
      if (!data.enabled) showStatus('#youtubeStudioStatus', data.error || 'YouTube feed is not available.', true);
    } catch (error) {
      showStatus('#youtubeStudioStatus', error.message || 'Could not load YouTube data.', true);
      const list = $('#youtubeStudioVideos');
      if (list) list.innerHTML = `<div class="studio-empty">${escapeHtml(error.message || 'YouTube data unavailable.')}</div>`;
    } finally {
      youtubeStudioState.loading = false;
      restore();
    }
  }

  $('#youtubeStudioRefresh')?.addEventListener('click', loadYouTubeStudio);
  $('#youtubeStudioSearch')?.addEventListener('input', event => { youtubeStudioState.search = event.currentTarget.value || ''; renderYouTubeStudio(); });
  $('#youtubeStudioSort')?.addEventListener('change', event => { youtubeStudioState.sort = event.currentTarget.value || 'default'; renderYouTubeStudio(); });
  $('#youtubeStudioExport')?.addEventListener('click', () => {
    const data = youtubeStudioState.data;
    if (!data) return showStatus('#youtubeStudioStatus', 'Load channel data before exporting.', true);
    const videos = youtubeStudioState.feed === 'popular' ? (data.popular || []) : (data.latest || []);
    const quote = value => '"' + String(value ?? '').replace(/"/g, '""') + '"';
    const rows = [['Title','URL','Published','Views'], ...videos.map(video => [video.title,video.url,video.publishedAt,video.views ?? ''])];
    const csv = '\\uFEFF' + rows.map(row => row.map(quote).join(',')).join('\\r\\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'luka-youtube-' + youtubeStudioState.feed + '.csv';
    document.body.appendChild(anchor); anchor.click(); anchor.remove(); URL.revokeObjectURL(url);
    showStatus('#youtubeStudioStatus', 'Video list exported.');
  });
  $('#youtubeStudio [data-yt-feed]').forEach(button => button.addEventListener('click', () => {
    youtubeStudioState.feed = button.dataset.ytFeed;
    $('#youtubeStudio [data-yt-feed]').forEach(tab => tab.classList.toggle('active', tab === button));
    renderYouTubeStudio();
  }));
  $('#youtubeStudioVideos')?.addEventListener('click', async event => {
    const button = event.target.closest('[data-yt-copy]');
    if (!button) return;
    try {
      await navigator.clipboard.writeText(button.dataset.ytCopy || '');
      showStatus('#youtubeStudioStatus', 'Video link copied.');
    } catch {
      showStatus('#youtubeStudioStatus', 'Clipboard access is unavailable in this browser.', true);
    }
  });
  $('#youtubeStudioForm')?.addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const restore = setButtonBusy(form.querySelector('button[type="submit"]'), true, 'Saving...');
    try {
      await request('/api/admin/settings', { method: 'PUT', body: JSON.stringify({
        youtube: $('#ytStudioChannel')?.value.trim() || '',
        youtube_title: $('#ytStudioTitle')?.value.trim() || '',
        youtube_desc: $('#ytStudioDescription')?.value.trim() || '',
        youtube_enabled: $('#ytStudioEnabled')?.checked ? '1' : '0'
      }) });
      if (state.settingsCache) Object.assign(state.settingsCache, { youtube: $('#ytStudioChannel')?.value.trim() || '', youtube_title: $('#ytStudioTitle')?.value.trim() || '', youtube_desc: $('#ytStudioDescription')?.value.trim() || '', youtube_enabled: $('#ytStudioEnabled')?.checked ? '1' : '0' });
      showStatus('#youtubeStudioStatus', 'Channel settings saved.');
      await loadYouTubeStudio();
    } catch (error) {
      showStatus('#youtubeStudioStatus', error.message || 'Could not save channel settings.', true);
    } finally { restore(); }
  });

  // ------------------------------------------------------------
  // Settings and site pages
  // ------------------------------------------------------------

  async function loadSettings() {
    try {
      const data = await request('/api/admin/settings');
      const settings = data.settings || {};
      state.settingsCache = settings;
      if ($('#ytStudioChannel')) $('#ytStudioChannel').value = settings.youtube || '';
      if ($('#ytStudioTitle')) $('#ytStudioTitle').value = settings.youtube_title || '';
      if ($('#ytStudioDescription')) $('#ytStudioDescription').value = settings.youtube_desc || '';
      if ($('#ytStudioEnabled')) $('#ytStudioEnabled').checked = settings.youtube_enabled !== '0' && settings.youtube_enabled !== 'false';

      const keys = [
        'artist_name', 'artist_bio', 'youtube', 'instagram', 'x',
        'apple_music', 'spotify', 'hero_subtitle', 'hero_title_1',
        'hero_title_2', 'hero_desc', 'hero_btn', 'music_title', 'music_desc',
        'music_section_title', 'music_enabled', 'featured_content_id', 'track_label', 'music_link_text', 'music_link_url',
        'visuals_title', 'visuals_desc', 'youtube_title', 'youtube_desc', 'youtube_enabled',
        'streaming_title', 'streaming_desc', 'spotify_enabled', 'apple_music_enabled', 'spotify_desc', 'apple_music_desc',
        'support_title', 'support_desc', 'support_enabled', 'footer_text'
      ];

      keys.forEach((key) => {
        const element = $('#' + key);
        if (element && settings[key] !== undefined && settings[key] !== null) {
          if (element.type === 'checkbox') element.checked = settings[key] !== '0' && settings[key] !== 'false';
          else if (element.tagName === 'SELECT') element.dataset.savedValue = settings[key];
          else element.value = settings[key];
        }
      });
      renderFeaturedReleaseOptions();
    } catch (error) {
      console.error('Failed to load settings:', error);
      showStatus('#settingsStatus', 'Could not load settings.', true);
    }
  }

  const settingsForm = $('#settingsForm');
  if (settingsForm) {
    settingsForm.addEventListener('submit', async (event) => {
      event.preventDefault();

      const button = settingsForm.querySelector('button[type="submit"]');
      const restoreButton = setButtonBusy(button, true, 'Saving...');
      const body = {};

      [
        'artist_name', 'artist_bio', 'youtube', 'instagram',
        'x', 'apple_music', 'spotify'
      ].forEach((key) => {
        const element = $('#' + key);
        if (element) body[key] = element.type === 'checkbox' ? (element.checked ? '1' : '0') : element.value.trim();
      });

      try {
        await request('/api/admin/settings', {
          method: 'PUT',
          body: JSON.stringify(body)
        });
        showStatus('#settingsStatus', 'Saved ✓');
      } catch (error) {
        window.alert(error.message || 'Could not save profile settings.');
        showStatus('#settingsStatus', 'Save failed.', true);
      } finally {
        restoreButton();
      }
    });
  }

  const pagesForm = $('#pagesForm');
  if (pagesForm) {
    pagesForm.addEventListener('submit', async (event) => {
      event.preventDefault();

      const button = pagesForm.querySelector('button[type="submit"]');
      const restoreButton = setButtonBusy(button, true, 'Saving...');
      const body = {};

      [
        'hero_subtitle', 'hero_title_1', 'hero_title_2', 'hero_desc', 'hero_btn',
        'music_title', 'music_desc', 'music_section_title', 'music_enabled', 'featured_content_id', 'track_label', 'music_link_text', 'music_link_url', 'visuals_title', 'visuals_desc',
        'youtube_title', 'youtube_desc', 'youtube_enabled', 'streaming_title', 'streaming_desc',
        'spotify_enabled', 'apple_music_enabled', 'spotify_desc', 'apple_music_desc',
        'support_title', 'support_desc', 'support_enabled', 'footer_text'
      ].forEach((key) => {
        const element = $('#' + key);
        if (element) body[key] = element.type === 'checkbox' ? (element.checked ? '1' : '0') : element.value.trim();
      });

      try {
        await request('/api/admin/settings', {
          method: 'PUT',
          body: JSON.stringify(body)
        });
        showStatus('#pagesStatus', 'Saved ✓');
      } catch (error) {
        window.alert(error.message || 'Could not save page settings.');
        showStatus('#pagesStatus', 'Save failed.', true);
      } finally {
        restoreButton();
      }
    });
  }

  // ------------------------------------------------------------
  // Support tickets
  // ------------------------------------------------------------

  $$('#tickets .btn-filter').forEach((button) => {
    button.addEventListener('click', () => {
      $$('#tickets .btn-filter').forEach((filterButton) => {
        filterButton.classList.toggle('active', filterButton === button);
      });

      const label = button.textContent.trim().toLowerCase();
      if (label === 'open') state.ticketFilter = 'open';
      else if (label.includes('progress')) state.ticketFilter = 'in_progress';
      else if (label === 'closed') state.ticketFilter = 'closed';
      else state.ticketFilter = 'all';

      renderTickets();
    });
  });

  async function loadTickets() {
    if (state.loadingTickets) return;
    state.loadingTickets = true;

    const list = $('#ticketsList');
    if (list && !state.tickets.length) {
      list.innerHTML = '<div class="empty-state"><p>Loading tickets...</p></div>';
    }

    const refreshButton = $('#refreshTicketsBtn');
    const restoreButton = refreshButton
      ? setButtonBusy(refreshButton, true, 'Refreshing...')
      : () => {};

    try {
      const data = await request('/api/admin/tickets');
      state.tickets = Array.isArray(data.tickets) ? data.tickets : [];
      updateDashboardStats();
      renderTickets();
    } catch (error) {
      if (list) {
        list.innerHTML = `<div class="empty-state"><p>${escapeHtml(error.message || 'Failed to load tickets.')}</p></div>`;
      }
    } finally {
      state.loadingTickets = false;
      restoreButton();
    }
  }

  function renderTickets() {
    const list = $('#ticketsList');
    if (!list) return;

    let filtered = state.tickets;

    if (state.ticketFilter !== 'all') {
      filtered = filtered.filter((ticket) => ticket.status === state.ticketFilter);
    }

    filtered = filtered.filter((ticket) =>
      matchesSearch(
        ticket.id,
        ticket.name,
        ticket.email,
        ticket.subject,
        ticket.message,
        ticket.status
      )
    );

    if (!filtered.length) {
      const message = state.search
        ? 'No tickets match your search.'
        : 'No tickets found.';

      list.innerHTML = `
        <div class="empty-state">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
            stroke-width="1.5" width="48" height="48" aria-hidden="true">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
          </svg>
          <p>${escapeHtml(message)}</p>
        </div>`;
      return;
    }

    const statusLabels = {
      open: 'Open',
      in_progress: 'In Progress',
      closed: 'Closed'
    };

    const subjectLabels = {
      collab: 'Collaboration',
      inquiry: 'Inquiry',
      issue: 'Technical Issue'
    };

    list.innerHTML = filtered.map((ticket) => {
      const id = escapeHtml(ticket.id);
      const status = String(ticket.status || 'open');
      const safeStatusClass = /^[a-z_-]+$/i.test(status) ? status : 'open';
      const subject = subjectLabels[ticket.subject] || ticket.subject || 'General';

      return `
        <article class="ticket-card ${status === 'open' ? 'unread' : ''}" data-id="${id}">
          <div class="ticket-head">
            <div class="ticket-meta">
              <strong>#${id} — ${escapeHtml(ticket.name)}</strong>
              <small>${escapeHtml(ticket.email)} · ${formatDate(ticket.created_at)}</small>
              <span class="ticket-subject-badge">${escapeHtml(subject)}</span>
            </div>
            <span class="status-pill ${safeStatusClass}">
              ${escapeHtml(statusLabels[status] || status)}
            </span>
          </div>
          <div class="ticket-body">${escapeHtml(ticket.message)}</div>
          ${ticket.image_url ? `<a class="ticket-attachment" href="${escapeHtml(safeUrl(ticket.image_url))}" target="_blank" rel="noopener">View attachment ↗</a>` : ''}
          <div class="ticket-inline-tools">
            <label>Status <select data-ticket-status="${id}"><option value="open" ${status === 'open' ? 'selected' : ''}>Open</option><option value="in_progress" ${status === 'in_progress' ? 'selected' : ''}>In Progress</option><option value="closed" ${status === 'closed' ? 'selected' : ''}>Closed</option></select></label>
            <textarea data-ticket-reply="${id}" rows="2" placeholder="Quick reply to this ticket..."></textarea>
            <div class="ticket-inline-actions"><button class="btn btn-primary" type="button" data-reply="${id}">Send Reply</button><button class="btn btn-ghost" type="button" data-view="${id}">Full Conversation</button><button class="btn btn-ghost danger" type="button" data-delete-ticket="${id}">Delete</button></div>
          </div>
        </article>`;
    }).join('');
  }

  const ticketsList = $('#ticketsList');
  if (ticketsList) {
    ticketsList.addEventListener('change', async (event) => {
      const select = event.target.closest('[data-ticket-status]');
      if (!select) return;
      try {
        await request(`/api/admin/tickets/${encodeURIComponent(select.dataset.ticketStatus)}`, { method: 'PUT', body: JSON.stringify({ status: select.value }) });
        await loadTickets();
      } catch (error) { window.alert(error.message || 'Could not update ticket status.'); }
    });
    ticketsList.addEventListener('click', async (event) => {
      const viewButton = event.target.closest('[data-view]');
      const replyButton = event.target.closest('[data-reply]');
      const deleteButton = event.target.closest('[data-delete-ticket]');
      if (viewButton) {
        window.location.href = `/ticket.html?id=${encodeURIComponent(viewButton.dataset.view)}&admin=1`;
        return;
      }
      if (replyButton) {
        const id = replyButton.dataset.reply;
        const field = ticketsList.querySelector(`[data-ticket-reply="${id}"]`);
        const message = field?.value.trim() || '';
        if (message.length < 2) return window.alert('Write a reply first.');
        const restore = setButtonBusy(replyButton, true, 'Sending...');
        try {
          await request(`/api/admin/tickets/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify({ admin_reply: message, status: 'in_progress' }) });
          await loadTickets();
        } catch (error) { window.alert(error.message || 'Could not send reply.'); }
        finally { restore(); }
        return;
      }
      if (deleteButton) {
        const id = deleteButton.dataset.deleteTicket;
        if (!window.confirm(`Delete ticket #${id}? This cannot be undone.`)) return;
        try {
          await request(`/api/admin/tickets/${encodeURIComponent(id)}`, { method: 'DELETE' });
          state.tickets = state.tickets.filter(ticket => String(ticket.id) !== String(id));
          updateDashboardStats(); renderTickets();
        } catch (error) { window.alert(error.message || 'Could not delete ticket.'); }
      }
    });
  }

  const refreshTicketsButton = $('#refreshTicketsBtn');
  if (refreshTicketsButton) {
    refreshTicketsButton.addEventListener('click', loadTickets);
  }

  // ------------------------------------------------------------
  // Header actions (only activate controls that exist in the HTML)
  // ------------------------------------------------------------

  const notificationButton =
    $('#notificationBtn') ||
    $('.topbar [aria-label*="notification" i]') ||
    $('.topbar .notification-btn');

  if (notificationButton) {
    notificationButton.addEventListener('click', () => {
      activateSection('tickets');
    });
  }

  // Close the editor with Escape, without interfering with other dialogs.
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && contentFormWrap && !contentFormWrap.classList.contains('hidden')) {
      closeEditor();
    }
  });

  // ------------------------------------------------------------
  // Initial load
  // ------------------------------------------------------------

  const loginGate = $('#adminLoginGate');
  const adminApp = $('#adminApp');
  const loginForm = $('#adminLoginForm');
  function showLoginGate(message = '') {
    if (adminApp) adminApp.hidden = true;
    document.body.classList.remove('auth-checking');
    loginGate?.classList.add('is-visible');
    loginGate?.setAttribute('aria-hidden','false');
    if ($('#adminLoginStatus')) $('#adminLoginStatus').textContent = message;
    $('#adminPassword')?.focus();
  }
  function hideLoginGate() {
    if (adminApp) adminApp.hidden = false;
    document.body.classList.remove('auth-checking');
    loginGate?.classList.remove('is-visible');
    loginGate?.setAttribute('aria-hidden','true');
    if ($('#adminLoginStatus')) $('#adminLoginStatus').textContent = '';
  }
  if (loginForm) loginForm.addEventListener('submit', async event => {
    event.preventDefault();
    const restore = setButtonBusy(loginForm.querySelector('button[type="submit"]'),true,'Signing in...');
    try {
      await request('/api/login',{method:'POST',body:JSON.stringify({username:val('adminUsername'),password:val('adminPassword')})});
      loginForm.reset();
      if ($('#adminUsername')) $('#adminUsername').value='LuKa';
      hideLoginGate();
      await initializeData();
    } catch(error) {
      if ($('#adminLoginStatus')) $('#adminLoginStatus').textContent=error.message||'Sign in failed.';
      $('#adminPassword')?.focus();
    } finally { restore(); }
  });
  $('#adminLogoutBtn')?.addEventListener('click',async()=>{try{await request('/api/logout',{method:'POST'});}catch{}window.location.reload();});
  async function loadAnalytics() {
    try {
      const data = await request('/api/admin/analytics');
      state.analytics = {
        totalVisits: Number(data.totalVisits || 0),
        todayVisits: Number(data.todayVisits || 0),
        daily: Array.isArray(data.daily) ? data.daily : []
      };
      setText('#dashboardVisitorsCount', state.analytics.totalVisits.toLocaleString());
      setText('#dashboardVisitorsToday', 'Today: ' + state.analytics.todayVisits.toLocaleString());
    } catch (error) {
      console.error('Analytics unavailable:', error);
      setText('#dashboardVisitorsCount', '—');
      setText('#dashboardVisitorsToday', 'Analytics unavailable');
    }
  }

  async function initializeData() {
    // Prioritize the dashboard's lightweight essentials. Load large lists after
    // the first render so a slow tickets/content query cannot hold the whole UI.
    await Promise.allSettled([loadSettings(), loadAnalytics()]);

    const active = $('.nav-item.active[data-section]')?.dataset.section;
    if (active) setText('#pageTitle', tabTitles[active] || 'Control Room');
    if (active === 'youtubeStudio') void loadYouTubeStudio();

    // Warm the content and inbox lists in the background after the dashboard is usable.
    void Promise.allSettled([loadItems(), loadTickets()]);
    if ($('.nav-item.active[data-section]')?.dataset.section === 'youtubeStudio') void loadYouTubeStudio();
  }
  async function initialize() {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch('/api/session', {
        credentials: 'same-origin',
        cache: 'no-store',
        signal: controller.signal
      });
      const session = await response.json();
      if (!response.ok || !session.authenticated) {
        showLoginGate();
        return;
      }
      hideLoginGate();
      await initializeData();
    } catch {
      showLoginGate('Could not verify your session. Refresh and try again.');
    } finally {
      window.clearTimeout(timeout);
    }
  }
  initialize();
})();
