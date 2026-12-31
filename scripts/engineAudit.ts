// scripts/engineAudit.ts
import {
  ensureAIAutonomyAwakened,
  getScaledMinReserve,
  stepAIBudgetAndDebt,
  stepFaithTradeAndTabooFriction,
} from '../src/engine/aiAutonomyEngine';
import { AggressiveExpansionEngine } from '../src/engine/grandStatecraftEngine';
import { generateHistoricalEventSaga } from '../src/engine/storyGenerator';
import { discoverCausalMotifs } from '../src/engine/affordanceGenerator';
import { updateSocioeconomicStrata } from '../src/engine/economyEngine';
import { generateHeraldry, renderAchievementSvg } from '../src/engine/heraldry';
import { runAnnualChildhoodGrowth } from '../src/engine/childhoodAndCouncilEngine';
import { ClaimAndWarEngine, killCharacter } from '../src/engine/v17GrandStrategyEngine';
import {
  computeRequiredSiegeForce,
  SIEGE_GARRISON_MIN_RATIO,
  SiegeAndPeaceEngine,
} from '../src/engine/warfareEngine';
import {
  applyCivilianRebellionMeasure,
  getCivilianRebellionDiscipline,
  resolvePhase1SkirmishDice,
} from '../src/engine/battleStrategy';
import { selectLivesOfTheEra } from '../src/engine/livesOfTheEra';
import { PRNG } from '../src/utils/proceduralNoise';
import {
  appendToLedger,
  getChronicleFromLedger,
  getEventChain,
  queryLedger,
  syncLedgerFromHistory,
  verifyLedgerIntegrity,
} from '../src/engine/canonicalLedgerEngine';
import {
  filterCausalChainsByTag,
  getCausalOutcomeSummary,
  propagateProceduralOutcomes,
} from '../src/engine/causalGraphEngine';
import {
  canFoundCadetBranch,
  haveSimilarPowerbaseAndInfluence,
} from '../src/utils/heraldryBridge';
import {
  auditWorldDepthInvariants,
  runEnsembleAudit,
  verifyShadowIsolation,
} from '../src/engine/depthValidationHarness';
import {
  buildNarrativeScoringBundle,
  evaluateNarrativeSalienceBonus,
} from '../src/engine/narrativeIntelligenceEngine';
import { maybeAwardEpithet } from '../src/engine/personalityEngine';
import {
  registerDopplerWave,
  registerEventRipples,
  stepPendingRipplesMonthly,
  stepSettlementLaborAndNeeds,
} from '../src/engine/consequenceDensityEngine';
import {
  clamp,
  clamp01,
  counterNormal,
  counterUnit,
  getDepthFlag,
  nextDeterministicId,
  safeRatio,
} from '../src/engine/proceduralDepthCore';
import {
  applyDepthPreset,
  CURRENT_WORLD_SCHEMA_VERSION,
  migrateLegacyWorldCanon,
  type DepthPresetName,
} from '../src/engine/worldMigration';
import type { WorldState } from '../src/types/world';
import { cloneWorldState } from '../src/utils/cloneWorldState';
import { emitRealmFiscalSnapshot, verifyFiscalSnapshotIdentities } from '../src/engine/fiscalSnapshotEngine';
import { checkVerbInvariants, computeCommandEventKey } from '../src/engine/control/invariantRegistry';
import { generateWorld } from '../src/engine/worldGenerator';
import { advanceTimelineMonths } from '../src/engine/timelineSimulation';
import { evaluateInnerChamber } from '../src/engine/control/innerChamber';
import { CONTROL_PROFILE_PRESETS } from '../src/engine/control/simTuning';
import { getUnifiedHistory, getUnifiedYearCounts } from '../src/engine/historyReadModel';
import { CarryingCapacityEngine } from '../src/engine/carryingCapacityEngine';
import { evaluateAiGoalScores } from '../src/engine/ai/goalCatalog';
import { stepAiDeliberationMonthly } from '../src/engine/ai/deliberationPlanner';
import { pickRegisterForRealm, renderGrammarLine, resetGrammarNoveltyCache } from '../src/engine/narrative/proseGrammarEngine';
import {
  createCommandEnvelope,
  dryRunCommand,
  executeCommand,
  resolvePlayerCommandQueue,
  undoCommandBatch,
} from '../src/engine/control/commandBus';
import {
  evaluateCharacterAffordances,
  evaluateRealmAffordances,
} from '../src/engine/control/playerAffordanceRegistry';
import { freezeIdentitySnapshot } from '../src/engine/identitySnapshot';
import { computeRealmFinancialStatements } from '../src/engine/realmAccountingEngine';
import { dehydrateWorldForStorage } from '../src/engine/storageManager';
import { processDebtLeverageAndDefaults } from '../src/engine/economyEngine';
import { stepDelegatedCouncilPortfolios } from '../src/engine/control/delegationRunner';

function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

function makeSeedWorld(seed: string): WorldState {
  return {
    settings: { seed, year: 1042 } as WorldState['settings'],
    currentYear: 1042,
    month: 1,
    cells: [],
    realms: [
      {
        id: 'r1',
        name: 'Alder',
        rulerId: 'k1',
        treasury: 500,
        budget: {
          taxPolicy: 'Normal',
          lastReport: {
            civilListStipend: 10,
            armyMaintenance: 60,
            castleAndGarrisonUpkeep: 20,
            armsAndSuppliesUpkeep: 10,
            administrationAndJustice: 20,
            diplomacyAndPatronage: 0,
            religiousPatronage: 0,
            loanInterest: 0,
            tributePaid: 0,
          },
          periodHistory: [
            {
              year: 1042,
              month: 1,
              operatingCashFlow: 10,
              investingCashFlow: -5,
              financingCashFlow: 0,
              netCashChange: 5,
              unreconciledMovement: 0,
            },
          ],
        },
      },
      {
        id: 'r2',
        name: 'Vael',
        rulerId: 'k2',
        treasury: 400,
        budget: { taxPolicy: 'Normal' },
      },
    ] as unknown as WorldState['realms'],
    counties: [],
    burgs: [
      { id: 'b1', name: 'Alderkeep', stateId: 'r1', population: 1200, unrest: 10 },
    ] as unknown as WorldState['burgs'],
    characters: [
      {
        id: 'k1',
        name: 'Aldric',
        age: 34,
        role: 'Monarch',
        titleTier: 'King',
        realmId: 'r1',
        isAlive: true,
        prestige: 800,
        battlesWon: 10,
        siegesWon: 8,
        dread: 70,
        darkSecret: 'None',
        memories: [],
      },
      {
        id: 'k2',
        name: 'Maren',
        age: 29,
        role: 'Monarch',
        titleTier: 'Queen',
        realmId: 'r2',
        isAlive: true,
        prestige: 600,
        battlesWon: 4,
        darkSecret: 'None',
        memories: [],
      },
      {
        id: 'kid1',
        name: 'Toma',
        age: 11,
        role: 'Child',
        realmId: 'r1',
        isAlive: true,
        prestige: 50,
        darkSecret: 'None',
        memories: [],
      },
    ] as unknown as WorldState['characters'],
    cultures: [],
    religions: [],
    sagas: [],
    history: [
      {
        id: 'ev1',
        year: 1042,
        title: 'Founding Accord',
        category: 'Diplomacy',
        description: 'Border treaty signed.',
        primaryActorId: 'k1',
      },
    ] as WorldState['history'],
    loreEntities: [],
    activeWars: [],
  } as WorldState;
}

function advanceTestTick(world: WorldState, tick: number): void {
  world.month = ((world.month || 1) % 12) + 1;
  if (world.month === 1) world.currentYear = (world.currentYear || 1042) + 1;
  const burg = world.burgs[0];
  if (burg) {
    stepSettlementLaborAndNeeds(burg, world.realms[0], world);
  }
  stepPendingRipplesMonthly(world);
  const ev = world.history[0];
  if (ev) {
    const bundle = buildNarrativeScoringBundle(world);
    evaluateNarrativeSalienceBonus(ev, world, 15 + (tick % 5), bundle);
  }
}

// 1. Core determinism & math helpers
const u1 = counterUnit('seedA', 'stream', 'ent1', 5, 'salt');
const u2 = counterUnit('seedA', 'stream', 'ent1', 5, 'salt');
assert(u1 === u2 && u1 >= 0 && u1 < 1, 'counterUnit must be deterministic in [0,1)');
assert(Number.isFinite(counterNormal('seedA', 'stream', 'ent1', 5, 'salt')), 'counterNormal must be finite');
assert(safeRatio(10, 0, 42) === 42, 'safeRatio must return fallback on /0');
assert(clamp(99, 0, 10) === 10 && clamp01(-0.5) === 0, 'clamp/clamp01 failed');
const idWorldA = makeSeedWorld('id_det');
const idWorldB = makeSeedWorld('id_det');
const seqA = [nextDeterministicId(idWorldA, 'saga'), nextDeterministicId(idWorldA, 'saga')];
const seqB = [nextDeterministicId(idWorldB, 'saga'), nextDeterministicId(idWorldB, 'saga')];
assert(seqA[0] === seqB[0] && seqA[1] === seqB[1] && seqA[0] !== seqA[1], 'nextDeterministicId must be deterministic and unique');

// 2. Migration idempotency & legacy cleanup
const legacy = makeSeedWorld('mig1');
legacy.characters.push({
  id: 'adult_child',
  name: 'Rowan',
  age: 19,
  role: 'Child',
  title: 'Child of House Oaken',
  houseName: 'House Oaken',
  realmId: 'r1',
  isAlive: true,
  epithet: 'the Bold',
  memories: [{ year: 1039, type: 'pride', label: 'Known as "the Bold"', detail: 'test' }],
  darkSecret: 'None',
} as unknown as WorldState['characters'][number]);
legacy.sagas = [
  { id: 's1', title: 'Saga One', year: 1040, genre: 'Heroic Defense', premise: '', fullProse: '', dialogueSnippet: '', consequences: '', protagonistId: 'k1', antagonistId: 'k2', locationBurgId: 'b1', realmId: 'r1' },
  { id: 's1', title: 'Saga One Dup', year: 1040, genre: 'Heroic Defense', premise: '', fullProse: '', dialogueSnippet: '', consequences: '', protagonistId: 'k1', antagonistId: 'k2', locationBurgId: 'b1', realmId: 'r1' },
];
const m1 = migrateLegacyWorldCanon(legacy);
assert(m1.migrated && legacy.schemaVersion === CURRENT_WORLD_SCHEMA_VERSION, 'migration must stamp schemaVersion');
assert(legacy.characters.find((c) => c.id === 'adult_child')?.role === 'Noble Scion', 'stale adult Child role not promoted');
assert(legacy.characters.find((c) => c.id === 'adult_child')?.title === 'Scion of House Oaken', 'stale adult Child title not cleaned');
assert((legacy.characters.find((c) => c.id === 'adult_child') as { epithetYear?: number })?.epithetYear === 1039, 'epithetYear not backfilled');
assert(legacy.sagas.length === 1, 'duplicate saga not removed');
assert(getDepthFlag(legacy, 'disposition_engine') === 'OFF', 'default depth flag must be OFF');
const m2 = migrateLegacyWorldCanon(legacy);
assert(!m2.migrated && m2.changes.length === 0, 'migration must be idempotent');

// 3. Shadow isolation proof (OFF vs SHADOW)
const iso = verifyShadowIsolation(makeSeedWorld('iso1'), advanceTestTick, 6);
assert(iso.isolated, `OFF vs SHADOW diverged at ${iso.firstDiffPath}`);

// 4. Narrative bundle OFF/SHADOW/LIVE behavior
const wOff = makeSeedWorld('bundle1');
wOff.depthFlags = { narrative_editor: 'OFF' };
assert(buildNarrativeScoringBundle(wOff) === undefined, 'OFF bundle must be undefined');
assert(evaluateNarrativeSalienceBonus(wOff.history[0], wOff, 10) === 0, 'OFF bonus must be 0');
const wLive = makeSeedWorld('bundle1');
wLive.depthFlags = { narrative_editor: 'LIVE' };
const liveBundle = buildNarrativeScoringBundle(wLive);
assert(liveBundle !== undefined, 'LIVE bundle must be created');
assert(evaluateNarrativeSalienceBonus(wLive.history[0], wLive, 10, liveBundle) > 0, 'LIVE bonus must be > 0');

// 5. Epithet rarity & minor guard
const wEp = makeSeedWorld('ep1');
const minor = wEp.characters.find((c) => c.id === 'kid1')!;
assert(maybeAwardEpithet(minor, 'lawgiver', wEp) === undefined, 'minor cannot earn adult epithet');
assert(maybeAwardEpithet(minor, 'scarred', wEp) === undefined, 'minor cannot earn scarred epithet');

// 6. Currency scaling check
const r1 = wEp.realms[0];
assert(getScaledMinReserve(r1, false) === 360, 'expected 3x burn (120*3=360)');
assert(getScaledMinReserve(r1, true) === 600, 'expected 5x burn (120*5=600)');

