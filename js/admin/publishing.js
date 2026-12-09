// La publicación es independiente del guardado. Los reintentos solo llaman a
// la función de servidor; este módulo nunca escribe productos ni sabores.
const KEY = "javy:catalog-publication";
let current = null;
let timer = null;
let panel = null;

function savePending() {
  try {
    if (current) localStorage.setItem(KEY, JSON.stringify(current));
    else localStorage.removeItem(KEY);
  } catch (_) { /* El seguimiento sigue en memoria si el navegador no permite persistirlo. */ }
}

function show(title, detail, { retry = false, href = "" } = {}) {
  if (!panel) {
    panel = document.createElement("section");
    panel.className = "ad-publication";
    panel.setAttribute("aria-live", "polite");
    panel.setAttribute("aria-label", "Publicación del catálogo");
    document.body.append(panel);
  }
  panel.replaceChildren();
  const heading = document.createElement("strong");
  heading.textContent = title;
  const message = document.createElement("p");
  message.textContent = detail;
  panel.append(heading, message);
  if (href) {
    const link = document.createElement("a");
    link.href = href;
    link.textContent = href.startsWith("/producto/") ? "Abrir enlace del producto" : "Ver catálogo";
    link.target = "_blank";
    link.rel = "noopener";
    panel.append(link);
    const dismiss = document.createElement("button");
    dismiss.type = "button";
    dismiss.className = "ad-publication__dismiss";
    dismiss.textContent = "×";
    dismiss.setAttribute("aria-label", "Cerrar aviso de publicación");
    dismiss.addEventListener("click", () => { panel?.remove(); panel = null; });
    panel.append(dismiss);
  }
  if (retry) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Reintentar publicación";
    button.addEventListener("click", () => {
      if (!current) return;
      if (current.terminal) {
        current.request_id = crypto.randomUUID();
        current.run_id = null;
        current.terminal = false;
      }
      current.started_at = Date.now();
      savePending();
      void follow(current, "start");
    });
    panel.append(button);
  }
}

async function publishedManifest() {
  const response = await fetch(`/catalogo-manifest.json?check=${Date.now()}`, {
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error("La publicación automática todavía no se ha activado en este sitio.");
  const manifest = await response.json();
  if (manifest.version !== 1 || manifest.site !== "https://javysuplementos.com" || !manifest.publication_id) {
    throw new Error("No se pudo verificar el inventario publicado.");
  }
  return manifest;
}

async function invoke(body) {
  if (!window.supabaseClient) throw new Error("No hay conexión con el servicio de publicación.");
  const { data, error } = await window.supabaseClient.functions.invoke("publicar-catalogo", { body });
  if (error) {
    const response = await error.context?.json?.().catch(() => null);
    throw new Error(response?.error || error.message || "No se pudo solicitar la publicación.");
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

async function ready(job, result) {
  const manifest = await publishedManifest();
  if (!result.unchanged && String(manifest.publication_id) !== String(job.run_id)) {
    // Otra publicación posterior puede terminar mientras el panel está cerrado.
    // La cola es secuencial y cada construcción lee el catálogo completo.
    const numeric = /^\d+$/;
    if (!numeric.test(String(manifest.publication_id)) || !numeric.test(String(job.run_id))
      || BigInt(manifest.publication_id) < BigInt(job.run_id)) return false;
  }
  if (!job.product_id) {
    if (current?.request_id === job.request_id) {
      show("Catálogo publicado", "Los cambios ya están disponibles.", { href: "/catalogo/" });
      current = null;
      savePending();
    }
    return true;
  }
  const product = manifest.products?.[job.product_id];
  if (!product || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(product.slug)) return false;
  const path = `/producto/${product.slug}/`;
  const response = await fetch(`${path}?publication=${encodeURIComponent(manifest.publication_id)}`, {
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) return false;
  const html = await response.text();
  if (!html.includes(`data-product-id="${job.product_id}"`)
    || !html.includes(`href="https://javysuplementos.com${path}"`)) return false;
  // Cloudflare puede insertar analítica o reformatear HTML. La huella marcada
  // por el generador confirma su contenido sin depender de esas transformaciones.
  const hash = manifest.files?.[path]?.hash;
  if (!/^[a-f0-9]{64}$/.test(hash || "")
    || !html.includes(`<meta name="catalog-content-hash" content="${hash}">`)) return false;
  if (current?.request_id !== job.request_id) return true;
  const available = product.state === "active";
  show("Enlace listo", available ? "La página ya está publicada." : "La página conserva el aviso de producto no disponible.", { href: path });
  current = null;
  savePending();
  return true;
}

async function follow(job, action) {
  clearTimeout(timer);
  if (current?.request_id !== job.request_id) return;
  show("Cambios guardados · Publicando", "Preparando las páginas. Puedes seguir usando el panel.");
  try {
    // El inventario actúa como señal de que la migración a Actions ya terminó.
    // Antes de ese momento, un guardado conserva el recorrido normal del panel.
    if (action === "start") await publishedManifest();
    const result = await invoke({ action, request_id: job.request_id, product_id: job.product_id, run_id: job.run_id });
    if (current?.request_id !== job.request_id) return;
    job.run_id = result.run_id || job.run_id;
    savePending();
    if (result.status === "completed") {
      if (result.conclusion !== "success") {
        job.terminal = true;
        savePending();
        throw new Error("GitHub no pudo completar la publicación. Tus cambios ya están guardados.");
      }
      if (await ready(job, result)) return;
      show("Comprobando el enlace", "GitHub terminó. Esperando la versión publicada del producto.");
    }
    if (Date.now() - job.started_at > 15 * 60 * 1000) {
      throw new Error("La publicación sigue pendiente de confirmación. Puedes volver a consultar sin guardar el producto otra vez.");
    }
    timer = setTimeout(() => void follow(job, "status"), 8000);
  } catch (error) {
    if (current?.request_id !== job.request_id) return;
    show("Cambios guardados · Publicación pendiente", error.message || "No se pudo confirmar la publicación.", { retry: true });
  }
}

export function publishSavedProduct(productId) {
  if (!productId) return;
  beginPublication(String(productId));
}

export function publishCatalog() {
  beginPublication("");
}

function beginPublication(productId) {
  try {
    clearTimeout(timer);
    current = { request_id: crypto.randomUUID(), product_id: productId, run_id: null,
      started_at: Date.now(), terminal: false };
    savePending();
    void follow(current, "start");
  } catch (_) {
    show("Producto guardado · Publicación pendiente", "Abre el panel mediante HTTPS para iniciar la publicación.");
  }
}

export function resumeCatalogPublication() {
  if (current) return;
  try { current = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (_) { current = null; }
  if (!current || !/^[a-f0-9-]{36}$/i.test(current.request_id || "")
    || (current.product_id && !/^[a-f0-9-]{36}$/i.test(current.product_id))) {
    current = null;
    return;
  }
  current.started_at = Date.now();
  void follow(current, current.run_id ? "status" : "start");
}
