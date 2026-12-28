import type { CultureNamingPool, ProceduralCultureSpec } from '../../types/culture';
import type {
  Culture,
  CultureLanguageInteraction,
  Realm,
  TerrainAffinity,
  WorldCell,
  WorldState,
} from '../../types/world';
import {
  CULTURAL_LINGUISTIC_FAMILIES,
  WorldNameRegistry,
  generateHouseMotto,
  getCulturalBurgPools,
  getCulturalGrammarLexemes,
  getLinguisticFamilyLabel,
  resolveLinguisticFamily,
} from '../namingEngine';
import { PRNG } from '../../utils/proceduralNoise';
import {
  ARCHITECTURE_STYLES,
  CULTURAL_ETHOS_DICT,
  CULTURAL_FOLKWAYS_DICT,
  CULTURE_PALETTE,
  HERITAGE_SUBSTRATES_DICT,
  MARTIAL_TRADITION_DICT,
  type CulturalEthosDef,
  type FolkwayDef,
  type HeritageSubstrateDef,
} from './cultureDictionaries';
import {
  CultureEngine,
  buildFallbackSpecFromLegacyCulture,
} from './cultureEngine';
import {
  CULTURE_NAMING_REGISTRY,
  getCultureNamingBridge,
  type CultureNamingBridge,
} from './cultureNamingBridge';

// ============================================================================
// PROCEDURAL CULTURE GENERATOR (V17.5 — Terrain-Coherent & Zero-Orphan Pipeline)
// ============================================================================

