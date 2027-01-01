import React, { useEffect, useState } from 'react';
import {
  Play,
  Crown,
  Sparkles,
  Eye,
  Hammer,
  FolderOpen,
  Settings,
  Package,
  Keyboard,
  RefreshCw,
  Copy,
  Check,
  Sliders,
  Map as MapIcon,
  BookOpen,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { CartographyStyle, WorldState } from '../types/world';
import { listSaveSlotsAsync, SaveSlotMeta } from '../engine/storageManager';
import {
  getLandingBackdropSpec,
  getNextLandingBackdropId,
  LandingBackdropId,
  pickRandomLandingBackdropId,
} from './LandingBackdrops';
import {
  playSfx,
  setAmbientScene,
  toggleSoundEnabled,
  useSoundSettings,
} from '../utils/soundEngine';

const STYLE_LABELS: Record<CartographyStyle, string> = {
  atlas: 'Atlas',
  parchment: 'Parchment',
  vintage: 'Vintage',
  ink: 'Ink',
  hand_drawn: 'Hand-Drawn',
  relief: 'Relief',
};

function formatSavedRelative(iso: string): string {
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return '';
    return dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  } catch {
    return '';
  }
}

export interface LandingScreenProps {
  visible: boolean;
  world: WorldState;
  mapStyle: CartographyStyle;
  hasOptionalModules: boolean;
  onContinueLatestSave: (slot: SaveSlotMeta) => void;
  onPlayAsRuler: () => void;
  onObserveWorld: () => void;
  onOpenWorldBuilder: () => void;
  onOpenNewWorld: () => void;
  onOpenLoadGame: () => void;
  onOpenSettings: (initialTab?: 'gameplay' | 'display' | 'reader' | 'modules' | 'data') => void;
  onOpenMods: () => void;
  onOpenShortcuts: () => void;
  onOpenWiki: () => void;
  onRerollSeed: () => void;
  onCopySeed: () => void;
  perfProfile?: 'full' | 'legacy';
  onTogglePerfProfile?: () => void;
}

