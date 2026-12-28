import type { TerrainType, Claim } from './world';

// ============================================================================
// 1. UNIT TAXONOMY & REGIMENT SYSTEM
// ============================================================================

export type UnitCategory =
  | 'Levy'
  | 'Spear'
  | 'Infantry'
  | 'Ranged'
  | 'Cavalry'
  | 'Siege'
  | 'CulturalSpecial';

export interface RegimentDefinition {
  category: UnitCategory;
  baseAttack: number;
  baseDefense: number;
  isCavalry: boolean;
  isRanged: boolean;
  isSiege: boolean;
  strongAgainst: UnitCategory[];
  vulnerableTo: UnitCategory[];
  terrainAffinities: Partial<Record<TerrainType, number>>;
  defaultPlaceholder: string;
  description: string;
  // Economy & Military Logistics (explicit per-100-men schedule)
  recruitmentCost?: number;
  recruitCostPer100: number; // Explicit gold recruitment cost per 100 men
  upkeepGold?: number; // Monthly cost per 100 men
  upkeepGoldPer100: number; // Explicit monthly gold upkeep per 100 men
  equipmentInputsPer100?: Record<string, number>; // Local market equipment goods per 100 men
  siegeProgressPerMonth?: number;
}

export interface Regiment {
  id: string;
  category: UnitCategory;
  name?: string;
  placeholderName: string;
  originRealmId?: string;
  originRealmName?: string;
  originCulture?: string;
  count: number;
  maxCount: number;
  morale: number; // 0 to 100
  veterancy: number; // 0 to 100
}

export function getRegimentDisplayName(regiment: Regiment): string {
  return regiment.name || regiment.placeholderName;
}

// ============================================================================
// 2. MARCHING ARMIES & COMMAND
// ============================================================================

export type BattleTacticKey =
  | 'standard_line'
  | 'shieldwall'
  | 'schiltron_hedgehog'
  | 'tercio_pike_and_shot'
  | 'testudo_tortoise'
  | 'vanguard_shock'
  | 'boars_snout_wedge'
  | 'echelon_refused_flank'
  | 'cavalry_envelopment'
  | 'couched_lance_charge'
  | 'cantabrian_circle'
  | 'feigned_retreat'
  | 'interlocking_crossfire'
  | 'caracole_and_skirmish'
  | 'ambush_skirmish'
  | 'wagenburg_tabor'
  | 'fabian_attrition'
  | 'pincer_envelopment'
  | 'night_escalade_assault'
  | 'shock_breakthrough'
  | 'bastion_entrenchment'
  | 'hold_the_bridge_anchor'
  | 'defense_in_depth';

export type BattleTactic =
  | 'Standard Line'
  | 'Shieldwall'
  | 'Schiltron Hedgehog'
  | 'Tercio Pike & Shot'
  | 'Testudo Tortoise'
  | 'Vanguard Shock'
  | "Boar's Snout Wedge"
  | 'Echelon / Refused Flank'
  | 'Cavalry Envelopment'
  | 'Couched Lance Charge'
  | 'Cantabrian Circle'
  | 'Feigned Retreat'
  | 'Interlocking Crossfire'
  | 'Caracole & Skirmish'
  | 'Ambush & Skirmish'
  | 'Wagenburg Tabor'
  | 'Fabian Attrition'
  | 'Pincer Envelopment'
  | 'Night Escalade Assault'
  | 'Armored Shock Breakthrough'
  | 'Bastion Entrenchment'
  | 'Hold-the-Bridge Anchor'
  | 'Defense in Depth & Counter-Strike';

export type TacticPosture = 'offensive' | 'defensive' | 'balanced';

export type FormationCategory = 'Infantry' | 'Cavalry' | 'Missile' | 'Asymmetric';

export type BattleTerrainKey =
  | 'mountain_pass'
  | 'dense_forest'
  | 'rugged_hills'
  | 'plains_steppe'
  | 'river_crossing';

export type BattleWeatherCondition =
  | 'clear'
  | 'rain_storm'
  | 'mud'
  | 'fog'
  | 'blizzard';

