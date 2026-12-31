import { pushHistoricalEvent } from "../canonicalLedgerEngine";
import type { CommodityType } from '../../types/economy';
import type { Culture, WorldState } from '../../types/world';
import type { CompiledCultureProfile, ProceduralCultureSpec } from '../../types/culture';
import {
  ARCHITECTURE_STYLES,
  CULTURAL_ETHOS_DICT,
  CULTURAL_FOLKWAYS_DICT,
  CULTURE_PALETTE,
  HERITAGE_SUBSTRATES_DICT,
  MARTIAL_TRADITION_DICT,
} from './cultureDictionaries';
import { CultureEngine, buildFallbackSpecFromLegacyCulture } from './cultureEngine';
import { computeCultureLanguageInteractions } from './cultureGenerator';
import { computeBeliefDistance, getBeliefSystem } from '../religion/beliefSystemEngine';
import {
  WorldNameRegistry,
  cleanEuphony,
  generateHouseMotto,
  getCulturalBurgPools,
  getLinguisticFamilyLabel,
  resolveLinguisticFamily,
} from '../namingEngine';
import { getCultureNamingBridge } from './cultureNamingBridge';
import { PRNG } from '../../utils/proceduralNoise';

// ============================================================================
// DYNAMIC CULTURE EVOLUTION ENGINE (V17.6 — Gradual Assimilation, Hybridization & Divergence)
// ============================================================================

const HYBRID_PREFIXES = [
  'Estuary',
  'Marcher',
  'Borderland',
  'Chartered',
  'Riverine',
  'Crossroads',
  'Lowland',
  'Harbor',
  'Cordwainer',
  'Highland',
];

const DIVERGENT_DESCRIPTORS = [
  'Highland',
  'Frontier',
  'Outland',
  'Seafaring',
  'Deep-Valley',
  'March',
  'Upland',
  'Peninsular',
  'Northern',
  'Southern',
  'Covenant',
  'Redoubt',
];

