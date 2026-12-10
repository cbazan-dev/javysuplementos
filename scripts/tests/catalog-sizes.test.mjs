import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const sizeSource = await readFile(new URL("../../js/catalog-sizes.js", import.meta.url), "utf8");
const catalogSource = await readFile(new URL("../../js/supplements.js", import.meta.url), "utf8");

function catalog() {
  const context = vm.createContext({
    window: { addEventListener() {} },
    document: { getElementById: () => null, querySelector: () => null },
    location: { search: "", pathname: "/catalogo/" },
    history: { replaceState(_state, _title, url) { this.url = url; } },
    URLSearchParams,
  });
  vm.runInContext(sizeSource, context);
  // Se ejercita el código real de filtros sin iniciar una descarga ni montar UI.
  vm.runInContext(catalogSource.replace(/initCatalog\(\);\s*$/, ""), context);
  const run = (code) => vm.runInContext(code, context);
  run(`
    categories = [
      { id: 'protein', name: 'Proteínas' },
      { id: 'iso', name: 'ISO (aislada)', parent_id: 'protein' },
      { id: 'whey', name: 'Whey', parent_id: 'protein' },
      { id: 'accessory', name: 'Accesorios' },
      { id: 'shaker', name: 'Shakers', parent_id: 'accessory' },
    ];
    products = [
      { id: 'a', category_id: 'iso', presentation: '2 lb - 27 servidas' },
      { id: 'b', category_id: 'iso', presentation: '2 lb - 28 servidas' },
      { id: 'c', category_id: 'iso', presentation: '3.5 lb' },
      { id: 'd', category_id: 'iso', presentation: '20 servidas' },
      { id: 'e', category_id: 'whey', presentation: '1.5 lb' },
      { id: 'f', category_id: 'whey', presentation: '10 lb' },
      { id: 'g', category_id: 'whey', presentation: '12 lb' },
      { id: 'h', category_id: 'shaker', presentation: '600 ml' },
    ];
    products.forEach(product => { product.price = 35; product.brand = 'Marca prueba'; product.goals = ['Recuperación']; });
    catalogState.family = 'protein';
  `);
  return { context, run, sizes: context.window.javyCatalogSizes };
}

test("libras: decimales y límites entran en un solo rango, sin huecos", () => {
  const { sizes } = catalog();
  for (const value of ["1lb", "1.5 lbs", "1,93 lb - 25 srv", "2 libras", "3 lb"])
    assert.equal(sizes.bucket(value, true), "lb-hasta-3", value);
  for (const value of ["3.01 lb", "3.5 lb", "4 lb", "10 lb"])
    assert.equal(sizes.bucket(value, true), "lb-3-10", value);
  for (const value of ["10.01 lb", "12 lb"])
    assert.equal(sizes.bucket(value, true), "lb-mas-10", value);
});

test("solo el peso declarado permite clasificar una proteína", () => {
  const { sizes } = catalog();
  assert.equal(sizes.bucket("900 g - 30 servidas", true), "lb-hasta-3");
  assert.equal(sizes.bucket("30 servidas / 2 kg", true), "lb-3-10");
  for (const value of ["20 servidas", "", "0 lb", "1000 mg", "2 x 5 lb", "2-5 lb"])
    assert.equal(sizes.bucket(value, true), null, value);
});

test("otras categorías agrupan gramos, unidades, servidas y mililitros sin confundir mg", () => {
  const { sizes } = catalog();
  for (const [value, expected] of [
    ["300 gr - 60 servidas", "g-hasta-300"], ["0,5 kg", "g-300-600"],
    ["2 lb", "g-mas-600"], ["60 cápsulas", "unidades-hasta-60"],
    ["120 tabletas", "unidades-60-120"], ["200 Caps", "unidades-mas-120"],
    ["30 srv", "servidas-hasta-30"], ["60 serv", "servidas-30-60"],
    ["65 servings", "servidas-mas-60"], ["355 ml", "ml-hasta-500"],
    ["1 litro", "ml-500-1000"], ["2 l", "ml-mas-1000"],
    ["1000mg", "presentacion-no-especificada"],
  ]) assert.equal(sizes.bucket(value), expected, value);
});

test("ISO y Whey combinan sus productos y contadores con los rangos de peso", () => {
  const { run } = catalog();
  run("catalogState.type = 'iso'; catalogState.sizes = ['lb-hasta-3'];");
  assert.equal(run("getResultsExcluding().map(p => p.id).join(',')"), "a,b");
  assert.equal(run("getFacetOptions('sizes').find(o => o.value === 'lb-hasta-3').count"), 2);
  assert.equal(run("getFacetOptions('sizes').some(o => o.value === 'peso-no-especificado')"), false);
  assert.equal(run("getFamilyItems().find(o => o.value === 'accessory').count"), 1);
  run("catalogState.type = 'whey';");
  assert.equal(run("getResultsExcluding().map(p => p.id).join(',')"), "e");
  run("catalogState.sizes.push('lb-3-10');");
  assert.equal(run("getResultsExcluding().map(p => p.id).join(',')"), "e,f");
  assert.equal(run("getTypeItems('protein')[0].label"), "Todas las proteínas");
});

