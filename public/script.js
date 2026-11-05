(() => {
  'use strict';

  document.addEventListener('DOMContentLoaded', () => {
    
    // ==========================================
    // 1. Preloader (شاشة التحميل)
    // ==========================================
    const preloader = document.getElementById('preloader');
    if (preloader) {
      window.addEventListener('load', () => {
        setTimeout(() => preloader.classList.add('hidden'), 800);
      });
    }

    // ==========================================
    // 2. Custom Cursor (مؤشر الماوس المخصص)
    // ==========================================
    const cursor = document.getElementById('cursor');
    const follower = document.getElementById('cursorFollower');
    
    if (cursor && follower && window.matchMedia('(pointer: fine)').matches) {
      let mouseX = 0, mouseY = 0;
      let cursorX = 0, cursorY = 0;
      let followerX = 0, followerY = 0;

      document.addEventListener('mousemove', (e) => {
        mouseX = e.clientX;
        mouseY = e.clientY;
      });

      // حركة سلسة للمؤشر
      const animateCursor = () => {
        // النقطة الأساسية (تتحرك فوراً)
        cursorX += (mouseX - cursorX) * 0.5;
        cursorY += (mouseY - cursorY) * 0.5;
        cursor.style.transform = `translate(${cursorX}px, ${cursorY}px)`;

        // الدائرة الخارجية (تتحرك ببطء)
        followerX += (mouseX - followerX) * 0.15;
        followerY += (mouseY - followerY) * 0.15;
        follower.style.transform = `translate(${followerX}px, ${followerY}px)`;

        requestAnimationFrame(animateCursor);
      };
      animateCursor();

      // تكبير المؤشر عند التمرير على الروابط
      const links = document.querySelectorAll('a, button, input, textarea, select');
      links.forEach(link => {
        link.addEventListener('mouseenter', () => document.body.classList.add('cursor-hover'));
        link.addEventListener('mouseleave', () => document.body.classList.remove('cursor-hover'));
      });
    }

    // ==========================================
    // 3. Scroll Progress (شريط التقدم أعلى الصفحة)
    // ==========================================
    const progressBar = document.createElement('div');
    progressBar.className = 'scroll-progress';
    document.body.appendChild(progressBar);

    window.addEventListener('scroll', () => {
      const scrollTop = window.scrollY;
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      const progress = (scrollTop / docHeight) * 100;
      progressBar.style.width = `${progress}%`;
    }, { passive: true });

    // ==========================================
    // 4. Mobile Menu (قائمة الجوال)
    // ==========================================
    const menuBtn = document.querySelector('.menu-btn');
    const nav = document.querySelector('.nav');
    
    if (menuBtn && nav) {
      menuBtn.addEventListener('click', () => {
        const isOpen = nav.classList.toggle('active');
        menuBtn.classList.toggle('active');
        document.body.style.overflow = isOpen ? 'hidden' : '';
      });

      // إغلاق القائمة عند النقر على رابط
      nav.querySelectorAll('a').forEach(link => {
        link.addEventListener('click', () => {
          nav.classList.remove('active');
          menuBtn.classList.remove('active');
          document.body.style.overflow = '';
        });
      });
    }

    // ==========================================
    // 5. Scroll Reveal (ظهور العناصر عند التمرير)
    // ==========================================
    const reveals = document.querySelectorAll('.reveal');
    const revealObserver = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('visible');
          revealObserver.unobserve(entry.target);
        }
      });
    }, { threshold: 0.1, rootMargin: '0px 0px -50px 0px' });

    reveals.forEach(el => revealObserver.observe(el));

    // ==========================================
    // 6. Magnetic Button (تأثير المغناطيس للزر الدائري)
    // ==========================================
    const magneticBtns = document.querySelectorAll('.magnetic, .btn-circle');
    if (window.matchMedia('(pointer: fine)').matches) {
      magneticBtns.forEach(btn => {
        btn.addEventListener('mousemove', (e) => {
          const rect = btn.getBoundingClientRect();
          const x = e.clientX - rect.left - rect.width / 2;
          const y = e.clientY - rect.top - rect.height / 2;
          btn.style.transform = `translate(${x * 0.3}px, ${y * 0.3}px)`;
        });
        btn.addEventListener('mouseleave', () => {
          btn.style.transform = 'translate(0, 0)';
        });
      });
    }

    // ==========================================
    // 7. Support Ticket Form (نموذج الدعم الفني)
    // ==========================================
    const form = document.getElementById('ticketForm');
    const status = document.getElementById('formStatus');

    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        
        status.textContent = 'Sending ticket...';
        status.className = 'form-status';
        
        // محاكاة إرسال البيانات للـ API (يتم استبدالها لاحقاً)
        setTimeout(() => {
          status.textContent = 'Ticket created successfully. We will contact you soon.';
          status.className = 'form-status success';
          form.reset();
          
          setTimeout(() => {
            status.textContent = '';
          }, 6000);
        }, 1500);
      });
    }

    // ==========================================
    // 8. Play Button (زر تشغيل الأغنية)
    // ==========================================
    const playBtn = document.querySelector('.play-btn');
    if (playBtn) {
      let isPlaying = false;
      playBtn.addEventListener('click', () => {
        isPlaying = !isPlaying;
        if (isPlaying) {
          playBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/></svg>';
          // هنا يتم ربط مشغل الأغاني لاحقاً
        } else {
          playBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>';
        }
      });
    }

    // ==========================================
    // 9. Smooth Scroll for Anchor Links (تمرير سلس)
    // ==========================================
    document.querySelectorAll('a[href^="#"]').forEach(anchor => {
      anchor.addEventListener('click', function (e) {
        const targetId = this.getAttribute('href');
        if (targetId === '#') return;
        
        const target = document.querySelector(targetId);
        if (target) {
          e.preventDefault();
          target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    });

  });
})();
