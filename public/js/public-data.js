/** Loads the site content from the Studio and fills the page. */
import { CONFIG, PREVIEW_MODE, SELECTORS, previewDraft, resolveSiteSettings } from './config.js';
import { setupFrequencyPlayer } from './frequency-player.js';
import { HeaderNavigationMotion } from './header-nav.js';
import { Player } from './player-bar.js';
import { renderArtistProfile } from './profile.js';
import { $, createElement, escapeHtml, fetchJSON, logError, safeURL } from './utils.js';

export const PublicData = {
  async load() {
    try {
      // Visit analytics must never delay the public music/catalog payload.
      try {
        if (!PREVIEW_MODE && !sessionStorage.getItem('luka_visit_tracked')) {
          fetch('/api/visit', { method: 'POST', keepalive: true })
            .then(response => {
              if (response.ok) {
                try { sessionStorage.setItem('luka_visit_tracked', '1'); } catch {}
              }
            })
            .catch(() => {});
        }
      } catch {}
      const data = await fetchJSON(CONFIG.api.publicData).catch(error => { resolveSiteSettings(null); throw error; });
      if (!data) { resolveSiteSettings(null); return; }
      resolveSiteSettings(data.settings || {});
      // In Studio preview, unsaved edits are layered over the published settings.
      const s = { ...(data.settings || {}), ...(previewDraft() || {}) };
      renderArtistProfile(s);
      HeaderNavigationMotion.refresh();
      const publishedLibrary = Array.isArray(data.studioLibrary)
        ? data.studioLibrary.filter(item => Number(item.published) === 1)
        : [];
      const audioItems = publishedLibrary
        .filter(item => ['audio','frequency'].includes(item.category) && (String(item.media_url || '').trim() || String(item.external_url || '').trim()))
        .sort((a,b) => Number(a.sort_order || 0) - Number(b.sort_order || 0) || Date.parse(b.created_at || 0) - Date.parse(a.created_at || 0));
      setupFrequencyPlayer(audioItems);

      // Published Audio and Video library items are part of the public CMS feed.
      // Render each category independently so a missing media file cannot hide
      // the other library or the rest of the homepage.
      const renderPublicLibrary = (category, rootId, gridId) => {
        const root = document.getElementById(rootId);
        const grid = document.getElementById(gridId);
        if (!root || !grid) return;
        const entries = publishedLibrary.filter(item => item.category === category);
        if (!entries.length) { root.hidden = true; grid.replaceChildren(); return; }
        root.hidden = false;
        grid.innerHTML = entries.map(item => {
          const title = escapeHtml(item.title || 'Untitled');
          const description = escapeHtml(item.description || '');
          const media = safeURL(item.media_url || '');
          const external = safeURL(item.external_url || '');
          const artwork = safeURL(item.artwork_url || '');
          const cover = artwork
            ? '<img class="studio-public-cover" src="' + escapeHtml(artwork) + '" alt="' + title + ' artwork" loading="lazy">'
            : '<div class="studio-public-cover studio-public-cover-empty" aria-hidden="true">♫</div>';
          const player = category === 'audio'
            ? (media ? '<audio controls preload="none" src="' + escapeHtml(media) + '">Your browser does not support audio playback.</audio>' : '')
            : (media ? '<video controls playsinline preload="metadata"' + (artwork ? ' poster="' + escapeHtml(artwork) + '"' : '') + '><source src="' + escapeHtml(media) + '">Your browser does not support video playback.</video>' : '');
          const open = external ? '<a class="studio-public-open" href="' + escapeHtml(external) + '" target="_blank" rel="noopener noreferrer">OPEN ↗</a>' : '';
          if (category === 'video') {
            // Videos fill the whole width; a cover image is not needed here.
            const body = media
              ? '<video controls playsinline muted loop autoplay preload="metadata" data-autoplay><source src="' + escapeHtml(media + '#t=0.1') + '">Your browser does not support video playback.</video>'
              : open;
            return '<article class="studio-public-video">' + body + '<div class="studio-public-video-copy"><h4>' + title + '</h4>' + (description ? '<p>' + description + '</p>' : '') + (media ? open : '') + '</div></article>';
          }
          return '<article class="studio-public-card">' + cover + '<div class="studio-public-copy"><h4>' + title + '</h4>' + (description ? '<p>' + description + '</p>' : '') + player + open + '</div></article>';
        }).join('');
      };
      renderPublicLibrary('video', 'publicVideoLibrary', 'publicVideoGrid');
      // Videos start on their own, without sound, while they are on screen; the controls stay for sound and pausing.
      const autoVideos = Array.from(document.querySelectorAll('#publicVideoGrid video[data-autoplay]'));
      if (autoVideos.length && 'IntersectionObserver' in window) {
        const stoppedByVisitor = new WeakSet();
        autoVideos.forEach(video => {
          video.muted = true;
          video.addEventListener('pause', () => { if (video.dataset.offscreen !== '1') stoppedByVisitor.add(video); });
          video.addEventListener('play', () => stoppedByVisitor.delete(video));
        });
        const watcher = new IntersectionObserver(entries => entries.forEach(entry => {
          const video = entry.target;
          if (entry.isIntersecting) {
            video.dataset.offscreen = '0';
            if (!stoppedByVisitor.has(video)) video.play().catch(() => {});
          } else if (!video.paused) {
            video.dataset.offscreen = '1';
            video.pause();
          }
        }), { threshold: 0.35 });
        autoVideos.forEach(video => watcher.observe(video));
      }


      const items = Array.isArray(data.content) ? data.content : [];
      const setText = (selector, value) => {
        const el = $(selector);
        if (el && value !== undefined && value !== null && value !== '') el.textContent = value;
      };
      const setLink = (selector, value) => {
        const el = $(selector);
        if (el && value) el.setAttribute('href', value);
      };
      const setVisible = (selector, value) => {
        const el = $(selector);
        if (el && value !== undefined && value !== null && value !== '') el.hidden = value === '0' || value === 'false' || value === false;
      };
      setText('.logo', s.artist_name);
      setText('.hero-subtitle', s.hero_subtitle);
      setText('.hero-title .line:first-child span', s.hero_title_1);
      setText('.hero-title .line:last-child span', s.hero_title_2);
      // Allow line breaks in the hero copy, but never raw HTML from settings.
      if (s.hero_desc) { const el = $('.hero-desc'); if (el) el.innerHTML = escapeHtml(s.hero_desc).replace(/&lt;br\s*\/?&gt;|\n/gi, '<br>'); }
      setText('.btn-circle span', s.hero_btn);
      setText('.music .section-title', s.music_section_title);
      setText('.music-info h3', s.music_title);
      setText('.music-info p', s.music_desc);
      setText('.track-label', s.track_label);
      setText('.music-info .track-link', s.music_link_text);
      setText('.track-details .track-link', s.music_link_text);
      setLink('.music-info .track-link', s.music_link_url);
      setVisible('.music', s.music_enabled);
      setText('.visuals .section-title', s.visuals_title);
      setText('.youtube .section-title span:first-child', s.youtube_title);
      setText('.streaming .section-title', s.streaming_title);
      setText('.support-info h3', s.support_title);
      setText('.support-info p', s.support_desc);
      setText('.footer-inner p', s.footer_text);
      const setCmsDescription = (selector, id, value) => {
        if (!value) return;
        const header = $(selector);
        if (!header) return;
        let el = document.getElementById(id);
        if (!el) { el = document.createElement('p'); el.id = id; el.className = 'cms-section-desc'; header.appendChild(el); }
        el.textContent = value;
      };
      setCmsDescription('.visuals .section-header', 'visualsSectionDesc', s.visuals_desc);
      setCmsDescription('.youtube .section-header', 'youtubeSectionDesc', s.youtube_desc);
      setCmsDescription('.streaming .section-header', 'streamingSectionDesc', s.streaming_desc);
      setVisible('.youtube', s.youtube_enabled);
      setVisible('.support', s.support_enabled);
      setVisible('.spotify-card', s.spotify_enabled);
      setVisible('.apple-card', s.apple_music_enabled);
      setLink('.spotify-card', s.spotify);
      setLink('.apple-card', s.apple_music);
      setLink('.youtube .track-link', s.youtube);
      setText('.spotify-card .streaming-info p', s.spotify_desc);
      setText('.apple-card .streaming-info p', s.apple_music_desc);
      const streamingGrid = $('.streaming-grid');
      if (streamingGrid) {
        const section = $('.streaming');
        if (section) section.hidden = !streamingGrid.querySelector('.streaming-card:not([hidden])');
      }
      const visuals = items.filter(item => item.kind === 'visual' && Number(item.published) === 1);
      const galleryGrid = $('.gallery-grid');
      if (galleryGrid) {
        const galleryItems = visuals
          .map(item => ({ item, imgUrl: safeURL(item.artwork_url || item.file_url || '') }))
          .filter(entry => entry.imgUrl);
        galleryGrid.replaceChildren(...galleryItems.map(({ item, imgUrl }, index) => {
          const tile = createElement('div', `gallery-item ${index === 0 ? 'tall' : (index === 1 ? 'wide' : '')} reveal visible`);
          const image = createElement('div', 'img-placeholder');
          image.style.backgroundImage = `url("${imgUrl.replace(/"/g, '%22')}")`;
          image.setAttribute('role', 'img');
          image.setAttribute('aria-label', item.title || 'LuKa visual');
          tile.appendChild(image);
          return tile;
        }));
        // No published visuals yet: hide the empty section and its menu link.
        const visualsSection = $('.visuals');
        if (visualsSection) visualsSection.hidden = galleryItems.length === 0;
        const visualsLink = $('.cesium-nav a[href="#visuals"]');
        if (visualsLink) visualsLink.hidden = galleryItems.length === 0;
        HeaderNavigationMotion.refresh();
      }
      const releases = items.filter(item => item.kind === 'release' && Number(item.published) === 1)
        .sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0));
      const discographyRoot = document.getElementById('publicDiscography');
      const discographyGrid = document.getElementById('publicDiscographyGrid');
      if (discographyRoot && discographyGrid) {
        if (!releases.length) {
          discographyRoot.hidden = true;
          discographyGrid.replaceChildren();
        } else {
          discographyRoot.hidden = false;
          discographyGrid.innerHTML = releases.map(item => {
            const title = escapeHtml(item.title || '');
            const description = escapeHtml(item.description || '');
            const artwork = safeURL(item.artwork_url || '');
            const audio = safeURL(item.file_url || '');
            const external = safeURL(item.external_url || '');
            const cover = artwork
              ? '<img class="studio-public-cover" src="' + escapeHtml(artwork) + '" alt="' + title + ' artwork" loading="lazy">'
              : '<div class="studio-public-cover studio-public-cover-empty" aria-hidden="true">♫</div>';
            const player = audio
              ? '<audio controls preload="none" src="' + escapeHtml(audio) + '">Your browser does not support audio playback.</audio>'
              : '';
            const open = external
              ? '<a class="studio-public-open" href="' + escapeHtml(external) + '" target="_blank" rel="noopener noreferrer">LISTEN ↗</a>'
              : '';
            return '<article class="studio-public-card">' + cover + '<div class="studio-public-copy"><h4>' + title + '</h4>' + (description ? '<p>' + description + '</p>' : '') + player + open + '</div></article>';
          }).join('');
        }
      }
      const featured = s.featured_content_id ? releases.find(item => String(item.id) === String(s.featured_content_id)) : null;
      const track = featured || releases[0] || null;
      const titleEl = $(SELECTORS.latestVideoTitle);
      const trackLabelEl = $('.track-label');
      const artworkEl = $('.vinyl');
      const detailLink = $('.track-details .track-link');
      if (track) {
        if (titleEl) { titleEl.textContent = track.title || ''; titleEl.dataset.cmsFeatured = '1'; }
        setText('.music-info p', track.description || s.music_desc);
        if (trackLabelEl) trackLabelEl.textContent = s.track_label || 'Featured Release';
        if (artworkEl) {
          const artwork = safeURL(track.artwork_url || '');
          if (artwork) artworkEl.style.backgroundImage = `url("${artwork}")`;
          else artworkEl.style.removeProperty('background-image');
        }
        if (detailLink) {
          const destination = track.external_url || s.music_link_url || '#youtube';
          detailLink.setAttribute('href', destination);
          if (/^https?:\/\//i.test(destination)) { detailLink.setAttribute('target', '_blank'); detailLink.setAttribute('rel', 'noopener noreferrer'); }
          else { detailLink.removeAttribute('target'); detailLink.removeAttribute('rel'); }
        }
        Player.init([track]);
        Player.currentIndex = 0;
        // The frequency deck is the primary player when the studio library
        // contains audio. Otherwise use the selected featured release as the
        // page-entry soundtrack, with an iOS-safe first-gesture retry.
        if (!audioItems.length) {
          const featuredAudioUrl = safeURL(track.file_url || '');
          const isDirectFeaturedAudio = !!featuredAudioUrl && Player.isAudioUrl(featuredAudioUrl);
          Player.playCurrent();
          if (isDirectFeaturedAudio) {
            const unlockFeaturedAudio = event => {
              if (event.target?.closest?.('.vinyl-wrap .play-btn, #playPauseTrack, #prevTrack, #nextTrack')) return;
              if (Player.audio && !Player.audio.paused) {
                document.removeEventListener('pointerdown', unlockFeaturedAudio, true);
                document.removeEventListener('keydown', unlockFeaturedAudio, true);
                return;
              }
              Player.playCurrent();
            };
            document.addEventListener('pointerdown', unlockFeaturedAudio, true);
            document.addEventListener('keydown', unlockFeaturedAudio, true);
          }
        }
      } else {
        if (titleEl) delete titleEl.dataset.cmsFeatured;
        if (trackLabelEl && s.track_label) trackLabelEl.textContent = s.track_label;
        if (detailLink && s.music_link_url) detailLink.setAttribute('href', s.music_link_url);
      }
    } catch (error) { logError('Failed to load public data:', error); }
  },
};
