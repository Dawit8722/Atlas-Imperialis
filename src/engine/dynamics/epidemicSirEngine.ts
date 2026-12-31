// src/engine/dynamics/epidemicSirEngine.ts
// WD2: Exact-integer per-burg S/I/R-lite epidemic compartments spreading along world.tradeRoutes.
// Invariant: susceptible + infected + recovered === Math.round(burg.population) at all times.

import type { Burg, WorldState } from '../../types/world';
import { getDepthFlag, recordShadowDisagreement } from '../proceduralDepthCore';
import { appendToLedger } from '../canonicalLedgerEngine';

export interface BurgEpidemicSIR {
  burgId: string;
  susceptible: number;
  infected: number;
  recovered: number;
  cumulativeDeaths: number;
  lastUpdatedTick: number;
}

export interface EpidemicSirStepSummary {
  mode: 'OFF' | 'SHADOW' | 'LIVE';
  activeInfectedBurgs: number;
  totalInfected: number;
  totalNewInfections: number;
  totalRecoveries: number;
  totalDeaths: number;
  maxConservationResidual: number;
  shadowLogged: number;
}

function getApothecaryMitigation(burg: Burg): number {
  const slots = burg.buildingSlots || {};
  const level =
    (slots['apothecary']?.level || 0) +
    (slots['hospital']?.level || 0) +
    (slots['aqueduct']?.level || 0) +
    (slots['sanitation']?.level || 0);
  return Math.max(0.4, 1 - level * 0.12);
}

function buildTradeAdjacency(world: WorldState): Map<string, Set<string>> {
  const adj = new Map<string, Set<string>>();
  for (const r of world.tradeNetwork?.routes || []) {
    if (!r.fromBurgId || !r.toBurgId) continue;
    if ((r.blockedMonthsRemaining || 0) > 0) continue;
    if (!adj.has(r.fromBurgId)) adj.set(r.fromBurgId, new Set());
    if (!adj.has(r.toBurgId)) adj.set(r.toBurgId, new Set());
    adj.get(r.fromBurgId)!.add(r.toBurgId);
    adj.get(r.toBurgId)!.add(r.fromBurgId);
  }
  return adj;
}

function reconcileCompartmentToPop(c: BurgEpidemicSIR, pop: number): void {
  const target = Math.max(0, Math.round(pop));
  c.susceptible = Math.max(0, Math.round(c.susceptible));
  c.infected = Math.max(0, Math.round(c.infected));
  c.recovered = Math.max(0, Math.round(c.recovered));
  let diff = target - (c.susceptible + c.infected + c.recovered);
  if (diff > 0) {
    c.susceptible += diff;
  } else if (diff < 0) {
    let take = -diff;
    const fromS = Math.min(c.susceptible, take);
    c.susceptible -= fromS;
    take -= fromS;
    const fromR = Math.min(c.recovered, take);
    c.recovered -= fromR;
    take -= fromR;
    const fromI = Math.min(c.infected, take);
    c.infected -= fromI;
  }
}

