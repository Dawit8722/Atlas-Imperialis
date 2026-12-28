import type { LoreCategory } from './world';

export type CompendiumVoice =
  | 'royal_chronicler'   // Heroic court history; glosses over royal atrocities
  | 'spymaster_dossier'  // Exposes secrets, hooks, grudges, bastards & hypocrisy
  | 'guild_almanac'      // Trade routes, tool/grain famines, SoL & bankruptcies
  | 'dm_gazetteer';      // TTRPG rumors, quest hooks, faction tensions & NPC tells

export interface CompendiumPlate {
  type:
    | 'heraldry'
    | 'region_map'
    | 'city_plan'
    | 'pedigree'
    | 'culture_crest'
    | 'timeline'
    | 'economy_chart'
    | 'realm_diplomacy'
    | 'battle_diagram'
    | 'continental_atlas';
  targetId: string;
  caption: string;
}

export type FictionLength = 'opening_3' | 'novella_8' | 'epic_11';
export type FictionFocusMode = 'auto_highest_drama' | 'player_selected_realm';
export type FictionProseEngine = 'procedural' | 'llm_optional';

export interface ScriptoriumFictionOptions {
  length: FictionLength;
  focusMode: FictionFocusMode;
  focusRealmId?: string;
  proseEngine: FictionProseEngine;
  respectPlayerSafeMode: boolean;
  startYear?: number;
  endYear?: number;
}

export type SummaryChronicleScope = 'full_history' | 'recent_20_years' | 'decade_volumes' | 'custom_window';

export interface SummaryChronicleOptions {
  scope: SummaryChronicleScope;
  startYear?: number;
  endYear?: number;
  focusRealmId?: string;
  decadeVolumeIndex?: number;
  completeDecadeCoverage?: boolean;
}

export interface CompendiumBookConfig {
  bookTitle: string;
  subtitle: string;
  authorCredit: string;      // e.g. "Compiled by Arch-Chronicler Oric, Year 1068"
  activeVoice: CompendiumVoice;
  playerSafeMode: boolean;   // Strips isSecret chapters, plots & spoilers
  includeVisualPlates: boolean;
  includeFictionVolume?: boolean;
  fictionOptions?: ScriptoriumFictionOptions;
  includeSummaryChronicle?: boolean;
  summaryChronicleOptions?: SummaryChronicleOptions;
}

export type CompendiumVolumeId =
  | 'genesis'
  | 'realms'
  | 'houses'
  | 'settlements'
  | 'eras'
  | 'tales'
  | 'fiction'
  | 'summary_chronicle';

export interface CompendiumVolumeDef {
  id: CompendiumVolumeId;
  roman: string;
  title: string;
  subtitle: string;
}

export interface CompendiumBacklink {
  sourceId: string;
  sourceName: string;
  volumeId: CompendiumVolumeId;
}

export interface HistoricalEraCluster {
  id: string;
  roman: string;
  title: string;
  startYear: number;
  endYear: number;
  triggerReason: string;
  warsCount: number;
  totalCasualties: number;
  devastatedBurgs: string[];
  extinguishedHouses: string[];
  coronationsCount: number;
  bankruptRealms: string[];
  famineBurgs: string[];
  eventIds: string[];
  narrativeByVoice: Record<CompendiumVoice, string>;
  summary: string;
}

export interface CompendiumChapter {
  id: string;
  volumeId: CompendiumVolumeId;
  category: LoreCategory;
  name: string;
  summary: string;
  body_markdown: string;
  epigraph?: string;
  plates: CompendiumPlate[];
  linkedIds: string[];
  backlinks: CompendiumBacklink[];
  chapterOrder: number;
  isLocked: boolean;
  isSecret: boolean;
  isSynthesized: boolean;
  sourceEntityId?: string;
  stateId?: string;
  burgId?: string;
  characterId?: string;
  houseName?: string;
  eraId?: string;
  sagaId?: string;
  warId?: string;
  tags: string[];
  spoilerBlocks?: Array<{ title: string; markdown: string }>;
}

export interface CompiledCompendiumBook {
  config: CompendiumBookConfig;
  volumes: CompendiumVolumeDef[];
  chapters: CompendiumChapter[];
  chaptersByVolume: Record<CompendiumVolumeId, CompendiumChapter[]>;
  eras: HistoricalEraCluster[];
  entityLinkTargets: Array<{ id: string; name: string; aliases: string[] }>;
}

export type CompendiumExportScope = 'custom_volumes' | 'active_chapter';
export type CompendiumExportPlateMode = 'all' | 'vectors_only' | 'none';
export type CompendiumExportPresetId =
  | 'summary_chronicle_20p'
  | 'lightweight'
  | 'full'
  | 'text_only'
  | 'active_chapter';

export interface CompendiumExportOptions {
  scope: CompendiumExportScope;
  activeChapterId?: string;
  includedVolumes: CompendiumVolumeId[];
  notableEntitiesOnly: boolean;
  plateMode: CompendiumExportPlateMode;
  includeBacklinks: boolean;
  includeSpoilers: boolean;
}

export interface CompendiumExportStats {
  totalChapters: number;
  selectedChapters: number;
  selectedVolumesCount: number;
  totalPlates: number;
  rasterPlateCount: number;
  vectorPlateCount: number;
  estimatedBytesByFormat: {
    pdf: number;
    html: number;
    obsidian: number;
    markdown: number;
    json: number;
  };
}

