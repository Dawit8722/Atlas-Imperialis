// src/engine/fiscalSnapshotEngine.ts
// T4: Single Fiscal Snapshot Schema (integer copper, 1/100 gold)
// Exact identities:
//   1. sum(revenueLines) - sum(expenseLines) === netMonthlyCu
//   2. openingCashCu + netMonthlyCu + sum(transferLines) === closingCashCu

import type { Realm, RealmBudgetReport, WorldState } from '../types/world';

export type FiscalProvenance = 'computed' | 'estimated';

export interface FiscalLineCu {
  code: string;
  label: string;
  amountCu: number;
  category: 'revenue' | 'expense' | 'transfer';
}

export interface RealmFiscalSnapshot {
  realmId: string;
  year: number;
  month: number;
  provenance: FiscalProvenance;
  openingCashCu: number;
  revenueLines: FiscalLineCu[];
  expenseLines: FiscalLineCu[];
  transferLines: FiscalLineCu[];
  totalRevenueCu: number;
  totalExpenseCu: number;
  totalTransferCu: number;
  netMonthlyCu: number;
  closingCashCu: number;
  /** Raw reconciliation residual BEFORE the 8999 plug is applied. Optional for legacy-save compat. */
  residualBridgeCu?: number;
}

export interface FiscalIdentityCheck {
  /** Structural display identities (sums match totals). Tautological by construction. */
  ok: boolean;
  /** REAL accounting gate: the 8999 reconciliation bridge is bounded. Fail = drift. */
  bridgeOk: boolean;
  pnlDiffCu: number;
  cashDiffCu: number;
  bridgeCu: number;
  bridgeLimitCu: number;
  errors: string[];
}

/** Drift bound: max(50g absolute floor, 2% of monthly throughput). Tune HERE only. */
export const FISCAL_BRIDGE_FLOOR_CU = 5000;
export const FISCAL_BRIDGE_THROUGHPUT_PCT = 0.02;

export function goldToCopper(gold: number | undefined): number {
  if (!Number.isFinite(gold)) return 0;
  return Math.round((gold as number) * 100);
}

export function copperToGold(cu: number): number {
  return Math.round(cu) / 100;
}

function sumCu(lines: FiscalLineCu[]): number {
  let total = 0;
  for (let i = 0; i < lines.length; i++) {
    total += lines[i].amountCu;
  }
  return total;
}

/**
 * Emits a canonical integer-copper RealmFiscalSnapshot directly from a realm's
 * settled or estimated RealmBudgetReport and optional period cash-flow snapshot.
 */
