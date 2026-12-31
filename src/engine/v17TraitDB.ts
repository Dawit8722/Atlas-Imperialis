/**
 * GRAND STRATEGY V17 LIVING ARCHITECTURE - COMPLETE 72-TRAIT DATABASE
 * Full port from Python V17 architecture with stats, system hooks, deeply merged
 * disposition multipliers, conflict/replacement rules, and full AI strategy weights.
 */
import { Character } from '../types/world';
import { traitLabel } from '../utils/labels';
export type V17Stat = 'MARTIAL' | 'DIPLOMACY' | 'STEWARDSHIP' | 'INTRIGUE' | 'LEARNING';
import { globalModRegistry } from './modSystem/registryManager';

export type V17TraitCategory = 'PHYSICAL' | 'MENTAL' | 'BEHAVIORAL' | 'LIFE_EXPERIENCE' | 'CONGENITAL' | 'COMMANDER' | 'LEGAL';
export type V17TraitRarity = 'COMMON' | 'UNCOMMON' | 'RARE' | 'LEGENDARY';
export type V17TraitSource = 'GENETIC' | 'BIRTH_CONDITION' | 'LIFE_EVENT' | 'AGE' | 'STRESS_BREAK';
/**
 * System hooks consumed as multipliers by V17 formulas.
 * Note: `HEALTH` is a mortality/illness hazard multiplier (identical polarity to `MORTALITY_RISK`):
 * values < 1.0 improve longevity, values > 1.0 increase death/illness risk.
 */
export type V17SystemHook = 'ORBIT_DECAY' | 'SECRET_GEN' | 'ECONOMY' | 'POPULISM' | 'STRESS_RESIST' | 'FERTILITY' | 'HEALTH' | 'MORTALITY_RISK';
export type V17AIStrategy = 'COURT_PROXIMITY' | 'SOVEREIGN_GRAVITAS' | 'FACTION_REBELLION' | 'ROMANCE_AND_DYNASTY';

export interface V17DispositionMods {
  amb_mult?: number;
  loy_mult?: number;
  par_mult?: number;
  con_mult?: number;
}

export interface V17TraitDef {
  name: string;
  /** Original IP player-facing label (internal ID remains `name` for save safety). */
  displayName: string;
  category: V17TraitCategory;
  rarity: V17TraitRarity;
  source: V17TraitSource;
  inheritable: boolean;
  reqEvent: boolean;
  minAge: number;
  maxAge: number;
  stats: Partial<Record<V17Stat, number>>;
  hooks: Partial<Record<V17SystemHook, number>>;
  disposition: Required<V17DispositionMods>;
  aiWeights: Partial<Record<V17AIStrategy, number>>;
  opposites?: readonly string[];
  replaces?: readonly string[];
  description?: string;
}

const TRAIT_REGISTRY: Record<string, V17TraitDef> = {};

function register(
  def: Omit<Partial<V17TraitDef>, 'disposition'> & {
    name: string;
    category: V17TraitCategory;
    disposition?: V17DispositionMods;
  }
): void {
  TRAIT_REGISTRY[def.name] = {
    name: def.name,
    displayName: def.displayName || traitLabel(def.name),
    category: def.category,
    rarity: def.rarity || 'COMMON',
    source: def.source || 'GENETIC',
    inheritable: def.inheritable ?? false,
    reqEvent: def.reqEvent ?? false,
    minAge: def.minAge ?? 0,
    maxAge: def.maxAge ?? 999,
    stats: def.stats || {},
    hooks: def.hooks || {},
    // Deep fallback merge prevents undefined/NaN multiplying downstream
    disposition: {
      amb_mult: def.disposition?.amb_mult ?? 1.0,
      loy_mult: def.disposition?.loy_mult ?? 1.0,
      par_mult: def.disposition?.par_mult ?? 1.0,
      con_mult: def.disposition?.con_mult ?? 1.0,
    },
    aiWeights: def.aiWeights || {},
    opposites: def.opposites || [],
    replaces: def.replaces || [],
    description: def.description || '',
  };
}

// ============================================================================
// 1. PHYSICAL (15)
// ============================================================================
register({
  name: 'Beautiful',
  category: 'PHYSICAL',
  rarity: 'UNCOMMON',
  source: 'GENETIC',
  inheritable: true,
  stats: { DIPLOMACY: 0.2 },
  hooks: { FERTILITY: 1.15, ORBIT_DECAY: 0.8 },
  aiWeights: { COURT_PROXIMITY: 1.35, ROMANCE_AND_DYNASTY: 1.5 },
  opposites: ['Ugly'],
  description: 'Striking symmetry and celestial poise that softens the hearts of monarchs.',
});

register({
  name: 'Ugly',
  category: 'PHYSICAL',
  rarity: 'UNCOMMON',
  source: 'GENETIC',
  inheritable: true,
  stats: { DIPLOMACY: -0.15 },
  hooks: { FERTILITY: 0.9, ORBIT_DECAY: 1.15 },
  aiWeights: { COURT_PROXIMITY: 0.75, ROMANCE_AND_DYNASTY: 0.5 },
  opposites: ['Beautiful'],
  description: 'Rough, asymmetrical visage that draws uneasy murmurs in court corridors.',
});

register({
  name: 'Herculean',
  category: 'PHYSICAL',
  rarity: 'RARE',
  source: 'GENETIC',
  inheritable: true,
  stats: { MARTIAL: 0.3 },
  hooks: { HEALTH: 0.85, MORTALITY_RISK: 0.85 },
  aiWeights: { SOVEREIGN_GRAVITAS: 1.4, FACTION_REBELLION: 1.2 },
  opposites: ['Feeble'],
  description: 'Towering sinew, unyielding stamina, and crushing vanguard power.',
});

register({
  name: 'Feeble',
  category: 'PHYSICAL',
  rarity: 'UNCOMMON',
  source: 'GENETIC',
  inheritable: true,
  stats: { MARTIAL: -0.3 },
  hooks: { HEALTH: 1.25, MORTALITY_RISK: 1.25 },
  aiWeights: { SOVEREIGN_GRAVITAS: 0.7, FACTION_REBELLION: 0.6 },
  opposites: ['Herculean', 'Robust'],
  description: 'Fragile constitution that falters beneath the weight of iron plate.',
});

register({
  name: 'Giant',
  category: 'PHYSICAL',
  rarity: 'LEGENDARY',
  source: 'GENETIC',
  inheritable: true,
  stats: { MARTIAL: 0.25, DIPLOMACY: -0.1 },
  hooks: { HEALTH: 0.95, MORTALITY_RISK: 0.95 },
  aiWeights: { SOVEREIGN_GRAVITAS: 1.5, COURT_PROXIMITY: 1.1 },
  opposites: ['Dwarf'],
  description: 'Colossal stature towering over common men, striking raw terror.',
});

register({
  name: 'Dwarf',
  category: 'PHYSICAL',
  rarity: 'LEGENDARY',
  source: 'GENETIC',
  inheritable: true,
  stats: { MARTIAL: -0.2, INTRIGUE: 0.15, STEWARDSHIP: 0.1 },
  aiWeights: { SOVEREIGN_GRAVITAS: 0.85, COURT_PROXIMITY: 1.2 },
  opposites: ['Giant'],
  description: 'Diminutive frame sharpening sharp wits, bookkeeping, and watchful eyes.',
});

register({
  name: 'Clubfooted',
  category: 'PHYSICAL',
  rarity: 'UNCOMMON',
  source: 'BIRTH_CONDITION',
  inheritable: true,
  stats: { MARTIAL: -0.15 },
  aiWeights: { SOVEREIGN_GRAVITAS: 0.9 },
  description: 'A twisted heel from birth, hindering swift charges upon the field.',
});

register({
  name: 'Hunchbacked',
  category: 'PHYSICAL',
  rarity: 'RARE',
  source: 'BIRTH_CONDITION',
  inheritable: true,
  stats: { DIPLOMACY: -0.1, INTRIGUE: 0.1 },
  aiWeights: { COURT_PROXIMITY: 0.8, FACTION_REBELLION: 1.1 },
  description: 'A curved spine that inspires superstitious awe and clandestine cunning.',
});

register({
  name: 'Wheezing',
  category: 'PHYSICAL',
  rarity: 'UNCOMMON',
  source: 'AGE',
  minAge: 50,
  stats: { MARTIAL: -0.2, LEARNING: 0.1 },
  hooks: { HEALTH: 1.25, MORTALITY_RISK: 1.25 },
  aiWeights: { SOVEREIGN_GRAVITAS: 0.85, COURT_PROXIMITY: 0.8 },
  description: 'Labored lungs with advancing years, yielding martial vigor to quiet scrolls.',
});

register({
  name: 'Robust',
  category: 'PHYSICAL',
  rarity: 'COMMON',
  source: 'GENETIC',
  inheritable: true,
  hooks: { HEALTH: 0.8, MORTALITY_RISK: 0.8, FERTILITY: 1.1 },
  aiWeights: { SOVEREIGN_GRAVITAS: 1.15 },
  opposites: ['Feeble'],
  description: 'Flourishing vital organs and stubborn resistance against pestilence.',
});

register({
  name: 'Ill',
  category: 'PHYSICAL',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  hooks: { HEALTH: 1.35, MORTALITY_RISK: 1.35, FERTILITY: 0.8 },
  aiWeights: { COURT_PROXIMITY: 0.5, FACTION_REBELLION: 0.7, ROMANCE_AND_DYNASTY: 0.6 },
  description: 'Stricken with burning humors, chills, and pestilential fever.',
});

register({
  name: 'Inbred',
  category: 'PHYSICAL',
  rarity: 'UNCOMMON',
  source: 'BIRTH_CONDITION',
  inheritable: true,
  hooks: { HEALTH: 1.4, MORTALITY_RISK: 1.4, FERTILITY: 0.5, STRESS_RESIST: 0.75 },
  aiWeights: { SOVEREIGN_GRAVITAS: 0.7, COURT_PROXIMITY: 0.8 },
  description: 'The perilous toll of pure-blood dynastic unions over generations.',
});

register({
  name: 'Incapable',
  category: 'PHYSICAL',
  rarity: 'RARE',
  source: 'AGE',
  minAge: 60,
  stats: { MARTIAL: -0.5, DIPLOMACY: -0.5, STEWARDSHIP: -0.5, INTRIGUE: -0.5, LEARNING: -0.5 },
  hooks: { STRESS_RESIST: 0.7, HEALTH: 1.5, MORTALITY_RISK: 1.5 },
  aiWeights: { COURT_PROXIMITY: 0.1, SOVEREIGN_GRAVITAS: 0.1, FACTION_REBELLION: 0.05, ROMANCE_AND_DYNASTY: 0.05 },
  description: 'Bedridden and infirm, unable to hold the royal scepter without a regent.',
});

register({
  name: 'Fertile',
  category: 'PHYSICAL',
  rarity: 'UNCOMMON',
  source: 'GENETIC',
  inheritable: true,
  hooks: { FERTILITY: 1.5 },
  aiWeights: { ROMANCE_AND_DYNASTY: 1.4 },
  opposites: ['Barren'],
  description: 'Blessed with fruitful lineage, securing an abundance of lawful heirs.',
});

register({
  name: 'Barren',
  category: 'PHYSICAL',
  rarity: 'RARE',
  source: 'GENETIC',
  inheritable: true,
  hooks: { FERTILITY: 0.1 },
  aiWeights: { ROMANCE_AND_DYNASTY: 0.3 },
  opposites: ['Fertile'],
  description: 'Unable to bring forth seed or cradle young successors to the cradle.',
});

register({
  name: 'Pregnant',
  category: 'PHYSICAL',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  inheritable: false,
  reqEvent: true,
  minAge: 16,
  maxAge: 50,
  stats: { MARTIAL: -0.1 },
  hooks: { FERTILITY: 0.0, HEALTH: 1.05, MORTALITY_RISK: 1.05 },
  aiWeights: { ROMANCE_AND_DYNASTY: 1.2, FACTION_REBELLION: 0.6 },
  opposites: ['Barren'],
  description: 'Carrying an unborn child; gestation takes 9 months until delivery.',
});

// ============================================
// 2. MENTAL (7)
// ============================================
register({
  name: 'Genius',
  category: 'MENTAL',
  rarity: 'LEGENDARY',
  source: 'GENETIC',
  inheritable: true,
  stats: { MARTIAL: 0.4, DIPLOMACY: 0.4, STEWARDSHIP: 0.4, INTRIGUE: 0.4, LEARNING: 0.4 },
  hooks: { SECRET_GEN: 1.3, STRESS_RESIST: 0.85 },
  disposition: { amb_mult: 1.2 },
  aiWeights: { COURT_PROXIMITY: 1.4, SOVEREIGN_GRAVITAS: 1.3, FACTION_REBELLION: 0.85, ROMANCE_AND_DYNASTY: 1.2 },
  opposites: ['Slow', 'Imbecile', 'Dull'],
  replaces: ['Quick'],
  description: 'A mind that grasps statecraft, philosophy, and siege mathematics with effortless brilliance.',
});

register({
  name: 'Quick',
  category: 'MENTAL',
  rarity: 'UNCOMMON',
  source: 'GENETIC',
  inheritable: true,
  stats: { LEARNING: 0.2, STEWARDSHIP: 0.1 },
  aiWeights: { COURT_PROXIMITY: 1.2, SOVEREIGN_GRAVITAS: 1.15 },
  opposites: ['Slow', 'Imbecile', 'Dull'],
  description: 'Keen perceptive intellect and agile comprehension of royal ledgers.',
});

register({
  name: 'Slow',
  category: 'MENTAL',
  rarity: 'UNCOMMON',
  source: 'GENETIC',
  inheritable: true,
  stats: { LEARNING: -0.2, STEWARDSHIP: -0.1 },
  aiWeights: { COURT_PROXIMITY: 0.7, FACTION_REBELLION: 1.2 },
  opposites: ['Genius', 'Quick', 'Shrewd'],
  description: 'Plodding comprehension requiring patient counselors to explain royal treaties.',
});

register({
  name: 'Imbecile',
  category: 'MENTAL',
  rarity: 'RARE',
  source: 'BIRTH_CONDITION',
  inheritable: true,
  stats: { MARTIAL: -0.5, DIPLOMACY: -0.5, STEWARDSHIP: -0.5, INTRIGUE: -0.5, LEARNING: -0.5 },
  disposition: { amb_mult: 0.5, con_mult: 0.8 },
  aiWeights: { COURT_PROXIMITY: 0.3, SOVEREIGN_GRAVITAS: 0.3, FACTION_REBELLION: 0.5, ROMANCE_AND_DYNASTY: 0.5 },
  opposites: ['Genius', 'Quick', 'Shrewd'],
  description: 'A cloud over the intellect, entirely reliant on dynastic regents and protectors.',
});

register({
  name: 'Shrewd',
  category: 'MENTAL',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  stats: { INTRIGUE: 0.25, STEWARDSHIP: 0.2 },
  aiWeights: { COURT_PROXIMITY: 1.3, FACTION_REBELLION: 0.8 },
  opposites: ['Dull', 'Slow', 'Imbecile'],
  description: 'Sharpened by palace intrigue and hard experience into a calculating judge of men.',
});

register({
  name: 'Dull',
  category: 'MENTAL',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  stats: { INTRIGUE: -0.2, STEWARDSHIP: -0.15 },
  aiWeights: { COURT_PROXIMITY: 0.8, FACTION_REBELLION: 1.15 },
  opposites: ['Shrewd', 'Quick', 'Genius'],
  description: 'Lacking curiosity for hidden motives or subtle financial sleights of hand.',
});

register({
  name: 'Lunatic',
  category: 'MENTAL',
  rarity: 'RARE',
  source: 'STRESS_BREAK',
  inheritable: true,
  stats: { INTRIGUE: 0.2, DIPLOMACY: -0.2 },
  hooks: { STRESS_RESIST: 0.7 },
  aiWeights: { COURT_PROXIMITY: 0.6, SOVEREIGN_GRAVITAS: 1.6, FACTION_REBELLION: 1.7 },
  description: 'Beset by visions and irrational royal decrees that confound foreign ambassadors.',
});

// ============================================
// 3. BEHAVIORAL (24)
// ============================================
register({
  name: 'Ambitious',
  category: 'BEHAVIORAL',
  rarity: 'COMMON',
  source: 'LIFE_EVENT',
  stats: { INTRIGUE: 0.2 },
  hooks: { STRESS_RESIST: 0.85 },
  disposition: { amb_mult: 2.0 },
  aiWeights: { COURT_PROXIMITY: 1.5, FACTION_REBELLION: 1.4, SOVEREIGN_GRAVITAS: 1.4, ROMANCE_AND_DYNASTY: 1.2 },
  opposites: ['Content'],
  description: 'Yearns for higher crowns and dominion; will never rest content as a minor lord.',
});

register({
  name: 'Content',
  category: 'BEHAVIORAL',
  rarity: 'COMMON',
  source: 'LIFE_EVENT',
  disposition: { amb_mult: 0.5, con_mult: 1.5 },
  aiWeights: { COURT_PROXIMITY: 0.7, FACTION_REBELLION: 0.3, SOVEREIGN_GRAVITAS: 0.6, ROMANCE_AND_DYNASTY: 0.9 },
  opposites: ['Ambitious'],
  description: 'Pleased with current estates and honors, posing little threat of mutiny to their liege.',
});

