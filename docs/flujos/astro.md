# Flujo Astro

**Estado: planificado; no hay código Astro del producto en este repositorio.** El spike registrado en `spike/RESULTADO.md` respalda la variante A en ejecución local; no se extrapolan a producción sus resultados.

| Paso | Estado | Decisión comprobada |
|---|---|---|
| Elegir integración | Completado como decisión previa a la implementación | Variante A: Astro con adaptador `@astrojs/cloudflare`; un solo Worker exportará `BookingCalendar`. Variante B (Astro estático más Worker propio) queda de respaldo si A falla. |
| Construir shell Astro | Planificado, fase 4 | Implementar desde cero; el spike es evidencia y no código a reciclar. No se asignan rutas ni nombres de archivos futuros. |
| Conservar Durable Object | Planificado, fase 4 | `BookingCalendar` y migración v1 son intocables. `wrangler.jsonc` declara el binding `CALENDAR` y la migración. |
| Conectar agenda al handler nuevo | Planificado, fase 3 | El contrato `/api/agenda/*` se conserva; el handler nuevo aún no existe. |
| Verificar deploy real | Pendiente, fase 4 | El spike local no verificó holds persistidos, compatibilidad con datos de producción ni advertencias/costos de despliegue. |

## Evidencia disponible

En el Worker actual, `default.fetch` de `cloudflare-worker.mjs` enruta `/api/agenda/*` a `env.CALENDAR.getByName("tosilab").fetch(request)` y los demás recursos a `env.ASSETS.fetch(request)`. `BookingCalendar` extiende `DurableObject`, crea el adaptador SQL sobre `ctx.storage.sql` y llama a `agenda.createAgenda`. Esto es el comportamiento actual, no el flujo Astro futuro.

El spike informa un `wrangler deploy --dry-run` exitoso y que el Worker generado exporta `BookingCalendar`; la integración debe volver a validarse en la fase de despliegue.