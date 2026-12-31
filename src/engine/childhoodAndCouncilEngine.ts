import { pushHistoricalEvent } from "./canonicalLedgerEngine";
import {
  Character,
  CouncilActionLogEntry,
  CourtRole,
  HistoricalEvent,
  Realm,
  WorldState,
} from '../types/world';
import { shouldReportScopedEvent } from './eventScope';
import { PRNG } from '../utils/proceduralNoise';
import { makeUniqueId } from '../utils/uniqueId';
import {
  createDiceRng,
  formatDiceOutcomeNarrative,
  rollDiceCheck,
  statToDiceModifier,
} from './diceEngine';
import {
  doesRoleMatchPassion,
  ensureCharacterPassions,
  getSkillPassionMultiplier,
} from './personalityEngine';
import {
  collectAllCharacterTraits,
  grantCharacterTrait,
  isTraitCompatibleWith,
  syncCharacterTraits,
} from './v17TraitDB';
import { recordRealmBudgetExtra } from './economyEngine';
import { CultureEngine } from './culture/cultureEngine';
import { ReligionEngine } from './religion/religionEngine';
import {
  generateCultureAwareFirstName,
  generateCultureAwareHouseName,
  generateHouseMotto,
} from './namingEngine';

// ============================================================================
// 1. DEFINED MEANING & GAMEPLAY IMPACT OF ALL SIX ATTRIBUTES
// ============================================================================

export type CoreAttributeKey =
  | 'diplomacy'
  | 'martial'
  | 'stewardship'
  | 'intrigue'
  | 'learning'
  | 'prowess';

export interface AttributeDefinition {
  key: CoreAttributeKey;
  label: string;
  short: string;
  meaning: string;
  gameplayImpact: string;
}

export const SIX_ATTRIBUTES_GUIDE: Record<CoreAttributeKey, AttributeDefinition> = {
  diplomacy: {
    key: 'diplomacy',
    label: 'Diplomacy',
    short: 'DIP',
    meaning: 'Persuasion, courtly grace, statecraft, and treaty negotiation.',
    gameplayImpact:
      'Boosts vassal & foreign opinion, alliance/pact acceptance, envoy gains, and monthly prestige.',
  },
  martial: {
    key: 'martial',
    label: 'Martial',
    short: 'MAR',
    meaning: 'Strategic command, troop discipline, logistics, and battlefield leadership.',
    gameplayImpact:
      'Increases levy capacity, army battle power, reinforcement speed, and Marshal efficiency.',
  },
  stewardship: {
    key: 'stewardship',
    label: 'Stewardship',
    short: 'STE',
    meaning: 'Estate management, taxation, civic engineering, and trade oversight.',
    gameplayImpact:
      'Multiplies crown tax revenue, accelerates county development, and raises Steward yield.',
  },
  intrigue: {
    key: 'intrigue',
    label: 'Intrigue',
    short: 'INT',
    meaning: 'Espionage, counter-intelligence, court leverage, and covert schemes.',
    gameplayImpact:
      'Improves scheme success, uncovers hostile plots, strengthens Spymaster counter-espionage.',
  },
  learning: {
    key: 'learning',
    label: 'Learning',
    short: 'LRN',
    meaning: 'Scholarship, theology, medicine, mentorship, and institutional wisdom.',
    gameplayImpact:
      'Governs child education & trait evolution, piety gain, cultural development, and Chaplain work.',
  },
  prowess: {
    key: 'prowess',
    label: 'Prowess',
    short: 'PRW',
    meaning: 'Personal martial skill, swordsmanship, endurance, and battlefield valor.',
    gameplayImpact:
      'Determines single-combat duels, survival in field battles, and Marshal/Champion shock impact.',
  },
};

// ============================================================================
// 2. ROYAL COUNCIL ROLES, CULTURE/RELIGION SPECIALIST SEATS & ACTIVE AGENCY
// ============================================================================

export type CoreCouncilOffice =
  | 'Chancellor'
  | 'Marshal'
  | 'Steward'
  | 'Spymaster'
  | 'Court Chaplain';

export type CulturalSpecialistOffice =
  | 'Grand Admiral'
  | 'Master of the Mint'
  | 'High Archivist'
  | 'Lord Constable'
  | 'Caravan Warden';

export type ReligiousSpecialistOffice =
  | 'Grand Inquisitor'
  | 'High Almoner'
  | 'Keeper of Rites';

export type CouncilOffice =
  | CoreCouncilOffice
  | CulturalSpecialistOffice
  | ReligiousSpecialistOffice;

export const CORE_COUNCIL_OFFICES: readonly CoreCouncilOffice[] = [
  'Chancellor',
  'Marshal',
  'Steward',
  'Spymaster',
  'Court Chaplain',
] as const;

export const SPECIALIST_COUNCIL_OFFICES: readonly (
  | CulturalSpecialistOffice
  | ReligiousSpecialistOffice
)[] = [
  'Grand Admiral',
  'Master of the Mint',
  'High Archivist',
  'Lord Constable',
  'Caravan Warden',
  'Grand Inquisitor',
  'High Almoner',
  'Keeper of Rites',
] as const;

export const ALL_COUNCIL_OFFICES: readonly CouncilOffice[] = [
  ...CORE_COUNCIL_OFFICES,
  ...SPECIALIST_COUNCIL_OFFICES,
] as const;

const ALL_COUNCIL_OFFICE_SET = new Set<string>(ALL_COUNCIL_OFFICES);

export function isCouncilOffice(role: string | undefined | null): role is CouncilOffice {
  return Boolean(role && ALL_COUNCIL_OFFICE_SET.has(role));
}

export interface CouncilTaskDef {
  id: string;
  label: string;
  shortDesc: string;
}

export interface CouncilOfficeDef {
  office: CouncilOffice;
  category: 'core' | 'cultural' | 'religious';
  primaryAttr: CoreAttributeKey;
  secondaryAttr: CoreAttributeKey;
  defaultTask: string;
  domain: CouncilActionLogEntry['domain'];
  tasks: CouncilTaskDef[];
}

export const COUNCIL_OFFICE_DEFS: Record<CouncilOffice, CouncilOfficeDef> = {
  Chancellor: {
    office: 'Chancellor',
    category: 'core',
    primaryAttr: 'diplomacy',
    secondaryAttr: 'learning',
    defaultTask: 'domestic_harmony',
    domain: 'diplomacy',
    tasks: [
      {
        id: 'domestic_harmony',
        label: 'Harmonize Vassals',
        shortDesc: 'Raises vassal opinion of the Crown, eases realm unrest, and cools factions.',
      },
      {
        id: 'foreign_affairs',
        label: 'Foreign Embassies',
        shortDesc: 'Improves relations with neighbors and brokers bilateral trade pacts.',
      },
      {
        id: 'crown_prestige',
        label: 'Heraldic Propaganda',
        shortDesc: 'Generates annual dynastic prestige, legitimacy, and courtly standing.',
      },
    ],
  },
  Marshal: {
    office: 'Marshal',
    category: 'core',
    primaryAttr: 'martial',
    secondaryAttr: 'prowess',
    defaultTask: 'train_levies',
    domain: 'military',
    tasks: [
      {
        id: 'train_levies',
        label: 'Drill Royal Hosts',
        shortDesc: 'Reinforces active armies, raises morale, and lowers war exhaustion.',
      },
      {
        id: 'suppress_unrest',
        label: 'Suppress Unrest',
        shortDesc: 'Pacifies rebellious burgs, lowers strata discontent, and restores order.',
      },
      {
        id: 'patrol_roads',
        label: 'Patrol Trade Roads',
        shortDesc: 'Protects merchant caravans and boosts settlement trade connectivity.',
      },
    ],
  },
  Steward: {
    office: 'Steward',
    category: 'core',
    primaryAttr: 'stewardship',
    secondaryAttr: 'learning',
    defaultTask: 'collect_taxes',
    domain: 'economy',
    tasks: [
      {
        id: 'collect_taxes',
        label: 'Collect Crown Taxes',
        shortDesc: 'Generates bonus Crown Fisc revenue scaled directly by Stewardship.',
      },
      {
        id: 'promote_development',
        label: 'Develop Crownlands',
        shortDesc: 'Accelerates capital & provincial development and replenishes granaries.',
      },
      {
        id: 'stabilize_coinage',
        label: 'Stabilize Coinage',
        shortDesc: 'Restores royal mint purity, curbs inflation, and steadies trade confidence.',
      },
    ],
  },
  Spymaster: {
    office: 'Spymaster',
    category: 'core',
    primaryAttr: 'intrigue',
    secondaryAttr: 'diplomacy',
    defaultTask: 'disrupt_schemes',
    domain: 'intrigue',
    tasks: [
      {
        id: 'disrupt_schemes',
        label: 'Counter-Espionage',
        shortDesc: 'Slows & exposes hostile murder/coup plots targeting the court.',
      },
      {
        id: 'gather_secrets',
        label: 'Web of Whispers',
        shortDesc: 'Builds court leverage, blackmail hooks, and dread over unruly vassals.',
      },
      {
        id: 'uncover_cold_cases',
        label: 'Audit Cold Cases',
        shortDesc: 'Investigates unsolved realm crimes, prosecutes culprits, and recovers fines.',
      },
    ],
  },
  'Court Chaplain': {
    office: 'Court Chaplain',
    category: 'core',
    primaryAttr: 'learning',
    secondaryAttr: 'diplomacy',
    defaultTask: 'spiritual_guidance',
    domain: 'religion',
    tasks: [
      {
        id: 'spiritual_guidance',
        label: 'Spiritual Guidance',
        shortDesc: 'Generates piety, calms sovereign & court stress, and steadies faithful burgs.',
      },
      {
        id: 'tutor_youths',
        label: 'Palace Academy',
        shortDesc: 'Boosts attribute growth and education of all noble youths under 21.',
      },
      {
        id: 'bless_harvests',
        label: 'Bless the Harvests',
        shortDesc: 'Rallies parish granaries and lifts peasant morale during food lean seasons.',
      },
    ],
  },
  // ---- CULTURAL SPECIALIST COUNCIL OFFICES ----
  'Grand Admiral': {
    office: 'Grand Admiral',
    category: 'cultural',
    primaryAttr: 'martial',
    secondaryAttr: 'stewardship',
    defaultTask: 'maritime_trade_escort',
    domain: 'economy',
    tasks: [
      {
        id: 'maritime_trade_escort',
        label: 'Escort Sea Lanes',
        shortDesc: 'Boosts port trade connectivity, maritime customs revenue, and harbor growth.',
      },
      {
        id: 'coastal_defense',
        label: 'Guard Coastal Harbors',
        shortDesc: 'Reinforces royal hosts, pacifies port unrest, and fortifies coastal towns.',
      },
      {
        id: 'chart_sea_lanes',
        label: 'Chart Distant Routes',
        shortDesc: 'Builds naval prestige and brokers maritime trade pacts with seafaring crowns.',
      },
    ],
  },
  'Master of the Mint': {
    office: 'Master of the Mint',
    category: 'cultural',
    primaryAttr: 'stewardship',
    secondaryAttr: 'learning',
    defaultTask: 'coinage_reform',
    domain: 'economy',
    tasks: [
      {
        id: 'coinage_reform',
        label: 'Guarantee Bullion Standard',
        shortDesc: 'Restores royal mint purity, dampens inflation, and boosts customs revenue.',
      },
      {
        id: 'charter_guilds',
        label: 'Charter Craft Guilds',
        shortDesc: 'Grows urban development, artisan output, and burgher trade connectivity.',
      },
      {
        id: 'crown_credit_brokerage',
        label: 'Broker Crown Credit',
        shortDesc: 'Reduces domestic Crown debt burden and collects banking dividends.',
      },
    ],
  },
  'High Archivist': {
    office: 'High Archivist',
    category: 'cultural',
    primaryAttr: 'learning',
    secondaryAttr: 'diplomacy',
    defaultTask: 'codify_laws',
    domain: 'civic',
    tasks: [
      {
        id: 'codify_laws',
        label: 'Codify Crown Statutes',
        shortDesc: 'Lowers royal tyranny, cools noble unrest, and improves vassal trust.',
      },
      {
        id: 'imperial_chronicles',
        label: 'Civic & Imperial Annals',
        shortDesc: 'Raises dynastic prestige and accelerates capital & provincial development.',
      },
      {
        id: 'academy_patronage',
        label: 'Patronize Royal Scholars',
        shortDesc: 'Trains heir & courtier learning and reduces sovereign stress.',
      },
    ],
  },
  'Lord Constable': {
    office: 'Lord Constable',
    category: 'cultural',
    primaryAttr: 'martial',
    secondaryAttr: 'prowess',
    defaultTask: 'fortify_marches',
    domain: 'military',
    tasks: [
      {
        id: 'fortify_marches',
        label: 'Rebuild Frontier Marches',
        shortDesc: 'Clears war devastation, reduces war exhaustion, and hardens border burgs.',
      },
      {
        id: 'drill_garrisons',
        label: 'Drill Castle Garrisons',
        shortDesc: 'Reinforces field regiments and lifts military morale across the realm.',
      },
      {
        id: 'warden_of_passes',
        label: 'Warden of the Passes',
        shortDesc: 'Secures highland passes, boosts trade access, and collects road tolls.',
      },
    ],
  },
  'Caravan Warden': {
    office: 'Caravan Warden',
    category: 'cultural',
    primaryAttr: 'stewardship',
    secondaryAttr: 'martial',
    defaultTask: 'escort_caravans',
    domain: 'economy',
    tasks: [
      {
        id: 'escort_caravans',
        label: 'Escort Overland Caravans',
        shortDesc: 'Protects long-distance caravans, raising trade connectivity and toll income.',
      },
      {
        id: 'oasis_granaries',
        label: 'Stock Frontier Granaries',
        shortDesc: 'Replenishes burg food reserves and buffers frontier towns against drought.',
      },
      {
        id: 'frontier_scouts',
        label: 'Outrider Patrols',
        shortDesc: 'Suppresses frontier unrest and disrupts hostile border intrigues.',
      },
    ],
  },
  // ---- RELIGIOUS SPECIALIST COUNCIL OFFICES ----
  'Grand Inquisitor': {
    office: 'Grand Inquisitor',
    category: 'religious',
    primaryAttr: 'intrigue',
    secondaryAttr: 'learning',
    defaultTask: 'purge_heresy',
    domain: 'religion',
    tasks: [
      {
        id: 'purge_heresy',
        label: 'Root Out Heresy',
        shortDesc: 'Enforces doctrinal unity, boosts piety & dread, and exposes subversive plots.',
      },
      {
        id: 'audit_treasury_oaths',
        label: 'Audit Sacred Oaths',
        shortDesc: 'Exposes embezzlement & cold cases, confiscating illicit coin for the Crown.',
      },
      {
        id: 'sacred_vigilance',
        label: 'Sacred Counter-Watch',
        shortDesc: 'Disrupts plots against the sovereign and intimidates disloyal vassals.',
      },
    ],
  },
  'High Almoner': {
    office: 'High Almoner',
    category: 'religious',
    primaryAttr: 'diplomacy',
    secondaryAttr: 'learning',
    defaultTask: 'famine_and_plague_relief',
    domain: 'civic',
    tasks: [
      {
        id: 'famine_and_plague_relief',
        label: 'Distribute Famine & Plague Relief',
        shortDesc: 'Opens parish granaries, heals distressed burgs, and slashes commoner unrest.',
      },
      {
        id: 'hospices_and_guilds',
        label: 'Endow Hospices & Alms',
        shortDesc: 'Steadily lifts settlement development, health resilience, and court calm.',
      },
      {
        id: 'charitable_diplomacy',
        label: 'Missions of Mercy',
        shortDesc: 'Raises vassal & co-religionist opinion while easing war exhaustion.',
      },
    ],
  },
  'Keeper of Rites': {
    office: 'Keeper of Rites',
    category: 'religious',
    primaryAttr: 'learning',
    secondaryAttr: 'diplomacy',
    defaultTask: 'ancestral_harmony',
    domain: 'religion',
    tasks: [
      {
        id: 'ancestral_harmony',
        label: 'Tend Communal Harmony',
        shortDesc: 'Calms unrest across mixed-culture & mixed-faith burgs and unites vassals.',
      },
      {
        id: 'seasonal_rites',
        label: 'Keep Seasonal Rites',
        shortDesc: 'Bolsters harvest reserves, grants piety & prestige, and relieves court stress.',
      },
      {
        id: 'oracle_counsel',
        label: 'Interpret Auguries',
        shortDesc: 'Sharpens court foresight against hostile schemes and educates young nobles.',
      },
    ],
  },
};

