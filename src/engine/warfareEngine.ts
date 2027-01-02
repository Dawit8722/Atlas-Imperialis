import { pushHistoricalEvent } from "./canonicalLedgerEngine";
import {
  WorldState,
  Character,
  Holding,
  Province,
  HistoricalEvent,
  Burg,
  MercenaryCompany,
} from '../types/world';
import { pickContextualDeathCause } from './deathAndJusticeEngine';
import { CRIME_BY_ID, createCrimeRecord } from './crimeCatalog';
import { applyWarDevastationToBurg } from './settlementDevelopmentEngine';
import { nextDeterministicId, worldRand } from './proceduralDepthCore';
import type { CommodityType } from '../types/economy';
import {
  UnitCategory,
  RegimentDefinition,
  Regiment,
  Army,
  BattleDuelResult,
  TacticalBattleReport,
  SiegeState,
  ActiveWar,
  SiegePhase,
  WarBattleRecord,
  RecentBattleMarker,
  ArmyConductPolicy,
  WarConductOutcomeTier,
} from '../types/warfare';
import {
  getCharacterV17Stat,
  killCharacter,
  generateUniqueId,
} from './v17GrandStrategyEngine';
import {
  recalculateFeudalDemesne,
  reconcileFeudalHierarchy,
  transferHoldingSovereignty,
  evaluateCapitalTransferEligibility,
  setRealmTruce,
  adjustRealmWarExhaustion,
  decideAutomaticSubjugationOrTributary,
  subjugateDefeatedRealm,
  establishTributaryTreaty,
  snapshotBurgStateOwnership,
  collectTransferredBurgs,
  formatTransferredSettlementsSummary,
} from './feudalEngine';
import { computeArmyMarchPath, reverseArmyWaypoints } from './armyPathfinding';
import {
  pickSmartBattleTactic,
  evaluateCommanderWarfareProfile,
  getActiveArmyCommander,
  resolveBattleRoundWithDice,
  resolvePostBattleCharacterEvolution,
} from './battleStrategy';
import { getPrestigeRank, getStatusTraitMechanics } from './characterStandingEngine';
import { globalModRegistry } from './modSystem/registryManager';
import { collectAllCharacterTraits, grantCharacterTrait } from './v17TraitDB';
import { recordCharacterMemory, maybeAwardEpithet } from './personalityEngine';
import { recordRealmJournalEntry, recordRealmBudgetExtra } from './economyEngine';
import { ReligionEngine } from './religion/religionEngine';
import { CultureEngine } from './culture/cultureEngine';
import {
  awardLifestyleDeed,
  getRealmEffectiveMasteries,
  hasActiveMastery,
} from './lifestyleEngine';
import {
  hasBurgTech,
  realmHasTech,
  leakGuildSecretOnConquest,
  handleSackBrainDrain,
} from './techEngine';
import { captureRelicOnSiege } from './religion/religionDynamicsEngine';
import { PRNG } from '../utils/proceduralNoise';
import { generateCultureAwareFirstName, generateCultureAwareHouseName } from './namingEngine';
import { registerDopplerWave } from './consequenceDensityEngine';
export function getActiveRegimentDefinitions(): Record<string, RegimentDefinition> {
  const reg = globalModRegistry.getRegistry<RegimentDefinition & { id: string }>('units');
  if (reg.size() === 0) return REGIMENT_DEFINITIONS;
  const out: Record<string, RegimentDefinition> = {};
  for (const item of reg.getAll()) {
    out[item.id] = item;
  }
  return out;
}

export function getActiveRegimentDefinition(category: string): RegimentDefinition {
  const reg = globalModRegistry.getRegistry<RegimentDefinition & { id: string }>('units');
  const modded = reg.size() > 0 ? reg.get(category) : undefined;
  return modded || REGIMENT_DEFINITIONS[category as UnitCategory] || REGIMENT_DEFINITIONS.Levy;
}

// ============================================================================
// 1. REGIMENT DEFINITIONS & UNIT COUNTERS
// ============================================================================

export const REGIMENT_DEFINITIONS: Record<UnitCategory, RegimentDefinition> = {
  Levy: {
    category: 'Levy',
    baseAttack: 4,
    baseDefense: 6,
    isCavalry: false,
    isRanged: false,
    isSiege: false,
    strongAgainst: [],
    vulnerableTo: ['Cavalry', 'Spear'],
    terrainAffinities: { Plains: 1.0, Mountains: 0.8 },
    defaultPlaceholder: '{realm} County Levy',
    description: 'Impressed serfs and levies armed with poleaxes, hunting bows, and wooden bucklers.',
    recruitmentCost: 0,
    recruitCostPer100: 0,
    upkeepGold: 0.5,
    upkeepGoldPer100: 0.5,
    siegeProgressPerMonth: 1,
  },
  Spear: {
    category: 'Spear',
    baseAttack: 8,
    baseDefense: 16,
    isCavalry: false,
    isRanged: false,
    isSiege: false,
    strongAgainst: ['Cavalry'],
    vulnerableTo: ['Ranged', 'Infantry'],
    terrainAffinities: { Mountains: 1.25, Plains: 0.95 },
    defaultPlaceholder: '{realm} Pike Phalanx',
    description: 'Disciplined formations of 12-foot ashen pikes designed to break armored cavalry charges.',
    recruitmentCost: 25,
    recruitCostPer100: 25,
    upkeepGold: 2.5,
    upkeepGoldPer100: 2.5,
    equipmentInputsPer100: { Timber: 2, Iron: 1 },
    siegeProgressPerMonth: 2,
  },
  Infantry: {
    category: 'Infantry',
    baseAttack: 14,
    baseDefense: 12,
    isCavalry: false,
    isRanged: false,
    isSiege: false,
    strongAgainst: ['Spear'],
    vulnerableTo: ['Cavalry', 'Ranged'],
    terrainAffinities: { Forest: 1.2, Mountains: 1.1 },
    defaultPlaceholder: '{realm} Men-at-Arms',
    description: 'Hardened veteran swordsmen and billmen equipped with chainmail hauberks and kite shields.',
    recruitmentCost: 40,
    recruitCostPer100: 40,
    upkeepGold: 3.5,
    upkeepGoldPer100: 3.5,
    equipmentInputsPer100: { Iron: 3, 'Tanned Leather': 2 },
    siegeProgressPerMonth: 3,
  },
  Ranged: {
    category: 'Ranged',
    baseAttack: 16,
    baseDefense: 5,
    isCavalry: false,
    isRanged: true,
    isSiege: false,
    strongAgainst: ['Infantry', 'Levy'],
    vulnerableTo: ['Cavalry'],
    terrainAffinities: { Forest: 1.15, Mountains: 1.25, Plains: 1.0 },
    defaultPlaceholder: '{realm} Marksmen',
    description: 'Deadeye archers providing lethal ranged volleys before melee lines clash.',
    recruitmentCost: 30,
    recruitCostPer100: 30,
    upkeepGold: 3.0,
    upkeepGoldPer100: 3.0,
    equipmentInputsPer100: { Timber: 2, 'Crossbow Bolts': 1 },
    siegeProgressPerMonth: 2,
  },
  Cavalry: {
    category: 'Cavalry',
    baseAttack: 22,
    baseDefense: 14,
    isCavalry: true,
    isRanged: false,
    isSiege: false,
    strongAgainst: ['Ranged', 'Infantry', 'Levy'],
    vulnerableTo: ['Spear'],
    terrainAffinities: { Plains: 1.4, Mountains: 0.6, Forest: 0.75 },
    defaultPlaceholder: '{realm} Heavy Lancers',
    description: 'Devastating shock lancers riding armored warhorses capable of shattering frontlines.',
    recruitmentCost: 75,
    recruitCostPer100: 75,
    upkeepGold: 7.5,
    upkeepGoldPer100: 7.5,
    equipmentInputsPer100: { Warhorses: 4, Iron: 4 },
    siegeProgressPerMonth: 1,
  },
  Siege: {
    category: 'Siege',
    baseAttack: 25,
    baseDefense: 2,
    isCavalry: false,
    isRanged: true,
    isSiege: true,
    strongAgainst: [],
    vulnerableTo: ['Cavalry', 'Infantry'],
    terrainAffinities: { Plains: 1.0 },
    defaultPlaceholder: '{realm} Siege Train',
    description: 'Colossal siege artillery hurling ashlar boulders to smash curtain ramparts and keeps.',
    recruitmentCost: 90,
    recruitCostPer100: 90,
    upkeepGold: 10.0,
    upkeepGoldPer100: 10.0,
    equipmentInputsPer100: { Timber: 6, Iron: 4, 'Rope & Cordage': 2 },
    siegeProgressPerMonth: 12,
  },
  CulturalSpecial: {
    category: 'CulturalSpecial',
    baseAttack: 20,
    baseDefense: 18,
    isCavalry: false,
    isRanged: false,
    isSiege: false,
    strongAgainst: ['Infantry', 'Cavalry'],
    vulnerableTo: ['Ranged'],
    terrainAffinities: { Forest: 1.25, Mountains: 1.25, Plains: 1.25 },
    defaultPlaceholder: '{realm} {culture} Vanguard',
    description: 'Elite household retainers sworn to defend the realm standard unto death.',
    recruitmentCost: 85,
    recruitCostPer100: 85,
    upkeepGold: 8.5,
    upkeepGoldPer100: 8.5,
    equipmentInputsPer100: { Iron: 4, Warhorses: 2 },
    siegeProgressPerMonth: 4,
  },
};

export function getUnitRecruitmentCost(category: UnitCategory, menCount: number): {
  goldCost: number;
  monthlyUpkeep: number;
  per100Gold: number;
  per100Upkeep: number;
} {
  const def = getActiveRegimentDefinition(category);
  const units = Math.max(1, menCount) / 100;
  return {
    goldCost: Math.round(def.recruitCostPer100 * units),
    monthlyUpkeep: Math.round(def.upkeepGoldPer100 * units * 10) / 10,
    per100Gold: def.recruitCostPer100,
    per100Upkeep: def.upkeepGoldPer100,
  };
}

export function recruitNonLevyTroops(
  rulerId: string,
  category: Exclude<UnitCategory, 'Levy'>,
  menCount: number,
  world: WorldState
): { success: boolean; message: string; goldSpent?: number } {
  const ruler = world.characters?.find((c) => c.id === rulerId && c.isAlive);
  if (!ruler) return { success: false, message: 'Ruler not found.' };

  const count = Math.max(100, Math.round(menCount / 100) * 100);
  const rawCost = getUnitRecruitmentCost(category, count);
  const discountPct = Math.max(0, Math.min(50, ruler.inspirationDiscountPct || 0));
  const finalGoldCost = Math.max(
    1,
    Math.round(rawCost.goldCost * (1 - discountPct / 100))
  );
  const realm = world.realms?.find((r) => r.rulerId === ruler.id || (ruler.role === 'Monarch' && r.id === ruler.realmId));
  const useCrownFisc = Boolean(realm);
  const treasury = Math.max(0, useCrownFisc ? (realm!.treasury ?? 0) : (ruler.treasury || 0));

  if (treasury < finalGoldCost) {
    return {
      success: false,
      message: `Insufficient ${useCrownFisc ? 'Crown Fisc' : 'treasury'}: raising ${count} ${category} costs ${finalGoldCost}g (${rawCost.per100Gold}g / 100 men), but ${useCrownFisc ? realm!.name : ruler.name} holds ${Math.round(treasury)}g.`,
    };
  }

  if (useCrownFisc && realm) {
    realm.treasury = Math.round((treasury - finalGoldCost) * 10) / 10;
    recordRealmBudgetExtra(realm, world, 'militaryCapex', finalGoldCost);
    recordRealmJournalEntry(realm, world, {
      statementScope: 'Investing',
      debitAccount: 'Standing Forces & Chartered Fleet',
      creditAccount: 'Crown Fisc Cash Vault',
      amount: finalGoldCost,
      memo: `Raised ${count} ${category} regiment`,
      counterparty: ruler.name,
    });
  } else {
    ruler.treasury = Math.round((treasury - finalGoldCost) * 10) / 10;
  }
  if (discountPct > 0) {
    ruler.inspirationDiscountPct = 0;
  }
  ruler.menAtArms = (ruler.menAtArms || 0) + count;

  // Also reinforce any active non-returning field army commanded/owned by this ruler (never garrisons)
  const activeArmy = (world.armies || []).find(
    (a) => !a.isReturning && !a.isGarrison && (a.attackerId === ruler.id || a.commanderId === ruler.id)
  );
  if (activeArmy) {
    activeArmy.strength += count;
    if (!activeArmy.regiments) activeArmy.regiments = [];
    const existingReg = activeArmy.regiments.find((r) => r.category === category);
    if (existingReg) {
      existingReg.count += count;
      existingReg.maxCount += count;
    } else {
      const def = getActiveRegimentDefinition(category);
      activeArmy.regiments.push({
        id: generateUniqueId('reg'),
        category,
        placeholderName: def.defaultPlaceholder.replace('{realm}', ruler.houseName || 'Royal').replace('{culture}', 'Elite'),
        count,
        maxCount: count,
        morale: 100,
        veterancy: 25,
      });
    }
  }

  return {
    success: true,
    goldSpent: finalGoldCost,
    message: `Raised ${count} ${category} for ${finalGoldCost}g${discountPct > 0 ? ` (-${discountPct}% Inspiration Charter)` : ''} (${rawCost.per100Gold}g per 100 men; +${rawCost.monthlyUpkeep}g/mo upkeep).`,
  };
}

export interface MercenaryCompanyDef {
  id: string;
  name: string;
  description: string;
  goldCost: number;
  troops: number;
  category: Exclude<UnitCategory, 'Levy'>;
  monthlyUpkeepNote: string;
  captainName: string;
  captainTrait: string;
  originCulture: string;
  specialtyTag: string;
  veterancy: number;
  reputation: number;
  baseBias: 'port' | 'mining' | 'metropolis' | 'steppe' | 'any';
}

export const MERCENARY_COMPANIES: readonly MercenaryCompanyDef[] = [
  {
    id: 'crossbow_company',
    name: 'Free Crossbow Guild',
    description: 'Professional pavise-shielded arbalestiers trained for prolonged sieges and river crossings.',
    goldCost: 110,
    troops: 150,
    category: 'Ranged',
    monthlyUpkeepNote: '~4.5g/mo pay',
    captainName: 'Captain Ugo of the Windlass',
    captainTrait: 'Patient',
    originCulture: 'Valorian',
    specialtyTag: 'Pavise Arbalestiers',
    veterancy: 52,
    reputation: 78,
    baseBias: 'port',
  },
  {
    id: 'condottieri',
    name: 'Armored Condottieri Banner',
    description: 'Contracted heavy men-at-arms and barded lancers paid in hard coin.',
    goldCost: 195,
    troops: 200,
    category: 'Cavalry',
    monthlyUpkeepNote: '~15g/mo pay',
    captainName: 'Condottiere Matteo Ironspurs',
    captainTrait: 'Greedy',
    originCulture: 'Valorian',
    specialtyTag: 'Heavy Shock Lancers',
    veterancy: 62,
    reputation: 68,
    baseBias: 'metropolis',
  },
  {
    id: 'siege_engineers',
    name: 'Master Siege Engineers',
    description: 'Hired trebuchet wrights, sappers, and bombardiers to crack stone fortresses.',
    goldCost: 160,
    troops: 100,
    category: 'Siege',
    monthlyUpkeepNote: '~10g/mo pay',
    captainName: 'Master Engineer Lorenzo Sappe',
    captainTrait: 'Diligent',
    originCulture: 'Imperial',
    specialtyTag: 'Counterweight Trebuchets',
    veterancy: 64,
    reputation: 82,
    baseBias: 'metropolis',
  },
  {
    id: 'merc_white_halberds',
    name: 'White Company of Halberds',
    description: 'Disciplined square of billmen and polearm pikemen immune to cavalry panic.',
    goldCost: 135,
    troops: 240,
    category: 'Spear',
    monthlyUpkeepNote: '~9g/mo pay',
    captainName: 'Ser Konrad the Steadfast',
    captainTrait: 'Brave',
    originCulture: 'Highland',
    specialtyTag: 'Anti-Cavalry Pike Square',
    veterancy: 58,
    reputation: 80,
    baseBias: 'any',
  },
  {
    id: 'merc_red_cloak',
    name: 'Red-Cloak Free Company',
    description: 'Aggressive storming footmen and greatsword shock squads famed for breach assaults.',
    goldCost: 150,
    troops: 220,
    category: 'Infantry',
    monthlyUpkeepNote: '~11g/mo pay',
    captainName: 'Captain Baldric Red-Cloak',
    captainTrait: 'Wrathful',
    originCulture: 'Highland',
    specialtyTag: 'Breach Assault Footmen',
    veterancy: 55,
    reputation: 64,
    baseBias: 'any',
  },
  {
    id: 'merc_black_lances',
    name: 'Black Lance Riders',
    description: 'Mercenary border-reivers and heavy skirmishing horse specialized in pursuits and raids.',
    goldCost: 175,
    troops: 180,
    category: 'Cavalry',
    monthlyUpkeepNote: '~12g/mo pay',
    captainName: 'Captain Roderic Black-Lance',
    captainTrait: 'Ambitious',
    originCulture: 'Eastern',
    specialtyTag: 'Border Shock Cavalry',
    veterancy: 60,
    reputation: 62,
    baseBias: 'steppe',
  },
  {
    id: 'merc_salt_wolves',
    name: 'Salt-Wolf Mariners',
    description: 'Amphibious sea-raiders and boarding marines hardened across northern straits and estuaries.',
    goldCost: 140,
    troops: 180,
    category: 'Infantry',
    monthlyUpkeepNote: '~10g/mo pay',
    captainName: 'Captain Bjorn Salt-Wolf',
    captainTrait: 'Deceitful',
    originCulture: 'Nordic',
    specialtyTag: 'Amphibious Marines',
    veterancy: 57,
    reputation: 58,
    baseBias: 'port',
  },
  {
    id: 'merc_steppe_windbows',
    name: 'Steppe Wind-Bow Outriders',
    description: 'Composite-bow horse archers hired from eastern pastures to harass marching columns.',
    goldCost: 125,
    troops: 170,
    category: 'Ranged',
    monthlyUpkeepNote: '~6.5g/mo pay',
    captainName: 'Noyan Subotai Quick-Bow',
    captainTrait: 'Gregarious',
    originCulture: 'Steppe',
    specialtyTag: 'Composite Horse Archers',
    veterancy: 61,
    reputation: 70,
    baseBias: 'steppe',
  },
  {
    id: 'merc_bronze_culverins',
    name: 'Bronze-Culverin Train',
    description: 'Cast-bronze field artillery and blackpowder petardiers reducing curtain walls in days.',
    goldCost: 210,
    troops: 120,
    category: 'Siege',
    monthlyUpkeepNote: '~13.5g/mo pay',
    captainName: 'Bombardier Vespero del Fuoco',
    captainTrait: 'Shrewd',
    originCulture: 'Valorian',
    specialtyTag: 'Blackpowder Siege Train',
    veterancy: 68,
    reputation: 76,
    baseBias: 'metropolis',
  },
  {
    id: 'merc_varangian_axe',
    name: 'Ironbound Varangian Brotherhood',
    description: 'Sworn axe-and-shield shock guard famed for holding royal standards to the last man.',
    goldCost: 235,
    troops: 180,
    category: 'CulturalSpecial',
    monthlyUpkeepNote: '~14g/mo pay',
    captainName: 'Captain Halvor Iron-Hand',
    captainTrait: 'Brave',
    originCulture: 'Nordic',
    specialtyTag: 'Elite Oathsworn Guard',
    veterancy: 74,
    reputation: 88,
    baseBias: 'metropolis',
  },
  {
    id: 'merc_gilded_lances',
    name: 'Gilded Lance Free-Lances',
    description: 'Household tournament knights and mounted sergeants fielding superior barded chargers.',
    goldCost: 185,
    troops: 160,
    category: 'Cavalry',
    monthlyUpkeepNote: '~12.5g/mo pay',
    captainName: 'Dame Isolde Golden-Spur',
    captainTrait: 'Just',
    originCulture: 'Imperial',
    specialtyTag: 'Tournament Heavy Horse',
    veterancy: 66,
    reputation: 84,
    baseBias: 'any',
  },
  {
    id: 'merc_ashcloak_sappers',
    name: 'Ash-Cloak Sappers & Miners',
    description: 'Veteran colliers turned siege tunnelers who undermine towers and breach barbicans.',
    goldCost: 145,
    troops: 130,
    category: 'Siege',
    monthlyUpkeepNote: '~8.5g/mo pay',
    captainName: 'Fore-Miner Balthazar Crag',
    captainTrait: 'Stubborn',
    originCulture: 'Highland',
    specialtyTag: 'Subterranean Mine Sappers',
    veterancy: 62,
    reputation: 74,
    baseBias: 'mining',
  },
];

const MERC_COLOR_ADJECTIVES = [
  'Crimson', 'Ashen', 'Gilded', 'Ironbound', 'Sable', 'Silver', 'Cobalt', 'Ochre', 'Brazen', 'Verdant', 'Scarlet', 'Ivory',
  'Storm', 'Amber', 'Obsidian', 'Copper', 'Russet', 'Pale',
];

const MERC_NO_TEMPLATE_NOUNS: Record<UnitCategory, readonly string[]> = {
  Ranged: ['Pavise Guild', 'Windlass Company', 'Arbalest Banner', 'Steel-Bow Free Lancers', 'Longshot Band', 'String & Quarrel'],
  Cavalry: ['Condottieri', 'Free Lances', 'Outrider Banner', 'Ironspurs', 'Barded Lancers', 'Border Reivers'],
  Siege: ['Siege Train', 'Sapper Guild', 'Bombardiers', 'Trebuchet Wrights', 'Collier Sappers', 'Petardier Band'],
  Spear: ['Halberd Company', 'Pike Square', 'Billmen Brotherhood', 'Standing Pikes', 'Phalanx Charter', 'Polearm Wardens'],
  Infantry: ['Free Company', 'Storming Foot', 'Red-Cloak Footmen', 'Shield-Breakers', 'Harbor Marines', 'Gate-Stormers'],
  CulturalSpecial: ['Oathsworn Guard', 'Varangian Brotherhood', 'Hearth-Axemen', 'Crown-Guard Band', 'Banner of Blades'],
  Levy: ['Free Militia', 'Charter Levy'],
};

const MERC_CAPTAIN_TRAITS = [
  'Patient', 'Greedy', 'Diligent', 'Brave', 'Wrathful', 'Ambitious', 'Deceitful',
  'Gregarious', 'Shrewd', 'Just', 'Stubborn', 'Cynical', 'Vengeful', 'Temperate',
];

