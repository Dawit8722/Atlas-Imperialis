import {
  Character,
  Realm,
  Burg,
  SagaStory,
  LoreEntity,
  WorldState,
} from '../types/world';
import { PRNG } from '../utils/proceduralNoise';
import { isElectronDesktop } from '../utils/runtimeEnv';
import {
  CulturalLinguisticFamily,
  formatCharacterWithHouseSafe,
  formatHouseLabel,
  resolveLinguisticFamily,
  sanitizeChronicleText,
  sanitizeHouseName,
} from './namingEngine';
import { computeCausalCentrality, getCausalAncestry } from './causalGraphEngine';
import { getDepthFlag, nextDeterministicId } from './proceduralDepthCore';

export type SagaGenre =
  | 'Tragedy'
  | 'Betrayal'
  | 'Succession Crisis'
  | 'Forbidden Love'
  | 'Dynastic Feud'
  | 'Religious Inquisitor'
  | "Bastard's Revenge"
  | 'Heroic Defense'
  | 'Blackmail & Intrigue';

export interface StoryPromptOptions {
  genre?: SagaGenre;
  protagonistId?: string;
  antagonistId?: string;
  burgId?: string;
  customPremise?: string;
}

interface CulturalFlavor {
  hall: string;
  drink: string;
  weapon: string;
  oathSubject: string;
  courtyard: string;
  proverb: string;
  omen: string;
  music: string;
  lamp: string;
}

const CULTURAL_FLAVORS: Record<CulturalLinguisticFamily, CulturalFlavor> = {
  valorian: {
    hall: 'vaulted stone banquet hall',
    drink: 'spiced Arbor vintage',
    weapon: 'longsword',
    oathSubject: 'the tombs of the old kings',
    courtyard: 'flagstone bailey',
    proverb: 'Iron holds the gate, yet mercy keeps the crown',
    omen: 'rooks circling the cathedral belfry against the wind',
    music: 'slow lutes and horn-calls echoing off stone vaults',
    lamp: 'iron-caged tallow chandeliers',
  },
  skaldic: {
    hall: 'smoke-blackened timber longhall',
    drink: 'honeyed horn-mead',
    weapon: 'bearded war-axe',
    oathSubject: 'the rune-carved sea stones',
    courtyard: 'frost-rimed stockade yard',
    proverb: 'Salt bites deep, and so does an unbroken grudge',
    omen: 'driftwood ash blowing inward from the dark fjord',
    music: 'the low pulse of tagelharpa and oar-beat chants',
    lamp: 'whale-oil braziers sputtering beneath rafters',
  },
  qadiri: {
    hall: 'alabaster colonnade hall',
    drink: 'chilled pomegranate sherbet and date-wine',
    weapon: 'curved shamshir',
    oathSubject: 'the sacred desert stars',
    courtyard: 'tiled fountain courtyard',
    proverb: 'Even the dry cistern remembers the cloud that filled it',
    omen: 'a pale ring drawn tight around the desert moon',
    music: 'plucked oud notes drifting across still water',
    lamp: 'pierced brass lanterns throwing lattice stars',
  },
  sylvathi: {
    hall: 'silver-bough timber pavilion',
    drink: 'moonlit elderflower wine',
    weapon: 'leaf-bladed glaive',
    oathSubject: 'the ancient heart-trees',
    courtyard: 'moss-carpeted glade',
    proverb: 'The sap bends long before the trunk splits',
    omen: 'owl-cries stopping all at once along the ridge',
    music: 'hollow reed-pipes beneath dripping leaves',
    lamp: 'green-glass moss lanterns swaying from low boughs',
  },
  kharaz: {
    hall: 'pillared basalt forge-hall',
    drink: 'dark fire-brewed stout',
    weapon: 'runed battle-hammer',
    oathSubject: 'the living bedrock and ancestral anvil',
    courtyard: 'iron-gated lower delve',
    proverb: 'Cold stone forgets nothing struck into its face',
    omen: 'red sparks spitting sideways out of the great tuyere',
    music: 'hammered bronze drums keeping deliberate time',
    lamp: 'riveted coal-baskets glowing orange along basalt piers',
  },
  byzantion: {
    hall: 'porphyry and gold-mosaic aula',
    drink: 'resinated imperial wine',
    weapon: 'gilded spatha',
    oathSubject: 'the purple seal of the ancients',
    courtyard: 'marble cistern peristyle',
    proverb: 'Gold bows to no sword that lacks a treasury behind it',
    omen: 'candle-smoke curling backward down the purple curtains',
    music: 'unison choir chants swelling beneath brick domes',
    lamp: 'polycandelon hoops hung with amber glass cups',
  },
  steppic: {
    hall: 'silk-hung khaganate pavilion',
    drink: 'fermented mare’s kumis',
    weapon: 'horn-bow and sabre',
    oathSubject: 'the Eternal Blue Sky',
    courtyard: 'banner-ringed encampment',
    proverb: 'A loose girth spills the proudest rider before dusk',
    omen: 'wild mares turning south away from fresh grass',
    music: 'throat-sung drones riding beside galloping hoofbeats',
    lamp: 'dung-fed iron fire-bowls whipping sparks across felt walls',
  },
  ostlandic: {
    hall: 'carved birchwood terem',
    drink: 'warm spiced medovukha',
    weapon: 'heavy broad-sabre',
    oathSubject: 'the old river icons',
    courtyard: 'palisaded kremlin square',
    proverb: 'Wait for frost to bridge the river before counting your foes',
    omen: 'ice groaning loud beneath an unbroken sky',
    music: 'plaintive gusli strings warming timber eaves',
    lamp: 'beeswax tapers set before tarnished silver frames',
  },
  iberan: {
    hall: 'alcazar gallery of carved cedar',
    drink: 'aged ruby Rioja',
    weapon: 'toledo-forged estoc',
    oathSubject: 'the consecrated iron cross',
    courtyard: 'orange-scented cloister',
    proverb: 'Pride draws first, yet patience inherits the orchard',
    omen: 'swifts dropping low between sun-baked arches',
    music: 'sharp guitarras answering distant watch-bells',
    lamp: 'wrought-iron wall sconces flickering over painted tile',
  },
  maritime: {
    hall: 'frescoed palatine loggia',
    drink: 'sweet lagoon malvasia',
    weapon: 'basket-hilted rapier',
    oathSubject: 'the ancient maritime charters and harbor bells',
    courtyard: 'lantern-lit marble quay',
    proverb: 'Never anchor on one hawser when the gale shifts twice',
    omen: 'gulls roosting inland before midday',
    music: 'canal-side viols mingling with anchor-chain songs',
    lamp: 'beveled harbor lanterns mirrored in black tidewater',
  },
  alpine: {
    hall: 'timber-raftered canton rathaus',
    drink: 'spiced mountain cherry kirsch',
    weapon: 'steel-spiked halberd',
    oathSubject: 'the unbroken canton pact and high passes',
    courtyard: 'slate-paved pass redoubt',
    proverb: 'Small stones loose the slide that buries great halls',
    omen: 'flat cloud-caps clinging low to the north ridge',
    music: 'deep wooden horns rolling from cliff to cliff',
    lamp: 'pitch-dipped iron cressets beside slate thresholds',
  },
  estuary: {
    hall: 'gabled guild-staple hall',
    drink: 'amber hopped marsh-ale',
    weapon: 'broad-bladed katzbalger',
    oathSubject: 'the sealed estuary dyke-law',
    courtyard: 'brick-walled wharf square',
    proverb: 'One neglected sluice drowns three parishes before morning',
    omen: 'frogs falling silent across every drainage cut',
    music: 'fiddle-jigs drifting out from cellar taprooms',
    lamp: 'storm-glazed oil lanterns swinging over damp brick',
  },
  sunsteppe: {
    hall: 'painted cedar caravan-divan',
    drink: 'saffron-infused oasis wine',
    weapon: 'gold-inlaid kilij',
    oathSubject: 'the salt-road covenant and desert sun',
    courtyard: 'sandstone caravanserai court',
    proverb: 'Measure friendship in water-shares, not promises',
    omen: 'red horizon haze rising from a windless plain',
    music: 'frame-drums and plucked sitars beneath linen shades',
    lamp: 'copper dish-lamps burning scented sesame oil',
  },
  insular: {
    hall: 'driftwood sea-lord gallery',
    drink: 'smoky peat-fired malt',
    weapon: 'salt-tempered cutlass',
    oathSubject: 'the storm-altars and outer reefs',
    courtyard: 'sea-walled shingle terrace',
    proverb: 'The tide returns every debt—sometimes drowned',
    omen: 'white combers breaking over the inner shoal at slack water',
    music: 'keening coastal whistles riding above surf-thunder',
    lamp: 'hooded horn lanterns braced against salt gusts',
  },
  fenland: {
    hall: 'peat-heated stilt moot-hall',
    drink: 'bog-myrtle cider',
    weapon: 'hooked bill-glaive',
    oathSubject: 'the sunken causeway stones',
    courtyard: 'willow-woven sluice yard',
    proverb: 'Walk slow where the sedge grows bright green',
    omen: 'marsh-lights lingering too close to the timber weir',
    music: 'soft willow-flutes drifting across low fog',
    lamp: 'smoke-sweet peat pots burning along reed paths',
  },
  taiga: {
    hall: 'hearth-smoked spruce karel-hall',
    drink: 'lingonberry mead',
    weapon: 'long-shafted bear-spear',
    oathSubject: 'the northern pine spirits and winter hearth',
    courtyard: 'snow-packed logstock court',
    proverb: 'Never taunt winter until the birch leaves unfold',
    omen: 'wolves howling inside the timber-clearing wind',
    music: 'plucked kantele notes quiet as falling snow',
    lamp: 'resin torches sizzling bright in iron wall-rings',
  },
};

const SEASON_OPENINGS: Record<string, readonly string[]> = {
  Winter: [
    'Biting winter sleet rattled the shutters and glazed the parapets in pale ice',
    'Hard frost stitched the courtyard cobbles white while hearth-smoke hung motionless above the gables',
    'Dry snow drifted sideways across the arrow-slits as sentries stamped warmth back into numb boots',
    'Short winter daylight bled slate-blue over the watchtowers before the bells even tolled vespers',
    'Black ice choked the mill-race and silenced every wagon wheel between the outer gate and the bridge',
  ],
  Spring: [
    'Cold spring rains churned the outer roads to mud as swollen rivers roared past the bridge-piers',
    'Raw thaw-wind swept damp earth-scent through the barbican while meltwater hammered every stone gutter',
    'Pale April sunlight glinted off wet slate roofs and restless banner-poles after three days of squalls',
    'Flood-swollen ditches crept close to the timber wharves as spring caravans waited impatiently at the crossing',
    'Sharp blossoms clung beneath stormy clouds that rolled low and heavy across the outer ramparts',
  ],
  Summer: [
    'Stifling summer heat lingered beneath torchlit eaves while thunderheads gathered over the horizon',
    'Dust hung golden above the market cobbles as cicadas hummed relentlessly past the watch-house stairs',
    'Warm dusk brought no relief from the glare, setting dry grass along the outer slope whispering like silk',
    'Heavy midsummer stillness pressed down upon the hall, broken only by moths beating against the tallow glass',
    'Distant lightning flickered silently behind low clouds while sweat darkened the velvet collars of every councilor',
  ],
  Autumn: [
    'Autumn gales howled through the narrow arrow-slits as hearth-fires snapped against the chill',
    'Damp amber leaves banked thick inside the portcullis groove while harvest carts crowded the narrow gate',
    'Grey river-fog rolled inland before curfew, turning every lantern along the rampart into a soft amber blur',
    'Crisp equinoctial winds carried wood-smoke and iron tang down from the high passes as shutters banged in rhythm',
    'Late geese crossed overhead in ragged lines while stewards hurried final grain sacks behind bolted doors',
  ],
};

function getSeasonAtmosphere(
  month?: number,
  prng?: PRNG
): {
  season: string;
  weatherOpening: string;
} {
  const m = month || 10;
  const season =
    m === 12 || m <= 2
      ? 'Winter'
      : m >= 3 && m <= 5
        ? 'Spring'
        : m >= 6 && m <= 8
          ? 'Summer'
          : 'Autumn';
  const pool = SEASON_OPENINGS[season];
  const idx = prng ? prng.range(0, pool.length - 1) : (m + pool.length) % pool.length;
  return {
    season,
    weatherOpening: pool[idx],
  };
}

function getAllCharacterTraits(char: Character): Set<string> {
  return new Set([
    ...(char.personalityTraits || []),
    ...(char.v17Traits || []),
    ...(char.lifestyleTraits || []),
    ...(char.statusTrait ? [char.statusTrait] : []),
  ]);
}

