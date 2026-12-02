import React, { useMemo, useState } from 'react';
import { Play, Pause, Download, Trash2, Search, ArrowUpRight, AudioLines } from 'lucide-react';
import { AudioGenerationRecord } from '../types/voice';
import { formatDuration } from '../utils/audioUtils';

interface HistoryLibraryProps {
  records: AudioGenerationRecord[];
  activeTrackId: string | null;
  isPlaying: boolean;
  onPlayRecord: (record: AudioGenerationRecord) => void;
  onDownloadRecord: (record: AudioGenerationRecord) => void;
  onDeleteRecord: (id: string) => void;
  onLoadIntoEditor: (record: AudioGenerationRecord) => void;
  onGoToStudio: () => void;
}

export const HistoryLibrary: React.FC<HistoryLibraryProps> = ({
  records,
  activeTrackId,
  isPlaying,
  onPlayRecord,
  onDownloadRecord,
  onDeleteRecord,
  onLoadIntoEditor,
  onGoToStudio,
}) => {
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'single' | 'dialogue'>('all');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((r) => {
      if (filterMode !== 'all' && r.mode !== filterMode) return false;
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.voiceLabel.toLowerCase().includes(q) ||
        r.scriptPreview.toLowerCase().includes(q)
      );
    });
  }, [records, search, filterMode]);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 dark:border-slate-800 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Take History
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Every synthesized speech and dialogue take is saved locally so you can replay, edit, or export 24 kHz WAVs anytime.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search takes or voices..."
              aria-label="Search take history"
              className="h-9 w-56 rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="flex items-center rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'single', label: 'Speech' },
                { id: 'dialogue', label: 'Dialogue' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterMode(tab.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  filterMode === tab.id
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-14 text-center dark:border-slate-800 dark:bg-slate-900">
          <AudioLines className="mx-auto h-7 w-7 text-slate-300 dark:text-slate-600" />
          <h2 className="mt-3 font-display text-base font-semibold text-slate-900 dark:text-white">
            {records.length === 0 ? 'No generated takes yet' : 'No matching takes'}
          </h2>
          <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            {records.length === 0
              ? 'Synthesize your first script in Speech Studio or Dialogue Studio to see your recordings here.'
              : 'Try clearing your search query or switching the mode filter.'}
          </p>
          {records.length === 0 && (
            <button
              type="button"
              onClick={onGoToStudio}
              className="mt-4 inline-flex h-9 items-center rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700"
            >
              Open Speech Studio
            </button>
          )}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.map((rec) => {
              const isActive = activeTrackId === rec.id;
              const canPlay = Boolean(rec.audioBase64);
              const dateLabel = new Date(rec.createdAt).toLocaleString(undefined, {
                month: 'short',
                day: 'numeric',
                hour: 'numeric',
                minute: '2-digit',
              });

              return (
                <div
                  key={rec.id}
                  className="flex flex-col justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40 sm:flex-row sm:items-center"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <button
                      type="button"
                      onClick={() => onPlayRecord(rec)}
                      disabled={!canPlay}
                      aria-label={
                        isActive && isPlaying ? `Pause ${rec.title}` : `Play ${rec.title}`
                      }
                      className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors ${
                        isActive
                          ? 'bg-blue-600 text-white'
                          : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                      }`}
                    >
                      {isActive && isPlaying ? (
                        <Pause className="h-3.5 w-3.5" />
                      ) : (
                        <Play className="h-3.5 w-3.5 ml-0.5" />
                      )}
                    </button>

                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-900 dark:text-white">
                        {rec.title}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                        <span>{rec.voiceLabel}</span>
                        <span aria-hidden="true"> · </span>
                        <span className="capitalize">{rec.mode}</span>
                        <span aria-hidden="true"> · </span>
                        <span className="font-mono tabular-nums">
                          {formatDuration(rec.durationSeconds)}
                        </span>
                        <span aria-hidden="true"> · </span>
                        <span className="tabular-nums">{dateLabel}</span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 self-end sm:self-center shrink-0">
                    <button
                      type="button"
                      onClick={() => onLoadIntoEditor(rec)}
                      className="flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      <span>Load Script</span>
                      <ArrowUpRight className="h-3 w-3" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onDownloadRecord(rec)}
                      disabled={!canPlay}
                      aria-label={`Download ${rec.title} as WAV`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeleteRecord(rec.id)}
                      aria-label={`Delete ${rec.title}`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
