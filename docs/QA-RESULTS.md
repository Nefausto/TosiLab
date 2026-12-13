# TOSI-012: Resultados verificables

## TOSI-026 — Incidencia de DAILY (2026-12-10)

- Falló a las 19:12 (Buenos Aires), tras 12 h 15 min, 148 tandas completas, 4.896 solicitudes y 29 reinicios. Cero errores HTTP inesperados. En SQLite de la corrida original, abierta en solo lectura, `integrity_check` dio `ok`; la última visita se conservaba como `completed`, con posición 33 de 33 al ordenar igual que el perfil. El límite por página es 30.
- Corrección aislada: `qa-commercial.cjs` consulta los cursores hasta encontrar el mismo ID completado o agotar el historial; detecta cursores repetidos. Regresión con API y SQLite ficticia: segunda página aprobada; visita inexistente o cancelada siguen rechazándose. Sin cambios de producto ni migraciones.
- DAILY-PILOT nuevo: 5 tandas, 187 solicitudes, 7 reinicios, p95 HTTP 168,1 ms; auditoría independiente aprobada. DAILY de 24 h iniciado y confirmado `running` a las 19:53 del 10 de diciembre (Buenos Aires), con 133,9 GiB libres antes de arrancar y tope de 8 MiB para el registro de Wrangler. Base `0f7cc05` sin cambios de producto; hash Git del ejecutor corregido: `eaff4fef4109d1712c7926571f0ce079ecf5a361`.
- Evidencias nuevas bajo Temp: `tosilab-026-daily-pagination-1796943049227/PILOT/tosilab-qa-rRfCV5/commercial-results.json` y `tosilab-026-daily-pagination-1796943049227/DAILY/tosilab-qa-AyrkIo/commercial-results.json`. Al cierre exitoso ejecutar `node qa-certify-report.cjs <ruta-del-informe> DAILY`; no declarar aprobación hasta ese cotejo. No se repitieron INTENSIVE ni SOAK.

Fecha: 2026-12-07. Rama: `integration/consolidacion`. Corrección funcional y regresiones: `5501bee`. Node 22.13.0, Wrangler 4.171.0 y Playwright 1.58.2. Solo credenciales y orígenes ficticios. No se leyó ni se modificó la agenda productiva.

| ID | Estado | Evidencia y estado final |
| --- | --- | --- |
| QA-01 | APROBADO | Chrome 158 y Firefox 146.0.1. Retención real 201, respuesta descartada y reintento 200 con el mismo ID; segunda turnera 409. Se cotejó el enlace capturado de WhatsApp, sin enviarlo. Quedó una sola fila completada nueva y el catálogo permaneció igual. |
| QA-02 | APROBADO | Semilla 12012, 100 perfiles, 625 operaciones HTTP: 538 exitosas, 87 conflictos esperados y 0 inesperadas. En cada grupo de 2/5/10/25/50 hubo un solo ganador. 108 filas históricas en total, incluidas 3 de partida. SQLite íntegra, sin IDs duplicados ni incompatibilidades activas. |
| QA-03 | APROBADO | `agenda.test.cjs` fuerza un error SQLite al borrar el activo tras insertar el histórico; la transacción conserva el confirmado y revierte el archivo. `qa-agenda.cjs` restaura catálogo, agenda y estados originales en otra ruta y verifica la copia por HTTP y SQL. |
| QA-04 | APROBADO | Subconjunto automatizado de fechas, ventanas, franjas, servicios, tipos, precio inválido y permisos; no cambió catálogo, disponibilidad ni estado persistente. La prueba de política por origen quedó activa. No es la matriz completa de entradas. |
| QA-05 | APROBADO | Reloj controlado al límite de 30 min y conservación de 365 días en Node. En workerd real se acortó exclusivamente un vencimiento de una copia de prueba: se observó el paso a `expired` en SQLite sin consultar la API durante la espera. |
| QA-06 | APROBADO | `node qa-migrations.cjs`: dos bases en disco inicializadas con `764608f` y `358f1f7`, dos arranques de cada una, una marca por migración, precio e intervalos previos preservados, tres filas vigentes y una archivada por vencimiento; restauración previa con cuatro filas e integridad correcta. Solo SQLite local; la restauración del Durable Object actual se comprobó por separado. |
| QA-07 | APROBADO | Chrome, Firefox y WebKit en Windows completaron el flujo de ambas turneras tras corregir QA-F02. No equivale a Safari en un dispositivo real. Lectura asistida real: no ejecutada. |
| QA-08 | NO EJECUTADO | No se ejecutaron las duraciones de 10 min a 24 h. El lote corto duró 26 s: mediana 35 ms, p95 834 ms, p99 870 ms. RSS del ejecutor Node: 132575232 bytes; SQLite/WAL total del directorio de workerd: 29794072 bytes, incluye almacenes auxiliares. No son métricas de producción. |

