import { pushHistoricalEvent } from "./canonicalLedgerEngine";
import { worldRand } from './proceduralDepthCore';
import {
  Burg,
  Character,
  CharacterLifestyleState,
  CourtScholar,
  LifestyleDeedEntry,
  LifestyleDomain,
  Realm,
  WorldState,
} from '../types/world';
import { isCouncilOffice } from './childhoodAndCouncilEngine';
import { collectAllCharacterTraits } from './v17TraitDB';
import { generateCultureAwareFirstName } from './namingEngine';
import { CultureEngine } from './culture/cultureEngine';
import { ReligionEngine } from './religion/religionEngine';
import { PRNG } from '../utils/proceduralNoise';

export type MasteryTier = 1 | 2 | 3 | 4;

export interface MasteryDefinition {
  id: string;
  name: string;
  domain: LifestyleDomain;
  tier: MasteryTier;
  xpCost: number;
  /** Minimum years elapsed since the ruler's previous mastery unlock before this tier opens. */
  cooldownYears: number;
  requiresId?: string;
  /** Alternative prerequisite IDs (any one satisfies the branch requirement, used for Tier 4 capstones). */
  requiresAnyOf?: string[];
  description: string;
  deedHint?: string;
  statDelta: Partial<Record<'martial' | 'stewardship' | 'intrigue' | 'diplomacy' | 'learning' | 'prowess', number>>;
  deedGate?: (char: Character, w: WorldState) => boolean;
}

export const TIER_XP_COSTS: Record<MasteryTier, number> = {
  1: 100,
  2: 220,
  3: 380,
  4: 600,
};

export const TIER_COOLDOWN_YEARS: Record<MasteryTier, number> = {
  1: 0,
  2: 2,
  3: 3,
  4: 5,
};

export const FOCUS_SWITCH_COOLDOWN_YEARS = 3;

const TIER_1_MARTIAL = 'field_drillmaster';
const TIER_1_STEWARD = 'cadastral_auditor';
const TIER_1_INTRIGUE = 'cipher_clerk';
const TIER_1_DIPLO = 'herald_of_concord';
const TIER_1_LEARN = 'scriptorium_abbot';