function deterministicRand(seedStr: string): number {
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

function pickUniqueDerivedCultureName(
  candidates: string[],
  existingNamesLower: Set<string>,
  fallbackRoot: string
): string {
  for (const cand of candidates) {
    const clean = cand.replace(/\s+/g, ' ').trim();
    if (clean && !existingNamesLower.has(clean.toLowerCase())) {
      return clean;
    }
  }
  const suffixes = ['Kindred', 'League', 'Commons', 'March', 'Folk', 'Burghers', 'Vanguard', 'Concord'];
  for (const s of suffixes) {
    const attempt = `${fallbackRoot} ${s}`.replace(/\s+/g, ' ').trim();
    if (!existingNamesLower.has(attempt.toLowerCase())) return attempt;
  }
  let idx = 2;
  while (existingNamesLower.has(`${fallbackRoot} Concord ${idx}`.toLowerCase())) {
    idx++;
  }
  return `${fallbackRoot} Concord ${idx}`;
}

function buildBlendedNamingPool(
  famA: string,
  famB: string | undefined,
  seed: string
) {
  const prng = new PRNG(seed);
  const reg = new WorldNameRegistry(prng);
  const resolvedA = resolveLinguisticFamily(undefined, famA);
  const resolvedB = famB ? resolveLinguisticFamily(undefined, famB) : resolvedA;

  const male: string[] = [];
  const female: string[] = [];
  const houses: string[] = [];
  const burgs: string[] = [];
  const mottoSet = new Set<string>();

  for (let i = 0; i < 24; i++) {
    const fam = i % 2 === 0 ? resolvedA : resolvedB;
    male.push(reg.nextFirstName(fam, 'Male', `hyb_m_${seed}_${i}`));
    female.push(reg.nextFirstName(fam, 'Female', `hyb_f_${seed}_${i}`));
  }
  for (let i = 0; i < 20; i++) {
    const fam = i % 2 === 0 ? resolvedA : resolvedB;
    houses.push(reg.nextHouseName(fam));
    burgs.push(reg.nextBurgName(fam, i % 4 === 0 ? 'coastal' : 'inland'));
  }
  for (let i = 0; i < 24 && mottoSet.size < 12; i++) {
    const fam = i % 2 === 0 ? resolvedA : resolvedB;
    mottoSet.add(generateHouseMotto(fam, `hyb_motto_${seed}_${i}`));
  }

  return {
    male: Array.from(new Set(male)),
    female: Array.from(new Set(female)),
    houses: Array.from(new Set(houses)),
    burgs: Array.from(new Set(burgs)),
    mottos: Array.from(mottoSet),
  };
}

export function computeBurgCulturalAssimilationDelta(
  world: WorldState,
  burg: WorldState['burgs'][number],
  rulerCulture: CompiledCultureProfile,
  localCulture: CompiledCultureProfile
): number {
  if (rulerCulture.id === localCulture.id) return 0;

  let baseRate = 0.38; // slow multi-decade/century cultural drift per quarter (~65-120+ years)
  if (burg.isCapital) baseRate *= 1.35;
  if ((burg.connectedRouteCount || 0) >= 3) baseRate *= 1.1;
  if (burg.type === 'Trade Port' || burg.type === 'Royal Metropolis') baseRate *= 1.1;
  if ((burg.devastation || 0) > 35) baseRate *= 0.6;
  if ((burg.unrest || 0) > 55) baseRate *= 0.65;

  // Ruling culture assimilation speed vs local resistance
  const speed = rulerCulture.assimilationSpeedMult || 1.0;
  const resistance = localCulture.assimilationResistance || 1.0;

  // Same linguistic base accelerates assimilation
  const linguisticAffinity =
    rulerCulture.linguisticBaseId === localCulture.linguisticBaseId ||
    rulerCulture.secondaryLinguisticId === localCulture.linguisticBaseId
      ? 1.3
      : 0.85;

  // BeliefSystem vector distance governs how strongly faith aids or resists cultural assimilation
  const realm = world.realms?.find((r) => r.id === burg.stateId);
  const realmBs = getBeliefSystem(world, realm?.religionId || realm?.religion);
  const burgBs = getBeliefSystem(world, burg.religionId);
  let faithAffinity = realm?.religionId && burg.religionId === realm.religionId ? 1.18 : 0.85;
  if (realmBs && burgBs) {
    const dist = computeBeliefDistance(realmBs, burgBs);
    if (dist < 0.25) faithAffinity = 1.24;
    else if (dist > 0.65) faithAffinity = 0.68;
    else faithAffinity = 1.08 - dist * 0.45;
  }
  if (realm?.minorityPolicy === 'EQUAL') faithAffinity *= 1.06;
  else if (realm?.minorityPolicy === 'FORCED_CONVERSION') faithAffinity *= 0.86;

  return Math.max(0.12, Math.min(1.6, baseRate * (speed / resistance) * linguisticAffinity * faithAffinity));
}

function createHybridCulture(
  world: WorldState,
  burg: WorldState['burgs'][number],
  rulerCult: Culture,
  localCult: Culture,
  rulerProfile: CompiledCultureProfile,
  localProfile: CompiledCultureProfile,
  curYear: number
): Culture {
  const existingNames = new Set((world.cultures || []).map((c) => c.name.trim().toLowerCase()));
  const existingColors = new Set((world.cultures || []).map((c) => c.color.toLowerCase()));
  const seedKey = `${curYear}_${burg.id}_${rulerCult.id}_${localCult.id}`;
  const r = deterministicRand(seedKey);

  const rSpec = rulerCult.proceduralSpec || buildFallbackSpecFromLegacyCulture(rulerCult);
  const lSpec = localCult.proceduralSpec || buildFallbackSpecFromLegacyCulture(localCult);

  const localBridge = getCultureNamingBridge(lSpec.linguisticBaseId || localCult.linguisticFamily);
  const rulerBridge = getCultureNamingBridge(rSpec.linguisticBaseId || rulerCult.linguisticFamily);
  let seedNum = Math.max(1, Math.floor(r * 999983));
  const localPrng = () => {
    seedNum = (Math.imul(seedNum, 1664525) + 1013904223) >>> 0;
    return seedNum / 4294967296;
  };
  const stemL = localBridge.generateEthnonymStem(localPrng);
  const stemR = rulerBridge.generateEthnonymStem(localPrng);
  const blendedPhonetic = cleanEuphony(
    `${stemL.slice(0, Math.max(3, Math.ceil(stemL.length * 0.55)))}${stemR.slice(Math.floor(stemR.length * 0.45)).toLowerCase()}`
  );
  const capBlend = blendedPhonetic.charAt(0).toUpperCase() + blendedPhonetic.slice(1);
  const prefix = HYBRID_PREFIXES[Math.floor(r * HYBRID_PREFIXES.length)];

  const nameCandidates = [
    capBlend,
    `${stemL}-${stemR}`,
    `${burg.name} ${capBlend}`,
    `${prefix} ${stemL}`,
    `${prefix} ${capBlend}`,
    `${burg.name} ${stemL}`,
  ];
  const fallbackBase = capBlend.length >= 4 ? capBlend : `${stemL}-${stemR}`;
  const hybridName = pickUniqueDerivedCultureName(nameCandidates, existingNames, fallbackBase);

  // Merge up to 4 non-conflicting folkways (2 from each parent where possible)
  const folkwayIds: string[] = [];
  const combinedCandidateIds = Array.from(new Set([...(rSpec.folkwayIds || []), ...(lSpec.folkwayIds || [])]));
  for (const fwId of combinedCandidateIds) {
    if (folkwayIds.length >= 4) break;
    const fwDef = CULTURAL_FOLKWAYS_DICT.find((f) => f.id === fwId);
    if (!fwDef) continue;
    const conflict = folkwayIds.some((id) => {
      const ex = CULTURAL_FOLKWAYS_DICT.find((f) => f.id === id);
      return ex?.conflictsWith?.includes(fwId) || fwDef.conflictsWith?.includes(id);
    });
    if (!conflict) folkwayIds.push(fwId);
  }

  const ethos = CULTURAL_ETHOS_DICT.find((e) => e.id === (r > 0.45 ? rSpec.ethosId : lSpec.ethosId)) || CULTURAL_ETHOS_DICT[0];
  const heritage = HERITAGE_SUBSTRATES_DICT.find((h) => h.id === lSpec.heritageId) || HERITAGE_SUBSTRATES_DICT[0];
  const martial = MARTIAL_TRADITION_DICT.find((m) => m.id === (r > 0.5 ? rSpec.martialId : lSpec.martialId)) || MARTIAL_TRADITION_DICT[0];
  const arch = ARCHITECTURE_STYLES.find((a) => a.id === (r > 0.5 ? rSpec.architectureId : lSpec.architectureId)) || ARCHITECTURE_STYLES[0];

  const newId = `culture_hyb_${curYear}_${(world.cultures?.length || 0) + 1}`;
  const spec: ProceduralCultureSpec = {
    id: newId,
    name: hybridName,
    linguisticBaseId: lSpec.linguisticBaseId,
    secondaryLinguisticId: rSpec.linguisticBaseId !== lSpec.linguisticBaseId ? rSpec.linguisticBaseId : rSpec.secondaryLinguisticId,
    ethosId: ethos.id,
    heritageId: heritage.id,
    martialId: martial.id,
    folkwayIds,
    architectureId: arch.id,
    parentCultureIds: [rulerCult.id, localCult.id],
    originType: 'hybrid',
    foundedYear: curYear,
    hybridizationRegion: burg.name,
  };

  CultureEngine.compileCulture(spec);
  const color =
    CULTURE_PALETTE.find((c) => !existingColors.has(c.toLowerCase())) ||
    CULTURE_PALETTE[(world.cultures?.length || 0) % CULTURE_PALETTE.length];
  const burgPools = getCulturalBurgPools(undefined, spec.linguisticBaseId);
  const namingPool = buildBlendedNamingPool(spec.linguisticBaseId, spec.secondaryLinguisticId, seedKey);

  const folkwayObjects = folkwayIds
    .map((id) => CULTURAL_FOLKWAYS_DICT.find((f) => f.id === id))
    .filter((f): f is NonNullable<typeof f> => Boolean(f));

  return {
    id: newId,
    name: hybridName,
    ethos: `${ethos.label} — Synthesized from ${rulerProfile.name} statecraft and ${localProfile.name} customs in ${burg.name}.`,
    heritage: heritage.name,
    folklore: folkwayObjects.map((f) => f.description).join(' '),
    languageGroup: `${getLinguisticFamilyLabel(burgPools.family)} (Hybrid)`,
    linguisticFamily: burgPools.family,
    martialTradition: `${martial.name} (${heritage.unitNoun})`,
    architectureStyle: `${arch.name}: ${arch.materialsDescription}`,
    customs: folkwayObjects.map((f) => f.name),
    color,
    burgPrefixes: burgPools.prefixes,
    burgSuffixes: burgPools.suffixes,
    namingPool,
    proceduralSpec: spec,
  };
}

function createDivergentCulture(
  world: WorldState,
  burg: WorldState['burgs'][number],
  parentCult: Culture,
  curYear: number
): Culture {
  const existingNames = new Set((world.cultures || []).map((c) => c.name.trim().toLowerCase()));
  const existingColors = new Set((world.cultures || []).map((c) => c.color.toLowerCase()));
  const seedKey = `div_${curYear}_${burg.id}_${parentCult.id}`;
  const r = deterministicRand(seedKey);

  const pSpec = parentCult.proceduralSpec || buildFallbackSpecFromLegacyCulture(parentCult);
  const bridge = getCultureNamingBridge(pSpec.linguisticBaseId || parentCult.linguisticFamily);
  let seedNum = Math.max(1, Math.floor(r * 999983));
  const localPrng = () => {
    seedNum = (Math.imul(seedNum, 1664525) + 1013904223) >>> 0;
    return seedNum / 4294967296;
  };
  const stem = cleanEuphony(bridge.generateEthnonymStem(localPrng));
  const stemCap = stem.charAt(0).toUpperCase() + stem.slice(1);
  const desc = DIVERGENT_DESCRIPTORS[Math.floor(r * DIVERGENT_DESCRIPTORS.length)];
  const divName = pickUniqueDerivedCultureName(
    [
      stemCap,
      `${desc} ${stemCap}`,
      `${burg.name} ${stemCap}`,
      `${desc} ${burg.name}`,
    ],
    existingNames,
    `${desc} ${stemCap}`
  );
  const newEthos = CULTURAL_ETHOS_DICT[Math.floor(r * CULTURAL_ETHOS_DICT.length)] || CULTURAL_ETHOS_DICT[0];
  const newMartial = MARTIAL_TRADITION_DICT[Math.floor(((r * 7.3) % 1) * MARTIAL_TRADITION_DICT.length)] || MARTIAL_TRADITION_DICT[0];
  const heritage = HERITAGE_SUBSTRATES_DICT.find((h) => h.id === pSpec.heritageId) || HERITAGE_SUBSTRATES_DICT[0];
  const arch = ARCHITECTURE_STYLES.find((a) => a.id === pSpec.architectureId) || ARCHITECTURE_STYLES[0];

  const folkwayIds = [...(pSpec.folkwayIds || []).slice(0, 3)];
  const extraFw = CULTURAL_FOLKWAYS_DICT[Math.floor(((r * 13.7) % 1) * CULTURAL_FOLKWAYS_DICT.length)];
  if (extraFw && !folkwayIds.includes(extraFw.id)) {
    const conflict = folkwayIds.some((id) => {
      const ex = CULTURAL_FOLKWAYS_DICT.find((f) => f.id === id);
      return ex?.conflictsWith?.includes(extraFw.id) || extraFw.conflictsWith?.includes(id);
    });
    if (!conflict) folkwayIds.push(extraFw.id);
  }

  const newId = `culture_div_${curYear}_${(world.cultures?.length || 0) + 1}`;
  const spec: ProceduralCultureSpec = {
    id: newId,
    name: divName,
    linguisticBaseId: pSpec.linguisticBaseId,
    secondaryLinguisticId: pSpec.secondaryLinguisticId,
    ethosId: newEthos.id,
    heritageId: heritage.id,
    martialId: newMartial.id,
    folkwayIds,
    architectureId: arch.id,
    parentCultureIds: [parentCult.id],
    originType: 'divergent',
    foundedYear: curYear,
    hybridizationRegion: burg.name,
  };

  CultureEngine.compileCulture(spec);
  const color =
    CULTURE_PALETTE.find((c) => !existingColors.has(c.toLowerCase())) ||
    CULTURE_PALETTE[(world.cultures?.length || 0) % CULTURE_PALETTE.length];
  const burgPools = getCulturalBurgPools(undefined, spec.linguisticBaseId);
  const namingPool = buildBlendedNamingPool(spec.linguisticBaseId, spec.secondaryLinguisticId, seedKey);

  const folkwayObjects = folkwayIds
    .map((id) => CULTURAL_FOLKWAYS_DICT.find((f) => f.id === id))
    .filter((f): f is NonNullable<typeof f> => Boolean(f));

  return {
    id: newId,
    name: divName,
    ethos: `${newEthos.label} — Diverged from ${parentCult.name} along the frontier around ${burg.name}.`,
    heritage: heritage.name,
    folklore: folkwayObjects.map((f) => f.description).join(' '),
    languageGroup: `${getLinguisticFamilyLabel(burgPools.family)} (Divergent)`,
    linguisticFamily: burgPools.family,
    martialTradition: `${newMartial.name} (${heritage.unitNoun})`,
    architectureStyle: `${arch.name}: ${arch.materialsDescription}`,
    customs: folkwayObjects.map((f) => f.name),
    color,
    burgPrefixes: burgPools.prefixes,
    burgSuffixes: burgPools.suffixes,
    namingPool,
    proceduralSpec: spec,
  };
}

/**
 * Quarterly cultural contact loop:
 * 1. Advances cultural assimilation drift when a realm rules a foreign-culture burg.
 * 2. Synthesizes Hybrid Cultures in diverse trade hubs / frontier capitals.
 * 3. Triggers Cultural Divergence in distant enclaves cut off from parent hearthlands.
 */
export function stepCultureEvolutionQuarterly(
  world: WorldState,
  quarters: number = 1
): void {
  const cultures = world.cultures || [];
  const burgs = world.burgs || [];
  const realms = world.realms || [];
  if (cultures.length === 0 || burgs.length === 0 || realms.length === 0) return;

  const curYear = world.currentYear || 1042;
  const cultById = new Map(cultures.map((c) => [c.id, c]));
  const realmById = new Map(realms.map((r) => [r.id, r]));
  let spawnedNewCulture = false;

  // Count how many burgs belong to each culture (for divergence safety)
  const burgCountsByCulture = new Map<string, number>();
  for (const b of burgs) {
    if (b.cultureId) {
      burgCountsByCulture.set(b.cultureId, (burgCountsByCulture.get(b.cultureId) || 0) + 1);
    }
  }

  for (const burg of burgs) {
    const realm = realmById.get(burg.stateId);
    if (!realm) continue;
    const rulerCultId = realm.cultureId;
    const localCultId = burg.cultureId;
    if (!rulerCultId || !localCultId) continue;

    if (rulerCultId === localCultId) {
      if (burg.culturalDriftTargetId || burg.culturalDriftProgress) {
        burg.culturalDriftTargetId = undefined;
        burg.culturalDriftProgress = 0;
      }
      continue;
    }

    const rulerCult = cultById.get(rulerCultId);
    const localCult = cultById.get(localCultId);
    const rulerProfile = CultureEngine.getCompiledCulture(world, rulerCultId);
    const localProfile = CultureEngine.getCompiledCulture(world, localCultId);
    if (!rulerCult || !localCult || !rulerProfile || !localProfile) continue;

    if (burg.culturalDriftTargetId !== rulerCultId) {
      burg.culturalDriftTargetId = rulerCultId;
      burg.culturalDriftProgress = Math.max(0, (burg.culturalDriftProgress || 0) * 0.4);
    }

    const delta = computeBurgCulturalAssimilationDelta(world, burg, rulerProfile, localProfile) * quarters;
    burg.culturalDriftProgress = Math.min(100, Math.round(((burg.culturalDriftProgress || 0) + delta) * 10) / 10);

    const maxCultures = Math.max(16, Math.min(28, (world.realms?.length || 8) + 10));

    // Mild post-conquest cultural/linguistic friction before assimilation takes root
    if ((burg.culturalDriftProgress || 0) < 60 && (burg.devastation || 0) < 60) {
      const frictionUnrest = Math.min(0.3, Math.max(0.08, 0.15 * quarters));
      burg.unrest = Math.min(100, Math.round(((burg.unrest || 0) + frictionUnrest) * 10) / 10);
    }

    if (burg.culturalDriftProgress >= 100) {
      const startYear = world.settings?.year ?? 1042;
      const hybridCooldownOk = (world.lastCultureHybridYear ?? -999) + 25 <= curYear;
      const canHybridize =
        world.cultures.length < maxCultures &&
        curYear >= startYear + 45 &&
        hybridCooldownOk &&
        !spawnedNewCulture &&
        ((burg.connectedRouteCount || 0) >= 3 || burg.type === 'Trade Port' || burg.type === 'Royal Metropolis') &&
        deterministicRand(`hyb_check_${curYear}_${burg.id}`) < 0.04;

      if (canHybridize) {
        const hyb = createHybridCulture(world, burg, rulerCult, localCult, rulerProfile, localProfile, curYear);
        world.cultures.push(hyb);
        cultById.set(hyb.id, hyb);
        world.lastCultureHybridYear = curYear;
        spawnedNewCulture = true;

        burg.cultureId = hyb.id;
        burg.culture = hyb.name;
        burg.culturalDriftTargetId = undefined;
        burg.culturalDriftProgress = 0;

        // Also update its county if dominated by local culture
        const county = world.counties?.find((c) => c.id === burg.countyId);
        if (county) {
          county.cultureId = hyb.id;
          county.culture = hyb.name;
          for (const cIdx of county.cellIndices || []) {
            const cell = world.cells?.[cIdx];
            if (cell && cell.elevation >= (world.settings?.terrainSim?.seaLevel ?? 0.28)) {
              cell.minorityCultureId = localCult.id;
              cell.cultureId = hyb.id;
            }
          }
        }

        // Adopt if this occurred in the realm's capital
        if (burg.isCapital) {
          realm.cultureId = hyb.id;
          realm.culture = hyb.name;
        }

        // Syncretic cultural contact eases doctrinal exclusivity and logs a FOUNDATION myth
        const localBs = getBeliefSystem(world, burg.religionId || realm.religionId);
        if (localBs) {
          localBs.doctrine.exclusivity = Math.max(0.1, Math.round((localBs.doctrine.exclusivity - 0.06) * 100) / 100);
          localBs.cohesion = Math.min(100, localBs.cohesion + 3);
          if (localBs.centralMyths.length < 6 && !localBs.centralMyths.some((m) => m.summaryKey === `hyb_${hyb.id}`)) {
            localBs.centralMyths.push({
              id: `myth_hyb_${hyb.id}`,
              sourceEventId: `hist_hybrid_cult_${curYear}_${burg.id}`,
              motif: 'FOUNDATION',
              yearRecorded: curYear,
              actors: [hyb.name],
              places: [burg.name],
              summaryKey: `hyb_${hyb.id}`,
              summaryText: `The blending of ${rulerProfile.name} and ${localProfile.name} households in ${burg.name} birthed ${hyb.name} customs, tempering doctrinal rigidity.`,
            });
          }
        }

        if (!world.history) world.history = [];
        pushHistoricalEvent(world, {
          id: `hist_hybrid_cult_${curYear}_${burg.id}`,
          year: curYear,
          title: `Cultural Synthesis: The ${hyb.name} Emerge in ${burg.name}`,
          category: 'Diplomacy',
          description: `Generations of coexistence between ${rulerProfile.name} administrators and ${localProfile.name} burghers in ${burg.name} forged the ${hyb.name} culture (${hyb.customs?.slice(0, 2).join(', ') || 'blended folkways'}).`,
          realmId: realm.id,
          rootCauseTag: 'cultural_hybridization',
        });
      } else {
        // Pure Organic Assimilation
        burg.cultureId = rulerCult.id;
        burg.culture = rulerCult.name;
        burg.culturalDriftTargetId = undefined;
        burg.culturalDriftProgress = 0;

        const county = world.counties?.find((c) => c.id === burg.countyId);
        if (county && county.capitalBurgId === burg.id) {
          county.cultureId = rulerCult.id;
          county.culture = rulerCult.name;
        }

        if (!world.history) world.history = [];
        pushHistoricalEvent(world, {
          id: `hist_assim_${curYear}_${burg.id}`,
          year: curYear,
          title: `${burg.name} Adopts ${rulerCult.name} Customs`,
          category: 'Diplomacy',
          description: `Through courts, guild charters, and daily commerce under ${realm.name}, the townsfolk of ${burg.name} integrated into ${rulerCult.name} folkways.`,
          realmId: realm.id,
          rootCauseTag: 'cultural_assimilation',
        });
      }
    }
  }

  // Periodic Enclave Cultural Divergence (rare, spanning multiple decades/centuries)
  const startYear = world.settings?.year ?? 1042;
  const divCooldownOk = (world.lastCultureHybridYear ?? -999) + 25 <= curYear;
  const maxCulturesDiv = Math.max(16, Math.min(28, (world.realms?.length || 8) + 10));
  if (!spawnedNewCulture && world.cultures.length < maxCulturesDiv && curYear >= startYear + 60 && curYear % 15 === 0 && divCooldownOk) {
    for (const [cId, count] of burgCountsByCulture.entries()) {
      if (count < 7) continue;
      const parentCult = cultById.get(cId);
      if (!parentCult || parentCult.proceduralSpec?.originType === 'divergent') continue;

      const cBurgs = burgs.filter((b) => b.cultureId === cId);
      const anchorBurg = cBurgs[0];
      const distantBurg = cBurgs.find(
        (b) =>
          !b.isCapital &&
          anchorBurg &&
          Math.hypot(b.x - anchorBurg.x, b.y - anchorBurg.y) > 280 &&
          (b.stateId !== anchorBurg.stateId || (b.devastation || 0) < 25)
      );
      if (distantBurg && deterministicRand(`div_roll_${curYear}_${distantBurg.id}`) < 0.015) {
        const div = createDivergentCulture(world, distantBurg, parentCult, curYear);
        world.cultures.push(div);
        cultById.set(div.id, div);
        world.lastCultureHybridYear = curYear;
        spawnedNewCulture = true;

        distantBurg.cultureId = div.id;
        distantBurg.culture = div.name;
        const county = world.counties?.find((c) => c.id === distantBurg.countyId);
        if (county) {
          county.cultureId = div.id;
          county.culture = div.name;
          for (const b of burgs) {
            if (b.countyId === county.id) {
              b.cultureId = div.id;
              b.culture = div.name;
            }
          }
        }

        // Cultural divergence nudges local BeliefSystem internalStrain slightly
        const divBs = getBeliefSystem(world, distantBurg.religionId);
        if (divBs) {
          divBs.internalStrain = Math.min(1, Math.round((divBs.internalStrain + 0.05) * 100) / 100);
        }

        if (!world.history) world.history = [];
        pushHistoricalEvent(world, {
          id: `hist_div_${curYear}_${distantBurg.id}`,
          year: curYear,
          title: `Regional Divergence: ${div.name} Distinct from ${parentCult.name}`,
          category: 'Diplomacy',
          description: `Separated by distance and distinct frontier burdens around ${distantBurg.name}, provincial dialects and law-customs diverged from ${parentCult.name} into the ${div.name} tradition.`,
          realmId: distantBurg.stateId,
          rootCauseTag: 'cultural_divergence',
        });
        break;
      }
    }
  }

  if (spawnedNewCulture) {
    CultureEngine.clearCache();
    computeCultureLanguageInteractions({
      cultures: world.cultures,
      realms: world.realms,
      counties: world.counties,
      burgs: world.burgs,
      cells: world.cells,
      mesh: world.mesh,
      religions: world.religions,
    });
  }
}

export function getCulturesSpecialtyCommodityList(cultureId: string | undefined, world: WorldState): CommodityType[] {
  const compiled = CultureEngine.getCompiledCulture(world, cultureId);
  return compiled?.specialtyGoods || [];
}
