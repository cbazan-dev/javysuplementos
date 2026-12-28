# Delivery por zona en la prueba local

Abre el catálogo con un servidor local, añade un producto y elige **Domicilio**. El GPS requiere permiso del navegador. Funciona en localhost o 127.0.0.1. El mapa necesita conexión para mostrar las calles. Buscar un sector y calcular el precio funcionan con los archivos del sitio.

## Qué validar con la tienda

Las 51 tarifas de `delivery/zones.js` corresponden al tarifario JKRSY actualizado. El sector elegido en el listado determina la tarifa. Las áreas aproximadas de `delivery/zonas.json` sirven para centrar la vista al abrir el mapa.

Don Bosco tiene una tarifa de $6 por la distancia. La distribución es de 1 sector a $3.50, 24 a $4, 14 a $5, 8 a $6 y 4 a $8.

- Para Obarrio se probó un radio de **250 m** alrededor de Vallarino. Hay que acordar qué significa «muy cerca».
- Los Andes termina en el mall. Para 24 de Diciembre se trazó el tramo de llegada a La Doña. La zona posterior se excluye, con una excepción explícita para Megamall. Hay que validar esos cortes y la separación de Brisas del Golf y Brisas del Golf Norte.
- Revisar también Santa María, que se situó junto al campo de golf, y las calles entre sectores. Para nombres con límite se exige seleccionar la opción que describe la restricción.
- Para cada corrección anotar el sector, el punto de ejemplo y la tarifa esperada. Usar direcciones de prueba.

## Recorrido de prueba

1. Elige una opción del listado para confirmar el sector. Con una unidad de $45, Villa Lucre y Metromall dan $50. Aeropuerto de Tocumen y 24 de Diciembre hasta La Doña dan $53.
2. Abre el mapa o usa el GPS para centrar la vista. Mueve el marcador a la dirección y pulsa **Confirmar punto**. WhatsApp incluye el sector, la dirección escrita y el enlace de Google Maps si se guardó un punto. Prueba también **Quitar punto**.
3. Con cinco unidades en cobertura, el delivery es gratis. Al volver a cuatro reaparece la tarifa. La cotización a domicilio requiere elegir un sector del tarifario.
4. Cambiar a retiro o Ferguson quita los datos de ubicación y el cargo del mensaje. Para ver el texto sin abrir WhatsApp se puede usar `window.consultation.buildMessage()` en la consola.
5. Ejecutar `node --test scripts/tests/*.test.mjs` para revisar la lógica y el paquete local. Estas pruebas comprueban las reglas propuestas, no certifican la cobertura comercial.

## Datos y privacidad

`delivery/zonas.json` guarda por nombre una lista de polígonos. Cada polígono contiene un contorno cerrado y, si corresponde, huecos, con pares de latitud y longitud. Se usaron límites de barrios, corregimientos y comercios recortados o simplificados, y áreas aproximadas alrededor de puntos y tramos donde faltaban límites.

Los polígonos y el índice de calles de la primera prueba derivan de © [OpenStreetMap y sus colaboradores](https://www.openstreetmap.org/copyright), extracto de [Geofabrik Panamá](https://download.geofabrik.de/central-america/panama.html) del 21 de diciembre de 2026, bajo [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Leaflet 1.9.4 se incluye en `js/vendor/leaflet` con su licencia.

La búsqueda y el cálculo se hacen en el navegador. La dirección y el GPS no se guardan en el carrito. Al abrir el mapa, el navegador pide a OpenStreetMap las imágenes del área visible. Al continuar a WhatsApp se comparte la dirección y, si se eligió, el punto. No se requiere Supabase para las tarifas.