export interface CouncilSeatConfig {
  office: CouncilOffice;
  category: 'core' | 'cultural' | 'religious';
  localizedTitle: string;
  unlockReason?: string;
  def: CouncilOfficeDef;
}

export interface RealmCouncilConfiguration {
  traditionLabel: string;
  cultureLabel: string;
  religionLabel: string;
  seats: CouncilSeatConfig[];
  byOffice: Partial<Record<CouncilOffice, CouncilSeatConfig>>;
  culturalSeat: CouncilSeatConfig;
  religiousSeat: CouncilSeatConfig;
}

type CulturalCouncilFlavor =
  | 'feudal'
  | 'imperial'
  | 'desert'
  | 'nordic'
  | 'mercantile'
  | 'steppe'
  | 'highland'
  | 'theocratic';

const CORE_TITLES_BY_FLAVOR: Record<
  CulturalCouncilFlavor,
  {
    traditionLabel: string;
    titles: Record<CoreCouncilOffice, string>;
    specialistTitles: Record<CulturalSpecialistOffice, string>;
  }
> = {
  feudal: {
    traditionLabel: 'Feudal Privy Curia',
    titles: {
      Chancellor: 'Lord Chancellor',
      Marshal: 'Lord Marshal',
      Steward: 'High Steward',
      Spymaster: 'Master of Whispers',
      'Court Chaplain': 'High Prelate',
    },
    specialistTitles: {
      'Grand Admiral': 'Lord High Admiral',
      'Master of the Mint': 'Master of the Royal Mint',
      'High Archivist': 'Keeper of the Great Seal',
      'Lord Constable': 'Lord High Constable',
      'Caravan Warden': 'Warden of the Marches',
    },
  },
  imperial: {
    traditionLabel: 'Imperial Sacred Consistory',
    titles: {
      Chancellor: 'Grand Logothete',
      Marshal: 'Megas Domestikos',
      Steward: 'Sakellarios',
      Spymaster: 'Mystikos',
      'Court Chaplain': 'High Hierophant',
    },
    specialistTitles: {
      'Grand Admiral': 'Megas Doux of the Fleet',
      'Master of the Mint': 'Logothete of the Treasury',
      'High Archivist': 'Grand Chartophylax',
      'Lord Constable': 'Strategos of the Frontier',
      'Caravan Warden': 'Exarch of Trade Routes',
    },
  },
  desert: {
    traditionLabel: 'High Diwan of the Court',
    titles: {
      Chancellor: 'Grand Vizier',
      Marshal: 'Amir al-Jaysh',
      Steward: 'Diwan Treasurer',
      Spymaster: 'Sahib al-Khabar',
      'Court Chaplain': 'Grand Qadi',
    },
    specialistTitles: {
      'Grand Admiral': 'Amir al-Bahr',
      'Master of the Mint': 'Master of the Dar al-Sikka',
      'High Archivist': 'Keeper of the House of Wisdom',
      'Lord Constable': 'Castellan of the Citadels',
      'Caravan Warden': 'Amir al-Qafila',
    },
  },
  nordic: {
    traditionLabel: 'Hearth-Thing & Jarlsraad',
    titles: {
      Chancellor: 'Law-Speaker',
      Marshal: 'Jarl-Marshal',
      Steward: 'Hearth-Steward',
      Spymaster: 'Raven-Seer',
      'Court Chaplain': 'High Godi',
    },
    specialistTitles: {
      'Grand Admiral': 'Sea-King Admiral',
      'Master of the Mint': 'Silver-Weigher',
      'High Archivist': 'Skald-Chronicler',
      'Lord Constable': 'Huskarl-Warden',
      'Caravan Warden': 'Fur-Road Factor',
    },
  },
  mercantile: {
    traditionLabel: 'Signoria & Guild Council',
    titles: {
      Chancellor: 'First Syndic',
      Marshal: 'Captain-General',
      Steward: 'High Factor',
      Spymaster: 'State Inquisitor',
      'Court Chaplain': 'Arch-Curate',
    },
    specialistTitles: {
      'Grand Admiral': 'Fleet Provveditore',
      'Master of the Mint': 'Master of the Zecca',
      'High Archivist': 'Grand Notary',
      'Lord Constable': 'Condottiere-Warden',
      'Caravan Warden': 'Master of the Fondaco',
    },
  },
  steppe: {
    traditionLabel: 'Kurultai of the Banners',
    titles: {
      Chancellor: 'Voice of the Khan',
      Marshal: 'Noyan of the Host',
      Steward: 'Tribute-Master',
      Spymaster: 'Night-Watcher',
      'Court Chaplain': 'Sky-Speaker',
    },
    specialistTitles: {
      'Grand Admiral': 'River-Fleet Noyan',
      'Master of the Mint': 'Silver-Tally Master',
      'High Archivist': 'Keeper of the Yassa',
      'Lord Constable': 'Vanguard Commander',
      'Caravan Warden': 'Silk-Road Warden',
    },
  },
  highland: {
    traditionLabel: 'Council of the Clans',
    titles: {
      Chancellor: 'Elder Speaker',
      Marshal: 'War-Chieftain',
      Steward: 'Granary Keeper',
      Spymaster: 'Shadow-Listener',
      'Court Chaplain': 'Grove-Keeper',
    },
    specialistTitles: {
      'Grand Admiral': 'Firth-Captain',
      'Master of the Mint': 'Master of Measures',
      'High Archivist': 'Lore-Speaker',
      'Lord Constable': 'Crag-Constable',
      'Caravan Warden': 'Pass-Warden',
    },
  },
  theocratic: {
    traditionLabel: 'Sacred Curia & Chapter',
    titles: {
      Chancellor: 'Curial Chancellor',
      Marshal: 'Knight-Commander',
      Steward: 'Bursar-General',
      Spymaster: 'Confessor of Secrets',
      'Court Chaplain': 'Supreme Prelate',
    },
    specialistTitles: {
      'Grand Admiral': 'Fleet Hospitaller',
      'Master of the Mint': 'Keeper of the Tithe-Mint',
      'High Archivist': 'Arch-Scriptorian',
      'Lord Constable': 'Grand Castellan',
      'Caravan Warden': 'Pilgrim-Road Warden',
    },
  },
};

function detectCouncilFlavor(
  realm: Realm,
  world: WorldState,
  cultureCorpus: string,
  govLower: string
): CulturalCouncilFlavor {
  if (/\b(theocra\w*|monast\w*|papal|eccles\w*|holy order|sacred order)\b/.test(govLower)) {
    return 'theocratic';
  }
  if (/\b(republic|mercant\w*|guild\w*|free city|plutocra\w*|signor\w*|maritime league|doge)\b/.test(govLower)) {
    return 'mercantile';
  }
  if (/\b(sultan\w*|caliph\w*|emir\w*|vizier|desert|dunes?|oasis|arid|qadir|shams|nahar|muhtasib|diwan|waqf|khalif\w*|sharif\w*)\b/.test(cultureCorpus)) {
    return 'desert';
  }
  if (/\b(steppe|nomad\w*|horde|khan\w*|pastoral|horse-lord|kurultai|tundra)\b/.test(cultureCorpus)) {
    return 'steppe';
  }
  if (/\b(nord\w*|skald\w*|fjord\w*|frost|longship|jarl\w*|varang\w*|boreal|viking|glacier|seafaring)\b/.test(cultureCorpus)) {
    return 'nordic';
  }
  if (/\b(byzant\w*|basileus|senate|legion\w*|imperial|roman|archon|hegemon)\b/.test(cultureCorpus) || /\b(empire|imperial|autocracy)\b/.test(govLower)) {
    return 'imperial';
  }
  if (/\b(mercant\w*|guild\w*|commercial|harbor|venet\w*|hanse\w*|banking|burgess)\b/.test(cultureCorpus)) {
    return 'mercantile';
  }
  if (/\b(highland\w*|clan\w*|celtic|brython\w*|woodland|druid\w*|sylvan|crag|marsh)\b/.test(cultureCorpus)) {
    return 'highland';
  }
  // Check geography fallback via capital cell biome
  const capBurg = (world.burgs || []).find((b) => b.id === realm.capitalBurgId);
  const capCell =
    capBurg && capBurg.cellIndex !== undefined ? world.cells?.[capBurg.cellIndex] : undefined;
  const biome = (capCell?.biome || '').toLowerCase();
  if (/\b(desert|savanna|arid)\b/.test(biome)) return 'desert';
  if (/\b(tundra|glacial|taiga)\b/.test(biome)) return 'nordic';
  if (capCell?.reliefType === 'mountain') return 'highland';
  return 'feudal';
}