export const MASTERY_CATALOG: MasteryDefinition[] = [
  // ======================== MARTIAL (8) ========================
  {
    id: TIER_1_MARTIAL,
    name: 'Field Drillmaster',
    domain: 'Martial',
    tier: 1,
    xpCost: TIER_XP_COSTS[1],
    cooldownYears: TIER_COOLDOWN_YEARS[1],
    description: '+2 Martial, +2 Prowess; +10% regiment melee effectiveness and +60 retinue discipline.',
    statDelta: { martial: 2, prowess: 2 },
  },
  {
    id: 'master_of_logistics',
    name: 'Master of Logistics',
    domain: 'Martial',
    tier: 2,
    xpCost: TIER_XP_COSTS[2],
    cooldownYears: TIER_COOLDOWN_YEARS[2],
    requiresId: TIER_1_MARTIAL,
    description: '+2 Martial; -18% army supply attrition and +12% field march speed.',
    statDelta: { martial: 2 },
  },
  {
    id: 'siege_sapper_captain',
    name: 'Siege Sapper Captain',
    domain: 'Martial',
    tier: 2,
    xpCost: TIER_XP_COSTS[2],
    cooldownYears: TIER_COOLDOWN_YEARS[2],
    requiresId: TIER_1_MARTIAL,
    deedHint: 'Command a siege or reach Martial 13+',
    deedGate: (c) => (c.siegesWon || 0) >= 1 || (c.battlesFought || 0) >= 1 || (c.baseMartial || 10) >= 13,
    description: '+2 Martial; +25% monthly siege wall breach damage and camp order.',
    statDelta: { martial: 2 },
  },
  {
    id: 'iron_bastion_marshal',
    name: 'Iron Bastion Marshal',
    domain: 'Martial',
    tier: 2,
    xpCost: TIER_XP_COSTS[2],
    cooldownYears: TIER_COOLDOWN_YEARS[2],
    requiresId: TIER_1_MARTIAL,
    description: '+2 Martial; +20% garrison defense and fort endurance under blockade.',
    statDelta: { martial: 2 },
  },
  {
    id: 'sovereign_warlord',
    name: 'Sovereign Warlord',
    domain: 'Martial',
    tier: 3,
    xpCost: TIER_XP_COSTS[3],
    cooldownYears: TIER_COOLDOWN_YEARS[3],
    requiresId: 'master_of_logistics',
    deedHint: 'Win 2+ battles or reach 350+ Prestige',
    deedGate: (c) => (c.battlesWon || 0) >= 2 || (c.prestige || 0) >= 350,
    description: '+3 Martial; -15% mercenary company upkeep and +14% battle shock morale.',
    statDelta: { martial: 3 },
  },
  {
    id: 'artillery_ordnance_master',
    name: 'Master of Ordnance',
    domain: 'Martial',
    tier: 3,
    xpCost: TIER_XP_COSTS[3],
    cooldownYears: TIER_COOLDOWN_YEARS[3],
    requiresId: 'siege_sapper_captain',
    deedHint: 'Win 1+ siege or reach Martial 15+',
    deedGate: (c) => (c.siegesWon || 0) >= 1 || (c.baseMartial || 10) >= 15,
    description: '+2 Martial, +1 Prowess; +20% siege wall breach power and +8% field assault strength.',
    statDelta: { martial: 2, prowess: 1 },
  },
  {
    id: 'march_ward_commander',
    name: 'Warden of the Marches',
    domain: 'Martial',
    tier: 3,
    xpCost: TIER_XP_COSTS[3],
    cooldownYears: TIER_COOLDOWN_YEARS[3],
    requiresId: 'iron_bastion_marshal',
    deedHint: 'Reach Martial 14+ or 250+ Prestige',
    deedGate: (c) => (c.baseMartial || 10) >= 14 || (c.prestige || 0) >= 250,
    description: '+2 Martial; +15% defensive battle power and +12% fortress resistance against sieges.',
    statDelta: { martial: 2 },
  },
  {
    id: 'immortal_strategist',
    name: 'Grand Strategist of the Realm',
    domain: 'Martial',
    tier: 4,
    xpCost: TIER_XP_COSTS[4],
    cooldownYears: TIER_COOLDOWN_YEARS[4],
    requiresAnyOf: ['sovereign_warlord', 'artillery_ordnance_master', 'march_ward_commander'],
    deedHint: 'Win 3+ battles, reach Martial 17+, or 600+ Prestige',
    deedGate: (c) => (c.battlesWon || 0) >= 3 || (c.baseMartial || 10) >= 17 || (c.prestige || 0) >= 600,
    description: '+4 Martial, +3 Prowess; +18% all-arms combat power, +200 Prestige, and steadfast campaign command.',
    statDelta: { martial: 4, prowess: 3 },
  },

  // ====================== STEWARDSHIP (8) ======================
  {
    id: TIER_1_STEWARD,
    name: 'Cadastral Auditor',
    domain: 'Stewardship',
    tier: 1,
    xpCost: TIER_XP_COSTS[1],
    cooldownYears: TIER_COOLDOWN_YEARS[1],
    description: '+2 Stewardship; +10% Chancery tax collection and +12% embezzlement detection.',
    statDelta: { stewardship: 2 },
  },
  {
    id: 'royal_mint_director',
    name: 'Royal Mint Director',
    domain: 'Stewardship',
    tier: 2,
    xpCost: TIER_XP_COSTS[2],
    cooldownYears: TIER_COOLDOWN_YEARS[2],
    requiresId: TIER_1_STEWARD,
    description: '+2 Stewardship; -25% debasement inflation shock and +8% mining royalty yield.',
    statDelta: { stewardship: 2 },
  },
  {
    id: 'guild_factor',
    name: 'Guild Factor',
    domain: 'Stewardship',
    tier: 2,
    xpCost: TIER_XP_COSTS[2],
    cooldownYears: TIER_COOLDOWN_YEARS[2],
    requiresId: TIER_1_STEWARD,
    description: '+2 Stewardship; +20% Trade Node Power and -15% banking spread on Crown debt.',
    statDelta: { stewardship: 2 },
  },
  {
    id: 'polder_and_granary_warden',
    name: 'Granary & Polder Warden',
    domain: 'Stewardship',
    tier: 2,
    xpCost: TIER_XP_COSTS[2],
    cooldownYears: TIER_COOLDOWN_YEARS[2],
    requiresId: TIER_1_STEWARD,
    description: '+2 Stewardship; +10% settlement carrying capacity and -15% famine mortality.',
    statDelta: { stewardship: 2 },
  },
  {
    id: 'high_exchequer_architect',
    name: 'High Exchequer Architect',
    domain: 'Stewardship',
    tier: 3,
    xpCost: TIER_XP_COSTS[3],
    cooldownYears: TIER_COOLDOWN_YEARS[3],
    requiresId: 'guild_factor',
    deedHint: 'Stewardship 13+ or realm reserves 400g+',
    deedGate: (c, w) => {
      const r = (w.realms || []).find((rm) => rm.id === c.realmId);
      return (c.baseStewardship || 10) >= 13 || (r?.treasury || 0) >= 400;
    },
    description: '+3 Stewardship; -15% urban construction cost and +18% burgher development speed.',
    statDelta: { stewardship: 3 },
  },
  {
    id: 'bullion_assayer_general',
    name: 'Bullion Assayer General',
    domain: 'Stewardship',
    tier: 3,
    xpCost: TIER_XP_COSTS[3],
    cooldownYears: TIER_COOLDOWN_YEARS[3],
    requiresId: 'royal_mint_director',
    deedHint: 'Stewardship 14+ or realm reserves 350g+',
    deedGate: (c, w) => {
      const r = (w.realms || []).find((rm) => rm.id === c.realmId);
      return (c.baseStewardship || 10) >= 14 || (r?.treasury || 0) >= 350;
    },
    description: '+2 Stewardship; +14% mining royalty yield and -20% debasement inflation shock.',
    statDelta: { stewardship: 2 },
  },
  {
    id: 'royal_estate_surveyor',
    name: 'Royal Estate Surveyor',
    domain: 'Stewardship',
    tier: 3,
    xpCost: TIER_XP_COSTS[3],
    cooldownYears: TIER_COOLDOWN_YEARS[3],
    requiresId: 'polder_and_granary_warden',
    deedHint: 'Stewardship 14+ or hold 2+ settlements',
    deedGate: (c, w) => {
      const burgs = (w.burgs || []).filter((b) => b.stateId === c.realmId).length;
      return (c.baseStewardship || 10) >= 14 || burgs >= 2;
    },
    description: '+2 Stewardship; +12% settlement carrying capacity and +10% Chancery tax yield.',
    statDelta: { stewardship: 2 },
  },
  {
    id: 'golden_age_treasurer',
    name: 'Architect of the Golden Ledger',
    domain: 'Stewardship',
    tier: 4,
    xpCost: TIER_XP_COSTS[4],
    cooldownYears: TIER_COOLDOWN_YEARS[4],
    requiresAnyOf: ['high_exchequer_architect', 'bullion_assayer_general', 'royal_estate_surveyor'],
    deedHint: 'Stewardship 17+ or realm reserves 900g+',
    deedGate: (c, w) => {
      const r = (w.realms || []).find((rm) => rm.id === c.realmId);
      return (c.baseStewardship || 10) >= 17 || (r?.treasury || 0) >= 900;
    },
    description: '+4 Stewardship; +15% tax efficiency, +18% trade node power, and -2.0% Crown loan interest.',
    statDelta: { stewardship: 4 },
  },

  // ======================= INTRIGUE (8) ========================
  {
    id: TIER_1_INTRIGUE,
    name: 'Cipher Clerk',
    domain: 'Intrigue',
    tier: 1,
    xpCost: TIER_XP_COSTS[1],
    cooldownYears: TIER_COOLDOWN_YEARS[1],
    description: '+2 Intrigue; uncovers court conspiracies faster and enables Guild Secret espionage.',
    statDelta: { intrigue: 2 },
  },
  {
    id: 'turncoat_paymaster',
    name: 'Turncoat Paymaster',
    domain: 'Intrigue',
    tier: 2,
    xpCost: TIER_XP_COSTS[2],
    cooldownYears: TIER_COOLDOWN_YEARS[2],
    requiresId: TIER_1_INTRIGUE,
    description: '+2 Intrigue; -25% mercenary defection bribe cost and +15% siege gate sabotage.',
    statDelta: { intrigue: 2 },
  },
  {
    id: 'iron_gaoler',
    name: 'Iron Gaoler',
    domain: 'Intrigue',
    tier: 2,
    xpCost: TIER_XP_COSTS[2],
    cooldownYears: TIER_COOLDOWN_YEARS[2],
    requiresId: TIER_1_INTRIGUE,
    description: '+2 Intrigue; +20 Dread and deters hostage/dungeon escape plots.',
    statDelta: { intrigue: 2 },
  },
  {
    id: 'patron_of_the_gallowglass',
    name: 'Patron of the Whisper-Knife',
    domain: 'Intrigue',
    tier: 2,
    xpCost: TIER_XP_COSTS[2],
    cooldownYears: TIER_COOLDOWN_YEARS[2],
    requiresId: TIER_1_INTRIGUE,
    description: '+2 Intrigue; +18% counter-assassination defense around the sovereign.',
    statDelta: { intrigue: 2 },
  },
  {
    id: 'shadow_chancellor',
    name: 'Shadow Chancellor',
    domain: 'Intrigue',
    tier: 3,
    xpCost: TIER_XP_COSTS[3],
    cooldownYears: TIER_COOLDOWN_YEARS[3],
    requiresId: 'turncoat_paymaster',
    deedHint: 'Intrigue 14+ or Dread 25+',
    deedGate: (c) => (c.baseIntrigue || 10) >= 14 || (c.dread || 0) >= 25,
    description: '+3 Intrigue; suppresses rebel faction cohesion and Liberty League plotting.',
    statDelta: { intrigue: 3 },
  },
  {
    id: 'lord_inquisitor_of_seals',
    name: 'Lord Inquisitor of Seals',
    domain: 'Intrigue',
    tier: 3,
    xpCost: TIER_XP_COSTS[3],
    cooldownYears: TIER_COOLDOWN_YEARS[3],
    requiresId: 'iron_gaoler',
    deedHint: 'Intrigue 14+ or Dread 30+',
    deedGate: (c) => (c.baseIntrigue || 10) >= 14 || (c.dread || 0) >= 30,
    description: '+2 Intrigue; +15 Dread, +15% judicial corruption detection, and harsher deterrence.',
    statDelta: { intrigue: 2 },
  },
  {
    id: 'nightwatch_spymaster',
    name: 'Nightwatch Spymaster',
    domain: 'Intrigue',
    tier: 3,
    xpCost: TIER_XP_COSTS[3],
    cooldownYears: TIER_COOLDOWN_YEARS[3],
    requiresId: 'patron_of_the_gallowglass',
    deedHint: 'Intrigue 14+ or 250+ Prestige',
    deedGate: (c) => (c.baseIntrigue || 10) >= 14 || (c.prestige || 0) >= 250,
    description: '+2 Intrigue; doubles Guild Secret espionage speed and shields secrets from foreign rivals.',
    statDelta: { intrigue: 2 },
  },
  {
    id: 'sovereign_of_whispers',
    name: 'Sovereign of Whispers',
    domain: 'Intrigue',
    tier: 4,
    xpCost: TIER_XP_COSTS[4],
    cooldownYears: TIER_COOLDOWN_YEARS[4],
    requiresAnyOf: ['shadow_chancellor', 'lord_inquisitor_of_seals', 'nightwatch_spymaster'],
    deedHint: 'Intrigue 17+ or Dread 50+',
    deedGate: (c) => (c.baseIntrigue || 10) >= 17 || (c.dread || 0) >= 50,
    description: '+4 Intrigue; +20 Dread, +20% siege gate sabotage, and supreme counter-espionage network.',
    statDelta: { intrigue: 4 },
  },

  // ======================= DIPLOMACY (8) =======================
  {
    id: TIER_1_DIPLO,
    name: 'Herald of Concord',
    domain: 'Diplomacy',
    tier: 1,
    xpCost: TIER_XP_COSTS[1],
    cooldownYears: TIER_COOLDOWN_YEARS[1],
    description: '+2 Diplomacy; +120 Prestige and warmer initial diplomatic standing.',
    statDelta: { diplomacy: 2 },
  },
  {
    id: 'maritime_treaty_envoy',
    name: 'Maritime Treaty Envoy',
    domain: 'Diplomacy',
    tier: 2,
    xpCost: TIER_XP_COSTS[2],
    cooldownYears: TIER_COOLDOWN_YEARS[2],
    requiresId: TIER_1_DIPLO,
    description: '+2 Diplomacy; +20% maritime Trade Pact volume and lower tariff friction.',
    statDelta: { diplomacy: 2 },
  },
  {
    id: 'ward_keeper_of_marches',
    name: 'Keeper of Royal Wards',
    domain: 'Diplomacy',
    tier: 2,
    xpCost: TIER_XP_COSTS[2],
    cooldownYears: TIER_COOLDOWN_YEARS[2],
    requiresId: TIER_1_DIPLO,
    description: '+2 Diplomacy; strengthens ward loyalty and softens tributary resentment.',
    statDelta: { diplomacy: 2 },
  },
  {
    id: 'dual_crown_chancellor',
    name: 'Dual-Crown Chancellor',
    domain: 'Diplomacy',
    tier: 2,
    xpCost: TIER_XP_COSTS[2],
    cooldownYears: TIER_COOLDOWN_YEARS[2],
    requiresId: TIER_1_DIPLO,
    description: '+2 Diplomacy; +25% Aggressive Expansion decay and steadies Personal Unions.',
    statDelta: { diplomacy: 2 },
  },
  {
    id: 'imperial_lawgiver',
    name: 'Imperial Lawgiver',
    domain: 'Diplomacy',
    tier: 3,
    xpCost: TIER_XP_COSTS[3],
    cooldownYears: TIER_COOLDOWN_YEARS[3],
    requiresId: 'dual_crown_chancellor',
    deedHint: 'Diplomacy 14+ or 400+ Prestige',
    deedGate: (c) => (c.baseDiplomacy || 10) >= 14 || (c.prestige || 0) >= 400,
    description: '+3 Diplomacy; -15% tyranny backlash and calms secessionist dukes.',
    statDelta: { diplomacy: 3 },
  },
  {
    id: 'consul_of_free_leagues',
    name: 'Consul of Free Leagues',
    domain: 'Diplomacy',
    tier: 3,
    xpCost: TIER_XP_COSTS[3],
    cooldownYears: TIER_COOLDOWN_YEARS[3],
    requiresId: 'maritime_treaty_envoy',
    deedHint: 'Diplomacy 14+ or active trade treaties',
    deedGate: (c, w) => {
      const r = (w.realms || []).find((rm) => rm.id === c.realmId);
      return (c.baseDiplomacy || 10) >= 14 || (r?.treasury || 0) >= 300;
    },
    description: '+2 Diplomacy; +25% Trade Node Power and smoother tariff diplomacy.',
    statDelta: { diplomacy: 2 },
  },
  {
    id: 'arbiter_of_vassal_oaths',
    name: 'Arbiter of Vassal Oaths',
    domain: 'Diplomacy',
    tier: 3,
    xpCost: TIER_XP_COSTS[3],
    cooldownYears: TIER_COOLDOWN_YEARS[3],
    requiresId: 'ward_keeper_of_marches',
    deedHint: 'Diplomacy 14+ or 300+ Prestige',
    deedGate: (c) => (c.baseDiplomacy || 10) >= 14 || (c.prestige || 0) >= 300,
    description: '+2 Diplomacy; +18% Aggressive Expansion decay and calmer tributary realms.',
    statDelta: { diplomacy: 2 },
  },
  {
    id: 'prince_of_perpetual_peace',
    name: 'Sovereign of Perpetual Peace',
    domain: 'Diplomacy',
    tier: 4,
    xpCost: TIER_XP_COSTS[4],
    cooldownYears: TIER_COOLDOWN_YEARS[4],
    requiresAnyOf: ['imperial_lawgiver', 'consul_of_free_leagues', 'arbiter_of_vassal_oaths'],
    deedHint: 'Diplomacy 17+ or 700+ Prestige',
    deedGate: (c) => (c.baseDiplomacy || 10) >= 17 || (c.prestige || 0) >= 700,
    description: '+4 Diplomacy; +40% Aggressive Expansion decay, +250 Prestige, and unshakeable court renown.',
    statDelta: { diplomacy: 4 },
  },

  // ======================= LEARNING (8) ========================
  {
    id: TIER_1_LEARN,
    name: 'Scriptorium Abbot',
    domain: 'Learning',
    tier: 1,
    xpCost: TIER_XP_COSTS[1],
    cooldownYears: TIER_COOLDOWN_YEARS[1],
    description: '+2 Learning; +12% research velocity and +25 Piety.',
    statDelta: { learning: 2 },
  },
  {
    id: 'cathedral_canonist',
    name: 'Cathedral Canonist',
    domain: 'Learning',
    tier: 2,
    xpCost: TIER_XP_COSTS[2],
    cooldownYears: TIER_COOLDOWN_YEARS[2],
    requiresId: TIER_1_LEARN,
    description: '+2 Learning; slows Clerical Grievance growth and bolsters canon trials.',
    statDelta: { learning: 2 },
  },
  {
    id: 'physic_almoner',
    name: 'Physic Almoner',
    domain: 'Learning',
    tier: 2,
    xpCost: TIER_XP_COSTS[2],
    cooldownYears: TIER_COOLDOWN_YEARS[2],
    requiresId: TIER_1_LEARN,
    description: '+2 Learning; -20% plague lethality and speeds epidemic recovery.',
    statDelta: { learning: 2 },
  },
  {
    id: 'archival_polymath',
    name: 'Archival Polymath',
    domain: 'Learning',
    tier: 2,
    xpCost: TIER_XP_COSTS[2],
    cooldownYears: TIER_COOLDOWN_YEARS[2],
    requiresId: TIER_1_LEARN,
    description: '+2 Learning; +15% innovation velocity and improves royal ward mentorship.',
    statDelta: { learning: 2 },
  },
  {
    id: 'royal_academy_patron',
    name: 'Royal Academy Patron',
    domain: 'Learning',
    tier: 3,
    xpCost: TIER_XP_COSTS[3],
    cooldownYears: TIER_COOLDOWN_YEARS[3],
    requiresId: 'archival_polymath',
    deedHint: 'Learning 14+ or 100+ Piety',
    deedGate: (c) => (c.baseLearning || 10) >= 14 || (c.piety || 0) >= 100,
    description: '+3 Learning; attracts elite Court Scholars and guards Guild Secrets against poaching.',
    statDelta: { learning: 3 },
  },
  {
    id: 'supreme_canon_jurist',
    name: 'Supreme Canon Jurist',
    domain: 'Learning',
    tier: 3,
    xpCost: TIER_XP_COSTS[3],
    cooldownYears: TIER_COOLDOWN_YEARS[3],
    requiresId: 'cathedral_canonist',
    deedHint: 'Learning 14+ or 120+ Piety',
    deedGate: (c) => (c.baseLearning || 10) >= 14 || (c.piety || 0) >= 120,
    description: '+2 Learning; +16% trial corruption detection and +80 Piety.',
    statDelta: { learning: 2 },
  },
  {
    id: 'grand_chirurgeon_warden',
    name: 'Grand Chirurgeon Warden',
    domain: 'Learning',
    tier: 3,
    xpCost: TIER_XP_COSTS[3],
    cooldownYears: TIER_COOLDOWN_YEARS[3],
    requiresId: 'physic_almoner',
    deedHint: 'Learning 14+ or survive an epidemic',
    deedGate: (c, w) => (c.baseLearning || 10) >= 14 || (w.epidemics?.length || 0) > 0,
    description: '+2 Learning; -25% plague lethality and +8% settlement carrying capacity.',
    statDelta: { learning: 2 },
  },
  {
    id: 'enlightened_polymath_rex',
    name: 'Enlightened Polymath',
    domain: 'Learning',
    tier: 4,
    xpCost: TIER_XP_COSTS[4],
    cooldownYears: TIER_COOLDOWN_YEARS[4],
    requiresAnyOf: ['royal_academy_patron', 'supreme_canon_jurist', 'grand_chirurgeon_warden'],
    deedHint: 'Learning 17+ or 220+ Piety',
    deedGate: (c) => (c.baseLearning || 10) >= 17 || (c.piety || 0) >= 220,
    description: '+4 Learning; +25% research velocity, +150 Piety, and master patron of the realm.',
    statDelta: { learning: 4 },
  },
];

