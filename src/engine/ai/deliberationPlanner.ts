// src/engine/ai/deliberationPlanner.ts
// WA2: Staggered annual AI deliberation planner (Goal → Plan → Command).
// Looks ahead via the exact player dryRunCommand math path (Law 2 & Law 6 Symmetric Minds),
// gates execution through Law 8 DepthFlags (OFF → SHADOW → LIVE), and emits bus commands
// with source: 'ai' for full validator parity.

import type { Realm, WorldState } from '../../types/world';
import { appendToLedger } from '../canonicalLedgerEngine';
import {
  createCommandEnvelope,
  dryRunCommand,
  resolvePlayerCommandQueue,
  type PlayerCommandAction,
} from '../control/commandBus';
import { getDepthFlag, recordShadowDisagreement } from '../proceduralDepthCore';
import { pickRegisterForRealm, renderGrammarLine } from '../narrative/proseGrammarEngine';
import { AI_GOAL_CATALOG, buildAiUtilityContext, evaluateAiGoalScores, type AiGoalId } from './goalCatalog';

export interface AiPlanStep {
  cmd: PlayerCommandAction;
  earliestYear: number;
  done: boolean;
}

export interface AiPlan {
  realmId: string;
  goalId: AiGoalId;
  horizonYears: number;
  steps: AiPlanStep[];
  replanTriggers: string[];
  distortionNotes?: string[];
  lastEvaluatedYear: number;
}

export interface DeliberationTickSummary {
  mode: 'OFF' | 'SHADOW' | 'LIVE';
  evaluatedRealms: string[];
  plansUpdated: number;
  commandsExecuted: number;
  shadowLogged: number;
  elapsedMs: number;
}

const MAX_CANDIDATES_K = 8;

function isPlayerRealm(world: WorldState, realm: Realm): boolean {
  return Boolean(world.playerRealmId && realm.id === world.playerRealmId);
}

function shouldReplan(plan: AiPlan | undefined, world: WorldState, realm: Realm): boolean {
  if (!plan) return true;
  const curYear = world.currentYear || 1042;
  if (curYear - plan.lastEvaluatedYear >= Math.max(1, plan.horizonYears)) return true;
  if (plan.steps.every((s) => s.done)) return true;
  const atWar = (world.activeWars || []).some(
    (w) => w.attackerRealmId === realm.id || w.defenderRealmId === realm.id
  );
  if (atWar && plan.goalId !== 'survive_coalition' && plan.goalId !== 'break_rival') return true;
  return false;
}

function buildCandidatesForGoal(world: WorldState, realm: Realm, goalId: AiGoalId): PlayerCommandAction[] {
  const spec = AI_GOAL_CATALOG[goalId];
  const verbs = [...spec.preferredVerbs];
  const relId = realm.religionId || realm.religion;
  const strain = relId ? world.schismStrainByReligion?.[relId] || 0 : 0;
  if (strain >= 55 && !verbs.includes('call_synod')) {
    verbs.unshift('call_synod');
  }
  return verbs.slice(0, MAX_CANDIDATES_K).map((verb) => ({ verb, realmId: realm.id }) as PlayerCommandAction);
}

/**
 * Evaluates top-K candidate decrees via `dryRunCommand` (the exact player preview path)
 * and compiles a multi-year `AiPlan`.
 */
export function deliberateRealmPlan(world: WorldState, realm: Realm): {
  plan: AiPlan;
  bestScore: number;
  topAction?: PlayerCommandAction;
} {
  const monarch = world.characters?.find((c) => c.id === realm.rulerId && c.isAlive !== false);
  const utilCtx = buildAiUtilityContext(world, realm, { monarch });
  const rankedGoals = evaluateAiGoalScores(world, realm, monarch);
  const topGoal = rankedGoals[0];
  const spec = AI_GOAL_CATALOG[topGoal.goalId];
  const curYear = world.currentYear || 1042;

  const candidates = buildCandidatesForGoal(world, realm, topGoal.goalId);
  const scored: Array<{ cmd: PlayerCommandAction; score: number }> = [];

  for (const cmd of candidates) {
    const preview = dryRunCommand(world, cmd, 'ai');
    if (!preview.ok) continue;
    let util = 1.0;
    for (const p of preview.previews) {
      if (p.tone === 'positive') util += 0.6;
      else if (p.tone === 'negative') util -= 0.25;
    }
    scored.push({ cmd, score: Math.round(util * utilCtx.utilityConfidence * 100) / 100 });
  }

  scored.sort((a, b) => b.score - a.score);
  const steps: AiPlanStep[] = scored.slice(0, 3).map((s, idx) => ({
    cmd: s.cmd,
    earliestYear: curYear + idx,
    done: false,
  }));

  const plan: AiPlan = {
    realmId: realm.id,
    goalId: topGoal.goalId,
    horizonYears: Math.max(2, spec.defaultHorizonYears + utilCtx.horizonBonusYears),
    steps,
    replanTriggers: ['ruler_death', 'war_declared_on_me', 'treasury_runway<6', 'goal_complete'],
    distortionNotes: topGoal.distortionNotes.length > 0 ? topGoal.distortionNotes : undefined,
    lastEvaluatedYear: curYear,
  };

  return {
    plan,
    bestScore: scored[0]?.score ?? 0,
    topAction: scored[0]?.cmd,
  };
}