function areCloseKin(a: Character, b: Character): boolean {
  if (a.id === b.id) return true;
  const aFathers = [a.knownFatherId, a.realFatherId].filter(Boolean);
  const bFathers = [b.knownFatherId, b.realFatherId].filter(Boolean);
  if (aFathers.includes(b.id) || bFathers.includes(a.id)) return true;
  if (aFathers.some((fid) => bFathers.includes(fid))) return true;
  if (a.motherId && (a.motherId === b.id || a.motherId === b.motherId)) return true;
  if (b.motherId === a.id) return true;
  return false;
}

function safeLowerPhrase(raw: string | undefined | null, fallback: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed || /^none$/i.test(trimmed)) return fallback;
  return trimmed.charAt(0).toLowerCase() + trimmed.slice(1);
}

function safeAmbitionPhrase(raw: string | undefined | null): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed || /^none$/i.test(trimmed)) return 'a hunger for boundless power';
  const lower = trimmed.charAt(0).toLowerCase() + trimmed.slice(1);
  if (/^to\s+/i.test(lower)) return `the ambition ${lower}`;
  if (/^(?:the|a|an)\s+/i.test(lower)) return lower;
  return `the ambition for ${lower}`;
}

function safeHouseLabel(char: Character, realmName: string): string {
  return formatHouseLabel(char.houseName) || `the court of ${realmName}`;
}

function safeHouseMotto(char: Character): string {
  const motto = String(char.houseMotto || '').trim();
  return motto && !/^(undefined|null|none)$/i.test(motto)
    ? motto
    : 'Honor Before Iron';
}

function pickTraitDrivenGenre(
  protagonist: Character,
  antagonist: Character,
  prng: PRNG
): SagaGenre {
  const pTraits = getAllCharacterTraits(protagonist);
  const aTraits = getAllCharacterTraits(antagonist);

  const scores: Record<SagaGenre, number> = {
    Betrayal: 1,
    'Succession Crisis': 1,
    'Forbidden Love': 1,
    'Dynastic Feud': 1,
    'Religious Inquisitor': 1,
    "Bastard's Revenge": 1,
    'Heroic Defense': 1,
    'Blackmail & Intrigue': 1,
    Tragedy: 1.5,
  };

  if (
    aTraits.has('Deceitful') ||
    aTraits.has('Sadistic') ||
    aTraits.has('Callous') ||
    antagonist.aiArchetype === 'Ruthless Schemer'
  ) {
    scores['Betrayal'] += 5;
    scores['Blackmail & Intrigue'] += 5;
  }
  if (
    pTraits.has('Honest') ||
    pTraits.has('Just') ||
    protagonist.aiArchetype === 'Honorable Paragon'
  ) {
    scores['Heroic Defense'] += 3;
    scores['Betrayal'] += 2;
    scores['Tragedy'] += 1.5;
  }
  if (
    aTraits.has('Zealous') ||
    pTraits.has('Zealous') ||
    antagonist.aiArchetype === 'Religious Zealot' ||
    protagonist.aiArchetype === 'Religious Zealot'
  ) {
    scores['Religious Inquisitor'] += 6;
  }
  if (
    pTraits.has('Brave') ||
    pTraits.has('Stubborn') ||
    protagonist.aiArchetype === 'Warmonger Vanguard'
  ) {
    scores['Heroic Defense'] += 5;
    scores['Dynastic Feud'] += 3;
  }
  if (
    aTraits.has('Ambitious') ||
    pTraits.has('Ambitious') ||
    aTraits.has('Arrogant')
  ) {
    scores['Succession Crisis'] += 5;
    scores['Dynastic Feud'] += 3;
  }
  if (
    aTraits.has('Vengeful') ||
    pTraits.has('Vengeful') ||
    aTraits.has('Wrathful') ||
    antagonist.aiArchetype === 'Vengeful Bastard'
  ) {
    scores['Dynastic Feud'] += 4;
    scores["Bastard's Revenge"] += 3;
    scores['Tragedy'] += 2;
  }
  if (
    aTraits.has('Bastard') ||
    aTraits.has('Disinherited Bastard') ||
    pTraits.has('Bastard') ||
    antagonist.aiArchetype === 'Vengeful Bastard'
  ) {
    scores["Bastard's Revenge"] += 7;
  }
  if ((protagonist.stress || 0) >= 120 || pTraits.has('Melancholic') || pTraits.has('Drunkard')) {
    scores['Tragedy'] += 4;
  }

  const canRomance =
    protagonist.id !== antagonist.id &&
    (protagonist.age ?? 24) >= 18 &&
    (antagonist.age ?? 24) >= 18 &&
    !areCloseKin(protagonist, antagonist) &&
    !pTraits.has('Chaste') &&
    !aTraits.has('Chaste') &&
    !pTraits.has('Celibate') &&
    !aTraits.has('Celibate');

  if (!canRomance) {
    scores['Forbidden Love'] = 0;
  } else if (
    pTraits.has('Lustful') ||
    aTraits.has('Lustful') ||
    pTraits.has('Gregarious') ||
    protagonist.aiArchetype === 'Tragic Romantic' ||
    protagonist.loverId === antagonist.id
  ) {
    scores['Forbidden Love'] += 5.5;
  }

  if (pTraits.has('Paranoid') || aTraits.has('Paranoid')) {
    scores['Blackmail & Intrigue'] += 4;
    scores['Betrayal'] += 3;
  }

  const entries = (Object.entries(scores) as [SagaGenre, number][]).filter(
    ([, w]) => w > 0
  );
  const totalWeight = entries.reduce((sum, [, w]) => sum + w, 0);
  let roll = prng.next() * totalWeight;
  for (const [g, w] of entries) {
    roll -= w;
    if (roll <= 0) return g;
  }
  return entries[0][0];
}

interface ResolvedSagaCast {
  protagonist: Character;
  antagonist: Character;
  locationBurg: Burg | undefined;
  protRealm: Realm | undefined;
  antRealm: Realm | undefined;
  genre: SagaGenre;
}

function resolveSagaCast(
  world: WorldState,
  options: StoryPromptOptions,
  prng: PRNG
): ResolvedSagaCast {
  const aliveCharacters = world.characters.filter((c) => c.isAlive !== false && (c.age ?? 18) >= 16);
  const fallbackAlive = world.characters.filter((c) => c.isAlive !== false);
  const pool = aliveCharacters.length > 0 ? aliveCharacters : fallbackAlive.length > 0 ? fallbackAlive : world.characters;

  const protagonist =
    (options.protagonistId &&
      world.characters.find((c) => c.id === options.protagonistId)) ||
    prng.pick(pool);

  if (!protagonist) {
    throw new Error(
      'Cannot generate saga chapter without at least one character in the world.'
    );
  }

  const otherAlive = pool.filter((c) => c.id !== protagonist.id);
  const otherAny = world.characters.filter((c) => c.id !== protagonist.id && (c.age ?? 18) >= 16);
  const antCandidates = otherAlive.length > 0 ? otherAlive : otherAny.length > 0 ? otherAny : world.characters.filter((c) => c.id !== protagonist.id);

  let antagonist =
    options.antagonistId &&
    world.characters.find((c) => c.id === options.antagonistId);

  if (!antagonist) {
    if (options.genre === 'Forbidden Love') {
      const romancePool = antCandidates.filter(
        (c) => (c.age ?? 24) >= 18 && !areCloseKin(protagonist, c)
      );
      antagonist =
        (protagonist.loverId &&
          romancePool.find((c) => c.id === protagonist.loverId)) ||
        (romancePool.length > 0 ? prng.pick(romancePool) : undefined);
    } else if (protagonist.rivalId) {
      antagonist = antCandidates.find((c) => c.id === protagonist.rivalId);
    }
    if (!antagonist) {
      antagonist = prng.pick(antCandidates) || protagonist;
    }
  }

  const locationBurg =
    (options.burgId && world.burgs.find((b) => b.id === options.burgId)) ||
    world.burgs.find((b) => b.id === protagonist.homeBurgId) ||
    world.burgs.find((b) => b.id === protagonist.countyId) ||
    world.burgs.find((b) => b.stateId === protagonist.realmId) ||
    world.burgs[0];

  const protRealm =
    world.realms.find((r) => r.id === protagonist.realmId) || world.realms[0];
  const antRealm =
    world.realms.find((r) => r.id === antagonist.realmId) || protRealm;

  const genre: SagaGenre =
    options.genre || pickTraitDrivenGenre(protagonist, antagonist, prng);

  return {
    protagonist,
    antagonist,
    locationBurg,
    protRealm,
    antRealm,
    genre,
  };
}

function addSecretIfNew(char: Character, secret: string): void {
  const existing = char.knownSecrets || [];
  if (!existing.includes(secret)) {
    char.knownSecrets = [...existing, secret].slice(-8);
  }
}

function addHookIfNew(
  target: Character,
  holder: Character,
  reason: string
): void {
  const existing = target.hooksOnMe || [];
  if (existing.some((h) => h.holderId === holder.id && h.reason === reason)) {
    return;
  }
  target.hooksOnMe = [
    ...existing,
    {
      targetId: target.id,
      targetName: target.name,
      holderId: holder.id,
      holderName: holder.name,
      type: 'Weak' as const,
      reason,
    },
  ].slice(-10);
}

function shiftStress(char: Character, delta: number): void {
  const next = Math.max(0, Math.round((char.stress || 0) + delta));
  char.stress = next;
  char.stressLevel = next >= 200 ? 3 : next >= 100 ? 2 : next >= 50 ? 1 : 0;
}