export function ensureMercenaryCompaniesInitialized(w: WorldState): MercenaryCompany[] {
  if (!w.mercenaryCompanies) w.mercenaryCompanies = [];

  const burgs = w.burgs || [];
  const seed = w.settings?.seed || 'realmsmith';
  const rng = new PRNG(`merc_companies_${seed}`);

  const ports = burgs.filter(
    (b) => b.type === 'Trade Port' || b.type === 'Fishing Port' || b.tier === 'port'
  );
  const miningHubs = burgs.filter((b) => (b.mines || []).some((m) => !m.exhausted));
  const metropolises = burgs.filter(
    (b) => b.type === 'Royal Metropolis' || b.isCapital || b.type === 'Market Town'
  );
  const steppeTowns = burgs.filter(
    (b) =>
      b.culture?.toLowerCase().includes('steppe') ||
      b.culture?.toLowerCase().includes('nomad') ||
      b.type === 'Market Town' ||
      b.type === 'Border Fortress'
  );

  const pickBurgForBias = (bias: MercenaryCompanyDef['baseBias'], idx: number): Burg | undefined => {
    const pool =
      bias === 'port'
        ? ports
        : bias === 'mining'
        ? miningHubs
        : bias === 'metropolis'
        ? metropolises
        : bias === 'steppe'
        ? steppeTowns
        : metropolises;
    const activePool = pool.length > 0 ? pool : metropolises.length > 0 ? metropolises : burgs;
    if (activePool.length === 0) return undefined;
    const offset = Math.floor(rng.next() * activePool.length);
    return activePool[(idx + offset) % activePool.length];
  };

  const defById = new Map(MERCENARY_COMPANIES.map((m) => [m.id, m]));
  // Backfill metadata on any existing companies from earlier saves
  for (const existing of w.mercenaryCompanies) {
    const def = defById.get(existing.id);
    if (def) {
      if (!existing.description) existing.description = def.description;
      if (!existing.specialtyTag) existing.specialtyTag = def.specialtyTag;
      if (!existing.originCulture) existing.originCulture = def.originCulture;
      if (existing.veterancy === undefined) existing.veterancy = def.veterancy;
      if (existing.reputation === undefined) existing.reputation = def.reputation;
    }
  }

  const usedCompanyNames = new Set(w.mercenaryCompanies.map((m) => m.name.toLowerCase()));
  const usedCaptFirsts = new Set<string>();
  const usedCaptHouses = new Set<string>();
  const culturesPool = (w.cultures || []).map((c) => c.name).filter(Boolean);

  const existingIds = new Set(w.mercenaryCompanies.map((m) => m.id));
  MERCENARY_COMPANIES.forEach((def, idx) => {
    if (existingIds.has(def.id)) return;
    const homeBurg = pickBurgForBias(def.baseBias, idx);
    const homeBurgId = homeBurg?.id || 'burg_1';
    const cultureName =
      homeBurg?.culture ||
      (culturesPool.length > 0 ? culturesPool[(idx + Math.floor(rng.next() * culturesPool.length)) % culturesPool.length] : def.originCulture);

    const gender: 'male' | 'female' = rng.next() < 0.34 ? 'female' : 'male';
    const captFirst = generateCultureAwareFirstName(cultureName, gender, usedCaptFirsts, `${seed}_merc_f_${idx}`);
    const captHouse = generateCultureAwareHouseName(cultureName, usedCaptHouses, undefined, `${seed}_merc_h_${idx}`);
    usedCaptFirsts.add(captFirst.toLowerCase());
    usedCaptHouses.add(captHouse.toLowerCase());

    const rankTitles =
      def.category === 'Siege'
        ? gender === 'female'
          ? ['Master Engineer', 'Artillerist']
          : ['Master Engineer', 'Bombardier']
        : def.category === 'Cavalry'
        ? gender === 'female'
          ? ['Dame', 'Condottiera', 'Captain']
          : ['Condottiere', 'Ser', 'Captain']
        : gender === 'female'
        ? ['Captain', 'Dame', 'Commander']
        : ['Captain', 'Ser', 'Warden'];
    const rankTitle = rankTitles[Math.floor(rng.next() * rankTitles.length)];
    const captainName = `${rankTitle} ${captFirst} ${captHouse}`;
    const captainTrait = MERC_CAPTAIN_TRAITS[Math.floor(rng.next() * MERC_CAPTAIN_TRAITS.length)];

    const nounPool = MERC_NO_TEMPLATE_NOUNS[def.category] || MERC_NO_TEMPLATE_NOUNS.Infantry;
    let genName = '';
    for (let attempt = 0; attempt < 16; attempt++) {
      const adj = MERC_COLOR_ADJECTIVES[Math.floor(rng.next() * MERC_COLOR_ADJECTIVES.length)];
      const noun = nounPool[Math.floor(rng.next() * nounPool.length)];
      const styleRoll = rng.next();
      const cand =
        styleRoll < 0.45
          ? `${adj} ${noun}`
          : styleRoll < 0.78 && homeBurg?.name
          ? `${noun} of ${homeBurg.name}`
          : `${captHouse}'s ${noun}`;
      if (!usedCompanyNames.has(cand.toLowerCase())) {
        genName = cand;
        break;
      }
    }
    if (!genName) genName = `${def.name} of ${homeBurg?.name || captHouse}`;
    usedCompanyNames.add(genName.toLowerCase());

    const baseUpkeepMatch = def.monthlyUpkeepNote.match(/[\d.]+/);
    const baseUpkeep = baseUpkeepMatch ? Number(baseUpkeepMatch[0]) : 10;
    const strength = Math.max(80, Math.round((def.troops * (0.82 + rng.next() * 0.36)) / 10) * 10);
    const hiringFee = Math.max(75, Math.round((def.goldCost * (0.8 + rng.next() * 0.4)) / 5) * 5);
    const upkeepPerMonth = Number(Math.max(4, baseUpkeep * (0.8 + rng.next() * 0.4)).toFixed(1));
    const veterancy = Math.max(44, Math.min(86, Math.round(def.veterancy + (rng.next() - 0.5) * 16)));
    const reputation = Math.max(45, Math.min(92, Math.round(def.reputation + (rng.next() - 0.5) * 18)));

    w.mercenaryCompanies!.push({
      id: def.id,
      name: genName,
      captainName,
      captainTrait,
      regimentType: def.category,
      homeBurgId,
      strength,
      maxStrength: strength,
      upkeepPerMonth,
      hiringFee,
      unpaidMonths: 0,
      cultureId: homeBurg?.cultureId,
      originCulture: cultureName,
      specialtyTag: def.specialtyTag,
      description: def.description,
      veterancy,
      reputation,
    });
  });

  return w.mercenaryCompanies;
}

export function stepMercenaryCompaniesMonthly(w: WorldState, monthsDelta: number = 1): void {
  const companies = ensureMercenaryCompaniesInitialized(w);
  const delta = Math.max(1, monthsDelta);
  const burgs = w.burgs || [];
  const activeWarRealmSet = new Set<string>();
  for (const war of w.activeWars || []) {
    activeWarRealmSet.add(war.attackerRealmId);
    activeWarRealmSet.add(war.defenderRealmId);
    for (const a of war.alliedRealmIds || []) activeWarRealmSet.add(a);
  }

  for (const mc of companies) {
    // 0. Sync live combat headcount if deployed in an active regiment
    if (mc.contractedRealmId) {
      for (const a of w.armies || []) {
        if (a.isGarrison || a.realmId !== mc.contractedRealmId) continue;
        const mReg = (a.regiments || []).find((r) => r.placeholderName === mc.name);
        if (mReg && mReg.count >= 0 && mReg.count < mc.strength) {
          mc.strength = Math.max(0, Math.round(mReg.count));
        }
      }
    }

    // 1. Release expired contracts once war concludes cleanly
    if (mc.contractedRealmId && !mc.isMutinous && !activeWarRealmSet.has(mc.contractedRealmId)) {
      mc.contractedRealmId = undefined;
      mc.unpaidMonths = 0;
      mc.arrearsGold = 0;
    }

    // 2. Market-gated manpower reinforcement when anchored at homeBurgId (not mutinous)
    const isDeployed = Boolean(
      mc.contractedRealmId &&
      (w.armies || []).some(
        (a) => !a.isGarrison && a.realmId === mc.contractedRealmId &&
          (a.regiments || []).some((r) => r.placeholderName === mc.name)
      )
    );
    if (!mc.isMutinous && !isDeployed && mc.strength < mc.maxStrength) {
      const homeMkt = w.economy?.burgMarkets?.[mc.homeBurgId];
      const grainStock = homeMkt?.markets?.Grain?.stockpile || 0;
      const steelStock = homeMkt?.markets?.['Steel Arms & Armor']?.stockpile || 0;
      const boltStock = homeMkt?.markets?.['Crossbow Bolts']?.stockpile || 0;
      const neededMatStock = mc.regimentType === 'Ranged' ? boltStock : steelStock;
      if (homeMkt && grainStock >= 2 && neededMatStock >= 1) {
        const gain = Math.min(mc.maxStrength - mc.strength, 15 * delta);
        mc.strength += gain;
        homeMkt.markets.Grain.stockpile = Math.max(0, grainStock - 1);
        const matKey: CommodityType = mc.regimentType === 'Ranged' ? 'Crossbow Bolts' : 'Steel Arms & Armor';
        homeMkt.markets[matKey].stockpile = Math.max(0, homeMkt.markets[matKey].stockpile - 0.5);
      }
    }

    // 3. Clear mutinous burg seizures upon expiry or full ransom payout by affected realm
    if (mc.isMutinous && mc.seizedBurgId) {
      const seizedBurg = burgs.find((b) => b.id === mc.seizedBurgId);
      const ownerRealm = seizedBurg ? w.realms?.find((r) => r.id === seizedBurg.stateId) : undefined;
      const expired = mc.seizedUntilYear !== undefined && (w.currentYear || 1042) >= mc.seizedUntilYear;
      const ransomPayoff = mc.hiringFee + 80;
      const canRansom = Boolean(
        !expired &&
          ownerRealm &&
          (ownerRealm.treasury || 0) >= ransomPayoff + 90 &&
          (ownerRealm.budget?.lastReport?.netBalance ?? 0) >= -5
      );
      if (expired || canRansom) {
        if (canRansom && ownerRealm) {
          ownerRealm.treasury = Math.round(((ownerRealm.treasury || 0) - ransomPayoff) * 10) / 10;
          recordRealmBudgetExtra(ownerRealm, w, 'ransomsPaid', ransomPayoff);
          recordRealmJournalEntry(ownerRealm, w, {
            statementScope: 'Operating',
            debitAccount: 'Royal Ransoms Disbursed Expense',
            creditAccount: 'Crown Fisc Cash Vault',
            amount: ransomPayoff,
            memo: `Ransomed ${mc.name} out of mutinous occupation of ${seizedBurg?.name || 'a holding'}`,
            counterparty: mc.name,
          });
        }
        if (seizedBurg) seizedBurg.seizedByMercenaryId = undefined;
        mc.isMutinous = false;
        mc.seizedBurgId = undefined;
        mc.seizedUntilYear = undefined;
        mc.contractedRealmId = undefined;
        mc.unpaidMonths = 0;
        mc.arrearsGold = 0;
      }
      continue;
    }

    // 4. Contract wage-arrears escalation (Month 1 morale drop -> Month 2 lien -> Month 3 side-flip or town seizure)
    if (mc.contractedRealmId) {
      const employer = w.realms?.find((r) => r.id === mc.contractedRealmId);
      if (!employer) {
        mc.contractedRealmId = undefined;
        mc.unpaidMonths = 0;
        continue;
      }
      const isBankrupt = Boolean(employer.budget && employer.budget.bankruptcyUntilYear >= (w.currentYear || 1042));
      const inArrears =
        isBankrupt ||
        ((employer.treasury || 0) < mc.upkeepPerMonth && (employer.budget?.lastReport?.netBalance ?? 0) < -5);

      if (!inArrears) {
        mc.unpaidMonths = 0;
        mc.arrearsGold = 0;
        continue;
      }

      const prevUnpaid = mc.unpaidMonths || 0;
      mc.unpaidMonths = prevUnpaid + delta;
      mc.arrearsGold = Math.round(((mc.arrearsGold || 0) + mc.upkeepPerMonth * delta) * 10) / 10;

      // Sync morale penalty onto active army regiment
      const mercArmy = (w.armies || []).find(
        (a) =>
          !a.isReturning &&
          !a.isGarrison &&
          a.realmId === employer.id &&
          (a.mercenaryCompanyId === mc.id || a.regiments?.some((r) => r.placeholderName === mc.name || (typeof r.id === 'string' && r.id.startsWith('merc'))))
      );

      if (mc.unpaidMonths >= 1 && prevUnpaid < 1) {
        if (mercArmy?.regiments) {
          for (const reg of mercArmy.regiments) {
            if (reg.placeholderName === mc.name || (typeof reg.id === 'string' && reg.id.startsWith('merc'))) {
              reg.morale = Math.max(15, reg.morale - 15);
            }
          }
        }
      }

      if (mc.unpaidMonths >= 3) {
        // Check if an enemy in an active war with employer can bribe them to turn coats
        const activeEmployerWar = (w.activeWars || []).find(
          (war) => war.attackerRealmId === employer.id || war.defenderRealmId === employer.id
        );
        const enemyRealmId = activeEmployerWar
          ? activeEmployerWar.attackerRealmId === employer.id
            ? activeEmployerWar.defenderRealmId
            : activeEmployerWar.attackerRealmId
          : undefined;
        const enemyRealm = enemyRealmId ? w.realms?.find((r) => r.id === enemyRealmId) : undefined;
        const enemyEff = enemyRealm ? getRealmEffectiveMasteries(enemyRealm, w) : null;
        const bribeDiscount = enemyEff?.has('turncoat_paymaster') ? 0.75 : 1.0;
        const bribeCost = Math.round(mc.hiringFee * 0.9 * bribeDiscount);

        if (enemyRealm && (enemyRealm.treasury || 0) >= bribeCost + 60 && mercArmy) {
          enemyRealm.treasury = Math.round(((enemyRealm.treasury || 0) - bribeCost) * 10) / 10;
          recordRealmBudgetExtra(enemyRealm, w, 'militaryCapex', bribeCost);
          recordRealmJournalEntry(enemyRealm, w, {
            statementScope: 'Investing',
            debitAccount: 'Standing Forces & Chartered Fleet',
            creditAccount: 'Crown Fisc Cash Vault',
            amount: bribeCost,
            memo: `Bribed mutinous ${mc.name} to turn coats against ${employer.name}`,
            counterparty: mc.name,
          });
          mc.contractedRealmId = enemyRealm.id;
          mc.unpaidMonths = 0;
          mc.arrearsGold = 0;
          mercArmy.realmId = enemyRealm.id;
          mercArmy.color = enemyRealm.color;
          mercArmy.isDefender = activeEmployerWar?.defenderRealmId === enemyRealm.id;
          mercArmy.isMutinous = false;
          if (!w.history) w.history = [];
          pushHistoricalEvent(w, {
            id: generateUniqueId('hist_merc_flip'),
            year: w.currentYear || 1042,
            title: `Mercenary Treachery: ${mc.name} Turned Coats`,
            category: 'War & Conquest',
            description: `Starved of wages for three months by ${employer.name}, ${mc.captainName} and the ${mc.name} accepted ${bribeCost}g from ${enemyRealm.name} and wheeled their banners mid-campaign.`,
            realmId: enemyRealm.id,
          });
        } else {
          // Mutinous town occupation!
          const employerBurgs = burgs.filter(
            (b) => b.stateId === employer.id && !b.seizedByMercenaryId && !b.isCapital
          );
          const targetBurg =
            employerBurgs.sort((a, b) => (b.treasury || 0) - (a.treasury || 0))[0] ||
            burgs.find((b) => b.stateId === employer.id && !b.seizedByMercenaryId);
          if (targetBurg) {
            mc.isMutinous = true;
            mc.seizedBurgId = targetBurg.id;
            mc.seizedUntilYear = (w.currentYear || 1042) + 2;
            targetBurg.seizedByMercenaryId = mc.id;
            targetBurg.unrest = Math.min(100, (targetBurg.unrest || 0) + 25);
            if (mercArmy) mercArmy.isMutinous = true;
            if (!w.history) w.history = [];
            pushHistoricalEvent(w, {
              id: generateUniqueId('hist_merc_mutiny'),
              year: w.currentYear || 1042,
              title: `Mercenary Mutiny: ${mc.name} Seized ${targetBurg.name}`,
              category: 'Great Cataclysm',
              description: `After ${mc.unpaidMonths} months of unpaid arrears from ${employer.name}, ${mc.captainName} marched the ${mc.name} into ${targetBurg.name} and seized its municipal customs chest as surety.`,
              realmId: employer.id,
              rootCauseTag: 'mercenary_mutiny',
            });
          }
        }
      }
    }
  }
}

export function hireMercenaryCompany(
  rulerId: string,
  companyId: MercenaryCompanyDef['id'] | string,
  world: WorldState
): { success: boolean; message: string; goldSpent?: number } {
  const ruler = world.characters?.find((c) => c.id === rulerId && c.isAlive);
  if (!ruler) return { success: false, message: 'Ruler not found.' };

  const persistentList = ensureMercenaryCompaniesInitialized(world);
  const persistentCompany = persistentList.find((m) => m.id === companyId);
  const legacyDef = MERCENARY_COMPANIES.find((m) => m.id === companyId);

  const companyName = persistentCompany?.name || legacyDef?.name;
  const companyTroops = persistentCompany?.strength ?? legacyDef?.troops ?? 150;
  const companyCat = persistentCompany?.regimentType || legacyDef?.category || 'Infantry';
  const companyBaseCost = persistentCompany?.hiringFee || legacyDef?.goldCost || 140;
  const companyVet = persistentCompany?.veterancy ?? legacyDef?.veterancy ?? 50;
  if (!companyName) return { success: false, message: 'Mercenary company not found.' };
  if (companyTroops < 25) {
    return {
      success: false,
      message: `${companyName} is currently recuperating depleted ranks at ${world.burgs?.find((b) => b.id === persistentCompany?.homeBurgId)?.name || 'its muster camp'} (${companyTroops} men left).`,
    };
  }

  if (persistentCompany?.isMutinous) {
    const seizedName = world.burgs?.find((b) => b.id === persistentCompany.seizedBurgId)?.name || persistentCompany.seizedBurgId || 'a town';
    return {
      success: false,
      message: `${persistentCompany.name} is currently mutinous and holding ${seizedName} in arrears.`,
    };
  }
  if (persistentCompany?.contractedRealmId) {
    const empName = world.realms?.find((r) => r.id === persistentCompany.contractedRealmId)?.name || 'another realm';
    return {
      success: false,
      message: `${persistentCompany.name} is already under active contract to ${empName}.`,
    };
  }

  const realm = world.realms?.find((r) => r.rulerId === ruler.id || (ruler.role === 'Monarch' && r.id === ruler.realmId));
  if (persistentCompany?.isSacredOrder && realm) {
    if (persistentCompany.religionId && realm.religionId && persistentCompany.religionId !== realm.religionId) {
      return {
        success: false,
        message: `${persistentCompany.name} refuses contract from ${realm.name} — they only serve co-religionists.`,
      };
    }
  }
  const alreadyHiredThisYear = (world.history || []).some(
    (h) =>
      h.year === world.currentYear &&
      h.title === `Mercenaries Hired: ${companyName}` &&
      (h.primaryActorId === ruler.id || (realm && h.realmId === realm.id))
  );
  if (alreadyHiredThisYear) {
    return {
      success: false,
      message: `${companyName} is already under contract for Year ${world.currentYear} AC.`,
    };
  }

  const prestigeRank = getPrestigeRank(ruler.prestige);
  const fightingRivalFaithDef = Boolean(
    persistentCompany?.isSacredOrder &&
      realm &&
      (world.activeWars || []).some((war) => {
        if (war.defenderRealmId !== realm.id) return false;
        const foe = world.realms?.find((r) => r.id === war.attackerRealmId);
        return Boolean(foe && foe.religionId !== realm.religionId);
      })
  );
  const fightingRivalFaith = Boolean(
    persistentCompany?.isSacredOrder &&
      realm &&
      (world.activeWars || []).some((war) => {
        if (war.attackerRealmId !== realm.id && war.defenderRealmId !== realm.id) return false;
        const foeId = war.attackerRealmId === realm.id ? war.defenderRealmId : war.attackerRealmId;
        const foe = world.realms?.find((r) => r.id === foeId);
        return Boolean(foe && foe.religionId !== realm.religionId);
      })
  );
  const orderDiscountMult = fightingRivalFaithDef ? 0 : fightingRivalFaith ? 0.5 : 1.0;
  const effectiveCost = fightingRivalFaithDef
    ? 0
    : Math.max(
        35,
        Math.round(companyBaseCost * orderDiscountMult * (1 - prestigeRank.mercenaryDiscountPct / 100))
      );

  const useCrownFisc = Boolean(realm);
  const treasury = Math.max(0, useCrownFisc ? (realm!.treasury ?? 0) : (ruler.treasury || 0));

  if (treasury < effectiveCost) {
    return {
      success: false,
      message: `Insufficient ${useCrownFisc ? 'Crown Fisc' : 'treasury'}: chartering ${companyName} costs ${effectiveCost}g (Available: ${Math.round(treasury)}g).`,
    };
  }

  if (useCrownFisc && realm) {
    realm.treasury = Math.round((treasury - effectiveCost) * 10) / 10;
    recordRealmBudgetExtra(realm, world, 'militaryCapex', effectiveCost);
    recordRealmJournalEntry(realm, world, {
      statementScope: 'Investing',
      debitAccount: 'Standing Forces & Chartered Fleet',
      creditAccount: 'Crown Fisc Cash Vault',
      amount: effectiveCost,
      memo: `Mercenary charter: ${companyName} (+${companyTroops} ${companyCat})`,
      counterparty: companyName,
    });
  } else {
    ruler.treasury = Math.round((treasury - effectiveCost) * 10) / 10;
  }
  ruler.menAtArms = (ruler.menAtArms || 0) + companyTroops;

  if (persistentCompany && realm) {
    persistentCompany.contractedRealmId = realm.id;
    persistentCompany.unpaidMonths = 0;
    persistentCompany.arrearsGold = 0;
  }

  const activeArmy =
    (world.armies || []).find(
      (a) => !a.isReturning && !a.isGarrison && (a.attackerId === ruler.id || a.commanderId === ruler.id)
    ) ||
    (realm
      ? (world.armies || []).find((a) => !a.isReturning && !a.isGarrison && a.realmId === realm.id)
      : undefined);
  if (activeArmy) {
    activeArmy.strength += companyTroops;
    if (persistentCompany) activeArmy.mercenaryCompanyId = persistentCompany.id;
    activeArmy.isMercenary = true;
    if (!activeArmy.regiments) activeArmy.regiments = [];
    activeArmy.regiments.push({
      id: generateUniqueId('merc'),
      category: companyCat,
      placeholderName: companyName,
      count: companyTroops,
      maxCount: companyTroops,
      morale: 100,
      veterancy: companyVet,
    });
  }

  if (!world.history) world.history = [];
  pushHistoricalEvent(world, {
    id: generateUniqueId('hist_merc'),
    year: world.currentYear,
    title: `Mercenaries Hired: ${companyName}`,
    category: 'War & Conquest',
    description: `${ruler.name} contracted the ${companyName} (+${companyTroops} ${companyCat}) for ${effectiveCost}g${prestigeRank.mercenaryDiscountPct > 0 ? ` (${prestigeRank.rank} -${prestigeRank.mercenaryDiscountPct}%)` : ''}.`,
    primaryActorId: ruler.id,
    realmId: ruler.realmId,
  });

  return {
    success: true,
    goldSpent: effectiveCost,
    message: `Chartered ${companyName} (+${companyTroops} ${companyCat}) for ${effectiveCost}g${prestigeRank.mercenaryDiscountPct > 0 ? ` (-${prestigeRank.mercenaryDiscountPct}% ${prestigeRank.rank} discount)` : ''}!`,
  };
}

