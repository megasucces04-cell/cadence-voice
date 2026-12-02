import React, { useMemo, useState } from 'react';
import {
  Play,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Sparkles,
  Loader2,
  AlertCircle,
  RotateCcw,
} from 'lucide-react';
import {
  AudioGenerationRecord,
  DialogueTurn,
  SpeakerSetup,
  VoicePersona,
} from '../types/voice';
import { DIALOGUE_PRESET, EXPRESSIVE_CUES } from '../data/voices';
import { formatDuration } from '../utils/audioUtils';
import { estimateSpokenSeconds, validateDialogueTurns } from '../utils/scriptUtils';

interface DialogueStudioProps {
  voices: VoicePersona[];
  speakerA: SpeakerSetup;
  speakerB: SpeakerSetup;
  turns: DialogueTurn[];
  onChangeSpeakerA: (s: SpeakerSetup) => void;
  onChangeSpeakerB: (s: SpeakerSetup) => void;
  onChangeTurns: (turns: DialogueTurn[]) => void;
  onAudioGenerated: (record: AudioGenerationRecord, autoPlay?: boolean) => void;
}

export const DialogueStudio: React.FC<DialogueStudioProps> = ({
  voices,
  speakerA,
  speakerB,
  turns,
  onChangeSpeakerA,
  onChangeSpeakerB,
  onChangeTurns,
  onAudioGenerated,
}) => {
  const [topicPrompt, setTopicPrompt] = useState('');
  const [isDrafting, setIsDrafting] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const totalChars = useMemo(
    () => turns.reduce((acc, t) => acc + t.text.trim().length, 0),
    [turns],
  );
  const estSeconds = useMemo(
    () => estimateSpokenSeconds(turns.map((t) => t.text).join(' '), 'natural'),
    [turns],
  );

  const handleVoicePick = (slot: 'A' | 'B', voiceId: string) => {
    const picked = voices.find((v) => v.id === voiceId);
    if (!picked) return;
    if (slot === 'A') {
      onChangeSpeakerA({
        ...speakerA,
        voiceId: picked.id,
        baseVoice: picked.baseVoice,
        stylePrompt: picked.stylePrompt,
      });
    } else {
      onChangeSpeakerB({
        ...speakerB,
        voiceId: picked.id,
        baseVoice: picked.baseVoice,
        stylePrompt: picked.stylePrompt,
      });
    }
  };

  const handleAddTurn = () => {
    const lastSlot = turns.length > 0 ? turns[turns.length - 1].speakerSlot : 'B';
    const nextSlot = lastSlot === 'A' ? 'B' : 'A';
    onChangeTurns([
      ...turns,
      {
        id: `turn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        speakerSlot: nextSlot,
        text: '',
      },
    ]);
  };

  const handleUpdateTurn = (id: string, patch: Partial<DialogueTurn>) => {
    if (errorMessage) setErrorMessage(null);
    onChangeTurns(turns.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  };

  const handleDeleteTurn = (id: string) => {
    if (turns.length <= 2) return;
    onChangeTurns(turns.filter((t) => t.id !== id));
  };

  const handleMoveTurn = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= turns.length) return;
    const copy = [...turns];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    onChangeTurns(copy);
  };

  const handleAppendCue = (id: string, cue: string) => {
    const target = turns.find((t) => t.id === id);
    if (!target) return;
    const sep = target.text.trim().length > 0 && !/\s$/.test(target.text) ? ' ' : '';
    handleUpdateTurn(id, { text: `${target.text}${sep}${cue} ` });
  };

  const handleGenerateScript = async () => {
    if (!topicPrompt.trim()) {
      setErrorMessage('Enter a conversation topic to draft a two-speaker script.');
      return;
    }
    setErrorMessage(null);
    setIsDrafting(true);
    try {
      const res = await fetch('/api/script/naturalize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'dialogue',
          topic: topicPrompt,
          speakerAName: speakerA.name,
          speakerBName: speakerB.name,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to draft dialogue script.');
      }
      if (Array.isArray(data.turns) && data.turns.length >= 2) {
        onChangeTurns(
          data.turns.map((t: { speakerSlot?: string; text?: string }, i: number) => ({
            id: `turn-${Date.now()}-${i}`,
            speakerSlot: t.speakerSlot === 'B' ? 'B' : 'A',
            text: String(t.text || ''),
          })),
        );
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to write dialogue script.');
    } finally {
      setIsDrafting(false);
    }
  };

  const handleLoadSample = () => {
    setErrorMessage(null);
    onChangeSpeakerA(DIALOGUE_PRESET.speakerA);
    onChangeSpeakerB(DIALOGUE_PRESET.speakerB);
    onChangeTurns(DIALOGUE_PRESET.turns.map((t) => ({ ...t })));
  };

  const handleSynthesize = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateDialogueTurns(turns, speakerA.name, speakerB.name);
    if (!validation.valid) {
      setErrorMessage(validation.error || 'Please check your dialogue turns.');
      return;
    }

    setErrorMessage(null);
    setIsGenerating(true);

    try {
      const res = await fetch('/api/tts/dialogue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ turns, speakerA, speakerB }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Dialogue synthesis failed.');
      }

      const fullScript = turns
        .filter((t) => t.text.trim())
        .map((t) => `${t.speakerSlot === 'A' ? speakerA.name : speakerB.name}: ${t.text.trim()}`)
        .join('\n');

      onAudioGenerated(
        {
          id: `dialogue-${Date.now()}`,
          mode: 'dialogue',
          title: `${speakerA.name} & ${speakerB.name} · Dialogue`,
          scriptPreview: fullScript.slice(0, 120),
          fullText: fullScript,
          voiceLabel: `${speakerA.name} & ${speakerB.name}`,
          model: 'gemini-3.8-flash-tts',
          durationSeconds: data.durationSeconds || estSeconds,
          sampleRate: data.sampleRate || 24000,
          createdAt: Date.now(),
          mimeType: data.mimeType || 'audio/wav',
          audioBase64: data.audioBase64,
          turns,
          speakerA,
          speakerB,
        },
        true,
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to generate dialogue.');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 dark:border-slate-800 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Two-Speaker Dialogue Studio
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Direct realistic podcasts and scenes with overlapping conversational timing, backchanneling, and vocal bursts.
          </p>
        </div>

        <button
          type="button"
          onClick={handleLoadSample}
          className="flex items-center gap-1.5 self-start rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Load Podcast Sample</span>
        </button>
      </div>

      {/* Topic-to-Dialogue Script Assistant */}
      <div className="flex flex-col gap-2.5 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center">
        <label htmlFor="dialogue-topic-input" className="sr-only">
          Dialogue topic
        </label>
        <input
          id="dialogue-topic-input"
          type="text"
          value={topicPrompt}
          onChange={(e) => setTopicPrompt(e.target.value)}
          placeholder="Describe a podcast topic or scene (e.g. Two sound designers debating analog tape vs neural audio)..."
          className="h-9 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
        />
        <button
          type="button"
          onClick={handleGenerateScript}
          disabled={isDrafting || isGenerating}
          className="flex h-9 items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white whitespace-nowrap shrink-0"
        >
          {isDrafting ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Sparkles className="h-3.5 w-3.5" />
          )}
          <span>{isDrafting ? 'Writing Script...' : 'Draft Script'}</span>
        </button>
      </div>

      {/* Speakers Configuration */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {[
          { slot: 'A' as const, data: speakerA, update: onChangeSpeakerA, label: 'Speaker A' },
          { slot: 'B' as const, data: speakerB, update: onChangeSpeakerB, label: 'Speaker B' },
        ].map(({ slot, data, update, label }) => (
          <div
            key={slot}
            className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {label}
              </span>
              <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                Timbre: {data.baseVoice}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor={`speaker-${slot}-name`}
                  className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Character Name
                </label>
                <input
                  id={`speaker-${slot}-name`}
                  type="text"
                  value={data.name}
                  onChange={(e) => update({ ...data, name: e.target.value })}
                  className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor={`speaker-${slot}-voice`}
                  className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Voice Persona
                </label>
                <select
                  id={`speaker-${slot}-voice`}
                  value={data.voiceId}
                  onChange={(e) => handleVoicePick(slot, e.target.value)}
                  className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  {voices.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} ({v.timbreLabel})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor={`speaker-${slot}-style`}
                className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Delivery Style
              </label>
              <input
                id={`speaker-${slot}-style`}
                type="text"
                value={data.stylePrompt}
                onChange={(e) => update({ ...data, stylePrompt: e.target.value })}
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              />
            </div>
          </div>
        ))}
      </div>

      {/* Turn-by-Turn Screenplay Editor */}
      <form onSubmit={handleSynthesize} className="space-y-4">
        <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {turns.map((turn, idx) => {
              const isA = turn.speakerSlot === 'A';
              return (
                <div key={turn.id} className="p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-slate-400 tabular-nums">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <div className="flex items-center rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
                        <button
                          type="button"
                          onClick={() => handleUpdateTurn(turn.id, { speakerSlot: 'A' })}
                          className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                            isA
                              ? 'bg-blue-600 text-white'
                              : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                          }`}
                        >
                          {speakerA.name || 'Speaker A'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUpdateTurn(turn.id, { speakerSlot: 'B' })}
                          className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                            !isA
                              ? 'bg-teal-600 text-white'
                              : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                          }`}
                        >
                          {speakerB.name || 'Speaker B'}
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      {EXPRESSIVE_CUES.slice(0, 4).map((c) => (
                        <button
                          key={c.cue}
                          type="button"
                          onClick={() => handleAppendCue(turn.id, c.cue)}
                          className="rounded px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 whitespace-nowrap"
                        >
                          {c.label}
                        </button>
                      ))}

                      <button
                        type="button"
                        onClick={() => handleMoveTurn(idx, -1)}
                        disabled={idx === 0}
                        aria-label={`Move turn ${idx + 1} up`}
                        className="rounded p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-30 dark:text-slate-400 dark:hover:bg-slate-800"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveTurn(idx, 1)}
                        disabled={idx === turns.length - 1}
                        aria-label={`Move turn ${idx + 1} down`}
                        className="rounded p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-30 dark:text-slate-400 dark:hover:bg-slate-800"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteTurn(turn.id)}
                        disabled={turns.length <= 2}
                        aria-label={`Remove turn ${idx + 1}`}
                        className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 disabled:opacity-30 dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <textarea
                    rows={2}
                    value={turn.text}
                    onChange={(e) => handleUpdateTurn(turn.id, { text: e.target.value })}
                    aria-label={`Dialogue turn ${idx + 1} line`}
                    placeholder={`What does ${isA ? speakerA.name : speakerB.name} say?`}
                    className="w-full resize-none rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100 dark:focus:bg-slate-800"
                  />
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 dark:border-slate-800">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleAddTurn}
                className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Turn</span>
              </button>

              <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                {turns.length} turns · {totalChars.toLocaleString()} chars · Est.{' '}
                {formatDuration(estSeconds)}
              </span>
            </div>

            <button
              type="submit"
              disabled={isGenerating}
              className="flex h-9 items-center gap-2 rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Synthesizing Dialogue...</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>Generate Dialogue</span>
                </>
              )}
            </button>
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
      </form>
    </div>
  );
};
