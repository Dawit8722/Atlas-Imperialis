import {
  Burg,
  Character,
  CourtJurisdiction,
  CrimeRecord,
  DeathCategory,
  EvidenceStrength,
  ExecutionMethod,
  JudicialSentenceRecord,
  JudicialSentenceType,
  Realm,
  SocialTier,
  WorldState,
} from '../types/world';
import { buildWorldIndex, type WorldTickIndex } from '../utils/worldIndex';
import {
  CRIME_BY_ID,
  CRIME_CATALOG,
  createCrimeRecord,
  getCharacterSocialTier,
  getCrimeDefinition,
  resolveCrimeIsCapital,
  stepCrimeEmergence,
  type CrimeDefinition,
} from './crimeCatalog';
import { rollDiceCheck, type DiceOutcomeTier } from './diceEngine';
import { recordRealmBudgetExtra } from './economyEngine';
import { isCharacterRoyalLineage } from './fantasyTables';
import { maybeAwardEpithet, recordCharacterMemory } from './personalityEngine';
import { collectAllCharacterTraits } from './v17TraitDB';
import { autoEnfeoffExcessHoldings, recalculateFeudalDemesne } from './feudalEngine';
import { sanitizeHouseName } from './namingEngine';

// ============================================================================
// 1. EXTENSIVE MEDIEVAL CAUSE-OF-DEATH REGISTRY
// ============================================================================

export const OLD_AGE_DEATHS: readonly string[] = [
  'Frailty of Years',
  'Peaceful Passing in Sleep',
  'Failing Heart',
  'Apoplexy (Sudden Stroke)',
  'Winter Chill of Old Age',
  'Wasting Decline',
  'Senile Infirmity',
  'Exhaustion of the Spirit',
  'Quiet Twilight of Years',
  'Dropsy of the Aged',
  'Catarrh of the Chest',
  'Natural Causes & Advanced Age',
];

export const DISEASE_DEATHS: readonly string[] = [
  'Red Flux (Bloody Dysentery)',
  'Sweating Sickness',
  'Black Pox',
  'Consumption (White Plague)',
  'Camp Fever (Typhus)',
  'Spotted Fever',
  'Lung Rot (Pneumonia)',
  'Marsh Ague (Malaria)',
  'Grey Shakes (Palsy)',
  'Gangrenous Sepsis',
  'Crimson Cough (Whooping Plague)',
  'Dropsy (Edema)',
  'Bone-Break Fever',
  'Putrid Throat (Diphtheria)',
  "St. Anthony's Fire (Ergotism)",
  'Malignant Quinsy',
  'Leprous Wasting',
  'Black Death (Bubonic Pestilence)',
  'Summer Cholera',
  'Yellow Jaundice',
  'Brain Fever (Meningitis)',
  "Scrofula (King's Evil)",
  'Putrid Wound Fever',
  'Tertian Fever',
];

export const CHILDBED_DEATHS: readonly string[] = [
  'Childbed Fever',
  'Complications of Childbirth',
  'Puerperal Sepsis',
];

export const WAR_DEATHS: readonly string[] = [
  'Slain in Pitched Battle',
  'Pierced by Heavy Lance',
  "Felled by Archer's Volley",
  'Crushed in a Siege Breach',
  'Slain in Judicial Duel',
  'Border Ambush',
  'Trampled by Charging Horse',
  'Trebuchet & Siege Shrapnel',
  'Mortally Wounded in Skirmish',
  'Struck Down in Peasant Uprising',
  'Fell Defending the Banner',
  'Cleaved in Vanguard Melee',
];

export const ASSASSINATION_DEATHS: readonly string[] = [
  'Poisoned Chalice at Banquet',
  "Assassin's Dagger in the Dark",
  'Nightshade in the Evening Wine',
  'Strangled in the Bedchamber',
  'Venomous Needle at Court',
  'Betrayed by Sworn Bodyguard',
];

export const EXECUTION_METHODS: readonly ExecutionMethod[] = [
  'Beheading on the Block',
  'Hanged at the Gallows',
  'Broken on the Wheel',
  'Burned at the Stake',
  'Drawn & Quartered',
  'Cast from the Keep',
  'Strangled in the Dungeon',
  'Drowned in the River',
  'Starved in the Oubliette',
  'Impaled on the Ramparts',
];

export const ACCIDENT_DEATHS: readonly string[] = [
  'Hunting Boar Goring',
  'Thrown from Warhorse',
  'Fall from Citadel Battlements',
  'Drowned Crossing Swollen Ford',
  'Hearth-Fire Collapse',
  'Choked at Royal Banquet',
  'Frozen in Mountain Pass',
  'Crushed in Timber Collapse',
];

export const ALL_DEATH_CAUSES_BY_CATEGORY: Record<DeathCategory, readonly string[]> = {
  'Old Age & Natural Decline': OLD_AGE_DEATHS,
  'Disease & Illness': [...DISEASE_DEATHS, ...CHILDBED_DEATHS],
  'War & Violence': [...WAR_DEATHS, ...ASSASSINATION_DEATHS],
  Execution: EXECUTION_METHODS,
  'Accident & Misfortune': ACCIDENT_DEATHS,
};

export function inferDeathCategory(cause?: string): DeathCategory {
  if (!cause) return 'Old Age & Natural Decline';
  const lower = cause.toLowerCase();
  if (
    EXECUTION_METHODS.some((m) => m.toLowerCase() === lower) ||
    lower.includes('execut') ||
    lower.includes('behead') ||
    lower.includes('gallows') ||
    lower.includes('hanged') ||
    lower.includes('stake') ||
    lower.includes('wheel') ||
    lower.includes('quartered') ||
    lower.includes('oubliette') ||
    lower.includes('impaled')
  ) {
    return 'Execution';
  }
  if (
    lower.includes('battle') ||
    lower.includes('duel') ||
    lower.includes('lance') ||
    lower.includes('archer') ||
    lower.includes('siege') ||
    lower.includes('ambush') ||
    lower.includes('skirmish') ||
    lower.includes('war') ||
    lower.includes('assassin') ||
    lower.includes('poison') ||
    lower.includes('dagger') ||
    lower.includes('murder') ||
    lower.includes('slain') ||
    lower.includes('campaign') ||
    lower.includes('melee') ||
    lower.includes('betrayed')
  ) {
    return 'War & Violence';
  }
  if (
    lower.includes('boar') ||
    lower.includes('horse') ||
    lower.includes('fall ') ||
    lower.includes('drowned crossing') ||
    lower.includes('choked') ||
    lower.includes('frozen') ||
    lower.includes('collapse') ||
    lower.includes('accident') ||
    lower.includes('hunting')
  ) {
    return 'Accident & Misfortune';
  }
  if (
    lower.includes('fever') ||
    lower.includes('plague') ||
    lower.includes('pox') ||
    lower.includes('flux') ||
    lower.includes('consumption') ||
    lower.includes('cough') ||
    lower.includes('ague') ||
    lower.includes('sepsis') ||
    lower.includes('lepro') ||
    lower.includes('cholera') ||
    lower.includes('jaundice') ||
    lower.includes('quinsy') ||
    lower.includes('scrofula') ||
    lower.includes('lung rot') ||
    lower.includes('putrid') ||
    lower.includes('childbed') ||
    lower.includes('childbirth') ||
    lower.includes('sweating') ||
    lower.includes('palsy') ||
    lower.includes('sickness') ||
    lower.includes('illness') ||
    lower.includes('pestilence') ||
    lower.includes('ergotism')
  ) {
    return 'Disease & Illness';
  }
  return 'Old Age & Natural Decline';
}

export function pickContextualDeathCause(
  char: Character,
  context: 'natural' | 'disease' | 'war' | 'assassination' | 'execution' | 'accident',
  rng: () => number = Math.random,
  executionMethod?: ExecutionMethod
): { cause: string; category: DeathCategory } {
  const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(rng() * arr.length)] ?? arr[0];

  if (context === 'execution') {
    const method = executionMethod || pick(EXECUTION_METHODS);
    return { cause: `Royal Execution (${method})`, category: 'Execution' };
  }
  if (context === 'war') {
    return { cause: pick(WAR_DEATHS), category: 'War & Violence' };
  }
  if (context === 'assassination') {
    return { cause: pick(ASSASSINATION_DEATHS), category: 'War & Violence' };
  }
  if (context === 'accident') {
    return { cause: pick(ACCIDENT_DEATHS), category: 'Accident & Misfortune' };
  }
  if (context === 'disease') {
    const healthTraits = char.physicalHealthTraits || [];
    if (healthTraits.includes('Bubonic Plague')) {
      return { cause: 'Black Death (Bubonic Pestilence)', category: 'Disease & Illness' };
    }
    if (healthTraits.includes('Leprous')) {
      return { cause: 'Leprous Wasting', category: 'Disease & Illness' };
    }
    if (char.gender === 'female' && char.age >= 18 && char.age <= 42 && char.spouseId && rng() < 0.18) {
      return { cause: pick(CHILDBED_DEATHS), category: 'Disease & Illness' };
    }
    return { cause: pick(DISEASE_DEATHS), category: 'Disease & Illness' };
  }

  const healthTraits = char.physicalHealthTraits || [];
  if (healthTraits.includes('Bubonic Plague')) {
    return { cause: 'Black Death (Bubonic Pestilence)', category: 'Disease & Illness' };
  }
  if (healthTraits.includes('Leprous')) {
    return { cause: 'Leprous Wasting', category: 'Disease & Illness' };
  }
  if (healthTraits.includes('Severely Injured') && rng() < 0.55) {
    return { cause: 'Putrid Wound Fever', category: 'Disease & Illness' };
  }

  if (char.age < 52) {
    const roll = rng();
    if (char.gender === 'female' && char.age >= 18 && char.age <= 40 && char.spouseId && roll < 0.16) {
      return { cause: pick(CHILDBED_DEATHS), category: 'Disease & Illness' };
    }
    if (roll < 0.78) {
      return { cause: pick(DISEASE_DEATHS), category: 'Disease & Illness' };
    }
    return { cause: pick(ACCIDENT_DEATHS), category: 'Accident & Misfortune' };
  }

  if (char.age < 65) {
    return rng() < 0.52
      ? { cause: pick(DISEASE_DEATHS), category: 'Disease & Illness' }
      : { cause: pick(OLD_AGE_DEATHS), category: 'Old Age & Natural Decline' };
  }

  return rng() < 0.25
    ? { cause: pick(DISEASE_DEATHS), category: 'Disease & Illness' }
    : { cause: pick(OLD_AGE_DEATHS), category: 'Old Age & Natural Decline' };
}

// ============================================================================
// 2. FEUDAL JUDICIAL AUTHORITY, 5-COURT ROUTER & PRE-TRIAL ARREST
// ============================================================================

export function getFeudalTierRank(char: Character, world: WorldState): number {
  const isMonarch =
    char.id === world.monarchId ||
    char.role === 'Monarch' ||
    (world.realms || []).some((r) => r.rulerId === char.id);
  if (isMonarch) return char.titleTier === 'Emperor' ? 6 : 5;
  if (char.titleTier === 'Emperor') return 6;
  if (char.titleTier === 'King') return 5;
  if (
    char.titleTier === 'Duke' ||
    char.role === 'Vassal Duke' ||
    (world.counties || []).some((ct) => ct.rulerId === char.id && (ct.tier === 'Duchy' || ct.name.includes('Duchy')))
  ) {
    return 4;
  }
  if (
    char.titleTier === 'Count' ||
    char.role === 'Vassal Count' ||
    (world.counties || []).some((ct) => ct.rulerId === char.id && ct.tier !== 'Duchy')
  ) {
    return 3;
  }
  if (char.titleTier === 'Baron' || char.role === 'Vassal Baron') return 2;
  if (
    char.titleTier === 'Mayor' ||
    char.role === 'Lord Mayor' ||
    char.role === 'Portmaster' ||
    char.role === 'Merchant Guildmaster'
  ) {
    return 1;
  }
  return 0;
}

export function isSubjectWithinDucalDomain(duke: Character, subject: Character, world: WorldState): boolean {
  if (!duke.isAlive || !subject.isAlive || duke.id === subject.id) return false;
  if (duke.realmId !== subject.realmId) return false;

  if (subject.liegeId === duke.id || duke.vassalIds?.includes(subject.id)) return true;

  const ducalCounties = (world.counties || []).filter(
    (ct) => ct.rulerId === duke.id && ct.realmId === duke.realmId
  );
  const ducalCountyIds = new Set(ducalCounties.map((ct) => ct.id));

  for (const ct of world.counties || []) {
    if (ct.realmId !== duke.realmId) continue;
    const ctLord = world.characters.find((c) => c.id === ct.rulerId);
    if (ctLord?.liegeId === duke.id) {
      ducalCountyIds.add(ct.id);
    }
  }

  if (subject.countyId && ducalCountyIds.has(subject.countyId)) return true;

  if (subject.liegeId) {
    const liege = world.characters.find((c) => c.id === subject.liegeId);
    if (liege && (liege.liegeId === duke.id || (liege.countyId && ducalCountyIds.has(liege.countyId)))) {
      return true;
    }
  }

  const subjectBurg = (world.burgs || []).find((b) => b.ownerId === subject.id || b.id === subject.homeBurgId);
  if (subjectBurg && subjectBurg.countyId && ducalCountyIds.has(subjectBurg.countyId)) return true;

  return false;
}

export interface JudicialAuthorityEvaluation {
  canSentence: boolean;
  judgeTier: 'Monarch' | 'Duke' | 'Ecclesiastical' | 'Military' | 'Manorial' | 'None';
  courtType: CourtJurisdiction;
  allowedSentences: JudicialSentenceType[];
  canExecute: boolean;
  canBeAppealedToKing: boolean;
  reason: string;
}

export function routeCrimeToCourt(
  judge: Character,
  accused: Character,
  crimeIdOrLabel: string | undefined,
  world: WorldState
): CourtJurisdiction {
  const def = getCrimeDefinition(crimeIdOrLabel);
  const accusedTier = getCharacterSocialTier(accused, world);
  const judgeTierRank = getFeudalTierRank(judge, world);

  if (judge.role === 'Court Chaplain' || judge.role === 'High Inquisitor') {
    return 'Ecclesiastical';
  }
  if (def?.courtType === 'Ecclesiastical') {
    return 'Ecclesiastical';
  }
  if (judge.role === 'Marshal' || def?.courtType === 'Military') {
    return 'Military';
  }
  if (
    accusedTier === 'high_noble' ||
    def?.courtType === 'Royal' ||
    def?.id === 'high_treason' ||
    def?.id === 'aiding_treason' ||
    def?.id === 'plot_regicide'
  ) {
    return 'Royal';
  }
  if (accusedTier === 'commoner' && (judgeTierRank <= 2 || def?.courtType === 'Manorial' || !def)) {
    return 'Manorial';
  }
  if (judgeTierRank >= 5 && accusedTier !== 'commoner') {
    return 'Royal';
  }
  if (accusedTier === 'commoner' && def?.courtType === 'Manorial') {
    return 'Manorial';
  }
  return 'Ducal';
}

