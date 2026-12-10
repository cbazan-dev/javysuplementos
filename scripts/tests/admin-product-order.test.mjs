import test from "node:test";
import assert from "node:assert/strict";
import { orderProducts } from "../../js/admin/product-order.js";

const namesOf = (list) => list.map((p) => p.name);

test("A–Z y Z–A ordenan por nombre sin cambiar el catálogo original", () => {
  const products = Object.freeze([
    Object.freeze({ id: 1, name: "Zinc" }),
    Object.freeze({ id: 2, name: "Creatina" }),
    Object.freeze({ id: 3, name: "Aminoácidos" }),
  ]);
  assert.deepEqual(namesOf(orderProducts(products, "name-asc")), ["Aminoácidos", "Creatina", "Zinc"]);
  assert.deepEqual(namesOf(orderProducts(products, "name-desc")), ["Zinc", "Creatina", "Aminoácidos"]);
  assert.deepEqual(namesOf(products), ["Zinc", "Creatina", "Aminoácidos"]);
  assert.equal(orderProducts(products, "name-asc")[0], products[2]);
});

test("el orden actual permite recuperar la distribución original", () => {
  const products = [{ name: "Zinc" }, { name: "Aminoácidos" }];
  orderProducts(products, "name-asc");
  assert.deepEqual(orderProducts(products, "current"), products);
  assert.notEqual(orderProducts(products, "current"), products);
  assert.deepEqual(orderProducts([], "name-desc"), []);
});

test("el orden español ignora mayúsculas y tildes y conserva los empates", () => {
  const products = [{ name: "Zinc" }, { name: "árbol", id: 1 }, { name: "Arbol", id: 2 }, { name: "ÁRBOL", id: 3 }, { name: "Naranja" }, { name: "Ñame" }];
  const sorted = orderProducts(products, "name-asc");
  assert.deepEqual(namesOf(sorted), ["árbol", "Arbol", "ÁRBOL", "Naranja", "Ñame", "Zinc"]);
  assert.deepEqual(sorted.slice(0, 3).map((p) => p.id), [1, 2, 3]);
});

test("los números en un nombre mantienen su orden natural", () => {
  const products = [{ name: "Producto 10" }, { name: "Producto 2" }, { name: "Producto 1" }];
  assert.deepEqual(namesOf(orderProducts(products, "name-asc")), ["Producto 1", "Producto 2", "Producto 10"]);
});
