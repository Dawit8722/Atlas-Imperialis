import { pushHistoricalEvent } from "./canonicalLedgerEngine";
import {
  WorldState,
  Character,
  PoliticalSystemState,
  CouncilBill,
  CouncilorVote,
  ReformPilot,
  GovernanceHealthMetrics,
  Realm,
  RealmLaws,
} from '../types/world';
import { computeHouseProfile } from './houseEngine';
import { getRealmChanceryEfficiency, recordRealmBudgetExtra } from './economyEngine';
import {
  computeCharacterInfluence,
  getArchetypeBehavioralProfile,
  getPrestigeRank,
  getStatusTraitMechanics,
} from './characterStandingEngine';
import { getGovernmentProfile } from './fantasyTables';
import { isCouncilOffice } from './childhoodAndCouncilEngine';
import { createDiceRng, rollDiceCheck, statToDiceModifier } from './diceEngine';
import { counterUnit, getDepthFlag, nextDeterministicId, worldRand } from './proceduralDepthCore';
import {
  getOrCreateRealmMemory,
  updateRealmPersonaEMA,
  type FactionProgram,
} from './institutionalMemoryEngine';

export interface ReformMetadata {
  pillar:
    | '1. Estates & Representation'
    | '2. Patronage & Exchequer'
    | '3. Courts & Chancery'
    | '4. Civic Assemblies'
    | '5. Estates & Minorities'
    | '6. Heralds & Learning'
    | '7. Chancery Records';
  key: keyof PoliticalSystemState;
  label: string;
  options: {
    value: string;
    shortLabel: string;
    effect: string;
    isProgressive: boolean;
  }[];
}

export const POLITICAL_REFORM_CATALOG: ReformMetadata[] = [
  // 1. Councils & Estates Representation
  {
    pillar: '1. Estates & Representation',
    key: 'votingSystem',
    label: 'Estates Assembly Charter',
    options: [
      { value: 'Plurality (FPTP)', shortLabel: 'Senior Lords', effect: 'Great magnates hold sway; higher faction friction', isProgressive: false },
      { value: 'Ranked-Choice (IRV)', shortLabel: 'Consensus Moot', effect: 'Balanced estate mediation; reduces polarization', isProgressive: true },
      { value: 'Proportional Representation', shortLabel: 'Estates General', effect: 'Broad shire & guild seats; curbs extremism', isProgressive: true },
    ],
  },
  {
    pillar: '1. Estates & Representation',
    key: 'redistricting',
    label: 'Shire & Ward Charters',
    options: [
      { value: 'Partisan Boundaries', shortLabel: 'Lordly Shires', effect: 'Gerrymandered fief seats; fuels discontent', isProgressive: false },
      { value: 'Independent Commission', shortLabel: 'Sworn Assize', effect: 'Fair shire representation; +Legitimacy', isProgressive: true },
    ],
  },
  {
    pillar: '1. Estates & Representation',
    key: 'suffrageAccess',
    label: 'Burgess & Commons Franchise',
    options: [
      { value: 'Property Franchise', shortLabel: 'Landed Gentry', effect: 'Restricted to landowners & guild elders', isProgressive: false },
      { value: 'Universal Accessible', shortLabel: 'Broad Franchise', effect: 'Wide town & yeoman voice; -Unrest', isProgressive: true },
    ],
  },
  // 2. Coin, Guilds & Patronage
  {
    pillar: '2. Patronage & Exchequer',
    key: 'campaignFinance',
    label: 'Patronage & Office Grants',
    options: [
      { value: 'Unrestricted Patronage', shortLabel: 'Open Patronage', effect: 'Wealthy magnates buy court favor', isProgressive: false },
      { value: 'Donation Caps & Vouchers', shortLabel: 'Gift Limits', effect: 'Curbs brazen office-buying at court', isProgressive: true },
    ],
  },
  {
    pillar: '2. Patronage & Exchequer',
    key: 'financialDisclosure',
    label: 'Exchequer & Tally Audits',
    options: [
      { value: 'Opaque Ledgers', shortLabel: 'Sealed Rolls', effect: 'High embezzlement & skimming risk', isProgressive: false },
      { value: 'Real-Time Public Disclosure', shortLabel: 'Open Pipe Rolls', effect: 'Audited treasury rolls; -50% theft', isProgressive: true },
    ],
  },
  {
    pillar: '2. Patronage & Exchequer',
    key: 'revolvingDoor',
    label: 'Steward & Bailiff Tenure',
    options: [
      { value: 'Unregulated Lobbying', shortLabel: 'Guild Capture', effect: 'Former stewards serve merchant syndicates', isProgressive: false },
      { value: 'Mandatory Cooling-Off', shortLabel: 'Restraint Statute', effect: 'Curbs post-office syndicate capture', isProgressive: true },
    ],
  },
  // 3. Courts & Crown Checks
  {
    pillar: '3. Courts & Chancery',
    key: 'judiciary',
    label: 'Royal Courts & Assizes',
    options: [
      { value: 'Crown-Controlled Courts', shortLabel: 'Star Chamber', effect: 'Arbitrary rulings; weak oversight', isProgressive: false },
      { value: 'Independent Judiciary & Oversight', shortLabel: 'Chartered Bench', effect: 'Protected jurists & auditors; catches graft', isProgressive: true },
    ],
  },
  {
    pillar: '3. Courts & Chancery',
    key: 'civilService',
    label: 'Chancery & Scribes',
    options: [
      { value: 'Political Patronage', shortLabel: 'Favored Clerks', effect: 'High administrative overhead & waste', isProgressive: false },
      { value: 'Merit-Based Civil Service', shortLabel: 'Examined Clerks', effect: '-35% waste; steady municipal upkeep', isProgressive: true },
    ],
  },
  {
    pillar: '3. Courts & Chancery',
    key: 'codifiedNorms',
    label: 'Codified Realm Charter',
    options: [
      { value: 'Unwritten Customs', shortLabel: 'Oral Custom', effect: 'Vulnerable to royal overreach', isProgressive: false },
      { value: 'Codified Norms & Term Limits', shortLabel: 'Written Charter', effect: 'Binding limits on crown prerogative', isProgressive: true },
    ],
  },
  // 4. Civic Moots & Guild Voice
  {
    pillar: '4. Civic Assemblies',
    key: 'citizensAssembly',
    label: 'Town Moots & Sworn Juries',
    options: [
      { value: 'None', shortLabel: 'Court Only', effect: 'Laws debated solely by court elites', isProgressive: false },
      { value: 'Sortition Citizens Assembly', shortLabel: 'Grand Jury Moot', effect: 'Sworn burgesses advise & back statutes', isProgressive: true },
    ],
  },
  {
    pillar: '4. Civic Assemblies',
    key: 'participatoryBudgeting',
    label: 'Municipal Tithe & Works',
    options: [
      { value: 'Centralized Allocation', shortLabel: 'Crown Purse', effect: 'Capital-directed spending only', isProgressive: false },
      { value: 'Participatory Budgeting', shortLabel: 'Guild Grants', effect: 'Towns steer public works; +SoL & Dev', isProgressive: true },
    ],
  },
  {
    pillar: '4. Civic Assemblies',
    key: 'decentralization',
    label: 'Provincial Liberties',
    options: [
      { value: 'Centralized Crown', shortLabel: 'Royal Bailiffs', effect: 'Strict capital control over provinces', isProgressive: false },
      { value: 'Devolved Local Autonomy', shortLabel: 'Town Charters', effect: 'Empowers cities; nurtures local trade', isProgressive: true },
    ],
  },
  // 5. Estates Harmony & Minorities
  {
    pillar: '5. Estates & Minorities',
    key: 'minorityProtection',
    label: 'Minority & Customary Rights',
    options: [
      { value: 'Majoritarian Rule', shortLabel: 'Dominant Rite', effect: 'Minority peoples suffer higher unrest', isProgressive: false },
      { value: 'Consociational Power-Sharing', shortLabel: 'Tolerance Charter', effect: 'Protects minority customs; -Rebellion', isProgressive: true },
    ],
  },
  {
    pillar: '5. Estates & Minorities',
    key: 'parity',
    label: 'Guild & Heir Inclusion',
    options: [
      { value: 'Traditional Exclusion', shortLabel: 'Old Order', effect: 'Narrow noble candidate pool', isProgressive: false },
      { value: 'Gender & Youth Parity', shortLabel: 'Open Charter', effect: 'Broadens capable officeholders', isProgressive: true },
    ],
  },
  // 6. Heralds, Chronicles & Learning
  {
    pillar: '6. Heralds & Learning',
    key: 'mediaIndependence',
    label: 'Broadsheets & Chroniclers',
    options: [
      { value: 'Factional Mouthpieces', shortLabel: 'Partisan Criers', effect: 'Cover-ups & rumor factions thrive', isProgressive: false },
      { value: 'Independent & Local Media', shortLabel: 'Free Scriptoria', effect: 'Independent chronicles expose abuses', isProgressive: true },
    ],
  },
  {
    pillar: '6. Heralds & Learning',
    key: 'civicEducation',
    label: 'Parish Schools & Colleges',
    options: [
      { value: 'Elite Scholarship', shortLabel: 'Cloister Only', effect: 'Commoners rely on rumor & hearsay', isProgressive: false },
      { value: 'Universal Civic & Media Literacy', shortLabel: 'Parish Schools', effect: 'Raises long-term Civic Trust & order', isProgressive: true },
    ],
  },
  {
    pillar: '6. Heralds & Learning',
    key: 'platformTransparency',
    label: 'Heraldic & Decree Proclamations',
    options: [
      { value: 'Opaque Rumors', shortLabel: 'Whisper Networks', effect: 'Hidden foreign & factional influence', isProgressive: false },
      { value: 'Heraldic & Algorithmic Transparency', shortLabel: 'Sealed Heralds', effect: 'Exposes foreign propaganda & agents', isProgressive: true },
    ],
  },
  // 7. Chancery Record-Keeping
  {
    pillar: '7. Chancery Records',
    key: 'eGovernance',
    label: 'Public Registry & Archives',
    options: [
      { value: 'Parchment Bottlenecks', shortLabel: 'Scattered Rolls', effect: 'Petty bribery & slow procurement', isProgressive: false },
      { value: 'Open Data & E-Services', shortLabel: 'Central Archive', effect: 'Faster tax audits & -25% petty bribery', isProgressive: true },
    ],
  },
];

