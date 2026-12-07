# TOSI-012: Fallos y pendientes

| ID | Severidad | Estado | Detalle |
| --- | --- | --- | --- |
| QA-F01 | P1 | APROBADO tras corrección | Si el Worker guardaba y se perdía la respuesta, el cliente no recuperaba el código. Ahora el mismo intento recupera la retención pendiente sin duplicarla, consumir otro intento ni extenderla. La ruta anterior sigue aceptando solicitudes sin identificador. No cambia el esquema. |
| QA-F02 | P1 | APROBADO en WebKit tras corrección | La traza mostró que el botón y el formulario sí emitían `click` y `submit`. Un evento `change` tardío de la misma fecha vaciaba el horario justo antes de enviar. La regresión ahora distingue un evento redundante de una fecha realmente distinta. Safari en dispositivo real sigue sin certificarse. |
| QA-F03 | P2 | NO EJECUTADO | Dos pérdidas consecutivas y recarga total de la pestaña no tienen recuperación automática; la pantalla indica consultar por WhatsApp si el horario figura ocupado. No se guarda información personal para reanudar tras recarga. |

## Puertas de publicación

- Pendientes: lector de pantalla real, Safari/iOS real, finalización de QUICK y del vencimiento real de 30 minutos, perfiles restantes y variantes de carrera con cambios simultáneos de catálogo/horarios. No afirmar cobertura completa de duplicados, errores, compatibilidad ni aislamiento visual de Mini Tosi.
- Aún no se ha verificado en esta etapa la recuperación PITR de Cloudflare ni la preparación productiva de bindings y secretos. Los datos restaurados localmente y el código desplegado son respaldos distintos.
- Decisión: la candidata queda **NO APTA para publicar** según la matriz solicitada. La integridad local comprobada es positiva, pero no reemplaza las comprobaciones pendientes.
