import type {
  Burg,
  Character,
  Culture,
  HistoricalEvent,
  LoreCategory,
  LoreEntity,
  Realm,
  Religion,
  SagaStory,
  WarChronicleData,
  WorldState,
} from '../types/world';
import type {
  CompendiumBacklink,
  CompendiumBookConfig,
  CompendiumChapter,
  CompendiumPlate,
  CompendiumVoice,
  CompendiumVolumeDef,
  CompendiumVolumeId,
  CompiledCompendiumBook,
  HistoricalEraCluster,
} from '../types/compendium';
import type { CommodityMarket, CommodityType } from '../types/economy';
import { V17_TRAIT_DB } from './v17TraitDB';
import { getSettlementBlueprint } from './settlementDevelopmentEngine';
import { alignTitleToGender, formatCharacterDisplayName } from './personalityEngine';
import {
  COUNCIL_OFFICE_DEFS,
  getCouncilTaskLabel,
  getRealmCouncilConfiguration,
} from './childhoodAndCouncilEngine';
import { synthesizePostGenesisSagasForCompendium } from './storyGenerator';
import { getChronicleFromLedger } from './canonicalLedgerEngine';
import {
  formatCharacterWithHouseSafe,
  formatHouseLabel,
  formatTraitDisplayName,
  sanitizeChronicleText,
  sanitizeHouseName,
} from './namingEngine';
import {
  buildEpochOpeningProse,
  composeBurgNarrativeProse,
  composeCharacterBiographyProse,
  composeRealmNarrativeProse,
  joinOxford,
} from './compendiumProseEngine';
import {
  MASTERY_BY_ID,
  evaluateRealmCouncilPolitics,
} from './lifestyleEngine';
import { TECH_BY_ID } from './techEngine';
import { isNonNoblePlaceholderHouse } from './houseEngine';

function plural(n: number, singular: string, pluralForm?: string): string {
  const p = pluralForm || `${singular}s`;
  return `${n} ${n === 1 ? singular : p}`;
}

function indefiniteArticle(phrase: string): 'a' | 'an' {
  const clean = (phrase || '').replace(/^[^a-zA-Z]+/, '');
  if (!clean) return 'a';
  if (/^(honest|honor|hour|heir|heiress)/i.test(clean)) return 'an';
  if (/^(uni|use|user|euro|one|once)/i.test(clean)) return 'a';
  return /^[aeiou]/i.test(clean) ? 'an' : 'a';
}

const COUNCIL_TASK_LABEL_MAP: Record<string, string> = (() => {
  const map: Record<string, string> = {};
  for (const def of Object.values(COUNCIL_OFFICE_DEFS)) {
    for (const t of def.tasks) {
      map[t.id] = t.label;
    }
  }
  return map;
})();

function formatCouncilTaskLabel(taskId: string | undefined): string {
  if (!taskId) return '';
  const trimmed = taskId.trim();
  if (!trimmed) return '';
  if (COUNCIL_TASK_LABEL_MAP[trimmed]) return COUNCIL_TASK_LABEL_MAP[trimmed];
  return trimmed
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function formatEnumPhrase(raw: string | undefined): string {
  if (!raw) return '';
  return raw
    .trim()
    .replace(/_/g, ' ')
    .replace(/\s{2,}/g, ' ');
}

function formatSecretText(raw: string | undefined): string {
  if (!raw) return '';
  const cleaned = raw
    .replace(/^\[Cold Case:([^\]]+)\]\s*/i, (_m, id) => {
      const nice = formatEnumPhrase(id);
      return raw.toLowerCase().includes('unsolved') ? '' : `Unsolved ${nice}: `;
    })
    .replace(/\[Cold Case:([^\]]+)\]/gi, (_m, id) => `unsolved ${formatEnumPhrase(id)}`)
    .replace(/\b(indentured_service|bonded_labor|customs_fraud|illegal_enclosures|tax_evasion|grain_hoarding|coin_clipping|court_embezzlement|high_treason|heretical_doctrine)\b/gi, (m) =>
      formatEnumPhrase(m)
    )
    .replace(/\s{2,}/g, ' ')
    .trim();
  return cleaned;
}

function extractShortEthosLabel(ethos: string | undefined): string {
  if (!ethos) return 'Steadfast';
  const beforeDash = ethos.split(/\s*[—–]\s*|\s+-\s+/)[0].trim();
  return beforeDash.replace(/[.]+$/, '').trim() || 'Steadfast';
}

function formatInlineMaterialPhrase(raw: string | undefined, fallback: string): string {
  const base = (raw || fallback || 'native stone and timber').trim().replace(/[.!?;:,\s]+$/, '');
  if (!base) return fallback;
  // Lowercase leading common descriptive words when stitched mid-sentence ("Built from exposed oak...")
  const firstWord = base.split(/\s+/)[0] || '';
  const keepCap = /^(Roman|Byzantine|Gothic|Nordic|Imperial|Dwarven|Elven|Moorish|Ashlar-And)/i.test(firstWord);
  if (!keepCap && /^[A-Z][a-z]/.test(base)) {
    return base.charAt(0).toLowerCase() + base.slice(1);
  }
  return base;
}

function safeHouseHeading(rawHouseName: string | undefined): string {
  const clean = sanitizeHouseName(rawHouseName);
  if (!clean) return 'Unknown House';
  return formatHouseLabel(clean);
}

function hashEpochSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const ERA_MODIFIERS = [
  'Gilded', 'Severed', 'Storm-Wracked', 'Restless', 'Radiant', 'Oathbound',
  'Sovereign', 'Waning', 'Brazen', 'Crimson', 'Verdant', 'Tempestuous',
  'Silvered', 'Iron-Crowned', 'Shifting', 'Unruly', 'Hallowed', 'Vigilant',
] as const;

const ERA_NOUNS = [
  'Crowns', 'Charters', 'Frontiers', 'Thrones', 'Seas', 'Banners',
  'Covenants', 'Looms', 'Harbors', 'Marches', 'Councils', 'Vassals',
  'Scepters', 'Compacts', 'Guilds', 'Citadels',
] as const;

const ERA_SINGLE_TITLES = [
  'Dawn', 'Ascendancy', 'Confluence', 'Transition', 'Vigil', 'Reckoning',
  'Partition', 'Renascence', 'Tumult', 'Concord', 'Expansion', 'Rivalry',
] as const;

export function generateProceduralInitialEraName(seed: string): string {
  const h = hashEpochSeed(`${seed || 'world'}_initial_epoch`);
  const mod = ERA_MODIFIERS[h % ERA_MODIFIERS.length];
  const noun = ERA_NOUNS[(h >>> 7) % ERA_NOUNS.length];
  const single = ERA_SINGLE_TITLES[(h >>> 13) % ERA_SINGLE_TITLES.length];
  const mode = (h >>> 19) % 4;
  if (mode === 0) return `The Era of ${mod} ${noun}`;
  if (mode === 1) return `The Age of ${mod} ${noun}`;
  if (mode === 2) return `The ${mod} ${single}`;
  return `Years of the ${mod} ${single}`;
}

function synthesizeProceduralEpochSubtitle(params: {
  seed: string;
  idx: number;
  startYear: number;
  warsCount: number;
  battlesCount: number;
  casualties: number;
  intriguesCount: number;
  coronationsCount: number;
  deathsCount: number;
  hasEconomicCrisis: boolean;
  dominantRealmName?: string;
  used: Set<string>;
}): { subtitle: string; triggerReason: string } {
  const {
    seed,
    idx,
    startYear,
    warsCount,
    battlesCount,
    casualties,
    intriguesCount,
    coronationsCount,
    deathsCount,
    hasEconomicCrisis,
    dominantRealmName,
    used,
  } = params;
  const h = hashEpochSeed(`${seed}_${idx}_${startYear}_${warsCount}_${intriguesCount}_${coronationsCount}`);
  const pickAt = <T,>(arr: readonly T[], salt: number): T => arr[(h + salt * 2654435761) % arr.length];

  let candidates: string[] = [];
  let triggerReason = 'Regional Diplomacy & Consolidation';

  if (warsCount >= 2 && hasEconomicCrisis) {
    triggerReason = 'Protracted Warfare & Fiscal Strain';
    candidates = [
      `The Age of ${pickAt(['Depleted Coffers', 'Strained Vaults', 'Taxed Banners', 'Famine & Steel'], 1)}`,
      `The ${pickAt(['Bitter', 'Costly', 'Austere', 'Exhausting'], 2)} ${pickAt(['Reckoning', 'Campaigns', 'Contests', 'Winters'], 3)}`,
      `The Years of ${pickAt(['Debt & Siege', 'Empty Granaries', 'Heavy Scutage'], 4)}`,
    ];
  } else if (warsCount >= 2 || battlesCount >= 5 || casualties >= 2000) {
    triggerReason = `${warsCount || battlesCount} Major Campaigns`;
    candidates = [
      `The ${pickAt(['Broken', 'Clashing', 'Riven', 'Contested', 'Marching'], 5)} ${pickAt(['Banners', 'Frontiers', 'Marches', 'Vanguards'], 6)}`,
      `The ${pickAt(['Long', 'Fierce', 'Restless', 'Unquiet'], 7)} ${pickAt(['Contention', 'Crucible', 'Ascendancy', 'Strife'], 8)}`,
      dominantRealmName ? `The Campaigns of ${dominantRealmName}` : `The Years of Drawn Steel`,
    ];
  } else if (intriguesCount >= 3) {
    triggerReason = 'Courtly Intrigue & Succession Plots';
    candidates = [
      `The Era of ${pickAt(['Whispered Seals', 'Locked Councils', 'Veiled Daggers', 'Ciphered Writs'], 9)}`,
      `The ${pickAt(['Shadowed', 'Quiet', 'Gilded', 'Suspicious'], 10)} ${pickAt(['Courts', 'Intrigues', 'Conspiracies'], 11)}`,
      `The Years of ${pickAt(['Secret Hooks', 'Stolen Signets', 'Furtive Pacts'], 12)}`,
    ];
  } else if (coronationsCount >= 2) {
    triggerReason = `${coronationsCount} Royal Investitures`;
    candidates = [
      `The ${pickAt(['New', 'Crowned', 'Ascending', 'Invested'], 13)} ${pickAt(['Sovereigns', 'Dynasties', 'Houses', 'Patrimonies'], 14)}`,
      `The Era of ${pickAt(['Renewed Oaths', 'Rising Heirs', 'Succession Charters'], 15)}`,
    ];
  } else if (deathsCount >= 2) {
    triggerReason = 'Generational Succession';
    candidates = [
      `The ${pickAt(['Fading', 'Departing', 'Elder', 'Closing'], 16)} ${pickAt(['Vanguard', 'Generation', 'Lineage', 'Watch'], 17)}`,
      `The Passing of the ${pickAt(['Old Houses', 'Elder Lords', 'Founding Peers'], 18)}`,
    ];
  } else {
    candidates = [
      `The ${pickAt(ERA_MODIFIERS, 19)} ${pickAt(ERA_SINGLE_TITLES, 20)}`,
      `The Years of ${pickAt(ERA_MODIFIERS, 21)} ${pickAt(ERA_NOUNS, 22)}`,
      `The Era of ${pickAt(ERA_NOUNS, 23)}`,
    ];
  }

  for (let pass = 0; pass < 6; pass++) {
    const base =
      pass < candidates.length
        ? candidates[pass]
        : `The ${pickAt(ERA_MODIFIERS, 30 + pass)} ${pickAt(ERA_NOUNS, 40 + pass)}`;
    if (!used.has(base)) {
      return { subtitle: base, triggerReason };
    }
  }
  return { subtitle: `${candidates[0]} (${startYear} AC)`, triggerReason };
}
import { compileFictionChapters } from '../fiction/fictionCompiler';
import {
  buildExpandedSummaryChronicleChapters,
  isRoyalCoronationEvent,
} from './summaryChronicleEngine';
export { isRoyalCoronationEvent };
import { ReligionEngine } from './religion/religionEngine';
import { CultureEngine } from './culture/cultureEngine';
import { getAllHouseProfiles, type HouseProfile } from './houseEngine';

export function getHouseChapterId(houseName: string): string {
  const clean = sanitizeHouseName(houseName) || houseName.trim();
  const slug = clean
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `lore_house_${slug || 'dynasty'}`;
}

export const COMPENDIUM_VOLUMES: CompendiumVolumeDef[] = [
  {
    id: 'genesis',
    roman: 'I',
    title: 'Genesis & Geography',
    subtitle: 'Continents, Great Rivers, Climate Belts, Cultures & Creeds',
  },
  {
    id: 'realms',
    roman: 'II',
    title: 'Realms & Crowns',
    subtitle: 'Sovereign Thrones, Chartered Buffer States & Courtly Orders',
  },
  {
    id: 'houses',
    roman: 'III',
    title: 'Great Houses & Personae',
    subtitle: 'Lineages, Coats of Arms, Sovereign Rulers & Courtly Scions',
  },
  {
    id: 'settlements',
    roman: 'IV',
    title: 'Cities & Guilds',
    subtitle: 'Citadels, Market Hubs, Guild Bottlenecks & Urban Plans',
  },
  {
    id: 'eras',
    roman: 'V',
    title: 'Historical Eras & Campaigns',
    subtitle: 'Clustered Epochs, Great Campaigns & Sovereign Successions',
  },
  {
    id: 'tales',
    roman: 'VI',
    title: 'Tales & Legends',
    subtitle: 'Inscribed High Sagas, Folklore & Canonical Manuscripts',
  },
  {
    id: 'fiction',
    roman: 'VII',
    title: 'The Dramatized Annals',
    subtitle: 'Character-Driven Multi-Chapter Novel Compiled from Simulation Drama',
  },
  {
    id: 'summary_chronicle',
    roman: 'VIII',
    title: 'Master Summary Chronicle',
    subtitle: 'Expanded 20-Folio Synthesis of Wars, Battles, Ledgers, Houses & Statecraft',
  },
];

export const COMPENDIUM_VOICE_META: Record<
  CompendiumVoice,
  { label: string; shortLabel: string; description: string }
> = {
  royal_chronicler: {
    label: 'Royal Chronicler',
    shortLabel: 'Royal Chronicler',
    description: 'Courtly panegyric honoring crowns, monuments, victories, and anointed lineages.',
  },
  spymaster_dossier: {
    label: "Spymaster's Dossier",
    shortLabel: 'Spymaster',
    description: 'Unvarnished intelligence exposing blackmail hooks, grudges, bastards, and hidden vices.',
  },
  guild_almanac: {
    label: "Guildmaster's Almanac",
    shortLabel: 'Guild Almanac',
    description: 'Mercantile ledger of trade nodes, ironware bottlenecks, coinage purity, and famines.',
  },
  dm_gazetteer: {
    label: 'TTRPG / DM Gazetteer',
    shortLabel: 'DM Gazetteer',
    description: 'Tabletop campaign guide with tavern rumors, actionable plot hooks, and NPC roleplay cues.',
  },
};

function syncHeaderYearTag(text: string, curYear: number, fallback: string, mode: 'subtitle' | 'author'): string {
  const trimmed = text.trim();
  if (!trimmed) return fallback;
  if (/through\s+Year\s+\d+\s*AC/i.test(trimmed)) {
    return trimmed.replace(/through\s+Year\s+\d+\s*AC/gi, `through Year ${curYear} AC`);
  }
  if (/Year\s+\d+\s*AC/i.test(trimmed)) {
    return trimmed.replace(/Year\s+\d+\s*AC/gi, `Year ${curYear} AC`);
  }
  if (mode === 'subtitle') {
    return `${trimmed} through Year ${curYear} AC`;
  }
  return `${trimmed} · Year ${curYear} AC`;
}