export function createDefaultPoliticalSystem(): PoliticalSystemState {
  return {
    votingSystem: 'Plurality (FPTP)',
    redistricting: 'Partisan Boundaries',
    suffrageAccess: 'Property Franchise',
    campaignFinance: 'Unrestricted Patronage',
    financialDisclosure: 'Opaque Ledgers',
    revolvingDoor: 'Unregulated Lobbying',
    judiciary: 'Crown-Controlled Courts',
    civilService: 'Political Patronage',
    codifiedNorms: 'Unwritten Customs',
    citizensAssembly: 'None',
    participatoryBudgeting: 'Centralized Allocation',
    decentralization: 'Centralized Crown',
    minorityProtection: 'Majoritarian Rule',
    parity: 'Traditional Exclusion',
    mediaIndependence: 'Factional Mouthpieces',
    civicEducation: 'Elite Scholarship',
    platformTransparency: 'Opaque Rumors',
    eGovernance: 'Parchment Bottlenecks',
  };
}

function pickWeightedLaw<T extends string>(
  weights: Array<[T, number]>,
  randFn: () => number
): T {
  const valid = weights.filter(([, w]) => w > 0);
  const total = valid.reduce((acc, [, w]) => acc + w, 0);
  if (total <= 0) return weights[0][0];
  let roll = randFn() * total;
  for (const [val, w] of valid) {
    roll -= w;
    if (roll <= 0) return val;
  }
  return valid[valid.length - 1][0];
}

/**
 * Generates randomized, lore-consistent realm laws weighted by government type,
 * with optional cultural and religious overrides.
 */
export function generateGovernmentRealmLaws(
  government?: string,
  culture?: {
    preferredSuccession?: string;
    femaleCommandersAllowed?: boolean;
    folkwayIds?: string[];
  },
  religion?: {
    femaleCommandersAllowed?: boolean;
    marriageRule?: string;
  },
  prngNext?: () => number
): RealmLaws {
  let _lawDrawIdx = 0;
  const drawLaw =
    prngNext ||
    (() =>
      counterUnit(
        'realm_laws',
        'gov_gen',
        `${government}|${culture?.preferredSuccession || ''}|${religion?.marriageRule || ''}`,
        _lawDrawIdx++,
        'pick'
      ));
  const gov = getGovernmentProfile(government);

  let successionWeights: Array<[RealmLaws['succession'], number]> = [
    ['Primogeniture', 45],
    ['Partition', 38],
    ['Seniority', 10],
    ['Elective', 7],
  ];
  let genderWeights: Array<[RealmLaws['gender'], number]> = [
    ['Agnatic-Cognatic', 62],
    ['Agnatic', 26],
    ['Cognatic', 12],
  ];
  let authorityWeights: Array<[RealmLaws['authority'], number]> = [
    ['Limited', 48],
    ['High', 26],
    ['Autonomous', 20],
    ['Absolute', 6],
  ];
  let justiceWeights: Array<[RealmLaws['justice'], number]> = [
    ['Traditional', 62],
    ['Noble Immunity', 26],
    ['Draconian', 12],
  ];
  let consanguinityWeights: Array<[NonNullable<RealmLaws['consanguinity']>, number]> = [
    ['Close-Kin Forbidden', 50],
    ['Strict Exogamy', 30],
    ['Unrestricted', 20],
  ];
  let foreignMarriageWeights: Array<[NonNullable<RealmLaws['foreignMarriage']>, number]> = [
    ['Open Alliances', 58],
    ['Royal Permission Only', 30],
    ['Domestic Only', 12],
  ];
  let foreignInheritanceWeights: Array<[NonNullable<RealmLaws['foreignInheritance']>, number]> = [
    ['Permitted', 52],
    ['Crown Approval', 32],
    ['Salic Exclusion', 16],
  ];

  switch (gov.id) {
    case 'high_duchy':
      successionWeights = [['Primogeniture', 42], ['Partition', 43], ['Seniority', 10], ['Elective', 5]];
      authorityWeights = [['Limited', 54], ['Autonomous', 24], ['High', 22], ['Absolute', 0]];
      break;
    case 'sovereign_county':
      successionWeights = [['Partition', 45], ['Primogeniture', 40], ['Seniority', 10], ['Elective', 5]];
      authorityWeights = [['Autonomous', 40], ['Limited', 46], ['High', 14], ['Absolute', 0]];
      justiceWeights = [['Traditional', 74], ['Noble Immunity', 16], ['Draconian', 10]];
      break;
    case 'elective_crown':
      successionWeights = [['Elective', 78], ['Seniority', 12], ['Partition', 8], ['Primogeniture', 2]];
      authorityWeights = [['Autonomous', 44], ['Limited', 46], ['High', 10], ['Absolute', 0]];
      justiceWeights = [['Noble Immunity', 44], ['Traditional', 46], ['Draconian', 10]];
      foreignInheritanceWeights = [['Crown Approval', 46], ['Permitted', 34], ['Salic Exclusion', 20]];
      break;
    case 'crown_principality':
      successionWeights = [['Primogeniture', 55], ['Partition', 25], ['Seniority', 15], ['Elective', 5]];
      authorityWeights = [['High', 46], ['Limited', 38], ['Absolute', 16], ['Autonomous', 0]];
      foreignMarriageWeights = [['Royal Permission Only', 46], ['Open Alliances', 42], ['Domestic Only', 12]];
      foreignInheritanceWeights = [['Crown Approval', 46], ['Permitted', 38], ['Salic Exclusion', 16]];
      break;
    case 'palatine_march':
      successionWeights = [['Primogeniture', 60], ['Seniority', 20], ['Partition', 15], ['Elective', 5]];
      genderWeights = [['Agnatic', 48], ['Agnatic-Cognatic', 44], ['Cognatic', 8]];
      authorityWeights = [['High', 56], ['Limited', 24], ['Absolute', 20], ['Autonomous', 0]];
      justiceWeights = [['Draconian', 54], ['Traditional', 36], ['Noble Immunity', 10]];
      foreignMarriageWeights = [['Royal Permission Only', 48], ['Domestic Only', 26], ['Open Alliances', 26]];
      foreignInheritanceWeights = [['Salic Exclusion', 45], ['Crown Approval', 40], ['Permitted', 15]];
      break;
    case 'tribal_chiefdom':
      successionWeights = [['Partition', 44], ['Elective', 36], ['Seniority', 20], ['Primogeniture', 0]];
      genderWeights = [['Agnatic', 44], ['Agnatic-Cognatic', 40], ['Cognatic', 16]];
      authorityWeights = [['Autonomous', 70], ['Limited', 24], ['High', 6], ['Absolute', 0]];
      justiceWeights = [['Traditional', 80], ['Draconian', 14], ['Noble Immunity', 6]];
      consanguinityWeights = [['Strict Exogamy', 54], ['Close-Kin Forbidden', 36], ['Unrestricted', 10]];
      foreignInheritanceWeights = [['Salic Exclusion', 50], ['Permitted', 30], ['Crown Approval', 20]];
      break;
    case 'city_state':
      successionWeights = [['Elective', 76], ['Seniority', 14], ['Primogeniture', 10], ['Partition', 0]];
      genderWeights = [['Agnatic-Cognatic', 54], ['Cognatic', 30], ['Agnatic', 16]];
      authorityWeights = [['Autonomous', 52], ['Limited', 38], ['High', 10], ['Absolute', 0]];
      consanguinityWeights = [['Strict Exogamy', 44], ['Close-Kin Forbidden', 42], ['Unrestricted', 14]];
      foreignMarriageWeights = [['Open Alliances', 64], ['Royal Permission Only', 26], ['Domestic Only', 10]];
      foreignInheritanceWeights = [['Crown Approval', 46], ['Permitted', 34], ['Salic Exclusion', 20]];
      break;
    case 'imperial_autocracy':
      successionWeights = [['Primogeniture', 70], ['Seniority', 14], ['Partition', 10], ['Elective', 6]];
      genderWeights = [['Agnatic-Cognatic', 54], ['Agnatic', 34], ['Cognatic', 12]];
      authorityWeights = [['Absolute', 54], ['High', 38], ['Limited', 8], ['Autonomous', 0]];
      justiceWeights = [['Draconian', 58], ['Traditional', 30], ['Noble Immunity', 12]];
      consanguinityWeights = [['Unrestricted', 42], ['Close-Kin Forbidden', 42], ['Strict Exogamy', 16]];
      foreignMarriageWeights = [['Royal Permission Only', 58], ['Domestic Only', 22], ['Open Alliances', 20]];
      foreignInheritanceWeights = [['Crown Approval', 50], ['Salic Exclusion', 34], ['Permitted', 16]];
      break;
    case 'prince_bishopric':
    case 'theocratic_order':
    case 'monastic_commonwealth':
      successionWeights = [['Elective', 70], ['Seniority', 24], ['Primogeniture', 6], ['Partition', 0]];
      genderWeights = [['Agnatic', 46], ['Agnatic-Cognatic', 38], ['Cognatic', 16]];
      authorityWeights = [['High', 44], ['Limited', 40], ['Absolute', 16], ['Autonomous', 0]];
      justiceWeights = [['Draconian', 38], ['Traditional', 52], ['Noble Immunity', 10]];
      consanguinityWeights = [['Strict Exogamy', 66], ['Close-Kin Forbidden', 30], ['Unrestricted', 4]];
      foreignMarriageWeights = [['Domestic Only', 52], ['Royal Permission Only', 36], ['Open Alliances', 12]];
      foreignInheritanceWeights = [['Salic Exclusion', 56], ['Crown Approval', 34], ['Permitted', 10]];
      break;
    case 'merchant_republic':
    case 'free_imperial_league':
      successionWeights = [['Elective', 80], ['Seniority', 14], ['Primogeniture', 6], ['Partition', 0]];
      genderWeights = [['Agnatic-Cognatic', 58], ['Cognatic', 26], ['Agnatic', 16]];
      authorityWeights = [['Autonomous', 54], ['Limited', 38], ['High', 8], ['Absolute', 0]];
      justiceWeights = [['Traditional', 58], ['Noble Immunity', 26], ['Draconian', 16]];
      foreignMarriageWeights = [['Open Alliances', 74], ['Royal Permission Only', 20], ['Domestic Only', 6]];
      foreignInheritanceWeights = [['Crown Approval', 46], ['Permitted', 38], ['Salic Exclusion', 16]];
      break;
    case 'caliphal_emirate':
      successionWeights = [['Seniority', 34], ['Primogeniture', 34], ['Partition', 22], ['Elective', 10]];
      genderWeights = [['Agnatic', 64], ['Agnatic-Cognatic', 30], ['Cognatic', 6]];
      authorityWeights = [['High', 48], ['Absolute', 30], ['Limited', 22], ['Autonomous', 0]];
      justiceWeights = [['Draconian', 44], ['Traditional', 46], ['Noble Immunity', 10]];
      consanguinityWeights = [['Unrestricted', 52], ['Close-Kin Forbidden', 36], ['Strict Exogamy', 12]];
      foreignMarriageWeights = [['Royal Permission Only', 50], ['Open Alliances', 34], ['Domestic Only', 16]];
      foreignInheritanceWeights = [['Salic Exclusion', 44], ['Crown Approval', 40], ['Permitted', 16]];
      break;
    case 'clan_confederation':
    case 'steppe_khanate':
      successionWeights = [['Elective', 45], ['Partition', 35], ['Seniority', 20], ['Primogeniture', 0]];
      genderWeights = [['Agnatic', 48], ['Agnatic-Cognatic', 38], ['Cognatic', 14]];
      authorityWeights = [['Autonomous', 58], ['Limited', 30], ['High', 12], ['Absolute', 0]];
      justiceWeights = [['Traditional', 70], ['Draconian', 20], ['Noble Immunity', 10]];
      consanguinityWeights = [['Strict Exogamy', 54], ['Close-Kin Forbidden', 36], ['Unrestricted', 10]];
      foreignMarriageWeights = [['Open Alliances', 64], ['Royal Permission Only', 26], ['Domestic Only', 10]];
      foreignInheritanceWeights = [['Salic Exclusion', 46], ['Permitted', 34], ['Crown Approval', 20]];
      break;
    default:
      break;
  }

  // Cultural preference nudge (without overriding Republic/Theocracy Elective core)
  if (
    culture?.preferredSuccession &&
    gov.category !== 'Mercantile' &&
    gov.category !== 'Ecclesiastical'
  ) {
    successionWeights = successionWeights.map(([law, w]) =>
      law === culture.preferredSuccession ? [law, w + 25] : [law, w]
    );
  }

  // Gender adjustments from culture/religion
  const allowsEgalitarian =
    Boolean(culture?.femaleCommandersAllowed) ||
    Boolean(religion?.femaleCommandersAllowed) ||
    Boolean(culture?.folkwayIds?.includes('matrilineal_hearth'));
  if (allowsEgalitarian && religion?.femaleCommandersAllowed !== false) {
    genderWeights = [['Cognatic', 55], ['Agnatic-Cognatic', 40], ['Agnatic', 5]];
  } else if (religion?.femaleCommandersAllowed === false) {
    genderWeights = [['Agnatic', 62], ['Agnatic-Cognatic', 34], ['Cognatic', 4]];
  }

  if (religion?.marriageRule && /exogam/i.test(religion.marriageRule)) {
    consanguinityWeights = [['Strict Exogamy', 65], ['Close-Kin Forbidden', 30], ['Unrestricted', 5]];
  }

  return {
    succession: pickWeightedLaw(successionWeights, drawLaw),
    gender: pickWeightedLaw(genderWeights, drawLaw),
    authority: pickWeightedLaw(authorityWeights, drawLaw),
    justice: pickWeightedLaw(justiceWeights, drawLaw),
    consanguinity: pickWeightedLaw(consanguinityWeights, drawLaw),
    foreignMarriage: pickWeightedLaw(foreignMarriageWeights, drawLaw),
    foreignInheritance: pickWeightedLaw(foreignInheritanceWeights, drawLaw),
  };
}

