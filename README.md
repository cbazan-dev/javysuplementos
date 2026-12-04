# Javy Suplementos

**Tienda de suplementos deportivos en Edificio Frontenac, Calle 50, Panamá.** No es un e-commerce con pago
online: el cliente arma una **cotización** y la envía por **WhatsApp**. El cierre de venta es
manual, por chat.

> Este `README.md` es la **fuente de verdad** del contexto del proyecto. Los archivos `CLAUDE.md`
> (para Claude Code) y `AGENTS.md` (para Codex) son envoltorios finos que apuntan aquí y solo
> indican que ambas herramientas trabajan en `dev`.

---

## Stack y despliegue

- **Frontend:** HTML + CSS + JavaScript vanilla. Sin frameworks, sin build, sin bundler.
- **Backend:** Supabase (PostgreSQL + Auth + Storage de imágenes).
- **Producción:** GitHub Pages servido tras **Cloudflare** (proxy) → `https://javysuplementos.com`
  (DNS, cabeceras de seguridad, rate-limit y Turnstile en [`docs/seguridad-cloudflare.md`](docs/seguridad-cloudflare.md)).
- **Previews:** Vercel despliega automáticamente la rama `dev` (puede tener password
  protection → da 401 al acceder desde afuera).
- **Sin** linter, formatter ni tests. La única automatización es
  `.github/workflows/regenerar-catalogo.yml`, que cada noche regenera el HTML estático del
  catálogo desde Supabase, guarda los cambios en `dev` y abre un PR `dev → main` si hace falta.
  Aborta si alguna
  página fuese a desaparecer: esas bajas necesitan un 301 manual en Cloudflare).

---

## Modelo de ramas

| Rama | Rol |
|---|---|
| `main` | **Producción** (GitHub Pages). Solo se llega por Pull Request aprobado. **Nunca** push directo. |
| `dev` | Desarrollo compartido por **Codex**, **Claude Code** y la regeneración del catálogo. |

- Se mantienen únicamente `main` y `dev`, tanto en local como en `origin`.
- Ambas herramientas **commitean y pushean a `dev`** (con `/guardar`). Antes de trabajar,
  ejecuta `git fetch origin` y, desde `dev`, `git pull --ff-only origin dev` con la carpeta limpia.
  Coordina las ediciones cuando ambas herramientas usen la misma carpeta.
- A producción: Pull Request `dev → main`, aprobado por el dueño. Revisa todos los cambios
  incluidos en `dev`, también cuando el PR lo abra el bot del catálogo.
- Conserva `dev` después del merge. Usa **Create a merge commit** al aprobar el PR para
  conservar el historial de la rama compartida. Después incorpora `origin/main` en `dev`
  con `git fetch origin`, `git merge origin/main` y `git push origin dev`.
- `/estado-ramas` compara `main` y `dev` con `origin` y muestra si falta incorporar producción.

---

## Comandos del proyecto (slash commands)

| Comando | Qué hace |
|---|---|
| `/guardar` | Commit + push a tu rama de desarrollo (bloquea `main`). |
| `/estado-ramas` | Muestra el estado de cada rama: al día / por subir / por bajar / detrás de `main`. |
| `/ver-sitio` | Levanta un servidor local para ver el sitio en vivo. |
| `/agregar-producto` | Agrega un producto manteniendo Supabase y `product-data.js` sincronizados. |
| `/redactar-producto` | Investiga el producto en fuentes oficiales y redacta descripción corta/larga, beneficios y modo de uso listos para pegar en el panel. |
| `/aligerar-imagenes` | Convierte PNG pesados a WebP y actualiza las referencias. |
| `/revisar-cambios` | Lanza en paralelo la revisión de diseño + lógica de tus cambios. |

Además, `node scripts/generate-pages.mjs` regenera las páginas estáticas del catálogo
(`producto/`, `categoria/`, `js/product-urls.js` y `sitemap.xml`) desde Supabase. **Córrelo
cada vez que cambien productos o categorías** y revisa el `git diff` antes de commitear.

