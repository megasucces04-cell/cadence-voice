import React, { useMemo, useRef, useState } from 'react';
import { Play, Sparkles, Loader2, AlertCircle, Radio, Volume2 } from 'lucide-react';
import {
  PaceOption,
  TtsModelId,
  VoiceCategory,
  VoicePersona,
  AudioGenerationRecord,
} from '../types/voice';
import { EXPRESSIVE_CUES, SINGLE_SCRIPT_PRESETS } from '../data/voices';
import { buildStyleInstruction, formatDuration, wrapPcmAsWav } from '../utils/audioUtils';
import {
  estimateSpokenSeconds,
  insertCueAtCursor,
  validateSingleSpeechInput,
} from '../utils/scriptUtils';

interface SpeechStudioProps {
  voices: VoicePersona[];
  selectedVoiceId: string;
  onSelectVoice: (voiceId: string) => void;
  scriptText: string;
  onChangeScriptText: (text: string) => void;
  onAudioGenerated: (record: AudioGenerationRecord, autoPlay?: boolean) => void;
  onStreamStateChange: (status: {
    active: boolean;
    label: string | null;
    title?: string;
    voiceLabel?: string;
  }) => void;
  onNavigateVoiceDesign: () => void;
}

const EMOTION_OPTIONS = [
  'Auto',
  'Warm & Intimate',
  'Curious & Bright',
  'Calm & Grounded',
  'Dramatic & Tense',
  'Authoritative',
];

const CATEGORY_TABS: Array<'All' | VoiceCategory> = [
  'All',
  'Narration',
  'Conversational',
  'Podcast',
  'Character',
  'Custom',
];

