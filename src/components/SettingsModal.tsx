import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Sliders,
  Map as MapIcon,
  BookOpen,
  Package,
  Keyboard,
  RotateCcw,
  Home,
  Image as ImageIcon,
  Save,
  Eye,
  Crown,
  Volume2,
  Music,
  SkipForward,
  Upload,
  Trash2,
  Play,
} from 'lucide-react';
import {
  playMusicTrackById,
  playSfx,
  setUploadedSoundtracks,
  skipMusicTrack,
  updateSoundSettings,
  useNowPlayingTrack,
  useSoundSettings,
  useSoundtrackCount,
  type MusicMood,
} from '../utils/soundEngine';
import {
  deleteUploadedSoundtrack,
  loadUploadedSoundtracks,
  saveUploadedSoundtrack,
  updateUploadedSoundtrackMood,
  type UploadedSoundtrackMeta,
} from '../utils/soundtrackStore';
import type { CartographyStyle } from '../types/world';
import type { MapLayer } from './MapCanvas';
import {
  AUTO_PAUSE_LABELS,
  AutoPauseRules,
  DEFAULT_AUTO_PAUSE_OBSERVER,
  DEFAULT_AUTO_PAUSE_RULER,
  DEFAULT_UX_PREFERENCES,
  PlaystyleMode,
  ReaderFontSize,
  ReaderMeasure,
  UxPreferences,
} from '../utils/uxPreferences';

export type SettingsTab = 'gameplay' | 'display' | 'reader' | 'modules' | 'data';

export interface SettingsModalProps {
  isOpen: boolean;
  initialTab?: SettingsTab;
  onClose: () => void;
  uxPrefs: UxPreferences;
  onUpdateUxPrefs: (updater: (prev: UxPreferences) => UxPreferences) => void;
  simSpeed: number;
  onChangeSimSpeed: (speed: number) => void;
  mapStyle: CartographyStyle;
  onChangeMapStyle: (style: CartographyStyle) => void;
  activeLayers: Record<MapLayer, boolean>;
  onToggleLayer: (layer: MapLayer) => void;
  hasOptionalModules: boolean;
  hasBaseline: boolean;
  showReturnToMenu: boolean;
  onOpenModManager: () => void;
  onOpenOptionalModules: () => void;
  onOpenMapExport: () => void;
  onOpenShortcuts: () => void;
  onOpenWiki: () => void;
  onSaveBaseline: () => void;
  onRewindBaseline: () => void;
  onReturnToMenu: () => void;
  onApplyPlaystyle?: (mode: PlaystyleMode) => void;
}

const SIM_SPEED_OPTIONS = [0.5, 1, 2, 4] as const;

const CARTOGRAPHY_STYLES: Array<{ id: CartographyStyle; label: string; desc: string }> = [
  { id: 'atlas', label: 'Atlas', desc: 'Balanced color borders and terrain tint' },
  { id: 'parchment', label: 'Parchment', desc: 'Warm aged vellum chart surface' },
  { id: 'vintage', label: 'Vintage', desc: 'Muted historical folio palette' },
  { id: 'ink', label: 'Ink', desc: 'Crisp engraved monochrome linework' },
  { id: 'hand_drawn', label: 'Hand-Drawn', desc: 'Illustrated cartographer ink strokes' },
  { id: 'relief', label: 'Relief', desc: 'Topographical elevation shading' },
];

const QUICK_LAYER_TOGGLES: Array<{ id: MapLayer; label: string }> = [
  { id: 'political', label: 'Political Realms' },
  { id: 'feudal', label: 'Feudal Vassals' },
  { id: 'burgs', label: 'Settlements' },
  { id: 'rivers', label: 'Rivers' },
  { id: 'routes', label: 'Trade Routes' },
  { id: 'caravans', label: 'Caravans' },
  { id: 'weather', label: 'Weather & Seasons' },
  { id: 'epidemics', label: 'Epidemics' },
  { id: 'relief', label: 'Relief Icons' },
  { id: 'contours', label: 'Contours' },
  { id: 'banners', label: 'Armies & Banners' },
  { id: 'devastation', label: 'Devastation' },
];

const MEASURE_OPTIONS: Array<{ id: ReaderMeasure; label: string; hint: string }> = [
  { id: 'narrow', label: 'Narrow', hint: '60ch line length' },
  { id: 'comfortable', label: 'Comfortable', hint: '72ch line length' },
  { id: 'wide', label: 'Wide', hint: 'Full column width' },
];

const FONT_SIZE_OPTIONS: Array<{ id: ReaderFontSize; label: string }> = [
  { id: 'sm', label: 'Compact' },
  { id: 'base', label: 'Standard' },
  { id: 'lg', label: 'Large' },
];

const NAV_ITEMS: Array<{ id: SettingsTab; label: string; Icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'gameplay', label: 'Gameplay', Icon: Sliders },
  { id: 'display', label: 'Map & Display', Icon: MapIcon },
  { id: 'reader', label: 'Reader', Icon: BookOpen },
  { id: 'modules', label: 'Modules & Mods', Icon: Package },
  { id: 'data', label: 'Controls & Data', Icon: Keyboard },
];

