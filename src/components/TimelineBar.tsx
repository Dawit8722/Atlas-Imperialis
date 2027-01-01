import React, { useState, useRef, useEffect } from 'react';
import { HistoricalEvent, Season } from '../types/world';
import {
  AutoPauseRules,
  PlaystyleMode,
  AUTO_PAUSE_LABELS,
} from '../utils/uxPreferences';
import {
  Play,
  Pause,
  FastForward,
  History,
  ChevronRight,
  Sprout,
  Sun,
  Leaf,
  Snowflake,
  Dices,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { playSfx, toggleSoundEnabled, useSoundSettings } from '../utils/soundEngine';

interface TimelineBarProps {
  currentYear: number;
  currentMonth?: number;
  currentDay?: number;
  monthProgress?: number;
  currentSeason?: Season;
  onCycleSeason?: () => void;
  onAdvanceYears: (years: number) => void;
  onAdvanceMonths?: (months: number) => void;
  recentEvents: HistoricalEvent[];
  onOpenChronicles: () => void;
  onTriggerCourtEvent?: () => void;
  isPlaying?: boolean;
  onTogglePlay?: () => void;
  simSpeed?: number;
  onChangeSimSpeed?: (speed: number) => void;
  isBuilderMode?: boolean;
  pauseReason?: string | null;
  autoPauseRules?: AutoPauseRules;
  playstyleMode?: PlaystyleMode;
  onToggleAutoPauseRule?: (key: keyof AutoPauseRules) => void;
  onApplyAutoPausePreset?: (mode: PlaystyleMode) => void;
}

const SEASON_META: Record<
  Season,
  { Icon: React.ComponentType<{ className?: string }>; colorClass: string }
> = {
  Spring: { Icon: Sprout, colorClass: 'text-emerald-400' },
  Summer: { Icon: Sun, colorClass: 'text-amber-400' },
  Autumn: { Icon: Leaf, colorClass: 'text-orange-400' },
  Winter: { Icon: Snowflake, colorClass: 'text-sky-300' },
};

const MONTH_PHASE_LABELS = [
  'Early Spring',
  'High Spring',
  'Late Spring',
  'Early Summer',
  'High Summer',
  'Late Summer',
  'Early Autumn',
  'High Autumn',
  'Late Autumn',
  'Early Winter',
  'Deep Winter',
  'Late Winter',
];

const SIM_SPEED_OPTIONS = [0.5, 1, 2, 4] as const;

export const TimelineBar: React.FC<TimelineBarProps> = ({
  currentYear,
  currentMonth = 1,
  currentDay = 1,
  monthProgress = 0,
  currentSeason = 'Spring',
  onCycleSeason,
  onAdvanceYears,
  onAdvanceMonths,
  recentEvents,
  onOpenChronicles,
  onTriggerCourtEvent,
  isPlaying = false,
  onTogglePlay,
  simSpeed = 1,
  onChangeSimSpeed,
  isBuilderMode = false,
  pauseReason = null,
  autoPauseRules,
  playstyleMode = 'ruler',
  onToggleAutoPauseRule,
  onApplyAutoPausePreset,
}) => {
  const [isPauseMenuOpen, setIsPauseMenuOpen] = useState(false);
  const pauseMenuRef = useRef<HTMLDivElement | null>(null);
  const soundSettings = useSoundSettings();

  useEffect(() => {
    if (!isPauseMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (pauseMenuRef.current && !pauseMenuRef.current.contains(e.target as Node)) {
        setIsPauseMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsPauseMenuOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [isPauseMenuOpen]);

  const latestEvent = recentEvents[0];
  const lockedTitle = 'Switch to Simulator Mode to advance time';
  const seasonMeta = SEASON_META[currentSeason] || SEASON_META.Spring;
  const SeasonIcon = seasonMeta.Icon;
  const monthIndex = Math.max(0, ((currentMonth || 1) - 1) % 12);
  const monthLabel = MONTH_PHASE_LABELS[monthIndex] || currentSeason;
  const pct = Math.max(0, Math.min(100, Math.round((monthProgress || 0) * 100)));

  return (
    <footer className="h-11 w-full bg-stone-950/95 backdrop-blur-xl border-t border-white/[0.08] px-2.5 sm:px-5 flex items-center justify-between gap-2.5 sm:gap-4 text-xs select-none z-30 overflow-x-auto no-scrollbar">
      {/* Date, Month Progress & Time Progression */}
      <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
        <div className="relative flex items-center gap-1.5 sm:gap-2 font-cinzel text-amber-100 font-semibold tracking-wide whitespace-nowrap py-1">
          <History className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span className="tabular-nums">Year {currentYear}</span>
          {onCycleSeason && (
            <>
              <span className="text-stone-700 font-sans">·</span>
              <button
                type="button"
                onClick={onCycleSeason}
                title="Click to advance to next season"
                className="inline-flex items-center gap-1 font-sans text-xs font-medium text-stone-200 hover:text-amber-200 transition-colors cursor-pointer whitespace-nowrap"
              >
                <SeasonIcon className={`w-3.5 h-3.5 shrink-0 ${seasonMeta.colorClass}`} />
                <span>{monthLabel}</span>
                {simSpeed <= 0.5 && (
                  <span className="font-mono text-[11px] font-medium text-amber-200/90 tabular-nums min-w-[3.4rem] text-left">
                    Day {currentDay}
                  </span>
                )}
                <span className="hidden sm:inline font-mono text-[10px] text-stone-400 tabular-nums">
                  ({monthIndex + 1}/12)
                </span>
              </button>
            </>
          )}
          <div className="absolute bottom-0 left-0 right-0 h-[2px] rounded-full bg-stone-800/80 overflow-hidden">
            <div
              className={`h-full transition-[width] duration-75 ${
                isPlaying && !isBuilderMode ? 'bg-amber-400' : 'bg-stone-500/70'
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        <div className="w-px h-4 bg-stone-800" />

        <div className="flex items-center gap-1">
          {onTogglePlay && (
            <button
              type="button"
              onClick={() => {
                if (isBuilderMode) return;
                playSfx('latch', { direction: isPlaying ? 'down' : 'up' });
                onTogglePlay();
              }}
              disabled={isBuilderMode}
              className={`p-1.5 rounded-md transition-colors whitespace-nowrap shrink-0 ${
                isBuilderMode
                  ? 'text-stone-600 cursor-not-allowed'
                  : isPlaying
                  ? 'bg-amber-600 text-white cursor-pointer'
                  : 'text-stone-300 hover:bg-stone-800 hover:text-white cursor-pointer'
              }`}
              title={
                isBuilderMode
                  ? lockedTitle
                  : isPlaying
                  ? 'Pause Timeline (Space)'
                  : 'Auto-advance Timeline (Space)'
              }
            >
              {isPlaying && !isBuilderMode ? (
                <Pause className="w-3.5 h-3.5" />
              ) : (
                <Play className="w-3.5 h-3.5" />
              )}
            </button>
          )}

          {autoPauseRules && onToggleAutoPauseRule && (
            <div ref={pauseMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setIsPauseMenuOpen((v) => !v)}
                disabled={isBuilderMode}
                title="Auto-Pause Rules"
                aria-label="Auto-Pause Rules"
                className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                  isBuilderMode
                    ? 'text-stone-600 cursor-not-allowed'
                    : isPauseMenuOpen
                    ? 'bg-stone-800 text-amber-200'
                    : 'text-stone-400 hover:bg-stone-800 hover:text-stone-200'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
              </button>

              {isPauseMenuOpen && (
                <div className="fixed bottom-12 left-3 sm:absolute sm:bottom-full sm:left-0 sm:mb-2 w-72 rounded-xl border border-white/[0.12] bg-stone-950/98 backdrop-blur-xl shadow-2xl p-3.5 z-[80] space-y-3 text-left">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-cinzel text-xs font-semibold text-amber-100">
                      Auto-Pause Rules
                    </span>
                    {onApplyAutoPausePreset && (
                      <div className="flex items-center gap-1 bg-stone-900 p-0.5 rounded-md">
                        {(['ruler', 'observer'] as const).map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => onApplyAutoPausePreset(mode)}
                            className={`px-2 py-0.5 rounded text-[10px] font-medium cursor-pointer transition-colors ${
                              playstyleMode === mode
                                ? 'bg-stone-800 text-amber-200'
                                : 'text-stone-400 hover:text-stone-200'
                            }`}
                          >
                            {mode === 'ruler' ? 'Ruler' : 'Observer'}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    {AUTO_PAUSE_LABELS.map((item) => {
                      const enabled = Boolean(autoPauseRules[item.key]);
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => onToggleAutoPauseRule(item.key)}
                          className="w-full flex items-center justify-between gap-3 px-2 py-1.5 rounded-lg hover:bg-white/[0.04] text-left cursor-pointer"
                        >
                          <div className="min-w-0">
                            <p className="text-[11px] font-medium text-stone-200 leading-tight">
                              {item.label}
                            </p>
                            <p className="text-[10px] text-stone-500 truncate">{item.hint}</p>
                          </div>
                          <span
                            className={`text-[10px] font-mono shrink-0 ${
                              enabled ? 'text-amber-300' : 'text-stone-600'
                            }`}
                          >
                            {enabled ? 'On' : 'Off'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {onChangeSimSpeed && (
            <div
              className={`hidden sm:flex items-center rounded-md border p-0.5 ${
                isBuilderMode
                  ? 'border-stone-800/60 bg-stone-900/30 opacity-50'
                  : 'border-white/[0.08] bg-stone-900/80'
              }`}
              title="Simulation Clock Speed"
            >
              {SIM_SPEED_OPTIONS.map((spd) => (
                <button
                  key={spd}
                  type="button"
                  disabled={isBuilderMode}
                  title={
                    isBuilderMode
                      ? lockedTitle
                      : spd <= 0.5
                      ? '0.5× — Advances day by day'
                      : spd === 1
                      ? '1× — Advances 1 month at a time'
                      : `${spd}× — Faster simulation`
                  }
                  onClick={() => {
                    if (isBuilderMode) return;
                    playSfx('click');
                    onChangeSimSpeed(spd);
                  }}
                  className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                    isBuilderMode
                      ? 'text-stone-600 cursor-not-allowed'
                      : simSpeed === spd
                      ? 'bg-amber-600/30 text-amber-200 border border-amber-500/40 cursor-pointer'
                      : 'text-stone-400 hover:text-stone-200 cursor-pointer border border-transparent'
                  }`}
                >
                  {spd}×
                </button>
              ))}
            </div>
          )}

          {onAdvanceMonths && (
            <button
              type="button"
              onClick={() => !isBuilderMode && onAdvanceMonths(1)}
              disabled={isBuilderMode}
              className={`px-2 py-1 rounded-md font-mono text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                isBuilderMode
                  ? 'text-stone-600 cursor-not-allowed'
                  : 'text-amber-200 hover:bg-stone-800 hover:text-white cursor-pointer'
              }`}
              title={isBuilderMode ? lockedTitle : 'Advance 1 Month'}
            >
              +1m
            </button>
          )}

          <button
            type="button"
            onClick={() => !isBuilderMode && onAdvanceYears(1)}
            disabled={isBuilderMode}
            className={`px-2 py-1 rounded-md font-mono text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
              isBuilderMode
                ? 'text-stone-600 cursor-not-allowed'
                : 'text-stone-300 hover:bg-stone-800 hover:text-white cursor-pointer'
            }`}
            title={isBuilderMode ? lockedTitle : 'Advance 1 Year'}
          >
            +1y
          </button>

          <button
            type="button"
            onClick={() => !isBuilderMode && onAdvanceYears(5)}
            disabled={isBuilderMode}
            className={`px-2 py-1 rounded-md font-mono text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
              isBuilderMode
                ? 'text-stone-600 cursor-not-allowed'
                : 'text-stone-300 hover:bg-stone-800 hover:text-white cursor-pointer'
            }`}
            title={isBuilderMode ? lockedTitle : 'Advance 5 Years'}
          >
            +5y
          </button>

          <button
            type="button"
            onClick={() => {
              if (isBuilderMode) return;
              playSfx('whoosh');
              onAdvanceYears(25);
            }}
            disabled={isBuilderMode}
            className={`flex items-center gap-1 px-2 py-1 rounded-md font-mono text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 tabular-nums ${
              isBuilderMode
                ? 'text-stone-600 cursor-not-allowed'
                : 'text-amber-300 hover:bg-stone-800 hover:text-amber-200 cursor-pointer'
            }`}
            title={isBuilderMode ? lockedTitle : 'Advance 25 Years'}
          >
            <FastForward
              className={`w-3 h-3 shrink-0 ${isBuilderMode ? 'text-stone-600' : 'text-amber-400'}`}
            />
            <span>+25y</span>
          </button>
        </div>
      </div>

      {/* Pause Reason or Latest Chronicle Headline */}
      <div className="hidden md:flex items-center justify-center min-w-0 flex-1">
        {pauseReason && !isPlaying ? (
          <span className="inline-flex items-center gap-2 text-xs text-amber-200 truncate max-w-2xl">
            <span className="font-semibold">Paused</span>
            <span className="text-stone-600" aria-hidden="true">·</span>
            <span className="text-stone-300 truncate">{pauseReason}</span>
          </span>
        ) : latestEvent ? (
          <button
            type="button"
            onClick={onOpenChronicles}
            className="flex items-center gap-2 text-stone-400 hover:text-stone-200 truncate max-w-2xl cursor-pointer text-left group"
          >
            <span className="font-mono text-amber-400 font-semibold shrink-0 text-[11px] tabular-nums">
              {latestEvent.year}
            </span>
            <span className="text-stone-600">·</span>
            <span className="font-medium text-stone-300 group-hover:text-amber-200 truncate text-xs">
              {latestEvent.title}
            </span>
          </button>
        ) : (
          <span className="text-stone-500 text-xs truncate">
            Peace reigns across the realm.
          </span>
        )}
      </div>

      {/* Court Event, Sound Toggle & Chronicles Shortcuts */}
      <div className="flex items-center gap-3 shrink-0">
        {onTriggerCourtEvent && (
          <button
            type="button"
            onClick={() => {
              playSfx('dice');
              onTriggerCourtEvent();
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-stone-900 hover:bg-stone-800 border border-amber-500/40 text-amber-200 hover:text-amber-100 transition-colors cursor-pointer text-xs font-medium whitespace-nowrap shrink-0"
            title="Trigger an interactive Court Event for the active ruler or noble"
          >
            <Dices className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span className="hidden sm:inline">Court Event</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            toggleSoundEnabled();
          }}
          aria-label={soundSettings.enabled ? 'Mute sound' : 'Enable sound'}
          aria-pressed={soundSettings.enabled}
          title={
            soundSettings.enabled
              ? 'Sound on — click to mute'
              : 'Enable subtle ambience & UI sounds'
          }
          className="p-1.5 rounded-md text-stone-400 hover:bg-stone-800 hover:text-amber-200 transition-colors cursor-pointer shrink-0"
        >
          {soundSettings.enabled ? (
            <Volume2 className="w-3.5 h-3.5 text-amber-300" />
          ) : (
            <VolumeX className="w-3.5 h-3.5" />
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            playSfx('parchment');
            onOpenChronicles();
          }}
          className="flex items-center gap-1.5 text-stone-300 hover:text-amber-300 transition-colors cursor-pointer text-xs font-medium whitespace-nowrap shrink-0"
        >
          <span>Chronicles</span>
          <span className="font-mono text-stone-500 tabular-nums">({recentEvents.length})</span>
          <ChevronRight className="w-3.5 h-3.5 shrink-0" />
        </button>
      </div>
    </footer>
  );
};