export function generateSagaChapter(
  world: WorldState,
  options: StoryPromptOptions,
  prng: PRNG
): { story: SagaStory; loreEntity: LoreEntity; updatedCharacters: Character[] } {
  const {
    protagonist,
    antagonist: safeAntagonist,
    locationBurg,
    protRealm,
    antRealm,
    genre,
  } = resolveSagaCast(world, options, prng);

  const locationName = locationBurg?.name || 'the Borderlands';
  const locationId = locationBurg?.id || 'borderlands';
  const localTavern = locationBurg?.taverns?.[0]?.name || `the high inn of ${locationName}`;
  const localTradeGood = locationBurg?.tradeGood || 'silver and grain';

  const protRealmName = protRealm?.name || 'the Frontier Marches';
  const protRealmId = protRealm?.id || 'realm_borderlands';
  const protRealmReligion = protRealm?.religion || 'the Old Faith';
  const antRealmName = antRealm?.name || protRealmName;

  const cultureFamily = resolveLinguisticFamily(protRealm?.culture);
  const flavor = CULTURAL_FLAVORS[cultureFamily] || CULTURAL_FLAVORS.valorian;
  const { season, weatherOpening } = getSeasonAtmosphere(world.month, prng);

  const year = world.currentYear;
  const storyId = nextDeterministicId(world, 'saga');

  const protHouseLabel = safeHouseLabel(protagonist, protRealmName);
  const antHouseLabel = safeHouseLabel(safeAntagonist, antRealmName);
  const protFullLineage = formatCharacterWithHouseSafe(
    protagonist.name,
    protagonist.houseName,
    locationName
  );
  const antFullLineage = formatCharacterWithHouseSafe(
    safeAntagonist.name,
    safeAntagonist.houseName,
    locationName
  );

  const protMotto = safeHouseMotto(protagonist);
  const protFlaw = safeLowerPhrase(protagonist.tragicFlaw, 'unyielding pride');
  const antAmbition = safeAmbitionPhrase(safeAntagonist.ambition);
  const antFlaw = safeLowerPhrase(safeAntagonist.tragicFlaw, 'corrosive ruthlessness');
  const protSecret = safeLowerPhrase(
    protagonist.darkSecret,
    'secret succession bargains in the chancery'
  );
  const antSecret = safeLowerPhrase(
    safeAntagonist.darkSecret,
    'clandestine oaths sealed in foreign gold'
  );

  const variant = prng.range(0, 3);
  const sameHouse = protHouseLabel.toLowerCase() === antHouseLabel.toLowerCase();

  let title = '';
  let premise = '';
  let fullProse = '';
  let dialogueSnippet = '';
  let consequences = '';

  if (genre === 'Betrayal') {
    if (variant === 0) {
      title = `The Poisoned Chalice of ${locationName}`;
      premise = sameHouse
        ? `${protagonist.name} unveiled a deadly conspiracy within ${protHouseLabel}'s own privy council, shattering the dynasty from within.`
        : `${protagonist.name} unveiled a deadly conspiracy within the privy council, orchestrated under the banner of ${antHouseLabel}.`;
      dialogueSnippet = `"${protMotto}," spat ${protagonist.name}, shattering the silver goblet upon the stones. "You swore upon ${flavor.oathSubject}, yet you served nightshade with ${flavor.drink}."`;
      fullProse = `
${weatherOpening} at ${locationName}. Within the ${flavor.hall}, banners of silk and iron swayed in the drafts as the nobility of ${protRealmName} gathered to mark the turning of ${season}.

Yet behind minstrel songs and clinking cups, tension hung thick as hearth-smoke. For months, rumors had swirled around ${safeAntagonist.name}, whose courtly smiles masked ${antAmbition}. Driven by a fatal bent toward ${antFlaw}, the conspirator had secretly bought mercenaries along the borders of ${antRealmName}.

When the cupbearer approached the dais, ${protagonist.name} caught the faint, bitter-almond scent rising from the ${flavor.drink}. Without hesitation, the ruler dashed the vessel across the dais, where the liquid hissed against cold stone.

${dialogueSnippet}

Steel rang as household guards sealed the doors. Though ${safeAntagonist.name} slipped through a hidden postern into the dark, ${sameHouse ? `${protHouseLabel} fractured into rival chambers locked in wary surveillance.` : `the covenant between ${protHouseLabel} and ${antHouseLabel} lay shattered beyond repair.`}
      `.trim();
      consequences = `${protHouseLabel} issued an imperial writ of treason against ${safeAntagonist.name}. Garrisons across ${locationName} were placed on war footing.`;
    } else if (variant === 1) {
      title = `The Night of the Open Postern`;
      premise = `Trusted watchmen betrayed the inner gate of ${locationName} to ${safeAntagonist.name}, forcing ${protagonist.name} to fight out of a burning keep.`;
      dialogueSnippet = `"Keep your blood-silver," roared ${protagonist.name}, leveling a ${flavor.weapon} across the smoke-filled stair. "Even betrayed in my own house, ${protHouseLabel} does not kneel!"`;
      fullProse = `
${weatherOpening} over ${locationName} when the watch-bell failed to ring the third hour. Down in the ${flavor.courtyard}, hooded riders filed silently through a sally port left unbarred by bribed sergeants.

At their head rode ${safeAntagonist.name}, guided by ${antAmbition} and whispering that ${protSecret} had forfeited the loyalty of the realm. Before the alarm horns sounded, torches kissed the timber stables and alarm cries tore the night.

Cornered in the upper gallery with only a handful of loyal retainers, ${protagonist.name} met the turncoat beneath blazing rafters.

${dialogueSnippet}

Cutting a path through the traitor's vanguard, ${protagonist.name} reached the citadel keep and dropped the inner portcullis, trapping half the conspirators in the killing ground below and turning a planned coup into a bitter vendetta.
      `.trim();
      consequences = `Three captains of the guard were hanged from the ramparts of ${locationName}, and ${safeAntagonist.name} was branded an oathbreaker across ${protRealmName}.`;
    } else if (variant === 2) {
      title = `The Broken Signet of ${locationName}`;
      premise = `${safeAntagonist.name} forged a royal decree with stolen wax, nearly handing ${locationName}'s treasury and garrisons to conspirators.`;
      dialogueSnippet = `"A seal copied in shadow binds neither sword nor guild," declared ${protagonist.name}, tossing the counterfeit writ onto the braziers. "Count how many traitors sweat before the ink blackens."`;
      fullProse = `
${weatherOpening} inside the chancery vaults of ${locationName}. Clerks arrived at dawn to find three chests of ${localTradeGood} tariffs unsealed and a fresh parchment directing the citadel garrison to surrender its keys to ${safeAntagonist.name}.

The wax bore every notch of the crown's lion, yet the ink still smelled of oak-gall and lamp soot. Summoning the privy wardens to the ${flavor.hall}, ${protagonist.name} confronted the forged mandate in stony silence before exposing the missing seal-cutter.

${dialogueSnippet}

Two bribed scribes broke under questioning before noon, naming couriers hired out of ${antRealmName}. ${sameHouse ? `${protHouseLabel} sealed its inner archives against its own cadet kin.` : `Every embassy carrying the colors of ${antHouseLabel} was placed under armed watch.`}
      `.trim();
      consequences = `Chancery signets across ${protRealmName} were recast, and ${safeAntagonist.name}'s network lost its hold upon the capital exchequer.`;
    } else {
      title = `The Ledger of Red Wax`;
      premise = `An intercepted tally-book revealed ${safeAntagonist.name}'s secret payments to garrison captains guarding the road into ${locationName}.`;
      dialogueSnippet = `"Every coin you skimmed from the salt-tolls left a crimson thumbprint," murmured ${protagonist.name}, tapping the stolen ledger beside ${flavor.drink}. "Say who signed the bottom line."`;
      fullProse = `
During the rains of ${season} in ${locationName}, a drowned courier washed up beneath the quay carrying an oilskin pouch sewn with brass wire. Inside lay a ciphered debt-ledger linking ${safeAntagonist.name} to four turncoat sergeants inside the inner ward.

Rather than ringing alarm bells, ${protagonist.name} invited the suspect captains to an evening supper beside ${localTavern}. Once the shutters dropped, household halberdiers stepped from behind the wine casks with the damp ledger unfolded upon the oak board.

${dialogueSnippet}

Two men knelt instantly; a third died reaching for his dagger. By sunrise, the conspirators' coffers were frozen and loyal levies manned every watchtower overlooking the river approach.
      `.trim();
      consequences = `Four frontier officers stood court-martial in ${locationName}, and ${sameHouse ? `${protHouseLabel} quietly purged its own treasury stewards.` : `relations between ${protHouseLabel} and ${antHouseLabel} cooled to cold hostility.`}`;
    }
  } else if (genre === 'Succession Crisis') {
    if (variant === 0) {
      title = `The War of the Two Crowns`;
      premise = `Upon the disputed passing of the elder sovereign, ${protagonist.name} and ${safeAntagonist.name} both claimed rightful succession to ${protRealmName}.`;
      dialogueSnippet = `"A crown is not an heirloom to be passed like a silver spoon," declared ${protagonist.name}, unsheathing an ancestral ${flavor.weapon}. "It belongs to the sovereign whose iron will upholds the realm."`;
      fullProse = `
The bells of ${locationName} tolled three hundred times, announcing the passing of the elder monarch. Yet before the funeral embers cooled, ${protRealmName} split along ancient fault lines.

${protagonist.name}, bearing the royal signet, claimed the throne by law and covenant. But ${safeAntagonist.name}, backed by restless marcher lords, denounced the chancery testament as forged ink. Driven by ${antAmbition}, the rival raised a host outside the city walls.

In taverns like ${localTavern} and high galleries alike, factions traded whispers of ${protSecret}. Before the sanctuary of ${protRealmReligion}, both claimants met ringed by drawn steel and pale clerics.

${dialogueSnippet}

No mediator could bridge the chasm. By nightfall, couriers galloped across every province bearing calls to arms, plunging ${protRealmName} into civil war.
      `.trim();
      consequences = `The lords of ${protRealmName} divided into warring camps, draining royal coffers to raise rival hosts.`;
    } else if (variant === 1) {
      title = `The Torn Testament of ${locationName}`;
      premise = `A contested deathbed charter set ${protagonist.name} against ${safeAntagonist.name} for mastery over ${protHouseLabel} and the crown.`;
      dialogueSnippet = `"Read the wax again, Chancellor," snapped ${safeAntagonist.name}, tossing the parchment onto the council table. "A seal pressed by a dying hand binds no living sword."`;
      fullProse = `
In the hush following the royal funeral at ${locationName}, the Privy Council convened inside the ${flavor.hall}. Two rival parchments lay upon the table—one naming ${protagonist.name} regent and heir, the other bearing the counter-signature of ${safeAntagonist.name}.

Outside in the ${flavor.courtyard}, rival bannermen watched each other over naked steel while merchants halted caravans of ${localTradeGood} at the gates. Guided by ${antAmbition}, ${safeAntagonist.name} refused to yield an inch.

${dialogueSnippet}

When ${protagonist.name} ordered the marshal to arrest the challenger, half the council rose in defiance. Within the hour, ${locationName} became an armed camp divided street by street.
      `.trim();
      consequences = `A provisional regency collapsed within days, sparking sieges across the border counties of ${protRealmName}.`;
    } else if (variant === 2) {
      title = `The Empty Dais of ${season}`;
      premise = `When the royal conclave deadlocked for seven nights, ${protagonist.name} and ${safeAntagonist.name} raced to secure the coronation regalia of ${protRealmName}.`;
      dialogueSnippet = `"Wait for consensus and we shall elect a graveyard," warned ${protagonist.name}, locking the abbey doors behind the royal guard. "The realm needs a living hand upon the scepter tonight."`;
      fullProse = `
Seven days of acrimony left the great hall of ${locationName} littered with snapped quills and cold tallow. Without a clear male-line heir, electors from across ${protRealmName} traded favors in every cloister and alehouse around ${localTavern}.

Then word leaked that ${safeAntagonist.name} had hired river-barges to slip the ancestral crown downstream before dawn. ${protagonist.name} moved first, seizing the sacristy keys by torchlight as chanting clerks barred the nave.

${dialogueSnippet}

Morning broke over two rival proclamations nailed to opposite pillars of the market square—one stamped with royal red, the other bearing the defiant seal of ${antHouseLabel}.
      `.trim();
      consequences = `The split conclave left ${protRealmName} ruled by rival chanceries until armed arbitration settled the eastern shires.`;
    } else {
      title = `The Oath of the Broken Signet`;
      premise = `A vanished royal ring and a disputed regency warrant pitted ${protagonist.name} against ${safeAntagonist.name} before the stunned peers of ${locationName}.`;
      dialogueSnippet = `"Whoever melted the old signet thought silence would crown them," challenged ${safeAntagonist.name}, pointing toward the velvet cushion. "Yet steel remembers what fire erases."`;
      fullProse = `
${weatherOpening} when the herald lifted the velvet cloth before the throne of ${locationName}—only to reveal an empty gold bezel where the sovereign seal belonged. Murmurs swept the assembled barons like wind through dry reeds.

Suspicion fell swift as an axe between ${protagonist.name} and ${safeAntagonist.name}, each accusing the other of burying the ring beside the old monarch to void inconvenient debts and treaties.

${dialogueSnippet}

No steward could produce the royal locksmith, and by vespers rival retainers had barricaded the treasury wing behind overturned wagons of ${localTradeGood}.
      `.trim();
      consequences = `Every decree signed during the interregnum fell under judicial review, keeping the courts of ${protRealmName} locked in dispute for years.`;
    }
  } else if (genre === 'Forbidden Love') {
    if (variant === 0) {
      title = `The Secret of the Willow Bower`;
      premise = `A clandestine romance between ${protagonist.name} and ${safeAntagonist.name}, defying the blood feuds dividing their dynasties.`;
      dialogueSnippet = `"Let the councils rage and the war-horns blow," whispered ${protagonist.name} into the dark. "Between your hand and mine, there are neither frontiers nor crowns."`;
      fullProse = `
Beyond the outer barbicans of ${locationName}, where the river bent through weeping willows, stood a ruined water-mill forgotten by all save wandering hermits. Here, beneath moonless skies, ${protagonist.name} risked crown and name to meet ${safeAntagonist.name}.

Their houses had bled one another across generations of border raids. Priests of ${protRealmReligion} preached that fraternization was a stain upon bloodline and honor. Yet away from heralds and spies, all titles fell away in candlelit quiet.

${dialogueSnippet}

Peace in court, however, rarely endures. A falconer loyal to the Chancellor spotted fresh hoofprints along the river path and recovered a signet ribbon bearing the colors of ${antHouseLabel}, setting an inquiry in motion that threatened both lovers with ruin.
      `.trim();
      consequences = `Both courts tightened surveillance, while the lovers maintained coded letters and secret protection oaths through trusted couriers.`;
    } else if (variant === 1) {
      title = `Lanterns Above ${locationName}`;
      premise = `Masked nocturnal trysts between ${protagonist.name} and ${safeAntagonist.name} in ${localTavern} threatened to ignite a courtly scandal.`;
      dialogueSnippet = `"If the watch breaks that door before dawn, we hang or wed," murmured ${safeAntagonist.name}, pouring two cups of ${flavor.drink}. "Tonight, I care for neither."`;
      fullProse = `
${weatherOpening}, yet behind the shuttered upper gallery of ${localTavern} in ${locationName}, two cloaked figures lingered beside a dying brazier. None of the carters drinking below guessed that ${protagonist.name} and ${safeAntagonist.name}—sworn rivals in public council—shared velvet cushions and whispered vows above.

Each carried the weight of ${protHouseLabel} and ${antHouseLabel} upon their shoulders. By day they traded icy barbs over taxes on ${localTradeGood}; by night they shed their heraldry behind bolted oak doors.

${dialogueSnippet}

Before first light, a scullery maid recognized ${protagonist.name}'s ring upon the stair landing, planting a dangerous rumor that soon reached the ears of the spymaster.
      `.trim();
      consequences = `Hush-money quieted the tavern staff for a season, yet whispered ballads of the masked lovers began circulating across ${protRealmName}.`;
    } else if (variant === 2) {
      title = `Vows in the Cedar Cloister`;
      premise = `Unsigned verses hidden inside choir books drew ${protagonist.name} and ${safeAntagonist.name} into forbidden correspondence beneath the eyes of the temple.`;
      dialogueSnippet = `"They may tax our roads and ban our seals," whispered ${protagonist.name}, folding the inked ribbon between psalms. "They cannot search every hymn."`;
      fullProse = `
Every vesper bell at ${locationName} called courtiers into the shadowed arches of ${protRealmReligion}, where incense hid glancing eyes better than any tapestry. Over three turns of ${season}, ${protagonist.name} and ${safeAntagonist.name} exchanged folded verses tucked inside borrowed missals.

The scandal broke not by sword but by candlelight: a young acolyte stumbled across a crimson wax impression tucked behind an altar candle and brought it straight to the senior prelate.

${dialogueSnippet}

By morning both noble households swore the letters were forged by envious rivals—yet neither side dared let the choir books remain unguarded again.
      `.trim();
      consequences = `The abbey library was placed under lock and key, while rumors of the cedar-cloister letters lingered in every parlor of ${protRealmName}.`;
    } else {
      title = `The Ferryman's Oath of ${locationName}`;
      premise = `A midnight skiff crossing carried ${protagonist.name} to meet ${safeAntagonist.name} upon neutral riverbank stones—until a river patrol lit the mist.`;
      dialogueSnippet = `"Row silent or drop the oars," urged ${safeAntagonist.name}, wrapping a cloak around ${protagonist.name}'s shoulders as beacons flared upstream. "If they take us together, every treaty dies tonight."`;
      fullProse = `
Mist clung to the ford outside ${locationName} as a flat-bottomed skiff slid between reed beds without lantern or bell. Paid in unmarked ${localTradeGood} silver, the old ferryman ferried ${protagonist.name} across the boundary marker to meet ${safeAntagonist.name} upon neutral stones.

Half an hour of quiet vows shattered when customs wardens rounded the bend hunting smugglers, sweeping torches across the dark current. Only a swift leap behind fallen willows spared both names from immediate disgrace.

${dialogueSnippet}

The boatman held his tongue when hauled before the bailiff, yet the abandoned scarf recovered from the reeds kept tongues wagging through winter.
      `.trim();
      consequences = `River patrols doubled along the boundary of ${locationName}, driving the lovers' correspondence into deeper ciphers.`;
    }
  } else if (genre === 'Religious Inquisitor') {
    if (variant === 0) {
      title = `The Anathema of ${locationName}`;
      premise = `An austere zealot initiated a terrifying inquisition into heresy, threatening the crown with excommunication.`;
      dialogueSnippet = `"Your earthly scepter is kindling before the eternal fire," proclaimed ${safeAntagonist.name}, raising the sacred writ. "Repent, or your name shall be struck from the living annals."`;
      fullProse = `
The sky above ${locationName} hung like tarnished lead as prelates of ${protRealmReligion} processed through the cobbled squares chanting dirges of judgment. At their head marched ${safeAntagonist.name}, an unbending inquisitor whose austerity struck fear into manor and tavern alike.

Word had reached the High Temple that ${protagonist.name} sheltered unorthodox scholars and tolerated whispers of ${protSecret}. Convening a tribunal upon the temple steps, the prelate demanded royal penance before the assembled burghers.

When ${protagonist.name} rode alone into the square and refused to kneel before the iron altar, the crowd held its breath.

${dialogueSnippet}

Instead of yielding, ${protagonist.name} unrolled royal charters exempting the guilds of ${locationName} from clerical tithes, fracturing the priesthood's authority and sparking an ideological schism across ${protRealmName}.
      `.trim();
      consequences = `The High Prelate declared a conditional interdict upon ${locationName}, while reformist nobles rallied behind ${protagonist.name}.`;
    } else if (variant === 1) {
      title = `The Trial of Cinders`;
      premise = `${safeAntagonist.name} accused ${protagonist.name}'s household of forbidden sorcery and heresy during a tense winter tribunal.`;
      dialogueSnippet = `"Faith is forged in light, not in pyres," answered ${protagonist.name} before the iron brazier. "Burn my books if you dare, inquisitor—you cannot burn the memory of this city."`;
      fullProse = `
${weatherOpening}, yet the square outside the cathedral of ${locationName} glowed hot with iron braziers. Accusations of forbidden lore and ${protSecret} had brought ${safeAntagonist.name} to the gates with armed temple wardens.

Bound treatises lay piled beside the steps while citizens watched from shuttered windows. Summoned to answer before ${protRealmReligion}, ${protagonist.name} stepped forward carrying only a signet ring and a calm gaze.

${dialogueSnippet}

Moved by the ruler's composure—and fearing riots among the guilds—the city elders refused to surrender the keys of the citadel, forcing the inquisitor into a bitter stalemate.
      `.trim();
      consequences = `Clerical agents were barred from arresting burghers without a crown writ, deepening the rift between throne and temple.`;
    } else if (variant === 2) {
      title = `The Silenced Belfry of ${locationName}`;
      premise = `An interdict hushed every church bell across ${locationName} when ${protagonist.name} defied ${safeAntagonist.name}'s tithe edict.`;
      dialogueSnippet = `"Ring the bells for commerce and bread if you will not ring them for prayer," ordered ${protagonist.name}, glaring across the empty nave. "A hungry town fears empty granaries more than stern sermons."`;
      fullProse = `
For nineteen days not a single bell chimed above ${locationName}. Acting under ${protRealmReligion}'s sternest canon, ${safeAntagonist.name} locked the baptisteries and draped black wool across the altar after ${protagonist.name} redirected monastery grain carts to starving wards.

Anxious townsfolk gathered outside ${localTavern} debating whether penance or defiance would lift the curse before ${season} ended.

${dialogueSnippet}

When secular watchmen hoisted the city banner up the cathedral belfry, half the minor clergy quietly reopened the side chapels, leaving ${safeAntagonist.name} isolated behind sealed chapter doors.
      `.trim();
      consequences = `Parish priests divided openly between royal loyalty and the austere faction of ${safeAntagonist.name}.`;
    } else {
      title = `The Index of Stained Parchment`;
      premise = `${safeAntagonist.name} seized a guild press in ${locationName}, sparking a fierce ideological standoff with ${protagonist.name}.`;
      dialogueSnippet = `"Every inked heresy begins as a tax complaint," warned ${safeAntagonist.name}, tossing bound folios onto the stones. "Allow them to question the doctrine today, and tomorrow they question the throne."`;
      fullProse = `
Under flickering tallow lanterns in the lower wards of ${locationName}, temple bailiffs burst through a bookbinder's cellar hunting broadsheets mocking the tithes of ${protRealmReligion}. When the terrified printer fled to ${protagonist.name}'s bailiff for sanctuary, an obscure guild dispute exploded into a crisis of state.

${safeAntagonist.name} demanded immediate extradition to the consistory court, citing ${antSecret} and veiled rumors of treason.

${dialogueSnippet}

Refusing to hand over a sworn freeman of the city, ${protagonist.name} impounded the seized pamphlets under crown lock—yet rumors of what lay inside their margins spread twice as fast across ${protRealmName}.
      `.trim();
      consequences = `Crown censors and temple visitors instituted competing seals over every scriptorium and trade guild in ${locationName}.`;
    }
  } else if (genre === "Bastard's Revenge") {
    if (variant === 0) {
      title = `The Blood of the Disinherited`;
      premise = `A repudiated bastard returned from exile with hardened sellswords to reclaim the ancestral seat of ${protHouseLabel}.`;
      dialogueSnippet = `"You gave me neither title nor land," said ${safeAntagonist.name}, gazing up at the high ramparts, "so I have returned to take them by the red law of the ${flavor.weapon}."`;
      fullProse = `
For ten years, the name of ${safeAntagonist.name} had been spoken only in border taverns and mercenary camps. Cast out in youth by dynastic intrigue, the exile survived foreign wars to forge a feared company known as the Iron Vanguard.

Now, at the approaches to ${locationName}, their tattered banners snapped in the ${season.toLowerCase()} wind. From the battlements, ${protagonist.name} watched the siege trenches creep closer, haunted by the memory of old family sins.

When heralds sounded a parley before the gatehouse, kin met kin across iron bars.

${dialogueSnippet}

After weeks of nocturnal sorties and shattered towers, a bloodied truce granted the claimant a border barony—rewriting the inheritance of ${protHouseLabel} forever.
      `.trim();
      consequences = `${safeAntagonist.name} was formally legitimized by decree of the High Council, carving a permanent lordship out of the frontier marches.`;
    } else if (variant === 1) {
      title = `The Uninvited Heir`;
      premise = `At a high feast in ${locationName}, ${safeAntagonist.name} crashed the hall to expose a hidden birthright and challenge ${protagonist.name}.`;
      dialogueSnippet = `"Look upon the ring your father swore was lost!" cried ${safeAntagonist.name}, slamming it beside the trenchers. "The blood in my veins is older than your parchment!"`;
      fullProse = `
Lanterns burned bright inside the ${flavor.hall} of ${locationName} as ${protagonist.name} toasted the prosperity of ${protHouseLabel}. Then the heavy oak doors boomed inward, and ${safeAntagonist.name} strode down the center aisle cloaked in travel dust and mail.

Long dismissed as a nameless rumor from ${localTavern}, the claimant carried notarized letters and a tarnished crest matching the bloodline of ${protRealmName}.

${dialogueSnippet}

Before retainers could draw steel, elder vassals murmured in recognition. Though expelled from the hall at spearpoint, the bastard's claim split the loyalty of the barons overnight.
      `.trim();
      consequences = `Whispered doubts over legitimate succession forced ${protagonist.name} to double garrison pay across ${locationName}.`;
    } else if (variant === 2) {
      title = `Ashes of the Bend Sinister`;
      premise = `Denied a seat beneath the banner of ${protHouseLabel}, ${safeAntagonist.name} bought a border keep and turned tax caravans against ${protagonist.name}.`;
      dialogueSnippet = `"Every toll wagon carries a share of what my mother's dowry paid for," scoffed ${safeAntagonist.name}, buckling on blackened plate. "Call it outlawry if you like—I call it back-rent."`;
      fullProse = `
Most cast-off kin quietly took monastic vows or vanished into southern seaports. ${safeAntagonist.name} chose instead to lease a crumbling watchtower overlooking the ${localTradeGood} road outside ${locationName}.

Within two seasons, discontented younger sons and unpaid men-at-arms flocked beneath a slashed-sable banner mocking the arms of ${protHouseLabel}. Outraged, ${protagonist.name} dispatched writs demanding submission.

${dialogueSnippet}

When the royal sheriff turned back with three bruised halberdiers and a single torn summons, the frontier realized an unrecognized claimant had become a territorial force.
      `.trim();
      consequences = `Merchants rerouted caravans through mountain passes while ${protHouseLabel} braced for a lingering border war.`;
    } else {
      title = `The Midwife's Confession`;
      premise = `A deathbed testimony recorded before the magistrates of ${locationName} placed ${safeAntagonist.name}'s claim squarely above ${protagonist.name}'s.`;
      dialogueSnippet = `"Burn the ledger if it eases your sleep," whispered ${safeAntagonist.name} from the gallery rail. "Half the elders in this chamber already heard the witness swear her oath."`;
      fullProse = `
The scandal did not march in behind siege engines—it arrived sealed in hemp twine at the door of ${locationName}'s municipal clerk. An aging midwife, fearing final judgment under ${protRealmReligion}, dictated a sworn account of switched cradles during a stormy night two decades past.

Summoned before startled aldermen, ${protagonist.name} dismissed the parchment as extortion bought with ${antRealmName} coin. Yet ${safeAntagonist.name} stood quietly beneath the torches, letting every anxious glance do the work of a lance.

${dialogueSnippet}

No sword left its scabbard inside the council chamber, but by morning half the vassals had stopped signing their dispatches with the customary homage clause.
      `.trim();
      consequences = `A formal lineage inquest convened in ${locationName}, casting a long shadow over every marriage contract linked to ${protHouseLabel}.`;
    }
  } else if (genre === 'Heroic Defense') {
    if (variant === 0) {
      title = `The Shield of ${locationName}`;
      premise = `Surrounded by overwhelming forces from ${antRealmName}, ${protagonist.name} rallied exhausted defenders in an unforgettable last stand.`;
      dialogueSnippet = `"Stand fast upon these stones!" cried ${protagonist.name}, raising the torn standard. "Though walls may crumble into dust, the honor of ${protRealmName} shall not yield!"`;
      fullProse = `
For forty days, siege smoke had darkened the sun above ${locationName}. The engines of ${safeAntagonist.name} had battered the outer curtain into splintered timber and shattered masonry. Granaries stood empty, and cistern water was measured by the cup.

In the ${flavor.courtyard}, captains urged surrender to spare the town from sack. Yet ${protagonist.name}, armor scarred from a dozen assaults, climbed onto the broken parapet in full view of the besiegers.

${dialogueSnippet}

Frayed bowstrings were knotted anew; smiths hammered plowshares into pikes. When the grand assault surged at dawn, defenders held the breach shoulder to shoulder until relief horsemen crested the eastern ridge.
      `.trim();
      consequences = `${locationName} earned the title 'The Unvanquished Citadel', and ${protagonist.name}'s renown echoed through every court.`;
    } else if (variant === 1) {
      title = `The Redoubt of the Last Banner`;
      premise = `Outnumbered three to one at the river approach to ${locationName}, ${protagonist.name} broke the vanguard of ${safeAntagonist.name}.`;
      dialogueSnippet = `"Let them count our numbers when they count their dead," called ${protagonist.name}, planting the banner beside the bridgehead. "Hold the timber until dusk!"`;
      fullProse = `
${weatherOpening} as the vanguard of ${antRealmName} massed across the ford outside ${locationName}. ${safeAntagonist.name} expected an easy crossing against a bruised provincial levy.

Instead, ${protagonist.name} had felled ancient oaks to choke the approaches and stationed crossbowmen along the stone abutments. When heavy horse plunged into the mire, bolts tore through their ranks at point-blank range.

${dialogueSnippet}

Three times the attackers surged across the planks, and three times ${protagonist.name} led the counter-stroke with a notched ${flavor.weapon}, forcing ${safeAntagonist.name} to sound retreat before nightfall.
      `.trim();
      consequences = `The shattered crossing halted ${antRealmName}'s campaign for the season and secured the trade road of ${locationName}.`;
    } else if (variant === 2) {
      title = `The Night Sally of ${locationName}`;
      premise = `When starvation threatened to break the garrison, ${protagonist.name} led a daring midnight raid that burned ${safeAntagonist.name}'s siege battery.`;
      dialogueSnippet = `"Take pitch, take steel, and leave your fears behind the sally-port," breathed ${protagonist.name} to the volunteers. "One good spark tonight buys us another harvest."`;
      fullProse = `
Rations inside ${locationName} stood at half a loaf of bran-bread per spearman while ${safeAntagonist.name}'s trebuchets hammered relentlessly through the mist. Surrender seemed merely a matter of calendar pages.

Under cover of moonless sleet, ${protagonist.name} muffled every horseshoe in sacking cloth and slipped forty picked riders through the postern gate. Pitch jars shattered across timber mantlets before the camp sentries even raised a shout.

${dialogueSnippet}

Flames turned the ditch into a trench of crimson water as the garrison thundered back inside the gate—dragging two captured enemy pennants and leaving the siege train in smoking ribs.
      `.trim();
      consequences = `Demoralized by the midnight inferno, ${antRealmName}'s camp broke formation and retreated beyond the border hills within a week.`;
    } else {
      title = `The Chain Across the Causeway`;
      premise = `Behind wagons packed with wool bales and barrels of ${localTradeGood}, ${protagonist.name} turned the narrow streets of ${locationName} into an unbreakable bastion.`;
      dialogueSnippet = `"If they want this market square, let them buy every paving stone with iron," barked ${protagonist.name}, lashing the barricade chain tight. "Not one banner passes this arch!"`;
      fullProse = `
With the outer gate shattered, panic might have handed ${locationName} over before sunset. Instead, ${protagonist.name} marshaled coopers, farriers, and town watchmen alike to haul loaded carts across the high lane leading to the citadel.

From upper shutters, defenders rained roofing slate and boiling lime down upon ${safeAntagonist.name}'s stalled pikemen while spear-walls held the narrow archway three ranks deep.

${dialogueSnippet}

Exhausted and unable to bring cavalry through the choked alleys, ${safeAntagonist.name} ordered trumpets sounded for withdrawal—leaving the tattered barricade untouched in the lantern-lit dusk.
      `.trim();
      consequences = `The heroic burgher stand won ${locationName} a permanent charter of tax relief and enshrined ${protagonist.name} in tavern balladry.`;
    }
  } else if (genre === 'Blackmail & Intrigue') {
    if (variant === 0) {
      title = `The Whispers of the Silk Chamber`;
      premise = `A stolen cipher detailing ${protSecret} was wielded by ${safeAntagonist.name} to extort the crown's richest privileges.`;
      dialogueSnippet = `"Power does not dwell in crowns of gold," murmured ${safeAntagonist.name}, holding the wax-sealed letter above a candle. "It dwells in the secrets rulers would burn kingdoms to hide."`;
      fullProse = `
In the shadowy alcoves of ${locationName}, real authority was measured not in lances, but in stolen ink. ${safeAntagonist.name}, whose informants reached from ${localTavern} to the royal sculleries, had uncovered damning proof of ${protSecret}.

Summoned to a candlelit study after midnight, ${protagonist.name} was confronted with letters bearing unmistakable seals. To defy the blackmailer risked public ruin; to pay meant surrendering customs monopolies on ${localTradeGood}.

${dialogueSnippet}

Across the table unfolded a quiet duel of nerves. Feigning compliance, ${protagonist.name} signed a provisional trade warrant while dispatching trusted blades to burn the extortioner's cipher-den before dawn.
      `.trim();
      consequences = `A shadow war erupted between rival agents in ${locationName}, ending with two clerks missing and sealed chests dumped in the river.`;
    } else {
      title = `The Ledger of Ash`;
      premise = `${protagonist.name} uncovered forged debt-ledgers and quiet bribes linking ${safeAntagonist.name} to foreign spies.`;
      dialogueSnippet = `"Every coin leaves a scar on parchment," said ${protagonist.name} coldly, tapping the cipher book. "Tell me whose gold bought your silence—or spend the winter in chains."`;
      fullProse = `
For months, treasury revenues from ${localTradeGood} in ${locationName} had thinned without explanation. Behind closed doors, ${protagonist.name} ordered loyal auditors to trace every tallies-mark back to the docks.

The trail led straight to ${safeAntagonist.name}'s private counting-house, where coded dispatches revealed ${antSecret} alongside bribes paid to silence port wardens.

${dialogueSnippet}

Rather than strike openly and scatter the network, ${protagonist.name} trapped the conspirator in a silent web of counter-leverage—turning extortion into an unspoken leash inside the council.
      `.trim();
      consequences = `Port tariffs in ${locationName} were quietly restored, while ${safeAntagonist.name} fell under constant crown surveillance.`;
    }
  } else if (genre === 'Tragedy') {
    if (variant === 0) {
      title = `The Ashes of ${locationName}`;
      premise = `Blinded by ${protFlaw}, ${protagonist.name} won a hollow victory over ${safeAntagonist.name} at unbearable personal cost.`;
      dialogueSnippet = `"We called it justice," whispered ${protagonist.name}, standing alone amidst cooling embers. "Yet look upon the hall—not one living voice remains to cheer our triumph."`;
      fullProse = `
${weatherOpening} across ${locationName}, yet no hearth-fire warmed the silence inside the ${flavor.hall}. What had begun as a proud reckoning between ${protagonist.name} and ${safeAntagonist.name} had spiraled past every counsel of mercy.

Driven by ${protFlaw}, ${protagonist.name} refused three offers of mediated truce—convinced that yielding an inch would stain ${protHouseLabel}. In desperation, ${safeAntagonist.name} set fire to the storehouses of ${localTradeGood} and launched a doomed midnight breakout.

By dawn, the challenger's banners lay trampled in the mud of the ${flavor.courtyard}, yet half the quarter burned, loyal companions lay slain, and the victory tasted of cold ash.

${dialogueSnippet}

Chroniclers recorded the triumph in gilded ink, though none in ${locationName} dared sing of it when ${protagonist.name} was near.
      `.trim();
      consequences = `${locationName} mourned heavy losses of blood and wealth, leaving ${protagonist.name} burdened by lasting grief and unrest.`;
    } else {
      title = `A Crown of Cold Iron`;
      premise = `A fatal misunderstanding between ${protagonist.name} and ${safeAntagonist.name} turned former trust into irreversible ruin.`;
      dialogueSnippet = `"Had you spoken one honest word before steel was drawn," breathed ${protagonist.name} over the fallen banner, "half this realm would still stand unbroken."`;
      fullProse = `
In the quiet years before the storm, ${protagonist.name} and ${safeAntagonist.name} had shared ${flavor.drink} inside ${localTavern} and sworn to keep the peace of ${protRealmName}. Yet courtly whispers of ${antSecret} and ${protagonist.name}'s own ${protFlaw} soured every dispatch passed between them.

When forged dispatches arrived in ${season}, neither sent an envoy to verify the seal. Riders clashed in the fog outside ${locationName} before the truth of the deception reached the field.

${dialogueSnippet}

Though ${protHouseLabel} retained the field, the trust that once bound the marches died in the mud—leaving only cold iron where fellowship had stood.
      `.trim();
      consequences = `Sorrows hung over ${protRealmName} for years, deepening ${protagonist.name}'s distrust of councilors and envoys alike.`;
    }
  } else {
    // Dynastic Feud
    if (variant === 0) {
      title = `The Blood Oath of the Contested Marches`;
      premise = `An ancestral grudge between ${protHouseLabel} and ${antHouseLabel} erupted into open bloodshed over border tithes.`;
      dialogueSnippet = `"You claim this valley by forged ink," roared ${protagonist.name}. "We hold it by the bone and iron of seven hundred winters!"`;
      fullProse = `
Dawn broke over the craggy highlands outside ${locationName} like spilled brass across an anvil. Mounted atop barded warhorses, the retainers of ${protHouseLabel} stood rank upon rank against the host of ${antHouseLabel}.

For generations, both houses had claimed the rich passes feeding ${locationName}'s trade in ${localTradeGood}. Every truce proved fragile, broken by cattle raids and toppled boundary stones. Now ${safeAntagonist.name}, spurred by ${antAmbition}, had crossed the ford at midnight with three hundred spears.

${dialogueSnippet}

The crash of shields and ${flavor.weapon}s echoed down the pass. Though ${protHouseLabel} held the ridge at sundown, the blood spilled into the heather guaranteed the vendetta would outlive them both.
      `.trim();
      consequences = `An eternal blood feud was sworn between ${protHouseLabel} and ${antHouseLabel}, forbidding peace parleys for a generation.`;
    } else {
      title = `The Red Parley of ${locationName}`;
      premise = `A truce banquet hosted by ${protagonist.name} in ${locationName} collapsed into steel and shattered cups when ${safeAntagonist.name} struck over old blood.`;
      dialogueSnippet = `"No salt or bread washes clean what your bloodline did at the ford!" shouted ${safeAntagonist.name}, overturning the oak board as blades cleared leather.`;
      fullProse = `
Under white truce-pennants, envoys of ${protHouseLabel} and ${antHouseLabel} took seats across the ${flavor.hall} of ${locationName}. For one tense hour, ${flavor.drink} flowed while scribes read boundary clauses by candlelight.

Yet old wounds fester beneath polite toast-making. Hearing a slight against fallen kinsmen, ${safeAntagonist.name}—long ruled by ${antFlaw}—hurled a flagon across the hearth.

${dialogueSnippet}

Tables overturned, torches scattered across rushes, and household knights fought from pillar to pillar before the watch separated the bleeding factions into the night.
      `.trim();
      consequences = `Hospitality law was declared broken in ${locationName}, sparking seasonal raids across every shared border march.`;
    }
  }

  // Weave user customPremise naturally into chronicle framing when present
  if (options.customPremise && options.customPremise.trim().length > 0) {
    const cleanPremise = options.customPremise.trim().replace(/\.+$/, '');
    premise = `${cleanPremise}. ${premise}`;
    fullProse = `Chroniclers note at the outset of Year ${year} that ${cleanPremise.charAt(0).toLowerCase() + cleanPremise.slice(1)}.\n\n${fullProse}`;
  }

  // Weave subtle cultural texture, omen, and closing resonance for richer literary cadence
  const culturalAsides = [
    `Beneath ${flavor.lamp}, the ${flavor.music} stopped short the moment rumors reached the gallery.`,
    `Old retainers later swore they had seen ${flavor.omen} three nights before the seal broke.`,
    `As elders of ${protRealmName} still say when ${season.toLowerCase()} winds turn: "${flavor.proverb}."`,
  ];
  fullProse = `${fullProse}\n\n${culturalAsides[prng.range(0, culturalAsides.length - 1)]}`;

  title = sanitizeChronicleText(title);
  premise = sanitizeChronicleText(premise);
  fullProse = sanitizeChronicleText(fullProse);
  dialogueSnippet = sanitizeChronicleText(dialogueSnippet);
  consequences = sanitizeChronicleText(consequences);

  // Update character relationships, secrets, hooks, and stress immutably
  const updatedCharacters = world.characters.map((c) => {
    if (c.id === protagonist.id || c.id === safeAntagonist.id) {
      return {
        ...c,
        opinions: { ...(c.opinions || {}) },
        knownSecrets: [...(c.knownSecrets || [])],
        hooksOnMe: [...(c.hooksOnMe || [])],
      };
    }
    return c;
  });
  const pChar = updatedCharacters.find((c) => c.id === protagonist.id);
  const aChar = updatedCharacters.find((c) => c.id === safeAntagonist.id);

  if (pChar && aChar && pChar.id !== aChar.id) {
    if (genre === 'Forbidden Love') {
      pChar.opinions[aChar.id] = Math.min(100, (pChar.opinions[aChar.id] || 0) + 45);
      aChar.opinions[pChar.id] = Math.min(100, (aChar.opinions[pChar.id] || 0) + 45);
      pChar.loverId = aChar.id;
      aChar.loverId = pChar.id;
      shiftStress(pChar, -15);
      shiftStress(aChar, -15);
      addSecretIfNew(pChar, `Clandestine romance with ${aChar.name} near ${locationName}`);
      addSecretIfNew(aChar, `Clandestine romance with ${pChar.name} near ${locationName}`);
    } else if (genre === 'Blackmail & Intrigue') {
      pChar.opinions[aChar.id] = Math.max(-100, (pChar.opinions[aChar.id] || 0) - 55);
      aChar.opinions[pChar.id] = Math.max(-100, (aChar.opinions[pChar.id] || 0) - 45);
      pChar.rivalId = aChar.id;
      aChar.rivalId = pChar.id;
      shiftStress(pChar, 25);
      addHookIfNew(pChar, aChar, `Compromising cipher held in ${locationName}`);
    } else if (genre === 'Tragedy') {
      pChar.opinions[aChar.id] = Math.max(-100, (pChar.opinions[aChar.id] || 0) - 35);
      aChar.opinions[pChar.id] = Math.max(-100, (aChar.opinions[pChar.id] || 0) - 35);
      shiftStress(pChar, 35);
      shiftStress(aChar, 25);
    } else if (genre === 'Heroic Defense') {
      pChar.opinions[aChar.id] = Math.max(-100, (pChar.opinions[aChar.id] || 0) - 35);
      aChar.opinions[pChar.id] = Math.max(-100, (aChar.opinions[pChar.id] || 0) - 35);
      pChar.rivalId = aChar.id;
      aChar.rivalId = pChar.id;
      shiftStress(pChar, -10);
      shiftStress(aChar, 15);
    } else {
      pChar.opinions[aChar.id] = Math.max(-100, (pChar.opinions[aChar.id] || 0) - 45);
      aChar.opinions[pChar.id] = Math.max(-100, (aChar.opinions[pChar.id] || 0) - 45);
      pChar.rivalId = aChar.id;
      aChar.rivalId = pChar.id;
      shiftStress(pChar, 20);
      shiftStress(aChar, 15);
    }
  } else if (pChar && genre === 'Tragedy') {
    shiftStress(pChar, 30);
  }

  const story: SagaStory = {
    id: storyId,
    title,
    year,
    genre,
    protagonistId: protagonist.id,
    antagonistId: safeAntagonist.id,
    locationBurgId: locationId,
    realmId: protRealmId,
    premise,
    fullProse,
    dialogueSnippet,
    consequences,
  };

  // Compile matching LoreEntity for the WeasyPrint Lore Book
  const loreEntity: LoreEntity = {
    id: `lore_${storyId}`,
    category: 'The High Sagas & Epics',
    name: `${title} (Year ${year})`,
    summary: `[${genre}] ${premise}`,
    body_markdown: sanitizeChronicleText(
      `
### Dramatis Personae & Setting
- **Protagonist**: ${protFullLineage}
- **Antagonist / Counterpart**: ${antFullLineage}
- **Seat of Conflict**: ${locationBurg ? `Citadel of ${locationName}` : locationName}, ${protRealmName}
- **Recorded Season & Year**: ${season}, Year ${year} of the Sovereign Era

### The High Saga
${fullProse}

### Historical Consequences
*${consequences}*
      `.trim()
    ),
    tags: [
      'Saga',
      genre,
      sanitizeHouseName(protagonist.houseName) || protRealmName,
      sanitizeHouseName(safeAntagonist.houseName) || antRealmName,
    ],
  };

  return { story, loreEntity, updatedCharacters };
}

