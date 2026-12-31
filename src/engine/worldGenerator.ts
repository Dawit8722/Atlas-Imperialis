import {
  WorldState,
  WorldSettings,
  WorldCell,
  Burg,
  County,
  Realm,
  Character,
  CourtRole,
  TitleTier,
  Culture,
  Religion,
  HistoricalEvent,
  LoreEntity,
  SagaStory,
  Point2D,
  River,
  BiomeType,
  PaintBrushMode,
  BrushFalloff,
  ContinentSummary,
  CoatOfArmsData,
  CustomRiver,
  MapPin,
  BorderKind,
  ClimateTemplate,
  CustomBorderEdge,
} from '../types/world';
import { PRNG, Noise2D } from '../utils/proceduralNoise';
import { makeUniqueId } from '../utils/uniqueId';
import { pickContextualDeathCause, evaluateMarriageHindrance } from './deathAndJusticeEngine';
import {
  generateUniqueHouseHeraldry,
  cloneCoatOfArmsData,
  syncWorldBanners,
} from '../utils/heraldryBridge';
import { createVoronoiDualMesh, VoronoiDualMesh } from './voronoiDualMesh';
import { runTerrainSimulation, TerrainSimulationResult, ReliefType } from './terrainSimulationEngine';
import { generateSagaChapter } from './storyGenerator';
import { generateTradeNetwork, evaluateSettlementSite } from './tradeRouteEngine';
import { ensureAllMonarchPersonalities } from './monarchPersonality';
import { stepEraModulator } from './eraModulatorEngine';
import { advanceTimeline } from './timelineSimulation';
import {
  CULTURAL_LINGUISTIC_FAMILIES,
  WorldNameRegistry,
  generateCommonerFullName,
  generateHouseMotto,
  formatHouseDisplayName,
  generateWaterBodyName,
  lowercaseLeadingWord,
} from './namingEngine';
import { generateWorldWaterBodies } from './waterBodyNaming';
import { globalModRegistry } from './modSystem/registryManager';
import { canonicalizeTradeGood } from './economyEngine';
import { ensureAncientKingdomsInitialized } from './ancientTitlesEngine';
import { deriveRealisticBurgExports, deriveRealisticBurgImports } from './geographyExportsEngine';
import { ensureCharacterPassions } from './personalityEngine';
import { ensureBurgTaverns } from './tavernEngine';
import { generateProceduralInitialEraName } from './narrativeCompendiumEngine';
import {
  computeBiomeClimateHabitability,
  deriveGeographicMinesForBurg,
  getBurgMiningSummary,
} from './miningEngine';
import {
  generateOrganicCharacterSecret,
  generateOrganicHookReason,
} from './organicSecretsEngine';
import {
  CULTURE_PRESETS,
  RELIGION_PRESETS,
  MEDIEVAL_GOVERNMENT_TYPES,
  MEDIEVAL_SOCIETY_TYPES,
  TerrainAffinity,
  getGovernmentProfile,
  getSocietyProfile,
  TRADE_GOODS,
  SCHEME_TYPES,
  CHARACTER_TRAITS,
  deriveAIArchetype,
  calculateCharacterOpinion,
  computeCharacterStats,
  getRealmSovereignRank,
  stripRealmPrefix,
  getLowerTitleTier,
  getSovereignTerritoryProfile,
  getHeirStyleForRealm,
  getSubordinateVassalStyle,
} from './fantasyTables';
import {
  synthesizeProceduralReligionBatch,
  bindProceduralReligionsToWorld,
  distributeReligionsSpatially,
} from './religion/religionGenerator';
import { ReligionEngine } from './religion/religionEngine';
import { ensureBeliefSystemsInitialized } from './religion/beliefSystemEngine';
import {
  synthesizeProceduralCultureBatch,
  bindProceduralCulturesToWorld,
  computeCultureLanguageInteractions,
  syncCulturesIntoNameRegistry,
  distributeCulturesSpatially,
} from './culture/cultureGenerator';
import { CultureEngine } from './culture/cultureEngine';
import { generateGovernmentRealmLaws } from './governanceEngine';

type CulturePresetItem = (typeof CULTURE_PRESETS)[number];
type ReligionPresetItem = (typeof RELIGION_PRESETS)[number];

function getActiveCulturePresets(): CulturePresetItem[] {
  const reg = globalModRegistry.getRegistry<CulturePresetItem & { id: string }>('cultures');
  return reg.size() > 0 ? reg.getAll() : CULTURE_PRESETS;
}

function getActiveReligionPresets(): ReligionPresetItem[] {
  const reg = globalModRegistry.getRegistry<ReligionPresetItem & { id: string }>('religions');
  return reg.size() > 0 ? reg.getAll() : RELIGION_PRESETS;
}

function getModdedCustomCultures(): CulturePresetItem[] {
  const vanillaNames = new Set(CULTURE_PRESETS.map((c) => c.name));
  return getActiveCulturePresets().filter((c) => !vanillaNames.has(c.name));
}

function getModdedCustomReligions(): ReligionPresetItem[] {
  const vanillaNames = new Set(RELIGION_PRESETS.map((r) => r.name));
  return getActiveReligionPresets().filter((r) => !vanillaNames.has(r.name));
}

function detectTerrainAffinities(cells: WorldCell[], seaLevel: number): TerrainAffinity[] {
  let coastal = 0;
  let mountain = 0;
  let forest = 0;
  let arid = 0;
  let steppe = 0;
  let temperate = 0;
  for (const c of cells) {
    if (c.elevation < seaLevel) continue;
    if (c.isCoast) coastal++;
    if (c.elevation >= 0.54) mountain++;
    if (c.biome.includes('Forest') || c.biome.includes('Taiga')) forest++;
    else if (c.biome.includes('Desert') || c.biome.includes('Savanna')) arid++;
    else if (c.biome.includes('Steppe')) steppe++;
    else temperate++;
  }
  const scored: Array<{ tag: TerrainAffinity; count: number }> = [
    { tag: 'temperate', count: temperate },
    { tag: 'coastal', count: coastal * 1.4 },
    { tag: 'forest', count: forest },
    { tag: 'mountain', count: mountain * 1.6 },
    { tag: 'arid', count: arid * 1.4 },
    { tag: 'steppe', count: steppe * 1.4 },
  ];
  scored.sort((a, b) => b.count - a.count);
  return scored.filter((s) => s.count > 0).slice(0, 3).map((s) => s.tag);
}

function inferCellAffinity(cell: WorldCell): TerrainAffinity {
  if (cell.elevation >= 0.56) return 'mountain';
  if (cell.biome.includes('Desert') || cell.biome.includes('Savanna')) return 'arid';
  if (cell.biome.includes('Steppe')) return 'steppe';
  if (cell.biome.includes('Forest') || cell.biome.includes('Taiga')) return 'forest';
  if (cell.isCoast) return 'coastal';
  return 'temperate';
}
import {
  ensureV17WorldInitialized,
  recalculateAllGravitas,
  recalculateCharacterRelationships,
} from './v17GrandStrategyEngine';
import {
  recalculateFeudalDemesne,
  calculateDemesneLimit,
  calculateBurgEconomicLedger,
  reconcileFeudalHierarchy,
} from './feudalEngine';
export { reconcileFeudalHierarchy };
import { OceanCurrentsEngine } from './oceanCurrentsEngine';
import { CarryingCapacityEngine } from './carryingCapacityEngine';
import { applyWorldGenEnhancements } from './worldGenEnhancements';
import { isTraitCompatibleWith, syncCharacterTraits } from './v17TraitDB';
import { buildWorldIndex } from '../utils/worldIndex';
import {
  ensureAICouncilAppointments,
  getRealmCouncilConfiguration,
} from './childhoodAndCouncilEngine';

const WG_RARE_CONGENITAL_IDS = new Set([
  'genius', 'herculean', 'beautiful', 'pure_blooded', 'giant', 'dwarf', 'albino',
  'scaly', 'hunchbacked', 'bleeder', 'imbecile', 'hideous', 'feeble',
]);
const WG_UNCOMMON_CONGENITAL_IDS = new Set([
  'intelligent', 'robust', 'handsome', 'frail', 'stupid', 'ugly',
]);
const WG_CONGENITAL_RARE_POOL = CHARACTER_TRAITS.filter(
  (t) => t.category === 'congenital' && t.id !== 'inbred' && WG_RARE_CONGENITAL_IDS.has(t.id)
);
const WG_CONGENITAL_UNCOMMON_POOL = CHARACTER_TRAITS.filter(
  (t) => t.category === 'congenital' && t.id !== 'inbred' && WG_UNCOMMON_CONGENITAL_IDS.has(t.id)
);
const WG_CONGENITAL_COMMON_POOL = CHARACTER_TRAITS.filter(
  (t) =>
    t.category === 'congenital' &&
    t.id !== 'inbred' &&
    !WG_RARE_CONGENITAL_IDS.has(t.id) &&
    !WG_UNCOMMON_CONGENITAL_IDS.has(t.id)
);
const WG_PERSONALITY_TRAITS = CHARACTER_TRAITS.filter((t) => t.category === 'personality');
type EducationDomainKey = 'diplomacy' | 'martial' | 'stewardship' | 'intrigue' | 'learning';
const WG_EDU_BY_DOMAIN: Record<EducationDomainKey, typeof CHARACTER_TRAITS> = {
  diplomacy: CHARACTER_TRAITS.filter(
    (t) =>
      (t.category === 'education' && t.id.toLowerCase().includes('dipl')) ||
      t.id.includes('plotter') ||
      t.id.includes('trickster') ||
      t.id.includes('negotiator') ||
      t.id.includes('eminence')
  ),
  martial: CHARACTER_TRAITS.filter(
    (t) =>
      (t.category === 'education' && t.id.toLowerCase().includes('mart')) ||
      t.id.includes('warrior') ||
      t.id.includes('soldier') ||
      t.id.includes('tactician') ||
      t.id.includes('strategist')
  ),
  stewardship: CHARACTER_TRAITS.filter(
    (t) =>
      (t.category === 'education' && t.id.toLowerCase().includes('stew')) ||
      t.id.includes('wastrel') ||
      t.id.includes('clerk') ||
      t.id.includes('builder') ||
      t.id.includes('midas')
  ),
  intrigue: CHARACTER_TRAITS.filter(
    (t) =>
      (t.category === 'education' && t.id.toLowerCase().includes('intr')) ||
      t.id.includes('shadow') ||
      t.id.includes('flunkey') ||
      t.id.includes('schemer')
  ),
  learning: CHARACTER_TRAITS.filter(
    (t) =>
      (t.category === 'education' && t.id.toLowerCase().includes('lear')) ||
      t.id.includes('scribe') ||
      t.id.includes('thinker') ||
      t.id.includes('intellectual') ||
      t.id.includes('philosopher')
  ),
};
const WG_RARE_HEALTH_IDS = new Set([
  'lunatic', 'possessed', 'leprous', 'incapable', 'blind', 'great_pox', 'bubonic_plague', 'consumption',
]);
const WG_HEALTH_POOL_ALL = CHARACTER_TRAITS.filter(
  (t) => t.category === 'health' && t.id !== 'pregnant'
);
const WG_HEALTH_POOL_NO_RARE = WG_HEALTH_POOL_ALL.filter((t) => !WG_RARE_HEALTH_IDS.has(t.id));
const WG_LIFESTYLE_FAME_TRAITS = CHARACTER_TRAITS.filter(
  (t) => t.category === 'lifestyle' || t.category === 'fame'
);

// Global dual mesh and paint buffer caching for high performance
let cachedMesh: VoronoiDualMesh | null = null;
let cachedPaintBuffer: Float32Array | null = null;
let cachedCustomBaseHeights: Float32Array | null = null;
let cachedBiomeOverrides: (BiomeType | null)[] | null = null;
let cachedReliefOverrides: (ReliefType | 'clear' | 'clear_all' | null)[] | null = null;
let cachedTempOverrides: Float32Array | null = null;
let cachedManualForest: Uint8Array | null = null;
let cachedRealmOverrides: (string | null | undefined)[] | null = null;
let cachedCountyOverrides: (string | null | undefined)[] | null = null;
let cachedNoise: Noise2D | null = null;

export interface SparseBrushDiffs {
  paintDiffs: Array<[number, number]>;
  biomeDiffs: Array<[number, BiomeType]>;
  reliefDiffs: Array<[number, ReliefType | 'clear' | 'clear_all']>;
  tempDiffs: Array<[number, number]>;
  manualForestIndices: number[];
  realmDiffs: Array<[number, string | null]>;
  countyDiffs: Array<[number, string | null]>;
  customBaseHeights?: number[];
}

export function getCachedPaintBuffer(): Float32Array {
  if (!cachedPaintBuffer && cachedMesh) {
    cachedPaintBuffer = new Float32Array(cachedMesh.numRegions);
  }
  return cachedPaintBuffer || new Float32Array(2000);
}

export function resetPaintBuffer() {
  if (cachedPaintBuffer) cachedPaintBuffer.fill(0);
  if (cachedBiomeOverrides) cachedBiomeOverrides.fill(null);
  if (cachedReliefOverrides) cachedReliefOverrides.fill(null);
  if (cachedTempOverrides) cachedTempOverrides.fill(NaN);
  if (cachedManualForest) cachedManualForest.fill(0);
  if (cachedRealmOverrides) cachedRealmOverrides.fill(undefined);
  if (cachedCountyOverrides) cachedCountyOverrides.fill(undefined);
}

function initOverrideBuffers(numRegions: number) {
  cachedPaintBuffer = new Float32Array(numRegions);
  cachedBiomeOverrides = new Array<BiomeType | null>(numRegions).fill(null);
  cachedReliefOverrides = new Array<ReliefType | 'clear' | 'clear_all' | null>(numRegions).fill(null);
  cachedTempOverrides = new Float32Array(numRegions).fill(NaN);
  cachedManualForest = new Uint8Array(numRegions);
  cachedRealmOverrides = new Array<string | null | undefined>(numRegions).fill(undefined);
  cachedCountyOverrides = new Array<string | null | undefined>(numRegions).fill(undefined);
}

export function exportBrushDiffs(): SparseBrushDiffs {
  const n = cachedMesh?.numRegions ?? cachedPaintBuffer?.length ?? 0;
  const paintDiffs: Array<[number, number]> = [];
  const biomeDiffs: Array<[number, BiomeType]> = [];
  const reliefDiffs: Array<[number, ReliefType | 'clear' | 'clear_all']> = [];
  const tempDiffs: Array<[number, number]> = [];
  const manualForestIndices: number[] = [];
  const realmDiffs: Array<[number, string | null]> = [];
  const countyDiffs: Array<[number, string | null]> = [];

  for (let i = 0; i < n; i++) {
    const pv = cachedPaintBuffer?.[i] ?? 0;
    if (Math.abs(pv) > 1e-5) paintDiffs.push([i, Number(pv.toFixed(5))]);
    const bv = cachedBiomeOverrides?.[i];
    if (bv !== null && bv !== undefined) biomeDiffs.push([i, bv]);
    const rv = cachedReliefOverrides?.[i];
    if (rv !== null && rv !== undefined) reliefDiffs.push([i, rv]);
    const tv = cachedTempOverrides?.[i];
    if (tv !== undefined && !Number.isNaN(tv)) tempDiffs.push([i, Number(tv.toFixed(4))]);
    if (cachedManualForest?.[i] === 1) manualForestIndices.push(i);
    const rlm = cachedRealmOverrides?.[i];
    if (rlm !== undefined) realmDiffs.push([i, rlm]);
    const cnt = cachedCountyOverrides?.[i];
    if (cnt !== undefined) countyDiffs.push([i, cnt]);
  }

  const customBaseHeights =
    cachedCustomBaseHeights && cachedCustomBaseHeights.length > 0
      ? Array.from(cachedCustomBaseHeights, (h) => Number(h.toFixed(4)))
      : undefined;

  return {
    paintDiffs,
    biomeDiffs,
    reliefDiffs,
    tempDiffs,
    manualForestIndices,
    realmDiffs,
    countyDiffs,
    customBaseHeights,
  };
}

export function rehydrateMeshAndSim(
  world: WorldState,
  diffs?: SparseBrushDiffs
): WorldState {
  const WIDTH = 1000;
  const HEIGHT = 700;
  const COLS = 75;
  const ROWS = 52;
  const prng = new PRNG(world.settings.seed);
  cachedNoise = new Noise2D(prng);
  cachedMesh = createVoronoiDualMesh(WIDTH, HEIGHT, COLS, ROWS, prng);
  const n = cachedMesh.numRegions;
  initOverrideBuffers(n);
  cachedCustomBaseHeights = null;

  if (diffs) {
    if (Array.isArray(diffs.customBaseHeights) && diffs.customBaseHeights.length > 0) {
      const restored = new Float32Array(n);
      const limit = Math.min(n, diffs.customBaseHeights.length);
      for (let i = 0; i < limit; i++) {
        restored[i] = diffs.customBaseHeights[i];
      }
      cachedCustomBaseHeights = restored;
    }
    for (const [idx, v] of diffs.paintDiffs || []) {
      if (idx >= 0 && idx < n) cachedPaintBuffer![idx] = v;
    }
    for (const [idx, b] of diffs.biomeDiffs || []) {
      if (idx >= 0 && idx < n) cachedBiomeOverrides![idx] = b;
    }
    for (const [idx, r] of diffs.reliefDiffs || []) {
      if (idx >= 0 && idx < n) cachedReliefOverrides![idx] = r;
    }
    for (const [idx, t] of diffs.tempDiffs || []) {
      if (idx >= 0 && idx < n) cachedTempOverrides![idx] = t;
    }
    for (const idx of diffs.manualForestIndices || []) {
      if (idx >= 0 && idx < n) cachedManualForest![idx] = 1;
    }
    for (const [idx, rid] of diffs.realmDiffs || []) {
      if (idx >= 0 && idx < n) cachedRealmOverrides![idx] = rid;
    }
    for (const [idx, cid] of diffs.countyDiffs || []) {
      if (idx >= 0 && idx < n) cachedCountyOverrides![idx] = cid;
    }
  }

  const terrainSimCfg = world.settings.terrainSim || {
    windAngleDeg: 45,
    raininess: 0.65,
    seaLevel: world.settings.seaLevel ?? 0.28,
    minRiverFlow: 7.5,
    brushMode: 'inspect' as const,
    brushSize: 40,
    brushStrength: 0.5,
    brushFalloff: 'medium' as const,
  };
  const sim = runTerrainSimulation(
    cachedMesh,
    cachedNoise,
    world.settings.template,
    cachedPaintBuffer!,
    {
      windAngleDeg: terrainSimCfg.windAngleDeg,
      raininess: terrainSimCfg.raininess,
      seaLevel: terrainSimCfg.seaLevel,
      minRiverFlow: terrainSimCfg.minRiverFlow,
      continentCount: world.settings.continentCount || 2,
      continentConfigs: world.settings.continentConfigs,
      climateTemplate: world.settings.climateTemplate || 'Temperate Hearth',
      seed: world.settings.seed,
      biomeOverrides: cachedBiomeOverrides || undefined,
      reliefOverrides: cachedReliefOverrides || undefined,
      tempOverrides: cachedTempOverrides || undefined,
      customBaseHeights: cachedCustomBaseHeights || undefined,
    },
    WIDTH,
    HEIGHT
  );
  cachedSim = sim;

  const rebuiltCells: WorldCell[] = world.cells.map((cell, idx) => {
    const r = cell.index ?? idx;
    const poly = cachedMesh!.r_polygon[r] || [];
    const realmOv = cachedRealmOverrides?.[r];
    const countyOv = cachedCountyOverrides?.[r];
    const isManual = cachedManualForest?.[r] === 1;
    return {
      ...cell,
      x: cachedMesh!.r_x[r] ?? cell.x,
      y: cachedMesh!.r_y[r] ?? cell.y,
      polygon: poly,
      elevation: r < n ? sim.elevation[r] : cell.elevation,
      moisture: r < n ? sim.rainfall[r] : cell.moisture,
      temperature: r < n ? sim.temperature[r] : cell.temperature,
      biome: r < n ? sim.biomes[r] : cell.biome,
      isCoast: r < n ? sim.isCoast[r] : cell.isCoast,
      isRiver: r < n ? sim.isRiver[r] : cell.isRiver,
      isLake: r < n ? sim.isLake?.[r] : cell.isLake,
      isOcean: r < n ? sim.isOcean?.[r] : cell.isOcean,
      isEndorheicSea: r < n ? sim.isEndorheicSea?.[r] : cell.isEndorheicSea,
      lakeElevation: r < n ? sim.lakeElevation?.[r] : cell.lakeElevation,
      lakeDepth: r < n ? sim.lakeDepth?.[r] : cell.lakeDepth,
      riverFlow: r < n ? Math.sqrt(sim.waterFlux[r]) : cell.riverFlow,
      shadedRelief: r < n ? sim.shadedRelief[r] : cell.shadedRelief,
      isManualForest: isManual || cell.isManualForest,
      realmId: realmOv !== undefined ? (realmOv === null ? undefined : realmOv) : cell.realmId,
      countyId: countyOv !== undefined ? (countyOv === null ? undefined : countyOv) : cell.countyId,
    };
  });

  // Reconstruct optional typed arrays stripped during dehydration
  let nextTradeNetwork = world.tradeNetwork;
  if (nextTradeNetwork) {
    const cellTrafficVolume = new Float32Array(n);
    const cellPopulationDensity = new Float32Array(n);
    for (const route of nextTradeNetwork.routes || []) {
      for (const pt of route.pathPoints || []) {
        let bestR = -1;
        let bestD = Infinity;
        for (let r = 0; r < n; r++) {
          const d = Math.hypot(cachedMesh!.r_x[r] - pt.x, cachedMesh!.r_y[r] - pt.y);
          if (d < bestD) {
            bestD = d;
            bestR = r;
          }
        }
        if (bestR >= 0 && bestD < 28) {
          cellTrafficVolume[bestR] = Math.min(1, cellTrafficVolume[bestR] + (route.trafficVolume || 0.25));
        }
      }
    }
    for (const b of world.burgs || []) {
      if (b.cellIndex !== undefined && b.cellIndex >= 0 && b.cellIndex < n) {
        cellPopulationDensity[b.cellIndex] = Math.max(cellPopulationDensity[b.cellIndex], Math.min(120, Math.round(b.population / 250)));
      }
    }
    nextTradeNetwork = {
      ...nextTradeNetwork,
      cellTrafficVolume,
      cellPopulationDensity,
    };
  }

  return {
    ...world,
    settings: {
      ...world.settings,
      terrainSim: terrainSimCfg,
    },
    cells: rebuiltCells,
    mesh: cachedMesh,
    sim,
    tradeNetwork: nextTradeNetwork,
    paintRevision: (world.paintRevision || 0) + 1,
    territoryRevision: (world.territoryRevision || 0) + 1,
    burgRevision: (world.burgRevision || 0) + 1,
  };
}

function summarizeContinentsFromCells(
  cells: WorldCell[],
  seaLevel: number,
  settings: WorldSettings
): ContinentSummary[] {
  const WIDTH = 1000;
  const HEIGHT = 700;
  const continentBuckets = new Map<number, { count: number; sumX: number; sumY: number }>();
  for (const cell of cells) {
    if (cell.elevation < seaLevel || cell.continentId === undefined) continue;
    const b = continentBuckets.get(cell.continentId) || { count: 0, sumX: 0, sumY: 0 };
    b.count++;
    b.sumX += cell.x;
    b.sumY += cell.y;
    continentBuckets.set(cell.continentId, b);
  }
  return Array.from(continentBuckets.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([id, stats]) => {
      const cx = stats.sumX / Math.max(1, stats.count);
      const cy = stats.sumY / Math.max(1, stats.count);
      const ns = cy < HEIGHT * 0.38 ? 'Northern' : cy > HEIGHT * 0.62 ? 'Southern' : '';
      const ew = cx < WIDTH * 0.38 ? 'Western' : cx > WIDTH * 0.62 ? 'Eastern' : 'Central';
      const dir = [ns, ew].filter(Boolean).join(' ') || `Continent ${id + 1}`;
      return {
        id,
        name: settings.continentConfigs?.[id]?.name || `${dir} Continent`,
        cellCount: stats.count,
        centerX: Math.round(cx),
        centerY: Math.round(cy),
      };
    });
}

export function generateWorldSeedFromNamingEngine(entropy?: string): string {
  const nonce =
    entropy || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const seedRng = new PRNG(`world_seed_${nonce}`);
  const fam =
    CULTURAL_LINGUISTIC_FAMILIES[
      Math.floor(seedRng.next() * CULTURAL_LINGUISTIC_FAMILIES.length)
    ];
  const registry = new WorldNameRegistry(seedRng);
  const baseName = registry
    .nextRealmName(fam)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const tag = Math.floor(seedRng.next() * 1296 * 36)
    .toString(36)
    .padStart(3, '0');
  return `${baseName}-${Date.now().toString(36).slice(-4)}-${tag}`;
}

export function resolveDistinctWorldName(
  seed: string,
  cultures: Culture[],
  realms: Realm[],
  burgs: Burg[],
  characters: Character[]
): string {
  const titleRng = new PRNG(`${seed}_world_title`);
  const registry = new WorldNameRegistry(titleRng);
  for (const c of cultures) {
    if (c.linguisticFamily) {
      registry.registerCultureFamily(c.name, c.linguisticFamily);
    }
  }
  registry.seedExistingNames({ realms, burgs, characters });
  const pickedCulture =
    cultures.length > 0
      ? cultures[Math.floor(titleRng.next() * cultures.length)]
      : undefined;
  const family =
    pickedCulture?.name ||
    CULTURAL_LINGUISTIC_FAMILIES[
      Math.floor(titleRng.next() * CULTURAL_LINGUISTIC_FAMILIES.length)
    ];
  return registry.nextRealmName(family);
}

function buildDiverseRealmName(
  govProfile: ReturnType<typeof getGovernmentProfile>,
  uniqueStem: string,
  prng: PRNG
): string {
  let prefixPool: string[] = [...govProfile.realmPrefixes];

  if (govProfile.id === 'feudal_monarchy') {
    prefixPool = ['Kingdom of'];
  } else if (govProfile.id === 'high_duchy') {
    prefixPool = ['Duchy of', 'Duchy of', 'Duchy of', 'Grand Duchy of'];
  } else if (govProfile.id === 'sovereign_county') {
    prefixPool = ['Earldom of', 'Earldom of', 'County of'];
  }

  return `${prng.pick(prefixPool)} ${uniqueStem}`;
}

export function generateWorld(settings: WorldSettings): WorldState {
  const prng = new PRNG(settings.seed);
  cachedNoise = new Noise2D(prng);

  const WIDTH = 1000;
  const HEIGHT = 700;
  const COLS = 75;
  const ROWS = 52;

  // 1. Create Delaunay + Voronoi DualMesh
  cachedMesh = createVoronoiDualMesh(WIDTH, HEIGHT, COLS, ROWS, prng);
  initOverrideBuffers(cachedMesh.numRegions);
  cachedCustomBaseHeights = null;

  // 2. Run Environmental Terrain & Hydrology Simulation
  const sim = runTerrainSimulation(
    cachedMesh,
    cachedNoise,
    settings.template,
    cachedPaintBuffer!,
    {
      windAngleDeg: settings.terrainSim.windAngleDeg,
      raininess: settings.terrainSim.raininess,
      seaLevel: settings.terrainSim.seaLevel,
      minRiverFlow: settings.terrainSim.minRiverFlow,
      continentCount: settings.continentCount || 2,
      continentConfigs: settings.continentConfigs,
      climateTemplate: settings.climateTemplate || 'Temperate Hearth',
      seed: settings.seed,
    },
    WIDTH,
    HEIGHT
  );
  cachedSim = sim;

  return compileWorldState(cachedMesh, sim, settings, prng);
}

export interface BrushPaintOptions {
  falloff?: BrushFalloff;
  targetRealmId?: string;
  targetDuchyId?: string;
  targetCountyId?: string;
  targetReligionId?: string;
  targetBorderKind?: BorderKind;
}

export interface BrushSnapshot {
  paintBuffer: Float32Array;
  biomeOverrides: (BiomeType | null)[];
  reliefOverrides: (ReliefType | 'clear' | 'clear_all' | null)[];
  tempOverrides: Float32Array;
  manualForest?: Uint8Array;
  terrainEnv?: {
    seaLevel: number;
    raininess: number;
    windAngleDeg: number;
    minRiverFlow: number;
    climateTemplate?: ClimateTemplate;
  };
  realmOverrides?: (string | null | undefined)[];
  countyOverrides?: (string | null | undefined)[];
  borderKindOverrides?: Record<string, BorderKind>;
  customBorders?: CustomBorderEdge[];
  cellStates: {
    elevation: number;
    moisture: number;
    temperature: number;
    biome: BiomeType;
    isCoast: boolean;
    isRiver: boolean;
    riverFlow?: number;
    shadedRelief?: number;
    reliefType?: WorldCell['reliefType'];
    continentId?: number;
    realmId?: string;
    countyId?: string;
    isManualForest?: boolean;
  }[];
  countyStates: { id: string; realmId: string; cellIndices: number[] }[];
  provinceStates?: { id: string; realmId: string; cellIndices?: number[] }[];
}

export function captureBrushSnapshot(world: WorldState): BrushSnapshot | null {
  if (!cachedMesh || !cachedPaintBuffer) return null;
  const n = cachedMesh.numRegions;
  if (!cachedBiomeOverrides) cachedBiomeOverrides = new Array<BiomeType | null>(n).fill(null);
  if (!cachedReliefOverrides) cachedReliefOverrides = new Array<ReliefType | 'clear' | 'clear_all' | null>(n).fill(null);
  if (!cachedTempOverrides) cachedTempOverrides = new Float32Array(n).fill(NaN);
  if (!cachedManualForest) cachedManualForest = new Uint8Array(n);
  if (!cachedRealmOverrides) cachedRealmOverrides = new Array<string | null | undefined>(n).fill(undefined);
  if (!cachedCountyOverrides) cachedCountyOverrides = new Array<string | null | undefined>(n).fill(undefined);

  return {
    paintBuffer: new Float32Array(cachedPaintBuffer),
    biomeOverrides: [...cachedBiomeOverrides],
    reliefOverrides: [...cachedReliefOverrides],
    tempOverrides: new Float32Array(cachedTempOverrides),
    manualForest: new Uint8Array(cachedManualForest),
    terrainEnv: {
      seaLevel: world.settings.terrainSim?.seaLevel ?? world.settings.seaLevel ?? 0.28,
      raininess: world.settings.terrainSim?.raininess ?? 0.65,
      windAngleDeg: world.settings.terrainSim?.windAngleDeg ?? 45,
      minRiverFlow: world.settings.terrainSim?.minRiverFlow ?? 7.5,
      climateTemplate: world.settings.climateTemplate,
    },
    realmOverrides: [...cachedRealmOverrides],
    countyOverrides: [...cachedCountyOverrides],
    borderKindOverrides: world.borderKindOverrides ? { ...world.borderKindOverrides } : undefined,
    customBorders: world.customBorders ? world.customBorders.map((cb) => ({ ...cb, points: cb.points.map((p) => ({ ...p })) })) : undefined,
    cellStates: world.cells.map((c) => ({
      elevation: c.elevation,
      moisture: c.moisture,
      temperature: c.temperature,
      biome: c.biome,
      isCoast: c.isCoast,
      isRiver: c.isRiver,
      riverFlow: c.riverFlow,
      shadedRelief: c.shadedRelief,
      reliefType: c.reliefType,
      continentId: c.continentId,
      realmId: c.realmId,
      countyId: c.countyId,
      isManualForest: c.isManualForest,
    })),
    countyStates: world.counties.map((ct) => ({
      id: ct.id,
      realmId: ct.realmId,
      cellIndices: [...ct.cellIndices],
    })),
    provinceStates: world.provinces?.map((p) => ({
      id: p.id,
      realmId: p.realmId,
      cellIndices: p.cellIndices ? [...p.cellIndices] : undefined,
    })),
  };
}

export function restoreBrushSnapshot(world: WorldState, snap: BrushSnapshot): WorldState {
  if (!cachedMesh || !cachedNoise) return world;
  const n = cachedMesh.numRegions;
  cachedPaintBuffer = new Float32Array(snap.paintBuffer);
  cachedBiomeOverrides = [...snap.biomeOverrides];
  cachedReliefOverrides = [...snap.reliefOverrides];
  cachedTempOverrides = new Float32Array(snap.tempOverrides);
  cachedManualForest = snap.manualForest ? new Uint8Array(snap.manualForest) : new Uint8Array(n);
  cachedRealmOverrides = snap.realmOverrides
    ? [...snap.realmOverrides]
    : new Array<string | null | undefined>(n).fill(undefined);
  cachedCountyOverrides = snap.countyOverrides
    ? [...snap.countyOverrides]
    : new Array<string | null | undefined>(n).fill(undefined);

  const envSeaLevel = snap.terrainEnv?.seaLevel ?? world.settings.terrainSim.seaLevel;
  const envRaininess = snap.terrainEnv?.raininess ?? world.settings.terrainSim.raininess;
  const envWind = snap.terrainEnv?.windAngleDeg ?? world.settings.terrainSim.windAngleDeg;
  const envMinFlow = snap.terrainEnv?.minRiverFlow ?? world.settings.terrainSim.minRiverFlow;
  const envClimate = snap.terrainEnv?.climateTemplate ?? world.settings.climateTemplate ?? 'Temperate Hearth';

  const sim = runTerrainSimulation(
    cachedMesh,
    cachedNoise,
    world.settings.template,
    cachedPaintBuffer,
    {
      windAngleDeg: envWind,
      raininess: envRaininess,
      seaLevel: envSeaLevel,
      minRiverFlow: envMinFlow,
      continentCount: world.settings.continentCount || 2,
      continentConfigs: world.settings.continentConfigs,
      climateTemplate: envClimate,
      seed: world.settings.seed,
      biomeOverrides: cachedBiomeOverrides,
      reliefOverrides: cachedReliefOverrides,
      tempOverrides: cachedTempOverrides,
      customBaseHeights: cachedCustomBaseHeights || undefined,
    }
  );

  const nextCells = world.cells.map((cell, r) => {
    const cs = snap.cellStates[r];
    if (!cs) return cell;
    if (r < n) {
      sim.biomes[r] = cs.biome;
      sim.elevation[r] = cs.elevation;
      sim.temperature[r] = cs.temperature;
      sim.rainfall[r] = cs.moisture;
      sim.isCoast[r] = cs.isCoast;
      sim.isRiver[r] = cs.isRiver;
      sim.reliefType[r] =
        cs.reliefType === 'mountain' ||
        cs.reliefType === 'hill' ||
        cs.reliefType === 'forest' ||
        cs.reliefType === 'tree' ||
        cs.reliefType === 'swamp'
          ? cs.reliefType
          : null;
    }
    return {
      ...cell,
      elevation: cs.elevation,
      moisture: cs.moisture,
      temperature: cs.temperature,
      biome: cs.biome,
      isCoast: cs.isCoast,
      isRiver: cs.isRiver,
      riverFlow: cs.riverFlow,
      shadedRelief: cs.shadedRelief,
      reliefType: cs.reliefType,
      continentId: cs.continentId,
      realmId: cs.realmId,
      countyId: cs.countyId,
      isManualForest: cs.isManualForest,
    };
  });

  const countyMap = new Map(snap.countyStates.map((cs) => [cs.id, cs]));
  const nextCounties = world.counties.map((ct) => {
    const cs = countyMap.get(ct.id);
    return cs ? { ...ct, realmId: cs.realmId, cellIndices: [...cs.cellIndices] } : ct;
  });

  const provMap = snap.provinceStates ? new Map(snap.provinceStates.map((ps) => [ps.id, ps])) : null;
  const nextProvinces =
    world.provinces && provMap
      ? world.provinces.map((p) => {
          const ps = provMap.get(p.id);
          return ps
            ? {
                ...p,
                realmId: ps.realmId,
                cellIndices: ps.cellIndices ? [...ps.cellIndices] : p.cellIndices,
              }
            : p;
        })
      : world.provinces;

  const seaLevel = envSeaLevel;
  const nextSettings = snap.terrainEnv
    ? {
        ...world.settings,
        seaLevel: envSeaLevel,
        climateTemplate: envClimate,
        terrainSim: {
          ...world.settings.terrainSim,
          seaLevel: envSeaLevel,
          raininess: envRaininess,
          windAngleDeg: envWind,
          minRiverFlow: envMinFlow,
        },
      }
    : world.settings;
  const continents = summarizeContinentsFromCells(nextCells, seaLevel, nextSettings);

  cachedSim = sim;
  return {
    ...world,
    settings: nextSettings,
    cells: nextCells,
    counties: nextCounties,
    provinces: nextProvinces,
    continents,
    borderKindOverrides: snap.borderKindOverrides ? { ...snap.borderKindOverrides } : world.borderKindOverrides,
    customBorders: snap.customBorders ? snap.customBorders.map((cb) => ({ ...cb, points: cb.points.map((p) => ({ ...p })) })) : world.customBorders,
    sim,
    mesh: cachedMesh,
    paintRevision: (world.paintRevision || 0) + 1,
    territoryRevision: (world.territoryRevision || 0) + 1,
  };
}

export function resetAllBrushEdits(world: WorldState): WorldState {
  if (!cachedMesh || !cachedNoise) return world;
  resetPaintBuffer();
  const sim = runTerrainSimulation(
    cachedMesh,
    cachedNoise,
    world.settings.template,
    cachedPaintBuffer!,
    {
      windAngleDeg: world.settings.terrainSim.windAngleDeg,
      raininess: world.settings.terrainSim.raininess,
      seaLevel: world.settings.terrainSim.seaLevel,
      minRiverFlow: world.settings.terrainSim.minRiverFlow,
      continentCount: world.settings.continentCount || 2,
      continentConfigs: world.settings.continentConfigs,
      climateTemplate: world.settings.climateTemplate || 'Temperate Hearth',
      seed: world.settings.seed,
      customBaseHeights: cachedCustomBaseHeights || undefined,
    }
  );
  const nextCells = world.cells.map((c, r) => ({
    ...c,
    elevation: sim.elevation[r],
    moisture: sim.rainfall[r],
    temperature: sim.temperature[r],
    biome: sim.biomes[r],
    isCoast: sim.isCoast[r],
    isRiver: sim.isRiver[r],
    isLake: sim.isLake?.[r],
    isOcean: sim.isOcean?.[r],
    isEndorheicSea: sim.isEndorheicSea?.[r],
    lakeElevation: sim.lakeElevation?.[r],
    lakeDepth: sim.lakeDepth?.[r],
    riverFlow: Math.sqrt(sim.waterFlux[r]),
    shadedRelief: sim.shadedRelief[r],
    continentId: sim.continentIds[r] >= 0 ? sim.continentIds[r] : undefined,
    isManualForest: false,
    reliefType:
      sim.reliefType[r] ??
      (sim.elevation[r] >= 0.65
        ? 'mountain'
        : sim.elevation[r] >= 0.48
        ? 'hill'
        : sim.biomes[r].includes('Forest') || sim.biomes[r].includes('Taiga')
        ? 'forest'
        : null),
  }));
  const continents = summarizeContinentsFromCells(
    nextCells,
    world.settings.terrainSim.seaLevel,
    world.settings
  );
  cachedSim = sim;
  return {
    ...world,
    cells: nextCells,
    continents,
    sim,
    mesh: cachedMesh,
    paintRevision: (world.paintRevision || 0) + 1,
  };
}

export function resynthesizeWorldFromSculptedTerrain(world: WorldState): WorldState {
  if (!cachedMesh || !cachedPaintBuffer || !cachedNoise) return world;
  const sim = runTerrainSimulation(
    cachedMesh,
    cachedNoise,
    world.settings.template,
    cachedPaintBuffer,
    {
      windAngleDeg: world.settings.terrainSim.windAngleDeg,
      raininess: world.settings.terrainSim.raininess,
      seaLevel: world.settings.terrainSim.seaLevel,
      minRiverFlow: world.settings.terrainSim.minRiverFlow,
      continentCount: world.settings.continentCount || 2,
      continentConfigs: world.settings.continentConfigs,
      climateTemplate: world.settings.climateTemplate || 'Temperate Hearth',
      seed: world.settings.seed,
      biomeOverrides: cachedBiomeOverrides || undefined,
      reliefOverrides: cachedReliefOverrides || undefined,
      tempOverrides: cachedTempOverrides || undefined,
      customBaseHeights: cachedCustomBaseHeights || undefined,
    }
  );
  cachedSim = sim;
  const prng = new PRNG(world.settings.seed);
  const rebuilt = compileWorldState(cachedMesh, sim, world.settings, prng);

  const customRoutes = (world.tradeNetwork?.routes || []).filter((r) => r.isCustom);
  const customRouteIds = new Set(customRoutes.map((r) => r.id));
  const customCaravans = (world.tradeNetwork?.caravans || []).filter((c) => customRouteIds.has(c.routeId));
  const mergedTradeNetwork =
    customRoutes.length > 0 && rebuilt.tradeNetwork
      ? {
          ...rebuilt.tradeNetwork,
          routes: [
            ...rebuilt.tradeNetwork.routes.filter((r) => !customRouteIds.has(r.id)),
            ...customRoutes,
          ],
          caravans: [...(rebuilt.tradeNetwork.caravans || []), ...customCaravans],
        }
      : rebuilt.tradeNetwork;

  return {
    ...rebuilt,
    appMode: world.appMode || 'game',
    builderBaselineArchive: world.builderBaselineArchive,
    customRivers: world.customRivers ? [...world.customRivers] : [],
    mapPins: world.mapPins ? [...world.mapPins] : [],
    customBorders: world.customBorders ? [...world.customBorders] : [],
    borderKindOverrides: world.borderKindOverrides ? { ...world.borderKindOverrides } : undefined,
    tradeNetwork: mergedTradeNetwork,
    paintRevision: (world.paintRevision || 0) + 1,
    territoryRevision: (world.territoryRevision || 0) + 1,
    burgRevision: (world.burgRevision || 0) + 1,
  };
}

export function resimulateWorldEnvironment(
  world: WorldState,
  patch: {
    seaLevel?: number;
    raininess?: number;
    windAngleDeg?: number;
    minRiverFlow?: number;
    climateTemplate?: ClimateTemplate;
  }
): WorldState {
  let working = world;
  if (!cachedMesh || !cachedPaintBuffer || !cachedNoise) {
    working = rehydrateMeshAndSim(world);
  }
  if (!cachedMesh || !cachedPaintBuffer || !cachedNoise) return working;

  const nextSeaLevel = patch.seaLevel ?? working.settings.terrainSim?.seaLevel ?? working.settings.seaLevel ?? 0.28;
  const nextRaininess = patch.raininess ?? working.settings.terrainSim?.raininess ?? 0.65;
  const nextWindAngleDeg = patch.windAngleDeg ?? working.settings.terrainSim?.windAngleDeg ?? 45;
  const nextMinRiverFlow = patch.minRiverFlow ?? working.settings.terrainSim?.minRiverFlow ?? 7.5;
  const nextClimate = patch.climateTemplate ?? working.settings.climateTemplate ?? 'Temperate Hearth';

  const nextSettings: WorldSettings = {
    ...working.settings,
    seaLevel: nextSeaLevel,
    climateTemplate: nextClimate,
    terrainSim: {
      ...working.settings.terrainSim,
      seaLevel: nextSeaLevel,
      raininess: nextRaininess,
      windAngleDeg: nextWindAngleDeg,
      minRiverFlow: nextMinRiverFlow,
    },
  };

  const sim = runTerrainSimulation(
    cachedMesh,
    cachedNoise,
    nextSettings.template,
    cachedPaintBuffer,
    {
      windAngleDeg: nextWindAngleDeg,
      raininess: nextRaininess,
      seaLevel: nextSeaLevel,
      minRiverFlow: nextMinRiverFlow,
      continentCount: nextSettings.continentCount || 2,
      continentConfigs: nextSettings.continentConfigs,
      climateTemplate: nextClimate,
      seed: nextSettings.seed,
      biomeOverrides: cachedBiomeOverrides || undefined,
      reliefOverrides: cachedReliefOverrides || undefined,
      tempOverrides: cachedTempOverrides || undefined,
      customBaseHeights: cachedCustomBaseHeights || undefined,
    }
  );
  cachedSim = sim;

  const nextCells = working.cells.map((cell, idx) => {
    const r = cell.index ?? idx;
    if (r >= cachedMesh!.numRegions) return cell;
    const elev = sim.elevation[r];
    const isLand = elev >= nextSeaLevel;
    return {
      ...cell,
      elevation: elev,
      moisture: sim.rainfall[r],
      temperature: sim.temperature[r],
      biome: sim.biomes[r],
      isCoast: sim.isCoast[r],
      isRiver: sim.isRiver[r],
      isLake: sim.isLake?.[r],
      isOcean: sim.isOcean?.[r],
      isEndorheicSea: sim.isEndorheicSea?.[r],
      lakeElevation: sim.lakeElevation?.[r],
      lakeDepth: sim.lakeDepth?.[r],
      riverFlow: Math.sqrt(sim.waterFlux[r]),
      shadedRelief: sim.shadedRelief[r],
      continentId: isLand && sim.continentIds[r] >= 0 ? sim.continentIds[r] : undefined,
      realmId: isLand ? cell.realmId : undefined,
      countyId: isLand ? cell.countyId : undefined,
      reliefType: sim.isLake?.[r]
        ? null
        : sim.reliefType[r] ??
          (elev >= 0.65
            ? 'mountain'
            : elev >= 0.48
            ? 'hill'
            : sim.biomes[r].includes('Forest') || sim.biomes[r].includes('Taiga')
            ? 'forest'
            : null),
    };
  });

  OceanCurrentsEngine.applyOceanicCurrents(
    nextCells,
    1000,
    700,
    nextSeaLevel,
    nextClimate
  );
  for (let r = 0; r < nextCells.length; r++) {
    if (r >= cachedMesh!.numRegions) break;
    if (cachedBiomeOverrides?.[r] || (cachedTempOverrides && !Number.isNaN(cachedTempOverrides[r]))) {
      continue;
    }
    sim.temperature[r] = nextCells[r].temperature;
    sim.rainfall[r] = nextCells[r].moisture;
    sim.biomes[r] = nextCells[r].biome;
    if (nextCells[r].elevation < 0.48 && (nextCells[r].biome.includes('Forest') || nextCells[r].biome.includes('Taiga'))) {
      nextCells[r].reliefType = 'forest';
      sim.reliefType[r] = 'forest';
    } else if (nextCells[r].elevation < 0.48 && nextCells[r].biome.includes('Wetland')) {
      nextCells[r].reliefType = 'swamp';
      sim.reliefType[r] = 'swamp';
    }
  }

  const continents = summarizeContinentsFromCells(nextCells, nextSeaLevel, nextSettings);
  const syncedBurgs = syncUnlockedBurgsToGeography(working.burgs, nextCells, nextSettings.seed);

  return {
    ...working,
    settings: nextSettings,
    cells: nextCells,
    continents,
    burgs: syncedBurgs,
    sim,
    mesh: cachedMesh,
    paintRevision: (working.paintRevision || 0) + 1,
    territoryRevision: (working.territoryRevision || 0) + 1,
    burgRevision: (working.burgRevision || 0) + 1,
  };
}

function computeBrushFalloff(dist: number, radius: number, shape: BrushFalloff): number {
  const t = Math.max(0, Math.min(1, 1 - dist / Math.max(1, radius)));
  if (shape === 'soft') return t * t;
  if (shape === 'hard') return dist <= radius * 0.72 ? 1.0 : Math.min(1, t / 0.28);
  return t;
}

/**
 * Interactively paints terrain, climate/biomes, or political/county borders onto the map
 * with real-time hydrology, coastlines, hillshading, and territory synchronization.
 */
export function paintOnWorld(
  world: WorldState,
  worldX: number,
  worldY: number,
  radius: number,
  strength: number,
  mode: PaintBrushMode,
  options?: BrushPaintOptions
): WorldState {
  if (!cachedMesh || !cachedPaintBuffer || !cachedNoise || mode === 'inspect') return world;

  const { numRegions, r_x, r_y, r_neighbors } = cachedMesh;
  const seaLevel = world.settings.terrainSim.seaLevel;
  const falloffShape: BrushFalloff = options?.falloff || world.settings.terrainSim.brushFalloff || 'medium';

  if (!cachedBiomeOverrides) cachedBiomeOverrides = new Array<BiomeType | null>(numRegions).fill(null);
  if (!cachedReliefOverrides) cachedReliefOverrides = new Array<ReliefType | 'clear' | 'clear_all' | null>(numRegions).fill(null);
  if (!cachedTempOverrides) cachedTempOverrides = new Float32Array(numRegions).fill(NaN);
  if (!cachedManualForest) cachedManualForest = new Uint8Array(numRegions);

  const isTerrainMode =
    mode === 'mountain' ||
    mode === 'valley' ||
    mode === 'plateau' ||
    mode === 'smooth' ||
    mode === 'ocean';

  if (isTerrainMode) {
    let targetElev = 0.45;
    if (mode === 'plateau') {
      let bestDist = Infinity;
      for (let r = 0; r < numRegions; r++) {
        const d = Math.hypot(r_x[r] - worldX, r_y[r] - worldY);
        if (d < bestDist) {
          bestDist = d;
          targetElev = world.cells[r]?.elevation ?? 0.45;
        }
      }
      if (targetElev < seaLevel) {
        targetElev = Math.min(0.55, seaLevel + 0.08);
      }
    }

    // Pre-read current elevations for smooth/plateau consistency across brush region
    const prevElevs = new Float32Array(numRegions);
    for (let r = 0; r < numRegions; r++) {
      prevElevs[r] = world.cells[r]?.elevation ?? cachedSim?.elevation[r] ?? 0.2;
    }

    let touched = false;
    for (let r = 0; r < numRegions; r++) {
      const d = Math.hypot(r_x[r] - worldX, r_y[r] - worldY);
      if (d >= radius) continue;
      touched = true;
      const falloff = computeBrushFalloff(d, radius, falloffShape);

      if (mode === 'mountain') {
        cachedPaintBuffer[r] = Math.min(0.85, cachedPaintBuffer[r] + strength * 0.14 * falloff);
        if (cachedReliefOverrides[r] === 'clear_all') cachedReliefOverrides[r] = null;
      } else if (mode === 'valley') {
        cachedPaintBuffer[r] = Math.max(-0.75, cachedPaintBuffer[r] - strength * 0.14 * falloff);
      } else if (mode === 'plateau') {
        const diff = targetElev - prevElevs[r];
        cachedPaintBuffer[r] = Math.max(
          -0.75,
          Math.min(0.85, cachedPaintBuffer[r] + diff * Math.min(1, strength * 0.65 * falloff))
        );
      } else if (mode === 'smooth') {
        const nbrs = r_neighbors[r];
        let sum = prevElevs[r];
        for (const n of nbrs) {
          sum += prevElevs[n];
        }
        const avgElev = sum / (nbrs.length + 1);
        const diff = avgElev - prevElevs[r];
        cachedPaintBuffer[r] = Math.max(
          -0.75,
          Math.min(0.85, cachedPaintBuffer[r] + diff * Math.min(1, strength * 0.78 * falloff))
        );
      } else if (mode === 'ocean') {
        const targetOceanElev = Math.max(0.02, seaLevel - 0.18);
        const diff = targetOceanElev - prevElevs[r];
        if (diff < 0) {
          cachedPaintBuffer[r] = Math.max(
            -0.85,
            cachedPaintBuffer[r] + diff * Math.min(1, strength * 0.85 * falloff)
          );
        }
        if (falloff > 0.35) {
          cachedBiomeOverrides[r] = null;
          cachedReliefOverrides[r] = null;
          cachedTempOverrides[r] = NaN;
          cachedManualForest[r] = 0;
        }
      }
    }

    if (!touched) return world;

    const sim = runTerrainSimulation(
      cachedMesh,
      cachedNoise,
      world.settings.template,
      cachedPaintBuffer,
      {
        windAngleDeg: world.settings.terrainSim.windAngleDeg,
        raininess: world.settings.terrainSim.raininess,
        seaLevel,
        minRiverFlow: world.settings.terrainSim.minRiverFlow,
        continentCount: world.settings.continentCount || 2,
        continentConfigs: world.settings.continentConfigs,
        climateTemplate: world.settings.climateTemplate || 'Temperate Hearth',
        seed: world.settings.seed,
        biomeOverrides: cachedBiomeOverrides,
        reliefOverrides: cachedReliefOverrides,
        tempOverrides: cachedTempOverrides,
        customBaseHeights: cachedCustomBaseHeights || undefined,
      }
    );

    const nextCells = world.cells.map((cell, r) => {
      const aboveSea = sim.elevation[r] >= seaLevel;
      if (!aboveSea) cachedManualForest![r] = 0;
      return {
        ...cell,
        elevation: sim.elevation[r],
        moisture: sim.rainfall[r],
        temperature: sim.temperature[r],
        biome: sim.biomes[r],
        isCoast: sim.isCoast[r],
        isRiver: sim.isRiver[r],
        isLake: sim.isLake?.[r],
        isOcean: sim.isOcean?.[r],
        isEndorheicSea: sim.isEndorheicSea?.[r],
        lakeElevation: sim.lakeElevation?.[r],
        lakeDepth: sim.lakeDepth?.[r],
        riverFlow: Math.sqrt(sim.waterFlux[r]),
        shadedRelief: sim.shadedRelief[r],
        continentId: aboveSea && sim.continentIds[r] >= 0 ? sim.continentIds[r] : undefined,
        realmId: aboveSea ? cell.realmId : undefined,
        countyId: aboveSea ? cell.countyId : undefined,
        isManualForest: aboveSea && Boolean(cachedManualForest![r]),
        reliefType:
          cachedReliefOverrides?.[r] === 'clear_all'
            ? null
            : sim.reliefType && sim.reliefType[r]
            ? sim.reliefType[r]
            : sim.elevation[r] >= 0.65
            ? 'mountain'
            : sim.elevation[r] >= 0.48
            ? 'hill'
            : sim.biomes[r].includes('Forest') || sim.biomes[r].includes('Taiga')
            ? 'forest'
            : sim.biomes[r].includes('Wetland')
            ? 'swamp'
            : null,
      };
    });

    const continents = summarizeContinentsFromCells(nextCells, seaLevel, world.settings);
    const resyncedBurgs = syncUnlockedBurgsToGeography(world.burgs, nextCells, world.settings.seed);

    cachedSim = sim;
    return {
      ...world,
      cells: nextCells,
      burgs: resyncedBurgs,
      continents,
      waterBodies: undefined,
      sim,
      mesh: cachedMesh,
      paintRevision: (world.paintRevision || 0) + 1,
    };
  }

  // Dedicated Cartographic Relief Painting Modes (Hills, Solitary Trees, Clear Relief)
  if (mode === 'hill' || mode === 'tree' || mode === 'clear_relief') {
    const sim = cachedSim || (world.sim as TerrainSimulationResult | undefined);
    let changed = false;
    const nextCells = [...world.cells];

    for (let r = 0; r < numRegions; r++) {
      const d = Math.hypot(r_x[r] - worldX, r_y[r] - worldY);
      if (d >= radius) continue;
      const cell = nextCells[r];
      if (!cell || cell.elevation < seaLevel) continue;
      const falloff = computeBrushFalloff(d, radius, falloffShape);
      if (falloff < 0.08 && strength < 0.85) continue;

      changed = true;
      let nextRelief: WorldCell['reliefType'] = cell.reliefType ?? null;
      let nextManualForest = Boolean(cell.isManualForest);

      if (mode === 'hill') {
        nextRelief = 'hill';
        nextManualForest = false;
        cachedReliefOverrides[r] = 'hill';
        cachedManualForest[r] = 0;
      } else if (mode === 'tree') {
        nextRelief = 'tree';
        nextManualForest = true;
        cachedReliefOverrides[r] = 'tree';
        cachedManualForest[r] = 1;
      } else if (mode === 'clear_relief') {
        nextRelief = null;
        nextManualForest = false;
        cachedReliefOverrides[r] = 'clear_all';
        cachedManualForest[r] = 0;
      }

      if (sim) {
        sim.reliefType[r] =
          nextRelief === 'mountain' ||
          nextRelief === 'hill' ||
          nextRelief === 'forest' ||
          nextRelief === 'tree' ||
          nextRelief === 'swamp'
            ? nextRelief
            : null;
      }

      nextCells[r] = {
        ...cell,
        reliefType: nextRelief,
        isManualForest: nextManualForest,
      };
    }

    if (!changed) return world;
    return {
      ...world,
      cells: nextCells,
      sim: sim || world.sim,
      mesh: cachedMesh,
      paintRevision: (world.paintRevision || 0) + 1,
    };
  }

  // Biome & Climate Painting Modes
  if (
    mode === 'forest' ||
    mode === 'desert' ||
    mode === 'snow' ||
    mode === 'swamp' ||
    mode === 'clear_biome'
  ) {
    const sim = cachedSim || (world.sim as TerrainSimulationResult | undefined);
    let changed = false;
    const nextCells = [...world.cells];

    for (let r = 0; r < numRegions; r++) {
      const d = Math.hypot(r_x[r] - worldX, r_y[r] - worldY);
      if (d >= radius) continue;
      const cell = nextCells[r];
      if (!cell || cell.elevation < seaLevel) continue;
      const falloff = computeBrushFalloff(d, radius, falloffShape);
      if (falloff < 0.12 && strength < 0.85) continue;

      changed = true;
      let nextBiome: BiomeType = cell.biome;
      let nextRelief: WorldCell['reliefType'] = cell.reliefType ?? null;
      let nextTemp = cell.temperature;
      let nextMoist = cell.moisture;
      let nextManualForest = Boolean(cell.isManualForest);

      if (mode === 'forest') {
        nextBiome =
          cell.temperature > 0.72
            ? 'Tropical Rainforest'
            : cell.temperature < 0.30
            ? 'Boreal Taiga'
            : 'Temperate Forest';
        nextRelief = cell.elevation >= 0.65 ? 'mountain' : 'forest';
        nextMoist = Math.min(1, Math.max(cell.moisture, 0.58));
        nextManualForest = true;
        cachedBiomeOverrides[r] = nextBiome;
        cachedReliefOverrides[r] = nextRelief;
        cachedTempOverrides[r] = NaN;
        cachedManualForest[r] = 1;
      } else if (mode === 'desert') {
        nextBiome = 'Scorched Desert';
        nextTemp = Math.max(cell.temperature, 0.58);
        nextRelief = cell.elevation >= 0.65 ? 'mountain' : cell.elevation >= 0.50 ? 'hill' : null;
        nextMoist = Math.min(cell.moisture, 0.14);
        nextManualForest = false;
        cachedBiomeOverrides[r] = nextBiome;
        cachedReliefOverrides[r] = nextRelief || 'clear';
        cachedTempOverrides[r] = nextTemp;
        cachedManualForest[r] = 0;
      } else if (mode === 'snow') {
        nextBiome = 'Glacial Tundra';
        nextTemp = Math.min(0.14, cell.temperature * 0.45);
        nextRelief = cell.elevation >= 0.65 ? 'mountain' : cell.elevation >= 0.48 ? 'hill' : null;
        nextManualForest = false;
        cachedBiomeOverrides[r] = nextBiome;
        cachedReliefOverrides[r] = nextRelief || 'clear';
        cachedTempOverrides[r] = nextTemp;
        cachedManualForest[r] = 0;
      } else if (mode === 'swamp') {
        nextBiome = 'Misty Wetland';
        nextRelief = cell.elevation >= 0.65 ? 'mountain' : 'swamp';
        nextMoist = Math.min(1, Math.max(cell.moisture, 0.76));
        nextManualForest = false;
        cachedBiomeOverrides[r] = nextBiome;
        cachedReliefOverrides[r] = nextRelief;
        cachedTempOverrides[r] = NaN;
        cachedManualForest[r] = 0;
      } else if (mode === 'clear_biome') {
        nextManualForest = false;
        cachedBiomeOverrides[r] = null;
        cachedReliefOverrides[r] = null;
        cachedTempOverrides[r] = NaN;
        cachedManualForest[r] = 0;
      }

      if (sim && mode !== 'clear_biome') {
        sim.biomes[r] = nextBiome;
        sim.temperature[r] = nextTemp;
        sim.rainfall[r] = nextMoist;
        sim.reliefType[r] =
          nextRelief === 'mountain' ||
          nextRelief === 'hill' ||
          nextRelief === 'forest' ||
          nextRelief === 'tree' ||
          nextRelief === 'swamp'
            ? nextRelief
            : null;
      }

      nextCells[r] = {
        ...cell,
        biome: nextBiome,
        reliefType: nextRelief,
        temperature: nextTemp,
        moisture: nextMoist,
        isManualForest: nextManualForest,
      };
    }

    if (!changed) return world;

    if (mode === 'clear_biome') {
      const rebuiltSim = runTerrainSimulation(
        cachedMesh,
        cachedNoise,
        world.settings.template,
        cachedPaintBuffer,
        {
          windAngleDeg: world.settings.terrainSim.windAngleDeg,
          raininess: world.settings.terrainSim.raininess,
          seaLevel,
          minRiverFlow: world.settings.terrainSim.minRiverFlow,
          continentCount: world.settings.continentCount || 2,
          continentConfigs: world.settings.continentConfigs,
          climateTemplate: world.settings.climateTemplate || 'Temperate Hearth',
          seed: world.settings.seed,
          biomeOverrides: cachedBiomeOverrides,
          reliefOverrides: cachedReliefOverrides,
          tempOverrides: cachedTempOverrides,
          customBaseHeights: cachedCustomBaseHeights || undefined,
        }
      );
      cachedSim = rebuiltSim;
      for (let r = 0; r < numRegions; r++) {
        nextCells[r] = {
          ...nextCells[r],
          temperature: rebuiltSim.temperature[r],
          moisture: rebuiltSim.rainfall[r],
          biome: rebuiltSim.biomes[r],
          reliefType: rebuiltSim.reliefType[r],
          isManualForest: Boolean(cachedManualForest[r]),
        };
      }
      const resyncedBurgs = syncUnlockedBurgsToGeography(world.burgs, nextCells, world.settings.seed);
      return {
        ...world,
        cells: nextCells,
        burgs: resyncedBurgs,
        sim: rebuiltSim,
        mesh: cachedMesh,
        paintRevision: (world.paintRevision || 0) + 1,
      };
    }

    const resyncedBurgs = syncUnlockedBurgsToGeography(world.burgs, nextCells, world.settings.seed);
    return {
      ...world,
      cells: nextCells,
      burgs: resyncedBurgs,
      sim: sim || world.sim,
      mesh: cachedMesh,
      paintRevision: (world.paintRevision || 0) + 1,
    };
  }

  // Political (Interstate Realm), Inter-Duchy, & County Territorial Painting Modes
  if (mode === 'realm' || mode === 'duchy' || mode === 'county') {
    const targetRealmId = options?.targetRealmId ?? world.settings.terrainSim.targetRealmId ?? world.realms[0]?.id;
    const targetDuchyId = options?.targetDuchyId ?? world.settings.terrainSim.targetDuchyId;
    const targetCountyId = options?.targetCountyId ?? world.settings.terrainSim.targetCountyId ?? world.counties[0]?.id;

    const targetCounty =
      mode === 'county' ? world.counties.find((c) => c.id === targetCountyId) : undefined;
    if (mode === 'county' && !targetCounty) return world;

    const fallbackDuchyId =
      !targetDuchyId && targetCountyId
        ? world.counties.find((c) => c.id === targetCountyId)?.duchyId
        : undefined;
    const resolvedDuchyId = targetDuchyId || fallbackDuchyId;
    const duchyCounties =
      mode === 'duchy' && resolvedDuchyId
        ? world.counties.filter(
            (c) => c.duchyId === resolvedDuchyId || c.id === resolvedDuchyId
          )
        : [];
    if (mode === 'duchy' && duchyCounties.length === 0) return world;

    const resolvedRealmId =
      mode === 'county'
        ? targetCounty!.realmId
        : mode === 'duchy'
        ? duchyCounties[0].realmId
        : targetRealmId === '__unclaimed__'
        ? undefined
        : targetRealmId;

    const realmCounties =
      mode === 'duchy'
        ? duchyCounties
        : mode === 'realm' && resolvedRealmId
        ? world.counties.filter((c) => c.realmId === resolvedRealmId)
        : [];

    const countyCellSets = new Map<string, Set<number>>();
    for (const c of world.counties) {
      countyCellSets.set(c.id, new Set(c.cellIndices));
    }

    // Precompute county centroids for nearest county matching when painting realm or duchy borders
    const realmCountyCenters = realmCounties.map((rc) => {
      const capBurg = world.burgs.find((b) => b.id === rc.capitalBurgId);
      if (capBurg) return { id: rc.id, x: capBurg.x, y: capBurg.y };
      const pts = rc.cellIndices.map((idx) => world.cells[idx]).filter(Boolean);
      if (pts.length > 0) {
        return {
          id: rc.id,
          x: pts.reduce((s, p) => s + p.x, 0) / pts.length,
          y: pts.reduce((s, p) => s + p.y, 0) / pts.length,
        };
      }
      return { id: rc.id, x: 500, y: 350 };
    });

    const nextCells = [...world.cells];
    let changed = false;

    for (let r = 0; r < numRegions; r++) {
      const d = Math.hypot(r_x[r] - worldX, r_y[r] - worldY);
      if (d >= radius) continue;
      const cell = nextCells[r];
      if (!cell || cell.elevation < seaLevel) continue;

      let nextCountyId = cell.countyId;
      if (mode === 'county') {
        nextCountyId = targetCounty!.id;
      } else if (!resolvedRealmId) {
        nextCountyId = undefined;
      } else if (!cell.countyId || !realmCounties.some((rc) => rc.id === cell.countyId)) {
        // Pick nearest county inside target realm or duchy
        let bestId = realmCountyCenters[0]?.id;
        let bestD = Infinity;
        for (const rc of realmCountyCenters) {
          const dist = Math.hypot(rc.x - cell.x, rc.y - cell.y);
          if (dist < bestD) {
            bestD = dist;
            bestId = rc.id;
          }
        }
        nextCountyId = bestId;
      }

      if (cell.realmId === resolvedRealmId && cell.countyId === nextCountyId) continue;
      changed = true;

      if (cell.countyId && cell.countyId !== nextCountyId) {
        countyCellSets.get(cell.countyId)?.delete(r);
      }
      if (nextCountyId) {
        countyCellSets.get(nextCountyId)?.add(r);
      }

      if (!cachedRealmOverrides) cachedRealmOverrides = new Array<string | null | undefined>(numRegions).fill(undefined);
      if (!cachedCountyOverrides) cachedCountyOverrides = new Array<string | null | undefined>(numRegions).fill(undefined);
      cachedRealmOverrides[r] = resolvedRealmId ?? null;
      cachedCountyOverrides[r] = nextCountyId ?? null;

      nextCells[r] = {
        ...cell,
        realmId: resolvedRealmId,
        countyId: nextCountyId,
      };
    }

    if (!changed) return world;

    const nextCounties = world.counties.map((c) => {
      const set = countyCellSets.get(c.id);
      return set ? { ...c, cellIndices: Array.from(set) } : c;
    });

    const nextProvinces = world.provinces?.map((p) => {
      const set = countyCellSets.get(p.id);
      return set ? { ...p, cellIndices: Array.from(set) } : p;
    });

    return {
      ...world,
      cells: nextCells,
      counties: nextCounties,
      provinces: nextProvinces,
      paintRevision: (world.paintRevision || 0) + 1,
      territoryRevision: (world.territoryRevision || 0) + 1,
    };
  }

  // Faith / Religion Territorial Brush (converts counties under the brush; painting a realm capital adopts state faith)
  if (mode === 'religion') {
    const targetKey =
      options?.targetReligionId ?? world.settings.terrainSim.targetReligionId ?? world.religions?.[0]?.id;
    const targetReligion = (world.religions || []).find(
      (rel) => rel.id === targetKey || rel.name === targetKey
    );
    if (!targetReligion) return world;

    const touchedCountyIds = new Set<string>();
    const touchedBurgIds = new Set<string>();
    const nextCells = [...world.cells];
    let cellChanged = false;
    for (let r = 0; r < numRegions; r++) {
      const d = Math.hypot(r_x[r] - worldX, r_y[r] - worldY);
      if (d >= radius) continue;
      const cell = nextCells[r];
      if (!cell || cell.elevation < seaLevel) continue;
      if (cell.religionId !== targetReligion.id) {
        nextCells[r] = { ...cell, religionId: targetReligion.id, minorityReligionId: undefined };
        cellChanged = true;
      }
      if (cell.countyId) touchedCountyIds.add(cell.countyId);
      if (cell.burgId) touchedBurgIds.add(cell.burgId);
    }

    if (touchedCountyIds.size === 0 && !cellChanged) return world;

    const capitalCountyByRealm = new Map<string, string>();
    for (const realm of world.realms || []) {
      const capBurg = realm.capitalBurgId
        ? world.burgs.find((b) => b.id === realm.capitalBurgId)
        : undefined;
      if (capBurg?.countyId) capitalCountyByRealm.set(realm.id, capBurg.countyId);
    }

    let changed = cellChanged;
    const nextCounties = world.counties.map((c) => {
      if (!touchedCountyIds.has(c.id)) return c;
      if (c.religion === targetReligion.name && c.religionId === targetReligion.id) return c;
      changed = true;
      return { ...c, religion: targetReligion.name, religionId: targetReligion.id };
    });

    const nextBurgs = world.burgs.map((b) => {
      if (!touchedBurgIds.has(b.id) && !(b.cellIndex !== undefined && nextCells[b.cellIndex]?.religionId === targetReligion.id && touchedCountyIds.has(b.countyId))) {
        return b;
      }
      if (b.religionId === targetReligion.id) return b;
      changed = true;
      return { ...b, religionId: targetReligion.id };
    });

    const nextRealms = world.realms.map((r) => {
      const capCountyId = capitalCountyByRealm.get(r.id);
      if (!capCountyId || !touchedCountyIds.has(capCountyId)) return r;
      if (r.religion === targetReligion.name && r.religionId === targetReligion.id) return r;
      changed = true;
      return { ...r, religion: targetReligion.name, religionId: targetReligion.id };
    });

    if (!changed) return world;

    return {
      ...world,
      cells: nextCells,
      counties: nextCounties,
      burgs: nextBurgs,
      realms: nextRealms,
      paintRevision: (world.paintRevision || 0) + 1,
      territoryRevision: (world.territoryRevision || 0) + 1,
    };
  }

  // Border Edge Classification Brush (paint or erase border styles along cell frontiers)
  if (mode === 'draw_border' || mode === 'clear_border') {
    const nextOverrides: Record<string, BorderKind> = { ...(world.borderKindOverrides || {}) };
    let changed = false;
    const targetKind = options?.targetBorderKind ?? world.settings.terrainSim.targetBorderKind ?? 'march';

    for (let r = 0; r < numRegions; r++) {
      const d = Math.hypot(r_x[r] - worldX, r_y[r] - worldY);
      if (d >= radius) continue;
      const nbrs = r_neighbors[r] || [];
      for (const n of nbrs) {
        if (n <= r) continue;
        const c1 = world.cells[r];
        const c2 = world.cells[n];
        if (!c1 || !c2) continue;
        // Classify frontier edges between distinct counties/realms, or internal land boundaries
        const crossesBoundary =
          c1.realmId !== c2.realmId || c1.countyId !== c2.countyId;
        if (!crossesBoundary) continue;
        const edgeMidX = (c1.x + c2.x) * 0.5;
        const edgeMidY = (c1.y + c2.y) * 0.5;
        if (Math.hypot(edgeMidX - worldX, edgeMidY - worldY) > radius) continue;

        const pairKey = `${r}:${n}`;
        if (mode === 'clear_border') {
          if (nextOverrides[pairKey]) {
            delete nextOverrides[pairKey];
            changed = true;
          }
        } else if (nextOverrides[pairKey] !== targetKind) {
          nextOverrides[pairKey] = targetKind;
          changed = true;
        }
      }
    }

    // Also allow clear_border to erase nearby custom polyline borders
    let nextCustomBorders = world.customBorders;
    if (mode === 'clear_border' && world.customBorders && world.customBorders.length > 0) {
      const filtered = world.customBorders.filter(
        (cb) =>
          !cb.points.some(
            (pt) => Math.hypot(pt.x - worldX, pt.y - worldY) <= radius * 0.9
          )
      );
      if (filtered.length !== world.customBorders.length) {
        nextCustomBorders = filtered;
        changed = true;
      }
    }

    if (!changed) return world;
    return {
      ...world,
      borderKindOverrides: nextOverrides,
      customBorders: nextCustomBorders,
      paintRevision: (world.paintRevision || 0) + 1,
      territoryRevision: (world.territoryRevision || 0) + 1,
    };
  }

  return world;
}

let cachedSim: TerrainSimulationResult | null = null;

export function getCachedTerrainSim() {
  return { mesh: cachedMesh, sim: cachedSim };
}

function syncUnlockedBurgsToGeography(
  burgs: Burg[],
  cells: WorldCell[],
  seed: string
): Burg[] {
  return burgs.map((b) => {
    if (b.lockedFromAutoSim || b.cellIndex === undefined) return b;
    const cell = cells[b.cellIndex];
    if (!cell) return b;
    const prng = new PRNG(`${seed}_sync_${b.id}`);
    const site: Burg['settlementSite'] = cell.isCoast
      ? 'Estuary Harbor'
      : cell.isRiver
      ? 'River Confluence'
      : cell.reliefType === 'mountain' || cell.elevation >= 0.56
      ? 'Mountain Pass'
      : cell.moisture >= 0.6
      ? 'Fertile Basin'
      : 'Crossroads';
    const ctx = {
      biome: cell.biome,
      elevation: cell.elevation,
      temperature: cell.temperature,
      moisture: cell.moisture,
      isCoast: cell.isCoast,
      isRiver: cell.isRiver,
      reliefType: cell.reliefType,
    };
    const nextExports = deriveRealisticBurgExports(b.type, site, ctx, prng);
    const nextImports = deriveRealisticBurgImports(nextExports, ctx, b.type);
    return {
      ...b,
      settlementSite: site,
      exports: nextExports,
      imports: nextImports,
      tradeGood: canonicalizeTradeGood(nextExports[0] || b.tradeGood),
    };
  });
}

function deriveBurgExports(burgType: Burg['type'], site: string, cell: WorldCell, prng: PRNG): string[] {
  return deriveRealisticBurgExports(
    burgType,
    site,
    {
      biome: cell.biome,
      elevation: cell.elevation,
      temperature: cell.temperature,
      moisture: cell.moisture,
      isCoast: cell.isCoast,
      isRiver: cell.isRiver,
      reliefType: cell.reliefType,
    },
    prng
  );
}

function deriveBurgImports(exports: string[], cell?: WorldCell, burgType: Burg['type'] = 'Market Town'): string[] {
  return deriveRealisticBurgImports(
    exports,
    {
      biome: cell?.biome,
      elevation: cell?.elevation ?? 0.35,
      temperature: cell?.temperature ?? 0.5,
      moisture: cell?.moisture ?? 0.5,
      isCoast: cell?.isCoast,
      isRiver: cell?.isRiver,
      reliefType: cell?.reliefType,
    },
    burgType
  );
}

function deriveBurgGarrison(burgType: Burg['type'], pop: number): number {
  const safePop = Math.max(200, pop);
  if (burgType === 'Border Fortress') return Math.max(60, Math.round(safePop * 0.026));
  if (burgType === 'Capital Citadel') return Math.max(80, Math.round(safePop * 0.020));
  if (burgType === 'Royal Metropolis') return Math.max(50, Math.round(safePop * 0.015));
  if (burgType === 'Trade Port') return Math.max(40, Math.round(safePop * 0.014));
  if (burgType === 'Market Town') return Math.max(30, Math.round(safePop * 0.012));
  return Math.max(20, Math.round(safePop * 0.010));
}

// Declarative Interface for Courtiers
interface CourtBlueprint {
  role: CourtRole;
  titleGen: (isMale: boolean, realmName: string) => string;
  domain?: 'diplomacy' | 'martial' | 'stewardship' | 'intrigue' | 'learning';
  ageRange: [number, number];
  maleChance?: number;
  useRoyalHouse?: boolean;
  customHouseName?: string;
  customMotto?: string;
  statusTrait?: string;
  tier?: TitleTier;
  setup?: (
    courtier: Character,
    ctx: {
      monarch: Character;
      heir: Character;
      consort: Character;
      marshal?: Character;
      steward?: Character;
      inquisitor?: Character;
      prng: PRNG;
    }
  ) => void;
}

function compileWorldState(
  mesh: VoronoiDualMesh,
  sim: TerrainSimulationResult,
  settings: WorldSettings,
  prng: PRNG
): WorldState {
  const { numRegions, r_x, r_y, r_polygon, r_neighbors } = mesh;
  const WIDTH = 1000;
  const HEIGHT = 700;

  // 1. Cells
  const cells: WorldCell[] = [];
  for (let r = 0; r < numRegions; r++) {
      const reliefType =
        sim.reliefType && sim.reliefType[r]
          ? sim.reliefType[r]
          : sim.elevation[r] >= 0.65
          ? 'mountain'
          : sim.elevation[r] >= 0.48
          ? 'hill'
          : sim.biomes[r].includes('Forest') || sim.biomes[r].includes('Taiga')
          ? 'forest'
          : null;

    const continentId = sim.continentIds ? sim.continentIds[r] : (sim.elevation[r] >= settings.terrainSim.seaLevel ? 0 : -1);

    cells.push({
      index: r,
      x: r_x[r],
      y: r_y[r],
      polygon: r_polygon[r],
      elevation: sim.elevation[r],
      temperature: sim.temperature[r],
      moisture: sim.rainfall[r],
      biome: sim.biomes[r],
      continentId: continentId >= 0 ? continentId : undefined,
      isCoast: sim.isCoast[r],
      isRiver: sim.isRiver[r],
      isLake: sim.isLake?.[r],
      isOcean: sim.isOcean?.[r],
      isEndorheicSea: sim.isEndorheicSea?.[r],
      lakeElevation: sim.lakeElevation?.[r],
      lakeDepth: sim.lakeDepth?.[r],
      riverFlow: Math.sqrt(sim.waterFlux[r]),
      reliefType,
      shadedRelief: sim.shadedRelief[r],
    });
  }

  // Summarize detected continents for continent-by-continent configuration
  const continentBuckets = new Map<number, { count: number; sumX: number; sumY: number }>();
  for (const cell of cells) {
    if (cell.elevation < settings.terrainSim.seaLevel || cell.continentId === undefined) continue;
    const b = continentBuckets.get(cell.continentId) || { count: 0, sumX: 0, sumY: 0 };
    b.count++;
    b.sumX += cell.x;
    b.sumY += cell.y;
    continentBuckets.set(cell.continentId, b);
  }
  const continents = Array.from(continentBuckets.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([id, stats]) => {
      const cx = stats.sumX / Math.max(1, stats.count);
      const cy = stats.sumY / Math.max(1, stats.count);
      const ns = cy < HEIGHT * 0.38 ? 'Northern' : cy > HEIGHT * 0.62 ? 'Southern' : '';
      const ew = cx < WIDTH * 0.38 ? 'Western' : cx > WIDTH * 0.62 ? 'Eastern' : 'Central';
      const dir = [ns, ew].filter(Boolean).join(' ') || `Continent ${id + 1}`;
      return {
        id,
        name: settings.continentConfigs?.[id]?.name || `${dir} Continent`,
        cellCount: stats.count,
        centerX: Math.round(cx),
        centerY: Math.round(cy),
      };
    });

  // 1b. Ocean currents (calibrated to active seaLevel & climateTemplate, synced back to sim)
  OceanCurrentsEngine.applyOceanicCurrents(
    cells,
    1000,
    700,
    settings.terrainSim.seaLevel,
    settings.climateTemplate || 'Temperate Hearth'
  );
  for (let r = 0; r < numRegions; r++) {
    sim.temperature[r] = cells[r].temperature;
    sim.rainfall[r] = cells[r].moisture;
    sim.biomes[r] = cells[r].biome;
    if (cells[r].elevation < 0.48 && (cells[r].biome.includes('Forest') || cells[r].biome.includes('Taiga'))) {
      cells[r].reliefType = 'forest';
      sim.reliefType[r] = 'forest';
    } else if (cells[r].elevation < 0.48 && cells[r].biome.includes('Wetland')) {
      cells[r].reliefType = 'swamp';
      sim.reliefType[r] = 'swamp';
    }
  }

  // 2. Procedural Medieval Cultures & Religions (unique per seed & terrain, honoring modded entries)
  const activeCulturePool = getActiveCulturePresets();
  const worldAffinities = detectTerrainAffinities(cells, settings.terrainSim.seaLevel);
  const desiredCultureCount = Math.max(
    6,
    Math.min(16, settings.cultureCount || Math.min(14, Math.max(7, Math.ceil((settings.realmCount || 10) * 0.9))))
  );
  const cultures: Culture[] = synthesizeProceduralCultureBatch(
    desiredCultureCount,
    () => prng.next(),
    worldAffinities,
    getModdedCustomCultures()
  );

  const desiredReligionCount = Math.max(4, Math.min(7, Math.max(4, Math.ceil((settings.realmCount || 10) * 0.7))));
  const religions: Religion[] = synthesizeProceduralReligionBatch(
    desiredReligionCount,
    () => prng.next(),
    worldAffinities,
    cultures,
    getModdedCustomReligions()
  );

// ========================================================================
  // 3. SOVEREIGN REALMS (Capitals at Geographic Bottlenecks & Intersections)
  // ========================================================================
  // Score every cell on the map based on its natural trade/traffic potential
  const scoredCells: { cell: WorldCell; score: number }[] = [];
  for (let r = 0; r < numRegions; r++) {
    const site = evaluateSettlementSite(r, mesh, sim, settings.terrainSim.seaLevel);
    if (site) {
      scoredCells.push({ cell: cells[r], score: site.score });
    }
  }
  scoredCells.sort((a, b) => b.score - a.score);

  const pickCapitalsFromPool = (
    pool: { cell: WorldCell; score: number }[],
    targetCount: number,
    existingSeeds: WorldCell[]
  ): WorldCell[] => {
    const picked: WorldCell[] = [];
    for (const minDist of [140, 115, 95, 75, 55, 35, 18, 0]) {
      for (const cand of pool) {
        if (picked.length >= targetCount) break;
        if (existingSeeds.some((s) => s.index === cand.cell.index) || picked.some((s) => s.index === cand.cell.index)) {
          continue;
        }
        const tooClose = [...existingSeeds, ...picked].some(
          (seed) => Math.hypot(seed.x - cand.cell.x, seed.y - cand.cell.y) < minDist
        );
        if (!tooClose) {
          picked.push(cand.cell);
        }
      }
      if (picked.length >= targetCount) break;
    }
    return picked;
  };

  interface SeedSpec {
    cell: WorldCell;
    continentId?: number;
    duchies: number;
    counties: number;
  }

  const seedSpecs: SeedSpec[] = [];
  const defaultDuchies = Math.max(0, settings.duchiesPerRealm ?? 2);
  const defaultCounties = Math.max(1, settings.countiesPerRealm ?? 10);
  const usePerContinent = Boolean(settings.perContinentMode && settings.continentConfigs && settings.continentConfigs.length > 0 && continents.length > 0);

  if (usePerContinent) {
    for (const cont of continents) {
      const cfg = settings.continentConfigs?.[cont.id];
      const targetR = Math.max(0, Math.min(24, cfg?.realmCount ?? 2));
      if (targetR === 0) continue;
      const contPool = scoredCells.filter((sc) => sc.cell.continentId === cont.id);
      const picked = pickCapitalsFromPool(
        contPool,
        targetR,
        seedSpecs.map((s) => s.cell)
      );
      for (const cell of picked) {
        seedSpecs.push({
          cell,
          continentId: cont.id,
          duchies: Math.max(0, cfg?.duchiesPerRealm ?? defaultDuchies),
          counties: Math.max(1, cfg?.countiesPerRealm ?? defaultCounties),
        });
      }
    }
    // Safety fallback if every continent was set to 0
    if (seedSpecs.length === 0 && scoredCells.length > 0) {
      seedSpecs.push({
        cell: scoredCells[0].cell,
        continentId: scoredCells[0].cell.continentId,
        duchies: defaultDuchies,
        counties: defaultCounties,
      });
    }
  } else {
    const desiredRealms = Math.max(1, Math.min(settings.realmCount ?? 10, 24));
    if (continents.length >= 2) {
      // Distribute realms proportionally across continents so every continent receives states
      const totalLand = Math.max(1, continents.reduce((s, c) => s + c.cellCount, 0));
      const alloc = new Map<number, number>();
      let remaining = desiredRealms;

      // Pass 1: if desiredRealms >= continents.length, give 1 baseline state to each continent
      if (desiredRealms >= continents.length) {
        for (const cont of continents) {
          alloc.set(cont.id, 1);
          remaining--;
        }
      }
      // Pass 2: allocate remaining seats by continent area share
      const byShare = [...continents].sort((a, b) => b.cellCount - a.cellCount);
      while (remaining > 0) {
        let bestCont = byShare[0];
        let bestDeficit = -Infinity;
        for (const cont of byShare) {
          const ideal = (cont.cellCount / totalLand) * desiredRealms;
          const cur = alloc.get(cont.id) || 0;
          if (ideal - cur > bestDeficit) {
            bestDeficit = ideal - cur;
            bestCont = cont;
          }
        }
        alloc.set(bestCont.id, (alloc.get(bestCont.id) || 0) + 1);
        remaining--;
      }

      for (const cont of continents) {
        const targetR = alloc.get(cont.id) || 0;
        if (targetR <= 0) continue;
        const contPool = scoredCells.filter((sc) => sc.cell.continentId === cont.id);
        const picked = pickCapitalsFromPool(
          contPool,
          targetR,
          seedSpecs.map((s) => s.cell)
        );
        for (const cell of picked) {
          seedSpecs.push({
            cell,
            continentId: cont.id,
            duchies: defaultDuchies,
            counties: defaultCounties,
          });
        }
      }
    }

    // Top up from global pool if any continent lacked land cells
    if (seedSpecs.length < desiredRealms) {
      const extra = pickCapitalsFromPool(
        scoredCells,
        desiredRealms - seedSpecs.length,
        seedSpecs.map((s) => s.cell)
      );
      for (const cell of extra) {
        seedSpecs.push({
          cell,
          continentId: cell.continentId,
          duchies: defaultDuchies,
          counties: defaultCounties,
        });
      }
    }
  }

  const numRealms = seedSpecs.length;
  const REALM_COLORS = [
    '#9E3F3B', // Heraldic Carmine
    '#3A618A', // Prussian Cobalt
    '#457D58', // Woodland Sage
    '#B88635', // Burnished Ochre
    '#7A4E8A', // Imperial Plum
    '#2E7D78', // Deep Verdigris
    '#A14B5C', // Rosewood Claret
    '#466CA3', // Fjord Azure
    '#748540', // Lichen Olive
    '#B35C3E', // Terracotta Rust
    '#8A587D', // Mulberry Dusk
    '#3B7894', // North Sea Teal
    '#BA9242', // Antique Brass
    '#3C7A63', // Pine Verdigris
    '#964761', // Muted Burgundy
    '#535894', // Heraldic Indigo
    '#875A3C', // Chestnut Umber
    '#577082', // Slate Blue-Grey
    '#5C8047', // Meadow Moss
    '#7D5B96', // Heather Amethyst
    '#A86B38', // Copper Bronze
    '#41527A', // Midnight Slate
    '#84914E', // Reed Olive
    '#AD6672', // Tudor Rose
    '#408A7E', // Patina Jade
    '#C4933B', // Burnished Saffron
    '#75695B', // Warm Stone
    '#3B7194', // Harbor Blue
    '#853A3A', // Aged Oxblood
    '#3F7350', // Cypress Green
    '#8C7258', // Vellum Buff
    '#5B7D8F', // Baltic Blue
    '#99594A', // Sienna Clay
    '#6B5E8A', // Lavender Slate
    '#877B3E', // Bronze Olive
    '#446E64', // Spruce Teal
    '#A1744F', // Saddle Amber
    '#4E7599', // Storm Azure
    '#995140', // Venetian Rust
    '#5B805F', // Laurel Green
    '#825469', // Fig Mauve
    '#46697D', // Deep Steel
    '#A6895B', // Raw Linen Gold
    '#7D5544', // Walnut Bark
    '#4E7D54', // Fern Green
    '#7C6596', // Woad Violet
    '#A87B4C', // Ochre Sand
    '#4F637D', // Graphite Sapphire
  ];

  const realms: Realm[] = [];
  const realmSeeds: { realmId: string; cellIdx: number; continentId?: number }[] = [];
  const realmTargetHierarchy: Record<string, { duchies: number; counties: number }> = {};
  const nameRegistry = new WorldNameRegistry(prng);
  if (settings.name?.trim()) {
    nameRegistry.reserveName(settings.name.trim(), 'realm');
  }
  for (const c of cultures) {
    if (c.linguisticFamily) {
      nameRegistry.registerCultureFamily(c.name, c.linguisticFamily);
    }
  }
  syncCulturesIntoNameRegistry(nameRegistry, cultures);

  const usedRareGovernments = new Set<string>();
  const usedSocieties = new Set<string>();
  const commonGovCounts = new Map<string, number>();
  let rareGovCount = 0;
  let unusualGovCount = 0;
  const maxRareGovs =
    numRealms >= 8
      ? Math.max(1, Math.floor(numRealms * 0.12))
      : numRealms >= 5
      ? (prng.next() < 0.45 ? 1 : 0)
      : 0;
  const maxUnusualGovs =
    numRealms >= 6
      ? Math.max(1, Math.floor(numRealms * 0.18))
      : numRealms >= 3
      ? (prng.next() < 0.4 ? 1 : 0)
      : 0;

  const chooseMedievalGovernmentAndSociety = (
    capitalCell: WorldCell,
    culture: Culture,
    religion: Religion,
    realmIndex: number
  ): { government: string; societyType: string } => {
    const affinity = inferCellAffinity(capitalCell);
    const fam = culture.linguisticFamily || 'valorian';
    const theo = (religion.theologyFamily || '').toLowerCase();

    // Base weights: Feudal Monarchies, High Duchies, and Sovereign Counties dominate (~85-92% of states).
    // Unusual state types (Tribes, City-States, Theocracies, Republics, Marches, etc.) are genuinely rare.
    const allowRare = rareGovCount < maxRareGovs && unusualGovCount < maxUnusualGovs;
    const allowUncommon = unusualGovCount < maxUnusualGovs;
    const weightedPool: Array<{ gov: (typeof MEDIEVAL_GOVERNMENT_TYPES)[number]; weight: number }> = [];

    for (const gov of MEDIEVAL_GOVERNMENT_TYPES) {
      let w = gov.weight;

      if (gov.rarity === 'uncommon') {
        if (!allowUncommon || usedRareGovernments.has(gov.name)) continue;
      } else if (gov.rarity === 'rare') {
        if (!allowRare || usedRareGovernments.has(gov.name)) continue;

        // Only give rare governments a real chance where terrain/culture/faith naturally favors them
        let matchesSetting = false;
        if (gov.id === 'city_state' || gov.id === 'merchant_republic' || gov.id === 'free_imperial_league') {
          if (affinity === 'coastal' || fam === 'maritime') {
            matchesSetting = true;
            w *= 1.1;
          }
        } else if (gov.id === 'tribal_chiefdom' || gov.id === 'clan_confederation') {
          if (affinity === 'forest' || affinity === 'mountain' || fam === 'sylvathi' || fam === 'kharaz' || fam === 'skaldic') {
            matchesSetting = true;
            w *= 1.1;
          }
        } else if (gov.id === 'steppe_khanate') {
          if (affinity === 'steppe' || fam === 'steppic') {
            matchesSetting = true;
            w *= 1.15;
          }
        } else if (gov.id === 'caliphal_emirate') {
          if (affinity === 'arid' || fam === 'qadiri') {
            matchesSetting = true;
            w *= 1.15;
          }
        } else if (gov.id === 'prince_bishopric' || gov.id === 'theocratic_order' || gov.id === 'monastic_commonwealth') {
          if ((religion.zealousness || 50) >= 65 || theo.includes('church') || theo.includes('cloister') || theo.includes('solar')) {
            matchesSetting = true;
            w *= 1.05;
          }
        } else if (gov.id === 'imperial_autocracy') {
          if (fam === 'byzantion' || fam === 'valorian') {
            matchesSetting = true;
          }
        }

        if (!matchesSetting) {
          w *= 0.08;
        }
      } else if (gov.rarity === 'common') {
        // Favor Kingdoms (~65% of realms), with Duchies and Earldoms/Counties filling the remainder
        const baseCommon =
          gov.id === 'feudal_monarchy' ? 78 : gov.id === 'high_duchy' ? 18 : 10;
        const count = commonGovCounts.get(gov.id) || 0;
        const decay = gov.id === 'feudal_monarchy' ? 0.08 : gov.id === 'high_duchy' ? 0.45 : 0.55;
        w = baseCommon / (1 + count * decay);
        if (gov.id === 'feudal_monarchy' && count < Math.ceil(numRealms * 0.65)) w *= 1.45;
        if (realmIndex === 0 && gov.id === 'feudal_monarchy') w *= 1.4;
        if (gov.id === 'high_duchy' && (affinity === 'forest' || affinity === 'mountain')) w *= 1.1;
        if (gov.id === 'sovereign_county' && (affinity === 'temperate' || affinity === 'coastal')) w *= 1.1;
      }

      if (w > 0) weightedPool.push({ gov, weight: w });
    }

    const totalWeight = weightedPool.reduce((acc, item) => acc + item.weight, 0);
    let roll = prng.next() * Math.max(0.001, totalWeight);
    let chosenGov = MEDIEVAL_GOVERNMENT_TYPES[0];
    for (const item of weightedPool) {
      roll -= item.weight;
      if (roll <= 0) {
        chosenGov = item.gov;
        break;
      }
    }

    if (chosenGov.rarity === 'rare') {
      rareGovCount++;
      unusualGovCount++;
      usedRareGovernments.add(chosenGov.name);
    } else if (chosenGov.rarity === 'uncommon') {
      unusualGovCount++;
      usedRareGovernments.add(chosenGov.name);
    } else {
      commonGovCounts.set(chosenGov.id, (commonGovCounts.get(chosenGov.id) || 0) + 1);
    }

    const socCandidates = [...chosenGov.preferredSocieties];
    if (affinity === 'coastal') socCandidates.push('Seafaring & Maritime Guilds');
    if (affinity === 'mountain') socCandidates.push('Terraced & Alpine Miners');
    if (affinity === 'arid') socCandidates.push('Oasis Caravan & Artisans');
    if (affinity === 'steppe') socCandidates.push('Nomadic Steppe Hordes');
    if (affinity === 'forest') socCandidates.push('Pastoral Clan & Kinship');
    const freshSocs = socCandidates.filter((s) => !usedSocieties.has(s));
    const chosenSociety = prng.pick(freshSocs.length > 0 ? freshSocs : socCandidates);
    usedSocieties.add(chosenSociety);

    return { government: chosenGov.name, societyType: chosenSociety };
  };

  const matchesCultureAffinity = (cu: Culture, affinity: string): boolean => {
    const f = cu.linguisticFamily;
    if (affinity === 'arid') return f === 'qadiri' || f === 'iberan' || f === 'steppic';
    if (affinity === 'steppe') return f === 'steppic' || f === 'ostlandic' || f === 'qadiri';
    if (affinity === 'coastal') return f === 'maritime' || f === 'skaldic' || f === 'byzantion';
    if (affinity === 'mountain') return f === 'kharaz' || f === 'iberan' || f === 'skaldic';
    if (affinity === 'forest') return f === 'sylvathi' || f === 'ostlandic' || f === 'skaldic';
    return f === 'valorian' || f === 'byzantion' || f === 'ostlandic' || f === 'iberan';
  };
  const assignedCultureNames = new Set<string>();
  const earlyRealmHeraldrySigs = new Set<string>();

  for (let i = 0; i < numRealms; i++) {
    const spec = seedSpecs[i];
    const capitalCell = spec.cell;
    const realmId = `realm_${i + 1}`;
    const affinity = inferCellAffinity(capitalCell);

    // Match culture to geographic feel while guaranteeing every generated culture anchors a physical map cluster
    const unusedCultures = cultures.filter((cu) => !assignedCultureNames.has(cu.name));
    const unusedAffinityMatches = unusedCultures.filter((cu) => matchesCultureAffinity(cu, affinity));
    const affinityCultureMatches = cultures.filter((cu) => matchesCultureAffinity(cu, affinity));

    let culture: Culture;
    if (unusedAffinityMatches.length > 0) {
      culture = prng.pick(unusedAffinityMatches);
    } else if (
      unusedCultures.length > 0 &&
      (unusedCultures.length >= numRealms - i || prng.next() < 0.9)
    ) {
      culture = prng.pick(unusedCultures);
    } else {
      culture =
        affinityCultureMatches.length > 0 && prng.next() < 0.72
          ? prng.pick(affinityCultureMatches)
          : prng.pick(cultures);
    }
    assignedCultureNames.add(culture.name);
    const religion = religions[(i + (affinity === 'coastal' ? 1 : 0)) % religions.length];

    const { government, societyType } = chooseMedievalGovernmentAndSociety(capitalCell, culture, religion, i);
    const govProfile = getGovernmentProfile(government);

    const uniqueRealmStem = nameRegistry.nextRealmName(culture.name);
    const realmName = buildDiverseRealmName(govProfile, uniqueRealmStem, prng);
    nameRegistry.reserveName(realmName, 'realm');
    const legendHouse = nameRegistry.nextHouseName(culture.name);

    const initialRealmHeraldry = generateUniqueHouseHeraldry(
      `${realmId}_${realmName}_${settings.seed}`,
      earlyRealmHeraldrySigs,
      { isSovereign: true }
    );

    realms.push({
      id: realmId,
      name: realmName,
      color: REALM_COLORS[i % REALM_COLORS.length],
      rulerId: '',
      capitalBurgId: '',
      culture: culture.name,
      cultureId: culture.id,
      religion: religion.name,
      religionId: religion.id,
      government,
      societyType,
      foundingLegend: `Founded as a ${government.toLowerCase()} shaped by ${societyType.toLowerCase()} under the banners of House ${legendHouse}.`,
      countyIds: [],
      continentId: spec.continentId,
      heraldry: initialRealmHeraldry,
      coatOfArms: cloneCoatOfArmsData(initialRealmHeraldry),
    });

    realmSeeds.push({ realmId, cellIdx: capitalCell.index, continentId: spec.continentId });
    realmTargetHierarchy[realmId] = { duchies: spec.duchies, counties: spec.counties };
  }

  // Track which continents have sovereign states so continents with 0 states remain unclaimed in per-continent mode
  const populatedContinents = new Set<number>();
  for (const rs of realmSeeds) {
    if (rs.continentId !== undefined) populatedContinents.add(rs.continentId);
  }

  // Sovereign-tier territorial scaling: Empires & Kingdoms claim wide heartlands,
  // while Sovereign Duchies and especially Sovereign Counties / City-States remain compact.
  const realmById = new Map(realms.map((r) => [r.id, r]));
  const realmDragMap = new Map<string, number>();
  const realmCapMap = new Map<string, number | null>();
  const realmCellCounts = new Map<string, number>();

  const contLandCounts = new Map<number, number>();
  for (const c of cells) {
    if (c.elevation >= settings.terrainSim.seaLevel && c.continentId !== undefined) {
      contLandCounts.set(c.continentId, (contLandCounts.get(c.continentId) || 0) + 1);
    }
  }
  const totalLandCells = cells.filter((c) => c.elevation >= settings.terrainSim.seaLevel).length;
  const contRealmsMap = new Map<number, Realm[]>();
  for (const rs of realmSeeds) {
    if (rs.continentId === undefined) continue;
    const r = realmById.get(rs.realmId);
    if (!r) continue;
    const arr = contRealmsMap.get(rs.continentId) || [];
    arr.push(r);
    contRealmsMap.set(rs.continentId, arr);
  }

  for (const r of realms) {
    const rank = getRealmSovereignRank(r);
    const gov = getGovernmentProfile(r.government);
    const prof = getSovereignTerritoryProfile(rank.titleTier, gov.id);
    realmDragMap.set(r.id, prof.floodDrag);
    realmCellCounts.set(r.id, 0);

    let cap: number | null = null;
    if (prof.areaCapRatio !== null) {
      const contId = r.continentId;
      const contRealms = contId !== undefined ? (contRealmsMap.get(contId) || []) : realms;
      const hasUncappedOnCont = contRealms.some(
        (other) => other.id !== r.id && getRealmSovereignRank(other).isRoyalOrHigher
      );
      const hasHigherOnCont = contRealms.some(
        (other) =>
          other.id !== r.id &&
          (getRealmSovereignRank(other).isRoyalOrHigher ||
            (rank.titleTier === 'Count' && getRealmSovereignRank(other).titleTier === 'Duke'))
      );
      if (hasUncappedOnCont || (rank.titleTier === 'Count' && hasHigherOnCont)) {
        const contLand =
          contId !== undefined ? (contLandCounts.get(contId) || totalLandCells) : totalLandCells;
        const avgPerRealm = contLand / Math.max(1, contRealms.length);
        const minCells = rank.titleTier === 'Count' ? (gov.id === 'city_state' ? 5 : 7) : 13;
        cap = Math.max(minCells, Math.round(avgPerRealm * prof.areaCapRatio));
      }
    }
    realmCapMap.set(r.id, cap);
  }

  // Flood fill Voronoi cell boundaries using O(N log N) binary MinHeap
  const cellRealmMap: Map<number, string> = new Map();
  type RealmFloodNode = { cellIdx: number; realmId: string; cost: number; continentId?: number };
  const heap: RealmFloodNode[] = [];
  const pushHeap = (node: RealmFloodNode) => {
    heap.push(node);
    let idx = heap.length - 1;
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      if (heap[parent].cost <= heap[idx].cost) break;
      const tmp = heap[parent];
      heap[parent] = heap[idx];
      heap[idx] = tmp;
      idx = parent;
    }
  };
  const popHeap = (): RealmFloodNode | undefined => {
    if (heap.length === 0) return undefined;
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      let idx = 0;
      const len = heap.length;
      while (true) {
        const left = idx * 2 + 1;
        const right = idx * 2 + 2;
        let smallest = idx;
        if (left < len && heap[left].cost < heap[smallest].cost) smallest = left;
        if (right < len && heap[right].cost < heap[smallest].cost) smallest = right;
        if (smallest === idx) break;
        const tmp = heap[idx];
        heap[idx] = heap[smallest];
        heap[smallest] = tmp;
        idx = smallest;
      }
    }
    return top;
  };

  for (const seed of realmSeeds) {
    cellRealmMap.set(seed.cellIdx, seed.realmId);
    realmCellCounts.set(seed.realmId, (realmCellCounts.get(seed.realmId) || 0) + 1);
    pushHeap({ cellIdx: seed.cellIdx, realmId: seed.realmId, cost: 0, continentId: seed.continentId });
  }

  while (heap.length > 0) {
    const { cellIdx, realmId, cost, continentId: seedContId } = popHeap()!;
    const realmCap = realmCapMap.get(realmId);
    const realmDrag = realmDragMap.get(realmId) ?? 1.0;

    if (realmCap !== null && realmCap !== undefined && (realmCellCounts.get(realmId) || 0) >= realmCap) {
      continue;
    }

    for (const nIdx of r_neighbors[cellIdx]) {
      if (realmCap !== null && realmCap !== undefined && (realmCellCounts.get(realmId) || 0) >= realmCap) {
        break;
      }
      const neighbor = cells[nIdx];
      if (!cellRealmMap.has(nIdx)) {
        // Keep continents sovereignly separated when the target continent has its own states or in per-continent mode
        if (
          neighbor.elevation >= settings.terrainSim.seaLevel &&
          neighbor.continentId !== undefined &&
          seedContId !== undefined &&
          neighbor.continentId !== seedContId &&
          (usePerContinent || populatedContinents.has(neighbor.continentId))
        ) {
          continue;
        }

        let terrainCost = 1.0;
        if (neighbor.elevation < settings.terrainSim.seaLevel) {
          terrainCost = 50.0;
        } else if (neighbor.reliefType === 'mountain') {
          terrainCost = 14.0;
        } else if (neighbor.reliefType === 'forest') {
          terrainCost = 2.4;
        } else if (neighbor.isRiver) {
          terrainCost = 3.2; // Rivers act as natural historical frontiers
        }

        // Deterministic multi-frequency spatial warp prevents straight-line Voronoi bisectors
        const warp1 = Math.sin(neighbor.x * 0.017 + neighbor.y * 0.013) * Math.cos(neighbor.x * 0.011 - neighbor.y * 0.019);
        const warp2 = Math.sin(neighbor.x * 0.043 - neighbor.y * 0.037 + 1.7);
        const organicMultiplier = Math.max(0.35, 1.0 + warp1 * 0.65 + warp2 * 0.35);

        const elevDiff = Math.abs(neighbor.elevation - cells[cellIdx].elevation);
        const totalCost = cost + (terrainCost + elevDiff * 18) * organicMultiplier * realmDrag;

        if (neighbor.elevation >= settings.terrainSim.seaLevel || totalCost < 100) {
          cellRealmMap.set(nIdx, realmId);
          if (neighbor.elevation >= settings.terrainSim.seaLevel) {
            realmCellCounts.set(realmId, (realmCellCounts.get(realmId) || 0) + 1);
          }
          pushHeap({ cellIdx: nIdx, realmId, cost: totalCost, continentId: seedContId });
        }
      }
    }
  }

  for (let i = 0; i < cells.length; i++) {
    if (cellRealmMap.has(i) && cells[i].elevation >= settings.terrainSim.seaLevel) {
      cells[i].realmId = cellRealmMap.get(i);
    }
  }

  // Assign any isolated offshore islet on a populated continent to the nearest eligible realm on that continent
  for (const cell of cells) {
    if (cell.elevation < settings.terrainSim.seaLevel || cell.realmId) continue;
    if (cell.continentId === undefined || !populatedContinents.has(cell.continentId)) continue;
    const contSeeds = realmSeeds.filter((rs) => rs.continentId === cell.continentId);
    const uncappedSeeds = contSeeds.filter((rs) => {
      const cap = realmCapMap.get(rs.realmId);
      return cap === null || cap === undefined || (realmCellCounts.get(rs.realmId) || 0) < cap;
    });
    const candidateSeeds = uncappedSeeds.length > 0 ? uncappedSeeds : contSeeds;
    let bestRealmId: string | undefined;
    let bestD = Infinity;
    for (const rs of candidateSeeds) {
      const sc = cells[rs.cellIdx];
      const d = Math.hypot(cell.x - sc.x, cell.y - sc.y);
      if (d < bestD) {
        bestD = d;
        bestRealmId = rs.realmId;
      }
    }
if (bestRealmId) {
      cell.realmId = bestRealmId;
      realmCellCounts.set(bestRealmId, (realmCellCounts.get(bestRealmId) || 0) + 1);
    }
  }

  // ── Adjacency-aware realm coloring: maximize contrast between bordering realms ──
  {
    const hexToRgb = (hex: string): [number, number, number] => {
      const n = parseInt(hex.replace('#', ''), 16);
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    };
    const colorDist = (hexA: string, hexB: string): number => {
      const [r1, g1, b1] = hexToRgb(hexA);
      const [r2, g2, b2] = hexToRgb(hexB);
      const rMean = (r1 + r2) * 0.5;
      const dr = r1 - r2;
      const dg = g1 - g2;
      const db = b1 - b2;
      return Math.sqrt(
        (2 + rMean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rMean) / 256) * db * db
      );
    };
    const hslToHex = (h: number, s: number, l: number): string => {
      const sN = s / 100;
      const lN = l / 100;
      const k = (n: number) => (n + h / 30) % 12;
      const a = sN * Math.min(lN, 1 - lN);
      const f = (n: number) =>
        Math.round(255 * (lN - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))));
      return `#${[f(0), f(8), f(4)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
    };

    const normalizedSet = new Set<string>();
    const palette: string[] = [];
    for (const hex of REALM_COLORS) {
      const up = hex.toUpperCase();
      if (!normalizedSet.has(up)) {
        normalizedSet.add(up);
        palette.push(up);
      }
    }

    let genIdx = 0;
    while (palette.length < Math.max(realms.length + 12, 48) && genIdx < 500) {
      let hue = (genIdx * 137.508) % 360;
      if (hue > 180 && hue < 210) hue = (hue + 32) % 360;
      const sat = 42 + ((genIdx * 7) % 16);
      const light = 38 + ((genIdx * 11) % 18);
      const cand = hslToHex(hue, sat, light).toUpperCase();
      genIdx++;
      if (normalizedSet.has(cand)) continue;
      const tooClose = palette.some((existing) => colorDist(cand, existing) < 56);
      if (!tooClose || genIdx > 300) {
        normalizedSet.add(cand);
        palette.push(cand);
      }
    }

    const neighborsByRealm = new Map<string, Set<string>>();
    for (const r of realms) neighborsByRealm.set(r.id, new Set());
    for (const c of cells) {
      if (!c.realmId) continue;
      for (const nIdx of r_neighbors[c.index] || []) {
        const nRealm = cells[nIdx]?.realmId;
        if (nRealm && nRealm !== c.realmId) {
          neighborsByRealm.get(c.realmId)?.add(nRealm);
          neighborsByRealm.get(nRealm)?.add(c.realmId);
        }
      }
    }

    const colorOrder = [...realms].sort((a, b) => {
      const degDiff = (neighborsByRealm.get(b.id)?.size || 0) - (neighborsByRealm.get(a.id)?.size || 0);
      if (degDiff !== 0) return degDiff;
      return (realmCellCounts.get(b.id) || 0) - (realmCellCounts.get(a.id) || 0);
    });

    const assignedColor = new Map<string, string>();
    const usedGlobally = new Set<string>();
    const usedColorsArr: string[] = [];
    const shuffledPalette = prngShuffle(palette, prng);

    for (const r of colorOrder) {
      const nbrIds = Array.from(neighborsByRealm.get(r.id) || []);
      const nbrColors = nbrIds
        .map((id) => assignedColor.get(id))
        .filter((c): c is string => Boolean(c));

      const unusedPool = shuffledPalette.filter((c) => !usedGlobally.has(c));
      const pool = unusedPool.length > 0 ? unusedPool : shuffledPalette;

      let bestColor = pool[0];
      let bestScore = -Infinity;

      for (const candidate of pool) {
        if (nbrColors.includes(candidate) && pool.some((p) => !nbrColors.includes(p))) continue;
        const minNbrDist =
          nbrColors.length > 0
            ? Math.min(...nbrColors.map((nc) => colorDist(candidate, nc)))
            : 500;
        const minGlobalDist =
          usedColorsArr.length > 0
            ? Math.min(...usedColorsArr.map((uc) => colorDist(candidate, uc)))
            : 500;
        const score = minNbrDist * 1.4 + minGlobalDist;

        if (score > bestScore) {
          bestScore = score;
          bestColor = candidate;
        }
      }

      r.color = bestColor;
      assignedColor.set(r.id, bestColor);
      usedGlobally.add(bestColor);
      usedColorsArr.push(bestColor);
    }
  }

  // ── Sovereign rank reconciliation: geography-aware power & titles (~65% Kingdoms, preserving unique polities) ──
  {
    const tierOrder: TitleTier[] = ['Count', 'Duke', 'King', 'Emperor'];
    const tierIdx = (t: TitleTier) => Math.max(0, tierOrder.indexOf(t));
    const govNameById = (id: string) => MEDIEVAL_GOVERNMENT_TYPES.find((g) => g.id === id)?.name;
    const RECONCILABLE_FEUDAL_IDS = new Set([
      'feudal_monarchy',
      'high_duchy',
      'sovereign_county',
    ]);

    interface RealmGeoStats {
      held: number;
      effectivePower: number;
      landBorders: number;
      coastalCells: number;
      mountainCells: number;
    }

    const geoByRealm = new Map<string, RealmGeoStats>();
    const borderSets = new Map<string, Set<string>>();
    for (const r of realms) {
      geoByRealm.set(r.id, {
        held: 0,
        effectivePower: 0,
        landBorders: 0,
        coastalCells: 0,
        mountainCells: 0,
      });
      borderSets.set(r.id, new Set());
    }

    for (const c of cells) {
      if (c.elevation < settings.terrainSim.seaLevel || !c.realmId) continue;
      const st = geoByRealm.get(c.realmId);
      if (!st) continue;
      st.held++;
      if (c.isCoast) st.coastalCells++;
      const isMountain = c.reliefType === 'mountain' || c.elevation >= 0.56;
      if (isMountain) st.mountainCells++;

      const isHarshBarren =
        (c.biome === 'Glacial Tundra' || c.biome === 'Scorched Desert') &&
        !c.isRiver &&
        !c.isCoast;

      let cellValue = isHarshBarren ? 0.6 : 1.0;
      if (c.isRiver) cellValue += 0.35;
      if (c.isCoast) cellValue += 0.25;
      if (isMountain) cellValue += 0.25;
      st.effectivePower += cellValue;

      for (const nIdx of r_neighbors[c.index] || []) {
        const nc = cells[nIdx];
        if (!nc || nc.elevation < settings.terrainSim.seaLevel) continue;
        if (nc.realmId && nc.realmId !== c.realmId) {
          borderSets.get(c.realmId)?.add(nc.realmId);
        }
      }
    }

    for (const r of realms) {
      const st = geoByRealm.get(r.id);
      if (st) st.landBorders = borderSets.get(r.id)?.size || 0;
    }

    const groups = new Map<number, Realm[]>();
    for (const r of realms) {
      const key = r.continentId ?? -1;
      const arr = groups.get(key) || [];
      arr.push(r);
      groups.set(key, arr);
    }

    for (const [, group] of groups) {
      const contEffective = Math.max(
        1,
        group.reduce((sum, r) => sum + (geoByRealm.get(r.id)?.effectivePower || 0), 0)
      );
      const sorted = [...group].sort(
        (a, b) =>
          (geoByRealm.get(b.id)?.effectivePower || 0) -
          (geoByRealm.get(a.id)?.effectivePower || 0)
      );

      const kingMinShare = Math.min(0.15, Math.max(0.055, 0.55 / Math.max(1, group.length)));
      const promoteKingShare = Math.min(0.24, Math.max(0.14, 1.35 / Math.max(1, group.length)));
      const dukeShare = Math.min(0.11, Math.max(0.045, 0.45 / Math.max(1, group.length)));
      let ceiling = tierOrder.length - 1;

      for (let rankIdx = 0; rankIdx < sorted.length; rankIdx++) {
        const r = sorted[rankIdx];
        const rankPct = rankIdx / Math.max(1, sorted.length);
        const st = geoByRealm.get(r.id) || {
          held: 0,
          effectivePower: 0,
          landBorders: 0,
          coastalCells: 0,
          mountainCells: 0,
        };
        const { held, effectivePower, landBorders, coastalCells } = st;
        const share = effectivePower / contEffective;
        const current = getRealmSovereignRank(r).titleTier;
        const govId = getGovernmentProfile(r.government).id;

        const isIsolatedIsland = landBorders === 0;
        const isLandlockedBuffer = coastalCells === 0 && landBorders >= 3 && held < 16;
        const isTinyMicroState = held < 8 || (effectivePower < 8.5 && !isIsolatedIsland);

        let desired: TitleTier;
        if (current === 'Emperor' && share >= 0.22 && effectivePower >= 15 && held >= 12) {
          desired = 'Emperor';
        } else if (isTinyMicroState) {
          desired = 'Count';
        } else if (isIsolatedIsland && held < 10) {
          desired = 'Duke';
        } else if (isLandlockedBuffer) {
          desired = held >= 10 ? 'Duke' : 'Count';
        } else if (
          (current === 'King' &&
            rankPct < 0.65 &&
            (isIsolatedIsland
              ? held >= 10
              : effectivePower >= 15.5 && held >= 12 && share >= kingMinShare)) ||
          (share >= promoteKingShare && effectivePower >= 24 && held >= 18)
        ) {
          desired = 'King';
        } else if ((share >= dukeShare && effectivePower >= 11) || (isIsolatedIsland && held >= 8)) {
          desired = 'Duke';
        } else {
          desired = 'Count';
        }

        let idx = Math.min(tierIdx(desired), ceiling);
        if (isTinyMicroState) idx = Math.min(idx, tierIdx('Count'));
        else if (isLandlockedBuffer) idx = Math.min(idx, tierIdx('Duke'));
        else if (!isIsolatedIsland && effectivePower < 15.5) idx = Math.min(idx, tierIdx('Duke'));
        ceiling = idx; // no weaker feudal realm may outrank a stronger one

        const isReconcilableFeudal = RECONCILABLE_FEUDAL_IDS.has(govId);
        const isTinyEmpire =
          govId === 'imperial_autocracy' && (effectivePower < 15 || share < 0.16 || held < 12);
        if (!isReconcilableFeudal && !isTinyEmpire) continue;

        const nextTier = tierOrder[idx];
        if (nextTier === current) continue;

        const targetId =
          nextTier === 'King' ? 'feudal_monarchy'
          : nextTier === 'Duke' ? 'high_duchy'
          : nextTier === 'Count' ? 'sovereign_county'
          : undefined;
        if (!targetId) continue;

        const nextGovName = govNameById(targetId);
        if (!nextGovName || nextGovName === r.government) continue;

        const stem = stripRealmPrefix(r.name);
        const oldGovName = r.government;
        r.government = nextGovName;
        r.name = buildDiverseRealmName(getGovernmentProfile(nextGovName), stem, prng);
        nameRegistry.reserveName(r.name, 'realm');
        r.foundingLegend = r.foundingLegend.replace(
          oldGovName.toLowerCase(),
          nextGovName.toLowerCase()
        );
      }
    }
  }

  // Organic cell-level cultural diffusion across geographic terrain, rivers, and coasts
  distributeCulturesSpatially({
    cells,
    mesh,
    cultures,
    realms,
    seaLevel: settings.terrainSim.seaLevel,
    prng: () => prng.next(),
  });
  for (const r of realms) {
    const rs = realmSeeds.find((s) => s.realmId === r.id);
    const seedCell = rs ? cells[rs.cellIdx] : undefined;
    const capCult = seedCell?.cultureId ? cultures.find((cu) => cu.id === seedCell.cultureId) : undefined;
    if (capCult) {
      r.cultureId = capCult.id;
      r.culture = capCult.name;
    }
  }

  // Derive cross-cultural language interactions (border adstrates, maritime sea-lanes, liturgical prestige)
  // and bind dialect profiles before synthesizing monarchs, dukes, counties, burgs, and noble houses.
  computeCultureLanguageInteractions({
    cultures,
    realms,
    cells,
    mesh: { r_neighbors },
    religions,
  });
  syncCulturesIntoNameRegistry(nameRegistry, cultures);

  // 4. Burgs, Counties & Noble Generation
  const burgs: Burg[] = [];
  const counties: County[] = [];
  const characters: Character[] = [];
  let burgCounter = 1;
  let countyCounter = 1;
  let charCounter = 1;

  // World-wide heraldry uniqueness registry: guarantees no two distinct noble Houses share identical arms
  const houseHeraldryRegistry = new Map<string, CoatOfArmsData>();
  const usedHeraldrySignatures = new Set<string>();
  const resolveUniqueHouseArms = (
    houseName: string,
    seedKey: string,
    isSovereign = false
  ): CoatOfArmsData => {
    const norm = houseName.trim().toLowerCase();
    const existing = houseHeraldryRegistry.get(norm);
    if (existing) return cloneCoatOfArmsData(existing);
    const fresh = generateUniqueHouseHeraldry(seedKey, usedHeraldrySignatures, {
      isSovereign,
      isLanded: true,
    });
    houseHeraldryRegistry.set(norm, fresh);
    return cloneCoatOfArmsData(fresh);
  };

  for (const realm of realms) {
    const realmCells = cells.filter((c) => c.realmId === realm.id);
    if (realmCells.length === 0) continue;

    const hierarchy = realmTargetHierarchy[realm.id];
    const realmSovRankEarly = getRealmSovereignRank(realm);
    const realmGovEarly = getGovernmentProfile(realm.government);
    const territoryProf = getSovereignTerritoryProfile(realmSovRankEarly.titleTier, realmGovEarly.id);

    const baseTargetCounties = hierarchy ? hierarchy.counties : Math.max(6, settings.countiesPerRealm ?? 10);

    // Scale county counts by sovereign rank & landmass size so Sovereign Counties stay 1-2 counties,
    // Sovereign Duchies stay 2-5 counties, and Kingdoms/Empires hold wide multi-duchy domains.
    const sizeScale = Math.max(0.7, Math.min(1.55, realmCells.length / 68));
    const tierCountyScale =
      realmSovRankEarly.titleTier === 'Emperor'
        ? 1.35
        : realmSovRankEarly.titleTier === 'King'
        ? 1.1
        : realmSovRankEarly.titleTier === 'Duke'
        ? 0.37
        : 0.18;
    const randomizedCounties = Math.round(
      baseTargetCounties * tierCountyScale * sizeScale * (0.85 + prng.next() * 0.4)
    );
    const minCountiesForRealm = Math.min(territoryProf.minCounties, realmCells.length);
    const maxCountiesForRealm = Math.min(territoryProf.maxCounties, realmCells.length);
    const numCounties =
      realmGovEarly.id === 'city_state'
        ? 1
        : Math.max(
            minCountiesForRealm,
            Math.min(maxCountiesForRealm, randomizedCounties)
          );

    // Two vassal duchies (plus the Crown Duchy) is the MINIMUM for Kingdoms/Empires,
    // while Sovereign Duchies & Counties never create subordinate Grand Duchies.
    const maxFeasibleVassalDuchies = Math.min(
      6,
      Math.max(2, Math.floor((numCounties - 1) / 1.6))
    );
    const minVassalDuchies = Math.min(2, maxFeasibleVassalDuchies);
    const span = Math.max(0, maxFeasibleVassalDuchies - minVassalDuchies);
    const rolledVassalDuchies =
      minVassalDuchies + Math.floor(prng.next() * (span + 1));
    const numDuchies =
      !realmSovRankEarly.isRoyalOrHigher || numCounties <= 1
        ? 0
        : numCounties >= 4
        ? Math.max(2, rolledVassalDuchies)
        : 1;

    // Farthest-point spatial seeding starting from capital cell so counties divide territory cleanly
    const rSeed = realmSeeds.find((rs) => rs.realmId === realm.id);
    const capCell = (rSeed ? cells[rSeed.cellIdx] : realmCells[0]) || realmCells[0];
    const countySeeds: WorldCell[] = [capCell];
    const chosenSet = new Set<number>([capCell.index]);

    while (countySeeds.length < numCounties) {
      let bestCell = realmCells[0];
      let bestMinDist = -1;
      for (const candidate of realmCells) {
        if (chosenSet.has(candidate.index)) continue;
        let minDist = Infinity;
        for (const s of countySeeds) {
          const d = Math.hypot(candidate.x - s.x, candidate.y - s.y);
          if (d < minDist) minDist = d;
        }
        if (minDist > bestMinDist) {
          bestMinDist = minDist;
          bestCell = candidate;
        }
      }
      if (chosenSet.has(bestCell.index)) break;
      countySeeds.push(bestCell);
      chosenSet.add(bestCell.index);
    }

    const countyMap: Map<number, number> = new Map();
    for (const c of realmCells) {
      let closest = 0;
      let minD = Infinity;
      countySeeds.forEach((s, idx) => {
        const d = Math.hypot(c.x - s.x, c.y - s.y);
        if (d < minD) {
          minD = d;
          closest = idx;
        }
      });
      countyMap.set(c.index, closest);
    }

    const worldCultureObj = cultures.find((c) => c.name === realm.culture);
    const cultPreset =
      activeCulturePool.find((c) => c.name === realm.culture) ||
      activeCulturePool.find(
        (c) => (c as { linguisticFamily?: string }).linguisticFamily === worldCultureObj?.linguisticFamily
      ) ||
      activeCulturePool[0];
    const realmReligionObj = religions.find((rel) => rel.name === realm.religion);
    const realmGovProfile = getGovernmentProfile(realm.government);

    // ========================================================================
    // A. CORE ROYAL FAMILY (Monarch, Consort, Heir) — 82/18 Male/Female Ruler Ratio
    // ========================================================================
    const monarchMale = prng.next() < 0.82;
    const monarchHouse = nameRegistry.nextHouseName(realm.culture);
    const monarchName = nameRegistry.nextFirstName(
      realm.culture,
      monarchMale ? 'Male' : 'Female',
      monarchHouse,
      realm.id
    );

    const realmCleanName = stripRealmPrefix(realm.name);
    const monarchRank = getRealmSovereignRank(realm, monarchMale ? 'male' : 'female');
    const monarchSovereignTitle = monarchRank.rankTitle;

    const monarch: Character = generateStoryCharacter({
      id: `char_${charCounter++}`,
      name: `${monarchName} of House ${monarchHouse}`,
      houseName: monarchHouse,
      houseMotto: generateHouseMotto(realm.culture, `${realm.id}_${monarchHouse}_${settings.seed}`),
      title: `${monarchSovereignTitle} of ${realmCleanName}`,
      role: 'Monarch',
      gender: monarchMale ? 'male' : 'female',
      age: prng.range(32, 64),
      realmId: realm.id,
      prng,
    });
    monarch.titleTier = monarchRank.titleTier;
    const sovereignArms = resolveUniqueHouseArms(
      monarchHouse,
      `${realm.id}_House_${monarchHouse}_${settings.seed}`,
      true
    );
    monarch.coatOfArms = sovereignArms;
    realm.heraldry = cloneCoatOfArmsData(sovereignArms);
    realm.coatOfArms = cloneCoatOfArmsData(sovereignArms);
    realm.rulerId = monarch.id;

    // Seed 2 generations of deceased Royal Ancestors (Founder Grandparent -> Late Sovereign Parent -> Monarch)
    const founderName = nameRegistry.nextFirstName(realm.culture, 'Male', monarchHouse, realm.id);
    const lateParentMale = prng.next() < 0.82;
    const lateParentName = nameRegistry.nextFirstName(
      realm.culture,
      lateParentMale ? 'Male' : 'Female',
      monarchHouse,
      realm.id
    );
    const founderDeathYear = 1042 - monarch.age - prng.range(18, 34);
    const founderBirthYear = founderDeathYear - prng.range(54, 76);
    const lateParentDeathYear = 1042 - prng.range(6, Math.max(8, Math.min(20, monarch.age - 16)));
    const lateParentBirthYear = lateParentDeathYear - prng.range(48, 72);

    const founderRank = getRealmSovereignRank(realm, 'male');
    const royalFounder: Character = generateStoryCharacter({
      id: `char_anc_${charCounter++}`,
      name: `${founderName} the Founder of House ${monarchHouse}`,
      houseName: monarchHouse,
      houseMotto: monarch.houseMotto,
      title: `First ${founderRank.rankTitle} of ${realmCleanName}`,
      role: 'Monarch',
      gender: 'male',
      age: founderDeathYear - founderBirthYear,
      realmId: realm.id,
      prng,
    });
    royalFounder.isAlive = false;
    royalFounder.treasury = 0;
    royalFounder.titleTier = founderRank.titleTier;
    royalFounder.birthYear = founderBirthYear;
    royalFounder.deathYear = founderDeathYear;
    const founderDeath = pickContextualDeathCause(royalFounder, 'natural', () => prng.next());
    royalFounder.causeOfDeath = founderDeath.cause;
    royalFounder.deathCategory = founderDeath.category;
    royalFounder.prestige = prng.range(420, 760);
    royalFounder.coatOfArms = cloneCoatOfArmsData(sovereignArms);
    royalFounder.isNobleHouse = true;

    const lateParentRank = getRealmSovereignRank(realm, lateParentMale ? 'male' : 'female');
    const lateSovereign: Character = generateStoryCharacter({
      id: `char_anc_${charCounter++}`,
      name: `${lateParentName} of House ${monarchHouse}`,
      houseName: monarchHouse,
      houseMotto: monarch.houseMotto,
      title: `Late ${lateParentRank.rankTitle} of ${realmCleanName}`,
      role: 'Monarch',
      gender: lateParentMale ? 'male' : 'female',
      age: lateParentDeathYear - lateParentBirthYear,
      realmId: realm.id,
      prng,
    });
    lateSovereign.isAlive = false;
    lateSovereign.treasury = 0;
    lateSovereign.titleTier = lateParentRank.titleTier;
    lateSovereign.birthYear = lateParentBirthYear;
    lateSovereign.deathYear = lateParentDeathYear;
    const lateCtx = prng.pick(['natural', 'disease', 'war', 'accident'] as const);
    const lateDeath = pickContextualDeathCause(lateSovereign, lateCtx, () => prng.next());
    lateSovereign.causeOfDeath = lateDeath.cause;
    lateSovereign.deathCategory = lateDeath.category;
    lateSovereign.prestige = prng.range(340, 620);
    lateSovereign.coatOfArms = cloneCoatOfArmsData(sovereignArms);
    lateSovereign.isNobleHouse = true;
    lateSovereign.knownFatherId = royalFounder.id;
    royalFounder.children = [lateSovereign.id];

    if (lateParentMale) monarch.knownFatherId = lateSovereign.id;
    else monarch.motherId = lateSovereign.id;
    lateSovereign.children = [monarch.id];

    characters.push(royalFounder, lateSovereign, monarch);

    const consortMale = !monarchMale;
    const consortHouse = nameRegistry.nextHouseName(realm.culture, new Set([monarchHouse.toLowerCase()]));
    const consortName = nameRegistry.nextFirstName(
      realm.culture,
      consortMale ? 'Male' : 'Female',
      consortHouse,
      realm.id
    );
    const consortStyle = monarchRank.titleTier === 'Emperor'
      ? (consortMale ? `Prince Consort of ${realmCleanName}` : `Empress Consort of ${realmCleanName}`)
      : monarchRank.titleTier === 'King'
      ? (consortMale ? `Prince Consort of ${realmCleanName}` : `Queen Consort of ${realmCleanName}`)
      : (consortMale ? `Lord Consort of ${realmCleanName}` : `Lady Consort of ${realmCleanName}`);
    const consort: Character = generateStoryCharacter({
      id: `char_${charCounter++}`,
      name: `${consortName} of House ${consortHouse}`,
      houseName: consortHouse,
      houseMotto: generateHouseMotto(realm.culture, `${realm.id}_${consortHouse}_${settings.seed}`),
      title: consortStyle,
      role: 'Consort',
      gender: consortMale ? 'male' : 'female',
      age: Math.max(20, monarch.age + prng.range(-6, 4)),
      realmId: realm.id,
      spouseId: monarch.id,
      prng,
    });
    consort.titleTier = getLowerTitleTier(
      monarchRank.titleTier,
      monarchRank.isRoyalOrHigher ? 'Duke' : 'Baron'
    );
    consort.isNobleHouse = true;
    monarch.spouseId = consort.id;
    monarch.marriageYear = consort.marriageYear;
    characters.push(consort);

    // Give the Royal Consort's natal house a living kinsman so it does not vanish immediately upon consort's death
    const consortSibMale = prng.next() < 0.72;
    const consortSibFirst = nameRegistry.nextFirstName(realm.culture, consortSibMale ? 'Male' : 'Female', consortHouse, realm.id);
    const consortSib = generateStoryCharacter({
      id: `char_${charCounter++}`,
      name: `${consortSibFirst} of House ${consortHouse}`,
      houseName: consortHouse,
      houseMotto: consort.houseMotto,
      title: consortSibMale ? `Lord Kinsman of House ${consortHouse}` : `Lady Kinswoman of House ${consortHouse}`,
      role: 'Noble Scion',
      gender: consortSibMale ? 'male' : 'female',
      age: Math.max(18, Math.min(34, consort.age - prng.range(2, 12))),
      realmId: realm.id,
      liegeId: monarch.id,
      educationDomain: consortSibMale ? 'martial' : 'diplomacy',
      prng,
    });
    consortSib.titleTier = 'Baron';
    consortSib.isNobleHouse = true;
    characters.push(consortSib);

    const heirMale = prng.next() < 0.82;
    const heirName = nameRegistry.nextFirstName(
      realm.culture,
      heirMale ? 'Male' : 'Female',
      monarchHouse,
      realm.id
    );
    const heirStyle = getHeirStyleForRealm(
      realm,
      monarchRank.titleTier,
      heirMale ? 'male' : 'female'
    );
    const heirAge = prng.range(16, Math.max(17, Math.min(28, monarch.age - 18)));
    if (monarch.age - heirAge < 18) {
      monarch.age = heirAge + prng.range(18, 22);
      monarch.birthYear = 1042 - monarch.age;
    }
    const heir: Character = generateStoryCharacter({
      id: `char_${charCounter++}`,
      name: `${heirName} of House ${monarchHouse}`,
      houseName: monarchHouse,
      houseMotto: monarch.houseMotto,
      title: heirStyle.title,
      role: monarchRank.isRoyalOrHigher ? 'Crown Heir' : 'Heir',
      gender: heirMale ? 'male' : 'female',
      age: heirAge,
      realmId: realm.id,
      liegeId: monarch.id,
      statusTrait: monarchRank.isRoyalOrHigher ? 'Crown Heir' : undefined,
      prng,
    });
    heir.titleTier = heirStyle.titleTier;
    monarch.heirId = heir.id;
    heir.coatOfArms = monarch.coatOfArms ? cloneCoatOfArmsData(monarch.coatOfArms) : undefined;
    heir.isNobleHouse = true;
    heir.hasPersonalBanner = false;
    heir.knownFatherId = monarch.gender === 'male' ? monarch.id : consort.id;
    heir.motherId = monarch.gender === 'female' ? monarch.id : consort.id;
    monarch.children = [heir.id];
    consort.children = [heir.id];
    const earliestRoyalWedding = 1042 - Math.max(heir.age + 1, 5);
    monarch.marriageYear = Math.min(consort.marriageYear ?? earliestRoyalWedding, earliestRoyalWedding);
    consort.marriageYear = monarch.marriageYear;
    characters.push(heir);

    // Seed 1-2 Adult Royal Siblings sharing lateSovereign parent for deep dynastic collateral line
    const numRoyalSiblings = prng.next() < 0.65 ? 2 : 1;
    for (let rs = 0; rs < numRoyalSiblings; rs++) {
      const sibMale = rs === 0 ? true : prng.next() < 0.5;
      const sibName = nameRegistry.nextFirstName(realm.culture, sibMale ? 'Male' : 'Female', monarchHouse, realm.id);
      const sibAge = Math.max(20, Math.min(monarch.age + 3, monarch.age - prng.range(2, 9)));
      const sib = generateStoryCharacter({
        id: `char_${charCounter++}`,
        name: `${sibName} of House ${monarchHouse}`,
        houseName: monarchHouse,
        houseMotto: monarch.houseMotto,
        title: sibMale
          ? (monarchRank.isRoyalOrHigher ? `Prince of ${realmCleanName}` : `Kinsman of ${realmCleanName}`)
          : (monarchRank.isRoyalOrHigher ? `Princess of ${realmCleanName}` : `Kinswoman of ${realmCleanName}`),
        role: sibMale ? 'Cadet Prince' : 'Cadet Princess',
        gender: sibMale ? 'male' : 'female',
        age: sibAge,
        realmId: realm.id,
        liegeId: monarch.id,
        educationDomain: sibMale ? 'martial' : 'diplomacy',
        prng,
      });
      sib.titleTier = getLowerTitleTier(monarchRank.titleTier, 'Count');
      sib.isNobleHouse = true;
      sib.hasPersonalBanner = false;
      sib.coatOfArms = monarch.coatOfArms ? cloneCoatOfArmsData(monarch.coatOfArms) : undefined;
      if (lateParentMale) sib.knownFatherId = lateSovereign.id;
      else sib.motherId = lateSovereign.id;
      lateSovereign.children = lateSovereign.children || [];
      lateSovereign.children.push(sib.id);
      characters.push(sib);

      // Seed 1-2 children of the monarch's brother or sister (royal nieces and nephews, styled Prince/Princess)
      if (sibAge >= 23) {
        const numSibChildren = prng.next() < 0.45 ? 2 : 1;
        for (let sc = 0; sc < numSibChildren; sc++) {
          const nnMale = sc === 0 ? prng.next() < 0.52 : prng.next() < 0.48;
          const nnName = nameRegistry.nextFirstName(realm.culture, nnMale ? 'Male' : 'Female', monarchHouse, realm.id);
          const nnMaxAge = Math.max(2, Math.min(18, sibAge - 18));
          const nnAge = prng.range(Math.min(2, nnMaxAge), nnMaxAge);
          const nnChar = generateStoryCharacter({
            id: `char_${charCounter++}`,
            name: `${nnName} of House ${monarchHouse}`,
            houseName: monarchHouse,
            houseMotto: monarch.houseMotto,
            title: monarchRank.isRoyalOrHigher
              ? (nnMale ? `Prince of ${realmCleanName}` : `Princess of ${realmCleanName}`)
              : nnAge < 16
              ? `Child of House ${monarchHouse}`
              : nnMale
              ? `Scion of House ${monarchHouse}`
              : `Noble Daughter of House ${monarchHouse}`,
            role: monarchRank.isRoyalOrHigher
              ? (nnMale ? 'Cadet Prince' : 'Cadet Princess')
              : (nnAge < 16 ? 'Child' : 'Noble Scion'),
            gender: nnMale ? 'male' : 'female',
            age: nnAge,
            realmId: realm.id,
            liegeId: monarch.id,
            educationDomain: nnMale ? 'martial' : 'diplomacy',
            prng,
          });
          nnChar.titleTier = monarchRank.isRoyalOrHigher
            ? getLowerTitleTier(monarchRank.titleTier, 'Baron')
            : (nnAge < 16 ? 'Commoner' : 'Baron');
          nnChar.isNobleHouse = true;
          nnChar.hasPersonalBanner = false;
          nnChar.coatOfArms = monarch.coatOfArms ? cloneCoatOfArmsData(monarch.coatOfArms) : undefined;
          if (sibMale) nnChar.knownFatherId = sib.id;
          else nnChar.motherId = sib.id;
          sib.children = sib.children || [];
          sib.children.push(nnChar.id);
          characters.push(nnChar);
        }
      }
    }

    // ========================================================================
    // B. DECLARATIVE COURT ROSTER (High Council, Dignitaries & Retainers)
    // ========================================================================
    const COURT_BLUEPRINTS: CourtBlueprint[] = [
      // Ruling Family Members
      {
        role: monarchRank.isRoyalOrHigher ? 'Cadet Prince' : 'Child',
        titleGen: (male) =>
          monarchRank.isRoyalOrHigher
            ? (male ? `Prince of ${realmCleanName}` : `Princess of ${realmCleanName}`)
            : `Child of House ${monarchHouse}`,
        domain: 'martial',
        ageRange: [Math.min(13, Math.max(7, heir.age - 4)), Math.max(14, heir.age - 2)],
        tier: monarchRank.isRoyalOrHigher ? 'Count' : 'Baron',
        useRoyalHouse: true,
        maleChance: 1.0,
      },
      {
        role: monarchRank.isRoyalOrHigher ? 'Cadet Princess' : 'Child',
        titleGen: (male) =>
          monarchRank.isRoyalOrHigher
            ? (male ? `Prince of ${realmCleanName}` : `Princess of ${realmCleanName}`)
            : `Child of House ${monarchHouse}`,
        domain: 'diplomacy',
        ageRange: [Math.min(10, Math.max(4, heir.age - 7)), Math.max(11, heir.age - 5)],
        tier: monarchRank.isRoyalOrHigher ? 'Count' : 'Baron',
        useRoyalHouse: true,
        maleChance: 0.0,
        statusTrait: 'Favored Child',
      },
      {
        role: monarchRank.isRoyalOrHigher ? 'Royal Uncle' : 'Court Noble',
        titleGen: (male) =>
          male
            ? monarchRank.isRoyalOrHigher
              ? `Elder Kinsman & Arch-Regent of ${realmCleanName}`
              : `Elder Kinsman & Regent of ${realmCleanName}`
            : monarchRank.isRoyalOrHigher
            ? `Dowager Princess of ${realmCleanName}`
            : `Dowager Lady of ${realmCleanName}`,
        domain: 'stewardship',
        ageRange: [monarch.age + 6, monarch.age + 18],
        tier: monarchRank.isRoyalOrHigher ? 'Count' : 'Baron',
        useRoyalHouse: true,
        statusTrait: 'Regent',
      },

      // High Privy Council (Baronial Rank)
      {
        role: 'Chancellor',
        titleGen: () => `Grand Chancellor of ${realmCleanName}`,
        domain: 'diplomacy',
        ageRange: [38, 62],
        tier: 'Baron',
      },
      {
        role: 'Marshal',
        titleGen: () => `High Marshal of ${realmCleanName}`,
        domain: 'martial',
        ageRange: [35, 60],
        maleChance: 0.8,
        tier: 'Baron',
      },
      {
        role: 'Steward',
        titleGen: () => `High Steward of ${realmCleanName}`,
        domain: 'stewardship',
        ageRange: [34, 58],
        tier: 'Baron',
      },
      {
        role: 'Spymaster',
        titleGen: () => `Grand Spymaster of ${realmCleanName}`,
        domain: 'intrigue',
        ageRange: [30, 55],
        tier: 'Baron',
        setup: (courtier, { steward: s, prng: p }) => {
          if (s) {
            const reason = generateOrganicHookReason({
              holderName: courtier.name,
              holderRole: courtier.role,
              targetName: s.name,
              targetRole: s.role,
              targetTraits: s.personalityTraits,
              burgName: realmCleanName,
              prngNext: () => p.next(),
            });
            courtier.hooksHeld.push({ targetId: s.id, targetName: s.name, type: 'Strong', reason });
            s.hooksOnMe.push({ targetId: s.id, targetName: s.name, holderId: courtier.id, holderName: courtier.name, type: 'Strong', reason });
          }
        },
      },
      {
        role: 'Court Chaplain',
        titleGen: () => `${realmReligionObj?.clergyTitle || 'High Hierophant'} of ${realm.religion}`,
        domain: 'learning',
        ageRange: [42, 68],
        tier: 'Baron',
      },

      // Dignitaries & Retainers
      {
        role: 'Court Champion',
        titleGen: () => `Knight Champion of ${realmCleanName}`,
        domain: 'martial',
        ageRange: [24, 45],
        maleChance: 0.7,
        tier: 'Baron',
        statusTrait: 'Court Champion',
      },
      {
        role: 'Court Physician',
        titleGen: () => `Chief Physician to the Crown`,
        domain: 'learning',
        ageRange: [38, 64],
        tier: 'Commoner',
        statusTrait: 'Court Physician',
      },
      {
        role: 'Court Antiquarian',
        titleGen: () => `Grand Antiquarian & Lorekeeper`,
        domain: 'learning',
        ageRange: [45, 72],
        tier: 'Commoner',
        statusTrait: 'Grand Antiquarian',
      },
      {
        role: 'Grand Equerry',
        titleGen: () => `Grand Equerry of the Royal Stables`,
        domain: 'martial',
        ageRange: [28, 52],
        maleChance: 0.75,
        tier: 'Commoner',
      },
      {
        role: 'Royal Cupbearer',
        titleGen: () => `Royal Cupbearer to the Monarch`,
        domain: 'diplomacy',
        ageRange: [19, 32],
        tier: 'Commoner',
        statusTrait: 'Royal Cupbearer',
        setup: (courtier, { consort: c, prng: p }) => {
          // Predominantly heterosexual liaisons (~94%); rare discreet same-sex liaison (~6%)
          const isOppositeSex = Boolean(c && courtier.gender !== c.gender);
          const affairChance = isOppositeSex ? 0.35 : 0.04;
          if (c && p.next() < affairChance) {
            courtier.loverId = c.id;
            c.loverId = courtier.id;
            courtier.darkSecret = generateOrganicCharacterSecret({
              role: courtier.role,
              traits: courtier.personalityTraits,
              realmName: realm.name,
              burgName: realmCleanName,
              loverName: c.name,
              prngNext: () => p.next(),
            });
            courtier.darkSecretRevealed = false;
            c.darkSecret = generateOrganicCharacterSecret({
              role: c.role,
              traits: c.personalityTraits,
              realmName: realm.name,
              burgName: realmCleanName,
              loverName: courtier.name,
              prngNext: () => p.next(),
            });
            c.darkSecretRevealed = false;
          }
        },
      },
      {
        role: 'High Inquisitor',
        titleGen: () => `Grand Inquisitor of the Holy Pyre`,
        domain: 'intrigue',
        ageRange: [40, 65],
        tier: 'Baron',
        statusTrait: 'High Inquisitor',
      },
      {
        role: 'Court Jester',
        titleGen: () => `Chief Jester of the Court`,
        domain: 'diplomacy',
        ageRange: [22, 50],
        tier: 'Commoner',
        statusTrait: 'Court Jester',
      },
      {
        role: 'Dungeon Prisoner',
        titleGen: () => `Hostage of the High Oubliette`,
        ageRange: [22, 48],
        customMotto: 'Chains Do Not Bind the Soul',
        setup: (courtier, { monarch: m, prng: p }) => {
          courtier.rivalId = m.id;
          courtier.activeScheme = {
            type: 'Escape & Retribution',
            targetId: m.id,
            targetName: m.name,
            motive: 'Bribing jailors to escape the dungeon and lead a border uprising',
            progress: p.range(15, 60),
          };
        },
      },
      {
        role: 'Exiled Claimant',
        titleGen: () => `Pretender Claimant in Exile`,
        domain: 'intrigue',
        ageRange: [25, 45],
        customMotto: 'By Right of Ancient Blood',
        setup: (courtier, { monarch: m, prng: p }) => {
          courtier.activeScheme = {
            type: 'Fabricate Claim',
            targetId: m.id,
            targetName: m.name,
            motive: 'Presenting genealogical parchment scrolls to usurp ducal titles',
            progress: p.range(30, 70),
          };
        },
      },

      // Essential Commoners & Guilds
      {
        role: 'Master Artisan',
        titleGen: () => `Grandmaster of the Royal Forge`,
        domain: 'stewardship',
        ageRange: [32, 60],
        tier: 'Commoner',
        customHouseName: 'Guild of Armorers',
        customMotto: 'Iron Tempered by Fire and Blood',
        statusTrait: 'Master Craftsman',
        setup: (courtier) => {
          courtier.name = `${courtier.name.split(' ')[0]} the Master Smith`;
          courtier.baseStewardship = 16;
          courtier.baseMartial = 13;
        },
      },
      {
        role: 'Peasant Folk Hero',
        titleGen: (male) => (male ? `Tribune of the Greenwood` : `Maiden Champion of the Commons`),
        domain: 'martial',
        ageRange: [22, 44],
        tier: 'Commoner',
        customHouseName: '',
        customMotto: 'Bread, Justice & Liberty for All',
        statusTrait: 'Champion of the Commons',
        setup: (courtier, { inquisitor: inq }) => {
          courtier.name = `${courtier.name.split(' ')[0]} of the Greenwood`;
          courtier.baseProwess = 19;
          courtier.baseMartial = 15;
          courtier.baseDiplomacy = 14;
          if (inq) {
            courtier.rivalId = inq.id;
            inq.rivalId = courtier.id;
          }
        },
      },
      {
        role: 'Captain of the Guard',
        titleGen: () => `High Captain of the City Watch`,
        domain: 'martial',
        ageRange: [28, 54],
        tier: 'Commoner',
        maleChance: 0.75,
        customHouseName: '',
        customMotto: 'Vigilant in the Dark',
        statusTrait: 'Watch Captain',
        setup: (courtier, { marshal: m }) => {
          courtier.name = `${courtier.name.split(' ')[0]} the Stalwart`;
          courtier.baseMartial = 16;
          courtier.baseProwess = 17;
          if (m) courtier.liegeId = m.id;
        },
      },
      {
        role: 'Hedge Knight',
        titleGen: () => `Knight Errant of the Marches`,
        domain: 'martial',
        ageRange: [21, 46],
        tier: 'Commoner',
        maleChance: 0.8,
        customHouseName: 'Order of the Wandering Lance',
        customMotto: 'Honor Knows No Fief',
        statusTrait: 'Knight Errant',
        setup: (courtier) => {
          courtier.name = `Ser ${courtier.name.split(' ')[0]} of the Red Marches`;
          courtier.baseProwess = 18;
        },
      },
      {
        role: 'Smuggler King',
        titleGen: () => `Factor of the Shadow Wharves`,
        domain: 'intrigue',
        ageRange: [26, 52],
        tier: 'Commoner',
        customHouseName: 'The Night Syndicate',
        customMotto: 'Tides Flow, Coin Follows',
        statusTrait: 'Shadow Factor',
        setup: (courtier, { inquisitor: inq }) => {
          courtier.name = `${courtier.name.split(' ')[0]} the Shadow Broker`;
          courtier.baseIntrigue = 17;
          if (inq) courtier.rivalId = inq.id;
        },
      },
      {
        role: 'Village Bailiff',
        titleGen: () => `High Bailiff of the Crown Granaries`,
        domain: 'stewardship',
        ageRange: [34, 62],
        tier: 'Commoner',
        customHouseName: 'The Crown Yeomanry',
        customMotto: 'By Honest Sweat & Fertile Furrows',
        statusTrait: 'High Reeve',
        setup: (courtier, { steward: s }) => {
          courtier.name = `${courtier.name.split(' ')[0]} the Reeve`;
          courtier.baseStewardship = 15;
          if (s) courtier.liegeId = s.id;
        },
      },
    ];

    // Registry to cross-link courtiers (e.g., Spymaster hooks on Steward)
    const courtRegistry: Partial<Record<CourtRole, Character>> = {
      Monarch: monarch,
      Consort: consort,
      'Crown Heir': heir,
      Heir: heir,
    };

    for (const bp of COURT_BLUEPRINTS) {
      const isMale = prng.next() < (bp.maleChance ?? 0.75);
      const hName =
        bp.customHouseName ||
        (bp.useRoyalHouse
          ? monarchHouse
          : nameRegistry.nextHouseName(realm.culture, new Set([monarchHouse.toLowerCase()])));
      const fName = nameRegistry.nextFirstName(
        realm.culture,
        isMale ? 'Male' : 'Female',
        hName,
        realm.id
      );
      const motto = bp.customMotto || (bp.useRoyalHouse ? monarch.houseMotto : generateHouseMotto(realm.culture, `${realm.id}_${hName}_${bp.role}_${settings.seed}`));

      const courtier = generateStoryCharacter({
        id: `char_${charCounter++}`,
        name: `${fName} of House ${hName}`,
        houseName: hName,
        houseMotto: motto,
        title: bp.titleGen(isMale, realm.name),
        role: bp.role,
        gender: isMale ? 'male' : 'female',
        age: prng.range(bp.ageRange[0], bp.ageRange[1]),
        realmId: realm.id,
        liegeId: monarch.id,
        educationDomain: bp.domain,
        statusTrait: bp.statusTrait,
        prng,
      });

      if (bp.tier) {
        courtier.titleTier = getLowerTitleTier(monarchRank.titleTier, bp.tier);
      } else {
        courtier.titleTier = getLowerTitleTier(monarchRank.titleTier, 'Baron');
      }
      if (bp.tier === 'Commoner' || bp.customHouseName) {
        courtier.isNobleHouse = false;
        courtier.hasPersonalBanner = false;
        courtier.coatOfArms = undefined;
      }

      if (bp.setup) {
        bp.setup(courtier, {
          monarch,
          heir,
          consort,
          marshal: courtRegistry['Marshal'],
          steward: courtRegistry['Steward'],
          inquisitor: courtRegistry['High Inquisitor'],
          prng,
        });
      }

      if (
        bp.role === 'Child' ||
        bp.role === 'Cadet Prince' ||
        bp.role === 'Cadet Princess' ||
        bp.role === 'Royal Uncle' ||
        bp.role === 'Noble Scion' ||
        (bp.role === 'Court Noble' && bp.useRoyalHouse)
      ) {
        // Ruling family members share the House banner unless they form a cadet branch
        courtier.coatOfArms = monarch.coatOfArms ? cloneCoatOfArmsData(monarch.coatOfArms) : undefined;
        courtier.isNobleHouse = true;
        courtier.hasPersonalBanner = false;
      }

      if (bp.role === 'Royal Uncle' || (bp.role === 'Court Noble' && bp.useRoyalHouse)) {
        courtier.knownFatherId = royalFounder.id;
        royalFounder.children = royalFounder.children || [];
        if (!royalFounder.children.includes(courtier.id)) royalFounder.children.push(courtier.id);

        // Seed an Adult Royal Cousin descended from Royal Uncle
        const cousinMale = prng.next() < 0.72;
        const cousinName = nameRegistry.nextFirstName(realm.culture, cousinMale ? 'Male' : 'Female', monarchHouse, realm.id);
        const cousin = generateStoryCharacter({
          id: `char_${charCounter++}`,
          name: `${cousinName} of House ${monarchHouse}`,
          houseName: monarchHouse,
          houseMotto: monarch.houseMotto,
          title: cousinMale ? `Lord Cousin of ${realmCleanName}` : `Lady Cousin of ${realmCleanName}`,
          role: 'Noble Scion',
          gender: cousinMale ? 'male' : 'female',
          age: prng.range(19, Math.max(22, Math.min(34, courtier.age - 18))),
          realmId: realm.id,
          liegeId: monarch.id,
          educationDomain: cousinMale ? 'stewardship' : 'intrigue',
          prng,
        });
        cousin.titleTier = getLowerTitleTier(monarchRank.titleTier, 'Baron');
        cousin.isNobleHouse = true;
        cousin.hasPersonalBanner = false;
        cousin.coatOfArms = monarch.coatOfArms ? cloneCoatOfArmsData(monarch.coatOfArms) : undefined;
        cousin.knownFatherId = courtier.gender === 'male' ? courtier.id : undefined;
        cousin.motherId = courtier.gender === 'female' ? courtier.id : undefined;
        courtier.children = courtier.children || [];
        courtier.children.push(cousin.id);
        characters.push(cousin);
      }

      if (bp.role === 'Child' || bp.role === 'Cadet Prince' || bp.role === 'Cadet Princess' || bp.role === 'Noble Scion') {
        courtier.knownFatherId = monarch.gender === 'male' ? monarch.id : consort.id;
        courtier.motherId = monarch.gender === 'female' ? monarch.id : consort.id;
        monarch.children = monarch.children || [];
        if (!monarch.children.includes(courtier.id)) monarch.children.push(courtier.id);
        consort.children = consort.children || [];
        if (!consort.children.includes(courtier.id)) consort.children.push(courtier.id);
      }

      courtRegistry[bp.role] = courtier;
      characters.push(courtier);
    }

    // ========================================================================
    // C. FEUDAL PARTITIONING (Separate, Contiguous Royal Crown Duchy + Non-Enclosing Grand Duchies)
    // ========================================================================
    const royalDuchyId = `duchy_${realm.id}_crown`;
    const royalDuchyName = monarchRank.isRoyalOrHigher
      ? `Royal Duchy of ${realmCleanName}`
      : realm.name;

    // Build real county-to-county border adjacency from DualMesh cell neighbors
    const countyAdj = new Map<number, Set<number>>();
    const countyTouchesEdgeOrCoast = new Map<number, boolean>();
    for (let i = 0; i < numCounties; i++) {
      countyAdj.set(i, new Set());
      countyTouchesEdgeOrCoast.set(i, false);
    }
    for (const c of realmCells) {
      const cA = countyMap.get(c.index);
      if (cA === undefined) continue;
      if (c.isCoast) countyTouchesEdgeOrCoast.set(cA, true);
      for (const nIdx of r_neighbors[c.index] || []) {
        const cB = countyMap.get(nIdx);
        if (cB === undefined) {
          // Borders another realm or sea -> outer perimeter of realm
          countyTouchesEdgeOrCoast.set(cA, true);
        } else if (cB !== cA) {
          countyAdj.get(cA)!.add(cB);
          countyAdj.get(cB)!.add(cA);
        }
      }
    }

    const allNonCapitalCounties = Array.from({ length: numCounties - 1 }, (_, i) => i + 1);
    // Score non-capital counties by land quality (rivers, coast, fertile plains, size) + proximity to capital
    const countyQualityScore = (cIdx: number) => {
      const cCells = realmCells.filter((c) => countyMap.get(c.index) === cIdx);
      const riverCount = cCells.filter((c) => c.isRiver).length;
      const coastCount = cCells.filter((c) => c.isCoast).length;
      const fertileCount = cCells.filter((c) => c.reliefType === 'plain' || c.reliefType === 'hill').length;
      const perimeterBonus = countyTouchesEdgeOrCoast.get(cIdx) ? 14 : 0;
      const dist = Math.hypot(countySeeds[cIdx].x - countySeeds[0].x, countySeeds[cIdx].y - countySeeds[0].y);
      return cCells.length * 1.4 + riverCount * 3.2 + coastCount * 2.8 + fertileCount * 1.1 + perimeterBonus - dist * 0.14;
    };

    const countyRoles: Record<
      number,
      | { role: 'crown' }
      | { role: 'crown_demesne' }
      | { role: 'heir_county' }
      | { role: 'ducal_seat'; duchyIdx: number }
      | { role: 'vassal_county'; duchyIdx: number }
      | { role: 'direct_county' }
    > = {
      0: { role: 'crown' },
    };

    const reservedRoyalSet = new Set<number>([0]);

    // Pick Royal Duchy companion counties STRICTLY from counties bordering the Royal Duchy
    // so the Royal Duchy is always a single contiguous, separate heartland (never scattered or embedded).
    const pickBestAdjacentRoyalCounty = (): number | null => {
      const borderCandidates = new Set<number>();
      for (const rc of reservedRoyalSet) {
        for (const nb of countyAdj.get(rc) || []) {
          if (!reservedRoyalSet.has(nb)) borderCandidates.add(nb);
        }
      }
      const pool =
        borderCandidates.size > 0
          ? Array.from(borderCandidates)
          : allNonCapitalCounties.filter((c) => !reservedRoyalSet.has(c));
      if (pool.length === 0) return null;
      pool.sort((a, b) => countyQualityScore(b) - countyQualityScore(a));
      return pool[0];
    };

    if (allNonCapitalCounties.length >= 2) {
      const heirCountyIdx = pickBestAdjacentRoyalCounty();
      if (heirCountyIdx !== null) {
        countyRoles[heirCountyIdx] = { role: 'heir_county' };
        reservedRoyalSet.add(heirCountyIdx);
      }
    }
    if (allNonCapitalCounties.length >= 9) {
      const crownDemesneIdx = pickBestAdjacentRoyalCounty();
      if (crownDemesneIdx !== null) {
        countyRoles[crownDemesneIdx] = { role: 'crown_demesne' };
        reservedRoyalSet.add(crownDemesneIdx);
      }
    }

    const vassalNonCapitalCounties = allNonCapitalCounties.filter((cIdx) => !reservedRoyalSet.has(cIdx));

    // Compute Royal Duchy centroid so Grand Duchies are partitioned cleanly around it
    let royalCx = 0;
    let royalCy = 0;
    for (const rc of reservedRoyalSet) {
      royalCx += countySeeds[rc].x;
      royalCy += countySeeds[rc].y;
    }
    royalCx /= Math.max(1, reservedRoyalSet.size);
    royalCy /= Math.max(1, reservedRoyalSet.size);

    // Only Kingdoms/Empires create subordinate Grand Duchies; Sovereign Duchies, Counties, Tribes & City-States rule Counties directly
    // Every duchy is capped strictly at <= 3 counties (and compact <= 3 counties wide).
    const minDuchiesForCap3 = Math.ceil(vassalNonCapitalCounties.length / 3);
    const targetNumDuchies =
      !monarchRank.isRoyalOrHigher || vassalNonCapitalCounties.length === 0
        ? 0
        : vassalNonCapitalCounties.length === 1
        ? 1
        : Math.min(
            vassalNonCapitalCounties.length,
            Math.max(2, numDuchies, minDuchiesForCap3)
          );

    const duchyBuckets: number[][] = [];

    if (targetNumDuchies > 0 && vassalNonCapitalCounties.length > 0) {
      const remaining = new Set<number>(vassalNonCapitalCounties);
      const angularOrder = vassalNonCapitalCounties
        .map((cIdx) => ({
          cIdx,
          angle: Math.atan2(countySeeds[cIdx].y - royalCy, countySeeds[cIdx].x - royalCx),
        }))
        .sort((a, b) => a.angle - b.angle)
        .map((entry) => entry.cIdx);

      let bucketsRemaining = targetNumDuchies;
      while (remaining.size > 0) {
        const seedIdx = angularOrder.find((cIdx) => remaining.has(cIdx));
        if (seedIdx === undefined) break;

        const desiredSize = Math.min(
          3,
          Math.max(1, Math.ceil(remaining.size / Math.max(1, bucketsRemaining)))
        );
        const bucket: number[] = [seedIdx];
        remaining.delete(seedIdx);

        while (bucket.length < desiredSize && remaining.size > 0) {
          let sumX = 0;
          let sumY = 0;
          for (const bIdx of bucket) {
            sumX += countySeeds[bIdx].x;
            sumY += countySeeds[bIdx].y;
          }
          const cx = sumX / bucket.length;
          const cy = sumY / bucket.length;

          const adjCandidates = new Set<number>();
          for (const bIdx of bucket) {
            for (const nb of countyAdj.get(bIdx) || []) {
              if (remaining.has(nb)) adjCandidates.add(nb);
            }
          }
          const pool = adjCandidates.size > 0 ? Array.from(adjCandidates) : Array.from(remaining);
          pool.sort((a, b) => {
            // Prefer candidates touching multiple members in bucket (compact cluster <= 3 counties wide)
            const sharedA = bucket.filter((m) => countyAdj.get(m)?.has(a)).length;
            const sharedB = bucket.filter((m) => countyAdj.get(m)?.has(b)).length;
            if (sharedB !== sharedA) return sharedB - sharedA;
            const distA = Math.hypot(countySeeds[a].x - cx, countySeeds[a].y - cy);
            const distB = Math.hypot(countySeeds[b].x - cx, countySeeds[b].y - cy);
            return distA - distB;
          });
          const nextMember = pool[0];
          if (nextMember === undefined) break;
          bucket.push(nextMember);
          remaining.delete(nextMember);
        }

        // Pick the richest/largest county in this compact cluster as the Grand Duchy seat (index 0)
        bucket.sort((a, b) => countyQualityScore(b) - countyQualityScore(a));
        duchyBuckets.push(bucket);
        bucketsRemaining = Math.max(1, bucketsRemaining - 1);
      }
    }

    const effectiveNumDuchies = duchyBuckets.length;

    if (effectiveNumDuchies === 0) {
      for (const cIndex of vassalNonCapitalCounties) {
        countyRoles[cIndex] = { role: 'direct_county' };
      }
    } else {
      duchyBuckets.forEach((bucket, dIdx) => {
        bucket.forEach((cIndex, pos) => {
          if (pos === 0) {
            countyRoles[cIndex] = { role: 'ducal_seat', duchyIdx: dIdx };
          } else {
            countyRoles[cIndex] = { role: 'vassal_county', duchyIdx: dIdx };
          }
        });
      });
    }

    const createdDukes: (Character | undefined)[] = [];
    const duchyMeta: { id: string; name: string }[] = [];

    for (let dIdx = 0; dIdx < effectiveNumDuchies; dIdx++) {
      const dukeMale = prng.next() < 0.82;
      const dukeHouse = nameRegistry.nextHouseName(realm.culture, new Set([monarchHouse.toLowerCase()]));
      const dukeName = nameRegistry.nextFirstName(
        realm.culture,
        dukeMale ? 'Male' : 'Female',
        dukeHouse,
        realm.id
      );

      const duke = generateStoryCharacter({
        id: `char_${charCounter++}`,
        name: `${dukeName} of House ${dukeHouse}`,
        houseName: dukeHouse,
        houseMotto: generateHouseMotto(realm.culture, `${realm.id}_${dukeHouse}_${settings.seed}`),
        title: dukeMale ? `Duke of the Marches` : `Duchess of the Marches`,
        role: 'Vassal Duke',
        gender: dukeMale ? 'male' : 'female',
        age: prng.range(28, 62),
        realmId: realm.id,
        liegeId: monarch.id,
        educationDomain: 'martial',
        prng,
      });
      duke.titleTier = getLowerTitleTier(monarchRank.titleTier, 'Duke');
      duke.vassalIds = [];
      duke.coatOfArms = resolveUniqueHouseArms(dukeHouse, `duke_${realm.id}_${dukeHouse}_${settings.seed}`);
      createdDukes[dIdx] = duke;
      duchyMeta[dIdx] = { id: `duchy_${realm.id}_${dIdx + 1}`, name: `Duchy of ${dukeHouse}` };

      // Seed 3-generation pedigree for each beginning Ducal House (Grandparent -> Late Parent -> Duke)
      const ducalGpName = nameRegistry.nextFirstName(realm.culture, 'Male', dukeHouse, realm.id);
      const ducalGpDeath = 1042 - duke.age - prng.range(16, 30);
      const ducalGpBirth = ducalGpDeath - prng.range(54, 74);
      const ducalGrandparent: Character = generateStoryCharacter({
        id: `char_anc_${charCounter++}`,
        name: `${ducalGpName} the Elder of House ${dukeHouse}`,
        houseName: dukeHouse,
        houseMotto: duke.houseMotto,
        title: `Elder Duke of ${dukeHouse}`,
        role: 'Vassal Duke',
        gender: 'male',
        age: ducalGpDeath - ducalGpBirth,
        realmId: realm.id,
        prng,
      });
      ducalGrandparent.isAlive = false;
      ducalGrandparent.treasury = 0;
      ducalGrandparent.titleTier = 'Duke';
      ducalGrandparent.birthYear = ducalGpBirth;
      ducalGrandparent.deathYear = ducalGpDeath;
      const gpDeath = pickContextualDeathCause(ducalGrandparent, 'natural', () => prng.next());
      ducalGrandparent.causeOfDeath = gpDeath.cause;
      ducalGrandparent.deathCategory = gpDeath.category;
      ducalGrandparent.prestige = prng.range(280, 520);
      ducalGrandparent.isNobleHouse = true;

      const ducalAncName = nameRegistry.nextFirstName(realm.culture, 'Male', dukeHouse, realm.id);
      const ducalAncDeath = 1042 - prng.range(10, Math.max(12, Math.min(24, duke.age - 14)));
      const ducalAncBirth = ducalAncDeath - prng.range(52, 74);
      const ducalAncestor: Character = generateStoryCharacter({
        id: `char_anc_${charCounter++}`,
        name: `${ducalAncName} of House ${dukeHouse}`,
        houseName: dukeHouse,
        houseMotto: duke.houseMotto,
        title: `Late Duke of ${dukeHouse}`,
        role: 'Vassal Duke',
        gender: 'male',
        age: ducalAncDeath - ducalAncBirth,
        realmId: realm.id,
        prng,
      });
      ducalAncestor.isAlive = false;
      ducalAncestor.treasury = 0;
      ducalAncestor.titleTier = 'Duke';
      ducalAncestor.birthYear = ducalAncBirth;
      ducalAncestor.deathYear = ducalAncDeath;
      const ducalCtx = prng.pick(['natural', 'disease', 'war', 'accident'] as const);
      const ducalDeath = pickContextualDeathCause(ducalAncestor, ducalCtx, () => prng.next());
      ducalAncestor.causeOfDeath = ducalDeath.cause;
      ducalAncestor.deathCategory = ducalDeath.category;
      ducalAncestor.prestige = prng.range(240, 480);
      ducalAncestor.isNobleHouse = true;
      ducalAncestor.knownFatherId = ducalGrandparent.id;
      ducalGrandparent.children = [ducalAncestor.id];
      ducalAncestor.children = [duke.id];
      duke.knownFatherId = ducalAncestor.id;

      // Seed Ducal Adult Sibling + Pre-1042 Spouse + Heir so Ducal Houses start 3 generations deep
      const dukeSibMale = prng.next() < 0.75;
      const dukeSibName = nameRegistry.nextFirstName(realm.culture, dukeSibMale ? 'Male' : 'Female', dukeHouse, realm.id);
      const dukeSib = generateStoryCharacter({
        id: `char_${charCounter++}`,
        name: `${dukeSibName} of House ${dukeHouse}`,
        houseName: dukeHouse,
        houseMotto: duke.houseMotto,
        title: dukeSibMale ? `Lord of House ${dukeHouse}` : `Lady of House ${dukeHouse}`,
        role: 'Noble Scion',
        gender: dukeSibMale ? 'male' : 'female',
        age: Math.max(19, duke.age - prng.range(2, 8)),
        realmId: realm.id,
        liegeId: duke.id,
        educationDomain: 'martial',
        prng,
      });
      dukeSib.titleTier = 'Baron';
      dukeSib.isNobleHouse = true;
      dukeSib.coatOfArms = duke.coatOfArms ? cloneCoatOfArmsData(duke.coatOfArms) : undefined;
      dukeSib.knownFatherId = ducalAncestor.id;
      ducalAncestor.children.push(dukeSib.id);

      const dukeSpouseHouse = nameRegistry.nextHouseName(realm.culture, new Set([monarchHouse.toLowerCase(), dukeHouse.toLowerCase()]));
      const dukeSpouseName = nameRegistry.nextFirstName(realm.culture, dukeMale ? 'Female' : 'Male', dukeSpouseHouse, realm.id);
      const dukeSpouse = generateStoryCharacter({
        id: `char_${charCounter++}`,
        name: `${dukeSpouseName} of House ${dukeSpouseHouse}`,
        houseName: dukeSpouseHouse,
        houseMotto: generateHouseMotto(realm.culture, `${realm.id}_${dukeSpouseHouse}_${settings.seed}`),
        title: dukeMale ? `Duchess Consort of ${dukeHouse}` : `Lord Consort of ${dukeHouse}`,
        role: 'Consort',
        gender: dukeMale ? 'female' : 'male',
        age: Math.max(20, duke.age - prng.range(0, 5)),
        realmId: realm.id,
        liegeId: duke.id,
        spouseId: duke.id,
        prng,
      });
      dukeSpouse.titleTier = 'Baron';
      dukeSpouse.isNobleHouse = true;
      duke.spouseId = dukeSpouse.id;

      // Living sibling for dukeSpouse's natal house to prevent single-member house extinction
      const dukeSpSibMale = prng.next() < 0.7;
      const dukeSpSibFirst = nameRegistry.nextFirstName(realm.culture, dukeSpSibMale ? 'Male' : 'Female', dukeSpouseHouse, realm.id);
      const dukeSpSib = generateStoryCharacter({
        id: `char_${charCounter++}`,
        name: `${dukeSpSibFirst} of House ${dukeSpouseHouse}`,
        houseName: dukeSpouseHouse,
        houseMotto: dukeSpouse.houseMotto,
        title: dukeSpSibMale ? `Lord of House ${dukeSpouseHouse}` : `Lady of House ${dukeSpouseHouse}`,
        role: 'Noble Scion',
        gender: dukeSpSibMale ? 'male' : 'female',
        age: Math.max(18, Math.min(34, dukeSpouse.age - prng.range(2, 12))),
        realmId: realm.id,
        liegeId: duke.id,
        educationDomain: 'diplomacy',
        prng,
      });
      dukeSpSib.titleTier = 'Baron';
      dukeSpSib.isNobleHouse = true;
      characters.push(dukeSpSib);

      const dukeHeirAge = duke.age >= 35 ? prng.range(16, Math.min(28, duke.age - 18)) : Math.max(8, duke.age - 19);
      const dukeHeirMale = prng.next() < 0.78;
      const dukeHeirName = nameRegistry.nextFirstName(realm.culture, dukeHeirMale ? 'Male' : 'Female', dukeHouse, realm.id);
      const dukeHeir = generateStoryCharacter({
        id: `char_${charCounter++}`,
        name: `${dukeHeirName} of House ${dukeHouse}`,
        houseName: dukeHouse,
        houseMotto: duke.houseMotto,
        title: `Heir of ${dukeHouse}`,
        role: 'Vassal Heir',
        gender: dukeHeirMale ? 'male' : 'female',
        age: dukeHeirAge,
        realmId: realm.id,
        liegeId: duke.id,
        prng,
      });
      dukeHeir.titleTier = 'Baron';
      dukeHeir.isNobleHouse = true;
      dukeHeir.coatOfArms = duke.coatOfArms ? cloneCoatOfArmsData(duke.coatOfArms) : undefined;
      dukeHeir.knownFatherId = duke.gender === 'male' ? duke.id : dukeSpouse.id;
      dukeHeir.motherId = duke.gender === 'female' ? duke.id : dukeSpouse.id;
      duke.heirId = dukeHeir.id;
      duke.children = [dukeHeir.id];
      dukeSpouse.children = [dukeHeir.id];
      const dEarliestWed = 1042 - Math.max(dukeHeirAge + 1, 4);
      duke.marriageYear = Math.min(dukeSpouse.marriageYear ?? dEarliestWed, dEarliestWed);
      dukeSpouse.marriageYear = duke.marriageYear;

      characters.push(ducalGrandparent, ducalAncestor, duke, dukeSib, dukeSpouse, dukeHeir);
      monarch.vassalIds = monarch.vassalIds || [];
      monarch.vassalIds.push(duke.id);
    }

    for (let cIdx = 0; cIdx < numCounties; cIdx++) {
      const cCells = realmCells.filter((c) => countyMap.get(c.index) === cIdx);
      if (cCells.length === 0) continue;
      const countyId = `county_${countyCounter++}`;
      const isCapital = cIdx === 0;
      const roleInfo = countyRoles[cIdx] || { role: 'crown' };

      let bestCandidate = cCells[0];
      let bestSite = evaluateSettlementSite(bestCandidate.index, mesh, sim, settings.terrainSim.seaLevel);
      let bestAdjustedScore = -Infinity;

      // Enforce strong separation from all already-placed settlements (especially major cities)
      for (const cell of cCells) {
        const site = evaluateSettlementSite(cell.index, mesh, sim, settings.terrainSim.seaLevel);
        let minDist = Infinity;
        for (const existing of burgs) {
          const d = Math.hypot(cell.x - existing.x, cell.y - existing.y);
          if (d < minDist) minDist = d;
        }
        const spacingPenalty =
          minDist < 34 ? -5000 + minDist * 60 :
          minDist < 54 ? -450 + minDist * 6 :
          0;
        const adj = (site?.score ?? 0) + spacingPenalty;
        if (adj > bestAdjustedScore) {
          bestAdjustedScore = adj;
          bestCandidate = cell;
          bestSite = site;
        }
      }

      const burgCell = bestCandidate;
      let nearestMajorDist = Infinity;
      for (const existing of burgs) {
        if (existing.isCapital || existing.type === 'Royal Metropolis' || existing.type === 'Trade Port') {
          const d = Math.hypot(burgCell.x - existing.x, burgCell.y - existing.y);
          if (d < nearestMajorDist) nearestMajorDist = d;
        }
      }

      const burgId = `burg_${burgCounter++}`;
      const burgSiteHint = burgCell.isCoast
        ? 'coastal'
        : burgCell.reliefType === 'mountain' || burgCell.elevation > 0.55
        ? 'mountain'
        : burgCell.reliefType === 'forest'
        ? 'forest'
        : 'inland';
      // Derive county majority & minority culture organically from cell-level cultural diffusion
      const cultCellCounts = new Map<string, number>();
      const minCultCellCounts = new Map<string, number>();
      for (const cc of cCells) {
        if (cc.cultureId) cultCellCounts.set(cc.cultureId, (cultCellCounts.get(cc.cultureId) || 0) + 1);
        if (cc.minorityCultureId) minCultCellCounts.set(cc.minorityCultureId, (minCultCellCounts.get(cc.minorityCultureId) || 0) + 1);
      }
      const sortedCountyCults = Array.from(cultCellCounts.entries()).sort((a, b) => b[1] - a[1]);
      const pluralityCult =
        (sortedCountyCults[0]?.[0] && cultures.find((cu) => cu.id === sortedCountyCults[0][0])) ||
        (burgCell.cultureId && cultures.find((cu) => cu.id === burgCell.cultureId)) ||
        worldCultureObj;
      let countyCulture = isCapital ? realm.culture : pluralityCult?.name || realm.culture;
      const countyCultureObj = cultures.find((cu) => cu.name === countyCulture) || worldCultureObj;
      const totalCtyCells = Math.max(1, cCells.length);
      const runnerCultId =
        sortedCountyCults[1]?.[0] ||
        Array.from(minCultCellCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0];
      const runnerCultObj =
        runnerCultId && runnerCultId !== countyCultureObj?.id
          ? cultures.find((cu) => cu.id === runnerCultId)
          : undefined;
      const runnerCultShare = runnerCultId
        ? ((cultCellCounts.get(runnerCultId) || 0) + (minCultCellCounts.get(runnerCultId) || 0) * 0.55) / totalCtyCells
        : 0;
      const countyMinorityCulture = runnerCultObj && runnerCultShare >= 0.16 ? runnerCultObj : undefined;
      const burgCultObj =
        (burgCell.cultureId && cultures.find((cu) => cu.id === burgCell.cultureId)) || countyCultureObj;
      const burgCultureName = burgCultObj?.name || countyCulture;
      const burgMinCultObj =
        burgCell.minorityCultureId && burgCell.minorityCultureId !== burgCultObj?.id
          ? cultures.find((cu) => cu.id === burgCell.minorityCultureId)
          : countyMinorityCulture;
      const burgName = nameRegistry.nextBurgName(burgCultureName, burgSiteHint);

      const settlementSite = bestSite?.siteType || (burgCell.isCoast ? 'Estuary Harbor' : 'Crossroads');
      let burgType: Burg['type'] = isCapital
        ? 'Capital Citadel'
        : roleInfo.role === 'ducal_seat'
        ? (burgCell.isCoast ? 'Trade Port' : burgCell.reliefType === 'mountain' ? 'Border Fortress' : 'Royal Metropolis')
        : bestSite?.suggestedType || (burgCell.isCoast ? 'Trade Port' : burgCell.reliefType === 'mountain' ? 'Border Fortress' : 'Market Town');

      // Prevent major hubs from clustering right beside Capitals / Metropolises
      if (!isCapital && nearestMajorDist < 56 && (burgType === 'Royal Metropolis' || burgType === 'Trade Port')) {
        burgType = burgCell.isCoast ? 'Fishing Port' : 'Market Town';
      }

      const siteMultiplier = settlementSite === 'Estuary Harbor' ? 1.35 : settlementSite === 'River Confluence' ? 1.25 : 1.0;
      const habitability = computeBiomeClimateHabitability(burgCell, burgCell.index);
      const rawExports = deriveBurgExports(burgType, settlementSite, burgCell, prng);
      const countyMines = deriveGeographicMinesForBurg(
        { id: burgId, name: burgName, type: burgType, isCapital, exports: rawExports, settlementSite },
        burgCell,
        () => prng.next()
      );
      const exports = Array.from(
        new Set([...countyMines.map((m) => m.commodity), ...rawExports])
      ).slice(0, 4);
      const imports = deriveBurgImports(exports, burgCell, burgType);
      const mineSum = getBurgMiningSummary({ mines: countyMines } as Burg);
      const baseTierPop = isCapital
        ? prng.range(58000, 96000)
        : burgType === 'Royal Metropolis'
        ? prng.range(20000, 32000)
        : burgType === 'Trade Port'
        ? prng.range(11000, 21000)
        : prng.range(5500, 11500);
      const popScale = (isCapital ? Math.max(1.0, siteMultiplier * 0.92) : siteMultiplier) *
        (isCapital ? Math.max(0.32, habitability.popMultiplier) : habitability.popMultiplier) *
        mineSum.carryingCapMult;
      const population = Math.max(850, Math.round(baseTierPop * popScale));
      const garrisonCount = deriveBurgGarrison(burgType, population);
      const devLevel = isCapital
        ? prng.range(68, 92)
        : roleInfo.role === 'heir_county' || roleInfo.role === 'crown_demesne'
        ? prng.range(54, 78)
        : roleInfo.role === 'ducal_seat'
        ? prng.range(48, 72)
        : prng.range(30, 62);

      const burg: Burg = {
        id: burgId,
        name: burgName,
        x: burgCell.x,
        y: burgCell.y,
        population,
        stateId: realm.id,
        countyId,
        isCapital,
        type: burgType,
        tradeGood: canonicalizeTradeGood(exports[0] || bestSite?.tradeGoodSuggestion || prng.pick(TRADE_GOODS)),
        culture: burgCultureName,
        cultureId: burgCultObj?.id,
        minorityCulture: burgMinCultObj?.name,
        minorityCultureId: burgMinCultObj?.id,
        settlementSite,
        lore: `Seat of ${isCapital ? 'imperial dominion' : roleInfo.role === 'ducal_seat' ? 'ducal governance' : 'feudal governance'} founded at a natural ${settlementSite.toLowerCase()} commanding regional trade roads and waterways.`,
        developmentLevel: devLevel,
        buildings: ['slot_keep_1', 'slot_walls_1', 'slot_guildhall_1', 'slot_mill_1'],
        exports,
        imports,
        mines: countyMines.length > 0 ? countyMines : undefined,
        mineRoyaltyBonus: mineSum.monthlyTaxBonus,
        mineDevBonusYr: mineSum.devGrowthBonusYr,
        importFulfillment: prng.range(75, 96),
        garrisonCount,
        garrisonMax: Math.round(garrisonCount * 1.35),
        garrisonUpkeepGold: Math.round(garrisonCount * 0.005 * 10) / 10,
        garrisonUpkeepFood: Math.round(garrisonCount * 0.006 * 10) / 10,
        levyPool: Math.round(
          population *
            (isCapital
              ? 0.058
              : roleInfo.role === 'crown_demesne'
              ? 0.048
              : roleInfo.role === 'heir_county'
              ? 0.045
              : 0.042)
        ),
        leviesRaised: false,
        cellIndex: burgCell.index,
      };
      burgs.push(burg);

      if (isCapital) realm.capitalBurgId = burgId;

      for (const c of cCells) {
        c.countyId = countyId;
      }

      let vassalId = monarch.id;
      let countyFiefName = `County of ${burgName}`;
      let countyTier: 'Duchy' | 'County' = 'County';
      let countyDuchyId: string | undefined;
      let countyDuchyName: string | undefined;
      let countyRulerChar: Character = monarch;

      if (roleInfo.role === 'crown') {
        monarch.countyId = countyId;
        monarch.titleTier = monarchRank.titleTier;
        const sovereignStyle = `${monarchRank.rankTitle} of ${realmCleanName}`;
        if (monarchRank.isRoyalOrHigher) {
          const ducalStyle = monarch.gender === 'female' ? `Duchess of ${burgName}` : `Duke of ${burgName}`;
          monarch.title = `${sovereignStyle} & ${ducalStyle}`;
        } else {
          monarch.title = sovereignStyle;
        }
        burg.ownerId = monarch.id;
        burg.rulerTitle = monarch.title;
        vassalId = monarch.id;
        countyRulerChar = monarch;
        countyTier = monarchRank.titleTier === 'Count' ? 'County' : 'Duchy';
        countyDuchyId = monarchRank.isRoyalOrHigher ? royalDuchyId : undefined;
        countyDuchyName = monarchRank.isRoyalOrHigher ? `Royal Duchy of ${burgName}` : realm.name;
        countyFiefName = monarchRank.isRoyalOrHigher
          ? `Royal Duchy of ${burgName}`
          : monarchRank.titleTier === 'Duke'
          ? `Ducal Seat of ${burgName}`
          : `Seat of ${burgName}`;
      } else if (roleInfo.role === 'crown_demesne') {
        burg.ownerId = monarch.id;
        burg.rulerTitle = monarch.title;
        vassalId = monarch.id;
        countyRulerChar = monarch;
        countyTier = 'County';
        countyDuchyId = royalDuchyId;
        countyDuchyName = royalDuchyName;
        countyFiefName = `Crown County of ${burgName}`;
      } else if (roleInfo.role === 'heir_county') {
        const heirFiefStyle = getHeirStyleForRealm(realm, monarchRank.titleTier, heir.gender, burgName);
        heir.countyId = countyId;
        heir.titleTier = heirFiefStyle.titleTier;
        heir.liegeId = monarch.id;
        heir.title = heirFiefStyle.title;
        heir.hasPersonalBanner = true;
        monarch.vassalIds = monarch.vassalIds || [];
        if (!monarch.vassalIds.includes(heir.id)) monarch.vassalIds.push(heir.id);
        burg.ownerId = heir.id;
        burg.rulerTitle = heir.title;
        vassalId = heir.id;
        countyRulerChar = heir;
        countyTier = 'County';
        countyDuchyId = monarchRank.isRoyalOrHigher ? royalDuchyId : undefined;
        countyDuchyName = monarchRank.isRoyalOrHigher ? royalDuchyName : realm.name;
        countyFiefName = heirFiefStyle.fiefName || `Appanage County of ${burgName}`;
      } else if (roleInfo.role === 'ducal_seat') {
        const duke = createdDukes[roleInfo.duchyIdx] || createdDukes[0]!;
        duke.countyId = countyId;
        duke.title = duke.gender === 'female' ? `Duchess of ${burgName}` : `Duke of ${burgName}`;
        burg.ownerId = duke.id;
        burg.rulerTitle = duke.title;
        vassalId = duke.id;
        countyRulerChar = duke;
        countyTier = 'Duchy';
        countyFiefName = `Duchy of ${burgName}`;
        if (duchyMeta[roleInfo.duchyIdx]) {
          duchyMeta[roleInfo.duchyIdx].name = countyFiefName;
          countyDuchyId = duchyMeta[roleInfo.duchyIdx].id;
          countyDuchyName = countyFiefName;
        }
      } else {
        const hasDuchy = roleInfo.role === 'vassal_county' && createdDukes[roleInfo.duchyIdx];
        const ducalLiege = hasDuchy ? createdDukes[roleInfo.duchyIdx]! : monarch;
        if (hasDuchy && duchyMeta[roleInfo.duchyIdx]) {
          countyDuchyId = duchyMeta[roleInfo.duchyIdx].id;
          countyDuchyName = duchyMeta[roleInfo.duchyIdx].name;
        }
        const countMale = prng.next() < 0.82;
        const countHouse = nameRegistry.nextHouseName(countyCulture, new Set([monarchHouse.toLowerCase()]));
        const countName = nameRegistry.nextFirstName(
          countyCulture,
          countMale ? 'Male' : 'Female',
          countHouse,
          realm.id
        );
        const useEarlStyle = prng.next() < 0.48;
        const liegeTier: TitleTier = ducalLiege.titleTier || monarchRank.titleTier;
        const countyVassalStyle = getSubordinateVassalStyle(
          realm,
          liegeTier,
          countMale ? 'male' : 'female',
          burgName,
          'county_fief',
          useEarlStyle
        );

        const count = generateStoryCharacter({
          id: `char_${charCounter++}`,
          name: `${countName} of House ${countHouse}`,
          houseName: countHouse,
          houseMotto: generateHouseMotto(countyCulture, `${realm.id}_${countHouse}_${countyId}_${settings.seed}`),
          title: countyVassalStyle.title,
          role: countyVassalStyle.role,
          gender: countMale ? 'male' : 'female',
          age: prng.range(26, 62),
          realmId: realm.id,
          countyId,
          liegeId: ducalLiege.id,
          educationDomain: prng.next() > 0.5 ? 'stewardship' : 'martial',
          prng,
        });
        count.titleTier = countyVassalStyle.titleTier;
        count.isNobleHouse = countyVassalStyle.isNobleHouse;
        count.vassalIds = [];
        if (count.isNobleHouse) {
          count.coatOfArms = resolveUniqueHouseArms(
            countHouse,
            `count_${realm.id}_${countHouse}_${countyId}_${settings.seed}`
          );
        } else {
          count.coatOfArms = undefined;
        }

        // Seed 3-generation pedigree for each County Vassal (Grandparent -> Late Parent -> Vassal)
        const cntGpName = nameRegistry.nextFirstName(countyCulture, 'Male', countHouse, realm.id);
        const cntGpDeath = 1042 - count.age - prng.range(15, 28);
        const cntGpBirth = cntGpDeath - prng.range(52, 72);
        const cntGpStyle = getSubordinateVassalStyle(realm, liegeTier, 'male', burgName, 'county_fief', useEarlStyle);
        const cntGrandparent = generateStoryCharacter({
          id: `char_anc_${charCounter++}`,
          name: `${cntGpName} the Elder of House ${countHouse}`,
          houseName: countHouse,
          houseMotto: count.houseMotto,
          title: `Elder ${cntGpStyle.rankLabel} of ${burgName}`,
          role: cntGpStyle.role,
          gender: 'male',
          age: cntGpDeath - cntGpBirth,
          realmId: realm.id,
          countyId,
          prng,
        });
        cntGrandparent.isAlive = false;
        cntGrandparent.treasury = 0;
        cntGrandparent.titleTier = cntGpStyle.titleTier;
        cntGrandparent.birthYear = cntGpBirth;
        cntGrandparent.deathYear = cntGpDeath;
        const cntGpCause = pickContextualDeathCause(cntGrandparent, 'natural', () => prng.next());
        cntGrandparent.causeOfDeath = cntGpCause.cause;
        cntGrandparent.deathCategory = cntGpCause.category;
        cntGrandparent.isNobleHouse = cntGpStyle.isNobleHouse;

        const cntParentName = nameRegistry.nextFirstName(countyCulture, 'Male', countHouse, realm.id);
        const cntParentDeath = 1042 - prng.range(8, Math.max(10, Math.min(22, count.age - 14)));
        const cntParentBirth = cntParentDeath - prng.range(50, 70);
        const cntLateParent = generateStoryCharacter({
          id: `char_anc_${charCounter++}`,
          name: `${cntParentName} of House ${countHouse}`,
          houseName: countHouse,
          houseMotto: count.houseMotto,
          title: `Late ${cntGpStyle.rankLabel} of ${burgName}`,
          role: cntGpStyle.role,
          gender: 'male',
          age: cntParentDeath - cntParentBirth,
          realmId: realm.id,
          countyId,
          prng,
        });
        cntLateParent.isAlive = false;
        cntLateParent.treasury = 0;
        cntLateParent.titleTier = cntGpStyle.titleTier;
        cntLateParent.birthYear = cntParentBirth;
        cntLateParent.deathYear = cntParentDeath;
        const cntPCause = pickContextualDeathCause(cntLateParent, prng.pick(['natural', 'disease', 'war'] as const), () => prng.next());
        cntLateParent.causeOfDeath = cntPCause.cause;
        cntLateParent.deathCategory = cntPCause.category;
        cntLateParent.isNobleHouse = cntGpStyle.isNobleHouse;
        cntLateParent.knownFatherId = cntGrandparent.id;
        cntGrandparent.children = [cntLateParent.id];
        cntLateParent.children = [count.id];
        count.knownFatherId = cntLateParent.id;

        // Seed County Adult Sibling + Pre-1042 Spouse + Heir
        const cntSibMale = prng.next() < 0.72;
        const cntSibName = nameRegistry.nextFirstName(countyCulture, cntSibMale ? 'Male' : 'Female', countHouse, realm.id);
        const cntSib = generateStoryCharacter({
          id: `char_${charCounter++}`,
          name: `${cntSibName} of House ${countHouse}`,
          houseName: countHouse,
          houseMotto: count.houseMotto,
          title: cntSibMale ? `Kinsman of ${burgName}` : `Kinswoman of ${burgName}`,
          role: 'Noble Scion',
          gender: cntSibMale ? 'male' : 'female',
          age: Math.max(19, count.age - prng.range(2, 8)),
          realmId: realm.id,
          countyId,
          liegeId: count.id,
          educationDomain: 'stewardship',
          prng,
        });
        cntSib.titleTier = 'Baron';
        cntSib.isNobleHouse = countyVassalStyle.isNobleHouse;
        cntSib.knownFatherId = cntLateParent.id;
        cntLateParent.children.push(cntSib.id);

        const cntSpouseHouse = nameRegistry.nextHouseName(countyCulture, new Set([monarchHouse.toLowerCase(), countHouse.toLowerCase()]));
        const cntSpouseName = nameRegistry.nextFirstName(countyCulture, countMale ? 'Female' : 'Male', cntSpouseHouse, realm.id);
        const cntSpouse = generateStoryCharacter({
          id: `char_${charCounter++}`,
          name: `${cntSpouseName} of House ${cntSpouseHouse}`,
          houseName: cntSpouseHouse,
          houseMotto: generateHouseMotto(countyCulture, `${realm.id}_${cntSpouseHouse}_${settings.seed}`),
          title: countMale ? `Lady Consort of ${burgName}` : `Lord Consort of ${burgName}`,
          role: 'Consort',
          gender: countMale ? 'female' : 'male',
          age: Math.max(20, count.age - prng.range(0, 5)),
          realmId: realm.id,
          countyId,
          liegeId: count.id,
          spouseId: count.id,
          prng,
        });
        cntSpouse.titleTier = 'Baron';
        cntSpouse.isNobleHouse = countyVassalStyle.isNobleHouse;
        count.spouseId = cntSpouse.id;

        if (countyVassalStyle.isNobleHouse) {
          const cntSpSibFirst = nameRegistry.nextFirstName(countyCulture, 'Male', cntSpouseHouse, realm.id);
          const cntSpSib = generateStoryCharacter({
            id: `char_${charCounter++}`,
            name: `${cntSpSibFirst} of House ${cntSpouseHouse}`,
            houseName: cntSpouseHouse,
            houseMotto: cntSpouse.houseMotto,
            title: `Scion of House ${cntSpouseHouse}`,
            role: 'Noble Scion',
            gender: 'male',
            age: Math.max(18, Math.min(34, cntSpouse.age - prng.range(2, 12))),
            realmId: realm.id,
            countyId,
            liegeId: count.id,
            educationDomain: 'stewardship',
            prng,
          });
          cntSpSib.titleTier = 'Baron';
          cntSpSib.isNobleHouse = true;
          characters.push(cntSpSib);
        }

        const cntHeirAge = count.age >= 35 ? prng.range(15, Math.min(26, count.age - 18)) : Math.max(7, count.age - 19);
        const cntHeirMale = prng.next() < 0.78;
        const cntHeirName = nameRegistry.nextFirstName(countyCulture, cntHeirMale ? 'Male' : 'Female', countHouse, realm.id);
        const cntHeir = generateStoryCharacter({
          id: `char_${charCounter++}`,
          name: `${cntHeirName} of House ${countHouse}`,
          houseName: countHouse,
          houseMotto: count.houseMotto,
          title: `Heir of ${burgName}`,
          role: 'Vassal Heir',
          gender: cntHeirMale ? 'male' : 'female',
          age: cntHeirAge,
          realmId: realm.id,
          countyId,
          liegeId: count.id,
          prng,
        });
        cntHeir.titleTier = 'Baron';
        cntHeir.isNobleHouse = countyVassalStyle.isNobleHouse;
        cntHeir.knownFatherId = count.gender === 'male' ? count.id : cntSpouse.id;
        cntHeir.motherId = count.gender === 'female' ? count.id : cntSpouse.id;
        count.heirId = cntHeir.id;
        count.children = [cntHeir.id];
        cntSpouse.children = [cntHeir.id];
        const cEarliestWed = 1042 - Math.max(cntHeirAge + 1, 4);
        count.marriageYear = Math.min(cntSpouse.marriageYear ?? cEarliestWed, cEarliestWed);
        cntSpouse.marriageYear = count.marriageYear;

        characters.push(cntGrandparent, cntLateParent, count, cntSib, cntSpouse, cntHeir);

        ducalLiege.vassalIds = ducalLiege.vassalIds || [];
        ducalLiege.vassalIds.push(count.id);

        burg.ownerId = count.id;
        burg.rulerTitle = count.title;
        vassalId = count.id;
        countyRulerChar = count;
        countyTier = 'County';
        countyFiefName = countyVassalStyle.fiefName;
      }

      // Subordinate Baronies, Rural Villages & Market Towns (capped strictly at 3 baronies max per county)
      const candidateSubCells = cCells.filter((c) => c.index !== burgCell.index);
      const numSubBaronies = Math.min(
        2,
        Math.max(
          0,
          candidateSubCells.length >= 6
            ? 2
            : candidateSubCells.length >= 2
            ? 1
            : 0
        )
      );

      const scoredCandidates = candidateSubCells.map((cell) => {
        const distToCap = Math.hypot(cell.x - burgCell.x, cell.y - burgCell.y);
        let geoScore = 1.0;
        if (cell.isRiver) geoScore += 3.0;
        if (cell.isCoast) geoScore += 3.2;
        if (cell.reliefType === 'mountain' || cell.elevation > 0.55) geoScore += 1.6;
        if (cell.reliefType === 'forest') geoScore += 1.5;
        return { cell, distToCap, score: geoScore + distToCap * 0.08 };
      });
      scoredCandidates.sort((a, b) => b.score - a.score);

      const chosenBaronyCells: WorldCell[] = [];
      for (const cand of scoredCandidates) {
        if (chosenBaronyCells.length >= numSubBaronies) break;
        const tooCloseToExisting = burgs.some(
          (eb) => Math.hypot(cand.cell.x - eb.x, cand.cell.y - eb.y) < 26
        );
        const tooCloseToSiblings = chosenBaronyCells.some(
          (sc) => Math.hypot(cand.cell.x - sc.x, cand.cell.y - sc.y) < 24
        );
        if (!tooCloseToExisting && !tooCloseToSiblings) {
          chosenBaronyCells.push(cand.cell);
        }
      }

      // Ensure non-tiny counties always have at least 1 Baron/Mayor/Portmaster/Guildmaster vassal
      if (chosenBaronyCells.length === 0 && scoredCandidates.length > 0 && cCells.length > 2) {
        chosenBaronyCells.push(scoredCandidates[0].cell);
      }

      const baronyBurgIds: string[] = [burgId];

      for (const subCell of chosenBaronyCells) {
        const subBurgId = `burg_${burgCounter++}`;
        const subSiteHint = subCell.isCoast
          ? 'coastal'
          : subCell.reliefType === 'mountain' || subCell.elevation > 0.55
          ? 'mountain'
          : subCell.reliefType === 'forest'
          ? 'forest'
          : 'inland';
        const subBurgName = nameRegistry.nextBurgName(burg.culture, subSiteHint);

        let subSiteType: Burg['settlementSite'] = 'Fertile Basin';
        let subBurgType: Burg['type'] = 'Farming Village';

        if (subCell.isCoast) {
          subSiteType = 'Estuary Harbor';
          subBurgType = prng.next() > 0.45 ? 'Fishing Port' : 'Trade Port';
        } else if (subCell.isRiver) {
          subSiteType = 'River Confluence';
          subBurgType = prng.next() > 0.42 ? 'Market Town' : 'Farming Village';
        } else if (subCell.reliefType === 'mountain' || subCell.elevation > 0.55) {
          subSiteType = 'Mountain Pass';
          subBurgType = prng.next() > 0.4 ? 'Border Fortress' : 'Farming Village';
        } else {
          subSiteType = 'Fertile Basin';
          const roll = prng.next();
          subBurgType = roll < 0.58 ? 'Farming Village' : roll < 0.86 ? 'Market Town' : 'Ancient Sanctuary';
        }

        const subHab = computeBiomeClimateHabitability(subCell, subCell.index);
        const rawSubExports = deriveBurgExports(subBurgType, subSiteType, subCell, prng);
        const subMines = deriveGeographicMinesForBurg(
          { id: subBurgId, name: subBurgName, type: subBurgType, isCapital: false, exports: rawSubExports, settlementSite: subSiteType },
          subCell,
          () => prng.next()
        );
        const subExports = Array.from(
          new Set([...subMines.map((m) => m.commodity), ...rawSubExports])
        ).slice(0, 4);
        const subImports = deriveBurgImports(subExports, subCell, subBurgType);
        const subMineSum = getBurgMiningSummary({ mines: subMines } as Burg);
        const subPop = Math.max(
          550,
          Math.round(
            (subBurgType === 'Market Town' ? prng.range(2600, 6400) : prng.range(1100, 4200)) *
              subHab.popMultiplier *
              subMineSum.carryingCapMult
          )
        );
        const subGarrison = deriveBurgGarrison(subBurgType, subPop);
        const subDev = prng.range(22, 60);

        const isPort = subBurgType.includes('Port');
        const isMarket = subBurgType.includes('Market');
        const isCommercial = isPort || isMarket;
        const nobleMale = prng.next() < 0.82;
        const nobleHouse = nameRegistry.nextHouseName(countyCulture, new Set([monarchHouse.toLowerCase()]));
        const nobleName = nameRegistry.nextFirstName(
          countyCulture,
          nobleMale ? 'Male' : 'Female',
          nobleHouse,
          realm.id
        );

        const countyLiegeTier: TitleTier = countyRulerChar.titleTier || monarchRank.titleTier;
        const subKind: 'port' | 'market' | 'barony' = isPort ? 'port' : isMarket ? 'market' : 'barony';
        const subStyle = getSubordinateVassalStyle(
          realm,
          countyLiegeTier,
          nobleMale ? 'male' : 'female',
          subBurgName,
          subKind,
          prng.next() < 0.62
        );
        const subTitle = subStyle.title;
        const subRole = subStyle.role;
        const subTier = subStyle.titleTier;

        const subBaron = generateStoryCharacter({
          id: `char_${charCounter++}`,
          name: `${nobleName} of House ${nobleHouse}`,
          houseName: nobleHouse,
          houseMotto: generateHouseMotto(countyCulture, `${realm.id}_${nobleHouse}_${subBurgName}_${settings.seed}`),
          title: subTitle,
          role: subRole,
          gender: nobleMale ? 'male' : 'female',
          age: prng.range(22, 58),
          realmId: realm.id,
          countyId,
          liegeId: vassalId,
          educationDomain: isCommercial ? 'stewardship' : 'martial',
          prng,
        });

        subBaron.titleTier = subTier;
        subBaron.isNobleHouse = subTier === 'Baron' || (!isCommercial && subTier !== 'Commoner') || prng.next() < 0.55;
        if (!subBaron.isNobleHouse) {
          subBaron.name = `${nobleName} of Guildhouse ${nobleHouse}`;
          subBaron.houseName = `Guildhouse ${nobleHouse}`;
          subBaron.coatOfArms = undefined;
        }
        subBaron.hasPersonalBanner = subTier === 'Baron';
        subBaron.vassalIds = [];
        if (subBaron.isNobleHouse) {
          subBaron.coatOfArms = resolveUniqueHouseArms(
            nobleHouse,
            `baron_${realm.id}_${nobleHouse}_${subBurgName}_${settings.seed}`
          );
        }

        // Seed 3-generation pedigree for Barons & Mayors (Grandparent -> Late Parent -> Baron/Mayor)
        const subAncHouseDisplay = subBaron.isNobleHouse ? `of House ${nobleHouse}` : `of Guildhouse ${nobleHouse}`;
        const subGpName = nameRegistry.nextFirstName(countyCulture, 'Male', nobleHouse, realm.id);
        const subGpDeath = 1042 - subBaron.age - prng.range(15, 28);
        const subGpBirth = subGpDeath - prng.range(52, 70);
        const subGrandparent = generateStoryCharacter({
          id: `char_anc_${charCounter++}`,
          name: `${subGpName} ${subAncHouseDisplay}`,
          houseName: subBaron.houseName,
          houseMotto: subBaron.houseMotto,
          title: `Elder ${subStyle.rankLabel} of ${subBurgName}`,
          role: subRole,
          gender: 'male',
          age: subGpDeath - subGpBirth,
          realmId: realm.id,
          countyId,
          prng,
        });
        subGrandparent.isAlive = false;
        subGrandparent.treasury = 0;
        subGrandparent.titleTier = subTier;
        subGrandparent.birthYear = subGpBirth;
        subGrandparent.deathYear = subGpDeath;
        const subGpCause = pickContextualDeathCause(subGrandparent, 'natural', () => prng.next());
        subGrandparent.causeOfDeath = subGpCause.cause;
        subGrandparent.deathCategory = subGpCause.category;
        subGrandparent.isNobleHouse = subBaron.isNobleHouse;
        if (!subGrandparent.isNobleHouse) subGrandparent.coatOfArms = undefined;

        const subParentName = nameRegistry.nextFirstName(countyCulture, 'Male', nobleHouse, realm.id);
        const subParentDeath = 1042 - prng.range(8, Math.max(10, Math.min(20, subBaron.age - 14)));
        const subParentBirth = subParentDeath - prng.range(48, 68);
        const subLateParent = generateStoryCharacter({
          id: `char_anc_${charCounter++}`,
          name: `${subParentName} ${subAncHouseDisplay}`,
          houseName: subBaron.houseName,
          houseMotto: subBaron.houseMotto,
          title: `Late ${subStyle.rankLabel} of ${subBurgName}`,
          role: subRole,
          gender: 'male',
          age: subParentDeath - subParentBirth,
          realmId: realm.id,
          countyId,
          prng,
        });
        subLateParent.isAlive = false;
        subLateParent.treasury = 0;
        subLateParent.titleTier = subTier;
        subLateParent.birthYear = subParentBirth;
        subLateParent.deathYear = subParentDeath;
        const subPCause = pickContextualDeathCause(subLateParent, prng.pick(['natural', 'disease', 'accident'] as const), () => prng.next());
        subLateParent.causeOfDeath = subPCause.cause;
        subLateParent.deathCategory = subPCause.category;
        subLateParent.isNobleHouse = subBaron.isNobleHouse;
        if (!subLateParent.isNobleHouse) subLateParent.coatOfArms = undefined;
        subLateParent.knownFatherId = subGrandparent.id;
        subGrandparent.children = [subLateParent.id];
        subLateParent.children = [subBaron.id];
        subBaron.knownFatherId = subLateParent.id;

        characters.push(subGrandparent, subLateParent, subBaron);

        if (subBaron.isNobleHouse) {
          // Ensure every landed noble barony has at least 1 living kinsman/sibling so it cannot go extinct immediately
          const bSibMale = prng.next() < 0.7;
          const bSibFirst = nameRegistry.nextFirstName(countyCulture, bSibMale ? 'Male' : 'Female', nobleHouse, realm.id);
          const bSib = generateStoryCharacter({
            id: `char_${charCounter++}`,
            name: `${bSibFirst} of House ${nobleHouse}`,
            houseName: nobleHouse,
            houseMotto: subBaron.houseMotto,
            title: bSibMale ? `Kinsman of ${subBurgName}` : `Kinswoman of ${subBurgName}`,
            role: 'Noble Scion',
            gender: bSibMale ? 'male' : 'female',
            age: Math.max(18, Math.min(34, subBaron.age - prng.range(2, 12))),
            realmId: realm.id,
            countyId,
            liegeId: subBaron.id,
            educationDomain: 'martial',
            prng,
          });
          bSib.titleTier = 'Baron';
          bSib.isNobleHouse = true;
          bSib.knownFatherId = subLateParent.id;
          subLateParent.children = subLateParent.children || [];
          subLateParent.children.push(bSib.id);
          characters.push(bSib);
        }

        if (subBaron.isNobleHouse && subBaron.age >= 24 && !evaluateMarriageHindrance(subBaron).hindered) {
          const bSpHouse = countyRulerChar.houseName || monarchHouse;
          const bSpName = nameRegistry.nextFirstName(countyCulture, nobleMale ? 'Female' : 'Male', bSpHouse, realm.id);
          const bSpouse = generateStoryCharacter({
            id: `char_${charCounter++}`,
            name: `${bSpName} of House ${bSpHouse}`,
            houseName: bSpHouse,
            houseMotto: countyRulerChar.houseMotto || generateHouseMotto(countyCulture, `${realm.id}_${bSpHouse}_${settings.seed}`),
            title: nobleMale ? `Lady of ${subBurgName}` : `Lord Consort of ${subBurgName}`,
            role: 'Consort',
            gender: nobleMale ? 'female' : 'male',
            age: Math.max(19, subBaron.age - prng.range(0, 6)),
            realmId: realm.id,
            countyId,
            liegeId: subBaron.id,
            spouseId: subBaron.id,
            prng,
          });
          bSpouse.titleTier = 'Baron';
          bSpouse.isNobleHouse = true;
          subBaron.spouseId = bSpouse.id;
          const bWedYr = 1042 - Math.max(2, Math.min(subBaron.age - 19, 12));
          subBaron.marriageYear = bWedYr;
          bSpouse.marriageYear = bWedYr;
          characters.push(bSpouse);

          if (subBaron.age >= 32) {
            const bHeirAge = Math.max(8, Math.min(26, subBaron.age - prng.range(20, 26)));
            const bHeirMale = prng.next() < 0.78;
            const bHeirFirst = nameRegistry.nextFirstName(countyCulture, bHeirMale ? 'Male' : 'Female', nobleHouse, realm.id);
            const bHeir = generateStoryCharacter({
              id: `char_${charCounter++}`,
              name: `${bHeirFirst} of House ${nobleHouse}`,
              houseName: nobleHouse,
              houseMotto: subBaron.houseMotto,
              title: `Heir of ${subBurgName}`,
              role: bHeirAge < 16 ? 'Child' : 'Noble Scion',
              gender: bHeirMale ? 'male' : 'female',
              age: bHeirAge,
              realmId: realm.id,
              countyId,
              liegeId: subBaron.id,
              prng,
            });
            bHeir.titleTier = 'Baron';
            bHeir.isNobleHouse = true;
            bHeir.knownFatherId = subBaron.gender === 'male' ? subBaron.id : bSpouse.id;
            bHeir.motherId = subBaron.gender === 'female' ? subBaron.id : bSpouse.id;
            subBaron.heirId = bHeir.id;
            subBaron.children = [bHeir.id];
            bSpouse.children = [bHeir.id];
            characters.push(bHeir);
          }
        }

        countyRulerChar.vassalIds = countyRulerChar.vassalIds || [];
        countyRulerChar.vassalIds.push(subBaron.id);

        const subBurg: Burg = {
          id: subBurgId,
          name: subBurgName,
          x: subCell.x,
          y: subCell.y,
          population: subPop,
          stateId: realm.id,
          countyId,
          isCapital: false,
          type: subBurgType,
          tradeGood: canonicalizeTradeGood(subExports[0] || prng.pick(TRADE_GOODS)),
          culture: burg.culture,
          settlementSite: subSiteType,
          lore: `Feudal barony and rural fief nestled in the ${subSiteType.toLowerCase()} of ${subBurgName}, sworn in fealty to ${countyRulerChar.name}.`,
          developmentLevel: subDev,
          buildings: ['slot_keep_1', 'slot_walls_1'],
          exports: subExports,
          imports: subImports,
          mines: subMines.length > 0 ? subMines : undefined,
          mineRoyaltyBonus: subMineSum.monthlyTaxBonus,
          mineDevBonusYr: subMineSum.devGrowthBonusYr,
          importFulfillment: prng.range(70, 92),
          garrisonCount: subGarrison,
          garrisonMax: Math.round(subGarrison * 1.3),
          garrisonUpkeepGold: Math.round(subGarrison * 0.005 * 10) / 10,
          garrisonUpkeepFood: Math.round(subGarrison * 0.006 * 10) / 10,
          levyPool: Math.round(subPop * 0.038),
          leviesRaised: false,
          cellIndex: subCell.index,
          ownerId: subBaron.id,
          rulerTitle: subBaron.title,
        };

        burgs.push(subBurg);
        baronyBurgIds.push(subBurgId);
      }

      counties.push({
        id: countyId,
        name: countyFiefName,
        realmId: realm.id,
        rulerId: vassalId,
        capitalBurgId: burgId,
        cellIndices: cCells.map((c) => c.index),
        development: devLevel,
        tradition: `Feudal fiefdom bound by ancient chivalric oaths to ${realm.name}`,
        culture: countyCulture,
        cultureId: countyCultureObj?.id,
        minorityCulture: countyMinorityCulture?.name,
        minorityCultureId: countyMinorityCulture?.id,
        tier: countyTier,
        duchyId: countyDuchyId,
        duchyName: countyDuchyName,
        baronyBurgIds,
        coatOfArms: countyRulerChar.coatOfArms ? cloneCoatOfArmsData(countyRulerChar.coatOfArms) : undefined,
      });
      realm.countyIds.push(countyId);
    }

    // Ensure realm capital strictly outscales non-capital cities in the same realm
    const capBurg = burgs.find((b) => b.id === realm.capitalBurgId);
    if (capBurg) {
      let maxNonCapPop = 0;
      for (const b of burgs) {
        if (b.stateId === realm.id && !b.isCapital && b.population > maxNonCapPop) {
          maxNonCapPop = b.population;
        }
      }
      if (maxNonCapPop > 0 && capBurg.population < Math.round(maxNonCapPop * 1.45)) {
        capBurg.population = Math.round(maxNonCapPop * 1.45);
        capBurg.garrisonCount = deriveBurgGarrison(capBurg.type, capBurg.population);
        capBurg.garrisonMax = Math.round(capBurg.garrisonCount * 1.35);
        capBurg.levyPool = Math.round(capBurg.population * 0.058);
      }
    }
  }

  // Guarantee zero orphaned cultures even when cultureCount exceeds realmCount by anchoring excess cultures onto frontier burgs/counties
  const settledCultureSet = new Set<string>([
    ...realms.map((r) => r.culture),
    ...burgs.map((b) => b.culture),
  ]);
  const orphanedCultures = cultures.filter((cu) => !settledCultureSet.has(cu.name));
  if (orphanedCultures.length > 0) {
    const candidateFrontierBurgs = burgs
      .filter((b) => !b.isCapital)
      .sort((a, b) => a.population - b.population);
    const rehomedCountyIds = new Set<string>();
    for (const cu of orphanedCultures) {
      const targetBurg =
        candidateFrontierBurgs.find((b) => {
          if (rehomedCountyIds.has(b.countyId)) return false;
          const cell = b.cellIndex !== undefined ? cells[b.cellIndex] : undefined;
          return cell ? matchesCultureAffinity(cu, inferCellAffinity(cell)) : false;
        }) ||
        candidateFrontierBurgs.find((b) => !rehomedCountyIds.has(b.countyId)) ||
        burgs.find((b) => !b.isCapital) ||
        burgs[0];
      if (!targetBurg) continue;
      rehomedCountyIds.add(targetBurg.countyId);
      const countyObj = counties.find((ct) => ct.id === targetBurg.countyId);
      for (const b of burgs) {
        if (b.countyId === targetBurg.countyId) {
          b.culture = cu.name;
          if (!b.isCapital) {
            const bCell = b.cellIndex !== undefined ? cells[b.cellIndex] : undefined;
            const hint = bCell?.isCoast
              ? 'coastal'
              : bCell?.reliefType === 'mountain' || (bCell?.elevation ?? 0) > 0.55
              ? 'mountain'
              : bCell?.reliefType === 'forest'
              ? 'forest'
              : 'inland';
            const oldBurgName = b.name;
            b.name = nameRegistry.nextBurgName(cu.name, hint);
            if (countyObj && countyObj.capitalBurgId === b.id) {
              countyObj.name = countyObj.name.replace(/\bof\s+.+$/i, `of ${b.name}`);
              const countyRuler = characters.find((ch) => ch.id === countyObj.rulerId);
              if (countyRuler && oldBurgName) {
                countyRuler.title = countyRuler.title.replace(oldBurgName, b.name);
              }
            }
            if (b.rulerTitle && oldBurgName) {
              b.rulerTitle = b.rulerTitle.replace(oldBurgName, b.name);
            }
          }
        }
      }
      if (countyObj) {
        countyObj.culture = cu.name;
        countyObj.cultureId = cu.id;
        countyObj.tradition = `Frontier march of ${cu.name} customs bound by fealty to ${realms.find((r) => r.id === countyObj.realmId)?.name || 'the Crown'}`;
      }
      settledCultureSet.add(cu.name);
    }
  }

  // Consolidate solo courtier noble houses onto established noble houses in their realm so courts reflect real dynasties
  const livingByHouse = new Map<string, Character[]>();
  for (const ch of characters) {
    if (ch.isAlive === false) continue;
    const hKey = (ch.houseName || '').trim();
    if (!hKey) continue;
    const arr = livingByHouse.get(hKey) || [];
    arr.push(ch);
    livingByHouse.set(hKey, arr);
  }
  for (const ch of characters) {
    if (ch.isAlive === false) continue;
    const hKey = (ch.houseName || '').trim();
    const members = hKey ? livingByHouse.get(hKey) || [] : [];
    const isDisposableSoloCourtier =
      members.length === 1 &&
      ch.titleTier !== 'Commoner' &&
      ch.isNobleHouse !== false &&
      ch.role !== 'Monarch' &&
      ch.role !== 'Vassal Duke' &&
      ch.role !== 'Vassal Count' &&
      ch.role !== 'Vassal Baron' &&
      !ch.houseName?.startsWith('Guild') &&
      !ch.houseName?.startsWith('Syndicate') &&
      !ch.houseName?.startsWith('Yeomanry') &&
      !ch.houseName?.startsWith('Order of') &&
      !ch.houseName?.startsWith('Citadel') &&
      !ch.houseName?.startsWith('The ');
    if (isDisposableSoloCourtier) {
      const peerHouseChar = characters.find(
        (p) =>
          p.id !== ch.id &&
          p.isAlive !== false &&
          p.realmId === ch.realmId &&
          p.isNobleHouse !== false &&
          p.houseName &&
          (livingByHouse.get(p.houseName.trim())?.length || 0) >= 2 &&
          (p.role === 'Vassal Duke' || p.role === 'Vassal Count')
      );
      if (peerHouseChar) {
        const firstPart = (ch.name || '').split(' of ')[0].split(' ')[0] || 'Aelric';
        ch.houseName = peerHouseChar.houseName;
        ch.houseMotto = peerHouseChar.houseMotto;
        ch.name = `${firstPart} of House ${peerHouseChar.houseName}`;
        ch.isNobleHouse = true;
        livingByHouse.get(peerHouseChar.houseName.trim())?.push(ch);
      } else {
        ch.isNobleHouse = false;
        ch.hasPersonalBanner = false;
        ch.coatOfArms = undefined;
      }
    }
  }

  // Final heraldry uniqueness & consistency pass across all noble houses and counties
  for (const ch of characters) {
    if (ch.isNobleHouse !== false && ch.houseName && !ch.houseName.startsWith('Guildhouse ')) {
      ch.coatOfArms = resolveUniqueHouseArms(
        ch.houseName,
        `house_${ch.realmId}_${ch.houseName}_${settings.seed}`,
        ch.role === 'Monarch'
      );
    }
  }
  for (const cty of counties) {
    const rulerChar = characters.find((ch) => ch.id === cty.rulerId);
    if (rulerChar?.coatOfArms) {
      cty.coatOfArms = cloneCoatOfArmsData(rulerChar.coatOfArms);
    }
  }

  // Bind Cultures first (so realms/counties/burgs/characters carry cultureId & successionLaw),
  // then set Holy Sites and bind religionId / centerBurgId / realmReligionId across entities
  bindProceduralCulturesToWorld({
    cultures,
    realms,
    counties,
    burgs,
    characters,
  } as WorldState);
  bindProceduralReligionsToWorld({
    religions,
    burgs,
    realms,
    counties,
    characters,
  } as WorldState);
  computeCultureLanguageInteractions({
    cultures,
    realms,
    counties,
    burgs,
    cells,
    mesh: { r_neighbors },
    religions,
  });
  ensureBeliefSystemsInitialized({
    settings,
    currentYear: settings.year || 1042,
    religions,
    cultures,
    realms,
    counties,
    burgs,
    characters,
    cells,
    history: [],
  } as unknown as WorldState);

  // 4a-bis. Randomize per-realm laws based on government type, culture, and religion
  for (const r of realms) {
    const rCult = cultures.find((c) => c.id === r.cultureId || c.name === r.culture);
    const rRel = religions.find((rel) => rel.id === r.religionId || rel.name === r.religion);
    const compiledCult = CultureEngine.getCompiledCulture({ cultures } as WorldState, rCult?.id || r.culture);
    const compiledRel = ReligionEngine.getCompiledReligion({ religions } as WorldState, rRel?.id || r.religion);
    const genLaws = generateGovernmentRealmLaws(
      r.government,
      compiledCult,
      compiledRel,
      () => prng.next()
    );
    r.realmLaws = genLaws;
    r.successionLaw = genLaws.succession;
  }

  // 4b. Trade Network Generation
  const tradeNetwork = generateTradeNetwork(mesh, sim, burgs, realms, settings.terrainSim.seaLevel, prng);

  // Ensure any settlements spawned by generateTradeNetwork use unique, culturally matched names
  for (const b of burgs) {
    if (b.ownerId) {
      nameRegistry.reserveName(b.name, 'settlement');
      continue;
    }
    const bRealm = realms.find((r) => r.id === b.stateId);
    const bCell = b.cellIndex !== undefined ? cells[b.cellIndex] : undefined;
    const hint = bCell?.isCoast
      ? 'coastal'
      : bCell?.reliefType === 'mountain' || (bCell?.elevation ?? 0) > 0.55
      ? 'mountain'
      : bCell?.reliefType === 'forest'
      ? 'forest'
      : 'inland';
    const targetCulture = b.culture || bRealm?.culture;
    if (!b.name || nameRegistry.isNameUsed(b.name, 'settlement') || nameRegistry.isNameUsed(b.name, 'realm')) {
      b.name = nameRegistry.nextBurgName(targetCulture, hint);
    } else {
      nameRegistry.reserveName(b.name, 'settlement');
    }
  }

  if (tradeNetwork.cellPopulationDensity && tradeNetwork.cellTrafficVolume) {
    for (let i = 0; i < cells.length; i++) {
      cells[i].populationDensity = tradeNetwork.cellPopulationDensity[i] || 0;
      cells[i].trafficVolume = tradeNetwork.cellTrafficVolume[i] || 0;
    }
  }

  for (const hub of tradeNetwork.tradeHubs) {
    const b = burgs.find((x) => x.id === hub.burgId);
    if (b) {
      b.connectedRouteCount = hub.connectedRoutesCount;
      b.tradeVolume = hub.totalTradeVolume;
    }
  }

  // Organic multi-source religious propagation across cells, trade corridors, and cultural homelands
  distributeReligionsSpatially(
    {
      religions,
      cultures,
      cells,
      mesh,
      burgs,
      counties,
      realms,
      characters,
      settings,
    } as WorldState,
    () => prng.next()
  );

  // 4c. Assign Local Lords to all trade-spawned settlements
  for (const b of burgs) {
    if (!b.ownerId) {
      const bCounty = counties.find((c) => c.id === b.countyId) || counties.find((c) => c.realmId === b.stateId) || counties[0];
      const bRealm = realms.find((r) => r.id === b.stateId) || realms[0];
      const countRuler = characters.find((c) => c.id === bCounty?.rulerId);
      const localCulture = b.culture || bCounty?.culture || bRealm.culture;
      const bCultureObj = cultures.find((c) => c.name === localCulture);
      const cultPreset =
        getActiveCulturePresets().find((c) => c.name === localCulture) ||
        getActiveCulturePresets().find(
          (c) => (c as { linguisticFamily?: string }).linguisticFamily === bCultureObj?.linguisticFamily
        ) ||
        prng.pick(getActiveCulturePresets());
      const male = prng.next() < 0.82;
      const hName: string = nameRegistry.nextHouseName(localCulture);
      const fName: string = nameRegistry.nextFirstName(
        localCulture,
        male ? 'Male' : 'Female',
        hName,
        bRealm.id
      );

      const liegeChar = countRuler || characters.find((c) => c.id === bRealm.rulerId);
      const liegeTier: TitleTier = liegeChar?.titleTier || getRealmSovereignRank(bRealm).titleTier;
      const localKind: 'port' | 'market' | 'barony' = b.type.includes('Port')
        ? 'port'
        : b.type.includes('Market')
        ? 'market'
        : 'barony';
      const subStyle = getSubordinateVassalStyle(
        bRealm,
        liegeTier,
        male ? 'male' : 'female',
        b.name,
        localKind,
        prng.next() >= 0.7
      );

      if (localKind === 'port' || localKind === 'market') {
        const isPort = localKind === 'port';
        const municipalLord = generateStoryCharacter({
          id: `char_${charCounter++}`,
          name: `${fName} of ${isPort ? 'Guildhouse' : 'Syndicate'} ${hName}`,
          houseName: `${isPort ? 'Guildhouse' : 'Syndicate'} ${hName}`,
          houseMotto: isPort ? 'Safe Harbor & Wealth by Water' : 'Fair Scales & Honest Ledger',
          title: subStyle.title,
          role: subStyle.role,
          gender: male ? 'male' : 'female',
          age: prng.range(30, 60),
          realmId: bRealm.id,
          countyId: bCounty.id,
          liegeId: countRuler?.id || bRealm.rulerId,
          educationDomain: 'stewardship',
          prng,
        });
        municipalLord.titleTier = subStyle.titleTier;
        municipalLord.isNobleHouse = false;
        municipalLord.hasPersonalBanner = false;
        municipalLord.coatOfArms = undefined;
        characters.push(municipalLord);
        b.ownerId = municipalLord.id;
        b.rulerTitle = municipalLord.title;
      } else if (b.type.includes('Hamlet') || b.type.includes('Fortress')) {
        const castellan = generateStoryCharacter({
          id: `char_${charCounter++}`,
          name: `${fName} of House ${hName}`,
          houseName: hName,
          houseMotto: generateHouseMotto(localCulture, `${bRealm.id}_${hName}_${b.id}_${settings.seed}`),
          title: subStyle.title,
          role: subStyle.role,
          gender: male ? 'male' : 'female',
          age: prng.range(26, 52),
          realmId: bRealm.id,
          countyId: bCounty.id,
          liegeId: countRuler?.id || bRealm.rulerId,
          educationDomain: 'martial',
          prng,
        });
        castellan.titleTier = subStyle.titleTier;
        castellan.isNobleHouse = subStyle.isNobleHouse;
        castellan.hasPersonalBanner = subStyle.isNobleHouse;
        if (castellan.isNobleHouse) {
          castellan.coatOfArms = resolveUniqueHouseArms(
            hName,
            `castellan_${bRealm.id}_${hName}_${b.id}_${settings.seed}`
          );
        } else {
          castellan.coatOfArms = undefined;
        }
        characters.push(castellan);
        if (castellan.isNobleHouse) {
          const castSibFirst = nameRegistry.nextFirstName(bRealm.culture, 'Male', hName, bRealm.id);
          const castSib = generateStoryCharacter({
            id: `char_${charCounter++}`,
            name: `${castSibFirst} of House ${hName}`,
            houseName: hName,
            houseMotto: castellan.houseMotto,
            title: `Kinsman of ${b.name}`,
            role: 'Noble Scion',
            gender: 'male',
            age: Math.max(18, Math.min(34, castellan.age - prng.range(2, 12))),
            realmId: bRealm.id,
            countyId: bCounty.id,
            liegeId: castellan.id,
            educationDomain: 'martial',
            prng,
          });
          castSib.titleTier = 'Baron';
          castSib.isNobleHouse = true;
          characters.push(castSib);
        }
        if (castellan.isNobleHouse && castellan.age >= 24 && !evaluateMarriageHindrance(castellan).hindered) {
          const cSpHouse = countRuler?.isNobleHouse !== false && countRuler?.houseName ? countRuler.houseName : hName;
          const cSpName = nameRegistry.nextFirstName(bRealm.culture, male ? 'Female' : 'Male', cSpHouse, bRealm.id);
          const cSpouse = generateStoryCharacter({
            id: `char_${charCounter++}`,
            name: `${cSpName} of House ${cSpHouse}`,
            houseName: cSpHouse,
            houseMotto: countRuler?.houseMotto || generateHouseMotto(localCulture, `${bRealm.id}_${cSpHouse}_${settings.seed}`),
            title: male ? `Lady of ${b.name}` : `Lord Consort of ${b.name}`,
            role: 'Consort',
            gender: male ? 'female' : 'male',
            age: Math.max(19, castellan.age - prng.range(0, 5)),
            realmId: bRealm.id,
            countyId: bCounty.id,
            liegeId: castellan.id,
            spouseId: castellan.id,
            prng,
          });
          cSpouse.titleTier = 'Baron';
          cSpouse.isNobleHouse = true;
          castellan.spouseId = cSpouse.id;
          const cWedYr = 1042 - Math.max(2, Math.min(castellan.age - 19, 10));
          castellan.marriageYear = cWedYr;
          cSpouse.marriageYear = cWedYr;
          characters.push(cSpouse);
        }
        b.ownerId = castellan.id;
        b.rulerTitle = castellan.title;
      } else {
        const reeve = generateStoryCharacter({
          id: `char_${charCounter++}`,
          name: `${fName} the Bailiff`,
          houseName: `Yeomanry of ${b.name}`,
          houseMotto: 'Plow, Hearth & Sovereign Law',
          title: subStyle.titleTier === 'Commoner' ? `Village Bailiff of ${b.name}` : subStyle.title,
          role: subStyle.titleTier === 'Commoner' ? 'Village Bailiff' : subStyle.role,
          gender: male ? 'male' : 'female',
          age: prng.range(30, 60),
          realmId: bRealm.id,
          countyId: bCounty.id,
          liegeId: countRuler?.id || bRealm.rulerId,
          educationDomain: 'stewardship',
          prng,
        });
        reeve.titleTier = subStyle.titleTier === 'Commoner' ? 'Commoner' : getLowerTitleTier(liegeTier, 'Commoner');
        reeve.isNobleHouse = false;
        reeve.hasPersonalBanner = false;
        reeve.coatOfArms = undefined;
        characters.push(reeve);
        b.ownerId = reeve.id;
        b.rulerTitle = reeve.title;
      }
    }
  }

  // Synchronize county.baronyBurgIds strictly (<= 3 baronies per county)
  const realmByIdMap = new Map(realms.map((r) => [r.id, r]));
  const charByIdMap = new Map(characters.map((ch) => [ch.id, ch]));
  const burgByIdMap = new Map(burgs.map((b) => [b.id, b]));
  const burgsByCountyMap = new Map<string, Burg[]>();
  const countiesByRealmMap = new Map<string, County[]>();
  for (const b of burgs) {
    let arr = burgsByCountyMap.get(b.countyId);
    if (!arr) { arr = []; burgsByCountyMap.set(b.countyId, arr); }
    arr.push(b);
  }
  for (const co of counties) {
    let arr = countiesByRealmMap.get(co.realmId);
    if (!arr) { arr = []; countiesByRealmMap.set(co.realmId, arr); }
    arr.push(co);
  }

  for (const county of counties) {
    const countyBurgs = burgsByCountyMap.get(county.id) || [];
    if (countyBurgs.length > 3) {
      const cap = countyBurgs.find((b) => b.id === county.capitalBurgId) || countyBurgs[0];
      const keep = [cap, ...countyBurgs.filter((b) => b.id !== cap.id).slice(0, 2)].map((b) => b.id);
      const keepSet = new Set(keep);
      const realmCounties = countiesByRealmMap.get(county.realmId) || [];
      for (const extra of countyBurgs) {
        if (!keepSet.has(extra.id)) {
          const fallbackCounty = realmCounties.find(
            (other) =>
              other.id !== county.id &&
              (burgsByCountyMap.get(other.id)?.length || 0) < 3
          );
          if (fallbackCounty) {
            extra.countyId = fallbackCounty.id;
            let fbList = burgsByCountyMap.get(fallbackCounty.id);
            if (!fbList) { fbList = []; burgsByCountyMap.set(fallbackCounty.id, fbList); }
            fbList.push(extra);
            if (extra.ownerId) {
              const ownerChar = charByIdMap.get(extra.ownerId);
              if (ownerChar) {
                ownerChar.countyId = fallbackCounty.id;
                ownerChar.liegeId = fallbackCounty.rulerId;
              }
            }
            fallbackCounty.baronyBurgIds = Array.from(new Set([...(fallbackCounty.baronyBurgIds || []), extra.id]));
          }
        }
      }
      county.baronyBurgIds = keep;
      burgsByCountyMap.set(county.id, countyBurgs.filter((b) => keepSet.has(b.id) || b.countyId === county.id));
    } else {
      county.baronyBurgIds = Array.from(new Set(countyBurgs.map((b) => b.id)));
    }
  }

  // Ensure Monarch personal demesne holds strictly the capital citadel
  for (const r of realms) {
    const monarch = r.rulerId ? charByIdMap.get(r.rulerId) : undefined;
    if (monarch) {
      const capBurg = burgByIdMap.get(r.capitalBurgId);
      if (capBurg) {
        capBurg.ownerId = monarch.id;
        capBurg.rulerTitle = monarch.title;
      }
    }
  }

  // 4d. Municipal Territory Assignment
  for (const b of burgs) {
    b.cellIndices = [];
    b.vassalIds = [];
  }

  for (const county of counties) {
    const countyBurgs = burgsByCountyMap.get(county.id) || [];
    if (countyBurgs.length === 0) continue;

    for (const cIdx of county.cellIndices) {
      const cell = cells[cIdx];
      let closestBurg = countyBurgs[0];
      let minDistSq = Infinity;
      for (const b of countyBurgs) {
        const dx = cell.x - b.x;
        const dy = cell.y - b.y;
        const distSq = dx * dx + dy * dy;
        if (distSq < minDistSq) {
          minDistSq = distSq;
          closestBurg = b;
        }
      }
      cell.burgId = closestBurg.id;
      if (!closestBurg.cellIndices) closestBurg.cellIndices = [];
      closestBurg.cellIndices.push(cIdx);
    }
  }

  for (const b of burgs) {
    if (b.cellIndex !== undefined && (!b.cellIndices || b.cellIndices.length === 0)) {
      b.cellIndices = [b.cellIndex];
      cells[b.cellIndex].burgId = b.id;
    }
    const cellCount = b.cellIndices?.length || 1;
    b.areaKm2 = Math.round(cellCount * 36);
  }

  // 4d-bis. Bounded Commoner & Burgher Pool (1-2 persistent named residents per Burg with nuclear kin links)
  const commonerRoles: Array<{ role: Character['role']; titlePrefix: string; domain: 'stewardship' | 'learning' | 'diplomacy' | 'martial' }> = [
    { role: 'Yeoman Miller', titlePrefix: 'Miller', domain: 'stewardship' },
    { role: 'Village Herbalist', titlePrefix: 'Herbalist', domain: 'learning' },
    { role: 'Master Artisan', titlePrefix: 'Artisan', domain: 'stewardship' },
    { role: 'Wandering Bard', titlePrefix: 'Minstrel', domain: 'diplomacy' },
  ];
  for (let bi = 0; bi < burgs.length; bi++) {
    const b = burgs[bi];
    const bRealm = realmByIdMap.get(b.stateId);
    if (!bRealm) continue;
    const pickedRole = commonerRoles[bi % commonerRoles.length];
    const male1 = prng.next() < 0.6;
    const fName1 = nameRegistry.nextFirstName(bRealm.culture, male1 ? 'Male' : 'Female', b.name, bRealm.id);
    const resident1 = generateStoryCharacter({
      id: `char_cmn_${charCounter++}`,
      name: generateCommonerFullName(fName1, bRealm.culture, b.name, pickedRole.role, `cmn1_${b.id}_${settings.seed}`),
      houseName: '',
      houseMotto: 'Hearth, Plow & Honest Bread',
      title: `${pickedRole.titlePrefix} of ${b.name}`,
      role: pickedRole.role,
      gender: male1 ? 'male' : 'female',
      age: prng.range(22, 52),
      realmId: bRealm.id,
      countyId: b.countyId,
      liegeId: b.ownerId || bRealm.rulerId,
      educationDomain: pickedRole.domain,
      prng,
    });
    resident1.titleTier = 'Commoner';
    resident1.isNobleHouse = false;
    resident1.hasPersonalBanner = false;
    resident1.coatOfArms = undefined;
    resident1.homeBurgId = b.id;
    resident1.treasury = prng.range(5, 22);
    characters.push(resident1);

    // Every 2nd burg gets a second commoner (spouse or sibling) so Kinslaying/victim kin ripples have real kin
    if (bi % 2 === 0) {
      const isSpouse = prng.next() < 0.65;
      const male2 = isSpouse ? !male1 : prng.next() < 0.5;
      const role2 = commonerRoles[(bi + 1) % commonerRoles.length];
      const fName2 = nameRegistry.nextFirstName(bRealm.culture, male2 ? 'Male' : 'Female', b.name, bRealm.id);
      const resident2 = generateStoryCharacter({
        id: `char_cmn_${charCounter++}`,
        name: generateCommonerFullName(fName2, bRealm.culture, b.name, role2.role, `cmn2_${b.id}_${settings.seed}`),
        houseName: '',
        houseMotto: 'Hearth, Plow & Honest Bread',
        title: `${role2.titlePrefix} of ${b.name}`,
        role: role2.role,
        gender: male2 ? 'male' : 'female',
        age: Math.max(18, resident1.age + prng.range(-5, 5)),
        realmId: bRealm.id,
        countyId: b.countyId,
        liegeId: b.ownerId || bRealm.rulerId,
        educationDomain: role2.domain,
        prng,
      });
      resident2.titleTier = 'Commoner';
      resident2.isNobleHouse = false;
      resident2.hasPersonalBanner = false;
      resident2.coatOfArms = undefined;
      resident2.homeBurgId = b.id;
      resident2.treasury = prng.range(4, 18);
      if (isSpouse) {
        resident1.spouseId = resident2.id;
        resident2.spouseId = resident1.id;
      } else {
        const sharedAnchorId = `anc_folk_${b.id}`;
        resident1.knownFatherId = sharedAnchorId;
        resident2.knownFatherId = sharedAnchorId;
      }
      characters.push(resident2);
    }
  }

  // 4e. Finalize Feudal Web (Vassal Chains, Treasuries & Population-Based Armies)
  const vassalsByLiege = new Map<string, string[]>();
  for (const sub of characters) {
    if (sub.isAlive === false || !sub.liegeId) continue;
    const arr = vassalsByLiege.get(sub.liegeId) || [];
    arr.push(sub.id);
    vassalsByLiege.set(sub.liegeId, arr);
  }
  const burgsByOwner = new Map<string, string[]>();
  for (const b of burgs) {
    if (!b.ownerId) continue;
    const arr = burgsByOwner.get(b.ownerId) || [];
    arr.push(b.id);
    burgsByOwner.set(b.ownerId, arr);
  }

  for (const ch of characters) {
    ch.vassalIds = vassalsByLiege.get(ch.id) || [];
    if (ch.isAlive === false) {
      ch.heldHoldingIds = [];
      ch.treasury = 0;
      continue;
    }
    ch.heldHoldingIds = burgsByOwner.get(ch.id) || [];
    ch.demesneLimit = calculateDemesneLimit(ch);
    const excess = Math.max(0, ch.heldHoldingIds.length - ch.demesneLimit);
    ch.overextensionPenalty = excess * 0.20;

    const isCommoner = [
      'Yeoman Miller',
      'Village Herbalist',
      'Wandering Bard',
      'Peasant Folk Hero',
      'Village Bailiff',
    ].includes(ch.role) || ch.titleTier === 'Commoner';

    if (isCommoner && ch.heldHoldingIds.length === 0) {
      ch.treasury = prng.range(5, 22);
    } else if (ch.titleTier === 'King' || ch.titleTier === 'Emperor') {
      // Monarch's Privy Purse is distinct from Crown Fisc (realm.treasury)
      ch.treasury = prng.range(160, 320);
    } else if (ch.titleTier === 'Duke') {
      ch.treasury = prng.range(140, 260);
    } else if (ch.titleTier === 'Count') {
      ch.treasury = prng.range(60, 130);
    } else if (ch.titleTier === 'Baron' || ch.titleTier === 'Mayor') {
      ch.treasury = prng.range(25, 65);
    } else {
      ch.treasury = prng.range(18, 45);
    }
  }

  // Derive every character's Men-at-Arms, Levies, and Military Autonomy strictly from population
  recalculateFeudalDemesne({
    settings,
    currentYear: 1042,
    cells,
    realms,
    counties,
    burgs,
    characters,
    cultures,
    religions,
    sagas: [],
    history: [],
    loreEntities: [],
  });

  // Stagger starting ages within each living house/dynasty so siblings & kin aren't clones of the same age
  {
    const startYear = 1042;
    const allById = new Map(characters.map((c) => [c.id, c]));
    const livingByHouseKey = new Map<string, Character[]>();
    for (const c of characters) {
      if (c.isAlive === false || !c.houseName) continue;
      const hk = `${c.realmId || 'global'}|${c.houseName.trim().toLowerCase()}`;
      let list = livingByHouseKey.get(hk);
      if (!list) { list = []; livingByHouseKey.set(hk, list); }
      list.push(c);
    }
    const rolePriority = (r: string) =>
      r === 'Monarch' ? 0
      : r === 'Vassal Duke' ? 1
      : r === 'Vassal Count' ? 2
      : r === 'Vassal Baron' || r === 'Lord Mayor' ? 3
      : r === 'Consort' || r === 'Vassal Consort' ? 4
      : r === 'Crown Heir' || r === 'Heir' || r === 'Vassal Heir' ? 5
      : 6;

    const getMinValidAge = (c: Character): number => {
      let minA = c.spouseId || (c.role !== 'Child' && c.role !== 'Cadet Prince' && c.role !== 'Cadet Princess' && c.age >= 18) ? 18 : 1;
      for (const cid of c.children || []) {
        const kid = allById.get(cid);
        if (kid && kid.isAlive !== false) minA = Math.max(minA, kid.age + 15);
      }
      return minA;
    };
    const getMaxValidAge = (c: Character): number => {
      let maxA = 78;
      for (const pid of [c.motherId, c.knownFatherId, c.realFatherId]) {
        if (!pid) continue;
        const p = allById.get(pid);
        if (p && p.isAlive !== false) maxA = Math.min(maxA, p.age - 15);
        else if (p && p.birthYear !== undefined) maxA = Math.min(maxA, (startYear - p.birthYear) - 15);
      }
      return Math.max(1, maxA);
    };

    for (const members of livingByHouseKey.values()) {
      if (members.length < 2) continue;
      members.sort((a, b) => b.age - a.age || rolePriority(a.role) - rolePriority(b.role));
      const usedAges = new Set<number>();
      for (const m of members) {
        if (!usedAges.has(m.age)) {
          usedAges.add(m.age);
          continue;
        }
        const minA = getMinValidAge(m);
        const maxA = getMaxValidAge(m);
        let picked: number | undefined;
        // Try nearby offsets preferring natural spacing (down first for younger siblings/courtiers, then up)
        for (let delta = 1; delta <= 18; delta++) {
          const down = m.age - delta;
          if (down >= minA && down <= maxA && !usedAges.has(down)) {
            picked = down;
            break;
          }
          const up = m.age + delta;
          if (up >= minA && up <= maxA && !usedAges.has(up)) {
            picked = up;
            break;
          }
        }
        if (picked !== undefined && picked !== m.age) {
          m.age = picked;
          m.birthYear = startYear - picked;
          if (m.investitureYear !== undefined) {
            m.investitureYear = Math.min(startYear, m.birthYear + Math.max(16, Math.floor(picked * 0.55)));
          }
          if (m.marriageYear !== undefined) {
            m.marriageYear = Math.min(startYear, m.birthYear + Math.max(16, Math.floor(picked * 0.67)));
          }
          usedAges.add(picked);
        } else {
          usedAges.add(m.age);
        }
      }
    }

    // Final parent-child sanity pass: enforce child.birthYear >= parent.birthYear + 15 (including deceased ancestors)
    for (const c of characters) {
      if (c.birthYear === undefined) c.birthYear = (c.deathYear ?? startYear) - c.age;
    }
    for (const c of characters) {
      for (const pid of [c.motherId, c.knownFatherId, c.realFatherId]) {
        if (!pid) continue;
        const p = allById.get(pid);
        if (p && p.birthYear !== undefined && c.birthYear !== undefined && c.birthYear < p.birthYear + 15) {
          p.birthYear = c.birthYear - 18;
          if (p.isAlive !== false) p.age = Math.max(15, startYear - p.birthYear);
          else if (p.deathYear !== undefined) p.age = Math.max(15, p.deathYear - p.birthYear);
        }
      }
    }
  }

  // Calculate Interpersonal Opinions (indexed by realm/notable tier + direct links to stay compact & fast)
  const isHighTier = (c: Character) =>
    c.role === 'Monarch' || c.titleTier === 'Emperor' || c.titleTier === 'King' || c.titleTier === 'Duke';
  const councilRolesOp = new Set(['Chancellor', 'Marshal', 'Steward', 'Spymaster', 'Court Chaplain', 'High Inquisitor']);
  const isNotableOp = (c: Character) =>
    isHighTier(c) ||
    c.titleTier === 'Count' ||
    c.role === 'Crown Heir' ||
    c.role === 'Heir' ||
    councilRolesOp.has(c.role);

  const livingCharsOp = characters.filter((c) => c.isAlive !== false);
  const livingByRealmOp = new Map<string, Character[]>();
  const notableByRealmOp = new Map<string, Character[]>();
  const livingByRealmHouseOp = new Map<string, Character[]>();
  const highTierCharsOp: Character[] = [];

  for (const ch of livingCharsOp) {
    charByIdMap.set(ch.id, ch);
    if (isHighTier(ch)) highTierCharsOp.push(ch);
    if (ch.realmId) {
      let rArr = livingByRealmOp.get(ch.realmId);
      if (!rArr) { rArr = []; livingByRealmOp.set(ch.realmId, rArr); }
      rArr.push(ch);
      if (isNotableOp(ch)) {
        let nArr = notableByRealmOp.get(ch.realmId);
        if (!nArr) { nArr = []; notableByRealmOp.set(ch.realmId, nArr); }
        nArr.push(ch);
      }
      if (ch.houseName) {
        const hk = `${ch.realmId}|${ch.houseName}`;
        let hArr = livingByRealmHouseOp.get(hk);
        if (!hArr) { hArr = []; livingByRealmHouseOp.set(hk, hArr); }
        hArr.push(ch);
      }
    }
  }

  for (const charA of livingCharsOp) {
    const aIsCommoner = charA.titleTier === 'Commoner' && (charA.heldHoldingIds?.length || 0) === 0;
    const aIsHigh = isHighTier(charA);
    const realmA = realmByIdMap.get(charA.realmId);
    const relA = realmA?.religion;
    const cultA = realmA?.culture;
    const aTraits = charA.personalityTraits;
    const aHasContent = aTraits.includes('Content');
    const aHasAmbitious = aTraits.includes('Ambitious');

    const candidateSet = new Set<Character>();
    // Direct interpersonal/feudal links
    for (const relId of [charA.spouseId, charA.heirId, charA.rivalId, charA.loverId, charA.friendId, charA.liegeId]) {
      if (!relId || relId === charA.id) continue;
      const rc = charByIdMap.get(relId);
      if (rc && rc.isAlive !== false) candidateSet.add(rc);
    }
    // Same-realm notable nobles (monarchs, dukes, counts, heirs, councilors)
    const realmNotables = notableByRealmOp.get(charA.realmId);
    if (realmNotables) {
      for (const b of realmNotables) {
        if (b.id !== charA.id) candidateSet.add(b);
      }
    }
    // Same-house kin within the realm
    if (charA.houseName && charA.realmId) {
      const kinList = livingByRealmHouseOp.get(`${charA.realmId}|${charA.houseName}`);
      if (kinList) {
        for (const b of kinList) {
          if (b.id !== charA.id) candidateSet.add(b);
        }
      }
    }
    // Sovereign & ducal diplomatic peers across realms
    if (aIsHigh) {
      for (const b of highTierCharsOp) {
        if (b.id !== charA.id) candidateSet.add(b);
      }
    }
    // Ensure direct vassals are included
    if (charA.vassalIds) {
      for (const vid of charA.vassalIds) {
        const vc = charByIdMap.get(vid);
        if (vc && vc.isAlive !== false && vc.id !== charA.id) candidateSet.add(vc);
      }
    }

    for (const charB of candidateSet) {
      const sameRealm = charA.realmId === charB.realmId;
      if (
        aIsCommoner &&
        charB.id !== charA.spouseId &&
        charB.id !== charA.liegeId &&
        (!charA.knownFatherId || charB.knownFatherId !== charA.knownFatherId) &&
        (!charA.homeBurgId || charB.homeBurgId !== charA.homeBurgId)
      ) {
        continue;
      }
      const bIsCommoner = charB.titleTier === 'Commoner' && (charB.heldHoldingIds?.length || 0) === 0;
      if (!aIsCommoner && bIsCommoner && charB.liegeId !== charA.id && charB.countyId !== charA.countyId) {
        continue;
      }
      const realmB = sameRealm ? realmA : realmByIdMap.get(charB.realmId);
      const sameFaith = relA === realmB?.religion;
      const sameCulture = cultA === realmB?.culture;

      let opinion = calculateCharacterOpinion(charA, charB, sameRealm, sameFaith, sameCulture);

      if (charA.spouseId === charB.id || charB.spouseId === charA.id) opinion += 45;
      if (charA.heirId === charB.id || charB.heirId === charA.id) opinion += 35;
      if (charA.rivalId === charB.id || charB.rivalId === charA.id) opinion -= 65;
      if (charA.liegeId === charB.id) {
        if (aHasContent) opinion += 20;
        if (aHasAmbitious) opinion -= 25;
      }

      charA.opinions[charB.id] = Math.max(-100, Math.min(100, opinion));
    }
  }

  // 5. Initial History & Sagas
  const history: HistoricalEvent[] = [
    {
      id: 'hist_1',
      year: 998,
      title: 'The Great Convergence of the Five Banners',
      category: 'Coronation',
      description: 'The ancient high council gathered on the salt flats to establish the boundary markers between realms.',
    },
    {
      id: 'hist_2',
      year: 1014,
      title: 'The Siege of the Red Estuary',
      category: 'War & Conquest',
      description: 'A bitter territorial feud over river tolls escalated into open warfare along the windward valley.',
    },
  ];

  const sagas: SagaStory[] = [];
  const loreEntities: LoreEntity[] = [];

  const tempState: WorldState = {
    settings,
    currentYear: 1042,
    cells,
    realms,
    counties,
    burgs,
    characters,
    cultures,
    religions,
    sagas: [],
    history,
    loreEntities: [],
  };

  for (const b of burgs) {
    b.economicLedger = calculateBurgEconomicLedger(b, tempState);
  }

  const skipPreHistoryWarmup = Boolean((settings as WorldSettings & { skipPreHistoryWarmup?: boolean }).skipPreHistoryWarmup);
  if (skipPreHistoryWarmup) {
    const saga1 = generateSagaChapter(tempState, { genre: 'Betrayal' }, prng);
    const saga2 = generateSagaChapter(tempState, { genre: 'Forbidden Love' }, prng);
    sagas.push(saga1.story, saga2.story);
    loreEntities.push(saga1.loreEntity, saga2.loreEntity);
  }

  // 5b. Grounded Sovereignty Charters for Small States (terrain redoubts, straits, buffer marches, free ports & holy sanctuaries)
  const cellsByRealmMap = new Map<string, WorldCell[]>();
  for (const c of cells) {
    if (!c.realmId) continue;
    let arr = cellsByRealmMap.get(c.realmId);
    if (!arr) { arr = []; cellsByRealmMap.set(c.realmId, arr); }
    arr.push(c);
  }
  const burgsByRealmMap = new Map<string, Burg[]>();
  for (const b of burgs) {
    if (!b.stateId) continue;
    let arr = burgsByRealmMap.get(b.stateId);
    if (!arr) { arr = []; burgsByRealmMap.set(b.stateId, arr); }
    arr.push(b);
  }
  const holySiteBurgIdSet = new Set(religions.map((rel) => rel.holySiteBurgId).filter(Boolean));

  for (const r of realms) {
    const rCounties = countiesByRealmMap.get(r.id) || [];
    const sovRank = getRealmSovereignRank(r);
    const gov = getGovernmentProfile(r.government);
    const isSmallState =
      rCounties.length <= 4 ||
      sovRank.titleTier === 'Duke' ||
      sovRank.titleTier === 'Count' ||
      gov.id === 'city_state' ||
      gov.id === 'merchant_republic' ||
      gov.id === 'prince_bishopric' ||
      gov.id === 'theocratic_order' ||
      gov.id === 'monastic_commonwealth';
    if (!isSmallState) continue;

    const rCells = cellsByRealmMap.get(r.id) || [];
    const rBurgs = burgsByRealmMap.get(r.id) || [];
    const landBorderRealms = new Set<string>();
    for (const c of rCells) {
      for (const nIdx of r_neighbors[c.index] || []) {
        const nRealmId = cells[nIdx]?.realmId;
        if (nRealmId && nRealmId !== r.id) landBorderRealms.add(nRealmId);
      }
    }

    const rCentroid =
      rCells.length > 0
        ? {
            x: rCells.reduce((acc, c) => acc + c.x, 0) / rCells.length,
            y: rCells.reduce((acc, c) => acc + c.y, 0) / rCells.length,
          }
        : { x: rBurgs[0]?.x || 500, y: rBurgs[0]?.y || 350 };

    const largerNeighbors = realms
      .filter((other) => {
        if (other.id === r.id) return false;
        const otherCounties = countiesByRealmMap.get(other.id)?.length || 0;
        return otherCounties > Math.max(rCounties.length + 1, 4) || landBorderRealms.has(other.id);
      })
      .sort((a, b) => {
        const aBorderBonus = landBorderRealms.has(a.id) ? 1000 : 0;
        const bBorderBonus = landBorderRealms.has(b.id) ? 1000 : 0;
        const aSize = countiesByRealmMap.get(a.id)?.length || 0;
        const bSize = countiesByRealmMap.get(b.id)?.length || 0;
        if (aBorderBonus !== bBorderBonus) return bBorderBonus - aBorderBonus;
        return bSize - aSize;
      });

    let mountainCells = 0;
    let wetForestCells = 0;
    let coastalCells = 0;
    for (const c of rCells) {
      if (c.reliefType === 'mountain' || c.elevation >= 0.56) mountainCells++;
      if (c.reliefType === 'swamp' || c.biome === 'Misty Wetland' || c.reliefType === 'forest') wetForestCells++;
      if (c.isCoast) coastalCells++;
    }
    const rCellCount = rCells.length || 1;
    const mountainRatio = rCells.length > 0 ? mountainCells / rCellCount : 0;
    const wetlandForestRatio = rCells.length > 0 ? wetForestCells / rCellCount : 0;
    const coastalRatio = rCells.length > 0 ? coastalCells / rCellCount : 0;
    const holdsHolySite = rBurgs.some((b) => holySiteBurgIdSet.has(b.id));
    let portCount = 0;
    let totalRoutes = 0;
    for (const b of rBurgs) {
      if (b.type.includes('Port')) portCount++;
      totalRoutes += b.connectedRouteCount || 0;
    }

    const guarantors = largerNeighbors.slice(0, 2);
    const guarantorIds = guarantors.map((g) => g.id);
    const guarantorNames = guarantors.map((g) => g.name);

    let charter: Realm['sovereigntyCharter'];

    if (
      holdsHolySite ||
      gov.id === 'prince_bishopric' ||
      gov.id === 'theocratic_order' ||
      gov.id === 'monastic_commonwealth'
    ) {
      const sameFaithGuarantors = realms
        .filter((other) => other.id !== r.id && other.religion === r.religion)
        .sort((a, b) => (b.countyIds?.length || 0) - (a.countyIds?.length || 0))
        .slice(0, 2);
      const faithIds = sameFaithGuarantors.length > 0 ? sameFaithGuarantors.map((g) => g.id) : guarantorIds;
      const faithNames = sameFaithGuarantors.length > 0 ? sameFaithGuarantors.map((g) => g.name) : guarantorNames;
      const gClause = faithNames.length > 0 ? ` Upheld by ${faithNames.join(' and ')}.` : '';
      charter = {
        archetype: 'Sacred Sanctuary',
        title: 'Consecrated Concordat & Inviolable See',
        reason: `Recognized by the faithful of ${r.religion} as consecrated ground around ancient shrines; annexing this polity triggers sacred censure and pious retaliation.${gClause}`,
        guarantorRealmIds: faithIds,
        defenseBonusPct: 35,
        deterrenceScore: 85,
        sacredSanctuary: true,
      };
    } else if (landBorderRealms.size === 0 && coastalRatio >= 0.35) {
      charter = {
        archetype: 'Maritime Thalassocracy',
        title: 'Insular Straits & Tide-Reef Bastion',
        reason: `Separated from continental realms by treacherous straits and fortified shoals; patrolling war-galleys and coastal batteries deny heavy feudal armies an uncontested beachhead.`,
        guarantorRealmIds: [],
        defenseBonusPct: 45,
        deterrenceScore: 82,
      };
    } else if (mountainRatio >= 0.34) {
      charter = {
        archetype: 'Alpine Bastion',
        title: 'Highland Defiles & Switchback Citadels',
        reason: `Guarded by sheer granite ridges and narrow snow-choked passes where disciplined local mountaineers turn back invading columns many times their number.`,
        guarantorRealmIds: [],
        defenseBonusPct: 50,
        deterrenceScore: 86,
      };
    } else if (
      gov.id === 'city_state' ||
      gov.id === 'merchant_republic' ||
      gov.id === 'free_imperial_league' ||
      (portCount >= 1 && totalRoutes >= 3)
    ) {
      const gClause =
        guarantorNames.length > 0
          ? ` Neighboring crowns (${guarantorNames.join(', ')}) underwrite its neutrality rather than ruin their own bullion and credit.`
          : '';
      charter = {
        archetype: 'Chartered Free Port',
        title: 'Imperial Entrepôt & Guild Credit Charter',
        reason: `Vital toll-free banking and maritime clearinghouse whose mints fund regional grain shipments and royal bonds.${gClause}`,
        guarantorRealmIds: guarantorIds,
        defenseBonusPct: 35,
        deterrenceScore: 80,
        tradeProtected: true,
      };
    } else if (landBorderRealms.size >= 2 && guarantors.length >= 2) {
      charter = {
        archetype: 'Buffer March',
        title: 'Rival-Guaranteed Neutral Buffer March',
        reason: `Wedged along the strategic frontier between ${guarantorNames[0]} and ${guarantorNames[1]}; neither rival crown permits the other to swallow these passes, jointly guaranteeing its independence.`,
        guarantorRealmIds: guarantorIds,
        defenseBonusPct: 30,
        deterrenceScore: 88,
      };
    } else if (wetlandForestRatio >= 0.42) {
      charter = {
        archetype: 'Fenland Redoubt',
        title: 'Sunken Causeways & Timbered Fenland',
        reason: `Surrounded by tidal bogs, flooded river deltas, and tangled primeval woods where heavy cavalry and siege trains mire while light wardens hold the dikes.`,
        guarantorRealmIds: [],
        defenseBonusPct: 40,
        deterrenceScore: 80,
      };
    } else {
      const fallbackGuardian =
        realms
          .filter((other) => other.id !== r.id && other.id !== guarantors[0]?.id)
          .sort((a, b) => {
            const ca = burgs.find((bg) => bg.id === a.capitalBurgId);
            const cb = burgs.find((bg) => bg.id === b.capitalBurgId);
            const da = ca ? Math.hypot(ca.x - rCentroid.x, ca.y - rCentroid.y) : 9999;
            const db = cb ? Math.hypot(cb.x - rCentroid.x, cb.y - rCentroid.y) : 9999;
            return da - db;
          })[0];
      const finalGuarantors = Array.from(
        new Set([...guarantorIds, ...(fallbackGuardian ? [fallbackGuardian.id] : [])])
      ).slice(0, 2);
      const finalNames = finalGuarantors
        .map((id) => realms.find((x) => x.id === id)?.name)
        .filter((n): n is string => Boolean(n));
      charter = {
        archetype: 'Buffer March',
        title: 'Sworn Frontier March & Partition Accord',
        reason:
          finalNames.length >= 2
            ? `Preserved by mutual frontier compacts between ${finalNames[0]} and ${finalNames[1]}, who rely on a neutral marcher lord to police border brigands without risking open war.`
            : `Protected by deep-ditch frontier earthworks and ancient imperial treaties that levy heavy tolls on any trespassing host.`,
        guarantorRealmIds: finalGuarantors,
        defenseBonusPct: 32,
        deterrenceScore: 78,
      };
    }

    r.sovereigntyCharter = charter;
    r.foundingLegend = `${r.foundingLegend} Endurance: ${charter.title} — ${charter.reason}`;

    // Establish baseline cordiality between protected state and its guarantors (without forcing full alliance lock)
    for (const gId of charter.guarantorRealmIds) {
      const gRealm = realms.find((other) => other.id === gId);
      if (!gRealm) continue;
      r.diplomaticRelations = r.diplomaticRelations || {};
      gRealm.diplomaticRelations = gRealm.diplomaticRelations || {};
      r.diplomaticRelations[gId] = Math.max(r.diplomaticRelations[gId] ?? 0, 28);
      gRealm.diplomaticRelations[r.id] = Math.max(gRealm.diplomaticRelations[r.id] ?? 0, 28);
    }
  }

  const ancientKingdoms = ensureAncientKingdomsInitialized(
    {
      settings,
      cells,
      realms,
      counties,
      burgs,
      cultures,
    } as WorldState,
    nameRegistry
  );

  // Compile Core Lore Entities
  for (const ak of ancientKingdoms) {
    const duchyList = ak.duchyTitles.map((d) => d.name).join(', ');
    loreEntities.push({
      id: `lore_${ak.id}`,
      category: 'Kingdoms & Empires',
      name: ak.name,
      summary: `${ak.eraLabel} spanning ${ak.duchyTitles.length} ancient duchies (${ak.countyIds.length} modern counties).`,
      body_markdown: `
### Ancient De Jure Patrimony
- **Historical Era**: ${ak.eraLabel}
- **Ancestral Culture**: ${ak.culture}
- **Constituent Duchies**: ${duchyList || ak.name}
- **Jurisdiction**: Covers ${ak.cellIndices.length} provinces and ${ak.countyIds.length} feudal counties across the continent.
      `.trim(),
      tags: ['Ancient Kingdom', 'De Jure', ak.culture],
    });
  }

  for (const r of realms) {
    const ruler = r.rulerId ? charByIdMap.get(r.rulerId) : undefined;
    const capital = burgByIdMap.get(r.capitalBurgId);
    const rCounties = countiesByRealmMap.get(r.id) || [];
    const charterMd = r.sovereigntyCharter
      ? `\n### Sovereignty & Defense Rationale (${r.sovereigntyCharter.archetype})\n- **Charter**: ${r.sovereigntyCharter.title} (+${r.sovereigntyCharter.defenseBonusPct}% Homeland Defense)\n- **Basis of Independence**: ${r.sovereigntyCharter.reason}`
      : '';

    loreEntities.push({
      id: `lore_${r.id}`,
      category: 'Kingdoms & Empires',
      name: r.name,
      summary: `${r.government} (${r.societyType || 'Stratified Feudalism'}) ruled by ${ruler?.name || 'the Crown'} from ${capital?.name || 'the Capital'}.`,
      body_markdown: `
### Sovereignty & Royal Court
- **Sovereign Monarch**: ${ruler ? ruler.name : 'Unknown'}
- **Government**: ${r.government}
- **Society Type**: ${r.societyType || 'Stratified Feudalism'}
- **Seat of Governance**: Citadel of ${capital ? capital.name : 'the Capital'}
- **Cultural Heritage**: ${r.culture}
- **State Religion**: ${r.religion}
${charterMd}

### Feudal Fiefdoms
Comprising ${rCounties.length} feudal counties:
${rCounties.map((c) => `- **${c.name}**: Development Index ${c.development}/100`).join('\n')}

### Founding Legend
${r.foundingLegend}
      `.trim(),
      stateId: r.id,
      tags: ['Kingdom', r.culture, r.government],
    });
  }

  for (const ch of characters) {
    const realm = realmByIdMap.get(ch.realmId);
    const stats = computeCharacterStats(ch);
    const houseLabel = formatHouseDisplayName(ch.houseName, ch.isNobleHouse);
    const standingClause = ch.isNobleHouse !== false && houseLabel !== 'Commoner' ? `of ${houseLabel}` : `(${houseLabel})`;
    loreEntities.push({
      id: `lore_${ch.id}`,
      category: 'Dynasties & Dramatis Personae',
      name: `${ch.title}: ${ch.name}`,
      summary: `${ch.role} ${standingClause} (${ch.aiArchetype}). Driven by ${lowercaseLeadingWord(ch.ambition, 'dynastic ambition')}.`,
      body_markdown: `
### Dramatis Persona
- **Standing / House**: **${houseLabel}** (Age ${ch.age}, ${ch.gender})
- **House Motto**: *"${ch.houseMotto}"*
- **Court Station**: **${ch.role}** (${ch.title})
- **Sovereign Allegiance**: ${realm ? realm.name : 'Independent'}
- **AI Archetype**: **${ch.aiArchetype}**

### The Five Skills & Prowess
- 🕊️ **Diplomacy**: ${stats.diplomacy} · ⚔️ **Martial**: ${stats.martial} · 💰 **Stewardship**: ${stats.stewardship} · 🗡️ **Intrigue**: ${stats.intrigue} · 📜 **Learning**: ${stats.learning} · 🛡️ **Prowess**: ${stats.prowess}
- 👑 **Prestige**: ${ch.prestige} · ☀️ **Piety**: ${ch.piety} · 💀 **Dread**: ${stats.dread}/100 · ⚡ **Stress**: ${ch.stress}/300 ${ch.stressCopingMechanism ? `(Coping: ${ch.stressCopingMechanism})` : ''}

### Trait Profile
- **Personality**: ${ch.personalityTraits.join(' · ')}
- **Education**: ${ch.educationTrait || (ch.age < 16 ? 'Childhood Tutoring (Incomplete)' : 'Unrecorded')}
${ch.congenitalTraits.length > 0 ? `- **Congenital**: ${ch.congenitalTraits.join(' · ')}` : ''}
${ch.physicalHealthTraits.length > 0 ? `- **Health & Conditions**: ${ch.physicalHealthTraits.join(' · ')}` : ''}
${ch.commanderTraits.length > 0 ? `- **Commander Specializations**: ${ch.commanderTraits.join(' · ')}` : ''}
${ch.lifestyleTraits.length > 0 ? `- **Lifestyle & Infamy**: ${ch.lifestyleTraits.join(' · ')}` : ''}
${ch.statusTrait ? `- **Status**: ${ch.statusTrait}` : ''}

### Inner Persona & Motivations
- **Core Ambition**: ${ch.ambition}
- **Tragic Flaw**: ${ch.tragicFlaw}
- **Dark Secret**: ${ch.darkSecret}
- **Sacred Oath**: ${ch.sacredOath}

${ch.hooksHeld.length > 0 ? `### Blackmail Hooks Held\n${ch.hooksHeld.map((h) => `- **${h.type} Hook** over *${h.targetName}*: ${h.reason}`).join('\n')}` : ''}
${ch.activeScheme ? `### Active Schemes\n- Conspires to execute: **${ch.activeScheme.type}** against *${ch.activeScheme.targetName}* (${ch.activeScheme.motive}). Progress: **${ch.activeScheme.progress}%**` : ''}
      `.trim(),
      characterId: ch.id,
      stateId: ch.realmId,
      tags: ['Character', ch.houseName, ch.role, ch.aiArchetype],
    });
  }

  for (const b of burgs) {
    const activeMines = (b.mines || []).filter((m) => !m.exhausted && m.reservesRemaining > 0);
    const mineLine =
      activeMines.length > 0
        ? `\n- **Mineral Concessions**: ${activeMines
            .map((m) => `${m.name} (${m.commodity}, ${m.grade}, ${Math.round(m.reservesRemaining)}% reserves)`)
            .join('; ')}`
        : '';
    loreEntities.push({
      id: `lore_${b.id}`,
      category: 'Settlements & Citadels',
      name: `${b.name} (${b.type})`,
      summary: `${b.type} of ${b.population.toLocaleString()} souls, renowned for ${b.tradeGood}.`,
      body_markdown: `
### Citadel Demographics & Commerce
- **Classification**: ${b.type}
- **Population**: ${b.population.toLocaleString()} souls
- **Primary Export**: ${b.tradeGood}
- **Cultural Identity**: ${b.culture}${mineLine}

### Lore & Architecture
${b.lore} The stone ramparts command the surrounding terrain with imposing majesty.
      `.trim(),
      burgId: b.id,
      stateId: b.stateId,
      tags: ['Citadel', b.type],
    });
  }

  for (const co of counties) {
    const realm = realmByIdMap.get(co.realmId);
    const ruler = co.rulerId ? charByIdMap.get(co.rulerId) : undefined;
    const seat = burgByIdMap.get(co.capitalBurgId);
    const tierLabel = co.tier === 'Duchy' || co.name.includes('Duchy') ? 'Duchy' : 'County';
    loreEntities.push({
      id: `lore_${co.id}`,
      category: 'Kingdoms & Empires',
      name: co.name,
      summary: `${tierLabel} of ${realm?.name || 'the Crown'}, seated at ${seat?.name || 'its fortress'} (Dev ${co.development || 15}).`,
      body_markdown: `
### Feudal Charter & Governance
- **Rank**: ${tierLabel}
- **Overlord**: ${realm?.name || 'Independent March'}
- **Ruler**: ${ruler ? `${ruler.title} ${ruler.name}` : 'Vacant Seat'}
- **Capital Seat**: ${seat?.name || 'Stronghold'}
- **Ancient Patrimony**: ${co.ancientKingdomName || 'Elder Frontier'}${co.deJureDuchyName ? ` (${co.deJureDuchyName})` : ''}
- **Development Index**: ${co.development || 15} (${co.cellIndices.length} provinces)
      `.trim(),
      stateId: co.realmId,
      tags: [tierLabel, realm?.name || 'Fief'],
    });
  }

  for (const rel of religions) {
    const compiledRel = rel.proceduralSpec
      ? ReligionEngine.compileReligion(rel.proceduralSpec)
      : undefined;
    const siteId = rel.centerBurgId || rel.holySiteBurgId;
    const holySiteName = (siteId ? burgByIdMap.get(siteId)?.name : undefined) || 'Uncharted Sanctuary';
    loreEntities.push({
      id: `lore_${rel.id}`,
      category: 'Religions & Pantheons',
      name: `${rel.name} ${rel.symbol}`,
      summary: `${rel.theologyFamily || compiledRel?.theismName || 'Sacred Tradition'} devoted to ${rel.deity}. ${rel.doctrine}.`,
      body_markdown: [
        '### Sacred Dogma & Organization',
        `- **Theological Tradition**: ${rel.theologyFamily || compiledRel?.theismName || 'Sacred Tradition'}`,
        `- **Supreme Divinity**: ${rel.deity}`,
        `- **Principal Clergy**: ${compiledRel?.clergyTitle || rel.clergyTitle || 'High Prelate'} (${compiledRel?.headTitle || 'Supreme Elder'})`,
        `- **Sanctuaries**: ${(compiledRel?.pluralSanctuary || rel.sanctuaryNoun || 'sacred sanctuaries')}`,
        `- **Sacred Text**: ${compiledRel?.sacredText || rel.sacredText || `Codex of ${rel.name}`}`,
        `- **Doctrinal Principles**: ${rel.doctrine}`,
        `- **Mother Holy Site**: ${holySiteName}`,
        `- **Pilgrimage Rite**: ${compiledRel?.pilgrimageRite || rel.pilgrimageRite || 'Seasonal Devotional Pilgrimage'}`,
        ...(compiledRel
          ? [
              `- **Active Rites**: ${compiledRel.ritualLabels.join(', ') || 'Seasonal Vigils'}`,
              `- **Civic Labor & Courtship Law**: ${compiledRel.laborPolicy} · ${compiledRel.householdCharter} (${compiledRel.unwedCourtshipPolicy})`,
              `- **Sacred Taboos**: ${compiledRel.tabooLabels.join(', ') || 'Oathbreaking'}`,
            ]
          : []),
        '',
        '### Sacred Mythos',
        rel.sacredMyth,
      ].join('\n'),
      tags: ['Religion', rel.theologyFamily || compiledRel?.theismName || 'Theology'],
    });
  }

  const burgsByCultureId = new Map<string, Burg[]>();
  const burgsByCultureName = new Map<string, Burg[]>();
  for (const b of burgs) {
    if (b.cultureId) {
      let arr = burgsByCultureId.get(b.cultureId);
      if (!arr) { arr = []; burgsByCultureId.set(b.cultureId, arr); }
      arr.push(b);
    }
    if (b.culture) {
      let arr = burgsByCultureName.get(b.culture);
      if (!arr) { arr = []; burgsByCultureName.set(b.culture, arr); }
      arr.push(b);
    }
  }

  for (const cult of cultures) {
    const compiledCult = cult.proceduralSpec
      ? CultureEngine.compileCulture(cult.proceduralSpec)
      : CultureEngine.getCompiledCulture({ cultures } as WorldState, cult.id);
    const cultBurgs = burgsByCultureId.get(cult.id) || burgsByCultureName.get(cult.name) || [];
    loreEntities.push({
      id: `lore_${cult.id}`,
      category: 'Cultures & Peoples',
      name: cult.name,
      summary: `${cult.ethos} civilization rooted in ${cult.heritage} (${cult.languageGroup}).`,
      body_markdown: [
        '### Cultural Traditions & Institutions',
        `- **Ethos**: ${cult.ethos}`,
        `- **Ancient Heritage**: ${cult.heritage}${compiledCult ? ` — *${compiledCult.unitNoun}* (${compiledCult.preferredTactic})` : ''}`,
        `- **Language & Chancery**: ${cult.languageGroup}`,
        ...(cult.dialectSignature ? [`- **Regional Dialect Cadence**: ${cult.dialectSignature}`] : []),
        ...(cult.languageInteractions && cult.languageInteractions.length > 0
          ? [
              `- **Linguistic Contact & Loanwords**: ${cult.languageInteractions
                .map((li) => `[[lore_${li.targetCultureId}|${li.targetCultureName}]] (${li.relation}: ${li.note})`)
                .join(' · ')}`,
            ]
          : []),
        ...(compiledCult ? [`- **Preferred Succession**: ${compiledCult.preferredSuccession}`] : []),
        ...(cult.martialTradition ? [`- **Martial Tradition**: ${cult.martialTradition}`] : []),
        ...(cult.architectureStyle ? [`- **Architecture**: ${cult.architectureStyle}`] : []),
        ...(compiledCult?.folkwayNames.length
          ? [`- **Active Folkways**: ${compiledCult.folkwayNames.join(' · ')}`]
          : cult.customs && cult.customs.length > 0
          ? [`- **Living Customs**: ${cult.customs.join(' · ')}`]
          : []),
        `- **Folklore & Epics**: ${cult.folklore}`,
        ...(cultBurgs.length > 0
          ? [
              `- **Cultural Heartlands**: ${cultBurgs
                .slice(0, 4)
                .map((b) => `[[lore_burg_${b.id}|${b.name}]]`)
                .join(', ')}`,
            ]
          : []),
      ].join('\n'),
      tags: ['Culture', cult.languageGroup],
    });
  }

  for (const route of tradeNetwork.routes.filter((r) => r.type === 'Imperial Highway' || r.trafficVolume >= 2)) {
    loreEntities.push({
      id: `lore_${route.id}`,
      category: 'Geography & Landmarks',
      name: `${route.type}: ${route.fromBurgName} — ${route.toBurgName}`,
      summary: `${route.type} spanning ${route.distanceKm} km. Commercial artery for ${route.primaryGood}.`,
      body_markdown: `
### Trade Arteries of the Known World
- **Classification**: ${route.type}
- **Distance**: ${route.distanceKm} km
- **Termini**: ${route.fromBurgName} ↔ ${route.toBurgName}
- **Primary Export**: ${route.primaryGood}
- **Transit Mode**: ${route.isMaritime ? 'Maritime shipping across open sea lanes via merchant caravels' : 'Overland route with waystations and guard patrols'}
- **Traffic Intensity**: Tier ${route.trafficVolume} Flow Index
      `.trim(),
      tags: ['Trade Route', route.type],
    });
  }


  const resolvedSettings: WorldSettings = settings.name?.trim()
    ? settings
    : {
        ...settings,
        name: resolveDistinctWorldName(settings.seed, cultures, realms, burgs, characters),
      };

  const waterBodies = generateWorldWaterBodies({
    mesh,
    sim,
    cells,
    realms,
    cultures,
    seaLevel: resolvedSettings.terrainSim.seaLevel,
    seed: resolvedSettings.seed,
    customRivers: [],
    nameRegistry,
    width: 1000,
    height: 700,
  });

  const worldState = ensureV17WorldInitialized(
    {
      settings: resolvedSettings,
      currentYear: 1042,
      cells,
      mesh,
      sim,
      realms,
      counties,
      ancientKingdoms,
      burgs,
      characters,
      cultures,
      religions,
      sagas,
      history,
      loreEntities,
      tradeNetwork,
      continents,
      rivers: [], // Handled by unified carved hydrology renderer
      waterBodies,
      appMode: 'game',
      playerRealmId: null,
      realmLaws: realms[0]?.realmLaws ? { ...realms[0].realmLaws } : undefined,
      customRivers: [],
      mapPins: [],
    },
    { inPlace: true }
  );

  reconcileFeudalHierarchy(worldState);
  syncWorldBanners(worldState);
  recalculateFeudalDemesne(worldState);
  const postInitIdx = buildWorldIndex(worldState);
  recalculateCharacterRelationships(worldState, postInitIdx);
  recalculateAllGravitas(worldState, postInitIdx);
  CarryingCapacityEngine.updateAllBurgs(worldState, false);
  for (const r of worldState.realms) {
    const cfg = getRealmCouncilConfiguration(r, worldState);
    if (!r.councilTasks) r.councilTasks = {};
    for (const seat of cfg.seats) {
      if (!r.councilTasks[seat.office]) {
        r.councilTasks[seat.office] = seat.def.defaultTask;
      }
    }
    ensureAICouncilAppointments(r, worldState, prng, false);
  }
  for (const b of worldState.burgs) {
    ensureBurgTaverns(b, worldState);
  }
  ensureAllMonarchPersonalities(worldState);

  const shouldWarmup = !Boolean((resolvedSettings as WorldSettings & { skipPreHistoryWarmup?: boolean }).skipPreHistoryWarmup);
  if (shouldWarmup) {
    try {
      const targetStartYear = resolvedSettings.year ?? 1042;
      const warmupYears = 10;
      const warmupStartYear = targetStartYear - warmupYears;
      worldState.currentYear = warmupStartYear;
      worldState.settings = { ...worldState.settings, year: warmupStartYear };
      stepEraModulator(worldState, warmupStartYear);
      const warmed = advanceTimeline(worldState, warmupYears, { stepsPerYearOverride: 4 });
      warmed.currentYear = targetStartYear;
      warmed.settings = { ...warmed.settings, year: targetStartYear };
      warmed.preHistoryWarmupComplete = true;
      ensureAllMonarchPersonalities(warmed);
      applyWorldGenEnhancements(warmed);
      // Leave sagas purely emergent from simulation history so recycled Year-1042 opening tropes never appear.
      return warmed;
    } catch (err) {
      console.error('Pre-history warmup failed, returning cold 1042 AC state:', err);
      worldState.currentYear = resolvedSettings.year ?? 1042;
      worldState.settings = { ...worldState.settings, year: resolvedSettings.year ?? 1042 };
      worldState.preHistoryWarmupComplete = false;
      stepEraModulator(worldState, worldState.currentYear);
    }
  } else {
    stepEraModulator(worldState, worldState.currentYear);
  }
  applyWorldGenEnhancements(worldState);
  return worldState;
}

export interface WarmupProgress {
  phase: 'terrain' | 'warmup' | 'finalizing';
  completedYears: number;
  totalYears: number;
  currentYear: number;
  targetYear: number;
  percent: number;
  message: string;
}

const PRE_HISTORY_WARMUP_YEARS = 10;

function yieldForFrame(): Promise<void> {
  if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
    return new Promise((resolve) => {
      window.requestAnimationFrame(() => {
        window.setTimeout(resolve, 0);
      });
    });
  }
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export async function runPreHistoryWarmupAsync(
  coldWorld: WorldState,
  targetStartYear?: number,
  onProgress?: (progress: WarmupProgress) => void,
  shouldCancel?: () => boolean
): Promise<WorldState> {
  const resolvedTargetYear = targetStartYear ?? coldWorld.settings?.year ?? coldWorld.currentYear ?? 1042;
  const totalYears = PRE_HISTORY_WARMUP_YEARS;
  const warmupStartYear = resolvedTargetYear - totalYears;

  try {
    let current: WorldState = {
      ...coldWorld,
      currentYear: warmupStartYear,
      settings: { ...coldWorld.settings, year: warmupStartYear },
    };
    stepEraModulator(current, warmupStartYear);

    onProgress?.({
      phase: 'warmup',
      completedYears: 0,
      totalYears,
      currentYear: warmupStartYear,
      targetYear: resolvedTargetYear,
      percent: 12,
      message: `Simulating Year ${warmupStartYear} AC — dawn of the decade`,
    });
    await yieldForFrame();

    for (let i = 0; i < totalYears; i++) {
      if (shouldCancel?.()) return current;

      const simYear = warmupStartYear + i + 1;
      current = advanceTimeline(current, 1, { stepsPerYearOverride: 4 });
      const completed = i + 1;
      const pct = 12 + Math.round((completed / totalYears) * 82);

      onProgress?.({
        phase: completed === totalYears ? 'finalizing' : 'warmup',
        completedYears: completed,
        totalYears,
        currentYear: simYear,
        targetYear: resolvedTargetYear,
        percent: pct,
        message:
          completed === totalYears
            ? 'Binding chronicles and enthroning monarchs'
            : `Simulating pre-history · Year ${simYear} AC`,
      });

      await yieldForFrame();
    }

    current.currentYear = resolvedTargetYear;
    current.settings = { ...current.settings, year: resolvedTargetYear };
    current.preHistoryWarmupComplete = true;
    ensureAllMonarchPersonalities(current);

    onProgress?.({
      phase: 'finalizing',
      completedYears: totalYears,
      totalYears,
      currentYear: resolvedTargetYear,
      targetYear: resolvedTargetYear,
      percent: 100,
      message: 'Atlas ready',
    });

    return current;
  } catch (err) {
    console.error('Pre-history warmup failed, returning cold state:', err);
    coldWorld.currentYear = resolvedTargetYear;
    coldWorld.settings = { ...coldWorld.settings, year: resolvedTargetYear };
    coldWorld.preHistoryWarmupComplete = false;
    stepEraModulator(coldWorld, coldWorld.currentYear);
    return coldWorld;
  }
}

export async function generateWorldWithWarmupProgress(
  settings: WorldSettings,
  onProgress?: (progress: WarmupProgress) => void,
  shouldCancel?: () => boolean
): Promise<WorldState> {
  const targetStartYear = settings.year ?? 1042;
  const warmupStartYear = targetStartYear - PRE_HISTORY_WARMUP_YEARS;

  onProgress?.({
    phase: 'terrain',
    completedYears: 0,
    totalYears: PRE_HISTORY_WARMUP_YEARS,
    currentYear: warmupStartYear,
    targetYear: targetStartYear,
    percent: 4,
    message: 'Sculpting continents, rivers, and realms',
  });
  await yieldForFrame();

  const coldWorld = generateWorld({
    ...settings,
    skipPreHistoryWarmup: true,
  } as WorldSettings);

  if (shouldCancel?.()) return coldWorld;

  const skipWarmup = Boolean((settings as WorldSettings & { skipPreHistoryWarmup?: boolean }).skipPreHistoryWarmup);
  if (skipWarmup) {
    return coldWorld;
  }

  return runPreHistoryWarmupAsync(coldWorld, targetStartYear, onProgress, shouldCancel);
}

function generateStoryCharacter(params: {
  id: string;
  name: string;
  houseName: string;
  houseMotto: string;
  title: string;
  role: CourtRole;
  gender: 'male' | 'female';
  age: number;
  realmId: string;
  countyId?: string;
  liegeId?: string;
  spouseId?: string;
  heirId?: string;
  rivalId?: string;
  loverId?: string;
  statusTrait?: string;
  educationDomain?: 'diplomacy' | 'martial' | 'stewardship' | 'intrigue' | 'learning';
  prng: PRNG;
}): Character {
  const {
    id,
    name,
    houseName,
    houseMotto,
    title,
    role,
    gender,
    age,
    realmId,
    countyId,
    liegeId,
    spouseId,
    heirId,
    rivalId,
    loverId,
    statusTrait,
    educationDomain,
    prng,
  } = params;

  const accumulatedTraits: string[] = statusTrait ? [statusTrait] : [];

  // 1. Congenital Traits (Rarity-tiered: rare/legendary traits like Genius, Giant, Dwarf, Albino, Bleeder, Imbecile stay truly scarce)
  const congenitalTraits: string[] = [];
  const congRoll = prng.next();
  if (congRoll < 0.135) {
    const tierPool =
      congRoll < 0.007
        ? WG_CONGENITAL_RARE_POOL
        : congRoll < 0.032
        ? WG_CONGENITAL_UNCOMMON_POOL
        : WG_CONGENITAL_COMMON_POOL;
    const pickedCongenital = prngShuffle(tierPool, prng).find((t) =>
      isTraitCompatibleWith(accumulatedTraits, t.name, gender)
    );
    if (pickedCongenital) {
      congenitalTraits.push(pickedCongenital.name);
      accumulatedTraits.push(pickedCongenital.name);
    }
  }

  // 2. Pick 3 distinct non-conflicting Personality Traits (without forcing Brave+Wrathful on every male ruler)
  const chosenPersonality: string[] = [];

  const shuffledPersonality = prngShuffle(WG_PERSONALITY_TRAITS, prng);
  const isExplicitWarriorRole =
    role === 'Marshal' || role === 'Court Champion' || role === 'Captain of the Guard' || role === 'Hedge Knight';
  const prioritizedPersonality =
    isExplicitWarriorRole && prng.next() < 0.45
      ? shuffledPersonality.slice().sort((a, b) => {
          const isBattleA = a.id === 'brave' || a.id === 'wrathful';
          const isBattleB = b.id === 'brave' || b.id === 'wrathful';
          return (isBattleB ? 1 : 0) - (isBattleA ? 1 : 0);
        })
      : shuffledPersonality;

  for (const t of prioritizedPersonality) {
    if (chosenPersonality.length >= 3) break;
    if (!isTraitCompatibleWith(accumulatedTraits, t.name, gender)) continue;

    chosenPersonality.push(t.name);
    accumulatedTraits.push(t.name);
  }

  // 3. Assign Education Trait (Tiers 1-4, stepping down tier if highest tier conflicts with e.g. Craven or Imbecile)
  let domain = educationDomain;
  if (!domain) {
    if (role === 'Marshal' || role === 'Court Champion' || role === 'Captain of the Guard' || role === 'Hedge Knight') {
      domain = 'martial';
    } else if (role === 'Spymaster' || role === 'Disinherited Bastard' || role === 'Smuggler King') {
      domain = 'intrigue';
    } else if (role === 'Steward' || role === 'Lord Mayor' || role === 'Merchant Guildmaster' || role === 'Guildmaster' || role === 'Portmaster' || role === 'Village Bailiff') {
      domain = 'stewardship';
    } else if (role === 'Chancellor') {
      domain = 'diplomacy';
    } else if (role === 'Court Chaplain' || role === 'Court Physician' || role === 'Village Herbalist') {
      domain = 'learning';
    } else {
      domain = prng.pick(['martial', 'stewardship', 'diplomacy', 'intrigue', 'learning']);
    }
  }

  const domainEducation = WG_EDU_BY_DOMAIN[domain];

  let educationTrait: string | undefined;
  if (age >= 16) {
    const eduTier =
      role === 'Monarch' || role === 'Marshal' || role === 'Spymaster'
        ? prng.next() > 0.4 ? 4 : 3
        : prng.range(2, 4);

    const compatibleEdu = domainEducation
      .filter((t) => isTraitCompatibleWith(accumulatedTraits, t.name, gender))
      .sort((a, b) => Math.abs((a.tier || 2) - eduTier) - Math.abs((b.tier || 2) - eduTier));
    const matchedEdu = compatibleEdu[0] || domainEducation.find((t) => t.tier === 1) || domainEducation[0];
    educationTrait = matchedEdu?.name;
    if (educationTrait) accumulatedTraits.push(educationTrait);
  }

  // 4. Physical & Health Trauma Traits (severely limit rare madness/cursed ailments like Lunatic, Possessed, Leprous)
  const physicalHealthTraits: string[] = [];
  const healthChance = age > 48 || role === 'Marshal' || role === 'Court Champion' ? 0.36 : 0.18;
  if (prng.next() < healthChance) {
    const allowRareHealth = prng.next() < 0.04;
    const healthPool = prngShuffle(
      allowRareHealth ? WG_HEALTH_POOL_ALL : WG_HEALTH_POOL_NO_RARE,
      prng
    );
    const pickedHealth = healthPool.find((t) =>
      isTraitCompatibleWith(accumulatedTraits, t.name, gender)
    );
    if (pickedHealth) {
      physicalHealthTraits.push(pickedHealth.name);
      accumulatedTraits.push(pickedHealth.name);
    }
  }

  // 5. Commander & Combat Traits — Strictly EARNED through battles, apprenticeship, or mentorship (never randomly born with them)
  const commanderTraits: string[] = [];

  // 6. Lifestyle & Infamy Traits — Adults only (age >= 16)
  const lifestyleTraits: string[] = [];
  if (age >= 16 && prng.next() < 0.30) {
    const lifePool = prngShuffle(WG_LIFESTYLE_FAME_TRAITS, prng);
    const pickedLife = lifePool.find((t) =>
      isTraitCompatibleWith(accumulatedTraits, t.name, gender)
    );
    if (pickedLife) {
      lifestyleTraits.push(pickedLife.name);
      accumulatedTraits.push(pickedLife.name);
    }
  }

  // 7. Derive AI Archetype
  const aiArchetype = deriveAIArchetype(chosenPersonality, educationTrait, role);

  // 8. Base Attributes + Prowess
  const isWarrior = role === 'Court Champion' || role === 'Marshal' || role === 'Captain of the Guard' || role === 'Hedge Knight';
  let baseDiplomacy: number;
  let baseMartial: number;
  let baseStewardship: number;
  let baseIntrigue: number;
  let baseLearning: number;
  let baseProwess: number;

  // Strict gender-neutral base attribute distribution (roles determine warrior focus; cultural/religious law handles command eligibility)
  baseMartial = isWarrior ? prng.range(13, 21) : prng.range(7, 15);
  baseProwess = role === 'Court Champion' ? prng.range(17, 25) : isWarrior ? prng.range(14, 21) : prng.range(6, 15);
  baseDiplomacy = prng.range(7, 16);
  baseStewardship = prng.range(7, 16);
  baseIntrigue = prng.range(7, 16);
  baseLearning = prng.range(7, 16);

  // 9. Stress & Dread System (filter coping outlet to avoid contradictory coping like Temperate+Drunkard or Gregarious+Isolation)
  const stress = prng.range(10, 150);
  const stressLevel: 0 | 1 | 2 | 3 = stress > 180 ? 2 : stress > 85 ? 1 : 0;
  const copingOptions = (['Drunkard', 'Flagellant', 'Profligate', 'Melancholic', 'Violent Outbursts', 'Isolation'] as const).filter(
    (opt) => {
      if (opt === 'Isolation') return isTraitCompatibleWith(accumulatedTraits, 'Reclusive', gender);
      if (opt === 'Violent Outbursts') {
        return (
          isTraitCompatibleWith(accumulatedTraits, 'Wrathful', gender) &&
          !chosenPersonality.includes('Compassionate') &&
          !chosenPersonality.includes('Forgiving')
        );
      }
      return isTraitCompatibleWith(accumulatedTraits, opt, gender);
    }
  );
  const stressCopingMechanism =
    stress > 85 && copingOptions.length > 0 ? prng.pick(copingOptions) : undefined;

  const dread = ['Monarch', 'Marshal', 'Spymaster'].includes(role) ? prng.range(20, 65) : prng.range(0, 25);
  const prestige = prng.range(150, 1800);
  const piety = prng.range(80, 850);

  // Realistic medieval initial wealth
  const treasury = ['Monarch', 'Vassal Duke', 'Steward', 'Lord Mayor'].includes(role)
    ? role === 'Monarch'
      ? prng.range(320, 580)
      : prng.range(140, 260)
    : ['Vassal Count', 'Vassal Baron', 'Merchant Guildmaster', 'Guildmaster', 'Portmaster'].includes(role)
    ? prng.range(50, 120)
    : role === 'Marshal' || role === 'Chancellor'
    ? prng.range(30, 75)
    : prng.range(12, 36);

  const menAtArms = age < 16 ? 0 : isWarrior ? 25 : 10;

  // 10. Ambitions, Flaws, Secrets (Coherent with actual personality traits, education domain & archetype)
  const hasTrait = (...names: string[]) => names.some((n) => chosenPersonality.includes(n));

  const ambitionCandidates: string[] = [];
  if (hasTrait('Ambitious', 'Brave', 'Wrathful', 'Arrogant') || domain === 'martial' || aiArchetype === 'Warmonger Vanguard') {
    ambitionCandidates.push(
      'To unify the fractured border marches under a single royal banner',
      'To build an impregnable sea fortress that withstands all sieges'
    );
  }
  if (hasTrait('Vengeful', 'Wrathful', 'Sadistic') || statusTrait === 'Disinherited Bastard') {
    ambitionCandidates.push('To settle an ancestral blood-debt and reclaim their forfeited seat');
  }
  if (hasTrait('Zealous') || domain === 'learning' || aiArchetype === 'Religious Zealot' || aiArchetype === 'Scholarly Hermit') {
    ambitionCandidates.push('To uncover the sacred lost codices of the First Age and reform the high faith');
  }
  if (hasTrait('Ambitious', 'Deceitful', 'Gregarious') || domain === 'diplomacy' || aiArchetype === 'Ruthless Schemer') {
    ambitionCandidates.push(
      'To secure a royal marriage that elevates their house above all rivals',
      'To expose the corruption of the Crown Council and seat their dynasty upon the throne'
    );
  }
  if (hasTrait('Greedy', 'Diligent', 'Just') || domain === 'stewardship') {
    ambitionCandidates.push('To forge an empire of sovereign trade guilds spanning the inland ocean');
  }
  if (hasTrait('Content', 'Humble', 'Calm', 'Temperate') && ambitionCandidates.length === 0) {
    ambitionCandidates.push('To preserve peace across the ancestral estates and safeguard the harvest');
  }
  const ambitions =
    ambitionCandidates.length > 0
      ? ambitionCandidates
      : ['To defend the ancestral hearth and secure the continuity of their house'];

  const flawCandidates: string[] = [];
  if (hasTrait('Paranoid', 'Shy')) {
    flawCandidates.push('Consuming paranoia that mistrusts even true sworn allies');
  }
  if (hasTrait('Arrogant', 'Stubborn', 'Brave', 'Impatient') && !hasTrait('Humble')) {
    flawCandidates.push('Unyielding pride that scorns compromise and treaties');
  }
  if (hasTrait('Lustful') && !hasTrait('Chaste')) {
    flawCandidates.push('A reckless carnal passion that defies royal law and council decrees');
  }
  if (hasTrait('Vengeful', 'Wrathful', 'Sadistic') && !hasTrait('Forgiving', 'Compassionate')) {
    flawCandidates.push('Unchecked vengeance that burns bridges with neighboring realms');
  }
  if (hasTrait('Greedy', 'Gluttonous') && !hasTrait('Generous', 'Temperate')) {
    flawCandidates.push('Excessive avarice and lavish spending that drains feudal coffers');
  }
  if (hasTrait('Zealous') && !hasTrait('Cynical')) {
    flawCandidates.push('Religious fanaticism that drives peaceful vassals into open rebellion');
  }
  if (hasTrait('Craven', 'Lazy') && flawCandidates.length === 0) {
    flawCandidates.push('Hesitation at moments of peril that leaves loyal allies exposed');
  }
  if (hasTrait('Honest', 'Just', 'Compassionate') && flawCandidates.length === 0) {
    flawCandidates.push('Rigid adherence to scruples that leaves them blind to courtly deceit');
  }
  const tragicFlaws =
    flawCandidates.length > 0
      ? flawCandidates
      : ['Stubborn pride in ancestral custom that resists necessary reform'];

  // Not every noble carries a dark secret: gate probability by personality, role, and flaws
  const darkSecretProb = Math.max(
    0.05,
    Math.min(
      0.72,
      0.14 +
        (hasTrait('Deceitful', 'Sadistic', 'Lustful', 'Greedy') ? 0.26 : 0) +
        (hasTrait('Arbitrary', 'Cynical', 'Vengeful', 'Ambitious') ? 0.14 : 0) +
        (role === 'Spymaster' || role === 'Smuggler King' ? 0.20 : 0) -
        (hasTrait('Honest', 'Just', 'Compassionate') ? 0.10 : 0)
    )
  );
  const darkSecrets: string[] = [];
  const isHighNobleRole =
    role === 'Monarch' ||
    role === 'Vassal Duke' ||
    role === 'Vassal Count' ||
    role === 'Crown Heir' ||
    role === 'Heir';

  if (age >= 16 && prng.next() < darkSecretProb) {
    darkSecrets.push(
      generateOrganicCharacterSecret({
        role,
        traits: chosenPersonality,
        aiArchetype,
        isHighNoble: isHighNobleRole,
        realmName: houseName ? `House ${houseName}` : 'the realm',
        burgName: houseName ? `${houseName} Keep` : 'the capital',
        prngNext: () => prng.next(),
      })
    );
  }

  const oathCandidates: string[] = [];
  if (hasTrait('Brave', 'Wrathful', 'Vengeful') || domain === 'martial') {
    oathCandidates.push(
      'Never to sheath the ancestral blade while an enemy standard flies',
      'To hold the mountain pass against all barbarian hosts unto death'
    );
  }
  if (hasTrait('Compassionate', 'Generous', 'Just', 'Zealous')) {
    oathCandidates.push('To protect every pilgrim and refugee seeking sanctuary at the gates');
  }
  if (hasTrait('Stubborn', 'Just', 'Honest') || oathCandidates.length === 0) {
    oathCandidates.push('To reclaim the sacred burial cairns of their ancient forebears');
  }
  const sacredOaths = oathCandidates;

  const isLandedNoble =
    role === 'Monarch' ||
    role === 'Vassal Duke' ||
    role === 'Vassal Count' ||
    role === 'Vassal Baron' ||
    role === 'Lord Mayor' ||
    role === 'Crown Heir' ||
    role === 'Heir' ||
    role === 'Vassal Heir';

  const initialYear = 1042;
  const birthYear = initialYear - age;
  const investitureYear = age >= 16
    ? initialYear - Math.max(2, Math.min(age - 14, Math.floor(age * 0.45)))
    : initialYear;
  const marriageYear = spouseId
    ? initialYear - Math.max(1, Math.min(Math.max(1, age - 16), Math.floor(age / 3)))
    : undefined;

  const newChar: Character = {
    id,
    name,
    houseName,
    houseMotto,
    title,
    role,
    gender,
    age,
    birthYear,
    investitureYear,
    marriageYear,
    isAlive: true,
    realmId,
    countyId,
    liegeId,
    spouseId,
    heirId,
    rivalId,
    loverId,

    baseDiplomacy,
    baseMartial,
    baseStewardship,
    baseIntrigue,
    baseLearning,
    baseProwess,

    personalityTraits: chosenPersonality,
    educationTrait,
    congenitalTraits,
    physicalHealthTraits,
    commanderTraits,
    lifestyleTraits,
    statusTrait: statusTrait || (role === 'Crown Heir' ? 'Crown Heir' : role === 'Disinherited Bastard' ? 'Disinherited Bastard' : undefined),

    aiArchetype,
    stress,
    stressLevel,
    stressCopingMechanism,
    dread,
    prestige,
    piety,
    treasury,
    menAtArms,

    ambition: prng.pick(ambitions),
    tragicFlaw: prng.pick(tragicFlaws),
    darkSecret: darkSecrets[0] || 'None',
    darkSecretRevealed: false,
    sacredOath: prng.pick(sacredOaths),

    knownSecrets: [],
    hooksHeld: [],
    hooksOnMe: [],
    opinions: {},

    coatOfArms: undefined,
  };

  // Synchronize traits with the V17 trait engine and initialize 1-2 skill passions
  syncCharacterTraits(newChar);
  ensureCharacterPassions(newChar);

  return newChar;
}

function prngShuffle<T>(array: T[], prng: PRNG): T[] {
  const result = [...array];
  for (let i = result.length - 1; i > 0; i--) {
    const j = prng.range(0, i);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

// ============================================================================
// WORLD BUILDER AUTHORING: BLANK OCEAN, HEIGHTMAP IMPORT, AUTO-POPULATE & PLACEMENT
// ============================================================================

function buildTerrainOnlySettings(
  seed?: string,
  baseSettings?: Partial<WorldSettings>
): WorldSettings {
  const resolvedSeed = seed || generateWorldSeedFromNamingEngine();
  return {
    seed: resolvedSeed,
    year: baseSettings?.year ?? 1042,
    eraName: baseSettings?.eraName ?? generateProceduralInitialEraName(resolvedSeed),
    loreTheme: baseSettings?.loreTheme ?? 'gritty-medieval',
    template: baseSettings?.template ?? 'Continents',
    climateTemplate: baseSettings?.climateTemplate ?? 'Temperate Hearth',
    realmCount: baseSettings?.realmCount ?? 10,
    duchiesPerRealm: baseSettings?.duchiesPerRealm ?? 2,
    countiesPerRealm: baseSettings?.countiesPerRealm ?? 10,
    continentCount: baseSettings?.continentCount ?? 2,
    perContinentMode: baseSettings?.perContinentMode ?? false,
    cultureCount: baseSettings?.cultureCount ?? 7,
    seaLevel: baseSettings?.seaLevel ?? 0.28,
    terrainSim: {
      windAngleDeg: baseSettings?.terrainSim?.windAngleDeg ?? 45,
      raininess: baseSettings?.terrainSim?.raininess ?? 0.65,
      seaLevel: baseSettings?.terrainSim?.seaLevel ?? baseSettings?.seaLevel ?? 0.28,
      minRiverFlow: baseSettings?.terrainSim?.minRiverFlow ?? 7.5,
      brushMode: 'mountain',
      brushSize: baseSettings?.terrainSim?.brushSize ?? 45,
      brushStrength: baseSettings?.terrainSim?.brushStrength ?? 0.65,
      brushFalloff: baseSettings?.terrainSim?.brushFalloff ?? 'medium',
    },
  };
}

function buildEmptyWorldFromMeshAndSim(
  mesh: VoronoiDualMesh,
  sim: TerrainSimulationResult,
  settings: WorldSettings,
  prng: PRNG
): WorldState {
  const { numRegions, r_x, r_y, r_polygon } = mesh;
  const cells: WorldCell[] = [];
  for (let r = 0; r < numRegions; r++) {
    const reliefType =
      sim.reliefType && sim.reliefType[r]
        ? sim.reliefType[r]
        : sim.elevation[r] >= 0.65
        ? 'mountain'
        : sim.elevation[r] >= 0.48
        ? 'hill'
        : sim.biomes[r].includes('Forest') || sim.biomes[r].includes('Taiga')
        ? 'forest'
        : null;
    const continentId = sim.continentIds
      ? sim.continentIds[r]
      : sim.elevation[r] >= settings.terrainSim.seaLevel
      ? 0
      : -1;
    cells.push({
      index: r,
      x: r_x[r],
      y: r_y[r],
      polygon: r_polygon[r],
      elevation: sim.elevation[r],
      temperature: sim.temperature[r],
      moisture: sim.rainfall[r],
      biome: sim.biomes[r],
      continentId: continentId >= 0 ? continentId : undefined,
      isCoast: sim.isCoast[r],
      isRiver: sim.isRiver[r],
      isLake: sim.isLake?.[r],
      isOcean: sim.isOcean?.[r],
      isEndorheicSea: sim.isEndorheicSea?.[r],
      lakeElevation: sim.lakeElevation?.[r],
      lakeDepth: sim.lakeDepth?.[r],
      riverFlow: Math.sqrt(sim.waterFlux[r]),
      reliefType,
      shadedRelief: sim.shadedRelief[r],
    });
  }

  const continents = summarizeContinentsFromCells(cells, settings.terrainSim.seaLevel, settings);
  const blankAffinities = detectTerrainAffinities(cells, settings.terrainSim.seaLevel);
  const activeCultures = synthesizeProceduralCultureBatch(
    Math.max(4, Math.min(14, settings.cultureCount || 7)),
    () => prng.next(),
    blankAffinities,
    getModdedCustomCultures()
  );
  const activeReligions = synthesizeProceduralReligionBatch(
    4,
    () => prng.next(),
    blankAffinities,
    activeCultures,
    getModdedCustomReligions()
  );

  const resolvedSettings: WorldSettings = settings.name?.trim()
    ? settings
    : {
        ...settings,
        name: resolveDistinctWorldName(settings.seed, activeCultures, [], [], []),
      };

  const waterBodies = generateWorldWaterBodies({
    mesh,
    sim,
    cells,
    realms: [],
    cultures: activeCultures,
    seaLevel: resolvedSettings.terrainSim.seaLevel,
    seed: resolvedSettings.seed,
    customRivers: [],
    width: 1000,
    height: 700,
  });

  return {
    settings: resolvedSettings,
    currentYear: resolvedSettings.year ?? 1042,
    cells,
    mesh,
    sim,
    realms: [],
    counties: [],
    burgs: [],
    characters: [],
    cultures: activeCultures,
    religions: activeReligions,
    sagas: [],
    history: [],
    loreEntities: [],
    continents,
    rivers: [],
    waterBodies,
    appMode: 'builder',
    playerRealmId: null,
    customRivers: [],
    mapPins: [],
    pendingDiplomaticProposals: [],
    paintRevision: 1,
    territoryRevision: 1,
    burgRevision: 1,
  };
}

export function createBlankOceanWorld(
  seed?: string,
  baseSettings?: Partial<WorldSettings>
): WorldState {
  const settings = buildTerrainOnlySettings(seed, {
    ...baseSettings,
    template: 'Archipelago',
  });
  const prng = new PRNG(settings.seed);
  cachedNoise = new Noise2D(prng);

  const WIDTH = 1000;
  const HEIGHT = 700;
  const COLS = 75;
  const ROWS = 52;

  cachedMesh = createVoronoiDualMesh(WIDTH, HEIGHT, COLS, ROWS, prng);
  initOverrideBuffers(cachedMesh.numRegions);
  cachedCustomBaseHeights = new Float32Array(cachedMesh.numRegions).fill(0.06);
  cachedPaintBuffer!.fill(0);

  const sim = runTerrainSimulation(
    cachedMesh,
    cachedNoise,
    settings.template,
    cachedPaintBuffer!,
    {
      windAngleDeg: settings.terrainSim.windAngleDeg,
      raininess: settings.terrainSim.raininess,
      seaLevel: settings.terrainSim.seaLevel,
      minRiverFlow: settings.terrainSim.minRiverFlow,
      continentCount: 0,
      climateTemplate: settings.climateTemplate || 'Temperate Hearth',
      seed: settings.seed,
      customBaseHeights: cachedCustomBaseHeights,
    },
    WIDTH,
    HEIGHT
  );
  cachedSim = sim;

  return buildEmptyWorldFromMeshAndSim(cachedMesh, sim, settings, prng);
}

export function createWorldFromHeightmap(
  heightsFloat32: Float32Array,
  imgWidth: number,
  imgHeight: number,
  seed?: string,
  baseSettings?: Partial<WorldSettings>
): WorldState {
  const settings = buildTerrainOnlySettings(seed, baseSettings);
  const prng = new PRNG(settings.seed);
  cachedNoise = new Noise2D(prng);

  const WIDTH = 1000;
  const HEIGHT = 700;
  const COLS = 75;
  const ROWS = 52;

  cachedMesh = createVoronoiDualMesh(WIDTH, HEIGHT, COLS, ROWS, prng);
  const n = cachedMesh.numRegions;
  initOverrideBuffers(n);

  const sampled = new Float32Array(n);
  const safeW = Math.max(1, imgWidth);
  const safeH = Math.max(1, imgHeight);
  for (let r = 0; r < n; r++) {
    const fx = Math.max(0, Math.min(safeW - 1, (cachedMesh.r_x[r] / WIDTH) * (safeW - 1)));
    const fy = Math.max(0, Math.min(safeH - 1, (cachedMesh.r_y[r] / HEIGHT) * (safeH - 1)));
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const x1 = Math.min(safeW - 1, x0 + 1);
    const y1 = Math.min(safeH - 1, y0 + 1);
    const tx = fx - x0;
    const ty = fy - y0;
    const h00 = heightsFloat32[y0 * safeW + x0] ?? 0;
    const h10 = heightsFloat32[y0 * safeW + x1] ?? h00;
    const h01 = heightsFloat32[y1 * safeW + x0] ?? h00;
    const h11 = heightsFloat32[y1 * safeW + x1] ?? h00;
    const top = h00 + (h10 - h00) * tx;
    const bot = h01 + (h11 - h01) * tx;
    sampled[r] = Math.max(0.02, Math.min(0.98, top + (bot - top) * ty));
  }
  cachedCustomBaseHeights = sampled;

  const sim = runTerrainSimulation(
    cachedMesh,
    cachedNoise,
    settings.template,
    cachedPaintBuffer!,
    {
      windAngleDeg: settings.terrainSim.windAngleDeg,
      raininess: settings.terrainSim.raininess,
      seaLevel: settings.terrainSim.seaLevel,
      minRiverFlow: settings.terrainSim.minRiverFlow,
      continentCount: settings.continentCount || 2,
      continentConfigs: settings.continentConfigs,
      climateTemplate: settings.climateTemplate || 'Temperate Hearth',
      seed: settings.seed,
      customBaseHeights: cachedCustomBaseHeights,
    },
    WIDTH,
    HEIGHT
  );
  cachedSim = sim;

  return buildEmptyWorldFromMeshAndSim(cachedMesh, sim, settings, prng);
}

export function autoPopulateCurrentTerrain(existingWorld: WorldState): WorldState {
  let working = existingWorld;
  if (!cachedMesh || !cachedSim) {
    working = rehydrateMeshAndSim(existingWorld);
  }
  const mesh = cachedMesh || (working.mesh as VoronoiDualMesh);
  const sim = cachedSim || (working.sim as TerrainSimulationResult);
  if (!mesh || !sim) return working;

  const seaLevel = working.settings.terrainSim?.seaLevel ?? 0.28;
  const hasLand = working.cells.some((c) => c.elevation >= seaLevel);
  if (!hasLand) return working;

  const prng = new PRNG(`${working.settings.seed}-pop-${Date.now().toString(36)}`);
  const generated = compileWorldState(mesh, sim, working.settings, prng);

  const lockedRealms = (working.realms || []).filter((r) => r.lockedFromAutoSim);
  const lockedCounties = (working.counties || []).filter((c) => c.lockedFromAutoSim);
  const lockedBurgs = (working.burgs || []).filter((b) => b.lockedFromAutoSim).map((b) => ({ ...b }));
  const lockedChars = (working.characters || []).filter((c) => c.lockedFromAutoSim);

  const lockedRegistry = new WorldNameRegistry(prng);
  for (const c of generated.cultures || []) {
    if (c.linguisticFamily) lockedRegistry.registerCultureFamily(c.name, c.linguisticFamily);
  }
  lockedRegistry.seedExistingNames({
    realms: lockedRealms,
    burgs: lockedBurgs,
    characters: lockedChars,
  });
  for (const gr of generated.realms) {
    if (lockedRegistry.isNameUsed(gr.name, 'realm')) {
      gr.name = buildDiverseRealmName(
        getGovernmentProfile(gr.government),
        lockedRegistry.nextRealmName(gr.culture),
        prng
      );
    }
    lockedRegistry.reserveName(gr.name, 'realm');
  }
  for (const gb of generated.burgs) {
    if (lockedRegistry.isNameUsed(gb.name, 'settlement') || lockedRegistry.isNameUsed(gb.name, 'realm')) {
      gb.name = lockedRegistry.nextBurgName(gb.culture, 'inland');
    } else {
      lockedRegistry.reserveName(gb.name, 'settlement');
    }
  }

  const mergedRealms = [
    ...lockedRealms,
    ...generated.realms.filter((gr) => !lockedRealms.some((lr) => lr.id === gr.id)),
  ];
  const mergedCounties = [
    ...lockedCounties,
    ...generated.counties.filter((gc) => !lockedCounties.some((lc) => lc.id === gc.id)),
  ];
  const mergedBurgs = [
    ...lockedBurgs,
    ...generated.burgs.filter((gb) => {
      if (lockedBurgs.some((lb) => lb.id === gb.id)) return false;
      return !lockedBurgs.some((lb) => Math.hypot(lb.x - gb.x, lb.y - gb.y) < 16);
    }),
  ];
  const mergedChars = [
    ...lockedChars,
    ...generated.characters.filter((gc) => !lockedChars.some((lc) => lc.id === gc.id)),
  ];

  // Re-bind locked burgs onto valid land cells & preserve custom authored borders/routes
  for (const lb of mergedBurgs) {
    if (!lb.lockedFromAutoSim) continue;
    let cell = lb.cellIndex !== undefined ? generated.cells[lb.cellIndex] : undefined;
    if (!cell || cell.elevation < seaLevel) {
      let bestLand: WorldCell | undefined;
      let bestDist = Infinity;
      for (const candidate of generated.cells) {
        if (candidate.elevation < seaLevel) continue;
        const dist = Math.hypot(candidate.x - lb.x, candidate.y - lb.y);
        if (dist < bestDist) {
          bestDist = dist;
          bestLand = candidate;
        }
      }
      if (bestLand) {
        cell = bestLand;
        lb.cellIndex = bestLand.index;
        if (bestDist > 24) {
          lb.x = bestLand.x;
          lb.y = bestLand.y;
        }
      }
    }
    if (cell) {
      if (!lb.stateId) {
        lb.stateId = cell.realmId || mergedRealms[0]?.id || 'independent';
      }
      if (lb.stateId !== 'independent' && (!lb.countyId || lb.countyId === 'unassigned')) {
        lb.countyId = cell.countyId || mergedCounties[0]?.id || 'unassigned';
      }
    }
  }

  const customRoutes = (working.tradeNetwork?.routes || []).filter((r) => r.isCustom);
  const customRouteIds = new Set(customRoutes.map((r) => r.id));
  const customCaravans = (working.tradeNetwork?.caravans || []).filter((c) => customRouteIds.has(c.routeId));
  const mergedTradeNetwork =
    customRoutes.length > 0 && generated.tradeNetwork
      ? {
          ...generated.tradeNetwork,
          routes: [
            ...generated.tradeNetwork.routes.filter((r) => !customRouteIds.has(r.id)),
            ...customRoutes,
          ],
          caravans: [...(generated.tradeNetwork.caravans || []), ...customCaravans],
        }
      : generated.tradeNetwork;

  const updatedWaterBodies = generateWorldWaterBodies({
    mesh,
    sim,
    cells: generated.cells,
    realms: mergedRealms,
    cultures: generated.cultures,
    seaLevel,
    seed: working.settings.seed,
    customRivers: working.customRivers || [],
    nameRegistry: lockedRegistry,
    width: 1000,
    height: 700,
  });

  const nextWorld: WorldState = {
    ...generated,
    realms: mergedRealms,
    counties: mergedCounties,
    burgs: mergedBurgs,
    characters: mergedChars,
    waterBodies: updatedWaterBodies,
    customRivers: working.customRivers || [],
    mapPins: working.mapPins || [],
    customBorders: working.customBorders || [],
    borderKindOverrides: working.borderKindOverrides ? { ...working.borderKindOverrides } : undefined,
    tradeNetwork: mergedTradeNetwork,
    appMode: working.appMode || 'builder',
    playerRealmId:
      working.playerRealmId && mergedRealms.some((r) => r.id === working.playerRealmId)
        ? working.playerRealmId
        : null,
    builderBaselineArchive: working.builderBaselineArchive,
    paintRevision: (working.paintRevision || 0) + 1,
    territoryRevision: (working.territoryRevision || 0) + 1,
    burgRevision: (working.burgRevision || 0) + 1,
  };

  reconcileFeudalHierarchy(nextWorld);
  syncWorldBanners(nextWorld);
  recalculateFeudalDemesne(nextWorld);
  recalculateCharacterRelationships(nextWorld);
  recalculateAllGravitas(nextWorld);
  CarryingCapacityEngine.updateAllBurgs(nextWorld, false);
  return nextWorld;
}

export function placeCustomBurg(
  world: WorldState,
  x: number,
  y: number,
  options?: {
    name?: string;
    type?: Burg['type'];
    realmId?: string;
    countyId?: string;
    population?: number;
  }
): WorldState {
  const seaLevel = world.settings.terrainSim?.seaLevel ?? 0.28;
  let bestCell: WorldCell | null = null;
  let bestDist = Infinity;
  for (const c of world.cells) {
    if (c.elevation < seaLevel || c.isLake) continue;
    const d = Math.hypot(c.x - x, c.y - y);
    if (d < bestDist) {
      bestDist = d;
      bestCell = c;
    }
  }
  if (!bestCell || bestDist > 60) {
    return world;
  }

  const prng = new PRNG(`${world.settings.seed}-burg-${world.burgs.length}-${Math.round(x)}-${Math.round(y)}`);
  const nameRegistry = new WorldNameRegistry(prng);
  for (const c of world.cultures || []) {
    if (c.linguisticFamily) nameRegistry.registerCultureFamily(c.name, c.linguisticFamily);
  }
  nameRegistry.seedExistingNames(world);
  const chosenType: Burg['type'] =
    options?.type ||
    (bestCell.isCoast ? 'Trade Port' : bestCell.elevation >= 0.62 ? 'Mountain Hamlet' : 'Market Town');

  const resolvedRealmId =
    options?.realmId ||
    bestCell.realmId ||
    world.realms[0]?.id ||
    'independent';
  const realm = world.realms.find((r) => r.id === resolvedRealmId);
  const resolvedCountyId =
    options?.realmId === 'independent'
      ? options?.countyId || 'unassigned'
      : options?.countyId ||
        bestCell.countyId ||
        world.counties.find((ct) => ct.realmId === resolvedRealmId)?.id ||
        'unassigned';
  const county = world.counties.find((ct) => ct.id === resolvedCountyId);

  const defaultPop =
    options?.population ??
    (chosenType === 'Capital Citadel'
      ? 22000
      : chosenType === 'Royal Metropolis'
      ? 16000
      : chosenType === 'Trade Port'
      ? 9500
      : chosenType === 'Border Fortress'
      ? 5400
      : chosenType === 'Market Town'
      ? 4800
      : chosenType === 'Fishing Port'
      ? 2400
      : 1400);

  const cultureName =
    realm?.culture ||
    (world.cultures.length > 0
      ? world.cultures[Math.floor(prng.next() * world.cultures.length)].name
      : CULTURAL_LINGUISTIC_FAMILIES[Math.floor(prng.next() * CULTURAL_LINGUISTIC_FAMILIES.length)]);
  const burgSiteHint = bestCell.isCoast
    ? 'coastal'
    : bestCell.reliefType === 'mountain' || bestCell.elevation > 0.55
    ? 'mountain'
    : bestCell.reliefType === 'forest'
    ? 'forest'
    : 'inland';
  const burgName = options?.name?.trim() || nameRegistry.nextBurgName(cultureName, burgSiteHint);
  const exportsList = deriveBurgExports(chosenType, bestCell.isCoast ? 'Estuary Harbor' : bestCell.isRiver ? 'River Confluence' : bestCell.reliefType === 'mountain' ? 'Mountain Pass' : 'Crossroads', bestCell, prng);
  const importsList = deriveBurgImports(exportsList, bestCell, chosenType);
  const tier: Burg['tier'] =
    chosenType === 'Capital Citadel'
      ? 'citadel'
      : chosenType === 'Royal Metropolis'
      ? 'metropolis'
      : chosenType === 'Trade Port' || chosenType === 'Fishing Port'
      ? 'port'
      : chosenType === 'Market Town' || chosenType === 'Border Fortress'
      ? 'town'
      : chosenType === 'Mountain Hamlet'
      ? 'hamlet'
      : 'village';
  const garrisonCount = deriveBurgGarrison(chosenType, defaultPop);

  const newBurg: Burg = {
    id: makeUniqueId('burg_custom'),
    name: burgName,
    x: bestDist < 18 ? x : bestCell.x,
    y: bestDist < 18 ? y : bestCell.y,
    cellIndex: bestCell.index,
    stateId: resolvedRealmId,
    countyId: resolvedCountyId,
    tier,
    type: chosenType,
    population: defaultPop,
    carryingCapacity: Math.round(defaultPop * 1.4),
    isCapital: chosenType === 'Capital Citadel',
    tradeGood: canonicalizeTradeGood(exportsList[0] || 'Grain'),
    culture: cultureName,
    exports: exportsList,
    imports: importsList,
    lore: `${burgName} is a ${chosenType.toLowerCase()} founded during the cartographer's charter.`,
    developmentLevel: chosenType === 'Capital Citadel' || chosenType === 'Royal Metropolis' ? 72 : tier === 'town' || tier === 'port' ? 54 : 36,
    garrisonCount,
    garrisonMax: Math.round(garrisonCount * 1.35),
    treasury: Math.round(defaultPop * 0.04),
    lockedFromAutoSim: true,
    ownerId: county?.rulerId || realm?.rulerId,
  };
  ensureBurgTaverns(newBurg, world);

  const isCapitalPlacement = chosenType === 'Capital Citadel' && resolvedRealmId !== 'independent';
  const nextBurgs = [
    ...world.burgs.map((b) =>
      isCapitalPlacement && b.stateId === resolvedRealmId && b.isCapital
        ? { ...b, isCapital: false }
        : b
    ),
    newBurg,
  ];
  const nextRealms = isCapitalPlacement
    ? world.realms.map((r) => (r.id === resolvedRealmId ? { ...r, capitalBurgId: newBurg.id } : r))
    : world.realms;

  return {
    ...world,
    burgs: nextBurgs,
    realms: nextRealms,
    paintRevision: (world.paintRevision || 0) + 1,
    territoryRevision: (world.territoryRevision || 0) + 1,
    burgRevision: (world.burgRevision || 0) + 1,
  };
}

export function addCustomRiver(
  world: WorldState,
  name: string,
  points: Point2D[],
  widthScale = 1.15
): WorldState {
  if (points.length < 2) return world;
  let resolvedName = name.trim();
  if (!resolvedName) {
    const midPt = points[Math.floor(points.length * 0.5)] || points[0];
    let nearestCulture: string | undefined;
    let bestDistSq = Infinity;
    for (const c of world.cells || []) {
      if (!c?.realmId) continue;
      const dSq = (c.x - midPt.x) ** 2 + (c.y - midPt.y) ** 2;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        nearestCulture = world.realms.find((r) => r.id === c.realmId)?.culture;
      }
    }
    const existingLower = new Set([
      ...(world.waterBodies || []).map((w) => w.name.toLowerCase()),
      ...(world.customRivers || []).map((r) => r.name.toLowerCase()),
    ]);
    for (let attempt = 0; attempt < 16; attempt++) {
      const candidate = generateWaterBodyName(
        'river',
        nearestCulture,
        `${world.settings.seed}_custom_river_${(world.customRivers?.length || 0) + 1}_${attempt}`
      );
      if (!existingLower.has(candidate.toLowerCase())) {
        resolvedName = candidate;
        break;
      }
    }
    if (!resolvedName) {
      resolvedName = generateWaterBodyName(
        'river',
        nearestCulture,
        `${world.settings.seed}_custom_river_${Date.now().toString(36)}`
      );
    }
  }
  const nextRiver: CustomRiver = {
    id: makeUniqueId('river_custom'),
    name: resolvedName,
    points: points.map((p) => ({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 })),
    widthScale: Math.max(0.5, Math.min(2.6, widthScale)),
  };
  return {
    ...world,
    customRivers: [...(world.customRivers || []), nextRiver],
    paintRevision: (world.paintRevision || 0) + 1,
  };
}

export function renameCustomRiver(world: WorldState, riverId: string, name: string): WorldState {
  return {
    ...world,
    customRivers: (world.customRivers || []).map((r) =>
      r.id === riverId ? { ...r, name: name.trim() || r.name } : r
    ),
    paintRevision: (world.paintRevision || 0) + 1,
  };
}

export function deleteCustomRiver(world: WorldState, riverId: string): WorldState {
  return {
    ...world,
    customRivers: (world.customRivers || []).filter((r) => r.id !== riverId),
    paintRevision: (world.paintRevision || 0) + 1,
  };
}

export function upsertMapPin(
  world: WorldState,
  pin: Omit<MapPin, 'id'> & { id?: string }
): WorldState {
  const existing = world.mapPins || [];
  if (pin.id && existing.some((p) => p.id === pin.id)) {
    return {
      ...world,
      mapPins: existing.map((p) => (p.id === pin.id ? { ...p, ...pin, id: p.id } : p)),
    };
  }
  const created: MapPin = {
    id: pin.id || makeUniqueId('pin'),
    x: pin.x,
    y: pin.y,
    label: pin.label.trim() || 'Notable Landmark',
    icon: pin.icon || 'pin',
    category: pin.category || 'Marker',
    notes: pin.notes || '',
    loreEntityId: pin.loreEntityId,
  };
  return {
    ...world,
    mapPins: [...existing, created],
  };
}

export function deleteMapPin(world: WorldState, pinId: string): WorldState {
  return {
    ...world,
    mapPins: (world.mapPins || []).filter((p) => p.id !== pinId),
  };
}