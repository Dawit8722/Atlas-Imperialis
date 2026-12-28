// src/engine/dispositionEngine.ts
import type { Character, WorldState } from '../types/world';
import {
  clamp,
  clamp01,
  counterNormal,
  counterUnit,
  getDepthFlag,
  recordShadowDisagreement,
} from './proceduralDepthCore';

export type DispositionAxisKey =
  | 'sensory_gain'
  | 'threat_bias'
  | 'reward_drive'
  | 'recovery_rate'
  | 'pain_tolerance'
  | 'illness_load';

export type RegulationStrategy = 'suppress' | 'reappraise' | 'ruminate' | 'act_out';

export type DecisionContextKey =
  | 'war_utility'
  | 'trial_severity'
  | 'plot_hostility'
  | 'fiscal_risk'
  | 'marriage_selectivity';

export type DispositionVector = Record<DispositionAxisKey, number>;

export interface RegulationBanditState {
  counts: Record<RegulationStrategy, number>;
  avgPayoff: Record<RegulationStrategy, number>;
}

export interface BehaviorHistogram {
  aggressive: number;
  conciliatory: number;
  extractive: number;
  cautious: number;
  pious: number;
}

export interface CharacterDispositionState {
  constitution: DispositionVector; // Heritable biological/temperamental baseline [0, 1]
  development: DispositionVector;  // Learned history offset [-0.35, +0.35]
  bandit: RegulationBanditState;
  publicBehavior: BehaviorHistogram;
  privateBehavior: BehaviorHistogram;
  personaGap: number;              // [0, 1] Jensen-Shannon divergence (public || private)
  lastUpdatedTick: number;
}

export interface AppraisalEvent {
  tick: number;
  valence: number;              // [-1, +1]
  agency: number;               // [-1, +1] (self-caused vs external)
  expectancyViolation: number;  // [0, 1] surprise magnitude
  isThreat?: boolean;
  isLoss?: boolean;
  isIllnessOrWound?: boolean;
  isReward?: boolean;
}

export const DISPOSITION_AXES: readonly DispositionAxisKey[] = [
  'sensory_gain',
  'threat_bias',
  'reward_drive',
  'recovery_rate',
  'pain_tolerance',
  'illness_load',
];

const REGULATION_STRATEGIES: readonly RegulationStrategy[] = [
  'suppress',
  'reappraise',
  'ruminate',
  'act_out',
];

function emptyHistogram(): BehaviorHistogram {
  return { aggressive: 1, conciliatory: 1, extractive: 1, cautious: 1, pious: 1 };
}

function getWorldSeed(world: WorldState): string {
  return String(world.settings?.seed ?? 'world');
}

function getWorldTick(world: WorldState): number {
  return (world.currentYear || 1042) * 12 + (world.month || 1);
}

/**
 * Pure numeric culture prior derived deterministically from culture key.
 * Never reads culture names or string literals.
 */
function sampleCulturePrior(
  seed: string,
  cultureKey: string,
  axis: DispositionAxisKey
): number {
  const u = counterNormal(seed, 'd1_culture_prior', cultureKey || 'default', 0, axis);
  return clamp(0.5 + u * 0.12, 0.25, 0.75);
}

/**
 * Reads numeric character stats as soft initialization priors (content-free).
 */
function inferNumericStatPrior(char: Character, axis: DispositionAxisKey): number {
  const statRatio = (v: number | undefined) => clamp01(((v ?? 10) - 4) / 16);
  switch (axis) {
    case 'sensory_gain':
      return clamp01(statRatio(char.baseLearning) * 0.5 + statRatio(char.baseIntrigue) * 0.5);
    case 'threat_bias':
      return clamp01(
        statRatio(char.baseIntrigue) * 0.45 + clamp01((char.paranoia ?? 25) / 100) * 0.55
      );
    case 'reward_drive':
      return clamp01(
        clamp01((char.ambitionScore ?? 50) / 100) * 0.6 + statRatio(char.baseMartial) * 0.4
      );
    case 'recovery_rate':
      return clamp01(
        statRatio(char.baseDiplomacy) * 0.4 + (1 - clamp01((char.stress ?? 0) / 300)) * 0.6
      );
    case 'pain_tolerance':
      return clamp01(statRatio(char.baseProwess) * 0.65 + statRatio(char.baseMartial) * 0.35);
    case 'illness_load':
      return clamp01(
        (char.age ?? 25) > 50 ? 0.35 + ((char.age ?? 50) - 50) * 0.015 : 0.18
      );
  }
}

