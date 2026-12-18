// La cola solo publica datos ya guardados. Una ejecución lee el catálogo completo.
const SITE = "https://javysuplementos.com";
const LEGACY_KEY = "javy:catalog-publication";
const BATCH_MS = 30_000;
const MAX_AGE = 15 * 60_000;
const RETRIES = [10_000, 30_000, 60_000];
const UUID = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const RUN = /^[1-9]\d{0,19}$/;
const listeners = new Set();

let key;
let memoryOnly = false;
let job = null;
let timer;
let busy = false;
let probe = null;
let manifest = null;
let lastPublished;
let checkedAt = 0;
let checkError = null;

function failure(message, kind = "temporary") {
  return Object.assign(new Error(message), { kind });
}

function readJob() {
  if (memoryOnly) return job;
  let raw;
  try { raw = localStorage.getItem(key); } catch (_) { return job; }
  if (!raw) return null;
  try {
    const saved = JSON.parse(raw);
    if (UUID.test(saved?.request_id) && Number.isFinite(saved.due)
      && Number.isInteger(saved.failures) && saved.failures >= 0
      && Number.isFinite(saved.started_at) && (!saved.run_id || RUN.test(saved.run_id))
      && (!saved.product_id || UUID.test(saved.product_id))) return saved;
  } catch (_) { /* Descartar una cola incompleta. */ }
  try { localStorage.removeItem(key); } catch (_) {}
  return null;
}

function schedule() {
  clearTimeout(timer);
  if (job && !job.error && !busy) {
    timer = setTimeout(processQueue, Math.max(0, job.due - Date.now()));
  }
  for (const listener of listeners) listener();
}

function save(next) {
  job = next;
  try {
    if (job) localStorage.setItem(key, JSON.stringify(job));
    else localStorage.removeItem(key);
  } catch (_) { memoryOnly = true; }
  schedule();
}

function batch(productId, due) {
  return { request_id: crypto.randomUUID(), product_id: productId, run_id: null,
    started_at: 0, due, failures: 0 };
}

export function resumeCatalogPublication(userId, canPublish) {
  if (!userId || !canPublish || key) return;
  key = LEGACY_KEY + ":v2:" + userId;
  job = readJob();
  // Los intentos antiguos no tenían propietario ni un plazo fiable. Nunca
  // relanzarlos al iniciar sesión. Una ejecución ya enviada sigue en GitHub.
  try { localStorage.removeItem(LEGACY_KEY); } catch (_) {}
  window.addEventListener("storage", event => {
    if (event.key !== key) return;
    job = readJob();
    schedule();
  });
  schedule();
}

export function publishSavedProduct(productId) {
  if (productId) publishCatalog(String(productId));
}

export function publishCatalog(productId = "") {
  if (!key) return;
  if (!globalThis.crypto?.randomUUID) {
    checkError = failure("Usa una conexión HTTPS para publicar.", "config");
    schedule();
    return;
  }
  job = readJob();
  const due = Date.now() + BATCH_MS;
  const id = UUID.test(productId) ? productId : "";
  if (!job) {
    save(batch(id, due));
  } else if (!job.started_at) {
    // El plazo cuenta desde el primer cambio para no posponer la publicación indefinidamente.
    if (job.product_id !== id) job.product_id = "";
    save(job);
  } else if (job.error?.kind === "config") {
    // Evitar nuevas consultas por cada guardado mientras falta la configuración.
    if (Date.now() - job.due < 60_000) {
      if (job.accepted || job.run_id) job.nextDue ??= due;
      else job.product_id = "";
      save(job);
      return;
    }
    if (job.accepted || job.run_id) {
      save({ ...job, started_at: Date.now(), due, nextDue: due, failures: 0, error: null });
    } else {
      save(batch("", due));
    }
  } else {
    // Si el generador ya pudo leer el catálogo, los cambios posteriores necesitan otro lote.
    job.nextDue ??= due;
    save(job);
  }
}

async function loadManifest() {
  const response = await fetch("/catalogo-manifest.json?check=" + Date.now(), {
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000),
  });
  if (response.status === 404) throw failure("Falta la primera publicación del catálogo.", "config");
  if (!response.ok) throw failure("No se pudo consultar el catálogo publicado.");
  const data = await response.json().catch(() => null);
  if (data?.version !== 1 || data.site !== SITE || !data.publication_id || !data.products || !data.files) {
    throw failure("El inventario publicado no es válido.", "config");
  }
  return data;
}

// Ajustes y Copiar enlace comparten una consulta breve, incluso si falta el archivo.
async function inspectManifest(force = false) {
  if (probe) return probe;
  if (!force && checkedAt && Date.now() - checkedAt < 60_000) return manifest;
  probe = loadManifest().then(data => {
    manifest = data;
    lastPublished = data.published_at;
    checkError = null;
    return data;
  }).catch(error => {
    manifest = null;
    checkError = error.kind ? error : failure("No se pudo verificar la publicación.");
    return null;
  }).finally(() => {
    checkedAt = Date.now();
    probe = null;
    for (const listener of listeners) listener();
  });
  return probe;
}