export function getDefaultCompendiumConfig(world: WorldState): CompendiumBookConfig {
  const worldName =
    world.settings?.name?.trim() ||
    world.realms?.[0]?.name.replace(/^(Kingdom of|High Realm of|Archduchy of)\s*/i, '') ||
    'Atlas Imperialis';
  const stored = world.compendiumConfig;
  const activeVoice: CompendiumVoice = stored?.activeVoice || 'royal_chronicler';
  const curYear = world.currentYear || 1042;
  const defaultSub = `An Illuminated Chronicle of Crowns, Cities, Guilds & Lineages through Year ${curYear} AC`;
  const defaultAuthor = `Compiled in the Scriptorium of ${worldName} · Year ${curYear} AC`;
  const syncedSub = stored?.subtitle?.trim()
    ? syncHeaderYearTag(stored.subtitle, curYear, defaultSub, 'subtitle')
    : defaultSub;
  const syncedAuthor = stored?.authorCredit?.trim()
    ? syncHeaderYearTag(stored.authorCredit, curYear, defaultAuthor, 'author')
    : defaultAuthor;

  return {
    bookTitle: stored?.bookTitle?.trim() || `The Imperial Scriptorium of ${worldName}`,
    subtitle: syncedSub,
    authorCredit: syncedAuthor,
    activeVoice,
    playerSafeMode: stored?.playerSafeMode ?? false,
    includeVisualPlates: stored?.includeVisualPlates ?? true,
    includeFictionVolume: stored?.includeFictionVolume ?? false,
    fictionOptions: {
      length: stored?.fictionOptions?.length || 'novella_8',
      focusMode: stored?.fictionOptions?.focusMode || 'auto_highest_drama',
      focusRealmId: stored?.fictionOptions?.focusRealmId,
      proseEngine: stored?.fictionOptions?.proseEngine || 'procedural',
      respectPlayerSafeMode: stored?.fictionOptions?.respectPlayerSafeMode ?? (stored?.playerSafeMode ?? false),
      startYear: stored?.fictionOptions?.startYear,
      endYear: stored?.fictionOptions?.endYear ?? curYear,
    },
    includeSummaryChronicle: stored?.includeSummaryChronicle ?? false,
    summaryChronicleOptions: {
      scope: stored?.summaryChronicleOptions?.scope || 'full_history',
      startYear: stored?.summaryChronicleOptions?.startYear,
      endYear: stored?.summaryChronicleOptions?.endYear ?? curYear,
      focusRealmId: stored?.summaryChronicleOptions?.focusRealmId,
    },
  };
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function toRoman(num: number): string {
  const pairs: Array<[number, string]> = [
    [1000, 'M'],
    [900, 'CM'],
    [500, 'D'],
    [400, 'CD'],
    [100, 'C'],
    [90, 'XC'],
    [50, 'L'],
    [40, 'XL'],
    [10, 'X'],
    [9, 'IX'],
    [5, 'V'],
    [4, 'IV'],
    [1, 'I'],
  ];
  let n = Math.max(1, Math.min(3999, Math.round(num)));
  let out = '';
  for (const [val, sym] of pairs) {
    while (n >= val) {
      out += sym;
      n -= val;
    }
  }
  return out;
}

function categoryToVolume(category: LoreCategory): CompendiumVolumeId {
  switch (category) {
    case 'Kingdoms & Empires':
      return 'realms';
    case 'Dynasties & Dramatis Personae':
      return 'houses';
    case 'Settlements & Citadels':
      return 'settlements';
    case 'Chronicles & Historical Eras':
      return 'eras';
    case 'The High Sagas & Epics':
      return 'tales';
    case 'Cultures & Peoples':
    case 'Religions & Pantheons':
    case 'Geography & Landmarks':
    default:
      return 'genesis';
  }
}

function getAllTraitNames(c: Character): string[] {
  const set = new Set<string>();
  for (const t of c.personalityTraits || []) set.add(t);
  for (const t of c.v17Traits || []) set.add(t);
  for (const t of c.lifestyleTraits || []) set.add(t);
  for (const t of c.commanderTraits || []) set.add(t);
  for (const t of c.congenitalTraits || []) set.add(t);
  if (c.educationTrait) set.add(c.educationTrait);
  if (c.statusTrait) set.add(c.statusTrait);
  return Array.from(set);
}

function getTraitSummaryText(c: Character): string {
  const traits = getAllTraitNames(c).slice(0, 5);
  const described = traits
    .map((t) => formatTraitDisplayName(t))
    .filter(Boolean);
  return described.length > 0 ? described.join(', ') : c.aiArchetype;
}

// ============================================================================
// 1. TRAIT-COLORED IN-UNIVERSE EPIGRAPHS
// ============================================================================

const TRAIT_QUOTES: Record<string, string[]> = {
  Sadistic: [
    'Mercy is merely treason postponed.',
    'Men remember the lash long after they forget the bribe.',
    'Fear keeps the gate barred longer than any garrison.',
    'Pardon an enemy once and you sharpen his dagger for winter.',
    'Cruelty, applied in measure, spares the crown ten rebellions.',
  ],
  Greedy: [
    'Every oath has its weight in silver, provided one brings an honest scale.',
    'Let the poets keep glory; the crown feeds on coin.',
    'A full treasury hires ten armies while pride starves on banners.',
    'Gold speaks fluently across every border tongue.',
    'Collect the toll before the bridge is crossed, never after.',
  ],
  Zealous: [
    'A kingdom built without the altar stands upon shifting river mud.',
    'Steel rusts and parchment rots, yet the Covenant endures through ash.',
    'Doubt is the rust upon a knight’s breastplate.',
    'The temple bell outlives every dynasty that sought to silence it.',
    'Heaven judges the intention before the chronicler weighs the victory.',
  ],
  Brave: [
    'Better to break our lances at dawn than count tolls behind locked gates.',
    'A banner held in storm teaches ten thousand spears how to stand.',
    'Courage buys time that gold can never mint.',
    'No wall ever won a campaign without men willing to step beyond it.',
    'Stand first in the breach, and even waverers become lions.',
  ],
  Scholar: [
    'Empires seldom fall to the sword before they first rot in the ledger and archive.',
    'Ink outlasts bronze when the ink tells the truth of the stone.',
    'He who reads three centuries of treaties rarely fights a needless war.',
    'A map drawn honestly saves ten leagues of blood in the hills.',
    'The fool burns the library; the wise sovereign taxes the ink-makers.',
  ],
  Deceitful: [
    'Speak peace in the great hall while your riders saddle in the courtyard.',
    'A secret kept between two men is safest when only one still breathes.',
    'Let rivals count your smiles while you measure their granaries.',
    'The cleanest victory leaves your neighbor blaming his own brother.',
    'Every treaty is merely a truce wearing velvet gloves.',
  ],
  Ambitious: [
    'Borders were drawn by dead men; the living owe them no obedience.',
    'To stop climbing the stair is to invite the dagger from below.',
    'A petty title is a cradle; a crown is the only chair fit for waking hours.',
    'Maps were meant to be redrawn by those with longer reach.',
    'History forgets the careful steward and crowns the bold usurper.',
  ],
  Just: [
    'Law that bends for a duke’s purse breaks beneath a peasant’s pitchfork.',
    'No citadel stands higher than the crown’s pledged word.',
    'Measure the lord by the same bushel you weigh the cottager.',
    'Justice delayed breeds the very outlaw it meant to deter.',
    'An honest court is worth three border fortresses in time of rebellion.',
  ],
  Paranoid: [
    'Trust the cupbearer least when the feast is loudest.',
    'Every smile at court is a scabbard hiding steel.',
    'Check the latch twice before signing any truce.',
    'Friends cost coin; only suspicion keeps a sovereign alive.',
    'Listen for footsteps behind the tapestry before praising a loyal council.',
  ],
  Wrathful: [
    'Parley with ashes, never with rebels in arms.',
    'An insult answered softly breeds three more before winter.',
    'Burn the watchtower once and the border stays quiet for a decade.',
    'Patience is a virtue for monks; iron settles what parchment delays.',
    'Strike hard enough that no kinsman dares raise the banner again.',
  ],
  Cynical: [
    'Priests bless whichever banner wins the bridge before dusk.',
    'Chronicles are simply treaties written after the witnesses are buried.',
    'Virtue is what victors call the habits that kept them alive.',
    'Men swear eternal fealty until the salt-wages run a week late.',
    'Never confuse solemn ceremony with genuine loyalty.',
  ],
  Compassionate: [
    'Bread in the granary wins more provinces than iron on the border.',
    'A ruler is only as tall as the poorest hearth in his shire.',
    'Spare the harvest today and the realm still feeds you tomorrow.',
    'Plows build empires; torches only turn them into charcoal.',
    'Kindness remembered in hard winters outlasts fear.',
  ],
  Stubborn: [
    'Granite does not apologize to the winter wind.',
    'Let the tide beat itself raw; the seawall remains.',
    'Bend once to an ultimatum and you will kneel forever.',
    'A crooked furrow mended early saves the whole field.',
    'Old stones outlast young councils.',
  ],
  Calm: [
    'Noise wins tavern brawls; silence wins council chambers.',
    'Never gallop toward news you have not verified twice.',
    'A steady hand on the rein saves the horse on mountain scree.',
    'Panic has lost more crowns than enemy cavalry.',
    'Wait out the storm before counting the fallen sails.',
  ],
  Diligent: [
    'Inspect the granary roof before the first autumn rain.',
    'A realm thrives on small duties kept faithfully every quarter.',
    'Ledgers balanced at dusk spare the crown frantic loans at dawn.',
    'Victory belongs to whichever quartermaster checked the axle-pins.',
    'Work finishes what ambition only sketches.',
  ],
  Patient: [
    'Time is the sharpest siege engine in any treasury.',
    'Let impatient rivals spend their bullion while your walls hold.',
    'A green apple tastes bitter only to those who pluck too soon.',
    'Wait for winter before marching into a hollow victory.',
    'Years undo fortresses that battering rams could never crack.',
  ],
  Arbitrary: [
    'Precedent is a chain forged for weaker kings.',
    'Today’s decree serves today’s wind; tomorrow may ask for another.',
    'Let the bailiffs guess the crown’s temper and obey twice as fast.',
    'Law exists to serve the throne, never to bind it.',
    'Why explain a sentence when the gavel already fell?',
  ],
  Vengeful: [
    'Keep a long memory and a sharp whetstone.',
    'Debtors forget silver; enemies never forgive a slight unavenged.',
    'Wait ten years if you must, then repay the house in full.',
    'Let no kinsman’s blood cool without an answer.',
    'Forgiveness is merely surrender written politely.',
  ],
  Honest: [
    'A plain word spoken cleanly needs no second seal.',
    'Lies travel light, yet truth still waits at the crossroads.',
    'Tell a hard truth at council rather than flatter a realm into ruin.',
    'What is written in daylight shames no man at reckoning.',
    'Broken oaths cost more silver than honest defeats.',
  ],
  Forgiving: [
    'Turn a defeated rival into a sworn neighbor while blood is still warm.',
    'Revenge feeds the graveyard and starves the harvest.',
    'A bitter feud buries both houses beneath the same turf.',
    'Pardon the penitent and bind him by gratitude rather than chains.',
    'Peace begins where one hand sets down the torch.',
  ],
  Gregarious: [
    'More treaties are sealed over shared wine than over wax and quill.',
    'Know the name of every bailiff and captain at your gate.',
    'A crowded hall hears treason long before a silent tower.',
    'Hospitality disarms guests sharper than any halberd.',
    'Feast your vassals well and their spears ride faster.',
  ],
  Shy: [
    'Fewer words leave fewer hostages to rumor.',
    'Observe the hall from the gallery; fools reveal themselves below.',
    'A quiet chamber keeps counsel better than a crowded dais.',
    'Watch men’s hands rather than their toasts.',
    'Solitude clarifies what clamor muddies.',
  ],
  Arrogant: [
    'Eagles do not petition sparrows for airspace.',
    'Birth sets the crown upon the brow; fools merely argue the metal.',
    'Let lesser houses boast of deeds; our name is deed enough.',
    'A lion wastes no breath explaining itself to sheep.',
    'Lower banners dip first when greatness rides past.',
  ],
  Humble: [
    'Crown and cottager return to the same cold earth.',
    'Listen to the mason before boasting of the tower.',
    'Titles borrow luster from service, never the reverse.',
    'Praise belongs to the spears that held the ford, not the cloak behind them.',
    'He who knows what he lacks rarely stumbles blindly.',
  ],
  Craven: [
    'A live lord may still ransom his banner tomorrow.',
    'Heroes fill graveyards; prudent men fill chairs of council.',
    'Pay the toll when the road is narrow and live to rebuild the bridge.',
    'Better an orderly retreat than an ornamental tomb.',
    'Let bolder men test the ambush first.',
  ],
  Generous: [
    'Silver hoarded in vaults buys dust; silver spent on spears buys loyalty.',
    'An open hand at harvest returns tenfold in spring levies.',
    'What a sovereign shares in lean years, his shires guard in peril.',
  ],
  Chaste: [
    'Clear bloodlines spare three generations from succession wars.',
    'Discipline in the bedchamber keeps peace in the council hall.',
  ],
  Lustful: [
    'More treaties have unravelled over a glance than over a border stone.',
    'Desire keeps no calendar and asks no chancellor for seal.',
  ],
  Temperate: [
    'A modest table outlasts ten bankrupt banquets.',
    'Measure wine by the goblet if you would keep your throne by the decade.',
  ],
  Gluttonous: [
    'Feast while the cellars groan; winter asks no permission.',
    'A full board proves the realm still bends the harvest to its will.',
  ],
  Callous: [
    'Stone endures because it feels neither frost nor lament.',
    'A kingdom cannot weep for every burned mill along the march.',
  ],
  Fickle: [
    'Only dead oak refuses to lean when the gale shifts east.',
    'Yesterday’s oath was forged for yesterday’s border.',
  ],
  Tactical: [
    'Win the high ground at dusk and the battle is settled before dawn.',
    'A bridge held by fifty steady pikes outweighs five hundred weary riders.',
  ],
  Logistician: [
    'Armies march upon salted grain and greased axles, never upon speeches.',
    'The wagon train decides the siege long before the ladders touch the wall.',
  ],
  'Siege Engineer': [
    'Every proud curtain wall bows in time to timber, counterweight, and spade.',
    'A clever sapper takes in a fortnight what cavalry circles for a year.',
  ],
};

const CHRONICLE_PROVERBS: readonly string[] = [
  'Crowns change brows, yet the land remembers every oath.',
  'Borders shift by iron, but trade settles the peace.',
  'Every stone in the keep remembers who paid its quarrymen.',
  'A wise steward counts empty granaries before counting banners.',
  'Old grudges travel faster than fresh couriers.',
  'The river pays no tribute to the king who claims its banks.',
  'A charter signed under siege is rewritten before the mortar dries.',
  'Heavy taxes silence bells in market squares long before they fill vaults.',
  'Two hungry castles will never guard the same valley for long.',
  'A peaceful harvest buys more lances than a frantic war-loan.',
  'Ambition climbs high; succession law waits at the bottom of the stair.',
  'Iron breaks shields, yet winter breaks armies.',
  'The loudest herald seldom rides in the vanguard.',
  'Beware the vassal who smiles through an unjust tallage.',
  'When two dukes quarrel over a ford, a third duke repairs the bridge.',
  'No dynasty outlives an empty cradle and an unpaid garrison.',
  'Gold lent by merchants weighs twice as heavy when the harvest fails.',
  'Truth sleeps in abbey archives while rumor gallops through taverns.',
  'An honest bailiff preserves more peace than ten gallows.',
  'He who burns his neighbor’s barns must buy his winter flour abroad.',
  'A castle without grain is merely a stone tomb with tall battlements.',
  'Titles grow heavy when the silver chest grows light.',
  'Sovereigns rule by parchment until the trumpets blow.',
  'Better one firm marshal than three quarreling cousins.',
  'Markets remember famine three harvests after the rain returns.',
  'Every new border wall casts an old shadow on a neighbor’s field.',
  'A prudent crown keeps its treaties short and its storehouses deep.',
  'Men obey fear for a season, but they defend fair law for a lifetime.',
  'The ink of a peace treaty dries quickest when both treasuries are empty.',
  'Ships follow coin more faithfully than they follow crowns.',
  'Where roads go unguarded, tolls pass from king to outlaw.',
  'A strong heir calms ten factions before the funeral bell tolls.',
  'Even the highest citadel sits upon bread baked in humble villages.',
  'Rulers pass into parchment; cities remain upon the riverbend.',
  'A single loose gate-bar undoes a decade of masonry.',
  'Do not wake three allies to fight a quarrel one envoy could settle.',
  'The wise judge weighs evidence lighter than gossip only at his peril.',
  'War makes heroes rich in song and realms poor in seed-corn.',
  'Small slights forgotten in youth return as rebellions in age.',
  'A crown shared with council endures longer than one clutched in fear.',
  'Keep salt in the cellar, horses in the meadow, and truth in the ledger.',
  'No heraldic crest ever turned aside a winter frost.',
  'Peace is rarely gifted; it is purchased in patience and grain.',
  'Every fallen house leaves both a warning and a vacant chair.',
  'Maps record yesterday’s victories; ledgers foretell tomorrow’s.',
];

export function generateCharacterEpigraph(
  character: Character | undefined,
  world: WorldState,
  salt = ''
): string | undefined {
  if (!character) return undefined;
  const traits = getAllTraitNames(character);
  const matchingLines: string[] = [];

  for (const t of traits) {
    const clean = t.trim();
    if (TRAIT_QUOTES[clean]) {
      matchingLines.push(...TRAIT_QUOTES[clean]);
    }
  }

  if (character.houseMotto) {
    matchingLines.push(character.houseMotto);
  }
  if (character.sacredOath) {
    matchingLines.push(`By my oath: ${character.sacredOath}.`);
  }

  const seedHash = hashSeed(`${character.id}|${character.realmId}|${character.role}|${salt}|${traits.join('_')}`);
  const memHash = hashSeed(`mem|${salt}|${character.id}|${traits.length}`);
  // Always blend in 2 seeded chronicle proverbs so epigraphs stay varied across 30+ year chronicles
  const proverbA = CHRONICLE_PROVERBS[seedHash % CHRONICLE_PROVERBS.length];
  const proverbB = CHRONICLE_PROVERBS[(memHash >>> 3) % CHRONICLE_PROVERBS.length];
  if (matchingLines.length === 0) {
    matchingLines.push(...CHRONICLE_PROVERBS);
  } else {
    matchingLines.push(proverbA, proverbB);
  }

  const pickIdx = (seedHash + (memHash % 7)) % matchingLines.length;
  const quote = matchingLines[pickIdx];
  const displayName = formatCharacterDisplayName(character);
  const alignedTitle = alignTitleToGender(character.title, character.gender);
  const titlePrefix = alignedTitle && !displayName.startsWith(alignedTitle) ? `${alignedTitle} ` : '';

  const richMemories = (character.memories || []).filter(
    (m) => m.type === 'pride' || m.type === 'vendetta' || m.type === 'trauma'
  );
  const memPool = richMemories.length > 0 ? richMemories : character.memories || [];
  const memorable = memPool.length > 0 ? memPool[memHash % memPool.length] : undefined;

  if (memorable) {
    return `"${quote}" — ${titlePrefix}${displayName}, following ${memorable.label} (Year ${memorable.year} AC)`;
  }

  const matchingWars = (world.history || []).filter(
    (h) =>
      (h.category === 'War & Conquest' || h.category === 'Battle') &&
      (h.primaryActorId === character.id || h.realmId === character.realmId)
  );
  const warEv = matchingWars.length > 0 ? matchingWars[(memHash >>> 4) % matchingWars.length] : undefined;
  if (warEv) {
    return `"${quote}" — ${titlePrefix}${displayName}, during ${warEv.title} (${warEv.year} AC)`;
  }

  return `"${quote}" — ${titlePrefix}${formatCharacterWithHouseSafe(displayName, character.houseName)}`;
}

const CIVIC_EPIGRAPH_TEMPLATES: Array<(burg: Burg, realmName: string, tavernName?: string) => { quote: string; speaker: string }> = [
  (b) => ({
    quote: `Measure every sack of ${b.tradeGood.toLowerCase()} twice, for a fair scale guards the peace of ${b.name} better than twenty pikemen.`,
    speaker: `Master Weigher of the ${b.name} Exchange`,
  }),
  (b, r) => ({
    quote: `Crowns may quarrel beyond the hills of ${r}, yet our bells still ring for market dawn and hearth-fire.`,
    speaker: `Town Bailiff of ${b.name}`,
  }),
  (b) => ({
    quote: `Good mortar, dry granaries, and honest tolls—keep these three and ${b.name} will outlast any lord's ambition.`,
    speaker: `Charter Stone Inscription of ${b.name}`,
  }),
  (b) => ({
    quote: `Caravans remember where the gate-wardens kept their word and the innkeepers poured an honest cup.`,
    speaker: `Guild Warden of ${b.name}`,
  }),
  (b, r) => ({
    quote: `When the watch-fires burn along the approach to ${b.name}, every burgher knows his place upon the parapet.`,
    speaker: `Captain of the ${b.name} Watch, ${r}`,
  }),
  (b) => ({
    quote: `Our ${b.tradeGood.toLowerCase()} travels farther than any royal herald, carrying the name of ${b.name} to distant quays.`,
    speaker: `Merchant Factor of ${b.name}`,
  }),
  (b) => ({
    quote: `Pray for fat harvests, stout timber, and tax-gatherers with short memories.`,
    speaker: `Parish Chronicle of ${b.name}`,
  }),
  (b, r) => ({
    quote: `Every stone laid in ${b.name} was paid in sweat before it was ever claimed by ${r}.`,
    speaker: `Master Mason of ${b.name}`,
  }),
  (b, _r, tavern) => ({
    quote: `Half the treaties signed in high halls were first bargained over ale at ${tavern || `the crossroad tavern of ${b.name}`}.`,
    speaker: `Alderman of ${b.name}`,
  }),
  (b) => ({
    quote: `Let the toll-chain drop at sunset and the baker's oven wake before dawn; thus ${b.name} keeps faith with its charter.`,
    speaker: `Municipal Roll of ${b.name}`,
  }),
  (b, r) => {
    const isPortBurg = Boolean(b.type === 'Trade Port' || b.type === 'Fishing Port' || /harbor|quay|estuary|bay/i.test(b.settlementSite || ''));
    return {
      quote: isPortBurg
        ? `The tide brings both gold and danger to ${b.name}, yet no storm has broken our harbor chain.`
        : `Standing upon ${b.settlementSite || 'ancient cobblestones'}, ${b.name} watches armies pass while its markets endure.`,
      speaker: isPortBurg ? `Harbor Reeve of ${b.name}` : `Bridge-Warden of ${b.name}, ${r}`,
    };
  },
  (b) => ({
    quote: `No writ from the capital outweighs a guildmaster's seal when winter closes the roads around ${b.name}.`,
    speaker: `Syndic of the ${b.name} Guildhall`,
  }),
  (b, r) => ({
    quote: `In ${r}, kings write the laws; in ${b.name}, the miller and the smith decide when work begins.`,
    speaker: `Commoner Proverb of ${b.name}`,
  }),
  (b) => ({
    quote: `Check the cisterns, tally the salt casks, and greet every stranger with steel beneath the cloak.`,
    speaker: `Gate Sergeant of ${b.name}`,
  }),
  (b) => ({
    quote: `Fortunes forged in ${b.tradeGood.toLowerCase()} rise quietly—one pack-mule at a time through the ${b.name} gate.`,
    speaker: `Caravan Master of ${b.name}`,
  }),
  (b, r) => ({
    quote: `Better a shrewd bailiff in ${b.name} than a glorious banner flying over an empty granary in ${r}.`,
    speaker: `Exchequer Clerk of ${b.name}`,
  }),
  (b) => ({
    quote: `Lock the strongbox, bless the threshold, and listen carefully to whoever buys the third round.`,
    speaker: `Cellarer of ${b.name}`,
  }),
  (b) => ({
    quote: `The forge-hammers of ${b.name} speak louder than any herald's horn across the valley.`,
    speaker: `Master Smith of ${b.name}`,
  }),
];

function generateSettlementEpigraph(burg: Burg, realm: Realm | undefined, world: WorldState): string {
  const realmName = realm?.name || 'the Marches';
  const seed = hashSeed(`burg_epigraph_${burg.id}_${burg.name}_${burg.tradeGood}_${burg.type}_${burg.population}`);
  const localTavern = (burg.taverns || [])[0]?.name;

  // Prefer a distinct historical chronicle event mentioning this specific burg if one exists
  const localEvents = (world.history || []).filter(
    (ev) =>
      (ev.meta?.burgId === burg.id ||
        (burg.name.length >= 4 && (`${ev.title || ''} ${ev.description || ''}`).includes(burg.name))) &&
      !ev.id.startsWith('hist_birth') &&
      !ev.id.startsWith('hist_travel')
  );
  if (localEvents.length > 0 && seed % 2 === 0) {
    const ev = localEvents[seed % localEvents.length];
    const tpl = CIVIC_EPIGRAPH_TEMPLATES[(seed >>> 4) % CIVIC_EPIGRAPH_TEMPLATES.length](burg, realmName, localTavern);
    return `"${tpl.quote}" — ${tpl.speaker}, recorded after ${ev.title} (Year ${ev.year} AC)`;
  }

  const tpl = CIVIC_EPIGRAPH_TEMPLATES[seed % CIVIC_EPIGRAPH_TEMPLATES.length](burg, realmName, localTavern);
  return `"${tpl.quote}" — ${tpl.speaker}`;
}

// ============================================================================
// 2. MYTHIC GEOGRAPHIC PROLOGUE
// ============================================================================

export function buildGeographicPrologue(
  world: WorldState,
  voice: CompendiumVoice
): { name: string; summary: string; body_markdown: string; epigraph?: string } {
  const worldName =
    world.settings?.name?.trim() ||
    world.realms?.[0]?.name.replace(/^(Kingdom of|High Realm of|Archduchy of)\s*/i, '') ||
    'The Known Realm';
  const template = world.settings?.template || 'Continents';
  const climate = world.settings?.climateTemplate || 'Temperate Hearth';
  const cells = world.cells || [];
  const waterFlux: Float32Array | number[] | undefined = world.sim?.waterFlux;

  // Top 3 Rivers by name or waterFlux (combining legacy rivers, customRivers, and cell.isRiver watersheds)
  const riverCells = cells.filter((c) => c.isRiver);
  const customRivers = world.customRivers || [];
  const rivers = [...(world.rivers || [])];
  const riverRankingsFromLegacy = rivers.map((rv, i) => {
    let maxFlux = (rv.width || 1) * 12;
    if (waterFlux && rv.points.length > 0 && cells.length > 0) {
      const mid = rv.points[Math.floor(rv.points.length / 2)];
      let bestCellIdx = 0;
      let bestDist = Infinity;
      const step = Math.max(1, Math.floor(cells.length / 600));
      for (let ci = 0; ci < cells.length; ci += step) {
        const dx = cells[ci].x - mid[0];
        const dy = cells[ci].y - mid[1];
        const d = dx * dx + dy * dy;
        if (d < bestDist) {
          bestDist = d;
          bestCellIdx = ci;
        }
      }
      maxFlux = Math.max(maxFlux, Number(waterFlux[bestCellIdx] || 0));
    }
    return { name: rv.name || `River ${i + 1}`, flux: maxFlux };
  });
  const riverRankingsFromCustom = customRivers.map((cr, i) => ({
    name: cr.name || `Grand River ${i + 1}`,
    flux: (cr.widthScale || 2) * 18 + (cr.points?.length || 1) * 2,
  }));
  const countyNameById = new Map((world.counties || []).map((ct) => [ct.id, ct.name]));
  const riverRankingsFromCells =
    riverRankingsFromLegacy.length === 0 && riverRankingsFromCustom.length === 0 && riverCells.length > 0
      ? Array.from(
          riverCells.reduce((acc, rc) => {
            const rawCounty = rc.countyId ? countyNameById.get(rc.countyId) : undefined;
            const cleanCounty = rawCounty
              ?.replace(/^(?:Royal Duchy of|Grand Duchy of|Ducal Seat of|Duchy of|Crown County of|Appanage County of|Earldom of|County of|Barony of|Seat of)\s+/i, '')
              .trim();
const label = cleanCounty
  ? `the ${cleanCounty} Reach`
  : `River Basin #${(acc.size % 7) + 1}`;
            const flux = Number(waterFlux?.[rc.index] || 0) + 1;
            const prev = acc.get(label) || 0;
            if (flux > prev) acc.set(label, flux);
            return acc;
          }, new Map<string, number>()).entries()
        ).map(([name, flux]) => ({ name, flux }))
      : [];
  const riverRankings = [
    ...riverRankingsFromLegacy,
    ...riverRankingsFromCustom,
    ...riverRankingsFromCells,
  ]
    .sort((a, b) => b.flux - a.flux)
    .slice(0, 3);
  const totalRiversCount = Math.max(
    rivers.length,
    customRivers.length + (riverCells.length > 0 ? Math.max(1, Math.round(riverCells.length / 14)) : 0)
  );

  // Highest peaks & lakes & climate distribution
  let highestElev = 0;
  let peakCell = cells[0];
  let lakeCount = 0;
  let seaCount = 0;
  let landCount = 0;
  let minTemp = 99;
  let maxTemp = -99;
  const biomeCounts = new Map<string, number>();

  for (const c of cells) {
    if (c.isOcean || c.elevation < (world.settings?.terrainSim?.seaLevel ?? 0.28)) {
      seaCount += 1;
    } else {
      landCount += 1;
      biomeCounts.set(c.biome, (biomeCounts.get(c.biome) || 0) + 1);
      if (c.elevation > highestElev) {
        highestElev = c.elevation;
        peakCell = c;
      }
    }
    if (c.isLake) lakeCount += 1;
    if (c.temperature < minTemp) minTemp = c.temperature;
    if (c.temperature > maxTemp) maxTemp = c.temperature;
  }

  const peakMeters = Math.round(highestElev * 4200 + 600);
  const peakRealm = peakCell?.realmId
    ? world.realms.find((r) => r.id === peakCell.realmId)?.name
    : undefined;
  const topBiomes = Array.from(biomeCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([b]) => b);

  const riverPhrase =
    riverRankings.length >= 2
      ? `the great arteries of ${riverRankings.map((r) => r.name).join(', ')}`
      : riverRankings.length === 1
      ? `the waters of ${riverRankings[0].name}`
      : 'the winding watershed valleys';

  const peakLocation = peakRealm ? `within the marches of ${peakRealm}` : 'along the jagged interior spine';
  const lakePhrase =
    lakeCount > 0
      ? `${lakeCount} upland lake basins catch the snowmelt`
      : 'deep fjords and broad estuaries drink the highland runoff';

  const bufferStates = world.realms.filter((r) => Boolean(r.sovereigntyCharter));
  const bufferClause =
    bufferStates.length > 0
      ? `Natural redoubts—most notably ${bufferStates
          .slice(0, 2)
          .map((r) => `${r.name} (${r.sovereigntyCharter!.archetype})`)
          .join(' and ')}—have defied annexation by larger crowns.`
      : '';

  const seaPct = cells.length > 0 ? Math.round((seaCount / cells.length) * 100) : 45;
  const landPct = 100 - seaPct;
  const tempRangeDesc =
    maxTemp - minTemp > 0.45
      ? 'stretching from frost-bitten boreal marches to sun-scorched southern littoral'
      : `set within a ${climate.toLowerCase()} climatic belt`;

  const leadRealm = world.realms[0];
  const leadMonarch = leadRealm ? world.characters.find((c) => c.id === leadRealm.rulerId) : undefined;
  const epigraph = generateCharacterEpigraph(leadMonarch, world, 'prologue');

  const settledCultures = (world.cultures || []).filter(
    (cu) =>
      world.realms.some((r) => r.culture === cu.name) ||
      world.burgs.some((b) => b.culture === cu.name)
  );
  const cultureListPhrase =
    settledCultures.length > 0
      ? settledCultures.map((c) => c.name).join(', ')
      : (world.cultures || []).map((c) => c.name).join(', ');
  const culturePrologueClause = cultureListPhrase
    ? `Across these regions dwell the ${cultureListPhrase} peoples.`
    : '';

  const worldAtlasTableRows = [...(world.realms || [])]
    .map((r) => {
      const rBurgs = (world.burgs || []).filter((b) => b.stateId === r.id);
      const rPop = rBurgs.reduce((s, b) => s + (b.population || 0), 0);
      return { realm: r, burgsCount: rBurgs.length, countiesCount: (world.counties || []).filter((c) => c.realmId === r.id).length, pop: rPop };
    })
    .sort((a, b) => b.pop - a.pop || (b.realm.treasury || 0) - (a.realm.treasury || 0))
    .slice(0, 10)
    .map(
      ({ realm: r, burgsCount, countiesCount, pop }) =>
        `| [[lore_${r.id}|${r.name}]] | ${r.government} | ${r.culture} | ${countiesCount} / ${burgsCount} | ${pop.toLocaleString()} | ${Math.round(r.treasury || 0).toLocaleString()}g |`
    );

  const atlasCensusTable =
    worldAtlasTableRows.length > 0
      ? `\n\n### World Almanac & Census Ledger\n| Sovereign Realm | Polity | Culture | Shires / Burgs | Subjects | Treasury |\n| :--- | :--- | :--- | :---: | ---: | ---: |\n${worldAtlasTableRows.join('\n')}`
      : '';

  const landmarkRows = (world.mapPins || [])
    .slice(0, 6)
    .map((p) => `- **${p.label}** (*${p.category}*): ${p.notes || 'Charted expeditionary landmark.'}`)
    .join('\n');
  const landmarkSection =
    landmarkRows || riverRankings.length > 0
      ? `\n\n### Great Landmarks & Arteries\n${
          riverRankings.length > 0
            ? `- **Principal Watersheds**: ${riverRankings.map((r) => `${r.name} (flux ${Math.round(r.flux)})`).join(', ')}\n`
            : ''
        }- **Surveyed Summit**: High ridges cresting near ${peakMeters.toLocaleString()}m ${peakLocation}\n${landmarkRows}`
      : '';

  let prose = '';
  const biomesProse =
    topBiomes.length > 2
      ? `${topBiomes.slice(0, -1).join(', ')}, and ${topBiomes[topBiomes.length - 1]}`
      : topBiomes.join(' and ');

  if (voice === 'royal_chronicler') {
    prose = `Beyond the high crests rising nearly ${peakMeters.toLocaleString()} meters ${peakLocation}, where ${riverPhrase} carve seaward through ${biomesProse.toLowerCase() || 'varied provinces'}, ${worldName} unfolds as a ${template.toLowerCase()} realm of ${landPct}% habitable landmass and ${seaPct}% surrounding seas.\n\nAcross these latitudes—${tempRangeDesc}—${lakePhrase}, nourishing ${world.realms.length} sovereign crowns, ${world.counties.length} shires, and ${world.burgs.length} chartered settlements. ${culturePrologueClause} ${bufferClause} Every road and river-ford recorded in this folio bears the memory of kings who marched across it to bind their realms into history.${atlasCensusTable}${landmarkSection}`;
  } else if (voice === 'spymaster_dossier') {
    prose = `Do not mistake the cartographer's ink for natural peace. Across ${worldName}'s ${template.toLowerCase()} terrain (${landPct}% dry soil, ${seaPct}% contested sea lanes), choke points dictate who rules and who bleeds. The crest rising ${peakMeters.toLocaleString()} meters ${peakLocation} screens smuggling passes, while ${riverPhrase} carry covert couriers twice as swiftly as royal post-horses.\n\n${lakePhrase}, leaving isolated valleys where rebel lords and blackmail networks thrive beyond crown bailiffs. ${culturePrologueClause} ${bufferClause} Whoever controls the river confluences and mountain gaps holds a dagger to the throat of all ${world.realms.length} crowns.${atlasCensusTable}${landmarkSection}`;
  } else if (voice === 'guild_almanac') {
    const routeCount = world.tradeNetwork?.routes?.length || 0;
    const activeNodes = world.tradeNodes?.length || 0;
    prose = `From an assessor's vantage, ${worldName} is an integrated ${template.toLowerCase()} trade basin spanning ${landPct}% arable/extractive land and ${seaPct}% maritime corridors under a ${climate} regime. ${riverPhrase} supply the chief low-cost barge highways connecting inland kilns and iron mines to deepwater ports across ${routeCount} surveyed trade routes and ${activeNodes} customs nodes.\n\nThe high ridges peaking around ${peakMeters.toLocaleString()} meters ${peakLocation} raise overland freight tariffs, while ${topBiomes.join(', ').toLowerCase() || 'regional soils'} govern whether local markets enjoy grain surpluses or endure winter dearth. ${culturePrologueClause} ${bufferClause}${atlasCensusTable}${landmarkSection}`;
  } else {
    prose = `Set on a ${template.toLowerCase()} world ${tempRangeDesc}, ${worldName} invites campaigns across ${topBiomes.join(', ') || 'varied frontiers'} dominated by ${peakMeters.toLocaleString()}-meter peaks ${peakLocation} and ${riverPhrase}. ${lakePhrase}, dividing ${world.realms.length} rival realms and ${world.burgs.length} settlements into fertile hearts and lawless marches. ${culturePrologueClause}\n\n### Campaign Framing & Exploration Hooks\n- **The Highland Divide**: Smugglers and relic-hunters cross the passes ${peakLocation} before early blizzards seal the ridge.\n- **Riverborne Intrigue**: Barge captains plying ${riverPhrase} carry sealed charters, contraband saltpeter, and whispered rumors from every port.\n- **Chartered Enclaves**: ${bufferClause || 'Borderland marches shelter mercenaries, exiled heirs, and autonomous guilds.'}${atlasCensusTable}${landmarkSection}`;
  }

  return {
    name: `Prologue: The Lands & Waters of ${worldName}`,
    summary: `Geographic survey of ${worldName} (${template} · ${climate}), tracking ${totalRiversCount} rivers (${riverCells.length} river cells) and ${world.realms.length} sovereign crowns.`,
    body_markdown: prose,
    epigraph,
  };
}

function buildAncientKingdomsChapter(
  world: WorldState,
  voice: CompendiumVoice
): { name: string; summary: string; body_markdown: string; epigraph?: string } | null {
  const kingdoms = world.ancientKingdoms || [];
  if (kingdoms.length === 0) return null;

  const tableRows = kingdoms.slice(0, 12).map((ak) => {
    const heirRealm = ak.heirRealmId ? world.realms.find((r) => r.id === ak.heirRealmId) : undefined;
    const heirLabel = heirRealm ? `[[lore_${heirRealm.id}|${heirRealm.name}]]` : 'Contested';
    return `| **${ak.name}** | ${ak.eraLabel} | ${ak.culture} | ${ak.countyIds.length} shires | ${ak.duchyTitles.length} duchies | ${heirLabel} |`;
  });

  const detailBlocks = kingdoms
    .slice(0, 8)
    .map((ak) => {
      const capBurg = ak.capitalBurgId ? world.burgs.find((b) => b.id === ak.capitalBurgId) : undefined;
      const heirRealm = ak.heirRealmId ? world.realms.find((r) => r.id === ak.heirRealmId) : undefined;
      const duchies = ak.duchyTitles.slice(0, 4).map((d) => d.name).join(', ');
      return `- **${ak.name}** (*${ak.eraLabel}*): Founded in ${ak.culture} law${capBurg ? ` around [[lore_${capBurg.id}|${capBurg.name}]]` : ''}${duchies ? `, encompassing the ancient marches of ${duchies}` : ''}.${heirRealm ? ` Modern title claimed by [[lore_${heirRealm.id}|${heirRealm.name}]].` : ''}`;
    })
    .join('\n');

  let intro = '';
  if (voice === 'royal_chronicler') {
    intro = `Before contemporary treaties drew ink across modern boundaries, ${kingdoms.length} ancestral crowns held de jure imperium over the continent. Modern monarchs still style their coronations after these elder patrimonies to sanctify succession and justify ancient fealty.`;
  } else if (voice === 'spymaster_dossier') {
    intro = `Every ambitious duke keeps forged charters linking his grandfather's barony to one of the ${kingdoms.length} extinct High Crowns. Whenever a frontier truce weakens, chancellors resurrect de jure duchy boundaries to clothe naked annexation in parchment legitimacy.`;
  } else if (voice === 'guild_almanac') {
    intro = `Ancient imperial roads, standardized weights, and quarry charters often survive the dynasties that cut them. Across ${kingdoms.length} historic kingdoms, regional guild halls still trace toll immunities back to archaic royal grants.`;
  } else {
    intro = `Ruined watchtowers, buried bronze boundary stones, and sealed crown vaults mark the borders of ${kingdoms.length} sunken kingdoms—ideal backdrops for relic hunts, succession conspiracies, and claimant rebellions.`;
  }

  return {
    name: 'Ancient Kingdoms & De Jure Patrimonies',
    summary: `Registry of ${kingdoms.length} historic high kingdoms whose archaic duchies shape modern dynastic claims.`,
    body_markdown: `### Imperium of Elder Ages\n${intro}\n\n### De Jure Patrimony Table\n| Ancient Kingdom | Era | Heritage | Territory | Duchies | Recognized Heir |\n| :--- | :--- | :--- | :---: | :---: | :--- |\n${tableRows.join('\n')}\n\n### Historic High Seats\n${detailBlocks}`,
  };
}

function buildLandmarksAndWaterwaysChapter(
  world: WorldState,
  voice: CompendiumVoice
): { name: string; summary: string; body_markdown: string } | null {
  const pins = world.mapPins || [];
  const rivers = [...(world.rivers || []), ...(world.customRivers || [])];
  if (pins.length === 0 && rivers.length === 0) return null;

  const pinRows = pins.slice(0, 14).map((p) => {
    const nearBurg = (world.burgs || [])
      .slice()
      .sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
    const nearLabel = nearBurg ? `Near [[lore_${nearBurg.id}|${nearBurg.name}]]` : 'Deep Frontier';
    return `| **${p.label}** | ${p.category} | ${nearLabel} | ${(p.notes || 'Recorded by royal surveyors.').replace(/\|/g, '/')} |`;
  });

  const riverList = rivers
    .slice(0, 10)
    .map((rv, idx) => `- **${rv.name || `Surveyed River ${idx + 1}`}**: Navigable watershed channel crossing provincial borders.`)
    .join('\n');

  const lead =
    voice === 'dm_gazetteer'
      ? `Surveyors, treasure-hunters, and barge-smugglers rely on this register of ${pins.length} uncharted or fortified landmarks and ${rivers.length} major river arteries.`
      : voice === 'guild_almanac'
      ? `Customs factors track ${rivers.length} navigable watercourses alongside ${pins.length} mineral ridges, ruins, and waystations influencing overland haulage.`
      : voice === 'spymaster_dossier'
      ? `Dead-drop cellars, smuggler river-bends, and ancient ruins outside bailiff patrols—tracked across ${pins.length} named sites.`
      : `A chorographical gazetteer cataloging ${pins.length} revered monuments and ${rivers.length} storied rivers that frame the mortal realms.`;

  return {
    name: 'Great Landmarks, Wonders & Waterways',
    summary: `Survey of ${pins.length} geographic landmarks and ${rivers.length} named rivers across the continent.`,
    body_markdown: `### Chorographical Survey\n${lead}${
      pinRows.length > 0
        ? `\n\n### Surveyed Sites & Wonders\n| Landmark | Classification | Proximity | Chronicler Notes |\n| :--- | :--- | :--- | :--- |\n${pinRows.join('\n')}`
        : ''
    }${riverList ? `\n\n### Named River Systems\n${riverList}` : ''}`,
  };
}

function buildTradeAndGuildsChapter(
  world: WorldState,
  voice: CompendiumVoice
): { name: string; summary: string; body_markdown: string } | null {
  const nodes = world.tradeNodes || [];
  const currencies = Object.values(world.economy?.realmCurrencies || {});
  const banks = world.economy?.bankInstitutions || [];
  const factions = world.factions || [];
  if (nodes.length === 0 && currencies.length === 0 && banks.length === 0 && factions.length === 0) {
    return null;
  }

  const nodeRows = nodes.slice(0, 10).map((n) => {
    const hub = world.burgs.find((b) => b.id === n.hubBurgId);
    const topShare = [...(n.shares || [])].sort((a, b) => b.power - a.power)[0];
    return `| **${n.name}** | ${hub ? `[[lore_${hub.id}|${hub.name}]]` : 'Regional Hub'} | ${Math.round(n.localValue).toLocaleString()}g | ${Math.round(n.totalValue).toLocaleString()}g | ${topShare ? `${topShare.realmName} (${Math.round(topShare.sharePct)}%)` : 'Open Charter'} |`;
  });

  const mintRows = currencies.slice(0, 10).map((mc) => {
    const r = world.realms.find((x) => x.id === mc.realmId);
    const derivedFromCurrency = (mc.currencyName || '')
      .replace(/\s+(Thaler|Ducat|Florin|Crown|Sovereign|Mark|Guilder|Denar|Dirham|Dinar|Solidus|Shilling|Groat|Obol|Livre|Stater|Drachma|Krona|Ruble|Tael|Coin|Mint)\b.*$/i, '')
      .replace(/^realm_\d+\s*\|\s*/i, '')
      .trim();
    const cleanCurrencyName = (mc.currencyName || 'Royal Coin').replace(/^realm_\d+\s*\|\s*/i, '').trim();
    const realmLabel = r
      ? `[[lore_${r.id}|${r.name}]]`
      : derivedFromCurrency && !/^realm_\d+$/i.test(derivedFromCurrency)
      ? `${derivedFromCurrency} *(Former Mint)*`
      : 'Former Sovereign Mint';
    return `| ${realmLabel} | **${cleanCurrencyName}** | ${mc.standard} | ${Math.round(mc.coinPurity * 100)}% | ${mc.inflationRate.toFixed(1)}% | ${Math.round(mc.seigniorageMonthly)}g |`;
  });

  const bankSpecLabel = (bk: (typeof banks)[number]) =>
    bk.specialty === 'military_order' || bk.isMilitaryOrder
      ? 'Sacred Order'
      : bk.specialty === 'mining_consortium'
      ? 'Mining Syndicate'
      : bk.specialty === 'maritime_exchange'
      ? 'Maritime Exchange'
      : bk.specialty === 'merchant_bourse'
      ? 'Merchant Bourse'
      : bk.specialty === 'lombard_broker'
      ? 'Lombard Broker'
      : bk.specialty === 'regional_clearinghouse'
      ? 'Regional House'
      : 'Merchant House';

  const bankRows = banks.slice(0, 12).map((bk) => {
    const hq = world.burgs.find((b) => b.id === bk.headquartersBurgId);
    const cleanHouse = sanitizeHouseName(bk.houseName);
    const patHouse = cleanHouse ? `[[${getHouseChapterId(cleanHouse)}|${formatHouseLabel(cleanHouse)}]]` : 'Syndicate';
    const liqPct = bk.liquidityRatio !== undefined ? ` (${Math.round(bk.liquidityRatio * 100)}% liq.)` : '';
    const syndicateNote = bk.syndicateShares?.length ? ` · ${bk.syndicateShares.length} partners` : '';
    const standingLabel =
      bk.creditFreezeUntilYear && bk.creditFreezeUntilYear >= (world.currentYear || 1042)
        ? 'Credit Frozen'
        : bk.isSolvent === false
        ? 'Distressed'
        : (bk.hostileRealmIds?.length || 0) > 0
        ? `Sanctioning ${bk.hostileRealmIds!.length}`
        : 'Solvent';
    return `| **${bk.name}** | ${bankSpecLabel(bk)} | ${hq ? `[[lore_${hq.id}|${hq.name}]]` : 'Free Seat'} | ${Math.round(bk.treasury).toLocaleString()}g${liqPct} | ${(bk.baseInterestRate * 100).toFixed(1)}% | ${patHouse}${syndicateNote} | ${standingLabel} |`;
  });

  const allMines: Array<{ burg: Burg; mine: NonNullable<Burg['mines']>[number] }> = [];
  for (const b of world.burgs || []) {
    for (const mn of b.mines || []) {
      allMines.push({ burg: b, mine: mn });
    }
  }
  const topMineRows = allMines
    .filter((x) => !x.mine.exhausted)
    .sort((a, b) => (b.mine.royaltyGoldMo || 0) - (a.mine.royaltyGoldMo || 0))
    .slice(0, 10)
    .map(({ burg, mine }) => {
      const byproductLabel = mine.byproductCommodity
        ? `${mine.byproductCommodity} (+${(mine.byproductOutput || 0).toFixed(1)}/mo)`
        : '—';
      return `| **${mine.name}** | [[lore_${burg.id}|${burg.name}]] | ${mine.commodity} | ${mine.extractionMethod || 'Deep Shaft'} | ${byproductLabel} | ${mine.grade} | ${mine.royaltyGoldMo.toFixed(1)}g/mo |`;
    });

  const mercCompanies = world.mercenaryCompanies || [];
  const mercRows = mercCompanies.slice(0, 12).map((mc) => {
    const employer = mc.contractedRealmId ? world.realms.find((r) => r.id === mc.contractedRealmId) : undefined;
    const baseBurg = world.burgs.find((b) => b.id === mc.homeBurgId);
    const statusText = mc.isMutinous
      ? 'Mutinous'
      : mc.contractedRealmId
      ? employer
        ? `Retained by [[lore_${employer.id}|${employer.name}]]`
        : 'Under Contract'
      : (mc.strength || 0) < 25
      ? 'Rebuilding'
      : 'Free Lance';
    const roleLabel = mc.specialtyTag ? `${mc.regimentType} (${mc.specialtyTag})` : mc.regimentType;
    return `| **${mc.name}** | ${roleLabel} | Capt. ${mc.captainName} | ${baseBurg ? `[[lore_${baseBurg.id}|${baseBurg.name}]]` : 'Frontier Camp'} | ${mc.strength.toLocaleString()} / ${mc.maxStrength.toLocaleString()} (${mc.veterancy ?? 60}% vet) | ${mc.upkeepPerMonth}g/mo | ${statusText} |`;
  });

  const intro =
    voice === 'guild_almanac'
      ? `Compiled from customs seals and moneychanger tables, this almanac tracks ${nodes.length} continental trade hubs, ${currencies.length} royal mint standards, ${banks.length} patrician banking houses, and ${allMines.length} surveyed mineral workings governing continental liquidity.`
      : voice === 'spymaster_dossier'
      ? `Follow coin before believing any manifesto. Across ${nodes.length} customs nodes, ${banks.length} creditor vaults, and ${mercCompanies.length} mercenary bands, unpaid crown loans and arrears buy more castles than siege trebuchets.`
      : voice === 'dm_gazetteer'
      ? `Caravan escorts, deep-bore mineral strikes, embattled banking houses, and chartered free companies give parties endless leverage across ${nodes.length} trade nodes and ${banks.length} chartered banks.`
      : `Prosperity flows wherever royal charters guard road, weigh-house, minehead, and mint across ${nodes.length} customs hubs and ${currencies.length} realms.`;

  return {
    name: 'Continental Trade Nodes, Coinage, Mines & Banks',
    summary: `Compendium of ${nodes.length} trade hubs, ${currencies.length} royal mints, ${banks.length} banking houses, ${allMines.length} mines, and ${mercCompanies.length} free companies.`,
    body_markdown: `### Mercantile Architecture\n${intro}${
      nodeRows.length > 0
        ? `\n\n### Continental Trade Nodes\n| Customs Node | Staple Hub | Local Value | Total Flow | Dominant Crown |\n| :--- | :--- | ---: | ---: | :--- |\n${nodeRows.join('\n')}`
        : ''
    }${
      mintRows.length > 0
        ? `\n\n### Sovereign Mints & Coinage Purity\n| Crown | Coinage | Standard | Fineness | Inflation | Monthly Mint |\n| :--- | :--- | :--- | ---: | ---: | ---: |\n${mintRows.join('\n')}`
        : ''
    }${
      bankRows.length > 0
        ? `\n\n### Patrician Banks, Consortia & Sacred Creditor Orders\n| Banking House | Charter Class | Headquarters | Reserves | Rate | Controlling House | Standing |\n| :--- | :--- | :--- | ---: | ---: | :--- | :--- |\n${bankRows.join('\n')}`
        : ''
    }${
      topMineRows.length > 0
        ? `\n\n### Principal Mineral Veins, Quarries & Byproducts\n| Working / Vein | Hub | Primary Yield | Method | Secondary Byproduct | Grade | Crown Royalty |\n| :--- | :--- | :--- | :--- | :--- | :--- | ---: |\n${topMineRows.join('\n')}`
        : ''
    }${
      mercRows.length > 0
        ? `\n\n### Chartered Free Companies & Condottieri\n| Company | Arm & Specialty | Captain | Base of Operations | Mustering Strength | Retainer | Contract Status |\n| :--- | :--- | :--- | :--- | ---: | ---: | :--- |\n${mercRows.join('\n')}`
        : ''
    }`,
  };
}

// ============================================================================
// 3. AUTOMATIC HISTORICAL ERA & CAMPAIGN CLUSTERING
// ============================================================================

// ============================================================================
// 3. AUTOMATIC HISTORICAL ERA & CAMPAIGN CLUSTERING
// ============================================================================

export function isFormalWarEvent(ev: HistoricalEvent): boolean {
  if (ev.warRecord) return true;
  const id = (ev.id || '').toLowerCase();
  if (
    id.startsWith('hist_war_decl') ||
    id.startsWith('hist_war_end') ||
    id.startsWith('hist_war_cb') ||
    id.startsWith('hist_cw_') ||
    id.startsWith('hist_inv_')
  ) {
    return true;
  }
  return /^(?:War for|War Concluded:|War Escalated:|Civil War|Invasion)/i.test(ev.title || '');
}

export function isBattleOrSiegeEvent(ev: HistoricalEvent): boolean {
  if (ev.category === 'Battle') return true;
  const id = (ev.id || '').toLowerCase();
  if (id.startsWith('hist_battle') || id.startsWith('hist_siege') || id.startsWith('hist_sack')) return true;
  return /^(?:Battle of|Siege of|Fall of|Storming of|Assault on|Clash at|Skirmish at|Sack of|Capture of|Defense of|Defence of|Relief of|Naval Battle|Naval Clash|Field Battle|Relief Battle|Heroic Last Stand|Occupied:|Sacked & Ravaged:|Pillaged:)/i.test(
    ev.title || ''
  );
}

export function isIntrigueOrTrialEvent(ev: HistoricalEvent): boolean {
  const eid = (ev.id || '').toLowerCase();
  const title = (ev.title || '').toLowerCase();
  const desc = (ev.description || '').toLowerCase();
  return (
    ev.category === 'Assassination' ||
    ev.category === 'Justice & Trials' ||
    eid.startsWith('plot_') ||
    eid.startsWith('hist_plot_') ||
    eid.startsWith('secret_') ||
    eid.startsWith('hist_secret_') ||
    eid.startsWith('trial_') ||
    eid.startsWith('hist_trial_') ||
    eid.startsWith('hist_scandal_') ||
    eid.startsWith('hist_crime_') ||
    /\b(judgement|judgment|trial|executed|hanged|beheaded|embezzl|forged claim|murder plot|assassination|conspiracy|poisoned|blackmail|treason)\b/.test(
      `${title} ${desc}`
    )
  );
}

export function extractEventCasualties(ev: HistoricalEvent): number {
  if (ev.meta && typeof ev.meta === 'object') {
    const metaCas =
      typeof ev.meta.totalCasualties === 'number'
        ? ev.meta.totalCasualties
        : Number(ev.meta.attackerLosses || 0) +
          Number(ev.meta.defenderLosses || 0) +
          Number(ev.meta.civilianLosses || 0);
    if (metaCas > 0) return metaCas;
  }
  const desc = ev.description || '';
  const parenMatch = desc.match(/\((\d[\d,]*)\s+civilian\s*&\s*(\d[\d,]*)\s+levy losses/i);
  if (parenMatch) {
    return (
      Number(parenMatch[1].replace(/,/g, '')) +
      Number(parenMatch[2].replace(/,/g, ''))
    );
  }
  const lostMatch = desc.match(/\b(\d[\d,]*)\s+(?:men|casualties|troops|soldiers|citizens|lives|lost)/i);
  if (lostMatch) {
    const parsed = Number(lostMatch[1].replace(/,/g, ''));
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return 0;
}

export function stripMechanicsForVoice(raw: string, voice: CompendiumVoice): string {
  if (!raw) return '';
  // Universal prose cleanup (applies even in dm_gazetteer: raw enum tokens, (s) placeholders, double House)
  let out = raw
    .replace(/\s*->\s*Insolvent\s*\((indentured_service|bonded_labor)\)/gi, (_m, pol) =>
      ` · Insolvent, commuted to ${formatEnumPhrase(pol)}`
    )
    .replace(/\[Cold Case:([^\]]+)\]\s*/gi, (_m, id) => `Unsolved ${formatEnumPhrase(id)}: `)
    .replace(/\b(indentured_service|bonded_labor|customs_fraud|illegal_enclosures|tax_evasion|grain_hoarding|coin_clipping|court_embezzlement|suppress_unrest|collect_taxes|disrupt_schemes|domestic_harmony|tutor_youths|train_levies|patrol_roads|promote_development|gather_secrets|spiritual_guidance|foreign_affairs|crown_prestige|clerical_sacrilege|sovereign_schism|heresy_outbreak|mercenary_mutiny|credit_freeze|popular_grievance|climate_epoch|natural_cataclysm|union_dissolution|house_feud|republic_charter_revolt|popular_revolt|republic_charter|guild_charter|serf_emancipation|tax_relief|grain_dole|holy_league)\b/gi, (m) =>
      COUNCIL_TASK_LABEL_MAP[m.toLowerCase()] || formatEnumPhrase(m)
    )
    .replace(/\b(\d+)\s+([a-zA-Z][a-zA-Z\s-]{0,24}?)\(s\)/g, (_m, numStr, word) => {
      const n = Number(numStr);
      const trimmedWord = word.trim();
      return `${numStr} ${n === 1 ? trimmedWord : `${trimmedWord}s`}`;
    })
    .replace(/\bHouse\s+House(?:\s+of)?\s+/gi, 'House ')
    .replace(/\b1\s+wars\b/gi, '1 war')
    .replace(/\b1\s+battles\b/gi, '1 battle')
    .replace(/\b1\s+sieges\b/gi, '1 siege')
    .replace(/\b1\s+coronations\b/gi, '1 coronation')
    .replace(/\b1\s+claims\b/gi, '1 claim');

  if (voice === 'dm_gazetteer') {
    return out.replace(/\s{2,}/g, ' ').trim();
  }

  // Strip explicit tabletop dice math & DC annotations from literary voices
  out = out.replace(/\s*\(\s*(?:Dice\s+)?2d10[^()]*(?:\([^()]*\)[^()]*)*\)/gi, '');
  out = out
    .replace(/\s*(?:[·•|:—-]\s*)?Dice\s+2d10:[^.\n)]+\.?/gi, '')
    .replace(/\s*(?:[·•|:—-]\s*)?2d10\s+Clash:[^.\n)]+\.?/gi, '')
    .replace(/\s*(?:[·•|:—-]\s*)?2d10\s*\([^)]+\)\s*[+-]\s*\d+\s*=\s*-?\d+\s*vs\s*DC\s*\d+/gi, '')
    .replace(/\s*(?:[·•|:—-]\s*)?2d10\s*\[[^\]]+\]\s*(?:[+-]\s*\d+\s*)?=\s*-?\d+\s*vs\s*DC\s*\d+(?:\s*\([^)]*\))?/gi, '')
    .replace(/\s*(?:[·•|:—-]\s*)?2d10\s*\[[^\]]+\][^.\n)]*/gi, '')
    .replace(/\s*(?:[·•|:—-]\s*)?\[2d10:[^\]]+\]/gi, '')
    .replace(/\s*\([+-]?\d+\s*DC\)/gi, '')
    .replace(/\s*\(0 Tyranny(?:\s*·\s*0 Unrest)?\)/gi, '')
    .replace(/\s*->\s*/g, ' — ')
    .replace(/\s*[·•]\s*(?=[.,;!?]|$)/g, '')
    .replace(/\s*\(\s*\)/g, '')
    .replace(/\s*\(\s*(?=[.!?\n]|$)/g, '')
    .replace(/\.\s*\./g, '.')
    .replace(/\s+([.,;!?])/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();

  return out;
}

export function formatChronicleEventDescription(ev: HistoricalEvent, voice: CompendiumVoice): string {
  return stripMechanicsForVoice(ev.description || '', voice);
}

/**
 * Detects multi-event causality chains within an Epoch (battle death + house extinction + succession,
 * war loss/capital fall + fiscal distress/riots, plague + monarch death/regency, plot + execution/war)
 * and synthesizes dramatic, cohesive narrative threads linking them directly on the page.
 */
function synthesizeEpochCausalThreads(
  bucket: HistoricalEvent[],
  extinguishedHouses: string[],
  world: WorldState,
  voice: CompendiumVoice
): string {
  const threads: string[] = [];
  const realmById = new Map((world.realms || []).map((r) => [r.id, r]));
  const historyById = new Map((world.history || []).map((e) => [e.id, e]));

  // Thread 0: Explicit engine causeEventId causal lineage (e.g., cataclysm/sacrilege/assassination -> war/feud/revolt)
  for (const ev of bucket) {
    if (!ev.causeEventId) continue;
    const origin = historyById.get(ev.causeEventId);
    if (!origin || origin.id === ev.id) continue;
    threads.push(
      voice === 'spymaster_dossier'
        ? `Tracing the chain backward, ${origin.title} (${origin.year} AC) triggered ${ev.title} (${ev.year} AC).`
        : `The storm seeded by ${origin.title} (Year ${origin.year} AC) bore bitter consequence in ${ev.title} (${ev.year} AC).`
    );
    break;
  }

  // Thread 1: Violent/battle noble death -> house extinction or succession crisis
  const violentDeath = bucket.find(
    (e) =>
      e.category === 'Death' &&
      /\b(slain|killed|trebuchet|shrapnel|battle|siege|ambush|assassinated|fell in)\b/i.test(
        `${e.title} ${e.description}`
      )
  );
  if (violentDeath) {
    const fallenChar = violentDeath.primaryActorId
      ? (world.characters || []).find((c) => c.id === violentDeath.primaryActorId)
      : undefined;
    const fallenHouse = fallenChar ? sanitizeHouseName(fallenChar.houseName) : '';
    const wasExtinguished = Boolean(
      fallenHouse && extinguishedHouses.some((h) => h.toLowerCase() === fallenHouse.toLowerCase())
    );
    const linkedSuccession = bucket.find(
      (e) =>
        e.id !== violentDeath.id &&
        e.realmId &&
        e.realmId === violentDeath.realmId &&
        Math.abs(e.year - violentDeath.year) <= 1 &&
        (isRoyalCoronationEvent(e, world) || /interregnum|regency|seized|ascend/i.test(`${e.title} ${e.description}`))
    );
    if (wasExtinguished || linkedSuccession) {
      const victimLabel = fallenChar ? formatCharacterDisplayName(fallenChar) : violentDeath.title;
      const realmName = violentDeath.realmId ? realmById.get(violentDeath.realmId)?.name : undefined;
      const extClause = wasExtinguished ? `, extinguishing ${formatHouseLabel(fallenHouse)}` : '';
      const succClause = linkedSuccession
        ? ` and precipitating ${linkedSuccession.title} in ${realmName || 'the realm'}`
        : realmName
        ? ` and destabilizing ${realmName}`
        : '';
      threads.push(
        voice === 'spymaster_dossier'
          ? `In Year ${violentDeath.year} AC, the violent death of ${victimLabel} reshaped the court ledger${extClause}${succClause}.`
          : `In Year ${violentDeath.year} AC, the fall of ${victimLabel} struck a decisive dynastic blow${extClause}${succClause}.`
      );
    }
  }

  // Thread 2: Major war loss / capital transfer -> fiscal crisis, debasement, riots, or trials
  const treatyEv = bucket.find(
    (e) =>
      (e.warRecord && e.warRecord.status !== 'Ongoing' && e.warRecord.status !== 'White Peace') ||
      /Treaty of|War Concluded:|Seat of .* Relocated/i.test(e.title || '')
  );
  if (treatyEv) {
    const affectedRealmIds = new Set<string>(
      [
        treatyEv.realmId,
        treatyEv.warRecord?.attackerRealmId,
        treatyEv.warRecord?.defenderRealmId,
      ].filter((id): id is string => Boolean(id))
    );
    const aftermathEv = bucket.find(
      (e) =>
        e.id !== treatyEv.id &&
        e.year >= treatyEv.year &&
        e.realmId &&
        affectedRealmIds.has(e.realmId) &&
        /\b(debase|bankrupt|riot|tax protest|embezzl|forged|claimant|exile|famine|relocated)\b/i.test(
          `${e.title} ${e.description}`
        )
    );
    if (aftermathEv) {
      const realmName = aftermathEv.realmId ? realmById.get(aftermathEv.realmId)?.name : 'the battered court';
      threads.push(
        voice === 'guild_almanac'
          ? `The territorial reckoning of ${treatyEv.title} (${treatyEv.year} AC) rippled straight through the exchequer of ${realmName}, culminating in ${aftermathEv.title} by Year ${aftermathEv.year} AC.`
          : `The shock of ${treatyEv.title} (${treatyEv.year} AC) did not end with sealed parchment—it echoed through ${realmName} into ${aftermathEv.title} (${aftermathEv.year} AC).`
      );
    }
  }

  // Thread 3: Plague / Cataclysm -> sovereign death or regency
  if (threads.length < 2) {
    const plagueEv = bucket.find(
      (e) =>
        e.category === 'Great Cataclysm' ||
        /\b(black death|plague|pestilence|sweating sickness|pox)\b/i.test(`${e.title} ${e.description}`)
    );
    const regencyOrDeath = plagueEv
      ? bucket.find(
          (e) =>
            e.id !== plagueEv.id &&
            Math.abs(e.year - plagueEv.year) <= 2 &&
            (e.category === 'Death' || /regency|interregnum/i.test(`${e.title} ${e.description}`))
        )
      : undefined;
    if (plagueEv && regencyOrDeath) {
      threads.push(
        `Pestilence compounded dynastic peril when ${plagueEv.title} (${plagueEv.year} AC) coincided with ${regencyOrDeath.title} (${regencyOrDeath.year} AC).`
      );
    }
  }

  // Thread 4: Conspiracy / Assassination / Scandal -> Justice or Retaliatory War
  const plotEv = bucket.find(
    (e) =>
      e.category === 'Assassination' ||
      /\b(plot|conspir|assassinat|murder|scandal|embezzl|forged)\b/i.test(`${e.title} ${e.description}`)
  );
  if (plotEv) {
    const responseEv = bucket.find(
      (e) =>
        e.id !== plotEv.id &&
        e.year >= plotEv.year &&
        e.year <= plotEv.year + 2 &&
        (e.category === 'Justice & Trials' ||
          isFormalWarEvent(e) ||
          /\b(executed|hanged|beheaded|banished|retaliat|war)\b/i.test(`${e.title} ${e.description}`))
    );
    if (responseEv) {
      const rName = responseEv.realmId ? realmById.get(responseEv.realmId)?.name : undefined;
      threads.push(
        voice === 'spymaster_dossier'
          ? `Clandestine fallout surfaced swiftly: ${plotEv.title} (${plotEv.year} AC) led directly to ${responseEv.title} (${responseEv.year} AC)${rName ? ` inside ${rName}` : ''}.`
          : `Secret malice bore public fruit when ${plotEv.title} (${plotEv.year} AC) triggered ${responseEv.title} in Year ${responseEv.year} AC.`
      );
    }
  }

  // Thread 5: Subjugation / Coalition / Alliance -> Diplomatic Realignment
  if (threads.length < 3) {
    const dipEv = bucket.find((e) =>
      /\b(coalition|tributary|vassal|subjugat|defensive pact|alliance)\b/i.test(
        `${e.title} ${e.description}`
      )
    );
    if (dipEv) {
      const rName = dipEv.realmId ? realmById.get(dipEv.realmId)?.name : undefined;
      threads.push(
        `Diplomatic balance shifted in Year ${dipEv.year} AC through ${dipEv.title}${
          rName ? `, altering strategic calculations around ${rName}` : ''
        }.`
      );
    }
  }

  return threads.length > 0 ? ` ${threads.slice(0, 3).join(' ')}` : '';
}

function pickVoiceRelevantEvents(bucket: HistoricalEvent[], voice: CompendiumVoice): HistoricalEvent[] {
  const scoreEvent = (ev: HistoricalEvent): number => {
    const id = (ev.id || '').toLowerCase();
    const title = (ev.title || '').toLowerCase();
    if (voice === 'royal_chronicler') {
      if (isFormalWarEvent(ev)) return 100;
      if (ev.category === 'Coronation') return 90;
      if (isBattleOrSiegeEvent(ev)) return 80;
      if (ev.category === 'Great Cataclysm') return 70;
      if (ev.category === 'Death') return 55;
      if (id.includes('looted_caravan')) return 5;
      return 30;
    }
    if (voice === 'spymaster_dossier') {
      if (ev.category === 'Assassination' || id.includes('plot_') || id.includes('secret_')) return 100;
      if (ev.category === 'Justice & Trials' || id.includes('trial_') || id.includes('resist_')) return 85;
      if (id.includes('scandal_') || id.includes('adultery') || id.includes('oathbreak')) return 80;
      if (isFormalWarEvent(ev)) return 50;
      if (id.includes('looted_caravan')) return 5;
      return 25;
    }
    if (voice === 'guild_almanac') {
      if (
        id.includes('looted_caravan') ||
        id.includes('ai_loan') ||
        id.includes('ai_austerity') ||
        id.includes('debase') ||
        id.includes('trade_pact') ||
        id.includes('embargo') ||
        id.includes('build_burg') ||
        id.includes('charter') ||
        id.includes('tax_protest') ||
        title.includes('famine') ||
        title.includes('decline of')
      ) {
        return 95;
      }
      if (isBattleOrSiegeEvent(ev)) return 60;
      if (isFormalWarEvent(ev)) return 55;
      return 20;
    }
    // dm_gazetteer
    if (ev.category === 'Great Cataclysm' || ev.category === 'Assassination' || id.includes('resist_')) return 95;
    if (isBattleOrSiegeEvent(ev) || isFormalWarEvent(ev)) return 80;
    if (ev.category === 'Justice & Trials' || id.includes('secret_')) return 75;
    if (id.includes('looted_caravan')) return 15;
    return 40;
  };

  const sorted = [...bucket].sort((a, b) => scoreEvent(b) - scoreEvent(a) || a.year - b.year);
  const picked: HistoricalEvent[] = [];
  const seenTitles = new Set<string>();
  const realmCounts = new Map<string, number>();

  for (const ev of sorted) {
    const key = (ev.title || '').trim().toLowerCase();
    if (seenTitles.has(key)) continue;
    const rKey = ev.realmId || 'global';
    const hasOtherRealmLeft = sorted.some(
      (other) => (other.realmId || 'global') !== rKey && !seenTitles.has((other.title || '').trim().toLowerCase())
    );
    if ((realmCounts.get(rKey) || 0) >= 2 && hasOtherRealmLeft) continue;

    seenTitles.add(key);
    realmCounts.set(rKey, (realmCounts.get(rKey) || 0) + 1);
    picked.push(ev);
    if (picked.length >= 5) break;
  }
  return picked;
}

export function clusterHistoricalEras(world: WorldState): HistoricalEraCluster[] {
  const startYear = world.settings?.year ?? 1042;
  const endYear = Math.max(startYear, world.currentYear || startYear);
  const ledgerEvents = getChronicleFromLedger(world);
  const events = (ledgerEvents.length > 0 ? [...ledgerEvents] : [...(world.history || [])]).sort(
    (a, b) => a.year - b.year
  );

  const bankruptRealmsAll = (world.realms || [])
    .filter((r) => (r.budget?.bankruptcyUntilYear || 0) >= world.currentYear)
    .map((r) => r.name);
  const famineBurgsAll = (world.burgs || [])
    .filter((b) => b.isStarving || b.foodSecurity === 'FAMINE')
    .map((b) => b.name);
  const devastatedAll = (world.burgs || [])
    .filter((b) => (b.devastation || 0) >= 20)
    .map((b) => b.name);

  if (events.length === 0) {
    const emptySubtitle =
      world.settings?.eraName?.trim() || generateProceduralInitialEraName(world.settings?.seed || 'world');
    const emptySummary = `Since the founding year ${startYear} AC, ${world.realms.length} realms have consolidated their borders in relative peace across ${world.burgs.length} settlements.`;
    return [
      {
        id: 'era_1',
        roman: 'I',
        title: `Epoch I: ${emptySubtitle} (${startYear}–${endYear} AC)`,
        startYear,
        endYear,
        triggerReason: 'Founding Settlement of the Realms',
        warsCount: 0,
        totalCasualties: 0,
        devastatedBurgs: devastatedAll.slice(0, 4),
        extinguishedHouses: [],
        coronationsCount: 0,
        bankruptRealms: bankruptRealmsAll,
        famineBurgs: famineBurgsAll.slice(0, 4),
        eventIds: [],
        summary: emptySummary,
        narrativeByVoice: {
          royal_chronicler: emptySummary,
          spymaster_dossier: `No open wars have scarred the realm since ${startYear} AC, yet beneath calm banquets every councilor sharpens quiet leverage.`,
          guild_almanac: `From ${startYear} to ${endYear} AC, unbroken peace permitted guild caravans to clear roads and stock municipal granaries without siege disruption.`,
          dm_gazetteer: `An uneasy Golden Peace lingers since ${startYear} AC—veterans grow restless, border towers rust, and old boundary stones await someone bold enough to move them.`,
        },
      },
    ];
  }

  // Append-only epoch clustering: previously closed epoch end-years stay frozen forever
  const host = world as WorldState & { frozenEpochEndYears?: number[] };
  const frozenEnds = [...(host.frozenEpochEndYears || [])].sort((a, b) => a - b);
  const buckets: HistoricalEvent[][] = [];
  let cursor = 0;

  // 1. Fill frozen closed epochs immutably
  for (const endYr of frozenEnds) {
    const b: HistoricalEvent[] = [];
    while (cursor < events.length && events[cursor].year <= endYr) {
      b.push(events[cursor++]);
    }
    if (b.length > 0) buckets.push(b);
  }

  // 2. Cluster only NEW events beyond the last frozen boundary
  let currentBucket: HistoricalEvent[] = [];
  let lastBreakYear = cursor < events.length ? events[cursor].year : endYear;
  const newlyFrozen: number[] = [];

  for (let i = cursor; i < events.length; i++) {
    const ev = events[i];
    const isMajorTurning =
      isFormalWarEvent(ev) ||
      ev.category === 'Coronation' ||
      ev.category === 'Assassination' ||
      ev.category === 'Great Cataclysm';
    const gap = ev.year - lastBreakYear;
    if (
      gap >= 3 &&
      currentBucket.length >= 6 &&
      ((isMajorTurning && gap >= 4) || gap >= 10 || currentBucket.length >= 16)
    ) {
      newlyFrozen.push(currentBucket[currentBucket.length - 1].year);
      buckets.push(currentBucket);
      currentBucket = [];
      lastBreakYear = ev.year;
    }
    currentBucket.push(ev);
  }
  if (currentBucket.length > 0) buckets.push(currentBucket);

  if (newlyFrozen.length > 0) {
    host.frozenEpochEndYears = [...frozenEnds, ...newlyFrozen];
  }

  const livingHouseSet = new Set(
    (world.characters || [])
      .filter((c) => c.isAlive !== false && sanitizeHouseName(c.houseName))
      .map((c) => sanitizeHouseName(c.houseName))
  );
  const houseStats = new Map<string, { memberCount: number; hasNobleOrTitled: boolean; maxDeathYear: number }>();
  for (const ch of world.characters || []) {
    const hName = sanitizeHouseName(ch.houseName);
    if (!hName || isNonNoblePlaceholderHouse(hName)) continue;
    if (ch.isNobleHouse === false) continue;
    const entry = houseStats.get(hName) || { memberCount: 0, hasNobleOrTitled: false, maxDeathYear: -9999 };
    entry.memberCount += 1;
    if (
      ch.role === 'Monarch' ||
      ch.titleTier === 'Emperor' ||
      ch.titleTier === 'King' ||
      ch.titleTier === 'Duke' ||
      ch.titleTier === 'Count' ||
      ch.hasPersonalBanner ||
      Boolean(ch.coatOfArms?.config)
    ) {
      entry.hasNobleOrTitled = true;
    }
    if (ch.isAlive === false) {
      const dYear = ch.deathYear ?? ((ch.birthYear !== undefined && ch.age !== undefined) ? ch.birthYear + ch.age : startYear);
      if (dYear > entry.maxDeathYear) entry.maxDeathYear = dYear;
    }
    houseStats.set(hName, entry);
  }
  const extinctHouseMaxYear = new Map<string, number>();
  for (const [hName, st] of houseStats.entries()) {
    if (livingHouseSet.has(hName)) continue;
    if (!st.hasNobleOrTitled || st.memberCount < 2) continue;
    if (st.maxDeathYear >= startYear) {
      extinctHouseMaxYear.set(hName, st.maxDeathYear);
    }
  }
  const assignedExtinctHouses = new Set<string>();
  const usedSubtitles = new Set<string>();
  const allBattleEvents = events.filter((e) => isBattleOrSiegeEvent(e));
  const realmNameById = new Map((world.realms || []).map((r) => [r.id, r.name]));

  let prevEpochEnd: number | null = null;
  return buckets.map((bucket, idx) => {
    const rawStart = bucket[0]?.year ?? startYear;
    const rawEnd = bucket[bucket.length - 1]?.year ?? endYear;
    // Keep Epoch spans strictly contiguous with zero dropped years between epochs
    const eStart =
      idx === 0
        ? Math.min(startYear, rawStart)
        : prevEpochEnd !== null && rawStart > prevEpochEnd + 1
        ? prevEpochEnd + 1
        : rawStart;
    const eEnd =
      idx === buckets.length - 1
        ? Math.max(endYear, rawEnd, eStart)
        : Math.max(rawEnd, eStart);
    prevEpochEnd = eEnd;

    const formalWars = bucket.filter((e) => isFormalWarEvent(e));
    const uniqueWarIds = new Set(formalWars.map((w) => w.warRecord?.warId || w.id));
    const warsCount = uniqueWarIds.size;

    const battles = bucket.filter((e) => isBattleOrSiegeEvent(e));
    // Reconcile battle count with warRecord.battlesFought (so Epoch summary NEVER says "0 battles" when bullets below report pitched battles!)
    let effectiveBattlesCount = battles.length;
    const countedWarIdsForBattles = new Set<string>();
    for (const fw of formalWars) {
      const wId = fw.warRecord?.warId || fw.id;
      if (countedWarIdsForBattles.has(wId)) continue;
      countedWarIdsForBattles.add(wId);
      let recordedInWar = fw.warRecord?.battlesFought || 0;
      if (recordedInWar === 0) {
        const m = (fw.description || '').match(/\b(\d+)\s+pitched\s+battle/i);
        if (m) recordedInWar = Number(m[1]) || 0;
      }
      if (recordedInWar > 0) {
        const wStart = fw.warRecord?.startYear ?? eStart;
        const wEnd = fw.warRecord?.endYear ?? eEnd;
        const loggedForWarInBucket = battles.filter(
          (be) =>
            be.year >= wStart &&
            be.year <= wEnd &&
            (!fw.warRecord ||
              be.realmId === fw.warRecord.attackerRealmId ||
              be.realmId === fw.warRecord.defenderRealmId)
        ).length;
        if (recordedInWar > loggedForWarInBucket) {
          effectiveBattlesCount += recordedInWar - loggedForWarInBucket;
        }
      }
    }

    const coronations = bucket.filter((e) => isRoyalCoronationEvent(e, world));
    const intrigues = bucket.filter((e) => isIntrigueOrTrialEvent(e));
    const deaths = bucket.filter((e) => e.category === 'Death');

    // Count battle/siege casualties in the exact epoch they occurred;
    // fall back to warRecord.totalCasualties only when no battle logs exist for that war
    let totalCasualties = 0;
    for (const ev of bucket) {
      if (ev.warRecord) {
        const wStart = ev.warRecord.startYear;
        const wEnd = ev.warRecord.endYear ?? endYear;
        const chapterYears = new Set((ev.warRecord.chapters || []).map((ch) => ch.year));
        const hasBattleLogsForWar = allBattleEvents.some(
          (be) =>
            be.year >= wStart &&
            be.year <= wEnd &&
            (be.realmId === ev.warRecord!.attackerRealmId ||
              be.realmId === ev.warRecord!.defenderRealmId ||
              (chapterYears.has(be.year) &&
                (ev.warRecord!.chapters || []).some(
                  (ch) => be.title.includes(ch.title) || ch.title.includes(be.title)
                )))
        );
        if (!hasBattleLogsForWar && ev.warRecord.totalCasualties > 0) {
          totalCasualties += ev.warRecord.totalCasualties;
        }
        continue;
      }
      if (isBattleOrSiegeEvent(ev) || ev.category === 'Great Cataclysm') {
        totalCasualties += extractEventCasualties(ev);
      }
    }

    const isLatest = idx === buckets.length - 1;
    const bankruptRealms = isLatest ? bankruptRealmsAll : [];
    const famineBurgs = isLatest ? famineBurgsAll : [];
    const devastatedBurgs = isLatest ? devastatedAll : [];
    const extinguishedHouses: string[] = [];
    for (const [hName, extYear] of extinctHouseMaxYear.entries()) {
      if (assignedExtinctHouses.has(hName)) continue;
      if ((extYear >= eStart && extYear <= eEnd) || (idx === 0 && extYear < eStart) || (isLatest && extYear > eEnd)) {
        extinguishedHouses.push(hName);
        assignedExtinctHouses.add(hName);
      }
      if (extinguishedHouses.length >= 5) break;
    }

    // Name the Era procedurally from seed, real bucket events, and dominant realm (never repeating fixed clichés)
    const realmHits = new Map<string, number>();
    for (const ev of bucket) {
      if (ev.realmId) realmHits.set(ev.realmId, (realmHits.get(ev.realmId) || 0) + 1);
    }
    let dominantRealmId: string | undefined;
    let maxHits = 0;
    for (const [rid, cnt] of realmHits.entries()) {
      if (cnt > maxHits) {
        maxHits = cnt;
        dominantRealmId = rid;
      }
    }
    const { subtitle: eraSubtitle, triggerReason } = synthesizeProceduralEpochSubtitle({
      seed: world.settings?.seed || 'chronicle',
      idx,
      startYear: eStart,
      warsCount,
      battlesCount: effectiveBattlesCount,
      casualties: totalCasualties,
      intriguesCount: intrigues.length,
      coronationsCount: coronations.length,
      deathsCount: deaths.length,
      hasEconomicCrisis: bankruptRealms.length > 0 || famineBurgs.length > 0,
      dominantRealmName: dominantRealmId ? realmNameById.get(dominantRealmId) : undefined,
      used: usedSubtitles,
    });
    usedSubtitles.add(eraSubtitle);

    const roman = toRoman(idx + 1);
    const spanLabel = eStart === eEnd ? `Year ${eStart} AC` : `${eStart}–${eEnd} AC`;
    const title = `Epoch ${roman}: ${eraSubtitle} (${spanLabel})`;

    const warNames = Array.from(
      new Set(
        formalWars
          .map((w) => w.warRecord?.warTitle || w.title)
          .filter((t) => !/Trade Caravan Plundered/i.test(t))
      )
    ).slice(0, 3);

    const formatBulletsForVoice = (voice: CompendiumVoice) =>
      pickVoiceRelevantEvents(bucket, voice)
        .map((ev) => `- **Year ${ev.year} AC** — ${ev.title}: ${formatChronicleEventDescription(ev, voice)}`)
        .join('\n');


    const extHouseLabels = extinguishedHouses.map((h) => safeHouseHeading(h));
    const eraLedgerTable = `\n\n### Epoch Statistical Roster\n| Historical Metric | Recorded Figure |\n| :--- | :--- |\n| Span | ${spanLabel} |\n| Defining Catalyst | ${triggerReason} |\n| Formal Wars / Battles | ${plural(warsCount, 'war')} · ${plural(effectiveBattlesCount, 'battle & siege', 'battles & sieges')} |\n| Recorded Casualties | ${totalCasualties.toLocaleString()} souls |\n| Royal Coronations | ${coronations.length} |\n| Trials, Plots & Intrigues | ${intrigues.length} |\n| Extinguished Lines | ${extHouseLabels.length > 0 ? extHouseLabels.join(', ') : 'None recorded'} |`;

    const causalRoyal = synthesizeEpochCausalThreads(bucket, extinguishedHouses, world, 'royal_chronicler');
    const causalSpy = synthesizeEpochCausalThreads(bucket, extinguishedHouses, world, 'spymaster_dossier');
    const causalGuild = synthesizeEpochCausalThreads(bucket, extinguishedHouses, world, 'guild_almanac');

    const royalLead = buildEpochOpeningProse({
      voice: 'royal_chronicler',
      spanLabel,
      warsCount,
      battlesCount: effectiveBattlesCount,
      coronationsCount: coronations.length,
      intriguesCount: intrigues.length,
      totalCasualties,
      warNames,
      extHouseLabels,
      devastatedBurgs,
      bankruptRealms,
      famineBurgs,
      causalThreads: causalRoyal,
      triggerReason,
      seedKey: `${idx}_${eStart}_royal`,
    });

    const spymasterLead = buildEpochOpeningProse({
      voice: 'spymaster_dossier',
      spanLabel,
      warsCount,
      battlesCount: effectiveBattlesCount,
      coronationsCount: coronations.length,
      intriguesCount: intrigues.length,
      totalCasualties,
      warNames,
      extHouseLabels,
      devastatedBurgs,
      bankruptRealms,
      famineBurgs,
      causalThreads: causalSpy,
      triggerReason,
      seedKey: `${idx}_${eStart}_spy`,
    });

    const guildLead = buildEpochOpeningProse({
      voice: 'guild_almanac',
      spanLabel,
      warsCount,
      battlesCount: effectiveBattlesCount,
      coronationsCount: coronations.length,
      intriguesCount: intrigues.length,
      totalCasualties,
      warNames,
      extHouseLabels,
      devastatedBurgs,
      bankruptRealms,
      famineBurgs,
      causalThreads: causalGuild,
      triggerReason,
      seedKey: `${idx}_${eStart}_guild`,
    });

    const dmLead = buildEpochOpeningProse({
      voice: 'dm_gazetteer',
      spanLabel,
      warsCount,
      battlesCount: effectiveBattlesCount,
      coronationsCount: coronations.length,
      intriguesCount: intrigues.length,
      totalCasualties,
      warNames,
      extHouseLabels,
      devastatedBurgs,
      bankruptRealms,
      famineBurgs,
      causalThreads: causalRoyal,
      triggerReason,
      seedKey: `${idx}_${eStart}_dm`,
    });

    const disasterNote =
      isLatest && world.climateEpoch && world.climateEpoch.type !== 'Temperate Equilibrium'
        ? `\n\n### Climate & Natural Calamities\n- **Prevailing Climate Epoch**: **${world.climateEpoch.type}** (${world.climateEpoch.yearsRemaining} yrs remaining · harvest yield ${Math.round(world.climateEpoch.harvestMult * 100)}%)${
            (world.activeDisasters || []).length > 0
              ? `\n${(world.activeDisasters || [])
                  .slice(0, 3)
                  .map((d) => {
                    const epi = world.burgs.find((b) => b.id === d.epicenterBurgId)?.name || 'frontier march';
                    return `- **Active Calamity**: ${d.type} centered on ${epi} (${d.monthsRemaining} mos remaining)`;
                  })
                  .join('\n')}`
              : ''
          }`
        : isLatest && (world.activeDisasters || []).length > 0
        ? `\n\n### Active Natural Calamities\n${(world.activeDisasters || [])
            .slice(0, 3)
            .map((d) => {
              const epi = world.burgs.find((b) => b.id === d.epicenterBurgId)?.name || 'frontier march';
              return `- **${d.type}** centered on ${epi} (${d.monthsRemaining} mos remaining)`;
            })
            .join('\n')}`
        : '';

    const royalProse = sanitizeChronicleText(
      `${royalLead}${eraLedgerTable}${disasterNote}\n\n### Principal Annals\n${formatBulletsForVoice('royal_chronicler')}`
    );

    const spymasterProse = sanitizeChronicleText(
      `${spymasterLead}${eraLedgerTable}${disasterNote}\n\n### Intelligence Digest\n${formatBulletsForVoice('spymaster_dossier')}`
    );

    const guildProse = sanitizeChronicleText(
      `${guildLead}${eraLedgerTable}${disasterNote}\n\n### Market & Ledger Timeline\n${formatBulletsForVoice('guild_almanac')}`
    );

    const dmProse = sanitizeChronicleText(
      `${dmLead}${eraLedgerTable}${disasterNote}\n\n### Rumors & Adventure Seeds\n${formatBulletsForVoice('dm_gazetteer')}`
    );

    return {
      id: `era_${idx + 1}`,
      roman,
      title,
      startYear: eStart,
      endYear: eEnd,
      triggerReason,
      warsCount,
      totalCasualties,
      devastatedBurgs: devastatedBurgs.slice(0, 6),
      extinguishedHouses,
      coronationsCount: coronations.length,
      bankruptRealms,
      famineBurgs: famineBurgs.slice(0, 6),
      eventIds: bucket.map((e) => e.id),
      summary: `${plural(warsCount, 'war')} · ${plural(effectiveBattlesCount, 'battle/siege', 'battles/sieges')} · ${totalCasualties.toLocaleString()} casualties · ${plural(coronations.length, 'coronation')} (${spanLabel})`,
      narrativeByVoice: {
        royal_chronicler: royalProse,
        spymaster_dossier: spymasterProse,
        guild_almanac: guildProse,
        dm_gazetteer: dmProse,
      },
    };
  });
}
// ============================================================================
// 4. FOUR-VOICE SYNTHESIZERS FOR REALMS, HOUSES, SETTLEMENTS & CULTURES
// ============================================================================

