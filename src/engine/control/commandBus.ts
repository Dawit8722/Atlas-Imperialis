// src/engine/control/commandBus.ts
// C-core: Immer-backed Command Bus with dryRun previews, inverse-patch undo,
// shared invariant parity, idempotency keys, and two live P0 verbs.

import { applyPatches, enablePatches, produce, produceWithPatches, setAutoFreeze, type Patch } from 'immer';
import type {
  ExecutionMethod,
  JudicialSentenceType,
  TaxPolicy,
  WorldState,
} from '../../types/world';
import { appendToLedger } from '../canonicalLedgerEngine';
import {
  ensureRealmBudget,
  recoinCurrency,
  recordRealmBudgetExtra,
  recordRealmJournalEntry,
} from '../economyEngine';
import { checkVerbInvariants, computeCommandEventKey } from './invariantRegistry';
import { clearOccupationForBelligerents } from '../warfareEngine';
import { isExpandedVerb, runExpandedAction, type ExpandedVerbAction } from './expandedVerbs';

enablePatches();
setAutoFreeze(false);

export type CommandSource = 'player' | `minister:${string}` | 'ai';

export interface GateRequirement {
  id: string;
  label: string;
  satisfied: boolean;
  costLabel?: string;
}

export type PlayerCommandAction =
  | {
      verb: 'issue_royal_assizes';
      realmId: string;
    }
  | {
      verb: 'adjust_tax_policy';
      realmId: string;
      taxPolicy: TaxPolicy;
    }
  | {
      verb: 'grant_estate_charter';
      realmId: string;
    }
  | {
      verb: 'commission_festival';
      realmId: string;
    }
  | {
      verb: 'levy_extraordinary_aid';
      realmId: string;
    }
  | {
      verb: 'service_domestic_debt';
      realmId: string;
      amountGold?: number;
    }
  | {
      verb: 'proclaim_royal_pardon';
      realmId: string;
    }
  | {
      verb: 'recoin_crown_currency';
      realmId: string;
      restorePurityDelta?: number;
    }
  | {
      verb: 'conscript_royal_levies';
      realmId: string;
    }
  | {
      verb: 'fortify_border_holding';
      realmId: string;
    }
  | {
      verb: 'propose_trade_pact';
      realmId: string;
      targetRealmId?: string;
    }
  | {
      verb: 'offer_truce_settlement';
      realmId: string;
      warId?: string;
    }
  | {
      verb: 'sentence_subject';
      realmId: string;
      targetId: string;
      sentence: JudicialSentenceType;
      crime?: string;
      executionMethod?: ExecutionMethod;
    }
  | {
      verb: 'convene_royal_council';
      realmId: string;
    }
  | {
      verb: 'delegate_council_portfolio';
      realmId: string;
      portfolio: 'steward_fiscal' | 'marshal_levies' | 'chancellor_pacts' | 'justiciar_peace';
      enabled: boolean;
    }
  | ExpandedVerbAction;

export interface CommandEnvelope {
  id: string;
  eventKey: string;
  source: CommandSource;
  action: PlayerCommandAction;
  issuedYear: number;
  issuedMonth: number;
}

export interface PreviewDelta {
  label: string;
  deltaText: string;
  tone: 'positive' | 'negative' | 'neutral';
}

export interface CommandExecutionResult {
  ok: boolean;
  eventKey: string;
  summary: string;
  errors: string[];
  gates: GateRequirement[];
  previews: PreviewDelta[];
  nextWorld: WorldState;
  patches: Patch[];
  inversePatches: Patch[];
}

export interface CommandBatchRecord {
  id: string;
  eventKey: string;
  verb: PlayerCommandAction['verb'];
  source: CommandSource;
  year: number;
  month: number;
  patches: Patch[];
  inversePatches: Patch[];
}

interface HandlerContext {
  dryRun: boolean;
  source: CommandSource;
  emit: (delta: PreviewDelta) => void;
  addGate: (gate: GateRequirement) => void;
}

function makeCommandId(world: WorldState, action: PlayerCommandAction): string {
  // Pure read — never write world state outside an Immer producer. Uniqueness comes
  // from the content-hash eventKey; identical replays are deduped by the queue.
  const counter = world.nextEntityIdCounter || 1;
  const key = computeCommandEventKey(
    action.realmId,
    action.verb,
    action,
    world.currentYear || 1042,
    world.month || 1
  );
  return `cmd_${counter}_${key.slice(4)}`;
}