async function verifiedPath(data, id) {
  const item = data.products[id];
  if (!item || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(item.slug)) return null;
  const path = "/producto/" + item.slug + "/";
  const hash = data.files[path]?.hash;
  if (!/^[a-f0-9]{64}$/.test(hash || "")) return null;
  const response = await fetch(path + "?publication=" + encodeURIComponent(data.publication_id), {
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) return null;
  const html = await response.text();
  if (!html.includes('data-product-id="' + id + '"')
    || !html.includes('href="' + SITE + path + '"')
    || !html.includes('<meta name="catalog-content-hash" content="' + hash + '">')) return null;
  return path;
}

export async function productLink(id) {
  const direct = SITE + "/product-page.html?id=" + encodeURIComponent(id);
  if (job || !UUID.test(id)) return direct;
  const data = await inspectManifest();
  if (data?.products[id]?.state !== "active") return direct;
  const path = await verifiedPath(data, id).catch(() => null);
  return path && !job ? SITE + path : direct;
}

async function invoke(task) {
  const action = task.accepted || task.run_id ? "status" : "start";
  const { request_id, product_id, run_id } = task;
  const { data, error } = await window.supabaseClient.functions.invoke("publicar-catalogo", {
    body: { action, request_id, product_id, run_id }, signal: AbortSignal.timeout(45_000),
  });
  if (error || data?.error) {
    const response = error?.context;
    const detail = await response?.json?.().catch(() => null);
    const message = detail?.error || data?.error || "No se pudo contactar al servicio de publicación.";
    if (response?.status === 404 || /no está configurada|pausada en GitHub|GitHub rechazó.*HTTP (401|403|404)/i.test(message)) {
      throw failure(message, "config");
    }
    if ([400, 401, 403].includes(response?.status)) throw failure(message, "manual");
    throw failure(message);
  }
  return data;
}

async function advance(task) {
  if (Date.now() - task.started_at >= MAX_AGE) {
    throw failure("Se agotó el plazo para confirmar la publicación.", "manual");
  }
  if (!task.accepted && !task.run_id) {
    const data = await inspectManifest(task.failures > 0);
    if (!data) {
      task.waitingForManifest = true;
      throw checkError;
    }
    task.waitingForManifest = false;
  }
  if (!task.completed) {
    const result = await invoke(task);
    task.accepted = true;
    task.run_id = result.run_id || task.run_id;
    if (result.status !== "completed") return false;
    if (result.conclusion !== "success") {
      throw failure("GitHub no pudo completar la publicación.", "terminal");
    }
    task.completed = true;
    task.unchanged = result.unchanged;
  }
  const data = await inspectManifest(true);
  if (!data) {
    task.waitingForManifest = true;
    throw checkError;
  }
  task.waitingForManifest = false;
  // Una publicación posterior también incorpora los cambios del lote anterior.
  if (!task.unchanged && String(data.publication_id) !== String(task.run_id)
    && !(RUN.test(data.publication_id) && RUN.test(task.run_id)
      && BigInt(data.publication_id) > BigInt(task.run_id))) return false;
  if (task.product_id && !task.nextDue) {
    return data.products[task.product_id]?.state === "active" && Boolean(await verifiedPath(data, task.product_id));
  }
  return true;
}

async function tick() {
  job = readJob();
  if (!job || job.error || job.due > Date.now()) return;
  const task = { ...job };
  if (!task.started_at) task.started_at = Date.now();
  // Sin Web Locks, reservar el lote durante las consultas. Si la pestaña se
  // cierra, la siguiente recupera la misma referencia al vencer la reserva.
  if (!navigator.locks) task.due = Date.now() + 90_000;
  save(task);
  let done = false;
  try {
    done = await advance(task);
    task.due = Date.now() + 15_000;
  } catch (error) {
    const delay = RETRIES[task.failures];
    if ((!error.kind || error.kind === "temporary") && delay && Date.now() + delay < task.started_at + MAX_AGE) {
      task.failures++;
      task.due = Date.now() + delay;
    } else {
      task.due = Date.now();
      task.error = { kind: error.kind || "temporary",
        message: error.kind ? error.message : "No se pudo confirmar la publicación." };
    }
  }
  // Otra pestaña o un guardado durante la petición puede haber agregado cambios.
  const latest = readJob();
  if (latest?.request_id !== task.request_id) {
    job = latest;
    return;
  }
  task.nextDue = latest.nextDue;
  if (done) save(task.nextDue ? batch("", task.nextDue) : null);
  else save(task);
}

async function processQueue() {
  if (busy) return;
  busy = true;
  try {
    // El segundo panel vuelve a leer la cola al obtener el turno.
    if (navigator.locks) await navigator.locks.request(key, tick);
    else await tick();
  } finally {
    busy = false;
    schedule();
  }
}

export function retryPublication() {
  if (!key || busy) return;
  const pending = readJob();
  if (!pending?.error || pending.error.kind === "config") return;
  if (pending.error.kind === "terminal") {
    save(batch(pending.nextDue ? "" : pending.product_id, Date.now()));
  } else {
    checkedAt = 0;
    save({ ...pending, started_at: Date.now(), due: Date.now(), failures: 0, error: null });
  }
}

export function publicationStatus() {
  const publishedAt = lastPublished;
  const error = job?.error || (!job && checkError);
  if (error) {
    const blocked = error.kind === "config";
    return { label: blocked ? "Sin configurar" : "Error", tone: blocked ? "off" : "error",
      hint: error.message, retry: !blocked && !!job, publishedAt };
  }
  if (job?.started_at) return { label: "Actualizando", tone: "info", hint: "Preparando las fichas del catálogo.", publishedAt };
  if (job) return { label: "Pendiente", tone: "warn", hint: "Agrupando cambios para publicar.", publishedAt };
  if (manifest) return { label: "Actualizado", tone: "ok", hint: "Inventario publicado verificado.", publishedAt };
  return { label: "Comprobando…", tone: "info", hint: "Consultando el catálogo publicado." };
}

export function observePublication(listener) {
  listeners.add(listener);
  listener();
  void inspectManifest().then(data => {
    if (data && job?.waitingForManifest && job.error?.kind === "config") {
      save({ ...job, started_at: Date.now(), due: Date.now(), failures: 0, error: null });
    }
  });
  return () => listeners.delete(listener);
}