export function ensureGovernanceInitialized(world: WorldState): void {
  const activeRealm =
    (world.playerRealmId
      ? world.realms?.find((r) => r.id === world.playerRealmId)
      : undefined) || world.realms?.[0];

  if (!world.realmLaws) {
    world.realmLaws = activeRealm?.realmLaws
      ? { ...activeRealm.realmLaws }
      : activeRealm
      ? generateGovernmentRealmLaws(activeRealm.government)
      : {
          succession: 'Partition',
          gender: 'Agnatic-Cognatic',
          authority: 'Limited',
          justice: 'Traditional',
          consanguinity: 'Close-Kin Forbidden',
          foreignMarriage: 'Open Alliances',
          foreignInheritance: 'Permitted',
        };
  }
  if (activeRealm && !activeRealm.realmLaws) {
    activeRealm.realmLaws = { ...world.realmLaws };
  }
  if (!world.politicalSystem) {
    world.politicalSystem = createDefaultPoliticalSystem();
  }
  if (!world.pendingBills) {
    world.pendingBills = [];
  }
  if (!world.legislativeHistory) {
    world.legislativeHistory = [];
  }
  if (!world.reformPilots) {
    world.reformPilots = [];
  }
  if (!world.governanceHealth) {
    world.governanceHealth = computeGovernanceHealth(world);
  }
}

export function computeGovernanceHealth(world: WorldState): GovernanceHealthMetrics {
  const ps = world.politicalSystem || createDefaultPoliticalSystem();
  const laws = world.realmLaws || {
    succession: 'Partition',
    gender: 'Agnatic-Cognatic',
    authority: 'Limited',
    justice: 'Traditional',
  };

  let dem = 14;
  if (ps.votingSystem === 'Ranked-Choice (IRV)') dem += 8;
  if (ps.votingSystem === 'Proportional Representation') dem += 11;
  if (ps.redistricting === 'Independent Commission') dem += 6;
  if (ps.suffrageAccess === 'Universal Accessible') dem += 7;
  if (ps.campaignFinance === 'Donation Caps & Vouchers') dem += 6;
  if (ps.judiciary === 'Independent Judiciary & Oversight') dem += 8;
  if (ps.codifiedNorms === 'Codified Norms & Term Limits') dem += 7;
  if (ps.citizensAssembly === 'Sortition Citizens Assembly') dem += 7;
  if (ps.participatoryBudgeting === 'Participatory Budgeting') dem += 5;
  if (ps.decentralization === 'Devolved Local Autonomy') dem += 5;
  if (ps.minorityProtection === 'Consociational Power-Sharing') dem += 6;
  if (ps.parity === 'Gender & Youth Parity') dem += 5;
  if (ps.mediaIndependence === 'Independent & Local Media') dem += 5;
  if (ps.civicEducation === 'Universal Civic & Media Literacy') dem += 4;
  if (laws.succession === 'Elective') dem += 5;
  if (laws.authority === 'Absolute') dem -= 10;
  if (laws.authority === 'High') dem -= 4;
  const democraticIndex = Math.max(0, Math.min(100, Math.round(dem)));

  let corr = 74;
  if (ps.campaignFinance === 'Donation Caps & Vouchers') corr -= 12;
  if (ps.financialDisclosure === 'Real-Time Public Disclosure') corr -= 13;
  if (ps.revolvingDoor === 'Mandatory Cooling-Off') corr -= 10;
  if (ps.judiciary === 'Independent Judiciary & Oversight') corr -= 12;
  if (ps.civilService === 'Merit-Based Civil Service') corr -= 9;
  if (ps.mediaIndependence === 'Independent & Local Media') corr -= 7;
  if (ps.eGovernance === 'Open Data & E-Services') corr -= 8;
  if (laws.justice === 'Noble Immunity') corr += 12;
  const corruptionRisk = Math.max(4, Math.min(98, Math.round(corr)));

  let trust = 34 + (100 - corruptionRisk) * 0.28;
  if (ps.suffrageAccess === 'Universal Accessible') trust += 6;
  if (ps.citizensAssembly === 'Sortition Citizens Assembly') trust += 8;
  if (ps.participatoryBudgeting === 'Participatory Budgeting') trust += 7;
  if (ps.civicEducation === 'Universal Civic & Media Literacy') trust += 8;
  if (ps.platformTransparency === 'Heraldic & Algorithmic Transparency') trust += 5;
  if (ps.codifiedNorms === 'Codified Norms & Term Limits') trust += 5;
  if (world.realmState === 'Civil War') trust -= 18;
  const civicTrust = Math.max(5, Math.min(100, Math.round(trust)));

  let minInc = 20;
  if (ps.minorityProtection === 'Consociational Power-Sharing') minInc += 30;
  if (ps.parity === 'Gender & Youth Parity') minInc += 20;
  if (ps.votingSystem === 'Proportional Representation') minInc += 15;
  if (ps.redistricting === 'Independent Commission') minInc += 10;
  if (laws.gender === 'Cognatic') minInc += 10;
  const minorityInclusion = Math.max(5, Math.min(100, Math.round(minInc)));

  let adminEff = 32;
  if (ps.civilService === 'Merit-Based Civil Service') adminEff += 25;
  if (ps.eGovernance === 'Open Data & E-Services') adminEff += 22;
  if (ps.financialDisclosure === 'Real-Time Public Disclosure') adminEff += 10;
  if (ps.decentralization === 'Devolved Local Autonomy') adminEff += 8;
  if (ps.participatoryBudgeting === 'Participatory Budgeting') adminEff += 6;
  const administrativeEfficiency = Math.max(10, Math.min(100, Math.round(adminEff)));

  const isRepublic = (world.realms?.find((r) => r.id === world.playerRealmId) || world.realms?.[0])?.government
    ?.toLowerCase()
    .includes('republic');
  const regimeType: GovernanceHealthMetrics['regimeType'] = isRepublic
    ? 'Syndic Oligarchy'
    : democraticIndex >= 72
    ? 'Deliberative Democracy'
    : democraticIndex >= 48
    ? 'Constitutional Commonwealth'
    : democraticIndex >= 30
    ? 'Chartered Constitutionalism'
    : (laws.authority === 'High' || laws.authority === 'Absolute') && administrativeEfficiency >= 55
    ? 'Bureaucratic Absolutism'
    : democraticIndex >= 20
    ? 'Transitional State'
    : 'Autocratic Patronage';

  return {
    regimeType,
    democraticIndex,
    corruptionRisk,
    civicTrust,
    minorityInclusion,
    administrativeEfficiency,
    crisisCatalystMonths: world.governanceHealth?.crisisCatalystMonths || 0,
    crisisCatalystReason: world.governanceHealth?.crisisCatalystReason,
  };
}

