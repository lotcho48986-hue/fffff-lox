import { GoogleGenAI } from '@google/genai';
import fs from 'node:fs/promises';
import path from 'node:path';
import { OPENING_VOICE_CUES } from '../src/game/openingCinematicData';

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) {
  console.error('Missing GEMINI_API_KEY in environment');
  process.exit(1);
}

const ttsAi = new GoogleGenAI({
  apiKey,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const outDir = path.resolve(process.cwd(), 'public/audio/intro');

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateClip(cue: (typeof OPENING_VOICE_CUES)[number]) {
  const outPath = path.join(outDir, `${cue.id}.wav`);
  try {
    const existing = await fs.readFile(outPath);
    if (existing.length > 44 && existing.subarray(0, 4).toString('ascii') === 'RIFF') {
      const durSec = (existing.length - 44) / (24000 * 2);
      console.log(`[SKIP] ${cue.id}.wav -> ${existing.length} bytes (${durSec.toFixed(2)}s)`);
      return { id: cue.id, bytes: existing.length, durationSec: durSec, skipped: true };
    }
  } catch {
    // file does not exist yet
  }

  for (let attempt = 1; attempt <= 6; attempt++) {
    try {
      const response = await ttsAi.models.generateContent({
        model: 'gemini-3.8-flash-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: cue.text,
                speechMetadata: {
                  style: cue.voiceStyle,
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: cue.voiceName },
            },
          },
        },
      });

      const parts = response.candidates?.[0]?.content?.parts ?? [];
      const audioPart = parts.find((p) => p.inlineData?.data);
      const b64 = audioPart?.inlineData?.data;
      if (!b64) {
        throw new Error(`No audio data returned for ${cue.id}`);
      }
      const buf = Buffer.from(b64, 'base64');
      if (buf.subarray(0, 4).toString('ascii') !== 'RIFF') {
        throw new Error(`Invalid WAV RIFF header for ${cue.id}`);
      }
      await fs.writeFile(outPath, buf);
      const durSec = Math.max(0, (buf.length - 44) / (24000 * 2));
      console.log(
        `[GEN] ${cue.id}.wav -> ${buf.length} bytes (${durSec.toFixed(2)}s, planned ${(cue.endTime - cue.startTime).toFixed(2)}s)`,
      );
      return { id: cue.id, bytes: buf.length, durationSec: durSec, skipped: false };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      const is429 = msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED');
      if (!is429 || attempt === 6) throw err;
      console.log(`[429] ${cue.id} attempt ${attempt}: waiting 24s before retry...`);
      await sleep(24000);
    }
  }
  throw new Error(`Exhausted retries for ${cue.id}`);
}

async function main() {
  await fs.mkdir(outDir, { recursive: true });
  const results = [];
  for (const cue of OPENING_VOICE_CUES) {
    const res = await generateClip(cue);
    results.push(res);
    if (!res.skipped) {
      await sleep(21000);
    }
  }
  console.log('SUMMARY:', JSON.stringify(results));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
