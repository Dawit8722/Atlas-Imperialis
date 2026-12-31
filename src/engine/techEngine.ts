import { pushHistoricalEvent } from "./canonicalLedgerEngine";
import {
  Burg,
  BurgInnovationProgress,
  Character,
  Culture,
  Realm,
  Religion,
  TechCategory,
  TechDefinition,
  TradeRoute,
  WorldState,
} from '../types/world';
import type { BurgMarket, CommodityType } from '../types/economy';
import { ensureCharacterLifestyle, getRealmEffectiveMasteries, hasActiveMastery } from './lifestyleEngine';
import { CultureEngine } from './culture/cultureEngine';
import { ReligionEngine, generateProceduralHeresySectName } from './religion/religionEngine';
import { PRNG } from '../utils/proceduralNoise';

export const TECH_CATALOG: TechDefinition[] = [
  // ======================== AGRICULTURE & ECOLOGY (5) ========================
  {
    id: 'heavy_moldboard_plow',
    name: 'Heavy Moldboard Plow',
    category: 'Agriculture & Ecology',
    tier: 1,
    prerequisiteTechIds: [],
    requiredGoods: [{ commodity: 'Iron', minSupply: 2.0 }],
    culturalAffinityTags: ['agrarian', 'pastoral', 'temperate'],
    religiousAffinityTags: ['harvest', 'fertility'],
    summary: '+25% Grain yield and +12% agrarian settlement carrying capacity.',
  },
  {
    id: 'three_field_rotation',
    name: 'Three-Field Crop Rotation',
    category: 'Agriculture & Ecology',
    tier: 1,
    prerequisiteTechIds: [],
    requiredGoods: [{ commodity: 'Grain', minSupply: 6.0 }],
    culturalAffinityTags: ['agrarian', 'communal'],
    religiousAffinityTags: ['stewardship', 'charity'],
    summary: '+20% Grain & Flax yield and -25% famine risk during lean winters.',
  },
  {
    id: 'selective_livestock_breeding',
    name: 'Selective Herd Breeding',
    category: 'Agriculture & Ecology',
    tier: 2,
    prerequisiteTechIds: ['three_field_rotation'],
    requiredGoods: [{ commodity: 'Livestock', minSupply: 4.0 }],
    culturalAffinityTags: ['equestrian', 'pastoral', 'steppe'],
    religiousAffinityTags: ['vitality'],
    summary: '+25% Livestock, Wool, and Warhorse output.',
  },
  {
    id: 'polder_drainage',
    name: 'Polder Dykes & Drainage',
    category: 'Agriculture & Ecology',
    tier: 2,
    prerequisiteTechIds: ['heavy_moldboard_plow'],
    requiredGoods: [{ commodity: 'Timber', minSupply: 5.0 }],
    culturalAffinityTags: ['hydraulic', 'maritime', 'riverine'],
    religiousAffinityTags: ['order'],
    summary: '+25% river/wetland carrying capacity and -70% flood devastation.',
  },
  {
    id: 'empirical_agronomy',
    name: 'Empirical Agronomy Treatises',
    category: 'Agriculture & Ecology',
    tier: 3,
    prerequisiteTechIds: ['selective_livestock_breeding'],
    requiredGoods: [{ commodity: 'Paper & Codices', minSupply: 2.5 }],
    quarterlyConsume: [{ commodity: 'Paper & Codices', units: 0.4 }],
    culturalAffinityTags: ['scholastic', 'agrarian'],
    religiousAffinityTags: ['nature', 'wisdom'],
    summary: '+18% all crop yields and +15% post-famine demographic recovery.',
  },

  // ======================== METALLURGY & INDUSTRY (5) ========================
  {
    id: 'watermill_trip_hammers',
    name: 'Watermill Trip-Hammers',
    category: 'Metallurgy & Industry',
    tier: 1,
    prerequisiteTechIds: [],
    requiredGoods: [
      { commodity: 'Timber', minSupply: 4.0 },
      { commodity: 'Iron', minSupply: 2.0 },
    ],
    culturalAffinityTags: ['industrious', 'artisan', 'riverine'],
    religiousAffinityTags: ['craft'],
    summary: '+22% Ironware, Steel Arms, and Timber mill throughput.',
  },
  {
    id: 'deep_shaft_shoring',
    name: 'Deep-Shaft Timber Shoring',
    category: 'Metallurgy & Industry',
    tier: 2,
    prerequisiteTechIds: ['watermill_trip_hammers'],
    requiredGoods: [{ commodity: 'Timber', minSupply: 6.0 }],
    culturalAffinityTags: ['mountain', 'mining', 'industrious'],
    religiousAffinityTags: ['stone', 'earth'],
    summary: '+18% mining seam output and -50% mine collapse hazard.',
  },
  {
    id: 'vertical_fulling_looms',
    name: 'Vertical Fulling Looms',
    category: 'Metallurgy & Industry',
    tier: 2,
    prerequisiteTechIds: ['watermill_trip_hammers'],
    requiredGoods: [{ commodity: 'Wool', minSupply: 4.5 }],
    culturalAffinityTags: ['mercantile', 'artisan'],
    religiousAffinityTags: ['craft'],
    summary: '+28% Fine Woolen Cloth & Tapestry guild production.',
  },
  {
    id: 'blast_furnace_coke',
    name: 'High-Draft Blast Furnaces',
    category: 'Metallurgy & Industry',
    tier: 3,
    prerequisiteTechIds: ['deep_shaft_shoring'],
    requiredGoods: [
      { commodity: 'Coal', minSupply: 2.0 },
      { commodity: 'Iron', minSupply: 2.0 },
    ],
    quarterlyConsume: [{ commodity: 'Coal', units: 0.4 }],
    culturalAffinityTags: ['industrious', 'martial', 'mountain'],
    religiousAffinityTags: ['forge'],
    summary: 'Halves raw Iron ore needed per Steel Arms & Ironware ingot; triggers brief guild unrest.',
  },
  {
    id: 'precision_clockwork',
    name: 'Precision Brass Clockwork',
    category: 'Metallurgy & Industry',
    tier: 4,
    prerequisiteTechIds: ['blast_furnace_coke', 'double_entry_ledgers'],
    requiredGoods: [
      { commodity: 'Bronze & Brassware', minSupply: 2.0 },
      { commodity: 'Iron', minSupply: 1.8 },
    ],
    quarterlyConsume: [{ commodity: 'Bronze & Brassware', units: 0.3 }],
    culturalAffinityTags: ['scholastic', 'mercantile', 'artisan'],
    religiousAffinityTags: ['order', 'astronomy'],
    summary: '+10% trade caravan velocity and +12% urban artisan & hub output.',
  },

  // ======================== COMMERCE & FINANCE (4) ========================
  {
    id: 'carvel_rigged_hulls',
    name: 'Carvel-Rigged Merchant Hulls',
    category: 'Commerce & Finance',
    tier: 1,
    prerequisiteTechIds: [],
    requiredGoods: [
      { commodity: 'Timber', minSupply: 5.0 },
      { commodity: 'Tar & Pitch', minSupply: 2.0 },
    ],
    culturalAffinityTags: ['maritime', 'coastal', 'mercantile'],
    religiousAffinityTags: ['sea', 'pilgrimage'],
    summary: '+22% Maritime sea-lane cargo capacity and storm survival.',
  },
  {
    id: 'double_entry_ledgers',
    name: 'Double-Entry Chancery Ledgers',
    category: 'Commerce & Finance',
    tier: 2,
    prerequisiteTechIds: ['monastic_scriptoria'],
    requiredGoods: [{ commodity: 'Parchment & Vellum', minSupply: 2.5 }],
    quarterlyConsume: [{ commodity: 'Parchment & Vellum', units: 0.3 }],
    culturalAffinityTags: ['mercantile', 'bureaucratic', 'urban'],
    religiousAffinityTags: ['law', 'order'],
    summary: '+12% tax efficiency, -20% embezzlement, and -20% barter price shock.',
  },
  {
    id: 'bills_of_exchange',
    name: 'Letters of Credit & Exchange',
    category: 'Commerce & Finance',
    tier: 3,
    prerequisiteTechIds: ['double_entry_ledgers'],
    requiredGoods: [{ commodity: 'Paper & Codices', minSupply: 2.0 }],
    quarterlyConsume: [{ commodity: 'Paper & Codices', units: 0.3 }],
    culturalAffinityTags: ['mercantile', 'cosmopolitan'],
    religiousAffinityTags: ['trust'],
    summary: '+25% Trade Node volume and -20% sovereign bank loan spread.',
  },
  {
    id: 'joint_stock_ventures',
    name: 'Chartered Joint-Stock Guilds',
    category: 'Commerce & Finance',
    tier: 4,
    prerequisiteTechIds: ['bills_of_exchange', 'deep_shaft_shoring'],
    requiredGoods: [
      { commodity: 'Silver', minSupply: 1.5 },
      { commodity: 'Paper & Codices', minSupply: 2.0 },
    ],
    quarterlyConsume: [{ commodity: 'Paper & Codices', units: 0.3 }],
    culturalAffinityTags: ['mercantile', 'maritime'],
    religiousAffinityTags: ['prosperity'],
    summary: '+18% banking lending capital, +15% maritime exports, and deeper mine charters.',
  },

  // ======================== MILITARY & SIEGE (4) ========================
  {
    id: 'counterweight_trebuchet',
    name: 'Counterweight Trebuchets',
    category: 'Military & Siege',
    tier: 1,
    prerequisiteTechIds: [],
    requiredGoods: [
      { commodity: 'Timber', minSupply: 5.0 },
      { commodity: 'Stone', minSupply: 4.0 },
    ],
    culturalAffinityTags: ['martial', 'bellicose', 'feudal'],
    religiousAffinityTags: ['zealot', 'crusade'],
    summary: '+28% monthly siege breach damage against stone walls.',
  },
  {
    id: 'plate_and_windlass',
    name: 'Articulated Plate & Windlass',
    category: 'Military & Siege',
    tier: 2,
    prerequisiteTechIds: ['watermill_trip_hammers'],
    requiredGoods: [{ commodity: 'Steel Arms & Armor', minSupply: 2.5 }],
    quarterlyConsume: [{ commodity: 'Steel Arms & Armor', units: 0.3 }],
    culturalAffinityTags: ['chivalric', 'martial', 'bellicose'],
    religiousAffinityTags: ['crusade', 'valor'],
    summary: '+14% Men-at-Arms and heavy infantry melee shock effectiveness.',
  },
  {
    id: 'corved_bombards',
    name: 'Hooped Bronze Bombards',
    category: 'Military & Siege',
    tier: 3,
    prerequisiteTechIds: ['blast_furnace_coke', 'counterweight_trebuchet'],
    requiredGoods: [
      { commodity: 'Blackpowder', minSupply: 2.0 },
      { commodity: 'Bronze & Brassware', minSupply: 1.8 },
    ],
    quarterlyConsume: [{ commodity: 'Blackpowder', units: 0.35 }],
    culturalAffinityTags: ['martial', 'industrious'],
    religiousAffinityTags: ['crusade'],
    summary: '+45% siege wall breach, -30% keep fort bonus, and +25% artillery train upkeep.',
  },
  {
    id: 'trace_italienne_bastions',
    name: 'Star-Fort Trace Italienne',
    category: 'Military & Siege',
    tier: 4,
    prerequisiteTechIds: [], // Triggered by Necessity (bombard breach within 2 hops/realm) OR corved_bombards
    requiredGoods: [
      { commodity: 'Bricks & Mortar', minSupply: 4.5 },
      { commodity: 'Quarried Slate', minSupply: 3.0 },
    ],
    quarterlyConsume: [{ commodity: 'Bricks & Mortar', units: 0.45 }],
    culturalAffinityTags: ['martial', 'architectural', 'civic'],
    religiousAffinityTags: ['vigilance'],
    summary: 'Necessity defense vs. Bombards: -35% breach velocity, +40% wall resilience, +20% fort upkeep.',
  },

  // ======================== CIVIC & SCHOLASTIC (5) ========================
  {
    id: 'monastic_scriptoria',
    name: 'Monastic Scriptoria',
    category: 'Civic & Scholastic',
    tier: 1,
    prerequisiteTechIds: [],
    requiredGoods: [{ commodity: 'Parchment & Vellum', minSupply: 2.0 }],
    culturalAffinityTags: ['scholastic', 'monastic', 'spiritual'],
    religiousAffinityTags: ['monastic', 'literacy', 'doctrine'],
    summary: '+20% Parchment & Codices output and lays foundations for higher law & science.',
  },
  {
    id: 'cathedral_schools_law',
    name: 'Cathedral Canon & Law Schools',
    category: 'Civic & Scholastic',
    tier: 2,
    prerequisiteTechIds: ['monastic_scriptoria'],
    requiredGoods: [
      { commodity: 'Parchment & Vellum', minSupply: 2.5 },
      { commodity: 'Stone', minSupply: 3.5 },
    ],
    culturalAffinityTags: ['scholastic', 'bureaucratic', 'legalistic'],
    religiousAffinityTags: ['law', 'clerical', 'hierarchy'],
    summary: '+15% judicial fairness, lowers fraud, and +10% global research velocity.',
  },
  {
    id: 'lazaretto_quarantines',
    name: 'Municipal Lazarettos & Quarantine',
    category: 'Civic & Scholastic',
    tier: 2,
    prerequisiteTechIds: ['monastic_scriptoria'],
    requiredGoods: [{ commodity: 'Herbs', minSupply: 3.5 }],
    quarterlyConsume: [{ commodity: 'Herbs', units: 0.35 }],
    culturalAffinityTags: ['civic', 'urban', 'maritime'],
    religiousAffinityTags: ['charity', 'healing'],
    summary: '-30% plague contagion transmission and -25% epidemic lethality.',
  },
  {
    id: 'guild_charter_universities',
    name: 'Chartered Guild Universities',
    category: 'Civic & Scholastic',
    tier: 3,
    prerequisiteTechIds: ['cathedral_schools_law'],
    requiredGoods: [{ commodity: 'Paper & Codices', minSupply: 2.0 }],
    quarterlyConsume: [{ commodity: 'Paper & Codices', units: 0.3 }],
    culturalAffinityTags: ['scholastic', 'cosmopolitan', 'urban'],
    religiousAffinityTags: ['wisdom'],
    summary: '+25% local innovation speed, +12% urban development cap, and retains scholars.',
  },
  {
    id: 'moveable_type_press',
    name: 'Moveable-Type Printing Press',
    category: 'Civic & Scholastic',
    tier: 4,
    prerequisiteTechIds: ['guild_charter_universities', 'blast_furnace_coke'],
    requiredGoods: [{ commodity: 'Paper & Codices', minSupply: 2.8 }],
    quarterlyConsume: [{ commodity: 'Paper & Codices', units: 0.45 }],
    culturalAffinityTags: ['scholastic', 'mercantile', 'cosmopolitan'],
    religiousAffinityTags: ['literacy'],
    summary: 'Doubles spatial tech diffusion; fuels heresy/Liberty League agitation unless Crown Censorship is enacted.',
  },
];

