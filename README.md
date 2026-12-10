# Javy Suplementos

Sitio web de una tienda de suplementos deportivos en Panamá.

El cliente consulta el catálogo, agrega productos a una cotización y envía su
pedido por WhatsApp. La venta se coordina por chat, sin pagos en línea.

**Sitio:** [javysuplementos.com](https://javysuplementos.com)

## Funciones principales

- Catálogo con búsqueda, filtros y páginas de productos.
- Cotización con cantidades, sabores y opciones de entrega.
- Panel administrativo para gestionar el catálogo y los accesos.

## Tecnologías

HTML, CSS y JavaScript, con Supabase para datos, acceso al panel e imágenes.
La publicación del sitio se prepara con Node.js y GitHub Actions.

## Ver en local

Desde la carpeta del proyecto, con Python instalado:

```sh
python -m http.server 8080
```

Abrir [localhost:8080](http://localhost:8080).

Los detalles de mantenimiento están en [Desarrollo](docs/desarrollo.md) y
[Publicación del catálogo](docs/publicacion-catalogo.md).