function getCouncilVoters(world: WorldState, realmId?: string): Character[] {
  const living = (world.characters || []).filter((c) => c.isAlive && !c.isImprisoned && !c.isBanished);
  const realmChars = realmId ? living.filter((c) => c.realmId === realmId) : living;
  const pool = realmChars.length > 0 ? realmChars : living;
  const realm = realmId ? world.realms?.find((r) => r.id === realmId) : undefined;
  const excludeMonarchId = realm?.rulerId || world.monarchId;

  const councilors = pool.filter((c) => isCouncilOffice(c.role) && c.id !== excludeMonarchId);

  // Also include prominent regional vassals / guild leaders so legislative consensus requires coalition breadth
  const regionalMagnates = pool
    .filter((c) => !isCouncilOffice(c.role) && c.id !== excludeMonarchId && (c.role === 'Vassal Duke' || c.role === 'Vassal Count' || c.role === 'Lord Mayor'))
    .sort((a, b) => (b.prestige || 0) - (a.prestige || 0))
    .slice(0, Math.max(2, 8 - councilors.length));

  const combined: Character[] = [];
  const seen = new Set<string>();
  for (const c of [...councilors, ...regionalMagnates]) {
    if (!seen.has(c.id)) {
      seen.add(c.id);
      combined.push(c);
    }
  }

  // Fallback if small court
  if (combined.length === 0) {
    return pool.filter((c) => c.id !== excludeMonarchId).slice(0, 5);
  }
  return combined.slice(0, 9);
}

function isAntiCorruptionOrChecksBill(key: string, val: string): boolean {
  return (
    key === 'campaignFinance' ||
    key === 'financialDisclosure' ||
    key === 'revolvingDoor' ||
    key === 'judiciary' ||
    key === 'civilService' ||
    key === 'codifiedNorms' ||
    key === 'eGovernance' ||
    key === 'mediaIndependence'
  ) && !val.includes('Unrestricted') && !val.includes('Opaque') && !val.includes('Unregulated') && !val.includes('Crown-Controlled') && !val.includes('Political Patronage') && !val.includes('Unwritten') && !val.includes('Parchment') && !val.includes('Factional');
}

function isParticipatoryOrInclusiveBill(key: string, val: string): boolean {
  return (
    key === 'votingSystem' ||
    key === 'redistricting' ||
    key === 'suffrageAccess' ||
    key === 'citizensAssembly' ||
    key === 'participatoryBudgeting' ||
    key === 'decentralization' ||
    key === 'minorityProtection' ||
    key === 'parity' ||
    key === 'civicEducation' ||
    key === 'platformTransparency' ||
    (key === 'gender' && val === 'Cognatic') ||
    (key === 'succession' && val === 'Elective')
  ) && !val.includes('Plurality') && !val.includes('Partisan') && !val.includes('Property') && val !== 'None' && !val.includes('Centralized') && !val.includes('Majoritarian') && !val.includes('Traditional') && !val.includes('Elite') && !val.includes('Opaque');
}

export function evaluateBillVotes(world: WorldState, bill: CouncilBill): void {
  ensureGovernanceInitialized(world);
  const monarch = world.characters.find((c) => c.id === bill.proposerId) || world.characters.find((c) => c.id === world.monarchId);
  const realmId = monarch?.realmId || world.realms?.[0]?.id;
  const voters = getCouncilVoters(world, realmId);
  const ps = world.politicalSystem!;
  const health = world.governanceHealth!;

  const isAntiCorr = isAntiCorruptionOrChecksBill(bill.targetKey, bill.proposedValue);
  const isDemReform = isParticipatoryOrInclusiveBill(bill.targetKey, bill.proposedValue);
  const hasPilot = Boolean(bill.localPilotCountyId) || (world.reformPilots || []).some((rp) => rp.reformKey === bill.targetKey && rp.proposedValue === bill.proposedValue && rp.isSuccessful);
  if (hasPilot && !bill.localPilotCountyId) {
    const pilot = (world.reformPilots || []).find((rp) => rp.reformKey === bill.targetKey && rp.proposedValue === bill.proposedValue && rp.isSuccessful);
    if (pilot) bill.localPilotCountyId = pilot.countyId;
  }

  const votes: CouncilorVote[] = [];
  const monarchDip = monarch?.baseDiplomacy || 10;
  const calcGravitas = (ch?: Character): number => {
    if (!ch?.organicGravitas) return 220;
    const g = ch.organicGravitas;
    const lin = g.lineagePrestige > 180 ? Math.log10(1 + g.lineagePrestige) * 52 : g.lineagePrestige;
    return Math.min(1000, Math.max(25, Math.round(g.militaryAutonomy + g.economicExtraction + g.populistLoyalty + lin + g.sovereignDebtHeld * 0.5)));
  };
  const monarchGravitas = calcGravitas(monarch);
  const monarchGravBonus = Math.max(-12, Math.min(20, Math.round((monarchGravitas - 350) * 0.035)));

  for (const v of voters) {
    const traits = new Set([...(v.personalityTraits || []), ...(v.v17Traits || [])]);
    const opinion = monarch ? (v.opinions?.[monarch.id] ?? 15) : 15;
    const loyalty = v.loyalty ?? 55;
    let score = (opinion - 10) * 0.65 + (loyalty - 50) * 0.45 + (monarchDip - 10) * 1.4 + monarchGravBonus;
    let reason = opinion >= 25 ? 'Respects sovereign leadership' : 'Wary of crown motives';

    if (monarch && v.friendId === monarch.id) {
      score += 22;
      reason = 'Sworn friend & trusted confidant of the Crown';
    } else if (monarch && v.rivalId === monarch.id) {
      score -= 34;
      reason = 'Bitter personal rivalry with the Crown blocks consensus';
    } else if (monarch && (v.grudges || []).some((gr) => gr.value <= -50)) {
      score -= 18;
      reason = 'Harbors unresolved court grudges';
    }

    // Trait & vested-interest alignments
    if (traits.has('Just') || traits.has('Compassionate') || traits.has('Honest') || v.aiArchetype === 'Honorable Paragon' || v.aiArchetype === 'Benevolent Builder') {
      if (isAntiCorr || isDemReform || bill.proposedValue === 'Traditional') {
        score += 24;
        reason = 'Supports institutional fairness & public accountability';
      }
      if (bill.targetKey === 'authority' && bill.proposedValue === 'Absolute') {
        score -= 28;
        reason = 'Opposes unchecked autocratic concentration';
      }
      if (bill.targetKey === 'justice' && (bill.proposedValue === 'Draconian' || bill.proposedValue === 'Noble Immunity')) {
        score -= 22;
        reason = 'Objects to unequal or draconian justice';
      }
    }

    if (traits.has('Greedy') || traits.has('Arbitrary') || traits.has('Deceitful') || v.aiArchetype === 'Ruthless Schemer' || v.aiArchetype === 'Hedonistic Tyrant') {
      if (isAntiCorr) {
        score -= 32;
        reason = 'Vested interest opposes transparency & anti-lobbying caps';
      }
      if (bill.targetKey === 'justice' && bill.proposedValue === 'Noble Immunity') {
        score += 28;
        reason = 'Favors aristocratic immunity from crown prosecution';
      }
      if (bill.targetKey === 'redistricting' && bill.proposedValue === 'Independent Commission') {
        score -= 24;
        reason = 'Resists losing partisan boundary control';
      }
    }

    if (traits.has('Ambitious') && (v.role === 'Vassal Duke' || v.role === 'Vassal Count')) {
      if (bill.targetKey === 'decentralization' && bill.proposedValue === 'Devolved Local Autonomy') {
        score += 26;
        reason = 'Welcomes devolved provincial autonomy';
      } else if (bill.targetKey === 'authority' && (bill.proposedValue === 'High' || bill.proposedValue === 'Absolute')) {
        score -= 30;
        reason = 'Refuses centralization of crown authority over fiefs';
      } else if (bill.targetKey === 'succession' && bill.proposedValue === 'Elective') {
        score += 25;
        reason = 'Favors an elective council voice in succession';
      }
    }

    if (traits.has('Zealous') || v.aiArchetype === 'Religious Zealot' || v.role === 'Court Chaplain') {
      if (bill.targetKey === 'gender' && bill.proposedValue === 'Cognatic') {
        score -= 16;
        reason = 'Traditional orthodoxy hesitates on full cognatic reform';
      } else if (bill.targetKey === 'minorityProtection' && bill.proposedValue === 'Consociational Power-Sharing') {
        score -= 10;
        reason = 'Cautious of sharing doctrinal primacy with minorities';
      } else if (bill.targetKey === 'civicEducation' || bill.targetKey === 'citizensAssembly') {
        score += 10;
      }
    }

    // Archetype, Status Trait, and Prestige Alignment across all 11 AI Archetypes
    const vArch = getArchetypeBehavioralProfile(v.aiArchetype);
    const vStatus = getStatusTraitMechanics(v.statusTrait);
    const monarchPrestige = getPrestigeRank(monarch?.prestige);
    score += Math.round(monarchPrestige.diplomaticBonus * 0.45);

    if (vArch.reformBias === 'education_merit' && (bill.targetKey === 'civicEducation' || bill.targetKey === 'civilService' || bill.targetKey === 'eGovernance')) {
      score += 22;
      reason = `${vArch.archetype} champions meritocratic & scholarly reform`;
    } else if (vArch.reformBias === 'centralization' && bill.targetKey === 'authority' && (bill.proposedValue === 'High' || bill.proposedValue === 'Absolute')) {
      score += 20;
      reason = `${vArch.archetype} backs unified military command authority`;
    } else if (
      vArch.reformBias === 'oligarchy' &&
      ((bill.targetKey === 'justice' && bill.proposedValue === 'Noble Immunity') ||
        ((bill.targetKey === 'campaignFinance' || bill.targetKey === 'revolvingDoor') && !isAntiCorr))
    ) {
      score += 18;
      reason = `${vArch.archetype} protects noble estate patronage & concessions`;
    } else if (vArch.reformBias === 'appease' && (bill.targetKey === 'decentralization' || isAntiCorr)) {
      score += 12;
      reason = `${vArch.archetype} yields to broad faction consensus`;
    } else if (vArch.reformBias === 'participatory' && (isDemReform || isAntiCorr)) {
      score += 18;
      reason = `${vArch.archetype} supports civic inclusion and fair charters`;
    }

    if (vStatus.traitName === 'Peasant Leader' && (isDemReform || bill.targetKey === 'participatoryBudgeting' || bill.targetKey === 'minorityProtection')) {
      score += 24;
      reason = 'Peasant Leader champions commons representation';
    } else if (vStatus.traitName === 'Crown Heir' && bill.targetKey === 'authority' && bill.proposedValue === 'High') {
      score += 14;
      reason = 'Crown Heir safeguards future sovereign prerogative';
    }

    if (v.role === 'Steward' || v.role === 'Lord Mayor') {
      if (bill.targetKey === 'eGovernance' || bill.targetKey === 'civilService' || bill.targetKey === 'participatoryBudgeting') {
        score += 18;
        reason = 'Recognizes fiscal & administrative efficiency gains';
      }
    }

    // D4 Institutional Memory: Realm Persona EMA & active Faction Programs modulate votes when LIVE
    const billRealmObj = realmId ? world.realms?.find((r) => r.id === realmId) : undefined;
    const d4Active = getDepthFlag(world, 'institutional_memory') === 'LIVE';
    if (d4Active && billRealmObj) {
      const mem = getOrCreateRealmMemory(billRealmObj, world);
      if (bill.targetKey === 'authority' && bill.proposedValue === 'High') {
        score += Math.round((mem.persona.centralization - 0.5) * 24);
      } else if (bill.targetKey === 'decentralization' && bill.proposedValue === 'Devolved Local Autonomy') {
        score += Math.round((0.5 - mem.persona.centralization) * 24);
      }
      if (isAntiCorr) {
        score += Math.round((mem.persona.litigiousness - 0.5) * 18);
      }
      const programs = (world as WorldState & { factionProgramsById?: Record<string, FactionProgram> })
        .factionProgramsById;
      if (programs) {
        for (const fac of world.factions || []) {
          if (!fac.members.includes(v.id)) continue;
          const prog = programs[fac.id];
          if (!prog) continue;
          if (
            (prog.targetDomain === 'authority' && bill.targetKey === 'decentralization') ||
            (prog.targetDomain === 'justice' && isAntiCorr) ||
            (prog.targetDomain === 'taxPolicy' && bill.targetKey === 'participatoryBudgeting')
          ) {
            score += Math.round(prog.urgency * 22);
            reason = `Backed by faction program (${prog.channel})`;
          }
        }
      }
    }

    // How Reform Actually Happens bonuses:
    if (bill.coalitionBuilt) {
      score += 18;
      if (score >= 0) reason = 'Aligned via cross-partisan coalition pact';
    }
    if (hasPilot) {
      score += 20;
      if (score >= 0) reason = 'Convinced by successful local municipal pilot';
    }
    if (health.crisisCatalystMonths > 0 || bill.crisisCatalystApplied) {
      score += 16;
      if (score >= 0 && isDemReform) reason = 'Pressured by public crisis catalyst window';
    }
    if (bill.citizenAssemblyEndorsed) {
      score += 12;
    }
    const chancery = realmId ? getRealmChanceryEfficiency(realmId, world) : null;
    if (chancery && chancery.reformSpeedMult > 1.0) {
      score += Math.round((chancery.reformSpeedMult - 1.0) * 32); // +25% Chancery reform speed -> +8 consensus momentum
    }

    const isPersuaded = bill.persuadedIds.includes(v.id);
    const hasHook = monarch?.hooksHeld?.some((h) => h.targetId === v.id) || (world.favors || []).some((f) => f.creditorId === monarch?.id && f.debtorId === v.id);

    let vote: 'Aye' | 'Nay' | 'Abstain' = isPersuaded ? 'Aye' : score >= 12 ? 'Aye' : score <= -6 ? 'Nay' : 'Abstain';
    if (isPersuaded) {
      reason = 'Sworn to support via coalition diplomacy or favor';
    }

    const vInfluence = computeCharacterInfluence(v, world);
    // Under Proportional Representation, regional lords carry balanced weight; under traditional councils high-Influence magnates carry 2x-4x seats
    const weight =
      ps.votingSystem === 'Proportional Representation'
        ? 1
        : vInfluence.councilVoteWeight;

    votes.push({
      voterId: v.id,
      voterName: v.name,
      role: v.role,
      vote,
      weight,
      reason,
      canFlipWithFavor: vote !== 'Aye' && Boolean(hasHook),
      canFlipWithDiplomacy: vote !== 'Aye',
    });
  }

  // If Citizens' Assembly is active, it sits as an advisory deliberative jury voting on reforms!
  if (ps.citizensAssembly === 'Sortition Citizens Assembly') {
    const jurySupports = isAntiCorr || isDemReform || bill.targetKey === 'authority' && bill.proposedValue === 'Limited';
    const juryVote: 'Aye' | 'Nay' | 'Abstain' =
      bill.citizenAssemblyEndorsed || jurySupports ? 'Aye' : bill.targetKey === 'authority' && bill.proposedValue === 'Absolute' ? 'Nay' : 'Abstain';
    votes.push({
      voterId: 'citizens_assembly_panel',
      voterName: "Citizens' Sortition Jury",
      role: 'Deliberative Panel',
      vote: juryVote,
      weight: 2,
      reason:
        juryVote === 'Aye'
          ? 'Sortition citizens panel endorses broader accountability & public welfare'
          : juryVote === 'Nay'
          ? 'Citizens panel rejects autocratic rollback'
          : 'Citizens panel awaits broader empirical debate',
      canFlipWithFavor: false,
      canFlipWithDiplomacy: false,
    });
  }

  const totalWeight = votes.reduce((acc, vt) => acc + vt.weight, 0) || 1;
  const ayeWeight = votes.filter((vt) => vt.vote === 'Aye').reduce((acc, vt) => acc + vt.weight, 0);

  bill.votes = votes;
  bill.ayePct = Math.round((ayeWeight / totalWeight) * 100) / 100;

  if (bill.status !== 'Enacted' && bill.status !== 'Rejected') {
    bill.status = bill.ayePct >= bill.requiredConsensusPct ? 'Consensus Reached' : 'Deliberating';
  }
}

