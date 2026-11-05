(() => {
  'use strict';

  const $  = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const progress   = $('#progress');
  const menuToggle = $('#menuToggle');
  const mobileMenu = $('#mobileMenu');
  const supportsInert = 'inert' in HTMLElement.prototype;

  document.documentElement.classList.add('js-motion');

  /* ---------- Scroll progress (throttled) ---------- */
  let rafId = 0;
  function updateProgress() {
    if (!progress) return;
    const max = document.documentElement.scrollHeight - window.innerHeight;
    progress.style.width = `${max > 0 ? Math.min(100, (window.scrollY / max) * 100) : 0}%`;
  }
  function onScroll() {
    if (rafId) return;
    rafId = requestAnimationFrame(() => { rafId = 0; updateProgress(); });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  updateProgress();

  /* ---------- Reveal on scroll ---------- */
  if ('IntersectionObserver' in window && !reducedMotion) {
    const io = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('visible');
        io.unobserve(entry.target);
      }
    }, { threshold: 0.1, rootMargin: '0px 0px -24px 0px' });
    $$('.reveal').forEach((el) => io.observe(el));
  } else {
    $$('.reveal').forEach((el) => el.classList.add('visible'));
  }

  /* ---------- Mobile menu ---------- */
  function setMenuState(open) {
    if (!menuToggle || !mobileMenu) return;
    menuToggle.setAttribute('aria-expanded', String(open));
    menuToggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    mobileMenu.classList.toggle('open', open);
    if (supportsInert) mobileMenu.inert = !open;
    else mobileMenu.setAttribute('aria-hidden', String(!open));
    // fallback: منع التمرير عند الفتح على الجوال
    document.body.style.overflow = open && window.innerWidth <= 680 ? 'hidden' : '';
  }
  function closeMenu() { setMenuState(false); }

  if (menuToggle && mobileMenu) {
    menuToggle.addEventListener('click', () => {
      const open = menuToggle.getAttribute('aria-expanded') !== 'true';
      setMenuState(open);
    });
    $$('.mobile-menu a').forEach((l) => l.addEventListener('click', closeMenu));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && mobileMenu.classList.contains('open')) closeMenu();
    });
    document.addEventListener('click', (e) => {
      if (mobileMenu.classList.contains('open') &&
          !mobileMenu.contains(e.target) &&
          !menuToggle.contains(e.target)) closeMenu();
    });
  }

  /* ---------- Parallax title ---------- */
  if (!reducedMotion && window.matchMedia('(pointer: fine)').matches) {
    const title = $('[data-parallax]');
    if (title) {
      let pending = false, px = 0, py = 0;
      window.addEventListener('pointermove', (e) => {
        px = e.clientX; py = e.clientY;
        if (pending) return;
        pending = true;
        requestAnimationFrame(() => {
          pending = false;
          const x = (px / innerWidth  - 0.5) * 5;
          const y = (py / innerHeight - 0.5) * 4;
          title.style.textShadow = `${x}px ${y}px 24px #000`;
        });
      }, { passive: true });
    }
  }

  /* ---------- Utilities ---------- */
  function safeURL(value) {
    if (!value) return '';
    try {
      const url = new URL(value, window.location.origin);
      return ['https:', 'http:'].includes(url.protocol) ? url.href : '';
    } catch { return ''; }
  }
  function setLink(anchor, value) {
    const href = safeURL(value);
    if (!anchor || !href) return;
    anchor.href = href;
    if (new URL(href).origin !== window.location.origin) {
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
    }
  }
  function textNode(tag, className, value) {
    const n = document.createElement(tag);
    if (className) n.className = className;
    n.textContent = String(value ?? '');
    return n;
  }
  const ESC = (s) => String(s).replace(/["\\]/g, '\\$&');
  const isImage = (u) => /\.(png|jpe?g|webp|gif|avif|svg)(?:$|\?)/i.test(u);
  const isAudio = (u) => /\.(mp3|wav|m4a|aac|ogg|flac)(?:$|\?)/i.test(u);

  /* ---------- Cards ---------- */
  function makeCard(item, platform) {
    const href = safeURL(item.url || item.external_url || item.file_url);
    if (!href) return null;
    const card = document.createElement('a');
    card.className = platform === 'YouTube' ? 'yt-card' : 'platform-item';
    setLink(card, href);

    const imageURL = safeURL(item.thumbnail || item.artwork_url);
    if (imageURL) {
      const wrap = textNode('div', platform === 'YouTube' ? 'yt-thumb' : 'platform-art', '');
      const img  = document.createElement('img');
      img.src = imageURL; img.alt = '';
      img.loading = 'lazy'; img.decoding = 'async';
      wrap.append(img); card.append(wrap);
    }
    card.append(textNode('strong', '', item.title || `${platform} item`));
    if (platform === 'YouTube' && item.views != null) {
      card.append(textNode('small', '', `${Number(item.views || 0).toLocaleString()} VIEWS`));
    } else if (item.publishedAt) {
      card.append(textNode('small', '', String(item.publishedAt).slice(0, 10)));
    }
    return card;
  }

  function fillGrid(target, list, platform, emptyMessage) {
    if (!target) return;
    target.setAttribute('aria-busy', 'false');
    target.replaceChildren();
    const cards = (Array.isArray(list) ? list : [])
      .map((i) => makeCard(i, platform))
      .filter(Boolean);
    if (!cards.length) {
      const msg = textNode('p', 'yt-loading', emptyMessage);
      msg.setAttribute('role', 'status');
      target.append(msg);
      return;
    }
    target.append(...cards);
  }

  function renderVideoFeeds(data) {
    const message = data.enabled
      ? 'NO VIDEOS AVAILABLE YET.'
      : 'YOUTUBE API WILL APPEAR AFTER SETUP.';
    fillGrid($('#ytLatest'),  data.latest,  'YouTube', message);
    fillGrid($('#ytPopular'), data.popular, 'YouTube', message);
  }

  /* ---------- Releases ---------- */
  function renderReleases(releases) {
    if (!releases.length) return;
    const featured = releases[0];
    const title = $('.track-info h3');
    const desc  = $('.track-info p');
    const action= $('.track-info .circle-arrow');
    const art   = $('.album-art');

    if (title) title.textContent = featured.title || 'Latest release';
    if (desc)  desc.textContent  = featured.description || 'Official release by LuKa.';
    if (action) setLink(action, featured.external_url || featured.file_url);

    const artwork = safeURL(featured.artwork_url);
    if (art && artwork) {
      art.style.backgroundImage =
        `linear-gradient(0deg,rgba(0,0,0,.4),rgba(0,0,0,.04)),url("${ESC(artwork)}")`;
      art.style.backgroundSize = 'cover';
      art.style.backgroundPosition = 'center';
    }
    const count = $('.discography span:nth-child(2)');
    if (count) {
      count.textContent = `${releases.length} RELEASE${releases.length === 1 ? '' : 'S'}`;
    }

    const grid = $('.music-grid');
    if (!grid || releases.length < 2) return;

    let list = $('.release-list');
    if (!list) {
      list = document.createElement('div');
      list.className = 'release-list';
      grid.insertAdjacentElement('afterend', list);
    }
    list.replaceChildren();

    releases.slice(1, 7).forEach((release) => {
      const row = textNode('article', 'release-row', '');
      const coverURL = safeURL(release.artwork_url);
      if (coverURL) {
        const cover = document.createElement('img');
        cover.src = coverURL; cover.alt = '';
        cover.loading = 'lazy'; cover.decoding = 'async';
        row.append(cover);
      }
      const info = document.createElement('div');
      info.append(
        textNode('strong', '', release.title || 'Untitled release'),
        textNode('span',   '', release.description || 'LuKa release')
      );
      row.append(info);

      const fileURL = safeURL(release.file_url);
      const dest    = safeURL(release.external_url || release.file_url);

      if (fileURL && isAudio(fileURL)) {
        const audio = document.createElement('audio');
        audio.controls = true; audio.preload = 'none';
        audio.setAttribute('aria-label', `Play ${release.title || 'release'}`);
        const src = document.createElement('source');
        src.src = fileURL; audio.append(src);
        row.append(audio);
      } else if (dest) {
        const link = textNode('a', '', 'LISTEN ↗');
        setLink(link, dest);
        row.append(link);
      }
      list.append(row);
    });
  }

  /* ---------- Visuals ---------- */
  function renderVisuals(visuals) {
    const gallery = $('.visual-gallery');
    if (!gallery || !visuals.length) return;
    gallery.replaceChildren();

    visuals.slice(0, 9).forEach((item, index) => {
      const card = textNode('article', `visual-card reveal visible${
        index === 0 ? ' card-tall' :
        index === 1 ? ' card-middle' : ' card-small'}`, '');

      const imageURL    = safeURL(item.artwork_url || item.file_url);
      const destination = safeURL(item.external_url || item.file_url || item.artwork_url);
      const visual = document.createElement(destination ? 'a' : 'div');
      visual.className = `visual-image image-${['one','two','three'][index % 3]}`;
      if (destination) {
        setLink(visual, destination);
        visual.setAttribute('aria-label', item.title || 'LuKa visual');
      }
      if (imageURL && isImage(imageURL)) {
        const img = document.createElement('img');
        img.src = imageURL;
        img.alt = item.title || '';
        img.loading = 'lazy';
        img.decoding = 'async';
        visual.append(img);
      }
      visual.append(
        textNode('span', 'image-number', String(index + 1).padStart(2, '0')),
        textNode('span', 'image-caption', item.title || 'LuKa visual')
      );
      card.append(visual, textNode('p', '', item.description || item.title || 'LuKa visual'));
      gallery.append(card);
    });
  }

  /* ---------- Streaming ---------- */
  function renderStreamingFeeds(spotify, apple) {
    const music = $('#music');
    if (!music) return;

    let section = $('#streamingFeeds');
    if (!section) {
      section = textNode('section', 'streaming-feeds reveal visible', '');
      section.id = 'streamingFeeds';
      const head = textNode('div', 'section-top', '');
      head.append(
        textNode('p', 'eyebrow', 'Streaming / Listen everywhere'),
        textNode('span', 'micro', 'Spotify · Apple Music')
      );
      section.append(head);
      music.append(section);
    }
    section.querySelector('.streaming-content')?.remove();

    const content = textNode('div', 'streaming-content', '');
    [
      { name: 'Spotify',     data: spotify, items: spotify?.latest || [],
        empty: 'Add your Spotify artist link in the dashboard to show releases.' },
      { name: 'Apple Music', data: apple,  items: apple?.latest   || [],
        empty: 'Add your Apple Music artist link to show releases.' }
    ].forEach((svc) => {
      const group = textNode('div', 'platform-group', '');
      const head  = textNode('div', 'platform-group-heading', '');
      head.append(textNode('h3', '', svc.name));
      if (safeURL(svc.data?.artistUrl)) {
        const visit = textNode('a', 'line-link', 'Visit artist ↗');
        setLink(visit, svc.data.artistUrl);
        head.append(visit);
      }
      const grid = textNode('div', 'platform-grid', '');
      grid.setAttribute('aria-busy', 'true');
      fillGrid(grid, svc.items, svc.name, svc.empty);
      group.append(head, grid);
      content.append(group);
    });
    section.append(content);
  }

  /* ---------- Fetch helpers ---------- */
  const cache = new Map();
  async function getJSON(path) {
    if (cache.has(path)) return cache.get(path);
    const p = (async () => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 12_000);
      try {
        const res = await fetch(path, {
          headers: { accept: 'application/json' },
          signal: ctrl.signal,
          credentials: 'same-origin'
        });
        if (!res.ok) throw new Error(`Request failed: ${path} (${res.status})`);
        return await res.json();
      } finally {
        clearTimeout(timer);
      }
    })();
    cache.set(path, p);
    // في حال فشل، اسمح بإعادة المحاولة لاحقًا
    p.catch(() => cache.delete(path));
    return p;
  }

  /* ---------- Orchestration ---------- */
  async function loadPageData() {
    try {
      const data = await getJSON('/api/public');
      const settings = data.settings || {};
      const content  = Array.isArray(data.content) ? data.content : [];

      const keys = ['youtube', 'instagram', 'x', 'apple_music'];
      $$('.social-list a').forEach((a, i) => setLink(a, settings[keys[i]]));

      const bio = $('.about-copy .body-copy');
      if (bio && settings.artist_bio) bio.textContent = settings.artist_bio;

      const name = $('.hero-word');
      if (name && settings.artist_name) name.textContent = settings.artist_name;

      setLink($('.yt-heading > a'), settings.youtube);

      renderReleases(content.filter((i) => i.kind === 'release'));
      renderVisuals(content.filter((i) => i.kind === 'visual'));

      // نجمع الخدمات بشكل مستقل حتى لا يسقط أحدهما الآخر
      const [spotify, apple] = await Promise.all([
        getJSON('/api/spotify').catch(() => ({ enabled: false, latest: [] })),
        getJSON('/api/apple-music').catch(() => ({ enabled: false, latest: [] }))
      ]);
      renderStreamingFeeds(spotify, apple);
    } catch {
      /* تبقى الصفحة الثابتة قابلة للاستخدام إن لم تُهيَّأ الـAPI */
    }
  }

  async function loadYouTube() {
    try {
      renderVideoFeeds(await getJSON('/api/youtube'));
    } catch {
      const msg = 'CHANNEL FEED WILL APPEAR AFTER API SETUP.';
      fillGrid($('#ytLatest'),  [], 'YouTube', msg);
      fillGrid($('#ytPopular'), [], 'YouTube', msg);
    }
  }

  loadPageData();
  loadYouTube();
})();
