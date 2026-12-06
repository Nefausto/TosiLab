# Changelog — TosiLab

Este registro contiene hechos verificados, no un historial supuesto. No se asignan versiones semánticas.

## 2026-12-06 — Planificación de TOSI-010
- Se agregó a ROADMAP.md una etapa futura para Mini Tosi y sus seis entregas TOSI-010A a TOSI-010F.
- Se documentaron dependencias de seguridad, integridad y funcionamiento; no se crearon recursos visuales ni se hicieron cambios funcionales.

## 2026-12-06 — Planificación de TOSI-011
- Se registró en ROADMAP.md la tarea pendiente para alternar la visibilidad de la contraseña del panel administrativo.
- No se modificó la interfaz ni la lógica de autenticación; la implementación queda supeditada al cierre de TOSI-009.

## 2026-12-06 — Consolidación parcial
- .gitignore ahora excluye .env, .env.*, .dev.vars y .dev.vars.*; mantiene permitidos .env.example y .dev.vars.example. Las reglas SQLite y artefactos existentes se conservaron.
- Se creó un respaldo privado verificado en C:\Users\faust\.codex\backups\TosiLab\TosiLab-pre-reconcile-2026-12-06.zip; excluye .git, secretos, bases y artefactos generados.
- Se configuró origin como https://github.com/Nefausto/TosiLab.git y se ejecutó git fetch origin; no se hizo merge, rebase, reset, checkout, commit, push ni despliegue.
- main local y origin/main no tienen base común: rev-list --left-right --count devuelve 1 12. Los archivos compartidos de aplicación coinciden tras normalizar finales de línea, salvo README y .gitignore; styles.css solo tenía diferencia CRLF/LF.
- Solo están localmente cuatro documentos (AGENTS.md, AUDITORIA.md, CHANGELOG.md, ROADMAP.md) y dos logos heredados. No hay rutas del árbol de origin/main ausentes en el árbol de trabajo actual.
- Cloudflare permitió consultar el Worker tosilab, su código y los deployments. La versión activa listada fue implementada desde Dashboard el 2026-12-06T21:18:32Z; no tiene una asociación verificable a un commit. No se modificó Cloudflare.
- En el árbol actual ni en los nombres de archivos de las referencias Git consultadas se encontraron archivos sensibles rastreados; los patrones de credenciales comprobados no dieron coincidencias. La base local de vista previa sigue ignorada.
- node --test agenda.test.cjs: 4 aprobadas, 0 fallidas. git diff --check: sin errores. Verificación HTTP local previa: 5 rutas respondieron 200 con SQLite en memoria y sin crear turnos.
- TOSI-009 sigue EN CURSO; el respaldo y las comprobaciones no resuelven el historial desconectado ni asocian el bundle de producción con un commit.

## 2026-12-06 — Consolidación documental
- Se verificó localmente node --test agenda.test.cjs: 4 pruebas aprobadas, 0 fallidas.
- Se creó AGENTS.md con reglas para cambios, seguridad, pruebas, documentación y despliegues.
- Se creó ROADMAP.md con fases para TOSI-001 a TOSI-009, dependencias, aceptación, pruebas y reversión.
- Se creó CHANGELOG.md para registrar cambios verificables en adelante.
- Se actualizó README.md como índice de documentación.
- Se amplió AUDITORIA.md con comprobaciones de GitHub, Cloudflare, archivos ignorados y ejecución HTTP local aislada.
- El servidor local devolvió HTTP 200 en Enlaces, Masajes, Agenda y catálogo público usando SQLite en memoria y una clave ficticia; no se generaron turnos.
- No se hicieron cambios funcionales, migraciones, commits, push ni despliegues.
- Punto de referencia remoto consultado: Nefausto/TosiLab, main en 764c2627c7a82e01b54b5e8dcdf64eb221a7858e. Los hashes de las fuentes de aplicación revisadas coinciden con ese árbol; README local es distinto.
- HEAD local observado: 0319c4d0f053471c63ada2baeeb9303e9962d837, sin remote configurado. No se verificó el contenido desplegado de Cloudflare por falta del permiso de lectura de Workers.

## 2026-12-06 — Integración local de TOSI-009
- Se creó el worktree `integration/consolidacion` basado en `origin/main` y se trasladaron README.md, AGENTS.md, AUDITORIA.md, ROADMAP.md, CHANGELOG.md y .gitignore.
- Se archivaron, sin alterar los originales, dos logos PNG no referenciados en `archive/legacy-logos/`, fuera de los recursos públicos.
- Se documentaron resultados actuales de Cloudflare, reglas para próximas tareas, pruebas y estado parcial de TOSI-009.
- Respaldo privado comprobado: 33 entradas, SHA-256 `4F709982EB3493943BFC96A839DCEEAE806FA4D9BB519B9DDDB3CB4B63B8E86C`.
- La versión activa de Cloudflare fue publicada desde Dashboard y no tiene SHA verificable; una versión anterior está anotada con `764c262`. No se modificó producción.
- `node --test agenda.test.cjs`: 4 aprobadas, 0 fallidas. Se ejecutó smoke test local con clave ficticia y SQLite en memoria, sin turnos reales. No hubo cambios funcionales.
- Se autorizó crear un commit local en `integration/consolidacion`; no se hizo push, merge a main ni despliegue.
