import type { Burg, BurgMine, HistoricalEvent, MineGrade, WorldCell, WorldState } from '../types/world';
import type { CommodityType } from '../types/economy';
import { recordRealmBudgetExtra } from './economyEngine';
import { hasBurgTech } from './techEngine';
import { getRealmEffectiveMasteries } from './lifestyleEngine';
import { worldRand } from './proceduralDepthCore';

export const MINABLE_COMMODITIES: readonly CommodityType[] = [
  'Iron',
  'Copper',
  'Tin',
  'Lead',
  'Coal',
  'Salt',
  'Sulfur',
  'Saltpeter',
  'Alchemical Mercury',
  'Stone',
  'Marble',
  'Quarried Slate',
  'Silver',
  'Gold',
  'Gems',
  'Amber',
  'Clay & Pottery',
] as const;

export interface BiomeClimateHabitability {
  habitabilityMult: number;
  popMultiplier: number;
  capMultiplier: number;
  isRareOutpost: boolean;
  reason: string;
}

/**
 * Ensures harsh biomes (Glacial Tundra, Scorched Desert, Boreal Taiga, extreme alpine peaks)
 * carry realistically sparse populations and carrying capacities relative to temperate valleys,
 * allowing only rare (~4.5%) maritime fjord or mineral-boom exceptions.
 */
export function computeBiomeClimateHabitability(
  cell?: Partial<WorldCell> | null,
  seedHint = 0
): BiomeClimateHabitability {
  if (!cell) {
    return {
      habitabilityMult: 1.0,
      popMultiplier: 1.0,
      capMultiplier: 1.0,
      isRareOutpost: false,
      reason: 'Standard agricultural hinterland',
    };
  }

  const biome = cell.biome || 'Temperate Forest';
  const temp = cell.temperature ?? 0.52;
  const moist = cell.moisture ?? 0.5;
  const elev = cell.elevation ?? 0.35;
  const isCoast = Boolean(cell.isCoast);
  const isRiver = Boolean(cell.isRiver);

  // Deterministic pseudo-random roll in [0, 1) from cell coordinates + hint for rare exceptions
  const rawHash = Math.abs(
    Math.sin((cell.x ?? 17) * 12.9898 + (cell.y ?? 31) * 78.233 + (cell.index ?? 1) * 0.618 + seedHint * 1.37) *
      43758.5453
  );
  const rareRoll = rawHash - Math.floor(rawHash);
  const isRareOutpost = rareRoll < 0.045 && (isCoast || isRiver || elev >= 0.52);

  let base = 1.0;
  let reason = 'Temperate arable country';

  if (biome === 'Glacial Tundra' || temp < 0.16) {
    base = isRareOutpost ? (isCoast ? 0.52 : 0.44) : isCoast ? 0.24 : isRiver ? 0.20 : 0.14;
    reason = isRareOutpost
      ? 'Sheltered geothermal or ice-free maritime anchorage'
      : 'Permafrost and short frost-bound growing seasons';
  } else if (biome === 'Boreal Taiga' || temp < 0.30) {
    base = isRareOutpost ? 0.62 : isCoast || isRiver ? 0.48 : 0.36;
    reason = isRareOutpost
      ? 'Prosperous timber-and-fur river entrepôt'
      : 'Subarctic pine frontier with brief summers';
  } else if (biome === 'Scorched Desert' || (temp > 0.78 && moist < 0.24)) {
    base = isRareOutpost ? 0.58 : isRiver ? 0.48 : isCoast ? 0.32 : 0.18;
    reason = isRiver
      ? 'Alluvial irrigation strip across arid wastes'
      : isRareOutpost
      ? 'Rich caravan oasis and mineral basin'
      : 'Hyper-arid dunes and scarce water';
  } else if (biome === 'Misty Wetland') {
    base = isCoast || isRiver ? 0.64 : 0.52;
    reason = 'Waterlogged fens constraining plowland';
  } else if (biome === 'Arid Savanna') {
    base = isRiver || isCoast ? 0.76 : 0.58;
    reason = 'Seasonal pastoral savanna';
  } else if (biome === 'Tropical Rainforest') {
    base = isCoast || isRiver ? 0.78 : 0.62;
    reason = 'Dense equatorial canopy and leached soils';
  } else if (biome === 'Steppe Grassland') {
    base = isRiver ? 1.08 : isCoast ? 1.0 : 0.86;
    reason = isRiver ? 'Fertile riverine steppe plains' : 'Open semi-arid grazing steppe';
  } else if (biome === 'Temperate Forest') {
    base = isRiver || isCoast ? 1.22 : 1.05;
    reason = isRiver || isCoast ? 'Temperate river valley & maritime loam' : 'Productive temperate woodland & clears';
  }

  // Altitude frost/slope penalty
  let altMult = 1.0;
  if (elev >= 0.74) altMult = 0.48;
  else if (elev >= 0.60) altMult = 0.68;
  else if (elev >= 0.48) altMult = 0.86;

  // Mild thermal sweet-spot bonus
  const thermalBonus = temp >= 0.42 && temp <= 0.68 ? 1.06 : 1.0;

  const habitabilityMult = Math.max(0.12, Math.min(1.38, base * altMult * thermalBonus));
  const popMultiplier = Number(habitabilityMult.toFixed(3));
  const capMultiplier = Number(Math.max(0.15, Math.min(1.35, habitabilityMult * 0.98)).toFixed(3));

  return {
    habitabilityMult: popMultiplier,
    popMultiplier,
    capMultiplier,
    isRareOutpost,
    reason,
  };
}

