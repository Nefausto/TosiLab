# TOSI-012: Fallos y pendientes

| ID | Severidad | Estado | Detalle |
| --- | --- | --- | --- |
| QA-F01 | P1 | APROBADO tras corrección | Si el Worker guardaba y se perdía la respuesta, el cliente no recuperaba el código. Ahora el mismo intento recupera la retención pendiente sin duplicarla, consumir otro intento ni extenderla. La ruta anterior sigue aceptando solicitudes sin identificador. No cambia el esquema. |
| QA-F02 | P2 provisional | BLOQUEADO | La automatización de WebKit no completó el segundo envío de Enlaces. Reproducir manualmente con Safari/iOS antes de atribuirlo a la aplicación y confirmar severidad real. |
| QA-F03 | P2 | NO EJECUTADO | Dos pérdidas consecutivas y recarga total de la pestaña no tienen recuperación automática; la pantalla indica consultar por WhatsApp si el horario figura ocupado. No se guarda información personal para reanudar tras recarga. |

## Puertas de publicación

- Pendientes: lector de pantalla real, verificación manual móvil para WebKit, resistencia prolongada, variantes de carrera con cambios simultáneos de catálogo/horarios y ensayos de interrupción durante una migración. No afirmar cobertura completa de duplicados, errores, compatibilidad ni aislamiento visual de Mini Tosi.
- Aún no se ha verificado en esta etapa la recuperación PITR de Cloudflare ni la preparación productiva de bindings y secretos. Los datos restaurados localmente y el código desplegado son respaldos distintos.
- Decisión: la candidata queda **NO APTA para publicar** según la matriz solicitada. La integridad local comprobada es positiva, pero no reemplaza las comprobaciones pendientes.
