/**
 * ============================================================================
 * LuKa® - Main JavaScript (Full Version)
 * ============================================================================
 */

(() => {
  'use strict';

  // ==========================================
  // CONFIG
  // ==========================================
  const CONFIG = {
    api: {
      public: '/api/public',
      youtube: '/api/youtube',
      tickets: '/api/public/tickets',
      timeout: 15000,
    },
    debug: true,
  };

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hasFinePointer = window.matchMedia('(pointer: fine)').matches;

  const log = (...a) => CONFIG.debug && console.log('%c[LuKa]', 'color:#4ade80;font-weight:bold', ...a);
  const logError = (...a) => CONFIG.debug && console.error('%c[LuKa Error]', 'color:#f87171;font-weight:bold', ...a);

  // ==========================================
  // UTILITIES
  // ==========================================
  async function fetchJSON(url, options = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), CONFIG.api.timeout);
    try {
      const res = await fetch(url, {
        ...options,
        signal: controller.signal,
        headers: { accept: 'application/json', ...(options.headers || {}) }
      });
      clearTimeout(timer);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      return data;
    } catch (e) {
      clearTimeout(timer);
      throw e;
    }
  }

  function formatNumber(n) {
    const num = Number(n);
    if (!num) return '0';
    if (num >= 1e6) return (num / 1e6).toFixed(1) + 'M';
    if (num >= 1e3) return (num / 1e3).toFixed(1) + 'K';
    return String(num);
  }

  function safeURL(url) {
    if (!url) return '';
    try {
      const u = new URL(url, location.origin);
      return ['http:', 'https:'].includes(u.protocol) ? u.href : '';
    } catch { return ''; }
  }

  // ==========================================
  // 1. PRELOADER
  // ==========================================
  function initPreloader() {
    const pre = $('#preloader');
    if (!pre) return;
    let hidden = false;
    const hide = () => {
      if (hidden) return;
      hidden = true;
      pre.classList.add('hidden');
      setTimeout(() => { pre.style.display = 'none'; document.body.style.overflow = ''; }, 900);
    };
    document.body.style.overflow = 'hidden';
    if (document.readyState === 'complete') setTimeout(hide, 800);
    else window.addEventListener('load', () => setTimeout(hide, 800));
    setTimeout(hide, 4000);
  }

  // ==========================================
  // 2. CUSTOM CURSOR
  // ==========================================
  function initCursor() {
    const dot = $('#cursor'), fol = $('#cursorFollower');
    if (!dot || !fol || !hasFinePointer || prefersReducedMotion) return;
    let mx = 0, my = 0, dx = 0, dy = 0, fx = 0, fy = 0, animating = false;
    const animate = () => {
      dx += (mx - dx) * 0.5; dy += (my - dy) * 0.5;
      dot.style.transform = `translate(${dx}px, ${dy}px)`;
      fx += (mx - fx) * 0.15; fy += (my - fy) * 0.15;
      fol.style.transform = `translate(${fx}px, ${fy}px)`;
      if (Math.abs(mx - dx) > 0.1 || Math.abs(my - dy) > 0.1) requestAnimationFrame(animate);
      else animating = false;
    };
    document.addEventListener('mousemove', e => {
      mx = e.clientX; my = e.clientY;
      if (!animating) { animating = true; requestAnimationFrame(animate); }
    }, { passive: true });
    const hoverSel = 'a, button, input, textarea, select, .yt-card, .play-btn, .gallery-item';
    document.addEventListener('mouseover', e => {
      if (e.target.closest && e.target.closest(hoverSel)) document.body.classList.add('cursor-hover');
    });
    document.addEventListener('mouseout', e => {
      if (e.target.closest && e.target.closest(hoverSel)) document.body.classList.remove('cursor-hover');
    });
  }

  // ==========================================
  // 3. SCROLL PROGRESS
  // ==========================================
  function initScrollProgress() {
    const bar = document.createElement('div');
    bar.className = 'scroll-progress';
    bar.setAttribute('aria-hidden', 'true');
    document.body.appendChild(bar);
    let tick = false;
    const upd = () => {
      const t = window.scrollY;
      const h = document.documentElement.scrollHeight - window.innerHeight;
      bar.style.width = `${h > 0 ? Math.min(100, (t / h) * 100) : 0}%`;
      tick = false;
    };
    window.addEventListener('scroll', () => { if (!tick) { requestAnimationFrame(upd); tick = true; } }, { passive: true });
    upd();
  }

  // ==========================================
  // 4. NAVIGATION
  // ==========================================
  function initNav() {
    const btn = $('#menuBtn'), nav = $('#nav');
    if (!btn || !nav) return;
    let open = false;
    const setOpen = (v) => {
      open = v;
      nav.classList.toggle('active', v);
      btn.classList.toggle('active', v);
      btn.setAttribute('aria-expanded', String(v));
      document.body.style.overflow = v ? 'hidden' : '';
    };
    btn.addEventListener('click', () => setOpen(!open));
    $$('a', nav).forEach(a => a.addEventListener('click', () => setOpen(false)));
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && open) setOpen(false); });
  }

  // ==========================================
  // 5. SCROLL REVEAL
  // ==========================================
  function initReveal() {
    const els = $$('.reveal');
    if (!els.length) return;
    if (!('IntersectionObserver' in window) || prefersReducedMotion) {
      els.forEach(el => el.classList.add('visible'));
      return;
    }
    const obs = new IntersectionObserver(entries => {
      entries.forEach(e => {
        if (e.isIntersecting) { e.target.classList.add('visible'); obs.unobserve(e.target); }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -50px 0px' });
    els.forEach(el => obs.observe(el));
  }

  // ==========================================
  // 6. MAGNETIC BUTTONS
  // ==========================================
  function initMagnetic() {
    if (!hasFinePointer || prefersReducedMotion) return;
    $$('.magnetic, .btn-circle').forEach(btn => {
      btn.addEventListener('mousemove', e => {
        const r = btn.getBoundingClientRect();
        const x = (e.clientX - r.left - r.width / 2) * 0.3;
        const y = (e.clientY - r.top - r.height / 2) * 0.3;
        btn.style.transform = `translate(${x}px, ${y}px)`;
      });
      btn.addEventListener('mouseleave', () => { btn.style.transform = 'translate(0,0)'; });
    });
  }

  // ==========================================
  // 7. YOUTUBE INTEGRATION ⭐
  // ==========================================
  let latestVideo = null;

  async function initYouTube() {
    const wrap = $('.yt-video-wrap');
    const grid = $('.yt-grid');
    const placeholder = $('.yt-video-placeholder');

    if (!wrap && !grid) {
      log('YouTube elements not found');
      return;
    }

    // Show loading
    if (placeholder) {
      placeholder.innerHTML = `
        <div style="display:flex;flex-direction:column;align-items:center;gap:15px;">
          <div style="width:40px;height:40px;border:2px solid rgba(255,255,255,.1);border-top-color:#fff;border-radius:50%;animation:spin 1s linear infinite;"></div>
          <span>Loading videos...</span>
        </div>
      `;
    }

    try {
      log('Fetching YouTube data from', CONFIG.api.youtube);
      const data = await fetchJSON(CONFIG.api.youtube);
      log('YouTube response:', data);

      // Handle all error cases with clear messages
      if (!data) {
        showYTError('No response from YouTube API');
        return;
      }

      if (!data.enabled) {
        showYTError(data.error || 'YouTube integration disabled. Set channel URL in admin panel.');
        return;
      }

      if (!data.latest || !data.latest.length) {
        showYTError('No videos found on this channel.');
        return;
      }

      // Success! Store latest video
      latestVideo = data.latest[0];
      log('Latest video:', latestVideo);

      // Render main player
      renderMainPlayer(latestVideo);

      // Render grid (mix of latest + popular, no duplicates)
      const allVideos = [
        ...(data.latest || []),
        ...(data.popular || [])
      ];
      const uniqueVideos = allVideos.filter((v, i, arr) => arr.findIndex(x => x.id === v.id) === i);
      renderVideoGrid(uniqueVideos.slice(0, 3));

      // Bind music player button to latest video
      bindMusicPlayButton(latestVideo);

      // Update channel title if exists
      updateChannelInfo(data);

    } catch (err) {
      logError('YouTube fetch failed:', err);
      showYTError(err.message || 'Failed to load videos. Check API configuration.');
    }
  }

  function showYTError(message) {
    const placeholder = $('.yt-video-placeholder');
    const grid = $('.yt-grid');

    if (placeholder) {
      placeholder.innerHTML = `
        <div style="display:flex;flex-direction:column;align-items:center;gap:12px;color:#f87171;padding:20px;text-align:center;">
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" style="opacity:.6;">
            <circle cx="12" cy="12" r="10"/>
            <line x1="12" y1="8" x2="12" y2="12"/>
            <line x1="12" y1="16" x2="12.01" y2="16"/>
          </svg>
          <span style="font-size:12px;font-family:var(--font-mono);">${escapeHtml(message)}</span>
        </div>
      `;
    }

    if (grid) {
      grid.innerHTML = `<p style="color:#777;font-size:12px;font-family:var(--font-mono);">No videos available</p>`;
    }
  }

  function renderMainPlayer(video) {
    const wrap = $('.yt-video-wrap');
    if (!wrap || !video) return;

    wrap.innerHTML = '';
    const iframe = document.createElement('iframe');
    iframe.src = `https://www.youtube-nocookie.com/embed/${video.id}?rel=0&modestbranding=1`;
    iframe.style.cssText = 'width:100%;height:100%;border:none;';
    iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
    iframe.allowFullscreen = true;
    iframe.loading = 'lazy';
    iframe.title = video.title || 'Latest video';
    wrap.appendChild(iframe);
  }

  function renderVideoGrid(videos) {
    const grid = $('.yt-grid');
    if (!grid) return;
    grid.innerHTML = '';

    videos.forEach(video => {
      const card = document.createElement('div');
      card.className = 'yt-card';
      card.dataset.videoId = video.id;
      card.style.cursor = 'pointer';

      const thumb = document.createElement('div');
      thumb.className = 'yt-thumb';
      if (video.thumbnail) {
        thumb.style.backgroundImage = `url(${safeURL(video.thumbnail)})`;
        thumb.style.backgroundSize = 'cover';
        thumb.style.backgroundPosition = 'center';
      }
      thumb.style.position = 'relative';

      if (video.views) {
        const badge = document.createElement('span');
        badge.textContent = formatNumber(video.views) + ' views';
        badge.style.cssText = 'position:absolute;bottom:8px;right:8px;background:rgba(0,0,0,.85);color:#fff;font:10px var(--font-mono);padding:2px 6px;border-radius:2px;';
        thumb.appendChild(badge);
      }

      card.appendChild(thumb);

      if (video.title) {
        const title = document.createElement('span');
        title.textContent = video.title;
        title.style.cssText = 'font-size:11px;margin-top:6px;color:#ccc;display:block;line-height:1.4;';
        card.appendChild(title);
      }

      // Click → open on YouTube
      card.addEventListener('click', () => {
        if (video.url) window.open(video.url, '_blank', 'noopener,noreferrer');
      });

      grid.appendChild(card);
    });
  }

  function bindMusicPlayButton(video) {
    if (!video) return;
    const btn = $('.play-btn');
    if (!btn) return;

    // Remove old listener by cloning (clean approach)
    const newBtn = btn.cloneNode(true);
    btn.parentNode.replaceChild(newBtn, btn);

    newBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (video.url) {
        window.open(video.url, '_blank', 'noopener,noreferrer');
        log('Opening latest video on YouTube:', video.title);
      }
    });
  }

  function updateChannelInfo(data) {
    if (!data.channelTitle) return;
    // Optional: could update a channel name element if exists
    log('Channel:', data.channelTitle);
  }

  function escapeHtml(str) {
    return String(str ?? '').replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  // ==========================================
  // 8. TICKET FORM
  // ==========================================
  function initTicketForm() {
    const form = $('#ticketForm');
    const status = $('#formStatus');
    const submitBtn = $('.btn-submit', form);
    if (!form || !status) return;

    let submitting = false;
    const show = (msg, type = 'info') => {
      status.textContent = msg;
      status.className = 'form-status ' + type;
    };
    const clear = () => { status.textContent = ''; status.className = 'form-status'; };

    form.addEventListener('submit', async e => {
      e.preventDefault();
      if (submitting) return;
      clear();

      const data = {
        name: $('#name', form)?.value.trim() || '',
        email: $('#email', form)?.value.trim() || '',
        subject: $('#subject', form)?.value || '',
        message: $('#message', form)?.value.trim() || ''
      };

      if (data.name.length < 2) return show('Please enter your full name.', 'error');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) return show('Please enter a valid email.', 'error');
      if (!data.subject) return show('Please select a subject.', 'error');
      if (data.message.length < 10) return show('Message too short (min 10 chars).', 'error');

      submitting = true;
      if (submitBtn) { submitBtn.disabled = true; submitBtn.style.opacity = '.6'; }
      show('Creating ticket...', 'info');

      try {
        const res = await fetchJSON(CONFIG.api.tickets, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(data)
        });
        log('Ticket created:', res);
        const ref = res.ticketId || res.id || 'LK-' + Math.floor(1000 + Math.random() * 9000);
        show(`Ticket created. Reference: #${ref}`, 'success');
        form.reset();
        setTimeout(clear, 8000);
      } catch (err) {
        logError('Ticket error:', err);
        show(err.message || 'Something went wrong.', 'error');
      } finally {
        submitting = false;
        if (submitBtn) { submitBtn.disabled = false; submitBtn.style.opacity = '1'; }
      }
    });
  }

  // ==========================================
  // 9. SMOOTH SCROLL
  // ==========================================
  function initSmoothScroll() {
    $$('a[href^="#"]').forEach(a => {
      a.addEventListener('click', e => {
        const href = a.getAttribute('href');
        if (!href || href === '#') return;
        const target = document.getElementById(href.slice(1));
        if (!target) return;
        e.preventDefault();
        const header = $('.header');
        const offset = (header?.offsetHeight || 0) + 20;
        window.scrollTo({
          top: target.getBoundingClientRect().top + window.scrollY - offset,
          behavior: prefersReducedMotion ? 'auto' : 'smooth'
        });
        history.pushState(null, '', href);
      });
    });
  }

  // ==========================================
  // 10. PUBLIC DATA (settings, content)
  // ==========================================
  async function loadPublicData() {
    try {
      const data = await fetchJSON(CONFIG.api.public);
      log('Public data:', data);
      const settings = data.settings || {};
      const content = Array.isArray(data.content) ? data.content : [];

      if (settings.artist_name) {
        const logo = $('.logo');
        if (logo) logo.textContent = settings.artist_name;
      }

      if (settings.artist_bio) {
        const bio = $('.support-info p');
        if (bio) bio.textContent = settings.artist_bio;
      }

      // Update social links
      const socialMap = {
        youtube: settings.youtube,
        instagram: settings.instagram,
        x: settings.x,
        spotify: settings.spotify,
        apple_music: settings.apple_music
      };
      Object.entries(socialMap).forEach(([key, url]) => {
        const el = document.getElementById('social-' + key);
        if (el && safeURL(url)) { el.href = url; el.target = '_blank'; el.rel = 'noopener noreferrer'; }
      });

      // Update featured release
      const releases = content.filter(c => c.kind === 'release');
      if (releases.length) {
        const first = releases[0];
        const title = $('.track-details h4');
        const link = $('.track-link');
        if (title) title.textContent = first.title || 'Latest Release';
        if (link && first.external_url) { link.href = first.external_url; link.target = '_blank'; }
      }
    } catch (e) {
      logError('Public data load failed:', e);
    }
  }

  // ==========================================
  // INIT ALL
  // ==========================================
  function initAll() {
    log('🚀 Initializing...');
    initPreloader();
    initCursor();
    initScrollProgress();
    initNav();
    initReveal();
    initMagnetic();
    initTicketForm();
    initSmoothScroll();
    initYouTube();
    loadPublicData();
    log('✅ Ready');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAll);
  } else {
    initAll();
  }

  window.addEventListener('error', e => logError('Uncaught:', e.error || e.message));
  window.addEventListener('unhandledrejection', e => logError('Unhandled:', e.reason));

})();
