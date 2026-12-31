import { pushHistoricalEvent } from "./canonicalLedgerEngine";
import { Character, TerrainType, WorldState } from '../types/world';
import {
  Army,
  BattlefieldEnvironment,
  BattleRoundReport,
  BattleTactic,
  BattleTacticKey,
  BattleTerrainKey,
  BattleWeatherCondition,
  BattleWindDirection,
  CommanderDuelReport,
  CommanderTraitWarfareRules,
  CommanderWarfareProfile,
  DuelOutcome,
  FormationDoctrine,
  HealthCombatEffects,
  Regiment,
} from '../types/warfare';
import { rollOpposedBattleDice, rollOpposedBattleDice2d10 } from './diceEngine';
import { globalModRegistry } from './modSystem/registryManager';
import {
  maybeAwardEpithet,
  recordCharacterMemory,
} from './personalityEngine';
import { grantCharacterTrait } from './v17TraitDB';
import { pickContextualDeathCause, registerHouseFeud } from './deathAndJusticeEngine';
import { killCharacter } from './v17GrandStrategyEngine';
import { recordRealmBudgetExtra } from './economyEngine';
import { hasEqualMartialGenderLaw } from './feudalEngine';
import { ReligionEngine } from './religion/religionEngine';
import { computeBeliefDistance, getBeliefSystem } from './religion/beliefSystemEngine';
import { CultureEngine } from './culture/cultureEngine';
import type { CultureTerrainKey } from '../types/culture';
import { getPrestigeRank } from './characterStandingEngine';
import { applyEventAppraisal } from './dispositionEngine';
import { counterUnit, worldRand } from './proceduralDepthCore';

// Backward-compatible definition shape preserved for ModRegistry & vanillaBootstrap
export interface BattleTacticDefinition {
  id: BattleTactic;
  key?: BattleTacticKey;
  label: string;
  glyph?: string;
  category?: FormationDoctrine['category'];
  shortDesc: string;
  prerequisiteLabel?: string;
  counters: BattleTactic[];
  counteredBy: BattleTactic[];
  terrainBonus: Partial<Record<TerrainType, number>>;
  casualtyTakenMod: number;
  skirmishDiceMod?: number;
  shockDiceMod?: number;
  pursuitDiceMod?: number;
  retreatRetention?: number;
}

export const BATTLE_WEATHER_TABLE = [
  { name: 'Clear Dawn', key: 'clear' as BattleWeatherCondition, atkMod: 1.0, defMod: 1.0 },
  { name: 'Heavy Downpour & Mud', key: 'rain_storm' as BattleWeatherCondition, atkMod: 0.92, defMod: 1.06 },
  { name: 'Swampy Mudfield', key: 'mud' as BattleWeatherCondition, atkMod: 0.90, defMod: 1.08 },
  { name: 'Morning Mist & Fog', key: 'fog' as BattleWeatherCondition, atkMod: 0.96, defMod: 1.04 },
  { name: 'Winter Blizzard', key: 'blizzard' as BattleWeatherCondition, atkMod: 0.85, defMod: 1.08 },
];

export const TERRAIN_FRONTAGE_CAPS: Record<BattleTerrainKey, number> = {
  mountain_pass: 1200,
  dense_forest: 2200,
  rugged_hills: 4500,
  plains_steppe: 14000,
  river_crossing: 3000,
};

export const COMMANDER_TRAIT_WARFARE_RULES: Record<string, CommanderTraitWarfareRules> = {
  Forder: {
    traitName: 'Forder',
    aliases: ['Ford Crosser'],
    roleSummary: 'Negates river crossing penalties (-4 dice) and prevents drowning hazards.',
    skirmishBonus: 1,
    shockBonus: 2,
    pursuitBonus: 1,
    defenseBonus: 0,
    marchSpeedMult: 1.05,
    supplyConsumptionMult: 1.0,
    outOfSupplyGraceBonusMonths: 0,
    siegeSpeedBonus: 0,
    negatesRiverPenalty: true,
    negatesRiverDrowning: true,
  },
  'Forest Stalker': {
    traitName: 'Forest Stalker',
    aliases: ['Woodland Stalker'],
    roleSummary: '+4 Ambush dice in dense woods and bypasses forest skirmish drag.',
    skirmishBonus: 2,
    shockBonus: 1,
    pursuitBonus: 2,
    defenseBonus: 1,
    marchSpeedMult: 1.08,
    supplyConsumptionMult: 0.92,
    outOfSupplyGraceBonusMonths: 0,
    siegeSpeedBonus: 0,
    forestAmbushBonus: 4,
  },
  Mountaineer: {
    traitName: 'Mountaineer',
    aliases: ['Mountain Goatherd', 'Alpine Pathfinder'],
    roleSummary: '-45% alpine march attrition/cost and +4 Mountain Pass frontage.',
    skirmishBonus: 1,
    shockBonus: 1,
    pursuitBonus: 1,
    defenseBonus: 3,
    marchSpeedMult: 1.15,
    supplyConsumptionMult: 0.95,
    outOfSupplyGraceBonusMonths: 0,
    siegeSpeedBonus: 0,
    mountainFrontageBonus: 0.25,
  },
  'Desert Nomad': {
    traitName: 'Desert Nomad',
    aliases: ['Desert Fox', 'Open Plains Master'],
    roleSummary: '+25% speed in Plains/Steppe/Desert and halts arid heat attrition.',
    skirmishBonus: 2,
    shockBonus: 2,
    pursuitBonus: 3,
    defenseBonus: 0,
    marchSpeedMult: 1.18,
    supplyConsumptionMult: 0.85,
    outOfSupplyGraceBonusMonths: 1,
    siegeSpeedBonus: 0,
    desertSpeedBonus: 0.25,
  },
  'Winter Soldier': {
    traitName: 'Winter Soldier',
    aliases: ['Frostborn'],
    roleSummary: 'Negates Blizzard freezing attrition & morale collapse penalties.',
    skirmishBonus: 1,
    shockBonus: 1,
    pursuitBonus: 1,
    defenseBonus: 2,
    marchSpeedMult: 1.12,
    supplyConsumptionMult: 0.9,
    outOfSupplyGraceBonusMonths: 1,
    siegeSpeedBonus: 0,
    negatesBlizzardPenalty: true,
  },
  'Siege Engineer': {
    traitName: 'Siege Engineer',
    aliases: ['Sapper Master'],
    roleSummary: '+40% siege wall breach progress and trench protection.',
    skirmishBonus: 1,
    shockBonus: 0,
    pursuitBonus: 0,
    defenseBonus: 2,
    marchSpeedMult: 1.0,
    supplyConsumptionMult: 1.0,
    outOfSupplyGraceBonusMonths: 0,
    siegeSpeedBonus: 0.4,
  },
  Logistician: {
    traitName: 'Logistician',
    aliases: ['Organizer'],
    roleSummary: '-40% supply consumption, +25% march speed, and 5-month out-of-supply grace.',
    skirmishBonus: 0,
    shockBonus: 0,
    pursuitBonus: 1,
    defenseBonus: 1,
    marchSpeedMult: 1.25,
    supplyConsumptionMult: 0.6,
    outOfSupplyGraceBonusMonths: 4,
    siegeSpeedBonus: 0,
  },
  'Aggressive Attacker': {
    traitName: 'Aggressive Attacker',
    aliases: ['Aggressive', 'Reaver'],
    roleSummary: '+3 Shock clash dice and relentless pursuit on offensive maneuvers.',
    skirmishBonus: 0,
    shockBonus: 3,
    pursuitBonus: 2,
    defenseBonus: -1,
    marchSpeedMult: 1.05,
    supplyConsumptionMult: 1.08,
    outOfSupplyGraceBonusMonths: 0,
    siegeSpeedBonus: 0.1,
  },
  'Unyielding Defender': {
    traitName: 'Unyielding Defender',
    aliases: ['Defensive'],
    roleSummary: '+3 Defense clash dice and stubborn morale anchors when holding ground.',
    skirmishBonus: 1,
    shockBonus: 1,
    pursuitBonus: -1,
    defenseBonus: 3,
    marchSpeedMult: 1.0,
    supplyConsumptionMult: 0.95,
    outOfSupplyGraceBonusMonths: 0,
    siegeSpeedBonus: 0,
  },
  Trickster: {
    traitName: 'Trickster',
    aliases: ['Cunning Tactician', 'Flexible Leader'],
    roleSummary: 'Unlocks Feigned Retreat regardless of Intrigue and +3 ambush deception.',
    skirmishBonus: 3,
    shockBonus: 1,
    pursuitBonus: 2,
    defenseBonus: 1,
    marchSpeedMult: 1.05,
    supplyConsumptionMult: 1.0,
    outOfSupplyGraceBonusMonths: 0,
    siegeSpeedBonus: 0,
    enablesFeignedRetreat: true,
  },
};