export function emitRealmFiscalSnapshot(
  realm: Realm,
  world: WorldState,
  provenance: FiscalProvenance = 'computed',
  reportOverride?: RealmBudgetReport
): RealmFiscalSnapshot {
  const report = reportOverride || realm.budget?.lastReport;
  const periodHistory = realm.budget?.periodHistory;
  const latest =
    periodHistory && periodHistory.length > 0
      ? periodHistory[periodHistory.length - 1]
      : undefined;

  const revenueLines: FiscalLineCu[] = [
    { code: '4010', label: 'Crown Domain Taxation', amountCu: goldToCopper(report?.domainTax), category: 'revenue' },
    { code: '4020', label: 'Vassal Feudal Tribute & Tax', amountCu: goldToCopper(report?.vassalTax), category: 'revenue' },
    { code: '4030', label: 'Scutage & Feudal Aids', amountCu: goldToCopper(report?.scutageAndAidsIncome), category: 'revenue' },
    { code: '4040', label: 'Customs, Port Duties & Tariffs', amountCu: goldToCopper(report?.customsTariffs), category: 'revenue' },
    { code: '4050', label: 'Suzerain Tribute Income', amountCu: goldToCopper(report?.tributeIncome), category: 'revenue' },
    { code: '4060', label: 'Sovereign Minting & Seigniorage', amountCu: goldToCopper(report?.mintingIncome), category: 'revenue' },
  ];

  const expenseLines: FiscalLineCu[] = [
    { code: '5010', label: 'Royal Household Civil List', amountCu: goldToCopper(report?.civilListStipend), category: 'expense' },
    { code: '5020', label: 'Standing Army Maintenance', amountCu: goldToCopper(report?.armyMaintenance), category: 'expense' },
    { code: '5030', label: 'Castles & Garrison Upkeep', amountCu: goldToCopper(report?.castleAndGarrisonUpkeep), category: 'expense' },
    { code: '5040', label: 'Arms, Arsenal & Supplies', amountCu: goldToCopper(report?.armsAndSuppliesUpkeep), category: 'expense' },
    { code: '6010', label: 'Administration & Justice', amountCu: goldToCopper(report?.administrationAndJustice), category: 'expense' },
    { code: '6020', label: 'Diplomacy & Noble Patronage', amountCu: goldToCopper(report?.diplomacyAndPatronage), category: 'expense' },
    { code: '6030', label: 'Religious & Abbey Patronage', amountCu: goldToCopper(report?.religiousPatronage), category: 'expense' },
    { code: '6040', label: 'Royal Ransoms Disbursed', amountCu: goldToCopper(report?.ransomsPaid), category: 'expense' },
    { code: '6050', label: 'Suzerain Tribute Paid', amountCu: goldToCopper(report?.tributePaid), category: 'expense' },
    { code: '6060', label: 'Debt Interest Service', amountCu: goldToCopper(report?.loanInterest), category: 'expense' },
    { code: '7020', label: 'Infrastructure & Building Subsidies', amountCu: goldToCopper(report?.buildingSubsidies), category: 'expense' },
  ];

  // Financing & non-P&L balance-sheet transfers (explicitly excluded from P&L)
  const pending = realm.budget?.pendingCycleTotals;
  const debtIssuedCu = latest
    ? goldToCopper(latest.debtIssued)
    : goldToCopper(pending?.debtIssued);
  const debtRepaidCu = latest
    ? goldToCopper(latest.debtRepaid)
    : goldToCopper(pending?.debtRepaid);
  const privyCu = latest
    ? goldToCopper(latest.privyTransfer)
    : goldToCopper(pending?.privyContribution);
  const debasementCu = latest
    ? goldToCopper(latest.debasementProceeds ?? 0)
    : goldToCopper(pending?.debasementProceeds);
  const warPlunderCu = latest ? goldToCopper(latest.plunderAndIndemnityIncome ?? 0) : 0;
  const indemnityPaidCu = latest ? goldToCopper(latest.indemnityPaid ?? 0) : 0;
  const fleetCharterCu = latest ? goldToCopper(latest.fleetCharterOutflow ?? 0) : 0;
  const militaryCapexCu = latest ? goldToCopper(latest.militaryCapex ?? 0) : 0;
  const unreconciledCu = latest ? goldToCopper(latest.unreconciledMovement ?? 0) : 0;

  const transferLines: FiscalLineCu[] = [
    { code: '8010', label: 'Domestic Bond Proceeds', amountCu: debtIssuedCu, category: 'transfer' },
    { code: '8020', label: 'Domestic Bond Repayments', amountCu: -debtRepaidCu, category: 'transfer' },
    { code: '8030', label: 'Privy Purse Capital Transfer', amountCu: privyCu, category: 'transfer' },
    { code: '8040', label: 'Debasement Bullion Proceeds', amountCu: debasementCu, category: 'transfer' },
    { code: '8050', label: 'War Plunder & Reparations Received', amountCu: warPlunderCu, category: 'transfer' },
    { code: '8060', label: 'War Indemnities Paid', amountCu: -indemnityPaidCu, category: 'transfer' },
    { code: '8070', label: 'Fleet Charter Capital Outflow', amountCu: -fleetCharterCu, category: 'transfer' },
    { code: '8080', label: 'Military Recruitment CapEx', amountCu: -militaryCapexCu, category: 'transfer' },
  ];

  const totalRevenueCu = sumCu(revenueLines);
  const totalExpenseCu = sumCu(expenseLines);
  const netMonthlyCu = totalRevenueCu - totalExpenseCu;

  const closingCashCu = goldToCopper(realm.treasury);
  const openingCashCu = latest
    ? goldToCopper(latest.openingCrownCash)
    : closingCashCu - netMonthlyCu - sumCu(transferLines);

  // Reconciliation plug (code 8999): keeps the DISPLAY identity exact, but the raw
  // residual is preserved as `residualBridgeCu` so the drift gate can bound it.
  // The plug is a disclosed bridge line, never a silent balancer.
  const baseTransfersCu = sumCu(transferLines);
  const residualCu = closingCashCu - (openingCashCu + netMonthlyCu + baseTransfersCu);
  if (residualCu !== 0) {
    transferLines.push({
      code: '8999',
      label: unreconciledCu !== 0 ? 'Unreconciled Treasury Movement' : 'Multi-Month Timing & Accrual Bridge',
      amountCu: residualCu,
      category: 'transfer',
    });
  }

  const totalTransferCu = sumCu(transferLines);

  return {
    realmId: realm.id,
    year: latest?.year ?? world.currentYear ?? 1042,
    month: latest?.month ?? world.month ?? 1,
    provenance,
    openingCashCu,
    revenueLines,
    expenseLines,
    transferLines,
    totalRevenueCu,
    totalExpenseCu,
    totalTransferCu,
    netMonthlyCu,
    closingCashCu,
    residualBridgeCu: residualCu,
  };
}

