// src/engine/consequenceDensityEngine.ts
import type { Burg, Realm, WorldState } from '../types/world';
import {
  clamp,
  clamp01,
  getDepthFlag,
  recordShadowDisagreement,
  safeRatio,
} from './proceduralDepthCore';
import { recordCausalEdge, type CausalTag } from './causalGraphEngine';

export type UnrestChannel =
  | 'subsistence'
  | 'extraction'
  | 'dignity'
  | 'autonomy'
  | 'fairness';

export type UnrestChannelVector = Record<UnrestChannel, number>;

export interface SettlementLaborAndNeedState {
  realWageRatio: number;         // dimensionless [0.5, 2.2], 1.0 = baseline
  guildHHI: number;              // [0, 1] commercial slot concentration proxy
  channels: UnrestChannelVector; // [0, 100] per channel
  dominantChannel: UnrestChannel;
  compositeUnrest: number;       // [0, 100]
  lastUpdatedTick: number;
}

export type DopplerWavePhase = 'epicenter' | 'near_ring' | 'mid_ring' | 'far_tail';

export type DopplerWaveType =
  | 'judicial'
  | 'cataclysm'
  | 'war'
  | 'faith'
  | 'economic'
  | 'dynastic';

export interface RippleObligation {
  id: string;
  sourceEventId: string;
  targetBurgId?: string;
  targetRealmId?: string;
  tag: CausalTag;
  channel: UnrestChannel;
  delta: number;                 // dimensionless intensity [-1, 1]
  delayMonths: number;
  dueTick: number;
  applied: boolean;
  wavePhase?: DopplerWavePhase;
  hopDistance?: number;          // 0 = epicenter, 1 = near, 2 = mid, 3 = far tail
  waveType?: DopplerWaveType;
  waveLabel?: string;
}

type BurgWithNeeds = Burg & { laborAndNeedState?: SettlementLaborAndNeedState };
type WorldWithRipples = Omit<WorldState, 'pendingRipples'> & {
  pendingRipples?: RippleObligation[];
  realmMedianTaxRatio?: Record<string, number>;
};

const CHANNELS: readonly UnrestChannel[] = [
  'subsistence',
  'extraction',
  'dignity',
  'autonomy',
  'fairness',
];

function getTick(world: WorldState): number {
  return (world.currentYear || 1042) * 12 + (world.month || 1);
}

/**
 * Computes dimensionless guild concentration HHI proxy in [0, 1] from active slot levels.
 */
function computeGuildHHIProxy(burg: Burg): number {
  const levels = Object.values(burg.buildingSlots || {})
    .map((s) => (s && s.level > 0 && !s.dilapidated ? s.level : 0))
    .filter((v) => v > 0);
  if (levels.length === 0) return 0.25;
  const total = levels.reduce((a, b) => a + b, 0);
  if (total <= 0) return 0.25;
  let hhi = 0;
  for (const lv of levels) {
    const share = lv / total;
    hhi += share * share;
  }
  return Math.round(clamp01(hhi) * 1000) / 1000;
}

/**
 * Computes real wage ratio extending the existing burg.laborScarcityMult field.
 * High mortality -> higher laborScarcityMult -> higher realWageRatio (attenuated by guild HHI).
 */
export function computeRealWageRatio(burg: Burg): {
  realWageRatio: number;
  guildHHI: number;
} {
  const scarcity = clamp(burg.laborScarcityMult ?? 1.0, 0.85, 1.8);
  const guildHHI = computeGuildHHIProxy(burg);
  // Monopoly guild concentration depresses wage pass-through
  const raw = scarcity * (1 - 0.22 * guildHHI) + (burg.devastation ? -Math.min(0.18, burg.devastation / 500) : 0);
  return {
    realWageRatio: Math.round(clamp(raw, 0.5, 2.2) * 1000) / 1000,
    guildHHI,
  };
}