register({
  name: 'Lazy',
  category: 'BEHAVIORAL',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  disposition: { amb_mult: 0.6, con_mult: 1.2 },
  aiWeights: { COURT_PROXIMITY: 0.5, FACTION_REBELLION: 0.4, SOVEREIGN_GRAVITAS: 0.6 },
  opposites: ['Diligent'],
  description: 'Prefers long banquets and afternoon slumbers over inspecting border fortifications.',
});

register({
  name: 'Diligent',
  category: 'BEHAVIORAL',
  rarity: 'COMMON',
  source: 'LIFE_EVENT',
  stats: { STEWARDSHIP: 0.2 },
  disposition: { con_mult: 0.9 },
  aiWeights: { COURT_PROXIMITY: 1.3, SOVEREIGN_GRAVITAS: 1.3 },
  opposites: ['Lazy'],
  description: 'Examines every ledger and tax collector account down to the copper coin.',
});

register({
  name: 'Greedy',
  category: 'BEHAVIORAL',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  hooks: { ECONOMY: 1.4, POPULISM: 0.8 },
  disposition: { amb_mult: 1.3 },
  aiWeights: { SOVEREIGN_GRAVITAS: 1.5, FACTION_REBELLION: 1.1 },
  opposites: ['Generous'],
  description: 'Hoards golden bullion in subterranean vaults and squeezes tenant grain dues.',
});

register({
  name: 'Generous',
  category: 'BEHAVIORAL',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  hooks: { ECONOMY: 0.75, POPULISM: 1.25 },
  aiWeights: { SOVEREIGN_GRAVITAS: 0.85, COURT_PROXIMITY: 1.2 },
  opposites: ['Greedy'],
  description: 'Bestows gold on bards, builds almshouses, and wins the hearts of the peasant folk.',
});

register({
  name: 'Chaste',
  category: 'BEHAVIORAL',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  stats: { LEARNING: 0.2 },
  hooks: { FERTILITY: 0.65, STRESS_RESIST: 1.15 },
  aiWeights: { ROMANCE_AND_DYNASTY: 0.25 },
  opposites: ['Lustful'],
  description: 'Pious restraint guarding against the carnal temptations of courtly romance.',
});

register({
  name: 'Lustful',
  category: 'BEHAVIORAL',
  rarity: 'COMMON',
  source: 'LIFE_EVENT',
  hooks: { FERTILITY: 1.35, STRESS_RESIST: 0.85 },
  aiWeights: { ROMANCE_AND_DYNASTY: 2.0, COURT_PROXIMITY: 1.2 },
  opposites: ['Chaste'],
  description: 'Driven by intense courtly passions, forbidden trysts, and scandalous chambers.',
});

register({
  name: 'Wrathful',
  category: 'BEHAVIORAL',
  rarity: 'COMMON',
  source: 'LIFE_EVENT',
  stats: { MARTIAL: 0.25 },
  hooks: { STRESS_RESIST: 0.75 },
  disposition: { amb_mult: 1.4 },
  aiWeights: { FACTION_REBELLION: 1.8, SOVEREIGN_GRAVITAS: 1.2 },
  opposites: ['Patient'],
  description: 'Quick to summon the executioner or declare blood vendettas upon the slightest slight.',
});

register({
  name: 'Patient',
  category: 'BEHAVIORAL',
  rarity: 'COMMON',
  source: 'LIFE_EVENT',
  stats: { STEWARDSHIP: 0.2 },
  hooks: { STRESS_RESIST: 1.2 },
  aiWeights: { FACTION_REBELLION: 0.65, COURT_PROXIMITY: 1.25 },
  opposites: ['Wrathful'],
  description: 'Waits for years for the optimal moment to strike, biding time like an old spider.',
});

register({
  name: 'Trusting',
  category: 'BEHAVIORAL',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  stats: { DIPLOMACY: 0.2 },
  disposition: { par_mult: 0.6 },
  aiWeights: { FACTION_REBELLION: 0.4, COURT_PROXIMITY: 1.2 },
  opposites: ['Paranoid'],
  description: 'Believes in the solemn word of sworn vassals, blind to daggers in the dark.',
});

register({
  name: 'Paranoid',
  category: 'BEHAVIORAL',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  stats: { INTRIGUE: 0.3 },
  hooks: { SECRET_GEN: 1.5, STRESS_RESIST: 0.75 },
  disposition: { par_mult: 1.8 },
  aiWeights: { COURT_PROXIMITY: 1.3, FACTION_REBELLION: 1.3 },
  opposites: ['Trusting'],
  description: 'Suspects cupbearers, spouses, and councilors alike of secret treason.',
});

register({
  name: 'Honest',
  category: 'BEHAVIORAL',
  rarity: 'COMMON',
  source: 'LIFE_EVENT',
  stats: { DIPLOMACY: 0.25 },
  hooks: { SECRET_GEN: 0.6 },
  aiWeights: { FACTION_REBELLION: 0.75, COURT_PROXIMITY: 1.1 },
  opposites: ['Deceitful'],
  description: 'Cannot bear falsehood; feudal agreements are sacred bonds unbroken by coin.',
});

register({
  name: 'Deceitful',
  category: 'BEHAVIORAL',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  stats: { INTRIGUE: 0.3 },
  hooks: { SECRET_GEN: 1.4 },
  aiWeights: { COURT_PROXIMITY: 1.4, FACTION_REBELLION: 1.35, ROMANCE_AND_DYNASTY: 1.2 },
  opposites: ['Honest'],
  description: 'Speaks with honeyed tongue while slipping poison into the rival chalice.',
});

register({
  name: 'Just',
  category: 'BEHAVIORAL',
  rarity: 'COMMON',
  source: 'LIFE_EVENT',
  stats: { STEWARDSHIP: 0.2, DIPLOMACY: 0.1 },
  hooks: { POPULISM: 1.25 },
  aiWeights: { SOVEREIGN_GRAVITAS: 1.35, FACTION_REBELLION: 0.7 },
  opposites: ['Arbitrary'],
  description: 'Upholds ancient kingdom charters impartially, venerated by nobles and serfs alike.',
});

register({
  name: 'Arbitrary',
  category: 'BEHAVIORAL',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  hooks: { POPULISM: 0.75 },
  aiWeights: { FACTION_REBELLION: 1.3, SOVEREIGN_GRAVITAS: 1.2 },
  opposites: ['Just'],
  description: 'Rules by whim and temper, dispensing land and dungeons without written trial.',
});

register({
  name: 'Compassionate',
  category: 'BEHAVIORAL',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  stats: { DIPLOMACY: 0.2 },
  hooks: { POPULISM: 1.2 },
  aiWeights: { FACTION_REBELLION: 0.6, ROMANCE_AND_DYNASTY: 1.2 },
  opposites: ['Callous'],
  description: 'Mourns the deaths of common levies and grants clemency to defeated rebels.',
});

register({
  name: 'Callous',
  category: 'BEHAVIORAL',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  hooks: { POPULISM: 0.8 },
  aiWeights: { FACTION_REBELLION: 1.35, SOVEREIGN_GRAVITAS: 1.25 },
  opposites: ['Compassionate'],
  description: 'Cold and indifferent to human suffering; sees vassals merely as chess pieces.',
});

register({
  name: 'Zealous',
  category: 'BEHAVIORAL',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  hooks: { POPULISM: 1.25 },
  aiWeights: { FACTION_REBELLION: 1.3, SOVEREIGN_GRAVITAS: 1.3 },
  opposites: ['Cynical'],
  description: 'Burns heretics at the stake and bows devoutly before holy pontiffs.',
});

register({
  name: 'Cynical',
  category: 'BEHAVIORAL',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  stats: { INTRIGUE: 0.25 },
  hooks: { STRESS_RESIST: 1.15 },
  aiWeights: { COURT_PROXIMITY: 1.25, ROMANCE_AND_DYNASTY: 0.8 },
  opposites: ['Zealous'],
  description: 'Views clerical rituals and divine prophecies as cynical tools of political mastery.',
});

register({
  name: 'Brave',
  category: 'BEHAVIORAL',
  rarity: 'COMMON',
  source: 'LIFE_EVENT',
  stats: { MARTIAL: 0.25 },
  hooks: { STRESS_RESIST: 1.25 },
  aiWeights: { FACTION_REBELLION: 1.6, SOVEREIGN_GRAVITAS: 1.3 },
  opposites: ['Craven'],
  description: 'First over the castle walls during a siege, rallying wavering infantry.',
});

register({
  name: 'Craven',
  category: 'BEHAVIORAL',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  stats: { MARTIAL: -0.25 },
  hooks: { STRESS_RESIST: 0.75 },
  aiWeights: { FACTION_REBELLION: 0.15, SOVEREIGN_GRAVITAS: 0.6, COURT_PROXIMITY: 0.7 },
  opposites: ['Brave'],
  description: 'Shivers in fear during claimant wars and seeks any excuse to avoid the frontlines.',
});

register({
  name: 'Gregarious',
  category: 'BEHAVIORAL',
  rarity: 'COMMON',
  source: 'LIFE_EVENT',
  stats: { DIPLOMACY: 0.25 },
  aiWeights: { COURT_PROXIMITY: 1.7, ROMANCE_AND_DYNASTY: 1.4 },
  opposites: ['Shy'],
  description: 'The life of every royal feast, forming alliances over flagons of spiced wine.',
});

register({
  name: 'Shy',
  category: 'BEHAVIORAL',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  stats: { LEARNING: 0.2, DIPLOMACY: -0.2 },
  aiWeights: { COURT_PROXIMITY: 0.35, ROMANCE_AND_DYNASTY: 0.6 },
  opposites: ['Gregarious'],
  description: 'Withdrawn and uncomfortable under the gaze of crowded court retinues.',
});

// ============================================
// 4. LIFE EXPERIENCE (12)
// ============================================
register({
  name: 'Wounded',
  category: 'LIFE_EXPERIENCE',
  rarity: 'COMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { MARTIAL: -0.15 },
  hooks: { HEALTH: 1.2, MORTALITY_RISK: 1.2 },
  aiWeights: { FACTION_REBELLION: 0.85 },
  description: 'Nursing a bleeding saber cut or broken rib sustained in battle or travel.',
});

register({
  name: 'Maimed',
  category: 'LIFE_EXPERIENCE',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { MARTIAL: -0.25, DIPLOMACY: -0.15, INTRIGUE: 0.2 },
  aiWeights: { COURT_PROXIMITY: 0.8, FACTION_REBELLION: 0.8 },
  description: 'Permanently scarred by loss of a limb or deep disfiguring feudal trauma.',
});

register({
  name: 'Blinded',
  category: 'LIFE_EXPERIENCE',
  rarity: 'RARE',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { MARTIAL: -0.4, DIPLOMACY: -0.3, INTRIGUE: 0.4, LEARNING: 0.3 },
  aiWeights: { COURT_PROXIMITY: 0.4, FACTION_REBELLION: 0.5, SOVEREIGN_GRAVITAS: 0.7 },
  description: 'Deprived of sight by hot iron decree; now perceives the world through whispered shadows.',
});

register({
  name: 'Tortured',
  category: 'LIFE_EXPERIENCE',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  hooks: { HEALTH: 1.3, MORTALITY_RISK: 1.3, STRESS_RESIST: 0.7, SECRET_GEN: 1.3 },
  aiWeights: { FACTION_REBELLION: 1.75, COURT_PROXIMITY: 0.4 },
  description: 'Endured the rack and thumbscrew in deep royal dungeons; haunted by nightmares.',
});

register({
  name: 'Imprisoned',
  category: 'LIFE_EXPERIENCE',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  hooks: { HEALTH: 1.25, MORTALITY_RISK: 1.25, STRESS_RESIST: 0.65, FERTILITY: 0.0 },
  disposition: { par_mult: 1.4 },
  aiWeights: { COURT_PROXIMITY: 0.0, SOVEREIGN_GRAVITAS: 0.05, FACTION_REBELLION: 0.0, ROMANCE_AND_DYNASTY: 0.0 },
  description: 'Held in dark oubliettes awaiting royal ransom or judicial execution.',
});

register({
  name: 'Exiled',
  category: 'LIFE_EXPERIENCE',
  rarity: 'RARE',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { INTRIGUE: 0.2 },
  disposition: { amb_mult: 1.4 },
  aiWeights: { FACTION_REBELLION: 2.2, COURT_PROXIMITY: 0.1 },
  description: 'Cast beyond the realm borders; harbors bitter dreams of triumphant return.',
});

register({
  name: 'Betrayed',
  category: 'LIFE_EXPERIENCE',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { INTRIGUE: 0.25 },
  disposition: { par_mult: 1.5, loy_mult: 0.6 },
  aiWeights: { FACTION_REBELLION: 1.7, COURT_PROXIMITY: 0.5 },
  description: 'Stabbed in the back by a sworn friend or lover; trust is forever extinguished.',
});

register({
  name: 'Survived_Assassination',
  category: 'LIFE_EXPERIENCE',
  rarity: 'RARE',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { INTRIGUE: 0.2 },
  disposition: { par_mult: 1.4 },
  aiWeights: { COURT_PROXIMITY: 0.6, FACTION_REBELLION: 1.3 },
  description: 'Warded off an assassin’s poisoned blade in the dead of night; checks shadows obsessively.',
});

register({
  name: 'Paranoid_Break',
  category: 'LIFE_EXPERIENCE',
  rarity: 'RARE',
  source: 'STRESS_BREAK',
  reqEvent: true,
  stats: { INTRIGUE: 0.4 },
  hooks: { STRESS_RESIST: 0.5, SECRET_GEN: 1.5 },
  disposition: { par_mult: 2.0 },
  aiWeights: { COURT_PROXIMITY: 0.3, FACTION_REBELLION: 1.6 },
  description: 'Suffered a total psychotic break; convinced the entire court is in league to murder them.',
});

register({
  name: 'Tyrannical',
  category: 'LIFE_EXPERIENCE',
  rarity: 'RARE',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { MARTIAL: 0.2 },
  disposition: { amb_mult: 1.5 },
  aiWeights: { SOVEREIGN_GRAVITAS: 1.8, FACTION_REBELLION: 0.6 },
  description: 'Despised across the provinces for arbitrary executions, land seizures, and cruel taxation.',
});

register({
  name: 'Depressed',
  category: 'LIFE_EXPERIENCE',
  rarity: 'RARE',
  source: 'STRESS_BREAK',
  reqEvent: true,
  stats: { MARTIAL: -0.3, DIPLOMACY: -0.3, STEWARDSHIP: -0.3, INTRIGUE: -0.3, LEARNING: -0.3 },
  hooks: { STRESS_RESIST: 0.6, FERTILITY: 0.7, HEALTH: 1.2, MORTALITY_RISK: 1.2 },
  aiWeights: { COURT_PROXIMITY: 0.5, SOVEREIGN_GRAVITAS: 0.5, FACTION_REBELLION: 0.6, ROMANCE_AND_DYNASTY: 0.4 },
  description: 'Weighed down by grief and black melancholy, struggling to rise from royal bedchambers.',
});

register({
  name: 'Wroth',
  category: 'LIFE_EXPERIENCE',
  rarity: 'RARE',
  source: 'STRESS_BREAK',
  reqEvent: true,
  stats: { MARTIAL: 0.2 },
  disposition: { amb_mult: 1.3 },
  aiWeights: { FACTION_REBELLION: 1.75 },
  description: 'Consumed by sudden violent rages where councilors dare not speak.',
});

// ============================================
// 5. CONGENITAL (7)
// ============================================
register({
  name: 'Herculean_Blood',
  category: 'CONGENITAL',
  rarity: 'RARE',
  source: 'GENETIC',
  inheritable: true,
  stats: { MARTIAL: 0.15 },
  hooks: { HEALTH: 0.95, MORTALITY_RISK: 0.95 },
  aiWeights: { SOVEREIGN_GRAVITAS: 1.25 },
  description: 'The blood of legendary champions pulses through dynastic veins.',
});

register({
  name: 'Beautiful_Blood',
  category: 'CONGENITAL',
  rarity: 'RARE',
  source: 'GENETIC',
  inheritable: true,
  stats: { DIPLOMACY: 0.1 },
  hooks: { FERTILITY: 1.15 },
  aiWeights: { ROMANCE_AND_DYNASTY: 1.35, COURT_PROXIMITY: 1.15 },
  description: 'Generations of fair courtly beauty handed down the dynastic lineage.',
});

register({
  name: 'Genius_Blood',
  category: 'CONGENITAL',
  rarity: 'LEGENDARY',
  source: 'GENETIC',
  inheritable: true,
  stats: { LEARNING: 0.2, INTRIGUE: 0.1 },
  aiWeights: { COURT_PROXIMITY: 1.2, SOVEREIGN_GRAVITAS: 1.2 },
  description: 'A legacy of brilliant scholar-kings and peerless tacticians.',
});

register({
  name: 'Lunatic_Blood',
  category: 'CONGENITAL',
  rarity: 'RARE',
  source: 'GENETIC',
  inheritable: true,
  stats: { INTRIGUE: 0.15 },
  hooks: { STRESS_RESIST: 0.85 },
  aiWeights: { FACTION_REBELLION: 1.3 },
  description: 'A touch of divine madness that runs through the royal house.',
});