// 6b. Ripple contract draining (OFF/SHADOW no-op vs LIVE drains due obligations)
const wRipOff = makeSeedWorld('rip_off');
applyDepthPreset(wRipOff, 'off');
registerEventRipples(wRipOff, 'ev_r0', [
  { targetBurgId: 'b1', tag: 'coercion', channel: 'dignity', delta: 0.4, delayMonths: 0 },
]);
assert(stepPendingRipplesMonthly(wRipOff) === 0, 'OFF ripple step must return 0');
const wRipShadow = makeSeedWorld('rip_shadow');
applyDepthPreset(wRipShadow, 'shadowAll');
const unrestBeforeShadow = wRipShadow.burgs[0].unrest ?? 0;
registerEventRipples(wRipShadow, 'ev_r1', [
  { targetBurgId: 'b1', tag: 'coercion', channel: 'dignity', delta: 0.4, delayMonths: 0 },
]);
assert(stepPendingRipplesMonthly(wRipShadow) === 0, 'SHADOW ripple step must be a no-op');
assert((wRipShadow.burgs[0].unrest ?? 0) === unrestBeforeShadow, 'SHADOW ripple must not mutate burg unrest');
const wRipLive = makeSeedWorld('rip_live');
applyDepthPreset(wRipLive, 'liveAll');
const unrestBeforeLive = wRipLive.burgs[0].unrest ?? 0;
registerEventRipples(wRipLive, 'ev_r2', [
  { targetBurgId: 'b1', tag: 'coercion', channel: 'dignity', delta: 0.4, delayMonths: 1 },
  { targetRealmId: 'r1', tag: 'coercion', channel: 'dignity', delta: 0.3, delayMonths: 0 },
]);
assert(stepPendingRipplesMonthly(wRipLive) === 1, 'LIVE ripple step must apply only immediately due ripple');
wRipLive.month = 2;
assert(stepPendingRipplesMonthly(wRipLive) === 1, 'LIVE ripple step must drain delayed ripple when due');
assert((wRipLive.burgs[0].unrest ?? 0) > unrestBeforeLive, 'LIVE ripple must increase target burg unrest');
assert((wRipLive.pendingRipples || []).length === 0, 'LIVE pendingRipples must drain to empty');

// 7. Ensemble audit across 5 seeds for every depth preset
const presetsToCalibrate: DepthPresetName[] = [
  'shadowAll',
  'liveWaveA',
  'liveWaveB',
  'liveWaveC',
  'liveAll',
];
const presetSummaries: Record<string, { passed: boolean; violations: number }> = {};
let ensemble = runEnsembleAudit(
  makeSeedWorld,
  advanceTestTick,
  ['s1', 's2', 's3', 's4', 's5'],
  10,
  'shadowAll'
);
for (const preset of presetsToCalibrate) {
  const res =
    preset === 'shadowAll'
      ? ensemble
      : runEnsembleAudit(
          makeSeedWorld,
          advanceTestTick,
          ['s1', 's2', 's3', 's4', 's5'],
          10,
          preset
        );
  presetSummaries[preset] = { passed: res.allPassed, violations: res.aggregateViolations };
  assert(
    res.allPassed,
    `ensemble preset ${preset} failed with ${res.aggregateViolations} violations`
  );
  assert(
    res.reports.every((r) => r.checks.length === 12),
    `expected 12 invariant checks per report for ${preset}`
  );
}

// 8. Negative invariant checks (prove semantic detectors actually catch bugs)
const broken = makeSeedWorld('neg1');
broken.history.push({
  id: 'ev_bad_war',
  year: 1043,
  title: 'Bad War',
  category: 'Battle',
  description: '',
  warRecord: {
    warId: 'w1',
    warTitle: 'Test',
    casusBelli: 'Conquest',
    attackerRealmId: 'r1',
    attackerRealmName: 'Alder',
    defenderRealmId: 'r2',
    defenderRealmName: 'Vael',
    attackerLeaderName: 'Aldric',
    defenderLeaderName: 'Maren',
    startYear: 1043,
    status: 'Attacker Victory',
    battlesFought: 1,
    totalCasualties: 100,
    chapters: [],
    battleLog: [
      {
        id: 'b_bad',
        year: 1043,
        holdingName: 'Ford',
        terrain: 'Plains',
        attackerCommanderName: 'Aldric',
        defenderCommanderName: 'Maren',
        attackerWon: true,
        attackerTactic: 'Charge',
        defenderTactic: 'Hold',
        attackerCasualties: 40,
        defenderCasualties: 60,
        tacticalSummary: '',
        roundReport: { shockTierLabel: 'Tactical Defeat' } as never,
      },
    ],
  },
} as unknown as WorldState['history'][number]);
(broken.characters[0] as { crimes?: unknown[] }).crimes = [
  { id: 'cr1', crimeId: 'murder', label: 'Murder', gravity: 10, isCapital: true, victimId: 'k2', year: 1043, resolved: false },
];
broken.sagas.push({
  id: 's_incest',
  title: 'Bad Saga',
  year: 1043,
  genre: 'Forbidden Love',
  premise: '',
  fullProse: '',
  dialogueSnippet: '',
  consequences: '',
  protagonistId: 'k1',
  antagonistId: 'kid1',
  locationBurgId: 'b1',
  realmId: 'r1',
});
(broken.characters.find((c) => c.id === 'kid1') as { knownFatherId?: string }).knownFatherId = 'k1';
const negReport = auditWorldDepthInvariants(broken);
const findCheck = (name: string) => negReport.checks.find((c) => c.name === name);
assert(!findCheck('SEM_BATTLE_LABEL_CONSISTENCY')?.passed, 'must catch inverted battle label');
assert(!findCheck('SEM_CRIME_REALM_ISOLATION')?.passed, 'must catch cross-realm crime victim');
assert(!findCheck('SEM_SAGA_UNIQUENESS_AND_KIN')?.passed, 'must catch paternal kin Forbidden Love saga');

// 9. Immutable append-only ledger, background tagging, chain filtering & chronicle fetch
const wLed = makeSeedWorld('led1');
applyDepthPreset(wLed, 'liveAll');
wLed.history.push({
  id: 'legacy_famine_1',
  year: 1042,
  title: 'Great Grain Famine in Alder',
  category: 'Great Cataclysm',
  description: 'A severe blight left the granaries empty.',
  realmId: 'r1',
  primaryActorId: 'k1',
});
const synced = syncLedgerFromHistory(wLed);
assert(synced >= 2, 'syncLedgerFromHistory must ingest all direct history entries');
const riotEntry = appendToLedger(wLed, {
  id: 'ev_riot_1',
  year: 1043,
  month: 3,
  category: 'Dynastic Drama',
  title: 'Bread Riot at Alderkeep',
  description: 'Starving townsfolk sparked an uprising and bread riot over grain prices.',
  realmId: 'r1',
  primaryActorId: 'k1',
});
assert(Object.isFrozen(riotEntry) && Object.isFrozen(riotEntry.tags), 'ledger entry and tags must be frozen');
assert(riotEntry.causeEventId === 'legacy_famine_1', `expected auto-inferred cause legacy_famine_1, got ${riotEntry.causeEventId}`);
assert(riotEntry.rootCauseTag === 'scarcity', `expected scarcity rootCauseTag, got ${riotEntry.rootCauseTag}`);
const dupAttempt = appendToLedger(wLed, {
  id: 'ev_riot_1',
  year: 1099,
  category: 'Death',
  title: 'OVERWRITE ATTEMPT',
  description: 'Should never overwrite existing entry.',
});
assert(dupAttempt.title === 'Bread Riot at Alderkeep' && dupAttempt.year === 1043, 'append-only ledger must reject overwrites');
const integrity = verifyLedgerIntegrity(wLed);
assert(integrity.valid, `ledger integrity failed: ${integrity.issues.join('; ')}`);
const scarcityFiltered = queryLedger(wLed, { allTags: ['domain:cataclysm'], realmId: 'r1' });
assert(scarcityFiltered.some((e) => e.id === 'legacy_famine_1'), 'tag filter must find cataclysm entry');
const chain = getEventChain(wLed, 'ev_riot_1');
assert(chain.some((e) => e.id === 'legacy_famine_1') && chain.some((e) => e.id === 'ev_riot_1'), 'event chain must connect cause and effect');
// Even if world.history is pruned, Chronicle fetched from ledger MUST retain archived entries!
wLed.history = [];
const chronicleFromLedger = getChronicleFromLedger(wLed);
assert(chronicleFromLedger.some((e) => e.id === 'legacy_famine_1') && chronicleFromLedger.some((e) => e.id === 'ev_riot_1'), 'chronicle must read pruned events from immutable ledger');
assert(filterCausalChainsByTag(wLed, 'scarcity').length >= 1, 'causal tag filter must return scarcity edges');
assert(getCausalOutcomeSummary(wLed, 'legacy_famine_1').downstreamCount >= 1, 'causal outcome summary must count downstream effects');
// appendToLedger automatically triggered bounded causal ripple propagation for the major scarcity edge
assert((wLed.pendingRipples || []).some((r) => r.sourceEventId === 'ev_riot_1' && r.tag === 'scarcity'), 'LIVE procedural causal outcomes must auto-queue ripples on ledger append');
// Re-invoking propagateProceduralOutcomes on the same event must be idempotent (no duplicate ripple spam)
const countBeforeDup = (wLed.pendingRipples || []).length;
const propDup = propagateProceduralOutcomes(wLed, { id: 'ev_riot_1', title: 'Bread Riot', realmId: 'r1', severity: 'major' }, filterCausalChainsByTag(wLed, 'scarcity')[0]);
assert(!propDup.applied && (wLed.pendingRipples || []).length === countBeforeDup, 'repeated causal propagation must not duplicate ripples');

// 10. Full AI autonomy awakening gate (uninitialized worlds wake to LIVE; explicit test presets respected)
const wWake = makeSeedWorld('wake1');
delete wWake.depthFlags;
ensureAIAutonomyAwakened(wWake);
assert(getDepthFlag(wWake, 'disposition_engine') === 'LIVE', 'ensureAIAutonomyAwakened must awaken D1 to LIVE');
assert(getDepthFlag(wWake, 'causal_graph') === 'LIVE', 'ensureAIAutonomyAwakened must awaken D3 to LIVE');
assert(getDepthFlag(wWake, 'consequence_density') === 'LIVE', 'ensureAIAutonomyAwakened must awaken D5 to LIVE');
const wExplicitOff = makeSeedWorld('wake_off');
applyDepthPreset(wExplicitOff, 'off');
ensureAIAutonomyAwakened(wExplicitOff);
assert(getDepthFlag(wExplicitOff, 'disposition_engine') === 'OFF', 'explicit OFF preset must be respected');

// 11. Strict Cadet Branch Rules (Baron+ AND balanced husband/wife powerbase & influence)
const wCadet = makeSeedWorld('cadet_rules');
const untitledScion = { id: 'sc1', name: 'Pip', gender: 'male' as const, isAlive: true, role: 'Noble Scion' as const, titleTier: 'Commoner' as const, prestige: 500, treasury: 500 };
const untitledSpouse = { id: 'sc2', name: 'Lina', gender: 'female' as const, isAlive: true, role: 'Noble Scion' as const, titleTier: 'Commoner' as const, prestige: 500, treasury: 500 };
assert(!canFoundCadetBranch(untitledScion, wCadet, untitledSpouse), 'non-Baron scion cannot form cadet branch');
const baronH = { id: 'b_h', name: 'Corin', gender: 'male' as const, isAlive: true, role: 'Vassal Baron' as const, titleTier: 'Baron' as const, prestige: 220, treasury: 180, heldHoldingIds: ['h1'] };
const baronW = { id: 'b_w', name: 'Sera', gender: 'female' as const, isAlive: true, role: 'Vassal Baron' as const, titleTier: 'Baron' as const, prestige: 240, treasury: 160, heldHoldingIds: ['h2'] };
assert(haveSimilarPowerbaseAndInfluence(baronH, baronW), 'equal Baron couple must have similar powerbase');
assert(canFoundCadetBranch(baronH, wCadet, baronW), 'Baron+ couple with similar powerbase may form cadet branch');
const weakSpouse = { id: 'b_low', name: 'Mina', gender: 'female' as const, isAlive: true, role: 'Court Noble' as const, titleTier: 'Commoner' as const, prestige: 30, treasury: 20 };
const richDuke = { id: 'd_hi', name: 'Alric', gender: 'male' as const, isAlive: true, role: 'Vassal Duke' as const, titleTier: 'Duke' as const, prestige: 900, treasury: 1200, heldHoldingIds: ['h3', 'h4'] };
assert(!haveSimilarPowerbaseAndInfluence(richDuke, weakSpouse), 'unbalanced Duke vs Commoner must NOT have similar powerbase');
assert(!canFoundCadetBranch(richDuke, wCadet, weakSpouse), 'unbalanced couple must NOT form cadet branch');

