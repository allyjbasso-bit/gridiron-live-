import type {
  BroadcastScene,
  CommentaryItem,
  GameState,
  GameSummary,
  PersonalityId,
} from '@/lib/types';
import Scorebug from './Scorebug';
import Scoreboard from './Scoreboard';
import PlayByPlay from './PlayByPlay';
import TeamStats from './TeamStats';
import PlayerCard from './PlayerCard';
import Ticker from './Ticker';
import PregamePanel from './PregamePanel';
import HalftimeReport from './HalftimeReport';
import PostgameSummary from './PostgameSummary';
import CommentaryBar from './CommentaryBar';

/**
 * BroadcastStage — the 16:9 broadcast frame.
 * Scorebug top-left on live scenes, the active scene in the middle,
 * commentary bar + scores ticker pinned to the bottom. Scene changes
 * remount with a fade/slide animation (keyed on scene + snapshot).
 */
export default function BroadcastStage({
  game,
  games,
  commentary,
  commentaryLoading,
  personality,
  scene,
}: {
  game: GameState;
  games: GameSummary[];
  commentary: CommentaryItem | null;
  commentaryLoading: boolean;
  personality: PersonalityId;
  scene: BroadcastScene;
}) {
  const featuredPlayers = [...game.players]
    .sort(
      (a, b) =>
        b.stats.passingYards + b.stats.rushingYards + b.stats.receivingYards -
        (a.stats.passingYards + a.stats.rushingYards + a.stats.receivingYards),
    )
    .slice(0, 4);

  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-black">
      <div
        className="relative flex aspect-video w-[min(100vw,177.78vh)] flex-col overflow-hidden bg-navy-900"
        data-scene={scene}
      >
        {/* Top bar: brand + scorebug */}
        <div className="flex items-start justify-between p-4">
          <div className="flex flex-col">
            <span className="font-display text-2xl font-black tracking-wide text-white">
              GRIDIRON <span className="text-electric">LIVE</span>
            </span>
            <span className="text-[11px] font-bold tracking-[0.25em] text-white/50">
              AI SPORTS NETWORK
            </span>
          </div>
          {game.phase !== 'pregame' && <Scorebug game={game} />}
        </div>

        {/* Scene */}
        <div key={`${scene}-${game.snapshotId}`} className="min-h-0 flex-1">
          {scene === 'pregame' && <PregamePanel game={game} />}
          {scene === 'scoreboard' && <Scoreboard game={game} />}
          {scene === 'playbyplay' && <PlayByPlay plays={game.plays} />}
          {scene === 'stats' && <TeamStats game={game} />}
          {scene === 'players' && (
            <div className="animate-fade-in flex h-full flex-col justify-center px-10">
              <h2 className="mb-5 text-3xl font-black tracking-wide text-white">PLAYERS TO WATCH</h2>
              <div className="grid grid-cols-4 gap-4">
                {featuredPlayers.map((player) => {
                  const team = player.teamId === game.homeTeam.id ? game.homeTeam : game.awayTeam;
                  return <PlayerCard key={player.id} player={player} team={team} />;
                })}
              </div>
              <p className="mt-4 text-center text-sm text-white/50">
                Simulated players — fictional names. Stats shown are from this game only.
              </p>
            </div>
          )}
          {scene === 'halftime' && <HalftimeReport game={game} />}
          {scene === 'postgame' && <PostgameSummary game={game} />}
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