export function computeRealmConstitutionalRegime(realm: Realm, world: WorldState): string {
  const gov = world.governanceHealth;
  const govLower = (realm.government || '').toLowerCase();
  if (/republic|mercant|guild|free city|signor/.test(govLower)) return 'Syndic Oligarchy';
  const codes = realm.realmLaws?.activeLawCodes || [];
  const auth = realm.realmLaws?.authority || 'Limited';
  const demIdx = gov?.democraticIndex ?? 20;
  const admEff = gov?.administrativeEfficiency ?? 35;
  if (demIdx >= 30 || codes.includes('Commons Charter') || codes.includes('Peer Trial Charter')) {
    return 'Chartered Constitutionalism';
  }
  if ((auth === 'High' || auth === 'Absolute') && admEff >= 55) {
    return 'Bureaucratic Absolutism';
  }
  if (admEff < 40 && demIdx < 20) {
    return 'Autocratic Patronage';
  }
  return 'Transitional State';
}

export function proposeCouncilBill(
  world: WorldState,
  params: {
    title: string;
    summary: string;
    category: 'crown_law' | 'political_reform';
    targetDomain: 'realmLaws' | 'politicalSystem';
    targetKey: string;
    proposedValue: string;
    proposerId?: string;
    realmId?: string;
  }
): { bill: CouncilBill; alreadyExisted: boolean } {
  ensureGovernanceInitialized(world);
  const proposer = world.characters?.find((c) => c.id === (params.proposerId || world.monarchId));
  const billRealm =
    (params.realmId ? world.realms?.find((r) => r.id === params.realmId) : undefined) ||
    (proposer?.realmId ? world.realms?.find((r) => r.id === proposer.realmId) : undefined) ||
    (world.playerRealmId ? world.realms?.find((r) => r.id === world.playerRealmId) : undefined) ||
    world.realms?.[0];
  const currentVal =
    params.targetDomain === 'realmLaws'
      ? String((billRealm?.realmLaws as any)?.[params.targetKey] || (world.realmLaws as any)?.[params.targetKey] || '')
      : String((world.politicalSystem as any)?.[params.targetKey] || '');

  const existing = (world.pendingBills || []).find(
    (b) =>
      b.targetDomain === params.targetDomain &&
      b.targetKey === params.targetKey &&
      b.proposedValue === params.proposedValue &&
      (!billRealm || !b.realmId || b.realmId === billRealm.id)
  );
  if (existing) {
    evaluateBillVotes(world, existing);
    return { bill: existing, alreadyExisted: true };
  }

  const requiredConsensusPct =
    params.category === 'political_reform' || (params.targetKey === 'authority' && params.proposedValue === 'Absolute')
      ? 0.60
      : 0.55;

  const bill: CouncilBill = {
    id: nextDeterministicId(world, 'bill'),
    title: params.title,
    summary: params.summary,
    category: params.category,
    targetDomain: params.targetDomain,
    targetKey: params.targetKey,
    proposedValue: params.proposedValue,
    previousValue: currentVal,
    proposerId: params.proposerId || world.monarchId || world.characters?.[0]?.id || '',
    proposedYear: world.currentYear || 1042,
    requiredConsensusPct,
    coalitionBuilt: false,
    citizenAssemblyEndorsed: false,
    crisisCatalystApplied: (world.governanceHealth?.crisisCatalystMonths || 0) > 0,
    persuadedIds: [],
    votes: [],
    ayePct: 0,
    status: 'Deliberating',
    realmId: billRealm?.id,
    realmName: billRealm?.name,
  };

  evaluateBillVotes(world, bill);
  world.pendingBills!.unshift(bill);
  return { bill, alreadyExisted: false };
}