const CULTURE_UNIT_TITLES: Record<string, Partial<Record<UnitCategory, string>>> = {
  Nordic: {
    Levy: '{realm} Bondi Muster',
    Spear: '{realm} Shieldwall',
    Infantry: '{realm} Hirdmen',
    Ranged: '{realm} Fjord Hunters',
    Cavalry: '{realm} Jarl Riders',
    Siege: '{realm} Battering Engines',
    CulturalSpecial: '{realm} Huskarl Guard',
  },
  Imperial: {
    Levy: '{realm} Provincial Militia',
    Spear: '{realm} Imperial Pikemen',
    Infantry: '{realm} Legionaries',
    Ranged: '{realm} Arbalestiers',
    Cavalry: '{realm} Cataphracts',
    Siege: '{realm} Bombard Train',
    CulturalSpecial: '{realm} Palatine Guard',
  },
  Highland: {
    Levy: '{realm} Clan Levy',
    Spear: '{realm} Schiltron Pikemen',
    Infantry: '{realm} Claymore Footmen',
    Ranged: '{realm} Crag Longbowmen',
    Cavalry: '{realm} Border Reivers',
    Siege: '{realm} Sapper Corps',
    CulturalSpecial: '{realm} Galloglass Guard',
  },
  Eastern: {
    Levy: '{realm} Steppe Conscripts',
    Spear: '{realm} Bardiche Spearmen',
    Infantry: '{realm} Druzhina Footmen',
    Ranged: '{realm} Horse Archers',
    Cavalry: '{realm} Boyar Lancers',
    Siege: '{realm} Siege Engineers',
    CulturalSpecial: '{realm} Bogatyr Retinue',
  },
  Steppe: {
    Levy: '{realm} Herder Auxiliaries',
    Spear: '{realm} Camp Spearmen',
    Infantry: '{realm} Foot Raiders',
    Ranged: '{realm} Composite Bowmen',
    Cavalry: '{realm} Steppe Lancers',
    Siege: '{realm} Traction Trebuchets',
    CulturalSpecial: '{realm} Keshig Guard',
  },
  Maritime: {
    Levy: '{realm} Harbor Militia',
    Spear: '{realm} Dockside Pikemen',
    Infantry: '{realm} Marine Halberdiers',
    Ranged: '{realm} Pavise Crossbowmen',
    Cavalry: '{realm} Condottieri Horse',
    Siege: '{realm} Naval Bombards',
    CulturalSpecial: '{realm} Corsairs & Wardens',
  },
  Desert: {
    Levy: '{realm} Oasis Levy',
    Spear: '{realm} Garrison Spearmen',
    Infantry: '{realm} Ghazi Swordsmen',
    Ranged: '{realm} Skirmisher Archers',
    Cavalry: '{realm} Mamluk Lancers',
    Siege: '{realm} Manjaniq Battery',
    CulturalSpecial: '{realm} Royal Faris Guard',
  },
  Arcane: {
    Levy: '{realm} Covenant Levy',
    Spear: '{realm} Runic Halberdiers',
    Infantry: '{realm} Wardens-at-Arms',
    Ranged: '{realm} Silverbow Cohort',
    Cavalry: '{realm} Dawnblade Knights',
    Siege: '{realm} Stonebreaker Engines',
    CulturalSpecial: '{realm} Order Templar',
  },
};

export function resolveRegimentNameTemplate(
  template: string,
  originRealmName?: string,
  originCulture?: string,
  houseName?: string
): string {
  const cleanRealm = (originRealmName || 'Crownland')
    .replace(/^(Kingdom|Grand Duchy|Duchy|Principality|Republic|Empire|Crownlands) of\s+/i, '')
    .trim();
  const cleanCulture = (originCulture || 'Feudal').trim();
  const cleanHouse = (houseName || 'Royal').trim();

  return template
    .replace(/\{realm\}/g, cleanRealm)
    .replace(/\{culture\}/g, cleanCulture)
    .replace(/\{house\}/g, cleanHouse)
    .replace(/\s+/g, ' ')
    .trim();
}

export function getOriginRegimentName(
  category: UnitCategory,
  realmName?: string,
  culture?: string,
  houseName?: string
): string {
  const cultMap = culture ? CULTURE_UNIT_TITLES[culture] : undefined;
  const template =
    cultMap?.[category] ||
    getActiveRegimentDefinition(category)?.defaultPlaceholder ||
    '{realm} Regiment';
  return resolveRegimentNameTemplate(template, realmName, culture, houseName);
}

// ============================================================================
// 2. RECRUITMENT & CORPS COMPOSITION
// ============================================================================

export function buildArmyRegiments(
  commander: Character,
  totalManpower: number,
  world: WorldState,
  originRealmId?: string
): Regiment[] {
  const regiments: Regiment[] = [];
  const mStat = commander.baseMartial || 10;
  const traits = new Set([
    ...(commander.v17Traits || []),
    ...(commander.personalityTraits || []),
    ...(commander.commanderTraits || []),
    ...(commander.educationTrait ? [commander.educationTrait] : []),
  ]);
  const isCommanderAggressive = traits.has('Aggressive') || traits.has('Aggressive Attacker') || traits.has('Brave');
  const isCommanderDefensive = traits.has('Defensive') || traits.has('Unyielding Defender') || traits.has('Patient');

  const resolvedRealmId = originRealmId || commander.realmId;
  const originRealm =
    world.realms?.find((r) => r.id === resolvedRealmId) ||
    world.realms?.find((r) => r.id === commander.realmId);
  const originRealmName = originRealm?.name || `${commander.houseName || 'Crown'} Realm`;
  const originCulture = originRealm?.culture || 'Imperial';

  const authority = originRealm?.realmLaws?.authority || world.realmLaws?.authority;
  const authorityLevyMult =
    authority === 'Absolute' ? 1.12 : authority === 'High' ? 1.06 : authority === 'Autonomous' ? 0.88 : 0.96;
  const safeManpower = Math.max(40, Math.round(totalManpower * authorityLevyMult));
  let levyCount = Math.round(safeManpower * 0.44);
  const infantryCount = Math.round(safeManpower * 0.24);
  const spearCount = Math.round(safeManpower * 0.14);
  const rangedCount = Math.round(safeManpower * 0.10);
  const cavCount = Math.round(safeManpower * 0.05);
  const used = levyCount + infantryCount + spearCount + rangedCount + cavCount;
  const remainder = safeManpower - used;
  let specialCount = 0;
  if (safeManpower >= 200) {
    specialCount = Math.max(10, remainder);
  } else if (remainder !== 0) {
    levyCount = Math.max(10, levyCount + remainder);
  }

  const makeRegiment = (cat: UnitCategory, count: number): Regiment => ({
    id: generateUniqueId(`reg_${cat.toLowerCase()}`),
    category: cat,
    placeholderName: getOriginRegimentName(cat, originRealmName, originCulture, commander.houseName),
    originRealmId: originRealm?.id || resolvedRealmId,
    originRealmName,
    originCulture,
    count,
    maxCount: count,
    morale: 85 + (isCommanderDefensive ? 15 : 0),
    veterancy: Math.min(100, mStat * 4 + (isCommanderAggressive ? 10 : 0)),
  });

  if (levyCount > 0) regiments.push(makeRegiment('Levy', levyCount));
  if (infantryCount > 0) regiments.push(makeRegiment('Infantry', infantryCount));
  if (spearCount > 0) regiments.push(makeRegiment('Spear', spearCount));
  if (rangedCount > 0) regiments.push(makeRegiment('Ranged', rangedCount));
  if (cavCount > 0) regiments.push(makeRegiment('Cavalry', cavCount));
  if (specialCount > 0) regiments.push(makeRegiment('CulturalSpecial', specialCount));

  return regiments;
}

export function evaluateArmySupplyStatus(
  army: Army,
  world: WorldState,
  consumeTick: boolean = false
): { supplied: boolean; missingGoods: CommodityType[]; combatPowerMult: number; siegeProgressMult: number } {
  const nominalCmd = world.characters?.find((c) => c.id === army.commanderId || c.id === army.attackerId);
  const { effectiveCommander: commander } = getActiveArmyCommander(nominalCmd, army.realmId, world);
  const cmdProfile = evaluateCommanderWarfareProfile(commander, army, undefined, world);

  // Track cumulative equipment wear (Stewardship >= 14 reduces wear by 25%, Greedy raises wear by 15%)
  army.equipmentWearPct = Math.min(
    60,
    Math.round(((army.equipmentWearPct || 0) + (consumeTick ? 1.5 * cmdProfile.equipmentWearMult : 0)) * 10) / 10
  );

  if (!world.economy?.burgMarkets) {
    return { supplied: true, missingGoods: [], combatPowerMult: 1.0, siegeProgressMult: 1.0 };
  }

  const realmId = army.realmId || commander?.realmId;
  const supplyBurgs = (world.burgs || []).filter(
    (b) => (realmId && b.stateId === realmId) || (commander && b.ownerId === commander.id)
  );
  if (supplyBurgs.length === 0) {
    return { supplied: true, missingGoods: [], combatPowerMult: 1.0, siegeProgressMult: 1.0 };
  }

  const neededGoods = new Set<CommodityType>(['Grain']);
  const regs = army.regiments || [];
  if (regs.length === 0) {
    neededGoods.add('Steel Arms & Armor');
  } else {
    for (const reg of regs) {
      if ((reg.count || 0) <= 0) continue;
      if (reg.category === 'Infantry' || reg.category === 'Spear' || reg.category === 'CulturalSpecial') {
        neededGoods.add('Steel Arms & Armor');
        neededGoods.add('Tanned Leather');
      } else if (reg.category === 'Ranged') {
        neededGoods.add('Crossbow Bolts');
      } else if (reg.category === 'Cavalry') {
        neededGoods.add('Warhorses');
        neededGoods.add('Steel Arms & Armor');
      } else if (reg.category === 'Siege') {
        neededGoods.add('Blackpowder');
        neededGoods.add('Bronze & Brassware');
      }
    }
  }

  const supplyDrainFactor = Math.max(0.45, 1 - cmdProfile.supplyReductionPct / 100);
  const armyMen = (regs.reduce((s, r) => s + (r.count || 0), 0) || army.strength || 100);
    const menK = Math.max(0.1, armyMen / 1000);
    const missingGoods: CommodityType[] = [];
  for (const good of neededGoods) {
    let totalStock = 0;
    for (const b of supplyBurgs) {
      const m = world.economy.burgMarkets[b.id]?.markets?.[good];
      if (m) totalStock += m.stockpile || 0;
    }
    const minRequired = Math.max(0.5, menK * 1.2 * supplyDrainFactor);
    if (totalStock < minRequired) {
      missingGoods.push(good);
    } else if (consumeTick) {
      const donor = supplyBurgs.find((b) => (world.economy?.burgMarkets?.[b.id]?.markets?.[good]?.stockpile || 0) >= 0.2);
      const m = donor ? world.economy.burgMarkets[donor.id]?.markets?.[good] : undefined;
      if (m) m.stockpile = Math.max(0, Math.round((m.stockpile - Math.max(0.15, menK * 1.2) * supplyDrainFactor) * 10) / 10);
    }
  }

  const rawSupplied = missingGoods.length === 0;
  if (rawSupplied) {
    army.outOfSupplyMonths = 0;
  } else if (consumeTick) {
    army.outOfSupplyMonths = (army.outOfSupplyMonths || 0) + 1;
  }

  // Logistician / high-Stewardship grace period shields army until grace expires
  const effectiveSupplied = rawSupplied || (army.outOfSupplyMonths || 0) <= cmdProfile.outOfSupplyGraceMonths;
  return {
    supplied: effectiveSupplied,
    missingGoods,
    combatPowerMult: (effectiveSupplied ? 1.0 : 0.80) * (1 - Math.min(0.18, (army.equipmentWearPct || 0) / 333)),
    siegeProgressMult: (effectiveSupplied ? 1.0 : 0.65) * (1 - Math.min(0.18, (army.equipmentWearPct || 0) / 333)),
  };
}

// ============================================================================
// 3. TACTICAL FIELD BATTLES & COMMANDER DUELS
// ============================================================================