export type BattleWindDirection =
  | 'neutral'
  | 'attacker_tailwind'
  | 'defender_tailwind';

export interface BattlefieldEnvironment {
  terrain: TerrainType;
  terrainKey: BattleTerrainKey;
  weather: BattleWeatherCondition;
  weatherLabel: string;
  wind: BattleWindDirection;
  windLabel: string;
  frontageCap: number;
  attackerEffectiveFrontage: number;
  defenderEffectiveFrontage: number;
  hasRiverCrossing: boolean;
}

export interface FormationDoctrine {
  key: BattleTacticKey;
  id: BattleTactic;
  label: string;
  glyph: string;
  category: FormationCategory;
  posture: TacticPosture;
  shortDesc: string;
  tacticalExecutionProse?: string;
  prerequisiteLabel: string;
  favoredTerrains: BattleTerrainKey[];
  forbiddenTerrains: BattleTerrainKey[];
  favoredWeather: BattleWeatherCondition[];
  forbiddenWeather: BattleWeatherCondition[];
  skirmishDiceMod: number;
  shockDiceMod: number;
  pursuitDiceMod: number;
  atkMult: number;
  defMult: number;
  offensivePowerMod?: number;
  defensiveAnchorMod?: number;
  fortificationBonus?: number;
  casualtyDealtMod: number;
  casualtyTakenMod: number;
  retreatRetention: number;
  counters: BattleTactic[];
  counteredBy: BattleTactic[];
  enablesFeignedRetreat?: boolean;
  immuneToCavalry?: boolean;
  immuneToHeadwind?: boolean;
  halvesRainPenalty?: boolean;
  breachesEarthworks?: boolean;
  entrenchedDefense?: boolean;
  minMartial?: number;
  minIntrigue?: number;
  minRatio?: {
    infantryOrSpear?: number;
    spear?: number;
    cavalry?: number;
    ranged?: number;
    infantryOrCavalry?: number;
  };
}

export interface CommanderTraitWarfareRules {
  traitName: string;
  aliases: string[];
  roleSummary: string;
  skirmishBonus: number;
  shockBonus: number;
  pursuitBonus: number;
  defenseBonus: number;
  marchSpeedMult: number;
  supplyConsumptionMult: number;
  outOfSupplyGraceBonusMonths: number;
  siegeSpeedBonus: number;
  negatesRiverPenalty?: boolean;
  negatesRiverDrowning?: boolean;
  negatesBlizzardPenalty?: boolean;
  forestAmbushBonus?: number;
  mountainFrontageBonus?: number;
  desertSpeedBonus?: number;
  enablesFeignedRetreat?: boolean;
}

export interface HealthCombatEffects {
  prowessPenalty: number;
  skirmishPenalty: number;
  dreadBonus: number;
  marchSpeedMult: number;
  duelDisabled: boolean;
  doubleFatigue: boolean;
  weatherCollapseRisk: number;
  commandLocked: boolean;
  labels: string[];
}

export interface CommanderWarfareProfile {
  commanderId?: string;
  commanderName: string;
  delegatedFromName?: string;
  martial: number;
  prowess: number;
  stewardship: number;
  intrigue: number;
  learning: number;
  diplomacy: number;
  tacticalDiceBonus: number;
  frontageExpansionPct: number;
  duelDiceBonus: number;
  moraleResilienceBonus: number;
  deathInjuryRiskMult: number;
  supplyReductionPct: number;
  outOfSupplyGraceMonths: number;
  equipmentWearMult: number;
  ambushDetectBonus: number;
  counterAmbushPct: number;
  siegeSpeedBonus: number;
  triageRecoveryPct: number;
  knownEnemyPredictBonus: number;
  coalitionCohesionBonus: number;
  chivalricSurrenderBonusPct: number;
  doctrines: CommanderTraitWarfareRules[];
  behaviorTraits: string[];
  healthEffects: HealthCombatEffects;
  unlockedFormations: BattleTactic[];
  recommendedFormations: { tactic: BattleTactic; score: number; reason: string }[];
  triggersThreeDaysPlunder: boolean;
  sparesKeepOnSurrender: boolean;
  forageStressPenalty: number;
  recklessDuelAndPursuit: boolean;
  mastersFabianAndStarvation: boolean;
  skimsReparationsPct: number;
}

