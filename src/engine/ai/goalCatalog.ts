// src/engine/ai/goalCatalog.ts
// WA1: Moddable AI goal taxonomy, archetype weight vectors, IC5 psychological distortion,
// and shared UtilityContext for unified reactive & deliberative decision-making.

import type { Character, Realm, WorldState } from '../../types/world';
import { getArchetypeBehavioralProfile } from '../characterStandingEngine';
import { collectAllCharacterTraits } from '../v17GrandStrategyEngine';
import { getAiProfileMeta, type AiProfileId } from '../control/simTuning';

export type AiGoalId =
  | 'secure_succession'
  | 'expand_dejure'
  | 'break_rival'
  | 'survive_coalition'
  | 'enrich_crown'
  | 'hegemonize_trade'
  | 'reform_faith'
  | 'recover_from_ruin';

export interface AiGoalSpec {
  id: AiGoalId;
  label: string;
  baseWeight: number;
  defaultHorizonYears: number;
  preferredVerbs: readonly string[];
}

export const AI_GOAL_CATALOG: Record<AiGoalId, AiGoalSpec> = {
  secure_succession: {
    id: 'secure_succession',
    label: 'Secure Succession & Realm Peace',
    baseWeight: 0.9,
    defaultHorizonYears: 5,
    preferredVerbs: ['designate_crown_heir', 'issue_royal_assizes', 'convene_royal_council', 'proclaim_royal_progress'],
  },
  expand_dejure: {
    id: 'expand_dejure',
    label: 'Expand Royal Reach & Arms',
    baseWeight: 0.75,
    defaultHorizonYears: 6,
    preferredVerbs: ['conscript_royal_levies', 'expand_royal_armory', 'establish_march_garrison', 'fortify_border_holding'],
  },
  break_rival: {
    id: 'break_rival',
    label: 'Break Strategic Rival',
    baseWeight: 0.7,
    defaultHorizonYears: 5,
    preferredVerbs: ['denounce_rival_crown', 'bribe_rival_captain', 'conscript_royal_levies', 'drill_standing_guard'],
  },
  survive_coalition: {
    id: 'survive_coalition',
    label: 'Survive External & Internal Threat',
    baseWeight: 0.95,
    defaultHorizonYears: 3,
    preferredVerbs: ['propose_defensive_alliance', 'fortify_border_holding', 'offer_truce_settlement', 'fund_spy_network'],
  },
  enrich_crown: {
    id: 'enrich_crown',
    label: 'Enrich the Crown Fisc',
    baseWeight: 0.85,
    defaultHorizonYears: 6,
    preferredVerbs: ['audit_customs_houses', 'service_domestic_debt', 'reform_land_cadastre', 'charter_royal_mint'],
  },
  hegemonize_trade: {
    id: 'hegemonize_trade',
    label: 'Hegemonize Commerce & Charter Ports',
    baseWeight: 0.75,
    defaultHorizonYears: 7,
    preferredVerbs: ['propose_trade_pact', 'grant_freeport_status', 'open_royal_exchange', 'subsidize_guild_hall'],
  },
  reform_faith: {
    id: 'reform_faith',
    label: 'Patronize Faith & Learning',
    baseWeight: 0.6,
    defaultHorizonYears: 8,
    preferredVerbs: ['endow_royal_abbey', 'commission_cathedral_works', 'proclaim_day_of_prayer', 'patronize_royal_academy'],
  },
  recover_from_ruin: {
    id: 'recover_from_ruin',
    label: 'Recover from Famine, Debt & Unrest',
    baseWeight: 1.0,
    defaultHorizonYears: 4,
    preferredVerbs: ['fund_granary_reserves', 'issue_royal_assizes', 'grant_estate_charter', 'proclaim_royal_pardon'],
  },
};

export interface AiGoalScore {
  goalId: AiGoalId;
  score: number;
  distortionNotes: string[];
}

