# TOSI LAB: próximos pasos de Agenda

## TOSI-018: diagnóstico de Calendar con el propietario

1. En el proyecto de Apps Script, abrir **Ejecuciones** y buscar `doPost` a la hora de la **confirmación**, no de la solicitud. Anotar si hubo ejecución y si terminó correctamente, sin copiar cargas, datos privados ni secretos.
2. En **Implementar > Administrar implementaciones**, comprobar que la aplicación web activa use la URL `/exec` (no `/dev`), la versión esperada y una cuenta autorizada. La llamada del Worker no inicia sesión interactivamente; no debilitar las reglas de la organización para que funcione.
3. En **Configuración del proyecto**, revisar el huso `America/Argentina/Buenos_Aires` y dónde configura el script el ID del calendario y el token. En Calendar, **Configuración > [calendario] > Integrar calendario**, comparar el ID en privado. Verificar que la cuenta de ejecución pueda modificar eventos sin compartir el calendario públicamente.
4. En Cloudflare, **Workers & Pages > tosilab > Settings > Variables and Secrets**, comprobar que ambos bindings sean secretos. El panel no deja volver a leer sus valores: cotejar la URL y el token con la copia privada usada al configurarlos. Si no existe esa copia, no dar por confirmada la coincidencia ni rotar los secretos como parte de esta auditoría.
5. Sin ejecución: revisar URL, despliegue y acceso. Con error: revisar permisos y el JSON. Si fue exitosa: comprobar calendario de destino y buscar por franja y servicio. Un timeout puede haber creado un evento sin guardar el ID: no repetir CREATE para averiguarlo.

[Panel de Apps Script](https://developers.google.com/apps-script/guides/dashboard) · [Configuración de aplicaciones web](https://developers.google.com/apps-script/guides/web) · [Auditoría y conciliación](GOOGLE-CALENDAR-AUDITORIA.md).

**Prueba E2E preparada, sin ejecutar.** Autorizar staging con su propio SQLite, una implementación independiente de Apps Script y un calendario privado vacío, todos con secretos distintos. Usar datos ficticios: solicitar sin confirmar, confirmar, crear manual confirmado, renombrar, completar, cancelar y registrar ausencia. Verificar un evento por turno, el mismo ID al editar, que solo se borren eventos sintéticos y que la reserva siga en SQLite ante un fallo. Probar una respuesta ambigua y un evento eliminado localmente antes de reconciliar; nunca usar el calendario real.

**Diseño de Agenda e Historial.** Estados: Sincronizado, Pendiente, Error, No corresponde y Requiere revisión. Persistir revisión, operación e ID externo por turno, y mostrar solo motivos seguros. La conciliación manual, autorizada y con vista previa, busca una referencia externa estable: cero coincidencias verificadas permiten crear, una permite vincular, múltiples dejan el turno en revisión. Serializar por turno/revisión y evitar CREATE automático ante resultado ambiguo. No borrar eventos automáticamente. No implementado.

## TOSI-027: arquitectura de packs para la siguiente fase

Mismo Durable Object y SQLite. Una intención temporal y una sola transacción para validar y retener todos los intervalos elegidos, incluidos solapamientos internos y con turnos individuales. Un ID de intento recupera el mismo lote ante pérdida de respuesta; el vencimiento libera el lote completo. Al confirmar, guardar contrato con instantáneas y cupos numerados. Los cupos sin coordinar no ocupan agenda. Vincular ficha explícitamente; Agenda muestra cada cita, Historial conserva cambios y Clientes muestra realizadas, reservadas y sin coordinar. Ocultar el selector de plan cuando el servicio define la frecuencia.

Finanzas registra el importe del contrato una sola vez y concilia los movimientos externos contra esa cuenta; no duplicar el importe en las sesiones ni en Estadísticas. Sin pagos en línea. Calendar usa un ID separado por sesión confirmada, ninguno para cupos pendientes. Conservar historial y valores previos sin inventar datos. Antes de implementar: cerrar vigencia, ausencias/cancelaciones, máximo de lote y reglas de reembolso/canjes; probar transacciones, contabilidad y restauración aislada. [Modelo y criterios](PACKS-Y-NOMBRE-DISENO.md). No implementado.

## TOSI-030: reprogramación desde Agenda

- Modal privado: fecha, hora, servicio, duración permitida por el servicio, cliente y observaciones administrativas. No enviar notas a Calendar. La disponibilidad preliminar no garantiza el guardado.
- Guardar con ID de turno estable, revisión esperada e idempotencia. En una sola transacción: releer estado, validar calendario, solapes, preparación, servicio y vigencia del pack, excluyendo el propio turno. Un fallo revierte toda la operación y conserva el turno original. Guardar revisiones auditables, separadas de la ficha pública; no cambiar precios históricos ni movimientos de caja automáticamente.
- Un turno de pack mantiene su cupo; moverlo no consume otro. Programar un cupo sin coordinar es una operación aparte. No cambiar de pack desde el editor de turno.
- Si hubo commit y el turno confirmado tiene ID, actualizar el mismo evento de Calendar. Una falla externa no revierte la reserva válida en SQLite: mostrar error y conciliar sin crear a ciegas.
- Probar carreras, permisos, turno original intacto, precio/saldos, packs, actualización del mismo ID y fallos ambiguos. Reversión: desactivar la acción y conservar revisiones, sin cambiar el esquema ni eventos por un rollback de código. Pendiente de aprobación técnica e implementación.

## Vista LAN temporal de Mini Tosi

Abrir `http://192.168.100.3:5398/enlaces` en Safari conectado a la misma red Wi-Fi que la PC. La vista solo sirve archivos públicos de la copia que contiene las tres correcciones; Agenda, scripts privados y API devuelven 404. No carga SQLite. Revisar WhatsApp y el borde del icono, la V de Visitar TosiLab, degradado al deslizar y respuesta táctil. No probar una reserva con datos reales en esta vista sin API. Si la IP de la PC cambia, usar su IP privada actual; no abrir puertos en el router ni desactivar el firewall.