export const FORMATION_DOCTRINES: Record<BattleTactic, FormationDoctrine> = {
  'Standard Line': {
    key: 'standard_line',
    id: 'Standard Line',
    label: 'Combined Arms Line',
    glyph: '⚔',
    category: 'Infantry',
    posture: 'balanced',
    shortDesc: 'Disciplined infantry center flanked by skirmishers; steady morale.',
    tacticalExecutionProse: 'drawn up in a disciplined three-rank battle line with archers screening the flanks',
    prerequisiteLabel: 'Universal Baseline',
    favoredTerrains: ['plains_steppe', 'rugged_hills'],
    forbiddenTerrains: [],
    favoredWeather: ['clear'],
    forbiddenWeather: [],
    skirmishDiceMod: 0,
    shockDiceMod: 0,
    pursuitDiceMod: 0,
    atkMult: 1.02,
    defMult: 1.02,
    offensivePowerMod: 1.0,
    defensiveAnchorMod: 1.0,
    casualtyDealtMod: 1.0,
    casualtyTakenMod: 1.0,
    retreatRetention: 0.65,
    counters: [],
    counteredBy: ['Vanguard Shock', 'Ambush & Skirmish', "Boar's Snout Wedge", 'Pincer Envelopment'],
  },
  Shieldwall: {
    key: 'shieldwall',
    id: 'Shieldwall',
    label: 'Shieldwall',
    glyph: '🛡',
    category: 'Infantry',
    posture: 'defensive',
    shortDesc: 'Overlapping heavy shields and spear points; halves cavalry shock and steadies cohesion.',
    tacticalExecutionProse: 'locked timber and iron boss-to-boss in an unbroken shieldwall bristling with spear points',
    prerequisiteLabel: '40%+ Infantry/Spear',
    favoredTerrains: ['mountain_pass', 'river_crossing', 'rugged_hills'],
    forbiddenTerrains: [],
    favoredWeather: ['clear', 'fog', 'rain_storm'],
    forbiddenWeather: [],
    skirmishDiceMod: 0,
    shockDiceMod: 2,
    pursuitDiceMod: -1,
    atkMult: 0.96,
    defMult: 1.24,
    offensivePowerMod: 0.92,
    defensiveAnchorMod: 1.18,
    fortificationBonus: 1,
    casualtyDealtMod: 0.96,
    casualtyTakenMod: 0.78,
    retreatRetention: 0.74,
    counters: ['Vanguard Shock', 'Couched Lance Charge', 'Cantabrian Circle'],
    counteredBy: ['Cavalry Envelopment', 'Echelon / Refused Flank', 'Interlocking Crossfire', 'Armored Shock Breakthrough'],
    minRatio: { infantryOrSpear: 0.35 },
  },
  'Schiltron Hedgehog': {
    key: 'schiltron_hedgehog',
    id: 'Schiltron Hedgehog',
    label: 'Schiltron Hedgehog',
    glyph: '✳',
    category: 'Infantry',
    posture: 'defensive',
    shortDesc: '360-degree ring of long pikes; immune to cavalry flanks and crushes mounted charges.',
    tacticalExecutionProse: 'planted butt-spikes into the turf in a concentric ring of leveled pikes',
    prerequisiteLabel: '35%+ Spear / Pike',
    favoredTerrains: ['plains_steppe', 'rugged_hills', 'mountain_pass'],
    forbiddenTerrains: ['dense_forest'],
    favoredWeather: ['clear', 'mud', 'rain_storm'],
    forbiddenWeather: [],
    skirmishDiceMod: -1,
    shockDiceMod: 3,
    pursuitDiceMod: -2,
    atkMult: 0.95,
    defMult: 1.28,
    offensivePowerMod: 0.90,
    defensiveAnchorMod: 1.22,
    fortificationBonus: 1,
    casualtyDealtMod: 1.08,
    casualtyTakenMod: 0.80,
    retreatRetention: 0.68,
    counters: ['Cavalry Envelopment', 'Couched Lance Charge', 'Vanguard Shock', 'Pincer Envelopment'],
    counteredBy: ['Interlocking Crossfire', 'Caracole & Skirmish', 'Wagenburg Tabor'],
    immuneToCavalry: true,
    minRatio: { spear: 0.30 },
  },
  'Tercio Pike & Shot': {
    key: 'tercio_pike_and_shot',
    id: 'Tercio Pike & Shot',
    label: 'Tercio Pike & Shot',
    glyph: '❖',
    category: 'Infantry',
    posture: 'balanced',
    shortDesc: 'Bastion squares of pikes interlocking with crossbow & arquebus sleeves.',
    tacticalExecutionProse: 'arrayed in mutual-supporting pike bastions ringed by rotating crossbow and handgonne sleeves',
    prerequisiteLabel: '25%+ Spear & 20%+ Ranged',
    favoredTerrains: ['plains_steppe', 'rugged_hills'],
    forbiddenTerrains: ['dense_forest'],
    favoredWeather: ['clear', 'fog'],
    forbiddenWeather: ['rain_storm'],
    skirmishDiceMod: 2,
    shockDiceMod: 2,
    pursuitDiceMod: 0,
    atkMult: 1.15,
    defMult: 1.22,
    offensivePowerMod: 1.10,
    defensiveAnchorMod: 1.16,
    casualtyDealtMod: 1.14,
    casualtyTakenMod: 0.84,
    retreatRetention: 0.74,
    counters: ['Couched Lance Charge', 'Cantabrian Circle', 'Standard Line'],
    counteredBy: ['Ambush & Skirmish', 'Echelon / Refused Flank'],
    immuneToCavalry: true,
    minRatio: { spear: 0.20, ranged: 0.15 },
  },
  'Testudo Tortoise': {
    key: 'testudo_tortoise',
    id: 'Testudo Tortoise',
    label: 'Testudo Tortoise',
    glyph: '⬢',
    category: 'Infantry',
    posture: 'offensive',
    shortDesc: 'Overhead locked canopy virtually impervious to missile storms during fortified approaches.',
    tacticalExecutionProse: 'closed beneath an armored roof of overlapping shields to grind forward into volley fire',
    prerequisiteLabel: '40%+ Heavy Infantry',
    favoredTerrains: ['plains_steppe', 'mountain_pass'],
    forbiddenTerrains: ['dense_forest'],
    favoredWeather: ['clear', 'rain_storm', 'fog'],
    forbiddenWeather: ['mud'],
    skirmishDiceMod: 3,
    shockDiceMod: 1,
    pursuitDiceMod: -2,
    atkMult: 0.94,
    defMult: 1.22,
    offensivePowerMod: 1.05,
    defensiveAnchorMod: 1.12,
    breachesEarthworks: true,
    casualtyDealtMod: 0.88,
    casualtyTakenMod: 0.66,
    retreatRetention: 0.78,
    counters: ['Interlocking Crossfire', 'Cantabrian Circle', 'Caracole & Skirmish', 'Bastion Entrenchment'],
    counteredBy: ["Boar's Snout Wedge", 'Cavalry Envelopment', 'Vanguard Shock'],
    minRatio: { infantryOrSpear: 0.35 },
  },
  'Vanguard Shock': {
    key: 'vanguard_shock',
    id: 'Vanguard Shock',
    label: 'Vanguard Shock',
    glyph: '⚡',
    category: 'Infantry',
    posture: 'offensive',
    shortDesc: 'All-out heavy assault shattering loose lines; high bloodshed on both sides.',
    tacticalExecutionProse: 'hurled forward in a screaming heavy-infantry column to smash enemy standards at close quarters',
    prerequisiteLabel: 'Aggressive or 35%+ Melee',
    favoredTerrains: ['plains_steppe', 'rugged_hills'],
    forbiddenTerrains: [],
    favoredWeather: ['clear', 'fog'],
    forbiddenWeather: ['mud'],
    skirmishDiceMod: -1,
    shockDiceMod: 3,
    pursuitDiceMod: 2,
    atkMult: 1.24,
    defMult: 0.90,
    offensivePowerMod: 1.22,
    defensiveAnchorMod: 0.88,
    casualtyDealtMod: 1.24,
    casualtyTakenMod: 1.20,
    retreatRetention: 0.56,
    counters: ['Standard Line', 'Ambush & Skirmish', 'Testudo Tortoise'],
    counteredBy: ['Shieldwall', 'Schiltron Hedgehog', 'Fabian Attrition', 'Defense in Depth & Counter-Strike'],
  },
  "Boar's Snout Wedge": {
    key: 'boars_snout_wedge',
    id: "Boar's Snout Wedge",
    label: "Boar's Snout Wedge",
    glyph: '▲',
    category: 'Infantry',
    posture: 'offensive',
    shortDesc: 'Armored triangular wedge (Svinfylking) driving cleanly through enemy centers.',
    tacticalExecutionProse: 'formed into an iron-prowed triangular Svinfylking wedge led by double-armored huscarls',
    prerequisiteLabel: '35%+ Heavy Inf/Cav',
    favoredTerrains: ['plains_steppe', 'rugged_hills'],
    forbiddenTerrains: ['dense_forest'],
    favoredWeather: ['clear', 'blizzard'],
    forbiddenWeather: ['mud'],
    skirmishDiceMod: -1,
    shockDiceMod: 4,
    pursuitDiceMod: 2,
    atkMult: 1.26,
    defMult: 0.94,
    offensivePowerMod: 1.24,
    defensiveAnchorMod: 0.90,
    breachesEarthworks: true,
    casualtyDealtMod: 1.28,
    casualtyTakenMod: 1.14,
    retreatRetention: 0.58,
    counters: ['Shieldwall', 'Standard Line', 'Testudo Tortoise'],
    counteredBy: ['Cavalry Envelopment', 'Feigned Retreat', 'Fabian Attrition', 'Bastion Entrenchment'],
    minRatio: { infantryOrCavalry: 0.35 },
  },
  'Echelon / Refused Flank': {
    key: 'echelon_refused_flank',
    id: 'Echelon / Refused Flank',
    label: 'Echelon / Refused Flank',
    glyph: '⟋',
    category: 'Infantry',
    posture: 'offensive',
    shortDesc: 'Oblique diagonal attack overloading one wing while refusing the weaker flank.',
    tacticalExecutionProse: 'advanced in stepped oblique echelon to crush the enemy right wing while holding the left in reserve',
    prerequisiteLabel: 'Martial >= 15',
    favoredTerrains: ['plains_steppe', 'rugged_hills', 'river_crossing'],
    forbiddenTerrains: [],
    favoredWeather: ['clear', 'fog'],
    forbiddenWeather: [],
    skirmishDiceMod: 1,
    shockDiceMod: 3,
    pursuitDiceMod: 1,
    atkMult: 1.24,
    defMult: 1.12,
    offensivePowerMod: 1.20,
    defensiveAnchorMod: 1.08,
    casualtyDealtMod: 1.18,
    casualtyTakenMod: 0.84,
    retreatRetention: 0.78,
    counters: ['Shieldwall', 'Tercio Pike & Shot', 'Standard Line', 'Hold-the-Bridge Anchor'],
    counteredBy: ['Cavalry Envelopment', 'Cantabrian Circle'],
    minMartial: 15,
  },
  'Pincer Envelopment': {
    key: 'pincer_envelopment',
    id: 'Pincer Envelopment',
    label: 'Pincer Envelopment',
    glyph: '⧗',
    category: 'Infantry',
    posture: 'offensive',
    shortDesc: 'Yields the center under pressure to swing both reinforced wings behind enemy flanks.',
    tacticalExecutionProse: 'deployed with a bowing holding center and heavy flanking horns poised to close an iron vise',
    prerequisiteLabel: 'Martial 13+ & 30%+ Melee',
    favoredTerrains: ['plains_steppe', 'rugged_hills'],
    forbiddenTerrains: ['mountain_pass'],
    favoredWeather: ['clear', 'fog'],
    forbiddenWeather: ['mud'],
    skirmishDiceMod: 1,
    shockDiceMod: 4,
    pursuitDiceMod: 3,
    atkMult: 1.28,
    defMult: 0.94,
    offensivePowerMod: 1.25,
    defensiveAnchorMod: 0.92,
    casualtyDealtMod: 1.26,
    casualtyTakenMod: 1.04,
    retreatRetention: 0.64,
    counters: ['Standard Line', 'Bastion Entrenchment', 'Interlocking Crossfire'],
    counteredBy: ['Schiltron Hedgehog', 'Armored Shock Breakthrough', 'Defense in Depth & Counter-Strike'],
    minMartial: 13,
    minRatio: { infantryOrCavalry: 0.30 },
  },
  'Night Escalade Assault': {
    key: 'night_escalade_assault',
    id: 'Night Escalade Assault',
    label: 'Night Escalade Assault',
    glyph: '☾',
    category: 'Asymmetric',
    posture: 'offensive',
    shortDesc: 'Pre-dawn silent infiltration with muffled bells and scaling hooks; bypasses earthworks and ditches.',
    tacticalExecutionProse: 'crept forward under pre-dawn darkness with wrapped boots and fascines to swarm defenses before horns could sound',
    prerequisiteLabel: 'Intrigue 12+ or Trickster / Siege Engineer',
    favoredTerrains: ['dense_forest', 'mountain_pass', 'river_crossing', 'rugged_hills'],
    forbiddenTerrains: [],
    favoredWeather: ['fog', 'rain_storm', 'clear'],
    forbiddenWeather: ['blizzard'],
    skirmishDiceMod: 4,
    shockDiceMod: 3,
    pursuitDiceMod: 1,
    atkMult: 1.26,
    defMult: 0.92,
    offensivePowerMod: 1.24,
    defensiveAnchorMod: 0.88,
    breachesEarthworks: true,
    immuneToHeadwind: true,
    casualtyDealtMod: 1.18,
    casualtyTakenMod: 0.86,
    retreatRetention: 0.72,
    counters: ['Bastion Entrenchment', 'Hold-the-Bridge Anchor', 'Wagenburg Tabor', 'Interlocking Crossfire'],
    counteredBy: ['Defense in Depth & Counter-Strike', 'Vanguard Shock'],
    minIntrigue: 12,
  },
  'Armored Shock Breakthrough': {
    key: 'shock_breakthrough',
    id: 'Armored Shock Breakthrough',
    label: 'Armored Shock Breakthrough',
    glyph: '⚒',
    category: 'Cavalry',
    posture: 'offensive',
    shortDesc: 'Concentrated vanguard of plate-armored lancers and pioneer axes smashing fortified lines.',
    tacticalExecutionProse: 'massed heavy men-at-arms and axe pioneers behind iron pavises to cleave open entrenched sectors',
    prerequisiteLabel: 'Martial 12+ & 30%+ Heavy Melee',
    favoredTerrains: ['plains_steppe', 'rugged_hills'],
    forbiddenTerrains: ['dense_forest'],
    favoredWeather: ['clear', 'fog'],
    forbiddenWeather: ['mud'],
    skirmishDiceMod: 0,
    shockDiceMod: 5,
    pursuitDiceMod: 3,
    atkMult: 1.32,
    defMult: 0.90,
    offensivePowerMod: 1.28,
    defensiveAnchorMod: 0.90,
    breachesEarthworks: true,
    casualtyDealtMod: 1.32,
    casualtyTakenMod: 1.12,
    retreatRetention: 0.60,
    counters: ['Shieldwall', 'Bastion Entrenchment', 'Wagenburg Tabor', 'Pincer Envelopment'],
    counteredBy: ['Schiltron Hedgehog', 'Hold-the-Bridge Anchor', 'Feigned Retreat'],
    minMartial: 12,
    minRatio: { infantryOrCavalry: 0.30 },
  },
  'Bastion Entrenchment': {
    key: 'bastion_entrenchment',
    id: 'Bastion Entrenchment',
    label: 'Bastion Entrenchment',
    glyph: '⛨',
    category: 'Infantry',
    posture: 'defensive',
    shortDesc: 'Deep turf redoubts, sharpened stakes, and caltrop ditches that impale cavalry and bleed assaults.',
    tacticalExecutionProse: 'dug spiked palisade redoubts and caltrop-strewn ditchworks anchored by crossbows along the crest',
    prerequisiteLabel: 'Defensive Ground (30%+ Inf/Spear)',
    favoredTerrains: ['rugged_hills', 'mountain_pass', 'plains_steppe', 'river_crossing'],
    forbiddenTerrains: [],
    favoredWeather: ['clear', 'rain_storm', 'mud', 'fog'],
    forbiddenWeather: [],
    skirmishDiceMod: 3,
    shockDiceMod: 3,
    pursuitDiceMod: -2,
    atkMult: 0.86,
    defMult: 1.36,
    offensivePowerMod: 0.84,
    defensiveAnchorMod: 1.30,
    fortificationBonus: 3,
    entrenchedDefense: true,
    immuneToCavalry: true,
    casualtyDealtMod: 1.12,
    casualtyTakenMod: 0.64,
    retreatRetention: 0.78,
    counters: ['Couched Lance Charge', 'Vanguard Shock', "Boar's Snout Wedge", 'Cavalry Envelopment'],
    counteredBy: ['Night Escalade Assault', 'Armored Shock Breakthrough', 'Pincer Envelopment', 'Testudo Tortoise'],
    minRatio: { infantryOrSpear: 0.28 },
  },
  'Hold-the-Bridge Anchor': {
    key: 'hold_the_bridge_anchor',
    id: 'Hold-the-Bridge Anchor',
    label: 'Hold-the-Bridge Anchor',
    glyph: '⛩',
    category: 'Infantry',
    posture: 'defensive',
    shortDesc: 'Rotating spear-blocks lock choke points, fords, and defiles to multiply defensive leverage.',
    tacticalExecutionProse: 'wedged triple-rank halberdiers and spear-men shoulder-to-shoulder across the narrow approach with fresh relief files',
    prerequisiteLabel: 'Choke / Defile (30%+ Inf/Spear)',
    favoredTerrains: ['river_crossing', 'mountain_pass', 'dense_forest'],
    forbiddenTerrains: [],
    favoredWeather: ['clear', 'rain_storm', 'mud', 'fog', 'blizzard'],
    forbiddenWeather: [],
    skirmishDiceMod: 2,
    shockDiceMod: 4,
    pursuitDiceMod: -2,
    atkMult: 0.84,
    defMult: 1.38,
    offensivePowerMod: 0.82,
    defensiveAnchorMod: 1.32,
    fortificationBonus: 2,
    entrenchedDefense: true,
    immuneToCavalry: true,
    casualtyDealtMod: 1.14,
    casualtyTakenMod: 0.62,
    retreatRetention: 0.80,
    counters: ['Armored Shock Breakthrough', 'Couched Lance Charge', 'Cavalry Envelopment'],
    counteredBy: ['Echelon / Refused Flank', 'Night Escalade Assault', 'Interlocking Crossfire'],
    minRatio: { infantryOrSpear: 0.25 },
  },
  'Defense in Depth & Counter-Strike': {
    key: 'defense_in_depth',
    id: 'Defense in Depth & Counter-Strike',
    label: 'Defense in Depth & Counter-Strike',
    glyph: '⛉',
    category: 'Asymmetric',
    posture: 'defensive',
    shortDesc: 'Layered skirmish buffers wear down attacking wedges before concealed reserves counter-charge.',
    tacticalExecutionProse: 'arranged in elastic checker-board wards that absorbed the initial shock before springing fresh reserves onto blown flanks',
    prerequisiteLabel: 'Martial 12+ or Unyielding Defender',
    favoredTerrains: ['rugged_hills', 'plains_steppe', 'dense_forest', 'river_crossing'],
    forbiddenTerrains: [],
    favoredWeather: ['clear', 'fog', 'rain_storm', 'mud'],
    forbiddenWeather: [],
    skirmishDiceMod: 2,
    shockDiceMod: 3,
    pursuitDiceMod: 2,
    atkMult: 1.04,
    defMult: 1.28,
    offensivePowerMod: 1.04,
    defensiveAnchorMod: 1.26,
    fortificationBonus: 1,
    casualtyDealtMod: 1.18,
    casualtyTakenMod: 0.72,
    retreatRetention: 0.86,
    counters: ['Vanguard Shock', 'Night Escalade Assault', 'Pincer Envelopment', 'Standard Line'],
    counteredBy: ['Fabian Attrition', 'Interlocking Crossfire'],
    minMartial: 11,
  },
  'Cavalry Envelopment': {
    key: 'cavalry_envelopment',
    id: 'Cavalry Envelopment',
    label: 'Cavalry Envelopment',
    glyph: '🐎',
    category: 'Cavalry',
    posture: 'offensive',
    shortDesc: 'Twin mounted wings encircle enemy flanks on wide ground for devastating pursuit.',
    tacticalExecutionProse: 'swept wide in twin mounted horns to turn enemy flanks and scatter rear baggage reserves',
    prerequisiteLabel: '25%+ Cavalry',
    favoredTerrains: ['plains_steppe'],
    forbiddenTerrains: ['dense_forest', 'mountain_pass'],
    favoredWeather: ['clear'],
    forbiddenWeather: ['mud', 'blizzard'],
    skirmishDiceMod: 0,
    shockDiceMod: 3,
    pursuitDiceMod: 4,
    atkMult: 1.24,
    defMult: 0.96,
    offensivePowerMod: 1.22,
    defensiveAnchorMod: 0.92,
    casualtyDealtMod: 1.22,
    casualtyTakenMod: 1.06,
    retreatRetention: 0.66,
    counters: ['Shieldwall', 'Fabian Attrition', "Boar's Snout Wedge", 'Testudo Tortoise'],
    counteredBy: ['Schiltron Hedgehog', 'Wagenburg Tabor', 'Ambush & Skirmish', 'Bastion Entrenchment', 'Hold-the-Bridge Anchor'],
    minRatio: { cavalry: 0.22 },
  },
  'Couched Lance Charge': {
    key: 'couched_lance_charge',
    id: 'Couched Lance Charge',
    label: 'Couched Lance Charge',
    glyph: '↣',
    category: 'Cavalry',
    posture: 'offensive',
    shortDesc: 'Earth-shaking heavy shock lance impact shattering morale in the opening clash.',
    tacticalExecutionProse: 'thundered at full gallop behind leveled ash lances to shatter opposing cohesion in one impact',
    prerequisiteLabel: '25%+ Heavy Cavalry',
    favoredTerrains: ['plains_steppe'],
    forbiddenTerrains: ['dense_forest', 'mountain_pass', 'river_crossing'],
    favoredWeather: ['clear'],
    forbiddenWeather: ['mud', 'rain_storm'],
    skirmishDiceMod: -2,
    shockDiceMod: 5,
    pursuitDiceMod: 3,
    atkMult: 1.32,
    defMult: 0.85,
    offensivePowerMod: 1.30,
    defensiveAnchorMod: 0.84,
    casualtyDealtMod: 1.35,
    casualtyTakenMod: 1.18,
    retreatRetention: 0.54,
    counters: ['Standard Line', 'Interlocking Crossfire', 'Ambush & Skirmish'],
    counteredBy: ['Schiltron Hedgehog', 'Shieldwall', 'Tercio Pike & Shot', 'Wagenburg Tabor', 'Bastion Entrenchment', 'Hold-the-Bridge Anchor'],
    minRatio: { cavalry: 0.22 },
  },
  'Cantabrian Circle': {
    key: 'cantabrian_circle',
    id: 'Cantabrian Circle',
    label: 'Cantabrian Circle',
    glyph: '◎',
    category: 'Cavalry',
    posture: 'balanced',
    shortDesc: 'Continuous rotating wheel of horse archers pouring arrows while dodging shock.',
    tacticalExecutionProse: 'wheeled in an unbroken carousel of horse-archers loosing parted flights while evading heavy contact',
    prerequisiteLabel: '20%+ Cav & Ranged',
    favoredTerrains: ['plains_steppe'],
    forbiddenTerrains: ['dense_forest', 'mountain_pass'],
    favoredWeather: ['clear'],
    forbiddenWeather: ['rain_storm', 'fog'],
    skirmishDiceMod: 4,
    shockDiceMod: -1,
    pursuitDiceMod: 3,
    atkMult: 1.12,
    defMult: 1.14,
    offensivePowerMod: 1.08,
    defensiveAnchorMod: 1.10,
    casualtyDealtMod: 1.08,
    casualtyTakenMod: 0.78,
    retreatRetention: 0.84,
    counters: ['Vanguard Shock', 'Schiltron Hedgehog', 'Echelon / Refused Flank'],
    counteredBy: ['Interlocking Crossfire', 'Testudo Tortoise', 'Tercio Pike & Shot'],
    minRatio: { cavalry: 0.15, ranged: 0.12 },
  },
  'Feigned Retreat': {
    key: 'feigned_retreat',
    id: 'Feigned Retreat',
    label: 'Feigned Retreat',
    glyph: '↺',
    category: 'Cavalry',
    posture: 'balanced',
    shortDesc: 'Staged panicked flight lures impulsive foes into a concealed counter-ambush.',
    tacticalExecutionProse: 'feigned a broken rout down the valley road to pull pursuers out of formation into waiting flanks',
    prerequisiteLabel: 'Intrigue >= 14 or Trickster',
    favoredTerrains: ['plains_steppe', 'rugged_hills'],
    forbiddenTerrains: [],
    favoredWeather: ['clear', 'fog'],
    forbiddenWeather: ['mud'],
    skirmishDiceMod: 2,
    shockDiceMod: 2,
    pursuitDiceMod: 4,
    atkMult: 1.18,
    defMult: 1.14,
    offensivePowerMod: 1.12,
    defensiveAnchorMod: 1.16,
    casualtyDealtMod: 1.24,
    casualtyTakenMod: 0.82,
    retreatRetention: 0.88,
    counters: ['Vanguard Shock', "Boar's Snout Wedge", 'Shieldwall', 'Armored Shock Breakthrough'],
    counteredBy: ['Fabian Attrition', 'Interlocking Crossfire'],
    enablesFeignedRetreat: true,
    minIntrigue: 14,
  },
  'Interlocking Crossfire': {
    key: 'interlocking_crossfire',
    id: 'Interlocking Crossfire',
    label: 'Interlocking Crossfire',
    glyph: '✕',
    category: 'Missile',
    posture: 'defensive',
    shortDesc: 'Elevated enfilading bow and crossbow lanes creating lethal overlapping kill-zones.',
    tacticalExecutionProse: 'sited pavise batteries along converging heights to sweep enemy ranks in cross-raking arrow storms',
    prerequisiteLabel: '28%+ Ranged',
    favoredTerrains: ['rugged_hills', 'river_crossing', 'mountain_pass'],
    forbiddenTerrains: [],
    favoredWeather: ['clear'],
    forbiddenWeather: ['rain_storm', 'fog'],
    skirmishDiceMod: 5,
    shockDiceMod: 0,
    pursuitDiceMod: 1,
    atkMult: 1.12,
    defMult: 1.18,
    offensivePowerMod: 1.06,
    defensiveAnchorMod: 1.18,
    casualtyDealtMod: 1.20,
    casualtyTakenMod: 0.86,
    retreatRetention: 0.70,
    counters: ['Schiltron Hedgehog', 'Cantabrian Circle', 'Shieldwall', 'Hold-the-Bridge Anchor', 'Defense in Depth & Counter-Strike'],
    counteredBy: ['Testudo Tortoise', 'Couched Lance Charge', 'Ambush & Skirmish', 'Pincer Envelopment'],
    minRatio: { ranged: 0.22 },
  },
  'Caracole & Skirmish': {
    key: 'caracole_and_skirmish',
    id: 'Caracole & Skirmish',
    label: 'Caracole & Skirmish',
    glyph: '⟳',
    category: 'Missile',
    posture: 'balanced',
    shortDesc: 'Fluid staggered skirmisher ranks volley-firing and wheeling back out of reach.',
    tacticalExecutionProse: 'rotated staggered missile files forward to loose crisp volleys before counter-marching clear of contact',
    prerequisiteLabel: '20%+ Ranged',
    favoredTerrains: ['plains_steppe', 'rugged_hills'],
    forbiddenTerrains: ['dense_forest'],
    favoredWeather: ['clear', 'rain_storm'],
    forbiddenWeather: ['mud'],
    skirmishDiceMod: 3,
    shockDiceMod: 0,
    pursuitDiceMod: 2,
    atkMult: 1.08,
    defMult: 1.10,
    offensivePowerMod: 1.06,
    defensiveAnchorMod: 1.08,
    casualtyDealtMod: 1.06,
    casualtyTakenMod: 0.84,
    retreatRetention: 0.80,
    counters: ['Schiltron Hedgehog', 'Standard Line'],
    counteredBy: ['Cavalry Envelopment', 'Testudo Tortoise'],
    halvesRainPenalty: true,
    minRatio: { ranged: 0.16 },
  },
  'Ambush & Skirmish': {
    key: 'ambush_skirmish',
    id: 'Ambush & Skirmish',
    label: 'Ambush & Skirmish',
    glyph: '🌿',
    category: 'Asymmetric',
    posture: 'balanced',
    shortDesc: 'Concealed raiders strike marching columns from forests, ravines, or heavy mist.',
    tacticalExecutionProse: 'sprang from concealed tree-lines and sunken lanes to harry column flanks with sudden volley bursts',
    prerequisiteLabel: 'Forest/Fog or Forest Stalker',
    favoredTerrains: ['dense_forest', 'mountain_pass', 'rugged_hills'],
    forbiddenTerrains: [],
    favoredWeather: ['fog', 'rain_storm', 'blizzard'],
    forbiddenWeather: [],
    skirmishDiceMod: 4,
    shockDiceMod: 1,
    pursuitDiceMod: 2,
    atkMult: 1.20,
    defMult: 1.14,
    offensivePowerMod: 1.18,
    defensiveAnchorMod: 1.12,
    casualtyDealtMod: 1.18,
    casualtyTakenMod: 0.80,
    retreatRetention: 0.86,
    counters: ['Cavalry Envelopment', 'Tercio Pike & Shot', 'Standard Line', 'Interlocking Crossfire'],
    counteredBy: ['Vanguard Shock', 'Wagenburg Tabor'],
    immuneToHeadwind: true,
  },
  'Wagenburg Tabor': {
    key: 'wagenburg_tabor',
    id: 'Wagenburg Tabor',
    label: 'Wagenburg Tabor',
    glyph: '⛓',
    category: 'Asymmetric',
    posture: 'defensive',
    shortDesc: 'Chained circle of armored war-wagons creating a mobile wooden fortress.',
    tacticalExecutionProse: 'chained iron-shod war-wagons wheel-to-wheel into an instant wooden ring-fort bristling with crossbows and pikes',
    prerequisiteLabel: 'Defensive or 18%+ Ranged',
    favoredTerrains: ['plains_steppe', 'rugged_hills'],
    forbiddenTerrains: ['mountain_pass', 'dense_forest'],
    favoredWeather: ['clear', 'rain_storm', 'blizzard'],
    forbiddenWeather: ['mud'],
    skirmishDiceMod: 2,
    shockDiceMod: 2,
    pursuitDiceMod: -2,
    atkMult: 0.92,
    defMult: 1.34,
    offensivePowerMod: 0.88,
    defensiveAnchorMod: 1.28,
    fortificationBonus: 2,
    entrenchedDefense: true,
    casualtyDealtMod: 1.06,
    casualtyTakenMod: 0.64,
    retreatRetention: 0.85,
    counters: ['Couched Lance Charge', 'Cavalry Envelopment', 'Ambush & Skirmish', 'Schiltron Hedgehog'],
    counteredBy: ['Fabian Attrition', 'Interlocking Crossfire', 'Night Escalade Assault', 'Armored Shock Breakthrough'],
    immuneToCavalry: true,
  },
  'Fabian Attrition': {
    key: 'fabian_attrition',
    id: 'Fabian Attrition',
    label: 'Fabian Attrition',
    glyph: '⏳',
    category: 'Asymmetric',
    posture: 'defensive',
    shortDesc: 'Refuses pitched annihilation; bleeds enemy baggage trains and secures organized retreats.',
    tacticalExecutionProse: 'shadowed enemy outriders across broken ground, burning forage and breaking off before main columns could close',
    prerequisiteLabel: 'Patient or Outnumbered',
    favoredTerrains: ['mountain_pass', 'dense_forest', 'rugged_hills'],
    forbiddenTerrains: [],
    favoredWeather: ['clear', 'rain_storm', 'mud', 'fog', 'blizzard'],
    forbiddenWeather: [],
    skirmishDiceMod: 2,
    shockDiceMod: -1,
    pursuitDiceMod: 0,
    atkMult: 0.86,
    defMult: 1.26,
    offensivePowerMod: 0.84,
    defensiveAnchorMod: 1.22,
    casualtyDealtMod: 0.88,
    casualtyTakenMod: 0.60,
    retreatRetention: 0.92,
    counters: ['Vanguard Shock', 'Feigned Retreat', 'Wagenburg Tabor', "Boar's Snout Wedge", 'Defense in Depth & Counter-Strike'],
    counteredBy: ['Cavalry Envelopment'],
    immuneToHeadwind: true,
  },
};

