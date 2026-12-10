# AGENTS.md

Instrucciones para trabajar en Javy Suplementos. Aplican también a nuevos chats abiertos en este proyecto.

## Comunicación

- Responder en español, con palabras comunes y sin extenderse innecesariamente.
- Ser preciso: distinguir lo comprobado de lo pendiente o incierto.

## Cambios y aprobación para subirlos

1. Antes de modificar archivos, presentar un plan breve: qué se encontró y qué se cambiará. Si el usuario pide aprobar el plan primero, esperar su respuesta.
2. Realizar los cambios autorizados y las comprobaciones necesarias.
3. Al terminar, resumir qué cambió, qué se comprobó y si queda algún problema. No afirmar que todo está bien sin haberlo verificado.
4. Cuando el resultado esté listo para revisión, preguntar: **«¿Lo subo a `dev` y preparo el pull request hacia `main`? Sí o no.»**
5. Esperar una respuesta afirmativa antes de hacer commit, push o crear o actualizar el pull request de esos cambios. Si responde que no, dejarlos locales.
6. La aprobación vale para los cambios presentados. Ejecutar lo aprobado sin pedir la misma confirmación otra vez; los cambios posteriores requieren una nueva aprobación.

## Ramas y producción

- Trabajar en `dev` y preparar los pull requests de `dev` hacia `main`.
- Nunca hacer push directo a `main`.
- La autorización para subir a `dev` y preparar el pull request no autoriza fusionarlo ni publicar en producción. Esas acciones requieren una aprobación aparte.
