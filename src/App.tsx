import React, { useState, useEffect, useMemo, useCallback, useRef, startTransition, lazy, Suspense, Component, ErrorInfo, ReactNode } from 'react';
import { ensureWorldUniqueIds } from './utils/uniqueId';
import {
  Crown,
  Shield,
  Castle,
  MapPin,
  Users,
  History,
  Play,
  Coins,
  Swords,
  AlertTriangle,
  RefreshCw,
  Compass,
  Crosshair,
  BookOpen,
  Search,
  Mountain,
  Feather,
  Save,
  X,
  Image as ImageIcon,
  Package,
  Hammer,
  RotateCcw,
  ChevronDown,
  Sliders,
  Table2,
  Globe2,
  Inbox,
  Keyboard,
  Pin,
  ArrowLeft,
  Settings,
  Home,
} from 'lucide-react';
import { isElectronDesktop } from './utils/runtimeEnv';
import {
  WorldState,
  Burg,
  Character,
  Realm,
  County,
  HistoricalEvent,
  TradeRoute,
  TraderCaravan,
  Army,
  Season,
  WeatherEvent,
  TerrainSimConfig,
  CartographyStyle,
  WorldTemplate,
  Point2D,
  MapPin as WorldMapPin,
  BorderKind,
  RouteClassification,
} from './types/world';
import {
  computeSeasonalState,
  generateSeasonalWeather,
  generateSpontaneousAnomaly,
  recordWeatherAndTriggerDrift,
} from './engine/weatherSimulation';
import {
  generateWorld,
  generateWorldWithWarmupProgress,
  runPreHistoryWarmupAsync,
  WarmupProgress,
  generateWorldSeedFromNamingEngine,
  paintOnWorld,
  captureBrushSnapshot,
  restoreBrushSnapshot,
  resetAllBrushEdits,
  resynthesizeWorldFromSculptedTerrain,
  resimulateWorldEnvironment,
  autoPopulateCurrentTerrain,
  placeCustomBurg,
  addCustomRiver,
  renameCustomRiver,
  deleteCustomRiver,
  upsertMapPin,
  deleteMapPin,
  BrushSnapshot,
} from './engine/worldGenerator';
import { advanceTimeline, advanceTimelineMonths } from './engine/timelineSimulation';
import { ArmyCommandEngine } from './engine/v17GrandStrategyEngine';
import { generateProceduralInitialEraName } from './engine/narrativeCompendiumEngine';
import { getArmyPositionAtProgress } from './engine/armyPathfinding';
import type { SelectionFocus } from './engine/territorySelection';
import { cloneWorldState } from './utils/cloneWorldState';
import { MapCanvas, MapCanvasHandle, MapLayer, type ReferenceImageOverlay } from './components/MapCanvas';
import { FloatingToolbar } from './components/FloatingToolbar';
import { CourtDossier } from './components/CourtDossier';
import { AdaptivePanel } from './components/AdaptivePanel';
import { ActionsRail } from './components/ActionsRail';
import { executeCommand } from './engine/control/commandBus';
import { FeudalDomainPanel } from './components/FeudalDomainPanel';
import { FlowEconomyPanels } from './components/FlowEconomyPanels';
import { V17GrandStrategyPanels } from './components/V17GrandStrategyPanels';
import { TimelineBar } from './components/TimelineBar';
import { CommandPalette } from './components/CommandPalette';
import { SaveLoadModal } from './components/SaveLoadModal';
import { ChroniclesView } from './components/ChroniclesView';
import { CulturesAndReligionsView } from './components/CulturesAndReligionsView';
import { SagaWeaver, GeneratedSagaPayload } from './components/SagaWeaver';
import { AtlasLoadingOverlay } from './components/AtlasLoadingOverlay';
import { RichTooltip } from './components/ux/RichTooltip';
import { InboxDrawer, WorldOutliner } from './components/ux/InboxDrawer';
import { OnboardingPrompt, FirstStepsChecklist } from './components/ux/OnboardingPrompt';
import { MapQuickActionBar } from './components/ux/MapQuickActionBar';
import { KeyboardShortcutsModal } from './components/ux/KeyboardShortcutsModal';
import {
  buildInboxItems,
  detectAutoPauseTrigger,
  InboxItem,
  resolveBurgForHoldingId,
} from './components/ux/eventInbox';
import {
  loadUxPreferences,
  saveUxPreferences,
  UxPreferences,
  AutoPauseRules,
  PlaystyleMode,
} from './utils/uxPreferences';

import { lazyWithRetry } from './utils/lazyWithRetry';
import { CompendiumModal } from './components/CompendiumModal';

const WorldLedgerModal = lazyWithRetry(
  () => import('./components/WorldLedgerModal').then((m) => ({ default: m.WorldLedgerModal })),
  'World Ledger'
);
const HouseDynastyModal = lazyWithRetry(
  () => import('./components/HouseDynastyModal').then((m) => ({ default: m.HouseDynastyModal })),
  'Dynasty Tree'
);
const MapExportModal = lazyWithRetry(
  () => import('./components/builder/MapExportModal').then((m) => ({ default: m.MapExportModal })),
  'Map Exporter'
);
const ModManagerModal = lazyWithRetry(
  () => import('./components/modding/ModManagerModal').then((m) => ({ default: m.ModManagerModal })),
  'Mod Manager'
);
const OptionalModuleSettingsModal = lazyWithRetry(
  () => import('./components/OptionalModuleSettingsModal').then((m) => ({ default: m.OptionalModuleSettingsModal })),
  'Optional Modules'
);
import { getInstalledOptionalPlugins } from './engine/optionalModules/pluginHost';
import {
  saveBaselineSlot,
  hasBaselineSlot,
  loadBaselineSlot,
  loadFromSlotAsync,
  SaveSlotMeta,
} from './engine/storageManager';
import { LandingScreen } from './components/LandingScreen';
import { SettingsModal, SettingsTab } from './components/SettingsModal';
import { WikiModal } from './components/WikiModal';
import {
  computeRegionalPitchTint,
  computeWorldPan,
  hydrateUploadedSoundtracks,
  playSfx,
  setAmbientScene,
  setAudioRuntimeState,
  setMusicMood,
  type MusicMood,
} from './utils/soundEngine';
import type { WikiActionKind } from './data/wikiArticles';
import { reconcileFeudalHierarchy, recalculateFeudalDemesne } from './engine/feudalEngine';
import { ensureEconomy } from './engine/economyEngine';
import { seedVanillaModRegistries } from './engine/modSystem/vanillaBootstrap';
import { loadInstalledMods, applyAndValidateMods } from './engine/modSystem/modLoader';
import { registerCustomStampBrushes, preloadAllAtlasBrushes } from './engine/reliefAtlas';
import {
  resolvePlayerRealm,
  upsertLoreEntity,
  deleteLoreEntity,
  updateRealm,
  updateCounty,
  updateBurg,
  updateHouse,
  updateCharacter,
  renameMapPin,
  addCustomBorderEdge,
  deleteCustomBorderEdge,
  clearAllCustomBorders,
  addCustomTradeRoute,
  deleteTradeRoute,
  regenerateWorldTradeRoutes,
  randomizeAllWorldHeraldry,
} from './engine/worldEditor';
import { HeraldryStudioModal, HeraldryEditTarget } from './components/builder/HeraldryStudioModal';
import { initHeraldryCatalog } from './utils/heraldryCatalog';
import { ReligionBuilderModal } from './components/builder/ReligionBuilderModal';
import { NewWorldModal } from './components/builder/NewWorldModal';
import { BuilderPalette } from './components/builder/BuilderPalette';
import { RoyalBudgetModal } from './components/RoyalBudgetModal';
import { ChronicleEventModal } from './components/ChronicleEventModal';
import { WorldEventModal } from './components/WorldEventModal';
import { AssumeLeadershipModal } from './components/AssumeLeadershipModal';
import { HeraldryShield } from './components/HeraldryShield';
import { getRealmSovereignRank } from './engine/fantasyTables';
import { formatCharacterDisplayName } from './engine/personalityEngine';
import {
  autoResolveForeignOrObserverEvents,
  pickAIStrategicEventChoice,
  resolveWorldEventChoice,
} from './engine/naturalEventsEngine';
import { sanitizeHouseName } from './engine/namingEngine';

// Seed Vanilla Core registries before initial world generation runs
seedVanillaModRegistries();

const ALLOWED_TEMPLATES: WorldTemplate[] = [
  'Continents',
  'Volcano',
  'High Island',
  'Low Island',
  'Archipelago',
  'Atoll',
  'Mediterranean',
  'Peninsula',
  'Isthmus',
  'Pangaea',
  'Inland Sea',
  'Shattered Realm',
];

function computeWeatherEconomyMod(weather: WeatherEvent): NonNullable<WorldState['activeWeatherMod']> {
  switch (weather.type) {
    case 'Sea Pack Ice':
      return {
        harvestMult: 0.72,
        livestockMult: 0.78,
        tradeFlowMult: 0.65,
        summary: 'Pack ice seals harbors and curbs coastal supply.',
      };
    case 'Alpine Whiteout':
      return {
        harvestMult: 0.65,
        livestockMult: 0.72,
        tradeFlowMult: 0.58,
        summary: 'Sub-zero tempests freeze fields and stall mountain passes.',
      };
    case 'Heavy Blizzard':
      return {
        harvestMult: 0.75,
        livestockMult: 0.80,
        tradeFlowMult: 0.68,
        summary: 'Deep snowdrifts block high roads and strain winter stores.',
      };
    case 'Scorching Heatwave':
      return {
        harvestMult: 0.68,
        livestockMult: 0.74,
        tradeFlowMult: 0.86,
        summary: 'Solstice drought parches grainfields and pastures.',
      };
    case 'Spring Thaw & Deluge':
      return {
        harvestMult: 1.08,
        livestockMult: 1.02,
        tradeFlowMult: 1.12,
        summary: 'Alluvial snowmelt enriches plains and speeds river barges.',
      };
    case 'Autumn Gale & Tempest':
      return {
        harvestMult: 0.92,
        livestockMult: 0.95,
        tradeFlowMult: 0.82,
        summary: 'Equinoctial gales buffet sea lanes and slow coastal convoys.',
      };
    default:
      return {
        harvestMult: 1.12,
        livestockMult: 1.08,
        tradeFlowMult: 1.14,
        summary: 'Clear seasonal skies sustain bountiful harvests and brisk trade.',
      };
  }
}

// ============================================================================
// 1. REACT ERROR BOUNDARY COMPONENT
// ============================================================================

interface ErrorBoundaryProps {
  children: ReactNode;
  onResume?: () => void;
  onReloadSameSeed?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error?: Error;
}

