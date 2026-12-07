# Arquitectura

## Estado de las capas

| Capa | Implementación comprobada | Responsabilidad |
|---|---|---|
| HTTP legado | `agenda.js`: `createAgenda`, `handleAgenda`, `json`, `readBody` | Validar ruta, autorización y entrada; aplicar reglas y producir respuestas. |
| Core | `src/modules/appointments/appointment.service.ts`: `availability`, `hold`, `block`, `confirm`, `release`; `src/modules/appointments/appointment.schedule.ts`: `schedule`; `src/modules/appointments/appointment.rules.ts` | Reglas sin transporte ni SQL. `now` se recibe como parámetro. |
| Repositorio | `src/modules/appointments/appointment.repository.ts`: `AppointmentRepository`; `src/modules/appointments/appointment.sql-repository.ts`: `SqlAppointmentRepository` | Contrato async y persistencia SQL; el repositorio genera UUID y devuelve `string | null` al crear. |
| Driver | `src/db/sql-driver.ts`: `SqlDriver`; `src/db/drivers/node-sqlite.ts`: `NodeSqliteDriver`; `src/db/drivers/durable-object.ts`: `DurableObjectDriver` | Adaptar operaciones parametrizadas a SQLite de Node o SQL del Durable Object. |
| Handler nuevo | No existe en esta fase | **Planificado, fase 3**: adaptador HTTP entre petición y core/repositorio. |
| Astro | Solo spike descrito en `spike/RESULTADO.md`; no hay aplicación Astro del producto | Integración elegida; implementación planificada en fase 4. |

El módulo `src/modules/appointments/` reúne reglas, servicio, tipos y repositorio de turnos. La infraestructura SQL reside en `src/db/`: el módulo depende de ella, pero los drivers no dependen del módulo de turnos.

## Modelo y persistencia

La tabla `appointments` tiene `id`, `day`, `time`, `status`, `expires`, restricción `UNIQUE(day,time)` y estados `pending`, `confirmed`, `blocked`. Las consultas de `SqlAppointmentRepository` usan placeholders `?`; `INSERT OR IGNORE` enumera explícitamente las columnas `id`, `day`, `time`, `status` y `expires`, delega la unicidad al índice y evita un patrón susceptible a carreras de check-then-insert. La lista explícita permite agregar columnas compatibles sin romper estos insertos; `OR IGNORE` no silencia errores de cantidad de valores. El id lo crea el repositorio con `crypto.randomUUID`; el core no genera ids. Las operaciones del contrato son async.

La purga lazy de filas `pending` vencidas forma parte de cada operación de lectura/escritura del repositorio, antes de operar. El `now` explícito del core permite determinar horarios y expiración sin tomar el reloj dentro de esas reglas. La fila vencida puede permanecer en disco hasta la siguiente operación.

## Decisiones

| Decisión | Alternativa descartada | Porqué |
|---|---|---|
| Variante A: Astro con `@astrojs/cloudflare` y un solo Worker que exporta `BookingCalendar`. | Variante B: Astro estático con Worker propio, conservada como respaldo. | El spike confirmó A en local; la convivencia requiere validación de deploy real. B se adopta si A falla. |
| Fase 2 mantiene `agenda.js` intacto y compara dos implementaciones por equivalencia. | Hacer que el legado delegue inmediatamente en el core/repositorio. | Mantener una referencia ejecutable y poder detectar cambios de comportamiento antes del reemplazo de fase 3. |
| El repositorio genera UUID y `hold`/`block` devuelven `string | null`. | Id generado por core o por la base de datos. | Mantiene el core sin ids, conserva formato UUID y evita depender de una generación/`RETURNING` no verificada en Durable Objects. |
| Contrato de repositorio async. | Interfaz sincrónica. | Aprobado para que los llamadores esperen la persistencia y permitir adaptadores distintos. |
| Purga lazy dentro del repositorio. | Purga en handler/core o tarea periódica. | Evita que una fila vencida impida reservar el mismo horario; ocurre antes de operaciones relevantes. |
| Core recibe `now` por parámetro. | Leer el reloj dentro de las reglas. | Hace explícita la dependencia temporal y facilita pruebas deterministas. |
| Caracterización antes de refactorizar y equivalencia posterior. | Cambiar el legado sin comparación. | Fija el comportamiento observable y contrasta las implementaciones. |
| BookingCalendar y migración v1 son intocables. | Renombrar o reemplazar clase/migración. | Su identidad está ligada a la persistencia de producción. |
| SQL parametrizado con `?`. | Interpolar datos en sentencias. | Separar valores de SQL y reutilizar el contrato de driver. |

## Limitaciones y verificaciones pendientes

- Resuelta: `hold` y `block` del core comprueban que `time` pertenezca a `schedule(day, now)` antes de acceder al repositorio y distinguen `slot` de `unavailable`. El handler legado conserva su validación; el futuro handler deberá traducir los resultados del core a HTTP.
- `rowsWritten` de `DurableObjectDriver.run` no está validado en un Durable Object real; la suite usa `node:sqlite`.
- La persistencia de holds, compatibilidad con datos productivos y despliegue real de la variante A siguen pendientes de verificación.
- No se afirma equivalencia para aspectos fuera de los escenarios de `tests/equivalence.test.ts`.