> ### ⚠️ Toda carpeta borrada es una URL que queda en 404
>
> El script borra `producto/` y `categoria/` completas y las regenera, así que **cada producto o
> categoría que dejes inactivo en Supabase pierde su página**. Eso está bien; el problema es que
> su dirección web ya estaba en `sitemap.xml` e indexada en Google, y pasa a devolver 404.
> GitHub Pages no puede emitir un 301, así que el redirect va sí o sí en Cloudflare.
>
> **Después de correr el script, mira `git status`.** Por cada carpeta que aparezca como
> `deleted:`:
>
> 1. Anota la regla `301` en [`docs/seguridad-cloudflare.md`](docs/seguridad-cloudflare.md) —
>    §2.6 si es una categoría, §2.7 si es un producto. El destino es la categoría a la que
>    pertenecía (sale del breadcrumb de la propia ficha, visible con
>    `git show HEAD~1:producto/<slug>/index.html`).
> 2. Aplícala en **Cloudflare → Rules → Redirect Rules** (o Bulk Redirects si son muchas)
>    **antes** de que el cambio llegue a producción.
>
> Para categorías hay además un segundo paso en el código: agregar el slug viejo a
> `LEGACY_CATEGORY_REDIRECTS` (`scripts/generate-pages.mjs`), que le deja una página puente con
> `canonical` + `noindex, follow`. Es un respaldo, no un reemplazo del 301. Para productos no
> existe ese respaldo: sin la regla de Cloudflare, la URL simplemente muere.
>
> ### ⚠️ Y el paso inverso: toda página que RESUCITA hay que desbloquearla
>
> Un producto reactivado en el panel recupera su carpeta en la siguiente corrida. Si su regla 301
> sigue viva en Cloudflare, **secuestra la URL**: la ficha nueva no se puede abrir nunca. Es el
> error más fácil de pasar por alto, porque `git status` no lo muestra — la carpeta aparece como
> creada, no como problema. En la regeneración del 2026-09-06 volvieron **39** fichas que estaban
> listadas en la tabla §2.7 (por suerte esas reglas nunca se habían llegado a crear en el panel,
> así que no llegó a romperse nada; se quitaron del documento para que no se creen).
>
> Correr esto **antes** de tocar Cloudflare y borrar allá cada regla que liste (y su fila del doc):
>
> ```bash
> grep -oE '/producto/[a-z0-9-]+/' docs/seguridad-cloudflare.md | sed 's#/producto/##; s#/##' \
>   | sort -u | while read s; do [ -d "producto/$s" ] && echo "BORRAR REGLA: /producto/$s/"; done
> ```
>
> Lo mismo vale para categorías: si un slug retirado vuelve a ser una familia viva, hay que
> **sacarlo** de `LEGACY_CATEGORY_REDIRECTS` y borrar su regla. El script ahora avisa con un
> `⚠` cuando detecta ese choque, en vez de pisar la página real con un stub de redirección.
>
> Comando para listar lo borrado en la última corrida:
>
> ```bash
> # cubre tanto los borrados en stage ("D ") como los que no lo están (" D")
> git status --porcelain | grep -E '^(D.| D)' | grep -oE '(producto|categoria)/[^/]+' | sort -u
> ```

La lógica de `/guardar` y `/estado-ramas` vive en `scripts/guardar.sh` y `scripts/estado-ramas.sh`
(usables también desde cualquier terminal, por Claude y por Codex).

`scripts/guardar.sh` corre además `node scripts/bump-admin-version.mjs`, que recalcula el token
de versión del panel admin (`?v=adm-<hash>` en `admin.html` + `js/admin/**`) a partir del
contenido de los módulos: si el panel cambió, el token cambia y la caché baja el grafo completo
(evita el "panel en negro" por mezclar versiones); si no cambió, no genera diff. También acepta
`--check` (sale con error si el token está desactualizado).

---

## Estructura de archivos

