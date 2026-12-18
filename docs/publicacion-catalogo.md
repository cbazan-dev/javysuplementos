# Publicación automática del catálogo

El panel agrupa durante 30 segundos los cambios públicos de productos, categorías
y precios. Los cambios exclusivos de precios internos se guardan aparte. GitHub prepara el
sitio con el código aprobado de `main` y datos públicos de lectura de Supabase.
Los cambios de código se revisan mediante PR `dev → main`.

El generador conserva las rutas de productos y categorías. Las fichas retiradas
muestran **Producto no disponible**. Las categorías vacías conservan su página.
El inventario `catalogo-manifest.json` contiene rutas públicas y huellas del
contenido generado. Las fechas del sitemap cambian cuando cambia su contenido.

## Base de datos

La nueva función consulta la sesión y el perfil existente. El generador consulta
productos y categorías por HTTP GET. El seguimiento usa GitHub y el navegador.
La implementación no requiere migraciones ni cambios en datos, tablas o RLS.
Las pruebas usan datos ficticios y servicios simulados.

## Activación

1. Revisar y aprobar el primer PR con el generador, el servicio, las pruebas y el
   workflow. La conexión del guardado del panel se integra en un PR posterior.
2. Desplegar `supabase/functions/publicar-catalogo/index.ts` con verificación JWT
   activa. El archivo `handler.mjs` debe acompañar al despliegue.
3. Crear una credencial GitHub limitada a `cbazan-dev/javysuplementos`, con permiso
   **Actions — Read and write**. Guardarla como secreto **CATALOG_GITHUB_TOKEN**
   en Edge Functions del proyecto Supabase actual. Registrar su vencimiento.
4. En GitHub, cambiar **Settings → Pages → Source** a **GitHub Actions** y
   conservar el dominio `javysuplementos.com`.
5. Habilitar el workflow **Publicar catálogo**. Ejecutarlo manualmente sobre
   `main` con **bootstrap** activado para la primera publicación. Si ya existe
   un inventario público verificado, ese inventario tendrá prioridad.
6. Verificar el dominio, las direcciones existentes y cualquier redirección de
   Cloudflare. Comprobar el servicio con una sesión autorizada, usando solo
   lecturas del catálogo existente y sin crear productos de prueba en la base.
7. Tras comprobar ese recorrido, revisar e integrar el PR del panel. El inventario
   publicado permite verificar las solicitudes automáticas después de guardar.

El panel confirma el guardado una sola vez. **Productos → Más acciones → Copiar
enlace** ofrece la ficha por ID para productos activos y usa la dirección corta
cuando el inventario y el HTML de la ficha coinciden.

**Ajustes → Estado** muestra el seguimiento y permite reintentar un fallo
recuperable sin guardar otra vez. Cada navegador conserva el lote por usuario.
Si se cierra antes de enviarlo, el envío se reanuda al volver al panel.
Una ejecución iniciada sigue en GitHub. Hay tres reintentos automáticos ante
fallos temporales y un plazo de seguimiento de 15 minutos que se conserva al
recargar. Si falta el inventario, el estado indica **Sin configurar**.
El marcado de huella en el HTML permite la inserción de analítica de Cloudflare
sin confundirla con una versión antigua de la ficha.

La cola de Actions coordina todas las publicaciones y toma el catálogo más
reciente al comenzar cada construcción. Los paquetes se conservan durante
30 días como artefactos `catalog-site-<ejecución>` para recuperación. Una ejecución
sin cambios de contenido y código conserva la publicación existente.

## Verificaciones locales

```sh
node --test scripts/tests/catalog-publishing.test.mjs
node scripts/bump-admin-version.mjs --check
```

Para una prueba del generador, usar un JSON ficticio con listas `products` y
`categories` y una carpeta de salida temporal.

```sh
node scripts/generate-pages.mjs --input datos-ficticios.json --output outputs/prueba
```

El paquete completo se prepara con `scripts/build-site.mjs`. Sus opciones
`--input` y `--previous` permiten probarlo sin peticiones de red.
Las fuentes permanecen fuera de la carpeta temporal de salida.

## Recuperación

Un fallo de construcción conserva la publicación anterior. Si fuera necesario
recuperar un despliegue anterior, usar el paquete completo de su artefacto y
publicarlo con el proceso de Pages desde `main`. Conservar siempre el inventario
del mismo paquete. La recuperación también requiere comprobar los efectos de
las redirecciones y la caché del dominio antes de declarar el enlace disponible.