export const TECH_BY_ID: Record<string, TechDefinition> = Object.fromEntries(
  TECH_CATALOG.map((t) => [t.id, t])
);

export function hasBurgTech(burg: Burg | undefined, techId: string): boolean {
  return Boolean(burg?.adoptedTechIds?.includes(techId));
}

export function realmHasTech(
  realmId: string | undefined,
  techId: string,
  w: WorldState,
  precomputedBurgs?: Burg[]
): boolean {
  if (!realmId) return false;
  const list = precomputedBurgs || w.burgs || [];
  for (const b of list) {
    if (b.stateId === realmId && b.adoptedTechIds?.includes(techId)) return true;
  }
  return false;
}

export function getBurgTechAdoptionCount(burg: Burg | undefined): number {
  return burg?.adoptedTechIds?.length || 0;
}

/**
 * Prevents the Day-1 Seed Commodity Trap:
 * A settlement must demonstrate sustained production or true commercial surplus,
 * never just a starter 1-2 unit buffer seeded on creation.
 */
export function hasSustainedMaterialAccess(
  market: BurgMarket | undefined,
  commodity: CommodityType,
  minSupply: number
): boolean {
  const m = market?.markets?.[commodity];
  if (!m) return false;
  const prod = m.monthlyProduction || 0;
  const cons = m.monthlyConsumption || 0;
  const stock = m.stockpile || 0;
  return prod >= Math.max(1.2, minSupply * 0.45) || stock >= Math.max(4, minSupply * 1.6, cons * 1.5);
}

