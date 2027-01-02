// scripts/soak100y.ts
// Real headless 100-year (1,200-month) CI soak runner for Atlas Imperialis.
// Generates a real world via generateWorld(), advances 100 years through advanceTimelineMonths(),
// and verifies T3 fail-loud zero warnings, exact integer-copper fiscalSnapshotCu identities,
// monotonic canonicalLedger growth, and zero NaN/Infinity drift.

import { generateWorld } from '../src/engine/worldGenerator';
import { advanceTimelineMonths } from '../src/engine/timelineSimulation';
import { verifyFiscalSnapshotIdentities } from '../src/engine/fiscalSnapshotEngine';
import type { WorldSettings } from '../src/types/world';

const TOTAL_YEARS = Number(process.env.SOAK_YEARS || 100);
const CHUNK_MONTHS = 12;

const settings: WorldSettings = {
  name: 'Nidalsund Soak',
  seed: 'nidalsund-soak-100y',
  year: 1042,
  eraName: 'The Crown Charter Era',
  loreTheme: 'gritty-medieval',
  template: 'Continents',
  climateTemplate: 'Nordic Boreal',
  realmCount: 4,
  duchiesPerRealm: 2,
  countiesPerRealm: 4,
  cultureCount: 3,
  controlProfile: 'sovereign',
  terrainSim: {
    windAngleDeg: 45,
    raininess: 0.65,
    seaLevel: 0.28,
    minRiverFlow: 7.5,
    brushMode: 'inspect',
    brushSize: 40,
    brushStrength: 0.5,
    brushFalloff: 'medium',
  },
};

const t0 = Date.now();
let world = generateWorld(settings);
const startYear = world.currentYear;
let prevLedgerLen = world.canonicalLedger?.length || 0;
let warningCount = 0;
let fiscalChecks = 0;
let fiscalFailures = 0;
let nanIssues = 0;
let bridgeFailures = 0;
let maxBridgeCu = 0;
let orphanSiegeIssues = 0;

for (let y = 1; y <= TOTAL_YEARS; y++) {
  world = advanceTimelineMonths(world, CHUNK_MONTHS, { mutateInPlace: true });
  const warnings = world.lastSimulationWarnings || [];
  if (warnings.length > 0) {
    warningCount += warnings.length;
    console.error(`[Year ${world.currentYear}] Simulation warnings:`, warnings);
  }
  const curLedgerLen = world.canonicalLedger?.length || 0;
  if (curLedgerLen < prevLedgerLen) {
    throw new Error(`Canonical ledger shrank at year ${world.currentYear}: ${prevLedgerLen} -> ${curLedgerLen}`);
  }
  prevLedgerLen = curLedgerLen;

  for (const r of world.realms || []) {
    if (!Number.isFinite(r.treasury || 0)) {
      nanIssues++;
      console.error(`[Year ${world.currentYear}] Non-finite treasury in ${r.name}: ${r.treasury}`);
    }
    const snap = r.budget?.lastReport?.fiscalSnapshotCu;
    if (snap) {
      fiscalChecks++;
      const check = verifyFiscalSnapshotIdentities(snap);
      if (!check.ok) {
        fiscalFailures++;
        console.error(`[Year ${world.currentYear}] Fiscal identity mismatch in ${r.name}:`, check.errors);
      }
      if (!check.bridgeOk) {
        bridgeFailures++;
        console.error(
          `[Year ${world.currentYear}] DRIFT GATE in ${r.name}: bridge ${check.bridgeCu}cu exceeds bound ${check.bridgeLimitCu}cu`
        );
      }
      maxBridgeCu = Math.max(maxBridgeCu, Math.abs(check.bridgeCu));
    }
  }
  for (const b of world.burgs || []) {
    if (!Number.isFinite(b.population || 0) || (b.population || 0) < 0) {
      nanIssues++;
      console.error(`[Year ${world.currentYear}] Invalid population in ${b.name}: ${b.population}`);
    }
  }
  for (const s of world.activeSieges || []) {
    const besieger = (world.armies || []).find((a) => a.id === s.besiegerArmyId);
    const warDead = besieger?.warId && !(world.activeWars || []).some((w) => w.id === besieger.warId);
    if (!besieger || warDead) {
      orphanSiegeIssues++;
      console.error(`[Year ${world.currentYear}] Orphan siege at ${s.holdingName} (besieger ${s.besiegerArmyId})`);
    }
  }

  if (y % 25 === 0 || y === TOTAL_YEARS) {
    console.log(
      `[Soak ${y}/${TOTAL_YEARS}y] Year=${world.currentYear} Realms=${world.realms.length} ` +
        `Ledger=${curLedgerLen} Warnings=${warningCount} FiscalOK=${fiscalChecks - fiscalFailures}/${fiscalChecks}`
    );
  }
}

const elapsedMs = Date.now() - t0;
let fastHighTier = 0;
for (const ev of world.canonicalLedger || []) {
  const d = ev.description || '';
  const yrs = /After (\d+(?:\.\d+)?) years of labor/.exec(d);
  const lvl = /Lvl ([45])\) stood complete/.exec(d);
  if (yrs && lvl && Number(yrs[1]) < 8) fastHighTier++;
}
const summary = {
  startYear,
  endYear: world.currentYear,
  fastHighTierCompletions: fastHighTier,
  yearsSimulated: TOTAL_YEARS,
  elapsedSeconds: Math.round(elapsedMs / 100) / 10,
  realms: world.realms.length,
  burgs: world.burgs.length,
  livingCharacters: (world.characters || []).filter((c) => c.isAlive !== false).length,
  ledgerEntries: world.canonicalLedger?.length || 0,
  historyWindow: world.history?.length || 0,
  warningCount,
  fiscalChecks,
  fiscalFailures,
  bridgeFailures,
  maxBridgeCu,
  orphanSiegeIssues,
  nanIssues,
};
let fastGrandWorks = 0;
for (const ev of world.canonicalLedger || []) {
  const m = /After (\d+(?:\.\d+)?) years of labor/.exec(ev.description || '');
  if (m && Number(m[1]) < 5) fastGrandWorks++;
}
console.log('SOAK COMPLETE', summary);

if (warningCount > 0 || fiscalFailures > 0 || bridgeFailures > 0 || orphanSiegeIssues > 0 || nanIssues > 0) {
  process.exit(1);
}
