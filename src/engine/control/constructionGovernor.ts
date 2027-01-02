// SLOW-BUILD: construction duration grows exponentially with target tier so
// Lv.1 works finish in a season and Lv.5 cathedrals span generations.
export const CONSTRUCTION_CURVE = {
  baseMonths: 12,   // Lv.1
  tierGrowth: 2.0,  // each tier doubles
  capMonths: 240,   // 20 years hard ceiling
} as const;

export function constructionMonthsForTier(targetTier: number): number {
  const t = Math.max(1, Math.round(targetTier));
  const raw = CONSTRUCTION_CURVE.baseMonths * Math.pow(CONSTRUCTION_CURVE.tierGrowth, t - 1);
  return Math.min(CONSTRUCTION_CURVE.capMonths, Math.round(raw));
}
// Lv1 = 12mo · Lv2 = 24mo · Lv3 = 48mo (4y) · Lv4 = 96mo (8y) · Lv5 = 192mo (16y)