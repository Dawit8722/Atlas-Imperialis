import type {
  Burg,
  Character,
  MoodThought,
  TavernVenue,
  WorldState,
} from '../types/world';
import type { BurgMarket, CommodityType } from '../types/economy';
import type { WorldTickIndex } from '../utils/worldIndex';
import { PRNG } from '../utils/proceduralNoise';
import { collectAllCharacterTraits, grantCharacterTrait } from './v17TraitDB';

export const TAVERN_MIN_PATRON_AGE = 16;
export const TAVERN_ADULT_AGE = 18;

const TAVERN_ADJECTIVES = [
  'Gilded',
  'Copper',
  'Weeping',
  'Crimson',
  'Rusty',
  'Silver',
  'Laughing',
  'Stag &',
  'Black',
  'Oaken',
  'Crossed',
  'Lantern',
  'Wayfarer’s',
  'Salty',
  'Anchor &',
  'Hearthstone',
  'Scarlet',
  'Velvet',
  'Crooked',
  'Smoked',
  'Blind',
  'Dagger &',
  'Midnight',
  'Sunken',
  'Rose &',
  'Silk',
];

const TAVERN_NOUNS = [
  'Tankard',
  'Flagon',
  'Boar',
  'Crow',
  'Griffin',
  'Bell',
  'Hound',
  'Anchor',
  'Barrel',
  'Crown',
  'Spur',
  'Hare',
  'Lute',
  'Goblet',
  'Kettle',
  'Shield',
  'Lantern',
  'Garter',
  'Dice',
  'Serpent',
  'Chalice',
  'Corset',
  'Bedchamber',
];

const KEEPER_FIRST = [
  'Bram',
  'Maren',
  'Garrick',
  'Tamsin',
  'Odo',
  'Hilda',
  'Corvin',
  'Jocelyn',
  'Tobias',
  'Ysolda',
  'Willem',
  'Sybilla',
  'Hal',
  'Berta',
  'Rolf',
  'Nora',
  'Cassian',
  'Sabine',
  'Vesper',
  'Gideon',
];

const KEEPER_EPITHETS = [
  'Barrel-Belly',
  'Iron-Kettle',
  'Quick-Measure',
  'Cellar-Ward',
  'Tally-Stick',
  'Red-Apron',
  'Copper-Thumb',
  'Stout-Pour',
  'Old-Cask',
  'Candle-Wick',
  'Velvet-Key',
  'Crooked-Die',
  'Hush-Coin',
  'Silk-Curtain',
];

const COMPANION_FIRST_NAMES = [
  'Isolde',
  'Celeste',
  'Seraphina',
  'Lucian',
  'Valeria',
  'Dorian',
  'Mirabel',
  'Soren',
  'Vivienne',
  'Aurelia',
  'Caspian',
  'Rosalind',
  'Evangeline',
  'Julian',
  'Soraya',
  'Kaelen',
  'Beatrix',
  'Lorenzo',
];

const COMPANION_EPITHETS = [
  'of the Velvet Veil',
  'Silver-Tongue',
  'Midnight Rose',
  'of the Scarlet Lamp',
  'Silk-Shadow',
  'Honey-Wine',
  'Moonlit',
  'Golden-Lace',
  'the Whisperer',
  'of the Rose Bath',
];

export interface DrinkMenuItem {
  commodity: CommodityType;
  label: string;
  unitPrice: number;
  basePrice: number;
  stockpile: number;
  isScarce: boolean;
  adultOnly?: boolean;
  minAge?: number;
  note?: string;
}

export interface TavernAdultService {
  id:
    | 'velvet_loft'
    | 'masquerade_booth'
    | 'rosewater_bath'
    | 'backroom_hazard'
    | 'smuggler_booth'
    | 'hush_bribe';
  label: string;
  description: string;
  cost: number;
  stressRelief: number;
  minAge: number;
  adultOnly: true;
  available: boolean;
  discretion: 'High' | 'Moderate' | 'Risky';
  riskHint: string;
}

export interface TavernCompanion {
  id: string;
  tavernId: string;
  name: string;
  age: number;
  archetype:
    | 'Highborn Courtesan'
    | 'Velvet Paramour'
    | 'Masquerade Escort'
    | 'Bathhouse Attendant'
    | 'Portside Siren';
  specialty: string;
  fee: number;
  discretion: 'High' | 'Moderate' | 'Risky';
  minAge: number;
  adultOnly: true;
}

export interface TavernAphrodisiacItem {
  id: string;
  label: string;
  backingCommodity: CommodityType;
  unitPrice: number;
  stressRelief: number;
  available: boolean;
  minAge: number;
  adultOnly: true;
  description: string;
}

export interface TavernTrystOutcome {
  success: boolean;
  summary: string;
  goldSpent: number;
  stressDelta: number;
  secretAdded?: string;
  caughtByName?: string;
  hookCreated?: boolean;
}

export function getTargetTavernCount(burg: Burg): number {
  const hostelLevel = burg.buildingSlots?.['as_hostel']?.level || 0;
  const pop = burg.population || 0;
  let baseCount = 1;
  if (
    pop >= 16000 ||
    burg.type === 'Capital Citadel' ||
    burg.type === 'Royal Metropolis'
  ) {
    baseCount = 4;
  } else if (pop >= 7000 || burg.type === 'Trade Port') {
    baseCount = 3;
  } else if (
    pop >= 2800 ||
    burg.type === 'Market Town' ||
    burg.type === 'Border Fortress'
  ) {
    baseCount = 2;
  }
  const slotBonus = hostelLevel > 0 ? Math.min(2, hostelLevel) : 0;
  return Math.max(1, Math.min(4, Math.max(baseCount, 1 + slotBonus)));
}

