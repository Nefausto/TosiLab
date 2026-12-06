# Agenda de TosiLab

La agenda requiere Node.js 22.13 o posterior. Arranca el servidor desde esta carpeta en PowerShell:

```powershell
$env:TOSILAB_AGENDA_KEY = Read-Host 'Clave de la agenda' -MaskInput
node serve-tosilab.js
```

- Página de turnos: http://127.0.0.1:5184/masajes#turnos
- Panel de gestión: http://127.0.0.1:5184/agenda
- En **Agenda**, marcá la casilla de un horario libre para bloquearlo y desmarcala para volver a ofrecerlo. Los turnos pendientes y confirmados se manejan con sus propias acciones.
- En **Servicios y packs**, agregá una opción o marcala como visible. El catálogo se guarda junto a la agenda y se comparte entre la turnera de Enlaces y la de Masajes. No cambia las tarjetas informativas de la página pública.
- La base SQLite se guarda fuera de las rutas públicas. Por defecto es `.tosilab-agenda.sqlite`. Para desplegar, usá `TOSILAB_AGENDA_DB` con una ruta en almacenamiento persistente.
- Antes de compartir la agenda, bloqueá los horarios que ya tengas tomados en Google Calendar. Los cambios de Calendar se cargan manualmente.
- Los horarios son bloques de una hora, de lunes a viernes de 9 a 15 y sábados de 9 a 17. Las solicitudes pendientes expiran después de 30 minutos. Confirmá la solicitud en el panel cuando la coordines por WhatsApp.
- Para publicar la agenda usá el servidor Node con HTTPS delante y una clave fuerte. GitHub sirve para compartir el código. El HTML abierto como archivo mantiene la consulta directa por WhatsApp.