export function getEffectiveDisposition(state: CharacterDispositionState): DispositionVector {
  const out = {} as DispositionVector;
  for (const ax of DISPOSITION_AXES) {
    out[ax] = clamp01(state.constitution[ax] + state.development[ax]);
  }
  return out;
}

export function getOrCreateDisposition(
  char: Character,
  world: WorldState,
  charById?: Map<string, Character>
): CharacterDispositionState {
  const slot = char as Character & { dispositionState?: CharacterDispositionState };
  if (slot.dispositionState) return slot.dispositionState;

  const seed = getWorldSeed(world);
  const cultureKey = char.cultureId || char.realmCultureId || char.realmId || 'default';
  const lookup = charById ?? new Map((world.characters || []).map((c) => [c.id, c]));
  const father = char.knownFatherId ? lookup.get(char.knownFatherId) : undefined;
  const mother = char.motherId ? lookup.get(char.motherId) : undefined;

  const fatherConst = (
    father as (Character & { dispositionState?: CharacterDispositionState }) | undefined
  )?.dispositionState?.constitution;
  const motherConst = (
    mother as (Character & { dispositionState?: CharacterDispositionState }) | undefined
  )?.dispositionState?.constitution;

  const constitution = {} as DispositionVector;
  const development = {} as DispositionVector;

  for (const ax of DISPOSITION_AXES) {
    const muCulture = sampleCulturePrior(seed, cultureKey, ax);
    const statPrior = inferNumericStatPrior(char, ax);
    let base: number;
    if (fatherConst && motherConst) {
      // Mid-parental inheritance with regression to cultural mean + mutation
      const midParent = 0.5 * (fatherConst[ax] + motherConst[ax]);
      const mut = counterNormal(seed, 'd1_inherit', char.id, char.birthYear ?? 0, ax) * 0.11;
      base = 0.65 * midParent + 0.25 * muCulture + 0.10 * statPrior + mut;
    } else if (fatherConst || motherConst) {
      const oneParent = (fatherConst || motherConst)![ax];
      const mut = counterNormal(seed, 'd1_inherit', char.id, char.birthYear ?? 0, ax) * 0.13;
      base = 0.45 * oneParent + 0.35 * muCulture + 0.20 * statPrior + mut;
    } else {
      const noise = counterNormal(seed, 'd1_init', char.id, char.birthYear ?? 0, ax) * 0.14;
      base = 0.45 * muCulture + 0.55 * statPrior + noise;
    }
    constitution[ax] = clamp01(Math.round(base * 1000) / 1000);
    development[ax] = 0;
  }

  const state: CharacterDispositionState = {
    constitution,
    development,
    bandit: {
      counts: { suppress: 1, reappraise: 1, ruminate: 1, act_out: 1 },
      avgPayoff: { suppress: 0, reappraise: 0, ruminate: 0, act_out: 0 },
    },
    publicBehavior: emptyHistogram(),
    privateBehavior: emptyHistogram(),
    personaGap: 0,
    lastUpdatedTick: getWorldTick(world),
  };

  slot.dispositionState = state;
  return state;
}

/**
 * Updates learned disposition offsets from an appraised event.
 * Runs in SHADOW (computes/logs) or LIVE (stores back onto actor).
 */
