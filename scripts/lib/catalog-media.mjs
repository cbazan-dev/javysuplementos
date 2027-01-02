import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { contentHash, SITE } from "./catalog-manifest.mjs";

const BUCKET = "https://fodwjfiyfmscklqsqrip.supabase.co/storage/v1/object/public/product-images/";
const MAX_BYTES = 5 * 1024 * 1024;

function imageType(bytes) {
  if (bytes.length < 16 || bytes.length > MAX_BYTES) return "";
  if (bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP"
    && bytes.readUInt32LE(4) + 8 === bytes.length) return "webp";
  if (bytes.toString("hex", 0, 8) === "89504e470d0a1a0a"
    && bytes.toString("hex", bytes.length - 8) === "49454e44ae426082") return "png";
  if (bytes.toString("hex", 0, 3) === "ffd8ff" && bytes.toString("hex", bytes.length - 2) === "ffd9") return "jpg";
  return "";
}

async function download(url, request) {
  const response = await request(url, { redirect: "error", signal: AbortSignal.timeout(20000) });
  if (response.status !== 200) throw new Error(`No se pudo copiar la imagen (HTTP ${response.status}).`);
  const size = Number(response.headers.get("content-length"));
  if (size > MAX_BYTES) throw new Error("La imagen supera el límite de 5 MB.");
  const bytes = Buffer.from(await response.arrayBuffer());
  const type = imageType(bytes);
  if (!type || (size && size !== bytes.length && !response.headers.has("content-encoding"))) {
    throw new Error("La imagen está incompleta o tiene un formato inválido.");
  }
  return { bytes, path: `/img/catalogo/${contentHash(bytes)}.${type}` };
}

// El panel sube cada reemplazo con una URL nueva. Solo reutilizamos una copia
// del mismo original y comprobamos su contenido al recuperarla de Pages.
async function copyPhoto(original, previous, request) {
  const path = previous?.[original];
  if (typeof path === "string" && /^\/img\/catalogo\/[a-f0-9]{64}\.(webp|jpg|png)$/.test(path)) {
    try {
      const copy = await download(SITE + path, request);
      if (copy.path === path) return copy;
    } catch {
      // Una copia ausente o dañada se recupera desde el original.
    }
  }
  return download(original, request);
}

export async function publishPhotos(products, output, previous, request = fetch) {
  const photos = {};
  const sources = new Set(products.map(p => p.image_url || p.imagen_url).filter(url => url?.startsWith(BUCKET)));
  if (!sources.size) return photos;
  await mkdir(join(output, "img/catalogo"), { recursive: true });
  for (const original of sources) {
    if (!/^[a-zA-Z0-9_.%-]+$/.test(original.slice(BUCKET.length)) || new URL(original).href !== original) {
      throw new Error("La ruta de la foto de producto es inválida.");
    }
    const { bytes, path } = await copyPhoto(original, previous, request);
    await writeFile(join(output, path), bytes);
    photos[original] = path;
  }
  return photos;
}

// Los archivos publicados reciben una versión por contenido, incluso cuando
// solo se reemplaza un video y el HTML de la portada sigue igual.
export async function versionReels(html, root) {
  const refs = [...html.matchAll(/(?:poster|data-src)="(\/assets\/reels\/[a-z0-9-]+\.(?:webp|mp4))"/g)];
  for (const [, path] of refs) {
    const bytes = await readFile(join(root, path));
    if (path.endsWith(".webp") ? imageType(bytes) !== "webp" : bytes.toString("ascii", 4, 8) !== "ftyp") {
      throw new Error(`Archivo de video o portada inválido: ${path}`);
    }
    html = html.replace(path, `${path}?v=${contentHash(bytes).slice(0, 12)}`);
  }
  return html;
}
