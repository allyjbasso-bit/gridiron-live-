import type { GameState } from '@/lib/types';
import { formatClock } from '@/lib/sim/nfl';

/**
 * Full scoreboard scene: big team blocks, score, clock, last play.
 * Used as the default live scene and the anchor of the rotation.
 */
export default function Scoreboard({ game }: { game: GameState }) {
  const lastPlay = game.lastPlay;
  return (
    <div className="animate-fade-in flex h-full flex-col justify-center gap-6 px-10">
      <div className="text-center">
        <p className="text-sm font-bold tracking-[0.3em] text-electric-light">
          WEEK {game.week} &middot; NFL
        </p>
        <p className="mt-1 text-lg font-semibold text-white/70">
          {game.phase === 'pregame'
            ? 'Kickoff coming up'
            : game.phase === 'halftime'
              ? 'Halftime'
              : game.phase === 'postgame'
                ? 'Final'
                : `Q${game.quarter} — ${formatClock(game.clockSeconds)}`}
        </p>
      </div>

      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4">
        <div className="rounded-2xl bg-navy-800/80 p-6 text-center ring-1 ring-white/10">
          <div
            className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-full text-2xl font-black text-white"
            style={{ backgroundColor: game.awayTeam.primaryColor }}
          >
            {game.awayTeam.abbreviation.slice(0, 2)}
          </div>
          <p className="text-2xl font-bold text-white">
            {game.awayTeam.city} {game.awayTeam.name}
          </p>
          <p className="text-sm text-white/60">
            {game.awayTeam.wins}-{game.awayTeam.losses}
          </p>
          <p className="mt-2 text-7xl font-black tabular-nums text-white">{game.awayScore}</p>
        </div>

        <div className="text-center text-3xl font-black text-electric">VS</div>

        <div className="rounded-2xl bg-navy-800/80 p-6 text-center ring-1 ring-white/10">
          <div
            className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-full text-2xl font-black text-white"
            style={{ backgroundColor: game.homeTeam.primaryColor }}
          >
            {game.homeTeam.abbreviation.slice(0, 2)}
          </div>
          <p className="text-2xl font-bold text-white">
            {game.homeTeam.city} {game.homeTeam.name}
          </p>
          <p className="text-sm text-white/60">
            {game.homeTeam.wins}-{game.homeTeam.losses}
          </p>
          <p className="mt-2 text-7xl font-black tabular-nums text-white">{game.homeScore}</p>
        </div>
      </div>

      {lastPlay && (
        <div className="mx-auto max-w-3xl rounded-xl bg-navy-800/80 px-6 py-4 text-center ring-1 ring-white/10">
          <p className="text-xs font-bold tracking-widest text-electric-light">LAST PLAY</p>
          <p className="mt-1 text-lg text-white">{lastPlay.description}</p>
        </div>
      )}
    </div>
  );
}
