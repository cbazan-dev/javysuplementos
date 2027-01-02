// Tarifario JKRSY. El sector elegido determina la tarifa de entrega.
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
