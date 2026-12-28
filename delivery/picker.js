import { bySector, limits, sectors } from "./zones.js";

let zones;
function loadZones() {
  zones ??= fetch(new URL("zonas.json", import.meta.url))
    .then(response => {
      if (!response.ok) throw new Error("zonas.json");
      return response.json();
    })
    .catch(() => {
      zones = null;
      return null;
    });
  return zones;
}

export function mount(root, update) {
  root.innerHTML = `
    <label for="quoteZone">Zona de entrega</label>
    <select id="quoteZone">
      <option value="">Selecciona tu sector</option>
    </select>
    <div class="delivery-status" role="status">
      <div class="delivery-card" hidden>
        <div class="delivery-card__route">
          <span class="delivery-card__pin" data-javy-icon="map-pin" aria-hidden="true"></span>
          <div class="delivery-card__zone">
            <strong data-zone-name></strong>
            <span data-zone-limit hidden></span>
          </div>
          <div class="delivery-card__fee">
            <span>Delivery</span>
            <strong data-zone-fee></strong>
          </div>
        </div>
        <div class="delivery-card__total">
          <span>Total estimado</span>
          <strong data-zone-total></strong>
        </div>
      </div>
    </div>
    <section class="delivery-location" aria-labelledby="quoteLocationLabel" hidden>
      <h4 id="quoteLocationLabel">Punto de entrega <span>(opcional)</span></h4>
      <div class="delivery-actions">
        <button type="button" data-gps>Usar mi ubicación</button>
        <button type="button" data-map aria-expanded="false" aria-controls="quoteMap">Elegir en el mapa</button>
      </div>
      <div id="quoteMap" hidden></div>
      <p data-location-status role="status"></p>
      <button type="button" class="delivery-remove-point" data-remove-point hidden>Quitar punto</button>
    </section>`;

  const zone = root.querySelector("#quoteZone");
  for (const name of sectors) {
    const { price } = bySector(name);
    const label = limits[name] ? name + " (" + limits[name] + ")" : name;
    zone.add(new Option(label + " — $" + price.toFixed(2), name));
  }

  window.javyDropdown?.enhance(zone);
  window.javyIcons?.enhance(root);

  const locationSection = root.querySelector(".delivery-location");
  const gps = root.querySelector("[data-gps]");
  const toggle = root.querySelector("[data-map]");
  const mapBox = root.querySelector("#quoteMap");
  const notice = root.querySelector("[data-location-status]");
  const remove = root.querySelector("[data-remove-point]");
  let point;
  let request = 0;

  function updateQuote() {
    const destination = bySector(zone.value);
    locationSection.hidden = destination.status !== "covered";
    update({ ...destination, limit: limits[destination.name], point });
  }

  function closeMap() {
    request++;
    mapBox.replaceChildren();
    mapBox.hidden = true;
    gps.disabled = false;
    toggle.textContent = point ? "Mover punto" : "Elegir en el mapa";
    toggle.setAttribute("aria-expanded", "false");
  }

  function savePoint(selected) {
    point = selected;
    closeMap();
    remove.hidden = !point;
    notice.textContent = point ? "Punto guardado. El enlace se incluirá en WhatsApp." : "";
    updateQuote();
  }

  async function openMap(center) {
    closeMap();
    const id = request;
    let region;
    if (!center) region = (await loadZones())?.[zone.value];
    if (id !== request || !root.isConnected) return;

    const frame = document.createElement("iframe");
    frame.title = "Mapa del punto de entrega";
    frame.addEventListener("load", () => {
      if (!frame.isConnected) return;
      if (!frame.contentWindow.showDeliveryMap) {
        closeMap();
        notice.textContent = "Mapa no disponible. Puedes indicar la dirección y las referencias.";
        return;
      }
      frame.contentWindow.showDeliveryMap(region, center, selected => {
        savePoint(selected);
        toggle.focus({ preventScroll: true });
      });
      frame.scrollIntoView({ block: "nearest" });
    });
    frame.src = "/delivery/mapa.html";
    mapBox.replaceChildren(frame);
    mapBox.hidden = false;
    toggle.textContent = "Cerrar mapa";
    toggle.setAttribute("aria-expanded", "true");
  }

  zone.addEventListener("change", () => {
    closeMap();
    notice.textContent = point ? "Punto guardado. El enlace se incluirá en WhatsApp." : "";
    updateQuote();
  });

  toggle.addEventListener("click", () => {
    if (!mapBox.hidden) {
      closeMap();
      notice.textContent = point ? "Punto guardado. El enlace se incluirá en WhatsApp." : "";
      return;
    }
    notice.textContent = "";
    openMap(point);
  });

  gps.addEventListener("click", () => {
    closeMap();
    const id = request;
    gps.disabled = true;
    notice.textContent = "Buscando tu ubicación…";
    function fallback() {
      if (id !== request || !root.isConnected) return;
      gps.disabled = false;
      notice.textContent = "No pudimos usar el GPS. Puedes marcar el punto en el mapa.";
    }
    if (!navigator.geolocation) return fallback();
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (id !== request || !root.isConnected) return;
      notice.textContent = "Revisa y confirma el punto en el mapa.";
      openMap([coords.latitude, coords.longitude]);
    }, fallback, { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 });
  });

  remove.addEventListener("click", () => {
    savePoint(undefined);
    toggle.focus({ preventScroll: true });
  });
}
