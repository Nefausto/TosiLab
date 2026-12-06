import type { SqlDriver, SqlValue } from '../sql-driver';
interface Cursor { toArray(): unknown[]; rowsWritten: number }
interface DurableSql { exec(sql: string, ...params: SqlValue[]): Cursor }
// rowsWritten must be verified in a real Durable Object; Vitest uses node:sqlite.
export class DurableObjectDriver implements SqlDriver {
  /** Recibe el SQL del Durable Object. */
  constructor(private readonly sql: DurableSql) {}
  /** Ejecuta SQL sin resultados. */
  exec(sql: string) { this.sql.exec(sql); }
  /** Consulta filas SQL. */
  all<T>(sql: string, ...params: SqlValue[]): T[] { return this.sql.exec(sql, ...params).toArray() as T[]; }
  /** Ejecuta una mutación y devuelve filas afectadas. */
  run(sql: string, ...params: SqlValue[]): number { return this.sql.exec(sql, ...params).rowsWritten; }
}