interface DepositSpec {
  commodity: CommodityType;
  weight: number;
  baseOutput: number;
  devBonusYr: number;
  royaltyPerUnit: number;
  popDraw: number;
  minersPerUnit: number;
  hazard: number;
  inputsRequired: CommodityType[];
  prefixes: string[];
  nouns: string[];
  extractionMethod: NonNullable<BurgMine['extractionMethod']>;
  byproductCommodity?: CommodityType;
  byproductRatio?: number;
  specialtyTrait?: string;
}

const DEPOSIT_CATALOG: Record<string, DepositSpec> = {
  Iron: {
    commodity: 'Iron',
    weight: 10,
    baseOutput: 24,
    devBonusYr: 0.34,
    royaltyPerUnit: 0.32,
    popDraw: 420,
    minersPerUnit: 14,
    hazard: 0.22,
    inputsRequired: ['Timber', 'Coal'],
    prefixes: ['Red', 'Black', 'Crag', 'Hammer', 'Fell', 'Grim'],
    nouns: ['Ironworks', 'Adit', 'Ore-Pits', 'Smeltworks', 'Drift'],
    extractionMethod: 'Deep Shaft',
    byproductCommodity: 'Coal',
    byproductRatio: 0.16,
    specialtyTrait: 'Blackband Ironstone Seam',
  },
  Coal: {
    commodity: 'Coal',
    weight: 8,
    baseOutput: 26,
    devBonusYr: 0.28,
    royaltyPerUnit: 0.26,
    popDraw: 360,
    minersPerUnit: 16,
    hazard: 0.42,
    inputsRequired: ['Timber', 'Beeswax Candles'],
    prefixes: ['Soot', 'Deep', 'Ashen', 'Seam', 'Cinder', 'Dusk'],
    nouns: ['Colliery', 'Coal-Pits', 'Seam', 'Drift', 'Gallery'],
    extractionMethod: 'Deep Shaft',
    byproductCommodity: 'Saltpeter',
    byproductRatio: 0.14,
    specialtyTrait: 'Waterwheel Sough',
  },
  Copper: {
    commodity: 'Copper',
    weight: 7,
    baseOutput: 19,
    devBonusYr: 0.30,
    royaltyPerUnit: 0.36,
    popDraw: 340,
    minersPerUnit: 12,
    hazard: 0.24,
    inputsRequired: ['Timber', 'Tools & Ironware'],
    prefixes: ['Verdigris', 'Green', 'Bright', 'Copper', 'Sunken', 'Ridge'],
    nouns: ['Workings', 'Lode', 'Shaft', 'Mine'],
    extractionMethod: 'Deep Shaft',
    byproductCommodity: 'Sulfur',
    byproductRatio: 0.22,
    specialtyTrait: 'Chalcopyrite Roasting Lode',
  },
  Tin: {
    commodity: 'Tin',
    weight: 5,
    baseOutput: 15,
    devBonusYr: 0.26,
    royaltyPerUnit: 0.38,
    popDraw: 260,
    minersPerUnit: 11,
    hazard: 0.28,
    inputsRequired: ['Timber', 'Rope & Cordage'],
    prefixes: ['Grey', 'Stannic', 'Moor', 'Cold', 'Stream'],
    nouns: ['Tin-Streamers', 'Mine', 'Galleries', 'Lode'],
    extractionMethod: 'Alluvial Placer',
    byproductCommodity: 'Copper',
    byproductRatio: 0.18,
    specialtyTrait: 'Royal Stannary Stream',
  },
  Lead: {
    commodity: 'Lead',
    weight: 5,
    baseOutput: 16,
    devBonusYr: 0.20,
    royaltyPerUnit: 0.28,
    popDraw: 220,
    minersPerUnit: 10,
    hazard: 0.32,
    inputsRequired: ['Timber', 'Rope & Cordage'],
    prefixes: ['Heavy', 'Bleak', 'Dull', 'Stony', 'Sinking'],
    nouns: ['Lead-Pits', 'Sough', 'Workings', 'Shaft'],
    extractionMethod: 'Deep Shaft',
    byproductCommodity: 'Silver',
    byproductRatio: 0.24,
    specialtyTrait: 'Silver-Lead Cupellation',
  },
  Salt: {
    commodity: 'Salt',
    weight: 8,
    baseOutput: 25,
    devBonusYr: 0.32,
    royaltyPerUnit: 0.35,
    popDraw: 380,
    minersPerUnit: 12,
    hazard: 0.14,
    inputsRequired: ['Timber', 'Tools & Ironware'],
    prefixes: ['Brine', 'White', 'Crystal', 'Rock', 'Old'],
    nouns: ['Salt-Pans', 'Brine-Well', 'Saltworks', 'Galleries'],
    extractionMethod: 'Brine Pan',
    specialtyTrait: 'Hearth & Solar Evaporators',
  },
  Stone: {
    commodity: 'Stone',
    weight: 11,
    baseOutput: 30,
    devBonusYr: 0.24,
    royaltyPerUnit: 0.20,
    popDraw: 280,
    minersPerUnit: 11,
    hazard: 0.16,
    inputsRequired: ['Rope & Cordage', 'Tools & Ironware'],
    prefixes: ['Granite', 'Ashlar', 'High', 'Split', 'Crown'],
    nouns: ['Quarry', 'Masonry-Pit', 'Cuttings', 'Shelf'],
    extractionMethod: 'Open Quarry',
    specialtyTrait: 'Ashlar Dressing Terraces',
  },
  Marble: {
    commodity: 'Marble',
    weight: 4,
    baseOutput: 14,
    devBonusYr: 0.42,
    royaltyPerUnit: 0.65,
    popDraw: 390,
    minersPerUnit: 14,
    hazard: 0.20,
    inputsRequired: ['Tools & Ironware', 'Rope & Cordage'],
    prefixes: ['Ivory', 'Veined', 'Parian', 'White', 'Rose'],
    nouns: ['Marble-Quarry', 'Terraces', 'Cuttings'],
    extractionMethod: 'Open Quarry',
    byproductCommodity: 'Stone',
    byproductRatio: 0.28,
    specialtyTrait: 'Parian Chisel Benches',
  },
  'Quarried Slate': {
    commodity: 'Quarried Slate',
    weight: 6,
    baseOutput: 22,
    devBonusYr: 0.22,
    royaltyPerUnit: 0.24,
    popDraw: 240,
    minersPerUnit: 11,
    hazard: 0.18,
    inputsRequired: ['Tools & Ironware', 'Rope & Cordage'],
    prefixes: ['Blue', 'Shale', 'Ridge', 'Cleaved', 'Rain'],
    nouns: ['Slate-Quarry', 'Ledges', 'Workings'],
    extractionMethod: 'Open Quarry',
    specialtyTrait: 'Split-Cleavage Ledges',
  },
  'Clay & Pottery': {
    commodity: 'Clay & Pottery',
    weight: 6,
    baseOutput: 24,
    devBonusYr: 0.22,
    royaltyPerUnit: 0.22,
    popDraw: 250,
    minersPerUnit: 10,
    hazard: 0.08,
    inputsRequired: ['Timber', 'Coal'],
    prefixes: ['Ochre', 'Riverbank', 'Red', 'Alluvial', 'Marl'],
    nouns: ['Clay-Pits', 'Marl-Beds', 'Kiln-Diggings', 'Workings'],
    extractionMethod: 'Open Quarry',
    byproductCommodity: 'Stone',
    byproductRatio: 0.15,
    specialtyTrait: 'Alluvial Marl Pits',
  },
  Silver: {
    commodity: 'Silver',
    weight: 3,
    baseOutput: 12,
    devBonusYr: 0.56,
    royaltyPerUnit: 1.25,
    popDraw: 720,
    minersPerUnit: 20,
    hazard: 0.34,
    inputsRequired: ['Tools & Ironware', 'Timber', 'Beeswax Candles'],
    prefixes: ['Moon', 'Pale', 'Frost', 'Argental', 'Star', 'Deep'],
    nouns: ['Silver-Lode', 'Mint-Shaft', 'Adit', 'Vein'],
    extractionMethod: 'Deep Shaft',
    byproductCommodity: 'Lead',
    byproductRatio: 0.28,
    specialtyTrait: 'Galena Cupellation Adit',
  },
  Gold: {
    commodity: 'Gold',
    weight: 2,
    baseOutput: 9,
    devBonusYr: 0.72,
    royaltyPerUnit: 1.95,
    popDraw: 950,
    minersPerUnit: 24,
    hazard: 0.38,
    inputsRequired: ['Tools & Ironware', 'Alchemical Mercury', 'Timber'],
    prefixes: ['Aurelian', 'Sun', 'Gilded', 'Crown', 'Yellow', 'Placer'],
    nouns: ['Gold-Reef', 'Royal Lode', 'Diggings', 'Vein'],
    extractionMethod: 'Deep Shaft',
    byproductCommodity: 'Silver',
    byproductRatio: 0.20,
    specialtyTrait: 'Cinnabar-Ready Reef',
  },
  Gems: {
    commodity: 'Gems',
    weight: 2,
    baseOutput: 8,
    devBonusYr: 0.48,
    royaltyPerUnit: 1.45,
    popDraw: 520,
    minersPerUnit: 16,
    hazard: 0.36,
    inputsRequired: ['Beeswax Candles', 'Tools & Ironware'],
    prefixes: ['Garnet', 'Beryl', 'Sapphire', 'Cleft', 'Jewel'],
    nouns: ['Gem-Pipes', 'Cavern', 'Diggings', 'Vaults'],
    extractionMethod: 'Deep Shaft',
    specialtyTrait: 'Pegmatite Cavern Pipes',
  },
  Amber: {
    commodity: 'Amber',
    weight: 3,
    baseOutput: 12,
    devBonusYr: 0.30,
    royaltyPerUnit: 0.72,
    popDraw: 290,
    minersPerUnit: 10,
    hazard: 0.10,
    inputsRequired: ['Rope & Cordage'],
    prefixes: ['Tide', 'Resin', 'Pine', 'Baltic', 'Golden'],
    nouns: ['Amber-Shoals', 'Sea-Diggings', 'Dredge'],
    extractionMethod: 'Tidal Dredge',
    specialtyTrait: 'Tidal Resin Dredge',
  },
  Sulfur: {
    commodity: 'Sulfur',
    weight: 3,
    baseOutput: 14,
    devBonusYr: 0.24,
    royaltyPerUnit: 0.44,
    popDraw: 250,
    minersPerUnit: 12,
    hazard: 0.45,
    inputsRequired: ['Tools & Ironware', 'Timber'],
    prefixes: ['Brimstone', 'Fuming', 'Yellow', 'Cinder', 'Sulfur'],
    nouns: ['Fumaroles', 'Pits', 'Vents', 'Mine'],
    extractionMethod: 'Fumarole Pit',
    byproductCommodity: 'Saltpeter',
    byproductRatio: 0.20,
    specialtyTrait: 'Volcanic Brimstone Vents',
  },
  Saltpeter: {
    commodity: 'Saltpeter',
    weight: 3,
    baseOutput: 13,
    devBonusYr: 0.26,
    royaltyPerUnit: 0.48,
    popDraw: 240,
    minersPerUnit: 11,
    hazard: 0.24,
    inputsRequired: ['Timber', 'Tools & Ironware'],
    prefixes: ['Nitre', 'Cavern', 'Dry', 'Saltpetre', 'Lime'],
    nouns: ['Nitre-Caves', 'Saltpeter-Works', 'Beds'],
    extractionMethod: 'Open Quarry',
    specialtyTrait: 'Cavern Nitre-Beds',
  },
  'Alchemical Mercury': {
    commodity: 'Alchemical Mercury',
    weight: 1.5,
    baseOutput: 7,
    devBonusYr: 0.36,
    royaltyPerUnit: 1.15,
    popDraw: 310,
    minersPerUnit: 14,
    hazard: 0.55,
    inputsRequired: ['Beeswax Candles', 'Timber'],
    prefixes: ['Cinnabar', 'Quicksilver', 'Scarlet', 'Fuming'],
    nouns: ['Cinnabar-Vault', 'Retorts', 'Deep Adit'],
    extractionMethod: 'Deep Shaft',
    byproductCommodity: 'Sulfur',
    byproductRatio: 0.25,
    specialtyTrait: 'Cinnabar Retort Vein',
  },
};

