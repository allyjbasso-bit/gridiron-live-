'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  BroadcastStatus,
  GameState,
  ProgrammingState,
} from '@/lib/types';
import { backoffMs } from '@/lib/broadcast-state';

export type AlwaysOnStatus = 'loading' | 'live' | 'error' | 'reconnecting';

/**
 * useAlwaysOn — the data hook for the 24/7 stream (?mode=247).
 *
 * - Polls /api/programming every 30s: the schedule that says whether
 *   a live game is on air or the Top Plays loop is running, plus the
 *   ranked Top Plays list and the next kickoff countdown.
 * - While a live game is on air, it also polls /api/game for that
 *   game every 5s (same as the standard broadcast hook).
 * - When the schedule flips back to Top Plays, live-game polling stops
 *   and the game state is cleared so the loop takes over.
 * - On any programming-fetch failure it retries with exponential
 *   backoff (1s, 2s, 4s … capped at 30s) and keeps the last good
 *   schedule on screen. The hook never throws.
 */
export function useAlwaysOn() {
  const [programming, setProgramming] = useState<ProgrammingState | null>(null);
  const [game, setGame] = useState<GameState | null>(null);
  const [broadcastStatus, setBroadcastStatus] = useState<BroadcastStatus | null>(null);
  const [status, setStatus] = useState<AlwaysOnStatus>('loading');
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const attemptRef = useRef(0);
  const programmingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gameTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);
  const programmingRef = useRef<ProgrammingState | null>(null);

  const clearGamePolling = useCallback(() => {
    if (gameTimerRef.current) {
      clearTimeout(gameTimerRef.current);
      gameTimerRef.current = null;
    }
  }, []);

  const fetchGame = useCallback(async () => {
    const current = programmingRef.current;
    if (!current || current.mode !== 'live' || !current.featuredGameId) return;
    try {
      const params = new URLSearchParams({
        game: current.featuredGameId,
        tick: '1',
      });
      const res = await fetch(`/api/game?${params.toString()}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`Game feed returned HTTP ${res.status}`);
      const data = await res.json();
      if (!mountedRef.current) return;
      setGame((data.game ?? null) as GameState | null);
      setBroadcastStatus((data.status ?? null) as BroadcastStatus | null);
      setLastUpdated(new Date());
    } catch {
      // A missed game poll is not fatal: the next poll retries, and
      // the programming poll keeps the schedule itself alive.
    }
    if (!mountedRef.current) return;
    gameTimerRef.current = setTimeout(() => void fetchGame(), 5000);
  }, []);

  const fetchProgramming = useCallback(async () => {
    try {
      const res = await fetch('/api/programming', { cache: 'no-store' });
      if (!res.ok) throw new Error(`Programming feed returned HTTP ${res.status}`);
      const data = (await res.json()) as ProgrammingState;
      if (!mountedRef.current) return;
      programmingRef.current = data;
      setProgramming(data);
      setStatus('live');
      setError(null);
      attemptRef.current = 0;
      setLastUpdated(new Date());
      programmingTimerRef.current = setTimeout(() => void fetchProgramming(), 30000);
    } catch (err) {
      if (!mountedRef.current) return;
      const attempt = attemptRef.current + 1;
      attemptRef.current = attempt;
      setStatus(attempt === 1 ? 'error' : 'reconnecting');
      setError(err instanceof Error ? err.message : 'Connection lost');
      programmingTimerRef.current = setTimeout(
        () => void fetchProgramming(),
        backoffMs(attempt),
      );
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void fetchProgramming();
    return () => {
      mountedRef.current = false;
      if (programmingTimerRef.current) clearTimeout(programmingTimerRef.current);
      clearGamePolling();
    };
  }, [fetchProgramming, clearGamePolling]);

  // Live-game polling follows the schedule: on while a game is live,
  // off (and game state cleared) while the Top Plays loop runs.
  const mode = programming?.mode ?? null;
  const featuredGameId = programming?.featuredGameId ?? null;
  useEffect(() => {
    if (mode !== 'live' || !featuredGameId) {
      clearGamePolling();
      setGame(null);
      return;
    }
    void fetchGame();
    return () => clearGamePolling();
  }, [mode, featuredGameId, fetchGame, clearGamePolling]);

  return {
    programming,
    game,
    broadcastStatus,
    status,
    error,
    lastUpdated,
    refresh: fetchProgramming,
  };
}
