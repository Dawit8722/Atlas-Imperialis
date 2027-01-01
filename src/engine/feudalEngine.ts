import { pushHistoricalEvent } from "./canonicalLedgerEngine";
import { makeUniqueId } from '../utils/uniqueId';
import {
  WorldState,
  Burg,
  County,
  Realm,
  Character,
  Holding,
  WorldCell,
  CourtRole,
  TitleTier,
  HistoricalEvent,
  BurgEconomicLedger,
} from '../types/world';
import { getV17Trait, V17Stat } from './v17TraitDB';
import { counterUnit, nextDeterministicId, worldRand } from './proceduralDepthCore';
import { shouldReportScopedEvent } from './eventScope';
import {
  getGovernmentProfile,
  getRealmSovereignRank,
  stripRealmPrefix,
  getTitleTierRank,
  getLowerTitleTier,
  getHeirStyleForRealm,
  getSubordinateVassalStyle,
  isCharacterRoyalLineage,
  isImmediateRoyalFamilyChild,
  isRoyalSiblingOfMonarch,
  sanitizeNonRoyalTitle,
  type RoyalLineageLookup,
} from './fantasyTables';
import { buildUsedHeraldrySet, generateUniqueHouseHeraldry, syncWorldBanners } from '../utils/heraldryBridge';
import {
  generateCultureAwareFirstName,
  generateCultureAwareHouseName,
  generateHouseMotto,
  sanitizeHouseName,
} from './namingEngine';
import { recordRealmBudgetExtra } from './economyEngine';
import { ReligionEngine } from './religion/religionEngine';
import { CultureEngine } from './culture/cultureEngine';
import {
  computeBiomeClimateHabitability,
  deriveGeographicMinesForBurg,
  getBurgMiningSummary,
} from './miningEngine';
import { generateOrganicCharacterSecret } from './organicSecretsEngine';
import {
  computeSettlementEconomicProfile,
  syncCountyDevelopmentFromBurgs,
} from './settlementDevelopmentEngine';
import { getPrestigeRank } from './characterStandingEngine';

export function hasEqualMartialGenderLaw(realm?: Realm, world?: WorldState): boolean {
  const effectiveGenderLaw = realm?.realmLaws?.gender || world?.realmLaws?.gender;
  if (effectiveGenderLaw === 'Cognatic') return true;
  if (realm && world) {
    const cult = CultureEngine.getCompiledCulture(world, realm.cultureId || realm.culture);
    const rel = ReligionEngine.getCompiledReligion(world, realm.religionId || realm.religion);
    if (cult?.femaleCommandersAllowed === true || rel?.femaleCommandersAllowed === true) {
      return true;
    }
  }
  const gov = String(realm?.government || '');
  return /equal|egalitarian|matriarch|amazon|valkyr|cognatic/i.test(gov);
}

export function ensureDynastyOnTitleGrant(
  char: Character,
  seatBurg: Burg | undefined,
  world: WorldState
): void {
  if (!char) return;
  const existing = sanitizeHouseName(char.houseName);
  if (!existing || /^(lowborn|commoner|commoners)$/i.test(existing)) {
    const realm = world.realms?.find((r) => r.id === (seatBurg?.stateId || char.realmId));
    const usedHouses = new Set<string>(
      (world.characters || [])
        .map((c) => sanitizeHouseName(c.houseName).toLowerCase())
        .filter(Boolean)
    );
    const newHouse = generateCultureAwareHouseName(
      realm?.culture || seatBurg?.culture,
      usedHouses,
      seatBurg?.name,
      `dyn_${char.id}_${world.currentYear}`
    );
    char.houseName = newHouse;
    char.isNobleHouse = true;
    const cleanFirst = (char.name || 'Noble')
      .replace(/\s+of\s+House\s+.*$/i, '')
      .replace(/\s+the\s+Lowborn$/i, '')
      .trim();
    char.name = `${cleanFirst || 'Noble'} of House ${newHouse}`;
  } else {
    char.houseName = existing;
    char.isNobleHouse = true;
  }
}

function recordRealmBuildingOutlay(realm: Realm | undefined, cost: number): void {
  if (!realm || cost <= 0) return;
  if (realm.budget) {
    realm.budget.pendingCycleTotals = realm.budget.pendingCycleTotals || {};
    realm.budget.pendingCycleTotals.buildingSubsidies =
      Math.round(((realm.budget.pendingCycleTotals.buildingSubsidies || 0) + cost) * 10) / 10;
    if (realm.budget.lastReport) {
      realm.budget.lastReport.buildingSubsidies =
        Math.round(((realm.budget.lastReport.buildingSubsidies || 0) + cost) * 10) / 10;
    }
  }
}

let _idCounter = 0;
function generateFeudalId(prefix: string): string {
  _idCounter = (_idCounter + 1) % 1000000;
  const suffix = Math.floor(counterUnit('feudal_id', prefix, _idCounter, 0, 's') * 1679616)
    .toString(36)
    .padStart(4, '0');
  return `${prefix}_${_idCounter}_${suffix}`;
}

// ============================================================================
// 1. FEUDAL DEMESNE & TITLE TIER CALCULATIONS
// ============================================================================

export function calculateDemesneLimit(character: Character): number {
  let traitBonus = 0;
  const seen = new Set<string>();
  const addSingle = (t: string | undefined) => {
    if (!t || seen.has(t)) return;
    seen.add(t);
    const mod = getV17Trait(t)?.stats?.STEWARDSHIP;
    if (mod !== undefined) traitBonus += mod;
  };
  const addTraitList = (list?: string[]) => {
    if (!list) return;
    for (let i = 0; i < list.length; i++) {
      addSingle(list[i]);
    }
  };
  addTraitList(character.v17Traits);
  addTraitList(character.personalityTraits);
  addTraitList(character.congenitalTraits);
  addTraitList(character.physicalHealthTraits);
  addTraitList(character.commanderTraits);
  addTraitList(character.lifestyleTraits);
  addSingle(character.educationTrait);
  addSingle(character.statusTrait);
  const rawStew = character.baseStewardship || 10;
  const effectiveStew = Math.max(0, Math.round(rawStew * (1 + traitBonus)));

  const tier = character.titleTier || (
    character.role === 'Monarch' ? 'King' :
    character.role === 'Vassal Duke' ? 'Duke' :
    character.role === 'Vassal Count' ? 'Count' :
    character.role === 'Lord Mayor' ? 'Mayor' :
    character.role === 'Master Artisan' || character.role === 'Peasant Folk Hero' || character.role === 'Village Bailiff' ? 'Commoner' : 'Baron'
  );

  const rankBonus =
    tier === 'Emperor' ? 5 :
    tier === 'King' ? 4 :
    tier === 'Duke' ? 3 :
    tier === 'Count' ? 2 :
    tier === 'Mayor' ? 1 :
    tier === 'Baron' ? 1 : 0;

  return Math.max(1, 3 + Math.floor(effectiveStew / 4) + rankBonus);
}

export interface PopulationBreakdown {
  urbanPop: number;
  ruralPop: number;
  totalPop: number;
}

export interface RealmMilitaryBreakdown extends PopulationBreakdown {
  avgDev: number;
  levyCount: number;
  menAtArmsTotal: number;
  heavyInfantry: number;
  knights: number;
  crossbowmen: number;
  pikemen: number;
  culturalGuard: number;
  siegeEngines: number;
  totalMobilizedForce: number;
}

export function computeBurgTerritoryPopulation(burg: Burg, world: WorldState): PopulationBreakdown {
  const urbanPop = burg.population < 50 ? Math.round(burg.population * 1000) : Math.round(burg.population || 2500);
  let ruralPop = 0;

  if (burg.cellIndices && burg.cellIndices.length > 0 && world.cells && world.cells.length > 0) {
    for (const idx of burg.cellIndices) {
      const cell = world.cells[idx];
      if (!cell) continue;
      const dens = Math.max(12, cell.populationDensity || 48);
      ruralPop += Math.round(dens * 68);
    }
  } else {
    ruralPop = Math.round(urbanPop * 1.45);
  }

  return { urbanPop, ruralPop, totalPop: urbanPop + ruralPop };
}

export function computeCountyPopulation(county: County, world: WorldState): PopulationBreakdown {
  const countyBurgs = (world.burgs || []).filter((b) => b.countyId === county.id);
  let urbanPop = 0;
  for (const b of countyBurgs) {
    urbanPop += b.population < 50 ? Math.round(b.population * 1000) : Math.round(b.population || 1500);
  }

  let ruralPop = 0;
  for (const cIdx of county.cellIndices || []) {
    const cell = world.cells?.[cIdx];
    if (!cell) continue;
    const dens = Math.max(12, cell.populationDensity || 48);
    ruralPop += Math.round(dens * 68);
  }
  if (ruralPop === 0) {
    const dev = county.development || 30;
    ruralPop = Math.round((county.cellIndices?.length || 10) * 680 * (1 + dev / 100));
  }

  return { urbanPop, ruralPop, totalPop: urbanPop + ruralPop };
}

function computeConcaveDomainPopulation(rawPop: number): number {
  const pop = Math.max(0, rawPop);
  if (pop <= 180000) return pop;
  return 180000 + Math.sqrt((pop - 180000) * 180000) * 0.55;
}

export function getMenAtArmsRankCeiling(tier: Character['titleTier'] | undefined): number {
  switch (tier) {
    case 'Emperor':
      return 9500;
    case 'King':
      return 6800;
    case 'Duke':
      return 2800;
    case 'Count':
      return 1100;
    case 'Baron':
    case 'Mayor':
      return 450;
    default:
      return 220;
  }
}

export function computeFiscalMenAtArmsCap(
  realm: Realm | undefined,
  character: Character | undefined,
  world: WorldState
): number {
  const tier = character?.titleTier || (realm?.government === 'Empire' ? 'Emperor' : realm?.government === 'Kingdom' ? 'King' : realm?.government === 'Duchy' ? 'Duke' : 'Count');
  const rankCeiling = getMenAtArmsRankCeiling(tier);
  const rankFloor =
    tier === 'Emperor' || tier === 'King' ? 320 :
    tier === 'Duke' ? 150 :
    tier === 'Count' ? 65 : 25;

  const rep = realm?.budget?.lastReport;
  const realmBurgsCount = realm ? (world.burgs || []).filter((b) => b.stateId === realm.id).length : 1;
  const grossRev = rep
    ? Math.max(
        10,
        (rep.domainTax || 0) +
          (rep.vassalTax || 0) +
          (rep.scutageAndAidsIncome || 0) +
          (rep.customsTariffs || 0) +
          (rep.mintingIncome || 0) +
          (rep.tributeIncome || 0)
      )
    : Math.max(18, realmBurgsCount * 22);

  // Sustainable professional force consumes at most ~42% of monthly Crown gross revenue at ~0.018g/man
  const fiscalSustainable = Math.round((grossRev * 0.42) / 0.018);
  return Math.max(rankFloor, Math.min(rankCeiling, fiscalSustainable));
}

export function computeRealmMilitaryBreakdown(realmId: string, world: WorldState): RealmMilitaryBreakdown {
  const realm = (world.realms || []).find((r) => r.id === realmId);
  const ruler = realm ? (world.characters || []).find((c) => c.id === realm.rulerId && c.isAlive !== false) : undefined;
  const realmBurgs = (world.burgs || []).filter((b) => b.stateId === realmId);
  const realmCounties = (world.counties || []).filter((c) => c.realmId === realmId);

  let urbanPop = 0;
  let ruralPop = 0;
  for (const b of realmBurgs) {
    urbanPop += b.population < 50 ? Math.round(b.population * 1000) : Math.round(b.population || 1500);
  }

  let devSum = 0;
  for (const cty of realmCounties) {
    devSum += cty.development || 30;
    let cRural = 0;
    for (const cIdx of cty.cellIndices || []) {
      const cell = world.cells?.[cIdx];
      if (!cell) continue;
      const dens = Math.max(12, cell.populationDensity || 48);
      cRural += Math.round(dens * 68);
    }
    if (cRural === 0) {
      cRural = Math.round((cty.cellIndices?.length || 10) * 680 * (1 + (cty.development || 30) / 100));
    }
    ruralPop += cRural;
  }

  const avgDev = realmCounties.length > 0 ? Math.round(devSum / realmCounties.length) : 35;
  const totalPop = Math.max(1, urbanPop + ruralPop);

  // Population-driven mobilization with concave Men-at-Arms ceiling so populous realms don't bloat to 49k+
  const devFactor = 0.78 + avgDev / 145;
  const levyCount = Math.round((urbanPop * 0.022 + ruralPop * 0.0115) * (0.80 + avgDev / 180));
  const rawPopMaA = Math.round(computeConcaveDomainPopulation(totalPop) * 0.0085 * devFactor);
  const rankCap = getMenAtArmsRankCeiling(ruler?.titleTier || (realm?.government === 'Empire' ? 'Emperor' : realm?.government === 'Kingdom' ? 'King' : 'Duke'));
  const menAtArmsTotal = Math.max(240, Math.min(rankCap, rawPopMaA));

  const heavyInfantry = Math.round(menAtArmsTotal * 0.30);
  const pikemen = Math.round(menAtArmsTotal * 0.24);
  const crossbowmen = Math.round(menAtArmsTotal * 0.20);
  const knights = Math.round(menAtArmsTotal * 0.16);
  const culturalGuard = Math.max(20, menAtArmsTotal - heavyInfantry - pikemen - crossbowmen - knights);
  const siegeEngines = Math.max(2, Math.round(menAtArmsTotal / 180));

  return {
    urbanPop,
    ruralPop,
    totalPop,
    avgDev,
    levyCount,
    menAtArmsTotal,
    heavyInfantry,
    knights,
    crossbowmen,
    pikemen,
    culturalGuard,
    siegeEngines,
    totalMobilizedForce: levyCount + menAtArmsTotal,
  };
}

export interface FeudalStandingMetrics {
  demesneHoldingsCount: number;
  demesneLevies: number;
  vassalLevies: number;
  menAtArms: number;
  totalLevies: number;
  demesneIncome: number;
  vassalTaxes: number;
  totalRevenue: number;
  maaUpkeep: number;
  courtSplendorCost: number;
  estateMaintenance: number;
  totalExpenses: number;
  monthlyNetIncome: number;
  feudalPowerScore: number;
  demesneLimit: number;
  overextensionPenalty: number;
}

function buildOccupiedBurgIds(world: WorldState): Set<string> {
  const set = new Set<string>();
  const holdings = world.holdings;
  if (!holdings || holdings.length === 0) return set;
  const burgStateById = new Map<string, string>();
  for (const b of world.burgs || []) burgStateById.set(b.id, b.stateId);
  for (let i = 0; i < holdings.length; i++) {
    const h = holdings[i];
    if (!h.occupiedByRealmId) continue;
    const rawBurgId = h.id.startsWith('holding_') ? h.id.slice(8) : h.id;
    const bState = burgStateById.get(rawBurgId);
    if (bState !== undefined && h.occupiedByRealmId !== bState) {
      set.add(rawBurgId);
    }
  }
  return set;
}

const COMMONER_ROLES_SET = new Set([
  'Yeoman Miller',
  'Village Herbalist',
  'Wandering Bard',
  'Peasant Folk Hero',
  'Village Bailiff',
]);

function computeDirectDemesneMilitary(
  character: Character,
  world: WorldState,
  heldBurgs: Burg[],
  overextensionPenalty: number,
  occupiedBurgIds?: Set<string>,
  popByBurgId?: Map<string, PopulationBreakdown>
): { demesneLevies: number; demesneIncome: number; heldTotalPop: number; avgHeldDev: number } {
  const isCommoner = COMMONER_ROLES_SET.has(character.role);

  if (isCommoner) {
    return {
      demesneLevies: character.role === 'Peasant Folk Hero' ? 35 : character.role === 'Village Bailiff' ? 20 : 0,
      demesneIncome: character.role === 'Yeoman Miller' ? 1.8 : character.role === 'Village Bailiff' ? 2.2 : 0.9,
      heldTotalPop: 0,
      avgHeldDev: 25,
    };
  }

  let rawDemesneLevies = 0;
  let rawDemesneIncome = 0;
  let heldTotalPop = 0;
  let devSum = 0;

  for (const b of heldBurgs) {
    const isOccupied = occupiedBurgIds
      ? occupiedBurgIds.has(b.id)
      : (world.holdings || []).some(
          (h) =>
            (h.id === `holding_${b.id}` || h.id === b.id) &&
            h.occupiedByRealmId &&
            h.occupiedByRealmId !== b.stateId
        );
    let popStats = popByBurgId?.get(b.id);
    if (!popStats) {
      popStats = computeBurgTerritoryPopulation(b, world);
      if (popByBurgId) popByBurgId.set(b.id, popStats);
    }
    heldTotalPop += isOccupied ? 0 : popStats.totalPop;
    const dev = b.developmentLevel || 30;
    devSum += dev;

    if (isOccupied) continue;

    const fortMultiplier =
      b.type === 'Capital Citadel' ? 1.15 :
      b.type === 'Border Fortress' ? 1.18 :
      b.type === 'Royal Metropolis' ? 1.05 : 1.0;

    const burgLevies = Math.round(
      (popStats.urbanPop * 0.022 + popStats.ruralPop * 0.0115) * (0.75 + dev / 160) * fortMultiplier
    );
    rawDemesneLevies += burgLevies;

    const baseTax =
      b.type === 'Royal Metropolis' ? 14.5 :
      b.type === 'Capital Citadel' ? 11.0 :
      b.type === 'Trade Port' ? 9.0 :
      b.type === 'Market Town' ? 5.2 :
      b.type === 'Border Fortress' ? 3.5 :
      b.type === 'Fishing Port' ? 2.8 : 1.6;

    rawDemesneIncome += baseTax * (1 + dev / 80);
  }

  const avgHeldDev = heldBurgs.length > 0 ? devSum / heldBurgs.length : 30;
  return {
    demesneLevies: Math.round(rawDemesneLevies * (1 - overextensionPenalty)),
    demesneIncome: Math.round(rawDemesneIncome * (1 - overextensionPenalty) * 10) / 10,
    heldTotalPop,
    avgHeldDev,
  };
}

