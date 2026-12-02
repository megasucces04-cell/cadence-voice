import React from 'react';
import { AudioLines, MessagesSquare, Mic2, Clock3, X, Plus } from 'lucide-react';
import { StudioMode } from '../types/voice';

interface SidebarProps {
  activeMode: StudioMode;
  onSelectMode: (mode: StudioMode) => void;
  historyCount: number;
  customVoiceCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: StudioMode;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'speech',
    label: 'Speech Studio',
    description: 'Single-voice synthesis & streaming',
    icon: AudioLines,
  },
  {
    id: 'dialogue',
    label: 'Dialogue Studio',
    description: 'Two-speaker podcast & script',
    icon: MessagesSquare,
  },
  {
    id: 'voice-design',
    label: 'Voice Design',
    description: 'Prompt & audio style capture',
    icon: Mic2,
  },
  {
    id: 'history',
    label: 'Take History',
    description: 'Saved takes & WAV exports',
    icon: Clock3,
  },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeMode,
  onSelectMode,
  historyCount,
  customVoiceCount,
  mobileOpen,
  onCloseMobile,
}) => {
  const handleNav = (mode: StudioMode) => {
    onSelectMode(mode);
    onCloseMobile();
  };

  const navContent = (
    <div className="flex h-full flex-col justify-between bg-white px-4 py-5 dark:bg-slate-900">
      <div>
        <div className="mb-6 flex items-center justify-between px-2">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              handleNav('speech');
            }}
            className="flex items-center gap-2.5 text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0"
          >
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
              className="text-blue-600 dark:text-blue-500 shrink-0"
            >
              <rect x="2" y="9" width="2.5" height="6" rx="1.25" fill="currentColor" />
              <rect x="6.5" y="5" width="2.5" height="14" rx="1.25" fill="currentColor" />
              <rect x="11" y="2.5" width="2.5" height="19" rx="1.25" fill="currentColor" />
              <rect x="15.5" y="6.5" width="2.5" height="11" rx="1.25" fill="currentColor" />
              <rect x="20" y="9.5" width="2.5" height="5" rx="1.25" fill="currentColor" />
            </svg>
            <span className="font-display text-lg font-semibold tracking-tight">Cadence</span>
          </a>

          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav aria-label="Workspace navigation" className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeMode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`group flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-blue-600 ${
                  isActive
                    ? 'bg-slate-900 text-white dark:bg-blue-600 dark:text-white'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/80 dark:hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isActive
                        ? 'text-white'
                        : 'text-slate-500 group-hover:text-slate-800 dark:text-slate-400 dark:group-hover:text-slate-200'
                    }`}
                  />
                  <span className="truncate text-sm font-medium whitespace-nowrap">
                    {item.label}
                  </span>
                </span>
                {item.id === 'history' && historyCount > 0 && (
                  <span
                    className={`ml-2 text-xs tabular-nums ${
                      isActive
                        ? 'text-slate-200'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {historyCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
        <div className="px-2">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Custom voices</span>
            <span className="font-mono tabular-nums text-slate-900 dark:text-slate-200">
              {customVoiceCount}
            </span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            24 kHz 16-bit WAV output with breath and dialogue cues.
          </p>
          <button
            type="button"
            onClick={() => handleNav('voice-design')}
            className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Voice Persona</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden w-[252px] shrink-0 border-r border-slate-200 dark:border-slate-800 lg:block">
        {navContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 w-[264px] max-w-[85vw] border-r border-slate-200 shadow-xl dark:border-slate-800">
            {navContent}
          </div>
        </div>
      )}
    </>
  );
};