Suite Node: 49 ejecutadas, 49 aprobadas, 0 fallidas al cierre. Antes de la corrección falló la regresión de reutilización del intento. El primer lote de carga también falló por un 429 legítimo al reutilizar orígenes entre tandas; se corrigieron los grupos, no los límites.

Mini Tosi: Chrome aprobó el recorrido completo con los recursos de la mascota forzados a 404 mediante interceptación local (`TOSILAB_QA_NO_MASCOT=1`). No certifica todavía el resultado de todos los fallos de JavaScript ni la interacción táctil en Safari real.

Evidencia local de carga: `tosilab-qa-1Z1OBw/resistance.json` dentro de la carpeta temporal indicada por el ejecutor. Las bases y los registros temporales quedan fuera de Git. La evidencia no incluye comprobaciones productivas ni mensajes externos.

## Seguimiento: fecha, recuperación y operación

- **QA-F02 (P1, commit `2981b6e`):** en `tosilab-qa-Z3msYk/browser-trace.zip` y `browser-events.ndjson`, WebKit muestra horario seleccionado, `change` tardío de fecha y, de inmediato, `click` y `submit` con horario vacío. El botón estaba asociado y habilitado, y no había un POST ni una salida a WhatsApp que pudiera bloquearse. En `tosilab-qa-w4Cclz` la regresión falló antes del cambio (`"" !== "09:00"`). En `tosilab-qa-geUt6Y` el flujo pasó tras distinguir la fecha ya cargada; Chrome, Firefox y WebKit pasaron la comprobación final con ambos tipos de cambio. Nunca se omitió la validación nativa.
- **Recuperación por HTTP real:** `qa-run.ps1 -Mode recovery`, evidencia `tosilab-qa-FyySVk`. Mismo ID y vencimiento; otro origen, datos incompatibles, ID inválido, cancelado o vencido no recuperan un turno ajeno o terminal. La prueba de expirado fuerza solo el reloj persistido de una base aislada. El origen saturado recupera su propia retención pero sigue recibiendo 429 en reservas nuevas; snapshots sin cambios después de modificar el catálogo.
- **Simulador operativo:** muestra de 7 s configurados, 63 operaciones, 51 aceptadas, 12 rechazos esperados, 0 inesperados, un reinicio y cuatro recuperaciones; p50 19 ms, p95/p99 76 ms. Ver `tosilab-qa-IoX1Xf/operations.ndjson`. QUICK quedó iniciado con informe por lote en `tosilab-qa-4GbYfT`; no confundir el avance con una aprobación de los 15 min.
- **Vencimiento sin acortar:** causa inicial y fin observables en la base del job `tosilab-qa-DOSeOP`. El ejecutor confirmó que la duración almacenada es de 30 min y quedó esperando la alarma, sin HTTP durante la espera. Resultado final pendiente: solo la aparición de `real-expiry.json` con estado `passed` demuestra la aprobación. Se cerró ordenadamente una corrida duplicada.
- **Diseño remoto:** [QA-STAGING.md](QA-STAGING.md). Nada fue provisionado. No se ejecutaron los perfiles INTENSIVE, SOAK ni DAILY.