export function resolveTacticalFieldBattle(
  army: Army,
  targetHolding: Holding,
  defenderLeader: Character,
  world: WorldState
): TacticalBattleReport {
  const nominalAttacker =
    world.characters.find((c) => c.id === army.commanderId) ||
    world.characters.find((c) => c.id === army.attackerId);
  const { effectiveCommander: attackerCommander } = getActiveArmyCommander(
    nominalAttacker,
    army.realmId,
    world
  );
  const { effectiveCommander: rawEffectiveDefender } = getActiveArmyCommander(
    defenderLeader,
    defenderLeader?.realmId,
    world,
    attackerCommander?.id
  );
  const effectiveDefender =
    rawEffectiveDefender && attackerCommander && rawEffectiveDefender.id === attackerCommander.id
      ? undefined
      : rawEffectiveDefender;
  if (attackerCommander && army.commanderId !== attackerCommander.id) {
    army.commanderId = attackerCommander.id;
    army.commanderName = attackerCommander.name;
  }

  const activeWarForSelfCheck = (world.activeWars || []).find(
    (war) =>
      war.id === army.warId ||
      (war.attackerLeaderId === army.attackerId && war.defenderLeaderId === army.defenderId) ||
      (war.attackerLeaderId === army.defenderId && war.defenderLeaderId === army.attackerId)
  );
  const isSameCommandSelfFight =
    Boolean(army.attackerId && targetHolding.ownerId && army.attackerId === targetHolding.ownerId && !army.isDefender) ||
    Boolean(
      nominalAttacker?.id &&
        defenderLeader?.id &&
        nominalAttacker.id === defenderLeader.id &&
        (!activeWarForSelfCheck || activeWarForSelfCheck.attackerRealmId !== activeWarForSelfCheck.defenderRealmId)
    );

  const defProv = world.provinces?.find((p) => p.id === targetHolding.provinceId);
  const terrain = defProv?.terrain || 'Plains';

  if (isSameCommandSelfFight) {
    return {
      id: generateUniqueId('report_standdown'),
      year: world.currentYear,
      attackerWon: false,
      terrain,
      attackerCasualties: 0,
      defenderCasualties: 0,
      attackerRemainingStrength: Math.round(army.strength || 0),
      defenderRemainingStrength: targetHolding.baseLevy || 40,
      attackerTactic: army.tactic || 'Standard Line',
      defenderTactic: 'Shieldwall',
      narrativeSummary: `${attackerCommander?.name || 'The marching host'} stood down at ${targetHolding.name}, finding friendly banners already holding the gate.`,
    };
  }

  let attackerPower = 0;
  for (const reg of army.regiments || []) {
    const def = getActiveRegimentDefinition(reg.category);
    const terrainMod = def.terrainAffinities[terrain] || 1.0;
    const veterancyBonus = 1.0 + reg.veterancy / 200.0;
    const effectiveCount = reg.count * (reg.morale / 100.0);
    attackerPower += effectiveCount * def.baseAttack * terrainMod * veterancyBonus;
  }

  const totalAtkCount = (army.regiments || []).reduce((acc, r) => acc + r.count, 0) || Math.round(army.strength);
  if (attackerPower === 0) {
    attackerPower = totalAtkCount * 10;
  }

  const supplyStatus = evaluateArmySupplyStatus(army, world, true);
  attackerPower *= supplyStatus.combatPowerMult;

  const atkCmdPrestige = getPrestigeRank(attackerCommander?.prestige);
  const atkCmdStatus = getStatusTraitMechanics(attackerCommander?.statusTrait);
  attackerPower *= 1 + (atkCmdPrestige.levyMoraleBonusPct + atkCmdStatus.armyMoralePct) / 100;

  const matchingBurg = world.burgs?.find(
    (b) => b.id === targetHolding.id || `holding_${b.id}` === targetHolding.id 
  );
  const defLevy = Math.max(
    40,
    targetHolding.baseLevy || matchingBurg?.garrisonCount || Math.round((matchingBurg?.population || 2500) * 0.015)
  );
  let defenderPower = defLevy * 12;
  if (targetHolding.estateType === 'Castle') defenderPower *= 1.45;
  else if (targetHolding.estateType === 'City') defenderPower *= 1.15;

  const defCmdPrestige = getPrestigeRank(effectiveDefender?.prestige);
  const defCmdStatus = getStatusTraitMechanics(effectiveDefender?.statusTrait);
  defenderPower *= 1 + (defCmdPrestige.levyMoraleBonusPct + defCmdStatus.armyMoralePct) / 100;

  const atkRealm = world.realms.find((r) => r.id === (army.realmId || attackerCommander?.realmId));
  const defRealm = world.realms.find((r) => r.id === defenderLeader?.realmId);
  if (atkRealm?.budget && atkRealm.budget.bankruptcyUntilYear > world.currentYear) {
    attackerPower *= 0.75;
  }
  if (defRealm?.budget && defRealm.budget.bankruptcyUntilYear > world.currentYear) {
    defenderPower *= 0.75;
  }
  if ((atkRealm?.warExhaustion || 0) > 15) {
    attackerPower *= 1 - Math.min(0.25, ((atkRealm!.warExhaustion || 0) - 15) * 0.003);
  }
  if ((defRealm?.warExhaustion || 0) > 15) {
    defenderPower *= 1 - Math.min(0.25, ((defRealm!.warExhaustion || 0) - 15) * 0.003);
  }

  // Lifestyle Masteries & Military Technologies in tactical field combat
  const atkEff = atkRealm ? getRealmEffectiveMasteries(atkRealm, world) : null;
  const defEff = defRealm ? getRealmEffectiveMasteries(defRealm, world) : null;
  if (atkEff) {
    const drillBonus = 0.1 * atkEff.strength('field_drillmaster');
    const warlordBonus = 0.14 * atkEff.strength('sovereign_warlord');
    const ordnanceBonus = 0.08 * atkEff.strength('artillery_ordnance_master');
    const strategistBonus = 0.18 * atkEff.strength('immortal_strategist');
    attackerPower *= 1 + drillBonus + warlordBonus + ordnanceBonus + strategistBonus;
  } else if (hasActiveMastery(attackerCommander, 'field_drillmaster')) {
    attackerPower *= 1.1;
  }
  if (realmHasTech(atkRealm?.id, 'plate_and_windlass', world)) {
    attackerPower *= 1.14;
  }
  if (defEff) {
    const defDrill = 0.1 * defEff.strength('field_drillmaster');
    const bastionBonus = 0.2 * defEff.strength('iron_bastion_marshal');
    const marchBonus = 0.15 * defEff.strength('march_ward_commander');
    const strategistBonus = 0.18 * defEff.strength('immortal_strategist');
    defenderPower *= 1 + defDrill + bastionBonus + marchBonus + strategistBonus;
  }
  if (hasBurgTech(matchingBurg, 'trace_italienne_bastions')) {
    defenderPower *= 1.4;
  } else if (realmHasTech(defRealm?.id, 'plate_and_windlass', world)) {
    defenderPower *= 1.12;
  }

  const activeWar = (world.activeWars || []).find(
    (war) =>
      war.id === army.warId ||
      (war.attackerLeaderId === army.attackerId && war.defenderLeaderId === army.defenderId) ||
      (war.attackerLeaderId === army.defenderId && war.defenderLeaderId === army.attackerId)
  );
  const atkRealmId = atkRealm?.id || attackerCommander?.realmId;
  const defRealmId = defRealm?.id || defenderLeader?.realmId;
  const isCivilWar = Boolean(activeWar && activeWar.attackerRealmId === activeWar.defenderRealmId);
  const areSameTeam = Boolean(
    !isCivilWar &&
      activeWar &&
      atkRealmId &&
      defRealmId &&
      (([activeWar.attackerRealmId, ...(activeWar.attackerAlliedRealmIds || [])].includes(atkRealmId) &&
        [activeWar.attackerRealmId, ...(activeWar.attackerAlliedRealmIds || [])].includes(defRealmId)) ||
        ([activeWar.defenderRealmId, ...(activeWar.defenderAlliedRealmIds || [])].includes(atkRealmId) &&
          [activeWar.defenderRealmId, ...(activeWar.defenderAlliedRealmIds || [])].includes(defRealmId)))
  );
  const areAlliedRealms = Boolean(
    !isCivilWar &&
      atkRealmId &&
      defRealmId &&
      (atkRealmId === defRealmId ||
        areSameTeam ||
        (atkRealm?.alliedRealmIds || []).includes(defRealmId) ||
        (defRealm?.alliedRealmIds || []).includes(atkRealmId))
  );
  if (areAlliedRealms) {
    return {
      id: generateUniqueId('report_truce'),
      year: world.currentYear,
      attackerWon: false,
      terrain,
      attackerCasualties: 0,
      defenderCasualties: 0,
      attackerRemainingStrength: totalAtkCount,
      defenderRemainingStrength: defLevy,
      attackerTactic: army.tactic || 'Standard Line',
      defenderTactic: 'Shieldwall',
      narrativeSummary: `${attackerCommander?.name || 'The advancing host'} stood down at ${targetHolding.name} under standing treaties of alliance.`,
    };
  }
  const defPrevTactic = defRealmId ? activeWar?.lastTacticByRealm?.[defRealmId] : undefined;
  const atkPrevTactic = atkRealmId ? activeWar?.lastTacticByRealm?.[atkRealmId] : undefined;

  const attackerTactic =
    army.isPlayerControlled && army.tactic
      ? army.tactic
      : pickSmartBattleTactic(army, terrain, false, attackerCommander, defPrevTactic, defLevy);
  const defenderTactic =
    defRealm && world.appMode === 'game' && world.playerRealmId === defRealm.id && defRealm.preferredBattleTactic
      ? defRealm.preferredBattleTactic
      : pickSmartBattleTactic(undefined, terrain, true, effectiveDefender, atkPrevTactic, army.strength);
  army.tactic = attackerTactic;
  army.previousTactic = attackerTactic;

  const currentWaypoint = army.waypoints?.[Math.min((army.waypoints?.length || 1) - 1, Math.floor((army.progress || 0) * ((army.waypoints?.length || 1) - 1)))];

  const resolved = resolveBattleRoundWithDice({
    attackerArmy: army,
    attackerStrength: Math.max(40, Math.round(attackerPower / 10)),
    defenderStrength: Math.max(40, Math.round(defenderPower / 11)),
    attackerTactic,
    defenderTactic,
    terrain,
    attackerCommander,
    defenderCommander: effectiveDefender,
    world,
    roundNumber: (activeWar?.battlesFought || 0) + 1,
    waypointTerrainLabel: currentWaypoint?.terrainLabel,
    hasRiverCell: currentWaypoint?.terrainLabel === 'River Ford',
    isSiegeDefense: true,
  });

  const { attackerWon, roundReport, atkProfile } = resolved;
  const attackerCasualties = Math.min(totalAtkCount, resolved.atkCasualties);
  const defenderCasualties = Math.min(defLevy, resolved.defCasualties);
  const atkLossRatio = attackerCasualties / Math.max(1, totalAtkCount);
  const defLossRatio = defenderCasualties / Math.max(1, defLevy);

  for (const reg of army.regiments || []) {
    reg.count = Math.max(0, Math.round(reg.count * Math.max(0.15, 1.0 - atkLossRatio)));
    reg.morale = Math.max(10, Math.min(100, reg.morale + roundReport.attackerMoraleDelta));
  }
  army.strength = Math.max(20, totalAtkCount - attackerCasualties);

// A: defender blood must persist, or garrisons are immortal across relief battles.
if (defenderCasualties > 0) {
  const siegeHere = (world.activeSieges || []).find(
    (s) => s.holdingId === targetHolding.id || s.holdingId === `holding_${targetHolding.id}`
  );
  if (siegeHere) {
    siegeHere.garrisonCount = Math.max(0, siegeHere.garrisonCount - defenderCasualties);
  }
  if (targetHolding.baseLevy) {
    targetHolding.baseLevy = Math.max(20, targetHolding.baseLevy - defenderCasualties);
  }
  if (matchingBurg?.garrisonCount) {
    matchingBurg.garrisonCount = Math.max(20, matchingBurg.garrisonCount - defenderCasualties);
  }
}

  if (atkRealmId) {
    const atkBattleExh = 1.2 + atkLossRatio * 5.5 + (attackerWon ? 0 : 1.4);
    adjustRealmWarExhaustion(atkRealmId, atkBattleExh, world);
  }
  if (defRealmId) {
    const defBattleExh = 1.0 + defLossRatio * 5.0 + (attackerWon ? 1.5 : 0);
    adjustRealmWarExhaustion(defRealmId, defBattleExh, world);
  }

  // Personality Warping: Compassionate stress on forage, Sadistic plunder, Greedy skim
  let lootedOrSurrenderOutcome: string | undefined;
  let plunderedGold = 0;
  let plunderCivLosses = 0;
  if (attackerWon && matchingBurg) {
    if (atkProfile.triggersThreeDaysPlunder) {
      const requestedPlunder = Math.min(85, Math.round((matchingBurg.population || 800) * 0.012));
        const plunderVault = Math.max(0, matchingBurg.treasury || 0);
        plunderedGold = Math.min(requestedPlunder, plunderVault);
        matchingBurg.treasury = Math.round((plunderVault - plunderedGold) * 10) / 10;
        const plunderMkt = world.economy?.burgMarkets?.[matchingBurg.id];
        if (plunderMkt) plunderMkt.treasury = matchingBurg.treasury;
      plunderCivLosses = Math.round(requestedPlunder * 1.4);
        matchingBurg.population = Math.max(80, (matchingBurg.population || 500) - plunderCivLosses);
      lootedOrSurrenderOutcome = `Three Days of Plunder authorized (+${plunderedGold}g extracted)`;
      if (attackerCommander && (attackerCommander.battlesWon || 0) >= 3) {
        maybeAwardEpithet(attackerCommander, 'scourge', world);
      }
    } else if (atkProfile.sparesKeepOnSurrender) {
      lootedOrSurrenderOutcome = 'Garrison spared under chivalric quarter';
      if (attackerCommander && army.conductPolicy && army.conductPolicy !== 'Strict Quarter') {
        attackerCommander.stress = Math.min(300, (attackerCommander.stress || 0) + atkProfile.forageStressPenalty);
      }
    }
    if (plunderedGold > 0 && attackerCommander) {
      const skim = Math.round(plunderedGold * atkProfile.skimsReparationsPct);
      if (skim > 0) {
        attackerCommander.treasury = (attackerCommander.treasury || 0) + skim;
        plunderedGold -= skim;
        // Non-cash: commander's privy purse, not the Crown Fisc.
        if (atkRealm) {
          recordRealmJournalEntry(atkRealm, world, {
            statementScope: 'Financing',
            debitAccount: 'Sovereign Privy Purse',
            creditAccount: 'Paid-In Royal Privy Capital Equity',
            amount: skim,
            memo: `Commander skim of ${targetHolding.name} plunder (non-cash)`,
            counterparty: attackerCommander.name,
          });
        }
      }
      if (atkRealm?.treasury !== undefined && plunderedGold > 0) {
        atkRealm.treasury += plunderedGold;
        recordRealmBudgetExtra(atkRealm, world, 'plunderAndIndemnityIncome', plunderedGold);
        recordRealmJournalEntry(atkRealm, world, {
          statementScope: 'Operating',
          debitAccount: 'Crown Fisc Cash Vault',
          creditAccount: 'War Plunder & Requisitions Revenue',
          amount: plunderedGold,
          memo: `Plunder of ${targetHolding.name}`,
          counterparty: attackerCommander.name,
        });
      }
    }
  }

  const traitNotes = [
    ...resolvePostBattleCharacterEvolution({
      commander: attackerCommander,
      enemyRealmId: defRealmId,
      won: attackerWon,
      isDefending: false,
      ownLossRatio: atkLossRatio,
      enemyCasualties: defenderCasualties,
      terrainKey: roundReport.environment.terrainKey,
      battleName: targetHolding.name,
      world,
    }),
    ...resolvePostBattleCharacterEvolution({
      commander: effectiveDefender,
      enemyRealmId: atkRealmId,
      won: !attackerWon,
      isDefending: true,
      ownLossRatio: defLossRatio,
      enemyCasualties: attackerCasualties,
      terrainKey: roundReport.environment.terrainKey,
      battleName: targetHolding.name,
      world,
    }),
  ];

  if (attackerCommander) {
    awardLifestyleDeed(
      attackerCommander,
      'Martial',
      attackerWon ? `Field victory at ${targetHolding.name}` : `Commanded engagement at ${targetHolding.name}`,
      attackerWon ? 16 : 7,
      world,
      true
    );
  }
  if (effectiveDefender) {
    awardLifestyleDeed(
      effectiveDefender,
      'Martial',
      !attackerWon ? `Defended ${targetHolding.name} against siege host` : `Held line at ${targetHolding.name}`,
      !attackerWon ? 16 : 6,
      world,
      true
    );
  }

  const duel: BattleDuelResult | undefined = roundReport.duelReport
    ? {
        commanderWon: roundReport.duelReport.winnerSide === 'attacker',
        attackerProwess: roundReport.duelReport.attackerProwess,
        defenderProwess: roundReport.duelReport.defenderProwess,
        outcomeDescription: roundReport.duelReport.summary,
        fatalityOrInjury: roundReport.duelReport.outcome,
      }
    : undefined;

  const atkLabel = attackerCommander?.name || 'The Host';
  const defLabel = effectiveDefender?.name || 'the garrison';
  const rollContext = `Atk (${atkLabel}) vs Def (${defLabel}) · ${roundReport.shockRollSummary}`;

  const report: TacticalBattleReport = {
    id: generateUniqueId('report'),
    year: world.currentYear,
    attackerWon,
    terrain,
    attackerCasualties,
    defenderCasualties,
    attackerRemainingStrength: Math.max(0, totalAtkCount - attackerCasualties),
    defenderRemainingStrength: Math.max(0, defLevy - defenderCasualties),
    duelResult: duel,
    attackerTactic,
    defenderTactic,
    weatherCondition: roundReport.environment.weatherLabel,
    weatherType: roundReport.environment.weather,
    windDirection: roundReport.environment.wind,
    frontageCap: roundReport.environment.frontageCap,
    tacticalSummary: resolved.tacticalSummary,
    tacticalNarrative: roundReport.tacticalNarrative,
    turningPoint: roundReport.turningPointSummary,
    diceSwingPct: roundReport.shockMargin * 3,
    plunderedGold,
    retreatHazardNotes: roundReport.retreatHazards.length > 0 ? roundReport.retreatHazards : undefined,
    lootedOrSurrenderOutcome,
    roundReport,
    narrativeSummary: attackerWon
      ? `VICTORY AT ${targetHolding.name.toUpperCase()}: ${atkLabel} (${attackerTactic}) broke ${defLabel} (${defenderTactic}) across ${terrain}. ${roundReport.turningPointSummary || rollContext} Enemy lost ${defenderCasualties} men.${traitNotes.length > 0 ? ` ${traitNotes[0]}.` : ''}`
      : `DEFEAT AT ${targetHolding.name.toUpperCase()}: ${defLabel} (${defenderTactic}) repulsed ${atkLabel} (${attackerTactic}) across ${terrain}. ${roundReport.turningPointSummary || rollContext} Attackers lost ${attackerCasualties} men.${traitNotes.length > 0 ? ` ${traitNotes[0]}.` : ''}`,
  };
  army.lastBattleReport = report;

  const battleCivLosses = plunderCivLosses;
  if (!world.history) world.history = [];
  pushHistoricalEvent(world, {
    id: generateUniqueId('hist_battle'),
    year: world.currentYear,
    title: `Battle of ${targetHolding.name}: ${attackerWon ? 'Attacker Victory' : 'Defender Repulse'}`,
    category: 'War & Conquest',
    description: roundReport.tacticalNarrative
      ? `${report.narrativeSummary}\n\n${roundReport.tacticalNarrative}`
      : report.narrativeSummary,
    primaryActorId: attackerCommander?.id,
    secondaryActorId: effectiveDefender?.id,
    realmId: attackerCommander?.realmId,
    meta: {
      attackerLosses: attackerCasualties,
      defenderLosses: defenderCasualties,
      civilianLosses: battleCivLosses,
      totalCasualties: attackerCasualties + defenderCasualties + battleCivLosses,
    },
  });

  const battleX = matchingBurg?.x ?? defProv?.capitalX ?? army.targetX;
  const battleY = matchingBurg?.y ?? defProv?.capitalY ?? army.targetY;

  if (activeWar) {
    if (!activeWar.lastTacticByRealm) activeWar.lastTacticByRealm = {};
    if (atkRealmId) activeWar.lastTacticByRealm[atkRealmId] = attackerTactic;
    if (defRealmId) activeWar.lastTacticByRealm[defRealmId] = defenderTactic;
    activeWar.battlesFought += 1;
    const battleRec: WarBattleRecord = {
      id: report.id,
      year: world.currentYear,
      holdingName: targetHolding.name,
      x: battleX,
      y: battleY,
      terrain,
      weatherCondition: roundReport.environment.weatherLabel,
      weatherType: roundReport.environment.weather,
      windDirection: roundReport.environment.wind,
      frontageCap: roundReport.environment.frontageCap,
      attackerCommanderId: attackerCommander?.id,
      attackerCommanderName: attackerCommander?.name || 'Royal Vanguard',
      defenderCommanderId: effectiveDefender?.id,
      defenderCommanderName: effectiveDefender?.name || 'Garrison Commander',
      attackerWon,
      attackerTactic,
      defenderTactic,
      attackerCasualties,
      defenderCasualties,
      tacticalSummary: resolved.tacticalSummary,
      tacticalNarrative: roundReport.tacticalNarrative,
      turningPoint: roundReport.turningPointSummary,
      duelSummary: duel?.outcomeDescription,
      traitNotes: traitNotes.length > 0 ? traitNotes : undefined,
      roundReport,
    };
    activeWar.battleLog = [battleRec, ...(activeWar.battleLog || [])].slice(0, 120);

    const isDefenderArmy = army.isDefender === true || activeWar.defenderLeaderId === army.attackerId;
    const warAttackerWon = isDefenderArmy ? !attackerWon : attackerWon;
    const sideSign = warAttackerWon ? 1 : -1;

    if (duel?.fatalityOrInjury === 'Captured') {
      const loser = attackerWon ? effectiveDefender : attackerCommander;
      const loserIsMonarch = loser?.role === 'Monarch';
      if (loserIsMonarch) {
        activeWar.battleWarScore = sideSign * 100;
      } else {
        // D4: weight by blood spent, not by battle count. A 34-man sally must not
        // score like a 6,000-man rout. Range ~6..30 per engagement.
        const totalBlood = attackerCasualties + defenderCasualties;
        const magnitude = Math.max(6, Math.min(30, Math.round(6 + Math.sqrt(totalBlood) * 1.6)));
        activeWar.battleWarScore = Math.max(-85, Math.min(85, (activeWar.battleWarScore ?? 0) + sideSign * magnitude));      }
    } else {
      // B: weight by blood spent, not battle count (~6..30 per engagement).
const totalBlood = attackerCasualties + defenderCasualties;
const magnitude = Math.max(6, Math.min(30, Math.round(6 + Math.sqrt(totalBlood) * 1.6)));
activeWar.battleWarScore = Math.max(-85, Math.min(85, (activeWar.battleWarScore ?? 0) + sideSign * magnitude));
    }
    const warChronicleEv = world.history.find((ev) => ev.warRecord?.warId === activeWar.id);
    if (warChronicleEv?.warRecord) {
      warChronicleEv.warRecord.battlesFought = Math.max(
        warChronicleEv.warRecord.battlesFought,
        activeWar.battlesFought
      );
      warChronicleEv.warRecord.totalCasualties +=
        attackerCasualties + defenderCasualties + battleCivLosses;
      warChronicleEv.warRecord.chapters.push({
        id: generateUniqueId('wch'),
        year: world.currentYear,
        title: `Battle of ${targetHolding.name}: ${attackerWon ? 'Attacker Victory' : 'Defender Repulse'}`,
        summary: roundReport.tacticalNarrative
          ? `${report.narrativeSummary} — ${roundReport.turningPointSummary || ''}\n${roundReport.phase2Narrative || ''}`
          : report.narrativeSummary,
      });
    }
    recomputeWarScores(world);
  }

  if (battleX !== undefined && battleY !== undefined) {
    const marker: RecentBattleMarker = {
      id: report.id,
      warId: activeWar?.id || army.warId || '',
      x: battleX,
      y: battleY,
      holdingName: targetHolding.name,
      attackerRealmId: atkRealm?.id,
      defenderRealmId: defRealm?.id,
      attackerColor: atkRealm?.color || army.color,
      defenderColor: defRealm?.color,
      attackerCommanderName: attackerCommander?.name || 'Royal Vanguard',
      defenderCommanderName: effectiveDefender?.name || 'Garrison Commander',
      attackerWon,
      attackerCasualties,
      defenderCasualties,
      shockTierLabel: roundReport.shockTierLabel,
      duelSummary: duel?.outcomeDescription,
      winnerColor: (attackerWon ? atkRealm?.color : defRealm?.color) || army.color || '#f59e0b',
      ttlMonths: 3,
      year: world.currentYear,
    };
    world.recentBattles = [marker, ...(world.recentBattles || [])].slice(0, 12);
  }
  return report;
}

// ============================================
// 4. SIEGE ARTILLERY & PROVISIONS ENGINE
// ============================================

const FORTIFICATION_SLOT_IDS = [
  'bf_keep',
  'bf_walls',
  'cc_walls',
  'cc_palace',
  'rm_walls',
  'mt_walls',
  'tp_seawall',
  'as_walls',
  'fv_defense',
  'mh_watchtower',
] as const;

/**
 * Computes the effective castle/fortification tier (0 to 5) of a holding and its matching burg.
 * Uses actual built defensive building slots when available (accounting for dilapidation),
 * falling back to settlement type and holding development for uninitialized holdings.
 */
export function getCastleFortificationTier(holding?: Holding, burg?: Burg): number {
  let slotTier = 0;
  if (burg?.buildingSlots) {
    for (const slotId of FORTIFICATION_SLOT_IDS) {
      const st = burg.buildingSlots[slotId];
      if (!st || st.level <= 0) continue;
      const effectiveLevel = st.dilapidated ? Math.max(0, st.level - 1) : st.level;
      if (effectiveLevel > slotTier) {
        slotTier = effectiveLevel;
      }
    }
  }

  if (slotTier > 0) {
    return slotTier;
  }

  // Fallback when buildingSlots haven't been initialized yet
  if (burg?.type === 'Capital Citadel') {
    return (burg.developmentLevel || 0) >= 28 ? 4 : 3;
  }
  if (burg?.type === 'Border Fortress') {
    return (burg.developmentLevel || 0) >= 22 ? 3 : 2;
  }
  if (holding?.estateType === 'Castle') {
    const dev = holding.dev || burg?.developmentLevel || 15;
    if (dev >= 35) return 3;
    if (dev >= 18) return 2;
    return 1;
  }
  return 0;
}

/**
 * Returns true if the holding/burg is a Tier 2+ castle or fortified stronghold
 * capable of projecting a Zone of Control that forces invading armies to lay siege before passing.
 */
export function isBlockingTier2Castle(holding?: Holding, burg?: Burg): boolean {
  return isBlockingFortifiedSettlement(holding, burg).blocks;
}

/**
 * Evaluates whether a holding/burg blocks an invading army's advance:
 * - Any Tier 2+ Castle / Border Fortress / Capital Citadel
 * - Any walled settlement that is well defended and garrisoned (garrison >= 120)
 */
export function isBlockingFortifiedSettlement(
  holding?: Holding,
  burg?: Burg
): { blocks: boolean; tier: number; garrison: number; reason: string } {
  if (!holding) {
    return { blocks: false, tier: 0, garrison: 0, reason: '' };
  }

  const tier = getCastleFortificationTier(holding, burg);
  const garrison = Math.max(
    40,
    holding.baseLevy || 0,
    burg?.garrisonCount || 0,
    Math.round((burg?.population || 0) * 0.015)
  );

  const isCastleOrFortress =
    holding.estateType === 'Castle' ||
    burg?.type === 'Border Fortress' ||
    burg?.type === 'Capital Citadel';

  // 1. Any Tier 2+ Castle / Fortress / Citadel always blocks passage
  if (isCastleOrFortress && tier >= 2) {
    return {
      blocks: true,
      tier,
      garrison,
      reason: `Tier ${tier} Castle`,
    };
  }

  // 2. Check for intact walls / defensive works on any settlement
  const majorWallSlots = [
    'bf_keep',
    'bf_walls',
    'cc_walls',
    'cc_palace',
    'rm_walls',
    'mt_walls',
    'tp_seawall',
    'as_walls',
    'fv_defense',
    'mh_watchtower',
  ];
  let maxWallLevel = 0;
  if (burg?.buildingSlots) {
    for (const id of majorWallSlots) {
      const st = burg.buildingSlots[id];
      if (!st || st.level <= 0) continue;
      const eff = st.dilapidated ? Math.max(0, st.level - 1) : st.level;
      if (eff > maxWallLevel) maxWallLevel = eff;
    }
  }

  // Fallback for uninitialized walled cities/towns/sanctuaries
  const isInherentWalledCity =
    burg?.type === 'Royal Metropolis' ||
    burg?.type === 'Capital Citadel' ||
    burg?.type === 'Border Fortress' ||
    holding.estateType === 'City';
  const hasWalls = maxWallLevel >= 1 || isInherentWalledCity;

  // Tier 2+ walls always block; Tier 1 walls block if well defended & garrisoned (>= 120 men)
  if (hasWalls && (maxWallLevel >= 2 || garrison >= 120)) {
    const effTier = Math.max(1, tier, maxWallLevel);
    return {
      blocks: true,
      tier: effTier,
      garrison,
      reason: maxWallLevel >= 2 ? `Tier ${effTier} Walled Stronghold` : `Garrisoned Walled Settlement`,
    };
  }

  return { blocks: false, tier, garrison, reason: '' };
}

export const SIEGE_GARRISON_MIN_RATIO = 2.2;

/**
 * Computes the besieging force required to invest and pin
 * a fortified castle or walled garrisoned settlement.
 * Besiegers must always field at least 2.2x the garrison strength.
 */
export function computeRequiredSiegeForce(garrison: number, fortTier: number): number {
  const safeGarrison = Math.max(40, Math.round(garrison));
  const mult = Math.max(SIEGE_GARRISON_MIN_RATIO, SIEGE_GARRISON_MIN_RATIO + Math.max(0, fortTier - 1) * 0.2);
  return Math.ceil(safeGarrison * mult);
}

export class SiegeAndPeaceEngine {
  static startSiege(army: Army, holding: Holding, defenderLeader: Character, w: WorldState): SiegeState | null {
    if (!w.activeSieges) w.activeSieges = [];
    const existingSiege = w.activeSieges.find(
      (s) => s.holdingId === holding.id
    );
    if (existingSiege) {
      // D2: one investment per holding. Hand the lines to a decisively stronger
      // host rather than opening a second siege with its own garrison/provisions.
      const incumbent = (w.armies || []).find((a) => a.id === existingSiege.besiegerArmyId);
      if (
        !incumbent ||
        incumbent.isReturning ||
        (incumbent.strength || 0) <= 0 ||
        (army.strength || 0) > (incumbent.strength || 0) * 1.5
      ) {
        existingSiege.besiegerArmyId = army.id;
        existingSiege.attackerCommanderId = army.commanderId || army.attackerId || '';
      }
      return existingSiege;
    }

    const matchingBurg = w.burgs?.find(
      (b) => b.id === holding.id || `holding_${b.id}` === holding.id 
    );
    const castleTier = getCastleFortificationTier(holding, matchingBurg);
    const isCapitalSeat = Boolean(
      matchingBurg?.isCapital ||
        matchingBurg?.type === 'Capital Citadel' ||
        (matchingBurg && (w.realms || []).some((r) => r.capitalBurgId === matchingBurg.id))
    );
    const fortLevel = Math.max(
      castleTier,
      holding.estateType === 'Castle' ? 2 : holding.estateType === 'City' ? 2 : 1
    ) + (isCapitalSeat ? 2 : 0);
    const rawGarrisonSize = Math.max(
      40,
      holding.baseLevy || matchingBurg?.garrisonCount || Math.round((matchingBurg?.population || 2500) * 0.015)
    );
    const defRealm = matchingBurg ? w.realms?.find((r) => r.id === matchingBurg.stateId) : undefined;
    const defAuthority = defRealm?.realmLaws?.authority || w.realmLaws?.authority;
    const garrisonAuthMult =
      defAuthority === 'Absolute' ? 1.12 : defAuthority === 'High' ? 1.06 : defAuthority === 'Autonomous' ? 0.88 : 0.96;
    const garrisonSize = Math.max(
      40,
      Math.round((isCapitalSeat ? Math.round(rawGarrisonSize * 1.5) : rawGarrisonSize) * garrisonAuthMult)
    );
    const minBesiegerForce = Math.ceil(garrisonSize * SIEGE_GARRISON_MIN_RATIO);
    if ((army.strength || 0) < minBesiegerForce) {
      return null;
    }
    const baseProvisions = holding.estateType === 'Castle' || fortLevel >= 2 ? 8 + fortLevel * 2 : 6;
    const siege: SiegeState = {
      id: generateUniqueId('siege'),
      holdingId: holding.id,
      holdingName: holding.name,
      provinceId: holding.provinceId,
      besiegerArmyId: army.id,
      attackerCommanderId: army.commanderId || army.attackerId || '',
      defenderLeaderId: defenderLeader.id,
      fortLevel,
      garrisonCount: garrisonSize,
      maxGarrison: garrisonSize,
      provisionsMonths: baseProvisions + (isCapitalSeat ? 14 : 0),
      wallIntegrity: 100,
      monthsActive: 0,
      diseaseOutbreak: false,
      placeholderName: `Siege of ${holding.name}`,
      phase: 'ACTIVE',
    };

    w.activeSieges.push(siege);

    // Synchronize burg food status
    const burg = w.burgs?.find((b) => b.id === holding.id || `holding_${b.id}` === holding.id);
    if (burg) {
      burg.foodSecurity = 'RATIONED';
      burg.monthsOfFoodReserves = siege.provisionsMonths;
    }

    pushHistoricalEvent(w, {
      id: generateUniqueId('hist_siege_start'),
      year: w.currentYear,
      title: `Siege Laid: ${holding.name}`,
      category: 'War & Conquest',
      description: `The host has encircled ${holding.name}. Trenches and palisades erected as the investment begins.`,
      primaryActorId: siege.attackerCommanderId,
      secondaryActorId: defenderLeader.id,
      realmId: w.provinces?.find((p) => p.id === holding.provinceId)?.realmId
        ?? w.burgs?.find((b) => b.id === holding.id || `holding_${b.id}` === holding.id)?.stateId,
    });

    return siege;
  }