export function ensureBurgTaverns(burg: Burg, world: WorldState): TavernVenue[] {
  const targetCount = getTargetTavernCount(burg);
  if (Array.isArray(burg.taverns) && burg.taverns.length >= targetCount) {
    return burg.taverns;
  }

  const prng = new PRNG(`${world.settings?.seed || 'atlas'}_tavern_${burg.id}`);
  const existing = Array.isArray(burg.taverns) ? [...burg.taverns] : [];
  const usedNames = new Set(existing.map((t) => t.name));
  const isPortOrCoast =
    (burg.type || '').includes('Port') ||
    burg.settlementSite === 'Estuary Harbor';
  const isNobleOrCapital =
    burg.isCapital ||
    burg.type === 'Capital Citadel' ||
    burg.type === 'Royal Metropolis';

  for (let i = existing.length; i < targetCount; i++) {
    let venueName = '';
    for (let tries = 0; tries < 24; tries++) {
      const adj = prng.pick(TAVERN_ADJECTIVES);
      const noun = prng.pick(TAVERN_NOUNS);
      const suffix =
        i === 0 && isNobleOrCapital
          ? 'Coaching Inn'
          : i === targetCount - 1 &&
            (isPortOrCoast || (burg.population || 0) >= 6500)
          ? 'Velvet House'
          : i % 2 === 1
          ? 'Tavern'
          : 'Alehouse';
      const candidate = adj.endsWith('&')
        ? `The ${adj} ${noun}`
        : `The ${adj} ${noun} ${suffix}`;
      if (!usedNames.has(candidate)) {
        venueName = candidate;
        usedNames.add(candidate);
        break;
      }
    }
    if (!venueName) {
      const fallbacks = [
        `${burg.name} Wayfarer’s Inn`,
        `${burg.name} Lantern House`,
        `The Old ${burg.name} Cellar`,
        `The ${burg.name} Velvet Door`,
      ];
      venueName =
        fallbacks.find((f) => !usedNames.has(f)) ||
        `${burg.name} Crossways Inn`;
      usedNames.add(venueName);
    }

    const tier: TavernVenue['tier'] =
      i === 0 && (isNobleOrCapital || (burg.population || 0) >= 9000)
        ? 'coaching_inn'
        : i === 1 && (isPortOrCoast || (burg.population || 0) >= 6500)
        ? 'guild_hall'
        : 'alehouse';

    const specialtyDrink: TavernVenue['specialtyDrink'] =
      tier === 'coaching_inn'
        ? 'Wine'
        : tier === 'guild_hall' || isPortOrCoast
        ? 'Distilled Spirits'
        : 'Ale & Beer';

    const keeper = `${prng.pick(KEEPER_FIRST)} “${prng.pick(KEEPER_EPITHETS)}”`;
    const baseRev =
      tier === 'coaching_inn' ? 14 : tier === 'guild_hall' ? 10 : 6;

    const venue: TavernVenue = {
      id: `tav_${burg.id}_${i + 1}`,
      burgId: burg.id,
      name: venueName,
      tier,
      keeperName: keeper,
      specialtyDrink,
      monthlyRevenue:
        Math.round((baseRev + (burg.developmentLevel || 25) * 0.08) * 10) / 10,
      rumorTags: [],
    };
    const structured = generateStructuredTavernRumors(venue, burg, world, 3);
    venue.structuredRumors = structured;
    venue.rumorTags = structured.map((r) => r.text);
    existing.push(venue);
  }

  burg.taverns = existing;
  return existing;
}

export function buildTavernDrinkMenu(
  tavern: TavernVenue,
  burg: Burg,
  world: WorldState
): DrinkMenuItem[] {
  const bMarket = world.economy?.burgMarkets?.[burg.id];
  const catalog: Array<{
    commodity: CommodityType;
    label: string;
    fallbackBase: number;
    servingRatio: number;
    adultOnly?: boolean;
    minAge?: number;
    note?: string;
  }> = [
    {
      commodity: 'Ale & Beer',
      label: 'Small Ale & Malt Pints',
      fallbackBase: 14,
      servingRatio: 0.05,
      minAge: TAVERN_MIN_PATRON_AGE,
    },
    {
      commodity: 'Wine',
      label: 'Cellared Vintage Goblet',
      fallbackBase: 32,
      servingRatio: 0.08,
      adultOnly: true,
      minAge: TAVERN_ADULT_AGE,
      note: 'Adults only (18+): warms cheeks and loosens noble reserve.',
    },
    {
      commodity: 'Distilled Spirits',
      label: 'Copper-Still Aqua Vitae',
      fallbackBase: 32,
      servingRatio: 0.1,
      adultOnly: true,
      minAge: TAVERN_ADULT_AGE,
      note: 'Adults only (18+): heady spirits poured in the Velvet Loft.',
    },
    {
      commodity: 'Cheese',
      label: 'Aged Cellar Cheese & Loaf',
      fallbackBase: 19,
      servingRatio: 0.06,
    },
    {
      commodity: 'Livestock',
      label: 'Spit-Roasted Hearth Platter',
      fallbackBase: 18,
      servingRatio: 0.1,
    },
  ];

  return catalog.map((entry) => {
    const cm = bMarket?.markets?.[entry.commodity];
    // Economy markets track wholesale lots (full casks, cheese wheels, whole cattle);
    // tavern menus sell single pints, goblets, and platters scaled by servingRatio.
    const wholesaleBase = cm?.basePrice || entry.fallbackBase;
    const wholesaleCurrent = cm?.currentPrice || wholesaleBase;
    const retailBase = Math.max(0.3, wholesaleBase * entry.servingRatio);
    const retailMarket = Math.max(
      0.3,
      Math.min(retailBase * 3.2, wholesaleCurrent * entry.servingRatio)
    );
    const stock = cm?.stockpile ?? 24;
    const cons = cm?.monthlyConsumption ?? 4;
    const isScarce = stock <= 2 || stock < Math.max(3, cons * 0.45);
    const tierMarkup =
      tavern.tier === 'coaching_inn'
        ? 1.2
        : tavern.tier === 'guild_hall'
        ? 1.1
        : 1.0;
    const scarcityMarkup = isScarce ? 1.5 : 1.0;
    const unitPrice = Math.max(
      0.4,
      Math.round(retailMarket * tierMarkup * scarcityMarkup * 10) / 10
    );
    return {
      commodity: entry.commodity,
      label: entry.label,
      unitPrice,
      basePrice: Math.round(retailBase * 10) / 10,
      stockpile: Math.round(stock),
      isScarce,
      adultOnly: entry.adultOnly,
      minAge: entry.minAge,
      note: entry.note,
    };
  });
}

/**
 * Generates an 18+ roster of discreet companions, courtesans, and bathhouse attendants
 * stationed at a tavern's upstairs Velvet Loft.
 */
