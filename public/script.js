(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const progress = $('#progress');
  const menuToggle = $('#menuToggle');
  const mobileMenu = $('#mobileMenu');

  // Add this class only after JavaScript starts, so content remains visible if JS fails.
  document.documentElement.classList.add('js-motion');

  const updateProgress = () => {
    if (!progress) return;
    const max = document.documentElement.scrollHeight - window.innerHeight;
    progress.style.width = `${max > 0 ? Math.min(100, (window.scrollY / max) * 100) : 0}%`;
  };
  window.addEventListener('scroll', updateProgress, { passive: true });
  window.addEventListener('resize', updateProgress);
  updateProgress();

  if ('IntersectionObserver' in window && !reducedMotion) {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('visible');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.1, rootMargin: '0px 0px -24px 0px' });
    $$('.reveal').forEach((element) => observer.observe(element));
  } else {
    $$('.reveal').forEach((element) => element.classList.add('visible'));
  }

  const closeMenu = () => {
    if (!menuToggle || !mobileMenu) return;
    mobileMenu.classList.remove('open');
    mobileMenu.inert = true;
    menuToggle.setAttribute('aria-expanded', 'false');
    menuToggle.setAttribute('aria-label', 'Open menu');
  };

  if (menuToggle && mobileMenu) {
    menuToggle.addEventListener('click', () => {
      const open = menuToggle.getAttribute('aria-expanded') !== 'true';
      menuToggle.setAttribute('aria-expanded', String(open));
      menuToggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
      mobileMenu.inert = !open;
      mobileMenu.classList.toggle('open', open);
    });
    $$('.mobile-menu a').forEach((link) => link.addEventListener('click', closeMenu));
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') closeMenu();
    });
    document.addEventListener('click', (event) => {
      if (mobileMenu.classList.contains('open') && !mobileMenu.contains(event.target) && !menuToggle.contains(event.target)) closeMenu();
    });
  }

  if (!reducedMotion && window.matchMedia('(pointer: fine)').matches) {
    const title = $('[data-parallax]');
    window.addEventListener('pointermove', (event) => {
      if (!title) return;
      const x = (event.clientX / window.innerWidth - 0.5) * 5;
      const y = (event.clientY / window.innerHeight - 0.5) * 4;
      title.style.textShadow = `${x}px ${y}px 24px #000`;
    }, { passive: true });
  }

  const escapeHTML = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);

  const safeURL = (value) => {
    if (!value) return '';
    try {
      const url = new URL(value, window.location.origin);
      return ['https:', 'http:'].includes(url.protocol) ? url.href : '';
    } catch {
      return '';
    }
  };

  const setExternalLink = (anchor, href) => {
    if (!anchor) return;
    const safe = safeURL(href);
    if (!safe) return;
    anchor.href = safe;
    if (new URL(safe).origin !== window.location.origin) {
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
    }
  };

  function renderVideoList(list, selector, emptyMessage) {
    const target = $(selector);
    if (!target) return;
    if (!Array.isArray(list) || list.length === 0) {
      target.innerHTML = `<p class="yt-loading">${escapeHTML(emptyMessage)}</p>`;
      return;
    }
    target.innerHTML = list.map((video) => {
      const url = safeURL(video.url || (video.id ? `https://www.youtube.com/watch?v=${encodeURIComponent(video.id)}` : ''));
      const thumb = safeURL(video.thumbnail);
      if (!url) return '';
      const views = Number(video.views || 0).toLocaleString();
      return `<a class="yt-card" href="${escapeHTML(url)}" target="_blank" rel="noopener noreferrer">
        <div class="yt-thumb">${thumb ? `<img src="${escapeHTML(thumb)}" alt="" loading="lazy" decoding="async">` : ''}</div>
        <strong>${escapeHTML(video.title || 'YouTube video')}</strong>
        <small>${views} VIEWS</small>
      </a>`;
    }).join('') || `<p class="yt-loading">${escapeHTML(emptyMessage)}</p>`;
  }

  function renderReleaseList(releases) {
    const featured = releases[0];
    if (!featured) return;
    const title = $('.track-info h3');
    const description = $('.track-info p');
    const action = $('.track-info .circle-arrow');
    const art = $('.album-art');
    const name = $('.album-title');

    if (title) title.textContent = featured.title || 'Latest release';
    if (description) description.textContent = featured.description || 'Official release by LuKa.';
    if (name) name.firstChild.textContent = featured.title || 'LuKa';
    if (action) {
      const destination = featured.external_url || featured.file_url;
      if (destination) setExternalLink(action, destination);
      else {
        action.href = '#music';
        action.setAttribute('aria-disabled', 'true');
      }
    }
    if (art && featured.artwork_url) {
      const artwork = safeURL(featured.artwork_url);
      if (artwork) {
        art.style.backgroundImage = `linear-gradient(0deg,rgba(0,0,0,.4),rgba(0,0,0,.04)),url("${artwork.replace(/"/g, '%22')}")`;
        art.style.backgroundSize = 'cover';
        art.style.backgroundPosition = 'center';
      }
    }

    const discography = $('.discography');
    if (discography) {
      const spans = discography.querySelectorAll('span');
      if (spans[1]) spans[1].textContent = `${releases.length} RELEASE${releases.length === 1 ? '' : 'S'}`;
    }

    const list = $('.release-list');
    if (list) {
      list.innerHTML = releases.slice(1, 7).map((release) => {
        const cover = safeURL(release.artwork_url);
        const href = safeURL(release.external_url || release.file_url);
        const audio = release.file_url && /\.(mp3|wav|m4a|aac|ogg)(?:$|\?)/i.test(release.file_url) ? safeURL(release.file_url) : '';
        return `<article class="release-row">
          ${cover ? `<img src="${escapeHTML(cover)}" alt="" loading="lazy">` : ''}
          <div><strong>${escapeHTML(release.title)}</strong><span>${escapeHTML(release.description || 'LuKa release')}</span></div>
          ${audio ? `<audio controls preload="none" aria-label="Play ${escapeHTML(release.title)}"><source src="${escapeHTML(audio)}"></audio>` : href ? `<a href="${escapeHTML(href)}" target="_blank" rel="noopener noreferrer">LISTEN ↗</a>` : ''}
        </article>`;
      }).join('');
    }
  }

  function renderVisuals(visuals) {
    const gallery = $('.visual-gallery');
    if (!gallery || !Array.isArray(visuals) || visuals.length === 0) return;
    gallery.innerHTML = visuals.slice(0, 9).map((item, index) => {
      const image = safeURL(item.artwork_url || item.file_url);
      const destination = safeURL(item.external_url || item.file_url || item.artwork_url);
      const heading = escapeHTML(item.title || 'LuKa visual');
      const media = image && /\.(png|jpe?g|webp|gif|avif)(?:$|\?)/i.test(image)
        ? `<img src="${escapeHTML(image)}" alt="${heading}" loading="lazy" decoding="async" style="width:100%;height:100%;object-fit:cover">`
        : `<span class="visual-placeholder" aria-hidden="true">${String(index + 1).padStart(2, '0')}</span>`;
      return `<article class="visual-card reveal visible">
        <a class="visual-image" href="${escapeHTML(destination || '#visuals')}" ${destination ? 'target="_blank" rel="noopener noreferrer"' : ''} aria-label="${heading}">
          ${media}<span class="image-number">${String(index + 1).padStart(2, '0')}</span><span class="image-caption">${heading}</span>
        </a><p>${escapeHTML(item.description || heading)}</p>
      </article>`;
    }).join('');
  }

  async function loadPublicContent() {
    try {
      const response = await fetch('/api/public', { headers: { accept: 'application/json' } });
      if (!response.ok) return;
      const data = await response.json();
      const settings = data.settings || {};
      const content = Array.isArray(data.content) ? data.content : [];

      const socialKeys = ['youtube', 'instagram', 'x', 'apple_music', 'spotify'];
      $$('.social-list a').forEach((anchor, index) => setExternalLink(anchor, settings[socialKeys[index]]));
      const bio = $('.about-copy .body-copy');
      if (bio && settings.artist_bio) bio.textContent = settings.artist_bio;
      const artistName = $('.hero-word');
      if (artistName && settings.artist_name) artistName.textContent = settings.artist_name;
      const youtubeLink = $('.yt-heading > a');
      setExternalLink(youtubeLink, settings.youtube);

      renderReleaseList(content.filter((item) => item.kind === 'release'));
      renderVisuals(content.filter((item) => item.kind === 'visual'));
    } catch {
      // Preserve the static design when the Worker/D1 API is not configured.
    }
  }

  async function loadYouTube() {
    const latestTarget = $('#ytLatest');
    try {
      const response = await fetch('/api/youtube', { headers: { accept: 'application/json' } });
      if (!response.ok) throw new Error('YouTube feed unavailable');
      const data = await response.json();
      const unavailable = data.enabled ? 'NO VIDEOS AVAILABLE YET.' : 'YOUTUBE API WILL APPEAR AFTER SETUP.';
      renderVideoList(data.latest, '#ytLatest', unavailable);
      renderVideoList(data.popular, '#ytPopular', unavailable);
    } catch {
      if (latestTarget) latestTarget.innerHTML = '<p class="yt-loading">CHANNEL FEED WILL APPEAR AFTER API SETUP.</p>';
      const popular = $('#ytPopular');
      if (popular) popular.innerHTML = '<p class="yt-loading">CHANNEL FEED WILL APPEAR AFTER API SETUP.</p>';
    }
  }

  loadPublicContent();
  loadYouTube();
})();
