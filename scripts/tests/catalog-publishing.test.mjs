import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { publishPhotos, versionReels } from "../lib/catalog-media.mjs";
import { emptyManifest, validateManifest } from "../lib/catalog-manifest.mjs";
import { createCatalogHandler } from "../../supabase/functions/publicar-catalogo/handler.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const bucket = "https://fodwjfiyfmscklqsqrip.supabase.co/storage/v1/object/public/product-images/";
const fixture = () => ({
  products: [1, 2, 3].map(n => ({ id: `00000000-0000-4000-8000-00000000000${n}`, name: `Creatina ${n}`,
    brand: "Marca", price: 20, is_active: true, category_id: "family" })),
  categories: [{ id: "family", name: "Creatinas", is_active: true }],
});

async function sandbox(t) {
  const dir = await mkdtemp(join(tmpdir(), "javy-catalog-test-"));
  t.after(async () => {
    if (!resolve(dir).startsWith(resolve(tmpdir()) + sep) || !dir.split(sep).pop().startsWith("javy-catalog-test-")) {
      throw new Error("Ruta temporal inválida.");
    }
    await rm(dir, { recursive: true, force: true });
  });
  return dir;
}

async function generate(dir, data, previous = emptyManifest(), name = "site") {
  const input = join(dir, `${name}.input.json`);
  const prior = join(dir, `${name}.previous.json`);
  const output = join(dir, name);
  await writeFile(input, JSON.stringify(data));
  await writeFile(prior, JSON.stringify(previous));
  const run = spawnSync(process.execPath, [join(ROOT, "scripts/generate-pages.mjs"),
    "--input", input, "--previous", prior, "--output", output], { encoding: "utf8" });
  return { run, output, manifest: run.status === 0
    ? JSON.parse(await readFile(join(output, "catalogo-manifest.json"), "utf8")) : null };
}

test("mismos datos conservan contenido y fechas, incluso con fechas previas de otro día", async t => {
  const dir = await sandbox(t);
  const first = await generate(dir, fixture());
  assert.equal(first.run.status, 0, first.run.stderr);
  const previous = first.manifest;
  assert.ok(Number.isFinite(Date.parse(previous.published_at)));
  for (const entry of Object.values(previous.files)) entry.lastmod = "2025-01-02";
  const second = await generate(dir, fixture(), previous, "second");
  assert.equal(second.run.status, 0, second.run.stderr);
  assert.ok(Object.values(second.manifest.files).every(entry => entry.lastmod === "2025-01-02"));
  const third = await generate(dir, fixture(), second.manifest, "third");
  assert.deepEqual(third.manifest, second.manifest);
});

test("renombrar y desactivar conserva rutas y una categoría vacía", async t => {
  const dir = await sandbox(t);
  const data = fixture();
  const first = await generate(dir, data);
  const product = data.products[0];
  const original = first.manifest.products[product.id].slug;
  product.name = "Nombre nuevo";
  data.categories[0].name = "Familia renombrada";
  const renamed = await generate(dir, data, first.manifest, "renamed");
  assert.equal(renamed.manifest.products[product.id].slug, original);
  assert.equal(renamed.manifest.categories.family.slug, first.manifest.categories.family.slug);
  data.products.forEach(row => { row.is_active = false; });
  const retired = await generate(dir, data, renamed.manifest, "retired");
  assert.equal(retired.run.status, 0, retired.run.stderr);
  const html = await readFile(join(retired.output, "producto", original, "index.html"), "utf8");
  assert.match(html, /Producto no disponible/);
  assert.match(html, /data-catalog-state="retired"/);
  assert.doesNotMatch(html, /prod-price|data-add-cta|product-page\.js/);
  const category = await readFile(join(retired.output, "categoria", retired.manifest.categories.family.slug, "index.html"), "utf8");
  assert.match(category, /no tiene productos disponibles/);
});

test("reserva direcciones anteriores ante colisiones y conserva archivos ajenos", async t => {
  const dir = await sandbox(t);
  const data = fixture();
  const first = await generate(dir, data);
  const oldSlug = first.manifest.products[data.products[0].id].slug;
  data.products[0].is_active = false;
  data.products.push({ ...data.products[0], id: "00000000-0000-4000-8000-000000000099", is_active: true });
  const output = join(dir, "next");
  await mkdir(join(output, "producto/source"), { recursive: true });
  await writeFile(join(output, "producto/source/custom.js"), "preservar");
  const next = await generate(dir, data, first.manifest, "next");
  assert.equal(next.run.status, 0, next.run.stderr);
  assert.notEqual(next.manifest.products[data.products[3].id].slug, oldSlug);
  assert.equal(await readFile(join(output, "producto/source/custom.js"), "utf8"), "preservar");
});

