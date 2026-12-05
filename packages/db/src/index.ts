import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export type SqlValue = string | number | null | bigint;

/** SQLite connection used by the local publishing ledger. Schema belongs to LocalService. */
export class AppDb {
  private readonly sqlite: DatabaseSync;
  constructor(file: string) {
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    this.sqlite = new DatabaseSync(file);
    this.sqlite.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
  }
  run(sql: string, params: SqlValue[] = []): void {
    this.sqlite.prepare(sql).run(...params);
  }
  get<T>(sql: string, params: SqlValue[] = []): T | undefined {
    return this.sqlite.prepare(sql).get(...params) as T | undefined;
  }
  all<T>(sql: string, params: SqlValue[] = []): T[] {
    return this.sqlite.prepare(sql).all(...params) as T[];
  }
  transaction<T>(fn: () => T): T {
    this.sqlite.exec('BEGIN IMMEDIATE');
    try { const value = fn(); this.sqlite.exec('COMMIT'); return value; }
    catch (error) { this.sqlite.exec('ROLLBACK'); throw error; }
  }
}
export function openDb(file: string): AppDb { return new AppDb(file); }