export const MASTERY_BY_ID: Record<string, MasteryDefinition> = Object.fromEntries(
  MASTERY_CATALOG.map((m) => [m.id, m])
);

const LEGACY_PERK_MIGRATION: Record<string, string> = {
  martial_drill: 'field_drillmaster',
  martial_siegecraft: 'siege_sapper_captain',
  martial_exemplar: 'sovereign_warlord',
  steward_taxation: 'cadastral_auditor',
  steward_trade_guild: 'guild_factor',
  steward_architect: 'high_exchequer_architect',
  intrigue_whispers: 'cipher_clerk',
  intrigue_blackmail: 'iron_gaoler',
  intrigue_shadow_crown: 'shadow_chancellor',
  diplo_envoys: 'herald_of_concord',
  diplo_free_ports: 'maritime_treaty_envoy',
  diplo_peacemaker: 'dual_crown_chancellor',
};

const REVERSE_LEGACY_MIGRATION: Record<string, string> = Object.fromEntries(
  Object.entries(LEGACY_PERK_MIGRATION).map(([oldId, newId]) => [newId, oldId])
);

const AGE_TAPER_EXEMPT_TRAITS = new Set(['Robust', 'Athletic', 'Veteran Commander', 'Ironborn', 'Giant']);

const DOMAIN_STAT_KEY: Record<
  LifestyleDomain,
  'baseMartial' | 'baseStewardship' | 'baseIntrigue' | 'baseDiplomacy' | 'baseLearning'
> = {
  Martial: 'baseMartial',
  Stewardship: 'baseStewardship',
  Intrigue: 'baseIntrigue',
  Diplomacy: 'baseDiplomacy',
  Learning: 'baseLearning',
};

export interface XpBreakdownFactor {
  label: string;
  delta: number;
  kind: 'base' | 'bonus' | 'penalty' | 'mult';
}

export interface LifestyleXpBreakdown {
  domain: LifestyleDomain;
  monthlyRate: number;
  annualRate: number;
  baseRate: number;
  multiplier: number;
  factors: XpBreakdownFactor[];
}

export interface MasteryUnlockStatus {
  unlocked: boolean;
  reqMet: boolean;
  reqNames: string[];
  reqMode: 'all' | 'any';
  deedMet: boolean;
  cooldownRemainingYears: number;
  xpCurrent: number;
  xpCost: number;
  xpPercent: number;
  etaMonths: number | null;
  etaLabel: string;
  canUnlock: boolean;
  monthlyRate: number;
}

export function formatMonthsAsTimeline(months: number | null): string {
  if (months === null || !Number.isFinite(months) || months < 0) return 'Stalled';
  const rounded = Math.ceil(months);
  if (rounded <= 0) return 'Ready now';
  const yrs = Math.floor(rounded / 12);
  const rem = rounded % 12;
  if (yrs > 0 && rem > 0) return `~${yrs} yr${yrs === 1 ? '' : 's'} ${rem} mo`;
  if (yrs > 0) return `~${yrs} yr${yrs === 1 ? '' : 's'}`;
  return `~${rem} mo`;
}

function defaultStartingXpForAge(age?: number): number {
  const safeAge = Number.isFinite(age) ? (age as number) : 24;
  return Math.min(48, Math.max(12, Math.round((safeAge - 14) * 1.6)));
}

export function ensureCharacterLifestyle(char: Character | undefined, currentYear = 1042): CharacterLifestyleState | null {
  if (!char) return null;
  if (!char.lifestylePerks) char.lifestylePerks = [];
  const startXp = defaultStartingXpForAge(char.age);
  if (char.lifestyleXp === undefined) char.lifestyleXp = startXp;
  if (!char.completedAmbitions) char.completedAmbitions = [];

  if (!char.lifestyleState) {
    const domain: LifestyleDomain = (char.lifestyleFocus as LifestyleDomain) || 'Diplomacy';
    const migrated: string[] = [];
    for (const rawId of char.lifestylePerks) {
      const mapped = LEGACY_PERK_MIGRATION[rawId] || rawId;
      if (MASTERY_BY_ID[mapped] && !migrated.includes(mapped)) {
        migrated.push(mapped);
      }
    }
    const offXp = Math.min(20, Math.round(startXp * 0.35));
    char.lifestyleState = {
      activeDomain: domain,
      masteries: migrated,
      domainXp: {
        Martial: domain === 'Martial' ? char.lifestyleXp : offXp,
        Stewardship: domain === 'Stewardship' ? char.lifestyleXp : offXp,
        Intrigue: domain === 'Intrigue' ? char.lifestyleXp : offXp,
        Diplomacy: domain === 'Diplomacy' ? char.lifestyleXp : offXp,
        Learning: domain === 'Learning' ? char.lifestyleXp : offXp,
      },
      focusChangedYear: char.lastLifestyleFocusYear ?? currentYear,
      lastUnlockYearByDomain: {},
      deedsLog: [],
    };
  } else {
    for (const rawId of char.lifestylePerks) {
      const mapped = LEGACY_PERK_MIGRATION[rawId] || rawId;
      if (MASTERY_BY_ID[mapped] && !char.lifestyleState.masteries.includes(mapped)) {
        char.lifestyleState.masteries.push(mapped);
      }
    }
    if (char.lifestyleFocus && char.lifestyleState.activeDomain !== char.lifestyleFocus) {
      char.lifestyleState.activeDomain = char.lifestyleFocus;
    }
    if (!char.lifestyleState.lastUnlockYearByDomain) {
      char.lifestyleState.lastUnlockYearByDomain = {};
    }
  }

  return char.lifestyleState;
}