```text
/                      páginas .html sueltas
/catalogo/index.html   el catálogo filtrable, servido en /catalogo/
/producto/<slug>/      fichas estáticas generadas (una por producto)
/categoria/<slug>/     landings de categoría generadas
/css                   estilos
  /components          nav, auth, cards, cart, buttons, footer (reutilizables)
  /pages               home, supplements, products, contacto, login, testimonials
  tokens.css           variables CSS de marca (--brand, --neon, etc.)
  styles.css           global + hero
  base.css             reset
  admin-dashboard.css  estilos del panel admin
/js                    lógica de cliente (ver "Módulos globales")
/img                   /products, /images, /icons, /testimonials (preferir .webp)
/scripts               estado-ramas.sh, guardar.sh (flujo de git)
/supabase/schema.sql   esquema de la base de datos
/supabase/migrations   migraciones incrementales (fase3 … fase12-precios)
/supabase/functions    Edge Functions (admin-users: crear/eliminar usuarios del panel)
/Editables/nav.html    markup del nav compartido
```

---

## Páginas

- `index.html` — home: hero, productos destacados, reels de Instagram, footer.
- `catalogo/index.html` — catálogo filtrable, servido en `/catalogo/`. La URL vieja
  `supplements-page.html` quedó como puente (noindex + canonical); el 301 real lo aplica
  Cloudflare (`docs/seguridad-cloudflare.md` §2.8).
- `product-page.html` — detalle de producto, carga por `?id=` (UUID o legacy_id). Sigue vivo
  para no romper enlaces ya compartidos, pero su `canonical` apunta a `/producto/<slug>/`.
- `producto/<slug>/index.html` — **generadas** por `scripts/generate-pages.mjs`. Traen title,
  meta description, Open Graph y JSON-LD ya escritos en el HTML (los scrapers de WhatsApp y
  Facebook no ejecutan JS, así que sin esto el preview salía genérico). Se hidratan con
  Supabase al cargar; si Supabase no responde, conservan el contenido estático.
- `categoria/<slug>/index.html` — **generadas**. Landing por categoría con al menos 3 productos.
  Usan la misma card y la misma grilla (`.catalog-grid`) que `catalogo/index.html`: la card va
  escrita en el HTML (para el scraper) y `js/categoria.js` le engancha la cotización al cargar.
  Los chips de subcategoría son `<a>` a `/catalogo/?fam=…&tipo=…`, o sea que filtrar
  lleva al catálogo completo y no a otra página aparte.
- `contacto.html` — página Sobre nosotros, acceso a WhatsApp y selector Google Maps/Waze.
- `testimonios.html` — testimonios de clientes.
- `login.html` — login de admin (Supabase Auth). Lleva `noindex`.
- `admin.html` — panel de gestión de productos (protegido). Lleva `noindex`.
- `construccion.html` — aviso de "sitio en construcción". Lleva `noindex`. No carga catálogo
  ni carrito: solo logo, mensaje y dos enlaces (WhatsApp e Instagram). Ver "Modo
  mantenimiento".

---

## Modo del sitio (mantenimiento)

`js/mantenimiento.js` es el interruptor global del sitio público. La constante `MODO` acepta
dos valores:

| Modo | Qué ve el visitante |
|---|---|
| `abierto` | El sitio normal. |
| `cerrado` | Toda página pública redirige a `/construccion.html` antes de pintar nada. |

- **Cambiar de modo:** la constante `MODO` en `js/mantenimiento.js`. Es la única línea.
- **El modo solo aplica en producción** (`javysuplementos.com`). En los previews de Vercel y en
  `localhost` el sitio está siempre abierto, así se trabaja sin que estorbe. Por eso `main` y las
  ramas de desarrollo pueden tener el mismo valor sin pisarse.
- **Probar un modo en cualquier lado:** agregar `?modo=cerrado` o `?modo=abierto` a la URL. Queda
  en `sessionStorage` mientras dure la pestaña (`?ver=javy` sigue funcionando como atajo de
  `abierto`). Cualquier valor que no sea `cerrado` deja el sitio abierto, así una pestaña con un
  modo viejo guardado no queda trabada.
