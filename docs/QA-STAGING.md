# TosiLab: preproducción preparada localmente (sin provisionar)

## Aislamiento

- Preferir una cuenta Cloudflare de pruebas separada. El Worker propuesto es `tosilab-staging`; su binding `CALENDAR` apunta a una clase SQLite declarada en ese mismo Worker. No se configura `script_name`, `environment` ni un ID de namespace productivo. Se declara su propia migración inicial `v1` con `new_sqlite_classes: ["BookingCalendar"]`. No se exportan datos reales.
- Configuración separada: `wrangler.staging.jsonc`, `name: "tosilab-staging"`, `workers_dev: false`, `preview_urls: false`, sin rutas al comienzo. Los assets salen de una carpeta de staging independiente, no de `.cloudflare-public`. Las versiones y URLs de preview no se consideran automáticamente privadas. Referencia: [Cloudflare: workers.dev y Cloudflare Access](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/).
- Secretos independientes: valores ficticios nuevos para ambos nombres requeridos. El token de despliegue se limita a la cuenta de staging; no debe tener acceso a producción. Se verifica el ID de cuenta antes de cualquier operación remota.
- Antes de habilitar un hostname dedicado, protegerlo entero con Cloudflare Access, incluidos API y assets; probar que un navegador no autorizado no reciba contenido. No reutilizar rutas del sitio real.
- `node reorganizar.cjs --staging` construye `.cloudflare-staging/` (ignorada por Git). Sustituye la salida de WhatsApp y los enlaces externos por `/qa-contact`; no manda mensaje, número ni código en la URL de prueba. Rechaza destinos de red residuales en HTML, CSS y JS, y agrega CSP de mismo origen y `noindex` como defensas adicionales. Sin bandera, el empaquetado de producción sigue usando `.cloudflare-public/`.
- El dry-run de Wrangler 4.171.0 se verificó localmente. Cloudflare Access todavía no está configurado: CSP y `noindex` no protegen el acceso. No adjuntar hostnames hasta confirmar la cuenta y la política.

## Procedimiento propuesto

Solo después de autorización y cumplimiento de las barreras anteriores. No correr estos comandos con `wrangler.jsonc` de producción.

```powershell
node reorganizar.cjs --staging
if ($LASTEXITCODE -ne 0) { throw 'El paquete de staging no está validado' }
npx --yes wrangler@4.171.0 deploy --dry-run --config .\wrangler.staging.jsonc
# Solo para preparar el futuro acceso remoto:
$env:CLOUDFLARE_ACCOUNT_ID = Read-Host 'ID de la cuenta Cloudflare de staging'
npx --yes wrangler@4.171.0 whoami
```

1. Revisar la identidad, el nombre exacto del Worker, los assets sin salidas reales y el binding SQLite propio en la revisión del paquete. Cancelar ante un ID, un hostname, un binding o un recurso de producción. El dry-run no verifica permisos remotos ni ejecuta migraciones.
2. Una vez autorizado, crear la configuración remota y los secretos vía Dashboard **del Worker staging**, no copiar valores entre entornos. Validar que la versión inicial apunte a almacenamiento nuevo. Luego adjuntar la ruta privada ya protegida y sembrar mediante solicitudes sintéticas autenticadas.
3. Antes de aplicar código que migre datos, registrar el SHA, versión activa y bookmark PITR del objeto de staging. Confirmar que se puede recuperar una copia de ese objeto en la ventana autorizada y ensayar respaldo/restauración solo allí. Las migraciones de aplicación son `catalog-v2`, `interval-v3` y `states-v4`; no reutilizar namespace ni cambiar su tag de infraestructura para ejecutar una migración de aplicación.
4. En un despliegue futuro autorizado, invocar `npx --yes wrangler@4.171.0 deploy --config .\wrangler.staging.jsonc --message "TOSI-012 source:<SHA>"`. Guardar SHA, versión, cuenta, namespace, configuración y resultado. Comprobar que las dos turneras, el panel y la API privada coincidan con SQLite.
5. Si falla solo el código, revertir a una versión compatible de staging. Si falla el dato, no confiar en el rollback del Worker: pausar escrituras, registrar el estado actual y acordar la restauración PITR contra el objeto de staging, probando disponibilidad e integridad antes de reabrir.

Referencias oficiales: [configuración de Wrangler](https://developers.cloudflare.com/workers/wrangler/configuration/), [migraciones de Durable Objects](https://developers.cloudflare.com/durable-objects/reference/durable-objects-migrations/) y [recuperación PITR](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/#pitr-point-in-time-recovery-api).
