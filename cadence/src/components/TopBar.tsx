import React from 'react';
import { Menu, Moon, Sun, Download } from 'lucide-react';
import { ActiveAudioTrack, StudioMode } from '../types/voice';

interface TopBarProps {
  activeMode: StudioMode;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onOpenMobileMenu: () => void;
  activeTrack: ActiveAudioTrack | null;
  onDownloadActive: () => void;
  onResetCurrentWorkspace: () => void;
}

const MODE_LABELS: Record<StudioMode, string> = {
  speech: 'Speech Studio',
  dialogue: 'Dialogue Studio',
  'voice-design': 'Voice Design',
  history: 'Take History',
};

export const TopBar: React.FC<TopBarProps> = ({
  activeMode,
  theme,
  onToggleTheme,
  onOpenMobileMenu,
  activeTrack,
  onDownloadActive,
  onResetCurrentWorkspace,
}) => {
  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 dark:border-slate-800 dark:bg-slate-900 sm:px-6">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white lg:hidden"
        >
          <Menu className="h-4 w-4" />
        </button>

        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm min-w-0">
          <span className="text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
            Studio
          </span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
            /
          </span>
          <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
            {MODE_LABELS[activeMode]}
          </span>
        </nav>
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>

        {activeTrack && !activeTrack.isStreaming ? (
          <button
            type="button"
            onClick={onDownloadActive}
            className="flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export WAV</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onResetCurrentWorkspace}
            className="flex h-9 items-center rounded-lg border border-slate-200 px-3.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <span>Clear Draft</span>
          </button>
        )}
      </div>
    </header>
  );
};
