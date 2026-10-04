import { authenticatedPlayer, noStore } from '@/lib/demo-server';

export async function GET(request: Request) {
  const player = await authenticatedPlayer(request);
  return player
    ? Response.json({ username: player.username }, { headers: noStore })
    : Response.json({ error: 'Guest session expired.' }, { status: 401, headers: noStore });
}
