import type {
  Burg,
  Character,
  Culture,
  HistoricalEvent,
  Realm,
  WorldState,
} from '../types/world';
import type { CompendiumVoice } from '../types/compendium';
import type { HouseProfile } from './houseEngine';
import { formatCharacterDisplayName } from './personalityEngine';
import {
  CulturalLinguisticFamily,
  formatCharacterWithHouseSafe,
  formatHouseLabel,
  lowercaseLeadingWord,
  resolveLinguisticFamily,
  sanitizeHouseName,
} from './namingEngine';

// ============================================================================
// CORE LITERARY UTILITIES
// ============================================================================

export function hashProseSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function pickSeeded<T>(items: readonly T[], seedKey: string): T {
  return items[hashProseSeed(seedKey) % items.length];
}

export function ordinal(n: number): string {
  const abs = Math.abs(Math.trunc(n));
  const mod100 = abs % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (abs % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

export function joinOxford(items: string[]): string {
  const clean = items.map((s) => s.trim()).filter(Boolean);
  if (clean.length === 0) return '';
  if (clean.length === 1) return clean[0];
  if (clean.length === 2) return `${clean[0]} and ${clean[1]}`;
  return `${clean.slice(0, -1).join(', ')}, and ${clean[clean.length - 1]}`;
}

function plural(n: number, singular: string, pluralForm?: string): string {
  return `${n.toLocaleString()} ${n === 1 ? singular : pluralForm || `${singular}s`}`;
}

function formatHouseLabelLocal(raw: string | undefined): string {
  return formatHouseLabel(raw);
}

// ============================================================================
// CULTURAL & GEOGRAPHIC SENSORY PALETTES
// ============================================================================

export interface CulturalProseTexture {
  masonry: string;
  seatMood: string;
  hallImage: string;
  bannerTone: string;
  guildCraft: string;
  martialCadence: string;
}

const FAMILY_TEXTURES: Record<CulturalLinguisticFamily, CulturalProseTexture> = {
  valorian: {
    masonry: 'dressed limestone, steep slate gables, and iron-bound abbey gates',
    seatMood: 'measured tolling of cathedral bells over cobbled hill-squares',
    hallImage: 'tapestried dais beneath high vaulted arches',
    bannerTone: 'solemn chivalric ceremony',
    guildCraft: 'chartered wool-halls, stone masons, and armorers',
    martialCadence: 'lance-line discipline and bannered heavy horse',
  },
  skaldic: {
    masonry: 'tarred pine-balks, turf-crowned longhalls, and sea-dark granite piers',
    seatMood: 'salt-spray stinging weathered timber gables and keel-lined slips',
    hallImage: 'smoke-blackened hearth-beam ringed by shield-hooks',
    bannerTone: 'oath-bound thingmen and stubborn coastal grit',
    guildCraft: 'shipwright yards, cured-herring warehouses, and bog-iron smithies',
    martialCadence: 'shieldwall endurance along cold fjords and rocky headlands',
  },
  qadiri: {
    masonry: 'carved alabaster arcades, wind-catching domes, and tiled cistern courtyards',
    seatMood: 'incense drifting out from shaded bazaar colonnades before dusk',
    hallImage: 'fountain-cooled divan inlaid with geometric cedar',
    bannerTone: 'learned statecraft and gilded astrolabe diplomacy',
    guildCraft: 'spiced caravan caravanserais, fine-steel workshops, and silk looms',
    martialCadence: 'swift desert horse and disciplined citadel bowmen',
  },
  sylvathi: {
    masonry: 'carved heartwood galleries, mossy dry-stone terraces, and lantern bridges',
    seatMood: 'mist curling quietly through river-boughs and terraced orchard walls',
    hallImage: 'open-raftered pavilion overlooking ancient grove stones',
    bannerTone: 'unhurried patience and watchful woodland lore',
    guildCraft: 'bowyer lodges, herbal apothecaries, and seasoned timber mills',
    martialCadence: 'ambush-wise wardens and long-range yew-bow volleys',
  },
  kharaz: {
    masonry: 'cut basalt bastions, riveted bronze sluice-gates, and deep vaulted delves',
    seatMood: 'steady bellows-breath rising from terraced foundry stacks at dawn',
    hallImage: 'pillar-borne stone throne hall lit by brass oil-lamps',
    bannerTone: 'stone-bound tenacity and uncompromising guild contracts',
    guildCraft: 'deep-shaft smelteries, precision locksmiths, and quarry syndicates',
    martialCadence: 'iron-clad pike blocks anchored behind mountain redoubts',
  },
  byzantion: {
    masonry: 'imperial porphyry facades, brick-ribbed domes, and fortified sea-chains',
    seatMood: 'bureaucratic couriers hurrying beneath mosaic porticoes and cistern arches',
    hallImage: 'gold-tessellated aula guarded by ceremonial halberdiers',
    bannerTone: 'ceremonial imperium and labyrinthine chancery precedent',
    guildCraft: 'imperial silk dye-works, coin assay houses, and maritime chandlers',
    martialCadence: 'combined cataphract charges and disciplined frontier themes',
  },
  steppic: {
    masonry: 'fortified timber stockades, felted pavilion courts, and horse-fair yards',
    seatMood: 'dust plumes rising off endless grazing trails beyond the outer ditch',
    hallImage: 'silk-draped khaganate tent ringed by horsetail standards',
    bannerTone: 'restless mobility and fierce personal fealty',
    guildCraft: 'horse-breeders, felt-tanners, and steppe-silk middlemen',
    martialCadence: 'sweeping horse-archer encirclements and feigned retreats',
  },
  ostlandic: {
    masonry: 'whitewashed kremlin walls, onion-spired shrines, and birch-timber wharves',
    seatMood: 'river barges creaking past snow-heavy eaves and tall bell-towers',
    hallImage: 'carved oak terem warmed by glazed tile stoves',
    bannerTone: 'grim frontier endurance and deep boyar rivalries',
    guildCraft: 'fur-trading factors, flax weavers, and riverboat timberwrights',
    martialCadence: 'massed spear levies hardened against frost and steppe raids',
  },
  iberan: {
    masonry: 'sun-baked limestone alcazars, arched cloisters, and red-tiled plazas',
    seatMood: 'citrus blossoms and dust mingling beside iron-grilled tavern windows',
    hallImage: 'cedar-coffered alcazar gallery hung with tournament pennants',
    bannerTone: 'prickly hidalgos, holy-war pride, and hard-won charters',
    guildCraft: 'saffron factors, sword-smithies, and terraced vineyard presses',
    martialCadence: 'tight tercio pike-squares and nimble mountain light horse',
  },
  maritime: {
    masonry: 'frescoed merchant palazzi, marble customs quays, and red-brick belltowers',
    seatMood: 'harbor cranes swinging crates above crowded canal bridges',
    hallImage: 'loggia overlooking anchorage masts and guild counting-houses',
    bannerTone: 'calculated mercantile realism and faction-brokered peace',
    guildCraft: 'marine insurers, banking ledgers, glassblowers, and rope-walks',
    martialCadence: 'mercenary crossbow companies backed by war-galleys',
  },
  alpine: {
    masonry: 'dry-laid granite watchtowers, shingle-roofed chalets, and avalanche walls',
    seatMood: 'cowbells echoing off snow-veined limestone cliffs and gorge bridges',
    hallImage: 'cedar-paneled canton council hall hung with captured banners',
    bannerTone: 'cantonal solidarity and stubborn pass-defense oaths',
    guildCraft: 'pass muleteers, alpine cheese cellars, iron-miners, and pike-wrights',
    martialCadence: 'dense halberdier squares holding narrow defiles',
  },
  estuary: {
    masonry: 'stepped-gabled brick guildhouses, sluice-locks, and tide-walled quays',
    seatMood: 'foghorns and barge bells rising across polder canals at low tide',
    hallImage: 'oak-beamed staple hall lined with mercantile weights and seals',
    bannerTone: 'chartered burgher autonomy and dyke-ward vigilance',
    guildCraft: 'salt-boilers, herring curers, broadcloth drapers, and bargewrights',
    martialCadence: 'civic crossbows behind flooded ditches and dike barricades',
  },
  sunsteppe: {
    masonry: 'ochre mudbrick caravanserais, turquoise-domed shrines, and wind-tower keeps',
    seatMood: 'camel bells chiming through saffron-scented oasis gates at dusk',
    hallImage: 'kilim-carpeted silk divan shaded by cedar lattice screens',
    bannerTone: 'cosmopolitan trade brokerage and swift cavalry honor',
    guildCraft: 'damascus armorers, oasis irrigation engineers, silk dyers, and paper mills',
    martialCadence: 'armored caravan lancers and mounted composite bowmen',
  },
  insular: {
    masonry: 'wave-battered sea-stacks, beehive stone chapels, and tarred boathouses',
    seatMood: 'gulls wheeling above slate breakwaters and peat-smoke chimneys',
    hallImage: 'driftwood sea-hall lit by whale-oil lamps and cliff-hearth fires',
    bannerTone: 'seafaring kinship and fierce island independence',
    guildCraft: 'kelp-burners, deep-sea whalers, wool spinners, and longboat builders',
    martialCadence: 'amphibious coastal raiders and rock-anchored boarding crews',
  },
  fenland: {
    masonry: 'timber causeways, reed-thatched moot halls, and turf-walled sluice forts',
    seatMood: 'herons lifting out of mist-cloaked sedge channels beside eel-weirs',
    hallImage: 'willow-woven stilt hall warmed by smoldering peat braziers',
    bannerTone: 'wary marshland fellowship and ambush-born self-reliance',
    guildCraft: 'peat-cutters, reed-thatchers, wicker boatbuilders, and wildfowlers',
    martialCadence: 'pole-vaulting marsh skirmishers and hidden sluice ambushes',
  },
  taiga: {
    masonry: 'notched spruce blockhouses, birchbark granaries, and palisaded river forts',
    seatMood: 'axe-strokes ringing through frost-bound pines beside smoking charcoal pits',
    hallImage: 'spruce long-hearth hall draped in silver fox and sable pelts',
    bannerTone: 'quiet northern endurance and kinship hospitality',
    guildCraft: 'trapper syndicates, pitch-burners, ski-makers, and amber-carvers',
    martialCadence: 'winter ski-scouts and bow-armed woodland hunters',
  },
};

export function getCulturalTexture(
  cultureName: string | undefined,
  world: WorldState,
  cultureId?: string
): CulturalProseTexture {
  const cu: Culture | undefined = (world.cultures || []).find(
    (c) =>
      (cultureId && c.id === cultureId) ||
      (cultureName && c.name.toLowerCase() === cultureName.toLowerCase())
  );
  const fam =
    (cu?.linguisticFamily as CulturalLinguisticFamily | undefined) ||
    resolveLinguisticFamily(cultureName || cu?.languageGroup || 'valorian');
  return FAMILY_TEXTURES[fam] || FAMILY_TEXTURES.valorian;
}

// ============================================================================
// PROSE STYLE REGISTERS & EXPRESSION BANKS
// ============================================================================

export type ProseStyleRegisterId =
  | 'chronicle_grand'
  | 'annalist_terse'
  | 'baroque_court'
  | 'folklore_bard'
  | 'chancery_dry';

export interface ProseStyleRegister {
  id: ProseStyleRegisterId;
  label: string;
  description: string;
  warVerbs: readonly string[];
  diplomacyVerbs: readonly string[];
  intrigueVerbs: readonly string[];
  fiscalVerbs: readonly string[];
  transitions: readonly string[];
  closingCadences: readonly string[];
}

export const PROSE_STYLE_REGISTERS: Record<ProseStyleRegisterId, ProseStyleRegister> = {
  chronicle_grand: {
    id: 'chronicle_grand',
    label: 'Grand Chronicle',
    description: 'Elevated imperial annals weighted with ceremony, stone, and lineage.',
    warVerbs: ['unfurled its iron host', 'swept the contested marches', 'broke the frontier line', 'marched beneath war-horns'],
    diplomacyVerbs: ['sealed a solemn compact', 'bound its peers by sworn oath', 'struck an enduring amity', 'brokered uneasy accord'],
    intrigueVerbs: ['moved through candlelit corridors', 'tilted the privy balance', 'unraveled rival seals', 'struck from behind silk'],
    fiscalVerbs: ['sustained the crown fisc', 'filled its vaulted coffers', 'weighed heavy bullion', 'underwrote frontier garrisons'],
    transitions: ['Yet fortune rarely rests idle.', 'Even so, the longer ledger tells a sharper story.', 'Across the marches, memory ran deeper than ink.', 'Meanwhile, quieter hands reshaped what banners claimed.'],
    closingCadences: [
      'Thus the realm endures—tested by weather, iron, and the slow erosion of human memory.',
      'Such records outlive the men who swore them, waiting for the next crown to test their weight.',
      'What stone preserves, ambition eventually challenges anew.',
    ],
  },
  annalist_terse: {
    id: 'annalist_terse',
    label: 'Terse Annalist',
    description: 'Crisp monastic brevity sparing with adjectives and sharp on consequence.',
    warVerbs: ['took the field', 'held the crossing', 'burnt the outer works', 'met steel with steel'],
    diplomacyVerbs: ['swore truce', 'signed terms', 'traded hostages', 'kept cold peace'],
    intrigueVerbs: ['bought silence', 'intercepted dispatches', 'shifted council votes', 'kept close counsel'],
    fiscalVerbs: ['tallied arrears', 'levied hearth-tax', 'minted sound silver', 'drew hard credit'],
    transitions: ['Little remained settled.', 'The tally shifted swiftly.', 'Rumors outpaced the posts.', 'Next winter proved harder.'],
    closingCadences: [
      'So the year closed, neither wholly won nor wholly mended.',
      'Ink dries fast; grievances do not.',
      'More was spent than gained.',
    ],
  },
  baroque_court: {
    id: 'baroque_court',
    label: 'Baroque Court',
    description: 'Ornate salon diction steeped in etiquette, irony, and veiled malice.',
    warVerbs: ['turned polite rivalry to cannonade', 'answered insult with mobilized banners', 'disputed precedence upon muddy fields', 'exchanged gilded truces for cold steel'],
    diplomacyVerbs: ['exchanged honeyed embassies', 'embroidered a brittle entente', 'courted uneasy allies behind velvet curtains', 'promised amity with one eyebrow raised'],
    intrigueVerbs: ['trimmed the wick of rumor', 'waltzed through perilous confidence', 'traded compliments laced with leverage', 'measured every bow for dagger-reach'],
    fiscalVerbs: ['perfumed empty vaults with promises', 'mortgaged pride against merchant gold', 'decked solvency in satin credit', 'balanced velvet extravagance against iron bills'],
    transitions: ['Still, every compliment in court hides a footnote.', 'Behind the fans and goblets, colder arithmetic prevailed.', 'No mask holds past midnight.', 'Ceremony, as ever, disguised the sharpest knives.'],
    closingCadences: [
      'In such halls, grace is merely the prettiest shield for survival.',
      'The smiles endure until the trumpets—or creditors—arrive.',
      'Every glittering court keeps its ledger locked in an inner drawer.',
    ],
  },
  folklore_bard: {
    id: 'folklore_bard',
    label: 'Hearth & Saga',
    description: 'Vivid oral storytelling grounded in weather, hearth-smoke, and popular memory.',
    warVerbs: ['woke the crows above the ford', 'left iron rusting in the furrows', 'drove farmers to the hill-forts', 'sang steel across the heath'],
    diplomacyVerbs: ['broke bread over old scars', 'shared horn and salt across the border', 'buried axes beside the milestone', 'swore peace beside running water'],
    intrigueVerbs: ['whispered beneath the rafters', 'hid red wax in ash-pots', 'passed secrets along the river-tow', 'listened where shutters creaked'],
    fiscalVerbs: ['kept bread warm on market stalls', 'counted pennies beside low tallow', 'filled cellars before first frost', 'traded wool for winter iron'],
    transitions: ['Old wives remember the omens differently.', 'Down by the tavern hearth, folks tell it plainer.', 'Not every song agrees on who lit the match.', 'By harvest, the tale had grown two heads.'],
    closingCadences: [
      'Long after the banners rot, the roadside ballads keep the reckoning.',
      'Ask any carter on that highway, and the story still walks after dark.',
      'Stone forgets a king sooner than a market town forgets a lean winter.',
    ],
  },
  chancery_dry: {
    id: 'chancery_dry',
    label: 'Chancery Audit',
    description: 'Precise bureaucratic register attuned to charters, jurisdiction, and solvency.',
    warVerbs: ['executed martial requisitions', 'contested territorial patent', 'incurred active field arrears', 'disrupted licensed transport'],
    diplomacyVerbs: ['ratified reciprocal covenants', 'filed frontier instruments', 'preserved treaty compliance', 'maintained consular correspondence'],
    intrigueVerbs: ['documented irregular patronage', 'audited compromised appointments', 'flagged unsealed correspondence', 'recorded conflicting testimony'],
    fiscalVerbs: ['cleared customs balances', 'serviced outstanding debentures', 'verified assay compliance', 'adjusted municipal imposts'],
    transitions: ['Cross-referenced rolls corroborate this trend.', 'Subsequent filings complicate the initial assessment.', 'Marginalia from local bailiffs add necessary caution.', 'Further audits remain warranted.'],
    closingCadences: [
      'Pending fresh survey, existing charters govern the march.',
      'All discrepancies stand entered for the next council session.',
      'Compliance holds only so long as revenue covers enforcement.',
    ],
  },
};

export const NARRATIVE_EXPRESSIONS = {
  warVictory: [
    'carried the standard past broken barricades',
    'turned contested earth into royal precedent',
    'proved its iron beneath harsh campaign skies',
    'silenced rival trumpets along the frontier',
    'paid for laurel leaves in veteran blood',
  ],
  uneasyPeace: [
    'sheathed blades remain oiled inside every keep',
    'truce holds by exhaustion rather than trust',
    'watch-fires answer one another across the dark ridges',
    'envoys smile stiffly while scouts count baggage wagons',
    'quiet seasons merely buy time to mend wagon-wheels and spears',
  ],
  calmPeace: [
    'unbroken peace has let bridges, looms, and orchards prosper',
    'plowshares outnumber pikes across three turning harvests',
    'steady roads have lowered caravan premiums and steadied bread',
    'prudent governance has spared granaries from reckless levy',
    'quiet frontiers leave masons louder than armorers',
  ],
  bankruptcyAlarm: [
    'creditors bolt their shutters whenever royal bailiffs pass',
    'empty strongboxes speak louder than any herald’s trumpet',
    'patrician lenders demand land deeds before advancing a single sack of silver',
    'even loyal captains eye overdue pay-rolls with sullen arithmetic',
  ],
  solventSurplus: [
    'sound coin keeps both mercenaries and masons punctual',
    'a steady surplus lets factors discount contracts without fear',
    'reliable bullion buys patience from even prickly guilds',
    'minted silver moves swiftly from river quay to citadel smithy',
  ],
  strainDeficit: [
    'mounting arrears force bailiffs to squeeze every bridge-toll twice',
    'thinning coffers turn minor customs disputes into sharp riots',
    'deficit spending stretches noble goodwill thinner with every moon',
    'borrowed time always carries steeper interest than borrowed coin',
  ],
  dynasticEpitaphs: [
    'Their seal still presses cold wax in abbey vaults long after the voice fell quiet.',
    'Heralds closed the parchment with black sand, leaving younger hands to bear the weight.',
    'Whether remembered in ballad or tax-roll, their passing shifted every chair at council.',
    'Their ambitions now belong to stone effigies and the bitter heirs who divide the estate.',
    'Few walked away unchanged from the years their banner cast a shadow over court.',
  ],
  tavernRumors: [
    `*"Cartwrights swear royal couriers swap horses twice a night—something is moving past the border posts."*`,
    `*"Two clerks went drinking after audit-bell and let slip that the silver chest weighs lighter than the ledger."*`,
    `*"Veterans keep polishing old brigandines beside the hearth; they say a truce never smells like this before breaking."*`,
    `*"Market women whisper that fresh wax-seals arrived by river barge after curfew with no name upon the crate."*`,
    `*"Ask the ferryman why tolls jumped a copper—he points straight toward the citadel and keeps his voice low."*`,
    `*"A pilgrim swore he saw rival banners rolled under oilcloth in the inn stables before first cockcrow."*`,
  ],
  courtShadowAsides: [
    'Every oath sworn loudly hides a quiet codicil.',
    'In privy chambers, silence often indicts faster than testimony.',
    'Flatterers arrive in flocks; honest stewards arrive with bad news.',
    'A debt forgotten by a lord is rarely forgotten by his creditor.',
    'When two rivals laugh together at supper, check the garrison gate before midnight.',
  ],
} as const;

export function selectProseStyleRegister(
  seedKey: string,
  voice: CompendiumVoice
): ProseStyleRegister {
  const voicePool: Record<CompendiumVoice, readonly ProseStyleRegisterId[]> = {
    royal_chronicler: ['chronicle_grand', 'chronicle_grand', 'annalist_terse', 'baroque_court'],
    spymaster_dossier: ['baroque_court', 'annalist_terse', 'chancery_dry'],
    guild_almanac: ['chancery_dry', 'chancery_dry', 'annalist_terse', 'folklore_bard'],
    dm_gazetteer: ['folklore_bard', 'folklore_bard', 'baroque_court', 'chronicle_grand'],
  };
  const chosenId = pickSeeded(voicePool[voice], `${seedKey}_reg`);
  return PROSE_STYLE_REGISTERS[chosenId];
}

export function composeNarrativeExpression(
  category: keyof typeof NARRATIVE_EXPRESSIONS,
  seedKey: string
): string {
  return pickSeeded(NARRATIVE_EXPRESSIONS[category], `${seedKey}_${category}`);
}

export function getSettlementSensoryBackdrop(burg: Burg, seedKey: string): string {
  const site = `${burg.settlementSite || ''} ${burg.type || ''} ${burg.culture || ''}`;
  const isPort =
    burg.type === 'Trade Port' ||
    burg.type === 'Fishing Port' ||
    burg.settlementSite === 'Estuary Harbor' ||
    /harbor|bay|estuary|coast|cape|fjord|port|sea|island|isle/i.test(site);
  const isHighland =
    burg.settlementSite === 'Mountain Pass' ||
    /ridge|crag|pass|peak|mountain|hill|citadel|cliff|alpine|highland/i.test(site);
  const isRiver =
    burg.settlementSite === 'River Confluence' ||
    /river|ford|bridge|confluence|valley/i.test(site);
  const isArid = /desert|oasis|dune|steppe|arid|mesa|canyon|sunsteppe|qadiri|caravan/i.test(site);
  const isFrost = /frost|tundra|taiga|glacier|ice|snow|nord|skald|boreal/i.test(site);
  const isForest = /forest|wood|grove|glade|sylvan|timber|pine/i.test(site);
  const isMarsh = /marsh|fen|bog|swamp|moor|mire|sluice|reed/i.test(site);
  const goodLower = burg.tradeGood.toLowerCase();

  const portLines = [
    `Salt fog hangs along the timber pilings, where tally-clerks shout cargo weights over the creak of hemp rigging.`,
    `Sea-gulls wheel above the toll-chain and stone breakwater, tracking every cog laden with ${goodLower}.`,
    `Lanterns along the customs quay burn past midnight as tide-waiters inspect ballast, salt casks, and bills of lading.`,
    `Pitch, brine, and tarred cordage scent every alley descending toward the harbor stairs and fishmongers' slabs.`,
    `At slack water, oarsmen drift beneath overhanging warehouses where iron cranes lift crates of ${goodLower} straight off the decks.`,
  ];
  const highlandLines = [
    `Cold upland wind sweeps across slate roofs and watch-walks, carrying the ring of hammer-stone and distant horn-signals.`,
    `Perched where steep switchbacks guard the approaches, its outer walls command every caravan climbing out of the valley below.`,
    `Chimney smoke clings to the crags at dusk while gate-wardens bolt iron bars against mountain weather and border raiders.`,
    `Snowmelt drums down cut-stone gutters beside terraced stables packed with sure-footed mules bearing ${goodLower}.`,
    `From the barbican parapet, three leagues of gray scree and hairpin track lie open to a keen-eyed watchman.`,
  ];
  const riverLines = [
    `Flat-bottomed barges crowd the timber wharves along the confluence, unloading ${goodLower} beneath the stone bridge arches.`,
    `River mist rises off the mill-races at daybreak, waking bakers, coopers, and toll-gatherers along the main causeway.`,
    `Every road for three leagues narrows toward the bridgehead, funneling pack-mules, pilgrims, and royal couriers through one bustling gate.`,
    `Waterwheels thump steadily against oak sluices while rope-ferries tug wagons across the brown current.`,
    `Washerwomen beat linen below the abutment stones while excise clerks mark barge drafts with chalk.`,
  ];
  const aridLines = [
    `Amber dust settles over awnings and mudbrick parapet alike while caravan bells chime softly through the afternoon glare.`,
    `By dusk, cool air spills out from vaulted cistern courts scented with cardamom, saddle-leather, and stacked ${goodLower}.`,
    `Wind-towers catch every dry gust above narrow sun-shaded lanes where merchants haggle over water shares and silver weight.`,
    `Starlight turns the whitewashed roofs pale as blue linen while watchmen pace the outer gate above quiet scrubland.`,
  ];
  const frostLines = [
    `Wood-smoke hangs motionless above steep snow-weighted eaves where sled-runners hiss across packed ice.`,
    `Torch-braziers spit orange sparks beside the log-gate as fur-cloaked traders barrow ${goodLower} inside before night-freeze.`,
    `Hoarfrost coats iron door-studs and watch-spears alike, sharpening every distant axe-stroke across the frozen flats.`,
    `Amber grease-lamps glow behind oiled-skin panes long before midday, warming low halls tight with wool and resin.`,
  ];
  const forestLines = [
    `Resin and damp moss cling to timber gables carved beneath towering crowns of ancient shade.`,
    `Charcoal plumes curl gently between green ridges while sawyers stack seasoned planks beside wagons of ${goodLower}.`,
    `Lantern-strung paths wind inward from the palisade, keeping wagoners mindful of root-tangle and watchful forest wardens.`,
    `Wood-pigeons settle into mossy belfries at vespers as gates latch shut against wolf-pack and outlaw alike.`,
  ];
  const marshLines = [
    `Reed-mist curls off black drainage cuts while flat punts glide between turf walls laden with peat and ${goodLower}.`,
    `Willow-woven dikes carry the cobbled road dry above whispering sedge and croaking sluice-ponds.`,
    `At low dusk, peat-fires glow like red eyes from stilt-cottages perched neatly out of flood-reach.`,
    `Herons lift lazily above the weir-stakes as bridge-keepers haul toll-chains across the dark channel.`,
  ];
  const hearthLines = [
    `Cartwheels groove the cobbles outside the central market cross, where factors weigh ${goodLower} beside open timber stalls.`,
    `At noon the market bell draws townsfolk, guild apprentices, and outriders into a dense clamor around the weigh-house.`,
    `Warm hearth-smoke and fresh timber shavings drift through narrow lanes walled against sudden frontier trouble.`,
    `Hammers ring down smithy-row from prime to curfew, keeping axles, plowshares, and horseshoes ready for the shire roads.`,
    `Pigeons crowd the weathered eaves of the guildhall while bailiffs nail fresh charters beside the fountain basin.`,
  ];

  if (burg.isStarving || burg.foodSecurity === 'FAMINE') {
    return pickSeeded(
      [
        `Long queues shiver outside padlocked municipal granaries while hearth-fires burn low with damp brushwood.`,
        `Half the shuttered market stalls stand empty beneath guarded bread-wagons, their awnings torn by restless crowds.`,
        `Thin dogs sniff damp cobbles behind silent bakeries, and every wagon bearing turnips draws armed escorts.`,
        `Ration tallies govern every doorway; chalk marks count mouths left to feed before the next convoy clears the pass.`,
      ],
      `${seedKey}_famine`
    );
  }
  if ((burg.devastation || 0) >= 20) {
    return pickSeeded(
      [
        `Soot-stained gables and freshly patched curtain walls still testify to recent siege-fire and hurried street barricades.`,
        `Timber scaffolding props up scorched gatehouses as refugees barter salvaged iron beside rubble-cleared squares.`,
        `Charred roof-beams jut over makeshift canvas awnings while masons work through rain to close the breach.`,
        `Empty window-arches stare over blackened cobbles, yet stubborn smiths already relight their forges amid the ash.`,
      ],
      `${seedKey}_dev`
    );
  }
  if (burg.isHolySite) {
    return pickSeeded(
      [
        `Incense drifts out from carved sanctuary doors as dusty pilgrims buy tin tokens and beeswax candles along the close.`,
        `Choir bells govern the pace of the square, drawing penitents, scholars, and shrewd relic-vendors alike.`,
        `Beneath tall painted lancets, votive lamps burn without cease above flagstones hollowed by generations of knees.`,
      ],
      `${seedKey}_holy`
    );
  }
  if ((burg.standardOfLiving ?? 1) >= 1.45 && burg.isCapital) {
    return pickSeeded(
      [
        `Gilded shop-signs swing above swept flagstones, where silk-cloaked courtiers share busy avenues with wagon-teams hauling ${goodLower}.`,
        `Freshly limewashed facades, tall glass panes, and musical fountain courts proclaim a capital riding high on full customs chests.`,
      ],
      `${seedKey}_prosp`
    );
  }
  if (isArid) return pickSeeded(aridLines, seedKey);
  if (isFrost) return pickSeeded(frostLines, seedKey);
  if (isMarsh) return pickSeeded(marshLines, seedKey);
  if (isForest) return pickSeeded(forestLines, seedKey);
  if (isPort) return pickSeeded(portLines, seedKey);
  if (isHighland) return pickSeeded(highlandLines, seedKey);
  if (isRiver) return pickSeeded(riverLines, seedKey);
  return pickSeeded(hearthLines, seedKey);
}

// ============================================================================
// REALM PROSE COMPOSER (4 VOICES, MULTI-CADENCE)
// ============================================================================

export interface RealmProseInput {
  realm: Realm;
  world: WorldState;
  voice: CompendiumVoice;
  monarch?: Character;
  capital?: Burg;
  isExiledCourt: boolean;
  realmBurgsCount: number;
  realmCountiesCount: number;
  totalPop: number;
  warsWon: number;
  builtWonders: string[];
  realmCulturesPhrase: string;
  realmReligionPhrase: string;
  tributaryNote: string;
  allies: string[];
  enemies: string[];
  hooksHeldCount: number;
  crimeList: string[];
  copingChars: Character[];
  factionNames: string[];
  bastardsCount: number;
  resolvedSoL: string;
  avgToolsPct: number;
  realmNodes: Array<{ name: string }>;
  embargoedNames: string[];
  famineBurgs: Burg[];
  devastatedBurgs: Burg[];
  bottleneckNotes: string[];
  realmPinsCount: number;
  firstPin?: { label: string; category: string; notes?: string };
  schemer?: Character;
}

export function composeRealmNarrativeProse(p: RealmProseInput): {
  summary: string;
  body_markdown: string;
} {
  const { realm, world, voice, monarch, capital, isExiledCourt } = p;
  const tex = getCulturalTexture(realm.culture, world, realm.cultureId);
  const seed = `${realm.id}_${voice}_${world.currentYear}`;
  const charter = realm.sovereigntyCharter;
  const currency = world.economy?.realmCurrencies?.[realm.id];
  const isBankrupt = (realm.budget?.bankruptcyUntilYear || 0) >= world.currentYear;
  const debt = Math.round(realm.budget?.domesticDebtOwed || 0);
  const netBal = Math.round(realm.budget?.lastReport?.netBalance || 0);
  const rawLegend = (realm.foundingLegend || 'ancient compacts of crown and sword').trim();
  const legendPhrase = /^(Founded|Forged|Established|Proclaimed|Chartered)\b/i.test(rawLegend)
    ? `traces its seat to an old covenant—${rawLegend.charAt(0).toLowerCase()}${rawLegend.slice(1)}`
    : `claims legitimacy through ${rawLegend}`;
  const monLineage = monarch
    ? formatCharacterWithHouseSafe(formatCharacterDisplayName(monarch), monarch.houseName)
    : 'an interregnum regency council';

  const reg = selectProseStyleRegister(seed, voice);

  if (voice === 'royal_chronicler') {
    const summary = isExiledCourt
      ? `${realm.government} of ${realm.culture} heritage · Court in Exile (0 subjects).`
      : `${realm.government} of ${realm.culture} heritage · Seat at ${capital!.name} (${plural(p.totalPop, 'subject')}).`;

    const openers = isExiledCourt
      ? [
          `Stripped of its ancestral halls yet unbroken in title, **${realm.name}** endures as an exiled court led by ${monLineage}, keeping alive claims over ${plural(p.realmCountiesCount, 'lost shire')}.`,
          `From rented halls beyond its former borders, ${monLineage} still raises the standard of **${realm.name}**, guarding sealed patents for ${plural(p.realmCountiesCount, 'disputed county')}.`,
          `Though foreign banners fly above its ancient gates, **${realm.name}** breathes on through ${monLineage}, a wandering court bound by parchment oaths and bitter hope.`,
        ]
      : [
          `From the ${tex.hallImage} of **${capital!.name}**, ${monLineage} holds sovereign sway over **${realm.name}**, binding ${plural(p.realmCountiesCount, 'shire')} and ${plural(p.realmBurgsCount, 'chartered settlement')} totaling **${p.totalPop.toLocaleString()} subjects**.`,
          `Framed by ${tex.masonry}, **${realm.name}** anchors its crown at **${capital!.name}** under ${monLineage}, commanding ${plural(p.realmBurgsCount, 'walled burg and market town', 'walled burgs and market towns')} across ${plural(p.realmCountiesCount, 'historic shire')}.`,
          `Across ${plural(p.realmCountiesCount, 'county')}, the heralds of **${realm.name}** proclaim the rule of ${monLineage}—a ${realm.government.toLowerCase()} polity numbering **${p.totalPop.toLocaleString()} souls** around the high seat of **${capital!.name}**.`,
          `Where ${tex.seatMood} marks the capital of **${capital!.name}**, ${monLineage} governs **${realm.name}** through ${tex.bannerTone}, holding fealty over ${plural(p.realmBurgsCount, 'settlement')}.`,
          `Beneath bells and tolling charters centered on **${capital!.name}**, **${realm.name}** maintains the peace of ${monLineage}—gathering **${p.totalPop.toLocaleString()} subjects** across ${plural(p.realmCountiesCount, 'march and county', 'marches and counties')}.`,
          `Set amidst ${tex.masonry}, the court of **${realm.name}** steadies its realm from **${capital!.name}**, where ${monLineage} balances noble precedence against the demands of ${plural(p.realmBurgsCount, 'chartered town')}.`,
        ];

    const cultureClause = pickSeeded(
      [
        `Reared in ${p.realmCulturesPhrase} tradition and consecrated beneath ${p.realmReligionPhrase}, the dynasty ${legendPhrase}.${p.tributaryNote}`,
        `Steeped in ${p.realmCulturesPhrase} custom and bound by the rites of ${p.realmReligionPhrase}, its rulers still hold that the realm ${legendPhrase}.${p.tributaryNote}`,
        `Through ${p.realmCulturesPhrase} law and ${p.realmReligionPhrase} sanction, the throne ${legendPhrase}.${p.tributaryNote}`,
      ],
      `${seed}_cc`
    );
    const monumentClause =
      p.builtWonders.length > 0
        ? `Within ${capital ? capital.name : 'its former capital'}, master builders have raised ${joinOxford(p.builtWonders.slice(0, 3))}—enduring stone testaments to the dynasty's patronage.`
        : isExiledCourt
        ? `Dispossessed retainers carry the royal signet from guest-court to guest-court, awaiting the hour when frontier wars reopen the road home.`
        : pickSeeded(
            [
              `Timber watchtowers, stone bridges, and bustling guildhalls sustain royal writ along every provincial road.`,
              `Measured road-stones, repaired sluices, and sturdy bridgeheads attest to governance less showy than marble yet far harder to starve.`,
            ],
            `${seed}_mon`
          );

    const martialOrFiscalTail =
      p.warsWon > 0 && isBankrupt
        ? `Though royal banners have won ${plural(p.warsWon, 'recorded victory', 'recorded victories')}, prolonged campaigning has strained the crown fisc into formal insolvency—${pickSeeded(NARRATIVE_EXPRESSIONS.bankruptcyAlarm, `${seed}_bk`)}.`
        : p.warsWon > 0
        ? `On contested frontiers, commanders of the crown have ${pickSeeded(NARRATIVE_EXPRESSIONS.warVictory, `${seed}_wv`)} across ${plural(p.warsWon, 'recorded victory', 'recorded victories')}, reinforcing respect for ${tex.martialCadence}.`
        : p.enemies.length > 0
        ? `Along boundaries shared with ${joinOxford(p.enemies.slice(0, 2))}, ${pickSeeded(NARRATIVE_EXPRESSIONS.uneasyPeace, `${seed}_up`)}.`
        : `Across quiet shires, ${pickSeeded(NARRATIVE_EXPRESSIONS.calmPeace, `${seed}_cp`)}.`;

    const closingLine = pickSeeded(reg.closingCadences, `${seed}_cl`);
    const body_markdown = `### Crown, Faith & Dominion\n${pickSeeded(openers, seed)} ${cultureClause}\n\n### Monuments & Sovereign Bearing\n${monumentClause} ${martialOrFiscalTail}${
      charter
        ? `\n\n### Sovereignty Charter — ${charter.archetype}\n${charter.reason} (${charter.title}, fortified by **+${charter.defenseBonusPct}%** defensive deterrence).`
        : ''
    }${
      p.allies.length > 0
        ? `\n\n### Sworn Alliances & Frontier Rivalries\nThe crown has ${pickSeeded(reg.diplomacyVerbs, `${seed}_dip`)} with **${joinOxford(p.allies)}**${
            p.enemies.length > 0 ? `, even as old grievances smolder against **${joinOxford(p.enemies)}**` : ''
          }.`
        : p.enemies.length > 0
        ? `\n\n### Frontier Rivalries\nCrown marshals keep standing watch along borders shared with **${joinOxford(p.enemies)}**.`
        : ''
    }\n\n*${closingLine}*`;

    return { summary, body_markdown };
  }

  if (voice === 'spymaster_dossier') {
    const summary = `Covert dossier on ${realm.name} (${realm.culture}): ${plural(p.hooksHeldCount, 'active hook')}, ${plural(p.crimeList.length, 'documented offense')}.`;
    const openers = [
      `Strip away the trumpets of **${realm.name}** and power narrows to a brittle ledger of appetites and fears inside ${capital ? capital.name : 'an exiled retinue'}.`,
      `Cipher-clerks tracking **${realm.name}** note that behind ${tex.bannerTone}, real leverage flows through bought wardens, unpaid creditors, and private sins.`,
      `On paper, ${monLineage} rules ${plural(p.realmBurgsCount, 'settlement')}; in shadow, **${realm.name}**'s stability hangs on who holds the keys to council secrets.`,
      `Every seal stamped at **${capital ? capital.name : 'the guest-court'}** has a quieter price in tavern silver. Our agents watching **${realm.name}** have ${pickSeeded(reg.intrigueVerbs, `${seed}_iv`)} to map who truly steers the crown.`,
      `Public heralds praise the pageantry of **${realm.name}**; night-runners simply record whose purse buys the outer postern.`,
    ];
    const monarchStress = monarch?.stressCopingMechanism
      ? `When pressure tightens, **${monarch.name}** seeks refuge in **${monarch.stressCopingMechanism}**, exposing an appetite shaped by *${monarch.tragicFlaw.toLowerCase()}*—a habit rival envoys exploit with patient timing.`
      : monarch
      ? `**${monarch.name}** watches every threshold closely, yet even cautious rulers carry *${monarch.tragicFlaw.toLowerCase()}* like an unbuckled greave.`
      : `With the throne vacant or disputed, competing magnates auction court favors to whichever envoy pays before sunset.`;
    const vulnerabilityBridge =
      debt > 0 || isBankrupt
        ? ` Money troubles sharpen every whisper: ${isBankrupt ? 'crown bankruptcy has gutted retainer loyalty' : `${debt.toLocaleString()}g in patrician debt leaves treasurers pliable to quiet gold`}.`
        : '';
    const otherCopingChars = p.copingChars.filter((c) => c.id !== monarch?.id);
    const copingLine =
      otherCopingChars.length > 0
        ? ` Elsewhere on the bench, ${joinOxford(
            otherCopingChars.slice(0, 3).map((c) => `${c.name} (*${c.stressCopingMechanism}*)`)
          )} provide reliable pressure points for patient handlers.`
        : '';
    const aside = pickSeeded(NARRATIVE_EXPRESSIONS.courtShadowAsides, `${seed}_as`);

    const body_markdown = `### Fault Lines Beneath the Crown\n${pickSeeded(openers, seed)} ${monarchStress}${p.tributaryNote}${vulnerabilityBridge}${copingLine}\n\n### Hooks, Offenses & Unacknowledged Blood\n${
      p.hooksHeldCount > 0
        ? `Chancery files confirm **${plural(p.hooksHeldCount, 'sealed leverage hook')}** circulating among magnates and envoys.`
        : '- No formal blackmail writs sit in open archives—meaning debts are still settled quietly in coin.'
    }${
      p.crimeList.length > 0
        ? `\n- **Recorded Offenses**: ${p.crimeList.slice(0, 4).join('; ')}.`
        : ''
    }${
      p.bastardsCount > 0
        ? `\n- **Shadow Claims**: ${plural(p.bastardsCount, 'unacknowledged or contested scion', 'unacknowledged or contested scions')} linger near court—ready-made figureheads for an enemy claimant war.`
        : ''
    }${
      p.factionNames.length > 0
        ? `\n- **Seditious Circles**: Informants watch **${joinOxford(p.factionNames)}** for coordinated defections.`
        : ''
    }\n\n*Marginalia: ${aside}*`;

    return { summary, body_markdown };
  }

  if (voice === 'guild_almanac') {
    const summary = `Economic ledger of ${realm.name}: SoL ${p.resolvedSoL} · Tools ${p.avgToolsPct}% · Vault ${Math.round(realm.treasury || 0).toLocaleString()}g.`;
    const openers = [
      `Factors serving **${realm.name}** judge the crown less by heraldry than by silver weight, road tolls, and workshop throughput across ${plural(p.realmBurgsCount, 'market center')}.`,
      `Behind ${tex.guildCraft}, the exchequer of **${realm.name}** clears trade under ${p.realmCulturesPhrase} mercantile custom, holding **${Math.round(realm.treasury || 0).toLocaleString()} gold** in ready coin.`,
      `Caravan masters crossing **${realm.name}** price risk straight off the mint scale: ${
        netBal >= 0 ? `a solvent monthly surplus of **+${netBal}g** keeps credit steady` : `a monthly drain of **${netBal}g** forces tax-farmers onto the highways`
      }.`,
      `Brokerages from port to pass review **${realm.name}** by its balance sheet—currently where clerks ${pickSeeded(reg.fiscalVerbs, `${seed}_fv`)} while ${
        netBal >= 0 ? pickSeeded(NARRATIVE_EXPRESSIONS.solventSurplus, `${seed}_ss`) : pickSeeded(NARRATIVE_EXPRESSIONS.strainDeficit, `${seed}_sd`)
      }.`,
    ];
    const mintClause = currency
      ? `Royal mints strike the **${currency.currencyName}** at **${Math.round(currency.coinPurity * 100)}%** fineness (${currency.inflationRate.toFixed(1)}% seasonal price drift).`
      : `Regional exchanges settle contracts in standard silver bullion.`;
    const distressClause = `${isBankrupt ? ' **WARNING: Formal Crown Bankruptcy has frozen credit and depressed merchant confidence.**' : ''}${
      debt > 0 ? ` Patrician bondholders hold **${debt.toLocaleString()} gold** in sovereign paper.` : ''
    }`;

    const body_markdown = `### Exchequer, Coinage & Credit\n${pickSeeded(openers, seed)} ${mintClause}${p.tributaryNote}${distressClause} Across surveyed towns, municipal Standard of Living averages **${p.resolvedSoL}** while Tools & Ironware smithies run at **${p.avgToolsPct}%** capacity.\n\n### Customs Nodes, Granaries & Bottlenecks\n${
      p.realmNodes.length > 0
        ? `- **Customs Clearinghouses**: Revenue settles through ${joinOxford(p.realmNodes.map((n) => n.name))}.`
        : '- **Customs Clearinghouses**: Commerce relies upon seasonal overland fairs rather than a continental node.'
    }${p.embargoedNames.length > 0 ? `\n- **Severed Corridors**: Active embargoes halt legal shipments with ${joinOxford(p.embargoedNames)}.` : ''}${
      p.famineBurgs.length > 0
        ? `\n- **Granary Distress**: Acute rationing or famine squeezes labor output in ${joinOxford(p.famineBurgs.map((b) => b.name))}.`
        : '\n- **Granary Security**: Municipal flour reserves cover ordinary seasonal demand.'
    }${
      p.bottleneckNotes.length > 0
        ? `\n${p.bottleneckNotes.map((n) => `- **Production Bottleneck**: ${n}.`).join('\n')}`
        : '\n- **Artisan Supply**: Core workshops report steady raw-material arrivals.'
    }\n\n*${pickSeeded(reg.closingCadences, `${seed}_cl`)}*`;

    return { summary, body_markdown };
  }

  // dm_gazetteer
  const summary = `DM Campaign Brief for ${realm.name} (${realm.culture}): ${plural(p.bottleneckNotes.length > 0 ? p.bottleneckNotes.length : 1, 'flashpoint')} · ${plural(p.realmBurgsCount, 'hub')}.`;
  const troubledBurg = p.devastatedBurgs[0] || p.famineBurgs[0];
  const rivalName = p.enemies[0] || 'a neighboring warlord';
  const dmOpeners = [
    `Cross the frontier into **${realm.name}** and the mood shifts immediately: ${tex.seatMood}, tempered by ${
      charter ? `the fierce autonomy of a ${charter.archetype}` : `${realm.government.toLowerCase()} vigilance`
    }.`,
    `Travelers arriving at **${capital?.name || realm.name}** pass ${tex.masonry} where tax-clerks, armed outriders, and guild factors size up every saddlebag.`,
    `Give players two hours inside **${realm.name}** and they will hear three truths and six lies about ${monLineage}—all spoken beside ${tex.seatMood}.`,
    `When the party crosses the boundary stones of **${realm.name}**, every toll-collector eyes the steel on their belts before asking their business.`,
  ];
  const extraRumor = pickSeeded(NARRATIVE_EXPRESSIONS.tavernRumors, `${seed}_rum`);

  const body_markdown = `### Setting Tone & Arrival\n${pickSeeded(dmOpeners, seed)}${
    p.devastatedBurgs.length > 0
      ? ` Along the outer roads near ${joinOxford(p.devastatedBurgs.slice(0, 3).map((b) => b.name))}, soot-blackened walls shelter anxious refugees and bold profiteers.`
      : ''
  }\n\n### Whispered in Taverns\n- *"Blacksmiths around **${capital?.name || 'the border'}** swear iron ingots vanish straight into crown wagons before market bell—someone expects steel to speak soon."*\n- *"They say **${monarch ? monarch.name : 'the regent'}** keeps double guards near the study ever since ${monarch?.tragicFlaw && !/^none$/i.test(monarch.tragicFlaw) ? `rumors spread of ${monarch.tragicFlaw.toLowerCase()}` : 'the last council quarrel'}."*\n- ${extraRumor}\n\n### Ready Table Hooks\n1. **Trouble on the Road**: ${
    troubledBurg && (troubledBurg.devastation || 0) >= 15
      ? `Scavengers cracked open a flooded cellar beneath the scarred quarter of **${troubledBurg.name}** just as riders from **${rivalName}** closed the passes.`
      : p.famineBurgs.length > 0
      ? `Two river barges loaded with winter wheat for **${p.famineBurgs[0].name}** never cleared the last lock—either river pirates or a desperate factor took the cargo.`
      : `A guild factor hires armed escorts to move silver and sealed charters past toll-jumpers between **${capital?.name || 'the seat'}** and the frontier.`
  }\n2. **Courtly Blackmail**: ${
    p.schemer && p.schemer.darkSecret && p.schemer.darkSecret !== 'None'
      ? `**${p.schemer.name}** quietly offers coin to recover—or bury—proof touching *${p.schemer.darkSecret}*, while a rival envoy bids higher for unsealed testimony.`
      : `An unsigned cipher letter found in an inn bedpost points straight toward a traitor in the chancery of **${realm.name}**.`
  }\n3. **The Uncharted Milestone**: ${
    p.firstPin
      ? `Surveyors seek guides to **${p.firstPin.label}** (*${p.firstPin.category}*): ${p.firstPin.notes || 'old boundary stones stir with forgotten seals.'}`
      : `Local bailiffs post bounty notices for brigands sheltering in abandoned watchtowers along the road toward **${rivalName}**.`
  }`;

  return { summary, body_markdown };
}