register({
  name: 'Fertile_Blood',
  category: 'CONGENITAL',
  rarity: 'UNCOMMON',
  source: 'GENETIC',
  inheritable: true,
  hooks: { FERTILITY: 1.25 },
  aiWeights: { ROMANCE_AND_DYNASTY: 1.4 },
  description: 'A lineage famed for flourishing cradles and prolific cadet branches.',
});

register({
  name: 'Cursed_Blood',
  category: 'CONGENITAL',
  rarity: 'LEGENDARY',
  source: 'GENETIC',
  inheritable: true,
  hooks: { HEALTH: 1.2, MORTALITY_RISK: 1.2, STRESS_RESIST: 0.8 },
  aiWeights: { COURT_PROXIMITY: 0.7, SOVEREIGN_GRAVITAS: 0.8 },
  description: 'An ancient dark hex said to doom the dynasty to sudden tragedies and plagues.',
});

register({
  name: 'Blessed_Blood',
  category: 'CONGENITAL',
  rarity: 'LEGENDARY',
  source: 'GENETIC',
  inheritable: true,
  stats: { MARTIAL: 0.1, DIPLOMACY: 0.1, STEWARDSHIP: 0.1, INTRIGUE: 0.1, LEARNING: 0.1 },
  aiWeights: { SOVEREIGN_GRAVITAS: 1.3, COURT_PROXIMITY: 1.2 },
  description: 'Anointed by the High Priests with holy favor and sacred dynastic luck.',
});

// ============================================
// 6. COMMANDER (5)
// ============================================
register({
  name: 'Aggressive',
  category: 'COMMANDER',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  stats: { MARTIAL: 0.2 },
  aiWeights: { FACTION_REBELLION: 1.45, SOVEREIGN_GRAVITAS: 1.2 },
  description: 'Fierce shock tactician who charges headlong into opposing defensive battlements.',
});

register({
  name: 'Defensive',
  category: 'COMMANDER',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  stats: { MARTIAL: 0.1, STEWARDSHIP: 0.1 },
  aiWeights: { FACTION_REBELLION: 0.75, SOVEREIGN_GRAVITAS: 1.2 },
  description: 'Master of shield walls, ramparts, and turning mountain passes into bloody choke points.',
});

register({
  name: 'Tactical',
  category: 'COMMANDER',
  rarity: 'RARE',
  source: 'LIFE_EVENT',
  stats: { MARTIAL: 0.2, LEARNING: 0.15 },
  aiWeights: { COURT_PROXIMITY: 1.2, FACTION_REBELLION: 0.9 },
  description: 'Reads the flow of armies like an open manuscript, executing brilliant flanking maneuvers.',
});

register({
  name: 'Strategic',
  category: 'COMMANDER',
  rarity: 'RARE',
  source: 'LIFE_EVENT',
  stats: { MARTIAL: 0.15, STEWARDSHIP: 0.2 },
  aiWeights: { COURT_PROXIMITY: 1.35, SOVEREIGN_GRAVITAS: 1.3 },
  description: 'Excels at supply trains, siege attrition, and maneuvering armies across hostile provinces.',
});

register({
  name: 'Charismatic',
  category: 'COMMANDER',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  stats: { DIPLOMACY: 0.25, MARTIAL: 0.1 },
  aiWeights: { COURT_PROXIMITY: 1.4, FACTION_REBELLION: 1.35, SOVEREIGN_GRAVITAS: 1.35 },
  description: 'Inspires ferocious loyalty; levies will follow this banner into the fires of doom.',
});

// ============================================
// 7. LEGAL (2)
// ============================================
register({
  name: 'Bastard',
  category: 'LEGAL',
  rarity: 'COMMON',
  source: 'BIRTH_CONDITION',
  stats: { DIPLOMACY: -0.2 },
  aiWeights: { SOVEREIGN_GRAVITAS: 0.75, FACTION_REBELLION: 1.4, ROMANCE_AND_DYNASTY: 0.8 },
  description: 'Born out of lawful wedlock, carrying the bar sinister on their coat of arms.',
});

register({
  name: 'Legitimized_Bastard',
  category: 'LEGAL',
  rarity: 'COMMON',
  source: 'LIFE_EVENT',
  stats: { DIPLOMACY: -0.05 },
  aiWeights: { COURT_PROXIMITY: 1.25, SOVEREIGN_GRAVITAS: 1.1, ROMANCE_AND_DYNASTY: 1.1 },
  replaces: ['Bastard'],
  description: 'Elevated by royal decree into the dynastic succession, though purists still grumble.',
});

// ============================================
// 8. EXTENDED PERSONALITY, EDUCATION, COMMANDER, CONGENITAL & LIFESTYLE TRAITS
// ============================================
// Additional Personality Traits
register({
  name: 'Calm',
  category: 'BEHAVIORAL',
  rarity: 'COMMON',
  source: 'LIFE_EVENT',
  stats: { DIPLOMACY: 0.15, STEWARDSHIP: 0.1, LEARNING: 0.1 },
  hooks: { STRESS_RESIST: 1.25 },
  disposition: { amb_mult: 0.85, par_mult: 0.8, con_mult: 1.2 },
  aiWeights: { COURT_PROXIMITY: 1.2, FACTION_REBELLION: 0.55, SOVEREIGN_GRAVITAS: 1.1 },
  opposites: ['Wrathful'],
  description: 'Serene and stoic even amid siege bombardment or venomous council debate.',
});

register({
  name: 'Sadistic',
  category: 'BEHAVIORAL',
  rarity: 'RARE',
  source: 'LIFE_EVENT',
  stats: { INTRIGUE: 0.3, MARTIAL: 0.1, DIPLOMACY: -0.25 },
  hooks: { SECRET_GEN: 1.45, POPULISM: 0.65, STRESS_RESIST: 1.1 },
  disposition: { amb_mult: 1.35, loy_mult: 0.7 },
  aiWeights: { SOVEREIGN_GRAVITAS: 1.35, FACTION_REBELLION: 1.55, COURT_PROXIMITY: 1.1, ROMANCE_AND_DYNASTY: 0.75 },
  opposites: ['Compassionate'],
  description: 'Delights in dungeon screams, cruel punishments, and merciless plots.',
});

register({
  name: 'Arrogant',
  category: 'BEHAVIORAL',
  rarity: 'COMMON',
  source: 'LIFE_EVENT',
  stats: { MARTIAL: 0.1, DIPLOMACY: -0.15 },
  disposition: { amb_mult: 1.35, loy_mult: 0.85 },
  aiWeights: { SOVEREIGN_GRAVITAS: 1.35, FACTION_REBELLION: 1.25, COURT_PROXIMITY: 0.85 },
  opposites: ['Humble'],
  description: 'Believes lesser lords exist solely to kneel before their house banner.',
});

register({
  name: 'Humble',
  category: 'BEHAVIORAL',
  rarity: 'COMMON',
  source: 'LIFE_EVENT',
  stats: { DIPLOMACY: 0.15, LEARNING: 0.1 },
  hooks: { POPULISM: 1.15 },
  disposition: { amb_mult: 0.75, loy_mult: 1.25, con_mult: 1.2 },
  aiWeights: { COURT_PROXIMITY: 1.15, FACTION_REBELLION: 0.65, SOVEREIGN_GRAVITAS: 0.9 },
  opposites: ['Arrogant'],
  description: 'Wears simple wool and listens to humble reeves and parish priests alike.',
});

register({
  name: 'Stubborn',
  category: 'BEHAVIORAL',
  rarity: 'COMMON',
  source: 'LIFE_EVENT',
  stats: { MARTIAL: 0.15, STEWARDSHIP: 0.1, DIPLOMACY: -0.1 },
  hooks: { STRESS_RESIST: 1.15 },
  disposition: { loy_mult: 1.2, con_mult: 1.15 },
  aiWeights: { SOVEREIGN_GRAVITAS: 1.25, FACTION_REBELLION: 1.1 },
  opposites: ['Fickle'],
  description: 'Once a royal decree is sealed, neither siege famine nor bribes sway them.',
});

register({
  name: 'Fickle',
  category: 'BEHAVIORAL',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  stats: { INTRIGUE: 0.15, STEWARDSHIP: -0.1, MARTIAL: -0.1 },
  disposition: { loy_mult: 0.7, par_mult: 1.1 },
  aiWeights: { FACTION_REBELLION: 1.3, COURT_PROXIMITY: 0.9, ROMANCE_AND_DYNASTY: 1.15 },
  opposites: ['Stubborn'],
  description: 'Shifts allegiances with the prevailing wind at court.',
});

register({
  name: 'Vengeful',
  category: 'BEHAVIORAL',
  rarity: 'COMMON',
  source: 'LIFE_EVENT',
  stats: { INTRIGUE: 0.25, MARTIAL: 0.15, DIPLOMACY: -0.15 },
  hooks: { SECRET_GEN: 1.25 },
  disposition: { amb_mult: 1.25, loy_mult: 0.75, par_mult: 1.25 },
  aiWeights: { FACTION_REBELLION: 1.6, SOVEREIGN_GRAVITAS: 1.2, COURT_PROXIMITY: 0.9 },
  opposites: ['Forgiving'],
  description: 'Etches every slight into iron memory, waiting decades to repay blood with blood.',
});

register({
  name: 'Forgiving',
  category: 'BEHAVIORAL',
  rarity: 'COMMON',
  source: 'LIFE_EVENT',
  stats: { DIPLOMACY: 0.25, INTRIGUE: -0.15 },
  hooks: { POPULISM: 1.15, STRESS_RESIST: 1.1 },
  disposition: { amb_mult: 0.85, loy_mult: 1.25, par_mult: 0.7 },
  aiWeights: { FACTION_REBELLION: 0.5, COURT_PROXIMITY: 1.3, ROMANCE_AND_DYNASTY: 1.2 },
  opposites: ['Vengeful'],
  description: 'Extends pardons to fallen rebels and heals ancient dynastic rifts.',
});

register({
  name: 'Gluttonous',
  category: 'BEHAVIORAL',
  rarity: 'COMMON',
  source: 'LIFE_EVENT',
  stats: { STEWARDSHIP: -0.2, MARTIAL: -0.1, DIPLOMACY: -0.05 },
  hooks: { ECONOMY: 0.85, HEALTH: 1.15, MORTALITY_RISK: 1.15 },
  disposition: { amb_mult: 0.9, con_mult: 1.15 },
  aiWeights: { COURT_PROXIMITY: 1.1, FACTION_REBELLION: 0.85, SOVEREIGN_GRAVITAS: 0.85 },
  opposites: ['Temperate'],
  description: 'Squanders grain tithes on endless banquets and spiced vintage casks.',
});

register({
  name: 'Temperate',
  category: 'BEHAVIORAL',
  rarity: 'COMMON',
  source: 'LIFE_EVENT',
  stats: { STEWARDSHIP: 0.25, LEARNING: 0.1, DIPLOMACY: 0.05 },
  hooks: { ECONOMY: 1.15, HEALTH: 0.9, MORTALITY_RISK: 0.9, STRESS_RESIST: 1.1 },
  disposition: { con_mult: 1.15 },
  aiWeights: { COURT_PROXIMITY: 1.2, SOVEREIGN_GRAVITAS: 1.2, FACTION_REBELLION: 0.8 },
  opposites: ['Gluttonous'],
  description: 'Lives modestly on bread and water, conserving bullion for realm fortresses.',
});

register({
  name: 'Impatient',
  category: 'BEHAVIORAL',
  rarity: 'COMMON',
  source: 'LIFE_EVENT',
  stats: { MARTIAL: 0.15, DIPLOMACY: -0.15, STEWARDSHIP: -0.1 },
  disposition: { amb_mult: 1.25, con_mult: 0.8 },
  aiWeights: { FACTION_REBELLION: 1.45, SOVEREIGN_GRAVITAS: 1.05 },
  opposites: ['Patient'],
  description: 'Orders hasty cavalry charges rather than enduring long diplomatic parleys.',
});

// Education Traits (24 Tiers 1-4)
// Diplomacy Education
register({
  name: 'Amateurish Plotter',
  category: 'LIFE_EXPERIENCE',
  rarity: 'COMMON',
  source: 'AGE',
  reqEvent: true,
  minAge: 16,
  stats: { DIPLOMACY: 0.08 },
  aiWeights: { COURT_PROXIMITY: 1.05 },
});
register({
  name: 'Flamboyant Trickster',
  category: 'LIFE_EXPERIENCE',
  rarity: 'COMMON',
  source: 'AGE',
  reqEvent: true,
  minAge: 16,
  stats: { DIPLOMACY: 0.16, INTRIGUE: 0.06 },
  aiWeights: { COURT_PROXIMITY: 1.15, ROMANCE_AND_DYNASTY: 1.1 },
});
register({
  name: 'Charismatic Negotiator',
  category: 'LIFE_EXPERIENCE',
  rarity: 'UNCOMMON',
  source: 'AGE',
  reqEvent: true,
  minAge: 16,
  stats: { DIPLOMACY: 0.28, STEWARDSHIP: 0.06 },
  hooks: { POPULISM: 1.15 },
  aiWeights: { COURT_PROXIMITY: 1.3, SOVEREIGN_GRAVITAS: 1.2, ROMANCE_AND_DYNASTY: 1.2 },
});
register({
  name: 'Grey Eminence',
  category: 'LIFE_EXPERIENCE',
  rarity: 'RARE',
  source: 'AGE',
  reqEvent: true,
  minAge: 16,
  stats: { DIPLOMACY: 0.42, STEWARDSHIP: 0.1, INTRIGUE: 0.1, LEARNING: 0.1 },
  hooks: { POPULISM: 1.25 },
  aiWeights: { COURT_PROXIMITY: 1.45, SOVEREIGN_GRAVITAS: 1.35, ROMANCE_AND_DYNASTY: 1.3 },
});

// Martial Education
register({
  name: 'Misguided Warrior',
  category: 'LIFE_EXPERIENCE',
  rarity: 'COMMON',
  source: 'AGE',
  reqEvent: true,
  minAge: 16,
  stats: { MARTIAL: 0.08 },
  aiWeights: { SOVEREIGN_GRAVITAS: 1.05 },
});
register({
  name: 'Tough Soldier',
  category: 'LIFE_EXPERIENCE',
  rarity: 'COMMON',
  source: 'AGE',
  reqEvent: true,
  minAge: 16,
  stats: { MARTIAL: 0.18 },
  aiWeights: { SOVEREIGN_GRAVITAS: 1.15, FACTION_REBELLION: 1.15 },
});
register({
  name: 'Skilled Tactician',
  category: 'LIFE_EXPERIENCE',
  rarity: 'UNCOMMON',
  source: 'AGE',
  reqEvent: true,
  minAge: 16,
  stats: { MARTIAL: 0.28, STEWARDSHIP: 0.06, LEARNING: 0.06 },
  aiWeights: { SOVEREIGN_GRAVITAS: 1.25, COURT_PROXIMITY: 1.15 },
});
register({
  name: 'Brilliant Strategist',
  category: 'LIFE_EXPERIENCE',
  rarity: 'RARE',
  source: 'AGE',
  reqEvent: true,
  minAge: 16,
  stats: { MARTIAL: 0.42, STEWARDSHIP: 0.1, LEARNING: 0.12 },
  aiWeights: { SOVEREIGN_GRAVITAS: 1.4, COURT_PROXIMITY: 1.25, FACTION_REBELLION: 1.15 },
});

// Stewardship Education
register({
  name: 'Indulgent Wastrel',
  category: 'LIFE_EXPERIENCE',
  rarity: 'COMMON',
  source: 'AGE',
  reqEvent: true,
  minAge: 16,
  stats: { STEWARDSHIP: 0.06 },
  hooks: { ECONOMY: 0.92 },
});
register({
  name: 'Thrifty Clerk',
  category: 'LIFE_EXPERIENCE',
  rarity: 'COMMON',
  source: 'AGE',
  reqEvent: true,
  minAge: 16,
  stats: { STEWARDSHIP: 0.18 },
  hooks: { ECONOMY: 1.1 },
  aiWeights: { COURT_PROXIMITY: 1.15 },
});
register({
  name: 'Fortune Builder',
  category: 'LIFE_EXPERIENCE',
  rarity: 'UNCOMMON',
  source: 'AGE',
  reqEvent: true,
  minAge: 16,
  stats: { STEWARDSHIP: 0.3, DIPLOMACY: 0.06 },
  hooks: { ECONOMY: 1.22 },
  aiWeights: { COURT_PROXIMITY: 1.25, SOVEREIGN_GRAVITAS: 1.2 },
});
register({
  name: 'Midas Touched',
  category: 'LIFE_EXPERIENCE',
  rarity: 'RARE',
  source: 'AGE',
  reqEvent: true,
  minAge: 16,
  stats: { STEWARDSHIP: 0.45, DIPLOMACY: 0.1, LEARNING: 0.1 },
  hooks: { ECONOMY: 1.38 },
  aiWeights: { COURT_PROXIMITY: 1.35, SOVEREIGN_GRAVITAS: 1.35 },
});

