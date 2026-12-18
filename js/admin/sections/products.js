/* ============================================================================
   Sección Productos: barra de búsqueda + filtros (familia + estado) y la
   tabla/cards con acciones por fila.
   ============================================================================ */
import { state, families, typesOf, catById, matchesCategoryFilter } from "../state.js?v=adm-96a1ac91";
import { $, esc, ico, imgTag, peso, hasOffer, isAvailable, isMissingImage, stockTone, wireImageFallbacks } from "../helpers.js?v=adm-96a1ac91";
import { setView } from "../view.js?v=adm-96a1ac91";
import { bindEditClicks } from "../shell.js?v=adm-96a1ac91";
import { confirmModal, promptModal, toast } from "../ui.js?v=adm-96a1ac91";
import { reloadProducts } from "../data.js?v=adm-96a1ac91";
import { openProductDrawer } from "../drawers/product-drawer.js?v=adm-96a1ac91";
import { productLink, publishCatalog, publishSavedProduct } from "../publishing.js?v=adm-96a1ac91";
import { orderProducts } from "../product-order.js?v=adm-96a1ac91";

const STATUS_FILTERS = [
  ["all", "Todos"], ["available", "Disponibles"], ["home", "En inicio"], ["offers", "En oferta"], ["out", "Agotados"], ["noimg", "Sin imagen"],
  ["nosub", "Sin subcategoría"], ["nocat", "Sin categoría"],
];

let resultsScrollTop = 0;
let previousFilters = "";
let mobileFiltersOpen = false;
const filterKey = () => JSON.stringify([state.search, state.productCategory, state.productSubcategory, state.productFilter, state.productSort]);
const activeFilterCount = () => Number(state.productCategory !== "all") +
  Number(state.productSubcategory !== "all") + Number(state.productFilter !== "all");

// Filtro por categoría (familia) y, si hay, subcategoría (tipo) exacta.
// La lógica vive en state.js porque la comparte con la sección Precios.
const matchesCategory = (p) =>
  matchesCategoryFilter(p, state.productCategory, state.productSubcategory);

// Producto asignado a una familia sin bajar a una subcategoría. Es el estado
// que vacía el segundo nivel del catálogo público.
function isLooseInFamily(p) {
  const cat = catById(p.category_id);
  return Boolean(cat && !cat.parent_id && typesOf(cat.id).length > 0);
}

function filteredProducts() {
  const f = state.productFilter;
  const q = state.search;
  const list = state.products.filter((p) => {
    const byFilter =
      f === "available" ? isAvailable(p) :
      f === "home" ? p.show_on_home :
      f === "offers" ? hasOffer(p) :
      f === "out" ? !isAvailable(p) :
      f === "noimg" ? isMissingImage(p) :
      f === "nosub" ? isLooseInFamily(p) :
      f === "nocat" ? !p.category_id : true;
    const byQ = !q || (`${p.name} ${p.brand || ""} ${p.category || ""}`).toLowerCase().includes(q);
    return byFilter && byQ && matchesCategory(p);
  });
  return orderProducts(list, state.productSort);
}

const hasActiveFilters = () =>
  state.productFilter !== "all" || state.productCategory !== "all" ||
  state.productSubcategory !== "all" || !!state.search || state.productSort !== "current";

const countLabel = (list) => `${list.length} ${list.length === 1 ? "producto" : "productos"}`;

const pill = (p) => { const [tone, label] = stockTone(p); return `<span class="ad-pill ad-pill--${tone}">${label}</span>`; };
const priceCell = (p) => `<span class="ad-price">${hasOffer(p) ? `<s>${esc(peso(p.old_price))}</s>` : ""}${esc(peso(p.price))}</span>`;

// Apaga/prende el producto (agotado ⇄ disponible) sin abrir el drawer de
// edición completo: es la acción de un clic para sacar algo de la vista
// pública (home + catálogo) sin tener que tocar el resto de sus datos.
const toggleButton = (p) => {
  const on = isAvailable(p);
  const label = on ? "Ocultar del sitio" : "Mostrar en el sitio";
  return `<button class="ad-icon-btn${on ? "" : " ad-icon-btn--off"}" type="button" title="${label}" aria-label="${label}" data-toggle="${esc(p.id)}">${ico("power")}</button>`;
};

