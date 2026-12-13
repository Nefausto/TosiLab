# Estabilización de la gestión TOSI LAB

**Corte de solo lectura para consolidación:** INTENSIVE (snapshot `a759ddb`) seguía en ejecución a los 100 min 12,6 s de 120 min: 14.087 HTTP, 4.009 errores esperados, 0 inesperados y 25 reinicios. SQLite OK, sin solapamientos ni violaciones de claves foráneas, 2.507 operaciones financieras verificadas, 4.800 históricos intactos, 50 contadores y 235,3 MiB de estado pico. Latencias HTTP p50/p95/p99: 29,3/570,6/661,6 ms. Estado del supervisor `46461ec`: `waiting-intensive`; sin evidencia de finalización de SOAK o DAILY. No se tocaron procesos, snapshots, SQLite ni evidencias. El [plan separado](CONSOLIDACION-CANDIDATO.md) espera resultados terminales y no traslada aprobaciones a otro SHA.

Seguimiento actual: **TOSI-026 — Validación preproducción**. Baseline en `da06e38`: 97/97; seguimiento de la etapa a continuación. No confundir las pruebas locales con aprobación para publicar.

**Continuación:** INTENSIVE no fue interrumpido. Último corte documentado: 20 min 10,8 s, 101 tandas, 2.855 solicitudes, 809 rechazos esperados y cero inesperados; 507 operaciones financieras comprobadas, 4.800 registros de volumen intactos, SQLite íntegra, cero solapamientos o referencias inválidas. p50/p95/p99 de Estadísticas en la ventana: 477,8/623,7/631,2 ms. Estado 53,2 MiB y RSS pico del ejecutor 103,6 MiB. Son datos parciales; no se certifica INTENSIVE con este corte.

**Secuencia local:** `qa-certification.ps1` observa el informe existente sin interactuar con el proceso. Si INTENSIVE no termina en `passed`, o el cotejo final en SQLite falla, no inicia otros perfiles. Si pasa, ejecuta por orden un piloto DAILY de 65 s, SOAK de 8 h, DAILY de 24 h, comparación de Estadísticas y regresión final. Supervisor iniciado con el snapshot limpio `46461ec`, PID inicial 16116 y estado observado `waiting-intensive`; en Temp, `tosilab-026-sequence-81b26c1433d543a0a579079ff59280b8/results/certification.json` señala la fase y sus evidencias. Un archivo `STOP` en la raíz de **results** impide comenzar la siguiente fase; para parar la corrida activa de SOAK/DAILY, usar además el `STOP` del subdirectorio que el ejecutor imprime. No se debe crear un `STOP` para el INTENSIVE en curso. No volver a correr una fase fallida solo para sustituir el resultado.

**DAILY ampliado (pendiente de piloto):** alterna altas con visitas de identidades ficticias reutilizadas, comprueba el historial por ficha y revisiones concurrentes, verifica que no haya horarios el domingo, crea y alterna seguimientos pendientes/postergados/resueltos, registra una seña reenviada con el mismo ID y cancela el saldo con un segundo asiento. Mantiene una venta/canje por voucher y compara caja real con la suma prevista, sin incluir canjes como ingresos. El tope sigue en ocho operaciones concurrentes y hasta 288 tandas; con la mezcla ampliada se estiman unas 10.000 solicitudes. No usa credenciales de pago ni envía mensajes. El piloto de 65 s sirve para validar el escenario, no para aprobar 24 h.

**Comparación posterior:** `qa-ui-review.cjs` en modo `statistics` toma 10 muestras alternadas de `da06e38` y el candidato, con 5.000 históricos ficticios idénticos, red/CPU fijadas y registro de recursos, script y layout. El banco Node repite 41 muestras por volumen en cada commit después de DAILY, sin otras corridas. El rechazo 422 de 20.001+ filas sigue siendo correcto y no debe interpretarse como informe vacío. Una evolución futura posible sería particionar por fecha y combinar agregados con numeradores/denominadores explícitos, índices justificados y pruebas de paridad de cobertura y retención; hasta entonces, acotar el rango. No se añadió agregación persistente ni caché.