## Punto de pausa — 2026-12-07

- Se conservan los resultados ya verificados: 49 pruebas Node; recorrido de ambas turneras en Chromium, Firefox y WebKit en Windows; auditoría de recuperación por HTTP real, restauración local y muestra operativa de 63 operaciones. No se reejecutó ninguna prueba para este punto de guardado.
- Al control de las 13:19 (Argentina), QUICK continuaba en estado `running`: 7.161 operaciones, 0 errores inesperados, 10 reinicios e integridad SQLite correcta en el último lote. No se considera aprobado hasta recuperar su resultado final.
- La retención de 30 minutos seguía en espera, con vencimiento previsto a las 13:35:48 (Argentina) y sin `real-expiry.json` final. Se mantienen ambas corridas fuera del repositorio.
- **Cierre de QUICK (13:20:48 Argentina): APROBADO.** El informe final `tosilab-qa-4GbYfT/operations.ndjson` registró 7.909 operaciones: 3.077 aceptadas, 4.832 rechazos esperados, 0 errores inesperados, 11 reinicios y 52 reintentos recuperados. SQLite íntegra, 504 registros históricos; latencias locales p50 119 ms, p95 177 ms y p99 278 ms. No se ejecutó una corrida nueva ni se cerró TOSI-012C.

## Reanudación TOSI-012C — 2026-12-08

- **Evidencia anterior recuperada:** QUICK confirmado en el NDJSON final. `tosilab-qa-DOSeOP/real-expiry.json` registra `passed`, 1.800 s, con vencimiento por alarma de workerd sin HTTP durante la espera.
- **Resistencia en curso:** INTENSIVE (7.200 s) y SOAK (28.800 s), semilla 12012, 100 clientes, concurrencia 10 y SQLite independientes. Directorios de artefactos `tosilab-qa-Tjwrhx` y `tosilab-qa-AJRWrj`, respectivamente. En el control inicial (22:49 de Argentina), 1.483 operaciones en cada corrida, cero errores inesperados e integridad correcta. No contar como aprobadas hasta que el NDJSON cierre en `passed`. DAILY no iniciado.
- **Regresión y recuperación:** `node --test agenda.test.cjs` 49/49; `node qa-migrations.cjs` verificó dos arranques y restauración de la copia para cada base histórica (`764608f`, `358f1f7`). La prueba integral Chrome / Wrangler 4.171.0 pasó en móvil emulado con Mini Tosi normal y con sus JS, CSS y sprites bloqueados. Se verificaron dos turneras, retención en competencia, destino y texto de WhatsApp interceptados, historial, catálogo, integridad SQLite y restauración por HTTP y SQL. El ZIP privado de fuentes se abrió; no es un respaldo de la agenda productiva.
- **Staging:** paquete independiente sin destinos externos, nombre y binding SQLite propios, sin rutas públicas ni versiones de vista previa. Wrangler 4.171.0 completó el dry-run. No se provisionó Cloudflare; no se ensayó PITR remoto.
- **Prueba funcional de staging:** Chrome con perfil táctil iPhone 13 y CPU emulada a 4× más lenta. Con mascota activa, desactivada y movimiento reducido: exactamente un POST y un 201 por variante, contacto local, cero solicitudes externas y cero errores de JavaScript. El primer intento, con un mismo origen, devolvió 429 en la tercera retención activa, conforme al límite; dos pasadas con orígenes ficticios separados completaron las tres variantes. La consulta final de SQLite confirmó tres IDs únicos, snapshots de duración coherentes, ningún solapamiento e `integrity_check=ok`.
- **Fluidez móvil emulada:** dos muestras de 2,6 s por configuración, con orden invertido. p95 de intervalo entre fotogramas: 9 ms activa, 8–9 ms desactivada y 8–9 ms en movimiento reducido. Hubo 1–3 intervalos de más de 50 ms con la mascota activa, 0–3 con ella desactivada y 0 en movimiento reducido. La primera muestra de cada pasada cayó a 173–180 fotogramas independientemente de la configuración que arrancó primero; no atribuir esa caída a Mini Tosi ni extrapolar a teléfonos reales.
- **Paquete por defecto:** 38 archivos con SHA-256 idénticos a la compilación previa. La variante de staging no modifica los archivos que recibe producción.

