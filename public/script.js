"use strict";

/* =========================================
   LuKa — Main Website Script
   ========================================= */

const LUKA_CONFIG = {
  youtubeEndpoint: "/api/youtube",
  channelUrl: "https://youtube.com/@notlwka",
  loginUrl: "/login",
  adminUrl: "/admin",
  animationThreshold: 0.12,
  cursorEnabled: true
};

/* =========================================
   DOM HELPERS
   ========================================= */

const $ = (selector, parent = document) =>
  parent.querySelector(selector);

const $$ = (selector, parent = document) =>
  [...parent.querySelectorAll(selector)];

const on = (element, event, callback, options) => {
  if (!element) return;
  element.addEventListener(event, callback, options);
};

const safeText = (value) =>
  String(value ?? "").replace(/[<>]/g, "");

const formatDate = (value) => {
  if (!value) return "";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  return new Intl.DateTimeFormat("en", {
    year: "numeric",
    month: "short",
    day: "numeric"
  }).format(date);
};

/* =========================================
   YEAR
   ========================================= */

function initializeYear() {
  const year = new Date().getFullYear();

  const heroYear = $("#year");
  const footerYear = $("#footerYear");

  if (heroYear) heroYear.textContent = year;
  if (footerYear) footerYear.textContent = year;
}

/* =========================================
   MOBILE NAVIGATION
   ========================================= */

function initializeNavigation() {
  const toggle = $("#menuToggle");
  const menu = $("#mobileMenu");

  if (!toggle || !menu) return;

  const closeMenu = () => {
    menu.classList.remove("open");
    toggle.classList.remove("active");
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-label", "Open navigation");
    document.body.classList.remove("menu-open");
  };

  const openMenu = () => {
    menu.classList.add("open");
    toggle.classList.add("active");
    toggle.setAttribute("aria-expanded", "true");
    toggle.setAttribute("aria-label", "Close navigation");
    document.body.classList.add("menu-open");
  };

  on(toggle, "click", () => {
    const isOpen = menu.classList.contains("open");

    if (isOpen) {
      closeMenu();
    } else {
      openMenu();
    }
  });

  $$("#mobileMenu a").forEach((link) => {
    on(link, "click", closeMenu);
  });

  on(document, "keydown", (event) => {
    if (event.key === "Escape") {
      closeMenu();
    }
  });

  on(document, "click", (event) => {
    if (
      menu.classList.contains("open") &&
      !menu.contains(event.target) &&
      !toggle.contains(event.target)
    ) {
      closeMenu();
    }
  });

  on(window, "resize", () => {
    if (window.innerWidth > 760) {
      closeMenu();
    }
  });
}

/* =========================================
   SCROLL PROGRESS
   ========================================= */

function initializeProgress() {
  const progress = $("#progress");

  if (!progress) return;

  let ticking = false;

  const update = () => {
    const scrollTop =
      window.scrollY ||
      document.documentElement.scrollTop;

    const scrollHeight =
      document.documentElement.scrollHeight -
      window.innerHeight;

    const percentage =
      scrollHeight > 0
        ? (scrollTop / scrollHeight) * 100
        : 0;

    progress.style.width = `${Math.min(100, percentage)}%`;

    ticking = false;
  };

  on(window, "scroll", () => {
    if (ticking) return;

    ticking = true;
    window.requestAnimationFrame(update);
  }, { passive: true });

  update();
}

/* =========================================
   CUSTOM CURSOR
   ========================================= */

function initializeCursor() {
  if (!LUKA_CONFIG.cursorEnabled) return;

  const cursor = $("#cursor");

  if (!cursor) return;

  if (
    window.matchMedia("(pointer: coarse)").matches ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    cursor.style.display = "none";
    return;
  }

  let x = window.innerWidth / 2;
  let y = window.innerHeight / 2;
  let currentX = x;
  let currentY = y;

  on(document, "mousemove", (event) => {
    x = event.clientX;
    y = event.clientY;
  }, { passive: true });

  const animate = () => {
    currentX += (x - currentX) * 0.12;
    currentY += (y - currentY) * 0.12;

    cursor.style.left = `${currentX}px`;
    cursor.style.top = `${currentY}px`;

    window.requestAnimationFrame(animate);
  };

  animate();
}

/* =========================================
   REVEAL ANIMATIONS
   ========================================= */

function initializeReveal() {
  const elements = $$(".reveal");

  if (!elements.length) return;

  if (
    !("IntersectionObserver" in window) ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    elements.forEach((element) => {
      element.classList.add("visible");
    });

    return;
  }

  const observer = new IntersectionObserver(
    (entries, currentObserver) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;

        entry.target.classList.add("visible");
        currentObserver.unobserve(entry.target);
      });
    },
    {
      threshold: LUKA_CONFIG.animationThreshold,
      rootMargin: "0px 0px -35px 0px"
    }
  );

  elements.forEach((element) => {
    observer.observe(element);
  });
}

/* =========================================
   SMOOTH ANCHOR NAVIGATION
   ========================================= */

function initializeAnchorLinks() {
  $$('a[href^="#"]').forEach((link) => {
    on(link, "click", (event) => {
      const targetId = link.getAttribute("href");

      if (!targetId || targetId === "#") return;

      const target = $(targetId);

      if (!target) return;

      event.preventDefault();

      target.scrollIntoView({
        behavior: window.matchMedia(
          "(prefers-reduced-motion: reduce)"
        ).matches ? "auto" : "smooth",
        block: "start"
      });

      history.replaceState(null, "", targetId);
    });
  });
}

/* =========================================
   YOUTUBE HELPERS
   ========================================= */