function getOrCreateNeedState(burg: Burg, world: WorldState): SettlementLaborAndNeedState {
  const slot = burg as BurgWithNeeds;
  if (slot.laborAndNeedState) return slot.laborAndNeedState;
  const { realWageRatio, guildHHI } = computeRealWageRatio(burg);
  const seedBase = clamp(burg.unrest || 0, 0, 100) * 0.35;
  const st: SettlementLaborAndNeedState = {
    realWageRatio,
    guildHHI,
    channels: {
      subsistence: seedBase,
      extraction: seedBase * 0.8,
      dignity: seedBase * 0.5,
      autonomy: seedBase * 0.5,
      fairness: seedBase * 0.5,
    },
    dominantChannel: 'subsistence',
    compositeUnrest: clamp(burg.unrest || 0, 0, 100),
    lastUpdatedTick: getTick(world),
  };
  slot.laborAndNeedState = st;
  return st;
}

/**
 * Monthly 5-channel unmet-need accumulator (purely dimensionless ratios).
 * In SHADOW: logs disagreement against burg.unrest without mutating burg.
 * In LIVE: updates laborAndNeedState and blends a bounded wage/channel signal onto burg.
 */
export function stepSettlementLaborAndNeeds(
  burg: Burg,
  realm: Realm | undefined,
  world: WorldState
): SettlementLaborAndNeedState | null {
  const mode = getDepthFlag(world, 'consequence_density');
  if (mode === 'OFF') return null;

  const st = getOrCreateNeedState(burg, world);
  const { realWageRatio, guildHHI } = computeRealWageRatio(burg);
  const mkt = world.economy?.burgMarkets?.[burg.id];
  const grain = mkt?.markets?.Grain;

  // 1. Subsistence: grainPrice / basePrice adjusted by realWageRatio, plus reserve buffer ratio
  const priceRatio = grain ? safeRatio(grain.currentPrice, Math.max(0.5, grain.basePrice), 1) : 1;
  const realFoodStrain = clamp01((safeRatio(priceRatio, realWageRatio, 1) - 1.0) / 1.4);
  const reserveDeficit = clamp01(1 - safeRatio(burg.monthsOfFoodReserves ?? 4, 3.0, 1));
  const subsistencePressure = Math.max(realFoodStrain, reserveDeficit) * 100;

  // 2. Extraction: taxPolicy intensity relative to SoL buffer
  const taxRatio =
    realm?.budget?.taxPolicy === 'Extortionate'
      ? 1.0
      : realm?.budget?.taxPolicy === 'High'
      ? 0.68
      : realm?.budget?.taxPolicy === 'Normal'
      ? 0.34
      : 0.10;
  const solBuffer = clamp((burg.standardOfLiving ?? 1.0) / 1.2, 0.4, 1.6);
  const extractionPressure = clamp01(safeRatio(taxRatio, solBuffer, taxRatio)) * 100;

  // 3. Dignity: recent devastation & tyranny pressure
  const dignityPressure =
    clamp01((realm?.tyranny || 0) / 70 * 0.65 + (burg.devastation || 0) / 100 * 0.55) * 100;

  // 4. Autonomy: centralization × cultural/religious mismatch
  const authRatio =
    realm?.realmLaws?.authority === 'Absolute'
      ? 1.0
      : realm?.realmLaws?.authority === 'High'
      ? 0.7
      : realm?.realmLaws?.authority === 'Limited'
      ? 0.35
      : 0.1;
  const cultMismatch =
    realm?.cultureId && burg.cultureId && realm.cultureId !== burg.cultureId ? 1.0 : 0.25;
  const faithMismatch =
    realm?.religionId && burg.religionId && realm.religionId !== burg.religionId ? 0.85 : 0.15;
  const autonomyPressure = clamp01(authRatio * Math.max(cultMismatch, faithMismatch)) * 100;

  // 5. Fairness: share of recent non-lawful verdicts in this realm
  const recentSentences = (world.judicialSentences || [])
    .filter((s) => s.realmId === burg.stateId && (world.currentYear || 1042) - s.year <= 6)
    .slice(0, 12);
  const unfairShare =
    recentSentences.length > 0
      ? recentSentences.filter((s) => s.legalityVerdict !== 'Lawful').length / recentSentences.length
      : 0;
  const fairnessPressure = clamp01(unfairShare * 1.1 + (guildHHI > 0.45 ? 0.18 : 0)) * 100;

  const pressures: UnrestChannelVector = {
    subsistence: subsistencePressure,
    extraction: extractionPressure,
    dignity: dignityPressure,
    autonomy: autonomyPressure,
    fairness: fairnessPressure,
  };

  // Smooth exponential integration so variables never freeze or jump abruptly
  const alpha = 0.12;
  const nextChannels = { ...st.channels };
  let dominantChannel: UnrestChannel = 'subsistence';
  let maxVal = -1;
  let sum = 0;

  for (const ch of CHANNELS) {
    const val = Math.round(clamp(st.channels[ch] * (1 - alpha) + pressures[ch] * alpha, 0, 100) * 10) / 10;
    nextChannels[ch] = val;
    sum += val;
    if (val > maxVal) {
      maxVal = val;
      dominantChannel = ch;
    }
  }

  const compositeUnrest = Math.round(clamp(sum / CHANNELS.length * 0.55 + maxVal * 0.45, 0, 100) * 10) / 10;
  const nextState: SettlementLaborAndNeedState = {
    realWageRatio,
    guildHHI,
    channels: nextChannels,
    dominantChannel,
    compositeUnrest,
    lastUpdatedTick: getTick(world),
  };

  if (mode === 'SHADOW') {
    recordShadowDisagreement(world, {
      module: 'consequence_density',
      tick: nextState.lastUpdatedTick,
      year: world.currentYear || 1042,
      entityId: burg.id,
      seam: `unrest:${dominantChannel}`,
      baseline: burg.unrest || 0,
      proposed: compositeUnrest,
      delta: Math.round((compositeUnrest - (burg.unrest || 0)) * 10) / 10,
      note: `wage=${realWageRatio}`,
    });
    return nextState;
  }

  (burg as BurgWithNeeds).laborAndNeedState = nextState;
  // Blend composite channels gently with legacy unrest so existing UI/riots stay stable
  const blended = clamp(Math.round(((burg.unrest || 0) * 0.72 + compositeUnrest * 0.28) * 10) / 10, 0, 100);
  burg.unrest = Math.max(burg.unrestFloor || 0, blended);

  // Post-mortality labor scarcity pushes peasant/artisan wages organically upward
  // Wages TRACK labor scarcity (up when scarce, back down when it normalizes)
  // instead of compounding upward forever. Bounded at 1.6x baseline.
  if (burg.strata?.Peasants) {
    const p = burg.strata.Peasants as { averageIncome: number; baselineIncome?: number };
    if (p.baselineIncome === undefined) p.baselineIncome = p.averageIncome;
    const target = p.baselineIncome * clamp(realWageRatio, 0.75, 1.6);
    p.averageIncome = Math.round((p.averageIncome * 0.85 + target * 0.15) * 10) / 10;
  }
  return nextState;
}