export async function generateSagaChapterAsync(
  world: WorldState,
  options: StoryPromptOptions,
  prng: PRNG
): Promise<{
  story: SagaStory;
  loreEntity: LoreEntity;
  updatedCharacters: Character[];
  aiAuthored: boolean;
}> {
  // Lock cast & genre once so AI prose and deterministic state updates match 100%
  const {
    protagonist,
    antagonist,
    locationBurg,
    protRealm,
    genre: resolvedGenre,
  } = resolveSagaCast(world, options, prng);

  const lockedOptions: StoryPromptOptions = {
    ...options,
    genre: resolvedGenre,
    protagonistId: protagonist.id,
    antagonistId: antagonist.id,
    burgId: locationBurg?.id || options.burgId,
  };

  if (locationBurg && protRealm && !isElectronDesktop()) {
    try {
      const resp = await fetch('/api/ai/saga', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          protagonistName: protagonist.name,
          protagonistTitle: protagonist.title,
          houseName: sanitizeHouseName(protagonist.houseName),
          traits: [
            ...(protagonist.personalityTraits || []),
            ...(protagonist.v17Traits || []),
          ],
          tragicFlaw: protagonist.tragicFlaw,
          darkSecret: antagonist.darkSecret || protagonist.darkSecret,
          antagonistName: antagonist.name,
          antagonistTitle: antagonist.title,
          antagonistHouse: sanitizeHouseName(antagonist.houseName),
          antagonistTraits: [
            ...(antagonist.personalityTraits || []),
            ...(antagonist.v17Traits || []),
          ],
          realmName: protRealm.name,
          culture: protRealm.culture,
          religion: protRealm.religion,
          burgName: locationBurg.name,
          season: getSeasonAtmosphere(world.month).season,
          genre: resolvedGenre,
          year: world.currentYear,
          customPremise: options.customPremise?.trim() || '',
        }),
      });
      if (resp.ok) {
        const payload = await resp.json();
        if (payload?.ok && payload?.saga?.fullProse) {
          const base = generateSagaChapter(world, lockedOptions, prng);
          const aiTitle = sanitizeChronicleText(
            String(payload.saga.title || base.story.title)
          );
          const aiPremise = sanitizeChronicleText(
            String(payload.saga.premise || base.story.premise)
          );
          const aiProse = sanitizeChronicleText(
            String(payload.saga.fullProse || base.story.fullProse)
          );
          const aiDialogue = sanitizeChronicleText(
            String(payload.saga.dialogueSnippet || base.story.dialogueSnippet)
          );
          const aiConseq = sanitizeChronicleText(
            String(payload.saga.consequences || base.story.consequences)
          );

          const story: SagaStory = {
            ...base.story,
            title: aiTitle,
            premise: aiPremise,
            fullProse: aiProse,
            dialogueSnippet: aiDialogue,
            consequences: aiConseq,
          };
          const loreEntity: LoreEntity = {
            ...base.loreEntity,
            name: `${aiTitle} (Year ${story.year})`,
            summary: `[${story.genre}] ${aiPremise}`,
            body_markdown: sanitizeChronicleText(
              `### Dramatis Personae & Setting\n- **Protagonist**: ${formatCharacterWithHouseSafe(protagonist.name, protagonist.houseName, locationBurg.name)}\n- **Counterpart**: ${formatCharacterWithHouseSafe(antagonist.name, antagonist.houseName, locationBurg.name)}\n- **Seat of Conflict**: ${locationBurg.name}, ${protRealm.name}\n\n### The High Saga\n${aiProse}\n\n### Historical Consequences\n*${aiConseq}*`
            ),
          };
          return {
            story,
            loreEntity,
            updatedCharacters: base.updatedCharacters,
            aiAuthored: true,
          };
        }
      }
    } catch {
      // Fallback cleanly to deterministic generator
    }
  }

  const fallback = generateSagaChapter(world, lockedOptions, prng);
  return { ...fallback, aiAuthored: false };
}

