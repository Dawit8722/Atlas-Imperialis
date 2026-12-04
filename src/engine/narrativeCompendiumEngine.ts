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
import { formatCharacterDisplayName } from './personalityEngine';
import {
  formatCharacterWithHouseSafe,
  formatHouseLabel,
  formatTraitDisplayName,
  sanitizeChronicleText,
  sanitizeHouseName,
} from './namingEngine';
import { compileFictionChapters } from '../fiction/fictionCompiler';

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

  const seedHash = hashSeed(`${character.id}_${character.realmId}_${character.role}_${salt}_${traits.join('_')}`);
  // Always blend in 2 seeded chronicle proverbs so epigraphs stay varied across 30+ year chronicles
  const proverbA = CHRONICLE_PROVERBS[seedHash % CHRONICLE_PROVERBS.length];
  const proverbB = CHRONICLE_PROVERBS[(seedHash >>> 5) % CHRONICLE_PROVERBS.length];
  if (matchingLines.length === 0) {
    matchingLines.push(...CHRONICLE_PROVERBS);
  } else {
    matchingLines.push(proverbA, proverbB);
  }

  const pickIdx = seedHash % matchingLines.length;
  const quote = matchingLines[pickIdx];
  const displayName = formatCharacterDisplayName(character);
  const titlePrefix = character.title && !displayName.startsWith(character.title) ? `${character.title} ` : '';

  const memorable =
    (character.memories || []).find((m) => m.type === 'pride' || m.type === 'vendetta' || m.type === 'trauma') ||
    (character.memories || [])[0];

  if (memorable) {
    return `"${quote}" — ${titlePrefix}${displayName}, following ${memorable.label} (Year ${memorable.year} AC)`;
  }

  const warEv = (world.history || []).find(
    (h) =>
      (h.category === 'War & Conquest' || h.category === 'Battle') &&
      (h.primaryActorId === character.id || h.realmId === character.realmId)
  );
  if (warEv) {
    return `"${quote}" — ${titlePrefix}${displayName}, during ${warEv.title} (${warEv.year} AC)`;
  }

  return `"${quote}" — ${titlePrefix}${formatCharacterWithHouseSafe(displayName, character.houseName)}`;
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

  let prose = '';
  if (voice === 'royal_chronicler') {
    prose = `Beyond the high crests rising nearly ${peakMeters.toLocaleString()} meters ${peakLocation}, where ${riverPhrase} carve seaward through ${topBiomes.join(' and ').toLowerCase() || 'varied provinces'}, ${worldName} unfolds as a ${template.toLowerCase()} realm of ${landPct}% habitable landmass and ${seaPct}% surrounding seas.\n\nAcross these latitudes—${tempRangeDesc}—${lakePhrase}, nourishing ${world.realms.length} sovereign crowns, ${world.counties.length} shires, and ${world.burgs.length} chartered settlements. ${bufferClause} Every road and river-ford recorded in this folio bears the memory of kings who marched across it to bind their realms into history.`;
  } else if (voice === 'spymaster_dossier') {
    prose = `Do not mistake the cartographer's ink for natural peace. Across ${worldName}'s ${template.toLowerCase()} terrain (${landPct}% dry soil, ${seaPct}% contested sea lanes), choke points dictate who rules and who bleeds. The crest rising ${peakMeters.toLocaleString()} meters ${peakLocation} screens smuggling passes, while ${riverPhrase} carry covert couriers twice as swiftly as royal post-horses.\n\n${lakePhrase}, leaving isolated valleys where rebel lords and blackmail networks thrive beyond crown bailiffs. ${bufferClause} Whoever controls the river confluences and mountain gaps holds a dagger to the throat of all ${world.realms.length} crowns.`;
  } else if (voice === 'guild_almanac') {
    const routeCount = world.tradeNetwork?.routes?.length || 0;
    const activeNodes = world.tradeNodes?.length || 0;
    prose = `From an assessor's vantage, ${worldName} is an integrated ${template.toLowerCase()} trade basin spanning ${landPct}% arable/extractive land and ${seaPct}% maritime corridors under a ${climate} regime. ${riverPhrase} supply the chief low-cost barge highways connecting inland kilns and iron mines to deepwater ports across ${routeCount} surveyed trade routes and ${activeNodes} customs nodes.\n\nThe high ridges peaking around ${peakMeters.toLocaleString()} meters ${peakLocation} raise overland freight tariffs, while ${topBiomes.join(', ').toLowerCase() || 'regional soils'} govern whether local markets enjoy grain surpluses or endure winter dearth. ${bufferClause}`;
  } else {
    prose = `Set on a ${template.toLowerCase()} world ${tempRangeDesc}, ${worldName} invites campaigns across ${topBiomes.join(', ') || 'varied frontiers'} dominated by ${peakMeters.toLocaleString()}-meter peaks ${peakLocation} and ${riverPhrase}. ${lakePhrase}, dividing ${world.realms.length} rival realms and ${world.burgs.length} settlements into fertile hearts and lawless marches.\n\n### Campaign Framing & Exploration Hooks\n- **The Highland Divide**: Smugglers and relic-hunters cross the passes ${peakLocation} before early blizzards seal the ridge.\n- **Riverborne Intrigue**: Barge captains plying ${riverPhrase} carry sealed charters, contraband saltpeter, and whispered rumors from every port.\n- **Chartered Enclaves**: ${bufferClause || 'Borderland marches shelter mercenaries, exiled heirs, and autonomous guilds.'}`;
  }

  return {
    name: `Prologue: The Lands & Waters of ${worldName}`,
    summary: `Geographic survey of ${worldName} (${template} · ${climate}), tracking ${totalRiversCount} rivers (${riverCells.length} river cells) and ${world.realms.length} sovereign crowns.`,
    body_markdown: prose,
    epigraph,
  };
}

// ============================================================================
// 3. AUTOMATIC HISTORICAL ERA & CAMPAIGN CLUSTERING
// ============================================================================

// ============================================================================
// 3. AUTOMATIC HISTORICAL ERA & CAMPAIGN CLUSTERING
// ============================================================================

function isFormalWarEvent(ev: HistoricalEvent): boolean {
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

function isBattleOrSiegeEvent(ev: HistoricalEvent): boolean {
  if (ev.category === 'Battle') return true;
  return /^(?:Battle of|Naval Battle|Field Battle|Relief Battle|Heroic Last Stand|Siege Laid:|Occupied:|Sacked & Ravaged:|Pillaged:)/i.test(
    ev.title || ''
  );
}

function extractEventCasualties(ev: HistoricalEvent): number {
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

function formatChronicleEventDescription(ev: HistoricalEvent, voice: CompendiumVoice): string {
  const raw = ev.description || '';
  if (voice === 'dm_gazetteer') return raw;
  return raw
    .replace(/\s*2d10 Clash:\s*[^.]+\./gi, '.')
    .replace(/\s*2d10\s*\[[^\]]+\][^.]*\./gi, '.')
    .replace(/\s*\[2d10:[^\]]+\]/gi, '')
    .replace(/\s*\(0 Tyranny(?:\s*·\s*0 Unrest)?\)/gi, '')
    .replace(/\.\s*\./g, '.')
    .replace(/\s{2,}/g, ' ')
    .trim();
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

  return [...bucket]
    .sort((a, b) => scoreEvent(b) - scoreEvent(a) || a.year - b.year)
    .slice(0, 5);
}