export function applyEventAppraisal(
  char: Character,
  ev: AppraisalEvent,
  world: WorldState
): DispositionVector {
  const mode = getDepthFlag(world, 'disposition_engine');
  const st = getOrCreateDisposition(char, world);
  const c = st.constitution;
  const surprise = clamp01(ev.expectancyViolation);
  const negMag = ev.valence < 0 ? -ev.valence : 0;
  const posMag = ev.valence > 0 ? ev.valence : 0;

  const delta: Partial<DispositionVector> = {
    threat_bias:
      (ev.isThreat || ev.isLoss ? negMag * surprise * (0.04 + 0.08 * c.sensory_gain) : 0) -
      posMag * 0.015 * c.recovery_rate,
    reward_drive:
      (ev.isReward ? posMag * 0.04 * (0.6 + 0.8 * c.reward_drive) : 0) -
      (ev.isLoss ? negMag * 0.025 * (1 - c.pain_tolerance) : 0),
    recovery_rate: posMag * 0.02 * ev.agency - negMag * 0.02 * (1 - c.recovery_rate),
    pain_tolerance: ev.isIllnessOrWound || ev.isLoss ? 0.02 * (ev.agency > 0 ? 1 : 0.4) : 0,
    illness_load: ev.isIllnessOrWound
      ? 0.08 * (1 - c.pain_tolerance * 0.4)
      : -0.004 * c.recovery_rate,
    sensory_gain: surprise * 0.01 * (ev.valence < 0 ? 1 : 0.3),
  };

  const nextDev = { ...st.development };
  for (const ax of DISPOSITION_AXES) {
    nextDev[ax] = clamp(
      Math.round((nextDev[ax] + (delta[ax] || 0)) * 10000) / 10000,
      -0.35,
      0.35
    );
  }

  if (mode === 'LIVE') {
    st.development = nextDev;
    st.lastUpdatedTick = ev.tick;
  } else if (mode === 'SHADOW') {
    const netShift = DISPOSITION_AXES.reduce(
      (s, ax) => s + Math.abs(nextDev[ax] - st.development[ax]),
      0
    );
    recordShadowDisagreement(world, {
      module: 'disposition_engine',
      tick: ev.tick,
      year: world.currentYear || 1042,
      entityId: char.id,
      seam: 'applyEventAppraisal',
      baseline: 0,
      proposed: netShift,
      delta: netShift,
      note: 'appraisal_shift',
    });
  }
  return nextDev;
}

/**
 * Contextual bandit choosing emotional regulation strategy to minimize stress.
 */
export function selectRegulationStrategy(
  char: Character,
  stressLoad: number,
  world: WorldState
): { strategy: RegulationStrategy; stressDelta: number } {
  const st = getOrCreateDisposition(char, world);
  const eff = getEffectiveDisposition(st);
  const seed = getWorldSeed(world);
  const tick = getWorldTick(world);
  const eps = 0.12;
  let strategy: RegulationStrategy;

  if (counterUnit(seed, 'd1_reg_eps', char.id, tick, 'explore') < eps) {
    const idx = Math.floor(
      counterUnit(seed, 'd1_reg_pick', char.id, tick, 'rand') * REGULATION_STRATEGIES.length
    );
    strategy = REGULATION_STRATEGIES[idx];
  } else {
    let best: RegulationStrategy = 'reappraise';
    let bestVal = -Infinity;
    for (const strat of REGULATION_STRATEGIES) {
      const prior =
        strat === 'reappraise'
          ? eff.recovery_rate * 0.6 + eff.sensory_gain * 0.2
          : strat === 'suppress'
          ? eff.pain_tolerance * 0.5 + (1 - eff.sensory_gain) * 0.2
          : strat === 'act_out'
          ? eff.reward_drive * 0.45 + eff.threat_bias * 0.35
          : eff.threat_bias * 0.3 + (1 - eff.recovery_rate) * 0.45;
      const val = st.bandit.avgPayoff[strat] * 0.65 + prior * 0.35;
      if (val > bestVal) {
        bestVal = val;
        best = strat;
      }
    }
    strategy = best;
  }

  // Stress delta normalized relative to incoming load (negative = relief)
  const reliefFactor =
    strategy === 'reappraise'
      ? 0.45 * eff.recovery_rate
      : strategy === 'suppress'
      ? 0.22 * eff.pain_tolerance - 0.12 * eff.sensory_gain
      : strategy === 'act_out'
      ? 0.30 * eff.reward_drive - 0.08
      : -0.25 * (1 - eff.recovery_rate);

  const stressDelta = Math.round(-stressLoad * reliefFactor * 100) / 100;
  const payoff = -stressDelta;

  if (getDepthFlag(world, 'disposition_engine') === 'LIVE') {
    const n = st.bandit.counts[strategy] + 1;
    st.bandit.counts[strategy] = n;
    st.bandit.avgPayoff[strategy] =
      st.bandit.avgPayoff[strategy] + (payoff - st.bandit.avgPayoff[strategy]) / n;
  }

  return { strategy, stressDelta };
}

function normalizeHist(h: BehaviorHistogram): number[] {
  const arr = [h.aggressive, h.conciliatory, h.extractive, h.cautious, h.pious];
  const sum = arr.reduce((a, b) => a + b, 0) || 1;
  return arr.map((v) => v / sum);
}

/**
 * Computes normalized Jensen-Shannon divergence in [0, 1] between public & private action logs.
 */