export function calculateCharacterFeudalStanding(
  character: Character,
  world: WorldState,
  sharedIndex?: {
    burgsByOwner?: Map<string, Burg[]>;
    childrenByLiege?: Map<string, Character[]>;
    occupiedBurgIds?: Set<string>;
    popByBurgId?: Map<string, PopulationBreakdown>;
    precomputedDemesneLimit?: number;
    directByCharId?: Map<string, { demesneLevies: number; demesneIncome: number; heldTotalPop: number; avgHeldDev: number }>;
    vassalContribCache?: Map<string, { totalVassalForce: number; domainPop: number; taxes: number }>;
  }
): FeudalStandingMetrics {
  let burgsByOwner = sharedIndex?.burgsByOwner;
  if (!burgsByOwner) {
    burgsByOwner = new Map<string, Burg[]>();
    for (const b of world.burgs) {
      if (!b.ownerId) continue;
      const arr = burgsByOwner.get(b.ownerId) || [];
      arr.push(b);
      burgsByOwner.set(b.ownerId, arr);
    }
  }

  let childrenByLiege = sharedIndex?.childrenByLiege;
  if (!childrenByLiege) {
    childrenByLiege = new Map<string, Character[]>();
    for (const c of world.characters) {
      if (!c.isAlive || !c.liegeId) continue;
      const arr = childrenByLiege.get(c.liegeId) || [];
      arr.push(c);
      childrenByLiege.set(c.liegeId, arr);
    }
  }

  const occupiedBurgIds = sharedIndex?.occupiedBurgIds || buildOccupiedBurgIds(world);
  const popByBurgId = sharedIndex?.popByBurgId;

  const heldBurgs = burgsByOwner.get(character.id) || [];
  const demesneLimit = sharedIndex?.precomputedDemesneLimit ?? calculateDemesneLimit(character);
  const excess = Math.max(0, heldBurgs.length - demesneLimit);
  const overextensionPenalty = Math.min(0.9, excess * 0.2);

  const isCommoner = COMMONER_ROLES_SET.has(character.role);

  const directByCharId = sharedIndex?.directByCharId;
  const vassalContribCache = sharedIndex?.vassalContribCache;

  const directKey = character.id;
  let directMetrics = directByCharId?.get(directKey);
  if (!directMetrics) {
    directMetrics = computeDirectDemesneMilitary(
      character,
      world,
      heldBurgs,
      overextensionPenalty,
      occupiedBurgIds,
      popByBurgId
    );
    if (directByCharId) directByCharId.set(directKey, directMetrics);
  }
  const { demesneLevies, demesneIncome, heldTotalPop, avgHeldDev } = directMetrics;

  const computeVassalContribution = (
    vassal: Character,
    visited: Set<string>,
    depth: number
  ): { totalVassalForce: number; domainPop: number; taxes: number } => {
    if (visited.has(vassal.id) || depth > 4) {
      return { totalVassalForce: 0, domainPop: 0, taxes: 0 };
    }
    if (depth === 0 && vassalContribCache) {
      const cached = vassalContribCache.get(vassal.id);
      if (cached) return cached;
    }
    visited.add(vassal.id);

    const vHeld = burgsByOwner.get(vassal.id) || [];
    let vDirect = directByCharId?.get(vassal.id);
    if (!vDirect) {
      vDirect = computeDirectDemesneMilitary(
        vassal,
        world,
        vHeld,
        Math.min(0.9, vassal.overextensionPenalty || 0),
        occupiedBurgIds,
        popByBurgId
      );
      if (directByCharId) directByCharId.set(vassal.id, vDirect);
    }

    let subLevies = 0;
    let subPop = 0;
    const subVassals = childrenByLiege.get(vassal.id) || [];
    for (const sv of subVassals) {
      const sub = computeVassalContribution(sv, visited, depth + 1);
      subLevies += Math.round(sub.totalVassalForce * 0.30);
      subPop += sub.domainPop;
    }

    const totalDomainPop = vDirect.heldTotalPop + subPop;
    const vMartial = 1 + Math.max(-0.15, ((vassal.baseMartial || 10) - 10) * 0.025);
    const vMaA = totalDomainPop > 0
      ? Math.round(totalDomainPop * 0.0021 * (0.72 + vDirect.avgHeldDev / 145) * vMartial)
      : 0;

    const vTaxes = vHeld.length > 0 ? vDirect.demesneIncome : 2.5;
    const res = {
      totalVassalForce: vDirect.demesneLevies + subLevies + vMaA,
      domainPop: totalDomainPop,
      taxes: vTaxes,
    };
    if (depth === 0 && vassalContribCache) {
      vassalContribCache.set(vassal.id, res);
    }
    return res;
  };

  const directVassals = childrenByLiege.get(character.id) || [];
  let vassalLevies = 0;
  let vassalTaxes = 0;
  let vassalDomainPop = 0;

  const vassalLevyRate =
    character.titleTier === 'King' || character.titleTier === 'Emperor' ? 0.30 :
    character.titleTier === 'Duke' ? 0.34 :
    character.titleTier === 'Count' ? 0.36 : 0.22;
  const vassalTaxRate = 0.11;

  const visitedVassals = new Set<string>([character.id]);
  for (const vassal of directVassals) {
    const contrib = computeVassalContribution(vassal, visitedVassals, 0);
    const opinion = vassal.opinions?.[character.id] ?? 15;
    const levyFactor = opinion >= 40 ? 1.15 : opinion <= -30 ? 0.65 : opinion < 0 ? 0.88 : 1.0;
    const taxFactor = opinion >= 40 ? 1.12 : opinion <= -30 ? 0.60 : opinion < 0 ? 0.85 : 1.0;

    vassalLevies += Math.round(contrib.totalVassalForce * vassalLevyRate * levyFactor);
    vassalTaxes += Math.round(contrib.taxes * vassalTaxRate * taxFactor * 10) / 10;
    vassalDomainPop += contrib.domainPop;
  }

  // 3. Professional Men-at-Arms strictly derived from concave controlled + vassal population, development & rank ceiling
  const domainPop = heldTotalPop + vassalDomainPop * 0.32;
  const martialBonus = Math.max(-0.15, ((character.baseMartial || 10) - 10) * 0.03);
  const devMult = 0.72 + (avgHeldDev || 35) / 145;

  let menAtArms = 0;
  if (isCommoner) {
    menAtArms = character.role === 'Peasant Folk Hero' ? 45 : character.role === 'Village Bailiff' ? 25 : 0;
  } else if (domainPop > 0) {
    const concavePop = computeConcaveDomainPopulation(domainPop);
    const popBasedMaA = Math.round(concavePop * 0.0085 * devMult * (1 + martialBonus) * (1 - overextensionPenalty));
    const rankFloor =
      character.titleTier === 'King' || character.titleTier === 'Emperor' ? 350 :
      character.titleTier === 'Duke' ? 160 :
      character.titleTier === 'Count' ? 75 : 30;
    const rankMax = getMenAtArmsRankCeiling(character.titleTier);
    menAtArms = Math.min(rankMax, Math.max(rankFloor, popBasedMaA));
  } else {
    // Unlanded courtier / champion / marshal personal retinue
    const isMil = character.role === 'Marshal' || character.role === 'Court Champion' || character.role === 'Captain of the Guard';
    menAtArms = isMil ? 45 : 15;
  }

  const totalRevenue = Math.round((demesneIncome + vassalTaxes) * 10) / 10;

  // Realistic Feudal Expenses scaled with population-sized Men-at-Arms
  const maaUpkeep = Math.round(menAtArms * 0.008 * 10) / 10;
  const courtBase =
    character.titleTier === 'King' || character.titleTier === 'Emperor' ? 14.0 :
    character.titleTier === 'Duke' ? 7.2 :
    character.titleTier === 'Count' ? 3.4 :
    character.titleTier === 'Baron' || character.titleTier === 'Mayor' ? 1.4 : 0.3;
  const courtSplendorCost = isCommoner ? 0.2 : Math.round((courtBase + totalRevenue * 0.28) * 10) / 10;
  const estateBase = heldBurgs.length * 2.2;
  const estateMaintenance = isCommoner ? 0.2 : Math.round((estateBase + totalRevenue * 0.16) * 10) / 10;

  const totalExpenses = Math.round((maaUpkeep + courtSplendorCost + estateMaintenance) * 10) / 10;
  const monthlyNetIncome = Math.round((totalRevenue - totalExpenses) * 10) / 10;
  const pRank = getPrestigeRank(character.prestige);
  const adjustedDemesneLevies = Math.max(0, Math.round(demesneLevies * pRank.levySizeMult));
  const adjustedVassalLevies = Math.max(0, Math.round(vassalLevies * pRank.levySizeMult));
  const totalLevies = adjustedDemesneLevies + adjustedVassalLevies + menAtArms;

  const rankBasePower =
    character.titleTier === 'King' || character.titleTier === 'Emperor' ? 2400 :
    character.titleTier === 'Duke' ? 1000 :
    character.titleTier === 'Count' ? 400 :
    character.titleTier === 'Baron' || character.titleTier === 'Mayor' ? 150 :
    isCommoner ? 20 : 60;

  const prestigeBonus = Math.round((character.prestige || 100) * 0.22 + pRank.tierIndex * 45);
  const charMartialBonus = (character.baseMartial || 10) * 15;
  const feudalPowerScore = Math.max(
    10,
    Math.round(totalLevies * 0.42 + monthlyNetIncome * 8 + rankBasePower + prestigeBonus + charMartialBonus)
  );

  return {
    demesneHoldingsCount: heldBurgs.length,
    demesneLevies: adjustedDemesneLevies,
    vassalLevies: adjustedVassalLevies,
    menAtArms,
    totalLevies,
    demesneIncome,
    vassalTaxes,
    totalRevenue,
    maaUpkeep,
    courtSplendorCost,
    estateMaintenance,
    totalExpenses,
    monthlyNetIncome,
    feudalPowerScore,
    demesneLimit,
    overextensionPenalty,
  };
}

export function recalculateFeudalDemesne(world: WorldState): void {
  // Single O(N + B) index pass eliminates O(N^2) scans and skips dead ancestors
  const burgsByOwner = new Map<string, Burg[]>();
  for (const burg of world.burgs) {
    if (!burg.ownerId) continue;
    let list = burgsByOwner.get(burg.ownerId);
    if (!list) {
      list = [];
      burgsByOwner.set(burg.ownerId, list);
    }
    list.push(burg);
  }

  const childrenByLiege = new Map<string, Character[]>();
  const livingByCounty = new Map<string, Character[]>();
  for (const c of world.characters) {
    if (c.isAlive === false) continue;
    if (c.liegeId) {
      let arr = childrenByLiege.get(c.liegeId);
      if (!arr) {
        arr = [];
        childrenByLiege.set(c.liegeId, arr);
      }
      arr.push(c);
    }
    if (c.countyId) {
      let cArr = livingByCounty.get(c.countyId);
      if (!cArr) {
        cArr = [];
        livingByCounty.set(c.countyId, cArr);
      }
      cArr.push(c);
    }
  }

  const occupiedBurgIds = buildOccupiedBurgIds(world);
  const popByBurgId = new Map<string, PopulationBreakdown>();
  const directByCharId = new Map<string, { demesneLevies: number; demesneIncome: number; heldTotalPop: number; avgHeldDev: number }>();
  const vassalContribCache = new Map<string, { totalVassalForce: number; domainPop: number; taxes: number }>();
  const sharedIndex: {
    burgsByOwner: Map<string, Burg[]>;
    childrenByLiege: Map<string, Character[]>;
    occupiedBurgIds: Set<string>;
    popByBurgId: Map<string, PopulationBreakdown>;
    precomputedDemesneLimit?: number;
    directByCharId: Map<string, { demesneLevies: number; demesneIncome: number; heldTotalPop: number; avgHeldDev: number }>;
    vassalContribCache: Map<string, { totalVassalForce: number; domainPop: number; taxes: number }>;
  } = { burgsByOwner, childrenByLiege, occupiedBurgIds, popByBurgId, directByCharId, vassalContribCache };

  const livingChars: Character[] = [];
  for (const char of world.characters) {
    if (char.isAlive === false) continue;
    livingChars.push(char);
    const personallyHeldBurgs = burgsByOwner.get(char.id) || [];
    const personallyHeld = personallyHeldBurgs.map((b) => b.id);
    char.heldHoldingIds = personallyHeld;
    char.demesneLimit = calculateDemesneLimit(char);
    const excess = Math.max(0, personallyHeld.length - char.demesneLimit);
    // Hard clamp penalty at 90% to prevent negative taxes/levies
    char.overextensionPenalty = Math.min(0.90, excess * 0.20);
  }

  for (const char of livingChars) {
    sharedIndex.precomputedDemesneLimit = char.demesneLimit;
    const metrics = calculateCharacterFeudalStanding(char, world, sharedIndex);
    if (char.menAtArms === undefined) {
      char.menAtArms = metrics.menAtArms;
    } else {
      char.menAtArms = Math.min(metrics.menAtArms, Math.max(0, char.menAtArms));
    }

    // Harmonize treasury reserves with holdings, title tier, and cashflow
    const baseRankTreasury =
      char.titleTier === 'King' || char.titleTier === 'Emperor' ? 320 :
      char.titleTier === 'Duke' ? 180 :
      char.titleTier === 'Count' ? 85 :
      char.titleTier === 'Mayor' ? 65 :
      char.titleTier === 'Baron' ? 40 :
      COMMONER_ROLES_SET.has(char.role) ? 12 : 30;

    const demesneGoldBonus = (char.heldHoldingIds?.length || 0) * 15;
    const stewBonus = (char.baseStewardship || 10) * 4;
    
    // BUG FIX: Only initialize the treasury if it doesn't exist. 
    // Do NOT overwrite the player's bank account during gameplay!
    if (char.treasury === undefined) {
      char.treasury = Math.max(10, Math.round(baseRankTreasury + demesneGoldBonus + stewBonus + Math.max(0, metrics.monthlyNetIncome) * 4));
    }

    const rankMilBonus =
      char.titleTier === 'King' || char.titleTier === 'Emperor' ? 75 :
      char.titleTier === 'Duke' ? 40 :
      char.titleTier === 'Count' ? 20 : 8;
    const rankEconBonus =
      char.titleTier === 'King' || char.titleTier === 'Emperor' ? 45 :
      char.titleTier === 'Duke' ? 24 :
      char.titleTier === 'Count' ? 12 : 4;

    char.organicGravitas = {
      militaryAutonomy: Math.min(350, Math.max(15, Math.round(metrics.totalLevies * 0.08 + (char.baseMartial || 10) * 5 + rankMilBonus))),
      economicExtraction: Math.min(250, Math.max(10, Math.round(Math.max(0, metrics.totalRevenue) * 1.15 + (char.baseStewardship || 10) * 3.5 + rankEconBonus))),
      populistLoyalty: Math.min(200, Math.max(15, Math.round((char.baseDiplomacy || 10) * 5 + (char.loyalty ?? 55) * 0.75 + (metrics.overextensionPenalty > 0 ? -20 : 20)))),
      lineagePrestige: Math.min(180, Math.max(15, Math.round(Math.log10(1 + Math.max(0, char.prestige || 100)) * 52))),
      sovereignDebtHeld: Math.min(150, char.organicGravitas?.sovereignDebtHeld || 0),
    };
  }

  // Populate burg.vassalIds from municipal/county subordinate vassals & civic stewards
  const civicRoles = new Set([
    'Vassal Baron',
    'Lord Mayor',
    'Guildmaster',
    'Merchant Guildmaster',
    'Portmaster',
    'Master Artisan',
    'Captain of the Guard',
    'Village Bailiff',
    'Yeoman Miller',
    'Smuggler King',
  ]);
  for (const burg of world.burgs) {
    if (!burg.countyId) continue;
    const countyChars = livingByCounty.get(burg.countyId);
    if (!countyChars || countyChars.length === 0) continue;
    const vassalSet = new Set<string>(burg.vassalIds || []);
    for (const ch of countyChars) {
      if (ch.id === burg.ownerId) continue;
      const servesOwner = burg.ownerId && ch.liegeId === burg.ownerId;
      const isCountyCivic = civicRoles.has(ch.role);
      if (servesOwner || isCountyCivic) {
        vassalSet.add(ch.id);
      }
    }
    burg.vassalIds = Array.from(vassalSet);
  }
}

// ============================================================================
// 2. CHAIN OF FEALTY HIERARCHY TRAVERSAL
// ============================================================================

export function getChainOfFealty(character: Character, world: WorldState): Character[] {
  const chain: Character[] = [character];
  const visited = new Set<string>([character.id]);
  const charMap = new Map<string, Character>(world.characters.map((c) => [c.id, c]));

  let current = character;
  while (current.liegeId && !visited.has(current.liegeId)) {
    visited.add(current.liegeId);
    const liege = charMap.get(current.liegeId);
    if (!liege) break;
    chain.push(liege);
    current = liege;
  }

  return chain;
}

export function getDirectVassals(ruler: Character, world: WorldState): Character[] {
  return world.characters.filter((c) => c.liegeId === ruler.id && c.isAlive);
}

// ============================================================================
// 3. GARRISONS & LEVIES
// ============================================================================

export interface GarrisonStatus {
  garrisonCount: number;
  garrisonMax: number;
  upkeepGold: number;
  upkeepFood: number;
  isSupplied: boolean;
  levyPool: number;
  leviesRaised: boolean;
  foodProductionPenalty: number;
  taxPenalty: number;
}

export function getBurgGarrisonStatus(burg: Burg, world: WorldState): GarrisonStatus {
  const popBase = burg.population < 50 ? burg.population * 1000 : (burg.population || 2500);
  const garrisonRate =
    burg.type === 'Border Fortress' ? 0.026 :
    burg.type === 'Capital Citadel' ? 0.020 :
    burg.type === 'Royal Metropolis' ? 0.015 :
    burg.type === 'Trade Port' ? 0.014 : 0.012;
  const garrisonCount = burg.garrisonCount || Math.max(40, Math.round(popBase * garrisonRate));

  const garrisonMax = burg.garrisonMax || Math.round(garrisonCount * 1.35);
  const upkeepGold = burg.garrisonUpkeepGold || Math.round(garrisonCount * 0.005 * 10) / 10;
  const upkeepFood = burg.garrisonUpkeepFood || Math.round(garrisonCount * 0.006 * 10) / 10;

  const leviesRaised = Boolean(burg.leviesRaised);
  const levyPool = burg.levyPool || Math.round(popBase * 0.042);

  // Dynamic supply based on food security
  const isSupplied = burg.foodSecurity !== 'FAMINE' && (burg.monthsOfFoodReserves === undefined || burg.monthsOfFoodReserves >= 0.5);

  return {
    garrisonCount,
    garrisonMax,
    upkeepGold,
    upkeepFood,
    isSupplied,
    levyPool,
    leviesRaised,
    foodProductionPenalty: leviesRaised ? 0.35 : 0,
    taxPenalty: leviesRaised ? 0.20 : 0,
  };
}

export function toggleLeviesRaised(burgId: string, world: WorldState): { success: boolean; message: string; raised: boolean } {
  const burg = world.burgs.find((b) => b.id === burgId);
  if (!burg) return { success: false, message: 'Settlement not found', raised: false };

  burg.leviesRaised = !burg.leviesRaised;
  const raised = burg.leviesRaised;
  const popBase = burg.population < 50 ? burg.population * 1000 : burg.population;
  const pool = burg.levyPool || Math.round(popBase * 0.042);

  const msg = raised
    ? `LEVIES MUSTERED: ${pool} militia mobilized from ${burg.name} (-35% food harvest, -20% commerce).`
    : `LEVIES DISBANDED: Conscripts returned to fields and workshops in ${burg.name}.`;

  return { success: true, message: msg, raised };
}

// ============================================================================
// 4. EXPORTS, IMPORTS & DEVELOPMENT IMPACT
// ============================================================================

export interface TradeEconomyLedger {
  exports: string[];
  imports: string[];
  fulfillmentRate: number;
  monthlyDevGrowth: number;
  growthDescription: string;
}