/**
 * Staggered monthly deliberation hook (`realmIdx % 12 === (month - 1) % 12`).
 * Worst-case budget: 1 realm/month × K=8 candidates × ≤2ms = ≤16ms.
 */
export function stepAiDeliberationMonthly(world: WorldState): DeliberationTickSummary {
  const t0 = Date.now();
  const mode = getDepthFlag(world, 'ai_deliberation');
  if (mode === 'OFF') {
    return {
      mode,
      evaluatedRealms: [],
      plansUpdated: 0,
      commandsExecuted: 0,
      shadowLogged: 0,
      elapsedMs: Date.now() - t0,
    };
  }

  const realms = world.realms || [];
  const monthIdx0 = ((Math.max(1, world.month || 1) - 1) % 12);
  const curYear = world.currentYear || 1042;
  const evaluatedRealms: string[] = [];
  let plansUpdated = 0;
  let commandsExecuted = 0;
  let shadowLogged = 0;

  for (let i = 0; i < realms.length; i++) {
    const realm = realms[i];
    if (isPlayerRealm(world, realm) || realm.lockedFromAutoSim) continue;
    // Stagger annual deliberation across 12 months so max 1 realm deliberates per tick
    if (i % 12 !== monthIdx0) continue;

    evaluatedRealms.push(realm.id);
    const existing = world.aiPlans?.[realm.id] as AiPlan | undefined;
    let activePlan = existing;

    if (shouldReplan(existing, world, realm)) {
      const { plan, bestScore, topAction } = deliberateRealmPlan(world, realm);

      if (mode === 'SHADOW') {
        recordShadowDisagreement(world, {
          module: 'ai_deliberation',
          tick: (curYear * 12) + monthIdx0,
          year: curYear,
          entityId: realm.id,
          seam: `plan:${plan.goalId}`,
          baseline: 0,
          proposed: bestScore,
          delta: bestScore,
          note: topAction ? `Would pursue ${plan.goalId} via ${topAction.verb}` : `No affordable step for ${plan.goalId}`,
        });
        shadowLogged++;
        continue;
      }

      if (!world.aiPlans) world.aiPlans = {};
      world.aiPlans[realm.id] = plan as NonNullable<WorldState['aiPlans']>[string];
      activePlan = plan;
      plansUpdated++;

      const monarch = world.characters?.find((c) => c.id === realm.rulerId && c.isAlive !== false);
      const register = pickRegisterForRealm(world, realm.id);
      const prose = renderGrammarLine(
        'ai_plan_adopted',
        {
          year: curYear,
          actor: monarch?.name || 'The Crown',
          realm: realm.name,
          target: AI_GOAL_CATALOG[plan.goalId].label.toLowerCase(),
        },
        register,
        realm.id
      );
      appendToLedger(world, {
        id: `hist_ai_plan_${curYear}_${realm.id}_${plan.goalId}`,
        year: curYear,
        month: world.month || 1,
        category: 'Diplomacy',
        title: `${realm.name} Sets Strategic Course`,
        description: `${prose}${plan.distortionNotes?.length ? ` (${plan.distortionNotes.join('; ')})` : ''}`,
        realmId: realm.id,
        primaryActorId: monarch?.id,
        sourceSystem: 'ai_deliberation',
        severity: 'minor',
      });
    }

    if (mode === 'LIVE' && activePlan) {
      const due = activePlan.steps.find((s) => !s.done && s.earliestYear <= curYear);
      if (due) {
        const env = createCommandEnvelope(world, due.cmd, 'ai');
        const res = resolvePlayerCommandQueue(world, [env]);
        due.done = true;
        commandsExecuted += res.executed.length;
      }
    }
  }

  return {
    mode,
    evaluatedRealms,
    plansUpdated,
    commandsExecuted,
    shadowLogged,
    elapsedMs: Date.now() - t0,
  };
}
