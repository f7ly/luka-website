/** Latest videos from the channel. */
import { CONFIG, SELECTORS } from './config.js';
import { $, escapeHtml, fetchJSON, formatNumber, logError, safeURL } from './utils.js';


export const YouTube = {
  allVideos: [],
  init() {
    if (!CONFIG.features.youtubeIntegration) return;
    const wrap = $(SELECTORS.ytVideoWrap);
    const grid = $(SELECTORS.ytGrid);
    if (!wrap && !grid) return;
    this.load();
  },

  async load() {
    this.showLoading();
    try {
      const data = await fetchJSON(CONFIG.api.youtube);
      if (!data.enabled || (!data.latest?.length && !data.popular?.length)) {
        this.showError(data.error || 'No videos available.');
        return;
      }
      const latest = data.latest || [];
      const popular = data.popular || [];
      const latestVideo = latest[0] || popular[0];
      this.allVideos = [...latest, ...popular].filter((v, i, arr) => arr.findIndex(x => x.id === v.id) === i);
      
      // Keep the homepage lightweight: load YouTube only after the visitor taps play.
      this.renderMainPlayer(latestVideo, false, true, true);
      this.updateLatestTitle(latestVideo);

      const sideVideos = [...latest.slice(1, 4), ...popular.slice(0, 3)]
        .filter((v, i, arr) => arr.findIndex(x => x.id === v.id) === i)
        .slice(0, 4);
      this.renderSideVideos(sideVideos);
      
      // YouTube cards use the visible embedded player; Discography audio is initialized from CMS data.

    } catch (error) {
      logError('YouTube fetch failed:', error);
      this.showError(error.message || 'Failed to load videos.');
    }
  },

  updateLatestTitle(video) {
    const titleEl = $(SELECTORS.latestVideoTitle);
    if (titleEl && video && titleEl.dataset.cmsFeatured !== '1') titleEl.textContent = video.title || 'Latest Video';
  },

  bindFeaturedVideo() {
    // Section 01 playback is controlled by the selected D1 release.
  },

  showLoading() {
    const wrap = $(SELECTORS.ytVideoWrap);
    if (wrap) {
      wrap.innerHTML = `<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;gap:15px;background:var(--surface);color:var(--text-muted);"><div style="width:40px;height:40px;border:2px solid var(--line);border-top-color:var(--text);border-radius:50%;animation:spin 1s linear infinite;"></div><span style="font-family:var(--font-mono);font-size:11px;text-transform:uppercase;letter-spacing:.1em;">Loading...</span></div>`;
    }
  },

  showError(message) {
    // Technical details stay in the console; visitors get a link to the channel instead.
    if (message) logError('YouTube unavailable:', message);
    const wrap = $(SELECTORS.ytVideoWrap);
    if (!wrap) return;
    const isArabic = document.documentElement.lang === 'ar';
    const channel = safeURL($('.youtube .track-link')?.getAttribute('href') || '') || 'https://youtube.com/@notlwka';
    wrap.innerHTML = `<a class="yt-fallback" href="${escapeHtml(channel)}" target="_blank" rel="noopener noreferrer">`
      + `<svg width="44" height="44" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M19.615 3.184c-3.604-.246-11.631-.245-15.23 0-3.897.266-4.356 2.62-4.385 8.816.029 6.185.484 8.549 4.385 8.816 3.6.245 11.626.246 15.23 0 3.897-.266 4.356-2.62 4.385-8.816-.029-6.185-.484-8.549-4.385-8.816zm-10.615 12.816v-8l8 3.993-8 4.007z"/></svg>`
      + `<span data-en="Videos are on YouTube" data-ar="الفيديوهات على يوتيوب">${isArabic ? 'الفيديوهات على يوتيوب' : 'Videos are on YouTube'}</span>`
      + `<small data-en="Open the channel" data-ar="افتح القناة">${isArabic ? 'افتح القناة' : 'Open the channel'}</small></a>`;
  },

  renderMainPlayer(video, autoplay = true, muted = true, lazy = false) {
    const wrap = $(SELECTORS.ytVideoWrap);
    if (!wrap || !video) return;

    // Do not initialize YouTube's heavy iframe while the homepage is loading.
    // Safari on mobile can become unresponsive when third-party media initializes eagerly.
    if (lazy) {
      const poster = video.thumbnail || `https://i.ytimg.com/vi/${encodeURIComponent(video.id)}/hqdefault.jpg`;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'yt-lazy-poster';
      button.setAttribute('aria-label', `Play ${video.title || 'LuKa video'}`);
      button.style.cssText = 'position:relative;display:block;width:100%;height:100%;min-height:300px;padding:0;border:0;cursor:pointer;background:#080808 center/cover no-repeat;';
      button.style.backgroundImage = `linear-gradient(#0002,#0005),url("${safeURL(poster)}")`;
      button.innerHTML = '<span aria-hidden="true" style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:64px;height:64px;border:1px solid #ffffffaa;border-radius:50%;display:grid;place-items:center;color:white;font-size:23px;background:#0008;">▶</span>';
      button.addEventListener('click', () => this.renderMainPlayer(video, true, true, false), { once: true });
      wrap.replaceChildren(button);
      const title = $(SELECTORS.latestVideoTitle);
      if (title) title.textContent = video.title || 'Latest Video';
      return;
    }

    const iframe = document.createElement('iframe');
    const params = new URLSearchParams({
      rel: '0',
      modestbranding: '1',
      playsinline: '1',
      autoplay: autoplay ? '1' : '0',
      mute: muted ? '1' : '0',
      controls: '0',
      loop: '1',
      playlist: video.id,
      iv_load_policy: '3',
      disablekb: '1'
    });
    iframe.src = `https://www.youtube-nocookie.com/embed/${video.id}?${params.toString()}`;
    iframe.title = video.title || 'LuKa video';
    iframe.allow = 'accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; web-share';
    iframe.allowFullscreen = true;
    iframe.style.cssText = 'width:100%;height:100%;min-height:300px;border:none;';
    wrap.replaceChildren(iframe);
    const title = $(SELECTORS.latestVideoTitle);
    if (title) title.textContent = video.title || 'Latest Video';
  },

  playVideoById(id, autoplay = true, muted = true) {
    const video = this.allVideos.find(item => item.id === id) || { id, title: 'LuKa video' };
    this.renderMainPlayer(video, autoplay, muted);
  },

  renderSideVideos(videos) {
    const grid = $(SELECTORS.ytGrid);
    if (!grid) return;
    grid.innerHTML = '';
    videos.forEach((video) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'yt-card';
      card.setAttribute('aria-label', `Play ${video.title}`);
      card.innerHTML = `<div class="yt-thumb" style="background-image:url(${escapeHtml(safeURL(video.thumbnail).replace(/[()'\\]/g, encodeURIComponent))});position:relative;">${video.views ? `<span style="position:absolute;bottom:6px;right:6px;background:rgba(0,0,0,.85);color:#fff;font-size:9px;padding:2px 5px;border-radius:2px;">${formatNumber(video.views)}</span>` : ''}<span class="yt-inline-play">▶</span></div><div class="yt-thumb-title">${escapeHtml(video.title)}</div>`;
      card.addEventListener('click', () => this.renderMainPlayer(video, true));
      grid.appendChild(card);
    });
  },
};
window.YouTubeSitePlayer = (id, autoplay = true) => YouTube.playVideoById(id, autoplay);