function consumeQuarterlyResearchInputs(
  market: BurgMarket | undefined,
  def: TechDefinition
): boolean {
  if (!def.quarterlyConsume || def.quarterlyConsume.length === 0) return true;
  if (!market?.markets) return false;
  for (const req of def.quarterlyConsume) {
    const m = market.markets[req.commodity];
    if (!m || (m.stockpile || 0) < req.units) {
      return false;
    }
  }
  for (const req of def.quarterlyConsume) {
    const m = market.markets[req.commodity];
    if (m) {
      m.stockpile = Math.max(0, Math.round((m.stockpile - req.units) * 100) / 100);
    }
  }
  return true;
}

export function computeCulturalTechAffinity(
  burg: Burg,
  def: TechDefinition,
  culture: Culture | undefined,
  religion: Religion | undefined,
  realm: Realm | undefined
): number {
  let mult = 1.0;

  const ethosStr = `${culture?.ethos || ''} ${culture?.martialTradition || ''} ${(culture?.customs || []).join(' ')} ${(culture?.proceduralSpec?.folkwayIds || []).join(' ')}`.toLowerCase();
  const relStr = `${religion?.doctrine || ''} ${(religion?.tenets || []).join(' ')} ${(religion?.proceduralSpec?.tenetIds || []).join(' ')}`.toLowerCase();

  for (const tag of def.culturalAffinityTags) {
    if (ethosStr.includes(tag)) mult += 0.14;
  }
  for (const tag of def.religiousAffinityTags) {
    if (relStr.includes(tag)) mult += 0.12;
  }

  // Settlement geography & type affinities
  if (
    def.category === 'Agriculture & Ecology' &&
    (burg.type === 'Farming Village' || burg.settlementSite === 'Fertile Basin')
  ) {
    mult += 0.22;
  }
  if (
    def.category === 'Commerce & Finance' &&
    (burg.type === 'Fishing Port' || burg.type === 'Market Town' || burg.type === 'Royal Metropolis' || burg.settlementSite === 'Estuary Harbor')
  ) {
    mult += 0.25;
  }
  if (
    def.category === 'Metallurgy & Industry' &&
    ((burg.mines?.length || 0) > 0 || burg.type === 'Mountain Hamlet')
  ) {
    mult += 0.25;
  }

  const compiledCult = culture?.proceduralSpec ? CultureEngine.compileCulture(culture.proceduralSpec) : undefined;
  const compiledRel = religion?.proceduralSpec ? ReligionEngine.compileReligion(religion.proceduralSpec) : undefined;

  if (compiledCult) {
    mult *= compiledCult.scholarXpMult || 1.0;
    if (compiledCult.specialtyGoods.some((g) => def.requiredGoods.some((rg) => rg.commodity === g))) {
      mult += 0.12;
    }
  }
  if (compiledRel) {
    mult *= compiledRel.techResearchMult || 1.0;
    if (compiledRel.tabooIds.includes('anatomical_study_taboo') && (def.id === 'lazaretto_quarantines' || def.category === 'Civic & Scholastic')) {
      mult *= 0.55;
    }
    if (compiledRel.tabooIds.includes('heretical_printing_ban') && def.id === 'moveable_type_press') {
      mult *= 0.50;
    }
    if ((compiledRel.tabooIds.includes('missile_dishonor') || compiledRel.tabooIds.includes('fire_weapon_taboo')) && def.id === 'corved_bombards') {
      mult *= 0.62;
    }
  }

  // Clerical resistance against disruptive secular printing or radical agronomy
  const grievance = realm?.clericalDossier?.grievanceScore || 0;
  if (grievance >= 45 && (def.id === 'moveable_type_press' || def.id === 'empirical_agronomy')) {
    mult *= 0.65;
  }
  if (realm?.realmLaws?.censorship && def.id === 'moveable_type_press') {
    mult *= 0.7;
  }

  return Math.max(0.35, Math.min(2.35, mult));
}