Para staging remoto, aislamiento, PITR, iPhone y Calendar privado, ver el [procedimiento de autorización](PREPROD-RUNBOOK.md). No se realizó ningún cambio remoto.

## TOSI-026: matriz de aprobación

| Requisito | Resultado | Evidencia | Estado | Bloqueo |
| --- | --- | --- | --- | --- |
| INTENSIVE (2 h) | Corrida independiente iniciada desde `a759ddb`. Primer control: 43 solicitudes, 8 rechazos esperados, 0 inesperados, p50/p95/p99 18,7/535,2/537 ms, 3 reinicios, SQLite OK y sin solapamientos ni huérfanos. | `tosilab-026-intensive-97356a7032834e6d9b4572286d853e3e/results/tosilab-qa-NtmMAg/commercial-results.json` y `commercial-checkpoints.ndjson` en Temp; PID inicial 31148 | En curso al checkpoint | Falta cierre definitivo y verificar operaciones reales, recursos y tendencia |
| SOAK (8 h) | No iniciado para no compartir recursos con INTENSIVE. | Perfil con base separada, controles de memoria, disco y reinicios | Pendiente | Cierre y análisis de INTENSIVE |
| DAILY (24 h) | No iniciado. Se amplió el escenario con altas, recurrencia, seguimientos, franjas cerradas, señas, saldos y vouchers. | Perfil y límites definidos; aún sin resultado de piloto | Pendiente | INTENSIVE, piloto DAILY y SOAK aprobados |
| Prueba piloto | Primer intento rechazó una comisión anterior a la fecha de la sesión ficticia; artefacto conservado, sin alterar la regla. Piloto corregido: 134 HTTP, 33 errores esperados, 0 inesperados, 6 reinicios, 22 movimientos conciliados, p50/p95/p99 22/635,8/644 ms, SQLite OK. | `tosilab-qa-vKdttA` y `tosilab-qa-PCzanE` en Temp | Aprobado tras corregir el escenario; no sustituye un perfil largo | Sin bloqueo para iniciar INTENSIVE |
| Estadísticas | Medición con 100 a 25.000 filas y optimización sin cambiar la definición ni el límite de respuesta. | `node qa-statistics-profile.cjs`, tabla abajo y prueba de 20.000/20.001 | Verificado en servidor local | Repetir Chrome frío y aislar ejecución de gráficos en staging |
| Recuperación | Dos bases históricas, fallo de migración y arranque repetido; caída de escritura financiera en piloto y fallo de canje con nuevo manejador sobre la misma base. Se preserva el crédito, el movimiento y la caja. | 99/99 Node, `tosilab-migrations-RgppGN`, pilotos y restauración SQLite previa | Verificado localmente | PITR en staging y conciliación tras restauración remota |
| Google Calendar | Casos simulados: fallos ambiguos sin reintento, referencia conservada y DELETE compensatorio. El reinicio no repite la confirmación guardada; un evento sin ID conocido todavía requiere conciliación manual. | `agenda-calendar.test.cjs`, `qa-calendar.cjs`, [procedimiento](GOOGLE-CALENDAR.md) | Verificado en local; Apps Script real pendiente | Calendario privado y autorización explícita |
| Staging | Paquete y servidor loopback en la configuración separada: catálogo ficticio 200, fichas sin sesión 401 y sin caché, conversión apagada 404 y contacto local. | `qa-staging.cjs check/serve`; sin recursos en Cloudflare | Preparado localmente | Crear entorno remoto protegido solo con autorización |
| Privacidad | Sin nuevas fuentes, datos clínicos, destinatarios ni accesos a proveedores financieros; sin borrar seguimientos resueltos ni habilitar conversión. | Regresiones de autorización, exportación agregada y [revisión de seguridad](SECURITY-REVIEW.md) | Aprobación local acotada | Revisar controles, registros y retención del entorno remoto |
| iPhone / publicación | Safari físico y VoiceOver no ejecutados. | Guía manual y plan de rollback más abajo | Pendiente | Intervención del propietario y autorización |

