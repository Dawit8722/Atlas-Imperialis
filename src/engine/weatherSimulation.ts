import {
  ClimateTemplate,
  Season,
  WeatherEvent,
  WeatherType,
  WorldState,
  SeasonalState,
} from '../types/world';
import { PRNG } from '../utils/proceduralNoise';
import { OceanCurrentsEngine } from './oceanCurrentsEngine';
import { counterUnit, nextDeterministicId, worldRand } from './proceduralDepthCore';

export const SEASONS: Season[] = ['Spring', 'Summer', 'Autumn', 'Winter'];

export interface WeatherGameplayModifiers {
  overlandSpeedMult: number;
  navalSpeedMult: number;
  seaLanesBlocked: boolean;
  foragingMult: number;
  armyAttritionPct: number;
  caravanVolumeMult: number;
  riverCrossingPenalty: number;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

export function getNextSeason(current: Season): Season {
  const idx = SEASONS.indexOf(current);
  const safeIdx = idx < 0 ? 0 : idx;
  return SEASONS[(safeIdx + 1) % SEASONS.length];
}

export function getPreviousSeason(current: Season): Season {
  const idx = SEASONS.indexOf(current);
  const safeIdx = idx < 0 ? 0 : idx;
  return SEASONS[(safeIdx - 1 + SEASONS.length) % SEASONS.length];
}

export function getSeasonForMonth(month: number): Season {
  const m = ((Math.floor(Number.isFinite(month) ? month : 1) - 1 + 12) % 12) + 1;
  if (m >= 3 && m <= 5) return 'Spring';
  if (m >= 6 && m <= 8) return 'Summer';
  if (m >= 9 && m <= 11) return 'Autumn';
  return 'Winter';
}

/**
 * Maps a 1..12 calendar month (and optional 0..1 intra-month progress)
 * onto the continuous [0, 4) seasonal phase centered at:
 * Spring=0 (mid-Apr, 4.5), Summer=1 (mid-Jul, 7.5), Autumn=2 (mid-Oct, 10.5), Winter=3 (mid-Jan, 1.5).
 */
export function getSeasonalPhaseForMonth(month: number, dayProgress = 0.5): number {
  const safeMonth = Number.isFinite(month) ? month : 1;
  const safeDay = clamp(Number.isFinite(dayProgress) ? dayProgress : 0.5, 0, 0.9999);
  const raw = (safeMonth - 4.5 + safeDay) / 3;
  return ((raw % 4) + 4) % 4;
}

export function getEffectiveSeason(
  season: Season,
  climateTemplate?: ClimateTemplate
): Season {
  if (climateTemplate !== 'Southern Hemisphere') return season;
  const idx = SEASONS.indexOf(season);
  const safeIdx = idx < 0 ? 0 : idx;
  return SEASONS[(safeIdx + 2) % 4];
}

export function computeSeasonalState(
  phase: number,
  weatherEvent?: WeatherEvent,
  climateTemplate?: ClimateTemplate
): SeasonalState {
  // Normalize continuous phase to [0, 4) and invert hemisphere season when in Southern Hemisphere
  const safePhase = Number.isFinite(phase) ? phase : 0;
  const rawPhase = climateTemplate === 'Southern Hemisphere' ? safePhase + 2 : safePhase;
  const normalizedPhase = ((rawPhase % 4) + 4) % 4;

  // Raised-cosine bell weighting centered at season integers:
  // 0: Spring, 1: Summer, 2: Autumn, 3: Winter
  // C1 continuous with 0 derivative at centers and boundaries (no visual popping)
  const weights = [0, 1, 2, 3].map((center) => {
    let dist = Math.abs(normalizedPhase - center);
    if (dist > 2) dist = 4 - dist;
    if (dist >= 1.0) return 0;
    return 0.5 * (1 + Math.cos(Math.PI * dist));
  });

  const weightSum = weights[0] + weights[1] + weights[2] + weights[3] || 1;
  const springWeight = weights[0] / weightSum;
  const summerWeight = weights[1] / weightSum;
  const autumnWeight = weights[2] / weightSum;
  const winterWeight = weights[3] / weightSum;

  // Shift by +0.5 so each season spans [center - 0.5, center + 0.5) cleanly
  // and transitionProgress advances monotonically 0 -> 1 across the current season
  const shiftedPhase = (normalizedPhase + 0.5) % 4;
  const seasonIndex = Math.floor(shiftedPhase);
  const currentSeason = SEASONS[seasonIndex];
  const nextSeason = SEASONS[(seasonIndex + 1) % 4];
  const transitionProgress = shiftedPhase - seasonIndex;

  // Smooth snowline elevation (Spring ~0.72, Summer ~0.84, Autumn ~0.66, Winter ~0.44)
  let baseSnowline =
    springWeight * 0.72 +
    summerWeight * 0.84 +
    autumnWeight * 0.66 +
    winterWeight * 0.44;

  if (weatherEvent?.snowlineOffset) {
    baseSnowline = clamp(
      baseSnowline + weatherEvent.snowlineOffset * 0.65,
      0.38,
      0.88
    );
  }

  if (climateTemplate === 'Equatorial') {
    baseSnowline = clamp(Math.max(baseSnowline, 0.86), 0.82, 0.94);
  } else if (climateTemplate === 'Glacial Age') {
    baseSnowline = clamp(baseSnowline - 0.16, 0.28, 0.68);
  } else if (climateTemplate === 'Nordic Boreal') {
    baseSnowline = clamp(baseSnowline - 0.08, 0.34, 0.78);
  }

  // Pack ice alpha (peaks in deep winter, suppressed in Equatorial, reinforced in Glacial Age)
  let packIceAlpha =
    climateTemplate === 'Equatorial'
      ? 0
      : climateTemplate === 'Glacial Age'
      ? clamp(winterWeight * 1.15 + 0.22, 0.15, 1)
      : clamp(winterWeight * 1.25 - 0.1, 0, 1);
  if (weatherEvent?.frozenSeaLanes && climateTemplate !== 'Equatorial') {
    packIceAlpha = Math.max(packIceAlpha, 0.85);
  }

  // River swelling multiplier modulated by active weather event
  let riverSwelling =
    springWeight * 1.45 +
    summerWeight * 1.0 +
    autumnWeight * 1.05 +
    winterWeight * 0.78;

  if (weatherEvent?.type === 'Spring Thaw & Deluge') {
    riverSwelling *= 1.18;
  } else if (weatherEvent?.type === 'Scorching Heatwave') {
    riverSwelling *= 0.74;
  } else if (
    weatherEvent?.type === 'Heavy Blizzard' ||
    weatherEvent?.type === 'Alpine Whiteout' ||
    weatherEvent?.type === 'Sea Pack Ice'
  ) {
    riverSwelling *= 0.86;
  } else if (weatherEvent?.type === 'Autumn Gale & Tempest') {
    riverSwelling *= 1.08;
  }
  riverSwelling = Math.round(clamp(riverSwelling, 0.55, 1.85) * 1000) / 1000;

  return {
    phase: normalizedPhase,
    currentSeason,
    nextSeason,
    transitionProgress,
    snowline: baseSnowline,
    packIceAlpha,
    riverSwelling,
    springWeight,
    summerWeight,
    autumnWeight,
    winterWeight,
  };
}

function hexToRgb(hex: string): [number, number, number] {
  const trimmed = (hex || '').trim();
  const rgbMatch = trimmed.match(
    /^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)/i
  );
  if (rgbMatch) {
    return [
      clamp(Math.round(Number(rgbMatch[1])), 0, 255),
      clamp(Math.round(Number(rgbMatch[2])), 0, 255),
      clamp(Math.round(Number(rgbMatch[3])), 0, 255),
    ];
  }
  const clean = trimmed.replace('#', '');
  if (clean.length === 3 || clean.length === 4) {
    return [
      parseInt(clean[0] + clean[0], 16) || 0,
      parseInt(clean[1] + clean[1], 16) || 0,
      parseInt(clean[2] + clean[2], 16) || 0,
    ];
  }
  return [
    parseInt(clean.slice(0, 2), 16) || 0,
    parseInt(clean.slice(2, 4), 16) || 0,
    parseInt(clean.slice(4, 6), 16) || 0,
  ];
}

