import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../../js/admin/publishing.js", import.meta.url));
const USER = "00000000-0000-4000-8000-000000000001";
const PRODUCT = "00000000-0000-4000-8000-000000000002";
const SITE = "https://javysuplementos.com";
const DIRECT = SITE + "/product-page.html?id=" + PRODUCT;
const KEY = "javy:catalog-publication";
const HASH = "a".repeat(64);

async function setup(t, stored = new Map(), canWrite = true) {
  const prior = { window: globalThis.window, localStorage: globalThis.localStorage, fetch: globalThis.fetch };
  t.after(() => Object.assign(globalThis, prior));
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 1_800_000_000_000 });
  const fixture = {
    requests: [], reads: 0, http: 200,
    result: { run_id: "12", status: "completed", conclusion: "success" },
    manifest: { version: 1, site: SITE, publication_id: "13", published_at: "2026-12-09T12:00:00Z",
      products: { [PRODUCT]: { slug: "creatina", state: "active" } },
      files: { "/producto/creatina/": { hash: HASH } } },
    html: '<link href="' + SITE + '/producto/creatina/"><meta name="catalog-content-hash" content="' +
      HASH + '"><main data-product-id="' + PRODUCT + '">',
  };
  globalThis.localStorage = { setItem: (k, v) => stored.set(k, v),
    getItem: k => stored.get(k), removeItem: k => stored.delete(k) };
  globalThis.fetch = async url => {
    if (url.startsWith("/producto/")) return new Response(fixture.html);
    assert.match(url, /^\/catalogo-manifest\.json\?check=/);
    fixture.reads++;
    return Response.json(fixture.manifest, { status: fixture.http });
  };
  globalThis.window = { addEventListener() {}, supabaseClient: { functions: {
    async invoke(name, { body }) {
      assert.equal(name, "publicar-catalogo");
      fixture.requests.push(body);
      return { data: fixture.result };
    },
  } } };
  const panel = await import("data:text/javascript;base64," + source.toString("base64") + "#" + crypto.randomUUID());
  panel.resumeCatalogPublication(USER, canWrite);
  async function tick(ms) {
    t.mock.timers.tick(ms);
    await new Promise(resolve => setImmediate(resolve));
  }
  return { fixture, panel, stored, tick };
}

test("un 404 no crea avisos, no despacha ni vuelve a intentarlo al entrar otros días", async t => {
  const stored = new Map([[KEY, JSON.stringify({ request_id: USER, product_id: PRODUCT })]]);
  const { panel, fixture, tick } = await setup(t, stored);
  assert.equal(stored.size, 0);
  fixture.http = 404;
  panel.publishSavedProduct(PRODUCT);
  assert.equal(await panel.productLink(PRODUCT), DIRECT);
  await tick(30_000);
  assert.equal(panel.publicationStatus().label, "Sin configurar");
  assert.equal(panel.publicationStatus().retry, false);
  panel.retryPublication();
  await tick(86_400_000);
  assert.equal(fixture.reads, 1);
  assert.equal(fixture.requests.length, 0);
  const reloaded = await import("data:text/javascript;base64," + source.toString("base64") + "#reload");
  reloaded.resumeCatalogPublication(USER, true);
  await tick(86_400_000);
  assert.equal(fixture.reads, 1);
  assert.equal(reloaded.publicationStatus().label, "Sin configurar");
  fixture.http = 200;
  const unsubscribe = reloaded.observePublication(() => {});
  await tick(0);
  await tick(0);
  assert.equal(fixture.requests.length, 1);
  assert.equal(reloaded.publicationStatus().label, "Actualizado");
  unsubscribe();
});

test("agrupa los cambios de 30 segundos y verifica una publicación posterior", async t => {
  const { panel, fixture, stored, tick } = await setup(t);
  panel.publishSavedProduct(PRODUCT);
  await tick(20_000);
  panel.publishCatalog();
  panel.publishSavedProduct(PRODUCT);
  await tick(9999);
  assert.equal(panel.publicationStatus().label, "Pendiente");
  assert.equal(fixture.requests.length, 0);
  await tick(1);
  assert.equal(fixture.requests.length, 1);
  assert.equal(fixture.requests[0].product_id, "");
  assert.equal(stored.size, 0);
  assert.equal(panel.publicationStatus().publishedAt, fixture.manifest.published_at);
  assert.equal(await panel.productLink(PRODUCT), SITE + "/producto/creatina/");
  fixture.html = "Ficha desactualizada";
  assert.equal(await panel.productLink(PRODUCT), DIRECT);
});