const moreButton = (p) => `<button class="ad-icon-btn" type="button" title="Más acciones" aria-label="Más acciones de ${esc(p.name)}" aria-haspopup="menu" aria-controls="adminProductMenu" popovertarget="adminProductMenu" aria-expanded="false" data-product-more="${esc(p.id)}">${ico("more-horizontal")}</button>`;

// Tabla (desktop) + cards (móvil) o estado vacío. Es lo único que se re-renderiza al teclear.
function resultsHTML(list) {
  if (list.length === 0) {
    return `<div class="ad-empty"><span class="ad-empty__icon">${ico("search")}</span><h3>Sin resultados</h3><p>No hay productos que coincidan. Prueba con otra búsqueda o toca “Limpiar”.</p></div>`;
  }
  const rows = list.map((p) => `
    <tr>
      <td><div class="ad-cell-prod">${imgTag(p.image)}<div><strong>${esc(p.name)}</strong><small>${esc(p.brand || "—")}</small></div></div></td>
      <td><small style="color:var(--pb-muted)">${esc(p.category || "—")}</small></td>
      <td>${priceCell(p)}</td>
      <td><small style="color:var(--pb-muted)">${p.flavors.length} ${p.flavors.length === 1 ? "sabor" : "sabores"}</small></td>
      <td><div style="display:flex;gap:6px;flex-wrap:wrap">${pill(p)}${p.show_on_home ? `<span class="ad-pill ad-pill--home">Inicio</span>` : ""}</div></td>
      <td><div class="ad-row-actions" data-write-only>
        <button class="ad-icon-btn" type="button" title="Editar" aria-label="Editar ${esc(p.name)}" data-edit="${esc(p.id)}">${ico("pencil")}</button>
        ${toggleButton(p)}
        ${moreButton(p)}
      </div></td>
    </tr>`).join("");

  const cards = list.map((p) => `
    <div class="ad-prod-card">
      ${imgTag(p.image)}
      <div>
        <h3>${esc(p.name)}</h3>
        <p class="ad-meta">${esc(p.brand || "")}${p.category ? " · " + esc(p.category) : ""}</p>
        <div class="ad-card-tags">${pill(p)}${p.show_on_home ? `<span class="ad-pill ad-pill--home">Inicio</span>` : ""}<span class="ad-price" style="margin-left:auto">${hasOffer(p) ? `<s>${esc(peso(p.old_price))}</s>` : ""}${esc(peso(p.price))}</span></div>
      </div>
      <div class="ad-card-actions" data-write-only>
        <button class="ad-btn ad-btn--ghost ad-btn--sm" type="button" data-edit="${esc(p.id)}">Editar</button>
        ${toggleButton(p)}
        ${moreButton(p)}
      </div>
    </div>`).join("");

  return `<div class="ad-table-wrap"><table class="ad-table">
      <thead><tr>
        <th scope="col">Producto</th><th scope="col">Categoría</th><th scope="col">Precio</th><th scope="col">Sabores</th><th scope="col">Estado</th><th scope="col">Acciones</th></tr></thead>
      <tbody>${rows}</tbody></table></div>
     <div class="ad-prod-cards">${cards}</div>`;
}