export interface CommanderDuelReport {
  occurred: boolean;
  attackerChampionName: string;
  defenderChampionName: string;
  attackerProwess: number;
  defenderProwess: number;
  attackerRoll: number;
  defenderRoll: number;
  winnerSide: 'attacker' | 'defender' | 'draw';
  margin: number;
  outcome: DuelOutcome;
  summary: string;
}

export interface BattleRoundReport {
  roundNumber: number;
  environment: BattlefieldEnvironment;
  attackerPosture?: TacticPosture;
  defenderPosture?: TacticPosture;
  attackerTotalDiceMod: number;
  defenderTotalDiceMod: number;
  skirmishPhaseSummary: string;
  phase1Narrative?: string;
  attackerSkirmishLosses: number;
  defenderSkirmishLosses: number;
  shockRollSummary: string;
  phase2Narrative?: string;
  shockAttackerRoll: [number, number];
  shockDefenderRoll: [number, number];
  shockAttackerTotal: number;
  shockDefenderTotal: number;
  shockMargin: number;
  shockTierLabel: string;
  duelReport?: CommanderDuelReport;
  pursuitPhaseSummary: string;
  phase3Narrative?: string;
  turningPointSummary?: string;
  tacticalNarrative?: string;
  heroicDeeds?: string[];
  strategicImpactNote?: string;
  attackerMoraleDelta: number;
  defenderMoraleDelta: number;
  attackerRetreatRetention: number;
  defenderRetreatRetention: number;
  retreatHazards: string[];
  commanderNotes: string[];
}

export type ArmyConductPolicy =
  | 'Strict Quarter'
  | 'Forage & Requisition'
  | 'Free Plunder'
  | 'Scorched Earth';

export type WarConductOutcomeTier =
  | 'Orderly Occupation'
  | 'Foraging & Requisitions'
  | 'Unchecked Pillaging'
  | 'Brutal Sack & Atrocities';

export interface ArmyWaypoint {
  x: number;
  y: number;
  cumCost: number; // Cumulative terrain/road-weighted march cost from start
  isRoad?: boolean;
  isSea?: boolean;
  portBurgId?: string;
  portBurgName?: string;
  terrainLabel?: string;
}

/**
 * Single source of truth for Field Armies across world simulation and tactical battle.
 */
export interface Army {
  id: string;
  name?: string;
  commanderId?: string;
  commanderName?: string;
  attackerId: string;
  defenderId: string;
  targetHoldingId: string;
  regiments?: Regiment[];
  strength: number;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  progress: number; // 0.0 to 1.0 along march route
  color: string;
  claim?: Claim | any;
  isReturning?: boolean;
  
  // NEW WARFARE EXTENSIONS
  warId?: string;
  realmId?: string;
  isDefender?: boolean;
  isPlayerControlled?: boolean;
  orderType?: 'auto' | 'manual_march' | 'liberate' | 'relieve_siege' | 'evade';
  isEvading?: boolean;
  speed?: number; // Distance/terrain-based march speed
  prevProgress?: number; // Previous tick progress for smooth visual interpolation
  waypoints?: ArmyWaypoint[];
  totalMarchCost?: number;
  tactic?: BattleTactic;
  previousTactic?: BattleTactic;
  lastBattleReport?: TacticalBattleReport;
  outOfSupplyMonths?: number;
  equipmentWearPct?: number;

  // Naval Embarkation & Ship Charter Logistics
  isEmbarked?: boolean;
  embarkationPortId?: string;
  embarkationPortName?: string;
  destinationPortId?: string;
  destinationPortName?: string;
  shipCharterCost?: number;
  shipCharterPaid?: boolean;
  awaitingShipFunds?: boolean;
  shipsChartered?: number;
  seaDistanceKm?: number;
  lastNavalInterceptMonthAbs?: number;

  // Army Discipline & Wartime Conduct
  discipline?: number; // 0 to 100
  conductPolicy?: ArmyConductPolicy;

