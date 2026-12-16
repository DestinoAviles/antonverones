(() => {
  "use strict";

  const artworks = window.ARTWORKS || [];
  const artist = window.ARTIST_DATA;
  const categories = window.CATEGORIES || [];
  const faqItems = window.FAQ_ITEMS || [];

  const STORAGE_KEYS = {
    favorites: "av_favorites_v1",
    selection: "av_selection_v1",
    wall: "av_wall_v1",
    layout: "av_layout_v1"
  };

  const state = {
    view: "galeria",
    search: "",
    category: "todas",
    location: "todas",
    price: "todos",
    orientation: "todas",
    sort: "num-asc",
    onlyFavorites: false,
    layout: loadStorage(STORAGE_KEYS.layout, "grid"),
    wall: loadStorage(STORAGE_KEYS.wall, "wall-gallery"),
    favorites: new Set(loadStorage(STORAGE_KEYS.favorites, [])),
    selection: new Set(loadStorage(STORAGE_KEYS.selection, [])),
    // Tabla de precios
    tableSearch: "",
    tableCategory: "todas",
    tablePrice: "todos",
    tableExactPrice: null,
    tableSort: "num-asc",
    // Lightbox
    lightboxList: [],
    lightboxIndex: -1,
    zoomed: false,
    // Inquiry context
    inquiryIds: []
  };

  // ==================== HELPERS ====================
  function loadStorage(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveStorage(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Silencio si el almacenamiento está restringido
    }
  }

  function formatEuro(amount) {
    return new Intl.NumberFormat("es-ES", {
      style: "currency",
      currency: "EUR",
      useGrouping: "always",
      minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2
    }).format(amount);
  }

  function padNum(n) {
    return String(n).padStart(2, "0");
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function orientLabel(o) {
    return o === "panoramica" ? "Panorámica" : o === "vertical" ? "Vertical" : "Horizontal";
  }

  function normalizeText(str) {
    return String(str || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
  }

  function matchPriceFilter(price, filterVal) {
    if (!filterVal || filterVal === "todos") return true;
    if (filterVal.startsWith("exact-")) {
      return price === Number(filterVal.replace("exact-", ""));
    }
    if (filterVal === "180-200") return price >= 180 && price <= 200;
    if (filterVal === "220-280") return price >= 220 && price <= 280;
    if (filterVal === "300") return price === 300;
    if (filterVal === "340-350") return price >= 340 && price <= 350;
    return true;
  }

  function sortArtworks(list, sortKey) {
    const arr = [...list];
    switch (sortKey) {
      case "num-desc": return arr.sort((a, b) => b.id - a.id);
      case "price-asc": return arr.sort((a, b) => a.precio - b.precio || a.id - b.id);
      case "price-desc": return arr.sort((a, b) => b.precio - a.precio || a.id - b.id);
      case "title-asc": return arr.sort((a, b) => a.titulo.localeCompare(b.titulo, "es") || a.id - b.id);
      case "title-desc": return arr.sort((a, b) => b.titulo.localeCompare(a.titulo, "es") || a.id - b.id);
      default: return arr.sort((a, b) => a.id - b.id);
    }
  }

  function getFilteredGallery() {
    const q = normalizeText(state.search.trim());
    const filtered = artworks.filter((a) => {
      if (state.onlyFavorites && !state.favorites.has(a.id)) return false;
      if (state.category !== "todas" && a.categoria !== state.category) return false;
      if (state.location !== "todas" && a.ubicacion !== state.location) return false;
      if (!matchPriceFilter(a.precio, state.price)) return false;
      if (state.orientation !== "todas" && a.orientacion !== state.orientation) return false;
      if (q) {
        const hay = normalizeText(`${a.id} ${padNum(a.id)} ${a.titulo} ${a.tituloPrecio} ${a.categoria} ${a.ubicacion} ${a.descripcion}`);
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return sortArtworks(filtered, state.sort);
  }

  function getFilteredTable() {
    const q = normalizeText(state.tableSearch.trim());
    const filtered = artworks.filter((a) => {
      if (state.tableCategory !== "todas" && a.categoria !== state.tableCategory) return false;
      if (state.tableExactPrice !== null && a.precio !== state.tableExactPrice) return false;
      if (!matchPriceFilter(a.precio, state.tablePrice)) return false;
      if (q) {
        const hay = normalizeText(`${a.id} ${padNum(a.id)} ${a.titulo} ${a.tituloPrecio} ${a.categoria} ${a.ubicacion} ${a.precio}`);
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return sortArtworks(filtered, state.tableSort);
  }

  function showToast(msg) {
    const container = document.getElementById("toastContainer");
    while (container.children.length >= 2) container.firstElementChild.remove();
    const el = document.createElement("div");
    el.className = "toast";
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      el.style.transform = "translateY(8px)";
      el.style.transition = "all 0.2s ease";
      setTimeout(() => el.remove(), 220);
    }, 2000);
  }

  async function copyText(text, toastMsg = "Copiado al portapapeles") {
    try {
      await navigator.clipboard.writeText(text);
      showToast(toastMsg);
      return true;
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
        showToast(toastMsg);
        return true;
      } catch {
        showToast("No se pudo copiar automáticamente");
        return false;
      } finally {
        ta.remove();
      }
    }
  }

  function downloadCsv(list, filename) {
    const headers = ["N.º", "Título catálogo", "Título listado precios", "Categoría", "Ubicación", "Formato", "Precio (EUR)"];
    const rows = list.map((a) => [
      a.id,
      a.titulo,
      a.tituloPrecio,
      a.categoria,
      a.ubicacion,
      orientLabel(a.orientacion),
      a.precio
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(";"))
      .join("\r\n");
    const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast(`CSV descargado (${list.length} obras)`);
  }

  // ==================== INICIALIZACIÓN DE SELECTS Y ESTÁTICOS ====================
  function populateDropdowns() {
    // Categorías
    const catSelect = document.getElementById("categorySelect");
    const tblCatSelect = document.getElementById("tableCategorySelect");
    const catCounts = {};
    artworks.forEach((a) => { catCounts[a.categoria] = (catCounts[a.categoria] || 0) + 1; });

    const catOptions = categories.map((c) => {
      const count = c.id === "todas" ? artworks.length : (catCounts[c.id] || 0);
      return `<option value="${escapeHtml(c.id)}">${escapeHtml(c.label)} (${count})</option>`;
    }).join("");
    catSelect.innerHTML = catOptions;
    tblCatSelect.innerHTML = catOptions;

    // Ubicaciones
    const locSelect = document.getElementById("locationSelect");
    const locCounts = {};
    artworks.forEach((a) => { locCounts[a.ubicacion] = (locCounts[a.ubicacion] || 0) + 1; });
    const locs = Object.keys(locCounts).sort((a, b) => locCounts[b] - locCounts[a] || a.localeCompare(b, "es"));
    locSelect.innerHTML =
      `<option value="todas">Todas las zonas (${artworks.length})</option>` +
      locs.map((l) => `<option value="${escapeHtml(l)}">${escapeHtml(l)} (${locCounts[l]})</option>`).join("");

    // Wall simulator select
    document.getElementById("wallSelect").value = state.wall;
  }

  function renderHeroFeaturedStrip() {
    const strip = document.getElementById("heroFeaturedStrip");
    const featuredIds = [39, 17, 15, 5];
    strip.innerHTML = featuredIds.map((id) => {
      const a = artworks.find((x) => x.id === id);
      if (!a) return "";
      return `
        <button type="button" class="hero-thumb-btn" data-open-id="${a.id}" title="N.º ${a.id} · ${escapeHtml(a.titulo)} (${formatEuro(a.precio)})">
          <img src="${a.imagen}" alt="${escapeHtml(a.titulo)}" loading="lazy" />
        </button>
      `;
    }).join("");
    strip.querySelectorAll("[data-open-id]").forEach((btn) => {
      btn.addEventListener("click", () => openLightbox(Number(btn.dataset.openId), artworks));
    });
  }

  function renderArtistView() {
    // Bio
    document.getElementById("artistBioText").innerHTML = artist.bioCompleta
      .map((p) => `<p>${escapeHtml(p)}</p>`)
      .join("");

    // Lugares interactivos
    const locCounts = {};
    const locSample = {};
    artworks.forEach((a) => {
      locCounts[a.ubicacion] = (locCounts[a.ubicacion] || 0) + 1;
      if (!locSample[a.ubicacion]) locSample[a.ubicacion] = a;
    });
    const order = Object.keys(locCounts).sort((a, b) => locCounts[b] - locCounts[a] || a.localeCompare(b, "es"));
    const grid = document.getElementById("placesGrid");
    grid.innerHTML = order.map((loc) => {
      const sample = locSample[loc];
      const count = locCounts[loc];
      return `
        <button type="button" class="place-card" data-jump-loc="${escapeHtml(loc)}">
          <img src="${sample.imagen}" alt="${escapeHtml(loc)}" loading="lazy" />
          <div class="place-card-info">
            <strong>${escapeHtml(loc)}</strong>
            <span>${count} ${count === 1 ? "obra" : "obras"}</span>
          </div>
        </button>
      `;
    }).join("");
    grid.querySelectorAll("[data-jump-loc]").forEach((btn) => {
      btn.addEventListener("click", () => {
        resetFilters(false);
        state.location = btn.dataset.jumpLoc;
        syncControlsFromState();
        switchView("galeria", false);
        renderGallery();
        scrollToCatalog();
        showToast(`Mostrando obras de: ${btn.dataset.jumpLoc}`);
      });
    });

    // Acordeones desplegables
    const acc = document.getElementById("faqAccordion");
    acc.innerHTML = faqItems.map((item, idx) => `
      <div class="accordion-item ${idx === 0 ? "open" : ""}">
        <button type="button" class="accordion-trigger" aria-expanded="${idx === 0 ? "true" : "false"}">
          <span>${escapeHtml(item.pregunta)}</span>
          <span class="accordion-chevron" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><polyline points="6 9 12 15 18 9"/></svg>
          </span>
        </button>
        <div class="accordion-panel">${escapeHtml(item.respuesta)}</div>
      </div>
    `).join("");

    acc.querySelectorAll(".accordion-trigger").forEach((trigger) => {
      trigger.addEventListener("click", () => {
        const item = trigger.closest(".accordion-item");
        const isOpen = item.classList.toggle("open");
        trigger.setAttribute("aria-expanded", String(isOpen));
      });
    });
  }

  // ==================== NAVEGACIÓN DE VISTAS ====================
  function switchView(viewName, scrollTop = true) {
    state.view = viewName;
    document.querySelectorAll(".view-section").forEach((sec) => {
      sec.classList.toggle("active", sec.id === `view-${viewName}`);
    });
    document.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.view === viewName);
    });
    if (viewName === "precios") {
      renderPriceChart();
      renderPriceTable();
    }
    if (scrollTop) window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function scrollToCatalog() {
    const el = document.getElementById("catalogSection");
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // ==================== SINCRONIZACIÓN DE CONTROLES ====================
  function syncControlsFromState() {
    document.getElementById("searchInput").value = state.search;
    document.getElementById("searchClearBtn").hidden = !state.search;
    document.getElementById("categorySelect").value = state.category;
    document.getElementById("locationSelect").value = state.location;
    document.getElementById("priceSelect").value = state.price;
    document.getElementById("orientationSelect").value = state.orientation;
    document.getElementById("sortSelect").value = state.sort;

    document.querySelectorAll(".quick-pills .pill").forEach((p) => {
      const q = p.dataset.quick;
      let isActive = false;
      if (q === "favoritas") isActive = state.onlyFavorites;
      else if (q === "todas") isActive = !state.onlyFavorites && state.category === "todas";
      else isActive = !state.onlyFavorites && state.category === q;
      p.classList.toggle("active", isActive);
    });

    document.getElementById("headerFavBtn").classList.toggle("is-filtering", state.onlyFavorites);

    document.querySelectorAll(".view-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.layout === state.layout);
    });

    const gc = document.getElementById("galleryContainer");
    gc.classList.remove("layout-grid", "layout-masonry", "layout-list");
    gc.classList.add(`layout-${state.layout}`);
  }

  function updateBadges() {
    document.getElementById("favBadge").textContent = state.favorites.size;
    document.getElementById("cartBadge").textContent = state.selection.size;
  }

  function resetFilters(rerender = true) {
    state.search = "";
    state.category = "todas";
    state.location = "todas";
    state.price = "todos";
    state.orientation = "todas";
    state.sort = "num-asc";
    state.onlyFavorites = false;
    syncControlsFromState();
    if (rerender) {
      renderGallery();
      showToast("Filtros restablecidos");
    }
  }

  // ==================== RENDER: GALERÍA ====================
  function renderGallery() {
    const list = getFilteredGallery();
    const container = document.getElementById("galleryContainer");
    const empty = document.getElementById("emptyState");
    const totalVal = list.reduce((sum, a) => sum + a.precio, 0);

    const favSuffix = state.onlyFavorites ? " (solo favoritas)" : "";
    document.getElementById("resultsSummary").innerHTML =
      `Mostrando <strong>${list.length}</strong> de ${artworks.length} obras${favSuffix} · Valor filtrado: <strong>${formatEuro(totalVal)}</strong>`;

    document.getElementById("selectVisibleBtn").hidden = list.length === 0;

    if (list.length === 0) {
      container.innerHTML = "";
      empty.hidden = false;
      return;
    }
    empty.hidden = true;

    container.innerHTML = list.map((a) => {
      const isFav = state.favorites.has(a.id);
      const isSel = state.selection.has(a.id);
      return `
        <article class="art-card" data-id="${a.id}">
          <div class="art-media" data-open="${a.id}" role="button" tabindex="0" aria-label="Ampliar ${escapeHtml(a.titulo)}">
            <img src="${a.imagen}" alt="Obra N.º ${a.id}: ${escapeHtml(a.titulo)}" loading="lazy" />
            <span class="art-num-badge">N.º ${padNum(a.id)}</span>
            <button type="button" class="art-fav-float ${isFav ? "active" : ""}" data-fav="${a.id}" aria-label="${isFav ? "Quitar de favoritas" : "Guardar en favoritas"}" aria-pressed="${isFav}">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="${isFav ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
            </button>
          </div>
          <div class="art-body">
            <div class="art-tags-row">
              <span>${escapeHtml(a.categoria)}</span>
              <span class="art-orient">${orientLabel(a.orientacion)}</span>
            </div>
            <h3 class="art-title">
              <button type="button" data-open="${a.id}">${escapeHtml(a.titulo)}</button>
            </h3>
            <p class="art-desc-snippet">${escapeHtml(a.descripcion)}</p>
            <div class="art-meta-row">
              <span class="art-location">
                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
                ${escapeHtml(a.ubicacion)}
              </span>
              <span class="art-price">${formatEuro(a.precio)}</span>
            </div>
            <div class="art-card-actions">
              <button type="button" class="card-btn" data-open="${a.id}">Ver detalle</button>
              <button type="button" class="card-btn card-btn-primary ${isSel ? "selected" : ""}" data-select="${a.id}">
                ${isSel ? "✓ En selección" : "+ Seleccionar"}
              </button>
            </div>
          </div>
        </article>
      `;
    }).join("");

    // Listeners delegados en tarjetas
    container.querySelectorAll("[data-open]").forEach((el) => {
      const openHandler = (e) => {
        if (e.target.closest("[data-fav]")) return;
        openLightbox(Number(el.dataset.open), list);
      };
      el.addEventListener("click", openHandler);
      if (el.getAttribute("role") === "button") {
        el.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            openHandler(e);
          }
        });
      }
    });

    container.querySelectorAll("[data-fav]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleFavorite(Number(btn.dataset.fav));
      });
    });

    container.querySelectorAll("[data-select]").forEach((btn) => {
      btn.addEventListener("click", () => toggleSelection(Number(btn.dataset.select)));
    });
  }

  // ==================== FAVORITOS Y SELECCIÓN ====================
  function toggleFavorite(id) {
    const art = artworks.find((a) => a.id === id);
    if (!art) return;
    if (state.favorites.has(id)) {
      state.favorites.delete(id);
      showToast(`Quitada de favoritas: ${art.titulo}`);
    } else {
      state.favorites.add(id);
      showToast(`♥ Guardada en favoritas: ${art.titulo}`);
    }
    saveStorage(STORAGE_KEYS.favorites, [...state.favorites]);
    updateBadges();
    renderGallery();
    if (state.view === "precios") renderPriceTable();
    if (state.lightboxIndex >= 0) updateLightboxButtons();
  }

  function toggleSelection(id) {
    const art = artworks.find((a) => a.id === id);
    if (!art) return;
    if (state.selection.has(id)) {
      state.selection.delete(id);
      showToast(`Quitada de tu selección: ${art.titulo}`);
    } else {
      state.selection.add(id);
      showToast(`Añadida a tu selección: ${art.titulo} (${formatEuro(art.precio)})`);
    }
    saveStorage(STORAGE_KEYS.selection, [...state.selection]);
    updateBadges();
    renderGallery();
    if (state.view === "precios") renderPriceTable();
    if (state.lightboxIndex >= 0) updateLightboxButtons();
    renderDrawer();
  }

  // ==================== RENDER: TABLA Y GRÁFICO DE PRECIOS ====================
  function renderPriceChart() {
    const counts = {};
    artworks.forEach((a) => { counts[a.precio] = (counts[a.precio] || 0) + 1; });
    const prices = Object.keys(counts).map(Number).sort((a, b) => a - b);
    const maxCount = Math.max(...Object.values(counts));

    const chart = document.getElementById("priceChart");
    chart.innerHTML = prices.map((p) => {
      const c = counts[p];
      const pct = Math.max(12, Math.round((c / maxCount) * 100));
      const isActive = state.tableExactPrice === p;
      return `
        <button type="button" class="chart-bar-col ${isActive ? "active" : ""}" data-chart-price="${p}" title="${c} ${c === 1 ? "obra" : "obras"} a ${formatEuro(p)}">
          <span class="chart-bar-count">${c}</span>
          <span class="chart-bar-track">
            <span class="chart-bar-fill" style="height:${pct}%"></span>
          </span>
          <span class="chart-bar-label">${p} €</span>
        </button>
      `;
    }).join("");

    chart.querySelectorAll("[data-chart-price]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const p = Number(btn.dataset.chartPrice);
        state.tableExactPrice = state.tableExactPrice === p ? null : p;
        document.getElementById("clearPriceFilterTableBtn").hidden = state.tableExactPrice === null;
        renderPriceChart();
        renderPriceTable();
      });
    });

    document.getElementById("clearPriceFilterTableBtn").hidden = state.tableExactPrice === null;
  }

  function renderPriceTable() {
    const list = getFilteredTable();
    const tbody = document.getElementById("priceTableBody");
    const tfoot = document.getElementById("priceTableFoot");

    if (list.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;padding:34px;color:var(--muted);">No hay obras que coincidan con el filtro de la tabla.</td></tr>`;
      tfoot.innerHTML = "";
      return;
    }

    tbody.innerHTML = list.map((a) => {
      const isFav = state.favorites.has(a.id);
      const isSel = state.selection.has(a.id);
      return `
        <tr>
          <td class="tbl-num">${padNum(a.id)}</td>
          <td>
            <button type="button" class="tbl-thumb" data-tbl-open="${a.id}" aria-label="Ver ${escapeHtml(a.titulo)}">
              <img src="${a.imagen}" alt="${escapeHtml(a.titulo)}" loading="lazy" />
            </button>
          </td>
          <td>
            <button type="button" class="tbl-title-btn" data-tbl-open="${a.id}">${escapeHtml(a.tituloPrecio)}</button>
            ${a.titulo !== a.tituloPrecio ? `<div style="font-size:0.74rem;color:var(--muted);">Catálogo: ${escapeHtml(a.titulo)}</div>` : ""}
          </td>
          <td><span class="tbl-chip">${escapeHtml(a.categoria)}</span></td>
          <td>${escapeHtml(a.ubicacion)}</td>
          <td class="num-col tbl-price">${formatEuro(a.precio)}</td>
          <td class="actions-col">
            <div class="tbl-actions">
              <button type="button" class="icon-btn ${isFav ? "fav-active" : ""}" data-tbl-fav="${a.id}" title="${isFav ? "Quitar favorita" : "Guardar favorita"}" aria-label="Favorita">
                <svg viewBox="0 0 24 24" width="15" height="15" fill="${isFav ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>
              </button>
              <button type="button" class="card-btn card-btn-primary ${isSel ? "selected" : ""}" style="padding:6px 11px;font-size:0.76rem;" data-tbl-sel="${a.id}">
                ${isSel ? "✓ Añadida" : "+ Añadir"}
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join("");

    const sum = list.reduce((s, a) => s + a.precio, 0);
    const avg = sum / list.length;
    tfoot.innerHTML = `
      <tr>
        <td colspan="4">${list.length} ${list.length === 1 ? "obra mostrada" : "obras mostradas"} · Media: ${formatEuro(avg)}</td>
        <td style="text-align:right;">Total:</td>
        <td class="num-col tbl-price">${formatEuro(sum)}</td>
        <td class="actions-col"></td>
      </tr>
    `;

    // Sort indicators
    document.querySelectorAll("#priceTable th.sortable").forEach((th) => {
      const ind = th.querySelector(".sort-ind");
      const key = th.dataset.sort;
      if (state.tableSort === `${key}-asc`) ind.textContent = "▲";
      else if (state.tableSort === `${key}-desc`) ind.textContent = "▼";
      else ind.textContent = "";
    });

    tbody.querySelectorAll("[data-tbl-open]").forEach((el) => {
      el.addEventListener("click", () => openLightbox(Number(el.dataset.tblOpen), list));
    });
    tbody.querySelectorAll("[data-tbl-fav]").forEach((el) => {
      el.addEventListener("click", () => toggleFavorite(Number(el.dataset.tblFav)));
    });
    tbody.querySelectorAll("[data-tbl-sel]").forEach((el) => {
      el.addEventListener("click", () => toggleSelection(Number(el.dataset.tblSel)));
    });
  }

  // ==================== LIGHTBOX ====================
  function openLightbox(id, contextList = artworks) {
    state.lightboxList = contextList.length ? contextList : artworks;
    state.lightboxIndex = state.lightboxList.findIndex((a) => a.id === id);
    if (state.lightboxIndex < 0) {
      state.lightboxList = artworks;
      state.lightboxIndex = artworks.findIndex((a) => a.id === id);
    }
    state.zoomed = false;
    renderLightbox();
    const bd = document.getElementById("lightboxBackdrop");
    bd.hidden = false;
    bd.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    document.getElementById("lbCloseBtn").focus();
  }

  function closeLightbox() {
    const bd = document.getElementById("lightboxBackdrop");
    bd.hidden = true;
    bd.setAttribute("aria-hidden", "true");
    state.lightboxIndex = -1;
    state.zoomed = false;
    document.body.style.overflow = "";
  }

  function navigateLightbox(delta) {
    if (!state.lightboxList.length) return;
    state.lightboxIndex = (state.lightboxIndex + delta + state.lightboxList.length) % state.lightboxList.length;
    state.zoomed = false;
    renderLightbox();
  }

  function renderLightbox() {
    const a = state.lightboxList[state.lightboxIndex];
    if (!a) return;

    const stage = document.getElementById("lbStage");
    stage.className = `lb-stage ${state.wall}`;

    const wrap = document.getElementById("lbImgWrap");
    wrap.classList.toggle("zoomed", state.zoomed);
    document.getElementById("lbZoomLabel").textContent = state.zoomed ? "Reducir" : "Zoom";

    const img = document.getElementById("lbImage");
    img.src = a.imagen;
    img.alt = `Obra N.º ${a.id}: ${a.titulo}`;

    document.getElementById("lbCounter").textContent = `${state.lightboxIndex + 1} / ${state.lightboxList.length}`;
    document.getElementById("lbNum").textContent = `N.º ${padNum(a.id)}`;
    document.getElementById("lbCat").textContent = a.categoria;
    document.getElementById("lbTitle").textContent = a.titulo;
    document.getElementById("lbPrice").textContent = formatEuro(a.precio);
    document.getElementById("lbDesc").textContent = a.descripcion;

    const metaRows = [
      ["Ubicación / tema", a.ubicacion],
      ["Orientación", orientLabel(a.orientacion)],
      ["Listado de precios", a.tituloPrecio],
      ["Exposición", artist.exposicion.lugar]
    ];
    document.getElementById("lbMeta").innerHTML = metaRows
      .map(([k, v]) => `<div><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd></div>`)
      .join("");

    updateLightboxButtons();

    // Relacionadas (misma ubicación o categoría)
    const related = artworks
      .filter((x) => x.id !== a.id && (x.ubicacion === a.ubicacion || x.categoria === a.categoria))
      .sort((x, y) => (y.ubicacion === a.ubicacion ? 1 : 0) - (x.ubicacion === a.ubicacion ? 1 : 0))
      .slice(0, 3);

    const relGrid = document.getElementById("lbRelatedGrid");
    relGrid.innerHTML = related.map((r) => `
      <button type="button" class="rel-card" data-rel-id="${r.id}">
        <img src="${r.imagen}" alt="${escapeHtml(r.titulo)}" loading="lazy" />
        <span>${escapeHtml(r.titulo)}</span>
        <small>N.º ${padNum(r.id)} · ${formatEuro(r.precio)}</small>
      </button>
    `).join("");

    relGrid.querySelectorAll("[data-rel-id]").forEach((btn) => {
      btn.addEventListener("click", () => openLightbox(Number(btn.dataset.relId), artworks));
    });
  }

  function updateLightboxButtons() {
    const a = state.lightboxList[state.lightboxIndex];
    if (!a) return;
    const isSel = state.selection.has(a.id);
    const isFav = state.favorites.has(a.id);
    const cartBtn = document.getElementById("lbCartBtn");
    cartBtn.textContent = isSel ? "✓ Quitar de selección" : "+ Añadir a selección";
    cartBtn.className = isSel ? "btn btn-navy" : "btn btn-gold";
    const favBtn = document.getElementById("lbFavBtn");
    favBtn.textContent = isFav ? "♥ En favoritas" : "♡ Guardar favorita";
  }

  // ==================== DRAWER: MI SELECCIÓN ====================
  function openDrawer() {
    renderDrawer();
    document.getElementById("drawerBackdrop").hidden = false;
    document.getElementById("selectionDrawer").classList.add("open");
    document.getElementById("selectionDrawer").setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
  }

  function closeDrawer() {
    document.getElementById("drawerBackdrop").hidden = true;
    document.getElementById("selectionDrawer").classList.remove("open");
    document.getElementById("selectionDrawer").setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
    resetDrawerClearArea();
  }

  function resetDrawerClearArea() {
    const area = document.getElementById("drawerClearArea");
    area.innerHTML = `<button type="button" class="link-btn danger-link" id="drawerClearBtn">Vaciar selección</button>`;
    const clearBtn = document.getElementById("drawerClearBtn");
    if (clearBtn) clearBtn.addEventListener("click", askClearConfirmation);
  }

  function askClearConfirmation() {
    const area = document.getElementById("drawerClearArea");
    area.innerHTML = `
      <div class="inline-confirm">
        <span>¿Vaciar todas las obras?</span>
        <button type="button" class="btn btn-sm btn-soft" id="cancelClearBtn">No</button>
        <button type="button" class="btn btn-sm" style="background:var(--danger);color:#fff;" id="confirmClearBtn">Sí, vaciar</button>
      </div>
    `;
    document.getElementById("cancelClearBtn").addEventListener("click", resetDrawerClearArea);
    document.getElementById("confirmClearBtn").addEventListener("click", () => {
      state.selection.clear();
      saveStorage(STORAGE_KEYS.selection, []);
      updateBadges();
      renderGallery();
      if (state.view === "precios") renderPriceTable();
      renderDrawer();
      resetDrawerClearArea();
      showToast("Selección vaciada");
    });
  }

  function getSelectedArtworks() {
    return artworks.filter((a) => state.selection.has(a.id)).sort((a, b) => a.id - b.id);
  }

  function renderDrawer() {
    const items = getSelectedArtworks();
    const body = document.getElementById("drawerBody");
    const footer = document.getElementById("drawerFooter");
    document.getElementById("drawerCountText").textContent =
      `${items.length} ${items.length === 1 ? "obra guardada" : "obras guardadas"}`;

    if (items.length === 0) {
      body.innerHTML = `
        <div class="drawer-empty">
          <svg viewBox="0 0 24 24" width="42" height="42" fill="none" stroke="currentColor" stroke-width="1.4" style="margin:0 auto;opacity:.45;"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
          <h3>Tu selección está vacía</h3>
          <p>Pulsa «+ Seleccionar» en cualquier cuadro para calcular el importe y preparar una consulta con Antón Veronés.</p>
          <button type="button" class="btn btn-navy btn-sm" id="drawerBrowseBtn">Explorar la galería</button>
        </div>
      `;
      footer.hidden = true;
      document.getElementById("drawerBrowseBtn").addEventListener("click", () => {
        closeDrawer();
        switchView("galeria", false);
        scrollToCatalog();
      });
      return;
    }

    footer.hidden = false;
    body.innerHTML = items.map((a) => `
      <div class="drawer-item">
        <img src="${a.imagen}" alt="${escapeHtml(a.titulo)}" data-drawer-open="${a.id}" />
        <div class="drawer-item-info">
          <small>N.º ${padNum(a.id)} · ${escapeHtml(a.ubicacion)}</small>
          <strong>${escapeHtml(a.titulo)}</strong>
          <span>${formatEuro(a.precio)}</span>
        </div>
        <button type="button" class="drawer-remove" data-drawer-rem="${a.id}" aria-label="Quitar ${escapeHtml(a.titulo)}">×</button>
      </div>
    `).join("");

    body.querySelectorAll("[data-drawer-open]").forEach((img) => {
      img.addEventListener("click", () => {
        closeDrawer();
        openLightbox(Number(img.dataset.drawerOpen), items);
      });
    });
    body.querySelectorAll("[data-drawer-rem]").forEach((btn) => {
      btn.addEventListener("click", () => toggleSelection(Number(btn.dataset.drawerRem)));
    });

    const total = items.reduce((s, a) => s + a.precio, 0);
    const avg = total / items.length;
    document.getElementById("drawerQty").textContent = items.length;
    document.getElementById("drawerAvg").textContent = formatEuro(avg);
    document.getElementById("drawerTotal").textContent = formatEuro(total);
  }

  function buildSummaryText(ids) {
    const items = artworks.filter((a) => ids.includes(a.id)).sort((a, b) => a.id - b.id);
    const name = document.getElementById("inqName")?.value.trim();
    const contact = document.getElementById("inqContact")?.value.trim();
    const method = document.getElementById("inqMethod")?.value || "Llamada telefónica";
    const delivery = document.getElementById("deliverySelect")?.value || "";
    const framing = document.getElementById("framingSelect")?.value || "";

    const greeting = name ? `Hola Antón, soy ${name}.` : "Hola Antón,";
    if (items.length === 0) {
      return `${greeting}\nMe gustaría consultar información y disponibilidad sobre tus pinturas al óleo expuestas en Restaurante El Nogal (Avilés).\nPreferencia de respuesta: ${method}${contact ? ` (${contact})` : ""}.\n¡Muchas gracias!`;
    }
    const total = items.reduce((s, a) => s + a.precio, 0);
    const lines = items.map((a) => `- N.º ${padNum(a.id)} · ${a.tituloPrecio} — ${formatEuro(a.precio)}`);
    return [
      `${greeting}`,
      `Estoy interesado/a en ${items.length === 1 ? "la siguiente obra" : "las siguientes obras"} de tu catálogo:`,
      ...lines,
      `Total orientativo: ${formatEuro(total)}`,
      delivery ? `Entrega/visita: ${delivery}` : "",
      framing ? `Marco: ${framing}` : "",
      `Preferencia de respuesta: ${method}${contact ? ` (${contact})` : ""}.`,
      "¿Podrías confirmarme disponibilidad y medidas exactas? ¡Gracias!"
    ].filter(Boolean).join("\n");
  }

  // ==================== MODAL DE CONSULTA ====================
  function openInquiryModal(ids = []) {
    state.inquiryIds = ids;
    document.getElementById("inquiryConfirmation").hidden = true;
    document.getElementById("inqMessage").value = buildSummaryText(ids);
    updateWhatsappLink();
    const bd = document.getElementById("inquiryBackdrop");
    bd.hidden = false;
    bd.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
  }

  function closeInquiryModal() {
    const bd = document.getElementById("inquiryBackdrop");
    bd.hidden = true;
    bd.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
  }

  function updateWhatsappLink() {
    const text = document.getElementById("inqMessage").value;
    document.getElementById("inqWhatsappLink").href =
      `${artist.contacto.whatsapp}?text=${encodeURIComponent(text)}`;
  }

  // ==================== EVENT LISTENERS ====================
  function bindEvents() {
    // Nav & brand
    document.getElementById("brandHomeBtn").addEventListener("click", () => switchView("galeria"));
    document.querySelectorAll(".nav-btn, .footer-link[data-view]").forEach((btn) => {
      btn.addEventListener("click", () => switchView(btn.dataset.view));
    });

    // Header actions
    document.getElementById("headerFavBtn").addEventListener("click", () => {
      state.onlyFavorites = !state.onlyFavorites;
      if (state.view !== "galeria") switchView("galeria", false);
      syncControlsFromState();
      renderGallery();
      scrollToCatalog();
      if (state.onlyFavorites && state.favorites.size === 0) {
        showToast("Aún no has marcado ninguna obra favorita");
      }
    });
    document.getElementById("headerCartBtn").addEventListener("click", openDrawer);

    // Hero buttons
    document.getElementById("heroExploreBtn").addEventListener("click", scrollToCatalog);
    document.getElementById("heroPricesBtn").addEventListener("click", () => switchView("precios"));
    const openRandom = () => {
      const pool = getFilteredGallery();
      const targetPool = pool.length ? pool : artworks;
      const pick = targetPool[Math.floor(Math.random() * targetPool.length)];
      openLightbox(pick.id, targetPool);
    };
    document.getElementById("heroRandomBtn").addEventListener("click", openRandom);
    document.getElementById("randomWorkBtn").addEventListener("click", openRandom);

    // Search
    const searchInput = document.getElementById("searchInput");
    searchInput.addEventListener("input", () => {
      state.search = searchInput.value;
      document.getElementById("searchClearBtn").hidden = !state.search;
      renderGallery();
    });
    document.getElementById("searchClearBtn").addEventListener("click", () => {
      state.search = "";
      searchInput.value = "";
      document.getElementById("searchClearBtn").hidden = true;
      searchInput.focus();
      renderGallery();
    });

    // Dropdowns galería
    document.getElementById("categorySelect").addEventListener("change", (e) => {
      state.category = e.target.value;
      state.onlyFavorites = false;
      syncControlsFromState();
      renderGallery();
    });
    document.getElementById("locationSelect").addEventListener("change", (e) => {
      state.location = e.target.value;
      renderGallery();
    });
    document.getElementById("priceSelect").addEventListener("change", (e) => {
      state.price = e.target.value;
      renderGallery();
    });
    document.getElementById("orientationSelect").addEventListener("change", (e) => {
      state.orientation = e.target.value;
      renderGallery();
    });
    document.getElementById("sortSelect").addEventListener("change", (e) => {
      state.sort = e.target.value;
      renderGallery();
    });

    // Quick pills
    document.querySelectorAll(".quick-pills .pill").forEach((pill) => {
      pill.addEventListener("click", () => {
        const q = pill.dataset.quick;
        if (q === "favoritas") {
          state.onlyFavorites = !state.onlyFavorites;
        } else if (q === "todas") {
          state.onlyFavorites = false;
          state.category = "todas";
        } else {
          state.onlyFavorites = false;
          state.category = state.category === q ? "todas" : q;
        }
        syncControlsFromState();
        renderGallery();
      });
    });

    // View mode toggle
    document.querySelectorAll(".view-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.layout = btn.dataset.layout;
        saveStorage(STORAGE_KEYS.layout, state.layout);
        syncControlsFromState();
      });
    });

    // Reset & results bar actions
    document.getElementById("resetFiltersBtn").addEventListener("click", () => resetFilters(true));
    document.getElementById("emptyResetBtn").addEventListener("click", () => resetFilters(true));
    document.getElementById("selectVisibleBtn").addEventListener("click", () => {
      const vis = getFilteredGallery();
      let added = 0;
      vis.forEach((a) => {
        if (!state.selection.has(a.id)) {
          state.selection.add(a.id);
          added++;
        }
      });
      saveStorage(STORAGE_KEYS.selection, [...state.selection]);
      updateBadges();
      renderGallery();
      if (added > 0) showToast(`${added} ${added === 1 ? "obra añadida" : "obras añadidas"} a tu selección`);
      else showToast("Todas las obras visibles ya están en tu selección");
    });
    document.getElementById("goToPricesFromResults").addEventListener("click", () => switchView("precios"));

    // Tabla de precios
    document.getElementById("tableSearchInput").addEventListener("input", (e) => {
      state.tableSearch = e.target.value;
      renderPriceTable();
    });
    document.getElementById("tableCategorySelect").addEventListener("change", (e) => {
      state.tableCategory = e.target.value;
      renderPriceTable();
    });
    document.getElementById("tablePriceSelect").addEventListener("change", (e) => {
      state.tablePrice = e.target.value;
      state.tableExactPrice = null;
      renderPriceChart();
      renderPriceTable();
    });
    document.getElementById("tableSortSelect").addEventListener("change", (e) => {
      state.tableSort = e.target.value;
      renderPriceTable();
    });
    document.getElementById("clearPriceFilterTableBtn").addEventListener("click", () => {
      state.tableExactPrice = null;
      renderPriceChart();
      renderPriceTable();
    });

    document.querySelectorAll("#priceTable th.sortable").forEach((th) => {
      th.addEventListener("click", () => {
        const key = th.dataset.sort;
        state.tableSort = state.tableSort === `${key}-asc` ? `${key}-desc` : `${key}-asc`;
        const sortSel = document.getElementById("tableSortSelect");
        if ([...sortSel.options].some((o) => o.value === state.tableSort)) {
          sortSel.value = state.tableSort;
        }
        renderPriceTable();
      });
    });

    document.getElementById("exportCsvBtn").addEventListener("click", () => {
      downloadCsv(getFilteredTable(), "listado-precios-anton-verones.csv");
    });
    document.getElementById("printPricesBtn").addEventListener("click", () => window.print());

    // Artista & Footer
    const copyPhone = () => copyText("673 78 49 33", "Teléfono copiado: 673 78 49 33");
    document.getElementById("copyPhoneBtn").addEventListener("click", copyPhone);
    document.getElementById("footerCopyPhoneBtn").addEventListener("click", copyPhone);
    document.getElementById("openGeneralInquiryBtn").addEventListener("click", () => openInquiryModal([]));

    // Lightbox controls
    document.getElementById("lbCloseBtn").addEventListener("click", closeLightbox);
    document.getElementById("lightboxBackdrop").addEventListener("click", (e) => {
      if (e.target.id === "lightboxBackdrop") closeLightbox();
    });
    document.getElementById("lbPrevBtn").addEventListener("click", () => navigateLightbox(-1));
    document.getElementById("lbNextBtn").addEventListener("click", () => navigateLightbox(1));

    const toggleZoom = () => {
      state.zoomed = !state.zoomed;
      document.getElementById("lbImgWrap").classList.toggle("zoomed", state.zoomed);
      document.getElementById("lbZoomLabel").textContent = state.zoomed ? "Reducir" : "Zoom";
    };
    document.getElementById("lbZoomBtn").addEventListener("click", toggleZoom);
    document.getElementById("lbImage").addEventListener("click", toggleZoom);

    document.getElementById("wallSelect").addEventListener("change", (e) => {
      state.wall = e.target.value;
      saveStorage(STORAGE_KEYS.wall, state.wall);
      document.getElementById("lbStage").className = `lb-stage ${state.wall}`;
    });

    document.getElementById("lbCartBtn").addEventListener("click", () => {
      const a = state.lightboxList[state.lightboxIndex];
      if (a) toggleSelection(a.id);
    });
    document.getElementById("lbFavBtn").addEventListener("click", () => {
      const a = state.lightboxList[state.lightboxIndex];
      if (a) toggleFavorite(a.id);
    });
    document.getElementById("lbInquireBtn").addEventListener("click", () => {
      const a = state.lightboxList[state.lightboxIndex];
      if (!a) return;
      closeLightbox();
      openInquiryModal([a.id]);
    });
    document.getElementById("lbCopyBtn").addEventListener("click", () => {
      const a = state.lightboxList[state.lightboxIndex];
      if (!a) return;
      copyText(
        `Antón Veronés · N.º ${padNum(a.id)} «${a.titulo}»\nPrecio oficial: ${formatEuro(a.precio)}\nCategoría: ${a.categoria} · Ubicación: ${a.ubicacion}\nExposición: Restaurante El Nogal (Avilés) · Tel. 673 78 49 33`,
        "Ficha de la obra copiada"
      );
    });

    // Drawer controls
    document.getElementById("drawerCloseBtn").addEventListener("click", closeDrawer);
    document.getElementById("drawerBackdrop").addEventListener("click", closeDrawer);
    document.getElementById("drawerClearBtn").addEventListener("click", askClearConfirmation);
    document.getElementById("drawerCopyBtn").addEventListener("click", () => {
      const ids = getSelectedArtworks().map((a) => a.id);
      copyText(buildSummaryText(ids), "Resumen de selección copiado");
    });
    document.getElementById("drawerCsvBtn").addEventListener("click", () => {
      downloadCsv(getSelectedArtworks(), "mi-seleccion-anton-verones.csv");
    });
    document.getElementById("drawerInquireBtn").addEventListener("click", () => {
      const ids = getSelectedArtworks().map((a) => a.id);
      closeDrawer();
      openInquiryModal(ids);
    });

    // Inquiry modal controls
    document.getElementById("inquiryCloseBtn").addEventListener("click", closeInquiryModal);
    document.getElementById("inquiryBackdrop").addEventListener("click", (e) => {
      if (e.target.id === "inquiryBackdrop") closeInquiryModal();
    });
    ["inqName", "inqContact", "inqMethod"].forEach((id) => {
      document.getElementById(id).addEventListener("input", () => {
        document.getElementById("inqMessage").value = buildSummaryText(state.inquiryIds);
        updateWhatsappLink();
      });
      document.getElementById(id).addEventListener("change", () => {
        document.getElementById("inqMessage").value = buildSummaryText(state.inquiryIds);
        updateWhatsappLink();
      });
    });
    document.getElementById("inqMessage").addEventListener("input", updateWhatsappLink);
    document.getElementById("inquiryForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const text = document.getElementById("inqMessage").value;
      await copyText(text, "Mensaje copiado y listo para enviar");
      document.getElementById("inquiryConfirmation").hidden = false;
    });

    // Teclado global
    document.addEventListener("keydown", (e) => {
      const lbOpen = !document.getElementById("lightboxBackdrop").hidden;
      const inqOpen = !document.getElementById("inquiryBackdrop").hidden;
      const drwOpen = document.getElementById("selectionDrawer").classList.contains("open");

      if (e.key === "Escape") {
        if (inqOpen) closeInquiryModal();
        else if (lbOpen) closeLightbox();
        else if (drwOpen) closeDrawer();
      } else if (lbOpen) {
        if (e.key === "ArrowRight") navigateLightbox(1);
        else if (e.key === "ArrowLeft") navigateLightbox(-1);
      }
    });
  }

  // ==================== ARRANQUE ====================
  populateDropdowns();
  renderHeroFeaturedStrip();
  renderArtistView();
  syncControlsFromState();
  updateBadges();
  renderGallery();
  renderPriceChart();
  renderPriceTable();
  bindEvents();
})();