export function isCharacterCapableForMastery(char: Character | undefined): boolean {
  if (!char || char.isAlive === false) return false;
  if (char.captorId || char.hostageAtRealmId) return false;
  const status = (char.statusTrait || '').toLowerCase();
  if (status.includes('incapacit') || status.includes('imprison') || status.includes('dungeon')) {
    return false;
  }
  return true;
}

export function getMasteryEffectivenessFactor(char: Character | undefined, masteryId: string): number {
  if (!char || !isCharacterCapableForMastery(char)) return 0;
  const st = char.lifestyleState;
  const mappedId = LEGACY_PERK_MIGRATION[masteryId] || masteryId;
  const owns =
    (st?.masteries.includes(mappedId) ?? false) ||
    (char.lifestylePerks?.includes(masteryId) ?? false) ||
    (char.lifestylePerks?.includes(mappedId) ?? false);
  if (!owns) return 0;

  const def = MASTERY_BY_ID[mappedId];
  if (def?.domain === 'Martial' && (char.age || 0) >= 62) {
    const traits = collectAllCharacterTraits(char);
    const exempt = traits.some((t) => AGE_TAPER_EXEMPT_TRAITS.has(t));
    return exempt ? 1.0 : 0.75;
  }
  return 1.0;
}

export function hasActiveMastery(char: Character | undefined, masteryId: string): boolean {
  return getMasteryEffectivenessFactor(char, masteryId) > 0;
}

/**
 * Computes transparent monthly XP rate & modifier breakdown for a character in a domain.
 * Designed so Tier 1 takes ~2.5-4 yrs, Tier 2 ~5-7 yrs, Tier 3 ~8-11 yrs, and Tier 4 ~13-17 yrs.
 */
export function computeLifestyleXpBreakdown(
  char: Character | undefined,
  realm: Realm | undefined,
  w: WorldState,
  targetDomain?: LifestyleDomain
): LifestyleXpBreakdown {
  const domain: LifestyleDomain =
    targetDomain || char?.lifestyleState?.activeDomain || (char?.lifestyleFocus as LifestyleDomain) || 'Diplomacy';

  if (!char || !isCharacterCapableForMastery(char)) {
    return {
      domain,
      monthlyRate: 0,
      annualRate: 0,
      baseRate: 0,
      multiplier: 0,
      factors: [{ label: 'Incapable / Captive', delta: 0, kind: 'penalty' }],
    };
  }

  const factors: XpBreakdownFactor[] = [];
  const baseRate = 1.8;
  let total = baseRate;
  factors.push({ label: 'Active Study Base', delta: baseRate, kind: 'base' });

  const domStat = Number(char[DOMAIN_STAT_KEY[domain]] ?? 10);
  const domDelta = Math.max(-0.4, Math.min(1.2, Math.round(((domStat - 8) * 0.08) * 100) / 100));
  if (Math.abs(domDelta) >= 0.05) {
    total += domDelta;
    factors.push({ label: `${domain} Stat (${domStat})`, delta: domDelta, kind: domDelta > 0 ? 'bonus' : 'penalty' });
  }

  const learning = Number(char.baseLearning ?? 10);
  const learnDelta = Math.max(-0.3, Math.min(0.9, Math.round(((learning - 8) * 0.06) * 100) / 100));
  if (Math.abs(learnDelta) >= 0.05) {
    total += learnDelta;
    factors.push({ label: `Learning Aptitude (${learning})`, delta: learnDelta, kind: learnDelta > 0 ? 'bonus' : 'penalty' });
  }

  const traits = new Set(collectAllCharacterTraits(char));
  let traitDelta = 0;
  const traitLabels: string[] = [];
  if (traits.has('Genius')) { traitDelta += 0.9; traitLabels.push('Genius'); }
  else if (traits.has('Quick') || traits.has('Intelligent') || traits.has('Shrewd')) { traitDelta += 0.45; traitLabels.push('Quick'); }
  if (traits.has('Imbecile')) { traitDelta -= 0.9; traitLabels.push('Imbecile'); }
  else if (traits.has('Slow') || traits.has('Dull')) { traitDelta -= 0.45; traitLabels.push('Slow'); }
  if (traits.has('Scholar')) { traitDelta += 0.35; traitLabels.push('Scholar'); }
  if (traits.has('Diligent')) { traitDelta += 0.3; traitLabels.push('Diligent'); }
  if (traits.has('Patient')) { traitDelta += 0.2; traitLabels.push('Patient'); }
  if (traits.has('Ambitious')) { traitDelta += 0.2; traitLabels.push('Ambitious'); }
  if (traits.has('Lazy') || traits.has('Slothful')) { traitDelta -= 0.4; traitLabels.push('Lazy'); }
  if (traits.has('Drunkard')) { traitDelta -= 0.25; traitLabels.push('Drunkard'); }

  // Matching pinnacle education traits
  const hasTopEdu =
    (domain === 'Martial' && traits.has('Brilliant Strategist')) ||
    (domain === 'Stewardship' && traits.has('Midas Touched')) ||
    (domain === 'Intrigue' && traits.has('Elusive Shadow')) ||
    (domain === 'Diplomacy' && traits.has('Grey Eminence')) ||
    (domain === 'Learning' && traits.has('Mastermind Theologian'));
  if (hasTopEdu) {
    traitDelta += 0.45;
    traitLabels.push('Master Education');
  }

  traitDelta = Math.max(-1.1, Math.min(1.5, Math.round(traitDelta * 100) / 100));
  if (Math.abs(traitDelta) >= 0.05) {
    total += traitDelta;
    factors.push({
      label: `Traits (${traitLabels.slice(0, 3).join(', ')})`,
      delta: traitDelta,
      kind: traitDelta > 0 ? 'bonus' : 'penalty',
    });
  }

  const stress = char.stress || 0;
  if (stress >= 150) {
    total -= 0.6;
    factors.push({ label: 'Severe Stress', delta: -0.6, kind: 'penalty' });
  } else if (stress >= 100) {
    total -= 0.3;
    factors.push({ label: 'High Stress', delta: -0.3, kind: 'penalty' });
  } else if (stress >= 60) {
    total -= 0.12;
    factors.push({ label: 'Court Stress', delta: -0.12, kind: 'penalty' });
  }

  // Court scholars retained by this realm
  const scholars = (w.courtScholars || []).filter(
    (s) => s.realmId === (realm?.id || char.realmId) && s.unpaidYears < 1 && s.loyalty >= 30
  );
  if (scholars.length > 0) {
    const exactMatch = scholars.some((s) => s.discipline === domain);
    const schBonus = exactMatch ? 0.35 : 0.15;
    total += schBonus;
    factors.push({
      label: exactMatch ? 'Court Scholar (Matching)' : 'Court Scholar Patronage',
      delta: schBonus,
      kind: 'bonus',
    });
  }

  // Realm academic & civic institutions
  if (realm) {
    const rBurgs = (w.burgs || []).filter((b) => b.stateId === realm.id);
    let instBonus = 0;
    const instNames: string[] = [];
    if (rBurgs.some((b) => b.adoptedTechIds?.includes('guild_charter_universities'))) {
      instBonus += 0.45;
      instNames.push('University');
    }
    if (rBurgs.some((b) => b.adoptedTechIds?.includes('cathedral_schools_law'))) {
      instBonus += 0.25;
      instNames.push('Cathedral School');
    }
    if (rBurgs.some((b) => b.adoptedTechIds?.includes('moveable_type_press'))) {
      instBonus += 0.25;
      instNames.push('Printing Press');
    }
    if (instBonus > 0) {
      total += instBonus;
      factors.push({
        label: `Institutions (${instNames.join(', ')})`,
        delta: Math.round(instBonus * 100) / 100,
        kind: 'bonus',
      });
    }

    // Council mentorship in matching domain
    const matchingCouncilor = (w.characters || []).find((c) => {
      if (c.isAlive === false || c.id === char.id || c.realmId !== realm.id) return false;
      if (!isCouncilOffice(c.role) || !isCharacterCapableForMastery(c)) return false;
      const roleDom = mapRoleToDomain(c.role);
      return roleDom === domain && Number(c[DOMAIN_STAT_KEY[domain]] ?? 0) >= 12;
    });
    if (matchingCouncilor) {
      total += 0.25;
      factors.push({
        label: `Council Mentor (${matchingCouncilor.role})`,
        delta: 0.25,
        kind: 'bonus',
      });
    }

    // Crisis synergy bonus
    const inWar = (w.activeWars || []).some(
      (war) => war.attackerRealmId === realm.id || war.defenderRealmId === realm.id
    );
    const inFiscalCrisis = (realm.treasury || 0) < 50 || (realm.budget?.lastReport?.netBalance || 0) < -25;
    const inPlague = (w.epidemics || []).some((ep) =>
      (ep.infectedProvinceIds || []).some((pid) =>
        (w.provinces || []).some((p) => p.id === pid && p.realmId === realm.id)
      )
    );
    if (domain === 'Martial' && inWar) {
      total += 0.4;
      factors.push({ label: 'Active War Experience', delta: 0.4, kind: 'bonus' });
    } else if (domain === 'Learning' && inPlague) {
      total += 0.4;
      factors.push({ label: 'Plague Relief Study', delta: 0.4, kind: 'bonus' });
    } else if (domain === 'Stewardship' && inFiscalCrisis) {
      total += 0.4;
      factors.push({ label: 'Exchequer Crisis Reform', delta: 0.4, kind: 'bonus' });
    }
  }

  // Culture, religion, and age multipliers
  const mCult = CultureEngine.getCompiledCulture(w, char.cultureId || realm?.cultureId || realm?.culture);
  const mRel = ReligionEngine.getCompiledReligion(w, char.religionId || realm?.religionId || realm?.religion);
  const cultRelMult = Math.max(0.8, Math.min(1.35, (mCult?.scholarXpMult || 1.0) * (mRel?.techResearchMult || 1.0)));
  if (Math.abs(cultRelMult - 1.0) >= 0.03) {
    factors.push({
      label: 'Culture & Faith Modifier',
      delta: Math.round((cultRelMult - 1) * 100),
      kind: 'mult',
    });
  }

  let ageMult = 1.0;
  const age = char.age || 25;
  if (age >= 61 && !traits.has('Scholar')) {
    ageMult = 0.85;
    factors.push({ label: `Elder Pace (Age ${age})`, delta: -15, kind: 'mult' });
  } else if (age >= 45) {
    ageMult = 0.95;
  }

  const multiplier = Math.round(cultRelMult * ageMult * 1000) / 1000;
  const monthlyRate = Math.max(0.5, Math.min(6.5, Math.round(total * multiplier * 100) / 100));
  return {
    domain,
    monthlyRate,
    annualRate: Math.round(monthlyRate * 12 * 10) / 10,
    baseRate,
    multiplier,
    factors,
  };
}