/**
 * Verifies both exact integer-copper fiscal identities with ZERO tolerance:
 *   totalRevenueCu - totalExpenseCu === netMonthlyCu
 *   openingCashCu + netMonthlyCu + totalTransferCu === closingCashCu
 */
export function verifyFiscalSnapshotIdentities(
  snap:
    | RealmFiscalSnapshot
    | {
        openingCashCu: number;
        totalRevenueCu: number;
        totalExpenseCu: number;
        totalTransferCu: number;
        netMonthlyCu: number;
        closingCashCu: number;
        residualBridgeCu?: number;
      }
): FiscalIdentityCheck {
  const errors: string[] = [];
  const hasLines = 'revenueLines' in snap && Array.isArray(snap.revenueLines);
  const revSum = hasLines ? sumCu(snap.revenueLines) : snap.totalRevenueCu;
  const expSum = hasLines ? sumCu(snap.expenseLines) : snap.totalExpenseCu;
  const xferSum = hasLines ? sumCu(snap.transferLines) : snap.totalTransferCu;
  const pnlDiffCu = revSum - expSum - snap.netMonthlyCu;
  const cashDiffCu = snap.openingCashCu + snap.netMonthlyCu + xferSum - snap.closingCashCu;

  if (hasLines) {
    if (revSum !== snap.totalRevenueCu) {
      errors.push(`revenueLines sum (${revSum}) !== totalRevenueCu (${snap.totalRevenueCu})`);
    }
    if (expSum !== snap.totalExpenseCu) {
      errors.push(`expenseLines sum (${expSum}) !== totalExpenseCu (${snap.totalExpenseCu})`);
    }
    if (xferSum !== snap.totalTransferCu) {
      errors.push(`transferLines sum (${xferSum}) !== totalTransferCu (${snap.totalTransferCu})`);
    }
  }
  if (pnlDiffCu !== 0) {
    errors.push(`P&L identity broken by ${pnlDiffCu}cu`);
  }
  if (cashDiffCu !== 0) {
    errors.push(`Cash roll-forward broken by ${cashDiffCu}cu`);
  }

  // Drift gate: bound the reconciliation plug. Legacy snapshots derive it from the 8999 line.
  const bridgeCu =
    snap.residualBridgeCu ??
    (hasLines
      ? snap.transferLines.filter((l) => l.code === '8999').reduce((a, l) => a + l.amountCu, 0)
      : 0);
  const nonPlugTransfers = hasLines
    ? snap.transferLines.filter((l) => l.code !== '8999').reduce((a, l) => a + Math.abs(l.amountCu), 0)
    : Math.abs(snap.totalTransferCu - bridgeCu);
  const throughputCu = snap.totalRevenueCu + snap.totalExpenseCu + nonPlugTransfers;
  const bridgeLimitCu = Math.max(
    FISCAL_BRIDGE_FLOOR_CU,
    Math.ceil(throughputCu * FISCAL_BRIDGE_THROUGHPUT_PCT)
  );
  const bridgeOk = Math.abs(bridgeCu) <= bridgeLimitCu;

  return {
    ok: errors.length === 0,
    bridgeOk,
    pnlDiffCu,
    cashDiffCu,
    bridgeCu,
    bridgeLimitCu,
    errors,
  };
}
