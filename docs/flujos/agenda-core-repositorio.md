# Flujo core y repositorio

Implementación presente en el módulo `src/modules/appointments/` y la infraestructura `src/db/`. Las secuencias describen llamadas probadas con SQLite de Node; el handler HTTP que las invoque está planificado para la fase 3.

## Glosario

| Participante | Rol |
|---|---|
| Core | Aplica reglas de agenda y transforma resultados del repositorio. |
| `AppointmentRepository` | Contrato async de persistencia de turnos. |
| `SqlAppointmentRepository` | Ejecuta consultas SQL y crea identificadores UUID. |
| `SqlDriver` | Contrato para ejecutar, consultar y mutar SQL parametrizado. |
| Driver `node-sqlite` | Adapta `DatabaseSync` a `SqlDriver`. |
| Driver `durable-object` | Adapta el SQL del Durable Object a `SqlDriver`; `rowsWritten` requiere validación real. |

## Disponibilidad

```mermaid
sequenceDiagram
  participant C as "Core (disponibilidad)"
  participant R as "AppointmentRepository"
  participant S as "SqlAppointmentRepository"
  participant D as "SqlDriver"
  C->>R: "listDay(day, now)"
  R->>S: "listDay(day, now)"
  S->>S: "purgeExpired(now)"
  S->>D: "DELETE ... expires <= ?"
  S->>D: "SELECT ... WHERE day = ? ORDER BY time"
  S-->>C: "rows"
  C->>C: "schedule(day, now) y excluir rows.time"
  C-->>C: "{available, rows}"
```

### Paso a paso

1. `src/modules/appointments/appointment.service.ts`, función `availability`: recibe `repo`, `day` y `now`; solicita `listDay`. Necesita las filas vigentes para excluir horarios ocupados.
2. `src/modules/appointments/appointment.repository.ts`, método `listDay`: recibe día y reloj explícito; define el contrato que cumple el repositorio SQL.
3. `src/modules/appointments/appointment.sql-repository.ts`, método `listDay`: purga primero las reservas vencidas y luego devuelve filas ordenadas del día. La purga evita tratar holds vencidos como ocupados.
4. `src/modules/appointments/appointment.sql-repository.ts`, método `purgeExpired`, y `src/db/drivers/node-sqlite.ts`, método `run`: ejecutan `DELETE` parametrizado; el driver devuelve el número de filas afectadas.
5. El mismo `listDay` consulta `id`, `time`, `status` del día y devuelve `AppointmentRow[]` al core.
6. `src/modules/appointments/appointment.service.ts`, función `availability`, usa `schedule(day, now)` y excluye los tiempos presentes en las filas; devuelve `{ available, rows }`.

## Hold

```mermaid
sequenceDiagram
  participant C as "Core (reserva temporal)"
  participant R as "AppointmentRepository"
  participant S as "SqlAppointmentRepository"
  participant D as "SqlDriver"
  C->>C: "validar time en schedule(day, now)"
  alt "slot inválido"
    C-->>C: "{ok: false, error: slot}"
  else "slot válido"
  C->>C: "expires = now + 30 min"
  C->>R: "hold({day,time,expires}, now)"
  R->>S: "hold(input, now)"
  S->>S: "purgeExpired(now)"
  S->>D: "DELETE ... expires <= ?"
  S->>S: "crypto.randomUUID()"
  S->>D: "INSERT OR IGNORE (... ? ...)"
  D-->>S: "filas afectadas"
  S-->>C: "id o null"
  C-->>C: "{ok: true, id, holdMinutes} o error unavailable"
  end
```

### Paso a paso

1. `src/modules/appointments/appointment.service.ts`, función `hold`: valida que la hora pertenezca a `schedule(day, now)`; si no, devuelve error `slot` sin acceder al repositorio. Si es válida, calcula expiración con `holdMinutes * 60000` (30 minutos) y envía el input al repositorio.
2. `src/modules/appointments/appointment.repository.ts`, método `hold`: declara el contrato de entrada con `expires` y retorno `string | null`.
3. `src/modules/appointments/appointment.sql-repository.ts`, método `hold`: purga vencidos antes del INSERT para que un hold expirado no bloquee el mismo horario bajo `UNIQUE(day,time)`.
4. El método genera un UUID y `SqlDriver.run` ejecuta `INSERT OR IGNORE` con las columnas explícitas `id, day, time, status, expires` y estado `pending`; el número de filas afectadas determina si devuelve el UUID o `null`.
5. El core devuelve `{ ok: false, error: 'unavailable' }` si hubo conflicto; en otro caso devuelve `{ ok: true, id, holdMinutes }`.

## Block

```mermaid
sequenceDiagram
  participant C as "Core (bloqueo)"
  participant R as "AppointmentRepository"
  participant S as "SqlAppointmentRepository"
  participant D as "SqlDriver"
  C->>C: "validar time en schedule(day, now)"
  alt "slot inválido"
    C-->>C: "{ok: false, error: slot}"
  else "slot válido"
  C->>R: "block({day,time}, now)"
  R->>S: "block(input, now)"
  S->>S: "purgeExpired(now)"
  S->>D: "DELETE ... expires <= ?"
  S->>S: "crypto.randomUUID()"
  S->>D: "INSERT OR IGNORE (... status blocked, expires null)"
  D-->>S: "filas afectadas"
  S-->>C: "id o null"
  C-->>C: "{ok: true, id, holdMinutes} o error unavailable"
  end
```