export function buildReformCoalition(world: WorldState, billId: string): { success: boolean; message: string } {
  ensureGovernanceInitialized(world);
  const bill = (world.pendingBills || []).find((b) => b.id === billId);
  if (!bill) return { success: false, message: 'Legislative bill not found on the Council docket.' };
  if (bill.coalitionBuilt) return { success: false, message: 'A cross-faction coalition pact has already been forged for this bill.' };

  const monarch = world.characters.find((c) => c.id === bill.proposerId) || world.characters.find((c) => c.id === world.monarchId);
  const realm = world.realms?.find((r) => r.id === (monarch?.realmId || '')) || world.realms?.[0];
  const crownGold = realm?.treasury ?? monarch?.treasury ?? 0;
  const cost = 20;
  if (crownGold < cost) {
    return { success: false, message: `Insufficient Crown Fisc (${cost}g needed to host cross-partisan coalition conference).` };
  }
  if (realm) {
    const nextTreasury = Math.round((crownGold - cost) * 10) / 10;
    const actualPaid = Math.round((crownGold - nextTreasury) * 10) / 10;
    realm.treasury = nextTreasury;
    if (actualPaid > 0) recordRealmBudgetExtra(realm, world, 'diplomacyAndPatronage', actualPaid);
  } else if (monarch) {
    monarch.treasury = Math.round(((monarch.treasury || 0) - cost) * 10) / 10;
  }

  bill.coalitionBuilt = true;
  evaluateBillVotes(world, bill);
  return {
    success: true,
    message: `Cross-partisan coalition convened (${cost}g from Crown Fisc)! Consensus support rose to ${Math.round(bill.ayePct * 100)}%.`,
  };
}

export function launchLocalReformPilot(
  world: WorldState,
  reformKey: keyof PoliticalSystemState,
  proposedValue: string,
  countyId: string
): { success: boolean; message: string } {
  ensureGovernanceInitialized(world);
  const county = world.counties.find((c) => c.id === countyId) || world.counties[0];
  if (!county) return { success: false, message: 'No county available for a local pilot.' };

  const existing = (world.reformPilots || []).find(
    (p) => p.reformKey === reformKey && p.proposedValue === proposedValue && p.countyId === county.id
  );
  if (existing) {
    return { success: false, message: `${county.name} already piloted ${proposedValue}.` };
  }

  const monarch = world.characters.find((c) => c.id === world.monarchId);
  const realm = world.realms?.find((r) => r.id === (county.realmId || monarch?.realmId || '')) || world.realms?.[0];
  const crownGold = realm?.treasury ?? monarch?.treasury ?? 0;
  const pilotCost = 25;
  if (crownGold < pilotCost) {
    return { success: false, message: `Need ${pilotCost}g in Crown Fisc to fund municipal pilot in ${county.name}.` };
  }
  if (realm) {
    const nextTreasury = Math.round((crownGold - pilotCost) * 10) / 10;
    const actualPaid = Math.round((crownGold - nextTreasury) * 10) / 10;
    realm.treasury = nextTreasury;
    if (actualPaid > 0) {
      recordRealmBudgetExtra(realm, world, 'buildingSubsidies', actualPaid);
    }
  } else if (monarch) {
    monarch.treasury = Math.round(((monarch.treasury || 0) - pilotCost) * 10) / 10;
  }

  const pilot: ReformPilot = {
    id: nextDeterministicId(world, 'pilot'),
    reformKey,
    proposedValue,
    countyId: county.id,
    countyName: county.name,
    startedYear: world.currentYear || 1042,
    isSuccessful: true,
  };
  world.reformPilots!.unshift(pilot);
  county.development = Math.min(100, (county.development || 30) + 2);

  // Re-evaluate any matching open bills
  for (const bill of world.pendingBills || []) {
    if (bill.targetKey === reformKey && bill.proposedValue === proposedValue) {
      bill.localPilotCountyId = county.id;
      evaluateBillVotes(world, bill);
    }
  }

  return {
    success: true,
    message: `Local-to-National Pilot launched in ${county.name} (${pilotCost}g)! Empirical proof boosts Council consensus by +20%.`,
  };
}

export function persuadeCouncilorOnBill(
  world: WorldState,
  billId: string,
  voterId: string,
  method: 'diplomacy' | 'favor'
): { success: boolean; message: string } {
  ensureGovernanceInitialized(world);
  const bill = (world.pendingBills || []).find((b) => b.id === billId);
  if (!bill) return { success: false, message: 'Bill not found.' };
  if (bill.persuadedIds.includes(voterId)) return { success: false, message: 'Councilor already pledged support.' };

  const monarch = world.characters.find((c) => c.id === bill.proposerId) || world.characters.find((c) => c.id === world.monarchId);
  const realm = world.realms?.find((r) => r.id === (monarch?.realmId || '')) || world.realms?.[0];
  const voter = world.characters.find((c) => c.id === voterId);
  if (!voter) return { success: false, message: 'Councilor not found.' };

  if (method === 'favor') {
    const favorIdx = (world.favors || []).findIndex((f) => f.creditorId === monarch?.id && f.debtorId === voter.id);
    const hookIdx = monarch?.hooksHeld?.findIndex((h) => h.targetId === voter.id) ?? -1;
    if (favorIdx === -1 && hookIdx === -1) {
      return { success: false, message: `You hold no owed favor or hook over ${voter.name}.` };
    }
    if (favorIdx >= 0) world.favors!.splice(favorIdx, 1);
    else if (hookIdx >= 0 && monarch?.hooksHeld) monarch.hooksHeld.splice(hookIdx, 1);
  } else {
    const monarchHouse = monarch?.houseName ? computeHouseProfile(monarch.houseName, world) : null;
    const voterHouse = voter.houseName ? computeHouseProfile(voter.houseName, world) : null;
    const leverageDelta = (monarchHouse?.negotiatingPower || 0) - (voterHouse?.negotiatingPower || 0);
    const concessionCost = Math.max(5, Math.min(35, Math.round(15 - leverageDelta * 0.45)));
    const crownGold = realm?.treasury ?? monarch?.treasury ?? 0;
    if (crownGold < concessionCost) {
      return {
        success: false,
        message: `Need ${concessionCost}g in Crown Fisc for diplomatic concession (House ${voter.houseName} negotiating leverage).`,
      };
    }
    if (realm) {
      const nextTreasury = Math.round((crownGold - concessionCost) * 10) / 10;
      const actualPaid = Math.round((crownGold - nextTreasury) * 10) / 10;
      realm.treasury = nextTreasury;
      if (actualPaid > 0) recordRealmBudgetExtra(realm, world, 'diplomacyAndPatronage', actualPaid);
    } else if (monarch) {
      monarch.treasury = Math.round(((monarch.treasury || 0) - concessionCost) * 10) / 10;
    }
    if (!voter.opinions) voter.opinions = {};
    if (monarch) voter.opinions[monarch.id] = (voter.opinions[monarch.id] || 0) + 10;
  }

  bill.persuadedIds.push(voterId);
  evaluateBillVotes(world, bill);
  return {
    success: true,
    message: `${voter.name} pledged Aye to "${bill.title}". Consensus is now ${Math.round(bill.ayePct * 100)}%.`,
  };
}

