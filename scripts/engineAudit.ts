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
});
