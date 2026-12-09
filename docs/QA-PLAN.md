# TOSI-012: Validación intensiva

Validación vinculada a TOSI-008. La base comprobada al comenzar fue `58f08ad` en `integration/consolidacion` (resumen semanal desplegado desde `278c0f0`); `a078dd4` y `ffe2f1b` son referencias anteriores, no la candidata actual. No se accede a la agenda productiva.

| ID | Prioridad | Escenario y estado inicial | Criterio |
| --- | --- | --- | --- |
| QA-01 | P0 | SQLite nueva, catálogo sintético y dos formularios para el mismo intervalo. Perder la respuesta del ganador tras el 201. | Una retención, recuperación del mismo código sin extender vencimiento, 409 visible al segundo cliente y ningún envío externo. |
| QA-02 | P0 | 100 perfiles como orígenes sintéticos; 2/5/10/25/50 clientes en intervalos superpuestos. | Un ganador por tanda, una fila terminal por transición; disponibilidad e integridad verificadas periódicamente. |
| QA-03 | P0 | Reservas activas, historial y catálogo iniciales, con transacción terminal interrumpida tras escribir historial. | Estado confirmado preservado; ningún archivo parcial; reintento y restauración consistentes. |
| QA-04 | P1 | Fechas, intervalos, servicios y entradas inválidas y peticiones administrativas no autorizadas en SQLite aislada. | Rechazo controlado; ninguna escritura indebida. |
| QA-05 | P1 | Retención con reloj controlado y copia configurada para vencer pronto en workerd real. | Vencimiento a tiempo; el runtime archiva y libera sin consulta HTTP disparadora. |
| QA-06 | P1 | Archivos sintéticos SQLite de `764608f` y `358f1f7`. | Migraciones repetibles; conservación de precio/estados y restauración del respaldo cerrado. |
| QA-07 | P1 | Chromium, Firefox y WebKit, escritorio y tamaño móvil, zonas horarias distintas. | Mismos estados, teclado usable y sin errores de JavaScript; lector de pantalla real es una prueba separada. |
| QA-08 | P1 | Copia local persistente, con plazo y concurrencia acotados. | Prueba rápida 10–15 min, intensiva 1–2 h y prolongada 8–24 h con informe JSON por lote. |

Casos adicionales por completar según [resultados](QA-RESULTS.md). Mini Tosi debe ser independiente de la turnera: recursos o animaciones ausentes, movimiento reducido y personaje oculto no deben cambiar opciones, validaciones ni el guardado. Conserva su código pendiente fuera de esta etapa.

La reproducción, el control de duración y la parada están en [AGENDA.md](../AGENDA.md#entorno-aislado-para-la-prueba-integral-tosi-012). Las comparaciones a nivel de navegador no sustituyen comprobar reservas y snapshots en SQLite.

El simulador operativo combina jornada habitual, día ocupado, edición de catálogo y horarios, reintentos, datos inválidos y reinicio con turnos vivos. Los perfiles rápidos y prolongados usan el mismo verificador. La prueba real de 30 minutos corre aparte, para no disparar la limpieza con lecturas HTTP. Preproducción: [diseño sin provisionar](QA-STAGING.md).

## Estabilidad comercial de la fase E

Desde el worktree de integración: `powershell -File .\qa-run.ps1 -Mode commercial`. Si Wrangler y Playwright fijados ya están en PATH, usar `$env:TOSILAB_QA_MODE='commercial'; node qa-agenda.cjs`. Es una base nueva y sintética creada por el arnés; no pasar una base existente. El informe `commercial-results.json` queda en el directorio temporal de artefactos indicado en la consola.

El perfil crea 4.800 sesiones históricas ficticias, ejecuta 12 tandas y concilia el resultado de las reservas, fichas, cobros y canjes. Simula el cuerpo de respuesta descartado después del cobro y un fallo de SQLite entre el alta de la cuenta y el asiento. Reinicia el runtime, verifica reintentos y lee SQLite cerrado. Límites: 120 s de trabajo, 6 s por solicitud, 64 MiB de SQLite/WAL, 256 MiB libres, 512 MiB RSS del ejecutor y parada ante 3 tandas consecutivas con p95 estadístico > 1.200 ms. El volumen fijo también acota las trazas. No es INTENSIVE, SOAK ni DAILY.
