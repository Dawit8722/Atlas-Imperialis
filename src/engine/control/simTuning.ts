// src/engine/control/simTuning.ts
// B1–B6: Save-visible balance tuning knobs & control profile presets.

import type { WorldState } from '../../types/world';

export type ControlProfileId = 'absolutist' | 'sovereign' | 'constitutional' | 'observer';

export interface SimTuning {
  /** Multiplier for royal decree gold costs (0.5 – 2.0). */
  decreeCostMult: number;
  /** Multiplier for monthly unrest pressure from taxation & extraction (0.5 – 2.0). */
  unrestPressureMult: number;
  /** Multiplier for AI diplomatic and military aggression (0.25 – 2.0). */
  aiAggressionMult: number;
  /** Multiplier for treasury reserve safety cushions held by delegated ministers (0.5 – 2.0). */
  ministerReserveMult: number;
  /** Whether delegated council portfolios may automatically act during time jumps. */
  allowDelegationOnJump: boolean;
  /** Tyranny penalty multiplier for harsh judicial verdicts (0.5 – 2.0). */
  tyrannyMult: number;
}

export interface ControlProfileMeta {
  id: ControlProfileId;
  label: string;
  tagline: string;
  defaultAutoDelegate: boolean;
  allowsDirectDecrees: boolean;
  recommendedTuning: SimTuning;
}

export const DEFAULT_SIM_TUNING: SimTuning = {
  decreeCostMult: 1.0,
  unrestPressureMult: 1.0,
  aiAggressionMult: 1.0,
  ministerReserveMult: 1.0,
  allowDelegationOnJump: true,
  tyrannyMult: 1.0,
};

export const CONTROL_PROFILE_PRESETS: Record<ControlProfileId, ControlProfileMeta> = {
  absolutist: {
    id: 'absolutist',
    label: 'Absolutist',
    tagline: 'Direct royal command over every levy, charter, and sentence with minimal council friction.',
    defaultAutoDelegate: false,
    allowsDirectDecrees: true,
    recommendedTuning: {
      decreeCostMult: 0.85,
      unrestPressureMult: 1.15,
      aiAggressionMult: 1.1,
      ministerReserveMult: 0.8,
      allowDelegationOnJump: false,
      tyrannyMult: 0.8,
    },
  },
  sovereign: {
    id: 'sovereign',
    label: 'Sovereign',
    tagline: 'Balanced medieval rule — act directly or sign reversible mandates for trusted ministers.',
    defaultAutoDelegate: true,
    allowsDirectDecrees: true,
    recommendedTuning: { ...DEFAULT_SIM_TUNING },
  },
  constitutional: {
    id: 'constitutional',
    label: 'Constitutional',
    tagline: 'Shared governance with steeper tyranny costs, strong estates, and cautious Crown fisc.',
    defaultAutoDelegate: true,
    allowsDirectDecrees: true,
    recommendedTuning: {
      decreeCostMult: 1.1,
      unrestPressureMult: 1.0,
      aiAggressionMult: 0.85,
      ministerReserveMult: 1.35,
      allowDelegationOnJump: true,
      tyrannyMult: 1.35,
    },
  },
  observer: {
    id: 'observer',
    label: 'Observer',
    tagline: 'Hands-off chronicle watch — AI governs all crowns while you inspect the living world.',
    defaultAutoDelegate: false,
    allowsDirectDecrees: false,
    recommendedTuning: {
      decreeCostMult: 1.0,
      unrestPressureMult: 1.0,
      aiAggressionMult: 1.0,
      ministerReserveMult: 1.0,
      allowDelegationOnJump: false,
      tyrannyMult: 1.0,
    },
  },
};

export function getControlProfile(world: WorldState): ControlProfileMeta {
  const id = (world.settings?.controlProfile || 'sovereign') as ControlProfileId;
  return CONTROL_PROFILE_PRESETS[id] || CONTROL_PROFILE_PRESETS.sovereign;
}

export function getEffectiveSimTuning(world: WorldState): SimTuning {
  const profile = getControlProfile(world);
  const raw = world.settings?.simTuning;
  return {
    decreeCostMult: clampNum(raw?.decreeCostMult ?? profile.recommendedTuning.decreeCostMult, 0.5, 2.0),
    unrestPressureMult: clampNum(raw?.unrestPressureMult ?? profile.recommendedTuning.unrestPressureMult, 0.5, 2.0),
    aiAggressionMult: clampNum(raw?.aiAggressionMult ?? profile.recommendedTuning.aiAggressionMult, 0.25, 2.0),
    ministerReserveMult: clampNum(raw?.ministerReserveMult ?? profile.recommendedTuning.ministerReserveMult, 0.5, 2.0),
    allowDelegationOnJump: raw?.allowDelegationOnJump ?? profile.recommendedTuning.allowDelegationOnJump,
    tyrannyMult: clampNum(raw?.tyrannyMult ?? profile.recommendedTuning.tyrannyMult, 0.5, 2.0),
  };
}

export function scaleDecreeCost(world: WorldState, baseCost: number): number {
  if (baseCost <= 0) return 0;
  return Math.max(1, Math.round(baseCost * getEffectiveSimTuning(world).decreeCostMult));
}

function clampNum(v: number, lo: number, hi: number): number {
  if (!Number.isFinite(v)) return lo;
  return Math.min(hi, Math.max(lo, v));
}
