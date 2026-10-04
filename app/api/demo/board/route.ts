import { desc, eq, sql } from 'drizzle-orm';
import { getDb } from '@/db';
import { demoPlayers, demoResults } from '@/db/schema';
import { noStore } from '@/lib/demo-server';

export async function GET() {
  const db = getDb();
  const players = await db.select({
    id: demoPlayers.id, username: demoPlayers.username, status: demoPlayers.status,
    market: demoPlayers.market, side: demoPlayers.side, marginCents: demoPlayers.marginCents,
    livePnlCents: demoPlayers.livePnlCents, lastSeen: demoPlayers.lastSeen,
    rounds: sql<number>`count(${demoResults.id})`,
    wins: sql<number>`sum(case when ${demoResults.result} = 'win' then 1 else 0 end)`,
    realizedCents: sql<number>`sum(coalesce(${demoResults.pnlCents}, 0))`,
  }).from(demoPlayers).leftJoin(demoResults, eq(demoResults.playerId, demoPlayers.id))
    .groupBy(demoPlayers.id).orderBy(desc(demoPlayers.lastSeen)).limit(100);
  const now = Date.now();
  const board = players.map((player) => ({
    username: player.username,
    online: now - player.lastSeen < 15000,
    status: now - player.lastSeen < 15000 ? player.status : 'offline',
    market: player.market, side: player.side, margin: player.marginCents / 100,
    livePnl: now - player.lastSeen < 15000 ? player.livePnlCents / 100 : 0,
    realizedPnl: Number(player.realizedCents ?? 0) / 100,
    rounds: Number(player.rounds), wins: Number(player.wins ?? 0),
  })).sort((a, b) => b.realizedPnl + b.livePnl - a.realizedPnl - a.livePnl).slice(0, 50);
  return Response.json({ board }, { headers: noStore });
}
