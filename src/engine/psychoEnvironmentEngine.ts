// src/engine/psychoEnvironmentEngine.ts
import type { Burg, Character, WorldState } from '../types/world';
import { ReligionEngine } from './religion/religionEngine';
import { getOrCreateDisposition, getEffectiveDisposition } from './dispositionEngine';
import { clamp, clamp01, getDepthFlag, recordShadowDisagreement } from './proceduralDepthCore';

export interface PsychophysicalEnvironment {
  thermalStress: number;      // [0, 1] deviation from mild ambient temperature
  illuminanceDeficit: number; // [0, 1] winter/high-moisture gloom
  crowding: number;           // [0, 1] population / carryingCapacity
  particulate: number;        // [0, 1] devastation + industrial/smoke proxy
  privacyDeficit: number;     // [0, 1] court density / low fortification separation
}

export interface PsychoRecoveryDelta {
  sensoryLoad: number;
  faithAffordance: number;
  netStressDelta: number; // Bounded & reversible monthly change
}

/**
 * Computes physical environment from existing world cell, season & settlement stocks.
 * Zero proper nouns or authored room names.
 */
export function computePsychophysicalEnvironment(
  burg: Burg | undefined,
  world: WorldState
): PsychophysicalEnvironment {
  const cell = burg?.cellIndex !== undefined ? world.cells?.[burg.cellIndex] : undefined;
  const season = world.currentSeason || 'Spring';
  const seasonTempOffset =
    season === 'Winter' ? -0.28 : season === 'Summer' ? 0.18 : season === 'Autumn' ? -0.05 : 0;

  const ambientTemp = clamp01((cell?.temperature ?? 0.5) + seasonTempOffset);
  // Shelter buffers temperature extremes proportional to built slot density
  const builtLevels = Object.values(burg?.buildingSlots || {}).reduce(
    (sum, sl) => sum + (sl?.level || 0),
    0
  );
  const shelterFactor = clamp01(builtLevels / 18);
  const thermalStress = clamp01(Math.abs(ambientTemp - 0.52) * 2.1 * (1 - 0.45 * shelterFactor));

  const illuminanceDeficit = clamp01(
    (season === 'Winter' ? 0.55 : season === 'Autumn' ? 0.25 : 0.08) +
      (cell?.moisture ?? 0.45) * 0.25 -
      shelterFactor * 0.12
  );

  const pop = Math.max(1, burg?.population || 1500);
  const cap = Math.max(pop, burg?.carryingCapacity || pop * 1.25);
  const crowding = clamp01((pop / cap - 0.45) / 0.75);

  const devastation = clamp01((burg?.devastation || 0) / 100);
  const particulate = clamp01(devastation * 0.75 + (burg?.mines?.length ? 0.18 : 0));

  const privacyDeficit = clamp01(
    burg?.isCapital ? 0.65 - 0.25 * shelterFactor : 0.30 * crowding
  );

  return { thermalStress, illuminanceDeficit, crowding, particulate, privacyDeficit };
}

/**
 * Pure numeric faith regulation valve:
 * - High syncretism / sanctuary protection / mercy lowers accumulated guilt/stress
 * - High dread / war zeal / suppression without relief raises load
 */
export function computeFaithRegulationAffordance(
  char: Character,
  world: WorldState
): number {
  const realm = world.realms?.find((r) => r.id === char.realmId);
  const rel = ReligionEngine.getCompiledReligion(
    world,
    char.religionId || char.realmReligionId || realm?.religionId || realm?.religion
  );
  if (!rel) return 1.0;

  const absolutionValve =
    clamp01((rel.syncretismLevel || 0) / 2) * 0.35 +
    clamp01((rel.sanctuaryProtectionBonus || 0) / 0.5) * 0.25 +
    clamp01((rel.epidemicResistanceBonus || 0) / 0.3) * 0.15;

  const dreadLoad =
    clamp01(((rel.warDesireMult || 1) - 0.8) / 0.8) * 0.28 +
    clamp01((rel.battleZealBonus || 0) / 4) * 0.20 +
    clamp01((rel.heresySuppressionBonus || 0) / 0.4) * 0.18;

  return clamp(1.0 + absolutionValve - dreadLoad, 0.55, 1.45);
}

/**
 * Pure step computing monthly stress/recovery delta from D1 sensory_gain × D2 environment × faith affordance.
 * Bounded in [-4, +4] so it cannot run away or break existing stress coping curves.
 */
export function evaluateMonthlyPsychoEnvironment(
  char: Character,
  burg: Burg | undefined,
  world: WorldState
): PsychoRecoveryDelta {
  const disp = getEffectiveDisposition(getOrCreateDisposition(char, world));
  const env = computePsychophysicalEnvironment(burg, world);

  const envIntensity =
    0.26 * env.thermalStress +
    0.16 * env.illuminanceDeficit +
    0.24 * env.crowding +
    0.20 * env.particulate +
    0.14 * env.privacyDeficit;

  // Inner product <env, sensory_gain>
  const sensoryLoad = clamp01(envIntensity * (0.45 + 1.1 * disp.sensory_gain));
  const faithAffordance = computeFaithRegulationAffordance(char, world);
  const recovery = disp.recovery_rate * (1 - sensoryLoad) * faithAffordance;

  const netStressDelta = clamp(
    Math.round((sensoryLoad - recovery * 0.72) * 5.0 * 100) / 100,
    -4,
    4
  );

  return { sensoryLoad, faithAffordance, netStressDelta };
}

export function stepActorPsychoEnvironment(
  char: Character,
  burg: Burg | undefined,
  world: WorldState
): number {
  const mode = getDepthFlag(world, 'psycho_environment');
  if (mode === 'OFF' || !char.isAlive) return 0;

  const res = evaluateMonthlyPsychoEnvironment(char, burg, world);
  if (mode === 'SHADOW') {
    recordShadowDisagreement(world, {
      module: 'psycho_environment',
      tick: (world.currentYear || 1042) * 12 + (world.month || 1),
      year: world.currentYear || 1042,
      entityId: char.id,
      seam: 'monthlyStressRecovery',
      baseline: char.stress || 0,
      proposed: clamp((char.stress || 0) + res.netStressDelta, 0, 300),
      delta: res.netStressDelta,
    });
    return 0;
  }

  char.stress = clamp(Math.round(((char.stress || 0) + res.netStressDelta) * 10) / 10, 0, 300);
  return res.netStressDelta;
}