function getOrInitWorldTechState(w: WorldState) {
  if (!w.techState) {
    w.techState = {
      firstMoverByTech: {},
      leakedSecretsByTech: {},
      discoveryLog: [],
    };
  }
  if (!w.techState.leakedSecretsByTech) w.techState.leakedSecretsByTech = {};
  if (!w.techState.discoveryLog) w.techState.discoveryLog = [];
  return w.techState;
}

export function isSecretUnlockedForRealm(
  techId: string,
  realmId: string | undefined,
  w: WorldState
): boolean {
  const ts = w.techState;
  const fm = ts?.firstMoverByTech?.[techId];
  if (!fm || fm.monopolyUntilYear <= w.currentYear) return true;
  if (!realmId || fm.realmId === realmId) return true;
  const leaks = ts?.leakedSecretsByTech?.[techId] || [];
  return leaks.includes(realmId);
}

export function leakGuildSecretToRealm(
  techId: string,
  targetRealmId: string,
  w: WorldState
): boolean {
  if (!targetRealmId) return false;
  const ts = getOrInitWorldTechState(w);
  const fm = ts.firstMoverByTech[techId];
  if (!fm || fm.monopolyUntilYear <= w.currentYear || fm.realmId === targetRealmId) return false;
  const list = ts.leakedSecretsByTech![techId] || [];
  if (list.includes(targetRealmId)) return false;
  list.push(targetRealmId);
  ts.leakedSecretsByTech![techId] = list;
  return true;
}