function gradeMultiplier(grade: MineGrade): number {
  if (grade === 'Imperial Motherlode') return 1.85;
  if (grade === 'Rich Lode') return 1.4;
  if (grade === 'Deep Vein') return 1.1;
  return 0.8;
}

/**
 * Deterministically assigns geographic mines & quarries based on cell geology, elevation,
 * climate, coastline, and exported trade goods.
 */
export function deriveGeographicMinesForBurg(
  burg: Pick<Burg, 'id' | 'name' | 'type' | 'isCapital' | 'exports' | 'settlementSite'>,
  cell: Partial<WorldCell> | undefined,
  prngNext: () => number
): BurgMine[] {
  const elev = cell?.elevation ?? 0.35;
  const temp = cell?.temperature ?? 0.52;
  const moist = cell?.moisture ?? 0.50;
  const biome = cell?.biome || 'Temperate Forest';
  const relief = cell?.reliefType;
  const isCoast = Boolean(cell?.isCoast);
  const isRiver = Boolean(cell?.isRiver);
  const isMountain = relief === 'mountain' || elev >= 0.58;
  const isHill = relief === 'hill' || relief === 'plateau' || (elev >= 0.42 && elev < 0.58);
  const isDesert = biome === 'Scorched Desert' || biome === 'Arid Savanna';
  const isCold = biome === 'Glacial Tundra' || biome === 'Boreal Taiga' || temp < 0.30;

  // Determine probability of mineral endowments based on geography
  let baseMineChance = 0.22;
  if (isMountain) baseMineChance = 0.88;
  else if (isHill) baseMineChance = 0.64;
  else if (burg.type === 'Border Fortress' || burg.type === 'Mountain Hamlet') baseMineChance = 0.74;
  else if (isCoast && (isCold || isDesert)) baseMineChance = 0.52;
  else if (isDesert) baseMineChance = 0.44;
  else if (burg.isCapital) baseMineChance = 0.46;

  // If settlement already exports a minable good, guarantee its corresponding mine exists
  const exportedMinables = (burg.exports || []).filter((g): g is CommodityType =>
    (MINABLE_COMMODITIES as readonly string[]).includes(g)
  );

  if (exportedMinables.length === 0 && prngNext() > baseMineChance) {
    return [];
  }

  // Score eligible minerals by local geology
  const candidates: Array<{ commodity: CommodityType; weight: number }> = [];
  const push = (commodity: CommodityType, weight: number) => {
    if (weight > 0) candidates.push({ commodity, weight });
  };

  if (isMountain) {
    push('Iron', 14);
    push('Copper', 10);
    push('Stone', 10);
    push('Quarried Slate', 9);
    push('Silver', 6.5);
    push('Lead', 7);
    push('Tin', 6);
    push('Gold', elev >= 0.68 ? 4.5 : 2.5);
    push('Gems', elev >= 0.65 ? 4.0 : 2.0);
    push('Coal', 7);
    push('Marble', temp > 0.38 ? 5 : 2);
    push('Sulfur', elev >= 0.72 ? 4.5 : 1.5);
    push('Alchemical Mercury', elev >= 0.66 ? 2.5 : 0.8);
  } else if (isHill) {
    push('Iron', 12);
    push('Coal', 11);
    push('Stone', 12);
    push('Quarried Slate', 9);
    push('Copper', 7);
    push('Tin', 6);
    push('Lead', 5);
    push('Marble', temp > 0.40 ? 5.5 : 2);
    push('Saltpeter', 4);
    push('Silver', 2.4);
    push('Gold', 1.3);
  } else {
    // Lowlands, coast, desert, cold shores, river basins
    if (isCoast || isDesert) push('Salt', 14);
    if (isCoast && (isCold || biome === 'Temperate Forest')) push('Amber', 11);
    if (isRiver || biome === 'Misty Wetland' || moist > 0.54) push('Clay & Pottery', 11);
    if (isRiver) push('Tin', 4.5);
    if (isDesert) {
      push('Saltpeter', 9);
      push('Sulfur', 6);
      push('Gems', 4.5);
      push('Gold', isRiver ? 3.8 : 2.2);
      push('Copper', 5.5);
    }
    if (moist > 0.45 && elev > 0.28) push('Coal', 6.5);
    push('Stone', 7);
    if (isRiver && elev > 0.34) push('Gold', 2.4);
    if (burg.isCapital || burg.type === 'Royal Metropolis') {
      push('Iron', 5);
      push('Coal', 4.5);
      push('Marble', 3.5);
    }
  }

  // Ensure any exported minable commodity is represented first
  const chosenCommodities: CommodityType[] = [];
  for (const exp of exportedMinables) {
    if (!chosenCommodities.includes(exp) && DEPOSIT_CATALOG[exp]) {
      chosenCommodities.push(exp);
    }
  }

  const maxMines = isMountain
    ? burg.isCapital || burg.type === 'Royal Metropolis' || prngNext() < 0.20
      ? 3
      : prngNext() < 0.45
      ? 2
      : 1
    : isHill
    ? prngNext() < 0.32
      ? 2
      : 1
    : burg.isCapital && prngNext() < 0.22
    ? 2
    : 1;
  let guard = 0;
  while (chosenCommodities.length < maxMines && candidates.length > 0 && guard < 12) {
    guard++;
    const totalWeight = candidates.reduce((s, c) => s + c.weight, 0);
    if (totalWeight <= 0) break;
    let roll = prngNext() * totalWeight;
    let picked: CommodityType | null = null;
    for (const c of candidates) {
      roll -= c.weight;
      if (roll <= 0) {
        picked = c.commodity;
        break;
      }
    }
    if (picked && !chosenCommodities.includes(picked)) {
      chosenCommodities.push(picked);
    }
  }

  const mines: BurgMine[] = [];
  chosenCommodities.forEach((commodity, idx) => {
    const spec = DEPOSIT_CATALOG[commodity];
    if (!spec) return;

    const qualityRoll = prngNext() + (isMountain ? 0.14 : isHill ? 0.06 : 0) + (burg.isCapital ? 0.05 : 0);
    const grade: MineGrade =
      qualityRoll > 1.02
        ? 'Imperial Motherlode'
        : qualityRoll > 0.78
        ? 'Rich Lode'
        : qualityRoll > 0.42
        ? 'Deep Vein'
        : 'Surface Seam';

    const gMult = gradeMultiplier(grade);
    const monthlyOutput = Math.max(4, Math.round(spec.baseOutput * gMult * (0.88 + prngNext() * 0.24)));
    const reservesRemaining = Math.round((grade === 'Imperial Motherlode' ? 88 : 62) + prngNext() * 34);
    const yearlyDepletionRate = Number(
      Math.max(0.25, (grade === 'Surface Seam' ? 0.95 : grade === 'Imperial Motherlode' ? 0.42 : 0.65) * (0.85 + prngNext() * 0.3)).toFixed(2)
    );
    const prefix = spec.prefixes[Math.floor(prngNext() * spec.prefixes.length)] || 'Crown';
    const noun = spec.nouns[Math.floor(prngNext() * spec.nouns.length)] || 'Mine';
    const cleanRoot = burg.name.split(/\s+/)[0] || burg.name;
    const extractionMethod =
      commodity === 'Gold' && isRiver && !isMountain
        ? 'Alluvial Placer'
        : spec.extractionMethod;
    const byproductOutput =
      spec.byproductCommodity && spec.byproductRatio
        ? Math.max(1, Number((monthlyOutput * spec.byproductRatio).toFixed(1)))
        : undefined;

    mines.push({
      id: `mine_${burg.id}_${idx}_${commodity.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
      name: `${cleanRoot} ${prefix} ${noun}`,
      commodity,
      grade,
      monthlyOutput,
      reservesRemaining: Math.min(100, reservesRemaining),
      yearlyDepletionRate,
      inputsRequired: [...spec.inputsRequired],
      devBonusYr: Number((spec.devBonusYr * gMult).toFixed(2)),
      royaltyGoldMo: Number((monthlyOutput * spec.royaltyPerUnit).toFixed(1)),
      populationDrawBonus: Math.round(spec.popDraw * gMult),
      minersCount: Math.round(monthlyOutput * spec.minersPerUnit),
      hazardLevel: Number(Math.min(0.85, spec.hazard * (grade === 'Deep Vein' || grade === 'Imperial Motherlode' ? 1.15 : 0.85)).toFixed(2)),
      exhausted: false,
      extractionMethod,
      byproductCommodity: spec.byproductCommodity,
      byproductOutput,
      specialtyTrait: spec.specialtyTrait,
    });
  });

  return mines;
}

export interface BurgMiningSummary {
  activeMines: BurgMine[];
  productionByCommodity: Partial<Record<CommodityType, number>>;
  inputDemandByCommodity: Partial<Record<CommodityType, number>>;
  monthlyTaxBonus: number;
  devGrowthBonusYr: number;
  carryingCapMult: number;
  bullionMintMo: number;
  hasPreciousMetals: boolean;
}

export function getBurgMiningSummary(burg: Burg): BurgMiningSummary {
  const mines = (burg.mines || []).filter((m) => !m.exhausted && m.reservesRemaining > 0 && m.monthlyOutput > 0);
  if (mines.length === 0) {
    return {
      activeMines: [],
      productionByCommodity: {},
      inputDemandByCommodity: {},
      monthlyTaxBonus: 0,
      devGrowthBonusYr: 0,
      carryingCapMult: 1.0,
      bullionMintMo: 0,
      hasPreciousMetals: false,
    };
  }

  const productionByCommodity: Partial<Record<CommodityType, number>> = {};
  const inputDemandByCommodity: Partial<Record<CommodityType, number>> = {};
  let monthlyTaxBonus = 0;
  let devGrowthBonusYr = 0;
  let capBoost = 0;
  let bullionMintMo = 0;
  let hasPreciousMetals = false;
  const hasLocalMercury = mines.some((m) => m.commodity === 'Alchemical Mercury');

  for (const m of mines) {
    const reserveFactor = m.reservesRemaining < 18 ? 0.55 : 1.0;
    const effOut = Math.max(1, Math.round(m.monthlyOutput * reserveFactor));
    productionByCommodity[m.commodity] = (productionByCommodity[m.commodity] || 0) + effOut;
    const spec = DEPOSIT_CATALOG[m.commodity];
    const byComm = m.byproductCommodity || spec?.byproductCommodity;
    const byOut =
      m.byproductOutput ??
      (byComm && spec?.byproductRatio ? Math.max(1, Number((effOut * spec.byproductRatio).toFixed(1))) : 0);
    if (byComm && byOut > 0) {
      const scaledBy = Number((byOut * reserveFactor).toFixed(1));
      productionByCommodity[byComm] = Number(((productionByCommodity[byComm] || 0) + scaledBy).toFixed(1));
    }

    monthlyTaxBonus += m.royaltyGoldMo * reserveFactor;
    devGrowthBonusYr += m.devBonusYr * reserveFactor;
    capBoost += Math.min(0.24, m.populationDrawBonus / Math.max(2800, burg.population || 3000));

    if (m.commodity === 'Gold') {
      const mercuryBoost = hasLocalMercury ? 1.20 : 1.0;
      bullionMintMo += effOut * 0.85 * mercuryBoost;
      hasPreciousMetals = true;
    } else if (m.commodity === 'Silver' || byComm === 'Silver') {
      const silverUnits = m.commodity === 'Silver' ? effOut : byOut * reserveFactor;
      bullionMintMo += silverUnits * 0.45;
      hasPreciousMetals = true;
    }

    const inputUnits = Math.max(1, Math.round(effOut * 0.18));
    for (const inp of m.inputsRequired) {
      inputDemandByCommodity[inp] = (inputDemandByCommodity[inp] || 0) + inputUnits;
    }
  }

  return {
    activeMines: mines,
    productionByCommodity,
    inputDemandByCommodity,
    monthlyTaxBonus: Number(monthlyTaxBonus.toFixed(1)),
    devGrowthBonusYr: Number(Math.min(1.4, devGrowthBonusYr).toFixed(2)),
    carryingCapMult: Number(Math.min(1.42, 1.0 + capBoost).toFixed(3)),
    bullionMintMo: Number(bullionMintMo.toFixed(1)),
    hasPreciousMetals,
  };
}

/**
 * Annual mining consequences:
 * - Tools & Ironware / Timber shortages throttle active mine extraction
 * - Reserves gradually deplete; exhausted veins hit settlement population & exports
 * - High-hazard deep veins can suffer firedamp / collapse incidents
 * - Extortionate crown taxes + famine spark miner strikes & unrest
 * - Gold & Silver mines feed realm minting/bullion extraction
 */
export function advanceMiningEconomyYear(world: WorldState, dtYears: number): HistoricalEvent[] {
  const events: HistoricalEvent[] = [];
  if (!world.burgs || dtYears <= 0) return events;

  const year = Math.floor(world.currentYear || 1042);
  const eco = world.economy;
  const recentDisasterExists = (world.history || []).some(
    (ev) => ev.id.startsWith('hist_mine_acc_') && year - ev.year < 2
  );
  let loggedAccidentThisTick = false;

  for (const burg of world.burgs) {
    if (!burg.mines || burg.mines.length === 0) continue;
    const realm = world.realms.find((r) => r.id === burg.stateId);
    const taxPolicy = realm?.budget?.taxPolicy || 'Normal';
    const isUnderSiege = (world.activeSieges || []).some(
      (s) => s.holdingId === burg.id || s.holdingId === `holding_${burg.id}`
    );

    // Local market supply check (falls back to healthy if economy not yet initialized)
    const bm = eco?.burgMarkets?.[burg.id];
    const toolsMkt = bm?.markets?.['Tools & Ironware'];
    const timberMkt = bm?.markets?.['Timber'];
    const toolsHealthy = !toolsMkt || toolsMkt.stockpile >= 1 || toolsMkt.monthlyProduction >= toolsMkt.monthlyConsumption * 0.72;
    const timberHealthy = !timberMkt || timberMkt.stockpile >= 1 || timberMkt.monthlyProduction >= timberMkt.monthlyConsumption * 0.72;
    const hasShoring = hasBurgTech(burg, 'deep_shaft_shoring');
    const hasVentures = hasBurgTech(burg, 'joint_stock_ventures');
    const mineEff = realm ? getRealmEffectiveMasteries(realm, world) : null;
    const mintDirBonus =
      1 +
      (mineEff?.has('royal_mint_director') ? 0.08 * mineEff.strength('royal_mint_director') : 0) +
      (mineEff?.has('bullion_assayer_general') ? 0.14 * mineEff.strength('bullion_assayer_general') : 0);

    const supplyThrottle = (isUnderSiege ? 0.35 : (!toolsHealthy || !timberHealthy ? 0.75 : 1.0)) * (hasShoring ? 1.18 : 1.0);
    const devSafetyFactor = Math.max(0.35, 1 - (burg.developmentLevel || 25) / 140);
    const shoringRiskMult = (timberHealthy ? 1.0 : 1.5) * (hasShoring ? 0.5 : 1.0);

    let burgRoyalty = 0;
    let burgDev = 0;

    for (const m of burg.mines) {
      if (m.exhausted || m.reservesRemaining <= 0) continue;

      // Deplete reserves proportionally
      const depletion = m.yearlyDepletionRate * dtYears * supplyThrottle;
      m.reservesRemaining = Math.max(0, Number((m.reservesRemaining - depletion).toFixed(2)));

      // Check exhaustion
      if (m.reservesRemaining <= 0.05) {
        m.reservesRemaining = 0;
        m.exhausted = true;
        m.monthlyOutput = 0;
        burg.unrest = Math.min(100, (burg.unrest || 0) + 14);
        burg.developmentLevel = Math.max(5, Number(((burg.developmentLevel || 25) - 2.5).toFixed(1)));
        const stillHasCommodity = burg.mines.some((om) => om.id !== m.id && !om.exhausted && om.commodity === m.commodity);
        if (!stillHasCommodity && burg.exports) {
          burg.exports = burg.exports.filter((g) => g !== m.commodity);
          if (burg.tradeGood === m.commodity) {
            burg.tradeGood = burg.exports[0] || 'Timber';
          }
        }
        if (events.length < 2) {
          events.push({
            id: `hist_mine_exh_${year}_${m.id}`,
            year,
            title: `${m.name} Vein Exhausted`,
            category: 'Death',
            realmId: realm?.id,
            description: `After generations of relentless extraction, the ${m.commodity.toLowerCase()} seams of ${m.name} above ${burg.name} finally pinched out, leaving idle smelters and unemployed colliers.`,
          });
        }
        continue;
      }

      // Miner strike when food is failing & crown taxation is extortionate (3-year cooldown)
      const strikeTriggered =
        (burg.isStarving || burg.foodSecurity === 'FAMINE') &&
        taxPolicy === 'Extortionate' &&
        (m.lastIncidentYear === undefined || year - m.lastIncidentYear >= 3) &&
        worldRand(world, 'mining_hazard', m.id, 'strike') < 0.16 * dtYears;
      if (strikeTriggered) {
        burg.unrest = Math.min(100, (burg.unrest || 0) + 10);
        m.lastIncidentYear = year;
      }

      // Firedamp / shaft collapse in deep hazardous workings (mitigated by dev & timber shoring, rare continental frequency)
      const collapseProb = m.hazardLevel * 0.007 * dtYears * devSafetyFactor * shoringRiskMult;
      if (
        !recentDisasterExists &&
        !loggedAccidentThisTick &&
        m.hazardLevel >= 0.22 &&
        (m.lastIncidentYear === undefined || year - m.lastIncidentYear >= 15) &&
        worldRand(world, 'mining_hazard', m.id, 'collapse') < collapseProb
      ) {
        m.lastIncidentYear = year;
        loggedAccidentThisTick = true;
        const casualties = Math.max(
          10,
          Math.round(m.minersCount * (0.04 + worldRand(world, 'mining_hazard', m.id, 'casualties') * 0.05))
        );
        burg.population = Math.max(400, burg.population - casualties);
        burg.unrest = Math.min(100, (burg.unrest || 0) + 6);
        events.push({
          id: `hist_mine_acc_${year}_${m.id}`,
          year,
          title: `Shaft Collapse at ${m.name}`,
          category: 'Great Cataclysm',
          realmId: realm?.id,
          description: `Firedamp and timber failure caved in a gallery at ${m.name} near ${burg.name}, claiming ${casualties} miners and halting shipments until new shoring arrived.`,
        });
      }

      const activeMult = strikeTriggered ? 0.35 : supplyThrottle;
      burgRoyalty += m.royaltyGoldMo * activeMult * (hasVentures ? 1.15 : 1.0) * mintDirBonus;
      burgDev += m.devBonusYr * activeMult;

      // Track global bullion mined telemetry (Crown minting/seigniorage is settled authoritatively in economyEngine.stepMintingIncome to avoid double-minting)
      if (realm && (m.commodity === 'Gold' || m.commodity === 'Silver' || m.byproductCommodity === 'Silver')) {
        const reserveFactor = m.reservesRemaining < 18 ? 0.55 : 1.0;
        const effMonthly = m.monthlyOutput * reserveFactor;
        if (eco) {
          if (m.commodity === 'Gold') {
            const goldBullion = Math.round(effMonthly * 1.15 * 12 * dtYears * activeMult);
            eco.globalBullionMinedGold = (eco.globalBullionMinedGold || 0) + goldBullion;
            if (m.byproductCommodity === 'Silver' && (m.byproductOutput || 0) > 0) {
              const silverByprod = Math.round((m.byproductOutput || 0) * reserveFactor * 0.65 * 12 * dtYears * activeMult);
              eco.globalBullionMinedSilver = (eco.globalBullionMinedSilver || 0) + silverByprod;
            }
          } else if (m.commodity === 'Silver') {
            const silverBullion = Math.round(effMonthly * 0.65 * 12 * dtYears * activeMult);
            eco.globalBullionMinedSilver = (eco.globalBullionMinedSilver || 0) + silverBullion;
          } else if (m.byproductCommodity === 'Silver' && (m.byproductOutput || 0) > 0) {
            const silverByprod = Math.round((m.byproductOutput || 0) * reserveFactor * 0.65 * 12 * dtYears * activeMult);
            eco.globalBullionMinedSilver = (eco.globalBullionMinedSilver || 0) + silverByprod;
          }
        }
      } else if (realm) {
        // Crown mineral royalty tithe
        const crownRoyaltyGain = Math.round(m.royaltyGoldMo * 1.5 * dtYears * activeMult * 10) / 10;
        if (crownRoyaltyGain > 0) {
          realm.treasury = Math.round(((realm.treasury || 0) + crownRoyaltyGain) * 10) / 10;
          recordRealmBudgetExtra(realm, world, 'domainTax', crownRoyaltyGain);
        }
      }
    }

    burg.mineRoyaltyBonus = Number(burgRoyalty.toFixed(1));
    burg.mineDevBonusYr = Number(burgDev.toFixed(2));
  }

  // Dynamic Prospecting & Deep-Bore Expansion (keeps raw materials flowing while respecting sieges, devastation & tool shortages)
  const strikesThisYear = (world.history || []).filter(
    (ev) => ev.id.startsWith('hist_mine_strike_') && ev.year === year
  ).length;
  const maxAnnualStrikes = Math.max(1, Math.min(3, Math.ceil(world.burgs.length / 18)));
  if (strikesThisYear < maxAnnualStrikes && world.burgs.length > 0) {
    const prospectCandidates = world.burgs.filter((b) => {
      const underSiege = (world.activeSieges || []).some(
        (s) => s.holdingId === b.id || s.holdingId === `holding_${b.id}`
      );
      if (underSiege || (b.devastation || 0) > 45 || b.isStarving) return false;
      const bm = eco?.burgMarkets?.[b.id];
      const toolsOk = !bm?.markets?.['Tools & Ironware'] || bm.markets['Tools & Ironware'].stockpile >= 1;
      const timberOk = !bm?.markets?.Timber || bm.markets.Timber.stockpile >= 1;
      if (!toolsOk || !timberOk) return false;
      const hasExhausted = (b.mines || []).some((m) => m.exhausted);
      return hasExhausted || ((b.developmentLevel || 25) >= 34 && (b.mines?.length || 0) < 3);
    });

    const slotsLeft = maxAnnualStrikes - strikesThisYear;
    for (let si = 0; si < slotsLeft && prospectCandidates.length > 0; si++) {
      // Higher chance if any exhausted veins are waiting to reopen deep seams
      const hasAnyExhausted = prospectCandidates.some((b) => (b.mines || []).some((m) => m.exhausted));
      const strikeProb = (hasAnyExhausted ? 0.42 : 0.24) * dtYears;
      if (worldRand(world, 'mining_prospect', `slot_${si}`, 'strike_check') >= strikeProb) continue;

      const prioritized = prospectCandidates.filter((b) => (b.mines || []).some((m) => m.exhausted));
      const pool = prioritized.length > 0 ? prioritized : prospectCandidates;
      const pickIdx = Math.floor(
        worldRand(world, 'mining_prospect', `slot_${si}`, 'pick') * pool.length
      );
      const luckyBurg = pool[pickIdx];
      const remIdx = prospectCandidates.indexOf(luckyBurg);
      if (remIdx >= 0) prospectCandidates.splice(remIdx, 1);

      const exhaustedMine = (luckyBurg.mines || []).find((m) => m.exhausted);
      if (exhaustedMine) {
        const spec = DEPOSIT_CATALOG[exhaustedMine.commodity];
        const deepMult = gradeMultiplier('Deep Vein');
        const reopenedOutput = Math.max(6, Math.round((spec?.baseOutput || 14) * deepMult));
        exhaustedMine.exhausted = false;
        exhaustedMine.grade = 'Deep Vein';
        exhaustedMine.reservesRemaining = 68;
        exhaustedMine.monthlyOutput = reopenedOutput;
        if (spec) {
          exhaustedMine.royaltyGoldMo = Number((reopenedOutput * spec.royaltyPerUnit).toFixed(1));
          exhaustedMine.minersCount = Math.round(reopenedOutput * spec.minersPerUnit);
          exhaustedMine.devBonusYr = Number((spec.devBonusYr * deepMult).toFixed(2));
          exhaustedMine.hazardLevel = Number(Math.min(0.85, spec.hazard * 1.15).toFixed(2));
          exhaustedMine.byproductCommodity = spec.byproductCommodity;
          exhaustedMine.byproductOutput =
            spec.byproductCommodity && spec.byproductRatio
              ? Math.max(1, Number((reopenedOutput * spec.byproductRatio).toFixed(1)))
              : undefined;
        }
        exhaustedMine.extractionMethod = 'Deep Shaft';
        exhaustedMine.discoveredYear = year;
        exhaustedMine.specialtyTrait = 'Deep-Bore Adit Extension';
        if (!luckyBurg.exports?.includes(exhaustedMine.commodity)) {
          luckyBurg.exports = Array.from(new Set([...(luckyBurg.exports || []), exhaustedMine.commodity])).slice(0, 4);
        }
        const strikeRealm = world.realms.find((r) => r.id === luckyBurg.stateId);
        events.push({
          id: `hist_mine_strike_${year}_${exhaustedMine.id}`,
          year,
          title: `Deep-Bore Strike at ${exhaustedMine.name}`,
          category: 'Diplomacy',
          realmId: strikeRealm?.id,
          description: `Drainage soughs and timbered deep shafts beneath ${luckyBurg.name} broke into a fresh ${exhaustedMine.commodity.toLowerCase()} vein in ${exhaustedMine.name}, reviving smelter furnaces across the shire.`,
        });
      } else {
        const cell = luckyBurg.cellIndex !== undefined ? world.cells?.[luckyBurg.cellIndex] : undefined;
        let _mineIdx = 0;
        const freshList = deriveGeographicMinesForBurg(luckyBurg, cell, () =>
          worldRand(world, 'mining_prospect', luckyBurg.id, `vein:${_mineIdx++}`)
        );
        const existingComms = new Set((luckyBurg.mines || []).map((m) => m.commodity));
        const newVein = freshList.find((fm) => !existingComms.has(fm.commodity)) || freshList[0];
        if (newVein) {
          newVein.id = `mine_${luckyBurg.id}_${year}_${newVein.commodity.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
          newVein.discoveredYear = year;
          if (!luckyBurg.mines) luckyBurg.mines = [];
          luckyBurg.mines.push(newVein);
          luckyBurg.exports = Array.from(new Set([...(luckyBurg.exports || []), newVein.commodity])).slice(0, 4);
          const strikeRealm = world.realms.find((r) => r.id === luckyBurg.stateId);
          events.push({
            id: `hist_mine_strike_${year}_${newVein.id}`,
            year,
            title: `Mineral Strike: ${newVein.name} Opened`,
            category: 'Diplomacy',
            realmId: strikeRealm?.id,
            description: `Surveyors above ${luckyBurg.name} chartered a new ${newVein.grade.toLowerCase()} ${newVein.commodity.toLowerCase()} concession (${newVein.name}, ${newVein.extractionMethod || 'Deep Shaft'}), drawing colliers and smelters to ${strikeRealm?.name || 'the district'}.`,
          });
        }
      }
    }
  }

  return events;
}