export function attemptRatifyBill(world: WorldState, billId: string): { enacted: boolean; message: string } {
  ensureGovernanceInitialized(world);
  const idx = (world.pendingBills || []).findIndex((b) => b.id === billId);
  if (idx === -1) return { enacted: false, message: 'Bill is no longer on the legislative docket.' };

  const bill = world.pendingBills![idx];
  evaluateBillVotes(world, bill);

  if (bill.ayePct < bill.requiredConsensusPct) {
    const curPct = Math.round(bill.ayePct * 100);
    const reqPct = Math.round(bill.requiredConsensusPct * 100);
    return {
      enacted: false,
      message: `CONSENSUS BLOCKED (${curPct}% Aye vs ${reqPct}% needed): ${bill.title} cannot pass automatically. Build a coalition, pilot locally, or persuade dissenting councilors.`,
    };
  }

  // Enact into law (strictly scoped to the sponsoring realm!)
  const proposerChar = world.characters.find((c) => c.id === bill.proposerId);
  const billRealm =
    (bill.realmId ? world.realms?.find((r) => r.id === bill.realmId) : undefined) ||
    (proposerChar?.realmId ? world.realms?.find((r) => r.id === proposerChar.realmId) : undefined) ||
    (world.playerRealmId ? world.realms?.find((r) => r.id === world.playerRealmId) : undefined) ||
    world.realms?.[0];
  if (billRealm && !bill.realmId) {
    bill.realmId = billRealm.id;
    bill.realmName = billRealm.name;
  }
  const prevAuth = billRealm?.realmLaws?.authority;
  if (bill.targetDomain === 'realmLaws') {
    if (!billRealm || billRealm.id === world.playerRealmId) {
      (world.realmLaws as any)[bill.targetKey] = bill.proposedValue;
    }
    if (billRealm?.realmLaws) {
      (billRealm.realmLaws as any)[bill.targetKey] = bill.proposedValue;
    }
  } else if (!billRealm || billRealm.id === world.playerRealmId || billRealm.id === world.realms?.[0]?.id) {
    (world.politicalSystem as any)[bill.targetKey] = bill.proposedValue;
  }

  // Record active law codes on the enacting realm so Folio XIII Peer Trials match Folio XVIII 1-to-1
  if (billRealm?.realmLaws) {
    if (!billRealm.realmLaws.activeLawCodes) billRealm.realmLaws.activeLawCodes = [];
    const addCode = (code: string) => {
      if (!billRealm.realmLaws!.activeLawCodes!.includes(code)) {
        billRealm.realmLaws!.activeLawCodes!.push(code);
      }
    };
    const tLower = bill.title.toLowerCase();
    if (tLower.includes('exchequer audit')) addCode('Exchequer Audit Bill');
    if (tLower.includes('meritocratic chancery')) {
      addCode('Meritocratic Chancery Reform');
      // Actually promote a qualified lowborn/gentry courtier into Stewardship/Chancery so reform has real effect
      const realmLiving = (world.characters || []).filter(
        (c) => c.isAlive !== false && c.realmId === billRealm.id && !c.isImprisoned && c.age >= 20
      );
      const alreadyMerit = realmLiving.some(
        (c) => isCouncilOffice(c.role) && (c.titleTier === 'Commoner' || c.isNobleHouse === false)
      );
      if (!alreadyMerit) {
        const candidate = realmLiving
          .filter(
            (c) =>
              !isCouncilOffice(c.role) &&
              c.id !== billRealm.rulerId &&
              (c.titleTier === 'Commoner' || c.isNobleHouse === false || c.role === 'Court Physician' || c.role === 'Court Antiquarian')
          )
          .sort((a, b) => (b.baseStewardship || 10) + (b.baseLearning || 10) - ((a.baseStewardship || 10) + (a.baseLearning || 10)))[0];
        if (candidate) {
          candidate.role = 'Steward';
          candidate.title = `Examined Clerk & Royal Steward of ${billRealm.name}`;
        }
      }
    }
    if (tLower.includes('censorship')) {
      billRealm.realmLaws.censorship = true;
      addCode('Crown Censorship');
    }
    if (tLower.includes('peer trial') || tLower.includes('great charter')) addCode('Peer Trial Charter');
    if (tLower.includes('martial law')) addCode('Martial Law Code');
    if (tLower.includes('sanctuary')) addCode('Sanctuary Clemency');
    if (bill.targetKey === 'authority' && prevAuth && prevAuth !== bill.proposedValue && world.history) {
      pushHistoricalEvent(world, {
        id: nextDeterministicId(world, `hist_auth_${billRealm.id}`),
        year: world.currentYear || 1042,
        title: `Crown Authority Shifted: ${billRealm.name} (${prevAuth} → ${bill.proposedValue})`,
        category: 'Diplomacy',
        description: `By ratification of ${bill.title}, ${billRealm.name}'s Crown Authority moved from ${prevAuth} to ${bill.proposedValue}.`,
        primaryActorId: billRealm.rulerId,
        realmId: billRealm.id,
      });
    }
  }

  bill.status = 'Enacted';
  world.pendingBills!.splice(idx, 1);
  world.legislativeHistory!.unshift(bill);

  const monarch = proposerChar || world.characters.find((c) => c.id === world.monarchId);
  if (monarch) {
    monarch.prestige = (monarch.prestige || 200) + 25;
  }

  world.governanceHealth = computeGovernanceHealth(world);

  if (billRealm) {
    const isCentralizing = bill.targetKey === 'authority' && (bill.proposedValue === 'High' || bill.proposedValue === 'Absolute');
    const isDevolving = bill.targetKey === 'decentralization' && bill.proposedValue === 'Devolved Local Autonomy';
    const isMercantileReform =
      bill.targetKey === 'financialDisclosure' ||
      bill.targetKey === 'civilService' ||
      bill.targetKey === 'eGovernance';
    updateRealmPersonaEMA(
      billRealm,
      {
        ...(isCentralizing ? { centralization: 0.9 } : {}),
        ...(isDevolving ? { centralization: 0.15, mercy: 0.7 } : {}),
        ...(isMercantileReform ? { mercantile: 0.8, litigiousness: 0.75 } : {}),
      },
      world
    );
  }

  if (!world.history) world.history = [];
  pushHistoricalEvent(world, {
    id: nextDeterministicId(world, 'hist_law'),
    year: world.currentYear || 1042,
    title: `Council Enacted: ${bill.title}${billRealm ? ` [${billRealm.name}]` : ''}`,
    category: 'Dynastic Drama',
    description: `By ${Math.round(bill.ayePct * 100)}% Council consensus${bill.localPilotCountyId ? ' (backed by local municipal pilot)' : ''}, ${billRealm?.name || 'the realm'} ratified ${bill.proposedValue}.`,
    primaryActorId: monarch?.id,
    realmId: billRealm?.id || monarch?.realmId,
  });

  return {
    enacted: true,
    message: `RATIFIED (${Math.round(bill.ayePct * 100)}% Consensus): ${bill.title} is now law!`,
  };
}

export function dismissBill(world: WorldState, billId: string): void {
  ensureGovernanceInitialized(world);
  const idx = (world.pendingBills || []).findIndex((b) => b.id === billId);
  if (idx >= 0) {
    const [removed] = world.pendingBills!.splice(idx, 1);
    removed.status = 'Rejected';
    world.legislativeHistory!.unshift(removed);
  }
}

/**
 * Monthly Governance Engine step:
 * Applies institutional reforms (anti-corruption, civil service efficiency, citizen participation,
 * minority power-sharing, crisis catalyst windows) to the living world.
 */
