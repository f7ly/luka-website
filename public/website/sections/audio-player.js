/**
 * Public featured release audio/video player.
 * This module owns only the featured player controls; CMS data remains in runtime.
 */
export function createAudioPlayer(dependencies) {
  const { SELECTORS, $, safeURL, logError, formatTime } = dependencies;

  const Player = {
    audio: null,
    tracks: [],
    currentIndex: 0,
    bar: null,
    titleEl: null,
    playBtn: null,
    progressEl: null,
    currentTimeEl: null,
    durationEl: null,

    init(tracks) {
      this.tracks = Array.isArray(tracks) ? tracks : [];
      if (!this.tracks.length) return;
      this.bar = $(SELECTORS.playerBar);
      this.titleEl = $(SELECTORS.playerTitle);
      this.playBtn = $(SELECTORS.playPauseBtn);
      this.progressEl = $(SELECTORS.playerProgress);
      this.currentTimeEl = $(SELECTORS.playerTimeCurrent);
      this.durationEl = $(SELECTORS.playerTimeDuration);

      // Audio must initialize even when the optional bottom player bar is absent.
      if (!this.audio) {
        this.audio = new Audio();
        this.audio.preload = 'auto';
        this.audio.addEventListener('timeupdate', () => this.updateProgress());
        this.audio.addEventListener('loadedmetadata', () => {
          if (this.durationEl) this.durationEl.textContent = formatTime(this.audio.duration);
        });
        this.audio.addEventListener('play', () => {
          this.updatePlayButton(true);
          $('.vinyl-wrap')?.classList.add('is-playing');
        });
        this.audio.addEventListener('pause', () => {
          this.updatePlayButton(false);
          $('.vinyl-wrap')?.classList.remove('is-playing');
          $('.vinyl-track-frame')?.remove();
        });
        this.audio.addEventListener('ended', () => this.next());
        this.audio.addEventListener('error', () => logError('Audio playback failed. Check the uploaded audio file URL and format.'));
      }
      this.updateTitle(this.tracks[0]);
      this.bindControls();
      this.bindFeaturedButton();
      // The featured play button is bound to the latest YouTube API result,
      // not to a CMS release record. See YouTube.bindFeaturedVideo().
    },

    bindFeaturedButton() {
      const button = $('.vinyl-wrap .play-btn');
      if (!button || button.dataset.cmsPlayerBound === '1') return;
      button.dataset.cmsPlayerBound = '1';
      button.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        if (!this.tracks.length) {
          window.alert(document.documentElement.lang === 'ar' ? 'لا يوجد مقطع منشور في قسم التردد. اختر إصدارًا من لوحة التحكم أولاً.' : 'No published featured release is available. Select a release in the dashboard first.');
          return;
        }
        if (this.audio && !this.audio.paused && this.audio.src) { this.audio.pause(); return; }
        this.playCurrent();
      });
    },

    isAudioUrl(value) {
      return /\.(mp3|m4a|m4b|aac|wav|wave|ogg|oga|opus|flac|aif|aiff|caf|mp2|mpga)(?:[?#].*)?$/i.test(String(value || ''));
    },

    isVideoUrl(value) {
      return /\.(mp4|webm|mov|m4v)(?:[?#].*)?$/i.test(String(value || ''));
    },

    updateTitle(track) {
      if (this.titleEl && track) this.titleEl.textContent = track.title || 'Untitled Track';
      const vinyl = $('.vinyl');
      const wrap = $('.vinyl-wrap');
      const oldFrame = wrap?.querySelector('.vinyl-track-frame');
      if (oldFrame) oldFrame.remove();
      wrap?.classList.remove('is-playing');
      const art = track && (track.artwork_url || track.thumbnail);
      if (vinyl && art) vinyl.style.backgroundImage = `url("${safeURL(art)}")`;
    },

    playCurrent() {
      const track = this.tracks[this.currentIndex];
      if (!track) return;
      this.updateTitle(track);
      const mediaUrl = String(track.file_url || '').trim();
      if (mediaUrl && this.isAudioUrl(mediaUrl)) {
        const audioUrl = safeURL(mediaUrl);
        if (!audioUrl) {
          logError('Invalid audio URL for track:', track.title);
          return;
        }
        if (this.audio.src !== audioUrl) this.audio.src = audioUrl;
        this.bar?.classList.remove('hidden');
        this.audio.play().then(() => {
          $('.vinyl-wrap')?.classList.add('is-playing');
          this.updatePlayButton(true);
        }).catch(error => logError('Audio could not start:', error));
        return;
      }
      if (mediaUrl && this.isVideoUrl(mediaUrl)) {
        const wrap = $('.vinyl-wrap');
        if (wrap) {
          wrap.querySelector('.vinyl-track-frame')?.remove();
          const video = document.createElement('video');
          video.className = 'vinyl-track-frame';
          video.controls = true; video.autoplay = true; video.playsInline = true;
          video.src = safeURL(mediaUrl);
          video.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:#000;z-index:30;';
          wrap.appendChild(video);
        }
        return;
      }
      // Check both CMS URL fields. The YouTube link may be stored in either one.
      const youtubeSources = [track.external_url, mediaUrl].filter(Boolean);
      const videoId = youtubeSources.map(value => this.youtubeId(value)).find(Boolean);
      if (videoId) {
        this.playYouTubeInFeatured(videoId, track.title || 'LuKa');
        return;
      }
      if (track.external_url) {
        const embed = this.spotifyEmbed(track.external_url) || this.platformEmbed(track.external_url);
        if (embed) {
          const wrap = $('.vinyl-wrap');
          if (wrap) {
            wrap.querySelector('.vinyl-track-frame')?.remove();
            const frame = document.createElement('iframe');
            frame.className = 'vinyl-track-frame'; frame.src = embed;
            frame.allow = 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture';
            frame.allowFullscreen = true;
            frame.referrerPolicy = 'strict-origin-when-cross-origin';
            frame.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;min-height:100%;border:0;background:#000;z-index:30;';
            wrap.appendChild(frame);
          }
          return;
        }
        window.open(track.external_url, '_blank', 'noopener,noreferrer');
      }
    },

    playYouTubeInFeatured(videoId, title) {
      const wrap = $('.vinyl-wrap');
      if (!wrap) return;
      // Keep the track in its own artwork/player area; never jump to the YouTube section.
      wrap.classList.add('is-playing');
      const oldFrame = wrap.querySelector('.vinyl-track-frame');
      if (oldFrame) oldFrame.remove();
      const frame = document.createElement('iframe');
      const params = new URLSearchParams({
        autoplay: '1',
        mute: '0',
        controls: '1',
        playsinline: '1',
        rel: '0',
        modestbranding: '1',
        enablejsapi: '1',
        origin: window.location.origin
      });
      frame.className = 'vinyl-track-frame';
      frame.src = `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?${params.toString()}`;
      frame.title = title;
      frame.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
      frame.allow = 'autoplay; encrypted-media; picture-in-picture; web-share';
      frame.allowFullscreen = true;
      frame.loading = 'eager';
      frame.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;min-height:100%;border:0;background:#000;z-index:30;display:block;';
      wrap.appendChild(frame);
      const titleEl = $('#latestVideoTitle');
      if (titleEl) titleEl.textContent = title;
    },

    youtubeId(value) {
      const raw = String(value || '').trim();
      if (/^[A-Za-z0-9_-]{11}$/.test(raw)) return raw;
      try {
        const url = new URL(raw.includes('://') ? raw : `https://${raw}`);
        if (url.hostname.endsWith('youtu.be')) return url.pathname.split('/').filter(Boolean)[0] || '';
        const fromQuery = url.searchParams.get('v');
        if (fromQuery && /^[A-Za-z0-9_-]{11}$/.test(fromQuery)) return fromQuery;
        const parts = url.pathname.split('/').filter(Boolean);
        const marker = parts.findIndex(part => ['embed', 'shorts', 'live'].includes(part));
        if (marker >= 0 && /^[A-Za-z0-9_-]{11}$/.test(parts[marker + 1] || '')) return parts[marker + 1];
      } catch {}
      return '';
    },

    spotifyEmbed(value) {
      const match = String(value || '').match(/open\.spotify\.com\/(track|album|playlist|episode|show)\/([A-Za-z0-9]+)/i);
      return match ? `https://open.spotify.com/embed/${match[1]}/${match[2]}` : '';
    },

    platformEmbed(value) {
      const raw = String(value || '').trim();
      if (!raw) return '';
      try {
        const url = new URL(raw);
        const host = url.hostname.toLowerCase();
        if (['soundcloud.com','www.soundcloud.com','m.soundcloud.com'].includes(host))
          return 'https://w.soundcloud.com/player/?url=' + encodeURIComponent(url.href) + '&auto_play=true&visual=true';
        if (['vimeo.com','www.vimeo.com','player.vimeo.com'].includes(host)) {
          const match = url.pathname.match(/\/(?:video\/)?(\d+)/);
          if (match) return 'https://player.vimeo.com/video/' + match[1] + '?autoplay=1';
        }
        if (['mixcloud.com','www.mixcloud.com'].includes(host))
          return 'https://www.mixcloud.com/widget/iframe/?hide_cover=1&autoplay=1&feed=' + encodeURIComponent(url.pathname);
        if (['music.apple.com','www.music.apple.com'].includes(host))
          return 'https://embed.music.apple.com' + url.pathname + url.search;
        if (['tidal.com','listen.tidal.com'].includes(host)) {
          const match = url.pathname.match(/\/(track|album|playlist)\/(\d+)/i);
          if (match) return 'https://embed.tidal.com/' + (match[1] === 'track' ? 'tracks' : match[1] === 'album' ? 'albums' : 'playlists') + '/' + match[2];
        }
        if (['deezer.com','www.deezer.com'].includes(host)) {
          const match = url.pathname.match(/\/(track|album|playlist)\/(\d+)/i);
          if (match) return 'https://widget.deezer.com/widget/dark/' + match[1] + '/' + match[2];
        }
        if (host === 'bandcamp.com' || host.endsWith('.bandcamp.com')) {
          if (url.pathname.includes('/EmbeddedPlayer/')) return url.href;
        }
      } catch {}
      return '';
    },

    bindControls() {
      if (this.bound) return;
      this.bound = true;
      this.playBtn?.addEventListener('click', () => {
        if (!this.audio) return;
        if (this.audio.paused) this.audio.play().catch(error => logError('Audio could not start:', error));
        else this.audio.pause();
      });
      $('#prevTrack')?.addEventListener('click', () => this.prev());
      $('#nextTrack')?.addEventListener('click', () => this.next());
      this.progressEl?.addEventListener('input', event => {
        if (this.audio && Number.isFinite(this.audio.duration)) this.audio.currentTime = (Number(event.target.value) / 100) * this.audio.duration;
      });
    },

    updateProgress() {
      if (!this.audio || !Number.isFinite(this.audio.duration) || this.audio.duration <= 0) return;
      if (this.progressEl) this.progressEl.value = (this.audio.currentTime / this.audio.duration) * 100;
      if (this.currentTimeEl) this.currentTimeEl.textContent = formatTime(this.audio.currentTime);
      if (this.durationEl) this.durationEl.textContent = formatTime(this.audio.duration);
    },

    updatePlayButton(playing) {
      const playIcon = $('#playIcon');
      const pauseIcon = $('#pauseIcon');
      if (playIcon) playIcon.style.display = playing ? 'none' : 'block';
      if (pauseIcon) pauseIcon.style.display = playing ? 'block' : 'none';
    },

    prev() {
      if (!this.tracks.length) return;
      this.currentIndex = (this.currentIndex - 1 + this.tracks.length) % this.tracks.length;
      this.updateTitle(this.tracks[this.currentIndex]);
      this.playCurrent();
    },

    next() {
      if (!this.tracks.length) return;
      this.currentIndex = (this.currentIndex + 1) % this.tracks.length;
      this.updateTitle(this.tracks[this.currentIndex]);
      this.playCurrent();
    }
  };

  // ==========================================================================
  // 12. SUPPORT TICKET MODULE
  // ==========================================================================

  return Player;
}