test("un cambio durante la publicación queda en otro lote y el seguimiento solo consulta", async t => {
  const { panel, fixture, tick } = await setup(t);
  fixture.result = { status: "queued", run_id: null };
  panel.publishSavedProduct(PRODUCT);
  await tick(30_000);
  assert.equal(panel.publicationStatus().label, "Actualizando");
  panel.publishCatalog();
  fixture.result = { run_id: "12", status: "completed", conclusion: "success" };
  await tick(15_000);
  assert.equal(panel.publicationStatus().label, "Pendiente");
  await tick(15_000);
  assert.deepEqual(fixture.requests.map(r => r.action), ["start", "status", "start"]);
  assert.equal(fixture.requests[0].request_id, fixture.requests[1].request_id);
  assert.notEqual(fixture.requests[1].request_id, fixture.requests[2].request_id);
});

test("el reintento manual tras un fallo de GitHub crea otra solicitud sin tocar productos", async t => {
  const { panel, fixture, tick } = await setup(t);
  fixture.result.conclusion = "failure";
  panel.publishSavedProduct(PRODUCT);
  await tick(30_000);
  assert.equal(panel.publicationStatus().retry, true);
  fixture.result.conclusion = "success";
  panel.retryPublication();
  panel.retryPublication();
  await tick(0);
  assert.equal(fixture.requests.length, 2);
  assert.notEqual(fixture.requests[0].request_id, fixture.requests[1].request_id);
  assert.equal(panel.publicationStatus().label, "Actualizado");
});

test("limita fallos transitorios y conserva la referencia para reconciliar", async t => {
  const { panel, fixture, tick } = await setup(t);
  fixture.http = 502;
  panel.publishSavedProduct(PRODUCT);
  for (const delay of [30_000, 10_000, 30_000, 60_000, 90_000]) await tick(delay);
  assert.equal(fixture.reads, 4);
  assert.equal(panel.publicationStatus().label, "Error");
  fixture.http = 200;
  panel.retryPublication();
  await tick(0);
  assert.equal(panel.publicationStatus().label, "Actualizado");
  assert.equal(fixture.requests.length, 1);
});

test("recupera el lote al abrir y conserva el plazo original de una ejecución", async t => {
  const jobKey = KEY + ":v2:" + USER;
  const stored = new Map([[jobKey, JSON.stringify({ request_id: USER, product_id: PRODUCT, failures: 0,
    due: 1_799_999_999_999, started_at: 1_799_999_099_999, run_id: "12" })]]);
  const { panel, fixture, tick } = await setup(t, stored);
  await tick(0);
  assert.equal(fixture.requests.length, 0);
  assert.equal(panel.publicationStatus().label, "Error");
  panel.retryPublication();
  await tick(0);
  assert.equal(fixture.requests[0].action, "status");
  assert.equal(fixture.requests[0].run_id, "12");
  assert.equal(stored.size, 0);
});

test("un lector no publica ni reanuda una solicitud", async t => {
  const { panel, fixture, tick } = await setup(t, new Map(), false);
  panel.publishCatalog();
  await tick(30_000);
  assert.equal(fixture.requests.length, 0);
  assert.equal(fixture.reads, 0);
});

test("una pausa de GitHub detiene los intentos hasta que llega un nuevo cambio", async t => {
  const { panel, fixture, tick } = await setup(t);
  const success = fixture.result;
  fixture.result = { error: "La publicación está pausada en GitHub." };
  panel.publishCatalog();
  await tick(30_000);
  assert.equal(panel.publicationStatus().label, "Sin configurar");
  panel.publishCatalog();
  panel.retryPublication();
  await tick(90_000);
  assert.equal(fixture.requests.length, 1);
  fixture.result = success;
  panel.publishCatalog();
  await tick(30_000);
  assert.equal(fixture.requests.length, 2);
  assert.equal(panel.publicationStatus().label, "Actualizado");
});

test("un lote pendiente se recupera en otra pestaña sin duplicar el envío", async t => {
  const { panel, fixture, tick } = await setup(t);
  panel.publishSavedProduct(PRODUCT);
  await tick(10_000);
  const second = await import("data:text/javascript;base64," + source.toString("base64") + "#second");
  second.resumeCatalogPublication(USER, true);
  assert.equal(second.publicationStatus().label, "Pendiente");
  await tick(19_999);
  assert.equal(fixture.requests.length, 0);
  await tick(1);
  assert.equal(fixture.requests.length, 1);
});

test("una ficha con huella incorrecta sigue pendiente sin enviar otra ejecución", async t => {
  const { panel, fixture, tick } = await setup(t);
  const html = fixture.html;
  fixture.html = "Versión anterior";
  panel.publishSavedProduct(PRODUCT);
  await tick(30_000);
  assert.equal(panel.publicationStatus().label, "Actualizando");
  fixture.html = html;
  await tick(15_000);
  assert.equal(fixture.requests.length, 1);
  assert.equal(panel.publicationStatus().label, "Actualizado");
});