export function setCharacterLifestyleFocus(
  char: Character,
  domain: LifestyleDomain,
  w: WorldState,
  bypassCooldown = false
): { success: boolean; summary: string } {
  const st = ensureCharacterLifestyle(char, w.currentYear);
  if (!st) return { success: false, summary: 'Character unavailable.' };
  if (st.activeDomain === domain) {
    return { success: true, summary: `${char.name} is already studying ${domain}.` };
  }
  const lastChanged = st.focusChangedYear ?? char.lastLifestyleFocusYear;
  if (!bypassCooldown && lastChanged !== undefined) {
    const elapsed = w.currentYear - lastChanged;
    if (elapsed < FOCUS_SWITCH_COOLDOWN_YEARS) {
      const rem = FOCUS_SWITCH_COOLDOWN_YEARS - elapsed;
      return {
        success: false,
        summary: `Lifestyle focus can be changed again in ${rem} year${rem === 1 ? '' : 's'}.`,
      };
    }
  }
  st.activeDomain = domain;
  st.focusChangedYear = w.currentYear;
  char.lifestyleFocus = domain;
  char.lastLifestyleFocusYear = w.currentYear;
  return { success: true, summary: `${char.name} shifted active study to ${domain}.` };
}

export function getMasteryPrereqInfo(
  def: MasteryDefinition,
  ownedSet: ReadonlySet<string>
): { met: boolean; names: string[]; mode: 'all' | 'any' } {
  if (def.requiresAnyOf && def.requiresAnyOf.length > 0) {
    const met = def.requiresAnyOf.some((id) => ownedSet.has(id));
    const names = def.requiresAnyOf.map((id) => MASTERY_BY_ID[id]?.name || id);
    return { met, names, mode: 'any' };
  }
  if (def.requiresId) {
    const met = ownedSet.has(def.requiresId);
    return { met, names: [MASTERY_BY_ID[def.requiresId]?.name || def.requiresId], mode: 'all' };
  }
  return { met: true, names: [], mode: 'all' };
}

export function getMasteryCooldownRemainingYears(
  char: Character,
  def: MasteryDefinition,
  currentYear: number
): number {
  const cd = def.cooldownYears ?? TIER_COOLDOWN_YEARS[def.tier];
  if (cd <= 0) return 0;
  const st = char.lifestyleState;
  const lastYear = st?.lastUnlockYearByDomain?.[def.domain] ?? char.lastPerkUnlockYear;
  if (lastYear === undefined) return 0;
  return Math.max(0, cd - (currentYear - lastYear));
}

export function getMasteryUnlockStatus(
  char: Character,
  mastery: MasteryDefinition,
  w: WorldState
): MasteryUnlockStatus {
  const st = ensureCharacterLifestyle(char, w.currentYear);
  const owned = new Set(st?.masteries || []);
  const unlocked = owned.has(mastery.id);
  const prereq = getMasteryPrereqInfo(mastery, owned);
  const deedMet = !mastery.deedGate || mastery.deedGate(char, w);
  const cooldownRemainingYears = unlocked
    ? 0
    : getMasteryCooldownRemainingYears(char, mastery, w.currentYear);

  const realm = (w.realms || []).find((r) => r.id === char.realmId);
  const breakdown = computeLifestyleXpBreakdown(char, realm, w, mastery.domain);
  const isActive = (st?.activeDomain || char.lifestyleFocus) === mastery.domain;
  const effectiveRate = isActive ? breakdown.monthlyRate : Math.round(breakdown.monthlyRate * 0.15 * 100) / 100;

  const domXp = st?.domainXp?.[mastery.domain] ?? 0;
  const xpCurrent = Math.round(Math.max(domXp, char.lifestyleXp || 0));
  const xpPercent = Math.min(100, Math.round((xpCurrent / mastery.xpCost) * 100));
  const xpNeeded = Math.max(0, mastery.xpCost - xpCurrent);
  const etaMonths = unlocked
    ? 0
    : xpNeeded <= 0
    ? 0
    : effectiveRate > 0
    ? xpNeeded / effectiveRate
    : null;

  let etaLabel = 'Ready now';
  if (unlocked) etaLabel = 'Mastered';
  else if (cooldownRemainingYears > 0 && xpNeeded <= 0) {
    etaLabel = `Cooldown: ${cooldownRemainingYears} yr${cooldownRemainingYears === 1 ? '' : 's'}`;
  } else if (etaMonths !== null && etaMonths > 0) {
    etaLabel = formatMonthsAsTimeline(etaMonths);
    if (cooldownRemainingYears > 0 && cooldownRemainingYears * 12 > etaMonths) {
      etaLabel = `Cooldown: ${cooldownRemainingYears} yr${cooldownRemainingYears === 1 ? '' : 's'}`;
    }
  } else if (etaMonths === null) {
    etaLabel = 'Stalled';
  }

  const capable = isCharacterCapableForMastery(char);
  const canUnlock =
    !unlocked &&
    capable &&
    prereq.met &&
    deedMet &&
    cooldownRemainingYears <= 0 &&
    xpCurrent >= mastery.xpCost;

  return {
    unlocked,
    reqMet: prereq.met,
    reqNames: prereq.names,
    reqMode: prereq.mode,
    deedMet,
    cooldownRemainingYears,
    xpCurrent,
    xpCost: mastery.xpCost,
    xpPercent,
    etaMonths,
    etaLabel,
    canUnlock,
    monthlyRate: effectiveRate,
  };
}

export interface RealmEffectiveMasteriesResult {
  weights: Map<string, number>;
  has: (masteryId: string) => boolean;
  strength: (masteryId: string) => number;
  activeContributors: Array<{ id: string; name: string; role: string; factor: number; masteries: string[] }>;
}

const realmMasteryCache = new WeakMap<
  WorldState,
  { key: string; map: Map<string, RealmEffectiveMasteriesResult> }
>();

function computeRealmMasteryCacheKey(w: WorldState): string {
  return `${w.currentYear || 0}|${w.month || 0}|c${w.characters?.length || 0}|s${w.courtScholars?.length || 0}`;
}

export function getRealmEffectiveMasteries(
  realm: Realm | undefined,
  w: WorldState,
  precomputedChars?: Character[]
): RealmEffectiveMasteriesResult {
  if (!realm) {
    return {
      weights: new Map<string, number>(),
      has: () => false,
      strength: () => 0,
      activeContributors: [],
    };
  }

  // Fast tick-scoped memo keyed by world date, population/scholar counts, and ruler/mastery signature
  // so callers inside carryingCapacity/economy/warfare don't rescan all characters thousands of times/month.
  const tickKey = computeRealmMasteryCacheKey(w);
  let bucket = realmMasteryCache.get(w);
  if (!bucket || bucket.key !== tickKey) {
    bucket = { key: tickKey, map: new Map() };
    realmMasteryCache.set(w, bucket);
  }
  if (!precomputedChars) {
    const cached = bucket.map.get(realm.id);
    if (cached) return cached;
  }

  const weights = new Map<string, number>();
  const activeContributors: Array<{ id: string; name: string; role: string; factor: number; masteries: string[] }> = [];

  const realmChars =
    precomputedChars ||
    (w.characters || []).filter((c) => c.realmId === realm.id && c.isAlive !== false);

  const monarch = realmChars.find((c) => c.id === realm.rulerId) || (w.characters || []).find((c) => c.id === realm.rulerId);
  if (monarch && isCharacterCapableForMastery(monarch)) {
    const st = ensureCharacterLifestyle(monarch, w.currentYear);
    const mIds = st?.masteries || [];
    for (const id of mIds) {
      const f = getMasteryEffectivenessFactor(monarch, id);
      if (f > 0) weights.set(id, Math.max(weights.get(id) || 0, f));
    }
    if (mIds.length > 0) {
      activeContributors.push({
        id: monarch.id,
        name: monarch.name,
        role: 'Sovereign',
        factor: 1.0,
        masteries: [...mIds],
      });
    }
  }

  // Council 50% Mastery Delegation
  for (const ch of realmChars) {
    if (ch.id === monarch?.id) continue;
    if (!isCouncilOffice(ch.role)) continue;
    if (!isCharacterCapableForMastery(ch)) continue;
    const st = ensureCharacterLifestyle(ch, w.currentYear);
    const mIds = st?.masteries || [];
    for (const id of mIds) {
      const f = getMasteryEffectivenessFactor(ch, id) * 0.5;
      if (f > 0) weights.set(id, Math.max(weights.get(id) || 0, f));
    }
    if (mIds.length > 0) {
      activeContributors.push({
        id: ch.id,
        name: ch.name,
        role: ch.role,
        factor: 0.5,
        masteries: [...mIds],
      });
    }
  }

  // Paid Court Scholars lend specialized domain support (35% weight on T1 foundation)
  const scholars = (w.courtScholars || []).filter(
    (s) => s.realmId === realm.id && s.unpaidYears < 1 && s.loyalty >= 30
  );
  const disciplineTier1: Record<LifestyleDomain, string> = {
    Martial: TIER_1_MARTIAL,
    Stewardship: TIER_1_STEWARD,
    Intrigue: TIER_1_INTRIGUE,
    Diplomacy: TIER_1_DIPLO,
    Learning: TIER_1_LEARN,
  };
  for (const sch of scholars) {
    const grantId = disciplineTier1[sch.discipline];
    if (grantId) {
      weights.set(grantId, Math.max(weights.get(grantId) || 0, 0.35));
    }
  }

  const result: RealmEffectiveMasteriesResult = {
    weights,
    has: (masteryId: string) => {
      const mapped = LEGACY_PERK_MIGRATION[masteryId] || masteryId;
      return (weights.get(mapped) || 0) > 0;
    },
    strength: (masteryId: string) => {
      const mapped = LEGACY_PERK_MIGRATION[masteryId] || masteryId;
      return weights.get(mapped) || 0;
    },
    activeContributors,
  };
  if (!precomputedChars) {
    bucket.map.set(realm.id, result);
  }
  return result;
}