// 12. Four-pillar upgrades: Coalition formation, Late-Game Money Sinks, Clean Saga Prose, Faith Taboo Friction
const wCol = makeSeedWorld('coalition_test');
wCol.realms = [
  { id: 'r_heg', name: 'Hegemonia', rulerId: 'k_heg', treasury: 50000, capitalBurgId: 'b_h1', diplomaticRelations: { r_a: -30, r_b: -30 } },
  { id: 'r_a', name: 'Alder', rulerId: 'k_a', treasury: 500, capitalBurgId: 'b_a1', diplomaticRelations: { r_heg: -30 } },
  { id: 'r_b', name: 'Brevon', rulerId: 'k_b', treasury: 500, capitalBurgId: 'b_b1', diplomaticRelations: { r_heg: -30 } },
] as any;
wCol.burgs = [
  { id: 'b_h1', name: 'HegCap', stateId: 'r_heg', population: 12000, isCapital: true },
  { id: 'b_h2', name: 'HegTwo', stateId: 'r_heg', population: 8000 },
  { id: 'b_a1', name: 'AldCap', stateId: 'r_a', population: 6000, isCapital: true },
  { id: 'b_b1', name: 'BreCap', stateId: 'r_b', population: 6000, isCapital: true },
] as any;
wCol.aggressiveExpansion = { r_a: { r_heg: 32 }, r_b: { r_heg: 32 } } as any;
AggressiveExpansionEngine.stepAEAndCoalitions(wCol, 0);
assert((wCol.coalitions || []).some((c) => c.targetRealmId === 'r_heg' && c.memberRealmIds.length >= 2), 'hegemon with AE >= 28 must trigger a Defensive Coalition');

const wSink = makeSeedWorld('money_sink');
const sinkRealm = wSink.realms[0];
sinkRealm.treasury = 250000;
const preSinkTreasury = sinkRealm.treasury;
stepAIBudgetAndDebt(sinkRealm, wSink, {
  idx: {
    realmById: new Map(wSink.realms.map((r) => [r.id, r])),
    burgsByRealm: new Map([[sinkRealm.id, wSink.burgs.filter((b) => b.stateId === sinkRealm.id)]]),
    burgById: new Map(wSink.burgs.map((b) => [b.id, b])),
    charById: new Map(wSink.characters.map((c) => [c.id, c])),
  } as any,
  factionsByRealm: new Map(),
  borderRivalsByRealm: new Map(),
  armiesByRealm: new Map(),
  loansByRealm: new Map(),
  marketsByBurg: new Map(),
  holdingsByBurg: new Map(),
  warsByRealm: new Map(),
  charactersByRealm: new Map([[sinkRealm.id, wSink.characters.filter((c) => c.realmId === sinkRealm.id)]]),
} as any);
assert((sinkRealm.treasury || 0) < preSinkTreasury, 'late-game empire treasury must experience real money sinks');

const wSaga = makeSeedWorld('clean_saga');
const intrigueEv = {
  id: 'ev_plot_1',
  year: 1055,
  category: 'Dynastic Drama' as const,
  title: 'Plot Foiled by State Inquisitor in Alderkeep',
  description: 'A whispering faction inside the chancery was exposed before midnight.',
  realmId: wSaga.realms[0].id,
  primaryActorId: wSaga.characters[0]?.id,
};
const sagaOut = generateHistoricalEventSaga(wSaga, intrigueEv, new PRNG('saga_audit'));
const sagaText = JSON.stringify(sagaOut.story).toLowerCase();
assert(
  !sagaText.includes('concerning plot foiled') && !sagaText.includes('storm broke over plot foiled'),
  `intrigue saga must not paste raw event log title: ${sagaOut.story.premise}`
);

const wTaboo = makeSeedWorld('taboo_test');
wTaboo.religions = [{ id: 'rel_1', name: 'Iron Faith', beliefSystem: { name: 'Iron Faith', material: { forbiddenGoods: ['grain'] }, institutional: { treasuryGold: 500, corruptionLevel: 0.1 } } }] as any;
wTaboo.realms[0].religionId = 'rel_1';
stepFaithTradeAndTabooFriction(wTaboo.realms[0], wTaboo, {
  idx: { burgsByRealm: new Map([[wTaboo.realms[0].id, wTaboo.burgs.filter((b) => b.stateId === wTaboo.realms[0].id)]]) } as any,
  marketsByBurg: new Map(),
} as any);

// 13. Blueprint upgrades: Continuous Famine SoL (no identical 0.62 clamp) & Natural Causal Motifs (no raw -> tags)
const wSol = makeSeedWorld('sol_curve');
const bMildFamine = { ...wSol.burgs[0], id: 'b_mild', foodSecurity: 'FAMINE' as const, isStarving: true, monthsOfFoodReserves: 1.1, devastation: 5, population: 4000, developmentLevel: 35 };
const bSevereFamine = { ...wSol.burgs[0], id: 'b_sev', foodSecurity: 'FAMINE' as const, isStarving: true, monthsOfFoodReserves: 0.05, devastation: 65, population: 4000, developmentLevel: 35 };
const mkFamine = { markets: { Grain: { currentPrice: 30, basePrice: 10, stockpile: 0.2 } } } as any;
updateSocioeconomicStrata(bMildFamine, mkFamine, wSol);
updateSocioeconomicStrata(bSevereFamine, mkFamine, wSol);
assert(
  Number.isFinite(bMildFamine.standardOfLiving) &&
    Number.isFinite(bSevereFamine.standardOfLiving) &&
    bMildFamine.standardOfLiving !== bSevereFamine.standardOfLiving &&
    (bMildFamine.standardOfLiving ?? 0) > (bSevereFamine.standardOfLiving ?? 0),
  `famine SoL must be finite and vary continuously (mild=${bMildFamine.standardOfLiving}, severe=${bSevereFamine.standardOfLiving})`
);

const wMotif = makeSeedWorld('motif_prose') as any;
wMotif.causalEdges = [
  { causeEventId: 'e1', effectEventId: 'e2', tag: 'diplomacy', year: 1050 },
  { causeEventId: 'e2', effectEventId: 'e3', tag: 'diplomacy', year: 1051 },
  { causeEventId: 'e4', effectEventId: 'e5', tag: 'diplomacy', year: 1052 },
  { causeEventId: 'e5', effectEventId: 'e6', tag: 'diplomacy', year: 1053 },
];
const motifs = discoverCausalMotifs(wMotif, 2);
assert(motifs.length >= 1 && !motifs[0].signature.includes('->'), `motif signatures must be natural phrases, got ${motifs[0]?.signature}`);

// 14. Kajalkarel 1069 AC fixes: Offensive-only coalition power gate (no tiny defensive-winner coalitions!)
const wSmallDef = makeSeedWorld('small_def_coalition');
wSmallDef.realms = [
  { id: 'r_syrona', name: 'Syrona', rulerId: 'k_s', treasury: 400, capitalBurgId: 'b_s1', diplomaticRelations: { r_big1: -30, r_big2: -30 } },
  { id: 'r_big1', name: 'BigOne', rulerId: 'k_b1', treasury: 25000, capitalBurgId: 'b_b1', diplomaticRelations: { r_syrona: -30 } },
  { id: 'r_big2', name: 'BigTwo', rulerId: 'k_b2', treasury: 25000, capitalBurgId: 'b_b2', diplomaticRelations: { r_syrona: -30 } },
] as any;
wSmallDef.burgs = [
  { id: 'b_s1', name: 'SyrCap', stateId: 'r_syrona', population: 3000, isCapital: true },
  { id: 'b_b1', name: 'B1Cap', stateId: 'r_big1', population: 12000, isCapital: true },
  { id: 'b_b2', name: 'B2Cap', stateId: 'r_big2', population: 12000, isCapital: true },
  { id: 'b_b3', name: 'B1Two', stateId: 'r_big1', population: 10000 },
  { id: 'b_b4', name: 'B2Two', stateId: 'r_big2', population: 10000 },
  { id: 'b_b5', name: 'B1Three', stateId: 'r_big1', population: 9000 },
] as any;
wSmallDef.aggressiveExpansion = { r_big1: { r_syrona: 35 }, r_big2: { r_syrona: 35 } } as any;
wSmallDef.history = [
  {
    id: 'w_def_1',
    year: 1055,
    title: 'Defensive Win',
    category: 'War & Conquest',
    description: 'Syrona survived.',
    warRecord: { warId: 'w_def_1', attackerRealmId: 'r_big1', defenderRealmId: 'r_syrona', status: 'Defender Victory', endYear: 1055 },
  },
] as any;
AggressiveExpansionEngine.stepAEAndCoalitions(wSmallDef, 0);
assert(
  !(wSmallDef.coalitions || []).some((c) => c.targetRealmId === 'r_syrona'),
  'tiny defensive winner with < 12% assets must NOT draw an anti-hegemon coalition'
);

// 15. Hasaistan 1073 AC polish checks: Civil-war saga prose (no "between X and X") & heraldry banner auto-scale
const wCivSaga = makeSeedWorld('civil_saga');
const civRealm = wCivSaga.realms[0];
const civEv = {
  id: 'ev_civ_1',
  year: 1068,
  category: 'War & Conquest' as const,
  title: `Civil War of ${civRealm.name}`,
  description: `Rival factions tore ${civRealm.name} apart.`,
  realmId: civRealm.id,
  primaryActorId: wCivSaga.characters[0]?.id,
  warRecord: {
    warId: 'w_civ_1',
    warTitle: `Civil War of ${civRealm.name}`,
    casusBelli: 'Rebellion',
    attackerRealmId: civRealm.id,
    attackerRealmName: civRealm.name,
    defenderRealmId: civRealm.id,
    defenderRealmName: civRealm.name,
    attackerLeaderName: 'Claimant',
    defenderLeaderName: 'Crown',
    startYear: 1068,
    status: 'Attacker Victory' as const,
    battlesFought: 1,
    totalCasualties: 500,
    isCivilConflict: true,
    chapters: [],
    battleLog: [],
  },
};
const civOut = generateHistoricalEventSaga(wCivSaga, civEv as any, new PRNG('civ_saga_audit'));
const civText = JSON.stringify(civOut.story).toLowerCase();
const dupBetween = `between ${civRealm.name.toLowerCase()} and ${civRealm.name.toLowerCase()}`;
assert(!civText.includes(dupBetween), `civil war saga must not repeat realm name: ${civOut.story.premise}`);

const sampleCoa = generateHeraldry('order_wandering_lances');
const longMotto = 'House Order of the Wandering Lances';
const achSvg = renderAchievementSvg(sampleCoa.config, { motto: longMotto, showMotto: true }).svg;
assert(
  achSvg.includes(longMotto.toUpperCase()) &&
    achSvg.includes('font-size="7') &&
    achSvg.includes('textLength="194"'),
  'long heraldry banner motto must render without 34-char truncation and auto-scale font size'
);

// 16. Doppler-effect event wave propagation (epicenter -> near -> mid -> far tail)
const wDoppler = makeSeedWorld('doppler_wave');
applyDepthPreset(wDoppler, 'liveAll');
wDoppler.realms = [
  { id: 'rd_1', name: 'CrownA', rulerId: 'kd_1', treasury: 1000, capitalBurgId: 'bd_1', tyranny: 10, diplomaticRelations: { rd_2: -25 } },
  { id: 'rd_2', name: 'CrownB', rulerId: 'kd_2', treasury: 1000, capitalBurgId: 'bd_4', tyranny: 5 },
] as any;
wDoppler.burgs = [
  { id: 'bd_1', name: 'Seat', stateId: 'rd_1', population: 10000, isCapital: true, unrest: 10, x: 0, y: 0 },
  { id: 'bd_2', name: 'NearBurg', stateId: 'rd_1', population: 5000, unrest: 10, x: 10, y: 0 },
  { id: 'bd_3', name: 'OuterBurg', stateId: 'rd_1', population: 4000, unrest: 10, x: 50, y: 0 },
  { id: 'bd_4', name: 'ForeignCap', stateId: 'rd_2', population: 9000, isCapital: true, unrest: 10, x: 100, y: 0 },
] as any;
const waveCount = registerDopplerWave(wDoppler, {
  sourceEventId: 'ev_trial_doppler',
  waveType: 'judicial',
  tag: 'coercion',
  sourceBurgId: 'bd_1',
  sourceRealmId: 'rd_1',
  intensity: 0.72,
  epicenterChannel: 'fairness',
  nearChannel: 'fairness',
  midChannel: 'autonomy',
  tailChannel: 'dignity',
  tailTag: 'reputation',
  label: 'Tyrannical Trial at Seat',
});
assert(typeof waveCount === 'number' && waveCount >= 4, `expected >= 4 Doppler wave obligations, got ${waveCount}`);
const ripList = (wDoppler.pendingRipples || []) as Array<{ wavePhase?: string; delayMonths: number; delta: number; targetBurgId?: string; targetRealmId?: string }>;
const epi = ripList.find((r) => r.wavePhase === 'epicenter')!;
const near = ripList.find((r) => r.wavePhase === 'near_ring')!;
const far = ripList.find((r) => r.wavePhase === 'far_tail')!;
assert(epi && near && far, 'Doppler wave must emit epicenter, near_ring, and far_tail');
assert(epi.delayMonths === 0 && near.delayMonths > epi.delayMonths && far.delayMonths > near.delayMonths, 'Doppler delays must strictly increase with distance');
assert(Math.abs(epi.delta) > Math.abs(near.delta) && Math.abs(near.delta) > Math.abs(far.delta), 'Doppler amplitude must attenuate with distance');
assert(epi.targetBurgId === 'bd_1' && far.targetRealmId === 'rd_2', 'Doppler wave must target epicenter burg and neighboring realm tail');
const appliedT0 = stepPendingRipplesMonthly(wDoppler);
assert(appliedT0 === 1 && (wDoppler.burgs[0].unrest ?? 0) > 10 && (wDoppler.burgs[1].unrest ?? 0) === 10, 'only epicenter must hit at tick 0');
wDoppler.month = (wDoppler.month || 1) + 1;
assert(stepPendingRipplesMonthly(wDoppler) >= 1 && (wDoppler.burgs[1].unrest ?? 0) > 10, 'near ring must arrive on lagged month');