const MUSIC_MOOD_OPTIONS: Array<{ id: MusicMood; label: string }> = [
  { id: 'title', label: 'Title' },
  { id: 'peace', label: 'Peace' },
  { id: 'court', label: 'Court' },
  { id: 'war', label: 'War' },
  { id: 'crisis', label: 'Crisis' },
];

function formatFileSizeMb(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0.0 MB';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  initialTab = 'gameplay',
  onClose,
  uxPrefs,
  onUpdateUxPrefs,
  simSpeed,
  onChangeSimSpeed,
  mapStyle,
  onChangeMapStyle,
  activeLayers,
  onToggleLayer,
  hasOptionalModules,
  hasBaseline,
  showReturnToMenu,
  onOpenModManager,
  onOpenOptionalModules,
  onOpenMapExport,
  onOpenShortcuts,
  onOpenWiki,
  onSaveBaseline,
  onRewindBaseline,
  onReturnToMenu,
  onApplyPlaystyle,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const [pauseProfile, setPauseProfile] = useState<PlaystyleMode>(uxPrefs.preferredPlaystyle);
  const [confirmReset, setConfirmReset] = useState(false);
  const soundSettings = useSoundSettings();
  const nowPlayingTrack = useNowPlayingTrack();
  const soundtrackCount = useSoundtrackCount();
  const [uploadMood, setUploadMood] = useState<MusicMood>('peace');
  const [uploadedTracks, setUploadedTracksState] = useState<UploadedSoundtrackMeta[]>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isUploadingAudio, setIsUploadingAudio] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      setPauseProfile(uxPrefs.preferredPlaystyle);
      setConfirmReset(false);
      setUploadError(null);
    }
  }, [isOpen, initialTab, uxPrefs.preferredPlaystyle]);

  useEffect(() => {
    if (!isOpen || activeTab !== 'gameplay') return;
    let cancelled = false;
    void loadUploadedSoundtracks()
      .then((loaded) => {
        if (cancelled) return;
        setUploadedTracksState(loaded.map((entry) => entry.meta));
        setUploadedSoundtracks(loaded.map((entry) => entry.track));
      })
      .catch(() => {
        if (!cancelled) setUploadError('Could not read saved browser audio storage.');
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, activeTab]);

  const handleImportAudioFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;
    setUploadError(null);
    setIsUploadingAudio(true);
    try {
      let failed = 0;
      for (const file of files) {
        if (!file.type.startsWith('audio/') && !/\.(mp3|ogg|oga|wav|m4a|flac|aac|webm)$/i.test(file.name)) {
          failed++;
          continue;
        }
        await saveUploadedSoundtrack(file, uploadMood);
      }
      const loaded = await loadUploadedSoundtracks();
      setUploadedTracksState(loaded.map((entry) => entry.meta));
      setUploadedSoundtracks(loaded.map((entry) => entry.track));
      if (failed > 0) {
        setUploadError(`${failed} file${failed === 1 ? ' was' : 's were'} skipped (unsupported audio format).`);
      }
    } catch {
      setUploadError('Could not save audio file to browser storage.');
    } finally {
      setIsUploadingAudio(false);
    }
  };

  const handleChangeUploadedMood = async (id: string, mood: MusicMood) => {
    setUploadError(null);
    try {
      await updateUploadedSoundtrackMood(id, mood);
      const loaded = await loadUploadedSoundtracks();
      setUploadedTracksState(loaded.map((entry) => entry.meta));
      setUploadedSoundtracks(loaded.map((entry) => entry.track));
    } catch {
      setUploadError('Failed to update track mood.');
    }
  };

  const handleDeleteUploadedTrack = async (id: string) => {
    setUploadError(null);
    try {
      await deleteUploadedSoundtrack(id);
      const loaded = await loadUploadedSoundtracks();
      setUploadedTracksState(loaded.map((entry) => entry.meta));
      setUploadedSoundtracks(loaded.map((entry) => entry.track));
    } catch {
      setUploadError('Failed to remove track.');
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const activePauseRules: AutoPauseRules =
    pauseProfile === 'observer' ? uxPrefs.autoPauseObserver : uxPrefs.autoPauseRuler;

  const handleToggleAutoPause = (key: keyof AutoPauseRules) => {
    onUpdateUxPrefs((prev) => {
      const targetKey = pauseProfile === 'observer' ? 'autoPauseObserver' : 'autoPauseRuler';
      return {
        ...prev,
        [targetKey]: {
          ...prev[targetKey],
          [key]: !prev[targetKey][key],
        },
      };
    });
  };

  const handleResetPauseProfile = () => {
    onUpdateUxPrefs((prev) =>
      pauseProfile === 'observer'
        ? { ...prev, autoPauseObserver: { ...DEFAULT_AUTO_PAUSE_OBSERVER } }
        : { ...prev, autoPauseRuler: { ...DEFAULT_AUTO_PAUSE_RULER } }
    );
  };

  const handleResetAllPrefs = () => {
    onUpdateUxPrefs(() => ({
      ...DEFAULT_UX_PREFERENCES,
      onboardingCompleted: true,
      firstSteps: { ...DEFAULT_UX_PREFERENCES.firstSteps },
      autoPauseRuler: { ...DEFAULT_AUTO_PAUSE_RULER },
      autoPauseObserver: { ...DEFAULT_AUTO_PAUSE_OBSERVER },
    }));
    onChangeSimSpeed(1);
    setConfirmReset(false);
  };

  const previewMeasureClass =
    uxPrefs.readerMeasure === 'narrow'
      ? 'max-w-[46ch]'
      : uxPrefs.readerMeasure === 'wide'
      ? 'max-w-full'
      : 'max-w-[62ch]';
  const previewTextClass =
    uxPrefs.readerFontSize === 'sm'
      ? 'text-xs'
      : uxPrefs.readerFontSize === 'lg'
      ? 'text-base'
      : 'text-sm';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={onClose}
      className="fixed inset-0 z-[85] flex items-center justify-center bg-black/75 p-3 sm:p-5 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex h-[min(640px,88vh)] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-white/[0.12] bg-stone-950 text-stone-100 shadow-2xl"
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-white/[0.08] bg-stone-900/60 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <Sliders className="h-4 w-4 text-amber-400" />
            <h2
              id="settings-modal-title"
              className="font-cinzel text-base font-bold tracking-wide text-amber-100"
            >
              Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="rounded-md p-1.5 text-stone-400 transition-colors hover:bg-white/[0.06] hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body: Sidebar + Panel */}
        <div className="flex flex-1 min-h-0 flex-col sm:flex-row">
          {/* Category Nav */}
          <aside className="flex shrink-0 gap-1 overflow-x-auto border-b border-white/[0.08] bg-stone-950/90 p-2 sm:w-48 sm:flex-col sm:overflow-y-auto sm:border-b-0 sm:border-r sm:p-3">
            {NAV_ITEMS.map(({ id, label, Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-amber-600/18 text-amber-200 border border-amber-500/35'
                      : 'text-stone-400 border border-transparent hover:bg-white/[0.04] hover:text-stone-100'
                  }`}
                >
                  <Icon className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-amber-400' : 'text-stone-500'}`} />
                  <span>{label}</span>
                </button>
              );
            })}
          </aside>

          {/* Scrollable Settings Content */}
          <div className="flex-1 overflow-y-auto p-5 space-y-6">
            {activeTab === 'gameplay' && (
              <>
                <section className="space-y-3">
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-200/90">
                      Playstyle Profile
                    </h3>
                    <p className="mt-1 text-xs text-stone-400">
                      Sets your default auto-pause behavior and event filtering.
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    {([
                      {
                        id: 'ruler' as PlaystyleMode,
                        label: 'Ruler',
                        desc: 'Pauses for decisions, wars, and succession in your realm.',
                        Icon: Crown,
                      },
                      {
                        id: 'observer' as PlaystyleMode,
                        label: 'Observer',
                        desc: 'Uninterrupted world history where realms act autonomously.',
                        Icon: Eye,
                      },
                    ] as const).map(({ id, label, desc, Icon }) => {
                      const active = uxPrefs.preferredPlaystyle === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => {
                            onUpdateUxPrefs((p) => ({ ...p, preferredPlaystyle: id }));
                            setPauseProfile(id);
                            onApplyPlaystyle?.(id);
                          }}
                          className={`rounded-lg border p-3 text-left transition-colors cursor-pointer ${
                            active
                              ? 'border-amber-500/60 bg-amber-600/12 text-amber-100'
                              : 'border-white/[0.08] bg-stone-900/50 text-stone-300 hover:border-white/[0.18]'
                          }`}
                        >
                          <div className="flex items-center gap-2 text-xs font-semibold">
                            <Icon className={`h-3.5 w-3.5 ${active ? 'text-amber-400' : 'text-stone-400'}`} />
                            <span>{label}</span>
                          </div>
                          <p className="mt-1 text-[11px] leading-relaxed text-stone-400">{desc}</p>
                        </button>
                      );
                    })}
                  </div>
                </section>

                <section className="space-y-3 border-t border-white/[0.08] pt-5">
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-200/90">
                      Simulation Speed
                    </h3>
                    <p className="mt-1 text-xs text-stone-400">
                      0.5× advances day by day, 1× advances 1 month at a time, and 2×/4× run faster.
                    </p>
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {SIM_SPEED_OPTIONS.map((spd) => {
                      const active = simSpeed === spd;
                      return (
                        <button
                          key={spd}
                          type="button"
                          onClick={() => onChangeSimSpeed(spd)}
                          className={`rounded-lg border py-2 font-mono text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                            active
                              ? 'border-amber-500/60 bg-amber-600/20 text-amber-200'
                              : 'border-white/[0.08] bg-stone-900/60 text-stone-300 hover:border-white/[0.18]'
                          }`}
                        >
                          {spd}×
                        </button>
                      );
                    })}
                  </div>
                </section>

                <section className="space-y-3 border-t border-white/[0.08] pt-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-200/90">
                        Auto-Pause Rules
                      </h3>
                      <p className="mt-1 text-xs text-stone-400">
                        Choose which events automatically pause time.
                      </p>
                    </div>
                    <div className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-stone-900/70 p-0.5 text-[11px]">
                      {(['ruler', 'observer'] as const).map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setPauseProfile(p)}
                          className={`rounded-md px-2.5 py-1 capitalize transition-colors cursor-pointer ${
                            pauseProfile === p
                              ? 'bg-stone-800 text-amber-200 font-medium'
                              : 'text-stone-400 hover:text-stone-200'
                          }`}
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="divide-y divide-white/[0.06] rounded-lg border border-white/[0.08] bg-stone-900/40">
                    {AUTO_PAUSE_LABELS.map(({ key, label, hint }) => {
                      const enabled = activePauseRules[key];
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => handleToggleAutoPause(key)}
                          className="flex w-full items-center justify-between gap-4 px-3.5 py-2.5 text-left transition-colors hover:bg-white/[0.03] cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-stone-100">{label}</div>
                            <div className="text-[11px] text-stone-400">{hint}</div>
                          </div>
                          <span
                            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
                              enabled
                                ? 'border-amber-400/60 bg-amber-600/50'
                                : 'border-white/[0.12] bg-stone-800'
                            }`}
                          >
                            <span
                              className={`inline-block h-3.5 w-3.5 transform rounded-full bg-stone-100 transition-transform ${
                                enabled ? 'translate-x-4' : 'translate-x-1'
                              }`}
                            />
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleResetPauseProfile}
                      className="text-[11px] text-stone-400 hover:text-amber-200 transition-colors cursor-pointer"
                    >
                      Reset {pauseProfile} auto-pause defaults
                    </button>
                  </div>
                </section>

                <section className="space-y-3 border-t border-white/[0.08] pt-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-200/90">
                        <Volume2 className="h-3.5 w-3.5 text-amber-400" />
                        <span>Sound &amp; Ambience</span>
                      </h3>
                      <p className="mt-1 text-xs text-stone-400">
                        Synthesized 4-bus audio and streaming soundtrack. Off until enabled.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          { id: 'bell', label: 'Bell' },
                          { id: 'horn', label: 'Horn' },
                          { id: 'accord', label: 'Accord' },
                          { id: 'seal', label: 'Seal' },
                          { id: 'coin', label: 'Coin' },
                          { id: 'gavel', label: 'Gavel' },
                        ] as const
                      ).map(({ id, label }) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => {
                            if (!soundSettings.enabled) {
                              updateSoundSettings({ enabled: true });
                            }
                            playSfx(id, { force: true });
                          }}
                          className="rounded-md border border-white/[0.1] bg-stone-900/70 px-2 py-1 text-[11px] text-stone-300 hover:border-amber-500/45 hover:text-amber-200 transition-colors cursor-pointer"
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="divide-y divide-white/[0.06] rounded-lg border border-white/[0.08] bg-stone-900/40">
                    <button
                      type="button"
                      onClick={() => updateSoundSettings({ enabled: !soundSettings.enabled })}
                      className="flex w-full items-center justify-between gap-4 px-3.5 py-2.5 text-left transition-colors hover:bg-white/[0.03] cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-stone-100">Enable Audio</div>
                        <div className="text-[11px] text-stone-400">
                          Suspends automatically when muted or the tab is hidden
                        </div>
                      </div>
                      <span
                        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
                          soundSettings.enabled
                            ? 'border-amber-400/60 bg-amber-600/50'
                            : 'border-white/[0.12] bg-stone-800'
                        }`}
                      >
                        <span
                          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-stone-100 transition-transform ${
                            soundSettings.enabled ? 'translate-x-4' : 'translate-x-1'
                          }`}
                        />
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={!soundSettings.enabled}
                      onClick={() => updateSoundSettings({ ambience: !soundSettings.ambience })}
                      className={`flex w-full items-center justify-between gap-4 px-3.5 py-2.5 text-left transition-colors ${
                        soundSettings.enabled ? 'hover:bg-white/[0.03] cursor-pointer' : 'opacity-50 cursor-not-allowed'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-stone-100">Scene Ambience</div>
                        <div className="text-[11px] text-stone-400">
                          Hearth crackle, cabin wind, observatory ticks, or seasonal breeze
                        </div>
                      </div>
                      <span
                        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
                          soundSettings.ambience && soundSettings.enabled
                            ? 'border-amber-400/60 bg-amber-600/50'
                            : 'border-white/[0.12] bg-stone-800'
                        }`}
                      >
                        <span
                          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-stone-100 transition-transform ${
                            soundSettings.ambience && soundSettings.enabled ? 'translate-x-4' : 'translate-x-1'
                          }`}
                        />
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={!soundSettings.enabled}
                      onClick={() => updateSoundSettings({ music: !soundSettings.music })}
                      className={`flex w-full items-center justify-between gap-4 px-3.5 py-2.5 text-left transition-colors ${
                        soundSettings.enabled ? 'hover:bg-white/[0.03] cursor-pointer' : 'opacity-50 cursor-not-allowed'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs font-medium text-stone-100">
                          <Music className="h-3.5 w-3.5 text-amber-400/90" />
                          <span>Soundtrack Music</span>
                        </div>
                        <div className="text-[11px] text-stone-400">
                          {soundtrackCount > 0
                            ? `${soundtrackCount} track${soundtrackCount === 1 ? '' : 's'} · adaptive mood crossfades`
                            : 'Import local .mp3, .ogg, .m4a, or .wav files below to build your soundtrack'}
                        </div>
                      </div>
                      <span
                        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
                          soundSettings.music && soundSettings.enabled
                            ? 'border-amber-400/60 bg-amber-600/50'
                            : 'border-white/[0.12] bg-stone-800'
                        }`}
                      >
                        <span
                          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-stone-100 transition-transform ${
                            soundSettings.music && soundSettings.enabled ? 'translate-x-4' : 'translate-x-1'
                          }`}
                        />
                      </span>
                    </button>

                    <div className="space-y-2.5 px-3.5 py-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-stone-100">Import Audio Files</div>
                          <div className="text-[11px] text-stone-400">
                            Stored locally in this browser (IndexedDB). No code edits required.
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <select
                            aria-label="Mood for imported tracks"
                            value={uploadMood}
                            onChange={(e) => setUploadMood(e.target.value as MusicMood)}
                            className="rounded-md border border-white/[0.12] bg-stone-900 px-2 py-1 text-[11px] text-stone-200 focus:border-amber-500/60 focus:outline-none cursor-pointer"
                          >
                            {MUSIC_MOOD_OPTIONS.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.label}
                              </option>
                            ))}
                          </select>
                          <input
                            ref={fileInputRef}
                            type="file"
                            accept="audio/*,.mp3,.ogg,.oga,.wav,.m4a,.flac,.aac,.webm"
                            multiple
                            className="hidden"
                            onChange={(e) => void handleImportAudioFiles(e)}
                          />
                          <button
                            type="button"
                            disabled={isUploadingAudio}
                            onClick={() => fileInputRef.current?.click()}
                            className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-amber-500/45 bg-amber-600/18 px-2.5 py-1 text-[11px] font-medium text-amber-100 hover:bg-amber-600/28 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
                          >
                            <Upload className="h-3 w-3" />
                            <span>{isUploadingAudio ? 'Importing…' : 'Import Music'}</span>
                          </button>
                        </div>
                      </div>

                      {uploadError && (
                        <div className="rounded-md border border-rose-500/35 bg-rose-950/40 px-2.5 py-1.5 text-[11px] text-rose-200">
                          {uploadError}
                        </div>
                      )}

                      {uploadedTracks.length > 0 && (
                        <div className="divide-y divide-white/[0.06] rounded-md border border-white/[0.08] bg-stone-950/50">
                          {uploadedTracks.map((track) => {
                            const isCurrent = nowPlayingTrack?.id === track.id;
                            return (
                              <div
                                key={track.id}
                                className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px]"
                              >
                                <div className="flex min-w-0 items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => playMusicTrackById(track.id)}
                                    title={`Play ${track.title}`}
                                    aria-label={`Play ${track.title}`}
                                    className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded border transition-colors cursor-pointer ${
                                      isCurrent
                                        ? 'border-amber-400/60 bg-amber-600/25 text-amber-200'
                                        : 'border-white/[0.1] bg-stone-900 text-stone-300 hover:border-amber-500/45 hover:text-amber-200'
                                    }`}
                                  >
                                    <Play className="h-3 w-3" />
                                  </button>
                                  <div className="min-w-0">
                                    <div className={`truncate font-medium ${isCurrent ? 'text-amber-200' : 'text-stone-200'}`}>
                                      {track.title}
                                    </div>
                                    <div className="font-mono text-[10px] text-stone-500 tabular-nums">
                                      {formatFileSizeMb(track.size)}
                                    </div>
                                  </div>
                                </div>
                                <div className="flex shrink-0 items-center gap-1.5">
                                  <select
                                    aria-label={`Mood for ${track.title}`}
                                    value={track.mood}
                                    onChange={(e) =>
                                      void handleChangeUploadedMood(track.id, e.target.value as MusicMood)
                                    }
                                    className="rounded border border-white/[0.1] bg-stone-900 px-1.5 py-0.5 text-[10px] text-stone-200 focus:border-amber-500/60 focus:outline-none cursor-pointer"
                                  >
                                    {MUSIC_MOOD_OPTIONS.map((m) => (
                                      <option key={m.id} value={m.id}>
                                        {m.label}
                                      </option>
                                    ))}
                                  </select>
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteUploadedTrack(track.id)}
                                    title={`Remove ${track.title}`}
                                    aria-label={`Remove ${track.title}`}
                                    className="rounded border border-transparent p-1 text-stone-500 hover:border-rose-500/35 hover:bg-rose-950/40 hover:text-rose-200 transition-colors cursor-pointer"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {soundtrackCount > 0 && (
                      <div className="flex items-center justify-between gap-3 px-3.5 py-2 text-[11px]">
                        <span className="min-w-0 truncate text-stone-300">
                          {nowPlayingTrack ? (
                            <>
                              Now playing:{' '}
                              <span className="font-medium text-amber-200">{nowPlayingTrack.title}</span>
                              {nowPlayingTrack.composer ? ` — ${nowPlayingTrack.composer}` : ''}
                            </>
                          ) : (
                            <span className="text-stone-400">Ambient interlude</span>
                          )}
                        </span>
                        <button
                          type="button"
                          disabled={!soundSettings.enabled || !soundSettings.music}
                          onClick={() => skipMusicTrack()}
                          className="inline-flex shrink-0 items-center gap-1 rounded-md border border-white/[0.1] bg-stone-900/70 px-2 py-1 text-[11px] text-stone-200 hover:border-amber-500/45 hover:text-amber-200 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
                        >
                          <SkipForward className="h-3 w-3" />
                          <span>Skip</span>
                        </button>
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={!soundSettings.enabled}
                      onClick={() =>
                        updateSoundSettings({
                          muteStingsInFastForward: !soundSettings.muteStingsInFastForward,
                        })
                      }
                      className={`flex w-full items-center justify-between gap-4 px-3.5 py-2.5 text-left transition-colors ${
                        soundSettings.enabled ? 'hover:bg-white/[0.03] cursor-pointer' : 'opacity-50 cursor-not-allowed'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-stone-100">Silence Stings in Fast-Forward</div>
                        <div className="text-[11px] text-stone-400">
                          Suppresses horns and bells when running at 4× speed or faster
                        </div>
                      </div>
                      <span
                        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
                          soundSettings.muteStingsInFastForward && soundSettings.enabled
                            ? 'border-amber-400/60 bg-amber-600/50'
                            : 'border-white/[0.12] bg-stone-800'
                        }`}
                      >
                        <span
                          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-stone-100 transition-transform ${
                            soundSettings.muteStingsInFastForward && soundSettings.enabled
                              ? 'translate-x-4'
                              : 'translate-x-1'
                          }`}
                        />
                      </span>
                    </button>

                    {(
                      [
                        {
                          key: 'volume' as const,
                          label: 'Master Volume',
                          aria: 'Master sound volume',
                          value: soundSettings.volume,
                        },
                        {
                          key: 'ambienceVolume' as const,
                          label: 'Ambience',
                          aria: 'Ambience bus volume',
                          value: soundSettings.ambienceVolume,
                        },
                        {
                          key: 'musicVolume' as const,
                          label: 'Music',
                          aria: 'Soundtrack music bus volume',
                          value: soundSettings.musicVolume,
                        },
                        {
                          key: 'sfxVolume' as const,
                          label: 'UI Foley',
                          aria: 'UI foley bus volume',
                          value: soundSettings.sfxVolume,
                        },
                        {
                          key: 'eventsVolume' as const,
                          label: 'Event Stings',
                          aria: 'Event stings bus volume',
                          value: soundSettings.eventsVolume,
                        },
                      ] as const
                    ).map(({ key, label, aria, value }) => (
                      <div
                        key={key}
                        className={`flex items-center justify-between gap-4 px-3.5 py-2.5 ${
                          soundSettings.enabled ? '' : 'opacity-50'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-stone-100">{label}</div>
                        </div>
                        <div className="flex items-center gap-2.5">
                          <input
                            type="range"
                            min={0}
                            max={100}
                            disabled={!soundSettings.enabled}
                            value={Math.round(value * 100)}
                            onChange={(e) =>
                              updateSoundSettings({ [key]: Number(e.target.value) / 100 })
                            }
                            aria-label={aria}
                            className="w-28 accent-amber-500 cursor-pointer disabled:cursor-not-allowed"
                          />
                          <span className="w-9 text-right font-mono text-[11px] text-stone-300 tabular-nums">
                            {Math.round(value * 100)}%
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              </>
            )}

            {activeTab === 'display' && (
              <>
                <section className="space-y-3">
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-200/90">
                      Cartography Style
                    </h3>
                    <p className="mt-1 text-xs text-stone-400">
                      Visual rendering theme for the main atlas canvas.
                    </p>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {CARTOGRAPHY_STYLES.map(({ id, label, desc }) => {
                      const active = mapStyle === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => onChangeMapStyle(id)}
                          className={`rounded-lg border p-2.5 text-left transition-colors cursor-pointer ${
                            active
                              ? 'border-amber-500/60 bg-amber-600/15 text-amber-100'
                              : 'border-white/[0.08] bg-stone-900/50 text-stone-300 hover:border-white/[0.18]'
                          }`}
                        >
                          <div className="text-xs font-semibold">{label}</div>
                          <div className="mt-0.5 text-[11px] text-stone-400 leading-snug">{desc}</div>
                        </button>
                      );
                    })}
                  </div>
                </section>

                <section className="space-y-3 border-t border-white/[0.08] pt-5">
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-200/90">
                      Map Layers
                    </h3>
                    <p className="mt-1 text-xs text-stone-400">
                      Toggle which details are rendered on the atlas.
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {QUICK_LAYER_TOGGLES.map(({ id, label }) => {
                      const enabled = Boolean(activeLayers[id]);
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => onToggleLayer(id)}
                          className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs transition-colors cursor-pointer ${
                            enabled
                              ? 'border-amber-500/45 bg-amber-600/10 text-amber-100'
                              : 'border-white/[0.08] bg-stone-900/40 text-stone-400 hover:text-stone-200'
                          }`}
                        >
                          <span className="truncate">{label}</span>
                          <span className="font-mono text-[10px] uppercase shrink-0">
                            {enabled ? 'On' : 'Off'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>

                <section className="space-y-2 border-t border-white/[0.08] pt-5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-200/90">
                    Workspace Interface
                  </h3>
                  <div className="divide-y divide-white/[0.06] rounded-lg border border-white/[0.08] bg-stone-900/40">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateUxPrefs((p) => ({ ...p, outlinerPinned: !p.outlinerPinned }))
                      }
                      className="flex w-full items-center justify-between gap-4 px-3.5 py-2.5 text-left hover:bg-white/[0.03] cursor-pointer"
                    >
                      <div>
                        <div className="text-xs font-medium text-stone-100">Pin Map Outliner</div>
                        <div className="text-[11px] text-stone-400">
                          Keep quick realm &amp; event outliner open on the map (O).
                        </div>
                      </div>
                      <span className="font-mono text-[11px] text-amber-300">
                        {uxPrefs.outlinerPinned ? 'On' : 'Off'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateUxPrefs((p) => ({ ...p, checklistDismissed: !p.checklistDismissed }))
                      }
                      className="flex w-full items-center justify-between gap-4 px-3.5 py-2.5 text-left hover:bg-white/[0.03] cursor-pointer"
                    >
                      <div>
                        <div className="text-xs font-medium text-stone-100">First Steps Checklist</div>
                        <div className="text-[11px] text-stone-400">
                          Show the compact opening guidance card for new rulers.
                        </div>
                      </div>
                      <span className="font-mono text-[11px] text-amber-300">
                        {uxPrefs.checklistDismissed ? 'Hidden' : 'Shown'}
                      </span>
                    </button>
                  </div>
                </section>
              </>
            )}

            {activeTab === 'reader' && (
              <section className="space-y-5">
                <div className="space-y-3">
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-200/90">
                      Column Width
                    </h3>
                    <p className="mt-1 text-xs text-stone-400">
                      Adjusts line length in Chronicles, Sagas, and Compendium folios.
                    </p>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {MEASURE_OPTIONS.map(({ id, label, hint }) => {
                      const active = uxPrefs.readerMeasure === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => onUpdateUxPrefs((p) => ({ ...p, readerMeasure: id }))}
                          className={`rounded-lg border p-2.5 text-left transition-colors cursor-pointer ${
                            active
                              ? 'border-amber-500/60 bg-amber-600/15 text-amber-100'
                              : 'border-white/[0.08] bg-stone-900/50 text-stone-300 hover:border-white/[0.18]'
                          }`}
                        >
                          <div className="text-xs font-semibold">{label}</div>
                          <div className="mt-0.5 text-[11px] text-stone-400">{hint}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-3 border-t border-white/[0.08] pt-5">
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-200/90">
                      Text Size
                    </h3>
                    <p className="mt-1 text-xs text-stone-400">
                      Controls chronicle reading size across long-form views.
                    </p>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {FONT_SIZE_OPTIONS.map(({ id, label }) => {
                      const active = uxPrefs.readerFontSize === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => onUpdateUxPrefs((p) => ({ ...p, readerFontSize: id }))}
                          className={`rounded-lg border py-2 text-xs font-medium transition-colors cursor-pointer ${
                            active
                              ? 'border-amber-500/60 bg-amber-600/15 text-amber-100'
                              : 'border-white/[0.08] bg-stone-900/50 text-stone-300 hover:border-white/[0.18]'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="rounded-lg border border-white/[0.08] bg-stone-900/45 p-4">
                  <div className="mb-2 text-[10px] uppercase tracking-[0.2em] text-stone-500">
                    Preview
                  </div>
                  <p className={`${previewMeasureClass} ${previewTextClass} leading-relaxed text-stone-200 font-serif`}>
                    In the quiet winter before the charter wars, the high scribes tallied every granary, toll bridge, and banner oath across the realm, binding the living record into brass-clasped vellum.
                  </p>
                </div>
              </section>
            )}

            {activeTab === 'modules' && (
              <section className="space-y-3">
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-200/90">
                    Extensions &amp; Exports
                  </h3>
                  <p className="mt-1 text-xs text-stone-400">
                    Manage installed mods, optional simulation rules, and map exports.
                  </p>
                </div>

                <div className="divide-y divide-white/[0.06] rounded-lg border border-white/[0.08] bg-stone-900/40">
                  <div className="flex items-center justify-between gap-4 p-3.5">
                    <div className="flex items-start gap-3">
                      <Package className="mt-0.5 h-4 w-4 text-emerald-400 shrink-0" />
                      <div>
                        <div className="text-xs font-semibold text-stone-100">Mod Manager</div>
                        <div className="text-[11px] text-stone-400">
                          Load, toggle, or inspect custom mods and data patches.
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenModManager();
                      }}
                      className="rounded-lg border border-white/[0.12] bg-stone-800 px-3 py-1.5 text-xs font-medium text-stone-100 hover:bg-stone-700 cursor-pointer shrink-0"
                    >
                      Open
                    </button>
                  </div>

                  {hasOptionalModules && (
                    <div className="flex items-center justify-between gap-4 p-3.5">
                      <div className="flex items-start gap-3">
                        <Sliders className="mt-0.5 h-4 w-4 text-amber-400 shrink-0" />
                        <div>
                          <div className="text-xs font-semibold text-stone-100">
                            Optional World Modules
                          </div>
                          <div className="text-[11px] text-stone-400">
                            Enable or disable optional simulation layers for this world.
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenOptionalModules();
                        }}
                        className="rounded-lg border border-white/[0.12] bg-stone-800 px-3 py-1.5 text-xs font-medium text-stone-100 hover:bg-stone-700 cursor-pointer shrink-0"
                      >
                        Configure
                      </button>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-4 p-3.5">
                    <div className="flex items-start gap-3">
                      <ImageIcon className="mt-0.5 h-4 w-4 text-sky-400 shrink-0" />
                      <div>
                        <div className="text-xs font-semibold text-stone-100">Export Atlas Map</div>
                        <div className="text-[11px] text-stone-400">
                          Save the current map view as a high-resolution PNG or SVG.
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenMapExport();
                      }}
                      className="rounded-lg border border-white/[0.12] bg-stone-800 px-3 py-1.5 text-xs font-medium text-stone-100 hover:bg-stone-700 cursor-pointer shrink-0"
                    >
                      Export
                    </button>
                  </div>
                </div>
              </section>
            )}

            {activeTab === 'data' && (
              <section className="space-y-4">
                <div className="divide-y divide-white/[0.06] rounded-lg border border-white/[0.08] bg-stone-900/40">
                  <div className="flex items-center justify-between gap-4 p-3.5">
                    <div className="flex items-start gap-3">
                      <BookOpen className="mt-0.5 h-4 w-4 text-amber-400 shrink-0" />
                      <div>
                        <div className="text-xs font-semibold text-stone-100">
                          Atlas Wiki
                        </div>
                        <div className="text-[11px] text-stone-400">
                          Full searchable encyclopedia of mechanics, economy, warfare, and tools (F1).
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenWiki();
                      }}
                      className="rounded-lg border border-amber-500/40 bg-amber-600/15 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-600/25 cursor-pointer shrink-0"
                    >
                      Open
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-4 p-3.5">
                    <div className="flex items-start gap-3">
                      <Keyboard className="mt-0.5 h-4 w-4 text-stone-300 shrink-0" />
                      <div>
                        <div className="text-xs font-semibold text-stone-100">
                          Keyboard Shortcuts
                        </div>
                        <div className="text-[11px] text-stone-400">
                          View all map, timeline, and workspace hotkeys (?).
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenShortcuts();
                      }}
                      className="rounded-lg border border-white/[0.12] bg-stone-800 px-3 py-1.5 text-xs font-medium text-stone-100 hover:bg-stone-700 cursor-pointer shrink-0"
                    >
                      View
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-4 p-3.5">
                    <div className="flex items-start gap-3">
                      <Save className="mt-0.5 h-4 w-4 text-amber-400 shrink-0" />
                      <div>
                        <div className="text-xs font-semibold text-stone-100">
                          Day-1 Creation Baseline
                        </div>
                        <div className="text-[11px] text-stone-400">
                          Bookmark the current world state so you can rewind anytime.
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={onSaveBaseline}
                        className="rounded-lg border border-white/[0.12] bg-stone-800 px-3 py-1.5 text-xs font-medium text-stone-100 hover:bg-stone-700 cursor-pointer"
                      >
                        Save
                      </button>
                      {hasBaseline && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onRewindBaseline();
                          }}
                          className="rounded-lg border border-amber-500/40 bg-amber-600/15 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-600/25 cursor-pointer"
                        >
                          Rewind
                        </button>
                      )}
                    </div>
                  </div>

                  {showReturnToMenu && (
                    <div className="flex items-center justify-between gap-4 p-3.5">
                      <div className="flex items-start gap-3">
                        <Home className="mt-0.5 h-4 w-4 text-amber-300 shrink-0" />
                        <div>
                          <div className="text-xs font-semibold text-stone-100">Main Menu</div>
                          <div className="text-[11px] text-stone-400">
                            Pause the simulation and return to the title screen.
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onReturnToMenu();
                        }}
                        className="rounded-lg border border-amber-500/40 bg-amber-600/15 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-600/25 cursor-pointer shrink-0"
                      >
                        Return
                      </button>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-4 p-3.5">
                    <div className="flex items-start gap-3">
                      <RotateCcw className="mt-0.5 h-4 w-4 text-rose-400 shrink-0" />
                      <div>
                        <div className="text-xs font-semibold text-stone-100">
                          Reset Preferences
                        </div>
                        <div className="text-[11px] text-stone-400">
                          Restore auto-pause, reader, and interface settings to defaults.
                        </div>
                      </div>
                    </div>
                    {!confirmReset ? (
                      <button
                        type="button"
                        onClick={() => setConfirmReset(true)}
                        className="rounded-lg border border-rose-500/35 bg-rose-950/35 px-3 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-950/60 cursor-pointer shrink-0"
                      >
                        Reset
                      </button>
                    ) : (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setConfirmReset(false)}
                          className="rounded-lg border border-white/[0.1] bg-stone-900 px-2.5 py-1.5 text-xs text-stone-300 hover:bg-stone-800 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={handleResetAllPrefs}
                          className="rounded-lg bg-rose-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-600 cursor-pointer"
                        >
                          Confirm
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
