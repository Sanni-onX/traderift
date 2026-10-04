import { eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { demoPlayers } from '@/db/schema';

export async function tokenHash(token: string) {
  const data = new TextEncoder().encode(token);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function authenticatedPlayer(request: Request) {
  const token = request.headers.get('authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  if (!token) return null;
  const hash = await tokenHash(token);
  return (await getDb().select().from(demoPlayers).where(eq(demoPlayers.tokenHash, hash)).limit(1))[0] ?? null;
}

export const noStore = { 'Cache-Control': 'no-store' };