export function renderProducts() {

  const cats = [{ id: "all", name: "Todas las categorías" }, ...families()];
  if (!cats.some((cat) => String(cat.id) === String(state.productCategory))) {
    state.productCategory = "all";
    state.productSubcategory = "all";
  }
  const catSel = state.productCategory;
  const validSubs = catSel === "all" ? [] : typesOf(catSel);
  if (state.productSubcategory !== "all" && state.productSubcategory !== "none" &&
      !validSubs.some((sub) => String(sub.id) === String(state.productSubcategory))) {
    state.productSubcategory = "all";
  }

  const list = filteredProducts();
  const catOpts = cats.map((o) => `<option value="${esc(o.id)}"${o.id === catSel ? " selected" : ""}>${esc(o.name)}</option>`).join("");

  const subs = validSubs;
  const subDisabled = catSel === "all" || subs.length === 0;
  const subSel = state.productSubcategory;
  const subOpts = subDisabled
    ? `<option value="all">Subcategoría</option>`
    : `<option value="all">Todas las subcategorías</option>` +
      `<option value="none"${subSel === "none" ? " selected" : ""}>Sin subcategoría</option>` +
      subs.map((o) => `<option value="${esc(o.id)}"${o.id === subSel ? " selected" : ""}>${esc(o.name)}</option>`).join("");

  if (previousFilters !== filterKey()) resultsScrollTop = 0;
  previousFilters = filterKey();

  setView(`
    <div class="ad-products">
      <div class="ad-filterbar ad-products__toolbar${mobileFiltersOpen ? " is-expanded" : ""}">
        <div class="ad-products__search-row">
          <div class="ad-search">
            ${ico("search")}
            <input type="search" data-search placeholder="Buscar producto" aria-label="Buscar producto" value="${esc(state.search)}" />
          </div>
          <button class="ad-btn ad-products__filter-toggle${activeFilterCount() ? " has-filters" : ""}" type="button" data-filters-toggle aria-label="Filtros${activeFilterCount() ? ` (${activeFilterCount()})` : ""}" title="Filtros" aria-expanded="${mobileFiltersOpen}" aria-controls="adminProductFilters">${ico("filter")}<span class="ad-products__filter-label">Filtros</span><span class="ad-products__filter-count" data-filter-count>${activeFilterCount() ? ` (${activeFilterCount()})` : ""}</span></button>
          <button class="ad-btn ad-btn--primary" type="button" data-add data-write-only aria-label="Agregar producto" title="Agregar producto">${ico("plus")}<span class="ad-products__add-text">Agregar<span class="ad-products__add-label"> producto</span></span></button>
        </div>
        <div class="ad-products__filter-toggle-row">
          <button class="ad-link-btn" type="button" data-clear aria-label="Limpiar búsqueda y filtros" title="Limpiar búsqueda y filtros" ${hasActiveFilters() ? "" : "hidden"}>${ico("x")}<span class="ad-products__clear-label">Limpiar</span></button>
        </div>
        <div class="ad-products__filters" id="adminProductFilters">
          <div><select class="ad-select" data-cat aria-label="Filtrar por categoría">${catOpts}</select></div>
          <div><select class="ad-select" data-sub aria-label="Filtrar por subcategoría" ${subDisabled ? "disabled" : ""}>${subOpts}</select></div>
          <div><select class="ad-select" data-status-filter data-jdd-no-search aria-label="Filtrar productos por estado">
            ${STATUS_FILTERS.map(([k, label]) => `<option value="${k}"${state.productFilter === k ? " selected" : ""}>${esc(label)}</option>`).join("")}
          </select></div>
          <div><select class="ad-select" data-product-sort data-jdd-no-search aria-label="Orden de los productos">
            ${[["current", "Orden actual"], ["name-asc", "Nombre: A–Z"], ["name-desc", "Nombre: Z–A"]].map(([value, label]) => `<option value="${value}"${state.productSort === value ? " selected" : ""}>${esc(label)}</option>`).join("")}
          </select></div>
        </div>
      </div>
      <div class="ad-products__results" data-results tabindex="0" role="region" aria-label="Lista de productos">${resultsHTML(list)}</div>
      <div class="ad-product-menu" id="adminProductMenu" popover="auto" role="menu" aria-label="Acciones del producto" data-write-only>
        <button type="button" role="menuitem" tabindex="-1" data-product-command="copy" hidden>${ico("share-2")}Copiar enlace</button>
        <button type="button" role="menuitem" tabindex="-1" data-product-command="duplicate">${ico("plus")}Duplicar producto</button>
        <button class="ad-product-menu__danger" type="button" role="menuitem" tabindex="-1" data-product-command="delete">${ico("trash")}Eliminar producto</button>
      </div>
    </div>`);

  const view = $("#adminView");
  $("#adminSubtitle").textContent = countLabel(list);
  const results = view.querySelector("[data-results]");
  results.scrollTop = resultsScrollTop;
  results.addEventListener("scroll", () => { resultsScrollTop = results.scrollTop; }, { passive: true });
  wireProductMenu(view);

  view.querySelector("[data-filters-toggle]").addEventListener("click", (e) => {
    mobileFiltersOpen = !mobileFiltersOpen;
    e.currentTarget.setAttribute("aria-expanded", String(mobileFiltersOpen));
    view.querySelector(".ad-products__toolbar").classList.toggle("is-expanded", mobileFiltersOpen);
  });

  // Búsqueda: actualización PARCIAL (solo resultados) para no perder el foco al teclear.
  const searchInput = view.querySelector("[data-search]");
  searchInput.addEventListener("input", () => {
    state.search = searchInput.value.trim().toLowerCase();
    updateResults(view);
  });

  // Alta de producto desde la propia sección.
  view.querySelector("[data-add]").addEventListener("click", () => openProductDrawer(null));

  // Categoría → Subcategoría en cascada (setView ya embelleció los <select>).
  view.querySelector("[data-cat]").addEventListener("change", (e) => {
    state.productCategory = e.target.value;
    state.productSubcategory = "all"; // al cambiar categoría se resetea la subcategoría
    renderProducts();
    window.requestAnimationFrame(() => {
      $("#adminView")?.querySelector("[data-cat]")?._jdd?._btn?.focus({ preventScroll: true });
    });
  });
  view.querySelector("[data-sub]").addEventListener("change", (e) => {
    state.productSubcategory = e.target.value;
    renderProducts();
    window.requestAnimationFrame(() => {
      $("#adminView")?.querySelector("[data-sub]")?._jdd?._btn?.focus({ preventScroll: true });
    });
  });

  // El desplegable conserva todos los filtros que antes se mostraban como chips.
  view.querySelector("[data-status-filter]")?.addEventListener("change", (e) => {
    state.productFilter = e.target.value;
    renderProducts();
    window.requestAnimationFrame(() => {
      $("#adminView [data-status-filter]")?._jdd?._btn?.focus({ preventScroll: true });
    });
  });
  view.querySelector("[data-clear]").addEventListener("click", () => {
    state.productFilter = "all"; state.productCategory = "all"; state.productSubcategory = "all"; state.search = "";
    state.productSort = "current";
    renderProducts();
    $("#adminView [data-search]")?.focus({ preventScroll: true });
  });
  view.querySelector("[data-product-sort]").addEventListener("change", (e) => {
    state.productSort = e.target.value;
    renderProducts();
    window.requestAnimationFrame(() => {
      $("#adminView [data-product-sort]")?._jdd?._btn?.focus({ preventScroll: true });
    });
  });

  wireRowActions(view);
}