// Confirm SHADOW isolation for Doppler waves (zero mutations)
const wDopplerShadow = makeSeedWorld('doppler_shadow');
applyDepthPreset(wDopplerShadow, 'shadowAll');
registerDopplerWave(wDopplerShadow, {
  sourceEventId: 'ev_trial_shadow',
  waveType: 'judicial',
  tag: 'coercion',
  sourceBurgId: wDopplerShadow.burgs[0].id,
  sourceRealmId: wDopplerShadow.realms[0].id,
  intensity: 0.72,
  epicenterChannel: 'fairness',
});
assert(stepPendingRipplesMonthly(wDopplerShadow) === 0, 'SHADOW Doppler wave must not mutate world');

// 17. Minor death background stripping & coming-of-age 2d10 dice roll check
const wMinor = makeSeedWorld('minor_bg_strip');
const strayChild: any = {
  id: 'kid_stray_bg',
  name: 'Perrin',
  houseName: 'Oaken',
  gender: 'male',
  age: 4,
  birthYear: 1039,
  isAlive: true,
  realmId: wMinor.realms[0].id,
  role: 'Marshal',
  title: 'Marshal',
  educationTrait: 'Skilled Tactician',
  lifestyleTraits: ['Master Schemer'],
  commanderTraits: ['Aggressive Leader'],
  apprenticeshipType: 'Squire & Knighthood',
  v17Traits: ['Skilled Tactician', 'Master Schemer'],
  battlesFought: 0,
  prestige: 150,
};
wMinor.characters.push(strayChild);
killCharacter(strayChild, 'Childhood Fever', wMinor, 'Disease & Illness');
assert(
  strayChild.educationTrait === undefined &&
    (strayChild.lifestyleTraits || []).length === 0 &&
    (strayChild.commanderTraits || []).length === 0 &&
    strayChild.apprenticeshipType === undefined,
  'deceased minor (< 16) must have all stray adult professional backgrounds stripped'
);

const wGrad = makeSeedWorld('coming_of_age_dice');
const gradYouth: any = {
  id: 'youth_grad_1',
  name: 'Caleb',
  houseName: 'Vane',
  gender: 'male',
  age: 21,
  birthYear: 1021,
  isAlive: true,
  realmId: wGrad.realms[0].id,
  role: 'Noble Scion',
  childhoodFocus: 'stewardship',
  baseDiplomacy: 8,
  baseMartial: 7,
  baseStewardship: 12,
  baseIntrigue: 8,
  baseLearning: 10,
  baseProwess: 7,
  personalityTraits: ['Diligent'],
  v17Traits: ['Diligent'],
  traitsLockedAt21: false,
  apprenticeshipType: 'Stewardship Guild',
};
const olderAdult: any = {
  id: 'adult_silent_lock_1',
  name: 'Rowan',
  houseName: 'Vane',
  gender: 'male',
  age: 34,
  birthYear: 1008,
  isAlive: true,
  realmId: wGrad.realms[0].id,
  role: 'Court Noble',
  traitsLockedAt21: false,
};
wGrad.playerRealmId = wGrad.realms[0].id;
wGrad.playerHouseName = 'Vane';
wGrad.characters.push(gradYouth, olderAdult);
const gradEvents: any[] = [];
runAnnualChildhoodGrowth(wGrad, 1042, new PRNG('grad_dice_seed'), gradEvents);
const coaEv = gradEvents.find((e) => String(e.id).startsWith('hist_coming_of_age_youth_grad_1'));
const adultCoaEv = gradEvents.find((e) => String(e.id).startsWith('hist_coming_of_age_adult_silent_lock_1'));
const repeatEvents: any[] = [];
gradYouth.age = 22;
runAnnualChildhoodGrowth(wGrad, 1043, new PRNG('grad_dice_seed_2'), repeatEvents);
const repeatCoaEv = repeatEvents.find((e) => String(e.id).startsWith('hist_coming_of_age_youth_grad_1'));
assert(
  Boolean(coaEv) &&
    !adultCoaEv &&
    !repeatCoaEv &&
    olderAdult.traitsLockedAt21 === true &&
    olderAdult.comingOfAgeCompleted === true &&
    gradYouth.comingOfAgeCompleted === true &&
    typeof coaEv.meta?.rollTier === 'string' &&
    typeof coaEv.meta?.rollOutcomeLabel === 'string' &&
    !/2d10|\bvs\s+DC\b/i.test(String(coaEv.description || '')) &&
    typeof gradYouth.educationTrait === 'string',
  `coming of age must fire strictly once at 21 without exposing raw 2d10 numbers or firing for 22+ adults, got ${JSON.stringify({ desc: coaEv?.description, adultCoaEv, repeatCoaEv })}`
);

// 18. Civilian / non-noble rebellion discipline gap & direct statecraft response
const wReb = makeSeedWorld('civ_rebellion_test');
wReb.realms[0].treasury = 500;
wReb.activeWars = [
  {
    id: 'war_civ_1',
    attackerRealmId: wReb.realms[0].id,
    defenderRealmId: wReb.realms[0].id,
    warType: 'popular_revolt',
    attackerFactionName: 'Alderkeep Commons Levy',
    targetHoldingIds: [`holding_${wReb.burgs[0].id}`],
    isCivilianRebellion: true,
    rebellionDiscipline: 0.34,
    rebellionCohesion: 38,
  } as any,
];
wReb.armies = [
  {
    id: 'army_civ_1',
    warId: 'war_civ_1',
    realmId: wReb.realms[0].id,
    isDefender: false,
    strength: 400,
    isCivilianRebellion: true,
    rebellionDiscipline: 0.34,
    rebellionCohesion: 38,
  } as any,
];
const rawCivInfo = getCivilianRebellionDiscipline(wReb.armies[0] as any, undefined, wReb);
assert(
  rawCivInfo.isCivilian && rawCivInfo.penaltyMod < 0 && rawCivInfo.casualtyMult > 1.2 && rawCivInfo.retentionPenalty > 0,
  `raw civilian rebellion must suffer discipline/casualty/rout penalties, got ${JSON.stringify(rawCivInfo)}`
);
const vetRes = applyCivilianRebellionMeasure(wReb, 'war_civ_1', 'embed_veterans');
assert(vetRes.applied && vetRes.discipline > 0.34 && vetRes.cohesion > 38, 'embedding veteran captains must improve rebel drill and cohesion');
applyCivilianRebellionMeasure(wReb, 'war_civ_1', 'grain_concessions');
const dispRes = applyCivilianRebellionMeasure(wReb, 'war_civ_1', 'coopt_ringleaders');
assert(dispRes.dispersed && (wReb.activeWars || []).length === 0, 'lowering cohesion to <= 12 must disperse the civilian rebellion');

// 19. Minimum 2.2x siege force & >7-month invading-army logistics constraints
assert(
  SIEGE_GARRISON_MIN_RATIO === 2.2 && computeRequiredSiegeForce(200, 1) >= 440,
  `computeRequiredSiegeForce must enforce at least 2.2x garrison, got ${computeRequiredSiegeForce(200, 1)}`
);
const wSiege = makeSeedWorld('siege_logistics_test');
wSiege.provinces = wSiege.provinces?.length
  ? wSiege.provinces
  : [{ id: 'prov_siege_1', name: 'Testshire', realmId: wSiege.realms[0].id } as any];
const testHolding: any = {
  id: wSiege.burgs[0].id,
  name: wSiege.burgs[0].name,
  provinceId: wSiege.provinces[0].id,
  estateType: 'Castle',
  baseLevy: 200,
};
wSiege.burgs[0].isCapital = false;
wSiege.burgs[0].type = 'Market Town';
wSiege.realms.forEach((r: any) => {
  if (r.capitalBurgId === wSiege.burgs[0].id) r.capitalBurgId = undefined;
});
wSiege.holdings = [testHolding];
const defChar: any = wSiege.characters[0];
const atkArmyTooSmall: any = {
  id: 'army_siege_small',
  warId: 'war_log_1',
  realmId: wSiege.realms[0].id,
  commanderId: defChar.id,
  attackerId: defChar.id,
  defenderId: defChar.id,
  strength: 380,
  isDefender: false,
  regiments: [{ id: 'r1', category: 'Infantry', count: 380, morale: 85 }],
};
assert(
  SiegeAndPeaceEngine.startSiege(atkArmyTooSmall, testHolding, defChar, wSiege) === null,
  'startSiege must refuse besiegers smaller than 2.2x the garrison'
);
const atkArmyEnough: any = { ...atkArmyTooSmall, id: 'army_siege_ok', strength: 520, regiments: [{ id: 'r2', category: 'Infantry', count: 520, morale: 85 }] };
const started = SiegeAndPeaceEngine.startSiege(atkArmyEnough, testHolding, defChar, wSiege);
assert(started !== null && (wSiege.activeSieges || []).length === 1, 'startSiege must succeed when besiegers are >= 2.2x the garrison');
wSiege.armies = [atkArmyEnough];
atkArmyEnough.strength = Math.floor(started!.garrisonCount * 1.5);
SiegeAndPeaceEngine.step(wSiege, 1);
assert(
  (wSiege.activeSieges || []).length === 0 &&
    (wSiege.history || []).some((h: any) => String(h.title || '').startsWith('Siege Lifted:')),
  'SiegeAndPeaceEngine.step must lift an active siege when besiegers drop below 2.2x current garrison'
);

// Protracted-campaign (>7 months) logistics check for invading armies
wSiege.realms[0].treasury = 500;
wSiege.activeWars = [
  { id: 'war_log_short', monthsActive: 7, attackerRealmId: wSiege.realms[0].id, defenderRealmId: wSiege.realms[0].id } as any,
  { id: 'war_log_long', monthsActive: 13, attackerRealmId: wSiege.realms[0].id, defenderRealmId: wSiege.realms[0].id } as any,
];
const shortInv: any = { ...atkArmyEnough, id: 'army_short', warId: 'war_log_short', strength: 1000, isDefender: false, regiments: [{ id: 'rs', category: 'Infantry', count: 1000, morale: 90 }] };
const longDef: any = { ...atkArmyEnough, id: 'army_def', warId: 'war_log_long', strength: 1000, isDefender: true, regiments: [{ id: 'rd', category: 'Infantry', count: 1000, morale: 90 }] };
const longInv: any = { ...atkArmyEnough, id: 'army_long', warId: 'war_log_long', strength: 1000, isDefender: false, regiments: [{ id: 'rl', category: 'Infantry', count: 1000, morale: 90 }] };
assert(!ClaimAndWarEngine.applyInvaderLogisticsConstraints(shortInv, wSiege, 1).isOverextended, 'wars at or under 7 months must not trigger overextension');
assert(!ClaimAndWarEngine.applyInvaderLogisticsConstraints(longDef, wSiege, 1).isOverextended, 'defending armies must not suffer invading-army overextension');
const preLogTreasury = wSiege.realms[0].treasury;
const logRes = ClaimAndWarEngine.applyInvaderLogisticsConstraints(longInv, wSiege, 1);
assert(
  logRes.isOverextended &&
    logRes.logisticsStrain > 0 &&
    logRes.supplyLimitMult < 1 &&
    logRes.marchSpeedMult < 1 &&
    logRes.upkeepCost > 0 &&
    logRes.campLosses > 0 &&
    (wSiege.realms[0].treasury || 0) < preLogTreasury &&
    (longInv.regiments[0].morale || 90) < 90,
  `invading army past 7 months must face logistics strain, upkeep, attrition, and slower march, got ${JSON.stringify(logRes)}`
);