function runAction(
  world: WorldState,
  action: PlayerCommandAction,
  ctx: HandlerContext
): { ok: boolean; summary: string; errors: string[]; costGold: number } {
  const realm = world.realms?.find((r) => r.id === action.realmId);
  if (!realm) {
    return { ok: false, summary: 'Realm not found.', errors: ['Realm does not exist.'], costGold: 0 };
  }

  if (isExpandedVerb(action.verb)) {
    return runExpandedAction(world, action as ExpandedVerbAction, ctx);
  }

  const realmBurgs = (world.burgs || []).filter((b) => b.stateId === realm.id);
  const monarch = world.characters?.find((c) => c.id === realm.rulerId && c.isAlive !== false);

  if (action.verb === 'issue_royal_assizes') {
    const cost = Math.round(Math.max(70, realmBurgs.length * 14));
    const inv = checkVerbInvariants('issue_royal_assizes', world, {
      realmId: realm.id,
      goldCost: cost,
    });
    ctx.addGate({
      id: 'treasury',
      label: `Crown Fisc ≥ ${cost}g`,
      satisfied: (realm.treasury || 0) >= cost,
      costLabel: `-${cost}g`,
    });
    ctx.emit({ label: 'Crown Fisc', deltaText: `-${cost}g`, tone: 'negative' });
    ctx.emit({ label: 'Realm Unrest', deltaText: '-8 per burg', tone: 'positive' });
    ctx.emit({ label: 'Prestige', deltaText: '+15', tone: 'positive' });

    if (!inv.ok) {
      return {
        ok: false,
        summary: inv.failures[0]?.reason || 'Royal Assizes blocked by invariants.',
        errors: inv.failures.map((f) => f.reason || f.id),
        costGold: cost,
      };
    }

    if (!ctx.dryRun) {
      ensureRealmBudget(realm, world);
      realm.treasury = Math.round(((realm.treasury || 0) - cost) * 10) / 10;
      for (const b of realmBurgs) {
        b.unrest = Math.max(0, Math.round(((b.unrest || 0) - 8) * 10) / 10);
      }
      if (monarch) {
        monarch.prestige = (monarch.prestige || 100) + 15;
      }
      recordRealmBudgetExtra(realm, world, 'administrationAndJustice', cost);
      recordRealmJournalEntry(realm, world, {
        statementScope: 'Operating',
        debitAccount: 'Chancery, Diplomacy & Patronage Expense',
        creditAccount: 'Crown Fisc Cash Vault',
        amount: cost,
        memo: `Itinerant Royal Assizes across ${realmBurgs.length} settlements (${ctx.source})`,
        counterparty: 'Royal Assizes',
      });
      appendToLedger(world, {
        id: `hist_assizes_${world.currentYear}_${world.month || 1}_${realm.id}`,
        year: world.currentYear || 1042,
        month: world.month || 1,
        category: 'Diplomacy',
        title: `Royal Assizes Held in ${realm.name}`,
        description: `Itinerant royal judges rode across ${realmBurgs.length} settlements (${cost}g), settling grievances and restoring peace.`,
        realmId: realm.id,
        primaryActorId: monarch?.id,
        sourceSystem: 'command_bus',
        severity: 'minor',
      });
    }

    return {
      ok: true,
      summary: `Itinerant Royal Assizes convened across ${realmBurgs.length} settlements (-${cost}g, -8 unrest).`,
      errors: [],
      costGold: cost,
    };
  }

  if (action.verb === 'grant_estate_charter') {
    const targetBurg = [...realmBurgs].sort(
      (a, b) => (b.unrest || 0) - (a.unrest || 0) || (a.developmentLevel || 0) - (b.developmentLevel || 0)
    )[0];
    const cost = 85;
    const inv = checkVerbInvariants('grant_estate_charter', world, {
      realmId: realm.id,
      goldCost: cost,
    });
    ctx.addGate({
      id: 'treasury',
      label: `Crown Fisc ≥ ${cost}g`,
      satisfied: (realm.treasury || 0) >= cost,
      costLabel: `-${cost}g`,
    });
    ctx.addGate({
      id: 'burg',
      label: targetBurg ? `Charter for ${targetBurg.name}` : 'Realm has a holding',
      satisfied: Boolean(targetBurg),
    });
    ctx.emit({ label: 'Crown Fisc', deltaText: `-${cost}g`, tone: 'negative' });
    ctx.emit({ label: 'Holding Unrest', deltaText: '-12', tone: 'positive' });
    ctx.emit({ label: 'Development', deltaText: '+4', tone: 'positive' });

    if (!inv.ok || !targetBurg) {
      return {
        ok: false,
        summary: !targetBurg
          ? 'No eligible settlement holds within the realm.'
          : inv.failures[0]?.reason || 'Charter decree blocked.',
        errors: !targetBurg ? ['No holding available for charter.'] : inv.failures.map((f) => f.reason || f.id),
        costGold: cost,
      };
    }

    if (!ctx.dryRun) {
      ensureRealmBudget(realm, world);
      realm.treasury = Math.round(((realm.treasury || 0) - cost) * 10) / 10;
      targetBurg.unrest = Math.max(0, Math.round(((targetBurg.unrest || 0) - 12) * 10) / 10);
      targetBurg.developmentLevel = Math.min(100, Math.round((targetBurg.developmentLevel || 20) + 4));
      targetBurg.decreeDevThisYear = (targetBurg.decreeDevThisYear || 0) + 4;
      if (monarch) monarch.prestige = (monarch.prestige || 100) + 10;
      recordRealmBudgetExtra(realm, world, 'buildingSubsidies', cost);
      recordRealmJournalEntry(realm, world, {
        statementScope: 'Investing',
        debitAccount: 'Civic Charter & Infrastructure Subsidies',
        creditAccount: 'Crown Fisc Cash Vault',
        amount: cost,
        memo: `Royal Market Charter granted to ${targetBurg.name} (${ctx.source})`,
        counterparty: targetBurg.name,
      });
      appendToLedger(world, {
        id: `hist_charter_${world.currentYear}_${world.month || 1}_${targetBurg.id}`,
        year: world.currentYear || 1042,
        month: world.month || 1,
        category: 'Diplomacy',
        title: `Royal Charter Granted to ${targetBurg.name}`,
        description: `${realm.name} granted a royal market charter and tax liberties to ${targetBurg.name} (${cost}g), lowering unrest and spurring growth.`,
        realmId: realm.id,
        primaryActorId: monarch?.id,
        sourceSystem: 'command_bus',
        severity: 'minor',
      });
    }

    return {
      ok: true,
      summary: `Charter granted to ${targetBurg.name} (-${cost}g, -12 unrest, +4 dev).`,
      errors: [],
      costGold: cost,
    };
  }

  if (action.verb === 'commission_festival') {
    const cost = Math.round(Math.max(60, realmBurgs.length * 12));
    const inv = checkVerbInvariants('commission_festival', world, {
      realmId: realm.id,
      goldCost: cost,
    });
    ctx.addGate({
      id: 'treasury',
      label: `Crown Fisc ≥ ${cost}g`,
      satisfied: (realm.treasury || 0) >= cost,
      costLabel: `-${cost}g`,
    });
    ctx.emit({ label: 'Crown Fisc', deltaText: `-${cost}g`, tone: 'negative' });
    ctx.emit({ label: 'Realm Unrest', deltaText: '-6 per burg', tone: 'positive' });
    ctx.emit({ label: 'Prestige', deltaText: '+25', tone: 'positive' });

    if (!inv.ok) {
      return {
        ok: false,
        summary: inv.failures[0]?.reason || 'Festival blocked by invariants.',
        errors: inv.failures.map((f) => f.reason || f.id),
        costGold: cost,
      };
    }

    if (!ctx.dryRun) {
      ensureRealmBudget(realm, world);
      realm.treasury = Math.round(((realm.treasury || 0) - cost) * 10) / 10;
      for (const b of realmBurgs) {
        b.unrest = Math.max(0, Math.round(((b.unrest || 0) - 6) * 10) / 10);
      }
      if (monarch) monarch.prestige = (monarch.prestige || 100) + 25;
      recordRealmBudgetExtra(realm, world, 'diplomacyAndPatronage', cost);
      recordRealmJournalEntry(realm, world, {
        statementScope: 'Operating',
        debitAccount: 'Chancery, Diplomacy & Patronage Expense',
        creditAccount: 'Crown Fisc Cash Vault',
        amount: cost,
        memo: `Royal Tournament & Harvest Festival across ${realm.name} (${ctx.source})`,
        counterparty: 'Royal Court',
      });
      appendToLedger(world, {
        id: `hist_festival_${world.currentYear}_${world.month || 1}_${realm.id}`,
        year: world.currentYear || 1042,
        month: world.month || 1,
        category: 'Coronation',
        title: `Grand Festival of ${realm.name}`,
        description: `${monarch?.name || 'The Crown'} hosted a royal tournament and feast across ${realm.name} (${cost}g), boosting prestige and calming the populace.`,
        realmId: realm.id,
        primaryActorId: monarch?.id,
        sourceSystem: 'command_bus',
        severity: 'minor',
      });
    }

    return {
      ok: true,
      summary: `Grand Festival proclaimed in ${realm.name} (-${cost}g, +25 prestige, -6 unrest).`,
      errors: [],
      costGold: cost,
    };
  }

  if (action.verb === 'levy_extraordinary_aid') {
    const yieldGold = Math.round(Math.max(90, realmBurgs.length * 28));
    const inv = checkVerbInvariants('levy_extraordinary_aid', world, { realmId: realm.id });
    ctx.addGate({
      id: 'sovereign',
      label: 'Living Sovereign',
      satisfied: inv.ok,
    });
    ctx.addGate({
      id: 'holdings',
      label: 'Realm holds ≥ 1 settlement',
      satisfied: realmBurgs.length > 0,
    });
    ctx.emit({ label: 'Crown Fisc', deltaText: `+${yieldGold}g`, tone: 'positive' });
    ctx.emit({ label: 'Realm Unrest', deltaText: '+9 per burg', tone: 'negative' });
    ctx.emit({ label: 'Prestige', deltaText: '-10', tone: 'negative' });

    if (!inv.ok || realmBurgs.length === 0) {
      return {
        ok: false,
        summary: realmBurgs.length === 0 ? 'No holdings to levy.' : inv.failures[0]?.reason || 'Aid blocked.',
        errors: realmBurgs.length === 0 ? ['No holdings in realm.'] : inv.failures.map((f) => f.reason || f.id),
        costGold: 0,
      };
    }

    if (!ctx.dryRun) {
      ensureRealmBudget(realm, world);
      realm.treasury = Math.round(((realm.treasury || 0) + yieldGold) * 10) / 10;
      for (const b of realmBurgs) {
        b.unrest = Math.min(100, Math.round(((b.unrest || 0) + 9) * 10) / 10);
      }
      if (monarch) monarch.prestige = Math.max(0, (monarch.prestige || 100) - 10);
      recordRealmBudgetExtra(realm, world, 'scutageAndAidsIncome', yieldGold);
      recordRealmJournalEntry(realm, world, {
        statementScope: 'Operating',
        debitAccount: 'Crown Fisc Cash Vault',
        creditAccount: 'Scutage & Feudal Aids Income',
        amount: yieldGold,
        memo: `Extraordinary feudal aid levied across ${realmBurgs.length} holdings (${ctx.source})`,
        counterparty: 'Realm Vassals',
      });
      appendToLedger(world, {
        id: `hist_aid_${world.currentYear}_${world.month || 1}_${realm.id}`,
        year: world.currentYear || 1042,
        month: world.month || 1,
        category: 'Diplomacy',
        title: `Extraordinary Aid Levied in ${realm.name}`,
        description: `The Crown collected ${yieldGold}g in emergency feudal aid from ${realmBurgs.length} settlements, straining popular loyalty.`,
        realmId: realm.id,
        primaryActorId: monarch?.id,
        sourceSystem: 'command_bus',
        severity: 'minor',
      });
    }

    return {
      ok: true,
      summary: `Extraordinary aid collected (+${yieldGold}g, +9 unrest, -10 prestige).`,
      errors: [],
      costGold: 0,
    };
  }

  if (action.verb === 'service_domestic_debt') {
    const owed = Math.max(0, Math.round((realm.budget?.domesticDebtOwed || 0) * 10) / 10);
    const requested = Math.max(10, Math.round(action.amountGold ?? Math.min(150, owed || 100)));
    const payAmount = Math.round(Math.min(owed, requested) * 10) / 10;
    const inv = checkVerbInvariants('service_domestic_debt', world, {
      realmId: realm.id,
      goldCost: payAmount,
    });
    ctx.addGate({
      id: 'debt',
      label: owed > 0 ? `Domestic Debt: ${owed}g owed` : 'No domestic debt owed',
      satisfied: owed > 0,
    });
    ctx.addGate({
      id: 'treasury',
      label: `Crown Fisc ≥ ${payAmount}g`,
      satisfied: (realm.treasury || 0) >= payAmount && payAmount > 0,
      costLabel: `-${payAmount}g`,
    });
    ctx.emit({ label: 'Crown Fisc', deltaText: `-${payAmount}g`, tone: 'negative' });
    ctx.emit({ label: 'Domestic Debt', deltaText: `-${payAmount}g`, tone: 'positive' });
    ctx.emit({ label: 'Scope', deltaText: 'Balance Sheet Transfer (not P&L)', tone: 'neutral' });

    if (!inv.ok || owed <= 0 || payAmount <= 0) {
      return {
        ok: false,
        summary: owed <= 0 ? `${realm.name} carries no domestic debt.` : inv.failures[0]?.reason || 'Debt repayment blocked.',
        errors: owed <= 0 ? ['No domestic debt to repay.'] : inv.failures.map((f) => f.reason || f.id),
        costGold: payAmount,
      };
    }

    if (!ctx.dryRun) {
      const budget = ensureRealmBudget(realm, world);
      realm.treasury = Math.round(((realm.treasury || 0) - payAmount) * 10) / 10;
      budget.domesticDebtOwed = Math.max(0, Math.round(((budget.domesticDebtOwed || 0) - payAmount) * 10) / 10);
      if (!budget.pendingCycleTotals) budget.pendingCycleTotals = {};
      budget.pendingCycleTotals.debtRepaid = Math.round(((budget.pendingCycleTotals.debtRepaid || 0) + payAmount) * 10) / 10;
      recordRealmJournalEntry(realm, world, {
        statementScope: 'Financing',
        debitAccount: 'Domestic Crown Debt Principal',
        creditAccount: 'Crown Fisc Cash Vault',
        amount: payAmount,
        memo: `Voluntary domestic bond principal redemption (${ctx.source})`,
        counterparty: 'Domestic Creditors',
      });
      appendToLedger(world, {
        id: `hist_debt_pay_${world.currentYear}_${world.month || 1}_${realm.id}_${Math.round(payAmount)}`,
        year: world.currentYear || 1042,
        month: world.month || 1,
        category: 'Diplomacy',
        title: `${realm.name} Redeems Crown Bonds`,
        description: `The Treasury retired ${payAmount}g of domestic Crown debt directly from the fisc.`,
        realmId: realm.id,
        primaryActorId: monarch?.id,
        sourceSystem: 'command_bus',
        severity: 'minor',
      });
    }

    return {
      ok: true,
      summary: `Redeemed ${payAmount}g of domestic debt (${Math.max(0, Math.round((owed - payAmount) * 10) / 10)}g remaining).`,
      errors: [],
      costGold: payAmount,
    };
  }

  if (action.verb === 'proclaim_royal_pardon') {
    const inv = checkVerbInvariants('proclaim_royal_pardon', world, { realmId: realm.id });
    const subjects = (world.characters || []).filter(
      (c) => c.realmId === realm.id && c.isAlive !== false && Array.isArray(c.judicialStigmas) && c.judicialStigmas.length > 0
    );
    ctx.addGate({
      id: 'sovereign',
      label: 'Living Sovereign',
      satisfied: inv.ok,
    });
    ctx.emit({ label: 'Realm Unrest', deltaText: '-5 per burg', tone: 'positive' });
    ctx.emit({ label: 'Stigmas Cleared', deltaText: `${subjects.length} subject(s)`, tone: 'positive' });
    ctx.emit({ label: 'Prestige', deltaText: '+12', tone: 'positive' });

    if (!inv.ok) {
      return {
        ok: false,
        summary: inv.failures[0]?.reason || 'Royal pardon blocked.',
        errors: inv.failures.map((f) => f.reason || f.id),
        costGold: 0,
      };
    }

    if (!ctx.dryRun) {
      for (const b of realmBurgs) {
        b.unrest = Math.max(0, Math.round(((b.unrest || 0) - 5) * 10) / 10);
      }
      for (const s of subjects) {
        s.judicialStigmas = [];
      }
      if (monarch) monarch.prestige = (monarch.prestige || 100) + 12;
      appendToLedger(world, {
        id: `hist_pardon_${world.currentYear}_${world.month || 1}_${realm.id}`,
        year: world.currentYear || 1042,
        month: world.month || 1,
        category: 'Justice & Trials',
        title: `General Royal Pardon in ${realm.name}`,
        description: `${monarch?.name || 'The Crown'} proclaimed clemency across ${realm.name}, pardoning ${subjects.length} stigmatized subject(s) and soothing popular resentment.`,
        realmId: realm.id,
        primaryActorId: monarch?.id,
        sourceSystem: 'command_bus',
        severity: 'minor',
      });
    }

    return {
      ok: true,
      summary: `Royal pardon proclaimed (${subjects.length} stigma(s) cleared, -5 unrest, +12 prestige).`,
      errors: [],
      costGold: 0,
    };
  }

  if (action.verb === 'recoin_crown_currency') {
    const curPurity = world.economy?.realmCoinPurity?.[realm.id] ?? 1.0;
    const needsRestore = curPurity < 0.995;
    const delta = Math.min(Math.max(0.01, action.restorePurityDelta ?? 0.08), Math.max(0.01, 1.0 - curPurity));
    const cost = needsRestore ? Math.max(60, Math.round(delta * 1400)) : 0;
    const inv = checkVerbInvariants('recoin_crown_currency', world, {
      realmId: realm.id,
      goldCost: cost,
    });
    ctx.addGate({
      id: 'purity',
      label: needsRestore ? `Current fineness: ${Math.round(curPurity * 100)}%` : 'Already at 100% fineness',
      satisfied: needsRestore,
    });
    ctx.addGate({
      id: 'treasury',
      label: `Crown Fisc ≥ ${cost}g`,
      satisfied: (realm.treasury || 0) >= cost,
      costLabel: `-${cost}g`,
    });
    ctx.emit({ label: 'Crown Fisc', deltaText: `-${cost}g`, tone: 'negative' });
    ctx.emit({
      label: 'Coin Fineness',
      deltaText: `${Math.round(curPurity * 100)}% → ${Math.min(100, Math.round((curPurity + delta) * 100))}%`,
      tone: 'positive',
    });

    if (!inv.ok || !needsRestore) {
      return {
        ok: false,
        summary: !needsRestore ? 'Coinage is already at full fineness.' : inv.failures[0]?.reason || 'Recoinage blocked.',
        errors: !needsRestore ? ['Already at full fineness.'] : inv.failures.map((f) => f.reason || f.id),
        costGold: cost,
      };
    }

    if (!ctx.dryRun) {
      const res = recoinCurrency(world, realm.id, delta);
      if (!res.success) {
        return {
          ok: false,
          summary: res.message,
          errors: [res.message],
          costGold: cost,
        };
      }
      appendToLedger(world, {
        id: `hist_recoin_${world.currentYear}_${world.month || 1}_${realm.id}`,
        year: world.currentYear || 1042,
        month: world.month || 1,
        category: 'Diplomacy',
        title: `${realm.name} Recoins the Realm`,
        description: res.message,
        realmId: realm.id,
        primaryActorId: monarch?.id,
        sourceSystem: 'command_bus',
        severity: 'minor',
      });
      return {
        ok: true,
        summary: res.message,
        errors: [],
        costGold: res.costPaid,
      };
    }

    return {
      ok: true,
      summary: `Recoinage will restore fineness to ${Math.min(100, Math.round((curPurity + delta) * 100))}% (-${cost}g).`,
      errors: [],
      costGold: cost,
    };
  }

  if (action.verb === 'conscript_royal_levies') {
    const cost = Math.round(Math.max(55, realmBurgs.length * 10));
    const recruits = Math.round(Math.max(120, realmBurgs.length * 60));
    const inv = checkVerbInvariants('conscript_royal_levies', world, {
      realmId: realm.id,
      goldCost: cost,
    });
    ctx.addGate({
      id: 'treasury',
      label: `Crown Fisc ≥ ${cost}g`,
      satisfied: (realm.treasury || 0) >= cost,
      costLabel: `-${cost}g`,
    });
    ctx.emit({ label: 'Crown Fisc', deltaText: `-${cost}g`, tone: 'negative' });
    ctx.emit({ label: 'Men-at-Arms', deltaText: `+${recruits}`, tone: 'positive' });
    ctx.emit({ label: 'Realm Unrest', deltaText: '+3 per burg', tone: 'negative' });

    if (!inv.ok) {
      return {
        ok: false,
        summary: inv.failures[0]?.reason || 'Conscription blocked.',
        errors: inv.failures.map((f) => f.reason || f.id),
        costGold: cost,
      };
    }

    if (!ctx.dryRun) {
      const budget = ensureRealmBudget(realm, world);
      realm.treasury = Math.round(((realm.treasury || 0) - cost) * 10) / 10;
      if (!budget.pendingCycleTotals) budget.pendingCycleTotals = {};
      budget.pendingCycleTotals.militaryCapex = Math.round(((budget.pendingCycleTotals.militaryCapex || 0) + cost) * 10) / 10;
      if (monarch) {
        monarch.menAtArms = (monarch.menAtArms || 0) + recruits;
      }
      for (const b of realmBurgs) {
        b.unrest = Math.min(100, Math.round(((b.unrest || 0) + 3) * 10) / 10);
      }
      recordRealmJournalEntry(realm, world, {
        statementScope: 'Investing',
        debitAccount: 'Military Arms & Recruitment CapEx',
        creditAccount: 'Crown Fisc Cash Vault',
        amount: cost,
        memo: `Mustering ${recruits} royal men-at-arms (${ctx.source})`,
        counterparty: 'Royal Marshal',
      });
      appendToLedger(world, {
        id: `hist_levy_${world.currentYear}_${world.month || 1}_${realm.id}`,
        year: world.currentYear || 1042,
        month: world.month || 1,
        category: 'Battle',
        title: `${realm.name} Raises Royal Levies`,
        description: `${realm.name} mustered ${recruits} men-at-arms (${cost}g CapEx), stiffening the Crown host at a slight cost to civil calm.`,
        realmId: realm.id,
        primaryActorId: monarch?.id,
        sourceSystem: 'command_bus',
        severity: 'minor',
      });
    }

    return {
      ok: true,
      summary: `Mustered ${recruits} men-at-arms (-${cost}g, +3 unrest).`,
      errors: [],
      costGold: cost,
    };
  }

  if (action.verb === 'fortify_border_holding') {
    const cost = 110;
    const realmProvIds = new Set(
      (world.provinces || []).filter((p) => p.realmId === realm.id).map((p) => p.id)
    );
    const realmHoldings = (world.holdings || []).filter(
      (h) => realmProvIds.has(h.provinceId) || (monarch && h.ownerId === monarch.id)
    );
    const targetHolding = [...realmHoldings].sort((a, b) => (a.dev || 0) - (b.dev || 0))[0];
    const targetBurg = targetHolding
      ? realmBurgs.find((b) => `holding_${b.id}` === targetHolding.id || b.name === targetHolding.name)
      : [...realmBurgs].sort((a, b) => (a.developmentLevel || 0) - (b.developmentLevel || 0))[0];
    const inv = checkVerbInvariants('fortify_border_holding', world, {
      realmId: realm.id,
      goldCost: cost,
    });
    ctx.addGate({
      id: 'treasury',
      label: `Crown Fisc ≥ ${cost}g`,
      satisfied: (realm.treasury || 0) >= cost,
      costLabel: `-${cost}g`,
    });
    ctx.addGate({
      id: 'holding',
      label: targetBurg ? `Fortify ${targetBurg.name}` : targetHolding ? `Fortify ${targetHolding.name}` : 'Realm has a holding',
      satisfied: Boolean(targetBurg || targetHolding),
    });
    ctx.emit({ label: 'Crown Fisc', deltaText: `-${cost}g`, tone: 'negative' });
    ctx.emit({ label: 'Garrison & Dev', deltaText: '+25% levy, +2 dev', tone: 'positive' });
    ctx.emit({ label: 'Holding Unrest', deltaText: '-4', tone: 'positive' });

    if (!inv.ok || (!targetBurg && !targetHolding)) {
      return {
        ok: false,
        summary: !targetBurg && !targetHolding ? 'No holding available to fortify.' : inv.failures[0]?.reason || 'Fortification blocked.',
        errors: !targetBurg && !targetHolding ? ['No holding available.'] : inv.failures.map((f) => f.reason || f.id),
        costGold: cost,
      };
    }

    if (!ctx.dryRun) {
      ensureRealmBudget(realm, world);
      realm.treasury = Math.round(((realm.treasury || 0) - cost) * 10) / 10;
      if (targetHolding) {
        targetHolding.dev = Math.min(100, (targetHolding.dev || 15) + 2);
        targetHolding.baseLevy = Math.round((targetHolding.baseLevy || 100) * 1.25);
      }
      if (targetBurg) {
        targetBurg.developmentLevel = Math.min(100, (targetBurg.developmentLevel || 20) + 2);
        targetBurg.decreeDevThisYear = (targetBurg.decreeDevThisYear || 0) + 2;
        targetBurg.unrest = Math.max(0, Math.round(((targetBurg.unrest || 0) - 4) * 10) / 10);
      }
      recordRealmBudgetExtra(realm, world, 'buildingSubsidies', cost);
      recordRealmJournalEntry(realm, world, {
        statementScope: 'Investing',
        debitAccount: 'Fortification & Citadel Works',
        creditAccount: 'Crown Fisc Cash Vault',
        amount: cost,
        memo: `Raised ramparts at ${targetBurg?.name || targetHolding?.name} (${ctx.source})`,
        counterparty: targetBurg?.name || targetHolding?.name || realm.name,
      });
      appendToLedger(world, {
        id: `hist_fort_${world.currentYear}_${world.month || 1}_${targetBurg?.id || targetHolding?.id}`,
        year: world.currentYear || 1042,
        month: world.month || 1,
        category: 'Diplomacy',
        title: `Ramparts Raised at ${targetBurg?.name || targetHolding?.name}`,
        description: `${realm.name} financed new stone bastions (${cost}g) to shield the realm frontier.`,
        realmId: realm.id,
        primaryActorId: monarch?.id,
        sourceSystem: 'command_bus',
        severity: 'minor',
      });
    }

    return {
      ok: true,
      summary: `Fortified ${targetBurg?.name || targetHolding?.name} (-${cost}g, +25% levy, +2 dev).`,
      errors: [],
      costGold: cost,
    };
  }

  if (action.verb === 'propose_trade_pact') {
    const cost = 40;
    const pacts = new Set(realm.tradePactRealmIds || []);
    const enemies = new Set(realm.enemyRealmIds || []);
    const candidates = (world.realms || []).filter(
      (r) => r.id !== realm.id && !pacts.has(r.id) && !enemies.has(r.id)
    );
    const partner = action.targetRealmId
      ? candidates.find((r) => r.id === action.targetRealmId)
      : [...candidates].sort(
          (a, b) =>
            (realm.diplomaticRelations?.[b.id] ?? 0) - (realm.diplomaticRelations?.[a.id] ?? 0)
        )[0];
    const inv = checkVerbInvariants('propose_trade_pact', world, {
      realmId: realm.id,
      goldCost: cost,
    });
    ctx.addGate({
      id: 'partner',
      label: partner ? `Partner: ${partner.name}` : 'Eligible non-enemy partner',
      satisfied: Boolean(partner),
    });
    ctx.addGate({
      id: 'treasury',
      label: `Crown Fisc ≥ ${cost}g`,
      satisfied: (realm.treasury || 0) >= cost,
      costLabel: `-${cost}g`,
    });
    ctx.emit({ label: 'Crown Fisc', deltaText: `-${cost}g`, tone: 'negative' });
    ctx.emit({ label: 'Relations', deltaText: partner ? `+12 with ${partner.name}` : '+12', tone: 'positive' });
    ctx.emit({ label: 'Trade Status', deltaText: 'Bilateral Pact', tone: 'positive' });

    if (!inv.ok || !partner) {
      return {
        ok: false,
        summary: !partner ? 'No eligible realm available for a trade pact.' : inv.failures[0]?.reason || 'Trade pact blocked.',
        errors: !partner ? ['No eligible partner realm.'] : inv.failures.map((f) => f.reason || f.id),
        costGold: cost,
      };
    }

    if (!ctx.dryRun) {
      ensureRealmBudget(realm, world);
      realm.treasury = Math.round(((realm.treasury || 0) - cost) * 10) / 10;
      realm.tradePactRealmIds = Array.from(new Set([...(realm.tradePactRealmIds || []), partner.id]));
      partner.tradePactRealmIds = Array.from(new Set([...(partner.tradePactRealmIds || []), realm.id]));
      if (!realm.diplomaticRelations) realm.diplomaticRelations = {};
      if (!partner.diplomaticRelations) partner.diplomaticRelations = {};
      realm.diplomaticRelations[partner.id] = Math.min(100, (realm.diplomaticRelations[partner.id] ?? 0) + 12);
      partner.diplomaticRelations[realm.id] = Math.min(100, (partner.diplomaticRelations[realm.id] ?? 0) + 12);
      recordRealmBudgetExtra(realm, world, 'diplomacyAndPatronage', cost);
      recordRealmJournalEntry(realm, world, {
        statementScope: 'Operating',
        debitAccount: 'Chancery, Diplomacy & Patronage Expense',
        creditAccount: 'Crown Fisc Cash Vault',
        amount: cost,
        memo: `Trade pact envoys dispatched to ${partner.name} (${ctx.source})`,
        counterparty: partner.name,
      });
      appendToLedger(world, {
        id: `hist_tradepact_${world.currentYear}_${world.month || 1}_${realm.id}_${partner.id}`,
        year: world.currentYear || 1042,
        month: world.month || 1,
        category: 'Diplomacy',
        title: `Trade Pact Between ${realm.name} and ${partner.name}`,
        description: `Envoys sealed a mutual trade pact opening merchant privileges between ${realm.name} and ${partner.name}.`,
        realmId: realm.id,
        primaryActorId: monarch?.id,
        sourceSystem: 'command_bus',
        severity: 'minor',
      });
    }

    return {
      ok: true,
      summary: `Trade pact sealed with ${partner.name} (-${cost}g, +12 relations).`,
      errors: [],
      costGold: cost,
    };
  }

  if (action.verb === 'offer_truce_settlement') {
    const realmWars = (world.activeWars || []).filter(
      (w) => w.attackerRealmId === realm.id || w.defenderRealmId === realm.id
    );
    // Explicit warId wins; otherwise only auto-settle when unambiguous.
    const activeWar = action.warId
      ? realmWars.find((w) => w.id === action.warId)
      : realmWars.length === 1
      ? realmWars[0]
      : undefined;
    const inv = checkVerbInvariants('offer_truce_settlement', world, {
      realmId: realm.id,
      warId: activeWar?.id,
    });
    const opponentId = activeWar
      ? activeWar.attackerRealmId === realm.id
        ? activeWar.defenderRealmId
        : activeWar.attackerRealmId
      : undefined;
    const opponent = opponentId ? world.realms?.find((r) => r.id === opponentId) : undefined;
    ctx.addGate({
      id: 'war',
      label: activeWar
        ? `Active War vs ${opponent?.name || opponentId}`
        : realmWars.length > 1 && !action.warId
        ? `Specify which war to settle (${realmWars.length} active)`
        : 'No active war to settle',
      satisfied: Boolean(activeWar),
    });
    ctx.emit({ label: 'War Status', deltaText: 'White Peace', tone: 'positive' });
    ctx.emit({ label: 'Truce Duration', deltaText: '+5 years', tone: 'neutral' });
    ctx.emit({ label: 'Realm Unrest', deltaText: '-4 per burg', tone: 'positive' });

    if (!inv.ok || !activeWar) {
      return {
        ok: false,
        summary: !activeWar ? `${realm.name} is not currently at war.` : inv.failures[0]?.reason || 'Truce blocked.',
        errors: !activeWar ? ['No active war.'] : inv.failures.map((f) => f.reason || f.id),
        costGold: 0,
      };
    }

    if (!ctx.dryRun) {
      world.activeWars = (world.activeWars || []).filter((w) => w.id !== activeWar.id);
      // T5 hygiene: dissolve sieges besieged by this war's armies and stand the
      // field armies down — no orphaned sieges bound to a dead warId.
      const warArmyIds = new Set(
        (world.armies || []).filter((a) => a.warId === activeWar.id).map((a) => a.id)
      );
      world.activeSieges = (world.activeSieges || []).filter(
        (s) => !warArmyIds.has(s.besiegerArmyId)
      );
      for (const a of world.armies || []) {
        if (a.warId === activeWar.id) {
          a.warId = undefined;
          if (!a.isGarrison) {
            a.isReturning = true;
            a.orderType = 'auto';
            a.isEvading = false;
          }
        }
      }
      // Stand down this war's fleets — no phantom blockades after peace.
      for (const f of world.fleets || []) {
        if (f.warId === activeWar.id) {
          f.warId = undefined;
          if (f.status === 'blockading' || f.status === 'engaged') {
            f.status = 'docked';
            f.targetBurgId = undefined;
            f.targetX = undefined;
            f.targetY = undefined;
          }
        }
      }
      // Clear occupation stripes for all belligerents (engine fn keeps stripes
      // that are still legit under OTHER active wars).
      clearOccupationForBelligerents(
        world,
        new Set<string>([
          realm.id,
          ...(opponent ? [opponent.id] : []),
          ...(activeWar.alliedRealmIds || []),
          ...(activeWar.attackerAlliedRealmIds || []),
          ...(activeWar.defenderAlliedRealmIds || []),
        ])
      );
      const truceUntil = (world.currentYear || 1042) + 5;
      if (opponent) {
        realm.enemyRealmIds = (realm.enemyRealmIds || []).filter((id) => id !== opponent.id);
        opponent.enemyRealmIds = (opponent.enemyRealmIds || []).filter((id) => id !== realm.id);
        if (!realm.truceUntilYearByRealm) realm.truceUntilYearByRealm = {};
        if (!opponent.truceUntilYearByRealm) opponent.truceUntilYearByRealm = {};
        realm.truceUntilYearByRealm[opponent.id] = truceUntil;
        opponent.truceUntilYearByRealm[realm.id] = truceUntil;
      }
      for (const b of realmBurgs) {
        b.unrest = Math.max(0, Math.round(((b.unrest || 0) - 4) * 10) / 10);
      }
      appendToLedger(world, {
        id: `hist_truce_${world.currentYear}_${world.month || 1}_${activeWar.id}`,
        year: world.currentYear || 1042,
        month: world.month || 1,
        category: 'Diplomacy',
        title: `Truce Signed Between ${realm.name} and ${opponent?.name || 'Rival'}`,
        description: `A white peace ended hostilities until ${truceUntil} AC, bringing relief across the realm.`,
        realmId: realm.id,
        primaryActorId: monarch?.id,
        sourceSystem: 'command_bus',
        severity: 'major',
      });
    }

    return {
      ok: true,
      summary: `Truce signed with ${opponent?.name || 'rival'} (5-year peace, -4 unrest).`,
      errors: [],
      costGold: 0,
    };
  }

  if (action.verb === 'sentence_subject') {
    const target = world.characters?.find((c) => c.id === action.targetId);
    const inv = checkVerbInvariants('sentence_subject', world, {
      realmId: realm.id,
      actorId: monarch?.id,
      targetId: action.targetId,
    });
    const sent = action.sentence;
    const isMercy = sent === 'Acquittal' || sent === 'Public Penance' || sent === 'Pilgrimage Penance' || sent === 'Royal Pardon Sale';
    const isLethal = sent === 'Execution';
    const tyrannyDelta = isLethal ? 12 : sent === 'Oubliette' || sent === 'Mutilation / Blinding' ? 8 : isMercy ? -4 : 2;
    const unrestDelta = isLethal ? 4 : isMercy ? -3 : 1;

    ctx.addGate({ id: 'sovereign', label: 'Living Sovereign', satisfied: Boolean(monarch) });
    ctx.addGate({
      id: 'target',
      label: target ? `${target.name} alive` : 'Target exists',
      satisfied: Boolean(target && target.isAlive !== false),
    });
    ctx.addGate({
      id: 'notSelf',
      label: 'Cannot sentence self',
      satisfied: !monarch || monarch.id !== action.targetId,
    });
    ctx.emit({ label: 'Sentence', deltaText: sent, tone: isMercy ? 'positive' : isLethal ? 'negative' : 'neutral' });
    ctx.emit({ label: 'Tyranny', deltaText: `${tyrannyDelta >= 0 ? '+' : ''}${tyrannyDelta}`, tone: tyrannyDelta > 0 ? 'negative' : 'positive' });
    ctx.emit({ label: 'Realm Unrest', deltaText: `${unrestDelta >= 0 ? '+' : ''}${unrestDelta}`, tone: unrestDelta > 0 ? 'negative' : 'positive' });

    if (!inv.ok || !target || !monarch) {
      return {
        ok: false,
        summary: inv.failures[0]?.reason || 'Sentence blocked by Royal Bench invariants.',
        errors: inv.failures.map((f) => f.reason || f.id),
        costGold: 0,
      };
    }

    if (!ctx.dryRun) {
      const yr = world.currentYear || 1042;
      if (!target.judicialStigmas) target.judicialStigmas = [];
      let fineGold = 0;

      switch (sent) {
        case 'Execution':
          target.isAlive = false;
          target.deathYear = yr;
          target.causeOfDeath = 'Execution';
          break;
        case 'Imprisonment':
        case 'House Arrest':
        case 'Oubliette':
          target.isImprisoned = true;
          target.judicialStigmas = Array.from(new Set([...target.judicialStigmas, sent]));
          break;
        case 'Banishment':
        case 'Outlawry':
          target.realmId = '';
          target.judicialStigmas = Array.from(new Set([...target.judicialStigmas, sent]));
          break;
        case 'Fine & Confiscation':
        case 'Wergild / Fine':
        case 'Royal Pardon Sale':
          fineGold = sent === 'Fine & Confiscation' ? 60 : sent === 'Royal Pardon Sale' ? 45 : 30;
          ensureRealmBudget(realm, world);
          realm.treasury = Math.round(((realm.treasury || 0) + fineGold) * 10) / 10;
          recordRealmBudgetExtra(realm, world, 'scutageAndAidsIncome', fineGold);
          recordRealmJournalEntry(realm, world, {
            statementScope: 'Operating',
            debitAccount: 'Crown Fisc Cash Vault',
            creditAccount: 'Judicial Fines & Confiscations',
            amount: fineGold,
            memo: `${sent} levied upon ${target.name} (${ctx.source})`,
            counterparty: target.name,
          });
          if (sent === 'Royal Pardon Sale') {
            target.judicialStigmas = [];
            target.isImprisoned = false;
          }
          break;
        case 'Acquittal':
          target.isImprisoned = false;
          target.judicialStigmas = [];
          break;
        case 'Title Revocation':
        case 'Stocks / Strip Title':
          target.title = 'Disgraced Noble';
          target.judicialStigmas = Array.from(new Set([...target.judicialStigmas, sent]));
          break;
        default:
          // Monastic Confinement, Penal Labor, Penal Conscription, Demand Hostage,
          // Public Penance, Pilgrimage Penance, Branding & Pillory, Flogging / Whipping, Mutilation / Blinding
          target.judicialStigmas = Array.from(new Set([...target.judicialStigmas, sent]));
          break;
      }

      for (const b of realmBurgs) {
        b.unrest = Math.max(0, Math.min(100, Math.round(((b.unrest || 0) + unrestDelta) * 10) / 10));
      }
      realm.tyranny = Math.max(0, Math.min(100, Math.round((realm.tyranny || 0) + tyrannyDelta)));
      if (!Array.isArray(world.judicialSentences)) world.judicialSentences = [];
      const recId = `js_cmd_${yr}_${world.month || 1}_${target.id}_${sent.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
      world.judicialSentences.push({
        id: recId,
        year: yr,
        judgeId: monarch.id,
        judgeName: monarch.name,
        judgeTier: 'Monarch',
        subjectId: target.id,
        subjectName: target.name,
        realmId: realm.id,
        crime: action.crime || 'Royal Bench Summons',
        sentence: sent,
        ...(isLethal ? { executionMethod: action.executionMethod || 'Beheading on the Block' } : {}),
        legalityVerdict: isLethal ? 'Tyrannical' : 'Lawful',
        tyrannyDelta,
        unrestDelta,
        canAppealToKing: false,
        status: 'Enforced',
      });
      appendToLedger(world, {
        id: `hist_sent_${recId}`,
        year: yr,
        month: world.month || 1,
        category: 'Justice & Trials',
        title: `${target.name} Sentenced: ${sent}`,
        description: `${monarch.name} pronounced ${sent} upon ${target.name}${fineGold > 0 ? ` (+${fineGold}g fine)` : ''}.`,
        realmId: realm.id,
        primaryActorId: monarch.id,
        secondaryActorId: target.id,
        sourceSystem: 'command_bus',
        severity: isLethal ? 'major' : 'minor',
      });
    }

    return {
      ok: true,
      summary: `${monarch.name} pronounced ${sent} upon ${target.name}.`,
      errors: [],
      costGold: 0,
    };
  }

  if (action.verb === 'convene_royal_council') {
    const cost = 35;
    const inv = checkVerbInvariants('convene_royal_council', world, {
      realmId: realm.id,
      goldCost: cost,
    });
    ctx.addGate({
      id: 'treasury',
      label: `Crown Fisc ≥ ${cost}g`,
      satisfied: (realm.treasury || 0) >= cost,
      costLabel: `-${cost}g`,
    });
    ctx.emit({ label: 'Crown Fisc', deltaText: `-${cost}g`, tone: 'negative' });
    ctx.emit({ label: 'Realm Unrest', deltaText: '-5 per burg', tone: 'positive' });
    ctx.emit({ label: 'Tyranny', deltaText: '-3', tone: 'positive' });
    ctx.emit({ label: 'Prestige', deltaText: '+8', tone: 'positive' });

    if (!inv.ok) {
      return {
        ok: false,
        summary: inv.failures[0]?.reason || 'Council session blocked.',
        errors: inv.failures.map((f) => f.reason || f.id),
        costGold: cost,
      };
    }

    if (!ctx.dryRun) {
      ensureRealmBudget(realm, world);
      realm.treasury = Math.round(((realm.treasury || 0) - cost) * 10) / 10;
      for (const b of realmBurgs) {
        b.unrest = Math.max(0, Math.round(((b.unrest || 0) - 5) * 10) / 10);
      }
      realm.tyranny = Math.max(0, Math.round((realm.tyranny || 0) - 3));
      realm.lastCouncilYear = world.currentYear || 1042;
      if (monarch) monarch.prestige = (monarch.prestige || 100) + 8;
      recordRealmBudgetExtra(realm, world, 'diplomacyAndPatronage', cost);
      recordRealmJournalEntry(realm, world, {
        statementScope: 'Operating',
        debitAccount: 'Chancery, Diplomacy & Patronage Expense',
        creditAccount: 'Crown Fisc Cash Vault',
        amount: cost,
        memo: `Privy Council session convened (${ctx.source})`,
        counterparty: 'Royal Privy Council',
      });
      appendToLedger(world, {
        id: `hist_council_${world.currentYear}_${world.month || 1}_${realm.id}`,
        year: world.currentYear || 1042,
        month: world.month || 1,
        category: 'Diplomacy',
        title: `Privy Council Convened in ${realm.name}`,
        description: `${monarch?.name || 'The Crown'} consulted the Privy Council (${cost}g), tempering tyranny and soothing grievances.`,
        realmId: realm.id,
        primaryActorId: monarch?.id,
        sourceSystem: 'command_bus',
        severity: 'minor',
      });
    }

    return {
      ok: true,
      summary: `Privy Council convened (-${cost}g, -5 unrest, -3 tyranny, +8 prestige).`,
      errors: [],
      costGold: cost,
    };
  }

  if (action.verb === 'delegate_council_portfolio') {
    const inv = checkVerbInvariants('delegate_council_portfolio', world, { realmId: realm.id });
    const labels: Record<typeof action.portfolio, string> = {
      steward_fiscal: 'Steward · Fiscal Oversight',
      marshal_levies: 'Marshal · Levy Readiness',
      chancellor_pacts: 'Chancellor · Trade Envoys',
      justiciar_peace: 'Justiciar · Circuit Peace',
    };
    ctx.addGate({
      id: 'sovereign',
      label: 'Living Sovereign',
      satisfied: inv.ok,
    });
    ctx.emit({
      label: labels[action.portfolio],
      deltaText: action.enabled ? 'Delegated (reversible)' : 'Direct Crown Rule',
      tone: action.enabled ? 'positive' : 'neutral',
    });

    if (!inv.ok) {
      return {
        ok: false,
        summary: inv.failures[0]?.reason || 'Delegation blocked.',
        errors: inv.failures.map((f) => f.reason || f.id),
        costGold: 0,
      };
    }

    if (!ctx.dryRun) {
      if (!realm.councilTasks) realm.councilTasks = {};
      if (action.enabled) {
        realm.councilTasks[action.portfolio] = 'delegated';
      } else {
        delete realm.councilTasks[action.portfolio];
      }
      appendToLedger(world, {
        id: `hist_del_${world.currentYear}_${world.month || 1}_${realm.id}_${action.portfolio}_${action.enabled ? 'on' : 'off'}`,
        year: world.currentYear || 1042,
        month: world.month || 1,
        category: 'Diplomacy',
        title: `${realm.name}: ${labels[action.portfolio]} ${action.enabled ? 'Delegated' : 'Recalled'}`,
        description: action.enabled
          ? `The Crown signed a reversible delegation mandate for ${labels[action.portfolio]}.`
          : `The Crown revoked delegation and resumed direct oversight of ${labels[action.portfolio]}.`,
        realmId: realm.id,
        primaryActorId: monarch?.id,
        sourceSystem: 'command_bus',
        severity: 'minor',
      });
    }

    return {
      ok: true,
      summary: `${labels[action.portfolio]} ${action.enabled ? 'delegated' : 'returned to Crown'}.`,
      errors: [],
      costGold: 0,
    };
  }

  if (action.verb !== 'adjust_tax_policy') {
    return { ok: false, summary: 'Unknown command verb.', errors: ['Unknown command verb.'], costGold: 0 };
  }
  const inv = checkVerbInvariants('adjust_tax_policy', world, { realmId: realm.id });
  const prevPolicy: TaxPolicy = realm.budget?.taxPolicy || 'Normal';
  const nextPolicy: TaxPolicy = action.taxPolicy;
  ctx.addGate({
    id: 'sovereign',
    label: 'Living Sovereign',
    satisfied: inv.ok,
  });

  const taxOrder: Record<TaxPolicy, number> = { Low: 0, Normal: 1, High: 2, Extortionate: 3 };
  const shift = taxOrder[nextPolicy] - taxOrder[prevPolicy];
  ctx.emit({
    label: 'Tax Policy',
    deltaText: `${prevPolicy} → ${nextPolicy}`,
    tone: shift === 0 ? 'neutral' : shift > 0 ? 'negative' : 'positive',
  });
  ctx.emit({
    label: 'Estimated Unrest Drift',
    deltaText: shift === 0 ? '0' : shift > 0 ? `+${shift * 4} pressure` : `${shift * 4} relief`,
    tone: shift === 0 ? 'neutral' : shift > 0 ? 'negative' : 'positive',
  });

  if (!inv.ok) {
    return {
      ok: false,
      summary: inv.failures[0]?.reason || 'Tax decree blocked by invariants.',
      errors: inv.failures.map((f) => f.reason || f.id),
      costGold: 0,
    };
  }

  if (!ctx.dryRun && prevPolicy !== nextPolicy) {
    const budget = ensureRealmBudget(realm, world);
    budget.taxPolicy = nextPolicy;
    for (const b of realmBurgs) {
      b.unrest = Math.max(0, Math.min(100, Math.round(((b.unrest || 0) + shift * 2) * 10) / 10));
    }
    appendToLedger(world, {
      id: `hist_tax_${world.currentYear}_${world.month || 1}_${realm.id}_${nextPolicy.toLowerCase()}`,
      year: world.currentYear || 1042,
      month: world.month || 1,
      category: 'Diplomacy',
      title: `${realm.name} Sets ${nextPolicy} Taxation`,
      description: `By sovereign decree, ${realm.name} shifted royal taxation from ${prevPolicy} to ${nextPolicy}.`,
      realmId: realm.id,
      primaryActorId: monarch?.id,
      sourceSystem: 'command_bus',
      severity: 'minor',
    });
  }

  return {
    ok: true,
    summary:
      prevPolicy === nextPolicy
        ? `${realm.name} already observes ${nextPolicy} taxation.`
        : `Tax policy updated: ${prevPolicy} → ${nextPolicy}.`,
    errors: [],
    costGold: 0,
  };
}

/**
 * Pure preview path using the exact same handler and local calculations as execution.
 */
export function dryRunCommand(
  world: WorldState,
  action: PlayerCommandAction,
  source: CommandSource = 'player'
): Omit<CommandExecutionResult, 'nextWorld' | 'patches' | 'inversePatches'> {
  const previews: PreviewDelta[] = [];
  const gates: GateRequirement[] = [];
  const eventKey = computeCommandEventKey(
    action.realmId,
    action.verb,
    action,
    world.currentYear || 1042,
    world.month || 1
  );
  let res: { ok: boolean; summary: string; errors: string[]; costGold: number } = {
    ok: false,
    summary: '',
    errors: [],
    costGold: 0,
  };
  // Structural safety: run against a disposable Immer draft and discard it.
  // With structural sharing + autoFreeze off this is ~free when handlers honor
  // dryRun, and it quarantines any handler that forgets its `if (!ctx.dryRun)`.
  produce(world, (draft) => {
    res = runAction(draft, action, {
      dryRun: true,
      source,
      emit: (d) => previews.push(d),
      addGate: (g) => gates.push(g),
    });
  });
  return {
    ok: res.ok,
    eventKey,
    summary: res.summary,
    errors: res.errors,
    gates,
    previews,
  };
}

/**
 * Executes a command against an Immer draft, emitting forward & inverse patches
 * and guaranteeing zero silent mutation on failure.
 */
export function executeCommand(
  world: WorldState,
  action: PlayerCommandAction,
  source: CommandSource = 'player'
): CommandExecutionResult {
  const previews: PreviewDelta[] = [];
  const gates: GateRequirement[] = [];
  const eventKey = computeCommandEventKey(
    action.realmId,
    action.verb,
    action,
    world.currentYear || 1042,
    world.month || 1
  );

  let outcome = { ok: false, summary: '', errors: [] as string[], costGold: 0 };
  const [nextWorld, patches, inversePatches] = produceWithPatches(world, (draft) => {
    outcome = runAction(draft, action, {
      dryRun: false,
      source,
      emit: (d) => previews.push(d),
      addGate: (g) => gates.push(g),
    });
  });

  if (!outcome.ok) {
    return {
      ok: false,
      eventKey,
      summary: outcome.summary,
      errors: outcome.errors,
      gates,
      previews,
      nextWorld: world,
      patches: [],
      inversePatches: [],
    };
  }

  return {
    ok: true,
    eventKey,
    summary: outcome.summary,
    errors: [],
    gates,
    previews,
    nextWorld,
    patches,
    inversePatches,
  };
}

export function createCommandEnvelope(
  world: WorldState,
  action: PlayerCommandAction,
  source: CommandSource = 'player'
): CommandEnvelope {
  return {
    id: makeCommandId(world, action),
    eventKey: computeCommandEventKey(
      action.realmId,
      action.verb,
      action,
      world.currentYear || 1042,
      world.month || 1
    ),
    source,
    action,
    issuedYear: world.currentYear || 1042,
    issuedMonth: world.month || 1,
  };
}

export function undoCommandBatch(world: WorldState, batch: CommandBatchRecord): WorldState {
  if (!batch.inversePatches || batch.inversePatches.length === 0) return world;
  return applyPatches(world, batch.inversePatches);
}

/**
 * Resolves a sequential queue of commands inside a tick draft, revalidating each command
 * at its turn and returning lapsed command reasons instead of throwing.
 */
export function resolvePlayerCommandQueue(
  draft: WorldState,
  queue: CommandEnvelope[] | undefined
): { executed: string[]; lapsed: Array<{ id: string; verb: string; reason: string }> } {
  const executed: string[] = [];
  const lapsed: Array<{ id: string; verb: string; reason: string }> = [];
  if (!queue || queue.length === 0) return { executed, lapsed };

  const seenKeys = new Set<string>();
  for (const env of queue) {
    if (seenKeys.has(env.eventKey)) {
      lapsed.push({ id: env.id, verb: env.action.verb, reason: 'Duplicate command skipped (idempotent).' });
      continue;
    }
    seenKeys.add(env.eventKey);
    const res = runAction(draft, env.action, {
      dryRun: false,
      source: env.source,
      emit: () => {},
      addGate: () => {},
    });
    if (res.ok) {
      executed.push(env.id);
    } else {
      lapsed.push({ id: env.id, verb: env.action.verb, reason: res.summary });
    }
  }
  return { executed, lapsed };
}