function createVideoCard(video, index, category) {
  const videoId = safeText(video.videoId || video.id);
  const title = safeText(video.title || "Untitled video");
  const published = safeText(
    video.publishedAt ? formatDate(video.publishedAt) : ""
  );

  if (!videoId) return null;

  const card = document.createElement("a");

  card.className = "yt-card";
  card.href = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
  card.target = "_blank";
  card.rel = "noopener noreferrer";

  const thumb = document.createElement("div");
  thumb.className = "yt-thumb";

  const image = document.createElement("img");
  image.src =
    video.thumbnail ||
    `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`;

  image.alt = title;
  image.loading = "lazy";
  image.decoding = "async";

  image.onerror = () => {
    image.src =
      `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/mqdefault.jpg`;
  };

  thumb.appendChild(image);

  const details = document.createElement("div");

  const heading = document.createElement("strong");
  heading.textContent = title;

  const meta = document.createElement("small");
  meta.textContent = published || `${category} / ${index + 1}`;

  details.appendChild(heading);
  details.appendChild(meta);

  card.appendChild(thumb);
  card.appendChild(details);

  return card;
}

/* =========================================
   YOUTUBE EMPTY STATE
   ========================================= */

function showYoutubeMessage(container, message) {
  if (!container) return;

  container.replaceChildren();

  const element = document.createElement("div");
  element.className = "yt-loading";
  element.textContent = message;

  container.appendChild(element);
}

/* =========================================
   YOUTUBE RENDER
   ========================================= */

function renderYoutubeVideos(container, videos, category) {
  if (!container) return;

  container.replaceChildren();

  if (!Array.isArray(videos) || videos.length === 0) {
    showYoutubeMessage(
      container,
      "NO VIDEOS AVAILABLE RIGHT NOW."
    );

    return;
  }

  videos.slice(0, 5).forEach((video, index) => {
    const card = createVideoCard(video, index, category);

    if (card) {
      container.appendChild(card);
    }
  });

  if (!container.children.length) {
    showYoutubeMessage(
      container,
      "NO VIDEOS AVAILABLE RIGHT NOW."
    );
  }
}

/* =========================================
   YOUTUBE FETCH
   ========================================= */

async function fetchYoutubeData() {
  const response = await fetch(
    LUKA_CONFIG.youtubeEndpoint,
    {
      method: "GET",
      headers: {
        Accept: "application/json"
      },
      credentials: "same-origin",
      cache: "no-store"
    }
  );

  if (!response.ok) {
    throw new Error(`YouTube API error: ${response.status}`);
  }

  return response.json();
}

/* =========================================
   YOUTUBE INITIALIZATION
   ========================================= */

async function initializeYoutube() {
  const latestContainer = $("#youtubeLatest");
  const popularContainer = $("#youtubePopular");

  if (!latestContainer || !popularContainer) return;

  try {
    const data = await fetchYoutubeData();

    const latest =
      Array.isArray(data.latest)
        ? data.latest
        : [];

    const popular =
      Array.isArray(data.popular)
        ? data.popular
        : [];

    renderYoutubeVideos(
      latestContainer,
      latest,
      "LATEST"
    );

    renderYoutubeVideos(
      popularContainer,
      popular,
      "POPULAR"
    );
  } catch (error) {
    console.error("[LuKa] YouTube loading failed:", error);

    showYoutubeMessage(
      latestContainer,
      "VIDEOS COULD NOT BE LOADED."
    );

    showYoutubeMessage(
      popularContainer,
      "VIDEOS COULD NOT BE LOADED."
    );
  }
}

/* =========================================
   EXTERNAL LINKS
   ========================================= */

function initializeExternalLinks() {
  $$('a[target="_blank"]').forEach((link) => {
    link.setAttribute("rel", "noopener noreferrer");
  });
}

/* =========================================
   PLATFORM EMBEDS
   ========================================= */

function initializeEmbeds() {
  const embeds = $$("iframe");

  embeds.forEach((iframe) => {
    iframe.loading = "lazy";
    iframe.setAttribute("allowfullscreen", "");
  });
}

/* =========================================
   IMAGE LOADING
   ========================================= */

function initializeImages() {
  $$("img").forEach((image) => {
    if (!image.hasAttribute("loading")) {
      image.loading = "lazy";
    }

    image.decoding = "async";
  });
}

/* =========================================
   PAGE VISIBILITY
   ========================================= */

function initializeVisibility() {
  let wasHidden = false;

  on(document, "visibilitychange", () => {
    if (document.hidden) {
      wasHidden = true;
      return;
    }

    if (wasHidden) {
      wasHidden = false;
    }
  });
}

/* =========================================
   KEYBOARD ACCESSIBILITY
   ========================================= */

function initializeAccessibility() {
  const toggle = $("#menuToggle");

  if (!toggle) return;

  toggle.setAttribute("aria-label", "Open navigation");
  toggle.setAttribute("type", "button");
}

/* =========================================
   ERROR HANDLING
   ========================================= */

window.addEventListener("error", (event) => {
  console.error(
    "[LuKa] Website error:",
    event.message
  );
});

window.addEventListener("unhandledrejection", (event) => {
  console.error(
    "[LuKa] Unhandled promise:",
    event.reason
  );
});

/* =========================================
   INITIALIZE WEBSITE
   ========================================= */

function initializeWebsite() {
  initializeYear();
  initializeNavigation();
  initializeProgress();
  initializeCursor();
  initializeReveal();
  initializeAnchorLinks();
  initializeExternalLinks();
  initializeEmbeds();
  initializeImages();
  initializeVisibility();
  initializeAccessibility();

  initializeYoutube();
}

if (document.readyState === "loading") {
  document.addEventListener(
    "DOMContentLoaded",
    initializeWebsite,
    { once: true }
  );
} else {
  initializeWebsite();
}