function terrainToBattleTerrainBonus(doc: FormationDoctrine): Partial<Record<TerrainType, number>> {
  const out: Partial<Record<TerrainType, number>> = { Plains: 1.0, Forest: 1.0, Mountains: 1.0, Coastal: 1.0 };
  if (doc.favoredTerrains.includes('plains_steppe')) out.Plains = 1.22;
  if (doc.forbiddenTerrains.includes('plains_steppe')) out.Plains = 0.80;
  if (doc.favoredTerrains.includes('dense_forest')) out.Forest = 1.24;
  if (doc.forbiddenTerrains.includes('dense_forest')) out.Forest = 0.78;
  if (doc.favoredTerrains.includes('mountain_pass') || doc.favoredTerrains.includes('rugged_hills')) out.Mountains = 1.22;
  if (doc.forbiddenTerrains.includes('mountain_pass')) out.Mountains = 0.76;
  if (doc.favoredTerrains.includes('river_crossing')) out.Coastal = 1.18;
  if (doc.forbiddenTerrains.includes('river_crossing')) out.Coastal = 0.82;
  return out;
}

export const BATTLE_TACTICS: Record<BattleTactic, BattleTacticDefinition> = Object.fromEntries(
  Object.values(FORMATION_DOCTRINES).map((doc) => [
    doc.id,
    {
      id: doc.id,
      key: doc.key,
      label: doc.label,
      glyph: doc.glyph,
      category: doc.category,
      shortDesc: doc.shortDesc,
      prerequisiteLabel: doc.prerequisiteLabel,
      counters: doc.counters,
      counteredBy: doc.counteredBy,
      terrainBonus: terrainToBattleTerrainBonus(doc),
      casualtyTakenMod: doc.casualtyTakenMod,
      skirmishDiceMod: doc.skirmishDiceMod,
      shockDiceMod: doc.shockDiceMod,
      pursuitDiceMod: doc.pursuitDiceMod,
      retreatRetention: doc.retreatRetention,
    },
  ])
) as Record<BattleTactic, BattleTacticDefinition>;

export function normalizeBattleTacticKey(tactic?: string): BattleTacticKey {
  if (!tactic) return 'standard_line';
  const byId = FORMATION_DOCTRINES[tactic as BattleTactic];
  if (byId) return byId.key;
  const lower = tactic.toLowerCase().trim();
  const matched = Object.values(FORMATION_DOCTRINES).find(
    (d) => d.key === lower || d.id.toLowerCase() === lower || d.label.toLowerCase() === lower
  );
  return matched ? matched.key : 'standard_line';
}

export function getFormationDoctrine(tactic?: BattleTactic | string): FormationDoctrine {
  if (tactic && FORMATION_DOCTRINES[tactic as BattleTactic]) {
    return FORMATION_DOCTRINES[tactic as BattleTactic];
  }
  const key = normalizeBattleTacticKey(tactic);
  return (
    Object.values(FORMATION_DOCTRINES).find((d) => d.key === key) ||
    FORMATION_DOCTRINES['Standard Line']
  );
}

export function getActiveBattleTactics(): Record<string, BattleTacticDefinition> {
  const reg = globalModRegistry.getRegistry<BattleTacticDefinition & { id: string }>('tactics');
  if (reg.size() === 0) return BATTLE_TACTICS;
  const out: Record<string, BattleTacticDefinition> = { ...BATTLE_TACTICS };
  for (const item of reg.getAll()) {
    out[item.id] = item;
  }
  return out;
}

export function getActiveBattleTactic(tactic: BattleTactic): BattleTacticDefinition {
  const reg = globalModRegistry.getRegistry<BattleTacticDefinition & { id: string }>('tactics');
  const modded = reg.size() > 0 ? reg.get(tactic) : undefined;
  return modded || BATTLE_TACTICS[tactic] || BATTLE_TACTICS['Standard Line'];
}

export function collectCommanderTraits(cmd: Character | undefined): Set<string> {
  if (!cmd) return new Set();
  return new Set([
    ...(cmd.personalityTraits || []),
    ...(cmd.commanderTraits || []),
    ...(cmd.congenitalTraits || []),
    ...(cmd.physicalHealthTraits || []),
    ...(cmd.v17Traits || []),
    ...(cmd.educationTrait ? [cmd.educationTrait] : []),
  ]);
}

export function getCommanderDoctrines(traits: Set<string>): CommanderTraitWarfareRules[] {
  const matched: CommanderTraitWarfareRules[] = [];
  for (const rule of Object.values(COMMANDER_TRAIT_WARFARE_RULES)) {
    if (traits.has(rule.traitName) || rule.aliases.some((al) => traits.has(al))) {
      matched.push(rule);
    }
  }
  return matched;
}

export function getHealthCombatEffects(cmd: Character | undefined): HealthCombatEffects {
  const traits = collectCommanderTraits(cmd);
  const labels: string[] = [];
  let prowessPenalty = 0;
  let skirmishPenalty = 0;
  let dreadBonus = 0;
  let marchSpeedMult = 1.0;
  let duelDisabled = false;
  let doubleFatigue = false;
  let weatherCollapseRisk = 0;
  let commandLocked = false;

  if (traits.has('One-Eyed')) {
    prowessPenalty += 2;
    skirmishPenalty += 2;
    dreadBonus += 10;
    labels.push('One-Eyed (-2 Prowess, -2 Skirmish, +10 Dread)');
  }
  if (traits.has('Shattered Knee') || traits.has('Clubfooted') || traits.has('One-Legged')) {
    prowessPenalty += 4;
    marchSpeedMult *= 0.85;
    labels.push('Leg Impairment (-4 Prowess, -15% March)');
  }
  if (traits.has('Maimed Arm') || traits.has('Brutally Maimed') || traits.has('Maimed')) {
    prowessPenalty += 5;
    duelDisabled = true;
    labels.push('Maimed Arm (-5 Prowess, Appoints Duel Champion)');
  }
  if (traits.has('Disfigured')) {
    dreadBonus += 6;
    labels.push('Disfigured (+6 Dread, Silver War-Mask)');
  }
  if (
    traits.has('Frail') ||
    traits.has('Consumption') ||
    traits.has('Gout-Ridden') ||
    traits.has('Sickly') ||
    traits.has('Infirm')
  ) {
    doubleFatigue = true;
    weatherCollapseRisk = 0.08;
    labels.push('Frail/Illness (2× Campaign Fatigue, Blizzard Collapse Risk)');
  }
  if (traits.has('Incapable') || (cmd && (cmd.age ?? 25) < 16)) {
    commandLocked = true;
    duelDisabled = true;
    labels.push(traits.has('Incapable') ? 'Incapable (Delegates to Marshal)' : 'Underage (<16, Delegates to Marshal)');
  }
  if (traits.has('Pregnant') || (cmd && typeof cmd.monthsPregnant === 'number' && cmd.monthsPregnant >= 0)) {
    commandLocked = true;
    duelDisabled = true;
    labels.push('Pregnant (Delegates Field Command)');
  }

  return {
    prowessPenalty,
    skirmishPenalty,
    dreadBonus,
    marchSpeedMult,
    duelDisabled,
    doubleFatigue,
    weatherCollapseRisk,
    commandLocked,
    labels,
  };
}

/**
 * Resolves the effective battlefield commander. If the nominal commander is Pregnant, Incapable,
 * under age 16, or ineligible under realm cultural/religious law, delegates command to the Marshal or qualified adult.
 */
export function getActiveArmyCommander(
  nominal: Character | undefined,
  realmId: string | undefined,
  world?: WorldState,
  excludeCharacterId?: string
): { effectiveCommander: Character | undefined; delegatedFromName?: string } {
  const resolvedRealm = (realmId || nominal?.realmId)
    ? world?.realms?.find((r) => r.id === (realmId || nominal?.realmId))
    : undefined;
  const equalMartialGender = hasEqualMartialGenderLaw(resolvedRealm, world);
  const canLeadUnderLaw = (c: Character): boolean => {
    if (c.gender !== 'female') return true;
    return equalMartialGender;
  };

  if (!nominal) {
    if (!realmId || !world?.characters) return { effectiveCommander: undefined };
    const pool = world.characters.filter(
      (c) =>
        c.id !== excludeCharacterId &&
        c.isAlive !== false &&
        !c.isImprisoned &&
        c.realmId === realmId &&
        (c.age ?? 25) >= 16 &&
        !getHealthCombatEffects(c).commandLocked
    );
    const marshal =
      pool.find((c) => c.role === 'Marshal' && canLeadUnderLaw(c)) ||
      pool.find((c) => canLeadUnderLaw(c)) ||
      pool.find((c) => c.role === 'Marshal');
    return { effectiveCommander: marshal };
  }

  const health = getHealthCombatEffects(nominal);
  const nominalLegal = nominal.id !== excludeCharacterId && !health.commandLocked && canLeadUnderLaw(nominal);
  if (nominalLegal || !world?.characters) {
    if (nominal.id === excludeCharacterId) {
      return { effectiveCommander: undefined };
    }
    return { effectiveCommander: nominal };
  }

  const resolvedRealmId = realmId || nominal.realmId;
  const eligiblePool = world.characters
    .filter(
      (c) =>
        c.id !== nominal.id &&
        c.id !== excludeCharacterId &&
        c.isAlive !== false &&
        !c.isImprisoned &&
        !c.isMonk &&
        c.realmId === resolvedRealmId &&
        (c.age ?? 25) >= 16 &&
        !getHealthCombatEffects(c).commandLocked
    )
    .sort((a, b) => {
      const am = a.role === 'Marshal' ? 1 : 0;
      const bm = b.role === 'Marshal' ? 1 : 0;
      if (bm !== am) return bm - am;
      return (b.baseMartial || 10) - (a.baseMartial || 10);
    });
  const deputy = eligiblePool.find(canLeadUnderLaw) || eligiblePool[0];

  if (deputy) {
    return {
      effectiveCommander: deputy,
      delegatedFromName: nominal.name,
    };
  }
  return { effectiveCommander: nominal };
}

function getRegimentRatios(regs: Regiment[] = []) {
  const total = Math.max(1, regs.reduce((s, r) => s + Math.max(0, r.count || 0), 0));
  const cav = regs.filter((r) => r.category === 'Cavalry').reduce((s, r) => s + (r.count || 0), 0) / total;
  const spear = regs.filter((r) => r.category === 'Spear').reduce((s, r) => s + (r.count || 0), 0) / total;
  const ranged = regs.filter((r) => r.category === 'Ranged').reduce((s, r) => s + (r.count || 0), 0) / total;
  const inf = regs
    .filter((r) => r.category === 'Infantry' || r.category === 'CulturalSpecial')
    .reduce((s, r) => s + (r.count || 0), 0) / total;
  return { total, cav, spear, ranged, inf };
}

export function isFormationUnlocked(
  doctrine: FormationDoctrine,
  commander: Character | undefined,
  army?: Army,
  env?: BattlefieldEnvironment
): { unlocked: boolean; reason: string } {
  const traits = collectCommanderTraits(commander);
  const doctrines = getCommanderDoctrines(traits);
  const martial = commander?.baseMartial || 10;
  const intrigue = commander?.baseIntrigue || 10;
  const { inf, spear, cav, ranged } = getRegimentRatios(army?.regiments);
  const hasRegs = (army?.regiments?.length || 0) > 0;

  if (env && doctrine.forbiddenTerrains.includes(env.terrainKey)) {
    return { unlocked: false, reason: `Impossible on ${env.terrain}` };
  }
  if (env && doctrine.forbiddenWeather.includes(env.weather)) {
    return { unlocked: false, reason: `Blocked by ${env.weatherLabel}` };
  }
  if (doctrine.minMartial && martial < doctrine.minMartial) {
    return { unlocked: false, reason: `Requires Martial ${doctrine.minMartial}+ (current ${martial})` };
  }
  if (doctrine.minIntrigue) {
    const hasTrickster = doctrines.some((d) => d.enablesFeignedRetreat);
    if (intrigue < doctrine.minIntrigue && !hasTrickster) {
      return { unlocked: false, reason: `Requires Intrigue ${doctrine.minIntrigue}+ or [Trickster]` };
    }
  }
  if (hasRegs && doctrine.minRatio) {
    if (doctrine.minRatio.cavalry && cav < doctrine.minRatio.cavalry) {
      return { unlocked: false, reason: `Needs ${Math.round(doctrine.minRatio.cavalry * 100)}%+ Cavalry` };
    }
    if (doctrine.minRatio.spear && spear < doctrine.minRatio.spear) {
      return { unlocked: false, reason: `Needs ${Math.round(doctrine.minRatio.spear * 100)}%+ Spear/Pike` };
    }
    if (doctrine.minRatio.ranged && ranged < doctrine.minRatio.ranged) {
      return { unlocked: false, reason: `Needs ${Math.round(doctrine.minRatio.ranged * 100)}%+ Ranged` };
    }
    if (doctrine.minRatio.infantryOrSpear && inf + spear < doctrine.minRatio.infantryOrSpear) {
      return { unlocked: false, reason: `Needs ${Math.round(doctrine.minRatio.infantryOrSpear * 100)}%+ Infantry/Spear` };
    }
    if (doctrine.minRatio.infantryOrCavalry && inf + cav < doctrine.minRatio.infantryOrCavalry) {
      return { unlocked: false, reason: `Needs ${Math.round(doctrine.minRatio.infantryOrCavalry * 100)}%+ Heavy Melee` };
    }
  }

  return { unlocked: true, reason: doctrine.prerequisiteLabel };
}

export function buildBattlefieldEnvironment(params: {
  terrain: TerrainType;
  attackerStrength: number;
  defenderStrength: number;
  attackerCommander?: Character;
  defenderCommander?: Character;
  season?: WorldState['currentSeason'];
  worldWeather?: WorldState['activeWeather'];
  waypointTerrainLabel?: string;
  hasRiverCell?: boolean;
}): BattlefieldEnvironment {
  const { terrain, attackerStrength, defenderStrength, attackerCommander, defenderCommander, season, worldWeather, waypointTerrainLabel, hasRiverCell } = params;

  const isRiver = Boolean(hasRiverCell || waypointTerrainLabel === 'River Ford');
  let terrainKey: BattleTerrainKey = 'plains_steppe';
  if (isRiver) {
    terrainKey = 'river_crossing';
  } else if (terrain === 'Mountains' || waypointTerrainLabel === 'Mountains') {
    terrainKey = 'mountain_pass';
  } else if (terrain === 'Forest' || waypointTerrainLabel === 'Forest' || waypointTerrainLabel === 'Wetland') {
    terrainKey = 'dense_forest';
  } else if (terrain === 'Coastal' || waypointTerrainLabel === 'Hills') {
    terrainKey = 'rugged_hills';
  }

  let weather: BattleWeatherCondition = 'clear';
  let weatherLabel = 'Clear Skies';
  if (worldWeather) {
    if (worldWeather.type === 'Heavy Blizzard' || worldWeather.type === 'Alpine Whiteout') {
      weather = 'blizzard';
      weatherLabel = 'Winter Blizzard';
    } else if (worldWeather.type === 'Spring Thaw & Deluge' || worldWeather.type === 'Autumn Gale & Tempest') {
      weather = 'rain_storm';
      weatherLabel = 'Torrential Storm';
    } else if (worldWeather.type === 'Scorching Heatwave') {
      weather = 'clear';
      weatherLabel = 'Scorching Sun';
    }
  } else {
    const roll = counterUnit(
      'battle_env',
      'battle_weather',
      `${attackerCommander?.id || 'anon'}:${defenderCommander?.id || 'anon'}:${terrain}`,
      attackerStrength + defenderStrength,
      'weather'
    );
    if (season === 'Winter' && roll < 0.45) {
      weather = 'blizzard';
      weatherLabel = 'Winter Blizzard';
    } else if (roll < 0.18) {
      weather = 'rain_storm';
      weatherLabel = 'Heavy Downpour';
    } else if (roll < 0.30) {
      weather = 'mud';
      weatherLabel = 'Swampy Mudfield';
    } else if (roll < 0.42) {
      weather = 'fog';
      weatherLabel = 'Dense Morning Fog';
    }
  }

  const windRoll = counterUnit(
    'battle_env',
    'battle_wind',
    `${attackerCommander?.id || 'anon'}:${defenderCommander?.id || 'anon'}:${terrain}`,
    attackerStrength + defenderStrength,
    'wind'
  );
  let wind: BattleWindDirection = 'neutral';
  let windLabel = 'Calm Air';
  if (windRoll < 0.25) {
    wind = 'attacker_tailwind';
    windLabel = 'Attacker Tailwind';
  } else if (windRoll < 0.50) {
    wind = 'defender_tailwind';
    windLabel = 'Defender Tailwind';
  }

  const baseCap = TERRAIN_FRONTAGE_CAPS[terrainKey];
  const atkMartial = attackerCommander?.baseMartial || 10;
  const defMartial = defenderCommander?.baseMartial || 10;
  const atkDocs = getCommanderDoctrines(collectCommanderTraits(attackerCommander));
  const defDocs = getCommanderDoctrines(collectCommanderTraits(defenderCommander));

  const atkMountainBonus = terrainKey === 'mountain_pass'
    ? atkDocs.reduce((s, d) => s + (d.mountainFrontageBonus || 0), 0)
    : 0;
  const defMountainBonus = terrainKey === 'mountain_pass'
    ? defDocs.reduce((s, d) => s + (d.mountainFrontageBonus || 0), 0)
    : 0;

  const atkExpansion = 1 + Math.max(0, atkMartial - 10) * 0.025 + atkMountainBonus;
  const defExpansion = 1 + Math.max(0, defMartial - 10) * 0.025 + defMountainBonus;

  const attackerEffectiveFrontage = Math.min(Math.max(100, attackerStrength), Math.round(baseCap * atkExpansion));
  const defenderEffectiveFrontage = Math.min(Math.max(100, defenderStrength), Math.round(baseCap * defExpansion));

  return {
    terrain,
    terrainKey,
    weather,
    weatherLabel,
    wind,
    windLabel,
    frontageCap: baseCap,
    attackerEffectiveFrontage,
    defenderEffectiveFrontage,
    hasRiverCrossing: terrainKey === 'river_crossing',
  };
}

