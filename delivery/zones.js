// Tarifario JKRSY. Los nombres corresponden a las claves de zonas.json.
// El sector elegido determina la tarifa. El mapa usa los límites como referencia para centrar la vista.
export const rates = new Map([
  [3.5, ["Obarrio"]],
  [4, ["5 de Mayo", "Albrook", "Altos de Panamá", "Ancón", "Bella Vista", "Betania",
    "Calidonia", "Carrasquilla", "Casco Antiguo", "Chanis", "Coco del Mar", "Condado del Rey",
    "Costa del Este", "El Cangrejo", "El Dorado", "Los Andes", "Marbella", "Parque Lefevre",
    "Pueblo Nuevo", "Punta Pacífica", "Punta Paitilla", "Río Abajo", "San Francisco", "Vía Argentina"]],
  [5, ["Amador", "Brisas del Golf", "Cerro Viento", "Ciudad Radial", "Clayton", "Costa Sur",
    "Diablo", "Juan Díaz", "Los Pueblos", "Metromall", "San Antonio", "San Isidro",
    "Santa María", "Villa Lucre"]],
  [6, ["Brisas del Golf Norte", "Ciudad del Saber", "Don Bosco", "Las Acacias", "Las Mañanitas", "Pedregal",
    "Versalles", "Villa Zaita"]],
  [8, ["24 de Diciembre", "Aeropuerto Internacional de Tocumen", "La Doña", "Megamall"]],
].flatMap(([price, names]) => names.map(name => [name, price])));

export const limits = {
  "Obarrio": "solo entregas muy cercanas al Edificio Vallarino",
  "Los Andes": "hasta el mall",
  "24 de Diciembre": "hasta La Doña",
};

const excluded = ["Panamá Oeste", "Pacora", "Felipillo", "Después de La Doña"];
export const sectors = [...rates.keys()].sort((a, b) => a.localeCompare(b, "es"));

export function bySector(name) {
  if (rates.has(name)) return { status: "covered", name, price: rates.get(name) };
  if (excluded.includes(name)) return { status: "outside", name };
  return { status: "pending" };
}

// Cada zona es una lista de polígonos [contorno, ...huecos] en [latitud, longitud].
// También medimos la distancia al borde para tener en cuenta el margen del GPS.
function ringPosition([lat, lng], ring, margin) {
  let inside = false;
  const scale = 111320 * Math.cos(lat * Math.PI / 180);
  for (let i = 1; i < ring.length; i++) {
    const [ay, ax] = ring[i - 1];
    const [by, bx] = ring[i];
    if ((ay > lat) !== (by > lat) && lng < ax + (bx - ax) * (lat - ay) / (by - ay)) {
      inside = !inside;
    }
    const x = (ax - lng) * scale;
    const y = (ay - lat) * 110600;
    const dx = (bx - ax) * scale;
    const dy = (by - ay) * 110600;
    const t = Math.max(0, Math.min(1, -(x * dx + y * dy) / (dx * dx + dy * dy || 1)));
    if ((x + t * dx) ** 2 + (y + t * dy) ** 2 <= margin ** 2) return "border";
  }
  return inside;
}

export function locate(zones, point, accuracy = 0) {
  const pending = { status: "pending" };
  if (!point.every(Number.isFinite) || !Number.isFinite(accuracy) || accuracy > 150) return pending;
  let match;
  for (const [name, polygons] of Object.entries(zones)) {
    for (const polygon of polygons) {
      const rings = polygon.map(r => ringPosition(point, r, Math.max(accuracy, 12)));
      if (rings.includes("border")) return pending;
      if (!rings[0] || rings.slice(1).some(Boolean)) continue;
      if (match?.status === "outside" && excluded.includes(name)) continue;
      if (match) return pending;
      match = bySector(name);
    }
  }
  return match || pending;
}
