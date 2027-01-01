import { pushHistoricalEvent } from "./canonicalLedgerEngine";
import {
  Burg,
  Character,
  CourtJurisdiction,
  CrimeRecord,
  DeathCategory,
  EvidenceStrength,
  ExecutionMethod,
  HouseFeud,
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
import {
  createDiceRng,
  rollDiceCheck,
  rollOpposedSkillCheck,
  statToDiceModifier,
  type DiceOutcomeTier,
  type DiceRollMode,
} from './diceEngine';
import { recordRealmBudgetExtra } from './economyEngine';
import { isCharacterRoyalLineage, type RoyalLineageLookup } from './fantasyTables';
import { formatCharacterDisplayName, maybeAwardEpithet, recordCharacterMemory } from './personalityEngine';
import { collectAllCharacterTraits } from './v17TraitDB';
import { recordCausalEdge } from './causalGraphEngine';
import {
  evaluatePrecedentDeviationCost,
  recordCourtPrecedentAndPersona,
} from './institutionalMemoryEngine';
import { autoEnfeoffExcessHoldings, recalculateFeudalDemesne } from './feudalEngine';
import { isValidNobleHouseName, sanitizeHouseName } from './namingEngine';
import { ReligionEngine } from './religion/religionEngine';
import { checkDesecration } from './religion/beliefSystemEngine';
import { CultureEngine } from './culture/cultureEngine';
import { evaluatePersonalDecisionAlignment } from './religion/religionDynamicsEngine';
import {
  applyEventAppraisal,
  evaluateDispositionBias,
  recordBehaviorChannel,
} from './dispositionEngine';
import { counterUnit, nextDeterministicId, worldRand } from './proceduralDepthCore';
import { registerDopplerWave } from './consequenceDensityEngine';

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
  rng?: () => number,
  executionMethod?: ExecutionMethod
): { cause: string; category: DeathCategory } {
  let _drawIdx = 0;
  const draw =
    rng ||
    (() =>
      counterUnit(
        'death_cause',
        context,
        char.id,
        char.deathYear || char.age || 0,
        _drawIdx++
      ));
  const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(draw() * arr.length)] ?? arr[0];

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
    if (char.gender === 'female' && char.age >= 18 && char.age <= 42 && char.spouseId && draw() < 0.18) {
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
  if (healthTraits.includes('Severely Injured') && draw() < 0.55) {
    return { cause: 'Putrid Wound Fever', category: 'Disease & Illness' };
  }

  if (char.age < 52) {
    const roll = draw();
    if (char.gender === 'female' && char.age >= 18 && char.age <= 40 && char.spouseId && roll < 0.16) {
      return { cause: pick(CHILDBED_DEATHS), category: 'Disease & Illness' };
    }
    if (roll < 0.78) {
      return { cause: pick(DISEASE_DEATHS), category: 'Disease & Illness' };
    }
    return { cause: pick(ACCIDENT_DEATHS), category: 'Accident & Misfortune' };
  }

  if (char.age < 65) {
    return draw() < 0.52
      ? { cause: pick(DISEASE_DEATHS), category: 'Disease & Illness' }
      : { cause: pick(OLD_AGE_DEATHS), category: 'Old Age & Natural Decline' };
  }

  return draw() < 0.25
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

export function isSubjectWithinDucalDomain(
  duke: Character,
  subject: Character,
  world: WorldState,
  idx?: WorldTickIndex
): boolean {
  if (!duke.isAlive || !subject.isAlive || duke.id === subject.id) return false;
  if (duke.realmId !== subject.realmId) return false;

  if (subject.liegeId === duke.id || duke.vassalIds?.includes(subject.id)) return true;

  const ducalCountyIds = new Set<string>();
  const charById = idx?.charById;
  for (const ct of world.counties || []) {
    if (ct.realmId !== duke.realmId) continue;
    if (ct.rulerId === duke.id) {
      ducalCountyIds.add(ct.id);
      continue;
    }
    const ctLord = ct.rulerId
      ? charById
        ? charById.get(ct.rulerId)
        : world.characters.find((c) => c.id === ct.rulerId)
      : undefined;
    if (ctLord?.liegeId === duke.id) {
      ducalCountyIds.add(ct.id);
    }
  }

  if (subject.countyId && ducalCountyIds.has(subject.countyId)) return true;

  if (subject.liegeId) {
    const liege = charById
      ? charById.get(subject.liegeId)
      : world.characters.find((c) => c.id === subject.liegeId);
    if (liege && (liege.liegeId === duke.id || (liege.countyId && ducalCountyIds.has(liege.countyId)))) {
      return true;
    }
  }

  const ownedBurgs = idx ? idx.burgsByOwner.get(subject.id) : undefined;
  const homeBurg = subject.homeBurgId && idx ? idx.burgById.get(subject.homeBurgId) : undefined;
  const subjectBurg =
    (ownedBurgs && ownedBurgs[0]) ||
    homeBurg ||
    (!idx ? (world.burgs || []).find((b) => b.ownerId === subject.id || b.id === subject.homeBurgId) : undefined);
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
        'Oubliette',
        'Penal Labor',
        'Penal Conscription',
        'Title Revocation',
        'Banishment',
        'Outlawry',
        'Mutilation / Blinding',
        'Branding & Pillory',
        'Flogging / Whipping',
        'Fine & Confiscation',
        'Wergild / Fine',
        'Demand Hostage',
        'House Arrest',
        'Monastic Confinement',
        'Public Penance',
        'Pilgrimage Penance',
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
          ? [
              'Public Penance',
              'Pilgrimage Penance',
              'Monastic Confinement',
              'Branding & Pillory',
              'Fine & Confiscation',
              'Banishment',
              'Outlawry',
              'Execution',
            ]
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
          ? [
              'Execution',
              'Penal Conscription',
              'Flogging / Whipping',
              'Branding & Pillory',
              'Mutilation / Blinding',
              'Imprisonment',
              'Fine & Confiscation',
              'Stocks / Strip Title',
              'Outlawry',
            ]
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
        'Oubliette',
        'Penal Labor',
        'Mutilation / Blinding',
        'Flogging / Whipping',
        'Branding & Pillory',
        'Fine & Confiscation',
        'Wergild / Fine',
        'Banishment',
        'Outlawry',
        'House Arrest',
        'Monastic Confinement',
        'Pilgrimage Penance',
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
      allowedSentences: [
        'Penal Labor',
        'Wergild / Fine',
        'Flogging / Whipping',
        'Branding & Pillory',
        'Stocks / Strip Title',
        'Public Penance',
        'Pilgrimage Penance',
        'Imprisonment',
        'Banishment',
        'Outlawry',
      ],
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
      pushHistoricalEvent(world, {
        id: nextDeterministicId(world, 'hist_extrad'),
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
      const compiledRel = accusedRealm
        ? ReligionEngine.getCompiledReligion(world, accusedRealm.religionId || accusedRealm.religion)
        : undefined;
      const headTitle = compiledRel?.headTitle || 'High Prelate';
      const relName = compiledRel?.name || accusedRealm?.religion || 'the Faith';
      const rawRel = (world.religions || []).find(
        (r) => r.id === accusedRealm?.religionId || r.name === accusedRealm?.religion
      );
      const zeal = rawRel?.zealousness ?? 55;
      const est = accusedRealm ? world.estatesByRealm?.[accusedRealm.id] : undefined;
      const clergyLoyalty = est?.estates?.Clergy?.loyalty ?? 55;

      // Feed organically through the unified SacredBoundary Desecration Engine & Canon Law dossier
      const sacrilegeAdd = Math.max(8, Math.round(gravity * 3.8 * (0.75 + zeal / 140)));
      if (accusedRealm) {
        const capBurg = accusedRealm.capitalBurgId
          ? (world.burgs || []).find((b) => b.id === accusedRealm.capitalBurgId)
          : undefined;
        const crimeIdStr = getCrimeDefinition(crimeIdOrLabel)?.id || '';
        const isSanctuary = /sanctuary|sacrilege/.test(crimeIdStr);
        const realRelic = (world.sacredRelics || []).find(
          (sr) => sr.holderRealmId === accusedRealm.id || sr.originReligionId === accusedRealm.religionId
        );
        if (isSanctuary && realRelic && /theft|sacrilege/i.test(crimeLabel)) {
          realRelic.isStolen = true;
          realRelic.lastCapturedYear = world.currentYear || 1042;
          if (!world.numinousEvents) world.numinousEvents = [];
          world.numinousEvents.push({
            id: `num_relic_${world.currentYear}_${realRelic.id}`,
            year: world.currentYear || 1042,
            kind: 'relic_transfer',
            actorId: accused.id,
            actorName: accused.name,
            systemId: `bs_${realRelic.originReligionId}`,
            systemName: realRelic.originReligionName,
            burgName: capBurg?.name,
            summary: `${realRelic.name} was seized in a furta sacra dispute involving ${accused.name}.`,
          });
        }
        const desec = checkDesecration(
          world,
          accused,
          isSanctuary ? 'sanctuary_breach' : crimeIdStr || 'sacrilege',
          isSanctuary && capBurg ? 'PLACE' : 'ACTION',
          isSanctuary && capBurg ? capBurg.id : 'sanctuary_breach',
          capBurg,
          `accused of ${crimeLabel}${realRelic && /sacrilege|theft/i.test(crimeLabel) ? ` involving ${realRelic.name}` : ''} before ${judge.name}`
        );
        if (!desec.triggered) {
          ReligionEngine.recordClericalSacrilege(
            accusedRealm.id,
            sacrilegeAdd,
            `accused of ${crimeLabel} before ${judge.name}`,
            world
          );
        }
        accusedRealm.isExcluded = Boolean(accusedRealm.isExcluded || accusedRealm.clericalDossier?.isExcommunicated);
      }
      if (est) {
        const loyHit = Math.max(5, Math.round(gravity * 2.2));
        est.estates.Clergy.loyalty = Math.max(0, est.estates.Clergy.loyalty - loyHit);
      }

      const ecclCheck = rollDiceCheck({
        statName: 'Sacred Censure',
        modifier:
          Math.round((gravity - 6) * 0.9) +
          Math.round((zeal - 55) / 22) +
          Math.round((45 - clergyLoyalty) / 22) -
          Math.round(((accused.piety || 0) - 60) / 80),
        dc: 18,
        rng: createDiceRng(`mon_eccl_${world.settings?.seed || 'w'}_${accused.id}_${world.currentYear}_${world.month || 1}`),
      });

      if (ecclCheck.tier === 'critical_success' && gravity >= 9 && zeal >= 55) {
        const spanYears = 2 + Math.floor(worldRand(world, 'justice_interdict', accused.id, 'span') * 4);
        accused.isExcommunicated = true;
        accused.excommunicatedYear = world.currentYear;
        if (accusedRealm) {
          accusedRealm.interdictUntilYear = Math.max(accusedRealm.interdictUntilYear || 0, world.currentYear + spanYears);
          const dossier = accusedRealm.clericalDossier ?? (accusedRealm.clericalDossier = { sacrilegePoints: sacrilegeAdd });
          dossier.isExcommunicated = true;
          dossier.excommunicatedUntilYear = world.currentYear + spanYears + 2;
          dossier.interdictActive = true;
          dossier.interdictSinceYear = world.currentYear;
          dossier.interdictSinceMonth = world.month || 1;
        }
        const summary = `ECCLESIASTICAL CENSURE: Outraged by ${crimeLabel} (${ecclCheck.summary}), ${judge.name} and the ${headTitle} placed ${accused.name} outside ${relName} communion and laid a ${spanYears}-year interdict on ${accusedRealm?.name || 'the Crown'}!`;
        pushHistoricalEvent(world, {
          id: nextDeterministicId(world, 'hist_interdict'),
          year: world.currentYear,
          title: `${headTitle}'s Interdict & Excommunication: ${accused.name}`,
          category: 'Religious Schism',
          description: summary,
          primaryActorId: judge.id,
          secondaryActorId: accused.id,
          realmId: accused.realmId,
        });
        return { arrested: false, outcome: 'monarch_immunity', summary };
      }

      const summary = `CANONICAL INQUIRY: Lower courts cannot try Sovereign ${accused.name} for ${crimeLabel}; ${judge.name} referred the grievance (+${sacrilegeAdd} sacrilege) to the ${headTitle} of ${relName} (${ecclCheck.summary}).`;
      pushHistoricalEvent(world, {
        id: nextDeterministicId(world, 'hist_canon_inq'),
        year: world.currentYear,
        title: `Clerical Referral Against ${accused.name}: ${crimeLabel}`,
        category: 'Religious Schism',
        description: summary,
        primaryActorId: judge.id,
        secondaryActorId: accused.id,
        realmId: accused.realmId,
      });
      return { arrested: false, outcome: 'monarch_immunity', summary };
    }

    // Escalate Vassal Deposition Faction or Regicide Plot for severe Monarch crimes (procedurally named)
    if (!world.factions) world.factions = [];
    const capName = accusedRealm
      ? (world.burgs || []).find((b) => b.id === accusedRealm.capitalBurgId)?.name || accusedRealm.name
      : 'the Realm';
    const depChoices = [
      `League to Depose ${accused.name}`,
      `House ${judge.houseName || 'Magnate'}'s Remonstrance`,
      `Baronial Covenant of ${capName}`,
    ];
    let depFaction = world.factions.find(
      (f) => f.leaderId === judge.id || f.members.includes(judge.id) || f.name.includes(accused.name)
    );
    if (!depFaction) {
      depFaction = {
        id: nextDeterministicId(world, 'fac_depose'),
        leaderId: judge.id,
        name: depChoices[(Math.abs(accused.name.length + world.currentYear)) % depChoices.length],
        members: [judge.id],
        ultimatumIssued: gravity >= 8,
      };
      world.factions.push(depFaction);
    } else {
      if (!depFaction.members.includes(judge.id)) depFaction.members.push(judge.id);
      if (gravity >= 8) depFaction.ultimatumIssued = true;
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
    pushHistoricalEvent(world, {
      id: nextDeterministicId(world, 'hist_monarch_imm'),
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
      let fac = world.factions.find((f) => f.leaderId === accused.id || f.members.includes(accused.id));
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
      pushHistoricalEvent(world, {
        id: nextDeterministicId(world, 'hist_resist'),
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

    // Flight into Exile / Cathedral Sanctuary on severe charges (contested Intrigue vs Bailiff Martial)
    if (gravity >= 6 && (isCravenTrait || (accused.baseIntrigue || 8) >= 12)) {
      const flightRoll = rollOpposedSkillCheck({
        actorStatName: 'Evasion',
        actorMod: statToDiceModifier(accused.baseIntrigue) + (isCravenTrait ? 2 : 0),
        opponentStatName: 'Watch',
        opponentMod: statToDiceModifier(judge.baseMartial) + 2,
      });
      if (flightRoll.actorWon) {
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
    }
  } else if (gravity >= 6) {
    const lowFlightRoll = rollOpposedSkillCheck({
      actorStatName: 'Evasion',
      actorMod: statToDiceModifier(accused.baseIntrigue) - 1,
      opponentStatName: 'Watch',
      opponentMod: statToDiceModifier(judge.baseMartial) + 4,
    });
    if (lowFlightRoll.actorWon) {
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
  const boltsToSanctuary = worldRand(world, 'justice_sanctuary', accused.id, crimeLabel) < 0.6;

  if (!boltsToSanctuary) {
    accused.isBanished = true;
    if (getCharacterSocialTier(accused, world) === 'high_noble') {
      accused.role = 'Exiled Claimant';
    }
    const traits = accused.v17Traits || [];
    if (!traits.includes('Exiled')) traits.push('Exiled');
    accused.v17Traits = traits;
    const summary = `${accused.name} slipped past city watchmen and fled into foreign exile before answering for ${crimeLabel}.`;
    pushHistoricalEvent(world, {
      id: nextDeterministicId(world, 'hist_flee'),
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

  const judgeRealm = (world.realms || []).find((r) => r.id === judge.realmId);
  const rel = ReligionEngine.getCompiledReligion(world, judge.religionId || judgeRealm?.religionId || judgeRealm?.religion);
  const sanctuaryNoun = rel?.sanctuaryNoun || 'sacred sanctuary';
  const est = world.estatesByRealm?.[judge.realmId];
  if (effectiveChoice === 'respect') {
    if (est) {
      est.estates.Clergy.loyalty = Math.min(100, est.estates.Clergy.loyalty + 10);
    }
    accused.isMonk = true;
    accused.isBanished = true;
    if (accused.courtPosition) accused.courtPosition.orbit = 'NONE';
    const summary = `RIGHT OF SANCTUARY RESPECTED: ${accused.name} bolted to the ${sanctuaryNoun} and took forced monastic exile; ${rel?.clergyPlural || 'clergy'} commended ${judge.name} (+10 Clergy Loyalty).`;
    pushHistoricalEvent(world, {
      id: nextDeterministicId(world, 'hist_sanct_resp'),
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

  // Storm the Sanctuary!
  const breachMult = rel?.sanctuaryBreachMult ?? 1.0;
  const opinionHit = Math.round(35 * breachMult);
  if (est) {
    est.estates.Clergy.loyalty = Math.max(0, est.estates.Clergy.loyalty - Math.round(20 * breachMult));
  }
  for (const ch of world.characters || []) {
    if (
      ch.isAlive &&
      ch.realmId === judge.realmId &&
      (ch.role === 'Court Chaplain' || ch.role === 'High Inquisitor' || ch.isMonk)
    ) {
      if (!ch.opinions) ch.opinions = {};
      ch.opinions[judge.id] = Math.max(-100, (ch.opinions[judge.id] ?? 0) - opinionHit);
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
  const summary = `SANCTUARY VIOLATED: Bailiffs of ${judge.name} stormed the ${sanctuaryNoun} to drag out ${accused.name} (-${opinionHit} Clergy Opinion, Stigma: Violating Sanctuary).`;
  pushHistoricalEvent(world, {
    id: nextDeterministicId(world, 'hist_sanct_storm'),
    year: world.currentYear,
    title: `Sanctuary Violated: ${judge.name} Storms ${sanctuaryNoun}`,
    category: 'Religious Schism',
    description: summary,
    primaryActorId: judge.id,
    secondaryActorId: accused.id,
    realmId: judge.realmId,
  });
  ReligionEngine.recordClericalSacrilege(
    judge.realmId,
    35,
    `storming the ${sanctuaryNoun} to seize ${accused.name}`,
    world
  );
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

  // 6. Base proportionality check + child execution infamy modifier
  let result: LegalityAuditResult;
  if (isJustified) {
    result = {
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
  } else if (courtType === 'Manorial' || isCommonerAccused) {
    result = {
      verdict: 'Civic Abuse',
      tyrannyDelta: 0,
      unrestDelta: 18,
      legalityMultiplier: 1.0,
      reason: `Excessive Manorial Execution (+18 Burg Unrest · 0 Tyranny): Disproportionate death sentence for non-capital ${crimeDef?.label || 'offense'}.`,
    };
  } else {
    result = {
      verdict: 'Tyrannical',
      tyrannyDelta: 15,
      unrestDelta: 6,
      legalityMultiplier: 1.12,
      reason: `Disproportionate Noble Execution (+15 Tyranny): Non-capital offense (${crimeDef?.label || 'misdemeanor'}).`,
    };
  }

  // Executing a minor carries penalties when dictated by the judge's culture or religion (no hard block)
  if (sentence === 'Execution' && (accused.age ?? 18) < 16) {
    const judgeRel = ReligionEngine.getCompiledReligion(
      world,
      judge.religionId || (world.realms || []).find((r) => r.id === judge.realmId)?.religionId
    );
    const judgeRelRaw = (world.religions || []).find((r) => r.id === judgeRel?.id || r.name === judgeRel?.name);
    const crProf = resolveJudicialCultureReligionProfile(judge, accused, world);
    const faithRestrictsMinors =
      judgeRelRaw?.proceduralSpec?.doctrineId === 'pacifist_sanctuary' ||
      Boolean(judgeRelRaw?.proceduralSpec?.tenetIds?.includes('oath_of_nonviolence')) ||
      crProf.isPenitential ||
      crProf.judgeDomainId === 'plague_mercy';
    const culturePrefersMercy = crProf.prefersWergild;
    if (faithRestrictsMinors || culturePrefersMercy) {
      const isInfant = (accused.age ?? 18) < 12;
      const extraTyranny = isNobleAccused ? (isInfant ? 24 : 16) : (isInfant ? 14 : 9);
      const extraUnrest = isInfant ? 16 : 11;
      const sourceLabel = [
        faithRestrictsMinors ? 'faith' : '',
        culturePrefersMercy ? 'culture' : '',
      ].filter(Boolean).join(' & ');
      return {
        verdict: isNobleAccused ? 'Tyrannical' : 'Civic Abuse',
        tyrannyDelta: result.tyrannyDelta + extraTyranny,
        unrestDelta: result.unrestDelta + extraUnrest,
        legalityMultiplier: Math.max(1.25, result.legalityMultiplier),
        reason: `Execution of a Child (age ${accused.age}) violates ${sourceLabel} custom (+${extraTyranny} extra Tyranny, +${extraUnrest} Unrest): ${result.reason}`,
      };
    }
    // Non-prohibited culture/faith: mild political shock rather than hard prohibition
    const shockTyranny = isNobleAccused ? 8 : 4;
    const shockUnrest = isNobleAccused ? 5 : 2;
    return {
      verdict: result.verdict,
      tyrannyDelta: result.tyrannyDelta + shockTyranny,
      unrestDelta: result.unrestDelta + shockUnrest,
      legalityMultiplier: result.legalityMultiplier,
      reason: `Execution of a Minor (age ${accused.age}) (+${shockTyranny} Tyranny, +${shockUnrest} Unrest): ${result.reason}`,
    };
  }

  return result;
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
  else if (sentence === 'Mutilation / Blinding') sentenceBase = -26;
  else if (sentence === 'Title Revocation' || sentence === 'Outlawry') sentenceBase = -24;
  else if (sentence === 'Oubliette' || sentence === 'Stocks / Strip Title') sentenceBase = -21;
  else if (sentence === 'Banishment' || sentence === 'Penal Conscription') sentenceBase = -18;
  else if (sentence === 'Branding & Pillory' || sentence === 'Flogging / Whipping') sentenceBase = -15;
  else if (sentence === 'Imprisonment' || sentence === 'Penal Labor' || sentence === 'Demand Hostage') sentenceBase = -14;
  else if (sentence === 'Monastic Confinement') sentenceBase = -12;
  else if (sentence === 'Wergild / Fine' || sentence === 'Fine & Confiscation' || sentence === 'House Arrest') sentenceBase = -8;
  else if (sentence === 'Pilgrimage Penance') sentenceBase = -4;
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
    (accused.role === 'Court Chaplain' || accused.role === 'High Inquisitor' || accused.isMonk) &&
    !isLawfulCapitalExecution
  ) {
    ReligionEngine.recordClericalSacrilege(
      judge.realmId,
      30,
      `unlawfully executing cleric ${accused.name}`,
      world
    );
  }
  const judgeRelComp = ReligionEngine.getCompiledReligion(world, judge.religionId || (world.realms || []).find((r) => r.id === judge.realmId)?.religionId);
  const judgeRelRaw = (world.religions || []).find((r) => r.id === judgeRelComp?.id || r.name === judgeRelComp?.name);
  const isJudgePacifistFaith =
    judgeRelRaw?.proceduralSpec?.doctrineId === 'pacifist_sanctuary' ||
    Boolean(judgeRelRaw?.proceduralSpec?.tenetIds?.includes('oath_of_nonviolence'));
  if (sentence === 'Execution' && isJudgePacifistFaith) {
    judge.piety = Math.max(0, (judge.piety || 50) - 25);
    ReligionEngine.recordClericalSacrilege(
      judge.realmId,
      15,
      `shedding blood in execution of ${accused.name} against pacifist dogma`,
      world
    );
  }

  if (
    sentence === 'Execution' &&
    isImmediateBloodOrSpouseKin(judge, accused) &&
    !isTreacherousStateCrime &&
    !isLawfulCapitalExecution
  ) {
    maybeAwardEpithet(judge, 'kinslayer', world);
    ReligionEngine.recordClericalSacrilege(
      judge.realmId,
      25,
      `unlawful kinslaying of ${accused.name}`,
      world
    );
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

  if (
    sentence === 'Execution' &&
    !isLawfulCapitalExecution &&
    getCharacterSocialTier(accused, world) !== 'commoner'
  ) {
    registerHouseFeud(
      judge.houseName,
      accused.houseName,
      `unlawful execution of ${accused.name}`,
      undefined,
      world,
      70
    );
  }
}

export function registerHouseFeud(
  houseA: string | undefined,
  houseB: string | undefined,
  reason: string,
  causeEventId: string | undefined,
  world: WorldState,
  severityBoost: number = 65
): void {
  const cleanA = sanitizeHouseName(houseA);
  const cleanB = sanitizeHouseName(houseB);
  const isRealNobleHouse = (name: string): boolean => {
    if (!isValidNobleHouseName(name)) return false;
    if (/^(?:the\s+)?common\s+folk|commoners?|peasantry|burghers?|lowborn|yeomanry/i.test(name)) return false;
    const members = (world.characters || []).filter(
      (c) => sanitizeHouseName(c.houseName).toLowerCase() === name.toLowerCase()
    );
    if (members.length > 0 && members.every((m) => m.isNobleHouse === false)) return false;
    return true;
  };
  if (
    !cleanA ||
    !cleanB ||
    cleanA.toLowerCase() === cleanB.toLowerCase() ||
    !isRealNobleHouse(cleanA) ||
    !isRealNobleHouse(cleanB)
  ) {
    return;
  }

  const [first, second] = cleanA.toLowerCase() <= cleanB.toLowerCase() ? [cleanA, cleanB] : [cleanB, cleanA];
  const curYear = world.currentYear || 1042;
  if (!world.houseFeuds) world.houseFeuds = [];

  const existing = world.houseFeuds.find(
    (f) =>
      f.active !== false &&
      f.houseA.toLowerCase() === first.toLowerCase() &&
      f.houseB.toLowerCase() === second.toLowerCase()
  );

  const livingA = (world.characters || []).filter(
    (c) => c.isAlive && (c.age ?? 18) >= 6 && sanitizeHouseName(c.houseName).toLowerCase() === first.toLowerCase()
  );
  const livingB = (world.characters || []).filter(
    (c) => c.isAlive && (c.age ?? 18) >= 6 && sanitizeHouseName(c.houseName).toLowerCase() === second.toLowerCase()
  );

  const applyInitialAnimosity = (penalty: number): void => {
    for (const a of livingA) {
      if (!a.opinions) a.opinions = {};
      const aWeight = a.role === 'Monarch' || a.titleTier === 'Duke' || a.titleTier === 'King' || a.titleTier === 'Emperor' ? 1.25 : 0.9;
      for (const b of livingB) {
        if (!b.opinions) b.opinions = {};
        const bWeight = b.role === 'Monarch' || b.titleTier === 'Duke' || b.titleTier === 'King' || b.titleTier === 'Emperor' ? 1.25 : 0.9;
        const drop = Math.round(penalty * Math.min(1.3, (aWeight + bWeight) * 0.5));
        a.opinions[b.id] = Math.max(-100, (a.opinions[b.id] ?? 0) - drop);
        b.opinions[a.id] = Math.max(-100, (b.opinions[a.id] ?? 0) - drop);
      }
    }
  };

  if (existing) {
    existing.severity = Math.min(100, existing.severity + Math.round(severityBoost * 0.4));
    existing.reconciliationProgress = Math.max(0, (existing.reconciliationProgress || 0) - 35);
    existing.expiresYear = undefined;
    existing.active = true;
    if (reason && !existing.reason.toLowerCase().includes(reason.toLowerCase())) {
      existing.reason = `${existing.reason}; ${reason}`.slice(0, 180);
    }
    if (causeEventId && !existing.causeEventId) existing.causeEventId = causeEventId;
    applyInitialAnimosity(Math.max(10, Math.round(severityBoost * 0.28)));
    return;
  }

  const feud: HouseFeud = {
    id: nextDeterministicId(world, `feud_${world.houseFeuds.length}`),
    houseA: first,
    houseB: second,
    originYear: curYear,
    // No hardcoded duration — feud persists or ends based on live interpersonal opinions between both houses.
    expiresYear: undefined,
    active: true,
    severity: Math.min(100, Math.max(25, severityBoost)),
    reconciliationProgress: 0,
    reason,
    causeEventId,
  };
  applyInitialAnimosity(Math.max(18, Math.round(severityBoost * 0.42)));
  world.houseFeuds.push(feud);

  if (!world.history) world.history = [];
  pushHistoricalEvent(world, {
    id: nextDeterministicId(world, 'hist_feud'),
    year: curYear,
    title: `Blood Feud Declared: House ${first} vs. House ${second}`,
    category: 'Dynastic Drama',
    description: `Swearing vengeance over ${reason}, House ${first} and House ${second} entered a blood feud barring marriage until grievances cool between living members of both houses.`,
    causeEventId,
    rootCauseTag: 'house_feud',
    meta: { houseName: first },
  });
}

function getFeudMemberWeight(c: Character): number {
  if (c.role === 'Monarch' || c.titleTier === 'Emperor' || c.titleTier === 'King') return 2.5;
  if (c.titleTier === 'Duke' || c.role === 'Vassal Duke' || c.role === 'Marshal' || c.role === 'Chancellor') return 1.8;
  if (c.titleTier === 'Count' || c.role === 'Vassal Count') return 1.4;
  return 1.0;
}

function evaluateCrossHouseOpinions(
  membersA: Character[],
  membersB: Character[],
  feudSeverity: number
): {
  weightedAvgOpinion: number;
  hasActiveRivalPair: boolean;
  hasPositiveBridge: boolean;
} {
  let weightedSum = 0;
  let totalWeight = 0;
  let hasActiveRivalPair = false;
  let hasPositiveBridge = false;

  // Inherited baseline animosity for kin who have not personally interacted yet
  const inheritedBias = -Math.round(feudSeverity * 0.35);

  for (const a of membersA) {
    const wa = getFeudMemberWeight(a);
    for (const b of membersB) {
      const wb = getFeudMemberWeight(b);
      const pairWeight = (wa + wb) * 0.5;

      const rawAB = a.opinions?.[b.id];
      const rawBA = b.opinions?.[a.id];
      const bondAB =
        (a.friendId === b.id ? 35 : 0) +
        (a.loverId === b.id ? 30 : 0) +
        (a.spouseId === b.id ? 25 : 0) -
        (a.rivalId === b.id ? 45 : 0);
      const bondBA =
        (b.friendId === a.id ? 35 : 0) +
        (b.loverId === a.id ? 30 : 0) +
        (b.spouseId === a.id ? 25 : 0) -
        (b.rivalId === a.id ? 45 : 0);

      const effAB = Math.max(-100, Math.min(100, (rawAB ?? inheritedBias) + bondAB));
      const effBA = Math.max(-100, Math.min(100, (rawBA ?? inheritedBias) + bondBA));
      const pairMean = (effAB + effBA) * 0.5;

      if (a.rivalId === b.id || b.rivalId === a.id || effAB <= -55 || effBA <= -55) {
        hasActiveRivalPair = true;
      }
      if (
        a.friendId === b.id ||
        b.friendId === a.id ||
        a.loverId === b.id ||
        b.loverId === a.id ||
        a.spouseId === b.id ||
        b.spouseId === a.id ||
        (rawAB !== undefined && rawBA !== undefined && effAB >= 25 && effBA >= 25)
      ) {
        hasPositiveBridge = true;
      }

      weightedSum += pairMean * pairWeight;
      totalWeight += pairWeight;
    }
  }

  return {
    weightedAvgOpinion: totalWeight > 0 ? weightedSum / totalWeight : 0,
    hasActiveRivalPair,
    hasPositiveBridge,
  };
}

function clearCadetFeudLink(houseA: string, houseB: string, world: WorldState): void {
  if (!world.cadetHouses) return;
  const aLow = houseA.toLowerCase();
  const bLow = houseB.toLowerCase();
  for (const cadet of Object.values(world.cadetHouses)) {
    const ownLow = sanitizeHouseName(cadet.name).toLowerCase();
    const tgtLow = sanitizeHouseName(cadet.feudTargetDynasty || '').toLowerCase();
    if ((ownLow === aLow && tgtLow === bLow) || (ownLow === bLow && tgtLow === aLow)) {
      cadet.feudTargetDynasty = null;
      cadet.feudReason = undefined;
    }
  }
}

export function areHousesInFeud(
  houseA: string | undefined,
  houseB: string | undefined,
  world: WorldState
): HouseFeud | undefined {
  const cleanA = sanitizeHouseName(houseA);
  const cleanB = sanitizeHouseName(houseB);
  if (!cleanA || !cleanB || cleanA.toLowerCase() === cleanB.toLowerCase()) return undefined;
  const aLow = cleanA.toLowerCase();
  const bLow = cleanB.toLowerCase();
  return (world.houseFeuds || []).find(
    (f) =>
      f.active !== false &&
      ((f.houseA.toLowerCase() === aLow && f.houseB.toLowerCase() === bLow) ||
        (f.houseA.toLowerCase() === bLow && f.houseB.toLowerCase() === aLow))
  );
}

export function stepHouseFeudsMonthly(world: WorldState, monthsDelta: number = 1): void {
  if (!world.houseFeuds || world.houseFeuds.length === 0) return;
  const curYear = world.currentYear || 1042;
  const stepScale = Math.max(1, monthsDelta);

  // Group living grudge-capable members by normalized house name once per tick
  const membersByHouse = new Map<string, Character[]>();
  for (const c of world.characters || []) {
    if (!c.isAlive || (c.age ?? 18) < 6) continue;
    const hKey = sanitizeHouseName(c.houseName).toLowerCase();
    if (!hKey) continue;
    let list = membersByHouse.get(hKey);
    if (!list) { list = []; membersByHouse.set(hKey, list); }
    list.push(c);
  }

  const survivingFeuds: HouseFeud[] = [];
  for (const feud of world.houseFeuds) {
    if (feud.active === false) continue;
    const aKey = sanitizeHouseName(feud.houseA).toLowerCase();
    const bKey = sanitizeHouseName(feud.houseB).toLowerCase();
    const membersA = membersByHouse.get(aKey) || [];
    const membersB = membersByHouse.get(bKey) || [];

    // Feud ends naturally if either house has no living members left
    if (membersA.length === 0 || membersB.length === 0) {
      clearCadetFeudLink(feud.houseA, feud.houseB, world);
      if (!world.history) world.history = [];
      pushHistoricalEvent(world, {
        id: nextDeterministicId(world, 'hist_feud_end'),
        year: curYear,
        title: `Blood Feud Ended: House ${feud.houseA} & House ${feud.houseB}`,
        category: 'Dynastic Drama',
        description: `With the line of ${membersA.length === 0 ? `House ${feud.houseA}` : `House ${feud.houseB}`} extinguished, the long blood feud over ${feud.reason} came to an end.`,
        rootCauseTag: 'house_feud',
        meta: { houseName: feud.houseA },
      });
      continue;
    }

    const evalRes = evaluateCrossHouseOpinions(membersA, membersB, feud.severity);
    feud.avgCrossHouseOpinion = Math.round(evalRes.weightedAvgOpinion);
    feud.expiresYear = undefined;
    feud.active = true;

    let recon = feud.reconciliationProgress || 0;
    if (evalRes.weightedAvgOpinion <= -25 || evalRes.hasActiveRivalPair) {
      // Active hostility keeps the feud burning indefinitely and intensifies deep hatred
      if (evalRes.weightedAvgOpinion <= -45) {
        feud.severity = Math.min(100, feud.severity + 0.5 * stepScale);
      }
      recon = Math.max(0, recon - (evalRes.hasActiveRivalPair ? 10 : 6) * stepScale);
    } else if (evalRes.weightedAvgOpinion < 0) {
      // Mild lingering distrust cools slowly only if personal bridges emerge
      if (!evalRes.hasActiveRivalPair) {
        feud.severity = Math.max(10, feud.severity - (evalRes.hasPositiveBridge ? 0.8 : 0.25) * stepScale);
        recon = evalRes.hasPositiveBridge
          ? Math.min(100, recon + 2.5 * stepScale)
          : Math.max(0, recon - 1 * stepScale);
      }
    } else {
      // Neutral or warm opinions across living kin steadily mend the breach
      const warmthBoost = (2.5 + evalRes.weightedAvgOpinion * 0.14 + (evalRes.hasPositiveBridge ? 3.5 : 0)) * stepScale;
      feud.severity = Math.max(10, feud.severity - (evalRes.hasPositiveBridge ? 1.8 : 0.9) * stepScale);
      recon = Math.min(100, recon + warmthBoost);
    }

    feud.reconciliationProgress = Math.round(recon * 10) / 10;

    if (recon >= 100 || (feud.severity <= 10 && evalRes.weightedAvgOpinion >= 15 && !evalRes.hasActiveRivalPair)) {
      clearCadetFeudLink(feud.houseA, feud.houseB, world);
      if (!world.history) world.history = [];
      pushHistoricalEvent(world, {
        id: nextDeterministicId(world, 'hist_feud_peace'),
        year: curYear,
        title: `Blood Feud Reconciled: House ${feud.houseA} & House ${feud.houseB}`,
        category: 'Dynastic Drama',
        description: `After grievances between living kin warmed${evalRes.hasPositiveBridge ? ' through personal bonds' : ''} (average cross-house standing ${feud.avgCrossHouseOpinion >= 0 ? '+' : ''}${feud.avgCrossHouseOpinion}), House ${feud.houseA} and House ${feud.houseB} laid down their blood feud over ${feud.reason}.`,
        rootCauseTag: 'house_feud',
        meta: { houseName: feud.houseA },
      });
      continue;
    }

    survivingFeuds.push(feud);
  }
  world.houseFeuds = survivingFeuds;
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

interface JudicialCultureReligionProfile {
  dcModifier: number;
  sentenceMults: Partial<Record<JudicialSentenceType, number>>;
  summaryTag: string;
  prefersWergild: boolean;
  forbidsPyre: boolean;
  isPacifist: boolean;
  isCrossFaith: boolean;
  isSameCulture: boolean;
  isZealousHarsh: boolean;
  isPenitential: boolean;
  isMartialOutlaw: boolean;
  judgeEthosId: string;
  judgeDoctrineId: string;
  judgeDomainId: string;
  judgeClergyId: string;
}

function resolveJudicialCultureReligionProfile(
  judge: Character,
  accused: Character,
  world: WorldState
): JudicialCultureReligionProfile {
  const judgeRealm = (world.realms || []).find((r) => r.id === judge.realmId);
  const judgeCultId = judge.cultureId || judge.realmCultureId || judgeRealm?.cultureId || judgeRealm?.culture;
  const accusedCultId = accused.cultureId || accused.realmCultureId;
  const judgeRelId = judge.religionId || judgeRealm?.religionId || judgeRealm?.religion;
  const accusedRelId = accused.religionId;

  const judgeCult = CultureEngine.getCompiledCulture(world, judgeCultId);
  const accusedCult = CultureEngine.getCompiledCulture(world, accusedCultId);
  const judgeRel = ReligionEngine.getCompiledReligion(world, judgeRelId);
  const accusedRel = ReligionEngine.getCompiledReligion(world, accusedRelId);

  const judgeCultRaw = (world.cultures || []).find((c) => c.id === judgeCult?.id || c.name === judgeCult?.name);
  const judgeRelRaw = (world.religions || []).find((r) => r.id === judgeRel?.id || r.name === judgeRel?.name);

  const judgeEthosId = judgeCultRaw?.proceduralSpec?.ethosId || '';
  const judgeDoctrineId = judgeRelRaw?.proceduralSpec?.doctrineId || '';
  const judgeDomainId = judgeRelRaw?.proceduralSpec?.domainId || '';
  const judgeClergyId = judgeRelRaw?.proceduralSpec?.clergyId || '';
  const tenetIds = new Set(judgeRelRaw?.proceduralSpec?.tenetIds || []);
  const folkways = new Set(judgeCult?.folkwayIds || []);
  const tabooIds = new Set(judgeRel?.tabooIds || []);

  const isSameCulture = Boolean(judgeCult && accusedCult && judgeCult.id === accusedCult.id);
  const isCrossFaith = Boolean(judgeRel && accusedRel && judgeRel.id !== accusedRel.id);
  const forbidsPyre = tabooIds.has('pyre_rite_taboo');
  const hasMilitantZeal =
    judgeDoctrineId === 'militant_righteousness' ||
    judgeDoctrineId === 'apocalyptic_millenarianism' ||
    judgeClergyId === 'inquisitorial_tribunal' ||
    tenetIds.has('sanctified_feuds');
  const isPacifist =
    judgeDoctrineId === 'pacifist_sanctuary' ||
    tenetIds.has('oath_of_nonviolence') ||
    (!hasMilitantZeal && (judgeRel?.syncretismLevel ?? 0) >= 2);
  const isZealousHarsh =
    !isPacifist && (hasMilitantZeal || judgeDoctrineId === 'legalistic_covenant');
  const isPenitential =
    judgeEthosId === 'penitent_zealous' ||
    judgeEthosId === 'monumental_theocratic' ||
    judgeDoctrineId === 'ascetic_renunciation' ||
    judgeClergyId === 'cloistered_orders' ||
    judgeClergyId === 'mendicant_circles' ||
    judgeDomainId === 'plague_mercy';
  const prefersWergild =
    folkways.has('wergild_fines') ||
    judgeEthosId === 'clannish_vendetta' ||
    judgeEthosId === 'litigious_mercantile' ||
    judgeEthosId === 'syndic_republican' ||
    judgeEthosId === 'pastoral_nomadic' ||
    judgeEthosId === 'mercenary_pragmatic';
  const isMartialOutlaw =
    judgeEthosId === 'vassal_proud_martial' ||
    judgeEthosId === 'corsair_maritime' ||
    judgeEthosId === 'alpine_confederate' ||
    judgeEthosId === 'pastoral_transhumant' ||
    folkways.has('trial_by_combat');

  let dcModifier = 0;
  const tags: string[] = [];

  if (isCrossFaith) {
    if ((judgeRel?.syncretismLevel ?? 0) === 0 || isZealousHarsh) {
      dcModifier += 2;
      tags.push('Cross-Faith Scrutiny (+2 DC)');
    } else if ((judgeRel?.syncretismLevel ?? 0) >= 2) {
      dcModifier -= 1;
      tags.push('Pluralist Toleration (-1 DC)');
    }
  }
  if (isSameCulture && prefersWergild) {
    dcModifier -= 1;
  }
  if (judgeEthosId === 'bureaucratic_ceremonial' || judgeDoctrineId === 'legalistic_covenant') {
    dcModifier += 1;
    tags.push('Legalistic Bench (+1 DC)');
  }
  if (judgeEthosId === 'stoic_egalitarian' || judgeEthosId === 'courtly_diplomatic') {
    dcModifier -= 1;
  }

  const mults: Partial<Record<JudicialSentenceType, number>> = {};
  const boost = (k: JudicialSentenceType, f: number) => {
    mults[k] = Math.round(((mults[k] ?? 1) * f) * 100) / 100;
  };

  if (prefersWergild) {
    boost('Wergild / Fine', 2.1);
    boost('Fine & Confiscation', 1.45);
    boost('Execution', 0.72);
    boost('Mutilation / Blinding', 0.65);
    tags.push(`${judgeCult?.name || 'Customary'} Restitution`);
  }
  if (isPenitential) {
    boost('Pilgrimage Penance', 2.4);
    boost('Public Penance', 2.0);
    boost('Monastic Confinement', 1.9);
    boost('Execution', 0.6);
    boost('Mutilation / Blinding', 0.55);
    tags.push('Penitential Tradition');
  }
  if (isZealousHarsh) {
    boost('Execution', 1.45);
    boost('Mutilation / Blinding', 1.65);
    boost('Branding & Pillory', 1.65);
    boost('Oubliette', 1.55);
    boost('Flogging / Whipping', 1.4);
    boost('Wergild / Fine', 0.65);
    tags.push(`${judgeRel?.name || 'Orthodox'} Severity`);
  }
  const enactedCodes = judgeRealm?.realmLaws?.activeLawCodes || [];
  if (isPacifist) {
    boost('Execution', 0.35);
    boost('Mutilation / Blinding', 0.35);
    boost('Oubliette', 0.6);
    boost('Pilgrimage Penance', 1.85);
    boost('Wergild / Fine', 1.55);
    boost('Banishment', 1.35);
    boost('House Arrest', 1.4);
    if (enactedCodes.includes('Sanctuary Clemency')) {
      if (!tags.some((t) => t.includes('Pluralist'))) tags.push('Sanctuary Clemency');
    } else if (!tags.some((t) => t.includes('Pluralist'))) {
      tags.push('Pacifist Custom');
    }
  }
  if (isMartialOutlaw) {
    boost('Outlawry', 1.85);
    boost('Penal Conscription', 1.9);
    boost('Flogging / Whipping', 1.55);
    boost('Banishment', 1.35);
    boost('Demand Hostage', 1.4);
    if (enactedCodes.includes('Martial Law Code')) {
      tags.push('Martial Law Code');
    } else {
      tags.push('Martial Custom');
    }
  }
  if (judgeEthosId === 'bureaucratic_ceremonial' || judgeEthosId === 'scholarly_scriptorial') {
    boost('Oubliette', 1.3);
    boost('Fine & Confiscation', 1.45);
    boost('Branding & Pillory', 1.35);
    boost('Title Revocation', 1.25);
  }
  if (isCrossFaith && isZealousHarsh) {
    boost('Branding & Pillory', 1.5);
    boost('Outlawry', 1.6);
    boost('Execution', 1.35);
    boost('Pilgrimage Penance', 0.5);
  }

  return {
    dcModifier,
    sentenceMults: mults,
    summaryTag: tags.slice(0, 3).join(' · ') || `${judgeCult?.name || 'Realm'} & ${judgeRel?.name || 'Faith'} Custom`,
    prefersWergild,
    forbidsPyre,
    isPacifist,
    isCrossFaith,
    isSameCulture,
    isZealousHarsh,
    isPenitential,
    isMartialOutlaw,
    judgeEthosId,
    judgeDoctrineId,
    judgeDomainId,
    judgeClergyId,
  };
}

function pickClassExecutionMethod(
  judge: Character,
  accused: Character,
  crimeDef: CrimeDefinition | undefined,
  world: WorldState
): ExecutionMethod {
  const judgeTraits = collectAllCharacterTraits(judge);
  const crProfile = resolveJudicialCultureReligionProfile(judge, accused, world);
  const burg = (world.burgs || []).find(
    (b) => b.id === (accused.homeBurgId || judge.homeBurgId) || (b.stateId === judge.realmId && b.isCapital)
  );
  const burgCell = burg?.cellIndex !== undefined ? world.cells?.[burg.cellIndex] : undefined;
  const isCoastal = Boolean(
    burg?.cachedExtractionProfile?.isCoastal ||
      burg?.type === 'Trade Port'
  );
  const isMountainous = Boolean(
    burg?.cachedExtractionProfile?.isMountain ||
      burg?.cachedExtractionProfile?.isHighland ||
      (burgCell?.elevation ?? 0) > 0.55
  );
  const crimeId = crimeDef?.id || '';
  const tier = getCharacterSocialTier(accused, world);

  // Respect religious funerary pyre taboo!
  if (crimeId === 'heresy' || crimeId === 'witchcraft' || crimeId === 'blasphemy') {
    if (crProfile.forbidsPyre) {
      return isCoastal ? 'Drowned in the River' : 'Beheading on the Block';
    }
    return 'Burned at the Stake';
  }
  if (
    crProfile.judgeDomainId === 'solar_fire' &&
    !crProfile.forbidsPyre &&
    worldRand(world, 'exec_method', accused.id, 'solar_pyre') < 0.45
  ) {
    return 'Burned at the Stake';
  }
  if (
    (crProfile.judgeDomainId === 'sea_tempest' || crProfile.judgeEthosId === 'corsair_maritime' || isCoastal) &&
    worldRand(world, 'exec_method', accused.id, 'drown') <
      (crProfile.judgeDomainId === 'sea_tempest' || crProfile.judgeEthosId === 'corsair_maritime' ? 0.55 : 0.16)
  ) {
    return 'Drowned in the River';
  }
  if (
    (crProfile.judgeDomainId === 'shadow_silence' || crProfile.judgeEthosId === 'intriguing_coterie') &&
    worldRand(world, 'exec_method', accused.id, 'shadow_check') < 0.55
  ) {
    return worldRand(world, 'exec_method', accused.id, 'shadow_pick') < 0.55
      ? 'Strangled in the Dungeon'
      : 'Starved in the Oubliette';
  }
  if (
    (crProfile.judgeEthosId === 'alpine_confederate' || crProfile.judgeDomainId === 'wind_sky_nomad' || isMountainous) &&
    worldRand(world, 'exec_method', accused.id, 'keep_cast') < 0.35
  ) {
    return 'Cast from the Keep';
  }
  if (
    (crProfile.judgeDoctrineId === 'militant_righteousness' ||
      crProfile.judgeDomainId === 'valor_iron' ||
      crimeId === 'war_atrocities' ||
      crimeId === 'high_treason') &&
    worldRand(world, 'exec_method', accused.id, 'impale') < 0.35
  ) {
    return 'Impaled on the Ramparts';
  }
  if (judgeTraits.includes('Sadistic') || judgeTraits.includes('Callous')) {
    const brutalPool: ExecutionMethod[] = [
      'Broken on the Wheel',
      'Drawn & Quartered',
      'Starved in the Oubliette',
      'Impaled on the Ramparts',
    ];
    return brutalPool[
      Math.floor(worldRand(world, 'exec_method', accused.id, 'brutal') * brutalPool.length)
    ];
  }
  if (tier === 'high_noble' || tier === 'gentry') {
    return worldRand(world, 'exec_method', accused.id, 'noble') < 0.15
      ? 'Strangled in the Dungeon'
      : 'Beheading on the Block';
  }
  return worldRand(world, 'exec_method', accused.id, 'common') < 0.15
    ? 'Drowned in the River'
    : 'Hanged at the Gallows';
}

function weightedPick<T>(
  choices: Array<{ item: T; weight: number }>,
  rng: () => number
): T {
  const total = choices.reduce((s, c) => s + Math.max(0, c.weight), 0);
  if (total <= 0) return choices[0].item;
  let r = rng() * total;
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

  const judgeRealm = (world.realms || []).find((r) => r.id === judge.realmId);
  const judgeRel = ReligionEngine.getCompiledReligion(world, judge.religionId || judgeRealm?.religionId || judgeRealm?.religion);
  const isTabooCrime = Boolean(judgeRel?.tabooCrimes?.includes(crimeDef?.id || crimeRecord?.crimeId || ''));

  let judgeTraitBias = 0;
  if (judgeTraits.includes('Wrathful') || judgeTraits.includes('Sadistic') || judgeTraits.includes('Callous')) {
    judgeTraitBias += 2;
  }
  if (judgeTraits.includes('Zealous') && courtType === 'Ecclesiastical') judgeTraitBias += 2;
  if (isTabooCrime) judgeTraitBias += 2;
  if (judgeRel?.corruptionDetectionBonus && evidenceStrength === 'Circumstantial') {
    judgeTraitBias += Math.round(judgeRel.corruptionDetectionBonus * 6);
  }
  if (judgeTraits.includes('Compassionate') || judgeTraits.includes('Forgiving')) judgeTraitBias -= 1;
  const effectiveJustice = judgeRealm?.realmLaws?.justice || world.realmLaws?.justice;
  if (effectiveJustice === 'Draconian') judgeTraitBias += 2;
  if (effectiveJustice === 'Noble Immunity' && isOffenderHigh) judgeTraitBias -= 3;
  const crPreview = resolveJudicialCultureReligionProfile(judge, accused, world);
  judgeTraitBias += crPreview.dcModifier;
  const trialBiasD1 = evaluateDispositionBias(judge, 'trial_severity', world, judgeTraitBias);
  judgeTraitBias += Math.round(trialBiasD1 * 4);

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

const MINOR_APPROPRIATE_CRIME_IDS = new Set([
  'bread_grain_theft',
  'royal_forest_poaching',
  'witchcraft',
  'arson',
  'guild_sabotage',
  'grave_robbing',
  'heresy',
  'blasphemy',
  'petty_theft',
  'dynastic_pretender',
  'treason_by_bloodline',
  'attainder_of_rebel_house',
  'hostage_of_defiant_house',
  'court_heresy_suspicions',
  'alleged_poisoning_puppet',
  'attainder_of_outlaw_kin',
  'stone_throwing_mischief',
]);

const MINOR_APPROPRIATE_LABEL_RE =
  /bloodline|pretender|hostage|attainder|rebel house|outlaw kin|witchcraft|poaching|petty theft|bread|grain theft|stone-throwing|arson|heresy|blasphemy|puppet|ward|mischief/i;

const NOBLE_MINOR_CHARGES: ReadonlyArray<{ id: string; label: string; catalogId?: string }> = [
  { id: 'dynastic_pretender', label: 'Dynastic Pretender Threat' },
  { id: 'treason_by_bloodline', label: 'Treason by Bloodline' },
  { id: 'attainder_of_rebel_house', label: 'Attainder of Rebel House' },
  { id: 'hostage_of_defiant_house', label: 'Hostage of a Defiant House' },
  { id: 'witchcraft', label: 'Accused Witchcraft in Household', catalogId: 'witchcraft' },
  { id: 'alleged_poisoning_puppet', label: 'Alleged Poisoning Plot (Puppet)' },
  { id: 'heresy', label: 'Court Heresy Suspicions', catalogId: 'heresy' },
];

const COMMONER_MINOR_CHARGES: ReadonlyArray<{ id: string; label: string; catalogId?: string }> = [
  { id: 'petty_theft', label: 'Petty Theft', catalogId: 'bread_grain_theft' },
  { id: 'royal_forest_poaching', label: 'Royal Forest Poaching', catalogId: 'royal_forest_poaching' },
  { id: 'witchcraft', label: 'Suspected Witchcraft', catalogId: 'witchcraft' },
  { id: 'arson', label: 'Arson Mischief', catalogId: 'arson' },
  { id: 'stone_throwing_mischief', label: 'Stone-Throwing & Street Mischief' },
  { id: 'attainder_of_outlaw_kin', label: 'Attainder of Outlaw Kin' },
];

function getEffectiveAgeYears(actor: Partial<Character>, world?: WorldState): number {
  const byBirth =
    actor.birthYear !== undefined && world?.currentYear !== undefined
      ? world.currentYear - actor.birthYear
      : 99;
  return Math.min(actor.age ?? 18, byBirth);
}

/**
 * Ensures minors (age < 16) are never charged or executed under adult-only crimes
 * (e.g. adultery, embezzlement, smuggling, tax evasion, desertion, corrupt regency).
 * Does not block execution — only ensures charges fit a minor's historical standing.
 */
export function resolveMinorAppropriateCharge(
  accused: Character,
  crimeIdOrLabel: string,
  crimeDef: CrimeDefinition | undefined,
  world: WorldState
): { crimeId: string; crimeLabel: string; crimeDef: CrimeDefinition | undefined; wasRemapped: boolean } {
  const effectiveAge = getEffectiveAgeYears(accused, world);
  const rawId = crimeDef?.id || (crimeIdOrLabel || '').toLowerCase().replace(/[^a-z0-9]+/g, '_');
  const rawLabel = crimeDef?.label || crimeIdOrLabel || 'High Crime';
  if (effectiveAge >= 16) {
    return { crimeId: rawId, crimeLabel: rawLabel, crimeDef, wasRemapped: false };
  }
  if (MINOR_APPROPRIATE_CRIME_IDS.has(rawId) || MINOR_APPROPRIATE_LABEL_RE.test(rawLabel)) {
    return { crimeId: rawId, crimeLabel: rawLabel, crimeDef, wasRemapped: false };
  }
  const tier = getCharacterSocialTier(accused, world);
  const isNobleMinor =
    tier === 'high_noble' || tier === 'gentry' || isCharacterRoyalLineage(accused, world) || Boolean(accused.houseName);
  const pool = isNobleMinor ? NOBLE_MINOR_CHARGES : COMMONER_MINOR_CHARGES;
  const seedStr = `${accused.id}_${world.currentYear || 1042}_${rawId}`;
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const picked = pool[Math.abs(h) % pool.length];
  return {
    crimeId: picked.id,
    crimeLabel: picked.label,
    crimeDef: picked.catalogId ? CRIME_BY_ID.get(picked.catalogId) : undefined,
    wasRemapped: true,
  };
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

  const rawCrimeDef = getCrimeDefinition(passedRecord?.crimeId || crimeIdOrLabel);
  const matchedRecord =
    passedRecord ||
    (accused.crimes || []).find(
      (cr) =>
        !cr.resolved &&
        (cr.crimeId === rawCrimeDef?.id ||
          (cr.label || cr.crimeType || '').toLowerCase() === crimeIdOrLabel.toLowerCase())
    );
  const resolvedCharge = resolveMinorAppropriateCharge(
    accused,
    matchedRecord?.label || rawCrimeDef?.label || crimeIdOrLabel,
    rawCrimeDef,
    world
  );
  const crimeDef = resolvedCharge.crimeDef;
  if (resolvedCharge.wasRemapped && matchedRecord) {
    matchedRecord.crimeId = resolvedCharge.crimeId;
    matchedRecord.label = resolvedCharge.crimeLabel;
    matchedRecord.crimeType = resolvedCharge.crimeLabel;
  }
  const effectiveCrimeLabel = resolvedCharge.wasRemapped
    ? resolvedCharge.crimeLabel
    : matchedRecord?.label || crimeDef?.label || crimeIdOrLabel;
  const evidenceStrength: EvidenceStrength =
    passedEv || matchedRecord?.evidenceStrength || (crimeDef ? 'Circumstantial' : 'Rumored');
  const gravity = matchedRecord?.gravity ?? crimeDef?.gravity ?? 5;
  const courtType = routeCrimeToCourt(judge, accused, resolvedCharge.crimeId || crimeIdOrLabel, world);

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
    if (matchedRecord && arrest.outcome !== 'diplomatic_incident') {
      matchedRecord.resolved = true;
    }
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

  const judgeRealm = (world.realms || []).find((r) => r.id === judge.realmId);
  const judgeRel = ReligionEngine.getCompiledReligion(world, judge.religionId || judgeRealm?.religionId || judgeRealm?.religion);
  const judgeCult = CultureEngine.getCompiledCulture(world, judge.cultureId || judge.realmCultureId || judgeRealm?.cultureId || judgeRealm?.culture);
  const accusedCult = CultureEngine.getCompiledCulture(world, accused.cultureId || accused.realmCultureId);
  const socialLaws = ReligionEngine.resolveReligiousSocialLaws(
    world,
    judgeRel?.id || judgeRealm?.religionId || judgeRealm?.religion,
    CultureEngine.toLawOverrides(judgeCult)
  );
  const crimeId = crimeDef?.id || matchedRecord?.crimeId || '';

  // Bribe Sub-Check (Greedy/Deceitful judge accepts bribe unless personal alignment or clerical auditors block it)
  let wasBribed = false;
  let bribeGold = 0;
  const bribeAlignment = evaluatePersonalDecisionAlignment(judge, world, {
    avarice: 1.0,
    justice_fairness: -1.1,
    piety: -0.6,
  });
  const judgeClemencyAlignment = evaluatePersonalDecisionAlignment(judge, world, {
    mercy: 1.0,
    zeal: -0.5,
    justice_fairness: 0.4,
  });
  if (
    allowBribe &&
    bribeAlignment.score >= -4 &&
    (judgeTraits.includes('Greedy') || judgeTraits.includes('Deceitful')) &&
    !judgeTraits.includes('Just') &&
    !judgeTraits.includes('Honest') &&
    (accused.treasury || 0) >= 50 &&
    gravity < 10
  ) {
    const realmHasLawSchools = Boolean(
      judgeRealm?.id &&
        (world.burgs || []).some(
          (b) =>
            b.stateId === judgeRealm.id &&
            (b.adoptedTechIds?.includes('cathedral_schools_law') || b.adoptedTechIds?.includes('double_entry_ledgers'))
        )
    );
    const judgeRuler = judgeRealm?.rulerId ? world.characters?.find((c) => c.id === judgeRealm.rulerId) : undefined;
    const judgeMast = new Set([...(judge.lifestyleState?.masteries || []), ...(judgeRuler?.lifestyleState?.masteries || [])]);
    const judgeHasAuditor = judgeMast.has('cadastral_auditor');
    const auditBonus =
      (realmHasLawSchools ? 0.14 : 0) +
      (judgeHasAuditor ? 0.12 : 0) +
      (judgeMast.has('lord_inquisitor_of_seals') ? 0.15 : 0) +
      (judgeMast.has('supreme_canon_jurist') ? 0.16 : 0);
    const caughtChance = Math.min(0.85, (judgeRel?.corruptionDetectionBonus || 0) + (judgeRel?.trialBribeDcBonus || 0) * 0.12 + auditBonus);
    const auditDC = Math.max(8, Math.min(20, Math.round(16 - caughtChance * 8)));
    const bribeRoll =
      caughtChance > 0
        ? rollDiceCheck({
            statName: 'Discretion (Intrigue)',
            modifier: statToDiceModifier(judge.baseIntrigue),
            dc: auditDC,
            rollMode: realmHasLawSchools && judgeHasAuditor ? 'disadvantage' : 'normal',
          })
        : undefined;
    if (bribeRoll && (bribeRoll.tier === 'failure' || bribeRoll.tier === 'critical_failure')) {
      if (!judge.knownSecrets) judge.knownSecrets = [];
      judge.knownSecrets.push(`Solicited Bribe Exposed by ${judgeRel?.clergyPlural || 'Auditors'} (Yr ${world.currentYear})`);
    } else {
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
  }

  let sentence: JudicialSentenceType;
  let rollSummary = '';
  let outcomeTier: DiceOutcomeTier = 'partial';
  let failedOrdealOrCombat = false;
  const canCultureDuel = Boolean(judgeCult?.folkwayIds?.includes('trial_by_combat') || accusedCult?.folkwayIds?.includes('trial_by_combat'));

  const crProfile = resolveJudicialCultureReligionProfile(judge, accused, world);
  const pickWeightedCR = (choices: Array<{ item: JudicialSentenceType; weight: number }>): JudicialSentenceType =>
    weightedPick(
      choices.map((c) => {
        let mult = crProfile.sentenceMults[c.item] ?? 1;
        // Soften capital & severe bodily sentences on children unless judge is cruel/Draconian
        if ((accused.age ?? 18) < 16) {
          const isCruelJudge =
            judgeTraits.includes('Sadistic') ||
            judgeTraits.includes('Callous') ||
            judgeRealm?.realmLaws?.justice === 'Draconian';
          if (c.item === 'Execution' || c.item === 'Mutilation / Blinding' || c.item === 'Oubliette') {
            mult *= isCruelJudge ? 0.65 : 0.15;
          } else if (c.item === 'House Arrest' || c.item === 'Pilgrimage Penance' || c.item === 'Demand Hostage') {
            mult *= 1.8;
          }
        }
        return { item: c.item, weight: c.weight * mult };
      }),
      () =>
        worldRand(
          world,
          'justice_sentence',
          `${judge.id}:${accused.id}`,
          crimeDef?.id || effectiveCrimeLabel
        )
    );

  if (
    crimeId === 'courtship_offense' &&
    (socialLaws.unwedCourtshipPolicy === 'chartered' || socialLaws.unwedCourtshipPolicy === 'unregulated')
  ) {
    sentence = 'Acquittal';
    outcomeTier = 'critical_success';
    rollSummary = `Protected under ${judgeCult?.name || 'Realm'} Courtship Charter`;
  } else if (crimeId === 'courtship_offense' && socialLaws.unwedCourtshipPolicy === 'sanctioned_fine') {
    sentence = 'Wergild / Fine';
    outcomeTier = 'success';
    rollSummary = 'Statutory Sanctioned Courtship Fine';
  } else if (
    crimeId === 'ward_seizure' &&
    accusedCult?.allowsRansomCourtship &&
    judgeCult &&
    accusedCult.id === judgeCult.id &&
    (Boolean(matchedRecord?.wasConsensualMock) || /consensual/i.test(matchedRecord?.label || ''))
  ) {
    sentence = 'Wergild / Fine';
    outcomeTier = 'success';
    rollSummary = `Ancestral ${accusedCult.name} Ransom-Courtship Exemption`;
  } else if (wasBribed) {
    sentence = judgeTraits.includes('Greedy') ? 'Royal Pardon Sale' : 'Wergild / Fine';
    outcomeTier = 'success';
    rollSummary = `Bribe Accepted (${bribeGold}g) · -6 Severity -> ${sentence}`;
  } else if (requestOrdeal === 'combat' && (isOffenderHigh || canCultureDuel)) {
    const champ = (world.characters || []).find(
      (c) => c.isAlive && c.realmId === judge.realmId && c.role === 'Court Champion'
    );
    const champProwess = (champ?.baseProwess || judge.baseProwess || 12) + (judgeCult?.duelCultureBonus || 0);
    const combatMod = statToDiceModifier(accused.baseProwess ?? 10) + (accusedCult?.duelCultureBonus || 0);
    const champMod = statToDiceModifier(champProwess);
    const accusedAdv =
      accusedTraits.includes('Blade Master') ||
      accusedTraits.includes('Brave') ||
      accusedTraits.includes('Herculean');
    const accusedDis =
      accusedTraits.includes('Wounded') ||
      accusedTraits.includes('Maimed') ||
      accusedTraits.includes('Craven') ||
      Boolean(accused.isImprisoned);
    const accusedMode: DiceRollMode =
      accusedAdv && !accusedDis ? 'advantage' : accusedDis && !accusedAdv ? 'disadvantage' : 'normal';
    const roll = rollOpposedSkillCheck({
      actorStatName: 'Trial by Combat',
      actorMod: combatMod,
      actorMode: accusedMode,
      opponentStatName: champ ? 'Champion' : 'Court Champion',
      opponentMod: champMod,
    });
    rollSummary = roll.summary;
    outcomeTier = roll.tier;
    if (roll.actorWon) {
      sentence = 'Acquittal';
    } else if (crimeDef?.isCapital || gravity >= 8) {
      sentence = roll.tier === 'critical_failure' ? 'Execution' : crProfile.isPacifist ? 'Outlawry' : 'Mutilation / Blinding';
      if (sentence === 'Execution') failedOrdealOrCombat = true;
    } else {
      sentence = gravity >= 5 ? 'Imprisonment' : 'Wergild / Fine';
    }
  } else if (requestOrdeal === 'ordeal' && (courtType === 'Ecclesiastical' || judgeTraits.includes('Zealous'))) {
    const haleBonus = accusedTraits.includes('Hale') || accusedTraits.includes('Robust') || accusedTraits.includes('Herculean') ? 3 : 0;
    const ordealMod = Math.round((accused.baseLearning || 6) * 0.4) + haleBonus;
    const ordealAdv = accusedTraits.includes('Zealous') || haleBonus > 0;
    const ordealDis =
      accusedTraits.includes('Ill') ||
      accusedTraits.includes('Wounded') ||
      accusedTraits.includes('Cynical');
    const ordealMode: DiceRollMode =
      ordealAdv && !ordealDis ? 'advantage' : ordealDis && !ordealAdv ? 'disadvantage' : 'normal';
    const roll = rollDiceCheck({ statName: 'Trial by Ordeal', modifier: ordealMod, dc: 14, rollMode: ordealMode });
    rollSummary = roll.summary;
    outcomeTier = roll.tier;
    if (roll.tier === 'critical_success' || roll.tier === 'success') {
      sentence = 'Acquittal';
    } else {
      sentence = crimeDef?.isCapital && gravity >= 7 && !crProfile.isPacifist ? 'Execution' : 'Pilgrimage Penance';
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
    const defAdv =
      evidenceStrength === 'Fabricated' ||
      (evidenceStrength === 'Circumstantial' && (accused.baseDiplomacy || 8) >= 13);
    const defDis =
      evidenceStrength === 'Proven' ||
      accusedTraits.includes('Deceitful');
    const defMode: DiceRollMode =
      defAdv && !defDis ? 'advantage' : defDis && !defAdv ? 'disadvantage' : 'normal';
    const roll = rollDiceCheck({
      statName: `${courtType} Defense`,
      modifier: defenseMod,
      dc: trialDC,
      rollMode: defMode,
    });
    rollSummary = roll.summary;
    outcomeTier = roll.tier;

    if (roll.tier === 'critical_success') {
      sentence = pickWeightedCR([
        { item: 'Acquittal', weight: 80 },
        { item: 'Public Penance', weight: 12 },
        { item: 'Pilgrimage Penance', weight: 8 },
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
      sentence = pickWeightedCR([
        { item: 'Wergild / Fine', weight: 40 },
        { item: 'Public Penance', weight: 16 },
        { item: 'Pilgrimage Penance', weight: 14 },
        { item: judgeTraits.includes('Greedy') ? 'Royal Pardon Sale' : 'Wergild / Fine', weight: 12 },
        { item: 'House Arrest', weight: 10 },
        { item: 'Flogging / Whipping', weight: isOffenderLow ? 8 : 0 },
      ]);
    } else if (roll.tier === 'partial') {
      sentence = pickWeightedCR([
        { item: isOffenderLow ? 'Penal Labor' : 'Imprisonment', weight: 28 },
        { item: 'Fine & Confiscation', weight: 20 },
        { item: 'Branding & Pillory', weight: 14 },
        { item: 'Flogging / Whipping', weight: isOffenderLow ? 16 : 6 },
        { item: 'Banishment', weight: 12 },
        { item: 'Pilgrimage Penance', weight: 10 },
        { item: isOffenderHigh ? 'Demand Hostage' : 'Stocks / Strip Title', weight: 10 },
      ]);
    } else if (roll.tier === 'failure') {
      const isNobleNonCapital = isOffenderHigh && !crimeDef?.isCapital && !failedOrdealOrCombat;
      if (gravity >= 7) {
        sentence = pickWeightedCR([
          { item: 'Execution', weight: isNobleNonCapital ? 2 : 30 },
          { item: 'Mutilation / Blinding', weight: isNobleNonCapital ? 10 : 16 },
          { item: 'Oubliette', weight: 16 },
          { item: 'Outlawry', weight: isNobleNonCapital ? 20 : 14 },
          { item: 'Monastic Confinement', weight: isNobleNonCapital ? 24 : 16 },
          { item: isOffenderLow ? 'Penal Conscription' : 'Title Revocation', weight: isNobleNonCapital ? 20 : 14 },
          { item: 'Banishment', weight: isNobleNonCapital ? 18 : 10 },
        ]);
      } else {
        sentence = pickWeightedCR([
          { item: 'Imprisonment', weight: 28 },
          { item: 'Penal Labor', weight: 18 },
          { item: 'Branding & Pillory', weight: 16 },
          { item: 'Flogging / Whipping', weight: isOffenderLow ? 18 : 6 },
          { item: 'Banishment', weight: 12 },
          { item: 'Outlawry', weight: 10 },
          { item: 'Fine & Confiscation', weight: 10 },
        ]);
      }
    } else {
      // critical_failure
      const isNobleNonCapital = isOffenderHigh && !crimeDef?.isCapital && !failedOrdealOrCombat;
      if (gravity >= 5) {
        sentence = pickWeightedCR([
          { item: 'Execution', weight: isNobleNonCapital ? 4 : 46 },
          { item: 'Mutilation / Blinding', weight: isNobleNonCapital ? 14 : 18 },
          { item: 'Oubliette', weight: 22 },
          { item: 'Outlawry', weight: isNobleNonCapital ? 20 : 12 },
          { item: isOffenderLow ? 'Penal Conscription' : 'Title Revocation', weight: isNobleNonCapital ? 20 : 12 },
          { item: 'Monastic Confinement', weight: isNobleNonCapital ? 18 : 8 },
        ]);
      } else {
        sentence = pickWeightedCR([
          { item: 'Oubliette', weight: 24 },
          { item: 'Imprisonment', weight: 26 },
          { item: 'Mutilation / Blinding', weight: 14 },
          { item: 'Branding & Pillory', weight: 16 },
          { item: 'Penal Labor', weight: 20 },
          { item: 'Outlawry', weight: 12 },
        ]);
      }
    }
  }

  // Cultural Wergild Commutation & Alignment-Driven Clemency
  if (
    (sentence === 'Imprisonment' || sentence === 'Fine & Confiscation' || sentence === 'Banishment' || sentence === 'Flogging / Whipping') &&
    gravity < 8 &&
    !crimeDef?.isCapital &&
    ((crProfile.prefersWergild && worldRand(world, 'justice_commute', accused.id, 'wergild') < 0.45) ||
      (judgeClemencyAlignment.score >= 16 && worldRand(world, 'justice_commute', accused.id, 'clemency') < 0.35))
  ) {
    sentence = crProfile.isPenitential ? 'Pilgrimage Penance' : 'Wergild / Fine';
    rollSummary += crProfile.prefersWergild
      ? ` -> Commuted by ${judgeCult?.name || 'Customary'} Wergild Law`
      : crProfile.isPenitential
      ? ` -> Commuted to Pilgrimage Penance`
      : ` -> Commuted by Sovereign Clemency`;
  }
  if (
    (sentence === 'Wergild / Fine' || sentence === 'Fine & Confiscation') &&
    isOffenderLow &&
    (accused.treasury || 0) < 15 &&
    (socialLaws.laborPolicy === 'bonded_labor' || socialLaws.laborPolicy === 'indentured_service')
  ) {
    sentence = 'Penal Labor';
    const laborText = socialLaws.laborPolicy === 'bonded_labor' ? 'bonded labor' : 'indentured service';
    rollSummary += ` · Insolvent, commuted to ${laborText}`;
  }

  // Soft culture/religion-guided AI mercy for minors (no hard block — ruthless judges still execute and take penalties)
  const effectiveAccusedAge = Math.min(
    accused.age ?? 18,
    accused.birthYear !== undefined ? (world.currentYear || 1042) - accused.birthYear : 99
  );
  const judgeIsRuthless =
    (judge.dread ?? 0) >= 55 ||
    collectAllCharacterTraits(judge).some((t) =>
      ['Sadistic', 'Wrathful', 'Callous', 'Cruel', 'Arbitrary', 'Paranoid'].includes(t)
    );
  const minorTabooActive = crProfile.isPenitential || crProfile.prefersWergild || crProfile.judgeDomainId === 'plague_mercy';
  if (sentence === 'Execution' && effectiveAccusedAge < 16 && minorTabooActive && !judgeIsRuthless) {
    sentence = effectiveAccusedAge < 12 ? 'House Arrest' : 'Monastic Confinement';
    rollSummary += ` · Minor (age ${effectiveAccusedAge}) spared per ${crProfile.isPenitential ? 'religious' : 'cultural'} mercy`;
  }

  // Ducal court cannot execute (unless failed ordeal/combat was ordered at Royal/Military/Ecclesiastical bench): downgrade to harsh non-lethal punishment
  if (sentence === 'Execution' && !auth.canExecute && !failedOrdealOrCombat) {
    sentence = gravity >= 7 ? (crProfile.isMartialOutlaw ? 'Outlawry' : 'Mutilation / Blinding') : 'Banishment';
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
    crimeLabel: effectiveCrimeLabel,
    crimeDef,
    crimeRecord: matchedRecord,
    evidenceStrength,
    courtType,
    crossClassTag,
    rollSummary,
    legality,
    wasBribed,
    judgeTier: auth.judgeTier === 'None' ? 'Monarch' : auth.judgeTier,
    canAppealToKing:
      auth.canBeAppealedToKing &&
      worldRand(world, 'justice_appeal', accused.id, crimeDef?.id || effectiveCrimeLabel) < 0.25 &&
      sentence !== 'Acquittal',
    culturalReligiousNote: crProfile.summaryTag,
    world,
    onKillCharacter,
    idx,
  });

  const courtTitle = courtType === 'Ecclesiastical' && judgeRel?.trialHeading ? judgeRel.trialHeading : `${courtType} Court`;
  const crTagText = crProfile.summaryTag ? ` [${crProfile.summaryTag}]` : '';
  const summary = `${courtTitle} [${rollSummary}]: ${judge.name} judged ${accused.name} (${evidenceStrength} ${effectiveCrimeLabel}) -> ${sentence}${executionMethod ? ` (${executionMethod})` : ''}.${crTagText} ${legality.reason}`;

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
  culturalReligiousNote?: string;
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
    culturalReligiousNote,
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
    const effExecAge = Math.min(
      accused.age ?? 18,
      accused.birthYear !== undefined ? (world.currentYear || 1042) - accused.birthYear : 99
    );
    const isChildExecution = effExecAge < 16;
    const causeText = `Judicial Execution (${method})`;
    if (onKillCharacter) {
      onKillCharacter(accused, causeText, world, 'Execution');
    } else {
      fallbackKillCharacter(accused, causeText, world);
    }
    recalculateFeudalDemesne(world);
    if (judge && judge.isAlive !== false) {
      autoEnfeoffExcessHoldings(judge, world);
    }
    judge.dread = Math.min(100, (judge.dread || 10) + (isChildExecution ? 22 : 10));
    if (isChildExecution) {
      judge.piety = Math.max(0, (judge.piety || 50) - 45);
      judge.prestige = Math.max(-200, (judge.prestige || 100) - 25);
      maybeAwardEpithet(judge, 'scourge', world);
      // Heavy opinion shock among parents/kin and righteous vassals
      const charList = idx?.livingChars || (world.characters || []).filter((c) => c.isAlive !== false);
      for (const obs of charList) {
        if (obs.id === judge.id || obs.id === accused.id) continue;
        const isParent = obs.id === accused.motherId || obs.id === accused.knownFatherId;
        const isCloseKin =
          isParent ||
          (obs.houseName &&
            accused.houseName &&
            obs.houseName.toLowerCase() === accused.houseName.toLowerCase());
        const obsTraits = collectAllCharacterTraits(obs);
        const isMoralCritic =
          obs.role === 'Court Chaplain' ||
          obs.role === 'High Inquisitor' ||
          obsTraits.includes('Compassionate') ||
          obsTraits.includes('Just') ||
          obsTraits.includes('Pious');
        if (isParent) {
          if (!obs.opinions) obs.opinions = {};
          obs.opinions[judge.id] = Math.max(-100, (obs.opinions[judge.id] ?? 0) - 70);
          obs.rivalId = judge.id;
        } else if (isCloseKin && obs.realmId === judge.realmId) {
          if (!obs.opinions) obs.opinions = {};
          obs.opinions[judge.id] = Math.max(-100, (obs.opinions[judge.id] ?? 0) - 42);
        } else if (obs.realmId === judge.realmId && isMoralCritic) {
          if (!obs.opinions) obs.opinions = {};
          obs.opinions[judge.id] = Math.max(-100, (obs.opinions[judge.id] ?? 0) - 28);
        }
      }
      if (getCharacterSocialTier(accused, world) !== 'commoner') {
        registerHouseFeud(
          judge.houseName,
          accused.houseName,
          `execution of the child ${accused.name} (age ${accused.age})`,
          undefined,
          world,
          90
        );
      }
    }
  } else if (sentence === 'Oubliette') {
    accused.isImprisoned = true;
    if (accused.courtPosition) accused.courtPosition.orbit = 'NONE';
    const traits = accused.v17Traits || [];
    if (!traits.includes('Imprisoned')) traits.push('Imprisoned');
    if (worldRand(world, 'justice_punish', accused.id, 'oubliette_ill') < 0.3 && !traits.includes('Ill')) traits.push('Ill');
    accused.v17Traits = traits;
    accused.stress = Math.min(300, (accused.stress || 0) + 65);
    judge.dread = Math.min(100, (judge.dread || 10) + 10);
  } else if (sentence === 'Imprisonment' || sentence === 'Penal Labor') {
    accused.isImprisoned = true;
    if (accused.courtPosition) accused.courtPosition.orbit = 'NONE';
    const traits = accused.v17Traits || [];
    if (!traits.includes('Imprisoned')) traits.push('Imprisoned');
    accused.v17Traits = traits;
    if (sentence === 'Penal Labor') {
      accused.stress = Math.min(300, (accused.stress || 0) + 25);
      if (burg) {
        burg.devastation = Math.max(0, (burg.devastation || 0) - 5);
        burg.developmentLevel = Math.min(100, (burg.developmentLevel || 20) + 0.6);
        burg.treasury = Math.round(((burg.treasury || 0) + 8) * 10) / 10;
      }
    }
  } else if (sentence === 'Mutilation / Blinding') {
    const traits = accused.v17Traits || [];
    const injury = worldRand(world, 'justice_punish', accused.id, 'mutilate') < 0.5 ? 'Blinded' : 'Maimed';
    if (!traits.includes(injury)) traits.push(injury);
    accused.v17Traits = traits;
    accused.stress = Math.min(300, (accused.stress || 0) + 55);
    accused.prestige = Math.max(0, (accused.prestige || 100) - 65);
    accused.baseProwess = Math.max(1, (accused.baseProwess || 8) - 4);
    judge.dread = Math.min(100, (judge.dread || 10) + 12);
  } else if (sentence === 'Branding & Pillory') {
    const traits = accused.v17Traits || [];
    if (!traits.includes('Branded')) traits.push('Branded');
    accused.v17Traits = traits;
    accused.prestige = Math.max(0, (accused.prestige || 100) - 55);
    accused.stress = Math.min(300, (accused.stress || 0) + 30);
    judge.dread = Math.min(100, (judge.dread || 10) + 4);
    if (burg) burg.unrest = Math.max(0, Math.round(((burg.unrest || 0) - 2) * 10) / 10);
  } else if (sentence === 'Flogging / Whipping') {
    accused.stress = Math.min(300, (accused.stress || 0) + 35);
    accused.prestige = Math.max(0, (accused.prestige || 100) - 30);
    if (worldRand(world, 'justice_punish', accused.id, 'flog_wound') < 0.25) {
      const traits = accused.v17Traits || [];
      if (!traits.includes('Wounded')) traits.push('Wounded');
      accused.v17Traits = traits;
    }
    if (burg) burg.unrest = Math.max(0, Math.round(((burg.unrest || 0) - 2) * 10) / 10);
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
    if (accused.courtPosition) accused.courtPosition.orbit = 'NONE';
    accused.stress = Math.min(300, (accused.stress || 0) + 15);
  } else if (sentence === 'Outlawry') {
    accused.isBanished = true;
    accused.prestige = Math.max(0, (accused.prestige || 100) - 90);
    if (accused.courtPosition) accused.courtPosition.orbit = 'NONE';
    const traits = accused.v17Traits || [];
    if (!traits.includes('Exiled')) traits.push('Exiled');
    if (!traits.includes('Outlaw')) traits.push('Outlaw');
    accused.v17Traits = traits;
    if (getCharacterSocialTier(accused, world) !== 'commoner') {
      confiscateToJudgeOrCrown(true);
    }
    accused.claims = [];
  } else if (sentence === 'Banishment') {
    accused.isBanished = true;
    if (getCharacterSocialTier(accused, world) === 'high_noble') {
      accused.role = 'Exiled Claimant';
    }
    if (accused.courtPosition) accused.courtPosition.orbit = 'NONE';
    if (['Marshal', 'Spymaster', 'Steward', 'Chancellor', 'Chaplain', 'Court Chaplain'].includes(accused.role || '')) {
      accused.role = 'Exiled Claimant';
    }
    const traits = accused.v17Traits || [];
    if (!traits.includes('Exiled')) traits.push('Exiled');
    accused.v17Traits = traits;
  } else if (sentence === 'Monastic Confinement') {
    accused.isMonk = true;
    if (accused.courtPosition) accused.courtPosition.orbit = 'NONE';
    if (getCharacterSocialTier(accused, world) !== 'commoner') {
      confiscateToJudgeOrCrown(false);
    }
    accused.claims = [];
    const clergyEstate = realm ? world.estatesByRealm?.[realm.id]?.estates?.Clergy : undefined;
    if (clergyEstate) clergyEstate.loyalty = Math.min(100, (clergyEstate.loyalty ?? 50) + 1.5);
  } else if (sentence === 'Wergild / Fine' || sentence === 'Fine & Confiscation' || sentence === 'Royal Pardon Sale') {
    const rate = sentence === 'Fine & Confiscation' ? 0.45 : sentence === 'Royal Pardon Sale' ? 0.35 : 0.25;
    const avail = Math.max(0, accused.treasury || 0);
    const fine = avail <= 0 ? 0 : Math.min(avail, Math.max(15, Math.round(avail * rate)));
    accused.treasury = Math.max(0, Math.round((avail - fine) * 10) / 10);
    if (fine > 0) {
      if (sentence === 'Royal Pardon Sale' && realm) {
        realm.treasury = Math.round(((realm.treasury || 0) + fine) * 10) / 10;
        recordRealmBudgetExtra(realm, world, 'scutageAndAidsIncome', fine);
      } else if (sentence === 'Fine & Confiscation' && realm) {
        const crownShare = Math.round(fine * 0.5 * 10) / 10;
        realm.treasury = Math.round(((realm.treasury || 0) + crownShare) * 10) / 10;
        recordRealmBudgetExtra(realm, world, 'scutageAndAidsIncome', crownShare);
        judge.treasury = Math.round(((judge.treasury || 0) + (fine - crownShare)) * 10) / 10;
      } else if (crimeRecord?.victimId) {
        const charById = idx?.charById || new Map((world.characters || []).map((c) => [c.id, c]));
        const vic = charById.get(crimeRecord.victimId);
        if (vic && vic.isAlive) vic.treasury = Math.round(((vic.treasury || 0) + fine * 0.7) * 10) / 10;
        judge.treasury = Math.round(((judge.treasury || 0) + fine * 0.3) * 10) / 10;
        // Blood-price Wergild cools active House Feuds between victim & accused kin!
        if (sentence === 'Wergild / Fine' && vic?.houseName && accused.houseName) {
          const existingFeud = areHousesInFeud(vic.houseName, accused.houseName, world);
          if (existingFeud) {
            existingFeud.severity = Math.max(10, existingFeud.severity - 20);
          }
        }
      } else {
        judge.treasury = Math.round(((judge.treasury || 0) + fine) * 10) / 10;
      }
    }
  } else if (sentence === 'Demand Hostage') {
    if (!judge.hooksHeld) judge.hooksHeld = [];
    if (!accused.hooksOnMe) accused.hooksOnMe = [];
    const hostageHook = {
      targetId: accused.id,
      targetName: accused.name,
      holderId: judge.id,
      holderName: judge.name,
      type: 'Strong' as const,
      reason: `Judicial Hostage Surety (${crimeLabel})`,
    };
    judge.hooksHeld.push(hostageHook);
    accused.hooksOnMe.push(hostageHook);
    accused.loyalty = Math.max(accused.loyalty ?? 60, 62);
  } else if (sentence === 'Title Revocation' || sentence === 'Stocks / Strip Title') {
    accused.prestige = Math.max(0, (accused.prestige || 100) - (sentence === 'Title Revocation' ? 80 : 40));
    if (sentence === 'Title Revocation' || getCharacterSocialTier(accused, world) !== 'commoner') {
      confiscateToJudgeOrCrown(true);
    } else {
      accused.stress = Math.min(300, (accused.stress || 0) + 25);
      if (burg) burg.unrest = Math.max(0, Math.round(((burg.unrest || 0) - 1.5) * 10) / 10);
    }
  } else if (sentence === 'Pilgrimage Penance') {
    accused.piety = Math.min(500, (accused.piety || 50) + 12);
    accused.stress = Math.max(0, (accused.stress || 0) - 10);
    judge.piety = Math.min(500, (judge.piety || 50) + 8);
    if (burg) burg.unrest = Math.max(0, Math.round(((burg.unrest || 0) - 3) * 10) / 10);
    const clergyEstate = realm ? world.estatesByRealm?.[realm.id]?.estates?.Clergy : undefined;
    if (clergyEstate) clergyEstate.loyalty = Math.min(100, (clergyEstate.loyalty ?? 50) + 2);
  } else if (sentence === 'Public Penance') {
    accused.piety = Math.max(0, (accused.piety || 50) - 15);
    accused.prestige = Math.max(0, (accused.prestige || 100) - 25);
    if (burg) burg.unrest = Math.max(0, Math.round(((burg.unrest || 0) - 2) * 10) / 10);
    const clergyEstate = realm ? world.estatesByRealm?.[realm.id]?.estates?.Clergy : undefined;
    if (clergyEstate) clergyEstate.loyalty = Math.min(100, (clergyEstate.loyalty ?? 50) + 1.5);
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

  const rawVictimChar = crimeRecord?.victimId
    ? idx?.charById.get(crimeRecord.victimId) || (world.characters || []).find((c) => c.id === crimeRecord.victimId)
    : undefined;
  const victimChar =
    rawVictimChar && rawVictimChar.id !== accused.id && rawVictimChar.realmId === accused.realmId
      ? rawVictimChar
      : undefined;

  // Layer 5 & 6: Judicial Record, Appeals, Memories, Epithets & Chronicles
  const safeVictimId =
    victimChar?.id || (crimeRecord?.victimId && crimeRecord.victimId !== accused.id ? crimeRecord.victimId : undefined);
  const record: JudicialSentenceRecord = {
    id: nextDeterministicId(world, 'sent'),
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
    victimId: safeVictimId,
    victimName: victimChar ? formatCharacterDisplayName(victimChar) : undefined,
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
    culturalReligiousNote,
  };

  if (!world.judicialSentences) world.judicialSentences = [];
  world.judicialSentences.unshift(record);

  const sentenceSeverityNorm =
    sentence === 'Execution'
      ? 1.0
      : sentence === 'Oubliette' || sentence === 'Mutilation / Blinding' || sentence === 'Title Revocation'
      ? 0.8
      : sentence === 'Banishment' || sentence === 'Outlawry' || sentence === 'Imprisonment' || sentence === 'Penal Labor'
      ? 0.6
      : sentence === 'Wergild / Fine' || sentence === 'Fine & Confiscation' || sentence === 'House Arrest'
      ? 0.35
      : 0.1;
  const isMercifulRuling =
    sentence === 'Acquittal' || sentence === 'Public Penance' || sentence === 'Pilgrimage Penance' || sentence === 'Wergild / Fine';
  const precedentKey = crimeDef?.id || crimeRecord?.crimeId || 'general';
  const devEval = evaluatePrecedentDeviationCost(realm, courtType, precedentKey, sentenceSeverityNorm, world);
  if (realm && devEval.cost > 0.25) {
    judge.prestige = Math.max(-200, Math.round((judge.prestige || 0) - devEval.cost * 18));
  }
  recordCourtPrecedentAndPersona(realm, courtType, precedentKey, sentenceSeverityNorm, isMercifulRuling, world);
  if (crimeRecord?.id) {
    recordCausalEdge(world, {
      causeEventId: crimeRecord.id,
      effectEventId: record.id,
      weight: Math.min(1, 0.45 + (record.gravity ?? 5) * 0.05),
      tag: 'coercion',
      lagMonths: 1,
      actorIds: [judge.id, accused.id],
    });
  }
  if (world.judicialSentences.length > 2400) {
    const evicted = world.judicialSentences.splice(2400);
    if (!world.archivedJudicialStatsByYear) world.archivedJudicialStatsByYear = {};
    for (const oldRec of evicted) {
      const yr = oldRec.year || world.currentYear || 1042;
      const prev = world.archivedJudicialStatsByYear[yr] || { total: 0, executions: 0 };
      prev.total += 1;
      if (oldRec.sentence === 'Execution') prev.executions += 1;
      world.archivedJudicialStatsByYear[yr] = prev;
    }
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
    sentence === 'Mutilation / Blinding' ||
    sentence === 'Outlawry' ||
    legality.verdict !== 'Lawful' ||
    (crimeRecord?.gravity ?? crimeDef?.gravity ?? 0) >= 6;
  if (isNotableTrial) {
    if (!world.history) world.history = [];
    const ageSuffix = (accused.age ?? 18) < 16 ? ` [Child, age ${accused.age}]` : '';
    const crNoteSuffix = culturalReligiousNote ? ` [${culturalReligiousNote}]` : '';
    const trialEventId = nextDeterministicId(world, 'hist_trial');
    pushHistoricalEvent(world, {
      id: trialEventId,
      year: world.currentYear,
      title: `${courtType} Trial: ${accused.name}${ageSuffix} (${sentence})`,
      category: 'Justice & Trials',
      description: `${judge.name} presided over ${courtType} Court in the trial of ${accused.name}${ageSuffix} for ${crimeLabel} (${evidenceStrength} evidence · ${crossClassTag}). Outcome: ${sentence}${executionMethod ? ` (${executionMethod})` : ''}.${crNoteSuffix} ${rollSummary}. ${legality.reason}`,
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
    // Doppler-effect propagation: sharp fairness/dignity peak at the seat,
    // attenuated autonomy echoes across neighboring shires, and a stretched
    // tyranny/reputation tail into neighboring realms.
    const tier = getCharacterSocialTier(accused, world);
    const tierMult =
      tier === 'high_noble'
        ? 0.92
        : tier === 'gentry'
        ? 0.72
        : tier === 'civic_clergy'
        ? 0.65
        : 0.48;
    const isHarsh =
      sentence === 'Execution' ||
      sentence === 'Mutilation / Blinding' ||
      sentence === 'Outlawry' ||
      sentence === 'Oubliette';
    const isUnlawful = legality.verdict !== 'Lawful';
    const waveIntensity =
      sentence === 'Acquittal'
        ? (isUnlawful ? 0.28 : -0.18) * tierMult
        : (isUnlawful ? 0.72 : isHarsh ? 0.42 : 0.22) * tierMult;
    registerDopplerWave(world, {
      sourceEventId: trialEventId,
      waveType: 'judicial',
      tag: isUnlawful ? 'coercion' : 'reputation',
      sourceBurgId: accused.homeBurgId,
      sourceRealmId: accused.realmId,
      intensity: waveIntensity,
      epicenterChannel: isUnlawful ? 'fairness' : 'dignity',
      nearChannel: 'fairness',
      midChannel: 'autonomy',
      tailChannel: 'dignity',
      tailTag: 'reputation',
      label: `${courtType} judgement on ${accused.name}`,
    });
  }

  recordBehaviorChannel(
    judge,
    sentence === 'Execution' || sentence === 'Mutilation / Blinding' || sentence === 'Oubliette'
      ? 'aggressive'
      : sentence === 'Acquittal' || sentence === 'Public Penance' || sentence === 'Pilgrimage Penance'
      ? 'conciliatory'
      : sentence === 'Wergild / Fine' || sentence === 'Fine & Confiscation' || sentence === 'Royal Pardon Sale'
      ? 'extractive'
      : 'cautious',
    false,
    world
  );
  if (accused.isAlive) {
    applyEventAppraisal(
      accused,
      {
        tick: (world.currentYear || 1042) * 12 + (world.month || 1),
        valence: sentence === 'Acquittal' ? 0.8 : -0.85,
        agency: -0.75,
        expectancyViolation: legality.verdict === 'Lawful' ? 0.35 : 0.85,
        isLoss: sentence !== 'Acquittal',
        isThreat: sentence !== 'Acquittal',
      },
      world
    );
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
  // No hard block on executions by age or gender; culture/religion penalties are assessed in evaluateExecutionLegality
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

  const rawCrimeDef = getCrimeDefinition(crime);
  const matchedCrime = (subject.crimes || []).find(
    (cr) => !cr.resolved && (cr.crimeId === rawCrimeDef?.id || cr.label.toLowerCase() === crime.toLowerCase())
  );
  const resolvedCharge = resolveMinorAppropriateCharge(
    subject,
    matchedCrime?.label || rawCrimeDef?.label || crime,
    rawCrimeDef,
    world
  );
  const crimeDef = resolvedCharge.crimeDef;
  if (resolvedCharge.wasRemapped && matchedCrime) {
    matchedCrime.crimeId = resolvedCharge.crimeId;
    matchedCrime.label = resolvedCharge.crimeLabel;
    matchedCrime.crimeType = resolvedCharge.crimeLabel;
  }
  const effectiveCrimeLabel = resolvedCharge.wasRemapped
    ? resolvedCharge.crimeLabel
    : matchedCrime?.label || crimeDef?.label || crime;
  const evidenceStrength: EvidenceStrength = passedEv || matchedCrime?.evidenceStrength || 'Rumored';

  const arrest = attemptArrest({
    judge,
    accused: subject,
    crimeIdOrLabel: resolvedCharge.crimeId || crime,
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

  const crBenchProfile = resolveJudicialCultureReligionProfile(judge, subject, world);
  const record = applySixConsequenceLayers({
    judge,
    accused: subject,
    sentence,
    executionMethod: execMethod,
    crimeLabel: effectiveCrimeLabel,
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
    culturalReligiousNote: crBenchProfile.summaryTag,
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
  const appealJustice = realm?.realmLaws?.justice || world.realmLaws?.justice;
  const modifier = Math.round(
    ((subject.baseDiplomacy || 8) - 8) * 0.6 +
      (kingOpSubject - kingOpDuke) * 0.08 +
      (appealJustice === 'Noble Immunity' ? 3 : appealJustice === 'Draconian' ? -3 : 0)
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
      subject.v17Traits = subject.v17Traits.filter((t) => t !== 'Imprisoned' && t !== 'Exiled' && t !== 'Outlaw');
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
      subject.v17Traits = subject.v17Traits.filter((t) => t !== 'Imprisoned' && t !== 'Exiled' && t !== 'Outlaw');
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
  pushHistoricalEvent(world, {
    id: nextDeterministicId(world, 'hist_appeal'),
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
    if (!isUncovering || worldRand(world, 'justice_coldcase', realm.id, spymaster.id) > 0.35) continue;

    let realmSolved = 0;
    for (const suspect of realmChars) {
      if (realmSolved >= 1 || coldCasesSolved >= 3) break;
      if ((suspect.age ?? 16) < 16) continue;
      const coldIdx = (suspect.knownSecrets || []).findIndex((sk) => sk.startsWith('[Cold Case:'));
      if (coldIdx < 0) continue;
      const rawTag = suspect.knownSecrets[coldIdx];
      const idMatch = rawTag.match(/\[Cold Case:([^\]]+)\]/);
      const def = idMatch ? CRIME_BY_ID.get(idMatch[1]) : undefined;
      if (!def) continue;

      const investigateRoll = rollOpposedSkillCheck({
        actorStatName: 'Investigation',
        actorMod: statToDiceModifier(spymasterSkill) + (realm.councilTasks?.Spymaster === 'uncover_secrets' ? 2 : 0),
        opponentStatName: 'Subterfuge',
        opponentMod: statToDiceModifier(suspect.baseIntrigue),
      });
      if (investigateRoll.actorWon) {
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
  const activeRebelIds = new Set<string>();
  for (const f of world.factions || []) {
    if (f.ultimatumIssued) {
      if (f.leaderId) activeRebelIds.add(f.leaderId);
      for (const mid of f.members || []) activeRebelIds.add(mid);
    }
  }
  for (const wr of world.activeWars || []) {
    if (wr.attackerLeaderId) activeRebelIds.add(wr.attackerLeaderId);
  }

  const suspects = idx.livingChars.filter((c) => {
    if (c.isAlive === false || c.isBanished || c.isMonk || activeRebelIds.has(c.id)) return false;
    const openCrimes = (c.crimes || []).filter((cr) => !cr.resolved);
    if (openCrimes.length === 0) return false;
    if ((c.age ?? 0) >= 16) return true;
    // Minors may still face royal purges, treason, heresy, witchcraft, or hostage executions
    return (
      (c.age ?? 0) >= 6 &&
      openCrimes.some(
        (cr) =>
          (cr.gravity ?? 0) >= 8 ||
          /\b(treason|regicide|rebellion|heresy|witchcraft|poison|usurp|hostage)\b/i.test(
            `${cr.crimeId || ''} ${cr.label || ''}`
          )
      )
    );
  });

  for (const accused of suspects) {
    if (trialsHeld >= maxTrials) break;
    if (!accused.isAlive || accused.isBanished || accused.isMonk) continue;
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
          isSubjectWithinDucalDomain(c, accused, world, idx)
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
      if ((realm.tyranny || 0) >= 60) {
        // Trigger/escalate Great Charter constitutional restraint faction
        const monarch = idx.charById.get(realm.rulerId);
        const realmNobles = (idx.livingByRealm.get(realm.id) || []).filter(
          (c) =>
            c.id !== monarch?.id &&
            !c.isImprisoned &&
            (c.titleTier === 'Duke' || c.titleTier === 'Count' || c.titleTier === 'Baron')
        );
        if (realmNobles.length > 0) {
          if (!world.factions) world.factions = [];
          const leagueName = `Great Charter League (${realm.name})`;
          const existing = world.factions.find(
            (f) => f.name === leagueName || (f.name.includes('Liberty') && f.name.includes(realm.name)) || (f.name.includes('Great Charter') && f.name.includes(realm.name))
          );
          if (!existing) {
            const freeLeader = realmNobles.find(
              (n) => !world.factions!.some((f) => f.leaderId === n.id || f.members.includes(n.id))
            );
            if (freeLeader) {
              const leagueMembers = [
                freeLeader.id,
                ...realmNobles
                  .filter((n) => n.id !== freeLeader.id && !world.factions!.some((f) => f.leaderId === n.id))
                  .slice(0, 2)
                  .map((n) => n.id),
              ];
              world.factions.push({
                id: `fac_tyranny_${realm.id}_${world.currentYear}`,
                leaderId: freeLeader.id,
                name: leagueName,
                members: Array.from(new Set(leagueMembers)),
                ultimatumIssued: true,
              });
            }
          } else {
            if (monarch?.id) {
              existing.members = existing.members.filter((id) => id !== monarch.id);
              if (existing.leaderId === monarch.id) {
                const replacement =
                  existing.members[0] ||
                  realmNobles.find((n) => !world.factions!.some((f) => f.leaderId === n.id))?.id;
                if (replacement) {
                  existing.leaderId = replacement;
                  if (!existing.members.includes(replacement)) existing.members.unshift(replacement);
                } else {
                  world.factions = world.factions.filter((f) => f !== existing);
                  continue;
                }
              }
            }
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
    if ((idx.countiesByRulerId.get(char.id)?.length || 0) > 0) return true;
  } else {
    if ((world.realms || []).some((r) => r.rulerId === char.id)) return true;
    if ((world.burgs || []).some((b) => b.ownerId === char.id)) return true;
    if ((world.counties || []).some((ct) => ct.rulerId === char.id)) return true;
  }
  return false;
}

export function checkMarriageLegality(
  charA: Character,
  charB: Character,
  world: WorldState,
  charById?: Map<string, Character>,
  realmById?: Map<string, Realm>,
  opts?: {
    royalLookup?: RoyalLineageLookup;
    isRoyalA?: boolean;
    isRoyalB?: boolean;
    hindA?: MarriageHindranceResult;
    hindB?: MarriageHindranceResult;
    feudEnemyHouses?: Map<string, Set<string>>;
  }
): MarriageLegalityCheck {
  const isForeign = charA.realmId !== charB.realmId;

  if (!charA.isAlive || !charB.isAlive || charA.id === charB.id) {
    return { allowed: false, kinship: 'Unrelated', isBloodRelative: false, isCloseKin: false, isForeign, isRoyalMatch: false, reason: 'Both parties must be living distinct nobles.' };
  }
  if (charA.age < 18 || charB.age < 18) {
    return { allowed: false, kinship: 'Unrelated', isBloodRelative: false, isCloseKin: false, isForeign, isRoyalMatch: false, reason: 'Both nobles must be age 18 or older to wed.' };
  }
  const hasLivingSpouse = (c: Character) => {
    if (!c.spouseId) return false;
    const sp = charById ? charById.get(c.spouseId) : world.characters.find((x) => x.id === c.spouseId);
    return Boolean(sp && sp.isAlive !== false);
  };
  if (hasLivingSpouse(charA) || hasLivingSpouse(charB)) {
    return { allowed: false, kinship: 'Unrelated', isBloodRelative: false, isCloseKin: false, isForeign, isRoyalMatch: false, reason: 'One of the nobles is already wed.' };
  }
  if (charA.isMonk || charB.isMonk) {
    return { allowed: false, kinship: 'Unrelated', isBloodRelative: false, isCloseKin: false, isForeign, isRoyalMatch: false, reason: 'Monastic vows forbid marriage.' };
  }
  const hindA = opts?.hindA || evaluateMarriageHindrance(charA);
  const hindB = opts?.hindB || evaluateMarriageHindrance(charB);
  if (hindA.blocked || hindB.blocked) {
    return {
      allowed: false,
      kinship: 'Unrelated',
      isBloodRelative: false,
      isCloseKin: false,
      isForeign,
      isRoyalMatch: false,
      reason: hindA.blocked ? (hindA.reason || 'Marriage barred by personal condition.') : (hindB.reason || 'Marriage barred by personal condition.'),
    };
  }

  const targetRealmId = charA.realmId || charB.realmId;
  const marriageRealm = realmById && targetRealmId
    ? realmById.get(targetRealmId)
    : (world.realms || []).find((r) => r.id === targetRealmId);
  const consanguinity = marriageRealm?.realmLaws?.consanguinity || world.realmLaws?.consanguinity || 'Unrestricted';
  const foreignLaw = marriageRealm?.realmLaws?.foreignMarriage || world.realmLaws?.foreignMarriage || 'Open Alliances';

  if (isForeign && foreignLaw === 'Domestic Only') {
    return {
      allowed: false,
      kinship: 'Unrelated',
      isBloodRelative: false,
      isCloseKin: false,
      isForeign,
      isRoyalMatch: false,
      reason: 'Forbidden by Domestic-Only Marriage Law (foreign unions barred).',
    };
  }

  if (opts?.feudEnemyHouses) {
    if (opts.feudEnemyHouses.size > 0 && charA.houseName && charB.houseName) {
      const aLow = sanitizeHouseName(charA.houseName).toLowerCase();
      const bLow = sanitizeHouseName(charB.houseName).toLowerCase();
      if (aLow && bLow && aLow !== bLow && opts.feudEnemyHouses.get(aLow)?.has(bLow)) {
        const activeFeud = areHousesInFeud(charA.houseName, charB.houseName, world);
        if (activeFeud) {
          return {
            allowed: false,
            kinship: 'Unrelated',
            isBloodRelative: false,
            isCloseKin: false,
            isForeign,
            isRoyalMatch: false,
            reason: `Blocked by an active House Blood Feud (${activeFeud.reason}; severity ${Math.round(activeFeud.severity)}/100).`,
          };
        }
      }
    }
  } else {
    const activeFeud = areHousesInFeud(charA.houseName, charB.houseName, world);
    if (activeFeud) {
      return {
        allowed: false,
        kinship: 'Unrelated',
        isBloodRelative: false,
        isCloseKin: false,
        isForeign,
        isRoyalMatch: false,
        reason: `Blocked by an active House Blood Feud (${activeFeud.reason}; severity ${Math.round(activeFeud.severity)}/100).`,
      };
    }
  }

  const royalLookup = opts?.royalLookup;
  const isRoyalA =
    opts?.isRoyalA !== undefined
      ? opts.isRoyalA
      : charA.titleTier === 'King' || charA.titleTier === 'Emperor' || isCharacterRoyalLineage(charA, world, royalLookup);
  const isRoyalB =
    opts?.isRoyalB !== undefined
      ? opts.isRoyalB
      : charB.titleTier === 'King' || charB.titleTier === 'Emperor' || isCharacterRoyalLineage(charB, world, royalLookup);
  const isRoyalMatch = isRoyalA || isRoyalB;

  const countLivingKin = (name?: string) =>
    name ? (world.characters || []).filter((c) => c.isAlive !== false && c.houseName === name).length : 99;
  const isEndangeredLine = countLivingKin(charA.houseName) <= 4 || countLivingKin(charB.houseName) <= 4;
  const isHeirUrgent = ((charA.age || 22) >= 28 && !(charA.children?.length)) || ((charB.age || 22) >= 28 && !(charB.children?.length));

  if (
    isForeign &&
    foreignLaw === 'Royal Permission Only' &&
    !isRoyalMatch &&
    charA.titleTier !== 'Duke' &&
    charB.titleTier !== 'Duke' &&
    !isEndangeredLine &&
    !isHeirUrgent
  ) {
    return {
      allowed: false,
      kinship: 'Unrelated',
      isBloodRelative: false,
      isCloseKin: false,
      isForeign,
      isRoyalMatch,
      reason: 'Foreign marriages are restricted to Royal & Ducal houses under current Crown Law.',
    };
  }

  const kinship = detectKinshipRelation(charA, charB, world, charById);
  const isBloodRelative = kinship !== 'Unrelated' && kinship !== 'Step-Parent/Child';
  const isCloseKin =
    kinship === 'Parent/Child' ||
    kinship === 'Step-Parent/Child' ||
    kinship === 'Sibling' ||
    kinship === 'Avuncular';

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

  const marriageRel = ReligionEngine.getCompiledReligion(
    world,
    marriageRealm?.religionId || marriageRealm?.religion || charA.religionId
  );
  const marriageCult = CultureEngine.getCompiledCulture(
    world,
    charA.cultureId || marriageRealm?.cultureId || marriageRealm?.culture
  );
  const royalCloseKinExempt = Boolean(
    isRoyalMatch && marriageCult?.folkwayIds?.includes('close_kin_royal_marriages')
  );

  if (consanguinity === 'Strict Exogamy' && isBloodRelative && !royalCloseKinExempt) {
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
  if (consanguinity === 'Close-Kin Forbidden' && isCloseKin && !royalCloseKinExempt) {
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
  if (
    (marriageRel?.minKinshipDegrees || 2) >= 3 &&
    kinship === 'First Cousin' &&
    !royalCloseKinExempt
  ) {
    return {
      allowed: false,
      kinship,
      isBloodRelative,
      isCloseKin,
      isForeign,
      isRoyalMatch,
      reason: `Forbidden by ${marriageRel?.name || 'Sacred'} Canon (${marriageRel?.minKinshipDegrees}-degree kinship ban bars First Cousin unions).`,
    };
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