/**
 * Ripple Contract Enforcer: queues >= 2 downstream obligations from a major event
 * and records causal edges in D3.
 */
export function registerEventRipples(
  world: WorldState,
  sourceEventId: string,
  ripples: Array<{
    targetBurgId?: string;
    targetRealmId?: string;
    tag: CausalTag;
    channel: UnrestChannel;
    delta: number;
    delayMonths: number;
    wavePhase?: DopplerWavePhase;
    hopDistance?: number;
    waveType?: DopplerWaveType;
    waveLabel?: string;
  }>
): void {
  const mode = getDepthFlag(world, 'consequence_density');
  if (mode === 'OFF' || ripples.length === 0) return;

  const host = world as WorldWithRipples;
  if (!host.pendingRipples) host.pendingRipples = [];
  const tick = getTick(world);

  ripples.forEach((r, idx) => {
    const ob: RippleObligation = {
      id: `rip_${sourceEventId}_${idx}`,
      sourceEventId,
      targetBurgId: r.targetBurgId,
      targetRealmId: r.targetRealmId,
      tag: r.tag,
      channel: r.channel,
      delta: clamp(r.delta, -1, 1),
      delayMonths: Math.max(0, Math.round(r.delayMonths)),
      dueTick: tick + Math.max(0, Math.round(r.delayMonths)),
      applied: false,
      wavePhase: r.wavePhase,
      hopDistance: r.hopDistance,
      waveType: r.waveType,
      waveLabel: r.waveLabel,
    };
    host.pendingRipples!.push(ob);
    recordCausalEdge(world, {
      causeEventId: sourceEventId,
      effectEventId: ob.id,
      weight: Math.abs(ob.delta),
      tag: ob.tag,
      lagMonths: ob.delayMonths,
    });
  });

  if (host.pendingRipples.length > 1500) {
    host.pendingRipples = host.pendingRipples.filter((r) => !r.applied).slice(-1000);
  }
}