export function buildTavernCourtesanRoster(
  tavern: TavernVenue,
  burg: Burg,
  world: WorldState
): TavernCompanion[] {
  const prng = new PRNG(
    `${world.settings?.seed || 'atlas'}_companions_${tavern.id}`
  );
  const count =
    tavern.tier === 'coaching_inn' ? 4 : tavern.tier === 'guild_hall' ? 3 : 2;
  const usedNames = new Set<string>();
  const roster: TavernCompanion[] = [];

  const archetypesByTier: Record<
    TavernVenue['tier'],
    Array<{
      archetype: TavernCompanion['archetype'];
      specialty: string;
      discretion: TavernCompanion['discretion'];
      baseFee: number;
    }>
  > = {
    coaching_inn: [
      {
        archetype: 'Highborn Courtesan',
        specialty: 'Candlelit bedchambers, spiced wine & courtly intimacy',
        discretion: 'High',
        baseFee: 9,
      },
      {
        archetype: 'Masquerade Escort',
        specialty: 'Masked midnight trysts behind crimson silk drapes',
        discretion: 'High',
        baseFee: 8,
      },
      {
        archetype: 'Bathhouse Attendant',
        specialty: 'Steaming rosewater cedar tubs & scented oil rubdowns',
        discretion: 'Moderate',
        baseFee: 6.5,
      },
    ],
    guild_hall: [
      {
        archetype: 'Velvet Paramour',
        specialty: 'Private upper-landing rooms & late-night indulgence',
        discretion: 'Moderate',
        baseFee: 6.5,
      },
      {
        archetype: 'Portside Siren',
        specialty: 'Exotic spiced cordials & passionate dockside rendezvous',
        discretion: 'Moderate',
        baseFee: 5.5,
      },
      {
        archetype: 'Masquerade Escort',
        specialty: 'Discreet candlelit booths away from guild gossip',
        discretion: 'High',
        baseFee: 7.5,
      },
    ],
    alehouse: [
      {
        archetype: 'Velvet Paramour',
        specialty: 'Bolt-locked loft room above the warm taproom hearth',
        discretion: 'Risky',
        baseFee: 4.5,
      },
      {
        archetype: 'Portside Siren',
        specialty: 'Strong spirits and unguarded nocturnal company',
        discretion: 'Risky',
        baseFee: 4,
      },
    ],
  };

  const pool = archetypesByTier[tavern.tier];
  const devScale = 1 + Math.min(0.45, (burg.developmentLevel || 25) / 180);

  for (let i = 0; i < count; i++) {
    let compName = '';
    for (let tries = 0; tries < 12; tries++) {
      const candidate = `${prng.pick(COMPANION_FIRST_NAMES)} ${prng.pick(
        COMPANION_EPITHETS
      )}`;
      if (!usedNames.has(candidate)) {
        compName = candidate;
        usedNames.add(candidate);
        break;
      }
    }
    if (!compName) {
      compName = `${COMPANION_FIRST_NAMES[i % COMPANION_FIRST_NAMES.length]} of ${burg.name}`;
    }

    const template = pool[i % pool.length];
    const age = 20 + Math.floor(prng.next() * 16); // Strictly 20..35 (18+)

    roster.push({
      id: `${tavern.id}_comp_${i + 1}`,
      tavernId: tavern.id,
      name: compName,
      age,
      archetype: template.archetype,
      specialty: template.specialty,
      fee: Math.round(template.baseFee * devScale * 10) / 10,
      discretion: template.discretion,
      minAge: TAVERN_ADULT_AGE,
      adultOnly: true,
    });
  }

  return roster;
}

/**
 * Sensual cordials, spiced wines, and aphrodisiac tonics served in 18+ private booths.
 */
export function buildTavernAphrodisiacMenu(
  tavern: TavernVenue,
  burg: Burg,
  world: WorldState,
  patronAge = TAVERN_ADULT_AGE
): TavernAphrodisiacItem[] {
  const isAdult = patronAge >= TAVERN_ADULT_AGE;
  const bMarket = world.economy?.burgMarkets?.[burg.id];
  const wineStock = bMarket?.markets?.['Wine']?.stockpile ?? 10;
  const spiritStock = bMarket?.markets?.['Distilled Spirits']?.stockpile ?? 10;
  const spiceStock = bMarket?.markets?.['Spices']?.stockpile ?? 4;
  const tierMarkup =
    tavern.tier === 'coaching_inn'
      ? 1.3
      : tavern.tier === 'guild_hall'
      ? 1.15
      : 1.0;

  return [
    {
      id: 'honeyed_hypocras',
      label: 'Warm Spiced Hypocras',
      backingCommodity: 'Wine',
      unitPrice: Math.round(3.8 * tierMarkup * 10) / 10,
      stressRelief: 12,
      available: isAdult && wineStock > 0,
      minAge: TAVERN_ADULT_AGE,
      adultOnly: true,
      description:
        'Velvety red vintage simmered with cinnamon, cloves, and wildflower honey for two.',
    },
    {
      id: 'velvet_cordial',
      label: 'Saffron & Rosewater Cordial',
      backingCommodity: 'Spices',
      unitPrice: Math.round(5.2 * tierMarkup * 10) / 10,
      stressRelief: 16,
      available: isAdult && spiceStock > 0,
      minAge: TAVERN_ADULT_AGE,
      adultOnly: true,
      description:
        'Aromatic eastern elixir favored in private bedchambers to kindle desire and ease tension.',
    },
    {
      id: 'scarlet_absinthe',
      label: 'Scarlet-Lamp Spirit Flask',
      backingCommodity: 'Distilled Spirits',
      unitPrice: Math.round(4.4 * tierMarkup * 10) / 10,
      stressRelief: 15,
      available: isAdult && spiritStock > 0,
      minAge: TAVERN_ADULT_AGE,
      adultOnly: true,
      description:
        'High-proof herbal spirit shared behind drawn curtains before the candles burn down.',
    },
  ];
}

/**
 * Returns 18+ backroom, bathhouse, and Velvet Loft services offered at a tavern.
 */
