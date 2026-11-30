'use client';

import { useEffect, useState } from 'react';
import type {
  CommentaryItem,
  GameSummary,
  PersonalityId,
  TopPlay,
} from '@/lib/types';
import PlayReplay from './PlayReplay';
import CommentaryBar from './CommentaryBar';
import Ticker from './Ticker';

/**
 * TopPlaysLoop — the Always On "TOP PLAYS OF THE WEEK" view.
 *
 * Shows the ranked plays one at a time, auto-advancing every 20
 * seconds and looping back to #1, each as an animated recreation
 * (PlayReplay) with the AI commentary line in the lower third.
 * The "AI-GENERATED COMMENTARY" disclosure stays visible, same as
 * the live broadcast. The countdown strip tells viewers when the
 * next live game kicks off.
 */

const ADVANCE_MS = 20000;

function formatCountdown(totalSeconds: number): string {
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

export default function TopPlaysLoop({
  topPlays,
  games,
  week,
  nextKickoffAt,
  source,
  commentary,
  commentaryLoading,
  personality,
  onCurrentPlayChange,
  clipsOff = false,
}: {
  topPlays: TopPlay[];
  games: GameSummary[];
  week: number;
  nextKickoffAt: string | null;
  source: 'espn-live' | 'sim-fallback' | 'licensed-live';
  commentary: CommentaryItem | null;
  commentaryLoading: boolean;
  personality: PersonalityId;
  onCurrentPlayChange: (play: TopPlay) => void;
  /**
   * Stream-safe mode (?clips=off on /broadcast): always show the
   * animated recreation, even when a real clip exists. The OBS →
   * YouTube feed uses this so no NFL footage is re-broadcast.
   */
  clipsOff?: boolean;
}) {
  const [index, setIndex] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [progressed, setProgressed] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);

  const safeIndex = topPlays.length === 0 ? 0 : index % topPlays.length;
  const current = topPlays[safeIndex] ?? null;
  const currentPlayId = current?.play.id ?? null;

  // Restart the progress bar each time a new play comes on screen.
  useEffect(() => {
    setProgressed(false);
    setVideoFailed(false);
    const t = setTimeout(() => setProgressed(true), 50);
    return () => clearTimeout(t);
  }, [currentPlayId]);

  // Belt-and-braces expiry check: the server already filters expired
  // clips, but the ranked list is cached 5 minutes — never play a
  // clip whose expiry has passed while it sat in the cache.
  const clipExpired =
    current?.clip?.expiresAt != null &&
    Number.isFinite(Date.parse(current.clip.expiresAt)) &&
    Date.parse(current.clip.expiresAt) <= nowMs;
  const showClip =
    !clipsOff && current?.clip !== null && current?.clip !== undefined && !clipExpired && !videoFailed;

  // Auto-advance through the ranked list, looping back to #1.
  useEffect(() => {
    if (topPlays.length === 0) return;
    const t = setInterval(() => setIndex((i) => (i + 1) % topPlays.length), ADVANCE_MS);
    return () => clearInterval(t);
  }, [topPlays.length]);

  // Tell the page which play is on screen so it can set the
  // commentary line (and TTS) for it.
  useEffect(() => {
    if (current) onCurrentPlayChange(current);
  }, [current, onCurrentPlayChange]);

  // Local 1s ticker for the kickoff countdown.
  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const secondsToKickoff =
    nextKickoffAt === null
      ? null
      : Math.max(0, Math.floor((Date.parse(nextKickoffAt) - nowMs) / 1000));

  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-black">
      <div className="relative flex aspect-video w-[min(100vw,177.78vh)] flex-col overflow-hidden bg-navy-900">
        {/* Top bar: brand + Always On mode + countdown */}
        <div className="flex items-start justify-between p-4">
          <div className="flex flex-col">
            <span className="font-display text-2xl font-black tracking-wide text-white">
              GRIDIRON <span className="text-electric">LIVE</span>
            </span>
            <span className="text-[11px] font-bold tracking-[0.25em] text-white/50">
              AI SPORTS NETWORK
            </span>
          </div>
          <div className="flex flex-col items-end gap-1">
            <span className="rounded-md bg-electric px-3 py-1 text-xs font-black tracking-widest text-navy-950">
              ALWAYS ON
            </span>
            <span className="text-sm font-bold text-white/80">
              {secondsToKickoff === null
                ? 'NO LIVE GAME RIGHT NOW'
                : secondsToKickoff === 0
                  ? 'KICKOFF IMMINENT'
                  : `NEXT GAME IN ${formatCountdown(secondsToKickoff)}`}
            </span>
          </div>
        </div>

        {/* Loop content */}
        <div className="min-h-0 flex-1 px-10 pb-4">
          {current ? (
            <div key={current.play.id} className="animate-fade-in flex h-full flex-col gap-3">
              <div className="flex items-baseline gap-4">
                <h2 className="text-3xl font-black tracking-wide text-white">
                  TOP PLAYS OF THE WEEK
                </h2>
                <span className="text-xl font-black text-electric-light">
                  #{current.rank} of {topPlays.length}
                </span>
                <span className="text-lg font-bold text-white/70">
                  WEEK {week} · {current.awayTeam.abbreviation} @ {current.homeTeam.abbreviation}
                  {' · '}
                  {current.phase === 'postgame' ? 'FINAL' : current.phase.toUpperCase()}{' '}
                  {current.awayScoreNow}-{current.homeScoreNow}
                </span>
              </div>
              {/* Progress until the next play */}
              <div className="h-1 w-full overflow-hidden rounded bg-white/10">
                <div
                  key={`progress-${current.play.id}`}
                  className="h-full bg-electric transition-[width] ease-linear"
                  style={{
                    width: progressed ? '100%' : '0%',
                    transitionDuration: `${ADVANCE_MS}ms`,
                  }}
                />
              </div>
              <div className="min-h-0 flex-1">
                {showClip && current.clip ? (
                  <div className="flex h-full flex-col gap-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="rounded-md bg-electric px-3 py-1 text-sm font-black tracking-widest text-navy-950">
                        {current.clip.match === 'play'
                          ? 'REAL HIGHLIGHT • ESPN'
                          : 'GAME RECAP • ESPN'}
                      </span>
                      <span className="text-base font-bold text-white/80">
                        {current.clip.headline}
                      </span>
                    </div>
                    <div className="min-h-0 flex-1 overflow-hidden rounded-lg bg-black ring-1 ring-white/20">
                      {/* Muted autoplay is required for browsers to
                          autoplay video. A failed load falls back to
                          the animated recreation below. */}
                      <video
                        key={`${current.play.id}-${current.clip.id}`}
                        src={current.clip.mp4Url ?? undefined}
                        poster={current.clip.thumbnailUrl ?? undefined}
                        autoPlay
                        muted
                        loop
                        playsInline
                        onError={() => setVideoFailed(true)}
                        className="h-full w-full object-contain"
                      />
                    </div>
                    <p className="text-xl leading-snug text-white">
                      {current.play.description}
                    </p>
                  </div>
                ) : (
                  <PlayReplay
                    play={current.play}
                    homeTeam={current.homeTeam}
                    awayTeam={current.awayTeam}
                  />
                )}
              </div>
              {source !== 'espn-live' && (
                <p className="text-sm text-white/50">
                  Simulated plays — the ESPN feed is unreachable right now, so
                  this loop is running on the simulated engine.
                </p>
              )}
            </div>
          ) : (
            <div className="animate-fade-in flex h-full flex-col items-center justify-center gap-3 text-center">
              <h2 className="text-3xl font-black tracking-wide text-white">
                TOP PLAYS OF THE WEEK
              </h2>
              <p className="max-w-xl text-lg text-white/70">
                No highlight plays yet this week — the loop starts once Week {week}{' '}
                games have plays to rank. The next live game will take over
                automatically when it kicks off.
              </p>
            </div>
          )}
        </div>

        {/* Bottom: commentary bar + ticker */}
        <div className="flex flex-col gap-2 p-4 pt-0">
          <CommentaryBar
            commentary={commentary}
            personality={personality}
            loading={commentaryLoading}
          />
          <Ticker games={games} />
        </div>
      </div>
    </div>
  );
}
