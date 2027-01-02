// SLOW-BUILD governor: bounds organic settlement development per year with a
// logistic brake, exempts player decrees and post-cataclysm recovery.
import type { WorldState } from '../../types/world';

export const DEV_GOVERNOR = {
  annualCapBase: 0.9,   // max organic Dev/yr at Dev 0
  ceiling: 105,
  exponent: 1.6,        // higher = harder crawl in the late game
  cooldownBase: 2,
  cooldownDevStep: 20,
  maxConcurrentProjects: 1,
} as const;

export function maxAnnualDevGain(dev: number): number {
  const headroom = Math.max(0, 1 - dev / DEV_GOVERNOR.ceiling);
  return DEV_GOVERNOR.annualCapBase * Math.pow(headroom, DEV_GOVERNOR.exponent);
}

export function applyDevelopmentGovernor(world: WorldState): number {
  const y = world.currentYear || 1042;
  let clamped = 0;
  for (const b of world.burgs || []) {
    const dev = b.developmentLevel ?? 0;
    const baseline = b.devGovernorBaseline ?? dev;
    const decree = b.decreeDevThisYear || 0;
    const built = b.builtDevThisYear || 0;
    const organic = dev - baseline - decree - built;

    // Recovery allowance: rebuilding lost Dev is not new development.
    const recovering =
      (b.postWarRecoveryYears || 0) > 0 ||
      (b.devastation || 0) >= 15 ||
      (b.population || 0) < (b.rollingPeakPop10Yr || b.population || 0) * 0.85;
    const cap = maxAnnualDevGain(baseline) + (recovering ? 1.2 : 0);

    if (organic > cap) {
      b.developmentLevel = Math.round((baseline + decree + built + cap) * 100) / 100;
      clamped++;
    }
    b.devGovernorBaseline = b.developmentLevel ?? 0;
    b.decreeDevThisYear = 0;
    b.builtDevThisYear = 0;
  }
  return clamped;
}