  static step(w: WorldState, monthsDelta: number = 1): void {
    if (!w.activeSieges) return;
    const delta = Math.max(1, monthsDelta);
    const blockadedBurgIds = new Set<string>();
    for (const war of w.activeWars || []) {
      for (const bid of war.blockadedBurgIds || []) blockadedBurgIds.add(bid);
    }

    for (let i = w.activeSieges.length - 1; i >= 0; i--) {
      const siege = w.activeSieges[i];
      if (!siege) continue;
      siege.monthsActive += delta;

      const besiegerArmy = (w.armies || []).find((a) => a.id === siege.besiegerArmyId);
      const holding = (w.holdings || []).find((h) => h.id === siege.holdingId);
      const burg = w.burgs?.find((b) => b.id === siege.holdingId || `holding_${b.id}` === siege.holdingId);
      const provisionDrain = burg && blockadedBurgIds.has(burg.id) ? delta * 2 : delta;
      siege.provisionsMonths = Math.max(0, siege.provisionsMonths - provisionDrain);

      if (!holding || !besiegerArmy) {
        if (burg) {
          burg.foodSecurity = 'SECURE';
          burg.isStarving = false;
        }
        w.activeSieges.splice(i, 1);
        continue;
      }

      // Minimum besieging force requirement: besiegers must maintain at least 2.2x the current garrison
      const minRequiredForce = Math.ceil(Math.max(40, siege.garrisonCount) * SIEGE_GARRISON_MIN_RATIO);
      if ((besiegerArmy.strength || 0) < minRequiredForce) {
        if (burg) {
          burg.foodSecurity = 'SECURE';
          burg.isStarving = false;
        }
        w.activeSieges.splice(i, 1);
        if (besiegerArmy.isSiegeDetachment) {
          besiegerArmy.isSiegeDetachment = false;
        }
        pushHistoricalEvent(w, {
          id: generateUniqueId('hist_siege_lifted'),
          year: w.currentYear,
          title: `Siege Lifted: ${holding.name}`,
          category: 'War & Conquest',
          description: `With besieging ranks depleted below the strength needed to invest ${holding.name} (${Math.round(besiegerArmy.strength || 0).toLocaleString()} troops against a garrison of ${Math.round(siege.garrisonCount).toLocaleString()}), the siege lines were abandoned.`,
          primaryActorId: siege.attackerCommanderId,
          secondaryActorId: siege.defenderLeaderId,
          realmId: w.provinces?.find((p) => p.id === holding.provinceId)?.realmId ?? burg?.stateId,
        });
        continue;
      }

      // Extended invading campaign logistics strain slows siege works by up to 40%
      const logisticsStrain = Math.max(0, Math.min(1, besiegerArmy.logisticsStrain || 0));
      const siegeEfficiency = 1.0 - logisticsStrain * 0.4;

      const defenderRealm = w.realms?.find(
        (r) =>
          r.id === burg?.stateId ||
          r.id === w.provinces?.find((p) => p.id === holding.provinceId)?.realmId
      );
      const charterDefPct = defenderRealm?.sovereigntyCharter?.defenseBonusPct || 0;
      const charterWallMult = charterDefPct > 0 ? 1 / (1 + charterDefPct / 100) : 1;

      // Wall bombardment & direct siege devastation on settlement development
      // Real Military Supply Check (-35% Siege Progress if Blackpowder/Bronze/Arms missing)
      const besiegerSupply = evaluateArmySupplyStatus(besiegerArmy, w, true);
      const siegeEngines = (besiegerArmy.regiments || []).filter((r) => r.category === 'Siege');
      const besiegerCmd = w.characters.find((c) => c.id === siege.attackerCommanderId || c.id === besiegerArmy.commanderId);
      const defenderCmd = w.characters.find((c) => c.id === siege.defenderLeaderId);
      const besiegerRealm = w.realms?.find((r) => r.id === (besiegerArmy.realmId || besiegerCmd?.realmId));
      const besiegerCult = CultureEngine.getCompiledCulture(
        w,
        besiegerCmd?.cultureId || besiegerRealm?.cultureId || besiegerRealm?.culture
      );
      const defenderCult = CultureEngine.getCompiledCulture(
        w,
        defenderCmd?.cultureId || burg?.cultureId || defenderRealm?.cultureId || defenderRealm?.culture
      );
      const defenderRel = ReligionEngine.getCompiledReligion(
        w,
        defenderCmd?.realmReligionId || burg?.religionId || defenderRealm?.religionId || defenderRealm?.religion
      );
      const cultSiegeAtkMult = 1 + (besiegerCult?.siegeAttackBonus || 0) / 100;
      const cultRelDefMult =
        1 / (1 + ((defenderCult?.siegeDefenseBonus || 0) + (defenderRel?.siegeDefenseBonus || 0)) / 100);
      const besiegerProfile = evaluateCommanderWarfareProfile(besiegerCmd, besiegerArmy, undefined, w);
      const atkRealmEff = besiegerRealm ? getRealmEffectiveMasteries(besiegerRealm, w) : null;
      const defRealmEff = defenderRealm ? getRealmEffectiveMasteries(defenderRealm, w) : null;
      const sapperMult =
        1 +
        (atkRealmEff ? 0.25 * atkRealmEff.strength('siege_sapper_captain') : 0) +
        (atkRealmEff ? 0.2 * atkRealmEff.strength('artillery_ordnance_master') : 0) +
        (atkRealmEff ? 0.15 * atkRealmEff.strength('turncoat_paymaster') : 0) +
        (atkRealmEff ? 0.2 * atkRealmEff.strength('sovereign_of_whispers') : 0);
      const hasTrebuchet = realmHasTech(besiegerRealm?.id, 'counterweight_trebuchet', w);
      const hasBombards = realmHasTech(besiegerRealm?.id, 'corved_bombards', w);
      const techAtkSiegeMult = (hasTrebuchet ? 1.28 : 1.0) * (hasBombards ? 1.45 : 1.0);
      const hasStarFort = hasBurgTech(burg, 'trace_italienne_bastions');
      const techDefSiegeMult =
        (hasStarFort ? 0.65 : 1.0) /
        (1 +
          (defRealmEff ? 0.2 * defRealmEff.strength('iron_bastion_marshal') : 0) +
          (defRealmEff ? 0.12 * defRealmEff.strength('march_ward_commander') : 0));

      const siegeSpeedMult = 1 + besiegerProfile.siegeSpeedBonus;
      const isCapitalSiege = Boolean(
        burg?.isCapital ||
          burg?.type === 'Capital Citadel' ||
          (defenderRealm && burg && defenderRealm.capitalBurgId === burg.id)
      );
      const capitalWallMult = isCapitalSiege ? (hasBombards ? 0.8 : 0.62) : 1.0;
      const wallDmg =
        (6 + siegeEngines.length * 9) *
        delta *
        siegeEfficiency *
        besiegerSupply.siegeProgressMult *
        charterWallMult *
        capitalWallMult *
        siegeSpeedMult *
        sapperMult *
        techAtkSiegeMult *
        techDefSiegeMult *
        cultSiegeAtkMult *
        cultRelDefMult;
      siege.wallIntegrity = Math.max(0, siege.wallIntegrity - wallDmg);
      if (hasBombards && siege.wallIntegrity <= 20 && burg) {
        burg.lastBombardBreachYear = w.currentYear;
      }
      if (burg) {
        applyWarDevastationToBurg(burg, 'siege_month', w);
        // Monthly foraging, countryside raiding & siege attrition cause civilian + garrison population losses
        applyWarConductAndPopulationCasualties({
          army: besiegerArmy,
          commander: besiegerCmd,
          defenderLeader: defenderCmd,
          burg,
          context: 'siege_month',
          militaryCasualties: Math.round(wallDmg * 1.4),
          w,
        });
      }

      // Starvation & Food Security (Patient commanders tighten blockade starvation by +25%)
      if (siege.provisionsMonths <= 0) {
        const prevGarrison = siege.garrisonCount;
        const starveRate = besiegerProfile.mastersFabianAndStarvation ? 0.80 : 0.85;
        siege.garrisonCount = Math.max(0, Math.round(siege.garrisonCount * starveRate));
        siege.phase = 'STARVING';
        if (burg) {
          burg.isStarving = true;
          burg.foodSecurity = 'FAMINE';
          burg.monthsOfFoodReserves = 0;
          // Starvation kills civilians inside the besieged walls in addition to the garrison
          const famineCivilianDeaths = Math.max(4, Math.round((burg.population || 500) * 0.006 * delta));
          deductSettlementPopulation(burg, famineCivilianDeaths, Math.max(0, prevGarrison - siege.garrisonCount));
        }
      } else {
        if (burg) {
          burg.monthsOfFoodReserves = siege.provisionsMonths;
        }
      }

      if (siege.wallIntegrity <= 15) {
        siege.phase = 'BREACHED';
        // D3: a breach must be assaultable even with full granaries, or capitals
        // (provisions up to ~36m, no chivalric surrender) stall into white peace.
        const garrisonRatio = siege.garrisonCount / Math.max(1, siege.maxGarrison);
        const forceRatio = (besiegerArmy.strength || 0) / Math.max(1, siege.garrisonCount);
        const stormChance = Math.min(
          0.55,
          0.10 + Math.min(0.25, Math.max(0, forceRatio - 2.2) * 0.04) + (1 - garrisonRatio) * 0.20
        );
        if (worldRand(w, 'siege_tick', siege.holdingId, `storm_${siege.monthsActive}`) < stormChance) {
          const originalStrength = Math.max(1, besiegerArmy.strength || 0);
          const stormAtkLoss = Math.round(siege.garrisonCount * (0.35 + garrisonRatio * 0.5));
          const lossFrac = Math.min(0.6, stormAtkLoss / originalStrength);
          besiegerArmy.strength = Math.max(20, originalStrength - stormAtkLoss);
          for (const reg of besiegerArmy.regiments || []) {
            reg.count = Math.max(0, Math.round(reg.count * (1 - lossFrac)));
            reg.morale = Math.max(15, reg.morale - 8);
          }
          siege.garrisonCount = 0;
          siege.phase = 'SURRENDERED';
          SiegeAndPeaceEngine.resolveSiegeFall(siege, holding, besiegerArmy, w, false);
          continue; // capitulation block below is the loop's last statement
        }
      }

      // Disease outbreak in camp lines
      if (siege.monthsActive >= 4 && worldRand(w, 'siege_tick', siege.holdingId, `disease_${siege.monthsActive}`) < 0.08) {
        siege.diseaseOutbreak = true;
        besiegerArmy.strength = Math.max(50, Math.round(besiegerArmy.strength * 0.90));
      for (const reg of besiegerArmy.regiments || []) {
        reg.count = Math.max(0, Math.round(reg.count * 0.90));
        reg.morale = Math.max(10, reg.morale - 6);
      }
      }

      // Chivalric Honorable Keep Surrender (sovereign capitals refuse easy early surrender)
      const chivalricSurrender =
        !isCapitalSiege &&
        !besiegerProfile.triggersThreeDaysPlunder &&
        besiegerProfile.chivalricSurrenderBonusPct > 0 &&
        (siege.wallIntegrity <= 38 || siege.provisionsMonths <= 0) &&
        worldRand(w, 'siege_tick', siege.holdingId, `chivalric_${siege.monthsActive}`) <
          besiegerProfile.chivalricSurrenderBonusPct / 100;

      // Capitulation condition
      if (chivalricSurrender || (siege.wallIntegrity <= 15 && siege.garrisonCount < siege.maxGarrison * 0.3) || siege.garrisonCount <= 25) {
        siege.phase = 'SURRENDERED';
        SiegeAndPeaceEngine.resolveSiegeFall(siege, holding, besiegerArmy, w, chivalricSurrender);
        // Do not splice here: signPeaceTreaty inside resolveSiegeFall already cleanly removed the siege!
      }
    }
  }

  static resolveSiegeFall(siege: SiegeState, holding: Holding, army: Army, w: WorldState, honorableSurrender = false): void {
    const nominalAttacker = w.characters.find((c) => c.id === siege.attackerCommanderId);
    const { effectiveCommander: attacker } = getActiveArmyCommander(nominalAttacker, army.realmId, w);
    const occupierRealmId = army.realmId || attacker?.realmId || w.realms.find((r) => r.rulerId === army.attackerId)?.id;
    const occupierRealmObj = occupierRealmId ? w.realms.find((r) => r.id === occupierRealmId) : undefined;
    const allySet = new Set(occupierRealmObj?.alliedRealmIds || []);
    const rawDefender = w.characters.find((c) => c.id === siege.defenderLeaderId);
    const defenderIsFriendly = Boolean(
      rawDefender &&
        occupierRealmId &&
        (rawDefender.realmId === occupierRealmId || allySet.has(rawDefender.realmId || ''))
    );
    const ownerChar = holding.ownerId ? w.characters.find((c) => c.id === holding.ownerId) : undefined;
    const holdingBurg = w.burgs?.find((b) => b.id === holding.id || `holding_${b.id}` === holding.id );
    const holdingRealm = holdingBurg ? w.realms.find((r) => r.id === holdingBurg.stateId) : undefined;
    const holdingRealmRuler = holdingRealm?.rulerId ? w.characters.find((c) => c.id === holdingRealm.rulerId) : undefined;
    const enemyWar = army.warId ? (w.activeWars || []).find((wr) => wr.id === army.warId) : undefined;
    const enemyWarLeaderId = enemyWar
      ? enemyWar.attackerRealmId === occupierRealmId || allySet.has(enemyWar.attackerRealmId || '')
        ? enemyWar.defenderLeaderId
        : enemyWar.attackerLeaderId
      : undefined;
    const enemyWarLeader = enemyWarLeaderId ? w.characters.find((c) => c.id === enemyWarLeaderId) : undefined;
    const defender = defenderIsFriendly
      ? [ownerChar, holdingRealmRuler, enemyWarLeader].find(
          (c) => c && c.realmId !== occupierRealmId && !allySet.has(c.realmId || '')
        ) || rawDefender
      : rawDefender || ownerChar || holdingRealmRuler;
    const atkProfile = evaluateCommanderWarfareProfile(attacker, army, undefined, w);

    const effectiveHonorable = honorableSurrender || (atkProfile.sparesKeepOnSurrender && !atkProfile.triggersThreeDaysPlunder);
    holding.dev = Math.max(5, (holding.dev || 25) - (effectiveHonorable ? 1 : atkProfile.triggersThreeDaysPlunder ? 6 : 4));
    holding.occupiedByRealmId = occupierRealmId;
    holding.occupiedSinceYear = w.currentYear;

    // Synchronize burg devastation, slot damage, army discipline conduct & civilian casualties on siege fall
    const matchingBurg = w.burgs?.find(
      (b) => b.id === holding.id || `holding_${b.id}` === holding.id 
    );
    let conductReport: WarConductResult | null = null;
    if (matchingBurg) {
      if (!effectiveHonorable) {
        applyWarDevastationToBurg(matchingBurg, 'siege_fall', w);
      }
      conductReport = applyWarConductAndPopulationCasualties({
        army,
        commander: attacker,
        defenderLeader: defender,
        burg: matchingBurg,
        context: 'siege_fall',
        militaryCasualties: Math.max(15, Math.round((siege.maxGarrison || 150) * (effectiveHonorable ? 0.15 : 0.45))),
        w,
      });
      matchingBurg.isStarving = false;
      matchingBurg.foodSecurity = 'SECURE';

      if (occupierRealmId) {
        leakGuildSecretOnConquest(matchingBurg, occupierRealmId, w);
        captureRelicOnSiege(w, matchingBurg.id, occupierRealmId);
      }
      if (!effectiveHonorable) {
        const adjIds = (w.tradeNetwork?.routes || [])
          .filter((rt) => rt.fromBurgId === matchingBurg.id || rt.toBurgId === matchingBurg.id)
          .map((rt) => (rt.fromBurgId === matchingBurg.id ? rt.toBurgId : rt.fromBurgId));
        handleSackBrainDrain(matchingBurg, w, adjIds);
      }
    }

    // V17.5 Religion & Culture Siege Fall Aftermath: Captive Labor & Wardship Discipline
    const atkRealm = w.realms?.find((r) => r.id === occupierRealmId);
    if (atkRealm && matchingBurg) {
      const atkCult = CultureEngine.getCompiledCulture(
        w,
        attacker?.cultureId || atkRealm.cultureId || atkRealm.culture
      );
      const atkRel = ReligionEngine.getCompiledReligion(
        w,
        atkRealm.religionId || atkRealm.religion
      );
      const atkLaws = ReligionEngine.resolveReligiousSocialLaws(
        w,
        atkRealm.religionId || atkRealm.religion,
        CultureEngine.toLawOverrides(atkCult)
      );
      const defRel = ReligionEngine.getCompiledReligion(
        w,
        matchingBurg.religionId || defender?.realmReligionId
      );
      const sameFaith = Boolean(
        (atkRel && defRel && atkRel.id === defRel.id) ||
          (atkRealm.religionId && matchingBurg.religionId === atkRealm.religionId)
      );
      const isBrutalSack =
        !effectiveHonorable &&
        (conductReport?.conductTier === 'Brutal Sack & Atrocities' || atkProfile.triggersThreeDaysPlunder);

      if (
        atkLaws.laborPolicy === 'bonded_labor' ||
        (atkLaws.laborPolicy === 'captive_tribute' && !sameFaith)
      ) {
        const rawCap = Math.round((matchingBurg.population || 500) * 0.08);
        const takenCaptives = Math.min(rawCap, Math.max(0, (matchingBurg.population || 500) - 80));
        if (takenCaptives > 0) {
          matchingBurg.population = Math.max(80, (matchingBurg.population || 500) - takenCaptives);
          const requestedCaptiveGold = Math.round(takenCaptives * 0.15);
            const captiveVault = Math.max(0, matchingBurg.treasury || 0);
            const captiveGold = Math.min(requestedCaptiveGold, captiveVault);
            matchingBurg.treasury = Math.round((captiveVault - captiveGold) * 10) / 10;
            const captiveMkt = w.economy?.burgMarkets?.[matchingBurg.id];
            if (captiveMkt) captiveMkt.treasury = matchingBurg.treasury;
          if (captiveGold > 0 && atkRealm.treasury !== undefined) {
            atkRealm.treasury += captiveGold;
            recordRealmBudgetExtra(atkRealm, w, 'plunderAndIndemnityIncome', captiveGold);
            recordRealmJournalEntry(atkRealm, w, {
              statementScope: 'Operating',
              debitAccount: 'Crown Fisc Cash Vault',
              creditAccount: 'War Plunder & Requisitions Revenue',
              amount: captiveGold,
              memo: `Captive tribute levies at fall of ${matchingBurg.name}`,
              counterparty: attacker?.name || 'Besieging Host',
            });
          }
          atkRealm.bondedLaborPool = (atkRealm.bondedLaborPool || 0) + takenCaptives;
        }
      } else if (atkLaws.laborPolicy === 'captive_tribute' && sameFaith && isBrutalSack) {
        atkRealm.unrestPenalty = (atkRealm.unrestPenalty || 0) + 12;
        if (attacker) attacker.piety = Math.max(0, (attacker.piety || 0) - 240);
      }

      if (isBrutalSack && atkRel?.tabooIds.includes('sanctuary_ward_breach')) {
        if (attacker) {
          attacker.piety = Math.max(0, (attacker.piety || 0) - 320);
          const vt = attacker.v17Traits || [];
          if (!vt.includes('Oathbreaker_of_Arms')) vt.push('Oathbreaker_of_Arms');
          attacker.v17Traits = vt;
        }
        pushHistoricalEvent(w, {
          id: generateUniqueId('hist_sanctuary_breach'),
          year: w.currentYear,
          title: `Sanctuary Breach at ${matchingBurg.name}`,
          category: 'Religious Schism',
          description: `At the fall of ${matchingBurg.name}, undisciplined levies breached the ${atkRel.sacredText}'s strict protections of wardship and sanctuary, prompting immediate ecclesiastical censure.`,
          primaryActorId: attacker?.id,
          realmId: atkRealm.id,
        });
      }
    }

    // Recalculate feudal demesne so occupied holdings lose tax & levy output for their owner
    recalculateFeudalDemesne(w);

    if (attacker) {
      attacker.prestige = (attacker.prestige || 100) + 120;
      // W1 FIX: resolvePostBattleCharacterEvolution already increments
      // battlesFought + battlesWon. The manual bump double-counted victories.
      resolvePostBattleCharacterEvolution({
        commander: attacker,
        enemyRealmId: defender?.realmId,
        won: true,
        isDefending: false,
        ownLossRatio: 0.12,
        enemyCasualties: siege.maxGarrison || 150,
        terrainKey: 'plains_steppe',
        battleName: holding.name,
        isSiege: true,
        world: w,
      });
      recordCharacterMemory(attacker, {
        year: w.currentYear,
        type: 'pride',
        label: effectiveHonorable ? `Accepted Surrender of ${holding.name}` : `Stormed ${holding.name}`,
        detail: effectiveHonorable
          ? `Accepted the honorable surrender of ${holding.name} after ${siege.monthsActive} months.`
          : `Stormed and carried the walls of ${holding.name} after ${siege.monthsActive} months of siege.`,
        otherCharacterId: defender?.id,
        otherCharacterName: defender?.name,
      });
      if ((attacker.siegesWon || 0) >= 3 || (attacker.battlesWon || 0) >= 3) {
        maybeAwardEpithet(attacker, 'siege_victor', w);
      }
      awardLifestyleDeed(attacker, 'Martial', `Captured ${holding.name} after ${siege.monthsActive} months of siege`, 22, w, true);
    }
    if (defender) {
      defender.stress = Math.min(300, (defender.stress || 0) + 60);
      if (attacker) {
        if (!defender.opinions) defender.opinions = {};
        const extraAnger =
          conductReport?.conductTier === 'Brutal Sack & Atrocities'
            ? 35
            : conductReport?.conductTier === 'Unchecked Pillaging'
            ? 18
            : 0;
        defender.opinions[attacker.id] = Math.max(-100, (defender.opinions[attacker.id] ?? 0) - (30 + extraAnger));
        recordCharacterMemory(defender, {
          year: w.currentYear,
          type: conductReport?.conductTier === 'Brutal Sack & Atrocities' ? 'vendetta' : 'trauma',
          label: `Lost ${holding.name}`,
          detail: `Lost ${holding.name} to ${attacker.name}'s siege (${conductReport?.conductTier || 'Occupied'}).`,
          otherCharacterId: attacker.id,
          otherCharacterName: attacker.name,
          opinionDelta: -(15 + Math.round(extraAnger * 0.6)),
        });
      }
    }

    const conductText = conductReport
      ? ` ${conductReport.summary}`
      : '';
    const siegeAtkLosses = Math.round((siege.maxGarrison || 120) * 0.12);
    const siegeDefLosses = siege.maxGarrison || 120;
    const siegeCivLosses = conductReport?.civilianCasualties || 0;
    const siegeFallTitle =
      conductReport?.conductTier === 'Brutal Sack & Atrocities'
        ? `Sacked & Ravaged: ${holding.name}`
        : conductReport?.conductTier === 'Unchecked Pillaging'
        ? `Pillaged: ${holding.name}`
        : `Occupied: ${holding.name}`;
    const siegeFallSummary = `After ${siege.monthsActive} months of circumvallation, counter-mines, and starved sorties, ${attacker?.name || 'the besieging host'} carried the breached ramparts of ${holding.name} against ${defender?.name || 'its steadfast defenders'} (${siegeAtkLosses} besiegers and ${siegeDefLosses} garrison defenders fallen).${conductText}`;

    const siegeFallEventId = generateUniqueId('hist_siege_fall');
    pushHistoricalEvent(w, {
      id: siegeFallEventId,
      year: w.currentYear,
      title: siegeFallTitle,
      category: 'War & Conquest',
      description: siegeFallSummary,
      primaryActorId: attacker?.id,
      secondaryActorId: defender?.id,
      // W4 FIX: was holding.provinceId (a province ID in a realmId field)
      realmId: occupierRealmId,
      meta: {
        attackerLosses: siegeAtkLosses,
        defenderLosses: siegeDefLosses,
        civilianLosses: siegeCivLosses,
        totalCasualties: siegeAtkLosses + siegeDefLosses + siegeCivLosses,
      },
    });
    if (matchingBurg) {
      registerDopplerWave(w, {
        sourceEventId: siegeFallEventId,
        waveType: 'war',
        tag: effectiveHonorable ? 'reputation' : 'coercion',
        sourceBurgId: matchingBurg.id,
        sourceRealmId: defender?.realmId || matchingBurg.stateId,
        intensity: effectiveHonorable ? 0.28 : 0.78,
        epicenterChannel: effectiveHonorable ? 'autonomy' : 'subsistence',
        nearChannel: 'dignity',
        midChannel: 'subsistence',
        tailChannel: 'autonomy',
        tailTag: 'reputation',
        label: `Fall of ${matchingBurg.name}`,
      });
    }
    // RECOMPUTE WAR SCORE DYNAMICALLY FROM ALL OCCUPIED HOLDINGS, PROVINCES & BATTLES
    const activeWar = (w.activeWars || []).find(
      (war) =>
        war.id === army.warId ||
        (war.attackerLeaderId === attacker?.id && war.defenderLeaderId === defender?.id) ||
        (war.attackerLeaderId === defender?.id && war.defenderLeaderId === attacker?.id)
    );
        // W3 FIX: siege falls were absent from the campaign record while their
    // casualties WERE counted by era clustering. Add casualties + dispatch.
    // battlesFought is deliberately NOT bumped — it counts pitched battles only.
    if (activeWar) {
      const warChronicleEv = w.history.find((ev) => ev.warRecord?.warId === activeWar.id);
      if (warChronicleEv?.warRecord) {
        warChronicleEv.warRecord.totalCasualties +=
          siegeAtkLosses + siegeDefLosses + siegeCivLosses;
        warChronicleEv.warRecord.chapters.push({
          id: generateUniqueId('wch'),
          year: w.currentYear,
          title: siegeFallTitle,
          summary: siegeFallSummary,
        });
      }
    }
    const siegeProv = w.provinces?.find((p) => p.id === holding.provinceId);
    const sx = matchingBurg?.x ?? siegeProv?.capitalX ?? army.targetX;
    const sy = matchingBurg?.y ?? siegeProv?.capitalY ?? army.targetY;
    if (sx !== undefined && sy !== undefined) {
      const siegeMarker: RecentBattleMarker = {
        id: generateUniqueId('marker_siege'),
        warId: activeWar?.id || army.warId || '',
        x: sx,
        y: sy,
        holdingName: holding.name,
        attackerRealmId: occupierRealmId,
        defenderRealmId: defender?.realmId,
        attackerColor: army.color,
        attackerCommanderName: attacker?.name || 'Besieger',
        defenderCommanderName: defender?.name || 'Garrison',
        attackerWon: true,
        attackerCasualties: Math.round((siege.maxGarrison || 120) * 0.12),
        defenderCasualties: siege.maxGarrison || 120,
        winnerColor: army.color || '#f59e0b',
        ttlMonths: 3,
        year: w.currentYear,
        isSiegeAssault: true,
      };
      w.recentBattles = [siegeMarker, ...(w.recentBattles || [])].slice(0, 12);
    }

    let warEnded = false;
    if (activeWar) {
      recomputeWarScores(w);

      // Decisive victory threshold (Peace treaty auto-enforced when combined War Score hits ±100%)
      if (activeWar.warScore >= 100 || activeWar.warScore <= -100) {
        const warAtkLeader = w.characters.find((c) => c.id === activeWar.attackerLeaderId);
        const warDefLeader = w.characters.find((c) => c.id === activeWar.defenderLeaderId);
        const trueVictor = activeWar.warScore >= 100 ? (warAtkLeader || attacker) : (warDefLeader || defender);
        const trueLoser = activeWar.warScore >= 100 ? (warDefLeader || defender) : (warAtkLeader || attacker);
        SiegeAndPeaceEngine.signPeaceTreaty(trueVictor, trueLoser, holding, w, activeWar);
        w.activeWars = w.activeWars?.filter((war) => war.id !== activeWar.id);
        warEnded = true;
      }
    } else {
      SiegeAndPeaceEngine.signPeaceTreaty(attacker, defender, holding, w);
      warEnded = true;
    }

    if (!warEnded) {
      // Clear this completed siege so the victorious army can press onward or return
      if (w.activeSieges) {
        w.activeSieges = w.activeSieges.filter(
          (s) => s.id !== siege.id && s.holdingId !== siege.holdingId
        );
      }
      // Resume original deferred destination if this army was halted by a blocking Tier 2+ castle
      const deferredHolding = army.deferredTargetHoldingId
        ? w.holdings?.find(
            (h) =>
              h.id === army.deferredTargetHoldingId &&
              h.id !== holding.id &&
              h.ownerId !== attacker?.id &&
              h.occupiedByRealmId !== occupierRealmId
          )
        : undefined;

      const nextTarget =
        deferredHolding ||
        (activeWar?.targetHoldingIds || [])
          .map((hid) =>
            w.holdings?.find(
              (h) =>
                h.id === hid &&
                h.ownerId !== attacker?.id &&
                h.occupiedByRealmId !== occupierRealmId
            )
          )
          .find(Boolean) ||
        (defender
          ? (w.holdings || []).find(
              (h) =>
                h.ownerId === defender.id &&
                h.id !== holding.id &&
                h.occupiedByRealmId !== occupierRealmId
            )
          : undefined);
      const nextProv = nextTarget
        ? w.provinces?.find((p) => p.id === nextTarget.provinceId)
        : undefined;
      const nextBurg = nextTarget
        ? w.burgs?.find((b) => `holding_${b.id}` === nextTarget.id || b.id === nextTarget.id)
        : undefined;

      // Clear deferred target state now that the blocking castle has fallen
      army.deferredTargetHoldingId = undefined;
      army.deferredTargetX = undefined;
      army.deferredTargetY = undefined;
      army.interceptedByCastleName = undefined;

      if (nextTarget && (nextBurg || nextProv)) {
        const nextX = nextBurg?.x ?? nextProv!.capitalX;
        const nextY = nextBurg?.y ?? nextProv!.capitalY;
        const path = computeArmyMarchPath(army.targetX, army.targetY, nextX, nextY, w);
        army.startX = army.targetX;
        army.startY = army.targetY;
        army.targetX = nextX;
        army.targetY = nextY;
        army.waypoints = path.waypoints;
        army.totalMarchCost = path.totalMarchCost;
        army.speed = path.speed;
        army.targetHoldingId = nextTarget.id;
        army.progress = 0;
      } else {
        reverseArmyWaypoints(army);
        army.isReturning = true;
        army.progress = 0;
      }
    }
  }

