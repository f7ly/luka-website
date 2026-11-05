(() => {
  const $ = (s, p=document) => p.querySelector(s);
  const $$ = (s, p=document) => [...p.querySelectorAll(s)];
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const progress = $('#progress');
  const cursor = $('#cursor');
  const menuToggle = $('#menuToggle');
  const mobileMenu = $('#mobileMenu');
  const adminMenuLabel = $('#adminMenuLabel');

  // The menu always offers sign-in to visitors; authenticated users see the control room.
  if (adminMenuLabel) {
    fetch('/api/session', { credentials: 'same-origin' })
      .then(response => response.ok ? response.json() : null)
      .then(session => {
        if (session?.authenticated) adminMenuLabel.textContent = 'لوحة التحكم';
      })
      .catch(() => {});
  }

  // Reading progress bar
  const updateProgress = () => {
    const max = document.documentElement.scrollHeight - innerHeight;
    progress.style.width = `${max > 0 ? (scrollY / max) * 100 : 0}%`;
  };
  addEventListener('scroll', updateProgress, { passive: true }); updateProgress();

  // Subtle pointer glow and title parallax on desktop only
  if (matchMedia('(pointer:fine)').matches && !reduced) {
    addEventListener('pointermove', e => {
      cursor.style.left = `${e.clientX}px`;
      cursor.style.top = `${e.clientY}px`;
      const title = $('[data-parallax]');
      if (title) {
        const x = (e.clientX / innerWidth - .5) * 7;
        const y = (e.clientY / innerHeight - .5) * 5;
        title.style.textShadow = `${x}px ${y}px 22px #000`;
      }
    }, { passive: true });
  }

  // Scroll reveal: each block animates once as it enters view
  if ('IntersectionObserver' in window && !reduced) {
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('visible');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: .12, rootMargin: '0px 0px -35px 0px' });
    $$('.reveal').forEach(el => observer.observe(el));
  } else $$('.reveal').forEach(el => el.classList.add('visible'));

  // Mobile navigation
  menuToggle.addEventListener('click', () => {
    const isOpen = mobileMenu.classList.toggle('open');
    menuToggle.setAttribute('aria-expanded', String(isOpen));
    menuToggle.setAttribute('aria-label', isOpen ? 'Close menu' : 'Open menu');
  });
  $$('.mobile-menu a').forEach(link => link.addEventListener('click', () => {
    mobileMenu.classList.remove('open');
    menuToggle.setAttribute('aria-expanded', 'false');
  }));

  // Gentle depth effect on the hero sphere based on scroll
  if (!reduced) {
    let ticking = false;
    addEventListener('scroll', () => {
      if (!ticking) {
        requestAnimationFrame(() => {
          const sphere = $('.hero-globe');
          if (sphere && scrollY < innerHeight) sphere.style.translate = `0 ${scrollY * .09}px`;
          ticking = false;
        });
        ticking = true;
      }
    }, { passive: true });
  }
})();

// Public content is managed from /admin.html. The site remains usable if the API is not configured yet.
(async () => {
  const safe = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  try {
    const response = await fetch('/api/public');
    if (response.ok) {
      const data = await response.json(); const settings = data.settings || {}; const content = data.content || [];
      const social = document.querySelectorAll('.social-list a');
      const keys = ['youtube','instagram','x','apple_music'];
      social.forEach((a,i) => { if (settings[keys[i]]) a.href = settings[keys[i]]; });
      const bio = document.querySelector('.about-copy .body-copy'); if (bio && settings.artist_bio) bio.textContent = settings.artist_bio;
      const name = document.querySelector('.hero-word'); if (name && settings.artist_name) name.textContent = settings.artist_name;
      const releases = content.filter(x => x.kind === 'release');
      if (releases.length) {
        const featured = releases[0];
        const title = document.querySelector('.track-info h3'); if (title) title.textContent = featured.title;
        const desc = document.querySelector('.track-info p'); if (desc) desc.textContent = featured.description || 'Official release by LuKa.';
        const arrow = document.querySelector('.track-info .circle-arrow'); if (arrow) { arrow.href = featured.external_url || featured.file_url || '#'; if (featured.file_url && /\.(mp3|wav|m4a|aac|ogg)(\?|$)/i.test(featured.file_url)) arrow.setAttribute('download',''); }
        const art = document.querySelector('.album-art'); if (art && featured.artwork_url) { art.style.backgroundImage = `linear-gradient(0deg,rgba(0,0,0,.45),rgba(0,0,0,.05)),url("${featured.artwork_url.replace(/"/g,'%22')}")`; art.style.backgroundSize='cover'; art.style.backgroundPosition='center'; }
        const disc = document.querySelector('.discography'); if (disc) { disc.innerHTML = '<span>THE DISCOGRAPHY</span><span>'+releases.length+' RELEASE'+(releases.length===1?'':'S')+'</span><span>↓</span>'; }
      }
      const visuals = content.filter(x => x.kind === 'visual');
      const gallery = document.querySelector('.visual-gallery');
      if (gallery && visuals.length) {
        visuals.slice(0,6).forEach((item,i) => {
          const media = item.artwork_url || (item.file_url && /\.(png|jpe?g|webp|gif)(\?|$)/i.test(item.file_url) ? item.file_url : '');
          const card = document.createElement('article'); card.className='visual-card reveal visible';
          const link = item.external_url || item.file_url || '#';
          card.innerHTML = `<a href="${safe(link)}" target="_blank" rel="noopener" class="visual-image" style="display:block;position:relative;aspect-ratio:4/5;background:#161616;overflow:hidden">${media?`<img src="${safe(media)}" alt="${safe(item.title)}" style="width:100%;height:100%;object-fit:cover">`:'<div class="liquid-metal"></div>'}<span class="image-number">${String(i+1).padStart(2,'0')}</span><span class="image-caption">${safe(item.title)}</span></a><p>${safe(item.description || 'LUКA — VISUAL')}</p>`;
          gallery.appendChild(card);
        });
      }
    }
  } catch (_) { /* Keep the designed static fallback visible. */ }
  try {
    const r = await fetch('/api/youtube'); if (!r.ok) return; const data = await r.json();
    const render = (list, target) => { const el=document.querySelector(target); if(!el)return; if(!list?.length){el.innerHTML='<p class="yt-loading">NO VIDEOS AVAILABLE YET.</p>';return;} el.innerHTML=list.map(v=>`<a class="yt-card" href="${safe(v.url)}" target="_blank" rel="noopener"><div class="yt-thumb"><img src="${safe(v.thumbnail)}" alt=""></div><div><strong>${safe(v.title)}</strong><small>${Number(v.views||0).toLocaleString()} VIEWS</small></div></a>`).join(''); };
    render(data.latest,'#ytLatest'); render(data.popular,'#ytPopular');
  } catch (_) { const a=document.querySelector('#ytLatest'); if(a)a.innerHTML='<p class="yt-loading">CHANNEL FEED WILL APPEAR AFTER API SETUP.</p>'; }
})();
