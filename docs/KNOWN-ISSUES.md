# TOSI-012: Fallos y pendientes

## Estado del candidato integral

El [cierre vigente](CIERRE-PUBLICACION.md) reemplaza la planificación histórica de staging remoto de este archivo: la vista es exclusivamente local, y la recuperación local no certifica PITR remoto. INTENSIVE, SOAK y el DAILY corregido se verificaron sobre el candidato anterior, no sobre el cierre integral.

| Pendiente | Consecuencia |
| --- | --- |
| Safari/iPhone y VoiceOver físicos | Confirmar los recorridos del panel integrado, no solo la aprobación previa de Mini Tosi. |
| Lighthouse devuelve `NO_FCP` en los dos lados | No hay puntuación válida; se informan las mediciones directas de Chromium y el informe separado de axe. |
| Sin Billing Read ni exportación productiva verificada | No autorizar migración, cambio de plan ni publicación integral hasta controlar cuotas, permisos y respaldo. |
| Multisesión, conciliación de Calendar y datos de salud | Permanecen fuera de la escritura productiva; ver los motivos y las ramas preservadas en el cierre. |

## Registro histórico de TOSI-012

| ID | Severidad | Estado | Detalle |
| --- | --- | --- | --- |
| QA-F01 | P1 | APROBADO tras corrección | Si el Worker guardaba y se perdía la respuesta, el cliente no recuperaba el código. Ahora el mismo intento recupera la retención pendiente sin duplicarla, consumir otro intento ni extenderla. La ruta anterior sigue aceptando solicitudes sin identificador. No cambia el esquema. |
| QA-F02 | P1 | APROBADO en WebKit tras corrección | La traza mostró que el botón y el formulario sí emitían `click` y `submit`. Un evento `change` tardío de la misma fecha vaciaba el horario justo antes de enviar. La regresión ahora distingue un evento redundante de una fecha realmente distinta. Safari en dispositivo real sigue sin certificarse. |
| QA-F03 | P2 | NO EJECUTADO | Dos pérdidas consecutivas y recarga total de la pestaña no tienen recuperación automática; la pantalla indica consultar por WhatsApp si el horario figura ocupado. No se guarda información personal para reanudar tras recarga. |

## Puertas de publicación

- QUICK y vencimiento real de 30 minutos: aprobados. Pendientes: cierre de INTENSIVE y SOAK, DAILY, y variantes de carrera con cambios simultáneos de catálogo/horarios.
- Pendientes manuales: lector de pantalla y Safari/iOS reales; no se certifica rendimiento en teléfonos físicos con emulación.
- Bloqueantes: habilitar staging privado en la cuenta de pruebas confirmada, ensayar PITR de Cloudflare allí, y verificar bindings, secretos y ventana de recuperación productivos. El paquete local y el dry-run no verifican el acceso remoto. Los datos restaurados localmente y el código desplegado son respaldos distintos.
- Decisión: la candidata queda **NO APTA para publicar** según la matriz solicitada. La integridad local comprobada es positiva, pero no reemplaza las comprobaciones pendientes.
