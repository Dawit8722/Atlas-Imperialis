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
import { pickContextualDeathCause } from './deathAndJusticeEngine';
import { killCharacter } from './v17GrandStrategyEngine';
import { hasEqualMartialGenderLaw } from './feudalEngine';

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
    shortDesc: 'Disciplined infantry center flanked by skirmishers; steady morale.',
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
    casualtyDealtMod: 1.0,
    casualtyTakenMod: 1.0,
    retreatRetention: 0.65,
    counters: [],
    counteredBy: ['Vanguard Shock', 'Ambush & Skirmish', "Boar's Snout Wedge"],
  },
  Shieldwall: {
    key: 'shieldwall',
    id: 'Shieldwall',
    label: 'Shieldwall',
    glyph: '🛡',
    category: 'Infantry',
    shortDesc: 'Overlapping heavy shields and spear points; halves cavalry shock and steadies cohesion.',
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
    casualtyDealtMod: 0.94,
    casualtyTakenMod: 0.80,
    retreatRetention: 0.72,
    counters: ['Vanguard Shock', 'Couched Lance Charge', 'Cantabrian Circle'],
    counteredBy: ['Cavalry Envelopment', 'Echelon / Refused Flank', 'Interlocking Crossfire'],
    minRatio: { infantryOrSpear: 0.35 },
  },
  'Schiltron Hedgehog': {
    key: 'schiltron_hedgehog',
    id: 'Schiltron Hedgehog',
    label: 'Schiltron Hedgehog',
    glyph: '✳',
    category: 'Infantry',
    shortDesc: '360-degree ring of long pikes; immune to cavalry flanks and crushes mounted charges.',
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
    casualtyDealtMod: 1.08,
    casualtyTakenMod: 0.82,
    retreatRetention: 0.68,
    counters: ['Cavalry Envelopment', 'Couched Lance Charge', 'Vanguard Shock'],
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
    shortDesc: 'Bastion squares of pikes interlocking with crossbow & arquebus sleeves.',
    prerequisiteLabel: '25%+ Spear & 20%+ Ranged',
    favoredTerrains: ['plains_steppe', 'rugged_hills'],
    forbiddenTerrains: ['dense_forest'],
    favoredWeather: ['clear', 'fog'],
    forbiddenWeather: ['rain_storm'],
    skirmishDiceMod: 2,
    shockDiceMod: 2,
    pursuitDiceMod: 0,
    atkMult: 1.15,
    defMult: 1.20,
    casualtyDealtMod: 1.14,
    casualtyTakenMod: 0.85,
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
    shortDesc: 'Overhead locked canopy virtually impervious to missile storms during siege approaches.',
    prerequisiteLabel: '40%+ Heavy Infantry',
    favoredTerrains: ['plains_steppe', 'mountain_pass'],
    forbiddenTerrains: ['dense_forest'],
    favoredWeather: ['clear', 'rain_storm', 'fog'],
    forbiddenWeather: ['mud'],
    skirmishDiceMod: 3,
    shockDiceMod: 0,
    pursuitDiceMod: -2,
    atkMult: 0.90,
    defMult: 1.22,
    casualtyDealtMod: 0.86,
    casualtyTakenMod: 0.68,
    retreatRetention: 0.78,
    counters: ['Interlocking Crossfire', 'Cantabrian Circle', 'Caracole & Skirmish'],
    counteredBy: ["Boar's Snout Wedge", 'Cavalry Envelopment', 'Vanguard Shock'],
    minRatio: { infantryOrSpear: 0.35 },
  },
  'Vanguard Shock': {
    key: 'vanguard_shock',
    id: 'Vanguard Shock',
    label: 'Vanguard Shock',
    glyph: '⚡',
    category: 'Infantry',
    shortDesc: 'All-out heavy assault shattering loose lines; high bloodshed on both sides.',
    prerequisiteLabel: 'Aggressive or 35%+ Melee',
    favoredTerrains: ['plains_steppe', 'rugged_hills'],
    forbiddenTerrains: [],
    favoredWeather: ['clear', 'fog'],
    forbiddenWeather: ['mud'],
    skirmishDiceMod: -1,
    shockDiceMod: 3,
    pursuitDiceMod: 2,
    atkMult: 1.22,
    defMult: 0.92,
    casualtyDealtMod: 1.24,
    casualtyTakenMod: 1.20,
    retreatRetention: 0.56,
    counters: ['Standard Line', 'Ambush & Skirmish', 'Testudo Tortoise'],
    counteredBy: ['Shieldwall', 'Schiltron Hedgehog', 'Fabian Attrition'],
  },
  "Boar's Snout Wedge": {
    key: 'boars_snout_wedge',
    id: "Boar's Snout Wedge",
    label: "Boar's Snout Wedge",
    glyph: '▲',
    category: 'Infantry',
    shortDesc: 'Armored triangular wedge (Svinfylking) driving cleanly through enemy centers.',
    prerequisiteLabel: '35%+ Heavy Inf/Cav',
    favoredTerrains: ['plains_steppe', 'rugged_hills'],
    forbiddenTerrains: ['dense_forest'],
    favoredWeather: ['clear', 'blizzard'],
    forbiddenWeather: ['mud'],
    skirmishDiceMod: -1,
    shockDiceMod: 4,
    pursuitDiceMod: 2,
    atkMult: 1.25,
    defMult: 0.94,
    casualtyDealtMod: 1.28,
    casualtyTakenMod: 1.15,
    retreatRetention: 0.58,
    counters: ['Shieldwall', 'Standard Line', 'Testudo Tortoise'],
    counteredBy: ['Cavalry Envelopment', 'Feigned Retreat', 'Fabian Attrition'],
    minRatio: { infantryOrCavalry: 0.35 },
  },
  'Echelon / Refused Flank': {
    key: 'echelon_refused_flank',
    id: 'Echelon / Refused Flank',
    label: 'Echelon / Refused Flank',
    glyph: '⟋',
    category: 'Infantry',
    shortDesc: 'Oblique diagonal attack overloading one wing while refusing the weaker flank.',
    prerequisiteLabel: 'Martial >= 15',
    favoredTerrains: ['plains_steppe', 'rugged_hills', 'river_crossing'],
    forbiddenTerrains: [],
    favoredWeather: ['clear', 'fog'],
    forbiddenWeather: [],
    skirmishDiceMod: 1,
    shockDiceMod: 3,
    pursuitDiceMod: 1,
    atkMult: 1.22,
    defMult: 1.14,
    casualtyDealtMod: 1.18,
    casualtyTakenMod: 0.84,
    retreatRetention: 0.78,
    counters: ['Shieldwall', 'Tercio Pike & Shot', 'Standard Line'],
    counteredBy: ['Cavalry Envelopment', 'Cantabrian Circle'],
    minMartial: 15,
  },
  'Cavalry Envelopment': {
    key: 'cavalry_envelopment',
    id: 'Cavalry Envelopment',
    label: 'Cavalry Envelopment',
    glyph: '🐎',
    category: 'Cavalry',
    shortDesc: 'Twin mounted wings encircle enemy flanks on wide ground for devastating pursuit.',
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
    casualtyDealtMod: 1.22,
    casualtyTakenMod: 1.06,
    retreatRetention: 0.66,
    counters: ['Shieldwall', 'Fabian Attrition', "Boar's Snout Wedge", 'Testudo Tortoise'],
    counteredBy: ['Schiltron Hedgehog', 'Wagenburg Tabor', 'Ambush & Skirmish'],
    minRatio: { cavalry: 0.22 },
  },
  'Couched Lance Charge': {
    key: 'couched_lance_charge',
    id: 'Couched Lance Charge',
    label: 'Couched Lance Charge',
    glyph: '↣',
    category: 'Cavalry',
    shortDesc: 'Earth-shaking heavy shock lance impact shattering morale in the opening clash.',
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
    casualtyDealtMod: 1.35,
    casualtyTakenMod: 1.18,
    retreatRetention: 0.54,
    counters: ['Standard Line', 'Interlocking Crossfire', 'Ambush & Skirmish'],
    counteredBy: ['Schiltron Hedgehog', 'Shieldwall', 'Tercio Pike & Shot', 'Wagenburg Tabor'],
    minRatio: { cavalry: 0.22 },
  },
  'Cantabrian Circle': {
    key: 'cantabrian_circle',
    id: 'Cantabrian Circle',
    label: 'Cantabrian Circle',
    glyph: '◎',
    category: 'Cavalry',
    shortDesc: 'Continuous rotating wheel of horse archers pouring arrows while dodging shock.',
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
    shortDesc: 'Staged panicked flight lures impulsive foes into a concealed counter-ambush.',
    prerequisiteLabel: 'Intrigue >= 14 or Trickster',
    favoredTerrains: ['plains_steppe', 'rugged_hills'],
    forbiddenTerrains: [],
    favoredWeather: ['clear', 'fog'],
    forbiddenWeather: ['mud'],
    skirmishDiceMod: 2,
    shockDiceMod: 2,
    pursuitDiceMod: 4,
    atkMult: 1.18,
    defMult: 1.12,
    casualtyDealtMod: 1.24,
    casualtyTakenMod: 0.82,
    retreatRetention: 0.88,
    counters: ['Vanguard Shock', "Boar's Snout Wedge", 'Shieldwall'],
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
    shortDesc: 'Elevated enfilading bow and crossbow lanes creating lethal overlapping kill-zones.',
    prerequisiteLabel: '28%+ Ranged',
    favoredTerrains: ['rugged_hills', 'river_crossing', 'mountain_pass'],
    forbiddenTerrains: [],
    favoredWeather: ['clear'],
    forbiddenWeather: ['rain_storm', 'fog'],
    skirmishDiceMod: 5,
    shockDiceMod: 0,
    pursuitDiceMod: 1,
    atkMult: 1.16,
    defMult: 1.12,
    casualtyDealtMod: 1.20,
    casualtyTakenMod: 0.88,
    retreatRetention: 0.70,
    counters: ['Schiltron Hedgehog', 'Cantabrian Circle', 'Shieldwall'],
    counteredBy: ['Testudo Tortoise', 'Couched Lance Charge', 'Ambush & Skirmish'],
    minRatio: { ranged: 0.22 },
  },
  'Caracole & Skirmish': {
    key: 'caracole_and_skirmish',
    id: 'Caracole & Skirmish',
    label: 'Caracole & Skirmish',
    glyph: '⟳',
    category: 'Missile',
    shortDesc: 'Fluid staggered skirmisher ranks volley-firing and wheeling back out of reach.',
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
    shortDesc: 'Concealed raiders strike marching columns from forests, ravines, or heavy mist.',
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
    shortDesc: 'Chained circle of armored war-wagons creating a mobile wooden fortress.',
    prerequisiteLabel: 'Defensive or 18%+ Ranged',
    favoredTerrains: ['plains_steppe', 'rugged_hills'],
    forbiddenTerrains: ['mountain_pass', 'dense_forest'],
    favoredWeather: ['clear', 'rain_storm', 'blizzard'],
    forbiddenWeather: ['mud'],
    skirmishDiceMod: 2,
    shockDiceMod: 2,
    pursuitDiceMod: -2,
    atkMult: 0.95,
    defMult: 1.32,
    casualtyDealtMod: 1.05,
    casualtyTakenMod: 0.65,
    retreatRetention: 0.85,
    counters: ['Couched Lance Charge', 'Cavalry Envelopment', 'Ambush & Skirmish', 'Schiltron Hedgehog'],
    counteredBy: ['Fabian Attrition', 'Interlocking Crossfire'],
    immuneToCavalry: true,
  },
  'Fabian Attrition': {
    key: 'fabian_attrition',
    id: 'Fabian Attrition',
    label: 'Fabian Attrition',
    glyph: '⏳',
    category: 'Asymmetric',
    shortDesc: 'Refuses pitched annihilation; bleeds enemy baggage trains and secures organized retreats.',
    prerequisiteLabel: 'Patient or Outnumbered',
    favoredTerrains: ['mountain_pass', 'dense_forest', 'rugged_hills'],
    forbiddenTerrains: [],
    favoredWeather: ['clear', 'rain_storm', 'mud', 'fog', 'blizzard'],
    forbiddenWeather: [],
    skirmishDiceMod: 2,
    shockDiceMod: -1,
    pursuitDiceMod: 0,
    atkMult: 0.88,
    defMult: 1.24,
    casualtyDealtMod: 0.85,
    casualtyTakenMod: 0.62,
    retreatRetention: 0.92,
    counters: ['Vanguard Shock', 'Feigned Retreat', 'Wagenburg Tabor', "Boar's Snout Wedge"],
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
 * Resolves the effective battlefield commander. If the nominal commander is Incapable
 * or under age 16, delegates command to the realm's Marshal or highest-Martial adult noble.
 */
export function getActiveArmyCommander(
  nominal: Character | undefined,
  realmId: string | undefined,
  world?: WorldState
): { effectiveCommander: Character | undefined; delegatedFromName?: string } {
  const resolvedRealm = (realmId || nominal?.realmId)
    ? world?.realms?.find((r) => r.id === (realmId || nominal?.realmId))
    : undefined;
  const equalMartialGender = hasEqualMartialGenderLaw(resolvedRealm, world);
  const canLeadUnderLaw = (c: Character): boolean => {
    if (equalMartialGender || c.gender !== 'female') return true;
    if (resolvedRealm && resolvedRealm.rulerId === c.id) return true;
    return false;
  };

  if (!nominal) {
    if (!realmId || !world?.characters) return { effectiveCommander: undefined };
    const pool = world.characters.filter(
      (c) =>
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
  const nominalLegal = !health.commandLocked && (canLeadUnderLaw(nominal) || Math.random() < 0.02);
  if (nominalLegal || !world?.characters) {
    return { effectiveCommander: nominal };
  }

  const resolvedRealmId = realmId || nominal.realmId;
  const eligiblePool = world.characters
    .filter(
      (c) =>
        c.id !== nominal.id &&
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
    const roll = Math.random();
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

  const windRoll = Math.random();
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

  const martial = cmd?.baseMartial ?? 10;
  const rawProwess = cmd?.baseProwess ?? 10;
  const prowess = Math.max(1, rawProwess - healthEffects.prowessPenalty);
  const stewardship = cmd?.baseStewardship ?? 10;
  const intrigue = cmd?.baseIntrigue ?? 10;
  const learning = cmd?.baseLearning ?? 10;
  const diplomacy = cmd?.baseDiplomacy ?? 10;

  const tacticalDiceBonus = Math.round((martial - 10) / 2);
  const frontageExpansionPct = Math.round(Math.max(0, martial - 10) * 2.5);
  const duelDiceBonus = Math.round((prowess - 10) / 2);
  const moraleResilienceBonus = Math.max(0, Math.round((prowess - 10) * 0.4));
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

    if (doc.id === 'Echelon / Refused Flank' && martial >= 15) score += 14;
    if (doc.id === 'Feigned Retreat' && (intrigue >= 14 || doctrines.some((d) => d.enablesFeignedRetreat))) score += 13;
    if (doc.id === 'Ambush & Skirmish' && (terrain === 'Forest' || traits.has('Forest Stalker'))) score += 15;
    if (doc.id === 'Fabian Attrition') score += (powerRatio < 0.78 ? 14 : -4) + (isCautious ? 12 : 0) + (isDefender ? 4 : -8);
    if (doc.id === 'Vanguard Shock' || doc.id === "Boar's Snout Wedge") score += (isAggressive ? 12 : -2) + (powerRatio >= 1.2 ? 8 : -5);
    if (doc.id === 'Shieldwall' || doc.id === 'Schiltron Hedgehog' || doc.id === 'Wagenburg Tabor') {
      score += (isDefensive ? 12 : 0) + (isDefender ? 8 : -2);
    }
    if (doc.id === 'Tercio Pike & Shot' && spear >= 0.2 && ranged >= 0.15) score += 12;

    score += Math.random() * 10;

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

  const atkIntrigueCounter = atkDoc.id === 'Ambush & Skirmish' ? -defProfile.ambushDetectBonus : 0;
  const defIntrigueCounter = defDoc.id === 'Ambush & Skirmish' ? -atkProfile.ambushDetectBonus : 0;

  const atkRoll = 1 + Math.floor(Math.random() * 10);
  const defRoll = 1 + Math.floor(Math.random() * 10);
  const atkSkirmishScore = atkRoll + atkDocMod + atkEnvMod + atkIntrigueCounter + atkProfile.doctrines.reduce((s, d) => s + d.skirmishBonus, 0);
  const defSkirmishScore = defRoll + defDocMod + defEnvMod + defIntrigueCounter + defProfile.doctrines.reduce((s, d) => s + d.skirmishBonus, 0);

  // Testudo cuts incoming missile casualties sharply
  const atkTakenMult = atkDoc.id === 'Testudo Tortoise' ? 0.45 : 1.0;
  const defTakenMult = defDoc.id === 'Testudo Tortoise' ? 0.45 : 1.0;

  const attackerSkirmishLosses = Math.min(
    Math.round(attackerStrength * 0.12),
    Math.round(attackerStrength * Math.max(0.015, 0.03 + Math.max(0, defSkirmishScore - atkSkirmishScore) * 0.005) * atkTakenMult)
  );
  const defenderSkirmishLosses = Math.min(
    Math.round(defenderStrength * 0.12),
    Math.round(defenderStrength * Math.max(0.015, 0.03 + Math.max(0, atkSkirmishScore - defSkirmishScore) * 0.005) * defTakenMult)
  );

  const summary = `Skirmish ${atkSkirmishScore} vs ${defSkirmishScore} (Atk lost ${attackerSkirmishLosses}, Def lost ${defenderSkirmishLosses})`;
  return {
    atkSkirmishScore,
    defSkirmishScore,
    attackerSkirmishLosses,
    defenderSkirmishLosses,
    summary,
  };
}

export function resolvePhase2ShockClash(params: {
  attackerCommander?: Character;
  defenderCommander?: Character;
  atkProfile: CommanderWarfareProfile;
  defProfile: CommanderWarfareProfile;
  atkDoc: FormationDoctrine;
  defDoc: FormationDoctrine;
  env: BattlefieldEnvironment;
  attackerPowerRatio: number;
  enemyEncounteredBefore?: boolean;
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
    atkProfile,
    defProfile,
    atkDoc,
    defDoc,
    env,
    attackerPowerRatio,
    enemyEncounteredBefore,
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
    notes.push(`${atkDoc.label} countered ${defDoc.label} (+3 Dice).`);
  } else if (defDoc.counters.includes(atkDoc.id)) {
    defMod += 3;
    notes.push(`${defDoc.label} countered ${atkDoc.label} (+3 Dice).`);
  }

  // Schiltron / Tercio / Wagenburg anti-cavalry immunity
  if (defDoc.immuneToCavalry && atkDoc.category === 'Cavalry') {
    defMod += 3;
    atkMod -= 2;
    notes.push(`${defDoc.label} neutralized enemy cavalry shock.`);
  }
  if (atkDoc.immuneToCavalry && defDoc.category === 'Cavalry') {
    atkMod += 3;
    defMod -= 2;
  }

  // Learning rematch prediction
  if (atkProfile.knownEnemyPredictBonus > 0 && enemyEncounteredBefore) {
    atkMod += atkProfile.knownEnemyPredictBonus;
    notes.push(`${atkProfile.commanderName} predicted enemy maneuvers (+${atkProfile.knownEnemyPredictBonus} Dice).`);
  }
  if (defProfile.knownEnemyPredictBonus > 0 && enemyEncounteredBefore) {
    defMod += defProfile.knownEnemyPredictBonus;
    notes.push(`${defProfile.commanderName} predicted enemy maneuvers (+${defProfile.knownEnemyPredictBonus} Dice).`);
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

  const shockRoll = rollOpposedBattleDice2d10(atkMod, defMod);

  // Heroic Commander Duel (very rare clash between opposing commanders)
  let duelReport: CommanderDuelReport | undefined;
  const baseDuelChance =
    0.035 +
    (atkProfile.recklessDuelAndPursuit || defProfile.recklessDuelAndPursuit ? 0.035 : 0) -
    (atkProfile.behaviorTraits.includes('Craven') || defProfile.behaviorTraits.includes('Craven') ? 0.02 : 0);

  if (attackerCommander && defenderCommander && Math.random() < Math.max(0.015, Math.min(0.09, baseDuelChance))) {
    // Maimed Arm appoints a champion
    let atkChampionName = atkProfile.commanderName;
    let atkChampionProwess = atkProfile.prowess;
    let atkInjuryMult = atkProfile.deathInjuryRiskMult;
    if (atkProfile.healthEffects.duelDisabled) {
      const champion = world.characters?.find(
        (c) =>
          c.id !== attackerCommander.id &&
          c.isAlive !== false &&
          c.realmId === attackerCommander.realmId &&
          (c.role === 'Court Champion' || c.role === 'Captain of the Guard')
      );
      atkChampionName = champion ? `${champion.name} (Champion for ${atkProfile.commanderName})` : `Vanguard Champion (for ${atkProfile.commanderName})`;
      atkChampionProwess = champion ? champion.baseProwess || 13 : 12;
      atkInjuryMult = 0; // nominal commander safe
    }

    let defChampionName = defProfile.commanderName;
    let defChampionProwess = defProfile.prowess;
    let defInjuryMult = defProfile.deathInjuryRiskMult;
    if (defProfile.healthEffects.duelDisabled) {
      const champion = world.characters?.find(
        (c) =>
          c.id !== defenderCommander.id &&
          c.isAlive !== false &&
          c.realmId === defenderCommander.realmId &&
          (c.role === 'Court Champion' || c.role === 'Captain of the Guard')
      );
      defChampionName = champion ? `${champion.name} (Champion for ${defProfile.commanderName})` : `Garrison Champion (for ${defProfile.commanderName})`;
      defChampionProwess = champion ? champion.baseProwess || 13 : 12;
      defInjuryMult = 0;
    }

    const rA = atkChampionProwess + (1 + Math.floor(Math.random() * 10)) + (atkProfile.recklessDuelAndPursuit ? 2 : 0);
    const rD = defChampionProwess + (1 + Math.floor(Math.random() * 10)) + (defProfile.recklessDuelAndPursuit ? 2 : 0);
    const margin = Math.abs(rA - rD);
    const winnerSide: 'attacker' | 'defender' | 'draw' =
      rA === rD ? 'draw' : rA > rD ? 'attacker' : 'defender';

    let outcome: DuelOutcome = 'Unharmed';
    const loserInjuryRisk = winnerSide === 'attacker' ? defInjuryMult : atkInjuryMult;
    const riskRoll = Math.random();
    if (winnerSide !== 'draw' && loserInjuryRisk > 0 && riskRoll < loserInjuryRisk) {
      if (margin >= 9 || ((winnerSide === 'attacker' ? atkProfile : defProfile).recklessDuelAndPursuit && margin >= 6)) outcome = 'Slain';
      else if (margin >= 6) outcome = 'Maimed';
      else if (margin >= 3) outcome = 'Wounded';
      else outcome = 'Captured';
    } else if (winnerSide !== 'draw' && margin >= 4) {
      outcome = 'Captured';
    }

    const winnerChar = winnerSide === 'attacker' ? attackerCommander : defenderCommander;
    const loserChar = winnerSide === 'attacker' ? defenderCommander : attackerCommander;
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

    if (winnerSide !== 'draw' && loserChar && winnerChar && outcome !== 'Unharmed') {
      if (outcome === 'Slain') {
        const wasKing = loserChar.role === 'Monarch' || loserChar.titleTier === 'King' || loserChar.titleTier === 'Emperor';
        const death = pickContextualDeathCause(loserChar, 'war');
        killCharacter(loserChar, death.cause, world, death.category);
        if (wasKing) {
          maybeAwardEpithet(winnerChar, 'king_slayer', world);
        }
        recordCharacterMemory(winnerChar, {
          year: world.currentYear,
          type: 'pride',
          label: `Slew ${loserChar.name}`,
          detail: `Slew ${loserChar.name} in single combat beneath battle standards.`,
          otherCharacterId: loserChar.id,
          otherCharacterName: loserChar.name,
        });
      } else if (outcome === 'Maimed') {
        grantCharacterTrait(loserChar, 'Maimed Arm', 'physicalHealthTraits', { replaceConflicts: true });
        loserChar.stress = Math.min(300, (loserChar.stress || 0) + 40);
      } else if (outcome === 'Wounded') {
        grantCharacterTrait(loserChar, 'Wounded', 'physicalHealthTraits', { replaceConflicts: true });
        loserChar.stress = Math.min(300, (loserChar.stress || 0) + 20);
        maybeAwardEpithet(loserChar, 'scarred', world);
      } else if (outcome === 'Captured') {
        loserChar.isImprisoned = true;
        const vt = loserChar.v17Traits || [];
        if (!vt.includes('Imprisoned')) vt.push('Imprisoned');
        loserChar.v17Traits = vt;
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

  // Retreat Retention & Pursuit drag
  let loserRetention = loserDoc.retreatRetention;
  if (loserProfile.behaviorTraits.includes('Craven')) {
    loserRetention = Math.max(0.35, loserRetention - 0.14);
    retreatHazards.push(`${loserProfile.commanderName} [Craven] broke early, triggering a disorderly rout.`);
  }
  if (winnerDoc.pursuitDiceMod >= 3 || winnerProfile.recklessDuelAndPursuit) {
    loserRetention = Math.max(0.35, loserRetention - 0.08);
  }

  // River Crossing drowning hazard (60% penalty on panicked crossing unless Forder)
  if (env.hasRiverCrossing && !loserProfile.doctrines.some((d) => d.negatesRiverDrowning)) {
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
    if (attackerCommander && atkProfile.healthEffects.doubleFatigue && Math.random() < atkProfile.healthEffects.weatherCollapseRisk) {
      attackerCommander.stress = Math.min(300, (attackerCommander.stress || 0) + 35);
      retreatHazards.push(`${atkProfile.commanderName} collapsed from blizzard exhaustion.`);
    }
    if (defenderCommander && defProfile.healthEffects.doubleFatigue && Math.random() < defProfile.healthEffects.weatherCollapseRisk) {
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
  } = params;

  const { effectiveCommander: atkCmd } = getActiveArmyCommander(attackerCommander, attackerArmy?.realmId, world);
  const { effectiveCommander: defCmd } = getActiveArmyCommander(defenderCommander, defenderArmy?.realmId, world);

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
  const atkProfile = evaluateCommanderWarfareProfile(attackerCommander, attackerArmy, env, world, defenderArmy?.realmId || defCmd?.realmId);
  const defProfile = evaluateCommanderWarfareProfile(defenderCommander, defenderArmy, env, world, attackerArmy?.realmId || atkCmd?.realmId);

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
    world,
  });

  const atkWeighted = effAtk * atkDoc.atkMult * p2.shockRoll.attDamageMult;
  const defWeighted = effDef * defDoc.defMult * p2.shockRoll.defDamageMult;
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

  const roundReport: BattleRoundReport = {
    roundNumber,
    environment: env,
    attackerTotalDiceMod: p2.atkTotalMod,
    defenderTotalDiceMod: p2.defTotalMod,
    skirmishPhaseSummary: p1.summary,
    attackerSkirmishLosses: p1.attackerSkirmishLosses,
    defenderSkirmishLosses: p1.defenderSkirmishLosses,
    shockRollSummary: p2.shockRoll.summary,
    shockAttackerRoll: p2.shockRoll.attRoll,
    shockDefenderRoll: p2.shockRoll.defRoll,
    shockAttackerTotal: p2.shockRoll.attTotal,
    shockDefenderTotal: p2.shockRoll.defTotal,
    shockMargin: p2.shockRoll.margin,
    shockTierLabel: p2.shockRoll.tierLabel,
    duelReport: p2.duelReport,
    pursuitPhaseSummary: p3.summary,
    attackerMoraleDelta: p3.attackerMoraleDelta,
    defenderMoraleDelta: p3.defenderMoraleDelta,
    attackerRetreatRetention: p3.attackerRetreatRetention,
    defenderRetreatRetention: p3.defenderRetreatRetention,
    retreatHazards: p3.retreatHazards,
    commanderNotes: p2.commanderNotes,
  };

  return {
    attackerWon,
    atkCasualties,
    defCasualties,
    atkTriageRecovered,
    defTriageRecovered,
    atkProfile,
    defProfile,
    roundReport,
    tacticalSummary: `${p2.shockRoll.summary} · Terrain Cap ${env.frontageCap.toLocaleString()} · ${env.weatherLabel}`,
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

  if (won && Math.random() < 0.30) {
    if (terrainKey === 'dense_forest') addTrait('Forest Stalker', 'commanderTraits', `victory in ${battleName}`);
    else if (terrainKey === 'mountain_pass') addTrait('Mountaineer', 'commanderTraits', `victory at ${battleName}`);
    else if (terrainKey === 'plains_steppe') addTrait('Desert Nomad', 'commanderTraits', `open maneuver at ${battleName}`);
  }

  // Bloody anatomical wound table (50% Scarred, 25% One-Eyed, 15% Shattered Knee, 10% Maimed Arm)
  if (ownLossRatio >= 0.20 && Math.random() < (won ? 0.14 : 0.28)) {
    const wRoll = Math.random();
    if (wRoll < 0.50) {
      addTrait('Scarred', 'physicalHealthTraits', `wounded at ${battleName}`);
      maybeAwardEpithet(commander, 'scarred', world);
    } else if (wRoll < 0.75) {
      addTrait('One-Eyed', 'physicalHealthTraits', `blinded by arrow/blade at ${battleName}`, true);
      maybeAwardEpithet(commander, 'one_eyed', world);
    } else if (wRoll < 0.90) {
      addTrait('Shattered Knee', 'physicalHealthTraits', `crippled in the press at ${battleName}`, true);
    } else {
      addTrait('Maimed Arm', 'physicalHealthTraits', `sword-arm maimed at ${battleName}`, true);
    }
  }

  // Dynamic Epithets
  if (won && isDefending && ownLossRatio < 0.18 && (commander.battlesWon || 0) >= 2 && Math.random() < 0.35) {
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

  const weather = BATTLE_WEATHER_TABLE[Math.floor(Math.random() * BATTLE_WEATHER_TABLE.length)];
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
    tacticalSummary: `${counterNote} · Weather: ${weather.name} · ${battleDice.summary} (${diceSwingPct >= 0 ? '+' : ''}${diceSwingPct}%)`,
  };
}