function topMarketFlows(bm: { markets: Record<CommodityType, CommodityMarket> } | undefined) {
  if (!bm?.markets) {
    return { surpluses: [] as CommodityMarket[], bottlenecks: [] as CommodityMarket[], toolsRate: 1 };
  }
  const list = Object.values(bm.markets);
  const surpluses = [...list]
    .filter((m) => m.monthlyProduction > m.monthlyConsumption + 0.3)
    .sort((a, b) => b.monthlyProduction - b.monthlyConsumption - (a.monthlyProduction - a.monthlyConsumption))
    .slice(0, 3);
  const bottlenecks = [...list]
    .filter((m) => Boolean(m.bottleneckInput) || (m.throughputRate !== undefined && m.throughputRate < 0.7))
    .sort((a, b) => (a.throughputRate ?? 1) - (b.throughputRate ?? 1))
    .slice(0, 3);
  const tools = bm.markets['Tools & Ironware'];
  return {
    surpluses,
    bottlenecks,
    toolsRate: tools?.throughputRate ?? 1,
  };
}

export function synthesizeCultureChapter(
  cu: Culture,
  world: WorldState,
  voice: CompendiumVoice = 'royal_chronicler'
): { summary: string; body_markdown: string } {
  const prof = CultureEngine.getCompiledCulture(world, cu.id || cu.name);
  const cultRealms = (world.realms || []).filter(
    (r) => (r.cultureId && r.cultureId === cu.id) || r.culture.toLowerCase() === cu.name.toLowerCase()
  );
  const cultBurgs = (world.burgs || [])
    .filter((b) => (b.cultureId && b.cultureId === cu.id) || b.culture.toLowerCase() === cu.name.toLowerCase())
    .sort((a, b) => (b.population || 0) - (a.population || 0));
  const cultPop = cultBurgs.reduce((s, b) => s + (b.population || 0), 0);
  const landCells = (world.cells || []).filter((c) => !c.isOcean);
  const cultCellShare =
    landCells.length > 0
      ? Math.round((landCells.filter((c) => c.cultureId === cu.id).length / landCells.length) * 100)
      : 0;

  const realmLinks = cultRealms.map((r) => `[[lore_${r.id}|${r.name}]]`).join(', ');
  const burgLinks = cultBurgs.slice(0, 6).map((b) => `[[lore_${b.id}|${b.name}]]`).join(', ');
  const customsList = (cu.customs && cu.customs.length > 0 ? cu.customs : [cu.folklore])
    .filter(Boolean)
    .map((x) => `- ${x}`)
    .join('\n');

  const originType = cu.proceduralSpec?.originType;
  const parentCultNames = (cu.proceduralSpec?.parentCultureIds || [])
    .map((pid) => (world.cultures || []).find((x) => x.id === pid)?.name)
    .filter((x): x is string => Boolean(x));
  const originDesc =
    originType === 'hybrid' && parentCultNames.length > 0
      ? `Hybrid Synthesis of ${parentCultNames.join(' & ')}`
      : originType === 'divergent' && parentCultNames.length > 0
      ? `Divergent Branch of ${parentCultNames.join(' & ')}`
      : 'Ancient Hearth Lineage';
  const driftingInBurgs = (world.burgs || []).filter(
    (b) => b.culturalDriftTargetId === cu.id && (b.culturalDriftProgress || 0) > 0
  );

  const linguisticTable = `\n\n### Ethnographic & Linguistic Ledger\n| Attribute | Surveyed Record |\n| :--- | :--- |\n| Heritage & Ethos | ${cu.heritage} · **${cu.ethos}** |\n| Lineage Origin | ${originDesc}${cu.proceduralSpec?.foundedYear ? ` (Est. ${cu.proceduralSpec.foundedYear} AC)` : ''} |\n| Linguistic Stock | ${cu.linguisticFamily || cu.languageGroup}${cu.dialectSignature ? ` (${cu.dialectSignature})` : ''} |\n| Continental Share | ${cultCellShare}% of territory · ${plural(cultRealms.length, 'crown')} · ${plural(cultBurgs.length, 'burg')} (${cultPop.toLocaleString()} urban souls) |\n| Martial Doctrine | ${prof?.unitNoun || cu.martialTradition || 'Regional Levies'} (${prof?.preferredTactic || 'Disciplined Formation'}) |\n| Succession & Vocation | ${prof?.preferredSuccession || 'Primogeniture'} · ${prof?.preferredLifestyleDomain || 'Stewardship'} |\n| Craft & Customs | ${prof?.architectureMaterials || cu.architectureStyle || 'Stone & Timber'}${prof?.specialtyGoods?.length ? ` · Specialties: ${prof.specialtyGoods.join(', ')}` : ''}${prof?.tabooGoods?.length ? ` · Taboo: ${prof.tabooGoods.join(', ')}` : ''} |`;

  const exchangeRows = (cu.languageInteractions || [])
    .slice(0, 5)
    .map((li) => {
      const targetCu = (world.cultures || []).find((x) => x.id === li.targetCultureId);
      const tLabel = targetCu ? `[[lore_${targetCu.id}|${targetCu.name}]]` : li.targetCultureName;
      return `| ${tLabel} | ${li.targetFamily} | ${li.relation} | ${li.note.replace(/\|/g, '/')} |`;
    });
  const exchangeTable =
    exchangeRows.length > 0
      ? `\n\n### Linguistic Contact & Loanwords\n| Neighbor Tongue | Stock | Relation | Lexicon Exchange |\n| :--- | :--- | :--- | :--- |\n${exchangeRows.join('\n')}`
      : '';

  const shortEthos = extractShortEthosLabel(cu.ethos);
  const ethosArticle = indefiniteArticle(shortEthos);
  const inlineMaterials = formatInlineMaterialPhrase(
    prof?.architectureMaterials || cu.architectureStyle,
    'native stone and timber'
  );
  const cleanArchParen = prof?.architectureMaterials
    ? ` (${prof.architectureMaterials.trim().replace(/\.+$/, '')})`
    : '';
  const summary = `${shortEthos} culture of ${cu.heritage} lineage · ${plural(cultBurgs.length, 'settlement')} · ${prof?.unitNoun || cu.martialTradition || 'Militia'}.`;

  if (voice === 'guild_almanac') {
    const body_markdown = `### Craft, Masonry & Commerce\nThe **${cu.name}** peoples build in **${
      cu.architectureStyle || formatInlineMaterialPhrase(prof?.architectureMaterials, 'Ashlar & Timber')
    }**${cleanArchParen} and uphold ${ethosArticle} **${shortEthos}** outlook toward guilds, succession (**${
      prof?.preferredSuccession || 'Primogeniture'
    }**), and trade.${
      prof?.iconicStructures?.length ? ` Signature works include ${prof.iconicStructures.join(', ')}.` : ''
    }${linguisticTable}${exchangeTable}\n\n### Settlements & Folkways\n${realmLinks ? `- **Realms**: ${realmLinks}\n` : ''}${
      burgLinks ? `- **Principal Centers**: ${burgLinks}\n` : ''
    }${customsList}`;
    return { summary, body_markdown };
  }

  if (voice === 'spymaster_dossier') {
    const body_markdown = `### Cultural Fault Lines & Subversion\nWithin **${cu.name}** lands (${cu.linguisticFamily || cu.languageGroup}), fealty fractures quickest along inheritance laws (**${
      prof?.preferredSuccession || 'Primogeniture'
    }**) and borderland speech ties.${
      realmLinks ? ` Foreign agents active in ${realmLinks} exploit dialect kinship across frontiers.` : ''
    } Militias muster **${prof?.unitNoun || cu.martialTradition || 'shield-levies'}** proud of their **${shortEthos}** code—use insulted honor or custom-breaking gossip to turn local captains.${linguisticTable}${exchangeTable}\n\n### Observed Customs\n${customsList}`;
    return { summary, body_markdown };
  }

  if (voice === 'dm_gazetteer') {
    const body_markdown = `### Roleplay, Customs & Naming Flavor\nPortray **${cu.name}** NPCs with ${ethosArticle} **${shortEthos}** worldview rooted in ${cu.heritage} tradition${
      cu.dialectSignature ? ` and **${cu.dialectSignature}** speech cadence` : ''
    }. Architecture favors ${inlineMaterials} across centers like ${burgLinks || 'frontier parishes'}.\n\n- **Martial Flavor**: Expect garrisons of **${prof?.unitNoun || cu.martialTradition || 'hearth-guards'}**.\n- **Table Hook**: Travelers who violate local customs risk duel challenges or cold refusal at inns.${linguisticTable}${exchangeTable}\n\n### Folkways\n${customsList}`;
    return { summary, body_markdown };
  }

  const body_markdown = `### Heritage, Speech & Arms\nRooted in **${cu.heritage}** traditions within the **${
    cu.languageGroup
  }** tongue, the **${cu.name}** uphold ${ethosArticle} **${shortEthos}** ethos and muster **${
    prof?.unitNoun || cu.martialTradition || 'shield-levies'
  }** drilled in **${prof?.preferredTactic || cu.martialTradition || 'disciplined battle lines'}** under **${
    prof?.preferredSuccession || 'Primogeniture'
  }** succession.\n\n### Hearthlands & Architecture\nBuilt from ${inlineMaterials}${
    realmLinks ? `, their banners hold sway across ${realmLinks}` : ''
  }${
    burgLinks ? `, anchored by ${burgLinks}` : ''
  }.${linguisticTable}${exchangeTable}\n\n### Folklore & Folkways\n${cu.folklore}${
    prof?.folkwayNames?.length ? `\n\n- **Instituted Folkways**: ${prof.folkwayNames.join(', ')}` : ''
  }${
    driftingInBurgs.length > 0
      ? `\n\n- **Cultural Assimilation**: Neighboring towns including ${driftingInBurgs
          .slice(0, 4)
          .map((b) => `[[lore_${b.id}|${b.name}]] (${Math.round(b.culturalDriftProgress || 0)}%)`)
          .join(', ')} are actively adopting **${cu.name}** speech and municipal customs.`
      : ''
  }${customsList ? `\n${customsList}` : ''}`;

  return { summary, body_markdown };
}

