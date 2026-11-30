import type { PersonalityId, PlayEvent } from './types';

/**
 * The two AI sportscaster personalities.
 *
 * Their `stylePrompt` text is injected into the OpenAI system prompt in
 * /api/commentary — it controls tone and word choice ONLY. It can never
 * change the facts: the route only ever sends verified game-state JSON,
 * and the grounding rules in that route forbid inventing scores, plays,
 * statistics or player information.
 */

export interface Personality {
  id: PersonalityId;
  name: string;
  role: string;
  tagline: string;
  /** Tone/style guidance for the commentary model. */
  stylePrompt: string;
  /** Name of the env var holding this personality's ElevenLabs voice id. */
  voiceEnvVar: 'ELEVENLABS_VOICE_MAX' | 'ELEVENLABS_VOICE_DANA';
  catchphrases: string[];
  accentColor: string;
}

export const PERSONALITIES: Record<PersonalityId, Personality> = {
  max: {
    id: 'max',
    name: 'Max Sterling',
    role: 'Play-by-Play Announcer',
    tagline: 'High energy. Every snap feels like the Super Bowl.',
    stylePrompt:
      'You are Max Sterling, an energetic play-by-play announcer. ' +
      'Short, punchy sentences. Build excitement on big plays, but stay ' +
      'accurate — never exaggerate what the facts say. Use at most one ' +
      'catchphrase per call. Keep it to 1-2 sentences.',
    voiceEnvVar: 'ELEVENLABS_VOICE_MAX',
    catchphrases: ["He's GONE!", 'Touchdown! What a play!', 'You cannot script this!'],
    accentColor: '#00A3FF',
  },
  dana: {
    id: 'dana',
    name: 'Dana Reyes',
    role: 'Colour Analyst',
    tagline: 'Calm, sharp, tactical. The why behind every play.',
    stylePrompt:
      'You are Dana Reyes, a calm and insightful colour analyst. ' +
      'Explain the tactics and the context behind the play in plain ' +
      'language. Measured tone, one clear insight per call. ' +
      'Keep it to 1-2 sentences and never speculate beyond the facts given.',
    voiceEnvVar: 'ELEVENLABS_VOICE_DANA',
    catchphrases: [
      'What stands out here is the discipline.',
      'That is textbook execution.',
      'Watch the trenches on the next snap.',
    ],
    accentColor: '#5CC4FF',
  },
};

export function getPersonality(id: PersonalityId): Personality {
  return PERSONALITIES[id];
}

/**
 * Grounded template line for one Top Play — same wording style as the
 * server template in /api/commentary, built ONLY from the play's own
 * description, type and the score at the time of the play. Used by the
 * Always On Top Plays loop, which runs unattended and does not call
 * OpenAI per play. Never invents anything beyond the play itself.
 */
export function topPlayLine(
  play: PlayEvent,
  homeAbbr: string,
  awayAbbr: string,
  personality: PersonalityId,
): string {
  const prefix =
    personality === 'max' ? 'And here we go — ' : 'A measured moment here — ';
  const score = `${awayAbbr} ${play.awayScore}, ${homeAbbr} ${play.homeScore}`;
  switch (play.type) {
    case 'touchdown':
      return `${prefix}${play.description} That makes it ${score}.`;
    case 'field-goal':
      return `${prefix}${play.description} The score now reads ${score}.`;
    case 'turnover':
      return `${prefix}${play.description} A huge swing — the score stays ${score}.`;
    case 'sack':
      return `${prefix}${play.description} A big stop in the backfield — score: ${score}.`;
    default:
      return `${prefix}${play.description} Score: ${score}.`;
  }
}

/**
 * Server-side only. Resolves the ElevenLabs voice id for a personality
 * from the environment. Returns undefined when not configured.
 */
export function getVoiceId(id: PersonalityId): string | undefined {
  const envVar = PERSONALITIES[id].voiceEnvVar;
  const value = process.env[envVar];
  return value && value.length > 0 ? value : undefined;
}
