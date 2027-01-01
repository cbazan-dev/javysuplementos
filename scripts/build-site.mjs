#!/usr/bin/env node
import { cp, mkdir, mkdtemp, readFile, readdir, rename, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { contentHash, MANIFEST_FILE, SITE, validateManifest } from "./lib/catalog-manifest.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
function option(name) {
  const index = process.argv.indexOf(name);
  if (index === -1) return null;
  if (!process.argv[index + 1] || process.argv[index + 1].startsWith("--")) throw new Error(`Falta ${name}.`);
  return process.argv[index + 1];
}

async function build() {
  const output = resolve(option("--output") || join(ROOT, "outputs/site"));
  const local = relative(ROOT, output);
  if (output === ROOT || ROOT.startsWith(output + sep)
    || (!local.startsWith("..") && local !== "outputs" && !local.startsWith(`outputs${sep}`))) {
    throw new Error("La salida debe estar en outputs/ o en una carpeta temporal externa al proyecto.");
  }
  try {
    await readdir(output);
    throw new Error("La carpeta de salida ya existe. Usa una carpeta nueva para conservar sus archivos.");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  await mkdir(dirname(output), { recursive: true });
  const stage = await mkdtemp(join(dirname(output), ".catalog-stage-"));
  const previousFile = option("--previous");
  const inputFile = option("--input");
  const bootstrap = process.argv.includes("--bootstrap");
  let previous = null;
  if (previousFile) {
    previous = validateManifest(JSON.parse(await readFile(previousFile, "utf8")));
  } else {
    const response = await fetch(`${SITE}/${MANIFEST_FILE}?check=${Date.now()}`, {
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(20000),
    });
    if (response.status === 404 && bootstrap) {
      console.log("Primer despliegue: se conservan las direcciones existentes en main.");
    } else {
      if (!response.ok) throw new Error("No se pudo recuperar el inventario publicado. El primer despliegue requiere --bootstrap.");
      previous = validateManifest(await response.json());
      if (!Object.keys(previous.products).length || !/^[a-f0-9]{64}$/.test(previous.content_hash || "")
        || !previous.publication_id || !previous.code_revision) {
        throw new Error("El inventario publicado está incompleto. Se conserva el sitio anterior.");
      }
    }
  }
  const folders = new Set(["css", "js", "img", "assets", "delivery", "catalogo", "producto", "categoria", "Editables"]);
  const files = new Set(["CNAME", "robots.txt", "site.webmanifest", ".nojekyll"]);
  for (const entry of await readdir(ROOT, { withFileTypes: true })) {
    if ((entry.isDirectory() && folders.has(entry.name)) || (entry.isFile() && (entry.name.endsWith(".html") || files.has(entry.name)))) {
      await cp(join(ROOT, entry.name), join(stage, entry.name), { recursive: true,
        filter: source => !["assets/videos", "assets/videos-web"]
          .includes(relative(ROOT, source).split(sep).join("/")),
      });
    }
  }
  const args = [join(ROOT, "scripts/generate-pages.mjs"), "--output", stage, "--publish-media"];
  if (previous) {
    const savedPrevious = join(dirname(stage), `${stage.split(sep).pop()}.previous.json`);
    await writeFile(savedPrevious, JSON.stringify(previous));
    args.push("--previous", savedPrevious);
  } else {
    args.push("--baseline", ROOT);
  }
  if (inputFile) args.push("--input", resolve(inputFile));
  const generated = spawnSync(process.execPath, args, { stdio: "inherit", env: process.env });
  if (generated.status !== 0) throw new Error("Falló la generación. Se conserva la publicación anterior.");
  const manifest = validateManifest(JSON.parse(await readFile(join(stage, MANIFEST_FILE), "utf8")));
  const mapVersion = contentHash(await readFile(join(stage, "js/product-urls.js"))).slice(0, 12);
  const entryPages = (await readdir(stage)).filter(name => name.endsWith(".html"));
  entryPages.push("catalogo/index.html");
  for (const name of entryPages) {
    const file = join(stage, name);
    const html = await readFile(file, "utf8");
    await writeFile(file, html.replace(/((?:\/)?js\/product-urls\.js)(?:\?v=[^"'\s>]+)?/g, `$1?v=${mapVersion}`));
  }
  for (const [group, folder] of [["products", "producto"], ["categories", "categoria"]]) {
    for (const [id, item] of Object.entries(manifest[group])) {
      const html = await readFile(join(stage, folder, item.slug, "index.html"), "utf8");
      if (!html.includes(`href="${SITE}/${folder}/${item.slug}/"`)
        || (group === "products" && !html.includes(`data-product-id="${id}"`))) {
        throw new Error(`La página ${folder}/${item.slug} no corresponde al inventario.`);
      }
      if (item.state === "retired" && !html.includes('data-catalog-state="retired"')) {
        throw new Error("Una ficha retirada conservaría acciones de cotización.");
      }
    }
  }
  await rename(stage, output);
  const changed = previous?.content_hash !== manifest.content_hash;
  if (process.env.GITHUB_OUTPUT) {
    await writeFile(process.env.GITHUB_OUTPUT, `changed=${changed}\n`, { flag: "a" });
  }
  console.log(`Paquete verificado en ${output}. Cambios de contenido: ${changed ? "sí" : "no"}.`);
}

build().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
