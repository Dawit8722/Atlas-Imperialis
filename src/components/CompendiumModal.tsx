import React, { useState, useMemo, useEffect, useCallback } from 'react';
import type { Burg, Character, LoreEntity, LoreCategory, Realm, WorldState } from '../types/world';
import type {
  CompendiumBookConfig,
  CompendiumChapter,
  CompendiumExportOptions,
  CompendiumExportPlateMode,
  CompendiumExportPresetId,
  CompendiumPlate,
  CompendiumVoice,
  CompendiumVolumeId,
  FictionFocusMode,
  FictionLength,
  FictionProseEngine,
  ScriptoriumFictionOptions,
  SummaryChronicleOptions,
  SummaryChronicleScope,
} from '../types/compendium';
import {
  COMPENDIUM_VOICE_META,
  compileNarrativeCompendium,
  compileSummaryChronicleBook,
  draftProseForChapter,
  getDefaultCompendiumConfig,
  resolveCrossLinkTargetId,
} from '../engine/narrativeCompendiumEngine';
import { resolveCompendiumPlate, type RenderedCompendiumPlate } from '../engine/compendiumPlates';
import { getDecadeVolumeRanges } from '../engine/summaryChronicleEngine';
import {
  buildCompiledCompendiumMarkdown,
  buildInteractiveCodexHTML,
  convertMarkdownToHtml,
  downloadTextFile,
  estimateCompendiumExportStats,
  exportCompendiumAsPdf,
  filterBookForExport,
  formatExportByteSize,
  generatePythonExporterScript,
  getCompendiumExportPreset,
  getDefaultCompendiumExportOptions,
} from '../engine/compendiumExporter';
import { exportObsidianVaultZip } from '../engine/obsidianExporter';
import { formatHouseDisplayName } from '../engine/namingEngine';
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Code,
  Download,
  Eye,
  EyeOff,
  Feather,
  FileText,
  Lock,
  Map as MapIcon,
  Pencil,
  Plus,
  Printer,
  Quote,
  ScrollText,
  Search,
  Settings2,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Unlock,
  Users,
  X,
  Building2,
  Save,
  RotateCcw,
  Maximize2,
} from 'lucide-react';

interface CompendiumModalProps {
  isOpen: boolean;
  onClose: () => void;
  world?: WorldState;
  entities: LoreEntity[];
  currentYear: number;
  selectedEntityId?: string;
  isBuilderMode?: boolean;
  onUpsertLore?: (entity: LoreEntity) => void;
  onDeleteLore?: (entityId: string) => void;
  onUpdateCompendiumConfig?: (config: CompendiumBookConfig) => void;
  onSelectCharacter?: (char: Character) => void;
  onSelectRealm?: (realm: Realm) => void;
  onSelectBurg?: (burg: Burg) => void;
  onOpenHouse?: (houseName: string) => void;
  onNotify?: (msg: string) => void;
  embedded?: boolean;
}

const ALL_CATEGORIES: LoreCategory[] = [
  'The High Sagas & Epics',
  'Kingdoms & Empires',
  'Dynasties & Dramatis Personae',
  'Settlements & Citadels',
  'Geography & Landmarks',
  'Cultures & Peoples',
  'Religions & Pantheons',
  'Chronicles & Historical Eras',
];

const VOICE_ORDER: CompendiumVoice[] = [
  'royal_chronicler',
  'spymaster_dossier',
  'guild_almanac',
  'dm_gazetteer',
];