## Control de corridas prolongadas — 2026-12-08, 22:54:40 Argentina

| Perfil | Duración visible / prevista | Estado | Operaciones (aceptadas / rechazos esperados / errores) | Reinicios inducidos / reintentos recuperados | p50 / p95 / p99 | SQLite |
| --- | --- | --- | --- | --- | --- | --- |
| INTENSIVE | 9 min 05 s / 2 h | En curso | 3.924 (1.564 / 2.360 / 0) | 7 / 23 | 169 / 280 / 688 ms | OK |
| SOAK | 9 min 05 s / 8 h | En curso | 3.924 (1.564 / 2.360 / 0) | 7 / 23 | 170 / 301 / 829 ms | OK |

- Intervalo medido entre el primer y el último registro NDJSON, no duración final. Ambos procesos y sus ejecutores estaban vivos; no había cierre `passed`/`failed` ni código de salida en sus logs. No se reinició ninguna corrida. DAILY queda condicionado a dos cierres satisfactorios.
- Sin degradación sostenida en esta muestra corta: desde el control de las 22:49, el p95 acumulado bajó de 301 a 280 ms en INTENSIVE y subió de 279 a 301 ms en SOAK. El p99 subió en ambos; todavía no alcanza para concluir una tendencia.
- En cada corrida hubo 3 ocupaciones activas, 260 registros históricos de la simulación y 265 contadores temporales. Los chequeos del ejecutor no detectaron duplicados, solapamientos ni corrupción. El crecimiento de los contadores requiere revisar al menos un ciclo completo de vencimiento. El almacenamiento local llegó a unos 125 MB por corrida; unos 116 MB correspondían al archivo de trazas de Miniflare, frente a unos 0,2 MB del archivo principal de agenda, antes de sumar WAL. Vigilar el espacio durante SOAK/DAILY; no interpretar esas trazas como registros de turnos.

### Seguimiento — 22:57 Argentina

Todavía sin cierre: INTENSIVE 11:54/2 h y SOAK 11:55/8 h observados en el NDJSON. INTENSIVE registró 5.147 operaciones, SQLite OK, p50/p95/p99 de 172/279/488 ms, 339 históricos y 287 contadores. SOAK registró 5.162 operaciones, SQLite OK, 172/300/684 ms, 340 históricos y 288 contadores. En ambos: 0 errores inesperados, 3 intervalos activos, 9 reinicios inducidos y 39 reintentos recuperados. El verificador no detectó duplicados ni solapamientos. La cola de latencia bajó frente al control previo; la muestra no permite concluir comportamiento sostenido.

Los contadores bajaron entre lotes 10 veces en INTENSIVE y 12 en SOAK: hay evidencia de limpieza en operación, no de estabilización a largo plazo. Las trazas alcanzaron unos 173 MB por perfil sobre 175–177 MB totales. La unidad tenía 152,8 GiB libres al verificar. DAILY no se inició. Antes de lanzarlo tras dos cierres satisfactorios, usar una raíz nueva y vigilar cada minuto el tamaño de `state/v3/observability` y el espacio libre. Como barrera local, crear el `STOP` de esa corrida si las trazas alcanzan 25 GiB o la unidad baja de 20 GiB libres. No borrar archivos SQLite/WAL activos y registrar cualquier parada por umbral como corrida incompleta. Ese control no se activó en esta etapa.

## Fase E — Estabilidad comercial acotada