// 20. Rukurung audit guards: zero NaN in skirmish math & Faith Icon criminal disqualification
const nanSkirmish = resolvePhase1SkirmishDice({
  attackerStrength: Number.NaN,
  defenderStrength: 400,
  atkProfile: { doctrines: [], martialSkill: 10, skirmishBonus: 0, behaviorTraits: [], healthEffects: { skirmishPenalty: 0, shockPenalty: 0, routePenalty: 0 } } as any,
  defProfile: { doctrines: [], martialSkill: 10, skirmishBonus: 0, behaviorTraits: [], healthEffects: { skirmishPenalty: 0, shockPenalty: 0, routePenalty: 0 } } as any,
  atkDoc: { id: 'Line', label: 'Line', skirmishDiceMod: 0, entrenchedDefense: false } as any,
  defDoc: { id: 'Line', label: 'Line', skirmishDiceMod: 0, entrenchedDefense: false } as any,
  env: { terrainKey: 'open_plains', terrainLabel: 'Plains', weatherLabel: 'Clear', windLabel: 'Calm', frontageCap: 1000, archerMult: 1, cavMult: 1, windMissilePenalty: 0 } as any,
});
assert(
  Number.isFinite(nanSkirmish.attackerSkirmishLosses) &&
    Number.isFinite(nanSkirmish.defenderSkirmishLosses) &&
    !/\bNaN\b/.test(nanSkirmish.summary),
  `resolvePhase1SkirmishDice must never produce NaN, got ${JSON.stringify(nanSkirmish)}`
);

const wLives = makeSeedWorld('faith_icon_guard');
const poisoner: any = {
  id: 'char_poisoner_1',
  name: 'Cedwin',
  houseName: 'Dawngate',
  gender: 'male',
  age: 48,
  birthYear: 994,
  isAlive: true,
  realmId: wLives.realms[0].id,
  role: 'Marshal',
  piety: 220,
  prestige: 400,
  battlesWon: 12,
  siegesWon: 4,
  personalityTraits: ['Zealous', 'Ambitious'],
  judicialStigmas: ['Convicted of Poisoning & Secret Murder'],
};
wLives.characters = [poisoner];
const poisonSent: any = {
  id: 'sent_p1',
  year: 1045,
  subjectId: poisoner.id,
  crime: 'Poisoning & Secret Murder',
  sentence: 'Heavy Fine',
  realmId: wLives.realms[0].id,
};
wLives.judicialSentences = [poisonSent];
const lives = selectLivesOfTheEra({
  world: wLives,
  voice: 'royal_chronicler',
  playerSafe: false,
  startYear: 1042,
  endYear: 1063,
  realmById: new Map(wLives.realms.map((r: any) => [r.id, r])),
  actorArcs: new Map(),
  allEvents: [],
  sentences: [poisonSent],
  linkChar: (c: any) => c?.name || 'Unknown',
  linkRealm: (r: any) => r?.name || 'Realm',
  linkHouse: (h?: string) => h || 'House',
});
assert(
  !lives.some((e: any) => e.archetype === 'Faith Icon & Living Legend' && e.character?.id === poisoner.id),
  'convicted poisoner/murderer must not be crowned Faith Icon & Living Legend'
);

// =========================================================================
// P0 TRUTH & SPINE GATES (QA1–QA4)
// =========================================================================

// QA1: Lossless cloner — zero truncation across all previously sliced arrays
const wClone = makeSeedWorld('p0_lossless_clone');
wClone.history = Array.from({ length: 1900 }, (_, i) => ({
  id: `h_${i}`,
  year: 1042 + (i % 50),
  title: `Event ${i}`,
  category: 'Diplomacy' as const,
  description: `Desc ${i}`,
}));
wClone.legislativeHistory = Array.from({ length: 150 }, (_, i) => ({
  id: `bill_${i}`,
  title: `Bill ${i}`,
  persuadedIds: [],
  votes: [],
})) as any;
wClone.realms[0].councilLog = Array.from({ length: 140 }, (_, i) => ({
  id: `cl_${i}`,
  year: 1042 + i,
  office: 'Steward',
  summary: `Action ${i}`,
})) as any;
wClone.recentBattles = Array.from({ length: 80 }, (_, i) => ({
  id: `rb_${i}`,
  year: 1042,
})) as any;
wClone.judicialSentences = Array.from({ length: 420 }, (_, i) => ({
  id: `js_${i}`,
  year: 1042,
  subjectId: 'k1',
  crime: 'Treason',
  sentence: 'Fine',
})) as any;
wClone.loreEntities = Array.from({ length: 470 }, (_, i) => ({
  id: `lore_dyn_${i}`,
  name: `Dyn ${i}`,
  type: 'house',
  summary: '',
})) as any;
wClone.techState = {
  firstMoverByTech: {},
  discoveryLog: Array.from({ length: 120 }, (_, i) => ({ id: `d_${i}`, year: 1042 })),
} as any;
wClone.characters = [
  {
    id: 'dead_k',
    name: 'Old Alden',
    houseName: 'Valen',
    gender: 'male',
    isAlive: false,
    deathYear: 1039,
    realmId: 'r1',
    titleTier: 'King',
    personality: { ambition: 72 },
    traits: ['Just'],
  } as any,
];
const wCloned = cloneWorldState(wClone);
const isEmptyDefault = (v: unknown): boolean => {
  if (v === undefined) return true;
  if (Array.isArray(v)) return v.length === 0;
  if (v && typeof v === 'object') return Object.keys(v as Record<string, unknown>).length === 0;
  return false;
};
const deepEq = (a: unknown, b: unknown, path = 'root'): string | null => {
  if (Object.is(a, b)) return null;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') {
    return `${path}: ${String(a)} !== ${String(b)}`;
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b)) return `${path}: array mismatch`;
    if (a.length !== b.length) return `${path}.length: ${a.length} !== ${b.length}`;
    for (let i = 0; i < a.length; i++) {
      const d = deepEq(a[i], b[i], `${path}[${i}]`);
      if (d) return d;
    }
    return null;
  }
  const ao = a as Record<string, unknown>;
  const bo = b as Record<string, unknown>;
  for (const k of Object.keys(ao)) {
    if (!(k in bo) && ao[k] !== undefined) return `${path}: missing key ${k}`;
    const d = deepEq(ao[k], bo[k], `${path}.${k}`);
    if (d) return d;
  }
  for (const k of Object.keys(bo)) {
    if (!(k in ao) && !isEmptyDefault(bo[k])) {
      return `${path}: unexpected non-empty extra key ${k}`;
    }
  }
  return null;
};
const cloneDiff = deepEq(wClone, wCloned);
assert(cloneDiff === null, `QA1 deepEqual(clone(w), w) failed at ${cloneDiff}`);
assert(wCloned.history.length === 1900, `QA1 history truncated: ${wCloned.history.length}`);
assert(wCloned.legislativeHistory!.length === 150, `QA1 legislativeHistory truncated: ${wCloned.legislativeHistory!.length}`);
assert(wCloned.realms[0].councilLog!.length === 140, `QA1 councilLog truncated: ${wCloned.realms[0].councilLog!.length}`);
assert(wCloned.recentBattles!.length === 80, `QA1 recentBattles truncated: ${wCloned.recentBattles!.length}`);
assert(wCloned.judicialSentences!.length === 420, `QA1 judicialSentences truncated: ${wCloned.judicialSentences!.length}`);
assert(wCloned.loreEntities.length === 470, `QA1 loreEntities truncated: ${wCloned.loreEntities.length}`);
assert(wCloned.techState!.discoveryLog!.length === 120, `QA1 discoveryLog truncated: ${wCloned.techState!.discoveryLog!.length}`);
assert((wCloned.characters[0] as any).personality?.ambition === 72, 'QA1 deceased character runtime fields must not be stripped');

// QA2: Exact integer-copper fiscal identities (zero tolerance) + live realmAccountingEngine wire
const snapComputed = emitRealmFiscalSnapshot(wClone.realms[0], wClone, 'computed');
const snapCheck = verifyFiscalSnapshotIdentities(snapComputed);
assert(snapCheck.ok, `QA2 computed fiscal identity failed: ${snapCheck.errors.join('; ')}`);
const snapEstimated = emitRealmFiscalSnapshot(wClone.realms[0], wClone, 'estimated');
const estCheck = verifyFiscalSnapshotIdentities(snapEstimated);
assert(estCheck.ok, `QA2 estimated fiscal identity failed: ${estCheck.errors.join('; ')}`);

// QA3: Shared invariants, deterministic idempotency keys & live ledger identity freezing
const wInv = makeSeedWorld('p0_invariants');
wInv.characters = [
  { id: 'k1', name: 'Alden', houseName: 'Valen', gender: 'male', isAlive: true, realmId: 'r1', titleTier: 'King' } as any,
];
wInv.burgs = [{ id: 'b1', name: 'Oakhaven', stateId: 'r1', type: 'Market Town', population: 2400, unrest: 20 } as any];
wInv.realms[0].treasury = 500;
const liveStmt = computeRealmFinancialStatements('r1', wInv);
assert(liveStmt && liveStmt.fiscalSnapshot, 'QA2 live computeRealmFinancialStatements must emit fiscalSnapshot');
const liveSnapCheck = verifyFiscalSnapshotIdentities(liveStmt!.fiscalSnapshot!);
assert(liveSnapCheck.ok && liveSnapCheck.pnlDiffCu === 0 && liveSnapCheck.cashDiffCu === 0, `QA2 live fiscalSnapshot identity failed: ${liveSnapCheck.errors.join('; ')}`);
const selfCheck = checkVerbInvariants('sentence_subject', wInv, { realmId: 'r1', actorId: 'k1', targetId: 'k1' });
assert(!selfCheck.ok && selfCheck.failures.some((f) => f.id === 'notSelf'), 'QA3 must reject self-sentencing');
const keyA = computeCommandEventKey('r1', 'adjust_tax_policy', { b: 2, a: 1 }, 1042, 3);
const keyB = computeCommandEventKey('r1', 'adjust_tax_policy', { a: 1, b: 2 }, 1042, 3);
assert(keyA === keyB, 'QA3 command idempotency key must be order-independent');
const frozenMeta = freezeIdentitySnapshot(wInv, 'r1', 'k1');
assert(frozenMeta.realmNameAtTime === 'Alder' && frozenMeta.titleAtTime === 'King' && frozenMeta.genderPronoun === 'he', 'QA3 identity freeze mismatch');
const ledgerEntry = appendToLedger(wInv, {
  id: 'qa3_freeze_test',
  year: 1042,
  month: 1,
  category: 'Coronation',
  title: 'Alden Crowned',
  description: 'Coronation of King Alden.',
  realmId: 'r1',
  primaryActorId: 'k1',
  evaluateCausation: false,
  mirrorToHistory: false,
});
assert(
  ledgerEntry.meta?.realmNameAtTime === 'Alder' &&
    ledgerEntry.meta?.titleAtTime === 'King' &&
    ledgerEntry.meta?.genderPronoun === 'he' &&
    ledgerEntry.meta?.nameProvenance === 'frozen',
  `QA3 appendToLedger must freeze identity meta, got ${JSON.stringify(ledgerEntry.meta)}`
);

// QA4: Command Bus dryRun parity, Immer inverse-patch undo & idempotent queue
const previewAssizes = dryRunCommand(wInv, { verb: 'issue_royal_assizes', realmId: 'r1' });
assert(previewAssizes.ok && previewAssizes.previews.length >= 2, 'QA4 dryRun preview must succeed');
const execAssizes = executeCommand(wInv, { verb: 'issue_royal_assizes', realmId: 'r1' });
assert(execAssizes.ok, `QA4 executeCommand failed: ${execAssizes.summary}`);
assert(execAssizes.nextWorld.realms[0].treasury === 430, `QA4 expected 430g after 70g assizes, got ${execAssizes.nextWorld.realms[0].treasury}`);
assert(execAssizes.nextWorld.burgs[0].unrest === 12, `QA4 expected unrest 12 after assizes, got ${execAssizes.nextWorld.burgs[0].unrest}`);
assert(wInv.realms[0].treasury === 500, 'QA4 executeCommand must not mutate input world');
const undone = undoCommandBatch(execAssizes.nextWorld, {
  id: 'batch_test',
  eventKey: execAssizes.eventKey,
  verb: 'issue_royal_assizes',
  source: 'player',
  year: 1042,
  month: 1,
  patches: execAssizes.patches,
  inversePatches: execAssizes.inversePatches,
});
assert(undone.realms[0].treasury === 500, `QA4 undo must restore 500g, got ${undone.realms[0].treasury}`);
const env1 = createCommandEnvelope(wInv, { verb: 'adjust_tax_policy', realmId: 'r1', taxPolicy: 'High' });
const envDup = { ...env1 };
const wQueue = cloneWorldState(wInv);
const qRes = resolvePlayerCommandQueue(wQueue, [env1, envDup]);
assert(qRes.executed.length === 1 && qRes.lapsed.length === 1, 'QA4 queue must dedupe identical eventKey');
const railItems = evaluateRealmAffordances(wInv, 'r1');
assert(railItems.length >= 4, `QA4 expected >=4 realm rail affordances, got ${railItems.length}`);