export function getRealmLifestyleModifierSummary(
  realm: Realm | undefined,
  w: WorldState
): Array<{ label: string; value: string; domain: LifestyleDomain }> {
  if (!realm) return [];
  const eff = getRealmEffectiveMasteries(realm, w);
  const items: Array<{ label: string; value: string; domain: LifestyleDomain }> = [];

  const combatPct = Math.round(
    (0.1 * eff.strength('field_drillmaster') +
      0.14 * eff.strength('sovereign_warlord') +
      0.08 * eff.strength('artillery_ordnance_master') +
      0.18 * eff.strength('immortal_strategist')) *
      100
  );
  if (combatPct > 0) items.push({ label: 'Battle Power', value: `+${combatPct}%`, domain: 'Martial' });

  const siegePct = Math.round(
    (0.25 * eff.strength('siege_sapper_captain') +
      0.15 * eff.strength('turncoat_paymaster') +
      0.2 * eff.strength('artillery_ordnance_master') +
      0.2 * eff.strength('sovereign_of_whispers')) *
      100
  );
  if (siegePct > 0) items.push({ label: 'Siege Breach', value: `+${siegePct}%`, domain: 'Martial' });

  const defPct = Math.round(
    (0.2 * eff.strength('iron_bastion_marshal') + 0.15 * eff.strength('march_ward_commander')) * 100
  );
  if (defPct > 0) items.push({ label: 'Garrison Defense', value: `+${defPct}%`, domain: 'Martial' });

  const taxPct = Math.round(
    (0.08 * eff.strength('cadastral_auditor') +
      0.1 * eff.strength('royal_estate_surveyor') +
      0.15 * eff.strength('golden_age_treasurer')) *
      100
  );
  if (taxPct > 0) items.push({ label: 'Tax Collection', value: `+${taxPct}%`, domain: 'Stewardship' });

  const tradePct = Math.round(
    (0.25 * eff.strength('guild_factor') +
      0.2 * eff.strength('maritime_treaty_envoy') +
      0.25 * eff.strength('consul_of_free_leagues') +
      0.18 * eff.strength('golden_age_treasurer')) *
      100
  );
  if (tradePct > 0) items.push({ label: 'Trade Power', value: `+${tradePct}%`, domain: 'Stewardship' });

  const capPct = Math.round(
    (0.1 * eff.strength('polder_and_granary_warden') +
      0.12 * eff.strength('royal_estate_surveyor') +
      0.08 * eff.strength('grand_chirurgeon_warden')) *
      100
  );
  if (capPct > 0) items.push({ label: 'Carrying Cap.', value: `+${capPct}%`, domain: 'Stewardship' });

  const aePct = Math.round(
    (0.25 * eff.strength('dual_crown_chancellor') +
      0.18 * eff.strength('arbiter_of_vassal_oaths') +
      0.4 * eff.strength('prince_of_perpetual_peace')) *
      100
  );
  if (aePct > 0) items.push({ label: 'AE Decay', value: `+${aePct}%`, domain: 'Diplomacy' });

  const researchPct = Math.round(
    (0.12 * eff.strength('scriptorium_abbot') +
      0.15 * eff.strength('archival_polymath') +
      0.25 * eff.strength('enlightened_polymath_rex')) *
      100
  );
  if (researchPct > 0) items.push({ label: 'Research Speed', value: `+${researchPct}%`, domain: 'Learning' });

  const plaguePct = Math.round(
    (0.2 * eff.strength('physic_almoner') + 0.25 * eff.strength('grand_chirurgeon_warden')) * 100
  );
  if (plaguePct > 0) items.push({ label: 'Plague Relief', value: `-${Math.min(50, plaguePct)}%`, domain: 'Learning' });

  const auditPct = Math.round(
    (0.12 * eff.strength('cadastral_auditor') +
      0.15 * eff.strength('lord_inquisitor_of_seals') +
      0.16 * eff.strength('supreme_canon_jurist')) *
      100
  );
  if (auditPct > 0) items.push({ label: 'Graft Detection', value: `+${auditPct}%`, domain: 'Intrigue' });

  return items;
}

export function awardLifestyleDeed(
  char: Character | undefined,
  domain: LifestyleDomain,
  deed: string,
  xp: number,
  w: WorldState,
  pivotOnCrisis = false
): void {
  if (!char || !isCharacterCapableForMastery(char)) return;
  const st = ensureCharacterLifestyle(char, w.currentYear);
  if (!st) return;

  const clampedXp = Math.max(0, Math.round(xp * 10) / 10);
  st.domainXp[domain] = Math.min(900, Math.round(((st.domainXp[domain] || 0) + clampedXp) * 10) / 10);
  char.lifestyleXp = Math.min(1200, Math.round(((char.lifestyleXp || 0) + clampedXp) * 10) / 10);

  const entry: LifestyleDeedEntry = {
    year: w.currentYear,
    domain,
    deed,
    xp: clampedXp,
  };
  st.deedsLog.unshift(entry);
  if (st.deedsLog.length > 24) st.deedsLog.length = 24;

  if (pivotOnCrisis && st.activeDomain !== domain && w.currentYear - st.focusChangedYear >= FOCUS_SWITCH_COOLDOWN_YEARS) {
    st.activeDomain = domain;
    st.focusChangedYear = w.currentYear;
    char.lifestyleFocus = domain;
    char.lastLifestyleFocusYear = w.currentYear;
  }
}

export function unlockMasteryForCharacter(
  char: Character,
  masteryOrLegacyId: string,
  w: WorldState
): { success: boolean; summary: string } {
  const st = ensureCharacterLifestyle(char, w.currentYear);
  if (!st) return { success: false, summary: 'Character unavailable.' };
  const resolvedId = LEGACY_PERK_MIGRATION[masteryOrLegacyId] || masteryOrLegacyId;
  const def = MASTERY_BY_ID[resolvedId];
  if (!def) return { success: false, summary: 'Mastery definition not found.' };

  if (st.masteries.includes(def.id)) {
    return { success: false, summary: `${def.name} is already mastered by ${char.name}.` };
  }
  const prereq = getMasteryPrereqInfo(def, new Set(st.masteries));
  if (!prereq.met) {
    const label = prereq.mode === 'any' ? prereq.names.join(' OR ') : prereq.names.join(', ');
    return { success: false, summary: `Requires prerequisite mastery: ${label}.` };
  }
  const cdRem = getMasteryCooldownRemainingYears(char, def, w.currentYear);
  if (cdRem > 0) {
    return {
      success: false,
      summary: `Tier ${def.tier} study requires ${cdRem} more year${cdRem === 1 ? '' : 's'} of consolidation.`,
    };
  }
  if (def.deedGate && !def.deedGate(char, w)) {
    return { success: false, summary: `Requires qualifying deed: ${def.deedHint || def.domain}.` };
  }
  const availableXp = Math.max(char.lifestyleXp || 0, st.domainXp[def.domain] || 0);
  if (availableXp < def.xpCost) {
    return {
      success: false,
      summary: `Requires ${def.xpCost} XP (Current: ${Math.round(availableXp)}).`,
    };
  }

  char.lifestyleXp = Math.max(0, Math.round(((char.lifestyleXp || 0) - def.xpCost) * 10) / 10);
  st.domainXp[def.domain] = Math.max(0, Math.round(((st.domainXp[def.domain] || 0) - def.xpCost * 0.7) * 10) / 10);
  st.masteries.push(def.id);
  if (!st.lastUnlockYearByDomain) st.lastUnlockYearByDomain = {};
  st.lastUnlockYearByDomain[def.domain] = w.currentYear;
  st.lastUnlockMonth = w.month || 1;
  char.lastPerkUnlockYear = w.currentYear;

  if (!char.lifestylePerks!.includes(def.id)) char.lifestylePerks!.push(def.id);
  const reverseOld = REVERSE_LEGACY_MIGRATION[def.id];
  if (reverseOld && !char.lifestylePerks!.includes(reverseOld)) {
    char.lifestylePerks!.push(reverseOld);
  }

  if (def.statDelta.martial) char.baseMartial = (char.baseMartial || 10) + def.statDelta.martial;
  if (def.statDelta.stewardship) char.baseStewardship = (char.baseStewardship || 10) + def.statDelta.stewardship;
  if (def.statDelta.intrigue) char.baseIntrigue = (char.baseIntrigue || 10) + def.statDelta.intrigue;
  if (def.statDelta.diplomacy) char.baseDiplomacy = (char.baseDiplomacy || 10) + def.statDelta.diplomacy;
  if (def.statDelta.learning) char.baseLearning = (char.baseLearning || 10) + def.statDelta.learning;
  if (def.statDelta.prowess) char.baseProwess = (char.baseProwess || 10) + def.statDelta.prowess;

  if (def.id === 'field_drillmaster') {
    char.menAtArms = (char.menAtArms || 100) + 60;
  } else if (def.id === 'sovereign_warlord') {
    char.prestige = (char.prestige || 100) + 150;
  } else if (def.id === 'immortal_strategist') {
    char.prestige = (char.prestige || 100) + 200;
  } else if (def.id === 'iron_gaoler') {
    char.dread = Math.min(100, (char.dread || 0) + 20);
  } else if (def.id === 'lord_inquisitor_of_seals') {
    char.dread = Math.min(100, (char.dread || 0) + 15);
  } else if (def.id === 'sovereign_of_whispers') {
    char.dread = Math.min(100, (char.dread || 0) + 20);
  } else if (def.id === 'herald_of_concord') {
    char.prestige = (char.prestige || 100) + 120;
  } else if (def.id === 'prince_of_perpetual_peace') {
    char.prestige = (char.prestige || 100) + 250;
  } else if (def.id === 'scriptorium_abbot') {
    char.piety = (char.piety || 50) + 25;
  } else if (def.id === 'supreme_canon_jurist') {
    char.piety = (char.piety || 50) + 80;
  } else if (def.id === 'enlightened_polymath_rex') {
    char.piety = (char.piety || 50) + 150;
  }

  st.deedsLog.unshift({
    year: w.currentYear,
    domain: def.domain,
    deed: `Mastered ${def.name} (Tier ${def.tier})`,
    xp: def.xpCost,
  });
  if (st.deedsLog.length > 24) st.deedsLog.length = 24;

  if (char.realmId) {
    if (!w.activePerksByRealm) w.activePerksByRealm = {};
    if (char.role === 'Monarch') {
      w.activePerksByRealm[char.realmId] = [...(char.lifestylePerks || [])];
    }
  }

  if (!w.history) w.history = [];
  if (char.role === 'Monarch') {
    pushHistoricalEvent(w, {
      id: `hist_mast_${w.currentYear}_${char.id}_${def.id}`,
      year: w.currentYear,
      title: `Sovereign Mastery: ${def.name}`,
      category: 'Dynastic Drama',
      description: `${char.name} mastered "${def.name}" (Tier ${def.tier} ${def.domain}), reshaping royal statecraft.`,
      primaryActorId: char.id,
      realmId: char.realmId,
    });
  }

  return { success: true, summary: `${char.name} mastered ${def.name} (Tier ${def.tier} ${def.domain})!` };
}