export function computePersonaGap(
  pub: BehaviorHistogram,
  priv: BehaviorHistogram
): number {
  const p = normalizeHist(pub);
  const q = normalizeHist(priv);
  let js = 0;
  for (let i = 0; i < p.length; i++) {
    const m = 0.5 * (p[i] + q[i]);
    if (p[i] > 0 && m > 0) js += 0.5 * p[i] * Math.log2(p[i] / m);
    if (q[i] > 0 && m > 0) js += 0.5 * q[i] * Math.log2(q[i] / m);
  }
  return Math.round(clamp01(js) * 1000) / 1000;
}

export function recordBehaviorChannel(
  char: Character,
  channel: keyof BehaviorHistogram,
  isPrivate: boolean,
  world: WorldState
): void {
  if (getDepthFlag(world, 'disposition_engine') !== 'LIVE') return;
  const st = getOrCreateDisposition(char, world);
  if (isPrivate) st.privateBehavior[channel] += 1;
  else st.publicBehavior[channel] += 1;
  st.personaGap = computePersonaGap(st.publicBehavior, st.privateBehavior);
}

/**
 * Emergent pairwise chemistry in [-1, +1] — no hardcoded archetypes or name literals.
 * High-threat, high-persona-gap ruler + popular low-threat subordinate naturally diverge.
 */
export function computePairwiseChemistry(
  a: Character,
  b: Character,
  world: WorldState
): number {
  const dA = getEffectiveDisposition(getOrCreateDisposition(a, world));
  const dB = getEffectiveDisposition(getOrCreateDisposition(b, world));
  const sA = getOrCreateDisposition(a, world);
  const sB = getOrCreateDisposition(b, world);

  const threatMismatch = Math.abs(dA.threat_bias - dB.threat_bias);
  const styleDist =
    (Math.abs(dA.sensory_gain - dB.sensory_gain) +
      Math.abs(dA.reward_drive - dB.reward_drive) +
      Math.abs(dA.recovery_rate - dB.recovery_rate)) /
    3;
  const trustAffinity =
    (1 - 0.5 * (dA.threat_bias + dB.threat_bias)) *
    (1 - 0.5 * (sA.personaGap + sB.personaGap));

  const raw = 0.9 * trustAffinity - 0.65 * threatMismatch - 0.45 * styleDist + 0.15;
  return Math.round(clamp(raw, -1, 1) * 1000) / 1000;
}

/**
 * Single additive decision seam: returns 0 when OFF or SHADOW (logs disagreement in SHADOW).
 */
export function evaluateDispositionBias(
  actor: Character,
  context: DecisionContextKey,
  world: WorldState,
  baselineValue = 0
): number {
  const mode = getDepthFlag(world, 'disposition_engine');
  if (mode === 'OFF') return 0;

  const d = getEffectiveDisposition(getOrCreateDisposition(actor, world));
  let proposed = 0;

  switch (context) {
    case 'war_utility':
      proposed =
        (d.reward_drive - 0.5) * 0.45 +
        (d.pain_tolerance - 0.5) * 0.25 +
        (d.threat_bias - 0.5) * 0.20;
      break;
    case 'trial_severity':
      proposed =
        (d.threat_bias - 0.5) * 0.5 +
        (0.5 - d.recovery_rate) * 0.25 +
        (0.5 - d.sensory_gain) * 0.15;
      break;
    case 'plot_hostility':
      proposed =
        (d.threat_bias - 0.5) * 0.55 +
        (d.reward_drive - 0.5) * 0.30 -
        (d.recovery_rate - 0.5) * 0.20;
      break;
    case 'fiscal_risk':
      proposed =
        (d.reward_drive - 0.5) * 0.60 -
        (d.threat_bias - 0.5) * 0.25 -
        (d.sensory_gain - 0.5) * 0.20;
      break;
    case 'marriage_selectivity':
      proposed =
        (d.sensory_gain - 0.5) * 0.35 +
        (d.threat_bias - 0.5) * 0.35 +
        (d.reward_drive - 0.5) * 0.20;
      break;
  }

  proposed = Math.round(proposed * 1000) / 1000;

  if (mode === 'SHADOW') {
    recordShadowDisagreement(world, {
      module: 'disposition_engine',
      tick: getWorldTick(world),
      year: world.currentYear || 1042,
      entityId: actor.id,
      seam: `bias:${context}`,
      baseline: baselineValue,
      proposed: baselineValue + proposed,
      delta: proposed,
    });
    return 0;
  }
  return proposed;
}