export function evaluateJudicialAuthority(
  judge: Character,
  subject: Character,
  world: WorldState,
  crimeIdOrLabel?: string
): JudicialAuthorityEvaluation {
  if (!judge.isAlive || !subject.isAlive || judge.id === subject.id) {
    return {
      canSentence: false,
      judgeTier: 'None',
      courtType: 'Royal',
      allowedSentences: [],
      canExecute: false,
      canBeAppealedToKing: false,
      reason: 'A noble cannot pass sentence upon themselves or the deceased.',
    };
  }
  if (judge.realmId !== subject.realmId) {
    return {
      canSentence: false,
      judgeTier: 'None',
      courtType: 'Royal',
      allowedSentences: [],
      canExecute: false,
      canBeAppealedToKing: false,
      reason: 'Foreign subjects require Sovereign Extradition before domestic trial.',
    };
  }

  const judgeRank = getFeudalTierRank(judge, world);
  const subjectRank = getFeudalTierRank(subject, world);
  const routedCourt = routeCrimeToCourt(judge, subject, crimeIdOrLabel, world);

  // MONARCH AUTHORITY (Rank 5+)
  if (judgeRank >= 5) {
    return {
      canSentence: true,
      judgeTier: 'Monarch',
      courtType: routedCourt,
      allowedSentences: [
        'Execution',
        'Imprisonment',
        'Penal Labor',
        'Penal Conscription',
        'Title Revocation',
        'Banishment',
        'Fine & Confiscation',
        'Wergild / Fine',
        'Demand Hostage',
        'House Arrest',
        'Monastic Confinement',
        'Public Penance',
        'Royal Pardon Sale',
      ],
      canExecute: true,
      canBeAppealedToKing: false,
      reason:
        routedCourt === 'Manorial'
          ? 'Royal Assize over Commoner Jurisdiction: abuse triggers Burg Unrest rather than Noble Tyranny.'
          : 'Sovereign Crown Justice: Supreme authority over all subjects, including capital execution.',
    };
  }

  // ECCLESIASTICAL BENCH
  if (judge.role === 'Court Chaplain' || judge.role === 'High Inquisitor') {
    return {
      canSentence: subjectRank < 5,
      judgeTier: 'Ecclesiastical',
      courtType: 'Ecclesiastical',
      allowedSentences:
        subjectRank < 5
          ? ['Public Penance', 'Monastic Confinement', 'Fine & Confiscation', 'Banishment', 'Execution']
          : [],
      canExecute: subjectRank <= 2,
      canBeAppealedToKing: subjectRank >= 3,
      reason:
        subjectRank < 5
          ? 'Ecclesiastical Tribunal: Tries heresy, witchcraft, simony, and sacrilege across social ranks.'
          : 'Reigning Monarchs cannot be tried in ordinary diocesan courts; requires Papal/Synod Interdict.',
    };
  }

  // MILITARY COURT MARTIAL
  if (judge.role === 'Marshal') {
    return {
      canSentence: subjectRank < 4,
      judgeTier: 'Military',
      courtType: 'Military',
      allowedSentences:
        subjectRank < 4
          ? ['Execution', 'Penal Conscription', 'Imprisonment', 'Fine & Confiscation', 'Stocks / Strip Title']
          : [],
      canExecute: subjectRank <= 2,
      canBeAppealedToKing: subjectRank >= 2,
      reason: 'Military Court Martial: Jurisdictions over desertion, mutiny, fortress surrender, and war atrocities.',
    };
  }

  // DUCAL AUTHORITY (Rank 4: Duke)
  if (judgeRank === 4) {
    if (subjectRank >= 3) {
      return {
        canSentence: false,
        judgeTier: 'Duke',
        courtType: 'Ducal',
        allowedSentences: [],
        canExecute: false,
        canBeAppealedToKing: false,
        reason: 'Counts, Dukes, and Royalty are immune to Ducal courts; only the Monarch may try peers of Count rank or higher.',
      };
    }
    if (!isSubjectWithinDucalDomain(judge, subject, world)) {
      return {
        canSentence: false,
        judgeTier: 'Duke',
        courtType: 'Ducal',
        allowedSentences: [],
        canExecute: false,
        canBeAppealedToKing: false,
        reason: 'This subject does not reside within the Duke’s feudal domain.',
      };
    }
    return {
      canSentence: true,
      judgeTier: 'Duke',
      courtType: routedCourt === 'Manorial' ? 'Manorial' : 'Ducal',
      allowedSentences: [
        'Imprisonment',
        'Penal Labor',
        'Fine & Confiscation',
        'Wergild / Fine',
        'Banishment',
        'House Arrest',
        'Monastic Confinement',
        'Stocks / Strip Title',
      ],
      canExecute: false,
      canBeAppealedToKing: true,
      reason: 'Ducal High Justice (Below Count): Non-lethal sentences only; subject retains Right of Appeal to the King.',
    };
  }

  // MANORIAL / CIVIC BENCH (Baron / Mayor)
  if (judgeRank >= 1 && getCharacterSocialTier(subject, world) === 'commoner') {
    return {
      canSentence: true,
      judgeTier: 'Manorial',
      courtType: 'Manorial',
      allowedSentences: ['Penal Labor', 'Wergild / Fine', 'Stocks / Strip Title', 'Imprisonment', 'Banishment'],
      canExecute: false,
      canBeAppealedToKing: false,
      reason: 'Manorial & Civic Bench: Commoner offenses (0 Monarch Tyranny; abuse sparks Burg Unrest).',
    };
  }

  return {
    canSentence: false,
    judgeTier: 'None',
    courtType: 'Royal',
    allowedSentences: [],
    canExecute: false,
    canBeAppealedToKing: false,
    reason: 'Only Sovereign Monarchs, territorial Dukes, High Prelates, Marshals, and Manorial magistrates hold court authority.',
  };
}

export function getJudicialAuthoritiesForSubject(
  subject: Character,
  world: WorldState,
  crimeIdOrLabel?: string
): Array<{ judge: Character; auth: JudicialAuthorityEvaluation }> {
  const results: Array<{ judge: Character; auth: JudicialAuthorityEvaluation }> = [];
  if (!subject.isAlive) return results;

  const realm = (world.realms || []).find((r) => r.id === subject.realmId);
  const monarch = world.characters.find((c) => c.id === realm?.rulerId && c.isAlive);
  if (monarch && monarch.id !== subject.id) {
    const auth = evaluateJudicialAuthority(monarch, subject, world, crimeIdOrLabel);
    if (auth.canSentence) results.push({ judge: monarch, auth });
  }

  const chaplain = world.characters.find(
    (c) =>
      c.isAlive &&
      c.id !== subject.id &&
      c.realmId === subject.realmId &&
      (c.role === 'High Inquisitor' || c.role === 'Court Chaplain')
  );
  if (chaplain) {
    const auth = evaluateJudicialAuthority(chaplain, subject, world, crimeIdOrLabel);
    if (auth.canSentence) results.push({ judge: chaplain, auth });
  }

  const marshal = world.characters.find(
    (c) => c.isAlive && c.id !== subject.id && c.realmId === subject.realmId && c.role === 'Marshal'
  );
  if (marshal) {
    const auth = evaluateJudicialAuthority(marshal, subject, world, crimeIdOrLabel);
    if (auth.canSentence) results.push({ judge: marshal, auth });
  }

  const dukes = world.characters.filter(
    (c) =>
      c.isAlive &&
      c.id !== subject.id &&
      c.realmId === subject.realmId &&
      getFeudalTierRank(c, world) === 4
  );
  for (const duke of dukes) {
    const auth = evaluateJudicialAuthority(duke, subject, world, crimeIdOrLabel);
    if (auth.canSentence) {
      results.push({ judge: duke, auth });
      break;
    }
  }

  // Manorial / Civic Bench (Baron / Mayor / Count holding the subject's home burg) for Commoners
  if (getCharacterSocialTier(subject, world) === 'commoner') {
    const homeBurg = (world.burgs || []).find((b) => b.id === subject.homeBurgId);
    const manorialIds = new Set<string>();
    if (subject.liegeId) manorialIds.add(subject.liegeId);
    if (homeBurg?.ownerId) manorialIds.add(homeBurg.ownerId);
    for (const c of world.characters) {
      if (!c.isAlive || c.id === subject.id || c.realmId !== subject.realmId) continue;
      const r = getFeudalTierRank(c, world);
      if ((r >= 1 && r <= 3) && (manorialIds.has(c.id) || c.countyId === subject.countyId)) {
        if (results.some((res) => res.judge.id === c.id)) continue;
        const auth = evaluateJudicialAuthority(c, subject, world, crimeIdOrLabel);
        if (auth.canSentence) {
          results.push({ judge: c, auth });
          break;
        }
      }
    }
  }

  return results;
}

export const SENTENCING_CRIMES: readonly string[] = [
  ...CRIME_CATALOG.map((c) => c.label),
];

export interface ArrestAttemptResult {
  arrested: boolean;
  outcome:
    | 'submitted'
    | 'monarch_immunity'
    | 'diplomatic_incident'
    | 'sanctuary_monastic_exile'
    | 'sanctuary_stormed'
    | 'fled_exile'
    | 'civil_war';
  sanctuaryStormed?: boolean;
  summary: string;
}

/**
 * Pre-Trial Arrest, Immunity & Sanctuary (Prompt 2):
 * - Reigning Monarchs cannot be tried by lower courts; crimes route to Excommunication/Interdict, Deposition Faction, or Regicide Plot.
 * - Foreign subjects without Extradition trigger -40 Relations + Casus Belli.
 * - Powerful nobles (35%+ power) can Submit, Flee into Exile/Sanctuary, or Refuse Summons & spark Civil War!
 */
export function attemptArrest(params: {
  judge: Character;
  accused: Character;
  crimeIdOrLabel?: string;
  gravity?: number;
  world: WorldState;
  extraditionGranted?: boolean;
  forceForeignArrest?: boolean;
  sanctuaryChoice?: 'respect' | 'storm' | 'auto';
  idx?: WorldTickIndex;
}): ArrestAttemptResult {
  const {
    judge,
    accused,
    crimeIdOrLabel,
    gravity = 5,
    world,
    extraditionGranted = false,
    forceForeignArrest = false,
    sanctuaryChoice = 'auto',
    idx,
  } = params;

  const charById = idx?.charById || new Map((world.characters || []).map((c) => [c.id, c]));
  const accusedRealm = (world.realms || []).find((r) => r.id === accused.realmId);
  const judgeRealm = (world.realms || []).find((r) => r.id === judge.realmId);
  const crimeLabel = getCrimeDefinition(crimeIdOrLabel)?.label || crimeIdOrLabel || 'High Crime';

  if (!world.history) world.history = [];

  // 1. Foreign Subject Extradition Check (with 5-year diplomatic cooldown to prevent quarterly spam)
  if (judgeRealm && accusedRealm && judgeRealm.id !== accusedRealm.id && !extraditionGranted) {
    if (!accused.extraditionDemandedFromRealms) accused.extraditionDemandedFromRealms = {};
    const lastDemandYear = accused.extraditionDemandedFromRealms[judgeRealm.id];
    const onCooldown = lastDemandYear !== undefined && world.currentYear - lastDemandYear < 5;

    let summary = `Extradition pending for foreign subject ${accused.name} of ${accusedRealm.name}.`;
    if (!onCooldown) {
      accused.extraditionDemandedFromRealms[judgeRealm.id] = world.currentYear;
      if (!judgeRealm.diplomaticRelations) judgeRealm.diplomaticRelations = {};
      if (!accusedRealm.diplomaticRelations) accusedRealm.diplomaticRelations = {};
      judgeRealm.diplomaticRelations[accusedRealm.id] = Math.max(
        -100,
        (judgeRealm.diplomaticRelations[accusedRealm.id] ?? 0) - 40
      );
      accusedRealm.diplomaticRelations[judgeRealm.id] = Math.max(
        -100,
        (accusedRealm.diplomaticRelations[judgeRealm.id] ?? 0) - 40
      );
      if (!accusedRealm.enemyRealmIds) accusedRealm.enemyRealmIds = [];
      if (!accusedRealm.enemyRealmIds.includes(judgeRealm.id)) {
        accusedRealm.enemyRealmIds.push(judgeRealm.id);
      }

      summary = `DIPLOMATIC INCIDENT: ${judge.name} moved to seize foreign subject ${accused.name} of ${accusedRealm.name} without Sovereign Extradition (-40 Relations & Casus Belli)!`;
      world.history.unshift({
        id: `hist_extrad_${world.currentYear}_${Math.random().toString(36).slice(2, 7)}`,
        year: world.currentYear,
        title: `Extradition Crisis: ${accused.name}`,
        category: 'Diplomacy',
        description: summary,
        primaryActorId: judge.id,
        secondaryActorId: accused.id,
        realmId: judgeRealm.id,
      });
    }
    if (!forceForeignArrest) {
      return { arrested: false, outcome: 'diplomatic_incident', summary };
    }
  }

  // 2. Reigning Monarch Immunity (domestic lower courts / prelates cannot try Sovereign)
  const isAccusedMonarch =
    accused.role === 'Monarch' || (accusedRealm && accusedRealm.rulerId === accused.id);
  if (isAccusedMonarch && accused.id !== judge.id) {
    const isReligiousCrime = ['heresy', 'heresy_apostasy', 'witchcraft', 'blasphemy', 'sacrilege', 'violating_sanctuary'].includes(
      getCrimeDefinition(crimeIdOrLabel)?.id || ''
    );
    if (isReligiousCrime || judge.role === 'Court Chaplain' || judge.role === 'High Inquisitor') {
      accused.isExcommunicated = true;
      if (accusedRealm) {
        accusedRealm.interdictUntilYear = Math.max(accusedRealm.interdictUntilYear || 0, world.currentYear + 3);
      }
      const est = accusedRealm ? world.estatesByRealm?.[accusedRealm.id] : undefined;
      if (est) {
        est.estates.Clergy.loyalty = Math.max(0, est.estates.Clergy.loyalty - 25);
      }
      const summary = `ECCLESIASTICAL INTERDICT: Reigning Monarch ${accused.name} cannot be tried in lower courts; ${judge.name} proclaimed Excommunication and a 3-year Interdict over ${accusedRealm?.name || 'the Crown'} for ${crimeLabel}!`;
      world.history.unshift({
        id: `hist_interdict_${world.currentYear}_${Math.random().toString(36).slice(2, 7)}`,
        year: world.currentYear,
        title: `Papal Interdict & Excommunication: ${accused.name}`,
        category: 'Religious Schism',
        description: summary,
        primaryActorId: judge.id,
        secondaryActorId: accused.id,
        realmId: accused.realmId,
      });
      return { arrested: false, outcome: 'monarch_immunity', summary };
    }

    // Escalate Vassal Deposition Faction or Regicide Plot for severe Monarch crimes
    if (!world.factions) world.factions = [];
    let depFaction = world.factions.find((f) => f.name.includes('Depose') || f.leaderId === judge.id);
    if (!depFaction) {
      depFaction = {
        id: `fac_depose_${world.currentYear}_${Math.random().toString(36).slice(2, 6)}`,
        leaderId: judge.id,
        name: `League to Depose ${accused.name}`,
        members: [judge.id],
        ultimatumIssued: gravity >= 8,
      };
      world.factions.push(depFaction);
    } else if (!depFaction.members.includes(judge.id)) {
      depFaction.members.push(judge.id);
    }

    let regicideNote = '';
    if (gravity >= 8) {
      const conspirator = (world.characters || []).find((c) => {
        if (!c.isAlive || c.id === accused.id || c.realmId !== accused.realmId || c.activeScheme) return false;
        const ts = collectAllCharacterTraits(c);
        return (
          getFeudalTierRank(c, world) >= 3 &&
          (ts.includes('Deceitful') || ts.includes('Ambitious') || ts.includes('Vengeful') || ts.includes('Sadistic'))
        );
      });
      if (conspirator) {
        conspirator.activeScheme = {
          type: 'Plot of Regicide',
          targetId: accused.id,
          targetName: accused.name,
          motive: `Vengeance over exposed Crown ${crimeLabel}`,
          progress: 25,
        };
        regicideNote = ` Secretly, ${conspirator.name} opened a Plot of Regicide!`;
      }
    }

    const summary = `SOVEREIGN IMMUNITY: Lower courts cannot indict Sovereign ${accused.name} for ${crimeLabel}; magnates rallied behind ${judge.name} in a Deposition Faction!${regicideNote}`;
    world.history.unshift({
      id: `hist_monarch_imm_${world.currentYear}_${Math.random().toString(36).slice(2, 7)}`,
      year: world.currentYear,
      title: `Crown Scandal & Deposition League: ${accused.name}`,
      category: 'Justice & Trials',
      description: summary,
      primaryActorId: judge.id,
      secondaryActorId: accused.id,
      realmId: accused.realmId,
    });
    return { arrested: false, outcome: 'monarch_immunity', summary };
  }

  // Already imprisoned submits immediately
  if (accused.isImprisoned) {
    return {
      arrested: true,
      outcome: 'submitted',
      summary: `${accused.name} was brought in chains from the keep dungeon to stand trial.`,
    };
  }

  const accusedTierRank = getFeudalTierRank(accused, world);
  const accusedTraits = collectAllCharacterTraits(accused);
  const judgeTraits = collectAllCharacterTraits(judge);
  const isResisterTrait =
    accusedTraits.includes('Brave') ||
    accusedTraits.includes('Ambitious') ||
    accusedTraits.includes('Wrathful') ||
    accusedTraits.includes('Stubborn') ||
    accusedTraits.includes('Arrogant');
  const isCravenTrait = accusedTraits.includes('Craven') || accusedTraits.includes('Deceitful');

  // 3. Resisting Arrest (Baron+): Civil War if >= 35% power
  if (accusedTierRank >= 2 && accused.realmId === judge.realmId) {
    const accusedPower = Math.max(50, (accused.menAtArms || 0) + (accused.heldHoldingIds?.length || 1) * 110);
    const crownPower = Math.max(220, (judge.menAtArms || 140) + 280);
    const powerRatio = accusedPower / crownPower;

    if (powerRatio >= 0.35 && (isResisterTrait || gravity >= 7) && !accusedTraits.includes('Content')) {
      if (!world.factions) world.factions = [];
      let fac = world.factions.find((f) => f.leaderId === accused.id);
      if (!fac) {
        fac = {
          id: `fac_revolt_${accused.id}_${world.currentYear}`,
          leaderId: accused.id,
          name: `Defiance of ${accused.name}`,
          members: [accused.id],
          ultimatumIssued: true,
        };
        world.factions.push(fac);
      } else {
        fac.ultimatumIssued = true;
      }
      if (!world.playerRealmId || accused.realmId === world.playerRealmId || accused.realmId === world.realms?.[0]?.id) {
        world.realmState = 'Civil War';
      }
      if (!accused.opinions) accused.opinions = {};
      accused.opinions[judge.id] = -100;
      const summary = `ARMED DEFIANCE: Powerful lord ${accused.name} (${Math.round(powerRatio * 100)}% Crown strength) refused royal summons for ${crimeLabel} and raised rebellion banners!`;
      world.history.unshift({
        id: `hist_resist_${world.currentYear}_${Math.random().toString(36).slice(2, 7)}`,
        year: world.currentYear,
        title: `Summons Refused: ${accused.name} Rebels`,
        category: 'Justice & Trials',
        description: summary,
        primaryActorId: accused.id,
        secondaryActorId: judge.id,
        realmId: accused.realmId,
      });
      return { arrested: false, outcome: 'civil_war', summary };
    }

    // Flight into Exile / Cathedral Sanctuary on severe charges
    if (gravity >= 6 && (isCravenTrait || (accused.baseIntrigue || 8) >= 12) && Math.random() < 0.25) {
      return resolveSanctuaryOrExile({
        judge,
        accused,
        crimeLabel,
        world,
        sanctuaryChoice,
        judgeTraits,
        charById,
      });
    }
  } else if (gravity >= 6 && Math.random() < 0.14) {
    return resolveSanctuaryOrExile({
      judge,
      accused,
      crimeLabel,
      world,
      sanctuaryChoice,
      judgeTraits,
      charById,
    });
  }

  return {
    arrested: true,
    outcome: 'submitted',
    summary: `${accused.name} submitted to royal bailiffs to answer charges of ${crimeLabel}.`,
  };
}

