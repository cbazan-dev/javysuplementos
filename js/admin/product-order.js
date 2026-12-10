// Orden visual del admin: nunca modifica el arreglo original del catálogo.
const names = new Intl.Collator("es", { sensitivity: "base", numeric: true });

export function orderProducts(products, order = "current") {
  const list = products.slice();
  if (order === "name-asc" || order === "name-desc") {
    const direction = order === "name-desc" ? -1 : 1;
    list.sort((a, b) => direction * names.compare(String(a.name ?? "").trim(), String(b.name ?? "").trim()));
  }
  return list;
}