export function getBurgTradeLedger(burg: Burg, world: WorldState): TradeEconomyLedger {
  const exports = burg.exports && burg.exports.length > 0 ? burg.exports : [burg.tradeGood || 'Grain', 'Timber'];
  const imports = burg.imports && burg.imports.length > 0 ? burg.imports : ['Salt', 'Iron', 'Wine'];

  const connectedRoutes = (world.tradeNetwork?.routes || []).filter(
    (r) => r.fromBurgId === burg.id || r.toBurgId === burg.id
  );
  const routeBonus = Math.min(25, connectedRoutes.length * 8);

  const baseFulfillment = burg.importFulfillment || 75;
  const fulfillmentRate = Math.min(100, baseFulfillment + routeBonus);

  let monthlyDevGrowth = 0.15;
  let growthDescription = 'Modest growth driven by local agrarian yields.';

  if (fulfillmentRate >= 85) {
    monthlyDevGrowth = 0.45;
    growthDescription = 'Booming commerce! Imported goods fully satisfy regional demand and spur rapid urban growth.';
  } else if (fulfillmentRate >= 65) {
    monthlyDevGrowth = 0.28;
    growthDescription = 'Healthy trade flow. Steady development supported by merchant caravans.';
  } else {
    monthlyDevGrowth = 0.05;
    growthDescription = 'Trade bottlenecks! Shortages of vital imports stall development.';
  }

  return {
    exports,
    imports,
    fulfillmentRate,
    monthlyDevGrowth,
    growthDescription,
  };
}

// ============================================================================
// 5. BUILDING UPGRADES & INFRASTRUCTURE DEVELOPMENT
// ============================================================================

export interface BuildingDefinition {
  id: string;
  name: string;
  type: string;
  tier: number;
  cost: number;
  minDev: number;
  bonusText: string;
  icon: string;
}

export const BUILDING_CATALOG: Record<string, BuildingDefinition> = {
  slot_keep_1: { id: 'slot_keep_1', name: 'Timber Motte & Bailey', type: 'Fortress', tier: 1, cost: 160, minDev: 10, bonusText: '+250 Garrison · Fort Level 1', icon: '🏰' },
  slot_keep_2: { id: 'slot_keep_2', name: 'Ashlar Stone Keep', type: 'Fortress', tier: 2, cost: 340, minDev: 35, bonusText: '+500 Garrison · Fort Level 2 · +2.5g Tax', icon: '🏰' },
  slot_keep_3: { id: 'slot_keep_3', name: 'Concentric Royal Citadel', type: 'Fortress', tier: 3, cost: 680, minDev: 65, bonusText: '+950 Garrison · Fort Level 3 · +5.5g Tax', icon: '👑' },

  slot_walls_1: { id: 'slot_walls_1', name: 'Timber Palisade & Ditch', type: 'Walls', tier: 1, cost: 145, minDev: 10, bonusText: '+15% Defense · Garrison +150', icon: '🛡️' },
  slot_walls_2: { id: 'slot_walls_2', name: 'Curtain Ashlar Walls & Moat', type: 'Walls', tier: 2, cost: 320, minDev: 40, bonusText: '+30% Defense · Garrison +350 · +1.5g Tax', icon: '🛡️' },

  slot_guildhall_1: { id: 'slot_guildhall_1', name: 'Merchant Guild Weighhouse', type: 'Commerce', tier: 1, cost: 210, minDev: 20, bonusText: '+25% Trade Volume · +2.2g Tolls', icon: '⚖️' },
  slot_guildhall_2: { id: 'slot_guildhall_2', name: 'Chartered Commercial Bourse', type: 'Commerce', tier: 2, cost: 440, minDev: 55, bonusText: '+50% Trade Volume · +5.0g Tolls · +Gold Demand', icon: '🪙' },

  slot_mill_1: { id: 'slot_mill_1', name: 'Watermill & Grain Silo', type: 'Agriculture', tier: 1, cost: 175, minDev: 15, bonusText: '+0.15 Dev Growth/mo · 4 Mos Food Reserves', icon: '🌾' },
  slot_mill_2: { id: 'slot_mill_2', name: 'Stone Granary Vaults & Windmill', type: 'Agriculture', tier: 2, cost: 360, minDev: 45, bonusText: '+0.30 Dev Growth/mo · 8 Mos Food Reserves', icon: '🌾' },

  slot_foundry_1: { id: 'slot_foundry_1', name: 'Armory Smelter & Forge', type: 'Military', tier: 1, cost: 350, minDev: 35, bonusText: '+180 Heavy Footmen · -15% MaA Cost', icon: '⚔️' },
  slot_foundry_2: { id: 'slot_foundry_2', name: 'Master Weaponsmith Manufactory', type: 'Military', tier: 2, cost: 640, minDev: 65, bonusText: '+320 Heavy Knights & Foot · -25% MaA Cost', icon: '⚔️' },

  slot_wonder_1: { id: 'slot_wonder_1', name: 'Cathedral Archive & Scriptorium', type: 'Wonder', tier: 1, cost: 820, minDev: 60, bonusText: '+2 Learning · +60 Piety/yr · Imperial Splendor', icon: '🏛️' },
};

export function upgradeSettlementBuilding(
  burgId: string,
  slotBaseId: string,
  world: WorldState
): { success: boolean; message: string; cost: number } {
  const burg = world.burgs.find((b) => b.id === burgId);
  if (!burg) return { success: false, message: 'Settlement not found', cost: 0 };

  const owner = world.characters.find((c) => c.id === burg.ownerId);
  const dev = burg.developmentLevel || 30;

  burg.buildings = burg.buildings || [];

  // Correctly handles empty plot construction
  const existingBuilding = burg.buildings.find((b) => b.startsWith(slotBaseId));
  let nextBuildingId: string | null = null;

  if (!existingBuilding) {
    nextBuildingId = `${slotBaseId}_1`; // Construct Tier 1 from scratch
  } else if (existingBuilding.endsWith('_1')) {
    nextBuildingId = `${slotBaseId}_2`;
  } else if (existingBuilding.endsWith('_2')) {
    nextBuildingId = `${slotBaseId}_3`;
  }

  if (!nextBuildingId || !BUILDING_CATALOG[nextBuildingId]) {
    return { success: false, message: 'Building already at maximum architectural splendor!', cost: 0 };
  }

  const targetDef = BUILDING_CATALOG[nextBuildingId];
  if (dev < targetDef.minDev) {
    return { success: false, message: `Requires Development Level ${targetDef.minDev} to construct ${targetDef.name} (Current: ${dev}).`, cost: 0 };
  }

  const cost = targetDef.cost;
  const realm = world.realms?.find((r) => r.id === burg.stateId);
  const useCrownFisc = (!owner || owner.id === realm?.rulerId || owner.role === 'Monarch') && Boolean(realm);
  const availGold = useCrownFisc ? (realm?.treasury ?? 0) : (owner?.treasury ?? 0);
  if (availGold < cost) {
    return {
      success: false,
      message: `Insufficient ${useCrownFisc ? 'Crown Fisc' : 'gold'}! Requires ${cost}g (Current: ${Math.round(availGold)}g).`,
      cost: 0,
    };
  }

  // Deduct cost from Crown Fisc or vassal privy purse
  if (useCrownFisc && realm) {
    const nextT = Math.round((availGold - cost) * 10) / 10;
    const actualPaid = Math.round((availGold - nextT) * 10) / 10;
    realm.treasury = nextT;
    if (actualPaid > 0) recordRealmBudgetExtra(realm, world, 'buildingSubsidies', actualPaid);
  } else if (owner) {
    owner.treasury = Math.round((availGold - cost) * 10) / 10;
  }

  // Swap building entry
  burg.buildings = burg.buildings.filter((b) => !b.startsWith(slotBaseId));
  burg.buildings.push(nextBuildingId);

  // Apply systemic bonuses
  if (slotBaseId === 'slot_keep') {
    burg.garrisonCount = (burg.garrisonCount || 500) + 250;
    burg.garrisonMax = (burg.garrisonMax || 700) + 350;
  } else if (slotBaseId === 'slot_walls') {
    burg.garrisonCount = (burg.garrisonCount || 500) + 180;
  } else if (slotBaseId === 'slot_mill') {
    const pop = burg.population < 50 ? burg.population * 1000 : (burg.population || 2500);
    burg.population = Math.round(pop * 1.006);
    burg.carryingCapacity = (burg.carryingCapacity || Math.round(pop * 1.3)) + 1500;
  } else if (slotBaseId === 'slot_guildhall') {
    burg.tradeConnectivity = (burg.tradeConnectivity || 1.0) + 0.25;
  } else if (slotBaseId === 'slot_foundry') {
    burg.garrisonCount = (burg.garrisonCount || 500) + 180;
  } else if (slotBaseId === 'slot_wonder') {
    if (owner) {
      owner.baseLearning = (owner.baseLearning || 10) + 2;
      owner.piety = (owner.piety || 0) + 60;
    }
  }

  return {
    success: true,
    message: `INFRASTRUCTURE COMPLETE: Erected ${targetDef.name} in ${burg.name} for ${cost} gold!`,
    cost,
  };
}

export function developFiefInfrastructure(
  burgId: string,
  world: WorldState
): { success: boolean; message: string; cost: number; newDev: number } {
  const burg = world.burgs.find((b) => b.id === burgId);
  if (!burg) return { success: false, message: 'Settlement not found', cost: 0, newDev: 0 };

  const owner = world.characters.find((c) => c.id === burg.ownerId);
  const realm = world.realms?.find((r) => r.id === burg.stateId);
  const costDev = Math.max(1, Math.round(burg.developmentLevel || 20));
  const cost = Math.round(140 + costDev * 5.5);
  const useCrownFisc = (!owner || owner.id === realm?.rulerId || owner.role === 'Monarch') && Boolean(realm);
  const availGold = useCrownFisc ? (realm?.treasury ?? 0) : (owner?.treasury ?? 0);

  if (availGold < cost) {
    return {
      success: false,
      message: `Insufficient ${useCrownFisc ? 'Crown Fisc' : 'gold'}! Requires ${cost}g (Current: ${Math.round(availGold)}g).`,
      cost: 0,
      newDev: burg.developmentLevel || 30,
    };
  }

  if (useCrownFisc && realm) {
    const nextT = Math.round((availGold - cost) * 10) / 10;
    const actualPaid = Math.round((availGold - nextT) * 10) / 10;
    realm.treasury = nextT;
    if (actualPaid > 0) recordRealmBudgetExtra(realm, world, 'buildingSubsidies', actualPaid);
  } else if (owner) {
    owner.treasury = Math.round((availGold - cost) * 10) / 10;
  }

  const curDev = burg.developmentLevel || 30;
  const profileBefore = computeSettlementEconomicProfile(burg);
  const devGain = curDev >= profileBefore.devSoftCap ? 2 : 3.5;
  const newDev = Math.min(100, Math.round((curDev + devGain) * 10) / 10);
  burg.developmentLevel = newDev;
  const pop = burg.population < 50 ? burg.population * 1000 : (burg.population || 2500);
  burg.population = Math.round(pop * 1.008);
  burg.carryingCapacity = (burg.carryingCapacity || Math.round(pop * 1.3)) + 800;

  if (burg.countyId) {
    syncCountyDevelopmentFromBurgs(world, burg.countyId);
  }
  burg.economicLedger = calculateBurgEconomicLedger(burg, world);

  return {
    success: true,
    message: `CIVIC EXPANSION: Roads paved and irrigation dug in ${burg.name}! Development elevated to ${newDev} (+${devGain}).`,
    cost,
    newDev,
  };
}

// ============================================================================
// 6. FOUNDING NEW SETTLEMENTS (THE ROYAL CHARTER)
// ============================================================================

export interface HabitableCellOption {
  cellIndex: number;
  x: number;
  y: number;
  carryingCapacity: number;
  siteType: 'Estuary Harbor' | 'River Confluence' | 'Mountain Pass' | 'Crossroads' | 'Fertile Basin';
  suggestedType: Burg['type'];
  description: string;
}

export function findHabitableCellsForRealm(realmId: string, world: WorldState): HabitableCellOption[] {
  const realm = world.realms.find((r) => r.id === realmId);
  if (!realm) return [];

  const seaLevel = world.settings?.terrainSim?.seaLevel || 0.28;
  const realmCounties = world.counties.filter((c) => c.realmId === realmId);
  const realmCellIndices = new Set<number>();
  for (const c of realmCounties) {
    for (const idx of c.cellIndices || []) realmCellIndices.add(idx);
  }

  const candidates: HabitableCellOption[] = [];

  for (const cellIdx of realmCellIndices) {
    const cell = world.cells?.[cellIdx];
    if (!cell || cell.elevation < seaLevel || cell.isLake) continue;

    const tooClose = world.burgs.some((b) => Math.hypot(b.x - cell.x, b.y - cell.y) < 36);
    if (tooClose) continue;

    let carryingCapacity = 60;
    let siteType: HabitableCellOption['siteType'] = 'Crossroads';
    let suggestedType: Burg['type'] = 'Market Town';

    if (cell.isCoast) {
      carryingCapacity += 25;
      siteType = 'Estuary Harbor';
      suggestedType = 'Trade Port';
    } else if (cell.isRiver || (cell.riverFlow && cell.riverFlow > 0.4)) {
      carryingCapacity += 20;
      siteType = 'River Confluence';
      suggestedType = 'Farming Village';
    } else if (cell.elevation > 0.62 || cell.reliefType === 'mountain') {
      carryingCapacity += 10;
      siteType = 'Mountain Pass';
      suggestedType = 'Border Fortress';
    } else {
      carryingCapacity += 15;
      siteType = 'Fertile Basin';
      suggestedType = 'Farming Village';
    }

    const desc = `${siteType} with elevation ${(cell.elevation * 100).toFixed(0)}m, rich local soils, and open trade access.`;

    candidates.push({
      cellIndex: cellIdx,
      x: cell.x,
      y: cell.y,
      carryingCapacity,
      siteType,
      suggestedType,
      description: desc,
    });

    if (candidates.length >= 8) break;
  }

  return candidates;
}

export interface SettlementCharterParams {
  founderId: string;
  realmId: string;
  cellIndex: number;
  name: string;
  settlementType: Burg['type'];
  delegateToVassal: boolean;
  vassalRole?: CourtRole;
  world: WorldState;
}

