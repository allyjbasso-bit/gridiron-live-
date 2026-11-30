import type { PlayEvent } from '@/lib/types';
import { formatClock } from '@/lib/sim/nfl';

/**
 * Play-by-play scene: newest plays first, with quarter/clock stamps.
 * Scoring plays are highlighted in electric blue.
 */
export default function PlayByPlay({ plays }: { plays: PlayEvent[] }) {
  const sorted = [...plays].sort((a, b) => b.sequence - a.sequence).slice(0, 9);
  const isScoring = (p: PlayEvent) => p.type === 'touchdown' || p.type === 'field-goal';

  return (
    <div className="animate-fade-in flex flex-col px-4 py-4 md:h-full md:px-10 md:py-6">
      <h2 className="mb-4 text-2xl font-black tracking-wide text-white md:text-3xl">
        PLAY-BY-PLAY
      </h2>
      {sorted.length === 0 && (
        <p className="text-base text-white/60 md:text-lg">No plays yet — kickoff is coming up.</p>
      )}
      <ol className="flex flex-col gap-2 overflow-hidden">
        {sorted.map((play) => (
          <li
            key={play.id}
            className={`flex items-start gap-2 rounded-lg px-3 py-3 ring-1 md:gap-4 md:px-4 ${
              isScoring(play)
                ? 'bg-electric/20 ring-electric/60'
                : 'bg-navy-800/80 ring-white/10'
            }`}
          >
            <span className="w-14 shrink-0 pt-0.5 text-xs font-bold tabular-nums text-electric-light md:w-20 md:text-sm">
              Q{play.quarter} {formatClock(play.clockSeconds)}
            </span>
            <span className="w-11 shrink-0 pt-0.5 text-xs font-bold text-white/70 md:w-16 md:text-sm">
              {play.homeScore}-{play.awayScore}
            </span>
            <span className="min-w-0 break-words text-sm leading-snug text-white md:text-base">{play.description}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
