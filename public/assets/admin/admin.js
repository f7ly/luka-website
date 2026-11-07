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
    analytics: { totalVisits: 0, todayVisits: 0, daily: [], periodVisits: 0, previousPeriodVisits: 0, rangeDays: 30 }
  };

  const tabTitles = {
    dashboard: 'Overview',
    audioLibrary: 'Audio Library', videoLibrary: 'Video Library', frequencyLibrary: 'Frequencies', backgroundSound: 'Background Sound',
    youtubeStudio: 'YouTube Studio',
    artistInsights: 'Artist Insights',
    releaseStudio: 'Release Studio',
    mediaLibrary: 'Media Library',
    activityLog: 'Activity Log',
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

    if (sectionName === 'audioLibrary') loadStudioLibrary('audio');
    if (sectionName === 'videoLibrary') loadStudioLibrary('video');
    if (sectionName === 'frequencyLibrary') loadStudioLibrary('frequency');
    if (sectionName === 'backgroundSound') loadBackgroundSoundSettings();
    if (sectionName === 'content') loadItems(true);
    if (sectionName === 'pages' || sectionName === 'settings') loadSettings();
    if (sectionName === 'tickets') loadTickets();
    if (sectionName === 'youtubeStudio') { loadYouTubeStudio(); void refreshYouTubeUploadConnection(); }
    if (sectionName === 'artistInsights') loadArtistInsights();
    if (sectionName === 'releaseStudio') loadReleaseStudio();
    if (sectionName === 'mediaLibrary') loadMediaLibrary(false);
    if (sectionName === 'activityLog') loadActivityLog();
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

  let youtubeUploadConnected = false;
  async function refreshYouTubeUploadConnection() {
    const badge = $('#ytOAuthBadge'), channel = $('#ytOAuthChannel'), help = $('#ytOAuthHelp');
    try {
      const data = await request('/api/admin/youtube/status');
      youtubeUploadConnected = Boolean(data.connected);
      if (badge) badge.textContent = youtubeUploadConnected ? 'Connected' : 'Not connected';
      if (channel) channel.textContent = youtubeUploadConnected ? (data.channelTitle || 'YouTube channel connected') : 'YouTube channel not connected';
      if (help) help.textContent = youtubeUploadConnected ? (data.channelId ? 'Channel ID: ' + data.channelId : 'Ready to upload videos.') : (data.configured ? 'Connect your Google account to authorize uploads.' : 'Cloudflare is missing GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET.');
      if ($('#ytConnectButton')) $('#ytConnectButton').textContent = youtubeUploadConnected ? 'Reconnect Google account' : 'Connect Google account';
      if ($('#ytDisconnectButton')) $('#ytDisconnectButton').hidden = !youtubeUploadConnected;
      if ($('#ytUploadSubmit')) $('#ytUploadSubmit').disabled = !youtubeUploadConnected;
    } catch (error) {
      youtubeUploadConnected = false;
      if (help) help.textContent = error.message || 'Could not check YouTube connection.';
    }
  }
  $('#ytConnectButton')?.addEventListener('click', async () => {
    try {
      const result = await request('/api/admin/youtube/connect');
      if (result.url) window.location.assign(result.url);
    } catch (error) { showStatus('#ytUploadStatus', error.message || 'Could not start Google authorization.', true); }
  });
  $('#ytDisconnectButton')?.addEventListener('click', async () => {
    if (!window.confirm('Disconnect this YouTube channel from LuKa Studio?')) return;
    try { await request('/api/admin/youtube/disconnect', { method: 'POST', body: '{}' }); await refreshYouTubeUploadConnection(); showStatus('#ytUploadStatus', 'YouTube account disconnected.'); }
    catch (error) { showStatus('#ytUploadStatus', error.message || 'Could not disconnect account.', true); }
  });
  $('#ytUploadForm')?.addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget, file = $('#ytUploadFile')?.files?.[0];
    if (!file) return showStatus('#ytUploadStatus', 'Choose a video file first.', true);
    if (!youtubeUploadConnected) return showStatus('#ytUploadStatus', 'Connect your YouTube channel first.', true);
    const title = val('ytUploadTitle').trim();
    if (!title) return showStatus('#ytUploadStatus', 'Video title is required.', true);
    const scheduleValue = val('ytUploadSchedule');
    if (scheduleValue && val('ytUploadPrivacy') !== 'private') return showStatus('#ytUploadStatus', 'Scheduled videos must be set to Private.', true);
    const button = $('#ytUploadSubmit'), restore = setButtonBusy(button, true, 'Preparing upload...');
    const wrap = $('#ytUploadProgressWrap'), bar = $('#ytUploadProgressBar'), pct = $('#ytUploadProgressText'), detail = $('#ytUploadProgressDetail');
    if (wrap) wrap.hidden = false;
    if (bar) bar.style.width = '0%';
    try {
      const metadata = {
        title, description: val('ytUploadDescription'), tags: val('ytUploadTags').split(',').map(tag => tag.trim()).filter(Boolean).slice(0, 30),
        categoryId: val('ytUploadCategory') || '10', privacyStatus: val('ytUploadPrivacy'),
        madeForKids: Boolean($('#ytUploadMadeForKids')?.checked),
        publishAt: scheduleValue ? new Date(scheduleValue).toISOString() : ''
      };
      const session = await request('/api/admin/youtube/upload-session', { method: 'POST', body: JSON.stringify({ metadata, fileName: file.name, mimeType: file.type || 'video/*', size: file.size }) });
      if (!session.uploadUrl || !session.accessToken) throw new Error('YouTube did not return an upload session.');
      if (button) button.textContent = 'Uploading…';
      await new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('PUT', session.uploadUrl, true);
        xhr.setRequestHeader('Authorization', 'Bearer ' + session.accessToken);
        xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
        xhr.upload.onprogress = event => {
          if (!event.lengthComputable) return;
          const value = Math.min(100, Math.round(event.loaded / event.total * 100));
          if (bar) bar.style.width = value + '%';
          if (pct) pct.textContent = value + '%';
          if (detail) detail.textContent = (event.loaded / 1048576).toFixed(1) + ' / ' + (event.total / 1048576).toFixed(1) + ' MB';
        };
        xhr.onload = () => {
          let result = {};
          try { result = JSON.parse(xhr.responseText || '{}'); } catch {}
          if (xhr.status >= 200 && xhr.status < 300 && result.id) resolve(result);
          else reject(new Error(result.error?.message || 'YouTube upload failed (' + xhr.status + ').'));
        };
        xhr.onerror = () => reject(new Error('Upload connection failed. Try again on a stable network.'));
        xhr.onabort = () => reject(new Error('Upload was cancelled.'));
        xhr.send(file);
      }).then(async video => {
        if (pct) pct.textContent = '100%';
        if (bar) bar.style.width = '100%';
        if (detail) detail.textContent = 'YouTube received the video. Processing may continue in the background.';
        const link = 'https://youtu.be/' + encodeURIComponent(video.id);
        showStatus('#ytUploadStatus', 'Video uploaded successfully: ' + link);
        const status = $('#ytUploadStatus');
        if (status) status.innerHTML = 'Uploaded successfully — <a href="' + link + '" target="_blank" rel="noopener noreferrer">Open video ↗</a>';
        form.reset();
        await loadYouTubeStudio();
      });
    } catch (error) {
      showStatus('#ytUploadStatus', error.message || 'Video upload failed.', true);
      if (detail) detail.textContent = 'Upload did not complete.';
    } finally { restore(); if (button && youtubeUploadConnected) button.disabled = false; }
  });

  $('#youtubeStudioRefresh')?.addEventListener('click', loadYouTubeStudio);
  $('#youtubeStudioSearch')?.addEventListener('input', event => { youtubeStudioState.search = event.currentTarget.value || ''; renderYouTubeStudio(); });
  $('#youtubeStudioSort')?.addEventListener('change', event => { youtubeStudioState.sort = event.currentTarget.value || 'default'; renderYouTubeStudio(); });
  $('#youtubeStudioExport')?.addEventListener('click', () => {
    const data = youtubeStudioState.data;
    if (!data) return showStatus('#youtubeStudioStatus', 'Load channel data before exporting.', true);
    const videos = youtubeStudioState.feed === 'popular' ? (data.popular || []) : (data.latest || []);
    const quote = value => '"' + String(value ?? '').replace(/"/g, '""') + '"';
    const rows = [['Title','URL','Published','Views'], ...videos.map(video => [video.title,video.url,video.publishedAt,video.views ?? ''])];
    const csv = '\uFEFF' + rows.map(row => row.map(quote).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'luka-youtube-' + youtubeStudioState.feed + '.csv';
    document.body.appendChild(anchor); anchor.click(); anchor.remove(); URL.revokeObjectURL(url);
    showStatus('#youtubeStudioStatus', 'Video list exported.');
  });
  $$('#youtubeStudio [data-yt-feed]').forEach(button => button.addEventListener('click', () => {
    youtubeStudioState.feed = button.dataset.ytFeed;
    $$('#youtubeStudio [data-yt-feed]').forEach(tab => tab.classList.toggle('active', tab === button));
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



  // ============================================================
  // LuKa Artist Workspace — Insights, Release Studio, Media and Audit
  // This workspace uses first-party website data only. It never
  // fabricates streaming, listener, royalty or platform-play counts.
  // ============================================================

  const artistInsightsState = {
    range: 30,
    data: null,
    loading: false,
    lastLoadedAt: null
  };

  const releaseStudioState = {
    selectedId: null,
    metadata: null,
    loading: false,
    search: '',
    dirty: false
  };

  const mediaLibraryState = {
    objects: [],
    cursor: null,
    truncated: false,
    loading: false,
    search: '',
    type: 'all',
    loadedAll: false
  };

  const activityLogState = {
    entries: [],
    filter: 'all',
    loading: false,
    lastLoadedAt: null
  };

  const RELEASE_METADATA_FIELDS = [
    'release_type',
    'release_date',
    'label_name',
    'upc',
    'isrc',
    'genre',
    'language',
    'explicit',
    'copyright_line',
    'producer',
    'songwriter',
    'duration',
    'spotify_url',
    'apple_music_url',
    'youtube_music_url',
    'soundcloud_url',
    'tidal_url'
  ];

  const RELEASE_TEXT_LIMITS = {
    release_type: 30,
    release_date: 20,
    label_name: 120,
    upc: 40,
    isrc: 40,
    genre: 80,
    language: 40,
    explicit: 10,
    copyright_line: 180,
    producer: 160,
    songwriter: 160,
    duration: 20,
    spotify_url: 500,
    apple_music_url: 500,
    youtube_music_url: 500,
    soundcloud_url: 500,
    tidal_url: 500
  };

  const formatNumber = (value) => {
    const number = Number(value || 0);
    return Number.isFinite(number)
      ? new Intl.NumberFormat('en-US').format(number)
      : '0';
  };

  const formatCompactNumber = (value) => {
    const number = Number(value || 0);
    if (!Number.isFinite(number)) return '0';
    return new Intl.NumberFormat('en-US', {
      notation: number >= 1000 ? 'compact' : 'standard',
      maximumFractionDigits: 1
    }).format(number);
  };

  const formatBytes = (value) => {
    const bytes = Math.max(0, Number(value || 0));
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    return (bytes / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
  };

  const formatStudioDate = (value, options = {}) => {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    return new Intl.DateTimeFormat('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      ...options
    }).format(date);
  };

  const formatStudioDateTime = (value) => {
    if (!value) return '—';
    const date = new Date(String(value).replace(' ', 'T') + (String(value).includes('Z') ? '' : 'Z'));
    if (Number.isNaN(date.getTime())) return String(value);
    return new Intl.DateTimeFormat('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    }).format(date);
  };

  const safeExternalLink = (value) => {
    const raw = String(value || '').trim();
    if (!raw) return '';
    try {
      const parsed = new URL(raw);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
      return parsed.href;
    } catch {
      return '';
    }
  };

  const getPublishedReleases = () => state.items.filter((item) =>
    item.kind === 'release' && Number(item.published) === 1
  );

  const getHiddenReleases = () => state.items.filter((item) =>
    item.kind === 'release' && Number(item.published) !== 1
  );

  const getVisualAssets = () => state.items.filter((item) => item.kind === 'visual');

  const getReleaseById = (id) => state.items.find((item) =>
    item.kind === 'release' && String(item.id) === String(id)
  );

  const updateInsightCatalogStats = () => {
    const releases = state.items.filter((item) => item.kind === 'release');
    const published = releases.filter((item) => Number(item.published) === 1);
    const hidden = releases.filter((item) => Number(item.published) !== 1);
    const visuals = getVisualAssets();
    const artwork = releases.filter((item) => Boolean(String(item.artwork_url || '').trim()));
    const playable = releases.filter((item) =>
      Boolean(String(item.file_url || '').trim() || String(item.external_url || '').trim())
    );

    setText('#insightPublishedReleases', formatNumber(published.length));
    setText('#insightDraftReleases', formatNumber(hidden.length));
    setText('#insightVisualAssets', formatNumber(visuals.length));
    setText('#insightArtworkCoverage', artwork.length + ' / ' + releases.length);
    setText('#insightPlayableCoverage', playable.length + ' / ' + releases.length);
  };

  const buildAnalyticsPoints = (rows, range) => {
    const map = new Map();
    (Array.isArray(rows) ? rows : []).forEach((row) => {
      if (!row || !row.visit_date) return;
      map.set(String(row.visit_date), Math.max(0, Number(row.visits || 0)));
    });

    const points = [];
    const today = new Date();
    const count = Math.max(1, Number(range || 30));
    for (let offset = count - 1; offset >= 0; offset -= 1) {
      const date = new Date(today);
      date.setDate(date.getDate() - offset);
      const key = [
        date.getFullYear(),
        String(date.getMonth() + 1).padStart(2, '0'),
        String(date.getDate()).padStart(2, '0')
      ].join('-');
      points.push({
        date: key,
        label: new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short' }).format(date),
        visits: map.get(key) || 0
      });
    }
    return points;
  };

  const getPeriodChange = (current, previous) => {
    const now = Number(current || 0);
    const before = Number(previous || 0);
    if (before === 0) {
      return now > 0 ? { value: 0, label: 'New', direction: 'up' } : { value: 0, label: '—', direction: 'flat' };
    }
    const value = ((now - before) / before) * 100;
    const rounded = Math.round(value * 10) / 10;
    return {
      value: rounded,
      label: (rounded > 0 ? '+' : '') + rounded + '%',
      direction: rounded > 0 ? 'up' : rounded < 0 ? 'down' : 'flat'
    };
  };

  const renderArtistChart = (points) => {
    const container = $('#artistAnalyticsChart');
    const axis = $('#artistAnalyticsAxis');
    if (!container) return;

    if (!points.length) {
      container.innerHTML = '<div class="studio-empty">No visits have been recorded for this period.</div>';
      if (axis) axis.innerHTML = '';
      return;
    }

    const width = 920;
    const height = 250;
    const left = 24;
    const right = 18;
    const top = 18;
    const bottom = 28;
    const graphWidth = width - left - right;
    const graphHeight = height - top - bottom;
    const maxValue = Math.max(1, ...points.map((point) => point.visits));
    const tickValues = [0, Math.ceil(maxValue / 3), Math.ceil((maxValue * 2) / 3), maxValue];
    const x = (index) => left + (points.length <= 1 ? graphWidth / 2 : (index / (points.length - 1)) * graphWidth);
    const y = (value) => top + graphHeight - (value / maxValue) * graphHeight;

    const linePath = points.map((point, index) =>
      (index === 0 ? 'M' : 'L') + x(index).toFixed(2) + ' ' + y(point.visits).toFixed(2)
    ).join(' ');

    const areaPath = linePath +
      ' L ' + x(points.length - 1).toFixed(2) + ' ' + (top + graphHeight) +
      ' L ' + x(0).toFixed(2) + ' ' + (top + graphHeight) + ' Z';

    const grid = tickValues.map((tick) => {
      const tickY = y(tick);
      return '<g class="chart-grid-line"><line x1="' + left + '" y1="' + tickY +
        '" x2="' + (width - right) + '" y2="' + tickY +
        '"></line><text x="0" y="' + (tickY + 4) + '">' + formatCompactNumber(tick) + '</text></g>';
    }).join('');

    const dots = points.map((point, index) => {
      const radius = points.length > 45 ? 2 : 3.5;
      return '<circle class="chart-point" cx="' + x(index) + '" cy="' + y(point.visits) +
        '" r="' + radius + '"><title>' + escapeHtml(point.date) + ': ' +
        formatNumber(point.visits) + ' visits</title></circle>';
    }).join('');

    const firstLabel = points[0]?.label || '';
    const middleLabel = points[Math.floor(points.length / 2)]?.label || '';
    const lastLabel = points[points.length - 1]?.label || '';

    container.innerHTML =
      '<svg class="artist-chart-svg" viewBox="0 0 ' + width + ' ' + height +
      '" role="img" aria-label="Daily visits line chart">' +
      grid +
      '<path class="chart-area" d="' + areaPath + '"></path>' +
      '<path class="chart-line" d="' + linePath + '"></path>' +
      dots +
      '</svg>';

    if (axis) {
      axis.innerHTML = '<span>' + escapeHtml(firstLabel) + '</span><span>' +
        escapeHtml(middleLabel) + '</span><span>' + escapeHtml(lastLabel) + '</span>';
    }
  };

  const renderArtistInsightsRows = (points, total) => {
    const body = $('#artistInsightsRows');
    if (!body) return;
    const safeTotal = Math.max(0, Number(total || 0));
    const rows = [...points].reverse();

    if (!rows.length) {
      body.innerHTML = '<tr><td colspan="3">No data available.</td></tr>';
      return;
    }

    body.innerHTML = rows.map((point) => {
      const share = safeTotal ? (point.visits / safeTotal) * 100 : 0;
      return '<tr><td>' + escapeHtml(formatStudioDate(point.date)) +
        '</td><td>' + formatNumber(point.visits) +
        '</td><td><span class="table-share"><i style="width:' + Math.min(100, share).toFixed(1) +
        '%"></i></span><small>' + share.toFixed(1) + '%</small></td></tr>';
    }).join('');
  };

  const renderArtistInsights = () => {
    const data = artistInsightsState.data;
    if (!data) return;

    const range = Number(data.rangeDays || artistInsightsState.range);
    const points = buildAnalyticsPoints(data.daily, range);
    const period = points.reduce((sum, point) => sum + point.visits, 0);
    const previous = Number(data.previousPeriodVisits || 0);
    const change = getPeriodChange(period, previous);

    setText('#insightTotalVisits', formatNumber(data.totalVisits));
    setText('#insightPeriodVisits', formatNumber(period));
    setText('#insightTodayVisits', formatNumber(data.todayVisits));
    setText('#insightPeriodLabel', 'Last ' + range + ' days');
    setText('#insightChange', change.label);
    setText('#insightChangeLabel',
      change.direction === 'up' ? 'Compared with previous period · higher' :
      change.direction === 'down' ? 'Compared with previous period · lower' :
      'Compared with previous period'
    );
    setText('#insightChartTotal', formatNumber(period) + ' visits');
    $('#insightChange')?.classList.toggle('positive', change.direction === 'up');
    $('#insightChange')?.classList.toggle('negative', change.direction === 'down');

    renderArtistChart(points);
    renderArtistInsightsRows(points, period);
    updateInsightCatalogStats();
  };

  async function loadArtistInsights() {
    if (artistInsightsState.loading) return;
    artistInsightsState.loading = true;
    const refresh = $('#artistInsightsRefresh');
    const restore = setButtonBusy(refresh, true, 'Loading…');

    try {
      const range = Number($('#artistInsightsRange')?.value || artistInsightsState.range || 30);
      artistInsightsState.range = [7, 30, 90].includes(range) ? range : 30;
      const data = await request('/api/admin/analytics?range=' + artistInsightsState.range);
      artistInsightsState.data = {
        totalVisits: Number(data.totalVisits || 0),
        todayVisits: Number(data.todayVisits || 0),
        periodVisits: Number(data.periodVisits || 0),
        previousPeriodVisits: Number(data.previousPeriodVisits || 0),
        rangeDays: Number(data.rangeDays || artistInsightsState.range),
        daily: Array.isArray(data.daily) ? data.daily : [],
        periodVisits: Number(data.periodVisits || 0),
        previousPeriodVisits: Number(data.previousPeriodVisits || 0),
        rangeDays: Number(data.rangeDays || 30)
      };
      artistInsightsState.lastLoadedAt = new Date();
      renderArtistInsights();
      showStatus('#insightChangeLabel', 'Updated ' + artistInsightsState.lastLoadedAt.toLocaleTimeString());
    } catch (error) {
      const chart = $('#artistAnalyticsChart');
      if (chart) chart.innerHTML = '<div class="studio-empty">' + escapeHtml(error.message || 'Analytics could not be loaded.') + '</div>';
      showStatus('#insightChangeLabel', 'Analytics unavailable', true);
    } finally {
      artistInsightsState.loading = false;
      restore();
    }
  }

  const exportArtistInsights = () => {
    const data = artistInsightsState.data;
    if (!data) {
      window.alert('Load analytics before exporting the report.');
      return;
    }
    const points = buildAnalyticsPoints(data.daily, data.rangeDays);
    const rows = [
      ['Date', 'Website visits', 'Period days'],
      ...points.map((point) => [point.date, point.visits, data.rangeDays])
    ];
    rows.push([]);
    rows.push(['All-time visits', data.totalVisits]);
    rows.push(['Selected period visits', points.reduce((sum, point) => sum + point.visits, 0)]);
    rows.push(['Previous period visits', data.previousPeriodVisits]);
    downloadStudioCsv('luka-artist-insights-' + data.rangeDays + '-days.csv', rows);
  };

  const downloadStudioCsv = (filename, rows) => {
    const quote = (value) => '"' + String(value ?? '').replace(/"/g, '""') + '"';
    const csv = '\uFEFF' + rows.map((row) => row.map(quote).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  };

  $('#artistInsightsRange')?.addEventListener('change', () => {
    artistInsightsState.range = Number($('#artistInsightsRange').value || 30);
    void loadArtistInsights();
  });

  $('#artistInsightsRefresh')?.addEventListener('click', () => {
    void loadArtistInsights();
  });

  $('#insightsExport')?.addEventListener('click', exportArtistInsights);

  // ------------------------------------------------------------
  // Release Studio — private metadata and distribution checklist
  // ------------------------------------------------------------

  const renderReleaseStudioList = () => {
    const container = $('#releaseStudioList');
    if (!container) return;

    const query = releaseStudioState.search.trim().toLocaleLowerCase();
    const releases = sortCatalogByReleaseDate(state.items
      .filter((item) => item.kind === 'release')
      .filter((item) => !query || [
        item.title,
        item.description,
        item.external_url,
        item.file_url
      ].some((value) => String(value || '').toLocaleLowerCase().includes(query))));

    const summary = getCatalogSummary();
    setText('#releaseStudioCount', summary.total + ' releases' + (summary.duplicates ? ' · ' + summary.duplicates + ' duplicate title(s)' : ''));

    if (!releases.length) {
      container.innerHTML = '<div class="studio-empty">No releases found. Add a release in Discography first.</div>';
      return;
    }

    container.innerHTML = releases.map((item) => {
      const selected = String(item.id) === String(releaseStudioState.selectedId);
      const artwork = safeUrl(item.artwork_url);
      const status = Number(item.published) === 1 ? 'Published' : 'Draft';
      return '<button type="button" class="release-picker-item' + (selected ? ' active' : '') +
        '" data-release-select="' + escapeHtml(item.id) + '">' +
        (artwork !== '#' ? '<img src="' + artwork + '" alt="" loading="lazy">' : '<span class="release-picker-placeholder">♪</span>') +
        '<span class="release-picker-copy"><b>' + escapeHtml(item.title || 'Untitled release') +
        '</b><small>' + status + ' · ' + escapeHtml(formatStudioDate(item.created_at)) +
        '</small></span><span class="release-picker-arrow">›</span></button>';
    }).join('');
  };

  const clearReleaseMetadataForm = () => {
    const form = $('#releaseMetadataForm');
    if (!form) return;
    form.reset();
    $('#releaseMetadataContentId').value = '';
    $('#releaseEditorTitle').textContent = 'Select a release';
    $('#releaseEditorSubtitle').textContent = 'Details are stored privately in your artist workspace.';
    $('#saveReleaseMetadata').disabled = true;
    $('#openReleaseInLibrary').disabled = true;
    releaseStudioState.metadata = null;
    releaseStudioState.selectedId = null;
    releaseStudioState.dirty = false;
  };

  const setReleaseFormValue = (key, value) => {
    const field = $('#' + key);
    if (!field) return;
    field.value = value === null || value === undefined ? '' : String(value);
  };

  const readReleaseFormValue = (key) => {
    const field = $('#' + key);
    return field ? String(field.value || '').trim() : '';
  };

  const populateReleaseMetadataForm = (release, metadata = {}) => {
    if (!release) return clearReleaseMetadataForm();

    $('#releaseMetadataContentId').value = String(release.id);
    $('#releaseEditorTitle').textContent = release.title || 'Untitled release';
    const checklist = buildReleaseChecklist(release, metadata);
    $('#releaseEditorSubtitle').textContent =
      (Number(release.published) === 1 ? 'Published on the website' : 'Hidden draft') +
      ' · ' + formatStudioDate(release.created_at) + ' · ' + describeReleaseCompleteness(release, metadata) +
      (checklist.ready ? '' : ' · ' + checklist.missing.slice(0, 3).join(', '));

    RELEASE_METADATA_FIELDS.forEach((key) => {
      setReleaseFormValue(key, metadata[key] || '');
    });

    setReleaseFormValue('release_type', metadata.release_type || 'single');
    setReleaseFormValue('explicit', metadata.explicit || 'no');
    setReleaseFormValue('release_notes', metadata.notes || '');

    $('#saveReleaseMetadata').disabled = false;
    $('#openReleaseInLibrary').disabled = false;
    releaseStudioState.selectedId = String(release.id);
    releaseStudioState.metadata = { ...metadata };
    releaseStudioState.dirty = false;
  };

  const validateReleaseMetadata = (payload) => {
    const errors = [];

    if (payload.release_date && !/^\d{4}-\d{2}-\d{2}$/.test(payload.release_date)) {
      errors.push('Release date must use the YYYY-MM-DD format.');
    }

    if (payload.duration && !/^\d{1,3}:([0-5]\d)$/.test(payload.duration)) {
      errors.push('Duration should use minutes:seconds, for example 03:24.');
    }

    if (payload.upc && !/^[0-9]{8,14}$/.test(payload.upc)) {
      errors.push('UPC / EAN should contain 8 to 14 digits.');
    }

    if (payload.isrc && !/^[A-Z]{2}[A-Z0-9]{3}[0-9]{7}$/i.test(payload.isrc)) {
      errors.push('ISRC format looks invalid. Example: USABC2600001.');
    }

    for (const key of ['spotify_url', 'apple_music_url', 'youtube_music_url', 'soundcloud_url', 'tidal_url']) {
      if (!payload[key]) continue;
      if (!safeExternalLink(payload[key])) errors.push('Enter a valid http or https URL for ' + key.replace('_url', '') + '.');
    }

    return errors;
  };

  const collectReleaseMetadata = () => {
    const payload = {};
    RELEASE_METADATA_FIELDS.forEach((key) => {
      payload[key] = readReleaseFormValue(key).slice(0, RELEASE_TEXT_LIMITS[key] || 500);
    });
    payload.notes = readReleaseFormValue('release_notes').slice(0, 2000);
    return normalizeReleaseMetadataPayload(payload);
  };

  const saveReleaseMetadata = async (event) => {
    event.preventDefault();
    const id = String($('#releaseMetadataContentId')?.value || '');
    if (!id) {
      showStatus('#releaseMetadataStatus', 'Choose a release first.', true);
      return;
    }

    const payload = collectReleaseMetadata();
    const errors = validateReleaseBeforeSave(payload);
    if (errors.length) {
      showStatus('#releaseMetadataStatus', errors[0], true);
      return;
    }

    const button = $('#saveReleaseMetadata');
    const restore = setButtonBusy(button, true, 'Saving…');

    try {
      await request('/api/admin/releases/' + encodeURIComponent(id) + '/metadata', {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
      releaseStudioState.metadata = { ...payload, content_id: id };
      releaseStudioState.dirty = false;
      showStatus('#releaseMetadataStatus', 'Release details saved.');
      await loadActivityLog(true);
    } catch (error) {
      showStatus('#releaseMetadataStatus', error.message || 'Could not save release metadata.', true);
    } finally {
      restore();
    }
  };

  async function selectReleaseStudioItem(id) {
    const release = getReleaseById(id);
    if (!release) {
      showStatus('#releaseMetadataStatus', 'Release not found. Refresh the catalog.', true);
      return;
    }

    if (releaseStudioState.dirty) {
      const proceed = window.confirm('You have unsaved release details. Discard those changes?');
      if (!proceed) return;
    }

    releaseStudioState.loading = true;
    showStatus('#releaseMetadataStatus', 'Loading release details…');

    try {
      const result = await request('/api/admin/releases/' + encodeURIComponent(id) + '/metadata');
      populateReleaseMetadataForm(release, result.metadata || {});
      renderReleaseStudioList();
      showStatus('#releaseMetadataStatus', 'Release details loaded.');
    } catch (error) {
      populateReleaseMetadataForm(release, {});
      showStatus('#releaseMetadataStatus', error.message || 'Metadata could not be loaded.', true);
    } finally {
      releaseStudioState.loading = false;
    }
  }

  async function loadReleaseStudio() {
    if (releaseStudioState.loading) return;
    releaseStudioState.loading = true;
    try {
      await loadItems();
      renderReleaseStudioList();

      const current = releaseStudioState.selectedId;
      if (current && getReleaseById(current)) {
        await selectReleaseStudioItem(current);
      } else {
        const first = state.items.find((item) => item.kind === 'release');
        if (first) await selectReleaseStudioItem(first.id);
        else clearReleaseMetadataForm();
      }
    } catch (error) {
      const list = $('#releaseStudioList');
      if (list) list.innerHTML = '<div class="studio-empty">' + escapeHtml(error.message || 'Could not load releases.') + '</div>';
    } finally {
      releaseStudioState.loading = false;
    }
  }

  $('#releaseStudioList')?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-release-select]');
    if (!button) return;
    void selectReleaseStudioItem(button.dataset.releaseSelect);
  });

  $('#releaseStudioSearch')?.addEventListener('input', (event) => {
    releaseStudioState.search = event.currentTarget.value || '';
    renderReleaseStudioList();
  });

  $('#releaseMetadataForm')?.addEventListener('submit', saveReleaseMetadata);

  $('#releaseMetadataForm')?.addEventListener('input', (event) => {
    if (event.target.matches('input, textarea, select')) {
      releaseStudioState.dirty = true;
      const status = $('#releaseMetadataStatus');
      if (status) status.textContent = 'Unsaved changes';
    }
  });

  $('#releaseStudioExport')?.addEventListener('click', exportReleaseCatalog);

  $('#releaseStudioReload')?.addEventListener('click', async () => {
    await loadItems(true);
    await loadReleaseStudio();
  });

  $('#openReleaseInLibrary')?.addEventListener('click', () => {
    const id = releaseStudioState.selectedId;
    if (!id) return;
    const item = getReleaseById(id);
    if (!item) return;
    activateSection('content');
    window.setTimeout(() => {
      const card = $('#contentList [data-item-card="' + CSS.escape(String(id)) + '"]');
      card?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 80);
  });

  // ------------------------------------------------------------
  // Media Library — browse, filter, copy and delete Supabase Storage assets
  // ------------------------------------------------------------

  const mediaFileType = (item) => {
    const mime = String(item.contentType || '').toLowerCase();
    const name = String(item.name || item.key || '').toLowerCase();
    if (mime.startsWith('image/') || /\.(png|jpe?g|webp|gif|avif|svg)$/.test(name)) return 'image';
    if (mime.startsWith('audio/') || /\.(mp3|m4a|aac|wav|ogg|oga|flac)$/.test(name)) return 'audio';
    if (mime.startsWith('video/') || /\.(mp4|webm|mov|m4v)$/.test(name)) return 'video';
    return 'other';
  };

  const getVisibleMedia = () => {
    const query = mediaLibraryState.search.trim().toLocaleLowerCase();
    return mediaLibraryState.objects.filter((item) => {
      const matchesType = mediaLibraryState.type === 'all' || mediaFileType(item) === mediaLibraryState.type;
      const matchesText = !query || [
        item.name,
        item.key,
        item.contentType
      ].some((value) => String(value || '').toLocaleLowerCase().includes(query));
      return matchesType && matchesText;
    });
  };

  const updateMediaLibraryStats = () => {
    const summary = getMediaSummary();
    const imageCount = summary.images;
    const avCount = summary.audio + summary.video;
    const totalBytes = summary.bytes;
    const objects = mediaLibraryState.objects;
    setText('#mediaFilesCount', formatNumber(objects.length));
    setText('#mediaFilesSize', formatBytes(totalBytes));
    setText('#mediaImagesCount', formatNumber(imageCount));
    setText('#mediaAVCount', formatNumber(avCount));
    const more = $('#mediaLibraryLoadMore');
    if (more) more.hidden = !mediaLibraryState.truncated;
  };

  const mediaPreviewMarkup = (item) => {
    const type = mediaFileType(item);
    const url = safeUrl('/media/' + String(item.key || '').split('/').map(encodeURIComponent).join('/'));
    if (type === 'image') {
      return '<img src="' + url + '" alt="" loading="lazy">';
    }
    const symbol = type === 'audio' ? '♫' : type === 'video' ? '▶' : '▤';
    return '<span class="media-file-symbol" aria-hidden="true">' + symbol + '</span>';
  };

  function renderMediaLibrary() {
    const grid = $('#mediaLibraryGrid');
    if (!grid) return;
    const objects = sortMediaByUploadDate(getVisibleMedia(), 'desc');

    updateMediaLibraryStats();

    if (!objects.length) {
      grid.innerHTML = '<div class="studio-empty">' +
        (mediaLibraryState.objects.length ? 'No files match the current search or filter.' : 'No files have been uploaded yet.') +
        '</div>';
      return;
    }

    grid.innerHTML = objects.map((item) => {
      const type = mediaFileType(item);
      const publicUrl = '/media/' + String(item.key || '').split('/').map(encodeURIComponent).join('/');
      return '<article class="media-file-card" data-media-key="' + escapeHtml(item.key) + '">' +
        '<div class="media-file-preview media-type-' + type + '">' + mediaPreviewMarkup(item) +
        '<span class="media-type-label">' + type + '</span></div>' +
        '<div class="media-file-info"><b title="' + escapeHtml(item.name || '') + '">' +
        escapeHtml(item.name || 'Untitled file') + '</b><small>' + formatBytes(item.size) +
        ' · ' + escapeHtml(formatStudioDate(item.uploaded)) + '</small><code>' +
        escapeHtml(item.key || '') + '</code></div>' +
        '<div class="media-file-actions"><button class="btn btn-ghost" type="button" data-media-copy="' +
        escapeHtml(publicUrl) + '">Copy path</button><button class="btn btn-ghost danger-action" type="button" data-media-delete="' +
        escapeHtml(item.key) + '">Delete</button></div></article>';
    }).join('');
  }

  async function loadMediaLibrary(append = false) {
    if (mediaLibraryState.loading) return;
    mediaLibraryState.loading = true;
    const refresh = $('#mediaLibraryRefresh');
    const restore = append ? () => {} : setButtonBusy(refresh, true, 'Loading…');

    try {
      const query = append && mediaLibraryState.cursor
        ? '?cursor=' + encodeURIComponent(mediaLibraryState.cursor)
        : '';
      const result = await request('/api/admin/media' + query);
      const objects = Array.isArray(result.objects) ? result.objects : [];

      if (append) {
        const known = new Set(mediaLibraryState.objects.map((item) => item.key));
        mediaLibraryState.objects.push(...objects.filter((item) => !known.has(item.key)));
      } else {
        mediaLibraryState.objects = objects;
      }

      mediaLibraryState.cursor = result.cursor || null;
      mediaLibraryState.truncated = Boolean(result.truncated);
      mediaLibraryState.loadedAll = !mediaLibraryState.truncated;
      renderMediaLibrary();
      showStatus('#mediaLibraryStatus', objects.length + ' files received.');
    } catch (error) {
      const grid = $('#mediaLibraryGrid');
      if (grid && !mediaLibraryState.objects.length) {
        grid.innerHTML = '<div class="studio-empty">' + escapeHtml(error.message || 'Could not load media.') + '</div>';
      }
      showStatus('#mediaLibraryStatus', error.message || 'Media library unavailable.', true);
    } finally {
      mediaLibraryState.loading = false;
      restore();
    }
  }

  const copyStudioText = async (value, successMessage, statusSelector) => {
    const text = String(value || '');
    if (!text) {
      showStatus(statusSelector, 'Nothing to copy.', true);
      return false;
    }

    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const input = document.createElement('textarea');
        input.value = text;
        input.setAttribute('readonly', '');
        input.style.position = 'fixed';
        input.style.opacity = '0';
        document.body.appendChild(input);
        input.select();
        const copied = document.execCommand('copy');
        input.remove();
        if (!copied) throw new Error('Copy command was blocked.');
      }
      showStatus(statusSelector, successMessage || 'Copied.');
      return true;
    } catch {
      showStatus(statusSelector, 'Clipboard access is unavailable.', true);
      return false;
    }
  };

  const deleteMediaFile = async (key, button) => {
    if (!key || !String(key).startsWith('uploads/')) return;
    const item = mediaLibraryState.objects.find((entry) => entry.key === key);
    const label = item?.name || key;
    if (!window.confirm('Permanently delete "' + label + '" from the media bucket? This cannot be undone.')) return;

    const restore = setButtonBusy(button, true, 'Deleting…');
    try {
      await request('/api/admin/media/' + encodeURIComponent(key), { method: 'DELETE' });
      mediaLibraryState.objects = mediaLibraryState.objects.filter((entry) => entry.key !== key);
      renderMediaLibrary();
      showStatus('#mediaLibraryStatus', 'File deleted.');
      await loadActivityLog(true);
    } catch (error) {
      showStatus('#mediaLibraryStatus', error.message || 'Could not delete file.', true);
    } finally {
      restore();
    }
  };

  $('#mediaLibraryGrid')?.addEventListener('click', async (event) => {
    const copyButton = event.target.closest('[data-media-copy]');
    if (copyButton) {
      await copyStudioText(copyButton.dataset.mediaCopy, 'Media path copied.', '#mediaLibraryStatus');
      return;
    }

    const deleteButton = event.target.closest('[data-media-delete]');
    if (deleteButton) {
      await deleteMediaFile(deleteButton.dataset.mediaDelete, deleteButton);
    }
  });

  $('#mediaLibraryRefresh')?.addEventListener('click', () => {
    mediaLibraryState.cursor = null;
    void loadMediaLibrary(false);
  });

  $('#mediaLibraryLoadMore')?.addEventListener('click', () => {
    if (mediaLibraryState.cursor) void loadMediaLibrary(true);
  });

  $('#mediaLibrarySearch')?.addEventListener('input', (event) => {
    mediaLibraryState.search = event.currentTarget.value || '';
    renderMediaLibrary();
  });

  $('#mediaLibraryType')?.addEventListener('change', (event) => {
    mediaLibraryState.type = event.currentTarget.value || 'all';
    renderMediaLibrary();
  });

  // ------------------------------------------------------------
  // Activity Log — auditable history of Studio operations
  // ------------------------------------------------------------

  const activityIcon = (entry) => {
    const action = String(entry.action || '').toLowerCase();
    if (action === 'created') return '+';
    if (action === 'updated') return '↻';
    if (action === 'deleted') return '−';
    if (action === 'uploaded') return '↑';
    return '•';
  };

  const activityDescription = (entry) => {
    const detail = String(entry.detail || '').trim();
    if (detail) return detail;
    const entity = String(entry.entity || 'workspace item');
    const action = String(entry.action || 'changed');
    return action.charAt(0).toUpperCase() + action.slice(1) + ' ' + entity;
  };

  const getVisibleActivity = () => {
    if (activityLogState.filter === 'all') return activityLogState.entries;
    return activityLogState.entries.filter((entry) => {
      const entity = String(entry.entity || '').toLowerCase();
      if (activityLogState.filter === 'content') return ['release', 'visual', 'content'].includes(entity);
      return entity === activityLogState.filter;
    });
  };

  const renderActivityLog = () => {
    const container = $('#activityLogList');
    if (!container) return;
    const entries = getVisibleActivity();
    const counts = getActivityCounts();
    const actionCount = Object.values(counts).reduce((sum, value) => sum + value, 0);
    setText('#activityLogCount', entries.length + ' / ' + actionCount + ' events');

    if (!entries.length) {
      container.innerHTML = '<div class="studio-empty">No activity for this filter yet.</div>';
      return;
    }

    container.innerHTML = entries.map((entry) => {
      const action = String(entry.action || 'changed').toLowerCase();
      const entity = String(entry.entity || 'workspace');
      return '<article class="activity-log-entry">' +
        '<span class="activity-log-icon action-' + escapeHtml(action) + '">' + activityIcon(entry) + '</span>' +
        '<div class="activity-log-copy"><b>' + escapeHtml(activityDescription(entry)) +
        '</b><small>' + escapeHtml(entity) + (entry.entity_id ? ' · ' + escapeHtml(entry.entity_id) : '') +
        '</small></div><time>' + escapeHtml(formatStudioDateTime(entry.created_at)) +
        '</time></article>';
    }).join('');
  };

  async function loadActivityLog(silent = false) {
    if (activityLogState.loading) return;
    activityLogState.loading = true;
    const button = $('#activityLogRefresh');
    const restore = silent ? () => {} : setButtonBusy(button, true, 'Loading…');

    try {
      const result = await request('/api/admin/activity?limit=100');
      activityLogState.entries = Array.isArray(result.activity) ? result.activity : [];
      activityLogState.lastLoadedAt = new Date();
      renderActivityLog();
    } catch (error) {
      const container = $('#activityLogList');
      if (container && !activityLogState.entries.length) {
        container.innerHTML = '<div class="studio-empty">' + escapeHtml(error.message || 'Activity log unavailable.') + '</div>';
      }
      if (!silent) window.console.warn('Activity log unavailable:', error);
    } finally {
      activityLogState.loading = false;
      restore();
    }
  }

  $('#activityLogExport')?.addEventListener('click', exportActivityLog);

  $('#activityLogRefresh')?.addEventListener('click', () => {
    void loadActivityLog();
  });

  $('#activityLogFilter')?.addEventListener('change', (event) => {
    activityLogState.filter = event.currentTarget.value || 'all';
    renderActivityLog();
  });

  // ------------------------------------------------------------
  // Studio navigation and keyboard helpers
  // ------------------------------------------------------------

  const refreshCurrentStudioSection = () => {
    const active = $('.section.active')?.id;
    if (active === 'artistInsights') return loadArtistInsights();
    if (active === 'releaseStudio') return loadReleaseStudio();
    if (active === 'mediaLibrary') return loadMediaLibrary(false);
    if (active === 'activityLog') return loadActivityLog();
    if (active === 'youtubeStudio') return loadYouTubeStudio();
    if (active === 'content') return loadItems(true);
    return Promise.resolve();
  };

  document.addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'r') {
      const active = $('.section.active')?.id;
      if (['artistInsights', 'releaseStudio', 'mediaLibrary', 'activityLog', 'youtubeStudio'].includes(active)) {
        event.preventDefault();
        void refreshCurrentStudioSection();
      }
    }

    if (event.key === 'Escape') {
      const activeElement = document.activeElement;
      if (activeElement && activeElement.matches('input[type="search"]')) {
        activeElement.value = '';
        activeElement.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }
  });

  // ------------------------------------------------------------
  // Additional release quality checks and helpers
  // ------------------------------------------------------------

  const getReleaseCompleteness = (release, metadata = {}) => {
    const checks = [
      Boolean(release?.title),
      Boolean(release?.artwork_url),
      Boolean(release?.file_url || release?.external_url),
      Boolean(metadata.release_date),
      Boolean(metadata.genre),
      Boolean(metadata.isrc),
      Boolean(metadata.spotify_url || metadata.apple_music_url)
    ];
    const completed = checks.filter(Boolean).length;
    return {
      completed,
      total: checks.length,
      percentage: Math.round((completed / checks.length) * 100)
    };
  };

  const describeReleaseCompleteness = (release, metadata = {}) => {
    const result = getReleaseCompleteness(release, metadata);
    if (result.percentage === 100) return 'Release details look complete.';
    return result.completed + ' of ' + result.total + ' release details completed.';
  };

  const getMissingReleaseFields = (release, metadata = {}) => {
    const missing = [];
    if (!release?.title) missing.push('title');
    if (!release?.artwork_url) missing.push('artwork');
    if (!release?.file_url && !release?.external_url) missing.push('audio or listening link');
    if (!metadata.release_date) missing.push('release date');
    if (!metadata.genre) missing.push('genre');
    if (!metadata.isrc) missing.push('ISRC');
    if (!metadata.spotify_url && !metadata.apple_music_url) missing.push('streaming destination');
    return missing;
  };

  const buildReleaseChecklist = (release, metadata = {}) => {
    const missing = getMissingReleaseFields(release, metadata);
    return {
      ready: missing.length === 0,
      missing,
      message: missing.length
        ? 'Still needed: ' + missing.join(', ')
        : 'Core release information is complete.'
    };
  };

  const normalizeCatalogSearch = (value) => String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase()
    .trim();

  const findCatalogDuplicates = () => {
    const seen = new Map();
    const duplicates = [];
    state.items.filter((item) => item.kind === 'release').forEach((item) => {
      const key = normalizeCatalogSearch(item.title);
      if (!key) return;
      if (seen.has(key)) duplicates.push({ first: seen.get(key), duplicate: item });
      else seen.set(key, item);
    });
    return duplicates;
  };

  const getCatalogSummary = () => {
    const releases = state.items.filter((item) => item.kind === 'release');
    const duplicates = findCatalogDuplicates();
    return {
      total: releases.length,
      published: releases.filter((item) => Number(item.published) === 1).length,
      drafts: releases.filter((item) => Number(item.published) !== 1).length,
      withArtwork: releases.filter((item) => Boolean(item.artwork_url)).length,
      withAudio: releases.filter((item) => Boolean(item.file_url)).length,
      withLinks: releases.filter((item) => Boolean(item.external_url)).length,
      duplicates: duplicates.length
    };
  };

  const sortCatalogByReleaseDate = (items, direction = 'desc') => {
    const sorted = [...items];
    return sorted.sort((a, b) => {
      const dateA = Date.parse(a.release_date || a.created_at || 0) || 0;
      const dateB = Date.parse(b.release_date || b.created_at || 0) || 0;
      return direction === 'asc' ? dateA - dateB : dateB - dateA;
    });
  };

  const createReleaseExportRows = () => {
    const headers = [
      'Title', 'Description', 'Website status', 'Created',
      'Audio URL', 'External URL', 'Artwork URL'
    ];
    const rows = state.items.filter((item) => item.kind === 'release').map((item) => [
      item.title,
      item.description,
      Number(item.published) === 1 ? 'Published' : 'Draft',
      item.created_at,
      item.file_url,
      item.external_url,
      item.artwork_url
    ]);
    return [headers, ...rows];
  };

  const exportReleaseCatalog = () => {
    downloadStudioCsv('luka-discography.csv', createReleaseExportRows());
  };

  const getMediaSummary = () => {
    const objects = mediaLibraryState.objects;
    return {
      total: objects.length,
      bytes: objects.reduce((sum, item) => sum + Number(item.size || 0), 0),
      images: objects.filter((item) => mediaFileType(item) === 'image').length,
      audio: objects.filter((item) => mediaFileType(item) === 'audio').length,
      video: objects.filter((item) => mediaFileType(item) === 'video').length,
      other: objects.filter((item) => mediaFileType(item) === 'other').length
    };
  };

  const filterMediaByExtension = (objects, extensions = []) => {
    const allowed = new Set(extensions.map((extension) => String(extension).toLowerCase().replace(/^\./, '')));
    return objects.filter((item) => {
      const name = String(item.name || item.key || '');
      const extension = name.includes('.') ? name.split('.').pop().toLowerCase() : '';
      return allowed.has(extension);
    });
  };

  const sortMediaByUploadDate = (objects, direction = 'desc') => {
    return [...objects].sort((a, b) => {
      const dateA = Date.parse(a.uploaded || 0) || 0;
      const dateB = Date.parse(b.uploaded || 0) || 0;
      return direction === 'asc' ? dateA - dateB : dateB - dateA;
    });
  };

  const buildActivityExportRows = () => {
    return [
      ['Action', 'Entity', 'Entity ID', 'Details', 'Created at'],
      ...activityLogState.entries.map((entry) => [
        entry.action,
        entry.entity,
        entry.entity_id,
        entry.detail,
        entry.created_at
      ])
    ];
  };

  const exportActivityLog = () => {
    downloadStudioCsv('luka-studio-activity.csv', buildActivityExportRows());
  };

  const getActivityCounts = () => {
    const counts = {};
    activityLogState.entries.forEach((entry) => {
      const key = String(entry.entity || 'other');
      counts[key] = (counts[key] || 0) + 1;
    });
    return counts;
  };

  const validateStudioHttpUrl = (value) => {
    if (!value) return true;
    try {
      const url = new URL(value);
      return ['http:', 'https:'].includes(url.protocol);
    } catch {
      return false;
    }
  };

  const normalizeIdentifier = (value) => String(value || '').trim().toUpperCase().replace(/\s+/g, '');

  const normalizeReleaseMetadataPayload = (payload) => {
    const normalized = { ...payload };
    normalized.isrc = normalizeIdentifier(normalized.isrc);
    normalized.upc = String(normalized.upc || '').replace(/\s+/g, '');
    return normalized;
  };

  const isValidReleaseDate = (value) => {
    if (!value) return true;
    const date = new Date(value + 'T00:00:00');
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  };

  const validateReleaseBeforeSave = (payload) => {
    const errors = validateReleaseMetadata(payload);
    if (!isValidReleaseDate(payload.release_date)) errors.push('Release date is not a real calendar date.');
    return errors;
  };

  const getReleasePlatformLinks = (metadata = {}) => [
    { name: 'Spotify', url: metadata.spotify_url },
    { name: 'Apple Music', url: metadata.apple_music_url },
    { name: 'YouTube Music', url: metadata.youtube_music_url },
    { name: 'SoundCloud', url: metadata.soundcloud_url },
    { name: 'TIDAL', url: metadata.tidal_url }
  ].filter((entry) => Boolean(safeExternalLink(entry.url)));

  const renderReleasePlatformSummary = (metadata = {}) => {
    const links = getReleasePlatformLinks(metadata);
    if (!links.length) return 'No platform links added.';
    return links.map((entry) => entry.name).join(' · ');
  };

  const getReleaseMetadataPreview = (release, metadata = {}) => ({
    title: release?.title || 'Untitled release',
    releaseDate: metadata.release_date || 'Date not set',
    type: metadata.release_type || 'single',
    genre: metadata.genre || 'Genre not set',
    platforms: renderReleasePlatformSummary(metadata),
    completeness: getReleaseCompleteness(release, metadata)
  });

  const setReleaseStudioStatus = (message, isError = false) => {
    showStatus('#releaseMetadataStatus', message, isError);
  };

  const setMediaLibraryStatus = (message, isError = false) => {
    showStatus('#mediaLibraryStatus', message, isError);
  };

  const setActivityLogStatus = (message, isError = false) => {
    const target = $('#activityLogList');
    if (!target) return;
    target.dataset.status = isError ? 'error' : 'success';
    target.setAttribute('aria-label', message);
  };

  // Export controls can be invoked by assistive technology or other admin
  // actions without duplicating the CSV encoding implementation.
  $('#releaseStudioReload')?.setAttribute('aria-label', 'Reload releases from the content database');
  $('#mediaLibraryRefresh')?.setAttribute('aria-label', 'Reload uploaded media from Supabase Storage');
  $('#activityLogRefresh')?.setAttribute('aria-label', 'Reload recent studio activity');

  // Prime independent workspaces after authentication without blocking login.
  const warmArtistWorkspace = () => {
    const active = $('.section.active')?.id;
    if (active === 'artistInsights') void loadArtistInsights();
    if (active === 'releaseStudio') void loadReleaseStudio();
    if (active === 'mediaLibrary') void loadMediaLibrary(false);
    if (active === 'activityLog') void loadActivityLog();
  };

  // A small delay lets the shell paint before any non-critical panel is loaded.
  window.requestAnimationFrame(() => {
    if (document.body.classList.contains('auth-checking')) return;
    warmArtistWorkspace();
  });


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
  const authErrorCard = $('#adminAuthError');
  let authRevision = 0;
  let dashboardInitPromise = null;
  // The inline login bootstrap can dispatch its success event while this large
  // bundle is still being evaluated. Defer dashboard startup until every module
  // and its lexical bindings (including media-library renderers) are initialized.
  let adminModulesReady = false;
  let pendingAdminInitialization = false;

  function showLoginGate(message = '') {
    if (adminApp) adminApp.hidden = true;
    document.body.classList.remove('auth-checking');
    if (loginForm) loginForm.hidden = false;
    if (authErrorCard) authErrorCard.hidden = true;
    loginGate?.classList.add('is-visible');
    loginGate?.setAttribute('aria-hidden','false');
    if ($('#adminLoginStatus')) $('#adminLoginStatus').textContent = message;
    if (!message) $('#adminPassword')?.focus({ preventScroll: true });
  }
  function showAuthError(message = 'تعذر الاتصال بالخادم. حاول مرة أخرى.') {
    if (adminApp) adminApp.hidden = true;
    document.body.classList.remove('auth-checking');
    if (loginForm) loginForm.hidden = true;
    if (authErrorCard) authErrorCard.hidden = false;
    if ($('#adminAuthErrorMessage')) $('#adminAuthErrorMessage').textContent = message;
    loginGate?.classList.add('is-visible');
    loginGate?.setAttribute('aria-hidden','false');
  }
  function hideLoginGate() {
    if (adminApp) adminApp.hidden = false;
    document.body.classList.remove('auth-checking');
    if (loginForm) loginForm.hidden = false;
    if (authErrorCard) authErrorCard.hidden = true;
    loginGate?.classList.remove('is-visible');
    loginGate?.setAttribute('aria-hidden','true');
    if ($('#adminLoginStatus')) $('#adminLoginStatus').textContent = '';
  }
  // Ignore an older session check if a newer successful login has already happened.
  window.addEventListener('luka:admin-authenticated', () => {
    authRevision++;
    hideLoginGate();
    if (!adminModulesReady) {
      pendingAdminInitialization = true;
      return;
    }
    void initializeData();
  });
  $('#adminAuthRetry')?.addEventListener('click', () => {
    authRevision++;
    void initialize();
  });
  if (loginForm && loginForm.dataset.authHandler !== 'ready') loginForm.addEventListener('submit', async event => {
    event.preventDefault();
    const restore = setButtonBusy(loginForm.querySelector('button[type="submit"]'),true,'Signing in...');
    try {
      await request('/api/login',{method:'POST',body:JSON.stringify({username:val('adminUsername'),password:val('adminPassword')})});
      // Confirm the browser actually stored and returned the HttpOnly session cookie.
      const session = await request('/api/session',{cache:'no-store'});
      if (!session.authenticated) {
        throw new Error(session.configured === false
          ? 'إعدادات الدخول في Cloudflare غير مكتملة. يلزم ضبط ADMIN_PASSWORD و SESSION_SECRET.'
          : 'تم قبول بيانات الدخول لكن الجلسة لم تُحفظ في المتصفح. جرّب فتح الصفحة في Safari العادي وتأكد من السماح بملفات تعريف الارتباط.');
      }
      loginForm.reset();
      if ($('#adminUsername')) $('#adminUsername').value='LuKa';
      hideLoginGate();
      await initializeData();
    } catch(error) {
      if ($('#adminLoginStatus')) $('#adminLoginStatus').textContent=error.message||'Sign in failed.';
      $('#adminPassword')?.focus();
    } finally { restore(); }
  });
  // Logout is delegated from the document so it remains available if a later
  // dashboard initializer fails before this module finishes binding controls.
  $('#adminLogoutBtn')?.addEventListener('click', async () => {
    const button = $('#adminLogoutBtn');
    if (button) button.disabled = true;
    try {
      await request('/api/logout', { method: 'POST' });
      window.location.replace('/admin/?signed_out=1');
    } catch (error) {
      if (button) button.disabled = false;
      showStatus('#adminLoginStatus', error.message || 'Could not sign out. Please try again.', true);
      console.error('Admin logout failed:', error);
    }
  });
  async function loadAnalytics() {
    try {
      const data = await request('/api/admin/analytics?range=30');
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

  const diagnosticTableLabels = {
    content: 'Discography', settings: 'Site settings', studio_library: 'Audio / Video / Frequency',
    release_metadata: 'Release metadata', site_visits: 'Visitor analytics',
    studio_activity: 'Activity log', tickets: 'Support inbox', admin_sessions: 'Admin sessions',
    youtube_oauth: 'YouTube connection', youtube_oauth_states: 'YouTube login states'
  };

  async function loadSystemDiagnostics() {
    const status = $('#systemDiagnosticsStatus');
    const grid = $('#systemDiagnosticsGrid');
    if (status) status.textContent = 'Checking Supabase database and Storage…';
    if (grid) grid.innerHTML = '';
    try {
      const result = await request('/api/admin/diagnostics', { cache: 'no-store' });
      if (grid) {
        grid.innerHTML = Object.entries(diagnosticTableLabels).map(([key, label]) => {
          const passed = result.checks?.[key] === true;
          const count = result.counts?.[key];
          return '<article class="system-health-item ' + (passed ? 'is-ok' : 'is-error') + '"><span>' +
            escapeHtml(label) + '</span><strong>' + (passed ? Number(count || 0).toLocaleString() : 'Unavailable') +
            '</strong><small>' + (passed ? 'Supabase responding' : escapeHtml(result.errors?.[key] || 'Check failed')) + '</small></article>';
        }).join('') +
        '<article class="system-health-item ' + (result.writeProbe ? 'is-ok' : 'is-error') + '"><span>Supabase write / read / delete</span><strong>' +
          (result.writeProbe ? 'PASS' : 'FAIL') + '</strong><small>' +
          escapeHtml(result.probeError || (result.writeProbe ? 'Temporary probe cleaned up' : 'Probe did not complete')) +
        '</small></article>' +
        '<article class="system-health-item ' + (result.storageProbe ? 'is-ok' : 'is-error') + '"><span>Supabase Storage upload / download / delete</span><strong>' +
          (result.storageProbe ? 'PASS' : 'FAIL') + '</strong><small>' +
          escapeHtml(result.storageError || (result.storageProbe ? 'Temporary file cleaned up' : 'Storage probe did not complete')) +
        '</small></article>';
      }
      if (status) {
        status.textContent = result.ok
          ? 'All database checks passed · ' + new Date(result.checkedAt).toLocaleString()
          : 'Some database checks failed. Review the results below.';
        status.classList.toggle('is-error', !result.ok);
        status.classList.toggle('is-ok', Boolean(result.ok));
      }
    } catch (error) {
      if (status) {
        status.textContent = error.message || 'Unable to run database diagnostics.';
        status.classList.add('is-error');
      }
    }
  }

  $('#systemDiagnosticsRefresh')?.addEventListener('click', loadSystemDiagnostics);

  async function initializeData() {
    if (dashboardInitPromise) return dashboardInitPromise;
    dashboardInitPromise = (async () => {
      // Prioritize the dashboard's lightweight essentials. Load large lists after
      // the first render so a slow tickets/content query cannot hold the whole UI.
      await Promise.allSettled([loadSettings(), loadAnalytics(), loadSystemDiagnostics()]);

      const active = $('.nav-item.active[data-section]')?.dataset.section;
      if (active) setText('#pageTitle', tabTitles[active] || 'Control Room');
      if (active === 'youtubeStudio') { void loadYouTubeStudio(); void refreshYouTubeUploadConnection(); }
      if (active === 'audioLibrary') void loadStudioLibrary('audio');
      if (active === 'videoLibrary') void loadStudioLibrary('video');
      if (active === 'frequencyLibrary') void loadStudioLibrary('frequency');
      if (active === 'backgroundSound') void loadBackgroundSoundSettings();

      // Warm the content and inbox lists in the background after the dashboard is usable.
      void Promise.allSettled([loadItems(), loadTickets()]);
      if (active === 'artistInsights') void loadArtistInsights();
      if (active === 'releaseStudio') void loadReleaseStudio();
      if (active === 'mediaLibrary') void loadMediaLibrary(false);
      if (active === 'activityLog') void loadActivityLog();
    })();
    try { return await dashboardInitPromise; }
    finally { dashboardInitPromise = null; }
  }

  // Dedicated artist library: audio, video and frequency sessions are stored
  // independently from the legacy Discography records.
  const studioLibraryCache = { audio: [], video: [], frequency: [] };
  const studioLibrarySelected = { audio: new Set(), video: new Set(), frequency: new Set() };
  const libraryLabels = { audio: 'audio', video: 'video', frequency: 'frequency session' };
  const htmlSafe = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const libraryUrl = value => { const raw=String(value||''); return raw.startsWith('/media/uploads/') || /^https:\/\/[^\s"'<>]+$/i.test(raw) ? htmlSafe(raw) : ''; };
  async function loadStudioLibrary(category) {
    const list = $('#'+category+'LibraryList');
    if (list) list.innerHTML = '<div class="studio-empty">Loading your library…</div>';
    try {
      const data = await request('/api/admin/studio-library?category='+encodeURIComponent(category));
      studioLibraryCache[category] = Array.isArray(data.items) ? data.items : [];
      studioLibrarySelected[category].clear(); renderStudioLibrary(category);
    } catch (error) { if (list) list.innerHTML = '<div class="studio-empty">'+htmlSafe(error.message)+'</div>'; }
  }
  function renderStudioLibrary(category) {
    const list = $('#'+category+'LibraryList'); if (!list) return;
    const query=String($('[data-library-search="'+category+'"]')?.value||'').trim().toLowerCase(), filter=$('[data-library-filter="'+category+'"]')?.value||'all', sort=$('[data-library-sort="'+category+'"]')?.value||'newest', all=studioLibraryCache[category];
    const count=$('#'+category+'LibraryCount');if(count)count.textContent=String(all.length);
    let items=all.filter(item=>(String(item.title||'')+' '+String(item.description||'')).toLowerCase().includes(query)&&(filter==='all'||(Number(item.published)?'published':'draft')===filter));
    items=[...items].sort((a,b)=>sort==='oldest'?String(a.created_at||'').localeCompare(String(b.created_at||'')):sort==='title'?String(a.title||'').localeCompare(String(b.title||'')):sort==='order'?Number(a.sort_order||0)-Number(b.sort_order||0):String(b.created_at||'').localeCompare(String(a.created_at||'')));
    const selected=studioLibrarySelected[category],bulk=$('[data-library-bulkbar="'+category+'"]');
    if(bulk){bulk.classList.toggle('has-selection',selected.size>0);setText('[data-library-selected-count="'+category+'"]',selected.size+' selected');}
    const selectAll=$('[data-library-select-all="'+category+'"]');
    if(selectAll){selectAll.checked=items.length>0&&items.every(item=>selected.has(Number(item.id)));selectAll.indeterminate=items.some(item=>selected.has(Number(item.id)))&&!selectAll.checked;}
    if(!items.length){list.innerHTML='<div class="studio-empty">'+(query||filter!=='all'?'No items match these filters.':'Nothing here yet. Add your first '+libraryLabels[category]+'.')+'</div>';return;}
    list.innerHTML=items.map(item=>{
      const id=Number(item.id),art=libraryUrl(item.artwork_url)?'<img src="'+libraryUrl(item.artwork_url)+'" alt="" loading="lazy">':'<span class="library-item-placeholder">'+(category==='video'?'▷':'♫')+'</span>',external=/^https:\/\/[^\s"'<>]+$/i.test(item.external_url||'')?htmlSafe(item.external_url):'',media=libraryUrl(item.media_url),isSelected=selected.has(id);
      return '<article class="library-item '+(isSelected?'is-selected':'')+'" data-library-id="'+id+'"><label class="library-item-select" aria-label="Select '+htmlSafe(item.title)+'"><input type="checkbox" data-library-select="'+id+'" '+(isSelected?'checked':'')+'></label><div class="library-item-art">'+art+'</div><div class="library-item-copy"><strong>'+htmlSafe(item.title)+'</strong><small>'+htmlSafe(item.description||'No description added')+'</small><span class="library-item-meta">'+(Number(item.published)?'PUBLISHED':'DRAFT')+' · '+(media?'UPLOADED FILE':external?'EXTERNAL LINK':'NO MEDIA')+' · ORDER '+Number(item.sort_order||0)+'</span></div><div class="library-item-actions">'+(media?'<button type="button" data-library-play="'+id+'" class="btn btn-ghost">Preview</button>':'')+(external?'<a class="btn btn-ghost" href="'+external+'" target="_blank" rel="noopener noreferrer">Open ↗</a>':'')+'<button type="button" data-library-toggle="'+id+'" class="btn btn-ghost">'+(Number(item.published)?'Unpublish':'Publish')+'</button><button type="button" data-library-duplicate="'+id+'" class="btn btn-ghost">Duplicate</button><button type="button" data-library-edit="'+id+'" class="btn btn-ghost">Edit</button><button type="button" data-library-delete="'+id+'" class="btn btn-ghost danger">Delete</button></div><div class="library-item-preview" data-library-preview="'+id+'" hidden>'+(media?(category==='video'?'<video controls playsinline preload="metadata" src="'+media+'"></video>':'<audio controls preload="metadata" src="'+media+'"></audio>'):'')+'</div></article>';
    }).join('');
  }
  async function uploadStudioFile(file) {
    if(!file)return '';const form=new FormData();form.append('file',file);
    const response=await fetch('/api/admin/upload',{method:'POST',credentials:'same-origin',body:form,cache:'no-store'});let data={};try{data=await response.json();}catch{}
    if(!response.ok)throw new Error(data.error||'Upload failed ('+response.status+').');return data.url||'';
  }
  document.querySelectorAll('[data-library-form]').forEach(form=>{
    const category=form.dataset.libraryForm, preview=form.querySelector('[data-library-upload-preview]');
    const mediaInput=form.querySelector('[name="media"]'),artInput=form.querySelector('[name="artwork"]');
    const localUrls=[];
    const showLocalPreview=()=>{
      if(!preview)return;
      localUrls.forEach(url=>URL.revokeObjectURL(url));localUrls.length=0;
      const media=mediaInput?.files?.[0],art=artInput?.files?.[0];let markup='';
      if(art&&art.type.startsWith('image/')){const url=URL.createObjectURL(art);localUrls.push(url);markup+='<figure><img src="'+url+'" alt="Artwork preview"><figcaption>NEW ARTWORK</figcaption></figure>';}
      if(media){const url=URL.createObjectURL(media);localUrls.push(url);markup+=category==='video'?'<figure><video controls playsinline src="'+url+'"></video><figcaption>VIDEO PREVIEW</figcaption></figure>':'<figure><audio controls src="'+url+'"></audio><figcaption>AUDIO PREVIEW</figcaption></figure>';}
      preview.innerHTML=markup;preview.hidden=!markup;
    };
    mediaInput?.addEventListener('change',showLocalPreview);artInput?.addEventListener('change',showLocalPreview);
    form.addEventListener('reset',()=>{localUrls.forEach(url=>URL.revokeObjectURL(url));localUrls.length=0;if(preview){preview.innerHTML='';preview.hidden=true;}});
    form.addEventListener('submit',async event=>{
      event.preventDefault();const category=form.dataset.libraryForm,data=new FormData(form),status=form.querySelector('[data-library-status]'),button=form.querySelector('button[type="submit"]'),restore=setButtonBusy(button,true,'Saving…');
      try{
        let mediaUrl=form.dataset.currentMedia||'',artworkUrl=form.dataset.currentArtwork||'';const mediaFile=data.get('media'),artworkFile=data.get('artwork');
        if(mediaFile instanceof File&&mediaFile.size)mediaUrl=await uploadStudioFile(mediaFile);
        if(artworkFile instanceof File&&artworkFile.size)artworkUrl=await uploadStudioFile(artworkFile);
        const payload={category,title:String(data.get('title')||'').trim(),description:String(data.get('description')||'').trim(),media_url:mediaUrl,external_url:String(data.get('external_url')||'').trim(),artwork_url:artworkUrl,published:data.get('published')==='on'?1:0,sort_order:Math.max(0,Number(data.get('sort_order'))||0)};
        if(!payload.title)throw new Error('اكتب عنوان المحتوى أولاً.');
        if(!payload.media_url&&!payload.external_url)throw new Error('ارفع ملفًا أو أضف رابطًا للمحتوى.');
        if(payload.external_url&&!/^https:\/\//i.test(payload.external_url))throw new Error('استخدم رابط HTTPS صالحًا.');
        const id=String(data.get('id')||'');await request(id?'/api/admin/studio-library/'+encodeURIComponent(id):'/api/admin/studio-library',{method:id?'PUT':'POST',body:JSON.stringify(payload)});
        form.reset();delete form.dataset.currentMedia;delete form.dataset.currentArtwork;form.querySelector('[name="id"]').value='';form.querySelector('button[type="submit"]').textContent='Save '+category;
        if(status)status.textContent='Saved successfully.';await loadStudioLibrary(category);
      }catch(error){if(status)status.textContent=error.message||'Save failed.';}finally{restore();}
    });
    form.addEventListener('reset',()=>{delete form.dataset.currentMedia;delete form.dataset.currentArtwork;setTimeout(()=>{const id=form.querySelector('[name="id"]');if(id)id.value='';form.querySelector('button[type="submit"]').textContent='Save '+form.dataset.libraryForm;},0);});
  });
  document.querySelectorAll('[data-library-search],[data-library-filter],[data-library-sort]').forEach(input=>input.addEventListener(input.matches('[data-library-search]')?'input':'change',()=>renderStudioLibrary(input.dataset.librarySearch||input.dataset.libraryFilter||input.dataset.librarySort)));
  document.querySelectorAll('[data-library-refresh]').forEach(button=>button.addEventListener('click',()=>loadStudioLibrary(button.dataset.libraryRefresh)));
  document.querySelectorAll('[data-library-select-all]').forEach(input=>input.addEventListener('change',()=>{
    const category=input.dataset.librarySelectAll,query=String($('[data-library-search="'+category+'"]')?.value||'').toLowerCase(),filter=$('[data-library-filter="'+category+'"]')?.value||'all';
    studioLibraryCache[category].filter(item=>(String(item.title||'')+' '+String(item.description||'')).toLowerCase().includes(query)&&(filter==='all'||(Number(item.published)?'published':'draft')===filter)).forEach(item=>input.checked?studioLibrarySelected[category].add(Number(item.id)):studioLibrarySelected[category].delete(Number(item.id)));renderStudioLibrary(category);
  }));
  document.querySelectorAll('[data-library-bulk]').forEach(button=>button.addEventListener('click',async()=>{
    const category=button.dataset.libraryCategory,action=button.dataset.libraryBulk,ids=[...studioLibrarySelected[category]];if(!ids.length)return;if(action==='delete'&&!confirm('Delete '+ids.length+' selected items?'))return;
    const restore=setButtonBusy(button,true,'Working…');
    try{for(const id of ids){if(action==='delete')await request('/api/admin/studio-library/'+id,{method:'DELETE'});else{const item=studioLibraryCache[category].find(row=>Number(row.id)===id);if(item)await request('/api/admin/studio-library/'+id,{method:'PUT',body:JSON.stringify({...item,published:action==='publish'?1:0})});}}await loadStudioLibrary(category);}
    catch(error){alert(error.message||'Bulk action failed.');}finally{restore();}
  }));
  document.querySelectorAll('[data-library-section]').forEach(section=>section.addEventListener('click',async event=>{
    const category=section.dataset.librarySection,action=event.target.closest('[data-library-edit],[data-library-delete],[data-library-play],[data-library-toggle],[data-library-duplicate]'),selection=event.target.closest('[data-library-select]');
    if(selection){const id=Number(selection.dataset.librarySelect);selection.checked?studioLibrarySelected[category].add(id):studioLibrarySelected[category].delete(id);renderStudioLibrary(category);return;}if(!action)return;
    const id=Number(action.dataset.libraryEdit||action.dataset.libraryDelete||action.dataset.libraryPlay||action.dataset.libraryToggle||action.dataset.libraryDuplicate),item=studioLibraryCache[category].find(entry=>Number(entry.id)===id);if(!item)return;
    if(action.hasAttribute('data-library-play')){const preview=$('[data-library-preview="'+id+'"]');if(preview){const show=preview.hidden;section.querySelectorAll('.library-item-preview').forEach(node=>{node.hidden=true;node.querySelectorAll('audio,video').forEach(player=>player.pause());});preview.hidden=!show;if(show)preview.querySelector('audio,video')?.play().catch(()=>{});}return;}
    if(action.hasAttribute('data-library-toggle')){try{await request('/api/admin/studio-library/'+id,{method:'PUT',body:JSON.stringify({...item,published:Number(item.published)?0:1})});await loadStudioLibrary(category);}catch(error){alert(error.message);}return;}
    if(action.hasAttribute('data-library-duplicate')){try{await request('/api/admin/studio-library',{method:'POST',body:JSON.stringify({...item,title:item.title+' (Copy)',published:0,sort_order:Number(item.sort_order||0)+1})});await loadStudioLibrary(category);}catch(error){alert(error.message);}return;}
    if(action.hasAttribute('data-library-delete')){if(!confirm('Delete "'+item.title+'"?'))return;try{await request('/api/admin/studio-library/'+id,{method:'DELETE'});await loadStudioLibrary(category);}catch(error){alert(error.message);}return;}
    const form=$('[data-library-form="'+category+'"]');if(!form)return;
    form.querySelector('[name="id"]').value=item.id;form.querySelector('[name="title"]').value=item.title||'';form.querySelector('[name="description"]').value=item.description||'';form.querySelector('[name="external_url"]').value=item.external_url||'';form.querySelector('[name="published"]').checked=Number(item.published)!==0;
    if(form.querySelector('[name="sort_order"]'))form.querySelector('[name="sort_order"]').value=Number(item.sort_order||0);
    form.dataset.currentMedia=item.media_url||'';form.dataset.currentArtwork=item.artwork_url||'';form.querySelector('button[type="submit"]').textContent='Save changes';form.scrollIntoView({behavior:'smooth',block:'start'});
  }));
  // Background Sound — isolated, resilient controls. Keep this setup independent
  // from the other dashboard modules so a library widget cannot disable these controls.
  const backgroundSoundForm = $('#backgroundSoundForm');
  // `initializeData()` may be triggered by an auth event while this module is booting.
  // Use a hoisted binding so early callbacks cannot hit a lexical TDZ.
  var backgroundSoundFile = $('#backgroundSoundFile');
  const backgroundSoundPreview = $('#backgroundSoundPreview');
  const backgroundPreviewWrap = $('#backgroundPreviewWrap');
  let backgroundPreviewObjectUrl = '';

  function updateBackgroundRange(input, output, suffix = '%') {
    if (!input || !output) return;
    const min = Number(input.min || 0), max = Number(input.max || 100);
    const value = Math.min(max, Math.max(min, Number(input.value) || 0));
    const percent = max === min ? 0 : ((value - min) / (max - min)) * 100;
    output.value = value + suffix;
    output.textContent = value + suffix;
    input.style.setProperty('--range-progress', percent + '%');
    input.setAttribute('aria-valuetext', value + suffix);
  }

  function updateBackgroundPreviewVolume() {
    const player = backgroundSoundPreview;
    applyBackgroundPreviewMix();
  }

  let backgroundAudioContext = null;
  let backgroundAudioGraph = null;
  let backgroundAudioGraphFailed = false;

  function applyBackgroundPreviewMix() {
    const player = backgroundSoundPreview;
    if (!player) return;
    const volume = Math.max(0, Math.min(0.25, Number($('#backgroundSoundVolume')?.value ?? 8) / 100));
    const echo = Math.max(0, Math.min(0.35, Number($('#backgroundSoundEcho')?.value ?? 12) / 100));
    if (backgroundAudioGraph) {
      const now = backgroundAudioContext.currentTime;
      backgroundAudioGraph.master.gain.setTargetAtTime(volume, now, 0.035);
      backgroundAudioGraph.dry.gain.setTargetAtTime(1 - echo * 0.55, now, 0.035);
      backgroundAudioGraph.wet.gain.setTargetAtTime(echo * 0.8, now, 0.035);
      backgroundAudioGraph.feedback.gain.setTargetAtTime(Math.min(0.28, echo * 0.7), now, 0.035);
      player.volume = 1;
    } else {
      player.volume = volume;
    }
    const orb = $('#backgroundAmbientOrb');
    if (orb) {
      orb.style.setProperty('--ambient-level', String(volume / 0.25));
      orb.style.setProperty('--ambient-echo', String(echo / 0.35));
    }
  }

  async function prepareBackgroundPreviewAudio() {
    const player = backgroundSoundPreview;
    if (!player || backgroundAudioGraph || backgroundAudioGraphFailed) return;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass || !window.MediaElementAudioSourceNode && !AudioContextClass) {
      backgroundAudioGraphFailed = true;
      return;
    }
    try {
      backgroundAudioContext = new AudioContextClass();
      const source = backgroundAudioContext.createMediaElementSource(player);
      const master = backgroundAudioContext.createGain();
      const dry = backgroundAudioContext.createGain();
      const delay = backgroundAudioContext.createDelay(1);
      const feedback = backgroundAudioContext.createGain();
      const wet = backgroundAudioContext.createGain();
      delay.delayTime.value = 0.22;
      source.connect(dry);
      dry.connect(master);
      source.connect(delay);
      delay.connect(feedback);
      feedback.connect(delay);
      delay.connect(wet);
      wet.connect(master);
      master.connect(backgroundAudioContext.destination);
      backgroundAudioGraph = { source, master, dry, delay, feedback, wet };
      await backgroundAudioContext.resume();
      applyBackgroundPreviewMix();
    } catch (error) {
      backgroundAudioGraphFailed = true;
      backgroundAudioGraph = null;
      if (backgroundAudioContext) { try { await backgroundAudioContext.close(); } catch {} }
      backgroundAudioContext = null;
      player.volume = Math.max(0, Math.min(0.25, Number($('#backgroundSoundVolume')?.value ?? 8) / 100));
      console.warn('Background preview effects unavailable; using standard audio preview.', error);
    }
  }

  backgroundSoundPreview?.addEventListener('play', async () => {
    await prepareBackgroundPreviewAudio();
    if (backgroundAudioContext?.state === 'suspended') {
      try { await backgroundAudioContext.resume(); } catch {}
    }
    applyBackgroundPreviewMix();
    $('#backgroundAmbientOrb')?.classList.add('is-playing');
    setText('#backgroundPreviewState', 'PLAYING PREVIEW');
  });
  ['pause', 'ended'].forEach(type => backgroundSoundPreview?.addEventListener(type, () => {
    $('#backgroundAmbientOrb')?.classList.remove('is-playing');
    setText('#backgroundPreviewState', 'PREVIEW PAUSED');
  }));

  function setBackgroundTrackState(hasTrack, label) {
    setText('#backgroundSoundFileName', label || (hasTrack ? 'Background track is ready' : 'No background track selected'));
    setText('#backgroundTrackState', hasTrack ? 'TRACK READY' : 'NO TRACK LOADED');
    $('#backgroundTrackState')?.classList.toggle('is-ready', Boolean(hasTrack));
    if (backgroundPreviewWrap) backgroundPreviewWrap.hidden = !hasTrack;
    if ($('#backgroundAmbientOrb')) $('#backgroundAmbientOrb').classList.toggle('has-track', Boolean(hasTrack));
  }

  async function loadBackgroundSoundSettings() {
    try {
      const data = await request('/api/admin/settings');
      const settings = data.settings || {};
      const enabled = $('#backgroundSoundEnabled');
      const volume = $('#backgroundSoundVolume');
      const echo = $('#backgroundSoundEcho');
      if (enabled) enabled.checked = settings.background_audio_enabled === '1';
      if (volume) { volume.value = settings.background_audio_volume ?? '8'; updateBackgroundRange(volume, $('#backgroundVolumeValue')); }
      if (echo) { echo.value = settings.background_audio_echo ?? '12'; updateBackgroundRange(echo, $('#backgroundEchoValue')); }
      const url = settings.background_audio_url || '';
      if (backgroundSoundFile) backgroundSoundFile.dataset.currentUrl = url;
      if (backgroundSoundPreview) {
        backgroundSoundPreview.pause();
        backgroundSoundPreview.src = url;
        backgroundSoundPreview.load();
      }
      setBackgroundTrackState(Boolean(url), url ? 'Background track is saved' : 'No background track selected');
      setText('#backgroundPreviewState', 'READY TO PREVIEW');
      setText('#backgroundUploadLabel', url ? 'Replace audio file' : 'Choose an audio file');
      setText('#backgroundUploadMeta', url ? 'A saved track is connected' : 'Upload a loop for the website ambience');
      updateBackgroundPreviewVolume();
    } catch (error) {
      showStatus('#backgroundSoundStatus', error.message, true);
    }
  }

  [[$('#backgroundSoundVolume'), $('#backgroundVolumeValue')], [$('#backgroundSoundEcho'), $('#backgroundEchoValue')]].forEach(([input, output]) => {
    if (!input) return;
    const sync = () => {
      updateBackgroundRange(input, output);
      updateBackgroundPreviewVolume();
    };
    input.addEventListener('input', sync, { passive: true });
    input.addEventListener('change', sync);
    sync();
  });

  $('#backgroundSoundEnabled')?.addEventListener('change', event => {
    const enabled = event.currentTarget.checked;
    const hint = $('#backgroundAmbientToggleHint');
    if (hint) hint.textContent = enabled
      ? 'Ambient playback is enabled for the public website. Save to publish this setting.'
      : 'Ambient playback is disabled on the public website. Save to apply this setting.';
    $('#backgroundSoundForm')?.classList.toggle('ambient-enabled', enabled);
  });

  backgroundSoundFile?.addEventListener('change', () => {
    const file = backgroundSoundFile.files?.[0];
    if (!file) return;
    if (backgroundPreviewObjectUrl) URL.revokeObjectURL(backgroundPreviewObjectUrl);
    backgroundPreviewObjectUrl = URL.createObjectURL(file);
    if (backgroundSoundPreview) {
      backgroundSoundPreview.src = backgroundPreviewObjectUrl;
      backgroundSoundPreview.load();
    }
    setBackgroundTrackState(true, file.name);
    setText('#backgroundPreviewState', 'READY TO PREVIEW');
    setText('#backgroundUploadLabel', 'Selected: ' + file.name);
    setText('#backgroundUploadMeta', (file.size / (1024 * 1024)).toFixed(1) + ' MB · Ready to upload');
    updateBackgroundPreviewVolume();
    showStatus('#backgroundSoundStatus', 'Preview ready. Save to publish this track.');
  });

  $('#backgroundSoundRemove')?.addEventListener('click', () => {
    if (backgroundSoundFile) { backgroundSoundFile.value = ''; backgroundSoundFile.dataset.currentUrl = ''; }
    if (backgroundPreviewObjectUrl) { URL.revokeObjectURL(backgroundPreviewObjectUrl); backgroundPreviewObjectUrl = ''; }
    if (backgroundSoundPreview) { backgroundSoundPreview.pause(); backgroundSoundPreview.removeAttribute('src'); backgroundSoundPreview.load(); }
    const enabled = $('#backgroundSoundEnabled');
    if (enabled) enabled.checked = false;
    setBackgroundTrackState(false);
    setText('#backgroundPreviewState', 'NO PREVIEW');
    setText('#backgroundUploadLabel', 'Choose an audio file');
    setText('#backgroundUploadMeta', 'No track selected · Upload a new loop');
    showStatus('#backgroundSoundStatus', 'Track removed from this draft. Save to apply the change.');
  });

  backgroundSoundForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = $('#backgroundSoundSave');
    const restore = setButtonBusy(button, true, 'Saving…');
    try {
      let audioUrl = backgroundSoundFile?.dataset.currentUrl || '';
      const file = backgroundSoundFile?.files?.[0];
      if (file) audioUrl = await uploadStudioFile(file);
      const body = {
        background_audio_url: audioUrl,
        background_audio_enabled: $('#backgroundSoundEnabled')?.checked ? '1' : '0',
        background_audio_volume: String($('#backgroundSoundVolume')?.value ?? 8),
        background_audio_echo: String($('#backgroundSoundEcho')?.value ?? 12)
      };
      await request('/api/admin/settings', { method: 'PUT', body: JSON.stringify(body) });
      if (backgroundSoundFile) backgroundSoundFile.dataset.currentUrl = audioUrl;
      if (backgroundSoundPreview && audioUrl && !file) backgroundSoundPreview.src = audioUrl;
      setBackgroundTrackState(Boolean(audioUrl), audioUrl ? 'Background track is saved' : 'No background track selected');
      setText('#backgroundUploadLabel', audioUrl ? 'Replace audio file' : 'Choose an audio file');
      setText('#backgroundUploadMeta', audioUrl ? 'Your ambience is saved and ready' : 'No track selected · Upload a new loop');
      showStatus('#backgroundSoundStatus', 'Background sound settings saved successfully.');
      if (backgroundPreviewObjectUrl) { URL.revokeObjectURL(backgroundPreviewObjectUrl); backgroundPreviewObjectUrl = ''; }
      if (backgroundSoundFile) backgroundSoundFile.value = '';
    } catch (error) {
      showStatus('#backgroundSoundStatus', error.message || 'Could not save background sound.', true);
    } finally {
      restore();
    }
  });

  async function initialize() {
    const revisionAtStart = authRevision;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch('/api/session', {
        credentials: 'same-origin',
        cache: 'no-store',
        signal: controller.signal
      });
      const session = await response.json().catch(() => ({}));
      // A login completed while this request was in flight; its result is stale.
      if (revisionAtStart !== authRevision) return;
      if (!response.ok && response.status !== 401) {
        showAuthError(session.error || 'تعذر التحقق من الجلسة بسبب خطأ في الخادم (' + response.status + '). لم يتم تسجيل خروجك. أعد المحاولة.');
        return;
      }
      if (response.status === 401 || session.authenticated !== true) {
        showLoginGate(session.configured === false
          ? 'إعدادات دخول الإدارة غير مكتملة في Cloudflare. راجع ADMIN_PASSWORD و SESSION_SECRET.'
          : '');
        return;
      }
      hideLoginGate();
      await initializeData();
    } catch (error) {
      if (revisionAtStart !== authRevision) return;
      showAuthError(error?.name === 'AbortError'
        ? 'انتهت مهلة الاتصال بالخادم. لم يتم إنهاء جلستك؛ أعد المحاولة.'
        : 'تعذر الاتصال بالخادم. لم يتم إنهاء جلستك؛ تحقق من الاتصال ثم أعد المحاولة.');
    } finally {
      window.clearTimeout(timeout);
    }
  }
  // Mark the dashboard bundle ready only after all module declarations and
  // event bindings above have completed; replay an early successful login once.
  adminModulesReady = true;
  if (pendingAdminInitialization) {
    pendingAdminInitialization = false;
    void initializeData();
  }
  initialize();
})();