function mapRoleToDomain(role?: string): LifestyleDomain {
  if (role === 'Marshal' || role === 'Lord Constable') return 'Martial';
  if (role === 'Steward' || role === 'Master of the Mint' || role === 'Caravan Warden') return 'Stewardship';
  if (role === 'Spymaster') return 'Intrigue';
  if (role === 'Court Chaplain' || role === 'High Archivist' || role === 'Grand Inquisitor') return 'Learning';
  return 'Diplomacy';
}

export interface CouncilPoliticsSummary {
  meritocraticCouncilors: number;
  snubbedDukes: number;
  adminEfficiencyBonusPct: number;
  aristocraticFrictionScore: number;
}

export function evaluateRealmCouncilPolitics(
  realm: Realm,
  w: WorldState,
  precomputedChars?: Character[]
): CouncilPoliticsSummary {
  const chars = precomputedChars || (w.characters || []).filter((c) => c.realmId === realm.id && c.isAlive !== false);
  const councilors = chars.filter((c) => isCouncilOffice(c.role) && isCharacterCapableForMastery(c));
  const dukes = chars.filter((c) => (c.titleTier === 'Duke' || c.role === 'Vassal Duke') && isCharacterCapableForMastery(c));

  const isLowbornOrGentry = (c: Character) =>
    !c.isNobleHouse || /^(commoner|commoners|unknown|lowborn)$/i.test((c.houseName || '').trim());

  const meritocraticCouncilors = councilors.filter(isLowbornOrGentry).length;
  const snubbedDukes = meritocraticCouncilors > 0 ? dukes.filter((d) => !isCouncilOffice(d.role)).length : 0;

  const avgSkill =
    councilors.length > 0
      ? councilors.reduce(
          (acc, c) =>
            acc +
            Math.max(c.baseDiplomacy || 8, c.baseMartial || 8, c.baseStewardship || 8, c.baseIntrigue || 8, c.baseLearning || 8),
          0
        ) / councilors.length
      : 9;

  const meritReform = w.politicalSystem?.civilService === 'Merit-Based Civil Service';
  const frictionRaw = snubbedDukes * meritocraticCouncilors * (meritReform ? 3.5 : 7);
  const adminEfficiencyBonusPct = Math.round(
    Math.min(20, meritocraticCouncilors * 3 + Math.max(0, avgSkill - 11) * 1.2) * 10
  ) / 10;

  return {
    meritocraticCouncilors,
    snubbedDukes,
    adminEfficiencyBonusPct,
    aristocraticFrictionScore: Math.round(Math.min(40, frictionRaw)),
  };
}

export function stepCouncilPolitics(w: WorldState, realmCharsByRealm?: Map<string, Character[]>): void {
  const meritReform = w.politicalSystem?.civilService === 'Merit-Based Civil Service';
  for (const realm of w.realms || []) {
    if (realm.countyIds.length === 0) continue;
    const chars = realmCharsByRealm?.get(realm.id) || (w.characters || []).filter((c) => c.realmId === realm.id && c.isAlive !== false);
    const monarch = chars.find((c) => c.id === realm.rulerId);
    if (!monarch) continue;

    const councilors = chars.filter((c) => isCouncilOffice(c.role) && isCharacterCapableForMastery(c));
    const dukes = chars.filter((c) => (c.titleTier === 'Duke' || c.role === 'Vassal Duke') && isCharacterCapableForMastery(c));
    const isLowborn = (c: Character) =>
      !c.isNobleHouse || /^(commoner|commoners|unknown|lowborn)$/i.test((c.houseName || '').trim());

    const meritCount = councilors.filter(isLowborn).length;
    const snubbedDukes = meritCount > 0 ? dukes.filter((d) => !isCouncilOffice(d.role)) : [];

    for (const duke of snubbedDukes) {
      if (!duke.opinions) duke.opinions = {};
      const penalty = meritReform ? -1 : -2;
      duke.opinions[monarch.id] = Math.max(-100, (duke.opinions[monarch.id] ?? 10) + penalty);
      if (duke.opinions[monarch.id] <= -25) {
        realm.unrestPenalty = Math.min(25, Math.round(((realm.unrestPenalty || 0) + 0.35) * 10) / 10);
      }
    }

    for (const mc of councilors) {
      if (!isLowborn(mc)) continue;
      if (!mc.opinions) mc.opinions = {};
      mc.opinions[monarch.id] = Math.min(100, (mc.opinions[monarch.id] ?? 20) + 2);
      const bestStat = Math.max(
        mc.baseDiplomacy || 8,
        mc.baseMartial || 8,
        mc.baseStewardship || 8,
        mc.baseIntrigue || 8,
        mc.baseLearning || 8
      );
      if (bestStat >= 13) {
        awardLifestyleDeed(mc, mapRoleToDomain(mc.role), `Distinguished meritocratic service as ${mc.role}`, 6, w, false);
      }
    }
  }
}

export function calculateRealmScholarAnnualStipends(realmId: string, w: WorldState): number {
  let total = 0;
  for (const s of w.courtScholars || []) {
    if (s.realmId === realmId) {
      total += s.annualStipend || 14;
    }
  }
  return Math.round(total * 10) / 10;
}

export function settleRealmScholarsAnnualOutcome(
  realmId: string,
  paid: boolean,
  w: WorldState
): void {
  for (const s of w.courtScholars || []) {
    if (s.realmId !== realmId) continue;
    if (paid) {
      s.unpaidYears = 0;
      s.loyalty = Math.min(100, s.loyalty + 4);
    } else {
      s.unpaidYears = (s.unpaidYears || 0) + 1;
      s.loyalty = Math.max(0, s.loyalty - 22);
    }
  }
}

function ensureInitialCourtScholars(
  w: WorldState,
  burgsByRealm: Map<string, Burg[]>,
  charsByRealm: Map<string, Character[]>
): void {
  if (!w.courtScholars) w.courtScholars = [];
  const scholarsByRealm = new Map<string, CourtScholar[]>();
  for (const s of w.courtScholars) {
    const arr = scholarsByRealm.get(s.realmId) || [];
    arr.push(s);
    scholarsByRealm.set(s.realmId, arr);
  }

  const rng = new PRNG(`scholars_${w.settings?.seed || 'world'}_${w.currentYear}`);
  const disciplines: LifestyleDomain[] = ['Learning', 'Stewardship', 'Martial', 'Diplomacy', 'Intrigue'];

  for (const realm of w.realms || []) {
    if (realm.countyIds.length === 0) continue;
    const existing = scholarsByRealm.get(realm.id) || [];
    const realmBurgs = burgsByRealm.get(realm.id) || [];
    if (realmBurgs.length === 0) continue;

    const monarch = (charsByRealm.get(realm.id) || []).find((c) => c.id === realm.rulerId);
    const hasAcademyMastery = monarch ? hasActiveMastery(monarch, 'royal_academy_patron') : false;
    const hasPolymathRex = monarch ? hasActiveMastery(monarch, 'enlightened_polymath_rex') : false;
    const maxScholars = hasPolymathRex ? 3 : hasAcademyMastery || realmBurgs.length >= 6 ? 2 : 1;

    if (existing.length < maxScholars && ((realm.treasury || 0) >= 85 || existing.length === 0)) {
      const capital = realmBurgs.find((b) => b.id === realm.capitalBurgId) || realmBurgs[0];
      const culture = (w.cultures || []).find((cu) => cu.id === realm.cultureId || cu.name === realm.culture);
      const firstName = generateCultureAwareFirstName(
        culture?.name || realm.culture,
        rng.next() > 0.25 ? 'male' : 'female',
        undefined,
        `scholar_${realm.id}_${w.currentYear}_${existing.length}`
      );
      const discipline = disciplines[Math.floor(rng.next() * disciplines.length)] || 'Learning';
      const baseLearn = 12 + Math.floor(rng.next() * 7) + (hasAcademyMastery ? 2 : 0) + (hasPolymathRex ? 2 : 0);
      const stipend = Math.round((10 + Math.max(0, baseLearn - 10) * 1.5) * 10) / 10;

      const scholar: CourtScholar = {
        id: `scholar_${realm.id}_${w.currentYear}_${existing.length}_${Math.floor(rng.next() * 999)}`,
        name: `Magister ${firstName}`,
        realmId: realm.id,
        patronCharacterId: monarch?.id || realm.rulerId,
        discipline,
        learning: baseLearn,
        loyalty: 68,
        annualStipend: stipend,
        unpaidYears: 0,
        homeBurgId: capital.id,
        createdYear: w.currentYear,
      };
      w.courtScholars.push(scholar);
    }
  }
}