// ============================================================================
// SETTLEMENT PROSE COMPOSER (4 VOICES, MULTI-CADENCE)
// ============================================================================

export interface BurgProseInput {
  burg: Burg;
  realm?: Realm;
  owner?: Character;
  world: WorldState;
  voice: CompendiumVoice;
  burgCultureLink: string;
  builtNames: string[];
  surpluses: Array<{ commodity: string; monthlyProduction: number; monthlyConsumption: number; currentPrice: number }>;
  bottlenecks: Array<{ commodity: string; throughputRate?: number; bottleneckInput?: string }>;
  toolsRate: number;
}

export function composeBurgNarrativeProse(p: BurgProseInput): {
  summary: string;
  body_markdown: string;
} {
  const { burg, realm, owner, world, voice, burgCultureLink, builtNames, surpluses, bottlenecks, toolsRate } = p;
  const realmName = realm?.name || 'the Borderlands';
  const tex = getCulturalTexture(burg.culture, world, burg.cultureId);
  const backdrop = getSettlementSensoryBackdrop(burg, `${burg.id}_${voice}`);
  const localTavern = (burg.taverns || [])[0]?.name;
  const seed = `${burg.id}_${voice}`;

  const reg = selectProseStyleRegister(seed, voice);

  if (voice === 'royal_chronicler') {
    const summary = `${burg.type} of ${realmName} · ${burg.population.toLocaleString()} souls · Staple: ${burg.tradeGood}.`;
    const openers = [
      `Set upon ${burg.settlementSite || 'ancient crossroads'}, **${burg.name}** stands as ${burg.isCapital ? 'the royal capital and ' : ''}a chartered ${burg.type.toLowerCase()} of **${burg.population.toLocaleString()} subjects** within **${realmName}**.`,
      `Where ${tex.masonry} rises above ${burg.settlementSite || 'river stone and meadow'}, **${burg.name}** gathers **${burg.population.toLocaleString()} townsfolk** under the peace of **${realmName}**.`,
      `Anchored in ${burgCultureLink} tradition, the ${burg.type.toLowerCase()} of **${burg.name}** sustains **${burg.population.toLocaleString()} souls** on trade in **${burg.tradeGood.toLowerCase()}**${
        owner ? `, answering in fief to ${formatCharacterDisplayName(owner)}` : ''
      }.`,
      `Long known for ${burg.tradeGood.toLowerCase()} and ${tex.guildCraft}, **${burg.name}** keeps **${burg.population.toLocaleString()} hearths** under the writ of **${realmName}**.`,
      `Beneath the towers of **${burg.name}**, ${burg.population.toLocaleString()} ${burgCultureLink} burghers keep market-law and watch-duty for **${realmName}**.`,
    ];
    const ownerClause = owner
      ? pickSeeded(
          [
            ` Local justice and muster rolls rest in the keeping of **${formatCharacterDisplayName(owner)}**, whose seal validates market charters and gate tolls.`,
            ` Authority within the walls flows through **${formatCharacterDisplayName(owner)}**, steward of the local assize and banner-roll.`,
          ],
          `${seed}_ow`
        )
      : '';
    const landmarkText =
      builtNames.length > 0
        ? `Its skyline is distinguished by ${joinOxford(builtNames.slice(0, 4))}, monuments paid in municipal sweat and crown grants.`
        : pickSeeded(
            [
              `Stout timber palisades, stone granaries, and a busy weigh-house anchor daily civic life.`,
              `Limewashed parish gables, a guarded toll-gate, and tight workshop rows define the old town ward.`,
            ],
            `${seed}_lm`
          );
    const holyClause = burg.isHolySite
      ? ` As an anointed **Holy Site**, its sanctuary bells draw dusty pilgrims from three marches away.`
      : '';

    const body_markdown = `### Civic Seat & Horizon\n${pickSeeded(openers, seed)}${ownerClause}${holyClause} ${backdrop}\n\n### Landmarks & Urban Fabric\n${landmarkText}${
      localTavern ? ` At dusk, merchants and outriders still gather beneath the sign of **${localTavern}**.` : ''
    }${burg.lore ? ` ${burg.lore}` : ''}\n\n*${pickSeeded(reg.closingCadences, `${seed}_cl`)}*`;

    return { summary, body_markdown };
  }

  if (voice === 'spymaster_dossier') {
    const summary = `Municipal dossier on ${burg.name} (${burg.culture}): Unrest ${Math.round(burg.unrest || 0)}% · Garrison ${burg.garrisonCount || 0}.`;
    const leadLines = [
      `Beneath ordinary market bustle among **${burg.population.toLocaleString()}** ${burgCultureLink} inhabitants, unrest registers at **${Math.round(burg.unrest || 0)}%** and war devastation at **${Math.round(burg.devastation || 0)}%**.`,
      `Public charters paint **${burg.name}** as orderly, yet informants count **${Math.round(burg.unrest || 0)}%** unrest festering behind **${Math.round(burg.devastation || 0)}%** physical scar-work.`,
      `Keepers watching the outer wards of **${burg.name}** report temper simmering at **${Math.round(burg.unrest || 0)}%** among **${burg.population.toLocaleString()}** residents.`,
    ];
    const body_markdown = `### Garrison, Unrest & Civic Pressure\n${backdrop} ${pickSeeded(leadLines, `${seed}_ld`)} Only **${burg.garrisonCount || 0}** men-at-arms hold the ramparts${
      owner
        ? `—and their lord **${owner.name}** carries *${owner.tragicFlaw.toLowerCase()}* like a fracture waiting for pressure`
        : ''
    }.\n\n### Smugglers, Granaries & Leverage\n- **Granary Vulnerability**: Food reserves sit at **${burg.foodSecurity || 'SECURE'}** (${(burg.monthsOfFoodReserves ?? 2).toFixed(1)} months remaining${burg.isStarving ? ' — bread riots imminent' : ''}).\n- **Guild Choke Point**: ${
      bottlenecks.length > 0
        ? `Workshops starved of ${joinOxford(bottlenecks.map((b) => b.bottleneckInput || b.commodity))} resent royal customs collectors—ideal tinder for a nocturnal strike.`
        : `Dockers and gate-clerks bargain quietly around ${localTavern || 'back-alley cellars'} for toll exemptions.`
    }\n- **Handler Note**: ${pickSeeded(NARRATIVE_EXPRESSIONS.courtShadowAsides, `${seed}_hn`)}`;
    return { summary, body_markdown };
  }

  if (voice === 'guild_almanac') {
    const summary = `Market Almanac for ${burg.name}: SoL ${(burg.standardOfLiving ?? 1).toFixed(2)} · Tools ${Math.round(toolsRate * 100)}% · Staple ${burg.tradeGood}.`;
    const body_markdown = `### Production, Credit & Trade Flow\nOperating under ${burgCultureLink} weights and measures, **${burg.name}** clears caravans across **${plural(burg.connectedRouteCount || 1, 'charted route')}**, keeping **${Math.round(burg.treasury || 0).toLocaleString()} gold** in municipal reserves. ${backdrop} Citizen Standard of Living averages **${(burg.standardOfLiving ?? 1).toFixed(2)}**, while **Tools & Ironware** workshops clear **${Math.round(toolsRate * 100)}%** of full capacity.\n\n### Commodity Balance & Works\n${
      surpluses.length > 0
        ? `- **Exportable Surpluses**: ${surpluses.map((s) => `${s.commodity} (+${(s.monthlyProduction - s.monthlyConsumption).toFixed(1)}/mo @ ${s.currentPrice.toFixed(1)}g)`).join('; ')}`
        : `- **Principal Staple**: ${burg.tradeGood}`
    }\n${
      bottlenecks.length > 0
        ? `- **Throttled Guilds**: ${bottlenecks.map((b) => `${b.commodity} at ${Math.round((b.throughputRate ?? 0) * 100)}% awaiting ${b.bottleneckInput || 'raw inputs'}`).join('; ')}`
        : '- **Workshop Flow**: Raw inputs arrive without acute disruption.'
    }\n- **Civic Assets**: ${builtNames.length > 0 ? joinOxford(builtNames.slice(0, 5)) : 'Chartered parish stalls and timber granaries'}\n\n*${pickSeeded(reg.closingCadences, `${seed}_cl`)}*`;
    return { summary, body_markdown };
  }

  // dm_gazetteer
  const summary = `DM Gazetteer for ${burg.name} (${burg.type}) · Hook: ${burg.foodSecurity === 'FAMINE' ? 'Granary Crisis' : bottlenecks[0]?.commodity || burg.tradeGood}.`;
  const arrivalLines = [
    `Stepping past the ${burgCultureLink} gatehouse of **${burg.name}** (**${burg.population.toLocaleString()} souls**), the air carries the sharp scent of **${burg.tradeGood.toLowerCase()}**${burg.isStarving ? ' cut with cold hearth-ash and sour cabbage' : ' and damp courtyard stone'}.`,
    `At **${burg.name}**, iron bells, wagon-swearing, and the smell of **${burg.tradeGood.toLowerCase()}** greet every stranger beneath the ${burgCultureLink} lintel.`,
    `Give travelers ten minutes inside **${burg.name}** (**${burg.population.toLocaleString()} souls**): half the ward will offer them a rumor, and the other half a shortcut past the toll-clerk.`,
  ];
  const body_markdown = `### Arrival & Street Atmosphere\n${backdrop} ${pickSeeded(arrivalLines, `${seed}_ar`)}${
    owner
      ? ` Authority rests with **${owner.name}** (*${owner.aiArchetype}*), quietly driven by *${lowercaseLeadingWord(owner.ambition, 'dynastic prominence')}*.`
      : ''
  }\n\n### Street Rumors & Local Hooks\n- **Counting-House Friction**: Factors at ${localTavern || 'the market tavern'} trade barbs over rising prices in **${bottlenecks[0]?.commodity || burg.tradeGood}**.\n- **Night Watch Whisper**: ${
    builtNames.some((n) => n.toLowerCase().includes('dilapidated'))
      ? `A crumbling, dilapidated ward conceals smugglers, cellar passages, and old debt-ledgers nobody dares claim.`
      : `Behind **${builtNames[0] || 'the old guildhall'}**, hooded riders drop wax-sealed packets whenever the midnight bell strikes.`
  }\n- **Loose Tongue**: ${pickSeeded(NARRATIVE_EXPRESSIONS.tavernRumors, `${seed}_lt`)}`;
  return { summary, body_markdown };
}