export interface DopplerWaveInput {
  sourceEventId: string;
  waveType: DopplerWaveType;
  tag: CausalTag;
  sourceBurgId?: string;
  sourceRealmId?: string;
  intensity: number;             // signed dimensionless intensity [-1, 1] (negative = calming wave)
  epicenterChannel: UnrestChannel;
  nearChannel?: UnrestChannel;
  midChannel?: UnrestChannel;
  tailChannel?: UnrestChannel;
  nearTag?: CausalTag;
  tailTag?: CausalTag;
  maxNearBurgs?: number;
  maxMidBurgs?: number;
  maxTailRealms?: number;
  epicenterDelayMonths?: number;
  label?: string;
}

function burgCoords(b: Burg): { x: number; y: number } | null {
  const anyB = b as { x?: number; y?: number };
  if (typeof anyB.x === 'number' && typeof anyB.y === 'number' && Number.isFinite(anyB.x) && Number.isFinite(anyB.y)) {
    return { x: anyB.x, y: anyB.y };
  }
  return null;
}

function distSq(a: Burg, b: Burg): number | null {
  const ca = burgCoords(a);
  const cb = burgCoords(b);
  if (!ca || !cb) return null;
  const dx = ca.x - cb.x;
  const dy = ca.y - cb.y;
  return dx * dx + dy * dy;
}

/**
 * Emits a Doppler-shifted spatial-temporal wave from an event epicenter:
 * - Epicenter (hop 0, high frequency / sharp peak, immediate)
 * - Near ring (hop 1, attenuated, 1-2 mo lag, closest same-realm settlements)
 * - Mid ring  (hop 2, further attenuated, 3-5 mo lag, outer/border settlements)
 * - Far tail  (hop 3, stretched red-shifted echo, 6-10 mo lag, neighboring realms)
 *
 * Delegates to registerEventRipples so OFF/SHADOW/LIVE isolation and causal graph
 * edge recording remain strictly unified.
 */
