import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";

export const MANIFEST_FILE = "catalogo-manifest.json";
export const SITE = "https://javysuplementos.com";

export function contentHash(value) {
  return createHash("sha256").update(value).digest("hex");
}

export function emptyManifest() {
  return { version: 1, site: SITE, products: {}, categories: {}, files: {} };
}

export function validateManifest(manifest) {
  if (manifest?.version !== 1 || manifest.site !== SITE) {
    throw new Error("El inventario no corresponde a este sitio o a esta versión.");
  }
  for (const group of ["products", "categories"]) {
    if (!manifest[group] || Array.isArray(manifest[group]) || typeof manifest[group] !== "object") {
      throw new Error(`Inventario inválido: ${group}.`);
    }
    const taken = new Set();
    for (const entry of Object.values(manifest[group])) {
      if (!entry || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(entry.slug) || taken.has(entry.slug)) {
        throw new Error(`El inventario contiene una ruta inválida o repetida en ${group}.`);
      }
      taken.add(entry.slug);
    }
  }
  if (!manifest.files || typeof manifest.files !== "object" || Array.isArray(manifest.files)) {
    throw new Error("El inventario no contiene las huellas de los archivos.");
  }
  for (const [path, entry] of Object.entries(manifest.files)) {
    if (!/^\/(?:producto\/[a-z0-9-]+\/|categoria\/[a-z0-9-]+\/|catalogo\/|contacto\.html|)$/.test(path)
      || !/^[a-f0-9]{64}$/.test(entry?.hash) || !/^\d{4}-\d{2}-\d{2}$/.test(entry?.lastmod)) {
      throw new Error("El inventario contiene una huella o fecha inválida.");
    }
  }
  return manifest;
}

export function assignRoutes(rows, previous, makeSlug) {
  const routes = new Map(Object.entries(previous).map(([id, item]) => [id, item.slug]));
  const taken = new Set(routes.values());
  for (const row of [...rows].sort((a, b) => String(a.id).localeCompare(String(b.id)))) {
    const id = String(row.id);
    if (routes.has(id)) continue;
    const base = makeSlug(row);
    let slug = base;
    if (taken.has(slug)) slug = `${base}-${contentHash(id).slice(0, 8)}`;
    let suffix = 1;
    while (taken.has(slug)) slug = `${base}-${contentHash(id).slice(0, 8)}-${suffix++}`;
    taken.add(slug);
    routes.set(id, slug);
  }
  return routes;
}

function decodeText(value) {
  return String(value || "").replace(/&amp;/g, "&").replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
}

// El primer despliegue parte de los archivos existentes, sin consultar ni
// modificar la base. Las publicaciones posteriores usan el inventario público.
export async function bootstrapManifest(root) {
  const manifest = emptyManifest();
  let sitemap = "";
  let aliases = {};
  try { sitemap = await readFile(join(root, "sitemap.xml"), "utf8"); } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  try {
    const script = await readFile(join(root, "js/product-urls.js"), "utf8");
    const match = script.match(/window\.JAVY_PRODUCT_SLUGS\s*=\s*({[\s\S]*?});/);
    if (match) aliases = JSON.parse(match[1]);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  for (const [folder, group, attribute] of [
    ["producto", "products", "data-product-id"],
    ["categoria", "categories", "data-category-id"],
  ]) {
    let entries = [];
    try { entries = await readdir(join(root, folder), { withFileTypes: true }); } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(entry.name)) continue;
      let html;
      try { html = await readFile(join(root, folder, entry.name, "index.html"), "utf8"); } catch (error) {
        if (error.code === "ENOENT") continue;
        throw error;
      }
      const id = html.match(new RegExp(`${attribute}="([^"]+)"`))?.[1];
      if (!id) continue; // Los puentes de redirección se conservan por separado.
      if (Object.hasOwn(manifest[group], id)) throw new Error(`Dos páginas representan el mismo ID: ${id}.`);
      const name = decodeText(html.match(/<h1[^>]*>([^<]+)<\/h1>/)?.[1] || entry.name);
      manifest[group][id] = {
        slug: entry.name, name, state: "active",
        aliases: Object.keys(aliases).filter(key => aliases[key] === entry.name && key !== id),
      };
      const path = `/${folder}/${entry.name}/`;
      const block = [...sitemap.matchAll(/<url>([\s\S]*?)<\/url>/g)]
        .find(match => match[1].includes(`<loc>${SITE}${path}</loc>`));
      const lastmod = block?.[1].match(/<lastmod>(\d{4}-\d{2}-\d{2})<\/lastmod>/)?.[1] || "1970-01-01";
      manifest.files[path] = { hash: contentHash(html), lastmod };
    }
  }
  return validateManifest(manifest);
}

export async function readPreviousManifest(root, explicitFile) {
  try {
    return validateManifest(JSON.parse(await readFile(explicitFile || join(root, MANIFEST_FILE), "utf8")));
  } catch (error) {
    if (error.code !== "ENOENT" || explicitFile) throw error;
    return bootstrapManifest(root);
  }
}
