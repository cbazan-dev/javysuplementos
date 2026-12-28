import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { bySector, locate, rates, sectors } from "../../delivery/zones.js";

const read = path => readFile(new URL("../../" + path, import.meta.url), "utf8");
const zones = JSON.parse(await read("delivery/zonas.json"));
const cart = await read("js/cart.js");
const context = vm.createContext({ window: {}, document: { addEventListener() {} } });
vm.runInContext(cart, context);
const totals = (destination, quantity = 1, method = "domicilio") =>
  context.computeQuoteTotals([{ price: 45, quantity }], method, destination);

test("51 sectores, cantidades del PDF y polígonos cerrados con un interior utilizable", () => {
  assert.equal(rates.size, 51);
  for (const [price, count] of [[3.5,1], [4,24], [5,14], [6,8], [8,4]]) {
    assert.equal([...rates.values()].filter(n => n === price).length, count);
  }
  for (const [name, price] of rates) {
    const polygons = zones[name];
    assert.ok(polygons.length, name);
    for (const ring of polygons.flat()) {
      assert.ok(ring.length >= 4, name);
      assert.deepEqual(ring.at(0), ring.at(-1));
    }
    // Barrido de puntos interiores independiente de la lista de tarifas del selector.
    const points = polygons.flat(2);
    const min = [0,1].map(i => Math.min(...points.map(p => p[i])));
    const step = [0,1].map(i => (Math.max(...points.map(p => p[i])) - min[i]) / 10);
    let found;
    for (let i = 0; i < 100 && !found; i++) {
      const point = [min[0] + (i % 10 + .5) * step[0], min[1] + (Math.floor(i / 10) + .5) * step[1]];
      const result = locate(zones, point);
      if (result.name === name) found = result;
    }
    assert.equal(found?.price, price, name);
  }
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

test("referencias geográficas, excepciones y tarifas vecinas", () => {
  for (const [lat, lng, name, price] of [
    [8.9813124,-79.5247088,"Obarrio",3.5], [9.01318,-79.46807,"Costa del Este",4],
    [9.04712,-79.48671,"Villa Lucre",5], [9.05263,-79.45164,"Metromall",5],
    [9.07136,-79.38345,"Aeropuerto Internacional de Tocumen",8],
    [9.1033,-79.3763,"24 de Diciembre",8], [9.1047,-79.37031,"La Doña",8],
    [9.09862,-79.35138,"Megamall",8], [9.06945,-79.46235,"Brisas del Golf",5],
    [9.08617,-79.463,"Brisas del Golf Norte",6], [9.0728,-79.42659,"Pedregal",6],
  ]) {
    assert.deepEqual(locate(zones, [lat,lng], 15), { status: "covered", name, price });
  }
});

test("exclusiones y ubicaciones inciertas nunca reciben delivery gratis ni total cerrado", () => {
  for (const point of [[8.9444,-79.65], [9.08298,-79.29037], [9.09696,-79.32468], [9.103,-79.362]]) {
    const destination = locate(zones, point);
    assert.equal(destination.status, "outside", String(point));
    assert.equal(totals(destination, 6).total, null);
  }
  for (const destination of [{ status: "empty" }, locate(zones, [0,0]), locate(zones, [9.04712,-79.48671], 800),
    locate(zones, zones.Metromall[0][0][0]), locate(zones, [8.98646,-79.51892])]) {
    assert.notEqual(destination.status, "covered");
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

test("el envío a WhatsApp exige una zona con tarifa para domicilio", () => {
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
  checkout.destination = bySector("Villa Lucre");
  assert.equal(vm.runInContext("deliveryDestination = destination; openWhatsApp(); sent", checkout), 1);
  assert.equal(vm.runInContext('deliveryDestination = { status: "pending" }; method = "retiro"; openWhatsApp(); sent', checkout), 2);
  assert.equal(vm.runInContext('method = "ferguson"; openWhatsApp(); sent', checkout), 3);
});

test("el mensaje incluye el punto confirmado sin cambiar la tarifa de la zona elegida", () => {
  const checkout = vm.createContext({ window: {}, document: { addEventListener() {} } });
  vm.runInContext(cart, checkout);
  checkout.sector = bySector("Los Andes");
  const message = vm.runInContext(`
    getConsultation = () => [{ name: "Creatina", price: 28, quantity: 1 }];
    getQuoteMethod = () => "domicilio";
    getPanelFieldValue = id => id === "quoteDireccion" ? "Casa 12, entrada principal" : "";
    deliveryDestination = { ...sector, limit: "hasta el mall", point: [9.05263, -79.45164] };
    buildConsultationMessage();
  `, checkout);
  assert.match(message, /Zona: Los Andes \(hasta el mall\)/);
  assert.match(message, /Dirección: Casa 12, entrada principal/);
  assert.match(message, /Ubicación exacta: https:\/\/www\.google\.com\/maps\?q=9\.052630,-79\.451640/);
  assert.match(message, /Domicilio estimado: \$4\.00/);
  assert.match(message, /TOTAL ESTIMADO: \$32\.00/);
  assert.doesNotMatch(vm.runInContext("delete deliveryDestination.point; buildConsultationMessage()", checkout), /maps\.google|google\.com\/maps/);
});
