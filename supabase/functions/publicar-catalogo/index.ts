import { createCatalogHandler } from "./handler.mjs";

Deno.serve(createCatalogHandler({ env: (name: string) => Deno.env.get(name) }));