export function synthesizeReligionChapter(
  rel: Religion,
  world: WorldState,
  voice: CompendiumVoice = 'royal_chronicler'
): { summary: string; body_markdown: string } {
  const prof = ReligionEngine.getCompiledReligion(world, rel.id || rel.name);
  const holyBurg = (world.burgs || []).find(
    (b) => b.id === (prof?.centerBurgId || rel.centerBurgId || rel.holySiteBurgId)
  );
  const clergyPlural = prof?.clergyPlural || rel.clergyTitle || 'Clergy';
  const sanctuaryNoun = prof?.sanctuaryNoun || rel.sanctuaryNoun || 'sanctuary';
  const sacredText = prof?.sacredText || rel.sacredText || `Canon of ${rel.name}`;
  const holySiteLink = holyBurg ? `[[lore_${holyBurg.id}|${holyBurg.name}]]` : '';
  const devotionRealms = (world.realms || []).filter(
    (r) => (r.religionId && r.religionId === rel.id) || r.religion.toLowerCase() === rel.name.toLowerCase()
  );
  const realmLinks = devotionRealms.map((r) => `[[lore_${r.id}|${r.name}]]`).join(', ');
  const parishCount = (world.burgs || []).filter((b) => b.religionId === rel.id).length;

  const originType = rel.proceduralSpec?.originType;
  const parentRel = rel.proceduralSpec?.parentReligionId
    ? (world.religions || []).find((x) => x.id === rel.proceduralSpec?.parentReligionId)
    : undefined;
  const relOriginLine = parentRel
    ? `${originType === 'schismatic' ? 'Sovereign Schism' : 'Reformed Offshoot'} from [[lore_${parentRel.id}|${parentRel.name}]]`
    : 'Foundational Creed';
  const relRelics = (world.sacredRelics || []).filter(
    (sr) => sr.originReligionId === rel.id || (world.burgs || []).find((b) => b.id === sr.holderBurgId)?.religionId === rel.id
  );
  const relRoutes = (world.pilgrimageRoutes || []).filter((pr) => pr.religionId === rel.id);
  const relOrders = (world.sacredOrders || []).filter((so) => so.religionId === rel.id);
  const relHeresies = (world.burgs || []).filter((b) => b.hasHeresy && b.religionId === rel.id);
  const investitureNotes = devotionRealms
    .slice(0, 4)
    .map(
      (r) =>
        `${r.name} (${r.clericalDossier?.investitureStance || 'Clerical Investiture'} / ${
          r.clericalDossier?.tithePolicy || 'Standard Church Tithe'
        })`
    )
    .join('; ');

  const canonTable = `\n\n### Ecclesiastical Register\n| Canonical Pillar | Standing Record |\n| :--- | :--- |\n| Supreme Deity | **${rel.deity}** (${rel.theologyFamily || rel.doctrine}) |\n| Origin & Lineage | ${relOriginLine} |\n| Hierophancy | ${prof?.headTitle || rel.clergyTitle || 'High Steward'} · ${clergyPlural} |\n| Sacred Seat & Text | ${holySiteLink || 'Wandering Sees'} · *${sacredText}* |\n| Parish Footprint | ${plural(devotionRealms.length, 'crown')} · ${plural(parishCount, 'consecrated settlement')} · Zealousness ${rel.zealousness ?? 50}% |\n| Domestic Canon | ${formatEnumPhrase(prof?.laborPolicy || 'customary_labor')} · ${formatEnumPhrase(prof?.householdCharter || 'single_hearth')} |${
    prof?.liturgicalGoods?.length || prof?.tabooGoods?.length
      ? `\n| Liturgies & Abstinences | ${prof?.liturgicalGoods?.length ? `Needs: ${prof.liturgicalGoods.join(', ')}` : 'Modest Altars'}${prof?.tabooGoods?.length ? ` · Forbidden: ${prof.tabooGoods.join(', ')}` : ''} |`
      : ''
  }`;

  const institutionalBullets: string[] = [];
  if (relRelics.length > 0) {
    institutionalBullets.push(
      `- **Consecrated Relics**: ${relRelics
        .slice(0, 4)
        .map((sr) => {
          const hb = (world.burgs || []).find((b) => b.id === sr.holderBurgId);
          return `${sr.name} (*${sr.tier}*, housed at ${hb ? `[[lore_${hb.id}|${hb.name}]]` : 'sanctuary vault'})`;
        })
        .join('; ')}.`
    );
  }
  if (relRoutes.length > 0) {
    const totalPilgrimGold = relRoutes.reduce((s, r) => s + r.tradeSurgeGold, 0);
    institutionalBullets.push(
      `- **Pilgrimage Roads**: ${plural(relRoutes.length, 'active route')} generating **+${totalPilgrimGold.toFixed(1)}g** in seasonal hospice and sanctuary fair trade.`
    );
  }
  if (relOrders.length > 0) {
    institutionalBullets.push(
      `- **Sacred Military Orders**: ${relOrders
        .map((so) => `**${so.name}** (${so.strength.toLocaleString()} knights under Grand Master ${so.grandMasterName})`)
        .join('; ')}.`
    );
  }
  if (relHeresies.length > 0) {
    institutionalBullets.push(
      `- **Underground Conventicles**: Dissident sects reported in ${relHeresies
        .slice(0, 4)
        .map((hb) => `[[lore_${hb.id}|${hb.name}]] (${hb.heresySectName || 'heretical movement'})`)
        .join(', ')}.`
    );
  }
  if (investitureNotes) {
    institutionalBullets.push(`- **Crown Concordats**: ${investitureNotes}.`);
  }

  const voiceAngle =
    voice === 'spymaster_dossier'
      ? `\n\n### Clerical Leverage & Secrets\nConfessionals and ecclesiastical interdicts give the **${prof?.headTitle || rel.clergyTitle || 'Primate'}** quiet veto power over marriages and bastard legitimation in ${realmLinks || 'devoted courts'}.`
      : voice === 'guild_almanac'
      ? `\n\n### Tithes, Hospices & Pilgrimage Commerce\nSeasonal fairs tied to **${prof?.holySeason || 'Solstice'}** rites draw coin, parchment contracts, and travelers toward ${holySiteLink || 'sanctuary precincts'}, while monastic granaries stabilize winter bread prices.`
      : voice === 'dm_gazetteer'
      ? `\n\n### Shrines, Relics & Zealot Hooks\nPlayers entering any **${sanctuaryNoun}** encounter **${clergyPlural}** fiercely guarding ${rel.doctrine.toLowerCase()}. Rumors tell of disputed relics tied to *${sacredText}* missing since the last border war.`
      : '';

  const summary = `Devotion to ${rel.deity}${holyBurg ? ` centered at ${holyBurg.name}` : ''} · Guided by ${clergyPlural}.`;
  const body_markdown = `### Creed, Priesthood & Sacred Writ\nGuided by **${clergyPlural}** (headed by the **${
    prof?.headTitle || rel.clergyTitle || 'High Steward'
  }**) and tending each consecrated **${sanctuaryNoun}** under the sign of ${rel.symbol}, the faith of **${
    rel.name
  }** venerates **${rel.deity}**${holySiteLink ? ` from its paramount seat at ${holySiteLink}` : ''}. Its scripture—*${sacredText}*—proclaims: ${rel.doctrine}.${canonTable}\n\n### Canon Law, Rites & Taboos\n${
    prof?.ritualLabels?.length ? `- **Observances**: ${prof.ritualLabels.join(', ')}\n` : ''
  }${prof?.tabooLabels?.length ? `- **Sacred Taboos**: ${prof.tabooLabels.join(', ')}\n` : ''}${
    realmLinks ? `- **Devoted Crowns**: ${realmLinks}\n` : ''
  }${institutionalBullets.length > 0 ? `${institutionalBullets.join('\n')}\n` : ''}\n### Sacred Myth & Pilgrimage\n${rel.sacredMyth}${
    prof?.pilgrimageRite || rel.pilgrimageRite
      ? `\n\n- **Pilgrimage Rite** (${prof?.holySeason || 'Solstice'}): ${prof?.pilgrimageRite || rel.pilgrimageRite}`
      : ''
  }${voiceAngle}`;

  return { summary, body_markdown };
}