export const CompendiumModal: React.FC<CompendiumModalProps> = ({
  isOpen,
  onClose,
  world,
  entities,
  currentYear,
  selectedEntityId,
  isBuilderMode = false,
  onUpsertLore,
  onDeleteLore,
  onUpdateCompendiumConfig,
  onSelectCharacter,
  onSelectRealm,
  onSelectBurg,
  onOpenHouse,
  onNotify,
  embedded = false,
}) => {
  // Synthesize or fallback world view cleanly
  const effectiveWorld: WorldState = useMemo(() => {
    if (world) return world;
    return {
      settings: {
        seed: 'fallback',
        name: 'Atlas Imperialis',
        terrainSim: { windAngleDeg: 270, raininess: 0.5, seaLevel: 0.2, minRiverFlow: 0.05, brushMode: 'inspect', brushSize: 18, brushStrength: 0.5 },
      },
      currentYear,
      cells: [],
      realms: [],
      counties: [],
      burgs: [],
      characters: [],
      cultures: [],
      religions: [],
      sagas: [],
      history: [],
      loreEntities: entities,
    };
  }, [world, entities, currentYear]);

  const defaultCfg = useMemo(() => getDefaultCompendiumConfig(effectiveWorld), [effectiveWorld]);

  const [activeVoice, setActiveVoice] = useState<CompendiumVoice>(defaultCfg.activeVoice);
  const [playerSafeMode, setPlayerSafeMode] = useState<boolean>(defaultCfg.playerSafeMode);
  const [includeVisualPlates, setIncludeVisualPlates] = useState<boolean>(defaultCfg.includeVisualPlates);
  const [bookTitle, setBookTitle] = useState<string>(defaultCfg.bookTitle);
  const [bookSubtitle, setBookSubtitle] = useState<string>(defaultCfg.subtitle);
  const [authorCredit, setAuthorCredit] = useState<string>(defaultCfg.authorCredit);
  const [includeFictionVolume, setIncludeFictionVolume] = useState<boolean>(
    Boolean(defaultCfg.includeFictionVolume)
  );
  const [fictionLength, setFictionLength] = useState<FictionLength>(
    defaultCfg.fictionOptions?.length || 'novella_8'
  );
  const [fictionFocusMode, setFictionFocusMode] = useState<FictionFocusMode>(
    defaultCfg.fictionOptions?.focusMode || 'auto_highest_drama'
  );
  const [fictionFocusRealmId, setFictionFocusRealmId] = useState<string>(
    defaultCfg.fictionOptions?.focusRealmId || ''
  );
  const [fictionProseEngine, setFictionProseEngine] = useState<FictionProseEngine>(
    defaultCfg.fictionOptions?.proseEngine || 'procedural'
  );
  const [fictionRespectSafeMode, setFictionRespectSafeMode] = useState<boolean>(
    defaultCfg.fictionOptions?.respectPlayerSafeMode ?? defaultCfg.playerSafeMode
  );
  const [includeSummaryChronicle, setIncludeSummaryChronicle] = useState<boolean>(
    Boolean(defaultCfg.includeSummaryChronicle)
  );
  const [summaryChronicleScope, setSummaryChronicleScope] = useState<SummaryChronicleScope>(
    defaultCfg.summaryChronicleOptions?.scope || 'full_history'
  );
  const [summaryChronicleFocusRealmId, setSummaryChronicleFocusRealmId] = useState<string>(
    defaultCfg.summaryChronicleOptions?.focusRealmId || ''
  );
  const [summaryChronicleStartYear, setSummaryChronicleStartYear] = useState<number>(
    defaultCfg.summaryChronicleOptions?.startYear ?? Math.max(1, currentYear - 20)
  );
  const [summaryChronicleEndYear, setSummaryChronicleEndYear] = useState<number>(
    defaultCfg.summaryChronicleOptions?.endYear ?? currentYear
  );
  const [summaryChronicleDecadeIndex, setSummaryChronicleDecadeIndex] = useState<number>(
    defaultCfg.summaryChronicleOptions?.decadeVolumeIndex ?? 0
  );
  const decadeVolumeRanges = useMemo(
    () => getDecadeVolumeRanges(effectiveWorld),
    [effectiveWorld.settings?.year, effectiveWorld.currentYear]
  );
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  // Sync local book config when world seed or current compendium year/defaults change
  useEffect(() => {
    setActiveVoice(defaultCfg.activeVoice);
    setPlayerSafeMode(defaultCfg.playerSafeMode);
    setIncludeVisualPlates(defaultCfg.includeVisualPlates);
    setBookTitle(defaultCfg.bookTitle);
    setBookSubtitle(defaultCfg.subtitle);
    setAuthorCredit(defaultCfg.authorCredit);
    setIncludeFictionVolume(Boolean(defaultCfg.includeFictionVolume));
    setFictionLength(defaultCfg.fictionOptions?.length || 'novella_8');
    setFictionFocusMode(defaultCfg.fictionOptions?.focusMode || 'auto_highest_drama');
    setFictionFocusRealmId(defaultCfg.fictionOptions?.focusRealmId || '');
    setFictionProseEngine(defaultCfg.fictionOptions?.proseEngine || 'procedural');
    setFictionRespectSafeMode(
      defaultCfg.fictionOptions?.respectPlayerSafeMode ?? defaultCfg.playerSafeMode
    );
    setIncludeSummaryChronicle(Boolean(defaultCfg.includeSummaryChronicle));
    setSummaryChronicleScope(defaultCfg.summaryChronicleOptions?.scope || 'full_history');
    setSummaryChronicleFocusRealmId(defaultCfg.summaryChronicleOptions?.focusRealmId || '');
    setSummaryChronicleStartYear(
      defaultCfg.summaryChronicleOptions?.startYear ?? Math.max(1, currentYear - 20)
    );
    setSummaryChronicleEndYear(defaultCfg.summaryChronicleOptions?.endYear ?? currentYear);
  }, [
    effectiveWorld.settings?.seed,
    defaultCfg.activeVoice,
    defaultCfg.playerSafeMode,
    defaultCfg.includeVisualPlates,
    defaultCfg.bookTitle,
    defaultCfg.subtitle,
    defaultCfg.authorCredit,
    defaultCfg.includeFictionVolume,
    defaultCfg.fictionOptions?.length,
    defaultCfg.fictionOptions?.focusMode,
    defaultCfg.fictionOptions?.focusRealmId,
    defaultCfg.fictionOptions?.proseEngine,
    defaultCfg.fictionOptions?.respectPlayerSafeMode,
    defaultCfg.includeSummaryChronicle,
    defaultCfg.summaryChronicleOptions?.scope,
    defaultCfg.summaryChronicleOptions?.focusRealmId,
    defaultCfg.summaryChronicleOptions?.startYear,
    defaultCfg.summaryChronicleOptions?.endYear,
    currentYear,
  ]);

  const currentFictionOptions: ScriptoriumFictionOptions = useMemo(
    () => ({
      length: fictionLength,
      focusMode: fictionFocusMode,
      focusRealmId: fictionFocusMode === 'player_selected_realm' ? fictionFocusRealmId || undefined : undefined,
      proseEngine: fictionProseEngine,
      respectPlayerSafeMode: fictionRespectSafeMode,
      endYear: currentYear,
    }),
    [fictionLength, fictionFocusMode, fictionFocusRealmId, fictionProseEngine, fictionRespectSafeMode, currentYear]
  );

  const currentSummaryChronicleOptions: SummaryChronicleOptions = useMemo(
    () => ({
      scope: summaryChronicleScope,
      focusRealmId: summaryChronicleFocusRealmId || undefined,
      startYear: summaryChronicleScope === 'custom_window' ? summaryChronicleStartYear : undefined,
      endYear: summaryChronicleScope === 'custom_window' ? summaryChronicleEndYear : currentYear,
      decadeVolumeIndex: summaryChronicleScope === 'decade_volumes' ? summaryChronicleDecadeIndex : undefined,
      completeDecadeCoverage: summaryChronicleScope === 'decade_volumes' ? true : undefined,
    }),
    [
      summaryChronicleScope,
      summaryChronicleFocusRealmId,
      summaryChronicleStartYear,
      summaryChronicleEndYear,
      summaryChronicleDecadeIndex,
      currentYear,
    ]
  );

  const persistBookConfig = useCallback(
    (patch: Partial<CompendiumBookConfig>) => {
      const next: CompendiumBookConfig = {
        bookTitle: patch.bookTitle ?? bookTitle,
        subtitle: patch.subtitle ?? bookSubtitle,
        authorCredit: patch.authorCredit ?? authorCredit,
        activeVoice: patch.activeVoice ?? activeVoice,
        playerSafeMode: patch.playerSafeMode ?? playerSafeMode,
        includeVisualPlates: patch.includeVisualPlates ?? includeVisualPlates,
        includeFictionVolume: patch.includeFictionVolume ?? includeFictionVolume,
        fictionOptions: patch.fictionOptions ?? currentFictionOptions,
        includeSummaryChronicle: patch.includeSummaryChronicle ?? includeSummaryChronicle,
        summaryChronicleOptions: patch.summaryChronicleOptions ?? currentSummaryChronicleOptions,
      };
      onUpdateCompendiumConfig?.(next);
    },
    [
      bookTitle,
      bookSubtitle,
      authorCredit,
      activeVoice,
      playerSafeMode,
      includeVisualPlates,
      includeFictionVolume,
      currentFictionOptions,
      includeSummaryChronicle,
      currentSummaryChronicleOptions,
      onUpdateCompendiumConfig,
    ]
  );

  const [studioTab, setStudioTab] = useState<'reader' | 'author' | 'python_code'>('reader');
  const [searchQuery, setSearchQuery] = useState('');
  const [collapsedVolumes, setCollapsedVolumes] = useState<Record<string, boolean>>({});
  const [activeChapterId, setActiveChapterId] = useState<string | null>(null);
  const [showBookConfig, setShowBookConfig] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [showExportCustomizer, setShowExportCustomizer] = useState(false);
  const [exportOptionsOverride, setExportOptionsOverride] = useState<Partial<CompendiumExportOptions> | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Author Studio Draft State & Plate Lightbox
  const [draftEntity, setDraftEntity] = useState<LoreEntity | null>(null);
  const [quickPlateType, setQuickPlateType] = useState<CompendiumPlate['type']>('region_map');
  const [quickPlateTargetId, setQuickPlateTargetId] = useState<string>('');
  const [expandedPlate, setExpandedPlate] = useState<RenderedCompendiumPlate | null>(null);

  const [isPrintDomMounted, setIsPrintDomMounted] = useState(false);
  const effectiveWorldRef = React.useRef<WorldState>(effectiveWorld);
  effectiveWorldRef.current = effectiveWorld;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onBeforePrint = () => setIsPrintDomMounted(true);
    const onAfterPrint = () => setIsPrintDomMounted(false);
    window.addEventListener('beforeprint', onBeforePrint);
    window.addEventListener('afterprint', onAfterPrint);
    return () => {
      window.removeEventListener('beforeprint', onBeforePrint);
      window.removeEventListener('afterprint', onAfterPrint);
    };
  }, []);

  // Compact structural signature so monthly simulation ticks don't force full-book recompilation
  const compendiumWorldKey = useMemo(() => {
    const lore = effectiveWorld.loreEntities || [];
    const sagas = effectiveWorld.sagas || [];
    const firstLore = lore[0];
    const lastLore = lore[lore.length - 1];
    const firstSaga = sagas[0];
    const lastSaga = sagas[sagas.length - 1];
    let loreHash = 0;
    for (let i = 0; i < lore.length; i++) {
      const e = lore[i];
      if (!e) continue;
      loreHash = (loreHash * 31 + (e.name?.length || 0) + (e.body_markdown?.length || 0) + (e.isLocked ? 7 : 0)) | 0;
    }
    const loreSig = `${lore.length}:${firstLore?.id || ''}:${lastLore?.id || ''}:${loreHash}`;
    const sagaSig = `${sagas.length}:${firstSaga?.id || ''}:${lastSaga?.id || ''}`;
    const histLen = effectiveWorld.history?.length || 0;
    const realmsLen = effectiveWorld.realms?.length || 0;
    const burgsLen = effectiveWorld.burgs?.length || 0;
    const warsLen = effectiveWorld.activeWars?.length || 0;
    const burgRev = effectiveWorld.burgRevision || 0;
    const terrRev = effectiveWorld.territoryRevision || 0;
    const seed = String(effectiveWorld.settings?.seed || '');
    return `${seed}|${currentYear}|${loreSig}|${sagaSig}|${histLen}|${realmsLen}|${burgsLen}|${warsLen}|${burgRev}|${terrRev}`;
  }, [
    effectiveWorld.settings?.seed,
    currentYear,
    effectiveWorld.loreEntities,
    effectiveWorld.sagas,
    effectiveWorld.history?.length,
    effectiveWorld.realms?.length,
    effectiveWorld.burgs?.length,
    effectiveWorld.activeWars?.length,
    effectiveWorld.burgRevision,
    effectiveWorld.territoryRevision,
  ]);

  // Compile Narrative Book (memoized strictly on structural world changes + UI lens + fiction/summary options)
  const compiledBook = useMemo(() => {
    if (!isOpen) return null;
    return compileNarrativeCompendium(effectiveWorldRef.current, {
      bookTitle,
      subtitle: bookSubtitle,
      authorCredit,
      activeVoice,
      playerSafeMode,
      includeVisualPlates,
      includeFictionVolume,
      fictionOptions: currentFictionOptions,
      includeSummaryChronicle,
      summaryChronicleOptions: currentSummaryChronicleOptions,
    });
  }, [
    isOpen,
    compendiumWorldKey,
    bookTitle,
    bookSubtitle,
    authorCredit,
    activeVoice,
    playerSafeMode,
    includeVisualPlates,
    includeFictionVolume,
    currentFictionOptions,
    includeSummaryChronicle,
    currentSummaryChronicleOptions,
  ]);

  // Resolve initial selection when modal opens or selectedEntityId changes
  useEffect(() => {
    if (!isOpen || !compiledBook) return;
    if (selectedEntityId) {
      const targetId = resolveCrossLinkTargetId(selectedEntityId, compiledBook.chapters);
      if (targetId) {
        setActiveChapterId(targetId);
        setStudioTab('reader');
        return;
      }
    }
    if (!activeChapterId || !compiledBook.chapters.some((c) => c.id === activeChapterId)) {
      setActiveChapterId(compiledBook.chapters[0]?.id || null);
    }
  }, [isOpen, selectedEntityId, compiledBook]);

  const activeChapter = useMemo(() => {
    if (!compiledBook) return null;
    return (
      compiledBook.chapters.find((c) => c.id === activeChapterId) ||
      compiledBook.chapters[0] ||
      null
    );
  }, [compiledBook, activeChapterId]);

  const activeIndex = useMemo(() => {
    if (!compiledBook || !activeChapter) return -1;
    return compiledBook.chapters.findIndex((c) => c.id === activeChapter.id);
  }, [compiledBook, activeChapter]);

  // Resolved Export Options, Filtered Book & Live Byte Estimates
  const resolvedExportOptions: CompendiumExportOptions | null = useMemo(() => {
    if (!compiledBook) return null;
    const base = getDefaultCompendiumExportOptions(compiledBook, activeChapter?.id);
    if (!exportOptionsOverride) return base;
    const merged: CompendiumExportOptions = {
      ...base,
      ...exportOptionsOverride,
      activeChapterId: activeChapter?.id || base.activeChapterId,
      includeSpoilers: playerSafeMode
        ? false
        : exportOptionsOverride.includeSpoilers ?? base.includeSpoilers,
    };
    return merged;
  }, [compiledBook, activeChapter?.id, exportOptionsOverride, playerSafeMode]);

  const needsExportData = showExportMenu || showExportCustomizer || isPrintDomMounted || isExportingPdf;

  const exportStats = useMemo(() => {
    if (!needsExportData || !compiledBook || !resolvedExportOptions) return null;
    return estimateCompendiumExportStats(effectiveWorldRef.current, compiledBook, resolvedExportOptions);
  }, [needsExportData, compendiumWorldKey, compiledBook, resolvedExportOptions]);

  const filteredBookForExport = useMemo(() => {
    if (!needsExportData || !compiledBook || !resolvedExportOptions) return compiledBook;
    return filterBookForExport(effectiveWorldRef.current, compiledBook, resolvedExportOptions);
  }, [needsExportData, compendiumWorldKey, compiledBook, resolvedExportOptions]);

  const updateExportOptions = useCallback(
    (patch: Partial<CompendiumExportOptions>) => {
      setExportOptionsOverride((prev) => ({ ...(prev || {}), ...patch }));
    },
    []
  );

  const applyExportPreset = useCallback(
    (preset: CompendiumExportPresetId) => {
      if (!compiledBook) return;
      if (preset === 'summary_chronicle_20p' && !includeSummaryChronicle) {
        setIncludeSummaryChronicle(true);
        persistBookConfig({ includeSummaryChronicle: true });
      }
      setExportOptionsOverride(getCompendiumExportPreset(preset, compiledBook, activeChapter?.id));
    },
    [compiledBook, activeChapter?.id, includeSummaryChronicle, persistBookConfig]
  );

  // Keyboard navigation (Left/Right arrows between chapters, Escape to close overlays)
  useEffect(() => {
    if (!isOpen || !compiledBook) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && expandedPlate) {
        e.stopPropagation();
        setExpandedPlate(null);
        return;
      }
      if (e.key === 'Escape' && showExportCustomizer) {
        e.stopPropagation();
        setShowExportCustomizer(false);
        return;
      }
      if (studioTab !== 'reader' || expandedPlate || showExportCustomizer) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'ArrowLeft' && activeIndex > 0) {
        e.preventDefault();
        setActiveChapterId(compiledBook.chapters[activeIndex - 1].id);
      } else if (e.key === 'ArrowRight' && activeIndex >= 0 && activeIndex < compiledBook.chapters.length - 1) {
        e.preventDefault();
        setActiveChapterId(compiledBook.chapters[activeIndex + 1].id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, compiledBook, studioTab, activeIndex, expandedPlate, showExportCustomizer]);

  // Lazy-render plates ONLY for the active chapter
  const renderedActivePlates = useMemo(() => {
    if (!isOpen || !activeChapter || !includeVisualPlates) return [] as RenderedCompendiumPlate[];
    const list: RenderedCompendiumPlate[] = [];
    for (const plate of activeChapter.plates) {
      const res = resolveCompendiumPlate(effectiveWorld, plate);
      if (res) list.push(res);
    }
    return list;
  }, [isOpen, activeChapter, includeVisualPlates, effectiveWorld]);

  // Sync draft entity when entering Author Studio or switching active chapter in Author Studio
  const openChapterInAuthor = useCallback((ch: CompendiumChapter) => {
    setDraftEntity({
      id: ch.id,
      category: ch.category,
      name: ch.name,
      summary: ch.summary,
      body_markdown: ch.body_markdown,
      stateId: ch.stateId,
      burgId: ch.burgId,
      characterId: ch.characterId,
      tags: [...ch.tags],
      chapterOrder: ch.chapterOrder,
      isLocked: ch.isLocked,
      isSecret: ch.isSecret,
      epigraph: ch.epigraph,
      plates: ch.plates.map((p) => ({ ...p })),
      linkedIds: [...ch.linkedIds],
    });
    setConfirmDeleteId(null);
    setStudioTab('author');
  }, []);

  // Navigation handler for [[Cross-Links]] and Backlinks
  const handleNavigateToLink = useCallback(
    (labelOrId: string) => {
      if (!compiledBook) return;
      const targetId = resolveCrossLinkTargetId(labelOrId, compiledBook.chapters);
      if (targetId) {
        setActiveChapterId(targetId);
        setStudioTab('reader');
      } else {
        onNotify?.(`"${labelOrId}" has no indexed chapter in the active edition.`);
      }
    },
    [compiledBook, onNotify]
  );

  // Filtering chapters in Left Drawer
  const matchesSearch = useCallback(
    (ch: CompendiumChapter) => {
      const q = searchQuery.trim().toLowerCase();
      if (!q) return true;
      return (
        ch.name.toLowerCase().includes(q) ||
        ch.summary.toLowerCase().includes(q) ||
        ch.category.toLowerCase().includes(q) ||
        ch.tags.some((t) => t.toLowerCase().includes(q))
      );
    },
    [searchQuery]
  );

  if (!isOpen || !compiledBook) return null;

  const canModifyLore = Boolean(onUpsertLore);

  // Quick actions on chapters (Lock toggle, Reorder Up/Down)
  const buildPersistedFromChapter = (ch: CompendiumChapter, patch: Partial<LoreEntity>): LoreEntity => ({
    id: ch.id,
    category: ch.category,
    name: ch.name,
    summary: ch.summary,
    body_markdown: ch.body_markdown,
    stateId: ch.stateId,
    burgId: ch.burgId,
    characterId: ch.characterId,
    tags: ch.tags,
    chapterOrder: ch.chapterOrder,
    isLocked: ch.isLocked,
    isSecret: ch.isSecret,
    epigraph: ch.epigraph,
    plates: ch.plates,
    linkedIds: ch.linkedIds,
    ...patch,
  });

  const handleToggleLock = (ch: CompendiumChapter) => {
    if (!onUpsertLore) return;
    const nextLocked = !ch.isLocked;
    onUpsertLore(buildPersistedFromChapter(ch, { isLocked: nextLocked }));
    onNotify?.(
      nextLocked
        ? `"${ch.name}" locked against auto-regeneration.`
        : `"${ch.name}" unlocked for live voice synthesis.`
    );
  };

  const handleReorderChapter = (volumeId: CompendiumVolumeId, chapterId: string, dir: -1 | 1) => {
    if (!onUpsertLore) return;
    const list = compiledBook.chaptersByVolume[volumeId];
    const idx = list.findIndex((c) => c.id === chapterId);
    const swapIdx = idx + dir;
    if (idx < 0 || swapIdx < 0 || swapIdx >= list.length) return;
    const current = list[idx];
    const target = list[swapIdx];
    const currentOrder = idx + 1;
    const targetOrder = swapIdx + 1;
    onUpsertLore(buildPersistedFromChapter(current, { chapterOrder: targetOrder }));
    onUpsertLore(buildPersistedFromChapter(target, { chapterOrder: currentOrder }));
  };

  // Create brand new custom chapter
  const handleCreateNewChapter = () => {
    const newId = `lore_custom_${Date.now()}`;
    const draft: LoreEntity = {
      id: newId,
      category: 'The High Sagas & Epics',
      name: 'New Illuminated Chapter',
      summary: 'A bespoke chronicle inscribed in the Imperial Scriptorium.',
      body_markdown:
        '### Manuscript Account\nWrite canonical history, secret treaties, or regional folklore. Wrap names like [[Atlas Imperialis]] in double brackets to forge instant links.',
      epigraph: '',
      tags: ['Custom'],
      isLocked: true,
      isSecret: false,
      chapterOrder: 500,
      plates: [],
    };
    setActiveChapterId(newId);
    setDraftEntity(draft);
    setStudioTab('author');
  };

  // Exports
  const handleDownloadPdf = async () => {
    if (isExportingPdf || !compiledBook) return;
    if (exportStats && exportStats.selectedChapters === 0) {
      onNotify?.('Select at least one volume or chapter in Export Options.');
      return;
    }
    setShowExportMenu(false);
    setShowExportCustomizer(false);
    setIsExportingPdf(true);
    try {
      if (window.desktopAPI?.exportPdf) {
        await window.desktopAPI.exportPdf(`ImperialScriptorium-Year-${currentYear}.pdf`);
        onNotify?.('Exported Compendium PDF.');
        return;
      }
      const res = await exportCompendiumAsPdf(
        effectiveWorld,
        compiledBook,
        includeVisualPlates,
        resolvedExportOptions || undefined
      );
      onNotify?.(`Downloaded ${res.filename} (${res.pageCount} pages).`);
    } catch (err) {
      console.error('Compendium PDF export failed:', err);
      onNotify?.('PDF generation encountered an error; opening browser Print dialog instead.');
      window.print();
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleExportSummaryChroniclePdf = async () => {
    if (isExportingPdf) return;
    setShowExportMenu(false);
    setShowExportCustomizer(false);
    setIsExportingPdf(true);
    try {
      // Yield a frame so the exporting spinner paints before CPU-intensive PDF generation begins
      await new Promise<void>((resolve) =>
        typeof requestAnimationFrame === 'function'
          ? requestAnimationFrame(() => setTimeout(resolve, 0))
          : setTimeout(resolve, 0)
      );
      const summaryBook = compileSummaryChronicleBook(effectiveWorld, {
        bookTitle,
        subtitle: bookSubtitle,
        authorCredit,
        activeVoice,
        playerSafeMode,
        includeVisualPlates,
        includeSummaryChronicle: true,
        summaryChronicleOptions: currentSummaryChronicleOptions,
      });
      const preset = getCompendiumExportPreset(
        'summary_chronicle_20p',
        summaryBook,
        'lore_summary_folio_01_executive_audit'
      );
      if (window.desktopAPI?.exportPdf) {
        await window.desktopAPI.exportPdf(`ImperialScriptorium-SummaryChronicle-Year-${currentYear}.pdf`);
        onNotify?.('Exported 20-Page Master Summary Chronicle PDF.');
        return;
      }
      const res = await exportCompendiumAsPdf(
        effectiveWorld,
        summaryBook,
        includeVisualPlates,
        preset
      );
      onNotify?.(`Downloaded ${res.filename} (${res.pageCount} pages).`);
    } catch (err) {
      console.error('Summary Chronicle PDF export failed:', err);
      onNotify?.('PDF generation encountered an error; opening browser Print dialog instead.');
      window.print();
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handlePrint = async () => {
    setShowExportMenu(false);
    setShowExportCustomizer(false);
    setIsPrintDomMounted(true);
    await new Promise<void>((resolve) =>
      typeof requestAnimationFrame === 'function'
        ? requestAnimationFrame(() => setTimeout(resolve, 16))
        : setTimeout(resolve, 16)
    );
    try {
      if (window.desktopAPI?.exportPdf) {
        await window.desktopAPI.exportPdf(`ImperialScriptorium-Year-${currentYear}.pdf`);
        return;
      }
      window.print();
    } finally {
      setIsPrintDomMounted(false);
    }
  };

  const handleDownloadHTML = () => {
    if (!compiledBook) return;
    if (exportStats && exportStats.selectedChapters === 0) {
      onNotify?.('Select at least one volume or chapter in Export Options.');
      return;
    }
    setShowExportMenu(false);
    setShowExportCustomizer(false);
    const html = buildInteractiveCodexHTML(
      effectiveWorld,
      compiledBook,
      resolvedExportOptions || undefined
    );
    downloadTextFile(`ImperialScriptorium-Codex-Year-${currentYear}.html`, html, 'text/html');
    onNotify?.(`Exported interactive HTML5 Codex (${exportStats?.selectedChapters ?? compiledBook.chapters.length} chapters).`);
  };

  const handleDownloadObsidian = () => {
    if (!compiledBook) return;
    if (exportStats && exportStats.selectedChapters === 0) {
      onNotify?.('Select at least one volume or chapter in Export Options.');
      return;
    }
    setShowExportMenu(false);
    setShowExportCustomizer(false);
    const res = exportObsidianVaultZip(
      effectiveWorld,
      compiledBook,
      undefined,
      resolvedExportOptions || undefined
    );
    onNotify?.(`Exported Obsidian Vault (${res.fileCount} files).`);
  };

  const handleDownloadMarkdown = () => {
    if (!compiledBook) return;
    if (exportStats && exportStats.selectedChapters === 0) {
      onNotify?.('Select at least one volume or chapter in Export Options.');
      return;
    }
    setShowExportMenu(false);
    setShowExportCustomizer(false);
    const md = buildCompiledCompendiumMarkdown(
      compiledBook,
      currentYear,
      effectiveWorld,
      resolvedExportOptions || undefined
    );
    downloadTextFile(`ImperialScriptorium-Year-${currentYear}.md`, md, 'text/markdown');
    onNotify?.(`Exported formatted Markdown (${exportStats?.selectedChapters ?? compiledBook.chapters.length} chapters).`);
  };

  const handleDownloadJSON = () => {
    if (!filteredBookForExport) return;
    if (filteredBookForExport.chapters.length === 0) {
      onNotify?.('Select at least one volume or chapter in Export Options.');
      return;
    }
    setShowExportMenu(false);
    setShowExportCustomizer(false);
    const payload = {
      config: filteredBookForExport.config,
      year: currentYear,
      eras: filteredBookForExport.eras,
      chapters: filteredBookForExport.chapters,
    };
    downloadTextFile(`ImperialScriptorium-Year-${currentYear}.json`, JSON.stringify(payload, null, 2), 'application/json');
    onNotify?.(`Exported structured Compendium JSON (${filteredBookForExport.chapters.length} chapters).`);
  };

  const handleCopyPython = () => {
    const sourceBook = filteredBookForExport || compiledBook;
    if (!sourceBook) return;
    const py = generatePythonExporterScript(
      sourceBook.chapters.map((c) => buildPersistedFromChapter(c, {}))
    );
    navigator.clipboard.writeText(py);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  // Quick Insert handlers in Author Studio
  const insertSnippetIntoDraft = (snippet: string) => {
    if (!draftEntity) return;
    setDraftEntity({
      ...draftEntity,
      body_markdown: draftEntity.body_markdown
        ? `${draftEntity.body_markdown.trimEnd()}\n\n${snippet}`
        : snippet,
    });
  };

  const handleAttachPlateToDraft = (type: CompendiumPlate['type'], targetId: string, caption: string) => {
    if (!draftEntity || !targetId) return;
    const existingPlates = draftEntity.plates || [];
    if (existingPlates.some((p) => p.type === type && p.targetId === targetId)) return;
    setDraftEntity({
      ...draftEntity,
      plates: [...existingPlates, { type, targetId, caption }],
    });
  };

  // Rich inline renderer supporting **bold**, *italic*, and clickable [[WikiLinks]]
  const renderRichProseLine = (text: string) => {
    const tokens = text.split(/(\[\[[^\]]+\]\]|\*\*[^*]+\*\*|\*[^*]+\*)/g);
    return tokens.map((tok, i) => {
      if (tok.startsWith('[[') && tok.endsWith(']]')) {
        const rawInner = tok.slice(2, -2);
        const pipeIdx = rawInner.indexOf('|');
        const targetKey = pipeIdx >= 0 ? rawInner.slice(0, pipeIdx).trim() : rawInner.trim();
        const displayLabel = pipeIdx >= 0 ? rawInner.slice(pipeIdx + 1).trim() : rawInner.trim();
        const resolved = resolveCrossLinkTargetId(targetKey, compiledBook.chapters);
        return (
          <button
            key={i}
            type="button"
            onClick={() => handleNavigateToLink(targetKey)}
            className={`inline font-serif underline decoration-dotted underline-offset-4 transition-colors cursor-pointer ${
              resolved
                ? 'text-[#9A3412] hover:text-[#7C2D12]'
                : 'text-stone-700 hover:text-stone-900'
            }`}
            title={resolved ? `Jump to ${displayLabel}` : `Unindexed reference: ${displayLabel}`}
          >
            {displayLabel}
          </button>
        );
      }
      if (tok.startsWith('**') && tok.endsWith('**')) {
        return (
          <strong key={i} className="font-semibold text-stone-900">
            {tok.slice(2, -2)}
          </strong>
        );
      }
      if (tok.startsWith('*') && tok.endsWith('*')) {
        return (
          <em key={i} className="italic text-stone-700">
            {tok.slice(1, -1)}
          </em>
        );
      }
      return <React.Fragment key={i}>{tok}</React.Fragment>;
    });
  };

  const splitTableRowCells = (line: string): string[] => {
    const trimmed = line.trim();
    const inner = trimmed.startsWith('|') ? trimmed.slice(1) : trimmed;
    const clean = inner.endsWith('|') ? inner.slice(0, -1) : inner;
    const cells: string[] = [];
    let cur = '';
    let bracketDepth = 0;
    for (let i = 0; i < clean.length; i++) {
      if (clean[i] === '[' && clean[i + 1] === '[') {
        bracketDepth += 1;
        cur += '[[';
        i++;
        continue;
      }
      if (clean[i] === ']' && clean[i + 1] === ']' && bracketDepth > 0) {
        bracketDepth -= 1;
        cur += ']]';
        i++;
        continue;
      }
      if (clean[i] === '|' && bracketDepth === 0) {
        cells.push(cur.trim());
        cur = '';
        continue;
      }
      cur += clean[i];
    }
    cells.push(cur.trim());
    return cells;
  };

  const renderMarkdownBlocks = (md: string, dropCapFirstPara = false) => {
    const lines = md.split('\n');
    const blocks: React.ReactNode[] = [];
    let listItems: string[] = [];
    let paraLines: string[] = [];
    let tableRows: string[][] = [];
    let tableAligns: Array<'left' | 'center' | 'right'> = [];
    let firstParaUsed = false;

    const flushPara = (keyBase: number) => {
      if (paraLines.length === 0) return;
      const joined = paraLines.join(' ');
      const applyDropCap = dropCapFirstPara && !firstParaUsed;
      firstParaUsed = true;
      blocks.push(
        <p
          key={`p_${keyBase}`}
          className={`font-editorial text-[15px] leading-[1.78] text-[#1C1917] ${
            applyDropCap
              ? 'first-letter:text-[3.1rem] first-letter:font-cinzel first-letter:font-bold first-letter:float-left first-letter:leading-[0.82] first-letter:mr-3 first-letter:mt-1 first-letter:text-[#78350F]'
              : ''
          }`}
        >
          {renderRichProseLine(joined)}
        </p>
      );
      paraLines = [];
    };

    const flushList = (keyBase: number) => {
      if (listItems.length === 0) return;
      blocks.push(
        <ul key={`ul_${keyBase}`} className="space-y-1.5 pl-4 list-disc marker:text-[#78350F]">
          {listItems.map((item, idx) => (
            <li key={idx} className="font-editorial text-[14.5px] leading-relaxed text-[#292524]">
              {renderRichProseLine(item)}
            </li>
          ))}
        </ul>
      );
      listItems = [];
    };

    const flushTable = (keyBase: number) => {
      if (tableRows.length === 0) return;
      const [header, ...bodyRows] = tableRows;
      blocks.push(
        <div key={`tbl_${keyBase}`} className="my-3 overflow-x-auto border border-[#D6CEBE] rounded-sm bg-[#FBF9F5]">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-[#F4EFE4] border-b border-[#D6CEBE]">
                {header.map((cell, ci) => {
                  const align = tableAligns[ci] || 'left';
                  return (
                    <th
                      key={ci}
                      className={`px-2.5 py-2 font-sans text-[10.5px] font-bold uppercase tracking-wider text-[#78350F] ${
                        align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : 'text-left'
                      }`}
                    >
                      {renderRichProseLine(cell)}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7E0D2]">
              {bodyRows.map((row, ri) => (
                <tr key={ri} className="hover:bg-[#F7F4EE]/80 transition-colors">
                  {row.map((cell, ci) => {
                    const align = tableAligns[ci] || 'left';
                    return (
                      <td
                        key={ci}
                        className={`px-2.5 py-1.5 font-editorial text-[12.5px] text-[#292524] ${
                          align === 'right'
                            ? 'text-right font-mono tabular-nums text-[11.5px]'
                            : align === 'center'
                            ? 'text-center'
                            : 'text-left'
                        }`}
                      >
                        {renderRichProseLine(cell)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      tableRows = [];
      tableAligns = [];
    };

    lines.forEach((raw, idx) => {
      const line = raw.trim();
      if (!line) {
        flushPara(idx);
        flushList(idx);
        flushTable(idx);
        return;
      }
      if (line.startsWith('|') && line.endsWith('|')) {
        flushPara(idx);
        flushList(idx);
        if (/^\|(?:\s*:?-{2,}:?\s*\|)+\s*$/.test(line)) {
          tableAligns = splitTableRowCells(line).map((sep) => {
            if (sep.startsWith(':') && sep.endsWith(':')) return 'center';
            if (sep.endsWith(':')) return 'right';
            return 'left';
          });
          return;
        }
        tableRows.push(splitTableRowCells(line));
        return;
      }
      flushTable(idx);

      if (line.startsWith('#### ')) {
        flushPara(idx);
        flushList(idx);
        blocks.push(
          <h4
            key={`h4_${idx}`}
            className="font-cinzel text-xs font-bold tracking-wide text-stone-700 pt-2 pb-0.5"
          >
            {renderRichProseLine(line.slice(5))}
          </h4>
        );
      } else if (line.startsWith('### ')) {
        flushPara(idx);
        flushList(idx);
        blocks.push(
          <h3
            key={`h3_${idx}`}
            className="font-cinzel text-sm font-bold tracking-wide text-[#78350F] pt-3 pb-1 border-b border-stone-300/70"
          >
            {renderRichProseLine(line.slice(4))}
          </h3>
        );
      } else if (line.startsWith('## ') || line.startsWith('# ')) {
        flushPara(idx);
        flushList(idx);
        blocks.push(
          <h3
            key={`h2_${idx}`}
            className="font-cinzel text-base font-bold text-[#1C1917] pt-3 pb-1 border-b border-stone-300"
          >
            {renderRichProseLine(line.replace(/^#{1,3}\s+/, ''))}
          </h3>
        );
      } else if (line.startsWith('> ')) {
        flushPara(idx);
        flushList(idx);
        blocks.push(
          <blockquote
            key={`bq_${idx}`}
            className="my-3 py-2.5 px-4 border-y border-stone-300 font-editorial italic text-sm text-stone-700 bg-[#F4EFE4]/60"
          >
            {renderRichProseLine(line.slice(2))}
          </blockquote>
        );
      } else if (line.startsWith('- ') || line.startsWith('* ') || /^\d+\.\s/.test(line)) {
        flushPara(idx);
        listItems.push(line.replace(/^(?:- |\* |\d+\.\s)/, ''));
      } else {
        flushList(idx);
        paraLines.push(line);
      }
    });

    flushPara(lines.length + 1);
    flushList(lines.length + 2);
    flushTable(lines.length + 3);
    return blocks;
  };

  // Printable chapters with resolved plates (evaluated only when component mounts; fast cached lookup)
  const activeVolumeDef = activeChapter
    ? compiledBook.volumes.find((v) => v.id === activeChapter.volumeId)
    : undefined;

  const prevChapter = activeIndex > 0 ? compiledBook.chapters[activeIndex - 1] : null;
  const nextChapter =
    activeIndex >= 0 && activeIndex < compiledBook.chapters.length - 1
      ? compiledBook.chapters[activeIndex + 1]
      : null;

  return (
    <div
      className={
        embedded
          ? 'compendium-modal-shell flex-1 min-h-0 flex flex-col w-full h-full select-text overflow-hidden bg-stone-950'
          : 'compendium-modal-shell fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-2 sm:p-4 select-text overflow-hidden'
      }
    >
      {/* Main Studio Shell */}
      <div
        className={
          embedded
            ? 'w-full flex-1 min-h-0 flex flex-col bg-stone-950 overflow-hidden no-print'
            : 'w-full max-w-[1400px] h-[94vh] flex flex-col bg-stone-950 border border-stone-800 rounded-2xl shadow-2xl overflow-hidden no-print'
        }
      >
        {/* Top Studio Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-stone-800 bg-stone-950 shrink-0">
          {/* Left: Scriptorium Brand + Config Popover */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#2A2118] border border-amber-800/50 flex items-center justify-center shrink-0">
              <BookOpen className="w-4 h-4 text-amber-400" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="font-cinzel font-bold text-sm sm:text-base text-stone-100 truncate">
                  {bookTitle}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowBookConfig((v) => !v)}
                  className="p-1 rounded text-stone-400 hover:text-amber-300 hover:bg-stone-900 transition-colors cursor-pointer"
                  title="Edit Book Title & Colophon"
                >
                  <Settings2 className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="text-[11px] text-stone-400 truncate flex items-center gap-1.5 tabular-nums">
                <span>{COMPENDIUM_VOICE_META[activeVoice].label}</span>
                <span aria-hidden="true">·</span>
                <span>Year {currentYear} AC</span>
                <span aria-hidden="true">·</span>
                <span>{compiledBook.chapters.length} Chapters</span>
              </div>
            </div>
          </div>

          {/* Center: 4-Voice Switcher */}
          <div
            className="flex items-center gap-1 p-1 bg-stone-900 border border-stone-800 rounded-lg overflow-x-auto no-scrollbar"
            role="tablist"
            aria-label="Narrative Voice"
          >
            {VOICE_ORDER.map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => {
                  setActiveVoice(v);
                  persistBookConfig({ activeVoice: v });
                }}
                title={COMPENDIUM_VOICE_META[v].description}
                className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeVoice === v
                    ? 'bg-amber-700 text-white shadow-sm'
                    : 'text-stone-400 hover:text-stone-200 hover:bg-stone-800'
                }`}
              >
                {COMPENDIUM_VOICE_META[v].shortLabel}
              </button>
            ))}
          </div>

          {/* Right: Edition Filter, Reader/Author Mode, Export & Close */}
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {/* Player-Safe Filter */}
            <button
              type="button"
              onClick={() => {
                const next = !playerSafeMode;
                setPlayerSafeMode(next);
                persistBookConfig({ playerSafeMode: next });
              }}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                playerSafeMode
                  ? 'bg-emerald-950/60 border-emerald-700/60 text-emerald-200'
                  : 'bg-stone-900 border-stone-800 text-stone-300 hover:text-white'
              }`}
              title={
                playerSafeMode
                  ? 'Player-Safe Edition: Secret chapters & Spymaster spoilers stripped'
                  : 'Full Edition: Includes secret intelligence & DM spoilers'
              }
            >
              {playerSafeMode ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              <span>{playerSafeMode ? 'Player-Safe' : 'Full Edition'}</span>
            </button>

            {/* Dramatized Novel Toggle */}
            <button
              type="button"
              onClick={() => {
                const next = !includeFictionVolume;
                setIncludeFictionVolume(next);
                persistBookConfig({ includeFictionVolume: next });
                if (next) {
                  setStudioTab('reader');
                  setActiveChapterId('lore_fiction_ch_1');
                  onNotify?.('Compiled multi-chapter Dramatized Novel in Volume VII.');
                }
              }}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                includeFictionVolume
                  ? 'bg-amber-950/70 border-amber-700/70 text-amber-200'
                  : 'bg-stone-900 border-stone-800 text-stone-300 hover:text-white'
              }`}
              title="Compile multi-chapter, 3-POV character drama from simulation events (Volume VII)"
            >
              <Feather className="w-3.5 h-3.5" />
              <span>Dramatized Novel</span>
            </button>

            {/* 20-Page Summary Chronicle Toggle */}
            <button
              type="button"
              onClick={() => {
                const next = !includeSummaryChronicle;
                setIncludeSummaryChronicle(next);
                persistBookConfig({ includeSummaryChronicle: next });
                if (next) {
                  setStudioTab('reader');
                  setActiveChapterId('lore_summary_folio_01_executive_audit');
                  onNotify?.('Compiled 20-Folio Master Summary Chronicle in Volume VIII.');
                }
              }}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                includeSummaryChronicle
                  ? 'bg-amber-950/70 border-amber-700/70 text-amber-200'
                  : 'bg-stone-900 border-stone-800 text-stone-300 hover:text-white'
              }`}
              title="Compile expanded 20-folio summary chronicle of wars, battles, finances, coups, sagas & statecraft (Volume VIII)"
            >
              <ScrollText className="w-3.5 h-3.5" />
              <span>20-Page Chronicle</span>
            </button>

            {/* Book Reader vs Author Studio Switch */}
            <div className="flex items-center p-1 bg-stone-900 border border-stone-800 rounded-lg">
              <button
                type="button"
                onClick={() => setStudioTab('reader')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  studioTab === 'reader'
                    ? 'bg-stone-800 text-amber-200'
                    : 'text-stone-400 hover:text-stone-200'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Book Reader</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (activeChapter) {
                    openChapterInAuthor(activeChapter);
                  } else {
                    setStudioTab('author');
                  }
                }}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  studioTab === 'author'
                    ? 'bg-stone-800 text-amber-200'
                    : 'text-stone-400 hover:text-stone-200'
                }`}
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Author Studio</span>
              </button>
            </div>

            {/* Download A4 PDF */}
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isExportingPdf}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-700 hover:bg-amber-600 disabled:opacity-60 text-white rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{isExportingPdf ? 'Generating PDF...' : 'Export PDF'}</span>
            </button>

            {/* Export Suite & Selective Export Customizer */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowExportMenu((v) => !v)}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-stone-800 hover:bg-stone-700 text-stone-200 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export</span>
                {exportStats && exportStats.selectedChapters < exportStats.totalChapters && (
                  <span className="text-[10px] font-mono text-amber-300 tabular-nums">
                    ({exportStats.selectedChapters})
                  </span>
                )}
                <ChevronDown className="w-3 h-3" />
              </button>
              {showExportMenu && (
                <div
                  className="absolute right-0 mt-1.5 w-72 bg-stone-900 border border-stone-700 rounded-xl shadow-2xl py-1.5 z-40"
                  onMouseLeave={() => setShowExportMenu(false)}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setShowExportMenu(false);
                      setShowExportCustomizer(true);
                    }}
                    className="w-full text-left px-3.5 py-2 text-xs text-amber-200 font-medium hover:bg-stone-800 flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5">
                      <SlidersHorizontal className="w-3.5 h-3.5 text-amber-400" />
                      <span>Customize What to Export...</span>
                    </span>
                    {exportStats && (
                      <span className="text-[10px] font-mono text-stone-400 tabular-nums">
                        {exportStats.selectedChapters}/{exportStats.totalChapters} ch
                      </span>
                    )}
                  </button>
                  <div className="my-1 border-t border-stone-800" />
                  <button
                    type="button"
                    onClick={handleDownloadPdf}
                    className="w-full text-left px-3.5 py-2 text-xs text-amber-200 font-medium hover:bg-stone-800 flex items-center justify-between cursor-pointer"
                  >
                    <span>A4 Compendium Book (.pdf)</span>
                    <span className="text-[10px] font-mono text-amber-400 tabular-nums">
                      ~{exportStats ? formatExportByteSize(exportStats.estimatedBytesByFormat.pdf) : 'PDF'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportSummaryChroniclePdf}
                    className="w-full text-left px-3.5 py-2 text-xs text-amber-300 font-medium hover:bg-stone-800 flex items-center justify-between cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5">
                      <ScrollText className="w-3.5 h-3.5 text-amber-400" />
                      <span>20-Page Summary Chronicle (.pdf)</span>
                    </span>
                    <span className="text-[10px] font-mono text-amber-400 tabular-nums">
                      20 folios
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handlePrint}
                    className="w-full text-left px-3.5 py-2 text-xs text-stone-200 hover:bg-stone-800 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5 text-stone-400" />
                    <span>Print Dialog (A4 Layout)</span>
                  </button>
                  <div className="my-1 border-t border-stone-800" />
                  <button
                    type="button"
                    onClick={handleDownloadObsidian}
                    className="w-full text-left px-3.5 py-2 text-xs text-stone-200 hover:bg-stone-800 flex items-center justify-between cursor-pointer"
                  >
                    <span>Obsidian Wiki Vault (.zip)</span>
                    <span className="text-[10px] font-mono text-stone-400 tabular-nums">
                      ~{exportStats ? formatExportByteSize(exportStats.estimatedBytesByFormat.obsidian) : 'zip'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadHTML}
                    className="w-full text-left px-3.5 py-2 text-xs text-stone-200 hover:bg-stone-800 flex items-center justify-between cursor-pointer"
                  >
                    <span>Interactive HTML5 Codex (.html)</span>
                    <span className="text-[10px] font-mono text-stone-400 tabular-nums">
                      ~{exportStats ? formatExportByteSize(exportStats.estimatedBytesByFormat.html) : 'html'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadMarkdown}
                    className="w-full text-left px-3.5 py-2 text-xs text-stone-200 hover:bg-stone-800 flex items-center justify-between cursor-pointer"
                  >
                    <span>Formatted Markdown (.md)</span>
                    <span className="text-[10px] font-mono text-stone-400 tabular-nums">
                      ~{exportStats ? formatExportByteSize(exportStats.estimatedBytesByFormat.markdown) : 'md'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadJSON}
                    className="w-full text-left px-3.5 py-2 text-xs text-stone-200 hover:bg-stone-800 flex items-center justify-between cursor-pointer"
                  >
                    <span>Structured JSON (.json)</span>
                    <span className="text-[10px] font-mono text-stone-400 tabular-nums">
                      ~{exportStats ? formatExportByteSize(exportStats.estimatedBytesByFormat.json) : 'json'}
                    </span>
                  </button>
                  <div className="my-1 border-t border-stone-800" />
                  <button
                    type="button"
                    onClick={() => {
                      setShowExportMenu(false);
                      setStudioTab('python_code');
                    }}
                    className="w-full text-left px-3.5 py-2 text-xs text-stone-400 hover:bg-stone-800 hover:text-stone-200 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Code className="w-3.5 h-3.5" />
                    <span>Python WeasyPrint Script</span>
                  </button>
                </div>
              )}
            </div>

            {!embedded && (
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 text-stone-400 hover:text-white hover:bg-stone-800 rounded-lg transition-colors cursor-pointer"
                aria-label="Close Imperial Scriptorium"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>

        {/* Collapsible Colophon / Book Config Bar */}
        {showBookConfig && (
          <div className="px-4 py-3 bg-stone-900 border-b border-stone-800 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end shrink-0">
            <div>
              <label className="block text-[11px] text-stone-400 mb-1">Book Title</label>
              <input
                type="text"
                value={bookTitle}
                onChange={(e) => {
                  setBookTitle(e.target.value);
                  persistBookConfig({ bookTitle: e.target.value });
                }}
                className="w-full px-2.5 py-1.5 rounded bg-stone-950 border border-stone-700 text-xs text-stone-100"
              />
            </div>
            <div>
              <label className="block text-[11px] text-stone-400 mb-1">Subtitle</label>
              <input
                type="text"
                value={bookSubtitle}
                onChange={(e) => {
                  setBookSubtitle(e.target.value);
                  persistBookConfig({ subtitle: e.target.value });
                }}
                className="w-full px-2.5 py-1.5 rounded bg-stone-950 border border-stone-700 text-xs text-stone-100"
              />
            </div>
            <div>
              <label className="block text-[11px] text-stone-400 mb-1">Author / Archivist Credit</label>
              <input
                type="text"
                value={authorCredit}
                onChange={(e) => {
                  setAuthorCredit(e.target.value);
                  persistBookConfig({ authorCredit: e.target.value });
                }}
                className="w-full px-2.5 py-1.5 rounded bg-stone-950 border border-stone-700 text-xs text-stone-100"
              />
            </div>
            <div className="flex items-center justify-between gap-3">
              <div className="flex flex-col gap-1.5">
                <label className="flex items-center gap-2 text-xs text-stone-300 cursor-pointer whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={includeVisualPlates}
                    onChange={(e) => {
                      setIncludeVisualPlates(e.target.checked);
                      persistBookConfig({ includeVisualPlates: e.target.checked });
                    }}
                    className="accent-amber-600"
                  />
                  <span>Include Visual Plates</span>
                </label>
                <label className="flex items-center gap-2 text-xs text-stone-300 cursor-pointer whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={includeFictionVolume}
                    onChange={(e) => {
                      setIncludeFictionVolume(e.target.checked);
                      persistBookConfig({ includeFictionVolume: e.target.checked });
                    }}
                    className="accent-amber-600"
                  />
                  <span>Generate Dramatized Novel</span>
                </label>
                <label className="flex items-center gap-2 text-xs text-stone-300 cursor-pointer whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={includeSummaryChronicle}
                    onChange={(e) => {
                      setIncludeSummaryChronicle(e.target.checked);
                      persistBookConfig({ includeSummaryChronicle: e.target.checked });
                    }}
                    className="accent-amber-600"
                  />
                  <span>Generate 20-Page Chronicle</span>
                </label>
              </div>
              <button
                type="button"
                onClick={() => setShowBookConfig(false)}
                className="px-2.5 py-1.5 rounded bg-stone-800 hover:bg-stone-700 text-xs text-stone-200 cursor-pointer whitespace-nowrap shrink-0"
              >
                Done
              </button>
            </div>
          </div>
        )}

        {/* Dramatized Novel Controls Strip (shown when Volume VII is active) */}
        {includeFictionVolume && (
          <div className="px-4 py-2 bg-stone-900/90 border-b border-stone-800 flex flex-wrap items-center justify-between gap-3 text-xs shrink-0">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-cinzel font-semibold tracking-wider text-amber-300 uppercase text-[11px] whitespace-nowrap">
                Vol. VII · Novel Arc
              </span>

              <div className="flex items-center gap-1.5">
                <label className="text-stone-400 whitespace-nowrap" htmlFor="fiction-length-select">
                  Length:
                </label>
                <select
                  id="fiction-length-select"
                  value={fictionLength}
                  onChange={(e) => {
                    const val = e.target.value as FictionLength;
                    setFictionLength(val);
                    persistBookConfig({
                      fictionOptions: { ...currentFictionOptions, length: val },
                    });
                  }}
                  className="px-2 py-1 rounded bg-stone-950 border border-stone-700 text-stone-200 text-xs cursor-pointer"
                >
                  <option value="opening_3">3 Chapters (Act I)</option>
                  <option value="novella_8">8 Chapters (Novella)</option>
                  <option value="epic_11">11 Chapters (Epic)</option>
                </select>
              </div>

              <div className="flex items-center gap-1.5">
                <label className="text-stone-400 whitespace-nowrap" htmlFor="fiction-focus-select">
                  Focal Lens:
                </label>
                <select
                  id="fiction-focus-select"
                  value={fictionFocusMode}
                  onChange={(e) => {
                    const val = e.target.value as FictionFocusMode;
                    const nextRealmId =
                      val === 'player_selected_realm' && !fictionFocusRealmId
                        ? effectiveWorld.realms[0]?.id || ''
                        : fictionFocusRealmId;
                    setFictionFocusMode(val);
                    setFictionFocusRealmId(nextRealmId);
                    persistBookConfig({
                      fictionOptions: {
                        ...currentFictionOptions,
                        focusMode: val,
                        focusRealmId: val === 'player_selected_realm' ? nextRealmId || undefined : undefined,
                      },
                    });
                  }}
                  className="px-2 py-1 rounded bg-stone-950 border border-stone-700 text-stone-200 text-xs cursor-pointer"
                >
                  <option value="auto_highest_drama">Highest Simulation Drama</option>
                  <option value="player_selected_realm">Selected Realm</option>
                </select>

                {fictionFocusMode === 'player_selected_realm' && effectiveWorld.realms.length > 0 && (
                  <select
                    aria-label="Focus Realm"
                    value={fictionFocusRealmId}
                    onChange={(e) => {
                      const rid = e.target.value;
                      setFictionFocusRealmId(rid);
                      persistBookConfig({
                        fictionOptions: { ...currentFictionOptions, focusRealmId: rid || undefined },
                      });
                    }}
                    className="px-2 py-1 rounded bg-stone-950 border border-stone-700 text-stone-200 text-xs max-w-[180px] cursor-pointer"
                  >
                    {effectiveWorld.realms.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <label className="text-stone-400 whitespace-nowrap" htmlFor="fiction-engine-select">
                  Prose:
                </label>
                <select
                  id="fiction-engine-select"
                  value={fictionProseEngine}
                  onChange={(e) => {
                    const val = e.target.value as FictionProseEngine;
                    setFictionProseEngine(val);
                    persistBookConfig({
                      fictionOptions: { ...currentFictionOptions, proseEngine: val },
                    });
                  }}
                  className="px-2 py-1 rounded bg-stone-950 border border-stone-700 text-stone-200 text-xs cursor-pointer"
                >
                  <option value="procedural">Procedural (Deterministic)</option>
                  <option value="llm_optional">Canon Brief Hook (Procedural Base)</option>
                </select>
              </div>

              <label className="flex items-center gap-1.5 text-stone-300 cursor-pointer whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={fictionRespectSafeMode}
                  onChange={(e) => {
                    const val = e.target.checked;
                    setFictionRespectSafeMode(val);
                    persistBookConfig({
                      fictionOptions: { ...currentFictionOptions, respectPlayerSafeMode: val },
                    });
                  }}
                  className="accent-amber-600"
                />
                <span>Hide Secret Thoughts</span>
              </label>
            </div>

            {compiledBook.chaptersByVolume.fiction.length > 0 &&
              activeChapter?.volumeId !== 'fiction' && (
                <button
                  type="button"
                  onClick={() => {
                    setStudioTab('reader');
                    setActiveChapterId(compiledBook.chaptersByVolume.fiction[0].id);
                  }}
                  className="px-2.5 py-1 rounded bg-amber-800/70 hover:bg-amber-700 text-amber-100 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Read Chapter I
                </button>
              )}
          </div>
        )}

        {/* 20-Page Master Summary Chronicle Controls Strip (shown when Volume VIII is active) */}
        {includeSummaryChronicle && (
          <div className="px-4 py-2 bg-stone-900/90 border-b border-stone-800 flex flex-wrap items-center justify-between gap-3 text-xs shrink-0">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-cinzel font-semibold tracking-wider text-amber-300 uppercase text-[11px] whitespace-nowrap">
                Vol. VIII · 20-Page Summary Chronicle
              </span>

              <div className="flex items-center gap-1.5">
                <label className="text-stone-400 whitespace-nowrap" htmlFor="summary-scope-select">
                  Horizon:
                </label>
                <select
                  id="summary-scope-select"
                  value={summaryChronicleScope}
                  onChange={(e) => {
                    const val = e.target.value as SummaryChronicleScope;
                    setSummaryChronicleScope(val);
                    persistBookConfig({
                      summaryChronicleOptions: {
                        ...currentSummaryChronicleOptions,
                        scope: val,
                        startYear: val === 'custom_window' ? summaryChronicleStartYear : undefined,
                        endYear: val === 'custom_window' ? summaryChronicleEndYear : currentYear,
                      },
                    });
                  }}
                  className="px-2 py-1 rounded bg-stone-950 border border-stone-700 text-stone-200 text-xs cursor-pointer"
                >
                  <option value="full_history">Full History</option>
                  <option value="decade_volumes">Decade Volumes</option>
                  <option value="recent_20_years">Recent 20 Years</option>
                  <option value="custom_window">Custom Years</option>
                </select>
              </div>

              {summaryChronicleScope === 'decade_volumes' && (
                <div className="flex items-center gap-1.5">
                  <label className="text-stone-400 whitespace-nowrap" htmlFor="summary-decade-select">
                    Volume:
                  </label>
                  <select
                    id="summary-decade-select"
                    value={Math.min(summaryChronicleDecadeIndex, Math.max(0, decadeVolumeRanges.length - 1))}
                    onChange={(e) => {
                      const vIdx = Number(e.target.value) || 0;
                      setSummaryChronicleDecadeIndex(vIdx);
                      persistBookConfig({
                        summaryChronicleOptions: {
                          ...currentSummaryChronicleOptions,
                          scope: 'decade_volumes',
                          decadeVolumeIndex: vIdx,
                          completeDecadeCoverage: true,
                        },
                      });
                    }}
                    className="px-2 py-1 rounded bg-stone-950 border border-stone-700 text-stone-200 text-xs cursor-pointer"
                  >
                    {decadeVolumeRanges.map((vr) => (
                      <option key={vr.index} value={vr.index}>
                        {vr.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {summaryChronicleScope === 'custom_window' && (
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    aria-label="Chronicle Start Year"
                    value={summaryChronicleStartYear}
                    min={1}
                    max={currentYear}
                    onChange={(e) => {
                      const yr = Math.max(1, Number(e.target.value) || 1);
                      setSummaryChronicleStartYear(yr);
                      persistBookConfig({
                        summaryChronicleOptions: {
                          ...currentSummaryChronicleOptions,
                          startYear: yr,
                        },
                      });
                    }}
                    className="w-16 px-1.5 py-1 rounded bg-stone-950 border border-stone-700 text-stone-200 text-xs font-mono tabular-nums"
                  />
                  <span className="text-stone-500">–</span>
                  <input
                    type="number"
                    aria-label="Chronicle End Year"
                    value={summaryChronicleEndYear}
                    min={summaryChronicleStartYear}
                    max={currentYear}
                    onChange={(e) => {
                      const yr = Math.max(summaryChronicleStartYear, Number(e.target.value) || currentYear);
                      setSummaryChronicleEndYear(yr);
                      persistBookConfig({
                        summaryChronicleOptions: {
                          ...currentSummaryChronicleOptions,
                          endYear: yr,
                        },
                      });
                    }}
                    className="w-16 px-1.5 py-1 rounded bg-stone-950 border border-stone-700 text-stone-200 text-xs font-mono tabular-nums"
                  />
                </div>
              )}

              <div className="flex items-center gap-1.5">
                <label className="text-stone-400 whitespace-nowrap" htmlFor="summary-realm-select">
                  Focus:
                </label>
                <select
                  id="summary-realm-select"
                  value={summaryChronicleFocusRealmId}
                  onChange={(e) => {
                    const rid = e.target.value;
                    setSummaryChronicleFocusRealmId(rid);
                    persistBookConfig({
                      summaryChronicleOptions: {
                        ...currentSummaryChronicleOptions,
                        focusRealmId: rid || undefined,
                      },
                    });
                  }}
                  className="px-2 py-1 rounded bg-stone-950 border border-stone-700 text-stone-200 text-xs max-w-[200px] cursor-pointer"
                >
                  <option value="">All Realms (Continental)</option>
                  {effectiveWorld.realms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {compiledBook.chaptersByVolume.summary_chronicle.length > 0 &&
                activeChapter?.volumeId !== 'summary_chronicle' && (
                  <button
                    type="button"
                    onClick={() => {
                      setStudioTab('reader');
                      setActiveChapterId(compiledBook.chaptersByVolume.summary_chronicle[0].id);
                    }}
                    className="px-2.5 py-1 rounded bg-stone-800 hover:bg-stone-700 text-amber-200 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Read Folio I
                  </button>
                )}
              <button
                type="button"
                onClick={handleExportSummaryChroniclePdf}
                disabled={isExportingPdf}
                className="px-2.5 py-1 rounded bg-amber-800/80 hover:bg-amber-700 disabled:opacity-60 text-amber-100 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isExportingPdf ? 'Generating...' : 'Export 20-Page PDF'}
              </button>
            </div>
          </div>
        )}

        {/* Body */}
        {studioTab === 'python_code' ? (
          <div className="flex-1 flex flex-col p-6 bg-stone-950 overflow-y-auto">
            <div className="flex items-center justify-between mb-3">
              <div className="text-xs text-stone-400">
                Standalone WeasyPrint script seeded with the active book chapters:
              </div>
              <button
                type="button"
                onClick={handleCopyPython}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-700 hover:bg-amber-600 text-white rounded text-xs font-medium cursor-pointer"
              >
                {copiedCode ? <Check className="w-3.5 h-3.5" /> : null}
                <span>{copiedCode ? 'Copied' : 'Copy Script'}</span>
              </button>
            </div>
            <pre className="flex-1 p-4 bg-stone-900 border border-stone-800 rounded-xl font-mono text-xs text-stone-200 overflow-x-auto leading-relaxed">
              {generatePythonExporterScript(
                (filteredBookForExport || compiledBook).chapters.map((c) => buildPersistedFromChapter(c, {}))
              )}
            </pre>
          </div>
        ) : (
          <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
            {/* Left Navigation Drawer */}
            <aside className="w-full md:w-80 max-h-[34vh] md:max-h-none border-b md:border-b-0 md:border-r border-stone-800 bg-stone-950 flex flex-col shrink-0">
              {/* Search & New Chapter */}
              <div className="p-3 border-b border-stone-800 space-y-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-stone-500" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search realms, cities, eras..."
                    className="w-full pl-8 pr-3 py-1.5 bg-stone-900 border border-stone-800 rounded-lg text-xs text-stone-200 placeholder-stone-500 focus:outline-none focus:border-amber-600"
                  />
                </div>
                {canModifyLore && (
                  <button
                    type="button"
                    onClick={handleCreateNewChapter}
                    className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700/80 text-xs font-medium text-amber-200 transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>New Chapter</span>
                  </button>
                )}
              </div>

              {/* Collapsible Volumes Tree */}
              <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
                {compiledBook.volumes.map((vol) => {
                  const list = compiledBook.chaptersByVolume[vol.id].filter(matchesSearch);
                  if (list.length === 0 && searchQuery.trim()) return null;
                  const isCollapsed = Boolean(collapsedVolumes[vol.id]) && !searchQuery.trim();
                  return (
                    <div key={vol.id} className="space-y-0.5">
                      <button
                        type="button"
                        onClick={() =>
                          setCollapsedVolumes((prev) => ({ ...prev, [vol.id]: !prev[vol.id] }))
                        }
                        className="w-full flex items-center justify-between px-2 py-1.5 rounded text-left text-[11px] font-semibold tracking-wider text-stone-400 hover:text-stone-200 hover:bg-stone-900/70 transition-colors cursor-pointer"
                      >
                        <span className="truncate">
                          {vol.roman}. {vol.title}
                        </span>
                        <span className="font-mono text-[10px] text-stone-500 tabular-nums shrink-0 ml-2">
                          {list.length}
                        </span>
                      </button>

                      {!isCollapsed && (
                        <div className="space-y-0.5 pl-1">
                          {list.map((ch, idx) => {
                            const isSelected = activeChapter?.id === ch.id;
                            return (
                              <div
                                key={ch.id}
                                className={`group flex items-center justify-between gap-1 px-2.5 py-1.5 rounded-lg text-xs transition-colors ${
                                  isSelected
                                    ? 'bg-amber-900/30 border border-amber-700/50 text-amber-100'
                                    : 'text-stone-300 hover:bg-stone-900 hover:text-white border border-transparent'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActiveChapterId(ch.id);
                                    if (studioTab === 'author') openChapterInAuthor(ch);
                                  }}
                                  className="flex-1 min-w-0 text-left cursor-pointer"
                                >
                                  <div className="font-serif font-medium truncate">
                                    {ch.name}
                                  </div>
                                  <div className="text-[10px] text-stone-500 truncate flex items-center gap-1">
                                    <span>{ch.isSynthesized ? 'Dynamic' : 'Inscribed'}</span>
                                    {ch.isSecret && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span className="text-rose-400">Secret</span>
                                      </>
                                    )}
                                  </div>
                                </button>

                                {canModifyLore && (
                                  <div className="flex items-center gap-0.5 opacity-75 group-hover:opacity-100 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => handleReorderChapter(vol.id, ch.id, -1)}
                                      disabled={idx === 0}
                                      className="p-0.5 text-stone-500 hover:text-stone-200 disabled:opacity-25 cursor-pointer"
                                      title="Move chapter up"
                                    >
                                      <ChevronUp className="w-3 h-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleReorderChapter(vol.id, ch.id, 1)}
                                      disabled={idx === list.length - 1}
                                      className="p-0.5 text-stone-500 hover:text-stone-200 disabled:opacity-25 cursor-pointer"
                                      title="Move chapter down"
                                    >
                                      <ChevronDown className="w-3 h-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleToggleLock(ch)}
                                      className={`p-0.5 cursor-pointer ${
                                        ch.isLocked ? 'text-amber-400' : 'text-stone-500 hover:text-stone-200'
                                      }`}
                                      title={
                                        ch.isLocked
                                          ? 'Locked (preserved across voice switches)'
                                          : 'Unlocked (updates dynamically with voice)'
                                      }
                                    >
                                      {ch.isLocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Referenced By (Backlinks) */}
              {activeChapter && (
                <div className="p-3 border-t border-stone-800 bg-stone-950/90 max-h-36 overflow-y-auto shrink-0">
                  <div className="text-[10px] uppercase tracking-widest text-stone-500 font-semibold mb-1.5">
                    Referenced By ({activeChapter.backlinks.length})
                  </div>
                  {activeChapter.backlinks.length === 0 ? (
                    <div className="text-[11px] text-stone-500 italic">
                      No other chapters cite this entry yet.
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-x-2 gap-y-1 text-[11px]">
                      {activeChapter.backlinks.map((bl, idx) => (
                        <button
                          key={`${bl.sourceId}_${idx}`}
                          type="button"
                          onClick={() => handleNavigateToLink(bl.sourceId)}
                          className="text-amber-300/90 hover:text-amber-200 underline decoration-dotted underline-offset-2 text-left cursor-pointer"
                        >
                          {bl.sourceName}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </aside>

            {/* Center Manuscript / Author Workspace */}
            <main className="flex-1 overflow-y-auto bg-[#EBE6DF] p-4 sm:p-8 flex flex-col items-center">
              {studioTab === 'author' && draftEntity ? (
                /* AUTHOR STUDIO */
                <div className="w-full max-w-4xl bg-[#FBF9F5] text-[#1C1917] border border-stone-300 shadow-xl rounded-sm p-6 sm:p-8 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-stone-300">
                    <div>
                      <div className="text-[11px] uppercase tracking-widest text-[#78350F] font-semibold">
                        Author Studio · Manuscript Editor
                      </div>
                      <h3 className="font-cinzel text-xl font-bold text-[#1C1917] mt-0.5">
                        {draftEntity.name || 'Untitled Chapter'}
                      </h3>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => {
                          const drafted = draftProseForChapter(effectiveWorld, draftEntity, activeVoice);
                          if (drafted) {
                            setDraftEntity({
                              ...draftEntity,
                              summary: drafted.summary,
                              body_markdown: drafted.body_markdown,
                              epigraph: drafted.epigraph ?? draftEntity.epigraph,
                            });
                            onNotify?.(`Drafted prose via ${COMPENDIUM_VOICE_META[activeVoice].label}.`);
                          } else {
                            onNotify?.('Custom chapter has no simulation anchor; edit prose directly.');
                          }
                        }}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded border border-stone-300 bg-[#F7F4EE] hover:bg-stone-200/70 text-xs font-medium text-stone-800 cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-[#78350F]" />
                        <span>Auto-Draft Prose</span>
                      </button>

                      {onDeleteLore && (
                        confirmDeleteId === draftEntity.id ? (
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteLore(draftEntity.id);
                              setConfirmDeleteId(null);
                              setStudioTab('reader');
                            }}
                            className="px-3 py-1.5 rounded bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                          >
                            Confirm Delete
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(draftEntity.id)}
                            className="flex items-center gap-1 px-2.5 py-1.5 rounded border border-stone-300 hover:border-rose-600 text-stone-600 hover:text-rose-700 text-xs cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        )
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          onUpsertLore?.({ ...draftEntity, isLocked: draftEntity.isLocked ?? true });
                          setActiveChapterId(draftEntity.id);
                          setStudioTab('reader');
                        }}
                        className="flex items-center gap-1.5 px-4 py-1.5 rounded bg-[#78350F] hover:bg-[#5F290B] text-white text-xs font-semibold cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>Save Chapter</span>
                      </button>
                    </div>
                  </div>

                  {/* Metadata Fields */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-600 mb-1">
                        Chapter Title
                      </label>
                      <input
                        type="text"
                        value={draftEntity.name}
                        onChange={(e) => setDraftEntity({ ...draftEntity, name: e.target.value, isLocked: true })}
                        className="w-full px-3 py-1.5 bg-white border border-stone-300 rounded text-sm font-serif text-stone-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-600 mb-1">
                        Volume & Category
                      </label>
                      <select
                        value={draftEntity.category}
                        onChange={(e) =>
                          setDraftEntity({ ...draftEntity, category: e.target.value as LoreCategory })
                        }
                        className="w-full px-3 py-1.5 bg-white border border-stone-300 rounded text-sm text-stone-900"
                      >
                        {ALL_CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-600 mb-1">
                      Archival Deck Summary
                    </label>
                    <input
                      type="text"
                      value={draftEntity.summary}
                      onChange={(e) => setDraftEntity({ ...draftEntity, summary: e.target.value, isLocked: true })}
                      className="w-full px-3 py-1.5 bg-white border border-stone-300 rounded text-xs font-serif text-stone-900"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-600 mb-1">
                      Opening Epigraph Quote
                    </label>
                    <input
                      type="text"
                      value={draftEntity.epigraph || ''}
                      onChange={(e) => setDraftEntity({ ...draftEntity, epigraph: e.target.value, isLocked: true })}
                      placeholder='"Mercy is merely treason postponed." — King Alaric'
                      className="w-full px-3 py-1.5 bg-white border border-stone-300 rounded text-xs font-serif italic text-stone-900"
                    />
                  </div>

                  {/* Quick-Insert Toolbar */}
                  <div className="p-3 bg-[#F7F4EE] border border-stone-300 rounded space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-stone-500 mr-1">
                        Quick Insert:
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const r = effectiveWorld.realms.find((x) => x.id === draftEntity.stateId) || effectiveWorld.realms[0];
                          if (r) handleAttachPlateToDraft('region_map', r.id, `Regional Survey of ${r.name}`);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-stone-300 bg-white hover:bg-stone-100 text-xs text-stone-800 cursor-pointer"
                      >
                        <MapIcon className="w-3 h-3 text-[#78350F]" />
                        <span>+ Map Plate</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const b = effectiveWorld.burgs.find((x) => x.id === draftEntity.burgId) || effectiveWorld.burgs[0];
                          if (b) handleAttachPlateToDraft('city_plan', b.id, `Urban Plan of ${b.name}`);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-stone-300 bg-white hover:bg-stone-100 text-xs text-stone-800 cursor-pointer"
                      >
                        <Building2 className="w-3 h-3 text-[#78350F]" />
                        <span>+ City Plan</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const tid = draftEntity.stateId || draftEntity.characterId || draftEntity.burgId || effectiveWorld.realms[0]?.id;
                          if (tid) handleAttachPlateToDraft('heraldry', tid, `Heraldic Achievement`);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-stone-300 bg-white hover:bg-stone-100 text-xs text-stone-800 cursor-pointer"
                      >
                        <Shield className="w-3 h-3 text-[#78350F]" />
                        <span>+ Heraldry Crest</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const cid = draftEntity.characterId || effectiveWorld.characters[0]?.id;
                          if (cid) handleAttachPlateToDraft('pedigree', cid, `Three-Generation Lineage`);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-stone-300 bg-white hover:bg-stone-100 text-xs text-stone-800 cursor-pointer"
                      >
                        <Users className="w-3 h-3 text-[#78350F]" />
                        <span>+ Pedigree Tree</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => insertSnippetIntoDraft('> "Crowns rust faster than sworn oaths."')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-stone-300 bg-white hover:bg-stone-100 text-xs text-stone-800 cursor-pointer"
                      >
                        <Quote className="w-3 h-3 text-[#78350F]" />
                        <span>+ Quote</span>
                      </button>
                    </div>

                    {/* Targeted Plate Picker */}
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-stone-300/70 text-xs">
                      <select
                        value={quickPlateType}
                        onChange={(e) => {
                          const nextType = e.target.value as CompendiumPlate['type'];
                          setQuickPlateType(nextType);
                          setQuickPlateTargetId(nextType === 'timeline' ? 'world' : nextType === 'economy_chart' ? 'world' : '');
                        }}
                        className="px-2 py-1 rounded border border-stone-300 bg-white text-stone-800"
                      >
                        <option value="region_map">Realm Atlas Map</option>
                        <option value="city_plan">City Plan Map</option>
                        <option value="heraldry">Heraldic Achievement</option>
                        <option value="pedigree">Lineage Pedigree</option>
                        <option value="culture_crest">Culture / Faith Emblem</option>
                        <option value="timeline">Chronological Timeline</option>
                        <option value="economy_chart">Exchequer / Market Chart</option>
                        <option value="realm_diplomacy">Diplomatic Constellation</option>
                        <option value="battle_diagram">Campaign Battle Plate</option>
                      </select>
                      <select
                        value={quickPlateTargetId}
                        onChange={(e) => setQuickPlateTargetId(e.target.value)}
                        className="px-2 py-1 rounded border border-stone-300 bg-white text-stone-800 max-w-xs"
                      >
                        <option value="">Select subject...</option>
                        {(quickPlateType === 'region_map' || quickPlateType === 'realm_diplomacy') &&
                          effectiveWorld.realms.map((r) => (
                            <option key={r.id} value={quickPlateType === 'realm_diplomacy' ? `realm:${r.id}` : r.id}>{r.name}</option>
                          ))}
                        {quickPlateType === 'city_plan' &&
                          effectiveWorld.burgs.slice(0, 60).map((b) => (
                            <option key={b.id} value={b.id}>{b.name}</option>
                          ))}
                        {quickPlateType === 'culture_crest' && (
                          <>
                            {effectiveWorld.cultures.map((c) => (
                              <option key={c.id} value={`culture:${c.id}`}>Culture: {c.name}</option>
                            ))}
                            {effectiveWorld.religions.map((r) => (
                              <option key={r.id} value={`religion:${r.id}`}>Faith: {r.name}</option>
                            ))}
                          </>
                        )}
                        {quickPlateType === 'timeline' && (
                          <>
                            <option value="world">Continental Timeline</option>
                            {compiledBook.eras.map((er, idx) => (
                              <option key={er.id} value={`era_${idx}`}>{er.title}</option>
                            ))}
                            {effectiveWorld.realms.map((r) => (
                              <option key={r.id} value={`realm:${r.id}`}>Annals of {r.name}</option>
                            ))}
                          </>
                        )}
                        {quickPlateType === 'economy_chart' && (
                          <>
                            <option value="world">Continental Sovereign Treasuries</option>
                            {effectiveWorld.realms.map((r) => (
                              <option key={r.id} value={`realm:${r.id}`}>Exchequer: {r.name}</option>
                            ))}
                            {effectiveWorld.burgs.slice(0, 35).map((b) => (
                              <option key={b.id} value={`burg:${b.id}`}>Market: {b.name}</option>
                            ))}
                          </>
                        )}
                        {quickPlateType === 'battle_diagram' &&
                          effectiveWorld.history
                            .filter((h) => Boolean(h.warRecord))
                            .map((h) => (
                              <option key={h.warRecord!.warId} value={`war:${h.warRecord!.warId}`}>
                                {h.warRecord!.warTitle}
                              </option>
                            ))}
                        {(quickPlateType === 'heraldry' || quickPlateType === 'pedigree') && (
                          <>
                            {effectiveWorld.realms.map((r) => (
                              <option key={r.id} value={r.id}>{r.name}</option>
                            ))}
                            {effectiveWorld.characters.slice(0, 40).map((c) => (
                              <option key={c.id} value={c.id}>{c.name} ({formatHouseDisplayName(c.houseName, c.isNobleHouse)})</option>
                            ))}
                          </>
                        )}
                      </select>
                      <button
                        type="button"
                        disabled={!quickPlateTargetId}
                        onClick={() => {
                          if (!quickPlateTargetId) return;
                          handleAttachPlateToDraft(quickPlateType, quickPlateTargetId, `Survey Plate — ${quickPlateType.replace('_', ' ')}`);
                        }}
                        className="px-2.5 py-1 rounded bg-stone-800 hover:bg-stone-700 disabled:opacity-40 text-white text-xs cursor-pointer"
                      >
                        Attach Plate
                      </button>
                    </div>

                    {(draftEntity.plates || []).length > 0 && (
                      <div className="space-y-1 pt-2 border-t border-stone-300/70">
                        {(draftEntity.plates || []).map((pl, idx) => (
                          <div key={`${pl.type}_${pl.targetId}_${idx}`} className="flex items-center justify-between gap-2 text-xs bg-white px-2.5 py-1 rounded border border-stone-200">
                            <span className="truncate font-mono text-[11px] text-stone-700">
                              {pl.type.toUpperCase()} · {pl.caption}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setDraftEntity({
                                  ...draftEntity,
                                  plates: (draftEntity.plates || []).filter((_, i) => i !== idx),
                                })
                              }
                              className="text-rose-600 hover:text-rose-800 text-[11px] cursor-pointer"
                            >
                              Remove
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Body Prose Textarea */}
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-600 mb-1">
                      Manuscript Markdown (Use [[Entity Name]] for cross-links)
                    </label>
                    <textarea
                      rows={13}
                      value={draftEntity.body_markdown}
                      onChange={(e) =>
                        setDraftEntity({ ...draftEntity, body_markdown: e.target.value, isLocked: true })
                      }
                      className="w-full p-3 bg-white border border-stone-300 rounded font-mono text-xs leading-relaxed text-stone-900"
                    />
                  </div>

                  {/* Flags: Lock & Secret */}
                  <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-stone-300 text-xs">
                    <div className="flex flex-wrap items-center gap-5">
                      <label className="flex items-center gap-2 cursor-pointer text-stone-800">
                        <input
                          type="checkbox"
                          checked={Boolean(draftEntity.isLocked)}
                          onChange={(e) => setDraftEntity({ ...draftEntity, isLocked: e.target.checked })}
                          className="accent-amber-700"
                        />
                        <span>Lock chapter prose (protect against auto-synthesis)</span>
                      </label>

                      <label className="flex items-center gap-2 cursor-pointer text-stone-800">
                        <input
                          type="checkbox"
                          checked={Boolean(draftEntity.isSecret)}
                          onChange={(e) => setDraftEntity({ ...draftEntity, isSecret: e.target.checked })}
                          className="accent-rose-700"
                        />
                        <span>Mark as DM / Spymaster Secret (stripped in Player-Safe Edition)</span>
                      </label>
                    </div>

                    <button
                      type="button"
                      onClick={() => setStudioTab('reader')}
                      className="px-3 py-1.5 rounded border border-stone-300 text-stone-700 hover:bg-stone-100 cursor-pointer"
                    >
                      Back to Reader
                    </button>
                  </div>
                </div>
              ) : activeChapter ? (
                /* 2-PAGE PARCHMENT SPREAD (BOOK READER) */
                <div className="w-full max-w-[1160px] flex flex-col gap-4">
                  {/* Spread Controls Bar */}
                  <div className="flex items-center justify-between text-xs text-stone-700 px-1">
                    <div className="flex items-center gap-2 font-sans">
                      <span className="uppercase tracking-widest text-[11px] text-stone-600 font-semibold">
                        Volume {activeVolumeDef?.roman || 'I'} · {activeVolumeDef?.title || activeChapter.category}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-[11px] text-stone-500 tabular-nums">
                        Folio {activeIndex + 1} / {compiledBook.chapters.length}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      {activeChapter.houseName && onOpenHouse && (
                        <button
                          type="button"
                          onClick={() => {
                            onOpenHouse(activeChapter.houseName!);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-stone-300 bg-[#FBF9F5] hover:bg-white text-[#78350F] text-xs font-medium cursor-pointer"
                        >
                          <Users className="w-3 h-3" />
                          <span>Dynasty Tree</span>
                        </button>
                      )}
                      {activeChapter.characterId &&
                        onSelectCharacter &&
                        (() => {
                          const targetChar = effectiveWorld.characters.find((c) => c.id === activeChapter.characterId);
                          if (!targetChar) return null;
                          return (
                            <button
                              type="button"
                              onClick={() => onSelectCharacter(targetChar)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-stone-300 bg-[#FBF9F5] hover:bg-white text-stone-800 text-xs font-medium cursor-pointer"
                            >
                              <Users className="w-3 h-3 text-[#78350F]" />
                              <span>Inspect Dossier</span>
                            </button>
                          );
                        })()}
                      {activeChapter.stateId &&
                        activeChapter.volumeId === 'realms' &&
                        onSelectRealm &&
                        (() => {
                          const targetRealm = effectiveWorld.realms.find((r) => r.id === activeChapter.stateId);
                          if (!targetRealm) return null;
                          return (
                            <button
                              type="button"
                              onClick={() => onSelectRealm(targetRealm)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-stone-300 bg-[#FBF9F5] hover:bg-white text-stone-800 text-xs font-medium cursor-pointer"
                            >
                              <Shield className="w-3 h-3 text-[#78350F]" />
                              <span>Inspect Realm</span>
                            </button>
                          );
                        })()}
                      {activeChapter.burgId &&
                        onSelectBurg &&
                        (() => {
                          const targetBurg = effectiveWorld.burgs.find((b) => b.id === activeChapter.burgId);
                          if (!targetBurg) return null;
                          return (
                            <button
                              type="button"
                              onClick={() => onSelectBurg(targetBurg)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-stone-300 bg-[#FBF9F5] hover:bg-white text-stone-800 text-xs font-medium cursor-pointer"
                            >
                              <Building2 className="w-3 h-3 text-[#78350F]" />
                              <span>Focus Settlement</span>
                            </button>
                          );
                        })()}
                      {canModifyLore && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleToggleLock(activeChapter)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-stone-300 bg-[#FBF9F5] hover:bg-white text-stone-700 text-xs cursor-pointer"
                          >
                            {activeChapter.isLocked ? (
                              <>
                                <Lock className="w-3 h-3 text-[#78350F]" />
                                <span>Locked</span>
                              </>
                            ) : (
                              <>
                                <Unlock className="w-3 h-3 text-stone-500" />
                                <span>Lock Chapter</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => openChapterInAuthor(activeChapter)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-stone-300 bg-[#FBF9F5] hover:bg-white text-stone-800 text-xs font-medium cursor-pointer"
                          >
                            <Pencil className="w-3 h-3 text-[#78350F]" />
                            <span>Edit in Studio</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Open 2-Page Illuminated Spread */}
                  <article className="w-full bg-[#FBF9F5] text-[#1C1917] border border-[#D6CEBE] shadow-2xl rounded-sm overflow-hidden">
                    <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-[#D6CEBE]">
                      {/* LEFT FOLIO PAGE: Title, Deck, Epigraph & Visual Plates */}
                      <div className="p-7 sm:p-10 bg-gradient-to-br from-[#FBF9F5] to-[#F5F0E4] flex flex-col justify-between gap-6">
                        <div className="space-y-5">
                          {/* Accession Kicker */}
                          <div className="flex items-center justify-between gap-2 text-[11px] uppercase tracking-[0.14em] text-[#78350F] font-sans font-semibold border-b border-[#D6CEBE] pb-2.5">
                            <span>{activeChapter.category}</span>
                            <span className="font-mono text-stone-500 tabular-nums">
                              Year {currentYear} AC
                            </span>
                          </div>

                          {/* Chapter Display Title */}
                          <div>
                            <h1 className="font-cinzel text-2xl sm:text-3xl font-bold text-[#1C1917] leading-tight text-balance">
                              {activeChapter.name}
                            </h1>
                            <p className="font-editorial italic text-sm text-stone-600 mt-2.5 leading-relaxed">
                              {activeChapter.summary}
                            </p>
                          </div>

                          {/* Epigraph Quote (hairline top/bottom rules) */}
                          {activeChapter.epigraph && (
                            <blockquote className="py-3.5 px-2 border-y border-[#D6CEBE] font-editorial italic text-[14.5px] leading-relaxed text-[#44403C]">
                              {activeChapter.epigraph}
                            </blockquote>
                          )}

                          {/* Lazy-Rendered Visual Plates */}
                          {renderedActivePlates.length > 0 && (
                            <div className="space-y-5 pt-1">
                              {renderedActivePlates.map((plate, idx) => (
                                <figure
                                  key={`${plate.type}_${plate.targetId}_${idx}`}
                                  onClick={() => setExpandedPlate(plate)}
                                  className="group relative p-3 bg-[#F7F4EE] border border-[#D6CEBE] hover:border-[#78350F]/60 space-y-2.5 transition-colors cursor-zoom-in"
                                  title="Click to inspect full-size plate"
                                >
                                  <span className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity p-1 rounded bg-[#FBF9F5]/90 border border-[#D6CEBE] text-[#78350F] pointer-events-none">
                                    <Maximize2 className="w-3.5 h-3.5" />
                                  </span>
                                  {plate.dataUrl ? (
                                    <img
                                      src={plate.dataUrl}
                                      alt={plate.caption}
                                      className="w-full h-auto block border border-stone-300/80"
                                    />
                                  ) : plate.svg ? (
                                    <div
                                      className="flex justify-center overflow-x-auto py-1 [&_svg]:max-w-full [&_svg]:h-auto"
                                      dangerouslySetInnerHTML={{ __html: plate.svg }}
                                    />
                                  ) : null}

                                  {plate.legendItems && plate.legendItems.length > 0 && (
                                    <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-stone-700 pt-1 border-t border-stone-300/70">
                                      {plate.legendItems.map((li) => (
                                        <div key={li.number} className="truncate">
                                          <span className="font-mono font-bold text-[#78350F] mr-1 tabular-nums">
                                            {li.number}.
                                          </span>
                                          <span className="font-medium">{li.title}</span>
                                        </div>
                                      ))}
                                    </div>
                                  )}

                                  <figcaption className="font-editorial italic text-xs text-stone-600 text-center">
                                    Plate {idx + 1} — {plate.caption}
                                    {plate.blazon ? ` (${plate.blazon})` : ''}
                                  </figcaption>
                                </figure>
                              ))}
                            </div>
                          )}

                          {renderedActivePlates.length === 0 && (
                            <div className="p-5 border border-[#D6CEBE] bg-[#F7F4EE]/70 text-xs text-stone-600 font-editorial space-y-1.5">
                              <div className="font-sans text-[10px] uppercase tracking-widest text-stone-500 font-semibold">
                                Archival Colophon
                              </div>
                              <p>{authorCredit}</p>
                              <p className="text-stone-500">
                                Lens: {COMPENDIUM_VOICE_META[activeVoice].label} ·{' '}
                                {playerSafeMode ? 'Player-Safe Edition' : 'Complete Scriptorium Edition'}
                              </p>
                            </div>
                          )}
                        </div>

                        <div className="pt-4 border-t border-[#D6CEBE] flex items-center justify-between text-[11px] font-mono text-stone-500 tabular-nums">
                          <span>{bookTitle}</span>
                          <span>p. {activeIndex * 2 + 1}</span>
                        </div>
                      </div>

                      {/* RIGHT FOLIO PAGE: Illuminated Prose, Cross-Links & Backlinks */}
                      <div className="p-7 sm:p-10 bg-gradient-to-bl from-[#FBF9F5] to-[#F7F3EA] flex flex-col justify-between gap-6">
                        <div className="space-y-4 max-w-prose">
                          <div className="text-[11px] uppercase tracking-[0.14em] text-stone-500 font-sans border-b border-[#D6CEBE] pb-2.5 flex items-center justify-between">
                            <span>{COMPENDIUM_VOICE_META[activeVoice].label}</span>
                            <span>
                              {activeChapter.isLocked ? 'Locked Manuscript' : 'Live Chronicle'}
                            </span>
                          </div>

                          <div className="space-y-3.5">
                            {renderMarkdownBlocks(activeChapter.body_markdown, true)}
                          </div>

                          {/* Confidential Spoiler Drawer (Only outside Player-Safe Mode) */}
                          {!playerSafeMode &&
                            activeChapter.spoilerBlocks &&
                            activeChapter.spoilerBlocks.length > 0 && (
                              <div className="pt-3 space-y-2">
                                {activeChapter.spoilerBlocks.map((sp, i) => (
                                  <details
                                    key={i}
                                    className="border border-[#D6CEBE] bg-[#F3EDE1] p-3 text-xs"
                                  >
                                    <summary className="cursor-pointer font-sans font-semibold uppercase tracking-wider text-[11px] text-[#9A3412]">
                                      {sp.title}
                                    </summary>
                                    <div className="mt-2.5 space-y-2">
                                      {renderMarkdownBlocks(sp.markdown, false)}
                                    </div>
                                  </details>
                                ))}
                              </div>
                            )}

                          {/* Cross-Links & Backlinks Footer */}
                          {(activeChapter.linkedIds.length > 0 || activeChapter.backlinks.length > 0) && (
                            <div className="pt-4 mt-4 border-t border-dashed border-[#D6CEBE] space-y-2 text-xs text-stone-600">
                              {activeChapter.backlinks.length > 0 && (
                                <div>
                                  <span className="font-semibold text-stone-700">Referenced By: </span>
                                  {activeChapter.backlinks.map((bl, idx) => (
                                    <React.Fragment key={`${bl.sourceId}_${idx}`}>
                                      {idx > 0 && <span className="mx-1.5 text-stone-400">·</span>}
                                      <button
                                        type="button"
                                        onClick={() => handleNavigateToLink(bl.sourceId)}
                                        className="text-[#9A3412] hover:underline cursor-pointer"
                                      >
                                        {bl.sourceName}
                                      </button>
                                    </React.Fragment>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="pt-4 border-t border-[#D6CEBE] flex items-center justify-between text-[11px] font-mono text-stone-500 tabular-nums">
                          <span>p. {activeIndex * 2 + 2}</span>
                          <span>{activeChapter.tags.slice(0, 3).join(' · ')}</span>
                        </div>
                      </div>
                    </div>
                  </article>

                  {/* Previous / Next Folio Controls */}
                  <div className="flex items-center justify-between gap-3 pt-1">
                    <button
                      type="button"
                      disabled={!prevChapter}
                      onClick={() => prevChapter && setActiveChapterId(prevChapter.id)}
                      className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#FBF9F5] border border-[#D6CEBE] hover:bg-white disabled:opacity-40 text-xs font-medium text-stone-800 transition-colors cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                      <span className="truncate max-w-[200px]">
                        {prevChapter ? prevChapter.name : 'Beginning of Volume'}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={!nextChapter}
                      onClick={() => nextChapter && setActiveChapterId(nextChapter.id)}
                      className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#FBF9F5] border border-[#D6CEBE] hover:bg-white disabled:opacity-40 text-xs font-medium text-stone-800 transition-colors cursor-pointer"
                    >
                      <span className="truncate max-w-[200px]">
                        {nextChapter ? nextChapter.name : 'End of Codex'}
                      </span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="text-center self-center text-stone-600 font-serif p-12">
                  No chapters match your active edition filter.
                </div>
              )}
            </main>
          </div>
        )}
      </div>

      {/* Selective Export Customizer Modal */}
      {showExportCustomizer && compiledBook && resolvedExportOptions && exportStats && (
        <div
          className="fixed inset-0 z-[65] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 no-print"
          onClick={() => setShowExportCustomizer(false)}
        >
          <div
            className="w-full max-w-2xl max-h-[90vh] bg-stone-950 border border-stone-700 rounded-xl shadow-2xl flex flex-col overflow-hidden text-stone-100"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-5 py-4 bg-stone-900 border-b border-stone-800 flex items-center justify-between gap-4 shrink-0">
              <div>
                <h3 className="font-cinzel text-base font-bold text-amber-100">
                  Selective Compendium Export
                </h3>
                <p className="text-xs text-stone-400 mt-0.5">
                  Choose which volumes, entities, and archival plates to include before downloading.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowExportCustomizer(false)}
                className="p-1.5 rounded-lg text-stone-400 hover:text-white hover:bg-stone-800 transition-colors cursor-pointer"
                aria-label="Close export options"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* Quick Presets */}
              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                  Quick Presets
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  <button
                    type="button"
                    onClick={() => applyExportPreset('summary_chronicle_20p')}
                    className={`px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                      resolvedExportOptions.scope === 'custom_volumes' &&
                      resolvedExportOptions.includedVolumes.length === 1 &&
                      resolvedExportOptions.includedVolumes[0] === 'summary_chronicle'
                        ? 'bg-amber-900/35 border-amber-600 text-amber-100'
                        : 'bg-stone-900 border-stone-800 hover:border-stone-600 text-stone-200'
                    }`}
                  >
                    <div className="text-xs font-semibold">20-Page Chronicle</div>
                    <div className="text-[11px] text-stone-400 mt-0.5">Vol. VIII Master Audit</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => applyExportPreset('lightweight')}
                    className={`px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                      resolvedExportOptions.scope === 'custom_volumes' &&
                      resolvedExportOptions.notableEntitiesOnly &&
                      resolvedExportOptions.plateMode === 'vectors_only' &&
                      !(
                        resolvedExportOptions.includedVolumes.length === 1 &&
                        resolvedExportOptions.includedVolumes[0] === 'summary_chronicle'
                      )
                        ? 'bg-amber-900/35 border-amber-600 text-amber-100'
                        : 'bg-stone-900 border-stone-800 hover:border-stone-600 text-stone-200'
                    }`}
                  >
                    <div className="text-xs font-semibold">Lightweight</div>
                    <div className="text-[11px] text-stone-400 mt-0.5">Key seats &amp; SVG only</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => applyExportPreset('active_chapter')}
                    className={`px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                      resolvedExportOptions.scope === 'active_chapter'
                        ? 'bg-amber-900/35 border-amber-600 text-amber-100'
                        : 'bg-stone-900 border-stone-800 hover:border-stone-600 text-stone-200'
                    }`}
                  >
                    <div className="text-xs font-semibold">Active Chapter</div>
                    <div className="text-[11px] text-stone-400 mt-0.5 truncate">
                      {activeChapter?.name || 'Current entry'}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => applyExportPreset('text_only')}
                    className={`px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                      resolvedExportOptions.scope === 'custom_volumes' &&
                      !resolvedExportOptions.notableEntitiesOnly &&
                      resolvedExportOptions.plateMode === 'none'
                        ? 'bg-amber-900/35 border-amber-600 text-amber-100'
                        : 'bg-stone-900 border-stone-800 hover:border-stone-600 text-stone-200'
                    }`}
                  >
                    <div className="text-xs font-semibold">Text Manuscript</div>
                    <div className="text-[11px] text-stone-400 mt-0.5">Prose only, no plates</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => applyExportPreset('full')}
                    className={`px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                      resolvedExportOptions.scope === 'custom_volumes' &&
                      !resolvedExportOptions.notableEntitiesOnly &&
                      resolvedExportOptions.plateMode === 'all' &&
                      resolvedExportOptions.includedVolumes.length ===
                        compiledBook.volumes.filter((v) => (compiledBook.chaptersByVolume[v.id]?.length || 0) > 0).length
                        ? 'bg-amber-900/35 border-amber-600 text-amber-100'
                        : 'bg-stone-900 border-stone-800 hover:border-stone-600 text-stone-200'
                    }`}
                  >
                    <div className="text-xs font-semibold">Full Codex</div>
                    <div className="text-[11px] text-stone-400 mt-0.5">All volumes &amp; maps</div>
                  </button>
                </div>
              </div>

              {/* Scope Selector */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-stone-800/80">
                <div className="flex items-center gap-1 p-1 bg-stone-900 border border-stone-800 rounded-lg">
                  <button
                    type="button"
                    onClick={() => updateExportOptions({ scope: 'custom_volumes' })}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      resolvedExportOptions.scope === 'custom_volumes'
                        ? 'bg-stone-800 text-amber-200'
                        : 'text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    Selected Volumes
                  </button>
                  <button
                    type="button"
                    onClick={() => updateExportOptions({ scope: 'active_chapter' })}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      resolvedExportOptions.scope === 'active_chapter'
                        ? 'bg-stone-800 text-amber-200'
                        : 'text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    Active Chapter Only
                  </button>
                </div>

                {resolvedExportOptions.scope === 'custom_volumes' && (
                  <div className="flex items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() =>
                        updateExportOptions({
                          includedVolumes: compiledBook.volumes
                            .filter((v) => (compiledBook.chaptersByVolume[v.id]?.length || 0) > 0)
                            .map((v) => v.id),
                        })
                      }
                      className="text-amber-300 hover:text-amber-200 underline underline-offset-2 cursor-pointer"
                    >
                      Select All
                    </button>
                    <span className="text-stone-600" aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() => updateExportOptions({ includedVolumes: [] })}
                      className="text-stone-400 hover:text-stone-200 underline underline-offset-2 cursor-pointer"
                    >
                      Clear All
                    </button>
                  </div>
                )}
              </div>

              {/* Volume Selection Grid */}
              {resolvedExportOptions.scope === 'custom_volumes' ? (
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                    Volumes to Include
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {compiledBook.volumes.map((vol) => {
                      const count = compiledBook.chaptersByVolume[vol.id]?.length || 0;
                      if (count === 0) return null;
                      const checked = resolvedExportOptions.includedVolumes.includes(vol.id);
                      return (
                        <label
                          key={vol.id}
                          className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                            checked
                              ? 'bg-stone-900 border-stone-700 text-stone-100'
                              : 'bg-stone-950 border-stone-800/80 text-stone-500 hover:border-stone-700'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                const cur = new Set(resolvedExportOptions.includedVolumes);
                                if (e.target.checked) cur.add(vol.id);
                                else cur.delete(vol.id);
                                updateExportOptions({ includedVolumes: Array.from(cur) });
                              }}
                              className="accent-amber-600 shrink-0"
                            />
                            <span className="truncate font-medium">
                              {vol.roman}. {vol.title}
                            </span>
                          </span>
                          <span className="font-mono text-[11px] text-stone-400 tabular-nums shrink-0">
                            {count}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="px-3.5 py-2.5 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-300">
                  Exporting single entry:{' '}
                  <span className="font-semibold text-amber-200">
                    {activeChapter?.name || 'None selected'}
                  </span>
                </div>
              )}

              {/* Visual Plates Mode */}
              <div className="space-y-2 pt-1 border-t border-stone-800/80">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                  Visual Plates &amp; Maps
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(
                    [
                      {
                        mode: 'all' as CompendiumExportPlateMode,
                        title: 'All Plates & Maps',
                        desc: 'Includes raster PNG atlases & city plans (largest)',
                      },
                      {
                        mode: 'vectors_only' as CompendiumExportPlateMode,
                        title: 'Diagrams & Heraldry Only',
                        desc: 'Keeps SVG crests & charts, skips PNG maps (~90% smaller)',
                      },
                      {
                        mode: 'none' as CompendiumExportPlateMode,
                        title: 'Text Only',
                        desc: 'Omits all images and SVG figures (smallest)',
                      },
                    ] as const
                  ).map((opt) => {
                    const active = resolvedExportOptions.plateMode === opt.mode;
                    return (
                      <button
                        key={opt.mode}
                        type="button"
                        onClick={() => updateExportOptions({ plateMode: opt.mode })}
                        className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                          active
                            ? 'bg-amber-900/35 border-amber-600 text-amber-100'
                            : 'bg-stone-900 border-stone-800 hover:border-stone-600 text-stone-300'
                        }`}
                      >
                        <div className="text-xs font-semibold">{opt.title}</div>
                        <div className="text-[11px] text-stone-400 mt-1 leading-snug">{opt.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Detail & Metadata Filters */}
              <div className="space-y-2 pt-1 border-t border-stone-800/80">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                  Entries &amp; Apparatus
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  {resolvedExportOptions.scope === 'custom_volumes' && (
                    <label className="flex items-start gap-2.5 p-2.5 rounded-lg bg-stone-900 border border-stone-800 cursor-pointer sm:col-span-2">
                      <input
                        type="checkbox"
                        checked={resolvedExportOptions.notableEntitiesOnly}
                        onChange={(e) =>
                          updateExportOptions({ notableEntitiesOnly: e.target.checked })
                        }
                        className="accent-amber-600 mt-0.5 shrink-0"
                      />
                      <span>
                        <span className="font-medium text-stone-200 block">
                          Key Houses, Rulers &amp; Major Settlements Only
                        </span>
                        <span className="text-[11px] text-stone-400">
                          Excludes minor courtiers, cadet houses, and small barony villages while keeping sovereigns, dukes, councilors, capitals, and major towns.
                        </span>
                      </span>
                    </label>
                  )}

                  <label className="flex items-center gap-2 p-2.5 rounded-lg bg-stone-900 border border-stone-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={resolvedExportOptions.includeBacklinks}
                      onChange={(e) => updateExportOptions({ includeBacklinks: e.target.checked })}
                      className="accent-amber-600 shrink-0"
                    />
                    <span className="text-stone-200">Include &ldquo;Referenced By&rdquo; Backlinks</span>
                  </label>

                  <label
                    className={`flex items-center gap-2 p-2.5 rounded-lg bg-stone-900 border border-stone-800 ${
                      playerSafeMode ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
                    }`}
                  >
                    <input
                      type="checkbox"
                      disabled={playerSafeMode}
                      checked={!playerSafeMode && resolvedExportOptions.includeSpoilers}
                      onChange={(e) => updateExportOptions({ includeSpoilers: e.target.checked })}
                      className="accent-amber-600 shrink-0"
                    />
                    <span className="text-stone-200">
                      {playerSafeMode ? 'Secret Notes (Player-Safe Active)' : 'Include Chronicler Secret Notes'}
                    </span>
                  </label>
                </div>
              </div>

              {/* Live Selection Summary */}
              <div className="px-3.5 py-2.5 rounded-lg bg-stone-900 border border-stone-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-stone-300 font-mono tabular-nums">
                  <span>{exportStats.selectedChapters} chapters</span>
                  <span className="text-stone-600" aria-hidden="true">·</span>
                  <span>{exportStats.rasterPlateCount} PNG maps</span>
                  <span className="text-stone-600" aria-hidden="true">·</span>
                  <span>{exportStats.vectorPlateCount} SVG diagrams</span>
                </div>
                {exportStats.estimatedBytesByFormat.html > 25_000_000 && (
                  <button
                    type="button"
                    onClick={() => applyExportPreset('lightweight')}
                    className="text-xs font-medium text-amber-300 hover:text-amber-200 underline underline-offset-2 cursor-pointer"
                  >
                    Reduce to Lightweight (~{formatExportByteSize(estimateCompendiumExportStats(effectiveWorld, compiledBook, getCompendiumExportPreset('lightweight', compiledBook, activeChapter?.id)).estimatedBytesByFormat.html)})
                  </button>
                )}
              </div>
            </div>

            {/* Download Format Actions Footer */}
            <div className="px-5 py-3.5 bg-stone-900 border-t border-stone-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isExportingPdf || exportStats.selectedChapters === 0}
                  onClick={handleDownloadPdf}
                  className="px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-600 disabled:opacity-45 text-white text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
                >
                  PDF (~{formatExportByteSize(exportStats.estimatedBytesByFormat.pdf)})
                </button>
                <button
                  type="button"
                  disabled={exportStats.selectedChapters === 0}
                  onClick={handleDownloadObsidian}
                  className="px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 disabled:opacity-45 text-stone-100 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
                >
                  Obsidian .zip (~{formatExportByteSize(exportStats.estimatedBytesByFormat.obsidian)})
                </button>
                <button
                  type="button"
                  disabled={exportStats.selectedChapters === 0}
                  onClick={handleDownloadHTML}
                  className="px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 disabled:opacity-45 text-stone-100 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
                >
                  HTML5 (~{formatExportByteSize(exportStats.estimatedBytesByFormat.html)})
                </button>
                <button
                  type="button"
                  disabled={exportStats.selectedChapters === 0}
                  onClick={handleDownloadMarkdown}
                  className="px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 disabled:opacity-45 text-stone-200 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
                >
                  Markdown (~{formatExportByteSize(exportStats.estimatedBytesByFormat.markdown)})
                </button>
                <button
                  type="button"
                  disabled={exportStats.selectedChapters === 0}
                  onClick={handleDownloadJSON}
                  className="px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 disabled:opacity-45 text-stone-200 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
                >
                  JSON (~{formatExportByteSize(exportStats.estimatedBytesByFormat.json)})
                </button>
              </div>
              <button
                type="button"
                onClick={handlePrint}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-700 hover:bg-stone-800 text-stone-300 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Illuminated Plate Lightbox Overlay */}
      {expandedPlate && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 no-print"
          onClick={() => setExpandedPlate(null)}
        >
          <div
            className="w-full max-w-4xl max-h-[90vh] bg-[#FBF9F5] border-2 border-[#78350F] rounded-sm shadow-2xl p-6 flex flex-col gap-4 overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#D6CEBE] pb-3">
              <div>
                <div className="text-[10px] font-sans font-bold uppercase tracking-[0.14em] text-[#78350F]">
                  Illuminated Plate Study · {expandedPlate.type.replace(/_/g, ' ')}
                </div>
                <h4 className="font-cinzel text-lg font-bold text-[#1C1917] mt-0.5">
                  {expandedPlate.caption}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setExpandedPlate(null)}
                className="p-1.5 rounded border border-[#D6CEBE] bg-[#F7F4EE] hover:bg-stone-200 text-stone-700 cursor-pointer shrink-0"
                aria-label="Close plate lightbox"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex items-center justify-center bg-[#F7F4EE] border border-[#D6CEBE] p-4 min-h-[260px]">
              {expandedPlate.dataUrl ? (
                <img
                  src={expandedPlate.dataUrl}
                  alt={expandedPlate.caption}
                  className="max-w-full max-h-[62vh] object-contain"
                />
              ) : expandedPlate.svg ? (
                <div
                  className="w-full flex justify-center [&_svg]:w-full [&_svg]:max-w-[740px] [&_svg]:h-auto"
                  dangerouslySetInnerHTML={{ __html: expandedPlate.svg }}
                />
              ) : null}
            </div>
            {expandedPlate.blazon && (
              <div className="text-center font-editorial italic text-sm text-[#44403C] border-t border-[#D6CEBE] pt-2.5">
                Blazon: {expandedPlate.blazon}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Hidden A4 Print Root: Mounted lazily only during Print / Desktop ExportPDF */}
      {(isPrintDomMounted || isExportingPdf) && (
      <div className="print-only hidden compendium-print-root">
        <div className="book-cover">
          <div className="meta">
            {COMPENDIUM_VOICE_META[activeVoice].label} · Year {currentYear} AC
          </div>
          <h1 className="compendium-title">{bookTitle}</h1>
          <p className="subtitle">{bookSubtitle}</p>
          <div className="meta">{authorCredit}</div>
        </div>

        <div className="toc-page">
          <h2>Table of Contents</h2>
          {(filteredBookForExport || compiledBook).volumes.map((vol) => {
            const list = (filteredBookForExport || compiledBook).chaptersByVolume[vol.id];
            if (list.length === 0) return null;
            return (
              <div key={vol.id}>
                <div className="toc-volume">
                  Volume {vol.roman} — {vol.title}
                </div>
                <ul className="toc-list">
                  {list.map((ch) => (
                    <li key={ch.id}>
                      {ch.name} — <em>{ch.summary}</em>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>

        {(filteredBookForExport || compiledBook).chapters.map((ch) => {
          const allowPrintPlates =
            (filteredBookForExport || compiledBook).config.includeVisualPlates &&
            ch.plates.length > 0;
          const printPlates = allowPrintPlates
            ? ch.plates
                .map((p) => resolveCompendiumPlate(effectiveWorld, p))
                .filter((x): x is RenderedCompendiumPlate => Boolean(x))
            : [];
          return (
            <div key={ch.id} className="pdf-chapter">
              <span className="category-tag">{ch.category}</span>
              <h2>{ch.name}</h2>
              <p className="summary">{ch.summary}</p>
              {ch.epigraph && <div className="epigraph">{ch.epigraph}</div>}
              {printPlates.length > 0 && (
                <div className="plates-grid">
                  {printPlates.map((pl, idx) => (
                    <figure key={idx} className="plate-figure">
                      {pl.dataUrl ? (
                        <img src={pl.dataUrl} alt={pl.caption} />
                      ) : pl.svg ? (
                        <div dangerouslySetInnerHTML={{ __html: pl.svg }} />
                      ) : null}
                      <figcaption className="plate-caption">{pl.caption}</figcaption>
                    </figure>
                  ))}
                </div>
              )}
              <div
                className="entity-body"
                dangerouslySetInnerHTML={{
                  __html: convertMarkdownToHtml(
                    ch.body_markdown,
                    (filteredBookForExport || compiledBook).chapters
                  ),
                }}
              />
            </div>
          );
        })}
      </div>
      )}
    </div>
  );
};