export function stepEpidemicSirMonthly(world: WorldState): EpidemicSirStepSummary {
  const mode = getDepthFlag(world, 'epidemic_sir');
  if (mode === 'OFF') {
    return {
      mode,
      activeInfectedBurgs: 0,
      totalInfected: 0,
      totalNewInfections: 0,
      totalRecoveries: 0,
      totalDeaths: 0,
      maxConservationResidual: 0,
      shadowLogged: 0,
    };
  }

  const burgs = world.burgs || [];
  if (burgs.length === 0) {
    return {
      mode,
      activeInfectedBurgs: 0,
      totalInfected: 0,
      totalNewInfections: 0,
      totalRecoveries: 0,
      totalDeaths: 0,
      maxConservationResidual: 0,
      shadowLogged: 0,
    };
  }

  const curYear = world.currentYear || 1042;
  const curMonth = world.month || 1;
  const tick = curYear * 12 + curMonth;
  const adj = buildTradeAdjacency(world);
  const existing = world.epidemicCompartments || {};
  const working: Record<string, BurgEpidemicSIR> = {};

  for (const b of burgs) {
    const pop = Math.max(0, Math.round(b.population || 0));
    const prev = existing[b.id];
    const c: BurgEpidemicSIR = prev
      ? { ...prev }
      : {
          burgId: b.id,
          susceptible: pop,
          infected: 0,
          recovered: 0,
          cumulativeDeaths: 0,
          lastUpdatedTick: tick,
        };
    reconcileCompartmentToPop(c, pop);
    working[b.id] = c;
  }

  // Seed from active world.epidemics if present and compartment map has zero active cases
  const activePlagues = (world.epidemics || []).filter((ep) => (ep.monthsRemaining || 0) > 0);
  const anyAlreadyInfected = Object.values(working).some((c) => c.infected > 0);
  if (activePlagues.length > 0 && !anyAlreadyInfected) {
    for (const ep of activePlagues) {
      const provSet = new Set(ep.infectedProvinceIds || []);
      for (const b of burgs) {
        if (!provSet.has(b.countyId) && !provSet.has(b.stateId) && !provSet.has(b.id)) continue;
        const c = working[b.id];
        if (c && c.susceptible >= 20) {
          const seed = Math.max(5, Math.min(c.susceptible, Math.round(c.susceptible * 0.025)));
          c.susceptible -= seed;
          c.infected += seed;
        }
      }
    }
  }

  let totalNewInfections = 0;
  let totalRecoveries = 0;
  let totalDeaths = 0;
  let activeInfectedBurgs = 0;
  let totalInfected = 0;
  let maxConservationResidual = 0;
  let shadowLogged = 0;

  for (const b of burgs) {
    const c = working[b.id];
    const pop = Math.max(1, c.susceptible + c.infected + c.recovered);
    const mitigation = getApothecaryMitigation(b);
    const neighborIds = adj.get(b.id);
    let importPressure = 0;
    if (neighborIds) {
      for (const nid of neighborIds) {
        const nc = working[nid];
        if (!nc || nc.infected <= 0) continue;
        const nPop = Math.max(1, nc.susceptible + nc.infected + nc.recovered);
        importPressure += (nc.infected / nPop) * 0.14;
      }
    }
    const localPrevalence = c.infected / pop;
    const beta = (0.28 + Math.min(0.25, importPressure * 2.2)) * mitigation;
    const gamma = 0.22 / mitigation; // recovery rate boosted by apothecaries
    const mu = 0.018 * mitigation; // mortality fraction among infected

    const rawNewInf = Math.round(c.susceptible * (beta * (localPrevalence + importPressure * 0.25)));
    const newInf = Math.max(0, Math.min(c.susceptible, rawNewInf));
    const newRec = Math.max(0, Math.min(c.infected, Math.round(c.infected * Math.min(0.85, gamma))));
    const remainingInf = c.infected - newRec;
    const newDeaths =
      remainingInf > 0 ? Math.max(0, Math.min(remainingInf, Math.round(remainingInf * mu))) : 0;

    if (mode === 'SHADOW') {
      if (newInf > 0 || newRec > 0 || newDeaths > 0) {
        recordShadowDisagreement(world, {
          module: 'epidemic_sir',
          tick,
          year: curYear,
          entityId: b.id,
          seam: 'sir_step',
          baseline: c.infected,
          proposed: c.infected + newInf - newRec - newDeaths,
          delta: newInf - newRec - newDeaths,
          note: `newInf=${newInf},rec=${newRec},deaths=${newDeaths}`,
        });
        shadowLogged++;
      }
      continue;
    }

    c.susceptible -= newInf;
    c.infected = c.infected + newInf - newRec - newDeaths;
    c.recovered += newRec;
    c.cumulativeDeaths += newDeaths;
    c.lastUpdatedTick = tick;

    if (newDeaths > 0) {
      const floor = Math.min(Math.round(b.population || 0), 250);
      const actualDeath = Math.max(0, Math.min(newDeaths, Math.round(b.population || 0) - floor));
      b.population = Math.max(floor, Math.round(b.population || 0) - actualDeath);
      if (b.demographicLedger) {
        b.demographicLedger.plagueDeaths += actualDeath;
      }
      reconcileCompartmentToPop(c, b.population);
      totalDeaths += actualDeath;
    }

    const residual = Math.abs(Math.round(b.population || 0) - (c.susceptible + c.infected + c.recovered));
    if (residual > maxConservationResidual) maxConservationResidual = residual;
    if (c.infected > 0) {
      activeInfectedBurgs++;
      totalInfected += c.infected;
    }
    totalNewInfections += newInf;
    totalRecoveries += newRec;

    // Gentle immunity waning (R -> S) so future generations can face renewed waves
    if (c.recovered > 20) {
      const waned = Math.min(c.recovered, Math.max(1, Math.round(c.recovered * 0.008)));
      c.recovered -= waned;
      c.susceptible += waned;
    }

    if (newInf >= Math.max(40, Math.round(pop * 0.03)) && c.infected - newInf < 20) {
      appendToLedger(world, {
        id: `hist_sir_outbreak_${curYear}_${curMonth}_${b.id}`,
        year: curYear,
        month: curMonth,
        category: 'Great Cataclysm',
        title: `Contagion Strikes ${b.name}`,
        description: `${newInf.toLocaleString()} cases erupted across ${b.name} along the trade lanes.`,
        realmId: b.stateId,
        rootCauseTag: 'contagion',
        sourceSystem: 'epidemic_sir',
        severity: 'notable',
        meta: { burgId: b.id, infected: c.infected },
      });
    }
  }

  if (mode === 'LIVE') {
    world.epidemicCompartments = working;
  }

  return {
    mode,
    activeInfectedBurgs,
    totalInfected,
    totalNewInfections,
    totalRecoveries,
    totalDeaths,
    maxConservationResidual,
    shadowLogged,
  };
}
