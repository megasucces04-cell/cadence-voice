import React, { useRef, useState } from 'react';
import {
  Mic,
  Square,
  Upload,
  Sparkles,
  Play,
  Plus,
  Trash2,
  Loader2,
  AlertCircle,
  Check,
} from 'lucide-react';
import {
  AudioGenerationRecord,
  BaseVoiceName,
  VoicePersona,
} from '../types/voice';

interface VoiceDesignStudioProps {
  customVoices: VoicePersona[];
  onSaveVoice: (voice: VoicePersona) => void;
  onDeleteVoice: (voiceId: string) => void;
  onUseInStudio: (voiceId: string) => void;
  onAudioGenerated: (record: AudioGenerationRecord, autoPlay?: boolean) => void;
}

const BASE_TIMBRES: Array<{ value: BaseVoiceName; label: string; note: string }> = [
  { value: 'Kore', label: 'Kore', note: 'Warm alto, intimate & balanced' },
  { value: 'Zephyr', label: 'Zephyr', note: 'Clear soprano, crisp & friendly' },
  { value: 'Puck', label: 'Puck', note: 'Bright tenor, lively & conversational' },
  { value: 'Charon', label: 'Charon', note: 'Deep baritone, authoritative & calm' },
  { value: 'Fenrir', label: 'Fenrir', note: 'Textured bass-baritone, dramatic' },
];

const TRAIT_PRESETS = [
  'Unhurried documentary pacing with natural breath pauses',
  'Close-mic intimacy, soft and conversational',
  'Crisp broadcast articulation with warm authority',
  'Playful energy with subtle micro-smiles and quick cadence',
];