export function issueSettlementCharter(params: SettlementCharterParams): {
  success: boolean;
  message: string;
  newBurg?: Burg;
  newVassal?: Character;
} {
  const { founderId, realmId, cellIndex, name, settlementType, delegateToVassal, vassalRole, world } = params;
  const founder = world.characters.find((c) => c.id === founderId);
  const realm = world.realms.find((r) => r.id === realmId);
  const cell = world.cells?.[cellIndex];

  if (!founder || !realm || !cell) {
    return { success: false, message: 'Invalid charter parameters.' };
  }

  const isEligible = (founder.titleTier && ['King', 'Emperor', 'Duke'].includes(founder.titleTier)) || founder.role === 'Monarch';
  if (!isEligible) {
    return { success: false, message: 'Only Kings, Emperors, and powerful Dukes hold the legal authority to issue a Royal Charter.' };
  }

  const county =
    world.counties.find((c) => c.cellIndices?.includes(cellIndex)) ||
    world.counties.find(
      (c) =>
        c.realmId === realmId &&
        (world.burgs || []).filter((b) => b.countyId === c.id).length < 3
    ) ||
    world.counties.find((c) => c.realmId === realmId) ||
    world.counties[0];

  const existingCountyBaronies = (world.burgs || []).filter((b) => b.countyId === county.id).length;
  if (existingCountyBaronies >= 3) {
    return {
      success: false,
      message: `${county.name} already holds the maximum of 3 baronies. Target a county with fewer than 3 settlements.`,
    };
  }

  const charterCost = 150;
  const crownGold = realm.treasury ?? founder.treasury ?? 0;
  if (crownGold < charterCost) {
    return { success: false, message: `Insufficient Crown Fisc! A Royal Charter requires ${charterCost} gold (Current: ${Math.round(crownGold)}g).` };
  }

  if (realm.treasury !== undefined) {
    const nextT = Math.round((crownGold - charterCost) * 10) / 10;
    const actualPaid = Math.round((crownGold - nextT) * 10) / 10;
    realm.treasury = nextT;
    if (actualPaid > 0) recordRealmBudgetExtra(realm, world, 'buildingSubsidies', actualPaid);
  } else {
    founder.treasury = Math.round(((founder.treasury || 0) - charterCost) * 10) / 10;
  }

  const uniqueSuffix = generateFeudalId('charter');
  const burgId = `burg_${uniqueSuffix}`;
  let ownerId = founder.id;
  let newVassal: Character | undefined;

  if (delegateToVassal) {
    const desiredKind: 'port' | 'market' | 'county_fief' | 'barony' =
      settlementType === 'Border Fortress'
        ? 'barony'
        : settlementType === 'Trade Port' || settlementType === 'Royal Metropolis'
        ? 'market'
        : 'county_fief';
    const founderTier: TitleTier =
      founder.titleTier || getRealmSovereignRank(realm, founder.gender).titleTier;
    const subStyle = getSubordinateVassalStyle(realm, founderTier, 'male', name, desiredKind);
    const role: CourtRole =
      vassalRole && getTitleTierRank(
        vassalRole === 'Vassal Count' ? 'Count' : vassalRole === 'Lord Mayor' ? 'Mayor' : 'Baron'
      ) < getTitleTierRank(founderTier)
        ? vassalRole
        : subStyle.role;
    const tier: TitleTier = getLowerTitleTier(
      founderTier,
      role === 'Vassal Count' ? 'Count' : role === 'Lord Mayor' ? 'Mayor' : subStyle.titleTier
    );

    const usedHouses = new Set<string>(
      (world.characters || [])
        .map((c) => sanitizeHouseName(c.houseName).toLowerCase())
        .filter(Boolean)
    );
    const charterHouse = generateCultureAwareHouseName(
      realm.culture,
      usedHouses,
      name,
      `charter_${realm.id}_${uniqueSuffix}`
    );
    const realmFirstNames = (world.characters || [])
      .filter((c) => c.realmId === realm.id)
      .map((c) => c.name);
    const charterFirst = generateCultureAwareFirstName(
      realm.culture,
      'Male',
      realmFirstNames,
      `charter_${realm.id}_${charterHouse}_${uniqueSuffix}`
    );

    newVassal = {
      id: `char_${uniqueSuffix}`,
      name: `${charterFirst} of House ${charterHouse}`,
      houseName: charterHouse,
      houseMotto: generateHouseMotto(realm.culture, `charter_${realm.id}_${charterHouse}_${uniqueSuffix}`),
      title:
        role === subStyle.role
          ? subStyle.title
          : `${tier === 'Mayor' ? 'Lord Mayor' : tier === 'Baron' ? 'Baron' : tier === 'Count' ? 'Count' : 'Reeve'} of ${name}`,
      role,
      titleTier: tier,
      gender: 'male',
      age: 32,
      birthYear: world.currentYear - 32,
      investitureYear: world.currentYear,
      isAlive: true,
      realmId: realm.id,
      countyId: county.id,
      liegeId: founder.id,
      baseDiplomacy: 12,
      baseMartial: 14,
      baseStewardship: 16,
      baseIntrigue: 10,
      baseLearning: 12,
      baseProwess: 13,
      // Fully synchronized V17 traits (no lowercase, no mutually exclusive opposites)
      personalityTraits: ['Diligent', 'Patient', 'Just'],
      v17Traits: ['Diligent', 'Patient', 'Just'],
      congenitalTraits: [],
      physicalHealthTraits: [],
      commanderTraits: ['Tactical'],
      lifestyleTraits: [],
      aiArchetype: 'Benevolent Builder',
      stress: 10,
      stressLevel: 0,
      dread: 10,
      prestige: 150,
      piety: 80,
      ambition: 'Expand the settlement into a thriving provincial trade center.',
      tragicFlaw: 'Overcautious patience',
      darkSecret:
        worldRand(world, 'feudal_charter', burgId, 'secret_roll') < 0.18
          ? generateOrganicCharacterSecret({
              role: tier === 'Mayor' ? 'Lord Mayor' : 'Vassal Baron',
              traits: ['Diligent', 'Patient', 'Just'],
              realmName: realm.name,
              burgName: name,
              localGood: cell.isCoast ? 'salt' : cell.elevation > 0.6 ? 'iron' : 'grain',
              prngNext: (() => {
                let sIdx = 0;
                return () => worldRand(world, 'feudal_charter', burgId, `sec:${sIdx++}`);
              })(),
            })
          : 'None',
      sacredOath: 'To safeguard the chartered realm',
      knownSecrets: [],
      hooksHeld: [],
      hooksOnMe: [],
      opinions: { [founder.id]: 65 },
      coatOfArms: generateUniqueHouseHeraldry(
        `house_${realm.id}_${charterHouse}_${uniqueSuffix}`,
        buildUsedHeraldrySet(world),
        { isLanded: tier !== 'Mayor' }
      ),
      isNobleHouse: true,
      hasPersonalBanner: tier !== 'Mayor',
      heldHoldingIds: [burgId],
      demesneLimit: 3,
      treasury: 95,
    };

    world.characters.push(newVassal);
    ownerId = newVassal.id;
  }

  const exports = cell.isCoast ? ['Salt', 'Dried Fish', 'Timber'] : cell.elevation > 0.6 ? ['Iron', 'Stone', 'Silver'] : ['Grain', 'Livestock', 'Wool'];
  const imports = ['Salt', 'Iron', 'Wine', 'Timber'].filter((x) => !exports.includes(x)).slice(0, 3);

  const habitability = computeBiomeClimateHabitability(cell, cellIndex);
  const rawPop = settlementType === 'Farming Village' ? 4800 : settlementType === 'Border Fortress' ? 3800 : 10500;
  const siteType: Burg['settlementSite'] = cell.isCoast ? 'Estuary Harbor' : cell.elevation > 0.6 ? 'Mountain Pass' : 'Fertile Basin';
  const foundedMines = deriveGeographicMinesForBurg(
    { id: burgId, name, type: settlementType, isCapital: false, exports, settlementSite: siteType },
    cell,
    (() => {
      let mIdx = 0;
      return () => worldRand(world, 'feudal_charter', burgId, `mine:${mIdx++}`);
    })()
  );
  const mergedExports = Array.from(
    new Set([...foundedMines.map((m) => m.commodity), ...exports])
  ).slice(0, 4);
  const mineSummaryInit = getBurgMiningSummary({ mines: foundedMines } as Burg);
  const initialPop = Math.max(
    900,
    Math.round(rawPop * habitability.popMultiplier * mineSummaryInit.carryingCapMult)
  );
  const initialGarrison = settlementType === 'Border Fortress' ? 750 : settlementType === 'Capital Citadel' ? 1000 : 350;

  const newBurg: Burg = {
    id: burgId,
    name,
    x: cell.x,
    y: cell.y,
    population: initialPop,
    stateId: realm.id,
    countyId: county.id,
    isCapital: false,
    type: settlementType,
    tier: settlementType === 'Farming Village' ? 'village' : settlementType === 'Border Fortress' ? 'citadel' : 'town',
    tradeGood: mergedExports[0] || 'Grain',
    culture: realm.culture,
    lore: `Chartered in Anno ${world.currentYear} by ${founder.name} to cultivate regional dominion.`,
    settlementSite: siteType,
    ownerId,
    rulerTitle: delegateToVassal && newVassal ? newVassal.title : founder.title,
    cellIndex,
    developmentLevel: 28,
    buildings: ['slot_keep_1', 'slot_walls_1'],
    exports: mergedExports,
    imports,
    mines: foundedMines.length > 0 ? foundedMines : undefined,
    mineRoyaltyBonus: mineSummaryInit.monthlyTaxBonus,
    mineDevBonusYr: mineSummaryInit.devGrowthBonusYr,
    importFulfillment: 85,
    garrisonCount: initialGarrison,
    garrisonMax: Math.round(initialGarrison * 1.35),
    garrisonUpkeepGold: Math.round(initialGarrison * 0.005 * 10) / 10,
    garrisonUpkeepFood: Math.round(initialGarrison * 0.006 * 10) / 10,
    levyPool: Math.round(initialPop * 0.042),
    leviesRaised: false,
    tradeConnectivity: cell.isCoast ? 1.4 : 1.0,
    foodSecurity: 'SECURE',
    monthsOfFoodReserves: 8,
  };

  world.burgs.push(newBurg);
  county.baronyBurgIds = Array.from(new Set([...(county.baronyBurgIds || []), burgId]));

  const newHolding: Holding = {
    id: `holding_${burgId}`,
    name: `${name} ${settlementType === 'Border Fortress' ? 'Castle' : 'City'}`,
    estateType: settlementType === 'Border Fortress' ? 'Castle' : 'City',
    provinceId: county.id,
    baseTax: 25,
    baseLevy: initialGarrison,
    dev: 28,
    adminOverhead: 8,
    ownerId,
  };
  world.holdings = world.holdings || [];
  world.holdings.push(newHolding);

  const chronicle: HistoricalEvent = {
    id: generateFeudalId('hist_charter'),
    year: world.currentYear,
    title: `Royal Charter Proclaimed: Foundation of ${name}`,
    category: 'Coronation',
    description: `${founder.name} affixed the royal seal to the Imperial Charter of ${name}.`,
    realmId: realm.id,
    primaryActorId: founder.id,
    secondaryActorId: delegateToVassal && newVassal ? newVassal.id : undefined,
  };
  pushHistoricalEvent(world, chronicle);
  world.burgRevision = (world.burgRevision || 0) + 1;

  recalculateFeudalDemesne(world);

  return {
    success: true,
    message: `ROYAL CHARTER SEALED: Founded ${settlementType} "${name}"! Dispatched settlers, stonemasons, and banner guard.`,
    newBurg,
    newVassal,
  };
}

// ============================================================================
// 10. BURG ECONOMIC LEDGER & DEVELOPMENT SLOTS
// ============================================================================

export interface DevelopmentSlotState {
  id: string;
  name: string;
  category: 'Military' | 'Economic' | 'Civic' | 'Ecclesiastical' | 'Infrastructure';
  tier: number;
  maxTier: number;
  cost: number;
  effectDescription: string;
  isBuilt: boolean;
  canUpgrade: boolean;
  iconName: string;
}

export function calculateBurgEconomicLedger(
  burg: Burg,
  world: WorldState,
  opts?: {
    realm?: Realm;
    isOccupied?: boolean;
    econProfile?: ReturnType<typeof computeSettlementEconomicProfile>;
  }
): BurgEconomicLedger {
  const profile = opts?.econProfile || computeSettlementEconomicProfile(burg);
  const maint = profile.maintenance;
  const dev = profile.developmentLevel;

  // Normalize population so 20,000 becomes 20.0k
  const popRaw = burg.population < 50 ? Math.round(burg.population * 1000) : (burg.population || 2500);
  const popK = popRaw / 1000;
  const area = burg.areaKm2 || 120;

  const realm = opts?.realm ?? world.realms?.find((r) => r.id === burg.stateId);
  const rel = ReligionEngine.getCompiledReligion(world, realm?.religionId || realm?.religion);
  const cult = CultureEngine.getCompiledCulture(world, burg.cultureId || burg.culture || realm?.cultureId || realm?.culture);
  const taxMult = (rel?.taxIncomeMult ?? 1.0) * (cult?.taxIncomeMult ?? 1.0);
  const tradeMult = (rel?.tradeIncomeMult ?? 1.0) * (cult?.tradeIncomeMult ?? 1.0);

  // Base tax: land revenue, poll taxes, civic charters, bespoke slot tax yields & mineral royalties
  const landModifier = Math.min(2.35, Math.max(0.65, area / 150));
  const mineRoyalty = getBurgMiningSummary(burg).monthlyTaxBonus;
  // Capital without workers yields nothing: scale dev/slot/mine-derived revenue
  // by the surviving workforce, living standards and granary state.
  const workforceRatio = Math.min(1, popRaw / Math.max(1, burg.rollingPeakPop10Yr || popRaw));
  const solFactor = Math.min(1.05, Math.max(0.5, (burg.standardOfLiving ?? 1.0) / 1.3));
  const foodFactor =
    burg.isStarving || burg.foodSecurity === 'FAMINE' ? 0.55
      : burg.foodSecurity === 'RATIONED' ? 0.80
      : burg.foodSecurity === 'STRAINED' ? 0.93
      : 1.0;
  const laborFactor = Math.max(0.25, workforceRatio * solFactor * foodFactor);
  const coreTaxBase = (popK * 2.1 + dev * 0.72 * laborFactor) * landModifier * profile.taxEfficiencyMult;
  const bespokeTaxPart = maint.taxBonus * 0.95 * profile.devastationMult * laborFactor;
  const baseTax = Math.round((coreTaxBase + bespokeTaxPart + mineRoyalty) * taxMult * 10) / 10;

  // Trade tolls: road/sea commerce, bourses, harbors, customs houses & commercial development
  const connectivity = burg.tradeConnectivity || (burg.tier === 'port' || burg.type.includes('Port') ? 1.4 : 1.0);
  const routeCount = burg.connectedRouteCount || 1;
  const tradeTolls =
    Math.round((routeCount * 4.0 + dev * 0.62) * connectivity * profile.tradeVolumeMult * tradeMult * laborFactor * 10) / 10;

  const isOccupied =
    opts?.isOccupied !== undefined
      ? opts.isOccupied
      : (world.holdings || []).some(
          (h) =>
            (h.id === `holding_${burg.id}` || h.id === burg.id) &&
            h.occupiedByRealmId &&
            h.occupiedByRealmId !== burg.stateId
        );

  // Total municipal gross revenue (occupied burgs lose 75% civic output & owe 0 tithe/levies to liege)
  const rawRevenue = Math.round((baseTax + tradeTolls) * 10) / 10;
  const totalRevenue = isOccupied ? Math.round(rawRevenue * 0.25 * 10) / 10 : rawRevenue;

  // Feudal tithe owed to lord/liege (typically 24% to 28%; 0 when occupied)
  const titheRate = isOccupied ? 0 : 0.27;
  const titheToLiege = Math.round(totalRevenue * titheRate * 10) / 10;

  // Garrison & town watch upkeep (includes bespoke fortification/barracks garrison bonuses)
  const baseGarrison = burg.garrisonCount || Math.round(popRaw * 0.035 + maint.garrisonBonus * 0.35);
  const garrisonUpkeep = burg.garrisonUpkeepGold ?? (Math.round(baseGarrison * 0.005 * 10) / 10);

  // Civic & infrastructure maintenance (real bespoke building upkeep + municipal works)
  // Upkeep is a FIXED cost of the built stock, not a tithe on income. Over-building
  // now squeezes municipal margins instead of scaling harmlessly with revenue.
  const civicMaintenance = Math.round((totalRevenue * 0.14 + maint.monthlyGoldUpkeep * 1.25) * 10) / 10;

  // Municipal administrative overhead (bailiff courts, guilds, weighmasters, scaled by dev)
  // Superlinear administrative burden past Dev ~60: the diminishing-returns brake
  // that stops Dev 95+ from being strictly better than Dev 60.
  const adminOverhead = Math.round((totalRevenue * 0.14 + Math.pow(dev / 10, 1.6) * 1.8) * 10) / 10;

  // Total municipal expenses
  const totalExpenses = Math.round((titheToLiege + garrisonUpkeep + civicMaintenance + adminOverhead) * 10) / 10;

  // Net monthly gold surplus remaining in municipal treasury
  const netMonthlyGold = Math.round((totalRevenue - totalExpenses) * 10) / 10;

  // Levy contribution to liege's banner (0 while enemy occupies holding)
  const levyMult = cult?.levyRecoveryMult ?? 1.0;
  const levyContribution = isOccupied ? 0 : Math.round((burg.levyPool || popRaw * 0.04) * levyMult);

  // Food surplus monthly (carrying capacity vs population)
  const capacity = burg.carryingCapacity || Math.round(popRaw * 1.35);
  const foodSurplusMonthly = Math.round(((capacity - popRaw) / 1000) * 45);

  return {
    baseTax,
    tradeTolls,
    totalRevenue,
    titheToLiege,
    garrisonUpkeep,
    civicMaintenance,
    adminOverhead,
    totalExpenses,
    netMonthlyGold,
    levyContribution,
    foodSurplusMonthly,
  };
}

export function getBurgDevelopmentSlots(burg: Burg, world: WorldState): DevelopmentSlotState[] {
  const buildings = burg.buildings || [];
  const hasBuilding = (namePrefix: string) => buildings.some((b) => b.toLowerCase().includes(namePrefix.toLowerCase()));
  const getCanonicalTier = (prefixes: string[]): number => {
    let maxFound = 0;
    for (const b of buildings) {
      for (const prefix of prefixes) {
        if (b.startsWith(`${prefix}_`)) {
          const tail = parseInt(b.slice(prefix.length + 1), 10);
          if (!Number.isNaN(tail)) maxFound = Math.max(maxFound, tail);
        }
      }
    }
    return maxFound;
  };
  const isCoastalOrPort =
    burg.type.includes('Port') ||
    burg.tier === 'port' ||
    (burg.cellIndex !== undefined && Boolean(world.cells?.[burg.cellIndex]?.isCoast));

  const keepTier = Math.max(
    getCanonicalTier(['slot_keep']),
    hasBuilding('citadel') || hasBuilding('bastion') ? 3 : hasBuilding('wall') || hasBuilding('castle') ? 2 : 1
  );
  const marketTier = Math.max(
    getCanonicalTier(['slot_guildhall']),
    hasBuilding('exchange') || hasBuilding('bank') || hasBuilding('bourse')
      ? 3
      : hasBuilding('guild') || hasBuilding('market')
      ? 2
      : 1
  );
  const millTier = Math.max(
    getCanonicalTier(['slot_mill']),
    hasBuilding('silo') || hasBuilding('grand granary') ? 3 : hasBuilding('mill') || hasBuilding('granary') ? 2 : 1
  );
  const millBuilt =
    getCanonicalTier(['slot_mill']) > 0 || hasBuilding('mill') || hasBuilding('granary') || (burg.population || 0) > 6000;
  const forgeTier = Math.max(
    getCanonicalTier(['slot_foundry']),
    hasBuilding('foundry') || hasBuilding('armory') ? 3 : hasBuilding('smithy') || hasBuilding('forge') ? 2 : 1
  );
  const forgeBuilt =
    getCanonicalTier(['slot_foundry']) > 0 ||
    hasBuilding('smithy') ||
    hasBuilding('forge') ||
    hasBuilding('foundry') ||
    (burg.developmentLevel || 10) > 18;
  const transitPrefix = isCoastalOrPort ? 'slot_harbor' : 'slot_caravanserai';
  const transitTier = Math.max(
    getCanonicalTier([transitPrefix]),
    hasBuilding('drydock') || hasBuilding('caravanserai') ? 3 : hasBuilding('wharv') || hasBuilding('waystation') ? 2 : 1
  );
  const transitBuilt =
    getCanonicalTier([transitPrefix]) > 0 || (isCoastalOrPort ? true : (burg.connectedRouteCount || 0) >= 2);
  const shrineTier = Math.max(
    getCanonicalTier(['slot_wonder']),
    burg.isHolySite || hasBuilding('cathedral') ? 3 : hasBuilding('monastery') || hasBuilding('church') ? 2 : 1
  );

  const slots: DevelopmentSlotState[] = [
    {
      id: 'keep_walls',
      name:
        keepTier >= 3
          ? 'High Stone Citadel'
          : keepTier === 2
          ? 'Curtain Walls & Gatehouse'
          : 'Palisade & Moat',
      category: 'Military',
      tier: Math.min(3, keepTier),
      maxTier: 3,
      cost: keepTier >= 2 ? 780 : 380,
      effectDescription: '+180 Garrison defense, +12% siege resistance, +45 monthly levies',
      isBuilt: true,
      canUpgrade: keepTier < 3,
      iconName: 'Shield',
    },
    {
      id: 'market_guildhall',
      name:
        marketTier >= 3
          ? 'Merchant Bourse & Exchange'
          : marketTier === 2
          ? 'Chartered Guildhall'
          : 'Open Fairground & Stalls',
      category: 'Economic',
      tier: Math.min(3, marketTier),
      maxTier: 3,
      cost: marketTier >= 2 ? 640 : 320,
      effectDescription: '+35% Trade toll income, +4 Commercial attraction, attracts artisan masters',
      isBuilt: true,
      canUpgrade: marketTier < 3,
      iconName: 'Coins',
    },
    {
      id: 'mill_granary',
      name:
        millTier >= 3
          ? 'Imperial Silos & Mill Complex'
          : millTier === 2
          ? 'Tide Watermill & Granary'
          : 'Village Gristmill',
      category: 'Infrastructure',
      tier: Math.min(3, millTier),
      maxTier: 3,
      cost: millTier >= 2 ? 480 : 240,
      effectDescription: '+240 Monthly food reserves, prevents famine during seasonal blights',
      isBuilt: millBuilt,
      canUpgrade: millTier < 3,
      iconName: 'Wheat',
    },
    {
      id: 'artisan_forge',
      name:
        forgeTier >= 3
          ? 'Royal Armory & Blast Furnace'
          : forgeTier === 2
          ? 'Town Blacksmith & Foundry'
          : 'Village Smelter',
      category: 'Economic',
      tier: Math.min(3, forgeTier),
      maxTier: 3,
      cost: forgeTier >= 2 ? 680 : 340,
      effectDescription: '+15 Base tax gold, provides tempered mail and weapons for municipal guard',
      isBuilt: forgeBuilt,
      canUpgrade: forgeTier < 3,
      iconName: 'Hammer',
    },
    {
      id: isCoastalOrPort ? 'harbor_docks' : 'caravanserai_toll',
      name: isCoastalOrPort
        ? transitTier >= 3
          ? 'Grand Naval Drydock & Quays'
          : transitTier === 2
          ? 'Timber Wharves & Crane'
          : 'Coastal Jetty'
        : transitTier >= 3
        ? 'Fortified Caravanserai'
        : transitTier === 2
        ? 'Paved Waystation & Tollgate'
        : 'Packhorse Trail Post',
      category: 'Infrastructure',
      tier: Math.min(3, transitTier),
      maxTier: 3,
      cost: transitTier >= 2 ? 760 : 380,
      effectDescription: isCoastalOrPort
        ? '+50% Maritime trade throughput, naval patrol safety against corsairs'
        : '+40% Inland caravan traffic, provides resting quarters for foreign merchants',
      isBuilt: transitBuilt,
      canUpgrade: transitTier < 3,
      iconName: isCoastalOrPort ? 'Anchor' : 'Navigation',
    },
    {
      id: 'shrine_cathedral',
      name:
        shrineTier >= 3
          ? 'Grand Cathedral & Cloisters'
          : shrineTier === 2
          ? 'Monastic Abbey & Sanctuary'
          : 'Wayside Shrine & Parish Church',
      category: 'Ecclesiastical',
      tier: Math.min(3, shrineTier),
      maxTier: 3,
      cost: shrineTier >= 2 ? 700 : 350,
      effectDescription: '+8 Local contentment, clerical stability, grants indulgence tithes',
      isBuilt: true,
      canUpgrade: shrineTier < 3,
      iconName: 'Landmark',
    },
  ];

  return slots;
}