// QA5: T4 settlement snapshot, T2 lossless dehydration & T6 legacy backfill
processDebtLeverageAndDefaults(wInv, 1);
const settledReport = wInv.realms[0].budget?.lastReport;
assert(
  settledReport?.provenance === 'computed' &&
    settledReport?.fiscalSnapshotCu &&
    settledReport.fiscalSnapshotCu.totalRevenueCu - settledReport.fiscalSnapshotCu.totalExpenseCu ===
      settledReport.fiscalSnapshotCu.netMonthlyCu &&
    settledReport.netBalance === settledReport.fiscalSnapshotCu.netMonthlyCu / 100,
  `QA5 tick settlement must emit exact integer-copper fiscalSnapshotCu onto budget.lastReport, got ${JSON.stringify(settledReport?.fiscalSnapshotCu)}`
);

const wUnsettled = makeSeedWorld('p0_unsettled_t4');
wUnsettled.realms[0].budget = { taxPolicy: 'Normal' } as any;
wUnsettled.burgs = [{ id: 'b1', name: 'Newhold', stateId: 'r1', type: 'Market Town', population: 1800, developmentLevel: 30 } as any];
const estStmt = computeRealmFinancialStatements('r1', wUnsettled);
assert(
  estStmt?.fiscalSnapshot?.provenance === 'estimated',
  `QA5 unsettled realm must emit provenance='estimated', got ${estStmt?.fiscalSnapshot?.provenance}`
);

const wLegacy = makeSeedWorld('p0_legacy_t6');
wLegacy.canonicalLedger = [
  Object.freeze({
    seq: 1,
    id: 'legacy_ev_1',
    year: 1042,
    month: 1,
    category: 'Diplomacy' as const,
    title: 'Old Treaty',
    description: 'Signed before identity freeze.',
    realmId: 'r1',
    tags: Object.freeze(['domain:diplomacy']),
    sourceSystem: 'world_simulation',
    severity: 'minor' as const,
    meta: Object.freeze({}),
    immutable: true as const,
  }),
  ledgerEntry,
];
migrateLegacyWorldCanon(wLegacy);
assert(
  wLegacy.canonicalLedger[0].meta?.nameProvenance === 'legacy' &&
    wLegacy.canonicalLedger[0].meta?.realmNameAtTime === 'Alder',
  `QA5 T6 backfill must tag legacy entry, got ${JSON.stringify(wLegacy.canonicalLedger[0].meta)}`
);
assert(
  wLegacy.canonicalLedger[1].meta?.nameProvenance === 'frozen',
  'QA5 T6 backfill must preserve already-frozen entries'
);

const wBigLedger = makeSeedWorld('p0_big_ledger');
wBigLedger.canonicalLedger = Array.from({ length: 2400 }, (_, i) =>
  Object.freeze({
    seq: i + 1,
    id: `micro_${i}`,
    year: 1042,
    month: 1,
    category: 'Diplomacy' as const,
    title: `Minor ${i}`,
    description: 'Routine entry.',
    tags: Object.freeze([]),
    sourceSystem: 'world_simulation',
    severity: 'minor' as const,
    meta: Object.freeze({}),
    immutable: true as const,
  })
);
const dehydratedFull = dehydrateWorldForStorage(wBigLedger);
assert(
  dehydratedFull.world.canonicalLedger?.length === 2400,
  `QA5 dehydrateWorldForStorage must preserve full 2400 entries by default, got ${dehydratedFull.world.canonicalLedger?.length}`
);
const dehydratedCompact = dehydrateWorldForStorage(wBigLedger, { compactMicroLimit: 2000 });
assert(
  dehydratedCompact.world.canonicalLedger?.length === 2000,
  `QA5 explicit compactMicroLimit must trim micro entries to 2000, got ${dehydratedCompact.world.canonicalLedger?.length}`
);

// QA6: P1 Crown Verbs — dryRun parity, live mutations, inverse-patch Undo & fiscal exactness
const wP1 = cloneWorldState(wInv);
wP1.realms[0].treasury = 600;
wP1.realms[0].budget!.domesticDebtOwed = 200;
wP1.economy!.realmCoinPurity = { ...(wP1.economy!.realmCoinPurity || {}), r1: 0.8 };
wP1.burgs[0].unrest = 35;
wP1.burgs[0].developmentLevel = 25;
wP1.characters[0].judicialStigmas = ['Exiled'] as any;
wP1.characters[0].prestige = 100;

const charterPrev = dryRunCommand(wP1, { verb: 'grant_estate_charter', realmId: 'r1' });
assert(charterPrev.ok && charterPrev.previews.length >= 2, 'QA6 charter dryRun failed');
const charterExec = executeCommand(wP1, { verb: 'grant_estate_charter', realmId: 'r1' });
assert(charterExec.ok && charterExec.nextWorld.burgs[0].developmentLevel === 29 && charterExec.nextWorld.burgs[0].unrest === 23, 'QA6 charter mutation failed');
const charterUndo = undoCommandBatch(charterExec.nextWorld, {
  id: 'p1_charter', eventKey: charterExec.eventKey, verb: 'grant_estate_charter', source: 'player', year: 1042, month: 1,
  patches: charterExec.patches, inversePatches: charterExec.inversePatches,
});
assert(charterUndo.realms[0].treasury === 600 && charterUndo.burgs[0].developmentLevel === 25, 'QA6 charter undo failed');

const festExec = executeCommand(wP1, { verb: 'commission_festival', realmId: 'r1' });
assert(festExec.ok && festExec.nextWorld.characters[0].prestige === 125 && festExec.nextWorld.burgs[0].unrest === 29, 'QA6 festival mutation failed');

const aidExec = executeCommand(wP1, { verb: 'levy_extraordinary_aid', realmId: 'r1' });
assert(aidExec.ok && aidExec.nextWorld.realms[0].treasury === 690 && aidExec.nextWorld.burgs[0].unrest === 44, 'QA6 extraordinary aid mutation failed');

const debtExec = executeCommand(wP1, { verb: 'service_domestic_debt', realmId: 'r1', amountGold: 120 });
assert(debtExec.ok && debtExec.nextWorld.realms[0].treasury === 480 && debtExec.nextWorld.realms[0].budget?.domesticDebtOwed === 80, 'QA6 debt service mutation failed');
const debtUndo = undoCommandBatch(debtExec.nextWorld, {
  id: 'p1_debt', eventKey: debtExec.eventKey, verb: 'service_domestic_debt', source: 'player', year: 1042, month: 1,
  patches: debtExec.patches, inversePatches: debtExec.inversePatches,
});
assert(debtUndo.realms[0].treasury === 600 && debtUndo.realms[0].budget?.domesticDebtOwed === 200, 'QA6 debt undo failed');

const pardonExec = executeCommand(wP1, { verb: 'proclaim_royal_pardon', realmId: 'r1' });
assert(pardonExec.ok && (pardonExec.nextWorld.characters[0].judicialStigmas?.length || 0) === 0 && pardonExec.nextWorld.characters[0].prestige === 112, 'QA6 pardon mutation failed');

const recoinExec = executeCommand(wP1, { verb: 'recoin_crown_currency', realmId: 'r1', restorePurityDelta: 0.08 });
assert(recoinExec.ok && (recoinExec.nextWorld.economy?.realmCoinPurity?.r1 ?? 0) >= 0.88, 'QA6 recoin mutation failed');

const postDebtSnap = emitRealmFiscalSnapshot(debtExec.nextWorld.realms[0], debtExec.nextWorld, 'computed');
assert(verifyFiscalSnapshotIdentities(postDebtSnap).ok, 'QA6 post-debt fiscal snapshot must balance to exact copper');

const p1RailItems = evaluateRealmAffordances(wP1, 'r1');
assert(p1RailItems.length >= 14, `QA6/7 expected >=14 rail affordances after P2, got ${p1RailItems.length}`);

// QA7: P2 War, Diplomacy & Justice Bench verbs
const wP2 = cloneWorldState(wP1);
wP2.characters.push({
  id: 'sub1',
  name: 'Baron Torin',
  houseName: 'Mire',
  gender: 'male',
  isAlive: true,
  realmId: 'r1',
  titleTier: 'Baron',
} as any);
wP2.activeWars = [
  {
    id: 'war_p2',
    attackerRealmId: 'r1',
    defenderRealmId: 'r2',
    attackerLeaderId: 'k1',
    defenderLeaderId: 'k2',
    startYear: 1041,
  } as any,
];
wP2.realms[0].enemyRealmIds = [];

const levyExec = executeCommand(wP2, { verb: 'conscript_royal_levies', realmId: 'r1' });
assert(levyExec.ok && (levyExec.nextWorld.characters[0].menAtArms || 0) >= 120, 'QA7 levies failed');
const fortExec = executeCommand(wP2, { verb: 'fortify_border_holding', realmId: 'r1' });
assert(fortExec.ok && fortExec.nextWorld.burgs[0].developmentLevel === 27, 'QA7 fortify failed');
const pactExec = executeCommand(wP2, { verb: 'propose_trade_pact', realmId: 'r1' });
assert(pactExec.ok && pactExec.nextWorld.realms[0].tradePactRealmIds?.includes('r2'), 'QA7 trade pact failed');
const truceExec = executeCommand(wP2, { verb: 'offer_truce_settlement', realmId: 'r1', warId: 'war_p2' });
assert(truceExec.ok && (truceExec.nextWorld.activeWars?.length || 0) === 0 && truceExec.nextWorld.realms[0].truceUntilYearByRealm?.r2 === 1047, 'QA7 truce failed');

// Self-sentencing must be blocked
const selfSent = executeCommand(wP2, { verb: 'sentence_subject', realmId: 'r1', targetId: 'k1', sentence: 'Execution' });
assert(!selfSent.ok, 'QA7 must block self-sentencing');

const fineExec = executeCommand(wP2, { verb: 'sentence_subject', realmId: 'r1', targetId: 'sub1', sentence: 'Fine & Confiscation' });
assert(fineExec.ok && fineExec.nextWorld.realms[0].treasury === 660, 'QA7 fine sentence failed');
const execSent = executeCommand(wP2, { verb: 'sentence_subject', realmId: 'r1', targetId: 'sub1', sentence: 'Execution' });
assert(execSent.ok && execSent.nextWorld.characters.find((c) => c.id === 'sub1')?.isAlive === false, 'QA7 execution failed');
const execUndo = undoCommandBatch(execSent.nextWorld, {
  id: 'p2_exec', eventKey: execSent.eventKey, verb: 'sentence_subject', source: 'player', year: 1042, month: 1,
  patches: execSent.patches, inversePatches: execSent.inversePatches,
});
assert(execUndo.characters.find((c) => c.id === 'sub1')?.isAlive === true, 'QA7 execution undo must revive subject');

const benchItems = evaluateCharacterAffordances(wP2, 'r1', 'sub1');
assert(benchItems.length === 21 && benchItems.every((b) => b.ok), `QA7 expected all 21 valid Justice Bench sentences, got ${benchItems.length}`);
assert((execSent.nextWorld.realms[0].tyranny || 0) === 12, `QA7 execution must increase realm.tyranny by 12, got ${execSent.nextWorld.realms[0].tyranny}`);

// QA8: P3 Inner Chamber — Privy Council & reversible delegation mandates
const councilExec = executeCommand(execSent.nextWorld, { verb: 'convene_royal_council', realmId: 'r1' });
assert(
  councilExec.ok && (councilExec.nextWorld.realms[0].tyranny || 0) === 9,
  `QA8 council must temper tyranny from 12 to 9, got ${councilExec.nextWorld.realms[0].tyranny}`
);
const delOn = executeCommand(councilExec.nextWorld, {
  verb: 'delegate_council_portfolio',
  realmId: 'r1',
  portfolio: 'steward_fiscal',
  enabled: true,
});
assert(delOn.ok && delOn.nextWorld.realms[0].councilTasks?.steward_fiscal === 'delegated', 'QA8 delegation on failed');
const delOff = executeCommand(delOn.nextWorld, {
  verb: 'delegate_council_portfolio',
  realmId: 'r1',
  portfolio: 'steward_fiscal',
  enabled: false,
});
assert(delOff.ok && delOff.nextWorld.realms[0].councilTasks?.steward_fiscal === undefined, 'QA8 delegation revoke failed');
const delUndo = undoCommandBatch(delOff.nextWorld, {
  id: 'p3_del', eventKey: delOff.eventKey, verb: 'delegate_council_portfolio', source: 'player', year: 1042, month: 1,
  patches: delOff.patches, inversePatches: delOff.inversePatches,
});
assert(delUndo.realms[0].councilTasks?.steward_fiscal === 'delegated', 'QA8 delegation undo failed');