export function evaluateCommanderWarfareProfile(
  nominalCommander: Character | undefined,
  army?: Army,
  env?: BattlefieldEnvironment,
  world?: WorldState,
  enemyRealmId?: string
): CommanderWarfareProfile {
  const { effectiveCommander: cmd, delegatedFromName } = getActiveArmyCommander(
    nominalCommander,
    army?.realmId,
    world
  );
  const traits = collectCommanderTraits(cmd);
  const doctrines = getCommanderDoctrines(traits);
  const healthEffects = getHealthCombatEffects(cmd);

  const cmdPrestige = getPrestigeRank(cmd?.prestige);
  const martial = cmd?.baseMartial ?? 10;
  const rawProwess = cmd?.baseProwess ?? 10;
  const prowess = Math.max(1, rawProwess + cmdPrestige.knightProwessBonus - healthEffects.prowessPenalty);
  const stewardship = cmd?.baseStewardship ?? 10;
  const intrigue = cmd?.baseIntrigue ?? 10;
  const learning = cmd?.baseLearning ?? 10;
  const diplomacy = cmd?.baseDiplomacy ?? 10;

  const tacticalDiceBonus = Math.round((martial - 10) / 2);
  const frontageExpansionPct = Math.round(Math.max(0, martial - 10) * 2.5);
  const duelDiceBonus = Math.round((prowess - 10) / 2);
  const moraleResilienceBonus = Math.max(
    -4,
    Math.round((prowess - 10) * 0.4 + cmdPrestige.levyMoraleBonusPct * 0.25)
  );
  const deathInjuryRiskMult = prowess >= 14 ? 0.4 : 1.0;

  const doctrineSupplyMult = doctrines.reduce((m, d) => m * d.supplyConsumptionMult, 1.0);
  const stewardshipSupplyReduction = Math.min(0.40, Math.max(0, stewardship - 8) * 0.025);
  const supplyReductionPct = Math.round(
    (1 - (1 - stewardshipSupplyReduction) * doctrineSupplyMult) * 100
  );
  const outOfSupplyGraceMonths =
    1 +
    (stewardship >= 13 ? 1 : 0) +
    doctrines.reduce((s, d) => s + d.outOfSupplyGraceBonusMonths, 0);

  const isGreedy = traits.has('Greedy') || traits.has('Avaricious');
  const equipmentWearMult =
    (stewardship >= 14 ? 0.75 : 1.0) * (isGreedy ? 1.15 : 1.0);

  const ambushDetectBonus = Math.round(Math.max(0, intrigue - 10) * 0.6);
  const counterAmbushPct = Math.min(75, Math.max(0, (intrigue - 10) * 5));

  const docSiegeBonus = doctrines.reduce((s, d) => s + d.siegeSpeedBonus, 0);
  const siegeSpeedBonus = docSiegeBonus + (learning >= 12 ? (learning - 10) * 0.03 : 0);
  const triageRecoveryPct = learning >= 12 ? Math.min(30, 12 + (learning - 12) * 2) : 0;
  const encountered = enemyRealmId ? cmd?.encounteredEnemyRealms?.includes(enemyRealmId) : false;
  const knownEnemyPredictBonus = learning >= 14 && encountered ? 2 : 0;

  const coalitionCohesionBonus = Math.max(0, Math.round((diplomacy - 10) * 0.4));
  const chivalricSurrenderBonusPct = diplomacy >= 14 ? 25 : 0;

  const triggersThreeDaysPlunder = traits.has('Sadistic') || traits.has('Callous');
  const sparesKeepOnSurrender = traits.has('Compassionate') || traits.has('Just') || traits.has('Forgiving');
  const forageStressPenalty = sparesKeepOnSurrender ? 45 : 0;
  const recklessDuelAndPursuit = traits.has('Wrathful') || traits.has('Wroth') || traits.has('Reckless');
  const mastersFabianAndStarvation = traits.has('Patient');
  const skimsReparationsPct = isGreedy ? 0.2 : 0;

  const behaviorTraits = [
    'Brave',
    'Craven',
    'Sadistic',
    'Callous',
    'Compassionate',
    'Just',
    'Wrathful',
    'Wroth',
    'Patient',
    'Greedy',
    'Reckless',
  ].filter((t) => traits.has(t));

  const unlockedFormations: BattleTactic[] = [];
  const recommendedFormations: { tactic: BattleTactic; score: number; reason: string }[] = [];

  for (const doc of Object.values(FORMATION_DOCTRINES)) {
    const check = isFormationUnlocked(doc, cmd, army, env);
    if (check.unlocked) {
      unlockedFormations.push(doc.id);
      let score = (doc.shockDiceMod + doc.skirmishDiceMod) * 3;
      const reasons: string[] = [];
      if (env && doc.favoredTerrains.includes(env.terrainKey)) {
        score += 14;
        reasons.push(`Favored on ${env.terrain}`);
      }
      if (env && doc.favoredWeather.includes(env.weather)) {
        score += 6;
        reasons.push(`Thrives in ${env.weatherLabel}`);
      }
      if (doctrines.some((d) => d.traitName === 'Forder') && env?.hasRiverCrossing) {
        score += 8;
        reasons.push('Forder River Mastery');
      }
      if (traits.has('Patient') && doc.id === 'Fabian Attrition') {
        score += 14;
        reasons.push('Patient Doctrine');
      }
      if (recklessDuelAndPursuit && (doc.id === 'Vanguard Shock' || doc.id === "Boar's Snout Wedge")) {
        score += 10;
        reasons.push('Wrathful Shock Surge');
      }
      if (intrigue >= 14 && doc.id === 'Feigned Retreat') {
        score += 12;
        reasons.push('High-Intrigue Trap');
      }
      if (martial >= 15 && doc.id === 'Echelon / Refused Flank') {
        score += 14;
        reasons.push('Grand Tactician (Martial 15+)');
      }
      if (doc.posture === 'offensive' && (traits.has('Aggressive Attacker') || traits.has('Brave') || doc.id === 'Pincer Envelopment')) {
        score += 7;
        reasons.push('Offensive Doctrine');
      }
      if (doc.posture === 'defensive' && (traits.has('Unyielding Defender') || doc.entrenchedDefense)) {
        score += 7;
        reasons.push('Fortified Defense');
      }
      if (doc.id === 'Hold-the-Bridge Anchor' && env?.hasRiverCrossing) {
        score += 16;
        reasons.push('Chokepoint Mastery');
      }
      if (doc.id === 'Night Escalade Assault' && (intrigue >= 13 || traits.has('Siege Engineer'))) {
        score += 12;
        reasons.push('Pre-Dawn Infiltration');
      }
      recommendedFormations.push({
        tactic: doc.id,
        score,
        reason: reasons.length > 0 ? reasons.join(' · ') : doc.prerequisiteLabel,
      });
    }
  }

  recommendedFormations.sort((a, b) => b.score - a.score);

  return {
    commanderId: cmd?.id,
    commanderName: cmd?.name || 'Field Captain',
    delegatedFromName,
    martial,
    prowess,
    stewardship,
    intrigue,
    learning,
    diplomacy,
    tacticalDiceBonus,
    frontageExpansionPct,
    duelDiceBonus,
    moraleResilienceBonus,
    deathInjuryRiskMult,
    supplyReductionPct,
    outOfSupplyGraceMonths,
    equipmentWearMult,
    ambushDetectBonus,
    counterAmbushPct,
    siegeSpeedBonus,
    triageRecoveryPct,
    knownEnemyPredictBonus,
    coalitionCohesionBonus,
    chivalricSurrenderBonusPct,
    doctrines,
    behaviorTraits,
    healthEffects,
    unlockedFormations,
    recommendedFormations: recommendedFormations.slice(0, 5),
    triggersThreeDaysPlunder,
    sparesKeepOnSurrender,
    forageStressPenalty,
    recklessDuelAndPursuit,
    mastersFabianAndStarvation,
    skimsReparationsPct,
  };
}

export function selectAITactic(params: {
  army?: Army;
  enemyStrength?: number;
  terrain: TerrainType;
  isDefender: boolean;
  commander?: Character;
  enemyPreviousTactic?: BattleTactic;
  weather?: BattleWeatherCondition;
}): BattleTactic {
  const { army, enemyStrength, terrain, isDefender, commander, enemyPreviousTactic, weather } = params;
  const { cav, spear, ranged, inf } = getRegimentRatios(army?.regiments);
  const hasRegs = (army?.regiments?.length || 0) > 0;
  const traits = collectCommanderTraits(commander);
  const doctrines = getCommanderDoctrines(traits);
  const martial = commander?.baseMartial || 10;
  const intrigue = commander?.baseIntrigue || 10;
  const learning = commander?.baseLearning || 10;

  const myStrength = Math.max(1, army?.strength || 500);
  const powerRatio = enemyStrength && enemyStrength > 0 ? myStrength / enemyStrength : 1.0;

  const terrainKey: BattleTerrainKey =
    terrain === 'Mountains'
      ? 'mountain_pass'
      : terrain === 'Forest'
      ? 'dense_forest'
      : terrain === 'Coastal'
      ? 'river_crossing'
      : 'plains_steppe';
  const resolvedWeather: BattleWeatherCondition = weather || 'clear';

  const isAggressive =
    traits.has('Aggressive Attacker') ||
    traits.has('Aggressive') ||
    traits.has('Reckless') ||
    traits.has('Wrathful') ||
    traits.has('Wroth') ||
    traits.has('Brave');
  const isDefensive =
    traits.has('Unyielding Defender') ||
    traits.has('Defensive') ||
    traits.has('Patient') ||
    traits.has('Stubborn');
  const isCautious = traits.has('Craven') || traits.has('Calm') || traits.has('Patient');
  const isStrategist =
    martial >= 15 ||
    traits.has('Brilliant Strategist') ||
    traits.has('Skilled Tactician') ||
    traits.has('Genius');

  let bestTactic: BattleTactic = isDefender ? 'Shieldwall' : 'Standard Line';
  let bestScore = -Infinity;

  for (const doc of Object.values(FORMATION_DOCTRINES)) {
    if (doc.forbiddenTerrains.includes(terrainKey)) continue;
    if (doc.forbiddenWeather.includes(resolvedWeather)) continue;
    if (doc.minMartial && martial < doc.minMartial) continue;
    if (doc.minIntrigue && intrigue < doc.minIntrigue && !doctrines.some((d) => d.enablesFeignedRetreat)) continue;
    if (hasRegs && doc.minRatio) {
      if (doc.minRatio.cavalry && cav < doc.minRatio.cavalry) continue;
      if (doc.minRatio.spear && spear < doc.minRatio.spear) continue;
      if (doc.minRatio.ranged && ranged < doc.minRatio.ranged) continue;
      if (doc.minRatio.infantryOrSpear && inf + spear < doc.minRatio.infantryOrSpear) continue;
      if (doc.minRatio.infantryOrCavalry && inf + cav < doc.minRatio.infantryOrCavalry) continue;
    }

    let score = 0;
    if (doc.favoredTerrains.includes(terrainKey)) score += 18;
    if (doc.favoredWeather.includes(resolvedWeather)) score += 10;

    if (enemyPreviousTactic) {
      if (doc.counters.includes(enemyPreviousTactic)) score += isStrategist || learning >= 14 ? 14 : 9;
      if (doc.counteredBy.includes(enemyPreviousTactic)) score -= 9;
    }

    if (army?.previousTactic === doc.id) score -= 8;

    // Composition & Personality synergy
    if (doc.category === 'Cavalry') score += cav * 32;
    if (doc.category === 'Missile') score += ranged * 32;
    if (doc.category === 'Infantry') score += (inf + spear) * 18;

    // Offensive vs Defensive Posture Selection
    if (!isDefender) {
      if (doc.posture === 'offensive') score += 14 + (powerRatio >= 1.15 ? 8 : 0);
      else if (doc.posture === 'defensive') score -= 10;
    } else {
      if (doc.posture === 'defensive') score += 16 + (powerRatio < 1.05 ? 9 : 0);
      else if (doc.posture === 'offensive') score -= 6;
    }

    if (doc.id === 'Echelon / Refused Flank' && martial >= 15) score += 14;
    if (doc.id === 'Pincer Envelopment' && !isDefender && powerRatio >= 1.1) score += 15;
    if (doc.id === 'Night Escalade Assault' && !isDefender && (intrigue >= 13 || traits.has('Siege Engineer'))) score += 16;
    if (doc.id === 'Armored Shock Breakthrough' && !isDefender && (inf + cav >= 0.35 || isAggressive)) score += 14;
    if (doc.id === 'Bastion Entrenchment' && isDefender && terrainKey !== 'dense_forest') score += 15 + (isDefensive ? 10 : 0);
    if (doc.id === 'Hold-the-Bridge Anchor' && isDefender && (terrainKey === 'river_crossing' || terrainKey === 'mountain_pass')) score += 22;
    if (doc.id === 'Defense in Depth & Counter-Strike' && isDefender && (martial >= 12 || isDefensive)) score += 16;

    if (doc.id === 'Feigned Retreat' && (intrigue >= 14 || doctrines.some((d) => d.enablesFeignedRetreat))) score += 13;
    if (doc.id === 'Ambush & Skirmish' && (terrain === 'Forest' || traits.has('Forest Stalker'))) score += 15;
    if (doc.id === 'Fabian Attrition') score += (powerRatio < 0.78 ? 16 : -4) + (isCautious ? 12 : 0) + (isDefender ? 6 : -10);
    if (doc.id === 'Vanguard Shock' || doc.id === "Boar's Snout Wedge") score += (isAggressive ? 12 : -2) + (powerRatio >= 1.2 ? 8 : -5);
    if (doc.id === 'Shieldwall' || doc.id === 'Schiltron Hedgehog' || doc.id === 'Wagenburg Tabor') {
      score += (isDefensive ? 12 : 0) + (isDefender ? 10 : -4);
    }
    if (doc.id === 'Tercio Pike & Shot' && spear >= 0.2 && ranged >= 0.15) score += 12;

    score +=
      counterUnit(
        'battle_tactic',
        'battle_ai',
        `${commander?.id || 'anon'}:${terrain}:${isDefender ? 'def' : 'atk'}`,
        Math.round(powerRatio * 100),
        doc.id
      ) * 9;

    if (score > bestScore) {
      bestScore = score;
      bestTactic = doc.id;
    }
  }

  return bestTactic;
}

export function pickSmartBattleTactic(
  army: Army | undefined,
  terrain: TerrainType,
  isDefender: boolean,
  commander: Character | undefined,
  enemyPreviousTactic?: BattleTactic,
  enemyStrength?: number,
  weather?: BattleWeatherCondition
): BattleTactic {
  if (army?.isPlayerControlled && army.tactic) return army.tactic;
  return selectAITactic({
    army,
    enemyStrength,
    terrain,
    isDefender,
    commander,
    enemyPreviousTactic: enemyPreviousTactic || army?.previousTactic,
    weather,
  });
}

export function getCommanderBattleModifier(
  cmd: Character | undefined,
  isDefending: boolean,
  terrain?: TerrainType
): number {
  if (!cmd) return 1.0;
  const martial = cmd.baseMartial || 10;
  const intrigue = cmd.baseIntrigue || 10;
  let mod = 1.0 + (martial - 10) * 0.03 + (intrigue - 10) * 0.008;

  const traits = collectCommanderTraits(cmd);
  const doctrines = getCommanderDoctrines(traits);
  const health = getHealthCombatEffects(cmd);

  if (traits.has('Brilliant Strategist')) mod += 0.16;
  else if (traits.has('Skilled Tactician')) mod += 0.10;
  else if (traits.has('Tough Soldier')) mod += 0.05;
  else if (traits.has('Misguided Warrior')) mod -= 0.03;

  if (traits.has('Legendary Blademaster')) mod += 0.08;
  else if (traits.has('Formidable Duelist')) mod += 0.04;

  if (traits.has('Genius')) mod += 0.13;
  else if (traits.has('Intelligent')) mod += 0.08;
  else if (traits.has('Quick')) mod += 0.04;

  if (traits.has('Veteran Commander')) mod += 0.08;
  if (doctrines.some((d) => d.traitName === 'Logistician')) mod += 0.05;
  if (cmd.battleExperience && cmd.battleExperience > 0) {
    mod += Math.min(0.12, cmd.battleExperience * 0.0012);
  }

  if (doctrines.some((d) => d.traitName === 'Aggressive Attacker') && !isDefending) mod += 0.12;
  if (doctrines.some((d) => d.traitName === 'Unyielding Defender') && isDefending) mod += 0.13;

  if (terrain === 'Forest' && doctrines.some((d) => d.traitName === 'Forest Stalker')) mod += 0.14;
  if (terrain === 'Mountains' && doctrines.some((d) => d.traitName === 'Mountaineer')) mod += 0.14;
  if (terrain === 'Plains' && doctrines.some((d) => d.traitName === 'Desert Nomad')) mod += 0.12;
  if (terrain === 'Coastal' && doctrines.some((d) => d.traitName === 'Forder')) mod += 0.10;

  if (traits.has('Brave')) mod += 0.06;
  if (traits.has('Wrathful') && !isDefending) mod += 0.04;
  if (traits.has('Patient') && isDefending) mod += 0.05;
  if (traits.has('Reckless')) mod += isDefending ? -0.05 : 0.07;
  if (traits.has('Craven')) mod -= 0.14;
  if (traits.has('Wounded') || traits.has('Severely Injured')) mod -= 0.07;
  if (health.duelDisabled) mod -= 0.08;
  if (health.commandLocked) mod -= 0.16;

  return Math.max(0.65, Math.min(1.68, mod));
}