// Intrigue Education
register({
  name: 'Intrepid Shadow',
  category: 'LIFE_EXPERIENCE',
  rarity: 'COMMON',
  source: 'AGE',
  reqEvent: true,
  minAge: 16,
  stats: { INTRIGUE: 0.08 },
  hooks: { SECRET_GEN: 1.1 },
});
register({
  name: 'Suspicious Flunkey',
  category: 'LIFE_EXPERIENCE',
  rarity: 'COMMON',
  source: 'AGE',
  reqEvent: true,
  minAge: 16,
  stats: { INTRIGUE: 0.18, DIPLOMACY: -0.05 },
  hooks: { SECRET_GEN: 1.2 },
  aiWeights: { COURT_PROXIMITY: 1.1, FACTION_REBELLION: 1.1 },
});
register({
  name: 'Flamboyant Schemer',
  category: 'LIFE_EXPERIENCE',
  rarity: 'UNCOMMON',
  source: 'AGE',
  reqEvent: true,
  minAge: 16,
  stats: { INTRIGUE: 0.28, STEWARDSHIP: 0.05 },
  hooks: { SECRET_GEN: 1.35 },
  aiWeights: { COURT_PROXIMITY: 1.25, FACTION_REBELLION: 1.25 },
});
register({
  name: 'Elusive Shadow',
  category: 'LIFE_EXPERIENCE',
  rarity: 'RARE',
  source: 'AGE',
  reqEvent: true,
  minAge: 16,
  stats: { INTRIGUE: 0.44, STEWARDSHIP: 0.08, LEARNING: 0.08 },
  hooks: { SECRET_GEN: 1.5 },
  disposition: { amb_mult: 1.25, par_mult: 1.2 },
  aiWeights: { COURT_PROXIMITY: 1.35, FACTION_REBELLION: 1.35, SOVEREIGN_GRAVITAS: 1.2 },
});

// Learning Education
register({
  name: 'Conscientious Scribe',
  category: 'LIFE_EXPERIENCE',
  rarity: 'COMMON',
  source: 'AGE',
  reqEvent: true,
  minAge: 16,
  stats: { LEARNING: 0.1 },
});
register({
  name: 'Insightful Thinker',
  category: 'LIFE_EXPERIENCE',
  rarity: 'COMMON',
  source: 'AGE',
  reqEvent: true,
  minAge: 16,
  stats: { LEARNING: 0.2, STEWARDSHIP: 0.06 },
  hooks: { STRESS_RESIST: 1.1 },
});
register({
  name: 'Astute Intellectual',
  category: 'LIFE_EXPERIENCE',
  rarity: 'UNCOMMON',
  source: 'AGE',
  reqEvent: true,
  minAge: 16,
  stats: { LEARNING: 0.3, STEWARDSHIP: 0.08, DIPLOMACY: 0.06 },
  hooks: { STRESS_RESIST: 1.15 },
  aiWeights: { COURT_PROXIMITY: 1.2 },
});
register({
  name: 'Mastermind Philosopher',
  category: 'LIFE_EXPERIENCE',
  rarity: 'RARE',
  source: 'AGE',
  reqEvent: true,
  minAge: 16,
  stats: { LEARNING: 0.45, STEWARDSHIP: 0.12, DIPLOMACY: 0.1 },
  hooks: { STRESS_RESIST: 1.25 },
  aiWeights: { COURT_PROXIMITY: 1.3, SOVEREIGN_GRAVITAS: 1.25 },
});

// Prowess Education
register({
  name: 'Bumbling Squire',
  category: 'LIFE_EXPERIENCE',
  rarity: 'COMMON',
  source: 'AGE',
  reqEvent: true,
  minAge: 16,
  stats: { MARTIAL: 0.05 },
});
register({
  name: 'Confident Knight',
  category: 'LIFE_EXPERIENCE',
  rarity: 'COMMON',
  source: 'AGE',
  reqEvent: true,
  minAge: 16,
  stats: { MARTIAL: 0.12 },
  aiWeights: { SOVEREIGN_GRAVITAS: 1.15 },
});
register({
  name: 'Formidable Duelist',
  category: 'LIFE_EXPERIENCE',
  rarity: 'UNCOMMON',
  source: 'AGE',
  reqEvent: true,
  minAge: 16,
  stats: { MARTIAL: 0.2 },
  aiWeights: { SOVEREIGN_GRAVITAS: 1.25 },
});
register({
  name: 'Legendary Blademaster',
  category: 'LIFE_EXPERIENCE',
  rarity: 'RARE',
  source: 'AGE',
  reqEvent: true,
  minAge: 16,
  stats: { MARTIAL: 0.3, DIPLOMACY: 0.08 },
  aiWeights: { SOVEREIGN_GRAVITAS: 1.4 },
});

// Commander Traits (14)
register({
  name: 'Holy Warrior',
  category: 'COMMANDER',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { MARTIAL: 0.2, LEARNING: 0.08 },
  aiWeights: { SOVEREIGN_GRAVITAS: 1.25, FACTION_REBELLION: 1.15 },
});
register({
  name: 'Unyielding Defender',
  category: 'COMMANDER',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { MARTIAL: 0.22, STEWARDSHIP: 0.08 },
  aiWeights: { SOVEREIGN_GRAVITAS: 1.25, FACTION_REBELLION: 0.8 },
});
register({
  name: 'Aggressive Attacker',
  category: 'COMMANDER',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { MARTIAL: 0.25, STEWARDSHIP: -0.05 },
  aiWeights: { FACTION_REBELLION: 1.35, SOVEREIGN_GRAVITAS: 1.2 },
});
register({
  name: 'Flexible Leader',
  category: 'COMMANDER',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { MARTIAL: 0.2, DIPLOMACY: 0.06, INTRIGUE: 0.06 },
  aiWeights: { COURT_PROXIMITY: 1.15 },
});
register({
  name: 'Siege Engineer',
  category: 'COMMANDER',
  rarity: 'RARE',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { MARTIAL: 0.22, STEWARDSHIP: 0.15, LEARNING: 0.08 },
  hooks: { ECONOMY: 1.05 },
  aiWeights: { SOVEREIGN_GRAVITAS: 1.25 },
});
register({
  name: 'Desert Fox',
  category: 'COMMANDER',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { MARTIAL: 0.18, STEWARDSHIP: 0.06 },
});
register({
  name: 'Forest Stalker',
  category: 'COMMANDER',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { MARTIAL: 0.2, INTRIGUE: 0.12 },
});
register({
  name: 'Mountain Goatherd',
  category: 'COMMANDER',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { MARTIAL: 0.2, STEWARDSHIP: 0.08 },
});
register({
  name: 'Open Plains Master',
  category: 'COMMANDER',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { MARTIAL: 0.22 },
});
register({
  name: 'Ford Crosser',
  category: 'COMMANDER',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { MARTIAL: 0.16, STEWARDSHIP: 0.06 },
});
register({
  name: 'Reaver',
  category: 'COMMANDER',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { MARTIAL: 0.2, STEWARDSHIP: 0.12, DIPLOMACY: -0.1 },
  hooks: { ECONOMY: 1.1 },
  aiWeights: { FACTION_REBELLION: 1.3 },
});
register({
  name: 'Winter Soldier',
  category: 'COMMANDER',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { MARTIAL: 0.2, STEWARDSHIP: 0.08 },
});
register({
  name: 'Reckless',
  category: 'COMMANDER',
  rarity: 'COMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { MARTIAL: 0.18, STEWARDSHIP: -0.08, INTRIGUE: -0.06 },
  aiWeights: { FACTION_REBELLION: 1.4 },
});
register({
  name: 'Organizer',
  category: 'COMMANDER',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { MARTIAL: 0.2, STEWARDSHIP: 0.15 },
  aiWeights: { COURT_PROXIMITY: 1.2 },
});

// Additional Congenital, Health, Lifestyle & Status Traits
register({
  name: 'Intelligent',
  category: 'MENTAL',
  rarity: 'RARE',
  source: 'GENETIC',
  inheritable: true,
  stats: { MARTIAL: 0.22, DIPLOMACY: 0.22, STEWARDSHIP: 0.22, INTRIGUE: 0.22, LEARNING: 0.22 },
  hooks: { STRESS_RESIST: 1.1 },
  aiWeights: { COURT_PROXIMITY: 1.3, SOVEREIGN_GRAVITAS: 1.2 },
  opposites: ['Slow', 'Imbecile', 'Stupid'],
});
register({
  name: 'Stupid',
  category: 'MENTAL',
  rarity: 'UNCOMMON',
  source: 'GENETIC',
  inheritable: true,
  stats: { MARTIAL: -0.25, DIPLOMACY: -0.25, STEWARDSHIP: -0.25, INTRIGUE: -0.25, LEARNING: -0.25 },
  opposites: ['Genius', 'Intelligent', 'Quick'],
});
register({
  name: 'Handsome',
  category: 'PHYSICAL',
  rarity: 'UNCOMMON',
  source: 'GENETIC',
  inheritable: true,
  stats: { DIPLOMACY: 0.18, INTRIGUE: 0.06 },
  hooks: { FERTILITY: 1.15 },
  aiWeights: { COURT_PROXIMITY: 1.25, ROMANCE_AND_DYNASTY: 1.4 },
});
register({
  name: 'Comely',
  category: 'PHYSICAL',
  rarity: 'COMMON',
  source: 'GENETIC',
  inheritable: true,
  stats: { DIPLOMACY: 0.12 },
  hooks: { FERTILITY: 1.1 },
  aiWeights: { ROMANCE_AND_DYNASTY: 1.25 },
});
register({
  name: 'Homely',
  category: 'PHYSICAL',
  rarity: 'COMMON',
  source: 'GENETIC',
  inheritable: true,
  stats: { DIPLOMACY: -0.08 },
  aiWeights: { ROMANCE_AND_DYNASTY: 0.75 },
});
register({
  name: 'Hideous',
  category: 'PHYSICAL',
  rarity: 'RARE',
  source: 'GENETIC',
  inheritable: true,
  stats: { DIPLOMACY: -0.25, INTRIGUE: 0.08 },
  aiWeights: { COURT_PROXIMITY: 0.6, ROMANCE_AND_DYNASTY: 0.35 },
});
register({
  name: 'Hale',
  category: 'PHYSICAL',
  rarity: 'COMMON',
  source: 'GENETIC',
  inheritable: true,
  stats: { MARTIAL: 0.08 },
  hooks: { HEALTH: 0.9, MORTALITY_RISK: 0.9, FERTILITY: 1.05 },
});
register({
  name: 'Delicate',
  category: 'PHYSICAL',
  rarity: 'COMMON',
  source: 'GENETIC',
  inheritable: true,
  stats: { MARTIAL: -0.08 },
  hooks: { HEALTH: 1.1, MORTALITY_RISK: 1.1 },
});
register({
  name: 'Frail',
  category: 'PHYSICAL',
  rarity: 'UNCOMMON',
  source: 'GENETIC',
  inheritable: true,
  stats: { MARTIAL: -0.18 },
  hooks: { HEALTH: 1.2, MORTALITY_RISK: 1.2 },
});
register({
  name: 'Fecund',
  category: 'PHYSICAL',
  rarity: 'UNCOMMON',
  source: 'GENETIC',
  inheritable: true,
  stats: { DIPLOMACY: 0.08 },
  hooks: { FERTILITY: 1.45 },
  aiWeights: { ROMANCE_AND_DYNASTY: 1.4 },
});
register({
  name: 'Infirm',
  category: 'LIFE_EXPERIENCE',
  rarity: 'UNCOMMON',
  source: 'AGE',
  reqEvent: true,
  minAge: 55,
  stats: { MARTIAL: -0.3, DIPLOMACY: -0.15, STEWARDSHIP: -0.15, INTRIGUE: -0.15 },
  hooks: { HEALTH: 1.4, MORTALITY_RISK: 1.4 },
  aiWeights: { FACTION_REBELLION: 0.3, COURT_PROXIMITY: 0.4 },
});
register({
  name: 'Bubonic Plague',
  category: 'LIFE_EXPERIENCE',
  rarity: 'RARE',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { MARTIAL: -0.4, DIPLOMACY: -0.35, STEWARDSHIP: -0.35, INTRIGUE: -0.3 },
  hooks: { HEALTH: 2.0, MORTALITY_RISK: 2.0, FERTILITY: 0.2 },
  aiWeights: { FACTION_REBELLION: 0.15, ROMANCE_AND_DYNASTY: 0.1 },
});
register({
  name: 'Avaricious',
  category: 'LIFE_EXPERIENCE',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { STEWARDSHIP: 0.28, DIPLOMACY: -0.1 },
  hooks: { ECONOMY: 1.25 },
  aiWeights: { SOVEREIGN_GRAVITAS: 1.25 },
});
register({
  name: 'Administrator',
  category: 'LIFE_EXPERIENCE',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { STEWARDSHIP: 0.25, DIPLOMACY: 0.08 },
  hooks: { ECONOMY: 1.2 },
  aiWeights: { COURT_PROXIMITY: 1.25 },
});
register({
  name: 'Architect',
  category: 'LIFE_EXPERIENCE',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { STEWARDSHIP: 0.25, LEARNING: 0.12 },
  hooks: { ECONOMY: 1.15 },
});
register({
  name: 'Master Schemer',
  category: 'LIFE_EXPERIENCE',
  rarity: 'RARE',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { INTRIGUE: 0.35, STEWARDSHIP: 0.06 },
  hooks: { SECRET_GEN: 1.4 },
  aiWeights: { COURT_PROXIMITY: 1.3, FACTION_REBELLION: 1.3 },
});
register({
  name: 'Diplomat',
  category: 'LIFE_EXPERIENCE',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { DIPLOMACY: 0.3, STEWARDSHIP: 0.06 },
  aiWeights: { COURT_PROXIMITY: 1.35 },
});
register({
  name: 'Scholar',
  category: 'LIFE_EXPERIENCE',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { LEARNING: 0.3, STEWARDSHIP: 0.08 },
});
register({
  name: 'Theologian',
  category: 'LIFE_EXPERIENCE',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { LEARNING: 0.3, DIPLOMACY: 0.08 },
});
register({
  name: 'Celibate',
  category: 'LIFE_EXPERIENCE',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { LEARNING: 0.15, STEWARDSHIP: 0.06 },
  hooks: { FERTILITY: 0.05 },
  aiWeights: { ROMANCE_AND_DYNASTY: 0.1 },
});
register({
  name: 'Paragon of Virtue',
  category: 'LEGAL',
  rarity: 'RARE',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { DIPLOMACY: 0.25, LEARNING: 0.15, INTRIGUE: -0.15 },
  hooks: { POPULISM: 1.3 },
  aiWeights: { SOVEREIGN_GRAVITAS: 1.4, FACTION_REBELLION: 0.45 },
});
register({
  name: 'Dreaded',
  category: 'LEGAL',
  rarity: 'RARE',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { MARTIAL: 0.15, INTRIGUE: 0.15, DIPLOMACY: -0.1 },
  aiWeights: { SOVEREIGN_GRAVITAS: 1.45, FACTION_REBELLION: 0.65 },
});
register({
  name: 'Kinslayer',
  category: 'LEGAL',
  rarity: 'RARE',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { DIPLOMACY: -0.25, INTRIGUE: 0.12 },
  hooks: { POPULISM: 0.7 },
  aiWeights: { COURT_PROXIMITY: 0.6, FACTION_REBELLION: 1.3 },
});

