// src/engine/dynamics/climateMarketEngine.ts
// WD6: Markov climate epoch transitions & causal disaster chains via recordCausalEdge.
// WD7: Explicit monthly market price formation from stockpiles, elasticity, and trade-route arbitrage.

import type { WorldState } from '../../types/world';
import { getDepthFlag, recordShadowDisagreement } from '../proceduralDepthCore';
import { recordCausalEdge } from '../causalGraphEngine';
import { appendToLedger } from '../canonicalLedgerEngine';

type EpochName = 'Temperate Equilibrium' | 'Great Frost' | 'Prolonged Drought' | 'Golden Harvest';

const EPOCH_ORDER: readonly EpochName[] = [
  'Temperate Equilibrium',
  'Golden Harvest',
  'Prolonged Drought',
  'Great Frost',
];

const MARKOV_MATRIX: Record<EpochName, Record<EpochName, number>> = {
  'Temperate Equilibrium': { 'Temperate Equilibrium': 0.58, 'Golden Harvest': 0.16, 'Prolonged Drought': 0.14, 'Great Frost': 0.12 },
  'Golden Harvest': { 'Temperate Equilibrium': 0.3, 'Golden Harvest': 0.55, 'Prolonged Drought': 0.11, 'Great Frost': 0.04 },
  'Prolonged Drought': { 'Temperate Equilibrium': 0.32, 'Golden Harvest': 0.1, 'Prolonged Drought': 0.5, 'Great Frost': 0.08 },
  'Great Frost': { 'Temperate Equilibrium': 0.3, 'Golden Harvest': 0.04, 'Prolonged Drought': 0.1, 'Great Frost': 0.56 },
};

function hash01(seedStr: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
}

// ---------------------------------------------------------------------------
// WD6 — Markov Climate Epochs & Causal Disaster Chains
// ---------------------------------------------------------------------------
export function stepClimateMarkovChainsMonthly(world: WorldState): {
  mode: 'OFF' | 'SHADOW' | 'LIVE';
  transitioned: boolean;
  epochName: string;
} {
  const mode = getDepthFlag(world, 'climate_markov_chains');
  if (mode === 'OFF') {
    return { mode, transitioned: false, epochName: String(world.climateEpoch?.type || 'Temperate Equilibrium') };
  }

  const curYear = world.currentYear || 1042;
  const curMonth = world.month || 1;
  // Transition check once per year in January
  if (curMonth !== 1) {
    return { mode, transitioned: false, epochName: String(world.climateEpoch?.type || 'Temperate Equilibrium') };
  }

  const currentEpochRaw = String(world.climateEpoch?.type || 'Temperate Equilibrium');
  const currentEpoch: EpochName = (EPOCH_ORDER.includes(currentEpochRaw as EpochName)
    ? currentEpochRaw
    : 'Temperate Equilibrium') as EpochName;
  const row = MARKOV_MATRIX[currentEpoch];
  const roll = hash01(`${world.settings?.seed || 'atlas'}_climate_${curYear}`);
  let acc = 0;
  let nextEpoch: EpochName = currentEpoch;
  for (const cand of EPOCH_ORDER) {
    acc += row[cand];
    if (roll <= acc) {
      nextEpoch = cand;
      break;
    }
  }

  const transitioned = nextEpoch !== currentEpoch;
  if (!transitioned) {
    return { mode, transitioned: false, epochName: currentEpoch };
  }

  if (mode === 'SHADOW') {
    recordShadowDisagreement(world, {
      module: 'climate_markov_chains',
      tick: curYear * 12 + curMonth,
      year: curYear,
      entityId: 'global_climate',
      seam: 'epoch_transition',
      baseline: EPOCH_ORDER.indexOf(currentEpoch),
      proposed: EPOCH_ORDER.indexOf(nextEpoch),
      delta: EPOCH_ORDER.indexOf(nextEpoch) - EPOCH_ORDER.indexOf(currentEpoch),
      note: `${currentEpoch} -> ${nextEpoch}`,
    });
    return { mode, transitioned: false, epochName: currentEpoch };
  }

  const harvestMod =
    nextEpoch === 'Golden Harvest'
      ? 1.15
      : nextEpoch === 'Temperate Equilibrium'
      ? 1.0
      : nextEpoch === 'Prolonged Drought'
      ? 0.84
      : 0.78;

  world.climateEpoch = {
    type: nextEpoch,
    startYear: curYear,
    yearsRemaining: 12,
    harvestMult: harvestMod,
    frozenSeaLanes: nextEpoch === 'Great Frost',
    winterHeatMult: nextEpoch === 'Great Frost' ? 1.45 : 1.0,
  };

  const evId = `hist_climate_${curYear}_${nextEpoch.replace(/\s+/g, '_').toLowerCase()}`;
  appendToLedger(world, {
    id: evId,
    year: curYear,
    month: curMonth,
    category: 'Great Cataclysm',
    title: `Climate Shifts to ${nextEpoch}`,
    description: `Chronicles mark a transition from ${currentEpoch} into a ${nextEpoch} (harvest yield ×${harvestMod.toFixed(2)}).`,
    rootCauseTag: 'scarcity',
    sourceSystem: 'climate_markov_chains',
    severity: nextEpoch === 'Great Frost' || nextEpoch === 'Prolonged Drought' ? 'major' : 'notable',
  });

  // Record explicit causal chain link to any active famine burg
  const stressed = (world.burgs || []).find((b) => b.isStarving || b.foodSecurity === 'FAMINE');
  if (stressed) {
    recordCausalEdge(world, {
      causeEventId: evId,
      effectEventId: `famine_pressure_${stressed.id}_${curYear}`,
      weight: 0.72,
      tag: 'scarcity',
      lagMonths: 3,
      actorIds: [stressed.id],
    });
  }

  return { mode, transitioned: true, epochName: nextEpoch };
}

