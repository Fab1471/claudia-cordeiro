"use strict";

const CHANNEL_URL = "https://www.youtube.com/@claudiacordeirooficial3172";
// The page reads only this file from its own site; a GitHub Action refreshes it from the YouTube feed.
const DATA_URL = "./data/channel-data.json";
const VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;

const state = {
  items: [],
  videoFilter: "all",
  highlightFilter: "all",
  lastUpdated: null
};

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatViews(count) {
  const num = Number(count) || 0;
  if (num >= 1000000) {
    return `${(num / 1000000).toFixed(1).replace(".", ",")} mi visualizações`;
  }
  if (num >= 1000) {
    const k = num / 1000;
    const formatted = k >= 10 ? Math.round(k).toString() : k.toFixed(1).replace(".", ",").replace(",0", "");
    return `${formatted} mil visualizações`;
  }
  return `${num} ${num === 1 ? "visualização" : "visualizações"}`;
}

function formatShortViews(count) {
  const num = Number(count) || 0;
  if (num >= 1000) {
    const k = num / 1000;
    const formatted = k >= 10 ? Math.round(k).toString() : k.toFixed(1).replace(".", ",").replace(",0", "");
    return `${formatted} mil views`;
  }
  return `${num} views`;
}

function formatRelativeDate(iso) {
  if (!iso) return "Recente";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Recente";
  const diffDays = Math.floor((Date.now() - date.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays <= 0) return "Hoje";
  if (diffDays === 1) return "Ontem";
  if (diffDays < 7) return `há ${diffDays} dias`;
  if (diffDays < 30) {
    const weeks = Math.floor(diffDays / 7);
    return `há ${weeks} sem.`;
  }
  const months = Math.floor(diffDays / 30);
  return `há ${months} ${months === 1 ? "mês" : "meses"}`;
}

function setCatalog(rawItems) {
  // Drop anything without a valid YouTube id: ids end up inside HTML attributes and URLs
  state.items = rawItems
    .filter((item) => item && typeof item.id === "string" && VIDEO_ID_PATTERN.test(item.id))
    .sort((a, b) => (b.publishedAt || "").localeCompare(a.publishedAt || ""));
}

function renderHeroLatest() {
  const latestLong = state.items.find((item) => !item.isShort) || state.items[0];
  if (!latestLong) return;

  const btn = document.getElementById("heroLatestBtn");
  const img = document.getElementById("heroLatestImg");
  const titleEl = document.getElementById("heroLatestTitle");

  if (btn) {
    btn.dataset.videoId = latestLong.id;
    btn.dataset.videoTitle = latestLong.title;
    btn.dataset.isShort = latestLong.isShort ? "true" : "false";
    btn.setAttribute("aria-label", `Assistir: ${latestLong.title}`);
  }
  if (img) {
    img.src = `https://i.ytimg.com/vi/${latestLong.id}/hq720.jpg`;
    img.onerror = function () {
      this.onerror = null;
      this.src = `https://i.ytimg.com/vi/${latestLong.id}/mqdefault.jpg`;
    };
    img.alt = latestLong.title;
  }
  if (titleEl) {
    titleEl.textContent = latestLong.title;
  }
}

function renderHighlights() {
  const grid = document.getElementById("highlightsGrid");
  if (!grid) return;

  // Only rank videos whose view counts came from the latest feed read.
  // Older items keep frozen counts once they leave the feed, so comparing them would be misleading.
  let pool = state.items.filter((item) => item.inLatestFeed === true);
  if (state.highlightFilter === "videos") {
    pool = pool.filter((item) => !item.isShort);
  } else if (state.highlightFilter === "shorts") {
    pool = pool.filter((item) => item.isShort);
  }

  const topItems = [...pool]
    .sort((a, b) => (Number(b.viewsCount) || 0) - (Number(a.viewsCount) || 0))
    .slice(0, 4);

  grid.innerHTML = topItems
    .map((item, idx) => {
      const rank = idx + 1;
      const thumbUrl = item.isShort
        ? `https://i.ytimg.com/vi/${escapeHtml(item.id)}/hqdefault.jpg`
        : `https://i.ytimg.com/vi/${escapeHtml(item.id)}/hq720.jpg`;

      return `
        <article class="highlight-card ${rank === 1 ? "is-top-1" : ""}">
          <button
            type="button"
            class="video-thumb-trigger js-open-video"
            data-video-id="${escapeHtml(item.id)}"
            data-video-title="${escapeHtml(item.title)}"
            data-is-short="${item.isShort ? "true" : "false"}"
            aria-label="Assistir #${rank} mais visto: ${escapeHtml(item.title)}"
          >
            <span class="highlight-rank-badge">#${rank} ${rank === 1 ? "Mais visto" : "Destaque"}</span>
            <span class="highlight-views-pill">${escapeHtml(formatViews(item.viewsCount))}</span>
            <img
              src="${thumbUrl}"
              onerror="this.onerror=null;this.src='https://i.ytimg.com/vi/${escapeHtml(item.id)}/mqdefault.jpg';"
              alt="${escapeHtml(item.title)}"
              loading="lazy"
            />
            <span class="video-play-badge" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path fill="currentColor" d="M8 5.14v14l11-7-11-7Z" />
              </svg>
            </span>
          </button>
          <div class="video-body">
            <span class="video-tag">${escapeHtml(item.categoryLabel)}</span>
            <h3 class="video-title">${escapeHtml(item.title)}</h3>
            <div class="video-meta">
              <span>${escapeHtml(formatRelativeDate(item.publishedAt))}</span>
              <button
                type="button"
                class="video-watch-link js-open-video"
                data-video-id="${escapeHtml(item.id)}"
                data-video-title="${escapeHtml(item.title)}"
                data-is-short="${item.isShort ? "true" : "false"}"
              >
                Assistir
              </button>
            </div>
          </div>
        </article>
      `;
    })
    .join("");
}

function renderVideos() {
  const grid = document.getElementById("videosGrid");
  if (!grid) return;

  const longVideos = state.items.filter((item) => !item.isShort);
  const filtered =
    state.videoFilter === "all"
      ? longVideos
      : longVideos.filter((video) => video.category === state.videoFilter);

  grid.innerHTML = filtered
    .slice(0, 9)
    .map(
      (video) => `
      <article class="video-card">
        <button
          type="button"
          class="video-thumb-trigger js-open-video"
          data-video-id="${escapeHtml(video.id)}"
          data-video-title="${escapeHtml(video.title)}"
          aria-label="Assistir: ${escapeHtml(video.title)}"
        >
          <img
            src="https://i.ytimg.com/vi/${escapeHtml(video.id)}/hq720.jpg"
            onerror="this.onerror=null;this.src='https://i.ytimg.com/vi/${escapeHtml(video.id)}/mqdefault.jpg';"
            alt="${escapeHtml(video.title)}"
            loading="lazy"
          />
          <span class="video-play-badge" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path fill="currentColor" d="M8 5.14v14l11-7-11-7Z" />
            </svg>
          </span>
        </button>
        <div class="video-body">
          <span class="video-tag">${escapeHtml(video.categoryLabel)}</span>
          <h3 class="video-title">${escapeHtml(video.title)}</h3>
          <div class="video-meta">
            <span>${escapeHtml(formatViews(video.viewsCount))} • ${escapeHtml(
        formatRelativeDate(video.publishedAt)
      )}</span>
            <button
              type="button"
              class="video-watch-link js-open-video"
              data-video-id="${escapeHtml(video.id)}"
              data-video-title="${escapeHtml(video.title)}"
            >
              Assistir
            </button>
          </div>
        </div>
      </article>
    `
    )
    .join("");
}

function renderShorts() {
  const grid = document.getElementById("shortsGrid");
  if (!grid) return;

  const shorts = state.items.filter((item) => item.isShort).slice(0, 6);
  grid.innerHTML = shorts
    .map(
      (short) => `
      <button
        type="button"
        class="short-card js-open-video"
        data-video-id="${escapeHtml(short.id)}"
        data-video-title="${escapeHtml(short.title)}"
        data-is-short="true"
        aria-label="Assistir Short: ${escapeHtml(short.title)}"
      >
        <img
          src="https://i.ytimg.com/vi/${escapeHtml(short.id)}/hqdefault.jpg"
          alt="${escapeHtml(short.title)}"
          loading="lazy"
        />
        <div class="short-overlay">
          <span class="short-pill">Shorts</span>
          <div class="short-info">
            <span class="short-title">${escapeHtml(short.title)}</span>
            <span>${escapeHtml(formatShortViews(short.viewsCount))}</span>
          </div>
        </div>
      </button>
    `
    )
    .join("");
}

function renderAll() {
  renderHeroLatest();
  renderHighlights();
  renderVideos();
  renderShorts();
}

function setSyncStatus(text) {
  const el = document.getElementById("syncStatus");
  if (el) el.textContent = text;
}

async function loadCatalog() {
  try {
    const resp = await fetch(DATA_URL, { cache: "no-cache" });
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status} for ${DATA_URL}`);
    }
    const data = await resp.json();
    if (!Array.isArray(data.items)) {
      throw new Error("channel-data.json has no items array");
    }
    setCatalog(data.items);
    state.lastUpdated = data.lastUpdated || null;
    renderAll();

    const updated = state.lastUpdated ? new Date(state.lastUpdated) : null;
    if (updated && !Number.isNaN(updated.getTime())) {
      const when = updated.toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit"
      });
      setSyncStatus(`Dados do YouTube atualizados em ${when}`);
    } else {
      setSyncStatus("Dados do YouTube carregados");
    }
  } catch (err) {
    console.warn("[videos] Could not load the video list:", err);
    setSyncStatus("Não foi possível carregar a lista de vídeos agora. Veja todos no YouTube.");
  }
}

function setupFilters() {
  const videoBtns = document.querySelectorAll(".video-filter-btn");
  videoBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      videoBtns.forEach((item) => {
        item.classList.remove("active");
        item.setAttribute("aria-selected", "false");
      });
      btn.classList.add("active");
      btn.setAttribute("aria-selected", "true");
      state.videoFilter = btn.dataset.filter || "all";
      renderVideos();
    });
  });

  const highlightBtns = document.querySelectorAll(".highlight-filter-btn");
  highlightBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      highlightBtns.forEach((item) => {
        item.classList.remove("active");
        item.setAttribute("aria-selected", "false");
      });
      btn.classList.add("active");
      btn.setAttribute("aria-selected", "true");
      state.highlightFilter = btn.dataset.highlightFilter || "all";
      renderHighlights();
    });
  });
}

function setupVideoModal() {
  const modal = document.getElementById("videoModal");
  const dialog = modal?.querySelector(".video-modal-dialog");
  const iframe = document.getElementById("modalIframe");
  const titleEl = document.getElementById("modalTitle");
  const externalLink = document.getElementById("modalExternalLink");
  const closeBtn = document.getElementById("modalClose");
  const backdrop = document.getElementById("modalBackdrop");

  if (!modal || !dialog || !iframe || !titleEl || !externalLink) return;

  let lastTrigger = null;
  // Page regions made inert while the modal is open, so Tab and screen readers stay inside it
  const backgroundRegions = Array.from(document.body.children).filter(
    (el) => el !== modal && el.tagName !== "SCRIPT"
  );

  function getFocusable() {
    return Array.from(
      dialog.querySelectorAll('a[href], button:not([disabled]), iframe, [tabindex]:not([tabindex="-1"])')
    );
  }

  function setBackgroundInert(inert) {
    backgroundRegions.forEach((el) => {
      if (inert) {
        el.setAttribute("inert", "");
      } else {
        el.removeAttribute("inert");
      }
    });
  }

  function openModal(videoId, title, isShort, triggerEl) {
    lastTrigger = triggerEl || document.activeElement;
    titleEl.textContent = title || "Assistir vídeo";
    dialog.classList.toggle("is-short", Boolean(isShort));

    const watchUrl = isShort
      ? `https://www.youtube.com/shorts/${videoId}`
      : `https://www.youtube.com/watch?v=${videoId}`;

    externalLink.href = watchUrl;
    iframe.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(
      videoId
    )}?autoplay=1&rel=0`;

    modal.hidden = false;
    setBackgroundInert(true);
    document.body.style.overflow = "hidden";
    closeBtn?.focus();
  }

  function closeModal() {
    modal.hidden = true;
    iframe.src = "";
    setBackgroundInert(false);
    document.body.style.overflow = "";
    if (lastTrigger && typeof lastTrigger.focus === "function") {
      lastTrigger.focus();
    }
  }

  document.addEventListener("click", (event) => {
    const trigger = event.target.closest(".js-open-video");
    if (!trigger) return;
    const videoId = trigger.dataset.videoId;
    if (!videoId) return;
    openModal(
      videoId,
      trigger.dataset.videoTitle,
      trigger.dataset.isShort === "true",
      trigger
    );
  });

  closeBtn?.addEventListener("click", closeModal);
  backdrop?.addEventListener("click", closeModal);
  document.addEventListener("keydown", (event) => {
    if (modal.hidden) return;
    if (event.key === "Escape") {
      closeModal();
      return;
    }
    if (event.key !== "Tab") return;

    // Focus trap: wrap from last to first element (and back with Shift+Tab)
    const focusable = getFocusable();
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    } else if (!dialog.contains(document.activeElement)) {
      event.preventDefault();
      first.focus();
    }
  });
}

function setupMobileMenu() {
  const toggle = document.getElementById("menuToggle");
  const menu = document.getElementById("mobileMenu");
  if (!toggle || !menu) return;

  function setMenuOpen(open) {
    menu.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
  }

  toggle.addEventListener("click", () => {
    setMenuOpen(menu.hidden);
  });

  menu.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => setMenuOpen(false));
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !menu.hidden) {
      setMenuOpen(false);
      toggle.focus();
    }
  });

  // Close when clicking anywhere outside the menu and its toggle button
  document.addEventListener("click", (event) => {
    if (menu.hidden) return;
    if (menu.contains(event.target) || toggle.contains(event.target)) return;
    setMenuOpen(false);
  });

  // Close if the window grows past the mobile breakpoint (styles.css: max-width 760px)
  window.matchMedia("(min-width: 761px)").addEventListener("change", (event) => {
    if (event.matches) setMenuOpen(false);
  });
}

function showToast(message) {
  const toast = document.getElementById("toast");
  if (!toast) return;
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    toast.hidden = true;
  }, 3200);
}

function setupShareButton() {
  const shareBtn = document.getElementById("shareBtn");
  if (!shareBtn) return;

  shareBtn.addEventListener("click", async () => {
    const shareData = {
      title: "Claudia Cordeiro Oficial — YouTube",
      text: "Conheça o canal da Claudia Cordeiro! Vida real, dicas de brechó e muito amor 💖",
      url: CHANNEL_URL
    };

    if (navigator.share) {
      try {
        await navigator.share(shareData);
        return;
      } catch (err) {
        if (err && err.name === "AbortError") return;
      }
    }

    try {
      await navigator.clipboard.writeText(CHANNEL_URL);
      showToast("Link do canal copiado! Compartilhe com quem você ama 💖");
    } catch (err) {
      console.warn("[share] Clipboard unavailable, showing the link instead:", err);
      showToast(CHANNEL_URL);
    }
  });
}

function setupScrollReveal() {
  const items = document.querySelectorAll(".reveal");
  if (!("IntersectionObserver" in window)) {
    return; // Without the reveal-ready class, CSS keeps everything visible
  }

  // Opt in to the hide-then-reveal animation only now that JS is running
  document.documentElement.classList.add("reveal-ready");

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.12 }
  );

  items.forEach((el) => observer.observe(el));
}

document.addEventListener("DOMContentLoaded", () => {
  renderAll();
  setupFilters();
  setupVideoModal();
  setupMobileMenu();
  setupShareButton();
  setupScrollReveal();
  loadCatalog();
});