function resolveSanctuaryOrExile(params: {
  judge: Character;
  accused: Character;
  crimeLabel: string;
  world: WorldState;
  sanctuaryChoice: 'respect' | 'storm' | 'auto';
  judgeTraits: string[];
  charById: Map<string, Character>;
}): ArrestAttemptResult {
  const { judge, accused, crimeLabel, world, sanctuaryChoice, judgeTraits } = params;
  const boltsToSanctuary = Math.random() < 0.6;

  if (!boltsToSanctuary) {
    accused.isBanished = true;
    if (getCharacterSocialTier(accused, world) === 'high_noble') {
      accused.role = 'Exiled Claimant';
    }
    const traits = accused.v17Traits || [];
    if (!traits.includes('Exiled')) traits.push('Exiled');
    accused.v17Traits = traits;
    const summary = `${accused.name} slipped past city watchmen and fled into foreign exile before answering for ${crimeLabel}.`;
    world.history.unshift({
      id: `hist_flee_${world.currentYear}_${Math.random().toString(36).slice(2, 7)}`,
      year: world.currentYear,
      title: `Fugitive Flight: ${accused.name}`,
      category: 'Justice & Trials',
      description: summary,
      primaryActorId: accused.id,
      secondaryActorId: judge.id,
      realmId: accused.realmId,
    });
    return { arrested: false, outcome: 'fled_exile', summary };
  }

  const effectiveChoice: 'respect' | 'storm' =
    sanctuaryChoice === 'respect' || sanctuaryChoice === 'storm'
      ? sanctuaryChoice
      : judgeTraits.includes('Zealous') || judgeTraits.includes('Just') || judgeTraits.includes('Compassionate')
      ? 'respect'
      : 'storm';

  const est = world.estatesByRealm?.[judge.realmId];
  if (effectiveChoice === 'respect') {
    if (est) {
      est.estates.Clergy.loyalty = Math.min(100, est.estates.Clergy.loyalty + 10);
    }
    accused.isMonk = true;
    accused.isBanished = true;
    if (accused.courtPosition) accused.courtPosition.orbit = 'NONE';
    const summary = `RIGHT OF SANCTUARY RESPECTED: ${accused.name} bolted to the high altar and took forced monastic exile; Clergy commended ${judge.name} (+10 Clergy Loyalty).`;
    world.history.unshift({
      id: `hist_sanct_resp_${world.currentYear}_${Math.random().toString(36).slice(2, 7)}`,
      year: world.currentYear,
      title: `Sanctuary Granted: ${accused.name}`,
      category: 'Justice & Trials',
      description: summary,
      primaryActorId: judge.id,
      secondaryActorId: accused.id,
      realmId: accused.realmId,
    });
    return { arrested: false, outcome: 'sanctuary_monastic_exile', summary };
  }

  // Storm the Altar!
  if (est) {
    est.estates.Clergy.loyalty = Math.max(0, est.estates.Clergy.loyalty - 20);
  }
  for (const ch of world.characters || []) {
    if (
      ch.isAlive &&
      ch.realmId === judge.realmId &&
      (ch.role === 'Court Chaplain' || ch.role === 'High Inquisitor' || ch.isMonk)
    ) {
      if (!ch.opinions) ch.opinions = {};
      ch.opinions[judge.id] = Math.max(-100, (ch.opinions[judge.id] ?? 0) - 35);
    }
  }
  if (!judge.judicialStigmas) judge.judicialStigmas = [];
  if (!judge.judicialStigmas.includes('Violating Sanctuary')) {
    judge.judicialStigmas.push('Violating Sanctuary');
  }
  const sanctDef = CRIME_BY_ID.get('violating_sanctuary');
  if (sanctDef) {
    if (!judge.crimes) judge.crimes = [];
    judge.crimes.push(
      createCrimeRecord({
        def: sanctDef,
        accused: judge,
        evidenceStrength: 'Proven',
        world,
        victim: accused,
        courtOverride: 'Ecclesiastical',
      })
    );
  }
  const summary = `SANCTUARY VIOLATED: Bailiffs of ${judge.name} stormed the cathedral altar to drag out ${accused.name} (-35 Clergy Opinion, Stigma: Violating Sanctuary).`;
  world.history.unshift({
    id: `hist_sanct_storm_${world.currentYear}_${Math.random().toString(36).slice(2, 7)}`,
    year: world.currentYear,
    title: `Altar Stormed: ${judge.name} Breaks Sanctuary`,
    category: 'Religious Schism',
    description: summary,
    primaryActorId: judge.id,
    secondaryActorId: accused.id,
    realmId: judge.realmId,
  });
  return { arrested: true, outcome: 'sanctuary_stormed', sanctuaryStormed: true, summary };
}

// ============================================================================
// 3. DUAL LEGALITY AUDIT (0 TYRANNY VS TYRANNY / BURG UNREST)
// ============================================================================

export interface LegalityAuditResult {
  verdict: 'Lawful' | 'Tyrannical' | 'Civic Abuse';
  tyrannyDelta: number;
  unrestDelta: number;
  legalityMultiplier: number; // 0.50x (lawful severe) to 1.15x (tyrannical)
  reason: string;
}

export function evaluateExecutionLegality(params: {
  judge: Character;
  accused: Character;
  crimeRecord?: CrimeRecord;
  crimeDef?: CrimeDefinition;
  evidenceStrength?: EvidenceStrength;
  sentence: JudicialSentenceType;
  courtType: CourtJurisdiction;
  trialOutcomeTier?: DiceOutcomeTier;
  failedOrdealOrCombat?: boolean;
  wasBribed?: boolean;
  world: WorldState;
}): LegalityAuditResult {
  const {
    judge,
    accused,
    crimeRecord,
    crimeDef,
    evidenceStrength: overrideEv,
    sentence,
    courtType,
    trialOutcomeTier,
    failedOrdealOrCombat = false,
    wasBribed = false,
    world,
  } = params;

  const evidence: EvidenceStrength =
    overrideEv || crimeRecord?.evidenceStrength || (crimeDef ? 'Circumstantial' : 'Rumored');
  const accusedTier = getCharacterSocialTier(accused, world);
  const isNobleAccused = accusedTier === 'high_noble' || accusedTier === 'gentry';
  const isCommonerAccused = accusedTier === 'commoner';
  const repeatCount = accused.crimes?.length || 0;
  const gravity = crimeRecord?.gravity ?? crimeDef?.gravity ?? 4;
  const isCapital =
    crimeRecord?.isCapital ??
    (crimeDef ? resolveCrimeIsCapital(crimeDef, accused, courtType, world) : false);
  const burg =
    (world.burgs || []).find((b) => b.id === (crimeRecord?.burgId || accused.homeBurgId || accused.heldHoldingIds?.[0])) ||
    (world.burgs || []).find((b) => b.stateId === accused.realmId && b.isCapital);

  // Check letting a murderous / severe lord off with trivial fine/pardon/bribe
  if (
    isNobleAccused &&
    (sentence === 'Acquittal' || sentence === 'Royal Pardon Sale' || sentence === 'Wergild / Fine' || wasBribed) &&
    gravity >= 8 &&
    evidence === 'Proven'
  ) {
    return {
      verdict: 'Civic Abuse',
      tyrannyDelta: 0,
      unrestDelta: 18,
      legalityMultiplier: 1.0,
      reason: `Civic Outrage (+18 Burg Unrest): Letting a proven high-born offender (${crimeDef?.label || 'Murder'}) walk away for gold.`,
    };
  }

  // Non-lethal sentences
  if (sentence !== 'Execution') {
    if (!crimeRecord && !crimeDef) {
      if (isNobleAccused && (sentence === 'Imprisonment' || sentence === 'Title Revocation' || sentence === 'Banishment')) {
        return {
          verdict: 'Tyrannical',
          tyrannyDelta: 15,
          unrestDelta: 0,
          legalityMultiplier: 1.1,
          reason: `Unindicted Noble Punishment (+15 Tyranny): No verified crime recorded against ${accused.name}.`,
        };
      }
      if (isCommonerAccused && sentence === 'Banishment') {
        return {
          verdict: 'Civic Abuse',
          tyrannyDelta: 0,
          unrestDelta: 10,
          legalityMultiplier: 1.0,
          reason: `Manorial Abuse (+10 Burg Unrest): Arbitrary punishment without charge.`,
        };
      }
    }

    if (
      isCommonerAccused &&
      (crimeDef?.id === 'bread_grain_theft' || crimeDef?.id === 'peasant_tax_evasion') &&
      (burg?.foodSecurity === 'FAMINE' || burg?.foodSecurity === 'RATIONED') &&
      (sentence === 'Imprisonment' || sentence === 'Banishment' || sentence === 'Penal Labor')
    ) {
      return {
        verdict: 'Civic Abuse',
        tyrannyDelta: 0,
        unrestDelta: 12,
        legalityMultiplier: 0.9,
        reason: `Famine Harshness (+12 Burg Unrest): Harsh sentence on starving smallfolk for ${crimeDef?.label}.`,
      };
    }

    return {
      verdict: 'Lawful',
      tyrannyDelta: 0,
      unrestDelta: 0,
      legalityMultiplier: 0.65,
      reason: `Lawful ${courtType} Sentence (0 Tyranny · 0 Unrest).`,
    };
  }

  // Execution Legality Checks
  // 1. Executing after Acquittal
  if (trialOutcomeTier === 'critical_success' || trialOutcomeTier === 'success') {
    return {
      verdict: isNobleAccused ? 'Tyrannical' : 'Civic Abuse',
      tyrannyDelta: isNobleAccused ? 35 : 0,
      unrestDelta: isNobleAccused ? 12 : 25,
      legalityMultiplier: 1.15,
      reason: `Execution After Acquittal (+${isNobleAccused ? '35 Tyranny' : '25 Burg Unrest'}): Defied court verdict.`,
    };
  }

  // 2. Unindicted Execution
  if (!crimeRecord && !crimeDef) {
    return {
      verdict: isNobleAccused ? 'Tyrannical' : 'Civic Abuse',
      tyrannyDelta: isNobleAccused ? 30 : 0,
      unrestDelta: isNobleAccused ? 8 : 22,
      legalityMultiplier: 1.15,
      reason: `Unindicted Execution (+${isNobleAccused ? '30 Tyranny' : '22 Burg Unrest'}): No legal charge filed.`,
    };
  }

  // 3. Hanging starving commoners for Bread Theft / minor subsistence theft
  if (
    isCommonerAccused &&
    (crimeDef?.id === 'bread_grain_theft' || crimeDef?.id === 'unlicensed_peddling') &&
    !failedOrdealOrCombat &&
    repeatCount < 3
  ) {
    return {
      verdict: 'Civic Abuse',
      tyrannyDelta: 0,
      unrestDelta: 22,
      legalityMultiplier: 1.05,
      reason: `Gallows Outrage (+22 Burg Unrest · 0 Crown Tyranny): Executed starving commoner for ${crimeDef.label}.`,
    };
  }

  // 4. Executing on Rumored / Fabricated suspicion (unless failed ordeal/combat)
  if ((evidence === 'Rumored' || evidence === 'Fabricated') && !failedOrdealOrCombat) {
    return {
      verdict: isNobleAccused ? 'Tyrannical' : 'Civic Abuse',
      tyrannyDelta: isNobleAccused ? 10 : 0,
      unrestDelta: isNobleAccused ? 4 : 18,
      legalityMultiplier: 1.05,
      reason: `Unverified Evidence (+${isNobleAccused ? '10 Tyranny' : '18 Burg Unrest'}): Executed on ${evidence} evidence.`,
    };
  }

  // 5. Lawful 0-Tyranny executions
  const isFailureRoll = trialOutcomeTier === 'failure' || trialOutcomeTier === 'critical_failure';
  const isCourtFailureCapitalList =
    crimeDef?.id === 'grain_hoarding' ||
    crimeDef?.id === 'arson' ||
    crimeDef?.id === 'war_atrocities' ||
    crimeDef?.id === 'highway_robbery';
  const isEcclesiasticalCapital =
    courtType === 'Ecclesiastical' && (crimeDef?.id === 'heresy' || crimeDef?.id === 'witchcraft');

  const isJustified =
    failedOrdealOrCombat ||
    repeatCount >= 3 ||
    ((evidence === 'Proven' || evidence === 'Circumstantial') && isCapital) ||
    (isFailureRoll && isCourtFailureCapitalList) ||
    isEcclesiasticalCapital;

  if (isJustified) {
    return {
      verdict: 'Lawful',
      tyrannyDelta: 0,
      unrestDelta: 0,
      legalityMultiplier: 0.55,
      reason: failedOrdealOrCombat
        ? 'Lawful Execution (0 Tyranny): Condemned by failed Trial by Combat / Ordeal.'
        : repeatCount >= 3
        ? 'Lawful Execution (0 Tyranny): Habitual 3+ repeat offender.'
        : `Lawful Capital Sentence (0 Tyranny): ${evidence} ${crimeDef?.label || 'Capital Crime'}.`,
    };
  }

  // Non-capital minor crime executed harshly
  if (courtType === 'Manorial' || isCommonerAccused) {
    return {
      verdict: 'Civic Abuse',
      tyrannyDelta: 0,
      unrestDelta: 18,
      legalityMultiplier: 1.0,
      reason: `Excessive Manorial Execution (+18 Burg Unrest · 0 Tyranny): Disproportionate death sentence for non-capital ${crimeDef?.label || 'offense'}.`,
    };
  }

  return {
    verdict: 'Tyrannical',
    tyrannyDelta: 15,
    unrestDelta: 6,
    legalityMultiplier: 1.12,
    reason: `Disproportionate Noble Execution (+15 Tyranny): Non-capital offense (${crimeDef?.label || 'misdemeanor'}).`,
  };
}