// ============================================================================
// CHARACTER BIOGRAPHY COMPOSER (4 VOICES)
// ============================================================================

export interface CharacterProseInput {
  char: Character;
  world: WorldState;
  voice: CompendiumVoice;
  displayName: string;
  traits: string;
  realmLink: string;
  houseLink: string;
  houseLabel: string;
  realmName: string;
  cultureLink: string;
  religionLink: string;
  fatherLink?: string;
  motherLink?: string;
  spouseLink?: string;
  heirLink?: string;
  burgsOwned: Burg[];
  memoriesText: string;
  annalsText: string;
  hasSecret: boolean;
  secretIsPublic: boolean;
  hooksHeld: NonNullable<Character['hooksHeld']>;
  crimesText: string;
}

export function composeCharacterBiographyProse(p: CharacterProseInput): {
  summary: string;
  body_markdown: string;
} {
  const { char, voice, displayName, traits, realmLink, houseLink, houseLabel, realmName } = p;
  const pronounSub = char.gender === 'female' ? 'she' : 'he';
  const pronounPos = char.gender === 'female' ? 'her' : 'his';
  const capPronounSub = char.gender === 'female' ? 'She' : 'He';
  const lifePhrase =
    char.isAlive !== false
      ? `now in ${pronounPos} **${ordinal(char.age)} year**`
      : `who walked the realm from **${char.birthYear ?? '?'} to ${char.deathYear ?? '?'} AC**${
          char.causeOfDeath
            ? `, felled by ${/^(?:Black|Red|White|Crimson|Sweating|St\.|Bone-Break|Putrid|Yellow|Spotted|Gangrenous|Dropsy|Consumption|Scrofula|Typhus|Apoplexy)/i.test(char.causeOfDeath) ? char.causeOfDeath : char.causeOfDeath.toLowerCase()}`
            : ''
        }`;
  const houseMottoClean =
    char.houseMotto && !/^(none|undefined|null)$/i.test(char.houseMotto.trim())
      ? ` (*"${char.houseMotto}"*)`
      : '';
  const parentLine =
    p.fatherLink || p.motherLink
      ? ` Born of ${[p.fatherLink, p.motherLink].filter(Boolean).join(' and ')}.`
      : '';
  const seed = `${char.id}_${voice}`;

  // Aptitude verdict
  const bestAptitude =
    (char.baseMartial || 0) >= Math.max(char.baseIntrigue || 0, char.baseStewardship || 0, char.baseDiplomacy || 0)
      ? 'martial command'
      : (char.baseIntrigue || 0) >= Math.max(char.baseStewardship || 0, char.baseDiplomacy || 0)
      ? 'clandestine statecraft'
      : (char.baseStewardship || 0) >= (char.baseDiplomacy || 0)
      ? 'exchequer stewardship'
      : 'council persuasion';

  const reg = selectProseStyleRegister(seed, voice);
  const epitaphLine =
    char.isAlive === false
      ? `\n\n*${pickSeeded(NARRATIVE_EXPRESSIONS.dynasticEpitaphs, `${seed}_ep`)}*`
      : '';

  if (voice === 'royal_chronicler') {
    const houseClause = houseLabel ? `of ${houseLabel}` : `of ${realmName}`;
    const summary = `${char.isAlive !== false ? 'Living' : 'Late'} ${char.role} ${houseClause} (${realmName}) · ${
      char.isAlive !== false ? `Age ${char.age}` : `${char.birthYear ?? '?'}–${char.deathYear ?? '?'} AC`
    }.`;

    const openers = [
      `**${displayName}**${houseLink ? ` of ${houseLink}` : ''}${houseMottoClean} ${
        char.isAlive !== false ? 'stands within' : 'once served'
      } ${realmLink} as **${char.role}**, ${lifePhrase}.${parentLine} Reared beneath ${p.cultureLink} custom and ${p.religionLink} rites, ${pronounSub} became known across the marches for **${traits}**.`,
      `Among the great figures of ${realmLink}, few embodied ${bestAptitude} more sharply than **${displayName}**${houseLink ? ` (${houseLink})` : ''}, ${lifePhrase}.${parentLine} Guided by **${traits}**, ${pronounSub} pursued *${lowercaseLeadingWord(char.ambition, 'dynastic renown')}* under the sworn vow: *"${char.sacredOath || 'Hold fast to the realm'}."*`,
      `Court rolls of ${realmLink} remember **${displayName}**${houseLink ? ` of ${houseLink}` : ''}${houseMottoClean}, ${lifePhrase}, as a **${char.role}** shaped equally by **${traits}** and the hard arithmetic of ${bestAptitude}.${parentLine}`,
      `Where ${p.cultureLink} lineage met the altar of ${p.religionLink}, **${displayName}** rose to serve as **${char.role}** of ${realmLink}, ${lifePhrase}.${parentLine} Peers judged ${pronounSub === 'she' ? 'her' : 'him'} above all for **${traits}**.`,
    ];

    const martialClause =
      (char.battlesWon || 0) > 0
        ? ` In open war, ${displayName} rode at the head of levies across ${plural(char.battlesFought || char.battlesWon || 0, 'field engagement')}, emerging with **${plural(char.battlesWon || 0, 'victory', 'victories')}**.`
        : '';

    const body_markdown = `### Lineage, Character & Bearing\n${pickSeeded(openers, seed)}${martialClause}\n\n### Kinship & Station\n${
      p.spouseLink ? `- **Consort**: Wed to ${p.spouseLink}.\n` : ''
    }${p.heirLink ? `- **Designated Heir**: Succession entrusted to ${p.heirLink}.\n` : ''}${
      p.burgsOwned.length > 0
        ? `- **Titled Holdings**: ${p.burgsOwned.map((b) => `[[lore_${b.id}|${b.name}]]`).join(', ')}.\n`
        : '- **Household Station**: Holds court office without independent burg patent.\n'
    }- **Guiding Temperament**: ${char.aiArchetype}, yet shadowed in unguarded hours by *${(char.tragicFlaw || 'pride').toLowerCase()}*.${p.memoriesText}${p.annalsText}${epitaphLine}`;

    return { summary, body_markdown };
  }

  if (voice === 'spymaster_dossier') {
    const summary = `Dossier on ${displayName}: ${char.aiArchetype} · Flaw: ${char.tragicFlaw}.`;
    const spyLeads = [
      `Beneath the official title of **${char.role}** in ${realmLink}${houseLink ? ` (${houseLink})` : ''}, **${displayName}** (${lifePhrase}) operates as a textbook **${char.aiArchetype}**—strongest in **${bestAptitude}**, yet reliably compromised by **${(char.tragicFlaw || 'ambition').toLowerCase()}**.`,
      `File note on **${displayName}** (${lifePhrase}), **${char.role}** within ${realmLink}: sharp at **${bestAptitude}**, guarded in company, and chronically vulnerable to **${(char.tragicFlaw || 'ambition').toLowerCase()}**.`,
      `Whisperers assigned to **${displayName}** report a **${char.aiArchetype}** wearing courtly manners over steel intent—gifted in **${bestAptitude}**, though undone whenever pressured upon **${(char.tragicFlaw || 'ambition').toLowerCase()}**.`,
    ];
    const body_markdown = `### Psychological Profile & Exploitable Vices\n${pickSeeded(spyLeads, `${seed}_sl`)}${
      char.stressCopingMechanism
        ? ` When council pressure mounts, watchers record retreats into **${char.stressCopingMechanism}**, a weakness ideal for planted informants.`
        : ` ${capPronounSub} hides private strain tightly behind court formality.`
    }${p.hasSecret && p.secretIsPublic ? ` Exposed vulnerability on open record: *${char.darkSecret}*.` : ' No confirmed treason sits in open court files yet.'}\n\n### Leverage, Offenses & Grudges\n${
      p.hooksHeld.length > 0
        ? p.hooksHeld.slice(0, 4).map((h) => `- **Holds ${h.type} Hook** on ${h.targetName}: ${h.reason}`).join('\n')
        : '- No open blackmail writs registered to this dossier.'
    }${p.crimesText ? `\n- **Implicating Offenses**: ${p.crimesText}` : ''}${
      (char.grudges || []).length > 0
        ? `\n- **Active Vendettas**: ${(char.grudges || []).slice(0, 3).map((g) => `${g.reason} (${g.value})`).join('; ')}`
        : ''
    }${p.annalsText}\n\n*${pickSeeded(reg.closingCadences, `${seed}_cl`)}*`;
    return { summary, body_markdown };
  }

  if (voice === 'guild_almanac') {
    const summary = `Estate & Patronage Record of ${displayName}: Purse ${Math.round(char.treasury || 0).toLocaleString()}g · ${plural(p.burgsOwned.length, 'fief')}.`;
    const body_markdown = `### Purse, Patronage & Household Credit\n**${displayName}**${houseLink ? ` of ${houseLink}` : ''} maintains a personal purse of **${Math.round(char.treasury || 0).toLocaleString()} gold** inside ${realmLink} under a **${char.fiscalStance || 'Balanced'}** household stance. ${
      p.burgsOwned.length > 0
        ? `Direct rents and toll privileges flow from ${p.burgsOwned.map((b) => `[[lore_${b.id}|${b.name}]] (${b.tradeGood})`).join(', ')}.`
        : `Income depends upon royal court stipends and marriage settlements rather than direct town tolls.`
    }\n\n### Stewardship Ledger\n- **Stewardship Aptitude**: ${char.baseStewardship} · **Retained Men-at-Arms**: ${char.menAtArms || 0}\n- **Guild Disposition**: ${traits}${p.annalsText}${epitaphLine}`;
    return { summary, body_markdown };
  }

  // dm_gazetteer
  const summary = `NPC Card for ${displayName} (${char.role}${houseLabel ? `, ${houseLabel}` : ''}).`;
  const traitSet = new Set([...(char.personalityTraits || []), ...(char.v17Traits || [])].map((t) => t.toLowerCase()));
  const voiceQuirk = traitSet.has('deceitful') || traitSet.has('paranoid')
    ? pickSeeded(
        [
          'Checks doorways mid-sentence and smiles brightest just before changing the subject.',
          'Never signs a letter with the first quill handed; watches reflections in wine cups.',
        ],
        `${seed}_vq`
      )
    : traitSet.has('wrathful') || traitSet.has('ambitious')
    ? pickSeeded(
        [
          'Drums ringed knuckles on the armrest whenever thwarted; speaks faster as tension climbs.',
          'Cuts off hesitant speakers with one clipped gesture and holds eye contact far too long.',
        ],
        `${seed}_vq`
      )
    : traitSet.has('greedy')
    ? 'Weighs every gift by heft before smiling; knows exact grain prices across three shires.'
    : traitSet.has('zealous')
    ? 'Invokes scripture between ordinary errands and touches a worn prayer-token when angered.'
    : char.baseIntrigue >= 12
    ? 'Speaks in quiet half-sentences, letting silence force others into hasty confessions.'
    : char.baseMartial >= 12
    ? 'Crisp, clipped parade-ground cadence—never sits far from a steel hilt.'
    : char.baseStewardship >= 12
    ? 'Counts silverware and exits automatically while speaking; weighs every favor like coin.'
    : char.baseDiplomacy >= 12
    ? 'Remembers every name, cousin, and minor slight—disarms rivals with effortless warmth.'
    : pickSeeded(
        [
          'Measured, deliberate phrasing warmed by dry, observant humor.',
          'Low, unhurried voice that makes crowded rooms lean inward to catch the final word.',
          'Clips dry proverbs into council business, watching who flinches before answering.',
        ],
        `${seed}_vq`
      );
  const body_markdown = `### Roleplay Portrait & Cue Sheet\n- **Allegiance**: ${realmLink}${houseLink ? ` · ${houseLink}` : ''}${houseMottoClean}\n- **Personality**: ${traits} (*${char.aiArchetype}*)\n- **Driving Ambition**: ${char.ambition || 'Secure lasting prominence'}\n- **Bond**: Loyal to ${houseLink || realmLink}${p.spouseLink ? ` and consort ${p.spouseLink}` : ''}${p.heirLink ? `, fiercely protective of heir ${p.heirLink}` : ''}\n- **Exploitable Flaw**: ${char.tragicFlaw}\n- **Mannerism & Voice**: ${voiceQuirk}${p.annalsText}${
    p.hasSecret ? `\n\n### Private Truths & Dark Secret\n- **DM Secret**: *${char.darkSecret}*` : ''
  }${epitaphLine}`;
  return { summary, body_markdown };
}

// ============================================================================
// DYNAMIC EPIGRAPHS FOR THE 20 SUMMARY CHRONICLE FOLIOS
// ============================================================================

export function buildDynamicFolioEpigraph(
  folioNum: number,
  world: WorldState,
  hints: {
    topRealm?: Realm;
    topBankName?: string;
    topBurg?: Burg;
    leadWarTitle?: string;
    extinctHouse?: string;
    plagueName?: string;
    year: number;
  }
): string {
  const year = hints.year;
  const rName = hints.topRealm?.name || 'the Sovereign Crowns';
  const bName = hints.topBurg?.name || 'the Capital';
  const bkName = hints.topBankName || 'the Guild Exchange';
  const warName = hints.leadWarTitle || 'the frontier wars';
  const hName = hints.extinctHouse ? formatHouseLabelLocal(hints.extinctHouse) : 'fallen dynasties';

  const map: Record<number, readonly string[]> = {
    1: [
      `"Numbers never flatter a sovereign; only chroniclers do—until the vault runs dry." — Exchequer Audit of ${rName}, ${year} AC`,
      `"Measure a kingdom by three books: the census, the granary, and the silver chest." — Chancery Proverb, ${year} AC`,
      `"Crowns proclaim eternity; ledgers record only what survived the winter." — Scriptorium Marginalia of ${bName}`,
      `"No banner stays upright without copper for bread and silver for boots." — Quartermaster's Rule`,
      `"Where the tally-stick snaps, the throne soon leans." — Treasury Clerk's Maxim, ${year} AC`,
    ],
    2: [
      `"Debasing silver buys a season of spears; restoring credit at ${bkName} takes a generation." — Mint Assayer's Ledger`,
      `"Bad coin drives good merchants downriver before the ink dries on the mint writ." — Factor's Notebook of ${rName}`,
      `"A kingdom owes its peace to honest scales and patient bankers." — Guild Bourse Charter`,
      `"A sovereign's promises weigh precisely as much as his lightest coin." — Bullion Weigher's Gloss`,
      `"Debt wears velvet cuffs until the harvest fails." — Patrician Loan-Book, ${year} AC`,
    ],
    3: [
      `"An empire is not measured in leagues of steppe, but in hearths that survive winter within ${bName}." — Municipal Census Roll`,
      `"Empty cradles empty the ramparts twenty winters later." — Parish Register of ${rName}`,
      `"Where bread stays cheap, thrones rest heavy and easy." — Market Bailiff's Gloss`,
      `"Count chimneys at frostfall and you will know the strength of spring levies." — Hearth-Tax Surveyor`,
      `"One wet autumn humbles ten years of royal boasts." — Granary Keeper's Almanac`,
    ],
    4: [
      `"Cut one iron barge from the river and ten thousand plowshares sit idle by harvest." — Customs Charter of ${bName}`,
      `"Every toll-chain stretches credit one league tighter." — River-Merchants' Memorial`,
      `"Gold moves by sail; famine travels by empty cart." — Port Ledger of ${bName}`,
      `"Keep the sluices oiled and the roads swept; wealth hates mud worse than bandits." — Carrier Guild Ordinance`,
      `"A war tax starves the smith long before it hits the prince." — Foundry Syndicate Letter`,
    ],
    5: [
      `"Good mortar outlives three kings; neglected walls invite the fourth." — Master Mason's Guildbook`,
      `"A cracked bastion costs tenfold more to hold than to mend." — Frontier Engineer's Tally`,
      `"Stone speaks louder than any coronation oath." — Abbey Cloister Inscription`,
      `"Build deep cisterns before painting heraldry upon the gatehouse." — Citadel Warden's Manual`,
      `"Ruin arrives quietly, one loose roof-slate at a time." — Borough Fabric Roll`,
    ],
    6: [
      `"Treaties ink the parchment, yet only granaries and fortresses keep the boundary stone." — Chancery Border Survey`,
      `"Mapmakers draw clean lines; rivers and blood redraw them." — Envoy's Dispatch from ${rName}`,
      `"Every ceded shire remembers its former seal for two generations." — Marcher Deed Book`,
      `"Move a milestone by lantern-light and your grandsons will fight beside the ditch." — Shire Jury Proverb`,
      `"Frontiers breathe with the price of salt and the reach of garrisons." — Cartographer's Note, ${year} AC`,
    ],
    7: [
      `"Men call an age golden only after surviving the wars that forged its borders." — Imperial Annals (${year} AC)`,
      `"No era ends on the page the chronicler planned." — Elder Archivist's Note`,
      `"Read ten years together, and accidents begin to look like fate." — Chronicle Preface`,
      `"Chroniclers praise the thunderstorm while farmers remember only the drowned hay." — Abbey Marginalia`,
      `"Time trims great epithets down to a single coin and a scarred wall." — Scriptorium Colophon`,
    ],
    8: [
      `"Great kingdoms rarely break from one blow; they crack when treasury, allies, and grain fail together." — Statecraft Treatise`,
      `"Heavy crowns cast the longest shadows—and draw the sharpest envious eyes." — Court Mirror of ${rName}`,
      `"To rule half a continent is to guard three fronts at once." — Marshal's Maxim`,
      `"Every empire mistakes its loudest decade for eternity." — Old Senator's Notebook`,
      `"The wider the march, the slower the courier." — Royal Post-Book`,
    ],
    9: [
      `"Small principalities endure not by out-marching empires, but by costing too much to swallow." — Marcher Envoy's Journal`,
      `"A clever duke watches his great neighbors bleed each other dry." — Border Charter Gloss`,
      `"Narrow passes and full cisterns outvalue triple the banners." — Watch-Captain's Almanac`,
      `"Be prickly to conquer and generous to trade through—that is how little crowns turn gray." — Free-City Maxim`,
      `"Between two wolves, the fox keeps two doors open." — Diplomat's Fable`,
    ],
    10: [
      `"Every campaign like ${warName} begins in proud ink and ends in widows' tallies." — Royal Marshal's Dispatch`,
      `"Trumpets promise conquest before mud settles the reckoning." — Field Captain's Letter`,
      `"No crown remembers the cost of victory until peace empties the chest." — Muster Clerk's Roll`,
      `"War marches on oats, leather, and lies about how short the road will be." — Baggage-Master's Journal`,
      `"Conquest is easy to proclaim; holding a sullen shire takes forty winters." — Governor's Report`,
    ],
    11: [
      `"Peace treaties dry fast while coalitions gather quietly behind the mountain passes." — Frontier Watch Report`,
      `"Unfinished sieges rot both walls and alliances." — Camp Quartermaster's Note`,
      `"Today's ally checks the height of tomorrow's rampart." — Diplomatic Cipher Log`,
      `"Every victory breeds two nervous neighbors before the blood cools." — Envoy's Memorandum`,
      `"Parchment ties wrists loosely when steel offers a broader meadow." — Chancery Warning`,
    ],
    12: [
      `"The trumpet summons the banners; mud, arrows, and trebuchet iron write the obituary." — Battlefield Roll`,
      `"Hold the bridge at dusk and the chronicles forgive the rest." — Veteran's Maxim`,
      `"Steel breaks shields, yet winter breaks armies." — Siege Engineer's Diary`,
      `"No battle plan survives the first snapped axle in a hollow lane." — Captain's Memo`,
      `"Fortress walls buy time; courage decides what the time is worth." — Garrison Chronicle`,
    ],
    13: [
      `"Outer enemies test the gate; civil factions rot the hinges from inside the hall." — Privy Council Minute`,
      `"When grain triples in price, every market cross becomes a tribunal." — Sheriff's Report of ${bName}`,
      `"No castle keeps out a hungry street." — Town Bailiff's Warning`,
      `"A kingdom divided indoors spends two crowns for every spear raised abroad." — Council Register`,
      `"Nothing emboldens old grudges like an empty treasury and a loud pulpit." — City Watch Log`,
    ],
    14: [
      `"An unguarded throne invites every ambitious uncle within five days' ride." — Succession Maxim of ${rName}`,
      `"Minority regencies teach loyal dukes how light the crown feels." — Court Historian's Note`,
      `"One funeral bell can undo thirty years of treaties." — Chancery Register`,
      `"Heirs inherit two things: the realm and every silence left unspoken by the dead." — Royal Tutor's Gloss`,
      `"Disputed wax spills redder than spilled wine." — High Herald's Saying`,
    ],
    15: [
      `"Even great houses like ${hName} dwindle to two lines in an abbey ledger when war claims the heirs." — Heraldic Armorial`,
      `"Cadet branches remember every insult their seniors forgot." — Lineage Roll of ${rName}`,
      `"Crests endure in stone long after the last voice falls quiet." — Abbey Necrology`,
      `"Proud mottos never plowed a winter field or raised a cradle." — Yeoman's Saying`,
      `"Every ancient tree hides dry rot beneath its broadest bough." — Genealogist's Marginalia`,
    ],
    16: [
      `"Hang one embezzler and the treasury rests; hang three innocents and the shires rise." — High Assize Gloss`,
      `"Mercy keeps a realm warm; severity keeps its coffers locked." — Bench Precedent Book`,
      `"The loudest gallows always hides a quieter debt." — Magistrate's Margin Note`,
      `"Law travels fastest when the sheriff's boots are dry and his coin is counted." — Circuit Judge's Diary`,
      `"Every forged seal starts with a clerk who stopped believing in honest wages." — Assize Roll`,
    ],
    17: [
      `"Half the victories celebrated in ${bName} were purchased weeks earlier in candlelit whispers." — Spymaster's Cipher Book`,
      `"Trust the cupbearer least when the toast is longest." — Night-Watcher's Rule`,
      `"Sealed packets outrun cavalry across every ridge." — Embassy Dispatch`,
      `"Silence buys more secrets than silver ever pried from iron." — Handler's Note`,
      `"A flattering letter should always be read twice against the firelight." — Chancery Caution`,
    ],
    18: [
      `"A sovereign who scorns his council rules only as far as his bodyguard can see." — Lawbook of the Estates`,
      `"Good statutes outlast the ministers who drafted them." — Parliamentary Roll of ${rName}`,
      `"Where clerks keep clean ledgers, riots arrive late." — Chancery Maxim`,
      `"Power without procedure turns every quarrel into a crisis." — Chancellor's Preface`,
      `"Wise councils argue loudly behind bolted doors so the realm may sleep outside." — Civic Proverb`,
    ],
    19: [
      `"Kings pass into marble, yet the songs sung beside ${hints.plagueName ? 'plague-shutters' : 'hearth-fires'} outlast every crown." — High Saga Collection`,
      `"Altars and guilds remember what royal seals try to erase." — Monastic Scriptorium Note`,
      `"Every tongue keeps its own sorrow inside its oldest verses." — Bardic Anthology`,
      `"Give a tale good winter weather and it will cross three borders before spring." — Peddler's Jest`,
      `"What the chancery locks in cedar, the market square sings by dusk." — Street Chronicler`,
    ],
    20: [
      `"Ledger and chronicle agree at last: peace is never gifted—it is earned in solvency, vigilance, and bread." — Closing Colophon, ${year} AC`,
      `"Close the book with dry ink, full granaries, and watchful gates." — Scriptorium Final Entry`,
      `"Every ending in parchment marks the opening bid of the next reign." — Archivist's Epilogue, ${year} AC`,
      `"Leave honest margins for those who must write the winter ahead." — Final Folio Note`,
      `"Here ends the tallied span; beyond this seal waits only what men dare next." — Closing Rubric, ${year} AC`,
    ],
  };
  return pickSeeded(map[folioNum] || map[1], `${world.settings?.seed || 'w'}_ep_${folioNum}_${year}`);
}

