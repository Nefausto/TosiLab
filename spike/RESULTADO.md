# Resultado preliminar: A viable en build; ejecución bloqueada

No hay veredicto definitivo A/B: falta probar el fetch local. Un bloqueo del harness no demuestra que A falle.

## Reproducción

Desde `spike/`, con Node 24 y pnpm 12.5.1:

1. `pnpm install` instaló las dependencias pero terminó con `ERR_PNPM_IGNORED_BUILDS` por scripts no aprobados. Aun así los comandos siguientes funcionaron en este entorno.
2. `pnpm astro build`: exitoso con Astro 5.18.2 y @astrojs/cloudflare 12.6.13. El primer intento falló porque Rollup no convertía `agenda.js` CommonJS; se agregó `commonjsOptions.include` a la configuración del spike.
3. `grep BookingCalendar dist/_worker.js/index.js`: el worker generado exporta `BookingCalendar`.
4. `pnpm exec wrangler deploy --dry-run`: exitoso con Wrangler 4.171.0; declara `env.CALENDAR (BookingCalendar)`, `env.ASSETS` y la variable de prueba. El primer intento detectó que `_worker.js` se subiría como asset; `public/.assetsignore` lo excluye.
5. Se intentó iniciar `wrangler dev --local` y consultar `/` y `/api/agenda/availability` mediante un proceso Python, pero el guard lo bloqueó antes de ejecutarlo. Para completar: iniciar `pnpm exec wrangler dev --local --port 18787` y en otra terminal consultar `curl -i http://127.0.0.1:18787/` y `curl -i 'http://127.0.0.1:18787/api/agenda/availability?day=invalid'`. Esta última debe devolver 400 `{"error":"day"}` desde la clase y no desde Astro. Probar además una fecha válida y persistencia de holds.

## Probado y supuestos

Probado: build, exportación nombrada del worker, configuración del binding y migración v1 en dry-run, importando la clase original sin modificarla. No probado: arranque local, fetch real, SQLite, persistencia, despliegue ni compatibilidad con el DO y sus datos existentes en producción. Que el binding enrute correctamente es un supuesto hasta verificar runtime.

## Riesgos

El adaptador requiere entrypoint personalizado y configuración CommonJS; `_worker.js` debe excluirse de assets. El build advierte sobre `node:crypto`, sharp y binding de sesiones KV. Verificar compatibilidad de versiones, sesiones y configuración final. El dry-run no verifica migraciones ni datos reales; no se ejecutó deploy. La clave del spike es solo un valor público de prueba.