test("datos vacíos e inventarios con rutas inseguras se rechazan antes de escribir", async t => {
  const dir = await sandbox(t);
  const result = await generate(dir, { products: [], categories: [] });
  assert.notEqual(result.run.status, 0);
  const first = await generate(dir, fixture(), emptyManifest(), "first");
  const missingCategories = await generate(dir, { ...fixture(), categories: [] }, first.manifest, "missing");
  assert.notEqual(missingCategories.run.status, 0);
  const invalid = emptyManifest();
  invalid.products.x = { slug: "../js" };
  assert.throws(() => validateManifest(invalid), /ruta inválida/);
});

const USER = "00000000-0000-4000-8000-000000000001";
const REQUEST = "00000000-0000-4000-8000-000000000002";
function handler(role, calls, { existing = false, completed = false } = {}) {
  return createCatalogHandler({ env: key => ({ SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_ANON_KEY: "public", CATALOG_GITHUB_TOKEN: "server-secret" })[key],
  fetch: async (url, options = {}) => {
    calls.push({ url, method: options.method || "GET", body: options.body });
    let body;
    if (url.includes("/auth/v1/user")) body = { id: USER };
    else if (url.includes("/rest/v1/admin_profiles")) body = [{ role, is_active: true }];
    else if (url.endsWith("/dispatches")) body = { workflow_run_id: 12 };
    else if (url.includes("/runs?")) body = { workflow_runs: existing
      ? [{ id: 12, display_title: `Catálogo · ${REQUEST}` }] : [] };
    else if (url.includes("/runs/12/jobs")) body = { jobs: [{ name: "deploy", conclusion: "skipped" }] };
    else if (url.endsWith("/runs/12")) body = { id: 12, workflow_id: 5, head_branch: "main",
      display_title: `Catálogo · ${REQUEST}`, status: completed ? "completed" : "queued",
      conclusion: completed ? "success" : null };
    else body = { id: 5, state: "active" };
    return Response.json(body);
  } });
}

test("el servidor rechaza lectores y solo consulta Supabase", async () => {
  const calls = [];
  const request = new Request("https://function.test", { method: "POST", headers: { Authorization: "Bearer session" },
    body: JSON.stringify({ action: "start", request_id: REQUEST, product_id: USER }) });
  const result = await handler("viewer", calls)(request);
  assert.equal(result.status, 403);
  assert.ok(calls.every(call => call.method === "GET" && call.url.startsWith("https://example.supabase.co/")));
});

test("un editor inicia exclusivamente el workflow fijo en main, sin escrituras Supabase", async () => {
  const calls = [];
  const result = await handler("editor", calls)(new Request("https://function.test", { method: "POST",
    headers: { Authorization: "Bearer session" }, body: JSON.stringify({ action: "start", request_id: REQUEST,
      product_id: USER, ref: "dev", repository: "other/repo" }) }));
  assert.equal(result.status, 200);
  assert.equal((await result.json()).run_id, "12");
  assert.ok(calls.filter(call => call.url.includes("supabase.co")).every(call => call.method === "GET"));
  const dispatch = calls.find(call => call.method === "POST");
  assert.equal(JSON.parse(dispatch.body).ref, "main");
  assert.match(dispatch.url, /cbazan-dev\/javysuplementos\/actions\/workflows\/regenerar-catalogo.yml\/dispatches$/);
});

test("una solicitud sin sesión no hace ninguna petición externa", async () => {
  const calls = [];
  const result = await handler("admin", calls)(new Request("https://function.test", {
    method: "POST", body: JSON.stringify({ action: "start", request_id: REQUEST }),
  }));
  assert.equal(result.status, 401);
  assert.equal(calls.length, 0);
});

test("reconcilia una respuesta perdida sin repetir el despliegue y reconoce contenido sin cambios", async () => {
  const calls = [];
  const result = await handler("admin", calls, { existing: true, completed: true })(new Request("https://function.test", {
    method: "POST", headers: { Authorization: "Bearer session" },
    body: JSON.stringify({ action: "start", request_id: REQUEST, product_id: USER }),
  }));
  assert.equal(result.status, 200);
  const state = await result.json();
  assert.equal(state.run_id, "12");
  assert.equal(state.unchanged, true);
  assert.ok(calls.every(call => call.method === "GET"));
});

