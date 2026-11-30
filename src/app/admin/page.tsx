'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import type { BroadcastScene, BroadcastStatus, GameSummary, PersonalityId } from '@/lib/types';
import { PERSONALITIES } from '@/lib/personalities';

/**
 * /admin — broadcast control room.
 * Start/stop the show, pick the featured game, override the scene,
 * switch announcer personality, mute TTS, and watch system health
 * and the recent events log. Nothing here is reachable from /broadcast.
 */

interface Health {
  ok: boolean;
  timestamp: string;
  provider: string;
  gamesCount: number;
  broadcast: BroadcastStatus;
  integrations: Record<string, boolean | string>;
}

const SCENES: Array<{ id: BroadcastScene; label: string }> = [
  { id: 'pregame', label: 'Pregame' },
  { id: 'scoreboard', label: 'Scoreboard' },
  { id: 'playbyplay', label: 'Play-by-play' },
  { id: 'stats', label: 'Team stats' },
  { id: 'players', label: 'Players' },
  { id: 'halftime', label: 'Halftime report' },
  { id: 'postgame', label: 'Postgame summary' },
];

export default function AdminPage() {
  const [health, setHealth] = useState<Health | null>(null);
  const [games, setGames] = useState<GameSummary[]>([]);
  const [status, setStatus] = useState<BroadcastStatus | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const addLog = useCallback((message: string) => {
    setLog((prev) => [`${new Date().toLocaleTimeString()} — ${message}`, ...prev].slice(0, 30));
  }, []);

  const refresh = useCallback(async () => {
    try {
      const [healthRes, gameRes] = await Promise.all([
        fetch('/api/health', { cache: 'no-store' }),
        fetch('/api/game', { cache: 'no-store' }),
      ]);
      if (healthRes.ok) setHealth(await healthRes.json());
      if (gameRes.ok) {
        const data = await gameRes.json();
        setGames((data.games ?? []) as GameSummary[]);
        setStatus((data.status ?? null) as BroadcastStatus | null);
      }
    } catch {
      // Health polling is best-effort; the error banner in the log covers it.
      addLog('Health refresh failed — will retry.');
    }
  }, [addLog]);

  useEffect(() => {
    void refresh();
    const id = setInterval(() => void refresh(), 10000);
    return () => clearInterval(id);
  }, [refresh]);

  async function postAction(body: Record<string, unknown>, label: string) {
    setBusy(true);
    try {
      const res = await fetch('/api/game', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error as string);
      setStatus((data.status ?? null) as BroadcastStatus | null);
      addLog(label);
    } catch (err) {
      addLog(`Action failed (${label}): ${err instanceof Error ? err.message : 'unknown error'}`);
    } finally {
      setBusy(false);
      void refresh();
    }
  }

  const currentGame = games.find((g) => g.id === status?.currentGameId) ?? null;
  const broadcastUrl = status?.currentGameId
    ? `/broadcast?game=${status.currentGameId}`
    : '/broadcast';

  return (
    <main className="min-h-screen bg-navy-950 px-6 py-8">
      <div className="mx-auto max-w-6xl">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="font-display text-2xl font-black">
              GRIDIRON <span className="text-electric">LIVE</span>{' '}
              <span className="text-base font-bold text-white/50">— Admin</span>
            </p>
            <p className="text-sm text-white/60">Broadcast control room</p>
          </div>
          <Link
            href={broadcastUrl}
            target="_blank"
            className="rounded-lg bg-electric px-5 py-2.5 text-sm font-black text-navy-950 hover:bg-electric-light"
          >
            Open broadcast view
          </Link>
        </header>

        {/* System health */}
        <section className="mt-8 rounded-2xl bg-navy-800/70 p-6 ring-1 ring-white/10">
          <h2 className="text-lg font-black">System health</h2>
          {health ? (
            <div className="mt-3 grid gap-3 sm:grid-cols-4">
              <div className="rounded-xl bg-navy-900 p-4">
                <p className="text-xs font-bold tracking-wider text-white/50">FEED</p>
                <p className="mt-1 text-lg font-black text-emerald-400">{health.ok ? 'Healthy' : 'Degraded'}</p>
                <p className="text-xs text-white/50">Provider: {health.provider}</p>
              </div>
              <div className="rounded-xl bg-navy-900 p-4">
                <p className="text-xs font-bold tracking-wider text-white/50">GAMES TRACKED</p>
                <p className="mt-1 text-lg font-black">{health.gamesCount}</p>
                <p className="text-xs text-white/50">Week 1 simulated schedule</p>
              </div>
              <div className="rounded-xl bg-navy-900 p-4">
                <p className="text-xs font-bold tracking-wider text-white/50">BROADCAST</p>
                <p className="mt-1 text-lg font-black">
                  {health.broadcast.isLive ? 'ON AIR' : 'Off air'}
                </p>
                <p className="text-xs text-white/50">
                  {currentGame
                    ? `${currentGame.awayTeam.abbreviation} @ ${currentGame.homeTeam.abbreviation}`
                    : 'No game selected'}
                </p>
              </div>
              <div className="rounded-xl bg-navy-900 p-4">
                <p className="text-xs font-bold tracking-wider text-white/50">INTEGRATIONS</p>
                <p className="mt-1 text-sm font-bold leading-relaxed">
                  OpenAI {health.integrations.openai ? '✓' : '✗'} · ElevenLabs{' '}
                  {health.integrations.elevenlabs ? '✓' : '✗'} · Supabase{' '}
                  {health.integrations.supabase ? '✓' : '✗'}
                </p>
                <p className="text-xs text-white/50">✗ = key not configured (simulated fallback)</p>
              </div>
            </div>
          ) : (
            <p className="mt-3 animate-pulse text-white/60">Checking health…</p>
          )}
        </section>

        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          {/* Broadcast controls */}
          <section className="rounded-2xl bg-navy-800/70 p-6 ring-1 ring-white/10">
            <h2 className="text-lg font-black">Broadcast controls</h2>
            <div className="mt-4 flex flex-wrap gap-3">
              <button
                disabled={busy}
                onClick={() => void postAction({ action: 'start' }, 'Broadcast started')}
                className="rounded-lg bg-emerald-500 px-5 py-2.5 text-sm font-black text-navy-950 disabled:opacity-50"
              >
                Start broadcast
              </button>
              <button
                disabled={busy}
                onClick={() => void postAction({ action: 'stop' }, 'Broadcast stopped')}
                className="rounded-lg bg-red-500 px-5 py-2.5 text-sm font-black text-white disabled:opacity-50"
              >
                Stop broadcast
              </button>
              <button
                disabled={busy}
                onClick={() => void postAction({ action: 'tick', gameId: status?.currentGameId ?? undefined }, 'Advanced simulation one play')}
                className="rounded-lg bg-white/10 px-5 py-2.5 text-sm font-bold ring-1 ring-white/20 disabled:opacity-50"
              >
                Advance one play
              </button>
            </div>

            <label className="mt-6 block text-sm font-bold text-white/70">
              Featured game
              <select
                className="mt-1 w-full rounded-lg bg-navy-900 px-3 py-2.5 text-white ring-1 ring-white/20"
                value={status?.currentGameId ?? ''}
                onChange={(e) => {
                  const gameId = e.target.value || null;
                  void postAction(
                    { action: 'select', gameId },
                    gameId ? `Featured game set to ${gameId}` : 'Featured game cleared (auto-select)',
                  );
                }}
              >
                <option value="">Auto-select (most watchable)</option>
                {games.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.awayTeam.abbreviation} @ {g.homeTeam.abbreviation} — {g.awayScore}-{g.homeScore}{' '}
                    {g.phase === 'live' ? `Q${g.quarter}` : g.phase}
                  </option>
                ))}
              </select>
            </label>

            <label className="mt-4 block text-sm font-bold text-white/70">
              Scene override
              <select
                className="mt-1 w-full rounded-lg bg-navy-900 px-3 py-2.5 text-white ring-1 ring-white/20"
                value={status?.sceneOverride ?? ''}
                onChange={(e) => {
                  const scene = (e.target.value || null) as BroadcastScene | null;
                  void postAction(
                    { action: 'scene', scene },
                    scene ? `Scene override: ${scene}` : 'Scene override cleared (auto-rotation)',
                  );
                }}
              >
                <option value="">Auto-rotate by game phase</option>
                {SCENES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
          </section>

          {/* Personalities + TTS */}
          <section className="rounded-2xl bg-navy-800/70 p-6 ring-1 ring-white/10">
            <h2 className="text-lg font-black">Announcers</h2>
            <div className="mt-4 grid gap-3">
              {(Object.keys(PERSONALITIES) as PersonalityId[]).map((id) => {
                const p = PERSONALITIES[id];
                const active = status?.personality === id;
                return (
                  <button
                    key={id}
                    disabled={busy}
                    onClick={() => void postAction({ action: 'personality', personality: id }, `Announcer: ${p.name}`)}
                    className={`rounded-xl p-4 text-left ring-2 transition disabled:opacity-50 ${
                      active ? 'bg-navy-900 ring-electric' : 'bg-navy-900/50 ring-white/10 hover:ring-white/30'
                    }`}
                  >
                    <p className="font-black text-white">
                      {p.name} <span className="font-semibold text-white/50">· {p.role}</span>
                      {active && <span className="ml-2 text-xs font-black text-electric">ON AIR</span>}
                    </p>
                    <p className="mt-1 text-sm text-white/65">{p.tagline}</p>
                  </button>
                );
              })}
            </div>
            <button
              disabled={busy}
              onClick={() =>
                void postAction(
                  { action: 'tts', muted: !(status?.ttsMuted ?? false) },
                  `TTS ${status?.ttsMuted ? 'unmuted' : 'muted'}`,
                )
              }
              className="mt-4 rounded-lg bg-white/10 px-5 py-2.5 text-sm font-bold ring-1 ring-white/20 disabled:opacity-50"
            >
              {status?.ttsMuted ? 'Unmute announcer audio (TTS)' : 'Mute announcer audio (TTS)'}
            </button>
            <p className="mt-4 text-xs leading-relaxed text-white/50">
              Commentary is generated from verified game data only and is always labelled
              “AI-GENERATED COMMENTARY” on the broadcast. No scores, plays, statistics or
              player information are ever invented.
            </p>
          </section>
        </div>

        {/* Events log */}
        <section className="mt-6 rounded-2xl bg-navy-800/70 p-6 ring-1 ring-white/10">
          <h2 className="text-lg font-black">Recent events</h2>
          {log.length === 0 ? (
            <p className="mt-3 text-sm text-white/50">No admin actions yet this session.</p>
          ) : (
            <ul className="mt-3 flex flex-col gap-1">
              {log.map((entry, i) => (
                <li key={`${i}-${entry}`} className="text-sm text-white/75">
                  {entry}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