export function buildTavernAdultServices(
  tavern: TavernVenue,
  burg: Burg,
  world: WorldState,
  patronAge = TAVERN_ADULT_AGE
): TavernAdultService[] {
  const isAdult = patronAge >= TAVERN_ADULT_AGE;
  const devScale = 1 + Math.min(0.6, (burg.developmentLevel || 25) / 150);
  const tierScale =
    tavern.tier === 'coaching_inn'
      ? 1.45
      : tavern.tier === 'guild_hall'
      ? 1.2
      : 0.9;
  const bMarket = world.economy?.burgMarkets?.[burg.id];
  const spiceStock = bMarket?.markets?.['Spices']?.stockpile ?? 0;

  return [
    {
      id: 'velvet_loft',
      label: 'Velvet Loft Bedchamber',
      description:
        tavern.tier === 'coaching_inn'
          ? 'Candlelit silken suite above the courtyard with a discreet courtesan and spiced vintage.'
          : 'Curtained upstairs bedchamber lit by scarlet tallow lamps for an unhurried private tryst.',
      cost: Math.round(6 * tierScale * devScale * 10) / 10,
      stressRelief: 28,
      minAge: TAVERN_ADULT_AGE,
      adultOnly: true,
      available: isAdult,
      discretion: tavern.tier === 'coaching_inn' ? 'High' : tavern.tier === 'guild_hall' ? 'Moderate' : 'Risky',
      riskHint: '18+ Only · Heavy stress relief; risks lover rumors or blackmail hooks.',
    },
    {
      id: 'masquerade_booth',
      label: 'Crimson Curtain Masquerade',
      description:
        'Silken masks, shuttered alcoves, and anonymous midnight dalliances for highborn regulars.',
      cost: Math.round(7.5 * tierScale * devScale * 10) / 10,
      stressRelief: 25,
      minAge: TAVERN_ADULT_AGE,
      adultOnly: true,
      available: isAdult && tavern.tier !== 'alehouse',
      discretion: 'High',
      riskHint: '18+ Only · High discretion; lowered chance of scandal exposure.',
    },
    {
      id: 'rosewater_bath',
      label: 'Rosewater & Wine Bathhouse',
      description:
        'Steaming cedar tubs behind the cellar hearth with scented oils, spiced wine, and intimate company.',
      cost: Math.round(6.5 * tierScale * 10) / 10,
      stressRelief: 24,
      minAge: TAVERN_ADULT_AGE,
      adultOnly: true,
      available: isAdult && (tavern.tier === 'coaching_inn' || (burg.population || 0) >= 4500),
      discretion: 'Moderate',
      riskHint: '18+ Only · Restores vigor and sheds heavy courtly stress.',
    },
    {
      id: 'backroom_hazard',
      label: 'Backroom Hazard & Strip-Stakes Dice',
      description:
        'Lantern-lit cellar table for reckless wagers, gold markers, and shameless midnight bets.',
      cost: Math.round(5 * tierScale * 10) / 10,
      stressRelief: 16,
      minAge: TAVERN_ADULT_AGE,
      adultOnly: true,
      available: isAdult,
      discretion: 'Risky',
      riskHint: '18+ Only · High variance gold wagers & debt markers.',
    },
    {
      id: 'smuggler_booth',
      label: 'Smuggler’s Cellar & Elixirs',
      description:
        'Corner alcove behind the wine butts for fencing untaxed cargo, aphrodisiacs, and court whispers.',
      cost: Math.round(7 * devScale * 10) / 10,
      stressRelief: 10,
      minAge: TAVERN_ADULT_AGE,
      adultOnly: true,
      available:
        isAdult &&
        (spiceStock > 0 ||
          tavern.tier !== 'alehouse' ||
          (burg.population || 0) >= 2500),
      discretion: 'Moderate',
      riskHint: '18+ Only · Trades secrets and untaxed coin.',
    },
    {
      id: 'hush_bribe',
      label: 'Tapster’s Hush-Money',
      description:
        'Slip silver across the bar so chambermaids and bouncers forget whose cloak hung in the Velvet Loft.',
      cost: Math.round(8 * tierScale * 10) / 10,
      stressRelief: 14,
      minAge: TAVERN_ADULT_AGE,
      adultOnly: true,
      available: isAdult,
      discretion: 'High',
      riskHint: '18+ Only · Quiets loose talk, tryst rumors, and tavern brawls.',
    },
  ];
}

export function generateTavernRumors(
  tavern: TavernVenue,
  burg: Burg,
  world: WorldState,
  limit = 3,
  idx?: WorldTickIndex
): string[] {
  const hooks: string[] = [];
  const bMarket = world.economy?.burgMarkets?.[burg.id];
  const realmId = burg.stateId;
  const pushUnique = (line: string) => {
    if (line && !hooks.includes(line)) hooks.push(line);
  };

  // 1. Dry cellar / famine rumors
  const aleStock = bMarket?.markets?.['Ale & Beer']?.stockpile ?? 20;
  const wineStock = bMarket?.markets?.['Wine']?.stockpile ?? 20;
  if (aleStock <= 2 || wineStock <= 2) {
    pushUnique(
      `Tapsters grumble over dry casks—cellar shortages have doubled tankard prices.`
    );
  }
  if (
    burg.isStarving ||
    burg.foodSecurity === 'FAMINE' ||
    burg.foodSecurity === 'RATIONED'
  ) {
    pushUnique(
      `Carters whisper that granaries are short and bread riots brew near the market gate.`
    );
  }

  // 2. Nearby active wars
  const relevantWar = (world.activeWars || []).find(
    (w) => w.attackerRealmId === realmId || w.defenderRealmId === realmId
  );
  if (relevantWar) {
    const oppId =
      relevantWar.attackerRealmId === realmId
        ? relevantWar.defenderRealmId
        : relevantWar.attackerRealmId;
    const oppRealm = idx ? idx.realmById.get(oppId) : (world.realms || []).find((r) => r.id === oppId);
    pushUnique(
      `Deserters drinking by the hearth claim banners clash with ${oppRealm?.name || 'rival hosts'} (${relevantWar.casusBelli}).`
    );
  }

  // 3. Smuggler King / Bandit whispers
  const realmChars = idx ? idx.livingByRealm.get(realmId) || [] : world.characters || [];
  const smuggler = realmChars.find(
    (c) =>
      c.isAlive !== false &&
      c.realmId === realmId &&
      (c.role === 'Smuggler King' || c.role === 'Guildmaster')
  );
  if (smuggler) {
    pushUnique(
      `A hooded dockhand boasts that ${smuggler.name} moves untaxed crates past the river watch.`
    );
  }

  // 4. Epidemics nearby
  const activePlague = (world.epidemics || []).find(
    (ep) => (ep.monthsRemaining || 0) > 0
  );
  if (activePlague) {
    pushUnique(
      `Travelers swap nervous tales of ${activePlague.name} closing ferries along the highway.`
    );
  }

  // 5. Court secrets / Intrigue whispers
  const secretHolder = (world.characters || []).find(
    (c) =>
      c.isAlive !== false &&
      c.realmId === realmId &&
      (c.knownSecrets?.length || 0) > 0
  );
  if (secretHolder && secretHolder.knownSecrets?.[0]) {
    pushUnique(
      `Drunken clerks hint at "${secretHolder.knownSecrets[0]}" in the high court.`
    );
  }

  // 6. Adult-only sensual / Velvet Loft whispers & evergreen flavor
  const adultPool = [
    `Scarlet lanterns burn until dawn above ${tavern.name}—maids gossip of masked nobles sharing silk bedchambers.`,
    `A chambermaid at ${tavern.name} was tipped five silver groats to forget which lord left a signet ring in the Velvet Loft.`,
    `Warm rosewater tubs and spiced hypocras draw jealous courtiers to ${tavern.name}’s back stairs after curfew.`,
    `Loaded ivory dice and reckless strip-stakes wagers cost a factor three carts in ${tavern.name}’s cellar last night.`,
    `Two rivals drew steel outside ${tavern.name} over a favorite courtesan’s ribbon before the watch broke it up.`,
    `Merchants trading ${burg.tradeGood} compare customs tolls over ${tavern.specialtyDrink.toLowerCase()}.`,
    `Hired swords and caravan guards look for coin at ${tavern.name}’s corner tables.`,
  ];
  for (const fb of adultPool) {
    if (hooks.length >= limit) break;
    pushUnique(fb);
  }

  return hooks.slice(0, limit);
}

