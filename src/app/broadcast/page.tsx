'use client';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useBroadcast } from '@/hooks/useBroadcast';
import { useAlwaysOn } from '@/hooks/useAlwaysOn';
import BroadcastStage from '@/components/BroadcastStage';
import TopPlaysLoop from '@/components/TopPlaysLoop';
import PlayReplay from '@/components/PlayReplay';
import { sceneForPhase } from '@/lib/broadcast-state';
import { createMusicPlayer } from '@/lib/music';
import { topPlayLine } from '@/lib/personalities';
import type {
  BroadcastScene,
  CommentaryItem,
  PersonalityId,
  TopPlay,
} from '@/lib/types';

/**
 * /broadcast — the clean OBS-capturable broadcast view.
 * No navigation, no admin controls. Reads ?game=<id> and ?scene=<scene>.
 * 16:9 stage, live scoreboard, play-by-play, stats, player cards,
 * league ticker, and an AI commentary bar that always carries the
 * "AI-GENERATED COMMENTARY" disclosure.
 *
 * ?mode=247 switches on the Always On (24/7) stream: the page polls
 * /api/programming and runs the live game when one is on air, the
 * Top Plays of the Week loop otherwise. Without the param, behaviour
 * is exactly the standard broadcast below.
 */
function BroadcastView() {
  const params = useSearchParams();
  const is247 = params.get('mode') === '247';
  if (is247) {
    return <AlwaysOnView />;
  }
  return <StandardBroadcastView />;
}

/* ------------------------------------------------------------------ */
/* Standard broadcast (unchanged behaviour)                            */
/* ------------------------------------------------------------------ */

function StandardBroadcastView() {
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

/* ------------------------------------------------------------------ */
/* Always On (24/7) view — ?mode=247                                  */
/*                                                                     */
/* Live game on air when the schedule says so (with a key-play       */
/* replay overlay after touchdowns and turnovers), Top Plays of the    */
/* Week loop otherwise. Commentary + TTS wiring mirrors the standard   */
/* view; Top Play lines use the grounded template (no OpenAI call).    */
/* ------------------------------------------------------------------ */

const REPLAY_MS = 12000;

function AlwaysOnView() {
  const params = useSearchParams();
  const sceneParam = params.get('scene') as BroadcastScene | null;
  // Stream-safe mode: ?clips=off forces animated recreations even
  // when real clips exist — the OBS → YouTube feed must not
  // re-broadcast NFL footage. The website loop (?mode=247 alone)
  // plays the real clips.
  const clipsOff = params.get('clips') === 'off';
  // Preview: ?show=top-plays forces the Top Plays loop even while a
  // game is live — so the clips version can be watched on demand
  // instead of waiting for the next no-game window.
  const forceTopPlays = params.get('show') === 'top-plays';
  const { programming, game, broadcastStatus, status, error } = useAlwaysOn();

  const [commentary, setCommentary] = useState<CommentaryItem | null>(null);
  const [commentaryLoading, setCommentaryLoading] = useState(false);
  const [replayPlay, setReplayPlay] = useState<TopPlay['play'] | null>(null);
  const lastCommentaryPlayRef = useRef<string | null>(null);
  const lastTopPlayRef = useRef<string | null>(null);
  const lastReplayedRef = useRef<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const musicRef = useRef<ReturnType<typeof createMusicPlayer> | null>(null);

  const personality: PersonalityId = broadcastStatus?.personality ?? 'max';
  const ttsMuted = broadcastStatus?.ttsMuted ?? false;
  const sceneOverride = broadcastStatus?.sceneOverride ?? sceneParam ?? null;
  const scene: BroadcastScene = game
    ? sceneForPhase(game.phase, game.plays.length, sceneOverride)
    : 'pregame';

  // Background music bed (no-op until verified tracks are enabled).
  useEffect(() => {
    if (!musicRef.current) musicRef.current = createMusicPlayer();
    musicRef.current.play();
  }, []);

  // Grounded live commentary — same triggers as the standard view.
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

  // Key-play replay: after a touchdown or turnover in the live game,
  // show the animated recreation as an overlay, then return to live.
  useEffect(() => {
    if (!game || !game.lastPlay) return;
    const play = game.lastPlay;
    if (play.type !== 'touchdown' && play.type !== 'turnover') return;
    if (lastReplayedRef.current === play.id) return;
    lastReplayedRef.current = play.id;
    setReplayPlay(play);
    const t = setTimeout(() => setReplayPlay(null), REPLAY_MS);
    return () => clearTimeout(t);
  }, [game]);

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

  // Commentary line for the Top Play on screen. Guarded by play id:
  // the loop re-renders when the 30s programming poll returns a new
  // list object, but the line (and TTS) must only fire once per play.
  const handleTopPlayChange = useCallback(
    (topPlay: TopPlay) => {
      if (lastTopPlayRef.current === topPlay.play.id) return;
      lastTopPlayRef.current = topPlay.play.id;
      lastCommentaryPlayRef.current = topPlay.play.id;
      setCommentary({
        id: `top-play-${topPlay.play.id}`,
        snapshotId: `top-play-${topPlay.play.id}`,
        gameId: topPlay.gameId,
        personality,
        text: topPlayLine(
          topPlay.play,
          topPlay.homeTeam.abbreviation,
          topPlay.awayTeam.abbreviation,
          personality,
        ),
        factsUsed: [topPlay.play.description],
        createdAt: new Date().toISOString(),
        scene: 'scoreboard',
        generatedBy: 'template',
      });
    },
    [personality],
  );

  if (status === 'loading' || !programming) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-navy-950">
        <div className="text-center">
          <p className="font-display text-3xl font-black">
            GRIDIRON <span className="text-electric">LIVE</span>
          </p>
          <p className="mt-2 animate-pulse text-white/60">Connecting to the broadcast feed…</p>
          <p className="mt-1 text-sm text-white/40">ALWAYS ON · 24/7</p>
        </div>
      </div>
    );
  }

  if (programming.mode === 'live' && !forceTopPlays) {
    if (!game) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-navy-950">
          <div className="text-center">
            <p className="font-display text-3xl font-black">
              GRIDIRON <span className="text-electric">LIVE</span>
            </p>
            <p className="mt-2 animate-pulse text-white/60">Live game starting…</p>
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
          games={programming.games}
          commentary={commentary}
          commentaryLoading={commentaryLoading}
          personality={personality}
          scene={scene}
        />
        {replayPlay && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 md:p-8">
            <div
              key={replayPlay.id}
              className="animate-fade-in w-full max-w-5xl rounded-2xl bg-navy-900 p-4 ring-2 ring-electric md:p-6"
            >
              <div className="mb-4 flex flex-wrap items-center gap-3">
                <span className="rounded-md bg-electric px-3 py-1 text-sm font-black tracking-widest text-navy-950">
                  REPLAY
                </span>
                <span className="text-base font-bold text-white md:text-lg">
                  Key play — back to live in a moment
                </span>
              </div>
              <PlayReplay
                play={replayPlay}
                homeTeam={game.homeTeam}
                awayTeam={game.awayTeam}
              />
            </div>
          </div>
        )}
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
      <TopPlaysLoop
        topPlays={programming.topPlays}
        games={programming.games}
        week={programming.week}
        nextKickoffAt={programming.nextKickoffAt}
        source={programming.source}
        commentary={commentary}
        commentaryLoading={commentaryLoading}
        personality={personality}
        onCurrentPlayChange={handleTopPlayChange}
        clipsOff={clipsOff}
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
