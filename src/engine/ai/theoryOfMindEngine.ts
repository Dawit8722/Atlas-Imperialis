// src/engine/ai/theoryOfMindEngine.ts
// WA3: Ledger-derived reputation & trust (oathbreaker/trucebreaker/sentence legality)
// feeding consentScore, plus spy-gated rival mind models scaled by WA4 aiProfile perceptionBonus.

import type { Realm, WorldState } from '../../types/world';
import { getDepthFlag, recordShadowDisagreement } from '../proceduralDepthCore';
import { getAiProfileMeta } from '../control/simTuning';
import { queryLedger } from '../canonicalLedgerEngine';
import { computeCharacterStats } from '../fantasyTables';

export interface PerceivedRivalModel {
  targetRealmId: string;
  confidence: number;
  assessedThreat: number;
  spyGated: boolean;
}

export interface RealmMindModel {
  realmId: string;
  trustScore: number; // 0..100
  oathbreakerPenalty: number;
  trucebreakerPenalty: number;
  justiceLegalityScore: number; // 0..100
  perceivedThreats: Record<string, PerceivedRivalModel>;
  lastUpdatedYear: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function computeRealmReputationAndLegality(
  world: WorldState,
  realm: Realm
): {
  trustScore: number;
  oathbreakerPenalty: number;
  trucebreakerPenalty: number;
  justiceLegalityScore: number;
} {
  const curYear = world.currentYear || 1042;
  const monarch = world.characters?.find((c) => c.id === realm.rulerId && c.isAlive !== false);
  const oathYearsLeft = monarch?.oathbreakerUntilYear ? Math.max(0, monarch.oathbreakerUntilYear - curYear) : 0;
  const truceYearsLeft = monarch?.trucebreakerUntilYear ? Math.max(0, monarch.trucebreakerUntilYear - curYear) : 0;

  const oathbreakerPenalty = Math.min(45, oathYearsLeft > 0 ? 22 + oathYearsLeft * 2 : 0);
  const trucebreakerPenalty = Math.min(40, truceYearsLeft > 0 ? 20 + truceYearsLeft * 2 : 0);

  // Inspect recent canonical ledger justice entries for legality vs arbitrary tyranny
  const recentJustice = queryLedger(world, {
    realmId: realm.id,
    category: 'Justice & Trials',
    minYear: curYear - 15,
    limit: 24,
  });
  let lawfulCount = 0;
  let harshCount = 0;
  for (const entry of recentJustice) {
    const txt = `${entry.title} ${entry.description}`.toLowerCase();
    if (/acquitt|pardon|commut|lawful|assize|fair|release/.test(txt)) lawfulCount++;
    if (/execut|tyran|attaind|confiscat|tortur|arbitrary|banish/.test(txt)) harshCount++;
  }
  const tyranny = realm.tyranny || 0;
  const justiceLegalityScore = Math.round(
    clamp(70 + lawfulCount * 4 - harshCount * 6 - tyranny * 0.45, 5, 100)
  );

  const trustScore = Math.round(
    clamp(
      72 + (justiceLegalityScore - 60) * 0.35 - oathbreakerPenalty - trucebreakerPenalty,
      0,
      100
    )
  );

  return {
    trustScore,
    oathbreakerPenalty,
    trucebreakerPenalty,
    justiceLegalityScore,
  };
}

/**
 * Evaluates how much diplomatic/court consent `targetRealmId` extends to `actorRealmId` (0..100).
 * Incorporates WA3 ledger-derived trustScore and oathbreaker/trucebreaker reputation.
 */
export function getConsentScore(
  world: WorldState,
  actorRealmId: string,
  targetRealmId: string
): number {
  const actor = world.realms?.find((r) => r.id === actorRealmId);
  const target = world.realms?.find((r) => r.id === targetRealmId);
  if (!actor || !target) return 50;

  const rep =
    world.reputationAndMindModels?.[actorRealmId] ??
    computeRealmReputationAndLegality(world, actor);
  let score = 45 + (rep.trustScore - 50) * 0.55;
  if ((target.alliedRealmIds || []).includes(actor.id)) score += 20;
  if ((target.tradePactRealmIds || []).includes(actor.id)) score += 8;
  if ((target.enemyRealmIds || []).includes(actor.id)) score -= 35;
  const ae = world.aggressiveExpansion?.[actor.id]?.[target.id] || 0;
  score -= Math.min(30, ae * 0.5);
  return Math.round(clamp(score, 0, 100));
}

export function evaluateRivalMindModel(
  world: WorldState,
  observer: Realm,
  rival: Realm
): PerceivedRivalModel {
  const aiMeta = getAiProfileMeta(world);
  const observerRuler = world.characters?.find((c) => c.id === observer.rulerId && c.isAlive !== false);
  const spymaster = world.characters?.find(
    (c) => c.isAlive !== false && c.realmId === observer.id && c.role === 'Spymaster'
  );
  const intrigue = Math.max(
    observerRuler ? computeCharacterStats(observerRuler).intrigue : 5,
    spymaster ? computeCharacterStats(spymaster).intrigue : 5
  );
  const hasSpyNetwork =
    (observer.tradePactRealmIds || []).includes(rival.id) ||
    (spymaster ? computeCharacterStats(spymaster).intrigue : 0) >= 11;
  const rawConfidence = 0.42 + intrigue / 40 + (hasSpyNetwork ? 0.16 : 0) + aiMeta.perceptionBonus;
  const confidence = Math.round(clamp(rawConfidence, 0.25, 0.98) * 100) / 100;

  const rivalArmies = (world.armies || []).filter(
    (a) => a.attackerId === rival.id || a.defenderId === rival.id
  );
  const rivalPop = (world.burgs || [])
    .filter((b) => b.stateId === rival.id)
    .reduce((s, b) => s + (b.population || 0), 0);
  const observerPop = (world.burgs || [])
    .filter((b) => b.stateId === observer.id)
    .reduce((s, b) => s + (b.population || 0), 0);
  const rivalStrength =
    rivalArmies.reduce((s, a) => s + (a.strength || 0), 0) +
    Math.round(rivalPop * 0.05) +
    (rival.treasury || 0) * 1.5;
  const observerStrength = Math.max(
    500,
    Math.round(observerPop * 0.05) + (observer.treasury || 0) * 1.5
  );
  const trueThreat = clamp((rivalStrength / observerStrength) * 50, 5, 100);
  const rivalRep = computeRealmReputationAndLegality(world, rival);
  const reputationRisk = (100 - rivalRep.trustScore) * 0.25;

  // Spy-gated perception: lower confidence softens & introduces bounded estimation error
  const spyGated = confidence < 0.72;
  const detNoise =
    spyGated
      ? ((((observer.id.length * 13 + rival.id.length * 7 + (world.currentYear || 1042)) % 17) - 8) *
          (1 - confidence) *
          2.2)
      : 0;
  const assessedThreat = Math.round(clamp(trueThreat + reputationRisk + detNoise, 0, 100));

  return {
    targetRealmId: rival.id,
    confidence,
    assessedThreat,
    spyGated,
  };
}

export function stepAiTheoryOfMindMonthly(world: WorldState): {
  mode: 'OFF' | 'SHADOW' | 'LIVE';
  modelsUpdated: number;
  shadowLogged: number;
} {
  const mode = getDepthFlag(world, 'ai_theory_of_mind');
  if (mode === 'OFF') return { mode, modelsUpdated: 0, shadowLogged: 0 };

  const realms = world.realms || [];
  if (realms.length === 0) return { mode, modelsUpdated: 0, shadowLogged: 0 };

  const curYear = world.currentYear || 1042;
  const monthIdx = Math.max(1, world.month || 1);
  let modelsUpdated = 0;
  let shadowLogged = 0;

  for (let i = 0; i < realms.length; i++) {
    // Stagger across 6 months for cheap O(N) updates
    if (i % 6 !== (monthIdx - 1) % 6) continue;
    const realm = realms[i];
    const rep = computeRealmReputationAndLegality(world, realm);
    const perceivedThreats: Record<string, PerceivedRivalModel> = {};
    for (const other of realms) {
      if (other.id === realm.id) continue;
      perceivedThreats[other.id] = evaluateRivalMindModel(world, realm, other);
    }

    if (mode === 'SHADOW') {
      recordShadowDisagreement(world, {
        module: 'ai_theory_of_mind',
        tick: curYear * 12 + monthIdx,
        year: curYear,
        entityId: realm.id,
        seam: 'trustScore',
        baseline: 50,
        proposed: rep.trustScore,
        delta: rep.trustScore - 50,
        note: `oath=${rep.oathbreakerPenalty},truce=${rep.trucebreakerPenalty},legal=${rep.justiceLegalityScore}`,
      });
      shadowLogged++;
      continue;
    }

    if (!world.reputationAndMindModels) world.reputationAndMindModels = {};
    world.reputationAndMindModels[realm.id] = {
      realmId: realm.id,
      ...rep,
      perceivedThreats,
      lastUpdatedYear: curYear,
    };
    modelsUpdated++;
  }

  return { mode, modelsUpdated, shadowLogged };
}
