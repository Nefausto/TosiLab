# Revisión local de seguridad y privacidad

Alcance: TOSI-019 a TOSI-025 y regresión de Agenda/Calendar. Todos los registros y credenciales de prueba son ficticios. No evalúa el Worker productivo, la configuración remota de Cloudflare ni el Apps Script real.

| Control | Evidencia y límite |
| --- | --- |
| Autorización e identificadores | Las API comerciales siguen bajo autorización de servidor. La matriz local comprueba lecturas y escrituras sin sesión, incluyendo una consulta al ID de una ficha existente. Los endpoints de catálogo y disponibilidad no muestran contacto, caja, consentimientos ni claves internas. El rol sigue siendo administrador único; no se añadieron usuarios ni permisos. |
| Cuerpos, SQL y presentación | Los módulos revisados validan entradas, vinculan parámetros SQL en consultas y reservan interpolaciones para listas cerradas, nombres internos de tablas y marcadores de parámetros. La interfaz comercial usa texto para etiquetas y valores de datos; el único `innerHTML` en el panel revisado es un SVG constante. No es una prueba exhaustiva de todas las superficies históricas. |
| Importes, duplicados y concurrencia | Centavos enteros y revisiones o claves idempotentes según la operación. La prueba comercial comprueba caja y SQLite tras cobros y canjes concurrentes, reintentos y una transacción interrumpida. |
| Caché y errores | API normal y errores genéricos del Worker usan `Cache-Control: no-store`. El modo deshabilitado se verificó en workerd sin un secreto configurado. El servidor Node también devuelve `no-store` en la API. |
| Secretos, assets y registros | Inspección de archivos rastreados y paquete local: 0 nombres sensibles rastreados, 49 archivos públicos y ningún archivo privado en la lista empaquetada. No aparecieron en el log local las marcas ficticias de contacto/credencial examinadas. Esto no sustituye revisar políticas y exportaciones de logs en Cloudflare. |
| Exportaciones y mensajería | CSV con campos agregados y etiquetas fijas, sin datos de fichas, importes individuales ni mensajes. El flujo de WhatsApp se interceptó; los borradores privados exigen consentimiento vigente y nadie recibe mensajes automáticamente. Calendar se probó con un destino simulado, sin añadir datos comerciales o de seguimiento a la integración. |

## Conservación y decisiones antes de publicar

- **Agenda:** mantener la limpieza existente de retenciones y registros terminales con fechas fiables. Los históricos no verificables no se reconstruyen ni se completan por inferencia. El expediente operativo no debe convertirse en una ficha clínica.
- **Clientes y seguimiento:** conservar solo el contacto necesario durante la relación. Archivar al finalizar el uso operativo; no equivale a eliminar ni a renovar el consentimiento. Antes de habilitar una depuración, acordar un período para tareas resueltas y fichas inactivas, revisar vínculos con turnos y finanzas y preparar el procedimiento de acceso, rectificación y supresión. No se aplica automáticamente el plazo de Agenda a estas tablas.
- **Finanzas, vouchers y señas:** conservar movimientos y correcciones con sus vínculos necesarios para conciliación y obligaciones aplicables. Evitar duplicar datos de contacto en informes. Los plazos fiscales o contractuales y el tratamiento de solicitudes de supresión se deben confirmar con el responsable antes de aprobar un borrado; no hay purga automática.
- **Analítica:** prototipo deshabilitado fuera de local. Los identificadores siguen siendo seudónimos mientras puedan vincularse a eventos de agenda. Antes de activarlo públicamente: consentimiento opcional y revocable, aviso, plazos separados para identificadores, vínculos y agregados, medidas de supresión y revisión real de privacidad/rendimiento. Los límites del prototipo no son plazos de conservación productivos.

Referencias para la revisión previa a cualquier activación: [Ley 25.326, texto actualizado](https://www.argentina.gob.ar/normativa/nacional/64790/actualizacion) y [orientación de la AAIP](https://www.argentina.gob.ar/aaip/datospersonales/derechos).

**TOSI-026:** al preparar staging no se heredan secretos de agenda, Cloudflare ni Calendar. Los resultados de carga solo incluyen conteos, latencias y métricas de SQLite; no incluyen cuerpos, contactos ni consentimientos. Las respuestas privadas de staging local se comprobaron con `no-store`, y la analítica quedó deshabilitada. Se sigue conservando el historial de tareas resueltas sin purga. Esto no valida los controles de acceso y logs del staging remoto, todavía no creado.
