# Anamnesis: revisión local

Abrir **Ficha de anamnesis** desde el menú del servidor local descrito en [Entrega para Massi](ENTREGA-MASSI.md). Usar exclusivamente datos y archivos ficticios. El editor permite seleccionar la persona, completar la ficha, guardar, volver a abrir y retirar o descargar un adjunto PDF o imagen de ejemplo. El navegador usa una base IndexedDB separada para esta revisión; los adjuntos de prueba no llegan al servidor y se pueden quitar junto con la ficha.

El código previo de SQLite permanece en `agenda-intake.cjs`, sin importación en el Worker ni en el servidor local. Sus pruebas invocan el contrato histórico mediante un servidor temporal. No se registra la ruta `/api/agenda/admin/intake` ni se ejecutan sus migraciones. El esquema UI ampliado no es todavía un contrato de almacenamiento aprobado.

Antes de cargar información real: autenticación individual, permisos por ficha y adjunto, auditoría de lecturas y escrituras, retención y borrado, revisión de archivos, respaldo y recuperación, consentimiento y alcance profesional. No inferir diagnósticos ni emitir recomendaciones clínicas desde este prototipo.
