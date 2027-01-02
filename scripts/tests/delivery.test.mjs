import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { bySector, rates, sectors } from "../../delivery/zones.js";

const read = path => readFile(new URL("../../" + path, import.meta.url), "utf8");
const cart = await read("js/cart.js");
const context = vm.createContext({ window: {}, document: { addEventListener() {} } });
vm.runInContext(cart, context);
const totals = (destination, quantity = 1, method = "domicilio") =>
  context.computeQuoteTotals([{ price: 45, quantity }], method, destination);

test("51 sectores con los conteos del tarifario actualizado", () => {
  assert.equal(rates.size, 51);
  for (const [price, count] of [[3.5,1], [4,24], [5,14], [6,8], [8,4]]) {
    assert.equal([...rates.values()].filter(n => n === price).length, count);
  }
});

test("el selector muestra solo nombres y comunica la tarifa después de elegir", async () => {
  const options = [];
  let change;
  let input;
  let destination;
  const select = {
    value: "",
    add(option) { options.push(option); },
    addEventListener(event, listener) { assert.equal(event, "change"); change = listener; },
  };
  const customField = { hidden: true };
  const customInput = {
    value: "", disabled: true, required: false,
    focus() {},
    addEventListener(event, listener) { assert.equal(event, "input"); input = listener; },
  };
  const root = { innerHTML: "", querySelector(selector) {
    return { "#quoteZone": select, ".delivery-custom-sector": customField, "#quoteCustomSector": customInput }[selector];
  } };
  const picker = await read("delivery/picker.js");
  const context = vm.createContext({
    bySector, sectors, limits: { "Los Andes": "hasta el mall" },
    Option: function(text, value) { this.text = text; this.value = value; },
    window: {}, root, update(value) { destination = value; },
  });
  vm.runInContext(picker.replace(/^import .*;\s*/m, "").replace("export function mount", "function mount") + "\nmount(root, update);", context);
  assert.deepEqual(options.map(option => option.text), ["No aparece mi sector", ...sectors]);
  select.value = "custom";
  change();
  assert.equal(customField.hidden, false);
  assert.equal(customInput.required, true);
  assert.equal(customInput.disabled, false);
  assert.equal(destination.status, "custom");
  assert.equal(destination.name, "");
  customInput.value = "  Mi barrio  ";
  input();
  assert.equal(destination.name, "Mi barrio");
  assert.equal(destination.price, undefined);
  assert.equal(options.find(option => option.value === "Don Bosco").text, "Don Bosco");
  select.value = "Don Bosco";
  change();
  assert.equal(destination.price, 6);
  assert.equal(destination.name, "Don Bosco");
  assert.equal(customField.hidden, true);
  assert.equal(customInput.disabled, true);
  assert.equal(customInput.required, false);
  select.value = "Los Andes";
  change();
  assert.equal(destination.limit, "hasta el mall");
  select.value = "";
  change();
  assert.equal(destination.status, "pending");
});

test("el listado contiene los 51 sectores con tarifa y excluye las zonas sin cobertura", () => {
  assert.deepEqual(new Set(sectors), new Set(rates.keys()));
  assert.equal(bySector("Brisas del Golf").price, 5);
  assert.equal(bySector("Brisas del Golf Norte").price, 6);
  assert.equal(bySector("Don Bosco").price, 6);
  assert.equal(bySector("Aeropuerto Internacional de Tocumen").price, 8);
  assert.equal(bySector("24 de Diciembre").price, 8);
  assert.equal(bySector("Los Andes").price, 4);
  for (const name of ["Pacora", "Panamá Oeste", "Felipillo", "Después de La Doña"]) {
    assert.equal(bySector(name).status, "outside");
    assert.ok(!sectors.includes(name));
  }
  assert.equal(bySector("Calle desconocida").status, "pending");
});

test("sectores excluidos o sin seleccionar no reciben envío gratis ni total cerrado", () => {
  for (const destination of [
    { status: "empty" }, bySector(""), bySector("Calle desconocida"),
    bySector("Panamá Oeste"), bySector("Pacora"), bySector("Felipillo"), bySector("Después de La Doña"),
  ]) {
    const quote = totals(destination, 5);
    assert.equal(quote.freeDelivery, false);
    assert.equal(quote.deliveryFee, null);
    assert.equal(quote.total, null);
  }
});