export function blend4Colors(
  c0: string,
  c1: string,
  c2: string,
  c3: string,
  w0: number,
  w1: number,
  w2: number,
  w3: number
): string {
  const [r0, g0, b0] = hexToRgb(c0);
  const [r1, g1, b1] = hexToRgb(c1);
  const [r2, g2, b2] = hexToRgb(c2);
  const [r3, g3, b3] = hexToRgb(c3);
  const wSum = w0 + w1 + w2 + w3;
  if (wSum <= 0) return `rgb(${r0},${g0},${b0})`;
  const inv = Math.abs(wSum - 1) > 0.001 ? 1 / wSum : 1;
  const r = clamp(Math.round((r0 * w0 + r1 * w1 + r2 * w2 + r3 * w3) * inv), 0, 255);
  const g = clamp(Math.round((g0 * w0 + g1 * w1 + g2 * w2 + g3 * w3) * inv), 0, 255);
  const b = clamp(Math.round((b0 * w0 + b1 * w1 + b2 * w2 + b3 * w3) * inv), 0, 255);
  return `rgb(${r},${g},${b})`;
}

export function lerpColorHex(hexA: string, hexB: string, t: number): string {
  const safeT = clamp(Number.isFinite(t) ? t : 0, 0, 1);
  const [rA, gA, bA] = hexToRgb(hexA);
  const [rB, gB, bB] = hexToRgb(hexB);
  const r = clamp(Math.round(rA + (rB - rA) * safeT), 0, 255);
  const g = clamp(Math.round(gA + (gB - gA) * safeT), 0, 255);
  const b = clamp(Math.round(bA + (bB - bA) * safeT), 0, 255);
  return `rgb(${r},${g},${b})`;
}