export function leakGuildSecretOnConquest(
  conqueredBurg: Burg,
  conquerorRealmId: string,
  w: WorldState
): void {
  if (!conquerorRealmId || !conqueredBurg.adoptedTechIds?.length) return;
  for (const techId of conqueredBurg.adoptedTechIds) {
    leakGuildSecretToRealm(techId, conquerorRealmId, w);
  }
}

export function handleSackBrainDrain(
  burg: Burg,
  w: WorldState,
  neighborBurgIds?: string[]
): void {
  if (!burg) return;
  if (burg.innovationProgress) {
    for (const prog of Object.values(burg.innovationProgress)) {
      prog.progress = Math.max(0, Math.round((prog.progress - 14) * 10) / 10);
    }
  }
  // Flight of scholars/artisans spreads secrets to peaceful neighbors
  if (burg.adoptedTechIds && burg.adoptedTechIds.length > 0 && neighborBurgIds && neighborBurgIds.length > 0) {
    const firstDest = (w.burgs || []).find((b) => b.id === neighborBurgIds[0] && b.stateId && b.stateId !== burg.stateId);
    if (firstDest?.stateId) {
      for (const tid of burg.adoptedTechIds) {
        leakGuildSecretToRealm(tid, firstDest.stateId, w);
      }
    }
  }
}

/**
 * Ensures mid-campaign saves cleanly receive lifestyle, scholar, tech, and route countdown fields.
 */
export function ensureLifestyleAndTechInitialized(w: WorldState): void {
  getOrInitWorldTechState(w);

  // 1. Migrate legacy blockedUntilMonth to blockedMonthsRemaining countdown
  const routes = w.tradeNetwork?.routes || [];
  for (const route of routes) {
    if (route.blockedMonthsRemaining === undefined) {
      if (route.blockedUntilMonth !== undefined && route.blockedUntilMonth > 0) {
        const curAbs = (w.currentYear || 1042) * 12 + (w.month || 1);
        if (route.blockedUntilMonth > curAbs && route.blockedUntilMonth - curAbs <= 24) {
          route.blockedMonthsRemaining = route.blockedUntilMonth - curAbs;
        } else {
          route.blockedMonthsRemaining = 0;
        }
      } else {
        route.blockedMonthsRemaining = 0;
      }
    }
  }

  // 2. Backfill living monarch & councilor lifestyleState cleanly
  for (const ch of w.characters || []) {
    if (ch.isAlive !== false && (ch.role === 'Monarch' || ch.role === 'Marshal' || ch.role === 'Steward' || ch.role === 'Chancellor' || ch.role === 'Spymaster' || ch.role === 'Court Chaplain' || ch.lifestylePerks?.length)) {
      ensureCharacterLifestyle(ch, w.currentYear);
    }
  }

  // 3. Seed realistic Day-1 Tier-1 baseline technologies for major existing settlements
  const burgs = w.burgs || [];
  let anySeeded = false;
  for (const b of burgs) {
    if (b.adoptedTechIds && b.adoptedTechIds.length > 0) {
      anySeeded = true;
      break;
    }
  }
  if (!anySeeded) {
    for (const b of burgs) {
      if (!b.adoptedTechIds) b.adoptedTechIds = [];
      if (!b.innovationProgress) b.innovationProgress = {};
      const dev = b.developmentLevel || 25;
      if (b.type === 'Farming Village' && dev >= 20) {
        b.adoptedTechIds.push('three_field_rotation');
      }
      if ((b.type === 'Fishing Port' || b.settlementSite === 'Estuary Harbor') && dev >= 26) {
        b.adoptedTechIds.push('carvel_rigged_hulls');
      }
      if ((b.type === 'Capital Citadel' || b.type === 'Royal Metropolis' || b.type === 'Border Fortress') && dev >= 34) {
        b.adoptedTechIds.push('monastic_scriptoria');
      }
      if (((b.mines?.length || 0) > 0 || b.type === 'Mountain Hamlet') && dev >= 26) {
        b.adoptedTechIds.push('watermill_trip_hammers');
      }
    }
  } else {
    for (const b of burgs) {
      if (!b.adoptedTechIds) b.adoptedTechIds = [];
      if (!b.innovationProgress) b.innovationProgress = {};
    }
  }
}

/**
 * O(B + R) quarterly technology research & spatial diffusion engine.
 * Call every quarter (months 1, 4, 7, 10) or on annual tick.
 */
