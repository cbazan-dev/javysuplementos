import { bySector, limits, sectors } from "./zones.js";

export function mount(root, update) {
  root.innerHTML = `
    <label for="quoteZone">Zona de entrega</label>
    <select id="quoteZone">
      <option value="" disabled hidden selected>Selecciona tu sector</option>
    </select>
    <div class="consultation-field delivery-custom-sector" hidden>
      <label for="quoteCustomSector">Escribe tu sector</label>
      <input id="quoteCustomSector" type="text" placeholder="Nombre del barrio o sector" maxlength="120" disabled />
    </div>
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
    </div>`;

  const zone = root.querySelector("#quoteZone");
  const customField = root.querySelector(".delivery-custom-sector");
  const customInput = root.querySelector("#quoteCustomSector");
  zone.add(new Option("No aparece mi sector", "custom"));
  for (const name of sectors) {
    zone.add(new Option(name, name));
  }

  window.javyDropdown?.enhance(zone);
  root.querySelector(".jdd__menu")?.classList.add("delivery-zone-menu");
  window.javyIcons?.enhance(root);

  function updateQuote() {
    const destination = zone.value === "custom"
      ? { status: "custom", name: customInput.value.trim() }
      : bySector(zone.value);
    update({ ...destination, limit: destination.status === "covered" ? limits[destination.name] : undefined });
  }

  zone.addEventListener("change", () => {
    const isCustom = zone.value === "custom";
    customField.hidden = !isCustom;
    customInput.disabled = !isCustom;
    customInput.required = isCustom;
    updateQuote();
    if (isCustom) customInput.focus({ preventScroll: true });
  });
  customInput.addEventListener("input", updateQuote);
}
