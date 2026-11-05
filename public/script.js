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

  const safeURL = (value) => {
    if (!value) return '';
    try {
      const url = new URL(value, window.location.origin);
      return ['https:', 'http:'].includes(url.protocol) ? url.href : '';
    } catch {
      return '';
    }
  };

  function externalLink(anchor, value) {
    const url = safeURL(value);
    if (!anchor || !url) return;
    anchor.href = url;
    if (new URL(url).origin !== window.location.origin) {
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
    }
  }

  function textElement(tag, className, value) {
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
    card.href = href;
    card.target = '_blank';
    card.rel = 'noopener noreferrer';

    const imageURL = safeURL(item.thumbnail || item.artwork_url);
    if (imageURL) {
      const imageWrap = document.createElement('div');
      imageWrap.className = platform === 'YouTube' ? 'yt-thumb' : 'platform-art';
      const image = document.createElement('img');
      image.src = imageURL;
      image.alt = '';
      image.loading = 'lazy';
      image.decoding = 'async';
      imageWrap.append(image);
      card.append(imageWrap);
    }

    card.append(textElement('strong', '', item.title || `${platform} item`));
    if (platform === 'YouTube' && item.views != null) {
      card.append(textElement('small', '', `${Number(item.views || 0).toLocaleString()} VIEWS`));
    } else if (item.publishedAt) {
      card.append(textElement('small', '', String(item.publishedAt).slice(0, 10)));
    }
    return card;
  }

  function fillGrid(target, list, platform, emptyMessage) {
    if (!target) return;
    target.replaceChildren();
    const cards = (Array.isArray(list) ? list : []).map((item) => makeCard(item, platform)).filter(Boolean);
    if (!cards.length) {
      target.append(textElement('p', 'yt-loading', emptyMessage));
      return;
    }
    target.append(...cards);
  }

  function renderVideoFeeds(data) {
    const message = data.enabled ? 'NO VIDEOS AVAILABLE YET.' : 'YOUTUBE API WILL APPEAR AFTER SETUP.';
    fillGrid($('#ytLatest'), data.latest, 'YouTube', message);
    fillGrid($('#ytPopular'), data.popular, 'YouTube', message);
  }

  function renderReleaseList(releases) {
    const featured = releases[0];
    if (!featured) return;
    const title = $('.track-info h3');
    const description = $('.track-info p');
    const action = $('.track-info .circle-arrow');
    const art = $('.album-art');
    const albumTitle = $('.album-title');
    if (title) title.textContent = featured.title || 'Latest release';
    if (description) description.textContent = featured.description || 'Official release by LuKa.';
    if (albumTitle && albumTitle.firstChild) albumTitle.firstChild.textContent = featured.title || 'LuKa';
    if (action) {
      const target = safeURL(featured.external_url || featured.file_url);
      if (target) externalLink(action, target);
      else action.setAttribute('aria-disabled', 'true');
    }
    const artwork = safeURL(featured.artwork_url);
    if (art && artwork) {
      art.style.backgroundImage = `linear-gradient(0deg,rgba(0,0,0,.4),rgba(0,0,0,.04)),url("${artwork.replace(/"/g, '%22')}")`;
      art.style.backgroundSize = 'cover';
      art.style.backgroundPosition = 'center';
    }
    const count = $('.discography span:nth-child(2)');
    if (count) count.textContent = `${releases.length} RELEASE${releases.length === 1 ? '' : 'S'}`;

    const featuredCard = $('.featured');
    const musicGrid = $('.music-grid');
    if (!featuredCard || !musicGrid || releases.length < 2) return;
    let list = $('.release-list');
    if (!list) {
      list = document.createElement('div');
      list.className = 'release-list';
      musicGrid.insertAdjacentElement('afterend', list);
    }
    list.replaceChildren();
    releases.slice(1, 7).forEach((release) => {
      const row = document.createElement('article');
      row.className = 'release-row';
      const coverURL = safeURL(release.artwork_url);
      if (coverURL) {
        const cover = document.createElement('img');
        cover.src = coverURL;
        cover.alt = '';
        cover.loading = 'lazy';
        row.append(cover);
      }
      const info = document.createElement('div');
      info.append(textElement('strong', '', release.title || 'Untitled release'));
      info.append(textElement('span', '', release.description || 'LuKa release'));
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
        const link = textElement('a', '', 'LISTEN ↗');
        externalLink(link, destination);
        row.append(link);
      }
      list.append(row);
    });
  }

  function renderVisuals(visuals) {
    const gallery = $('.visual-gallery');
    if (!gallery || !Array.isArray(visuals) || !visuals.length) return;
    gallery.replaceChildren();
    visuals.slice(0, 9).forEach((item, index) => {
      const card = document.createElement('article');
      card.className = `visual-card reveal visible${index === 0 ? ' card-tall' : index === 1 ? ' card-middle' : ' card-small'}`;
      const imageURL = safeURL(item.artwork_url || item.file_url);
      const destination = safeURL(item.external_url || item.file_url || item.artwork_url);
      const image = document.createElement(destination ? 'a' : 'div');
      image.className = `visual-image image-${['one', 'two', 'three'][index % 3]}`;
      if (destination) {
        externalLink(image, destination);
        image.setAttribute('aria-label', item.title || 'LuKa visual');
      }
      if (imageURL && /\.(png|jpe?g|webp|gif|avif)(?:$|\?)/i.test(imageURL)) {
        const img = document.createElement('img');
        img.src = imageURL;
        img.alt = item.title || '';
        img.loading = 'lazy';
        img.decoding = 'async';
        image.append(img);
      }
      image.append(textElement('span', 'image-number', String(index + 1).padStart(2, '0')));
      image.append(textElement('span', 'image-caption', item.title || 'LuKa visual'));
      card.append(image, textElement('p', '', item.description || item.title || 'LuKa visual'));
      gallery.append(card);
    });
  }

  function renderStreamingFeeds(spotify, apple) {
    const music = $('#music');
    if (!music) return;
    let section = $('#streamingFeeds');
    if (!section) {
      section = document.createElement('section');
      section.id = 'streamingFeeds';
      section.className = 'streaming-feeds reveal visible';
      const heading = document.createElement('div');
      heading.className = 'section-top';
      heading.append(textElement('p', 'eyebrow', 'Streaming / Listen everywhere'), textElement('span', 'micro', 'Spotify · Apple Music'));
      section.append(heading);
      music.append(section);
    }
    section.querySelectorAll('.streaming-content').forEach((node) => node.remove());

    const content = document.createElement('div');
    content.className = 'streaming-content';
    const services = [
      { name: 'Spotify', data: spotify, items: spotify?.latest || [], empty: 'Add your Spotify artist link in the dashboard to show releases.' },
      { name: 'Apple Music', data: apple, items: apple?.latest || [], empty: 'Add your Apple Music artist link to show releases.' }
    ];
    services.forEach((service) => {
      const group = document.createElement('div');
      group.className = 'platform-group';
      const top = document.createElement('div');
      top.className = 'platform-group-heading';
      top.append(textElement('h3', '', service.name));
      const serviceURL = safeURL(service.data?.artistUrl);
      if (serviceURL) {
        const visit = textElement('a', 'line-link', 'Visit artist ↗');
        externalLink(visit, serviceURL);
        top.append(visit);
      }
      const grid = document.createElement('div');
      grid.className = 'platform-grid';
      fillGrid(grid, service.items, service.name, service.empty);
      group.append(top, grid);
      content.append(group);
    });
    section.append(content);
  }

  function addSocialLink(key, label, href) {
    const list = $('.social-list');
    if (!list || !safeURL(href)) return;
    let anchor = list.querySelector(`[data-social="${key}"]`);
    if (!anchor) {
      anchor = document.createElement('a');
      anchor.dataset.social = key;
      anchor.append(textElement('span', '', ''), textElement('b', '', ''), textElement('i', '', '↗'));
      list.append(anchor);
    }
    anchor.querySelector('span').textContent = `${String(list.children.length).padStart(2, '0')} / ${label}`;
    anchor.querySelector('b').textContent = label === 'Spotify' ? 'Listen to LuKa' : 'Listen to LuKa';
    externalLink(anchor, href);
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
      const links = [
        ['youtube', 'YouTube'], ['instagram', 'Instagram'], ['x', 'X — Twitter'],
        ['apple_music', 'Apple Music'], ['spotify', 'Spotify']
      ];
      const socialAnchors = $$('.social-list a');
      links.forEach(([key], index) => {
        if (settings[key] && socialAnchors[index]) externalLink(socialAnchors[index], settings[key]);
      });
      if (settings.spotify && !$('.social-list [data-social="spotify"]')) addSocialLink('spotify', 'Spotify', settings.spotify);

      const bio = $('.about-copy .body-copy');
      if (bio && settings.artist_bio) bio.textContent = settings.artist_bio;
      const artistName = $('.hero-word');
      if (artistName && settings.artist_name) artistName.textContent = settings.artist_name;
      externalLink($('.yt-heading > a'), settings.youtube);
      renderReleaseList(content.filter((item) => item.kind === 'release'));
      renderVisuals(content.filter((item) => item.kind === 'visual'));

      const [spotify, apple] = await Promise.all([
        getJSON('/api/spotify').catch(() => ({ enabled: false, latest: [] })),
        getJSON('/api/apple-music').catch(() => ({ enabled: false, latest: [] }))
      ]);
      renderStreamingFeeds(spotify, apple);
    } catch {
      // Keep the designed static content visible if the Worker or D1 is unavailable.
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