- **Nunca se bloquean:** `construccion.html`, `login.html`, `admin.html` y `404.html`.
- El script se inyecta sin `defer` justo debajo del `<meta>` de CSP en todas las páginas públicas
  (raíz + `producto/**` + `categoria/**`). El template de `scripts/generate-pages.mjs` ya lo
  incluye, así que las páginas regeneradas lo conservan.
- Si cambia el contenido del script, subir el `?v=` en las páginas para saltear caché de
  Cloudflare/GitHub Pages.

---

## Módulos globales (`window.*`)

Los scripts cargan con `defer` y se comunican por objetos en `window`:

- `window.catalogDb` — `js/db.js`. CRUD de productos contra Supabase, con caché en memoria y
  normalización de campos.
- `window.consultation` (alias `window.cart`) — `js/cart.js`. La cotización: agregar/quitar items,
  persistencia y mensaje de WhatsApp.
- `window.javyAuth` — `js/auth.js`. Sesión de admin y verificación de perfil.
- `window.javyIcons` — `js/icons.js`. Iconos SVG inline (`get`, `enhance`).
- `window.javyProductCard` — `js/product-card.js`. La card de producto **canónica**:
  `render(product, {headingLevel, categories})` la arma desde cero, `hydrate(card, product)`
  refresca una que ya vino escrita en el HTML, `markOrphan(card)` marca la de un producto que
  ya no está en la base. Hoy la consume solo `categoria.js`; el catálogo, la home y los
  relacionados de la ficha siguen con su propia copia (cada una lleva un comentario
  "COPIA PENDIENTE DE MIGRAR"). Si tocas la card, tócala también en `generate-pages.mjs`,
  que emite el gemelo en HTML.
- `window.navigateWithTransition` — `js/include-nav.js`. Inyecta el nav y hace transiciones con fade.
- `window.PRODUCTS` — `js/product-data.js`. ~180 productos hardcodeados (fallback, ver abajo).

Otros archivos de `js/`: `script.js` (home), `supplements.js` (catálogo + filtros),
`categoria.js` (engancha la cotización a las cards ya escritas de `categoria/**` y las **hidrata**
con los precios y la disponibilidad de ahora, más los productos que entraron después de generar
el HTML; solo cuando los datos vienen de Supabase, nunca desde el respaldo local, que puede ser
más viejo que la propia página),
`product-page.js` (detalle + meta tags dinámicos), `contacto.js` (WhatsApp + ubicación), `login.js`,
`testimonials.js`, `testimonials-data.js`, `supabase-config.js`, `whatsapp-config.js`.

**Panel admin**: vive en `js/admin/` como módulos ES. La entrada es
`js/admin/boot-guard.js` (script clásico que carga `main.js` con `import()` dinámico y
muestra un error con botón *Reintentar* si el grafo no carga), luego
`main.js` → `shell.js` (router) → `sections/*` y `drawers/*`. Todos los imports llevan un
token de versión `?v=adm-<hash>` que gestiona `scripts/bump-admin-version.mjs` (ver abajo);
**no se edita a mano**.

El formulario de producto (`drawers/product-drawer.js`) tiene edición completamente manual
para descripción corta, descripción larga, beneficios y modo de uso. Su **vista previa en vivo**
permite alternar entre la card real del catálogo y una representación del detalle completo.
Beneficios y modo de uso se escriben con un elemento por línea; al guardar se convierten en
arreglos. Categorías, objetivos y tags alimentan la búsqueda y los filtros aunque no aparezcan
en la card.

---

## Flujo de datos

Lectura de productos: **Supabase → caché en memoria → `js/product-data.js` (fallback)**.
Si Supabase no responde, el sitio sigue funcionando con los datos locales. **Supabase es la fuente
de verdad**; `js/product-data.js` es un artefacto **generado** desde Supabase con
`node scripts/export-product-data.mjs` y **no se edita a mano** (revisar el `git diff` antes de
commitear). Para el sentido inverso (sembrar Supabase desde el fallback la primera vez) está
`seedProductsFromLocalData()` en Ajustes del panel.