export interface TavernRumorEntry {
  text: string;
  truthValue: number; // 0..1
  distortionLevel: 'verified' | 'embellished' | 'garbled' | 'fabricated';
  sourceEventId?: string;
  tag?: string;
}

/**
 * WN4: Produces structured rumors with deterministic truthValue & distortion level
 * derived from tavern tier, local secrets/events, and recent canonicalLedger activity.
 */
export function generateStructuredTavernRumors(
  tavern: TavernVenue,
  burg: Burg,
  world: WorldState,
  limit = 3,
  idx?: WorldTickIndex
): TavernRumorEntry[] {
  const raw = generateTavernRumors(tavern, burg, world, limit, idx);
  const tierAccuracyBonus =
    tavern.tier === 'guild_hall' ? 0.14 : tavern.tier === 'coaching_inn' ? 0.05 : -0.06;
  const recentRealmEvent = (world.canonicalLedger || [])
    .slice(-40)
    .reverse()
    .find((e) => e.realmId === burg.stateId);

  return raw.map((text, i) => {
    const isFactualAnchor =
      /granaries|banners clash|moves untaxed|closing ferries|high court/i.test(text);
    const seedVal = ((burg.id.length * 17 + i * 31 + (world.currentYear || 1042) + (world.month || 1)) % 100) / 100;
    const baseTruth = isFactualAnchor ? 0.78 : 0.34;
    const truthValue = Math.max(
      0.08,
      Math.min(0.98, Math.round((baseTruth + tierAccuracyBonus + (seedVal - 0.5) * 0.24) * 100) / 100)
    );
    const distortionLevel: TavernRumorEntry['distortionLevel'] =
      truthValue >= 0.78
        ? 'verified'
        : truthValue >= 0.54
        ? 'embellished'
        : truthValue >= 0.3
        ? 'garbled'
        : 'fabricated';
    return {
      text,
      truthValue,
      distortionLevel,
      ...(isFactualAnchor && recentRealmEvent ? { sourceEventId: recentRealmEvent.id } : {}),
      tag: isFactualAnchor ? 'news' : 'gossip',
    };
  });
}

function upsertTavernMoodThought(
  char: Character,
  thought: MoodThought,
  shouldHave: boolean
): void {
  const existing = char.activeThoughts || [];
  const hasIt = existing.some((t) => t.id === thought.id);
  if (shouldHave && !hasIt) {
    char.activeThoughts = [...existing, thought].slice(-8);
  } else if (!shouldHave && hasIt) {
    char.activeThoughts = existing.filter((t) => t.id !== thought.id);
  }
}

export function stepBurgTavernsMonthly(
  burg: Burg,
  bMarket: BurgMarket | undefined,
  world: WorldState,
  idx?: WorldTickIndex
): void {
  const taverns = ensureBurgTaverns(burg, world);
  if (!bMarket?.markets || taverns.length === 0) return;

  const popFactor = Math.max(
    0.45,
    Math.min(3.5, (burg.population || 1500) / 4500)
  );
  const needsList: Array<{ commodity: CommodityType; units: number }> = [
    { commodity: 'Ale & Beer', units: 2.2 * popFactor * taverns.length },
    { commodity: 'Wine', units: 0.95 * popFactor * taverns.length },
    { commodity: 'Distilled Spirits', units: 0.6 * popFactor * taverns.length },
    { commodity: 'Cheese', units: 1.0 * popFactor * taverns.length },
    { commodity: 'Livestock', units: 0.65 * popFactor * taverns.length },
    { commodity: 'Spices', units: 0.3 * popFactor * taverns.length },
    { commodity: 'Beeswax Candles', units: 0.55 * popFactor * taverns.length },
  ];

  let scarceDrinkCount = 0;
  let totalDrinkSales = 0;

  for (const need of needsList) {
    const cm = bMarket.markets[need.commodity];
    if (!cm) continue;
    const consumed = Math.min(cm.stockpile, need.units);
    cm.stockpile = Math.max(0, cm.stockpile - consumed);
    cm.monthlyConsumption =
      (cm.monthlyConsumption || 2) * 0.85 + need.units * 0.15;
    totalDrinkSales += consumed * (cm.currentPrice || cm.basePrice || 2);
    if (
      (need.commodity === 'Ale & Beer' || need.commodity === 'Wine') &&
      cm.stockpile <= 2
    ) {
      scarceDrinkCount += 1;
    }
  }

  const dryPenalty =
    scarceDrinkCount >= 2 ? 0.55 : scarceDrinkCount === 1 ? 0.78 : 1.0;
  const perVenueRev =
    Math.round(((totalDrinkSales * 0.28 * dryPenalty) / taverns.length) * 10) /
    10;

  for (const tv of taverns) {
    tv.monthlyRevenue = Math.max(
      1.5,
      Math.round(
        (perVenueRev +
          (tv.tier === 'coaching_inn' ? 4.5 : tv.tier === 'guild_hall' ? 2.5 : 0)) *
          10
      ) / 10
    );
    if (
      ((world.month || 1) + taverns.length) % 3 === 0 ||
      tv.rumorTags.length === 0
    ) {
      const structured = generateStructuredTavernRumors(tv, burg, world, 3, idx);
      tv.structuredRumors = structured;
      tv.rumorTags = structured.map((r) => r.text);
    }
  }

  // Dry Cellars mood warning for local owner
  const dryThought: MoodThought = {
    id: `dry_cellars_${burg.id}`,
    label: `Dry Cellars in ${burg.name} (-6 Mood)`,
    source: 'Tavern Cask Shortage',
    stressDelta: 6,
    tone: 'negative',
    category: 'Market',
  };
  const owner = burg.ownerId
    ? idx?.charById.get(burg.ownerId) ||
      world.characters.find((c) => c.id === burg.ownerId)
    : undefined;
  if (owner && owner.isAlive !== false) {
    upsertTavernMoodThought(owner, dryThought, scarceDrinkCount >= 1);
  }
}