export function getBurgMunicipalVassals(burg: Burg, world: WorldState): Character[] {
  const result: Character[] = [];
  const seenIds = new Set<string>();

  // 1. Direct assigned vassal IDs
  if (burg.vassalIds && burg.vassalIds.length > 0) {
    for (const vid of burg.vassalIds) {
      const c = world.characters.find(char => char.id === vid && char.isAlive !== false);
      if (c && !seenIds.has(c.id)) {
        seenIds.add(c.id);
        result.push(c);
      }
    }
  }

  // 2. Settlement ruler/owner if found
  if (burg.ownerId) {
    const owner = world.characters.find(c => c.id === burg.ownerId && c.isAlive !== false);
    if (owner && !seenIds.has(owner.id)) {
      seenIds.add(owner.id);
      result.unshift(owner);
    }
  }

  // 3. Characters in the county with municipal or municipal-adjacent roles
  if (result.length < 3) {
    const countyCivics = world.characters.filter(
      c => c.isAlive !== false && c.countyId === burg.countyId && !seenIds.has(c.id) &&
      (c.role === 'Lord Mayor' || c.role === 'Master Artisan' || c.role === 'Captain of the Guard' || c.role === 'Village Bailiff' || c.role === 'Yeoman Miller' || c.role === 'Smuggler King' || c.role === 'Guildmaster' || c.role === 'Portmaster')
    );
    for (const civic of countyCivics) {
      if (result.length >= 4) break;
      seenIds.add(civic.id);
      result.push(civic);
    }
  }

  return result;
}

export function upgradeBurgSlot(
  burg: Burg,
  slotId: string,
  world: WorldState
): { success: boolean; message: string; updatedSlot?: DevelopmentSlotState } {
  burg.buildings = burg.buildings || [];
  const currentSlots = getBurgDevelopmentSlots(burg, world);
  const targetSlot = currentSlots.find((s) => s.id === slotId);

  if (!targetSlot) {
    return { success: false, message: 'Specified development slot not found in municipal archives.' };
  }
  if (!targetSlot.canUpgrade || targetSlot.tier >= targetSlot.maxTier) {
    return { success: false, message: `${targetSlot.name} has already reached maximum imperial tier.` };
  }

  const realm = world.realms?.find((r) => r.id === burg.stateId);
  const owner = world.characters.find((c) => c.id === burg.ownerId && c.isAlive !== false);
  const isSovereignHold = !owner || owner.id === realm?.rulerId || owner.role === 'Monarch';
  const bMarket = world.economy?.burgMarkets?.[burg.id];
  const rawCoffer = Math.max(0, bMarket?.treasury ?? burg.treasury ?? 0);
  const spendableCoffer = isSovereignHold ? Math.max(0, rawCoffer - (bMarket?.workingCapitalFloat ?? 0) * 0.4) : 0;

  if (isSovereignHold && realm) {
    const crownGold = realm.treasury ?? 0;
    if (spendableCoffer + crownGold < targetSlot.cost) {
      return {
        success: false,
        message: `Insufficient funds! Requires ${targetSlot.cost}g to expand ${targetSlot.name} (Available: ${Math.round(spendableCoffer + crownGold)}g).`,
      };
    }
    const fromCoffer = Math.min(spendableCoffer, targetSlot.cost);
    const fromCrown = targetSlot.cost - fromCoffer;
    const nextBurgTreasury = Math.round((rawCoffer - fromCoffer) * 10) / 10;
    burg.treasury = nextBurgTreasury;
    if (bMarket) bMarket.treasury = nextBurgTreasury;
    if (fromCrown > 0) {
      const nextT = Math.round((crownGold - fromCrown) * 10) / 10;
      const actualPaid = Math.round((crownGold - nextT) * 10) / 10;
      realm.treasury = nextT;
      if (actualPaid > 0) recordRealmBudgetExtra(realm, world, 'buildingSubsidies', actualPaid);
    }
  } else {
    const payer = owner || world.characters.find((c) => c.id === realm?.rulerId && c.isAlive !== false);
    const availableGold = payer ? (payer.treasury ?? 0) : rawCoffer;
    if (availableGold < targetSlot.cost) {
      return {
        success: false,
        message: `Insufficient gold! Requires ${targetSlot.cost}g to expand ${targetSlot.name} (Available: ${Math.round(availableGold)}g).`,
      };
    }
    if (payer) {
      payer.treasury = Math.round(((payer.treasury ?? 0) - targetSlot.cost) * 10) / 10;
    } else {
      const nextBurgTreasury = Math.round((rawCoffer - targetSlot.cost) * 10) / 10;
      burg.treasury = nextBurgTreasury;
      if (bMarket) bMarket.treasury = nextBurgTreasury;
    }
  }

  // Apply upgrade effects using canonical slot_*_<tier> IDs aligned with BUILDING_CATALOG
  const newTier = Math.min(targetSlot.maxTier, targetSlot.tier + 1);
  burg.developmentLevel = Math.min(100, (burg.developmentLevel || 15) + 6);

  const curPop = burg.population < 50 ? Math.round(burg.population * 1000) : (burg.population || 2500);
  burg.population = curPop + 250;

  const setCanonicalSlot = (prefix: string) => {
    burg.buildings = (burg.buildings || []).filter((b) => !b.startsWith(`${prefix}_`));
    burg.buildings.push(`${prefix}_${newTier}`);
  };

  if (slotId === 'keep_walls') {
    setCanonicalSlot('slot_keep');
    burg.garrisonCount = (burg.garrisonCount || 200) + 120;
    burg.garrisonMax = (burg.garrisonMax || 300) + 160;
  } else if (slotId === 'market_guildhall') {
    setCanonicalSlot('slot_guildhall');
    burg.tradeConnectivity = Math.round(((burg.tradeConnectivity || 1.0) + 0.25) * 100) / 100;
  } else if (slotId === 'mill_granary') {
    setCanonicalSlot('slot_mill');
    burg.carryingCapacity = (burg.carryingCapacity || Math.round(curPop * 1.3)) + 2500;
  } else if (slotId === 'artisan_forge') {
    setCanonicalSlot('slot_foundry');
  } else if (slotId.includes('harbor') || slotId.includes('caravanserai')) {
    setCanonicalSlot(slotId.includes('harbor') ? 'slot_harbor' : 'slot_caravanserai');
    burg.tradeConnectivity = Math.round(((burg.tradeConnectivity || 1.0) + 0.3) * 100) / 100;
  } else if (slotId === 'shrine_cathedral') {
    setCanonicalSlot('slot_wonder');
  }

  // Update county mean dev & recalculate economic ledger + feudal standing
  const county = world.counties?.find((c) => c.id === burg.countyId);
  if (county) {
    const countyBurgs = world.burgs.filter((b) => b.countyId === county.id);
    if (countyBurgs.length > 0) {
      county.development = Math.round(
        countyBurgs.reduce((acc, b) => acc + (b.developmentLevel || 30), 0) / countyBurgs.length
      );
    }
  }
  burg.economicLedger = calculateBurgEconomicLedger(burg, world);
  world.burgRevision = (world.burgRevision || 0) + 1;
  recalculateFeudalDemesne(world);

  // Add chronicle (scoped to player's selected realm & royal/selected house)
  if (
    shouldReportScopedEvent(world, {
      realmId: burg.stateId,
      primaryActorId: burg.ownerId,
      allowNoActorIfSelectedRealm: true,
    })
  ) {
    const event: HistoricalEvent = {
      id: generateFeudalId('hist_upgrade'),
      year: world.currentYear,
      title: `Civic Expansion: ${targetSlot.name} in ${burg.name}`,
      category: 'Diplomacy',
      description: `The town council of ${burg.name} spent ${targetSlot.cost}g to expand ${targetSlot.name} to Tier ${newTier}, boosting municipal commerce and garrison defenses.`,
      realmId: burg.stateId,
      primaryActorId: burg.ownerId,
      meta: { burgId: burg.id },
    };
    pushHistoricalEvent(world, event);
  }

  const refreshedSlots = getBurgDevelopmentSlots(burg, world);
  return {
    success: true,
    message: `CONSTRUCTION COMPLETE (-${targetSlot.cost}g): ${targetSlot.name} elevated to Tier ${newTier}! Municipal development expanded to ${burg.developmentLevel}.`,
    updatedSlot: refreshedSlots.find((s) => s.id === slotId),
  };
}

// ============================================================================
// 8. HIERARCHY RECONCILIATION, AUTO-ENFEOFFMENT & SOVEREIGNTY TRANSFER
// ============================================================================