export function stepGovernanceSystem(world: WorldState, monthsDelta: number = 1): void {
  ensureGovernanceInitialized(world);
  const ps = world.politicalSystem!;
  const prevHealth = world.governanceHealth!;
  const stepScale = Math.max(1, monthsDelta);

  // 1. Check Crisis Catalysts ("Institutional Crises as Catalysts")
  let catalystMonths = Math.max(0, (prevHealth.crisisCatalystMonths || 0) - stepScale);
  let catalystReason = catalystMonths > 0 ? prevHealth.crisisCatalystReason : undefined;

  const hasUltimatum = (world.factions || []).some((f) => f.ultimatumIssued);
  const hasStarving = (world.burgs || []).some((b) => b.isStarving || (b.unrest || 0) >= 65);
  if (catalystMonths === 0 && (world.realmState === 'Civil War' || world.realmState === 'Foreign Invasion' || hasUltimatum || hasStarving)) {
    catalystMonths = 6;
    catalystReason =
      world.realmState === 'Civil War'
        ? 'Civil War Constitutional Crisis'
        : hasUltimatum
        ? 'Factional Ultimatum Pressure'
        : 'Food & Unrest Reform Pressure';
  }

  // 2. Scope institutional politicalSystem bonuses STRICTLY to the primary/player realm
  const primaryRealm =
    (world.playerRealmId && (world.realms || []).find((r) => r.id === world.playerRealmId)) ||
    (world.realms || [])[0];
  const primaryRealmId = primaryRealm?.id;

  const realmById = new Map((world.realms || []).map((r) => [r.id, r]));

  for (const b of world.burgs || []) {
    const ownerRealm = realmById.get(b.stateId);
    if ((b.culturalGrievanceUnrest || 0) > 0 && ownerRealm) {
      if (b.cultureId === ownerRealm.cultureId) {
        b.culturalGrievanceUnrest = 0;
      } else {
        b.assimilationProgress = Math.min(100, (b.assimilationProgress || 0) + 0.6 * stepScale);
        b.culturalGrievanceUnrest = Math.max(0, Math.round(((b.culturalGrievanceUnrest || 0) - 0.3 * stepScale) * 10) / 10);
        if (b.assimilationProgress >= 100 && ownerRealm.cultureId) {
          b.minorityCultureId = b.cultureId;
          b.minorityCulture = b.culture;
          b.cultureId = ownerRealm.cultureId;
          b.culture = ownerRealm.culture;
          b.culturalGrievanceUnrest = 0;
        }
      }
    }
    let unrestMod = 0;
    const isPrimary = Boolean(primaryRealmId && b.stateId === primaryRealmId);

    if (isPrimary) {
      if (ps.citizensAssembly === 'Sortition Citizens Assembly') unrestMod -= 1.2;
      if (ps.participatoryBudgeting === 'Participatory Budgeting') {
        unrestMod -= 1.6;
        const devChance = 1 - Math.pow(1 - 0.06, stepScale);
        if (worldRand(world, 'gov_budget', b.id, 'participatory_dev') < devChance) {
          b.developmentLevel = Math.min(100, (b.developmentLevel || 30) + 1);
        }
      }
      if (ps.suffrageAccess === 'Universal Accessible') unrestMod -= 0.8;
      if (ps.civicEducation === 'Universal Civic & Media Literacy') unrestMod -= 0.8;
      if (ps.minorityProtection === 'Consociational Power-Sharing') unrestMod -= 1.2;

      if (ps.civilService === 'Merit-Based Civil Service' || ps.eGovernance === 'Open Data & E-Services') {
        const efficiencyGain =
          ((ps.civilService === 'Merit-Based Civil Service' ? 0.6 : 0) +
            (ps.eGovernance === 'Open Data & E-Services' ? 0.5 : 0)) *
          stepScale;
        b.treasury = Math.round(((b.treasury ?? 30) + efficiencyGain) * 10) / 10;
      }
    }

    // Per-realm Crown Laws apply locally to EVERY realm's own settlements
    const r = realmById.get(b.stateId);
    const laws = r?.realmLaws;
    if (laws) {
      if (laws.authority === 'Absolute') unrestMod += 0.35;
      else if (laws.authority === 'Autonomous') unrestMod -= 0.45;
      if (laws.censorship && (b.unrest || 0) >= 40) unrestMod += 0.25;
      if (laws.justice === 'Traditional') unrestMod -= 0.25;
      else if (laws.justice === 'Noble Immunity') unrestMod -= 0.10;
      else if (laws.justice === 'Draconian') unrestMod += 0.35;
    }

    if (unrestMod !== 0 && b.unrest !== undefined) {
      b.unrest = Math.max(0, Math.min(100, Math.round((b.unrest + unrestMod * stepScale) * 10) / 10));
    }
  }

  // 3. Minority power-sharing & fair redistricting stabilize vassal loyalty ONLY inside the primary realm
  if (
    primaryRealmId &&
    (ps.minorityProtection === 'Consociational Power-Sharing' ||
      ps.redistricting === 'Independent Commission' ||
      ps.votingSystem === 'Proportional Representation')
  ) {
    const loyaltyBoost =
      (ps.minorityProtection === 'Consociational Power-Sharing' ? 1.0 : 0) +
      (ps.redistricting === 'Independent Commission' ? 0.5 : 0) +
      (ps.votingSystem === 'Proportional Representation' ? 0.5 : 0);
    for (const c of world.characters || []) {
      if (c.isAlive && c.realmId === primaryRealmId && c.id !== world.monarchId) {
        c.loyalty = Math.min(100, (c.loyalty ?? 55) + loyaltyBoost * 0.5 * stepScale);
      }
    }
  }

  // 3B. Organic AI Constitutional Evolution (driven by 2d10 balance of grievances vs crown leverage)
  {
    const curYear = world.currentYear || 1042;
    const curMonth = world.month || 1;
    for (const r of world.realms || []) {
      if (r.id === world.playerRealmId || r.lockedFromAutoSim || !r.realmLaws) continue;
      if (r.lastBillProposalYear && curYear - r.lastBillProposalYear < 10) continue;
      const rBurgs = (world.burgs || []).filter((b) => b.stateId === r.id);
      if (rBurgs.length === 0) continue;

      const capBurg = rBurgs.find((b) => b.id === r.capitalBurgId) || rBurgs[0];
      const avgUnrest = rBurgs.reduce((s, b) => s + (b.unrest || 0), 0) / rBurgs.length;
      const tyranny = r.tyranny || 0;
      const exhaustion = r.warExhaustion || 0;
      const monarch = r.rulerId ? (world.characters || []).find((c) => c.id === r.rulerId) : undefined;
      const estates = world.estatesByRealm?.[r.id]?.estates;
      const nobleLoyalty = estates?.Nobility?.loyalty ?? 55;
      const nobleInfluence = estates?.Nobility?.influence ?? 35;
      const treasuryPerBurg = (r.treasury || 0) / Math.max(1, rBurgs.length);
      const rng = createDiceRng(`gov_law_${world.settings?.seed || 'w'}_${r.id}_${curYear}_${curMonth}`);

      // Dynamic pressure evaluation — no single fixed threshold triggers identical text
      const resistancePressure =
        tyranny * 0.8 +
        avgUnrest * 0.9 +
        exhaustion * 0.35 +
        Math.max(0, 50 - nobleLoyalty) * 0.7 +
        Math.max(0, nobleInfluence - 35) * 0.35;
      const crownStrength =
        Math.min(55, treasuryPerBurg * 0.25) +
        Math.max(0, 22 - avgUnrest) * 1.4 +
        (monarch ? (monarch.baseStewardship ?? 10) * 1.4 + (monarch.dread || 0) * 0.2 : 10) -
        tyranny * 0.5 -
        exhaustion * 0.5;

      let amendment: { title: string; desc: string } | undefined;
      const resistChance = 1 - Math.pow(1 - Math.min(0.08, Math.max(0, (resistancePressure - 45) / 360)), stepScale);

      if (resistancePressure >= 55 && rng() < resistChance) {
        const lords = (world.characters || []).filter(
          (c) =>
            c.isAlive !== false &&
            c.realmId === r.id &&
            c.id !== r.rulerId &&
            (c.role === 'Vassal Duke' || c.role === 'Vassal Count') &&
            !c.isImprisoned
        );
        const leadLord = lords.sort(
          (a, b) => (a.opinions?.[r.rulerId || ''] ?? 0) - (b.opinions?.[r.rulerId || ''] ?? 0)
        )[0];

        const resistCheck = rollDiceCheck({
          statName: 'Baronial Grievance',
          modifier:
            Math.round((resistancePressure - 55) / 16) +
            Math.round((nobleInfluence - 35) / 18) -
            (monarch ? statToDiceModifier(monarch.baseDiplomacy ?? 10) : 0),
          dc: 15,
          rng,
        });

        if (resistCheck.tier === 'success' || resistCheck.tier === 'critical_success') {
          if (!r.realmLaws.activeLawCodes) r.realmLaws.activeLawCodes = [];
          const hasPeerCharter = r.realmLaws.activeLawCodes.includes('Peer Trial Charter');

          // Pick concession organically from the realm's actual pain point
          if (r.realmLaws.justice === 'Draconian' && (avgUnrest >= 25 || rng() < 0.5)) {
            r.realmLaws.justice = 'Traditional';
            const titles = [
              `Assize of Clemency in ${r.name}`,
              `Statute of Mercy at ${capBurg.name}`,
              `Repeal of Harsh Assizes in ${r.name}`,
            ];
            amendment = {
              title: titles[Math.floor(rng() * titles.length)],
              desc: `Responding to bitterness over harsh punishments (avg unrest ${Math.round(avgUnrest)}), ${leadLord ? `${leadLord.name} and peers` : 'the council'} pressed ${r.name} to replace Draconian law with Traditional justice (${resistCheck.summary}).`,
            };
          } else if (r.realmLaws.censorship && rng() < 0.6) {
            r.realmLaws.censorship = false;
            r.realmLaws.activeLawCodes = r.realmLaws.activeLawCodes.filter((c) => c !== 'Crown Censorship');
            const titles = [
              `Free Scriptoria Charter of ${capBurg.name}`,
              `Press Edict Repealed in ${r.name}`,
            ];
            amendment = {
              title: titles[Math.floor(rng() * titles.length)],
              desc: `Pressed by restless burghers and pamphlets across ${r.name}, the chancery lifted Crown Censorship (${resistCheck.summary}).`,
            };
          } else if (
            !hasPeerCharter &&
            leadLord &&
            tyranny >= 18 &&
            (r.realmLaws.authority === 'Autonomous' || r.realmLaws.authority === 'Limited')
          ) {
            if (!world.factions) world.factions = [];
            const hasCharterFac = world.factions.some((f) => {
              const leader = (world.characters || []).find((c) => c.id === f.leaderId);
              return leader?.realmId === r.id && /Charter|Remonstrance|Covenant|Provisions/i.test(f.name);
            });
            const charterNames = [
              `Charter of ${capBurg.name}`,
              `Provisions of ${capBurg.name}`,
              `House ${leadLord.houseName || 'Vassal'}'s Covenant of Liberties`,
              `Baronial Remonstrance of ${r.name}`,
            ];
            const charterName = charterNames[Math.floor(rng() * charterNames.length)];
            if (!hasCharterFac) {
              world.factions.push({
                id: `fac_charter_${r.id}_${curYear}`,
                name: charterName,
                leaderId: leadLord.id,
                members: [leadLord.id],
                ultimatumIssued: false,
              });
            }
            r.realmLaws.activeLawCodes.push('Peer Trial Charter');
            amendment = {
              title: charterName.includes(r.name) ? `${charterName} Sealed` : `${charterName} Sealed in ${r.name}`,
              desc: `Goaded by royal tyranny (${Math.round(tyranny)}) and unrest (${Math.round(avgUnrest)}), magnates behind ${leadLord.name} won a Peer Trial Charter requiring noble consent before condemning peers (${resistCheck.summary}).`,
            };
          } else if (r.realmLaws.authority === 'Absolute' || r.realmLaws.authority === 'High') {
            const oldAuth = r.realmLaws.authority;
            const newAuth = oldAuth === 'Absolute' && rng() < 0.5 ? 'High' : 'Limited';
            r.realmLaws.authority = newAuth;
            const titles = [
              `Crown Yielded to Charter in ${r.name} (${oldAuth} → ${newAuth})`,
              `Concession of ${capBurg.name}: ${r.name} (${oldAuth} → ${newAuth})`,
              `Compact of the Estates in ${r.name} (${oldAuth} → ${newAuth})`,
            ];
            amendment = {
              title: titles[Math.floor(rng() * titles.length)],
              desc: `Under sustained pressure from ${leadLord?.name || 'aggrieved estates'} (unrest ${Math.round(avgUnrest)}, tyranny ${Math.round(tyranny)}), ${r.name} reduced Crown Authority from ${oldAuth} to ${newAuth} (${resistCheck.summary}).`,
            };
          }
        }
      } else if (crownStrength >= 58 && rng() < Math.min(0.04, (crownStrength - 48) / 650)) {
        const crownCheck = rollDiceCheck({
          statName: 'Crown Statecraft',
          modifier:
            Math.round((crownStrength - 58) / 18) +
            (monarch ? statToDiceModifier(monarch.baseStewardship ?? 10) : 0),
          dc: 16,
          rng,
        });
        if (crownCheck.tier === 'success' || crownCheck.tier === 'critical_success') {
          if (r.realmLaws.authority === 'Autonomous') {
            r.realmLaws.authority = 'Limited';
            const titles = [
              `Ordinance of ${capBurg.name}: ${r.name} (Autonomous → Limited)`,
              `Royal Writ Expands Oversight in ${r.name} (Autonomous → Limited)`,
            ];
            amendment = {
              title: titles[Math.floor(rng() * titles.length)],
              desc: `Aided by full coffers and steady peace, ${monarch?.name || 'the Crown'} of ${r.name} elevated Crown Authority from Autonomous to Limited (${crownCheck.summary}).`,
            };
          } else if (r.realmLaws.authority === 'Limited') {
            r.realmLaws.authority = 'High';
            const titles = [
              `Edict of Crown Seals in ${r.name} (Limited → High)`,
              `Chancery Centralization at ${capBurg.name} (Limited → High)`,
            ];
            amendment = {
              title: titles[Math.floor(rng() * titles.length)],
              desc: `Prosperity enabled ${monarch?.name || 'the court'} of ${r.name} to centralize bailiffs and garrison charters, advancing Crown Authority from Limited to High (${crownCheck.summary}).`,
            };
          } else if (
            r.realmLaws.gender === 'Agnatic' &&
            monarch &&
            !(world.characters || []).some((c) => c.isAlive !== false && c.knownFatherId === monarch.id && c.gender === 'male')
          ) {
            r.realmLaws.gender = 'Agnatic-Cognatic';
            amendment = {
              title: `Pragmatic Succession Edict of ${capBurg.name}`,
              desc: `Lacking a living son, ${monarch.name} secured noble assent in ${r.name} for Agnatic-Cognatic inheritance (${crownCheck.summary}).`,
            };
          }
        }
      }

      if (amendment) {
        r.lastBillProposalYear = curYear;
        if (!world.history) world.history = [];
        pushHistoricalEvent(world, {
          id: nextDeterministicId(world, `hist_law_${r.id}`),
          year: curYear,
          title: amendment.title,
          category: 'Diplomacy',
          description: amendment.desc,
          primaryActorId: r.rulerId,
          realmId: r.id,
        });
      }
    }
  }

  // 4. Refresh pending bill tallies & health metrics
  for (const bill of world.pendingBills || []) {
    if (catalystMonths > 0) {
      bill.crisisCatalystApplied = true;
    }
    evaluateBillVotes(world, bill);
  }

  const nextHealth = computeGovernanceHealth(world);
  nextHealth.crisisCatalystMonths = catalystMonths;
  nextHealth.crisisCatalystReason = catalystReason;
  world.governanceHealth = nextHealth;
}
