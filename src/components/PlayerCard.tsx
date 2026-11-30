import type { Player, Team } from '@/lib/types';

/**
 * Player performance card. The stat line shown depends on position and
 * only ever displays numbers accumulated in this game — no career or
 * external stats are ever shown, because the simulation has none.
 */
export default function PlayerCard({ player, team }: { player: Player; team: Team }) {
  const s = player.stats;

  function statLine(): string {
    switch (player.position) {
      case 'QB':
        return `${s.completions}/${s.attempts} · ${s.passingYards} YDS · ${s.passingTDs} TD · ${s.interceptions} INT`;
      case 'RB':
        return `${s.carries} CAR · ${s.rushingYards} YDS · ${s.rushingTDs} TD`;
      case 'WR':
      case 'TE':
        return `${s.receptions} REC · ${s.receivingYards} YDS · ${s.receivingTDs} TD`;
      case 'K':
        return `FG ${s.fieldGoalsMade}/${s.fieldGoalsAttempted} · XP ${s.extraPointsMade}`;
      case 'LB':
      case 'CB':
      case 'S':
        return `${s.tackles} TKL · ${s.sacks} SCK · ${s.defensiveINTs} INT`;
      case 'DE':
        return `${s.sacks} SCK · ${s.tackles} TKL`;
      default:
        return '';
    }
  }

  return (
    <div className="flex flex-col items-center rounded-2xl bg-navy-800/80 p-3 text-center ring-1 ring-white/10 md:p-5">
      <div
        className="flex h-12 w-12 items-center justify-center rounded-full text-lg font-black text-white ring-2 ring-white/30 md:h-14 md:w-14 md:text-xl"
        style={{ backgroundColor: team.primaryColor }}
      >
        {player.number}
      </div>
      <p className="mt-3 text-base font-bold leading-tight text-white md:text-lg">{player.name}</p>
      <p className="text-sm font-semibold text-electric-light">
        {team.abbreviation} · {player.position}
      </p>
      <p className="mt-2 text-sm font-bold tabular-nums text-white/85">{statLine()}</p>
    </div>
  );
}