### Paso a paso

1. `src/modules/appointments/appointment.service.ts`, función `block`: valida que la hora pertenezca a `schedule(day, now)`; si no, devuelve error `slot` sin acceder al repositorio. Si es válida, delega el bloqueo.
2. `src/modules/appointments/appointment.repository.ts`, método `block`: define entrada día/hora y retorno `string | null`.
3. `src/modules/appointments/appointment.sql-repository.ts`, método `block`: purga primero las reservas vencidas para liberar horarios antes de insertar.
4. Genera UUID y solicita al driver `INSERT OR IGNORE` con las mismas columnas explícitas, estado `blocked` y `expires` nulo. Devuelve UUID si hubo inserción; de lo contrario `null`.
5. El core transforma el resultado en `{ ok: true, id, holdMinutes }` o `{ ok: false, error: 'unavailable' }`.

## Confirm

```mermaid
sequenceDiagram
  participant C as "Core (confirmación)"
  participant R as "AppointmentRepository"
  participant S as "SqlAppointmentRepository"
  participant D as "SqlDriver"
  C->>R: "confirm(day,id,now)"
  R->>S: "confirm(day,id,now)"
  S->>S: "purgeExpired(now)"
  S->>D: "DELETE ... expires <= ?"
  S->>D: "UPDATE ... status pending ... ?"
  D-->>S: "filas afectadas"
  S-->>C: "boolean"
```

### Paso a paso

1. `src/modules/appointments/appointment.service.ts`, función `confirm`: recibe repositorio, día, id y `now`; delega y devuelve el booleano.
2. `src/modules/appointments/appointment.repository.ts`, método `confirm`: define el contrato de resultado booleano.
3. `src/modules/appointments/appointment.sql-repository.ts`, método `confirm`: purga antes de actualizar; un hold ya vencido no debe poder confirmarse.
4. Ejecuta `UPDATE` solo para la fila del día e id cuyo estado sea `pending`; marca `confirmed`, limpia expiración y convierte filas afectadas a booleano.

## Release

```mermaid
sequenceDiagram
  participant C as "Core (liberación)"
  participant R as "AppointmentRepository"
  participant S as "SqlAppointmentRepository"
  participant D as "SqlDriver"
  C->>R: "release(day,id,now)"
  R->>S: "release(day,id,now)"
  S->>S: "purgeExpired(now)"
  S->>D: "DELETE ... expires <= ?"
  S->>D: "DELETE ... WHERE day = ? AND id = ?"
  D-->>S: "filas afectadas"
  S-->>C: "boolean"
```

### Paso a paso

1. `src/modules/appointments/appointment.service.ts`, función `release`: recibe repositorio, día, id y `now`; delega y devuelve el booleano.
2. `src/modules/appointments/appointment.repository.ts`, método `release`: define el contrato de resultado booleano.
3. `src/modules/appointments/appointment.sql-repository.ts`, método `release`: purga primero las reservas vencidas para mantener la regla común de limpieza lazy antes de operar.
4. El método elimina la fila coincidente con día e id mediante el driver y devuelve `true` si hubo cambios, `false` en caso contrario.

## Observaciones

`confirm` solo cambia una fila pendiente; `release` elimina cualquier fila que coincida con día e id. Los drivers `NodeSqliteDriver` y `DurableObjectDriver` implementan `exec`, `all` y `run`; los valores SQL se pasan como parámetros `?`. La interfaz es async aunque los drivers SQL expongan métodos sincrónicos.

### Ejemplo temporal

En `tests/equivalence.test.ts`, `day = 2026-12-07` es lunes y el reloj se fija a `2026-12-07T13:00:00Z`, equivalente a las 10:00 en Buenos Aires. `schedule` no ofrece 10:00 porque el filtro exige `slot > time`; un hold a las 11:00 calcula expiración a las 10:30 local (13:30Z), asigna id UUID en el repositorio y devuelve `{ok: true, id, holdMinutes: 30}`. Un segundo hold del mismo día/hora devuelve `{ok: false, error: 'unavailable'}` por la restricción única.

### Cobertura y límites

`tests/equivalence.test.ts` crea bases `:memory:` separadas, fija el reloj y compara resultados lógicos del legado y del nuevo core/repositorio. Incluye disponibilidad por días, ventana pública/admin, hold y conflicto, horarios inválidos para hold y block, expiración, block, confirm, release y listado administrativo. Compara forma de UUID, no identidad idéntica de los ids.

**Limitación resuelta:** `hold` y `block` validan la pertenencia de `time` a `schedule(day, now)` antes de acceder al repositorio y distinguen `slot` de `unavailable`. El handler legado mantiene su propia validación; el handler de fase 3 deberá traducir los resultados del core a respuestas HTTP.

**Pendiente de verificar:** `DurableObjectDriver.run` usa `rowsWritten`, pero las pruebas emplean `node:sqlite`; también queda por comprobar persistencia en Durable Object real y compatibilidad con datos productivos.
