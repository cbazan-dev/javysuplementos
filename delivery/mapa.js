window.showDeliveryMap = (region, center, select) => {
  const map = L.map("map", { attributionControl: false, minZoom: 7, maxZoom: 19 });
  L.control.attribution({ prefix: false }).addTo(map);
  const hint = document.getElementById("hint");

  const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a>',
    maxZoom: 19,
  });
  tiles.on("tileerror", () => {
    hint.textContent = "No cargaron algunas calles. Puedes indicar la dirección en el formulario.";
  });

  if (center) map.setView(center, 17);
  else if (region?.length) map.fitBounds(L.latLngBounds(region.flat(2)), { padding: [16, 16], maxZoom: 16 });
  else map.setView([9.012, -79.492], 11);
  tiles.addTo(map);

  map.on("click", ({ latlng }) => {
    map.setView(latlng, Math.max(16, map.getZoom()));
  });
  document.querySelector("button").addEventListener("click", () => {
    if (map.getZoom() < 15) {
      map.setZoom(16);
      hint.textContent = "Ajusta el punto antes de confirmar.";
      return;
    }
    const { lat, lng } = map.wrapLatLng(map.getCenter());
    select([lat, lng]);
  });
};