function shuffleWithPrng<T>(items: T[], prng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(prng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function uniqueStrings(arr: string[]): string[] {
  return Array.from(new Set(arr.filter(Boolean)));
}

function buildNamingPoolFromBridge(
  bridge: CultureNamingBridge,
  prng: () => number,
  linguisticBaseId?: string
): CultureNamingPool {
  const familySet = new Set<string>(CULTURAL_LINGUISTIC_FAMILIES);
  const resolvedFam = resolveLinguisticFamily(undefined, linguisticBaseId || bridge.id);
  const useRegistry = familySet.has(bridge.id) && resolvedFam === bridge.id;

  if (useRegistry) {
    const poolPrng = new PRNG(`pool_${resolvedFam}_${Math.floor(prng() * 1_000_000_000)}`);
    const reg = new WorldNameRegistry(poolPrng);
    const male: string[] = [];
    const female: string[] = [];
    const houses: string[] = [];
    const burgs: string[] = [];
    const mottoSet = new Set<string>();

    for (let i = 0; i < 30; i++) male.push(reg.nextFirstName(resolvedFam, 'Male', `pool_m_${resolvedFam}`));
    for (let i = 0; i < 30; i++) female.push(reg.nextFirstName(resolvedFam, 'Female', `pool_f_${resolvedFam}`));
    for (let i = 0; i < 25; i++) houses.push(reg.nextHouseName(resolvedFam));
    for (let i = 0; i < 25; i++) burgs.push(reg.nextBurgName(resolvedFam, i % 4 === 0 ? 'coastal' : 'inland'));
    for (let i = 0; i < 45 && mottoSet.size < 15; i++) {
      mottoSet.add(generateHouseMotto(resolvedFam, `motto_${resolvedFam}_${i}_${Math.floor(poolPrng.next() * 1e6)}`));
    }

    return {
      male: uniqueStrings(male),
      female: uniqueStrings(female),
      houses: uniqueStrings(houses),
      burgs: uniqueStrings(burgs),
      mottos: Array.from(mottoSet),
    };
  }

  return {
    male: uniqueStrings(Array.from({ length: 30 }, () => bridge.generateGivenName('male', prng))),
    female: uniqueStrings(Array.from({ length: 30 }, () => bridge.generateGivenName('female', prng))),
    houses: uniqueStrings(Array.from({ length: 25 }, () => bridge.generateHouseName(prng))),
    burgs: uniqueStrings(Array.from({ length: 25 }, () => bridge.generateBurgName(prng))),
    mottos: uniqueStrings(Array.from({ length: 24 }, () => bridge.generateMotto(prng))).slice(0, 15),
  };
}

function filterHeritagesByTerrain(params: {
  isCoast?: boolean;
  isRiver?: boolean;
  meanElevation?: number;
  meanMoisture?: number;
  affinities?: TerrainAffinity[];
}): HeritageSubstrateDef[] {
  const affSet = new Set(params.affinities || []);
  const isCoast = params.isCoast ?? affSet.has('coastal');
  const isRiver = params.isRiver ?? (affSet.has('coastal') || affSet.has('temperate'));
  const meanElev =
    params.meanElevation ?? (affSet.has('mountain') ? 0.62 : 0.35);
  const meanMoist =
    params.meanMoisture ??
    (affSet.has('forest') ? 0.56 : affSet.has('temperate') ? 0.45 : affSet.has('arid') || affSet.has('steppe') ? 0.24 : 0.4);

  const filtered = HERITAGE_SUBSTRATES_DICT.filter((h) => {
    if (h.requiredTerrain?.coast && !isCoast) return false;
    if (h.requiredTerrain?.river && !isRiver) return false;
    if (
      h.requiredTerrain?.minElevation !== undefined &&
      meanElev < h.requiredTerrain.minElevation
    ) {
      return false;
    }
    if (
      h.requiredTerrain?.minMoisture !== undefined &&
      meanMoist < h.requiredTerrain.minMoisture
    ) {
      return false;
    }
    if (
      h.requiredTerrain?.maxMoisture !== undefined &&
      meanMoist > h.requiredTerrain.maxMoisture
    ) {
      return false;
    }
    return true;
  });

  return filtered.length > 0 ? filtered : HERITAGE_SUBSTRATES_DICT;
}

function pickUniqueCultureName(
  ethos: CulturalEthosDef,
  heritage: HeritageSubstrateDef,
  bridge: CultureNamingBridge,
  prng: () => number,
  usedNames: Set<string>
): string {
  const ethosWords = ethos.label.split(/[\s&-]+/).filter((w) => w.length > 2);
  const shortEthos = ethosWords[0] || 'Stalwart';
  const heritageNoun = heritage.name.split(/\s+/).pop() || 'Folk';
  const heritagePrefix = heritage.name.split(/[\s-]+/)[0] || 'Crown';

  // Generate genuinely varied ethnonym/toponym stems from the family phonology
  // rather than repeating the static family label ("Skaldic", "Valorian", etc.)
  const demonymSuffixes = ['i', 'an', 'ian', 'ish', 'ling', 'er', 'ic', 'ese'];
  const stems: string[] = [];
  for (let i = 0; i < 6; i++) {
    const s = bridge.generateEthnonymStem(prng).trim();
    if (s && !stems.some((x) => x.toLowerCase() === s.toLowerCase())) {
      stems.push(s);
    }
  }
  const stemA = stems[0] || 'Beran';
  const stemB = stems[1] || stemA;
  const stemC = stems[2] || stemA;

  const makeDemonym = (stem: string, suf: string): string => {
    const clean = stem.replace(/[aeiouy]+$/i, '');
    if (clean.length >= 3 && /^[aeiou]/i.test(suf)) return `${clean}${suf}`;
    return `${stem}${suf}`;
  };

  const d1 = makeDemonym(stemA, demonymSuffixes[Math.floor(prng() * demonymSuffixes.length)]);
  const d2 = makeDemonym(stemB, demonymSuffixes[Math.floor(prng() * demonymSuffixes.length)]);
  const d3 = makeDemonym(stemC, demonymSuffixes[Math.floor(prng() * demonymSuffixes.length)]);
  const pluralizeDemonym = (d: string) => (/(?:sh|ch|s|x|z|i)$/i.test(d) ? d : `${d}s`);

  const templates = shuffleWithPrng(
    [
      d1,
      pluralizeDemonym(d1),
      `${shortEthos} ${d2}`,
      `${heritagePrefix} ${d1}`,
      `${d2} ${heritageNoun}`,
      `${stemA} Folk`,
      `${stemB} League`,
      `${stemC} Confederation`,
      `Free ${pluralizeDemonym(d3)}`,
      `${shortEthos} ${stemA}`,
      `${heritagePrefix}-${d2}`,
      `High ${d1}`,
      `Lowland ${d2}`,
      `Marcher ${d3}`,
      `${d1} Kin`,
    ],
    prng
  );

  for (const cand of templates) {
    const clean = cand.trim().replace(/\s{2,}/g, ' ');
    if (clean && !usedNames.has(clean.toLowerCase())) {
      usedNames.add(clean.toLowerCase());
      return clean;
    }
  }
  const fallback = `${d1} ${heritageNoun}`;
  usedNames.add(fallback.toLowerCase());
  return fallback;
}

function buildSingleCultureObject(opts: {
  id: string;
  linguisticBaseId: string;
  heritagePool: HeritageSubstrateDef[];
  prng: () => number;
  usedNames: Set<string>;
  usedColors: Set<string>;
  index: number;
  architectureOverride?: (typeof ARCHITECTURE_STYLES)[number];
}): Culture {
  const { id, linguisticBaseId, heritagePool, prng, usedNames, usedColors, index, architectureOverride } = opts;
  const bridge = getCultureNamingBridge(linguisticBaseId);
  const heritage = heritagePool[Math.floor(prng() * heritagePool.length)] || HERITAGE_SUBSTRATES_DICT[0];
  const ethos = CULTURAL_ETHOS_DICT[Math.floor(prng() * CULTURAL_ETHOS_DICT.length)];
  const martial = MARTIAL_TRADITION_DICT[Math.floor(prng() * MARTIAL_TRADITION_DICT.length)];
  const arch = architectureOverride || ARCHITECTURE_STYLES[Math.floor(prng() * ARCHITECTURE_STYLES.length)];

  const chosenFolkways: FolkwayDef[] = [];
  const shuffledFolkways = shuffleWithPrng(CULTURAL_FOLKWAYS_DICT, prng);
  const targetFolkways = prng() > 0.72 ? 5 : prng() > 0.35 ? 4 : 3;
  for (const fw of shuffledFolkways) {
    if (chosenFolkways.length >= targetFolkways) break;
    const conflict = chosenFolkways.some(
      (cf) =>
        cf.id === fw.id ||
        cf.conflictsWith?.includes(fw.id) ||
        fw.conflictsWith?.includes(cf.id)
    );
    if (!conflict) chosenFolkways.push(fw);
  }

  const cultureName = pickUniqueCultureName(ethos, heritage, bridge, prng, usedNames);
  const color =
    CULTURE_PALETTE.find((c) => !usedColors.has(c.toLowerCase())) ||
    CULTURE_PALETTE[index % CULTURE_PALETTE.length];
  usedColors.add(color.toLowerCase());

  const spec: ProceduralCultureSpec = {
    id,
    name: cultureName,
    linguisticBaseId,
    ethosId: ethos.id,
    heritageId: heritage.id,
    martialId: martial.id,
    folkwayIds: chosenFolkways.map((f) => f.id),
    architectureId: arch.id,
    originType: 'ancient',
    foundedYear: 1042,
  };

  CultureEngine.compileCulture(spec);
  const burgPools = getCulturalBurgPools(undefined, linguisticBaseId);
  const namingPool = buildNamingPoolFromBridge(bridge, prng, linguisticBaseId);

  return {
    id,
    name: cultureName,
    ethos: `${ethos.label} — ${ethos.ethosDescription}`,
    heritage: heritage.name,
    folklore: chosenFolkways.map((f) => f.description).join(' '),
    languageGroup: getLinguisticFamilyLabel(burgPools.family),
    linguisticFamily: burgPools.family,
    martialTradition: `${martial.name} (${heritage.unitNoun})`,
    architectureStyle: `${arch.name}: ${arch.materialsDescription}`,
    customs: chosenFolkways.map((f) => f.name),
    color,
    burgPrefixes: burgPools.prefixes,
    burgSuffixes: burgPools.suffixes,
    namingPool,
    proceduralSpec: spec,
  };
}

/**
 * Generates initial cultures before realms/counties exist (for WorldGenerator & Builder worlds),
 * respecting modded preset entries while equipping every culture with a ProceduralCultureSpec.
 */
export function synthesizeProceduralCultureBatch(
  count: number,
  prngInput: () => number,
  dominantAffinities: TerrainAffinity[] = [],
  moddedCultures: Array<{
    name: string;
    ethos: string;
    heritage: string;
    folklore?: string;
    languageGroup: string;
    linguisticFamily?: string;
    color: string;
    burgPrefixes?: string[];
    burgSuffixes?: string[];
  }> = []
): Culture[] {
  CultureEngine.clearCache();
  const prng = prngInput;
  const result: Culture[] = [];
  const usedNames = new Set<string>();
  const usedColors = new Set<string>();

  for (const mc of moddedCultures) {
    if (result.length >= count) break;
    usedNames.add(mc.name.toLowerCase());
    usedColors.add(mc.color.toLowerCase());
    const id = `culture_${result.length + 1}`;
    const family = mc.linguisticFamily || 'valorian';
    const bridge = getCultureNamingBridge(family);
    const base: Culture = {
      id,
      name: mc.name,
      ethos: mc.ethos,
      heritage: mc.heritage,
      folklore: mc.folklore || `${mc.heritage}. ${mc.ethos}.`,
      languageGroup: mc.languageGroup,
      linguisticFamily: family,
      martialTradition: 'Feudal Retinues & Chartered Militias',
      architectureStyle: 'Ashlar & Timber Keeps',
      customs: ['Wergild Restitution Fines', 'Hospitality of Bread & Salt'],
      color: mc.color,
      burgPrefixes: mc.burgPrefixes,
      burgSuffixes: mc.burgSuffixes,
      namingPool: buildNamingPoolFromBridge(bridge, prng),
    };
    base.proceduralSpec = buildFallbackSpecFromLegacyCulture(base);
    CultureEngine.compileCulture(base.proceduralSpec);
    result.push(base);
  }

  const availableBases = shuffleWithPrng([...CULTURAL_LINGUISTIC_FAMILIES], prng);
  const archPool = shuffleWithPrng(ARCHITECTURE_STYLES, prng);
  const heritagePool = filterHeritagesByTerrain({ affinities: dominantAffinities });

  for (let i = result.length; i < count; i++) {
    const linguisticBaseId = availableBases[i % availableBases.length] || 'valorian';
    result.push(
      buildSingleCultureObject({
        id: `culture_${i + 1}`,
        linguisticBaseId,
        heritagePool,
        prng,
        usedNames,
        usedColors,
        index: i,
        architectureOverride: archPool[i % archPool.length],
      })
    );
  }

  return result;
}

/**
 * Full V17.5 Procedural Culture Generation Pipeline on an existing WorldState:
 * clusters counties into contiguous terrain regions, assigns 1 terrain-coherent
 * culture per cluster, binds all counties/burgs/realms/characters, and asserts Zero Orphaned Cultures.
 */
export function generateProceduralCultures(
  world: WorldState,
  prng: () => number
): void {
  CultureEngine.clearCache();
  const counties = world.counties || [];
  const burgs = world.burgs || [];
  if (counties.length === 0 || burgs.length === 0) return;

  // 1. Cluster Counties into Contiguous Terrain Regions (expanded to 7-14 rich cultural regions)
  const targetCultureClusters = Math.min(14, Math.max(7, Math.ceil(counties.length / 4)));
  const maxCountiesPerCluster = Math.max(2, Math.ceil(counties.length / targetCultureClusters));
  const clusters: Array<{
    id: string;
    countyIds: string[];
    isCoast: boolean;
    isRiver: boolean;
    meanElevation: number;
    meanMoisture: number;
  }> = [];

  const availableCounties = [...counties];
  let clusterIdx = 1;

  while (availableCounties.length > 0 && clusters.length < targetCultureClusters) {
    const seed = availableCounties.shift()!;
    const clusterCountyIds = [seed.id];
    const seedCells = (seed.cellIndices || [])
      .map((idx) => world.cells?.[idx])
      .filter((c): c is WorldCell => Boolean(c));

    let coastCount = seedCells.filter((c) => c.isCoast).length;
    let riverCount = seedCells.filter((c) => c.isRiver).length;
    let totalElev = seedCells.reduce((s, c) => s + (c.elevation || 0), 0);
    let totalMoist = seedCells.reduce((s, c) => s + (c.moisture || 0), 0);
    let cellTotal = Math.max(1, seedCells.length);

    for (let i = availableCounties.length - 1; i >= 0; i--) {
      if (clusterCountyIds.length >= maxCountiesPerCluster) break;
      const cand = availableCounties[i];
      const sharesBorder = cand.cellIndices?.some((cIdx) =>
        seed.cellIndices?.some((sIdx) => Math.abs(cIdx - sIdx) < 8)
      );
      if (sharesBorder || availableCounties.length <= 2) {
        clusterCountyIds.push(cand.id);
        const candCells = (cand.cellIndices || [])
          .map((idx) => world.cells?.[idx])
          .filter((c): c is WorldCell => Boolean(c));
        coastCount += candCells.filter((c) => c.isCoast).length;
        riverCount += candCells.filter((c) => c.isRiver).length;
        totalElev += candCells.reduce((s, c) => s + (c.elevation || 0), 0);
        totalMoist += candCells.reduce((s, c) => s + (c.moisture || 0), 0);
        cellTotal += Math.max(1, candCells.length);
        availableCounties.splice(i, 1);
      }
    }

    clusters.push({
      id: `cluster_${clusterIdx++}`,
      countyIds: clusterCountyIds,
      isCoast: coastCount / cellTotal > 0.35,
      isRiver: riverCount / cellTotal > 0.4,
      meanElevation: totalElev / cellTotal,
      meanMoisture: totalMoist / cellTotal,
    });
  }

  // Assign any remaining counties beyond cluster #6 to the closest cluster
  if (availableCounties.length > 0 && clusters.length > 0) {
    availableCounties.forEach((rem, idx) => {
      clusters[idx % clusters.length].countyIds.push(rem.id);
    });
  }

  // 2. Instantiate 1 Culture per Active Cluster
  world.cultures = [];
  const registryKeys = Object.keys(CULTURE_NAMING_REGISTRY);
  const availableBases =
    registryKeys.length > 0 ? shuffleWithPrng(registryKeys, prng) : [...CULTURAL_LINGUISTIC_FAMILIES];
  const usedNames = new Set<string>();
  const usedColors = new Set<string>();
  const archPool = shuffleWithPrng(ARCHITECTURE_STYLES, prng);

  clusters.forEach((cluster, idx) => {
    const linguisticBaseId = availableBases[idx % availableBases.length] || 'valorian';
    const heritagePool = filterHeritagesByTerrain({
      isCoast: cluster.isCoast,
      isRiver: cluster.isRiver,
      meanElevation: cluster.meanElevation,
      meanMoisture: cluster.meanMoisture,
    });
    const culture = buildSingleCultureObject({
      id: `culture_${idx + 1}`,
      linguisticBaseId,
      heritagePool,
      prng,
      usedNames,
      usedColors,
      index: idx,
      architectureOverride: archPool[idx % archPool.length],
    });

    world.cultures.push(culture);

    for (const cId of cluster.countyIds) {
      const county = counties.find((c) => c.id === cId);
      if (county) {
        county.cultureId = culture.id;
        county.culture = culture.name;
      }
      for (const b of burgs.filter((x) => x.countyId === cId)) {
        b.cultureId = culture.id;
        b.culture = culture.name;
      }
    }
  });

  bindProceduralCulturesToWorld(world);
}

/**
 * Synchronizes cultureId, successionLaw, character cultureId/realmCultureId,
 * and enforces the Zero Orphaned Cultures post-condition after map territories & burgs exist.
 */
export function bindProceduralCulturesToWorld(world: WorldState): void {
  const cultures = world.cultures || [];
  const counties = world.counties || [];
  const burgs = world.burgs || [];
  const realms = world.realms || [];
  const characters = world.characters || [];

  if (cultures.length === 0) return;

  const cultById = new Map<string, Culture>();
  const cultByNameLower = new Map<string, Culture>();
  for (const c of cultures) {
    cultById.set(c.id, c);
    cultByNameLower.set(c.name.trim().toLowerCase(), c);
    if (!c.proceduralSpec) {
      c.proceduralSpec = buildFallbackSpecFromLegacyCulture(c);
    }
    CultureEngine.compileCulture(c.proceduralSpec);
  }

  // Bind realms
  realms.forEach((realm, idx) => {
    const capital = burgs.find((b) => b.id === realm.capitalBurgId);
    const matched =
      (realm.cultureId && cultById.get(realm.cultureId)) ||
      (realm.culture && cultByNameLower.get(realm.culture.trim().toLowerCase())) ||
      (capital?.cultureId && cultById.get(capital.cultureId)) ||
      (capital?.culture && cultByNameLower.get(capital.culture.trim().toLowerCase())) ||
      cultures[idx % cultures.length];
    if (matched) {
      realm.cultureId = matched.id;
      realm.culture = matched.name;
      const compiled = CultureEngine.getCompiledCulture(world, matched.id);
      if (!realm.successionLaw && compiled) {
        realm.successionLaw = compiled.preferredSuccession;
      }
    }
  });

  const realmMap = new Map(realms.map((r) => [r.id, r]));

  // Bind counties
  for (const county of counties) {
    const parentRealm = realmMap.get(county.realmId);
    const matched =
      (county.cultureId && cultById.get(county.cultureId)) ||
      (county.culture && cultByNameLower.get(county.culture.trim().toLowerCase())) ||
      (parentRealm?.cultureId && cultById.get(parentRealm.cultureId)) ||
      cultures[0];
    if (matched) {
      county.cultureId = matched.id;
      county.culture = matched.name;
    }
  }

  const countyMap = new Map(counties.map((c) => [c.id, c]));

  // Bind burgs
  for (const burg of burgs) {
    const county = burg.countyId ? countyMap.get(burg.countyId) : undefined;
    const realm = realmMap.get(burg.stateId);
    const matched =
      (burg.cultureId && cultById.get(burg.cultureId)) ||
      (burg.culture && cultByNameLower.get(burg.culture.trim().toLowerCase())) ||
      (county?.cultureId && cultById.get(county.cultureId)) ||
      (realm?.cultureId && cultById.get(realm.cultureId)) ||
      cultures[0];
    if (matched) {
      burg.cultureId = matched.id;
      burg.culture = matched.name;
    }
  }

  // Hard Post-Condition Assertion: Zero Orphaned Cultures
  if (counties.length > 0 && burgs.length > 0) {
    const capitalCountyIds = new Set<string>(
      realms
        .map((r) => burgs.find((b) => b.id === r.capitalBurgId)?.countyId)
        .filter((cid): cid is string => Boolean(cid))
    );
    cultures.forEach((culture, idx) => {
      const attachedCounties = counties.filter((c) => c.cultureId === culture.id);
      const attachedBurgs = burgs.filter((b) => b.cultureId === culture.id);
      if (attachedCounties.length === 0 || attachedBurgs.length === 0) {
        const targetCounty =
          counties.find((c) => !capitalCountyIds.has(c.id)) || counties[idx % counties.length];
        if (targetCounty) {
          targetCounty.cultureId = culture.id;
          targetCounty.culture = culture.name;
          const countyBurgs = burgs.filter((b) => b.countyId === targetCounty.id);
          if (countyBurgs.length > 0) {
            for (const b of countyBurgs) {
              b.cultureId = culture.id;
              b.culture = culture.name;
            }
          } else {
            const fallbackBurg = burgs[idx % burgs.length];
            if (fallbackBurg) {
              fallbackBurg.cultureId = culture.id;
              fallbackBurg.culture = culture.name;
            }
          }
        }
      }
    });
  }

  // Bind characters to county culture & sovereign realm culture
  for (const ch of characters) {
    const county = ch.countyId ? countyMap.get(ch.countyId) : undefined;
    const realm = realmMap.get(ch.realmId);
    if (!ch.cultureId) {
      ch.cultureId = county?.cultureId || realm?.cultureId || cultures[0]?.id;
    }
    if (!ch.realmCultureId) {
      ch.realmCultureId = realm?.cultureId || ch.cultureId;
    }
  }

  CultureEngine.clearCache();
}

function scoreCellForCultureHearth(cell: WorldCell, cult: Culture): number {
  const fam = cult.linguisticFamily || resolveLinguisticFamily(cult.name, cult.linguisticFamily);
  let score = 10;
  if (cell.isRiver) score += 4;
  if (cell.isCoast) score += 3;

  if (fam === 'kharaz') {
    score += cell.elevation >= 0.56 || cell.reliefType === 'mountain' ? 28 : -4;
    if (cell.reliefType === 'hill') score += 12;
  } else if (fam === 'alpine') {
    score += cell.elevation >= 0.5 || cell.reliefType === 'mountain' || cell.reliefType === 'hill' ? 26 : -4;
    if (cell.temperature < 0.5) score += 8;
  } else if (fam === 'skaldic') {
    score += cell.temperature < 0.45 ? 18 : -6;
    if (cell.isCoast) score += 16;
  } else if (fam === 'taiga') {
    score += cell.temperature < 0.42 || cell.biome.includes('Taiga') ? 24 : -5;
    if (cell.reliefType === 'forest' || cell.isRiver) score += 10;
  } else if (fam === 'qadiri') {
    score += cell.temperature >= 0.58 && cell.moisture < 0.42 ? 26 : -5;
    if (cell.biome.includes('Desert') || cell.biome.includes('Savanna')) score += 12;
  } else if (fam === 'sunsteppe') {
    score += (cell.temperature >= 0.5 && cell.moisture <= 0.45) || cell.biome.includes('Steppe') || cell.biome.includes('Savanna') ? 24 : -3;
    if (cell.isRiver) score += 8;
  } else if (fam === 'sylvathi') {
    score += cell.biome.includes('Forest') || cell.reliefType === 'forest' ? 24 : 0;
    if (cell.biome.includes('Wetland') || cell.moisture > 0.52) score += 10;
  } else if (fam === 'fenland') {
    score += cell.biome.includes('Wetland') || cell.reliefType === 'swamp' || cell.moisture > 0.58 ? 28 : -4;
    if (cell.isRiver) score += 12;
  } else if (fam === 'maritime' || fam === 'insular') {
    score += cell.isCoast ? 28 : -10;
    if (cell.isRiver) score += 8;
  } else if (fam === 'estuary') {
    score += (cell.isCoast || cell.isRiver) && cell.elevation < 0.42 ? 26 : -5;
  } else if (fam === 'steppic') {
    score += cell.biome.includes('Steppe') || (cell.moisture >= 0.25 && cell.moisture <= 0.48 && cell.elevation < 0.52) ? 24 : -3;
  } else if (fam === 'ostlandic') {
    score += cell.biome.includes('Taiga') || cell.biome.includes('Temperate') ? 16 : 0;
    if (cell.isRiver) score += 10;
  } else if (fam === 'iberan') {
    score += cell.elevation >= 0.42 && cell.temperature >= 0.45 ? 16 : 2;
    if (cell.isCoast) score += 6;
  } else {
    // valorian / byzantion
    score += cell.biome.includes('Temperate') ? 16 : 4;
    if (cell.isRiver || cell.isCoast) score += 8;
  }
  return score;
}

/**
 * Distributes cultures across world cells using terrain-, river-, coast-, and border-aware
 * multi-source weighted diffusion, creating natural multi-province cultural regions and border minorities.
 */
export function distributeCulturesSpatially(params: {
  cells: WorldCell[];
  mesh: { r_neighbors: number[][] };
  cultures: Culture[];
  realms?: Realm[];
  seaLevel: number;
  prng: () => number;
}): void {
  const { cells, mesh, cultures, realms = [], seaLevel, prng } = params;
  if (!cells.length || !cultures.length || !mesh?.r_neighbors) return;

  const landCells = cells.filter((c) => c.elevation >= seaLevel);
  if (landCells.length === 0) return;

  // Pick well-spaced, terrain-matched hearthland cells for each culture
  const chosenHearths: { culture: Culture; cell: WorldCell }[] = [];
  const usedIndices = new Set<number>();

  // First try anchoring against realm heartlands or scenic geographic cells
  const candidatePool = landCells.length > 260
    ? landCells.filter((_, idx) => idx % 2 === 0 || landCells[idx].isCoast || landCells[idx].isRiver || landCells[idx].elevation > 0.55)
    : landCells;

  for (let i = 0; i < cultures.length; i++) {
    const cult = cultures[i];
    let bestCell = landCells[Math.floor((i / cultures.length) * landCells.length)] || landCells[0];
    let bestScore = -Infinity;

    for (const c of candidatePool) {
      if (usedIndices.has(c.index)) continue;
      let minDist = Infinity;
      for (const h of chosenHearths) {
        const d = Math.hypot(c.x - h.cell.x, c.y - h.cell.y);
        if (d < minDist) minDist = d;
      }
      const distBonus = chosenHearths.length === 0 ? 40 : Math.min(180, minDist) * 0.48;
      const spacingPenalty = minDist < 75 ? -90 : 0;
      const realmBonus = realms.some((r) => r.cultureId === cult.id && c.realmId === r.id) ? 14 : 0;
      const score = scoreCellForCultureHearth(c, cult) + distBonus + spacingPenalty + realmBonus + prng() * 6;
      if (score > bestScore) {
        bestScore = score;
        bestCell = c;
      }
    }

    usedIndices.add(bestCell.index);
    chosenHearths.push({ culture: cult, cell: bestCell });
  }

  // Multi-source Dijkstra maintaining top 2 closest cultures per cell for organic minorities
  type CultNode = { cellIdx: number; cultIdx: number; cost: number };
  const heap: CultNode[] = [];
  const push = (n: CultNode) => {
    heap.push(n);
    let idx = heap.length - 1;
    while (idx > 0) {
      const p = (idx - 1) >> 1;
      if (heap[p].cost <= heap[idx].cost) break;
      [heap[p], heap[idx]] = [heap[idx], heap[p]];
      idx = p;
    }
  };
  const pop = (): CultNode | undefined => {
    if (heap.length === 0) return undefined;
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      let idx = 0;
      const len = heap.length;
      while (true) {
        const l = idx * 2 + 1;
        const r = idx * 2 + 2;
        let sm = idx;
        if (l < len && heap[l].cost < heap[sm].cost) sm = l;
        if (r < len && heap[r].cost < heap[sm].cost) sm = r;
        if (sm === idx) break;
        [heap[idx], heap[sm]] = [heap[sm], heap[idx]];
        idx = sm;
      }
    }
    return top;
  };

  const nCells = cells.length;
  const bestCult = new Int16Array(nCells).fill(-1);
  const bestCost = new Float32Array(nCells).fill(Infinity);
  const secondCult = new Int16Array(nCells).fill(-1);
  const secondCost = new Float32Array(nCells).fill(Infinity);

  chosenHearths.forEach((h, cultIdx) => {
    bestCult[h.cell.index] = cultIdx;
    bestCost[h.cell.index] = 0;
    push({ cellIdx: h.cell.index, cultIdx, cost: 0 });
  });

  const neighbors = mesh.r_neighbors;
  while (heap.length > 0) {
    const cur = pop()!;
    const { cellIdx, cultIdx, cost } = cur;
    if (cost > secondCost[cellIdx]) continue;
    const cult = cultures[cultIdx];
    const fam = cult.linguisticFamily || 'valorian';
    const curCell = cells[cellIdx];

    for (const nIdx of neighbors[cellIdx] || []) {
      const nbr = cells[nIdx];
      if (!nbr) continue;

      let stepCost = 1.0;
      const isWater = nbr.elevation < seaLevel;
      if (isWater) {
        stepCost = fam === 'maritime' || fam === 'skaldic' || fam === 'byzantion' || fam === 'insular' || fam === 'estuary' ? 4.6 : 16.5;
      } else {
        if (nbr.reliefType === 'mountain' || nbr.elevation >= 0.62) {
          stepCost = fam === 'kharaz' || fam === 'alpine' ? 1.05 : 4.2;
        } else if (nbr.reliefType === 'forest') {
          stepCost = fam === 'sylvathi' || fam === 'ostlandic' || fam === 'taiga' ? 0.8 : 1.55;
        }
        if (nbr.isRiver) stepCost *= 0.65;
        if (nbr.isCoast && (fam === 'maritime' || fam === 'skaldic' || fam === 'insular' || fam === 'estuary')) stepCost *= 0.6;
        if (nbr.biome.includes('Desert') && fam !== 'qadiri' && fam !== 'sunsteppe') stepCost *= 2.1;
        if (nbr.biome.includes('Tundra') && fam !== 'skaldic' && fam !== 'ostlandic' && fam !== 'taiga') stepCost *= 1.85;
        if (curCell.realmId && nbr.realmId && curCell.realmId !== nbr.realmId) {
          stepCost *= 1.28; // Realm borders gently bias cultural diffusion without clipping organically
        }
      }

      const warp = 1.0 + Math.sin(nbr.x * 0.029 + nbr.y * 0.023 + cultIdx * 1.9) * 0.28;
      const nextCost = cost + stepCost * Math.max(0.55, warp);
      if (isWater && nextCost > 26) continue;

      if (bestCult[nIdx] === cultIdx) {
        if (nextCost < bestCost[nIdx]) {
          bestCost[nIdx] = nextCost;
          push({ cellIdx: nIdx, cultIdx, cost: nextCost });
        }
      } else if (nextCost < bestCost[nIdx]) {
        if (bestCult[nIdx] !== -1) {
          secondCult[nIdx] = bestCult[nIdx];
          secondCost[nIdx] = bestCost[nIdx];
        }
        bestCult[nIdx] = cultIdx;
        bestCost[nIdx] = nextCost;
        push({ cellIdx: nIdx, cultIdx, cost: nextCost });
      } else if (nextCost < secondCost[nIdx] && bestCult[nIdx] !== cultIdx) {
        secondCult[nIdx] = cultIdx;
        secondCost[nIdx] = nextCost;
        push({ cellIdx: nIdx, cultIdx, cost: nextCost });
      }
    }
  }

  for (const cell of cells) {
    if (cell.elevation < seaLevel) {
      cell.cultureId = undefined;
      cell.minorityCultureId = undefined;
      continue;
    }
    let idx = bestCult[cell.index];
    if (idx < 0) {
      // Offshore island fallback to nearest hearth
      let minD = Infinity;
      chosenHearths.forEach((h, hi) => {
        const d = Math.hypot(cell.x - h.cell.x, cell.y - h.cell.y);
        if (d < minD) {
          minD = d;
          idx = hi;
        }
      });
    }
    if (idx >= 0 && cultures[idx]) {
      cell.cultureId = cultures[idx].id;
      const sec = secondCult[cell.index];
      if (
        sec >= 0 &&
        sec !== idx &&
        cultures[sec] &&
        secondCost[cell.index] <= Math.max(bestCost[cell.index], 1) * 1.24
      ) {
        cell.minorityCultureId = cultures[sec].id;
      } else {
        cell.minorityCultureId = undefined;
      }
    }
  }
}

const FAMILY_DIALECT_DESCRIPTOR: Record<string, string> = {
  valorian: 'Chivalric Chancery · -ia / -mont / -ford cadence',
  skaldic: 'Nordic Fjord-Tongue · -vik / -heim / -gard cadence',
  qadiri: 'Oasis Classical · Al- / -abad / -qasr cadence',
  sylvathi: 'Brythonic Woodland · Caer / -glyn / -coed cadence',
  kharaz: 'Deep-Forge Runic · -dum / -kar / -kadr cadence',
  byzantion: 'Archonate Hellenic · -polis / -kastron / -eia cadence',
  steppic: 'Ordu Nomadic · -ordu / -bulak / -tagh cadence',
  ostlandic: 'Boyar Slavonic · -grad / -bor / -mir cadence',
  iberan: 'Sierra Castellan · -oza / -castro / -puerto cadence',
  maritime: 'Lagoon Mercantile · -porto / -mare / -ini cadence',
  alpine: 'Canton Alemannic · -tal / -berg / -egg cadence',
  estuary: 'Hanseatic Lowland · -drecht / -vliet / -haven cadence',
  sunsteppe: 'Sogdian Caravan · -kand / -dar / -marz cadence',
  insular: 'Pelagic Archipelago · -ness / -ay / -cove cadence',
  fenland: 'Mireland Reed-Speech · -hythe / -lode / -fen cadence',
  taiga: 'Kalevan Boreal · -jarvi / -koski / -salmi cadence',
};

/**
 * Computes real spatial, political (superstrate/substrate), maritime (adstrate), and
 * ecclesiastical (liturgical) language interactions between all active cultures,
 * attaching dialectSignature and languageInteractions to each Culture.
 */
export function computeCultureLanguageInteractions(world: {
  cultures: Culture[];
  realms?: WorldState['realms'];
  counties?: WorldState['counties'];
  burgs?: WorldState['burgs'];
  cells?: WorldState['cells'];
  mesh?: WorldState['mesh'];
  religions?: WorldState['religions'];
}): void {
  const cultures = world.cultures || [];
  if (cultures.length === 0) return;

  const cultById = new Map<string, Culture>();
  const cultByNameLower = new Map<string, Culture>();
  for (const c of cultures) {
    cultById.set(c.id, c);
    cultByNameLower.set(c.name.trim().toLowerCase(), c);
    const fam = resolveLinguisticFamily(c.name, c.linguisticFamily);
    c.linguisticFamily = c.linguisticFamily || fam;
    if (!c.dialectSignature) {
      c.dialectSignature = `${FAMILY_DIALECT_DESCRIPTOR[fam] || FAMILY_DIALECT_DESCRIPTOR.valorian}`;
    }
  }

  const resolveCult = (idOrName?: string): Culture | undefined => {
    if (!idOrName) return undefined;
    return cultById.get(idOrName) || cultByNameLower.get(idOrName.trim().toLowerCase());
  };

  const realmById = new Map((world.realms || []).map((r) => [r.id, r]));
  const countyById = new Map((world.counties || []).map((c) => [c.id, c]));

  // Track contact pairs: key = `${srcId}::${dstId}`
  type ContactRecord = {
    source: Culture;
    target: Culture;
    relation: CultureLanguageInteraction['relation'];
    score: number;
    note: string;
  };
  const contacts = new Map<string, ContactRecord>();
  const upsertContact = (
    source: Culture,
    target: Culture,
    relation: CultureLanguageInteraction['relation'],
    scoreDelta: number,
    note: string
  ) => {
    if (source.id === target.id) return;
    const key = `${source.id}::${target.id}`;
    const existing = contacts.get(key);
    if (!existing) {
      contacts.set(key, { source, target, relation, score: scoreDelta, note });
    } else {
      existing.score += scoreDelta;
      if (relation === 'superstrate' || (relation === 'liturgical' && existing.relation === 'adstrate')) {
        existing.relation = relation;
        existing.note = note;
      }
    }
  };

  // 1. Border adstrate contact across neighboring cells (using county or realm cultures)
  const cells = world.cells || [];
  const neighbors = world.mesh?.r_neighbors;
  if (cells.length > 0 && neighbors) {
    const cellCultureCache = new Map<number, Culture | undefined>();
    const getCellCulture = (idx: number): Culture | undefined => {
      if (cellCultureCache.has(idx)) return cellCultureCache.get(idx);
      const cell = cells[idx];
      let res: Culture | undefined;
      if (cell) {
        const county = cell.countyId ? countyById.get(cell.countyId) : undefined;
        const realm = cell.realmId ? realmById.get(cell.realmId) : undefined;
        res =
          resolveCult(cell.cultureId) ||
          resolveCult(county?.cultureId || county?.culture) ||
          resolveCult(realm?.cultureId || realm?.culture);
      }
      cellCultureCache.set(idx, res);
      return res;
    };

    for (let i = 0; i < cells.length; i++) {
      const cA = getCellCulture(i);
      if (!cA) continue;
      for (const nIdx of neighbors[i] || []) {
        if (nIdx <= i) continue;
        const cB = getCellCulture(nIdx);
        if (!cB || cA.id === cB.id) continue;
        upsertContact(
          cA,
          cB,
          'adstrate',
          1,
          `Frontier borderland speech contact between ${cA.name} and ${cB.name} marches.`
        );
        upsertContact(
          cB,
          cA,
          'adstrate',
          1,
          `Frontier borderland speech contact between ${cB.name} and ${cA.name} marches.`
        );
      }
    }
  }

  // 2. Political Superstrate / Substrate contact where a Realm governs a County/Burg of a different culture
  for (const county of world.counties || []) {
    const realm = realmById.get(county.realmId);
    const rCult = resolveCult(realm?.cultureId || realm?.culture);
    const cCult = resolveCult(county.cultureId || county.culture);
    if (rCult && cCult && rCult.id !== cCult.id) {
      upsertContact(
        cCult,
        rCult,
        'superstrate',
        18,
        `${rCult.name} chancery serves as ruling superstrate over ${cCult.name} provinces.`
      );
      upsertContact(
        rCult,
        cCult,
        'substrate',
        12,
        `${cCult.name} substrate lends regional place-stems to ${rCult.name} administration.`
      );
    }
  }

  // 3. Shared-faith liturgical contact & maritime sea-lane adstrate contact
  const realmCulturesByReligion = new Map<string, Culture[]>();
  const coastalCultures = new Set<string>();
  for (const r of world.realms || []) {
    const rCult = resolveCult(r.cultureId || r.culture);
    if (!rCult) continue;
    const relKey = (r.religionId || r.religion || '').toLowerCase();
    if (relKey) {
      const arr = realmCulturesByReligion.get(relKey) || [];
      if (!arr.some((x) => x.id === rCult.id)) arr.push(rCult);
      realmCulturesByReligion.set(relKey, arr);
    }
  }
  for (const cell of cells) {
    if (!cell.isCoast || !cell.realmId) continue;
    const r = realmById.get(cell.realmId);
    const rCult = resolveCult(r?.cultureId || r?.culture);
    if (rCult) coastalCultures.add(rCult.id);
  }

  for (const group of realmCulturesByReligion.values()) {
    if (group.length < 2) continue;
    const anchor = group[0];
    for (let i = 1; i < group.length; i++) {
      upsertContact(
        group[i],
        anchor,
        'liturgical',
        10,
        `Shared ecclesiastical liturgy carries ${anchor.name} sacred lexicon into ${group[i].name} scriptoria.`
      );
    }
  }

  const coastalArr = Array.from(coastalCultures)
    .map((id) => cultById.get(id))
    .filter((c): c is Culture => Boolean(c));
  const seaAnchor =
    coastalArr.find((c) => c.linguisticFamily === 'maritime' || c.linguisticFamily === 'skaldic') ||
    coastalArr[0];
  if (seaAnchor && coastalArr.length > 1) {
    for (const c of coastalArr) {
      if (c.id === seaAnchor.id) continue;
      upsertContact(
        c,
        seaAnchor,
        'adstrate',
        7,
        `Maritime harbor trade blends ${seaAnchor.name} nautical terms into ${c.name} port towns.`
      );
    }
  }

  // Guarantee every culture has at least 1 meaningful language interaction if >= 2 cultures exist
  if (cultures.length >= 2) {
    for (let i = 0; i < cultures.length; i++) {
      const c = cultures[i];
      const hasAny = Array.from(contacts.values()).some((cr) => cr.source.id === c.id);
      if (!hasAny) {
        const peer = cultures[(i + 1) % cultures.length];
        upsertContact(
          c,
          peer,
          'adstrate',
          4,
          `Overland caravan and envoy contact links ${c.name} scribes with ${peer.name} tongues.`
        );
      }
    }
  }

  // Materialize top 3 interactions per culture with clean borrowable stems
  for (const cult of cultures) {
    const outgoing = Array.from(contacts.values())
      .filter((cr) => cr.source.id === cult.id)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);

    cult.languageInteractions = outgoing.map((cr) => {
      const targetFam = resolveLinguisticFamily(cr.target.name, cr.target.linguisticFamily);
      const lex = getCulturalGrammarLexemes(targetFam);
      const loanSuffixes =
        cr.relation === 'adstrate'
          ? [...lex.coastalSuffixes.slice(0, 2), ...lex.compoundSuffixes.slice(0, 2)]
          : cr.relation === 'superstrate' || cr.relation === 'liturgical'
          ? [...lex.placeEndings.slice(0, 2), ...lex.compoundSuffixes.slice(0, 2)]
          : [...lex.compoundSuffixes.slice(0, 3)];
      const loanPrefixes = lex.compoundRoots.slice(0, 3);

      return {
        targetCultureId: cr.target.id,
        targetCultureName: cr.target.name,
        targetFamily: targetFam,
        relation: cr.relation,
        loanPrefixes: Array.from(new Set(loanPrefixes)),
        loanSuffixes: Array.from(new Set(loanSuffixes)),
        note: cr.note,
      };
    });
  }
}

export function syncCulturesIntoNameRegistry(
  registry: WorldNameRegistry,
  cultures: Culture[]
): void {
  for (const c of cultures) {
    const fam = resolveLinguisticFamily(c.name, c.linguisticFamily);
    registry.registerCultureDialect(c.name, {
      family: fam,
      interactions: (c.languageInteractions || []).map((li) => ({
        targetCultureName: li.targetCultureName,
        targetFamily: li.targetFamily,
        relation: li.relation,
        loanPrefixes: li.loanPrefixes,
        loanSuffixes: li.loanSuffixes,
      })),
    });
  }
}