export function getRandomNextSeason(current: Season, prng?: PRNG): Season {
  const r1 = prng ? prng.next() : counterUnit('weather_season', 'shift', current, weatherEventSeq, 'r1');
  // 70% natural progression to next season, 30% unseasonal jump or anomaly shift
  if (r1 < 0.7) {
    return getNextSeason(current);
  }
  const remaining = SEASONS.filter((s) => s !== current);
  const r2 = prng ? prng.next() : counterUnit('weather_season', 'shift', current, weatherEventSeq, 'r2');
  return remaining[Math.floor(r2 * remaining.length)];
}

interface SeasonalEventTemplate {
  type: WeatherType;
  title: string;
  description: string;
  effect: string;
  snowlineOffset: number;
  frozenSeaLanes: boolean;
}

const SEASONAL_TEMPLATES: Record<Season, SeasonalEventTemplate[]> = {
  Winter: [
    {
      type: 'Sea Pack Ice',
      title: 'The Great Northern Freeze',
      description:
        'A prolonged polar front seals northern coastal bays into crystalline pack ice. Caravel hulls freeze in harbor.',
      effect:
        'Northern sea lanes locked in pack ice · Maritime trade delayed · Overland convoys doubled',
      snowlineOffset: -0.26,
      frozenSeaLanes: true,
    },
    {
      type: 'Heavy Blizzard',
      title: 'The Whiteout of the High Passes',
      description:
        'Fierce alpine gales sweep across the mountain cordillera, burying road cairns under drifts of powder.',
      effect:
        'Mountain passes impassable for heavy carts · Alpine hamlets rely on winter stores',
      snowlineOffset: -0.22,
      frozenSeaLanes: false,
    },
    {
      type: 'Alpine Whiteout',
      title: 'Boreal Glacial Squall',
      description:
        'Blinding sub-zero tempests descend from the arctic ice caps, coating inland plains in frost and rimed ice.',
      effect: 'Widespread frosted terrain · Sea routes halted · Sleigh travel active',
      snowlineOffset: -0.28,
      frozenSeaLanes: true,
    },
    {
      type: 'Clear & Fair',
      title: 'Crisp Midwinter Frost',
      description:
        'Clear azure skies and biting cold air settle over frosted pine forests and glittering snowfields.',
      effect: 'Dormant winter countryside · Ice sleighs glide across frozen lake basins',
      snowlineOffset: -0.18,
      frozenSeaLanes: false,
    },
  ],
  Spring: [
    {
      type: 'Spring Thaw & Deluge',
      title: 'Snowmelt Inundation of the Great Valleys',
      description:
        'Torrents of alpine meltwater surge down river gorges, bursting seasonal dykes and enriching floodplains.',
      effect:
        'Rivers swell with white water rapids (+40% flux) · River barge trade accelerated downstream',
      snowlineOffset: 0.04,
      frozenSeaLanes: false,
    },
    {
      type: 'Spring Thaw & Deluge',
      title: 'Torrential Vernal Rains & Flash Freshets',
      description:
        'Equinoctial warm storms melt highland ice fields, filling estuary deltas with rich fertile silt.',
      effect: 'High river flux and blooming wetlands · Mountain roads muddy but open',
      snowlineOffset: 0.06,
      frozenSeaLanes: false,
    },
    {
      type: 'Clear & Fair',
      title: 'The Vernal Awakening',
      description:
        'Gentle warm rains sweep over budding orchards and vivid green meadows as pack ice thaws completely.',
      effect: 'Vibrant spring bloom · Trade caravans resume full pace across all corridors',
      snowlineOffset: 0.08,
      frozenSeaLanes: false,
    },
  ],
  Summer: [
    {
      type: 'Scorching Heatwave',
      title: 'The Golden Solstice Drought',
      description:
        'The midsummer sun bakes southern plains into cracked clay. Granary guards inspect dry flour stores.',
      effect: 'High heat shimmer over arid savannas · Pastures parched · Increased court stress',
      snowlineOffset: 0.16,
      frozenSeaLanes: false,
    },
    {
      type: 'Scorching Heatwave',
      title: 'Sirocco Dust Gale & Solstice Heat',
      description:
        'Dry winds roll across arid plateaus and interior basins, whipping fine dust across merchant caravan roads.',
      effect: 'Dry heat haze · Desert wells heavily guarded · Nighttime travel preferred',
      snowlineOffset: 0.14,
      frozenSeaLanes: false,
    },
    {
      type: 'Clear & Fair',
      title: 'Midsummer Trade Winds',
      description:
        'Steady trade breezes ripple across calm turquoise waters under warm golden daylight.',
      effect: 'Peak commercial shipping season · Maximum traffic volume along all imperial highways',
      snowlineOffset: 0.12,
      frozenSeaLanes: false,
    },
  ],
  Autumn: [
    {
      type: 'Autumn Gale & Tempest',
      title: 'The Equinoctial Sea Tempests',
      description:
        'Fierce autumn squalls whip across coastal shelf waters, testing the rigging of laden merchant caravels.',
      effect:
        'Rough coastal swells · Deciduous forest canopies shift into golden amber and fiery russet',
      snowlineOffset: -0.06,
      frozenSeaLanes: false,
    },
    {
      type: 'Autumn Gale & Tempest',
      title: 'Great Squall of the Amber Forests',
      description:
        'Gale force autumnal winds strip leaves from great deciduous oaks and send roaring swells through river mouths.',
      effect: 'Fiery foliage displays · Caravans batten down sails and canvas carts',
      snowlineOffset: -0.08,
      frozenSeaLanes: false,
    },
    {
      type: 'Clear & Fair',
      title: 'The Golden Harvest Sun',
      description:
        'Crisp morning mists give way to amber afternoon sunlight over golden rye fields and ripe vineyards.',
      effect: 'Bumper wine and harvest export shipments flowing to market towns',
      snowlineOffset: 0.0,
      frozenSeaLanes: false,
    },
  ],
};

