# Delivery por sector

La cotización a domicilio pide nombre, teléfono, sector, dirección y referencias. La hora preferida es opcional. El cliente puede buscar entre 51 sectores y el listado muestra solo sus nombres. Después de seleccionar uno aparecen la tarifa, las restricciones del sector y el total estimado.

La primera opción es **No aparece mi sector**. Al elegirla aparece un campo obligatorio para escribir el sector. Se puede continuar a WhatsApp con ese nombre y el delivery pendiente de confirmar. No se calcula un total final ni se ofrece envío gratis por cantidad hasta confirmar cobertura y tarifa.

## Tarifas y cobertura

Las tarifas se definen en `delivery/zones.js`. Don Bosco tiene una tarifa de $6 por la distancia. La distribución es de 1 sector a $3.50, 24 a $4, 14 a $5, 8 a $6 y 4 a $8.

- Obarrio admite entregas muy cercanas al Edificio Vallarino. La tienda debe confirmar el alcance de esa condición.
- Los Andes llega hasta el mall y 24 de Diciembre hasta La Doña.
- Panamá Oeste, Pacora, Felipillo y los sectores posteriores a La Doña están fuera del listado.
- El envío es gratis desde cinco unidades, siempre que se seleccione un sector con cobertura.

## Recorrido de prueba

1. Abre el catálogo local, añade un producto y elige **Domicilio**.
2. Busca y selecciona un sector. Con un producto de $45, Villa Lucre da $50 y Don Bosco da $51.
3. Completa nombre, teléfono y dirección con referencias. WhatsApp incluye esos datos, el sector, su restricción, la tarifa y el total estimado.
4. Con cinco unidades el delivery es gratis. Al volver a cuatro reaparece la tarifa.
5. Cambiar a retiro o Ferguson quita el sector y el cargo de domicilio del mensaje.
6. Ejecuta `node --test scripts/tests/*.test.mjs` para comprobar la lógica y el paquete del sitio.

Los datos del cliente permanecen en el formulario mientras está abierto y se comparten al continuar a WhatsApp. Las tarifas se calculan en el navegador y no requieren Supabase.