  // Castle Zone-of-Control Interception & Strategic Split / Consolidation Tracking
  deferredTargetHoldingId?: string;
  deferredTargetX?: number;
  deferredTargetY?: number;
  interceptedByCastleName?: string;
  isSiegeDetachment?: boolean;
  parentArmyId?: string;
  isGarrison?: boolean;
  isStrategicSplit?: boolean;
  splitGroupId?: string;
  splitExpiresMonths?: number;
  splitReason?: string;
  stagedAtPortBurgId?: string;
  consolidationMonths?: number;

  // Supply Corridors, Persistent Mercenaries & Naval Escorts
  rationsMonths?: number;
  hasSupplyCorridor?: boolean;
  logisticsStrain?: number;
  mercenaryCompanyId?: string;
  isMercenary?: boolean;
  isMutinous?: boolean;
  navalEscortStrength?: number;
}

export interface WarPeaceTerms {
  winnerRealmId: string;
  loserRealmId: string;
  cededHoldingIds: string[];
  cededCountyIds?: string[];
  reparationsGold: number;
  vassalizeLoser: boolean;
  demandTribute?: boolean;
  tributaryRatePct?: number;
  isWhitePeace?: boolean;
  totalDemandCost: number;
}

// ============================================================================
// 3. TACTICAL BATTLES & COMMANDER DUELS
// ============================================================================

export type DuelOutcome = 'Unharmed' | 'Wounded' | 'Maimed' | 'Slain' | 'Captured';

export interface BattleDuelResult {
  commanderWon: boolean;
  attackerProwess: number;
  defenderProwess: number;
  outcomeDescription: string;
  fatalityOrInjury?: DuelOutcome;
}

export interface TacticalBattleReport {
  id: string;
  year: number;
  attackerWon: boolean;
  terrain: TerrainType;
  attackerCasualties: number;
  defenderCasualties: number;
  attackerRemainingStrength: number;
  defenderRemainingStrength: number;
  duelResult?: BattleDuelResult;
  narrativeSummary: string;
  holdingCaptured?: boolean;
  attackerTactic?: BattleTactic;
  defenderTactic?: BattleTactic;
  weatherCondition?: string;
  weatherType?: BattleWeatherCondition;
  windDirection?: BattleWindDirection;
  frontageCap?: number;
  tacticalSummary?: string;
  tacticalNarrative?: string;
  turningPoint?: string;
  diceSwingPct?: number;
  civilianCasualties?: number;
  levyPopulationLoss?: number;
  conductOutcome?: WarConductOutcomeTier;
  plunderedGold?: number;
  conductSummary?: string;
  retreatHazardNotes?: string[];
  lootedOrSurrenderOutcome?: string;
  roundReport?: BattleRoundReport;
}

// ============================================================================
// 4. PHYSICAL SIEGE ENGINES & PROVISIONS
// ============================================================================

export type SiegePhase = 'ACTIVE' | 'SUPPLIED' | 'STARVING' | 'BREACHED' | 'SURRENDERED';

export interface SiegeState {
  id: string;
  holdingId: string;
  holdingName: string;
  provinceId: string;
  besiegerArmyId: string;
  attackerCommanderId: string;
  defenderLeaderId: string;
  fortLevel: number;
  garrisonCount: number;
  maxGarrison: number;
  provisionsMonths: number;
  wallIntegrity: number; // 0 to 100
  monthsActive: number;
  diseaseOutbreak: boolean;
  placeholderName: string;
  phase?: SiegePhase;
}

// ============================================================================
// 5. STRATEGIC ACTIVE WARS & CASUS BELLI
// ============================================================================

export type CasusBelliType =
  | 'Claim Conquest'
  | 'De Jure County'
  | 'Subjugation'
  | 'Liberty Rebellion'
  | 'Holy War'
  | 'Border Raid';

export interface CasusBelliEntry {
  type: CasusBelliType | string;
  label: string;
  targetHoldingId?: string;
  claimantId?: string;
}