const EQUATORIAL_TEMPLATES: Record<Season, SeasonalEventTemplate[]> = {
  Spring: [
    {
      type: 'Spring Thaw & Deluge',
      title: 'The Great Equatorial Monsoon',
      description:
        'Warm moisture-laden trade winds converge over rainforest canopies, unleashing daily torrential downpours across river basins.',
      effect: 'Flooded lowland tracks · Rivers surge with silt · Lush bumper harvests',
      snowlineOffset: 0.16,
      frozenSeaLanes: false,
    },
    {
      type: 'Clear & Fair',
      title: 'Humid Trade Breezes',
      description:
        'Warm coastal winds sweep across emerald archipelagos under scattered towering cumulus clouds.',
      effect: 'Smooth coastal navigation · Steady tropical spice and timber exports',
      snowlineOffset: 0.18,
      frozenSeaLanes: false,
    },
  ],
  Summer: [
    {
      type: 'Spring Thaw & Deluge',
      title: 'High-Sun Convectional Rains',
      description:
        'Daily afternoon cloudbursts drench interior highlands and keep mangrove deltas brimming with freshwater.',
      effect: 'High river flux · Muddy caravan roads · Peak canopy growth',
      snowlineOffset: 0.20,
      frozenSeaLanes: false,
    },
    {
      type: 'Clear & Fair',
      title: 'Golden Dry-Spell Trades',
      description:
        'A brief lull in the rain belt opens clear tropical skies and brisk favorable seas for merchant fleets.',
      effect: 'Prime maritime trade window · Rapid overland carriage',
      snowlineOffset: 0.22,
      frozenSeaLanes: false,
    },
  ],
  Autumn: [
    {
      type: 'Autumn Gale & Tempest',
      title: 'Warm-Sea Tropical Cyclone',
      description:
        'A deep barometric trough spawns fierce warm-core squalls that batter leeward harbors and coastal palm groves.',
      effect: 'Rough coastal swells · Port delays · Heavy rainfall inland',
      snowlineOffset: 0.14,
      frozenSeaLanes: false,
    },
    {
      type: 'Spring Thaw & Deluge',
      title: 'Return of the Wet Monsoon',
      description:
        'Reversing equatorial winds bring weeks of steady soaking rain to terraced valleys and coastal wetlands.',
      effect: 'Swollen rivers and deltas · Replenished reservoirs',
      snowlineOffset: 0.16,
      frozenSeaLanes: false,
    },
  ],
  Winter: [
    {
      type: 'Clear & Fair',
      title: 'Balmy Dry-Season Skies',
      description:
        'Even at the solstice, tropical warmth lingers beneath gentle offshore breezes and clear starlit nights.',
      effect: 'Mild dry-season harvest · Unhindered year-round sea lanes',
      snowlineOffset: 0.18,
      frozenSeaLanes: false,
    },
    {
      type: 'Autumn Gale & Tempest',
      title: 'Equatorial Squall Line',
      description:
        'Sudden warm thunderheads roll along the trade convergence, whipping coastal lagoons into whitecaps.',
      effect: 'Short-lived harbor gusts · Rapid inland rainfall',
      snowlineOffset: 0.15,
      frozenSeaLanes: false,
    },
  ],
};

