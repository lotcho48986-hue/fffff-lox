import 'dotenv/config';
import { GoogleGenAI } from '@google/genai';
import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

const INTRO_AUDIO_DIR = path.resolve(__dirname, 'public', 'audio', 'intro');
const DIST_DIR = path.resolve(__dirname, 'dist');

interface ServerCueDef {
  voiceName: 'Charon' | 'Fenrir' | 'Zephyr' | 'Kore' | 'Orus';
  voiceStyle: string;
  textEn: string;
  textAr: string;
}

const VOICE_CUE_ALLOWLIST: Record<string, ServerCueDef> = {
  s1_narrator: {
    voiceName: 'Charon',
    voiceStyle:
      'Deep, weathered, commanding AAA fantasy film narrator. Measured cinematic pacing with resonant, reverent gravitas and quiet wonder.',
    textEn:
      'Before kingdoms were born... before kings claimed the throne... before the world knew war... there was a balance that held all things together.',
    textAr:
      'قبل أن تولد الممالك... وقبل أن يعتلي الملوك العروش... وقبل أن يعرف العالم الحرب... كان هناك توازن يجمع كل شيء معاً.',
  },
  s2_narrator: {
    voiceName: 'Charon',
    voiceStyle:
      'Deep, reverent fantasy storyteller with rising awe and dramatic clarity as each ancient elemental force is named.',
    textEn:
      'Four ancient forces shaped the destiny of this world. Fire, Air, Stone, and Water... They were not merely sources of power. They were the foundation of life, and the guardians of its balance.',
    textAr:
      'أربع قوى قديمة شكّلت مصير هذا العالم. النار، والهواء، والحجر، والماء... لم تكن مجرد مصادر للقوة، بل كانت أساس الحياة وحماة توازنها.',
  },
  s3_narrator: {
    voiceName: 'Charon',
    voiceStyle: 'Foreboding, tragic cinematic narrator speaking of royal hubris and dark ambition.',
    textEn:
      'But one king desired more than a kingdom. Malakor wanted eternity. He believed that the power of the four would make him greater than death itself.',
    textAr:
      'لكن ملكاً واحداً أراد ما هو أعظم من مملكة. أراد مالاكور الخلود. وظن أن امتلاك القوى الأربع سيجعله أعظم من الموت نفسه.',
  },
  s3_malakor: {
    voiceName: 'Fenrir',
    voiceStyle:
      'Imperious, cold, darkly resonant immortal tyrant king. Commanding, echoing arrogance and ruthless conviction.',
    textEn: 'All four forces shall kneel before my crown. Even death itself will bow to eternity!',
    textAr: 'ستركع القوى الأربع أمام تاجي! حتى الموت نفسه سينحني للخلود!',
  },
  s4_narrator_a: {
    voiceName: 'Charon',
    voiceStyle:
      'Urgent, dramatic crescendo breaking into catastrophic dread on the word shattered.',
    textEn: 'And when he reached for what no mortal could command... the balance shattered.',
    textAr: 'وحين مدّ يده إلى ما لا يجرؤ فاني على قيادته... تحطم التوازن.',
  },
  s4_narrator_b: {
    voiceName: 'Charon',
    voiceStyle: 'Shattered, heavy, mournful gravity after catastrophe, slower deliberate cadence.',
    textEn:
      'Kingdoms fell. Civilizations disappeared. And the darkness found its way into every forgotten corner of the world.',
    textAr:
      'سقطت الممالك. واندثرت الحضارات. وتسلل الظلام إلى كل زاوية منسية في هذا العالم.',
  },
  s5_narrator: {
    voiceName: 'Charon',
    voiceStyle: 'Sombre, haunting chronicler reflecting across centuries of ruin and creeping dread.',
    textEn:
      'Centuries passed. The old world became a memory. Its greatest cities became ruins. Its ancient secrets disappeared beneath the earth. Yet the darkness never stopped growing.',
    textAr:
      'مرت قرون طويلة. أصبح العالم القديم مجرد ذكرى. وتحولت أعظم مدنه إلى أطلال. واختفت أسراره القديمة تحت الأرض. ومع ذلك... لم يتوقف الظلام عن النمو.',
  },
  s6_narrator: {
    voiceName: 'Charon',
    voiceStyle: 'Quiet, hushed anticipation slowly warming with ancient mystery and faint hope.',
    textEn:
      'But forgotten history is not always dead. Deep within the ruins, something was waiting... something connected to the very forces that shaped the world.',
    textAr:
      'لكن التاريخ المنسي لا يموت دائماً. في أعماق الأطلال، كان هناك شيء ينتظر... شيء مرتبط بالقوى ذاتها التي شكّلت العالم.',
  },
  s7_narrator_a: {
    voiceName: 'Charon',
    voiceStyle: 'Intimate, breathless cinematic reverence as light awakens in darkness.',
    textEn: 'And when all hope seemed lost... one soul awakened.',
    textAr: 'وعندما بدا أن كل أمل قد ضاع... استيقظت روح واحدة.',
  },
  s7_narrator_b: {
    voiceName: 'Charon',
    voiceStyle: 'Awestruck, solemn promise building with rising heroic conviction.',
    textEn: 'One soul carrying a power that should never have existed in mortal hands.',
    textAr: 'روح تحمل قوة لم يكن لها أن توجد يوماً في أيدي الفانين.',
  },
  s7_mysterious: {
    voiceName: 'Zephyr',
    voiceStyle:
      'Soft, ethereal, hauntingly close whispered female spirit voice echoing gently through ancient stone.',
    textEn: 'Your journey begins...',
    textAr: 'رحلتك تبدأ الآن...',
  },
};