export interface WarBattleRecord {
  id: string;
  year: number;
  holdingName: string;
  x?: number;
  y?: number;
  terrain: string;
  weatherCondition?: string;
  weatherType?: BattleWeatherCondition;
  windDirection?: BattleWindDirection;
  frontageCap?: number;
  attackerCommanderId?: string;
  attackerCommanderName: string;
  defenderCommanderId?: string;
  defenderCommanderName: string;
  attackerWon: boolean;
  attackerTactic: BattleTactic;
  defenderTactic: BattleTactic;
  attackerCasualties: number;
  defenderCasualties: number;
  tacticalSummary: string;
  tacticalNarrative?: string;
  turningPoint?: string;
  duelSummary?: string;
  traitNotes?: string[];
  roundReport?: BattleRoundReport;
  navalReport?: NavalBattleRoundReport;
  isNavalBattle?: boolean;
  isLastStand?: boolean;
  garrisonSallied?: boolean;
}

export interface RecentBattleMarker {
  id: string;
  warId?: string;
  x: number;
  y: number;
  holdingName: string;
  year: number;
  attackerRealmId?: string;
  defenderRealmId?: string;
  attackerColor?: string;
  defenderColor?: string;
  attackerCommanderName: string;
  defenderCommanderName: string;
  attackerWon: boolean;
  attackerCasualties: number;
  defenderCasualties: number;
  winnerColor?: string;
  isSiegeAssault?: boolean;
  shockTierLabel?: string;
  duelSummary?: string;
  ttlMonths: number;
  isNavalBattle?: boolean;
  isLastStand?: boolean;
  garrisonSallied?: boolean;
}

export interface ActiveWar {
  id: string;
  attackerRealmId: string;
  defenderRealmId: string;
  attackerLeaderId: string;
  defenderLeaderId: string;
  casusBelli: CasusBelliType | string;
  casusBellis?: CasusBelliEntry[];
  warScore: number; // -100 to 100
  battleWarScore?: number; // Net field-battle contribution (-65 to 65) combined with dynamic holding/province occupations
  monthsActive: number;
  attackerExhaustion?: number; // 0 to 100
  defenderExhaustion?: number; // 0 to 100
  targetHoldingIds: string[];
  battlesFought: number;
  alliedRealmIds?: string[];
  attackerAlliedRealmIds?: string[];
  defenderAlliedRealmIds?: string[];
  wavesSpawned?: number;
  attackerWavesSpawned?: number;
  defenderWavesSpawned?: number;
  battleLog?: WarBattleRecord[];
  lastTacticByRealm?: Record<string, BattleTactic>;
  warType?: 'claim' | 'subjugate' | 'tributary' | 'liberation' | 'deposition' | 'holy_league' | 'popular_revolt' | 'republic_charter';
  attackerFactionName?: string;
  causeEventId?: string;
  blockadedBurgIds?: string[];
  capturedLeaderSide?: 'attacker' | 'defender';
}

// ============================================================================
// 6. PERSISTENT NAVIES, SHIP CLASSES & TACTICAL NAVAL BATTLES
// ============================================================================

export type ShipClass = 'galley' | 'cog' | 'carrack' | 'fireship';

export type FleetStatus =
  | 'docked'
  | 'patrolling'
  | 'blockading'
  | 'escorting'
  | 'engaged'
  | 'repairing';

export interface NavalFleet {
  id: string;
  name: string;
  realmId: string;
  commanderId?: string;
  commanderName?: string;
  homeBurgId: string;
  x: number;
  y: number;
  ships: Record<ShipClass, number>;
  totalShips: number;
  morale: number; // 0 to 100
  hullIntegrity: number; // 0 to 100
  status: FleetStatus;
  targetBurgId?: string;
  targetX?: number;
  targetY?: number;
  warId?: string;
  monthlyUpkeep: number;
  battlesWon: number;
  shipsSunk: number;
  createdYear: number;
}

export interface NavalBattleRoundReport {
  windAdvantage: 'attacker' | 'defender' | 'none';
  weatherCondition: string;
  openingVolleySummary: string;
  boardingActionSummary: string;
  decisiveTurnSummary: string;
  shipsLostAttacker: number;
  shipsLostDefender: number;
  fireshipImpact?: string;
  flagshipEvent?: string;
  attackerComposition: string;
  defenderComposition: string;
}