const GLACIAL_TEMPLATES: Record<Season, SeasonalEventTemplate[]> = {
  Winter: SEASONAL_TEMPLATES.Winter,
  Spring: [
    {
      type: 'Heavy Blizzard',
      title: 'Late-Spring Glacial Squall',
      description:
        'Biting polar gales prolong the winter freeze, locking highland passes and outer fjords beneath drifted snow.',
      effect: 'Delayed thaw · Heavy foraging strain · Mountain roads closed',
      snowlineOffset: -0.22,
      frozenSeaLanes: true,
    },
    {
      type: 'Spring Thaw & Deluge',
      title: 'Meltwater Breakup & Ice Floes',
      description:
        'Brief rising daylight cracks river ice and drives foaming meltwater surges past frozen lowland marshes.',
      effect: 'Floating river ice · Treacherous crossings · Short spring melt',
      snowlineOffset: -0.10,
      frozenSeaLanes: false,
    },
    {
      type: 'Clear & Fair',
      title: 'Pale Frost Thaw',
      description:
        'Thin golden light warms south-facing slopes while deep valleys remain wrapped in gleaming frost.',
      effect: 'Crisp travel conditions · Ice roads still passable',
      snowlineOffset: -0.14,
      frozenSeaLanes: false,
    },
  ],
  Summer: [
    {
      type: 'Clear & Fair',
      title: 'Brief Arctic Sun',
      description:
        'Long pale midsummer days melt lowland snowbanks and open coastal channels for a precious sailing season.',
      effect: 'Ice-free summer harbors · Peak short-season foraging and timbering',
      snowlineOffset: -0.02,
      frozenSeaLanes: false,
    },
    {
      type: 'Autumn Gale & Tempest',
      title: 'Cold Subpolar Gale',
      description:
        'Fierce sleet-bearing winds sweep off the ice sheets across grey coastal waters and rocky tundra.',
      effect: 'Rough icy seas · Delayed shipping · Early frost warning',
      snowlineOffset: -0.12,
      frozenSeaLanes: false,
    },
    {
      type: 'Heavy Blizzard',
      title: 'Unseasonal Ice-Sheet Tempest',
      description:
        'A cold dome spills down from the glaciers, burying highland pastures beneath mid-year sleet and snow.',
      effect: 'Shortened growing season · High livestock and march attrition',
      snowlineOffset: -0.18,
      frozenSeaLanes: false,
    },
  ],
  Autumn: [
    {
      type: 'Alpine Whiteout',
      title: 'Early Polar Freeze',
      description:
        'Rime and freezing fog descend weeks early as coastal bays begin sealing with fresh sea ice.',
      effect: 'Freezing harbors · Early winter stores sealed · Snowline drops sharply',
      snowlineOffset: -0.22,
      frozenSeaLanes: true,
    },
    {
      type: 'Autumn Gale & Tempest',
      title: 'Sleet Tempest of the Fjords',
      description:
        'Driving freezing rain and northern swells lash maritime towns before the long dark season settles in.',
      effect: 'Icy rigging and rough coastal swells · High transit delays',
      snowlineOffset: -0.16,
      frozenSeaLanes: false,
    },
  ],
};