// ============================================================================
// 4. KINSLAYING-SAFE RELATIONSHIP RIPPLES & 6 CONSEQUENCE LAYERS
// ============================================================================

export function applyJudgementRelationshipRipples(params: {
  judge: Character;
  accused: Character;
  sentence: JudicialSentenceType;
  legality: LegalityAuditResult;
  crimeRecord?: CrimeRecord;
  crimeDef?: CrimeDefinition;
  wasBribed?: boolean;
  world: WorldState;
  idx?: WorldTickIndex;
}): void {
  const { judge, accused, sentence, legality, crimeRecord, crimeDef, wasBribed = false, world, idx } = params;
  const charById = idx?.charById || new Map((world.characters || []).map((c) => [c.id, c]));
  const isKinslaying = Boolean(crimeRecord?.isKinslaying || crimeDef?.isKinslaying);
  const victimId = crimeRecord?.victimId;
  const victim = victimId ? charById.get(victimId) : undefined;

  const isImmediateBloodOrSpouseKin = (a: Character, b: Character): boolean =>
    a.id !== b.id &&
    (a.spouseId === b.id ||
      b.spouseId === a.id ||
      a.knownFatherId === b.id ||
      a.motherId === b.id ||
      b.knownFatherId === a.id ||
      b.motherId === a.id ||
      (Boolean(a.knownFatherId) && a.knownFatherId === b.knownFatherId) ||
      (Boolean(a.motherId) && a.motherId === b.motherId));

  const isCloseKinTo = (a: Character, b: Character): boolean =>
    isImmediateBloodOrSpouseKin(a, b) ||
    (a.id !== b.id && Boolean(a.houseName) && Boolean(b.houseName) && a.houseName === b.houseName);

  const realmChars =
    idx?.livingByRealm.get(accused.realmId) ||
    (world.characters || []).filter((c) => c.isAlive !== false && c.realmId === accused.realmId);

  // KINSLAYING PARADOX FIX: Set surviving mutual kin's opinion of the accused to -80 BEFORE computing ripples
  if (isKinslaying) {
    for (const obs of realmChars) {
      if (obs.id === accused.id || obs.id === judge.id) continue;
      if (isCloseKinTo(obs, accused) || (victim && isCloseKinTo(obs, victim))) {
        if (!obs.opinions) obs.opinions = {};
        obs.opinions[accused.id] = Math.min(obs.opinions[accused.id] ?? 0, -80);
      }
    }
  }

  // Sentence base negative weight toward criminal's supporters
  let sentenceBase = -10;
  if (sentence === 'Execution') sentenceBase = -32;
  else if (sentence === 'Title Revocation' || sentence === 'Stocks / Strip Title') sentenceBase = -22;
  else if (sentence === 'Banishment' || sentence === 'Penal Conscription') sentenceBase = -18;
  else if (sentence === 'Imprisonment' || sentence === 'Penal Labor' || sentence === 'Demand Hostage') sentenceBase = -14;
  else if (sentence === 'Monastic Confinement') sentenceBase = -12;
  else if (sentence === 'Wergild / Fine' || sentence === 'Fine & Confiscation' || sentence === 'House Arrest') sentenceBase = -8;
  else if (sentence === 'Acquittal' || sentence === 'Public Penance' || sentence === 'Royal Pardon Sale') sentenceBase = 0;

  // Criminal's Circle Ripples
  if (sentenceBase !== 0) {
    for (const obs of realmChars) {
      if (obs.id === judge.id || obs.id === accused.id) continue;
      if (!obs.opinions) obs.opinions = {};

      const preOpinion = obs.opinions[accused.id] ?? 0;
      const isRival = obs.rivalId === accused.id || accused.rivalId === obs.id;

      // Skip observers who already hated the criminal (unless rival inversion)
      if (preOpinion <= -35 && !isRival) continue;

      let relWeight = 0;
      if (isRival) {
        relWeight = -0.5;
      } else if (obs.spouseId === accused.id || accused.spouseId === obs.id) {
        relWeight = preOpinion >= 20 ? 1.2 : 0.7;
      } else if (
        obs.knownFatherId === accused.id ||
        obs.motherId === accused.id ||
        accused.knownFatherId === obs.id ||
        accused.motherId === obs.id
      ) {
        relWeight = 1.0;
      } else if (obs.friendId === accused.id || obs.loverId === accused.id) {
        relWeight = 0.85;
      } else if (
        (obs.knownFatherId && obs.knownFatherId === accused.knownFatherId) ||
        (obs.motherId && obs.motherId === accused.motherId)
      ) {
        relWeight = 0.75;
      } else if (obs.houseName && accused.houseName && obs.houseName === accused.houseName) {
        relWeight = 0.45;
      } else if (obs.countyId === accused.countyId && getCharacterSocialTier(obs, world) !== 'commoner') {
        relWeight = 0.25;
      }

      if (relWeight === 0) continue;

      const obsTraits = collectAllCharacterTraits(obs);
      let traitMult = 1.0;
      if (obsTraits.includes('Compassionate') || obsTraits.includes('Forgiving')) traitMult += 0.2;
      if ((obsTraits.includes('Just') || obsTraits.includes('Callous')) && legality.verdict === 'Lawful') {
        traitMult -= 0.25;
      }

      const delta = Math.round(sentenceBase * legality.legalityMultiplier * relWeight * traitMult);
      if (delta !== 0) {
        obs.opinions[judge.id] = Math.max(-100, Math.min(100, (obs.opinions[judge.id] ?? 0) + delta));
      }
    }
  }

  // Victim's Circle Ripples
  if (victim) {
    const deniedJustice = sentence === 'Acquittal' || sentence === 'Royal Pardon Sale' || wasBribed;
    const justiceGranted = !deniedJustice && sentence !== 'Public Penance';

    for (const obs of realmChars) {
      if (obs.id === judge.id || obs.id === accused.id) continue;
      const tiedToVictim =
        obs.id === victim.id ||
        isCloseKinTo(obs, victim) ||
        obs.friendId === victim.id ||
        obs.loverId === victim.id;
      if (!tiedToVictim) continue;
      if (!obs.opinions) obs.opinions = {};

      if (justiceGranted) {
        const gain = sentence === 'Execution' ? 28 : 20;
        obs.opinions[judge.id] = Math.min(100, (obs.opinions[judge.id] ?? 0) + gain);
        recordCharacterMemory(obs, {
          year: world.currentYear,
          type: 'pride',
          label: 'Justice for Our Kin',
          detail: `${judge.name} punished ${accused.name} (${sentence}) for wronging ${victim.name}.`,
          otherCharacterId: judge.id,
          otherCharacterName: judge.name,
          opinionDelta: gain,
        });
      } else if (deniedJustice) {
        obs.opinions[judge.id] = Math.max(-100, (obs.opinions[judge.id] ?? 0) - 40);
        if (!obs.grudges) obs.grudges = [];
        obs.grudges.push({
          reason: `Denied Justice (${accused.name})`,
          value: -40,
          months: 120,
          targetId: judge.id,
        });
      }
    }
  }

  // Kinslaying Judge Stigma: only for immediate kin (not distant same-house nobles) and never for lawful capital justice
  const isTreacherousStateCrime =
    crimeDef?.id === 'plot_regicide' ||
    crimeDef?.id === 'high_treason' ||
    crimeDef?.id === 'aiding_treason' ||
    crimeDef?.id === 'premeditated_murder' ||
    crimeDef?.id === 'poisoning';
  const isLawfulCapitalExecution = legality.verdict === 'Lawful';
  if (
    sentence === 'Execution' &&
    isImmediateBloodOrSpouseKin(judge, accused) &&
    !isTreacherousStateCrime &&
    !isLawfulCapitalExecution
  ) {
    maybeAwardEpithet(judge, 'kinslayer', world);
    for (const obs of realmChars) {
      if (obs.id === judge.id || obs.id === accused.id) continue;
      const obsTraits = collectAllCharacterTraits(obs);
      if (
        obs.role === 'Court Chaplain' ||
        obs.role === 'High Inquisitor' ||
        obsTraits.includes('Just') ||
        obsTraits.includes('Zealous')
      ) {
        if (!obs.opinions) obs.opinions = {};
        obs.opinions[judge.id] = Math.max(-100, (obs.opinions[judge.id] ?? 0) - 15);
      }
    }
  }
}

function fallbackKillCharacter(victim: Character, cause: string, w: WorldState): void {
  if (!victim.isAlive) return;
  victim.isAlive = false;
  if (victim.deathYear === undefined) victim.deathYear = w.currentYear;
  victim.causeOfDeath = cause;
  victim.deathCategory = 'Execution';
  distributeInheritanceTreasury(victim, w);
}

// ============================================================================
// 5. TRAITS + 2D10 STOCHASTIC TRIAL ENGINE & 6 CONSEQUENCE LAYERS
// ============================================================================

export interface AdjudicatedTrialResult {
  success: boolean;
  arrestOutcome: ArrestAttemptResult['outcome'];
  courtType: CourtJurisdiction;
  sentence?: JudicialSentenceType;
  executionMethod?: ExecutionMethod;
  trialDC: number;
  rollSummary: string;
  legality: LegalityAuditResult;
  wasBribed: boolean;
  summary: string;
  record?: JudicialSentenceRecord;
}

function pickClassExecutionMethod(
  judge: Character,
  accused: Character,
  crimeDef: CrimeDefinition | undefined,
  world: WorldState
): ExecutionMethod {
  const judgeTraits = collectAllCharacterTraits(judge);
  if (crimeDef?.id === 'heresy' || crimeDef?.id === 'witchcraft' || crimeDef?.id === 'blasphemy') {
    return 'Burned at the Stake';
  }
  if (judgeTraits.includes('Sadistic') || judgeTraits.includes('Callous')) {
    return Math.random() < 0.5 ? 'Broken on the Wheel' : 'Drawn & Quartered';
  }
  const tier = getCharacterSocialTier(accused, world);
  if (tier === 'high_noble' || tier === 'gentry') {
    return 'Beheading on the Block';
  }
  return 'Hanged at the Gallows';
}

function weightedPick<T>(choices: Array<{ item: T; weight: number }>): T {
  const total = choices.reduce((s, c) => s + Math.max(0, c.weight), 0);
  if (total <= 0) return choices[0].item;
  let r = Math.random() * total;
  for (const c of choices) {
    r -= Math.max(0, c.weight);
    if (r <= 0) return c.item;
  }
  return choices[choices.length - 1].item;
}

export function computeTrialDCPreview(params: {
  judge: Character;
  accused: Character;
  crimeIdOrLabel?: string;
  crimeRecord?: CrimeRecord;
  evidenceStrength?: EvidenceStrength;
  courtType?: CourtJurisdiction;
  world: WorldState;
  idx?: WorldTickIndex;
}): { trialDC: number; crossClassTag: string; crossClassBias: number; judgeTraitBias: number } {
  const { judge, accused, crimeIdOrLabel, crimeRecord, evidenceStrength: passedEv, courtType: passedCourt, world, idx } = params;
  const crimeDef = getCrimeDefinition(crimeRecord?.crimeId || crimeIdOrLabel);
  const evidenceStrength: EvidenceStrength =
    passedEv || crimeRecord?.evidenceStrength || (crimeDef ? 'Circumstantial' : 'Rumored');
  const gravity = crimeRecord?.gravity ?? crimeDef?.gravity ?? 5;
  const courtType = passedCourt || routeCrimeToCourt(judge, accused, crimeDef?.id || crimeIdOrLabel, world);

  const judgeTraits = collectAllCharacterTraits(judge);
  const offenderTier = getCharacterSocialTier(accused, world);
  const charById = idx?.charById || new Map((world.characters || []).map((c) => [c.id, c]));
  const victim = crimeRecord?.victimId ? charById.get(crimeRecord.victimId) : undefined;
  const victimTier = crimeRecord?.victimTier || (victim ? getCharacterSocialTier(victim, world) : undefined);

  let crossClassBias = 0;
  let crossClassTag = 'Peer Trial (0 DC)';
  const isOffenderLow = offenderTier === 'commoner';
  const isOffenderHigh = offenderTier === 'high_noble' || offenderTier === 'gentry';
  const isVictimHigh = victimTier === 'high_noble' || victimTier === 'gentry';
  const isVictimLow = victimTier === 'commoner';
  const judgeImpartial = judgeTraits.includes('Just') || judgeTraits.includes('Compassionate');

  if (isOffenderLow && isVictimHigh) {
    crossClassBias = 4;
    crossClassTag = 'Commoner harming Noble (+4 DC)';
  } else if (isOffenderHigh && isVictimLow && !judgeImpartial) {
    crossClassBias = -3;
    crossClassTag = 'Noble harming Commoner (-3 DC)';
  } else if (isOffenderHigh && isVictimLow && judgeImpartial) {
    crossClassTag = 'Impartial Bench (0 DC)';
  }

  let judgeTraitBias = 0;
  if (judgeTraits.includes('Wrathful') || judgeTraits.includes('Sadistic') || judgeTraits.includes('Callous')) {
    judgeTraitBias += 2;
  }
  if (judgeTraits.includes('Zealous') && courtType === 'Ecclesiastical') judgeTraitBias += 2;
  if (judgeTraits.includes('Compassionate') || judgeTraits.includes('Forgiving')) judgeTraitBias -= 1;
  if (world.realmLaws?.justice === 'Draconian') judgeTraitBias += 2;
  if (world.realmLaws?.justice === 'Noble Immunity' && isOffenderHigh) judgeTraitBias -= 3;

  const evMod =
    evidenceStrength === 'Proven'
      ? 2
      : evidenceStrength === 'Circumstantial'
      ? 1
      : evidenceStrength === 'Rumored'
      ? -2
      : -1;

  const trialDC = Math.max(6, Math.min(24, 9 + gravity + judgeTraitBias + crossClassBias + evMod));
  return { trialDC, crossClassTag, crossClassBias, judgeTraitBias };
}