**Riesgos abiertos.** Alto: resistencia comercial sin cierre y restauración remota no demostrada. Medio: tiempo de Estadísticas bajo carga, cobertura de DAILY y conciliación de un evento de Calendar cuyo ID se pierde tras un fallo ambiguo. Bajo: Lighthouse no dio FCP válido en la comparación anterior. No se detectó una vulnerabilidad crítica nueva en las comprobaciones ejecutadas; no es una auditoría externa.

### Estadísticas: comparación del servidor local

41 muestras por volumen tras 3 de calentamiento, mismo fixture en SQLite en memoria y reloj fijo, antes y después del ajuste. Valores HTTP simulados sin transferencia, en ms (p50/p95/p99). La instrumentación separa preparación/lectura SQL (incluye materialización Node), serialización y tiempo restante (agregación y otras tareas del manejador).

| Filas | Antes | Después | Respuesta |
| --- | --- | --- | --- |
| 100 | 6,47 / 7,79 / 8,12 | 6,38 / 7,90 / 9,10 | 200; 4.685 B |
| 1.000 | 36,65 / 39,36 / 43,02 | 29,92 / 33,90 / 34,36 | 200; 4.768 B |
| 5.000 | 161,47 / 175,40 / 183,80 | 134,96 / 142,87 / 150,61 | 200; 4.777 B |
| 10.000 | 320,99 / 343,22 / 465,38 | 260,78 / 298,84 / 360,31 | 200; 5.092 B |
| 25.000 | 170,41 / 208,10 / 222,11 | 2,29 / 3,19 / 3,30 | 422 intencional; 38 B |

El recorte de la proyección JavaScript evitó copiar campos sin uso; el chequeo liviano evita materializar 20.001 filas y consultar atribución cuando se excede el límite. A 10.000 filas la mediana de SQL fue 153,76 → 168,56 ms (la verificación cuesta una lectura adicional), el resto bajó de 166,07 a 92,19 ms y JSON se mantuvo en ~0,09 ms. El plan usa índices de atribución y finanzas y escanea el intervalo pedido; no se agregaron índices ni cachés. A 100 filas no se observa un beneficio claro. No es una nueva medición de los 311 → 426 ms de navegador: esos valores incluían transferencia, módulos e inicialización del panel. No se midió aisladamente el tiempo de gráficos.

### iPhone real: comprobaciones del propietario (pendientes)

1. Abrir la URL de staging protegida en Safari y confirmar que el dominio **no** es `tosilab.com.ar`. Usar solo la clave y los datos de prueba. En Configuración → Accesibilidad → VoiceOver, activarlo y volver a Safari.
2. Recorrer login, mostrar/ocultar clave y navegar entre Agenda, Clientes, Finanzas, Vouchers y Estadísticas. Confirmar que VoiceOver anuncia sección activa, estado, campo, botón y error sin tener que adivinar por el color.
3. En Agenda crear un bloqueo ficticio, abrir y cerrar su modal y verificar el regreso del foco al botón que lo abrió. Probar el selector de fecha y hora. En Clientes crear una ficha ficticia con nombre largo; con teclado virtual abierto, verificar que Guardar, Cancelar y avisos se puedan encontrar.
4. Registrar una seña ficticia en Finanzas y emitir, registrar la venta externa y canjear un voucher ficticio. Confirmar que cada acción se realiza una vez, que los avisos se anuncian y que no se abre un sitio de cobros ni WhatsApp real.
5. En Estadísticas cambiar el período, revisar la tabla alternativa al gráfico y volver atrás. Probar orientación horizontal, zoom, movimiento reducido y áreas táctiles. Registrar versión de iOS, pasos, resultado y captura sin credenciales. WebKit y axe de laboratorio no acreditan esta lista.