function getWeatherTemplatePool(
  season: Season,
  climateTemplate?: ClimateTemplate
): SeasonalEventTemplate[] {
  if (climateTemplate === 'Equatorial') {
    return EQUATORIAL_TEMPLATES[season] || EQUATORIAL_TEMPLATES.Spring;
  }
  if (climateTemplate === 'Glacial Age') {
    return GLACIAL_TEMPLATES[season] || GLACIAL_TEMPLATES.Winter;
  }
  const base = SEASONAL_TEMPLATES[season] || SEASONAL_TEMPLATES.Spring;
  if (climateTemplate === 'Nordic Boreal') {
    const filtered = base.filter((t) => t.type !== 'Scorching Heatwave');
    return filtered.length > 0 ? filtered : base;
  }
  if (climateTemplate === 'Arid Steppe') {
    const filtered = base.filter(
      (t) => t.type !== 'Sea Pack Ice' && t.type !== 'Alpine Whiteout'
    );
    return filtered.length > 0 ? filtered : base;
  }
  return base;
}

let weatherEventSeq = 0;

export function generateSeasonalWeather(
  season: Season,
  world?: WorldState,
  prng?: PRNG,
  seasonAlreadyEffective = false
): WeatherEvent {
  const climateTemplate = world?.settings?.climateTemplate;
  const effectiveSeason = seasonAlreadyEffective
    ? season
    : getEffectiveSeason(season, climateTemplate);
  const templates = getWeatherTemplatePool(effectiveSeason, climateTemplate);
  const r1 = prng ? prng.next() : worldRand(world, 'weather_event', effectiveSeason, `t:${weatherEventSeq}`);
  const r2 = prng ? prng.next() : worldRand(world, 'weather_event', effectiveSeason, `r:${weatherEventSeq}`);
  const tmpl = templates[Math.floor(r1 * templates.length)];

  const affectedRealm =
    world?.realms && world.realms.length > 0
      ? world.realms[Math.floor(r2 * world.realms.length)]
      : undefined;

  weatherEventSeq = (weatherEventSeq + 1) % 100000;

  return {
    id: nextDeterministicId(world, `weather_${effectiveSeason.toLowerCase()}`),
    season: effectiveSeason,
    type: tmpl.type,
    title: tmpl.title,
    description: tmpl.description,
    effect: tmpl.effect,
    affectedRealmId: affectedRealm?.id,
    snowlineOffset: tmpl.snowlineOffset,
    frozenSeaLanes: tmpl.frozenSeaLanes,
  };
}