// ============================================================================
// EMERGENT POST-GENESIS HISTORICAL SAGA ENGINE
// Turns real simulation wars, fallen capitals, plots, plagues & regencies into
// full literary High Sagas anchored to the exact year and characters involved.
// ============================================================================

function scoreHistoricalEventForSaga(ev: import('../types/world').HistoricalEvent, genesisYear: number): number {
  if (!ev || ev.year <= genesisYear) return 0;
  const title = (ev.title || '').toLowerCase();
  const desc = (ev.description || '').toLowerCase();
  const id = (ev.id || '').toLowerCase();
  if (
    id.startsWith('hist_birth') ||
    id.startsWith('hist_coming_of_age') ||
    id.startsWith('hist_travel') ||
    id.startsWith('hist_arrival') ||
    id.includes('looted_caravan') ||
    title.startsWith('civic expansion') ||
    (ev.category === 'Justice & Trials' && /\bchild\s+[a-z]/i.test(`${ev.title || ''} ${ev.description || ''}`))
  ) {
    return 0;
  }

  let score = 0;
  if (ev.warRecord) {
    score += 70 + Math.min(35, (ev.warRecord.battlesFought || 0) * 4) + Math.min(25, Math.floor((ev.warRecord.totalCasualties || 0) / 400));
    if (ev.warRecord.status && ev.warRecord.status !== 'Ongoing') score += 18;
  }
  if (ev.category === 'Assassination' || title.includes('murder') || title.includes('assassination') || title.includes('plot') || title.includes('conspiracy')) {
    score += 92;
  }
  if (ev.category === 'Great Cataclysm' || title.includes('plague') || title.includes('black death') || title.includes('pestilence') || desc.includes('black death')) {
    score += 90;
  }
  if (title.includes('capital') || desc.includes('capital') || title.includes('fall of') || title.includes('sacked') || title.includes('treaty of')) {
    score += 75;
  }
  if (title.includes('regency') || title.includes('interregnum') || title.includes('civil war') || title.includes('rebellion') || title.includes('usurp')) {
    score += 80;
  }
  if (ev.category === 'Death' && (desc.includes('slain') || desc.includes('trebuchet') || desc.includes('battle') || desc.includes('black death') || desc.includes('extinguish'))) {
    score += 85;
  }
  if (ev.category === 'Justice & Trials' && (desc.includes('executed') || desc.includes('hanged') || desc.includes('beheaded') || desc.includes('treason') || desc.includes('forged'))) {
    score += 68;
  }
  if (ev.primaryActorId) score += 8;
  if (ev.secondaryActorId) score += 6;
  return score;
}

