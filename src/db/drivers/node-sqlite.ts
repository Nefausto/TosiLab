import type { DatabaseSync } from 'node:sqlite';
import type { SqlDriver, SqlValue } from '../sql-driver';
export class NodeSqliteDriver implements SqlDriver {
  /** Recibe la base SQLite. */
  constructor(private readonly db: DatabaseSync) {}
  /** Ejecuta SQL sin resultados. */
  exec(sql: string) { this.db.exec(sql); }
  /** Consulta filas SQL. */
  all<T>(sql: string, ...params: SqlValue[]): T[] { return this.db.prepare(sql).all(...params) as T[]; }
  /** Ejecuta una mutación y devuelve filas afectadas. */
  run(sql: string, ...params: SqlValue[]): number { return Number(this.db.prepare(sql).run(...params).changes); }
}