export function generateSpontaneousAnomaly(
  season: Season,
  world?: WorldState,
  prng?: PRNG,
  seasonAlreadyEffective = false
): WeatherEvent {
  const climateTemplate = world?.settings?.climateTemplate;
  const effectiveSeason = seasonAlreadyEffective
    ? season
    : getEffectiveSeason(season, climateTemplate);
  // Specifically pick an intense or disruptive weather anomaly (non Clear & Fair)
  const all = getWeatherTemplatePool(effectiveSeason, climateTemplate);
  const disruptive = all.filter((t) => t.type !== 'Clear & Fair');
  const pool = disruptive.length > 0 ? disruptive : all;

  const r1 = prng ? prng.next() : worldRand(world, 'weather_anomaly', effectiveSeason, `t:${weatherEventSeq}`);
  const r2 = prng ? prng.next() : worldRand(world, 'weather_anomaly', effectiveSeason, `r:${weatherEventSeq}`);
  const tmpl = pool[Math.floor(r1 * pool.length)];

  const affectedRealm =
    world?.realms && world.realms.length > 0
      ? world.realms[Math.floor(r2 * world.realms.length)]
      : undefined;

  weatherEventSeq = (weatherEventSeq + 1) % 100000;

  return {
    id: nextDeterministicId(world, `anomaly_${effectiveSeason.toLowerCase()}`),
    season: effectiveSeason,
    type: tmpl.type,
    title: `⚡ Climatic Anomaly: ${tmpl.title}`,
    description: tmpl.description,
    effect: tmpl.effect,
    affectedRealmId: affectedRealm?.id,
    snowlineOffset: tmpl.snowlineOffset,
    frozenSeaLanes: tmpl.frozenSeaLanes,
  };
}

/**
 * Translates active weather and season into mechanical multipliers for armies, foraging, and trade.
 */
