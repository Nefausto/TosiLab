# Estabilización de la gestión TOSI LAB

Seguimiento actual: **TOSI-026 — Validación preproducción**. Baseline en `da06e38`: 97/97; tras añadir la prueba del límite de Estadísticas: 98/98.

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