- Base de aplicación `8e728d4`, Wrangler 4.171.0. Artefacto local `tosilab-qa-1xopB0/commercial-results.json`. Aprobada en 29,6 s: 294 solicitudes, 12 tandas, 4.800 filas históricas sintéticas. Respuestas: 197 exitosas, 96 conflictos esperados y un 500 inyectado, sin errores inesperados.
- Cuatro reinicios. Cada tanda ganó una sola retención de seis, una revisión de ficha de dos, un cobro en competencia y un canje en competencia. El cobro cuyo cuerpo se descartó se recuperó sin repetirse. Fallo de asiento: no quedó cuenta ni cobro parcial y el reintento se guardó una vez.
- Conciliación: aumento de caja esperado y observado de 18.483.000 centavos, 38 movimientos únicos verificados, 4.800 filas sintéticas aún presentes, 0 solapamientos, 0 violaciones de claves foráneas e integridad SQLite OK. El canje no se sumó de nuevo a caja.
- Estadísticas, latencias hasta cabeceras: p50/p95 14,1/16,5 ms (6 consultas con base chica), 457,7/591,5 ms (36 lecturas mixtas con 4.800 filas) y 167,7/180,2 ms (2 lecturas tras reinicios). Los grupos difieren en volumen y concurrencia; no es una comparación de versiones ni un pronóstico de producción. Pico 12,8 MiB SQLite/WAL y 101,9 MiB RSS del ejecutor Node, no del Worker. La regresión Node del mismo código pasó 94/94.
- No sustituye las corridas prolongadas ni la validación de recuperación productiva. Conviene comparar rendimiento con el mismo volumen y concurrencia en la revisión final.

## Fase E — Seguridad local y navegadores

- 95/95 Node. Matriz de 12 rutas privadas sin sesión y cinco escrituras comerciales sin autorización/con cuerpo inválido, sin mostrar campos privados ni alterar los datos esperados. Paquete local: 49 archivos públicos, ninguno con nombres de bases, secretos o código de servidor. La carga de Agenda no precarga módulos ni datos comerciales.
- Chrome/Chromium 158.0.8127.108, Firefox 146.0.1 y WebKit 26.0 pasaron el recorrido integral de Wrangler local con movimiento reducido y dispositivos emulados; evidencias `tosilab-qa-pm9JVj`, `tosilab-qa-Du4oh2` y `tosilab-qa-FyXE2Y`. No equivale a Safari en iPhone, lector de pantalla ni auditoría WCAG completa.
- `node qa-local-node.cjs`: módulos JavaScript y lista pública del servidor Node, API privada sin caché y respuestas denegadas. `qa-calendar.cjs`: Calendar interceptado, cancelación compensatoria, SQLite y 503 sin caché cuando el Worker no tiene clave. `tosilab-qa-nJJfkM/commercial-results.json`: repetición comercial aprobada, incluido 500 inyectado con `no-store`.

## Fase E — Rendimiento y accesibilidad de laboratorio

Artefacto `tosilab-ui-review-A6zdYB/ui-review.json`. Copias obtenidas por `git archive`: base `ea209e3`, candidato `4a9283b`. Cinco muestras alternadas por versión: Chrome 158, Node/SQLite en memoria con credenciales ficticias, viewport emulado de 390 px, CPU 4×, 40 ms de latencia, 5 Mb/s de descarga y red externa bloqueada. Los tiempos son medianas; no son métricas de campo.

| Medición | Base | Candidato |
| --- | ---: | ---: |
| FCP / LCP del login | 416 / 416 ms | 424 / 424 ms |
| CLS del login | 0 | 0 |
| Login a agenda visible | 341 ms | 361 ms |
| Abrir Estadísticas | 295 ms | 388 ms |
| Carga inicial: solicitudes / bytes decodificados de JS+CSS | 7 / 99.060 | 7 / 120.381 |
| Hasta Estadísticas: solicitudes / bytes decodificados de JS+CSS | 9 / 113.445 | 10 / 153.580 |

