'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useBroadcast } from '@/hooks/useBroadcast';
import BroadcastStage from '@/components/BroadcastStage';
import { sceneForPhase } from '@/lib/broadcast-state';
import { createMusicPlayer } from '@/lib/music';
import type { BroadcastScene, CommentaryItem, PersonalityId } from '@/lib/types';

/**
 * /broadcast — the clean OBS-capturable broadcast view.
 * No navigation, no admin controls. Reads ?game=<id> and ?scene=<scene>.
 * 16:9 stage, live scoreboard, play-by-play, stats, player cards,
 * league ticker, and an AI commentary bar that always carries the
 * "AI-GENERATED COMMENTARY" disclosure.
 */
function BroadcastView() {
  const params = useSearchParams();
  const gameParam = params.get('game');
  const sceneParam = params.get('scene') as BroadcastScene | null;
  const { game, games, broadcastStatus, status, error } = useBroadcast(gameParam);

  const [commentary, setCommentary] = useState<CommentaryItem | null>(null);
  const [commentaryLoading, setCommentaryLoading] = useState(false);
  const lastCommentaryPlayRef = useRef<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const musicRef = useRef<ReturnType<typeof createMusicPlayer> | null>(null);

  const personality: PersonalityId = broadcastStatus?.personality ?? 'max';
  const ttsMuted = broadcastStatus?.ttsMuted ?? false;
  const sceneOverride = broadcastStatus?.sceneOverride ?? sceneParam ?? null;
  const scene: BroadcastScene = game
    ? sceneForPhase(game.phase, game.plays.length, sceneOverride)
    : 'pregame';

  // Background music bed (only plays once verified tracks are enabled
  // in src/lib/music.ts — otherwise this is a no-op).
  useEffect(() => {
    if (!musicRef.current) musicRef.current = createMusicPlayer();
    musicRef.current.play();
  }, []);

  // Grounded commentary: scoring plays, turnovers, every 6th play,
  // and quarter/half boundaries. The API only ever receives the
  // verified game state — the model cannot invent plays or scores.
  useEffect(() => {
    if (!game || !game.lastPlay) return;
    const play = game.lastPlay;
    if (lastCommentaryPlayRef.current === play.id) return;
    const isScoring =
      play.type === 'touchdown' || play.type === 'field-goal' || play.type === 'turnover';
    const isMilestone = play.sequence % 6 === 0;
    const isPhaseChange = play.type === 'end-quarter' || play.type === 'end-game';
    if (!isScoring && !isMilestone && !isPhaseChange) return;
    lastCommentaryPlayRef.current = play.id;
    setCommentaryLoading(true);
    fetch('/api/commentary', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gameState: game, personality, scene }),
    })
      .then((res) => res.json())
      .then((data) => {
        setCommentary({
          id: `${game.id}-${play.id}`,
          snapshotId: data.snapshotId as string,
          gameId: game.id,
          personality,
          text: data.text as string,
          factsUsed: (data.factsUsed ?? []) as string[],
          createdAt: new Date().toISOString(),
          scene,
          generatedBy: data.generatedBy as 'openai' | 'template',
        });
      })
      .catch(() => undefined)
      .finally(() => setCommentaryLoading(false));
  }, [game, personality, scene]);

  // Text-to-speech for the latest commentary line (duck the music bed).
  useEffect(() => {
    if (!commentary || ttsMuted) return;
    let cancelled = false;
    fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: commentary.text, personality }),
    })
      .then(async (res) => {
        if (!res.ok || cancelled) return;
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        audioRef.current = audio;
        musicRef.current?.setDucked(true);
        audio.onended = () => {
          musicRef.current?.setDucked(false);
          URL.revokeObjectURL(url);
        };
        await audio.play().catch(() => {
          musicRef.current?.setDucked(false);
        });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      audioRef.current?.pause();
    };
  }, [commentary, personality, ttsMuted]);

  if (status === 'loading' || !game) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-navy-950">
        <div className="text-center">
          <p className="font-display text-3xl font-black">
            GRIDIRON <span className="text-electric">LIVE</span>
          </p>
          <p className="mt-2 animate-pulse text-white/60">Connecting to the broadcast feed…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-black">
      {status !== 'live' && error && (
        <div className="bg-amber-500 px-4 py-2 text-center text-sm font-bold text-navy-950">
          Connection issue — reconnecting automatically. {error}
        </div>
      )}
      <BroadcastStage
        game={game}
        games={games}
        commentary={commentary}
        commentaryLoading={commentaryLoading}
        personality={personality}
        scene={scene}
      />
    </div>
  );
}

export default function BroadcastPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-navy-950 text-white">
          Loading broadcast…
        </div>
      }
    >
      <BroadcastView />
    </Suspense>
  );
}
