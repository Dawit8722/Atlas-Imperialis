// src/engine/depthValidationHarness.ts
import type { Character, WorldState } from '../types/world';
import { getScaledMinReserve } from './aiAutonomyEngine';
import { getCausalAncestry, type CausalEdge } from './causalGraphEngine';
import { DISPOSITION_AXES, type CharacterDispositionState } from './dispositionEngine';
import { getDepthFlag, type ShadowDisagreementEntry } from './proceduralDepthCore';
import { DEPTH_PRESETS, type DepthPresetName } from './worldMigration';

export interface InvariantCheckResult {
  name: string;
  passed: boolean;
  violations: number;
  details: string[];
}

export interface DepthAuditReport {
  year: number;
  allPassed: boolean;
  checks: InvariantCheckResult[];
  shadowEntriesCount: number;
}

export interface ShadowIsolationResult {
  isolated: boolean;
  firstDiffPath?: string;
}

export interface EnsembleAuditReport {
  seedsRun: number;
  yearsSimulated: number;
  preset: DepthPresetName;
  allPassed: boolean;
  aggregateViolations: number;
  reports: DepthAuditReport[];
  distributions: {
    meanLivingEpithets: number;
    meanVeneratedFigures: number;
    meanHistoryEvents: number;
    meanCausalEdges: number;
    meanShadowEntries: number;
  };
}

/**
 * Strips shadow/depth metadata so OFF vs SHADOW runs can be compared byte-for-byte.
 */
export function stripShadowAuditForComparison<T extends WorldState>(
  world: T
): Omit<T, 'shadowAuditLog'> {
  const clone = JSON.parse(JSON.stringify(world)) as T & Record<string, unknown>;
  delete clone.shadowAuditLog;
  delete clone.depthFlags;
  delete clone.causalEdges;
  delete clone.pendingRipples;
  delete clone.institutionalMemoryByRealm;
  delete clone.factionProgramsById;
  delete clone.frozenEpochEndYears;
  if (Array.isArray(clone.characters)) {
    for (const c of clone.characters) {
      delete c.dispositionState;
      delete c.secretAffordanceKind;
    }
  }
  if (Array.isArray(clone.burgs)) {
    for (const b of clone.burgs) {
      delete b.laborAndNeedState;
    }
  }
  return clone;
}

function findFirstDiffPath(a: unknown, b: unknown, path = '$'): string | undefined {
  if (Object.is(a, b)) return undefined;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') {
    return path;
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b)) return path;
    if (a.length !== b.length) return `${path}.length(${a.length}!=${b.length})`;
    for (let i = 0; i < a.length; i++) {
      const sub = findFirstDiffPath(a[i], b[i], `${path}[${i}]`);
      if (sub) return sub;
    }
    return undefined;
  }
  const objA = a as Record<string, unknown>;
  const objB = b as Record<string, unknown>;
  const keys = new Set([...Object.keys(objA), ...Object.keys(objB)]);
  for (const k of keys) {
    const sub = findFirstDiffPath(objA[k], objB[k], `${path}.${k}`);
    if (sub) return sub;
  }
  return undefined;
}

function areCloseKinCheck(a: Character, b: Character): boolean {
  if (a.id === b.id) return true;
  const aFathers = [a.knownFatherId, a.realFatherId].filter(Boolean);
  const bFathers = [b.knownFatherId, b.realFatherId].filter(Boolean);
  if (aFathers.includes(b.id) || bFathers.includes(a.id)) return true;
  if (aFathers.some((fid) => bFathers.includes(fid))) return true;
  if (a.motherId && (a.motherId === b.id || a.motherId === b.motherId)) return true;
  if (b.motherId === a.id) return true;
  return false;
}

/**
 * Verifies that running identical simulation ticks in OFF vs SHADOW mode
 * produces zero divergence in canonical world state after stripping depth metadata.
 */