const apiKey = process.env.GEMINI_API_KEY?.trim() || '';
const ttsAi = apiKey
  ? new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

const voiceMemoryCache = new Map<string, Buffer>();
const inflightGeneration = new Map<string, Promise<Buffer>>();

async function generateLocalizedWav(clipId: string, lang: 'en' | 'ar'): Promise<Buffer> {
  const cue = VOICE_CUE_ALLOWLIST[clipId];
  const cacheKey = `${clipId}:${lang}`;
  const memHit = voiceMemoryCache.get(cacheKey);
  if (memHit) return memHit;

  // Serve pre-generated high-fidelity studio WAVs first when available
  const staticPath = path.resolve(INTRO_AUDIO_DIR, lang === 'ar' ? `${clipId}_ar.wav` : `${clipId}.wav`);
  if (staticPath.startsWith(INTRO_AUDIO_DIR + path.sep)) {
    try {
      const fileBuf = await fs.readFile(staticPath);
      if (fileBuf.length > 44 && fileBuf.subarray(0, 4).toString('ascii') === 'RIFF') {
        voiceMemoryCache.set(cacheKey, fileBuf);
        return fileBuf;
      }
    } catch {
      // Fall through to Gemini TTS generation if file is not pre-rendered
    }
  }

  if (!ttsAi) {
    throw new Error('TTS service unavailable without GEMINI_API_KEY');
  }

  const existingPromise = inflightGeneration.get(cacheKey);
  if (existingPromise) return existingPromise;

  const task = (async () => {
    const text = lang === 'ar' ? cue.textAr : cue.textEn;
    const style =
      lang === 'ar'
        ? `${cue.voiceStyle} Speak clear, eloquent Modern Standard Arabic with dramatic cinematic weight.`
        : cue.voiceStyle;

    const response = await ttsAi.models.generateContent({
      model: 'gemini-3.8-flash-lite-tts',
      contents: [
        {
          role: 'user',
          parts: [
            {
              text,
              speechMetadata: { style },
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
      throw new Error('Voice synthesis produced empty audio');
    }
    const wavBuf = Buffer.from(b64, 'base64');
    if (wavBuf.subarray(0, 4).toString('ascii') !== 'RIFF') {
      throw new Error('Unexpected audio format from TTS upstream');
    }
    voiceMemoryCache.set(cacheKey, wavBuf);
    return wavBuf;
  })();

  inflightGeneration.set(cacheKey, task);
  try {
    return await task;
  } finally {
    inflightGeneration.delete(cacheKey);
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, ttsConfigured: Boolean(ttsAi) });
  });

  app.get('/api/cinematic/voice', async (req, res) => {
    const clipId = typeof req.query.clipId === 'string' ? req.query.clipId : '';
    const langRaw = typeof req.query.lang === 'string' ? req.query.lang : 'en';
    const lang = langRaw === 'ar' ? 'ar' : langRaw === 'en' ? 'en' : null;

    if (!clipId || !(clipId in VOICE_CUE_ALLOWLIST) || !lang) {
      res.status(400).json({ error: 'Invalid clipId or language parameter' });
      return;
    }

    try {
      const wavBuf = await generateLocalizedWav(clipId, lang);
      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(wavBuf);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to generate voice audio';
      res.status(503).json({ error: message });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(DIST_DIR));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server boot failed:', err);
  process.exit(1);
});
