import express, { Request, Response } from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  GoogleGenAI,
  LiveServerMessage,
  Modality,
  ThinkingLevel,
  Type,
} from '@google/genai';
import {
  splitTextIntoChunks,
  concatenateWavBuffers,
  parseWavMetadata,
  wrapPcmAsWav,
} from './src/utils/audioUtils';
import {
  validateSingleSpeechInput,
  validateDialogueTurns,
  sanitizeSpeakerTag,
} from './src/utils/scriptUtils';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_BASE_VOICES = new Set(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr']);
const ALLOWED_TTS_MODELS = new Set([
  'gemini-3.8-live',
  'gemini-3.8-flash-tts',
  'gemini-3.8-flash-lite-tts',
]);

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const err = new Error('GEMINI_API_KEY is not configured in environment secrets.');
    (err as Error & { statusCode?: number }).statusCode = 500;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 1): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      const status =
        (err as { status?: number; statusCode?: number })?.status ??
        (err as { statusCode?: number })?.statusCode ??
        0;
      const msg = err instanceof Error ? err.message : String(err);
      const isQuota = status === 429 || /RESOURCE_EXHAUSTED|quota exceeded/i.test(msg);
      const isTransient =
        !isQuota &&
        (status === 503 || status === 500 || /temporarily|unavailable|timeout|ECONNRESET|503/i.test(msg));

      if (!isTransient || attempt === maxRetries) {
        throw err;
      }
      const delayMs = 500 * Math.pow(2, attempt);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  throw lastError;
}

function isQuotaOrRateLimitError(err: unknown): boolean {
  const status =
    (err as { status?: number; statusCode?: number })?.status ??
    (err as { statusCode?: number })?.statusCode ??
    0;
  const msg = err instanceof Error ? err.message : String(err);
  return status === 429 || /RESOURCE_EXHAUSTED|quota|429/i.test(msg);
}

function formatApiError(err: unknown): { status: number; message: string } {
  let rawMsg = err instanceof Error ? err.message : 'Unexpected server error.';
  try {
    const parsed = JSON.parse(rawMsg);
    if (parsed?.error?.message) {
      rawMsg = parsed.error.message;
    }
  } catch {
    // rawMsg is already plain text
  }

  const status =
    (err as { status?: number; statusCode?: number })?.status ??
    (err as { statusCode?: number })?.statusCode ??
    500;

  if (/API_KEY_INVALID|PERMISSION_DENIED/i.test(rawMsg) || status === 403) {
    return {
      status: 403,
      message: 'API key permission error. Please verify GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (/RESOURCE_EXHAUSTED/i.test(rawMsg) || status === 429) {
    return {
      status: 429,
      message: `Voice synthesis quota exceeded (${rawMsg}). Wait a moment or select a billing-enabled key in Settings > Secrets.`,
    };
  }
  return {
    status: status >= 400 && status < 600 ? status : 500,
    message: rawMsg,
  };
}

/**
 * Synthesizes natural 24kHz WAV audio using Gemini 3.8 Live Native Audio (`gemini-3.8-live`).
 */
async function synthesizeWithLiveAudio(
  ai: GoogleGenAI,
  text: string,
  voiceName: string,
  stylePrompt: string,
  onPcmChunk?: (pcmBase64: string) => void,
): Promise<Uint8Array> {
  return new Promise<Uint8Array>((resolve, reject) => {
    const pcmChunks: Uint8Array[] = [];
    let settled = false;
    let sessionRef: Awaited<ReturnType<typeof ai.live.connect>> | null = null;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        sessionRef?.close();
      } catch {
        // ignore
      }
      if (pcmChunks.length > 0) {
        const total = pcmChunks.reduce((acc, c) => acc + c.length, 0);
        const merged = new Uint8Array(total);
        let offset = 0;
        for (const c of pcmChunks) {
          merged.set(c, offset);
          offset += c.length;
        }
        resolve(wrapPcmAsWav(merged, 24000, 1, 16));
      } else {
        reject(new Error('Live audio synthesis timed out before receiving audio.'));
      }
    }, 30000);

    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        sessionRef?.close();
      } catch {
        // ignore
      }
      if (err) {
        reject(err);
        return;
      }
      const total = pcmChunks.reduce((acc, c) => acc + c.length, 0);
      if (total === 0) {
        reject(new Error('Live audio session completed with no audio output.'));
        return;
      }
      const merged = new Uint8Array(total);
      let offset = 0;
      for (const c of pcmChunks) {
        merged.set(c, offset);
        offset += c.length;
      }
      resolve(wrapPcmAsWav(merged, 24000, 1, 16));
    };

    ai.live
      .connect({
        model: 'gemini-3.8-live',
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
          systemInstruction:
            `You are an elite human voice actor. Read the exact script inside the user's message verbatim, aloud, with completely natural human pacing, emotional warmth, and subtle breath pauses. Interpret stage tags such as <breath>, <laugh>, <gasp>, |mhm|, or |yeah| as real vocal expressions—never speak the tag text literally. Do NOT add any intro, commentary, or extra words. Vocal direction: ${stylePrompt}`,
        },
        callbacks: {
          onmessage: (message: LiveServerMessage) => {
            for (const part of message.serverContent?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                const raw = new Uint8Array(Buffer.from(part.inlineData.data, 'base64'));
                pcmChunks.push(raw);
                if (onPcmChunk) {
                  onPcmChunk(part.inlineData.data);
                }
              }
            }
            if (message.serverContent?.turnComplete) {
              finish();
            }
          },
          onerror: (evt: unknown) => {
            const msg =
              evt instanceof Error
                ? evt.message
                : (evt as { message?: string })?.message || 'Live audio connection error.';
            finish(new Error(msg));
          },
          onclose: (evt: unknown) => {
            if (!settled) {
              const reason = (evt as { reason?: string })?.reason;
              if (pcmChunks.length > 0) {
                finish();
              } else {
                finish(new Error(reason || 'Live audio session closed before output completed.'));
              }
            }
          },
        },
      })
      .then((session) => {
        sessionRef = session;
        if (settled) {
          session.close();
          return;
        }
        session.sendClientContent({
          turns: [
            {
              role: 'user',
              parts: [{ text: `Read this exact script aloud verbatim:\n\n${text}` }],
            },
          ],
          turnComplete: true,
        });
      })
      .catch((err) => {
        finish(err instanceof Error ? err : new Error(String(err)));
      });
  });
}

