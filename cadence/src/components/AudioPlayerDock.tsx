import React, { useEffect, useRef, useState } from 'react';
import { Play, Pause, RotateCcw, RotateCw, Download, Volume2 } from 'lucide-react';
import { ActiveAudioTrack } from '../types/voice';
import { formatDuration } from '../utils/audioUtils';

interface AudioPlayerDockProps {
  track: ActiveAudioTrack | null;
  isPlaying: boolean;
  onTogglePlay: () => void;
  audioElementRef: React.RefObject<HTMLAudioElement | null>;
  onDownload: () => void;
  streamStatusText?: string | null;
}

const PLAYBACK_RATES = [0.85, 1, 1.15, 1.35];

// Deterministic decorative waveform bars derived from track id when audio buffer isn't decoded yet
function buildSeedBars(seed: string, count = 72): number[] {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const bars: number[] = [];
  for (let i = 0; i < count; i++) {
    hash ^= i + 1;
    hash = Math.imul(hash, 16777619);
    const norm = ((hash >>> 0) % 100) / 100;
    const envelope = Math.sin((i / count) * Math.PI);
    bars.push(0.2 + norm * 0.65 * (0.45 + 0.55 * envelope));
  }
  return bars;
}

export const AudioPlayerDock: React.FC<AudioPlayerDockProps> = ({
  track,
  isPlaying,
  onTogglePlay,
  audioElementRef,
  onDownload,
  streamStatusText,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [rateIndex, setRateIndex] = useState(1);
  const [volume, setVolume] = useState(1);

  useEffect(() => {
    setCurrentTime(0);
    setDuration(track?.durationSeconds ?? 0);
  }, [track?.id, track?.durationSeconds]);

  useEffect(() => {
    const audio = audioElementRef.current;
    if (!audio) return;

    const handleTime = () => setCurrentTime(audio.currentTime || 0);
    const handleMeta = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }
    };

    audio.addEventListener('timeupdate', handleTime);
    audio.addEventListener('loadedmetadata', handleMeta);
    audio.addEventListener('durationchange', handleMeta);
    return () => {
      audio.removeEventListener('timeupdate', handleTime);
      audio.removeEventListener('loadedmetadata', handleMeta);
      audio.removeEventListener('durationchange', handleMeta);
    };
  }, [audioElementRef, track?.audioUrl]);

  useEffect(() => {
    const audio = audioElementRef.current;
    if (audio) {
      audio.playbackRate = PLAYBACK_RATES[rateIndex];
      audio.volume = volume;
    }
  }, [audioElementRef, rateIndex, volume, track?.audioUrl]);

  // Draw waveform canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !track) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth || 320;
    const height = canvas.clientHeight || 36;
    if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
      canvas.width = width * dpr;
      canvas.height = height * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const bars = buildSeedBars(track.id, 68);
    const barGap = 2;
    const barWidth = Math.max(2, (width - barGap * (bars.length - 1)) / bars.length);
    const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0;
    const isDark = document.documentElement.classList.contains('dark');

    bars.forEach((amp, idx) => {
      const x = idx * (barWidth + barGap);
      const barH = Math.max(4, amp * (height - 6));
      const y = (height - barH) / 2;
      const ratio = idx / bars.length;

      if (track.isStreaming) {
        ctx.fillStyle = '#2563EB';
      } else if (ratio <= progress) {
        ctx.fillStyle = isDark ? '#3B82F6' : '#2563EB';
      } else {
        ctx.fillStyle = isDark ? '#334155' : '#CBD5E1';
      }

      ctx.beginPath();
      ctx.roundRect(x, y, barWidth, barH, 1.5);
      ctx.fill();
    });
  }, [track, currentTime, duration]);

  if (!track) return null;

  const handleSeekClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const audio = audioElementRef.current;
    if (!audio || !duration || track.isStreaming) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    audio.currentTime = pct * duration;
    setCurrentTime(audio.currentTime);
  };

  const skipBy = (delta: number) => {
    const audio = audioElementRef.current;
    if (!audio || track.isStreaming) return;
    const next = Math.max(0, Math.min(duration || 0, audio.currentTime + delta));
    audio.currentTime = next;
    setCurrentTime(next);
  };

  const cycleRate = () => {
    setRateIndex((prev) => (prev + 1) % PLAYBACK_RATES.length);
  };

  return (
    <section
      aria-label="Audio playback dock"
      className="shrink-0 border-t border-slate-200 bg-white px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900 sm:px-6"
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 sm:flex-nowrap sm:gap-5">
        {/* Track metadata */}
        <div className="min-w-0 flex-1 sm:max-w-[240px]">
          <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
            {track.title}
          </p>
          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
            <span>{track.voiceLabel}</span>
            <span aria-hidden="true"> · </span>
            <span className="font-mono tabular-nums">
              {streamStatusText || (track.isStreaming ? 'Streaming live' : '24 kHz WAV')}
            </span>
          </p>
        </div>

        {/* Transport & Waveform */}
        <div className="flex w-full items-center gap-3 sm:w-auto sm:flex-1">
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => skipBy(-5)}
              disabled={Boolean(track.isStreaming)}
              aria-label="Skip backward 5 seconds"
              className="hidden h-8 w-8 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-800 sm:flex"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={onTogglePlay}
              disabled={Boolean(track.isStreaming)}
              aria-label={isPlaying ? 'Pause audio' : 'Play audio'}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-900 text-white transition-colors hover:bg-slate-800 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
            </button>

            <button
              type="button"
              onClick={() => skipBy(5)}
              disabled={Boolean(track.isStreaming)}
              aria-label="Skip forward 5 seconds"
              className="hidden h-8 w-8 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-800 sm:flex"
            >
              <RotateCw className="h-3.5 w-3.5" />
            </button>
          </div>

          <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
            {formatDuration(currentTime)}
          </span>

          <canvas
            ref={canvasRef}
            data-testid="waveform-scrubber"
            onClick={handleSeekClick}
            className="h-9 flex-1 cursor-pointer min-w-[100px]"
            aria-label="Audio waveform progress"
          />

          <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
            {formatDuration(duration)}
          </span>
        </div>

        {/* Speed, Volume, Download */}
        <div className="hidden items-center gap-2.5 shrink-0 md:flex">
          <button
            type="button"
            onClick={cycleRate}
            aria-label={`Playback speed ${PLAYBACK_RATES[rateIndex]}x`}
            className="h-8 rounded-md border border-slate-200 px-2.5 font-mono text-xs font-medium tabular-nums text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            {PLAYBACK_RATES[rateIndex]}x
          </button>

          <div className="flex items-center gap-1.5">
            <Volume2 className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={volume}
              onChange={(e) => setVolume(Number(e.target.value))}
              aria-label="Playback volume"
              className="w-16 accent-blue-600"
            />
          </div>

          {!track.isStreaming && (
            <button
              type="button"
              onClick={onDownload}
              aria-label="Download WAV audio"
              className="flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>WAV</span>
            </button>
          )}
        </div>
      </div>
    </section>
  );
};