export function reconcileFeudalHierarchy(world: WorldState): void {
  if ((world.burgs?.length || 0) > 0 && (world.counties?.length || 0) > 0 && (world.realms?.length || 0) > 1) {
    const activeBurgRealms = new Set((world.burgs || []).map((b) => b.stateId));
    const activeCountyRealms = new Set((world.counties || []).map((c) => c.realmId));
    world.realms = (world.realms || []).filter(
      (r) => r.id === world.playerRealmId || activeBurgRealms.has(r.id) || activeCountyRealms.has(r.id)
    );
    const survivingRealmIds = new Set((world.realms || []).map((r) => r.id));
    for (const r of world.realms || []) {
      if (r.suzerainRealmId) {
        const suzerainInvalid =
          r.suzerainRealmId === r.id ||
          !survivingRealmIds.has(r.suzerainRealmId) ||
          (!activeBurgRealms.has(r.suzerainRealmId) && !activeCountyRealms.has(r.suzerainRealmId));
        if (suzerainInvalid) {
          clearTributaryBondage(r);
        }
      }
    }
  }
  const realms = world.realms || [];
  const realmById = new Map<string, Realm>();
  for (const r of realms) realmById.set(r.id, r);
  const counties = world.counties || [];
  const characters = world.characters || [];
  const burgs = world.burgs || [];
  const charById = new Map<string, Character>();
  const parentsByChildId = new Map<string, Character[]>();
  const livingChars: Character[] = [];
  const livingByRealm = new Map<string, Character[]>();
  for (const c of characters) {
    charById.set(c.id, c);
    if (c.children && c.children.length > 0) {
      for (const cid of c.children) {
        let pArr = parentsByChildId.get(cid);
        if (!pArr) {
          pArr = [];
          parentsByChildId.set(cid, pArr);
        }
        pArr.push(c);
      }
    }
    if (c.isAlive !== false) {
      livingChars.push(c);
      if (c.realmId) {
        let rArr = livingByRealm.get(c.realmId);
        if (!rArr) { rArr = []; livingByRealm.set(c.realmId, rArr); }
        rArr.push(c);
      }
    }
  }
  const royalLookup: RoyalLineageLookup = { charById, realmById, parentsByChildId };
  const burgById = new Map<string, Burg>();
  const burgsByRealm = new Map<string, Burg[]>();
  const burgsByOwner = new Map<string, Burg[]>();
  for (const b of burgs) {
    burgById.set(b.id, b);
    if (b.stateId) {
      let br = burgsByRealm.get(b.stateId);
      if (!br) { br = []; burgsByRealm.set(b.stateId, br); }
      br.push(b);
    }
    if (b.ownerId) {
      let bo = burgsByOwner.get(b.ownerId);
      if (!bo) { bo = []; burgsByOwner.set(b.ownerId, bo); }
      bo.push(b);
    }
  }
  const holdingByKey = new Map<string, NonNullable<WorldState['holdings']>[number]>();
  for (const h of world.holdings || []) {
    holdingByKey.set(h.id, h);
  }
  const countiesByRealm = new Map<string, County[]>();
  const countiesByRuler = new Map<string, County[]>();
  const nonDuchyCapBurgIds = new Set<string>();
  for (const c of counties) {
    let arr = countiesByRealm.get(c.realmId);
    if (!arr) {
      arr = [];
      countiesByRealm.set(c.realmId, arr);
    }
    arr.push(c);
    if (c.rulerId) {
      let rc = countiesByRuler.get(c.rulerId);
      if (!rc) { rc = []; countiesByRuler.set(c.rulerId, rc); }
      rc.push(c);
    }
    if (c.capitalBurgId && c.tier !== 'Duchy') {
      nonDuchyCapBurgIds.add(c.capitalBurgId);
    }
  }

  for (const realm of realms) {
    const rawMonarch = realm.rulerId ? charById.get(realm.rulerId) : undefined;
    const monarch = rawMonarch && rawMonarch.isAlive !== false ? rawMonarch : undefined;
    const sovRank = getRealmSovereignRank(realm, monarch?.gender);
    const realmCleanName = stripRealmPrefix(realm.name);
    const realmBurgs = burgsByRealm.get(realm.id) || [];
    if (monarch) {
      monarch.titleTier = sovRank.titleTier;
      monarch.role = 'Monarch';
      const monarchHasBurg = realmBurgs.some((b) => b.ownerId === monarch.id);
      if (!monarchHasBurg && realmBurgs.length > 0) {
        const capSeat =
          (realm.capitalBurgId ? burgById.get(realm.capitalBurgId) : undefined) ||
          realmBurgs.slice().sort((a, b) => (b.population || 0) - (a.population || 0))[0];
        if (capSeat) {
          capSeat.isCapital = true;
          realm.capitalBurgId = capSeat.id;
          capSeat.ownerId = monarch.id;
          capSeat.rulerTitle = monarch.title;
          const hMatch = holdingByKey.get(capSeat.id) || holdingByKey.get(`holding_${capSeat.id}`);
          if (hMatch) hMatch.ownerId = monarch.id;
        }
      }
    }

    const rCounties = countiesByRealm.get(realm.id) || [];
    if (rCounties.length >= 2 && sovRank.isRoyalOrHigher && !rCounties.some((c) => c.tier === 'Duchy')) {
      const candidate =
        rCounties.find((c) => c.capitalBurgId !== realm.capitalBurgId) || rCounties[rCounties.length - 1];
      if (candidate) {
        candidate.tier = 'Duchy';
        candidate.duchyId = candidate.duchyId || `duchy_${realm.id}_1`;
        if (!candidate.name.includes('Duchy')) {
          const baseName = candidate.name.replace(/^(Earldom of|County of|Crown Demesne of)\s*/i, '');
          candidate.name = `Duchy of ${baseName}`;
        }
        candidate.duchyName = candidate.name;
      }
    }

    // Non-royal realms (Sovereign Duchies, Counties, Tribes, City-States) CANNOT hold subordinate Grand Duchies
    if (!sovRank.isRoyalOrHigher) {
      for (const ct of rCounties) {
        if (ct.capitalBurgId === realm.capitalBurgId) continue;
        if (ct.tier === 'Duchy' || ct.name.includes('Duchy')) {
          ct.tier = 'County';
          ct.duchyId = undefined;
          ct.duchyName = undefined;
          const capBurg = ct.capitalBurgId ? burgById.get(ct.capitalBurgId) : undefined;
          const baseName = capBurg?.name || ct.name.replace(/^(Grand Duchy of|Royal Duchy of|Duchy of)\s*/i, '').trim();
          const fiefStyle = getSubordinateVassalStyle(realm, sovRank.titleTier, 'male', baseName, 'county_fief');
          ct.name = fiefStyle.fiefName;
        }
      }
    }

    const realmChars = livingByRealm.get(realm.id) || [];
    const duchies = sovRank.isRoyalOrHigher
      ? rCounties.filter((c) => c.tier === 'Duchy' || c.name.includes('Duchy'))
      : [];
    for (const duchy of duchies) {
      duchy.tier = 'Duchy';
      duchy.duchyId = duchy.duchyId || `duchy_${duchy.id}`;
      duchy.duchyName = duchy.duchyName || duchy.name;
      const capBurg = duchy.capitalBurgId ? burgById.get(duchy.capitalBurgId) : undefined;
      const seatName = capBurg?.name || duchy.name.replace(/^(Grand Duchy of|Royal Duchy of|Duchy of)\s*/i, '');
      const isCrownDuchy = Boolean(
        duchy.duchyId?.endsWith('_crown') ||
        duchy.capitalBurgId === realm.capitalBurgId ||
        duchy.name.startsWith('Royal Duchy')
      );

      // The Monarch is ALWAYS the holder of the Crown Duchy — never reassign it to a Vassal Duke
      if (isCrownDuchy && monarch) {
        duchy.rulerId = monarch.id;
        monarch.countyId = duchy.id;
        const sovereignStyle = `${sovRank.rankTitle} of ${realmCleanName}`;
        if (!monarch.title || !monarch.title.toLowerCase().includes(sovRank.rankTitle.toLowerCase())) {
          monarch.title = sovereignStyle;
        }
        if (capBurg) {
          capBurg.ownerId = monarch.id;
          capBurg.rulerTitle = monarch.title;
        }
        continue;
      }

      const rawDuke = duchy.rulerId ? charById.get(duchy.rulerId) : undefined;
      let duke = rawDuke && rawDuke.isAlive !== false ? rawDuke : undefined;
      if (!duke || duke.id === realm.rulerId) {
        const promoCandidate = realmChars.find(
          (c) =>
            c.id !== realm.rulerId &&
            (c.countyId === duchy.id || c.role === 'Vassal Count') &&
            !duchies.some((other) => other.id !== duchy.id && other.rulerId === c.id)
        );
        if (promoCandidate) {
          duke = promoCandidate;
        }
      }

      if (duke && duke.id !== realm.rulerId) {
        duke.titleTier = getLowerTitleTier(sovRank.titleTier, 'Duke');
        duke.role = duke.titleTier === 'Duke' ? 'Vassal Duke' : 'Vassal Count';
        duke.countyId = duchy.id;
        if (monarch) duke.liegeId = monarch.id;
        duke.title = duke.gender === 'female' ? `Duchess of ${seatName}` : `Duke of ${seatName}`;
        duchy.rulerId = duke.id;
        if (capBurg) {
          capBurg.ownerId = duke.id;
          capBurg.rulerTitle = duke.title;
        }
      }
    }

    const duchyById = new Map<string, County>();
    const duchyMemberCounts = new Map<string, number>();
    for (const d of duchies) {
      if (d.duchyId) {
        duchyById.set(d.duchyId, d);
        duchyMemberCounts.set(d.duchyId, 1); // count the duchy seat itself
      }
    }

    for (const county of rCounties) {
      if (county.tier === 'Duchy') continue;
      const isCrownSeat = county.capitalBurgId === realm.capitalBurgId;
      let parentDuchy = county.duchyId ? duchyById.get(county.duchyId) : undefined;
      if (county.duchyId && !parentDuchy) {
        county.duchyId = undefined;
        county.duchyName = undefined;
      } else if (county.duchyId && parentDuchy) {
        const curCount = duchyMemberCounts.get(county.duchyId) || 1;
        if (curCount >= 3) {
          county.duchyId = undefined;
          county.duchyName = undefined;
          parentDuchy = undefined;
        } else {
          duchyMemberCounts.set(county.duchyId, curCount + 1);
        }
      }
      const parentDuchyRuler = parentDuchy?.rulerId ? charById.get(parentDuchy.rulerId) : undefined;
      const expectedLiege = isCrownSeat
        ? monarch
        : (parentDuchyRuler && parentDuchyRuler.isAlive !== false ? parentDuchyRuler : undefined) || monarch;
      const expectedLiegeId = expectedLiege?.id;
      const liegeTier: TitleTier = expectedLiege?.titleTier || sovRank.titleTier;

      const rawCountyRuler = county.rulerId ? charById.get(county.rulerId) : undefined;
      const countyRuler = rawCountyRuler && rawCountyRuler.isAlive !== false ? rawCountyRuler : undefined;
      if (countyRuler && !isCrownSeat && countyRuler.id !== realm.rulerId) {
        const capBurg = county.capitalBurgId ? burgById.get(county.capitalBurgId) : undefined;
        const seatName =
          capBurg?.name ||
          county.name.replace(/^(Barony of|Earldom of|County of|Crown County of|Appanage County of|Chartered Ward of|Tribal Stead of)\s*/i, '').trim();
        const isHeirRuler = Boolean(
          monarch?.heirId === countyRuler.id ||
            countyRuler.role === 'Crown Heir' ||
            countyRuler.role === 'Heir'
        );
        const sovMaxRank = getTitleTierRank(sovRank.titleTier);
        const liegeMaxRank = getTitleTierRank(liegeTier);
        const strictCeilingRank = Math.min(sovMaxRank, liegeMaxRank);

        if (isHeirRuler) {
          const hasDisallowedPrince =
            !sovRank.isRoyalOrHigher &&
            /\b(?:crown\s+prince(?:ss)?|cadet\s+prince(?:ss)?|prince|princess)\b/i.test(countyRuler.title || '') &&
            !/prince-bishop|prince-abbess|principality/i.test(countyRuler.title || '');
          if (!sovRank.isRoyalOrHigher && countyRuler.role === 'Crown Heir') {
            countyRuler.role = 'Heir';
          }
          if (getTitleTierRank(countyRuler.titleTier) >= strictCeilingRank || hasDisallowedPrince) {
            const heirStyle = getHeirStyleForRealm(realm, sovRank.titleTier, countyRuler.gender || 'male', seatName);
            countyRuler.titleTier = heirStyle.titleTier;
            countyRuler.title = heirStyle.title;
            if (capBurg) capBurg.rulerTitle = heirStyle.title;
          }
        } else {
          const currentRank = getTitleTierRank(countyRuler.titleTier);
          const subStyle = getSubordinateVassalStyle(
            realm,
            liegeTier,
            countyRuler.gender || 'male',
            seatName,
            'county_fief',
            county.name.toLowerCase().startsWith('earldom')
          );
          const targetRank = getTitleTierRank(subStyle.titleTier);
          if (currentRank >= strictCeilingRank || currentRank !== targetRank || !countyRuler.titleTier) {
            countyRuler.titleTier = subStyle.titleTier;
            countyRuler.role = subStyle.role;
            countyRuler.title = subStyle.title;
            if (capBurg) capBurg.rulerTitle = subStyle.title;
          }
        }
        if (expectedLiegeId && countyRuler.id !== expectedLiegeId) {
          countyRuler.liegeId = expectedLiegeId;
        }
      }
    }

    // Strict Realm-Wide Ceiling (3-pass transitive enforcement): No heir, vassal, or courtier may equal or outrank the sovereign or their direct liege
    const sovRankNum = getTitleTierRank(sovRank.titleTier);
    const realmCharById = new Map(realmChars.map((c) => [c.id, c]));
    for (let pass = 0; pass < 3; pass++) {
      let changed = false;
      for (const ch of realmChars) {
        if (ch.id === realm.rulerId) continue;
        const isHeir = Boolean(
          monarch?.heirId === ch.id || ch.role === 'Crown Heir' || ch.role === 'Heir'
        );
        const directLiege = ch.liegeId && ch.liegeId !== ch.id ? realmCharById.get(ch.liegeId) : monarch;
        const liegeRankNum =
          directLiege && directLiege.id !== ch.id
            ? getTitleTierRank(directLiege.titleTier || sovRank.titleTier)
            : sovRankNum;
        const effectiveCeilingTier: TitleTier =
          liegeRankNum < sovRankNum && directLiege?.titleTier ? directLiege.titleTier : sovRank.titleTier;
        const effectiveCeilingRank = Math.min(sovRankNum, liegeRankNum);

        if (getTitleTierRank(ch.titleTier) >= effectiveCeilingRank) {
          changed = true;
          if (isHeir) {
            const heirCounty = (countiesByRuler.get(ch.id) || []).find((ct) => ct.capitalBurgId !== realm.capitalBurgId);
            const heirBurg = heirCounty?.capitalBurgId ? burgById.get(heirCounty.capitalBurgId) : undefined;
            const heirStyle = getHeirStyleForRealm(realm, sovRank.titleTier, ch.gender || 'male', heirBurg?.name);
            ch.titleTier = heirStyle.titleTier;
            ch.title = heirStyle.title;
            if (heirBurg) heirBurg.rulerTitle = heirStyle.title;
          } else {
            const heldBurg = burgsByOwner.get(ch.id)?.[0];
            if (heldBurg) {
              const isCountySeat = nonDuchyCapBurgIds.has(heldBurg.id);
              const kind = isCountySeat
                ? 'county_fief'
                : heldBurg.type.includes('Port')
                ? 'port'
                : heldBurg.type.includes('Market')
                ? 'market'
                : 'barony';
              const style = getSubordinateVassalStyle(
                realm,
                effectiveCeilingTier,
                ch.gender || 'male',
                heldBurg.name,
                kind
              );
              ch.titleTier = style.titleTier;
              ch.role = style.role;
              ch.title = style.title;
              heldBurg.rulerTitle = style.title;
            } else {
              const clampedTier = getLowerTitleTier(effectiveCeilingTier);
              ch.titleTier = clampedTier;
              if (ch.role === 'Vassal Duke' || ch.role === 'Vassal Count' || ch.role === 'Vassal Baron' || ch.role === 'Monarch') {
                ch.role =
                  clampedTier === 'Duke'
                    ? 'Vassal Duke'
                    : clampedTier === 'Count'
                    ? 'Vassal Count'
                    : clampedTier === 'Baron'
                    ? 'Vassal Baron'
                    : clampedTier === 'Mayor'
                    ? 'Lord Mayor'
                    : 'Hedge Knight';
              }
              const rankLabel =
                clampedTier === 'Duke'
                  ? (ch.gender === 'female' ? 'Duchess' : 'Duke')
                  : clampedTier === 'Count'
                  ? (ch.gender === 'female' ? 'Countess' : 'Count')
                  : clampedTier === 'Baron'
                  ? (ch.gender === 'female' ? 'Baroness' : 'Baron')
                  : clampedTier === 'Mayor'
                  ? 'Bailiff'
                  : 'Courtier';
              ch.title = `${rankLabel} of ${realmCleanName}`;
            }
          }
        }
      }
      if (!changed) break;
    }

    // Ensure all immediate royal family children (monarch's children and monarch's siblings' children)
    // hold Prince/Princess titles at any age; normalize non-royal underage children to 'Child'.
    for (const ch of realmChars) {
      if (ch.id === realm.rulerId) continue;
      const isImmRoyalChild = isImmediateRoyalFamilyChild(ch, world, realm, royalLookup);
      const isRoyalSib = Boolean(monarch && isRoyalSiblingOfMonarch(ch, monarch, world, royalLookup));

      if (sovRank.isRoyalOrHigher && (isImmRoyalChild || isRoyalSib) && ch.role !== 'Disinherited Bastard') {
        const isSovHeir = Boolean(monarch?.heirId === ch.id || ch.role === 'Crown Heir');
        const isFem = ch.gender === 'female';
        if (isSovHeir) {
          ch.role = 'Crown Heir';
          if (!ch.title || !/\bCrown Prince(?:ss)?\b/i.test(ch.title)) {
            const heirCounty = (countiesByRuler.get(ch.id) || []).find((ct) => ct.capitalBurgId !== realm.capitalBurgId);
            const heirBurg = heirCounty?.capitalBurgId ? burgById.get(heirCounty.capitalBurgId) : undefined;
            const heirStyle = getHeirStyleForRealm(realm, sovRank.titleTier, ch.gender || 'male', heirBurg?.name);
            ch.title = heirStyle.title;
            if (heirBurg) heirBurg.rulerTitle = heirStyle.title;
          }
        } else if (
          ch.role === 'Child' ||
          ch.role === 'Noble Scion' ||
          ch.role === 'Cadet Prince' ||
          ch.role === 'Cadet Princess' ||
          ch.role === 'Court Noble'
        ) {
          ch.role = isFem ? 'Cadet Princess' : 'Cadet Prince';
          ch.title = isFem ? `Princess of ${realmCleanName}` : `Prince of ${realmCleanName}`;
        } else if (
          (ch.role === 'Vassal Duke' || ch.role === 'Vassal Count' || ch.role === 'Vassal Baron') &&
          ch.title &&
          !/\b(?:Prince|Princess)\b/i.test(ch.title)
        ) {
          ch.title = `${isFem ? 'Princess' : 'Prince'} & ${ch.title}`;
        }
        continue;
      }

      if (
        (ch.role === 'Cadet Prince' || ch.role === 'Cadet Princess' || ch.role === 'Noble Scion') &&
        ch.age < 16
      ) {
        ch.role = 'Child';
        if (
          !ch.title ||
          /\b(?:prince|princess|scion|noble daughter)\b/i.test(ch.title)
        ) {
          const safeChildHouse = sanitizeHouseName(ch.houseName);
          ch.title = safeChildHouse ? `Child of House ${safeChildHouse}` : `Ward of ${realmCleanName}`;
        }
      } else if (ch.age >= 16) {
        if (ch.role === 'Child') {
          ch.role = ch.houseName ? 'Noble Scion' : 'Court Noble';
        }
        if (typeof ch.title === 'string' && ch.title.length > 0) {
          const trimmedTitle = ch.title.trim();
          if (/^Bastard Child of House\s+/i.test(trimmedTitle)) {
            ch.title = trimmedTitle.replace(/^Bastard Child of House\s+/i, 'Natural Scion of House ');
          } else if (/^Child of House\s+/i.test(trimmedTitle)) {
            ch.title = trimmedTitle.replace(/^Child of House\s+/i, 'Scion of House ');
          } else if (/^Youth of\s+/i.test(trimmedTitle)) {
            ch.title = trimmedTitle.replace(/^Youth of\s+/i, 'Courtier of ');
          } else if (/^Child$/i.test(trimmedTitle)) {
            ch.title = ch.houseName ? `Scion of House ${ch.houseName}` : `Courtier of ${realmCleanName}`;
          } else if (/^Child\s+/i.test(trimmedTitle)) {
            ch.title = trimmedTitle.replace(/^Child\s+/i, '');
          }
        }
      }
      if (!isCharacterRoyalLineage(ch, world, royalLookup)) {
        const isSovHeir = Boolean(monarch?.heirId === ch.id || ch.role === 'Crown Heir' || ch.role === 'Heir');
        if (ch.role === 'Royal Uncle') {
          ch.role = 'Court Noble';
        } else if (ch.role === 'Cadet Prince' || ch.role === 'Cadet Princess') {
          ch.role = 'Noble Scion';
        } else if (ch.role === 'Crown Heir') {
          ch.role = isSovHeir ? 'Heir' : 'Vassal Heir';
        }
        if (
          ch.title &&
          /\b(?:crown\s+prince(?:ss)?|cadet\s+prince(?:ss)?|dowager\s+princess|prince|princess)\b/i.test(ch.title) &&
          !/prince-bishop|prince-abbess|principality/i.test(ch.title)
        ) {
          if (isSovHeir) {
            const heirCounty = (countiesByRuler.get(ch.id) || []).find((ct) => ct.capitalBurgId !== realm.capitalBurgId);
            const heirBurg = heirCounty?.capitalBurgId ? burgById.get(heirCounty.capitalBurgId) : undefined;
            const heirStyle = getHeirStyleForRealm(realm, sovRank.titleTier, ch.gender || 'male', heirBurg?.name);
            ch.title = heirStyle.title;
            if (heirBurg) heirBurg.rulerTitle = heirStyle.title;
          } else {
            ch.title = sanitizeNonRoyalTitle(ch.title, ch.gender, ch.age);
          }
        }
      }
    }

    for (const duchy of duchies) {
      const isCrownDuchy = Boolean(
        duchy.duchyId?.endsWith('_crown') ||
        duchy.capitalBurgId === realm.capitalBurgId ||
        duchy.name.startsWith('Royal Duchy')
      );
      if (isCrownDuchy) continue;

      const hasSubCounty = rCounties.some(
        (c) => c.tier !== 'Duchy' && c.duchyId === duchy.duchyId && c.capitalBurgId !== realm.capitalBurgId
      );
      if (hasSubCounty) continue;
      const donorDuchy = duchies
        .filter(
          (other) =>
            other.id !== duchy.id &&
            !other.duchyId?.endsWith('_crown') &&
            other.capitalBurgId !== realm.capitalBurgId &&
            !other.name.startsWith('Royal Duchy')
        )
        .map((other) => ({
          other,
          subs: rCounties.filter(
            (c) => c.tier !== 'Duchy' && c.duchyId === other.duchyId && c.capitalBurgId !== realm.capitalBurgId
          ),
        }))
        .filter((x) => x.subs.length >= 2)
        .sort((a, b) => b.subs.length - a.subs.length)[0];
      const transferable =
        donorDuchy?.subs[donorDuchy.subs.length - 1] ||
        rCounties.find((c) => c.tier !== 'Duchy' && !c.duchyId && c.capitalBurgId !== realm.capitalBurgId);
      if (transferable) {
        transferable.duchyId = duchy.duchyId;
        transferable.duchyName = duchy.duchyName || duchy.name;
        const subRuler = transferable.rulerId ? charById.get(transferable.rulerId) : undefined;
        if (subRuler && subRuler.isAlive !== false && duchy.rulerId && subRuler.id !== duchy.rulerId) {
          subRuler.liegeId = duchy.rulerId;
        }
      }
    }
  }

  const subVassalsByLiege = new Map<string, string[]>();
  for (const sub of livingChars) {
    if (!sub.liegeId || sub.liegeId === sub.id) continue;
    let list = subVassalsByLiege.get(sub.liegeId);
    if (!list) {
      list = [];
      subVassalsByLiege.set(sub.liegeId, list);
    }
    list.push(sub.id);
  }
  for (const ch of characters) {
    ch.vassalIds = subVassalsByLiege.get(ch.id) || [];
  }
  syncWorldBanners(world);
}

export function autoEnfeoffExcessHoldings(owner: Character, world: WorldState): void {
  if (!owner || owner.isAlive === false) return;
  const limit = calculateDemesneLimit(owner);
  const ownedBurgs = (world.burgs || []).filter((b) => b.ownerId === owner.id);
  if (ownedBurgs.length <= limit) return;

  const realm = world.realms?.find((r) => r.id === owner.realmId);
  const nonCapitals = ownedBurgs.filter((b) => !b.isCapital && b.id !== realm?.capitalBurgId);
  const candidates = [...nonCapitals, ...ownedBurgs.filter((b) => b.isCapital || b.id === realm?.capitalBurgId)];

  let heldCount = ownedBurgs.length;
  for (const targetBurg of candidates) {
    if (heldCount <= limit) break;
    if (targetBurg.id === realm?.capitalBurgId && candidates.length > 1) continue;

    // Pick a landless living noble or courtier in the same realm first
    const holdingCountByChar = new Map<string, number>();
    for (const b of world.burgs || []) {
      if (b.ownerId) holdingCountByChar.set(b.ownerId, (holdingCountByChar.get(b.ownerId) || 0) + 1);
    }

    let grantee = (world.characters || []).find(
      (c) =>
        c.isAlive !== false &&
        c.id !== owner.id &&
        c.realmId === owner.realmId &&
        !c.isImprisoned &&
        !c.isBanished &&
        !c.isMonk &&
        c.role !== 'Monarch' &&
        c.role !== 'Dungeon Prisoner' &&
        (holdingCountByChar.get(c.id) || 0) === 0
    );

    if (!grantee) {
      // Promote a sworn vassal under demesne limit
      grantee = (world.characters || []).find(
        (c) =>
          c.isAlive !== false &&
          c.id !== owner.id &&
          c.realmId === owner.realmId &&
          !c.isImprisoned &&
          !c.isBanished &&
          !c.isMonk &&
          c.role !== 'Monarch' &&
          (holdingCountByChar.get(c.id) || 0) < calculateDemesneLimit(c)
      );
    }

    if (!grantee) break;

    const ownerTier: TitleTier =
      owner.titleTier || getRealmSovereignRank(realm, owner.gender).titleTier;
    const isPortOrMarket = targetBurg.type.includes('Port') || targetBurg.type.includes('Market');
    const enfeoffStyle = getSubordinateVassalStyle(
      realm,
      ownerTier,
      grantee.gender || 'male',
      targetBurg.name,
      targetBurg.type.includes('Port') ? 'port' : isPortOrMarket ? 'market' : 'barony'
    );

    const granteeAlreadyLanded = (holdingCountByChar.get(grantee.id) || 0) > 0;
    if (
      !granteeAlreadyLanded &&
      (grantee.titleTier === 'Commoner' ||
        !grantee.titleTier ||
        grantee.titleTier === 'Mayor' ||
        getTitleTierRank(grantee.titleTier) >= getTitleTierRank(ownerTier))
    ) {
      ensureDynastyOnTitleGrant(grantee, targetBurg, world);
      grantee.titleTier = enfeoffStyle.titleTier;
      grantee.role = enfeoffStyle.role;
      grantee.title = enfeoffStyle.title;
      grantee.isNobleHouse = enfeoffStyle.isNobleHouse;
      grantee.hasPersonalBanner = enfeoffStyle.titleTier === 'Baron';
      if (enfeoffStyle.isNobleHouse && !grantee.coatOfArms?.config) {
        grantee.coatOfArms = generateUniqueHouseHeraldry(
          `house_${grantee.realmId}_${grantee.houseName}_${grantee.id}`,
          buildUsedHeraldrySet(world),
          {
            gender: grantee.gender,
            isLanded: true,
          }
        );
      }
    } else {
      ensureDynastyOnTitleGrant(grantee, targetBurg, world);
    }
    if (!granteeAlreadyLanded) {
      grantee.liegeId = owner.id;
      grantee.countyId = targetBurg.countyId;
      grantee.provinceId = targetBurg.countyId;
    }
    targetBurg.ownerId = grantee.id;
    targetBurg.rulerTitle = granteeAlreadyLanded ? enfeoffStyle.title : grantee.title;

    for (const h of world.holdings || []) {
      if (h.id === targetBurg.id || h.id === `holding_${targetBurg.id}` || h.id.endsWith(targetBurg.id)) {
        h.ownerId = grantee.id;
      }
    }

    const county = world.counties?.find((ct) => ct.id === targetBurg.countyId);
    if (county && county.capitalBurgId === targetBurg.id) {
      county.rulerId = grantee.id;
    }

    owner.vassalIds = owner.vassalIds || [];
    if (!owner.vassalIds.includes(grantee.id)) owner.vassalIds.push(grantee.id);

    if (!grantee.opinions) grantee.opinions = {};
    grantee.opinions[owner.id] = Math.min(100, (grantee.opinions[owner.id] ?? 0) + 35);
    grantee.loyalty = Math.min(100, (grantee.loyalty ?? 58) + 22);

    heldCount -= 1;
  }
}