export function stepCourtScholarsAnnual(
  w: WorldState,
  burgsByRealm: Map<string, Burg[]>,
  charsByRealm: Map<string, Character[]>
): void {
  ensureInitialCourtScholars(w, burgsByRealm, charsByRealm);
  if (!w.courtScholars || w.courtScholars.length === 0) return;

  const activeRealms = (w.realms || []).filter((r) => r.countyIds.length > 0 && (burgsByRealm.get(r.id)?.length || 0) > 0);
  const realmById = new Map<string, Realm>(activeRealms.map((r) => [r.id, r]));

  for (const scholar of w.courtScholars) {
    const homeRealm = realmById.get(scholar.realmId);
    if (!homeRealm) {
      const fallback = activeRealms.find((r) => (r.treasury || 0) > 100);
      if (fallback) {
        scholar.realmId = fallback.id;
        scholar.patronCharacterId = fallback.rulerId;
        scholar.homeBurgId = (burgsByRealm.get(fallback.id)?.[0]?.id) || scholar.homeBurgId;
        scholar.unpaidYears = 0;
        scholar.loyalty = 55;
      }
      continue;
    }

    const homeMonarch = (charsByRealm.get(homeRealm.id) || []).find((c) => c.id === homeRealm.rulerId);
    const hasAcademyShield = homeMonarch
      ? hasActiveMastery(homeMonarch, 'royal_academy_patron') || hasActiveMastery(homeMonarch, 'enlightened_polymath_rex')
      : false;

    if (scholar.unpaidYears >= 1 || scholar.loyalty < 28) {
      const wealthierSuitors = activeRealms
        .filter((r) => r.id !== homeRealm.id && (r.treasury || 0) >= 180)
        .sort((a, b) => (b.treasury || 0) - (a.treasury || 0));

      const poacher = wealthierSuitors[0];
      if (poacher && (!hasAcademyShield || scholar.unpaidYears >= 2)) {
        const prevRealmName = homeRealm.name;
        const poachCapital = (burgsByRealm.get(poacher.id) || [])[0];
        scholar.realmId = poacher.id;
        scholar.patronCharacterId = poacher.rulerId;
        if (poachCapital) scholar.homeBurgId = poachCapital.id;
        scholar.unpaidYears = 0;
        scholar.loyalty = 64;

        if (w.techState?.firstMoverByTech) {
          if (!w.techState.leakedSecretsByTech) w.techState.leakedSecretsByTech = {};
          for (const [techId, fm] of Object.entries(w.techState.firstMoverByTech)) {
            if (fm.realmId === homeRealm.id && fm.monopolyUntilYear > w.currentYear) {
              const list = w.techState.leakedSecretsByTech[techId] || [];
              if (!list.includes(poacher.id)) {
                list.push(poacher.id);
                w.techState.leakedSecretsByTech[techId] = list;
              }
            }
          }
        }

        if (!w.history) w.history = [];
        pushHistoricalEvent(w, {
          id: `hist_poach_${w.currentYear}_${scholar.id}`,
          year: w.currentYear,
          title: `Scholar Defection: ${scholar.name}`,
          category: 'Dynastic Drama',
          description: `After unpaid stipends at the court of ${prevRealmName}, ${scholar.name} defected to ${poacher.name}, carrying confidential treatises and guild methods.`,
          realmId: poacher.id,
        });
        continue;
      }
    }

    if (homeRealm.realmLaws?.censorship) {
      scholar.loyalty = Math.max(10, scholar.loyalty - 5);
    }

    const youngWards = (charsByRealm.get(homeRealm.id) || []).filter(
      (c) => c.age >= 6 && c.age <= 16 && (c.role === 'Crown Heir' || c.role === 'Heir' || c.role === 'Child')
    );
    if (youngWards.length > 0 && scholar.loyalty >= 45) {
      const ward = youngWards[0];
      if (!ward.wardMentorId) ward.wardMentorId = scholar.id;
      if ((ward.baseLearning || 8) < 16 && worldRand(w, 'lifestyle_mentor', ward.id, scholar.id) < 0.35) {
        ward.baseLearning = (ward.baseLearning || 8) + 1;
      }
    }
  }
}

export function stepLifestyleAndScholarsMonthly(w: WorldState, monthsDelta = 1): void {
  const burgsByRealm = new Map<string, Burg[]>();
  for (const b of w.burgs || []) {
    if (!b.stateId) continue;
    const arr = burgsByRealm.get(b.stateId) || [];
    arr.push(b);
    burgsByRealm.set(b.stateId, arr);
  }

  const charsByRealm = new Map<string, Character[]>();
  for (const c of w.characters || []) {
    if (c.isAlive === false || !c.realmId) continue;
    const arr = charsByRealm.get(c.realmId) || [];
    arr.push(c);
    charsByRealm.set(c.realmId, arr);
  }

  const activeWarsByRealm = new Set<string>();
  for (const war of w.activeWars || []) {
    activeWarsByRealm.add(war.attackerRealmId);
    activeWarsByRealm.add(war.defenderRealmId);
  }

  const infectedRealmIds = new Set<string>();
  for (const ep of w.epidemics || []) {
    for (const pid of ep.infectedProvinceIds || []) {
      const prov = (w.provinces || []).find((p) => p.id === pid);
      if (prov?.realmId) infectedRealmIds.add(prov.realmId);
    }
  }

  for (const realm of w.realms || []) {
    if (realm.countyIds.length === 0) continue;
    const realmChars = charsByRealm.get(realm.id) || [];
    const monarch = realmChars.find((c) => c.id === realm.rulerId);
    if (!monarch) continue;

    const st = ensureCharacterLifestyle(monarch, w.currentYear);
    if (!st) continue;

    const mCult = CultureEngine.getCompiledCulture(w, monarch.cultureId || realm.cultureId || realm.culture);
    if (!monarch.lifestyleFocus && mCult?.preferredLifestyleDomain) {
      st.activeDomain = mCult.preferredLifestyleDomain;
      monarch.lifestyleFocus = mCult.preferredLifestyleDomain;
    }

    const currentDomain = st.activeDomain;
    const breakdown = computeLifestyleXpBreakdown(monarch, realm, w, currentDomain);
    const activeGain = Math.round(breakdown.monthlyRate * monthsDelta * 10) / 10;
    const passiveTrickle = Math.round(breakdown.monthlyRate * 0.15 * monthsDelta * 10) / 10;

    st.domainXp[currentDomain] = Math.min(900, Math.round(((st.domainXp[currentDomain] || 0) + activeGain) * 10) / 10);
    monarch.lifestyleXp = Math.min(1200, Math.round(((monarch.lifestyleXp || 0) + activeGain) * 10) / 10);

    // Subtle breadth trickle into secondary domains
    if (passiveTrickle > 0) {
      for (const dom of ['Martial', 'Stewardship', 'Intrigue', 'Diplomacy', 'Learning'] as LifestyleDomain[]) {
        if (dom === currentDomain) continue;
        st.domainXp[dom] = Math.min(900, Math.round(((st.domainXp[dom] || 0) + passiveTrickle) * 10) / 10);
      }
    }

    // Crisis-driven vocation pivots & occasional field deeds (modest XP so pacing stays realistic)
    const inWar = activeWarsByRealm.has(realm.id);
    const inFiscalCrisis = (realm.treasury || 0) < 50 || (realm.budget?.lastReport?.netBalance || 0) < -25;
    const inPlague = infectedRealmIds.has(realm.id);
    if (inWar && monthsDelta > 0 && currentDomain !== 'Martial') {
      awardLifestyleDeed(monarch, 'Martial', 'Wartime strategic command', 0.6 * monthsDelta, w, true);
    } else if (inPlague && currentDomain !== 'Learning') {
      awardLifestyleDeed(monarch, 'Learning', 'Coordinating plague relief & infirmaries', 0.6 * monthsDelta, w, true);
    } else if (inFiscalCrisis && currentDomain !== 'Stewardship') {
      awardLifestyleDeed(monarch, 'Stewardship', 'Emergency exchequer retrenchment', 0.6 * monthsDelta, w, true);
    }

    // Councilors steadily grow in their office domain (slower than monarch)
    for (const ch of realmChars) {
      if (ch.id === monarch.id || !isCouncilOffice(ch.role) || !isCharacterCapableForMastery(ch)) continue;
      const cst = ensureCharacterLifestyle(ch, w.currentYear);
      if (!cst) continue;
      const cDom = mapRoleToDomain(ch.role);
      const councilGain = Math.round(1.6 * monthsDelta * 10) / 10;
      cst.activeDomain = cDom;
      cst.domainXp[cDom] = Math.min(900, Math.round(((cst.domainXp[cDom] || 0) + councilGain) * 10) / 10);
      ch.lifestyleXp = Math.min(900, Math.round(((ch.lifestyleXp || 0) + councilGain) * 10) / 10);

      // AI councilors gradually unlock up to 3 masteries when genuinely eligible
      if (cst.masteries.length < 3 && isCharacterCapableForMastery(ch)) {
        const ownedSet = new Set(cst.masteries);
        const domXp = cst.domainXp?.[cDom] ?? 0;
        const xpCurrent = Math.round(Math.max(domXp, ch.lifestyleXp || 0));
        const candidate = MASTERY_CATALOG.find((m) => {
          if (m.domain !== cDom || m.tier > 3 || ownedSet.has(m.id)) return false;
          // Fast numeric/state pre-checks avoid calling computeLifestyleXpBreakdown (which scans all characters/burgs)
          if (xpCurrent < m.xpCost) return false;
          if (!getMasteryPrereqInfo(m, ownedSet).met) return false;
          if (getMasteryCooldownRemainingYears(ch, m, w.currentYear) > 0) return false;
          if (m.deedGate && !m.deedGate(ch, w)) return false;
          return true;
        });
        if (candidate) {
          unlockMasteryForCharacter(ch, candidate.id, w);
        }
      }
    }
  }

  const month = w.month || 1;
  const curYr = w.currentYear || 1042;
  const worldAny = w as unknown as { __lastAnnualLifestyleYear?: number };
  if (
    month === 1 ||
    monthsDelta >= 12 ||
    worldAny.__lastAnnualLifestyleYear !== curYr ||
    !w.courtScholars ||
    w.courtScholars.length === 0
  ) {
    worldAny.__lastAnnualLifestyleYear = curYr;
    stepCouncilPolitics(w, charsByRealm);
    stepCourtScholarsAnnual(w, burgsByRealm, charsByRealm);
  }
}