function extractSecretDedupeKey(secret: string): string {
  const s = secret.trim();
  if (s.startsWith('Fenced untaxed cordials')) return 'fenced_cordials';
  if (s.startsWith('Used loaded dice')) return 'loaded_dice';
  const trystMatch = s.match(/^Shared a candlelit night .*? with (.+)$/i);
  if (trystMatch) return `tryst_with_${trystMatch[1].toLowerCase()}`;
  const paramourMatch = s.match(/^Keeps a regular midnight paramour \(([^)]+)\)/i);
  if (paramourMatch) return `paramour_${paramourMatch[1].toLowerCase()}`;
  const overheardMatch = s.match(/^Overheard in [^:]+:\s*([^(]+)\(/i);
  if (overheardMatch) return `overheard_${overheardMatch[1].trim().toLowerCase()}`;
  return s.toLowerCase();
}

function addCharacterSecretSafe(char: Character, secret: string): void {
  const list = char.knownSecrets || [];
  const nextKey = extractSecretDedupeKey(secret);
  if (list.some((existing) => existing === secret || extractSecretDedupeKey(existing) === nextKey)) {
    return;
  }
  char.knownSecrets = [...list, secret].slice(-8);
}

function addHookOnCharacterSafe(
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

function updateCharacterStress(char: Character, delta: number): void {
  const nextStress = Math.max(0, Math.round((char.stress || 0) + delta));
  char.stress = nextStress;
  char.stressLevel =
    nextStress >= 200 ? 3 : nextStress >= 100 ? 2 : nextStress >= 50 ? 1 : 0;
}

function isEligibleForAdultTryst(char: Character): boolean {
  if (
    !char ||
    char.isAlive === false ||
    char.isImprisoned ||
    char.isMonk ||
    (char.age || 0) < TAVERN_ADULT_AGE
  ) {
    return false;
  }
  const traits = collectAllCharacterTraits(char);
  return (
    !traits.includes('Chaste') &&
    !traits.includes('Celibate') &&
    !traits.includes('Zealous')
  );
}

/**
 * Resolves an explicit 18+ consensual Velvet Loft tryst, masquerade dalliance,
 * or peer-to-peer secret affair at a tavern, updating gold, stress, secrets, and hooks.
 */
export function resolveTavernTryst(
  patron: Character,
  tavern: TavernVenue,
  burg: Burg,
  world: WorldState,
  options?: {
    companion?: TavernCompanion;
    partnerChar?: Character;
    witnessChar?: Character;
    masquerade?: boolean;
    seed?: number;
  }
): TavernTrystOutcome {
  if (!isEligibleForAdultTryst(patron)) {
    return {
      success: false,
      summary: `${patron.name} is ineligible for an adult Velvet Loft liaison.`,
      goldSpent: 0,
      stressDelta: 0,
    };
  }

  const partner = options?.partnerChar;
  if (partner && !isEligibleForAdultTryst(partner)) {
    return {
      success: false,
      summary: `${partner.name} declined the rendezvous.`,
      goldSpent: 0,
      stressDelta: 0,
    };
  }

  const companion =
    options?.companion ||
    buildTavernCourtesanRoster(tavern, burg, world)[0];
  const baseFee = partner
    ? tavern.tier === 'coaching_inn'
      ? 7
      : 5
    : companion.fee;
  const masqueradeFee = options?.masquerade ? 2 : 0;
  const totalFee = Math.round((baseFee + masqueradeFee) * 10) / 10;

  if ((patron.treasury ?? 0) < totalFee) {
    return {
      success: false,
      summary: `${patron.name} lacks the ${totalFee}g required for a private bedchamber.`,
      goldSpent: 0,
      stressDelta: 0,
    };
  }

  patron.treasury = Math.max(
    0,
    Math.round(((patron.treasury ?? 0) - totalFee) * 10) / 10
  );
  localBurgTreasuryAdd(burg, world, totalFee * 0.55);

  const patronTraits = collectAllCharacterTraits(patron);
  const stressDrop = patronTraits.includes('Lustful') ? -30 : -22;
  updateCharacterStress(patron, stressDrop);
  if (partner) {
    updateCharacterStress(partner, -22);
  }

  const rollSeed =
    options?.seed ??
    ((world.month || 1) * 97 + (world.currentYear || 1042) * 53 + patron.name.length * 13);
  const discretionLevel = options?.masquerade
    ? 'High'
    : partner
    ? tavern.tier === 'coaching_inn'
      ? 'Moderate'
      : 'Risky'
    : companion.discretion;

  const exposureMod =
    discretionLevel === 'High' ? 9 : discretionLevel === 'Moderate' ? 6 : 4;
  const roll = Math.abs(rollSeed) % exposureMod;

  let secretAdded: string | undefined;
  let caughtByName: string | undefined;
  let hookCreated = false;

  const loftLabel = /velvet|bedchamber/i.test(tavern.name) ? 'private upper suite' : 'Velvet Loft';

  if (partner) {
    secretAdded = `Shared a candlelit night in ${tavern.name}’s ${loftLabel} with ${partner.name}`;
    addCharacterSecretSafe(patron, secretAdded);
    addCharacterSecretSafe(
      partner,
      `Shared a candlelit night in ${tavern.name}’s ${loftLabel} with ${patron.name}`
    );

    if (roll === 0 && options?.witnessChar && options.witnessChar.id !== partner.id) {
      caughtByName = options.witnessChar.name;
      addHookOnCharacterSafe(
        patron,
        options.witnessChar,
        `Caught ${patron.name} and ${partner.name} slipping from ${tavern.name}’s bedchambers`
      );
      addHookOnCharacterSafe(
        partner,
        options.witnessChar,
        `Caught ${partner.name} and ${patron.name} slipping from ${tavern.name}’s bedchambers`
      );
      hookCreated = true;
    }

    return {
      success: true,
      summary: `${patron.name} and ${partner.name} lingered behind drawn silk curtains at ${tavern.name} until dawn.`,
      goldSpent: totalFee,
      stressDelta: stressDrop,
      secretAdded,
      caughtByName,
      hookCreated,
    };
  }

  if (roll === 0 && options?.witnessChar) {
    secretAdded = `Compromising tryst with ${companion.name} in ${tavern.name} (${burg.name})`;
    addCharacterSecretSafe(patron, secretAdded);
    addHookOnCharacterSafe(
      patron,
      options.witnessChar,
      `Caught slipping from ${tavern.name}’s Velvet Loft`
    );
    caughtByName = options.witnessChar.name;
    hookCreated = true;
  } else if (roll === 1) {
    secretAdded = `Keeps a regular midnight paramour (${companion.name}) at ${tavern.name}`;
    addCharacterSecretSafe(patron, secretAdded);
  }

  return {
    success: true,
    summary: `${patron.name} spent the night with ${companion.name} in the Velvet Loft of ${tavern.name}.`,
    goldSpent: totalFee,
    stressDelta: stressDrop,
    secretAdded,
    caughtByName,
    hookCreated,
  };
}

function localBurgTreasuryAdd(
  burg: Burg,
  world: WorldState,
  amount: number
): void {
  if (amount <= 0) return;
  burg.treasury = Math.min(
    2500,
    Math.round(((burg.treasury || 0) + amount) * 10) / 10
  );
  const bMarket = world.economy?.burgMarkets?.[burg.id];
  if (bMarket) {
    bMarket.treasury = burg.treasury;
  }
}

export function stepCharacterTavernSocialMonthly(
  char: Character,
  world: WorldState,
  idx?: WorldTickIndex,
  monthsDelta: number = 1
): void {
  if (
    !char ||
    char.isAlive === false ||
    char.isImprisoned ||
    char.isMonk ||
    (char.age || 0) < TAVERN_MIN_PATRON_AGE
  ) {
    return;
  }

  const traits = collectAllCharacterTraits(char);
  const isAdult = (char.age || 0) >= TAVERN_ADULT_AGE;
  const canTryst = isEligibleForAdultTryst(char);

  const isTavernPatron =
    (char.stress || 0) >= 120 ||
    traits.includes('Drunkard') ||
    traits.includes('Gregarious') ||
    traits.includes('Gluttonous') ||
    (isAdult &&
      (traits.includes('Lustful') ||
        traits.includes('Hedonist') ||
        traits.includes('Seductive') ||
        traits.includes('Greedy') ||
        traits.includes('Deceitful'))) ||
    char.role === 'Hedge Knight' ||
    char.role === 'Smuggler King';

  if (!isTavernPatron) return;

  // Deterministic ~14% monthly social visit cadence, scaled for multi-month staggered buckets
  const stepMonths = Math.max(1, monthsDelta);
  const month = world.month || 1;
  let hash = (month * 131 + (world.currentYear || 1042) * 37) >>> 0;
  for (let i = 0; i < char.id.length; i++) {
    hash = (hash * 31 + char.id.charCodeAt(i)) >>> 0;
  }
  const visitHit =
    stepMonths >= 6
      ? hash % 5 < 3 // ~60% (approx 1 - (6/7)^6 = 60.3%)
      : stepMonths >= 3
      ? hash % 8 < 3 // ~37.5% (approx 1 - (6/7)^3 = 37.0%)
      : hash % 7 === 0;
  if (!visitHit) return;

  const personalGold = char.treasury ?? 0;
  const tabCost = 2 + (hash % 5); // 2..6g for an evening of pints, wine, and hearth platters
  if (personalGold < tabCost) return;

  const realmBurgs =
    idx?.burgsByRealm.get(char.realmId) ||
    world.burgs.filter((b) => b.stateId === char.realmId);
  const localBurg =
    (char.homeBurgId &&
      (idx?.burgById.get(char.homeBurgId) ||
        world.burgs.find((b) => b.id === char.homeBurgId))) ||
    realmBurgs.find((b) => b.countyId === char.countyId) ||
    realmBurgs[0];

  if (!localBurg) return;
  const taverns = ensureBurgTaverns(localBurg, world);
  if (taverns.length === 0) return;

  const venue = taverns[hash % taverns.length];

  // Pay base tavern tab into local municipal market vault
  char.treasury = Math.max(
    0,
    Math.round((personalGold - tabCost) * 10) / 10
  );
  localBurgTreasuryAdd(localBurg, world, tabCost * 0.45);

  // Shed stress from fellowship & tankards
  updateCharacterStress(char, -18);

  // Youths (16-17) stop after a meal/small ale and never enter 18+ adult rooms
  if (!isAdult) return;

  const realmPeers = (
    idx?.livingByRealm.get(char.realmId) ||
    world.characters.filter(
      (c) => c.isAlive !== false && c.realmId === char.realmId
    )
  ).filter((c) => c.id !== char.id && (c.age || 0) >= TAVERN_ADULT_AGE);

  const nonCommonerPeer = realmPeers.find((c) => c.titleTier !== 'Commoner');
  const roll = (hash >> 4) % 12;

  // Lustful / Hedonist / Seductive patrons lean strongly toward Velvet Loft & Affair branches
  const prefersPassion =
    canTryst &&
    (traits.includes('Lustful') ||
      traits.includes('Hedonist') ||
      traits.includes('Seductive'));

  // 18+ Peer-to-Peer Noble/Courtier Affair in the Velvet Loft
  if (
    canTryst &&
    (roll === 3 || (prefersPassion && (roll === 2 || roll === 8)))
  ) {
    const willingPeers = realmPeers.filter(
      (c) =>
        isEligibleForAdultTryst(c) &&
        (c.homeBurgId === localBurg.id || c.countyId === localBurg.countyId || c.titleTier !== 'Commoner')
    );
    const partner =
      willingPeers.length > 0
        ? willingPeers[(hash >> 6) % willingPeers.length]
        : undefined;
    const witness = realmPeers.find(
      (c) => c.id !== partner?.id && c.titleTier !== 'Commoner'
    );

    if (partner) {
      resolveTavernTryst(char, venue, localBurg, world, {
        partnerChar: partner,
        witnessChar: witness,
        masquerade: venue.tier !== 'alehouse' && (hash & 2) === 0,
        seed: hash,
      });
      return;
    }
  }

  // 18+ Velvet Loft Courtesan Tryst or Rosewater Bathhouse Indulgence
  if (
    canTryst &&
    (roll === 4 || roll === 9 || (prefersPassion && roll >= 4 && roll <= 6))
  ) {
    const roster = buildTavernCourtesanRoster(venue, localBurg, world);
    const companion = roster[(hash >> 5) % roster.length];
    resolveTavernTryst(char, venue, localBurg, world, {
      companion,
      witnessChar: nonCommonerPeer,
      masquerade: roll === 9 && venue.tier !== 'alehouse',
      seed: hash,
    });
    return;
  }

  // 18+ Jealous Brawl or Rival Duel over a Companion / Table Honor
  if (
    roll === 0 &&
    !traits.includes('Temperate') &&
    (traits.includes('Wrathful') ||
      traits.includes('Drunkard') ||
      traits.includes('Brave') ||
      (hash & 1) === 0)
  ) {
    if (!traits.includes('Scarred')) {
      grantCharacterTrait(char, 'Scarred', 'physicalHealthTraits');
    }
    const breakageFine = Math.min(char.treasury || 0, 3);
    if (breakageFine > 0) {
      char.treasury = Math.round((char.treasury - breakageFine) * 10) / 10;
      localBurgTreasuryAdd(localBurg, world, breakageFine);
    }
    return;
  }

  // 18+ Backroom Hazard & Strip-Stakes Dice
  if ((roll === 1 || roll === 2) && !traits.includes('Chaste')) {
    const stake = Math.min(char.treasury || 0, 4 + (hash % 6));
    if (stake >= 2) {
      const won = ((hash >> 8) % 10) < (traits.includes('Deceitful') ? 6 : 4);
      if (won) {
        const winnings = Math.round(stake * 1.4 * 10) / 10;
        char.treasury = Math.round(((char.treasury || 0) + winnings) * 10) / 10;
        updateCharacterStress(char, -8);
        if (traits.includes('Deceitful')) {
          addCharacterSecretSafe(
            char,
            `Used loaded dice in ${venue.name}’s backroom game`
          );
        }
      } else {
        char.treasury = Math.max(
          0,
          Math.round(((char.treasury || 0) - stake) * 10) / 10
        );
        updateCharacterStress(char, 10);
        if (nonCommonerPeer) {
          addHookOnCharacterSafe(
            char,
            nonCommonerPeer,
            `Tavern Dice Marker in ${localBurg.name}`
          );
        }
      }
    }
    return;
  }

  const getPrimarySecrets = (c: Character) =>
    (c.knownSecrets || []).filter(
      (s) => !s.startsWith('Overheard in ') && !s.startsWith('[Cold Case:')
    );

  // 18+ Pillow Talk / Overheard Court & Bedroom Whispers (primary secrets only, rotated by hash)
  if (roll === 5 || roll === 6) {
    const gossipers = realmPeers.filter((c) => getPrimarySecrets(c).length > 0);
    if (gossipers.length > 0) {
      const gossiper = gossipers[(hash >> 5) % gossipers.length];
      const primaries = getPrimarySecrets(gossiper);
      const pickedSecret = primaries[(hash >> 8) % primaries.length];
      if (pickedSecret) {
        const whisper = `Overheard in ${venue.name}: ${gossiper.name} (${pickedSecret})`;
        addCharacterSecretSafe(char, whisper);
      }
    }
    return;
  }

  // 18+ Loose-Tongued Pillow Talk / Drunken Confession Leak
  if (
    roll === 7 &&
    !traits.includes('Deceitful') &&
    !traits.includes('Shy') &&
    nonCommonerPeer
  ) {
    const ownPrimaries = getPrimarySecrets(char);
    const leaked = ownPrimaries[0];
    if (leaked) {
      addHookOnCharacterSafe(
        char,
        nonCommonerPeer,
        `Loose-tongued confession at ${venue.name}: ${leaked}`
      );
    }
    return;
  }

  // 18+ Smuggler's Backroom Cut & Aphrodisiac Trade
  if (
    (roll === 8 || roll === 10) &&
    (traits.includes('Greedy') ||
      traits.includes('Deceitful') ||
      char.role === 'Smuggler King' ||
      char.role === 'Guildmaster')
  ) {
    const skim = 3 + ((hash >> 6) % 5);
    char.treasury = Math.round(((char.treasury || 0) + skim) * 10) / 10;
    addCharacterSecretSafe(
      char,
      `Fenced untaxed cordials and spiced wine behind ${venue.name} in ${localBurg.name}`
    );
    return;
  }

  // 11: Rosewater Bathhouse & Spiced Wine Recovery (calm high stress)
  if (roll === 11 && (char.treasury || 0) >= 4) {
    char.treasury = Math.max(0, Math.round(((char.treasury || 0) - 4) * 10) / 10);
    localBurgTreasuryAdd(localBurg, world, 2.2);
    updateCharacterStress(char, -14);
  }
}