// ---------------------------------------------------------------------------
// WD7 — Explicit Market Price Formation (Stockpiles, Elasticity & Arbitrage)
// ---------------------------------------------------------------------------
export function stepMarketPriceElasticityMonthly(world: WorldState): {
  mode: 'OFF' | 'SHADOW' | 'LIVE';
  pricesUpdated: number;
  arbitrageLinks: number;
} {
  const mode = getDepthFlag(world, 'market_price_elasticity');
  if (mode === 'OFF') return { mode, pricesUpdated: 0, arbitrageLinks: 0 };

  const markets = world.economy?.burgMarkets;
  if (!markets) return { mode, pricesUpdated: 0, arbitrageLinks: 0 };

  const curYear = world.currentYear || 1042;
  const curMonth = world.month || 1;
  let pricesUpdated = 0;
  let arbitrageLinks = 0;

  // 1. Elasticity-driven local price adjustment toward scarcity equilibrium
  for (const [burgId, bMarket] of Object.entries(markets)) {
    const goods = bMarket?.markets;
    if (!goods) continue;
    for (const [goodName, entry] of Object.entries(goods)) {
      if (!entry || !Number.isFinite(entry.basePrice) || entry.basePrice <= 0) continue;
      const base = entry.basePrice;
      const curPrice = Number.isFinite(entry.currentPrice) && entry.currentPrice > 0 ? entry.currentPrice : base;
      const consumption = Math.max(0.5, entry.monthlyConsumption || 1);
      const stockpile = Math.max(0, entry.stockpile || 0);
      const monthsCover = stockpile / consumption;
      // Elasticity: low cover lifts prices, glut lowers prices, bounded [0.35x, 3.2x]
      const scarcityTarget =
        monthsCover < 1.5
          ? base * Math.min(3.2, 1 + (1.5 - monthsCover) * 0.9)
          : monthsCover > 6
          ? base * Math.max(0.35, 1 - Math.min(0.65, (monthsCover - 6) * 0.04))
          : base;
      const proposed = Math.max(
        base * 0.35,
        Math.min(base * 3.2, Math.round((curPrice * 0.78 + scarcityTarget * 0.22) * 100) / 100)
      );
      if (Math.abs(proposed - curPrice) < 0.02) continue;

      if (mode === 'SHADOW') {
        if (Math.abs(proposed - curPrice) / base >= 0.15) {
          recordShadowDisagreement(world, {
            module: 'market_price_elasticity',
            tick: curYear * 12 + curMonth,
            year: curYear,
            entityId: `${burgId}:${goodName}`,
            seam: 'price_formation',
            baseline: curPrice,
            proposed,
            delta: Math.round((proposed - curPrice) * 100) / 100,
          });
        }
        continue;
      }

      entry.lastMonthPrice = curPrice;
      entry.currentPrice = proposed;
      pricesUpdated++;
    }
  }

  // 2. Trade-route spatial arbitrage damping extreme spreads between connected burgs
  if (mode === 'LIVE') {
    for (const r of world.tradeNetwork?.routes || []) {
      if ((r.blockedMonthsRemaining || 0) > 0) continue;
      const mA = markets[r.fromBurgId]?.markets;
      const mB = markets[r.toBurgId]?.markets;
      if (!mA || !mB) continue;
      const key = r.primaryGood && mA[r.primaryGood as keyof typeof mA] ? r.primaryGood : 'Grain';
      const gA = mA[key as keyof typeof mA];
      const gB = mB[key as keyof typeof mB];
      if (!gA || !gB || !Number.isFinite(gA.currentPrice) || !Number.isFinite(gB.currentPrice)) continue;
      const spread = gA.currentPrice - gB.currentPrice;
      if (Math.abs(spread) < 0.25) continue;
      const step = spread * 0.08;
      const baseA = gA.basePrice || 1;
      const baseB = gB.basePrice || 1;
      gA.currentPrice = Math.max(baseA * 0.35, Math.min(baseA * 3.2, Math.round((gA.currentPrice - step) * 100) / 100));
      gB.currentPrice = Math.max(baseB * 0.35, Math.min(baseB * 3.2, Math.round((gB.currentPrice + step) * 100) / 100));
      arbitrageLinks++;
    }
  }

  return { mode, pricesUpdated, arbitrageLinks };
}
