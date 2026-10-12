import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import Database from 'better-sqlite3';

const path = process.env.TRADERIFT_DB_PATH || '/data/traderift.sqlite';
mkdirSync(dirname(path), { recursive: true });
const sqlite = new Database(path);
sqlite.pragma('journal_mode = WAL');
sqlite.exec(`
  CREATE TABLE IF NOT EXISTS arena_requests (
    owner_market TEXT PRIMARY KEY, id TEXT NOT NULL UNIQUE,
    player TEXT NOT NULL, market TEXT NOT NULL, amount TEXT NOT NULL,
    expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL,
    status TEXT NOT NULL, round_id TEXT
  );
  CREATE TABLE IF NOT EXISTS arena_operator_health (
    id INTEGER PRIMARY KEY, last_seen INTEGER NOT NULL,
    ready INTEGER NOT NULL, reason TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS demo_players (
    id TEXT PRIMARY KEY, username TEXT NOT NULL,
    username_key TEXT NOT NULL UNIQUE, token_hash TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'spectating', market TEXT, side TEXT,
    margin_cents INTEGER NOT NULL DEFAULT 0,
    live_pnl_cents INTEGER NOT NULL DEFAULT 0,
    last_seen INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS demo_results (
    id TEXT PRIMARY KEY, player_id TEXT NOT NULL REFERENCES demo_players(id),
    market TEXT NOT NULL, side TEXT NOT NULL,
    margin_cents INTEGER NOT NULL, pnl_cents INTEGER NOT NULL,
    result TEXT NOT NULL, created_at INTEGER NOT NULL
  );
`);

class BoundStatement {
  constructor(
    private readonly sql: string,
    private readonly params: unknown[] = [],
  ) {}

  bind(...params: unknown[]) {
    return new BoundStatement(this.sql, params);
  }

  runSync() {
    const statement = sqlite.prepare(this.sql);
    if (statement.reader) return { results: statement.all(...this.params) };
    statement.run(...this.params);
    return { results: [] };
  }

  async run() {
    return this.runSync();
  }

  async all() {
    return { results: sqlite.prepare(this.sql).all(...this.params) };
  }

  async first<T>() {
    return (sqlite.prepare(this.sql).get(...this.params) as T) ?? null;
  }

  async raw() {
    return sqlite.prepare(this.sql).raw(true).all(...this.params);
  }
}

export const env = {
  DB: {
    prepare(sql: string) {
      return new BoundStatement(sql);
    },
    async batch(statements: BoundStatement[]) {
      return sqlite.transaction(() => statements.map((statement) => statement.runSync()))();
    },
  },
};