function synthesizeRealmChapter(
  realm: Realm,
  world: WorldState,
  voice: CompendiumVoice,
  existing?: LoreEntity
): {
  summary: string;
  body_markdown: string;
  epigraph?: string;
  isSecret: boolean;
  spoilerBlocks: Array<{ title: string; markdown: string }>;
  plates: CompendiumPlate[];
} {
  const monarch = world.characters.find((c) => c.id === realm.rulerId);
  const realmBurgs = world.burgs.filter((b) => b.stateId === realm.id);
  const rawCapital = world.burgs.find((b) => b.id === realm.capitalBurgId);
  const capital = rawCapital && rawCapital.stateId === realm.id ? rawCapital : realmBurgs[0];
  const isExiledCourt = realmBurgs.length === 0 || !capital;
  const realmCounties = world.counties.filter((c) => c.realmId === realm.id);
  const realmChars = world.characters.filter((c) => c.realmId === realm.id && c.isAlive !== false);
  const totalPop = realmBurgs.reduce((s, b) => s + (b.population || 0), 0);

  const warsWon = monarch?.battlesWon || 0;
  const activeWars = (world.activeWars || []).filter(
    (w) => w.attackerRealmId === realm.id || w.defenderRealmId === realm.id
  );
  const charter = realm.sovereigntyCharter;
  const capitalBlueprint = capital ? getSettlementBlueprint(capital.type) : undefined;
  const builtWonders: string[] = [];
  if (capital && capitalBlueprint) {
    for (const slot of capitalBlueprint.slots) {
      const st = capital.buildingSlots?.[slot.id];
      if (st && st.level > 0 && (slot.category === 'ecclesiastical' || slot.category === 'wonder' || slot.category === 'civic')) {
        const lvlDef = slot.levels[Math.min(st.level - 1, slot.levels.length - 1)];
        if (lvlDef) builtWonders.push(`${lvlDef.name} in ${capital.name}`);
      }
    }
  }

  // Economy stats across realm burgs
  const markets = world.economy?.burgMarkets || world.burgMarkets || {};
  let avgSoL = 0;
  let solCount = 0;
  let famineBurgs: Burg[] = [];
  let devastatedBurgs: Burg[] = [];
  const bottleneckNotes: string[] = [];
  let avgToolsPct = 100;
  let toolsSamples = 0;
  let toolsSum = 0;

  for (const b of realmBurgs) {
    if (typeof b.standardOfLiving === 'number') {
      avgSoL += b.standardOfLiving;
      solCount += 1;
    }
    if (b.isStarving || b.foodSecurity === 'FAMINE' || b.foodSecurity === 'RATIONED') {
      famineBurgs.push(b);
    }
    if ((b.devastation || 0) >= 15) {
      devastatedBurgs.push(b);
    }
    const bm = markets[b.id];
    if (bm) {
      const { bottlenecks, toolsRate } = topMarketFlows(bm);
      toolsSum += toolsRate * 100;
      toolsSamples += 1;
      for (const bn of bottlenecks) {
        if (bottleneckNotes.length < 3) {
          bottleneckNotes.push(
            `${b.name}: ${bn.commodity} output throttled to ${Math.round((bn.throughputRate ?? 0.5) * 100)}%${
              bn.bottleneckInput ? ` (short on ${bn.bottleneckInput})` : ''
            }`
          );
        }
      }
    }
  }
  if (toolsSamples > 0) avgToolsPct = Math.round(toolsSum / toolsSamples);
  const resolvedSoL = solCount > 0 ? (avgSoL / solCount).toFixed(2) : '1.00';

  const realmNodes = (world.tradeNodes || []).filter((n) =>
    n.shares.some((sh) => sh.realmId === realm.id)
  );
  const embargoedNames = (realm.embargoedRealmIds || [])
    .map((id) => world.realms.find((r) => r.id === id)?.name)
    .filter(Boolean);

  // Spymaster & Intrigue metrics
  const hooksHeld = realmChars.flatMap((c) => c.hooksHeld || []);
  const secretList = realmChars.flatMap((c) =>
    (c.knownSecrets || []).map((s) => `${c.name}: ${formatSecretText(s)}`)
  );
  const crimeList = realmChars.flatMap((c) =>
    (c.crimes || []).map((cr) => `${c.name} (${formatEnumPhrase(cr.label || cr.crimeType)})`)
  );
  const bastards = realmChars.filter((c) => (c.bastardIds?.length || 0) > 0 || c.role.includes('Bastard'));
  const copingChars = realmChars.filter((c) => Boolean(c.stressCopingMechanism));

  const realmPins = (world.mapPins || []).filter((p) => {
    if (!capital) return false;
    return Math.hypot(p.x - capital.x, p.y - capital.y) < 160;
  });

  const epigraph = existing?.epigraph || generateCharacterEpigraph(monarch, world, realm.id);

  const plates: CompendiumPlate[] = existing?.plates?.length
    ? existing.plates
    : [
        { type: 'heraldry', targetId: realm.id, caption: `Sovereign Achievement of ${realm.name}` },
        { type: 'region_map', targetId: realm.id, caption: `Survey Plate of ${realm.name} and Surrounding Marches` },
        { type: 'economy_chart', targetId: `realm:${realm.id}`, caption: `Exchequer Ledger of ${realm.name}` },
        { type: 'realm_diplomacy', targetId: `realm:${realm.id}`, caption: `Chancery Diplomatic Web of ${realm.name}` },
      ];

  const monarchHasSecret = Boolean(monarch?.darkSecret && monarch.darkSecret !== 'None');
  const spoilerBlocks: Array<{ title: string; markdown: string }> = [];
  if (monarchHasSecret || secretList.length > 0 || hooksHeld.length > 0) {
    spoilerBlocks.push({
      title: `Sealed Intelligence on ${realm.name}`,
      markdown: [
        monarchHasSecret ? `- **Crown Vulnerability**: ${monarch!.name} conceals *${monarch!.darkSecret}*` : '',
        ...secretList.slice(0, 3).map((s) => `- **Known Secret**: ${s}`),
        ...hooksHeld.slice(0, 3).map((h) => `- **Leverage (${h.type} Hook)**: Held over ${h.targetName} — ${h.reason}`),
      ]
        .filter(Boolean)
        .join('\n'),
    });
  }

  const findCultureRef = (cName?: string, cId?: string) =>
    (world.cultures || []).find((cu) => (cId && cu.id === cId) || (cName && cu.name.toLowerCase() === cName.toLowerCase()));
  const findReligionRef = (rName?: string, rId?: string) =>
    (world.religions || []).find((rl) => (rId && rl.id === rId) || (rName && rl.name.toLowerCase() === rName.toLowerCase()));
  const formatCultureLink = (cName: string, cId?: string) => {
    const cu = findCultureRef(cName, cId);
    return cu ? `[[lore_${cu.id}|${cu.name}]]` : cName;
  };
  const formatReligionLink = (rName: string, rId?: string) => {
    const rl = findReligionRef(rName, rId);
    return rl ? `[[lore_${rl.id}|${rl.name}]]` : rName;
  };

  const minorityCultures = Array.from(
    new Set(realmBurgs.map((b) => b.culture).filter((c) => c && c !== realm.culture))
  );
  const realmCulturesPhrase =
    minorityCultures.length > 0
      ? `${formatCultureLink(realm.culture, realm.cultureId)} (with ${minorityCultures.map((mc) => formatCultureLink(mc)).join(', ')} marcher minorities)`
      : formatCultureLink(realm.culture, realm.cultureId);
  const realmReligionPhrase = formatReligionLink(realm.religion, realm.religionId);

  let body = '';
  let summary = '';

  const suzerainRealm = realm.suzerainRealmId
    ? world.realms.find((r) => r.id === realm.suzerainRealmId)
    : undefined;
  const tributaryRealms = (world.realms || []).filter((r) => r.suzerainRealmId === realm.id);
  const tributaryNote = suzerainRealm
    ? ` Bound as a ${Math.round((realm.tributaryRatePct && realm.tributaryRatePct <= 1 ? realm.tributaryRatePct * 100 : (realm.tributaryRatePct || 22)))}% tributary to [[lore_${suzerainRealm.id}|${suzerainRealm.name}]]${
        realm.tributaryUntilYear ? ` until ${realm.tributaryUntilYear} AC` : ''
      }.`
    : tributaryRealms.length > 0
    ? ` Receives regular tribute from ${tributaryRealms.map((tr) => `[[lore_${tr.id}|${tr.name}]]`).join(', ')}.`
    : '';

  const allies = (realm.alliedRealmIds || [])
    .map((id) => world.realms.find((r) => r.id === id)?.name)
    .filter((n): n is string => Boolean(n));
  const enemies = (realm.enemyRealmIds || [])
    .map((id) => world.realms.find((r) => r.id === id)?.name)
    .filter((n): n is string => Boolean(n));
  const factionNames = (world.factions || [])
    .filter((f) => realmChars.some((c) => c.id === f.leaderId))
    .map((f) => f.name);
  const schemer = realmChars.find((c) => Boolean(c.activeScheme) || (c.darkSecret && c.darkSecret !== 'None'));

  const composedRealm = composeRealmNarrativeProse({
    realm,
    world,
    voice,
    monarch,
    capital,
    isExiledCourt,
    realmBurgsCount: realmBurgs.length,
    realmCountiesCount: realmCounties.length,
    totalPop,
    warsWon,
    builtWonders,
    realmCulturesPhrase,
    realmReligionPhrase,
    tributaryNote,
    allies,
    enemies,
    hooksHeldCount: hooksHeld.length,
    crimeList,
    copingChars,
    factionNames,
    bastardsCount: bastards.length,
    resolvedSoL,
    avgToolsPct,
    realmNodes,
    embargoedNames: embargoedNames.filter((n): n is string => Boolean(n)),
    famineBurgs,
    devastatedBurgs,
    bottleneckNotes,
    realmPinsCount: realmPins.length,
    firstPin: realmPins[0],
    schemer,
  });
  summary = composedRealm.summary;
  body = composedRealm.body_markdown;

  const rpt = realm.budget?.lastReport;
  const heirChar = monarch?.heirId ? world.characters.find((c) => c.id === monarch.heirId) : undefined;
  const councilCfg = getRealmCouncilConfiguration(realm, world);
  const councilRows = councilCfg.seats
    .map((seat) => {
      const holder = realmChars.find((c) => c.role === seat.office);
      const taskLabel =
        getCouncilTaskLabel(seat.office, realm.councilTasks?.[seat.office]) ||
        formatCouncilTaskLabel(realm.councilTasks?.[seat.office]);
      const originTag =
        seat.category === 'cultural'
          ? ' *(Cultural Seat)*'
          : seat.category === 'religious'
          ? ' *(Religious Seat)*'
          : '';
      return holder
        ? `| ${seat.localizedTitle}${originTag} | [[lore_${holder.id}|${formatCharacterDisplayName(holder)}]]${taskLabel ? ` — *${taskLabel}*` : ''} |`
        : null;
    })
    .filter(Boolean)
    .join('\n');

  const recentCouncilActions = (realm.councilLog || []).slice(-3).reverse();
  const councilDispatchesSection =
    recentCouncilActions.length > 0
      ? `\n\n### Recent ${councilCfg.traditionLabel} Dispatches\n${recentCouncilActions
          .map((entry) => {
            const co =
              (entry.councillorId ? world.characters.find((c) => c.id === entry.councillorId) : undefined) ||
              realmChars.find((c) => c.name.toLowerCase() === entry.councillorName.toLowerCase());
            const coRef = co ? `[[lore_${co.id}|${entry.councillorName}]]` : entry.councillorName;
            return `- **Year ${entry.year} AC** — *${entry.localizedTitle}* ${coRef} (${entry.taskLabel}): ${sanitizeChronicleText(entry.summary)}`;
          })
          .join('\n')}`
      : '';

  const seniorUnionRealm = realm.personalUnionWithRealmId
    ? world.realms.find((r) => r.id === realm.personalUnionWithRealmId)
    : undefined;
  const juniorUnionRealms = (world.realms || []).filter((r) => r.personalUnionWithRealmId === realm.id);
  const heresyBurgs = realmBurgs.filter((b) => b.hasHeresy);
  const cd = realm.clericalDossier;
  const ecclesiasticalNotes: string[] = [];
  if (cd?.isSchismatic) ecclesiasticalNotes.push('Sovereign Schism (Autocephalous Church)');
  else if (cd?.isExcommunicated) ecclesiasticalNotes.push(`Excommunicated until ${cd.excommunicatedUntilYear || world.currentYear} AC`);
  else if (realm.interdictUntilYear && realm.interdictUntilYear >= world.currentYear) {
    ecclesiasticalNotes.push(`Papal Interdict until ${realm.interdictUntilYear} AC`);
  }
  if (heresyBurgs.length > 0) {
    ecclesiasticalNotes.push(`Active Heresy in ${heresyBurgs.slice(0, 3).map((b) => `${b.name}${b.heresySectName ? ` (${b.heresySectName})` : ''}`).join(', ')}`);
  }
  const unionSummaryText = seniorUnionRealm
    ? `Junior partner in Personal Union under [[lore_${seniorUnionRealm.id}|${seniorUnionRealm.name}]]`
    : juniorUnionRealms.length > 0
    ? `Senior Crown over ${juniorUnionRealms.map((jr) => `[[lore_${jr.id}|${jr.name}]]`).join(', ')}`
    : '';

  const monarchMasteries = (monarch?.lifestyleState?.masteries || monarch?.lifestylePerks || [])
    .map((id) => MASTERY_BY_ID[id]?.name)
    .filter(Boolean);
  const realmScholars = (world.courtScholars || []).filter((s) => s.realmId === realm.id);
  const councilPol = evaluateRealmCouncilPolitics(realm, world, realmChars);

  const ledgerTable = `\n\n### ${councilCfg.traditionLabel} & Fiscal Register\n| Royal Office / Account | Current Standing |\n| :--- | :--- |\n| Sovereign | ${monarch ? `[[lore_${monarch.id}|${formatCharacterDisplayName(monarch)}]]` : 'Interregnum'} |\n| Designated Heir | ${heirChar ? `[[lore_${heirChar.id}|${formatCharacterDisplayName(heirChar)}]]` : 'Unclaimed'} |\n${councilRows ? `${councilRows}\n` : ''}| Crown Treasury & Debt | ${Math.round(realm.treasury || 0).toLocaleString()}g vault · ${Math.round(realm.budget?.domesticDebtOwed || 0).toLocaleString()}g domestic debt |\n| Monthly Fiscal Balance | ${rpt ? `${rpt.netBalance >= 0 ? '+' : ''}${Math.round(rpt.netBalance)}g/mo (Tax Policy: ${realm.budget?.taxPolicy || 'Normal'})` : `Tax Policy: ${realm.budget?.taxPolicy || 'Normal'}`} |\n| Succession & Crown Authority | ${realm.realmLaws?.succession || realm.successionLaw || 'Primogeniture'} · ${realm.realmLaws?.authority || 'Limited'}${realm.realmLaws?.censorship ? ' · Crown Press Censorship' : ''} |${
    monarchMasteries.length > 0 ? `\n| Sovereign Masteries | ${monarchMasteries.join(', ')} |` : ''
  }${
    realmScholars.length > 0
      ? `\n| Retained Court Scholars | ${realmScholars.map((s) => {
          const sc = s.characterId ? world.characters.find((c) => c.id === s.characterId) : undefined;
          const scRef = sc ? `[[lore_${sc.id}|${s.name}]]` : s.name;
          return `${scRef} (${s.discipline}, ${Math.round(s.annualStipend)}g/yr)`;
        }).join('; ')} |`
      : ''
  }${
    councilPol.meritocraticCouncilors > 0
      ? `\n| Council Meritocracy | ${plural(councilPol.meritocraticCouncilors, 'lowborn seat')} (+${councilPol.adminEfficiencyBonusPct}% Admin · Aristocratic Friction ${councilPol.aristocraticFrictionScore}/40) |`
      : ''
  }${
    unionSummaryText ? `\n| Personal Union | ${unionSummaryText} |` : ''
  }${
    ecclesiasticalNotes.length > 0 ? `\n| Canon Law & Orthodoxy | ${ecclesiasticalNotes.join(' · ')} |` : ''
  }${councilDispatchesSection}`;

  const burgRosterRows = [...realmBurgs]
    .sort((a, b) => (b.population || 0) - (a.population || 0))
    .slice(0, 6)
    .map(
      (b) =>
        `| [[lore_${b.id}|${b.name}]]${b.isCapital ? ' ★' : ''} | ${b.type} | ${b.population.toLocaleString()} | ${b.tradeGood} | ${(b.standardOfLiving ?? 1).toFixed(2)} | ${b.foodSecurity || 'SECURE'} |`
    );
  const burgTable =
    burgRosterRows.length > 0
      ? `\n\n### Principal Crown Settlements\n| Settlement | Class | Population | Staple | SoL | Granary |\n| :--- | :--- | ---: | :--- | ---: | :--- |\n${burgRosterRows.join('\n')}`
      : '';

  body += `${ledgerTable}${burgTable}`;

  const realmHistory = (world.history || [])
    .filter((ev) => {
      if (
        ev.id.startsWith('hist_birth') ||
        ev.id.startsWith('hist_coming_of_age') ||
        ev.id.startsWith('hist_arrival') ||
        ev.id.startsWith('hist_travel')
      ) {
        return false;
      }
      if (ev.realmId === realm.id) return true;
      if (
        ev.warRecord &&
        (ev.warRecord.attackerRealmId === realm.id || ev.warRecord.defenderRealmId === realm.id)
      ) {
        return true;
      }
      return Boolean(
        (ev.title && ev.title.includes(realm.name)) ||
          (capital?.name && ev.title && ev.title.includes(capital.name))
      );
    })
    .slice(0, 5);

  if (realmHistory.length > 0) {
    const annalsHeading = voice === 'spymaster_dossier' ? 'Intelligence Digest' : 'Realm Annals';
    const annalsLines = realmHistory
      .map((ev) => `- **Year ${ev.year} AC** — *${ev.title}*: ${formatChronicleEventDescription(ev, voice)}`)
      .join('\n');
    body += `\n\n### ${annalsHeading}\n${annalsLines}`;
  }

  return { summary, body_markdown: body, epigraph, isSecret: false, spoilerBlocks, plates };
}

function synthesizeBurgChapter(
  burg: Burg,
  world: WorldState,
  voice: CompendiumVoice,
  existing?: LoreEntity
): {
  summary: string;
  body_markdown: string;
  epigraph?: string;
  isSecret: boolean;
  spoilerBlocks: Array<{ title: string; markdown: string }>;
  plates: CompendiumPlate[];
} {
  const realm = world.realms.find((r) => r.id === burg.stateId);
  const owner = world.characters.find((c) => c.id === burg.ownerId);
  const bm = (world.economy?.burgMarkets || world.burgMarkets || {})[burg.id];
  const { surpluses, bottlenecks, toolsRate } = topMarketFlows(bm);
  const bp = getSettlementBlueprint(burg.type);

  const builtNames: string[] = [];
  for (const slot of bp.slots) {
    const st = burg.buildingSlots?.[slot.id];
    if (st && st.level > 0) {
      const def = slot.levels[Math.min(st.level - 1, slot.levels.length - 1)];
      if (def) builtNames.push(`${def.name}${st.dilapidated ? ' (Dilapidated)' : ''}`);
    }
  }

  const plates: CompendiumPlate[] = existing?.plates?.length
    ? existing.plates
    : [
        { type: 'city_plan', targetId: burg.id, caption: `Surveyed Urban Plan & District Legend of ${burg.name}` },
        { type: 'economy_chart', targetId: `burg:${burg.id}`, caption: `Commodity Flow & Market Ledger of ${burg.name}` },
        ...(burg.coatOfArms ? [{ type: 'heraldry' as const, targetId: burg.id, caption: `Civic Seal of ${burg.name}` }] : []),
      ];

  const epigraph =
    existing?.isLocked && existing.epigraph
      ? existing.epigraph
      : burg.isCapital && owner
      ? generateCharacterEpigraph(owner, world, `cap_${burg.id}`)
      : generateSettlementEpigraph(burg, realm, world);

  let summary = '';
  let body = '';

  const burgCult = (world.cultures || []).find(
    (c) => (burg.cultureId && c.id === burg.cultureId) || c.name.toLowerCase() === (burg.culture || '').toLowerCase()
  );
  const burgCultureLink = burgCult ? `[[lore_${burgCult.id}|${burgCult.name}]]` : burg.culture;

  const composedBurg = composeBurgNarrativeProse({
    burg,
    realm,
    owner,
    world,
    voice,
    burgCultureLink,
    builtNames,
    surpluses,
    bottlenecks,
    toolsRate,
  });
  summary = composedBurg.summary;
  body = composedBurg.body_markdown;

  const marketRows = bm?.markets
    ? Object.values(bm.markets)
        .sort((a, b) => Math.abs(b.monthlyProduction - b.monthlyConsumption) - Math.abs(a.monthlyProduction - a.monthlyConsumption))
        .slice(0, 6)
        .map((m) => {
          const delta = m.monthlyProduction - m.monthlyConsumption;
          return `| ${m.commodity} | ${m.monthlyProduction.toFixed(1)} | ${m.monthlyConsumption.toFixed(1)} | ${delta >= 0 ? '+' : ''}${delta.toFixed(1)} | ${m.currentPrice.toFixed(1)}g | ${Math.round((m.throughputRate ?? 1) * 100)}% |`;
        })
    : [];
  if (marketRows.length > 0) {
    body += `\n\n### Municipal Market Exchange\n| Commodity | Supply/mo | Demand/mo | Balance | Price | Flow |\n| :--- | ---: | ---: | ---: | ---: | ---: |\n${marketRows.join('\n')}`;
  }

  const adoptedTechNames = (burg.adoptedTechIds || [])
    .map((id) => TECH_BY_ID[id]?.name)
    .filter(Boolean) as string[];
  const activeInnovations = Object.values(burg.innovationProgress || {})
    .sort((a, b) => b.progress - a.progress)
    .slice(0, 3)
    .map((p) => `${TECH_BY_ID[p.techId]?.name || formatEnumPhrase(p.techId)} (${Math.round(p.progress)}%)`);
  if (adoptedTechNames.length > 0 || activeInnovations.length > 0) {
    body += `\n\n### Guild Crafts & Technological Adoption${
      adoptedTechNames.length > 0 ? `\n- **Adopted Techniques:** ${adoptedTechNames.join(', ')}` : ''
    }${
      activeInnovations.length > 0 ? `\n- **Workshops in Progress:** ${activeInnovations.join(', ')}` : ''
    }`;
  }

  const burgEvents = (world.history || [])
    .filter((ev) => {
      if (
        ev.id.startsWith('hist_birth') ||
        ev.id.startsWith('hist_coming_of_age') ||
        ev.id.startsWith('hist_travel') ||
        ev.id.startsWith('hist_arrival')
      ) {
        return false;
      }
      return (
        ev.meta?.burgId === burg.id ||
        Boolean(ev.title && ev.title.includes(burg.name)) ||
        Boolean(ev.description && ev.description.includes(burg.name))
      );
    })
    .slice(0, 4);

  if (burgEvents.length > 0) {
    const burgLines = burgEvents
      .map((ev) => `- **Year ${ev.year} AC** — *${ev.title}*: ${formatChronicleEventDescription(ev, voice)}`)
      .join('\n');
    body += `\n\n### Civic Chronicles\n${burgLines}`;
  }

  return {
    summary,
    body_markdown: body,
    epigraph,
    isSecret: false,
    spoilerBlocks: owner?.darkSecret && owner.darkSecret !== 'None'
      ? [{ title: `Governor's Secret (${owner.name})`, markdown: `${owner.name} conceals *${owner.darkSecret}*.` }]
      : [],
    plates,
  };
}