export function adjudicateTrialWithTraitsAndDice(params: {
  judge: Character;
  accused: Character;
  crimeIdOrLabel: string;
  crimeRecord?: CrimeRecord;
  evidenceStrength?: EvidenceStrength;
  allowBribe?: boolean;
  requestOrdeal?: 'none' | 'combat' | 'ordeal';
  sanctuaryChoice?: 'respect' | 'storm' | 'auto';
  extraditionGranted?: boolean;
  forceForeignArrest?: boolean;
  world: WorldState;
  onKillCharacter?: (victim: Character, cause: string, w: WorldState, category?: DeathCategory) => void;
  idx?: WorldTickIndex;
}): AdjudicatedTrialResult {
  const {
    judge,
    accused,
    crimeIdOrLabel,
    crimeRecord: passedRecord,
    evidenceStrength: passedEv,
    allowBribe = true,
    requestOrdeal = 'none',
    sanctuaryChoice = 'auto',
    extraditionGranted = false,
    forceForeignArrest = false,
    world,
    onKillCharacter,
    idx,
  } = params;

  const crimeDef = getCrimeDefinition(passedRecord?.crimeId || crimeIdOrLabel);
  const matchedRecord =
    passedRecord ||
    (accused.crimes || []).find(
      (cr) =>
        !cr.resolved &&
        (cr.crimeId === crimeDef?.id ||
          (cr.label || cr.crimeType || '').toLowerCase() === crimeIdOrLabel.toLowerCase())
    );
  const evidenceStrength: EvidenceStrength =
    passedEv || matchedRecord?.evidenceStrength || (crimeDef ? 'Circumstantial' : 'Rumored');
  const gravity = matchedRecord?.gravity ?? crimeDef?.gravity ?? 5;
  const courtType = routeCrimeToCourt(judge, accused, crimeDef?.id || crimeIdOrLabel, world);

  const auth = evaluateJudicialAuthority(judge, accused, world, crimeDef?.id || crimeIdOrLabel);
  if (!auth.canSentence && judge.realmId === accused.realmId) {
    return {
      success: false,
      arrestOutcome: 'submitted',
      courtType,
      trialDC: 12,
      rollSummary: 'No jurisdiction',
      legality: {
        verdict: 'Lawful',
        tyrannyDelta: 0,
        unrestDelta: 0,
        legalityMultiplier: 1,
        reason: auth.reason,
      },
      wasBribed: false,
      summary: auth.reason,
    };
  }

  // Step 1: Pre-Trial Arrest, Immunity & Sanctuary
  const arrest = attemptArrest({
    judge,
    accused,
    crimeIdOrLabel: crimeDef?.id || crimeIdOrLabel,
    gravity,
    world,
    extraditionGranted,
    forceForeignArrest,
    sanctuaryChoice,
    idx,
  });
  if (!arrest.arrested) {
    return {
      success: false,
      arrestOutcome: arrest.outcome,
      courtType,
      trialDC: 12,
      rollSummary: arrest.outcome,
      legality: {
        verdict: 'Lawful',
        tyrannyDelta: 0,
        unrestDelta: 0,
        legalityMultiplier: 1,
        reason: arrest.summary,
      },
      wasBribed: false,
      summary: arrest.summary,
    };
  }

  // Step 2: Trial DC = 9 + Gravity + JudgeTraitBias + CrossClassBias
  const judgeTraits = collectAllCharacterTraits(judge);
  const accusedTraits = collectAllCharacterTraits(accused);
  const offenderTier = getCharacterSocialTier(accused, world);
  const isOffenderLow = offenderTier === 'commoner';
  const isOffenderHigh = offenderTier === 'high_noble' || offenderTier === 'gentry';

  const charById = idx?.charById || new Map((world.characters || []).map((c) => [c.id, c]));
  const { trialDC, crossClassTag } = computeTrialDCPreview({
    judge,
    accused,
    crimeIdOrLabel,
    crimeRecord: matchedRecord,
    evidenceStrength,
    courtType,
    world,
    idx,
  });

  // Bribe Sub-Check (Greedy/Deceitful judge accepts bribe if accused has gold)
  let wasBribed = false;
  let bribeGold = 0;
  if (
    allowBribe &&
    (judgeTraits.includes('Greedy') || judgeTraits.includes('Deceitful')) &&
    !judgeTraits.includes('Just') &&
    !judgeTraits.includes('Honest') &&
    (accused.treasury || 0) >= 50 &&
    gravity < 10
  ) {
    wasBribed = true;
    bribeGold = Math.min(120, Math.max(40, Math.round((accused.treasury || 50) * 0.35)));
    accused.treasury = Math.max(0, Math.round(((accused.treasury || 0) - bribeGold) * 10) / 10);
    judge.treasury = Math.round(((judge.treasury || 0) + bribeGold) * 10) / 10;
    if (!judge.knownSecrets) judge.knownSecrets = [];
    judge.knownSecrets.push(`Took Bribe (${bribeGold}g) in Trial of ${accused.name} (Yr ${world.currentYear})`);
    const bribeDef = CRIME_BY_ID.get('bribery');
    if (bribeDef) {
      if (!judge.crimes) judge.crimes = [];
      judge.crimes.push(
        createCrimeRecord({
          def: bribeDef,
          accused: judge,
          evidenceStrength: 'Circumstantial',
          world,
          victim: accused,
        })
      );
    }
  }

  let sentence: JudicialSentenceType;
  let rollSummary = '';
  let outcomeTier: DiceOutcomeTier = 'partial';
  let failedOrdealOrCombat = false;

  if (wasBribed) {
    sentence = judgeTraits.includes('Greedy') ? 'Royal Pardon Sale' : 'Wergild / Fine';
    outcomeTier = 'success';
    rollSummary = `Bribe Accepted (${bribeGold}g) · -6 Severity -> ${sentence}`;
  } else if (requestOrdeal === 'combat' && isOffenderHigh) {
    const champ = (world.characters || []).find(
      (c) => c.isAlive && c.realmId === judge.realmId && c.role === 'Court Champion'
    );
    const champProwess = champ?.baseProwess || judge.baseProwess || 12;
    const combatDC = Math.max(10, Math.min(22, 10 + Math.round(champProwess * 0.45)));
    const combatMod = Math.round((accused.baseProwess || 10) * 0.55);
    const roll = rollDiceCheck({ statName: 'Trial by Combat (Prowess)', modifier: combatMod, dc: combatDC });
    rollSummary = roll.summary;
    outcomeTier = roll.tier;
    if (roll.tier === 'critical_success' || roll.tier === 'success') {
      sentence = 'Acquittal';
    } else if (crimeDef?.isCapital || gravity >= 8) {
      sentence = roll.tier === 'critical_failure' ? 'Execution' : 'Imprisonment';
      if (sentence === 'Execution') failedOrdealOrCombat = true;
    } else {
      sentence = gravity >= 5 ? 'Imprisonment' : 'Wergild / Fine';
    }
  } else if (requestOrdeal === 'ordeal' && (courtType === 'Ecclesiastical' || judgeTraits.includes('Zealous'))) {
    const haleBonus = accusedTraits.includes('Hale') || accusedTraits.includes('Robust') || accusedTraits.includes('Herculean') ? 3 : 0;
    const ordealMod = Math.round((accused.baseLearning || 6) * 0.4) + haleBonus;
    const roll = rollDiceCheck({ statName: 'Trial by Ordeal', modifier: ordealMod, dc: 14 });
    rollSummary = roll.summary;
    outcomeTier = roll.tier;
    if (roll.tier === 'critical_success' || roll.tier === 'success') {
      sentence = 'Acquittal';
    } else {
      sentence = (crimeDef?.isCapital && gravity >= 7) ? 'Execution' : 'Public Penance';
      if (sentence === 'Execution') failedOrdealOrCombat = true;
    }
  } else {
    const defenseMod = Math.round(
      ((accused.baseDiplomacy || 8) * 0.3 +
        (accused.baseIntrigue || 8) * 0.25 +
        (accused.baseLearning || 8) * 0.15 -
        5) +
        (isOffenderHigh ? 2 : 0) -
        (accused.isImprisoned ? 1 : 0)
    );
    const roll = rollDiceCheck({
      statName: `${courtType} Defense`,
      modifier: defenseMod,
      dc: trialDC,
    });
    rollSummary = roll.summary;
    outcomeTier = roll.tier;

    if (roll.tier === 'critical_success') {
      sentence = weightedPick([
        { item: 'Acquittal', weight: 85 },
        { item: 'Public Penance', weight: 15 },
      ]);
      // Critical Triumph on Fabricated evidence exposes & convicts the Framer of Perjury!
      if (evidenceStrength === 'Fabricated' && matchedRecord?.framerId) {
        const framer = charById.get(matchedRecord.framerId);
        if (framer && framer.isAlive) {
          const perjuryDef = CRIME_BY_ID.get('perjury');
          if (perjuryDef) {
            if (!framer.crimes) framer.crimes = [];
            framer.crimes.push(
              createCrimeRecord({
                def: perjuryDef,
                accused: framer,
                evidenceStrength: 'Proven',
                world,
                victim: accused,
              })
            );
          }
          framer.prestige = Math.max(0, (framer.prestige || 100) - 90);
          framer.isImprisoned = true;
        }
      }
    } else if (roll.tier === 'success') {
      sentence = weightedPick([
        { item: 'Wergild / Fine', weight: 50 },
        { item: 'Public Penance', weight: 20 },
        { item: judgeTraits.includes('Greedy') ? 'Royal Pardon Sale' : 'Wergild / Fine', weight: 15 },
        { item: 'House Arrest', weight: 15 },
      ]);
    } else if (roll.tier === 'partial') {
      sentence = weightedPick([
        { item: isOffenderLow ? 'Penal Labor' : 'Imprisonment', weight: 40 },
        { item: 'Fine & Confiscation', weight: 25 },
        { item: 'Banishment', weight: 20 },
        { item: isOffenderHigh ? 'Demand Hostage' : 'Stocks / Strip Title', weight: 10 },
        { item: 'Stocks / Strip Title', weight: 5 },
      ]);
    } else if (roll.tier === 'failure') {
      if (gravity >= 7) {
        sentence = weightedPick([
          { item: 'Execution', weight: 40 },
          { item: 'Monastic Confinement', weight: 25 },
          { item: isOffenderLow ? 'Penal Conscription' : 'Stocks / Strip Title', weight: 20 },
          { item: 'Banishment', weight: 15 },
        ]);
      } else {
        sentence = weightedPick([
          { item: 'Imprisonment', weight: 45 },
          { item: 'Penal Labor', weight: 25 },
          { item: 'Banishment', weight: 20 },
          { item: 'Fine & Confiscation', weight: 10 },
        ]);
      }
    } else {
      // critical_failure
      if (gravity >= 5) {
        sentence = weightedPick([
          { item: 'Execution', weight: 70 },
          { item: isOffenderLow ? 'Penal Conscription' : 'Imprisonment', weight: 20 },
          { item: 'Monastic Confinement', weight: 10 },
        ]);
      } else {
        sentence = weightedPick([
          { item: 'Imprisonment', weight: 50 },
          { item: 'Penal Labor', weight: 30 },
          { item: 'Banishment', weight: 20 },
        ]);
      }
    }
  }

  // Ducal court cannot execute (unless failed ordeal/combat was ordered at Royal/Military/Ecclesiastical bench): escalate to Royal/Imprisonment
  if (sentence === 'Execution' && !auth.canExecute && !failedOrdealOrCombat) {
    sentence = gravity >= 7 ? 'Imprisonment' : 'Banishment';
  }

  const executionMethod =
    sentence === 'Execution' ? pickClassExecutionMethod(judge, accused, crimeDef, world) : undefined;

  const legality = evaluateExecutionLegality({
    judge,
    accused,
    crimeRecord: matchedRecord,
    crimeDef,
    evidenceStrength,
    sentence,
    courtType,
    trialOutcomeTier: outcomeTier,
    failedOrdealOrCombat,
    wasBribed,
    world,
  });

  if (matchedRecord) {
    matchedRecord.resolved = true;
  }

  // Apply ALL 6 CONSEQUENCE LAYERS
  const record = applySixConsequenceLayers({
    judge,
    accused,
    sentence,
    executionMethod,
    crimeLabel: matchedRecord?.label || crimeDef?.label || crimeIdOrLabel,
    crimeDef,
    crimeRecord: matchedRecord,
    evidenceStrength,
    courtType,
    crossClassTag,
    rollSummary,
    legality,
    wasBribed,
    judgeTier: auth.judgeTier === 'None' ? 'Monarch' : auth.judgeTier,
    canAppealToKing: auth.canBeAppealedToKing && Math.random() < 0.25 && sentence !== 'Acquittal',
    world,
    onKillCharacter,
    idx,
  });

  const summary = `${courtType} Court [${rollSummary}]: ${judge.name} judged ${accused.name} (${evidenceStrength} ${matchedRecord?.label || crimeIdOrLabel}) -> ${sentence}${executionMethod ? ` (${executionMethod})` : ''}. ${legality.reason}`;

  return {
    success: true,
    arrestOutcome: arrest.outcome,
    courtType,
    sentence,
    executionMethod,
    trialDC,
    rollSummary,
    legality,
    wasBribed,
    summary,
    record,
  };
}