export interface UtilityContext {
  realmId: string;
  treasury: number;
  debtOwed: number;
  avgUnrest: number;
  maxUnrest: number;
  isAtWar: boolean;
  hasFamine: boolean;
  tyranny: number;
  activePacts: number;
  activeAllies: number;
  enemyCount: number;
  needsRecovery: boolean;
  needsCash: boolean;
  needsDefense: boolean;
  needsLegitimacy: boolean;
  warDesireMult: number;
  riskAppetite: number;
  /** WA4: Active documented AI fairness preset. */
  aiProfile: AiProfileId;
  perceptionBonus: number;
  horizonBonusYears: number;
  utilityConfidence: number;
  /** Unified ROI weights consumed across the ~12 reactive greedy domain scorers. */
  roiWeights: {
    food: number;
    military: number;
    trade: number;
    fiscal: number;
    civic: number;
    diplomacy: number;
  };
}

export function buildAiUtilityContext(
  world: WorldState,
  realm: Realm,
  preindexed?: { realmBurgs?: typeof world.burgs; monarch?: Character; isAtWar?: boolean }
): UtilityContext {
  const realmBurgs = preindexed?.realmBurgs ?? (world.burgs || []).filter((b) => b.stateId === realm.id);
  const monarch = preindexed?.monarch ?? world.characters?.find((c) => c.id === realm.rulerId && c.isAlive !== false);
  const arch = getArchetypeBehavioralProfile(monarch?.aiArchetype);
  const aiMeta = getAiProfileMeta(world);
  const unrestSum = realmBurgs.reduce((acc, b) => acc + (b.unrest || 0), 0);
  const maxUnrest = realmBurgs.reduce((m, b) => Math.max(m, b.unrest || 0), 0);
  const avgUnrest = realmBurgs.length > 0 ? unrestSum / realmBurgs.length : 0;
  const hasFamine = realmBurgs.some((b) => b.foodSecurity === 'FAMINE' || b.isStarving);
  const isAtWar =
    preindexed?.isAtWar ??
    (world.activeWars || []).some(
      (w) => w.attackerRealmId === realm.id || w.defenderRealmId === realm.id
    );
  const treasury = realm.treasury || 0;
  const debtOwed = realm.budget?.domesticDebtOwed || 0;
  const tyranny = realm.tyranny || 0;
  const needsRecovery = hasFamine || avgUnrest >= 42 || maxUnrest >= 65;
  const needsCash = treasury < 120 || debtOwed > treasury * 0.8;
  const needsDefense = isAtWar || (realm.enemyRealmIds?.length || 0) >= 2;
  const needsLegitimacy = tyranny >= 35 || (monarch?.prestige || 100) < 90;
  const warDesireMult = arch.warDesireMult ?? 1.0;
  const riskAppetite = Math.max(
    0.3,
    Math.min(1.8, warDesireMult * (1 - Math.min(0.45, (monarch?.stress || 0) / 500)))
  );

  return {
    realmId: realm.id,
    treasury,
    debtOwed,
    avgUnrest,
    maxUnrest,
    isAtWar,
    hasFamine,
    tyranny,
    activePacts: realm.tradePactRealmIds?.length || 0,
    activeAllies: realm.alliedRealmIds?.length || 0,
    enemyCount: realm.enemyRealmIds?.length || 0,
    needsRecovery,
    needsCash,
    needsDefense,
    needsLegitimacy,
    warDesireMult,
    riskAppetite,
    aiProfile: aiMeta.id,
    perceptionBonus: aiMeta.perceptionBonus,
    horizonBonusYears: aiMeta.horizonBonusYears,
    utilityConfidence: aiMeta.utilityConfidence,
    roiWeights: {
      food: hasFamine ? 1.45 : avgUnrest >= 30 ? 1.15 : 1.0,
      military: isAtWar ? 1.4 : needsDefense ? 1.2 : 0.95,
      trade: isAtWar ? 0.8 : treasury >= 140 ? 1.2 : 1.0,
      fiscal: needsCash ? 1.4 : debtOwed > 0 ? 1.2 : 1.0,
      civic: needsLegitimacy ? 1.25 : 1.0,
      diplomacy: needsDefense || needsLegitimacy ? 1.2 : 1.0,
    },
  };
}