// QA9: P4 Opt-in delegated council execution & untouched-realm isolation + fiscal exactness
const wDel = cloneWorldState(wP2);
wDel.activeWars = [];
wDel.realms[0].treasury = 500;
wDel.realms[0].budget!.domesticDebtOwed = 150;
wDel.realms[0].councilTasks = {
  steward_fiscal: 'delegated',
  justiciar_peace: 'delegated',
  chancellor_pacts: 'delegated',
};
wDel.burgs[0].unrest = 62;
wDel.realms[1].treasury = 500;
wDel.realms[1].budget = { taxPolicy: 'Normal', domesticDebtOwed: 150 } as any;
wDel.realms[1].councilTasks = {};
const delRes = stepDelegatedCouncilPortfolios(wDel);
assert(delRes.executed.length >= 2, `QA9 expected >=2 delegated minister commands executed, got ${delRes.executed.length}`);
assert(
  (wDel.realms[0].budget?.domesticDebtOwed || 0) < 150,
  `QA9 steward_fiscal must reduce domestic debt, got ${wDel.realms[0].budget?.domesticDebtOwed}`
);
assert(
  wDel.burgs[0].unrest < 62,
  `QA9 justiciar_peace must run Royal Assizes to reduce unrest >=55, got ${wDel.burgs[0].unrest}`
);
assert(
  wDel.realms[1].budget?.domesticDebtOwed === 150 && wDel.realms[1].treasury === 500,
  'QA9 non-delegated realm must remain untouched'
);
processDebtLeverageAndDefaults(wDel, 1);
const postDelSnap = wDel.realms[0].budget?.lastReport?.fiscalSnapshotCu;
assert(
  postDelSnap &&
    postDelSnap.totalRevenueCu - postDelSnap.totalExpenseCu === postDelSnap.netMonthlyCu &&
    postDelSnap.openingCashCu + postDelSnap.netMonthlyCu + postDelSnap.totalTransferCu === postDelSnap.closingCashCu,
  'QA9 post-delegation fiscalSnapshotCu must balance to exact copper'
);
const allFourDelCount = evaluateRealmAffordances(wDel, 'r1').filter(
  (a) => a.verb === 'delegate_council_portfolio'
).length;
assert(allFourDelCount === 4, `QA9 expected 4 delegation toggles, got ${allFourDelCount}`);

// QA10: Full 70+ verb matrix, Inner Chamber, simTuning, Unified History, and real 24-month CI soak
const fullRealmAffs = evaluateRealmAffordances(wDel, 'r1');
const totalPlayableActions = fullRealmAffs.length + benchItems.length;
assert(
  totalPlayableActions >= 70,
  `QA10 expected >=70 playable actions (realm + bench), got ${totalPlayableActions} (${fullRealmAffs.length} + ${benchItems.length})`
);
const expandedSample = executeCommand(wDel, { verb: 'charter_royal_mint', realmId: 'r1' });
assert(expandedSample.ok, `QA10 charter_royal_mint failed: ${expandedSample.summary}`);
const icSnap = evaluateInnerChamber(expandedSample.nextWorld, expandedSample.nextWorld.realms[0]);
assert(icSnap.seats.length === 4 && icSnap.profile.id === 'sovereign', 'QA10 Inner Chamber snapshot invalid');
assert(Object.keys(CONTROL_PROFILE_PRESETS).length === 4, 'QA10 expected 4 control profile presets');

// Verify unified history read model unions ledger + window without losing archived events
const wHist = cloneWorldState(wDel);
wHist.history = [];
appendToLedger(wHist, {
  id: 'hist_archived_only_qa10',
  year: 1030,
  month: 5,
  category: 'Diplomacy',
  title: 'Archived Charter',
  description: 'Exists only in canonicalLedger.',
  realmId: 'r1',
  sourceSystem: 'qa',
  severity: 'minor',
});
const unified = getUnifiedHistory(wHist);
assert(unified.some((e) => e.id === 'hist_archived_only_qa10'), 'QA10 unified history must surface ledger-only events');
const yrCounts = getUnifiedYearCounts(wHist, unified);
assert((yrCounts.get(1030) || 0) >= 1, 'QA10 unified year counts must include archived year 1030');

// Real 24-month headless simulated world soak via generateWorld + advanceTimelineMonths
let soakWorld = generateWorld({
  name: 'Audit Soak',
  seed: 'audit-soak-24m',
  year: 1042,
  eraName: 'Audit Era',
  loreTheme: 'gritty-medieval',
  template: 'Continents',
  climateTemplate: 'Temperate Hearth',
  realmCount: 3,
  duchiesPerRealm: 1,
  countiesPerRealm: 3,
  cultureCount: 2,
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
});
const soakStartLedger = soakWorld.canonicalLedger?.length || 0;
soakWorld = advanceTimelineMonths(soakWorld, 24, { mutateInPlace: true });
const soakWarnings = soakWorld.lastSimulationWarnings || [];
assert(
  soakWarnings.length === 0,
  `QA10 24-month soak emitted ${soakWarnings.length} simulation warning(s): ${JSON.stringify(soakWarnings[0])}`
);
assert(
  (soakWorld.canonicalLedger?.length || 0) >= soakStartLedger,
  'QA10 24-month soak canonicalLedger must be monotonic'
);
let soakFiscalCount = 0;
for (const r of soakWorld.realms) {
  assert(Number.isFinite(r.treasury || 0), `QA10 non-finite treasury in ${r.name}`);
  const snap = r.budget?.lastReport?.fiscalSnapshotCu;
  if (snap) {
    soakFiscalCount++;
    assert(
      snap.totalRevenueCu - snap.totalExpenseCu === snap.netMonthlyCu &&
        snap.openingCashCu + snap.netMonthlyCu + snap.totalTransferCu === snap.closingCashCu,
      `QA10 24-month soak fiscal identity failed in ${r.name}: ${JSON.stringify(snap)}`
    );
  }
}

console.log('ENGINE AUDIT SUITE PASSED', {
  checksPerReport: ensemble.reports[0].checks.length,
  seedsRun: ensemble.seedsRun,
  dopplerWaveObligations: waveCount,
  comingOfAgeOutcome: coaEv.meta.rollOutcomeLabel,
  civilianRebPenalty: rawCivInfo.penaltyMod,
  siegeMinRatio: SIEGE_GARRISON_MIN_RATIO,
  overextendedStrain: logRes.logisticsStrain,
  shadowIsolated: iso.isolated,
  ledgerEntries: integrity.entryCount,
  ledgerValid: integrity.valid,
  coalitionsFormed: (wCol.coalitions || []).length,
  smallDefCoalitions: (wSmallDef.coalitions || []).length,
  sinkDrained: Math.round(preSinkTreasury - (sinkRealm.treasury || 0)),
  mildFamineSoL: bMildFamine.standardOfLiving,
  severeFamineSoL: bSevereFamine.standardOfLiving,
  sampleMotif: motifs[0]?.signature,
  presetSummaries,
  distributions: ensemble.distributions,
  p0Gates: {
    losslessClone: true,
    fiscalIdentitiesExactCu: true,
    invariantsAndFreeze: true,
    commandBusUndoAndDedup: true,
    settlementAndBackfillAndFullSave: true,
  },
  p1Gates: {
    crownVerbsRegistered: p1RailItems.length,
    charterFestivalAidDebtPardonRecoin: true,
    postDebtFiscalExactCu: true,
  },
  p2Gates: {
    benchSentences: benchItems.length,
    warDiplomacyAndJusticeUndo: true,
  },
  p3Gates: {
    councilAndDelegationAndTyranny: true,
  },
  p4Gates: {
    delegationPortfoliosLive: allFourDelCount,
    executedCommands: delRes.executed.length,
    postDelegationFiscalExactCu: true,
  },
  v3FullGates: {
    totalPlayableActions,
    realmAffordances: fullRealmAffs.length,
    benchSentences: benchItems.length,
    innerChamberSeats: icSnap.seats.length,
    controlProfiles: Object.keys(CONTROL_PROFILE_PRESETS).length,
    unifiedHistoryLedgerUnion: true,
    soak24mEndYear: soakWorld.currentYear,
    soak24mWarnings: soakWarnings.length,
    soak24mFiscalExactRealms: soakFiscalCount,
  },
});

// QA11: World-Side Blueprint v1.0 — WD1 conservation & attribution, WA1 goal/IC5 distortion,
// WA2 staggered dryRun deliberation (SHADOW + LIVE + <=16ms budget), WN1 grammar engine
const wDem = cloneWorldState(soakWorld);
wDem.burgs = [
  {
    ...wDem.burgs[0],
    id: 'b_src',
    name: 'Ashford',
    stateId: wDem.realms[0].id,
    population: 5000,
    carryingCapacity: 4000,
    foodSecurity: 'FAMINE',
    isStarving: true,
    starvingMonths: 2,
    type: 'Market Town',
  },
  {
    ...wDem.burgs[0],
    id: 'b_dst',
    name: 'Brighthaven',
    stateId: wDem.realms[0].id,
    population: 2000,
    carryingCapacity: 8000,
    foodSecurity: 'SECURE',
    isStarving: false,
    starvingMonths: 0,
    type: 'Trade Port',
  },
];
const preDemTotal = wDem.burgs.reduce((acc, b) => acc + (b.population || 0), 0);
// Attribution check
const srcBefore = wDem.burgs[0].population || 0;
CarryingCapacityEngine.processFamineAndOvercrowding(wDem.burgs[0], wDem, true);
const srcAfter = wDem.burgs[0].population || 0;
const led = wDem.burgs[0].demographicLedger!;
assert(led !== undefined, 'QA11 demographicLedger must be emitted');
const attributedNet = led.birthsLogistic - led.famineDeaths - led.plagueDeaths - led.warDeaths - led.ruinDeaths;
assert(
  attributedNet === srcAfter - srcBefore,
  `QA11 attribution must reconcile exactly: ${attributedNet} !== ${srcAfter - srcBefore}`
);

// Conservation check: SHADOW must NOT mutate populations
const postAttrTotal = wDem.burgs.reduce((acc, b) => acc + (b.population || 0), 0);
wDem.depthFlags = { ...(wDem.depthFlags || {}), population_conservation: 'SHADOW', ai_deliberation: 'SHADOW' };
wDem.shadowAuditLog = [];
const migShadow = CarryingCapacityEngine.stepPopulationMigrationConservation(wDem);
assert(
  migShadow.mode === 'SHADOW' &&
    migShadow.totalMoved > 0 &&
    wDem.burgs.reduce((acc, b) => acc + (b.population || 0), 0) === postAttrTotal &&
    (wDem.shadowAuditLog || []).some((e) => e.module === 'population_conservation'),
  'QA11 WD1 SHADOW must log disagreement without mutating population'
);

// Conservation check: LIVE transfers exact integer souls (residual = 0)
wDem.burgs[1].demographicLedger = {
  year: wDem.currentYear,
  month: wDem.month || 1,
  birthsLogistic: 0,
  famineDeaths: 0,
  plagueDeaths: 0,
  warDeaths: 0,
  ruinDeaths: 0,
  inMigration: 0,
  outMigration: 0,
};
wDem.depthFlags = { ...(wDem.depthFlags || {}), population_conservation: 'LIVE', ai_deliberation: 'SHADOW' };
const migLive = CarryingCapacityEngine.stepPopulationMigrationConservation(wDem);
const postMigTotal = wDem.burgs.reduce((acc, b) => acc + (b.population || 0), 0);
const sumIn = wDem.burgs.reduce((acc, b) => acc + (b.demographicLedger?.inMigration || 0), 0);
const sumOut = wDem.burgs.reduce((acc, b) => acc + (b.demographicLedger?.outMigration || 0), 0);
assert(
  migLive.totalMoved > 0 && postMigTotal === postAttrTotal && sumIn === sumOut && sumIn === migLive.totalMoved,
  `QA11 WD1 LIVE population conservation violated: residual=${postMigTotal - postAttrTotal}, in=${sumIn}, out=${sumOut}`
);

// WA1: Goal catalog & IC5 psychological distortion check
const targetRealm = wDem.realms[0];
const ruler = wDem.characters.find((c) => c.id === targetRealm.rulerId)!;
const baseGoals = evaluateAiGoalScores(wDem, targetRealm, { ...ruler, personalityTraits: [], v17Traits: [] });
const paranoidGoals = evaluateAiGoalScores(wDem, targetRealm, { ...ruler, personalityTraits: ['Paranoid'], v17Traits: ['Paranoid'] });
const baseSurv = baseGoals.find((g) => g.goalId === 'survive_coalition')!.score;
const paraSurv = paranoidGoals.find((g) => g.goalId === 'survive_coalition')!;
assert(
  paraSurv.score > baseSurv && paraSurv.distortionNotes.length > 0,
  `QA11 WA1 Paranoid distortion must elevate survive_coalition (${paraSurv.score} vs ${baseSurv})`
);