export function registerDopplerWave(
  world: WorldState,
  input: DopplerWaveInput
): RippleObligation[] | number {
  const mode = getDepthFlag(world, 'consequence_density');
  if (mode === 'OFF') return 0;

  const baseIntensity = clamp(input.intensity, -1, 1);
  if (Math.abs(baseIntensity) < 0.04) return 0;

  const burgs = world.burgs || [];
  const realms = world.realms || [];
  const realmById = new Map(realms.map((r) => [r.id, r]));

  const cleanSourceBurgId = input.sourceBurgId?.replace(/^holding_/, '');
  let epicenter = cleanSourceBurgId
    ? burgs.find((b) => b.id === cleanSourceBurgId)
    : undefined;
  const sourceRealmId = input.sourceRealmId || epicenter?.stateId;
  const sourceRealm = sourceRealmId ? realmById.get(sourceRealmId) : undefined;

  if (!epicenter && sourceRealm) {
    epicenter =
      (sourceRealm.capitalBurgId ? burgs.find((b) => b.id === sourceRealm.capitalBurgId) : undefined) ||
      burgs
        .filter((b) => b.stateId === sourceRealm.id)
        .sort((a, b) => (b.population || 0) - (a.population || 0))[0];
  }

  const wave: Array<{
    targetBurgId?: string;
    targetRealmId?: string;
    tag: CausalTag;
    channel: UnrestChannel;
    delta: number;
    delayMonths: number;
    wavePhase: DopplerWavePhase;
    hopDistance: number;
    waveType: DopplerWaveType;
    waveLabel?: string;
  }> = [];

  const roundDelta = (v: number) => Math.round(clamp(v, -1, 1) * 1000) / 1000;
  const epiDelay = Math.max(0, Math.round(input.epicenterDelayMonths ?? 0));

  // 1. Epicenter (compressed sharp peak)
  if (epicenter) {
    wave.push({
      targetBurgId: epicenter.id,
      tag: input.tag,
      channel: input.epicenterChannel,
      delta: roundDelta(baseIntensity),
      delayMonths: epiDelay,
      wavePhase: 'epicenter',
      hopDistance: 0,
      waveType: input.waveType,
      waveLabel: input.label,
    });
  } else if (sourceRealmId) {
    wave.push({
      targetRealmId: sourceRealmId,
      tag: input.tag,
      channel: input.epicenterChannel,
      delta: roundDelta(baseIntensity * 0.85),
      delayMonths: epiDelay,
      wavePhase: 'epicenter',
      hopDistance: 0,
      waveType: input.waveType,
      waveLabel: input.label,
    });
  }

  // Rank other burgs by geographic distance from epicenter (or realm match + pop fallback)
  const usedBurgIds = new Set<string>(epicenter ? [epicenter.id] : []);
  const otherBurgs = burgs.filter((b) => !usedBurgIds.has(b.id));
  const sortedByProximity = [...otherBurgs].sort((a, b) => {
    if (epicenter) {
      const da = distSq(epicenter, a);
      const db = distSq(epicenter, b);
      if (da !== null && db !== null && da !== db) return da - db;
    }
    const aSame = sourceRealmId && a.stateId === sourceRealmId ? 0 : 1;
    const bSame = sourceRealmId && b.stateId === sourceRealmId ? 0 : 1;
    if (aSame !== bSame) return aSame - bSame;
    return (b.population || 0) - (a.population || 0);
  });

  // 2. Near Ring (closest same-realm settlements, 1-2 mo lag, ~0.58x intensity)
  const maxNear = input.maxNearBurgs ?? 2;
  const nearCandidates = sortedByProximity
    .filter((b) => !sourceRealmId || b.stateId === sourceRealmId)
    .slice(0, maxNear);
  nearCandidates.forEach((b, idx) => {
    usedBurgIds.add(b.id);
    wave.push({
      targetBurgId: b.id,
      tag: input.nearTag || input.tag,
      channel: input.nearChannel || input.epicenterChannel,
      delta: roundDelta(baseIntensity * (idx === 0 ? 0.58 : 0.48)),
      delayMonths: epiDelay + 1 + idx,
      wavePhase: 'near_ring',
      hopDistance: 1,
      waveType: input.waveType,
      waveLabel: input.label,
    });
  });

  // 3. Mid Ring (outer/border settlements, 3-5 mo lag, ~0.32x intensity)
  const maxMid = input.maxMidBurgs ?? 2;
  const midCandidates = sortedByProximity
    .filter((b) => !usedBurgIds.has(b.id))
    .slice(0, maxMid);
  midCandidates.forEach((b, idx) => {
    usedBurgIds.add(b.id);
    wave.push({
      targetBurgId: b.id,
      tag: input.nearTag || input.tag,
      channel: input.midChannel || input.nearChannel || 'autonomy',
      delta: roundDelta(baseIntensity * (idx === 0 ? 0.32 : 0.25)),
      delayMonths: epiDelay + 3 + idx * 2,
      wavePhase: 'mid_ring',
      hopDistance: 2,
      waveType: input.waveType,
      waveLabel: input.label,
    });
  });

  // 4. Far Tail (neighboring realms, stretched 6-10 mo lag, ~0.18x intensity)
  const maxTail = input.maxTailRealms ?? 2;
  const neighborRealms = realms
    .filter((r) => r.id !== sourceRealmId)
    .sort((a, b) => {
      const aCap = a.capitalBurgId ? burgs.find((x) => x.id === a.capitalBurgId) : undefined;
      const bCap = b.capitalBurgId ? burgs.find((x) => x.id === b.capitalBurgId) : undefined;
      if (epicenter && aCap && bCap) {
        const da = distSq(epicenter, aCap);
        const db = distSq(epicenter, bCap);
        if (da !== null && db !== null && da !== db) return da - db;
      }
      const aRel = Math.abs(sourceRealm?.diplomaticRelations?.[a.id] ?? 0);
      const bRel = Math.abs(sourceRealm?.diplomaticRelations?.[b.id] ?? 0);
      return bRel - aRel;
    })
    .slice(0, maxTail);

  neighborRealms.forEach((nr, idx) => {
    wave.push({
      targetRealmId: nr.id,
      tag: input.tailTag || 'reputation',
      channel: input.tailChannel || 'dignity',
      delta: roundDelta(baseIntensity * (idx === 0 ? 0.19 : 0.13)),
      delayMonths: epiDelay + 6 + idx * 3,
      wavePhase: 'far_tail',
      hopDistance: 3,
      waveType: input.waveType,
      waveLabel: input.label,
    });
  });

  if (wave.length === 0) return 0;
  registerEventRipples(world, input.sourceEventId, wave);
  return wave.length;
}