  static signPeaceTreaty(
    victor: Character | undefined,
    loser: Character | undefined,
    contestedHolding: Holding,
    w: WorldState,
    activeWar?: ActiveWar
  ): void {
    const fallbackVictorId =
      victor?.id ||
      activeWar?.attackerLeaderId ||
      w.realms?.find((r) => r.id === activeWar?.attackerRealmId)?.rulerId ||
      w.monarchId;
    const resolvedVictor =
      victor || (fallbackVictorId ? w.characters.find((c) => c.id === fallbackVictorId) : undefined);

    if (!resolvedVictor) {
      // Even if victor record was somehow purged, never leave wars/sieges wedged
      if (w.activeWars && activeWar) {
        w.activeWars = w.activeWars.filter((war) => war.id !== activeWar.id);
      }
      if (w.activeSieges) {
        w.activeSieges = w.activeSieges.filter((s) => s.holdingId !== contestedHolding.id);
      }
      return;
    }

    let resolvedLoser = loser;
    if (!resolvedLoser) {
      const loserRealmId =
        activeWar && resolvedVictor.realmId === activeWar.attackerRealmId
          ? activeWar.defenderRealmId
          : activeWar?.attackerRealmId;
      const loserRealm = loserRealmId ? w.realms?.find((r) => r.id === loserRealmId) : undefined;
      const fallbackLoserId =
        loserRealm?.rulerId ||
        (activeWar && resolvedVictor.id === activeWar.attackerLeaderId
          ? activeWar.defenderLeaderId
          : activeWar?.attackerLeaderId) ||
        contestedHolding.ownerId;
      if (fallbackLoserId && fallbackLoserId !== resolvedVictor.id) {
        resolvedLoser = w.characters.find((c) => c.id === fallbackLoserId);
      }
    }

    const treatyYear = w.currentYear || 1042;
    const isDefenderVictory = Boolean(
      activeWar &&
      (resolvedVictor.id === activeWar.defenderLeaderId ||
       resolvedVictor.realmId === activeWar.defenderRealmId)
    );

    // 1. Only cede declared war goals (never steal the capital where peace was forced!)
    const allTargetIds = new Set<string>(activeWar?.targetHoldingIds || []);
    if (allTargetIds.size === 0 && contestedHolding && !isDefenderVictory) {
      allTargetIds.add(contestedHolding.id);
    }

    const victorRealm = w.realms?.find((r) => r.rulerId === resolvedVictor.id || r.id === resolvedVictor.realmId);
    const loserRealm = resolvedLoser ? w.realms?.find((r) => r.rulerId === resolvedLoser.id || r.id === resolvedLoser.realmId) : undefined;
    const initialLoserRealmName = loserRealm?.name;

    const preTreatyBurgSnap = snapshotBurgStateOwnership(w);
    let subjugationRes: ReturnType<typeof subjugateDefeatedRealm> | null = null;
    let tributaryRes: ReturnType<typeof establishTributaryTreaty> | null = null;
    const cededHoldingsList: string[] = [];

    if (!isDefenderVictory && victorRealm && loserRealm && victorRealm.id !== loserRealm.id) {
      const treatyMode = decideAutomaticSubjugationOrTributary(victorRealm.id, loserRealm.id, activeWar, w);
      if (treatyMode === 'vassalize') {
        const res = subjugateDefeatedRealm(victorRealm.id, loserRealm.id, w);
        if (res.success) subjugationRes = res;
      } else if (treatyMode === 'tributary') {
        const loserCountiesCount = (w.counties || []).filter((c) => c.realmId === loserRealm.id).length;
        if (loserCountiesCount >= 2) {
          const nonCapTarget = Array.from(allTargetIds).find((hid) => {
            const bObj = (w.burgs || []).find((b) => b.id === hid || `holding_${b.id}` === hid);
            return Boolean(
              bObj &&
                bObj.stateId === loserRealm.id &&
                !bObj.isCapital &&
                bObj.type !== 'Capital Citadel' &&
                loserRealm.capitalBurgId !== bObj.id
            );
          });
          if (nonCapTarget) {
            cededHoldingsList.push(nonCapTarget);
          }
        }
        const trib = establishTributaryTreaty(victorRealm.id, loserRealm.id, 10, 0.22, w, {
          warScore: Math.abs(activeWar?.warScore || 65),
        });
        if (trib.success) tributaryRes = trib;
      }
    }

    const holdingsToConsequence = !isDefenderVictory
      ? subjugationRes
        ? []
        : tributaryRes
        ? cededHoldingsList
        : Array.from(allTargetIds)
      : [];

    // Only apply Overextension & Aggressive Expansion to an attacker conquering land, never to a defender repelling an invasion
    const settlementImpact =
      !isDefenderVictory && (holdingsToConsequence.length > 0 || subjugationRes || tributaryRes)
        ? applySettlementPeaceConsequences(
            holdingsToConsequence,
            victorRealm?.id,
            loserRealm?.id,
            resolvedVictor,
            w,
            activeWar,
            subjugationRes ? 22 : tributaryRes ? 12 : 0,
            subjugationRes ? 18 : 0
          )
        : { totalCost: 0, totalOverextension: 0, totalAE: 0, reports: [] };

    // Process holding transfers and penalize illegitimate / unclaimed annexations
    let illegitimateAnnexationCount = 0;
    let capitalSeizedWithoutClaim = false;

    if (!isDefenderVictory && !subjugationRes) {
      const holdingsToTransfer = tributaryRes ? cededHoldingsList : Array.from(allTargetIds);
      for (const hid of holdingsToTransfer) {
        const bObj = (w.burgs || []).find((b) => b.id === hid || `holding_${b.id}` === hid);
        const hObj = (w.holdings || []).find((h) => h.id === hid);
        const capCheck = evaluateCapitalTransferEligibility(
          bObj,
          loserRealm,
          victorRealm?.id,
          resolvedVictor,
          w,
          activeWar?.warScore,
          Boolean(victorRealm && hObj?.occupiedByRealmId === victorRealm.id),
          hid
        );
        if (capCheck.isCapital && !capCheck.allowed) {
          // Substitute a non-capital burg if available; otherwise extract cash reparations
          const fallbackBurg = loserRealm
            ? (w.burgs || []).find(
                (fb) =>
                  fb.stateId === loserRealm.id &&
                  fb.id !== bObj?.id &&
                  !fb.isCapital &&
                  fb.type !== 'Capital Citadel' &&
                  fb.id !== loserRealm.capitalBurgId &&
                  !holdingsToTransfer.includes(fb.id) &&
                  !holdingsToTransfer.includes(`holding_${fb.id}`)
              )
            : undefined;
          if (fallbackBurg) {
            transferHoldingSovereignty(fallbackBurg.id, resolvedVictor, w, { allowCapitalTransfer: false });
          } else if (resolvedLoser) {
            const extraTrib = Math.min(Math.max(0, resolvedLoser.treasury || 0), 220);
            resolvedLoser.treasury = Math.max(0, (resolvedLoser.treasury || 0) - extraTrib);
            resolvedVictor.treasury = (resolvedVictor.treasury || 0) + extraTrib;
          }
          continue;
        }

        const hasClaim = (resolvedVictor.claims || []).some(
          (cl) => cl.holdingId === hid && !cl.revokedByDecree
        );

        if (!hasClaim) {
          illegitimateAnnexationCount += 1;
          if (bObj?.isCapital) capitalSeizedWithoutClaim = true;
        }

        transferHoldingSovereignty(hid, resolvedVictor, w, { allowCapitalTransfer: capCheck.isCapital && capCheck.allowed });

        // Conquered territory suffers severe unrest, devastation, and pacification penalty if taken without legitimate claim
        if (bObj && !hasClaim) {
          bObj.unrest = Math.min(100, (bObj.unrest || 0) + 45);
          bObj.pacifiedUntilYear = treatyYear + 10;
          bObj.devastation = Math.min(100, (bObj.devastation || 0) + 30);
          if (!w.history) w.history = [];
          pushHistoricalEvent(w, {
            id: nextDeterministicId(w, 'hist_dev_occ'),
            year: treatyYear,
            title: `Harrying & Unrest at ${bObj.name}`,
            category: 'War & Conquest',
            description: `Following forced annexation without a lawful claim, requisitions and partisan reprisals left ${bObj.name} heavily devastated (${Math.round(bObj.devastation)}%).`,
            realmId: victorRealm?.id,
            rootCauseTag: 'coercion',
            tags: ['devastation', 'occupation', 'siege'],
          });
        }
      }
    }

    // Heavy Feudal Repercussions for Conquests without Casus Belli
    if (illegitimateAnnexationCount > 0 && victorRealm) {
      const tyrannySurge = illegitimateAnnexationCount * 18 + (capitalSeizedWithoutClaim ? 25 : 0);
      victorRealm.tyranny = Math.min(100, (victorRealm.tyranny || 0) + tyrannySurge);
      victorRealm.warExhaustion = Math.min(100, (victorRealm.warExhaustion || 0) + 20 * illegitimateAnnexationCount);
      victorRealm.pacificationPenaltyUntilYear = Math.max(victorRealm.pacificationPenaltyUntilYear || 0, treatyYear + 8);
      victorRealm.pacificationPenaltyRate = (victorRealm.pacificationPenaltyRate || 0) + illegitimateAnnexationCount * 2.8;

      resolvedVictor.prestige = Math.max(0, (resolvedVictor.prestige || 100) - 35 * illegitimateAnnexationCount);
      resolvedVictor.piety = Math.max(0, (resolvedVictor.piety || 50) - 45 * illegitimateAnnexationCount);

      // Domestic Nobles are outraged by arbitrary, lawless title-stripping
      for (const vassal of w.characters || []) {
        if (vassal.isAlive && vassal.realmId === victorRealm.id && vassal.id !== resolvedVictor.id) {
          vassal.loyalty = Math.max(0, (vassal.loyalty ?? 55) - 16 * illegitimateAnnexationCount);
          vassal.opinions = vassal.opinions || {};
          vassal.opinions[resolvedVictor.id] = Math.max(
            -100,
            (vassal.opinions[resolvedVictor.id] ?? 15) - 22 * illegitimateAnnexationCount
          );
        }
      }

      // Foreign Neighbors form intense suspicion / Aggressive Expansion outrage
      for (const otherR of w.realms || []) {
        if (otherR.id === victorRealm.id) continue;
        otherR.diplomaticRelations = otherR.diplomaticRelations || {};
        otherR.diplomaticRelations[victorRealm.id] = Math.max(
          -100,
          (otherR.diplomaticRelations[victorRealm.id] ?? 0) - (capitalSeizedWithoutClaim ? 45 : 25)
        );
      }

      if (!w.history) w.history = [];
      const annexedNoun = illegitimateAnnexationCount === 1 ? 'holding' : 'holdings';
      pushHistoricalEvent(w, {
        id: generateUniqueId('hist_unjust_annex'),
        year: treatyYear,
        title: `Outrage at Illegitimate Conquest: ${resolvedVictor.name}`,
        category: 'Dynastic Drama',
        description: `By annexing ${illegitimateAnnexationCount} ${annexedNoun}${capitalSeizedWithoutClaim ? ' including an ancient sovereign capital' : ''} without sanctioned dynastic claims, ${resolvedVictor.name} provoked outrage across the continent (+${tyrannySurge} Tyranny, -${16 * illegitimateAnnexationCount} Vassal Loyalty).`,
        primaryActorId: resolvedVictor.id,
        realmId: victorRealm.id,
      });
    }

    // Clear occupation markers and enforce post-war contest cooldown across holdings belonging to this war
    for (const h of w.holdings || []) {
      if (allTargetIds.has(h.id) || (resolvedVictor.realmId && h.occupiedByRealmId === resolvedVictor.realmId)) {
        h.occupiedByRealmId = undefined;
        h.occupiedSinceYear = undefined;
      }
      if (allTargetIds.has(h.id)) {
        h.lastContestedYear = treatyYear;
        h.contestCooldownUntilYear = Math.max(h.contestCooldownUntilYear || 0, treatyYear + 12);
      }
    }

    // Renounce loser's claims & expire temporary third-party claims across all settled casus bellis
    if (resolvedLoser?.claims) {
      resolvedLoser.claims = resolvedLoser.claims.filter((cl) => !allTargetIds.has(cl.holdingId));
    }
    for (const ch of w.characters || []) {
      if (!ch.claims || ch.claims.length === 0) continue;
      ch.claims = ch.claims.filter((cl) => {
        if (!allTargetIds.has(cl.holdingId)) return true;
        if (cl.isAncestral || cl.isDeJure) return true;
        return treatyYear - (cl.grantedYear || treatyYear) <= 6;
      });
    }

    const cbMultiplier = Math.max(1, activeWar?.casusBellis?.length || 1);
    if (victorRealm && settlementImpact.totalAE > 0) {
      if (!w.aggressiveExpansion) w.aggressiveExpansion = {};
      const aggBurg = (w.burgs || []).find((b) => b.stateId === victorRealm.id);
      for (const obs of w.realms || []) {
        if (obs.id === victorRealm.id) continue;
        const obsBurg = (w.burgs || []).find((b) => b.stateId === obs.id);
        const dist = aggBurg && obsBurg ? Math.hypot(aggBurg.x - obsBurg.x, aggBurg.y - obsBurg.y) : 260;
        const distFactor = Math.max(0.35, 1.15 - dist / 650);
        const victimBonus = obs.id === loserRealm?.id ? 1.45 : 1.0;
        const gain = Math.round(settlementImpact.totalAE * distFactor * victimBonus);
        if (!w.aggressiveExpansion[obs.id]) w.aggressiveExpansion[obs.id] = {};
        w.aggressiveExpansion[obs.id][victorRealm.id] = Math.min(
          100,
          (w.aggressiveExpansion[obs.id][victorRealm.id] || 0) + gain
        );
      }
    }
    if (loserRealm) {
      const curY = w.currentYear || 1042;
      loserRealm.lastConqueredYear = curY;
      loserRealm.recentlyConqueredUntilYear = Math.max(loserRealm.recentlyConqueredUntilYear || 0, curY + 10);
      adjustRealmWarExhaustion(loserRealm.id, 4 * cbMultiplier, w);
    }
    const loserPurse = loserRealm?.treasury !== undefined ? loserRealm.treasury : (resolvedLoser?.treasury || 0);
    const indemnity = resolvedLoser
      ? Math.round(Math.min(Math.max(0, loserPurse), 80 * cbMultiplier + Math.abs(activeWar?.warScore || 0) * 3 + Math.min(600, Math.round(Math.sqrt((activeWar?.battleLog || []).reduce((s, b) => s + Math.abs(b.attackerCasualties || 0) + Math.abs(b.defenderCasualties || 0), 0)) * 4))) * 10) / 10
      : 0;
    if (indemnity > 0 && resolvedLoser) {
      const victorProfile = evaluateCommanderWarfareProfile(resolvedVictor, undefined, undefined, w);
      const greedySkim = Math.round(indemnity * victorProfile.skimsReparationsPct * 10) / 10;
      const crownShare = Math.round((indemnity - greedySkim) * 10) / 10;
      if (victorRealm?.treasury !== undefined) {
        victorRealm.treasury = Math.round((victorRealm.treasury + crownShare) * 10) / 10;
        if (greedySkim > 0) {
          resolvedVictor.treasury = Math.round(((resolvedVictor.treasury || 0) + greedySkim) * 10) / 10;
        }
      } else {
        resolvedVictor.treasury = Math.round(((resolvedVictor.treasury || 0) + indemnity) * 10) / 10;
      }
      if (loserRealm?.treasury !== undefined) {
        loserRealm.treasury = Math.max(0, Math.round((loserRealm.treasury - indemnity) * 10) / 10);
      } else {
        resolvedLoser.treasury = Math.max(0, Math.round(((resolvedLoser.treasury || 0) - indemnity) * 10) / 10);
      }
            if (victorRealm && crownShare > 0) {
        recordRealmBudgetExtra(victorRealm, w, 'plunderAndIndemnityIncome', crownShare);
        recordRealmJournalEntry(victorRealm, w, {
          statementScope: 'Operating',
          debitAccount: 'Crown Fisc Cash Vault',
          creditAccount: 'War Indemnity Receipts',
          amount: crownShare,
          memo: `Treaty of ${contestedHolding.name} indemnity received`,
          counterparty: resolvedLoser.name,
        });
      }
      if (greedySkim > 0 && victorRealm) {
        recordRealmJournalEntry(victorRealm, w, {
          statementScope: 'Financing',
          debitAccount: 'Sovereign Privy Purse',
          creditAccount: 'Paid-In Royal Privy Capital Equity',
          amount: greedySkim,
          memo: 'Victor skim of war indemnity (non-cash)',
          counterparty: resolvedVictor.name,
        });
      }
      if (loserRealm) {
        recordRealmBudgetExtra(loserRealm, w, 'indemnityPaid', indemnity);
        recordRealmJournalEntry(loserRealm, w, {
          statementScope: 'Operating',
          debitAccount: 'War Indemnity Expense',
          creditAccount: 'Crown Fisc Cash Vault',
          amount: indemnity,
          memo: `Treaty of ${contestedHolding.name} indemnity paid`,
          counterparty: resolvedVictor.name,
        });
      }
    }

    // 2. Enforce 8-year Peace Truce, war cooldowns & +18 relation stabilization between belligerent realms
    const realmA = activeWar?.attackerRealmId || resolvedVictor.realmId;
    const realmB = activeWar?.defenderRealmId || resolvedLoser?.realmId;
    if (realmA && realmB && realmA !== realmB) {
      setRealmTruce(realmA, realmB, 8, w);
      const ra = w.realms?.find((r) => r.id === realmA);
      const rb = w.realms?.find((r) => r.id === realmB);
      if (ra) ra.lastWarDeclaredYear = w.currentYear;
      if (rb) rb.lastWarDeclaredYear = w.currentYear;
      if (ra && rb) {
        ra.diplomaticRelations = ra.diplomaticRelations || {};
        rb.diplomaticRelations = rb.diplomaticRelations || {};
        ra.diplomaticRelations[realmB] = Math.min(100, (ra.diplomaticRelations[realmB] ?? 0) + 18);
        rb.diplomaticRelations[realmA] = Math.min(100, (rb.diplomaticRelations[realmA] ?? 0) + 18);
      }
    }

    // 3. Conclude and purge the settled active war BEFORE clearing occupation stripes
    if (w.activeWars) {
      w.activeWars = w.activeWars.filter((war) => {
        if (activeWar) return war.id !== activeWar.id;
        const matchesHolding = war.targetHoldingIds?.some((id) => allTargetIds.has(id));
        const matchesBilateral =
          resolvedLoser &&
          ((war.attackerLeaderId === resolvedVictor.id && war.defenderLeaderId === resolvedLoser.id) ||
            (war.attackerLeaderId === resolvedLoser.id && war.defenderLeaderId === resolvedVictor.id));
        return !(matchesHolding && (matchesBilateral || !resolvedLoser));
      });
    }

    // Clear ALL occupation stripes involving belligerents & allies (unless another active war links occupier & owner)
    const belligerents = new Set<string>(
      [
        activeWar?.attackerRealmId,
        activeWar?.defenderRealmId,
        ...(activeWar?.alliedRealmIds || []),
        resolvedVictor.realmId,
        resolvedLoser?.realmId,
      ].filter((id): id is string => Boolean(id))
    );
    clearOccupationForBelligerents(w, belligerents);
    for (const h of w.holdings || []) {
      if (allTargetIds.has(h.id)) {
        h.occupiedByRealmId = undefined;
        h.occupiedSinceYear = undefined;
      }
    }

    // 4. Disband only armies belonging to this settled conflict & remove ghost/orphaned forces
    if (w.armies) {
      w.armies = w.armies.filter((a) => {
        if (activeWar && a.warId === activeWar.id) {
          return false;
        }
        const sameCombatants =
          resolvedLoser &&
          (a.attackerId === resolvedVictor.id || a.defenderId === resolvedVictor.id) &&
          (a.attackerId === resolvedLoser.id || a.defenderId === resolvedLoser.id);
        if (!a.warId && allTargetIds.has(a.targetHoldingId) && (sameCombatants || !resolvedLoser)) {
          return false;
        }
        return true;
      });
    }

    // 5. Remove active sieges across all settled holdings & sanitize residual state
    if (w.activeSieges) {
      w.activeSieges = w.activeSieges.filter((s) => !allTargetIds.has(s.holdingId));
    }
    sanitizeWarsArmiesAndOccupations(w);
    recomputeWarScores(w);

    reconcileFeudalHierarchy(w);
    recalculateFeudalDemesne(w);

    if (!w.history) w.history = [];
    const cbDesc =
      activeWar?.casusBellis && activeWar.casusBellis.length > 1
        ? ` (${activeWar.casusBellis.map((c) => c.label).join('; ')})`
        : '';
    const loserLabel = resolvedLoser?.name || 'the fallen garrison';
    const transferredBurgs = !isDefenderVictory
      ? collectTransferredBurgs(
          w,
          preTreatyBurgSnap,
          victorRealm?.id,
          subjugationRes ? undefined : tributaryRes ? cededHoldingsList : allTargetIds
        )
      : [];
    const targetHoldingObjs = (w.holdings || []).filter((h) => allTargetIds.has(h.id));
    const targetNames = transferredBurgs.length > 0
      ? transferredBurgs.map((b) => b.name)
      : targetHoldingObjs.map((h) => h.name).filter(Boolean);
    const holdingsCount = Math.max(allTargetIds.size, transferredBurgs.length);
    const holdingsNoun = holdingsCount === 1 ? 'contested holding' : 'contested holdings';
    const repulsedNoun = holdingsCount === 1 ? 'holding' : 'holdings';
    const namedTargetsClause =
      transferredBurgs.length > 0
        ? formatTransferredSettlementsSummary(transferredBurgs, '').trim()
        : targetNames.length > 0
        ? targetNames.join(', ')
        : `${holdingsCount} ${holdingsNoun}`;
    const peaceSummary = isDefenderVictory
      ? `Formal treaty sealed: ${loserLabel} was repulsed from ${targetNames.length > 0 ? targetNames.join(', ') : `${holdingsCount} ${repulsedNoun}`}${cbDesc} and paid ${indemnity}g in war indemnities to ${resolvedVictor.name}.`
      : subjugationRes
      ? `Formal treaty sealed: ${initialLoserRealmName || loserLabel} swore fealty to ${victorRealm?.name || resolvedVictor.name} as ${subjugationRes.vassalTitle || 'a sworn vassal fief'}${transferredBurgs.length > 0 ? ` (${formatTransferredSettlementsSummary(transferredBurgs, 'absorbed')})` : ''}${indemnity > 0 ? ` and paid ${indemnity}g in war indemnities` : ''}.`
      : tributaryRes
      ? `Formal treaty sealed: ${initialLoserRealmName || loserLabel} entered a 10-year Tributary Treaty under ${victorRealm?.name || resolvedVictor.name} (22% Crown tribute)${transferredBurgs.length > 0 ? `, ceded ${namedTargetsClause},` : ''} and paid ${indemnity}g in war indemnities.`
      : `Formal treaty sealed: ${loserLabel} ceded sovereignty over ${namedTargetsClause}${cbDesc} and paid ${indemnity}g in war indemnities to ${resolvedVictor.name}.`;
    if (activeWar) {
      const warChronicleEv = w.history.find((ev) => ev.warRecord?.warId === activeWar.id);
      if (warChronicleEv?.warRecord) {
        const rec = warChronicleEv.warRecord;
        rec.endYear = w.currentYear;
        rec.status = isDefenderVictory ? 'Defender Victory' : 'Attacker Victory';
        rec.battlesFought = Math.max(rec.battlesFought, activeWar.battlesFought || 0);
        if (activeWar.battleLog && activeWar.battleLog.length > 0) {
          const existingLog = rec.battleLog || [];
          const seenIds = new Set(existingLog.map((b) => b.id));
          rec.battleLog = [
            ...existingLog,
            ...activeWar.battleLog.filter((b) => !seenIds.has(b.id)),
          ].slice(0, 120);
          const summedCasualties = rec.battleLog.reduce(
            (sum, b) => sum + Math.abs(b.attackerCasualties || 0) + Math.abs(b.defenderCasualties || 0),
            0
          );
          if (summedCasualties > 0) {
            rec.totalCasualties = Math.max(rec.totalCasualties || 0, summedCasualties);
          }
          rec.battlesFought = Math.max(rec.battlesFought, rec.battleLog.length);
        }
        rec.territoryChanged = isDefenderVictory
          ? 'Status Quo Ante (Invasion Repulsed)'
          : subjugationRes
          ? `${initialLoserRealmName || loserLabel} subjugated as ${subjugationRes.vassalTitle || 'vassal'}${transferredBurgs.length > 0 ? ` (${formatTransferredSettlementsSummary(transferredBurgs, 'transferred')})` : ''}`
          : tributaryRes
          ? `${initialLoserRealmName || loserLabel} made Tributary${transferredBurgs.length > 0 ? ` (${formatTransferredSettlementsSummary(transferredBurgs, 'ceded')})` : ''}`
          : transferredBurgs.length > 0
          ? formatTransferredSettlementsSummary(transferredBurgs, 'ceded')
          : targetNames.length > 0
          ? `${targetNames.join(', ')} ceded`
          : `${holdingsCount} ${holdingsCount === 1 ? 'holding' : 'holdings'} ceded`;
        rec.treatySummary = peaceSummary;
        rec.chapters.push({
          id: generateUniqueId('wch'),
          year: w.currentYear,
          title: `Peace Accord: The Treaty of ${contestedHolding.name}`,
          summary: peaceSummary,
        });
        const battleWord = rec.battlesFought === 1 ? 'battle' : 'battles';
        warChronicleEv.description = `${peaceSummary} (${rec.startYear}–${w.currentYear} AC · ${rec.battlesFought} ${battleWord}).`;
      }
    }
    pushHistoricalEvent(w, {
      id: generateUniqueId('hist_peace'),
      year: w.currentYear,
      title: `Peace Accord: The Treaty of ${contestedHolding.name}`,
      category: 'War & Conquest',
      description: peaceSummary,
      primaryActorId: resolvedVictor.id,
      secondaryActorId: resolvedLoser?.id,
      realmId: resolvedVictor.realmId,
    });
  }
}