export const SpeechStudio: React.FC<SpeechStudioProps> = ({
  voices,
  selectedVoiceId,
  onSelectVoice,
  scriptText,
  onChangeScriptText,
  onAudioGenerated,
  onStreamStateChange,
  onNavigateVoiceDesign,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<'All' | VoiceCategory>('All');
  const [model, setModel] = useState<TtsModelId>('gemini-3.8-live');
  const [pace, setPace] = useState<PaceOption>('natural');
  const [emotion, setEmotion] = useState<string>('Auto');
  const [styleDirection, setStyleDirection] = useState<string>('');
  const [deliveryMode, setDeliveryMode] = useState<'studio' | 'stream'>('studio');

  const [isGenerating, setIsGenerating] = useState(false);
  const [isNaturalizing, setIsNaturalizing] = useState(false);
  const [isPreviewingVoice, setIsPreviewingVoice] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const selectedVoice = useMemo(
    () => voices.find((v) => v.id === selectedVoiceId) || voices[0],
    [voices, selectedVoiceId],
  );

  const filteredVoices = useMemo(() => {
    if (categoryFilter === 'All') return voices;
    return voices.filter((v) => v.category === categoryFilter);
  }, [voices, categoryFilter]);

  const estimatedSeconds = useMemo(
    () => estimateSpokenSeconds(scriptText, pace),
    [scriptText, pace],
  );

  const effectiveStyle = useMemo(
    () =>
      buildStyleInstruction(selectedVoice?.stylePrompt || '', {
        pace,
        emotion,
        customDirection: styleDirection,
      }),
    [selectedVoice?.stylePrompt, pace, emotion, styleDirection],
  );

  const handleInsertCue = (cue: string) => {
    const el = textareaRef.current;
    const start = el ? el.selectionStart : scriptText.length;
    const end = el ? el.selectionEnd : scriptText.length;
    const { text, nextCursor } = insertCueAtCursor(scriptText, start, end, cue);
    onChangeScriptText(text);
    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(nextCursor, nextCursor);
      }
    });
  };

  const handleNaturalize = async () => {
    const check = validateSingleSpeechInput(scriptText);
    if (!check.valid) {
      setErrorMessage(check.error || 'Enter a script first.');
      return;
    }

    setErrorMessage(null);
    setIsNaturalizing(true);
    try {
      const res = await fetch('/api/script/naturalize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'single', text: scriptText }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to naturalize script.');
      }
      if (data.text) {
        onChangeScriptText(data.text);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to naturalize script.');
    } finally {
      setIsNaturalizing(false);
    }
  };

  const handlePreviewVoice = async (voice: VoicePersona, e: React.MouseEvent) => {
    e.stopPropagation();
    if (isPreviewingVoice || isGenerating) return;
    setErrorMessage(null);
    setIsPreviewingVoice(voice.id);
    try {
      const res = await fetch('/api/tts/single', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: voice.sampleLine,
          baseVoice: voice.baseVoice,
          stylePrompt: voice.stylePrompt,
          model: 'gemini-3.8-live',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Voice preview failed.');
      }
      onAudioGenerated(
        {
          id: `preview-${Date.now()}`,
          mode: 'single',
          title: `${voice.name} · Voice Sample`,
          scriptPreview: voice.sampleLine.slice(0, 90),
          fullText: voice.sampleLine,
          voiceLabel: voice.name,
          model: data.model || 'gemini-3.8-live',
          durationSeconds: data.durationSeconds || 4,
          sampleRate: data.sampleRate || 24000,
          createdAt: Date.now(),
          mimeType: 'audio/wav',
          audioBase64: data.audioBase64,
        },
        true,
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to preview voice.');
    } finally {
      setIsPreviewingVoice(null);
    }
  };

  const playStreamingSynthesis = async () => {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const audioCtx = new AudioCtx({ sampleRate: 24000 });
    let nextStartTime = audioCtx.currentTime + 0.04;
    const rawPcmParts: Uint8Array[] = [];
    let totalBytes = 0;

    onStreamStateChange({
      active: true,
      label: 'Connecting live stream...',
      title: scriptText.trim().slice(0, 44) || 'Live Stream Take',
      voiceLabel: selectedVoice.name,
    });

    const response = await fetch('/api/tts/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: scriptText,
        baseVoice: selectedVoice.baseVoice,
        stylePrompt: effectiveStyle,
        model,
      }),
    });

    if (!response.ok || !response.body) {
      await audioCtx.close();
      throw new Error('Failed to open live audio stream.');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let chunkCount = 0;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const events = buffer.split('\n\n');
      buffer = events.pop() || '';

      for (const evt of events) {
        const line = evt.split('\n').find((l) => l.startsWith('data: '));
        if (!line) continue;
        const payload = JSON.parse(line.slice(6));

        if (payload.type === 'error') {
          await audioCtx.close();
          throw new Error(payload.error || 'Streaming synthesis error.');
        }

        if (payload.type === 'chunk' && payload.pcmBase64) {
          chunkCount += 1;
          const binary = atob(payload.pcmBase64);
          const bytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i++) {
            bytes[i] = binary.charCodeAt(i);
          }
          rawPcmParts.push(bytes);
          totalBytes += bytes.length;

          // Convert Int16 little-endian PCM to Float32 for Web Audio scheduling
          const int16 = new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2));
          if (int16.length > 0) {
            const float32 = new Float32Array(int16.length);
            for (let i = 0; i < int16.length; i++) {
              float32[i] = int16[i] / 32768;
            }
            const audioBuffer = audioCtx.createBuffer(1, float32.length, 24000);
            audioBuffer.copyToChannel(float32, 0);
            const src = audioCtx.createBufferSource();
            src.buffer = audioBuffer;
            src.connect(audioCtx.destination);

            const startAt = Math.max(audioCtx.currentTime, nextStartTime);
            src.start(startAt);
            nextStartTime = startAt + audioBuffer.duration;
          }

          onStreamStateChange({
            active: true,
            label: `Streaming chunk ${chunkCount}...`,
            title: scriptText.trim().slice(0, 44) || 'Live Stream Take',
            voiceLabel: selectedVoice.name,
          });
        }
      }
    }

    // Wait briefly for buffered tail playback, then assemble WAV so user can replay/download
    const combinedPcm = new Uint8Array(totalBytes);
    let offset = 0;
    for (const part of rawPcmParts) {
      combinedPcm.set(part, offset);
      offset += part.length;
    }
    const wavBytes = wrapPcmAsWav(combinedPcm, 24000, 1, 16);
    let wavBinary = '';
    const step = 0x8000;
    for (let i = 0; i < wavBytes.length; i += step) {
      wavBinary += String.fromCharCode(...wavBytes.subarray(i, i + step));
    }
    const wavBase64 = btoa(wavBinary);
    const durationSeconds = totalBytes / (24000 * 2);

    onStreamStateChange({ active: false, label: null });
    setTimeout(() => {
      audioCtx.close().catch(() => {});
    }, 1500);

    onAudioGenerated(
      {
        id: `take-${Date.now()}`,
        mode: 'single',
        title: scriptText.trim().slice(0, 48) + (scriptText.trim().length > 48 ? '...' : ''),
        scriptPreview: scriptText.trim().slice(0, 120),
        fullText: scriptText,
        voiceLabel: selectedVoice.name,
        model,
        durationSeconds,
        sampleRate: 24000,
        createdAt: Date.now(),
        mimeType: 'audio/wav',
        audioBase64: wavBase64,
      },
      false, // Already played live via AudioContext
    );
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateSingleSpeechInput(scriptText);
    if (!check.valid) {
      setErrorMessage(check.error || 'Enter a script before generating.');
      return;
    }

    setErrorMessage(null);
    setIsGenerating(true);

    try {
      if (deliveryMode === 'stream') {
        await playStreamingSynthesis();
      } else {
        const res = await fetch('/api/tts/single', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: scriptText,
            baseVoice: selectedVoice.baseVoice,
            stylePrompt: effectiveStyle,
            model,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Speech generation failed.');
        }

        onAudioGenerated(
          {
            id: `take-${Date.now()}`,
            mode: 'single',
            title: scriptText.trim().slice(0, 48) + (scriptText.trim().length > 48 ? '...' : ''),
            scriptPreview: scriptText.trim().slice(0, 120),
            fullText: scriptText,
            voiceLabel: selectedVoice.name,
            model: data.model || model,
            durationSeconds: data.durationSeconds || estimatedSeconds,
            sampleRate: data.sampleRate || 24000,
            createdAt: Date.now(),
            mimeType: data.mimeType || 'audio/wav',
            audioBase64: data.audioBase64,
          },
          true,
        );
      }
    } catch (err) {
      onStreamStateChange({ active: false, label: null });
      setErrorMessage(err instanceof Error ? err.message : 'Unable to generate speech.');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Section Header */}
      <div className="space-y-3 border-b border-slate-200 pb-5 dark:border-slate-800">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Natural Speech Studio
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Write or paste your script, insert human breath and reaction cues, and synthesize 24 kHz studio audio.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400 mr-1">
            Presets:
          </span>
          {SINGLE_SCRIPT_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                setErrorMessage(null);
                onChangeScriptText(preset.text);
              }}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main 2-column Studio Workbench */}
      <form onSubmit={handleGenerate} className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Script Editor & Expressive Cue Toolbar */}
        <div className="space-y-4 lg:col-span-7">
          <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            {/* Editor Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-1.5">
                {EXPRESSIVE_CUES.map((item) => (
                  <button
                    key={item.cue}
                    type="button"
                    title={item.hint}
                    onClick={() => handleInsertCue(item.cue)}
                    className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-blue-500/40 dark:hover:bg-blue-950/50 dark:hover:text-blue-300 whitespace-nowrap"
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={handleNaturalize}
                disabled={isNaturalizing || isGenerating}
                className="flex items-center gap-1.5 rounded-md bg-slate-100 px-3 py-1 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-200 disabled:opacity-50 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
              >
                {isNaturalizing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                )}
                <span>{isNaturalizing ? 'Naturalizing...' : 'Naturalize Script'}</span>
              </button>
            </div>

            <div className="p-4">
              <label htmlFor="single-script-input" className="sr-only">
                Speech script
              </label>
              <textarea
                id="single-script-input"
                ref={textareaRef}
                value={scriptText}
                onChange={(e) => {
                  if (errorMessage) setErrorMessage(null);
                  onChangeScriptText(e.target.value);
                }}
                rows={10}
                placeholder="Type or paste what you want your voice to say. Use <breath>, <laugh>, or |mhm| for natural human timing..."
                className="w-full resize-y bg-transparent text-[15px] leading-relaxed text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              <div className="flex items-center gap-3 tabular-nums font-mono">
                <span>{scriptText.length.toLocaleString()} / 8,000 chars</span>
                <span aria-hidden="true">·</span>
                <span>Est. {formatDuration(estimatedSeconds)}</span>
              </div>

              <div className="flex w-full flex-wrap items-center justify-between gap-2.5 sm:w-auto sm:justify-end">
                <div
                  role="group"
                  aria-label="Synthesis mode"
                  className="flex items-center rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800"
                >
                  <button
                    type="button"
                    onClick={() => setDeliveryMode('studio')}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                      deliveryMode === 'studio'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    Studio WAV
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeliveryMode('stream')}
                    className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                      deliveryMode === 'stream'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    <Radio className="h-3 w-3" />
                    <span>Stream Live</span>
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={isGenerating}
                  className="flex h-9 items-center gap-2 rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap"
                >
                  {isGenerating ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>{deliveryMode === 'stream' ? 'Streaming...' : 'Synthesizing...'}</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5 fill-current" />
                      <span>Generate Speech</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
              <span>{errorMessage}</span>
            </div>
          )}
        </div>

        {/* Right: Voice Selection & Delivery Direction */}
        <div className="space-y-4 lg:col-span-5">
          {/* Voice Cast Picker */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Voice Persona
              </h2>
              <button
                type="button"
                onClick={onNavigateVoiceDesign}
                className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400 whitespace-nowrap"
              >
                + Design Custom Voice
              </button>
            </div>

            <div className="mb-3 flex flex-wrap items-center gap-1">
              {CATEGORY_TABS.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`rounded-md px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    categoryFilter === cat
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            {filteredVoices.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                No voices in {categoryFilter} yet.{' '}
                <button
                  type="button"
                  onClick={onNavigateVoiceDesign}
                  className="font-medium text-blue-600 hover:underline dark:text-blue-400"
                >
                  Create one in Voice Design
                </button>
                .
              </div>
            ) : (
              <div className="max-h-[268px] divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
                {filteredVoices.map((voice) => {
                  const isSelected = voice.id === selectedVoice?.id;
                  const isPreviewing = isPreviewingVoice === voice.id;
                  return (
                    <div
                      key={voice.id}
                      className={`flex items-center justify-between gap-3 rounded-lg px-2 py-2.5 transition-colors ${
                        isSelected
                          ? 'bg-blue-50/80 dark:bg-blue-950/30'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectVoice(voice.id)}
                        className="flex min-w-0 flex-1 items-start gap-3 text-left"
                      >
                        <span
                          aria-hidden="true"
                          style={{ backgroundColor: voice.accentHex }}
                          className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-semibold text-white"
                        >
                          {voice.name.slice(0, 2).toUpperCase()}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-2">
                            <span className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                              {voice.name}
                            </span>
                            <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                              {voice.timbreLabel}
                            </span>
                          </span>
                          <span className="mt-0.5 block truncate text-xs text-slate-500 dark:text-slate-400">
                            {voice.tagline}
                          </span>
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={(e) => handlePreviewVoice(voice, e)}
                        disabled={Boolean(isPreviewingVoice)}
                        aria-label={`Preview ${voice.name} voice`}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        {isPreviewing ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Volume2 className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Delivery Parameters */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-4 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Delivery & Pacing
            </h2>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="tts-model-select"
                  className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Synthesis Engine
                </label>
                <select
                  id="tts-model-select"
                  value={model}
                  onChange={(e) => setModel(e.target.value as TtsModelId)}
                  className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="gemini-3.8-live">3.8 Live (Native Audio)</option>
                  <option value="gemini-3.8-flash-tts">3.8 Flash (Expressive)</option>
                  <option value="gemini-3.8-flash-lite-tts">3.8 Lite (Fast)</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="emotion-select"
                  className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Emotional Tone
                </label>
                <select
                  id="emotion-select"
                  value={emotion}
                  onChange={(e) => setEmotion(e.target.value)}
                  className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  {EMOTION_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <span className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Speaking Pace
              </span>
              <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                {(['slow', 'natural', 'brisk'] as PaceOption[]).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setPace(opt)}
                    className={`rounded-md py-1.5 text-xs font-medium capitalize transition-colors ${
                      pace === opt
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="style-direction-input"
                className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Director Note (Optional)
              </label>
              <input
                id="style-direction-input"
                type="text"
                value={styleDirection}
                onChange={(e) => setStyleDirection(e.target.value)}
                placeholder="e.g. Speak softly like telling a secret after midnight"
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
            </div>
          </div>
        </div>
      </form>
    </div>
  );
};