// ============================================================================
// 3-PHASE BATTLE ENGINE: SKIRMISH -> 2d10 SHOCK & DUEL -> PURSUIT & HAZARDS
// ============================================================================

export function resolvePhase1SkirmishDice(params: {
  atkDoc: FormationDoctrine;
  defDoc: FormationDoctrine;
  atkProfile: CommanderWarfareProfile;
  defProfile: CommanderWarfareProfile;
  attackerStrength: number;
  defenderStrength: number;
  env: BattlefieldEnvironment;
}): {
  atkSkirmishScore: number;
  defSkirmishScore: number;
  attackerSkirmishLosses: number;
  defenderSkirmishLosses: number;
  summary: string;
} {
  const { atkDoc, defDoc, atkProfile, defProfile, attackerStrength, defenderStrength, env } = params;

  const atkDocMod = atkDoc.skirmishDiceMod - atkProfile.healthEffects.skirmishPenalty;
  const defDocMod = defDoc.skirmishDiceMod - defProfile.healthEffects.skirmishPenalty;

  let atkEnvMod = 0;
  let defEnvMod = 0;
  if (env.weather === 'rain_storm') {
    if (atkDoc.category === 'Missile' && !atkDoc.halvesRainPenalty) atkEnvMod -= 3;
    else if (atkDoc.halvesRainPenalty) atkEnvMod -= 1;
    if (defDoc.category === 'Missile' && !defDoc.halvesRainPenalty) defEnvMod -= 3;
    else if (defDoc.halvesRainPenalty) defEnvMod -= 1;
  }
  if (env.weather === 'fog') {
    if (atkDoc.id === 'Ambush & Skirmish') atkEnvMod += 3;
    if (defDoc.id === 'Ambush & Skirmish') defEnvMod += 3;
  }
  if (env.wind === 'attacker_tailwind' && atkDoc.category === 'Missile') atkEnvMod += 2;
  if (env.wind === 'defender_tailwind' && defDoc.category === 'Missile') defEnvMod += 2;
  if (env.wind === 'defender_tailwind' && atkDoc.category === 'Missile' && !atkDoc.immuneToHeadwind) atkEnvMod -= 1;
  if (env.wind === 'attacker_tailwind' && defDoc.category === 'Missile' && !defDoc.immuneToHeadwind) defEnvMod -= 1;

  if (env.terrainKey === 'dense_forest') {
    atkEnvMod += atkProfile.doctrines.reduce((s, d) => s + (d.forestAmbushBonus || 0), 0);
    defEnvMod += defProfile.doctrines.reduce((s, d) => s + (d.forestAmbushBonus || 0), 0);
  }

  if (atkDoc.id === 'Night Escalade Assault') atkEnvMod += 2;
  if (defDoc.id === 'Night Escalade Assault') defEnvMod += 2;
  if (atkDoc.entrenchedDefense) atkEnvMod += 2;
  if (defDoc.entrenchedDefense) defEnvMod += 2;

  const atkIntrigueCounter = atkDoc.id === 'Ambush & Skirmish' ? -defProfile.ambushDetectBonus : 0;
  const defIntrigueCounter = defDoc.id === 'Ambush & Skirmish' ? -atkProfile.ambushDetectBonus : 0;

  const atkRoll =
    1 +
    Math.floor(
      counterUnit(
        'battle_skirmish',
        'battle_dice',
        `${atkProfile.commanderName}:${defProfile.commanderName}:${env.terrainKey}`,
        attackerStrength + defenderStrength,
        'atk'
      ) * 10
    );
  const defRoll =
    1 +
    Math.floor(
      counterUnit(
        'battle_skirmish',
        'battle_dice',
        `${atkProfile.commanderName}:${defProfile.commanderName}:${env.terrainKey}`,
        attackerStrength + defenderStrength,
        'def'
      ) * 10
    );
  const atkSkirmishScore = atkRoll + atkDocMod + atkEnvMod + atkIntrigueCounter + atkProfile.doctrines.reduce((s, d) => s + d.skirmishBonus, 0);
  const defSkirmishScore = defRoll + defDocMod + defEnvMod + defIntrigueCounter + defProfile.doctrines.reduce((s, d) => s + d.skirmishBonus, 0);

  // Testudo, Bastion Entrenchment, and Night Escalade reduce incoming opening-volley missile attrition
  const atkTakenMult =
    atkDoc.id === 'Testudo Tortoise'
      ? 0.45
      : atkDoc.entrenchedDefense
      ? 0.58
      : atkDoc.id === 'Night Escalade Assault'
      ? 0.65
      : 1.0;
  const defTakenMult =
    defDoc.id === 'Testudo Tortoise'
      ? 0.45
      : defDoc.entrenchedDefense
      ? 0.55
      : defDoc.id === 'Night Escalade Assault'
      ? 0.65
      : 1.0;

  const safeInt = (n: unknown, fallback = 0): number =>
    typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.round(n)) : fallback;
  const safeAtkStr = safeInt(attackerStrength, 0);
  const safeDefStr = safeInt(defenderStrength, 0);
  const safeAtkSk = Number.isFinite(atkSkirmishScore) ? atkSkirmishScore : 0;
  const safeDefSk = Number.isFinite(defSkirmishScore) ? defSkirmishScore : 0;

  const attackerSkirmishLosses = Math.min(
    safeInt(safeAtkStr * 0.12, 0),
    safeInt(safeAtkStr * Math.max(0.015, 0.03 + Math.max(0, safeDefSk - safeAtkSk) * 0.005) * atkTakenMult, 0)
  );
  const defenderSkirmishLosses = Math.min(
    safeInt(safeDefStr * 0.12, 0),
    safeInt(safeDefStr * Math.max(0.015, 0.03 + Math.max(0, safeAtkSk - safeDefSk) * 0.005) * defTakenMult, 0)
  );

  const summary = `Skirmish ${atkSkirmishScore} vs ${defSkirmishScore} (${atkDoc.label} vs ${defDoc.label}; Atk lost ${attackerSkirmishLosses}, Def lost ${defenderSkirmishLosses})`;
  return {
    atkSkirmishScore,
    defSkirmishScore,
    attackerSkirmishLosses,
    defenderSkirmishLosses,
    summary,
  };
}

function mapEnvTerrainToCultureKey(
  terrain: TerrainType,
  terrainKey: BattleTerrainKey
): CultureTerrainKey {
  if (terrain === 'Coastal' || terrainKey === 'river_crossing') return 'Coastal';
  if (terrain === 'Forest' || terrainKey === 'dense_forest') return 'Forest';
  if (terrain === 'Mountains' || terrainKey === 'mountain_pass' || terrainKey === 'rugged_hills') return 'Highlands';
  return 'Plains';
}

