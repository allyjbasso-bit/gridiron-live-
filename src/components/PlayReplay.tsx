'use client';

import { useEffect, useState } from 'react';
import type { PlayEvent, Team } from '@/lib/types';
import { formatClock } from '@/lib/sim/nfl';

/**
 * PlayReplay — the animated recreation of one real play.
 *
 * A field strip with yard lines; the ball (in the possessing team's
 * colour) animates from the play's starting yard line to where it
 * ended, using only the play's own `yardLine` and `yards` fields.
 * This is the fallback shown when ESPN has no real clip for the play
 * (and the only version used on the stream-safe OBS feed) — the Top
 * Plays loop shows the real ESPN clip when one exists.
 *
 * Used by the Top Plays loop and by the live key-play replay overlay,
 * so both views show the same recreation.
 */
const TYPE_LABEL: Record<PlayEvent['type'], string> = {
  kickoff: 'KICKOFF',
  run: 'RUN',
  pass: 'PASS',
  sack: 'SACK',
  punt: 'PUNT',
  'field-goal': 'FIELD GOAL',
  touchdown: 'TOUCHDOWN',
  'extra-point': 'EXTRA POINT',
  turnover: 'TURNOVER',
  penalty: 'PENALTY',
  'end-quarter': 'END OF QUARTER',
  'end-game': 'END OF GAME',
};

function clampYard(y: number): number {
  return Math.min(100, Math.max(0, y));
}

export default function PlayReplay({
  play,
  homeTeam,
  awayTeam,
}: {
  play: PlayEvent;
  homeTeam: Team;
  awayTeam: Team;
}) {
  const [moved, setMoved] = useState(false);
  useEffect(() => {
    setMoved(false);
    const t = setTimeout(() => setMoved(true), 80);
    return () => clearTimeout(t);
  }, [play.id]);

  const possessionTeam = play.possessionTeamId === homeTeam.id ? homeTeam : awayTeam;
  const startPct = clampYard(play.yardLine);
  const endPct = clampYard(play.yardLine + play.yards);
  const isTouchdown = play.type === 'touchdown';
  const isTurnover = play.type === 'turnover';

  const badgeColor = isTouchdown
    ? 'bg-electric text-navy-950'
    : isTurnover
      ? 'bg-amber-400 text-navy-950'
      : 'bg-white text-navy-900';

  const ordinals = ['', '1st', '2nd', '3rd', '4th'];
  const downLabel =
    play.down >= 1 && play.down <= 4 ? `${ordinals[play.down]} & ${play.distance}` : null;

  return (
    <div className="flex flex-col gap-4">
      {/* Type badge + context */}
      <div className="flex flex-wrap items-center gap-2 md:gap-3">
        <span className={`rounded-md px-3 py-1 text-sm font-black tracking-widest ${badgeColor}`}>
          {TYPE_LABEL[play.type]}
        </span>
        <span className="text-sm font-bold text-white/80 md:text-base">
          Q{play.quarter} {formatClock(play.clockSeconds)}
        </span>
        {downLabel && (
          <span className="text-sm font-bold text-white/80 md:text-base">{downLabel}</span>
        )}
        <span className="text-sm font-bold tabular-nums text-white/80 md:text-base">
          {awayTeam.abbreviation} {play.awayScore} — {homeTeam.abbreviation} {play.homeScore}
        </span>
      </div>

      {/* Field strip: ball animates from start yard line to end yard line */}
      <div className="relative h-20 overflow-hidden rounded-lg ring-1 ring-white/20"
        style={{
          background:
            'repeating-linear-gradient(90deg, #166534 0 10%, #15803d 10% 20%)',
        }}
      >
        {/* Yard lines every 10 yards */}
        {Array.from({ length: 11 }, (_, i) => (
          <div
            key={i}
            className="absolute top-0 h-full w-px bg-white/40"
            style={{ left: `${i * 10}%` }}
          />
        ))}
        {/* Yard numbers */}
        {[10, 20, 30, 40, 50, 40, 30, 20, 10].map((n, i) => (
          <span
            key={i}
            className="absolute top-1 text-[10px] font-black text-white/60"
            style={{ left: `calc(${(i + 1) * 10}% - 6px)` }}
          >
            {n}
          </span>
        ))}
        {/* End zones */}
        <div className="absolute inset-y-0 left-0 flex w-[4%] items-center justify-center bg-navy-950/60">
          <span className="text-[9px] font-black tracking-widest text-white/70">OWN</span>
        </div>
        <div className="absolute inset-y-0 right-0 flex w-[4%] items-center justify-center bg-electric/70">
          <span className="text-[9px] font-black tracking-widest text-navy-950">TD</span>
        </div>
        {/* Starting spot ghost */}
        <div
          className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white/60"
          style={{ left: `${startPct}%` }}
        />
        {/* The ball */}
        <div
          className="absolute top-1/2 z-10 flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full text-[10px] font-black text-white shadow-lg ring-2 ring-white transition-[left] duration-[2200ms] ease-out"
          style={{
            left: `${moved ? endPct : startPct}%`,
            backgroundColor: possessionTeam.primaryColor,
          }}
        >
          {possessionTeam.abbreviation}
        </div>
      </div>

      {/* The play, in ESPN's own words */}
      <p className="text-base leading-snug text-white md:text-xl">{play.description}</p>
      <p className="text-sm font-bold text-electric-light md:text-base">
        {isTouchdown
          ? 'Touchdown.'
          : play.yards > 0
            ? `A gain of ${play.yards} yards.`
            : play.yards < 0
              ? `A loss of ${Math.abs(play.yards)} yards.`
              : 'No gain on the play.'}
      </p>
    </div>
  );
}