export function adjustRealmWarExhaustion(
  realmId: string | undefined,
  delta: number,
  w: WorldState
): number {
  if (!realmId || !Number.isFinite(delta) || delta === 0) return 0;
  const realm = w.realms?.find((r) => r.id === realmId);
  if (!realm) return 0;
  const next = Math.max(0, Math.min(100, Math.round(((realm.warExhaustion || 0) + delta) * 10) / 10));
  realm.warExhaustion = next;
  return next;
}

function bookPacificationExpenseOnRealm(
  realm: Realm | undefined,
  spender: Character,
  amount: number,
  memo: string,
  counterparty: string,
  w: WorldState
): number {
  const rawCost = Math.round(Math.max(0, amount) * 10) / 10;
  if (rawCost <= 0) return 0;

  if (realm && realm.treasury !== undefined) {
    const paid = Math.round(Math.min(Math.max(0, realm.treasury), rawCost) * 10) / 10;
    realm.treasury = Math.max(0, Math.round((realm.treasury - paid) * 10) / 10);
    if (paid > 0 && realm.budget) {
      realm.budget.pendingCycleTotals = realm.budget.pendingCycleTotals || {};
      realm.budget.pendingCycleTotals.administrationAndJustice =
        Math.round(((realm.budget.pendingCycleTotals.administrationAndJustice || 0) + paid) * 10) / 10;
      if (realm.budget.lastReport) {
        realm.budget.lastReport.administrationAndJustice =
          Math.round(((realm.budget.lastReport.administrationAndJustice || 0) + paid) * 10) / 10;
      }
      realm.budget.financialJournal = realm.budget.financialJournal || [];
      realm.budget.financialJournal.push({
        id: nextDeterministicId(w, `je-pacify-${realm.id}`),
        year: w.currentYear || 1042,
        month: w.month || 1,
        statementScope: 'Operating',
        debitAccount: 'Occupation & Pacification Expense',
        creditAccount: 'Crown Fisc Cash Vault',
        amount: paid,
        memo,
        counterparty,
      });
      if (realm.budget.financialJournal.length > 220) {
        const oldestKeptMonth = realm.budget.financialJournal[realm.budget.financialJournal.length - 180]?.month;
        if (oldestKeptMonth !== undefined) {
          realm.budget.financialJournal = realm.budget.financialJournal.filter((je) => je.month > oldestKeptMonth);
        } else {
          realm.budget.financialJournal = realm.budget.financialJournal.slice(-180);
        }
      }
    }
    return paid;
  }

  const paidPersonal = Math.round(Math.min(Math.max(0, spender.treasury || 0), rawCost) * 10) / 10;
  spender.treasury = Math.max(0, Math.round(((spender.treasury || 0) - paidPersonal) * 10) / 10);
  return paidPersonal;
}

export interface CapitalTransferCheck {
  isCapital: boolean;
  allowed: boolean;
  reason?: string;
}

/**
 * Evaluates whether a sovereign capital (or a contested county containing one)
 * may be transferred to a foreign victor at peace. By design this is VERY RARE:
 * capitals are never transferred simply because they sit inside a contested county.
 * Transfer is allowed only on total capitulation (no outer settlements remain),
 * or on an overwhelming claim-war with <=1 outer settlement left, >=95 warscore,
 * active occupation of the capital, and a direct dynastic claim.
 */
export function evaluateCapitalTransferEligibility(
  capitalBurg: Burg | undefined,
  loserRealm: Realm | undefined,
  victorRealmId: string | undefined,
  victor: Character | undefined,
  w: WorldState,
  warScore?: number,
  holdingOccupiedByVictor?: boolean,
  holdingId?: string
): CapitalTransferCheck {
  if (!capitalBurg || !loserRealm || !victorRealmId || loserRealm.id === victorRealmId) {
    return { isCapital: false, allowed: true };
  }
  const isCap = Boolean(
    capitalBurg.isCapital ||
      capitalBurg.type === 'Capital Citadel' ||
      loserRealm.capitalBurgId === capitalBurg.id
  );
  if (!isCap) return { isCapital: false, allowed: true };

  const otherBurgs = (w.burgs || []).filter(
    (b) => b.stateId === loserRealm.id && b.id !== capitalBurg.id
  );
  const absScore = Math.abs(Math.round(warScore ?? 0));
  const hasDirectClaim = Boolean(
    victor?.claims?.some(
      (cl) =>
        !cl.revokedByDecree &&
        (cl.holdingId === capitalBurg.id ||
          cl.holdingId === `holding_${capitalBurg.id}` ||
          (holdingId && cl.holdingId === holdingId))
    )
  );
  const hObj = (w.holdings || []).find(
    (h) => h.id === capitalBurg.id || h.id === `holding_${capitalBurg.id}` || (holdingId && h.id === holdingId)
  );
  const isOccupied = Boolean(holdingOccupiedByVictor ?? (hObj?.occupiedByRealmId === victorRealmId));

  // Total annexation: capital is the realm's sole remaining settlement, occupied at decisive score
  if (otherBurgs.length === 0 && isOccupied && absScore >= 90) {
    return { isCapital: true, allowed: true };
  }
  // Extremely rare: <=1 outer settlement left, direct dynastic claim, capital occupied, >=95 warscore
  if (otherBurgs.length <= 1 && hasDirectClaim && isOccupied && absScore >= 95) {
    return { isCapital: true, allowed: true };
  }

  return {
    isCapital: true,
    allowed: false,
    reason: `Sovereign capital ${capitalBurg.name} is shielded from routine war cession (${otherBurgs.length} outer settlements remain, score ${absScore}).`,
  };
}

export function transferCountySovereignty(
  countyId: string,
  newOwner: Character,
  w: WorldState,
  opts?: { allowCapitalTransfer?: boolean }
): void {
  const county = w.counties?.find((c) => c.id === countyId);
  if (!county || !newOwner) return;

  const curYear = w.currentYear || 1042;
  const oldRealmId = county.realmId;
  const newRealmId = newOwner.realmId;

  // Hard safeguard: never annex a foreign realm's sovereign capital merely because it sits in a contested county
  if (newRealmId && oldRealmId !== newRealmId && !opts?.allowCapitalTransfer) {
    const oldRealmGuard = w.realms?.find((r) => r.id === oldRealmId);
    const hasProtectedCap = (w.burgs || []).some(
      (b) =>
        b.countyId === county.id &&
        b.stateId === oldRealmId &&
        (b.isCapital || b.type === 'Capital Citadel' || oldRealmGuard?.capitalBurgId === b.id)
    );
    if (hasProtectedCap) {
      return;
    }
  }

  county.rulerId = newOwner.id;

  if (newRealmId && oldRealmId !== newRealmId) {
    const oldRealm = w.realms?.find((r) => r.id === oldRealmId);
    const newRealm = w.realms?.find((r) => r.id === newRealmId);

    // Detect if the county OR the defending state was recently conquered (within 10 years)
    const yearsSinceCountyConquest =
      county.lastConqueredYear !== undefined ? curYear - county.lastConqueredYear : Infinity;
    const yearsSinceRealmConquest =
      oldRealm?.lastConqueredYear !== undefined ? curYear - oldRealm.lastConqueredYear : Infinity;
    const countyRecentlyConquered =
      yearsSinceCountyConquest <= 10 || (county.pacifiedUntilYear || 0) >= curYear;
    const stateRecentlyConquered = Boolean(
      oldRealm &&
        (yearsSinceRealmConquest <= 10 ||
          (oldRealm.recentlyConqueredUntilYear || 0) >= curYear ||
          (oldRealm.foundedBySecession && yearsSinceRealmConquest <= 10))
    );
    const isRecentlyConquered = countyRecentlyConquered || stateRecentlyConquered;
    const priorStacks = Math.max(
      county.recentConquestCount || 0,
      oldRealm?.recentConquestCount || 0
    );

    if (oldRealm) {
      oldRealm.countyIds = (oldRealm.countyIds || []).filter((id) => id !== county.id);
      oldRealm.lastConqueredYear = curYear;
      oldRealm.recentlyConqueredUntilYear = Math.max(oldRealm.recentlyConqueredUntilYear || 0, curYear + 10);
      oldRealm.recentConquestCount = (oldRealm.recentConquestCount || 0) + 1;
    }
    if (newRealm) {
      newRealm.countyIds = newRealm.countyIds || [];
      if (!newRealm.countyIds.includes(county.id)) newRealm.countyIds.push(county.id);
    }
    county.realmId = newRealmId;

    // Stamp conquest & apply War Exhaustion + Financial Pacification Penalty when conquering a recently conquered state/county
    county.lastConqueredYear = curYear;
    county.pacifiedUntilYear = curYear + 10;
    county.recentConquestCount = (county.recentConquestCount || 0) + 1;

    const countyBurgsList = (w.burgs || []).filter((b) => b.countyId === county.id);
    const countyPop = countyBurgsList.reduce((sum, b) => sum + (b.population || 1200), 0);
    const countyDev = county.development || 25;

    if (newRealm) {
      const baseExh = isRecentlyConquered
        ? 11 + Math.min(12, priorStacks * 3.5) + (stateRecentlyConquered ? 4 : 0)
        : 2.5;
      adjustRealmWarExhaustion(newRealm.id, baseExh, w);

      if (isRecentlyConquered) {
        const recencyYears = Math.min(yearsSinceCountyConquest, yearsSinceRealmConquest);
        const recencyMult = Number.isFinite(recencyYears) ? Math.max(0.65, 1.35 - recencyYears * 0.06) : 1.1;
        const targetRawPenalty = Math.min(
          260,
          Math.max(45, (countyPop / 220 + countyDev * 1.35 + priorStacks * 18) * recencyMult)
        );
        const paidPenalty = bookPacificationExpenseOnRealm(
          newRealm,
          newOwner,
          targetRawPenalty,
          `Garrison & pacification indemnity for recently conquered ${county.name}`,
          oldRealm?.name || county.name,
          w
        );
        newRealm.pacificationPenaltyUntilYear = Math.max(
          newRealm.pacificationPenaltyUntilYear || 0,
          curYear + 8
        );
        newRealm.pacificationPenaltyRate = Math.min(
          45,
          Math.round(((newRealm.pacificationPenaltyRate || 0) + Math.max(3, targetRawPenalty * 0.075)) * 10) / 10
        );

        if (!w.history) w.history = [];
        pushHistoricalEvent(w, {
          id: makeUniqueId(`hist_reconq_${county.id}_${curYear}`),
          year: curYear,
          title: `Pacification Strain: ${county.name}`,
          category: 'War & Conquest',
          description: `Annexing recently conquered ${county.name}${oldRealm ? ` from war-weary ${oldRealm.name}` : ''} strained ${newRealm.name} (+${Math.round(baseExh)}% War Exhaustion${paidPenalty > 0 ? `, -${Math.round(paidPenalty)}g Crown pacification outlay` : ''}, +8yr occupation burden).`,
          primaryActorId: newOwner.id,
          realmId: newRealm.id,
        });
      }
    }

    // Clear or reassign conquered county's duchy link so it never pushes any duchy above 3 counties
    if (county.tier !== 'Duchy') {
      const newRealmDuchies = (w.counties || []).filter((d) => {
        if (d.realmId !== newRealmId || d.id === county.id || (d.tier !== 'Duchy' && !d.name.includes('Duchy'))) {
          return false;
        }
        const dId = d.duchyId || `duchy_${d.id}`;
        const members = (w.counties || []).filter(
          (m) => m.realmId === newRealmId && (m.id === d.id || m.duchyId === dId)
        ).length;
        return members < 3;
      });
      if (newRealmDuchies.length > 0) {
        const countySeat = w.burgs?.find((b) => b.id === county.capitalBurgId);
        const nearestDuchy = newRealmDuchies.slice().sort((a, b) => {
          const sa = w.burgs?.find((bg) => bg.id === a.capitalBurgId);
          const sb = w.burgs?.find((bg) => bg.id === b.capitalBurgId);
          const da = Math.hypot((sa?.x || 0) - (countySeat?.x || 0), (sa?.y || 0) - (countySeat?.y || 0));
          const db = Math.hypot((sb?.x || 0) - (countySeat?.x || 0), (sb?.y || 0) - (countySeat?.y || 0));
          return da - db;
        })[0];
        nearestDuchy.duchyId = nearestDuchy.duchyId || `duchy_${nearestDuchy.id}`;
        county.duchyId = nearestDuchy.duchyId;
        county.duchyName = nearestDuchy.duchyName || nearestDuchy.name;
      } else {
        county.duchyId = undefined;
        county.duchyName = undefined;
      }
    }

    const prov = w.provinces?.find((p) => p.id === county.id);
    if (prov) {
      prov.realmId = newRealmId;
    }
    for (const cell of w.cells || []) {
      if (cell.countyId === county.id) {
        cell.realmId = newRealmId;
      }
    }

    // Migrate old realm capital if it belonged to this conquered county
    if (oldRealm) {
      const capBurg = w.burgs?.find((b) => b.id === oldRealm.capitalBurgId);
      if (capBurg && capBurg.countyId === county.id) {
        capBurg.isCapital = false;
        const remainingBurgs = (w.burgs || [])
          .filter((b) => b.countyId !== county.id && b.stateId === oldRealm.id)
          .sort((a, b) => (b.population || 0) - (a.population || 0));
        if (remainingBurgs.length > 0) {
          remainingBurgs[0].isCapital = true;
          oldRealm.capitalBurgId = remainingBurgs[0].id;
        }
      }
    }

    // Apply unrest & pacification window on conquered burgs
    for (const b of countyBurgsList) {
      b.lastConqueredYear = curYear;
      b.pacifiedUntilYear = curYear + 10;
      b.recentConquestCount = (b.recentConquestCount || 0) + 1;
      b.unrest = Math.min(100, Math.round((b.unrest || 0) + (isRecentlyConquered ? 26 : 12)));
      b.postWarRecoveryYears = Math.max(b.postWarRecoveryYears || 0, 4);
    }
  }

  // Transfer all sibling burgs and holdings in this county
  const siblingBurgIds = new Set<string>();
  for (const b of w.burgs || []) {
    if (b.countyId === county.id) {
      siblingBurgIds.add(b.id);
      b.ownerId = newOwner.id;
      b.rulerTitle = newOwner.title;
      if (newRealmId) b.stateId = newRealmId;
      b.isStarving = false;
      b.foodSecurity = 'SECURE';
    }
  }

  for (const h of w.holdings || []) {
    if (
      h.provinceId === county.id ||
      siblingBurgIds.has(h.id) ||
      Array.from(siblingBurgIds).some((bid) => h.id === `holding_${bid}` || h.id.endsWith(bid))
    ) {
      h.ownerId = newOwner.id;
      if (newRealmId && oldRealmId !== newRealmId) {
        h.lastConqueredYear = curYear;
        h.pacifiedUntilYear = curYear + 10;
        h.recentConquestCount = (h.recentConquestCount || 0) + 1;
      }
    }
  }

  w.territoryRevision = (w.territoryRevision || 0) + 1;
  w.burgRevision = (w.burgRevision || 0) + 1;

  autoEnfeoffExcessHoldings(newOwner, w);
  syncWorldBanners(w);
}

export function transferHoldingSovereignty(
  holdingId: string,
  newOwner: Character,
  w: WorldState,
  opts?: { allowCapitalTransfer?: boolean }
): void {
  const holding = w.holdings?.find((h) => h.id === holdingId);
  const matchingBurg = w.burgs?.find(
    (b) => b.id === holdingId || `holding_${b.id}` === holdingId || holdingId.endsWith(b.id)
  );
  const oldRealm = matchingBurg ? w.realms?.find((r) => r.id === matchingBurg.stateId) : undefined;
  const isForeignCapitalBurg = Boolean(
    matchingBurg &&
      oldRealm &&
      newOwner.realmId &&
      oldRealm.id !== newOwner.realmId &&
      (matchingBurg.isCapital ||
        matchingBurg.type === 'Capital Citadel' ||
        oldRealm.capitalBurgId === matchingBurg.id)
  );
  if (isForeignCapitalBurg && !opts?.allowCapitalTransfer) {
    // Refuse silent transfer of a sovereign capital burg
    return;
  }

  const targetCountyId = matchingBurg?.countyId || holding?.provinceId;
  if (targetCountyId && w.counties?.some((c) => c.id === targetCountyId)) {
    const countyHasProtectedCapital = Boolean(
      !opts?.allowCapitalTransfer &&
        oldRealm &&
        newOwner.realmId &&
        oldRealm.id !== newOwner.realmId &&
        (w.burgs || []).some(
          (b) =>
            b.countyId === targetCountyId &&
            b.stateId === oldRealm.id &&
            (b.isCapital || b.type === 'Capital Citadel' || oldRealm.capitalBurgId === b.id)
        )
    );
    if (!countyHasProtectedCapital) {
      transferCountySovereignty(targetCountyId, newOwner, w, opts);
    }
  }
  const curYear = w.currentYear || 1042;
  if (holding) {
    holding.ownerId = newOwner.id;
    holding.lastConqueredYear = holding.lastConqueredYear ?? curYear;
    holding.pacifiedUntilYear = holding.pacifiedUntilYear ?? curYear + 10;
  }
  if (matchingBurg) {
    const newRealm = newOwner.realmId ? w.realms?.find((r) => r.id === newOwner.realmId) : undefined;
    if (
      oldRealm &&
      newRealm &&
      oldRealm.id !== newRealm.id &&
      matchingBurg.cultureId &&
      newRealm.cultureId &&
      matchingBurg.cultureId !== newRealm.cultureId
    ) {
      matchingBurg.culturalGrievanceUnrest = Math.min(40, (matchingBurg.culturalGrievanceUnrest || 0) + 18);
      matchingBurg.unrest = Math.min(100, (matchingBurg.unrest || 0) + 12);
      matchingBurg.assimilationProgress = 0;
    }
    matchingBurg.ownerId = newOwner.id;
    matchingBurg.rulerTitle = newOwner.title;
    if (newOwner.realmId) matchingBurg.stateId = newOwner.realmId;
    matchingBurg.isStarving = false;
    matchingBurg.foodSecurity = 'SECURE';
    w.burgRevision = (w.burgRevision || 0) + 1;
  }
}