// ============================================================================
// CONTEXTUAL CAUSAL SYNTHESIS FOR EPOCHS & FOLIOS
// ============================================================================

export function buildEpochOpeningProse(params: {
  voice: CompendiumVoice;
  spanLabel: string;
  warsCount: number;
  battlesCount: number;
  coronationsCount: number;
  intriguesCount: number;
  totalCasualties: number;
  warNames: string[];
  extHouseLabels: string[];
  devastatedBurgs: string[];
  bankruptRealms: string[];
  famineBurgs: string[];
  causalThreads: string;
  triggerReason: string;
  seedKey: string;
}): string {
  const {
    voice,
    spanLabel,
    warsCount,
    battlesCount,
    coronationsCount,
    intriguesCount,
    totalCasualties,
    warNames,
    extHouseLabels,
    devastatedBurgs,
    bankruptRealms,
    famineBurgs,
    causalThreads,
    triggerReason,
    seedKey,
  } = params;

  const isBloody = warsCount >= 2 || totalCasualties >= 2500;
  const isQuiet = warsCount === 0 && battlesCount === 0 && totalCasualties === 0;
  const casualtyClause =
    totalCasualties > 0
      ? `leaving an audited toll of **${totalCasualties.toLocaleString()} military and civilian dead**`
      : 'testing treaties and frontier garrisons across contested marches';

  const reg = selectProseStyleRegister(seedKey, voice);

  if (voice === 'royal_chronicler') {
    const quietClause =
      coronationsCount > 0
        ? `${plural(coronationsCount, 'royal coronation')} and **${triggerReason.toLowerCase()}**`
        : `**${triggerReason.toLowerCase()}** and shifting courtly compacts`;
    const opener = isQuiet
      ? pickSeeded(
          [
            `Though **${spanLabel}** unfolded without open declarations of war, peace proved anything but motionless—${quietClause} quietly reshaped the hierarchy of crowns.`,
            `Across **${spanLabel}**, the trumpets of formal war stayed sheathed, leaving rival chanceries to contest standing through ${
              coronationsCount > 0 ? plural(coronationsCount, 'crown transition') : 'marriage alliances'
            } and patient border diplomacy.`,
            `No banners clashed upon open fields during **${spanLabel}**, yet ${quietClause} redrew precedence as firmly as any siege.`,
          ],
          seedKey
        )
      : isBloody
      ? pickSeeded(
          [
            `Blood and iron defined **${spanLabel}**: **${plural(warsCount, 'formal war')}** erupted into **${plural(battlesCount, 'pitched battle and siege', 'pitched battles and sieges')}**, ${casualtyClause}.`,
            `Few spans tested the realm system more savagely than **${spanLabel}**, as **${plural(warsCount, 'campaign')}** and **${plural(battlesCount, 'field clash and siege', 'field clashes and sieges')}** redrew frontier marches, ${casualtyClause}.`,
            `Chroniclers dip their quills in iron-gall remembering **${spanLabel}**: **${plural(warsCount, 'major conflict')}** and **${plural(battlesCount, 'engagement and siege', 'engagements and sieges')}** shook every march, ${casualtyClause}.`,
          ],
          seedKey
        )
      : pickSeeded(
          [
            `Between **${spanLabel}**, the chronicles log **${plural(warsCount, 'formal war')}**, **${plural(battlesCount, 'battle and siege', 'battles and sieges')}**${
              coronationsCount > 0 ? `, and **${plural(coronationsCount, 'royal coronation')}**` : ''
            }, ${casualtyClause}.`,
            `During **${spanLabel}**, crowns weighed parchment against iron across **${plural(warsCount, 'formal war')}** and **${plural(battlesCount, 'field clash or siege', 'field clashes or sieges')}**, ${casualtyClause}.`,
          ],
          seedKey
        );

    const warLine =
      warNames.length > 0 ? ` Prominent campaigns centered upon ${joinOxford(warNames)}.` : '';
    const houseLine =
      extHouseLabels.length > 0
        ? ` The senior lineages of **${joinOxford(extHouseLabels)}** reached extinction before the period closed, leaving vacant fiefs and mourned crests.`
        : '';
    return `${opener}${warLine}${houseLine}${causalThreads} *${pickSeeded(reg.closingCadences, `${seedKey}_rc`)}*`;
  }

  if (voice === 'spymaster_dossier') {
    const lead =
      intriguesCount > 0 || warsCount > 0
        ? pickSeeded(
            [
              `Public heralds remember **${spanLabel}** for treaties and banners, yet cipher ledgers expose **${plural(
                intriguesCount,
                'recorded trial, assassination, or scandal',
                'recorded trials, assassinations, or scandals'
              )}** churning beneath **${warsCount > 0 ? plural(warsCount, 'overt war') : 'deceptively quiet borders'}**.`,
              `Read **${spanLabel}** through burnt wax rather than official parchment: **${plural(
                intriguesCount,
                'covert reckoning',
                'covert reckonings'
              )}** kept courts tense beside **${warsCount > 0 ? plural(warsCount, 'open campaign') : 'an armed truce'}**.`,
            ],
            seedKey
          )
        : `Public heralds dismissed **${spanLabel}** as an uneventful truce, yet whisperers quietly consolidated debt-books and bribed border wardens beneath unbroken calm.`;
    const bridge =
      coronationsCount > 0
        ? ` Each of the **${plural(coronationsCount, 'crown succession')}** scrambled council loyalties and blackmail debts faster than siege engines shifted stone.`
        : ` Even without a royal funeral, rival whisperers tightened their grip on frontier bailiffs.`;
    const extLine =
      extHouseLabels.length > 0
        ? ` When ${joinOxford(extHouseLabels)} fell silent, unclaimed debts and bitter cadets seeded the next decade's conspiracies.`
        : '';
    return `${lead}${bridge}${extLine}${causalThreads}`;
  }

  if (voice === 'guild_almanac') {
    const lead = isQuiet
      ? pickSeeded(
          [
            `Across **${spanLabel}**, unbroken peace along primary highways spared caravan guilds from siege requisitions, letting merchants widen credit ${
              coronationsCount > 0
                ? `despite **${plural(coronationsCount, 'royal succession')}**`
                : 'under steady provincial charters'
            }.`,
            `Merchants look back on **${spanLabel}** with rare fondness: dry roads, intact bridges, and steady coin allowed long-term guild contracts to settle cleanly.`,
          ],
          seedKey
        )
      : `Across **${spanLabel}**, **${plural(warsCount, 'campaign')}** and **${plural(battlesCount, 'siege or battle', 'sieges or battles')}** rattled caravan insurance rates and ironware reserves${
          devastatedBurgs.length > 0 ? `, scarring urban markets across ${joinOxford(devastatedBurgs.slice(0, 4))}` : ''
        }.`;
    const fiscal = `${
      bankruptRealms.length > 0
        ? ` Sovereign exchequers buckled into open default within **${joinOxford(bankruptRealms)}**.`
        : ''
    }${
      famineBurgs.length > 0
        ? ` Acute granary failure drove winter scarcity inside **${joinOxford(famineBurgs.slice(0, 4))}**.`
        : ''
    }`;
    return `${lead}${fiscal}${causalThreads}`;
  }

  // dm_gazetteer
  const memoryHook =
    warNames[0] || (famineBurgs[0] ? `the lean winters of ${famineBurgs[0]}` : 'the frontier levies');
  const dmOpener = pickSeeded(
    [
      `Treat **${spanLabel}** as living, bitter memory on the lips of travelers and veterans.`,
      `Mention **${spanLabel}** in any roadside taproom and the laughter drops a tone.`,
      `Ask older folk about **${spanLabel}** and watch whether they reach for their wine-cup or their luck-charm.`,
    ],
    seedKey
  );
  return `${dmOpener} Soldiers still boast or flinch at mention of **${memoryHook}**, while older burghers recall **${
    extHouseLabels.length > 0
      ? `how ${extHouseLabels[0]} guttered out in blood and ash`
      : coronationsCount > 0
      ? 'the uneasy bells of royal succession'
      : 'rumors whispered behind tavern shutters'
  }**.${causalThreads}`;
}
