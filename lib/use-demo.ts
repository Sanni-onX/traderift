'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { pnl, type Round } from './arena';

export type Guest = { username: string; token: string };
export type Friend = {
  username: string;
  online: boolean;
  status: string;
  market: string | null;
  side: string | null;
  margin: number;
  livePnl: number;
  realizedPnl: number;
  rounds: number;
  wins: number;
};
const key = 'traderift-demo-guest';

export function useDemo(round: Round, enabled = true) {
  const [guest, setGuest] = useState<Guest | null>(null);
  const [ready, setReady] = useState(false);
  const [board, setBoard] = useState<Friend[]>([]);
  const [error, setError] = useState('');
  const roundRef = useRef(round);
  const guestRef = useRef(guest);
  const session = useRef('');
  const sentFinal = useRef(new Set<string>());
  const queue = useRef(Promise.resolve());
  roundRef.current = round;
  guestRef.current = guest;

  const refresh = useCallback(async () => {
    try {
      const response = await fetch('/api/demo/board', { cache: 'no-store' });
      if (!response.ok) throw new Error('Leaderboard unavailable.');
      const data = (await response.json()) as { board: Friend[] };
      setBoard(data.board);
      setError('');
    } catch {
      setError('Friends leaderboard is temporarily unavailable.');
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    session.current = crypto.randomUUID();
    try {
      const saved = JSON.parse(
        localStorage.getItem(key) ?? 'null',
      ) as Guest | null;
      if (saved?.token && saved?.username) {
        fetch('/api/demo/me', {
          headers: { Authorization: `Bearer ${saved.token}` },
        })
          .then((response) => {
            if (response.ok) setGuest(saved);
            else localStorage.removeItem(key);
          })
          .catch(() => setError('Guest session could not be checked.'))
          .finally(() => setReady(true));
      } else setReady(true);
    } catch {
      setReady(true);
    }
    void refresh();
    const interval = setInterval(refresh, 3000);
    return () => clearInterval(interval);
  }, [refresh, enabled]);

  const signup = useCallback(
    async (username: string) => {
      const response = await fetch('/api/demo/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username }),
      });
      const data = (await response.json()) as {
        error?: string;
        username: string;
        token: string;
      };
      if (!response.ok) throw new Error(data.error ?? 'Could not join.');
      const next = {
        username: data.username as string,
        token: data.token as string,
      };
      localStorage.setItem(key, JSON.stringify(next));
      setGuest(next);
      setError('');
      void refresh();
    },
    [refresh],
  );

  const report = useCallback(() => {
    const currentGuest = guestRef.current;
    if (!currentGuest) return;
    const r = roundRef.current;
    const position = r.positions.find((p) => p.id === 'you');
    const roundKey = `${session.current}/${r.id}`;
    const final = !!position?.closed;
    if (final && sentFinal.current.has(roundKey)) return;
    if (final) sentFinal.current.add(roundKey);
    const finalPnl = final ? (position?.realized ?? 0) : null;
    const result = !final
      ? null
      : r.elapsed < r.duration && r.phase !== 'settled'
        ? 'retreat'
        : r.price === r.open
          ? 'draw'
          : finalPnl! > 0
            ? 'win'
            : 'loss';
    const livePnl =
      position && !final && r.phase !== 'lobby'
        ? pnl(position, r.price, r.elapsed, r.duration)
        : 0;
    const payload = {
      roundKey,
      market: r.market,
      side: position?.side ?? null,
      margin: position?.size ?? 0,
      livePnl,
      finalPnl,
      result,
      status: final
        ? 'finished'
        : !position
          ? 'spectating'
          : r.phase === 'lobby'
            ? 'queued'
            : 'battle',
    };
    queue.current = queue.current
      .catch(() => {})
      .then(async () => {
        const response = await fetch('/api/demo/snapshot', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${currentGuest.token}`,
          },
          body: JSON.stringify(payload),
        });
        if (!response.ok) {
          if (final) sentFinal.current.delete(roundKey);
          throw new Error('Score sync failed.');
        }
        if (final) void refresh();
      })
      .catch(() => setError('Score sync failed. Retrying.'));
  }, [refresh]);

  useEffect(() => {
    if (!enabled || !guest) return;
    report();
    const interval = setInterval(report, 3000);
    return () => clearInterval(interval);
  }, [guest, report, enabled]);
  const closed = round.positions.find((p) => p.id === 'you' && p.closed);
  useEffect(() => {
    if (enabled && closed) report();
  }, [closed, report, enabled]);

  return { guest, ready, board, error, signup, refresh };
}