// Coping, Event, Court Office, Trauma & Chronicler Traits
register({
  name: 'Drunkard',
  category: 'BEHAVIORAL',
  rarity: 'COMMON',
  source: 'STRESS_BREAK',
  reqEvent: true,
  stats: { DIPLOMACY: -0.08, MARTIAL: -0.06, STEWARDSHIP: -0.14, INTRIGUE: -0.08, LEARNING: -0.06 },
  hooks: { HEALTH: 1.15, MORTALITY_RISK: 1.15, STRESS_RESIST: 1.08 },
  aiWeights: { COURT_PROXIMITY: 0.85, SOVEREIGN_GRAVITAS: 0.8 },
  description: 'Drowns royal grief and state stress in flagons of spiced vintage.',
});
register({
  name: 'Athletic',
  category: 'PHYSICAL',
  rarity: 'UNCOMMON',
  source: 'STRESS_BREAK',
  reqEvent: true,
  stats: { MARTIAL: 0.12 },
  hooks: { HEALTH: 0.85, MORTALITY_RISK: 0.85, STRESS_RESIST: 1.18 },
  aiWeights: { SOVEREIGN_GRAVITAS: 1.2 },
  description: 'Burns off nervous fury through grueling morning sparring matches.',
});
register({
  name: 'Reclusive',
  category: 'BEHAVIORAL',
  rarity: 'UNCOMMON',
  source: 'STRESS_BREAK',
  reqEvent: true,
  stats: { DIPLOMACY: -0.2, STEWARDSHIP: 0.08, INTRIGUE: 0.08, LEARNING: 0.14 },
  hooks: { STRESS_RESIST: 1.1, ORBIT_DECAY: 1.2 },
  aiWeights: { COURT_PROXIMITY: 0.45, ROMANCE_AND_DYNASTY: 0.6 },
  description: 'Bars chamber oak doors; refuses to grant audience to high council.',
});
register({
  name: 'Flagellant',
  category: 'BEHAVIORAL',
  rarity: 'UNCOMMON',
  source: 'STRESS_BREAK',
  reqEvent: true,
  stats: { DIPLOMACY: -0.08, LEARNING: 0.14 },
  hooks: { HEALTH: 1.15, MORTALITY_RISK: 1.15, STRESS_RESIST: 1.15 },
  aiWeights: { SOVEREIGN_GRAVITAS: 0.9, ROMANCE_AND_DYNASTY: 0.7 },
  description: 'Whipped shoulders seek divine absolution for sins in private chapel.',
});
register({
  name: 'Journaller',
  category: 'BEHAVIORAL',
  rarity: 'COMMON',
  source: 'STRESS_BREAK',
  reqEvent: true,
  stats: { STEWARDSHIP: 0.08, INTRIGUE: 0.08, LEARNING: 0.14 },
  hooks: { STRESS_RESIST: 1.15 },
  aiWeights: { COURT_PROXIMITY: 0.95 },
});
register({
  name: 'Confider',
  category: 'BEHAVIORAL',
  rarity: 'COMMON',
  source: 'STRESS_BREAK',
  reqEvent: true,
  stats: { DIPLOMACY: 0.14, INTRIGUE: -0.08 },
  hooks: { STRESS_RESIST: 1.15 },
  aiWeights: { COURT_PROXIMITY: 1.2 },
});
register({
  name: 'Irritable',
  category: 'BEHAVIORAL',
  rarity: 'COMMON',
  source: 'STRESS_BREAK',
  reqEvent: true,
  stats: { DIPLOMACY: -0.14, MARTIAL: 0.08, STEWARDSHIP: -0.08 },
  hooks: { STRESS_RESIST: 0.9 },
  aiWeights: { FACTION_REBELLION: 1.2 },
});
register({
  name: 'Contrite',
  category: 'BEHAVIORAL',
  rarity: 'COMMON',
  source: 'STRESS_BREAK',
  reqEvent: true,
  stats: { DIPLOMACY: 0.12, MARTIAL: -0.06, INTRIGUE: -0.14, LEARNING: 0.08 },
  aiWeights: { FACTION_REBELLION: 0.7 },
});
register({
  name: 'Profligate',
  category: 'BEHAVIORAL',
  rarity: 'COMMON',
  source: 'STRESS_BREAK',
  reqEvent: true,
  stats: { DIPLOMACY: 0.08, STEWARDSHIP: -0.22 },
  hooks: { ECONOMY: 0.85 },
});
register({
  name: 'Comfort Eater',
  category: 'BEHAVIORAL',
  rarity: 'COMMON',
  source: 'STRESS_BREAK',
  reqEvent: true,
  stats: { DIPLOMACY: -0.06, MARTIAL: -0.06 },
  hooks: { HEALTH: 1.1, MORTALITY_RISK: 1.1, STRESS_RESIST: 1.08 },
});
register({
  name: 'Inappetetic',
  category: 'BEHAVIORAL',
  rarity: 'COMMON',
  source: 'STRESS_BREAK',
  reqEvent: true,
  stats: { MARTIAL: -0.1 },
  hooks: { HEALTH: 1.15, MORTALITY_RISK: 1.15 },
});
register({
  name: 'Hashishiyah',
  category: 'BEHAVIORAL',
  rarity: 'UNCOMMON',
  source: 'STRESS_BREAK',
  reqEvent: true,
  stats: { DIPLOMACY: 0.08, MARTIAL: -0.08, STEWARDSHIP: -0.08, LEARNING: 0.08 },
  hooks: { STRESS_RESIST: 1.15 },
});
register({
  name: 'Rakish',
  category: 'BEHAVIORAL',
  rarity: 'UNCOMMON',
  source: 'STRESS_BREAK',
  reqEvent: true,
  stats: { DIPLOMACY: 0.08, STEWARDSHIP: -0.08, INTRIGUE: 0.08, LEARNING: -0.06 },
  hooks: { FERTILITY: 1.1 },
  aiWeights: { ROMANCE_AND_DYNASTY: 1.3 },
});
register({
  name: 'Hastiluder',
  category: 'LIFE_EXPERIENCE',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { DIPLOMACY: 0.08, MARTIAL: 0.2 },
  aiWeights: { SOVEREIGN_GRAVITAS: 1.3, COURT_PROXIMITY: 1.2 },
  description: 'Champion of royal jousts, horse archery, and grand tourneys.',
});
register({
  name: 'Scarred',
  category: 'PHYSICAL',
  rarity: 'COMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { DIPLOMACY: 0.06, MARTIAL: 0.1 },
  aiWeights: { SOVEREIGN_GRAVITAS: 1.18 },
  description: 'Duelling scars crisscross the jaw; badge of veteran courage.',
});
register({
  name: 'One-Eyed',
  category: 'PHYSICAL',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { MARTIAL: 0.06, INTRIGUE: 0.08 },
  aiWeights: { SOVEREIGN_GRAVITAS: 1.15, FACTION_REBELLION: 1.1 },
  description: 'Wears a leather patch over an eye lost in a castle breach.',
});
register({
  name: 'One-Legged',
  category: 'PHYSICAL',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { MARTIAL: -0.14 },
  hooks: { HEALTH: 1.1, MORTALITY_RISK: 1.1 },
});
register({
  name: 'Disfigured',
  category: 'PHYSICAL',
  rarity: 'RARE',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { DIPLOMACY: -0.22, INTRIGUE: 0.14 },
  hooks: { ORBIT_DECAY: 1.2 },
  aiWeights: { COURT_PROXIMITY: 0.7, SOVEREIGN_GRAVITAS: 1.1 },
  description: 'Wears a beaten silver mask to hide hideous battlefield burns.',
});
register({
  name: 'Whole of Body',
  category: 'LIFE_EXPERIENCE',
  rarity: 'RARE',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { MARTIAL: 0.1, STEWARDSHIP: 0.08, LEARNING: 0.15 },
  hooks: { HEALTH: 0.65, MORTALITY_RISK: 0.65, FERTILITY: 1.15, STRESS_RESIST: 1.2 },
  aiWeights: { SOVEREIGN_GRAVITAS: 1.25 },
  description: 'Mastery of humoral balance, vigor, and longevity.',
});
register({
  name: 'Eccentric',
  category: 'MENTAL',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { DIPLOMACY: -0.08, INTRIGUE: 0.12, LEARNING: 0.18 },
  hooks: { STRESS_RESIST: 1.1 },
  aiWeights: { COURT_PROXIMITY: 0.85, FACTION_REBELLION: 1.15 },
  description: 'Marches to peculiar rhythms and unorthodox courtly notions.',
});
register({
  name: 'Poet',
  category: 'LIFE_EXPERIENCE',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { DIPLOMACY: 0.22, LEARNING: 0.12 },
  hooks: { POPULISM: 1.15, STRESS_RESIST: 1.12 },
  aiWeights: { COURT_PROXIMITY: 1.3, ROMANCE_AND_DYNASTY: 1.35 },
  description: 'Composes courtly ballads, elegies, and biting satires.',
});
register({
  name: 'August',
  category: 'LIFE_EXPERIENCE',
  rarity: 'RARE',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { DIPLOMACY: 0.28, MARTIAL: 0.08, STEWARDSHIP: 0.08, LEARNING: 0.08 },
  hooks: { POPULISM: 1.2 },
  aiWeights: { SOVEREIGN_GRAVITAS: 1.45, COURT_PROXIMITY: 1.25 },
  description: 'Radiates imperial dignity; foreign kings bow in reverent respect.',
});
register({
  name: 'Court Champion',
  category: 'LEGAL',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { MARTIAL: 0.22 },
  aiWeights: { SOVEREIGN_GRAVITAS: 1.3, COURT_PROXIMITY: 1.25 },
  description: 'The supreme personal duelist fighting for the crown in trial by combat.',
});
register({
  name: 'High Inquisitor',
  category: 'LEGAL',
  rarity: 'RARE',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { DIPLOMACY: -0.14, MARTIAL: 0.08, INTRIGUE: 0.22, LEARNING: 0.14 },
  hooks: { SECRET_GEN: 1.35 },
  aiWeights: { SOVEREIGN_GRAVITAS: 1.3, FACTION_REBELLION: 0.7 },
  description: 'Hunts heretics and extracts confessions to enforce church orthodoxy.',
});
register({
  name: 'Royal Cupbearer',
  category: 'LEGAL',
  rarity: 'COMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { DIPLOMACY: 0.14, STEWARDSHIP: 0.08, INTRIGUE: 0.14 },
  aiWeights: { COURT_PROXIMITY: 1.35 },
  description: 'Holds the monarch’s goblet; trusted companion and target of poisoners.',
});
register({
  name: 'Grand Antiquarian',
  category: 'LEGAL',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { DIPLOMACY: 0.08, STEWARDSHIP: 0.08, LEARNING: 0.25 },
  aiWeights: { COURT_PROXIMITY: 1.25 },
  description: 'Maintains dynasty relics, ancestral armor, and historical tapestries.',
});
register({
  name: 'Court Physician',
  category: 'LEGAL',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { INTRIGUE: 0.06, LEARNING: 0.32 },
  hooks: { HEALTH: 0.85, MORTALITY_RISK: 0.85 },
  aiWeights: { COURT_PROXIMITY: 1.3 },
  description: 'Surgical master licensed to bleed, purge, and tend royal households.',
});
register({
  name: 'Court Jester',
  category: 'LEGAL',
  rarity: 'COMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { DIPLOMACY: 0.14, MARTIAL: -0.06, INTRIGUE: 0.14, LEARNING: 0.06 },
  hooks: { STRESS_RESIST: 1.15 },
  aiWeights: { COURT_PROXIMITY: 1.2 },
  description: 'Licensed fool whose biting jests relieve royal melancholy.',
});
register({
  name: 'Veteran Commander',
  category: 'COMMANDER',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { MARTIAL: 0.26, STEWARDSHIP: 0.08 },
  aiWeights: { SOVEREIGN_GRAVITAS: 1.3, FACTION_REBELLION: 1.1 },
  description: 'Hardened by years of siege lines, forced marches, and pitched battles.',
});
register({
  name: 'Herbalist',
  category: 'LIFE_EXPERIENCE',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { DIPLOMACY: 0.06, STEWARDSHIP: 0.08, INTRIGUE: 0.12, LEARNING: 0.22 },
  hooks: { HEALTH: 0.85, MORTALITY_RISK: 0.85 },
});
register({
  name: 'Traveler',
  category: 'LIFE_EXPERIENCE',
  rarity: 'COMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { DIPLOMACY: 0.14, MARTIAL: 0.06, STEWARDSHIP: 0.08, LEARNING: 0.14 },
  aiWeights: { COURT_PROXIMITY: 1.1 },
});
register({
  name: 'Pilgrim',
  category: 'LIFE_EXPERIENCE',
  rarity: 'COMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { DIPLOMACY: 0.14, LEARNING: 0.14 },
  hooks: { POPULISM: 1.1, STRESS_RESIST: 1.08 },
});
register({
  name: 'Crusader',
  category: 'LIFE_EXPERIENCE',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { DIPLOMACY: 0.08, MARTIAL: 0.22, LEARNING: 0.08 },
  aiWeights: { SOVEREIGN_GRAVITAS: 1.3 },
});
register({
  name: 'Seducer',
  category: 'LIFE_EXPERIENCE',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { DIPLOMACY: 0.2, INTRIGUE: 0.24 },
  hooks: { FERTILITY: 1.15 },
  aiWeights: { ROMANCE_AND_DYNASTY: 1.5, COURT_PROXIMITY: 1.25 },
});
register({
  name: 'Seductress',
  category: 'LIFE_EXPERIENCE',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { DIPLOMACY: 0.24, INTRIGUE: 0.24 },
  hooks: { FERTILITY: 1.15 },
  aiWeights: { ROMANCE_AND_DYNASTY: 1.5, COURT_PROXIMITY: 1.25 },
});
register({
  name: 'Torturer',
  category: 'LIFE_EXPERIENCE',
  rarity: 'RARE',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { DIPLOMACY: -0.22, INTRIGUE: 0.28 },
  hooks: { SECRET_GEN: 1.35 },
  aiWeights: { SOVEREIGN_GRAVITAS: 1.25, FACTION_REBELLION: 0.8 },
});
register({
  name: 'Regent',
  category: 'LEGAL',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { DIPLOMACY: 0.14, STEWARDSHIP: 0.2, INTRIGUE: 0.2 },
  aiWeights: { COURT_PROXIMITY: 1.4, SOVEREIGN_GRAVITAS: 1.25 },
});
register({
  name: 'Excommunicated',
  category: 'LEGAL',
  rarity: 'RARE',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { DIPLOMACY: -0.35, STEWARDSHIP: -0.15, INTRIGUE: 0.08, LEARNING: -0.15 },
  hooks: { POPULISM: 0.65 },
  aiWeights: { COURT_PROXIMITY: 0.4, FACTION_REBELLION: 1.35 },
});
register({
  name: 'Witch',
  category: 'LEGAL',
  rarity: 'RARE',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { DIPLOMACY: -0.15, INTRIGUE: 0.26, LEARNING: 0.22 },
  hooks: { SECRET_GEN: 1.3 },
});
register({
  name: 'Mystic',
  category: 'LIFE_EXPERIENCE',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { INTRIGUE: 0.14, LEARNING: 0.28 },
});
register({
  name: 'Consumption',
  category: 'PHYSICAL',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { DIPLOMACY: -0.06, MARTIAL: -0.16, STEWARDSHIP: -0.06 },
  hooks: { HEALTH: 1.45, MORTALITY_RISK: 1.45 },
});
register({
  name: 'Great Pox',
  category: 'PHYSICAL',
  rarity: 'RARE',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { DIPLOMACY: -0.22, MARTIAL: -0.16, STEWARDSHIP: -0.14, LEARNING: -0.08 },
  hooks: { HEALTH: 1.5, MORTALITY_RISK: 1.5, FERTILITY: 0.5 },
  aiWeights: { ROMANCE_AND_DYNASTY: 0.35, COURT_PROXIMITY: 0.65, FACTION_REBELLION: 0.45 },
});
register({
  name: 'Leprous',
  category: 'PHYSICAL',
  rarity: 'RARE',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { DIPLOMACY: -0.35, MARTIAL: -0.15, STEWARDSHIP: -0.15 },
  hooks: { HEALTH: 1.6, MORTALITY_RISK: 1.6, FERTILITY: 0.35 },
});
register({
  name: 'Gout-Ridden',
  category: 'PHYSICAL',
  rarity: 'COMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { DIPLOMACY: -0.06, MARTIAL: -0.14 },
  hooks: { HEALTH: 1.15, MORTALITY_RISK: 1.15 },
});
register({
  name: 'Possessed',
  category: 'MENTAL',
  rarity: 'RARE',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { DIPLOMACY: -0.15, MARTIAL: 0.14, INTRIGUE: 0.2, LEARNING: 0.14 },
  aiWeights: { FACTION_REBELLION: 1.35 },
});