export function clusterHistoricalEras(world: WorldState): HistoricalEraCluster[] {
  const startYear = world.settings?.year ?? 1042;
  const endYear = Math.max(startYear, world.currentYear || startYear);
  const events = [...(world.history || [])].sort((a, b) => a.year - b.year);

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
    const emptySummary = `Since the founding year ${startYear} AC, ${world.realms.length} realms have consolidated their borders in relative peace across ${world.burgs.length} settlements.`;
    return [
      {
        id: 'era_1',
        roman: 'I',
        title: `Epoch I: The Concordat Dawn (${startYear}–${endYear} AC)`,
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

  // Cluster events into eras using turning points with a hard minimum 3-year gap per epoch (zero single-year micro-epochs)
  const buckets: HistoricalEvent[][] = [];
  let currentBucket: HistoricalEvent[] = [];
  let lastBreakYear = events[0].year;

  for (const ev of events) {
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
      buckets.push(currentBucket);
      currentBucket = [];
      lastBreakYear = ev.year;
    }
    currentBucket.push(ev);
  }
  if (currentBucket.length > 0) buckets.push(currentBucket);

  const livingHouseSet = new Set(
    (world.characters || [])
      .filter((c) => c.isAlive !== false && sanitizeHouseName(c.houseName))
      .map((c) => sanitizeHouseName(c.houseName))
  );
  const houseStats = new Map<string, { memberCount: number; hasNobleOrTitled: boolean; maxDeathYear: number }>();
  for (const ch of world.characters || []) {
    const hName = sanitizeHouseName(ch.houseName);
    if (!hName) continue;
    if (/^(Guildhouse|Syndicate|Yeomanry|The Crown|Guild of|Brotherhood)/i.test(hName)) continue;
    const entry = houseStats.get(hName) || { memberCount: 0, hasNobleOrTitled: false, maxDeathYear: -9999 };
    entry.memberCount += 1;
    if (
      ch.isNobleHouse !== false ||
      ch.titleTier === 'Emperor' ||
      ch.titleTier === 'King' ||
      ch.titleTier === 'Duke' ||
      ch.titleTier === 'Count'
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
  const warFallbackSubtitles = [
    'The Iron Tempest',
    'The Shattered Marches',
    'The Crimson Reckoning',
    'The Siege-Fires of the Frontier',
    'The War of Broken Oaths',
  ];
  const allBattleEvents = events.filter((e) => isBattleOrSiegeEvent(e));

  return buckets.map((bucket, idx) => {
    const eStart = bucket[0]?.year ?? startYear;
    const eEnd = bucket[bucket.length - 1]?.year ?? endYear;

    const formalWars = bucket.filter((e) => isFormalWarEvent(e));
    const uniqueWarIds = new Set(formalWars.map((w) => w.warRecord?.warId || w.id));
    const warsCount = uniqueWarIds.size;

    const battles = bucket.filter((e) => isBattleOrSiegeEvent(e));
    const coronations = bucket.filter((e) => e.category === 'Coronation');
    const intrigues = bucket.filter((e) => {
      const eid = (e.id || '').toLowerCase();
      return (
        e.category === 'Assassination' ||
        e.category === 'Justice & Trials' ||
        eid.startsWith('plot_') ||
        eid.startsWith('hist_plot_') ||
        eid.startsWith('secret_') ||
        eid.startsWith('hist_secret_') ||
        eid.startsWith('trial_') ||
        eid.startsWith('hist_trial_') ||
        eid.startsWith('hist_scandal_')
      );
    });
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

    // Name the Era evocatively without repeating identical subtitles back-to-back
    let eraSubtitle = 'The Years of Consolidation';
    let triggerReason = 'Regional Diplomacy';
    if (warsCount >= 2 && (bankruptRealms.length > 0 || famineBurgs.length > 0)) {
      eraSubtitle = 'The Age of Ash & Empty Vaults';
      triggerReason = 'Protracted Warfare & Fiscal Strain';
    } else if (warsCount >= 2 || battles.length >= 5 || totalCasualties >= 2000) {
      eraSubtitle =
        warFallbackSubtitles.find((t) => !usedSubtitles.has(t)) ||
        `The Iron Tempest (${toRoman(idx + 1)})`;
      triggerReason = `${warsCount || battles.length} Major Campaigns`;
    } else if (intrigues.length >= 3) {
      eraSubtitle = 'The Era of Poisoned Letters';
      triggerReason = 'Courtly Intrigue & Succession Plots';
    } else if (coronations.length >= 2) {
      eraSubtitle = 'The Shifting of Crowns';
      triggerReason = `${coronations.length} Royal Investitures`;
    } else if (deaths.length >= 2) {
      eraSubtitle = 'The Passing of the Old Guard';
      triggerReason = 'Generational Succession';
    }
    if (usedSubtitles.has(eraSubtitle)) {
      const alternates = [
        'The Shifting of Banners',
        'The Years of Steel & Parchment',
        'The Restless Marches',
        'The Twilight of Old Charters',
      ];
      eraSubtitle = alternates.find((a) => !usedSubtitles.has(a)) || `${eraSubtitle} (${eStart} AC)`;
    }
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

    const casualtyPhrase =
      totalCasualties > 0
        ? `claiming an estimated ${totalCasualties.toLocaleString()} military and civilian lives`
        : 'reshaping feudal marches across the frontier';

    const royalProse = sanitizeChronicleText(
      `Between ${spanLabel}, the chronicles record ${warsCount} formal ${
        warsCount === 1 ? 'war' : 'wars'
      }, ${battles.length} pitched ${battles.length === 1 ? 'battle & siege' : 'battles & sieges'}, and ${coronations.length} royal ${
        coronations.length === 1 ? 'coronation' : 'coronations'
      }, ${casualtyPhrase}.${
        warNames.length > 0 ? ` Prominent campaigns included ${warNames.join('; ')}.` : ''
      }${
        extinguishedHouses.length > 0
          ? ` The senior lines of House ${extinguishedHouses.join(', House ')} passed into memory.`
          : ''
      }\n\n### Principal Annals\n${formatBulletsForVoice('royal_chronicler')}`
    );

    const spymasterProse = sanitizeChronicleText(
      `Public chroniclers celebrate treaties during ${spanLabel}, yet cipher logs reveal ${intrigues.length} recorded trials, plots, or dynastic scandals beneath ${warsCount} overt wars. Every succession (${coronations.length}) redistributed court hooks and blackmail files faster than swords shifted borders.${
        extinguishedHouses.length > 0
          ? ` Several extinguished houses (${extinguishedHouses.join(', ')}) left unclaimed debts and bitter bastards.`
          : ''
      }\n\n### Intelligence Digest\n${formatBulletsForVoice('spymaster_dossier')}`
    );

    const guildProse = sanitizeChronicleText(
      `Across ${spanLabel}, ${warsCount} campaigns and ${battles.length} sieges disrupted caravan schedules, ${
        devastatedBurgs.length > 0 ? `scarring commerce in ${devastatedBurgs.slice(0, 4).join(', ')}` : 'pressuring ironware and timber reserves'
      }.${
        bankruptRealms.length > 0 ? ` Crown treasuries buckled into default in ${bankruptRealms.join(', ')}.` : ''
      }${
        famineBurgs.length > 0 ? ` Grain reserves collapsed into acute famine within ${famineBurgs.slice(0, 4).join(', ')}.` : ''
      }\n\n### Market & Ledger Timeline\n${formatBulletsForVoice('guild_almanac')}`
    );

    const dmProse = sanitizeChronicleText(
      `Use **${title}** as recent living memory for NPCs: veteran soldiers remember ${
        warNames[0] || battles[0]?.title || 'the frontier levies'
      }, while elders recall ${
        famineBurgs.length > 0
          ? `the grain riots of ${famineBurgs[0]}`
          : coronations.length > 0
          ? `the oaths sworn at the coronation bells`
          : 'the border skirmishes'
      }.\n\n### Rumors & Adventure Seeds\n${formatBulletsForVoice('dm_gazetteer')}`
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
      summary: `${warsCount} wars · ${battles.length} battles/sieges · ${totalCasualties.toLocaleString()} casualties · ${coronations.length} coronations (${spanLabel})`,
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
  const secretList = realmChars.flatMap((c) => (c.knownSecrets || []).map((s) => `${c.name}: ${s}`));
  const crimeList = realmChars.flatMap((c) => (c.crimes || []).map((cr) => `${c.name} (${cr.crimeType})`));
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
        { type: 'heraldry', targetId: realm.id, caption: `Sovereign Arms of ${realm.name}` },
        { type: 'region_map', targetId: realm.id, caption: `Survey Plate of ${realm.name} and Surrounding Marches` },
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

  let body = '';
  let summary = '';

  if (voice === 'royal_chronicler') {
    summary = isExiledCourt
      ? `${realm.government} of ${realm.culture} heritage · Court in Exile (0 subjects).`
      : `${realm.government} of ${realm.culture} heritage · Seat at ${capital!.name} (${totalPop.toLocaleString()} subjects).`;
    const allies = (realm.alliedRealmIds || [])
      .map((id) => world.realms.find((r) => r.id === id)?.name)
      .filter(Boolean);
    const monLineage = monarch ? formatCharacterWithHouseSafe(formatCharacterDisplayName(monarch), monarch.houseName) : 'the Ruling Line';
    const rawLegend = (realm.foundingLegend || 'ancient compacts of crown and sword').trim();
    const legendPhrase = /^(Founded|Forged|Established|Proclaimed|Chartered)\b/i.test(rawLegend)
      ? `honors its founding charter (${rawLegend.charAt(0).toLowerCase()}${rawLegend.slice(1)})`
      : `upholds ${rawLegend}`;
    body = `### Crown & Realm\nUnder the sovereign banner of ${monLineage}, ${realm.name} governs ${
      isExiledCourt
        ? `an exiled court without settled lands (${realmCounties.length} lost shires, 0 subjects)`
        : `${realmCounties.length} shires and ${realmBurgs.length} loyal settlements totaling ${totalPop.toLocaleString()} subjects`
    }. Reared in the ${realm.culture} tongue and consecrated to ${realm.religion}, the court ${legendPhrase}.\n\n### Monuments & Martial Renown\n${
      isExiledCourt
        ? 'From its Court in Exile, '
        : `At the royal seat of ${capital!.name} (${capital!.population.toLocaleString()} souls), `
    }${
      builtWonders.length > 0
        ? `architects and masons raised ${builtWonders.slice(0, 3).join(', ')} as enduring monuments to the dynasty.`
        : isExiledCourt
        ? 'dispossessed retainers guard the dynastic signet while plotting the reclamation of lost fiefs.'
        : 'watchtowers and guildhalls anchor royal law across the hearthlands.'
    }${
      warsWon > 0
        ? ` On the field of honor, the sovereign's host has claimed ${warsWon} recorded ${warsWon === 1 ? 'victory' : 'victories'}.`
        : ''
    }${
      charter
        ? `\n\n### Sovereignty Charter — ${charter.archetype}\n${charter.reason} (${charter.title}, backed by +${charter.defenseBonusPct}% defensive deterrence).`
        : ''
    }${
      allies.length > 0
        ? `\n\n### Sworn Alliances\nThe crown maintains sworn treaties of amity with ${allies.join(', ')}.`
        : ''
    }`;
  } else if (voice === 'spymaster_dossier') {
    summary = `Covert intelligence brief on ${realm.name}: ${hooksHeld.length} active hooks, ${crimeList.length} documented offenses.`;
    const monarchStress = monarch?.stressCopingMechanism
      ? `${monarch.name} retreats into **${monarch.stressCopingMechanism}** when pressure mounts, driven by ${monarch.tragicFlaw.toLowerCase()}.`
      : monarch
      ? `${monarch.name} guards against rival claimants while concealing *${monarch.tragicFlaw.toLowerCase()}*.`
      : 'The throne room remains a nest of competing whisperers.';
    const factionNames = (world.factions || [])
      .filter((f) => realmChars.some((c) => c.id === f.leaderId))
      .map((f) => f.name);
    body = `### Courtly Fault Lines\n${monarchStress}${
      copingChars.length > 0
        ? ` Across the council, ${copingChars
            .slice(0, 3)
            .map((c) => `${c.name} (${c.stressCopingMechanism})`)
            .join(', ')} exhibit telltale vices easily turned into leverage.`
        : ''
    }\n\n### Hooks, Offenses & Bastard Claims\n${
      hooksHeld.length > 0
        ? hooksHeld
            .slice(0, 4)
            .map((h) => `- **${h.type} Hook on ${h.targetName}**: ${h.reason}`)
            .join('\n')
        : '- No formal blackmail writs are sealed in the chancery vault yet.'
    }\n${
      crimeList.length > 0
        ? `- **Whispered Crimes**: ${crimeList.slice(0, 3).join('; ')}`
        : ''
    }${
      bastards.length > 0
        ? `\n- **Unacknowledged Bloodlines**: ${bastards.length} court figure(s) carry contested or illegitimate lineage ties.`
        : ''
    }${
      factionNames.length > 0
        ? `\n- **Seditious Circles**: Watchers track ${factionNames.join(', ')}.`
        : ''
    }`;
  } else if (voice === 'guild_almanac') {
    summary = `Economic ledger of ${realm.name}: Standard of Living ${resolvedSoL} · Tools & Ironware ${avgToolsPct}% · Vault ${(realm.treasury || 0).toLocaleString()}g.`;
    const isBankrupt = (realm.budget?.bankruptcyUntilYear || 0) >= world.currentYear;
    const debt = Math.round(realm.budget?.domesticDebtOwed || 0);
    const currency = world.economy?.realmCurrencies?.[realm.id];
    body = `### Fiscal & Monetary Standing\nThe crown fisc of ${realm.name} currently holds ${Math.round(realm.treasury || 0).toLocaleString()} gold${
      currency
        ? ` minted as **${currency.currencyName}** (${Math.round(currency.coinPurity * 100)}% purity, ${currency.inflationRate.toFixed(1)}% price drift)`
        : ''
    }.${isBankrupt ? ' **WARNING: Crown Bankruptcy Decree is active, depressing credit and mercenary discipline.**' : ''}${
      debt > 0 ? ` Domestic patrician debt stands at ${debt.toLocaleString()} gold.` : ''
    } Average municipal Standard of Living across ${realmBurgs.length} burgs registers at **${resolvedSoL}**, with Tools & Ironware workshops operating at **${avgToolsPct}%** capacity.\n\n### Supply Chains, Nodes & Bottlenecks\n${
      realmNodes.length > 0
        ? `- **Trade Nodes**: Clearing customs through ${realmNodes.map((n) => n.name).join(', ')}.`
        : '- **Trade Nodes**: Relies on regional overland fairs.'
    }${embargoedNames.length > 0 ? `\n- **Active Embargoes**: Trade severed with ${embargoedNames.join(', ')}.` : ''}${
      famineBurgs.length > 0
        ? `\n- **Grain & Food Distress**: Rationing or famine reported in ${famineBurgs.map((b) => b.name).join(', ')}.`
        : '\n- **Food Security**: Municipal granaries remain solvent.'
    }\n${
      bottleneckNotes.length > 0
        ? bottleneckNotes.map((n) => `- **Input Shortage**: ${n}`).join('\n')
        : '- **Artisan Output**: No severe raw-material halts logged this season.'
    }`;
  } else {
    summary = `DM Campaign Brief for ${realm.name}: ${activeWars.length} active wars · ${realmBurgs.length} quest hubs.`;
    const troubledBurg = devastatedBurgs[0] || famineBurgs[0] || realmBurgs[0];
    const rivalRealm = (realm.enemyRealmIds || [])
      .map((id) => world.realms.find((r) => r.id === id))
      .find(Boolean);
    const schemer = realmChars.find((c) => Boolean(c.activeScheme) || (c.darkSecret && c.darkSecret !== 'None'));
    body = `### Setting Tone & Tension\nTravelers entering ${realm.name} via ${capital?.name || 'its Court in Exile'} immediately sense ${
      activeWars.length > 0
        ? `war-levies mustering for ${activeWars[0].casusBelli || 'contested claims'}`
        : charter
        ? `the proud autonomy of a ${charter.archetype}`
        : `uneasy courtly ambition beneath ${realm.government.toLowerCase()} pomp`
    }.${
      devastatedBurgs.length > 0
        ? ` Ash-blackened walls in ${devastatedBurgs.map((b) => b.name).join(', ')} shelter desperate refugees and looters.`
        : ''
    }\n\n### Tavern Rumors\n- *"The blacksmiths in ${capital?.name || 'the borderlands'} cannot get enough charcoal and iron—someone is buying up every blade ahead of winter."*\n- *"They say ${monarch ? monarch.name : 'the ruler'} never sleeps without two guards since ${monarch?.tragicFlaw ? `falling prey to ${monarch.tragicFlaw.toLowerCase()}` : 'the last council vote'}."*\n\n### Three Actionable Plot Hooks\n1. **The ${troubledBurg ? troubledBurg.name : 'Border'} Crisis**: ${
      troubledBurg && (troubledBurg.devastation || 0) >= 15
        ? `Scavengers unearth a sealed vault beneath the ruined quarter of ${troubledBurg.name} while ${rivalRealm ? rivalRealm.name : 'bandit captains'} close in.`
        : famineBurgs.length > 0
        ? `A grain barge bound for ${famineBurgs[0].name} vanished along the river—mercenaries or rival guild factors hold the cargo.`
        : `Local merchants hire the party to escort a high-tariff caravan safely to ${capital?.name || 'the capital'}.`
    }\n2. **Courtly Leverage**: ${
      schemer && schemer.darkSecret && schemer.darkSecret !== 'None'
        ? `${schemer.name} offers silver to bury evidence concerning *${schemer.darkSecret}*, while a rival bidder pays double for proof.`
        : `An unsigned cipher letter points toward treason in the chancery of ${realm.name}.`
    }\n3. **Frontier Expedition**: ${
      realmPins[0]
        ? `Investigate **${realmPins[0].label}** (${realmPins[0].category}): ${realmPins[0].notes || 'Old ruins stir with forgotten wards.'}`
        : `Chart a disputed border pass against raiders loyal to ${rivalRealm?.name || 'mountain clans'}.`
    }`;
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
        ...(burg.coatOfArms ? [{ type: 'heraldry' as const, targetId: burg.id, caption: `Civic Seal of ${burg.name}` }] : []),
      ];

  const epigraph = existing?.epigraph || generateCharacterEpigraph(owner, world, burg.id);

  let summary = '';
  let body = '';

  if (voice === 'royal_chronicler') {
    summary = `${burg.type} of ${realm?.name || 'the Realm'} · ${burg.population.toLocaleString()} souls · Primary Staple: ${burg.tradeGood}.`;
    body = `### Civic Seat & Charter\nFounded upon ${burg.settlementSite || 'a strategic river crossing'}, ${burg.name} rises as a ${burg.type.toLowerCase()} of ${burg.population.toLocaleString()} inhabitants within ${realm?.name || 'the realm'}${
      owner ? `, held in fief by ${formatCharacterDisplayName(owner)}` : ''
    }. Its banners honor ${burg.culture} customs${burg.isHolySite ? ' and guard an anointed Holy Site drawing pilgrims from across the marches' : ''}.\n\n### Landmarks & Urban Works\n${
      builtNames.length > 0
        ? `The skyline is anchored by ${builtNames.slice(0, 5).join(', ')}.`
        : 'Timber palisades, granary cellars, and the municipal guildhall frame the central square.'
    } ${burg.lore || ''}`;
  } else if (voice === 'spymaster_dossier') {
    summary = `Municipal dossier on ${burg.name}: Unrest ${Math.round(burg.unrest || 0)}% · Garrison ${burg.garrisonCount || 0}.`;
    body = `### Garrison, Unrest & Weak Points\nBehind the polite facade of ${burg.name} (${burg.population.toLocaleString()} souls), civic unrest registers at **${Math.round(burg.unrest || 0)}%** and devastation stands at **${Math.round(burg.devastation || 0)}%**. Only ${burg.garrisonCount || 0} men-at-arms walk the walls${
      owner ? `, answering to ${owner.name} whose weakness is *${owner.tragicFlaw.toLowerCase()}*` : ''
    }.\n\n### Smugglers & Whisper Networks\n- **Food Vulnerability**: Granary status is **${burg.foodSecurity || 'SECURE'}** (${(burg.monthsOfFoodReserves ?? 2).toFixed(1)} months reserve).\n- **Pressure Point**: ${
      bottlenecks.length > 0
        ? `Artisans are starved of ${bottlenecks.map((b) => b.bottleneckInput || b.commodity).join(', ')}—easy tinder for a guild strike.`
        : `Rival agents compete for dockside warehouse keys and toll exemptions.`
    }`;
  } else if (voice === 'guild_almanac') {
    summary = `Market Almanac for ${burg.name}: SoL ${(burg.standardOfLiving ?? 1).toFixed(2)} · Tools ${Math.round(toolsRate * 100)}% · Export ${burg.tradeGood}.`;
    body = `### Production, Surpluses & Bottlenecks\n${burg.name} clears trade across ${burg.connectedRouteCount || 1} connected routes with municipal coffers holding ${Math.round(burg.treasury || 0).toLocaleString()} gold. Standard of Living stands at **${(burg.standardOfLiving ?? 1).toFixed(2)}**, and **Tools & Ironware** workshops operate at **${Math.round(toolsRate * 100)}%** capacity.\n\n### Commodity Balance\n${
      surpluses.length > 0
        ? `- **Primary Surpluses**: ${surpluses.map((s) => `${s.commodity} (+${(s.monthlyProduction - s.monthlyConsumption).toFixed(1)}/mo @ ${s.currentPrice.toFixed(1)}g)`).join('; ')}`
        : `- **Primary Export**: ${burg.tradeGood}`
    }\n${
      bottlenecks.length > 0
        ? `- **Production Bottlenecks**: ${bottlenecks.map((b) => `${b.commodity} halted at ${Math.round((b.throughputRate ?? 0) * 100)}% lacking ${b.bottleneckInput || 'inputs'}`).join('; ')}`
        : '- **Workshop Flow**: Inputs are arriving on schedule.'
    }\n- **Infrastructure**: ${builtNames.slice(0, 5).join(', ') || 'Standard parish market stalls'}`;
  } else {
    summary = `DM Gazetteer for ${burg.name} (${burg.type}) · Hook: ${burg.foodSecurity === 'FAMINE' ? 'Granary Crisis' : bottlenecks[0]?.commodity || burg.tradeGood}.`;
    body = `### Arrival & Atmosphere\nAt first sight, ${burg.name} (${burg.population.toLocaleString()} people) smells of ${
      burg.tradeGood.toLowerCase()
    }${burg.isStarving ? ' and damp ash from rationed hearths' : ' and damp river stone'}. ${
      owner ? `Local authority rests with **${owner.name}** (*${owner.aiArchetype}*), who desires *${owner.ambition.toLowerCase()}*.` : ''
    }\n\n### Local Encounters & Rumors\n- **Market Squabble**: Factors argue furiously over prices of **${bottlenecks[0]?.commodity || burg.tradeGood}**.\n- **District Secret**: ${
      builtNames.some((n) => n.toLowerCase().includes('dilapidated'))
        ? `A dilapidated ward hides squatters, smugglers, and a forgotten cellar passage.`
        : `Behind the ${builtNames[0] || 'town hall'}, night couriers drop wax-sealed packets before dawn.`
    }`;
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

  const safeCharHouse = sanitizeHouseName(char.houseName);
  const houseLabel = formatHouseLabel(safeCharHouse);
  const hasSecret = Boolean(char.darkSecret && char.darkSecret !== 'None');
  const secretIsPublic = Boolean(char.darkSecretRevealed || (hasSecret && (char.knownSecrets || []).includes(char.darkSecret!)));
  const plates: CompendiumPlate[] = existing?.plates?.length
    ? existing.plates
    : [
        { type: 'heraldry', targetId: char.id, caption: `Personal Achievement of ${displayName}` },
        { type: 'pedigree', targetId: char.id, caption: houseLabel ? `Three-Generation Lineage of ${houseLabel}` : `Personal Pedigree of ${displayName}` },
      ];

  const memories = (char.memories || []).slice(0, 4);
  const hooksHeld = char.hooksHeld || [];
  const crimes = char.crimes || [];

  const spoilerLines = [
    hasSecret ? `- **Hidden Vulnerability**: ${char.darkSecret}` : '',
    char.activeScheme ? `- **Active Scheme**: Plotting ${char.activeScheme.type} against ${char.activeScheme.targetName} (${char.activeScheme.motive})` : '',
    ...hooksHeld.slice(0, 3).map((h) => `- **Blackmail Hook**: ${h.type} leverage over ${h.targetName} (${h.reason})`),
  ].filter(Boolean);
  const spoilerBlocks: Array<{ title: string; markdown: string }> =
    spoilerLines.length > 0
      ? [{ title: 'Private Truths & Dark Secret', markdown: spoilerLines.join('\n') }]
      : [];

  let summary = '';
  let body = '';

  if (voice === 'royal_chronicler') {
    const houseClause = houseLabel ? `of ${houseLabel}` : `of ${realm?.name || 'the Court'}`;
    summary = `${char.isAlive ? 'Living' : 'Late'} ${char.role} ${houseClause} (${realm?.name || 'Independent'}) · Age ${char.age}.`;
    body = `### Lineage & Bearing\n${displayName}${houseLabel && !displayName.toLowerCase().includes(houseLabel.toLowerCase()) ? ` of **${houseLabel}**` : ''} (*"${char.houseMotto}"*) serves ${realm?.name || 'the realm'} as **${char.role}**. Known across court for **${traits}**, ${char.gender === 'female' ? 'she' : 'he'} pursues *${char.ambition.toLowerCase()}* while upholding the oath: *${char.sacredOath}*.\n\n### Deeds & Kinship\n${
      (char.battlesWon || 0) > 0 ? `- **Martial Record**: Commanded in ${char.battlesFought || char.battlesWon} engagements with ${char.battlesWon} victories.\n` : ''
    }${spouse ? `- **Consort**: Wed to ${formatCharacterDisplayName(spouse)}.\n` : ''}${
      heir ? `- **Designated Heir**: ${formatCharacterDisplayName(heir)}.\n` : ''
    }${
      memories.length > 0
        ? `\n### Remembered Milestones\n${memories.map((m) => `- **Year ${m.year} AC** — *${m.label}*: ${m.detail}`).join('\n')}`
        : ''
    }`;
  } else if (voice === 'spymaster_dossier') {
    summary = `Dossier on ${displayName}: ${char.aiArchetype} · Flaw: ${char.tragicFlaw}.`;
    body = `### Psychological Profile & Vices\nBeneath the official style of ${char.role}, ${displayName} is driven by **${char.aiArchetype}** impulses and undermined by **${char.tragicFlaw.toLowerCase()}**.${
      char.stressCopingMechanism ? ` Under intense stress, agents note bouts of **${char.stressCopingMechanism}**.` : ''
    }${hasSecret && secretIsPublic ? ` Exposed secret on file: *${char.darkSecret}*.` : ' No confirmed treasonous secret is on open record.'}\n\n### Leverage, Crimes & Grudges\n${
      hooksHeld.length > 0
        ? hooksHeld.slice(0, 4).map((h) => `- **Holds ${h.type} Hook** on ${h.targetName}: ${h.reason}`).join('\n')
        : '- No open hooks documented.'
    }${
      crimes.length > 0
        ? `\n- **Implicating Offenses**: ${crimes.map((cr) => cr.crimeType).join(', ')}`
        : ''
    }${
      (char.grudges || []).length > 0
        ? `\n- **Recorded Grudges**: ${(char.grudges || []).slice(0, 3).map((g) => `${g.reason} (${g.value})`).join('; ')}`
        : ''
    }`;
  } else if (voice === 'guild_almanac') {
    const burgsOwned = world.burgs.filter((b) => b.ownerId === char.id);
    summary = `Estate & Patronage Record of ${displayName}: Purse ${Math.round(char.treasury || 0).toLocaleString()}g · ${burgsOwned.length} fiefs.`;
    body = `### Fiefs, Purse & Fiscal Policy\n${displayName} maintains a personal treasury of **${Math.round(char.treasury || 0).toLocaleString()} gold** under a **${char.fiscalStance || 'Balanced'}** household stance. Direct municipal governance covers ${
      burgsOwned.length > 0 ? burgsOwned.map((b) => `${b.name} (${b.tradeGood})`).join(', ') : 'salaried court stipends without direct burg title'
    }.\n\n### Stewardship & Credit\n- **Stewardship Aptitude**: ${char.baseStewardship} · **Men-at-Arms**: ${char.menAtArms || 0}\n- **Traits Affecting Guilds**: ${traits}`;
  } else {
    summary = `NPC Card for ${displayName} (${char.role}${houseLabel ? `, ${houseLabel}` : ''}).`;
    const voiceQuirk =
      char.baseIntrigue >= 12
        ? 'Speaks in quiet half-sentences, pausing to watch who shifts their weight.'
        : char.baseMartial >= 12
        ? 'Crisp, clipped cadence—stands straight even in parlor rooms.'
        : 'Measured, deliberate phrasing punctuated by dry amusement.';
    body = `### Roleplay Cue Sheet\n- **Personality**: ${traits} (${char.aiArchetype})\n- **Ideal & Ambition**: ${char.ambition}\n- **Bond**: Loyal to ${houseLabel || realm?.name || 'the Realm'} (*"${char.houseMotto}"*)${spouse ? ` and consort ${spouse.name}` : ''}\n- **Flaw**: ${char.tragicFlaw}\n- **Voice Quirk**: ${voiceQuirk}${hasSecret ? `\n\n### Private Truths & Dark Secret\n- **DM Secret**: *${char.darkSecret}*` : ''}`;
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
  const dispatches = (war.chapters || [])
    .slice(0, 8)
    .map((ch) => `- **Year ${ch.year} AC · ${ch.title}**: ${ch.summary}`)
    .join('\n');

  const summary = `${war.attackerRealmName} vs. ${war.defenderRealmName} (${span}) · ${war.battlesFought} battles · ${war.totalCasualties.toLocaleString()} casualties.`;

  let lead = '';
  if (voice === 'royal_chronicler') {
    lead = `### Campaign Narrative\nCalled to arms under *${war.casusBelli}*, **${war.attackerLeaderName}** of ${war.attackerRealmName} clashed against **${war.defenderLeaderName}** of ${war.defenderRealmName} across ${span}. After ${war.battlesFought} recorded engagements and ${war.totalCasualties.toLocaleString()} fallen, the war concluded as **${war.status}**.${war.treatySummary ? `\n\n> ${war.treatySummary}` : ''}`;
  } else if (voice === 'spymaster_dossier') {
    lead = `### Behind the Banners\nThough official heralds cited *${war.casusBelli}*, back-channel dispatches between ${war.attackerRealmName} and ${war.defenderRealmName} exposed deep succession anxieties. ${war.totalCasualties.toLocaleString()} corpses bought only: **${war.territoryChanged || war.status}**.`;
  } else if (voice === 'guild_almanac') {
    lead = `### Logistics & War Cost\nAcross ${war.battlesFought} engagements (${span}), war requisitioning drained ironware, horses, and grain corridors between ${war.attackerRealmName} and ${war.defenderRealmName}. Outcome: **${war.territoryChanged || war.status}**.`;
  } else {
    lead = `### Campaign Aftermath & Adventure Seeds\nScars of **${war.warTitle}** (${span}) still mark border bridges between ${war.attackerRealmName} and ${war.defenderRealmName}. Deserters, unburied war-banners, and contested patents of nobility linger near old siege lines.`;
  }

  return {
    summary,
    body_markdown: `${lead}\n\n### Campaign Dispatches\n${dispatches || '- Frontier mobilization recorded in royal muster rolls.'}`,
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

function resolveCrossLinks(
  text: string,
  targets: Array<{ id: string; name: string; aliases: string[]; isCharacter?: boolean }>,
  selfId: string,
  selfName: string
): { linkedText: string; linkedIds: string[] } {
  const linkedIds = new Set<string>();
  const selfAliasesLower = new Set<string>([selfName.toLowerCase()]);
  const selfTarget = targets.find((t) => t.id === selfId);
  if (selfTarget) {
    for (const a of selfTarget.aliases) selfAliasesLower.add(a.toLowerCase());
  }

  // Build flat ID + unambiguous alias lookup map for existing [[Links]]
  const lookup = new Map<string, string>();
  for (const t of targets) {
    lookup.set(t.id.toLowerCase(), t.id);
    lookup.set(t.name.toLowerCase(), t.id);
    for (const a of t.aliases) {
      if (!lookup.has(a.toLowerCase())) lookup.set(a.toLowerCase(), t.id);
    }
  }

  // Preserve already-written [[Links]] (supporting explicit [[id|Display]] syntax)
  const working = text.replace(/\[\[([^\]]+)\]\]/g, (full, inner: string) => {
    const clean = inner.split('|')[0].trim().toLowerCase();
    const foundId = lookup.get(clean);
    if (foundId && foundId !== selfId) {
      linkedIds.add(foundId);
    }
    return full;
  });

  // Count how many distinct targets claim each term to block ambiguous collisions
  const termOwnerCount = new Map<string, number>();
  for (const t of targets) {
    const uniq = new Set<string>([t.name.trim().toLowerCase(), ...t.aliases.map((a) => a.trim().toLowerCase())]);
    for (const termLower of uniq) {
      if (termLower.length < 4) continue;
      termOwnerCount.set(termLower, (termOwnerCount.get(termLower) || 0) + 1);
    }
  }

  // Collect unambiguous matchable terms across canonical targets, sorted longest-first
  const candidateTerms: Array<{ id: string; term: string; regex: RegExp }> = [];
  const seenTerms = new Set<string>();

  for (const t of targets) {
    if (t.id === selfId) continue;
    const allTerms = [t.name, ...t.aliases];
    for (const rawTerm of allTerms) {
      const term = rawTerm.trim();
      const lower = term.toLowerCase();
      if (term.length < 4) continue;
      // Never auto-link characters on bare single-word first names (prevents newborn/commoner name collisions)
      if (t.isCharacter && term.split(/\s+/).length < 2) continue;
      // Skip any term shared by multiple distinct chapters
      if ((termOwnerCount.get(lower) || 0) > 1) continue;
      if (selfAliasesLower.has(lower)) continue;
      if (seenTerms.has(lower)) continue;
      // Avoid matching generic multi-clause Era headers unless written explicitly
      if (/^Epoch\s+[IVX]+:/i.test(term)) continue;
      seenTerms.add(lower);
      candidateTerms.push({
        id: t.id,
        term,
        regex: new RegExp(`(^|[^A-Za-z0-9_\\[])(${escapeRegex(term)})(?=$|[^A-Za-z0-9_\\]])`),
      });
    }
  }

  candidateTerms.sort((a, b) => b.term.length - a.term.length);
  const activeCandidates = candidateTerms.slice(0, 320);

  const lines = working.split('\n');
  for (let li = 0; li < lines.length; li++) {
    const line = lines[li];
    if (!line.trim() || line.startsWith('#') || line.startsWith('>')) continue;

    // Split line into link/non-link segments so we never create nested [[[[...]]]]
    let chunks: Array<{ text: string; isLink: boolean }> = line
      .split(/(\[\[[^\]]+\]\])/g)
      .filter((s) => s.length > 0)
      .map((s) => ({ text: s, isLink: s.startsWith('[[') && s.endsWith(']]') }));

    for (const cand of activeCandidates) {
      if (linkedIds.has(cand.id)) continue;

      let matchedThisTerm = false;
      const nextChunks: Array<{ text: string; isLink: boolean }> = [];

      for (const ch of chunks) {
        if (ch.isLink || matchedThisTerm) {
          nextChunks.push(ch);
          continue;
        }
        const m = cand.regex.exec(ch.text);
        if (!m || m.index === undefined) {
          nextChunks.push(ch);
          continue;
        }
        const prefix = m[1] || '';
        const matchedWord = m[2];
        const matchStart = m.index + prefix.length;
        const matchEnd = matchStart + matchedWord.length;

        const before = ch.text.slice(0, matchStart);
        const after = ch.text.slice(matchEnd);
        if (before) nextChunks.push({ text: before, isLink: false });
        nextChunks.push({ text: `[[${cand.id}|${matchedWord}]]`, isLink: true });
        if (after) nextChunks.push({ text: after, isLink: false });

        linkedIds.add(cand.id);
        matchedThisTerm = true;
      }

      chunks = nextChunks;
    }

    lines[li] = chunks.map((c) => c.text).join('');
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
    if (ent.stateId && ent.category === 'Kingdoms & Empires') storedByStateId.set(ent.stateId, ent);
    if (ent.burgId && ent.category === 'Settlements & Citadels') storedByBurgId.set(ent.burgId, ent);
    if (ent.characterId && ent.category === 'Dynasties & Dramatis Personae') storedByCharId.set(ent.characterId, ent);
  }

  const rawChapters: CompendiumChapter[] = [];
  const consumedStoredIds = new Set<string>();

  // 1. Volume I: Mythic Geographic Prologue + Cultures + Religions
  const prologueStored = storedById.get('lore_prologue');
  if (prologueStored) consumedStoredIds.add(prologueStored.id);
  const prologueData = buildGeographicPrologue(world, voice);
  rawChapters.push({
    id: prologueStored?.id || 'lore_prologue',
    volumeId: 'genesis',
    category: 'Geography & Landmarks',
    name: prologueStored?.isLocked ? prologueStored.name : prologueData.name,
    summary: prologueStored?.isLocked ? prologueStored.summary : prologueData.summary,
    body_markdown: prologueStored?.isLocked ? prologueStored.body_markdown : prologueData.body_markdown,
    epigraph: prologueStored?.epigraph || prologueData.epigraph,
    plates: prologueStored?.plates || [],
    linkedIds: prologueStored?.linkedIds || [],
    backlinks: [],
    chapterOrder: prologueStored?.chapterOrder ?? 1,
    isLocked: Boolean(prologueStored?.isLocked),
    isSecret: Boolean(prologueStored?.isSecret),
    isSynthesized: !prologueStored?.isLocked,
    sourceEntityId: prologueStored?.id,
    tags: ['Geography', 'Prologue'],
  });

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
        plates: st.plates || [],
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
      const body =
        voice === 'guild_almanac'
          ? `### Craft & Architecture\nThe **${cu.name}** peoples build in the **${cu.architectureStyle || 'Stone & Timber'}** tradition and carry a **${cu.ethos}** outlook on commerce and labor.\n\n### Customs\n${(cu.customs || [cu.folklore]).map((x) => `- ${x}`).join('\n')}`
          : `### Heritage & Traditions\nRooted in **${cu.heritage}** traditions within the **${cu.languageGroup}** tongue, the **${cu.name}** uphold a **${cu.ethos}** ethos and fight with **${cu.martialTradition || 'levy pikes and horse'}**.\n\n### Folklore & Customs\n${cu.folklore}${(cu.customs || []).length > 0 ? `\n\n${(cu.customs || []).map((c) => `- ${c}`).join('\n')}` : ''}`;
      rawChapters.push({
        id: st?.id || `lore_${cu.id}`,
        volumeId: 'genesis',
        category: 'Cultures & Peoples',
        name: `People of ${cu.name}`,
        summary: `${cu.ethos} culture of ${cu.heritage} lineage.`,
        body_markdown: body,
        plates: st?.plates || [],
        linkedIds: [],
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
    const holyBurg = world.burgs.find((b) => b.id === rel.holySiteBurgId);
    if (st?.isLocked) {
      rawChapters.push({
        id: st.id,
        volumeId: 'genesis',
        category: st.category,
        name: st.name,
        summary: st.summary,
        body_markdown: st.body_markdown,
        epigraph: st.epigraph,
        plates: st.plates || [],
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
      const body = `### Creed & Sacred Writ\nGuided by ${rel.clergyTitle || 'High Prelates'} under the sign of ${rel.symbol}, the faith of **${rel.name}** honors **${rel.deity}**${holyBurg ? ` from its sacred seat at ${holyBurg.name}` : ''}. Its scripture—*${rel.sacredText || 'The Book of Covenants'}*—teaches: ${rel.doctrine}.\n\n### Sacred Myth & Pilgrimage\n${rel.sacredMyth}${rel.pilgrimageRite ? `\n\n- **Pilgrimage Rite**: ${rel.pilgrimageRite}` : ''}`;
      rawChapters.push({
        id: st?.id || `lore_${rel.id}`,
        volumeId: 'genesis',
        category: 'Religions & Pantheons',
        name: rel.name,
        summary: `Devotion to ${rel.deity}${holyBurg ? ` centered at ${holyBurg.name}` : ''}.`,
        body_markdown: body,
        plates: st?.plates || [],
        linkedIds: [],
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
    const st = storedByStateId.get(realm.id) || storedById.get(`lore_${realm.id}`);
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

  // 3. Volume III: Great Houses & Personae (Living rulers, dukes, notable courtiers & stored portraits)
  const featuredChars: Character[] = [];
  const seenCharIds = new Set<string>();
  const addChar = (c: Character | undefined) => {
    if (!c || seenCharIds.has(c.id)) return;
    seenCharIds.add(c.id);
    featuredChars.push(c);
  };
  for (const r of world.realms || []) {
    addChar(world.characters.find((c) => c.id === r.rulerId));
  }
  for (const c of world.characters || []) {
    if (
      c.isAlive !== false &&
      (c.role === 'Monarch' ||
        c.role === 'Vassal Duke' ||
        c.role === 'Crown Heir' ||
        c.role === 'Spymaster' ||
        c.role === 'Marshal' ||
        Boolean(storedByCharId.get(c.id)?.isLocked))
    ) {
      addChar(c);
    }
    if (featuredChars.length >= 36) break;
  }

  featuredChars.forEach((char, idx) => {
    const st = storedByCharId.get(char.id) || storedById.get(`lore_${char.id}`);
    if (st) consumedStoredIds.add(st.id);
    const displayName = formatCharacterDisplayName(char);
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
          { type: 'pedigree', targetId: char.id, caption: sanitizeHouseName(char.houseName) ? `Lineage of House ${sanitizeHouseName(char.houseName)}` : `Lineage of ${displayName}` },
        ],
        linkedIds: st.linkedIds || [],
        backlinks: [],
        chapterOrder: st.chapterOrder ?? idx + 1,
        isLocked: true,
        isSecret: Boolean(st.isSecret),
        isSynthesized: false,
        sourceEntityId: st.id,
        characterId: char.id,
        stateId: char.realmId,
        tags: st.tags || ['House', char.houseName],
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
      chapterOrder: st?.chapterOrder ?? idx + 1,
      isLocked: false,
      isSecret: Boolean(st?.isSecret || syn.isSecret),
      isSynthesized: true,
      sourceEntityId: st?.id,
      characterId: char.id,
      stateId: char.realmId,
      tags: ['House', char.houseName, char.role],
      spoilerBlocks: syn.spoilerBlocks,
    });
  });

  // 4. Volume IV: Cities & Guilds (Capitals, saga sites & major burgs, sorted by capital + pop)
  const sagaBurgIds = new Set(
    (world.sagas || []).map((s) => s.locationBurgId).filter((id): id is string => Boolean(id))
  );
  const sortedBurgs = [...(world.burgs || [])]
    .sort(
      (a, b) =>
        (b.isCapital ? 1 : 0) - (a.isCapital ? 1 : 0) ||
        (sagaBurgIds.has(b.id) ? 1 : 0) - (sagaBurgIds.has(a.id) ? 1 : 0) ||
        b.population - a.population
    )
    .slice(0, 42);

  sortedBurgs.forEach((burg, idx) => {
    const st = storedByBurgId.get(burg.id) || storedById.get(`lore_${burg.id}`);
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

  // 5. Volume V: Clustered Historical Eras & Great War Campaigns
  const eras = clusterHistoricalEras(world);
  eras.forEach((era, idx) => {
    const st = storedById.get(`lore_${era.id}`);
    if (st) consumedStoredIds.add(st.id);
    rawChapters.push({
      id: st?.id || `lore_${era.id}`,
      volumeId: 'eras',
      category: 'Chronicles & Historical Eras',
      name: st?.isLocked ? st.name : era.title,
      summary: st?.isLocked ? st.summary : era.summary,
      body_markdown: st?.isLocked ? st.body_markdown : era.narrativeByVoice[voice],
      epigraph: st?.epigraph,
      plates: st?.plates || [],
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
  const warChronicles = (world.history || [])
    .filter((ev) => Boolean(ev.warRecord && ev.warRecord.chapters && ev.warRecord.chapters.length > 0))
    .slice(0, 12);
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
        plates: st.plates || [],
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
        plates: st?.plates || [{ type: 'region_map', targetId: wr.attackerRealmId, caption: `Theater of ${wr.warTitle}` }],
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

  // 6. Volume VI: High Sagas & Epics + locked/custom LoreEntities
  (world.sagas || []).forEach((saga: SagaStory, idx) => {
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

  // Include remaining custom or locked LoreEntities while excluding unconsumed unlocked auto-generated stubs
  for (const ent of storedEntities) {
    if (consumedStoredIds.has(ent.id)) continue;
    if (ent.id.startsWith('lore_fiction_') && !config.includeFictionVolume) continue;
    const isAutoGeneratedStub =
      ent.id.startsWith('lore_dyn_') ||
      ent.id.startsWith('lore_route_') ||
      ent.id.startsWith('lore_county_') ||
      ent.id.startsWith('lore_burg_') ||
      ent.id.startsWith('lore_char_') ||
      ent.id.startsWith('lore_state_') ||
      ent.id.startsWith('lore_fiction_') ||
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
    if (ch.characterId) {
      const c = charById.get(ch.characterId);
      if (c) {
        aliases.push(formatCharacterDisplayName(c));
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
      isCharacter: Boolean(ch.characterId),
    };
  });

  // Resolve [[Cross-Links]] and populate reverse Backlinks
  const backlinkMap = new Map<string, CompendiumBacklink[]>();
  const linkedChapters = filteredChapters.map((ch) => {
    const { linkedText, linkedIds } = resolveCrossLinks(
      ch.body_markdown,
      entityLinkTargets,
      ch.id,
      ch.name
    );
    const mergedLinks = Array.from(new Set([...(ch.linkedIds || []), ...linkedIds]));
    for (const targetId of mergedLinks) {
      if (targetId === ch.id) continue;
      const arr = backlinkMap.get(targetId) || [];
      if (!arr.some((b) => b.sourceId === ch.id)) {
        arr.push({ sourceId: ch.id, sourceName: ch.name, volumeId: ch.volumeId });
        backlinkMap.set(targetId, arr);
      }
    }
    return {
      ...ch,
      body_markdown: linkedText,
      linkedIds: mergedLinks,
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
  };
  for (const ch of finalChapters) {
    chaptersByVolume[ch.volumeId].push(ch);
  }

  const exposedVolumes = COMPENDIUM_VOLUMES.filter(
    (v) => v.id !== 'fiction' || Boolean(config.includeFictionVolume)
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

export function resolveCrossLinkTargetId(
  linkLabel: string,
  chapters: CompendiumChapter[]
): string | null {
  const targetPart = linkLabel.split('|')[0].trim().toLowerCase();
  const norm = targetPart;
  const bare = norm.replace(/^(lore_|char_|burg_|county_|realm_)+/, '');
  for (const ch of chapters) {
    const chNameLower = ch.name.toLowerCase();
    if (ch.id.toLowerCase() === norm || chNameLower === norm) return ch.id;
    if (ch.name.replace(' (Royal Seat)', '').toLowerCase() === norm) return ch.id;
    if (ch.name.startsWith('People of ') && ch.name.replace(/^People of\s+/, '').toLowerCase() === norm) {
      return ch.id;
    }
    if (ch.volumeId === 'realms' && stripRealmPrefix(ch.name).toLowerCase() === norm) {
      return ch.id;
    }
    if (ch.name.includes(': ') && ch.name.split(': ').slice(1).join(': ').toLowerCase() === norm) {
      return ch.id;
    }
    if (
      ch.stateId?.toLowerCase() === norm ||
      ch.burgId?.toLowerCase() === norm ||
      ch.characterId?.toLowerCase() === norm ||
      ch.id.toLowerCase() === `lore_${bare}`
    ) {
      return ch.id;
    }
  }
  // Only allow partial substring matching on multi-word canonical labels (never single bare words)
  if (norm.split(/\s+/).length >= 2 && norm.length >= 8) {
    const partial = chapters.find((ch) => ch.name.toLowerCase().includes(norm));
    return partial ? partial.id : null;
  }
  return null;
}

export function draftProseForChapter(
  world: WorldState,
  chapter: Pick<CompendiumChapter, 'id' | 'category' | 'stateId' | 'burgId' | 'characterId' | 'eraId' | 'warId'>,
  voice: CompendiumVoice
): { summary: string; body_markdown: string; epigraph?: string } | null {
  if (chapter.id === 'lore_prologue') {
    return buildGeographicPrologue(world, voice);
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
