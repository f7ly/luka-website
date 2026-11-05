/**
 * LuKa® - Main JavaScript (Complete, Compact & Fixed)
 */
(() => {
  'use strict';

  const CONFIG = {
    anim: { preMin: 800, preFall: 4000, curDot: 0.5, curFol: 0.15, revThr: 0.15, magStr: 0.3 },
    api: { pub: '/api/public', yt: '/api/youtube', tick: '/api/public/tickets', timeout: 12000 },
    feat: { cursor: true, mag: true, prog: true, rev: true, yt: true, tick: true },
    debug: true
  };

  const SEL = {
    pre: '#preloader', cur: '#cursor', fol: '#cursorFollower', menu: '#menuBtn', nav: '#nav',
    head: '.header', rev: '.reveal', mag: '.magnetic, .btn-circle', play: '.play-btn',
    form: '#ticketForm', stat: '#formStatus', sub: '.btn-submit', ytWrap: '.yt-video-wrap',
    ytGrid: '.yt-grid', ytHold: '.yt-video-placeholder', anchors: 'a[href^="#"]',
    vTitle: '#latestVideoTitle', myTick: '#myTicketsBtn'
  };

  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => Array.from(c.querySelectorAll(s));
  const pRed = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pFine = window.matchMedia('(pointer: fine)').matches;

  const log = (...a) => CONFIG.debug && console.log('%c[LuKa]', 'color:#4ade80', ...a);
  const err = (...a) => CONFIG.debug && console.error('%c[LuKa Err]', 'color:#f87171', ...a);

  const mkEl = (t, c = '', x = '') => { const e = document.createElement(t); if (c) e.className = c; if (x) e.textContent = x; return e; };
  const safeURL = (v) => { if (!v || typeof v !== 'string') return ''; try { const u = new URL(v, location.origin); return ['http:', 'https:'].includes(u.protocol) ? u.href : ''; } catch { return ''; } };
  const fmtNum = (n) => { n = Number(n); if (isNaN(n)) return '0'; if (n >= 1e6) return (n / 1e6).toFixed(1) + 'M'; if (n >= 1e3) return (n / 1e3).toFixed(1) + 'K'; return n.toString(); };
  const fmtTime = (s) => { if (!s || isNaN(s)) return '0:00'; const m = Math.floor(s / 60), sc = Math.floor(s % 60); return `${m}:${sc < 10 ? '0' : ''}${sc}`; };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  async function fetchJ(url, opt = {}) {
    const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), CONFIG.api.timeout);
    try {
      const res = await fetch(url, { ...opt, signal: ctrl.signal, headers: { Accept: 'application/json', ...(opt.headers || {}) } });
      clearTimeout(t);
      if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || `HTTP ${res.status}`); }
      return await res.json();
    } catch (e) { clearTimeout(t); throw e; }
  }

  const deb = (fn, w) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), w); }; };
  const thr = (fn, w) => { let l = 0; return (...a) => { const n = Date.now(); if (n - l >= w) { l = n; fn(...a); } }; };

  // 01. PREFS (Theme & Lang)
  const Prefs = {
    init() { this.theme(); this.lang(); this.bind(); },
    theme() {
      const sv = localStorage.getItem('luka_theme') || 'dark';
      if (sv === 'light') { document.body.classList.add('light-mode'); this.iTheme('light'); } else { this.iTheme('dark'); }
    },
    togTheme() {
      const isL = document.body.classList.toggle('light-mode');
      localStorage.setItem('luka_theme', isL ? 'light' : 'dark');
      this.iTheme(isL ? 'light' : 'dark');
    },
    iTheme(th) {
      const s = $('.sun-icon'), m = $('.moon-icon');
      if (!s || !m) return;
      s.style.display = th === 'light' ? 'none' : 'block';
      m.style.display = th === 'light' ? 'block' : 'none';
    },
    lang() { this.setLang(localStorage.getItem('luka_lang') || 'en'); },
    togLang() { this.setLang(document.documentElement.lang === 'en' ? 'ar' : 'en'); },
    setLang(l) {
      document.documentElement.lang = l;
      document.documentElement.dir = l === 'ar' ? 'rtl' : 'ltr';
      localStorage.setItem('luka_lang', l);
      const b = $('.lang-text'); if (b) b.textContent = l === 'en' ? 'عربي' : 'English';
      $$('[data-en][data-ar]').forEach(el => {
        const x = el.getAttribute(`data-${l}`);
        if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') el.placeholder = x;
        else if (el.tagName === 'OPTION') el.textContent = x;
        else if (x.includes('<a')) el.innerHTML = x;
        else el.textContent = x;
      });
    },
    bind() {
      $('#themeToggle')?.addEventListener('click', () => this.togTheme());
      $('#langToggle')?.addEventListener('click', () => this.togLang());
    }
  };

  // 02. PRELOADER
  const Preloader = {
    el: null, hid: false,
    init() {
      this.el = $(SEL.pre); if (!this.el) return;
      document.body.style.overflow = 'hidden';
      if (document.readyState === 'complete') setTimeout(() => this.hide(), CONFIG.anim.preMin);
      else window.addEventListener('load', () => setTimeout(() => this.hide(), CONFIG.anim.preMin));
      setTimeout(() => this.hide(), CONFIG.anim.preFall);
    },
    hide() {
      if (this.hid || !this.el) return; this.hid = true;
      this.el.classList.add('hidden');
      setTimeout(() => { if (this.el) this.el.style.display = 'none'; document.body.style.overflow = ''; }, 900);
    }
  };

  // 03. CURSOR
  const Cursor = {
    dot: null, fol: null, mx: 0, my: 0, dx: 0, dy: 0, fx: 0, fy: 0, anim: false,
    init() {
      if (!CONFIG.feat.cursor || !pFine || pRed) return;
      this.dot = $(SEL.cur); this.fol = $(SEL.fol);
      if (!this.dot || !this.fol) return;
      document.addEventListener('mousemove', e => {
        this.mx = e.clientX; this.my = e.clientY;
        if (!this.anim) { this.anim = true; requestAnimationFrame(() => this.animate()); }
      }, { passive: true });
      const hov = 'a, button, input, textarea, select, .yt-card, .play-btn, .gallery-item, .streaming-card, .icon-btn';
      document.addEventListener('mouseover', e => { if (e.target.closest?.(hov)) document.body.classList.add('cursor-hover'); });
      document.addEventListener('mouseout', e => { if (e.target.closest?.(hov)) document.body.classList.remove('cursor-hover'); });
    },
    animate() {
      this.dx += (this.mx - this.dx) * CONFIG.anim.curDot; this.dy += (this.my - this.dy) * CONFIG.anim.curDot;
      this.dot.style.transform = `translate(${this.dx}px, ${this.dy}px)`;
      this.fx += (this.mx - this.fx) * CONFIG.anim.curFol; this.fy += (this.my - this.fy) * CONFIG.anim.curFol;
      this.fol.style.transform = `translate(${this.fx}px, ${this.fy}px)`;
      if (Math.abs(this.mx - this.dx) + Math.abs(this.my - this.dy) > 0.1) requestAnimationFrame(() => this.animate());
      else this.anim = false;
    }
  };

  // 04. SCROLL PROGRESS
  const Prog = {
    init() {
      if (!CONFIG.feat.prog) return;
      const b = mkEl('div', 'scroll-progress'); b.setAttribute('aria-hidden', 'true'); document.body.appendChild(b);
      window.addEventListener('scroll', thr(() => {
        const t = window.scrollY, h = document.documentElement.scrollHeight - window.innerHeight;
        b.style.width = `${h > 0 ? Math.min(100, (t / h) * 100) : 0}%`;
      }, 16), { passive: true });
    }
  };

  // 05. NAVIGATION
  const Nav = {
    isOpen: false,
    init() {
      const btn = $(SEL.menu), nav = $(SEL.nav); if (!btn || !nav) return;
      btn.addEventListener('click', () => this.tog(btn, nav));
      $$('a', nav).forEach(a => a.addEventListener('click', () => this.cls(btn, nav)));
      document.addEventListener('keydown', e => { if (e.key === 'Escape' && this.isOpen) this.cls(btn, nav); });
    },
    tog(btn, nav) { this.isOpen ? this.cls(btn, nav) : this.opn(btn, nav); },
    opn(btn, nav) { this.isOpen = true; nav.classList.add('active'); btn.classList.add('active'); document.body.style.overflow = 'hidden'; },
    cls(btn, nav) { this.isOpen = false; nav.classList.remove('active'); btn.classList.remove('active'); document.body.style.overflow = ''; }
  };

  // 06. REVEAL
  const Reveal = {
    init() {
      if (!CONFIG.feat.rev) return;
      const els = $$(SEL.rev); if (!els.length) return;
      if (!('IntersectionObserver' in window) || pRed) { els.forEach(e => e.classList.add('visible')); return; }
      const obs = new IntersectionObserver((ents) => {
        ents.forEach(e => { if (e.isIntersecting) { e.target.classList.add('visible'); obs.unobserve(e.target); } });
      }, { threshold: CONFIG.anim.revThr, rootMargin: '0px 0px -50px 0px' });
      els.forEach(e => obs.observe(e));
    }
  };

  // 07. MAGNETIC
  const Mag = {
    init() {
      if (!CONFIG.feat.mag || !pFine || pRed) return;
      $$(SEL.mag).forEach(btn => {
        let h = false;
        btn.addEventListener('mouseenter', () => h = true);
        btn.addEventListener('mousemove', e => {
          if (!h) return; const r = btn.getBoundingClientRect();
          btn.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * CONFIG.anim.magStr}px, ${(e.clientY - r.top - r.height / 2) * CONFIG.anim.magStr}px)`;
        });
        btn.addEventListener('mouseleave', () => { h = false; btn.style.transform = 'translate(0,0)'; });
      });
    }
  };

  // 08. MY TICKETS
  const MyTickets = {
    K: 'luka_my_tickets',
    get() { try { return JSON.parse(localStorage.getItem(this.K) || '[]'); } catch { return []; } },
    save(id) { try { const t = this.get(); if (!t.includes(id)) { t.unshift(id); localStorage.setItem(this.K, JSON.stringify(t.slice(0, 10))); } } catch {} },
    init() {
      const b = $(SEL.myTick); if (!b) return;
      const sv = this.get();
      if (!sv.length) { b.classList.add('hidden'); return; }
      b.classList.remove('hidden');
      const nb = b.cloneNode(true); b.parentNode.replaceChild(nb, b);
      nb.addEventListener('click', e => {
        e.preventDefault();
        if (sv.length === 1) location.href = `/ticket.html?id=${sv[0]}`;
        else this.show(sv);
      });
    },
    show(t) {
      const ex = $('#my-tickets-modal'); if (ex) ex.remove();
      const md = document.createElement('div'); md.id = 'my-tickets-modal';
      md.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,0.92);display:flex;align-items:center;justify-content:center;padding:20px;';
      md.innerHTML = `
        <div style="background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:28px;max-width:420px;width:100%;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:20px;">
            <h3 style="margin:0;font-family:var(--font-main);font-size:18px;color:var(--text);">${document.documentElement.lang === 'en' ? 'My Tickets' : 'تذاكري'}</h3>
            <button id="closeTicketsModal" style="background:none;border:none;color:var(--text-muted);font-size:22px;cursor:pointer;">×</button>
          </div>
          <div style="display:flex;flex-direction:column;gap:8px;">
            ${t.map(id => `<a href="/ticket.html?id=${id}" style="padding:14px 18px;background:var(--surface-hover);border:1px solid var(--line);border-radius:8px;color:var(--text);text-decoration:none;display:flex;justify-content:space-between;align-items:center;font-family:var(--font-mono);font-size:12px;"><span>Ticket #${id}</span><span style="color:var(--text-muted);">↗</span></a>`).join('')}
          </div>
        </div>
      `;
      md.addEventListener('click', e => { if (e.target === md) md.remove(); });
      document.body.appendChild(md);
      document.getElementById('closeTicketsModal').addEventListener('click', () => md.remove());
    }
  };

  // 09. AUDIO PLAYER
  const Player = {
    p: null, rdy: false, ply: false, idx: 0, vids: [], bar: null, tEl: null, pBtn: null, prBtn: null, nxBtn: null, prg: null, cEl: null, dEl: null, int: null,
    
    init(v) {
      this.vids = v; if (!v.length) return;
      this.bar = $('#audioPlayerBar'); this.tEl = $('#playerTrackTitle'); this.pBtn = $('#playPauseTrack');
      this.prBtn = $('#prevTrack'); this.nxBtn = $('#nextTrack'); this.prg = $('#playerProgress');
      this.cEl = $('#playerCurrentTime'); this.dEl = $('#playerDuration');
      
      if (!this.bar) return;

      if (window.YT && window.YT.Player) {
        this.mk();
      } else {
        window.onYouTubeIframeAPIReady = () => this.mk();
        const tag = document.createElement('script');
        tag.src = 'https://www.youtube.com/iframe_api';
        document.head.appendChild(tag);
      }
      this.bind();
    },

    mk() {
      this.p = new YT.Player('ytAudioHost', {
        height: '10', width: '10', videoId: this.vids[0]?.id || '',
        playerVars: { autoplay: 0, controls: 0, disablekb: 1, modestbranding: 1, rel: 0 },
        events: {
          onReady: e => { 
            this.rdy = true; 
            this.updTitle(this.vids[0]); 
            this.dEl.textContent = fmtTime(e.target.getDuration()); 
          },
          onStateChange: e => {
            if (e.data === YT.PlayerState.PLAYING) { 
              this.ply = true; 
              this.updBtn(); 
              this.start(); 
              this.bar.classList.remove('hidden'); 
            }
            else if (e.data === YT.PlayerState.PAUSED || e.data === YT.PlayerState.ENDED) { 
              this.ply = false; 
              this.updBtn(); 
              this.stop(); 
              if (e.data === YT.PlayerState.ENDED) this.nxt(); 
            }
          }
        }
      });
    },

    bind() {
      this.pBtn?.addEventListener('click', () => this.tog());
      this.prBtn?.addEventListener('click', () => this.prv());
      this.nxBtn?.addEventListener('click', () => this.nxt());
      this.prg?.addEventListener('input', e => { 
        if (this.p && this.rdy) this.p.seekTo((e.target.value / 100) * this.p.getDuration(), true); 
      });
      
      // إجبار المتصفح على التشغيل عند الضغط على زر الفينيل
      $$(SEL.play).forEach(b => b.addEventListener('click', e => {
        e.preventDefault(); 
        if (this.p && this.rdy) {
          this.p.unMute(); 
          this.p.setVolume(100);
          this.p.playVideo();
        }
        this.bar.classList.remove('hidden');
      }));
    },

    tog() { 
      if (!this.rdy) return; 
      this.ply ? this.p.pauseVideo() : this.p.playVideo(); 
    },
    
    prv() { if (!this.rdy) return; this.idx = (this.idx - 1 + this.vids.length) % this.vids.length; this.load(this.idx); },
    nxt() { if (!this.rdy) return; this.idx = (this.idx + 1) % this.vids.length; this.load(this.idx); },
    load(i) { const v = this.vids[i]; if (!v) return; this.p.loadVideoById(v.id); this.updTitle(v); },
    updTitle(v) { if (this.tEl && v) this.tEl.textContent = v.title || 'Track'; },
    
    updBtn() { 
      if (!this.pBtn) return; 
      const playIcon = $('#playIcon'), pauseIcon = $('#pauseIcon');
      if (playIcon && pauseIcon) {
        playIcon.style.display = this.ply ? 'none' : 'block';
        pauseIcon.style.display = this.ply ? 'block' : 'none';
      }
    },

    start() {
      this.stop(); this.int = setInterval(() => {
        if (this.p && this.rdy && this.ply) {
          const c = this.p.getCurrentTime(), d = this.p.getDuration();
          if (d > 0) { 
            this.prg.value = (c / d) * 100; 
            this.cEl.textContent = fmtTime(c); 
            this.dEl.textContent = fmtTime(d); 
          }
        }
      }, 500);
    },
    stop() { if (this.int) { clearInterval(this.int); this.int = null; } }
  };

  // 10. TICKET FORM
  const Form = {
    init() {
      if (!CONFIG.feat.tick) return;
      const f = $(SEL.form), s = $(SEL.stat), b = $(SEL.sub, f);
      if (!f || !s) return;
      $$('input, select, textarea', f).forEach(el => el.addEventListener('input', () => { if (s.classList.contains('error')) { s.textContent = ''; s.className = 'form-status'; } }));
      f.addEventListener('submit', async e => {
        e.preventDefault();
        if (b.disabled) return;
        s.textContent = ''; s.className = 'form-status';
        const l = document.documentElement.lang;
        const d = { name: $('#name', f)?.value.trim(), email: $('#email', f)?.value.trim(), subject: $('#subject', f)?.value, message: $('#message', f)?.value.trim() };
        if (!d.name || d.name.length < 2) return this.err(s, l === 'en' ? 'Enter full name.' : 'أدخل اسمك الكامل.');
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) return this.err(s, l === 'en' ? 'Invalid email.' : 'بريد إلكتروني غير صالح.');
        if (!d.subject) return this.err(s, l === 'en' ? 'Select subject.' : 'اختر الموضوع.');
        if (!d.message || d.message.length < 10) return this.err(s, l === 'en' ? 'Message too short (min 10).' : 'الرسالة قصيرة (10 أحرف على الأقل).');
        b.disabled = true; b.style.opacity = '0.6'; s.textContent = l === 'en' ? 'Creating...' : 'جاري الإنشاء...';
        try {
          const r = await fetchJ(CONFIG.api.tick, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) });
          const id = r.ticketId || r.id;
          if (id) {
            MyTickets.save(id);
            s.textContent = l === 'en' ? 'Created! Redirecting...' : 'تم الإنشاء! جاري التوجيه...';
            s.className = 'form-status success'; f.reset();
            setTimeout(() => location.href = `/ticket.html?id=${id}`, 1500);
          }
        } catch (x) {
          s.textContent = x.message || 'Error'; s.className = 'form-status error';
        } finally { b.disabled = false; b.style.opacity = '1'; }
      });
    },
    err(el, msg) { el.textContent = msg; el.className = 'form-status error'; }
  };

  // 11. YOUTUBE
  const YT = {
    init() {
      if (!CONFIG.feat.yt) return;
      const w = $(SEL.ytWrap), g = $(SEL.ytGrid);
      if (!w && !g) return;
      this.load();
    },
    async load() {
      const w = $(SEL.ytWrap);
      if (w) w.innerHTML = `<div style="display:flex;align-items:center;justify-content:center;height:100%;background:var(--surface);color:var(--text-muted);font-family:var(--font-mono);font-size:11px;">Loading...</div>`;
      try {
        const d = await fetchJ(CONFIG.api.yt);
        if (!d.enabled || (!d.latest?.length && !d.popular?.length)) {
          if (w) w.innerHTML = `<div style="display:flex;align-items:center;justify-content:center;height:100%;background:var(--surface);color:#f87171;font-size:11px;">${d.error || 'No videos'}</div>`;
          return;
        }
        const lt = d.latest || [], pp = d.popular || [];
        const fv = lt[0] || pp[0];
        const all = [...lt, ...pp].filter((v, i, a) => a.findIndex(x => x.id === v.id) === i);
        if (w && fv) {
          w.innerHTML = '';
          const ifr = document.createElement('iframe');
          ifr.src = `https://www.youtube-nocookie.com/embed/${fv.id}?rel=0&modestbranding=1`;
          ifr.allow = 'accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture';
          ifr.allowFullscreen = true; ifr.style.cssText = 'width:100%;height:100%;border:none;';
          w.appendChild(ifr);
          const tEl = $(SEL.vTitle); if (tEl) tEl.textContent = fv.title || 'Latest';
        }
        const g = $(SEL.ytGrid);
        if (g) {
          g.innerHTML = '';
          all.slice(0, 4).forEach(v => {
            const c = document.createElement('a'); c.className = 'yt-card'; c.href = v.url || '#'; c.target = '_blank';
            c.innerHTML = `<div class="yt-thumb" style="background-image:url(${safeURL(v.thumbnail)});position:relative;">${v.views ? `<span style="position:absolute;bottom:6px;right:6px;background:rgba(0,0,0,.85);color:#fff;font-size:9px;padding:2px 5px;border-radius:2px;">${fmtNum(v.views)}</span>` : ''}</div><div class="yt-thumb-title">${esc(v.title)}</div>`;
            g.appendChild(c);
          });
        }
        Player.init(all);
      } catch (e) { err('YT fail:', e); }
    }
  };

  // 12. PUBLIC DATA
  const Pub = {
    async load() {
      try {
        const d = await fetchJ(CONFIG.api.pub);
        if (d.settings?.artist_name) { const l = $('.logo'); if (l) l.textContent = d.settings.artist_name; }
      } catch (e) { err('Pub fail:', e); }
    }
  };

  // 13. SMOOTH SCROLL
  const Scroll = {
    init() {
      $$(SEL.anchors).forEach(a => a.addEventListener('click', e => {
        const h = a.getAttribute('href'); if (!h || h === '#') return;
        const t = document.getElementById(h.slice(1)); if (!t) return;
        e.preventDefault();
        const hd = $(SEL.head), off = hd ? hd.offsetHeight : 0;
        window.scrollTo({ top: t.getBoundingClientRect().top + window.scrollY - off - 20, behavior: pRed ? 'auto' : 'smooth' });
        history.pushState(null, '', h);
      }));
    }
  };

  // 14. INIT
  function init() {
    log('Init...');
    Prefs.init();
    Preloader.init();
    Cursor.init();
    Prog.init();
    Nav.init();
    Reveal.init();
    Mag.init();
    Form.init();
    Scroll.init();
    MyTickets.init();
    YT.init();
    Pub.load();
    log('Done.');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.addEventListener('error', e => err('Uncaught:', e.error || e.message));
  window.addEventListener('unhandledrejection', e => err('Unhandled:', e.reason));
})();