test("recalcula por cantidad y método y evita totales incompletos", () => {
  const zone = bySector("Villa Lucre");
  assert.equal(totals(zone).total, 50);
  assert.equal(totals(zone, 4).total, 185);
  assert.equal(totals(zone, 5).freeDelivery, true);
  assert.equal(totals(zone, 5).total, 225);
  for (const method of ["retiro", "ferguson"]) {
    assert.equal(totals(zone, 1, method).total, 45);
  }
  assert.equal(context.computeQuoteTotals([{price: 20}, {price: 0}], "domicilio", zone).total, null);
});

test("WhatsApp permite un sector escrito y bloquea sectores sin completar", () => {
  const checkout = vm.createContext({
    window: {},
    document: { addEventListener() {} },
  });
  vm.runInContext(cart, checkout);
  vm.runInContext(`
    let method = "domicilio";
    let sent = 0;
    getConsultation = () => [{ price: 45, quantity: 5 }];
    getQuoteMethod = () => method;
    getMissingQuoteFields = () => [];
    buildConsultationMessage = () => "Cotización de prueba";
    showQuoteHint = () => {};
    sendToWhatsapp = () => sent++;
  `, checkout);

  for (const status of ["empty", "pending", "outside", "loading"]) {
    checkout.destination = { status };
    assert.equal(vm.runInContext("deliveryDestination = destination; openWhatsApp(); sent", checkout), 0);
  }
  for (const name of ["", "   "]) {
    checkout.destination = { status: "custom", name };
    assert.equal(vm.runInContext("deliveryDestination = destination; openWhatsApp(); sent", checkout), 0);
  }
  checkout.destination = bySector("Villa Lucre");
  assert.equal(vm.runInContext("deliveryDestination = destination; openWhatsApp(); sent", checkout), 1);
  assert.equal(vm.runInContext('deliveryDestination = { status: "pending" }; method = "retiro"; openWhatsApp(); sent', checkout), 2);
  assert.equal(vm.runInContext('method = "ferguson"; openWhatsApp(); sent', checkout), 3);
  checkout.destination = { status: "custom", name: "Mi barrio" };
  assert.equal(vm.runInContext('method = "domicilio"; deliveryDestination = destination; openWhatsApp(); sent', checkout), 4);
});

test("un sector escrito queda con delivery pendiente incluso con cinco unidades", () => {
  for (const quantity of [1, 5]) {
    const quote = totals({ status: "custom", name: "Mi barrio" }, quantity);
    assert.equal(quote.deliveryFee, null);
    assert.equal(quote.freeDelivery, false);
    assert.equal(quote.total, null);
  }
});

test("WhatsApp incluye el sector escrito sin precio ni total de entrega inventados", () => {
  const checkout = vm.createContext({ window: {}, document: { addEventListener() {} } });
  vm.runInContext(cart, checkout);
  const message = vm.runInContext(`
    getConsultation = () => [{ name: "Creatina", price: 28, quantity: 5 }];
    getQuoteMethod = () => "domicilio";
    getPanelFieldValue = id => id === "quoteDireccion" ? "Casa 12" : "";
    deliveryDestination = { status: "custom", name: "Mi barrio" };
    buildConsultationMessage();
  `, checkout);
  assert.match(message, /Zona: Mi barrio/);
  assert.match(message, /Dirección: Casa 12/);
  assert.match(message, /Domicilio: pendiente de confirmar/);
  assert.doesNotMatch(message, /GRATIS|TOTAL ESTIMADO|TOTAL A PAGAR/);
});

test("el mensaje conserva sector, dirección escrita y costo de entrega", () => {
  const checkout = vm.createContext({ window: {}, document: { addEventListener() {} } });
  vm.runInContext(cart, checkout);
  checkout.sector = bySector("Los Andes");
  const message = vm.runInContext(`
    getConsultation = () => [{ name: "Creatina", price: 28, quantity: 1 }];
    getQuoteMethod = () => "domicilio";
    getPanelFieldValue = id => id === "quoteDireccion" ? "Casa 12, entrada principal" : "";
    deliveryDestination = { ...sector, limit: "hasta el mall" };
    buildConsultationMessage();
  `, checkout);
  assert.match(message, /Zona: Los Andes \(hasta el mall\)/);
  assert.match(message, /Dirección: Casa 12, entrada principal/);
  assert.match(message, /Domicilio estimado: \$4\.00/);
  assert.match(message, /TOTAL ESTIMADO: \$32\.00/);
});
