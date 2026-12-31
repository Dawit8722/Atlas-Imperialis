// scripts/soak150y.ts
// WQ1–WQ4: 150-year headless emergence soak verifying World-Side Blueprint v1.0 invariants:
//   WQ1: Zero population-conservation residual, zero NaN/negative populations or prices, zero orphan sieges.
//   WQ2: Distribution bands (living actors, realms, climate transitions, tech leaks, epidemic states).
//   WQ3: Stagnation telemetry via detectNarrativeAbsences.
//   WQ4: Shadow disagreement telemetry under SHADOW/LIVE rollout.

import { generateWorld } from '../src/engine/worldGenerator';
import { advanceTimelineMonths } from '../src/engine/timelineSimulation';
import { verifyFiscalSnapshotIdentities } from '../src/engine/fiscalSnapshotEngine';
import { applyDepthPreset } from '../src/engine/worldMigration';
import { detectNarrativeAbsences } from '../src/engine/narrativeIntelligenceEngine';
import type { WorldSettings } from '../src/types/world';

const TOTAL_YEARS = Number(process.env.SOAK_YEARS || 150);
const CHUNK_MONTHS = 12;

const settings: WorldSettings = {
  seed: 'emergence_soak_150y',
  year: 1042,
  realmCount: 4,
  duchiesPerRealm: 2,
  countiesPerRealm: 2,
  template: 'Pangaea',
  climateTemplate: 'Temperate Hearth',
  terrainSim: {
    windAngleDeg: 45,
    raininess: 0.6,
    seaLevel: 0.25,
    minRiverFlow: 6,
    brushMode: 'inspect',
    brushSize: 30,
    brushStrength: 0.5,
    brushFalloff: 'medium',
  },
  controlProfile: 'observer',
  qualityTier: 'standard',
  simTuning: {
    aiProfile: 'sovereign',
  },
};

const t0 = Date.now();
let world = generateWorld(settings);
applyDepthPreset(world, 'liveAll');
const startYear = world.currentYear || 1042;
const initialEpoch = String(world.climateEpoch?.type || 'Temperate Equilibrium');
const seenEpochs = new Set<string>([initialEpoch]);

let warningCount = 0;
let fiscalChecks = 0;
let fiscalFailures = 0;
let bridgeFailures = 0;
let nanIssues = 0;
let orphanSiegeIssues = 0;
let sirConservationIssues = 0;

for (let y = 1; y <= TOTAL_YEARS; y++) {
  world = advanceTimelineMonths(world, CHUNK_MONTHS, { mutateInPlace: true });
  warningCount = (world.lastSimulationWarnings || []).length;
  seenEpochs.add(String(world.climateEpoch?.type || 'Temperate Equilibrium'));

  for (const r of world.realms || []) {
    if (!Number.isFinite(r.treasury)) {
      nanIssues++;
      console.error(`[Year ${world.currentYear}] NaN treasury in ${r.name}`);
    }
    const snap = r.budget?.lastReport?.fiscalSnapshotCu;
    if (snap) {
      fiscalChecks++;
      const check = verifyFiscalSnapshotIdentities(snap);
      if (!check.ok) fiscalFailures++;
      if (!check.bridgeOk) bridgeFailures++;
    }
  }

  for (const b of world.burgs || []) {
    const pop = b.population || 0;
    if (!Number.isFinite(pop) || pop < 0) {
      nanIssues++;
      console.error(`[Year ${world.currentYear}] Invalid population in ${b.name}: ${b.population}`);
    }
    const sir = world.epidemicCompartments?.[b.id];
    if (sir) {
      const residual = Math.abs(Math.round(pop) - (sir.susceptible + sir.infected + sir.recovered));
      if (residual !== 0) {
        sirConservationIssues++;
        console.error(`[Year ${world.currentYear}] WD2 SIR residual ${residual} in ${b.name}`);
      }
    }
    const mkt = world.economy?.burgMarkets?.[b.id]?.markets;
    if (mkt) {
      for (const [good, g] of Object.entries(mkt)) {
        if (g && (!Number.isFinite(g.currentPrice) || g.currentPrice < 0)) {
          nanIssues++;
          console.error(`[Year ${world.currentYear}] Invalid price for ${good} in ${b.name}: ${g.currentPrice}`);
        }
      }
    }
  }

  for (const s of world.activeSieges || []) {
    const besieger = (world.armies || []).find((a) => a.id === s.besiegerArmyId);
    const warDead = besieger?.warId && !(world.activeWars || []).some((w) => w.id === besieger.warId);
    if (!besieger || warDead) {
      orphanSiegeIssues++;
    }
  }

  if (y % 50 === 0 || y === TOTAL_YEARS) {
    console.log(
      `[Soak150 Y${y}/${TOTAL_YEARS}] year=${world.currentYear} realms=${world.realms?.length || 0} living=${(world.characters || []).filter((c) => c.isAlive !== false).length} ledger=${world.canonicalLedger?.length || 0} epochs=${seenEpochs.size} sirResidual=${sirConservationIssues} warn=${warningCount}`
    );
  }
}

const absences = detectNarrativeAbsences(
  world,
  world.history || [],
  startYear,
  world.currentYear || startYear + TOTAL_YEARS
);

const report = {
  startYear,
  endYear: world.currentYear,
  elapsedSeconds: Math.round((Date.now() - t0) / 100) / 10,
  realms: world.realms?.length || 0,
  burgs: world.burgs?.length || 0,
  livingCharacters: (world.characters || []).filter((c) => c.isAlive !== false).length,
  ledgerEntries: world.canonicalLedger?.length || 0,
  climateEpochsVisited: [...seenEpochs],
  warningCount,
  fiscalChecks,
  fiscalFailures,
  bridgeFailures,
  orphanSiegeIssues,
  sirConservationIssues,
  nanIssues,
  stagnationNotes: absences.map((a) => a.code),
  shadowDisagreementCount: (world.shadowAuditLog || []).length,
};

console.log('EMERGENCE SOAK 150Y SUMMARY', report);

if (
  warningCount > 0 ||
  fiscalFailures > 0 ||
  bridgeFailures > 0 ||
  orphanSiegeIssues > 0 ||
  sirConservationIssues > 0 ||
  nanIssues > 0 ||
  report.livingCharacters === 0
) {
  process.exit(1);
}
