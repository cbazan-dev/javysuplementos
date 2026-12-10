/* Rangos públicos de presentación. Solo se usa la medida declarada: nunca
   se calcula el peso a partir de las servidas ni del nombre comercial. */
(() => {
  const groups = [
    { id: "lb", title: "Peso (lb)", options: [
      { value: "lb-hasta-3", label: "Hasta 3 lb", max: 3 },
      { value: "lb-3-10", label: "Más de 3 hasta 10 lb", max: 10 },
      { value: "lb-mas-10", label: "Más de 10 lb", max: Infinity },
    ] },
    { id: "g", title: "Peso (g)", options: [
      { value: "g-hasta-300", label: "Hasta 300 g", max: 300 },
      { value: "g-300-600", label: "Más de 300 hasta 600 g", max: 600 },
      { value: "g-mas-600", label: "Más de 600 g", max: Infinity },
    ] },
    { id: "units", title: "Cápsulas y tabletas", options: [
      { value: "unidades-hasta-60", label: "Hasta 60 unidades", max: 60 },
      { value: "unidades-60-120", label: "Más de 60 hasta 120 unidades", max: 120 },
      { value: "unidades-mas-120", label: "Más de 120 unidades", max: Infinity },
    ] },
    { id: "servings", title: "Servidas", options: [
      { value: "servidas-hasta-30", label: "Hasta 30 servidas", max: 30 },
      { value: "servidas-30-60", label: "Más de 30 hasta 60 servidas", max: 60 },
      { value: "servidas-mas-60", label: "Más de 60 servidas", max: Infinity },
    ] },
    { id: "ml", title: "Contenido (ml)", options: [
      { value: "ml-hasta-500", label: "Hasta 500 ml", max: 500 },
      { value: "ml-500-1000", label: "Más de 500 hasta 1000 ml", max: 1000 },
      { value: "ml-mas-1000", label: "Más de 1000 ml", max: Infinity },
    ] },
  ];
  const unknownSize = { value: "presentacion-no-especificada", label: "Presentación no especificada" };
  const normalize = (value) => String(value || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

  function measure(presentation) {
    const text = normalize(presentation);
    // Paquetes múltiples y rangos son ambiguos: no se asume un peso total.
    if (/\d\s*(?:x|×)\s*\d|\d\s*[-–]\s*\d/.test(text)) return null;
    const matches = [...text.matchAll(/(?:^|[^\w.,])(\d+(?:[.,]\d+)?)\s*(kg|kilogramos?|lbs?|libras?|gramos?|gr|g|capsulas?|caps?|tabletas?|tabs?|servidas?|servings?|serv|srv|ml|litros?|l)(?![a-z])/g)];
    // Si también hay servidas, el peso declarado tiene prioridad.
    const match = matches.find((item) => /^(kg|kilogramo|lb|libra|g)/.test(item[2])) || matches[0];
    if (!match) return null;
    let amount = Number(match[1].replace(",", "."));
    if (!Number.isFinite(amount) || amount <= 0) return null;
    const unit = match[2];
    let kind;
    if (/^(lb|libra)/.test(unit)) kind = "lb";
    else if (/^(kg|kilogramo)/.test(unit)) { kind = "g"; amount *= 1000; }
    else if (/^(g|gr)/.test(unit)) kind = "g";
    else if (/^(cap|tab)/.test(unit)) kind = "units";
    else if (/^(s)/.test(unit)) kind = "servings";
    else { kind = "ml"; if (unit !== "ml") amount *= 1000; }
    return { kind, amount };
  }

  function bucket(presentation, protein = false) {
    const parsed = measure(presentation);
    if (protein && (!parsed || !["lb", "g"].includes(parsed.kind))) return null;
    if (!parsed) return unknownSize.value;
    let { kind, amount } = parsed;
    if (protein && kind === "g") { kind = "lb"; amount /= 453.59237; }
    if (!protein && kind === "lb") { kind = "g"; amount *= 453.59237; }
    return groups.find((group) => group.id === kind).options.find((option) => amount <= option.max).value;
  }

  function definitions(protein = false) {
    if (protein) return [groups[0]];
    return [...groups.filter((group) => group.id !== "lb"), {
      id: "unknown", title: "Presentación", options: [unknownSize],
    }];
  }

  function label(value) {
    return [...groups.flatMap((group) => group.options), unknownSize]
      .find((option) => option.value === value)?.label;
  }

  window.javyCatalogSizes = { bucket, definitions, label };
})();