export function setRealmTruce(
  realmAId: string,
  realmBId: string,
  years: number,
  w: WorldState
): void {
  if (!realmAId || !realmBId || realmAId === realmBId) return;
  const untilYear = (w.currentYear || 1042) + Math.max(1, years);
  const ra = w.realms?.find((r) => r.id === realmAId);
  const rb = w.realms?.find((r) => r.id === realmBId);
  if (ra) {
    ra.truceUntilYearByRealm = ra.truceUntilYearByRealm || {};
    ra.truceUntilYearByRealm[realmBId] = Math.max(ra.truceUntilYearByRealm[realmBId] || 0, untilYear);
  }
  if (rb) {
    rb.truceUntilYearByRealm = rb.truceUntilYearByRealm || {};
    rb.truceUntilYearByRealm[realmAId] = Math.max(rb.truceUntilYearByRealm[realmAId] || 0, untilYear);
  }
}

export function isRealmKingdomOrHigher(realm: Realm | undefined, w: WorldState): boolean {
  if (!realm) return false;
  const sovereign = realm.rulerId ? w.characters?.find((c) => c.id === realm.rulerId && c.isAlive !== false) : undefined;
  if (getRealmSovereignRank(realm, sovereign?.gender).isRoyalOrHigher) return true;
  const countyCount = (w.counties || []).filter((c) => c.realmId === realm.id).length;
  const burgCount = (w.burgs || []).filter((b) => b.stateId === realm.id).length;
  return countyCount >= 4 || burgCount >= 5;
}

export function isEligibleMinorRealmForSubjugation(
  victorRealmId: string | undefined,
  loserRealmId: string | undefined,
  w: WorldState
): { eligible: boolean; victorCountyCount: number; loserCountyCount: number; loserBurgCount: number } {
  if (!victorRealmId || !loserRealmId || victorRealmId === loserRealmId) {
    return { eligible: false, victorCountyCount: 0, loserCountyCount: 0, loserBurgCount: 0 };
  }
  const victorRealm = w.realms?.find((r) => r.id === victorRealmId);
  const loserRealm = w.realms?.find((r) => r.id === loserRealmId);
  if (!victorRealm || !loserRealm) {
    return { eligible: false, victorCountyCount: 0, loserCountyCount: 0, loserBurgCount: 0 };
  }
  const victorCountyCount = (w.counties || []).filter((c) => c.realmId === victorRealmId).length;
  const loserCountyCount = (w.counties || []).filter((c) => c.realmId === loserRealmId).length;
  const loserBurgCount = (w.burgs || []).filter((b) => b.stateId === loserRealmId).length;
  const hasMinorFootprint =
    (loserCountyCount >= 1 && loserCountyCount <= 3) ||
    (loserCountyCount === 0 && loserBurgCount >= 1 && loserBurgCount <= 4);
  const eligible =
    hasMinorFootprint &&
    loserBurgCount >= 1 &&
    isRealmKingdomOrHigher(victorRealm, w) &&
    victorCountyCount > loserCountyCount;
  return { eligible, victorCountyCount, loserCountyCount, loserBurgCount };
}

export function subjugateDefeatedRealm(
  victorRealmId: string,
  loserRealmId: string,
  w: WorldState,
  opts?: { logHistory?: boolean; allowPlayerDeletion?: boolean }
): { success: boolean; summary: string; vassalTitle?: string; transferredCounties: number; transferredBurgs: number } {
  if (!victorRealmId || !loserRealmId || victorRealmId === loserRealmId) {
    return { success: false, summary: 'Invalid realms for feudal subjugation.', transferredCounties: 0, transferredBurgs: 0 };
  }
  if (loserRealmId === w.playerRealmId && !opts?.allowPlayerDeletion) {
    return { success: false, summary: 'Player realm cannot be dissolved automatically.', transferredCounties: 0, transferredBurgs: 0 };
  }
  const victorRealm = w.realms?.find((r) => r.id === victorRealmId);
  const loserRealm = w.realms?.find((r) => r.id === loserRealmId);
  if (!victorRealm || !loserRealm) {
    return { success: false, summary: 'Belligerent realm record missing.', transferredCounties: 0, transferredBurgs: 0 };
  }
  const victor = w.characters?.find((c) => c.id === victorRealm.rulerId && c.isAlive !== false);
  const loser = w.characters?.find((c) => c.id === loserRealm.rulerId && c.isAlive !== false);
  if (!victor) {
    return { success: false, summary: 'Victorious sovereign unavailable.', transferredCounties: 0, transferredBurgs: 0 };
  }

  const loserCounties = (w.counties || []).filter((c) => c.realmId === loserRealmId);
  const loserBurgs = (w.burgs || []).filter((b) => b.stateId === loserRealmId);
  const seatBurg =
    loserBurgs.find((b) => b.id === loserRealm.capitalBurgId) ||
    (loser ? loserBurgs.find((b) => b.ownerId === loser.id) : undefined) ||
    loserBurgs[0];
  const seatName = seatBurg?.name || stripRealmPrefix(loserRealm.name) || loser?.houseName || 'the Marches';
  const victorTier: TitleTier =
    victor.titleTier || getRealmSovereignRank(victorRealm, victor.gender).titleTier;
  const preferredSubTier: TitleTier = loserCounties.length >= 2 ? 'Duke' : 'Count';
  const vassalTier = getLowerTitleTier(victorTier, preferredSubTier);

  let vassalTitle = `Lord of ${seatName}`;
  if (loser) {
    loser.liegeId = victor.id;
    loser.realmId = victorRealmId;
    loser.loyalty = Math.max(32, Math.min(62, loser.loyalty ?? 45));
    if (vassalTier === 'Duke') {
      loser.role = 'Vassal Duke';
      loser.titleTier = 'Duke';
      loser.title = loser.gender === 'female' ? `Duchess of ${seatName}` : `Duke of ${seatName}`;
    } else {
      const subStyle = getSubordinateVassalStyle(
        victorRealm,
        victorTier,
        loser.gender || 'male',
        seatName,
        'county_fief'
      );
      loser.role = subStyle.role;
      loser.titleTier = subStyle.titleTier;
      loser.title = subStyle.title;
    }
    vassalTitle = loser.title || vassalTitle;
    if (seatBurg) {
      seatBurg.ownerId = loser.id;
      seatBurg.rulerTitle = loser.title;
    }
  }

  for (const ch of w.characters || []) {
    if (ch.id === loser?.id || ch.realmId !== loserRealmId) continue;
    ch.realmId = victorRealmId;
    if (!ch.liegeId || ch.liegeId === victor.id) {
      ch.liegeId = loser?.id || victor.id;
    }
  }

  let transferredCounties = 0;
  for (const ct of loserCounties) {
    ct.realmId = victorRealmId;
    if (!victorRealm.countyIds) victorRealm.countyIds = [];
    if (!victorRealm.countyIds.includes(ct.id)) victorRealm.countyIds.push(ct.id);
    if (loser) ct.rulerId = ct.rulerId || loser.id;
    ct.lastConqueredYear = w.currentYear || 1042;
    ct.pacifiedUntilYear = (w.currentYear || 1042) + 8;
    transferredCounties++;
  }
  for (const prov of w.provinces || []) {
    if (prov.realmId === loserRealmId) prov.realmId = victorRealmId;
  }
  for (const cell of w.cells || []) {
    if (cell.realmId === loserRealmId) cell.realmId = victorRealmId;
  }

  let transferredBurgs = 0;
  for (const bg of loserBurgs) {
    bg.stateId = victorRealmId;
    bg.isCapital = false;
    if (bg.type === 'Capital Citadel') bg.type = 'Border Fortress';
    bg.unrest = Math.min(100, Math.round((bg.unrest || 10) + 14));
    transferredBurgs++;
  }

  // Clear or re-home any realm references pointing at the dissolved minor realm
  for (const other of w.realms || []) {
    if (other.id === loserRealmId) continue;
    if (other.suzerainRealmId === loserRealmId) {
      other.suzerainRealmId = victorRealmId;
    }
    if (other.alliedRealmIds) other.alliedRealmIds = other.alliedRealmIds.filter((id) => id !== loserRealmId);
    if (other.enemyRealmIds) other.enemyRealmIds = other.enemyRealmIds.filter((id) => id !== loserRealmId);
    if (other.embargoedRealmIds) other.embargoedRealmIds = other.embargoedRealmIds.filter((id) => id !== loserRealmId);
  }
  if (w.realms) {
    w.realms = w.realms.filter((r) => r.id !== loserRealmId);
  }

  w.territoryRevision = (w.territoryRevision || 0) + 1;
  w.burgRevision = (w.burgRevision || 0) + 1;
  syncWorldBanners(w);

  const summary = `${loserRealm.name} swore fealty to ${victorRealm.name} as a vassal fief (${vassalTitle}), uniting ${transferredCounties || 1} ${transferredCounties === 1 ? 'county' : 'counties'} beneath ${victor.name}'s crown.`;
  if (opts?.logHistory) {
    if (!w.history) w.history = [];
    pushHistoricalEvent(w, {
      id: generateFeudalId('hist_subjugation'),
      year: w.currentYear || 1042,
      title: `Feudal Subjugation of ${loserRealm.name}`,
      category: 'War & Conquest',
      description: summary,
      primaryActorId: victor.id,
      secondaryActorId: loser?.id,
      realmId: victorRealmId,
    });
  }
  return { success: true, summary, vassalTitle, transferredCounties, transferredBurgs };
}

export function clearTributaryBondage(realm: Realm): void {
  realm.suzerainRealmId = undefined;
  realm.tributaryUntilYear = undefined;
  realm.tributaryRatePct = undefined;
  realm.tributeStartedYear = undefined;
  realm.tributaryBondageScore = undefined;
  realm.tributaryWarScoreAtSubjugation = undefined;
  realm.tributaryTyrannyPressure = undefined;
}

export function computeInitialTributaryBondage(
  warScore: number,
  suzerainTyranny: number,
  ratePct: number
): { bondageScore: number; anchoredWarScore: number; tyrannyPressure: number } {
  const anchoredWarScore = Math.max(15, Math.min(100, Math.round(Math.abs(warScore))));
  const clampedTyranny = Math.max(0, Math.min(100, suzerainTyranny));
  const rateStrain = Math.max(0, (ratePct - 0.18) * 65);
  // Crushing war score binds a state deeply; severe suzerain tyranny breeds immediate instability rather than compliance.
  const bondageScore = Math.max(
    22,
    Math.min(
      95,
      Math.round(28 + anchoredWarScore * 0.62 - Math.max(0, clampedTyranny - 30) * 0.28 - rateStrain * 0.2)
    )
  );
  const tyrannyPressure = Math.max(
    0,
    Math.min(100, Math.round(clampedTyranny * 0.45 + rateStrain * 0.5))
  );
  return { bondageScore, anchoredWarScore, tyrannyPressure };
}

export function establishTributaryTreaty(
  suzerainRealmId: string,
  tributaryRealmId: string,
  years: number,
  ratePct: number,
  w: WorldState,
  opts?: { logHistory?: boolean; warScore?: number }
): { success: boolean; summary: string } {
  if (!suzerainRealmId || !tributaryRealmId || suzerainRealmId === tributaryRealmId) {
    return { success: false, summary: 'Invalid realms for tributary treaty.' };
  }
  const suzerain = w.realms?.find((r) => r.id === suzerainRealmId);
  const tributary = w.realms?.find((r) => r.id === tributaryRealmId);
  if (!suzerain || !tributary) {
    return { success: false, summary: 'Tributary or suzerain realm missing.' };
  }
  const curYear = w.currentYear || 1042;
  const clampedRate = Math.max(0.10, Math.min(0.35, ratePct));
  const effectiveWarScore = opts?.warScore !== undefined
    ? Math.max(15, Math.min(100, Math.abs(opts.warScore)))
    : Math.max(25, Math.min(100, years * 6));
  const { bondageScore, anchoredWarScore, tyrannyPressure } = computeInitialTributaryBondage(
    effectiveWarScore,
    suzerain.tyranny || 0,
    clampedRate
  );

  tributary.suzerainRealmId = suzerainRealmId;
  tributary.tributeStartedYear = curYear;
  // No hardcoded expiry year — bondage lasts until war score leverage erodes or tyranny sparks defiance.
  tributary.tributaryUntilYear = undefined;
  tributary.tributaryRatePct = clampedRate;
  tributary.tributaryBondageScore = bondageScore;
  tributary.tributaryWarScoreAtSubjugation = anchoredWarScore;
  tributary.tributaryTyrannyPressure = tyrannyPressure;

  // Clear active hostilities/embargoes and lock a proportional post-war recovery truce (decoupled from bondage length)
  suzerain.enemyRealmIds = (suzerain.enemyRealmIds || []).filter((id) => id !== tributaryRealmId);
  tributary.enemyRealmIds = (tributary.enemyRealmIds || []).filter((id) => id !== suzerainRealmId);
  suzerain.embargoedRealmIds = (suzerain.embargoedRealmIds || []).filter((id) => id !== tributaryRealmId);
  tributary.embargoedRealmIds = (tributary.embargoedRealmIds || []).filter((id) => id !== suzerainRealmId);
  const truceRecoveryYears = Math.max(3, Math.min(8, Math.round(anchoredWarScore / 15)));
  setRealmTruce(suzerainRealmId, tributaryRealmId, truceRecoveryYears, w);

  suzerain.diplomaticRelations = suzerain.diplomaticRelations || {};
  tributary.diplomaticRelations = tributary.diplomaticRelations || {};
  suzerain.diplomaticRelations[tributaryRealmId] = Math.max(-15, suzerain.diplomaticRelations[tributaryRealmId] ?? -15);
  tributary.diplomaticRelations[suzerainRealmId] = Math.max(-25, tributary.diplomaticRelations[suzerainRealmId] ?? -25);

  const pctLabel = Math.round(clampedRate * 100);
  const summary = `${tributary.name} bound itself as a Tributary State of ${suzerain.name} (War Score ${anchoredWarScore}, Bondage Grip ${bondageScore}/100), remitting ${pctLabel}% of monthly Crown revenues until suzerain leverage erodes or tyranny breaks the compact.`;
  if (opts?.logHistory) {
    if (!w.history) w.history = [];
    pushHistoricalEvent(w, {
      id: generateFeudalId('hist_tributary'),
      year: curYear,
      title: `Tributary Accord: ${tributary.name} & ${suzerain.name}`,
      category: 'Diplomacy',
      description: summary,
      primaryActorId: suzerain.rulerId,
      secondaryActorId: tributary.rulerId,
      realmId: suzerainRealmId,
    });
  }
  return { success: true, summary };
}

export function decideAutomaticSubjugationOrTributary(
  victorRealmId: string | undefined,
  loserRealmId: string | undefined,
  war: { casusBelli?: string } | undefined,
  w: WorldState
): 'vassalize' | 'tributary' | 'none' {
  const elig = isEligibleMinorRealmForSubjugation(victorRealmId, loserRealmId, w);
  if (!elig.eligible || !victorRealmId || !loserRealmId) return 'none';

  const victorRealm = w.realms?.find((r) => r.id === victorRealmId);
  const loserRealm = w.realms?.find((r) => r.id === loserRealmId);
  if (!victorRealm || !loserRealm) return 'none';
  if (loserRealmId === w.playerRealmId) return 'tributary';

  const victorMonarch = victorRealm.rulerId ? w.characters?.find((c) => c.id === victorRealm.rulerId && c.isAlive !== false) : undefined;
  const cbText = String(war?.casusBelli || '');
  const sameReligion = Boolean(victorRealm.religion && loserRealm.religion && victorRealm.religion === loserRealm.religion);
  const sameCulture = Boolean(victorRealm.culture && loserRealm.culture && victorRealm.culture === loserRealm.culture);
  const highOverextension = (victorRealm.overextensionScore || 0) >= 42;
  const isAlreadyTributary = loserRealm.suzerainRealmId === victorRealmId;

  if (/Subjugation/i.test(cbText)) {
    return 'vassalize';
  }
  if (/Border Raid/i.test(cbText)) {
    return 'tributary';
  }
  if (isAlreadyTributary) {
    return 'vassalize';
  }
  if (highOverextension || (!sameReligion && !sameCulture)) {
    return 'tributary';
  }
  if (
    elig.loserCountyCount <= 2 &&
    (sameCulture || sameReligion) &&
    (victorMonarch?.aiArchetype === 'Warmonger Vanguard' ||
      victorMonarch?.aiArchetype === 'Gluttonous Usurper' ||
      victorMonarch?.aiArchetype === 'Hedonistic Tyrant' ||
      elig.victorCountyCount >= Math.max(5, elig.loserCountyCount * 2))
  ) {
    return 'vassalize';
  }
  return 'tributary';
}

export function snapshotBurgStateOwnership(w: WorldState): Map<string, { stateId: string; wasCapital: boolean }> {
  const snap = new Map<string, { stateId: string; wasCapital: boolean }>();
  for (const b of w.burgs || []) {
    snap.set(b.id, { stateId: b.stateId, wasCapital: Boolean(b.isCapital) });
  }
  return snap;
}

export function collectTransferredBurgs(
  w: WorldState,
  prevSnap: Map<string, { stateId: string; wasCapital: boolean }>,
  targetRealmId?: string,
  fallbackHoldingIds?: Iterable<string>
): Array<{ id: string; name: string; wasCapital: boolean; population: number }> {
  const found = new Map<string, { id: string; name: string; wasCapital: boolean; population: number }>();
  for (const b of w.burgs || []) {
    const prev = prevSnap.get(b.id);
    if (!prev) continue;
    if (prev.stateId !== b.stateId && (!targetRealmId || b.stateId === targetRealmId)) {
      found.set(b.id, {
        id: b.id,
        name: b.name,
        wasCapital: prev.wasCapital || b.type === 'Capital Citadel',
        population: b.population || 0,
      });
    }
  }
  if (fallbackHoldingIds) {
    for (const hid of fallbackHoldingIds) {
      const b = (w.burgs || []).find((bg) => bg.id === hid || `holding_${bg.id}` === hid || hid.endsWith(bg.id));
      if (b && !found.has(b.id)) {
        const prev = prevSnap.get(b.id);
        found.set(b.id, {
          id: b.id,
          name: b.name,
          wasCapital: Boolean(prev?.wasCapital || b.isCapital || b.type === 'Capital Citadel'),
          population: b.population || 0,
        });
      }
    }
  }
  return Array.from(found.values()).sort(
    (a, b) => Number(b.wasCapital) - Number(a.wasCapital) || b.population - a.population || a.name.localeCompare(b.name)
  );
}

export function formatTransferredSettlementsSummary(
  burgs: Array<{ id: string; name: string; wasCapital: boolean; population: number }>,
  verb = 'ceded'
): string {
  if (burgs.length === 0) return '';
  if (burgs.length === 1) return `${burgs[0].name} ${verb}`;
  if (burgs.length <= 4) {
    const names = burgs.map((b) => b.name);
    return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]} ${verb}`;
  }
  const lead = burgs[0].name;
  const rest = burgs.slice(1).map((b) => b.name);
  return `${lead} + ${rest.length} surrounding burgs (${rest.join(', ')}) ${verb}`;
}