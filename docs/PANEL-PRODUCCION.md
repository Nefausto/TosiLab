# Panel operativo: salida progresiva

## Inventario al 12/12/2026

Este inventario refleja el checkpoint del 12/12. El estado del dominio y la versión de reversión del candidato actual están en [Cierre de publicación](CIERRE-PUBLICACION.md#conservar-el-dominio-al-publicar).

El dominio oficial devuelve HTTP 200 en `/agenda` y en el catálogo público. Cloudflare informa la versión activa `58ea2a11-f05f-4995-95e1-23eef4098bf2` al 100 %. El menú de ese HTML contiene Agenda, Historial, Servicios, Disponibilidad y Estadísticas; `/api/agenda/admin/clients` respondió 404 sin iniciar sesión. No se hicieron escrituras de prueba en producción.

| Módulo | Estado del candidato de salida | Ola |
| --- | --- | --- |
| Agenda | Funcional y probado en local. La versión publicada tiene el flujo anterior. Reprogramación ampliada queda en su rama verificada. | 1 |
| Historial | Funcional y probado. Incluye filtros y sumas de importes históricos y potenciales, que no se confunden con caja. | 1 |
| Clientes | Funcional y probado. Fichas administrativas persistentes, sin información clínica. No está en el menú publicado. | 1 |
| Servicios y packs | Catálogo funcional y probado. Los packs de catálogo no representan contratación ni control de varias sesiones. | 1 |
| Horarios y disponibilidad | Funcional y probado. Agenda y ambas turneras comparten SQLite. | 1 |
| Finanzas | Funcional y probado con operaciones ficticias en el candidato; no procesa pagos. | 1 |
| Vouchers | Funcional y probado localmente: emisión, canje, fechas y plantilla. Cerrar prueba manual de emisión/exportación y fecha de vencimiento en iPhone. | 2 |
| Estadísticas | Disponible en producción con otro código; candidato funcional. Pendiente medir volumen esperado y cuotas en la cuenta. | 2 |
| Captación | Funcional para enlaces, QR y registro administrativo. La analítica pública queda desactivada. Pendiente revisión manual de destino y privacidad. | 2 |
| Biblioteca | Funcional y probada en modo consulta con 400 ejercicios. No se habilita edición solo por navegador; la edición compartida requiere SQLite. | 2 |
| Pacientes y Rutinas | Prototipo local separado. El menú indica «En desarrollo» y no permite operaciones sobre fichas. | Posterior |
| Anamnesis y adjuntos | Implementación local aislada, sin revisión de privacidad ni alcance profesional para datos reales. | Posterior |
| Packs multisesión | En desarrollo en otra rama, no incluido en el paquete. | Posterior |

La ola indica el orden de validación y activación, no que la app tenga interruptores independientes por módulo. Este candidato incluye los módulos administrativos verificados y la biblioteca en consulta. Si alguno debe quedar inaccesible en la primera publicación, preparar y probar un control del lado servidor, además de ocultar el acceso en el menú; no usar CSS como autorización.

## Puertas antes de producción

1. Identificar el commit limpio y respaldado, el Worker `tosilab`, el objeto SQLite correcto y la versión anterior elegible para reversión. Se vieron el binding `CALENDAR` y los nombres de los secretos, no sus valores. Confirmar que el paquete conserva el mismo binding y no trae Design Lab, anexos, fixtures ni credenciales.
2. Verificar plan y consumo en la cuenta. Esta conexión no cuenta con permiso de facturación y el Worker informa el modelo `standard`: eso no prueba Free ni autoriza contratar o cambiar un plan. Revisar solicitudes/CPU del Worker, solicitudes del Durable Object y lecturas, escrituras y tamaño de SQLite. Contrastar con los límites de [Workers](https://developers.cloudflare.com/workers/platform/pricing/) y [Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/). La latencia local no demuestra consumo de CPU productiva.
3. Obtener una [exportación SQLite del objeto productivo](https://developers.cloudflare.com/api/tooling/durable-objects/export/) desde una sesión de la cuenta autorizada. Conservarla fuera del repo, en almacenamiento privado. Rechazar exportaciones incompletas; comprobar checksum, `PRAGMA integrity_check` y `PRAGMA foreign_key_check` sin imprimir registros. La conexión actual no pudo consultar SQLite productiva. El ensayo con bases ficticias confirma el procedimiento local, no un respaldo actual de producción.
4. Acordar la ventana de publicación, el punto de recuperación de datos y quién controla las escrituras. Ante un fallo, mantener la ventana cerrada y elegir reversión de código o recuperación de datos por separado. [Volver a una versión de Worker](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/) no revierte SQLite ni Calendar. No crear un endpoint público de mantenimiento.
5. Autorizar la publicación del SHA y su alcance exacto. Después de activar, comprobar HTTPS, acceso privado, catálogo y disponibilidad sin crear turnos ficticios en producción; registrar SHA, versión activa, alcance, respaldo y versión de reversión. No cambiar DNS, plan ni secretos como parte implícita de la publicación.

No se creó staging remoto. Design Lab descartado. La primera publicación aún no se ejecutó.

**Verificación del paquete:** 114 pruebas Node, dos migraciones con restauración ficticia y regresión Chromium/Wrangler a 390 y 1440 px. Se verificaron ambas turneras con WhatsApp interceptado, SQLite, navegación por grupos, carga de la biblioteca tras autenticarse y ausencia de controles de edición en el paquete operativo. No sustituye Safari/VoiceOver físico ni una comprobación de cuotas de la cuenta.