function classifyHistoricalSagaGenre(ev: import('../types/world').HistoricalEvent): SagaGenre {
  const blob = `${ev.title || ''} ${ev.description || ''}`.toLowerCase();
  if (ev.category === 'Assassination' || blob.includes('murder') || blob.includes('poison') || blob.includes('plot') || blob.includes('conspiracy')) {
    return 'Betrayal';
  }
  if (blob.includes('black death') || blob.includes('plague') || blob.includes('pestilence') || blob.includes('famine') || ev.category === 'Great Cataclysm') {
    return 'Tragedy';
  }
  if (blob.includes('regency') || blob.includes('interregnum') || blob.includes('claimant') || blob.includes('usurp') || blob.includes('succession')) {
    return 'Succession Crisis';
  }
  if (ev.category === 'Justice & Trials' || blob.includes('forged') || blob.includes('embezzl') || blob.includes('blackmail') || blob.includes('hook')) {
    return 'Blackmail & Intrigue';
  }
  if (ev.warRecord || ev.category === 'War & Conquest' || ev.category === 'Battle' || blob.includes('siege') || blob.includes('treaty')) {
    return blob.includes('repulsed') || blob.includes('defender victory') ? 'Heroic Defense' : 'Dynastic Feud';
  }
  return 'Tragedy';
}

