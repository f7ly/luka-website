(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const progress = $('#progress');
  const menuToggle = $('#menuToggle');
  const mobileMenu = $('#mobileMenu');

  document.documentElement.classList.add('js-motion');

  function updateProgress() {
    if (!progress) return;
    const max = document.documentElement.scrollHeight - window.innerHeight;
    progress.style.width = `${max > 0 ? Math.min(100, (window.scrollY / max) * 100) : 0}%`;
  }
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

  function closeMenu() {
    if (!menuToggle || !mobileMenu) return;
    mobileMenu.classList.remove('open');
    mobileMenu.inert = true;
    menuToggle.setAttribute('aria-expanded', 'false');
    menuToggle.setAttribute('aria-label', 'Open menu');
  }

  if (menuToggle && mobileMenu) {
    menuToggle.addEventListener('click', () => {
      const open = menuToggle.getAttribute('aria-expanded') !== 'true';
      menuToggle.setAttribute('aria-expanded', String(open));
      menuToggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
      mobileMenu.inert = !open;
      mobileMenu.classList.toggle('open', open);
    });
    $$('.mobile-menu a').forEach((link) => link.addEventListener('click', closeMenu));
    document.addEventListener('keydown', (event) => { if (event.key === 'Escape') closeMenu(); });
    document.addEventListener('click', (event) => {
      if (mobileMenu.classList.contains('open') && !mobileMenu.contains(event.target) && !menuToggle.contains(event.target)) closeMenu();
    });
  }

  if (!reducedMotion && window.matchMedia('(pointer: fine)').matches) {
    const title = $('[data-parallax]');
    window.addEventListener('pointermove', (event) => {
      if (!title) return;
      title.style.textShadow = `${(event.clientX / innerWidth - 0.5) * 5}px ${(event.clientY / innerHeight - 0.5) * 4}px 24px #000`;
    }, { passive: true });
  }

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
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.textContent = String(value ?? '');
    return node;
  }

  function makeCard(item, platform) {
    const href = safeURL(item.url || item.external_url || item.file_url);
    if (!href) return null;
    const card = document.createElement('a');
    card.className = platform === 'YouTube' ? 'yt-card' : 'platform-item';
    setLink(card, href);

    const imageURL = safeURL(item.thumbnail || item.artwork_url);
    if (imageURL) {
      const wrapper = textNode('div', platform === 'YouTube' ? 'yt-thumb' : 'platform-art', '');
      const image = document.createElement('img');
      image.src = imageURL;
      image.alt = '';
      image.loading = 'lazy';
      image.decoding = 'async';
      wrapper.append(image);
      card.append(wrapper);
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
    target.replaceChildren();
    const cards = (Array.isArray(list) ? list : []).map((item) => makeCard(item, platform)).filter(Boolean);
    if (!cards.length) {
      target.append(textNode('p', 'yt-loading', emptyMessage));
      return;
    }
    target.append(...cards);
  }

  function renderVideoFeeds(data) {
    const message = data.enabled ? 'NO VIDEOS AVAILABLE YET.' : 'YOUTUBE API WILL APPEAR AFTER SETUP.';
    fillGrid($('#ytLatest'), data.latest, 'YouTube', message);
    fillGrid($('#ytPopular'), data.popular, 'YouTube', message);
  }

  function renderReleases(releases) {
    if (!releases.length) return;
    const featured = releases[0];
    const title = $('.track-info h3');
    const description = $('.track-info p');
    const action = $('.track-info .circle-arrow');
    const art = $('.album-art');
    if (title) title.textContent = featured.title || 'Latest release';
    if (description) description.textContent = featured.description || 'Official release by LuKa.';
    if (action) setLink(action, featured.external_url || featured.file_url);
    const artwork = safeURL(featured.artwork_url);
    if (art && artwork) {
      art.style.backgroundImage = `linear-gradient(0deg,rgba(0,0,0,.4),rgba(0,0,0,.04)),url("${artwork.replace(/"/g, '%22')}")`;
      art.style.backgroundSize = 'cover';
      art.style.backgroundPosition = 'center';
    }
    const count = $('.discography span:nth-child(2)');
    if (count) count.textContent = `${releases.length} RELEASE${releases.length === 1 ? '' : 'S'}`;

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
        cover.src = coverURL;
        cover.alt = '';
        cover.loading = 'lazy';
        row.append(cover);
      }
      const info = document.createElement('div');
      info.append(textNode('strong', '', release.title || 'Untitled release'));
      info.append(textNode('span', '', release.description || 'LuKa release'));
      row.append(info);
      const fileURL = safeURL(release.file_url);
      const destination = safeURL(release.external_url || release.file_url);
      if (fileURL && /\.(mp3|wav|m4a|aac|ogg)(?:$|\?)/i.test(fileURL)) {
        const audio = document.createElement('audio');
        audio.controls = true;
        audio.preload = 'none';
        audio.setAttribute('aria-label', `Play ${release.title || 'release'}`);
        const source = document.createElement('source');
        source.src = fileURL;
        audio.append(source);
        row.append(audio);
      } else if (destination) {
        const link = textNode('a', '', 'LISTEN ↗');
        setLink(link, destination);
        row.append(link);
      }
      list.append(row);
    });
  }

  function renderVisuals(visuals) {
    const gallery = $('.visual-gallery');
    if (!gallery || !visuals.length) return;
    gallery.replaceChildren();
    visuals.slice(0, 9).forEach((item, index) => {
      const card = textNode('article', `visual-card reveal visible${index === 0 ? ' card-tall' : index === 1 ? ' card-middle' : ' card-small'}`, '');
      const imageURL = safeURL(item.artwork_url || item.file_url);
      const destination = safeURL(item.external_url || item.file_url || item.artwork_url);
      const visual = document.createElement(destination ? 'a' : 'div');
      visual.className = `visual-image image-${['one', 'two', 'three'][index % 3]}`;
      if (destination) {
        setLink(visual, destination);
        visual.setAttribute('aria-label', item.title || 'LuKa visual');
      }
      if (imageURL && /\.(png|jpe?g|webp|gif|avif)(?:$|\?)/i.test(imageURL)) {
        const image = document.createElement('img');
        image.src = imageURL;
        image.alt = item.title || '';
        image.loading = 'lazy';
        image.decoding = 'async';
        visual.append(image);
      }
      visual.append(textNode('span', 'image-number', String(index + 1).padStart(2, '0')));
      visual.append(textNode('span', 'image-caption', item.title || 'LuKa visual'));
      card.append(visual, textNode('p', '', item.description || item.title || 'LuKa visual'));
      gallery.append(card);
    });
  }

  function renderStreamingFeeds(spotify, apple) {
    const music = $('#music');
    if (!music) return;
    let section = $('#streamingFeeds');
    if (!section) {
      section = textNode('section', 'streaming-feeds reveal visible', '');
      section.id = 'streamingFeeds';
      const heading = textNode('div', 'section-top', '');
      heading.append(textNode('p', 'eyebrow', 'Streaming / Listen everywhere'), textNode('span', 'micro', 'Spotify · Apple Music'));
      section.append(heading);
      music.append(section);
    }
    const existing = section.querySelector('.streaming-content');
    if (existing) existing.remove();
    const content = textNode('div', 'streaming-content', '');
    [
      { name: 'Spotify', data: spotify, items: spotify?.latest || [], empty: 'Add your Spotify artist link in the dashboard to show releases.' },
      { name: 'Apple Music', data: apple, items: apple?.latest || [], empty: 'Add your Apple Music artist link to show releases.' }
    ].forEach((service) => {
      const group = textNode('div', 'platform-group', '');
      const heading = textNode('div', 'platform-group-heading', '');
      heading.append(textNode('h3', '', service.name));
      if (safeURL(service.data?.artistUrl)) {
        const visit = textNode('a', 'line-link', 'Visit artist ↗');
        setLink(visit, service.data.artistUrl);
        heading.append(visit);
      }
      const grid = textNode('div', 'platform-grid', '');
      fillGrid(grid, service.items, service.name, service.empty);
      group.append(heading, grid);
      content.append(group);
    });
    section.append(content);
  }

  async function getJSON(path) {
    const response = await fetch(path, { headers: { accept: 'application/json' } });
    if (!response.ok) throw new Error(`Request failed: ${path}`);
    return response.json();
  }

  async function loadPageData() {
    try {
      const data = await getJSON('/api/public');
      const settings = data.settings || {};
      const content = Array.isArray(data.content) ? data.content : [];
      const keys = ['youtube', 'instagram', 'x', 'apple_music'];
      $$('.social-list a').forEach((anchor, index) => setLink(anchor, settings[keys[index]]));
      const bio = $('.about-copy .body-copy');
      if (bio && settings.artist_bio) bio.textContent = settings.artist_bio;
      const artistName = $('.hero-word');
      if (artistName && settings.artist_name) artistName.textContent = settings.artist_name;
      setLink($('.yt-heading > a'), settings.youtube);
      renderReleases(content.filter((item) => item.kind === 'release'));
      renderVisuals(content.filter((item) => item.kind === 'visual'));

      const [spotify, apple] = await Promise.all([
        getJSON('/api/spotify').catch(() => ({ enabled: false, latest: [] })),
        getJSON('/api/apple-music').catch(() => ({ enabled: false, latest: [] }))
      ]);
      renderStreamingFeeds(spotify, apple);
    } catch {
      // Static page remains usable when the API is not yet configured.
    }
  }

  async function loadYouTube() {
    try {
      renderVideoFeeds(await getJSON('/api/youtube'));
    } catch {
      fillGrid($('#ytLatest'), [], 'YouTube', 'CHANNEL FEED WILL APPEAR AFTER API SETUP.');
      fillGrid($('#ytPopular'), [], 'YouTube', 'CHANNEL FEED WILL APPEAR AFTER API SETUP.');
    }
  }

  loadPageData();
  loadYouTube();
})();