function applySixConsequenceLayers(params: {
  judge: Character;
  accused: Character;
  sentence: JudicialSentenceType;
  executionMethod?: ExecutionMethod;
  crimeLabel: string;
  crimeDef?: CrimeDefinition;
  crimeRecord?: CrimeRecord;
  evidenceStrength: EvidenceStrength;
  courtType: CourtJurisdiction;
  crossClassTag: string;
  rollSummary: string;
  legality: LegalityAuditResult;
  wasBribed: boolean;
  judgeTier: JudicialSentenceRecord['judgeTier'];
  canAppealToKing: boolean;
  world: WorldState;
  onKillCharacter?: (victim: Character, cause: string, w: WorldState, category?: DeathCategory) => void;
  idx?: WorldTickIndex;
}): JudicialSentenceRecord {
  const {
    judge,
    accused,
    sentence,
    executionMethod,
    crimeLabel,
    crimeDef,
    crimeRecord,
    evidenceStrength,
    courtType,
    crossClassTag,
    rollSummary,
    legality,
    wasBribed,
    judgeTier,
    canAppealToKing,
    world,
    onKillCharacter,
    idx,
  } = params;

  const realm = (world.realms || []).find((r) => r.id === accused.realmId);
  const burg =
    (world.burgs || []).find((b) => b.id === (crimeRecord?.burgId || accused.homeBurgId || accused.heldHoldingIds?.[0])) ||
    (world.burgs || []).find((b) => b.stateId === accused.realmId && b.isCapital);

  const confiscateToJudgeOrCrown = (stripTitleRank: boolean) => {
    const newOwner =
      (judge && judge.isAlive !== false && judge.id !== accused.id ? judge : undefined) ||
      (realm?.rulerId ? world.characters.find((c) => c.id === realm.rulerId && c.isAlive !== false) : undefined);
    const newOwnerId = newOwner?.id || '';
    if (newOwnerId) {
      for (const h of world.holdings || []) {
        if (h.ownerId === accused.id) h.ownerId = newOwnerId;
      }
      for (const b of world.burgs || []) {
        if (b.ownerId === accused.id) {
          b.ownerId = newOwnerId;
          if (newOwner?.title) b.rulerTitle = newOwner.title;
        }
      }
      for (const ct of world.counties || []) {
        if (ct.rulerId === accused.id) ct.rulerId = newOwnerId;
      }
      for (const ch of world.characters || []) {
        if (ch.isAlive !== false && ch.liegeId === accused.id && ch.id !== newOwnerId) {
          ch.liegeId = newOwnerId;
        }
      }
    }
    accused.heldHoldingIds = [];
    accused.vassalIds = [];
    accused.menAtArms = 0;
    if (stripTitleRank) {
      const safeHouse = sanitizeHouseName(accused.houseName);
      accused.role = safeHouse ? 'Court Noble' : 'Hedge Knight';
      accused.titleTier = 'Commoner';
      accused.title = safeHouse ? `Dispossessed Scion of House ${safeHouse}` : 'Stripped Subject';
      accused.hasPersonalBanner = false;
      accused.heirId = undefined;
      if (accused.courtPosition) accused.courtPosition.orbit = 'NONE';
    }
    recalculateFeudalDemesne(world);
    if (newOwner) {
      autoEnfeoffExcessHoldings(newOwner, world);
      recalculateFeudalDemesne(world);
    }
  };

  // Layer 1 & 2: Physical/Legal Status + Economic & Attainder
  if (sentence === 'Execution') {
    const method = executionMethod || 'Beheading on the Block';
    const crimeGravity = crimeRecord?.gravity ?? crimeDef?.gravity ?? 5;
    const crimeKey = `${crimeDef?.id || ''} ${crimeRecord?.crimeId || ''} ${crimeLabel || ''}`.toLowerCase();
    const isSevereTreasonAttainder =
      crimeGravity >= 8 ||
      /\b(treason|regicide|rebellion|sedition|kingsblood|conspiracy|usurp)\b/i.test(crimeKey);

    if (isSevereTreasonAttainder && accused.id !== realm?.rulerId) {
      // High treason / capital felony attaints the condemned and forfeits titles & lands to Crown/judge
      confiscateToJudgeOrCrown(true);
      accused.claims = [];
    } else if (crimeGravity >= 5 && accused.id !== realm?.rulerId) {
      // Moderate felony: clear any heir also implicated in treason/crimes so innocent heirs or the liege succeed
      if (accused.heirId) {
        const curHeir = world.characters.find((c) => c.id === accused.heirId);
        const heirImplicated =
          !curHeir ||
          !curHeir.isAlive ||
          curHeir.isImprisoned ||
          curHeir.isBanished ||
          curHeir.isMonk ||
          (curHeir.crimes || []).some((cr) => !cr.resolved && (cr.gravity ?? 0) >= 7);
        if (heirImplicated) {
          accused.heirId = undefined;
        }
      }
    }
    if (onKillCharacter) {
      onKillCharacter(accused, `Judicial Execution (${method})`, world, 'Execution');
    } else {
      fallbackKillCharacter(accused, `Judicial Execution (${method})`, world);
    }
    recalculateFeudalDemesne(world);
    if (judge && judge.isAlive !== false) {
      autoEnfeoffExcessHoldings(judge, world);
    }
    judge.dread = Math.min(100, (judge.dread || 10) + 10);
  } else if (sentence === 'Imprisonment' || sentence === 'Penal Labor') {
    accused.isImprisoned = true;
    if (accused.courtPosition) accused.courtPosition.orbit = 'NONE';
    const traits = accused.v17Traits || [];
    if (!traits.includes('Imprisoned')) traits.push('Imprisoned');
    accused.v17Traits = traits;
    if (sentence === 'Penal Labor' && burg) {
      burg.devastation = Math.max(0, (burg.devastation || 0) - 4);
      burg.developmentLevel = Math.min(100, (burg.developmentLevel || 20) + 0.5);
    }
  } else if (sentence === 'Penal Conscription') {
    accused.isPenalConscript = true;
    accused.isImprisoned = false;
    if (accused.courtPosition) accused.courtPosition.orbit = 'NONE';
    if (burg) {
      burg.garrisonCount = (burg.garrisonCount || 60) + 25;
      burg.levyPool = (burg.levyPool || 80) + 35;
    }
  } else if (sentence === 'House Arrest') {
    accused.isImprisoned = true;
    accused.stress = Math.min(300, (accused.stress || 0) + 20);
  } else if (sentence === 'Banishment') {
    accused.isBanished = true;
    if (getCharacterSocialTier(accused, world) === 'high_noble') {
      accused.role = 'Exiled Claimant';
    }
    if (accused.courtPosition) accused.courtPosition.orbit = 'NONE';
    const traits = accused.v17Traits || [];
    if (!traits.includes('Exiled')) traits.push('Exiled');
    accused.v17Traits = traits;
  } else if (sentence === 'Monastic Confinement') {
    accused.isMonk = true;
    if (accused.courtPosition) accused.courtPosition.orbit = 'NONE';
  } else if (sentence === 'Wergild / Fine' || sentence === 'Fine & Confiscation' || sentence === 'Royal Pardon Sale') {
    const rate = sentence === 'Fine & Confiscation' ? 0.45 : sentence === 'Royal Pardon Sale' ? 0.35 : 0.25;
    const avail = Math.max(0, accused.treasury || 0);
    const fine = avail <= 0 ? 0 : Math.min(avail, Math.max(15, Math.round(avail * rate)));
    accused.treasury = Math.max(0, Math.round((avail - fine) * 10) / 10);
    if (fine > 0) {
      if (sentence === 'Royal Pardon Sale' && realm) {
        realm.treasury = Math.round(((realm.treasury || 0) + fine) * 10) / 10;
        recordRealmBudgetExtra(realm, world, 'scutageAndAidsIncome', fine);
      } else if (crimeRecord?.victimId) {
        const charById = idx?.charById || new Map((world.characters || []).map((c) => [c.id, c]));
        const vic = charById.get(crimeRecord.victimId);
        if (vic && vic.isAlive) vic.treasury = Math.round(((vic.treasury || 0) + fine * 0.6) * 10) / 10;
        judge.treasury = Math.round(((judge.treasury || 0) + fine * 0.4) * 10) / 10;
      } else {
        judge.treasury = Math.round(((judge.treasury || 0) + fine) * 10) / 10;
      }
    }
  } else if (sentence === 'Demand Hostage') {
    if (!judge.hooksHeld) judge.hooksHeld = [];
    judge.hooksHeld.push({
      targetId: accused.id,
      targetName: accused.name,
      type: 'Strong',
      reason: `Judicial Hostage Surety (${crimeLabel})`,
    });
    accused.loyalty = Math.max(accused.loyalty ?? 60, 62);
  } else if (sentence === 'Title Revocation' || sentence === 'Stocks / Strip Title') {
    accused.prestige = Math.max(0, (accused.prestige || 100) - 80);
    if (sentence === 'Title Revocation' || getCharacterSocialTier(accused, world) !== 'commoner') {
      confiscateToJudgeOrCrown(true);
    }
  } else if (sentence === 'Public Penance') {
    accused.piety = Math.max(0, (accused.piety || 50) - 20);
    accused.prestige = Math.max(0, (accused.prestige || 100) - 25);
  }

  // Layer 3: Legality, Realm Tyranny & Burg Unrest
  if (realm && legality.tyrannyDelta > 0) {
    realm.tyranny = Math.min(100, (realm.tyranny || 0) + legality.tyrannyDelta);
  }
  if (burg && legality.unrestDelta > 0) {
    burg.unrest = Math.min(100, (burg.unrest || 0) + legality.unrestDelta);
  }

  // Layer 4: Kinslaying-Safe Relationship Ripples
  applyJudgementRelationshipRipples({
    judge,
    accused,
    sentence,
    legality,
    crimeRecord,
    crimeDef,
    wasBribed,
    world,
    idx,
  });

  if (sentence !== 'Acquittal' && accused.isAlive) {
    if (!accused.opinions) accused.opinions = {};
    accused.opinions[judge.id] = Math.max(-100, (accused.opinions[judge.id] ?? 0) - 35);
    accused.loyalty = Math.max(0, (accused.loyalty ?? 50) - 22);
  }

  // Layer 5 & 6: Judicial Record, Appeals, Memories, Epithets & Chronicles
  const record: JudicialSentenceRecord = {
    id: `sent_${world.currentYear}_${Math.random().toString(36).slice(2, 8)}`,
    year: world.currentYear,
    judgeId: judge.id,
    judgeName: judge.name,
    judgeTier,
    courtType,
    subjectId: accused.id,
    subjectName: accused.name,
    realmId: accused.realmId,
    duchyId: judgeTier === 'Duke' ? judge.countyId : undefined,
    burgId: burg?.id,
    crimeId: crimeDef?.id || crimeRecord?.crimeId,
    crime: crimeLabel,
    gravity: crimeRecord?.gravity ?? crimeDef?.gravity,
    evidenceStrength,
    crossClassTag,
    sentence,
    executionMethod,
    rollSummary,
    legalityVerdict: legality.verdict,
    legalityReason: legality.reason,
    tyrannyDelta: legality.tyrannyDelta,
    unrestDelta: legality.unrestDelta,
    canAppealToKing,
    status: canAppealToKing ? 'Pending Appeal' : 'Enforced',
  };

  if (!world.judicialSentences) world.judicialSentences = [];
  world.judicialSentences.unshift(record);
  if (world.judicialSentences.length > 220) {
    world.judicialSentences.length = 220;
  }

  if (legality.verdict === 'Lawful' && (crimeRecord?.gravity ?? crimeDef?.gravity ?? 0) >= 8) {
    maybeAwardEpithet(judge, 'lawgiver', world);
  }

  recordCharacterMemory(judge, {
    year: world.currentYear,
    type: sentence === 'Execution' ? 'trauma' : 'pride',
    label: `${courtType} Judgement: ${accused.name}`,
    detail: `${sentence} passed on ${accused.name} for ${crimeLabel} (${legality.verdict}).`,
    otherCharacterId: accused.id,
    otherCharacterName: accused.name,
  });

  // Record major trials (all non-commoner trials, capital trials, appeals, or tyrannical rulings) into Chronicles
  const isNotableTrial =
    getCharacterSocialTier(accused, world) !== 'commoner' ||
    sentence === 'Execution' ||
    legality.verdict !== 'Lawful' ||
    (crimeRecord?.gravity ?? crimeDef?.gravity ?? 0) >= 6;
  if (isNotableTrial) {
    if (!world.history) world.history = [];
    world.history.unshift({
      id: `hist_trial_${world.currentYear}_${Math.random().toString(36).slice(2, 7)}`,
      year: world.currentYear,
      title: `${courtType} Trial: ${accused.name} (${sentence})`,
      category: 'Justice & Trials',
      description: `${judge.name} presided over ${courtType} Court in the trial of ${accused.name} for ${crimeLabel} (${evidenceStrength} evidence · ${crossClassTag}). Outcome: ${sentence}${executionMethod ? ` (${executionMethod})` : ''}. ${rollSummary}. ${legality.reason}`,
      primaryActorId: judge.id,
      secondaryActorId: accused.id,
      realmId: accused.realmId,
      meta: {
        courtType,
        evidenceStrength,
        sentence,
        legalityVerdict: legality.verdict,
        rollSummary,
      },
    });
  }

  return record;
}

export function passFeudalSentence(params: {
  judge: Character;
  subject: Character;
  sentence: JudicialSentenceType;
  crime: string;
  evidenceStrength?: EvidenceStrength;
  world: WorldState;
  executionMethod?: ExecutionMethod;
  onKillCharacter: (victim: Character, cause: string, w: WorldState, category?: DeathCategory) => void;
}): { success: boolean; summary: string; record?: JudicialSentenceRecord } {
  const { judge, subject, sentence, crime, evidenceStrength: passedEv, world, executionMethod, onKillCharacter } = params;
  const auth = evaluateJudicialAuthority(judge, subject, world, crime);

  if (!auth.canSentence) {
    return { success: false, summary: auth.reason };
  }
  if (sentence === 'Execution' && !auth.canExecute) {
    return {
      success: false,
      summary: 'Execution forbidden: Only a Sovereign Monarch (or Ecclesiastical/Military High Bench on lesser ranks) holds capital authority!',
    };
  }
  if (!auth.allowedSentences.includes(sentence)) {
    return {
      success: false,
      summary: `${auth.judgeTier} courts cannot pass a sentence of ${sentence}.`,
    };
  }

  const crimeDef = getCrimeDefinition(crime);
  const matchedCrime = (subject.crimes || []).find(
    (cr) => !cr.resolved && (cr.crimeId === crimeDef?.id || cr.label.toLowerCase() === crime.toLowerCase())
  );
  const evidenceStrength: EvidenceStrength = passedEv || matchedCrime?.evidenceStrength || 'Rumored';

  const arrest = attemptArrest({
    judge,
    accused: subject,
    crimeIdOrLabel: crimeDef?.id || crime,
    gravity: matchedCrime?.gravity ?? crimeDef?.gravity ?? 5,
    world,
  });
  if (!arrest.arrested) {
    return { success: false, summary: arrest.summary };
  }

  const legality = evaluateExecutionLegality({
    judge,
    accused: subject,
    crimeRecord: matchedCrime,
    crimeDef,
    evidenceStrength,
    sentence,
    courtType: auth.courtType,
    world,
  });

  if (matchedCrime) matchedCrime.resolved = true;

  const execMethod =
    sentence === 'Execution'
      ? executionMethod || pickClassExecutionMethod(judge, subject, crimeDef, world)
      : undefined;

  const record = applySixConsequenceLayers({
    judge,
    accused: subject,
    sentence,
    executionMethod: execMethod,
    crimeLabel: matchedCrime?.label || crimeDef?.label || crime,
    crimeDef,
    crimeRecord: matchedCrime,
    evidenceStrength,
    courtType: auth.courtType,
    crossClassTag: 'Direct Bench Ruling',
    rollSummary: 'Direct Sovereign Decree',
    legality,
    wasBribed: false,
    judgeTier: auth.judgeTier === 'None' ? 'Monarch' : auth.judgeTier,
    canAppealToKing: auth.canBeAppealedToKing,
    world,
    onKillCharacter,
  });

  const methodText = record.executionMethod ? ` (${record.executionMethod})` : '';
  const appealText = record.canAppealToKing ? ' Subject may appeal this Ducal verdict to the King.' : '';
  const summary = `${auth.courtType} Bench: ${judge.name} sentenced ${subject.name} to ${sentence}${methodText} for ${crime}. ${legality.reason}${appealText}`;

  return { success: true, summary, record };
}

export function fileJudicialAppeal(sentenceId: string, world: WorldState): { success: boolean; summary: string } {
  const rec = (world.judicialSentences || []).find((s) => s.id === sentenceId);
  if (!rec) return { success: false, summary: 'Judicial record not found.' };
  if (rec.judgeTier === 'Monarch') {
    return { success: false, summary: 'Sovereign Crown verdicts cannot be appealed further.' };
  }
  rec.canAppealToKing = true;
  rec.status = 'Pending Appeal';
  return { success: true, summary: `${rec.subjectName} petitioned the Crown to review ${rec.judgeName}'s ${rec.sentence}.` };
}