// ============================================
// 5. MISSING CHARACTER_TRAITS & DYNAMIC TRAIT COVERAGE
// ============================================
register({
  name: 'Pure-Blooded',
  category: 'CONGENITAL',
  rarity: 'LEGENDARY',
  source: 'GENETIC',
  inheritable: true,
  stats: { DIPLOMACY: 0.15, MARTIAL: 0.1, STEWARDSHIP: 0.1, INTRIGUE: 0.1, LEARNING: 0.1 },
  hooks: { HEALTH: 0.85, MORTALITY_RISK: 0.85, FERTILITY: 1.15 },
  aiWeights: { SOVEREIGN_GRAVITAS: 1.35, ROMANCE_AND_DYNASTY: 1.3 },
  opposites: ['Inbred', 'Cursed_Blood', 'Bleeder'],
  description: 'Unbroken royal bloodline resistant to hereditary infirmities.',
});
register({
  name: 'Albino',
  category: 'PHYSICAL',
  rarity: 'RARE',
  source: 'GENETIC',
  inheritable: true,
  stats: { DIPLOMACY: -0.08, INTRIGUE: 0.1, LEARNING: 0.1 },
  aiWeights: { SOVEREIGN_GRAVITAS: 1.1 },
  description: 'Snow-white hair and pale eyes; regarded with superstitious awe.',
});
register({
  name: 'Scaly',
  category: 'PHYSICAL',
  rarity: 'RARE',
  source: 'GENETIC',
  inheritable: true,
  stats: { DIPLOMACY: -0.16, MARTIAL: 0.08 },
  aiWeights: { COURT_PROXIMITY: 0.8, SOVEREIGN_GRAVITAS: 1.15 },
  description: 'Hardened, scale-like skin across arms and neck.',
});
register({
  name: 'Spindly',
  category: 'PHYSICAL',
  rarity: 'UNCOMMON',
  source: 'GENETIC',
  inheritable: true,
  stats: { MARTIAL: -0.1, INTRIGUE: 0.08 },
  opposites: ['Giant', 'Dwarf', 'Herculean', 'Robust'],
  description: 'Abnormally thin and elongated limbs.',
});
register({
  name: 'Bleeder',
  category: 'PHYSICAL',
  rarity: 'RARE',
  source: 'GENETIC',
  inheritable: true,
  stats: { MARTIAL: -0.2 },
  hooks: { HEALTH: 1.35, MORTALITY_RISK: 1.35 },
  opposites: ['Pure-Blooded', 'Blessed_Blood', 'Herculean'],
  description: 'Wounds refuse to clot swiftly; even minor cuts prove perilous.',
});
register({
  name: 'Blind',
  category: 'PHYSICAL',
  rarity: 'RARE',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { DIPLOMACY: -0.15, MARTIAL: -0.35, INTRIGUE: 0.15, LEARNING: 0.22 },
  hooks: { ORBIT_DECAY: 1.2 },
  replaces: ['One-Eyed'],
  opposites: ['One-Eyed'],
  description: 'Deprived of sight; guided through court halls by trusted attendants.',
});
register({
  name: 'Severely Injured',
  category: 'LIFE_EXPERIENCE',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { DIPLOMACY: -0.08, MARTIAL: -0.25, STEWARDSHIP: -0.08 },
  hooks: { HEALTH: 1.35, MORTALITY_RISK: 1.35 },
  description: 'Nursing deep sword gashes and broken ribs from recent combat.',
});
register({
  name: 'Brutally Maimed',
  category: 'LIFE_EXPERIENCE',
  rarity: 'RARE',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { DIPLOMACY: -0.15, MARTIAL: -0.32, STEWARDSHIP: -0.1 },
  hooks: { HEALTH: 1.4, MORTALITY_RISK: 1.4 },
  replaces: ['Wounded', 'Severely Injured'],
  description: 'A crushed hand or shattered collarbone that never healed properly.',
});
register({
  name: 'Melancholic',
  category: 'MENTAL',
  rarity: 'UNCOMMON',
  source: 'STRESS_BREAK',
  reqEvent: true,
  stats: { DIPLOMACY: -0.15, MARTIAL: -0.1, STEWARDSHIP: -0.1, LEARNING: 0.08 },
  hooks: { FERTILITY: 0.85, STRESS_RESIST: 0.75 },
  description: 'Haunted by profound sorrow and quiet despair.',
});
register({
  name: 'Lover’s Pox',
  category: 'PHYSICAL',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { DIPLOMACY: -0.16 },
  hooks: { HEALTH: 1.1, MORTALITY_RISK: 1.1, FERTILITY: 0.8 },
  aiWeights: { ROMANCE_AND_DYNASTY: 0.55 },
  opposites: ['Chaste', 'Celibate'],
  description: 'Tell-tale blemishes testifying to courtly indiscretions.',
});
register({
  name: 'Patriarch',
  category: 'LIFE_EXPERIENCE',
  rarity: 'RARE',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { DIPLOMACY: 0.22, MARTIAL: 0.08, STEWARDSHIP: 0.14, LEARNING: 0.08 },
  aiWeights: { SOVEREIGN_GRAVITAS: 1.35, ROMANCE_AND_DYNASTY: 1.35 },
  opposites: ['Matriarch'],
  description: 'Unites sprawling dynastic branches under firm patriarchal authority.',
});
register({
  name: 'Matriarch',
  category: 'LIFE_EXPERIENCE',
  rarity: 'RARE',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { DIPLOMACY: 0.22, MARTIAL: 0.08, STEWARDSHIP: 0.14, INTRIGUE: 0.08, LEARNING: 0.08 },
  aiWeights: { SOVEREIGN_GRAVITAS: 1.35, ROMANCE_AND_DYNASTY: 1.35 },
  opposites: ['Patriarch'],
  description: 'Commands the reverence and obedience of generations of descendants.',
});
register({
  name: 'Miracle Worker',
  category: 'LIFE_EXPERIENCE',
  rarity: 'LEGENDARY',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { DIPLOMACY: 0.24, LEARNING: 0.3 },
  hooks: { HEALTH: 0.85, MORTALITY_RISK: 0.85, POPULISM: 1.25 },
  aiWeights: { SOVEREIGN_GRAVITAS: 1.35, FACTION_REBELLION: 0.7 },
  opposites: ['Cynical', 'Witch', 'Torturer', 'Sadistic', 'Heresiarch', 'Excommunicated'],
  description: 'Reputed across shrines and hospitals to heal battlefield fevers by touch.',
});
register({
  name: 'Aspiring Blademaster',
  category: 'LIFE_EXPERIENCE',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { MARTIAL: 0.18 },
  aiWeights: { SOVEREIGN_GRAVITAS: 1.15 },
  opposites: ['Craven', 'Incapable', 'Blind', 'Blinded', 'Feeble'],
  description: 'Challenges hedge knights and armsmen relentlessly to hone bladework.',
});
register({
  name: 'Religious Icon',
  category: 'LEGAL',
  rarity: 'LEGENDARY',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { DIPLOMACY: 0.35, MARTIAL: 0.08, INTRIGUE: -0.14, LEARNING: 0.3 },
  hooks: { POPULISM: 1.45 },
  aiWeights: { SOVEREIGN_GRAVITAS: 1.5, FACTION_REBELLION: 0.45 },
  opposites: ['Cynical', 'Excommunicated', 'Heresiarch', 'Witch', 'Kinslayer', 'Familial Kinslayer', 'Sadistic', 'Torturer'],
  description: 'Anointed supreme temporal protector of the high faith.',
});
register({
  name: 'Familial Kinslayer',
  category: 'LEGAL',
  rarity: 'RARE',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { DIPLOMACY: -0.2, INTRIGUE: 0.1 },
  hooks: { POPULISM: 0.8 },
  aiWeights: { FACTION_REBELLION: 1.2, COURT_PROXIMITY: 0.75 },
  opposites: ['Paragon of Virtue', 'Religious Icon', 'Kinslayer'],
  description: 'Stained for spilling the blood of a cousin or distant kinsman.',
});
register({
  name: 'Heresiarch',
  category: 'LEGAL',
  rarity: 'RARE',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { DIPLOMACY: -0.22, MARTIAL: 0.16, INTRIGUE: 0.16, LEARNING: 0.3 },
  hooks: { POPULISM: 0.85 },
  aiWeights: { FACTION_REBELLION: 1.6, SOVEREIGN_GRAVITAS: 1.2 },
  opposites: ['Zealous', 'Paragon of Virtue', 'Religious Icon', 'High Inquisitor', 'Crusader', 'Holy Warrior', 'Miracle Worker', 'Theologian', 'Pilgrim'],
  description: 'Founder of a splinter creed defying established temples and synods.',
});
register({
  name: 'Crown Heir',
  category: 'LEGAL',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { DIPLOMACY: 0.16, MARTIAL: 0.08, STEWARDSHIP: 0.08, INTRIGUE: 0.08, LEARNING: 0.08 },
  aiWeights: { COURT_PROXIMITY: 1.35, SOVEREIGN_GRAVITAS: 1.3 },
  opposites: ['Bastard', 'Disinherited Bastard'],
  description: 'The designated successor to the royal throne.',
});
register({
  name: 'Legitimated Bastard',
  category: 'LEGAL',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { DIPLOMACY: -0.06, MARTIAL: 0.08, INTRIGUE: 0.14 },
  replaces: ['Bastard', 'Disinherited Bastard'],
  opposites: ['Bastard', 'Disinherited Bastard'],
  description: 'Elevated to trueborn succession by solemn sovereign decree.',
});
register({
  name: 'Disinherited Bastard',
  category: 'LEGAL',
  rarity: 'UNCOMMON',
  source: 'BIRTH_CONDITION',
  reqEvent: true,
  stats: { DIPLOMACY: -0.14, MARTIAL: 0.14, INTRIGUE: 0.22 },
  aiWeights: { FACTION_REBELLION: 1.5, COURT_PROXIMITY: 0.65 },
  opposites: ['Crown Heir', 'Favored Child', 'Born in the Purple', 'Legitimated Bastard', 'Legitimized_Bastard'],
  description: 'Stripped of dynastic birthright; harbors quiet resentment toward the throne.',
});
register({
  name: 'Born in the Purple',
  category: 'LEGAL',
  rarity: 'RARE',
  source: 'BIRTH_CONDITION',
  reqEvent: true,
  stats: { DIPLOMACY: 0.22, STEWARDSHIP: 0.08, LEARNING: 0.08 },
  hooks: { POPULISM: 1.15 },
  aiWeights: { SOVEREIGN_GRAVITAS: 1.4, COURT_PROXIMITY: 1.25 },
  opposites: ['Bastard', 'Disinherited Bastard'],
  description: 'Born in the imperial porphyry chamber while their parents reigned.',
});
register({
  name: 'Favored Child',
  category: 'LEGAL',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { DIPLOMACY: 0.15, INTRIGUE: -0.06 },
  aiWeights: { COURT_PROXIMITY: 1.35, FACTION_REBELLION: 0.7 },
  opposites: ['Disinherited Bastard'],
  description: 'The sovereign’s cherished darling, sparking quiet jealousy among siblings.',
});
register({
  name: 'Peasant Leader',
  category: 'LEGAL',
  rarity: 'RARE',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { DIPLOMACY: 0.16, MARTIAL: 0.22, STEWARDSHIP: -0.08, INTRIGUE: 0.08 },
  hooks: { POPULISM: 1.5 },
  aiWeights: { FACTION_REBELLION: 1.45 },
  description: 'Rallied rural smallfolk beneath scythes and rebel banners.',
});
register({
  name: 'Ruthless',
  category: 'BEHAVIORAL',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { MARTIAL: 0.16, INTRIGUE: 0.18, DIPLOMACY: -0.14 },
  hooks: { POPULISM: 0.85 },
  aiWeights: { SOVEREIGN_GRAVITAS: 1.25, FACTION_REBELLION: 1.25 },
  opposites: ['Compassionate', 'Forgiving', 'Paragon of Virtue'],
  description: 'Spares no mercy to routed foes or besieged garrisons.',
});
register({
  name: 'Forder',
  category: 'COMMANDER',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { MARTIAL: 0.16, STEWARDSHIP: 0.08 },
  description: 'Negates river-crossing combat penalties and eliminates drowning risk during ordered retreats.',
});
register({
  name: 'Mountaineer',
  category: 'COMMANDER',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { MARTIAL: 0.22, STEWARDSHIP: 0.08 },
  description: 'Fights cleanly in narrow Mountain Passes and bypasses alpine marching penalties.',
});
register({
  name: 'Desert Nomad',
  category: 'COMMANDER',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { MARTIAL: 0.2, STEWARDSHIP: 0.08 },
  description: 'Masters arid expanses and open steppe maneuver with +25% march speed across open plains.',
});
register({
  name: 'Logistician',
  category: 'COMMANDER',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { MARTIAL: 0.18, STEWARDSHIP: 0.18 },
  description: 'Reduces army grain consumption by 40% and extends out-of-supply campaign endurance to 5 months.',
});
register({
  name: 'Trickster',
  category: 'COMMANDER',
  rarity: 'RARE',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { MARTIAL: 0.16, INTRIGUE: 0.22 },
  description: 'Masters Feigned Retreats, flank traps, and deceptive tactical withdrawals.',
});
register({
  name: 'Shattered Knee',
  category: 'PHYSICAL',
  rarity: 'UNCOMMON',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { MARTIAL: -0.15 },
  hooks: { HEALTH: 1.1, MORTALITY_RISK: 1.1 },
  description: 'A crushed patella that slows forced marches (-15%) and hinders duel footwork (-4 Prowess).',
});
register({
  name: 'Maimed Arm',
  category: 'PHYSICAL',
  rarity: 'RARE',
  source: 'LIFE_EVENT',
  reqEvent: true,
  stats: { MARTIAL: -0.25, DIPLOMACY: -0.1 },
  hooks: { HEALTH: 1.2, MORTALITY_RISK: 1.2 },
  replaces: ['Wounded', 'Severely Injured'],
  description: 'A crippled sword-arm (-5 Prowess); directs battle standards while a champion fights duels.',
});

// ============================================================================
// COMPREHENSIVE SYMMETRIC TRAIT INCOMPATIBILITY & MUTUAL EXCLUSION ENGINE
// ============================================================================

/**
 * Exhaustive bidirectional incompatibility pairs spanning personality, moral/faith,
 * lifestyle/stress-coping, congenital/stature, health/trauma, warfare, and dynastic status.
 */