export function resolvePhase2ShockClash(params: {
  attackerCommander?: Character;
  defenderCommander?: Character;
  attackerArmy?: Army;
  defenderArmy?: Army;
  atkProfile: CommanderWarfareProfile;
  defProfile: CommanderWarfareProfile;
  atkDoc: FormationDoctrine;
  defDoc: FormationDoctrine;
  env: BattlefieldEnvironment;
  attackerPowerRatio: number;
  enemyEncounteredBefore?: boolean;
  isSiegeDefense?: boolean;
  world: WorldState;
}): {
  shockRoll: ReturnType<typeof rollOpposedBattleDice2d10>;
  atkTotalMod: number;
  defTotalMod: number;
  duelReport?: CommanderDuelReport;
  commanderNotes: string[];
} {
  const {
    attackerCommander,
    defenderCommander,
    attackerArmy,
    defenderArmy,
    atkProfile,
    defProfile,
    atkDoc,
    defDoc,
    env,
    attackerPowerRatio,
    enemyEncounteredBefore,
    isSiegeDefense,
    world,
  } = params;

  const notes: string[] = [];
  if (atkProfile.delegatedFromName) {
    notes.push(`${atkProfile.delegatedFromName} incapable/underage; delegated command to ${atkProfile.commanderName}.`);
  }
  if (defProfile.delegatedFromName) {
    notes.push(`${defProfile.delegatedFromName} incapable/underage; delegated command to ${defProfile.commanderName}.`);
  }

  let atkMod = atkProfile.tacticalDiceBonus + atkDoc.shockDiceMod;
  let defMod = defProfile.tacticalDiceBonus + defDoc.shockDiceMod;

  // Doctrine terrain & weather interaction
  if (atkDoc.favoredTerrains.includes(env.terrainKey)) atkMod += 2;
  if (atkDoc.forbiddenTerrains.includes(env.terrainKey)) atkMod -= 3;
  if (defDoc.favoredTerrains.includes(env.terrainKey)) defMod += 2;
  if (defDoc.forbiddenTerrains.includes(env.terrainKey)) defMod -= 3;

  // River crossing -4 unless Forder
  if (env.hasRiverCrossing) {
    const isForder = atkProfile.doctrines.some((d) => d.negatesRiverPenalty);
    if (isForder) {
      notes.push(`${atkProfile.commanderName} [Forder] bypassed river crossing penalty.`);
    } else {
      atkMod -= 4;
      notes.push(`River Crossing imposed -4 Shock Dice on attacker.`);
    }
  }

  // Mud & Blizzard penalties on Cavalry/Heavy formations
  if (env.weather === 'mud' && (atkDoc.category === 'Cavalry' || atkDoc.id === "Boar's Snout Wedge")) {
    atkMod -= 3;
  }
  if (env.weather === 'mud' && (defDoc.category === 'Cavalry' || defDoc.id === "Boar's Snout Wedge")) {
    defMod -= 3;
  }
  if (env.weather === 'blizzard') {
    if (!atkProfile.doctrines.some((d) => d.negatesBlizzardPenalty)) atkMod -= 2;
    if (!defProfile.doctrines.some((d) => d.negatesBlizzardPenalty)) defMod -= 2;
  }

  // Counter-formation bonus
  if (atkDoc.counters.includes(defDoc.id)) {
    atkMod += 3;
    notes.push(`${atkDoc.label} (${atkDoc.posture}) outmaneuvered and countered ${defDoc.label} (+3 Shock Dice).`);
  } else if (defDoc.counters.includes(atkDoc.id)) {
    defMod += 3;
    notes.push(`${defDoc.label} (${defDoc.posture}) blunted and countered ${atkDoc.label} (+3 Defense Dice).`);
  }

  // Offensive vs Defensive Tactical Field Interactions
  if (defDoc.entrenchedDefense && (defDoc.fortificationBonus || 0) > 0) {
    if (atkDoc.breachesEarthworks || atkProfile.doctrines.some((d) => d.traitName === 'Siege Engineer')) {
      atkMod += 2;
      notes.push(`${atkProfile.commanderName}'s ${atkDoc.label} sappers breached ${defProfile.commanderName}'s prepared ${defDoc.label} obstacles.`);
    } else {
      defMod += Math.min(3, defDoc.fortificationBonus || 1);
      notes.push(`${defDoc.label} earthworks, stakes & ditchworks slowed the ${atkDoc.label} assault (+${Math.min(3, defDoc.fortificationBonus || 1)} Defense Dice).`);
    }
  }
  if (defDoc.id === 'Defense in Depth & Counter-Strike' && (atkDoc.id === 'Vanguard Shock' || atkDoc.id === 'Couched Lance Charge' || atkDoc.id === 'Pincer Envelopment')) {
    defMod += 2;
    notes.push(`${defProfile.commanderName}'s concealed reserve echelon counter-charged spent ${atkDoc.label} columns (+2 Defense Dice).`);
  }
  if (atkDoc.id === 'Night Escalade Assault') {
    atkMod += 2;
    notes.push(`Pre-dawn escalade columns struck before enemy outposts fully formed (+2 Shock Dice).`);
  }

  // Schiltron / Tercio / Wagenburg / Bastion anti-cavalry immunity
  if (defDoc.immuneToCavalry && atkDoc.category === 'Cavalry') {
    defMod += 3;
    atkMod -= 2;
    notes.push(`${defDoc.label} planted pikes and stakes against mounted shock.`);
  }
  if (atkDoc.immuneToCavalry && defDoc.category === 'Cavalry') {
    atkMod += 3;
    defMod -= 2;
  }

  // Learning rematch prediction
  if (atkProfile.knownEnemyPredictBonus > 0 && enemyEncounteredBefore) {
    atkMod += atkProfile.knownEnemyPredictBonus;
    notes.push(`${atkProfile.commanderName} read enemy drum-signals from prior clashes (+${atkProfile.knownEnemyPredictBonus} Dice).`);
  }
  if (defProfile.knownEnemyPredictBonus > 0 && enemyEncounteredBefore) {
    defMod += defProfile.knownEnemyPredictBonus;
    notes.push(`${defProfile.commanderName} anticipated enemy deployment from past campaigns (+${defProfile.knownEnemyPredictBonus} Dice).`);
  }

  // Commander doctrines offense/defense
  atkMod += atkProfile.doctrines.reduce((s, d) => s + d.shockBonus, 0);
  defMod += defProfile.doctrines.reduce((s, d) => s + d.shockBonus + d.defenseBonus, 0);

  // Brave / Craven / Patient
  if (atkProfile.behaviorTraits.includes('Brave')) atkMod += 1;
  if (atkProfile.behaviorTraits.includes('Craven')) atkMod -= 3;
  if (defProfile.behaviorTraits.includes('Brave')) defMod += 1;
  if (defProfile.behaviorTraits.includes('Craven')) defMod -= 3;
  if (defProfile.mastersFabianAndStarvation && defDoc.id === 'Fabian Attrition') defMod += 2;

  // Frontage-adjusted troop ratio edge (±3 max so terrain choke points matter!)
  if (attackerPowerRatio >= 1.35) atkMod += Math.min(3, Math.floor((attackerPowerRatio - 1.0) * 2.5));
  else if (attackerPowerRatio <= 0.72) defMod += Math.min(3, Math.floor((1 / Math.max(0.25, attackerPowerRatio) - 1.0) * 2.5));

  // V17.5 Religion Engine: Holy Zeal & Warfare Taboo Modifiers (strictly attributed to combatant polity faiths!)
  const atkRealm = world.realms?.find((r) => r.id === (attackerArmy?.realmId || attackerCommander?.realmId));
  const defRealm = world.realms?.find((r) => r.id === (defenderArmy?.realmId || defenderCommander?.realmId));
  const atkRel = ReligionEngine.getCompiledReligion(
    world,
    atkRealm?.religionId || atkRealm?.religion || attackerCommander?.realmReligionId
  );
  const defRel = ReligionEngine.getCompiledReligion(
    world,
    defRealm?.religionId || defRealm?.religion || defenderCommander?.realmReligionId
  );

  const atkHasSacredOrder = Boolean(
    attackerArmy?.mercenaryCompanyId &&
      world.sacredOrders?.some((so) => so.mercenaryCompanyId === attackerArmy.mercenaryCompanyId)
  );
  const defHasSacredOrder = Boolean(
    defenderArmy?.mercenaryCompanyId &&
      world.sacredOrders?.some((so) => so.mercenaryCompanyId === defenderArmy.mercenaryCompanyId)
  );
  const battleHoldingId = attackerArmy?.targetHoldingId || defenderArmy?.targetHoldingId;
  const battleHolding = battleHoldingId ? world.holdings?.find((h) => h.id === battleHoldingId) : undefined;
  const targetBurg = battleHolding
    ? world.burgs?.find((b) => b.countyId === battleHolding.provinceId)
    : undefined;
  const defendingOwnHolySite = Boolean(
    defRel &&
      (world.religions || []).some(
        (r) =>
          (r.id === defRel.id || r.name === defRel.name) &&
          targetBurg &&
          r.holySiteBurgId === targetBurg.id
      )
  );
  const atkBs = getBeliefSystem(world, atkRealm?.religionId || atkRealm?.religion || attackerCommander?.realmReligionId);
  const defBs = getBeliefSystem(world, defRealm?.religionId || defRealm?.religion || defenderCommander?.realmReligionId);
  const beliefDist = atkBs && defBs ? computeBeliefDistance(atkBs, defBs) : 1.0;
  const isInterfaithClash = Boolean(atkRel && defRel && atkRel.id !== defRel.id && beliefDist > 0.25);
  const isHereticalHost = Boolean(
    attackerArmy?.claim?.type === 'rebellion' ||
      defenderArmy?.claim?.type === 'rebellion' ||
      /rebel|heret|zealot|conventicle/i.test(`${attackerArmy?.name || ''} ${defenderArmy?.name || ''}`)
  );

  let holyZealAtk = 0;
  let holyZealDef = 0;
  if (isInterfaithClash || isHereticalHost || atkHasSacredOrder || defHasSacredOrder || defendingOwnHolySite) {
    if (atkRel && (isInterfaithClash || isHereticalHost || atkHasSacredOrder)) {
      holyZealAtk = Math.max(0, atkRel.battleZealBonus) * (attackerCommander?.personalityTraits?.includes('Zealous') ? 1.5 : 1.0);
    }
    if (defRel && (isInterfaithClash || isHereticalHost || defHasSacredOrder || defendingOwnHolySite)) {
      const siteBonus = defendingOwnHolySite ? 1 : 0;
      holyZealDef = Math.max(0, defRel.battleZealBonus + siteBonus) * (defenderCommander?.personalityTraits?.includes('Zealous') ? 1.5 : 1.0);
    }
  }
  const atkRegs = attackerArmy?.regiments || [];
  const totalAtkRegCount = atkRegs.reduce((s, r) => s + (r.count || 0), 0);
  const atkArcherCount = atkRegs
    .filter((r) => r.category === 'Ranged')
    .reduce((s, r) => s + (r.count || 0), 0);
  const attackerArcherRatio = totalAtkRegCount > 0 ? atkArcherCount / totalAtkRegCount : 0;
  const isNightBattle = atkDoc.id === 'Ambush & Skirmish' || atkDoc.id === 'Night Escalade Assault' || env.weather === 'fog';
  const isNavalBattle = env.terrain === 'Coastal' || env.hasRiverCrossing;

  if (atkRel?.tabooIds.includes('sacred_season_war') && world.currentSeason === atkRel.holySeason) {
    if (attackerCommander) attackerCommander.piety = Math.max(0, (attackerCommander.piety || 0) - 300);
    holyZealAtk -= 2;
    notes.push(`Sacred ${atkRel.holySeason} Truce breached (${atkRel.name}: -2 Zeal).`);
  }
  if (atkRel?.tabooIds.includes('night_battle') && isNightBattle) {
    holyZealAtk -= 2;
    notes.push(`Night/Ambush taboo violated (${atkRel.name}: -2 Zeal).`);
  }
  if (atkRel?.tabooIds.includes('missile_dishonor') && attackerArcherRatio > 0.2) {
    holyZealAtk -= 1;
    notes.push(`Missile dishonor taboo triggered (${atkRel.name}: -1 Zeal).`);
  }
  if (holyZealAtk > 0 && atkRel) notes.push(`+${Math.round(holyZealAtk)} Holy Zeal [${atkRel.name}]`);
  if (holyZealDef > 0 && defRel) notes.push(`+${Math.round(holyZealDef)} Holy Zeal [${defRel.name}]${defendingOwnHolySite ? ' (Holy Site Defense)' : ''}`);

  if (isInterfaithClash) {
    if (atkHasSacredOrder) {
      holyZealAtk += 2;
      notes.push(`+2 Sacred Order Crusade Zeal`);
    }
    if (defHasSacredOrder) {
      holyZealDef += 2;
      notes.push(`+2 Sacred Order Crusade Zeal`);
    }
  }

  atkMod += Math.round(holyZealAtk);
  defMod += Math.round(holyZealDef);

  // V17.5 Culture Engine: Terrain Heritage, Naval Prowess & Ward-Raised Palace Guard
  const battleTerrain = mapEnvTerrainToCultureKey(env.terrain, env.terrainKey);
  const atkCult = CultureEngine.getCompiledCulture(
    world,
    attackerCommander?.cultureId || attackerCommander?.realmCultureId || atkRealm?.cultureId || atkRealm?.culture
  );
  const defCult = CultureEngine.getCompiledCulture(
    world,
    defenderCommander?.cultureId || defenderCommander?.realmCultureId || defRealm?.cultureId || defRealm?.culture
  );

  const culturalAtkBonus =
    (atkCult?.terrainBonuses[battleTerrain] || 0) +
    (isNavalBattle ? (atkCult?.navalBonus || 0) : 0);
  let culturalDefBonus =
    (defCult?.terrainBonuses[battleTerrain] || 0) +
    (isNavalBattle ? (defCult?.navalBonus || 0) : 0);
  if (isSiegeDefense && defCult?.allowsWardGuard) {
    culturalDefBonus += 1;
  }

  if (culturalAtkBonus > 0 && atkCult) {
    notes.push(`+${Math.round(culturalAtkBonus)} ${battleTerrain} [${atkCult.unitNoun}]`);
  }
  if (culturalDefBonus > 0 && defCult) {
    notes.push(`+${Math.round(culturalDefBonus)} ${battleTerrain} Def [${defCult.unitNoun}]`);
  }

  atkMod += Math.round(culturalAtkBonus);
  defMod += Math.round(culturalDefBonus);

  // Non-noble / civilian rebellion discipline gap in pitched battle
  const atkCiv = getCivilianRebellionDiscipline(attackerArmy, attackerCommander, world);
  const defCiv = getCivilianRebellionDiscipline(defenderArmy, defenderCommander, world);
  if (atkCiv.isCivilian && atkCiv.penaltyMod !== 0) {
    atkMod += atkCiv.penaltyMod;
    notes.push(`${atkCiv.label} lacked professional drill and struggled to hold battle formation.`);
  }
  if (defCiv.isCivilian && defCiv.penaltyMod !== 0) {
    defMod += defCiv.penaltyMod;
    notes.push(`${defCiv.label} lacked professional drill and wavered under organized volley.`);
  }

  // Protracted invading campaign logistics strain (>7 months of active war)
  const atkStrain = Math.max(0, Math.min(1, attackerArmy?.logisticsStrain || 0));
  const defStrain = Math.max(0, Math.min(1, defenderArmy?.logisticsStrain || 0));
  if (atkStrain >= 0.45) {
    const strainPen = atkStrain >= 0.75 ? -2 : -1;
    atkMod += strainPen;
    notes.push(`${atkProfile.commanderName}'s host was worn down by stretched supply lines and prolonged campaign fatigue.`);
  }
  if (defStrain >= 0.45) {
    const strainPen = defStrain >= 0.75 ? -2 : -1;
    defMod += strainPen;
    notes.push(`${defProfile.commanderName}'s host was worn down by stretched supply lines and prolonged campaign fatigue.`);
  }

  const atkCountersDef = atkDoc.counters.includes(defDoc.id);
  const defCountersAtk = defDoc.counters.includes(atkDoc.id);
  const atkUnmitigatedRiver =
    env.hasRiverCrossing && !atkProfile.doctrines.some((d) => d.negatesRiverPenalty);
  const atkBlockedCav = defDoc.immuneToCavalry && atkDoc.category === 'Cavalry';
  const defBlockedCav = atkDoc.immuneToCavalry && defDoc.category === 'Cavalry';

  const atkAdv = atkCountersDef || atkDoc.id === 'Night Escalade Assault' || defBlockedCav;
  const atkDis = atkUnmitigatedRiver || atkBlockedCav || defCountersAtk;
  const defAdv = defCountersAtk || atkBlockedCav;
  const defDis = atkCountersDef || defBlockedCav;

  const attMode = atkAdv && !atkDis ? 'advantage' : atkDis && !atkAdv ? 'disadvantage' : 'normal';
  const defMode = defAdv && !defDis ? 'advantage' : defDis && !defAdv ? 'disadvantage' : 'normal';

  if (attMode === 'advantage') notes.push(`${atkProfile.commanderName} fought with clear tactical advantage.`);
  if (attMode === 'disadvantage') notes.push(`${atkProfile.commanderName} fought at a tactical disadvantage.`);
  if (defMode === 'advantage') notes.push(`${defProfile.commanderName} held a clear tactical advantage.`);
  if (defMode === 'disadvantage') notes.push(`${defProfile.commanderName} fought at a tactical disadvantage.`);

  const shockRoll = rollOpposedBattleDice2d10(atkMod, defMod, undefined, { attMode, defMode });

  // Heroic Commander Duel (very occasional clash; monarchs normally nominate a champion unless choosing rare personal combat)
  let duelReport: CommanderDuelReport | undefined;
  const baseDuelChance =
    0.012 +
    (atkProfile.recklessDuelAndPursuit || defProfile.recklessDuelAndPursuit ? 0.01 : 0) -
    (atkProfile.behaviorTraits.includes('Craven') || defProfile.behaviorTraits.includes('Craven') ? 0.006 : 0);

  if (
    attackerCommander &&
    defenderCommander &&
    worldRand(world, 'battle_duel', `${attackerCommander.id}:${defenderCommander.id}`, 'trigger') <
      Math.max(0.006, Math.min(0.024, baseDuelChance))
  ) {
    const isMonarchChar = (c: Character) =>
      c.role === 'Monarch' || c.titleTier === 'King' || c.titleTier === 'Emperor';

    const resolveDuelCombatant = (
      cmd: Character,
      profile: CommanderWarfareProfile,
      fallbackSideLabel: string
    ): {
      label: string;
      prowess: number;
      injuryMult: number;
      fighterChar: Character | undefined;
    } => {
      const cmdIsMonarch = isMonarchChar(cmd);
      const traits = collectCommanderTraits(cmd);
      const wantsPersonalRoyalDuel =
        cmdIsMonarch &&
        !profile.healthEffects.duelDisabled &&
        !traits.has('Craven') &&
        (traits.has('Brave') ||
          traits.has('Wrathful') ||
          traits.has('Legendary Blademaster') ||
          traits.has('Formidable Duelist') ||
          traits.has('Aggressive Attacker')) &&
        worldRand(world, 'battle_duel', cmd.id, 'royal_personal_duel') < 0.22;

      if (profile.healthEffects.duelDisabled || (cmdIsMonarch && !wantsPersonalRoyalDuel)) {
        const champion = world.characters?.find(
          (c) =>
            c.id !== cmd.id &&
            c.isAlive !== false &&
            c.isImprisoned !== true &&
            (c.age ?? 25) >= 16 &&
            c.realmId === cmd.realmId &&
            (c.role === 'Court Champion' || c.role === 'Marshal' || c.role === 'Captain of the Guard')
        );
        if (champion) {
          return {
            label: `${champion.name} (Champion for ${profile.commanderName})`,
            prowess: champion.baseProwess || 13,
            injuryMult: 0.35,
            fighterChar: champion,
          };
        }
        return {
          label: `${fallbackSideLabel} Champion (for ${profile.commanderName})`,
          prowess: 12,
          injuryMult: 0,
          fighterChar: undefined,
        };
      }

      return {
        label: profile.commanderName,
        prowess: profile.prowess,
        injuryMult: profile.deathInjuryRiskMult,
        fighterChar: cmd,
      };
    };

    const atkDuelist = resolveDuelCombatant(attackerCommander, atkProfile, 'Vanguard');
    const defDuelist = resolveDuelCombatant(defenderCommander, defProfile, 'Garrison');
    const atkChampionName = atkDuelist.label;
    const atkChampionProwess = atkDuelist.prowess;
    const atkInjuryMult = atkDuelist.injuryMult;
    const defChampionName = defDuelist.label;
    const defChampionProwess = defDuelist.prowess;
    const defInjuryMult = defDuelist.injuryMult;

    const duelKey = `${atkDuelist.fighterChar?.id || atkChampionName}:${defDuelist.fighterChar?.id || defChampionName}`;
    const rA =
      atkChampionProwess +
      (1 + Math.floor(worldRand(world, 'battle_duel', duelKey, 'roll_atk') * 10)) +
      (atkProfile.recklessDuelAndPursuit ? 2 : 0) +
      (atkCult?.duelCultureBonus || 0);
    const rD =
      defChampionProwess +
      (1 + Math.floor(worldRand(world, 'battle_duel', duelKey, 'roll_def') * 10)) +
      (defProfile.recklessDuelAndPursuit ? 2 : 0) +
      (defCult?.duelCultureBonus || 0);
    const margin = Math.abs(rA - rD);
    const winnerSide: 'attacker' | 'defender' | 'draw' =
      rA === rD ? 'draw' : rA > rD ? 'attacker' : 'defender';

    let outcome: DuelOutcome = 'Unharmed';
    const loserInjuryRisk = winnerSide === 'attacker' ? defInjuryMult : atkInjuryMult;
    const riskRoll = worldRand(world, 'battle_duel', duelKey, 'injury_risk');
    if (winnerSide !== 'draw' && loserInjuryRisk > 0 && riskRoll < loserInjuryRisk) {
      if (margin >= 9 || ((winnerSide === 'attacker' ? atkProfile : defProfile).recklessDuelAndPursuit && margin >= 7)) outcome = 'Slain';
      else if (margin >= 7 && worldRand(world, 'battle_duel', duelKey, 'maim_check') < 0.55) outcome = 'Maimed';
      else if (margin >= 3) outcome = 'Wounded';
      else outcome = 'Captured';
    } else if (winnerSide !== 'draw' && margin >= 5) {
      outcome = 'Captured';
    }

    const winnerFighter = winnerSide === 'attacker' ? atkDuelist.fighterChar : defDuelist.fighterChar;
    const loserFighter = winnerSide === 'attacker' ? defDuelist.fighterChar : atkDuelist.fighterChar;
    const winnerLabel = winnerSide === 'attacker' ? atkChampionName : defChampionName;
    const loserLabel = winnerSide === 'attacker' ? defChampionName : atkChampionName;
    const winnerRoll = winnerSide === 'attacker' ? rA : rD;
    const loserRoll = winnerSide === 'attacker' ? rD : rA;

    duelReport = {
      occurred: true,
      attackerChampionName: atkChampionName,
      defenderChampionName: defChampionName,
      attackerProwess: atkChampionProwess,
      defenderProwess: defChampionProwess,
      attackerRoll: rA,
      defenderRoll: rD,
      winnerSide,
      margin,
      outcome,
      summary:
        winnerSide === 'draw'
          ? `Duel fought to a bloody standstill between ${atkChampionName} and ${defChampionName}.`
          : `${winnerLabel} (${winnerRoll}) bested ${loserLabel} (${loserRoll}) in single combat (${outcome}).`,
    };

    if (winnerSide !== 'draw' && loserFighter && winnerFighter && outcome !== 'Unharmed') {
      if (outcome === 'Slain') {
        const wasKing = isMonarchChar(loserFighter);
        const death = pickContextualDeathCause(loserFighter, 'war');
        killCharacter(loserFighter, death.cause, world, death.category);
        if (wasKing) {
          maybeAwardEpithet(winnerFighter, 'king_slayer', world);
        }
        registerHouseFeud(
          winnerFighter.houseName,
          loserFighter.houseName,
          `slaying ${loserFighter.name} in battle duel`,
          undefined,
          world,
          wasKing ? 85 : 65
        );
        recordCharacterMemory(winnerFighter, {
          year: world.currentYear,
          type: 'pride',
          label: `Slew ${loserFighter.name}`,
          detail: `Slew ${loserFighter.name} in single combat beneath battle standards.`,
          otherCharacterId: loserFighter.id,
          otherCharacterName: loserFighter.name,
        });
      } else if (outcome === 'Maimed') {
        const existing = collectCommanderTraits(loserFighter);
        const maimPool = ['Maimed Arm', 'Shattered Knee', 'One-Eyed', 'One-Legged', 'Disfigured'].filter(
          (t) => !existing.has(t)
        );
        const chosenMaim =
          maimPool.length > 0
            ? maimPool[Math.floor(worldRand(world, 'battle_duel', loserFighter.id, 'maim_pick') * maimPool.length)]
            : 'Maimed';
        grantCharacterTrait(loserFighter, chosenMaim, 'physicalHealthTraits', { replaceConflicts: true });
        loserFighter.stress = Math.min(300, (loserFighter.stress || 0) + 40);
      } else if (outcome === 'Wounded') {
        grantCharacterTrait(loserFighter, 'Wounded', 'physicalHealthTraits', { replaceConflicts: true });
        loserFighter.stress = Math.min(300, (loserFighter.stress || 0) + 20);
        maybeAwardEpithet(loserFighter, 'scarred', world);
      } else if (outcome === 'Captured') {
        loserFighter.isImprisoned = true;
        const vt = loserFighter.v17Traits || [];
        if (!vt.includes('Imprisoned')) vt.push('Imprisoned');
        loserFighter.v17Traits = vt;
      }
    }
  }

  return {
    shockRoll,
    atkTotalMod: atkMod,
    defTotalMod: defMod,
    duelReport,
    commanderNotes: notes,
  };
}

export function resolvePhase3PursuitAndRetreat(params: {
  attackerWon: boolean;
  atkDoc: FormationDoctrine;
  defDoc: FormationDoctrine;
  atkProfile: CommanderWarfareProfile;
  defProfile: CommanderWarfareProfile;
  env: BattlefieldEnvironment;
  attackerArmy?: Army;
  defenderArmy?: Army;
  attackerCommander?: Character;
  defenderCommander?: Character;
  baseWinnerCasualties: number;
  baseLoserCasualties: number;
}): {
  finalAtkCasualties: number;
  finalDefCasualties: number;
  attackerMoraleDelta: number;
  defenderMoraleDelta: number;
  attackerRetreatRetention: number;
  defenderRetreatRetention: number;
  retreatHazards: string[];
  summary: string;
} {
  const {
    attackerWon,
    atkDoc,
    defDoc,
    atkProfile,
    defProfile,
    env,
    attackerCommander,
    defenderCommander,
    baseWinnerCasualties,
    baseLoserCasualties,
  } = params;

  const retreatHazards: string[] = [];
  let atkCas = baseWinnerCasualties;
  let defCas = baseLoserCasualties;
  if (!attackerWon) {
    atkCas = baseLoserCasualties;
    defCas = baseWinnerCasualties;
  }

  const loserProfile = attackerWon ? defProfile : atkProfile;
  const winnerProfile = attackerWon ? atkProfile : defProfile;
  const loserDoc = attackerWon ? defDoc : atkDoc;
  const winnerDoc = attackerWon ? atkDoc : defDoc;

  // Feigned Retreat trap: Wrathful victor chasing a Feigned Retreat suffers sharp counter-ambush losses
  if (loserDoc.enablesFeignedRetreat && winnerProfile.recklessDuelAndPursuit) {
    const trapTax = Math.round((attackerWon ? atkCas : defCas) * 0.45) + 40;
    if (attackerWon) atkCas += trapTax;
    else defCas += trapTax;
    retreatHazards.push(
      `${winnerProfile.commanderName} [Wrathful] pursued ${loserProfile.commanderName}'s Feigned Retreat straight into a counter-ambush (+${trapTax} victor casualties)!`
    );
  }

  // Defense in Depth reserve counter-charge punishes overextended offensive shock winners
  if (
    loserDoc.id === 'Defense in Depth & Counter-Strike' &&
    winnerDoc.posture === 'offensive'
  ) {
    const counterTax = Math.round((attackerWon ? atkCas : defCas) * 0.30) + 28;
    if (attackerWon) atkCas += counterTax;
    else defCas += counterTax;
    retreatHazards.push(
      `${loserProfile.commanderName}'s hidden second-line reserves counter-struck ${winnerProfile.commanderName}'s blown vanguard (+${counterTax} victor casualties).`
    );
  }

  // Retreat Retention & Pursuit drag
  let loserRetention = loserDoc.retreatRetention;
  if (loserDoc.entrenchedDefense && !winnerDoc.breachesEarthworks) {
    loserRetention = Math.min(0.92, loserRetention + 0.05);
    retreatHazards.push(
      `${loserProfile.commanderName}'s ${loserDoc.label} earthworks screened an orderly withdrawal (${Math.round(loserRetention * 100)}% cohesion preserved).`
    );
  }
  if (winnerDoc.id === 'Pincer Envelopment' && winnerDoc.pursuitDiceMod >= 3) {
    loserRetention = Math.max(0.32, loserRetention - 0.10);
    retreatHazards.push(
      `${winnerProfile.commanderName}'s Pincer Envelopment closed the flanks, cutting off ${loserProfile.commanderName}'s retreat roads.`
    );
  }
  if (loserProfile.behaviorTraits.includes('Craven')) {
    loserRetention = Math.max(0.35, loserRetention - 0.14);
    retreatHazards.push(`${loserProfile.commanderName} [Craven] broke early, triggering a disorderly rout.`);
  }
  // Civilian / non-noble rebellions lack formation discipline, rout harder, and suffer heavier casualties against regulars
  const atkCivP3 = getCivilianRebellionDiscipline(params.attackerArmy, attackerCommander);
  const defCivP3 = getCivilianRebellionDiscipline(params.defenderArmy, defenderCommander);
  const loserCivP3 = attackerWon ? defCivP3 : atkCivP3;
  const winnerDocP3 = attackerWon ? atkDoc : defDoc;
  if (atkCivP3.isCivilian && !defCivP3.isCivilian) {
    const extraMult = defDoc.category === 'Cavalry' ? Math.max(atkCivP3.casualtyMult, 1.45) : atkCivP3.casualtyMult;
    atkCas = Math.round(atkCas * extraMult);
  } else if (defCivP3.isCivilian && !atkCivP3.isCivilian) {
    const extraMult = atkDoc.category === 'Cavalry' ? Math.max(defCivP3.casualtyMult, 1.45) : defCivP3.casualtyMult;
    defCas = Math.round(defCas * extraMult);
  }
  if (loserCivP3.isCivilian && loserCivP3.retentionPenalty > 0) {
    loserRetention = Math.max(0.24, loserRetention - loserCivP3.retentionPenalty);
    retreatHazards.push(
      `${loserCivP3.label} broke ranks in panic against disciplined ${winnerDocP3.category === 'Cavalry' ? 'cavalry pursuit' : 'professional soldiers'}, scattering across the countryside.`
    );
  }
  if (winnerDoc.pursuitDiceMod >= 3 || winnerProfile.recklessDuelAndPursuit) {
    loserRetention = Math.max(0.35, loserRetention - 0.08);
  }

  // River Crossing drowning hazard (60% penalty on panicked crossing unless Forder or Hold-the-Bridge Anchor)
  if (
    env.hasRiverCrossing &&
    !loserProfile.doctrines.some((d) => d.negatesRiverDrowning) &&
    loserDoc.id !== 'Hold-the-Bridge Anchor'
  ) {
    const drownExtra = Math.round((attackerWon ? defCas : atkCas) * 0.60);
    if (attackerWon) defCas += drownExtra;
    else atkCas += drownExtra;
    retreatHazards.push(`River Crossing Rout: ${drownExtra} retreating troops swept away by current.`);
  }

  // Blizzard freeze & Frail collapse hazard
  if (env.weather === 'blizzard') {
    if (!loserProfile.doctrines.some((d) => d.negatesBlizzardPenalty)) {
      const frostCas = Math.round((attackerWon ? defCas : atkCas) * 0.25);
      if (attackerWon) defCas += frostCas;
      else atkCas += frostCas;
      retreatHazards.push(`Blizzard Exposure inflicted ${frostCas} frostbite losses on retreating columns.`);
    }
    if (
      attackerCommander &&
      atkProfile.healthEffects.doubleFatigue &&
      counterUnit('battle_weather', 'collapse', attackerCommander.id, atkCas + defCas, 'atk_blizzard') <
        atkProfile.healthEffects.weatherCollapseRisk
    ) {
      attackerCommander.stress = Math.min(300, (attackerCommander.stress || 0) + 35);
      retreatHazards.push(`${atkProfile.commanderName} collapsed from blizzard exhaustion.`);
    }
    if (
      defenderCommander &&
      defProfile.healthEffects.doubleFatigue &&
      counterUnit('battle_weather', 'collapse', defenderCommander.id, atkCas + defCas, 'def_blizzard') <
        defProfile.healthEffects.weatherCollapseRisk
    ) {
      defenderCommander.stress = Math.min(300, (defenderCommander.stress || 0) + 35);
      retreatHazards.push(`${defProfile.commanderName} collapsed from blizzard exhaustion.`);
    }
  }

  const attackerMoraleDelta = attackerWon ? 6 + atkProfile.moraleResilienceBonus : -18 + atkProfile.moraleResilienceBonus;
  const defenderMoraleDelta = !attackerWon ? 6 + defProfile.moraleResilienceBonus : -18 + defProfile.moraleResilienceBonus;

  return {
    finalAtkCasualties: atkCas,
    finalDefCasualties: defCas,
    attackerMoraleDelta,
    defenderMoraleDelta,
    attackerRetreatRetention: attackerWon ? atkDoc.retreatRetention : loserRetention,
    defenderRetreatRetention: !attackerWon ? defDoc.retreatRetention : loserRetention,
    retreatHazards,
    summary: `Pursuit: ${winnerDoc.label} (${winnerProfile.commanderName}) pressed ${loserProfile.commanderName} (${Math.round(loserRetention * 100)}% retreat cohesion)`,
  };
}