export function appealSentenceToKing(
  sentenceId: string,
  world: WorldState
): { success: boolean; summary: string } {
  const record = (world.judicialSentences || []).find((s) => s.id === sentenceId);
  if (!record) return { success: false, summary: 'Judicial record not found.' };
  if (!record.canAppealToKing || record.status !== 'Pending Appeal') {
    return { success: false, summary: 'This sentence is no longer eligible for Royal Appeal.' };
  }

  const realm = (world.realms || []).find((r) => r.id === record.realmId);
  const monarch = world.characters.find((c) => c.id === realm?.rulerId && c.isAlive);
  const subject = world.characters.find((c) => c.id === record.subjectId);
  const duke = world.characters.find((c) => c.id === record.judgeId);

  if (!monarch || !subject) {
    return { success: false, summary: 'Sovereign court unavailable to hear the appeal.' };
  }

  const kingOpSubject = monarch.opinions?.[subject.id] ?? 0;
  const kingOpDuke = monarch.opinions?.[duke?.id || ''] ?? 0;
  const modifier = Math.round(
    ((subject.baseDiplomacy || 8) - 8) * 0.6 +
      (kingOpSubject - kingOpDuke) * 0.08 +
      (world.realmLaws?.justice === 'Noble Immunity' ? 3 : world.realmLaws?.justice === 'Draconian' ? -3 : 0)
  );

  const roll = rollDiceCheck({
    statName: 'Royal Appeal (Diplomacy & Favor)',
    modifier,
    dc: 12,
  });

  let outcomeSummary = '';
  if (roll.tier === 'critical_success' || roll.tier === 'success') {
    record.status = 'Overturned by King';
    record.canAppealToKing = false;
    subject.isImprisoned = false;
    subject.isBanished = false;
    subject.isMonk = false;
    if (subject.v17Traits) {
      subject.v17Traits = subject.v17Traits.filter((t) => t !== 'Imprisoned' && t !== 'Exiled');
    }
    if (duke) {
      duke.prestige = Math.max(0, (duke.prestige || 100) - 65);
      if (!duke.opinions) duke.opinions = {};
      duke.opinions[monarch.id] = Math.max(-100, (duke.opinions[monarch.id] ?? 0) - 18);
    }
    if (!subject.opinions) subject.opinions = {};
    subject.opinions[monarch.id] = Math.min(100, (subject.opinions[monarch.id] ?? 0) + 35);
    outcomeSummary = `ROYAL PARDON [${roll.diceLabel}: ${roll.total} vs DC ${roll.dc}]: ${monarch.name} overturned ${record.judgeName}'s sentence on ${subject.name}!`;
  } else if (roll.tier === 'partial') {
    record.status = 'Commuted by King';
    record.canAppealToKing = false;
    subject.isImprisoned = false;
    subject.isBanished = false;
    if (subject.v17Traits) {
      subject.v17Traits = subject.v17Traits.filter((t) => t !== 'Imprisoned' && t !== 'Exiled');
    }
    const subjAvail = Math.max(0, subject.treasury || 0);
    const reducedFine = subjAvail <= 0 ? 0 : Math.min(subjAvail, 20);
    subject.treasury = Math.max(0, Math.round((subjAvail - reducedFine) * 10) / 10);
    if (reducedFine > 0) {
      monarch.treasury = Math.round(((monarch.treasury || 0) + reducedFine) * 10) / 10;
    }
    outcomeSummary = `SENTENCE COMMUTED [${roll.diceLabel}: ${roll.total} vs DC ${roll.dc}]: ${monarch.name} commuted ${record.judgeName}'s sentence on ${subject.name} to a ${reducedFine}g Crown fine.`;
  } else {
    record.status = 'Upheld by King';
    record.canAppealToKing = false;
    outcomeSummary = `APPEAL DENIED [${roll.diceLabel}: ${roll.total} vs DC ${roll.dc}]: ${monarch.name} upheld ${record.judgeName}'s sentence of ${record.sentence} upon ${subject.name}.`;
  }

  record.appealResolutionNote = outcomeSummary;
  if (!world.history) world.history = [];
  world.history.unshift({
    id: `hist_appeal_${world.currentYear}_${Math.random().toString(36).slice(2, 7)}`,
    year: world.currentYear,
    title: `Royal Appeal: ${subject.name}`,
    category: 'Justice & Trials',
    description: outcomeSummary,
    primaryActorId: monarch.id,
    secondaryActorId: subject.id,
    realmId: record.realmId,
  });

  return { success: true, summary: outcomeSummary };
}

// ============================================================================
// 6. QUARTERLY AUTONOMOUS JUSTICE (PROMPT 3)
// ============================================================================

export function stepAutonomousJustice(
  world: WorldState,
  options?: {
    idx?: WorldTickIndex;
    onKillCharacter?: (victim: Character, cause: string, w: WorldState, category?: DeathCategory) => void;
  }
): { crimesSpawned: number; coldCasesSolved: number; trialsHeld: number; appealsResolved: number } {
  const idx = options?.idx || buildWorldIndex(world);

  // 1. Crime emergence & detection rolls
  const emergence = stepCrimeEmergence(world, idx);

  // 2. Spymaster Cold-Case Uncovering (convert unsolved [Cold Case:id] into active CrimeRecords)
  let coldCasesSolved = 0;
  for (const realm of world.realms || []) {
    if (coldCasesSolved >= 3) break;
    const realmChars = idx.livingByRealm.get(realm.id) || [];
    const spymaster = realmChars.find((c) => c.role === 'Spymaster' && !c.isImprisoned);
    if (!spymaster) continue;
    const spymasterSkill = spymaster.baseIntrigue || 8;
    const isUncovering = realm.councilTasks?.Spymaster === 'uncover_secrets' || spymasterSkill >= 12;
    if (!isUncovering || Math.random() > 0.35) continue;

    let realmSolved = 0;
    for (const suspect of realmChars) {
      if (realmSolved >= 1 || coldCasesSolved >= 3) break;
      const coldIdx = (suspect.knownSecrets || []).findIndex((sk) => sk.startsWith('[Cold Case:'));
      if (coldIdx < 0) continue;
      const rawTag = suspect.knownSecrets[coldIdx];
      const idMatch = rawTag.match(/\[Cold Case:([^\]]+)\]/);
      const def = idMatch ? CRIME_BY_ID.get(idMatch[1]) : undefined;
      if (!def) continue;

      if (Math.random() < 0.25 + spymasterSkill * 0.025) {
        suspect.knownSecrets.splice(coldIdx, 1);
        if (!suspect.crimes) suspect.crimes = [];
        suspect.crimes.push(
          createCrimeRecord({
            def,
            accused: suspect,
            evidenceStrength: 'Circumstantial',
            world,
            burgId: suspect.homeBurgId,
          })
        );
        coldCasesSolved++;
      }
    }
  }

  // 3. Process active unresolved crimes in AI & local courts (up to 3 trials per quarter globally)
  let trialsHeld = 0;
  const maxTrials = 3;
  const suspects = idx.livingChars.filter(
    (c) =>
      c.isAlive !== false &&
      !c.isBanished &&
      (c.crimes || []).some((cr) => !cr.resolved)
  );

  for (const accused of suspects) {
    if (trialsHeld >= maxTrials) break;
    const openCrime = (accused.crimes || []).find((cr) => !cr.resolved);
    if (!openCrime) continue;

    const realm = idx.realmById.get(accused.realmId);
    if (!realm) continue;
    const isPlayerRealm = world.appMode === 'game' && world.playerRealmId === realm.id;
    const realmChars = idx.livingByRealm.get(realm.id) || [];
    const monarch = idx.charById.get(realm.rulerId);

    // Pick presiding Judge according to 5-court router
    let judge: Character | undefined;
    const court = openCrime.courtType || getCrimeDefinition(openCrime.crimeId)?.courtType || 'Ducal';
    if (court === 'Ecclesiastical') {
      judge = realmChars.find((c) => (c.role === 'High Inquisitor' || c.role === 'Court Chaplain') && c.id !== accused.id && !c.isImprisoned);
    } else if (court === 'Military') {
      judge = realmChars.find((c) => c.role === 'Marshal' && c.id !== accused.id && !c.isImprisoned);
    } else if (court === 'Manorial') {
      judge =
        (accused.liegeId ? idx.charById.get(accused.liegeId) : undefined) ||
        realmChars.find((c) => c.titleTier === 'Baron' || c.titleTier === 'Mayor' || c.titleTier === 'Duke');
    } else if (court === 'Ducal') {
      judge = realmChars.find(
        (c) =>
          c.id !== accused.id &&
          !c.isImprisoned &&
          getFeudalTierRank(c, world) === 4 &&
          isSubjectWithinDucalDomain(c, accused, world)
      );
    }

    if (!judge || judge.id === accused.id || !judge.isAlive) {
      judge = monarch;
    }
    if (!judge || judge.id === accused.id) continue;

    // Skip suspects whose extradition was already demanded within the last 5 years
    if (judge.realmId && accused.realmId && judge.realmId !== accused.realmId) {
      const prevDem = accused.extraditionDemandedFromRealms?.[judge.realmId];
      if (prevDem !== undefined && world.currentYear - prevDem < 5) {
        continue;
      }
    }

    // Never auto-run Sovereign Monarch's own Royal Court on behalf of human player!
    if (isPlayerRealm && judge.id === monarch?.id) {
      continue;
    }

    const res = adjudicateTrialWithTraitsAndDice({
      judge,
      accused,
      crimeIdOrLabel: openCrime.crimeId || openCrime.label,
      crimeRecord: openCrime,
      evidenceStrength: openCrime.evidenceStrength,
      world,
      onKillCharacter: options?.onKillCharacter,
      idx,
    });
    if (res.success || res.arrestOutcome !== 'submitted') {
      trialsHeld++;
    }
  }

  // 4. Resolve Pending Appeals in AI realms (player realm Pending Appeals stay open for player decision!)
  let appealsResolved = 0;
  for (const rec of world.judicialSentences || []) {
    if (appealsResolved >= 2) break;
    if (!rec.canAppealToKing || rec.status !== 'Pending Appeal') continue;
    const isPlayerRealm = world.appMode === 'game' && world.playerRealmId === rec.realmId;
    if (isPlayerRealm) continue;
    const res = appealSentenceToKing(rec.id, world);
    if (res.success) appealsResolved++;
  }

  // 5. Quarterly Realm Tyranny decay (-1/qtr during lawful stability) & Noble Revolt threshold (>= 65)
  for (const realm of world.realms || []) {
    if ((realm.tyranny || 0) > 0) {
      if ((realm.tyranny || 0) >= 65) {
        // Trigger/escalate noble resistance faction
        const monarch = idx.charById.get(realm.rulerId);
        const realmNobles = (idx.livingByRealm.get(realm.id) || []).filter(
          (c) =>
            c.id !== monarch?.id &&
            !c.isImprisoned &&
            (c.titleTier === 'Duke' || c.titleTier === 'Count')
        );
        if (realmNobles.length > 0) {
          if (!world.factions) world.factions = [];
          const leader = realmNobles[0];
          const existing = world.factions.find((f) => f.leaderId === leader.id || f.name.includes('Liberty'));
          if (!existing) {
            world.factions.push({
              id: `fac_tyranny_${realm.id}_${world.currentYear}`,
              leaderId: leader.id,
              name: `Barons' Liberty League (${realm.name})`,
              members: realmNobles.slice(0, 3).map((n) => n.id),
              ultimatumIssued: true,
            });
          } else {
            existing.ultimatumIssued = true;
          }
        }
      }
      realm.tyranny = Math.max(0, (realm.tyranny || 0) - 1);
    }
  }

  return {
    crimesSpawned: emergence.spawned,
    coldCasesSolved,
    trialsHeld,
    appealsResolved,
  };
}

// ============================================================================
// 7. KINSHIP DETECTION & MARRIAGE LEGALITY (BLOOD RELATIVES, FOREIGN, ROYAL)
// ============================================================================

export type KinshipKind =
  | 'Parent/Child'
  | 'Step-Parent/Child'
  | 'Sibling'
  | 'Avuncular'
  | 'First Cousin'
  | 'Same-House Kin'
  | 'Unrelated';

export interface MarriageLegalityCheck {
  allowed: boolean;
  kinship: KinshipKind;
  isBloodRelative: boolean;
  isCloseKin: boolean;
  isForeign: boolean;
  isRoyalMatch: boolean;
  reason?: string;
}

export function detectKinshipRelation(
  charA: Character,
  charB: Character,
  world: WorldState,
  charById?: Map<string, Character>
): KinshipKind {
  if (
    charA.knownFatherId === charB.id ||
    charA.motherId === charB.id ||
    charB.knownFatherId === charA.id ||
    charB.motherId === charA.id ||
    (charA.children || []).includes(charB.id) ||
    (charB.children || []).includes(charA.id)
  ) {
    return 'Parent/Child';
  }
  const byId = charById || new Map(world.characters.map((c) => [c.id, c]));
  const isParentSpouseOrEx = (child: Character, cand: Character): boolean => {
    for (const pId of [child.knownFatherId, child.motherId]) {
      if (!pId) continue;
      const p = byId.get(pId);
      if (!p) continue;
      if (p.spouseId === cand.id || p.formerSpouseIds?.includes(cand.id)) return true;
      if (cand.formerSpouseIds?.includes(pId) || cand.spouseId === pId) return true;
    }
    return false;
  };
  if (isParentSpouseOrEx(charA, charB) || isParentSpouseOrEx(charB, charA)) {
    return 'Step-Parent/Child';
  }
  const shareFather = Boolean(charA.knownFatherId && charA.knownFatherId === charB.knownFatherId);
  const shareMother = Boolean(charA.motherId && charA.motherId === charB.motherId);
  if (shareFather || shareMother) {
    return 'Sibling';
  }

  const parentsA = [charA.knownFatherId, charA.motherId].filter(Boolean) as string[];
  const parentsB = [charB.knownFatherId, charB.motherId].filter(Boolean) as string[];

  for (const pId of parentsA) {
    const p = byId.get(pId);
    if (p && ((p.knownFatherId && p.knownFatherId === charB.knownFatherId) || (p.motherId && p.motherId === charB.motherId))) {
      return 'Avuncular';
    }
  }
  for (const pId of parentsB) {
    const p = byId.get(pId);
    if (p && ((p.knownFatherId && p.knownFatherId === charA.knownFatherId) || (p.motherId && p.motherId === charA.motherId))) {
      return 'Avuncular';
    }
  }

  const gpA = new Set<string>();
  for (const pId of parentsA) {
    const p = byId.get(pId);
    if (p?.knownFatherId) gpA.add(p.knownFatherId);
    if (p?.motherId) gpA.add(p.motherId);
  }
  for (const pId of parentsB) {
    const p = byId.get(pId);
    if ((p?.knownFatherId && gpA.has(p.knownFatherId)) || (p?.motherId && gpA.has(p.motherId))) {
      return 'First Cousin';
    }
  }

  if (charA.houseName && charB.houseName && charA.houseName.toLowerCase() === charB.houseName.toLowerCase()) {
    return 'Same-House Kin';
  }

  return 'Unrelated';
}

export interface MarriageHindranceResult {
  hindered: boolean;
  blocked: boolean;
  blockingTrait?: string;
  hinderingTraits: string[];
  eagernessMultiplier: number;
  prospectPenalty: number;
  reason?: string;
}

