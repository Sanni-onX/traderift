import { and, eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { demoPlayers, demoResults } from '@/db/schema';
import { authenticatedPlayer, noStore } from '@/lib/demo-server';

export async function POST(request: Request) {
  const player = await authenticatedPlayer(request);
  if (!player) return Response.json({ error: 'Sign in again.' }, { status: 401, headers: noStore });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return Response.json({ error: 'Invalid request.' }, { status: 400, headers: noStore }); }
  const { roundKey, market, side, margin, livePnl, finalPnl, result, status } = body;
  const validMoney = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 250;
  if (typeof roundKey !== 'string' || !/^[A-Za-z0-9_:/.-]{1,100}$/.test(roundKey) ||
      !['BTC', 'ETH', 'MON'].includes(String(market)) ||
      !(side === null || side === 'long' || side === 'short') ||
      !['spectating', 'queued', 'battle', 'finished'].includes(String(status)) ||
      !validMoney(margin) || (margin as number) < 0 || !validMoney(livePnl) ||
      !(finalPnl === null || validMoney(finalPnl)) ||
      !(result === null || ['win', 'loss', 'draw', 'retreat'].includes(String(result))) ||
      ((finalPnl === null) !== (result === null)) ||
      (finalPnl !== null && (!side || margin === 0))) {
    return Response.json({ error: 'Invalid score report.' }, { status: 400, headers: noStore });
  }
  const db = getDb();
  const resultId = `${player.id}:${roundKey}`;
  if (finalPnl !== null) {
    await db.insert(demoResults).values({
      id: resultId, playerId: player.id, market: market as string,
      side: side as string, marginCents: Math.round((margin as number) * 100),
      pnlCents: Math.round((finalPnl as number) * 100), result: result as string,
      createdAt: Date.now(),
    }).onConflictDoNothing();
  }
  const finishedResult = await db.select({ id: demoResults.id }).from(demoResults)
    .where(and(eq(demoResults.id, resultId), eq(demoResults.playerId, player.id))).limit(1);
  await db.update(demoPlayers).set({
    status: finishedResult.length ? 'spectating' : status as string,
    market: market as string, side: finishedResult.length ? null : side as string | null,
    marginCents: finishedResult.length ? 0 : Math.round((margin as number) * 100),
    livePnlCents: finishedResult.length ? 0 : Math.round((livePnl as number) * 100),
    lastSeen: Date.now(),
  }).where(eq(demoPlayers.id, player.id));
  return Response.json({ ok: true }, { headers: noStore });
}