test("el filtro retirado se ignora al abrir la vista anterior y no vuelve a aparecer", () => {
  const { context, run } = catalog();
  context.location.search = "?fam=protein&tipo=iso&size=peso-no-especificado";
  run("readStateFromURL();");
  assert.equal(run("catalogState.sizes.length"), 0);
  assert.equal(run("getActiveFilterChips().some(c => c.key === 'sizes')"), false);
  assert.equal(run("getFacetOptions('sizes').some(o => o.value === 'peso-no-especificado')"), false);
  run("catalogState.sizes = ['lb-hasta-3', 'lb-3-10', 'lb-mas-10'];");
  assert.equal(run("getResultsExcluding().map(p => p.id).join(',')"), "a,b,c");
});

test("cambiar de categoría limpia el tamaño y el tipo; Accesorios y Todos ocultan tamaños", () => {
  const { run } = catalog();
  run("commitWithFilters = () => {}; catalogState.type = 'iso'; catalogState.sizes = ['lb-hasta-3']; selectCategory({dataset: {family: 'accessory'}});");
  assert.equal(run("catalogState.type"), "todos");
  assert.equal(run("catalogState.sizes.length"), 0);
  assert.equal(run("getSizeGroups().length"), 0);
  run("catalogState.family = 'todos';");
  assert.equal(run("getSizeGroups().length"), 0);
});

test("un rango seleccionado con cero resultados se puede ver y quitar", () => {
  const { run } = catalog();
  run("catalogState.type = 'iso'; catalogState.sizes = ['lb-mas-10'];");
  assert.equal(run("getResultsExcluding().length"), 0);
  assert.equal(run("getFacetOptions('sizes').find(o => o.value === 'lb-mas-10').count"), 0);
  assert.equal(run("getActiveFilterChips().find(c => c.key === 'sizes').label"), "Más de 10 lb");
});

test("los enlaces de rangos se restauran y los antiguos conservan su tamaño exacto", () => {
  const { context, run } = catalog();
  context.location.search = "?fam=protein&tipo=iso&size=lb-hasta-3";
  run("readStateFromURL(); writeStateToURL();");
  assert.match(context.history.url, /size=lb-hasta-3/);
  assert.equal(run("getResultsExcluding().length"), 2);
  context.location.search = "?fam=protein&tipo=iso&size=2-lb-27-servidas";
  run("readStateFromURL();");
  assert.equal(run("getResultsExcluding().map(p => p.id).join(',')"), "a");
  assert.equal(run("getFacetOptions('sizes').find(o => o.value === '2-lb-27-servidas').label"), "2 lb - 27 servidas");
});

test("solo Categoría empieza abierta y Todos explica cómo acceder a Tamaño", () => {
  const { run } = catalog();
  run("catalogState.family = 'todos';");
  assert.match(run("panelCategoryGroup()"), /data-filter-group="category" open/);
  for (const code of ["panelCheckboxGroup('sizes')", "panelPriceGroup()", "panelToggleGroup()", "panelSortGroup()"])
    assert.doesNotMatch(run(code), /data-filter-group="[^"]+" open/);
  assert.match(run("panelCheckboxGroup('sizes')"), /Elige una categoría para ver sus tamaños/);
  assert.doesNotMatch(run("panelCheckboxGroup('sizes')"), /value="lb-/);
  run("catalogState.family = 'accessory';");
  assert.equal(run("panelCheckboxGroup('sizes')"), "");
});

test("un acordeón abierto conserva su estado al filtrar; Limpiar vuelve al estado inicial", () => {
  const { run } = catalog();
  run("openFilterGroups.add('sizes'); catalogState.sizes = ['lb-hasta-3'];");
  assert.match(run("panelCheckboxGroup('sizes')"), /data-filter-group="sizes" open/);
  assert.match(run("panelCheckboxGroup('sizes')"), /value="lb-hasta-3" checked/);
  assert.match(run("panelCheckboxGroup('sizes')"), /aria-label="1 filtro activo"/);
  run("commitWithFilters = () => {}; resetFilters();");
  assert.equal(run("[...openFilterGroups].join(',')"), "category");
  assert.equal(run("catalogState.sizes.length"), 0);
});

test("el grupo de tamaños se cierra al cambiar de familia y los radios de precio usan ámbitos separados", () => {
  const { run } = catalog();
  run("commitWithFilters = () => {}; openFilterGroups.add('sizes'); selectCategory({dataset:{family:'accessory'}});");
  assert.equal(run("openFilterGroups.has('sizes')"), false);
  assert.match(run("panelPriceGroup('catalog-price-sidebar')"), /name="catalog-price-sidebar"/);
  assert.match(run("panelPriceGroup('catalog-price-sheet')"), /name="catalog-price-sheet"/);
});

test("los paneles se actualizan aunque no existan las filas de categorías deslizables", () => {
  const { run } = catalog();
  run(`
    let panelUpdates = 0;
    let buttonUpdates = 0;
    let clearUpdates = 0;
    renderPanels = () => panelUpdates++;
    updateFiltersButton = () => buttonUpdates++;
    updateSidebarClear = () => clearUpdates++;
    renderFilters();
  `);
  assert.equal(run("panelUpdates"), 1);
  assert.equal(run("buttonUpdates"), 1);
  assert.equal(run("clearUpdates"), 1);
});
