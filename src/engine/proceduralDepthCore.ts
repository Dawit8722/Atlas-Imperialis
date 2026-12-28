// src/engine/proceduralDepthCore.ts
import type { WorldState } from '../types/world';
import type {
  DepthFlagMode,
  DepthModuleKey,
  ShadowDisagreementEntry,
  ShadowDisagreementRecord,
} from '../types/depth';

export type {
  DepthFlagMode,
  DepthModuleKey,
  ShadowDisagreementEntry,
  ShadowDisagreementRecord,
};

const MAX_SHADOW_DISAGREEMENTS = 400;

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

export function safeRatio(numerator: number, denominator: number, fallback = 0): number {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator === 0) {
    return fallback;
  }
  const out = numerator / denominator;
  return Number.isFinite(out) ? out : fallback;
}

function hashStringToUint32(input: string): number {
  // FNV-1a 32-bit followed by Murmur3-style avalanche mixing
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

export function counterUnit(
  seed: string | number,
  stream: string,
  entityId: string | number,
  tick: number,
  salt: string | number = ''
): number {
  const key = `${seed}|${stream}|${entityId}|${tick}|${salt}`;
  const h = hashStringToUint32(key);
  return h / 4294967296;
}

export function counterNormal(
  seed: string | number,
  stream: string,
  entityId: string | number,
  tick: number,
  salt: string | number = ''
): number {
  // Box-Muller transform with floor away from 0 to avoid log(0)
  const u1 = Math.max(1e-7, counterUnit(seed, stream, entityId, tick, `${salt}:u1`));
  const u2 = counterUnit(seed, stream, entityId, tick, `${salt}:u2`);
  return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
}

/**
 * Stream-isolated deterministic [0, 1) draw bound to world seed, year, and month.
 * Toggling unrelated systems cannot shift RNG outcomes on other streams.
 */
export function worldRand(
  world: WorldState | undefined | null,
  stream: string,
  entityId: string | number,
  salt: string | number = ''
): number {
  if (!world) return counterUnit('default', stream, entityId, 0, salt);
  const seed = world.settings?.seed ?? 'world';
  const tick = (world.currentYear || 1042) * 12 + (world.month || 1);
  return counterUnit(seed, stream, entityId, tick, salt);
}

/**
 * Monotonic deterministic ID generator persisted on world.nextEntityIdCounter.
 * Falls back to a local counter only if no world reference is provided.
 */
let _fallbackEntitySeq = 0;
export function nextDeterministicId(
  world: WorldState | undefined | null,
  prefix: string
): string {
  if (!world) {
    _fallbackEntitySeq = (_fallbackEntitySeq + 1) >>> 0;
    return `${prefix}_${_fallbackEntitySeq}`;
  }
  const next = (world.nextEntityIdCounter ?? 0) + 1;
  world.nextEntityIdCounter = next;
  return `${prefix}_${world.currentYear || 1042}_${next}`;
}

export function getDepthFlag(
  world: WorldState | undefined | null,
  moduleKey: DepthModuleKey
): DepthFlagMode {
  if (!world) return 'OFF';
  const mode = world.depthFlags?.[moduleKey];
  if (mode === 'LIVE' || mode === 'SHADOW' || mode === 'OFF') {
    return mode;
  }
  return 'OFF';
}

export function recordShadowDisagreement(
  world: WorldState | undefined | null,
  entry: ShadowDisagreementRecord
): void {
  if (!world) return;
  if (!world.shadowAuditLog) {
    world.shadowAuditLog = [];
  }
  world.shadowAuditLog.push(entry);
  if (world.shadowAuditLog.length > MAX_SHADOW_DISAGREEMENTS) {
    world.shadowAuditLog.splice(0, world.shadowAuditLog.length - MAX_SHADOW_DISAGREEMENTS);
  }
}