**Comandos preparados para staging:** `node qa-staging.cjs check` o `npm exec --offline --package=wrangler@4.171.0 -- node qa-staging.cjs serve` con Wrangler previamente disponible. Empaqueta un snapshot de Git en una carpeta temporal, rechaza rutas, configuración de enlace remoto y webhook, elimina variables heredadas y no permite pasar comandos adicionales. El único comando de Wrangler es `dev --local` en loopback con persistencia nueva; no puede aplicar una migración remota.

Alcance local: candidato `9c8ebda`, documentación `5d26fc8`, rama `integration/consolidacion`. Los cambios de Mini Tosi permanecen aparte. No se publicaron cambios ni se usaron datos, secretos, webhooks o pagos productivos.

## Estado y severidad

| Severidad | Hallazgo / evidencia | Estado |
| --- | --- | --- |
| Alto | No se ensayó la recuperación puntual de Durable Objects en un namespace remoto aislado ni se demostró resistencia comercial prolongada. La copia SQLite y los reinicios locales no reemplazan esas pruebas. | Bloquea recomendar producción |
| Medio | Axe reportó el enlace «Consultar sin elegir horario» a 320 px en Inicio y Enlaces; la corrección reserva 44 px para el enlace compartido de la turnera. | Corregido en la hoja de estilos |
| Medio | Estadísticas sigue más lenta. El candidato muestra más información y no repite la solicitud de estadísticas en el primer acceso. En la comparación fría, el JSON pasó de 1.972 a 3.847 bytes; hay un módulo adicional de 10.222 bytes y el DOM pasó de 244 a 426 nodos. La espera de cabeceras fue de unos 40 ms en ambos, bajo latencia emulada; no aísla CPU/SQL. | Medir con volumen fijo y tiempos de ejecución en staging |
| Medio | Si se marca un turno futuro como completado, Estadísticas cuenta el estado operativo, pero Finanzas y la meta de sesiones todavía no lo incluyen a la hora de corte. El recorrido normal concilia cuando transcurre el turno. | No se cambió la regla; acordar si bloquear cierre anticipado o comunicar la diferencia |
| Bajo | Lighthouse devolvió `NO_FCP` con dos commits, aunque Chrome registró contenido y CLS. No se identificó la causa. | Usar métricas directas y repetir Lighthouse en otro entorno |

En el alcance local revisado no se identificó una vulnerabilidad crítica ni una pasarela de pago. El flujo de Finanzas/Vouchers registra hechos externos en SQLite; «Mercado Pago» y «Transferencia» son etiquetas de método, no conectores. No hay formularios de tarjeta, destino de un proveedor financiero ni llamadas salientes en los módulos financieros. Las acciones de interfaz hablan de registrar cobros, pagos y reembolsos. El webhook de Google Calendar es independiente de las finanzas.

| Módulo | Verificación de estabilización |
| --- | --- |
| Agenda y TOSI-018 | Retenciones concurrentes y confirmación; workerd interceptó CREATE demorado y DELETE compensatorio. Node cubre resultados ambiguos en CREATE y UPDATE sin reintentos. |
| TOSI-019 Clientes | Alta, asociación explícita, ficha, historial, pagos; en carga ganó una sola revisión concurrente. |
| TOSI-020 Captación | Descubrimiento declarado y privado, consultable desde la misma ficha. |
| TOSI-021 Finanzas | Seña repetida con un solo asiento, saldo, comisión impaga hasta registrar el pago, caja conciliada, respuesta perdida y fallo de escritura recuperados. |
| TOSI-022 Vouchers | Venta anotada y canje sin duplicar ingreso; dos canjes concurrentes no consumen dos veces el crédito. |
| TOSI-023 Fidelización | Tarea ficticia del mismo cliente; borradores no se envían. |
| TOSI-024 Conversión | Apagada por defecto y fuera de loopback. Se conserva el límite: sin activación pública. |
| TOSI-025 Objetivos | Meta mensual contrastada con la sesión realizada y el resto del circuito. |