test("el paquete completo se construye fuera de las fuentes con datos ficticios", async t => {
  const dir = await sandbox(t);
  const input = join(dir, "input.json");
  const previous = join(dir, "previous.json");
  const output = join(dir, "package");
  await writeFile(input, JSON.stringify(fixture()));
  await writeFile(previous, JSON.stringify(emptyManifest()));
  const run = spawnSync(process.execPath, [join(ROOT, "scripts/build-site.mjs"), "--input", input,
    "--previous", previous, "--output", output], { encoding: "utf8" });
  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.match(await readFile(join(output, "index.html"), "utf8"), /Javy/);
  for (const asset of ["delivery/picker.js", "delivery/zones.js"]) {
    assert.ok((await readFile(join(output, asset))).length, asset);
  }
  assert.match(await readFile(join(output, "js/product-page.js"), "utf8"), /initProductPage/);
  const manifest = validateManifest(JSON.parse(await readFile(join(output, "catalogo-manifest.json"), "utf8")));
  assert.equal(Object.keys(manifest.products).length, 3);
  const pages = ["index.html", "catalogo/index.html", "contacto.html", "product-page.html", "testimonios.html"];
  for (const [folder, items] of [["producto", manifest.products], ["categoria", manifest.categories]]) {
    for (const { slug } of Object.values(items)) pages.push(`${folder}/${slug}/index.html`);
  }
  const version = /<script src="\/js\/mantenimiento\.js\?v=([^"]+)"><\/script>/;
  const homeVersion = (await readFile(join(output, "index.html"), "utf8")).match(version)?.[1];
  assert.ok(homeVersion);
  for (const page of pages) {
    const html = await readFile(join(output, page), "utf8");
    assert.equal(html.match(version)?.[1], homeVersion, page);
  }
  await assert.rejects(readFile(join(output, "supabase/schema.sql")), /ENOENT/);
});

test("la publicación reutiliza copias verificadas y se detiene si falla una foto nueva", async t => {
  const dir = await sandbox(t);
  const original = bucket + "primera.webp";
  const photo = await readFile(join(ROOT, "assets/reels/liv-52.webp"));
  const products = [{ image_url: original }, { imagen_url: original }];
  const requests = [];
  const request = async url => {
    requests.push(url);
    return new Response(photo);
  };
  const first = await publishPhotos(products, dir, {}, request);
  assert.deepEqual(requests, [original]);
  assert.deepEqual(await readFile(join(dir, first[original])), photo);
  requests.length = 0;
  const second = await publishPhotos(products, dir, first, request);
  assert.deepEqual(second, first);
  assert.deepEqual(requests, ["https://javysuplementos.com" + first[original]]);
  await assert.rejects(publishPhotos([{ image_url: bucket + "nueva.webp" }], dir, first,
    async () => new Response(null, { status: 402 })), /HTTP 402/);
  await assert.rejects(publishPhotos(products, dir, first,
    async () => new Response(photo.subarray(0, 60))), /incompleta/);
});

test("la tienda muestra la foto nueva al guardar y la copia exacta después de publicar", async () => {
  const original = bucket + "primera.webp";
  const replacement = bucket + "nueva.webp";
  const oldCopy = "/img/catalogo/anterior.webp";
  const newCopy = "/img/catalogo/nueva.webp";
  const row = { ...fixture().products[0], image_url: original };
  const catalog = { products: [row], photos: { [original]: oldCopy }, categories: [] };
  const context = vm.createContext({ window: { JAVY_PUBLISHED_CATALOG: catalog } });
  vm.runInContext(await readFile(join(ROOT, "js/db.js"), "utf8"), context);
  const db = context.window.catalogDb;
  assert.equal((await db.getProductsWithFlavors())[0].image, oldCopy);
  const query = { select: () => query, eq: () => query, order: async () => ({ data: [row] }) };
  context.supabaseClient = { from: () => query };
  const current = async () => (await db.getProductsWithFlavors({ cache: false }))[0];
  row.image_url = replacement;
  assert.equal((await current()).image, replacement);
  assert.equal(db.getCachedImage(row.id, original), replacement);
  catalog.photos[replacement] = newCopy;
  assert.equal((await current()).image, newCopy);
  assert.equal((await current()).stored_image_url, replacement);
  assert.equal(db.normalizeProductFromDb(row).image, replacement);
});

test("los videos y las portadas se versionan sin precargar el MP4", async () => {
  const html = await versionReels(await readFile(join(ROOT, "index.html"), "utf8"), ROOT);
  assert.equal(html.match(/data-src="\/assets\/reels\/.*?\.mp4\?v=/g)?.length, 4);
  assert.equal(html.match(/poster="\/assets\/reels\/.*?\.webp\?v=/g)?.length, 4);
  assert.doesNotMatch(html, /<video[^>]*\ssrc=/);
});