export function getWeatherGameplayModifiers(
  weather?: WeatherEvent,
  season: Season = weather?.season || 'Spring'
): WeatherGameplayModifiers {
  const type = weather?.type || 'Clear & Fair';

  if (type === 'Sea Pack Ice') {
    return {
      overlandSpeedMult: 0.85,
      navalSpeedMult: 0.25,
      seaLanesBlocked: true,
      foragingMult: 0.45,
      armyAttritionPct: 4.5,
      caravanVolumeMult: 0.78,
      riverCrossingPenalty: 1,
    };
  }
  if (type === 'Heavy Blizzard' || type === 'Alpine Whiteout') {
    return {
      overlandSpeedMult: 0.62,
      navalSpeedMult: weather?.frozenSeaLanes ? 0.3 : 0.72,
      seaLanesBlocked: Boolean(weather?.frozenSeaLanes),
      foragingMult: 0.35,
      armyAttritionPct: 6.5,
      caravanVolumeMult: 0.62,
      riverCrossingPenalty: 2,
    };
  }
  if (type === 'Spring Thaw & Deluge') {
    return {
      overlandSpeedMult: 0.78,
      navalSpeedMult: 1.08,
      seaLanesBlocked: false,
      foragingMult: 0.95,
      armyAttritionPct: 1.5,
      caravanVolumeMult: 0.88,
      riverCrossingPenalty: 3,
    };
  }
  if (type === 'Scorching Heatwave') {
    return {
      overlandSpeedMult: 0.82,
      navalSpeedMult: 1.0,
      seaLanesBlocked: false,
      foragingMult: 0.6,
      armyAttritionPct: 3.5,
      caravanVolumeMult: 0.82,
      riverCrossingPenalty: 0,
    };
  }
  if (type === 'Autumn Gale & Tempest') {
    return {
      overlandSpeedMult: 0.85,
      navalSpeedMult: 0.65,
      seaLanesBlocked: false,
      foragingMult: 0.85,
      armyAttritionPct: 2.0,
      caravanVolumeMult: 0.8,
      riverCrossingPenalty: 2,
    };
  }

  // Clear & Fair baseline modulated lightly by season
  if (season === 'Winter') {
    return {
      overlandSpeedMult: 0.88,
      navalSpeedMult: 0.85,
      seaLanesBlocked: false,
      foragingMult: 0.55,
      armyAttritionPct: 2.5,
      caravanVolumeMult: 0.85,
      riverCrossingPenalty: 1,
    };
  }
  if (season === 'Summer') {
    return {
      overlandSpeedMult: 1.08,
      navalSpeedMult: 1.12,
      seaLanesBlocked: false,
      foragingMult: 1.15,
      armyAttritionPct: 0,
      caravanVolumeMult: 1.15,
      riverCrossingPenalty: 0,
    };
  }
  return {
    overlandSpeedMult: 1.0,
    navalSpeedMult: 1.0,
    seaLanesBlocked: false,
    foragingMult: 1.0,
    armyAttritionPct: 0,
    caravanVolumeMult: 1.0,
    riverCrossingPenalty: season === 'Spring' ? 1 : 0,
  };
}

export function resetWeatherHeatwaveStreak(world?: WorldState): void {
  if (world) {
    (world as WorldState & { heatwaveStreak?: number }).heatwaveStreak = 0;
  }
}

export function recordWeatherAndTriggerDrift(
  weather: WeatherEvent,
  world: WorldState
): { driftedCells: number; summary: string } {
  const statefulWorld = world as WorldState & { heatwaveStreak?: number };
  let streak = statefulWorld.heatwaveStreak ?? 0;

  if (weather.type === 'Scorching Heatwave') {
    streak += 1;
  } else if (weather.type === 'Clear & Fair' && weather.season !== 'Winter') {
    streak = Math.max(0, streak - 0.5);
  } else {
    streak = 0;
  }

  statefulWorld.heatwaveStreak = streak;

  if (weather.type === 'Scorching Heatwave' && streak >= 2) {
    return OceanCurrentsEngine.applyClimaticDrift(
      world,
      Math.floor(streak)
    );
  }
  if (
    weather.type === 'Spring Thaw & Deluge' ||
    weather.type === 'Autumn Gale & Tempest'
  ) {
    const recovery = OceanCurrentsEngine.applyClimaticRecovery(world, 1.0);
    return { driftedCells: recovery.recoveredCells, summary: recovery.summary };
  }
  if (weather.type === 'Clear & Fair' && (weather.season !== 'Winter' || world.settings?.climateTemplate === 'Equatorial')) {
    const recovery = OceanCurrentsEngine.applyClimaticRecovery(world, 0.45);
    return { driftedCells: recovery.recoveredCells, summary: recovery.summary };
  }
  return { driftedCells: 0, summary: 'Climate Stable' };
}