export const TRAIT_OPPOSITE_PAIRS: readonly [string, string][] = [
  // 1. Core Personality Opposites
  ['Brave', 'Craven'],
  ['Ambitious', 'Content'],
  ['Deceitful', 'Honest'],
  ['Wrathful', 'Calm'],
  ['Wrathful', 'Patient'],
  ['Wroth', 'Calm'],
  ['Wroth', 'Patient'],
  ['Patient', 'Impatient'],
  ['Calm', 'Irritable'],
  ['Patient', 'Irritable'],
  ['Compassionate', 'Callous'],
  ['Compassionate', 'Sadistic'],
  ['Compassionate', 'Ruthless'],
  ['Compassionate', 'Torturer'],
  ['Forgiving', 'Vengeful'],
  ['Forgiving', 'Sadistic'],
  ['Forgiving', 'Torturer'],
  ['Forgiving', 'Ruthless'],
  ['Lustful', 'Chaste'],
  ['Lustful', 'Celibate'],
  ['Greedy', 'Generous'],
  ['Avaricious', 'Generous'],
  ['Arrogant', 'Humble'],
  ['Cynical', 'Zealous'],
  ['Paranoid', 'Trusting'],
  ['Paranoid_Break', 'Trusting'],
  ['Stubborn', 'Fickle'],
  ['Diligent', 'Lazy'],
  ['Gluttonous', 'Temperate'],
  ['Gluttonous', 'Inappetetic'],
  ['Gregarious', 'Shy'],
  ['Gregarious', 'Reclusive'],
  ['Just', 'Arbitrary'],

  // 2. Moral, Faith & Infamy Contradictions
  ['Paragon of Virtue', 'Sadistic'],
  ['Paragon of Virtue', 'Callous'],
  ['Paragon of Virtue', 'Ruthless'],
  ['Paragon of Virtue', 'Deceitful'],
  ['Paragon of Virtue', 'Arbitrary'],
  ['Paragon of Virtue', 'Kinslayer'],
  ['Paragon of Virtue', 'Familial Kinslayer'],
  ['Paragon of Virtue', 'Excommunicated'],
  ['Paragon of Virtue', 'Heresiarch'],
  ['Paragon of Virtue', 'Witch'],
  ['Paragon of Virtue', 'Torturer'],
  ['Paragon of Virtue', 'Dreaded'],
  ['Paragon of Virtue', 'Tyrannical'],
  ['Paragon of Virtue', 'Lustful'],
  ['Paragon of Virtue', 'Seducer'],
  ['Paragon of Virtue', 'Seductress'],
  ['Paragon of Virtue', 'Rakish'],
  ['Paragon of Virtue', 'Reaver'],
  ['Paragon of Virtue', 'Cynical'],
  ['Religious Icon', 'Cynical'],
  ['Religious Icon', 'Excommunicated'],
  ['Religious Icon', 'Heresiarch'],
  ['Religious Icon', 'Witch'],
  ['Religious Icon', 'Kinslayer'],
  ['Religious Icon', 'Familial Kinslayer'],
  ['Religious Icon', 'Sadistic'],
  ['Religious Icon', 'Torturer'],
  ['Religious Icon', 'Tyrannical'],
  ['Zealous', 'Excommunicated'],
  ['Zealous', 'Heresiarch'],
  ['Zealous', 'Witch'],
  ['High Inquisitor', 'Witch'],
  ['High Inquisitor', 'Heresiarch'],
  ['High Inquisitor', 'Excommunicated'],
  ['High Inquisitor', 'Cynical'],
  ['Miracle Worker', 'Cynical'],
  ['Miracle Worker', 'Witch'],
  ['Miracle Worker', 'Sadistic'],
  ['Miracle Worker', 'Torturer'],
  ['Miracle Worker', 'Heresiarch'],
  ['Miracle Worker', 'Excommunicated'],
  ['Crusader', 'Cynical'],
  ['Crusader', 'Excommunicated'],
  ['Crusader', 'Heresiarch'],
  ['Crusader', 'Craven'],
  ['Holy Warrior', 'Cynical'],
  ['Holy Warrior', 'Excommunicated'],
  ['Holy Warrior', 'Heresiarch'],
  ['Holy Warrior', 'Craven'],
  ['Theologian', 'Witch'],
  ['Theologian', 'Heresiarch'],
  ['Pilgrim', 'Cynical'],
  ['Pilgrim', 'Excommunicated'],
  ['Pilgrim', 'Heresiarch'],
  ['Flagellant', 'Cynical'],

  // 3. Lifestyle & Stress-Coping Contradictions
  ['Chaste', 'Seducer'],
  ['Chaste', 'Seductress'],
  ['Chaste', 'Rakish'],
  ['Chaste', 'Lover’s Pox'],
  ['Celibate', 'Seducer'],
  ['Celibate', 'Seductress'],
  ['Celibate', 'Rakish'],
  ['Celibate', 'Fecund'],
  ['Celibate', 'Fertile'],
  ['Celibate', 'Fertile_Blood'],
  ['Celibate', 'Pregnant'],
  ['Celibate', 'Lover’s Pox'],
  ['Drunkard', 'Temperate'],
  ['Drunkard', 'Whole of Body'],
  ['Comfort Eater', 'Temperate'],
  ['Comfort Eater', 'Inappetetic'],
  ['Profligate', 'Temperate'],
  ['Profligate', 'Greedy'],
  ['Profligate', 'Avaricious'],
  ['Confider', 'Paranoid'],
  ['Confider', 'Reclusive'],
  ['Confider', 'Shy'],
  ['Contrite', 'Arrogant'],
  ['Contrite', 'Sadistic'],
  ['Contrite', 'Callous'],
  ['Contrite', 'Ruthless'],
  ['Contrite', 'Vengeful'],
  ['Contrite', 'Torturer'],
  ['Athletic', 'Lazy'],
  ['Athletic', 'Feeble'],
  ['Athletic', 'Frail'],
  ['Athletic', 'Delicate'],
  ['Athletic', 'Incapable'],
  ['Athletic', 'Infirm'],
  ['Athletic', 'Gout-Ridden'],
  ['Athletic', 'One-Legged'],
  ['Athletic', 'Wheezing'],
  ['Athletic', 'Consumption'],
  ['Athletic', 'Bubonic Plague'],
  ['Athletic', 'Leprous'],
  ['Athletic', 'Brutally Maimed'],
  ['Athletic', 'Maimed'],
  ['Hastiluder', 'Craven'],
  ['Hastiluder', 'Incapable'],
  ['Hastiluder', 'Blind'],
  ['Hastiluder', 'Blinded'],
  ['Hastiluder', 'Feeble'],
  ['Hastiluder', 'Frail'],
  ['Hastiluder', 'One-Legged'],
  ['Hastiluder', 'Bubonic Plague'],
  ['Hastiluder', 'Leprous'],
  ['Hastiluder', 'Brutally Maimed'],
  ['Hastiluder', 'Infirm'],
  ['Court Champion', 'Craven'],
  ['Court Champion', 'Incapable'],
  ['Court Champion', 'Blind'],
  ['Court Champion', 'Blinded'],
  ['Court Champion', 'Feeble'],
  ['Court Champion', 'Frail'],
  ['Court Champion', 'One-Legged'],
  ['Court Champion', 'Infirm'],
  ['Court Champion', 'Bubonic Plague'],
  ['Aspiring Blademaster', 'Craven'],
  ['Aspiring Blademaster', 'Incapable'],
  ['Aspiring Blademaster', 'Blind'],
  ['Aspiring Blademaster', 'Blinded'],
  ['Aspiring Blademaster', 'Feeble'],
  ['Poet', 'Imbecile'],
  ['Poet', 'Stupid'],
  ['Poet', 'Dull'],
  ['Scholar', 'Imbecile'],
  ['Scholar', 'Stupid'],
  ['Scholar', 'Slow'],
  ['Scholar', 'Dull'],
  ['Theologian', 'Imbecile'],
  ['Theologian', 'Stupid'],
  ['Architect', 'Imbecile'],
  ['Architect', 'Stupid'],
  ['August', 'Court Jester'],
  ['August', 'Disinherited Bastard'],
  ['August', 'Excommunicated'],
  ['Patriarch', 'Matriarch'],
  ['Seducer', 'Seductress'],

  // 4. Congenital & Stature Contradictions
  ['Giant', 'Dwarf'],
  ['Giant', 'Spindly'],
  ['Dwarf', 'Spindly'],
  ['Fertile', 'Barren'],
  ['Fecund', 'Barren'],
  ['Fertile_Blood', 'Barren'],
  ['Pregnant', 'Barren'],
  ['Pure-Blooded', 'Inbred'],
  ['Pure-Blooded', 'Cursed_Blood'],
  ['Pure-Blooded', 'Bleeder'],
  ['Pure-Blooded', 'Imbecile'],
  ['Pure-Blooded', 'Hideous'],
  ['Pure-Blooded', 'Feeble'],
  ['Blessed_Blood', 'Inbred'],
  ['Blessed_Blood', 'Cursed_Blood'],
  ['Blessed_Blood', 'Bleeder'],
  ['Blessed_Blood', 'Imbecile'],
  ['Blessed_Blood', 'Hideous'],
  ['Blessed_Blood', 'Feeble'],
  ['Herculean_Blood', 'Feeble'],
  ['Herculean_Blood', 'Frail'],
  ['Herculean_Blood', 'Delicate'],
  ['Beautiful_Blood', 'Ugly'],
  ['Beautiful_Blood', 'Hideous'],
  ['Beautiful_Blood', 'Homely'],
  ['Genius_Blood', 'Imbecile'],
  ['Genius_Blood', 'Stupid'],
  ['Genius_Blood', 'Slow'],
  ['Genius_Blood', 'Dull'],
  ['Beautiful_Blood', 'Beautiful'],
  ['Genius_Blood', 'Genius'],
  ['Herculean_Blood', 'Herculean'],
  ['Lunatic_Blood', 'Lunatic'],
  ['Fertile_Blood', 'Fertile'],
  ['Fertile_Blood', 'Fecund'],
  ['Fertile', 'Fecund'],

  // 5. Health & Trauma Contradictions
  ['Whole of Body', 'Ill'],
  ['Whole of Body', 'Consumption'],
  ['Whole of Body', 'Great Pox'],
  ['Whole of Body', 'Leprous'],
  ['Whole of Body', 'Bubonic Plague'],
  ['Whole of Body', 'Incapable'],
  ['Whole of Body', 'Infirm'],
  ['Whole of Body', 'Gout-Ridden'],
  ['Whole of Body', 'Wheezing'],
  ['Whole of Body', 'Feeble'],
  ['Whole of Body', 'Frail'],
  ['Whole of Body', 'Severely Injured'],
  ['Whole of Body', 'Wounded'],
  ['Blind', 'One-Eyed'],
  ['Blinded', 'One-Eyed'],
  ['Incapable', 'Regent'],
  ['Incapable', 'Court Physician'],
  ['Incapable', 'High Inquisitor'],
  ['Incapable', 'Royal Cupbearer'],
  ['Incapable', 'Court Jester'],

  // 6. Commander & Combat Opposites
  ['Aggressive', 'Defensive'],
  ['Aggressive', 'Unyielding Defender'],
  ['Aggressive', 'Craven'],
  ['Aggressive Attacker', 'Defensive'],
  ['Aggressive Attacker', 'Unyielding Defender'],
  ['Aggressive Attacker', 'Craven'],
  ['Reckless', 'Patient'],
  ['Reckless', 'Calm'],
  ['Reckless', 'Defensive'],
  ['Reckless', 'Unyielding Defender'],
  ['Reckless', 'Craven'],
  ['Craven', 'Veteran Commander'],
  ['Craven', 'Reaver'],

  // 7. Legal, Status & Top-Tier Education Contradictions
  ['Bastard', 'Legitimized_Bastard'],
  ['Bastard', 'Legitimated Bastard'],
  ['Bastard', 'Born in the Purple'],
  ['Bastard', 'Crown Heir'],
  ['Disinherited Bastard', 'Legitimized_Bastard'],
  ['Disinherited Bastard', 'Legitimated Bastard'],
  ['Disinherited Bastard', 'Born in the Purple'],
  ['Disinherited Bastard', 'Crown Heir'],
  ['Disinherited Bastard', 'Favored Child'],
  ['Kinslayer', 'Familial Kinslayer'],
  ['Imprisoned', 'Regent'],
  ['Exiled', 'Regent'],
  ['Mastermind Philosopher', 'Imbecile'],
  ['Mastermind Philosopher', 'Stupid'],
  ['Astute Intellectual', 'Imbecile'],
  ['Astute Intellectual', 'Stupid'],
  ['Grey Eminence', 'Imbecile'],
  ['Grey Eminence', 'Stupid'],
  ['Elusive Shadow', 'Imbecile'],
  ['Elusive Shadow', 'Stupid'],
  ['Midas Touched', 'Imbecile'],
  ['Midas Touched', 'Stupid'],
  ['Brilliant Strategist', 'Imbecile'],
  ['Brilliant Strategist', 'Stupid'],
  ['Brilliant Strategist', 'Craven'],
  ['Legendary Blademaster', 'Imbecile'],
  ['Legendary Blademaster', 'Craven'],
  ['Legendary Blademaster', 'Feeble'],
  ['Legendary Blademaster', 'Incapable'],
];

/**
 * Mutual exclusion groups: a character may hold AT MOST ONE trait from each group.
 * Alias forms (e.g., Blind/Blinded) are exempted from conflicting with themselves via TRAIT_ALIAS_GROUPS.
 */
export const TRAIT_EXCLUSION_GROUPS: Record<string, readonly string[]> = {
  intellect: ['Genius', 'Intelligent', 'Quick', 'Shrewd', 'Slow', 'Stupid', 'Imbecile', 'Dull'],
  beauty: ['Beautiful', 'Handsome', 'Comely', 'Homely', 'Ugly', 'Hideous'],
  physique: ['Herculean', 'Robust', 'Hale', 'Delicate', 'Frail', 'Feeble'],
  injury: ['Wounded', 'Severely Injured', 'Maimed', 'Brutally Maimed', 'Maimed Arm'],
  sight: ['One-Eyed', 'Blind', 'Blinded'],
  kinslayer: ['Kinslayer', 'Familial Kinslayer'],
  bastardy: ['Bastard', 'Legitimized_Bastard', 'Legitimated Bastard', 'Disinherited Bastard'],
  education: [
    'Amateurish Plotter', 'Flamboyant Trickster', 'Charismatic Negotiator', 'Grey Eminence',
    'Misguided Warrior', 'Tough Soldier', 'Skilled Tactician', 'Brilliant Strategist',
    'Indulgent Wastrel', 'Thrifty Clerk', 'Fortune Builder', 'Midas Touched',
    'Intrepid Shadow', 'Suspicious Flunkey', 'Flamboyant Schemer', 'Elusive Shadow',
    'Conscientious Scribe', 'Insightful Thinker', 'Astute Intellectual', 'Mastermind Philosopher',
    'Bumbling Squire', 'Confident Knight', 'Formidable Duelist', 'Legendary Blademaster',
    'Naive Appeaser', 'Underhanded Rogue',
  ],
};

/**
 * Alias groups: naming bridges across CHARACTER_TRAITS and V17_TRAIT_DB.
 * Two traits in the same alias group represent the SAME condition/trait and are duplicates, not opposites.
 */
export const TRAIT_ALIAS_GROUPS: readonly (readonly string[])[] = [
  ['Pure-Blooded', 'Pure-Blood', 'Blessed_Blood'],
  ['Legitimated Bastard', 'Legitimized_Bastard'],
  ['Disinherited Bastard', 'Bastard'],
  ['Severely Injured', 'Wounded'],
  ['Brutally Maimed', 'Maimed', 'Maimed Arm'],
  ['Blind', 'Blinded'],
  ['Melancholic', 'Depressed'],
  ['Lover’s Pox', "Lover's Pox"],
  ['Ford Crosser', 'Forder'],
  ['Mountain Goatherd', 'Mountaineer'],
  ['Desert Fox', 'Desert Nomad', 'Open Plains Master'],
  ['Organizer', 'Logistician'],
  ['One-Legged', 'Shattered Knee'],
];