## Flujo de cotización

1. Cliente agrega producto → `window.consultation.addItem()`.
2. Se guarda en `localStorage` con clave `javy-consultation` (clave legacy: `cart`).
3. `buildConsultationMessage()` arma el texto (datos de entrega, items, cantidades, precios).
4. Se abre `https://wa.me/<numero>?text=...` con el mensaje. El número vive **solo** en
   `js/whatsapp-config.js` (`JAVY_WHATSAPP_NUMBER`).

**Ese mensaje es la orden de pedido**: es el texto con el que se compra y se despacha, así que cada
producto tiene que identificarse sin ambigüedad **y leerse de un vistazo en un teléfono**. Cada
producto es un bloque de tres renglones separado por una línea en blanco:

```
🧾 *PEDIDO · Domicilio*

Carlos Bazán · 6000-0000
📍 Dirección: San Miguelito, calle principal

• *Creatina Monohidratada*
Nutrex · 300 g
Sin sabor — *2 unidades* · $17.50 c/u = $35.00

Subtotal productos: $35.00
💵 *TOTAL A PAGAR: $35.00*
```

**Por qué en bloques y no en una línea.** Medido sobre los 204 productos del catálogo, la línea de
producto tiene una mediana de 82 caracteres y WhatsApp muestra ~38 en un teléfono: **el 100% se
parte**. Eso no sería grave si se notara dónde termina un producto, pero el pedazo suelto de una
línea partida parece un producto nuevo. Tres restricciones de WhatsApp mandan aquí:

- **La sangría no sirve**: no hereda los espacios al partir una línea, la continuación vuelve a la
  columna 0. Los únicos anclajes que aguantan son la viñeta, la negrita (`*así*`) y la línea en
  blanco.
- **No numerar los productos**: el `2.` se confunde con la cantidad, que es el dato más caro de
  leer mal. Por eso la cantidad va en negrita y con la palabra completa (`*2 unidades*`), no como
  el prefijo `(x2)`, que se perdía de vista.
- **Ningún `*` suelto al inicio de línea**: WhatsApp lo toma como marcador de formato y se come el
  texto. Las notas al pie usan `—`.

Tres funciones de `js/cart.js` arman el contenido y las comparten los tres mensajes del sitio
(cotización, `askAvailability` y `quoteSingleProduct`), para que no vuelvan a divergir:

- `buildItemParts()` — devuelve `{ marca, nombre, presentación }` ya deduplicados; `buildItemLabel()`
  los une con ` · ` para los mensajes de un solo producto, y `buildProductBlock()` los reparte en
  renglones para la cotización. Omite la marca cuando el nombre ya la trae
  (`Nutrex BCAA`, 1 de cada 5 productos) y la presentación cuando ya está en el nombre. La
  comparación es por **palabras completas y sin tildes** (`quoteContainsWords()`): con un
  `includes()` a secas, `"12 lb"` contenía `"2 lb"` y la presentación desaparecía del pedido.
- `getDisplayPresentation()` — compara la presentación parte por parte, así de
  `"4 lb - 56 servidas"` sobre `"Carnivor ISO 4 lb"` sobrevive `"56 servidas"`: ni se duplica el
  tamaño ni se pierden las servidas.
- `buildItemFlavor()` — el sabor **siempre** se declara, y solo hay dos salidas normales:
  `Sabor: <el elegido>` o `Sin sabor`. Un ítem que llega sin sabor es uno que no los maneja, porque
  la web **no deja agregar a la cotización un producto con sabores sin elegir uno antes**; mandar a
  "confirmar el sabor" de un shaker no tenía sentido. La única señal es la contraria: si consta que
  el producto sí maneja sabores (`has_flavors`, guardado en el ítem desde `flavor_mode`) y aun así
  no hay ninguno elegido, sale `Sabor: FALTA ELEGIR` — no debería pasar, y si pasa hay que verlo
  antes de comprar en vez de despacharlo como "sin sabor".

