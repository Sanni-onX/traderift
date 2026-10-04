import { eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { demoPlayers } from '@/db/schema';
import { noStore, tokenHash } from '@/lib/demo-server';

export async function POST(request: Request) {
  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ error: 'Invalid request.' }, { status: 400, headers: noStore }); }
  const username = typeof body === 'object' && body !== null && 'username' in body && typeof body.username === 'string' ? body.username.trim() : '';
  if (!/^[A-Za-z0-9_]{3,18}$/.test(username)) {
    return Response.json({ error: 'Use 3-18 letters, numbers, or underscores.' }, { status: 400, headers: noStore });
  }
  const db = getDb();
  const usernameKey = username.toLowerCase();
  const existing = await db.select({ id: demoPlayers.id }).from(demoPlayers)
    .where(eq(demoPlayers.usernameKey, usernameKey)).limit(1);
  if (existing.length) return Response.json({ error: 'That username is taken.' }, { status: 409, headers: noStore });
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  try {
    await db.insert(demoPlayers).values({
      id: crypto.randomUUID(), username, usernameKey,
      tokenHash: await tokenHash(token), createdAt: Date.now(), lastSeen: Date.now(),
    });
  } catch (error) {
    const duplicate = await db.select({ id: demoPlayers.id }).from(demoPlayers)
      .where(eq(demoPlayers.usernameKey, usernameKey)).limit(1);
    if (duplicate.length) {
      return Response.json({ error: 'That username is taken.' }, { status: 409, headers: noStore });
    }
    throw error;
  }
  return Response.json({ username, token }, { status: 201, headers: noStore });
}