/**
 * Evaluates all 8 strategic AI goals for a realm using the shared UtilityContext
 * and IC5 trait / stress psychological distortion modifiers (Law 6: Symmetric Minds).
 */
export function evaluateAiGoalScores(
  world: WorldState,
  realm: Realm,
  ruler?: Character
): AiGoalScore[] {
  const ctx = buildAiUtilityContext(world, realm);
  const monarch = ruler || world.characters?.find((c) => c.id === realm.rulerId && c.isAlive !== false);
  const traits = monarch ? new Set(collectAllCharacterTraits(monarch)) : new Set<string>();
  const stress = monarch?.stress || 0;
  const aiAggressionMult = world.settings?.simTuning?.aiAggressionMult ?? 1.0;

  const scores: AiGoalScore[] = [];

  for (const spec of Object.values(AI_GOAL_CATALOG)) {
    let score = spec.baseWeight;
    const notes: string[] = [];

    switch (spec.id) {
      case 'recover_from_ruin':
        if (ctx.hasFamine) {
          score += 1.4;
          notes.push('active famine crisis');
        }
        if (ctx.avgUnrest >= 35) score += (ctx.avgUnrest - 30) * 0.025;
        if (ctx.maxUnrest >= 65) score += 0.5;
        break;
      case 'survive_coalition':
        if (ctx.isAtWar) score += 0.9;
        if (ctx.enemyCount >= 2) score += 0.55;
        if (traits.has('Paranoid')) {
          score += 0.65;
          notes.push('Paranoid distortion: overweights external & plot threats');
        }
        if (stress >= 120) {
          score += 0.35;
          notes.push('High stress biases toward defensive caution');
        }
        break;
      case 'enrich_crown':
        if (ctx.needsCash) score += 0.95;
        if (ctx.debtOwed > 0) score += Math.min(0.65, ctx.debtOwed / 250);
        if (traits.has('Greedy') || traits.has('Diligent')) {
          score += 0.45;
          notes.push('Stewardship/avarice trait raises fiscal ambition');
        }
        break;
      case 'hegemonize_trade':
        if (!ctx.isAtWar && ctx.treasury >= 140) score += 0.5;
        if (ctx.activePacts < 2) score += 0.3;
        if (traits.has('Greedy') || traits.has('Gregarious')) score += 0.3;
        break;
      case 'expand_dejure':
        score *= ctx.warDesireMult * aiAggressionMult;
        if (ctx.treasury >= 250 && !ctx.needsRecovery) score += 0.4;
        if (traits.has('Ambitious') || traits.has('Brave')) {
          score += 0.45;
          notes.push('Ambition boosts expansionist horizon');
        }
        if (traits.has('Content') || traits.has('Craven')) score -= 0.45;
        break;
      case 'break_rival':
        score *= ctx.warDesireMult * aiAggressionMult;
        if (ctx.enemyCount > 0) score += 0.55;
        if (traits.has('Vengeful') || traits.has('Wrathful')) {
          score += 0.5;
          notes.push('Vengeful/Wrathful trait amplifies rival fixation');
        }
        break;
      case 'secure_succession':
        if (ctx.needsLegitimacy) score += 0.7;
        if (monarch && (monarch.age || 30) >= 50) score += 0.55;
        if (traits.has('Just') || traits.has('Patient')) score += 0.25;
        break;
      case 'reform_faith':
        if (traits.has('Zealous')) {
          score += 0.75;
          notes.push('Zealous devotion prioritizes faith patronage');
        }
        if (traits.has('Cynical')) score -= 0.4;
        if (ctx.treasury >= 220 && !ctx.isAtWar) score += 0.2;
        break;
    }

    scores.push({
      goalId: spec.id,
      score: Math.round(Math.max(0.05, score) * 1000) / 1000,
      distortionNotes: notes,
    });
  }

  scores.sort((a, b) => b.score - a.score || a.goalId.localeCompare(b.goalId));
  return scores;
}