async function synthesizeChunkViaTts(
  ai: GoogleGenAI,
  chunkText: string,
  model: string,
  voiceName: string,
  stylePrompt: string,
): Promise<Uint8Array> {
  const response = await withRetry(() =>
    ai.models.generateContent({
      model,
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: chunkText,
              speechMetadata: {
                style: stylePrompt,
              },
            },
          ],
        },
      ],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName },
          },
        },
      },
    }),
  );

  const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!base64Audio) {
    throw new Error('Speech model returned no audio payload for this script.');
  }
  return new Uint8Array(Buffer.from(base64Audio, 'base64'));
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      hasApiKey: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  // Single-Speaker Studio WAV Synthesis
  app.post('/api/tts/single', async (req: Request, res: Response) => {
    try {
      const { text, baseVoice = 'Kore', stylePrompt = '', model = 'gemini-3.8-flash-tts' } =
        req.body ?? {};

      const validation = validateSingleSpeechInput(String(text ?? ''));
      if (!validation.valid) {
        res.status(400).json({ error: validation.error });
        return;
      }

      const safeVoice = ALLOWED_BASE_VOICES.has(baseVoice) ? baseVoice : 'Kore';
      let activeModel = ALLOWED_TTS_MODELS.has(model) ? model : 'gemini-3.8-flash-tts';
      const safeStyle =
        typeof stylePrompt === 'string' && stylePrompt.trim().length > 0
          ? stylePrompt.trim()
          : 'Natural, expressive, warm human voice delivery';

      const chunks = splitTextIntoChunks(String(text), 950);
      const ai = getAiClient();
      const wavBuffers: Uint8Array[] = [];

      for (const chunkText of chunks) {
        if (activeModel === 'gemini-3.8-live') {
          wavBuffers.push(await synthesizeWithLiveAudio(ai, chunkText, safeVoice, safeStyle));
        } else {
          try {
            wavBuffers.push(
              await synthesizeChunkViaTts(ai, chunkText, activeModel, safeVoice, safeStyle),
            );
          } catch (err) {
            if (isQuotaOrRateLimitError(err)) {
              // Seamless fallback to Gemini 3.8 Live Native Audio when TTS quota is exhausted
              activeModel = 'gemini-3.8-live';
              wavBuffers.push(await synthesizeWithLiveAudio(ai, chunkText, safeVoice, safeStyle));
            } else {
              throw err;
            }
          }
        }
      }

      const finalWav = concatenateWavBuffers(wavBuffers);
      const meta = parseWavMetadata(finalWav);

      res.json({
        audioBase64: Buffer.from(finalWav).toString('base64'),
        mimeType: 'audio/wav',
        durationSeconds: meta.durationSeconds,
        sampleRate: meta.sampleRate,
        chunkCount: chunks.length,
        model: activeModel,
      });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Real-time Streaming Single-Speaker Synthesis (SSE of raw 24kHz L16 PCM chunks)
  app.post('/api/tts/stream', async (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');

    const sendEvent = (payload: Record<string, unknown>) => {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    try {
      const { text, baseVoice = 'Kore', stylePrompt = '', model = 'gemini-3.8-flash-lite-tts' } =
        req.body ?? {};

      const validation = validateSingleSpeechInput(String(text ?? ''));
      if (!validation.valid) {
        sendEvent({ type: 'error', error: validation.error });
        res.end();
        return;
      }

      const safeVoice = ALLOWED_BASE_VOICES.has(baseVoice) ? baseVoice : 'Kore';
      let activeModel = ALLOWED_TTS_MODELS.has(model) ? model : 'gemini-3.8-flash-lite-tts';
      const safeStyle =
        typeof stylePrompt === 'string' && stylePrompt.trim().length > 0
          ? stylePrompt.trim()
          : 'Natural, expressive, warm human voice delivery';

      const ai = getAiClient();
      let chunkIndex = 0;

      const streamViaLive = async () => {
        activeModel = 'gemini-3.8-live';
        await synthesizeWithLiveAudio(ai, String(text).trim(), safeVoice, safeStyle, (pcmBase64) => {
          chunkIndex += 1;
          sendEvent({ type: 'chunk', index: chunkIndex, pcmBase64 });
        });
      };

      if (activeModel === 'gemini-3.8-live') {
        await streamViaLive();
      } else {
        try {
          const responseStream = await withRetry(() =>
            ai.models.generateContentStream({
              model: activeModel,
              contents: [
                {
                  role: 'user',
                  parts: [
                    {
                      text: String(text).trim(),
                      speechMetadata: {
                        style: safeStyle,
                      },
                    },
                  ],
                },
              ],
              config: {
                responseModalities: ['AUDIO'],
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: { voiceName: safeVoice },
                  },
                },
              },
            }),
          );

          for await (const chunk of responseStream) {
            const data = chunk.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
            if (data) {
              chunkIndex += 1;
              sendEvent({ type: 'chunk', index: chunkIndex, pcmBase64: data });
            }
          }
        } catch (err) {
          if (isQuotaOrRateLimitError(err) && chunkIndex === 0) {
            await streamViaLive();
          } else {
            throw err;
          }
        }
      }

      if (chunkIndex === 0) {
        sendEvent({ type: 'error', error: 'Stream finished without audio chunks.' });
      } else {
        sendEvent({ type: 'done', totalChunks: chunkIndex, sampleRate: 24000, model: activeModel });
      }
      res.end();
    } catch (err) {
      const formatted = formatApiError(err);
      sendEvent({ type: 'error', error: formatted.message });
      res.end();
    }
  });

  // Dual-Speaker Dialogue & Podcast Synthesis (gemini-3.8-flash-tts with Live Audio fallback)
  app.post('/api/tts/dialogue', async (req: Request, res: Response) => {
    try {
      const { turns = [], speakerA, speakerB } = req.body ?? {};
      const nameA = sanitizeSpeakerTag(String(speakerA?.name ?? 'Alex'), 'Alex');
      const nameB = sanitizeSpeakerTag(String(speakerB?.name ?? 'Maya'), 'Maya');
      const voiceA = ALLOWED_BASE_VOICES.has(speakerA?.baseVoice) ? speakerA.baseVoice : 'Puck';
      const voiceB = ALLOWED_BASE_VOICES.has(speakerB?.baseVoice) ? speakerB.baseVoice : 'Kore';
      const styleA =
        String(speakerA?.stylePrompt ?? '').trim() || 'Engaging, natural conversational speaker';
      const styleB =
        String(speakerB?.stylePrompt ?? '').trim() || 'Warm, articulate co-host with natural timing';

      const cleanTurns = Array.isArray(turns)
        ? turns
            .map((t: { speakerSlot?: string; text?: string }) => ({
              speakerSlot: (t.speakerSlot === 'B' ? 'B' : 'A') as 'A' | 'B',
              text: String(t.text ?? '').trim(),
            }))
            .filter((t) => t.text.length > 0)
        : [];

      const validation = validateDialogueTurns(cleanTurns, nameA, nameB);
      if (!validation.valid) {
        res.status(400).json({ error: validation.error });
        return;
      }

      const ai = getAiClient();
      const parts = cleanTurns.map((turn) => {
        const isA = turn.speakerSlot === 'A';
        const speakerName = isA ? nameA : nameB;
        const speakerStyle = isA ? styleA : styleB;
        return {
          text: `${speakerName}: ${turn.text}`,
          speechMetadata: {
            speaker: speakerName,
            style: speakerStyle,
          },
        };
      });

      try {
        const response = await withRetry(() =>
          ai.models.generateContent({
            model: 'gemini-3.8-flash-tts',
            contents: [
              {
                role: 'user',
                parts,
              },
            ],
            config: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                multiSpeakerVoiceConfig: {
                  speakerVoiceConfigs: [
                    {
                      speaker: nameA,
                      voiceConfig: {
                        prebuiltVoiceConfig: { voiceName: voiceA },
                      },
                    },
                    {
                      speaker: nameB,
                      voiceConfig: {
                        prebuiltVoiceConfig: { voiceName: voiceB },
                      },
                    },
                  ],
                },
              },
            },
          }),
        );

        const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
        if (!base64Audio) {
          throw new Error('Dialogue model returned no audio output.');
        }

        const wavBytes = new Uint8Array(Buffer.from(base64Audio, 'base64'));
        const meta = parseWavMetadata(wavBytes);

        res.json({
          audioBase64: base64Audio,
          mimeType: 'audio/wav',
          durationSeconds: meta.durationSeconds,
          sampleRate: meta.sampleRate,
          model: 'gemini-3.8-flash-tts',
        });
      } catch (err) {
        if (!isQuotaOrRateLimitError(err)) {
          throw err;
        }
        // Synthesize each speaker turn cleanly via Gemini 3.8 Live Native Audio and stitch WAV
        const turnWavs: Uint8Array[] = [];
        for (const turn of cleanTurns) {
          const isA = turn.speakerSlot === 'A';
          const wav = await synthesizeWithLiveAudio(
            ai,
            turn.text,
            isA ? voiceA : voiceB,
            isA ? styleA : styleB,
          );
          turnWavs.push(wav);
        }
        const combinedWav = concatenateWavBuffers(turnWavs);
        const meta = parseWavMetadata(combinedWav);
        res.json({
          audioBase64: Buffer.from(combinedWav).toString('base64'),
          mimeType: 'audio/wav',
          durationSeconds: meta.durationSeconds,
          sampleRate: meta.sampleRate,
          model: 'gemini-3.8-live',
        });
      }
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Script Naturalizer & Dialogue Writer (gemini-4-hydrogen)
  app.post('/api/script/naturalize', async (req: Request, res: Response) => {
    try {
      const { mode = 'single', text = '', topic = '', speakerAName = 'Julian', speakerBName = 'Maya' } =
        req.body ?? {};
      const ai = getAiClient();

      if (mode === 'dialogue') {
        const cleanTopic = String(topic || text).trim();
        if (!cleanTopic) {
          res.status(400).json({ error: 'Provide a topic or brief to write a dialogue script.' });
          return;
        }

        const response = await withRetry(() =>
          ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: `Write a natural, lively 4 to 6 turn spoken podcast dialogue between ${speakerAName} and ${speakerBName} about: "${cleanTopic}".`,
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              systemInstruction:
                'You write ultra-natural spoken podcast scripts. Use contractions, varied sentence rhythm, and sprinkle sparing expressive cues like <breath>, <laugh>, |yeah|, or |mhm| where a real human would react. Keep each turn concise (1-3 sentences).',
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    speakerSlot: {
                      type: Type.STRING,
                      description: 'Either "A" for first speaker or "B" for second speaker.',
                    },
                    text: {
                      type: Type.STRING,
                      description: 'Spoken dialogue line without speaker name prefix.',
                    },
                  },
                  required: ['speakerSlot', 'text'],
                },
              },
            },
          }),
        );

        const raw = (response.text ?? '[]').trim();
        const turns = JSON.parse(raw);
        res.json({ turns });
        return;
      }

      const cleanText = String(text).trim();
      if (!cleanText) {
        res.status(400).json({ error: 'Enter text to naturalize first.' });
        return;
      }

      const response = await withRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `Rewrite the following text so it sounds completely natural when spoken aloud by a human narrator. Preserve the exact meaning and facts, improve cadence and contractions, and add 1 to 3 subtle vocal cues (<breath> or <laugh> only where appropriate). Return ONLY the rewritten spoken script text with no quotes or commentary.\n\nText:\n${cleanText}`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        }),
      );

      res.json({ text: (response.text ?? cleanText).trim() });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Audio Sample Transcription & Voice Style Capture (gemini-3.5-transcribe + gemini-4-hydrogen)
  app.post('/api/voice/analyze-sample', async (req: Request, res: Response) => {
    try {
      const { audioBase64, mimeType = 'audio/webm', notes = '' } = req.body ?? {};
      if (!audioBase64 || typeof audioBase64 !== 'string') {
        res.status(400).json({ error: 'Upload or record an audio sample first.' });
        return;
      }

      const ai = getAiClient();
      const audioPart = {
        inlineData: {
          mimeType,
          data: audioBase64,
        },
      };

      const transcribeRes = await withRetry(() =>
        ai.models.generateContent({
          model: 'gemini-3.5-transcribe',
          contents: {
            parts: [
              audioPart,
              {
                text: 'Transcribe this audio accurately word-for-word.',
              },
            ],
          },
        }),
      );

      const transcript = (transcribeRes.text ?? '').trim();

      const profileRes = await withRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `Based on this transcribed voice sample and optional speaker notes, craft a rich reusable Voice Design persona profile.\n\nTranscript: "${transcript || '(no speech detected)'}"\nUser notes about speaker voice: "${String(notes).trim() || 'Natural conversational speaker'}"`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                suggestedName: {
                  type: Type.STRING,
                  description: 'A realistic 1-word or 2-word persona name.',
                },
                tagline: {
                  type: Type.STRING,
                  description: 'Short 6-10 word description of the voice character.',
                },
                baseVoice: {
                  type: Type.STRING,
                  description: 'Best matching base timbre from: Puck, Charon, Kore, Fenrir, Zephyr.',
                },
                timbreLabel: {
                  type: Type.STRING,
                  description: 'Short label like "Alto · Warm & Conversational".',
                },
                stylePrompt: {
                  type: Type.STRING,
                  description:
                    'Detailed 1-2 sentence vocal delivery instruction describing pace, warmth, breath, and inflection.',
                },
              },
              required: ['suggestedName', 'tagline', 'baseVoice', 'timbreLabel', 'stylePrompt'],
            },
          },
        }),
      );

      const parsed = JSON.parse((profileRes.text ?? '{}').trim());
      const baseVoice = ALLOWED_BASE_VOICES.has(parsed.baseVoice) ? parsed.baseVoice : 'Kore';

      res.json({
        transcript,
        profile: {
          suggestedName: parsed.suggestedName || 'Studio Voice',
          tagline: parsed.tagline || 'Custom captured natural speaking style',
          baseVoice,
          timbreLabel: parsed.timbreLabel || 'Custom · Natural Cadence',
          stylePrompt:
            parsed.stylePrompt || 'Warm, grounded conversational cadence with organic pauses.',
        },
      });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Cadence Studio server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Cadence Studio server:', err);
  process.exit(1);
});