function cleanEventTitleForSaga(rawTitle: string | undefined): string {
  return (rawTitle || '')
    .replace(/^(?:Royal|Ducal|Manorial|Ecclesiastical|Military|Contraband) Trial(?:\s+in\s+[^:]+)?:\s*/i, '')
    .replace(/^Plot Foiled by [^:]+:\s*/i, '')
    .replace(/^(?:Grand|State)\s+Inquisitor\s+[^:]+?\s+Solves\s+/i, '')
    .replace(/^Sanctuary Violated:\s*/i, '')
    .replace(/^(?:Assassination Plot|Scheme|Conspiracy) (?:Succeeds|Foiled|Exposed):\s*/i, '')
    .replace(/\s*\([^)]*\)$/, '')
    .trim();
}

function cleanEventSummaryForSaga(raw: string): string {
  return (raw || '')
    .replace(/\s*(?:[·•|:—-]\s*)?2d10[^.]*\.?/gi, '')
    .replace(/\s*\[2d10:[^\]]+\]/gi, '')
    .replace(/\s*\([+-]?\d+\s*DC\)/gi, '')
    .replace(/\[Cold Case:[^\]]+\]\s*/gi, '')
    .replace(/\s*\[[^\]]*(?:Tradition|Restitution|Severity|Custom|Bench)[^\]]*\]/gi, '')
    .replace(/\s*\([^)]*Evidence[^)]*\)/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function generateHistoricalEventSaga(
  world: WorldState,
  ev: import('../types/world').HistoricalEvent,
  prng: PRNG
): { story: SagaStory; loreEntity: LoreEntity } {
  const chars = world.characters || [];
  const realms = world.realms || [];
  const burgs = world.burgs || [];

  const realm =
    realms.find((r) => r.id === ev.realmId) ||
    (ev.warRecord ? realms.find((r) => r.id === ev.warRecord!.attackerRealmId || r.id === ev.warRecord!.defenderRealmId) : undefined) ||
    realms[0];
  const rivalRealm =
    ev.warRecord
      ? realms.find((r) => r.id === (ev.warRecord!.attackerRealmId === realm?.id ? ev.warRecord!.defenderRealmId : ev.warRecord!.attackerRealmId))
      : realms.find((r) => r.id !== realm?.id && realm?.enemyRealmIds?.includes(r.id));

  const rawPrimary = ev.primaryActorId ? chars.find((c) => c.id === ev.primaryActorId) : undefined;
  const rawSecondary = ev.secondaryActorId ? chars.find((c) => c.id === ev.secondaryActorId) : undefined;
  const primary =
    (rawPrimary && (rawPrimary.age ?? 18) >= 16 ? rawPrimary : undefined) ||
    (realm ? chars.find((c) => c.id === realm.rulerId && (c.age ?? 18) >= 16) : undefined) ||
    chars.find((c) => c.realmId === realm?.id && (c.age ?? 18) >= 16) ||
    rawPrimary ||
    chars[0];
  const secondary =
    (rawSecondary && rawSecondary.id !== primary?.id && (rawSecondary.age ?? 18) >= 16 ? rawSecondary : undefined) ||
    (rivalRealm ? chars.find((c) => c.id === rivalRealm.rulerId && c.id !== primary?.id && (c.age ?? 18) >= 16) : undefined) ||
    chars.find((c) => c.id !== primary?.id && c.realmId === realm?.id && (c.age ?? 18) >= 16) ||
    chars.find((c) => c.id !== primary?.id && (c.age ?? 18) >= 16) ||
    rawSecondary ||
    primary;

  const mentionedBurg =
    burgs.find((b) => ev.meta?.burgId && b.id === ev.meta.burgId) ||
    burgs.find((b) => b.name.length >= 4 && (`${ev.title} ${ev.description}`).includes(b.name)) ||
    burgs.find((b) => realm && b.stateId === realm.id && b.isCapital) ||
    burgs.find((b) => realm && b.stateId === realm.id) ||
    burgs[0];

  const locationName = mentionedBurg?.name || realm?.name || 'the Borderlands';
  const localTavern = mentionedBurg?.taverns?.[0]?.name || `the high market of ${locationName}`;
  const realmName = realm?.name || ev.warRecord?.attackerRealmName || 'the Crownlands';
  const rivalName =
    rivalRealm?.name ||
    (ev.warRecord
      ? ev.warRecord.attackerRealmName === realmName
        ? ev.warRecord.defenderRealmName
        : ev.warRecord.attackerRealmName
      : undefined) ||
    'rival marches';
  const religionName = realm?.religion || 'the Old Faith';
  const cultureFamily = resolveLinguisticFamily(realm?.culture);
  const flavor = CULTURAL_FLAVORS[cultureFamily] || CULTURAL_FLAVORS.valorian;
  const { season, weatherOpening } = getSeasonAtmosphere(prng.range(1, 12), prng);

  const genre = classifyHistoricalSagaGenre(ev);
  const year = ev.year || world.currentYear;
  const protName = primary?.name || 'the Sovereign';
  const antName = secondary?.name && secondary.id !== primary?.id ? secondary.name : `the rival lords of ${rivalName}`;
  const protHouse = primary ? safeHouseLabel(primary, realmName) : realmName;
  const antHouse = secondary && secondary.id !== primary?.id ? safeHouseLabel(secondary, rivalName) : rivalName;
  const protMotto = primary ? safeHouseMotto(primary) : 'Crown and Covenant Endure';
  const cleanFact = cleanEventSummaryForSaga(ev.description || ev.title);

  let title = '';
  let premise = '';
  let dialogueSnippet = '';
  let fullProse = '';
  let consequences = '';

  const cleanedTitle = cleanEventTitleForSaga(ev.title);
  if (genre === 'Betrayal' || genre === 'Blackmail & Intrigue') {
    const intrigueTitles = [
      `The Shadow Over ${locationName}`,
      `The Whispered Seal of ${locationName}`,
      `The Ciphered Court of ${realmName}`,
      `The Broken Tally of ${locationName}`,
      `Knives Behind the Tapestry of ${locationName}`,
    ];
    title = intrigueTitles[prng.range(0, intrigueTitles.length - 1)];
    const intrigueHook = /plot|foil|inquisit/i.test(cleanedTitle)
      ? 'a foiled conspiracy'
      : /blackmail|extort/i.test(cleanedTitle)
      ? 'a whispered blackmail ring'
      : /assassin|poison|murder/i.test(cleanedTitle)
      ? 'a deadly plot within the palace walls'
      : /betray|treason|coup/i.test(cleanedTitle)
      ? 'a treasonous breach of oaths'
      : 'a web of sealed intrigue';
    const premiseVariants = [
      `In Year ${year} AC, courtly intrigue erupted inside ${realmName} when ${intrigueHook} pitted ${protName} against ${antName}.`,
      `During Year ${year} AC, the halls of ${locationName} darkened as ${intrigueHook} tested the loyalty binding ${protName} and ${antName}.`,
      `Across Year ${year} AC, hushed accusations of ${intrigueHook} fractured the privy chambers of ${realmName} between ${protHouse} and ${antHouse}.`,
    ];
    premise = premiseVariants[prng.range(0, premiseVariants.length - 1)];
    dialogueSnippet = [
      `"Every seal in this hall has two faces," murmured ${protName}, setting a candle beside the ciphered parchment. "Let ${antHouse} learn which one burns."`,
      `"You brought ink to a house built on iron," said ${protName} coldly, tossing the broken wax onto the rushes. "Now watch how fast whispers turn to chains."`,
      `"Keep your smile for the bailiffs, ${antName}," warned ${protName}, folding the intercepted ledger. "Half the court already knows whose silver paid the courier."`,
    ][prng.range(0, 2)];
    fullProse = `
${weatherOpening} in ${locationName} during the turning of ${season}, Year ${year} AC. Outwardly the banners of ${realmName} hung still above the ${flavor.hall}, yet every cupbearer and clerk walked with lowered eyes.

The storm broke over ${intrigueHook}. ${cleanFact} Behind shuttered galleries and inside taverns such as ${localTavern}, whispered accounts linked ${protName} of ${protHouse} with a bitter covert struggle involving ${antName}. Forged letters, double tally-books, and bought retainers turned private council chambers into an unseen battlefield.

When the wax was finally cracked before witnesses, the hush inside the ${flavor.hall} felt heavier than winter iron.

${dialogueSnippet}

By dawn, couriers rode from ${locationName} carrying arrest writs and sealed warnings to every marcher garrison. Though peace held upon the highways, the trust binding ${realmName}'s court lay fractured for a generation.
    `.trim();
    const sameHouseEndings = [
      `The scandal of Year ${year} AC fractured ${protHouse} from within, splitting its elders across rival chambers of ${realmName}.`,
      `After the reckoning of Year ${year} AC, cadet retainers of ${protHouse} swore separate oaths across ${realmName}.`,
      `Quiet mistrust settled over ${protHouse}'s halls in ${realmName}, reshaping inheritances for a generation.`,
      `The affair of Year ${year} AC ended with purged ledgers and silenced clerks inside ${protHouse}'s court in ${realmName}.`,
    ];
    const crossHouseEndings = [
      `The scandal of Year ${year} AC reshaped privy alliances across ${realmName}, pitting ${protHouse} against ${antHouse} at every council vote.`,
      `Sealed oaths and quiet dismissals followed in ${realmName}, cooling every treaty brokered between ${protHouse} and ${antHouse}.`,
      `What began in rumor broke into open rivalry across ${realmName}, as ${protHouse} and ${antHouse} sought competing patrons.`,
      `Following the exposure of Year ${year} AC, ${protHouse} tightened its household guard while ${antHouse} withdrew from the capital's inner ring.`,
    ];
    consequences =
      protHouse.toLowerCase() === antHouse.toLowerCase()
        ? sameHouseEndings[prng.range(0, sameHouseEndings.length - 1)]
        : crossHouseEndings[prng.range(0, crossHouseEndings.length - 1)];
  } else if (genre === 'Tragedy') {
    const tragedyTitles = [
      `The Pale Winter of ${locationName}`,
      `The Silent Bells of ${locationName}`,
      `The Ashen Season of ${realmName}`,
      `The Lament of ${locationName}`,
    ];
    title = tragedyTitles[prng.range(0, tragedyTitles.length - 1)];
    const tragedyHook = /plague|pestilence|fever|blight/i.test(cleanedTitle)
      ? 'a sweeping pestilence'
      : /fire|blaze|conflagrat/i.test(cleanedTitle)
      ? 'a devastating conflagration'
      : /famine|starv|drought|harvest/i.test(cleanedTitle)
      ? 'a bitter dearth'
      : /flood|storm|quake|tremor/i.test(cleanedTitle)
      ? 'the fury of the elements'
      : 'a sudden misfortune';
    premise = `In Year ${year} AC, ${tragedyHook} swept through ${locationName}, testing the resolve of ${protName} and the endurance of ${realmName}.`;
    dialogueSnippet = [
      `"Ring no victory bells tonight," commanded ${protName}, gazing across the silent ${flavor.courtyard}. "Count the living, bar the granaries, and pray that ${protMotto} still holds come spring."`,
      `"Leave the banners furled," whispered ${protName}, pressing ash from the brazier between two fingers. "This year belongs to the graves, not the heralds."`,
      `"Open the cellars and double the watch," ordered ${protName}, watching smoke drift over ${locationName}. "Hunger breaks oaths faster than any enemy lance."`,
    ][prng.range(0, 2)];
    fullProse = `
No siege tower approached ${locationName} in Year ${year} AC, yet the bells of ${religionName} tolled from matins until midnight. ${weatherOpening}, and a bitter stillness settled across the squares and river quays of ${realmName}.

Chroniclers date the shadow to ${tragedyHook} that descended upon the city. ${cleanFact} Merchants abandoned stalls beside ${localTavern}, while household stewards rationed lamp-oil, grain, and silver behind bolted timber doors. Inside the ${flavor.hall}, councilors spoke in hoarse whispers as vacant chairs reminded every survivor how fragile crown and lineage truly were.

Standing beneath the blackened rafters of the citadel, ${protName} addressed the remaining retainers without ceremony.

${dialogueSnippet}

When the thaw finally broke over ${locationName}, half the old oaths had been rewritten by necessity, and ballads of the dark year traveled from harbor to highland for decades afterward.
    `.trim();
    consequences = `The calamity of Year ${year} AC left enduring scars upon ${locationName}'s civic ledgers and hastened new charters and regencies across ${realmName}.`;
  } else if (genre === 'Succession Crisis') {
    const succTitles = [
      `The Vacant Chair of ${realmName}`,
      `The Crown in Dispute at ${locationName}`,
      `The Regency of ${locationName}`,
      `The Divided Signet of ${realmName}`,
    ];
    title = succTitles[prng.range(0, succTitles.length - 1)];
    premise = `In Year ${year} AC, disputed succession and fragile authority tested ${protName} and ${protHouse} at ${locationName}.`;
    dialogueSnippet = [
      `"A throne left unguarded invites every wolf from the frontier," warned ${protName}, resting a gauntleted hand upon the royal signet. "Today we swear who holds the realm—or bleed tomorrow."`,
      `"Read the testament aloud before the candles gutter," demanded ${protName}. "Let every doubting lord sign beside his own name."`,
      `"A crown carried in hesitation falls twice as hard," said ${protName}, locking the council doors. "Choose your sovereign before dawn."`,
    ][prng.range(0, 2)];
    fullProse = `
Torchlight flickered across the ${flavor.hall} of ${locationName} in ${season} of Year ${year} AC as magnates, marshals, and prelates of ${religionName} crowded beneath the banners of ${realmName}.

The crisis erupted when the line of succession wavered before the court. ${cleanFact} In the uncertainty that followed, envoys from ${rivalName} lingered near the city gates while captains loyal to ${antName} weighed their oaths against the weight of their coffers. Even common carters drinking ${flavor.drink} at ${localTavern} knew that a single faltering council vote could split the realm.

Rising before the silent assembly, ${protName} laid an ancestral ${flavor.weapon} beside the charter scroll.

${dialogueSnippet}

Before the candles guttered, the leading houses affixed their seals—some in loyalty, others in cold calculation—ushering ${realmName} into a tense new chapter of its dynasty.
    `.trim();
    consequences = `Succession in Year ${year} AC realigned the vassal hierarchy of ${realmName}, testing the loyalty of frontier barons and rival claimants alike.`;
  } else {
    const warTitle = ev.warRecord?.warTitle || ev.title;
    const battlesNum = ev.warRecord?.battlesFought || 0;
    const battleNote =
      battlesNum > 0
        ? `Across ${battlesNum} hard-fought ${battlesNum === 1 ? 'engagement' : 'engagements'}, banners clashed from river ford to curtain wall.`
        : `Across muddy roads and battered curtain walls, levies of both crowns bled for every mile of contested ground.`;
    const warSagaTitles = [
      `The Banners Before ${locationName}`,
      `The Reckoning at ${locationName}`,
      `The Iron Harvest of ${locationName}`,
      `The Breach of ${locationName}`,
    ];
    title = warSagaTitles[prng.range(0, warSagaTitles.length - 1)];
    const isCivilSaga = realmName === rivalName || Boolean(ev.warRecord?.isCivilConflict);
    premise = isCivilSaga
      ? `In Year ${year} AC, civil strife fractured ${realmName}, deciding control of ${locationName} during ${warTitle}.`
      : `In Year ${year} AC, the steel of ${realmName} and ${rivalName} decided the fate of ${locationName} during ${warTitle}.`;
    dialogueSnippet = [
      `"Look well upon these walls," called ${protName}, raising a bloodied ${flavor.weapon} through the smoke. "${protMotto}—let the chroniclers write who held the field when the horns fell silent!"`,
      `"Sound the horn one more time," shouted ${protName}, wiping rain from a dented brow. "Tell ${rivalName} these stones are not for sale."`,
      `"Count the standards still upright," barked ${protName} above the din of ${locationName}. "History remembers who stood after the dust settled."`,
    ][prng.range(0, 2)];
    fullProse = `
Smoke drifted across the approaches of ${locationName} in ${season} of Year ${year} AC, carrying the iron tang of forge-fires, wet wool, and trebuchet pitch. ${weatherOpening}, yet neither host gave ground before the other.

The campaign reached its reckoning in ${warTitle}. ${cleanFact} ${battleNote} Commanders loyal to ${protName} of ${protHouse} traded blow for blow with the captains of ${antName}, while refugees crowded the cellars of ${localTavern} listening to siege timbers splinter against stone.

When the decisive breach opened beside the outer barbican, ${protName} rode forward through the drifting ash to rally the exhausted vanguard.

${dialogueSnippet}

By sunset the war-horns sounded recall. The parchment sealed after the fighting redrew marches, drained royal treasuries, and carved the memory of ${locationName} permanently into the annals of ${realmName}.
    `.trim();
    consequences = isCivilSaga
      ? `The civil reckoning at ${locationName} in Year ${year} AC left deep wounds across the noble houses of ${realmName}, reshaping loyalties, debts, and grudges for a generation.`
      : `The reckoning at ${locationName} in Year ${year} AC shifted frontier power between ${realmName} and ${rivalName}, leaving debts, epithets, and grievances that echoed into future wars.`;
  }

  if (getDepthFlag(world, 'narrative_editor') === 'LIVE') {
    const ancestry = getCausalAncestry(world, ev.id, 3);
    if (ancestry.length > 0) {
      const evById = new Map((world.history || []).map((h) => [h.id, h]));
      const rootTitles = ancestry
        .slice(0, 2)
        .map((n) => evById.get(n.eventId))
        .filter((h): h is NonNullable<typeof h> => Boolean(h))
        .map((h) => `${h.title} (${h.year} AC)`);
      if (rootTitles.length > 0) {
        fullProse = `${fullProse}\n\nChroniclers trace the roots of this hour back to ${rootTitles.join(' and ')}, whose echoes carried unbroken into ${locationName}.`;
      }
    }
  }

  const histCodas = [
    `Beneath ${flavor.lamp}, chroniclers still quote the saying heard in ${locationName} that night: "${flavor.proverb}."`,
    `Travelers who watched ${flavor.omen} over ${locationName} swore the turning of Year ${year} AC had been written long before the ink dried.`,
    `Long afterward, whenever ${flavor.music} drifted across the ${flavor.courtyard}, folk spoke low of ${locationName} and what broke there.`,
  ];
  fullProse = `${fullProse}\n\n${histCodas[prng.range(0, histCodas.length - 1)]}`;

  const slug = (ev.id || `${year}_${locationName}`).replace(/[^a-z0-9_]/gi, '_').slice(0, 42);
  const storyId = `saga_hist_${year}_${slug}`;

  const story: SagaStory = {
    id: storyId,
    title: sanitizeChronicleText(title),
    year,
    genre,
    premise: sanitizeChronicleText(premise),
    fullProse: sanitizeChronicleText(fullProse),
    dialogueSnippet: sanitizeChronicleText(dialogueSnippet),
    consequences: sanitizeChronicleText(consequences),
    protagonistId: primary?.id || 'char_unknown',
    antagonistId: secondary?.id || primary?.id || 'char_unknown',
    locationBurgId: mentionedBurg?.id || 'borderlands',
    realmId: realm?.id || 'realm_borderlands',
  };

  const loreEntity: LoreEntity = {
    id: `lore_${storyId}`,
    category: 'The High Sagas & Epics',
    name: `${story.title} (Year ${year})`,
    summary: `[${genre}] ${story.premise}`,
    body_markdown: sanitizeChronicleText(
      `### Dramatis Personae & Setting\n- **Central Figure**: ${primary ? formatCharacterWithHouseSafe(primary.name, primary.houseName, locationName) : protName}\n- **Counterpart**: ${secondary && secondary.id !== primary?.id ? formatCharacterWithHouseSafe(secondary.name, secondary.houseName, locationName) : antName}\n- **Seat of Events**: ${locationName}, ${realmName}\n- **Recorded Year**: ${season}, Year ${year} AC\n\n### The High Saga\n${story.fullProse}\n\n### Historical Consequences\n*${story.consequences}*`
    ),
    tags: ['Saga', genre, realmName, locationName].filter(Boolean),
  };

  return { story, loreEntity };
}