export const VoiceDesignStudio: React.FC<VoiceDesignStudioProps> = ({
  customVoices,
  onSaveVoice,
  onDeleteVoice,
  onUseInStudio,
  onAudioGenerated,
}) => {
  const [name, setName] = useState('');
  const [tagline, setTagline] = useState('');
  const [baseVoice, setBaseVoice] = useState<BaseVoiceName>('Kore');
  const [timbreLabel, setTimbreLabel] = useState('Custom · Warm & Natural');
  const [stylePrompt, setStylePrompt] = useState(
    'Natural conversational warmth with subtle breath pauses, unhurried rhythm, and grounded human inflection.',
  );
  const [testLine, setTestLine] = useState(
    'Testing my new custom voice in Cadence. <breath> Notice how clean and natural the phrasing feels.',
  );

  // Audio reference capture states
  const [isRecording, setIsRecording] = useState(false);
  const [sampleNotes, setSampleNotes] = useState('');
  const [transcript, setTranscript] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const analyzeAudioBlob = async (blob: Blob) => {
    setErrorMessage(null);
    setIsAnalyzing(true);
    try {
      const arrayBuf = await blob.arrayBuffer();
      const bytes = new Uint8Array(arrayBuf);
      let binary = '';
      const step = 0x8000;
      for (let i = 0; i < bytes.length; i += step) {
        binary += String.fromCharCode(...bytes.subarray(i, i + step));
      }
      const audioBase64 = btoa(binary);

      const res = await fetch('/api/voice/analyze-sample', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64,
          mimeType: blob.type || 'audio/webm',
          notes: sampleNotes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to analyze audio sample.');
      }

      if (data.transcript) {
        setTranscript(data.transcript);
      }
      if (data.profile) {
        setName(data.profile.suggestedName || 'Custom Voice');
        setTagline(data.profile.tagline || '');
        setBaseVoice(data.profile.baseVoice || 'Kore');
        setTimbreLabel(data.profile.timbreLabel || 'Custom · Natural');
        setStylePrompt(data.profile.stylePrompt || '');
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Audio analysis failed.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleToggleRecording = async () => {
    if (isRecording) {
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
      return;
    }
    setErrorMessage(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (evt) => {
        if (evt.data.size > 0) chunksRef.current.push(evt.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size > 0) {
          analyzeAudioBlob(blob);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      setErrorMessage('Microphone access is blocked or unavailable. You can upload an audio file instead.');
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    analyzeAudioBlob(file);
    e.target.value = '';
  };

  const handleTestVoice = async () => {
    if (!testLine.trim()) {
      setErrorMessage('Enter a sample test line to audition this voice.');
      return;
    }
    setErrorMessage(null);
    setIsTesting(true);
    try {
      const res = await fetch('/api/tts/single', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: testLine,
          baseVoice,
          stylePrompt,
          model: 'gemini-3.8-live',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Voice audition failed.');
      }
      onAudioGenerated(
        {
          id: `audition-${Date.now()}`,
          mode: 'single',
          title: `${name.trim() || 'Draft Voice'} · Audition`,
          scriptPreview: testLine.slice(0, 100),
          fullText: testLine,
          voiceLabel: name.trim() || 'Draft Voice',
          model: 'gemini-3.8-flash-tts',
          durationSeconds: data.durationSeconds || 4,
          sampleRate: data.sampleRate || 24000,
          createdAt: Date.now(),
          mimeType: 'audio/wav',
          audioBase64: data.audioBase64,
        },
        true,
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to audition voice.');
    } finally {
      setIsTesting(false);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErrorMessage('Give your custom voice persona a name before saving.');
      return;
    }
    if (!stylePrompt.trim()) {
      setErrorMessage('Describe the vocal delivery style before saving.');
      return;
    }

    setErrorMessage(null);
    const created: VoicePersona = {
      id: `custom-${Date.now()}`,
      name: name.trim(),
      tagline: tagline.trim() || 'Custom designed studio voice persona',
      category: 'Custom',
      baseVoice,
      stylePrompt: stylePrompt.trim(),
      sampleLine: testLine.trim() || 'Hello! Ready to record in Cadence Studio.',
      accentHex: '#2563EB',
      timbreLabel: timbreLabel.trim() || 'Custom · Natural',
      isCustom: true,
      createdAt: Date.now(),
    };
    onSaveVoice(created);
    setSavedNotice(`Saved "${created.name}" to your studio voice library.`);
    setTimeout(() => setSavedNotice(null), 4000);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="border-b border-slate-200 pb-5 dark:border-slate-800">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
          Voice Design & Style Capture
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Craft reusable voice personas from natural-language prompts or transcribe a reference recording to capture its cadence.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Audio Reference Capture + Persona Form */}
        <div className="space-y-5 lg:col-span-7">
          {/* Optional Reference Audio Capture */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  Capture Style from Audio Reference
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Record or upload a clip to transcribe speech and extract a matching vocal style prompt.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleToggleRecording}
                  disabled={isAnalyzing}
                  className={`flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                    isRecording
                      ? 'bg-red-600 text-white hover:bg-red-700'
                      : 'border border-slate-200 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  {isRecording ? <Square className="h-3 w-3 fill-current" /> : <Mic className="h-3.5 w-3.5" />}
                  <span>{isRecording ? 'Stop Recording' : 'Record Mic'}</span>
                </button>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="audio/*"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isAnalyzing || isRecording}
                  className="flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  {isAnalyzing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                  <span>{isAnalyzing ? 'Analyzing...' : 'Upload Audio'}</span>
                </button>
              </div>
            </div>

            <input
              type="text"
              value={sampleNotes}
              onChange={(e) => setSampleNotes(e.target.value)}
              placeholder="Optional voice notes (e.g. calm male storyteller, warm British accent)..."
              aria-label="Optional reference speaker notes"
              className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />

            {transcript && (
              <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                <span className="font-medium text-slate-900 dark:text-white">Transcript: </span>
                {transcript}
              </div>
            )}
          </div>

          {/* Persona Builder Form */}
          <form
            onSubmit={handleSave}
            className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Persona Blueprint
            </h2>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="custom-voice-name"
                  className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Voice Name
                </label>
                <input
                  id="custom-voice-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Noir Detective"
                  className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="custom-base-timbre"
                  className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Base Acoustic Timbre
                </label>
                <select
                  id="custom-base-timbre"
                  value={baseVoice}
                  onChange={(e) => setBaseVoice(e.target.value as BaseVoiceName)}
                  className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  {BASE_TIMBRES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label} — {t.note}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="custom-voice-tagline"
                className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Short Tagline
              </label>
              <input
                id="custom-voice-tagline"
                type="text"
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                placeholder="e.g. Gritty midnight radio narrator with dry wit"
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label
                  htmlFor="custom-style-prompt"
                  className="text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Vocal Direction & Cadence Prompt
                </label>
              </div>
              <textarea
                id="custom-style-prompt"
                rows={3}
                value={stylePrompt}
                onChange={(e) => setStylePrompt(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {TRAIT_PRESETS.map((trait) => (
                  <button
                    key={trait}
                    type="button"
                    onClick={() => setStylePrompt((prev) => (prev ? `${prev} ${trait}.` : trait))}
                    className="rounded-md border border-slate-200 px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800"
                  >
                    + {trait}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="custom-test-line"
                className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Audition Line
              </label>
              <textarea
                id="custom-test-line"
                rows={2}
                value={testLine}
                onChange={(e) => setTestLine(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            {errorMessage && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            {savedNotice && (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
                <Check className="h-3.5 w-3.5 shrink-0" />
                <span>{savedNotice}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={handleTestVoice}
                disabled={isTesting}
                className="flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                {isTesting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                <span>Audition Voice</span>
              </button>

              <button
                type="submit"
                className="flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Save Persona</span>
              </button>
            </div>
          </form>
        </div>

        {/* Right: Saved Custom Voices */}
        <div className="lg:col-span-5">
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Saved Custom Voices
              </h2>
              <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                {customVoices.length} saved
              </span>
            </div>

            {customVoices.length === 0 ? (
              <div className="py-10 text-center">
                <Sparkles className="mx-auto h-6 w-6 text-slate-300 dark:text-slate-600" />
                <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-300">
                  No custom voices yet
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Design a persona on the left or capture a reference clip to save it here.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {customVoices.map((voice) => (
                  <div key={voice.id} className="py-3 first:pt-1 last:pb-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                          {voice.name}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {voice.baseVoice} · {voice.tagline}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteVoice(voice.id)}
                        aria-label={`Delete custom voice ${voice.name}`}
                        className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <p className="mt-1.5 line-clamp-2 text-xs text-slate-600 dark:text-slate-400">
                      {voice.stylePrompt}
                    </p>
                    <button
                      type="button"
                      onClick={() => onUseInStudio(voice.id)}
                      className="mt-2.5 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                    >
                      Open in Speech Studio →
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