class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('RealmSmith Uncaught Exception:', error, errorInfo);
  }

  handleResume = () => {
    this.setState({ hasError: false, error: undefined });
    if (this.props.onResume) this.props.onResume();
  };

  handleReloadSameSeed = () => {
    this.setState({ hasError: false, error: undefined });
    if (this.props.onReloadSameSeed) this.props.onReloadSameSeed();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-screen w-screen flex-col items-center justify-center bg-stone-950 p-6 text-stone-100">
          <div className="max-w-md rounded-2xl border border-red-900/60 bg-stone-900/95 p-8 text-center shadow-2xl backdrop-blur-xl">
            <AlertTriangle className="mx-auto mb-4 h-12 w-12 text-amber-500" />
            <h2 className="mb-2 font-serif text-2xl font-bold tracking-wide text-amber-400">
              Simulation Paused
            </h2>
            <p className="mb-6 text-sm leading-relaxed text-stone-400">
              A temporal anomaly interrupted the simulation. Your current map and seed are preserved:
            </p>
            <div className="mb-6 max-h-32 overflow-y-auto rounded-lg bg-black/60 p-3 text-left font-mono text-xs text-red-400 border border-red-950">
              {this.state.error?.message || 'Unknown runtime exception'}
            </div>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5">
              <button
                onClick={this.handleResume}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-amber-600 px-5 py-2.5 font-medium text-white shadow-lg transition-all hover:bg-amber-500 active:scale-95 cursor-pointer"
              >
                <Play className="h-4 w-4" />
                Resume Current Map
              </button>
              <button
                onClick={this.handleReloadSameSeed}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-stone-800 border border-stone-700 px-5 py-2.5 font-medium text-stone-200 transition-all hover:bg-stone-700 cursor-pointer"
              >
                <RefreshCw className="h-4 w-4" />
                Reload Same Seed
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const DEFAULT_SETTINGS = {
  seed: 'realmsmith-v17-genesis',
  year: 1042,
  eraName: generateProceduralInitialEraName('realmsmith-v17-genesis'),
  loreTheme: 'gritty-medieval' as const,
  template: 'Continents' as const,
  climateTemplate: 'Temperate Hearth' as const,
  realmCount: 10,
  duchiesPerRealm: 2,
  countiesPerRealm: 10,
  continentCount: 2,
  perContinentMode: false,
  cultureCount: 7,
  seaLevel: 0.28,
  terrainSim: {
    windAngleDeg: 45,
    raininess: 0.65,
    seaLevel: 0.28,
    minRiverFlow: 7.5,
    brushMode: 'inspect' as const,
    brushSize: 40,
    brushStrength: 0.5,
    brushFalloff: 'medium' as const,
  },
};

// ============================================================================
// 2. MAIN APPLICATION COMPONENT
// ============================================================================

function createFreshWorldSeed(): string {
  return generateWorldSeedFromNamingEngine();
}

export default function App() {
  const [world, setWorld] = useState<WorldState>(() => {
    const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const urlSeed = params?.get('seed')?.trim();
    const urlTemplateRaw = params?.get('template')?.trim();
    const urlTemplate = ALLOWED_TEMPLATES.includes(urlTemplateRaw as WorldTemplate)
      ? (urlTemplateRaw as WorldTemplate)
      : undefined;
    return generateWorld({
      ...DEFAULT_SETTINGS,
      seed: urlSeed || createFreshWorldSeed(),
      ...(urlTemplate ? { template: urlTemplate } : {}),
      skipPreHistoryWarmup: true,
    } as any);
  });
  const worldRef = useRef(world);
  worldRef.current = world;
  const mapCanvasRef = useRef<MapCanvasHandle | null>(null);
  const warmupRunIdRef = useRef(0);
  const warmupFadeTimerRef = useRef<number | null>(null);

  const [hasCompletedInitialWarmup, setHasCompletedInitialWarmup] = useState<boolean>(
    () => Boolean(world.preHistoryWarmupComplete)
  );
  const [warmupOverlay, setWarmupOverlay] = useState<{
    active: boolean;
    fading: boolean;
    title: string;
    subtitle: string;
    percent: number;
    currentYear?: number;
    targetYear?: number;
    completedYears?: number;
    totalYears?: number;
  }>(() => {
    const targetYear = DEFAULT_SETTINGS.year ?? 1042;
    return {
      active: true,
      fading: false,
      title: 'Simulating ten-year pre-history',
      subtitle: 'Weaving a decade of dynasties, wars, and treaties',
      percent: 6,
      currentYear: targetYear - 10,
      targetYear,
      completedYears: 0,
      totalYears: 10,
    };
  });

  const [brushUndoStack, setBrushUndoStack] = useState<BrushSnapshot[]>([]);
  const [brushRedoStack, setBrushRedoStack] = useState<BrushSnapshot[]>([]);

  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [simSpeed, setSimSpeed] = useState<number>(1);
  const [monthProgress, setMonthProgress] = useState<number>(0);
  const [showStartupSplash, setShowStartupSplash] = useState<boolean>(false);
  const [splashFading, setSplashFading] = useState<boolean>(false);

  const applyWarmupProgress = useCallback((p: WarmupProgress) => {
    setWarmupOverlay({
      active: true,
      fading: false,
      title:
        p.phase === 'terrain'
          ? 'Charting continents & realms'
          : p.phase === 'finalizing'
          ? 'Binding the opening chronicles'
          : 'Simulating ten-year pre-history',
      subtitle: p.message,
      percent: p.percent,
      currentYear: p.currentYear,
      targetYear: p.targetYear,
      completedYears: p.completedYears,
      totalYears: p.totalYears,
    });
  }, []);

  const dismissWarmupOverlay = useCallback((runId: number) => {
    if (warmupRunIdRef.current !== runId) return;
    if (warmupFadeTimerRef.current !== null) {
      window.clearTimeout(warmupFadeTimerRef.current);
    }
    setWarmupOverlay((prev) => ({ ...prev, fading: true, percent: 100 }));
    warmupFadeTimerRef.current = window.setTimeout(() => {
      warmupFadeTimerRef.current = null;
      if (warmupRunIdRef.current !== runId) return;
      setWarmupOverlay((prev) => ({ ...prev, active: false, fading: false }));
    }, 300);
  }, []);

  const heraldryCatalogInitRef = useRef(false);

  useEffect(() => {
    const initialWorld = worldRef.current;
    if (initialWorld.preHistoryWarmupComplete) {
      setHasCompletedInitialWarmup(true);
      setWarmupOverlay((prev) => ({ ...prev, active: false, fading: false }));
      return;
    }
    const runId = ++warmupRunIdRef.current;
    let cancelled = false;
    const targetYear = initialWorld.settings?.year ?? initialWorld.currentYear ?? 1042;
    const snapshot = cloneWorldState(initialWorld);

    void runPreHistoryWarmupAsync(
      snapshot,
      targetYear,
      (p) => {
        if (cancelled || warmupRunIdRef.current !== runId) return;
        applyWarmupProgress(p);
      },
      () => cancelled || warmupRunIdRef.current !== runId
    ).then((warmed) => {
      if (cancelled || warmupRunIdRef.current !== runId) return;
      setWorld(warmed);
      setHasCompletedInitialWarmup(true);
      window.setTimeout(() => {
        dismissWarmupOverlay(runId);
      }, 180);
    });

    return () => {
      cancelled = true;
      if (warmupFadeTimerRef.current !== null) {
        window.clearTimeout(warmupFadeTimerRef.current);
        warmupFadeTimerRef.current = null;
      }
    };
  }, [applyWarmupProgress, dismissWarmupOverlay]);
  
  // Navigation tabs updated with 'houses', 'peoples', 'sagas', and 'compendium'
  const [activeTab, setActiveTab] = useState<
    'overview' | 'houses' | 'peoples' | 'court' | 'feudal' | 'economy' | 'v17' | 'sagas' | 'chronicles' | 'compendium'
  >('overview');

  const [selectedBurgId, setSelectedBurgId] = useState<string | null>(null);
  const [circledBurgId, setCircledBurgId] = useState<string | null>(null);
  const [selectedCharacterId, setSelectedCharacterId] = useState<string | null>(null);
  const [selectedRealmId, setSelectedRealmId] = useState<string | null>(null);
  const [selectedArmyId, setSelectedArmyId] = useState<string | null>(null);

  const [seasonPhase, setSeasonPhase] = useState<number>(0);
  const [hasBaseline, setHasBaseline] = useState<boolean>(() => hasBaselineSlot(world.settings.seed));
  const [selectedCountyId, setSelectedCountyId] = useState<string | null>(null);
  const [selectionFocus, setSelectionFocus] = useState<SelectionFocus>('realm');
  const [mapStyle, setMapStyle] = useState<CartographyStyle>('atlas');
  const [isInspectorOpen, setIsInspectorOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const statusBannerTimerRef = useRef<number | null>(null);

  const showStatusBanner = useCallback((msg: string) => {
    setStatusBanner(msg);
    if (statusBannerTimerRef.current !== null) {
      window.clearTimeout(statusBannerTimerRef.current);
    }
    statusBannerTimerRef.current = window.setTimeout(() => {
      setStatusBanner(null);
    }, 3600);
  }, []);

  const [referenceImage, setReferenceImage] = useState<ReferenceImageOverlay | null>(null);
  const referenceImageUrlRef = useRef<string | null>(null);
  useEffect(() => {
    return () => {
      if (referenceImageUrlRef.current) {
        URL.revokeObjectURL(referenceImageUrlRef.current);
        referenceImageUrlRef.current = null;
      }
    };
  }, []);

  const handleImportReferenceImage = useCallback(
    (file: File) => {
      if (!file.type.startsWith('image/')) {
        showStatusBanner('Please select an image file (PNG, JPG, WebP, or SVG).');
        return;
      }
      if (referenceImageUrlRef.current) {
        URL.revokeObjectURL(referenceImageUrlRef.current);
      }
      const url = URL.createObjectURL(file);
      referenceImageUrlRef.current = url;
      setReferenceImage({
        url,
        name: file.name,
        visible: true,
        opacity: 0.45,
        fit: 'contain',
        blendMode: 'normal',
        scale: 1,
        offsetX: 0,
        offsetY: 0,
      });
      showStatusBanner(`Loaded reference image "${file.name}". Adjust opacity in the Builder Palette.`);
    },
    [showStatusBanner]
  );

  const handleUpdateReferenceImage = useCallback((patch: Partial<ReferenceImageOverlay>) => {
    setReferenceImage((prev) => (prev ? { ...prev, ...patch } : null));
  }, []);

  const handleRemoveReferenceImage = useCallback(() => {
    if (referenceImageUrlRef.current) {
      URL.revokeObjectURL(referenceImageUrlRef.current);
      referenceImageUrlRef.current = null;
    }
    setReferenceImage(null);
    showStatusBanner('Removed reference image overlay.');
  }, [showStatusBanner]);

  // Global Modals State
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState<boolean>(false);
  const [isLedgerOpen, setIsLedgerOpen] = useState<boolean>(false);
  const [isCompendiumOpen, setIsCompendiumOpen] = useState<boolean>(false);
  const [isSaveLoadOpen, setIsSaveLoadOpen] = useState<boolean>(false);
  const [isMapExportOpen, setIsMapExportOpen] = useState<boolean>(false);
  const [isModManagerOpen, setIsModManagerOpen] = useState<boolean>(false);
  const [isOptionalModulesOpen, setIsOptionalModulesOpen] = useState<boolean>(false);
  const [isNewWorldModalOpen, setIsNewWorldModalOpen] = useState<boolean>(false);
  const [isRoyalBudgetOpen, setIsRoyalBudgetOpen] = useState<boolean>(false);
  const [isCourtEventModalOpen, setIsCourtEventModalOpen] = useState<boolean>(false);
  const [isAssumeLeadershipOpen, setIsAssumeLeadershipOpen] = useState<boolean>(false);
  const [successionNotice, setSuccessionNotice] = useState<{
    realmId: string;
    realmName: string;
    oldRulerName: string;
    newRulerId: string;
    newRulerName: string;
    newRulerTitle: string;
    newRulerAge: number;
    year: number;
  } | null>(null);
  const lastObservedRulerRef = useRef<{ realmId: string; rulerId: string; rulerName: string } | null>(null);
  const [acknowledgedBankruptcyKey, setAcknowledgedBankruptcyKey] = useState<string | null>(null);
  const [isToolsMenuOpen, setIsToolsMenuOpen] = useState<boolean>(false);
  const [isInboxOpen, setIsInboxOpen] = useState<boolean>(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState<boolean>(false);
  const [showLandingScreen, setShowLandingScreen] = useState<boolean>(true);
  useEffect(() => {
    if (showLandingScreen || heraldryCatalogInitRef.current) return;
    heraldryCatalogInitRef.current = true;
    void initHeraldryCatalog();
  }, [showLandingScreen]);
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTab>('gameplay');
  const [isWikiOpen, setIsWikiOpen] = useState<boolean>(false);
  const [wikiInitialArticleId, setWikiInitialArticleId] = useState<string | null>(null);
  const openSettings = useCallback((tab: SettingsTab = 'gameplay') => {
    setSettingsInitialTab(tab);
    setIsSettingsOpen(true);
  }, []);
  const openWiki = useCallback((articleId: string | null = null) => {
    setWikiInitialArticleId(articleId);
    setIsWikiOpen(true);
  }, []);
  const [pauseReason, setPauseReason] = useState<string | null>(null);
  const [uxPrefs, setUxPrefs] = useState<UxPreferences>(() => loadUxPreferences());
  const uxPrefsRef = useRef<UxPreferences>(uxPrefs);
  useEffect(() => {
    uxPrefsRef.current = uxPrefs;
    saveUxPreferences(uxPrefs);
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.perf = uxPrefs.perfProfile === 'legacy' ? 'legacy' : 'full';
    }
  }, [uxPrefs]);
  const [dismissedInboxIds, setDismissedInboxIds] = useState<Set<string>>(() => new Set());
  const [readInboxIds, setReadInboxIds] = useState<Set<string>>(() => new Set());
  const [chronicleDeepQuery, setChronicleDeepQuery] = useState<string>('');
  const [inspectorHistory, setInspectorHistory] = useState<
    Array<{
      focus: SelectionFocus;
      realmId: string | null;
      countyId: string | null;
      burgId: string | null;
      characterId: string | null;
      label: string;
    }>
  >([]);
  const lastRealmSubTabRef = useRef<'court' | 'feudal' | 'v17' | 'houses'>('court');
  const lastWorldSubTabRef = useRef<'economy' | 'peoples'>('economy');
  useEffect(() => {
    if (activeTab === 'court' || activeTab === 'feudal' || activeTab === 'v17' || activeTab === 'houses') {
      lastRealmSubTabRef.current = activeTab;
    } else if (activeTab === 'economy' || activeTab === 'peoples') {
      lastWorldSubTabRef.current = activeTab;
    }
  }, [activeTab]);
  const [heraldryTarget, setHeraldryTarget] = useState<HeraldryEditTarget | null>(null);
  const [isReligionBuilderOpen, setIsReligionBuilderOpen] = useState<boolean>(false);
  const [religionBuilderTargetKey, setReligionBuilderTargetKey] = useState<string | null>(null);

  // World Builder Placement Drafts (River Pen, Route Pen, Border Pen, Settlement Stamp, Map Pins)
  const [draftRiverPoints, setDraftRiverPoints] = useState<Point2D[]>([]);
  const [riverNameDraft, setRiverNameDraft] = useState<string>('');
  const [riverWidthScale, setRiverWidthScale] = useState<number>(1.2);
  const [draftRoutePoints, setDraftRoutePoints] = useState<Point2D[]>([]);
  const [routeCategory, setRouteCategory] = useState<RouteClassification>('Merchant Road');
  const [routeUsePathfinding, setRouteUsePathfinding] = useState<boolean>(true);
  const [routeSnapToBurgs, setRouteSnapToBurgs] = useState<boolean>(true);
  const [draftBorderPoints, setDraftBorderPoints] = useState<Point2D[]>([]);
  const [borderDrawMode, setBorderDrawMode] = useState<'brush' | 'polyline'>('brush');
  const [stampBurgType, setStampBurgType] = useState<Burg['type']>('Market Town');
  const [stampBurgName, setStampBurgName] = useState<string>('');
  const [stampBurgRealmId, setStampBurgRealmId] = useState<string>('');
  const [pinLabelDraft, setPinLabelDraft] = useState<string>('Ancient Landmark');
  const [pinCategoryDraft, setPinCategoryDraft] = useState<WorldMapPin['category']>('Marker');
  const [pinNotesDraft, setPinNotesDraft] = useState<string>('');

  // Startup Mod & Custom PNG Stamp Pack Loader
  useEffect(() => {
    let active = true;
    seedVanillaModRegistries();
    void loadInstalledMods()
      .then((loadedMods) => {
        if (!active) return;
        const report = applyAndValidateMods(loadedMods);
        if (report.loadedModIds.length > 0) {
          showStatusBanner(
            `Loaded ${report.loadedModIds.length} mod pack${report.loadedModIds.length > 1 ? 's' : ''} (${report.appliedCount} patches).`
          );
        }
      })
      .catch(() => {
        // Vanilla registries remain cleanly seeded if mod discovery is unavailable
      });
    if (typeof window !== 'undefined' && window.desktopAPI?.mods?.stamps) {
      void window.desktopAPI.mods.stamps().then((stampsByCategory) => {
        if (!active || !stampsByCategory) return;
        const added = registerCustomStampBrushes(stampsByCategory);
        if (added > 0) {
          preloadAllAtlasBrushes();
          setWorld((prev) => ({ ...prev, paintRevision: (prev.paintRevision || 0) + 1 }));
        }
      });
    }
    return () => {
      active = false;
    };
  }, [showStatusBanner]);
  const [isHouseModalOpen, setIsHouseModalOpen] = useState<boolean>(false);
  const [selectedHouseModalName, setSelectedHouseModalName] = useState<string | null>(null);

  const handleOpenHouse = useCallback((houseName: string) => {
    const clean = sanitizeHouseName(houseName);
    if (!clean || /^unknown$/i.test(clean)) return;
    setSelectedHouseModalName(clean);
    setIsHouseModalOpen(false);
    setActiveTab('houses');
  }, []);
  const [compendiumEntityId, setCompendiumEntityId] = useState<string | null>(null);

  const [activeLayers, setActiveLayers] = useState<Record<MapLayer, boolean>>({
    political: true,
    feudal: true,
    heightmap: false,
    biomes: true,
    rainfall: false,
    wind: false,
    burgs: true,
    rivers: true,
    waterNames: false,
    relief: false,
    reliefMountains: false,
    reliefHills: false,
    reliefForests: false,
    reliefTrees: false,
    reliefSwamps: false,
    contours: false,
    textures: true,
    routes: true,
    caravans: true,
    density: false,
    weather: true,
    provinces: false,
    epidemics: true,
    banners: false,
    devastation: false,
  });

  const handleUpdateBrushConfig = useCallback((patch: Partial<TerrainSimConfig>) => {
    const brushToReliefLayer: Partial<Record<string, MapLayer>> = {
      mountain: 'reliefMountains',
      hill: 'reliefHills',
      forest: 'reliefForests',
      tree: 'reliefTrees',
      swamp: 'reliefSwamps',
    };
    const matchedReliefLayer = patch.brushMode ? brushToReliefLayer[patch.brushMode] : undefined;
    if (matchedReliefLayer) {
      setActiveLayers((prev) => ({
        ...prev,
        relief: true,
        [matchedReliefLayer]: true,
      }));
    }
    if (patch.brushMode) {
      if (patch.brushMode !== 'draw_river') setDraftRiverPoints([]);
      if (patch.brushMode !== 'draw_border') setDraftBorderPoints([]);
      if (patch.brushMode !== 'draw_route') setDraftRoutePoints([]);
    }
    setWorld((prev) => {
      const nextTerrainSim: TerrainSimConfig = {
        ...prev.settings.terrainSim,
        ...patch,
      };
      if (nextTerrainSim.brushMode === 'realm' && !nextTerrainSim.targetRealmId) {
        nextTerrainSim.targetRealmId = prev.realms[0]?.id || '__unclaimed__';
      }
      if (nextTerrainSim.brushMode === 'duchy' && !nextTerrainSim.targetDuchyId) {
        const firstDuchy =
          prev.counties.find((c) => c.tier === 'Duchy' || c.name.includes('Duchy') || c.duchyId) ||
          prev.counties[0];
        nextTerrainSim.targetDuchyId = firstDuchy ? firstDuchy.duchyId || firstDuchy.id : '';
      }
      if (nextTerrainSim.brushMode === 'county' && !nextTerrainSim.targetCountyId) {
        nextTerrainSim.targetCountyId = prev.counties[0]?.id || '';
      }
      if (nextTerrainSim.brushMode === 'draw_border' && !nextTerrainSim.targetBorderKind) {
        nextTerrainSim.targetBorderKind = 'inter_duchy';
      }
      return {
        ...prev,
        settings: {
          ...prev.settings,
          terrainSim: nextTerrainSim,
        },
      };
    });
  }, []);

  const handleBrushStrokeStart = useCallback(() => {
    const snap = captureBrushSnapshot(worldRef.current);
    if (snap) {
      setBrushUndoStack((prev) => [...prev.slice(-24), snap]);
      setBrushRedoStack([]);
    }
  }, []);

  const handlePaintAtWorld = useCallback((worldX: number, worldY: number) => {
    setWorld((prev) => {
      const cfg = prev.settings.terrainSim;
      const targetRealmId =
        cfg.targetRealmId === '__unclaimed__' ||
        prev.realms.some((r) => r.id === cfg.targetRealmId)
          ? cfg.targetRealmId
          : prev.realms[0]?.id || '__unclaimed__';
      const firstDuchy =
        prev.counties.find((c) => c.tier === 'Duchy' || c.name.includes('Duchy') || c.duchyId) ||
        prev.counties[0];
      const targetDuchyId = prev.counties.some(
        (c) => c.duchyId === cfg.targetDuchyId || c.id === cfg.targetDuchyId
      )
        ? cfg.targetDuchyId
        : firstDuchy
        ? firstDuchy.duchyId || firstDuchy.id
        : '';
      const targetCountyId = prev.counties.some((c) => c.id === cfg.targetCountyId)
        ? cfg.targetCountyId
        : prev.counties[0]?.id || '';
      const targetBorderKind = cfg.targetBorderKind || 'inter_duchy';
      const targetReligionId = prev.religions?.some(
        (r) => r.id === cfg.targetReligionId || r.name === cfg.targetReligionId
      )
        ? cfg.targetReligionId
        : prev.religions?.[0]?.id || '';
      return paintOnWorld(
        prev,
        worldX,
        worldY,
        cfg.brushSize,
        cfg.brushStrength,
        cfg.brushMode,
        {
          falloff: cfg.brushFalloff || 'medium',
          targetRealmId,
          targetDuchyId,
          targetCountyId,
          targetBorderKind,
          targetReligionId,
        }
      );
    });
  }, []);

  const handleRegenerateRoutes = useCallback(
    (scope: 'all' | 'overland' | 'maritime') => {
      setWorld((prev) => regenerateWorldTradeRoutes(prev, scope, true));
      const label =
        scope === 'maritime'
          ? 'maritime sea lanes'
          : scope === 'overland'
          ? 'overland roads & highways'
          : 'overland & maritime trade routes';
      showStatusBanner(`Generated ${label} (custom routes preserved).`);
    },
    [showStatusBanner]
  );

  const handleFinishDraftRoute = useCallback(() => {
    if (draftRoutePoints.length < 2) return;
    setWorld((prev) =>
      addCustomTradeRoute(prev, draftRoutePoints, routeCategory, {
        snapToBurgs: routeSnapToBurgs,
        usePathfinding: routeUsePathfinding,
      })
    );
    setDraftRoutePoints([]);
    showStatusBanner(`Created ${routeCategory} on atlas.`);
  }, [draftRoutePoints, routeCategory, routeSnapToBurgs, routeUsePathfinding, showStatusBanner]);

  const handleFinishDraftBorder = useCallback(() => {
    if (draftBorderPoints.length < 2) return;
    const kind = worldRef.current.settings.terrainSim?.targetBorderKind || 'inter_duchy';
    setWorld((prev) => addCustomBorderEdge(prev, kind, draftBorderPoints));
    setDraftBorderPoints([]);
    showStatusBanner(`Added custom ${kind.replace('_', '-')} frontier line.`);
  }, [draftBorderPoints, showStatusBanner]);

  const handleUndoBrush = useCallback(() => {
    setBrushUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const snap = prev[prev.length - 1];
      const currentSnap = captureBrushSnapshot(worldRef.current);
      if (currentSnap) {
        setBrushRedoStack((redoPrev) => [...redoPrev.slice(-24), currentSnap]);
      }
      setWorld((w) => restoreBrushSnapshot(w, snap));
      return prev.slice(0, -1);
    });
  }, []);

  const handleRedoBrush = useCallback(() => {
    setBrushRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const snap = prev[prev.length - 1];
      const currentSnap = captureBrushSnapshot(worldRef.current);
      if (currentSnap) {
        setBrushUndoStack((undoPrev) => [...undoPrev.slice(-24), currentSnap]);
      }
      setWorld((w) => restoreBrushSnapshot(w, snap));
      return prev.slice(0, -1);
    });
  }, []);

  const handleResetBrushEdits = useCallback(() => {
    const currentSnap = captureBrushSnapshot(worldRef.current);
    if (currentSnap) {
      setBrushUndoStack((prev) => [...prev.slice(-24), currentSnap]);
      setBrushRedoStack([]);
    }
    setWorld((w) => resetAllBrushEdits(w));
  }, []);

  const handleResimulateEnvironment = useCallback(
    (patch: { seaLevel?: number; raininess?: number; windAngleDeg?: number }) => {
      setWorld((w) => resimulateWorldEnvironment(w, patch));
    },
    []
  );

  const handleReseedFromTerrain = useCallback(() => {
    setWorld((w) => resynthesizeWorldFromSculptedTerrain(w));
    setSelectedBurgId(null);
    setSelectedCharacterId(null);
    setSelectedRealmId(null);
    setSelectedCountyId(null);
    setStampBurgRealmId('');
    setBrushUndoStack([]);
    setBrushRedoStack([]);
  }, []);

  // Global Keyboard Shortcuts: Cmd+K / Ctrl+K Spotlight Search, Ctrl+Z / Ctrl+Y Brush Undo/Redo
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (['input', 'textarea', 'select'].includes(target.tagName.toLowerCase()) ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        setIsLedgerOpen((prev) => !prev);
        return;
      }

      if (e.key === 'Escape' && isLedgerOpen) {
        setIsLedgerOpen(false);
        return;
      }

      if (isTyping) return;

      if (e.key === 'Escape') {
        if (isShortcutsOpen) {
          setIsShortcutsOpen(false);
          return;
        }
        if (isInboxOpen) {
          setIsInboxOpen(false);
          return;
        }
        if (isToolsMenuOpen) {
          setIsToolsMenuOpen(false);
          return;
        }
      }

      if (e.key === 'F1') {
        e.preventDefault();
        setIsWikiOpen((v) => !v);
        return;
      }

      if (e.key === '?') {
        e.preventDefault();
        setIsShortcutsOpen((v) => !v);
        return;
      }

      if (showLandingScreen || isSettingsOpen || isWikiOpen) return;

      if (!e.metaKey && !e.ctrlKey && !e.altKey) {
        const lower = e.key.toLowerCase();
        if (lower === 'i') {
          e.preventDefault();
          setIsInboxOpen((v) => !v);
          return;
        }
        if (lower === 'o') {
          e.preventDefault();
          setUxPrefs((prev) => ({ ...prev, outlinerPinned: !prev.outlinerPinned }));
          return;
        }
        if (e.key === '1') {
          setActiveTab('overview');
          return;
        }
        if (e.key === '2') {
          setActiveTab(lastRealmSubTabRef.current);
          return;
        }
        if (e.key === '3') {
          setActiveTab(lastWorldSubTabRef.current);
          return;
        }
        if (e.key === '4') {
          setActiveTab('chronicles');
          return;
        }
      }

      if (e.code === 'Space') {
        const anyModalOpen =
          isCommandPaletteOpen ||
          isLedgerOpen ||
          isCompendiumOpen ||
          isSaveLoadOpen ||
          isMapExportOpen ||
          isModManagerOpen ||
          isOptionalModulesOpen ||
          isNewWorldModalOpen ||
          isRoyalBudgetOpen ||
          isCourtEventModalOpen ||
          isHouseModalOpen ||
          isShortcutsOpen ||
          isSettingsOpen ||
          isWikiOpen ||
          showLandingScreen ||
          Boolean(heraldryTarget) ||
          isReligionBuilderOpen;
        if (!anyModalOpen && worldRef.current.appMode !== 'builder') {
          e.preventDefault();
          setPauseReason(null);
          setIsPlaying((prev) => !prev);
          return;
        }
      }

      if (e.key === 'Escape' && worldRef.current.appMode === 'builder') {
        if (draftRiverPoints.length > 0) {
          e.preventDefault();
          setDraftRiverPoints([]);
          return;
        }
        if (draftBorderPoints.length > 0) {
          e.preventDefault();
          setDraftBorderPoints([]);
          return;
        }
        if (draftRoutePoints.length > 0) {
          e.preventDefault();
          setDraftRoutePoints([]);
          return;
        }
      }

      if (e.key === 'Enter' && worldRef.current.appMode === 'builder') {
        const modeNow = worldRef.current.settings.terrainSim?.brushMode;
        if (modeNow === 'draw_route' && draftRoutePoints.length >= 2) {
          e.preventDefault();
          handleFinishDraftRoute();
          return;
        }
        if (modeNow === 'draw_border' && draftBorderPoints.length >= 2) {
          e.preventDefault();
          handleFinishDraftBorder();
          return;
        }
        if (modeNow === 'draw_river' && draftRiverPoints.length >= 2) {
          e.preventDefault();
          const updated = addCustomRiver(worldRef.current, riverNameDraft, draftRiverPoints, riverWidthScale);
          setWorld(updated);
          setDraftRiverPoints([]);
          setRiverNameDraft('');
          showStatusBanner('Added custom river channel to atlas.');
          return;
        }
      }

      if (e.key === 'Escape' && selectedArmyId && worldRef.current.settings.terrainSim?.brushMode === 'inspect') {
        setSelectedArmyId(null);
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        if (e.shiftKey) {
          if (brushRedoStack.length > 0) {
            e.preventDefault();
            handleRedoBrush();
          }
        } else if (brushUndoStack.length > 0) {
          e.preventDefault();
          handleUndoBrush();
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        if (brushRedoStack.length > 0) {
          e.preventDefault();
          handleRedoBrush();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    brushUndoStack.length,
    brushRedoStack.length,
    handleUndoBrush,
    handleRedoBrush,
    handleFinishDraftRoute,
    handleFinishDraftBorder,
    draftRiverPoints,
    draftBorderPoints,
    draftRoutePoints,
    riverNameDraft,
    riverWidthScale,
    showStatusBanner,
    selectedArmyId,
    isCommandPaletteOpen,
    isLedgerOpen,
    isCompendiumOpen,
    isSaveLoadOpen,
    isMapExportOpen,
    isModManagerOpen,
    isOptionalModulesOpen,
    isNewWorldModalOpen,
    isRoyalBudgetOpen,
    isCourtEventModalOpen,
    isHouseModalOpen,
    isShortcutsOpen,
    isSettingsOpen,
    isWikiOpen,
    showLandingScreen,
    isInboxOpen,
    isToolsMenuOpen,
    heraldryTarget,
    isReligionBuilderOpen,
  ]);

  const handleToggleLayer = (layer: MapLayer) => {
    const reliefSublayers: MapLayer[] = [
      'reliefMountains',
      'reliefHills',
      'reliefForests',
      'reliefTrees',
      'reliefSwamps',
    ];
    setActiveLayers((prev) => {
      if (layer === 'relief') {
        const nextVal = !prev.relief;
        return {
          ...prev,
          relief: nextVal,
          reliefMountains: nextVal,
          reliefHills: nextVal,
          reliefForests: nextVal,
          reliefTrees: nextVal,
          reliefSwamps: nextVal,
        };
      }
      const next = { ...prev, [layer]: !prev[layer] };
      if (reliefSublayers.includes(layer)) {
        next.relief = reliefSublayers.some((sub) => next[sub]);
      }
      return next;
    });
  };

  // Reset brush mode back to normal pointer if user leaves Atlas Map tab
  useEffect(() => {
    if (activeTab !== 'overview' && world.settings.terrainSim?.brushMode !== 'inspect') {
      handleUpdateBrushConfig({ brushMode: 'inspect' });
    }
  }, [activeTab, world.settings.terrainSim?.brushMode, handleUpdateBrushConfig]);

  // Keep selectedCharacterId valid if purged on regeneration; allow viewing deceased ancestors cleanly
  useEffect(() => {
    if (selectedCharacterId && world.characters) {
      const existsInWorld = world.characters.some((c) => c.id === selectedCharacterId);
      if (!existsInWorld) {
        const successor =
          world.characters.find((c) => c.id === world.monarchId && c.isAlive !== false) ||
          world.characters.find((c) => c.isAlive !== false);
        setSelectedCharacterId(successor ? successor.id : null);
      }
    }
  }, [selectedCharacterId, world.characters, world.monarchId]);

  const entityLookups = useMemo(() => {
    const realmById = new Map<string, Realm>();
    for (const r of world.realms || []) realmById.set(r.id, r);
    const countyById = new Map<string, County>();
    for (const c of world.counties || []) countyById.set(c.id, c);
    const burgById = new Map<string, Burg>();
    for (const b of world.burgs || []) burgById.set(b.id, b);
    const charById = new Map<string, Character>();
    for (const ch of world.characters || []) charById.set(ch.id, ch);
    return { realmById, countyById, burgById, charById };
  }, [world.realms, world.counties, world.burgs, world.characters]);

  const isObserverMode = uxPrefs.preferredPlaystyle === 'observer' || !world.playerRealmId;
  const memoizedInboxItems = useMemo(
    () => buildInboxItems(world, dismissedInboxIds, readInboxIds, isObserverMode),
    [world, dismissedInboxIds, readInboxIds, isObserverMode]
  );

  const pushInspectorHistory = useCallback(() => {
    const prevLabel =
      selectionFocus === 'character' && selectedCharacterId
        ? entityLookups.charById.get(selectedCharacterId)?.name
        : selectionFocus === 'burg' && selectedBurgId
        ? entityLookups.burgById.get(selectedBurgId)?.name
        : (selectionFocus === 'county' || selectionFocus === 'duchy') && selectedCountyId
        ? entityLookups.countyById.get(selectedCountyId)?.name
        : selectedRealmId
        ? entityLookups.realmById.get(selectedRealmId)?.name
        : undefined;
    if (!prevLabel) return;
    setInspectorHistory((prev) => {
      const top = prev[prev.length - 1];
      if (
        top &&
        top.focus === selectionFocus &&
        top.realmId === selectedRealmId &&
        top.countyId === selectedCountyId &&
        top.burgId === selectedBurgId &&
        top.characterId === selectedCharacterId
      ) {
        return prev;
      }
      return [
        ...prev.slice(-9),
        {
          focus: selectionFocus,
          realmId: selectedRealmId,
          countyId: selectedCountyId,
          burgId: selectedBurgId,
          characterId: selectedCharacterId,
          label: prevLabel,
        },
      ];
    });
  }, [selectionFocus, selectedRealmId, selectedCountyId, selectedBurgId, selectedCharacterId, entityLookups]);

  const handleInspectorBack = useCallback(() => {
    setInspectorHistory((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setSelectionFocus(last.focus);
      setSelectedRealmId(last.realmId);
      setSelectedCountyId(last.countyId);
      setSelectedBurgId(last.burgId);
      setSelectedCharacterId(last.characterId);
      return prev.slice(0, -1);
    });
  }, []);

  const handleSelectBurg = (
    burg: Burg,
    opts?: { preserveTerritory?: boolean; circleBurg?: boolean }
  ) => {
    if (selectedBurgId !== burg.id || selectionFocus !== 'burg') pushInspectorHistory();
    const shouldCircle = opts?.circleBurg !== false;
    setSelectedBurgId(burg.id);
    setCircledBurgId(shouldCircle ? burg.id : null);
    setSelectedRealmId(burg.stateId);
    if (!opts?.preserveTerritory) {
      if (burg.countyId) setSelectedCountyId(burg.countyId);
      setSelectionFocus('burg');
    }
    const burgCounty = burg.countyId ? entityLookups.countyById.get(burg.countyId) : undefined;
    const burgRealm = entityLookups.realmById.get(burg.stateId);
    const ownerChar = burg.ownerId ? entityLookups.charById.get(burg.ownerId) : undefined;
    const countyChar = burgCounty?.rulerId ? entityLookups.charById.get(burgCounty.rulerId) : undefined;
    const realmChar = burgRealm?.rulerId ? entityLookups.charById.get(burgRealm.rulerId) : undefined;
    const ruler =
      (ownerChar && ownerChar.isAlive !== false ? ownerChar : undefined) ||
      (countyChar && countyChar.isAlive !== false ? countyChar : undefined) ||
      (realmChar && realmChar.isAlive !== false ? realmChar : undefined);
    setSelectedCharacterId(ruler ? ruler.id : null);
    if (activeTab === 'sagas' || activeTab === 'chronicles' || activeTab === 'compendium' || activeTab === 'houses' || activeTab === 'peoples') setActiveTab('overview');
    setIsInspectorOpen(true);
  };

  const handleSelectRealm = (realm: Realm) => {
    if (selectedRealmId !== realm.id || selectionFocus !== 'realm') pushInspectorHistory();
    setSelectedRealmId(realm.id);
    const crownDuchy =
      world.counties?.find(
        (c) => c.realmId === realm.id && (c.tier === 'Duchy' || c.name.includes('Duchy'))
      ) || world.counties?.find((c) => c.realmId === realm.id);
    const capitalBurg =
      world.burgs?.find((b) => b.stateId === realm.id && b.isCapital) ||
      world.burgs?.find((b) => b.stateId === realm.id);
    setSelectedCountyId(crownDuchy ? crownDuchy.id : null);
    setSelectedBurgId(capitalBurg ? capitalBurg.id : null);
    setCircledBurgId(null);
    const rawMonarch = realm.rulerId ? entityLookups.charById.get(realm.rulerId) : undefined;
    const monarch = rawMonarch && rawMonarch.isAlive !== false ? rawMonarch : undefined;
    setSelectedCharacterId(monarch ? monarch.id : null);
    setSelectionFocus('realm');
    if (activeTab === 'sagas' || activeTab === 'chronicles' || activeTab === 'compendium' || activeTab === 'houses' || activeTab === 'peoples') setActiveTab('overview');
    setIsInspectorOpen(true);
  };

  const handleSelectCounty = (county: County, focusOverride?: 'duchy' | 'county') => {
    if (selectedCountyId !== county.id) pushInspectorHistory();
    setSelectedCountyId(county.id);
    setSelectedRealmId(county.realmId);
    setSelectedBurgId(null);
    setCircledBurgId(null);
    const realm = entityLookups.realmById.get(county.realmId);
    const countyChar = county.rulerId ? entityLookups.charById.get(county.rulerId) : undefined;
    const realmChar = realm?.rulerId ? entityLookups.charById.get(realm.rulerId) : undefined;
    const lord =
      (countyChar && countyChar.isAlive !== false ? countyChar : undefined) ||
      (realmChar && realmChar.isAlive !== false ? realmChar : undefined);
    setSelectedCharacterId(lord ? lord.id : null);
    const resolvedFocus: SelectionFocus =
      focusOverride ||
      (county.tier === 'Duchy' || county.name.includes('Duchy') ? 'duchy' : 'county');
    setSelectionFocus(resolvedFocus);
    if (activeTab === 'sagas' || activeTab === 'chronicles' || activeTab === 'compendium' || activeTab === 'houses' || activeTab === 'peoples') setActiveTab('overview');
    setIsInspectorOpen(true);
  };

  const handleSelectCharacter = (char: Character) => {
    if (selectedCharacterId !== char.id || selectionFocus !== 'character') pushInspectorHistory();
    setSelectedCharacterId(char.id);
    setSelectedRealmId(char.realmId);
    const charCounty =
      (char.countyId ? entityLookups.countyById.get(char.countyId) : undefined) ||
      world.counties?.find((c) => c.rulerId === char.id);
    const charBurg =
      world.burgs?.find((b) => b.ownerId === char.id) ||
      (charCounty ? world.burgs?.find((b) => b.countyId === charCounty.id) : undefined);
    setSelectedCountyId(charCounty ? charCounty.id : null);
    setSelectedBurgId(charBurg ? charBurg.id : null);
    setCircledBurgId(null);
    setSelectionFocus('character');
    if (activeTab === 'sagas' || activeTab === 'chronicles' || activeTab === 'compendium' || activeTab === 'houses' || activeTab === 'peoples') setActiveTab('overview');
    setIsInspectorOpen(true);
  };

  const handleAssumeRealmLeadership = useCallback((targetRealm: Realm) => {
    const rawRuler = targetRealm.rulerId ? entityLookups.charById.get(targetRealm.rulerId) : undefined;
    const livingRuler = rawRuler && rawRuler.isAlive !== false ? rawRuler : undefined;
    lastObservedRulerRef.current = {
      realmId: targetRealm.id,
      rulerId: livingRuler?.id || targetRealm.rulerId || '',
      rulerName: livingRuler ? formatCharacterDisplayName(livingRuler) : 'Previous Sovereign',
    };
    setSuccessionNotice(null);
    setWorld((prev) => {
      const next = cloneWorldState(prev);
      next.appMode = 'game';
      next.playerRealmId = targetRealm.id;
      const realmInNext = next.realms?.find((r) => r.id === targetRealm.id);
      if (realmInNext?.rulerId) next.monarchId = realmInNext.rulerId;
      if (realmInNext?.realmLaws) next.realmLaws = { ...realmInNext.realmLaws };
      const rulerHouse = livingRuler?.houseName ? sanitizeHouseName(livingRuler.houseName) : '';
      next.playerHouseName = rulerHouse && rulerHouse.toLowerCase() !== 'unknown' ? rulerHouse : null;
      autoResolveForeignOrObserverEvents(next);
      return next;
    });
    handleSelectRealm(targetRealm);
    mapCanvasRef.current?.centerOnRealm(targetRealm);
    const capBurg = world.burgs?.find((b) => b.stateId === targetRealm.id && b.isCapital);
    playSfx('coronation', {
      force: true,
      pan: computeWorldPan(capBurg?.x),
      semitones: computeRegionalPitchTint(targetRealm.culture || targetRealm.id),
    });
    const rank = getRealmSovereignRank(targetRealm, livingRuler?.gender);
    showStatusBanner(
      livingRuler
        ? `Now ruling ${targetRealm.name} as ${rank.rankTitle} ${formatCharacterDisplayName(livingRuler)}.`
        : `Now ruling ${targetRealm.name}.`
    );
  }, [entityLookups.charById, showStatusBanner]);

  const handleEnterObserverMode = useCallback(() => {
    lastObservedRulerRef.current = null;
    setSuccessionNotice(null);
    setWorld((prev) => {
      const next = cloneWorldState(prev);
      next.playerRealmId = null;
      autoResolveForeignOrObserverEvents(next);
      return next;
    });
    showStatusBanner('Observer mode active — all realms act autonomously.');
  }, [showStatusBanner]);

  // First-person succession handoff when the player's ruling sovereign changes
  useEffect(() => {
    if (world.appMode !== 'game' || !world.playerRealmId) {
      lastObservedRulerRef.current = null;
      return;
    }
    const ruledRealm = world.realms?.find((r) => r.id === world.playerRealmId);
    if (!ruledRealm || !ruledRealm.rulerId) return;
    const newRuler = world.characters?.find((c) => c.id === ruledRealm.rulerId && c.isAlive !== false);
    if (!newRuler) return;
    const newRulerName = formatCharacterDisplayName(newRuler);
    const prev = lastObservedRulerRef.current;

    if (!prev || prev.realmId !== ruledRealm.id) {
      lastObservedRulerRef.current = { realmId: ruledRealm.id, rulerId: newRuler.id, rulerName: newRulerName };
      return;
    }
    if (prev.rulerId !== newRuler.id) {
      const rank = getRealmSovereignRank(ruledRealm, newRuler.gender);
      const activePauseRules =
        uxPrefsRef.current.preferredPlaystyle === 'observer'
          ? uxPrefsRef.current.autoPauseObserver
          : uxPrefsRef.current.autoPauseRuler;
      if (activePauseRules.succession) {
        setPauseReason('Succession occurred');
        setIsPlaying(false);
        playSfx('solemn');
        setSuccessionNotice({
          realmId: ruledRealm.id,
          realmName: ruledRealm.name,
          oldRulerName: prev.rulerName,
          newRulerId: newRuler.id,
          newRulerName,
          newRulerTitle: rank.rankTitle,
          newRulerAge: newRuler.age ?? 18,
          year: world.currentYear || 1042,
        });
      } else {
        showStatusBanner(`${ruledRealm.name}: ${rank.rankTitle} ${newRulerName} ascends the throne.`);
      }
      lastObservedRulerRef.current = { realmId: ruledRealm.id, rulerId: newRuler.id, rulerName: newRulerName };
      if (world.monarchId !== newRuler.id) {
        setWorld((wPrev) => (wPrev.playerRealmId === ruledRealm.id ? { ...wPrev, monarchId: newRuler.id } : wPrev));
      }
    }
  }, [world.appMode, world.playerRealmId, world.realms, world.characters, world.currentYear, world.monarchId]);

  const handleSelectBlank = () => {
    setSelectedRealmId(null);
    setSelectedCountyId(null);
    setSelectedBurgId(null);
    setCircledBurgId(null);
    setSelectedCharacterId(null);
    setSelectedArmyId(null);
    setIsInspectorOpen(false);
  };

  // Clear selectedArmyId if army disbands or ends
  useEffect(() => {
    if (selectedArmyId && !(world.armies || []).some((a) => a.id === selectedArmyId)) {
      setSelectedArmyId(null);
    }
  }, [selectedArmyId, world.armies]);

  const handleSelectArmy = useCallback(
    (army: Army | null) => {
      if (!army) {
        setSelectedArmyId(null);
        return;
      }
      setSelectedArmyId(army.id);
      const ownerRealmId =
        army.realmId ||
        world.characters?.find((c) => c.id === army.attackerId)?.realmId;
      if (ownerRealmId) setSelectedRealmId(ownerRealmId);
      setActiveTab('overview');
      setIsInspectorOpen(true);
      showStatusBanner(
        `${army.commanderName || 'Field Host'} selected (${Math.round(army.strength).toLocaleString()} men). Right-click map to issue march orders.`
      );
    },
    [showStatusBanner]
  );

  const handleOrderArmyMarch = useCallback(
    (armyId: string, worldX: number, worldY: number, targetBurgId?: string) => {
      const next = cloneWorldState(worldRef.current);
      const res = ArmyCommandEngine.orderArmyMarch(armyId, worldX, worldY, targetBurgId, next);
      if (res.success) {
        setWorld(next);
        showStatusBanner(res.summary);
      }
    },
    [showStatusBanner]
  );

  // Compute continuous seasonal phase [0, 4) strictly from canonical world.month (1..12) + sub-month progress [0, 1)
  // Aligns Spring (m0 0..2) to (3.5, 0.5), Summer (3..5) to (0.5, 1.5), Autumn (6..8) to (1.5, 2.5), Winter (9..11) to (2.5, 3.5)
  const computeCanonicalPhase = useCallback((monthVal: number | undefined, subMonth: number = 0): number => {
    const m0 = ((Math.max(1, monthVal || 1) - 1) % 12);
    const raw = (m0 + Math.max(0.01, Math.min(0.99, subMonth))) / 3 - 0.5;
    return ((raw % 4) + 4) % 4;
  }, []);

  const seasonPhaseRef = useRef(seasonPhase);
  const prevSeasonRef = useRef<Season>(computeSeasonalState(0).currentSeason);
  const simSpeedRef = useRef(simSpeed);
  simSpeedRef.current = simSpeed;
  const monthAccumRef = useRef(0);
  const dayStepAccumRef = useRef(0);
  const DAYS_PER_MONTH = 30;
  useEffect(() => {
    seasonPhaseRef.current = seasonPhase;
  }, [seasonPhase]);

  // Keep continuous seasonPhase synchronized whenever world.month changes manually (+1m, +1y, load, regenerate)
  useEffect(() => {
    const syncedPhase = computeCanonicalPhase(world.month, monthAccumRef.current);
    seasonPhaseRef.current = syncedPhase;
    setSeasonPhase(syncedPhase);
    prevSeasonRef.current = computeSeasonalState(syncedPhase).currentSeason;
  }, [world.month, computeCanonicalPhase]);

  // Auto-fade startup splash after brief reveal (dismissible immediately on click or Enter/Escape)
  useEffect(() => {
    if (!showStartupSplash) return;
    const fadeTimer = window.setTimeout(() => setSplashFading(true), 2200);
    const hideTimer = window.setTimeout(() => setShowStartupSplash(false), 2750);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === 'Escape' || e.code === 'Space') {
        setSplashFading(true);
        window.setTimeout(() => setShowStartupSplash(false), 240);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(hideTimer);
      window.removeEventListener('keydown', onKey);
    };
  }, [showStartupSplash]);

  const isSteppingRef = useRef(false);
  const [seedInputDraft, setSeedInputDraft] = useState<string>(() => String(world.settings.seed || ''));

  useEffect(() => {
    setSeedInputDraft(String(world.settings.seed || ''));
    setHasBaseline(hasBaselineSlot(world.settings.seed));
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.get('seed') !== String(world.settings.seed)) {
        url.searchParams.set('seed', String(world.settings.seed));
        window.history.replaceState({}, '', url.toString());
      }
    } catch {
      // Ignore history restrictions in sandboxed iframes
    }
  }, [world.settings.seed]);

  // Simulation Clock: runs smoothly in foreground and background tabs using a Web Worker heartbeat
  // (falls back to window.setInterval). Still respects Pause, Builder mode, and all Auto-Pause rules.
  const lastProgressSyncAtRef = useRef(0);
  useEffect(() => {
    if (!isPlaying) return;
    const TICK_MS = 80;
    let lastTickAt = Date.now();
    let disposed = false;

    const runTick = () => {
      if (disposed) return;
      const now = Date.now();
      const dtSec = Math.min(2.0, Math.max(0, (now - lastTickAt) / 1000));
      lastTickAt = now;

      if (worldRef.current.appMode === 'builder') {
        setIsPlaying(false);
        return;
      }
      if (isSteppingRef.current) return;
      isSteppingRef.current = true;

      try {
        const rawSpeed = simSpeedRef.current || 1;
        const speed = Math.max(0.25, rawSpeed);
        const isDayMode = speed <= 0.5;
        const curWorld = worldRef.current;
        const isHidden = typeof document !== 'undefined' && document.hidden;
        const prefs = uxPrefsRef.current;
        const isEffectiveObserver =
          prefs.preferredPlaystyle === 'observer' || !curWorld.playerRealmId;
        const activeRules: AutoPauseRules = isEffectiveObserver
          ? prefs.autoPauseObserver
          : prefs.autoPauseRuler;

        let monthsToAdvance = 0;
        let nextRemainder = monthAccumRef.current;
        let forceProgressSync = false;

        if (isDayMode) {
          // At 0.5x speed: strictly step day-by-day (1 day per ~160ms, rolling over after Day 30).
          const DAY_STEP_SEC = 0.16;
          dayStepAccumRef.current += dtSec;
          if (dayStepAccumRef.current >= DAY_STEP_SEC) {
            dayStepAccumRef.current = 0;
            const curDay = Math.min(
              DAYS_PER_MONTH,
              Math.max(1, Math.floor(monthAccumRef.current * DAYS_PER_MONTH + 1e-6) + 1)
            );
            if (curDay >= DAYS_PER_MONTH) {
              monthsToAdvance = 1;
              nextRemainder = 0;
              monthAccumRef.current = 0;
            } else {
              nextRemainder = curDay / DAYS_PER_MONTH;
              monthAccumRef.current = Math.min(nextRemainder, 0.999);
              forceProgressSync = true;
            }
          }
        } else {
          dayStepAccumRef.current = 0;
          // At 1x speed: 1 month = 1.0s, strictly advancing 1 month at a time (never multi-month jumps).
          // At 2x/4x speeds: scale proportionally with per-tick cap matched to speed.
          const totalAccum = monthAccumRef.current + dtSec * speed;
          const wholeMonths = Math.floor(totalAccum);
          if (wholeMonths > 0) {
            const maxStep = speed <= 1 ? 1 : Math.min(4, Math.round(speed));
            monthsToAdvance = Math.min(maxStep, wholeMonths);
            nextRemainder = speed <= 1 ? 0 : Math.min(totalAccum - wholeMonths, 0.999);
            monthAccumRef.current = nextRemainder;
          } else {
            nextRemainder = Math.min(totalAccum, 0.999);
            monthAccumRef.current = nextRemainder;
          }
        }

        if (monthsToAdvance > 0) {
          try {
            let prevBurgSig = 0;
            const prevBurgs = curWorld.burgs || [];
            for (let bi = 0; bi < prevBurgs.length; bi++) {
              const b = prevBurgs[bi];
              const popTier = (b.population || 0) >= 25000 ? 3 : (b.population || 0) >= 8000 ? 2 : (b.population || 0) >= 2000 ? 1 : 0;
              const ownerHash = b.stateId ? b.stateId.charCodeAt(b.stateId.length - 1) : 0;
              prevBurgSig = (prevBurgSig * 31 + popTier + ownerHash * 7 + (b.isCapital ? 13 : 0)) | 0;
            }
            const prevBurgCount = prevBurgs.length;
            const stepped = advanceTimelineMonths(curWorld, monthsToAdvance, { mutateInPlace: true });
            const nextBurgs = stepped.burgs || [];
            let nextBurgSig = 0;
            for (let bi = 0; bi < nextBurgs.length; bi++) {
              const b = nextBurgs[bi];
              const popTier = (b.population || 0) >= 25000 ? 3 : (b.population || 0) >= 8000 ? 2 : (b.population || 0) >= 2000 ? 1 : 0;
              const ownerHash = b.stateId ? b.stateId.charCodeAt(b.stateId.length - 1) : 0;
              nextBurgSig = (nextBurgSig * 31 + popTier + ownerHash * 7 + (b.isCapital ? 13 : 0)) | 0;
            }
            if (nextBurgs.length !== prevBurgCount || nextBurgSig !== prevBurgSig) {
              stepped.burgRevision = (stepped.burgRevision || 0) + 1;
            }
            const updated = { ...stepped };
            const nextPhase = computeCanonicalPhase(updated.month, nextRemainder);
            const nextSeason = computeSeasonalState(nextPhase, undefined, updated.settings?.climateTemplate).currentSeason;
            const seasonChanged = nextSeason !== prevSeasonRef.current;
            prevSeasonRef.current = nextSeason;
            seasonPhaseRef.current = nextPhase;
            updated.currentSeason = nextSeason;
            if (seasonChanged) {
              const nextWeather =
                Math.random() < 0.2
                  ? generateSpontaneousAnomaly(nextSeason, updated, undefined, true)
                  : generateSeasonalWeather(nextSeason, updated, undefined, true);
              recordWeatherAndTriggerDrift(nextWeather, updated);
              updated.activeWeather = nextWeather;
              updated.activeWeatherMod = computeWeatherEconomyMod(nextWeather);
            }
            const pauseTrigger = detectAutoPauseTrigger(curWorld, updated, activeRules);
            if (pauseTrigger) {
              setPauseReason(pauseTrigger.reason);
              setIsPlaying(false);
              if (pauseTrigger.category === 'warDeclared') {
                playSfx('horn', { force: true });
              } else if (pauseTrigger.category === 'siegeEnded') {
                playSfx('siege_bell', { force: true });
              } else if (pauseTrigger.category === 'succession') {
                playSfx('solemn', { force: true });
              } else if (pauseTrigger.category === 'bankruptcy') {
                playSfx('blight', { force: true });
              } else if (pauseTrigger.category === 'courtDecision') {
                playSfx('parchment', { force: true });
              } else {
                playSfx('bell', { force: true });
              }
            }
            worldRef.current = updated;
            lastProgressSyncAtRef.current = now;
            // Reset clock baseline after heavy step so simulation compute time never triggers multi-month catch-up
            lastTickAt = Date.now();
            startTransition(() => {
              setMonthProgress(nextRemainder);
              setSeasonPhase(nextPhase);
              setWorld(updated);
            });
          } catch (err) {
            console.error('Simulation tick recovered without losing world:', err);
            setPauseReason('Paused after simulation error');
            setIsPlaying(false);
          }
        } else if (!isHidden && (forceProgressSync || now - lastProgressSyncAtRef.current >= 220)) {
          // Skip purely visual sub-month progress bar repaints while tab is hidden
          lastProgressSyncAtRef.current = now;
          const nextPhase = computeCanonicalPhase(curWorld.month, nextRemainder);
          seasonPhaseRef.current = nextPhase;
          startTransition(() => {
            setMonthProgress(nextRemainder);
            setSeasonPhase(nextPhase);
          });
        }
      } finally {
        isSteppingRef.current = false;
      }
    };

    let worker: Worker | null = null;
    let workerUrl: string | null = null;
    let fallbackTimer: number | null = null;

    if (typeof Worker !== 'undefined' && typeof Blob !== 'undefined' && typeof URL !== 'undefined') {
      try {
        const blob = new Blob(
          [
            `let id = null;
             self.onmessage = function(e) {
               if (e.data && e.data.cmd === 'start') {
                 if (id !== null) clearInterval(id);
                 id = setInterval(function() { self.postMessage(0); }, e.data.ms || 80);
               } else if (e.data && e.data.cmd === 'stop') {
                 if (id !== null) { clearInterval(id); id = null; }
               }
             };`,
          ],
          { type: 'application/javascript' }
        );
        workerUrl = URL.createObjectURL(blob);
        worker = new Worker(workerUrl);
        worker.onmessage = () => runTick();
        worker.onerror = () => {
          if (disposed || fallbackTimer !== null) return;
          fallbackTimer = window.setInterval(runTick, TICK_MS);
        };
        worker.postMessage({ cmd: 'start', ms: TICK_MS });
      } catch {
        worker = null;
        if (workerUrl) {
          URL.revokeObjectURL(workerUrl);
          workerUrl = null;
        }
      }
    }

    if (!worker) {
      fallbackTimer = window.setInterval(runTick, TICK_MS);
    }

    return () => {
      disposed = true;
      if (worker) {
        try {
          worker.postMessage({ cmd: 'stop' });
          worker.terminate();
        } catch {
          // Ignore teardown errors
        }
      }
      if (workerUrl) {
        try {
          URL.revokeObjectURL(workerUrl);
        } catch {
          // Ignore revoke errors
        }
      }
      if (fallbackTimer !== null) {
        window.clearInterval(fallbackTimer);
      }
      isSteppingRef.current = false;
    };
  }, [isPlaying, computeCanonicalPhase]);

  const seasonalState = useMemo(
    () => computeSeasonalState(seasonPhase, world.activeWeather, world.settings?.climateTemplate),
    [seasonPhase, world.activeWeather, world.settings?.climateTemplate]
  );
  const currentSeason = seasonalState.currentSeason;

  useEffect(() => {
    void hydrateUploadedSoundtracks();
  }, []);

  useEffect(() => {
    if (showLandingScreen) {
      setMusicMood('title');
      return;
    }
    setAmbientScene('map', currentSeason);
    const hasActiveWar = (world.activeWars || []).length > 0;
    const isCrisis =
      world.climateEpoch?.type === 'Great Frost' ||
      world.climateEpoch?.type === 'Prolonged Drought' ||
      (world.epidemics || []).length > 0;
    const isCourtView =
      activeTab === 'court' ||
      activeTab === 'feudal' ||
      activeTab === 'houses' ||
      activeTab === 'v17' ||
      activeTab === 'chronicles' ||
      activeTab === 'sagas' ||
      activeTab === 'compendium';
    const nextMood: MusicMood = hasActiveWar
      ? 'war'
      : isCrisis
      ? 'crisis'
      : isCourtView
      ? 'court'
      : 'peace';
    setMusicMood(nextMood);
  }, [showLandingScreen, currentSeason, activeTab, world.activeWars, world.climateEpoch?.type, world.epidemics]);

  useEffect(() => {
    setAudioRuntimeState({
      isFastForward: isPlaying && simSpeed >= 4,
      isOverlayMuffled: isCompendiumOpen || isWikiOpen,
    });
  }, [isPlaying, simSpeed, isCompendiumOpen, isWikiOpen]);

  const activeRealm = useMemo(() => {
    const directRealm = selectedRealmId ? entityLookups.realmById.get(selectedRealmId) : undefined;
    if (directRealm) return directRealm;
    const selCounty = selectedCountyId ? entityLookups.countyById.get(selectedCountyId) : undefined;
    if (selCounty) {
      const fromCounty = entityLookups.realmById.get(selCounty.realmId);
      if (fromCounty) return fromCounty;
    }
    const selBurg = selectedBurgId ? entityLookups.burgById.get(selectedBurgId) : undefined;
    if (selBurg) {
      const fromBurg = entityLookups.realmById.get(selBurg.stateId);
      if (fromBurg) return fromBurg;
    }
    const selChar = selectedCharacterId ? entityLookups.charById.get(selectedCharacterId) : undefined;
    if (selChar) {
      const fromChar = entityLookups.realmById.get(selChar.realmId);
      if (fromChar) return fromChar;
    }
    return resolvePlayerRealm(world) || world.realms?.[0];
  }, [world, entityLookups, selectedRealmId, selectedCountyId, selectedBurgId, selectedCharacterId]);

  const activeCounty = useMemo(() => {
    const direct = selectedCountyId ? entityLookups.countyById.get(selectedCountyId) : undefined;
    if (direct) return direct;
    const selBurg = selectedBurgId ? entityLookups.burgById.get(selectedBurgId) : undefined;
    if (selBurg?.countyId) {
      const fromBurg = entityLookups.countyById.get(selBurg.countyId);
      if (fromBurg) return fromBurg;
    }
    const selChar = selectedCharacterId ? entityLookups.charById.get(selectedCharacterId) : undefined;
    if (selChar?.countyId) {
      const fromChar = entityLookups.countyById.get(selChar.countyId);
      if (fromChar) return fromChar;
    }
    if (activeRealm) {
      const realmCounty =
        world.counties?.find(
          (c) => c.realmId === activeRealm.id && (c.tier === 'Duchy' || c.name.includes('Duchy'))
        ) || world.counties?.find((c) => c.realmId === activeRealm.id);
      if (realmCounty) return realmCounty;
    }
    return world.counties?.[0];
  }, [world.counties, entityLookups, selectedCountyId, selectedBurgId, selectedCharacterId, activeRealm]);

  const activeBurg = useMemo(() => {
    const direct = selectedBurgId ? entityLookups.burgById.get(selectedBurgId) : undefined;
    if (direct) return direct;

    // Resolve the primary/largest settlement inside the selected County or Duchy
    if (activeCounty && world.burgs?.length) {
      const isDuchy = activeCounty.tier === 'Duchy' || activeCounty.name.includes('Duchy');
      const memberCountyIds = new Set<string>([activeCounty.id]);
      if (isDuchy && activeCounty.duchyId) {
        for (const c of world.counties || []) {
          if (c.duchyId === activeCounty.duchyId) memberCountyIds.add(c.id);
        }
      }
      const inTerritory = world.burgs
        .filter(
          (b) =>
            (b.countyId && memberCountyIds.has(b.countyId)) ||
            (activeCounty.baronyBurgIds && activeCounty.baronyBurgIds.includes(b.id)) ||
            b.id === activeCounty.capitalBurgId
        )
        .sort(
          (a, b) =>
            (b.isCapital ? 100000 : 0) +
            (b.id === activeCounty.capitalBurgId ? 50000 : 0) +
            (b.population || 0) -
            ((a.isCapital ? 100000 : 0) +
              (a.id === activeCounty.capitalBurgId ? 50000 : 0) +
              (a.population || 0))
        );
      if (inTerritory[0]) return inTerritory[0];
    }

    // Fallback to the capital or largest settlement of the active Realm
    if (activeRealm && world.burgs?.length) {
      const realmBurgs = world.burgs
        .filter((b) => b.stateId === activeRealm.id)
        .sort(
          (a, b) =>
            (b.isCapital ? 100000 : 0) + (b.population || 0) - ((a.isCapital ? 100000 : 0) + (a.population || 0))
        );
      if (realmBurgs[0]) return realmBurgs[0];
    }

    return world.burgs?.[0];
  }, [world.burgs, world.counties, entityLookups, selectedBurgId, activeCounty, activeRealm]);

  const activeChar = useMemo(() => {
    const direct = selectedCharacterId ? entityLookups.charById.get(selectedCharacterId) : undefined;
    if (direct) return direct;
    if (activeBurg?.ownerId) {
      const burgOwner = entityLookups.charById.get(activeBurg.ownerId);
      if (burgOwner && burgOwner.isAlive !== false) return burgOwner;
    }
    if (activeCounty?.rulerId) {
      const countyLord = entityLookups.charById.get(activeCounty.rulerId);
      if (countyLord && countyLord.isAlive !== false) return countyLord;
    }
    if (activeRealm?.rulerId) {
      const realmMonarch = entityLookups.charById.get(activeRealm.rulerId);
      if (realmMonarch && realmMonarch.isAlive !== false) return realmMonarch;
    }
    const worldMonarch = world.monarchId ? entityLookups.charById.get(world.monarchId) : undefined;
    if (worldMonarch && worldMonarch.isAlive !== false) return worldMonarch;
    return (
      world.characters?.find((c) => c.isAlive !== false) ||
      world.characters?.[0]
    );
  }, [world.characters, world.monarchId, entityLookups, selectedCharacterId, activeBurg, activeCounty, activeRealm]);

  const runAsyncWorldGeneration = useCallback(
    (nextSettings: WorldState['settings'], options?: { banner?: string; clearDrafts?: boolean }) => {
      const runId = ++warmupRunIdRef.current;
      const targetYear = nextSettings.year ?? 1042;
      if (warmupFadeTimerRef.current !== null) {
        window.clearTimeout(warmupFadeTimerRef.current);
        warmupFadeTimerRef.current = null;
      }
      setIsPlaying(false);
      monthAccumRef.current = 0;
      setMonthProgress(0);
      setWarmupOverlay({
        active: true,
        fading: false,
        title: 'Charting continents & realms',
        subtitle: 'Sculpting continents, rivers, and realms',
        percent: 4,
        currentYear: targetYear - 10,
        targetYear,
        completedYears: 0,
        totalYears: 10,
      });

      void generateWorldWithWarmupProgress(
        nextSettings,
        (p) => {
          if (warmupRunIdRef.current !== runId) return;
          applyWarmupProgress(p);
        },
        () => warmupRunIdRef.current !== runId
      ).then((newWorld) => {
        if (warmupRunIdRef.current !== runId) return;
        setWorld(newWorld);
        setSelectedBurgId(null);
        setSelectedCharacterId(null);
        setSelectedRealmId(null);
        setSelectedCountyId(null);
        setSelectedArmyId(null);
        setBrushUndoStack([]);
        setBrushRedoStack([]);
        if (options?.clearDrafts) {
          setDraftRiverPoints([]);
          setDraftRoutePoints([]);
          setDraftBorderPoints([]);
          setIsToolsMenuOpen(false);
        }
        if (options?.banner) {
          showStatusBanner(options.banner);
        }
        window.setTimeout(() => {
          dismissWarmupOverlay(runId);
        }, 180);
      });
    },
    [applyWarmupProgress, dismissWarmupOverlay]
  );

  const handleRegenerateFromSeed = (seedOverride?: string) => {
    const cleanSeed =
      (seedOverride ?? String(world.settings.seed || '')).trim() ||
      generateWorldSeedFromNamingEngine();
    const isDifferentSeed = cleanSeed !== String(world.settings.seed || '').trim();
    runAsyncWorldGeneration(
      {
        ...world.settings,
        seed: cleanSeed,
        ...(isDifferentSeed ? { name: undefined, eraName: generateProceduralInitialEraName(cleanSeed) } : {}),
      },
      { banner: `World generated from seed: ${cleanSeed}`, clearDrafts: true }
    );
  };

  const handleRegenerateWorld = () => {
    handleRegenerateFromSeed(generateWorldSeedFromNamingEngine());
  };

  const handleCopySeedRaw = async () => {
    const seedVal = String(world.settings.seed);
    try {
      await navigator.clipboard.writeText(seedVal);
      showStatusBanner(`Copied seed "${seedVal}" to clipboard.`);
    } catch {
      showStatusBanner(`Current World Seed: ${seedVal}`);
    }
  };

  const handleCopySeedLink = async () => {
    const seedVal = String(world.settings.seed);
    const tplVal = world.settings.template || 'Continents';
    if (isElectronDesktop()) {
      const token = `seed:${seedVal}|template:${tplVal}`;
      try {
        await navigator.clipboard.writeText(token);
        showStatusBanner(`Copied world seed token (${token}) to clipboard.`);
      } catch {
        showStatusBanner(`World Seed Token: ${token}`);
      }
      return;
    }
    const url = new URL(window.location.href);
    url.searchParams.set('seed', seedVal);
    url.searchParams.set('template', tplVal);
    try {
      await navigator.clipboard.writeText(url.toString());
      showStatusBanner('Copied shareable world seed link to clipboard.');
    } catch {
      showStatusBanner(`Seed URL: ?seed=${seedVal}&template=${encodeURIComponent(tplVal)}`);
    }
  };

  const handleSwitchAppMode = (nextMode: 'builder' | 'game') => {
    if (nextMode === 'builder') {
      setIsPlaying(false);
      if (typeof window === 'undefined' || window.innerWidth >= 1024) {
        setIsInspectorOpen(true);
      }
      setWorld((prev) => ({ ...prev, appMode: 'builder' }));
      showStatusBanner('World Builder Mode active — simulation paused for sculpting & editing.');
      return;
    }
    setHeraldryTarget(null);
    setDraftRiverPoints([]);
    setDraftRoutePoints([]);
    setDraftBorderPoints([]);
    setWorld((prev) => {
      const next = cloneWorldState(prev);
      if (!hasBaselineSlot(next.settings?.seed)) {
        if (saveBaselineSlot(next)) {
          setHasBaseline(true);
        }
      }
      next.appMode = 'game';
      if (next.settings?.terrainSim) {
        next.settings.terrainSim.brushMode = 'inspect';
      }
      try {
        reconcileFeudalHierarchy(next);
        recalculateFeudalDemesne(next);
        ensureEconomy(next);
      } catch {
        // Non-fatal sync safeguard
      }
      return next;
    });
    showStatusBanner('Grand Strategy Mode active — baseline snapshot saved for Day 1 rewind.');
  };

  const handleRewindToBaseline = () => {
    const parsed = loadBaselineSlot(world.settings?.seed);
    if (!parsed.ok || !parsed.world) {
      setHasBaseline(false);
      showStatusBanner('No Day 1 creation baseline saved yet.');
      return;
    }
    setIsPlaying(false);
    monthAccumRef.current = 0;
    setMonthProgress(0);
    setWorld({
      ...parsed.world,
      appMode: 'builder',
    });
    showStatusBanner(`Rewound world to Day 1 Creation Baseline (Year ${parsed.world.currentYear} AC).`);
  };

  const handleSaveCreationBaseline = () => {
    if (saveBaselineSlot(worldRef.current)) {
      setHasBaseline(true);
      showStatusBanner(`Saved current world state as Day 1 Creation Baseline (Year ${world.currentYear} AC).`);
    } else {
      showStatusBanner('Could not persist creation baseline in local storage.');
    }
  };

  const handleRenameWorldPlate = useCallback((nextName: string) => {
    const clean = nextName.trim();
    if (!clean) return;
    setWorld((prev) => ({
      ...prev,
      settings: { ...prev.settings, name: clean },
      paintRevision: (prev.paintRevision || 0) + 1,
    }));
    showStatusBanner(`Atlas plate renamed to "${clean}".`);
  }, [showStatusBanner]);

  const handleCloseInspector = useCallback(() => setIsInspectorOpen(false), []);
  const handleCloseCourtToOverview = useCallback(() => setActiveTab('overview'), []);
  const handleOpenCompendiumForEntity = useCallback((entityId: string | null) => {
    setCompendiumEntityId(entityId);
    setIsCompendiumOpen(true);
  }, []);
  const handleWeaveStoryForCharacter = useCallback((char: Character) => {
    setSelectedCharacterId(char.id);
    setActiveTab('sagas');
  }, []);

  const handleSagaCreated = (payload: GeneratedSagaPayload) => {
    setWorld((prev) => ({
      ...prev,
      sagas: [payload.story, ...prev.sagas.filter((s) => s.id !== payload.story.id)],
      loreEntities: [
        payload.loreEntity,
        ...prev.loreEntities.filter((e) => e.id !== payload.loreEntity.id),
      ],
      characters: payload.updatedCharacters,
    }));
  };

  return (
    <ErrorBoundary
      onResume={() => setIsPlaying(false)}
      onReloadSameSeed={() => handleRegenerateFromSeed(String(world.settings.seed))}
    >
      <div className="flex h-screen w-screen flex-col overflow-hidden bg-stone-950 font-sans text-stone-100 select-none">
        
        {/* ==================================================================== */}
        {/* STREAMLINED TOP BAR: BRAND · 4 WORKSPACES · SEARCH, INBOX & MENU     */}
        {/* ==================================================================== */}
        {(() => {
          const inboxItems = memoizedInboxItems;
          const unreadCount = inboxItems.filter((i) => !i.read).length;
          const urgentCount = inboxItems.filter((i) => i.priority === 'urgent').length;

          const playerRealmBar = world.playerRealmId
            ? world.realms?.find((r) => r.id === world.playerRealmId)
            : undefined;
          const playerRulerBar = playerRealmBar?.rulerId
            ? world.characters?.find((c) => c.id === playerRealmBar.rulerId && c.isAlive !== false)
            : undefined;
          const playerRankBar = playerRealmBar
            ? getRealmSovereignRank(playerRealmBar, playerRulerBar?.gender)
            : undefined;
          const pendingBarCount = playerRealmBar
            ? (world.pendingWorldEvents || []).filter((ev) => ev.realmId === playerRealmBar.id).length
            : 0;
          const activeWarBarCount = playerRealmBar
            ? (world.activeWars || []).filter(
                (wr) =>
                  wr.attackerRealmId === playerRealmBar.id ||
                  wr.defenderRealmId === playerRealmBar.id ||
                  (wr.attackerAlliedRealmIds || []).includes(playerRealmBar.id) ||
                  (wr.defenderAlliedRealmIds || []).includes(playerRealmBar.id)
              ).length
            : 0;
          const activeAutoPauseRules =
            uxPrefs.preferredPlaystyle === 'observer' ? uxPrefs.autoPauseObserver : uxPrefs.autoPauseRuler;

          const handleInboxFocus = (item: InboxItem) => {
            setReadInboxIds((prev) => new Set(prev).add(item.id));
            if (!item.target) return;
            setActiveTab('overview');
            if (item.target.type === 'realm') {
              const r = world.realms.find((x) => x.id === item.target!.id);
              if (r) {
                handleSelectRealm(r);
                mapCanvasRef.current?.centerOnRealm(r);
              }
            } else if (item.target.type === 'burg') {
              const b = resolveBurgForHoldingId(world, item.target.id) || world.burgs.find((x) => x.id === item.target!.id);
              if (b) {
                handleSelectBurg(b);
                mapCanvasRef.current?.centerOnBurg(b);
              }
            } else if (item.target.type === 'character') {
              const c = world.characters.find((x) => x.id === item.target!.id);
              if (c) handleSelectCharacter(c);
            } else if (item.target.type === 'army') {
              const a = (world.armies || []).find((x) => x.id === item.target!.id);
              if (a) {
                handleSelectArmy(a);
                const pos = getArmyPositionAtProgress(a);
                if (pos) mapCanvasRef.current?.centerOnPoint(pos.x, pos.y, 1.8);
              }
            }
          };

          const handleInboxAction = (item: InboxItem) => {
            setReadInboxIds((prev) => new Set(prev).add(item.id));
            if (item.actionKind === 'court_event') {
              setIsInboxOpen(false);
              setIsCourtEventModalOpen(true);
            } else if (item.actionKind === 'budget') {
              setIsInboxOpen(false);
              setUxPrefs((p) => ({ ...p, firstSteps: { ...p.firstSteps, reviewedBudget: true } }));
              setIsRoyalBudgetOpen(true);
            } else if (item.actionKind === 'war_panel') {
              setIsInboxOpen(false);
              if (playerRealmBar) handleSelectRealm(playerRealmBar);
              setActiveTab('v17');
            } else if (item.actionKind === 'chronicles') {
              setIsInboxOpen(false);
              setActiveTab('chronicles');
            } else {
              handleInboxFocus(item);
              setIsInboxOpen(false);
            }
          };

          const isRealmWorkspace =
            activeTab === 'court' || activeTab === 'feudal' || activeTab === 'v17' || activeTab === 'houses';
          const isWorldWorkspace = activeTab === 'economy' || activeTab === 'peoples';
          const isChroniclesWorkspace = activeTab === 'chronicles' || activeTab === 'sagas' || activeTab === 'compendium';

          return (
            <>
              <header className="z-30 flex h-13 shrink-0 items-center justify-between gap-4 border-b border-white/[0.08] bg-stone-950/95 px-3 sm:px-5 backdrop-blur-md">
                {/* Zone 1: Brand Wordmark */}
                <div className="flex items-center gap-2 shrink-0">
                  <img
                    src="/realmsmith-logo.png?v=2"
                    alt="RealmSmith"
                    className="h-7 w-7 object-contain shrink-0"
                    draggable={false}
                  />
                  <span className="hidden sm:inline font-cinzel text-sm sm:text-base font-bold tracking-wide text-amber-200 whitespace-nowrap shrink-0">
                    RealmSmith
                  </span>
                </div>

                {/* Zone 2: 4 Primary Workspace Destinations */}
                <nav className="flex flex-1 min-w-0 items-center justify-center gap-5 sm:gap-7 h-full">
                  {[
                    {
                      id: 'atlas' as const,
                      label: 'Atlas',
                      isActive: activeTab === 'overview',
                      onClick: () => setActiveTab('overview'),
                    },
                    {
                      id: 'realm' as const,
                      label: 'Realm',
                      isActive: isRealmWorkspace,
                      onClick: () => setActiveTab(lastRealmSubTabRef.current),
                    },
                    {
                      id: 'world' as const,
                      label: 'World',
                      isActive: isWorldWorkspace,
                      onClick: () => setActiveTab(lastWorldSubTabRef.current),
                    },
                    {
                      id: 'chronicles' as const,
                      label: 'Chronicles',
                      isActive: isChroniclesWorkspace,
                      onClick: () => {
                        if (!isChroniclesWorkspace) setActiveTab('chronicles');
                      },
                    },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={tab.onClick}
                      className={`h-full px-1 border-b-2 text-xs sm:text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        tab.isActive
                          ? 'border-amber-400 text-amber-200'
                          : 'border-transparent text-stone-400 hover:text-stone-100'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </nav>

                {/* Zone 3: Search, Unified Inbox & Menu */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsCommandPaletteOpen(true)}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs text-stone-300 hover:text-white hover:bg-white/[0.04] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    title="Search world (Cmd+K / Ctrl+K)"
                  >
                    <Search className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                    <span className="hidden md:inline">Search</span>
                    <kbd className="hidden lg:inline text-[10px] font-mono text-stone-500 ml-0.5">⌘K</kbd>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsInboxOpen((v) => !v)}
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      isInboxOpen
                        ? 'bg-stone-800 text-amber-200'
                        : urgentCount > 0
                        ? 'text-amber-200 hover:bg-white/[0.05]'
                        : 'text-stone-300 hover:text-white hover:bg-white/[0.04]'
                    }`}
                    title="Open Event Inbox (I)"
                  >
                    <Inbox className={`w-3.5 h-3.5 shrink-0 ${urgentCount > 0 ? 'text-amber-400' : 'text-stone-400'}`} />
                    <span className="hidden sm:inline">Inbox</span>
                    {unreadCount > 0 && (
                      <span
                        className={`font-mono text-[11px] tabular-nums ${
                          urgentCount > 0 ? 'text-rose-300 font-semibold' : 'text-stone-400'
                        }`}
                      >
                        {unreadCount}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => openWiki(null)}
                    className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs text-stone-300 hover:text-amber-200 hover:bg-white/[0.04] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    title="Atlas Wiki (F1)"
                    aria-label="Atlas Wiki"
                  >
                    <BookOpen className="w-3.5 h-3.5 text-amber-400/85 shrink-0" />
                    <span className="hidden lg:inline">Wiki</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openSettings('gameplay')}
                    className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs text-stone-300 hover:text-white hover:bg-white/[0.04] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    title="Settings"
                    aria-label="Settings"
                  >
                    <Settings className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                    <span className="hidden lg:inline">Settings</span>
                  </button>

                  <div className="relative shrink-0">
                    <button
                      type="button"
                      onClick={() => setIsToolsMenuOpen((v) => !v)}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-white/[0.1] bg-stone-900/90 hover:bg-stone-800 text-xs text-stone-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      title="Menu, Save/Load, Ledger, Compendium & World Tools"
                    >
                      <span>Menu</span>
                      <ChevronDown className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                    </button>

                    {isToolsMenuOpen && (
                      <div className="fixed inset-x-3 top-14 sm:inset-auto sm:absolute sm:right-0 sm:top-full sm:mt-2 w-auto sm:w-72 rounded-xl border border-white/[0.1] bg-stone-950/98 p-3.5 shadow-2xl backdrop-blur-xl z-50 space-y-3">
                        <div className="space-y-1">
                          <button
                            type="button"
                            onClick={() => {
                              setIsToolsMenuOpen(false);
                              setCompendiumEntityId(null);
                              setIsCompendiumOpen(true);
                            }}
                            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-amber-600/15 hover:bg-amber-600/25 text-amber-200 text-xs font-medium text-left transition-colors cursor-pointer"
                          >
                            <BookOpen className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            <span>Open Compendium</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setIsToolsMenuOpen(false);
                              setIsSaveLoadOpen(true);
                            }}
                            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-stone-900 text-stone-200 text-xs text-left transition-colors cursor-pointer"
                          >
                            <Save className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                            <span>Save / Load World</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setIsToolsMenuOpen(false);
                              setIsLedgerOpen(true);
                            }}
                            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-stone-900 text-stone-200 text-xs text-left transition-colors cursor-pointer"
                          >
                            <Table2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            <span>Grand World Ledger (⌘L)</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setIsToolsMenuOpen(false);
                              setUxPrefs((p) => ({ ...p, outlinerPinned: !p.outlinerPinned }));
                            }}
                            className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg hover:bg-stone-900 text-stone-200 text-xs text-left transition-colors cursor-pointer"
                          >
                            <span className="inline-flex items-center gap-2">
                              <Pin className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                              <span>Map Outliner (O)</span>
                            </span>
                            <span className="font-mono text-[10px] text-amber-300">
                              {uxPrefs.outlinerPinned ? 'On' : 'Off'}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setIsToolsMenuOpen(false);
                              openWiki(null);
                            }}
                            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-stone-900 text-stone-200 text-xs text-left transition-colors cursor-pointer"
                          >
                            <BookOpen className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            <span>Atlas Wiki (F1)</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setIsToolsMenuOpen(false);
                              openSettings('gameplay');
                            }}
                            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-stone-900 text-stone-200 text-xs text-left transition-colors cursor-pointer"
                          >
                            <Settings className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                            <span>Settings</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setIsToolsMenuOpen(false);
                              setIsShortcutsOpen(true);
                            }}
                            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-stone-900 text-stone-200 text-xs text-left transition-colors cursor-pointer"
                          >
                            <Keyboard className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                            <span>Keyboard Shortcuts (?)</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setIsToolsMenuOpen(false);
                              setIsPlaying(false);
                              setShowLandingScreen(true);
                            }}
                            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-stone-900 text-stone-200 text-xs text-left transition-colors cursor-pointer"
                          >
                            <Home className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                            <span>Main Menu</span>
                          </button>
                        </div>

                        <div className="pt-2.5 border-t border-white/[0.08] space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-semibold text-amber-200">World Seed</span>
                            <button
                              type="button"
                              onClick={() => setIsToolsMenuOpen(false)}
                              className="text-stone-400 hover:text-white text-xs cursor-pointer p-0.5"
                              aria-label="Close menu"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <input
                            type="text"
                            value={seedInputDraft}
                            onChange={(e) => setSeedInputDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                handleRegenerateFromSeed(seedInputDraft);
                                setIsToolsMenuOpen(false);
                              }
                            }}
                            placeholder="Enter world seed..."
                            className="w-full px-2.5 py-1.5 rounded-lg bg-stone-900 border border-white/[0.1] font-mono text-xs text-stone-100 focus:outline-none focus:border-amber-500"
                          />
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                handleRegenerateFromSeed(seedInputDraft);
                                setIsToolsMenuOpen(false);
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-semibold transition-colors cursor-pointer"
                            >
                              Load Seed
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                handleRegenerateWorld();
                                setIsToolsMenuOpen(false);
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-200 text-[11px] font-medium transition-colors cursor-pointer"
                            >
                              Random Seed
                            </button>
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={handleCopySeedRaw}
                              className="px-2 py-1 rounded bg-stone-900 hover:bg-stone-800 text-stone-300 text-[11px] font-mono transition-colors cursor-pointer"
                            >
                              Copy Seed
                            </button>
                            <button
                              type="button"
                              onClick={handleCopySeedLink}
                              className="px-2 py-1 rounded bg-stone-900 hover:bg-stone-800 text-stone-300 text-[11px] font-mono transition-colors cursor-pointer"
                            >
                              Copy URL
                            </button>
                          </div>
                        </div>

                        <div className="pt-2.5 border-t border-white/[0.08] space-y-1">
                          {world.appMode !== 'builder' && activeRealm && (
                            <button
                              type="button"
                              onClick={() => {
                                setIsToolsMenuOpen(false);
                                setUxPrefs((p) => ({ ...p, firstSteps: { ...p.firstSteps, reviewedBudget: true } }));
                                setIsRoyalBudgetOpen(true);
                              }}
                              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-stone-900 text-amber-200 text-xs text-left transition-colors cursor-pointer"
                            >
                              <Coins className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                              <span>Royal Budget &amp; Crown Fisc</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setIsToolsMenuOpen(false);
                              setIsMapExportOpen(true);
                            }}
                            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-stone-900 text-stone-200 text-xs text-left transition-colors cursor-pointer"
                          >
                            <ImageIcon className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                            <span>Export Map (PNG / SVG)</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setIsToolsMenuOpen(false);
                              setIsModManagerOpen(true);
                            }}
                            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-stone-900 text-stone-200 text-xs text-left transition-colors cursor-pointer"
                          >
                            <Package className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            <span>Mod Manager</span>
                          </button>
                          {getInstalledOptionalPlugins().length > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setIsToolsMenuOpen(false);
                                setIsOptionalModulesOpen(true);
                              }}
                              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-stone-900 text-stone-200 text-xs text-left transition-colors cursor-pointer"
                            >
                              <Sliders className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                              <span>Optional Modules</span>
                            </button>
                          )}
                          {world.appMode === 'builder' && (
                            <button
                              type="button"
                              onClick={() => {
                                handleSaveCreationBaseline();
                                setIsToolsMenuOpen(false);
                              }}
                              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-stone-900 text-amber-200 text-xs text-left transition-colors cursor-pointer"
                            >
                              <Save className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                              <span>Save Day-1 Baseline</span>
                            </button>
                          )}
                          {hasBaseline && (
                            <button
                              type="button"
                              onClick={() => {
                                handleRewindToBaseline();
                                setIsToolsMenuOpen(false);
                              }}
                              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-stone-900 text-stone-300 text-xs text-left transition-colors cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                              <span>Rewind to Baseline</span>
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </header>

              {/* Contextual Sovereign Ribbon (flat, unified, plain-English tooltips) */}
              {activeTab === 'overview' && world.appMode !== 'builder' && playerRealmBar && (
                <div className="z-20 flex h-9 shrink-0 items-center justify-between gap-3 border-b border-white/[0.06] bg-stone-950/90 px-3 sm:px-5 text-xs overflow-x-auto no-scrollbar">
                  <div className="flex items-center gap-3 sm:gap-4 shrink-0">
                    <button
                      type="button"
                      onClick={() => setIsAssumeLeadershipOpen(true)}
                      className="flex items-center gap-2 text-amber-100 hover:text-amber-200 font-medium whitespace-nowrap cursor-pointer"
                      title="Switch realm or enter observer mode"
                    >
                      <HeraldryShield
                        coatOfArms={playerRealmBar.heraldry}
                        seed={`${playerRealmBar.id}_${playerRealmBar.name}`}
                        size={16}
                      />
                      <span>{playerRealmBar.name}</span>
                      <ChevronDown className="w-3 h-3 text-stone-500" />
                    </button>

                    <span className="text-stone-700" aria-hidden="true">|</span>

                    {playerRulerBar && (
                      <>
                        <RichTooltip
                          placement="bottom"
                          content={{
                            label: `${playerRankBar?.rankTitle || 'Ruler'} ${playerRulerBar.name}`,
                            value: `Age ${playerRulerBar.age}`,
                            summary: 'Your reigning sovereign. Prestige builds diplomatic authority; high stress risks poor judgment or mental breaks.',
                            breakdown: [
                              { label: 'Prestige', value: Math.round(playerRulerBar.prestige || 0).toLocaleString(), tone: 'positive' },
                              {
                                label: 'Stress',
                                value: `${Math.round(playerRulerBar.stress || 0)} / 100`,
                                tone: (playerRulerBar.stress || 0) >= 60 ? 'negative' : (playerRulerBar.stress || 0) >= 35 ? 'warning' : 'neutral',
                              },
                            ],
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => handleSelectCharacter(playerRulerBar)}
                            className="inline-flex items-center gap-2 text-stone-200 hover:text-amber-200 whitespace-nowrap cursor-pointer"
                          >
                            <span className="font-medium truncate max-w-[170px]">
                              {playerRankBar?.rankTitle} {playerRulerBar.name}
                            </span>
                            <span className="hidden lg:inline text-[11px] font-mono tabular-nums text-stone-400">
                              Prestige {Math.round(playerRulerBar.prestige || 0).toLocaleString()}
                            </span>
                            {(playerRulerBar.stress || 0) >= 40 && (
                              <span
                                className={`hidden md:inline text-[11px] font-mono tabular-nums ${
                                  (playerRulerBar.stress || 0) >= 60 ? 'text-rose-400' : 'text-amber-300'
                                }`}
                              >
                                Stress {Math.round(playerRulerBar.stress || 0)}
                              </span>
                            )}
                          </button>
                        </RichTooltip>
                        <span className="text-stone-700 hidden sm:inline" aria-hidden="true">·</span>
                      </>
                    )}

                    {(() => {
                      const hudBankrupt = (playerRealmBar.budget?.bankruptcyUntilYear || 0) > world.currentYear;
                      const rep = playerRealmBar.budget?.lastReport;
                      const hudNet = rep?.netBalance;
                      const taxRev = rep
                        ? (rep.domainTax || 0) + (rep.vassalTax || 0) + (rep.scutageAndAidsIncome || 0)
                        : 0;
                      const tradeRev = rep
                        ? (rep.customsTariffs || 0) + (rep.mintingIncome || 0) + (rep.tributeIncome || 0)
                        : 0;
                      const milExp = rep
                        ? (rep.armyMaintenance || 0) + (rep.castleAndGarrisonUpkeep || 0) + (rep.armsAndSuppliesUpkeep || 0)
                        : 0;
                      return (
                        <RichTooltip
                          placement="bottom"
                          content={{
                            label: 'Crown Treasury',
                            value: `${Math.round(playerRealmBar.treasury || 0).toLocaleString()}g`,
                            summary: hudBankrupt
                              ? `Defaulted until Year ${playerRealmBar.budget?.bankruptcyUntilYear}. Credit is suspended and morale ceilings are halved.`
                              : 'Available coin for diplomacy, construction, army upkeep, and war logistics.',
                            breakdown: rep
                              ? [
                                  { label: 'Taxes & Vassals', value: `+${Math.round(taxRev).toLocaleString()}g`, tone: 'positive' as const },
                                  { label: 'Tariffs & Mint', value: `+${Math.round(tradeRev).toLocaleString()}g`, tone: 'positive' as const },
                                  { label: 'Army & Garrisons', value: `-${Math.round(milExp).toLocaleString()}g`, tone: 'negative' as const },
                                  { label: 'Monthly Net', value: `${hudNet! >= 0 ? '+' : ''}${Math.round(hudNet!).toLocaleString()}g/mo`, tone: hudNet! >= 0 ? 'positive' as const : 'negative' as const },
                                ]
                              : undefined,
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setUxPrefs((p) => ({ ...p, firstSteps: { ...p.firstSteps, reviewedBudget: true } }));
                              setIsRoyalBudgetOpen(true);
                            }}
                            className={`inline-flex items-center gap-1.5 font-mono tabular-nums whitespace-nowrap cursor-pointer ${
                              hudBankrupt ? 'text-rose-300' : 'text-amber-200 hover:text-amber-100'
                            }`}
                          >
                            <span className="font-sans text-stone-400">Treasury</span>
                            <span>{Math.round(playerRealmBar.treasury || 0).toLocaleString()}g</span>
                            {typeof hudNet === 'number' && (
                              <span className={hudNet >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                                {hudNet >= 0 ? '+' : ''}{Math.round(hudNet)}/mo
                              </span>
                            )}
                            {hudBankrupt && <AlertTriangle className="w-3 h-3 text-rose-400" />}
                          </button>
                        </RichTooltip>
                      );
                    })()}
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    {playerRulerBar && (
                      <button
                        type="button"
                        onClick={() => {
                          setUxPrefs((p) => ({ ...p, firstSteps: { ...p.firstSteps, resolvedDecision: true } }));
                          setIsCourtEventModalOpen(true);
                        }}
                        className={`inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                          pendingBarCount > 0 ? 'text-amber-300 font-semibold' : 'text-stone-400 hover:text-stone-200'
                        }`}
                      >
                        <Feather className="w-3 h-3 text-amber-400" />
                        <span>Decisions{pendingBarCount > 0 ? ` (${pendingBarCount})` : ''}</span>
                      </button>
                    )}
                    {activeWarBarCount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          handleSelectRealm(playerRealmBar);
                          setActiveTab('v17');
                        }}
                        className="inline-flex items-center gap-1.5 text-rose-300 hover:text-rose-200 font-semibold whitespace-nowrap cursor-pointer"
                      >
                        <Swords className="w-3 h-3 text-rose-400" />
                        <span className="font-mono tabular-nums">
                          {activeWarBarCount} {activeWarBarCount === 1 ? 'War' : 'Wars'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* World Sub-Navigation Bar (when viewing Economy or Peoples & Faiths) */}
              {isWorldWorkspace && (
                <div className="z-20 flex h-9 shrink-0 items-center justify-between border-b border-white/[0.08] bg-stone-950 px-5">
                  <div className="flex items-center gap-5 h-full">
                    {[
                      { id: 'economy' as const, label: 'Trade & Economy' },
                      { id: 'peoples' as const, label: 'Peoples & Faiths' },
                    ].map((sub) => (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => setActiveTab(sub.id)}
                        className={`h-full border-b-2 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          activeTab === sub.id
                            ? 'border-amber-400 text-amber-200'
                            : 'border-transparent text-stone-400 hover:text-stone-200'
                        }`}
                      >
                        {sub.label}
                      </button>
                    ))}
                  </div>
                  <span className="text-[11px] font-mono tabular-nums text-stone-500">
                    Year {world.currentYear} AC
                  </span>
                </div>
              )}

              {/* Inbox Drawer */}
              <InboxDrawer
                isOpen={isInboxOpen}
                onClose={() => setIsInboxOpen(false)}
                items={inboxItems}
                onFocusItem={handleInboxFocus}
                onActionItem={handleInboxAction}
                onDismissItem={(id) => setDismissedInboxIds((prev) => new Set(prev).add(id))}
                onClearDigest={() => {
                  setDismissedInboxIds((prev) => {
                    const next = new Set(prev);
                    for (const item of inboxItems) {
                      if (item.priority === 'digest') next.add(item.id);
                    }
                    return next;
                  });
                }}
                onMarkAllRead={() => {
                  setReadInboxIds((prev) => {
                    const next = new Set(prev);
                    for (const item of inboxItems) next.add(item.id);
                    return next;
                  });
                }}
                isOutlinerPinned={uxPrefs.outlinerPinned}
                onToggleOutlinerPin={() =>
                  setUxPrefs((p) => ({ ...p, outlinerPinned: !p.outlinerPinned }))
                }
              />

              {/* Keyboard Shortcuts Reference */}
              <KeyboardShortcutsModal
                isOpen={isShortcutsOpen}
                onClose={() => setIsShortcutsOpen(false)}
              />

              {/* Non-Blocking Onboarding Prompt & First Steps Checklist */}
              <OnboardingPrompt
                visible={
                  !uxPrefs.onboardingCompleted &&
                  !showLandingScreen &&
                  !showStartupSplash &&
                  !warmupOverlay.active &&
                  activeTab === 'overview'
                }
                onChooseRuler={() => {
                  setUxPrefs((p) => ({
                    ...p,
                    preferredPlaystyle: 'ruler',
                    onboardingCompleted: true,
                  }));
                  handleSwitchAppMode('game');
                  if (!world.playerRealmId) setIsAssumeLeadershipOpen(true);
                }}
                onChooseObserver={() => {
                  setUxPrefs((p) => ({
                    ...p,
                    preferredPlaystyle: 'observer',
                    onboardingCompleted: true,
                  }));
                  handleSwitchAppMode('game');
                  handleEnterObserverMode();
                }}
                onChooseBuilder={() => {
                  setUxPrefs((p) => ({
                    ...p,
                    onboardingCompleted: true,
                  }));
                  handleSwitchAppMode('builder');
                }}
                onDismiss={() => setUxPrefs((p) => ({ ...p, onboardingCompleted: true }))}
              />

              <FirstStepsChecklist
                visible={
                  uxPrefs.onboardingCompleted &&
                  !uxPrefs.checklistDismissed &&
                  uxPrefs.preferredPlaystyle === 'ruler' &&
                  Boolean(playerRealmBar) &&
                  world.appMode === 'game' &&
                  activeTab === 'overview' &&
                  !(
                    uxPrefs.firstSteps.reviewedBudget &&
                    uxPrefs.firstSteps.inspectedCapital &&
                    uxPrefs.firstSteps.resolvedDecision
                  )
                }
                realmName={playerRealmBar?.name || 'Realm'}
                progress={uxPrefs.firstSteps}
                onOpenBudget={() => {
                  setUxPrefs((p) => ({ ...p, firstSteps: { ...p.firstSteps, reviewedBudget: true } }));
                  setIsRoyalBudgetOpen(true);
                }}
                onInspectCapital={() => {
                  const cap = playerRealmBar
                    ? world.burgs.find((b) => b.id === playerRealmBar.capitalBurgId)
                    : undefined;
                  if (cap) {
                    handleSelectBurg(cap);
                    mapCanvasRef.current?.centerOnBurg(cap);
                    setIsInspectorOpen(true);
                  }
                  setUxPrefs((p) => ({ ...p, firstSteps: { ...p.firstSteps, inspectedCapital: true } }));
                }}
                onOpenDecision={() => {
                  setUxPrefs((p) => ({ ...p, firstSteps: { ...p.firstSteps, resolvedDecision: true } }));
                  setIsCourtEventModalOpen(true);
                }}
                onDismiss={() => setUxPrefs((p) => ({ ...p, checklistDismissed: true }))}
              />
            </>
          );
        })()}

        {/* ==================================================================== */}
        {/* MAIN VIEWPORT CANVAS                                                 */}
        {/* ==================================================================== */}
        <div className="relative flex flex-1 overflow-hidden no-print">
          
          {/* CONSOLIDATED CHRONICLES, SAGA STUDIO & COMPENDIUM WORKSPACE */}
          {(activeTab === 'chronicles' || activeTab === 'sagas' || activeTab === 'compendium') && (
            <div className="flex-1 flex flex-col overflow-hidden">
              <div className="flex h-10 shrink-0 items-center justify-between border-b border-white/[0.08] bg-stone-950 px-6">
                <div className="flex items-center gap-5 h-full">
                  <button
                    type="button"
                    onClick={() => setActiveTab('chronicles')}
                    className={`flex items-center gap-1.5 h-full border-b-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      activeTab === 'chronicles'
                        ? 'border-amber-400 text-amber-200'
                        : 'border-transparent text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    <History className="w-3.5 h-3.5 shrink-0" />
                    <span>Historical Annals</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('sagas')}
                    className={`flex items-center gap-1.5 h-full border-b-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      activeTab === 'sagas'
                        ? 'border-amber-400 text-amber-200'
                        : 'border-transparent text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    <Feather className="w-3.5 h-3.5 shrink-0" />
                    <span>Saga Studio</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCompendiumEntityId(null);
                      setActiveTab('compendium');
                    }}
                    className={`flex items-center gap-1.5 h-full border-b-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      activeTab === 'compendium'
                        ? 'border-amber-400 text-amber-200'
                        : 'border-transparent text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    <BookOpen className="w-3.5 h-3.5 shrink-0" />
                    <span>Compendium</span>
                  </button>
                </div>
                <span className="text-[11px] font-mono tabular-nums text-stone-500 hidden sm:inline">
                  Year {world.currentYear} AC
                </span>
              </div>

              {activeTab === 'chronicles' ? (
                <ChroniclesView
                  world={world}
                  initialSearchQuery={chronicleDeepQuery}
                  savedIds={uxPrefs.savedChronicleIds}
                  onToggleSaveId={(id) => {
                    setUxPrefs((p) => {
                      const has = p.savedChronicleIds.includes(id);
                      return {
                        ...p,
                        savedChronicleIds: has
                          ? p.savedChronicleIds.filter((x) => x !== id)
                          : [id, ...p.savedChronicleIds].slice(0, 200),
                      };
                    });
                  }}
                  readerMeasure={uxPrefs.readerMeasure}
                  readerFontSize={uxPrefs.readerFontSize}
                  onChangeReaderMeasure={(readerMeasure) =>
                    setUxPrefs((p) => ({ ...p, readerMeasure }))
                  }
                  onChangeReaderFontSize={(readerFontSize) =>
                    setUxPrefs((p) => ({ ...p, readerFontSize }))
                  }
                  onSelectRealmById={(realmId) => {
                    const r = world.realms.find((realm) => realm.id === realmId);
                    if (r) {
                      handleSelectRealm(r);
                      mapCanvasRef.current?.centerOnRealm(r);
                    }
                    setActiveTab('overview');
                  }}
                  onSelectCharacterById={(charId) => {
                    const c = world.characters.find((ch) => ch.id === charId);
                    if (c) {
                      handleSelectCharacter(c);
                      setIsInspectorOpen(true);
                    }
                    setActiveTab('overview');
                  }}
                  onOpenHouse={handleOpenHouse}
                  onTriggerCourtEvent={() => setIsCourtEventModalOpen(true)}
                  onOpenCompendiumForEntity={(entityId) => {
                    setCompendiumEntityId(entityId);
                    setActiveTab('compendium');
                  }}
                />
              ) : activeTab === 'sagas' ? (
                <SagaWeaver
                  world={world}
                  onSagaCreated={handleSagaCreated}
                  onInscribeSaga={(story) => {
                    const loreId = `lore_${story.id}`;
                    const plates = [
                      ...(story.realmId
                        ? [{ type: 'heraldry' as const, targetId: story.realmId, caption: `Arms of the Realm` }]
                        : []),
                      ...(story.locationBurgId
                        ? [{ type: 'city_plan' as const, targetId: story.locationBurgId, caption: `Seat of the Saga` }]
                        : []),
                    ];
                    setWorld((prev) =>
                      upsertLoreEntity(prev, {
                        id: loreId,
                        category: 'The High Sagas & Epics',
                        name: story.title,
                        summary: `Year ${story.year} AC · ${story.genre} — ${story.premise}`,
                        body_markdown: `### ${story.title}\n*${story.premise}*\n\n${story.fullProse}\n\n> ${story.dialogueSnippet}\n\n### Historical Repercussions\n${story.consequences}`,
                        epigraph: story.dialogueSnippet,
                        plates,
                        stateId: story.realmId,
                        burgId: story.locationBurgId,
                        characterId: story.protagonistId,
                        tags: ['Saga', story.genre, 'Inscribed'],
                        isLocked: true,
                      })
                    );
                    showStatusBanner(`Inscribed "${story.title}" into The Imperial Scriptorium.`);
                  }}
                  onOpenCompendiumForEntity={(entityId) => {
                    setCompendiumEntityId(entityId);
                    setActiveTab('compendium');
                  }}
                />
              ) : (
                <Suspense
                  fallback={
                    <div className="flex-1 flex items-center justify-center bg-stone-950 text-xs text-stone-400">
                      Loading Imperial Scriptorium...
                    </div>
                  }
                >
                  <CompendiumModal
                    embedded
                    isOpen={true}
                    onClose={() => setActiveTab('chronicles')}
                    world={world}
                    entities={world.loreEntities || []}
                    currentYear={world.currentYear}
                    selectedEntityId={compendiumEntityId || undefined}
                    isBuilderMode={world.appMode === 'builder'}
                    onUpsertLore={(entity) => {
                      setWorld((prev) => upsertLoreEntity(prev, entity));
                      showStatusBanner(`Saved lore chapter "${entity.name}".`);
                    }}
                    onDeleteLore={(entityId) => {
                      setWorld((prev) => deleteLoreEntity(prev, entityId));
                      showStatusBanner('Deleted lore chapter from Compendium.');
                    }}
                    onUpdateCompendiumConfig={(compendiumConfig) => {
                      setWorld((prev) => ({ ...prev, compendiumConfig }));
                    }}
                    onSelectCharacter={(char) => {
                      handleSelectCharacter(char);
                      setIsInspectorOpen(true);
                    }}
                    onSelectRealm={(realm) => {
                      handleSelectRealm(realm);
                      mapCanvasRef.current?.centerOnRealm(realm);
                    }}
                    onSelectBurg={(burg) => {
                      handleSelectBurg(burg);
                      mapCanvasRef.current?.centerOnBurg(burg);
                    }}
                    onOpenHouse={(houseName) => {
                      handleOpenHouse(houseName);
                    }}
                    onNotify={showStatusBanner}
                  />
                </Suspense>
              )}
            </div>
          )}

          {/* TAB: NOBLE HOUSES & DYNASTY TREES (Full Canvas Directory & Lineage Explorer) */}
          {activeTab === 'houses' && (
            <div className="flex-1 flex flex-col overflow-hidden">
              <div className="flex h-9 shrink-0 items-center justify-between border-b border-white/[0.08] bg-stone-950 px-5">
                <div className="flex items-center gap-5 h-full">
                  {[
                    { id: 'court' as const, label: 'Court', icon: Users },
                    { id: 'feudal' as const, label: 'Holdings', icon: Castle },
                    { id: 'v17' as const, label: 'Council & Wars', icon: Swords },
                    { id: 'houses' as const, label: 'Dynasties', icon: Crown },
                  ].map((sub) => {
                    const Icon = sub.icon;
                    const isActive = activeTab === sub.id;
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => setActiveTab(sub.id)}
                        className={`flex items-center gap-1.5 h-full border-b-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          isActive
                            ? 'border-amber-400 text-amber-200'
                            : 'border-transparent text-stone-400 hover:text-stone-200'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{sub.label}</span>
                      </button>
                    );
                  })}
                </div>
                <span className="text-[11px] font-mono tabular-nums text-stone-500">
                  Year {world.currentYear} AC
                </span>
              </div>
              <div className="flex-1 overflow-hidden flex">
                <Suspense fallback={null}>
                <HouseDynastyModal
                  embedded
                  isOpen={true}
                  onClose={() => setActiveTab('overview')}
                  initialHouseName={selectedHouseModalName}
                  world={world}
                  activeRealmId={activeRealm?.id}
                  onSelectCharacter={(char) => {
                    handleSelectCharacter(char);
                    setIsInspectorOpen(true);
                  }}
                  onUpdateWorld={setWorld}
                  onNotify={showStatusBanner}
                  onOpenHeraldryStudio={world.appMode === 'builder' ? setHeraldryTarget : undefined}
                  onOpenCompendiumForEntity={(entityId) => {
                    setCompendiumEntityId(entityId);
                    setIsCompendiumOpen(true);
                  }}
                />
                </Suspense>
              </div>
            </div>
          )}

          {/* TAB: PEOPLES & FAITHS (Natural Cultural & Religious Monograph Directory) */}
          {activeTab === 'peoples' && (
            <CulturesAndReligionsView
              world={world}
              onUpdateWorld={setWorld}
              onNotify={showStatusBanner}
              onFocusMapMode={(mode) => {
                setActiveTab('overview');
                window.requestAnimationFrame(() => {
                  mapCanvasRef.current?.setMapMode(mode);
                });
                showStatusBanner(
                  mode === 'cultural'
                    ? 'Switched Atlas view to Cultural Homelands.'
                    : 'Switched Atlas view to Sacred Cartography.'
                );
              }}
              onSelectRealm={(realm) => {
                handleSelectRealm(realm);
                mapCanvasRef.current?.centerOnRealm(realm);
              }}
              onSelectBurg={(burg) => {
                handleSelectBurg(burg);
                mapCanvasRef.current?.centerOnBurg(burg);
              }}
              onOpenCompendiumForEntity={handleOpenCompendiumForEntity}
              onOpenReligionBuilder={
                world.appMode === 'builder'
                  ? (religionKey) => {
                      setReligionBuilderTargetKey(religionKey || null);
                      setIsReligionBuilderOpen(true);
                    }
                  : undefined
              }
            />
          )}

          {/* MAP CANVAS VIEWPORT (Active for Map, Court, Feudal, Economy, and Stratagems) */}
          {activeTab !== 'sagas' && activeTab !== 'chronicles' && activeTab !== 'compendium' && activeTab !== 'houses' && activeTab !== 'peoples' && (
            <>
              {world.appMode === 'builder' && (
                <BuilderPalette
                  world={world}
                  brushConfig={world.settings.terrainSim}
                  onUpdateBrushConfig={handleUpdateBrushConfig}
                  onUndoBrush={handleUndoBrush}
                  onRedoBrush={handleRedoBrush}
                  canUndoBrush={brushUndoStack.length > 0}
                  canRedoBrush={brushRedoStack.length > 0}
                  onResetBrushEdits={handleResetBrushEdits}
                  onAutoPopulateTerrain={() => {
                    const populated = autoPopulateCurrentTerrain(world);
                    setWorld(populated);
                    setSelectedBurgId(null);
                    setSelectedCharacterId(null);
                    setSelectedRealmId(populated.realms[0]?.id || null);
                    setSelectedCountyId(null);
                    setStampBurgRealmId('');
                    showStatusBanner(
                      `Auto-populated ${populated.realms.length} realms and ${populated.burgs.length} settlements onto sculpted terrain.`
                    );
                  }}
                  onOpenNewWorldModal={() => setIsNewWorldModalOpen(true)}
                  draftRiverPoints={draftRiverPoints}
                  riverNameDraft={riverNameDraft}
                  onChangeRiverNameDraft={setRiverNameDraft}
                  riverWidthScale={riverWidthScale}
                  onChangeRiverWidthScale={setRiverWidthScale}
                  onFinishDraftRiver={() => {
                    if (draftRiverPoints.length < 2) return;
                    const updated = addCustomRiver(world, riverNameDraft, draftRiverPoints, riverWidthScale);
                    setWorld(updated);
                    setDraftRiverPoints([]);
                    setRiverNameDraft('');
                    showStatusBanner('Added custom river channel to atlas.');
                  }}
                  onCancelDraftRiver={() => setDraftRiverPoints([])}
                  onRenameCustomRiver={(riverId, name) => setWorld((prev) => renameCustomRiver(prev, riverId, name))}
                  onDeleteCustomRiver={(riverId) => setWorld((prev) => deleteCustomRiver(prev, riverId))}
                  stampBurgType={stampBurgType}
                  onChangeStampBurgType={setStampBurgType}
                  stampBurgName={stampBurgName}
                  onChangeStampBurgName={setStampBurgName}
                  stampBurgRealmId={stampBurgRealmId}
                  onChangeStampBurgRealmId={setStampBurgRealmId}
                  pinLabelDraft={pinLabelDraft}
                  onChangePinLabelDraft={setPinLabelDraft}
                  pinCategoryDraft={pinCategoryDraft}
                  onChangePinCategoryDraft={setPinCategoryDraft}
                  pinNotesDraft={pinNotesDraft}
                  onChangePinNotesDraft={setPinNotesDraft}
                  onDeleteMapPin={(pinId) => setWorld((prev) => deleteMapPin(prev, pinId))}
                  onRenameMapPin={(pinId, label) => setWorld((prev) => renameMapPin(prev, pinId, label))}
                  onFocusPin={(pin) => mapCanvasRef.current?.centerOnPoint(pin.x, pin.y, 1.8)}
                  borderDrawMode={borderDrawMode}
                  onChangeBorderDrawMode={setBorderDrawMode}
                  draftBorderPoints={draftBorderPoints}
                  onFinishDraftBorder={handleFinishDraftBorder}
                  onCancelDraftBorder={() => setDraftBorderPoints([])}
                  onDeleteCustomBorder={(borderId) =>
                    setWorld((prev) => deleteCustomBorderEdge(prev, borderId))
                  }
                  onClearAllCustomBorders={() => {
                    setWorld((prev) => clearAllCustomBorders(prev));
                    showStatusBanner('Cleared all custom borders and edge overrides.');
                  }}
                  routeCategory={routeCategory}
                  onChangeRouteCategory={setRouteCategory}
                  routeUsePathfinding={routeUsePathfinding}
                  onChangeRouteUsePathfinding={setRouteUsePathfinding}
                  routeSnapToBurgs={routeSnapToBurgs}
                  onChangeRouteSnapToBurgs={setRouteSnapToBurgs}
                  draftRoutePoints={draftRoutePoints}
                  onPopDraftRoutePoint={() => setDraftRoutePoints((prev) => prev.slice(0, -1))}
                  onFinishDraftRoute={handleFinishDraftRoute}
                  onCancelDraftRoute={() => setDraftRoutePoints([])}
                  onDeleteTradeRoute={(routeId) =>
                    setWorld((prev) => deleteTradeRoute(prev, routeId))
                  }
                  onRegenerateRoutes={handleRegenerateRoutes}
                  onResimulateEnvironment={handleResimulateEnvironment}
                  onBeginEnvironmentAdjust={handleBrushStrokeStart}
                  onRandomizeAllHeraldry={() => {
                    const updated = randomizeAllWorldHeraldry(world);
                    setWorld(updated);
                    showStatusBanner('Randomized heraldry across all realms, dynasties, and settlements.');
                  }}
                  onOpenReligionBuilder={(religionKey) => {
                    setReligionBuilderTargetKey(religionKey || null);
                    setIsReligionBuilderOpen(true);
                  }}
                  referenceImage={referenceImage}
                  onImportReferenceImage={handleImportReferenceImage}
                  onUpdateReferenceImage={handleUpdateReferenceImage}
                  onRemoveReferenceImage={handleRemoveReferenceImage}
                />
              )}

              <div className="relative flex-1 bg-stone-950 overflow-hidden">
                {hasCompletedInitialWarmup && !showLandingScreen && (
                <MapCanvas
                  ref={mapCanvasRef}
                  world={world}
                  isPlaying={isPlaying}
                  simSpeed={simSpeed}
                  referenceImage={referenceImage}
                  onRenameWorld={handleRenameWorldPlate}
                  activeLayers={activeLayers}
                  onToggleLayer={handleToggleLayer}
                  selectedRealmId={selectedRealmId || undefined}
                  selectedBurgId={selectedBurgId || undefined}
                  circledBurgId={circledBurgId || undefined}
                  selectedCountyId={selectedCountyId || undefined}
                  selectedCharacterId={selectedCharacterId || undefined}
                  selectionFocus={selectionFocus}
                  selectedArmyId={selectedArmyId || undefined}
                  onSelectBurg={handleSelectBurg}
                  onSelectRealm={handleSelectRealm}
                  onSelectCounty={handleSelectCounty}
                  onSelectArmy={handleSelectArmy}
                  onOrderArmyMarch={handleOrderArmyMarch}
                  onSelectBlank={handleSelectBlank}
                  currentSeason={currentSeason}
                  seasonalState={seasonalState}
                  activeWeather={world.activeWeather}
                  mapStyle={mapStyle}
                  onChangeMapStyle={setMapStyle}
                  brushConfig={world.settings.terrainSim}
                  onUpdateBrushConfig={handleUpdateBrushConfig}
                  onBrushStrokeStart={handleBrushStrokeStart}
                  onPaintAtWorld={handlePaintAtWorld}
                  onUndoBrush={handleUndoBrush}
                  onRedoBrush={handleRedoBrush}
                  canUndoBrush={brushUndoStack.length > 0}
                  canRedoBrush={brushRedoStack.length > 0}
                  onPlaceCustomBurg={(wx, wy) => {
                    const beforeCount = world.burgs.length;
                    const updated = placeCustomBurg(world, wx, wy, {
                      type: stampBurgType,
                      name: stampBurgName,
                      realmId: stampBurgRealmId || undefined,
                    });
                    if (updated.burgs.length > beforeCount) {
                      const created = updated.burgs[updated.burgs.length - 1];
                      setWorld(updated);
                      setStampBurgName('');
                      showStatusBanner(`Founded ${created.name} (${created.type}).`);
                    } else {
                      showStatusBanner('Click closer to land above sea level to place a settlement.');
                    }
                  }}
                  draftRiverPoints={draftRiverPoints}
                  onAddDraftRiverPoint={(pt) => setDraftRiverPoints((prev) => [...prev, pt])}
                  onPopDraftRiverPoint={() => setDraftRiverPoints((prev) => prev.slice(0, -1))}
                  onFinishDraftRiver={() => {
                    if (draftRiverPoints.length < 2) return;
                    const updated = addCustomRiver(world, riverNameDraft, draftRiverPoints, riverWidthScale);
                    setWorld(updated);
                    setDraftRiverPoints([]);
                    setRiverNameDraft('');
                    showStatusBanner('Added custom river channel to atlas.');
                  }}
                  onCancelDraftRiver={() => setDraftRiverPoints([])}
                  draftRoutePoints={draftRoutePoints}
                  routeCategory={routeCategory}
                  onAddDraftRoutePoint={(pt) => setDraftRoutePoints((prev) => [...prev, pt])}
                  onPopDraftRoutePoint={() => setDraftRoutePoints((prev) => prev.slice(0, -1))}
                  onFinishDraftRoute={handleFinishDraftRoute}
                  onCancelDraftRoute={() => setDraftRoutePoints([])}
                  draftBorderPoints={draftBorderPoints}
                  borderDrawMode={borderDrawMode}
                  onAddDraftBorderPoint={(pt) => setDraftBorderPoints((prev) => [...prev, pt])}
                  onPopDraftBorderPoint={() => setDraftBorderPoints((prev) => prev.slice(0, -1))}
                  onFinishDraftBorder={handleFinishDraftBorder}
                  onCancelDraftBorder={() => setDraftBorderPoints([])}
                  onPlaceMapPin={(wx, wy) => {
                    const updated = upsertMapPin(world, {
                      x: wx,
                      y: wy,
                      label: pinLabelDraft || 'Notable Landmark',
                      category: pinCategoryDraft,
                      icon: 'pin',
                      notes: pinNotesDraft,
                    });
                    setWorld(updated);
                    showStatusBanner(`Placed atlas pin "${pinLabelDraft || 'Notable Landmark'}".`);
                  }}
                  onOpenNewWorldModal={
                    world.appMode === 'builder' ? () => setIsNewWorldModalOpen(true) : undefined
                  }
                  topHudStartSlot={
                    <>
                      <div className="flex items-center bg-stone-950/90 backdrop-blur-md border border-white/[0.08] rounded-xl p-0.5 shadow-xl shrink-0">
                        <button
                          type="button"
                          onClick={() => handleSwitchAppMode('builder')}
                          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                            world.appMode === 'builder'
                              ? 'bg-amber-600/25 text-amber-200'
                              : 'text-stone-400 hover:text-stone-200'
                          }`}
                          title="World Builder Mode"
                        >
                          <Hammer className="w-3.5 h-3.5 shrink-0" />
                          <span className="hidden sm:inline">Builder</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSwitchAppMode('game')}
                          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                            world.appMode !== 'builder'
                              ? 'bg-emerald-600/25 text-emerald-200'
                              : 'text-stone-400 hover:text-stone-200'
                          }`}
                          title="Simulator Mode"
                        >
                          <Swords className="w-3.5 h-3.5 shrink-0" />
                          <span className="hidden sm:inline">Simulator</span>
                        </button>
                      </div>

                      {world.appMode !== 'builder' && !world.playerRealmId && (
                        <button
                          type="button"
                          onClick={() => setIsAssumeLeadershipOpen(true)}
                          className="flex items-center gap-2 px-3 py-1.5 bg-amber-600 hover:bg-amber-500 border border-amber-400/50 rounded-xl shadow-xl text-xs font-semibold text-stone-950 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                          title="Choose a country to lead in first-person"
                        >
                          <Crown className="w-3.5 h-3.5 shrink-0" />
                          <span>Choose Realm</span>
                        </button>
                      )}
                    </>
                  }
                  leftHudSlot={
                    <FloatingToolbar
                      activeLayers={activeLayers}
                      onToggleLayer={handleToggleLayer}
                      mapStyle={mapStyle}
                      onChangeMapStyle={setMapStyle}
                      settings={world.settings}
                      continents={world.continents}
                      realms={world.realms}
                      counties={world.counties}
                      onUpdateSettings={(newSettings) => {
                        runAsyncWorldGeneration({ ...world.settings, ...newSettings });
                      }}
                      onRegenerate={handleRegenerateWorld}
                      onRegenerateFromSeed={handleRegenerateFromSeed}
                      brushConfig={world.settings.terrainSim}
                      onUpdateBrushConfig={handleUpdateBrushConfig}
                      onUndoBrush={handleUndoBrush}
                      onRedoBrush={handleRedoBrush}
                      canUndoBrush={brushUndoStack.length > 0}
                      canRedoBrush={brushRedoStack.length > 0}
                      onResetBrushEdits={handleResetBrushEdits}
                      onReseedFromTerrain={handleReseedFromTerrain}
                      appMode={world.appMode || 'game'}
                      onRegenerateRoutes={handleRegenerateRoutes}
                    />
                  }
                />
                )}

                {selectedArmyId && (() => {
                  const selArmy = (world.armies || []).find((a) => a.id === selectedArmyId);
                  if (!selArmy) return null;
                  return (
                    <div className="absolute bottom-24 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2.5 px-3.5 py-2 bg-stone-950/95 backdrop-blur-md border border-amber-500/60 rounded-lg shadow-2xl text-xs text-stone-100 whitespace-nowrap">
                      <Swords className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span className="font-semibold text-amber-300">
                        {selArmy.commanderName || 'Field Host'}
                      </span>
                      <span className="text-stone-400 tabular-nums">
                        ({Math.round(selArmy.strength).toLocaleString()} men)
                      </span>
                      <span className="hidden sm:inline text-stone-300">
                        · Right-click anywhere to march · Esc to deselect
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedArmyId(null)}
                        className="p-0.5 rounded text-stone-400 hover:text-white hover:bg-stone-800 cursor-pointer"
                        title="Deselect army"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })()}

                {/* Contextual Bottom Map Quick-Action Bar */}
                {activeTab === 'overview' && (() => {
                  const activeArmyObj = selectedArmyId
                    ? (world.armies || []).find((a) => a.id === selectedArmyId) || null
                    : null;
                  return (
                    <div className="pointer-events-none absolute inset-x-0 bottom-3 z-20 flex justify-center px-3">
                      <div className="pointer-events-auto">
                        <MapQuickActionBar
                          world={world}
                          selectedRealm={activeRealm}
                          selectedBurg={activeBurg}
                          selectedArmy={activeArmyObj}
                          selectionFocus={activeArmyObj ? 'army' : selectionFocus}
                          onInspect={() => setIsInspectorOpen(true)}
                          onZoomToSelection={() => {
                            if (activeArmyObj) {
                              const pos = getArmyPositionAtProgress(activeArmyObj);
                              if (pos) mapCanvasRef.current?.centerOnPoint(pos.x, pos.y, 1.8);
                            } else if (selectionFocus === 'burg' && activeBurg) {
                              mapCanvasRef.current?.centerOnBurg(activeBurg);
                            } else if (activeRealm) {
                              mapCanvasRef.current?.centerOnRealm(activeRealm);
                            }
                          }}
                          onOpenBudget={() => {
                            setUxPrefs((p) => ({ ...p, firstSteps: { ...p.firstSteps, reviewedBudget: true } }));
                            setIsRoyalBudgetOpen(true);
                          }}
                          onOpenWars={() => setActiveTab('v17')}
                          onOpenChronicles={() => {
                            const targetLabel =
                              selectionFocus === 'burg' && activeBurg
                                ? activeBurg.name
                                : activeRealm?.name || '';
                            setChronicleDeepQuery(targetLabel);
                            setActiveTab('chronicles');
                          }}
                        />
                      </div>
                    </div>
                  );
                })()}

                {/* Right-side Inspector Toggle & Pinned Outliner (cleanly separated from left Map Rail) */}
                <div className="absolute top-3 right-3 z-20 flex flex-col items-end gap-2">

                  {activeTab === 'overview' && !isInspectorOpen && (
                    <button
                      type="button"
                      onClick={() => setIsInspectorOpen(true)}
                      className="flex items-center justify-center p-2.5 rounded-xl border border-amber-500/40 bg-stone-950/90 text-amber-300 shadow-2xl backdrop-blur-xl hover:bg-stone-800 hover:text-amber-200 cursor-pointer"
                      title="Open Inspector"
                    >
                      <Castle className="h-4 w-4 text-amber-400" />
                    </button>
                  )}

                  {activeTab === 'overview' && uxPrefs.outlinerPinned && (
                    <WorldOutliner
                      world={world}
                      isObserver={uxPrefs.preferredPlaystyle === 'observer' || !world.playerRealmId}
                      onUnpin={() => setUxPrefs((p) => ({ ...p, outlinerPinned: false }))}
                      onFocusBurgId={(burgId) => {
                        const b = world.burgs.find((x) => x.id === burgId);
                        if (b) {
                          handleSelectBurg(b);
                          mapCanvasRef.current?.centerOnBurg(b);
                        }
                      }}
                      onFocusArmyId={(armyId) => {
                        const a = (world.armies || []).find((x) => x.id === armyId);
                        if (a) {
                          handleSelectArmy(a);
                          const pos = getArmyPositionAtProgress(a);
                          if (pos) mapCanvasRef.current?.centerOnPoint(pos.x, pos.y, 1.8);
                        }
                      }}
                      onFocusRealmId={(realmId) => {
                        const r = world.realms.find((x) => x.id === realmId);
                        if (r) {
                          handleSelectRealm(r);
                          mapCanvasRef.current?.centerOnRealm(r);
                        }
                      }}
                      onOpenCourtEvent={() => setIsCourtEventModalOpen(true)}
                    />
                  )}
                </div>
              </div>

              {/* RIGHT-HAND CONTEXTUAL PANELS */}
              {activeTab === 'overview' && isInspectorOpen && (
                <div className="absolute inset-0 z-30 w-full lg:static lg:inset-auto lg:z-auto lg:w-[430px] xl:w-[470px] shrink-0 border-l border-white/[0.08] bg-stone-950 flex flex-col h-full shadow-2xl overflow-hidden transition-all duration-300">
                  {(inspectorHistory.length > 0 || activeRealm || activeChar || activeBurg) && (
                    <div className="flex h-8 shrink-0 items-center justify-between gap-2 border-b border-white/[0.07] bg-stone-950 px-3 text-[11px]">
                      {inspectorHistory.length > 0 ? (
                        <button
                          type="button"
                          onClick={handleInspectorBack}
                          className="inline-flex items-center gap-1 text-stone-300 hover:text-amber-200 truncate max-w-[65%] cursor-pointer"
                        >
                          <ArrowLeft className="w-3 h-3 shrink-0" />
                          <span className="truncate">
                            Back to {inspectorHistory[inspectorHistory.length - 1].label}
                          </span>
                        </button>
                      ) : (
                        <span className="text-stone-500 truncate">Inspector</span>
                      )}
                      {(activeChar || activeBurg || activeRealm) && (
                        <button
                          type="button"
                          onClick={() => {
                            const query =
                              selectionFocus === 'character' && activeChar
                                ? activeChar.name
                                : selectionFocus === 'burg' && activeBurg
                                ? activeBurg.name
                                : activeRealm?.name || '';
                            setChronicleDeepQuery(query);
                            setActiveTab('chronicles');
                          }}
                          className="inline-flex items-center gap-1 text-amber-300/90 hover:text-amber-200 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <span>Chronicles →</span>
                        </button>
                      )}
                    </div>
                  )}
                  {activeRealm && (
                    <ActionsRail
                      world={world}
                      realm={activeRealm}
                      selectedCharacter={activeChar}
                      onUpdateWorld={setWorld}
                      onNotify={(msg) => showStatusBanner(msg)}
                    />
                  )}
                  <AdaptivePanel
                    world={world}
                    selectedBurg={activeBurg}
                    selectedCounty={activeCounty}
                    selectedCharacter={activeChar}
                    selectedRealm={activeRealm}
                    selectionFocus={selectionFocus}
                    onSelectionFocusChange={setSelectionFocus}
                    onSelectCharacter={handleSelectCharacter}
                    onSelectBurg={handleSelectBurg}
                    onSelectCounty={handleSelectCounty}
                    onSelectRealm={handleSelectRealm}
                    onOpenHouse={handleOpenHouse}
                    onUpdateWorld={setWorld}
                    onClose={handleCloseInspector}
                    onOpenWorkspaceTab={setActiveTab}
                    onOpenCompendiumForEntity={handleOpenCompendiumForEntity}
                    onWeaveStoryForCharacter={handleWeaveStoryForCharacter}
                    onOpenHeraldryStudio={world.appMode === 'builder' ? setHeraldryTarget : undefined}
                    onAssumeLeadership={handleAssumeRealmLeadership}
                    onOpenReligionBuilder={
                      world.appMode === 'builder'
                        ? (religionKey) => {
                            setReligionBuilderTargetKey(religionKey || null);
                            setIsReligionBuilderOpen(true);
                          }
                        : undefined
                    }
                  />
                </div>
              )}

              {(activeTab === 'court' || activeTab === 'feudal' || activeTab === 'v17') && (
                <div className="absolute inset-0 z-30 w-full lg:static lg:inset-auto lg:z-auto lg:w-[420px] xl:w-[460px] shrink-0 border-l border-white/[0.08] bg-stone-950 flex flex-col h-full shadow-2xl overflow-hidden">
                  <div className="flex h-10 shrink-0 items-center justify-between border-b border-white/[0.08] bg-stone-950 px-4">
                    <div className="flex items-center gap-4 h-full overflow-x-auto no-scrollbar">
                      {[
                        { id: 'court' as const, label: 'Court', icon: Users },
                        { id: 'feudal' as const, label: 'Holdings', icon: Castle },
                        { id: 'v17' as const, label: 'Council & Wars', icon: Swords },
                        { id: 'houses' as const, label: 'Dynasties', icon: Crown },
                      ].map((sub) => {
                        const Icon = sub.icon;
                        const isActive = activeTab === sub.id;
                        return (
                          <button
                            key={sub.id}
                            type="button"
                            onClick={() => setActiveTab(sub.id)}
                            className={`flex items-center gap-1.5 h-full border-b-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                              isActive
                                ? 'border-amber-400 text-amber-200'
                                : 'border-transparent text-stone-400 hover:text-stone-200'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5 shrink-0" />
                            <span>{sub.label}</span>
                          </button>
                        );
                      })}
                    </div>
                    <button
                      type="button"
                      onClick={handleCloseCourtToOverview}
                      className="p-1 rounded-lg text-stone-400 hover:text-white hover:bg-white/[0.05] cursor-pointer shrink-0"
                      title="Return to Atlas Inspector"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex-1 overflow-hidden">
                    {activeTab === 'court' && (
                      <CourtDossier
                        character={activeChar}
                        selectedCharacter={activeChar}
                        selectedRealm={activeRealm}
                        selectedBurg={activeBurg}
                        selectedCounty={activeCounty}
                        world={world}
                        onSelectCharacter={handleSelectCharacter}
                        onSelectRealm={handleSelectRealm}
                        onSelectBurg={handleSelectBurg}
                        onSelectCounty={handleSelectCounty}
                        onOpenHouse={handleOpenHouse}
                        onOpenCompendiumForEntity={handleOpenCompendiumForEntity}
                        onUpdateWorld={setWorld}
                        onOpenHeraldryStudio={world.appMode === 'builder' ? setHeraldryTarget : undefined}
                        onWeaveStoryForCharacter={handleWeaveStoryForCharacter}
                        onClose={handleCloseCourtToOverview}
                      />
                    )}

                    {activeTab === 'feudal' && (
                      <FeudalDomainPanel
                        world={world}
                        character={activeChar}
                        onSelectBurg={(burgId) => {
                          const b = world.burgs?.find((bg) => bg.id === burgId);
                          if (b) handleSelectBurg(b);
                        }}
                        onUpdateWorld={setWorld}
                      />
                    )}

                    {activeTab === 'v17' && (
                      <V17GrandStrategyPanels
                        world={world}
                        activeCharacter={activeChar}
                        onUpdateWorld={setWorld}
                        onSelectCharacter={handleSelectCharacter}
                        onOpenHouse={handleOpenHouse}
                      />
                    )}
                  </div>
                </div>
              )}

              {activeTab === 'economy' && (
                <div className="absolute inset-0 z-30 w-full lg:static lg:inset-auto lg:z-auto lg:w-[420px] xl:w-[460px] shrink-0 border-l border-white/[0.08] bg-stone-950 flex flex-col h-full shadow-2xl overflow-hidden">
                  <FlowEconomyPanels
                    world={world}
                    selectedBurg={activeBurg}
                    selectedRealm={activeRealm}
                    selectedCharacter={activeChar}
                    onSelectBurg={handleSelectBurg}
                    onUpdateWorld={setWorld}
                    onClose={() => setActiveTab('overview')}
                  />
                </div>
              )}
            </>
          )}

        </div>

        {/* ==================================================================== */}
        {/* FOOTER BAR: TIMELINE CONTROLS                                       */}
        {/* ==================================================================== */}
        <div className="z-30 shrink-0 no-print">
          {world.lastSimulationWarnings && world.lastSimulationWarnings.length > 0 && (
            <div className="flex items-center justify-between gap-3 bg-amber-950/90 border-t border-amber-500/40 px-4 py-1.5 text-xs text-amber-100">
              <div className="min-w-0 flex items-center gap-2">
                <span className="font-semibold text-amber-300 shrink-0">
                  Temporal Scar ({world.lastSimulationWarnings.length})
                </span>
                <span className="truncate text-amber-100/90">
                  {world.lastSimulationWarnings[world.lastSimulationWarnings.length - 1]}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    try {
                      const blob = new Blob(
                        [
                          JSON.stringify(
                            {
                              year: world.currentYear,
                              month: world.month || 1,
                              seed: world.settings?.seed,
                              warnings: world.lastSimulationWarnings,
                            },
                            null,
                            2
                          ),
                        ],
                        { type: 'application/json' }
                      );
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `temporal-scars-${world.currentYear}-m${world.month || 1}.json`;
                      a.click();
                      URL.revokeObjectURL(url);
                    } catch {
                      // ignore download errors
                    }
                  }}
                  className="px-2 py-0.5 rounded border border-amber-400/50 text-amber-200 hover:bg-amber-800/50 transition-colors"
                >
                  Export Scars
                </button>
                <button
                  type="button"
                  onClick={() => setWorld((prev) => ({ ...prev, lastSimulationWarnings: [] }))}
                  className="px-2 py-0.5 rounded border border-amber-400/30 text-amber-200/80 hover:text-amber-100 hover:bg-amber-800/40 transition-colors"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}
          <TimelineBar
            currentYear={world.currentYear}
            currentMonth={world.month || 1}
            currentDay={Math.min(30, Math.max(1, Math.floor(monthProgress * 30 + 1e-6) + 1))}
            monthProgress={monthProgress}
            currentSeason={seasonalState.currentSeason}
            onCycleSeason={() => {
              const curMonth0 = ((Math.max(1, world.month || 1) - 1) % 12);
              const curSeasonIdx = Math.floor(curMonth0 / 3);
              const nextSeasonIdx = (curSeasonIdx + 1) % 4;
              const targetMonth0 = nextSeasonIdx * 3;
              const monthsToStep = ((targetMonth0 - curMonth0 + 12) % 12) || 3;
              monthAccumRef.current = 0;
              setMonthProgress(0);
              const updated = advanceTimelineMonths(worldRef.current, monthsToStep);
              const nextWeather = generateSeasonalWeather(
                updated.currentSeason || 'Spring',
                updated
              );
              recordWeatherAndTriggerDrift(nextWeather, updated);
              updated.activeWeather = nextWeather;
              updated.activeWeatherMod = computeWeatherEconomyMod(nextWeather);
              setWorld(updated);
            }}
            recentEvents={world.history || []}
            onOpenChronicles={() => setActiveTab('chronicles')}
            onTriggerCourtEvent={() => setIsCourtEventModalOpen(true)}
            isPlaying={isPlaying}
            simSpeed={simSpeed}
            onChangeSimSpeed={setSimSpeed}
            isBuilderMode={world.appMode === 'builder'}
            pauseReason={pauseReason}
            playstyleMode={isObserverMode ? 'observer' : 'ruler'}
            autoPauseRules={
              isObserverMode
                ? uxPrefs.autoPauseObserver
                : uxPrefs.autoPauseRuler
            }
            onToggleAutoPauseRule={(key) => {
              setUxPrefs((p) => {
                const field =
                  p.preferredPlaystyle === 'observer' || !world.playerRealmId
                    ? 'autoPauseObserver'
                    : 'autoPauseRuler';
                return {
                  ...p,
                  [field]: {
                    ...p[field],
                    [key]: !p[field][key],
                  },
                };
              });
            }}
            onApplyAutoPausePreset={(mode: PlaystyleMode) => {
              if (mode === 'ruler' && !world.playerRealmId) {
                showStatusBanner('Claim a realm first to enable Ruler auto-pause rules.');
                return;
              }
              setUxPrefs((p) => ({ ...p, preferredPlaystyle: mode }));
            }}
            onTogglePlay={() => {
              setPauseReason(null);
              setIsPlaying((p) => !p);
            }}
            onAdvanceMonths={(months) => {
              setPauseReason(null);
              monthAccumRef.current = 0;
              setMonthProgress(0);
              setWorld((prev) => {
                const next = advanceTimelineMonths(prev, months || 1, { mutateInPlace: true });
                next.burgRevision = (next.burgRevision || 0) + 1;
                return { ...next };
              });
            }}
            onAdvanceYears={(years) => {
              setPauseReason(null);
              monthAccumRef.current = 0;
              setMonthProgress(0);
              setWorld((prev) => {
                const next = advanceTimeline(prev, years || 1, { mutateInPlace: true });
                next.burgRevision = (next.burgRevision || 0) + 1;
                return { ...next };
              });
            }}
          />
        </div>

        {/* ==================================================================== */}
        {/* GLOBAL MODALS: SPOTLIGHT SEARCH, VAULT & COMPENDIUM EXPORTER         */}
        {/* ==================================================================== */}
        <CommandPalette
          isOpen={isCommandPaletteOpen}
          onClose={() => setIsCommandPaletteOpen(false)}
          world={world}
          activeRealmId={activeRealm?.id ?? null}
          onExecuteDecree={(action) => {
            const res = executeCommand(worldRef.current, action, 'player');
            if (res.ok) {
              setWorld(res.nextWorld);
              showStatusBanner(res.summary);
            } else {
              showStatusBanner(res.errors[0] || res.summary);
            }
          }}
          onSelectRealm={(realm) => {
            handleSelectRealm(realm);
            mapCanvasRef.current?.centerOnRealm(realm);
          }}
          onSelectCounty={(county) => {
            handleSelectCounty(county);
            mapCanvasRef.current?.centerOnCounty(county);
          }}
          onSelectBurg={(burg) => {
            handleSelectBurg(burg);
            mapCanvasRef.current?.centerOnBurg(burg);
          }}
          onSelectCharacter={(char) => {
            handleSelectCharacter(char);
            const charBurg = world.burgs?.find((b) => b.ownerId === char.id);
            const charCounty = world.counties?.find((c) => c.rulerId === char.id || c.id === char.countyId);
            if (charCounty) {
              mapCanvasRef.current?.centerOnCounty(charCounty);
            } else if (charBurg) {
              mapCanvasRef.current?.centerOnBurg(charBurg);
            } else {
              const realm = world.realms?.find((r) => r.id === char.realmId);
              if (realm) mapCanvasRef.current?.centerOnRealm(realm);
            }
          }}
          onSelectHouse={handleOpenHouse}
          onSelectArmy={(army) => {
            handleSelectArmy(army);
            const pos = getArmyPositionAtProgress(army);
            mapCanvasRef.current?.centerOnPoint(pos.x, pos.y, 1.5);
          }}
          onSelectCommodity={(commodity, producerBurg) => {
            if (producerBurg) {
              handleSelectBurg(producerBurg);
              mapCanvasRef.current?.centerOnBurg(producerBurg);
            }
            setActiveTab('economy');
            showStatusBanner(`Inspecting market ledger for ${commodity}${producerBurg ? ` · Hub: ${producerBurg.name}` : ''}`);
          }}
          onOpenCompendiumForEntity={(entityId) => {
            setCompendiumEntityId(entityId);
            setIsCompendiumOpen(true);
          }}
          onSelectWarOrSiege={(holdingId) => {
            const targetBurg = world.burgs?.find(
              (b) => b.id === holdingId || `holding_${b.id}` === holdingId
            );
            if (targetBurg) {
              handleSelectBurg(targetBurg);
              mapCanvasRef.current?.centerOnBurg(targetBurg);
            }
          }}
        />

        {isLedgerOpen && (
          <Suspense fallback={null}>
        <WorldLedgerModal
          isOpen={isLedgerOpen}
          onClose={() => setIsLedgerOpen(false)}
          world={world}
          onSelectRealm={(realm) => {
            handleSelectRealm(realm);
            mapCanvasRef.current?.centerOnRealm(realm);
          }}
          onSelectCounty={(county) => {
            handleSelectCounty(county);
            mapCanvasRef.current?.centerOnCounty(county);
          }}
          onSelectBurg={(burg) => {
            handleSelectBurg(burg);
            mapCanvasRef.current?.centerOnBurg(burg);
          }}
          onSelectCharacter={(char) => {
            handleSelectCharacter(char);
            const charBurg = world.burgs?.find((b) => b.ownerId === char.id);
            const charCounty = world.counties?.find((c) => c.rulerId === char.id || c.id === char.countyId);
            if (charCounty) {
              mapCanvasRef.current?.centerOnCounty(charCounty);
            } else if (charBurg) {
              mapCanvasRef.current?.centerOnBurg(charBurg);
            } else {
              const realm = world.realms?.find((r) => r.id === char.realmId);
              if (realm) mapCanvasRef.current?.centerOnRealm(realm);
            }
          }}
          onSelectHouse={handleOpenHouse}
          onSelectArmy={(army) => {
            handleSelectArmy(army);
            const pos = getArmyPositionAtProgress(army);
            mapCanvasRef.current?.centerOnPoint(pos.x, pos.y, 1.5);
          }}
          onSelectCommodity={(commodity, producerBurg) => {
            if (producerBurg) {
              handleSelectBurg(producerBurg);
              mapCanvasRef.current?.centerOnBurg(producerBurg);
            }
            setActiveTab('economy');
            showStatusBanner(`Inspecting market ledger for ${commodity}${producerBurg ? ` · Hub: ${producerBurg.name}` : ''}`);
          }}
          onCenterPoint={(x, y, zoom) => {
            mapCanvasRef.current?.centerOnPoint(x, y, zoom ?? 1.5);
          }}
          onOpenGovernance={() => setActiveTab('v17')}
          onOpenReligionBuilder={
            world.appMode === 'builder'
              ? (religionKey) => {
                  setReligionBuilderTargetKey(religionKey || null);
                  setIsReligionBuilderOpen(true);
                }
              : undefined
          }
        />
          </Suspense>
        )}

        {isHouseModalOpen && (
          <Suspense fallback={null}>
        <HouseDynastyModal
          isOpen={isHouseModalOpen}
          onClose={() => setIsHouseModalOpen(false)}
          initialHouseName={selectedHouseModalName}
          world={world}
          activeRealmId={activeRealm?.id}
          onSelectCharacter={(char) => {
            handleSelectCharacter(char);
            setIsInspectorOpen(true);
          }}
          onUpdateWorld={setWorld}
          onNotify={showStatusBanner}
          onOpenHeraldryStudio={world.appMode === 'builder' ? setHeraldryTarget : undefined}
          onOpenCompendiumForEntity={(entityId) => {
            setIsHouseModalOpen(false);
            setCompendiumEntityId(entityId);
            setIsCompendiumOpen(true);
          }}
        />
          </Suspense>
        )}

        <SaveLoadModal
          isOpen={isSaveLoadOpen}
          onClose={() => setIsSaveLoadOpen(false)}
          world={world}
          onLoadWorld={(loadedWorld) => {
            setIsPlaying(false);
            monthAccumRef.current = 0;
            setMonthProgress(0);
            ensureWorldUniqueIds(loadedWorld);
            setWorld(loadedWorld);
            setSelectedBurgId(null);
            setSelectedCharacterId(null);
            setSelectedRealmId(null);
            setSelectedCountyId(null);
            setSelectedArmyId(null);
            if (loadedWorld.appMode !== 'builder') {
              setHeraldryTarget(null);
              setIsReligionBuilderOpen(false);
              setReligionBuilderTargetKey(null);
            }
            setBrushUndoStack([]);
            setBrushRedoStack([]);
            const loadedSeason = loadedWorld.currentSeason || 'Spring';
            prevSeasonRef.current = loadedSeason;
            const phase =
              loadedSeason === 'Spring' ? 0.5 :
              loadedSeason === 'Summer' ? 1.5 :
              loadedSeason === 'Autumn' ? 2.5 : 3.5;
            seasonPhaseRef.current = phase;
            setSeasonPhase(phase);
            setShowLandingScreen(false);
            setUxPrefs((p) => ({ ...p, onboardingCompleted: true }));
            mapCanvasRef.current?.resetView();
          }}
          onNotify={showStatusBanner}
        />

        {isCompendiumOpen && (
          <Suspense fallback={null}>
        <CompendiumModal
          isOpen={isCompendiumOpen}
          onClose={() => {
            setIsCompendiumOpen(false);
            setCompendiumEntityId(null);
          }}
          world={world}
          entities={world.loreEntities || []}
          currentYear={world.currentYear}
          selectedEntityId={compendiumEntityId || undefined}
          isBuilderMode={world.appMode === 'builder'}
          onUpsertLore={(entity) => {
            setWorld((prev) => upsertLoreEntity(prev, entity));
            showStatusBanner(`Saved lore chapter "${entity.name}".`);
          }}
          onDeleteLore={(entityId) => {
            setWorld((prev) => deleteLoreEntity(prev, entityId));
            showStatusBanner('Deleted lore chapter from Compendium.');
          }}
          onUpdateCompendiumConfig={(compendiumConfig) => {
            setWorld((prev) => ({ ...prev, compendiumConfig }));
          }}
          onSelectCharacter={(char) => {
            setIsCompendiumOpen(false);
            handleSelectCharacter(char);
            setIsInspectorOpen(true);
          }}
          onSelectRealm={(realm) => {
            setIsCompendiumOpen(false);
            handleSelectRealm(realm);
            mapCanvasRef.current?.centerOnRealm(realm);
          }}
          onSelectBurg={(burg) => {
            setIsCompendiumOpen(false);
            handleSelectBurg(burg);
            mapCanvasRef.current?.centerOnBurg(burg);
          }}
          onOpenHouse={(houseName) => {
            setIsCompendiumOpen(false);
            handleOpenHouse(houseName);
          }}
          onNotify={showStatusBanner}
        />
          </Suspense>
        )}

        {isMapExportOpen && (
          <Suspense fallback={null}>
        <MapExportModal
          isOpen={isMapExportOpen}
          onClose={() => setIsMapExportOpen(false)}
          world={world}
          mapStyle={mapStyle}
          onNotify={showStatusBanner}
        />
          </Suspense>
        )}

        {isModManagerOpen && (
          <Suspense fallback={null}>
        <ModManagerModal
          isOpen={isModManagerOpen}
          onClose={() => setIsModManagerOpen(false)}
          onNotify={showStatusBanner}
          onModsApplied={(report) => {
            setWorld((prev) => ({ ...prev, paintRevision: (prev.paintRevision || 0) + 1 }));
            if (report.loadedModIds.length > 0) {
              showStatusBanner(
                `Active registries updated: ${report.loadedModIds.length} mod(s), ${report.appliedCount} patch(es).`
              );
            }
          }}
        />
          </Suspense>
        )}

        {isOptionalModulesOpen && (
          <Suspense fallback={null}>
        <OptionalModuleSettingsModal
          isOpen={isOptionalModulesOpen}
          onClose={() => setIsOptionalModulesOpen(false)}
          world={world}
          onUpdateWorld={setWorld}
          onNotify={showStatusBanner}
        />
          </Suspense>
        )}

        <HeraldryStudioModal
          isOpen={world.appMode === 'builder' && Boolean(heraldryTarget)}
          onClose={() => setHeraldryTarget(null)}
          world={world}
          target={heraldryTarget}
          onSaveCoatOfArms={(target, nextArms) => {
            setWorld((prev) => {
              if (prev.appMode !== 'builder') return prev;
              if (target.kind === 'realm') {
                return updateRealm(prev, target.id, { heraldry: nextArms });
              }
              if (target.kind === 'county') {
                return updateCounty(prev, target.id, { coatOfArms: nextArms });
              }
              if (target.kind === 'burg') {
                return updateBurg(prev, target.id, { coatOfArms: nextArms });
              }
              if (target.kind === 'house') {
                return updateHouse(prev, target.id, undefined, { coatOfArms: nextArms });
              }
              return updateCharacter(prev, target.id, { coatOfArms: nextArms }).world;
            });
            showStatusBanner(`Saved Heraldry for ${target.label}: ${nextArms.blazon || 'Custom Escutcheon'}`);
          }}
        />

        <ReligionBuilderModal
          isOpen={world.appMode === 'builder' && isReligionBuilderOpen}
          onClose={() => {
            setIsReligionBuilderOpen(false);
            setReligionBuilderTargetKey(null);
          }}
          world={world}
          initialReligionKey={religionBuilderTargetKey}
          onUpdateWorld={setWorld}
          onNotify={showStatusBanner}
          onPaintReligionOnMap={(religionIdOrName) => {
            const rel = world.religions?.find(
              (r) => r.id === religionIdOrName || r.name === religionIdOrName
            );
            const targetId = rel?.id || religionIdOrName;
            handleUpdateBrushConfig({
              brushMode: 'religion',
              targetReligionId: targetId,
            });
            setActiveTab('overview');
            mapCanvasRef.current?.setMapMode('religious');
            setIsReligionBuilderOpen(false);
            setReligionBuilderTargetKey(null);
            showStatusBanner(
              `Faith brush ready for ${rel?.name || religionIdOrName}. Paint across counties or realms on the map.`
            );
          }}
        />

        <NewWorldModal
          isOpen={isNewWorldModalOpen}
          onClose={() => setIsNewWorldModalOpen(false)}
          currentSettings={world.settings}
          onCreateWorld={(nextWorld) => {
            setIsPlaying(false);
            monthAccumRef.current = 0;
            setMonthProgress(0);
            setWorld(nextWorld);
            setSelectedBurgId(null);
            setSelectedCharacterId(null);
            setSelectedRealmId(nextWorld.realms[0]?.id || null);
            setSelectedCountyId(null);
            setSelectedArmyId(null);
            setStampBurgRealmId('');
            setBrushUndoStack([]);
            setBrushRedoStack([]);
            setDraftRiverPoints([]);
            setDraftRoutePoints([]);
            setDraftBorderPoints([]);
            setShowLandingScreen(false);
            setUxPrefs((p) => ({ ...p, onboardingCompleted: true }));
            mapCanvasRef.current?.resetView();
          }}
          onNotify={showStatusBanner}
        />

        <RoyalBudgetModal
          isOpen={isRoyalBudgetOpen}
          onClose={() => setIsRoyalBudgetOpen(false)}
          world={world}
          realm={resolvePlayerRealm(world) || activeRealm}
          onUpdateWorld={setWorld}
          onNotify={showStatusBanner}
        />

        {(() => {
          const ruledRealm =
            world.appMode === 'game' && world.playerRealmId
              ? world.realms?.find((r) => r.id === world.playerRealmId)
              : undefined;
          const ruledRuler = ruledRealm?.rulerId
            ? world.characters?.find((c) => c.id === ruledRealm.rulerId && c.isAlive !== false)
            : undefined;
          const eventChar = ruledRuler || activeChar;
          if (!eventChar) return null;
          return (
            <ChronicleEventModal
              isOpen={isCourtEventModalOpen}
              onClose={() => setIsCourtEventModalOpen(false)}
              character={eventChar}
              world={world}
              onApplyEventOutcome={(outcomeText, updatedWorld) => {
                setWorld(updatedWorld);
                showStatusBanner(outcomeText);
              }}
            />
          );
        })()}

        <AssumeLeadershipModal
          isOpen={isAssumeLeadershipOpen}
          onClose={() => setIsAssumeLeadershipOpen(false)}
          world={world}
          currentPlayerRealmId={world.playerRealmId}
          onAssumeRealm={handleAssumeRealmLeadership}
          onEnterObserver={handleEnterObserverMode}
        />

        {successionNotice && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="succession-handoff-title"
            className="fixed inset-0 z-[72] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          >
            <div className="w-full max-w-md rounded-xl border border-amber-600/50 bg-stone-950 p-6 text-stone-100 shadow-2xl space-y-4">
              <div className="space-y-1.5">
                <p className="text-[11px] uppercase tracking-[0.2em] text-amber-400/90">
                  {successionNotice.realmName} · {successionNotice.year} AC
                </p>
                <h3
                  id="succession-handoff-title"
                  className="font-cinzel text-xl font-semibold text-amber-100"
                >
                  The Crown Passes
                </h3>
                <p className="text-sm text-stone-300 leading-relaxed pt-1">
                  The reign of <strong>{successionNotice.oldRulerName}</strong> has ended. You now rule{' '}
                  <strong>{successionNotice.realmName}</strong> in first person as{' '}
                  <strong>
                    {successionNotice.newRulerTitle} {successionNotice.newRulerName}
                  </strong>
                  , age {successionNotice.newRulerAge}.
                </p>
              </div>
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-stone-800">
                <button
                  type="button"
                  onClick={() => {
                    const nextRuler = world.characters?.find((c) => c.id === successionNotice.newRulerId);
                    setSuccessionNotice(null);
                    if (nextRuler) handleSelectCharacter(nextRuler);
                  }}
                  className="px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-stone-950 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  View New Ruler
                </button>
                <button
                  type="button"
                  onClick={() => setSuccessionNotice(null)}
                  className="px-3.5 py-2 rounded-lg border border-stone-800 bg-stone-900 hover:bg-stone-800 text-stone-200 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Continue Reign
                </button>
              </div>
            </div>
          </div>
        )}

        {(() => {
          if (world.appMode !== 'game' || !world.playerRealmId) return null;
          const activePlayerEvent =
            (world.pendingWorldEvents || []).find((ev) => ev.realmId === world.playerRealmId) || null;
          if (!activePlayerEvent) return null;
          return (
            <WorldEventModal
              event={activePlayerEvent}
              world={world}
              onSelectChoice={(eventId, choiceId, preRolled) => {
                let outcomeSummary = '';
                setWorld((prev) => {
                  const next = cloneWorldState(prev);
                  outcomeSummary = resolveWorldEventChoice(next, eventId, choiceId, false, preRolled).summary;
                  return next;
                });
                if (outcomeSummary) showStatusBanner(outcomeSummary);
              }}
              onDeferToCouncil={(eventId) => {
                let outcomeSummary = '';
                setWorld((prev) => {
                  const next = cloneWorldState(prev);
                  const ev = (next.pendingWorldEvents || []).find((x) => x.id === eventId);
                  if (ev) {
                    const realm = next.realms?.find((r) => r.id === ev.realmId);
                    const monarch = next.characters?.find((c) => c.id === (ev.actorId || realm?.rulerId));
                    const picked = pickAIStrategicEventChoice(ev, monarch, realm, next);
                    outcomeSummary = resolveWorldEventChoice(next, eventId, picked.id, true).summary;
                  }
                  return next;
                });
                if (outcomeSummary) showStatusBanner(outcomeSummary);
              }}
            />
          );
        })()}

        {(() => {
          const subjectRealm = resolvePlayerRealm(world);
          if (!subjectRealm || world.appMode === 'builder') return null;
          const untilYear = subjectRealm.budget?.bankruptcyUntilYear || 0;
          if (untilYear <= world.currentYear) return null;
          const bKey = `${subjectRealm.id}:${untilYear}`;
          const activePauseRules =
            uxPrefs.preferredPlaystyle === 'observer'
              ? uxPrefs.autoPauseObserver
              : uxPrefs.autoPauseRuler;
          if (!activePauseRules.bankruptcy) return null;
          if (acknowledgedBankruptcyKey === bKey) return null;
          return (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
              <div className="w-full max-w-md rounded-lg border border-rose-800/80 bg-stone-950 p-5 text-stone-100 space-y-4">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <h3 className="font-cinzel text-base font-bold text-rose-200">
                      Crown Bankruptcy Declared
                    </h3>
                    <p className="text-xs text-stone-300 mt-1 leading-relaxed">
                      The Crown Fisc of <strong>{subjectRealm.name}</strong> has defaulted on its domestic obligations. Sovereign credit is suspended, army morale ceilings are halved, and troop combat discipline is penalized until Year{' '}
                      <span className="font-mono tabular-nums font-bold text-rose-300">{untilYear}</span>.
                    </p>
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-800">
                  <button
                    type="button"
                    onClick={() => {
                      setAcknowledgedBankruptcyKey(bKey);
                      setIsRoyalBudgetOpen(true);
                    }}
                    className="rounded border border-amber-600/60 bg-amber-600/20 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-600/35 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Open Royal Budget
                  </button>
                  <button
                    type="button"
                    onClick={() => setAcknowledgedBankruptcyKey(bKey)}
                    className="rounded border border-stone-800 bg-stone-900 px-3 py-1.5 text-xs text-stone-300 hover:bg-stone-800 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Acknowledge
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

        {statusBanner && (
          <div className="fixed bottom-16 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 px-3.5 py-2 rounded-lg bg-stone-950/95 border border-amber-500/50 text-xs text-stone-100 shadow-2xl max-w-[90vw]">
            <span className="text-amber-300 font-medium truncate">{statusBanner}</span>
            <button
              type="button"
              onClick={() => setStatusBanner(null)}
              className="p-0.5 text-stone-400 hover:text-white cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {showStartupSplash && (
          <div
            role="dialog"
            aria-label="RealmSmith Startup"
            onClick={() => {
              setSplashFading(true);
              window.setTimeout(() => setShowStartupSplash(false), 240);
            }}
            className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-stone-950/92 backdrop-blur-md transition-opacity duration-500 cursor-pointer select-none ${
              splashFading ? 'opacity-0 pointer-events-none' : 'opacity-100'
            }`}
          >
            <img
              src="/realmsmith-logo.png?v=2"
              alt="RealmSmith"
              className="w-60 sm:w-72 md:w-80 h-auto object-contain drop-shadow-[0_14px_38px_rgba(0,0,0,0.85)]"
              draggable={false}
            />
            <p className="mt-4 text-xs tracking-[0.26em] uppercase text-amber-300/80 font-cinzel">
              Cartographia · Imperium · Chronica
            </p>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setSplashFading(true);
                window.setTimeout(() => setShowStartupSplash(false), 240);
              }}
              className="mt-6 px-5 py-2 rounded-lg border border-amber-500/45 bg-stone-900/85 hover:bg-amber-600/25 text-amber-200 font-cinzel text-xs font-semibold tracking-wider uppercase transition-colors cursor-pointer"
            >
              Enter Atlas
            </button>
          </div>
        )}

        <LandingScreen
          visible={showLandingScreen}
          world={world}
          mapStyle={mapStyle}
          hasOptionalModules={getInstalledOptionalPlugins().length > 0}
          onContinueLatestSave={async (slot: SaveSlotMeta) => {
            const res = await loadFromSlotAsync(slot.slotId);
            if (!res.ok || !res.world) {
              showStatusBanner(res.error || 'Could not load the latest save.');
              return;
            }
            const loadedWorld = res.world;
            setIsPlaying(false);
            monthAccumRef.current = 0;
            setMonthProgress(0);
            ensureWorldUniqueIds(loadedWorld);
            setWorld(loadedWorld);
            setSelectedBurgId(null);
            setSelectedCharacterId(null);
            setSelectedRealmId(null);
            setSelectedCountyId(null);
            setSelectedArmyId(null);
            setBrushUndoStack([]);
            setBrushRedoStack([]);
            const loadedSeason = loadedWorld.currentSeason || 'Spring';
            prevSeasonRef.current = loadedSeason;
            const phase =
              loadedSeason === 'Spring' ? 0.5 :
              loadedSeason === 'Summer' ? 1.5 :
              loadedSeason === 'Autumn' ? 2.5 : 3.5;
            seasonPhaseRef.current = phase;
            setSeasonPhase(phase);
            setShowLandingScreen(false);
            playSfx('seal');
            setUxPrefs((p) => ({ ...p, onboardingCompleted: true }));
            mapCanvasRef.current?.resetView();
            showStatusBanner(`Resumed ${slot.worldName} (Year ${loadedWorld.currentYear} AC).`);
          }}
          onPlayAsRuler={() => {
            setUxPrefs((p) => ({
              ...p,
              preferredPlaystyle: 'ruler',
              onboardingCompleted: true,
            }));
            setShowLandingScreen(false);
            playSfx('seal');
            handleSwitchAppMode('game');
            if (!world.playerRealmId) setIsAssumeLeadershipOpen(true);
          }}
          onObserveWorld={() => {
            setUxPrefs((p) => ({
              ...p,
              preferredPlaystyle: 'observer',
              onboardingCompleted: true,
            }));
            setShowLandingScreen(false);
            playSfx('seal');
            handleSwitchAppMode('game');
            handleEnterObserverMode();
          }}
          onOpenWorldBuilder={() => {
            setUxPrefs((p) => ({ ...p, onboardingCompleted: true }));
            setShowLandingScreen(false);
            playSfx('seal');
            handleSwitchAppMode('builder');
          }}
          onOpenNewWorld={() => setIsNewWorldModalOpen(true)}
          onOpenLoadGame={() => setIsSaveLoadOpen(true)}
          onOpenSettings={(tab) => openSettings(tab || 'gameplay')}
          onOpenMods={() => setIsModManagerOpen(true)}
          onOpenShortcuts={() => setIsShortcutsOpen(true)}
          onOpenWiki={() => {
            playSfx('parchment');
            openWiki(null);
          }}
          onRerollSeed={handleRegenerateWorld}
          onCopySeed={handleCopySeedRaw}
          perfProfile={uxPrefs.perfProfile || 'full'}
          onTogglePerfProfile={() =>
            setUxPrefs((p) => ({
              ...p,
              perfProfile: p.perfProfile === 'legacy' ? 'full' : 'legacy',
            }))
          }
        />

        <SettingsModal
          isOpen={isSettingsOpen}
          initialTab={settingsInitialTab}
          onClose={() => setIsSettingsOpen(false)}
          uxPrefs={uxPrefs}
          onUpdateUxPrefs={setUxPrefs}
          simSpeed={simSpeed}
          onChangeSimSpeed={setSimSpeed}
          mapStyle={mapStyle}
          onChangeMapStyle={setMapStyle}
          activeLayers={activeLayers}
          onToggleLayer={handleToggleLayer}
          hasOptionalModules={getInstalledOptionalPlugins().length > 0}
          hasBaseline={hasBaseline}
          showReturnToMenu={!showLandingScreen}
          onOpenModManager={() => setIsModManagerOpen(true)}
          onOpenOptionalModules={() => setIsOptionalModulesOpen(true)}
          onOpenMapExport={() => setIsMapExportOpen(true)}
          onOpenShortcuts={() => setIsShortcutsOpen(true)}
          onOpenWiki={() => openWiki(null)}
          onSaveBaseline={handleSaveCreationBaseline}
          onRewindBaseline={handleRewindToBaseline}
          onReturnToMenu={() => {
            setIsPlaying(false);
            setShowLandingScreen(true);
          }}
          onApplyPlaystyle={(mode) => {
            if (mode === 'observer' && world.playerRealmId) {
              handleEnterObserverMode();
            } else if (mode === 'ruler' && !world.playerRealmId && !showLandingScreen) {
              setIsAssumeLeadershipOpen(true);
            }
          }}
        />

        <WikiModal
          isOpen={isWikiOpen}
          initialArticleId={wikiInitialArticleId}
          onClose={() => setIsWikiOpen(false)}
          readerMeasure={uxPrefs.readerMeasure}
          readerFontSize={uxPrefs.readerFontSize}
          onAction={(action: WikiActionKind) => {
            if (action === 'open_settings') openSettings('gameplay');
            else if (action === 'open_shortcuts') setIsShortcutsOpen(true);
            else if (action === 'open_ledger') {
              setShowLandingScreen(false);
              setIsLedgerOpen(true);
            } else if (action === 'open_compendium') {
              setShowLandingScreen(false);
              setIsCompendiumOpen(true);
            } else if (action === 'open_mods') setIsModManagerOpen(true);
            else if (action === 'open_new_world') setIsNewWorldModalOpen(true);
            else if (action === 'open_saves') setIsSaveLoadOpen(true);
            else if (action === 'enter_builder') {
              setUxPrefs((p) => ({ ...p, onboardingCompleted: true }));
              setShowLandingScreen(false);
              handleSwitchAppMode('builder');
            } else if (action === 'open_chronicles') {
              setShowLandingScreen(false);
              setActiveTab('chronicles');
            }
          }}
        />

        <AtlasLoadingOverlay
          visible={warmupOverlay.active}
          fading={warmupOverlay.fading}
          title={warmupOverlay.title}
          subtitle={warmupOverlay.subtitle}
          percent={warmupOverlay.percent}
          currentYear={warmupOverlay.currentYear}
          targetYear={warmupOverlay.targetYear}
          completedYears={warmupOverlay.completedYears}
          totalYears={warmupOverlay.totalYears}
        />

      </div>
    </ErrorBoundary>
  );
}