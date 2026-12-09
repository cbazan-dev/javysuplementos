import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const USER = "00000000-0000-4000-8000-000000000001";

test("el panel confirma una publicación posterior y reintenta sin guardar otra vez", async t => {
  const prior = { document: globalThis.document, window: globalThis.window,
    localStorage: globalThis.localStorage, fetch: globalThis.fetch };
  t.after(() => Object.assign(globalThis, prior));
  class Element {
    children = [];
    listeners = {};
    textContent = "";
    setAttribute() {}
    append(...items) { this.children.push(...items); }
    replaceChildren() { this.children = []; }
    addEventListener(name, fn) { this.listeners[name] = fn; }
  }
  const body = new Element();
  const stored = new Map();
  let invokes = 0;
  let fail = false;
  const hash = "a".repeat(64);
  globalThis.document = { body, createElement: () => new Element() };
  globalThis.localStorage = { setItem: (k, v) => stored.set(k, v),
    getItem: k => stored.get(k), removeItem: k => stored.delete(k) };
  globalThis.fetch = async url => String(url).startsWith("/producto/")
    ? new Response(`<head><link href="https://javysuplementos.com/producto/creatina/"><meta name="catalog-content-hash" content="${hash}"></head><main data-product-id="${USER}">`)
    : Response.json({ version: 1, site: "https://javysuplementos.com", publication_id: "13",
      products: { [USER]: { slug: "creatina", state: "active" } },
      files: { "/producto/creatina/": { hash } } });
  globalThis.window = { supabaseClient: { functions: { invoke: async (_, { body: request }) => {
    invokes++;
    assert.equal(request.action, "start");
    return { data: { run_id: "12", status: "completed", conclusion: fail ? "failure" : "success" } };
  } } }, catalogDb: new Proxy({}, { get: () => { throw new Error("El seguimiento no puede acceder a escrituras del catálogo"); } }) };
  const code = await readFile(join(ROOT, "js/admin/publishing.js"), "utf8");
  const module = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
  const settle = async () => { for (let i = 0; i < 8; i++) await new Promise(resolve => setImmediate(resolve)); };
  module.publishSavedProduct(USER);
  await settle();
  assert.equal(body.children[0].children[0].textContent, "Enlace listo");
  assert.equal(stored.size, 0);
  fail = true;
  module.publishSavedProduct(USER);
  await settle();
  const retry = body.children[0].children.find(node => node.textContent === "Reintentar publicación");
  assert.ok(retry);
  fail = false;
  retry.listeners.click();
  await settle();
  assert.equal(body.children[0].children[0].textContent, "Enlace listo");
  assert.equal(invokes, 3);
});
