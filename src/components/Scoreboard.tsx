import type { GameState } from '@/lib/types';
import { formatClock } from '@/lib/sim/nfl';

/**
 * Full scoreboard scene: big team blocks, score, clock, last play.
 * Used as the default live scene and the anchor of the rotation.
 */
export default function Scoreboard({ game }: { game: GameState }) {
  const lastPlay = game.lastPlay;
  return (
    <div className="animate-fade-in flex flex-col justify-center gap-4 px-4 md:h-full md:gap-6 md:px-10">
      <div className="text-center">
        <p className="text-sm font-bold tracking-[0.3em] text-electric-light">
          WEEK {game.week} &middot; NFL
        </p>
        <p className="mt-1 text-base font-semibold text-white/70 md:text-lg">
          {game.phase === 'pregame'
            ? 'Kickoff coming up'
            : game.phase === 'halftime'
              ? 'Halftime'
              : game.phase === 'postgame'
                ? 'Final'
                : `Q${game.quarter} — ${formatClock(game.clockSeconds)}`}
        </p>
      </div>

      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 md:gap-4">
        <div className="rounded-2xl bg-navy-800/80 p-3 text-center ring-1 ring-white/10 md:p-6">
          <div
            className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full text-lg font-black text-white md:h-16 md:w-16 md:text-2xl"
            style={{ backgroundColor: game.awayTeam.primaryColor }}
          >
            {game.awayTeam.abbreviation.slice(0, 2)}
          </div>
          <p className="text-base font-bold text-white md:text-2xl">
            {game.awayTeam.city} {game.awayTeam.name}
          </p>
          <p className="text-xs text-white/60 md:text-sm">
            {game.awayTeam.wins}-{game.awayTeam.losses}
          </p>
          <p className="mt-2 text-5xl font-black tabular-nums text-white md:text-7xl">{game.awayScore}</p>
        </div>

        <div className="text-center text-xl font-black text-electric md:text-3xl">VS</div>

        <div className="rounded-2xl bg-navy-800/80 p-3 text-center ring-1 ring-white/10 md:p-6">
          <div
            className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full text-lg font-black text-white md:h-16 md:w-16 md:text-2xl"
            style={{ backgroundColor: game.homeTeam.primaryColor }}
          >
            {game.homeTeam.abbreviation.slice(0, 2)}
          </div>
          <p className="text-base font-bold text-white md:text-2xl">
            {game.homeTeam.city} {game.homeTeam.name}
          </p>
          <p className="text-xs text-white/60 md:text-sm">
            {game.homeTeam.wins}-{game.homeTeam.losses}
          </p>
          <p className="mt-2 text-5xl font-black tabular-nums text-white md:text-7xl">{game.homeScore}</p>
        </div>
      </div>

      {lastPlay && (
        <div className="mx-auto max-w-3xl rounded-xl bg-navy-800/80 px-4 py-3 text-center ring-1 ring-white/10 md:px-6 md:py-4">
          <p className="text-xs font-bold tracking-widest text-electric-light">LAST PLAY</p>
          <p className="mt-1 text-base text-white md:text-lg">{lastPlay.description}</p>
        </div>
      )}
    </div>
  );
}