---

## Panel administrativo

1. Login en `login.html` con email + password (Supabase Auth).
2. Se verifica que el usuario exista en `admin_profiles` con `is_active=true` (cualquier rol); si
   no, sign-out automático.
3. `requireAdminSession()` (en `js/auth.js`) valida sesión antes de mostrar el dashboard.
4. CRUD de productos/sabores/categorías; las imágenes suben al bucket `product-images`.
5. La seguridad real la impone **RLS en Supabase**, no la UI.

### Roles y usuarios (sección *Accesos*)

Hay tres roles, guardados en `admin_profiles.role`:

| Rol | Valor | Puede |
| --- | --- | --- |
| Admin | `admin` | Todo. El único que crea, edita y elimina usuarios y resetea contraseñas ajenas. |
| Editor | `editor` | Catálogo completo (productos, categorías, inicio). No toca usuarios. |
| Lector | `viewer` | Solo consulta. Entra al panel y ve todo, pero no modifica nada. |

La Fase 12 suma `can_manage_pricing()` (solo Admin), que gobierna los precios internos. Es idéntica
a `can_manage_users()` pero con nombre propio, justamente para no repetir el enredo de `is_admin()`:
**una función por permiso, con el nombre de lo que permite.**

Tres funciones de Postgres deciden el permiso (`supabase/migrations/fase9-roles.sql`):
`is_staff()` (cualquier perfil activo), `can_write()` (Admin + Editor) y `can_manage_users()`
(solo Admin). ⚠️ **`is_admin()` quedó como alias de `can_write()`**, no significa "es
administrador": se mantuvo el nombre para no reescribir las ~20 políticas que ya la usaban.

En el panel, `js/admin/permissions.js` expone `canWrite()` / `canManageUsers()`. Cuando el usuario
es Lector, `shell.js` pone la clase `ad-readonly` en el `<body>` y el CSS esconde todo lo marcado
con `data-write-only`. **Eso es cosmética**: si quieres verificar un permiso de verdad, pruébalo
contra la base, no contra la UI.

Crear y eliminar usuarios toca `auth.users` y necesita la `service_role key`, que no puede vivir en
un sitio estático. Por eso existe la **Edge Function `admin-users`**
(`supabase/functions/admin-users/index.ts`), la única pieza de servidor del proyecto: verifica con
`can_manage_users()` que quien llama sea Admin y recién ahí usa la llave. Se despliega con
`supabase functions deploy admin-users`; `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` las inyecta
Supabase sola. Cambiar la **propia** contraseña no pasa por ahí (lo hace el chip de usuario de la
esquina superior derecha con `auth.updateUser`).

El panel cubre: Dashboard, Productos, **Precios**, Sabores/variantes, Inicio (curación del home),
Categorías, Accesos y Ajustes, más el **drawer de edición de producto**. Filtros de revisión:
sin imagen, sin sabor, faltan sabores, sin sabores activos, revisar tipo de sabor, no disponibles,
precio vacío, destacados.

### Precios (los tres precios de cada producto)

Cada producto tiene un **precio de venta** (`products.price`, el que ve el cliente) y, desde la
Fase 12, dos **precios internos** que la tienda nunca muestra:

| Precio | Dónde vive | Quién lo ve |
|---|---|---|
| Venta | `products.price` | Público. Con `old_price` mayor, se pinta como oferta. |
| Revendedor | `product_pricing.reseller_price` | Solo el panel. |
| Javy | `product_pricing.javy_price` | Solo el panel. |

Los internos **pueden estar vacíos** (`null` = "sin asignar", distinto de `0`) y no afectan en nada
a la oferta: esa sigue siendo `price > 0 && old_price > price`, igual que siempre.

La sección **Precios** (`js/admin/sections/pricing.js`) los muestra en una tabla editable: se filtra
por lo que falta (*Sin revendedor*, *Sin Javy*, *Sin ninguno*), se teclean varios y se guardan todos
juntos. Nada viaja hasta pulsar *Guardar*, y solo se envían los campos realmente modificados, así
que editar un producto no pisa precios que no se tocaron. También se editan uno a uno desde la
sección *"Precio y oferta"* del drawer.