const NORMALIZED_TRAIT_KEY_CACHE = new Map<string, string>();
function normalizeTraitKey(name: string): string {
  let cached = NORMALIZED_TRAIT_KEY_CACHE.get(name);
  if (cached !== undefined) return cached;
  cached = name.trim().toLowerCase().replace(/['’]/g, "'");
  if (NORMALIZED_TRAIT_KEY_CACHE.size < 2048) {
    NORMALIZED_TRAIT_KEY_CACHE.set(name, cached);
  }
  return cached;
}

const ALIAS_CANONICAL_MAP = new Map<string, string>();
for (const group of TRAIT_ALIAS_GROUPS) {
  const canonical = normalizeTraitKey(group[0]);
  for (const item of group) {
    ALIAS_CANONICAL_MAP.set(normalizeTraitKey(item), canonical);
  }
}

export function areTraitAliases(a: string, b: string): boolean {
  const ka = normalizeTraitKey(a);
  const kb = normalizeTraitKey(b);
  if (ka === kb) return true;
  const ca = ALIAS_CANONICAL_MAP.get(ka);
  const cb = ALIAS_CANONICAL_MAP.get(kb);
  return Boolean(ca && cb && ca === cb);
}

// Fast lookup map of symmetric trait conflicts (lowercased keys -> Set of canonical/display opposite names)
const SYMMETRIC_CONFLICT_MAP = new Map<string, Set<string>>();
const EXCLUSION_GROUP_BY_KEY = new Map<string, string[]>();

function addSymmetricOpposite(a: string, b: string): void {
  if (areTraitAliases(a, b)) return;
  const ka = normalizeTraitKey(a);
  const kb = normalizeTraitKey(b);
  if (!SYMMETRIC_CONFLICT_MAP.has(ka)) SYMMETRIC_CONFLICT_MAP.set(ka, new Set());
  if (!SYMMETRIC_CONFLICT_MAP.has(kb)) SYMMETRIC_CONFLICT_MAP.set(kb, new Set());
  SYMMETRIC_CONFLICT_MAP.get(ka)!.add(b);
  SYMMETRIC_CONFLICT_MAP.get(kb)!.add(a);
}

function initializeConflictGraph(): void {
  // 1. Seed from all existing TRAIT_REGISTRY entries
  for (const def of Object.values(TRAIT_REGISTRY)) {
    for (const opp of def.opposites || []) {
      addSymmetricOpposite(def.name, opp);
    }
  }
  // 2. Seed from comprehensive TRAIT_OPPOSITE_PAIRS
  for (const [a, b] of TRAIT_OPPOSITE_PAIRS) {
    addSymmetricOpposite(a, b);
  }
  // 3. Seed exclusion groups
  for (const [groupName, members] of Object.entries(TRAIT_EXCLUSION_GROUPS)) {
    for (const m of members) {
      const km = normalizeTraitKey(m);
      if (!EXCLUSION_GROUP_BY_KEY.has(km)) EXCLUSION_GROUP_BY_KEY.set(km, []);
      EXCLUSION_GROUP_BY_KEY.get(km)!.push(groupName);
    }
  }
  // 4. Write symmetric opposites back into TRAIT_REGISTRY entries so callers reading def.opposites directly see them
  for (const def of Object.values(TRAIT_REGISTRY)) {
    const merged = new Set<string>(def.opposites || []);
    const sym = SYMMETRIC_CONFLICT_MAP.get(normalizeTraitKey(def.name));
    if (sym) {
      for (const s of sym) merged.add(s);
    }
    def.opposites = Array.from(merged);
  }
}

initializeConflictGraph();

// Export plain Record to preserve direct indexing across existing UI components
export const V17_TRAIT_DB: Record<string, V17TraitDef> = TRAIT_REGISTRY;

// Precomputed O(1) normalized lookup map (registry keys + names + alias groups)
const TRAIT_BY_NORMALIZED_KEY = new Map<string, V17TraitDef>();
for (const [k, def] of Object.entries(TRAIT_REGISTRY)) {
  TRAIT_BY_NORMALIZED_KEY.set(normalizeTraitKey(k), def);
  if (def?.name) {
    TRAIT_BY_NORMALIZED_KEY.set(normalizeTraitKey(def.name), def);
  }
}
for (const group of TRAIT_ALIAS_GROUPS) {
  const canonicalDef = group.map((g) => TRAIT_REGISTRY[g]).find(Boolean);
  if (canonicalDef) {
    for (const g of group) {
      const gk = normalizeTraitKey(g);
      if (!TRAIT_BY_NORMALIZED_KEY.has(gk)) {
        TRAIT_BY_NORMALIZED_KEY.set(gk, canonicalDef);
      }
    }
  }
}

export function getV17Trait(name: string): V17TraitDef | undefined {
  if (!name) return undefined;

  const reg = globalModRegistry.getRegistry<V17TraitDef & { id: string }>('traits');
  if (reg.size() === 0) {
    // Hot fast path (zero regex / zero Object.values scan)
    const exact = TRAIT_REGISTRY[name];
    if (exact) return exact;
    return TRAIT_BY_NORMALIZED_KEY.get(normalizeTraitKey(name));
  }

  const trimmed = name.trim();
  const lower = normalizeTraitKey(trimmed);
  const directMod = reg.get(trimmed) || reg.get(lower);
  if (directMod) return directMod;
  const allModded = reg.getAll();
  const byNameOrId = allModded.find(
    (item) =>
      normalizeTraitKey(item.id) === lower ||
      (item.name && normalizeTraitKey(item.name) === lower)
  );
  if (byNameOrId) return byNameOrId;

  return TRAIT_REGISTRY[trimmed] || TRAIT_BY_NORMALIZED_KEY.get(lower);
}

export function collectAllCharacterTraits(char: Character | undefined): string[] {
  if (!char) return [];
  const combined = new Set<string>();
  (char.v17Traits || []).forEach((t) => { if (t) combined.add(t); });
  (char.personalityTraits || []).forEach((t) => { if (t) combined.add(t); });
  (char.congenitalTraits || []).forEach((t) => { if (t) combined.add(t); });
  (char.physicalHealthTraits || []).forEach((t) => { if (t) combined.add(t); });
  (char.commanderTraits || []).forEach((t) => { if (t) combined.add(t); });
  (char.lifestyleTraits || []).forEach((t) => { if (t) combined.add(t); });
  if (char.educationTrait) combined.add(char.educationTrait);
  if (char.statusTrait) combined.add(char.statusTrait);
  return Array.from(combined);
}

export function getAllV17Traits(): V17TraitDef[] {
  const reg = globalModRegistry.getRegistry<V17TraitDef & { id: string }>('traits');
  if (reg.size() > 0) {
    return reg.getAll();
  }
  return Object.values(TRAIT_REGISTRY);
}

/** Returns the original player-facing label for a trait ID/name while keeping save IDs immutable. */
export function getTraitDisplayName(name: string): string {
  const def = getV17Trait(name);
  if (def?.displayName) return def.displayName;
  return traitLabel(name);
}

export function getHookMultiplier(traits: string[], hook: V17SystemHook): number {
  let m = 1.0;
  for (const t of traits) {
    const def = getV17Trait(t);
    if (def && def.hooks) {
      // Cross-compatible: checks exact hook, or bridges HEALTH <-> MORTALITY_RISK
      const val = def.hooks[hook] ?? (
        hook === 'HEALTH' ? def.hooks.MORTALITY_RISK :
        hook === 'MORTALITY_RISK' ? def.hooks.HEALTH :
        undefined
      );
      if (val !== undefined) {
        m *= val;
      }
    }
  }
  return m;
}

export function computeV17StatModifier(traits: string[], stat: V17Stat): number {
  let mod = 0.0;
  for (const t of traits) {
    const def = getV17Trait(t);
    if (def && def.stats && def.stats[stat] !== undefined) {
      mod += def.stats[stat]!;
    }
  }
  return mod;
}

export function computeDispositionModifiers(traits: string[]): Required<V17DispositionMods> {
  let amb = 1.0;
  let loy = 1.0;
  let par = 1.0;
  let con = 1.0;

  for (const t of traits) {
    const def = getV17Trait(t);
    if (def) {
      amb *= def.disposition.amb_mult;
      loy *= def.disposition.loy_mult;
      par *= def.disposition.par_mult;
      con *= def.disposition.con_mult;
    }
  }

  return { amb_mult: amb, loy_mult: loy, par_mult: par, con_mult: con };
}

const AI_MIN_WEIGHT = 0.05;
const AI_MAX_WEIGHT = 5.00;

export function computeAIStrategyWeight(traits: string[], strategy: V17AIStrategy): number {
  let rawWeight = 1.0;
  for (const t of traits) {
    const def = getV17Trait(t);
    if (def?.aiWeights?.[strategy] !== undefined) {
      rawWeight *= def.aiWeights[strategy]!;
    }
  }
  return Math.min(AI_MAX_WEIGHT, Math.max(AI_MIN_WEIGHT, rawWeight));
}

export function getAIStrategyDistribution(traits: string[]): Record<V17AIStrategy, number> {
  const strategies: readonly V17AIStrategy[] = [
    'COURT_PROXIMITY',
    'SOVEREIGN_GRAVITAS',
    'FACTION_REBELLION',
    'ROMANCE_AND_DYNASTY'
  ];

  const weights = strategies.map(s => computeAIStrategyWeight(traits, s));
  const sum = weights.reduce((acc, val) => acc + val, 0);

  return {
    COURT_PROXIMITY: weights[0] / sum,
    SOVEREIGN_GRAVITAS: weights[1] / sum,
    FACTION_REBELLION: weights[2] / sum,
    ROMANCE_AND_DYNASTY: weights[3] / sum,
  };
}

/**
 * Checks whether `traitA` and `traitB` are incompatible (opposite, same mutual-exclusion group,
 * or mismatched aliases), symmetrically checking both definitions and the global conflict graph.
 */
export function areTraitsIncompatible(traitA: string, traitB: string): boolean {
  if (!traitA || !traitB) return false;
  if (areTraitAliases(traitA, traitB)) return false;

  const ka = normalizeTraitKey(traitA);
  const kb = normalizeTraitKey(traitB);

  // 1. Precomputed symmetric map
  const mapA = SYMMETRIC_CONFLICT_MAP.get(ka);
  if (mapA) {
    for (const opp of mapA) {
      if (areTraitAliases(opp, traitB) || normalizeTraitKey(opp) === kb) return true;
    }
  }
  const mapB = SYMMETRIC_CONFLICT_MAP.get(kb);
  if (mapB) {
    for (const opp of mapB) {
      if (areTraitAliases(opp, traitA) || normalizeTraitKey(opp) === ka) return true;
    }
  }

  // 2. Dynamic / modded trait definitions (symmetric check on def.opposites)
  const defA = getV17Trait(traitA);
  const defB = getV17Trait(traitB);
  if (defA?.opposites?.some((opp) => areTraitAliases(opp, traitB) || normalizeTraitKey(opp) === kb)) {
    return true;
  }
  if (defB?.opposites?.some((opp) => areTraitAliases(opp, traitA) || normalizeTraitKey(opp) === ka)) {
    return true;
  }

  // 3. Mutual-exclusion groups (e.g. Intellect tiers, Beauty tiers, Physique tiers, Education, Sight, Injury)
  const groupsA = EXCLUSION_GROUP_BY_KEY.get(ka);
  const groupsB = EXCLUSION_GROUP_BY_KEY.get(kb);
  if (groupsA && groupsB) {
    for (const ga of groupsA) {
      if (groupsB.includes(ga)) return true;
    }
  }

  return false;
}

/**
 * Evaluates whether `candidateTrait` can coexist with `existingTraits` (and optional `gender`).
 * Returns all conflicting traits and any traits that `candidateTrait.replaces` cleanly supersedes.
 */
export function evaluateTraitCompatibility(
  existingTraits: readonly string[],
  candidateTrait: string,
  gender?: 'male' | 'female' | string
): {
  compatible: boolean;
  alreadyOwned: boolean;
  conflicts: string[];
  replaces: string[];
  reason?: string;
} {
  if (!candidateTrait) {
    return { compatible: false, alreadyOwned: false, conflicts: [], replaces: [], reason: 'Empty trait name.' };
  }

  const candKey = normalizeTraitKey(candidateTrait);
  if (gender) {
    if (candKey === 'pregnant' && gender !== 'female') {
      return { compatible: false, alreadyOwned: false, conflicts: [], replaces: [], reason: 'Only female characters can have the Pregnant trait.' };
    }
    if ((candKey === 'seductress' || candKey === 'matriarch') && gender !== 'female') {
      return { compatible: false, alreadyOwned: false, conflicts: [], replaces: [], reason: `${candidateTrait} is a female-only trait.` };
    }
    if ((candKey === 'seducer' || candKey === 'patriarch') && gender !== 'male') {
      return { compatible: false, alreadyOwned: false, conflicts: [], replaces: [], reason: `${candidateTrait} is a male-only trait.` };
    }
  }

  const candDef = getV17Trait(candidateTrait);
  const replacesSet = new Set((candDef?.replaces || []).map(normalizeTraitKey));
  const candGroups = EXCLUSION_GROUP_BY_KEY.get(candKey) || [];
  const isEducation = candGroups.includes('education');

  let alreadyOwned = false;
  const conflicts: string[] = [];
  const replaces: string[] = [];

  for (const existing of existingTraits) {
    if (!existing) continue;
    if (areTraitAliases(existing, candidateTrait)) {
      alreadyOwned = true;
      continue;
    }
    const existKey = normalizeTraitKey(existing);
    if (replacesSet.has(existKey)) {
      replaces.push(existing);
      continue;
    }
    // Education upgrades / changes cleanly replace the previous education trait
    if (isEducation && (EXCLUSION_GROUP_BY_KEY.get(existKey) || []).includes('education')) {
      replaces.push(existing);
      continue;
    }
    if (areTraitsIncompatible(existing, candidateTrait)) {
      conflicts.push(existing);
    }
  }

  if (alreadyOwned) {
    return {
      compatible: false,
      alreadyOwned: true,
      conflicts,
      replaces,
      reason: `Character already has trait "${candidateTrait}".`,
    };
  }
  if (conflicts.length > 0) {
    return {
      compatible: false,
      alreadyOwned: false,
      conflicts,
      replaces,
      reason: `Incompatible with existing trait "${conflicts[0]}".`,
    };
  }

  return { compatible: true, alreadyOwned: false, conflicts: [], replaces };
}

export function isTraitCompatibleWith(
  existingTraits: readonly string[],
  candidateTrait: string,
  gender?: 'male' | 'female' | string
): boolean {
  const res = evaluateTraitCompatibility(existingTraits, candidateTrait, gender);
  return res.compatible;
}

export function filterCompatibleTraits(
  existingTraits: readonly string[],
  candidates: readonly string[],
  gender?: 'male' | 'female' | string
): string[] {
  return candidates.filter((c) => isTraitCompatibleWith(existingTraits, c, gender));
}

export function canAddTrait(
  currentTraits: string[],
  newTraitName: string,
  gender?: 'male' | 'female' | string
): {
  valid: boolean;
  conflict?: string;
  toRemove: string[];
} {
  const newDef = getV17Trait(newTraitName);
  if (!newDef) {
    return { valid: false, conflict: `Trait "${newTraitName}" does not exist.`, toRemove: [] };
  }

  const evalRes = evaluateTraitCompatibility(currentTraits, newTraitName, gender);
  if (!evalRes.compatible) {
    return {
      valid: false,
      conflict: evalRes.reason || `Cannot add trait "${newTraitName}".`,
      toRemove: [],
    };
  }

  return { valid: true, toRemove: evalRes.replaces };
}

/**
 * Safely adds a trait to a character bucket while enforcing mutual compatibility across all
 * trait categories (personality, congenital, health, commander, lifestyle, status, education, v17).
 * If `replaceConflicts` is true, conflicting/superseded traits are removed before adding.
 */
export function grantCharacterTrait(
  char: Character,
  trait: string,
  bucket: 'personalityTraits' | 'congenitalTraits' | 'physicalHealthTraits' | 'commanderTraits' | 'lifestyleTraits' | 'v17Traits',
  options?: { replaceConflicts?: boolean; sync?: boolean }
): { added: boolean; removed: string[]; reason?: string } {
  const existingAll = collectAllCharacterTraits(char);
  const evalRes = evaluateTraitCompatibility(existingAll, trait, char.gender);

  if (evalRes.alreadyOwned) {
    return { added: false, removed: [], reason: evalRes.reason };
  }

  if (!evalRes.compatible && !options?.replaceConflicts) {
    return { added: false, removed: [], reason: evalRes.reason };
  }

  const toRemoveList = [...evalRes.replaces, ...(options?.replaceConflicts ? evalRes.conflicts : [])];
  const removeKeys = new Set(toRemoveList.map(normalizeTraitKey));

  const purge = (arr?: string[]) =>
    (arr || []).filter((t) => !removeKeys.has(normalizeTraitKey(t)) && !toRemoveList.some((r) => areTraitAliases(r, t)));

  if (toRemoveList.length > 0) {
    char.personalityTraits = purge(char.personalityTraits);
    char.congenitalTraits = purge(char.congenitalTraits);
    char.physicalHealthTraits = purge(char.physicalHealthTraits);
    char.commanderTraits = purge(char.commanderTraits);
    char.lifestyleTraits = purge(char.lifestyleTraits);
    char.v17Traits = purge(char.v17Traits);
    if (char.statusTrait && (removeKeys.has(normalizeTraitKey(char.statusTrait)) || toRemoveList.some((r) => areTraitAliases(r, char.statusTrait!)))) {
      char.statusTrait = undefined;
    }
    if (char.stressCopingMechanism && (removeKeys.has(normalizeTraitKey(char.stressCopingMechanism)) || toRemoveList.some((r) => areTraitAliases(r, char.stressCopingMechanism!)))) {
      char.stressCopingMechanism = undefined;
    }
  }

  if (!char[bucket]) char[bucket] = [];
  if (!char[bucket]!.some((t) => areTraitAliases(t, trait))) {
    char[bucket]!.push(trait);
  }
  if (!char.v17Traits) char.v17Traits = [];
  if (!char.v17Traits.some((t) => areTraitAliases(t, trait))) {
    char.v17Traits.push(trait);
  }

  if (options?.sync !== false) {
    syncCharacterTraits(char);
  }

  return { added: true, removed: toRemoveList };
}

/**
 * Resolves any conflicting traits currently held on a character across all buckets.
 * Preserves priority order: congenital -> personality -> status -> education -> health -> lifestyle -> commander -> v17.
 */
export function sanitizeCharacterTraits(char: Character): void {
  const accepted: string[] = [];

  const filterBucket = (arr: string[] | undefined): string[] => {
    if (!arr || arr.length === 0) return [];
    const kept: string[] = [];
    for (const t of arr) {
      if (!t) continue;
      // Avoid duplicates inside same bucket
      if (kept.some((k) => areTraitAliases(k, t))) continue;
      // Avoid incompatible conflicts with higher-priority accepted traits
      if (accepted.some((acc) => areTraitsIncompatible(acc, t))) continue;
      // Enforce gender constraints
      const key = normalizeTraitKey(t);
      if (key === 'pregnant' && char.gender !== 'female') continue;
      if ((key === 'seductress' || key === 'matriarch') && char.gender && char.gender !== 'female') continue;
      if ((key === 'seducer' || key === 'patriarch') && char.gender && char.gender !== 'male') continue;
      kept.push(t);
      if (!accepted.some((acc) => areTraitAliases(acc, t))) {
        accepted.push(t);
      }
    }
    return kept;
  };

  char.congenitalTraits = filterBucket(char.congenitalTraits);
  char.personalityTraits = filterBucket(char.personalityTraits);

  if (char.statusTrait && accepted.some((acc) => areTraitsIncompatible(acc, char.statusTrait!))) {
    char.statusTrait = undefined;
  } else if (char.statusTrait) {
    accepted.push(char.statusTrait);
  }

  if (char.educationTrait && accepted.some((acc) => areTraitsIncompatible(acc, char.educationTrait!))) {
    // Keep educationTrait unless fundamentally impossible? No: e.g. Imbecile shouldn't have Mastermind Philosopher,
    // wait - better to keep character's assigned educationTrait as authoritative if valid, so don't erase education unexpectedly;
    // instead ensure later buckets respect it.
    accepted.push(char.educationTrait);
  } else if (char.educationTrait) {
    accepted.push(char.educationTrait);
  }

  char.physicalHealthTraits = filterBucket(char.physicalHealthTraits);
  char.lifestyleTraits = filterBucket(char.lifestyleTraits);
  char.commanderTraits = filterBucket(char.commanderTraits);

  if (char.stressCopingMechanism) {
    const copingConflict =
      (char.stressCopingMechanism === 'Isolation' && accepted.some((a) => areTraitsIncompatible(a, 'Reclusive'))) ||
      (char.stressCopingMechanism === 'Violent Outbursts' && accepted.some((a) => areTraitsIncompatible(a, 'Wrathful') || normalizeTraitKey(a) === 'compassionate' || normalizeTraitKey(a) === 'forgiving')) ||
      accepted.some((a) => areTraitsIncompatible(a, char.stressCopingMechanism!));
    if (copingConflict) {
      char.stressCopingMechanism = undefined;
    }
  }

  char.v17Traits = filterBucket(char.v17Traits);
}

export function syncCharacterTraits(char: Character): void {
  // 1. Sync pregnancy trait state cleanly before sanitizing
  if (char.monthsPregnant !== undefined && char.monthsPregnant >= 0 && char.gender === 'female') {
    if (!char.physicalHealthTraits) char.physicalHealthTraits = [];
    if (!char.physicalHealthTraits.includes('Pregnant')) {
      char.physicalHealthTraits.push('Pregnant');
    }
  }

  // 2. Enforce strict non-conflict invariants across all trait arrays
  sanitizeCharacterTraits(char);

  const combined = new Set<string>();

  // 3. Ingest all sanitized trait sources
  (char.personalityTraits || []).forEach((t) => combined.add(t));
  (char.congenitalTraits || []).forEach((t) => combined.add(t));
  (char.physicalHealthTraits || []).forEach((t) => combined.add(t));
  (char.commanderTraits || []).forEach((t) => combined.add(t));
  (char.lifestyleTraits || []).forEach((t) => combined.add(t));
  if (char.educationTrait) combined.add(char.educationTrait);
  if (char.statusTrait) combined.add(char.statusTrait);
  (char.v17Traits || []).forEach((t) => combined.add(t));

  // 4. Name-bridge differences between standard and grand strategy naming conventions
  if (combined.has('Pure-Blooded') || combined.has('Pure-Blood')) combined.add('Blessed_Blood');
  if (combined.has('Legitimated Bastard')) combined.add('Legitimized_Bastard');
  if (combined.has('Disinherited Bastard')) combined.add('Bastard');
  if (combined.has('Severely Injured')) combined.add('Wounded');
  if (combined.has('Brutally Maimed')) combined.add('Maimed');
  if (combined.has('Blind')) combined.add('Blinded');
  if (combined.has('Melancholic')) combined.add('Depressed');

  // 5. Assign the unified list back to v17Traits
  char.v17Traits = Array.from(combined);
}