## Resistencia comercial

| Perfil | Duración máxima | Límites de diseño y escenario |
| --- | --- | --- |
| SMOKE | 120 s | Ejecutor actual: 12 tandas, 4.800 históricos sintéticos, SQLite/WAL 64 MiB, estado total 128 MiB, memoria del ejecutor 512 MiB, 256 MiB libres, HTTP 6 s. |
| INTENSIVE | 2 h | Base aislada por perfil, hasta 12 operaciones simultáneas, 2 GiB de estado y 10 GiB libres. Incluir cambios de catálogo, pagos/comisiones, canjes, exportación y fallo de escritura periódicos. |
| SOAK | 8 h | Base única y carga moderada con hasta 8 operaciones simultáneas, reinicios inducidos cada 30 minutos, 4 GiB de estado y 15 GiB libres. Medir crecimiento de SQLite/WAL y observabilidad aparte. |
| DAILY | 24 h | Base única y carga baja con picos de hasta 8 operaciones simultáneas, 8 GiB de estado y 20 GiB libres. Solo arrancar tras INTENSIVE/SOAK aprobados. |

En TOSI-026 el ejecutor conserva una sola base por perfil, IDs deterministas, sin colisiones por tanda, y reutiliza horarios solo después de cerrar los registros anteriores. El piloto de 35 s no cuenta como perfil prolongado. Controla los siguientes límites antes de iniciar:

| Perfil | Cadencia y tope | Concurrencia máxima | Controles de caja e integridad |
| --- | --- | --- | --- |
| INTENSIVE | 2 h, hasta 600 tandas cada 12 s (aprox. 18.000 HTTP) | 11 | Cada 25 tandas y al terminar |
| SOAK | 8 h, hasta 480 tandas cada 60 s (aprox. 14.500 HTTP) | 8 | Cada 30 tandas y al terminar |
| DAILY | 24 h, hasta 288 tandas cada 300 s (aprox. 8.700 HTTP) | 8 | Cada 6 tandas y al terminar |

Límites de estado y espacio libre: tabla anterior. Rastros de Wrangler acotados a 8 MiB, RSS del ejecutor a 512 MiB, HTTP a 6 s. Las métricas se guardan en un JSON parcial y una línea por checkpoint; no se trazan cuerpos HTTP. Si se alcanza el límite de trazas o estado, falla una invariante o tres tandas consecutivas superan p95 de 1.200 ms en Estadísticas, se registra el fallo y se detiene. Para una parada controlada, crear un archivo vacío `STOP` en el subdirectorio `tosilab-qa-*` anunciado por el proceso: termina la tanda en curso, concilia, detiene Wrangler y registra `stopped`. No borrar SQLite/WAL activos. Las pruebas TOSI-012 no sustituyen estas corridas. No iniciar DAILY hasta que INTENSIVE y SOAK cierren en `passed`.

Lanzamiento local: `pwsh -NoProfile -File .\qa-run.ps1 -Mode commercial -Profile INTENSIVE -Background`. Usa versiones fijadas, Worker en loopback y credenciales ficticias. Secuencia de certificación: INTENSIVE, luego SOAK sin competir con otros perfiles, luego DAILY si ambos pasan.

**SMOKE aprobado:** 34,1 s, 294 solicitudes (197 éxitos, 96 conflictos esperados y un 500 inducido), 4.800 históricos intactos, cuatro reinicios, una respuesta descartada recuperada por idempotencia y una escritura fallida revertida antes de reintentar. SQLite íntegra, cero solapamientos, cero violaciones de claves foráneas y 38 operaciones financieras únicas verificadas. Caja: +18.483.000 centavos exactos. Latencias HTTP p50/p95/p99: 39,9/587,7/1.366,6 ms. El p95 de Estadísticas con 4.800 filas y carga mixta fue 1.366,9 ms (p99 1.367,5), frente a 591,5 ms del checkpoint anterior; no se aisló el origen de la diferencia, ni tres tandas seguidas cruzaron el umbral. Pico del estado local 12,95 MiB y del ejecutor Node 104,2 MiB RSS. No equivale a consumo del Worker remoto. Evidencia: `tosilab-qa-ysyn8M/commercial-results.json`.