// ============================================================================
// 5. ARMY DISCIPLINE, WARTIME CONDUCT & CIVILIAN / LEVY POPULATION CASUALTIES
// ============================================================================

export interface WarConductResult {
  discipline: number;
  conductTier: WarConductOutcomeTier;
  civilianCasualties: number;
  levyPopulationLoss: number;
  plunderedGold: number;
  extraDevastation: number;
  summary: string;
}

/**
 * Computes an army's wartime discipline (0..100) from commander traits,
 * unit professionalism (standing regiments vs levies), treasury solvency,
 * and active conduct policy.
 */
export function computeArmyDiscipline(
  army: Army,
  commander: Character | undefined,
  w: WorldState
): number {
  let score = 54;

  // Commander martial prowess & personality traits
  if (commander) {
    const martial = getCharacterV17Stat(commander, 'MARTIAL');
    const stewardship = getCharacterV17Stat(commander, 'STEWARDSHIP');
    score += Math.round((martial - 10) * 0.55 + (stewardship - 10) * 0.3);

    const traits = collectAllCharacterTraits(commander).map((t: string) => String(t).toLowerCase());
    if (traits.some((t: string) =>
      t.includes('just') ||
      t.includes('honest') ||
      t.includes('honorable') ||
      t.includes('brave') ||
      t.includes('temperate') ||
      t.includes('diligent')
    )) {
      score += 14;
    }
    if (traits.some((t: string) =>
      t.includes('sadistic') ||
      t.includes('wrath') ||
      t.includes('arbitrary')
    )) {
      score -= 22;
    }
    if (traits.some((t: string) =>
      t.includes('greedy') ||
      t.includes('callous') ||
      t.includes('zealous')
    )) {
      score -= 10;
    }
    if ((commander.treasury ?? 0) < 0) {
      // Unpaid soldiers break discipline and loot to feed themselves
      score -= 18;
    }
  }

  // Army composition: professional men-at-arms are far more disciplined than conscript levies
  const regs = army.regiments || [];
  if (regs.length > 0) {
    const totalMen = Math.max(1, regs.reduce((s, r) => s + r.count, 0));
    const levyMen = regs.filter((r) => r.category === 'Levy').reduce((s, r) => s + r.count, 0);
    const proRatio = 1 - levyMen / totalMen;
    score += Math.round(proRatio * 14 - (levyMen / totalMen) * 12);

    const avgMorale = regs.reduce((s, r) => s + (r.morale ?? 80), 0) / regs.length;
    if (avgMorale < 55) score -= 10;
  }

  // Campaign fatigue: long wars erode discipline regardless of commander virtue.
  score -= Math.min(18, Math.floor((army.outOfSupplyMonths || 0) * 3));
  const fatigueRegs = army.regiments || [];
  if (fatigueRegs.length > 0) {
    const moraleDeficit =
      fatigueRegs.reduce((s, r) => s + Math.max(0, 60 - (r.morale ?? 80)), 0) / fatigueRegs.length;
    score -= Math.min(14, Math.floor(moraleDeficit / 4));
  }
  score -= Math.min(10, Math.floor((army.equipmentWearPct || 0) / 6));

  // Conduct policy override
  const policy: ArmyConductPolicy = army.conductPolicy || 'Forage & Requisition';
  if (policy === 'Strict Quarter') score += 16;
  else if (policy === 'Free Plunder') score -= 22;
  else if (policy === 'Scorched Earth') score -= 36;

  // Check if realm Crown Fisc or ruler treasury is in crisis / bankruptcy
  const realm = w.realms.find((r) => r.id === (army.realmId || commander?.realmId));
  const realmRuler = realm ? w.characters.find((c) => c.id === realm.rulerId) : undefined;
  const crownTreasury = realm?.treasury ?? realmRuler?.treasury ?? 0;
  if (crownTreasury < 0 || (realm?.budget && realm.budget.bankruptcyUntilYear > w.currentYear)) {
    score -= 15;
  }

  const finalDiscipline = Math.max(0, Math.min(100, Math.round(score)));
  army.discipline = finalDiscipline;
  return finalDiscipline;
}

/**
 * Directly deducts both civilian and levy/garrison war casualties from a settlement's
 * population and demographic strata so wars leave lasting demographic scars.
 */
export function deductSettlementPopulation(
  burg: Burg,
  civilianDeaths: number,
  levyDeaths: number
): { actualCivilianLoss: number; actualLevyLoss: number } {
  const currentPop = Math.max(40, Math.round(burg.population || 200));
  const maxRemovable = Math.max(0, currentPop - 40);
  const requestedTotal = Math.max(0, Math.round(civilianDeaths)) + Math.max(0, Math.round(levyDeaths));
  const actualTotal = Math.min(maxRemovable, requestedTotal);
  if (actualTotal <= 0) return { actualCivilianLoss: 0, actualLevyLoss: 0 };

  const ratio = requestedTotal > 0 ? actualTotal / requestedTotal : 0;
  const actualCivilianLoss = Math.round(Math.max(0, civilianDeaths) * ratio);
  const actualLevyLoss = Math.max(0, actualTotal - actualCivilianLoss);

  burg.population = Math.max(40, currentPop - actualTotal);

  if (burg.demographics) {
    const prevSum = Math.max(
      1,
      (burg.demographics.peasantry || 0) +
        (burg.demographics.artisans || 0) +
        (burg.demographics.clergy || 0) +
        (burg.demographics.soldiery || 0)
    );
    const keepFactor = Math.max(0.15, (prevSum - actualTotal) / prevSum);
    burg.demographics.peasantry = Math.max(10, Math.round((burg.demographics.peasantry || 0) * keepFactor));
    burg.demographics.artisans = Math.max(2, Math.round((burg.demographics.artisans || 0) * keepFactor));
    burg.demographics.clergy = Math.max(1, Math.round((burg.demographics.clergy || 0) * keepFactor));
    burg.demographics.soldiery = Math.max(0, Math.round((burg.demographics.soldiery || 0) * keepFactor - actualLevyLoss * 0.3));
  }

  return { actualCivilianLoss, actualLevyLoss };
}

/**
 * Resolves post-battle, raiding, and post-siege army conduct based on army discipline.
 * Models historically grounded conduct tiers (Orderly Occupation, Foraging & Requisitions,
 * Unchecked Pillaging, Brutal Sack & Atrocities) and applies civilian + levy casualties,
 * plunder, devastation, and diplomatic fallout.
 */
export function applyWarConductAndPopulationCasualties(params: {
  army: Army;
  commander?: Character;
  defenderLeader?: Character;
  burg: Burg;
  context: 'raid' | 'field_battle' | 'siege_month' | 'siege_fall';
  militaryCasualties?: number;
  w: WorldState;
}): WarConductResult {
  const { army, commander, defenderLeader, burg, context, militaryCasualties = 0, w } = params;
  const discipline = computeArmyDiscipline(army, commander, w);

  const conductTier: WarConductOutcomeTier =
    discipline >= 75
      ? 'Orderly Occupation'
      : discipline >= 45
      ? 'Foraging & Requisitions'
      : discipline >= 20
      ? 'Unchecked Pillaging'
      : 'Brutal Sack & Atrocities';

  const pop = Math.max(50, burg.population || 300);
  const contextScale =
    context === 'siege_fall'
      ? 0.85
      : context === 'field_battle'
      ? 0.45
      : context === 'raid'
      ? 0.35
      : 0.05; // siege_month

  let civPct = 0.005;
  let extraDev = 0;
  let plunderRate = 0.04;

  if (conductTier === 'Orderly Occupation') {
    civPct = 0.004 * contextScale;
    extraDev = context === 'siege_fall' ? 1 : 0;
    plunderRate = 0.03 * contextScale;
  } else if (conductTier === 'Foraging & Requisitions') {
    civPct = 0.018 * contextScale;
    extraDev = Math.round(4 * contextScale);
    plunderRate = 0.08 * contextScale;
  } else if (conductTier === 'Unchecked Pillaging') {
    civPct = 0.045 * contextScale;
    extraDev = Math.round(11 * contextScale);
    plunderRate = 0.16 * contextScale;
  } else {
    // Brutal Sack & Atrocities — severe breakdown of discipline
    civPct = 0.085 * contextScale;
    extraDev = Math.round(19 * contextScale);
    plunderRate = 0.24 * contextScale;
  }
  extraDev = Math.min(28, extraDev);

  const rawCivDeaths = Math.round(pop * civPct);
  const rawLevyDeaths = Math.round(militaryCasualties * 0.65);
  const { actualCivilianLoss, actualLevyLoss } = deductSettlementPopulation(
    burg,
    rawCivDeaths,
    rawLevyDeaths
  );

  const prevDev = burg.devastation || 0;
  if (extraDev > 0) {
    burg.devastation = Math.min(100, Math.round(prevDev + extraDev));
    if (extraDev >= 10) {
      burg.developmentLevel = Math.max(1, (burg.developmentLevel ?? 10) - Math.ceil(extraDev / 6));
    }
  }
  const newDev = burg.devastation || 0;

  const settlementWealth = Math.max(20, (burg.developmentLevel ?? 10) * 14 + Math.round(pop / 80));
  const computedPlunder =
    context === 'siege_month' && conductTier === 'Orderly Occupation'
      ? 0
      : Math.round(settlementWealth * plunderRate);
  let actualPlunder = 0;
  if (computedPlunder > 0 && commander) {
    // Closed loop: plunder is SEIZED from the settlement vault, not created.
    // Shortfall beyond the vault is destruction of wealth, not income.
    const vault = Math.max(0, burg.treasury || 0);
    const seized = Math.min(computedPlunder, vault);
    burg.treasury = Math.round((vault - seized) * 10) / 10;
    const bMkt = w.economy?.burgMarkets?.[burg.id];
    if (bMkt) bMkt.treasury = burg.treasury;
    commander.treasury = Math.round((commander.treasury || 0) + seized);
    actualPlunder = Math.round(seized * 10) / 10;
    if (actualPlunder > 0) {
      // All conduct plunder goes to the commander's privy purse, transferred out of the burg vault.
      const plunderRealm = w.realms?.find((r) => r.id === (commander.realmId || army.realmId));
      if (plunderRealm) {
        recordRealmJournalEntry(plunderRealm, w, {
          statementScope: 'Financing',
          debitAccount: 'Sovereign Privy Purse',
          creditAccount: 'Paid-In Royal Privy Capital Equity',
          amount: actualPlunder,
          memo: `${conductTier} at ${burg.name} — seized from town vault into commander's purse`,
          counterparty: commander.name,
        });
      }
    }
  }

  // Commander & Sovereign reputation, tyranny, and opinion consequences
  const crossedAtrocityThreshold =
    extraDev > 25 ||
    (prevDev <= 25 && newDev > 25) ||
    (newDev > 25 && (conductTier === 'Unchecked Pillaging' || conductTier === 'Brutal Sack & Atrocities') && context !== 'siege_month');

  if (commander && context !== 'siege_month') {
    if (conductTier === 'Orderly Occupation') {
      commander.prestige = (commander.prestige || 100) + 25;
    } else if (conductTier === 'Unchecked Pillaging') {
      commander.prestige = Math.max(0, (commander.prestige || 100) - 15);
    } else if (conductTier === 'Brutal Sack & Atrocities') {
      commander.prestige = Math.max(0, (commander.prestige || 100) - 45);
      if (defenderLeader) {
        if (!defenderLeader.opinions) defenderLeader.opinions = {};
        defenderLeader.opinions[commander.id] = Math.max(
          -100,
          (defenderLeader.opinions[commander.id] ?? 0) - 35
        );
      }
    }
    if (conductTier === 'Unchecked Pillaging' || conductTier === 'Brutal Sack & Atrocities' || crossedAtrocityThreshold) {
      const warAtrocityDef = CRIME_BY_ID.get('war_atrocities');
      if (warAtrocityDef) {
        if (!commander.crimes) commander.crimes = [];
        const alreadyLogged = commander.crimes.some(
          (cr) => !cr.resolved && cr.crimeId === 'war_atrocities' && cr.burgId === burg.id
        );
        if (!alreadyLogged) {
          commander.crimes.push(
            createCrimeRecord({
              def: warAtrocityDef,
              accused: commander,
              evidenceStrength: conductTier === 'Brutal Sack & Atrocities' || newDev > 25 ? 'Proven' : 'Circumstantial',
              world: w,
              victim: defenderLeader,
              burgId: burg.id,
              courtOverride: 'Military',
            })
          );
        }
      }
    }
  }

  if (crossedAtrocityThreshold) {
    const atkRealm = w.realms?.find((r) => r.id === (commander?.realmId || army.realmId));
    const atkMonarch = atkRealm?.rulerId ? w.characters.find((c) => c.id === atkRealm.rulerId && c.isAlive !== false) : undefined;
    const tyrannyGain = newDev >= 50 ? 14 : 9;
    if (atkRealm) {
      atkRealm.tyranny = Math.min(100, (atkRealm.tyranny || 0) + tyrannyGain);
    }
    for (const culprit of [commander, atkMonarch].filter(Boolean) as Character[]) {
      culprit.prestige = Math.max(0, (culprit.prestige || 0) - 55);
      culprit.piety = Math.max(0, (culprit.piety || 0) - 35);
      culprit.dread = Math.min(100, (culprit.dread || 0) + 10);
    }
    // Broad opinion backlash across the victim's realm, domestic peers, and foreign sovereigns
    for (const peer of w.characters || []) {
      if (!peer.isAlive || peer.id === commander?.id) continue;
      const isVictimSide = peer.realmId === burg.stateId;
      const isSovereign = peer.role === 'Monarch';
      const isDomesticVassal = atkRealm && peer.realmId === atkRealm.id && peer.id !== atkMonarch?.id;
      if (!isVictimSide && !isSovereign && !isDomesticVassal) continue;
      if (!peer.opinions) peer.opinions = {};
      const penalty = isVictimSide ? -28 : isDomesticVassal ? -16 : -14;
      if (commander) peer.opinions[commander.id] = Math.max(-100, (peer.opinions[commander.id] ?? 0) + penalty);
      if (atkMonarch && atkMonarch.id !== peer.id) {
        peer.opinions[atkMonarch.id] = Math.max(-100, (peer.opinions[atkMonarch.id] ?? 0) + Math.round(penalty * 0.75));
      }
    }
  }

  let summary = '';
  if (conductTier === 'Orderly Occupation') {
    summary = `Under strict discipline (${discipline}/100), troops maintained order in ${burg.name} (${actualCivilianLoss.toLocaleString()} civilian & ${actualLevyLoss.toLocaleString()} levy losses; ${actualPlunder}g requisitioned).`;
  } else if (conductTier === 'Foraging & Requisitions') {
    summary = `Foraging parties and quartermasters stripped granaries around ${burg.name} (discipline ${discipline}/100; ${actualCivilianLoss.toLocaleString()} civilians & ${actualLevyLoss.toLocaleString()} levies lost; ${actualPlunder}g seized).`;
  } else if (conductTier === 'Unchecked Pillaging') {
    summary = `Ill-disciplined soldiers (${discipline}/100) broke ranks to loot, raid, and burn quarters of ${burg.name}, seizing ${actualPlunder}g and leaving ${actualCivilianLoss.toLocaleString()} civilians and ${actualLevyLoss.toLocaleString()} levies dead.`;
  } else {
    summary = `Discipline collapsed completely (${discipline}/100): ${burg.name} suffered a brutal sack marked by arson, rampant pillage, and atrocities against non-combatants (${actualCivilianLoss.toLocaleString()} civilians & ${actualLevyLoss.toLocaleString()} levies slain; ${actualPlunder}g plundered; +${extraDev}% devastation).`;
  }

  return {
    discipline,
    conductTier,
    civilianCasualties: actualCivilianLoss,
    levyPopulationLoss: actualLevyLoss,
    plunderedGold: actualPlunder,
    extraDevastation: extraDev,
    summary,
  };
}

