import { NextRequest, NextResponse } from 'next/server';
import OpenAI from 'openai';
import type { GameState, PersonalityId, Player } from '@/lib/types';
import { getPersonality } from '@/lib/personalities';
import { formatClock } from '@/lib/sim/nfl';

export const dynamic = 'force-dynamic';

/**
 * POST /api/commentary — server-only OpenAI commentary generation.
 *
 * ANTI-HALLUCINATION DESIGN (enforced in code, not just documentation):
 *  1. The model ONLY receives facts extracted from the supplied,
 *     verified GameState — score, clock, last play, stat leaders.
 *  2. The system prompt explicitly forbids inventing scores, plays,
 *     statistics or player information, and forbids stating anything
 *     not present in the facts.
 *  3. The response echoes `factsUsed` and the `snapshotId` of the exact
 *     game state the line was generated from, so every line is traceable.
 *  4. Without an OpenAI key the route falls back to a deterministic
 *     template built ONLY from the same facts — still grounded, still
 *     disclosed as AI-generated on screen.
 */

function topBy(players: Player[], pick: (p: Player) => number): Player | undefined {
  return [...players].sort((a, b) => pick(b) - pick(a)).find((p) => pick(p) > 0);
}

function buildFacts(game: GameState): string[] {
  const facts: string[] = [];
  facts.push(
    `Score: ${game.awayTeam.abbreviation} ${game.awayScore}, ${game.homeTeam.abbreviation} ${game.homeScore}.`,
  );
  if (game.phase === 'live') {
    facts.push(`Quarter ${game.quarter}, ${formatClock(game.clockSeconds)} remaining in the quarter.`);
    facts.push(
      `Possession: ${game.possessionTeamId === game.homeTeam.id ? game.homeTeam.abbreviation : game.awayTeam.abbreviation}, down ${game.down}, ${game.distance} yards to go, ball on their own ${game.yardLine}.`,
    );
  } else {
    facts.push(`Game phase: ${game.phase}.`);
  }
  if (game.lastPlay) {
    facts.push(`Last play: ${game.lastPlay.description}`);
  }
  const topPasser = topBy(game.players, (p) => p.stats.passingYards);
  if (topPasser) {
    facts.push(
      `Top passer: ${topPasser.name} (${topPasser.teamId === game.homeTeam.id ? game.homeTeam.abbreviation : game.awayTeam.abbreviation}), ${topPasser.stats.passingYards} passing yards, ${topPasser.stats.passingTDs} touchdowns.`,
    );
  }
  const topRusher = topBy(game.players, (p) => p.stats.rushingYards);
  if (topRusher) {
    facts.push(
      `Top rusher: ${topRusher.name}, ${topRusher.stats.rushingYards} rushing yards, ${topRusher.stats.rushingTDs} touchdowns.`,
    );
  }
  const topReceiver = topBy(game.players, (p) => p.stats.receivingYards);
  if (topReceiver) {
    facts.push(
      `Top receiver: ${topReceiver.name}, ${topReceiver.stats.receivingYards} receiving yards, ${topReceiver.stats.receivingTDs} touchdowns.`,
    );
  }
  facts.push(
    `Total yards: ${game.awayTeam.abbreviation} ${game.awayStats.totalYards}, ${game.homeTeam.abbreviation} ${game.homeStats.totalYards}.`,
  );
  facts.push(
    `Turnovers: ${game.awayTeam.abbreviation} ${game.awayStats.turnovers}, ${game.homeTeam.abbreviation} ${game.homeStats.turnovers}.`,
  );
  return facts;
}

/** Grounded fallback used when OpenAI is not configured. */
function templateCommentary(game: GameState, personality: PersonalityId): string {
  const last = game.lastPlay;
  const score = `${game.awayTeam.abbreviation} ${game.awayScore}, ${game.homeTeam.abbreviation} ${game.homeScore}`;
  const prefix =
    personality === 'max' ? 'And here we go — ' : 'A measured moment here — ';
  if (!last) return `${prefix}Kickoff is coming up. The score is tied at 0-0.`;
  if (last.type === 'touchdown') {
    return `${prefix}${last.description} That makes it ${score}.`;
  }
  if (last.type === 'field-goal') {
    return `${prefix}${last.description} The score now reads ${score}.`;
  }
  if (last.type === 'turnover') {
    return `${prefix}${last.description} A huge swing — the score stays ${score}.`;
  }
  if (last.type === 'end-game') {
    return `${prefix}${last.description}`;
  }
  return `${prefix}${last.description} Score: ${score}.`;
}

export async function POST(req: NextRequest) {
  const body = (await req.json()) as {
    gameState?: GameState;
    personality?: PersonalityId;
    scene?: string;
  };
  const gameState = body.gameState;
  if (!gameState || !gameState.id) {
    return NextResponse.json({ error: 'gameState is required' }, { status: 400 });
  }
  const personality: PersonalityId = body.personality === 'dana' ? 'dana' : 'max';
  const person = getPersonality(personality);
  const facts = buildFacts(gameState);
  const snapshotId = gameState.snapshotId;

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json({
      text: templateCommentary(gameState, personality),
      factsUsed: facts,
      snapshotId,
      personality,
      generatedBy: 'template',
    });
  }

  const systemPrompt = [
    'You are an AI sports commentator for a live television broadcast.',
    person.stylePrompt,
    '',
    'STRICT GROUNDING RULES — these override everything else:',
    '1. You may ONLY use the facts listed in the GAME FACTS below. Every number, name and event in your reply must appear there.',
    '2. NEVER invent, estimate or round a score, play, statistic or player. Do not add players, teams, injuries, weather, crowd reactions or history that is not listed.',
    '3. If a fact is not listed, say nothing about it. If the facts are thin, keep the call short and plain.',
    '4. Do not contradict the facts. The score, quarter, clock and last play in the facts are the truth.',
    '5. Reply with 1-2 sentences only, in the announcer voice described above.',
  ].join('\n');

  try {
    const openai = new OpenAI({ apiKey });
    const completion = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      temperature: 0.3,
      max_tokens: 180,
      messages: [
        { role: 'system', content: systemPrompt },
        {
          role: 'user',
          content: `GAME FACTS (verified game state, snapshot ${snapshotId}):\n${facts.map((f) => `- ${f}`).join('\n')}\n\nCall the moment.`,
        },
      ],
    });
    const text = completion.choices[0]?.message?.content?.trim();
    if (!text) throw new Error('Empty completion');
    return NextResponse.json({
      text,
      factsUsed: facts,
      snapshotId,
      personality,
      generatedBy: 'openai',
    });
  } catch (err) {
    // Never fail the broadcast over commentary — fall back to the
    // grounded template so the show continues with verified facts.
    console.error('OpenAI commentary failed, using template fallback:', err);
    return NextResponse.json({
      text: templateCommentary(gameState, personality),
      factsUsed: facts,
      snapshotId,
      personality,
      generatedBy: 'template',
    });
  }
}