export function resolveBattleRoundWithDice(params: {
  attackerArmy?: Army;
  defenderArmy?: Army;
  attackerStrength: number;
  defenderStrength: number;
  attackerTactic: BattleTactic;
  defenderTactic: BattleTactic;
  terrain: TerrainType;
  attackerCommander?: Character;
  defenderCommander?: Character;
  world: WorldState;
  roundNumber?: number;
  waypointTerrainLabel?: string;
  hasRiverCell?: boolean;
  isSiegeDefense?: boolean;
}): {
  attackerWon: boolean;
  atkCasualties: number;
  defCasualties: number;
  atkTriageRecovered: number;
  defTriageRecovered: number;
  atkProfile: CommanderWarfareProfile;
  defProfile: CommanderWarfareProfile;
  roundReport: BattleRoundReport;
  tacticalSummary: string;
} {
  const {
    attackerArmy,
    defenderArmy,
    attackerStrength,
    defenderStrength,
    attackerTactic,
    defenderTactic,
    terrain,
    attackerCommander,
    defenderCommander,
    world,
    roundNumber = 1,
    waypointTerrainLabel,
    hasRiverCell,
    isSiegeDefense,
  } = params;

  const { effectiveCommander: atkCmd } = getActiveArmyCommander(attackerCommander, attackerArmy?.realmId, world);
  const { effectiveCommander: rawDefCmd } = getActiveArmyCommander(
    defenderCommander,
    defenderArmy?.realmId,
    world,
    atkCmd?.id
  );
  const defCmd = rawDefCmd && atkCmd && rawDefCmd.id === atkCmd.id ? undefined : rawDefCmd;
  const safeDefenderInput =
    defenderCommander && atkCmd && defenderCommander.id === atkCmd.id ? defCmd : defenderCommander;

  const env = buildBattlefieldEnvironment({
    terrain,
    attackerStrength,
    defenderStrength,
    attackerCommander: atkCmd,
    defenderCommander: defCmd,
    season: world.currentSeason,
    worldWeather: world.activeWeather,
    waypointTerrainLabel,
    hasRiverCell,
  });

  const atkDoc = getFormationDoctrine(attackerTactic);
  const defDoc = getFormationDoctrine(defenderTactic);
  const atkProfile = evaluateCommanderWarfareProfile(atkCmd, attackerArmy, env, world, defenderArmy?.realmId || defCmd?.realmId);
  const defProfile = evaluateCommanderWarfareProfile(defCmd || safeDefenderInput, defenderArmy, env, world, attackerArmy?.realmId || atkCmd?.realmId);

  const p1 = resolvePhase1SkirmishDice({
    atkDoc,
    defDoc,
    atkProfile,
    defProfile,
    attackerStrength: env.attackerEffectiveFrontage,
    defenderStrength: env.defenderEffectiveFrontage,
    env,
  });

  const effAtk = Math.max(50, env.attackerEffectiveFrontage - p1.attackerSkirmishLosses);
  const effDef = Math.max(50, env.defenderEffectiveFrontage - p1.defenderSkirmishLosses);
  const ratio = effAtk / Math.max(1, effDef);

  const p2 = resolvePhase2ShockClash({
    attackerCommander: atkCmd,
    defenderCommander: defCmd,
    attackerArmy,
    defenderArmy,
    atkProfile,
    defProfile,
    atkDoc,
    defDoc,
    env,
    attackerPowerRatio: ratio,
    enemyEncounteredBefore: Boolean(
      (defCmd?.realmId && atkCmd?.encounteredEnemyRealms?.includes(defCmd.realmId)) ||
      (atkCmd?.realmId && defCmd?.encounteredEnemyRealms?.includes(atkCmd.realmId))
    ),
    isSiegeDefense,
    world,
  });

  const atkWeighted = effAtk * atkDoc.atkMult * (atkDoc.offensivePowerMod ?? 1.0) * p2.shockRoll.attDamageMult;
  const defWeighted = effDef * defDoc.defMult * (defDoc.defensiveAnchorMod ?? 1.0) * p2.shockRoll.defDamageMult;
  const attackerWon = p2.shockRoll.margin >= 2 ? true : p2.shockRoll.margin <= -2 ? false : atkWeighted >= defWeighted;

  const winnerFrontage = attackerWon ? effAtk : effDef;
  const loserFrontage = attackerWon ? effDef : effAtk;
  const winnerDoc = attackerWon ? atkDoc : defDoc;
  const loserDoc = attackerWon ? defDoc : atkDoc;

  const winnerShockCas = Math.round(winnerFrontage * (attackerWon ? p2.shockRoll.attCasualtyRatio : p2.shockRoll.defCasualtyRatio) * winnerDoc.casualtyTakenMod);
  const loserShockCas = Math.round(loserFrontage * (attackerWon ? p2.shockRoll.defCasualtyRatio : p2.shockRoll.attCasualtyRatio) * loserDoc.casualtyTakenMod);

  const p3 = resolvePhase3PursuitAndRetreat({
    attackerWon,
    atkDoc,
    defDoc,
    atkProfile,
    defProfile,
    env,
    attackerArmy,
    defenderArmy,
    attackerCommander: atkCmd,
    defenderCommander: defCmd,
    baseWinnerCasualties: winnerShockCas + (attackerWon ? p1.attackerSkirmishLosses : p1.defenderSkirmishLosses),
    baseLoserCasualties: loserShockCas + (attackerWon ? p1.defenderSkirmishLosses : p1.attackerSkirmishLosses),
  });

  // Learning field hospital triage recovery
  const atkTriageRecovered = atkProfile.triageRecoveryPct > 0
    ? Math.round((p3.finalAtkCasualties * atkProfile.triageRecoveryPct) / 100)
    : 0;
  const defTriageRecovered = defProfile.triageRecoveryPct > 0
    ? Math.round((p3.finalDefCasualties * defProfile.triageRecoveryPct) / 100)
    : 0;

  const atkCasualties = Math.min(attackerStrength, Math.max(0, p3.finalAtkCasualties - atkTriageRecovered));
  const defCasualties = Math.min(defenderStrength, Math.max(0, p3.finalDefCasualties - defTriageRecovered));

  // Build deep, vivid 3-phase battle narration
  const atkName = atkProfile.commanderName || 'the attacking commander';
  const defName = defProfile.commanderName || 'the defending commander';
  const atkExec = atkDoc.tacticalExecutionProse || `formed up in ${atkDoc.label.toLowerCase()}`;
  const defExec = defDoc.tacticalExecutionProse || `held position in ${defDoc.label.toLowerCase()}`;
  const terrainDesc =
    env.terrainKey === 'mountain_pass'
      ? 'narrow mountain pass'
      : env.terrainKey === 'dense_forest'
      ? 'timber-choked forest approaches'
      : env.terrainKey === 'river_crossing'
      ? 'contested river ford'
      : env.terrainKey === 'rugged_hills'
      ? 'broken ridge slopes'
      : 'open rolling plains';

  const safeAtkSkLoss = Number.isFinite(p1.attackerSkirmishLosses) ? Math.max(0, Math.round(p1.attackerSkirmishLosses)) : 0;
  const safeDefSkLoss = Number.isFinite(p1.defenderSkirmishLosses) ? Math.max(0, Math.round(p1.defenderSkirmishLosses)) : 0;
  const skirmishEdgeNote =
    p1.atkSkirmishScore >= p1.defSkirmishScore + 3
      ? `${atkName}'s vanguard seized early missile supremacy, dropping ${safeDefSkLoss} defenders before the main clash.`
      : p1.defSkirmishScore >= p1.atkSkirmishScore + 3
      ? `${defName}'s outriders and screeners raked the advancing columns, cutting down ${safeAtkSkLoss} attackers during the approach.`
      : `Vanguard bowmen and outriders traded bitter opening volleys across the ${terrainDesc}, costing ${safeAtkSkLoss} attackers and ${safeDefSkLoss} defenders.`;

  const phase1Narrative = `Under ${env.weatherLabel.toLowerCase()} with ${env.windLabel.toLowerCase()} along the ${terrainDesc} (frontage capped at ${env.frontageCap.toLocaleString()} abreast), ${atkName} ordered an offensive ${atkDoc.label} posture—${atkExec}—while ${defName} anchored the ground in ${defDoc.label} (${defDoc.posture}), ${defExec}. ${skirmishEdgeNote}`;

  const variantSeed = `${roundNumber}|${atkName}|${defName}|${env.terrainKey}|${p2.shockRoll.margin}`;
  let variantHash = 2166136261;
  for (let i = 0; i < variantSeed.length; i++) {
    variantHash ^= variantSeed.charCodeAt(i);
    variantHash = Math.imul(variantHash, 16777619);
  }
  const pickVariant = (pool: string[], salt: number): string =>
    pool[Math.abs((variantHash + salt * 2654435761) | 0) % pool.length];

  const shockVerb =
    Math.abs(p2.shockRoll.margin) >= 7
      ? pickVariant(
          [
            'shattered with thunderous finality',
            'cracked wide open beneath an unstoppable surge',
            'collapsed outright under crushing shock',
            'splintered in a single decisive crash of steel',
          ],
          1
        )
      : Math.abs(p2.shockRoll.margin) >= 3
      ? pickVariant(
          [
            'turned decisively after ferocious hand-to-hand fighting',
            'bent and broke following a brutal push of pikes',
            'tilted hard after an hour of breathless melee',
            'yielded ground as exhausted flanks gave way',
          ],
          2
        )
      : pickVariant(
          [
            'ground into a desperate shield-against-shield slugging match',
            'locked in an agonizing contest of attrition across the mud',
            'swayed back and forth in bloody, stubborn deadlock',
            'held blade-to-blade until nerve alone decided the ridge',
          ],
          3
        );
  const ensureSentenceEnd = (txt: string): string => {
    const trimmed = txt.trim();
    if (!trimmed) return '';
    return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
  };
  const absShockMargin = Math.abs(p2.shockRoll.margin);
  const verdictConsistentTierLabel =
    absShockMargin >= 7
      ? attackerWon ? 'Decisive Breakthrough' : 'Decisive Repulse'
      : absShockMargin >= 2
      ? attackerWon ? 'Tactical Victory' : 'Tactical Repulse'
      : attackerWon ? 'Hard-Fought Victory (Weight of Arms)' : 'Hard-Fought Hold (Weight of Arms)';
  const shockRollDisplay =
    (p2.shockRoll.margin < 0 && attackerWon) || (p2.shockRoll.margin > 0 && !attackerWon)
      ? `${verdictConsistentTierLabel}; roll ${p2.shockRoll.attTotal} vs ${p2.shockRoll.defTotal}, decided by frontage & doctrine`
      : p2.shockRoll.summary;
  const notableFactor = p2.commanderNotes[0] ? ` ${ensureSentenceEnd(p2.commanderNotes[0])}` : '';
  const duelText = p2.duelReport ? ` Amid flying splinters, ${ensureSentenceEnd(p2.duelReport.summary)}` : '';
  const phase2Narrative = `At the center shock, the opposing banners ${shockVerb} (${shockRollDisplay}).${notableFactor}${duelText}`;

  const winnerName = attackerWon ? atkName : defName;
  const loserName = attackerWon ? defName : atkName;
  const winnerDocLabel = attackerWon ? atkDoc.label : defDoc.label;
  const loserRetentionPct = Math.round((attackerWon ? p3.defenderRetreatRetention : p3.attackerRetreatRetention) * 100);
  const triageTotal = atkTriageRecovered + defTriageRecovered;
  const hazardText = p3.retreatHazards.length > 0 ? ` ${p3.retreatHazards.map(ensureSentenceEnd).join(' ')}` : '';
  const triageText = triageTotal > 0 ? ` Field surgeons and chirurgeons salvaged ${triageTotal.toLocaleString()} wounded from death.` : '';
  const retreatClause = pickVariant(
    [
      `yielded the field at ${loserRetentionPct}% retreat cohesion.`,
      `quit the ground with ${loserRetentionPct}% of their line still intact.`,
      `pulled back in bruised order at ${loserRetentionPct}% cohesion.`,
      `fell back from the crest holding ${loserRetentionPct}% cohesion.`,
    ],
    4
  );
  const phase3Narrative = `${winnerName} pressed the ${winnerDocLabel} advantage as ${loserName}'s battered banners ${retreatClause}${hazardText}${triageText}`;

  const turningPointSummary =
    p2.commanderNotes.length > 1
      ? p2.commanderNotes[1]
      : p3.retreatHazards.length > 0
      ? p3.retreatHazards[0]
      : `${winnerDoc.label} outlasted ${loserDoc.label} across ${env.terrain} (${verdictConsistentTierLabel})`;

  const heroicDeeds: string[] = [];
  if (p2.duelReport) heroicDeeds.push(p2.duelReport.summary);
  for (const n of p2.commanderNotes.slice(0, 2)) heroicDeeds.push(n);

  const strategicImpactNote = attackerWon
    ? `${atkName} carried the field (${defCasualties.toLocaleString()} enemy fallen to ${atkCasualties.toLocaleString()} lost), opening the road forward.`
    : `${defName}'s ${defDoc.label} held firm (${atkCasualties.toLocaleString()} attackers felled to ${defCasualties.toLocaleString()} defenders), denying the advance.`;

  const tacticalNarrative = `${phase1Narrative} ${phase2Narrative} ${phase3Narrative}`;

  const roundReport: BattleRoundReport = {
    roundNumber,
    environment: env,
    attackerPosture: atkDoc.posture,
    defenderPosture: defDoc.posture,
    attackerTotalDiceMod: p2.atkTotalMod,
    defenderTotalDiceMod: p2.defTotalMod,
    skirmishPhaseSummary: p1.summary,
    phase1Narrative,
    attackerSkirmishLosses: p1.attackerSkirmishLosses,
    defenderSkirmishLosses: p1.defenderSkirmishLosses,
    shockRollSummary: p2.shockRoll.summary,
    phase2Narrative,
    shockAttackerRoll: p2.shockRoll.attRoll,
    shockDefenderRoll: p2.shockRoll.defRoll,
    shockAttackerTotal: p2.shockRoll.attTotal,
    shockDefenderTotal: p2.shockRoll.defTotal,
    shockMargin: p2.shockRoll.margin,
    shockTierLabel: verdictConsistentTierLabel,
    duelReport: p2.duelReport,
    pursuitPhaseSummary: p3.summary,
    phase3Narrative,
    turningPointSummary,
    tacticalNarrative,
    heroicDeeds: heroicDeeds.length > 0 ? heroicDeeds : undefined,
    strategicImpactNote,
    attackerMoraleDelta: p3.attackerMoraleDelta,
    defenderMoraleDelta: p3.defenderMoraleDelta,
    attackerRetreatRetention: p3.attackerRetreatRetention,
    defenderRetreatRetention: p3.defenderRetreatRetention,
    retreatHazards: p3.retreatHazards,
    commanderNotes: p2.commanderNotes,
  };

  const cultOrZealNote = p2.commanderNotes.find(
    (n) => n.includes('[') || n.includes('Zeal') || n.includes('taboo')
  );
  return {
    attackerWon,
    atkCasualties,
    defCasualties,
    atkTriageRecovered,
    defTriageRecovered,
    atkProfile,
    defProfile,
    roundReport,
    tacticalSummary: `${atkDoc.label} (${atkDoc.posture}) vs ${defDoc.label} (${defDoc.posture}) · ${turningPointSummary} · ${env.weatherLabel}${cultOrZealNote ? ` · ${cultOrZealNote}` : ''}`,
  };
}