/**
 * Executes due ripple obligations each monthly tick (no-op in OFF / SHADOW).
 */
export function stepPendingRipplesMonthly(world: WorldState): number {
  const mode = getDepthFlag(world, 'consequence_density');
  if (mode !== 'LIVE') return 0;

  const host = world as WorldWithRipples;
  if (!host.pendingRipples || host.pendingRipples.length === 0) return 0;

  const tick = getTick(world);
  let appliedCount = 0;

  for (const ob of host.pendingRipples) {
    if (ob.applied || ob.dueTick > tick) continue;
    if (ob.targetBurgId) {
      const burg = (world.burgs || []).find((b) => b.id === ob.targetBurgId);
      if (burg) {
        const st = getOrCreateNeedState(burg, world);
        st.channels[ob.channel] = clamp(
          Math.round((st.channels[ob.channel] + ob.delta * 25) * 10) / 10,
          0,
          100
        );
        burg.unrest = clamp(Math.round(((burg.unrest || 0) + ob.delta * 10) * 10) / 10, 0, 100);
      }
    } else if (ob.targetRealmId) {
      const realm = (world.realms || []).find((r) => r.id === ob.targetRealmId);
      if (realm) {
        if (ob.channel === 'dignity') {
          realm.tyranny = clamp(Math.round(((realm.tyranny || 0) + ob.delta * 10) * 10) / 10, 0, 100);
        } else {
          // Far-tail / realm-wide non-dignity ripples nudge the seat/capital's matching need channel gently
          const cap =
            (realm.capitalBurgId ? (world.burgs || []).find((b) => b.id === realm.capitalBurgId) : undefined) ||
            (world.burgs || []).find((b) => b.stateId === realm.id);
          if (cap) {
            const st = getOrCreateNeedState(cap, world);
            st.channels[ob.channel] = clamp(
              Math.round((st.channels[ob.channel] + ob.delta * 14) * 10) / 10,
              0,
              100
            );
            cap.unrest = clamp(Math.round(((cap.unrest || 0) + ob.delta * 6) * 10) / 10, 0, 100);
          }
        }
      }
    }
    ob.applied = true;
    appliedCount++;
  }

  host.pendingRipples = host.pendingRipples.filter((r) => !r.applied);
  return appliedCount;
}