function synthesizeCharacterChapter(
  char: Character,
  world: WorldState,
  voice: CompendiumVoice,
  existing?: LoreEntity
): {
  summary: string;
  body_markdown: string;
  epigraph?: string;
  isSecret: boolean;
  spoilerBlocks: Array<{ title: string; markdown: string }>;
  plates: CompendiumPlate[];
} {
  const realm = world.realms.find((r) => r.id === char.realmId);
  const spouse = char.spouseId ? world.characters.find((c) => c.id === char.spouseId) : undefined;
  const heir = char.heirId ? world.characters.find((c) => c.id === char.heirId) : undefined;
  const traits = getTraitSummaryText(char);
  const displayName = formatCharacterDisplayName(char);
  const epigraph = existing?.epigraph || generateCharacterEpigraph(char, world, 'persona');

  const isCharInScope = (id: string | undefined) => Boolean(id && world.characters.some((c) => c.id === id));
  const charLink = (c: Character | undefined): string => {
    if (!c) return '';
    const dName = formatCharacterDisplayName(c);
    return `[[lore_${c.id}|${dName}]]`;
  };
  const houseClean = sanitizeHouseName(char.houseName);
  const houseLabel = formatHouseLabel(houseClean);
  const houseLink = houseClean
    ? `[[${getHouseChapterId(houseClean)}|${houseLabel || `House ${houseClean}`}]]`
    : '';
  const realmLink = realm ? `[[lore_${realm.id}|${realm.name}]]` : 'the Realm';
  const charCounty = char.countyId ? (world.counties || []).find((co) => co.id === char.countyId) : undefined;
  const charCultureName = charCounty?.culture || realm?.culture || '';
  const charCulture = (world.cultures || []).find(
    (cu) =>
      (charCounty?.cultureId && cu.id === charCounty.cultureId) ||
      (realm?.cultureId && cu.id === realm.cultureId) ||
      cu.name.toLowerCase() === charCultureName.toLowerCase()
  );
  const charCultureLink = charCulture ? `[[lore_${charCulture.id}|${charCulture.name}]]` : charCultureName || 'Regional Folkway';
  const charReligionName = charCounty?.religion || realm?.religion || '';
  const charReligion = (world.religions || []).find(
    (rl) =>
      (charCounty?.religionId && rl.id === charCounty.religionId) ||
      (realm?.religionId && rl.id === realm.religionId) ||
      rl.name.toLowerCase() === charReligionName.toLowerCase()
  );
  const charReligionLink = charReligion ? `[[lore_${charReligion.id}|${charReligion.name}]]` : charReligionName || 'Ancestral Faith';

  const hasSecret = Boolean(char.darkSecret && char.darkSecret !== 'None');
  const secretIsPublic = Boolean(char.darkSecretRevealed || (hasSecret && (char.knownSecrets || []).includes(char.darkSecret!)));
  const plates: CompendiumPlate[] = existing?.plates?.length
    ? existing.plates
    : [
        { type: 'heraldry', targetId: char.id, caption: `Personal Achievement of ${displayName}` },
        { type: 'pedigree', targetId: char.id, caption: houseLabel ? `Three-Generation Lineage of ${houseLabel}` : `Personal Pedigree of ${displayName}` },
      ];

  const memories = (char.memories || []).slice(0, 5);
  const hooksHeld = char.hooksHeld || [];
  const crimes = char.crimes || [];
  const father = isCharInScope(char.knownFatherId)
    ? world.characters.find((c) => c.id === char.knownFatherId)
    : undefined;
  const mother = isCharInScope(char.motherId)
    ? world.characters.find((c) => c.id === char.motherId)
    : undefined;
  const personalAnnals = (world.history || [])
    .filter((ev) => ev.primaryActorId === char.id || ev.secondaryActorId === char.id)
    .slice(0, 5);

  const spoilerLines = [
    hasSecret ? `- **Hidden Vulnerability**: ${char.darkSecret}` : '',
    char.activeScheme ? `- **Active Scheme**: Plotting ${char.activeScheme.type} against ${char.activeScheme.targetName} (${char.activeScheme.motive})` : '',
    ...hooksHeld.slice(0, 3).map((h) => `- **Blackmail Hook**: ${h.type} leverage over ${h.targetName} (${h.reason})`),
  ].filter(Boolean);
  const spoilerBlocks: Array<{ title: string; markdown: string }> =
    spoilerLines.length > 0
      ? [{ title: 'Private Truths & Dark Secret', markdown: spoilerLines.join('\n') }]
      : [];

  const memoriesText =
    memories.length > 0
      ? `\n\n### Remembered Milestones\n${memories
          .map((m) => `- **Year ${m.year} AC** — *${m.label}*: ${stripMechanicsForVoice(m.detail, voice)}`)
          .join('\n')}`
      : '';
  const annalsHeading =
    voice === 'spymaster_dossier'
      ? 'Intelligence Corroboration'
      : voice === 'guild_almanac'
      ? 'Recorded Fiscal & Public Acts'
      : voice === 'dm_gazetteer'
      ? 'Recent Exploits for Rumors'
      : 'Chronicle Appearances';
  const annalsSlice = voice === 'dm_gazetteer' ? personalAnnals.slice(0, 3) : personalAnnals;
  const annalsText =
    annalsSlice.length > 0
      ? `\n\n### ${annalsHeading}\n${annalsSlice
          .map((ev) => `- **Year ${ev.year} AC** — *${ev.title}*: ${formatChronicleEventDescription(ev, voice)}`)
          .join('\n')}`
      : '';

  const { summary, body_markdown: body } = composeCharacterBiographyProse({
    char,
    world,
    voice,
    displayName,
    traits,
    realmLink,
    houseLink,
    houseLabel,
    realmName: realm?.name || 'Independent',
    cultureLink: charCultureLink || 'Regional Folkway',
    religionLink: charReligionLink || 'Ancestral Faith',
    fatherLink: father ? charLink(father) : undefined,
    motherLink: mother ? charLink(mother) : undefined,
    spouseLink: spouse ? charLink(spouse) : undefined,
    heirLink: heir ? charLink(heir) : undefined,
    burgsOwned: world.burgs.filter((b) => b.ownerId === char.id),
    memoriesText,
    annalsText,
    hasSecret,
    secretIsPublic,
    hooksHeld,
    crimesText: crimes.map((cr) => formatEnumPhrase(cr.label || cr.crimeType)).join(', '),
  });

  const councilSeat = realm
    ? getRealmCouncilConfiguration(realm, world).seats.find((s) => s.office === char.role)
    : undefined;
  const seatMandate =
    councilSeat && realm
      ? getCouncilTaskLabel(councilSeat.office, realm.councilTasks?.[councilSeat.office] || councilSeat.def.defaultTask)
      : undefined;
  const regentChar = char.regentId ? world.characters.find((c) => c.id === char.regentId) : undefined;
  const wards = world.characters.filter((c) => c.isAlive !== false && c.regentId === char.id);
  const charFactions = (world.factions || []).filter(
    (f) => f.leaderId === char.id || (f.members || []).includes(char.id)
  );
  const sponsoredBills = [
    ...(world.pendingBills || []),
    ...(world.legislativeHistory || []),
  ].filter((b) => b.proposerId === char.id);
  const votedBills = (world.pendingBills || [])
    .map((b) => ({ b, v: b.votes.find((vt) => vt.voterId === char.id) }))
    .filter((x) => Boolean(x.v));
  const scholarEntry = (world.courtScholars || []).find((s) => s.characterId === char.id);

  const govLines: string[] = [];
  if (realm && realm.rulerId === char.id) {
    govLines.push(`- **Sovereign Seat**: Crown ruler of ${realmLink} (${realm.realmLaws?.succession || realm.successionLaw || 'Primogeniture'} · ${realm.realmLaws?.authority || 'Limited'} Authority).`);
  }
  if (councilSeat && realm) {
    govLines.push(`- **Privy Council Office**: Seated as **${councilSeat.localizedTitle}** of ${realmLink}${seatMandate ? ` (*${seatMandate}*)` : ''}.`);
  }
  if (regentChar) {
    govLines.push(`- **Regency Guardianship**: Crown authority exercised under Regent ${charLink(regentChar)} of ${realmLink}.`);
  }
  if (wards.length > 0) {
    govLines.push(`- **Acting Regent**: Exercises regency over ${wards.map((w) => charLink(w)).join(', ')} in ${realmLink}.`);
  }
  if (scholarEntry) {
    govLines.push(`- **Patronage Office**: Retained Court Scholar in **${scholarEntry.discipline}** (${Math.round(scholarEntry.annualStipend)}g/yr) serving ${realmLink}.`);
  }
  if (charFactions.length > 0) {
    govLines.push(`- **Court Factions**: ${charFactions.map((f) => `${f.leaderId === char.id ? 'Leads' : 'Member of'} **${f.name}**`).join('; ')}.`);
  }
  if (sponsoredBills.length > 0) {
    govLines.push(`- **Sponsored Statutes**: ${sponsoredBills.slice(0, 4).map((b) => `**${b.title}** (${b.status}, ${Math.round((b.ayePct || 0) * 100)}% Aye)`).join('; ')}.`);
  }
  if (votedBills.length > 0) {
    govLines.push(`- **Council Docket Votes**: ${votedBills.slice(0, 4).map(({ b, v }) => `**${b.title}** (${v!.vote})`).join('; ')}.`);
  }
  const enrichedBody =
    govLines.length > 0
      ? `${body}\n\n### Council Standing & Legislative Record\n${govLines.join('\n')}`
      : body;

  return {
    summary,
    body_markdown: enrichedBody,
    epigraph,
    isSecret: existing?.isSecret ?? false,
    spoilerBlocks,
    plates,
  };
}

