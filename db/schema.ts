import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const demoPlayers = sqliteTable('demo_players', {
  id: text('id').primaryKey(),
  username: text('username').notNull(),
  usernameKey: text('username_key').notNull().unique(),
  tokenHash: text('token_hash').notNull().unique(),
  status: text('status').notNull().default('spectating'),
  market: text('market'),
  side: text('side'),
  marginCents: integer('margin_cents').notNull().default(0),
  livePnlCents: integer('live_pnl_cents').notNull().default(0),
  lastSeen: integer('last_seen').notNull().default(0),
  createdAt: integer('created_at').notNull(),
});

export const demoResults = sqliteTable('demo_results', {
  id: text('id').primaryKey(),
  playerId: text('player_id').notNull().references(() => demoPlayers.id),
  market: text('market').notNull(),
  side: text('side').notNull(),
  marginCents: integer('margin_cents').notNull(),
  pnlCents: integer('pnl_cents').notNull(),
  result: text('result').notNull(),
  createdAt: integer('created_at').notNull(),
});