Escribe con `setProductPricing(id, { price, oldPrice, resellerPrice, javyPrice })` en `js/db.js`:
cada campo es opcional y `undefined` significa **no tocar**. Los precios internos van a su propia
tabla, así que cambiarlos no mueve `products.updated_at`.

**Permisos:** todo el equipo los ve; solo **Admin** los edita (`can_manage_pricing()` en Postgres,
`canManagePricing()` en `js/admin/permissions.js`).

Si la migración `fase12-precios.sql` no está aplicada, `state.pricingSupported` queda en `false`:
la sección lo avisa y el resto del panel funciona igual.

En **Ajustes → Informes**, la *Lista de precios a medida* es el único generador de listas: los
filtros (disponibilidad, categoría, marca y filtro extra) deciden qué productos entran y las
casillas, qué precios se incluyen. La tabla en pantalla suma una columna por precio; en el PDF
(formato catálogo) el primero que se pidió va como precio destacado y los demás, rotulados, en la
línea de detalle. Los productos se agrupan por familia (Proteínas, Creatina) y, dentro de ella, por
subcategoría (Whey, ISO, saborizada…); los cargados directo en la familia van primero, sin subtítulo.
Bajo el nombre de cada producto van su marca y su presentación (`ON · 5 lb`), para distinguir dos
formatos del mismo producto. La casilla *Incluir sabores disponibles* suma otra línea con los sabores
en stock (hasta seis, luego `+N más`); los agotados y los productos sin sabor no la llevan. Los
precios que no estén asignados salen como `—`, y si el informe lleva precios internos el propio
documento lo advierte.

Al guardar el PDF se abre un overlay con anillo de progreso (`progressOverlay()` en
`js/admin/ui.js`). El avance es real: `buildReportPDF` reporta por `options.onProgress(fracción,
texto)` las imágenes descargadas y las páginas armadas, y cede el hilo entre familias para que la
animación no se congele. Termina en check verde y se cierra sin bloquear el compartir nativo; con
las imágenes en caché el PDF sale en un parpadeo, así que el overlay se queda en pantalla un mínimo
de ~1 s para que se alcance a leer.

`vercel.json` sirve el HTML con `max-age=0, must-revalidate`, igual que el JS y el CSS: si `admin.html`
queda cacheado, el panel arranca con el token `?v=adm-...` viejo y no se ven los cambios nuevos.

---

## Esquema de base de datos (`supabase/schema.sql`)

- `products` — catálogo (tiene columnas redundantes: `name`/`nombre`, `price`/`precio_centavos`).
- `product_flavors` — sabores/variantes de cada producto, con disponibilidad individual.
- `product_pricing` — precios internos (revendedor y Javy), uno por producto. Va **aparte de
  `products`** a propósito: la política de lectura de `products` es pública, así que una columna
  ahí sería legible con la clave publishable. Esta tabla no le da acceso a `anon`: leer requiere
  `is_staff()` y escribir `can_manage_pricing()` (solo Admin). Migración: `fase12-precios.sql`.
- `categories` — categorías y tipos (Proteínas, Creatinas, Pre-entrenos, etc.).
- `admin_profiles` — usuarios del panel: vincula la cuenta de Auth con su rol
  (`admin` / `editor` / `viewer`), su nombre visible y si tiene el acceso activo. Un trigger
  impide que la tabla quede sin ningún Admin activo.
- `settings` — configuración tipo clave/valor (JSONB).

**RLS activado** en todas las tablas: lectura pública, escritura solo para quien pase
`public.is_admin()` (que desde la Fase 9 significa **Admin o Editor**, ver *Roles y usuarios*).
En el frontend solo se usan claves públicas tipo `anon`
(configuradas en `js/supabase-config.js`). **Nunca** guardar service role keys en el frontend.

---

## Cómo correr localmente