export function verifyShadowIsolation(
  initialWorld: WorldState,
  advanceFn: (world: WorldState, tickIndex: number) => void,
  ticks = 12
): ShadowIsolationResult {
  const offWorld: WorldState = JSON.parse(JSON.stringify(initialWorld));
  const shadowWorld: WorldState = JSON.parse(JSON.stringify(initialWorld));
  offWorld.depthFlags = { ...DEPTH_PRESETS.off };
  shadowWorld.depthFlags = { ...DEPTH_PRESETS.shadowAll };

  for (let t = 0; t < ticks; t++) {
    advanceFn(offWorld, t);
    advanceFn(shadowWorld, t);
  }

  const strippedOff = stripShadowAuditForComparison(offWorld);
  const strippedShadow = stripShadowAuditForComparison(shadowWorld);
  const firstDiffPath = findFirstDiffPath(strippedOff, strippedShadow);
  return firstDiffPath ? { isolated: false, firstDiffPath } : { isolated: true };
}

export function auditWorldDepthInvariants(world: WorldState): DepthAuditReport {
  const checks: InvariantCheckResult[] = [];
  const charById = new Map((world.characters || []).map((c) => [c.id, c]));

  // 1. Fiscal Conservation Residual (I4)
  {
    const details: string[] = [];
    let violations = 0;
    for (const r of world.realms || []) {
      const hist = r.budget?.periodHistory || [];
      const latest = hist[hist.length - 1];
      if (!latest) continue;
      if (Math.abs(latest.unreconciledMovement || 0) > 0.2) {
        violations++;
        details.push(
          `${r.name} Y${latest.year}M${latest.month}: residual=${latest.unreconciledMovement}`
        );
      }
      const cfSum =
        Math.round(
          (latest.operatingCashFlow + latest.investingCashFlow + latest.financingCashFlow) * 10
        ) / 10;
      if (Math.abs(cfSum - latest.netCashChange) > 0.3) {
        violations++;
        details.push(`${r.name}: CF sum ${cfSum} != netCashChange ${latest.netCashChange}`);
      }
    }
    checks.push({
      name: 'I4_CONSERVATION_RESIDUAL',
      passed: violations === 0,
      violations,
      details: details.slice(0, 10),
    });
  }

  // 2. Referential Integrity (I2) — living IDs in activeWars & realms
  {
    const details: string[] = [];
    let violations = 0;
    for (const war of world.activeWars || []) {
      const atk = charById.get(war.attackerLeaderId);
      const def = charById.get(war.defenderLeaderId);
      if (!atk || !atk.isAlive) {
        violations++;
        details.push(`war ${war.id}: invalid/dead attackerLeaderId=${war.attackerLeaderId}`);
      }
      if (!def || !def.isAlive) {
        violations++;
        details.push(`war ${war.id}: invalid/dead defenderLeaderId=${war.defenderLeaderId}`);
      }
    }
    for (const r of world.realms || []) {
      const sov = charById.get(r.rulerId);
      if (!sov || !sov.isAlive) {
        violations++;
        details.push(`realm ${r.id}: invalid/dead rulerId=${r.rulerId}`);
      }
    }
    checks.push({
      name: 'I2_REFERENTIAL_INTEGRITY',
      passed: violations === 0,
      violations,
      details: details.slice(0, 10),
    });
  }

  // 3. D1 Disposition Bounds & No NaN
  {
    const details: string[] = [];
    let violations = 0;
    for (const c of world.characters || []) {
      const st = c.dispositionState as CharacterDispositionState | undefined;
      if (!st) continue;
      for (const ax of DISPOSITION_AXES) {
        const cv = st.constitution[ax];
        const dv = st.development[ax];
        if (
          !Number.isFinite(cv) ||
          cv < 0 ||
          cv > 1 ||
          !Number.isFinite(dv) ||
          dv < -0.36 ||
          dv > 0.36
        ) {
          violations++;
          details.push(`${c.id}.${ax}: const=${cv}, dev=${dv}`);
        }
      }
      if (!Number.isFinite(st.personaGap) || st.personaGap < 0 || st.personaGap > 1) {
        violations++;
        details.push(`${c.id}.personaGap=${st.personaGap}`);
      }
    }
    checks.push({
      name: 'D1_DISPOSITION_BOUNDS',
      passed: violations === 0,
      violations,
      details: details.slice(0, 10),
    });
  }

  // 4. D6 Zero Secret Collisions Within Same Realm
  {
    const details: string[] = [];
    let violations = 0;
    const seenByRealm = new Map<string, Set<string>>();
    for (const c of world.characters || []) {
      if (!c.isAlive || !c.darkSecret || c.darkSecret === 'None') continue;
      let set = seenByRealm.get(c.realmId);
      if (!set) {
        set = new Set<string>();
        seenByRealm.set(c.realmId, set);
      }
      if (set.has(c.darkSecret)) {
        violations++;
        details.push(`${c.realmId}: duplicate secret "${c.darkSecret.slice(0, 48)}"`);
      } else {
        set.add(c.darkSecret);
      }
    }
    checks.push({
      name: 'D6_SECRET_UNIQUENESS',
      passed: violations === 0,
      violations,
      details: details.slice(0, 10),
    });
  }

  // 5. D3 Causal Graph Health & Sample Depth
  {
    const edges = (world.causalEdges || []) as CausalEdge[];
    const activeMode = getDepthFlag(world, 'causal_graph');
    let maxDepthSeen = 0;
    for (const e of edges.slice(-40)) {
      const anc = getCausalAncestry(world, e.effectEventId, 4);
      const localMax = anc.reduce((m, n) => Math.max(m, n.depth), 0);
      if (localMax > maxDepthSeen) maxDepthSeen = localMax;
    }
    const emptyWhileActive =
      activeMode !== 'OFF' && (world.history?.length || 0) > 40 && edges.length === 0;
    checks.push({
      name: 'D3_CAUSAL_GRAPH_HEALTH',
      passed: !emptyWhileActive,
      violations: emptyWhileActive ? 1 : 0,
      details: [`mode=${activeMode}, edges=${edges.length}, maxSampleDepth=${maxDepthSeen}`],
    });
  }

  // 6. Semantic: Battle Label Consistency
  {
    const details: string[] = [];
    let violations = 0;
    for (const ev of world.history || []) {
      const battles = ev.warRecord?.battleLog || [];
      for (const b of battles) {
        const label = b.roundReport?.shockTierLabel || '';
        if (!label) continue;
        if (b.attackerWon && /\b(defeat|repulse|hold)\b/i.test(label)) {
          violations++;
          details.push(`battle ${b.id}: attackerWon=true but shockTierLabel="${label}"`);
        } else if (!b.attackerWon && /\b(victory|breakthrough)\b/i.test(label)) {
          violations++;
          details.push(`battle ${b.id}: attackerWon=false but shockTierLabel="${label}"`);
        }
      }
    }
    checks.push({
      name: 'SEM_BATTLE_LABEL_CONSISTENCY',
      passed: violations === 0,
      violations,
      details: details.slice(0, 10),
    });
  }

  // 7. Semantic: Crime Realm Isolation & No Duplicate Open Fatal Victims
  {
    const details: string[] = [];
    let violations = 0;
    const fatalVictimOwner = new Map<string, string>();
    for (const ch of world.characters || []) {
      for (const cr of ch.crimes || []) {
        if (cr.resolved || !cr.victimId) continue;
        const victim = charById.get(cr.victimId);
        if (victim && victim.realmId !== ch.realmId) {
          violations++;
          details.push(`crime ${cr.id}: cross-realm victim ${victim.id} (${victim.realmId} != ${ch.realmId})`);
        }
        if (cr.isCapital || (cr.gravity ?? 0) >= 9) {
          const prevAccused = fatalVictimOwner.get(cr.victimId);
          if (prevAccused && prevAccused !== ch.id) {
            violations++;
            details.push(`victim ${cr.victimId}: open fatal crimes by both ${prevAccused} and ${ch.id}`);
          } else {
            fatalVictimOwner.set(cr.victimId, ch.id);
          }
        }
      }
    }
    checks.push({
      name: 'SEM_CRIME_REALM_ISOLATION',
      passed: violations === 0,
      violations,
      details: details.slice(0, 10),
    });
  }

  // 8. Semantic: Minor Integrity (no adult epithet / stale Child role on adults)
  {
    const details: string[] = [];
    let violations = 0;
    for (const ch of world.characters || []) {
      if (ch.isAlive === false) continue;
      const age = ch.age ?? 18;
      if (age < 16 && ch.epithet) {
        violations++;
        details.push(`minor ${ch.id} (age ${age}) holds epithet "${ch.epithet}"`);
      }
      if (age >= 16 && ch.role === 'Child') {
        violations++;
        details.push(`adult ${ch.id} (age ${age}) still has role "Child"`);
      }
    }
    checks.push({
      name: 'SEM_MINOR_INTEGRITY',
      passed: violations === 0,
      violations,
      details: details.slice(0, 10),
    });
  }

  // 9. Semantic: Epithet Rarity Cap
  {
    const details: string[] = [];
    let livingMonarchs = 0;
    let livingWithEpithet = 0;
    for (const ch of world.characters || []) {
      if (ch.isAlive === false) continue;
      if (ch.role === 'Monarch' || ch.titleTier === 'Emperor' || ch.titleTier === 'King') {
        livingMonarchs++;
      }
      if (ch.epithet) livingWithEpithet++;
    }
    const worldCap = Math.min(8, Math.max(2, Math.round(livingMonarchs * 0.25)));
    const violations = livingWithEpithet > worldCap ? livingWithEpithet - worldCap : 0;
    if (violations > 0) {
      details.push(`livingWithEpithet=${livingWithEpithet} exceeds cap=${worldCap} (${livingMonarchs} monarchs)`);
    }
    checks.push({
      name: 'SEM_EPITHET_RARITY',
      passed: violations === 0,
      violations,
      details,
    });
  }

  // 10. Semantic: Veneration Rarity Cap
  {
    const details: string[] = [];
    const figures = world.veneratedFigures || [];
    let violations = 0;
    if (figures.length > 12) {
      violations += figures.length - 12;
      details.push(`veneratedFigures=${figures.length} exceeds cap=12`);
    }
    for (const vf of figures) {
      const ch = charById.get(vf.actorId);
      if (ch && ch.deathCategory === 'Execution' && (ch.crimes || []).some((cr) => cr.isCapital)) {
        violations++;
        details.push(`venerated ${vf.actorId} was lawfully executed for a capital crime`);
      }
    }
    checks.push({
      name: 'SEM_VENERATION_RARITY',
      passed: violations === 0,
      violations,
      details: details.slice(0, 10),
    });
  }

  // 11. Semantic: Saga Uniqueness & Kinship Guard
  {
    const details: string[] = [];
    let violations = 0;
    const seenIds = new Set<string>();
    for (const s of world.sagas || []) {
      if (seenIds.has(s.id)) {
        violations++;
        details.push(`duplicate saga id=${s.id}`);
      } else {
        seenIds.add(s.id);
      }
      if (s.genre === 'Forbidden Love') {
        const prot = charById.get(s.protagonistId);
        const ant = s.antagonistId ? charById.get(s.antagonistId) : undefined;
        if (prot && ant && prot.id !== ant.id && areCloseKinCheck(prot, ant)) {
          violations++;
          details.push(`Forbidden Love saga ${s.id} pairs close kin ${prot.id} & ${ant.id}`);
        }
      }
    }
    checks.push({
      name: 'SEM_SAGA_UNIQUENESS_AND_KIN',
      passed: violations === 0,
      violations,
      details: details.slice(0, 10),
    });
  }

  // 12. Metamorphic: Currency Scaling Consistency (getScaledMinReserve)
  {
    const sampleRealm = (world.realms || []).find((r) => r.budget?.lastReport);
    let violations = 0;
    const details: string[] = [];
    if (sampleRealm && sampleRealm.budget?.lastReport) {
      const rep = sampleRealm.budget.lastReport;
      const baseBurn =
        (rep.civilListStipend || 0) +
        (rep.armyMaintenance || 0) +
        (rep.castleAndGarrisonUpkeep || 0) +
        (rep.armsAndSuppliesUpkeep || 0) +
        (rep.administrationAndJustice || 0) +
        (rep.diplomacyAndPatronage || 0) +
        (rep.religiousPatronage || 0) +
        (rep.loanInterest || 0) +
        (rep.tributePaid || 0);
      if (baseBurn >= 60) {
        const scaledRealm = {
          ...sampleRealm,
          budget: {
            ...sampleRealm.budget,
            lastReport: {
              ...rep,
              civilListStipend: (rep.civilListStipend || 0) * 10,
              armyMaintenance: (rep.armyMaintenance || 0) * 10,
              castleAndGarrisonUpkeep: (rep.castleAndGarrisonUpkeep || 0) * 10,
              armsAndSuppliesUpkeep: (rep.armsAndSuppliesUpkeep || 0) * 10,
              administrationAndJustice: (rep.administrationAndJustice || 0) * 10,
              diplomacyAndPatronage: (rep.diplomacyAndPatronage || 0) * 10,
              religiousPatronage: (rep.religiousPatronage || 0) * 10,
              loanInterest: (rep.loanInterest || 0) * 10,
              tributePaid: (rep.tributePaid || 0) * 10,
            },
          },
        };
        const r1 = getScaledMinReserve(sampleRealm, false);
        const r10 = getScaledMinReserve(scaledRealm, false);
        if (Math.abs(r10 - r1 * 10) > 10) {
          violations++;
          details.push(`${sampleRealm.name}: r1=${r1}, r10=${r10} (expected ~${r1 * 10})`);
        }
      }
    }
    checks.push({
      name: 'METAMORPHIC_CURRENCY_SCALING',
      passed: violations === 0,
      violations,
      details,
    });
  }

  const shadowLog = (world.shadowAuditLog || []) as ShadowDisagreementEntry[];

  return {
    year: world.currentYear || 1042,
    allPassed: checks.every((c) => c.passed),
    checks,
    shadowEntriesCount: shadowLog.length,
  };
}

