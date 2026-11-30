import type { GameState } from '@/lib/types';

/**
 * Team statistics comparison: head-to-head bars for the key numbers.
 * Every value comes from the accumulated play log — nothing is asserted.
 */

function formatTop(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

interface Row {
  label: string;
  home: number | string;
  away: number | string;
  homeNum: number;
  awayNum: number;
}

export default function TeamStats({ game }: { game: GameState }) {
  const rows: Row[] = [
    { label: 'Total yards', home: game.homeStats.totalYards, away: game.awayStats.totalYards, homeNum: game.homeStats.totalYards, awayNum: game.awayStats.totalYards },
    { label: 'Passing yards', home: game.homeStats.passingYards, away: game.awayStats.passingYards, homeNum: game.homeStats.passingYards, awayNum: game.awayStats.passingYards },
    { label: 'Rushing yards', home: game.homeStats.rushingYards, away: game.awayStats.rushingYards, homeNum: game.homeStats.rushingYards, awayNum: game.awayStats.rushingYards },
    { label: 'First downs', home: game.homeStats.firstDowns, away: game.awayStats.firstDowns, homeNum: game.homeStats.firstDowns, awayNum: game.awayStats.firstDowns },
    {
      label: '3rd down',
      home: `${game.homeStats.thirdDownMade}/${game.homeStats.thirdDownAttempts}`,
      away: `${game.awayStats.thirdDownMade}/${game.awayStats.thirdDownAttempts}`,
      homeNum: game.homeStats.thirdDownAttempts === 0 ? 0 : game.homeStats.thirdDownMade / game.homeStats.thirdDownAttempts,
      awayNum: game.awayStats.thirdDownAttempts === 0 ? 0 : game.awayStats.thirdDownMade / game.awayStats.thirdDownAttempts,
    },
    { label: 'Turnovers', home: game.homeStats.turnovers, away: game.awayStats.turnovers, homeNum: game.homeStats.turnovers, awayNum: game.awayStats.turnovers },
    {
      label: 'Time of possession',
      home: formatTop(game.homeStats.timeOfPossessionSeconds),
      away: formatTop(game.awayStats.timeOfPossessionSeconds),
      homeNum: game.homeStats.timeOfPossessionSeconds,
      awayNum: game.awayStats.timeOfPossessionSeconds,
    },
  ];

  return (
    <div className="animate-fade-in flex flex-col px-4 py-4 md:h-full md:px-10 md:py-6">
      <h2 className="mb-2 text-2xl font-black tracking-wide text-white md:text-3xl">TEAM STATS</h2>
      <div className="mb-5 flex justify-between text-lg font-bold md:text-xl">
        <span style={{ color: game.awayTeam.primaryColor === '#000000' ? '#FFFFFF' : game.awayTeam.primaryColor }}>
          {game.awayTeam.abbreviation}
        </span>
        <span className="text-white/50">vs</span>
        <span style={{ color: game.homeTeam.primaryColor === '#000000' ? '#FFFFFF' : game.homeTeam.primaryColor }}>
          {game.homeTeam.abbreviation}
        </span>
      </div>
      <div className="flex flex-col gap-4">
        {rows.map((row) => {
          const total = row.homeNum + row.awayNum;
          const awayPct = total === 0 ? 50 : (row.awayNum / total) * 100;
          const homePct = total === 0 ? 50 : (row.homeNum / total) * 100;
          return (
            <div key={row.label}>
              <div className="mb-1 grid grid-cols-[1fr_auto_1fr] items-baseline text-sm md:text-base">
                <span className="text-left font-black tabular-nums text-white">{row.away}</span>
                <span className="px-2 text-xs font-semibold tracking-wider text-white/60 md:px-4 md:text-sm">{row.label.toUpperCase()}</span>
                <span className="text-right font-black tabular-nums text-white">{row.home}</span>
              </div>
              <div className="flex h-2.5 overflow-hidden rounded-full bg-white/10">
                <div className="bg-electric transition-all" style={{ width: `${awayPct}%` }} />
                <div className="bg-white transition-all" style={{ width: `${homePct}%` }} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