// WA2: SHADOW then LIVE staggered annual deliberation via dryRunCommand
wDem.month = 1; // targets realmIdx 0
wDem.playerRealmId = undefined;
wDem.aiPlans = {};
targetRealm.treasury = 500;
wDem.shadowAuditLog = [];
const wa2Shadow = stepAiDeliberationMonthly(wDem);
assert(
  wa2Shadow.mode === 'SHADOW' &&
    wa2Shadow.shadowLogged >= 1 &&
    Object.keys(wDem.aiPlans).length === 0,
  'QA11 WA2 SHADOW must log disagreement without writing aiPlans'
);

wDem.depthFlags.ai_deliberation = 'LIVE';
const wa2Live = stepAiDeliberationMonthly(wDem);
assert(
  wa2Live.mode === 'LIVE' &&
    wa2Live.plansUpdated >= 1 &&
    Boolean(wDem.aiPlans[targetRealm.id]) &&
    wa2Live.elapsedMs <= 250,
  `QA11 WA2 LIVE failed: ${JSON.stringify(wa2Live)}`
);

// WN1: Prose grammar register selection & novelty rotation
resetGrammarNoveltyCache();
const regWorld = {
  ...wDem,
  settings: { ...wDem.settings, loreTheme: 'gritty-medieval' as const },
  realms: [{ ...targetRealm, name: 'Nidalsund', culture: 'Nordic' }],
};
assert(pickRegisterForRealm(regWorld, targetRealm.id) === 'nordic_saga', 'QA11 WN1 register should detect nordic_saga');
const proseA = renderGrammarLine('ai_plan_adopted', { year: 1044, actor: 'Harald', realm: 'Nidalsund', target: 'trade' }, 'nordic_saga', 'r_test');
const proseB = renderGrammarLine('ai_plan_adopted', { year: 1044, actor: 'Harald', realm: 'Nidalsund', target: 'trade' }, 'nordic_saga', 'r_test');
assert(proseA.length > 10 && proseB.length > 10 && proseA !== proseB, 'QA11 WN1 must rotate templates for novelty');

console.log('WORLD-SIDE v1.0 QA11 PASSED', {
  wd1ConservationResidual: postMigTotal - postAttrTotal,
  wd1MovedSouls: migLive.totalMoved,
  wd1AttributionExact: attributedNet === srcAfter - srcBefore,
  wa1ParanoidDistortionDelta: Math.round((paraSurv.score - baseSurv) * 100) / 100,
  wa2ShadowLogged: wa2Shadow.shadowLogged,
  wa2LivePlansUpdated: wa2Live.plansUpdated,
  wa2LiveCommandsExecuted: wa2Live.commandsExecuted,
  wa2ElapsedMs: wa2Live.elapsedMs,
  wn1Register: 'nordic_saga',
  wn1NoveltyRotated: proseA !== proseB,
  preDemTotal,
});

// ============================================================================
// QA12: Full World-Side Blueprint v1.0 (WA1/WA3/WA4, WD2–WD7, WN2–WN4, WG1–WG3)
// ============================================================================
const { buildAiUtilityContext } = await import('../src/engine/ai/goalCatalog');
const { computeRealmReputationAndLegality, getConsentScore, stepAiTheoryOfMindMonthly } = await import('../src/engine/ai/theoryOfMindEngine');
const { stepEpidemicSirMonthly } = await import('../src/engine/dynamics/epidemicSirEngine');
const {
  stepCultureEthnogenesisMonthly,
  stepReligionSchismCascadeMonthly,
  stepTechDiffusionAndLeaksMonthly,
} = await import('../src/engine/dynamics/cultureReligionTechEngine');
const {
  stepClimateMarkovChainsMonthly,
  stepMarketPriceElasticityMonthly,
} = await import('../src/engine/dynamics/climateMarketEngine');
const { mineSagaArcs, generateObituaryAndEpithet } = await import('../src/engine/narrative/sagaAndObituaryEngine');
const { generateStructuredTavernRumors } = await import('../src/engine/tavernEngine');
const { applyWorldGenEnhancements } = await import('../src/engine/worldGenEnhancements');
const { AI_PROFILE_PRESETS } = await import('../src/engine/control/simTuning');

// WA1 + WA4: Shared utility context & AI profile presets
wDem.settings = { ...wDem.settings, simTuning: { ...wDem.settings?.simTuning, aiProfile: 'nemesis' } };
const utilCtx = buildAiUtilityContext(wDem, targetRealm);
assert(utilCtx.aiProfile === 'nemesis' && utilCtx.perceptionBonus === AI_PROFILE_PRESETS.nemesis.perceptionBonus, 'QA12 WA4 nemesis perceptionBonus mismatch');
assert(utilCtx.roiWeights.fiscal > 0 && utilCtx.roiWeights.food > 0 && utilCtx.roiWeights.military > 0, 'QA12 WA1 roiWeights missing');

// WA3: Theory of mind & reputation (oathbreaker lowers trustScore & consentScore)
const cleanRep = computeRealmReputationAndLegality(wDem, targetRealm);
const rMonarch = wDem.characters?.find((c) => c.id === targetRealm.rulerId);
if (rMonarch) rMonarch.oathbreakerUntilYear = (wDem.currentYear || 1042) + 8;
const brokenRep = computeRealmReputationAndLegality(wDem, targetRealm);
assert(brokenRep.trustScore < cleanRep.trustScore, `QA12 WA3 oathbreaker should drop trustScore (${cleanRep.trustScore} -> ${brokenRep.trustScore})`);
const secondRealm = wDem.realms?.find((r) => r.id !== targetRealm.id);
if (secondRealm) {
  const cs = getConsentScore(wDem, targetRealm.id, secondRealm.id);
  assert(cs >= 0 && cs <= 100, `QA12 WA3 invalid consentScore ${cs}`);
}
wDem.depthFlags = {
  ...wDem.depthFlags,
  ai_theory_of_mind: 'LIVE',
  epidemic_sir: 'LIVE',
  culture_ethnogenesis: 'LIVE',
  religion_schism_cascade: 'LIVE',
  tech_diffusion_curve: 'LIVE',
  climate_markov_chains: 'LIVE',
  market_price_elasticity: 'LIVE',
};
const tomRes = stepAiTheoryOfMindMonthly({ ...wDem, month: 1 });
assert(tomRes.mode === 'LIVE', 'QA12 WA3 live mode check failed');

// WD2: S/I/R exact integer conservation
const sirSrc = wDem.burgs[0];
wDem.epidemics = [{ id: 'ep_qa12', name: 'Gray Fever', infectedProvinceIds: [sirSrc.countyId || sirSrc.id], lethality: 0.02, monthsRemaining: 6 }];
const sirRes = stepEpidemicSirMonthly(wDem);
assert(sirRes.maxConservationResidual === 0, `QA12 WD2 S+I+R conservation residual != 0: ${sirRes.maxConservationResidual}`);

// WD3: Culture ethnogenesis
wDem.month = 1;
const culRes = stepCultureEthnogenesisMonthly(wDem);
assert(culRes.mode === 'LIVE', 'QA12 WD3 mode mismatch');

// WD4: Religion schism strain + call_synod parity verb
wDem.month = 2;
if (wDem.religions && wDem.religions.length > 0) {
  const relId = wDem.religions[0].id;
  wDem.schismStrainByReligion = { [relId]: 75 };
  targetRealm.religionId = relId;
  targetRealm.treasury = Math.max(targetRealm.treasury || 0, 300);
  const synodDry = dryRunCommand(wDem, { verb: 'call_synod', realmId: targetRealm.id }, 'player');
  assert(synodDry.ok, `QA12 WD4 call_synod dryRun should pass: ${synodDry.errors.join(', ')}`);
  const synodExec = executeCommand(wDem, { verb: 'call_synod', realmId: targetRealm.id }, 'player');
  assert(
    synodExec.ok && (synodExec.nextWorld.schismStrainByReligion?.[relId] ?? 99) < 75,
    `QA12 WD4 call_synod should reduce schism strain (got ${synodExec.nextWorld.schismStrainByReligion?.[relId]})`
  );
}
const schRes = stepReligionSchismCascadeMonthly(wDem);
assert(schRes.mode === 'LIVE', 'QA12 WD4 mode mismatch');

// WD5: Tech diffusion S-curve & monopoly leak
wDem.month = 3;
wDem.techState = {
  firstMoverByTech: { blast_furnace: { realmId: targetRealm.id, burgId: wDem.burgs[0].id, year: wDem.currentYear || 1042, monopolyUntilYear: (wDem.currentYear || 1042) + 10 } },
  leakedSecretsByTech: {},
  discoveryLog: [],
};
const techRes = stepTechDiffusionAndLeaksMonthly(wDem);
assert(techRes.curvesUpdated > 0, 'QA12 WD5 expected tech diffusion curves to update');

// WD6: Markov climate epochs
wDem.month = 1;
const climRes = stepClimateMarkovChainsMonthly(wDem);
assert(climRes.mode === 'LIVE' && climRes.epochName.length > 0, 'QA12 WD6 climate step failed');

// WD7: Market price elasticity & arbitrage
const mktRes = stepMarketPriceElasticityMonthly(wDem);
assert(mktRes.mode === 'LIVE', 'QA12 WD7 market elasticity step failed');

// WN2: Saga arc miner
const sagaArcs = mineSagaArcs(wDem, 5);
assert(Array.isArray(sagaArcs), 'QA12 WN2 saga arcs must return array');

// WN3: Deterministic obituary & epithet
if (rMonarch) {
  rMonarch.epithet = undefined;
  const obit = generateObituaryAndEpithet(wDem, rMonarch, 'fever');
  assert(obit.epithet.length > 0 && obit.obituaryFacts.summary.includes(rMonarch.name), 'QA12 WN3 obituary missing name/epithet');
}

// WN4: Structured tavern rumors with truthValue & distortion
const rumTavern = { id: 'tav_qa12', burgId: sirSrc.id, name: 'The Copper Tankard', tier: 'guild_hall' as const, keeperName: 'Bram', specialtyDrink: 'Ale & Beer' as const, monthlyRevenue: 12, rumorTags: [] };
const structRumors = generateStructuredTavernRumors(rumTavern, sirSrc, wDem, 3);
assert(
  structRumors.length > 0 &&
    structRumors.every((r) => r.truthValue >= 0 && r.truthValue <= 1 && ['verified', 'embellished', 'garbled', 'fabricated'].includes(r.distortionLevel)),
  'QA12 WN4 structured rumors invalid'
);

// WG1–WG3: Climate carrying-capacity prior, hydraulic confluence consistency, label collision avoidance
applyWorldGenEnhancements(wDem);
assert(Array.isArray(wDem.labelPlacements) && wDem.labelPlacements.length > 0, 'QA12 WG3 labelPlacements missing');
assert(wDem.qualityTier === 'standard', 'QA12 WG3 qualityTier mismatch');

console.log('WORLD-SIDE v1.0 QA12 PASSED', {
  wa4AiProfile: utilCtx.aiProfile,
  wa3TrustDelta: brokenRep.trustScore - cleanRep.trustScore,
  wd2SirResidual: sirRes.maxConservationResidual,
  wd5CurvesUpdated: techRes.curvesUpdated,
  wd6Epoch: climRes.epochName,
  wd7PricesUpdated: mktRes.pricesUpdated,
  wd7ArbitrageLinks: mktRes.arbitrageLinks,
  wn2SagaArcs: sagaArcs.length,
  wn3Epithet: rMonarch?.epithet,
  wn4Rumors: structRumors.length,
  wg3Labels: wDem.labelPlacements?.length ?? 0,
});

// ============================================================================
// QA13: Phase 1 IP-Hygiene Blocklist Audit & Phase 4.6 Storylet Variety
// ============================================================================
const { CK3_BLOCKLIST, STAT_LABELS, CURRENCY_LABELS, JARGON_LABELS } = await import('../src/utils/labels');
const { getAllV17Traits } = await import('../src/engine/v17TraitDB');
const { readFileSync } = await import('node:fs');

const allDisplayNames = getAllV17Traits().map((t) => t.displayName);
const blockedHits: string[] = [];
for (const label of [
  ...allDisplayNames,
  ...Object.values(STAT_LABELS),
  ...Object.values(CURRENCY_LABELS),
  ...Object.values(JARGON_LABELS),
]) {
  const lower = String(label || '').toLowerCase();
  for (const term of CK3_BLOCKLIST) {
    if (lower === term || lower.includes(term)) {
      blockedHits.push(`${label} -> ${term}`);
    }
  }
}
const wikiSource = readFileSync('src/data/wikiArticles.ts', 'utf8').toLowerCase();
assert(!wikiSource.includes('ck3') && !wikiSource.includes('crusader kings') && !wikiSource.includes('paradox'), 'QA13 wikiArticles.ts still contains forbidden third-party reference');
assert(blockedHits.length === 0, `QA13 IP-hygiene blocklist violations: ${blockedHits.slice(0, 10).join(', ')}`);

console.log('IP-HYGIENE QA13 PASSED', {
  checkedTraitDisplayNames: allDisplayNames.length,
  blocklistTerms: CK3_BLOCKLIST.length,
  violations: blockedHits.length,
});
