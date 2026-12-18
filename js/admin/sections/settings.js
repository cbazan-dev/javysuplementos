/* ============================================================================
   Sección Ajustes con pestañas: Estado del sistema · Historial · Informes.
   La pestaña activa vive en state.settingsTab; cambiarla re-renderiza la sección.
   ============================================================================ */
import { state, families } from "../state.js?v=adm-96a1ac91";
import { esc, ico } from "../helpers.js?v=adm-96a1ac91";
import { setView, paint } from "../view.js?v=adm-96a1ac91";
import { renderHistoryTab } from "./history.js?v=adm-96a1ac91";
import { renderReportsTab } from "./reports.js?v=adm-96a1ac91";
import { observePublication, publicationStatus, retryPublication } from "../publishing.js?v=adm-96a1ac91";
import { canWrite } from "../permissions.js?v=adm-96a1ac91";

const TABS = [
  { key: "estado", label: "Estado", icon: "settings" },
  { key: "historial", label: "Historial", icon: "clock" },
  { key: "informes", label: "Informes", icon: "file-text" },
];

export function renderSettings() {
  const active = TABS.some((t) => t.key === state.settingsTab) ? state.settingsTab : "estado";

  const tabs = TABS.map((t) => `
    <button class="ad-subtab${t.key === active ? " is-active" : ""}" type="button" data-settab="${t.key}">
      ${ico(t.icon)}<span>${esc(t.label)}</span>
    </button>`).join("");

  const view = setView(`
    <div class="ad-subtabs" role="tablist">${tabs}</div>
    <div id="adSettingsBody"></div>
  `);

  view.querySelectorAll("[data-settab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.getAttribute("data-settab");
      if (key === state.settingsTab) return;
      state.settingsTab = key;
      renderSettings();
    });
  });

  const body = view.querySelector("#adSettingsBody");
  if (active === "historial") renderHistoryTab(body);
  else if (active === "informes") renderReportsTab(body);
  else renderStatusTab(body, view);
}

/* ----------------------------- Estado del sistema ----------------------------- */
function renderStatusTab(body, view) {
  // JAVY_WHATSAPP_NUMBER es un global lexical de js/whatsapp-config.js (script clásico).
  const wa = (typeof JAVY_WHATSAPP_NUMBER !== "undefined" && JAVY_WHATSAPP_NUMBER) || "—";
  const cards = [
    { label: "Base de datos", value: "Operativa", tone: "ok", hint: "Productos y categorías en Supabase" },
    { label: "WhatsApp cotizaciones", value: wa !== "—" ? "Conectado" : "Sin configurar", tone: wa !== "—" ? "ok" : "warn", hint: `Número: +${esc(wa)}` },
    { label: "Almacenamiento de imágenes", value: "Activo", tone: "ok", hint: "Bucket product-images" },
    { label: "Catálogo", value: `${state.products.length} productos`, tone: "ok", hint: `${families().length} familias` },
  ];
  paint(body, `
    <div class="ad-section-intro">
      <div><p class="ad-kicker">Sistema</p><p>Estado de los servicios que mantienen la tienda en línea.</p></div>
    </div>
    <div class="ad-status-grid">
      ${cards.map((s) => `
        <div class="ad-status">
          <div class="ad-status__top"><span class="ad-status__dot ad-status__dot--${s.tone}"></span><span class="ad-status__label">${esc(s.label)}</span></div>
          <span class="ad-status__value">${s.value}</span>
          <span class="ad-status__hint">${s.hint}</span>
        </div>`).join("")}
      <div class="ad-status" data-publication>
        <div class="ad-status__top"><span class="ad-status__dot"></span><span class="ad-status__label">Publicación del catálogo</span></div>
        <span class="ad-status__value" role="status"></span>
        <span class="ad-status__hint" data-detail></span>
        <span class="ad-status__hint" data-date hidden></span>
        <button class="ad-btn ad-btn--ghost ad-btn--sm" type="button" hidden>Reintentar publicación</button>
      </div>
    </div>`);
  const card = body.querySelector("[data-publication]");
  const retry = card.querySelector("button");
  retry.addEventListener("click", retryPublication);
  const unsubscribe = observePublication(() => {
    const status = publicationStatus();
    card.querySelector(".ad-status__dot").className = "ad-status__dot ad-status__dot--" + status.tone;
    card.querySelector(".ad-status__value").textContent = status.label;
    card.querySelector("[data-detail]").textContent = status.hint;
    const date = card.querySelector("[data-date]");
    date.hidden = !Number.isFinite(Date.parse(status.publishedAt));
    if (!date.hidden) {
      const formatted = new Date(status.publishedAt).toLocaleString("es-PA", { dateStyle: "short", timeStyle: "short" });
      date.textContent = "Última publicación verificada · " + formatted;
    }
    retry.hidden = !canWrite() || !status.retry;
  });
  view.addEventListener("admin:view-leave", unsubscribe, { once: true });
}