export function evaluateMarriageHindrance(char: Character): MarriageHindranceResult {
  const traits = collectAllCharacterTraits(char);
  const lowerSet = new Set(traits.map((t) => t.toLowerCase()));

  const hinderingTraits: string[] = [];
  let blocked = false;
  let blockingTrait: string | undefined;

  if (char.isMonk) {
    blocked = true;
    blockingTrait = 'Monastic Vows';
    hinderingTraits.push('Monastic Vows');
  }

  const hardBlockList: Array<[string, string]> = [
    ['celibate', 'Celibate'],
    ['incapable', 'Incapable'],
    ['bubonic plague', 'Bubonic Plague'],
    ['eunuch', 'Eunuch'],
  ];
  for (const [key, label] of hardBlockList) {
    if (lowerSet.has(key)) {
      blocked = true;
      blockingTrait = blockingTrait || label;
      hinderingTraits.push(label);
    }
  }

  // Traits that cause a noble to avoid seeking marriage autonomously
  const avoidanceTraits: Array<[string, string, number]> = [
    ['leprous', 'Leprous', -45],
    ['reclusive', 'Reclusive', -20],
  ];
  let prospectPenalty = 0;
  let eagernessMultiplier = 1.0;

  for (const [key, label, pen] of avoidanceTraits) {
    if (lowerSet.has(key)) {
      hinderingTraits.push(label);
      prospectPenalty += pen;
      eagernessMultiplier = 0;
    }
  }

  if (blocked) {
    eagernessMultiplier = 0;
  }

  // Reluctance / social stigma traits that hinder eagerness & marriage acceptance
  const softHindrances: Array<[string, string, number, number]> = [
    ['chaste', 'Chaste', 0.62, -8],
    ['shy', 'Shy', 0.74, -6],
    ['paranoid', 'Paranoid', 0.76, -8],
    ['melancholic', 'Melancholic', 0.78, -6],
    ['great pox', 'Great Pox', 0.55, -24],
    ['inbred', 'Inbred', 0.65, -22],
    ['hideous', 'Hideous', 0.68, -18],
    ['disfigured', 'Disfigured', 0.78, -14],
    ['ugly', 'Ugly', 0.88, -8],
    ['lunatic', 'Lunatic', 0.65, -18],
    ['possessed', 'Possessed', 0.65, -18],
    ['excommunicated', 'Excommunicated', 0.72, -22],
    ['kinslayer', 'Kinslayer', 0.76, -18],
    ['familial kinslayer', 'Familial Kinslayer', 0.82, -12],
    ['infirm', 'Infirm', 0.75, -12],
  ];

  for (const [key, label, mult, pen] of softHindrances) {
    if (lowerSet.has(key)) {
      hinderingTraits.push(label);
      prospectPenalty += pen;
      if (eagernessMultiplier > 0) {
        eagernessMultiplier *= mult;
      }
    }
  }

  // Positive dynasty/romance traits offset mild shyness/reluctance
  if (eagernessMultiplier > 0) {
    if (lowerSet.has('lustful')) eagernessMultiplier *= 1.35;
    if (lowerSet.has('gregarious')) eagernessMultiplier *= 1.18;
    if (lowerSet.has('fecund')) eagernessMultiplier *= 1.15;
    if (lowerSet.has('ambitious')) eagernessMultiplier *= 1.15;
  }

  const hindered =
    blocked ||
    lowerSet.has('leprous') ||
    lowerSet.has('reclusive') ||
    eagernessMultiplier < 0.35;

  const reason = blocked
    ? `${blockingTrait} forbids marital union.`
    : hindered
    ? `Hindered by ${hinderingTraits.slice(0, 2).join(' & ')}.`
    : undefined;

  return {
    hindered,
    blocked,
    blockingTrait,
    hinderingTraits,
    eagernessMultiplier: Math.max(0, Math.min(1.5, eagernessMultiplier)),
    prospectPenalty,
    reason,
  };
}

export function isLandedNobleCharacter(
  char: Character,
  world: WorldState,
  idx?: WorldTickIndex
): boolean {
  if (!char || char.isAlive === false || char.age < 18) return false;
  if (char.titleTier === 'Commoner') return false;
  const hasNobleStanding =
    char.isNobleHouse !== false ||
    ['Emperor', 'King', 'Duke', 'Count', 'Baron'].includes(char.titleTier || '');
  if (!hasNobleStanding) return false;

  if (
    char.role === 'Monarch' ||
    char.role === 'Vassal Duke' ||
    char.role === 'Vassal Count' ||
    char.role === 'Vassal Baron'
  ) {
    return true;
  }

  if ((char.heldHoldingIds?.length || 0) > 0) return true;
  if (idx) {
    if (idx.realmByRulerId.has(char.id)) return true;
    if ((idx.burgsByOwner.get(char.id)?.length || 0) > 0) return true;
  } else {
    if ((world.realms || []).some((r) => r.rulerId === char.id)) return true;
    if ((world.burgs || []).some((b) => b.ownerId === char.id)) return true;
  }
  if ((world.counties || []).some((ct) => ct.rulerId === char.id)) return true;
  return false;
}

export function checkMarriageLegality(
  charA: Character,
  charB: Character,
  world: WorldState,
  charById?: Map<string, Character>
): MarriageLegalityCheck {
  const kinship = detectKinshipRelation(charA, charB, world, charById);
  const isBloodRelative = kinship !== 'Unrelated' && kinship !== 'Step-Parent/Child';
  const isCloseKin =
    kinship === 'Parent/Child' ||
    kinship === 'Step-Parent/Child' ||
    kinship === 'Sibling' ||
    kinship === 'Avuncular';
  const isForeign = charA.realmId !== charB.realmId;
  const isRoyalMatch =
    isCharacterRoyalLineage(charA, world) ||
    isCharacterRoyalLineage(charB, world) ||
    charA.titleTier === 'King' ||
    charA.titleTier === 'Emperor' ||
    charB.titleTier === 'King' ||
    charB.titleTier === 'Emperor';

  if (!charA.isAlive || !charB.isAlive || charA.id === charB.id) {
    return { allowed: false, kinship, isBloodRelative, isCloseKin, isForeign, isRoyalMatch, reason: 'Both parties must be living distinct nobles.' };
  }
  if (charA.age < 18 || charB.age < 18) {
    return { allowed: false, kinship, isBloodRelative, isCloseKin, isForeign, isRoyalMatch, reason: 'Both nobles must be age 18 or older to wed.' };
  }
  const hasLivingSpouse = (c: Character) => {
    if (!c.spouseId) return false;
    const sp = charById ? charById.get(c.spouseId) : world.characters.find((x) => x.id === c.spouseId);
    return Boolean(sp && sp.isAlive !== false);
  };
  if (hasLivingSpouse(charA) || hasLivingSpouse(charB)) {
    return { allowed: false, kinship, isBloodRelative, isCloseKin, isForeign, isRoyalMatch, reason: 'One of the nobles is already wed.' };
  }
  if (charA.isMonk || charB.isMonk) {
    return { allowed: false, kinship, isBloodRelative, isCloseKin, isForeign, isRoyalMatch, reason: 'Monastic vows forbid marriage.' };
  }
  const hindA = evaluateMarriageHindrance(charA);
  const hindB = evaluateMarriageHindrance(charB);
  if (hindA.blocked || hindB.blocked) {
    return {
      allowed: false,
      kinship,
      isBloodRelative,
      isCloseKin,
      isForeign,
      isRoyalMatch,
      reason: hindA.blocked ? (hindA.reason || 'Marriage barred by personal condition.') : (hindB.reason || 'Marriage barred by personal condition.'),
    };
  }

  if (kinship === 'Parent/Child' || kinship === 'Step-Parent/Child') {
    return {
      allowed: false,
      kinship,
      isBloodRelative,
      isCloseKin,
      isForeign,
      isRoyalMatch,
      reason:
        kinship === 'Step-Parent/Child'
          ? 'Step-parent and former-parent-spouse unions are forbidden across all realms.'
          : 'Parent/Child unions are strictly forbidden across all realms.',
    };
  }

  const consanguinity = world.realmLaws?.consanguinity || 'Unrestricted';
  const foreignLaw = world.realmLaws?.foreignMarriage || 'Open Alliances';

  if (consanguinity === 'Strict Exogamy' && isBloodRelative) {
    return {
      allowed: false,
      kinship,
      isBloodRelative,
      isCloseKin,
      isForeign,
      isRoyalMatch,
      reason: `Forbidden by Strict Exogamy Law (${kinship} union barred).`,
    };
  }
  if (consanguinity === 'Close-Kin Forbidden' && isCloseKin) {
    return {
      allowed: false,
      kinship,
      isBloodRelative,
      isCloseKin,
      isForeign,
      isRoyalMatch,
      reason: `Forbidden by Close-Kin Law (${kinship} union barred).`,
    };
  }

  if (isForeign) {
    if (foreignLaw === 'Domestic Only') {
      return {
        allowed: false,
        kinship,
        isBloodRelative,
        isCloseKin,
        isForeign,
        isRoyalMatch,
        reason: 'Forbidden by Domestic-Only Marriage Law (foreign unions barred).',
      };
    }
    if (foreignLaw === 'Royal Permission Only' && !isRoyalMatch && charA.titleTier !== 'Duke' && charB.titleTier !== 'Duke') {
      return {
        allowed: false,
        kinship,
        isBloodRelative,
        isCloseKin,
        isForeign,
        isRoyalMatch,
        reason: 'Foreign marriages are restricted to Royal & Ducal houses under current Crown Law.',
      };
    }
  }

  return { allowed: true, kinship, isBloodRelative, isCloseKin, isForeign, isRoyalMatch };
}

// ============================================================================
// 8. DYNASTIC ESTATE PROBATE & EQUAL COLLATERAL INHERITANCE
// ============================================================================

export function distributeInheritanceTreasury(deceased: Character, world: WorldState): void {
  if (!deceased) return;
  const rawTreasury = Math.round((deceased.treasury || 0) * 10) / 10;
  if (rawTreasury <= 0) {
    deceased.treasury = 0;
    return;
  }

  const allChars = world.characters || [];
  const intGross = Math.floor(rawTreasury);
  const frac = Math.round((rawTreasury - intGross) * 10) / 10;

  const realm = world.realms?.find((r) => r.id === deceased.realmId);
  const liege = deceased.liegeId
    ? allChars.find((c) => c.id === deceased.liegeId && c.isAlive !== false && c.id !== deceased.id)
    : undefined;
  const fallbackMonarch =
    realm && realm.rulerId !== deceased.id
      ? allChars.find((c) => c.id === realm.rulerId && c.isAlive !== false)
      : undefined;

  const payReliefOrEscheat = (amt: number) => {
    if (amt <= 0) return;
    if (liege) {
      liege.treasury = Math.round(((liege.treasury || 0) + amt) * 10) / 10;
    } else if (realm) {
      realm.treasury = Math.round(((realm.treasury || 0) + amt) * 10) / 10;
      recordRealmBudgetExtra(realm, world, 'scutageAndAidsIncome', amt);
    } else if (fallbackMonarch) {
      fallbackMonarch.treasury = Math.round(((fallbackMonarch.treasury || 0) + amt) * 10) / 10;
    }
  };

  const homeBurg =
    world.burgs?.find((b) => b.id === deceased.heldHoldingIds?.[0]) ||
    world.burgs?.find((b) => b.ownerId === deceased.id) ||
    world.burgs?.find((b) => b.id === realm?.capitalBurgId) ||
    world.burgs?.find((b) => b.stateId === deceased.realmId);

  const payAlmsToHomeBurg = (amt: number) => {
    if (amt <= 0) return;
    if (homeBurg) {
      const nextBurgBal = Math.round(((homeBurg.treasury || 0) + amt) * 10) / 10;
      homeBurg.treasury = nextBurgBal;
      const bMarket = world.economy?.burgMarkets?.[homeBurg.id];
      if (bMarket) bMarket.treasury = nextBurgBal;
    } else {
      payReliefOrEscheat(amt);
    }
  };

  if (intGross === 0) {
    payAlmsToHomeBurg(frac);
    deceased.treasury = 0;
    return;
  }

  const relief = Math.floor(intGross * 0.15);
  const alms = Math.floor(intGross * 0.10);
  const netEstate = intGross - relief - alms;

  payReliefOrEscheat(relief);
  payAlmsToHomeBurg(Math.round((alms + frac) * 10) / 10);

  if (netEstate <= 0) {
    deceased.treasury = 0;
    return;
  }

  const isEligibleLiving = (c: Character) =>
    c.isAlive !== false && c.id !== deceased.id && !c.isMonk && !c.isBanished;

  const isDirectChild = (c: Character) =>
    c.knownFatherId === deceased.id ||
    c.motherId === deceased.id ||
    (deceased.children || []).includes(c.id);

  const allChildrenOfDeceased = allChars.filter((c) => c.id !== deceased.id && isDirectChild(c));
  const livingChildren = allChildrenOfDeceased.filter(isEligibleLiving);

  if (livingChildren.length > 0) {
    const spouse = deceased.spouseId
      ? allChars.find((c) => c.id === deceased.spouseId && c.isAlive !== false && c.id !== deceased.id)
      : undefined;
    const dower = spouse ? Math.floor(netEstate * 0.20) : 0;
    if (spouse && dower > 0) {
      spouse.treasury = Math.round(((spouse.treasury || 0) + dower) * 10) / 10;
    }

    const childrenPool = netEstate - dower;
    const primaryChild =
      livingChildren.find((c) => c.id === deceased.heirId) ||
      [...livingChildren].sort((a, b) => (b.age || 0) - (a.age || 0) || a.id.localeCompare(b.id))[0];
    const orderedChildren = [
      primaryChild,
      ...livingChildren.filter((c) => c.id !== primaryChild.id),
    ];

    const totalShares = orderedChildren.reduce((s, c) => s + (c.id === primaryChild.id ? 2 : 1), 0);
    const unit = Math.floor(childrenPool / totalShares);
    let distributed = 0;
    const payouts = orderedChildren.map((c) => {
      const share = unit * (c.id === primaryChild.id ? 2 : 1);
      distributed += share;
      return share;
    });
    let rem = childrenPool - distributed;
    for (let idx = 0; idx < orderedChildren.length && rem > 0; idx++) {
      payouts[idx] += 1;
      rem -= 1;
    }
    orderedChildren.forEach((c, idx) => {
      c.treasury = Math.round(((c.treasury || 0) + payouts[idx]) * 10) / 10;
    });

    deceased.treasury = 0;
    return;
  }

  const childIds = new Set(allChildrenOfDeceased.map((c) => c.id));
  const tier1Grandchildren = allChars.filter(
    (c) =>
      isEligibleLiving(c) &&
      ((c.knownFatherId && childIds.has(c.knownFatherId)) || (c.motherId && childIds.has(c.motherId)))
  );

  const sharesParentWithDeceased = (c: Character) =>
    Boolean(
      (deceased.knownFatherId && c.knownFatherId === deceased.knownFatherId) ||
        (deceased.motherId && c.motherId === deceased.motherId)
    );
  const allSiblings = allChars.filter((c) => c.id !== deceased.id && sharesParentWithDeceased(c));
  const tier2Siblings = allSiblings.filter(isEligibleLiving);

  const siblingIds = new Set(allSiblings.map((s) => s.id));
  const tier3NiecesNephews = allChars.filter(
    (c) =>
      isEligibleLiving(c) &&
      ((c.knownFatherId && siblingIds.has(c.knownFatherId)) || (c.motherId && siblingIds.has(c.motherId)))
  );

  const tier4Parents = allChars.filter(
    (c) => isEligibleLiving(c) && (c.id === deceased.knownFatherId || c.id === deceased.motherId)
  );

  const houseNorm = (deceased.houseName || '').trim().toLowerCase();
  const tier5HouseKin =
    houseNorm && houseNorm !== 'commoner'
      ? allChars.filter(
          (c) =>
            isEligibleLiving(c) &&
            c.realmId === deceased.realmId &&
            (c.houseName || '').trim().toLowerCase() === houseNorm
        )
      : [];

  const chosenTier =
    tier1Grandchildren.length > 0
      ? tier1Grandchildren
      : tier2Siblings.length > 0
      ? tier2Siblings
      : tier3NiecesNephews.length > 0
      ? tier3NiecesNephews
      : tier4Parents.length > 0
      ? tier4Parents
      : tier5HouseKin;

  if (chosenTier.length > 0) {
    const uniqueRecipients = Array.from(new Map(chosenTier.map((c) => [c.id, c])).values()).sort(
      (a, b) => (b.age || 0) - (a.age || 0) || a.id.localeCompare(b.id)
    );
    const each = Math.floor(netEstate / uniqueRecipients.length);
    const rem = netEstate % uniqueRecipients.length;
    uniqueRecipients.forEach((recipient, idx) => {
      const share = each + (idx < rem ? 1 : 0);
      if (share > 0) {
        recipient.treasury = Math.round(((recipient.treasury || 0) + share) * 10) / 10;
      }
    });
  } else {
    payReliefOrEscheat(netEstate);
  }

  deceased.treasury = 0;
}