export function stepTechnologyAndDiffusion(
  w: WorldState,
  quarterSteps = 1
): void {
  ensureLifestyleAndTechInitialized(w);
  const ts = getOrInitWorldTechState(w);

  const burgs = w.burgs || [];
  if (burgs.length === 0) return;

  const burgById = new Map<string, Burg>(burgs.map((b) => [b.id, b]));
  const realmById = new Map<string, Realm>((w.realms || []).map((r) => [r.id, r]));
  const cultureById = new Map<string, Culture>();
  for (const cu of w.cultures || []) {
    cultureById.set(cu.id, cu);
    cultureById.set(cu.name, cu);
  }
  const religionById = new Map<string, Religion>();
  for (const rel of w.religions || []) {
    religionById.set(rel.id, rel);
    religionById.set(rel.name, rel);
  }

  // Build O(R) active adjacency map from unblocked trade routes
  const adj = new Map<string, { neighborId: string; isMaritime: boolean }[]>();
  for (const route of w.tradeNetwork?.routes || []) {
    if ((route.blockedMonthsRemaining || 0) > 0) continue;
    if (!burgById.has(route.fromBurgId) || !burgById.has(route.toBurgId)) continue;
    const listA = adj.get(route.fromBurgId) || [];
    listA.push({ neighborId: route.toBurgId, isMaritime: Boolean(route.isMaritime) });
    adj.set(route.fromBurgId, listA);

    const listB = adj.get(route.toBurgId) || [];
    listB.push({ neighborId: route.fromBurgId, isMaritime: Boolean(route.isMaritime) });
    adj.set(route.toBurgId, listB);
  }

  const infectedBurgIds = new Set<string>();
  for (const ep of w.epidemics || []) {
    for (const pid of ep.infectedProvinceIds || []) {
      const prov = (w.provinces || []).find((p) => p.id === pid);
      for (const hid of prov?.holdingIds || []) infectedBurgIds.add(hid);
    }
  }

  // Group paid Court Scholars & realm effective masteries
  const charsByRealm = new Map<string, Character[]>();
  for (const c of w.characters || []) {
    if (c.isAlive === false || !c.realmId) continue;
    const arr = charsByRealm.get(c.realmId) || [];
    arr.push(c);
    charsByRealm.set(c.realmId, arr);
  }
  const masteryByRealm = new Map<string, ReturnType<typeof getRealmEffectiveMasteries>>();
  for (const r of w.realms || []) {
    masteryByRealm.set(r.id, getRealmEffectiveMasteries(r, w, charsByRealm.get(r.id)));
  }
  const scholarsByBurg = new Map<string, number>();
  for (const s of w.courtScholars || []) {
    if (s.unpaidYears < 1 && s.loyalty >= 30) {
      scholarsByBurg.set(s.homeBurgId, (scholarsByBurg.get(s.homeBurgId) || 0) + (s.learning || 12));
    }
  }

  // Precompute which realms have experienced Bombard breaches or have Bombards
  const bombardBreachNearBurg = new Set<string>();
  for (const b of burgs) {
    if (b.lastBombardBreachYear !== undefined && w.currentYear - b.lastBombardBreachYear <= 25) {
      bombardBreachNearBurg.add(b.id);
      for (const edge of adj.get(b.id) || []) {
        bombardBreachNearBurg.add(edge.neighborId);
        for (const edge2 of adj.get(edge.neighborId) || []) {
          bombardBreachNearBurg.add(edge2.neighborId);
        }
      }
    }
  }

  const marketsMap = w.economy?.burgMarkets || w.burgMarkets || {};
  const rng = new PRNG(`tech_${w.settings?.seed || 'world'}_${w.currentYear}_${w.month || 1}`);

  // Foreign espionage check by realms with Spymaster / cipher_clerk
  for (const realm of w.realms || []) {
    if (realm.countyIds.length === 0) continue;
    const eff = masteryByRealm.get(realm.id);
    if (eff?.has('cipher_clerk') || eff?.has('nightwatch_spymaster') || eff?.has('sovereign_of_whispers')) {
      for (const [techId, fm] of Object.entries(ts.firstMoverByTech)) {
        if (fm.realmId !== realm.id && fm.monopolyUntilYear > w.currentYear) {
          const targetRealm = realmById.get(fm.realmId);
          const targetEff = targetRealm ? masteryByRealm.get(targetRealm.id) : null;
          const patronShield =
            (targetEff?.has('royal_academy_patron') ? 0.45 : 1.0) *
            (targetEff?.has('nightwatch_spymaster') ? 0.55 : 1.0) *
            (targetEff?.has('sovereign_of_whispers') ? 0.5 : 1.0) *
            (targetEff?.has('enlightened_polymath_rex') ? 0.65 : 1.0);
          const atkSpyMult =
            1 +
            (eff?.has('nightwatch_spymaster') ? 0.85 * eff.strength('nightwatch_spymaster') : 0) +
            (eff?.has('sovereign_of_whispers') ? 0.65 * eff.strength('sovereign_of_whispers') : 0);
          if (rng.next() < 0.08 * atkSpyMult * patronShield * quarterSteps) {
            leakGuildSecretToRealm(techId, realm.id, w);
          }
        }
      }
    }
  }

  const newlyAdoptedThisTick: { burg: Burg; tech: TechDefinition; realm?: Realm; isFirst: boolean }[] = [];

  for (const burg of burgs) {
    if ((burg.population || 0) <= 0) continue;
    const adopted = new Set<string>(burg.adoptedTechIds || []);
    const realm = burg.stateId ? realmById.get(burg.stateId) : undefined;
    const market = marketsMap[burg.id];
    const culture = cultureById.get(burg.cultureId || realm?.cultureId || realm?.culture || '');
    const religion = religionById.get(burg.religionId || realm?.religionId || realm?.religion || '');
    const eff = realm ? masteryByRealm.get(realm.id) : undefined;
    const scholarLearn = scholarsByBurg.get(burg.id) || 0;

    // 1. SPATIAL DIFFUSION FROM ADJACENT TRADE BURGS
    const neighbors = adj.get(burg.id) || [];
    const diffusedBoostByTech = new Map<string, number>();

    for (const edge of neighbors) {
      const nb = burgById.get(edge.neighborId);
      if (!nb?.adoptedTechIds?.length) continue;

      const sameRealm = Boolean(burg.stateId && burg.stateId === nb.stateId);
      const nbRealm = nb.stateId ? realmById.get(nb.stateId) : undefined;
      const embargoed =
        !sameRealm &&
        realm &&
        nbRealm &&
        (realm.embargoedRealmIds?.includes(nbRealm.id) || nbRealm.embargoedRealmIds?.includes(realm.id));
      if (embargoed) continue;

      const hasPress = nb.adoptedTechIds.includes('moveable_type_press');
      const pressCensored = Boolean(nbRealm?.realmLaws?.censorship || realm?.realmLaws?.censorship);
      const pressMult = hasPress ? (pressCensored ? 1.03 : 1.2) : 1.0;
      const carvelMult = edge.isMaritime && nb.adoptedTechIds.includes('carvel_rigged_hulls') ? 1.08 : 1.0;

      for (const tid of nb.adoptedTechIds) {
        if (adopted.has(tid)) continue;
        const tdef = TECH_BY_ID[tid];
        if (!tdef) continue;

        // First-Mover Guild Secret gate (secrets diffuse very slowly across decades)
        const secretFactor = isSecretUnlockedForRealm(tid, burg.stateId, w) ? 1.0 : 0.05;
        const baseFlow = (sameRealm ? 0.42 : 0.18) * pressMult * carvelMult * secretFactor;
        diffusedBoostByTech.set(tid, Math.max(diffusedBoostByTech.get(tid) || 0, baseFlow));
      }
    }

    // 2. ACTIVE RESEARCH SELECTION (up to 2 concurrent active projects per settlement)
    const dev = burg.developmentLevel || 25;
    const popFactor = Math.min(1.6, 0.55 + Math.log10(Math.max(100, burg.population || 300)) * 0.25);
    const devFactor = Math.min(1.5, 0.5 + dev / 75);
    const scholarBonus = scholarLearn > 0 ? 1 + Math.min(0.65, scholarLearn / 30) : 1.0;
    const masteryBonus =
      (eff?.has('archival_polymath') ? 1.15 : 1.0) *
      (eff?.has('scriptorium_abbot') ? 1.12 : 1.0) *
      (eff?.has('enlightened_polymath_rex') ? 1.25 : 1.0) *
      (adopted.has('cathedral_schools_law') ? 1.1 : 1.0) *
      (adopted.has('guild_charter_universities') ? 1.25 : 1.0) *
      (adopted.has('moveable_type_press') ? 1.15 : 1.0);
    const devastationPenalty = (burg.devastation || 0) > 25 ? Math.max(0.25, 1 - (burg.devastation || 0) / 110) : 1.0;

    // Iron shortage checks for Blast Furnace urgency
    const ironMkt = market?.markets?.Iron;
    const ironShortage =
      Boolean(ironMkt && ((ironMkt.throughputRate ?? 1) < 0.72 || ironMkt.currentPrice > ironMkt.basePrice * 1.35));

    const eligibleTechs: { def: TechDefinition; score: number; diffusionBase: number }[] = [];

    for (const def of TECH_CATALOG) {
      if (adopted.has(def.id)) continue;

      // Prerequisites check
      const prereqsMet = def.prerequisiteTechIds.every((pid) => adopted.has(pid));
      if (!prereqsMet) continue;

      // Trace Italienne Necessity Trigger: 0.0x until bombards adopted in realm OR bombard breach within 2 hops
      if (def.id === 'trace_italienne_bastions') {
        const realmHasBombards = Boolean(
          realm && (adopted.has('corved_bombards') || realmHasTech(realm.id, 'corved_bombards', w, burgs))
        );
        const necessityTriggered = bombardBreachNearBurg.has(burg.id) || Boolean(burg.lastBombardBreachYear);
        if (!realmHasBombards && !necessityTriggered) {
          continue;
        }
      }

      // Check sustained raw material access (defeats Day-1 Seed Commodity Trap!)
      const existingProg = burg.innovationProgress?.[def.id];
      const diffusionBase = diffusedBoostByTech.get(def.id) || 0;
      const materialsReady =
        def.requiredGoods.length === 0 ||
        def.requiredGoods.every((rg) => hasSustainedMaterialAccess(market, rg.commodity, rg.minSupply));

      // Can advance purely via diffusion if >= tier 1 or already started, else requires materials
      if (!materialsReady && diffusionBase <= 0 && !existingProg) continue;

      const affinity = computeCulturalTechAffinity(burg, def, culture, religion, realm);
      let necessityMult = 1.0;
      if (def.id === 'lazaretto_quarantines' && (infectedBurgIds.has(burg.id) || (burg.population || 0) > 4000)) {
        necessityMult = 2.1;
      } else if (def.id === 'blast_furnace_coke' && ironShortage) {
        necessityMult = 1.65;
      } else if (def.id === 'trace_italienne_bastions' && bombardBreachNearBurg.has(burg.id)) {
        necessityMult = 2.4;
      }

      const tierDiv = def.tier === 1 ? 1.25 : def.tier === 2 ? 1.7 : def.tier === 3 ? 2.3 : 3.0;
      const score =
        ((materialsReady ? 6.0 : 1.1) + diffusionBase * 0.95) *
        affinity *
        necessityMult *
        popFactor *
        devFactor /
        tierDiv;

      eligibleTechs.push({ def, score, diffusionBase });
    }

    eligibleTechs.sort((a, b) => b.score - a.score);
    const maxConcurrentProjects = dev >= 55 || adopted.has('guild_charter_universities') ? 2 : 1;
    const activeBatch = eligibleTechs.slice(0, maxConcurrentProjects);

    for (const item of activeBatch) {
      const { def, diffusionBase } = item;
      const prev = burg.innovationProgress?.[def.id] || {
        techId: def.id,
        progress: 0,
        startedYear: w.currentYear,
      };

      const materialsReady =
        def.requiredGoods.length === 0 ||
        def.requiredGoods.every((rg) => hasSustainedMaterialAccess(market, rg.commodity, rg.minSupply));
      const consumedOk = materialsReady ? consumeQuarterlyResearchInputs(market, def) : false;

      const researchGain = materialsReady && consumedOk
        ? (item.score * 0.07 + (diffusionBase > 0 ? diffusionBase * 0.08 : 0)) * scholarBonus * masteryBonus * devastationPenalty * quarterSteps
        : diffusionBase * 0.12 * masteryBonus * devastationPenalty * quarterSteps;

      prev.progress = Math.min(100, Math.round((prev.progress + Math.max(0.03, researchGain)) * 10) / 10);
      if (!burg.innovationProgress) burg.innovationProgress = {};
      burg.innovationProgress[def.id] = prev;

      if (prev.progress >= 100) {
        adopted.add(def.id);
        burg.adoptedTechIds = Array.from(adopted);
        delete burg.innovationProgress[def.id];

        let isFirst = false;
        if (def.tier >= 2 && !ts.firstMoverByTech[def.id] && realm) {
          isFirst = true;
          ts.firstMoverByTech[def.id] = {
            realmId: realm.id,
            burgId: burg.id,
            year: w.currentYear,
            monopolyUntilYear: w.currentYear + (def.tier >= 4 ? 24 : 16),
          };
        }

        // Adoption side-effects (Blast Furnace brief Luddite unrest; Moveable Press social tension)
        if (def.id === 'blast_furnace_coke' && burg.lastBlastFurnaceUnrestYear !== w.currentYear) {
          burg.lastBlastFurnaceUnrestYear = w.currentYear;
          burg.unrest = Math.min(100, (burg.unrest || 0) + 8);
        }
        if (def.id === 'moveable_type_press') {
          if (realm?.realmLaws?.censorship) {
            burg.censorshipUnrestScore = Math.min(35, (burg.censorshipUnrestScore || 0) + 10);
            burg.unrest = Math.min(100, (burg.unrest || 0) + 6);
          } else if (rng.next() < 0.32 && !burg.hasHeresy) {
            burg.hasHeresy = true;
            burg.heresyOriginYear = w.currentYear;
            burg.heresySectName = generateProceduralHeresySectName(w, burg, religion, w.currentYear);
          }
        }

        ts.discoveryLog.unshift({
          year: w.currentYear,
          techId: def.id,
          burgId: burg.id,
          realmId: realm?.id || '',
          isFirst,
        });
        if (ts.discoveryLog.length > 120) ts.discoveryLog.length = 120;

        newlyAdoptedThisTick.push({ burg, tech: def, realm, isFirst });
      }
    }

    // Ongoing Moveable-Type Press social consequences in adopted burgs
    if (adopted.has('moveable_type_press') && realm) {
      if (realm.realmLaws?.censorship) {
        // Crown censorship curbs heresy at cost of scholar/burgher resentment
        burg.unrest = Math.min(100, Math.round(((burg.unrest || 0) + 0.35 * quarterSteps) * 10) / 10);
      } else if (!burg.hasHeresy && rng.next() < 0.025 * quarterSteps) {
        burg.hasHeresy = true;
        burg.heresyOriginYear = w.currentYear;
        burg.heresySectName = generateProceduralHeresySectName(w, burg, religion, w.currentYear);
      }
    }
  }

  // Record notable historical breakthroughs (first movers or Tier 3-4 completions)
  if (!w.history) w.history = [];
  for (const entry of newlyAdoptedThisTick) {
    if (entry.isFirst || entry.tech.tier >= 3) {
      pushHistoricalEvent(w, {
        id: `hist_tech_${w.currentYear}_${entry.tech.id}_${entry.burg.id}`,
        year: w.currentYear,
        title: entry.isFirst
          ? `Guild Breakthrough: ${entry.tech.name}`
          : `${entry.burg.name} Adopts ${entry.tech.name}`,
        category: 'Diplomacy',
        description: entry.isFirst
          ? `Artisans and scholars of ${entry.burg.name} (${entry.realm?.name || 'Independent'}) pioneered ${entry.tech.name}, securing a temporary Guild Secret monopoly.`
          : `${entry.burg.name} successfully adopted ${entry.tech.name}: ${entry.tech.summary}`,
        realmId: entry.realm?.id,
      });
    }
  }
}
