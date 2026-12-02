import { useEffect, useMemo, useRef, useState } from 'react';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { SpeechStudio } from './components/SpeechStudio';
import { DialogueStudio } from './components/DialogueStudio';
import { VoiceDesignStudio } from './components/VoiceDesignStudio';
import { HistoryLibrary } from './components/HistoryLibrary';
import { AudioPlayerDock } from './components/AudioPlayerDock';
import {
  ActiveAudioTrack,
  AudioGenerationRecord,
  DialogueTurn,
  SpeakerSetup,
  StudioMode,
  VoicePersona,
} from './types/voice';
import { BUILTIN_VOICES, DIALOGUE_PRESET, SINGLE_SCRIPT_PRESETS } from './data/voices';
import {
  base64ToBlobUrl,
  deleteAudioRecord,
  downloadAudioBase64,
  loadAllAudioRecords,
  loadCustomVoices,
  loadThemePreference,
  saveAudioRecord,
  saveCustomVoices,
  saveThemePreference,
} from './utils/storage';

export default function App() {
  const [activeMode, setActiveMode] = useState<StudioMode>('speech');
  const [theme, setTheme] = useState<'light' | 'dark'>(() => loadThemePreference());
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [customVoices, setCustomVoices] = useState<VoicePersona[]>(() => loadCustomVoices());
  const allVoices = useMemo(() => [...customVoices, ...BUILTIN_VOICES], [customVoices]);

  // Single Speech Studio state
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>(BUILTIN_VOICES[0].id);
  const [scriptText, setScriptText] = useState<string>(SINGLE_SCRIPT_PRESETS[0].text);

  // Dialogue Studio state
  const [speakerA, setSpeakerA] = useState<SpeakerSetup>(DIALOGUE_PRESET.speakerA);
  const [speakerB, setSpeakerB] = useState<SpeakerSetup>(DIALOGUE_PRESET.speakerB);
  const [dialogueTurns, setDialogueTurns] = useState<DialogueTurn[]>(
    DIALOGUE_PRESET.turns.map((t) => ({ ...t })),
  );

  // History & Active Audio Player state
  const [records, setRecords] = useState<AudioGenerationRecord[]>([]);
  const [activeTrack, setActiveTrack] = useState<ActiveAudioTrack | null>(null);
  const [activeAudioBase64, setActiveAudioBase64] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [streamStatusText, setStreamStatusText] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const activeUrlRef = useRef<string | null>(null);

  // Apply theme class to <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveThemePreference(theme);
  }, [theme]);

  // Hydrate persisted takes from IndexedDB
  useEffect(() => {
    loadAllAudioRecords().then((saved) => {
      if (saved.length > 0) {
        setRecords(saved);
      }
    });
  }, []);

  // Cleanup blob URLs on unmount
  useEffect(() => {
    return () => {
      if (activeUrlRef.current) {
        URL.revokeObjectURL(activeUrlRef.current);
      }
    };
  }, []);

  const activateTrack = (record: AudioGenerationRecord, autoPlay = true) => {
    if (!record.audioBase64) return;
    if (activeUrlRef.current) {
      URL.revokeObjectURL(activeUrlRef.current);
    }
    const url = base64ToBlobUrl(record.audioBase64, record.mimeType || 'audio/wav');
    activeUrlRef.current = url;

    setActiveAudioBase64(record.audioBase64);
    setActiveTrack({
      id: record.id,
      title: record.title,
      voiceLabel: record.voiceLabel,
      model: record.model,
      mimeType: record.mimeType,
      audioUrl: url,
      durationSeconds: record.durationSeconds,
      isStreaming: false,
    });

    const audio = audioRef.current;
    if (audio) {
      audio.src = url;
      if (autoPlay) {
        audio
          .play()
          .then(() => setIsPlaying(true))
          .catch(() => setIsPlaying(false));
      } else {
        setIsPlaying(false);
      }
    }
  };

  const handleAudioGenerated = async (record: AudioGenerationRecord, autoPlay = true) => {
    setRecords((prev) => [record, ...prev.filter((r) => r.id !== record.id)]);
    saveAudioRecord(record);
    activateTrack(record, autoPlay);
  };

  const handleStreamStateChange = (status: {
    active: boolean;
    label: string | null;
    title?: string;
    voiceLabel?: string;
  }) => {
    setStreamStatusText(status.label);
    if (status.active) {
      setIsPlaying(false);
      if (audioRef.current) {
        audioRef.current.pause();
      }
      setActiveTrack({
        id: `stream-${Date.now()}`,
        title: status.title || 'Live Audio Stream',
        voiceLabel: status.voiceLabel || 'Cadence Stream',
        model: 'gemini-3.8-flash-lite-tts',
        mimeType: 'audio/wav',
        audioUrl: '',
        durationSeconds: 0,
        isStreaming: true,
      });
    }
  };

  const handleTogglePlay = () => {
    const audio = audioRef.current;
    if (!audio || !activeTrack || activeTrack.isStreaming) return;
    if (audio.paused) {
      audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    } else {
      audio.pause();
      setIsPlaying(false);
    }
  };

  const handlePlayHistoryRecord = (rec: AudioGenerationRecord) => {
    if (activeTrack?.id === rec.id && audioRef.current) {
      handleTogglePlay();
      return;
    }
    activateTrack(rec, true);
  };

  const handleDownloadActive = () => {
    if (!activeTrack || !activeAudioBase64) return;
    const safeName = activeTrack.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40);
    downloadAudioBase64(activeAudioBase64, `${safeName || 'cadence-take'}.wav`, activeTrack.mimeType);
  };

  const handleDownloadRecord = (rec: AudioGenerationRecord) => {
    if (!rec.audioBase64) return;
    const safeName = rec.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40);
    downloadAudioBase64(rec.audioBase64, `${safeName || 'cadence-take'}.wav`, rec.mimeType);
  };

  const handleDeleteRecord = async (id: string) => {
    setRecords((prev) => prev.filter((r) => r.id !== id));
    await deleteAudioRecord(id);
    if (activeTrack?.id === id) {
      if (audioRef.current) audioRef.current.pause();
      setIsPlaying(false);
      setActiveTrack(null);
      setActiveAudioBase64(null);
    }
  };

  const handleLoadIntoEditor = (rec: AudioGenerationRecord) => {
    if (rec.mode === 'dialogue' && rec.turns && rec.speakerA && rec.speakerB) {
      setSpeakerA(rec.speakerA);
      setSpeakerB(rec.speakerB);
      setDialogueTurns(rec.turns);
      setActiveMode('dialogue');
    } else {
      setScriptText(rec.fullText);
      setActiveMode('speech');
    }
  };

  const handleSaveCustomVoice = (voice: VoicePersona) => {
    setCustomVoices((prev) => {
      const next = [voice, ...prev];
      saveCustomVoices(next);
      return next;
    });
  };

  const handleDeleteCustomVoice = (voiceId: string) => {
    setCustomVoices((prev) => {
      const next = prev.filter((v) => v.id !== voiceId);
      saveCustomVoices(next);
      return next;
    });
    if (selectedVoiceId === voiceId) {
      setSelectedVoiceId(BUILTIN_VOICES[0].id);
    }
  };

  const handleUseVoiceInStudio = (voiceId: string) => {
    setSelectedVoiceId(voiceId);
    setActiveMode('speech');
  };

  const handleResetWorkspace = () => {
    if (activeMode === 'speech') {
      setScriptText('');
    } else if (activeMode === 'dialogue') {
      setDialogueTurns([
        { id: `turn-${Date.now()}-1`, speakerSlot: 'A', text: '' },
        { id: `turn-${Date.now()}-2`, speakerSlot: 'B', text: '' },
      ]);
    }
  };

  return (
    <div className="flex h-screen w-full overflow-hidden bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <audio
        ref={audioRef}
        onEnded={() => setIsPlaying(false)}
        onPause={() => setIsPlaying(false)}
        onPlay={() => setIsPlaying(true)}
        className="hidden"
      />

      <Sidebar
        activeMode={activeMode}
        onSelectMode={setActiveMode}
        historyCount={records.length}
        customVoiceCount={customVoices.length}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          activeMode={activeMode}
          theme={theme}
          onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          activeTrack={activeTrack}
          onDownloadActive={handleDownloadActive}
          onResetCurrentWorkspace={handleResetWorkspace}
        />

        <main className="flex-1 overflow-y-auto px-4 py-6 sm:px-6 lg:px-8">
          {activeMode === 'speech' && (
            <SpeechStudio
              voices={allVoices}
              selectedVoiceId={selectedVoiceId}
              onSelectVoice={setSelectedVoiceId}
              scriptText={scriptText}
              onChangeScriptText={setScriptText}
              onAudioGenerated={handleAudioGenerated}
              onStreamStateChange={handleStreamStateChange}
              onNavigateVoiceDesign={() => setActiveMode('voice-design')}
            />
          )}

          {activeMode === 'dialogue' && (
            <DialogueStudio
              voices={allVoices}
              speakerA={speakerA}
              speakerB={speakerB}
              turns={dialogueTurns}
              onChangeSpeakerA={setSpeakerA}
              onChangeSpeakerB={setSpeakerB}
              onChangeTurns={setDialogueTurns}
              onAudioGenerated={handleAudioGenerated}
            />
          )}

          {activeMode === 'voice-design' && (
            <VoiceDesignStudio
              customVoices={customVoices}
              onSaveVoice={handleSaveCustomVoice}
              onDeleteVoice={handleDeleteCustomVoice}
              onUseInStudio={handleUseVoiceInStudio}
              onAudioGenerated={handleAudioGenerated}
            />
          )}

          {activeMode === 'history' && (
            <HistoryLibrary
              records={records}
              activeTrackId={activeTrack?.id || null}
              isPlaying={isPlaying}
              onPlayRecord={handlePlayHistoryRecord}
              onDownloadRecord={handleDownloadRecord}
              onDeleteRecord={handleDeleteRecord}
              onLoadIntoEditor={handleLoadIntoEditor}
              onGoToStudio={() => setActiveMode('speech')}
            />
          )}
        </main>

        <AudioPlayerDock
          track={activeTrack}
          isPlaying={isPlaying}
          onTogglePlay={handleTogglePlay}
          audioElementRef={audioRef}
          onDownload={handleDownloadActive}
          streamStatusText={streamStatusText}
        />
      </div>
    </div>
  );
}
