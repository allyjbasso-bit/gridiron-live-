import { NextRequest, NextResponse } from 'next/server';
import type { PersonalityId } from '@/lib/types';
import { getVoiceId } from '@/lib/personalities';

export const dynamic = 'force-dynamic';

/**
 * POST /api/tts — server-only ElevenLabs text-to-speech proxy.
 *
 * The ElevenLabs API key NEVER leaves the server: the browser posts
 * plain text here and receives raw audio/mpeg back. Voice ids come
 * from ELEVENLABS_VOICE_MAX / ELEVENLABS_VOICE_DANA.
 *
 * Body: { text: string, personality?: 'max' | 'dana' }
 * Returns audio/mpeg on success, JSON error with 503 when TTS is not
 * configured or the provider rejects the request.
 */
export async function POST(req: NextRequest) {
  const body = (await req.json()) as { text?: string; personality?: PersonalityId };
  const text = (body.text ?? '').trim();
  if (!text) {
    return NextResponse.json({ error: 'text is required' }, { status: 400 });
  }
  const personality: PersonalityId = body.personality === 'dana' ? 'dana' : 'max';

  const apiKey = process.env.ELEVENLABS_API_KEY;
  const voiceId = getVoiceId(personality);
  if (!apiKey || !voiceId) {
    return NextResponse.json(
      { error: 'Text-to-speech is not configured (ELEVENLABS_API_KEY / voice id missing)' },
      { status: 503 },
    );
  }

  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
    method: 'POST',
    headers: {
      'xi-api-key': apiKey,
      'Content-Type': 'application/json',
      Accept: 'audio/mpeg',
    },
    body: JSON.stringify({
      text,
      model_id: 'eleven_turbo_v2_5',
      voice_settings: { stability: 0.5, similarity_boost: 0.75 },
    }),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    console.error('ElevenLabs TTS failed:', res.status, detail.slice(0, 200));
    return NextResponse.json(
      { error: `ElevenLabs request failed (HTTP ${res.status})` },
      { status: 503 },
    );
  }

  const audio = await res.arrayBuffer();
  return new NextResponse(audio, {
    headers: {
      'Content-Type': 'audio/mpeg',
      'Cache-Control': 'no-store',
    },
  });
}