export const LandingScreen: React.FC<LandingScreenProps> = ({
  visible,
  world,
  mapStyle,
  hasOptionalModules,
  onContinueLatestSave,
  onPlayAsRuler,
  onObserveWorld,
  onOpenWorldBuilder,
  onOpenNewWorld,
  onOpenLoadGame,
  onOpenSettings,
  onOpenMods,
  onOpenShortcuts,
  onOpenWiki,
  onRerollSeed,
  onCopySeed,
  perfProfile,
  onTogglePerfProfile,
}) => {
  const [latestSave, setLatestSave] = useState<SaveSlotMeta | null>(null);
  const [backdropFailed, setBackdropFailed] = useState(false);
  const [backdropAttempt, setBackdropAttempt] = useState(0);
  const [copied, setCopied] = useState(false);
  const [backdropId, setBackdropId] = useState<LandingBackdropId>(() =>
    pickRandomLandingBackdropId()
  );
  const prevVisibleRef = React.useRef(visible);

  useEffect(() => {
    const justOpened = visible && !prevVisibleRef.current;
    prevVisibleRef.current = visible;
    if (justOpened) {
      setBackdropId((prev) => pickRandomLandingBackdropId(prev));
      setBackdropFailed(false);
      setBackdropAttempt(0);
    }
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    void listSaveSlotsAsync().then((slots) => {
      if (!active) return;
      setLatestSave(slots[0] || null);
    });
    return () => {
      active = false;
    };
  }, [visible]);

  const soundSettings = useSoundSettings();

  useEffect(() => {
    if (!visible) return;
    setAmbientScene(getLandingBackdropSpec(backdropId).ambientScene);
  }, [visible, backdropId]);

  const activeBackdrop = getLandingBackdropSpec(backdropId);

  const handleCycleBackdrop = () => {
    setBackdropId((prev) => getNextLandingBackdropId(prev));
    setBackdropFailed(false);
    setBackdropAttempt(0);
    playSfx('click');
  };

  const handleBackdropError = () => {
    if (backdropAttempt >= 2) {
      setBackdropFailed(true);
      return;
    }
    const delay = backdropAttempt === 0 ? 800 : 2200;
    window.setTimeout(() => {
      setBackdropAttempt((n) => n + 1);
    }, delay);
  };

  if (!visible) return null;

  const worldName = world.settings?.name || world.realms?.[0]?.name || 'Unnamed World';
  const seedStr = String(world.settings?.seed ?? '');
  const realmCount = world.realms?.length || 0;
  const burgCount = world.burgs?.length || 0;
  const activeWarCount = world.activeWars?.length || 0;
  const playerRealm = world.playerRealmId
    ? world.realms?.find((r) => r.id === world.playerRealmId)
    : undefined;

  const handleCopy = () => {
    onCopySeed();
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="RealmSmith Main Menu"
      className="fixed inset-0 z-[60] flex flex-col justify-between overflow-y-auto bg-[#090807] text-stone-100 select-none"
    >
      {/* Atmospheric Full-Bleed Backdrop with Pixel-Locked Live Candlelight Loop */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_74%_48%,rgba(138,90,38,0.28),rgba(24,19,14,0.95)_62%,#090807_100%)]" />
        {!backdropFailed && (
          <div
            className="absolute right-0 top-1/2 -translate-y-1/2"
            style={{
              width: 'max(100vw, 177.7778vh)',
              height: 'max(100vh, 56.25vw)',
            }}
          >
            <img
              key={`${activeBackdrop.id}-${backdropAttempt}`}
              src={
                backdropAttempt === 0 || activeBackdrop.src.startsWith('data:')
                  ? activeBackdrop.src
                  : `${activeBackdrop.src}?retry=${backdropAttempt}`
              }
              alt=""
              loading="eager"
              decoding="async"
              fetchPriority="high"
              referrerPolicy="no-referrer"
              onError={handleBackdropError}
              className="h-full w-full object-fill opacity-95"
              draggable={false}
            />
            {activeBackdrop.renderOverlay()}
          </div>
        )}
        {/* Directional editorial scrim for crisp left-rail contrast while showcasing the map */}
        <div className="absolute inset-0 bg-gradient-to-r from-[#090807]/95 via-[#090807]/58 to-[#090807]/12" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#090807]/85 via-transparent to-[#090807]/45" />
      </div>

      {/* Main Content Grid */}
      <div className="relative z-10 flex flex-1 flex-col justify-between px-7 py-8 sm:px-14 sm:py-12 lg:px-20 lg:py-14">
        {/* Top subtle crest / wordmark spacer */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img
              src="/realmsmith-logo.png?v=2"
              alt="RealmSmith"
              decoding="async"
              referrerPolicy="no-referrer"
              className="h-9 w-9 sm:h-11 sm:w-11 object-contain drop-shadow-[0_6px_18px_rgba(0,0,0,0.85)]"
              draggable={false}
            />
            <span className="font-cinzel text-xs uppercase tracking-[0.28em] text-amber-200/75">
              Grand Strategy &amp; World Chronicle
            </span>
          </div>

          <button
            type="button"
            onClick={() => onOpenSettings('gameplay')}
            className="inline-flex items-center gap-2 rounded-lg border border-white/[0.12] bg-stone-950/65 px-3.5 py-2 text-xs font-medium text-stone-200 backdrop-blur-md transition-colors hover:border-amber-400/50 hover:bg-stone-900/85 hover:text-amber-100 cursor-pointer"
          >
            <Settings className="h-3.5 w-3.5 text-amber-400" />
            <span>Settings</span>
          </button>
        </div>

        {/* Center / Lower Split: Left Chronicle Menu Stack · Right Prepared World Card */}
        <div className="my-auto flex flex-col gap-10 py-8 lg:flex-row lg:items-end lg:justify-between">
          {/* Left Navigation Column */}
          <div className="w-full max-w-[340px] space-y-6">
            <div className="space-y-3">
              <h1 className="font-cinzel text-4xl sm:text-5xl font-bold leading-[1.06] tracking-[0.04em] text-amber-100 drop-shadow-[0_8px_28px_rgba(0,0,0,0.9)]">
                RealmSmith
              </h1>
              <div className="h-px w-28 bg-gradient-to-r from-amber-500/70 via-amber-400/30 to-transparent" />
            </div>

            <nav className="flex flex-col gap-2" aria-label="Main Menu">
              {/* Primary Action: Continue Latest Save OR Start Reign */}
              {latestSave ? (
                <button
                  type="button"
                  onClick={() => onContinueLatestSave(latestSave)}
                  className="group flex w-full items-center justify-between gap-3 rounded-lg border border-amber-500/50 bg-gradient-to-r from-amber-700/35 via-amber-800/20 to-stone-950/70 px-4 py-3 text-left backdrop-blur-md transition-all hover:border-amber-400/80 hover:from-amber-600/45 hover:to-stone-900/80 cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Play className="h-4 w-4 text-amber-300 shrink-0 transition-transform group-hover:translate-x-0.5" />
                    <div className="min-w-0">
                      <div className="font-cinzel text-sm font-semibold tracking-wide text-amber-100">
                        Continue
                      </div>
                      <div className="truncate text-[11px] text-amber-200/75 font-mono tabular-nums">
                        {latestSave.worldName} · {latestSave.currentYear} AC
                        {formatSavedRelative(latestSave.savedAt) ? ` · ${formatSavedRelative(latestSave.savedAt)}` : ''}
                      </div>
                    </div>
                  </div>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onPlayAsRuler}
                  className="group flex w-full items-center justify-between gap-3 rounded-lg border border-amber-500/50 bg-gradient-to-r from-amber-700/35 via-amber-800/20 to-stone-950/70 px-4 py-3 text-left backdrop-blur-md transition-all hover:border-amber-400/80 hover:from-amber-600/45 hover:to-stone-900/80 cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Crown className="h-4 w-4 text-amber-300 shrink-0" />
                    <div className="min-w-0">
                      <div className="font-cinzel text-sm font-semibold tracking-wide text-amber-100">
                        {playerRealm ? `Resume ${playerRealm.name}` : 'Start Reign'}
                      </div>
                      <div className="truncate text-[11px] text-amber-200/75">
                        {playerRealm
                          ? 'Return to your ruling seat'
                          : `Choose a realm in ${worldName}`}
                      </div>
                    </div>
                  </div>
                </button>
              )}

              {/* Standard Campaign / Entry Modes */}
              <button
                type="button"
                onClick={onOpenNewWorld}
                className="flex w-full items-center gap-3 rounded-lg border border-white/[0.08] bg-stone-950/60 px-4 py-2.5 text-left text-sm text-stone-100 backdrop-blur-md transition-colors hover:border-white/[0.2] hover:bg-stone-900/80 cursor-pointer"
              >
                <Sparkles className="h-4 w-4 text-amber-400 shrink-0" />
                <span className="font-cinzel tracking-wide">New World</span>
              </button>

              {latestSave && (
                <button
                  type="button"
                  onClick={onPlayAsRuler}
                  className="flex w-full items-center gap-3 rounded-lg border border-white/[0.08] bg-stone-950/60 px-4 py-2.5 text-left text-sm text-stone-100 backdrop-blur-md transition-colors hover:border-white/[0.2] hover:bg-stone-900/80 cursor-pointer"
                >
                  <Crown className="h-4 w-4 text-amber-300 shrink-0" />
                  <span className="font-cinzel tracking-wide">Play as Ruler</span>
                </button>
              )}

              <button
                type="button"
                onClick={onObserveWorld}
                className="flex w-full items-center gap-3 rounded-lg border border-white/[0.08] bg-stone-950/60 px-4 py-2.5 text-left text-sm text-stone-200 backdrop-blur-md transition-colors hover:border-white/[0.2] hover:bg-stone-900/80 cursor-pointer"
              >
                <Eye className="h-4 w-4 text-stone-300 shrink-0" />
                <span className="font-cinzel tracking-wide">Observe World</span>
              </button>

              <button
                type="button"
                onClick={onOpenWorldBuilder}
                className="flex w-full items-center gap-3 rounded-lg border border-white/[0.08] bg-stone-950/60 px-4 py-2.5 text-left text-sm text-stone-200 backdrop-blur-md transition-colors hover:border-white/[0.2] hover:bg-stone-900/80 cursor-pointer"
              >
                <Hammer className="h-4 w-4 text-stone-300 shrink-0" />
                <span className="font-cinzel tracking-wide">World Builder</span>
              </button>

              <button
                type="button"
                onClick={onOpenLoadGame}
                className="flex w-full items-center gap-3 rounded-lg border border-white/[0.08] bg-stone-950/60 px-4 py-2.5 text-left text-sm text-stone-200 backdrop-blur-md transition-colors hover:border-white/[0.2] hover:bg-stone-900/80 cursor-pointer"
              >
                <FolderOpen className="h-4 w-4 text-stone-300 shrink-0" />
                <span className="font-cinzel tracking-wide">Load Game</span>
              </button>
            </nav>

            {/* Secondary Utility Row */}
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-white/[0.1] pt-4 text-xs text-stone-300">
              <button
                type="button"
                onClick={onOpenWiki}
                className="inline-flex items-center gap-1.5 transition-colors hover:text-amber-200 cursor-pointer"
              >
                <BookOpen className="h-3.5 w-3.5 text-amber-400/80" />
                <span>Wiki</span>
              </button>
              <button
                type="button"
                onClick={onOpenMods}
                className="inline-flex items-center gap-1.5 transition-colors hover:text-amber-200 cursor-pointer"
              >
                <Package className="h-3.5 w-3.5 text-stone-400" />
                <span>Mods</span>
              </button>
              {hasOptionalModules && (
                <button
                  type="button"
                  onClick={() => onOpenSettings('modules')}
                  className="inline-flex items-center gap-1.5 transition-colors hover:text-amber-200 cursor-pointer"
                >
                  <Sliders className="h-3.5 w-3.5 text-stone-400" />
                  <span>Modules</span>
                </button>
              )}
              <button
                type="button"
                onClick={onOpenShortcuts}
                className="inline-flex items-center gap-1.5 transition-colors hover:text-amber-200 cursor-pointer"
              >
                <Keyboard className="h-3.5 w-3.5 text-stone-400" />
                <span>Controls</span>
              </button>
            </div>
          </div>

          {/* Right Bottom Prepared World Summary Card */}
          <div className="w-full max-w-[360px] rounded-xl border border-white/[0.1] bg-stone-950/75 p-4 backdrop-blur-md">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[10px] uppercase tracking-[0.22em] text-stone-400">
                  Prepared World
                </div>
                <div className="mt-0.5 truncate font-cinzel text-lg font-semibold text-amber-100">
                  {worldName}
                </div>
              </div>
              <button
                type="button"
                onClick={onRerollSeed}
                title="Generate a random world seed"
                className="rounded-md border border-white/[0.1] bg-stone-900/80 p-1.5 text-stone-300 transition-colors hover:border-amber-400/50 hover:text-amber-200 cursor-pointer shrink-0"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="mt-3 grid grid-cols-4 gap-2 border-y border-white/[0.08] py-2.5 text-center">
              <div>
                <div className="text-[10px] uppercase tracking-wider text-stone-400">Year</div>
                <div className="mt-0.5 font-mono text-xs font-semibold text-stone-100 tabular-nums">
                  {world.currentYear}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-stone-400">Realms</div>
                <div className="mt-0.5 font-mono text-xs font-semibold text-stone-100 tabular-nums">
                  {realmCount}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-stone-400">Towns</div>
                <div className="mt-0.5 font-mono text-xs font-semibold text-stone-100 tabular-nums">
                  {burgCount}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-stone-400">Wars</div>
                <div className="mt-0.5 font-mono text-xs font-semibold text-stone-100 tabular-nums">
                  {activeWarCount}
                </div>
              </div>
            </div>

            <div className="mt-3 flex items-center justify-between gap-2 text-[11px] text-stone-400">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex min-w-0 items-center gap-1.5 font-mono text-stone-300 transition-colors hover:text-amber-200 cursor-pointer"
                title="Copy world seed"
              >
                {copied ? (
                  <Check className="h-3 w-3 text-emerald-400 shrink-0" />
                ) : (
                  <Copy className="h-3 w-3 text-stone-500 shrink-0" />
                )}
                <span className="truncate">{seedStr}</span>
              </button>

              <button
                type="button"
                onClick={() => onOpenSettings('display')}
                className="inline-flex items-center gap-1.5 text-stone-300 transition-colors hover:text-amber-200 cursor-pointer shrink-0"
                title="Change map style and display options"
              >
                <MapIcon className="h-3 w-3 text-amber-400/80" />
                <span>{STYLE_LABELS[mapStyle] || 'Atlas'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Bottom Quiet Hint Line */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-500">
          <span>
            {world.settings?.template || 'Continents'} · Deterministic pre-history complete
          </span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => onTogglePerfProfile?.()}
              aria-pressed={perfProfile === 'legacy'}
              title="Potato Mode — disables blur, shadows and decorative animation for older computers"
              className="inline-flex items-center gap-1.5 text-stone-400 transition-colors hover:text-amber-200 cursor-pointer"
            >
              <Sliders className={`h-3.5 w-3.5 ${perfProfile === 'legacy' ? 'text-amber-300' : ''}`} />
              <span>{perfProfile === 'legacy' ? 'Potato Mode' : 'Full Effects'}</span>
            </button>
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
                  : 'Enable subtle scene ambience & UI sounds (off by default)'
              }
              className="inline-flex items-center gap-1.5 text-stone-400 transition-colors hover:text-amber-200 cursor-pointer"
            >
              {soundSettings.enabled ? (
                <Volume2 className="h-3.5 w-3.5 text-amber-300" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" />
              )}
              <span>{soundSettings.enabled ? 'Sound' : 'Muted'}</span>
            </button>
            <button
              type="button"
              onClick={handleCycleBackdrop}
              title="Switch title screen scene"
              className="inline-flex items-center gap-1.5 text-stone-400 transition-colors hover:text-amber-200 cursor-pointer"
            >
              <RefreshCw className="h-3 w-3" />
              <span>{activeBackdrop.label}</span>
            </button>
            <span>
              Press <kbd className="font-mono text-stone-300">?</kbd> anytime for keyboard controls
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
