const CONFIG = {
  youtubeChannel: "notlwka",
  youtubeApiKey: "", // ضع مفتاح YouTube API هنا
  workerApi: "/api"
};

const $ = selector => document.querySelector(selector);

document.addEventListener("DOMContentLoaded", () => {
  initializeSite();
});

function initializeSite() {
  initializeYear();
  initializeMenu();
  initializeScrollProgress();
  initializeRevealAnimations();
  initializeAdmin();
  loadYouTubeVideos();
}

/* Year */
function initializeYear() {
  const year = $("#year");
  if (year) year.textContent = new Date().getFullYear();
}

/* Mobile menu */
function initializeMenu() {
  const menu = $("#menu");
  const menuButton = $("#menuButton");

  if (!menu || !menuButton) return;

  menuButton.addEventListener("click", () => {
    const isOpen = menu.classList.toggle("open");
    menuButton.classList.toggle("active", isOpen);
    menuButton.setAttribute("aria-expanded", String(isOpen));
  });

  menu.querySelectorAll("a").forEach(link => {
    link.addEventListener("click", () => {
      menu.classList.remove("open");
      menuButton.classList.remove("active");
      menuButton.setAttribute("aria-expanded", "false");
    });
  });

  document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      menu.classList.remove("open");
      menuButton.classList.remove("active");
      menuButton.setAttribute("aria-expanded", "false");
    }
  });
}

/* Scroll progress */
function initializeScrollProgress() {
  const progress = $("#progress");
  if (!progress) return;

  const updateProgress = () => {
    const total = document.documentElement.scrollHeight - window.innerHeight;
    const percentage = total > 0
      ? (window.scrollY / total) * 100
      : 0;

    progress.style.width = `${percentage}%`;
  };

  window.addEventListener("scroll", updateProgress, { passive: true });
  updateProgress();
}

/* Reveal animations */
function initializeRevealAnimations() {
  const elements = document.querySelectorAll(".reveal");

  if (!("IntersectionObserver" in window)) {
    elements.forEach(element => element.classList.add("visible"));
    return;
  }

  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add("visible");
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12 });

  elements.forEach(element => observer.observe(element));
}

/* YouTube API */
async function loadYouTubeVideos() {
  const latest = $("#latestVideos");
  const popular = $("#popularVideos");

  if (!latest || !popular) return;

  if (!CONFIG.youtubeApiKey) {
    latest.innerHTML = '<div class="yt-loading">ADD YOUR YOUTUBE API KEY TO ENABLE VIDEOS.</div>';
    popular.innerHTML = '<div class="yt-loading">YOUTUBE API KEY REQUIRED.</div>';
    return;
  }

  try {
    const channelUrl = new URL(
      "https://www.googleapis.com/youtube/v3/channels"
    );

    channelUrl.search = new URLSearchParams({
      part: "contentDetails,snippet",
      forHandle: CONFIG.youtubeChannel,
      key: CONFIG.youtubeApiKey
    });

    const channelResponse = await fetch(channelUrl);

    if (!channelResponse.ok) {
      throw new Error("YouTube channel request failed");
    }

    const channelData = await channelResponse.json();
    const channel = channelData.items?.[0];

    if (!channel) {
      throw new Error("YouTube channel not found");
    }

    const uploadsId = channel.contentDetails.relatedPlaylists.uploads;

    const playlistUrl = new URL(
      "https://www.googleapis.com/youtube/v3/playlistItems"
    );

    playlistUrl.search = new URLSearchParams({
      part: "snippet",
      playlistId: uploadsId,
      maxResults: "20",
      key: CONFIG.youtubeApiKey
    });

    const videosResponse = await fetch(playlistUrl);

    if (!videosResponse.ok) {
      throw new Error("YouTube videos request failed");
    }

    const videosData = await videosResponse.json();

    const videos = (videosData.items || [])
      .filter(item => item.snippet?.resourceId?.videoId)
      .map(item => ({
        id: item.snippet.resourceId.videoId,
        title: item.snippet.title,
        thumbnail:
          item.snippet.thumbnails?.high?.url ||
          item.snippet.thumbnails?.medium?.url ||
          item.snippet.thumbnails?.default?.url ||
          "",
        date: item.snippet.publishedAt
      }));

    renderVideos(latest, videos.slice(0, 5));

    if (!videos.length) {
      popular.innerHTML = '<div class="yt-loading">NO VIDEOS FOUND.</div>';
      return;
    }

    const statsUrl = new URL(
      "https://www.googleapis.com/youtube/v3/videos"
    );

    statsUrl.search = new URLSearchParams({
      part: "statistics",
      id: videos.map(video => video.id).join(","),
      key: CONFIG.youtubeApiKey
    });

    const statsResponse = await fetch(statsUrl);

    if (!statsResponse.ok) {
      throw new Error("YouTube statistics request failed");
    }

    const statsData = await statsResponse.json();

    const stats = new Map(
      (statsData.items || []).map(item => [
        item.id,
        Number(item.statistics?.viewCount || 0)
      ])
    );

    const popularVideos = [...videos]
      .sort((a, b) =>
        (stats.get(b.id) || 0) - (stats.get(a.id) || 0)
      )
      .slice(0, 5);

    renderVideos(popular, popularVideos, stats);

  } catch (error) {
    console.error("YouTube error:", error);

    latest.innerHTML =
      '<div class="yt-loading">UNABLE TO LOAD VIDEOS.</div>';

    popular.innerHTML =
      '<div class="yt-loading">UNABLE TO LOAD POPULAR VIDEOS.</div>';
  }
}