export function resolvePostBattleCharacterEvolution(params: {
  commander: Character | undefined;
  enemyRealmId?: string;
  won: boolean;
  isDefending: boolean;
  ownLossRatio: number;
  enemyCasualties: number;
  terrainKey: BattleTerrainKey;
  battleName: string;
  isSiege?: boolean;
  world: WorldState;
}): string[] {
  const {
    commander,
    enemyRealmId,
    won,
    isDefending,
    ownLossRatio,
    enemyCasualties,
    terrainKey,
    battleName,
    isSiege,
    world,
  } = params;
  const notes: string[] = [];
  if (!commander || commander.isAlive === false) return notes;

  if (enemyRealmId) {
    const prev = commander.encounteredEnemyRealms || [];
    if (!prev.includes(enemyRealmId)) {
      commander.encounteredEnemyRealms = [...prev, enemyRealmId].slice(-12);
    }
  }

  commander.battlesFought = (commander.battlesFought || 0) + 1;
  if (won) commander.battlesWon = (commander.battlesWon || 0) + 1;
  applyEventAppraisal(
    commander,
    {
      tick: (world.currentYear || 1042) * 12 + (world.month || 1),
      valence: won ? 0.75 : -0.7,
      agency: 0.7,
      expectancyViolation: Math.min(1, ownLossRatio * 1.8),
      isReward: won,
      isLoss: !won,
      isThreat: !won,
      isIllnessOrWound: ownLossRatio >= 0.25,
    },
    world
  );

  const prevXp = commander.battleExperience || 0;
  const xpGain = won ? 25 + Math.min(20, Math.floor(enemyCasualties / 75)) : 12;
  commander.battleExperience = prevXp + xpGain;
  commander.prestige = (commander.prestige || 0) + (won ? 55 : 12);

  if (won && terrainKey === 'river_crossing') {
    commander.riverBattlesWon = (commander.riverBattlesWon || 0) + 1;
  }
  if (won && isSiege) {
    commander.siegesWon = (commander.siegesWon || 0) + 1;
  }

  const prevTier = Math.floor(prevXp / 50);
  const nextTier = Math.floor(commander.battleExperience / 50);
  if (nextTier > prevTier) {
    commander.baseMartial = Math.min(28, (commander.baseMartial || 10) + 1);
    if (won) commander.baseProwess = Math.min(26, (commander.baseProwess || 10) + 1);
    const note = `${commander.name} grew seasoned in command (+1 Martial${won ? ', +1 Prowess' : ''})`;
    notes.push(note);
    commander.warTraitEvents = [`[${world.currentYear}] ${note}`, ...(commander.warTraitEvents || [])].slice(0, 12);
  }

  const addTrait = (
    trait: string,
    bucket: 'commanderTraits' | 'personalityTraits' | 'physicalHealthTraits',
    reason: string,
    replaceConflicts = false
  ) => {
    const res = grantCharacterTrait(commander, trait, bucket, { replaceConflicts });
    if (res.added) {
      const note = `${commander.name} gained [${trait}] (${reason})`;
      notes.push(note);
      commander.warTraitEvents = [`[${world.currentYear}] ${note}`, ...(commander.warTraitEvents || [])].slice(0, 12);
    }
  };

  // Doctrine unlocks based on concrete battlefield milestones
  if ((commander.riverBattlesWon || 0) >= 2) {
    addTrait('Forder', 'commanderTraits', `${commander.riverBattlesWon} river crossing wins`);
  }
  if ((commander.siegesWon || 0) >= 3) {
    addTrait('Siege Engineer', 'commanderTraits', `${commander.siegesWon} sieges carried`);
  }
  if (won && isDefending && (commander.battleExperience || 0) >= 50) {
    addTrait('Unyielding Defender', 'commanderTraits', `defended ${battleName}`);
  }
  if (commander.battlesFought >= 3) {
    addTrait('Veteran Commander', 'commanderTraits', `${commander.battlesFought} battles fought`);
  }

  if (won && worldRand(world, 'battle_evo', commander.id, `terrain:${battleName}`) < 0.30) {
    if (terrainKey === 'dense_forest') addTrait('Forest Stalker', 'commanderTraits', `victory in ${battleName}`);
    else if (terrainKey === 'mountain_pass') addTrait('Mountaineer', 'commanderTraits', `victory at ${battleName}`);
    else if (terrainKey === 'plains_steppe') addTrait('Desert Nomad', 'commanderTraits', `open maneuver at ${battleName}`);
  }

  // Diversified, very occasional anatomical battlefield wounds & rare maiming
  if (
    ownLossRatio >= 0.25 &&
    worldRand(world, 'battle_evo', commander.id, `wound_check:${battleName}`) < (won ? 0.06 : 0.14)
  ) {
    const wRoll = worldRand(world, 'battle_evo', commander.id, `wound_type:${battleName}`);
    if (wRoll < 0.56) {
      addTrait('Scarred', 'physicalHealthTraits', `wounded at ${battleName}`);
      maybeAwardEpithet(commander, 'scarred', world);
    } else if (wRoll < 0.68) {
      addTrait('One-Eyed', 'physicalHealthTraits', `lost an eye to arrow/blade at ${battleName}`, true);
      maybeAwardEpithet(commander, 'one_eyed', world);
    } else if (wRoll < 0.79) {
      addTrait('Shattered Knee', 'physicalHealthTraits', `knee shattered in the press at ${battleName}`, true);
    } else if (wRoll < 0.88) {
      addTrait('Maimed Arm', 'physicalHealthTraits', `sword-arm maimed at ${battleName}`, true);
    } else if (wRoll < 0.94) {
      addTrait('One-Legged', 'physicalHealthTraits', `lost a leg in the rout at ${battleName}`, true);
    } else {
      addTrait('Disfigured', 'physicalHealthTraits', `visage scarred by war-fire at ${battleName}`, true);
    }
  }

  // Dynamic Epithets
  if (
    won &&
    isDefending &&
    ownLossRatio < 0.18 &&
    (commander.battlesWon || 0) >= 2 &&
    worldRand(world, 'battle_evo', commander.id, `gatekeeper:${battleName}`) < 0.35
  ) {
    maybeAwardEpithet(commander, 'gatekeeper', world);
  } else if (!won && ownLossRatio >= 0.35 && collectCommanderTraits(commander).has('Craven')) {
    maybeAwardEpithet(commander, 'hare', world);
  }

  return notes;
}

/**
 * Backward-compatible aggregate strategy evaluator used by legacy callers.
 */
export function evaluateBattleStrategy(params: {
  attackerTactic: BattleTactic;
  defenderTactic: BattleTactic;
  terrain: TerrainType;
  attackerCommander?: Character;
  defenderCommander?: Character;
}): {
  atkMultiplier: number;
  defMultiplier: number;
  atkCasualtyMod: number;
  defCasualtyMod: number;
  weatherCondition: string;
  diceSwingPct: number;
  tacticalSummary: string;
} {
  const atkDef = getActiveBattleTactic(params.attackerTactic);
  const defDef = getActiveBattleTactic(params.defenderTactic);

  let atkTacticMod = atkDef.terrainBonus[params.terrain] || 1.0;
  let defTacticMod = defDef.terrainBonus[params.terrain] || 1.0;
  let counterNote = 'Balanced tactical engagement';

  if (atkDef.counters.includes(params.defenderTactic)) {
    atkTacticMod *= 1.18;
    counterNote = `${atkDef.label} countered ${defDef.label} (+18%)`;
  } else if (defDef.counters.includes(params.attackerTactic)) {
    defTacticMod *= 1.18;
    counterNote = `${defDef.label} countered ${atkDef.label} (+18%)`;
  }

  const weather =
    BATTLE_WEATHER_TABLE[
      Math.floor(
        counterUnit(
          'battle_legacy',
          'weather',
          `${params.attackerTactic}:${params.defenderTactic}:${params.terrain}`,
          (params.attackerCommander?.battlesFought || 0) + (params.defenderCommander?.battlesFought || 0),
          `${params.attackerCommander?.id || 'a'}:${params.defenderCommander?.id || 'd'}`
        ) * BATTLE_WEATHER_TABLE.length
      )
    ];
  const atkCmdMod = getCommanderBattleModifier(params.attackerCommander, false, params.terrain);
  const defCmdMod = getCommanderBattleModifier(params.defenderCommander, true, params.terrain);

  const battleDice = rollOpposedBattleDice();
  const diceSwingPct = battleDice.diceSwingPct;

  const atkMultiplier = atkTacticMod * atkCmdMod * weather.atkMod * battleDice.attackerMultiplier;
  const defMultiplier = defTacticMod * defCmdMod * weather.defMod * battleDice.defenderMultiplier;

  return {
    atkMultiplier,
    defMultiplier,
    atkCasualtyMod: atkDef.casualtyTakenMod,
    defCasualtyMod: defDef.casualtyTakenMod,
    weatherCondition: weather.name,
    diceSwingPct,
    tacticalSummary: `${counterNote} · Weather: ${weather.name}${
      diceSwingPct >= 8
        ? ' · Momentum surged decisively for the vanguard'
        : diceSwingPct <= -8
        ? ' · Fortune tilted sharply toward the defenders'
        : ''
    }`,
  };
}

export interface CivilianRebellionDisciplineInfo {
  isCivilian: boolean;
  discipline: number;       // 0.25 (raw mob) -> 0.85 (veteran-drilled cadre)
  penaltyMod: number;       // negative tactical modifier in battle
  casualtyMult: number;     // > 1.0 extra casualties against professional soldiers
  retentionPenalty: number; // extra cohesion loss during rout/retreat
  label: string;
}

export type CivilianRebellionMeasure =
  | 'show_of_force'
  | 'grain_concessions'
  | 'coopt_ringleaders'
  | 'embed_veterans';

type RebelArmyFields = Army & {
  isCivilianRebellion?: boolean;
  rebellionDiscipline?: number;
  rebellionCohesion?: number;
};

type RebelWarFields = {
  id: string;
  warType?: string;
  attackerFactionName?: string;
  attackerLeaderId?: string;
  defenderLeaderId?: string;
  attackerRealmId?: string;
  defenderRealmId?: string;
  casusBelli?: string;
  isCivilianRebellion?: boolean;
  rebellionDiscipline?: number;
  rebellionCohesion?: number;
  targetHoldingIds?: string[];
  warScore?: number;
};

export function isCivilianRebellionForce(
  army?: Army,
  commander?: Character,
  world?: WorldState
): boolean {
  if (!army && !commander) return false;
  const rArmy = army as RebelArmyFields | undefined;
  if (rArmy?.isCivilianRebellion === true) return true;
  if (rArmy?.isCivilianRebellion === false) return false;
  const war = army?.warId && world?.activeWars
    ? (world.activeWars.find((w) => w.id === army.warId) as RebelWarFields | undefined)
    : undefined;
  if (war?.isCivilianRebellion === true && !army?.isDefender) return true;
  if (war && (war.warType === 'popular_revolt' || war.warType === 'republic_charter') && !army?.isDefender) {
    return true;
  }
  const labelBlob = `${army?.name || ''} ${army?.commanderName || ''} ${war?.attackerFactionName || ''}`;
  if (/commons levy|civic league|peasant|bread riot|popular uprising|insurgent mob|heretic mob|rioter/i.test(labelBlob)) {
    return true;
  }
  if (
    commander &&
    commander.role === 'Rebel Leader' &&
    commander.isNobleHouse === false &&
    !(commander.commanderTraits && commander.commanderTraits.length >= 2)
  ) {
    return true;
  }
  return false;
}

export function getCivilianRebellionDiscipline(
  army?: Army,
  commander?: Character,
  world?: WorldState
): CivilianRebellionDisciplineInfo {
  const isCiv = isCivilianRebellionForce(army, commander, world);
  if (!isCiv) {
    return {
      isCivilian: false,
      discipline: 1.0,
      penaltyMod: 0,
      casualtyMult: 1.0,
      retentionPenalty: 0,
      label: commander?.name || army?.name || 'Regular host',
    };
  }
  const rArmy = army as RebelArmyFields | undefined;
  const war = army?.warId && world?.activeWars
    ? (world.activeWars.find((w) => w.id === army.warId) as RebelWarFields | undefined)
    : undefined;
  const isCivic = /civic league|guild|burgher/i.test(`${army?.name || ''} ${war?.attackerFactionName || ''}`) || war?.warType === 'republic_charter';
  const rawDisc =
    rArmy?.rebellionDiscipline ??
    war?.rebellionDiscipline ??
    (isCivic ? 0.58 : 0.34);
  const cmdBonus = Math.min(0.18, (commander?.commanderTraits?.length || 0) * 0.08);
  const discipline = Math.max(0.25, Math.min(0.88, rawDisc + cmdBonus));
  const penaltyMod = discipline < 0.45 ? -3 : discipline < 0.65 ? -2 : discipline < 0.80 ? -1 : 0;
  const casualtyMult = discipline < 0.45 ? 1.38 : discipline < 0.65 ? 1.24 : discipline < 0.80 ? 1.12 : 1.04;
  const retentionPenalty = discipline < 0.45 ? 0.18 : discipline < 0.65 ? 0.12 : 0.05;
  const label = war?.attackerFactionName || army?.name || (isCivic ? 'Civic militia' : 'Civilian rebel levy');
  return {
    isCivilian: true,
    discipline: Math.round(discipline * 100) / 100,
    penaltyMod,
    casualtyMult,
    retentionPenalty,
    label,
  };
}

/**
 * Directly impacts an active civilian / non-noble rebellion war & its irregular hosts:
 * - 'show_of_force': crackdowns & cavalry sweeps (-22 cohesion, -12% strength, +4 local unrest, +3 tyranny)
 * - 'grain_concessions': relief & charter concessions (costs gold, -28 cohesion, -15 local unrest)
 * - 'coopt_ringleaders': bribe/pardon tribunes (costs gold, -24 cohesion, -0.12 discipline)
 * - 'embed_veterans': disaffected veteran captains drill the rebels (+16 cohesion, +0.18 discipline)
 * Disperses the rebellion cleanly when cohesion drops to <= 12.
 */
export function applyCivilianRebellionMeasure(
  world: WorldState,
  warId: string,
  measure: CivilianRebellionMeasure
): {
  applied: boolean;
  dispersed: boolean;
  cohesion: number;
  discipline: number;
  goldCost: number;
  summary: string;
} {
  const war = (world.activeWars || []).find((w) => w.id === warId) as RebelWarFields | undefined;
  if (!war) {
    return { applied: false, dispersed: false, cohesion: 0, discipline: 0, goldCost: 0, summary: 'No active rebellion found.' };
  }
  const rebelArmies = (world.armies || []).filter((a) => a.warId === warId && !a.isDefender) as RebelArmyFields[];
  const isCivWar =
    war.isCivilianRebellion === true ||
    war.warType === 'popular_revolt' ||
    war.warType === 'republic_charter' ||
    rebelArmies.some((a) => isCivilianRebellionForce(a, undefined, world));
  if (!isCivWar) {
    return { applied: false, dispersed: false, cohesion: 100, discipline: 1, goldCost: 0, summary: 'Target conflict is led by regular noble forces, not a civilian rebellion.' };
  }

  const realm = (world.realms || []).find((r) => r.id === (war.defenderRealmId || war.attackerRealmId));
  const rawHoldingId = war.targetHoldingIds?.[0];
  const cleanBurgId = rawHoldingId ? rawHoldingId.replace(/^holding_/, '') : undefined;
  const seatBurg = cleanBurgId ? (world.burgs || []).find((b) => b.id === cleanBurgId) : undefined;
  const isCivic = war.warType === 'republic_charter' || /civic league/i.test(war.attackerFactionName || '');

  let cohesion = war.rebellionCohesion ?? rebelArmies[0]?.rebellionCohesion ?? (isCivic ? 68 : 52);
  let discipline = war.rebellionDiscipline ?? rebelArmies[0]?.rebellionDiscipline ?? (isCivic ? 0.58 : 0.34);
  let goldCost = 0;
  let summary = '';

  if (measure === 'show_of_force') {
    cohesion = Math.max(0, cohesion - 22);
    for (const a of rebelArmies) {
      a.strength = Math.max(0, Math.round((a.strength || 0) * 0.88));
    }
    if (seatBurg) seatBurg.unrest = Math.min(100, Math.round(((seatBurg.unrest || 0) + 4) * 10) / 10);
    if (realm) realm.tyranny = Math.min(100, Math.round(((realm.tyranny || 0) + 3) * 10) / 10);
    summary = `Mounted patrols and show of force rattled ${war.attackerFactionName || 'the civilian uprising'}, driving cohesion down to ${Math.round(cohesion)}%.`;
  } else if (measure === 'grain_concessions') {
    goldCost = Math.max(30, Math.round(Math.min((realm?.treasury || 0) * 0.12, 180)));
    if (realm) {
      const prevT = realm.treasury || 0;
      const nextT = Math.max(0, Math.round((prevT - goldCost) * 10) / 10);
      const actualPaid = Math.round((prevT - nextT) * 10) / 10;
      realm.treasury = nextT;
      if (actualPaid > 0) recordRealmBudgetExtra(realm, world, 'administrationAndJustice', actualPaid);
    }
    cohesion = Math.max(0, cohesion - 28);
    if (seatBurg) seatBurg.unrest = Math.max(0, Math.round(((seatBurg.unrest || 0) - 15) * 10) / 10);
    summary = `Emergency grain relief and charter concessions (${goldCost}g) drew hungry commons away from ${war.attackerFactionName || 'the uprising'} (cohesion ${Math.round(cohesion)}%).`;
  } else if (measure === 'coopt_ringleaders') {
    goldCost = Math.max(25, Math.round(Math.min((realm?.treasury || 0) * 0.08, 120)));
    if (realm) {
      const prevT = realm.treasury || 0;
      const nextT = Math.max(0, Math.round((prevT - goldCost) * 10) / 10);
      const actualPaid = Math.round((prevT - nextT) * 10) / 10;
      realm.treasury = nextT;
      if (actualPaid > 0) recordRealmBudgetExtra(realm, world, 'diplomacyAndPatronage', actualPaid);
    }
    cohesion = Math.max(0, cohesion - 24);
    discipline = Math.max(0.25, Math.round((discipline - 0.12) * 100) / 100);
    summary = `Secret pardons and coin (${goldCost}g) turned ringleaders inside ${war.attackerFactionName || 'the uprising'}, fracturing its cohesion (${Math.round(cohesion)}%) and drill.`;
  } else {
    // embed_veterans
    cohesion = Math.min(100, cohesion + 16);
    discipline = Math.min(0.85, Math.round((discipline + 0.18) * 100) / 100);
    summary = `Disaffected veteran officers began drilling ${war.attackerFactionName || 'the civilian levy'}, raising cohesion to ${Math.round(cohesion)}% and discipline to ${Math.round(discipline * 100)}%.`;
  }

  war.isCivilianRebellion = true;
  war.rebellionCohesion = cohesion;
  war.rebellionDiscipline = discipline;
  for (const a of rebelArmies) {
    a.isCivilianRebellion = true;
    a.rebellionCohesion = cohesion;
    a.rebellionDiscipline = discipline;
  }

  const dispersed = cohesion <= 12;
  if (dispersed) {
    world.activeWars = (world.activeWars || []).filter((w) => w.id !== warId);
    world.armies = (world.armies || []).filter((a) => a.warId !== warId);
    summary += ` Lacking resolve and organization, ${war.attackerFactionName || 'the rebellion'} dispersed back to its fields and workshops.`;
  }

  if (!world.history) world.history = [];
  pushHistoricalEvent(world, {
    id: `hist_civ_reb_${warId}_${measure}_${world.currentYear || 1042}`,
    year: world.currentYear || 1042,
    title: dispersed
      ? `Civilian Rebellion Dispersed: ${war.attackerFactionName || war.casusBelli || 'Uprising'}`
      : `Rebellion Response: ${war.attackerFactionName || war.casusBelli || 'Uprising'}`,
    category: dispersed ? 'Diplomacy' : 'Dynastic Drama',
    description: summary,
    realmId: realm?.id,
    rootCauseTag: 'popular_revolt',
  });

  return { applied: true, dispersed, cohesion, discipline, goldCost, summary };
}