/**
 * Periodically weaves a new post-genesis High Saga during live simulation whenever
 * significant wars, plots, plagues, or succession crises unfold (roughly every 4–6 years).
 */
export function maybeGenerateEmergentHighSaga(world: WorldState): SagaStory | null {
  const genesisYear = world.settings?.year ?? 1042;
  const currentYear = world.currentYear || genesisYear;
  if (currentYear <= genesisYear + 1) return null;

  if (!world.sagas) world.sagas = [];
  if (world.sagas.length >= 24) return null;

  const latestSagaYear = world.sagas.reduce((mx, s) => Math.max(mx, s.year || genesisYear), genesisYear);
  if (currentYear - latestSagaYear < 3) return null;

  const existingIds = new Set(world.sagas.map((s) => s.id));
  const existingTitles = new Set(world.sagas.map((s) => (s.title || '').toLowerCase()));
  const existingYears = new Set(world.sagas.map((s) => s.year));

  const centralityMap =
    getDepthFlag(world, 'narrative_editor') === 'LIVE'
      ? computeCausalCentrality(world)
      : undefined;
  const candidates = (world.history || [])
    .filter((ev) => ev.year > latestSagaYear && ev.year <= currentYear && !existingYears.has(ev.year))
    .map((ev) => ({
      ev,
      score:
        scoreHistoricalEventForSaga(ev, genesisYear) +
        (centralityMap ? Math.round((centralityMap.get(ev.id) || 0) * 35) : 0),
    }))
    .filter((x) => x.score >= 56)
    .sort((a, b) => b.score - a.score || b.ev.year - a.ev.year);

  const chosen = candidates[0]?.ev;
  if (!chosen) return null;

  const prng = new PRNG(`${world.settings?.seed || 'saga'}_hist_${chosen.id}_${chosen.year}`);
  const { story, loreEntity } = generateHistoricalEventSaga(world, chosen, prng);
  if (existingIds.has(story.id) || existingTitles.has(story.title.toLowerCase())) {
    return null;
  }

  world.sagas.push(story);
  if (world.loreEntities) {
    world.loreEntities.push(loreEntity);
  }
  return story;
}

/**
 * Non-mutating synthesizer used by the Narrative Compendium compiler:
 * if a world has years of post-genesis history with sparse or stalled post-genesis sagas,
 * weaves retrospective High Sagas directly from the highest-drama real events across eras.
 */
export function synthesizePostGenesisSagasForCompendium(world: WorldState): SagaStory[] {
  const genesisYear = world.settings?.year ?? 1042;
  const currentYear = world.currentYear || genesisYear;
  const existing = world.sagas || [];
  const existingPostGenesis = existing.filter((s) => (s.year || genesisYear) > genesisYear);
  const spanYears = Math.max(0, currentYear - genesisYear);
  const targetPostGenesis = Math.min(8, Math.max(2, Math.floor(spanYears / 6)));
  if (currentYear <= genesisYear + 1 || existingPostGenesis.length >= targetPostGenesis) {
    return [];
  }

  const needed = Math.min(4, targetPostGenesis - existingPostGenesis.length);
  if (needed <= 0) return [];

  const existingIds = new Set(existing.map((s) => s.id));
  const usedYears = new Set(existing.map((s) => s.year));
  const usedTitles = new Set(existing.map((s) => (s.title || '').toLowerCase()));
  const usedGenres = new Set<string>();
  const compCentrality =
    getDepthFlag(world, 'narrative_editor') === 'LIVE'
      ? computeCausalCentrality(world)
      : undefined;

  const ranked = (world.history || [])
    .filter((ev) => ev.year > genesisYear)
    .map((ev) => ({
      ev,
      score:
        scoreHistoricalEventForSaga(ev, genesisYear) +
        (compCentrality ? Math.round((compCentrality.get(ev.id) || 0) * 35) : 0),
    }))
    .filter((x) => x.score >= 54)
    .sort((a, b) => b.score - a.score || a.ev.year - b.ev.year);

  const synthesized: SagaStory[] = [];
  for (const item of ranked) {
    if (synthesized.length >= needed) break;
    // Spread sagas across distinct eras (at least 3 years apart)
    const tooClose = Array.from(usedYears).some((y) => Math.abs(y - item.ev.year) < 3);
    if (tooClose && ranked.length > needed * 2) continue;

    const g = classifyHistoricalSagaGenre(item.ev);
    if (usedGenres.has(g) && synthesized.length < needed && ranked.some((r) => !usedGenres.has(classifyHistoricalSagaGenre(r.ev)) && r.score >= 60)) {
      continue;
    }

    const prng = new PRNG(`${world.settings?.seed || 'saga'}_comp_${item.ev.id}_${item.ev.year}`);
    const { story } = generateHistoricalEventSaga(world, item.ev, prng);
    if (existingIds.has(story.id) || usedTitles.has(story.title.toLowerCase())) continue;

    existingIds.add(story.id);
    usedYears.add(story.year);
    usedTitles.add(story.title.toLowerCase());
    usedGenres.add(g);
    synthesized.push(story);
  }

  return synthesized.sort((a, b) => a.year - b.year);
}