/* Render YouTube cards safely */
function renderVideos(container, videos, stats = new Map()) {
  if (!videos.length) {
    container.innerHTML =
      '<div class="yt-loading">NO VIDEOS FOUND.</div>';
    return;
  }

  container.replaceChildren();

  videos.forEach(video => {
    const card = document.createElement("a");
    card.className = "yt-card";
    card.href = `https://www.youtube.com/watch?v=${encodeURIComponent(video.id)}`;
    card.target = "_blank";
    card.rel = "noopener noreferrer";

    const thumb = document.createElement("div");
    thumb.className = "yt-thumb";

    const image = document.createElement("img");
    image.src = video.thumbnail;
    image.alt = "";
    image.loading = "lazy";
    thumb.appendChild(image);

    const details = document.createElement("div");

    const title = document.createElement("strong");
    title.textContent = video.title;

    const meta = document.createElement("small");
    const views = stats.get(video.id);

    meta.textContent = views !== undefined
      ? `${views.toLocaleString()} VIEWS`
      : new Date(video.date).toLocaleDateString("en-US");

    details.append(title, meta);
    card.append(thumb, details);
    container.appendChild(card);
  });
}

/* Admin login */
function initializeAdmin() {
  const form = $("#adminForm");
  const panel = $("#adminPanel");
  const openButton = $("#adminOpen");
  const closeButton = $("#adminClose");

  if (openButton && panel) {
    openButton.addEventListener("click", event => {
      event.preventDefault();
      panel.classList.add("open");
    });
  }

  if (closeButton && panel) {
    closeButton.addEventListener("click", () => {
      panel.classList.remove("open");
    });
  }

  if (panel) {
    panel.addEventListener("click", event => {
      if (event.target === panel) {
        panel.classList.remove("open");
      }
    });
  }

  if (!form) return;

  form.addEventListener("submit", async event => {
    event.preventDefault();

    const message = $("#adminMessage");
    const username = $("#adminUsername")?.value.trim();
    const password = $("#adminPassword")?.value;
    const submitButton = form.querySelector('button[type="submit"]');

    if (!username || !password || !message) return;

    message.textContent = "SIGNING IN...";

    if (submitButton) submitButton.disabled = true;

    try {
      const response = await fetch(
        `${CONFIG.workerApi}/admin/login`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          credentials: "same-origin",
          body: JSON.stringify({ username, password })
        }
      );

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.error || "Login failed");
      }

      message.textContent = "LOGIN SUCCESSFUL.";
      window.location.href = "/admin";

    } catch (error) {
      message.textContent = error.message || "UNABLE TO SIGN IN.";

    } finally {
      if (submitButton) submitButton.disabled = false;
    }
  });
}