// Re-renderiza solo la lista de resultados + conteo + visibilidad de "Limpiar".
function updateResults(view) {
  const list = filteredProducts();
  const results = view.querySelector("[data-results]");
  view.querySelector(".ad-product-menu:popover-open")?.hidePopover();
  results.innerHTML = resultsHTML(list);
  results.scrollTop = resultsScrollTop = 0;
  previousFilters = filterKey();
  wireImageFallbacks(results);
  if (window.javyIcons) window.javyIcons.enhance(results);
  const count = $("#adminSubtitle");
  if (count) count.textContent = countLabel(list);
  const clear = view.querySelector("[data-clear]");
  if (clear) clear.hidden = !hasActiveFilters();

  wireRowActions(view);
}

function wireRowActions(view) {
  view.querySelectorAll("[data-toggle]").forEach((b) => b.addEventListener("click", () => toggleAvailabilityFlow(b.getAttribute("data-toggle"))));

  bindEditClicks(view);
}

// Un único menú en la capa superior: no se recorta junto al scroll de la lista.
// El popover nativo se cierra al pulsar fuera, Escape o al cambiar de sección.
function wireProductMenu(view) {
  const menu = view.querySelector("#adminProductMenu");
  const events = new AbortController();
  let trigger = null;
  const close = (restoreFocus = false) => {
    if (menu.matches(":popover-open")) menu.hidePopover();
    trigger?.setAttribute("aria-expanded", "false");
    if (restoreFocus) trigger?.focus({ preventScroll: true });
    trigger = null;
  };
  const open = (button, last = false) => {
    const same = button === trigger && menu.matches(":popover-open");
    close();
    if (same) return;
    trigger = button;
    menu.dataset.productId = button.dataset.productMore;
    const product = state.products.find(p => String(p.id) === menu.dataset.productId);
    menu.querySelector('[data-product-command="copy"]').hidden = product?.is_active !== true;
    menu.showPopover();
    button.setAttribute("aria-expanded", "true");
    const rect = button.getBoundingClientRect();
    const box = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(rect.right - box.width, window.innerWidth - box.width - 8))}px`;
    menu.style.top = `${Math.max(8, rect.bottom + box.height + 6 > window.innerHeight ? rect.top - box.height - 6 : rect.bottom + 6)}px`;
    const items = menu.querySelectorAll("[role=menuitem]:not([hidden])");
    items[last ? items.length - 1 : 0].focus({ preventScroll: true });
  };
  menu.addEventListener("toggle", (e) => { if (e.newState === "closed") close(); });
  view.addEventListener("click", (e) => {
    const button = e.target.closest("[data-product-more]");
    if (button) { e.preventDefault(); open(button); return; }
    const command = e.target.closest("[data-product-command]");
    if (!command) return;
    const id = menu.dataset.productId;
    close(true);
    if (command.dataset.productCommand === "copy") void copyProductLink(id);
    else if (command.dataset.productCommand === "duplicate") duplicateProduct(id);
    else if (command.dataset.productCommand === "delete") deleteProductFlow(id);
  }, { signal: events.signal });
  view.addEventListener("keydown", (e) => {
    const button = e.target.closest("[data-product-more]");
    if (button && ["ArrowDown", "ArrowUp"].includes(e.key)) {
      e.preventDefault(); open(button, e.key === "ArrowUp"); return;
    }
    if (!menu.contains(e.target)) return;
    if (e.key === "Escape") { e.preventDefault(); close(true); }
    else if (e.key === "Tab") close(true);
    else if (["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) {
      e.preventDefault();
      const items = Array.from(menu.querySelectorAll("[role=menuitem]:not([hidden])"));
      const next = e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 :
        (items.indexOf(document.activeElement) + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
      items[next].focus();
    }
  }, { signal: events.signal });
  view.querySelector("[data-results]").addEventListener("scroll", () => close(), { passive: true });
  // El listener vive tanto como esta vista; evita acumular listeners globales.
  const resize = new ResizeObserver(() => close());
  resize.observe(view.querySelector(".ad-products"));
  view.addEventListener("admin:view-leave", () => { close(); resize.disconnect(); events.abort(); }, { once: true });
}

async function copyProductLink(id) {
  if (!state.products.some(p => String(p.id) === id && p.is_active === true)) return;
  const link = productLink(id);
  try {
    // Safari requiere iniciar la copia dentro del gesto, antes de verificar la ficha.
    if (window.ClipboardItem && navigator.clipboard?.write) {
      const text = link.then(url => new Blob([url], { type: "text/plain" }));
      await navigator.clipboard.write([new ClipboardItem({ "text/plain": text })]);
    } else {
      await navigator.clipboard.writeText(await link);
    }
    toast({ msg: "Enlace copiado" });
  } catch (_) {
    await promptModal({ title: "Copiar enlace", label: "Copia esta dirección", value: await link, confirmLabel: "Listo" });
  }
}

async function duplicateProduct(id) {
  const p = state.products.find((x) => String(x.id) === String(id));
  if (!p) return;
  openProductDrawer({ ...p, id: null, name: `${p.name} (copia)`, show_on_home: false, home_order: null, flavors: p.flavors.map((f) => ({ name: f.name, available: f.available })), updated_at: null }, { duplicateOf: p.name });
}

async function toggleAvailabilityFlow(id) {
  const p = state.products.find((x) => String(x.id) === String(id));
  if (!p) return;
  const next = !isAvailable(p);
  try {
    await window.catalogDb.setProductAvailability(p.id, next);
    if (next) publishSavedProduct(p.id);
    else publishCatalog();
    await reloadProducts();
    toast({ msg: next ? "Producto disponible" : "Producto oculto", sub: p.name });
    renderProducts();
  } catch (e) { toast({ tone: "err", msg: "No se pudo cambiar", sub: e.message }); }
}

async function deleteProductFlow(id) {
  const p = state.products.find((x) => String(x.id) === String(id));
  if (!p) return;
  const ok = await confirmModal({ title: "Eliminar producto", body: `Se eliminará “${p.name}” de forma permanente. Esta acción no se puede deshacer.`, confirmLabel: "Eliminar", danger: true });
  if (!ok) return;
  try {
    await window.catalogDb.deleteProduct(p.id);
    publishCatalog();
    await reloadProducts();
    toast({ msg: "Producto eliminado", sub: p.name });
    renderProducts();
  } catch (e) { toast({ tone: "err", msg: "No se pudo eliminar", sub: e.message }); }
}
