// One SQLite file in the data folder. Uses the SQLite built into Node, so there is nothing to compile or install.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const MIGRATIONS: string[] = [
  `CREATE TABLE files (id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
   CREATE TABLE tabs (id TEXT PRIMARY KEY, file_id TEXT NOT NULL REFERENCES files(id) ON DELETE CASCADE, format TEXT NOT NULL, title TEXT NOT NULL, position INTEGER NOT NULL);
   CREATE INDEX tabs_file ON tabs(file_id, position);
   CREATE TABLE documents (tab_id TEXT PRIMARY KEY REFERENCES tabs(id) ON DELETE CASCADE, state BLOB NOT NULL, preview TEXT NOT NULL DEFAULT '', updated_at INTEGER NOT NULL);
   CREATE TABLE snapshots (id TEXT PRIMARY KEY, tab_id TEXT NOT NULL REFERENCES tabs(id) ON DELETE CASCADE, run_id TEXT, label TEXT NOT NULL, state BLOB NOT NULL, created_at INTEGER NOT NULL);
   CREATE INDEX snapshots_tab ON snapshots(tab_id, created_at);
   CREATE TABLE runs (id TEXT PRIMARY KEY, tab_id TEXT NOT NULL REFERENCES tabs(id) ON DELETE CASCADE, instruction TEXT NOT NULL, scope_label TEXT, model TEXT NOT NULL,
     status TEXT NOT NULL, decision TEXT NOT NULL, activity TEXT, summary TEXT, error TEXT, changed TEXT NOT NULL DEFAULT '[]', created_at INTEGER NOT NULL, finished_at INTEGER);
   CREATE INDEX runs_tab ON runs(tab_id, created_at);
   CREATE TABLE providers (id TEXT PRIMARY KEY, kind TEXT NOT NULL, label TEXT NOT NULL, base_url TEXT, model TEXT NOT NULL, key_enc BLOB, is_default INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);`,
  `ALTER TABLE providers ADD COLUMN effort TEXT NOT NULL DEFAULT 'default';`,
  `ALTER TABLE documents ADD COLUMN thumb TEXT;`,
  `UPDATE tabs SET title = 'Doc' WHERE title = 'doc';`,
  // Keys for programs that use the API, and the answers kept so that a request sent twice is done once.
  `CREATE TABLE api_keys (id TEXT PRIMARY KEY, name TEXT NOT NULL, hash TEXT NOT NULL UNIQUE, hint TEXT NOT NULL, access TEXT NOT NULL, files TEXT, created_at INTEGER NOT NULL, expires_at INTEGER, last_used_at INTEGER);
   CREATE TABLE repeats (key TEXT PRIMARY KEY, request TEXT NOT NULL, status INTEGER NOT NULL, body TEXT NOT NULL, created_at INTEGER NOT NULL);
   CREATE INDEX repeats_age ON repeats(created_at);`,
  // A key that an assistant got by sign-in (OAuth): the client it belongs to, and the tokens, which change each hour.
  `ALTER TABLE api_keys ADD COLUMN client TEXT;
   ALTER TABLE api_keys ADD COLUMN refresh TEXT;
   ALTER TABLE api_keys ADD COLUMN refresh_before TEXT;
   ALTER TABLE api_keys ADD COLUMN rotated_at INTEGER;
   ALTER TABLE api_keys ADD COLUMN token_expires_at INTEGER;
   CREATE INDEX api_keys_refresh ON api_keys(refresh);`,
];

export type Db = DatabaseSync;

export function openDb(dataDir: string): Db {
  mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(join(dataDir, 'telloffice.db'));
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 4000;');
  const { user_version: at } = db.prepare('PRAGMA user_version').get() as { user_version: number };
  for (let v = at; v < MIGRATIONS.length; v++) {
    db.exec('BEGIN');
    try { db.exec(MIGRATIONS[v]!); db.exec(`PRAGMA user_version = ${v + 1}`); db.exec('COMMIT'); }
    catch (e) { db.exec('ROLLBACK'); throw e; }
  }
  return db;
}