/**
 * Runs invariant audits across multiple seeds for a given depth preset
 * and reports aggregate pass/fail plus distribution averages.
 */
export function runEnsembleAudit(
  createWorldFn: (seed: string) => WorldState,
  advanceFn: (world: WorldState, yearIndex: number) => void,
  seeds: string[],
  years: number,
  preset: DepthPresetName = 'shadowAll'
): EnsembleAuditReport {
  const reports: DepthAuditReport[] = [];
  let sumEpithets = 0;
  let sumVenerated = 0;
  let sumHistory = 0;
  let sumEdges = 0;
  let sumShadow = 0;
  let aggregateViolations = 0;

  for (const seed of seeds) {
    const world = createWorldFn(seed);
    world.depthFlags = { ...DEPTH_PRESETS[preset] };
    for (let y = 0; y < years; y++) {
      advanceFn(world, y);
    }
    const rep = auditWorldDepthInvariants(world);
    reports.push(rep);
    aggregateViolations += rep.checks.reduce((s, c) => s + c.violations, 0);
    sumEpithets += (world.characters || []).filter((c) => c.isAlive !== false && c.epithet).length;
    sumVenerated += (world.veneratedFigures || []).length;
    sumHistory += (world.history || []).length;
    sumEdges += (world.causalEdges || []).length;
    sumShadow += rep.shadowEntriesCount;
  }

  const n = Math.max(1, seeds.length);
  return {
    seedsRun: seeds.length,
    yearsSimulated: years,
    preset,
    allPassed: aggregateViolations === 0,
    aggregateViolations,
    reports,
    distributions: {
      meanLivingEpithets: Math.round((sumEpithets / n) * 100) / 100,
      meanVeneratedFigures: Math.round((sumVenerated / n) * 100) / 100,
      meanHistoryEvents: Math.round((sumHistory / n) * 100) / 100,
      meanCausalEdges: Math.round((sumEdges / n) * 100) / 100,
      meanShadowEntries: Math.round((sumShadow / n) * 100) / 100,
    },
  };
}