Estadísticas tiene más información y continúa diferida fuera de Agenda. Cargar sus dos módulos en paralelo elimina una dependencia en cadena; la nueva vista sigue siendo más pesada que la base. El candidato previo `9813eec` tardó 440 ms de mediana en otra corrida; no aislar causalidad de esa comparación entre corridas. Lighthouse 13.6.0 devolvió `NO_FCP` para las dos versiones tras corregir el intersticial del intento anterior. No se informa puntuación, TBT ni métricas de campo de Lighthouse; las cifras de la tabla son observaciones directas.

Para repetir: Playwright 1.58.2 en PATH y `TOSILAB_QA_UI_TOOLS` apuntando al `node_modules` local de axe-core 4.14.0 y Lighthouse 13.6.0; ejecutar `node qa-ui-review.cjs`. `TOSILAB_QA_UI_MODE=accessibility` omite la comparación y Lighthouse. Cada corrida guarda un informe y capturas en un directorio temporal nuevo.

- Axe detectó primero nombres de mini calendario que no coincidían con el texto visible; se corrigieron. La pasada ampliada detectó un objetivo táctil pequeño en el enlace de la turnera desplegada; se fijó en 44 px en Inicio y Enlaces. Artefacto final `tosilab-ui-review-tuHuA5/ui-review.json`, candidato `adfcde8`: 52 combinaciones de ruta/diálogo y ancho (390/1440), sin infracciones automáticas ni desbordamiento horizontal detectado. Permanecen comprobaciones manuales de contraste, atributos ARIA y coincidencia de nombres señaladas como incompletas por axe. No es una certificación ni sustituye lector de pantalla o Safari físico.
- Regresión posterior a los ajustes de Agenda y carga de Estadísticas: 95/95 Node y Wrangler/Chromium aprobó la reserva, WhatsApp interceptado, Calendar simulado y restauración aislada (`tosilab-qa-lCpvhL`).

## Fase E — Ficha financiera y regresión final

- Código de gestión `9c8ebda`: 96/96 Node. La ficha calcula importes sobre todo el historial conservado y explícitamente vinculado; la prueba incluye 34 turnos ficticios, paginación, permisos, fusión, desvinculación, devoluciones y vouchers sin doble cobro.
- `node qa-agenda.cjs` con Wrangler 4.171.0: Chrome, Firefox y WebKit pasaron la regresión y la apertura/refresco de pagos en la ficha, sin desbordamiento a 320 px. También aprobaron destino y texto de WhatsApp interceptado, Calendar simulado, integridad SQLite y restauración aislada. Artefactos: `tosilab-qa-2ZnTcO`, `tosilab-qa-GxwfWH` y `tosilab-qa-QDm10x`. El recorrido corrió en el worktree con los cambios preexistentes de Mini Tosi, que no forman parte del candidato de gestión.
- `node qa-migrations.cjs`: fixtures históricos `764608f` y `358f1f7`, dos arranques y comprobación de la copia de reversión por fixture, aprobados (`tosilab-migrations-qdi6jZ`). No se usó una base de producción ni se ensayó PITR remoto.

## Estabilización posterior a la entrega

- 97/97 pruebas Node, incluido el circuito privado completo y la conciliación de una seña reenviada, pago de saldo, comisión, canje, ficha y meta; SQLite íntegra.
- Wrangler local: SMOKE comercial aprobado en 34,1 s, cuatro reinicios y un error deliberado recuperado. `qa-calendar.cjs` aprobó con destino simulado. `qa-migrations.cjs` aprobó la recuperación de una migración interrumpida y el arranque repetido en dos fixtures.
- Chrome/axe: 130 combinaciones sin infracciones automáticas tras ampliar el enlace de consulta. Lighthouse volvió a informar `NO_FCP`; se guardaron métricas alternativas. Evidencias brutas, latencias y resultados pendientes en [Estabilización](STABILIZATION.md).
