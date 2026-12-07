/** Valor admitido en parámetros SQL. */
export type SqlValue = string | number | null;
/** Operaciones SQL necesarias para turnos. */
export interface SqlDriver {
  exec(sql: string): void;
  all<T>(sql: string, ...params: SqlValue[]): T[];
  run(sql: string, ...params: SqlValue[]): number;
}
