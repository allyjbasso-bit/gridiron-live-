import type { GameSummary } from '@/lib/types';
import { formatClock } from '@/lib/sim/nfl';

/**
 * League-wide scores ticker — a continuous scrolling strip along the
 * bottom of the broadcast. The list is duplicated so the CSS scroll
 * animation loops seamlessly.
 */
export default function Ticker({ games }: { games: GameSummary[] }) {
  if (games.length === 0) return null;
  const items = [...games, ...games];
  return (
    <div className="relative flex h-9 items-center overflow-hidden border-t border-white/10 bg-navy-950/95">
      <div className="z-10 flex h-full shrink-0 items-center bg-electric px-3 text-xs font-black tracking-widest text-navy-950">
        SCORES
      </div>
      <div className="animate-ticker flex w-max items-center gap-8 whitespace-nowrap px-4">
        {items.map((g, i) => (
          <span key={`${g.id}-${i}`} className="flex items-center gap-2 text-sm font-semibold text-white/90">
            <span>{g.awayTeam.abbreviation} {g.homeScore === 0 && g.awayScore === 0 ? '' : g.awayScore}</span>
            <span className="text-white/40">@</span>
            <span>{g.homeTeam.abbreviation} {g.homeScore === 0 && g.awayScore === 0 ? '' : g.homeScore}</span>
            <span className="text-electric-light">
              {g.phase === 'pregame'
                ? 'PREGAME'
                : g.phase === 'halftime'
                  ? 'HALF'
                  : g.phase === 'postgame'
                    ? 'FINAL'
                    : `Q${g.quarter} ${formatClock(g.clockSeconds)}`}
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}