Mejor usar un servidor local (evita problemas de rutas). Dentro de Claude/Codex: `/ver-sitio`.
Manual:

```bash
python3 -m http.server 8080   # o:  npx serve .
```

Luego abrir `http://localhost:8080` (usar el puerto que indique la terminal si cambia).

## Comandos de verificación (antes de commitear)

```bash
git status --short
git diff --check
node --check js/cart.js
node --check js/include-nav.js
node --check js/icons.js
node scripts/bump-admin-version.mjs --check
```

Los módulos del panel (`js/admin/**`) son ES modules; `node --check` a secas falla con `import`.
Verifícalos así:

```bash
for f in js/admin/*.js js/admin/*/*.js; do node --input-type=module --check < "$f" || echo "❌ $f"; done
```

Si modificas una página pública, revisa también su JS:

```bash
node --check js/script.js
node --check js/supplements.js
node --check js/product-page.js
```

> Nota: `node --check` no aplica a ES modules (`import`/`export`); esos se verifican abriendo la
> página en el navegador y mirando la consola.

---

## Convenciones

- Mantener HTML, CSS y JavaScript **vanilla**. No agregar frameworks sin una razón fuerte.
- **Sanitizar siempre** con `escapeHTML()` antes de insertar texto de usuario/BD en el DOM.
- Imágenes nuevas en **WebP** cuando sea posible (hay PNG pesados sin optimizar).
- El número de WhatsApp vive **solo** en `js/whatsapp-config.js` (`JAVY_WHATSAPP_NUMBER`).
- Las URLs de SEO (canonical, og:url, og:image) apuntan al dominio de producción de **GitHub
  Pages**, no a Vercel.
- `admin.html` y `login.html` llevan `noindex`.
- Productos: mantener sincronizados Supabase **y** `js/product-data.js`.
- Reutilizar clases y patrones existentes. Prefijos coherentes: `admin-*` / `ad-*` (panel),
  `product-*` (productos), `cart-*` (carrito).
- Priorizar **mobile primero**.
- Si cambias CSS/JS cacheado, actualiza el query string del archivo en el HTML (`?v=...`).
- Si agregas un recurso externo (script, fuente, iframe, API), actualiza la **CSP** en el `<meta>`
  de la página **y** en las reglas de Cloudflare ([`docs/seguridad-cloudflare.md`](docs/seguridad-cloudflare.md)),
  o el navegador lo bloqueará.

---

## Deuda técnica conocida

- El panel admin depende del token de versión `?v=adm-<hash>` para que la caché no mezcle
  módulos (lo gestiona `scripts/bump-admin-version.mjs` vía `/guardar`). Si el panel crece,
  evaluar empaquetarlo en un solo archivo (esbuild) para eliminar el problema de raíz.
- Helpers duplicados (`escapeHTML`, `slugify`, normalización) repartidos en varios archivos →
  centralizar en un `js/utils.js`.
- Productos duplicados entre Supabase y `product-data.js` → decidir una sola fuente de verdad.
- Columnas redundantes en `schema.sql` (`nombre`/`name`, `price`/`precio_centavos`).
- Imágenes PNG sin optimizar (algunas >1MB).
- Sin tests ni linter. La única automatización es la regeneración nocturna del catálogo
  (`.github/workflows/regenerar-catalogo.yml`), que abre PR en vez de commitear a `main`.
- Breakpoints dispares entre módulos (900/767/620/520/480px). Estándar propuesto para código
  **nuevo**: `480px`, `768px`, `1024px`. La migración de los existentes queda pendiente (requiere
  revisión visual página por página).
- Faltan iconos PWA en tamaños 192×192 y 512×512 (el `site.webmanifest` usa `logo.png` con
  `sizes:"any"`). Generarlos con `/aligerar-imagenes` para Lighthouse PWA al 100%.
- Columnas redundantes del schema (`name`/`nombre`, `price`/`precio_centavos`): pendiente migración
  para dejar una sola canónica; mientras tanto `js/db.js` las consolida en lectura.
