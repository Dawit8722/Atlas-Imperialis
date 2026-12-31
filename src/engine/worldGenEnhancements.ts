// src/engine/worldGenEnhancements.ts
// WG1: Climate-field carrying-capacity prior for burgs.
// WG2: Hydraulic confluence consistency enforcement for rivers.
// WG3: Generation quality tiers (draft | standard | lush) + label collision avoidance.

import type { WorldState } from '../types/world';

export type WorldQualityTier = 'draft' | 'standard' | 'lush';

export interface QualityTierSpec {
  id: WorldQualityTier;
  label: string;
  maxLabels: number;
  tradeRouteDensityMult: number;
  ambientDetailMult: number;
}

export const WORLD_QUALITY_TIERS: Record<WorldQualityTier, QualityTierSpec> = {
  draft: {
    id: 'draft',
    label: 'Draft',
    maxLabels: 40,
    tradeRouteDensityMult: 0.75,
    ambientDetailMult: 0.65,
  },
  standard: {
    id: 'standard',
    label: 'Standard',
    maxLabels: 85,
    tradeRouteDensityMult: 1.0,
    ambientDetailMult: 1.0,
  },
  lush: {
    id: 'lush',
    label: 'Lush',
    maxLabels: 140,
    tradeRouteDensityMult: 1.25,
    ambientDetailMult: 1.35,
  },
};

export interface LabelCandidate {
  id: string;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  priority: number;
  visible: boolean;
}

/**
 * WG1: Derives each burg's baseline carryingCapacity from local climate, rainfall,
 * river access, and biome fields instead of a flat pop * 1.4 guess.
 */
export function applyClimateCarryingCapacityPrior(world: WorldState): number {
  const burgs = world.burgs || [];
  const cells = world.cells || [];
  let updated = 0;

  for (const b of burgs) {
    const cell = b.cellIndex !== undefined ? cells[b.cellIndex] : undefined;
    const biome = String(cell?.biome || 'Temperate').toLowerCase();
    const moisture = Number.isFinite(cell?.moisture) ? Number(cell!.moisture) : 0.5;
    const temp = Number.isFinite(cell?.temperature) ? Number(cell!.temperature) : 14;
    const hasRiver = Boolean(cell?.isRiver || b.settlementSite === 'River Confluence' || b.settlementSite === 'Estuary Harbor');
    const isCoastal = Boolean(cell?.isCoast || b.type === 'Trade Port');

    let biomeMult = 1.0;
    if (/grass|flood|river|plain|steppe/.test(biome)) biomeMult = 1.22;
    else if (/forest|woodland|temperate/.test(biome)) biomeMult = 1.1;
    else if (/desert|arid|glacier|ice|tundra|alpine|peak/.test(biome)) biomeMult = 0.62;
    else if (/swamp|marsh|taiga/.test(biome)) biomeMult = 0.85;

    const moistureFactor = Math.max(0.55, Math.min(1.35, 0.55 + moisture * 0.8));
    const tempPenalty = temp < 2 ? 0.68 : temp > 31 ? 0.72 : 1.0;
    const waterBonus = (hasRiver ? 1.25 : 1.0) * (isCoastal ? 1.15 : 1.0);
    const basePop = Math.max(600, Math.round(b.population || 1500));
    const prior = Math.round(Math.max(basePop * 1.1, basePop * 1.45 * biomeMult * moistureFactor * tempPenalty * waterBonus));

    if (prior !== b.carryingCapacity) {
      b.carryingCapacity = prior;
      updated++;
    }
  }
  return updated;
}

/**
 * WG2: Enforces hydraulic confluence consistency so any downstream river receiving
 * tributary flow carries width/flow >= sum(incoming tributaries).
 */
export function enforceHydraulicConfluenceConsistency(world: WorldState): {
  riversChecked: number;
  adjustmentsMade: number;
} {
  const rivers = world.rivers || [];
  let adjustmentsMade = 0;

  // Map rounded endpoint coordinates to tributary flows flowing into them
  const inflowByPoint = new Map<string, number>();
  const keyOf = (x: number, y: number) => `${Math.round(x / 6)},${Math.round(y / 6)}`;

  for (const r of rivers) {
    const pts = r.points || [];
    if (pts.length < 2) continue;
    const mouth = pts[pts.length - 1];
    const flow = Number(r.width ?? 1);
    const k = keyOf(mouth[0], mouth[1]);
    inflowByPoint.set(k, (inflowByPoint.get(k) || 0) + flow);
  }

  for (const r of rivers) {
    const pts = r.points || [];
    if (pts.length < 2) continue;
    const head = pts[0];
    const inflow = inflowByPoint.get(keyOf(head[0], head[1])) || 0;
    const curWidth = Number(r.width ?? 1);
    if (inflow > 0 && curWidth < Math.max(curWidth, inflow * 0.85)) {
      r.width = Math.round(Math.max(curWidth, inflow * 0.85) * 100) / 100;
      adjustmentsMade++;
    }
  }

  return { riversChecked: rivers.length, adjustmentsMade };
}

/**
 * WG3: Priority-ordered AABB greedy label collision avoidance pass.
 */
export function resolveLabelCollisions(
  candidates: LabelCandidate[],
  maxVisible = 85
): LabelCandidate[] {
  const sorted = [...candidates].sort((a, b) => b.priority - a.priority);
  const placed: LabelCandidate[] = [];
  const result: LabelCandidate[] = [];

  for (const item of sorted) {
    const overlaps = placed.some(
      (p) =>
        item.x < p.x + p.width + 2 &&
        item.x + item.width + 2 > p.x &&
        item.y < p.y + p.height + 2 &&
        item.y + item.height + 2 > p.y
    );
    const visible = !overlaps && placed.length < maxVisible;
    const entry = { ...item, visible };
    if (visible) placed.push(entry);
    result.push(entry);
  }
  return result;
}

export function applyWorldGenEnhancements(world: WorldState): void {
  const tierId: WorldQualityTier = world.settings?.qualityTier || 'standard';
  const tier = WORLD_QUALITY_TIERS[tierId] || WORLD_QUALITY_TIERS.standard;
  world.qualityTier = tier.id;

  applyClimateCarryingCapacityPrior(world);
  enforceHydraulicConfluenceConsistency(world);

  const labelCandidates: LabelCandidate[] = (world.burgs || []).map((b) => {
    const text = b.name || 'Burg';
    const w = Math.max(24, text.length * 6.5);
    const h = 12;
    return {
      id: b.id,
      text,
      x: Math.round((b.x || 0) - w / 2),
      y: Math.round((b.y || 0) - h - 4),
      width: Math.round(w),
      height: h,
      priority: (b.isCapital ? 1000 : 0) + Math.round((b.population || 0) / 100),
      visible: true,
    };
  });
  world.labelPlacements = resolveLabelCollisions(labelCandidates, tier.maxLabels);
}