**Regresión de datos:** 97/97 Node. En dos bases históricas, se interrumpió `attribution-v8` antes de escribir su marca; no quedaron tablas parciales, el siguiente arranque completó la migración y otro arranque no la duplicó. Se comprobó la copia anterior, catálogo, intervalos, estados y claves foráneas. Se verificaron las marcas aplicables desde Calendar hasta Metas; `local-funnel-v13` queda fuera del arranque normal.

**Navegador:** comparación de cinco muestras alternadas a 390 px, Chrome, CPU 4× y red emulada idénticas. De `ea209e3` a `5d26fc8`, mediana de apertura de Estadísticas: 311 → 426 ms; FCP del acceso a Agenda: 424 → 432 ms, CLS 0. No equivale a latencia del Worker. Resultado Lighthouse `NO_FCP` en ambos. Tras corregir el área táctil de consulta en las tres páginas (`1912527` y `691fe0a`), axe completó 130 combinaciones a 320/390/768/1024/1440 y 45 comprobaciones de navegación, sin infracciones automáticas ni desbordamientos. Quedan verificaciones manuales de contraste y nombres/atributos accesibles. Informes temporales `tosilab-ui-review-aFLO4k/ui-review.json` y `tosilab-ui-review-Pg8kMt/ui-review.json`; capturas `metas-320.png` a `metas-1440.png` en el segundo directorio.

## Privacidad, iPhone y staging

- **Retención:** conservar la política existente de turnos (retenciones temporales y terminales fiables) y archivar fichas sin borrar automáticamente. Mantener finanzas y vouchers separados de historiales operativos, con plazos por definir conforme a la conciliación y obligaciones aplicables. Seguir conservando tareas resueltas sin purga automática. Conservar evidencia mínima de consentimiento y revocación con acceso restringido. No definir un plazo productivo de analítica ni habilitarla sin aviso, consentimiento revocable, procedimiento de supresión y aprobación.
- **iPhone físico:** en Safari probar vertical/horizontal y zoom; VoiceOver en login, navegación, turnera, mensajes de estado y modales, incluido retorno del foco. Verificar selector de fecha, teclado virtual, gráficos con su tabla equivalente, texto largo, acciones próximas, inhabilitación y movimiento reducido. Usar staging y datos ficticios; WebKit de escritorio no lo reemplaza.
- **Staging:** partir de `wrangler.staging.jsonc` y `node reorganizar.cjs --staging`. El empaquetado desde una copia limpia y la inspección de configuración pasaron: nombre separado, carpeta de assets distinta, sin rutas públicas, previews, webhook ni binding a otro Worker. Usar un directorio nuevo con `wrangler dev --local --config wrangler.staging.jsonc --persist-to <directorio-aislado>` y secretos ficticios. Para la validación remota futura, definir el aislamiento de acceso antes de crear recursos. El simulador de Calendar deberá cubrir resultado ambiguo, ausencia de reintentos, ID y conciliación; solo con autorización usar un calendario de prueba independiente sin datos reales.
- **Respaldo y publicación:** fijar SHA limpio y registrar versión actual y punto de restauración antes de la primera ejecución que migre. En staging, probar restauración y comprobar snapshots, claves foráneas, agenda y caja. Volver al código anterior no revierte SQLite ni los eventos de Calendar. Si es necesario recuperar datos, detener escrituras, conservar las posteriores al respaldo y conciliar antes de aplicar PITR. Ver [Agenda](../AGENDA.md) e [informe de entrega](MASTER-REVIEW.md).