export function getRealmCouncilConfiguration(
  realm: Realm,
  world: WorldState
): RealmCouncilConfiguration {
  const compiledCulture = CultureEngine.getCompiledCulture(
    world,
    realm.cultureId || realm.culture
  );
  const compiledReligion = ReligionEngine.getCompiledReligion(
    world,
    realm.religionId || realm.religion
  );
  const rawCulture = (world.cultures || []).find(
    (c) => c.id === realm.cultureId || c.name === realm.culture
  );
  const rawReligion = (world.religions || []).find(
    (r) => r.id === realm.religionId || r.name === realm.religion
  );

  const govLower = `${realm.government || ''} ${realm.societyType || ''}`.toLowerCase();
  const cultureCorpus = [
    realm.culture,
    rawCulture?.ethos,
    rawCulture?.heritage,
    rawCulture?.martialTradition,
    rawCulture?.architectureStyle,
    ...(rawCulture?.customs || []),
    compiledCulture?.name,
    compiledCulture?.linguisticBaseId,
    compiledCulture?.unitNoun,
    compiledCulture?.preferredTactic,
    compiledCulture?.architectureMaterials,
    ...(compiledCulture?.folkwayNames || []),
    ...(compiledCulture?.iconicStructures || []),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  const religionCorpus = [
    realm.religion,
    rawReligion?.theologyFamily,
    rawReligion?.doctrine,
    rawReligion?.clergyTitle,
    rawReligion?.deity,
    rawReligion?.sanctuaryNoun,
    rawReligion?.pilgrimageRite,
    ...(rawReligion?.tenets || []),
    compiledReligion?.theismName,
    compiledReligion?.domainName,
    compiledReligion?.sanctuaryNoun,
    compiledReligion?.clergyTitle,
    compiledReligion?.headTitle,
    compiledReligion?.pilgrimageRite,
    ...(compiledReligion?.ritualLabels || []),
    ...(compiledReligion?.tabooLabels || []),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  const flavor = detectCouncilFlavor(realm, world, cultureCorpus, govLower);
  const flavorPack = CORE_TITLES_BY_FLAVOR[flavor];

  const realmBurgs = (world.burgs || []).filter((b) => b.stateId === realm.id);
  const coastalBurgCount = realmBurgs.filter(
    (b) =>
      b.type === 'Trade Port' ||
      b.type === 'Fishing Port' ||
      b.settlementSite === 'Estuary Harbor' ||
      (b.cellIndex !== undefined && Boolean(world.cells?.[b.cellIndex]?.isCoast))
  ).length;
  const hasMaritimePresence =
    coastalBurgCount > 0 &&
    (coastalBurgCount >= Math.max(1, Math.ceil(realmBurgs.length * 0.35)) ||
      (compiledCulture?.navalBonus ?? 0) >= 0.08 ||
      /maritime|seafar|naval|sail|coast|port|harbor|island|archipelago|fleet|fishing/.test(
        cultureCorpus
      ));

  const mountainCount = realmBurgs.filter((b) => {
    const cell = b.cellIndex !== undefined ? world.cells?.[b.cellIndex] : undefined;
    return cell?.reliefType === 'mountain' || cell?.reliefType === 'hill';
  }).length;
  const aridCount = realmBurgs.filter((b) => {
    const cell = b.cellIndex !== undefined ? world.cells?.[b.cellIndex] : undefined;
    const bm = (cell?.biome || '').toLowerCase();
    return /desert|savanna|steppe|scrub|arid/.test(bm);
  }).length;

  const coastalShare = realmBurgs.length > 0 ? coastalBurgCount / realmBurgs.length : 0;
  const mountainShare = realmBurgs.length > 0 ? mountainCount / realmBurgs.length : 0;
  const aridShare = realmBurgs.length > 0 ? aridCount / realmBurgs.length : 0;

  // Weighted affinity scoring across all 5 cultural specialist offices
  const culturalScores: Record<CulturalSpecialistOffice, { score: number; reason: string }> = {
    'Grand Admiral': {
      score:
        (coastalBurgCount > 0 ? 2 : -10) +
        coastalShare * 6 +
        ((compiledCulture?.navalBonus ?? 0) >= 2 ? 4 : (compiledCulture?.navalBonus ?? 0) >= 1 ? 2 : 0) +
        (/maritime|seafar|naval|sail|island|archipelago|fleet|pirate|corsair|fjord/.test(cultureCorpus) ? 7 : 0) +
        (flavor === 'nordic' && coastalBurgCount > 0 ? 4 : 0),
      reason: `${realm.culture} Maritime Heritage & Coastal Ports`,
    },
    'Master of the Mint': {
      score:
        (flavor === 'mercantile' ? 6 : 0) +
        ((compiledCulture?.tradeIncomeMult ?? 1.0) >= 1.18 ? 4 : (compiledCulture?.tradeIncomeMult ?? 1.0) >= 1.12 ? 2 : 0) +
        ((compiledCulture?.taxIncomeMult ?? 1.0) >= 1.04 ? 2 : 0) +
        (/mercant|republic|bank|mint|coin|burgher|commercial|cosmopolitan/.test(cultureCorpus) ? 5 : 0),
      reason: `${realm.culture} Mercantile & Guild Charter`,
    },
    'Caravan Warden': {
      score:
        (flavor === 'desert' ? 6 : flavor === 'steppe' ? 6 : 0) +
        aridShare * 6 +
        (/caravan|nomad|pastoral|desert|oasis|steppe|qadiri|sultan|khan|silk|dune/.test(cultureCorpus) ? 6 : 0),
      reason: `${realm.culture} Overland Caravan & Frontier Tradition`,
    },
    'High Archivist': {
      score:
        (flavor === 'imperial' ? 6 : flavor === 'theocratic' ? 4 : 0) +
        (/scholar|imperial|byzant|bureaucra|legal|scribe|academy|philosoph|chronicle|senat|archon|civic/.test(cultureCorpus) ? 6 : 0) +
        (realmBurgs.length >= 6 ? 1.5 : 0),
      reason: `${realm.culture} Scholarly & Chancery Tradition`,
    },
    'Lord Constable': {
      score:
        (flavor === 'highland' ? 6 : flavor === 'feudal' ? 3 : 0) +
        mountainShare * 6 +
        ((compiledCulture?.siegeDefenseBonus ?? 0) > 0 ? 3 : 0) +
        ((compiledCulture?.siegeAttackBonus ?? 0) > 0 ? 2 : 0) +
        (/martial|warrior|fortress|chivalr|clannish|honor|steel|citadel|knight|clan|shieldwall|austere/.test(cultureCorpus) ? 5 : 0),
      reason: `${realm.culture} Martial & March-Warden Heritage`,
    },
  };

  let culturalOffice: CulturalSpecialistOffice = 'Lord Constable';
  let bestCulturalScore = -Infinity;
  for (const off of Object.keys(culturalScores) as CulturalSpecialistOffice[]) {
    if (culturalScores[off].score > bestCulturalScore) {
      bestCulturalScore = culturalScores[off].score;
      culturalOffice = off;
    }
  }
  const culturalReason = culturalScores[culturalOffice].reason;

  // Weighted affinity scoring across all 3 religious specialist offices
  const domainAndTheism = [
    realm.religion,
    rawReligion?.theologyFamily,
    rawReligion?.doctrine,
    compiledReligion?.theismName,
    compiledReligion?.domainName,
    ...(rawReligion?.tenets || []),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  const warMult = compiledReligion?.warDesireMult ?? 1.0;
  const syncLevel = compiledReligion?.syncretismLevel ?? 0;
  const zeal = rawReligion?.zealousness ?? 50;

  const religiousScores: Record<ReligiousSpecialistOffice, number> = {
    'Grand Inquisitor':
      (warMult >= 1.2 ? 5 : warMult >= 1.08 ? 2.5 : -2) +
      (zeal >= 85 ? 4 : zeal >= 70 ? 1.5 : -1) +
      (/inquisit|militant|crusad|orthodox|purit|valor|iron|judgment|wrath|flame|purge|strict monotheism/.test(domainAndTheism) ? 5 : 0) +
      (syncLevel === 0 ? 1 : -2),
    'Keeper of Rites':
      (syncLevel >= 0.5 ? 5 : syncLevel > 0 ? 2 : 0) +
      (/mystery|chthonic|sylvan|verdant|animis|ancestor|shaman|druid|nature|spirit|oracle|star|moon|astral|panthe|polythe|grove|cycle|tide|forest|wild|frost|crag|cairn|rebirth|ash|pyre/.test(domainAndTheism) ? 6 : 0) +
      (warMult <= 0.8 ? 2 : 0),
    'High Almoner':
      (warMult <= 0.9 ? 4 : 0) +
      (zeal < 70 ? 2.5 : 0) +
      ((compiledReligion?.epidemicResistanceBonus ?? 0) > 0 ? 4 : 0) +
      ((compiledReligion?.sanctuaryProtectionBonus ?? 0) > 0 ? 3 : 0) +
      ((compiledReligion?.fertilityMult ?? 1.0) > 1.0 ? 2.5 : 0) +
      (/mercy|charity|alms|heal|harvest|peace|hospit|compassion|pilgrim|sanctuary|light|dawn|wisdom|chalice|hearth|covenant|communal|wandering/.test(domainAndTheism) ? 5 : 0),
  };

  let religiousOffice: ReligiousSpecialistOffice = 'High Almoner';
  let bestRelScore = -Infinity;
  for (const off of Object.keys(religiousScores) as ReligiousSpecialistOffice[]) {
    if (religiousScores[off] > bestRelScore) {
      bestRelScore = religiousScores[off];
      religiousOffice = off;
    }
  }

  let religiousLocalizedTitle = 'High Almoner';
  let religiousReason = `${realm.religion} Communal Mercy & Parish Care`;
  if (religiousOffice === 'Grand Inquisitor') {
    religiousLocalizedTitle =
      flavor === 'desert'
        ? 'Muhtasib of the Faith'
        : flavor === 'imperial'
        ? 'Grand Exarch of Orthodoxy'
        : 'Grand Inquisitor';
    religiousReason = `${realm.religion} Orthodox & Vigilant Doctrine`;
  } else if (religiousOffice === 'Keeper of Rites') {
    religiousLocalizedTitle =
      flavor === 'nordic'
        ? 'Seer of the Runes'
        : flavor === 'steppe'
        ? 'Master of Sky-Rites'
        : flavor === 'highland'
        ? 'Keeper of the Groves'
        : 'Keeper of Rites';
    religiousReason = `${realm.religion} Ancestral & Ritual Tradition`;
  } else {
    religiousLocalizedTitle =
      flavor === 'desert'
        ? 'Warden of the Endowment'
        : flavor === 'imperial'
        ? 'Orphanotrophos & Almoner'
        : 'High Almoner';
    religiousReason = `${realm.religion} Communal Mercy & Parish Care`;
  }

  const clergyTitle = (rawReligion?.clergyTitle || compiledReligion?.clergyTitle || '').trim();
  const chaplainLocalizedTitle =
    clergyTitle && clergyTitle.length >= 3 && clergyTitle.length <= 28
      ? clergyTitle
      : flavorPack.titles['Court Chaplain'];

  const coreSeats: CouncilSeatConfig[] = CORE_COUNCIL_OFFICES.map((office) => ({
    office,
    category: 'core',
    localizedTitle:
      office === 'Court Chaplain' ? chaplainLocalizedTitle : flavorPack.titles[office],
    def: COUNCIL_OFFICE_DEFS[office],
  }));

  const culturalSeat: CouncilSeatConfig = {
    office: culturalOffice,
    category: 'cultural',
    localizedTitle: flavorPack.specialistTitles[culturalOffice],
    unlockReason: culturalReason,
    def: COUNCIL_OFFICE_DEFS[culturalOffice],
  };

  const religiousSeat: CouncilSeatConfig = {
    office: religiousOffice,
    category: 'religious',
    localizedTitle: religiousLocalizedTitle,
    unlockReason: religiousReason,
    def: COUNCIL_OFFICE_DEFS[religiousOffice],
  };

  const seats = [...coreSeats, culturalSeat, religiousSeat];
  const byOffice: Partial<Record<CouncilOffice, CouncilSeatConfig>> = {};
  for (const seat of seats) {
    byOffice[seat.office] = seat;
  }

  return {
    traditionLabel: flavorPack.traditionLabel,
    cultureLabel: realm.culture || rawCulture?.name || 'Local Tradition',
    religionLabel: realm.religion || rawReligion?.name || 'Local Faith',
    seats,
    byOffice,
    culturalSeat,
    religiousSeat,
  };
}

export function getLocalizedCouncilTitle(
  office: CouncilOffice,
  realm: Realm | undefined,
  world: WorldState
): string {
  if (!realm) return office;
  const cfg = getRealmCouncilConfiguration(realm, world);
  return cfg.byOffice[office]?.localizedTitle || office;
}

export function getCouncilTaskLabel(office: CouncilOffice, taskId?: string): string {
  const def = COUNCIL_OFFICE_DEFS[office];
  if (!def) {
    return taskId
      ? taskId.replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase())
      : 'Council Duty';
  }
  const match = def.tasks.find((t) => t.id === taskId);
  if (match?.label) return match.label;
  if (taskId) {
    return taskId.replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());
  }
  return def.tasks[0]?.label || def.defaultTask;
}

function getAttrValue(c: Character, key: CoreAttributeKey): number {
  switch (key) {
    case 'diplomacy':
      return c.baseDiplomacy ?? 8;
    case 'martial':
      return c.baseMartial ?? 8;
    case 'stewardship':
      return c.baseStewardship ?? 8;
    case 'intrigue':
      return c.baseIntrigue ?? 8;
    case 'learning':
      return c.baseLearning ?? 8;
    case 'prowess':
      return c.baseProwess ?? 6;
  }
}

export function evaluateCouncillorEffectiveness(
  c: Character | undefined,
  office: CouncilOffice
): {
  score: number;
  tier: 'Masterful' | 'Competent' | 'Adequate' | 'Weak' | 'Vacant';
  bonusPct: number;
  primaryLabel: string;
  passionMatched?: boolean;
} {
  const def = COUNCIL_OFFICE_DEFS[office];
  if (!c || c.isAlive === false || c.isImprisoned) {
    return {
      score: 0,
      tier: 'Vacant',
      bonusPct: 0,
      primaryLabel: SIX_ATTRIBUTES_GUIDE[def.primaryAttr].short,
      passionMatched: false,
    };
  }
  const pVal = getAttrValue(c, def.primaryAttr);
  const sVal = getAttrValue(c, def.secondaryAttr);
  const baseScore = Math.round(pVal * 0.75 + sVal * 0.25);
  const passion = doesRoleMatchPassion(c);
  const passionMult = passion.matched ? (passion.tier === 2 ? 1.35 : 1.2) : 1.0;
  const score = Math.round(baseScore * passionMult);
  const bonusPct = Math.round(score * 3.5);
  const tier =
    score >= 16
      ? 'Masterful'
      : score >= 12
      ? 'Competent'
      : score >= 8
      ? 'Adequate'
      : 'Weak';
  return {
    score,
    tier,
    bonusPct,
    primaryLabel: SIX_ATTRIBUTES_GUIDE[def.primaryAttr].short,
    passionMatched: passion.matched,
  };
}

function appendCouncilLog(
  realm: Realm,
  entry: CouncilActionLogEntry
): void {
  if (!realm.councilLog) realm.councilLog = [];
  // Avoid exact duplicate office+year spam
  const existingIdx = realm.councilLog.findIndex(
    (e) => e.year === entry.year && e.office === entry.office
  );
  if (existingIdx >= 0) {
    realm.councilLog[existingIdx] = entry;
  } else {
    realm.councilLog.unshift(entry);
  }
  if (realm.councilLog.length > 240) {
    const evicted = realm.councilLog.splice(240);
    if (!realm.archivedCouncilLogsByYear) realm.archivedCouncilLogsByYear = {};
    for (const oldEntry of evicted) {
      const yr = oldEntry.year || 1042;
      realm.archivedCouncilLogsByYear[yr] = (realm.archivedCouncilLogsByYear[yr] || 0) + 1;
    }
  }
}

function createRecruitedCouncilor(
  realm: Realm,
  monarch: Character,
  seat: CouncilSeatConfig,
  world: WorldState,
  prng: PRNG
): Character {
  const gender: 'male' | 'female' = prng.next() < 0.62 ? 'male' : 'female';
  const seedTag = `${realm.id}_${seat.office}_${world.currentYear}_${Math.floor(prng.next() * 100000)}`;
  const charName = generateCultureAwareFirstName(realm.culture, gender, `${seedTag}_fn`);
  const houseName = generateCultureAwareHouseName(realm.culture, `${seedTag}_hn`);
  const id = `char_cncl_${realm.id}_${seat.office.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${world.currentYear}_${Math.floor(prng.next() * 10000)}`;
  const age = 26 + Math.floor(prng.next() * 26);

  const rollStat = (key: CoreAttributeKey) => {
    if (key === seat.def.primaryAttr) return 11 + Math.floor(prng.next() * 8);
    if (key === seat.def.secondaryAttr) return 9 + Math.floor(prng.next() * 7);
    return 5 + Math.floor(prng.next() * 8);
  };

  const traitsPool: Record<CoreAttributeKey, string[]> = {
    diplomacy: ['Gregarious', 'Patient', 'Honest'],
    martial: ['Brave', 'Diligent', 'Stubborn'],
    stewardship: ['Diligent', 'Temperate', 'Just'],
    intrigue: ['Deceitful', 'Paranoid', 'Ambitious'],
    learning: ['Patient', 'Humble', 'Calm'],
    prowess: ['Brave', 'Wrathful', 'Diligent'],
  };
  const chosenTraits = traitsPool[seat.def.primaryAttr].slice(0, 2);

  const recruit: Character = {
    id,
    name: charName,
    houseName,
    houseMotto: generateHouseMotto(realm.culture, `${seedTag}_motto`),
    gender,
    age,
    birthYear: world.currentYear - age,
    isAlive: true,
    realmId: realm.id,
    liegeId: monarch.id,
    cultureId: realm.cultureId,
    religionId: realm.religionId,
    role: seat.office as CourtRole,
    title: `${seat.localizedTitle} of ${realm.name}`,
    titleTier: 'Baron',
    baseDiplomacy: rollStat('diplomacy'),
    baseMartial: rollStat('martial'),
    baseStewardship: rollStat('stewardship'),
    baseIntrigue: rollStat('intrigue'),
    baseLearning: rollStat('learning'),
    baseProwess: rollStat('prowess'),
    personalityTraits: chosenTraits,
    congenitalTraits: [],
    physicalHealthTraits: [],
    commanderTraits: [],
    lifestyleTraits: [],
    v17Traits: chosenTraits,
    prestige: 60 + Math.floor(prng.next() * 80),
    piety: seat.category === 'religious' ? 95 + Math.floor(prng.next() * 90) : 35,
    treasury: 30 + Math.floor(prng.next() * 45),
    dread: seat.office === 'Grand Inquisitor' || seat.office === 'Spymaster' ? 22 : 6,
    stress: 10,
    stressLevel: 0,
    loyalty: 74,
    aiArchetype:
      seat.category === 'religious'
        ? 'Religious Zealot'
        : seat.def.primaryAttr === 'martial'
        ? 'Warmonger Vanguard'
        : seat.def.primaryAttr === 'intrigue'
        ? 'Ruthless Schemer'
        : seat.def.primaryAttr === 'learning'
        ? 'Scholarly Hermit'
        : seat.def.primaryAttr === 'stewardship'
        ? 'Benevolent Builder'
        : 'Honorable Paragon',
    ambition: `Serve as ${seat.localizedTitle} of ${realm.name}`,
    tragicFlaw: 'Overburdened by Duty',
    darkSecret: 'None',
    sacredOath: `Uphold the mandate of ${seat.localizedTitle}`,
    knownSecrets: [],
    hooksHeld: [],
    hooksOnMe: [],
    opinions: { [monarch.id]: 32 },
    children: [],
  };

  ensureCharacterPassions(recruit);
  syncCharacterTraits(recruit);
  world.characters.push(recruit);
  return recruit;
}

/**
 * Ensures an AI (or vacant) realm actively appoints capable, culturally/religiously
 * appropriate councilors to all 7 seats (5 core + 1 cultural + 1 religious) and
 * replaces deceased, imprisoned, or severely incompetent seat-holders.
 */
export function ensureAICouncilAppointments(
  realm: Realm,
  world: WorldState,
  prng?: PRNG,
  forceRebalance = false
): number {
  const monarch = world.characters.find((c) => c.id === realm.rulerId && c.isAlive !== false);
  if (!monarch) return 0;

  const isPlayerRealm =
    world.appMode === 'game' &&
    Boolean(world.playerRealmId && realm.id === world.playerRealmId);

  const rng = prng || new PRNG(`${world.settings.seed}_cncl_appt_${realm.id}_${world.currentYear}_${world.month || 1}`);
  const cfg = getRealmCouncilConfiguration(realm, world);
  const activeOfficeSet = new Set<string>(cfg.seats.map((s) => s.office));

  const realmCourt = world.characters.filter(
    (c) => c.isAlive !== false && c.realmId === realm.id && c.id !== monarch.id
  );

  // Release any courtier holding an obsolete specialist seat no longer matching culture/religion
  for (const c of realmCourt) {
    if (isCouncilOffice(c.role) && !activeOfficeSet.has(c.role) && !isPlayerRealm) {
      c.role = 'Court Noble';
      c.title = `Noble of ${realm.name}`;
    }
  }

  let appointments = 0;

  for (const seat of cfg.seats) {
    const holders = realmCourt.filter((c) => c.role === seat.office && !c.isImprisoned);
    // Deduplicate if multiple characters accidentally hold the same office
    if (holders.length > 1) {
      holders.sort(
        (a, b) =>
          evaluateCouncillorEffectiveness(b, seat.office).score -
          evaluateCouncillorEffectiveness(a, seat.office).score
      );
      for (let i = 1; i < holders.length; i++) {
        holders[i].role = 'Court Noble';
      }
    }

    const currentHolder = holders[0];
    const currentEff = evaluateCouncillorEffectiveness(currentHolder, seat.office);

    // Keep player's manually appointed living councilors; only auto-fill strictly vacant seats for player realms
    if (isPlayerRealm && currentHolder) {
      // Ensure localized title is present on newly unlocked seats if empty
      if (!currentHolder.title) {
        currentHolder.title = `${seat.localizedTitle} of ${realm.name}`;
      }
      continue;
    }

    const needsAppointment =
      !currentHolder ||
      (forceRebalance && currentEff.score < 8) ||
      (!isPlayerRealm && currentEff.score < 7 && rng.next() < 0.45);

    if (!needsAppointment) {
      // Keep title synchronized with cultural/religious localization
      if (currentHolder && (!currentHolder.title || currentHolder.title.startsWith(seat.office))) {
        currentHolder.title = `${seat.localizedTitle} of ${realm.name}`;
      }
      continue;
    }

    // Score eligible living adult courtiers in the realm who do not already hold an active council seat
    const occupiedIds = new Set(
      realmCourt
        .filter((c) => isCouncilOffice(c.role) && !c.isImprisoned && c.id !== currentHolder?.id)
        .map((c) => c.id)
    );
    const forbiddenRoles = new Set<string>([
      'Monarch',
      'Consort',
      'Crown Heir',
      'Heir',
      'Child',
      'Dungeon Prisoner',
      'Exiled Claimant',
      'Dowager Regent',
    ]);

    let bestCandidate: Character | undefined;
    let bestScore = currentHolder ? currentEff.score * 2.4 + 9 : -Infinity;

    for (const cand of realmCourt) {
      if (cand.isImprisoned || cand.age < 16) continue;
      if (occupiedIds.has(cand.id) || cand.id === currentHolder?.id) continue;
      if (forbiddenRoles.has(cand.role)) continue;

      const pVal = getAttrValue(cand, seat.def.primaryAttr);
      const sVal = getAttrValue(cand, seat.def.secondaryAttr);
      const op = cand.opinions?.[monarch.id] ?? 0;
      const cultureBonus =
        seat.category === 'cultural' && realm.cultureId && cand.cultureId === realm.cultureId ? 4 : 0;
      const religionBonus =
        seat.category === 'religious' && realm.religionId && cand.religionId === realm.religionId ? 5 : 0;
      const unlandedBonus =
        cand.role === 'Court Noble' ||
        cand.role === 'Noble Scion' ||
        cand.role === 'Court Antiquarian' ||
        cand.role === 'Court Physician' ||
        cand.role === 'Guildmaster' ||
        cand.role === 'Portmaster'
          ? 3
          : 0;
      const score =
        pVal * 2.1 +
        sVal * 0.8 +
        op * 0.08 +
        cultureBonus +
        religionBonus +
        unlandedBonus;

      if (score > bestScore) {
        bestScore = score;
        bestCandidate = cand;
      }
    }

    if (bestCandidate) {
      if (currentHolder) {
        currentHolder.role = 'Court Noble';
        currentHolder.opinions = currentHolder.opinions || {};
        currentHolder.opinions[monarch.id] = Math.max(
          -100,
          (currentHolder.opinions[monarch.id] ?? 0) - 12
        );
      }
      bestCandidate.role = seat.office as CourtRole;
      bestCandidate.title = `${seat.localizedTitle} of ${realm.name}`;
      if (!bestCandidate.titleTier || bestCandidate.titleTier === 'Commoner') {
        bestCandidate.titleTier = 'Baron';
      }
      bestCandidate.opinions = bestCandidate.opinions || {};
      bestCandidate.opinions[monarch.id] = Math.min(
        100,
        (bestCandidate.opinions[monarch.id] ?? 0) + 12
      );
      appointments++;
    } else if (!currentHolder) {
      // Recruit a native specialist courtier so AI realms maintain active, staffed councils
      const recruited = createRecruitedCouncilor(realm, monarch, seat, world, rng);
      realmCourt.push(recruited);
      appointments++;
    }
  }

  return appointments;
}

/**
 * Executes active councilor duties for a single realm, producing real mechanical changes
 * to economy, trade, mints, granaries, unrest, armies, diplomacy, schemes, crime ledger,
 * and emergent historical events.
 * `scale` is 1.0 for annual resolution or `monthsDelta / 12` for quarterly live ticks.
 */
function executeCouncilDutiesForRealm(
  realm: Realm,
  monarch: Character,
  world: WorldState,
  year: number,
  prng: PRNG,
  newEvents: HistoricalEvent[],
  realmCourt: Character[],
  realmBurgs: WorldState['burgs'],
  living: Character[],
  livingById: Map<string, Character>,
  activeWarPairs: Set<string>,
  scale: number,
  emitMajorEvents: boolean
): void {
  const cfg = getRealmCouncilConfiguration(realm, world);
  const tasks = realm.councilTasks || {};
  const isAtWar = (world.activeWars || []).some(
    (w) => w.attackerRealmId === realm.id || w.defenderRealmId === realm.id
  );

  // Passion-matched active councillors enjoy stress relief from serving in their calling
  if (emitMajorEvents) {
    for (const c of realmCourt) {
      if (!c.isImprisoned && isCouncilOffice(c.role)) {
        const passion = doesRoleMatchPassion(c);
        if (passion.matched) {
          const relief = passion.tier === 2 ? 20 : 15;
          c.stress = Math.max(0, (c.stress || 0) - relief);
        }
      }
    }
  }

  const addTreasury = (
    amount: number,
    bucket: 'domainTax' | 'customsTariffs'
  ): number => {
    const rounded = Math.round(amount * 10) / 10;
    if (rounded <= 0) return 0;
    if (realm.treasury !== undefined) {
      const prev = realm.treasury;
      realm.treasury = Math.round((prev + rounded) * 10) / 10;
      const actual = Math.round((realm.treasury - prev) * 10) / 10;
      if (actual > 0) recordRealmBudgetExtra(realm, world, bucket, actual);
      return actual;
    }
    monarch.treasury = Math.round(((monarch.treasury || 0) + rounded) * 10) / 10;
    return rounded;
  };

  const restoreMintPurity = (gainPct: number): number => {
    const econ = world.economy;
    if (!econ) return 0;
    const currency = econ.realmCurrencies?.[realm.id];
    const beforeRatio = currency?.coinPurity ?? econ.realmCoinPurity?.[realm.id] ?? 1.0;
    if (beforeRatio >= 0.999) return 0;
    const nextRatio = Math.min(1.0, Math.round((beforeRatio + gainPct / 100) * 1000) / 1000);
    if (currency) currency.coinPurity = nextRatio;
    if (econ.realmCoinPurity) econ.realmCoinPurity[realm.id] = nextRatio;
    return Math.round((nextRatio - beforeRatio) * 1000) / 10;
  };

  const solveColdCase = (
    investigator: Character,
    localizedTitle: string,
    chance: number
  ): boolean => {
    if (prng.next() >= chance) return false;
    let offender: Character | undefined;
    let openCrime: NonNullable<Character['crimes']>[number] | undefined;
    for (const suspect of realmCourt) {
      if (suspect.id === investigator.id || suspect.id === monarch.id) continue;
      const found = (suspect.crimes || []).find((cr) => !cr.resolved);
      if (found) {
        offender = suspect;
        openCrime = found;
        break;
      }
    }
    if (!offender || !openCrime) return false;
    openCrime.resolved = true;
    openCrime.discoveredById = investigator.id;
    const fineGold = Math.max(12, Math.round((openCrime.gravity || 2) * 14));
    addTreasury(fineGold, 'domainTax');
    if (emitMajorEvents) {
      const crimeReadable = String(openCrime.label || openCrime.crimeType || 'misconduct').replace(/_/g, ' ');
      newEvents.push({
        id: `hist_council_case_${investigator.id}_${openCrime.id}_${year}`,
        year,
        title: `${localizedTitle} ${investigator.name} Solves ${crimeReadable}`,
        category: 'Justice & Trials',
        description: `${localizedTitle} ${investigator.name} cracked the open dossier of ${crimeReadable} against ${offender.name}, seizing ${fineGold}g in restitution for ${realm.name}.`,
        primaryActorId: investigator.id,
        secondaryActorId: offender.id,
        realmId: realm.id,
      });
    }
    return true;
  };

  const tryBrokerTradePact = (
    envoy: Character,
    localizedTitle: string,
    preferCoastal: boolean,
    chance: number
  ): Realm | undefined => {
    if (!emitMajorEvents || prng.next() >= chance) return undefined;
    const candidates = world.realms.filter((other) => {
      if (other.id === realm.id) return false;
      if ((realm.tradePactRealmIds || []).includes(other.id)) return false;
      if ((realm.enemyRealmIds || []).includes(other.id)) return false;
      if ((other.enemyRealmIds || []).includes(realm.id)) return false;
      if ((realm.embargoedRealmIds || []).includes(other.id)) return false;
      if (activeWarPairs.has(`${realm.id}|${other.id}`)) return false;
      const rel = realm.diplomaticRelations?.[other.id] ?? 0;
      if (rel < 15) return false;
      if (preferCoastal) {
        const otherCoastal = (world.burgs || []).some(
          (b) =>
            b.stateId === other.id &&
            (b.type === 'Trade Port' ||
              b.type === 'Fishing Port' ||
              (b.cellIndex !== undefined && Boolean(world.cells?.[b.cellIndex]?.isCoast)))
        );
        return otherCoastal;
      }
      return true;
    });
    if (candidates.length === 0) return undefined;
    candidates.sort(
      (a, b) =>
        (realm.diplomaticRelations?.[b.id] ?? 0) -
        (realm.diplomaticRelations?.[a.id] ?? 0)
    );
    const partner = candidates[0];
    realm.tradePactRealmIds = Array.from(new Set([...(realm.tradePactRealmIds || []), partner.id]));
    partner.tradePactRealmIds = Array.from(
      new Set([...(partner.tradePactRealmIds || []), realm.id])
    );
    newEvents.push({
      id: `hist_council_pact_${realm.id}_${partner.id}_${year}`,
      year,
      title: `${localizedTitle} Brokers ${preferCoastal ? 'Maritime ' : ''}Trade Charter`,
      category: 'Diplomacy',
      description: `${localizedTitle} ${envoy.name} negotiated a mutual ${preferCoastal ? 'maritime ' : ''}trade charter between ${realm.name} and ${partner.name}, opening ports and guild houses to reciprocal commerce.`,
      primaryActorId: envoy.id,
      realmId: realm.id,
    });
    return partner;
  };

  const reinforceArmies = (moraleGain: number, manpowerGain: number): number => {
    let reinforced = 0;
    for (const army of world.armies || []) {
      const cmd = livingById.get(army.commanderId || army.attackerId || '');
      const armyRealmId = (army as { realmId?: string }).realmId || cmd?.realmId;
      if (armyRealmId !== realm.id) continue;
      for (const reg of army.regiments || []) {
        reg.morale = Math.min(100, reg.morale + moraleGain);
        const before = reg.count;
        reg.count = Math.min(reg.maxCount, reg.count + manpowerGain);
        reinforced += Math.max(0, reg.count - before);
      }
    }
    return reinforced;
  };

  const boostGranaries = (amount: number): number => {
    let fed = 0;
    const grainUnits = Math.max(0.5, Math.round(amount * 1.4 * 10) / 10);
    const monthsGain = Math.max(0.15, amount * 0.14);
    for (const b of realmBurgs) {
      const bMkt = world.economy?.burgMarkets?.[b.id];
      const gMkt = bMkt?.markets?.Grain;
      if (gMkt && gMkt.stockpile < (gMkt.maxStockpileCapacity || 1200)) {
        gMkt.stockpile = Math.min(
          gMkt.maxStockpileCapacity || 1200,
          Math.round((gMkt.stockpile + grainUnits) * 10) / 10
        );
        fed++;
      } else {
        const cur = b.monthsOfFoodReserves ?? 3.5;
        if (cur < 12) {
          b.monthsOfFoodReserves = Math.min(12, Math.round((cur + monthsGain) * 100) / 100);
          if (b.monthsOfFoodReserves >= 3 && (b.foodSecurity === 'RATIONED' || b.foodSecurity === 'STRAINED')) {
            b.foodSecurity = 'SECURE';
          }
          fed++;
        }
      }
    }
    return fed;
  };

  const coolUnrest = (amount: number): number => {
    let calmed = 0;
    for (const b of realmBurgs) {
      if ((b.unrest || 0) > 2) {
        b.unrest = Math.max(0, Math.round(((b.unrest || 0) - amount) * 10) / 10);
        calmed++;
      }
      if (b.strata) {
        for (const st of Object.values(b.strata)) {
          if (st && typeof st.unrest === 'number' && st.unrest > 0.05) {
            st.unrest = Math.max(0, Math.round((st.unrest - amount * 0.008) * 1000) / 1000);
          }
        }
      }
    }
    if ((realm.unrestPenalty || 0) > 0) {
      realm.unrestPenalty = Math.max(
        0,
        Math.round(((realm.unrestPenalty || 0) - amount * 0.35) * 10) / 10
      );
    }
    return calmed;
  };

  const growDevelopment = (capGain: number, provGain: number): string[] => {
    const grown: string[] = [];
    const capBurg = realmBurgs.find((b) => b.id === realm.capitalBurgId);
    if (capBurg && (capBurg.developmentLevel || 25) < 100) {
      capBurg.developmentLevel = Math.min(
        100,
        Math.round(((capBurg.developmentLevel || 25) + capGain) * 100) / 100
      );
      grown.push(capBurg.name);
    }
    let provincial: typeof realmBurgs[number] | undefined;
    for (const b of realmBurgs) {
      if (b.id === realm.capitalBurgId) continue;
      const d = b.developmentLevel || 25;
      if (d < 100 && (!provincial || d < (provincial.developmentLevel || 25))) {
        provincial = b;
      }
    }
    if (provincial) {
      provincial.developmentLevel = Math.min(
        100,
        Math.round(((provincial.developmentLevel || 25) + provGain) * 100) / 100
      );
      grown.push(provincial.name);
    }
    return grown;
  };

  // Execute every active seat in this realm's cultural/religious council configuration
  for (const seat of cfg.seats) {
    const holder = realmCourt.find((c) => c.role === seat.office && !c.isImprisoned);
    if (!holder) continue;

    const eff = evaluateCouncillorEffectiveness(holder, seat.office);
    const task = tasks[seat.office] || seat.def.defaultTask;
    const taskLabel = getCouncilTaskLabel(seat.office, task);
    const s = scale;
    let summary = '';

    switch (seat.office) {
      case 'Chancellor': {
        if (task === 'domestic_harmony') {
          const opGain = Math.max(1, Math.round(eff.score * 0.38 * s));
          let reconciledVassal: Character | undefined;
          for (const v of realmCourt) {
            if (v.liegeId === monarch.id && v.id !== monarch.id) {
              if (!v.opinions) v.opinions = {};
              const prev = v.opinions[monarch.id] ?? 0;
              v.opinions[monarch.id] = Math.min(100, prev + opGain);
              if (prev < -15 && v.opinions[monarch.id] >= -15 && !reconciledVassal) {
                reconciledVassal = v;
              }
            }
          }
          coolUnrest(eff.score * 0.14 * s);
          if (emitMajorEvents && reconciledVassal && prng.next() < 0.35) {
            newEvents.push({
              id: `hist_cncl_reconcile_${holder.id}_${reconciledVassal.id}_${year}`,
              year,
              title: `${seat.localizedTitle} Mediates Court Reconciliation`,
              category: 'Diplomacy',
              description: `${seat.localizedTitle} ${holder.name} reconciled ${reconciledVassal.name} with the Crown of ${realm.name}, averting factional rift.`,
              primaryActorId: holder.id,
              secondaryActorId: reconciledVassal.id,
              realmId: realm.id,
            });
          }
          summary = `Lifted vassal opinion (+${opGain}) and cooled domestic factions.`;
        } else if (task === 'foreign_affairs') {
          const gain = Math.max(1, Math.round(eff.score * 0.28 * s));
          if (!realm.diplomaticRelations) realm.diplomaticRelations = {};
          for (const other of world.realms) {
            if (other.id === realm.id) continue;
            if ((realm.enemyRealmIds || []).includes(other.id)) continue;
            if ((other.enemyRealmIds || []).includes(realm.id)) continue;
            if (activeWarPairs.has(`${realm.id}|${other.id}`)) continue;
            realm.diplomaticRelations[other.id] = Math.min(
              100,
              (realm.diplomaticRelations[other.id] ?? 0) + gain
            );
            if (!other.diplomaticRelations) other.diplomaticRelations = {};
            other.diplomaticRelations[realm.id] = Math.min(
              100,
              (other.diplomaticRelations[realm.id] ?? 0) + Math.max(1, Math.floor(gain * 0.5))
            );
          }
          const pactPartner = tryBrokerTradePact(
            holder,
            seat.localizedTitle,
            false,
            Math.min(0.24, eff.score * 0.011)
          );
          summary = pactPartner
            ? `Brokered trade charter with ${pactPartner.name} and improved foreign ties.`
            : `Improved foreign relations (+${gain}) with peaceful neighbors.`;
        } else {
          const pGain = Math.max(4, Math.round(eff.score * 4.2 * s));
          monarch.prestige = (monarch.prestige || 0) + pGain;
          summary = `Raised royal prestige (+${pGain}) across the courts.`;
        }
        break;
      }

      case 'Marshal': {
        if (task === 'train_levies') {
          const reinforced = reinforceArmies(
            Math.max(1, Math.round(eff.score * 0.42 * s)),
            Math.max(2, Math.round(eff.score * 3.5 * s))
          );
          if ((realm.warExhaustion || 0) > 2) {
            realm.warExhaustion = Math.max(
              0,
              Math.round(((realm.warExhaustion || 0) - eff.score * 0.15 * s) * 10) / 10
            );
          }
          summary =
            reinforced > 0
              ? `Drilled hosts (+${reinforced} troops reinforced) and raised morale.`
              : `Maintained royal military readiness and levy discipline.`;
        } else if (task === 'patrol_roads') {
          const connGain = Math.round(0.05 * (eff.score / 12) * s * 100) / 100;
          for (const b of realmBurgs) {
            b.tradeConnectivity = Math.min(
              2.5,
              Math.round(((b.tradeConnectivity || 1.0) + Math.max(0.01, connGain)) * 100) / 100
            );
          }
          coolUnrest(Math.max(1, eff.score * 0.28 * s));
          summary = `Secured highways (+${Math.round(Math.max(0.01, connGain) * 100)}% trade flow) and curtailed banditry.`;
        } else {
          const calmed = coolUnrest(Math.max(2, eff.score * 0.55 * s));
          monarch.stress = Math.max(0, (monarch.stress || 0) - Math.round(eff.score * 0.6 * s));
          summary = `Pacified ${calmed} restive ${calmed === 1 ? 'settlement' : 'settlements'} and restored garrison order.`;
        }
        break;
      }

      case 'Steward': {
        if (task === 'collect_taxes') {
          const burgScale = 1 + Math.min(1.2, realmBurgs.length * 0.08);
          const taxBonus = Math.max(4, Math.round(eff.score * 4.0 * burgScale * s));
          const added = addTreasury(taxBonus, 'domainTax');
          summary = `Collected +${Math.round(added)}g in Crown tax revenues.`;
        } else if (task === 'stabilize_coinage') {
          const purityGain = restoreMintPurity(Math.max(0.5, eff.score * 0.22 * s));
          for (const b of realmBurgs) {
            b.tradeConnectivity = Math.min(
              2.5,
              Math.round(((b.tradeConnectivity || 1.0) + 0.02 * s) * 100) / 100
            );
          }
          summary =
            purityGain > 0
              ? `Restored royal mint purity (+${purityGain}%) and stabilized prices.`
              : `Maintained sound currency and merchant credit across burgs.`;
        } else {
          const devGain = Math.max(0.15, Math.round(eff.score * 0.095 * s * 100) / 100);
          const grown = growDevelopment(devGain, devGain * 0.55);
          boostGranaries(Math.max(1, eff.score * 0.22 * s));
          summary =
            grown.length > 0
              ? `Expanded infrastructure in ${grown.join(' & ')} (+${devGain.toFixed(1)} dev).`
              : `Maintained mature urban estates and granary stores.`;
        }
        break;
      }

      case 'Spymaster': {
        if (task === 'disrupt_schemes') {
          let slowed = 0;
          let foiled = 0;
          for (const schemer of living) {
            if (!schemer.activeScheme) continue;
            const target = livingById.get(schemer.activeScheme.targetId);
            if (
              target?.realmId === realm.id &&
              schemer.id !== holder.id &&
              schemer.id !== monarch.id
            ) {
              slowed++;
              schemer.activeScheme.progress = Math.max(
                0,
                schemer.activeScheme.progress - Math.round(eff.score * 0.9 * s)
              );
              if (emitMajorEvents && prng.next() < eff.score * 0.018) {
                schemer.activeScheme = undefined;
                foiled++;
                newEvents.push({
                  id: `hist_spy_foil_${holder.id}_${schemer.id}_${year}`,
                  year,
                  title: `Plot Foiled by ${seat.localizedTitle} ${holder.name}`,
                  category: 'Dynastic Drama',
                  description: `${seat.localizedTitle} ${holder.name} uncovered and dismantled ${schemer.name}'s covert scheme against ${target.name}.`,
                  primaryActorId: holder.id,
                  secondaryActorId: schemer.id,
                  realmId: realm.id,
                });
              }
            }
          }
          summary =
            foiled > 0
              ? `Dismantled ${foiled} hostile ${foiled === 1 ? 'plot' : 'plots'} targeting the court.`
              : slowed > 0
              ? `Disrupted ${slowed} active court ${slowed === 1 ? 'conspiracy' : 'conspiracies'}.`
              : `Maintained tight counter-espionage watch over the court.`;
        } else if (task === 'uncover_cold_cases') {
          const solved = solveColdCase(
            holder,
            seat.localizedTitle,
            Math.min(0.65, eff.score * 0.035 * Math.max(0.5, s))
          );
          summary = solved
            ? `Solved an open court crime dossier and recovered Crown restitution.`
            : `Audited customs ledgers and court informants for hidden crimes.`;
        } else {
          monarch.dread = Math.min(
            100,
            (monarch.dread || 0) + Math.max(1, Math.round(eff.score * 0.32 * s))
          );
          let gainedHook = false;
          if (emitMajorEvents && prng.next() < eff.score * 0.026) {
            const unruly = realmCourt.find(
              (v) =>
                v.id !== monarch.id &&
                v.id !== holder.id &&
                (v.opinions?.[monarch.id] ?? 0) < 12
            );
            if (unruly) {
              const hooks = unruly.hooksOnMe || [];
              const reason = `${seat.localizedTitle} Dossier (${holder.name})`;
              if (!hooks.some((h) => h.holderId === monarch.id && h.reason === reason)) {
                unruly.hooksOnMe = [
                  ...hooks,
                  {
                    targetId: unruly.id,
                    targetName: unruly.name,
                    holderId: monarch.id,
                    holderName: monarch.name,
                    type: 'Weak' as const,
                    reason,
                  },
                ].slice(-10);
                gainedHook = true;
              }
            }
          }
          summary = gainedHook
            ? `Secured compromising dossier on an unruly noble and bolstered dread.`
            : `Expanded whisper network and reinforced royal dread.`;
        }
        break;
      }

      case 'Court Chaplain': {
        if (task === 'spiritual_guidance') {
          const pietyGain = Math.max(3, Math.round(eff.score * 2.6 * s));
          monarch.piety = (monarch.piety || 0) + pietyGain;
          monarch.stress = Math.max(0, (monarch.stress || 0) - Math.round(eff.score * 0.8 * s));
          for (const c of realmCourt) {
            if (c.id !== monarch.id && (c.stress || 0) > 40) {
              c.stress = Math.max(0, (c.stress || 0) - Math.max(1, Math.round(4 * s)));
            }
          }
          coolUnrest(eff.score * 0.15 * s);
          summary = `Blessed the court (+${pietyGain} piety) and steadied faithful parishes.`;
        } else if (task === 'bless_harvests') {
          const fed = boostGranaries(Math.max(1.5, eff.score * 0.45 * s));
          coolUnrest(eff.score * 0.22 * s);
          monarch.piety = (monarch.piety || 0) + Math.max(2, Math.round(eff.score * 1.1 * s));
          summary = `Rallied parish tithe-barns across ${fed} ${fed === 1 ? 'settlement' : 'settlements'}.`;
        } else {
          monarch.piety = (monarch.piety || 0) + Math.max(2, Math.round(eff.score * 0.85 * s));
          summary = `Tutored young nobles at the palace academy.`;
        }
        break;
      }

      // ---- CULTURAL SPECIALIST SEATS ----
      case 'Grand Admiral': {
        const coastalBurgs = realmBurgs.filter(
          (b) =>
            b.type === 'Trade Port' ||
            b.type === 'Fishing Port' ||
            b.settlementSite === 'Estuary Harbor' ||
            (b.cellIndex !== undefined && Boolean(world.cells?.[b.cellIndex]?.isCoast))
        );
        const portCount = Math.max(1, coastalBurgs.length);
        if (task === 'maritime_trade_escort') {
          const connBoost = Math.round(0.06 * (eff.score / 12) * s * 100) / 100;
          for (const b of coastalBurgs) {
            b.tradeConnectivity = Math.min(
              2.6,
              Math.round(((b.tradeConnectivity || 1.0) + Math.max(0.02, connBoost)) * 100) / 100
            );
            if ((b.developmentLevel || 25) < 100) {
              b.developmentLevel = Math.min(
                100,
                Math.round(((b.developmentLevel || 25) + eff.score * 0.04 * s) * 100) / 100
              );
            }
          }
          const tariff = addTreasury(Math.max(4, eff.score * (1.8 + portCount * 0.7) * s), 'customsTariffs');
          summary = `Escorted convoys across ${portCount} ${portCount === 1 ? 'port' : 'ports'} (+${Math.round(tariff)}g maritime customs).`;
        } else if (task === 'coastal_defense') {
          const reinforced = reinforceArmies(
            Math.max(1, Math.round(eff.score * 0.32 * s)),
            Math.max(2, Math.round(eff.score * 2.5 * s))
          );
          for (const b of coastalBurgs) {
            if ((b.unrest || 0) > 2) {
              b.unrest = Math.max(0, Math.round((b.unrest || 0) - eff.score * 0.35 * s));
            }
            if ((b.devastation || 0) > 0) {
              b.devastation = Math.max(0, Math.round((b.devastation || 0) - eff.score * 0.25 * s));
            }
          }
          summary = `Patrolled harbors and reinforced coastal garrisons (${reinforced > 0 ? `+${reinforced} levies` : 'ports secured'}).`;
        } else {
          monarch.prestige = (monarch.prestige || 0) + Math.max(4, Math.round(eff.score * 3.0 * s));
          const partner = tryBrokerTradePact(
            holder,
            seat.localizedTitle,
            true,
            Math.min(0.28, eff.score * 0.015)
          );
          summary = partner
            ? `Charted sea lanes and forged maritime pact with ${partner.name}.`
            : `Charted offshore currents and expanded maritime reach.`;
        }
        break;
      }

      case 'Master of the Mint': {
        if (task === 'coinage_reform') {
          const purityGain = restoreMintPurity(Math.max(0.8, eff.score * 0.36 * s));
          const tradeBonus = addTreasury(Math.max(4, eff.score * 2.4 * s), 'customsTariffs');
          summary =
            purityGain > 0
              ? `Refined royal coinage (+${purityGain}% purity) and raised +${Math.round(tradeBonus)}g seigniorage.`
              : `Protected bullion purity and collected +${Math.round(tradeBonus)}g seigniorage.`;
        } else if (task === 'charter_guilds') {
          const devGain = Math.max(0.15, Math.round(eff.score * 0.08 * s * 100) / 100);
          const grown = growDevelopment(devGain, devGain * 0.65);
          for (const b of realmBurgs) {
            b.tradeConnectivity = Math.min(
              2.5,
              Math.round(((b.tradeConnectivity || 1.0) + 0.035 * s) * 100) / 100
            );
          }
          summary = `Chartered artisan guilds in ${grown.join(' & ') || realm.name}, lifting urban trade.`;
        } else {
          const debt = realm.budget?.domesticDebtOwed || 0;
          if (debt > 20 && realm.budget && (realm.treasury || 0) >= 25) {
            const reduced = Math.min(
              debt,
              Math.round((realm.treasury || 0) * 0.25),
              Math.round(eff.score * 5.2 * s)
            );
            if (reduced > 0) {
              realm.treasury = Math.round(((realm.treasury || 0) - reduced) * 10) / 10;
              realm.budget.domesticDebtOwed = Math.max(0, Math.round((debt - reduced) * 10) / 10);
              recordRealmBudgetExtra(realm, world, 'debtRepaid', reduced);
              summary = `Retired ${reduced}g of domestic Crown bonds at par.`;
            } else {
              const div = addTreasury(Math.max(4, eff.score * 3.1 * s), 'customsTariffs');
              summary = `Brokered guild credit notes yielding +${Math.round(div)}g for the Crown Fisc.`;
            }
          } else {
            const div = addTreasury(Math.max(4, eff.score * 3.1 * s), 'customsTariffs');
            summary = `Brokered guild credit notes yielding +${Math.round(div)}g for the Crown Fisc.`;
          }
        }
        break;
      }

      case 'High Archivist': {
        if (task === 'codify_laws') {
          if ((realm.tyranny || 0) > 0) {
            realm.tyranny = Math.max(
              0,
              Math.round(((realm.tyranny || 0) - Math.max(1, eff.score * 0.35 * s)) * 10) / 10
            );
          }
          coolUnrest(Math.max(1, eff.score * 0.25 * s));
          const opGain = Math.max(1, Math.round(eff.score * 0.2 * s));
          for (const v of realmCourt) {
            if (v.liegeId === monarch.id && v.id !== monarch.id) {
              v.opinions = v.opinions || {};
              v.opinions[monarch.id] = Math.min(100, (v.opinions[monarch.id] ?? 0) + opGain);
            }
          }
          summary = `Codified royal charters, easing tyranny and raising vassal trust (+${opGain}).`;
        } else if (task === 'imperial_chronicles') {
          const pGain = Math.max(5, Math.round(eff.score * 3.5 * s));
          monarch.prestige = (monarch.prestige || 0) + pGain;
          const devGain = Math.max(0.12, Math.round(eff.score * 0.065 * s * 100) / 100);
          growDevelopment(devGain, devGain * 0.5);
          summary = `Issued civic annals (+${pGain} prestige) and advanced scholarly burgs.`;
        } else {
          monarch.stress = Math.max(0, (monarch.stress || 0) - Math.round(eff.score * 0.55 * s));
          if (emitMajorEvents && prng.next() < eff.score * 0.025) {
            const heir = realmCourt.find((c) => c.role === 'Crown Heir' || c.role === 'Heir');
            if (heir && (heir.baseLearning || 8) < 22) {
              heir.baseLearning = (heir.baseLearning || 8) + 1;
            }
          }
          summary = `Patronized royal scholars and guided court instruction.`;
        }
        break;
      }

      case 'Lord Constable': {
        if (task === 'fortify_marches') {
          let repaired = 0;
          for (const b of realmBurgs) {
            if ((b.devastation || 0) > 0) {
              b.devastation = Math.max(
                0,
                Math.round(((b.devastation || 0) - Math.max(1.5, eff.score * 0.45 * s)) * 10) / 10
              );
              repaired++;
            }
          }
          if ((realm.warExhaustion || 0) > 0) {
            realm.warExhaustion = Math.max(
              0,
              Math.round(((realm.warExhaustion || 0) - eff.score * 0.25 * s) * 10) / 10
            );
          }
          coolUnrest(eff.score * 0.2 * s);
          summary =
            repaired > 0
              ? `Repaired fortifications across ${repaired} scarred ${repaired === 1 ? 'burg' : 'burgs'} and steadied the marches.`
              : `Inspected border keeps and maintained march defenses.`;
        } else if (task === 'drill_garrisons') {
          const reinforced = reinforceArmies(
            Math.max(1.5, Math.round(eff.score * 0.45 * s)),
            Math.max(3, Math.round(eff.score * 3.8 * s))
          );
          summary = `Drilled march garrisons (${reinforced > 0 ? `+${reinforced} troops` : 'full morale'}).`;
        } else {
          for (const b of realmBurgs) {
            b.tradeConnectivity = Math.min(
              2.5,
              Math.round(((b.tradeConnectivity || 1.0) + 0.03 * s) * 100) / 100
            );
          }
          const tolls = addTreasury(Math.max(3, eff.score * 2.1 * s), 'customsTariffs');
          coolUnrest(eff.score * 0.18 * s);
          summary = `Secured highland passes and collected +${Math.round(tolls)}g in road tolls.`;
        }
        break;
      }

      case 'Caravan Warden': {
        if (task === 'escort_caravans') {
          const connGain = Math.round(0.055 * (eff.score / 12) * s * 100) / 100;
          for (const b of realmBurgs) {
            b.tradeConnectivity = Math.min(
              2.5,
              Math.round(((b.tradeConnectivity || 1.0) + Math.max(0.015, connGain)) * 100) / 100
            );
          }
          const tolls = addTreasury(Math.max(4, eff.score * 2.6 * s), 'customsTariffs');
          summary = `Escorted overland caravans (+${Math.round(tolls)}g tolls, +${Math.round(Math.max(0.015, connGain) * 100)}% trade reach).`;
        } else if (task === 'oasis_granaries') {
          const fed = boostGranaries(Math.max(2, eff.score * 0.55 * s));
          coolUnrest(eff.score * 0.2 * s);
          summary = `Replenished frontier granaries across ${fed} ${fed === 1 ? 'settlement' : 'settlements'}.`;
        } else {
          coolUnrest(Math.max(1.5, eff.score * 0.32 * s));
          for (const schemer of living) {
            if (!schemer.activeScheme) continue;
            const target = livingById.get(schemer.activeScheme.targetId);
            if (target?.realmId === realm.id && schemer.realmId !== realm.id) {
              schemer.activeScheme.progress = Math.max(
                0,
                schemer.activeScheme.progress - Math.round(eff.score * 0.5 * s)
              );
            }
          }
          summary = `Dispatched outrider scouts along frontier approaches.`;
        }
        break;
      }

      // ---- RELIGIOUS SPECIALIST SEATS ----
      case 'Grand Inquisitor': {
        if (task === 'purge_heresy') {
          const pietyGain = Math.max(3, Math.round(eff.score * 2.2 * s));
          monarch.piety = (monarch.piety || 0) + pietyGain;
          monarch.dread = Math.min(100, (monarch.dread || 0) + Math.max(1, Math.round(eff.score * 0.25 * s)));
          coolUnrest(eff.score * 0.28 * s);
          let purgedPlot = false;
          for (const schemer of living) {
            if (!schemer.activeScheme) continue;
            const target = livingById.get(schemer.activeScheme.targetId);
            if (target?.realmId === realm.id && schemer.id !== holder.id && schemer.id !== monarch.id) {
              schemer.activeScheme.progress = Math.max(
                0,
                schemer.activeScheme.progress - Math.round(eff.score * 0.65 * s)
              );
              if (emitMajorEvents && !purgedPlot && prng.next() < eff.score * 0.014) {
                schemer.activeScheme = undefined;
                purgedPlot = true;
                newEvents.push({
                  id: `hist_inquisitor_purge_${holder.id}_${schemer.id}_${year}`,
                  year,
                  title: `${seat.localizedTitle} Exposes Heretical Conspiracy`,
                  category: 'Religious Schism',
                  description: `${seat.localizedTitle} ${holder.name} broke a covert cabal led by ${schemer.name} in ${realm.name}, reinforcing the orthodoxy of ${realm.religion}.`,
                  primaryActorId: holder.id,
                  secondaryActorId: schemer.id,
                  realmId: realm.id,
                });
              }
            }
          }
          summary = purgedPlot
            ? `Exposed a subversive cabal and rallied orthodoxy (+${pietyGain} piety).`
            : `Enforced doctrinal vigilance (+${pietyGain} piety) and steadied restless parishes.`;
        } else if (task === 'audit_treasury_oaths') {
          const solved = solveColdCase(
            holder,
            seat.localizedTitle,
            Math.min(0.6, eff.score * 0.032 * Math.max(0.5, s))
          );
          const fines = addTreasury(Math.max(3, eff.score * 1.9 * s), 'domainTax');
          summary = solved
            ? `Convicted oath-breakers and seized illicit coin (+${Math.round(fines)}g).`
            : `Audited tax oaths across ${realm.name} (+${Math.round(fines)}g recovered).`;
        } else {
          monarch.dread = Math.min(100, (monarch.dread || 0) + Math.max(1, Math.round(eff.score * 0.35 * s)));
          for (const schemer of living) {
            if (!schemer.activeScheme) continue;
            const target = livingById.get(schemer.activeScheme.targetId);
            if (target?.id === monarch.id && schemer.id !== holder.id) {
              schemer.activeScheme.progress = Math.max(
                0,
                schemer.activeScheme.progress - Math.round(eff.score * 0.85 * s)
              );
            }
          }
          summary = `Kept inquisitorial watch over royal apartments and vassal oaths.`;
        }
        break;
      }

      case 'High Almoner': {
        if (task === 'famine_and_plague_relief') {
          const distressed = realmBurgs.filter(
            (b) =>
              b.isStarving ||
              (b.monthsOfFoodReserves ?? 4.5) < 2.5 ||
              (b.unrest || 0) > 25 ||
              (b.devastation || 0) > 15
          );
          const fed = boostGranaries(Math.max(2.5, eff.score * 0.65 * s));
          const calmed = coolUnrest(Math.max(2, eff.score * 0.45 * s));
          for (const b of distressed) {
            if ((b.devastation || 0) > 0) {
              b.devastation = Math.max(0, Math.round((b.devastation || 0) - eff.score * 0.3 * s));
            }
          }
          const pietyGain = Math.max(3, Math.round(eff.score * 2.0 * s));
          monarch.piety = (monarch.piety || 0) + pietyGain;
          if (emitMajorEvents && distressed.length > 0 && prng.next() < 0.22) {
            newEvents.push({
              id: `hist_almoner_relief_${holder.id}_${year}`,
              year,
              title: `${seat.localizedTitle} Opens Parish Granaries`,
              category: 'Diplomacy',
              description: `${seat.localizedTitle} ${holder.name} organized famine and infirmary relief across ${distressed[0].name}${distressed.length > 1 ? ` and ${distressed.length - 1} neighboring burgs` : ''}, calming commoner despair in ${realm.name}.`,
              primaryActorId: holder.id,
              realmId: realm.id,
            });
          }
          const almonryReach = Math.max(fed, calmed);
          summary =
            almonryReach > 0
              ? `Distributed relief across ${almonryReach} ${almonryReach === 1 ? 'burg' : 'burgs'} (+${pietyGain} piety, eased distress).`
              : `Coordinated almonry relief across ${realm.name} (+${pietyGain} piety, steadied parish stores).`;
        } else if (task === 'hospices_and_guilds') {
          const devGain = Math.max(0.12, Math.round(eff.score * 0.065 * s * 100) / 100);
          const grown = growDevelopment(devGain, devGain * 0.6);
          monarch.stress = Math.max(0, (monarch.stress || 0) - Math.round(eff.score * 0.55 * s));
          summary = `Endowed civic hospices in ${grown.join(' & ') || realm.name} and calmed the court.`;
        } else {
          const opGain = Math.max(1, Math.round(eff.score * 0.25 * s));
          for (const v of realmCourt) {
            if (v.liegeId === monarch.id && v.id !== monarch.id) {
              v.opinions = v.opinions || {};
              v.opinions[monarch.id] = Math.min(100, (v.opinions[monarch.id] ?? 0) + opGain);
            }
          }
          if ((realm.warExhaustion || 0) > 0 && !isAtWar) {
            realm.warExhaustion = Math.max(
              0,
              Math.round(((realm.warExhaustion || 0) - eff.score * 0.3 * s) * 10) / 10
            );
          }
          summary = `Led missions of mercy raising vassal goodwill (+${opGain}) and soothing war fatigue.`;
        }
        break;
      }

      case 'Keeper of Rites': {
        if (task === 'ancestral_harmony') {
          const calmed = coolUnrest(Math.max(2, eff.score * 0.42 * s));
          const opGain = Math.max(1, Math.round(eff.score * 0.22 * s));
          for (const v of realmCourt) {
            if (v.liegeId === monarch.id && v.id !== monarch.id) {
              v.opinions = v.opinions || {};
              v.opinions[monarch.id] = Math.min(100, (v.opinions[monarch.id] ?? 0) + opGain);
            }
          }
          summary =
            calmed > 0
              ? `Tended communal rites across ${calmed} ${calmed === 1 ? 'burg' : 'burgs'} and strengthened realm cohesion.`
              : `Maintained court rites and strengthened realm cohesion across ${realm.name}.`;
        } else if (task === 'seasonal_rites') {
          const fed = boostGranaries(Math.max(1.8, eff.score * 0.48 * s));
          const pietyGain = Math.max(3, Math.round(eff.score * 1.8 * s));
          monarch.piety = (monarch.piety || 0) + pietyGain;
          monarch.prestige = (monarch.prestige || 0) + Math.max(3, Math.round(eff.score * 1.5 * s));
          monarch.stress = Math.max(0, (monarch.stress || 0) - Math.round(eff.score * 0.65 * s));
          summary =
            fed > 0
              ? `Observed seasonal rites (+${pietyGain} piety, steadied ${fed} town ${fed === 1 ? 'granary' : 'granaries'}).`
              : `Observed seasonal harvest rites (+${pietyGain} piety, calmed court nerves).`;
        } else {
          for (const schemer of living) {
            if (!schemer.activeScheme) continue;
            const target = livingById.get(schemer.activeScheme.targetId);
            if (target?.realmId === realm.id && schemer.id !== holder.id) {
              schemer.activeScheme.progress = Math.max(
                0,
                schemer.activeScheme.progress - Math.round(eff.score * 0.55 * s)
              );
            }
          }
          monarch.piety = (monarch.piety || 0) + Math.max(2, Math.round(eff.score * 1.2 * s));
          summary = `Guided royal counsel through auguries and court vigilance.`;
        }
        break;
      }
    }

    if (summary && (emitMajorEvents || !(realm.councilLog || []).some((e) => e.office === seat.office))) {
      appendCouncilLog(realm, {
        year,
        office: seat.office,
        localizedTitle: seat.localizedTitle,
        councillorId: holder.id,
        councillorName: holder.name,
        taskLabel,
        summary,
        domain: seat.def.domain,
      });
    }
  }
}

/**
 * Lightweight quarterly council agency step called from AI autonomy / live strategy ticks
 * so councilors visibly act on the world during real-time play (not only on year rollover).
 */
export function stepQuarterlyCouncilAgency(
  realm: Realm,
  world: WorldState,
  monthsDelta = 3,
  prng?: PRNG
): void {
  const monarch = world.characters.find((c) => c.id === realm.rulerId && c.isAlive !== false);
  if (!monarch) return;

  const rng =
    prng ||
    new PRNG(`${world.settings.seed}_qtr_cncl_${realm.id}_${world.currentYear}_${world.month || 1}`);
  const living = world.characters.filter((c) => c.isAlive !== false);
  const livingById = new Map<string, Character>();
  const realmCourt: Character[] = [];
  for (const c of living) {
    livingById.set(c.id, c);
    if (c.realmId === realm.id) realmCourt.push(c);
  }
  const realmBurgs = (world.burgs || []).filter((b) => b.stateId === realm.id);
  const activeWarPairs = new Set<string>();
  for (const w of world.activeWars || []) {
    activeWarPairs.add(`${w.attackerRealmId}|${w.defenderRealmId}`);
    activeWarPairs.add(`${w.defenderRealmId}|${w.attackerRealmId}`);
  }

  // Scale quarterly effects to 25% of annual (1/4 year) so live play responds briskly without inflation
  const scale = Math.max(0.12, Math.min(0.35, monthsDelta / 12));
  const emitted: HistoricalEvent[] = [];
  executeCouncilDutiesForRealm(
    realm,
    monarch,
    world,
    world.currentYear,
    rng,
    emitted,
    realmCourt,
    realmBurgs,
    living,
    livingById,
    activeWarPairs,
    scale,
    false
  );
}

/**
 * Runs annual Royal Council actions & Sovereign 6-attribute simulation effects for every realm.
 */
export function runAnnualCouncilAndAttributeEffects(
  world: WorldState,
  year: number,
  prng: PRNG,
  newEvents: HistoricalEvent[]
): void {
  // First ensure every realm has filled vacant core + cultural/religious council seats
  for (const realm of world.realms) {
    ensureAICouncilAppointments(realm, world, prng, false);
  }

  const living = world.characters.filter((c) => c.isAlive !== false);
  const livingById = new Map<string, Character>();
  const courtByRealm = new Map<string, Character[]>();
  for (const c of living) {
    livingById.set(c.id, c);
    if (c.realmId) {
      let arr = courtByRealm.get(c.realmId);
      if (!arr) {
        arr = [];
        courtByRealm.set(c.realmId, arr);
      }
      arr.push(c);
    }
  }

  const burgsByRealm = new Map<string, typeof world.burgs>();
  for (const b of world.burgs || []) {
    if (!b.stateId) continue;
    let arr = burgsByRealm.get(b.stateId);
    if (!arr) {
      arr = [];
      burgsByRealm.set(b.stateId, arr);
    }
    arr.push(b);
  }

  // Build active-war lookup set for O(1) hostile check
  const activeWarPairs = new Set<string>();
  for (const w of world.activeWars || []) {
    activeWarPairs.add(`${w.attackerRealmId}|${w.defenderRealmId}`);
    activeWarPairs.add(`${w.defenderRealmId}|${w.attackerRealmId}`);
  }

  for (const realm of world.realms) {
    if (realm.lastCouncilYear === year) continue;
    realm.lastCouncilYear = year;

    const monarch = realm.rulerId ? livingById.get(realm.rulerId) : undefined;
    if (!monarch) continue;

    const realmBurgs = burgsByRealm.get(realm.id) || [];

    // A. Sovereign 6-Attribute Direct Simulation Effects (reduced if imprisoned)
    const imprisonedScale = monarch.isImprisoned ? 0.35 : 1.0;
    const dip = monarch.baseDiplomacy ?? 10;
    const mar = monarch.baseMartial ?? 10;
    const ste = monarch.baseStewardship ?? 10;
    const intr = monarch.baseIntrigue ?? 10;
    const lrn = monarch.baseLearning ?? 10;
    const prw = monarch.baseProwess ?? 8;

    const crownTaxYield = Math.max(2, Math.round(ste * 1.4 * imprisonedScale));
    const prestigeGain = Math.max(
      2,
      Math.round((dip * 1.4 + prw * 0.4) * imprisonedScale)
    );
    monarch.prestige = (monarch.prestige || 0) + prestigeGain;
    monarch.piety =
      (monarch.piety || 0) + Math.max(1, Math.round(lrn * 1.1 * imprisonedScale));

    if (realm.treasury !== undefined) {
      const prevTreasury = realm.treasury;
      const civilShare = Math.round(crownTaxYield * 0.1 * 10) / 10;
      realm.treasury =
        Math.round((prevTreasury + crownTaxYield - civilShare) * 10) / 10;
      monarch.treasury =
        Math.round(((monarch.treasury || 0) + civilShare) * 10) / 10;
      const actualDelta = Math.round((realm.treasury - prevTreasury) * 10) / 10;
      if (actualDelta > 0) {
        recordRealmBudgetExtra(realm, world, 'domainTax', actualDelta);
      }
    } else {
      monarch.treasury =
        Math.round(((monarch.treasury || 0) + crownTaxYield) * 10) / 10;
    }

    if (!monarch.isImprisoned) {
      if (mar >= 13) {
        const pacify = mar >= 18 ? 2 : 1;
        for (const b of realmBurgs) {
          if ((b.unrest || 0) > 5) {
            b.unrest = Math.max(0, Math.round((b.unrest || 0) - pacify));
          }
        }
      }
      if (intr >= 14) {
        monarch.dread = Math.min(100, (monarch.dread || 0) + (intr >= 18 ? 2 : 1));
      }
    }

    // B. Royal Council Active Role Effects (all 5 core + cultural & religious specialist seats)
    const realmCourt = courtByRealm.get(realm.id) || [];
    executeCouncilDutiesForRealm(
      realm,
      monarch,
      world,
      year,
      prng,
      newEvents,
      realmCourt,
      realmBurgs,
      living,
      livingById,
      activeWarPairs,
      1.0,
      true
    );
  }
}

// ============================================================================
// 3. CHILDHOOD GROWTH, EVOLUTION, LEARNING, AGE-21 TRAIT LOCK,
//    FOSTERAGE & APPRENTICESHIP ENGINE
// ============================================================================

const CHILDHOOD_EVOLVING_TRAITS: Record<
  'diplomacy' | 'martial' | 'stewardship' | 'intrigue' | 'learning',
  string[]
> = {
  diplomacy: ['Gregarious', 'Compassionate', 'Honest', 'Forgiving', 'Calm'],
  martial: ['Brave', 'Wrathful', 'Stubborn', 'Diligent', 'Ambitious'],
  stewardship: ['Diligent', 'Temperate', 'Just', 'Patient', 'Greedy'],
  intrigue: ['Deceitful', 'Paranoid', 'Ambitious', 'Cynical', 'Callous'],
  learning: ['Patient', 'Calm', 'Humble', 'Zealous', 'Cynical'],
};

const EDUCATION_TIERS: Record<
  'diplomacy' | 'martial' | 'stewardship' | 'intrigue' | 'learning',
  [string, string, string, string]
> = {
  diplomacy: [
    'Naive Appeaser',
    'Underhanded Rogue',
    'Charismatic Negotiator',
    'Grey Eminence',
  ],
  martial: [
    'Misguided Warrior',
    'Tough Soldier',
    'Skilled Tactician',
    'Brilliant Strategist',
  ],
  stewardship: [
    'Indulgent Wastrel',
    'Thrifty Clerk',
    'Fortune Builder',
    'Midas Touched',
  ],
  intrigue: [
    'Amateurish Plotter',
    'Flamboyant Trickster',
    'Intricate Webweaver',
    'Elusive Shadow',
  ],
  learning: [
    'Conscientious Scribe',
    'Insightful Thinker',
    'Astute Intellectual',
    'Mastermind Philosopher',
  ],
};

const APPRENTICESHIP_DOMAIN_MAP: Record<
  NonNullable<Character['apprenticeshipType']>,
  {
    focus: 'diplomacy' | 'martial' | 'stewardship' | 'intrigue' | 'learning';
    earnedTrait: string;
  }
> = {
  'Squire & Knighthood': { focus: 'martial', earnedTrait: 'Flexible Leader' },
  'Stewardship Guild': { focus: 'stewardship', earnedTrait: 'Architect' },
  'Chancery Clerk': { focus: 'diplomacy', earnedTrait: 'Diplomat' },
  'Scholastic Abbey': { focus: 'learning', earnedTrait: 'Scholar' },
  Shadowcraft: { focus: 'intrigue', earnedTrait: 'Schemer' },
};

export function assignFosterage(
  child: Character,
  guardian: Character,
  world: WorldState
): { success: boolean; summary: string } {
  if (child.age >= 21 || child.traitsLockedAt21) {
    return {
      success: false,
      summary: `${child.name} has already come of age (21+) and cannot be fostered.`,
    };
  }
  if (guardian.age < 21 || guardian.isAlive === false || guardian.isImprisoned) {
    return {
      success: false,
      summary: 'Foster guardian must be a free, living adult (age 21+).',
    };
  }
  child.guardianId = guardian.id;
  child.fosterRealmId = guardian.realmId;

  if (!guardian.opinions) guardian.opinions = {};
  if (!child.opinions) child.opinions = {};
  guardian.opinions[child.id] = Math.min(
    100,
    (guardian.opinions[child.id] ?? 0) + 20
  );
  child.opinions[guardian.id] = Math.min(
    100,
    (child.opinions[guardian.id] ?? 0) + 25
  );

  const parent = world.characters.find(
    (c) =>
      (c.id === child.knownFatherId || c.id === child.motherId) &&
      c.isAlive !== false
  );
  if (parent && parent.id !== guardian.id) {
    if (!parent.opinions) parent.opinions = {};
    parent.opinions[guardian.id] = Math.min(
      100,
      (parent.opinions[guardian.id] ?? 0) + 15
    );
    guardian.opinions[parent.id] = Math.min(
      100,
      (guardian.opinions[parent.id] ?? 0) + 15
    );
  }

  if (!world.history) world.history = [];
  pushHistoricalEvent(world, {
    id: makeUniqueId(`hist_foster_${child.id}_${world.currentYear}`),
    year: world.currentYear,
    title: `Fosterage Arranged: ${child.name}`,
    category: 'Dynastic Drama',
    description: `${child.name} (age ${child.age}) was placed in fosterage under the tutelage of ${guardian.name} (Learning ${guardian.baseLearning}).`,
    primaryActorId: child.id,
    secondaryActorId: guardian.id,
    realmId: child.realmId,
  });

  return {
    success: true,
    summary: `${child.name} is now fostered under ${guardian.name} (Learning ${guardian.baseLearning}).`,
  };
}

export function assignApprenticeship(
  youth: Character,
  apprenticeshipType: NonNullable<Character['apprenticeshipType']>,
  master: Character | undefined,
  world: WorldState
): { success: boolean; summary: string } {
  if (youth.age < 10 || youth.age >= 21 || youth.traitsLockedAt21) {
    return {
      success: false,
      summary: 'Apprenticeships are open to ungraduated youths aged 10 to 20.',
    };
  }
  youth.apprenticeshipType = apprenticeshipType;
  youth.childhoodFocus = APPRENTICESHIP_DOMAIN_MAP[apprenticeshipType].focus;
  if (master && master.age >= 21 && master.isAlive !== false && !master.isImprisoned) {
    youth.apprenticeshipMasterId = master.id;
    youth.guardianId = youth.guardianId || master.id;
  }

  if (!world.history) world.history = [];
  pushHistoricalEvent(world, {
    id: makeUniqueId(`hist_appr_${youth.id}_${world.currentYear}`),
    year: world.currentYear,
    title: `Apprenticeship Begun: ${youth.name}`,
    category: 'Dynastic Drama',
    description: `${youth.name} (age ${youth.age}) entered a ${apprenticeshipType} apprenticeship${master && master.age >= 21 ? ` under ${master.name}` : ''}.`,
    primaryActorId: youth.id,
    secondaryActorId: master && master.age >= 21 ? master.id : undefined,
    realmId: youth.realmId,
  });

  return {
    success: true,
    summary: `${youth.name} began ${apprenticeshipType} apprenticeship${master && master.age >= 21 ? ` with ${master.name}` : ''}.`,
  };
}

/**
 * Runs annual natural child growth, attribute learning, evolving traits (ages 6-20),
 * and permanent trait locking + education graduation at age 21.
 */
export function runAnnualChildhoodGrowth(
  world: WorldState,
  year: number,
  prng: PRNG,
  newEvents: HistoricalEvent[]
): void {
  const living = world.characters.filter((c) => c.isAlive !== false);
  const livingById = new Map<string, Character>();
  const chaplainByRealm = new Map<string, Character>();
  const realmById = new Map<string, Realm>();

  for (const r of world.realms || []) {
    realmById.set(r.id, r);
  }
  for (const c of living) {
    livingById.set(c.id, c);
    if (c.role === 'Court Chaplain' && !c.isImprisoned && c.realmId) {
      const existing = chaplainByRealm.get(c.realmId);
      if (!existing || (c.baseLearning ?? 8) > (existing.baseLearning ?? 8)) {
        chaplainByRealm.set(c.realmId, c);
      }
    }
  }

  const alreadyCameOfAgeIds = new Set<string>();
  for (const h of world.history || []) {
    if (typeof h?.id === 'string' && h.id.startsWith('hist_coming_of_age_') && h.primaryActorId) {
      alreadyCameOfAgeIds.add(h.primaryActorId);
    }
  }
  const ledgerEntries = Array.isArray(world.canonicalLedger) ? world.canonicalLedger : [];
  for (const le of ledgerEntries) {
    if (typeof le?.id === 'string' && le.id.startsWith('hist_coming_of_age_') && le.primaryActorId) {
      alreadyCameOfAgeIds.add(le.primaryActorId);
    }
  }

  for (const ch of living) {
    // Clear stale "Child" role/title once a character reaches 16
    if ((ch.age ?? 0) >= 16) {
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
          ch.title = ch.houseName ? `Scion of House ${ch.houseName}` : 'Courtier';
        } else if (/^Child\s+/i.test(trimmedTitle)) {
          ch.title = trimmedTitle.replace(/^Child\s+/i, '');
        }
      }
    }

    // Already graduated characters (or anyone previously logged as coming of age) skip growth and never re-graduate
    if (ch.traitsLockedAt21 || ch.comingOfAgeCompleted || alreadyCameOfAgeIds.has(ch.id)) {
      ch.traitsLockedAt21 = true;
      ch.comingOfAgeCompleted = true;
      continue;
    }

    // Starting or newly spawned adults past age 21 are silently locked so they never emit delayed Coming of Age events
    if ((ch.age ?? 0) > 21) {
      ch.traitsLockedAt21 = true;
      ch.comingOfAgeCompleted = true;
      continue;
    }

    // Ensure youths under 16 do not prematurely hold unlocked combat commander traits
    if (
      ch.age < 16 &&
      ch.commanderTraits &&
      ch.commanderTraits.length > 0 &&
      !(ch.battlesFought && ch.battlesFought > 0)
    ) {
      ch.commanderTraits = [];
    }

    // Assign a default childhood focus by age 6 if none chosen
    if (ch.age >= 6 && !ch.childhoodFocus) {
      ch.childhoodFocus = prng.pick([
        'diplomacy',
        'martial',
        'stewardship',
        'intrigue',
        'learning',
      ]);
    }

    if (ch.age < 6) continue;

    // Resolve Guardian / Foster Mentor / Master
    const mentor =
      (ch.apprenticeshipMasterId ? livingById.get(ch.apprenticeshipMasterId) : undefined) ||
      (ch.guardianId ? livingById.get(ch.guardianId) : undefined) ||
      (ch.knownFatherId ? livingById.get(ch.knownFatherId) : undefined) ||
      (ch.motherId ? livingById.get(ch.motherId) : undefined);

    const realmId = ch.fosterRealmId || ch.realmId;
    const realm = realmId ? realmById.get(realmId) : undefined;
    const chaplain = realm ? chaplainByRealm.get(realm.id) : undefined;
    const academyBonus =
      realm?.councilTasks?.['Court Chaplain'] === 'tutor_youths' && chaplain
        ? Math.max(1, Math.floor((chaplain.baseLearning ?? 10) / 8))
        : 0;

    const mentorLearning = mentor ? mentor.baseLearning ?? 10 : 8;
    const focus = ch.childhoodFocus || 'stewardship';

    if (ch.age < 21) {
      ensureCharacterPassions(ch);
      const passionMult = getSkillPassionMultiplier(ch, focus);
      const growthChance = Math.min(
        0.95,
        (0.32 + mentorLearning * 0.022 + academyBonus * 0.08) * passionMult
      );

      // Natural annual attribute growth (ages 6..20), boosted by Skill Passion (1.75x / 2.5x)
      if (prng.next() < growthChance) {
        const gain = passionMult >= 2.4 && prng.next() < 0.35 ? 2 : 1;
        if (focus === 'diplomacy')
          ch.baseDiplomacy = Math.min(24, (ch.baseDiplomacy ?? 6) + gain);
        else if (focus === 'martial') {
          ch.baseMartial = Math.min(24, (ch.baseMartial ?? 6) + gain);
          if (ch.age >= 12 && prng.next() < 0.65)
            ch.baseProwess = Math.min(22, (ch.baseProwess ?? 5) + 1);
        } else if (focus === 'stewardship')
          ch.baseStewardship = Math.min(24, (ch.baseStewardship ?? 6) + gain);
        else if (focus === 'intrigue')
          ch.baseIntrigue = Math.min(24, (ch.baseIntrigue ?? 6) + gain);
        else if (focus === 'learning')
          ch.baseLearning = Math.min(24, (ch.baseLearning ?? 6) + gain);
      }

      if (ch.apprenticeshipType === 'Squire & Knighthood' && prng.next() < 0.35) {
        ch.baseProwess = Math.min(22, (ch.baseProwess ?? 6) + 1);
      }

      // Secondary general maturation
      if (prng.next() < 0.35 + academyBonus * 0.05) {
        const secondary = prng.pick([
          'diplomacy',
          'martial',
          'stewardship',
          'intrigue',
          'learning',
        ] as const);
        if (secondary === 'diplomacy')
          ch.baseDiplomacy = Math.min(20, (ch.baseDiplomacy ?? 6) + 1);
        else if (secondary === 'martial')
          ch.baseMartial = Math.min(20, (ch.baseMartial ?? 6) + 1);
        else if (secondary === 'stewardship')
          ch.baseStewardship = Math.min(20, (ch.baseStewardship ?? 6) + 1);
        else if (secondary === 'intrigue')
          ch.baseIntrigue = Math.min(20, (ch.baseIntrigue ?? 6) + 1);
        else ch.baseLearning = Math.min(20, (ch.baseLearning ?? 6) + 1);
      }

      // Evolving Personality Traits between ages 9 and 20 (max 3 core traits, strictly non-conflicting!)
      if (ch.age >= 9 && !ch.traitsLockedAt21 && prng.next() < 0.22) {
        if (!ch.personalityTraits) ch.personalityTraits = [];
        if (!ch.v17Traits) ch.v17Traits = [];
        const pool = CHILDHOOD_EVOLVING_TRAITS[focus];
        const existingSet = new Set(ch.personalityTraits);
        const baseTraitsForAdd = collectAllCharacterTraits(ch);
        const baseTraitsForReplace =
          ch.personalityTraits.length >= 3
            ? collectAllCharacterTraits({
                ...ch,
                personalityTraits: ch.personalityTraits.slice(
                  0,
                  ch.personalityTraits.length - 1
                ),
                v17Traits: (ch.v17Traits || []).filter(
                  (t) =>
                    t !== ch.personalityTraits[ch.personalityTraits.length - 1]
                ),
              })
            : baseTraitsForAdd;

        const mentorTraits = (mentor?.personalityTraits || []).filter(
          (t) => !existingSet.has(t)
        );
        const targetBasis =
          ch.personalityTraits.length < 3 ? baseTraitsForAdd : baseTraitsForReplace;

        let chosenTrait: string | undefined;
        if (mentorTraits.length > 0 && prng.next() < 0.45) {
          const compatibleMentor = mentorTraits.filter((t) =>
            isTraitCompatibleWith(targetBasis, t, ch.gender)
          );
          if (compatibleMentor.length > 0) {
            chosenTrait = prng.pick(compatibleMentor);
          }
        }
        if (!chosenTrait) {
          const compatiblePool = pool.filter(
            (t) => !existingSet.has(t) && isTraitCompatibleWith(targetBasis, t, ch.gender)
          );
          if (compatiblePool.length > 0) {
            chosenTrait = prng.pick(compatiblePool);
          }
        }

        if (chosenTrait) {
          if (ch.personalityTraits.length < 3) {
            grantCharacterTrait(ch, chosenTrait, 'personalityTraits');
          } else {
            const replaced =
              ch.personalityTraits[ch.personalityTraits.length - 1];
            ch.personalityTraits[ch.personalityTraits.length - 1] = chosenTrait;
            ch.v17Traits = ch.v17Traits.filter((t) => t !== replaced);
            syncCharacterTraits(ch);
          }
        }
      }
    }

    // COMING OF AGE AT 21 (strictly once per character):
    // Dice-rolled education graduation, apprenticeship mastery check & permanent trait lock!
    if (ch.age === 21 && !ch.traitsLockedAt21 && !ch.comingOfAgeCompleted) {
      ch.traitsLockedAt21 = true;
      ch.comingOfAgeCompleted = true;
      alreadyCameOfAgeIds.add(ch.id);
      const focusStat = getAttrValue(ch, focus);
      const passionMult = getSkillPassionMultiplier(ch, focus);
      const passionBonus = passionMult >= 2.4 ? 2 : passionMult >= 1.7 ? 1 : 0;
      const mentorMod = mentor ? Math.floor((mentorLearning - 8) / 3) : -1;
      const apprenticeMatch =
        ch.apprenticeshipType && APPRENTICESHIP_DOMAIN_MAP[ch.apprenticeshipType]?.focus === focus ? 1 : 0;
      const eduMod =
        statToDiceModifier(focusStat) + mentorMod + academyBonus + passionBonus + apprenticeMatch;
      const isIllOrStressed =
        (ch.stress ?? 0) >= 160 ||
        (ch.physicalHealthTraits || []).some((t) => /infirm|sickly|ill|plague|wounded/i.test(t));
      const eduRollMode =
        mentorLearning >= 16 && passionBonus >= 1 && !isIllOrStressed
          ? 'advantage'
          : isIllOrStressed && !mentor
          ? 'disadvantage'
          : 'normal';
      const eduRng = createDiceRng(`coming_of_age:${ch.id}:${year}:${focus}`);
      const eduRoll = rollDiceCheck({
        modifier: eduMod,
        statName: focus.charAt(0).toUpperCase() + focus.slice(1),
        dc: 12,
        rng: eduRng,
        rollMode: eduRollMode,
      });

      const margin = eduRoll.total - eduRoll.dc;
      const tierIdx =
        eduRoll.tier === 'critical_success'
          ? 3
          : eduRoll.tier === 'success'
          ? margin >= 4
            ? 3
            : 2
          : eduRoll.tier === 'partial'
          ? 1
          : 0;

      if (eduRoll.tier === 'critical_success') {
        if (focus === 'diplomacy') ch.baseDiplomacy = Math.min(25, (ch.baseDiplomacy ?? 8) + 1);
        else if (focus === 'martial') ch.baseMartial = Math.min(25, (ch.baseMartial ?? 8) + 1);
        else if (focus === 'stewardship') ch.baseStewardship = Math.min(25, (ch.baseStewardship ?? 8) + 1);
        else if (focus === 'intrigue') ch.baseIntrigue = Math.min(25, (ch.baseIntrigue ?? 8) + 1);
        else ch.baseLearning = Math.min(25, (ch.baseLearning ?? 8) + 1);
      } else if (eduRoll.tier === 'critical_failure') {
        ch.stress = Math.min(300, (ch.stress ?? 0) + 18);
      }

      const allWithoutEdu = collectAllCharacterTraits({
        ...ch,
        educationTrait: undefined,
      });
      let pickedEduIdx = tierIdx;
      while (
        pickedEduIdx > 0 &&
        !isTraitCompatibleWith(
          allWithoutEdu,
          EDUCATION_TIERS[focus][pickedEduIdx],
          ch.gender
        )
      ) {
        pickedEduIdx--;
      }
      const graduatedEdu = EDUCATION_TIERS[focus][pickedEduIdx];
      const oldEdu = ch.educationTrait;
      ch.educationTrait = graduatedEdu;
      if (!ch.v17Traits) ch.v17Traits = [];
      if (oldEdu && oldEdu !== graduatedEdu) {
        ch.v17Traits = ch.v17Traits.filter((t) => t !== oldEdu);
      }
      if (!ch.v17Traits.includes(graduatedEdu)) ch.v17Traits.push(graduatedEdu);
      syncCharacterTraits(ch);

      let apprenticeNote = '';
      if (ch.apprenticeshipType) {
        const spec = APPRENTICESHIP_DOMAIN_MAP[ch.apprenticeshipType];
        if (spec) {
          const appStat = getAttrValue(ch, spec.focus);
          const appRoll = rollDiceCheck({
            modifier: statToDiceModifier(appStat) + mentorMod + (ch.apprenticeshipMasterId ? 1 : 0),
            statName: ch.apprenticeshipType,
            dc: 13,
            rng: createDiceRng(`apprentice_mastery:${ch.id}:${year}:${ch.apprenticeshipType}`),
          });
          const earnedMastery =
            appRoll.tier === 'critical_success' ||
            appRoll.tier === 'success' ||
            appRoll.tier === 'partial';
          if (earnedMastery) {
            const isKnight = ch.apprenticeshipType === 'Squire & Knighthood';
            const res = grantCharacterTrait(
              ch,
              spec.earnedTrait,
              isKnight ? 'commanderTraits' : 'lifestyleTraits'
            );
            if (isKnight) {
              const pBonus = appRoll.tier === 'critical_success' ? 3 : appRoll.tier === 'success' ? 2 : 1;
              ch.baseProwess = Math.min(24, (ch.baseProwess ?? 8) + pBonus);
            }
            if (res.added) {
              apprenticeNote = ` ${
                appRoll.tier === 'partial' ? 'Narrowly completed' : 'Completed'
              } ${ch.apprenticeshipType} and earned [${spec.earnedTrait}], finishing ${formatDiceOutcomeNarrative(appRoll.tier)}.`;
            }
          } else {
            apprenticeNote = ` Concluded ${ch.apprenticeshipType} short of full mastery, ${formatDiceOutcomeNarrative(appRoll.tier)}.`;
          }
        }
      }

      if (
        shouldReportScopedEvent(world, {
          realmId: ch.realmId,
          primaryActorId: ch.id,
          secondaryActorId: mentor?.id,
          charById: livingById,
        })
      ) {
        newEvents.push({
          id: `hist_coming_of_age_${ch.id}_${year}`,
          year,
          title: `Coming of Age: ${ch.name}`,
          category: 'Dynastic Drama',
          description: `${ch.name} came of age at 21, locking lifelong traits and graduating as a ${graduatedEdu}${mentor ? ` under ${mentor.name}'s mentorship` : ''}, ${formatDiceOutcomeNarrative(eduRoll.tier)}.${apprenticeNote}`,
          primaryActorId: ch.id,
          secondaryActorId: mentor?.id,
          realmId: ch.realmId,
          meta: {
            rollTier: eduRoll.tier,
            rollOutcomeLabel: eduRoll.tierLabel,
            educationTrait: graduatedEdu,
          },
        });
      }
    }
  }
}