import {
  Season,
  WeatherEvent,
  WeatherType,
  WorldState,
  SeasonalState,
} from '../types/world';
import { PRNG } from '../utils/proceduralNoise';
import { OceanCurrentsEngine } from './oceanCurrentsEngine';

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
 * Spring=0 (Apr), Summer=1 (Jul), Autumn=2 (Oct), Winter=3 (Jan).
 */
export function getSeasonalPhaseForMonth(month: number, dayProgress = 0.5): number {
  const safeMonth = Number.isFinite(month) ? month : 1;
  const safeDay = clamp(Number.isFinite(dayProgress) ? dayProgress : 0.5, 0, 1);
  // Month 4 (mid-Spring) -> phase ~0.0; Month 7 -> 1.0; Month 10 -> 2.0; Month 1 -> 3.0
  const raw = (safeMonth - 4 + safeDay) / 3;
  return ((raw % 4) + 4) % 4;
}

export function computeSeasonalState(
  phase: number,
  weatherEvent?: WeatherEvent
): SeasonalState {
  // Normalize continuous phase to [0, 4)
  const safePhase = Number.isFinite(phase) ? phase : 0;
  const normalizedPhase = ((safePhase % 4) + 4) % 4;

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

  // Determine current season by dominant weight for scannability
  let seasonIndex = 0;
  let maxW = springWeight;
  if (summerWeight > maxW) {
    maxW = summerWeight;
    seasonIndex = 1;
  }
  if (autumnWeight > maxW) {
    maxW = autumnWeight;
    seasonIndex = 2;
  }
  if (winterWeight > maxW) {
    maxW = winterWeight;
    seasonIndex = 3;
  }

  const currentSeason = SEASONS[seasonIndex];
  const nextSeason = SEASONS[(seasonIndex + 1) % 4];
  const transitionProgress = normalizedPhase - Math.floor(normalizedPhase);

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

  // Pack ice alpha (peaks in deep winter, gracefully melts away)
  let packIceAlpha = clamp(winterWeight * 1.25 - 0.1, 0, 1);
  if (weatherEvent?.frozenSeaLanes) {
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
  if (clean.length === 3) {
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
  const inv = wSum > 0 && Math.abs(wSum - 1) > 0.001 ? 1 / wSum : 1;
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
  const r1 = prng ? prng.next() : Math.random();
  // 70% natural progression to next season, 30% unseasonal jump or anomaly shift
  if (r1 < 0.7) {
    return getNextSeason(current);
  }
  const remaining = SEASONS.filter((s) => s !== current);
  const r2 = prng ? prng.next() : Math.random();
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

let weatherEventSeq = 0;

export function generateSeasonalWeather(
  season: Season,
  world?: WorldState,
  prng?: PRNG
): WeatherEvent {
  const templates = SEASONAL_TEMPLATES[season] || SEASONAL_TEMPLATES.Spring;
  const r1 = prng ? prng.next() : Math.random();
  const r2 = prng ? prng.next() : Math.random();
  const tmpl = templates[Math.floor(r1 * templates.length)];

  const affectedRealm =
    world?.realms && world.realms.length > 0
      ? world.realms[Math.floor(r2 * world.realms.length)]
      : undefined;

  weatherEventSeq = (weatherEventSeq + 1) % 100000;

  return {
    id: `weather_${season.toLowerCase()}_${Date.now()}_${weatherEventSeq}`,
    season,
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
  prng?: PRNG
): WeatherEvent {
  // Specifically pick an intense or disruptive weather anomaly (non Clear & Fair)
  const all = SEASONAL_TEMPLATES[season] || SEASONAL_TEMPLATES.Spring;
  const disruptive = all.filter((t) => t.type !== 'Clear & Fair');
  const pool = disruptive.length > 0 ? disruptive : all;

  const r1 = prng ? prng.next() : Math.random();
  const r2 = prng ? prng.next() : Math.random();
  const tmpl = pool[Math.floor(r1 * pool.length)];

  const affectedRealm =
    world?.realms && world.realms.length > 0
      ? world.realms[Math.floor(r2 * world.realms.length)]
      : undefined;

  weatherEventSeq = (weatherEventSeq + 1) % 100000;

  return {
    id: `anomaly_${season.toLowerCase()}_${Date.now()}_${weatherEventSeq}`,
    season,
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
  } else if (weather.type === 'Clear & Fair') {
    streak = Math.max(0, streak - 0.5);
  } else {
    streak = 0;
  }

  statefulWorld.heatwaveStreak = streak;

  if (streak >= 2) {
    return OceanCurrentsEngine.applyClimaticDrift(
      world,
      Math.floor(streak)
    );
  }
  return { driftedCells: 0, summary: 'Climate Stable' };
}