function synthesizeHouseChapter(
  house: HouseProfile,
  world: WorldState,
  voice: CompendiumVoice,
  existing?: LoreEntity
): {
  summary: string;
  body_markdown: string;
  epigraph?: string;
  isSecret: boolean;
  spoilerBlocks: Array<{ title: string; markdown: string }>;
  plates: CompendiumPlate[];
} {
  const head = house.head || house.livingMembers[0] || house.ancestors[0];
  const realm = world.realms.find((r) => r.id === house.primaryRealmId);
  const realmLink = realm ? `[[lore_${realm.id}|${realm.name}]]` : house.primaryRealmName || 'the Borderlands';
  const houseDisplayLabel = safeHouseHeading(house.houseName);
  const epigraph =
    existing?.epigraph ||
    (house.motto ? `"${house.motto}" — Motto of ${houseDisplayLabel}` : generateCharacterEpigraph(head, world, house.houseName));

  const plates: CompendiumPlate[] = existing?.plates?.length
    ? existing.plates
    : head
    ? [
        { type: 'heraldry', targetId: head.id, caption: `Heraldic Achievement of ${houseDisplayLabel}` },
        { type: 'pedigree', targetId: head.id, caption: `Dynastic Stem of ${houseDisplayLabel}` },
      ]
    : realm
    ? [{ type: 'heraldry', targetId: realm.id, caption: `Banner Associated with ${houseDisplayLabel}` }]
    : [];

  const livingLinks = house.livingMembers
    .slice(0, 8)
    .map((m) => `- **[[lore_${m.id}|${formatCharacterDisplayName(m)}]]** — ${m.role}, Age ${m.age} (${(m.prestige || 0).toLocaleString()} Prestige)`)
    .join('\n');
  const ancestorLinks = house.ancestors
    .slice(-6)
    .reverse()
    .map((a) => `- **[[lore_${a.id}|${formatCharacterDisplayName(a)}]]** — ${a.birthYear ?? '?'}–${a.deathYear ?? '?'} AC${a.causeOfDeath ? ` (${a.causeOfDeath})` : ''}`)
    .join('\n');
  const allyLinks = house.maritalAllianceHouses
    .slice(0, 6)
    .map((ah) => `[[${getHouseChapterId(ah)}|${safeHouseHeading(ah)}]]`)
    .join(', ');
  const claimLines = house.ancestralClaims
    .slice(0, 5)
    .map((cl) => `- **${cl.holdingName}** (held by ${cl.currentOwnerRealmName}) — pressed by [[lore_${cl.claimant.id}|${formatCharacterDisplayName(cl.claimant)}]]`)
    .join('\n');

  const houseEvents = (world.history || [])
    .filter((ev) => {
      if (ev.meta?.houseName && sanitizeHouseName(ev.meta.houseName).toLowerCase() === house.houseName.toLowerCase()) {
        return true;
      }
      const actor = ev.primaryActorId ? world.characters.find((c) => c.id === ev.primaryActorId) : undefined;
      return Boolean(actor && sanitizeHouseName(actor.houseName).toLowerCase() === house.houseName.toLowerCase());
    })
    .slice(0, 5);

  const memberSecrets = house.livingMembers
    .filter((m) => m.darkSecret && m.darkSecret !== 'None')
    .slice(0, 4)
    .map((m) => `- **[[lore_${m.id}|${formatCharacterDisplayName(m)}]]**: *${m.darkSecret}*`);
  const spoilerBlocks =
    memberSecrets.length > 0
      ? [{ title: `Sealed Secrets of ${houseDisplayLabel}`, markdown: memberSecrets.join('\n') }]
      : [];

  let summary = `${house.powerTier} of ${house.primaryRealmName || 'Independent Marches'} · ${house.livingMembers.length} Living, ${house.ancestors.length} Ancestors · Influence ${house.influenceScore}/100.`;
  let body = '';

  const isExtinctHouse = house.livingMembers.length === 0;
  if (voice === 'royal_chronicler') {
    body = `### Lineage, Crest & Authority\n${
      isExtinctHouse
        ? `Though now fallen silent in the living rolls, **${houseDisplayLabel}** (*"${house.motto}"*) once commanded ${house.totalPrestige.toLocaleString()} cumulative prestige across ${realmLink}, leaving ${house.ancestors.length} honored scions in abbey memory.`
        : `Sworn to the ancient words *"${house.motto}"*, **${houseDisplayLabel}** endures as ${indefiniteArticle(house.powerTier)} **${house.powerTier}** within ${realmLink}, holding ${house.totalPrestige.toLocaleString()} dynastic prestige across ${joinOxford([
            plural(house.heldRealmIds.length, 'crown'),
            plural(house.heldCountyIds.length, 'shire'),
            plural(house.heldBurgIds.length, 'chartered burg'),
          ])}.`
    }${
      head ? ` House seniority rests with [[lore_${head.id}|${formatCharacterDisplayName(head)}]] (${head.role}).` : ''
    }${
      allyLinks ? ` Ties of blood and wedlock weave the house into the fortunes of ${allyLinks}.` : ''
    }\n\n### Living Scions\n${livingLinks || '- No living direct scions remain on the active roll.'}${
      ancestorLinks ? `\n\n### Honored Ancestors\n${ancestorLinks}` : ''
    }${
      claimLines ? `\n\n### Hereditary & Ancestral Claims\n${claimLines}` : ''
    }`;
  } else if (voice === 'spymaster_dossier') {
    body = `### Leverage, Ties & Vulnerabilities\nCarrying an influence rating of **${house.influenceScore}/100** (${house.negotiatingPower >= 0 ? '+' : ''}${house.negotiatingPower} council leverage; ${house.marriageAppeal}/100 marriage appeal), **${houseDisplayLabel}** exerts quiet reach through ${realmLink}.${
      allyLinks ? ` Interlocked marriages with ${allyLinks} make direct moves expensive without allies noticing.` : ' Thin marriage alliances abroad leave the house exposed during a succession scare.'
    }\n\n### Key Figures on File\n${livingLinks || '- Line extinct in living memory—only contested debts and cadet rumors survive.'}${
      claimLines ? `\n\n### Contested Titles & Pretexts\n${claimLines}` : ''
    }`;
  } else if (voice === 'guild_almanac') {
    const heldBurgs = world.burgs
      .filter((b) => house.heldBurgIds.includes(b.id))
      .slice(0, 6)
      .map((b) => `[[lore_${b.id}|${b.name}]] (${b.tradeGood})`)
      .join(', ');
    body = `### Patronage, Fiefs & Credit\n**${houseDisplayLabel}** (*"${house.motto}"*) underwrites commercial tolls across ${realmLink}, holding direct seigneurial rights over ${
      heldBurgs || plural(house.heldCountyIds.length, 'rural shire')
    }. Marriage contracts carry an exchange appeal of **${house.marriageAppeal}/100**, reflecting ${house.totalPrestige >= 500 ? 'solid dowry backing and reliable road protection' : 'modest provincial credit'}.\n\n### Living Patrons & Heirs\n${livingLinks || '- Estates presently in regency or crown escheat.'}`;
  } else {
    body = `### Table Lore & Quest Hooks\nBearing the crest and motto *"${house.motto}"*, **${houseDisplayLabel}** (${house.powerTier}) serves naturally as a high-stakes patron, creditor, or bitter rival in ${realmLink}.${
      claimLines ? `\n\n### Active Title Disputes\n${claimLines}` : ''
    }\n\n### Notable Members\n${livingLinks || ancestorLinks || '- Flooded crypts, cracked effigies, and lost patents await tomb-delvers.'}`;
  }

  if (house.cadetRecord || house.parentDynasty) {
    const cr = house.cadetRecord;
    const parentLink = house.parentDynasty
      ? `[[${getHouseChapterId(house.parentDynasty)}|${safeHouseHeading(house.parentDynasty)}]]`
      : 'a senior house';
    const connLink = house.connectedHouse
      ? ` & [[${getHouseChapterId(house.connectedHouse)}|${safeHouseHeading(house.connectedHouse)}]]`
      : '';
    const founderLabel = cr?.founderId
      ? `[[lore_${cr.founderId}|${cr.founderName || 'its founder'}]]`
      : cr?.founderName || 'a junior noble scion';
    const originStory = cr?.formationSummary
      ? cr.formationSummary.replace(/\b(of\s+(?:House|Guildhouse|Syndicate|Order of|League of)\s+[A-Za-z'’ -]+?)\s+\1\b/gi, '$1')
      : `Chartered${cr?.foundedYear ? ` in ${cr.foundedYear} AC` : ''} by ${founderLabel} from ${parentLink}${connLink}${cr?.seatName ? ` at ${cr.seatName}` : ''}${cr?.formationCause ? ` via ${cr.formationCause}` : ''}.`;
    body += `\n\n### Cadet Branch Origins & Founding Charter\n${originStory}`;
  }

  if (house.childCadetBranches.length > 0) {
    const cadetBullets = house.childCadetBranches
      .map((cb) => {
        if (cb.formationSummary) {
          const cleanSummary = cb.formationSummary.replace(/\b(of\s+House\s+[A-Za-z'’ -]+?)\s+\1\b/gi, '$1');
          return `- **[[${getHouseChapterId(cb.name)}|${safeHouseHeading(cb.name)}]]**: ${cleanSummary}`;
        }
        const founderStr = cb.founderId ? `[[lore_${cb.founderId}|${cb.founderName || 'Noble Scion'}]]` : cb.founderName || 'Noble Scion';
        return `- **[[${getHouseChapterId(cb.name)}|${safeHouseHeading(cb.name)}]]**${cb.foundedYear ? ` (${cb.foundedYear} AC)` : ''} — *${cb.formationCause || 'Cadet Enfeoffment'}*, founded by ${founderStr}${cb.seatName ? ` at ${cb.seatName}` : ''}.`;
      })
      .join('\n');
    body += `\n\n### Junior Cadet Lines\n${cadetBullets}`;
  }

  const rollMembers = [...house.livingMembers, ...house.ancestors.slice(-4).reverse()].slice(0, 10);
  if (rollMembers.length > 0) {
    const rollRows = rollMembers.map((m) => {
      const spanText =
        m.isAlive !== false ? `${m.age} yrs` : `${m.birthYear ?? '?'}–${m.deathYear ?? '?'} AC`;
      const statText = m.isAlive !== false ? 'Living' : m.causeOfDeath || 'Deceased';
      return `| [[lore_${m.id}|${formatCharacterDisplayName(m)}]] | ${m.role} | ${spanText} | ${(m.prestige || 0).toLocaleString()} | ${statText} |`;
    });
    body += `\n\n### Dynastic Roll\n| Scion | Style & Role | Life Span | Prestige | Status |\n| :--- | :--- | :--- | ---: | :--- |\n${rollRows.join('\n')}`;
  }

  const activeHouseFeuds = (world.houseFeuds || []).filter(
    (f) =>
      f.active !== false &&
      (f.houseA.toLowerCase() === house.houseName.toLowerCase() ||
        f.houseB.toLowerCase() === house.houseName.toLowerCase())
  );
  if (activeHouseFeuds.length > 0) {
    const feudBullets = activeHouseFeuds
      .map((f) => {
        const foe = f.houseA.toLowerCase() === house.houseName.toLowerCase() ? f.houseB : f.houseA;
        return `- **[[${getHouseChapterId(foe)}|${safeHouseHeading(foe)}]]** (Since ${f.originYear} AC · Barring Marriage · Severity ${Math.round(f.severity)}/100): *${f.reason}*`;
      })
      .join('\n');
    body += `\n\n### Sworn Blood Feuds\n${feudBullets}`;
  }

  if (houseEvents.length > 0) {
    body += `\n\n### House Annals\n${houseEvents
      .map((ev) => `- **Year ${ev.year} AC** — *${ev.title}*: ${formatChronicleEventDescription(ev, voice)}`)
      .join('\n')}`;
  }

  return {
    summary,
    body_markdown: body,
    epigraph,
    isSecret: existing?.isSecret ?? false,
    spoilerBlocks,
    plates,
  };
}

function synthesizeWarChronicleChapter(
  war: WarChronicleData,
  voice: CompendiumVoice
): { summary: string; body_markdown: string; epigraph?: string } {
  const span = war.endYear ? `${war.startYear}–${war.endYear} AC` : `${war.startYear}–Ongoing`;
  const allWarDispatches = war.chapters || [];
  const omittedCount = Math.max(0, allWarDispatches.length - 16);
  const dispatches = [
    ...allWarDispatches.slice(0, 16).map((ch) => {
      const prose = stripMechanicsForVoice(ch.summary, voice).replace(/\n+/g, ' ');
      return `- **Year ${ch.year} AC · ${ch.title}**: ${prose}`;
    }),
    ...(omittedCount > 0 ? [`- *(${omittedCount} additional dispatches omitted for brevity.)*`] : []),
  ].join('\n');

  const summary = `${war.attackerRealmName} vs. ${war.defenderRealmName} (${span}) · ${plural(war.battlesFought, 'battle')} · ${war.totalCasualties.toLocaleString()} casualties.`;

  const warTable = `\n\n### Campaign Ledger\n| Campaign Record | Chronicled Fact |\n| :--- | :--- |\n| Belligerents | [[lore_${war.attackerRealmId}|${war.attackerRealmName}]] vs. [[lore_${war.defenderRealmId}|${war.defenderRealmName}]] |\n| Field Commanders | ${war.attackerLeaderName} vs. ${war.defenderLeaderName} |\n| Casus Belli | ${war.casusBelli} |\n| Duration & Battles | ${span} · ${plural(war.battlesFought, 'pitched engagement')} |\n| Recorded Casualties | ${war.totalCasualties.toLocaleString()} fallen |\n| Outcome | **${war.status}**${war.territoryChanged ? ` (${war.territoryChanged})` : ''} |`;

  let lead = '';
  if (voice === 'royal_chronicler') {
    lead = `### Campaign Narrative\nCalled to arms under *${war.casusBelli}*, **${war.attackerLeaderName}** of ${war.attackerRealmName} marched against **${war.defenderLeaderName}** of ${war.defenderRealmName} across ${span}. Through ${plural(war.battlesFought, 'recorded engagement')}, grinding siege lines, and ${war.totalCasualties.toLocaleString()} fallen, the war concluded as **${war.status}**.${war.territoryChanged ? ` Borders shifted decisively: **${war.territoryChanged}**.` : ''}${war.treatySummary ? `\n\n> ${stripMechanicsForVoice(war.treatySummary, voice)}` : ''}`;
  } else if (voice === 'spymaster_dossier') {
    lead = `### Behind the Banners\nThough official heralds cited *${war.casusBelli}*, back-channel dispatches between ${war.attackerRealmName} and ${war.defenderRealmName} exposed deep succession anxieties, bribed gatekeepers, and exhausted levies. ${war.totalCasualties.toLocaleString()} corpses bought: **${war.territoryChanged || war.status}**.${war.treatySummary ? `\n\n> *Treaty Subtext:* ${stripMechanicsForVoice(war.treatySummary, voice)}` : ''}`;
  } else if (voice === 'guild_almanac') {
    lead = `### Logistics & War Cost\nAcross ${plural(war.battlesFought, 'engagement')} (${span}), war requisitioning drained ironware, horses, river barges, and grain corridors between ${war.attackerRealmName} and ${war.defenderRealmName}, leaving **${war.totalCasualties.toLocaleString()} lost** to steel and camp sickness. Outcome: **${war.territoryChanged || war.status}**.`;
  } else {
    lead = `### Campaign Aftermath & Adventure Seeds\nScars of **${war.warTitle}** (${span}) still mark border bridges, burnt keep-baileys, and half-collapsed siege trenches between ${war.attackerRealmName} and ${war.defenderRealmName}. Deserters, unburied war-banners, and contested patents of nobility linger near old battlefields.`;
  }

  return {
    summary,
    body_markdown: `${lead}${warTable}\n\n### Campaign Dispatches & Battle Accounts\n${dispatches || '- Frontier mobilization recorded in royal muster rolls.'}`,
  };
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function stripRealmPrefix(name: string): string {
  return name
    .replace(
      /^(?:High Kingdom of|Kingdom of|High Realm of|Archduchy of|Grand Duchy of|Duchy of|Principality of|Empire of|Republic of|Free City of|Theocracy of)\s+/i,
      ''
    )
    .trim();
}

interface CrossLinkCandidate {
  id: string;
  term: string;
  lower: string;
}

interface CrossLinkMatcher {
  lookup: Map<string, string>;
  aliasesLowerById: Map<string, Set<string>>;
  candidatesByTerm: Map<string, CrossLinkCandidate>;
  combinedRegexes: RegExp[];
}

function buildCrossLinkMatcher(
  targets: Array<{ id: string; name: string; aliases: string[]; isCharacter?: boolean }>
): CrossLinkMatcher {
  const lookup = new Map<string, string>();
  const aliasesLowerById = new Map<string, Set<string>>();
  const termOwnerCount = new Map<string, number>();

  for (const t of targets) {
    lookup.set(t.id.toLowerCase(), t.id);
    const nameLower = t.name.toLowerCase();
    lookup.set(nameLower, t.id);
    const strippedId = t.id.replace(/^lore_/i, '').toLowerCase();
    if (!lookup.has(strippedId)) lookup.set(strippedId, t.id);

    const aliasSet = new Set<string>([nameLower]);
    const uniqTermsForCount = new Set<string>([t.name.trim().toLowerCase()]);
    for (const a of t.aliases) {
      const aLower = a.toLowerCase();
      if (!lookup.has(aLower)) lookup.set(aLower, t.id);
      aliasSet.add(aLower);
      uniqTermsForCount.add(a.trim().toLowerCase());
    }
    aliasesLowerById.set(t.id, aliasSet);

    for (const termLower of uniqTermsForCount) {
      if (termLower.length < 4) continue;
      termOwnerCount.set(termLower, (termOwnerCount.get(termLower) || 0) + 1);
    }
  }

  const candidateTerms: CrossLinkCandidate[] = [];
  const seenTerms = new Set<string>();

  for (const t of targets) {
    const allTerms = [t.name, ...t.aliases];
    for (const rawTerm of allTerms) {
      const term = rawTerm.trim();
      const lower = term.toLowerCase();
      if (term.length < 4) continue;
      // Never auto-link characters on bare single-word first names (prevents newborn/commoner name collisions)
      if (t.isCharacter && term.split(/\s+/).length < 2) continue;
      // Skip any term shared by multiple distinct chapters
      if ((termOwnerCount.get(lower) || 0) > 1) continue;
      if (seenTerms.has(lower)) continue;
      // Avoid matching generic multi-clause Era headers unless written explicitly
      if (/^Epoch\s+[IVX]+:/i.test(term)) continue;
      seenTerms.add(lower);
      candidateTerms.push({ id: t.id, term, lower });
    }
  }

  candidateTerms.sort((a, b) => b.term.length - a.term.length);
  // Keep a small buffer above 320 so filtering out self terms still leaves a full active candidate pool
  const activePool = candidateTerms.slice(0, 340);
  const candidatesByTerm = new Map<string, CrossLinkCandidate>();
  for (const c of activePool) {
    candidatesByTerm.set(c.term, c);
  }

  // Compile combined alternation regexes (chunked to stay compact & fast in V8)
  const combinedRegexes: RegExp[] = [];
  const CHUNK_SIZE = 170;
  for (let i = 0; i < activePool.length; i += CHUNK_SIZE) {
    const slice = activePool.slice(i, i + CHUNK_SIZE);
    if (slice.length === 0) continue;
    const alternation = slice.map((c) => escapeRegex(c.term)).join('|');
    combinedRegexes.push(
      new RegExp(`(?<=^|[^A-Za-z0-9_\\[])(${alternation})(?=$|[^A-Za-z0-9_\\]])`, 'g')
    );
  }

  return {
    lookup,
    aliasesLowerById,
    candidatesByTerm,
    combinedRegexes,
  };
}

function resolveCrossLinks(
  text: string,
  targets: Array<{ id: string; name: string; aliases: string[]; isCharacter?: boolean }>,
  selfId: string,
  selfName: string,
  precompiledMatcher?: CrossLinkMatcher
): { linkedText: string; linkedIds: string[] } {
  const safeText = text || '';
  const matcher = precompiledMatcher || buildCrossLinkMatcher(targets);
  const linkedIds = new Set<string>();
  const selfAliasesLower = new Set<string>([selfName.toLowerCase()]);
  const cachedSelfAliases = matcher.aliasesLowerById.get(selfId);
  if (cachedSelfAliases) {
    for (const a of cachedSelfAliases) selfAliasesLower.add(a);
  }

  // Preserve already-written [[Links]] (supporting explicit [[id|Display]] syntax)
  const working = safeText.includes('[[')
    ? safeText.replace(/\[\[([^\]]+)\]\]/g, (full, inner: string) => {
        const pipeIdx = inner.indexOf('|');
        const clean = (pipeIdx >= 0 ? inner.slice(0, pipeIdx) : inner).trim().toLowerCase();
        const foundId = matcher.lookup.get(clean) || matcher.lookup.get(clean.replace(/^lore_/i, ''));
        if (foundId && foundId !== selfId) {
          linkedIds.add(foundId);
        }
        return full;
      })
    : safeText;

  if (matcher.combinedRegexes.length === 0) {
    return { linkedText: working, linkedIds: Array.from(linkedIds) };
  }

  const lines = working.split('\n');
  for (let li = 0; li < lines.length; li++) {
    const line = lines[li];
    const trimmed = line.trim();
    if (!trimmed || line.startsWith('#') || line.startsWith('>') || /^\|(?:\s*:?-{2,}:?\s*\|)+\s*$/.test(trimmed)) continue;

    // Split line into link/non-link segments so we never create nested [[[[...]]]]
    let segments = line.includes('[[')
      ? line.split(/(\[\[[^\]]+\]\])/g).filter((s) => s.length > 0)
      : [line];

    for (const regex of matcher.combinedRegexes) {
      const nextSegments: string[] = [];
      for (let si = 0; si < segments.length; si++) {
        const seg = segments[si];
        if (seg.startsWith('[[') && seg.endsWith(']]')) {
          nextSegments.push(seg);
          continue;
        }
        regex.lastIndex = 0;
        let lastPos = 0;
        let m: RegExpExecArray | null;
        while ((m = regex.exec(seg)) !== null) {
          const matchedWord = m[1];
          const cand = matcher.candidatesByTerm.get(matchedWord);
          if (!cand || cand.id === selfId || selfAliasesLower.has(cand.lower) || linkedIds.has(cand.id)) {
            if (regex.lastIndex <= m.index) regex.lastIndex = m.index + 1;
            continue;
          }
          if (m.index > lastPos) {
            nextSegments.push(seg.slice(lastPos, m.index));
          }
          nextSegments.push(`[[${cand.id}|${matchedWord}]]`);
          linkedIds.add(cand.id);
          lastPos = m.index + matchedWord.length;
        }
        if (lastPos === 0) {
          nextSegments.push(seg);
        } else if (lastPos < seg.length) {
          nextSegments.push(seg.slice(lastPos));
        }
      }
      segments = nextSegments;
    }

    lines[li] = segments.join('');
  }

  return { linkedText: lines.join('\n'), linkedIds: Array.from(linkedIds) };
}

// ============================================================================
// 5. PUBLIC API: COMPILE FULL BOOK & AUTHOR STUDIO DRAFTING
// ============================================================================

export function compileNarrativeCompendium(
  world: WorldState,
  overrides?: Partial<CompendiumBookConfig>
): CompiledCompendiumBook {
  const baseConfig = getDefaultCompendiumConfig(world);
  const curYear = world.currentYear || 1042;
  const mergedConfig: CompendiumBookConfig = {
    ...baseConfig,
    ...overrides,
    fictionOptions: {
      length: overrides?.fictionOptions?.length || baseConfig.fictionOptions?.length || 'novella_8',
      focusMode: overrides?.fictionOptions?.focusMode || baseConfig.fictionOptions?.focusMode || 'auto_highest_drama',
      focusRealmId: overrides?.fictionOptions?.focusRealmId ?? baseConfig.fictionOptions?.focusRealmId,
      proseEngine: overrides?.fictionOptions?.proseEngine || baseConfig.fictionOptions?.proseEngine || 'procedural',
      respectPlayerSafeMode:
        overrides?.fictionOptions?.respectPlayerSafeMode ??
        baseConfig.fictionOptions?.respectPlayerSafeMode ??
        (overrides?.playerSafeMode ?? baseConfig.playerSafeMode),
      startYear: overrides?.fictionOptions?.startYear ?? baseConfig.fictionOptions?.startYear,
      endYear: overrides?.fictionOptions?.endYear ?? baseConfig.fictionOptions?.endYear ?? curYear,
    },
    summaryChronicleOptions: {
      scope: overrides?.summaryChronicleOptions?.scope || baseConfig.summaryChronicleOptions?.scope || 'full_history',
      startYear: overrides?.summaryChronicleOptions?.startYear ?? baseConfig.summaryChronicleOptions?.startYear,
      endYear: overrides?.summaryChronicleOptions?.endYear ?? baseConfig.summaryChronicleOptions?.endYear ?? curYear,
      focusRealmId: overrides?.summaryChronicleOptions?.focusRealmId ?? baseConfig.summaryChronicleOptions?.focusRealmId,
    },
  };
  const config: CompendiumBookConfig = {
    ...mergedConfig,
    subtitle: syncHeaderYearTag(mergedConfig.subtitle, curYear, baseConfig.subtitle, 'subtitle'),
    authorCredit: syncHeaderYearTag(mergedConfig.authorCredit, curYear, baseConfig.authorCredit, 'author'),
  };
  const voice = config.activeVoice;
  const playerSafe = config.playerSafeMode;

  const storedEntities = world.loreEntities || [];
  const storedById = new Map<string, LoreEntity>();
  const storedByStateId = new Map<string, LoreEntity>();
  const storedByBurgId = new Map<string, LoreEntity>();
  const storedByCharId = new Map<string, LoreEntity>();

  for (const ent of storedEntities) {
    storedById.set(ent.id, ent);
    if (
      ent.stateId &&
      ent.category === 'Kingdoms & Empires' &&
      !ent.id.startsWith('lore_county_') &&
      !ent.id.startsWith('lore_ak_')
    ) {
      storedByStateId.set(ent.stateId, ent);
    }
    if (ent.burgId && ent.category === 'Settlements & Citadels') storedByBurgId.set(ent.burgId, ent);
    if (ent.characterId && ent.category === 'Dynasties & Dramatis Personae' && !ent.id.startsWith('lore_house_')) {
      storedByCharId.set(ent.characterId, ent);
    }
  }

  const rawChapters: CompendiumChapter[] = [];
  const consumedStoredIds = new Set<string>();

  // 1. Volume I: Mythic Geographic Prologue + Ancient Kingdoms + Landmarks + Cultures + Religions
  const prologueStored = storedById.get('lore_prologue');
  if (prologueStored) consumedStoredIds.add(prologueStored.id);
  const prologueData = buildGeographicPrologue(world, voice);
  const defaultProloguePlates: CompendiumPlate[] = [
    ...(world.history?.length
      ? [{ type: 'timeline' as const, targetId: 'world', caption: `Chronological Ribbon of ${world.settings?.name || 'the Known World'}` }]
      : []),
    ...(world.realms?.length
      ? [{ type: 'economy_chart' as const, targetId: 'world', caption: `Continental Sovereign Reserves (Year ${curYear} AC)` }]
      : []),
  ];
  rawChapters.push({
    id: prologueStored?.id || 'lore_prologue',
    volumeId: 'genesis',
    category: 'Geography & Landmarks',
    name: prologueStored?.isLocked ? prologueStored.name : prologueData.name,
    summary: prologueStored?.isLocked ? prologueStored.summary : prologueData.summary,
    body_markdown: prologueStored?.isLocked ? prologueStored.body_markdown : prologueData.body_markdown,
    epigraph: prologueStored?.epigraph || prologueData.epigraph,
    plates: prologueStored?.plates?.length ? prologueStored.plates : defaultProloguePlates,
    linkedIds: prologueStored?.linkedIds || [],
    backlinks: [],
    chapterOrder: prologueStored?.chapterOrder ?? 1,
    isLocked: Boolean(prologueStored?.isLocked),
    isSecret: Boolean(prologueStored?.isSecret),
    isSynthesized: !prologueStored?.isLocked,
    sourceEntityId: prologueStored?.id,
    tags: ['Geography', 'Prologue'],
  });

  const ancientKingdomsData = buildAncientKingdomsChapter(world, voice);
  if (ancientKingdomsData) {
    const stAk = storedById.get('lore_ancient_kingdoms');
    if (stAk) consumedStoredIds.add(stAk.id);
    rawChapters.push({
      id: stAk?.id || 'lore_ancient_kingdoms',
      volumeId: 'genesis',
      category: 'Geography & Landmarks',
      name: stAk?.isLocked ? stAk.name : ancientKingdomsData.name,
      summary: stAk?.isLocked ? stAk.summary : ancientKingdomsData.summary,
      body_markdown: stAk?.isLocked ? stAk.body_markdown : ancientKingdomsData.body_markdown,
      epigraph: stAk?.epigraph || ancientKingdomsData.epigraph,
      plates:
        stAk?.plates?.length
          ? stAk.plates
          : world.realms?.[0]
          ? [{ type: 'region_map', targetId: world.realms[0].id, caption: `Modern Borders Over Elder Patrimonies` }]
          : [],
      linkedIds: stAk?.linkedIds || [],
      backlinks: [],
      chapterOrder: stAk?.chapterOrder ?? 5,
      isLocked: Boolean(stAk?.isLocked),
      isSecret: Boolean(stAk?.isSecret),
      isSynthesized: !stAk?.isLocked,
      sourceEntityId: stAk?.id,
      tags: ['Ancient Kingdoms', 'De Jure', 'History'],
    });
  }

  const landmarksData = buildLandmarksAndWaterwaysChapter(world, voice);
  if (landmarksData) {
    const stLm = storedById.get('lore_landmarks_waterways');
    if (stLm) consumedStoredIds.add(stLm.id);
    rawChapters.push({
      id: stLm?.id || 'lore_landmarks_waterways',
      volumeId: 'genesis',
      category: 'Geography & Landmarks',
      name: stLm?.isLocked ? stLm.name : landmarksData.name,
      summary: stLm?.isLocked ? stLm.summary : landmarksData.summary,
      body_markdown: stLm?.isLocked ? stLm.body_markdown : landmarksData.body_markdown,
      epigraph: stLm?.epigraph,
      plates:
        stLm?.plates?.length
          ? stLm.plates
          : world.realms?.[0]
          ? [{ type: 'region_map', targetId: world.realms[0].id, caption: `Chorographical Waterways & Surveyed Sites` }]
          : [],
      linkedIds: stLm?.linkedIds || [],
      backlinks: [],
      chapterOrder: stLm?.chapterOrder ?? 8,
      isLocked: Boolean(stLm?.isLocked),
      isSecret: Boolean(stLm?.isSecret),
      isSynthesized: !stLm?.isLocked,
      sourceEntityId: stLm?.id,
      tags: ['Geography', 'Landmarks', 'Rivers'],
    });
  }

  // Cultures & Religions
  for (const cu of world.cultures || []) {
    const st = storedById.get(`lore_${cu.id}`) || storedById.get(cu.id);
    if (st) consumedStoredIds.add(st.id);
    if (st?.isLocked) {
      rawChapters.push({
        id: st.id,
        volumeId: 'genesis',
        category: st.category,
        name: st.name,
        summary: st.summary,
        body_markdown: st.body_markdown,
        epigraph: st.epigraph,
        plates: st.plates?.length
          ? st.plates
          : [{ type: 'culture_crest', targetId: `culture:${cu.id}`, caption: `Ethnographic Plate — ${cu.name}` }],
        linkedIds: st.linkedIds || [],
        backlinks: [],
        chapterOrder: st.chapterOrder ?? 20,
        isLocked: true,
        isSecret: Boolean(st.isSecret),
        isSynthesized: false,
        sourceEntityId: st.id,
        tags: st.tags || ['Culture'],
      });
    } else {
      const synCult = synthesizeCultureChapter(cu, world, voice);
      rawChapters.push({
        id: st?.id || `lore_${cu.id}`,
        volumeId: 'genesis',
        category: 'Cultures & Peoples',
        name: `People of ${cu.name}`,
        summary: synCult.summary,
        body_markdown: synCult.body_markdown,
        plates: st?.plates?.length
          ? st.plates
          : [{ type: 'culture_crest', targetId: `culture:${cu.id}`, caption: `Ethnographic Seal — ${cu.name} (${cu.languageGroup})` }],
        linkedIds: st?.linkedIds || [],
        backlinks: [],
        chapterOrder: st?.chapterOrder ?? 25,
        isLocked: false,
        isSecret: Boolean(st?.isSecret),
        isSynthesized: true,
        sourceEntityId: st?.id,
        tags: ['Culture', cu.name],
      });
    }
  }

  for (const rel of world.religions || []) {
    const st = storedById.get(`lore_${rel.id}`) || storedById.get(rel.id);
    if (st) consumedStoredIds.add(st.id);
    if (st?.isLocked) {
      rawChapters.push({
        id: st.id,
        volumeId: 'genesis',
        category: st.category,
        name: st.name,
        summary: st.summary,
        body_markdown: st.body_markdown,
        epigraph: st.epigraph,
        plates: st.plates?.length
          ? st.plates
          : [{ type: 'culture_crest', targetId: `religion:${rel.id}`, caption: `Ecclesiastical Seal — ${rel.name}` }],
        linkedIds: st.linkedIds || [],
        backlinks: [],
        chapterOrder: st.chapterOrder ?? 40,
        isLocked: true,
        isSecret: Boolean(st.isSecret),
        isSynthesized: false,
        sourceEntityId: st.id,
        tags: st.tags || ['Religion'],
      });
    } else {
      const synRel = synthesizeReligionChapter(rel, world, voice);
      rawChapters.push({
        id: st?.id || `lore_${rel.id}`,
        volumeId: 'genesis',
        category: 'Religions & Pantheons',
        name: rel.name,
        summary: synRel.summary,
        body_markdown: synRel.body_markdown,
        plates: st?.plates?.length
          ? st.plates
          : [{ type: 'culture_crest', targetId: `religion:${rel.id}`, caption: `Ecclesiastical Seal — ${rel.name} (${rel.doctrine})` }],
        linkedIds: st?.linkedIds || [],
        backlinks: [],
        chapterOrder: st?.chapterOrder ?? 45,
        isLocked: false,
        isSecret: Boolean(st?.isSecret),
        isSynthesized: true,
        sourceEntityId: st?.id,
        tags: ['Religion', rel.name],
      });
    }
  }

  // 2. Volume II: Realms & Crowns
  (world.realms || []).forEach((realm, idx) => {
    const st = storedById.get(`lore_${realm.id}`) || storedByStateId.get(realm.id);
    if (st) consumedStoredIds.add(st.id);
    if (st?.isLocked) {
      rawChapters.push({
        id: st.id,
        volumeId: 'realms',
        category: 'Kingdoms & Empires',
        name: st.name,
        summary: st.summary,
        body_markdown: st.body_markdown,
        epigraph: st.epigraph,
        plates: st.plates || [{ type: 'heraldry', targetId: realm.id, caption: `Sovereign Arms of ${realm.name}` }],
        linkedIds: st.linkedIds || [],
        backlinks: [],
        chapterOrder: st.chapterOrder ?? idx + 1,
        isLocked: true,
        isSecret: Boolean(st.isSecret),
        isSynthesized: false,
        sourceEntityId: st.id,
        stateId: realm.id,
        tags: st.tags || ['Realm', realm.government],
      });
      return;
    }

    const syn = synthesizeRealmChapter(realm, world, voice, st);
    rawChapters.push({
      id: st?.id || `lore_${realm.id}`,
      volumeId: 'realms',
      category: 'Kingdoms & Empires',
      name: realm.name,
      summary: syn.summary,
      body_markdown: syn.body_markdown,
      epigraph: syn.epigraph,
      plates: syn.plates,
      linkedIds: st?.linkedIds || [],
      backlinks: [],
      chapterOrder: st?.chapterOrder ?? idx + 1,
      isLocked: false,
      isSecret: Boolean(st?.isSecret || syn.isSecret),
      isSynthesized: true,
      sourceEntityId: st?.id,
      stateId: realm.id,
      tags: ['Realm', realm.government, realm.culture],
      spoilerBlocks: syn.spoilerBlocks,
    });
  });

  // 3. Volume III: Noble Houses + Dramatis Personae (Living rulers, councilors, heirs, claimants, ancestors & chronicle actors)
  const allHouseProfiles = getAllHouseProfiles(world);
  const topHouses = allHouseProfiles.slice(0, 90);
  const houseByNameLower = new Map(allHouseProfiles.map((h) => [h.houseName.toLowerCase(), h]));
  const includedHouseMap = new Map<string, HouseProfile>();
  for (const hp of topHouses) includedHouseMap.set(hp.houseName.toLowerCase(), hp);
  for (const hp of topHouses) {
    for (const allyName of hp.maritalAllianceHouses.slice(0, 6)) {
      const allyProf = houseByNameLower.get(allyName.toLowerCase());
      if (allyProf && !includedHouseMap.has(allyProf.houseName.toLowerCase())) {
        includedHouseMap.set(allyProf.houseName.toLowerCase(), allyProf);
      }
    }
  }
  const houseProfiles = Array.from(includedHouseMap.values());

  houseProfiles.forEach((hp, idx) => {
    const houseId = getHouseChapterId(hp.houseName);
    const st = storedById.get(houseId);
    if (st) consumedStoredIds.add(st.id);
    if (st?.isLocked) {
      rawChapters.push({
        id: st.id,
        volumeId: 'houses',
        category: 'Dynasties & Dramatis Personae',
        name: st.name,
        summary: st.summary,
        body_markdown: st.body_markdown,
        epigraph: st.epigraph,
        plates: st.plates || [],
        linkedIds: st.linkedIds || [],
        backlinks: [],
        chapterOrder: st.chapterOrder ?? idx + 1,
        isLocked: true,
        isSecret: Boolean(st.isSecret),
        isSynthesized: false,
        sourceEntityId: st.id,
        houseName: hp.houseName,
        characterId: hp.head?.id,
        stateId: hp.primaryRealmId,
        tags: st.tags || ['House', hp.powerTier, hp.houseName],
      });
      return;
    }

    const synH = synthesizeHouseChapter(hp, world, voice, st);
    rawChapters.push({
      id: st?.id || houseId,
      volumeId: 'houses',
      category: 'Dynasties & Dramatis Personae',
      name: safeHouseHeading(hp.houseName),
      summary: synH.summary,
      body_markdown: synH.body_markdown,
      epigraph: synH.epigraph,
      plates: synH.plates,
      linkedIds: st?.linkedIds || [],
      backlinks: [],
      chapterOrder: st?.chapterOrder ?? idx + 1,
      isLocked: false,
      isSecret: Boolean(st?.isSecret || synH.isSecret),
      isSynthesized: true,
      sourceEntityId: st?.id,
      houseName: hp.houseName,
      characterId: hp.head?.id,
      stateId: hp.primaryRealmId,
      tags: ['House', hp.powerTier, hp.houseName],
      spoilerBlocks: synH.spoilerBlocks,
    });
  });

  const featuredChars: Character[] = [];
  const seenCharIds = new Set<string>();
  const charMap = new Map((world.characters || []).map((c) => [c.id, c]));
  const addChar = (c: Character | undefined) => {
    if (!c || seenCharIds.has(c.id)) return;
    seenCharIds.add(c.id);
    featuredChars.push(c);
  };
  for (const r of world.realms || []) {
    const sovereign = charMap.get(r.rulerId);
    addChar(sovereign);
    if (sovereign?.heirId) addChar(charMap.get(sovereign.heirId));
  }
  for (const hp of houseProfiles) {
    if (hp.head) addChar(hp.head);
    for (const m of hp.livingMembers.slice(0, 8)) addChar(m);
    for (const a of hp.ancestors.slice(-6)) addChar(a);
    for (const cl of hp.ancestralClaims.slice(0, 5)) addChar(cl.claimant);
  }
  for (const ev of (world.history || []).slice(0, 60)) {
    if (ev.primaryActorId) addChar(charMap.get(ev.primaryActorId));
    if (ev.secondaryActorId) addChar(charMap.get(ev.secondaryActorId));
  }
  for (const c of world.characters || []) {
    if (featuredChars.length >= 260) break;
    if (
      Boolean(storedByCharId.get(c.id)?.isLocked) ||
      c.role === 'Monarch' ||
      c.role === 'Vassal Duke' ||
      c.role === 'Vassal Count' ||
      c.role === 'Crown Heir' ||
      c.role === 'Spymaster' ||
      c.role === 'Marshal' ||
      c.role === 'Chancellor' ||
      c.role === 'Steward' ||
      c.role === 'Court Chaplain' ||
      (c.claims && c.claims.length > 0)
    ) {
      addChar(c);
    }
  }
  // Ensure direct kin (parents/spouse/heir) referenced in any featured character's prose are also compiled
  for (const fc of [...featuredChars]) {
    if (fc.spouseId) addChar(charMap.get(fc.spouseId));
    if (fc.heirId) addChar(charMap.get(fc.heirId));
    if (fc.knownFatherId) addChar(charMap.get(fc.knownFatherId));
    if (fc.motherId) addChar(charMap.get(fc.motherId));
  }

  featuredChars.forEach((char, idx) => {
    const st = storedById.get(`lore_${char.id}`) || storedByCharId.get(char.id);
    if (st) consumedStoredIds.add(st.id);
    const displayName = formatCharacterDisplayName(char);
    const safeHouse = sanitizeHouseName(char.houseName) || undefined;
    if (st?.isLocked) {
      rawChapters.push({
        id: st.id,
        volumeId: 'houses',
        category: 'Dynasties & Dramatis Personae',
        name: st.name,
        summary: st.summary,
        body_markdown: st.body_markdown,
        epigraph: st.epigraph,
        plates: st.plates || [
          { type: 'heraldry', targetId: char.id, caption: `Arms of ${displayName}` },
          { type: 'pedigree', targetId: char.id, caption: safeHouse ? `Lineage of ${safeHouseHeading(safeHouse)}` : `Lineage of ${displayName}` },
        ],
        linkedIds: st.linkedIds || [],
        backlinks: [],
        chapterOrder: st.chapterOrder ?? 200 + idx,
        isLocked: true,
        isSecret: Boolean(st.isSecret),
        isSynthesized: false,
        sourceEntityId: st.id,
        characterId: char.id,
        houseName: safeHouse,
        stateId: char.realmId,
        tags: st.tags || ['Persona', char.houseName],
      });
      return;
    }

    const syn = synthesizeCharacterChapter(char, world, voice, st);
    rawChapters.push({
      id: st?.id || `lore_${char.id}`,
      volumeId: 'houses',
      category: 'Dynasties & Dramatis Personae',
      name: `${char.title ? `${char.title}: ` : ''}${displayName}`,
      summary: syn.summary,
      body_markdown: syn.body_markdown,
      epigraph: syn.epigraph,
      plates: syn.plates,
      linkedIds: st?.linkedIds || [],
      backlinks: [],
      chapterOrder: st?.chapterOrder ?? 200 + idx,
      isLocked: false,
      isSecret: Boolean(st?.isSecret || syn.isSecret),
      isSynthesized: true,
      sourceEntityId: st?.id,
      characterId: char.id,
      houseName: safeHouse,
      stateId: char.realmId,
      tags: ['Persona', char.houseName, char.role],
      spoilerBlocks: syn.spoilerBlocks,
    });
  });

  // 4. Volume IV: Cities & Guilds (Capitals, holy sites, culture hubs, house seats, saga sites & major burgs)
  const sagaBurgIds = new Set(
    (world.sagas || []).map((s) => s.locationBurgId).filter((id): id is string => Boolean(id))
  );
  const holyAndCulturalBurgIds = new Set<string>();
  for (const rel of world.religions || []) {
    const prof = ReligionEngine.getCompiledReligion(world, rel.id || rel.name);
    const hbId = prof?.centerBurgId || rel.centerBurgId || rel.holySiteBurgId;
    if (hbId) holyAndCulturalBurgIds.add(hbId);
  }
  for (const cu of world.cultures || []) {
    (world.burgs || [])
      .filter((b) => (b.cultureId && b.cultureId === cu.id) || b.culture.toLowerCase() === cu.name.toLowerCase())
      .sort((a, b) => (b.population || 0) - (a.population || 0))
      .slice(0, 6)
      .forEach((b) => holyAndCulturalBurgIds.add(b.id));
  }
  for (const hp of houseProfiles) {
    hp.heldBurgIds.slice(0, 6).forEach((id) => holyAndCulturalBurgIds.add(id));
  }
  const featuredCharIds = new Set(featuredChars.map((c) => c.id));
  const featuredCountyIds = new Set<string>();
  for (const ch of featuredChars) {
    if (ch.homeBurgId) holyAndCulturalBurgIds.add(ch.homeBurgId);
    if (ch.countyId) featuredCountyIds.add(ch.countyId);
  }
  for (const cty of world.counties || []) {
    if (featuredCountyIds.has(cty.id) || featuredCharIds.has(cty.rulerId)) {
      if (cty.capitalBurgId) holyAndCulturalBurgIds.add(cty.capitalBurgId);
      for (const bId of cty.baronyBurgIds || []) holyAndCulturalBurgIds.add(bId);
    }
  }

  const sortedBurgs = [...(world.burgs || [])]
    .sort(
      (a, b) =>
        (b.isCapital ? 1 : 0) - (a.isCapital ? 1 : 0) ||
        (holyAndCulturalBurgIds.has(b.id) ? 1 : 0) - (holyAndCulturalBurgIds.has(a.id) ? 1 : 0) ||
        (sagaBurgIds.has(b.id) ? 1 : 0) - (sagaBurgIds.has(a.id) ? 1 : 0) ||
        b.population - a.population
    )
    .filter((b, idx) => idx < 50 || b.isCapital || holyAndCulturalBurgIds.has(b.id) || sagaBurgIds.has(b.id));

  sortedBurgs.forEach((burg, idx) => {
    const st = storedById.get(`lore_${burg.id}`) || storedByBurgId.get(burg.id);
    if (st) consumedStoredIds.add(st.id);
    if (st?.isLocked) {
      rawChapters.push({
        id: st.id,
        volumeId: 'settlements',
        category: 'Settlements & Citadels',
        name: st.name,
        summary: st.summary,
        body_markdown: st.body_markdown,
        epigraph: st.epigraph,
        plates: st.plates || [{ type: 'city_plan', targetId: burg.id, caption: `Urban Plan of ${burg.name}` }],
        linkedIds: st.linkedIds || [],
        backlinks: [],
        chapterOrder: st.chapterOrder ?? idx + 1,
        isLocked: true,
        isSecret: Boolean(st.isSecret),
        isSynthesized: false,
        sourceEntityId: st.id,
        burgId: burg.id,
        stateId: burg.stateId,
        tags: st.tags || ['Settlement', burg.type],
      });
      return;
    }

    const syn = synthesizeBurgChapter(burg, world, voice, st);
    rawChapters.push({
      id: st?.id || `lore_${burg.id}`,
      volumeId: 'settlements',
      category: 'Settlements & Citadels',
      name: burg.isCapital ? `${burg.name} (Royal Seat)` : burg.name,
      summary: syn.summary,
      body_markdown: syn.body_markdown,
      epigraph: syn.epigraph,
      plates: syn.plates,
      linkedIds: st?.linkedIds || [],
      backlinks: [],
      chapterOrder: st?.chapterOrder ?? idx + 1,
      isLocked: false,
      isSecret: Boolean(st?.isSecret || syn.isSecret),
      isSynthesized: true,
      sourceEntityId: st?.id,
      burgId: burg.id,
      stateId: burg.stateId,
      tags: ['Settlement', burg.type],
      spoilerBlocks: syn.spoilerBlocks,
    });
  });

  const tradeGuildsData = buildTradeAndGuildsChapter(world, voice);
  if (tradeGuildsData) {
    const stTg = storedById.get('lore_trade_mints_guilds');
    if (stTg) consumedStoredIds.add(stTg.id);
    rawChapters.push({
      id: stTg?.id || 'lore_trade_mints_guilds',
      volumeId: 'settlements',
      category: 'Settlements & Citadels',
      name: stTg?.isLocked ? stTg.name : tradeGuildsData.name,
      summary: stTg?.isLocked ? stTg.summary : tradeGuildsData.summary,
      body_markdown: stTg?.isLocked ? stTg.body_markdown : tradeGuildsData.body_markdown,
      epigraph: stTg?.epigraph,
      plates:
        stTg?.plates?.length
          ? stTg.plates
          : [{ type: 'economy_chart', targetId: 'world', caption: `Continental Exchequer & Trade Liquidity` }],
      linkedIds: stTg?.linkedIds || [],
      backlinks: [],
      chapterOrder: stTg?.chapterOrder ?? 0,
      isLocked: Boolean(stTg?.isLocked),
      isSecret: Boolean(stTg?.isSecret),
      isSynthesized: !stTg?.isLocked,
      sourceEntityId: stTg?.id,
      tags: ['Economy', 'Mints', 'Trade Nodes'],
    });
  }

  // 5. Volume V: Clustered Historical Eras & Great War Campaigns
  const eras = clusterHistoricalEras(world);
  const warChronicles = (world.history || [])
    .filter((ev) => Boolean(ev.warRecord && ev.warRecord.chapters && ev.warRecord.chapters.length > 0))
    .slice(0, 12);

  eras.forEach((era, idx) => {
    const st = storedById.get(`lore_${era.id}`);
    if (st) consumedStoredIds.add(st.id);
    const matchingWar = warChronicles.find((ev) => {
      const wr = ev.warRecord!;
      const wEnd = wr.endYear ?? curYear;
      return wr.startYear <= era.endYear && wEnd >= era.startYear;
    })?.warRecord;
    const defaultEraPlates: CompendiumPlate[] = [
      ...(world.history?.length
        ? [{ type: 'timeline' as const, targetId: `era_${idx}`, caption: `Chronicle Timeline — Epoch ${era.roman}` }]
        : []),
      ...(matchingWar
        ? [{ type: 'battle_diagram' as const, targetId: `war:${matchingWar.warId}`, caption: `Campaign Plate — ${matchingWar.warTitle}` }]
        : []),
    ];
    rawChapters.push({
      id: st?.id || `lore_${era.id}`,
      volumeId: 'eras',
      category: 'Chronicles & Historical Eras',
      name: st?.isLocked ? st.name : era.title,
      summary: st?.isLocked ? st.summary : era.summary,
      body_markdown: st?.isLocked ? st.body_markdown : era.narrativeByVoice[voice],
      epigraph: st?.epigraph,
      plates: st?.plates?.length ? st.plates : defaultEraPlates,
      linkedIds: st?.linkedIds || [],
      backlinks: [],
      chapterOrder: st?.chapterOrder ?? idx + 1,
      isLocked: Boolean(st?.isLocked),
      isSecret: Boolean(st?.isSecret),
      isSynthesized: !st?.isLocked,
      sourceEntityId: st?.id,
      eraId: era.id,
      tags: ['Era', era.triggerReason],
    });
  });

  // Auto-import multi-chapter WarChronicleData narratives
  warChronicles.forEach((ev, idx) => {
    const wr = ev.warRecord!;
    const id = `lore_war_${wr.warId}`;
    const st = storedById.get(id);
    if (st) consumedStoredIds.add(st.id);
    if (st?.isLocked) {
      rawChapters.push({
        id: st.id,
        volumeId: 'eras',
        category: 'Chronicles & Historical Eras',
        name: st.name,
        summary: st.summary,
        body_markdown: st.body_markdown,
        epigraph: st.epigraph,
        plates: st.plates?.length
          ? st.plates
          : [
              { type: 'battle_diagram', targetId: `war:${wr.warId}`, caption: `Campaign Clash — ${wr.warTitle}` },
              { type: 'region_map', targetId: wr.attackerRealmId, caption: `Theater of ${wr.warTitle}` },
            ],
        linkedIds: st.linkedIds || [],
        backlinks: [],
        chapterOrder: st.chapterOrder ?? 100 + idx,
        isLocked: true,
        isSecret: Boolean(st.isSecret),
        isSynthesized: false,
        sourceEntityId: st.id,
        warId: wr.warId,
        stateId: wr.attackerRealmId,
        tags: st.tags || ['Campaign', wr.status],
      });
    } else {
      const syn = synthesizeWarChronicleChapter(wr, voice);
      rawChapters.push({
        id,
        volumeId: 'eras',
        category: 'Chronicles & Historical Eras',
        name: `Campaign: ${wr.warTitle}`,
        summary: syn.summary,
        body_markdown: syn.body_markdown,
        plates: st?.plates?.length
          ? st.plates
          : [
              { type: 'battle_diagram', targetId: `war:${wr.warId}`, caption: `Campaign Clash — ${wr.warTitle}` },
              { type: 'region_map', targetId: wr.attackerRealmId, caption: `Theater of ${wr.warTitle}` },
            ],
        linkedIds: [],
        backlinks: [],
        chapterOrder: st?.chapterOrder ?? 100 + idx,
        isLocked: false,
        isSecret: Boolean(st?.isSecret),
        isSynthesized: true,
        sourceEntityId: st?.id,
        warId: wr.warId,
        stateId: wr.attackerRealmId,
        tags: ['Campaign', wr.status],
      });
    }
  });

  // 6. Volume VI: High Sagas & Epics (recorded + post-genesis emergent historical sagas)
  const existingSagas = world.sagas || [];
  const retroSagas = synthesizePostGenesisSagasForCompendium(world);
  const combinedSagas: SagaStory[] = [...existingSagas, ...retroSagas].sort((a, b) => (a.year || 0) - (b.year || 0));

  combinedSagas.forEach((saga: SagaStory, idx) => {
    const st = storedById.get(`lore_${saga.id}`);
    if (st) consumedStoredIds.add(st.id);
    const body = st?.isLocked
      ? st.body_markdown
      : `### ${saga.title}\n*${saga.premise}*\n\n${saga.fullProse}\n\n> ${saga.dialogueSnippet}\n\n### Historical Repercussions\n${saga.consequences}`;
    rawChapters.push({
      id: st?.id || `lore_${saga.id}`,
      volumeId: 'tales',
      category: 'The High Sagas & Epics',
      name: st?.name || saga.title,
      summary: st?.summary || `Year ${saga.year} AC · ${saga.genre} — ${saga.premise}`,
      body_markdown: body,
      epigraph: st?.epigraph || saga.dialogueSnippet,
      plates: st?.plates || (saga.realmId ? [{ type: 'heraldry', targetId: saga.realmId, caption: `Realm Standard of the Saga` }] : []),
      linkedIds: st?.linkedIds || [],
      backlinks: [],
      chapterOrder: st?.chapterOrder ?? idx + 1,
      isLocked: Boolean(st?.isLocked ?? true),
      isSecret: Boolean(st?.isSecret),
      isSynthesized: false,
      sourceEntityId: st?.id,
      sagaId: saga.id,
      stateId: saga.realmId,
      burgId: saga.locationBurgId,
      characterId: saga.protagonistId,
      tags: st?.tags || ['Saga', saga.genre],
    });
  });

  // 7. Volume VII: Optional Dramatized Novel (4-Stage Fiction Generator)
  if (config.includeFictionVolume) {
    const { chapters: fictionChapters } = compileFictionChapters(world, config.fictionOptions, playerSafe);
    for (const fc of fictionChapters) {
      const st = storedById.get(fc.id);
      if (st) consumedStoredIds.add(st.id);
      if (st?.isLocked) {
        rawChapters.push({
          ...fc,
          name: st.name,
          summary: st.summary,
          body_markdown: st.body_markdown,
          epigraph: st.epigraph ?? fc.epigraph,
          plates: st.plates && st.plates.length > 0 ? st.plates : fc.plates,
          chapterOrder: st.chapterOrder ?? fc.chapterOrder,
          isLocked: true,
          isSecret: Boolean(st.isSecret),
          isSynthesized: false,
          sourceEntityId: st.id,
          tags: st.tags || fc.tags,
        });
      } else {
        rawChapters.push({
          ...fc,
          chapterOrder: st?.chapterOrder ?? fc.chapterOrder,
          isSecret: Boolean(st?.isSecret),
        });
      }
    }
  }

  // 8. Volume VIII: Optional 20-Page Master Summary Chronicle
  if (config.includeSummaryChronicle) {
    const summaryChapters = buildExpandedSummaryChronicleChapters(
      world,
      voice,
      config.summaryChronicleOptions,
      eras,
      playerSafe
    );
    for (const sc of summaryChapters) {
      const st = storedById.get(sc.id);
      if (st) consumedStoredIds.add(st.id);
      if (st?.isLocked) {
        rawChapters.push({
          ...sc,
          name: st.name,
          summary: st.summary,
          body_markdown: st.body_markdown,
          epigraph: st.epigraph ?? sc.epigraph,
          plates: st.plates && st.plates.length > 0 ? st.plates : sc.plates,
          chapterOrder: st.chapterOrder ?? sc.chapterOrder,
          isLocked: true,
          isSecret: Boolean(st.isSecret),
          isSynthesized: false,
          sourceEntityId: st.id,
          tags: st.tags || sc.tags,
        });
      } else {
        rawChapters.push({
          ...sc,
          chapterOrder: st?.chapterOrder ?? sc.chapterOrder,
          isSecret: Boolean(st?.isSecret),
        });
      }
    }
  }

  // Include remaining custom or locked LoreEntities while excluding unconsumed unlocked auto-generated stubs
  for (const ent of storedEntities) {
    if (consumedStoredIds.has(ent.id)) continue;
    if (ent.id.startsWith('lore_fiction_') && !config.includeFictionVolume) continue;
    if (ent.id.startsWith('lore_summary_folio_') && !config.includeSummaryChronicle) continue;
    const isAutoGeneratedStub =
      ent.id.startsWith('lore_dyn_') ||
      ent.id.startsWith('lore_route_') ||
      ent.id.startsWith('lore_county_') ||
      ent.id.startsWith('lore_burg_') ||
      ent.id.startsWith('lore_char_') ||
      ent.id.startsWith('lore_state_') ||
      ent.id.startsWith('lore_fiction_') ||
      ent.id.startsWith('lore_summary_folio_') ||
      Boolean(ent.burgId || ent.characterId || ent.stateId);
    if (isAutoGeneratedStub && !ent.isLocked) continue;

    rawChapters.push({
      id: ent.id,
      volumeId: categoryToVolume(ent.category),
      category: ent.category,
      name: ent.name,
      summary: ent.summary,
      body_markdown: ent.body_markdown,
      epigraph: ent.epigraph,
      plates: ent.plates || [],
      linkedIds: ent.linkedIds || [],
      backlinks: [],
      chapterOrder: ent.chapterOrder ?? 500,
      isLocked: Boolean(ent.isLocked),
      isSecret: Boolean(ent.isSecret),
      isSynthesized: false,
      sourceEntityId: ent.id,
      stateId: ent.stateId,
      burgId: ent.burgId,
      characterId: ent.characterId,
      tags: ent.tags || [],
    });
  }

  // Filter Player-Safe Mode & Strip Spoilers
  const filteredChapters = rawChapters
    .filter((ch) => !playerSafe || !ch.isSecret)
    .map((ch) => {
      if (!playerSafe) return ch;
      const safeBody = ch.body_markdown
        .replace(
          /\n### (?:Hooks, Offenses & Bastard Claims|Covert|Intelligence Digest|Private Truths & Dark Secret)[\s\S]*$/i,
          ''
        )
        .replace(/\n-\s*\*\*DM Secret\*\*:[^\n]*/gi, '');
      return {
        ...ch,
        body_markdown: safeBody,
        spoilerBlocks: undefined,
      };
    });

  // Sort chapters within each volume cleanly by chapterOrder then name
  const volOrder: Record<CompendiumVolumeId, number> = {
    genesis: 1,
    realms: 2,
    houses: 3,
    settlements: 4,
    eras: 5,
    tales: 6,
    fiction: 7,
    summary_chronicle: 8,
  };
  filteredChapters.sort(
    (a, b) =>
      volOrder[a.volumeId] - volOrder[b.volumeId] ||
      a.chapterOrder - b.chapterOrder ||
      a.name.localeCompare(b.name)
  );

  // Track unique bare realm aliases & character aliases for natural prose cross-linking
  const charById = new Map((world.characters || []).map((c) => [c.id, c]));
  const cultureNames = new Set((world.cultures || []).map((c) => c.name.toLowerCase()));
  const strippedRealmCounts = new Map<string, number>();
  for (const ch of filteredChapters) {
    if (ch.volumeId === 'realms') {
      const stripped = stripRealmPrefix(ch.name).toLowerCase();
      if (stripped.length >= 5) {
        strippedRealmCounts.set(stripped, (strippedRealmCounts.get(stripped) || 0) + 1);
      }
    }
  }

  // Build Link Resolution Index
  const entityLinkTargets = filteredChapters.map((ch) => {
    const aliases: string[] = [];
    if (ch.name.includes(' (Royal Seat)')) aliases.push(ch.name.replace(' (Royal Seat)', ''));
    if (ch.name.includes(': ')) aliases.push(ch.name.split(': ').slice(1).join(': '));
    if (ch.name.startsWith('People of ')) aliases.push(ch.name.replace(/^People of\s+/, ''));
    if (ch.volumeId === 'realms') {
      const stripped = stripRealmPrefix(ch.name);
      const strippedLower = stripped.toLowerCase();
      if (
        stripped.length >= 5 &&
        strippedLower !== ch.name.toLowerCase() &&
        (strippedRealmCounts.get(strippedLower) || 0) === 1 &&
        !cultureNames.has(strippedLower)
      ) {
        aliases.push(stripped);
      }
    }
    if (ch.houseName && ch.id.startsWith('lore_house_')) {
      aliases.push(`House ${ch.houseName}`);
      aliases.push(`of House ${ch.houseName}`);
      aliases.push(ch.houseName);
      aliases.push(getHouseChapterId(ch.houseName));
    }
    if (ch.characterId) {
      const c = charById.get(ch.characterId);
      if (c) {
        aliases.push(formatCharacterDisplayName(c));
        aliases.push(c.id);
        aliases.push(`lore_${c.id}`);
        // Only register full multi-word character names to prevent first-name collisions across unrelated characters
        if (c.name && c.name.trim().split(/\s+/).length >= 2) {
          aliases.push(c.name.trim());
        }
      }
    }
    return {
      id: ch.id,
      name: ch.name,
      aliases: Array.from(new Set(aliases)),
      isCharacter: Boolean(ch.characterId && !ch.id.startsWith('lore_house_')),
    };
  });

  // Resolve [[Cross-Links]] and populate reverse Backlinks
  const compiledMatcher = buildCrossLinkMatcher(entityLinkTargets);
  const filteredChapterIdSet = new Set(filteredChapters.map((fc) => fc.id));
  const resolverIndex = getOrBuildChapterResolverIndex(filteredChapters);
  const backlinkMap = new Map<string, CompendiumBacklink[]>();
  const linkedChapters = filteredChapters.map((ch) => {
    const { linkedText, linkedIds } = resolveCrossLinks(
      ch.body_markdown,
      entityLinkTargets,
      ch.id,
      ch.name,
      compiledMatcher
    );
    // Unwrap any remaining [[target|Display]] whose target chapter isn't in this compiled edition (e.g., player-safe hidden chapters)
    const cleanBody = linkedText.includes('[[')
      ? linkedText.replace(/\[\[([^\]]+)\]\]/g, (_full, rawInner: string) => {
          const pipeIdx = rawInner.indexOf('|');
          const targetKey = pipeIdx >= 0 ? rawInner.slice(0, pipeIdx).trim() : rawInner.trim();
          const displayLabel = pipeIdx >= 0 ? rawInner.slice(pipeIdx + 1).trim() : rawInner.trim();
          const targetId = resolveCrossLinkTargetIdWithIndex(targetKey, resolverIndex);
          if (targetId && targetId !== ch.id) {
            return `[[${targetId}|${displayLabel}]]`;
          }
          return displayLabel;
        })
      : linkedText;
    const resolvedLinkedIds = Array.from(
      new Set(
        [...(ch.linkedIds || []), ...linkedIds].filter((id) => filteredChapterIdSet.has(id))
      )
    );
    for (const targetId of resolvedLinkedIds) {
      if (targetId === ch.id) continue;
      const arr = backlinkMap.get(targetId) || [];
      if (!arr.some((b) => b.sourceId === ch.id)) {
        arr.push({ sourceId: ch.id, sourceName: ch.name, volumeId: ch.volumeId });
        backlinkMap.set(targetId, arr);
      }
    }
    return {
      ...ch,
      body_markdown: cleanBody,
      linkedIds: resolvedLinkedIds,
    };
  });

  const finalChapters = linkedChapters.map((ch) => ({
    ...ch,
    summary: sanitizeChronicleText(ch.summary),
    body_markdown: sanitizeChronicleText(ch.body_markdown),
    epigraph: ch.epigraph ? sanitizeChronicleText(ch.epigraph) : ch.epigraph,
    backlinks: backlinkMap.get(ch.id) || [],
  }));

  const chaptersByVolume: Record<CompendiumVolumeId, CompendiumChapter[]> = {
    genesis: [],
    realms: [],
    houses: [],
    settlements: [],
    eras: [],
    tales: [],
    fiction: [],
    summary_chronicle: [],
  };
  for (const ch of finalChapters) {
    chaptersByVolume[ch.volumeId].push(ch);
  }

  const exposedVolumes = COMPENDIUM_VOLUMES.filter(
    (v) =>
      (v.id !== 'fiction' || Boolean(config.includeFictionVolume)) &&
      (v.id !== 'summary_chronicle' || Boolean(config.includeSummaryChronicle))
  );

  return {
    config,
    volumes: exposedVolumes,
    chapters: finalChapters,
    chaptersByVolume,
    eras,
    entityLinkTargets,
  };
}

/**
 * Fast-path compiler for the 20-page Master Summary Chronicle export.
 * Avoids compiling 1,000+ realm, house, settlement, and biography chapters
 * only to discard them during export filtering.
 */
export function compileSummaryChronicleBook(
  world: WorldState,
  overrides?: Partial<CompendiumBookConfig>
): CompiledCompendiumBook {
  const baseConfig = getDefaultCompendiumConfig(world);
  const curYear = world.currentYear || 1042;
  const mergedConfig: CompendiumBookConfig = {
    ...baseConfig,
    ...overrides,
    includeSummaryChronicle: true,
    includeFictionVolume: false,
    summaryChronicleOptions: {
      scope: overrides?.summaryChronicleOptions?.scope || baseConfig.summaryChronicleOptions?.scope || 'full_history',
      startYear: overrides?.summaryChronicleOptions?.startYear ?? baseConfig.summaryChronicleOptions?.startYear,
      endYear: overrides?.summaryChronicleOptions?.endYear ?? baseConfig.summaryChronicleOptions?.endYear ?? curYear,
      focusRealmId: overrides?.summaryChronicleOptions?.focusRealmId ?? baseConfig.summaryChronicleOptions?.focusRealmId,
    },
  };
  const config: CompendiumBookConfig = {
    ...mergedConfig,
    subtitle: syncHeaderYearTag(mergedConfig.subtitle, curYear, baseConfig.subtitle, 'subtitle'),
    authorCredit: syncHeaderYearTag(mergedConfig.authorCredit, curYear, baseConfig.authorCredit, 'author'),
  };
  const voice = config.activeVoice;
  const playerSafe = config.playerSafeMode;
  const eras = clusterHistoricalEras(world);

  const storedById = new Map<string, LoreEntity>();
  for (const ent of world.loreEntities || []) {
    if (ent.id.startsWith('lore_summary_folio_')) {
      storedById.set(ent.id, ent);
    }
  }

  const summaryChapters = buildExpandedSummaryChronicleChapters(
    world,
    voice,
    config.summaryChronicleOptions,
    eras,
    playerSafe
  );

  const finalChapters: CompendiumChapter[] = summaryChapters.map((sc) => {
    const st = storedById.get(sc.id);
    const merged: CompendiumChapter = st?.isLocked
      ? {
          ...sc,
          name: st.name,
          summary: st.summary,
          body_markdown: st.body_markdown,
          epigraph: st.epigraph ?? sc.epigraph,
          plates: st.plates && st.plates.length > 0 ? st.plates : sc.plates,
          chapterOrder: st.chapterOrder ?? sc.chapterOrder,
          isLocked: true,
          isSecret: Boolean(st.isSecret),
          isSynthesized: false,
          sourceEntityId: st.id,
          tags: st.tags || sc.tags,
        }
      : {
          ...sc,
          chapterOrder: st?.chapterOrder ?? sc.chapterOrder,
          isSecret: Boolean(st?.isSecret),
        };
    return {
      ...merged,
      summary: sanitizeChronicleText(merged.summary),
      body_markdown: sanitizeChronicleText(merged.body_markdown),
      epigraph: merged.epigraph ? sanitizeChronicleText(merged.epigraph) : merged.epigraph,
      backlinks: [],
    };
  });

  const chaptersByVolume: Record<CompendiumVolumeId, CompendiumChapter[]> = {
    genesis: [],
    realms: [],
    houses: [],
    settlements: [],
    eras: [],
    tales: [],
    fiction: [],
    summary_chronicle: finalChapters,
  };

  const exposedVolumes = COMPENDIUM_VOLUMES.filter((v) => v.id === 'summary_chronicle');

  return {
    config,
    volumes: exposedVolumes,
    chapters: finalChapters,
    chaptersByVolume,
    eras,
    entityLinkTargets: [],
  };
}

interface ChapterResolverIndex {
  pass1Map: Map<string, string>;
  houseMap: Map<string, string>;
  pass2Map: Map<string, string>;
  namesLower: Array<{ id: string; nameLower: string }>;
  resultCache: Map<string, string | null>;
}

const CHAPTER_RESOLVER_INDEX_CACHE = new WeakMap<CompendiumChapter[], ChapterResolverIndex>();

function getOrBuildChapterResolverIndex(chapters: CompendiumChapter[]): ChapterResolverIndex {
  const existing = CHAPTER_RESOLVER_INDEX_CACHE.get(chapters);
  if (existing) return existing;

  const pass1Map = new Map<string, string>();
  const houseMap = new Map<string, string>();
  const pass2Map = new Map<string, string>();
  const namesLower: Array<{ id: string; nameLower: string }> = [];

  const setIfAbsent = (map: Map<string, string>, key: string | undefined, id: string) => {
    if (key && !map.has(key)) map.set(key, id);
  };

  for (const ch of chapters) {
    const chIdLower = ch.id.toLowerCase();
    const chNameLower = ch.name.toLowerCase();
    setIfAbsent(pass1Map, chIdLower, ch.id);
    setIfAbsent(pass1Map, chNameLower, ch.id);
    namesLower.push({ id: ch.id, nameLower: chNameLower });

    if (chIdLower.startsWith('lore_house_')) {
      setIfAbsent(houseMap, chIdLower, ch.id);
      const chHouseLower = (ch.houseName || '').toLowerCase();
      if (chHouseLower) {
        setIfAbsent(houseMap, chHouseLower, ch.id);
        setIfAbsent(houseMap, `house ${chHouseLower}`, ch.id);
      }
    }

    if (ch.name.includes(' (Royal Seat)')) {
      setIfAbsent(pass2Map, ch.name.replace(' (Royal Seat)', '').toLowerCase(), ch.id);
    }
    if (ch.name.startsWith('People of ')) {
      setIfAbsent(pass2Map, ch.name.replace(/^People of\s+/, '').toLowerCase(), ch.id);
    }
    if (ch.volumeId === 'realms') {
      setIfAbsent(pass2Map, stripRealmPrefix(ch.name).toLowerCase(), ch.id);
    }
    if (ch.name.includes(': ')) {
      setIfAbsent(pass2Map, ch.name.split(': ').slice(1).join(': ').toLowerCase(), ch.id);
    }
    if (ch.stateId && ch.volumeId === 'realms') {
      const sLow = ch.stateId.toLowerCase();
      setIfAbsent(pass2Map, sLow, ch.id);
      setIfAbsent(pass2Map, `lore_${sLow}`, ch.id);
    }
    if (ch.burgId && ch.volumeId === 'settlements') {
      const bLow = ch.burgId.toLowerCase();
      setIfAbsent(pass2Map, bLow, ch.id);
      setIfAbsent(pass2Map, `lore_${bLow}`, ch.id);
    }
    if (ch.characterId && !ch.id.startsWith('lore_house_')) {
      const cLow = ch.characterId.toLowerCase();
      setIfAbsent(pass2Map, cLow, ch.id);
      setIfAbsent(pass2Map, `lore_${cLow}`, ch.id);
    }
    if (ch.eraId) {
      const eLow = ch.eraId.toLowerCase();
      setIfAbsent(pass2Map, eLow, ch.id);
      setIfAbsent(pass2Map, `lore_${eLow}`, ch.id);
    }
    if (ch.warId) {
      const wLow = ch.warId.toLowerCase();
      setIfAbsent(pass2Map, wLow, ch.id);
      setIfAbsent(pass2Map, `lore_${wLow}`, ch.id);
    }
    if (ch.sagaId) {
      const sgLow = ch.sagaId.toLowerCase();
      setIfAbsent(pass2Map, sgLow, ch.id);
      setIfAbsent(pass2Map, `lore_${sgLow}`, ch.id);
    }

    const chBare = chIdLower.replace(/^lore_(?:realm_|state_|char_|burg_|house_)?/, '');
    if (
      chIdLower === `lore_${chBare}` ||
      chIdLower === `lore_realm_${chBare}` ||
      chIdLower === `lore_state_${chBare}` ||
      chIdLower === `lore_char_${chBare}` ||
      chIdLower === `lore_burg_${chBare}` ||
      chIdLower === `lore_house_${chBare}`
    ) {
      setIfAbsent(pass2Map, `bare::${chBare}`, ch.id);
    }
  }

  const index: ChapterResolverIndex = {
    pass1Map,
    houseMap,
    pass2Map,
    namesLower,
    resultCache: new Map<string, string | null>(),
  };
  CHAPTER_RESOLVER_INDEX_CACHE.set(chapters, index);
  return index;
}

function resolveCrossLinkTargetIdWithIndex(
  linkLabel: string,
  index: ChapterResolverIndex
): string | null {
  const cached = index.resultCache.get(linkLabel);
  if (cached !== undefined) return cached;

  const firstPart = linkLabel.split('|')[0];
  const norm = firstPart.trim().toLowerCase();
  const withoutLore = norm.replace(/^lore_/, '');
  const bare = norm.replace(/^(lore_|house_|state_|char_|burg_|county_|realm_|era_|war_|saga_)+/, '');
  const cleanHouseNorm = sanitizeHouseName(firstPart).toLowerCase();
  const expectedHouseId = cleanHouseNorm ? getHouseChapterId(cleanHouseNorm).toLowerCase() : '';

  let result: string | null =
    index.pass1Map.get(norm) ||
    (expectedHouseId ? index.houseMap.get(expectedHouseId) : undefined) ||
    (cleanHouseNorm ? index.houseMap.get(cleanHouseNorm) : undefined) ||
    index.houseMap.get(norm) ||
    index.pass2Map.get(norm) ||
    index.pass2Map.get(withoutLore) ||
    index.pass2Map.get(`bare::${bare}`) ||
    null;

  if (!result && norm.split(/\s+/).length >= 2 && norm.length >= 8) {
    for (const entry of index.namesLower) {
      if (entry.nameLower.includes(norm)) {
        result = entry.id;
        break;
      }
    }
  }

  index.resultCache.set(linkLabel, result);
  return result;
}

export function resolveCrossLinkTargetId(
  linkLabel: string,
  chapters: CompendiumChapter[]
): string | null {
  return resolveCrossLinkTargetIdWithIndex(linkLabel, getOrBuildChapterResolverIndex(chapters));
}

export function findBestCompendiumChapterForEvent(
  ev: HistoricalEvent,
  world: WorldState
): string | null {
  if (ev.warRecord?.warId) return `lore_war_${ev.warRecord.warId}`;
  if (ev.meta?.burgId) return `lore_${ev.meta.burgId}`;
  if (ev.meta?.houseName) return getHouseChapterId(ev.meta.houseName);
  if (ev.primaryActorId && (world.characters || []).some((c) => c.id === ev.primaryActorId)) {
    return `lore_${ev.primaryActorId}`;
  }
  if (ev.realmId && (world.realms || []).some((r) => r.id === ev.realmId)) {
    return `lore_${ev.realmId}`;
  }
  const eras = clusterHistoricalEras(world);
  const matchingEra =
    eras.find((er) => er.eventIds.includes(ev.id)) ||
    eras.find((er) => ev.year >= er.startYear && ev.year <= er.endYear) ||
    eras[0];
  return matchingEra ? `lore_${matchingEra.id}` : 'lore_prologue';
}

export function draftProseForChapter(
  world: WorldState,
  chapter: Pick<CompendiumChapter, 'id' | 'category' | 'stateId' | 'burgId' | 'characterId' | 'houseName' | 'eraId' | 'warId'>,
  voice: CompendiumVoice
): { summary: string; body_markdown: string; epigraph?: string } | null {
  if (chapter.id === 'lore_prologue') {
    return buildGeographicPrologue(world, voice);
  }
  if (chapter.id === 'lore_ancient_kingdoms') {
    return buildAncientKingdomsChapter(world, voice);
  }
  if (chapter.id === 'lore_landmarks_waterways') {
    return buildLandmarksAndWaterwaysChapter(world, voice);
  }
  if (chapter.id === 'lore_trade_mints_guilds') {
    return buildTradeAndGuildsChapter(world, voice);
  }
  if (chapter.category === 'Cultures & Peoples') {
    const cu = (world.cultures || []).find((c) => `lore_${c.id}` === chapter.id || c.id === chapter.id);
    if (cu) return synthesizeCultureChapter(cu, world, voice);
  }
  if (chapter.category === 'Religions & Pantheons') {
    const rl = (world.religions || []).find((r) => `lore_${r.id}` === chapter.id || r.id === chapter.id);
    if (rl) return synthesizeReligionChapter(rl, world, voice);
  }
  if (chapter.houseName && chapter.id.startsWith('lore_house_')) {
    const hp = getAllHouseProfiles(world).find((h) => h.houseName.toLowerCase() === chapter.houseName!.toLowerCase());
    if (hp) return synthesizeHouseChapter(hp, world, voice);
  }
  if (chapter.stateId && chapter.category === 'Kingdoms & Empires') {
    const r = world.realms.find((x) => x.id === chapter.stateId);
    if (r) return synthesizeRealmChapter(r, world, voice);
  }
  if (chapter.burgId && chapter.category === 'Settlements & Citadels') {
    const b = world.burgs.find((x) => x.id === chapter.burgId);
    if (b) return synthesizeBurgChapter(b, world, voice);
  }
  if (chapter.characterId && chapter.category === 'Dynasties & Dramatis Personae') {
    const c = world.characters.find((x) => x.id === chapter.characterId);
    if (c) return synthesizeCharacterChapter(c, world, voice);
  }
  if (chapter.warId) {
    const ev = (world.history || []).find((h) => h.warRecord?.warId === chapter.warId);
    if (ev?.warRecord) return synthesizeWarChronicleChapter(ev.warRecord, voice);
  }
  if (chapter.eraId) {
    const era = clusterHistoricalEras(world).find((e) => e.id === chapter.eraId);
    if (era) return { summary: era.summary, body_markdown: era.narrativeByVoice[voice] };
  }
  return null;
}
