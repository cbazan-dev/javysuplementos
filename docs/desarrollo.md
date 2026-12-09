# Desarrollo y mantenimiento

## Organización

- Las páginas HTML están en la raíz; `css/`, `js/` e `img/` contienen sus recursos.
- `Editables/nav.html` es el menú compartido que carga `js/include-nav.js`.
  Esa carpeta también contiene un original de diseño; no se debe eliminar completa.
- `js/admin/` contiene los módulos del panel administrativo.
- `producto/`, `categoria/`, `js/product-urls.js` y `sitemap.xml` son salidas del generador.
- `js/product-data.js` es el respaldo local del catálogo, generado con
  `scripts/export-product-data.mjs`; no se edita a mano.

## Comprobaciones

Con Node.js instalado, desde la raíz:

```sh
node --test scripts/tests/catalog-publishing.test.mjs scripts/tests/catalog-publishing-panel.test.mjs
node scripts/bump-admin-version.mjs --check
git diff --check
```

Si se modifica el panel, `node scripts/bump-admin-version.mjs` actualiza el token
de versión de sus módulos para evitar mezclar archivos de distintas versiones.
El token no se edita a mano.

## Publicación

El flujo de generación, las comprobaciones y la recuperación se explican en
[Publicación del catálogo](publicacion-catalogo.md). Las reglas del dominio están
en [Seguridad y redirecciones de Cloudflare](seguridad-cloudflare.md).

El generador conserva las rutas retiradas. Antes de modificar redirecciones,
comprobar las páginas y reglas vigentes; no aplicar listas antiguas sin revisarlas.

## Otras referencias

- [Sistema de diseño](design-system.md).
- [Estándar de fichas](contenido/estandar-fichas.md).

Las reglas para trabajar en las ramas y aprobar subidas están en
[AGENTS.md](../AGENTS.md). Las configuraciones personales de asistentes permanecen
en local y no son necesarias para ejecutar o publicar el sitio.
