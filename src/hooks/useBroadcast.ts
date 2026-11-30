'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  BroadcastStatus,
  GameState,
  GameSummary,
} from '@/lib/types';
import { backoffMs } from '@/lib/broadcast-state';
import { getSupabaseBrowser } from '@/lib/supabase';

export type FeedStatus = 'loading' | 'live' | 'error' | 'reconnecting';

/**
 * useBroadcast — the broadcast page's data hook.
 *
 * - Polls /api/game every 5s (each poll advances the simulation one play).
 * - Subscribes to Supabase Realtime `plays` inserts when Supabase is
 *   configured, so a licensed provider pushing plays appears instantly.
 * - On any fetch failure it retries with exponential backoff
 *   (1s, 2s, 4s … capped at 30s) and surfaces an error banner state.
 *   The hook never throws: the broadcast keeps its last good frame.
 */
export function useBroadcast(initialGameId: string | null) {
  const [game, setGame] = useState<GameState | null>(null);
  const [games, setGames] = useState<GameSummary[]>([]);
  const [broadcastStatus, setBroadcastStatus] = useState<BroadcastStatus | null>(null);
  const [status, setStatus] = useState<FeedStatus>('loading');
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const attemptRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gameIdRef = useRef(initialGameId);
  const mountedRef = useRef(true);

  const scheduleNext = useCallback((delayMs: number, fn: () => void) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      if (mountedRef.current) fn();
    }, delayMs);
  }, []);

  const fetchState = useCallback(async () => {
    try {
      const params = new URLSearchParams({ tick: '1' });
      if (gameIdRef.current) params.set('game', gameIdRef.current);
      const res = await fetch(`/api/game?${params.toString()}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`Game feed returned HTTP ${res.status}`);
      const data = await res.json();
      if (!mountedRef.current) return;
      setGame(data.game as GameState);
      setGames((data.games ?? []) as GameSummary[]);
      setBroadcastStatus((data.status ?? null) as BroadcastStatus | null);
      setStatus('live');
      setError(null);
      attemptRef.current = 0;
      setLastUpdated(new Date());
      scheduleNext(5000, () => void fetchState());
    } catch (err) {
      if (!mountedRef.current) return;
      const attempt = attemptRef.current + 1;
      attemptRef.current = attempt;
      setStatus(attempt === 1 ? 'error' : 'reconnecting');
      setError(err instanceof Error ? err.message : 'Connection lost');
      scheduleNext(backoffMs(attempt), () => void fetchState());
    }
  }, [scheduleNext]);

  useEffect(() => {
    mountedRef.current = true;
    void fetchState();
    return () => {
      mountedRef.current = false;
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [fetchState]);

  // Supabase Realtime: a new play row triggers an immediate refresh.
  useEffect(() => {
    const client = getSupabaseBrowser();
    if (!client) return;
    const channel = client
      .channel('broadcast-plays')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'plays' },
        () => void fetchState(),
      )
      .subscribe();
    return () => {
      void client.removeChannel(channel);
    };
  }, [fetchState]);

  const setGameId = useCallback((id: string | null) => {
    gameIdRef.current = id;
    void fetchState();
  }, [fetchState]);

  return { game, games, broadcastStatus, status, error, lastUpdated, refresh: fetchState, setGameId };
}
