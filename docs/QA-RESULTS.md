# TOSI-012: Resultados verificables

Fecha: 2026-12-07. Rama: `integration/consolidacion`. Corrección funcional y regresiones: `5501bee`. Node 22.13.0, Wrangler 4.171.0 y Playwright 1.58.2. Solo credenciales y orígenes ficticios. No se leyó ni se modificó la agenda productiva.

| ID | Estado | Evidencia y estado final |
| --- | --- | --- |
| QA-01 | APROBADO | Chrome 158 y Firefox 146.0.1. Retención real 201, respuesta descartada y reintento 200 con el mismo ID; segunda turnera 409. Se cotejó el enlace capturado de WhatsApp, sin enviarlo. Quedó una sola fila completada nueva y el catálogo permaneció igual. |
| QA-02 | APROBADO | Semilla 12012, 100 perfiles, 625 operaciones HTTP: 538 exitosas, 87 conflictos esperados y 0 inesperadas. En cada grupo de 2/5/10/25/50 hubo un solo ganador. 108 filas históricas en total, incluidas 3 de partida. SQLite íntegra, sin IDs duplicados ni incompatibilidades activas. |
| QA-03 | APROBADO | `agenda.test.cjs` fuerza un error SQLite al borrar el activo tras insertar el histórico; la transacción conserva el confirmado y revierte el archivo. `qa-agenda.cjs` restaura catálogo, agenda y estados originales en otra ruta y verifica la copia por HTTP y SQL. |
| QA-04 | APROBADO | Subconjunto automatizado de fechas, ventanas, franjas, servicios, tipos, precio inválido y permisos; no cambió catálogo, disponibilidad ni estado persistente. La prueba de política por origen quedó activa. No es la matriz completa de entradas. |
| QA-05 | APROBADO | Reloj controlado al límite de 30 min y conservación de 365 días en Node. En workerd real se acortó exclusivamente un vencimiento de una copia de prueba: se observó el paso a `expired` en SQLite sin consultar la API durante la espera. |
| QA-06 | APROBADO | `node qa-migrations.cjs`: dos bases en disco inicializadas con `764608f` y `358f1f7`, dos arranques de cada una, una marca por migración, precio e intervalos previos preservados, tres filas vigentes y una archivada por vencimiento; restauración previa con cuatro filas e integridad correcta. Solo SQLite local; la restauración del Durable Object actual se comprobó por separado. |
| QA-07 | BLOQUEADO | Chrome y Firefox aprobados para el flujo principal. WebKit 26.0 no completó el escenario de dos turneras en la automatización táctil; no equivale a un fallo confirmado en un Safari real. Lectura asistida real: no ejecutada. |
| QA-08 | NO EJECUTADO | No se ejecutaron las duraciones de 10 min a 24 h. El lote corto duró 26 s: mediana 35 ms, p95 834 ms, p99 870 ms. RSS del ejecutor Node: 132575232 bytes; SQLite/WAL total del directorio de workerd: 29794072 bytes, incluye almacenes auxiliares. No son métricas de producción. |

Suite Node: 49 ejecutadas, 49 aprobadas, 0 fallidas al cierre. Antes de la corrección falló la regresión de reutilización del intento. El primer lote de carga también falló por un 429 legítimo al reutilizar orígenes entre tandas; se corrigieron los grupos, no los límites.

Mini Tosi: Chrome aprobó el recorrido completo con los recursos de la mascota forzados a 404 mediante interceptación local (`TOSILAB_QA_NO_MASCOT=1`). No certifica todavía el resultado de todos los fallos de JavaScript ni la interacción táctil en Safari real.

Evidencia local de carga: `tosilab-qa-1Z1OBw/resistance.json` dentro de la carpeta temporal indicada por el ejecutor. Las bases y los registros temporales quedan fuera de Git. La evidencia no incluye comprobaciones productivas ni mensajes externos.