// ============================================================================
// 6. DYNAMIC WARSCORE, OCCUPATION CLEANUP & GHOST-ARMY SANITIZATION
// ============================================================================

function getHoldingOwnerRealmId(holding: Holding, w: WorldState): string | undefined {
  const owner = w.characters?.find((c) => c.id === holding.ownerId);
  if (owner?.realmId) return owner.realmId;
  const county = w.counties?.find((ct) => ct.id === holding.provinceId);
  return county?.realmId;
}

function getWarSideRealms(war: ActiveWar, w: WorldState): { attackerSide: Set<string>; defenderSide: Set<string> } {
  const attackerSide = new Set<string>([war.attackerRealmId, ...(war.attackerAlliedRealmIds || [])]);
  const defenderSide = new Set<string>([war.defenderRealmId, ...(war.defenderAlliedRealmIds || [])]);
  const atkRealm = w.realms?.find((r) => r.id === war.attackerRealmId);
  const defRealm = w.realms?.find((r) => r.id === war.defenderRealmId);
  for (const allyId of war.alliedRealmIds || []) {
    if (attackerSide.has(allyId) || defenderSide.has(allyId)) continue;
    if (atkRealm?.alliedRealmIds?.includes(allyId)) attackerSide.add(allyId);
    else if (defRealm?.alliedRealmIds?.includes(allyId)) defenderSide.add(allyId);
  }
  return { attackerSide, defenderSide };
}

function isOccupiedInActiveCivilWar(h: Holding, ownerRealmId: string | undefined, w: WorldState): boolean {
  if (!h.occupiedByRealmId || !ownerRealmId || h.occupiedByRealmId !== ownerRealmId) return false;
  return (w.activeWars || []).some(
    (war) =>
      war.attackerRealmId === ownerRealmId &&
      war.defenderRealmId === ownerRealmId &&
      (h.ownerId === war.defenderLeaderId || h.ownerId === war.attackerLeaderId)
  );
}

function areRealmsAtWarTogether(realmAId: string | undefined, realmBId: string | undefined, w: WorldState): boolean {
  if (!realmAId || !realmBId || realmAId === realmBId) return false;
  for (const war of w.activeWars || []) {
    const { attackerSide, defenderSide } = getWarSideRealms(war, w);
    if (
      (attackerSide.has(realmAId) && defenderSide.has(realmBId)) ||
      (defenderSide.has(realmAId) && attackerSide.has(realmBId))
    ) {
      return true;
    }
  }
  return false;
}

export interface SettlementWarValueReport {
  holdingId: string;
  burgId?: string;
  devScore: number;
  econScore: number;
  culturalReligiousScore: number;
  locationScore: number;
  totalStrategicValue: number;
  isWarGoal: boolean;
  isOccupied: boolean;
  warscoreWeight: number;
  peaceCost: number;
  overextensionImpact: number;
  aeImpact: number;
  reasons: string[];
}

export function evaluateSettlementWarValue(
  holding: Holding,
  w: WorldState,
  war?: ActiveWar,
  victorRealmId?: string
): SettlementWarValueReport {
  const burg = w.burgs?.find(
    (b) => b.id === holding.id || `holding_${b.id}` === holding.id
  );
  const county =
    (burg?.countyId ? w.counties?.find((c) => c.id === burg.countyId) : undefined) ||
    w.counties?.find((c) => c.id === holding.provinceId);
  const prov = w.provinces?.find((p) => p.id === holding.provinceId || p.id === county?.id);
  const victorRealm = victorRealmId ? w.realms?.find((r) => r.id === victorRealmId) : undefined;

  const devLevel = burg?.developmentLevel ?? county?.development ?? 6;
  const devScore = Math.max(2, Math.min(24, Math.round(devLevel * 0.48)));

  const popPart = Math.min(10, Math.round((burg?.population || 600) / 1400));
  const activeRouteCount = burg
    ? burg.connectedRouteCount ??
      (w.tradeNetwork?.routes || []).filter((tr) => tr.fromBurgId === burg.id || tr.toBurgId === burg.id).length
    : 0;
  const tradePart = Math.min(8, activeRouteCount * 2);
  const activeMines = (burg?.mines || []).filter((m) => !m.exhausted);
  let minePart = 0;
  for (const m of activeMines) {
    const isPrecious = m.commodity === 'Gold' || m.commodity === 'Silver' || m.commodity === 'Gems' || m.commodity === 'Alchemical Mercury';
    const gradeBoost = m.grade === 'Imperial Motherlode' ? 4 : m.grade === 'Rich Lode' ? 3 : 2;
    minePart += gradeBoost + (isPrecious ? 2 : 0);
  }
  minePart = Math.min(10, minePart);
  const econScore = Math.min(24, Math.max(2, popPart + tradePart + minePart));

  const isHolySite = Boolean(
    burg?.isHolySite ||
      (burg && (w.religions || []).some((rel) => rel.holySiteBurgId === burg.id || rel.centerBurgId === burg.id))
  );
  const settlementCultId = burg?.cultureId || county?.cultureId || county?.culture || burg?.culture;
  const victorCultId = victorRealm?.cultureId || victorRealm?.culture;
  const settlementRelId = burg?.religionId || county?.religionId || county?.religion;
  const victorRelId = victorRealm?.religionId || victorRealm?.religion;
  const foreignCulture = Boolean(victorCultId && settlementCultId && victorCultId !== settlementCultId);
  const foreignReligion = Boolean(victorRelId && settlementRelId && victorRelId !== settlementRelId);

  let culturalReligiousScore = 2;
  if (isHolySite) culturalReligiousScore += 9;
  if (foreignCulture) culturalReligiousScore += 4;
  if (foreignReligion) culturalReligiousScore += 4;
  culturalReligiousScore = Math.min(18, culturalReligiousScore);

  const ownerRealmId = burg?.stateId || county?.realmId;
  const ownerRealm = ownerRealmId ? w.realms?.find((r) => r.id === ownerRealmId) : undefined;
  const isCapital = Boolean(
    burg?.isCapital ||
      burg?.type === 'Capital Citadel' ||
      (ownerRealm && burg && ownerRealm.capitalBurgId === burg.id)
  );
  const ownerOtherBurgCount = ownerRealmId
    ? (w.burgs || []).filter((b) => b.stateId === ownerRealmId && b.id !== burg?.id).length
    : 0;
  const isPort = Boolean(
    burg &&
      (burg.type?.includes('Port') ||
        burg.settlementSite === 'Estuary Harbor' ||
        (burg.cellIndex !== undefined && w.cells?.[burg.cellIndex]?.isCoast))
  );
  const isFortress = Boolean(
    burg?.type === 'Border Fortress' || burg?.type === 'Royal Metropolis' || holding.estateType === 'Castle'
  );
  const isNexus = (prov?.neighbors?.length || 0) >= 4;

  let locationScore = 2;
  if (isCapital) locationScore += 14;
  if (isPort) locationScore += 4;
  if (isFortress) locationScore += 4;
  if (isNexus) locationScore += 2;
  locationScore = Math.min(24, locationScore);

  const totalStrategicValue = devScore + econScore + culturalReligiousScore + locationScore;
  const isWarGoal = Boolean(war?.targetHoldingIds?.includes(holding.id));
  const isOccupied = Boolean(victorRealmId && holding.occupiedByRealmId === victorRealmId);

  const warscoreWeight = Math.max(
    8,
    Math.min(54, Math.round(6 + totalStrategicValue * 0.42) + (isWarGoal ? 8 : 0) + (isCapital ? 8 : 0))
  );

  let peaceCost = Math.max(12, Math.min(72, Math.round(10 + totalStrategicValue * 0.68)));
  if (isWarGoal) peaceCost = Math.round(peaceCost * (isCapital ? 0.92 : 0.8));
  if (isOccupied) peaceCost = Math.round(peaceCost * (isCapital ? 0.86 : 0.72));
  if (isCapital) {
    // Claiming or annexing a foreign country's capital is extraordinarily expensive while outer provinces stand
    const capitalFloor =
      ownerOtherBurgCount >= 4 ? 92 : ownerOtherBurgCount >= 2 ? 82 : ownerOtherBurgCount === 1 ? 68 : 54;
    peaceCost = Math.max(capitalFloor, Math.min(98, peaceCost + (ownerOtherBurgCount >= 2 ? 32 : 16)));
  } else {
    peaceCost = Math.max(10, Math.min(68, peaceCost));
  }

  const rawOE =
    4 + totalStrategicValue * 0.44 + (foreignCulture ? 4.5 : 0) + (foreignReligion ? 3.5 : 0);
  const overextensionImpact = Math.round((isCapital ? rawOE * 1.75 : rawOE) * 10) / 10;
  const rawAE =
    6 + totalStrategicValue * 0.36 + (isHolySite ? 6 : 0) + (isCapital ? 18 : 0) + (isWarGoal ? -2 : 4);
  const aeImpact = Math.round(isCapital ? rawAE * 1.9 : rawAE);

  const reasons: string[] = [`Dev ${Math.round(devLevel)}`];
  if (activeMines.length > 0) reasons.push(`${activeMines.length} Mine${activeMines.length > 1 ? 's' : ''}`);
  if (activeRouteCount > 0) reasons.push(`${activeRouteCount} Trade`);
  if (isHolySite) reasons.push('Holy Site');
  if (isCapital) reasons.push(ownerOtherBurgCount >= 2 ? 'Sovereign Capital (Protected)' : 'Capital');
  else if (isPort) reasons.push('Port');
  else if (isFortress) reasons.push('Fortress');
  if (foreignCulture || foreignReligion) reasons.push('Foreign');

  return {
    holdingId: holding.id,
    burgId: burg?.id,
    devScore,
    econScore,
    culturalReligiousScore,
    locationScore,
    totalStrategicValue,
    isWarGoal,
    isOccupied,
    warscoreWeight,
    peaceCost,
    overextensionImpact,
    aeImpact,
    reasons,
  };
}

export function applySettlementPeaceConsequences(
  cededHoldingIds: string[],
  victorRealmId: string | undefined,
  loserRealmId: string | undefined,
  victorChar: Character | undefined,
  w: WorldState,
  war?: ActiveWar,
  extraAE: number = 0,
  extraOverextension: number = 0
): { totalCost: number; totalOverextension: number; totalAE: number; reports: SettlementWarValueReport[] } {
  const reports: SettlementWarValueReport[] = [];
  let totalCost = 0;
  let totalOverextension = extraOverextension;
  let totalAE = extraAE;

  const victorRealm = victorRealmId ? w.realms?.find((r) => r.id === victorRealmId) : undefined;
  const curYear = w.currentYear || 1042;

  for (const hid of cededHoldingIds) {
    const h = (w.holdings || []).find((x) => x.id === hid);
    if (!h) continue;
    const report = evaluateSettlementWarValue(h, w, war, victorRealmId);
    reports.push(report);
    totalCost += report.peaceCost;
    totalOverextension += report.overextensionImpact;
    totalAE += report.aeImpact;

    if (report.burgId) {
      const burg = (w.burgs || []).find((b) => b.id === report.burgId);
      if (burg) {
        const unrestSpike = Math.min(35, Math.round(6 + report.overextensionImpact * 0.45));
        burg.unrest = Math.min(100, (burg.unrest || 0) + unrestSpike);
        burg.lastConqueredYear = curYear;
      }
    }
  }

  if (victorRealm && totalOverextension > 0) {
    victorRealm.overextensionScore = Math.min(
      200,
      Math.round(((victorRealm.overextensionScore || 0) + totalOverextension) * 10) / 10
    );
    const oeStrain = Math.min(0.65, victorRealm.overextensionScore / 160);
    if (victorChar) {
      victorChar.overextensionPenalty = Math.min(
        0.9,
        Math.round(Math.max(victorChar.overextensionPenalty || 0, oeStrain) * 100) / 100
      );
    }
    if (victorRealm.overextensionScore >= 25) {
      victorRealm.pacificationPenaltyUntilYear = Math.max(
        victorRealm.pacificationPenaltyUntilYear || 0,
        curYear + 6
      );
      victorRealm.pacificationPenaltyRate = Math.min(
        55,
        Math.round(((victorRealm.pacificationPenaltyRate || 0) + totalOverextension * 0.14) * 10) / 10
      );
    }
    if (loserRealmId && victorRealmId !== loserRealmId) {
      victorRealm.diplomaticRelations = victorRealm.diplomaticRelations || {};
      victorRealm.diplomaticRelations[loserRealmId] = Math.max(
        -100,
        (victorRealm.diplomaticRelations[loserRealmId] ?? 0) - Math.min(25, Math.round(totalAE * 0.35))
      );
    }
  }

  return {
    totalCost,
    totalOverextension: Math.round(totalOverextension * 10) / 10,
    totalAE: Math.round(totalAE),
    reports,
  };
}

function computeHoldingSettlementWeight(holding: Holding, war: ActiveWar, w: WorldState): number {
  const ownerRealmId = getHoldingOwnerRealmId(holding, w);
  const opposingRealmId =
    ownerRealmId === war.attackerRealmId ? war.defenderRealmId : war.attackerRealmId;
  return evaluateSettlementWarValue(holding, w, war, holding.occupiedByRealmId || opposingRealmId).warscoreWeight;
}

/**
 * Recomputes warScore dynamically from each war's battleWarScore plus EVERY
 * occupied holding (scaled by settlement tier & war-goal status) and occupied province.
 * Reversing occupation via liberation automatically subtracts the exact occupation score.
 */
export function recomputeWarScores(w: WorldState): void {
  if (!w.activeWars || w.activeWars.length === 0) return;

  for (const war of w.activeWars) {
    const isCivilWar = war.attackerRealmId === war.defenderRealmId;
    const { attackerSide, defenderSide } = getWarSideRealms(war, w);
    const battlePart =
      war.battleWarScore !== undefined
        ? Math.max(-100, Math.min(100, war.battleWarScore))
        : Math.max(-65, Math.min(65, war.warScore || 0));

    let occupationDelta = 0;
    const provHoldingsById = new Map<string, { totalDef: number; occByAtk: number; totalAtk: number; occByDef: number }>();

    for (const h of w.holdings || []) {
      const ownerRealmId = getHoldingOwnerRealmId(h, w);
      if (!ownerRealmId) continue;

      const belongsToDef = isCivilWar
        ? h.ownerId === war.defenderLeaderId
        : defenderSide.has(ownerRealmId);
      const belongsToAtk = isCivilWar
        ? h.ownerId === war.attackerLeaderId
        : attackerSide.has(ownerRealmId);
      if (!belongsToDef && !belongsToAtk) continue;

      let bucket = provHoldingsById.get(h.provinceId);
      if (!bucket) {
        bucket = { totalDef: 0, occByAtk: 0, totalAtk: 0, occByDef: 0 };
        provHoldingsById.set(h.provinceId, bucket);
      }

      if (belongsToDef) {
        bucket.totalDef++;
        if (h.occupiedByRealmId && (isCivilWar ? h.occupiedByRealmId === war.attackerRealmId : attackerSide.has(h.occupiedByRealmId))) {
          bucket.occByAtk++;
          occupationDelta += computeHoldingSettlementWeight(h, war, w);
        }
      } else if (belongsToAtk) {
        bucket.totalAtk++;
        if (h.occupiedByRealmId && (isCivilWar ? h.occupiedByRealmId === war.defenderRealmId : defenderSide.has(h.occupiedByRealmId))) {
          bucket.occByDef++;
          occupationDelta -= computeHoldingSettlementWeight(h, war, w);
        }
      }
    }

    // Province-wide control bonus: occupying majority/all settlements in a province grants +5 per province
    for (const counts of provHoldingsById.values()) {
      if (counts.totalDef > 0 && counts.occByAtk > 0 && counts.occByAtk >= Math.ceil(counts.totalDef * 0.5)) {
        occupationDelta += 5;
      }
      if (counts.totalAtk > 0 && counts.occByDef > 0 && counts.occByDef >= Math.ceil(counts.totalAtk * 0.5)) {
        occupationDelta -= 5;
      }
    }

    const hostageBonus =
      war.capturedLeaderSide === 'defender' ? 32 : war.capturedLeaderSide === 'attacker' ? -32 : 0;

    war.warScore = Math.max(-100, Math.min(100, Math.round(battlePart + occupationDelta + hostageBonus)));
  }
}

/**
 * Clears all occupation stripes involving settled belligerents & allies unless
 * another still-active war links the occupier and holding owner realm.
 */
export function clearOccupationForBelligerents(w: WorldState, realmIds: Set<string>): void {
  if (!w.holdings || realmIds.size === 0) return;
  let clearedAny = false;
  for (const h of w.holdings) {
    if (!h.occupiedByRealmId) continue;
    const ownerRealmId = getHoldingOwnerRealmId(h, w);
    const involvesBelligerent =
      realmIds.has(h.occupiedByRealmId) || (ownerRealmId ? realmIds.has(ownerRealmId) : false);
    if (!involvesBelligerent) continue;

    if (!isOccupiedInActiveCivilWar(h, ownerRealmId, w) && !areRealmsAtWarTogether(h.occupiedByRealmId, ownerRealmId, w)) {
      h.occupiedByRealmId = undefined;
      h.occupiedSinceYear = undefined;
      clearedAny = true;
    }
  }
  if (clearedAny) {
    recalculateFeudalDemesne(w);
  }
}

/**
 * Removes lingering ghost armies, orphaned sieges, and occupation stripes that have
 * no active war connecting occupier and owner realm.
 */
export function sanitizeWarsArmiesAndOccupations(w: WorldState): void {
  const activeWarIds = new Set((w.activeWars || []).map((war) => war.id));

  // 1. Scrub orphaned occupation stripes when no active war connects occupier and owner
  let clearedOccupation = false;
  for (const h of w.holdings || []) {
    if (!h.occupiedByRealmId) continue;
    const ownerRealmId = getHoldingOwnerRealmId(h, w);
    if (
      !isOccupiedInActiveCivilWar(h, ownerRealmId, w) &&
      (h.occupiedByRealmId === ownerRealmId || !areRealmsAtWarTogether(h.occupiedByRealmId, ownerRealmId, w))
    ) {
      h.occupiedByRealmId = undefined;
      h.occupiedSinceYear = undefined;
      clearedOccupation = true;
    }
  }
  if (clearedOccupation) {
    recalculateFeudalDemesne(w);
  }

  // 2. Purge ghost, NaN-coordinate, depleted, or post-war armies
  if (w.armies) {
    w.armies = w.armies.filter((army) => {
      if (!army || !Number.isFinite(army.strength) || army.strength <= 0) return false;
      if (
        !Number.isFinite(army.startX) ||
        !Number.isFinite(army.startY) ||
        !Number.isFinite(army.targetX) ||
        !Number.isFinite(army.targetY)
      ) {
        return false;
      }
      if (army.isReturning && army.progress >= 1.0) return false;
      if (army.warId && !activeWarIds.has(army.warId)) return false;
      if (!army.warId && activeWarIds.size === 0) return false;
      // H2: a warId-less FIELD army must be backed by a live faction (revolt) or
      // an active mercenary contract — otherwise it is a ghost host that outlives
      // every war and keeps its sieges "valid". Garrisons are exempt.
      if (!army.warId && !army.isGarrison) {
        const factionBacked = (w.factions || []).some(
          (f) =>
            f.leaderId === army.attackerId ||
            f.leaderId === army.commanderId ||
            (f.members || []).includes(army.attackerId)
        );
        const contractBacked = Boolean(
          army.mercenaryCompanyId &&
            (w.mercenaryCompanies || []).some(
              (mc) => mc.id === army.mercenaryCompanyId && mc.contractedRealmId
            )
        );
        if (!factionBacked && !contractBacked) return false;
      }
      return true;
    });
  }

  // 3. Purge orphaned sieges where holding, besieger army, or active war no longer exists
  const activeArmyIds = new Set((w.armies || []).map((a) => a.id));
  if (w.activeSieges) {
    w.activeSieges = w.activeSieges.filter((s) => {
      const holding = w.holdings?.find((h) => h.id === s.holdingId);
      const besieger = (w.armies || []).find((a) => a.id === s.besiegerArmyId);
      const validWar = !besieger?.warId || activeWarIds.has(besieger.warId);
      const valid = Boolean(holding && besieger && activeArmyIds.has(s.besiegerArmyId) && validWar && !besieger.isReturning);
      if (!valid) {
        const burg = w.burgs?.find((b) => b.id === s.holdingId || `holding_${b.id}` === s.holdingId);
        if (burg) {
          burg.foodSecurity = 'SECURE';
          burg.isStarving = false;
        }
      }
      return valid;
    });
  }
}