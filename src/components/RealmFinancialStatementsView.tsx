import React, { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import type { RealmFinancialStatements, StatementLineItem } from '../engine/realmAccountingEngine';

export type FinancialStatementTab =
  | 'balance_sheet'
  | 'income_statement'
  | 'cash_flow'
  | 'general_ledger';

export interface RealmFinancialStatementsViewProps {
  statements: RealmFinancialStatements;
  activeStatement: FinancialStatementTab;
  showExportButton?: boolean;
  onExportCsv?: () => void;
  onExportConsolidatedCsv?: () => void;
}

function fmtGold(n: number, signed = false): string {
  const val = Number.isFinite(n) ? n : 0;
  const formatted = Math.abs(val).toLocaleString(undefined, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  if (val < -0.05) return `-${formatted}g`;
  if (signed && val > 0.05) return `+${formatted}g`;
  return `${formatted}g`;
}

function csvEscape(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function exportFinancialStatementCsv(
  statements: RealmFinancialStatements,
  statement: FinancialStatementTab
): void {
  const slug = statements.realm.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  let filename = `${slug}-${statement}-year-${statements.asOfYear}-m${statements.asOfMonth}.csv`;
  let headers: string[] = [];
  let body: Array<Array<string | number>> = [];

  if (statement === 'balance_sheet') {
    headers = ['Section', 'Code', 'Account', 'Note', 'Balance (Gold)', 'Pct of Scope'];
    body = [
      ...statements.balanceSheetLines.map((line) => [
        line.section,
        line.code,
        line.account,
        line.note,
        line.amount,
        statements.totalAssets > 0 ? Math.round((line.amount / statements.totalAssets) * 1000) / 10 : 0,
      ]),
      [],
      ['Memorandum', 'Code', 'Account', 'Note', 'Balance (Gold)', 'Pct of Market Wealth'],
      ...statements.marketWealthLines.map((line) => [
        line.section,
        line.code,
        line.account,
        line.note,
        line.amount,
        statements.nationalMarketWealth > 0
          ? Math.round((line.amount / statements.nationalMarketWealth) * 1000) / 10
          : 0,
      ]),
    ];
  } else if (statement === 'income_statement') {
    headers = ['Section', 'Code', 'Account', 'Note', 'Monthly (Gold)', 'Annualized 12x (Gold)', 'Share %'];
    body = statements.incomeStatementLines.map((line) => [
      line.section,
      line.code,
      line.account,
      line.note,
      line.amount,
      line.annualized ?? Math.round(line.amount * 120) / 10,
      line.sharePct ?? 0,
    ]);
  } else if (statement === 'cash_flow') {
    headers = ['Section', 'Code', 'Item', 'Note', 'Cash Impact (Gold)'];
    body = statements.cashFlowLines.map((line) => [
      line.section,
      line.code,
      line.account,
      line.note,
      line.amount,
    ]);
    if (statements.periodHistory.length > 0) {
      body.push([]);
      body.push(['Settled History', 'Year', 'Month', 'Opening Cash', 'Operating CF', 'Investing CF', 'Financing CF', 'Net Change', 'Closing Cash']);
      for (const p of statements.periodHistory) {
        body.push([
          'Period Close',
          p.year,
          p.month,
          p.openingCrownCash,
          p.operatingCashFlow,
          p.investingCashFlow,
          p.financingCashFlow,
          p.netCashChange,
          p.closingCrownCash,
        ]);
      }
    }
  } else {
    headers = ['Year', 'Month', 'Scope', 'Debit Account', 'Credit Account', 'Amount (Gold)', 'Memo', 'Counterparty'];
    body = statements.journalEntries.map((je) => [
      je.year,
      je.month,
      je.statementScope,
      je.debitAccount,
      je.creditAccount,
      je.amount,
      je.memo,
      je.counterparty || '',
    ]);
  }

  const lines = [headers, ...body].map((row) => row.map(csvEscape).join(','));
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function renderToneClass(line: StatementLineItem): string {
  if (line.isTotal && line.tone === 'highlight') return 'text-amber-200 font-bold';
  if (line.tone === 'positive') return 'text-emerald-400';
  if (line.tone === 'negative') return 'text-rose-400';
  if (line.tone === 'highlight') return 'text-amber-200';
  return 'text-stone-200';
}

export const RealmFinancialStatementsView: React.FC<RealmFinancialStatementsViewProps> = ({
  statements,
  activeStatement,
  showExportButton = false,
  onExportCsv,
  onExportConsolidatedCsv,
}) => {
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [scopeFilter, setScopeFilter] = useState<string>('all');
  const [historyView, setHistoryView] = useState<'monthly' | 'annual'>('monthly');
  const [historyYearFilter, setHistoryYearFilter] = useState<string>('all');

  const historyYears = useMemo(() => {
    const set = new Set<number>();
    for (const p of statements.periodHistory) set.add(p.year);
    return Array.from(set).sort((a, b) => b - a);
  }, [statements.periodHistory]);

  const annualPeriodHistory = useMemo(() => {
    const byYear = new Map<
      number,
      {
        year: number;
        monthsCount: number;
        openingCrownCash: number;
        operatingCashFlow: number;
        investingCashFlow: number;
        financingCashFlow: number;
        netCashChange: number;
        closingCrownCash: number;
        netEquity: number;
      }
    >();
    const asc = [...statements.periodHistory].sort((a, b) => a.year - b.year || a.month - b.month);
    for (const p of asc) {
      const existing = byYear.get(p.year) || {
        year: p.year,
        monthsCount: 0,
        openingCrownCash: p.openingCrownCash,
        operatingCashFlow: 0,
        investingCashFlow: 0,
        financingCashFlow: 0,
        netCashChange: 0,
        closingCrownCash: p.closingCrownCash,
        netEquity: p.netEquity,
      };
      existing.monthsCount += 1;
      existing.operatingCashFlow = Math.round((existing.operatingCashFlow + p.operatingCashFlow) * 10) / 10;
      existing.investingCashFlow = Math.round((existing.investingCashFlow + p.investingCashFlow) * 10) / 10;
      existing.financingCashFlow = Math.round((existing.financingCashFlow + p.financingCashFlow) * 10) / 10;
      existing.netCashChange = Math.round((existing.netCashChange + p.netCashChange) * 10) / 10;
      existing.closingCrownCash = p.closingCrownCash;
      existing.netEquity = p.netEquity;
      byYear.set(p.year, existing);
    }
    return Array.from(byYear.values()).sort((a, b) => b.year - a.year);
  }, [statements.periodHistory]);

  const kpis = useMemo(() => {
    if (activeStatement === 'balance_sheet') {
      return [
        { label: 'Crown Assets', value: fmtGold(statements.totalAssets), tone: 'amber' as const },
        { label: 'Crown Liabilities', value: fmtGold(statements.totalLiabilities), tone: statements.totalLiabilities > 0 ? ('rose' as const) : ('default' as const) },
        { label: 'Crown Equity', value: fmtGold(statements.totalEquity), tone: 'emerald' as const },
        { label: 'Debt / Annual GDP', value: `${statements.debtToAnnualGdpPct}% · ${statements.currentRatio}x Liq`, tone: statements.debtToAnnualGdpPct > 60 ? ('rose' as const) : ('default' as const) },
      ];
    }
    if (activeStatement === 'income_statement') {
      return [
        { label: 'Monthly Revenue', value: fmtGold(statements.totalRevenue, true), tone: 'emerald' as const },
        { label: 'Defense & Court OpEx', value: fmtGold(-(statements.defenseCostTotal + statements.operatingExpenseTotal)), tone: 'rose' as const },
        { label: 'Net Sovereign Income', value: fmtGold(statements.netIncome, true), tone: statements.netIncome >= 0 ? ('emerald' as const) : ('rose' as const) },
        { label: 'Operating Margin', value: `${statements.operatingMarginPct}% · ${statements.runwayMonthsLabel}`, tone: statements.operatingMarginPct >= 0 ? ('amber' as const) : ('rose' as const) },
      ];
    }
    if (activeStatement === 'cash_flow') {
      return [
        { label: 'Operating Cash Flow', value: fmtGold(statements.operatingCashFlow, true), tone: statements.operatingCashFlow >= 0 ? ('emerald' as const) : ('rose' as const) },
        { label: 'Investing Cash Flow', value: fmtGold(statements.investingCashFlow, true), tone: 'default' as const },
        { label: 'Financing Cash Flow', value: fmtGold(statements.financingCashFlow, true), tone: 'amber' as const },
        { label: 'Ending Crown Cash', value: fmtGold(statements.closingCrownCash), tone: 'amber' as const },
      ];
    }
    const balanced = Math.abs(statements.trialDebitTotal - statements.trialCreditTotal) < 0.2;
    return [
      { label: 'Journal Postings', value: statements.journalEntries.length.toLocaleString(), tone: 'default' as const },
      { label: 'Total Debits Posted', value: fmtGold(statements.trialDebitTotal), tone: 'amber' as const },
      { label: 'Total Credits Posted', value: fmtGold(statements.trialCreditTotal), tone: 'amber' as const },
      { label: 'Trial Balance', value: balanced ? 'Reconciled' : 'Out of Balance', tone: balanced ? ('emerald' as const) : ('rose' as const) },
    ];
  }, [statements, activeStatement]);

  const filteredJournal = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase();
    return statements.journalEntries.filter((je) => {
      if (scopeFilter !== 'all' && je.statementScope !== scopeFilter) return false;
      if (!q) return true;
      return `${je.debitAccount} ${je.creditAccount} ${je.memo} ${je.counterparty || ''} ${je.statementScope}`
        .toLowerCase()
        .includes(q);
    });
  }, [statements.journalEntries, ledgerSearch, scopeFilter]);

  const handleDownload = () => {
    if (onExportCsv) onExportCsv();
    else exportFinancialStatementCsv(statements, activeStatement);
  };

  return (
    <div className="flex flex-col min-w-0">
      {/* Realm Currency & Reporting Basis Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] bg-stone-950/70 px-4 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 min-w-0 text-stone-300">
          <span className="font-semibold text-amber-200">{statements.realm.name}</span>
          <span className="font-mono tabular-nums text-stone-400">
            Period: Year {statements.asOfYear}, Month {statements.asOfMonth}
          </span>
          <span className="text-stone-400">
            Standard: {statements.currencyName} ({statements.currencyStandard}, {statements.coinPurityPct}% purity)
          </span>
          <span className="text-stone-500">
            Basis: {statements.hasSettledHistory ? 'Settled Exchequer Books' : 'Opening Baseline Assessment'}
          </span>
        </div>
        {showExportButton && (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownload}
              className="flex items-center gap-1.5 rounded border border-white/[0.08] bg-stone-900 px-2.5 py-1 text-xs font-medium text-stone-200 hover:bg-stone-800 hover:text-white transition-colors cursor-pointer shrink-0"
            >
              <Download className="h-3.5 w-3.5 text-amber-400 shrink-0" />
              <span>Download CSV</span>
            </button>
            {onExportConsolidatedCsv && (
              <button
                type="button"
                onClick={onExportConsolidatedCsv}
                className="flex items-center gap-1.5 rounded border border-amber-500/40 bg-amber-950/40 px-2.5 py-1 text-xs font-medium text-amber-200 hover:bg-amber-900/50 hover:text-white transition-colors cursor-pointer shrink-0"
              >
                <Download className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                <span>All-Realms Ledger (CSV)</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* 4-Metric Statement KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 border-b border-white/[0.08] bg-stone-950/40 px-4 py-3">
        {kpis.map((k) => (
          <div key={k.label} className="min-w-0">
            <div className="text-[11px] text-stone-400 truncate">{k.label}</div>
            <div
              className={`mt-0.5 font-mono text-sm sm:text-base font-semibold tabular-nums truncate ${
                k.tone === 'amber'
                  ? 'text-amber-200'
                  : k.tone === 'emerald'
                    ? 'text-emerald-400'
                    : k.tone === 'rose'
                      ? 'text-rose-400'
                      : 'text-stone-100'
              }`}
            >
              {k.value}
            </div>
          </div>
        ))}
      </div>

      {/* Statement Body */}
      {activeStatement === 'balance_sheet' && (
        <div className="flex flex-col">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 bg-stone-950/95 border-b border-white/[0.08]">
                <tr>
                  <th className="px-3 py-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400 w-20">Code</th>
                  <th className="px-3 py-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400">Section &amp; Account</th>
                  <th className="px-3 py-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400">Valuation Basis</th>
                  <th className="px-3 py-2 text-right font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400">Balance</th>
                  <th className="px-3 py-2 text-right font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400 w-24">% Crown</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {statements.balanceSheetLines.map((line, i) => {
                  const prevSection = i > 0 ? statements.balanceSheetLines[i - 1].section : null;
                  const showSectionHead = !line.isTotal && line.section !== prevSection;
                  const pct =
                    statements.totalAssets > 0
                      ? `${((line.amount / statements.totalAssets) * 100).toFixed(1)}%`
                      : '0.0%';
                  const rowCls = line.isTotal
                    ? 'bg-amber-950/20 font-semibold border-y border-amber-500/25'
                    : line.isSubtotal
                      ? 'bg-stone-900/55 font-semibold border-t border-white/[0.08]'
                      : 'hover:bg-white/[0.02]';
                  return (
                    <React.Fragment key={line.id}>
                      {showSectionHead && (
                        <tr className="bg-stone-950/90">
                          <td colSpan={5} className="px-3 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-widest text-amber-300/80">
                            {line.section}
                          </td>
                        </tr>
                      )}
                      <tr className={rowCls}>
                        <td className="px-3 py-2 font-mono tabular-nums text-stone-500">{line.code}</td>
                        <td className={`px-3 py-2 ${line.isTotal || line.isSubtotal ? 'text-stone-100' : 'text-stone-200'}`}>
                          {line.account}
                        </td>
                        <td className="px-3 py-2 text-stone-400">{line.note}</td>
                        <td className={`px-3 py-2 text-right font-mono tabular-nums ${renderToneClass(line)}`}>
                          {fmtGold(line.amount)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-stone-400">
                          {pct}
                        </td>
                      </tr>
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Solvency & Credit Ratio Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 border-t border-white/[0.08] bg-stone-950/60 px-4 py-3 text-xs">
            <div>
              <div className="text-[11px] text-stone-400">Crown Liquid Ratio</div>
              <div className="font-mono tabular-nums font-semibold text-stone-100 mt-0.5">{statements.currentRatio}x</div>
            </div>
            <div>
              <div className="text-[11px] text-stone-400">Debt / Crown Assets</div>
              <div className="font-mono tabular-nums font-semibold text-stone-100 mt-0.5">{statements.debtToAssetsPct}%</div>
            </div>
            <div>
              <div className="text-[11px] text-stone-400">Domestic Credit Limit</div>
              <div className="font-mono tabular-nums font-semibold text-amber-200 mt-0.5">{fmtGold(statements.creditLimit)}</div>
            </div>
            <div>
              <div className="text-[11px] text-stone-400">External Bank Debt</div>
              <div className={`font-mono tabular-nums font-semibold mt-0.5 ${statements.externalBankDebt > 0 ? 'text-rose-400' : 'text-stone-300'}`}>
                {fmtGold(statements.externalBankDebt)}
              </div>
            </div>
          </div>

          {/* Separate Memorandum Disclosure: National & Municipal Market Wealth (Non-Crown) */}
          <div className="border-t border-white/[0.08] bg-stone-950/80">
            <div className="px-4 py-2.5 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-300">
                National &amp; Municipal Market Wealth (Non-Crown Memo)
              </span>
              <span className="text-[11px] text-stone-400">
                Private merchant stockpiles, civic floats &amp; bank equity — excluded from Crown Equity
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="border-b border-white/[0.08] bg-stone-950/90">
                  <tr>
                    <th className="px-3 py-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400 w-20">Code</th>
                    <th className="px-3 py-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400">Private / Municipal Account</th>
                    <th className="px-3 py-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400">Economic Scope</th>
                    <th className="px-3 py-2 text-right font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400">Valuation</th>
                    <th className="px-3 py-2 text-right font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400 w-24">% Market</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {statements.marketWealthLines.map((line) => {
                    const pct =
                      statements.nationalMarketWealth > 0
                        ? `${((line.amount / statements.nationalMarketWealth) * 100).toFixed(1)}%`
                        : '0.0%';
                    const rowCls = line.isTotal
                      ? 'bg-stone-900/70 font-semibold border-t border-white/[0.10]'
                      : 'hover:bg-white/[0.02]';
                    return (
                      <tr key={line.id} className={rowCls}>
                        <td className="px-3 py-2 font-mono tabular-nums text-stone-500">{line.code}</td>
                        <td className={`px-3 py-2 ${line.isTotal ? 'text-stone-100' : 'text-stone-300'}`}>
                          {line.account}
                        </td>
                        <td className="px-3 py-2 text-stone-400">{line.note}</td>
                        <td className={`px-3 py-2 text-right font-mono tabular-nums ${line.isTotal ? 'text-amber-200 font-bold' : 'text-stone-200'}`}>
                          {fmtGold(line.amount)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-stone-400">
                          {pct}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeStatement === 'income_statement' && (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 bg-stone-950/95 border-b border-white/[0.08]">
              <tr>
                <th className="px-3 py-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400 w-20">Code</th>
                <th className="px-3 py-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400">Revenue / Expense Line</th>
                <th className="px-3 py-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400">Fiscal Basis</th>
                <th className="px-3 py-2 text-right font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400">Monthly</th>
                <th className="px-3 py-2 text-right font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400">Annualized (12x)</th>
                <th className="px-3 py-2 text-right font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400 w-20">% Rev</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {statements.incomeStatementLines.map((line, i) => {
                const prevSection = i > 0 ? statements.incomeStatementLines[i - 1].section : null;
                const showSectionHead = !line.isTotal && line.section !== prevSection;
                const rowCls = line.isTotal
                  ? 'bg-amber-950/20 font-semibold border-y border-amber-500/25'
                  : line.isSubtotal
                    ? 'bg-stone-900/55 font-semibold border-t border-white/[0.08]'
                    : 'hover:bg-white/[0.02]';
                return (
                  <React.Fragment key={line.id}>
                    {showSectionHead && (
                      <tr className="bg-stone-950/90">
                        <td colSpan={6} className="px-3 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-widest text-amber-300/80">
                          {line.section}
                        </td>
                      </tr>
                    )}
                    <tr className={rowCls}>
                      <td className="px-3 py-2 font-mono tabular-nums text-stone-500">{line.code}</td>
                      <td className={`px-3 py-2 ${line.isTotal || line.isSubtotal ? 'text-stone-100' : 'text-stone-200'}`}>
                        {line.account}
                      </td>
                      <td className="px-3 py-2 text-stone-400">{line.note}</td>
                      <td className={`px-3 py-2 text-right font-mono tabular-nums ${renderToneClass(line)}`}>
                        {fmtGold(line.amount, true)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-stone-300">
                        {fmtGold(line.annualized ?? line.amount * 12, true)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-stone-400">
                        {(line.sharePct ?? 0).toFixed(1)}%
                      </td>
                    </tr>
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {activeStatement === 'cash_flow' && (
        <div className="flex flex-col">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 bg-stone-950/95 border-b border-white/[0.08]">
                <tr>
                  <th className="px-3 py-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400 w-24">Ref</th>
                  <th className="px-3 py-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400">Cash Flow Component</th>
                  <th className="px-3 py-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400">Mechanism &amp; Source</th>
                  <th className="px-3 py-2 text-right font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400">Cash Impact</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {statements.cashFlowLines.map((line, i) => {
                  const prevSection = i > 0 ? statements.cashFlowLines[i - 1].section : null;
                  const showSectionHead = !line.isTotal && line.section !== prevSection;
                  const isBalanceRow = line.id === 'cf-open' || line.id === 'cf-close';
                  const rowCls = line.isTotal
                    ? 'bg-amber-950/20 font-semibold border-y border-amber-500/25'
                    : line.isSubtotal
                      ? 'bg-stone-900/55 font-semibold border-t border-white/[0.08]'
                      : 'hover:bg-white/[0.02]';
                  return (
                    <React.Fragment key={line.id}>
                      {showSectionHead && (
                        <tr className="bg-stone-950/90">
                          <td colSpan={4} className="px-3 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-widest text-amber-300/80">
                            {line.section}
                          </td>
                        </tr>
                      )}
                      <tr className={rowCls}>
                        <td className="px-3 py-2 font-mono tabular-nums text-stone-500">{line.code}</td>
                        <td className={`px-3 py-2 ${line.isTotal || line.isSubtotal ? 'text-stone-100' : 'text-stone-200'}`}>
                          {line.account}
                        </td>
                        <td className="px-3 py-2 text-stone-400">{line.note}</td>
                        <td className={`px-3 py-2 text-right font-mono tabular-nums ${renderToneClass(line)}`}>
                          {fmtGold(line.amount, !isBalanceRow)}
                        </td>
                      </tr>
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Settled Multi-Period Cash Flow History (Two-Decade / 240-Month Archive) */}
          <div className="border-t border-white/[0.08] bg-stone-950/60">
            <div className="px-4 py-2.5 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-3">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-300">
                  Two-Decade Cash Flow Archive (Up to 20 Years / 240 Months)
                </span>
                <span className="font-mono tabular-nums text-[11px] text-stone-400">
                  {statements.periodHistory.length} closed month{statements.periodHistory.length === 1 ? '' : 's'} · {historyYears.length} year{historyYears.length === 1 ? '' : 's'}
                </span>
              </div>
              {statements.periodHistory.length > 0 && (
                <div className="flex items-center gap-2">
                  <div className="inline-flex rounded border border-white/[0.08] bg-stone-900 p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setHistoryView('monthly')}
                      className={`px-2 py-0.5 rounded-sm cursor-pointer transition-colors ${
                        historyView === 'monthly'
                          ? 'bg-amber-600/25 text-amber-200'
                          : 'text-stone-400 hover:text-stone-200'
                      }`}
                    >
                      Monthly (240m)
                    </button>
                    <button
                      type="button"
                      onClick={() => setHistoryView('annual')}
                      className={`px-2 py-0.5 rounded-sm cursor-pointer transition-colors ${
                        historyView === 'annual'
                          ? 'bg-amber-600/25 text-amber-200'
                          : 'text-stone-400 hover:text-stone-200'
                      }`}
                    >
                      Annual (20y)
                    </button>
                  </div>
                  {historyView === 'monthly' && historyYears.length > 1 && (
                    <select
                      value={historyYearFilter}
                      onChange={(e) => setHistoryYearFilter(e.target.value)}
                      className="rounded border border-white/[0.08] bg-stone-900 px-2 py-0.5 text-[11px] text-stone-200 focus:border-amber-500/60 focus:outline-none cursor-pointer"
                      aria-label="Filter Archive by Year"
                    >
                      <option value="all">All Years ({historyYears.length})</option>
                      {historyYears.map((yr) => (
                        <option key={yr} value={String(yr)}>
                          Year {yr} AC
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}
            </div>
            {statements.periodHistory.length === 0 ? (
              <div className="px-4 py-4 text-xs text-stone-400">
                No monthly treasury closes recorded yet. Advance the timeline by one month to settle and archive historical cash flow periods across a rolling 20-year ledger.
              </div>
            ) : historyView === 'annual' ? (
              <div className="overflow-x-auto max-h-[380px]">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 z-10 border-b border-white/[0.08] bg-stone-950/95">
                    <tr>
                      <th className="px-3 py-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400">Fiscal Year</th>
                      <th className="px-3 py-2 text-right font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400">Months</th>
                      <th className="px-3 py-2 text-right font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400">Opening Cash</th>
                      <th className="px-3 py-2 text-right font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400">Operating CF</th>
                      <th className="px-3 py-2 text-right font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400">Investing CF</th>
                      <th className="px-3 py-2 text-right font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400">Financing CF</th>
                      <th className="px-3 py-2 text-right font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400">Net Change</th>
                      <th className="px-3 py-2 text-right font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400">Year-End Cash</th>
                      <th className="px-3 py-2 text-right font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400">Year-End Equity</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {annualPeriodHistory.map((yr) => (
                      <tr key={yr.year} className="hover:bg-white/[0.02]">
                        <td className="px-3 py-2 font-mono tabular-nums text-amber-200 font-medium">
                          Year {yr.year} AC
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-stone-400">
                          {yr.monthsCount}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-stone-400">
                          {fmtGold(yr.openingCrownCash)}
                        </td>
                        <td className={`px-3 py-2 text-right font-mono tabular-nums ${yr.operatingCashFlow >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {fmtGold(yr.operatingCashFlow, true)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-stone-300">
                          {fmtGold(yr.investingCashFlow, true)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-amber-200">
                          {fmtGold(yr.financingCashFlow, true)}
                        </td>
                        <td className={`px-3 py-2 text-right font-mono tabular-nums ${yr.netCashChange >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {fmtGold(yr.netCashChange, true)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-stone-100 font-medium">
                          {fmtGold(yr.closingCrownCash)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-stone-300">
                          {fmtGold(yr.netEquity)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[380px]">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 z-10 border-b border-white/[0.08] bg-stone-950/95">
                    <tr>
                      <th className="px-3 py-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400">Period</th>
                      <th className="px-3 py-2 text-right font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400">Opening Cash</th>
                      <th className="px-3 py-2 text-right font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400">Operating CF</th>
                      <th className="px-3 py-2 text-right font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400">Investing CF</th>
                      <th className="px-3 py-2 text-right font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400">Financing CF</th>
                      <th className="px-3 py-2 text-right font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400">Net Change</th>
                      <th className="px-3 py-2 text-right font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400">Ending Cash</th>
                      <th className="px-3 py-2 text-right font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400">Ending Equity</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {statements.periodHistory
                      .filter((p) => historyYearFilter === 'all' || String(p.year) === historyYearFilter)
                      .slice()
                      .reverse()
                      .map((p, idx) => (
                        <tr key={`${p.year}-${p.month}-${idx}`} className="hover:bg-white/[0.02]">
                          <td className="px-3 py-2 font-mono tabular-nums text-stone-200">
                            Y{p.year} M{String(p.month).padStart(2, '0')}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-stone-400">
                            {fmtGold(p.openingCrownCash)}
                          </td>
                          <td className={`px-3 py-2 text-right font-mono tabular-nums ${p.operatingCashFlow >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                            {fmtGold(p.operatingCashFlow, true)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-stone-300">
                            {fmtGold(p.investingCashFlow, true)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-amber-200">
                            {fmtGold(p.financingCashFlow, true)}
                          </td>
                          <td className={`px-3 py-2 text-right font-mono tabular-nums ${p.netCashChange >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                            {fmtGold(p.netCashChange, true)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-stone-100 font-medium">
                            {fmtGold(p.closingCrownCash)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-stone-300">
                            {fmtGold(p.netEquity)}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {activeStatement === 'general_ledger' && (
        <div className="flex flex-col">
          {/* General Ledger Search & Scope Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-stone-950/60 px-4 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', 'Operating', 'Investing', 'Financing', 'Balance Sheet'] as const).map((sc) => {
                const active = scopeFilter === sc;
                return (
                  <button
                    key={sc}
                    type="button"
                    onClick={() => setScopeFilter(sc)}
                    className={`rounded border px-2.5 py-1 transition-colors cursor-pointer ${
                      active
                        ? 'border-amber-500/45 bg-amber-600/20 text-amber-200'
                        : 'border-white/[0.08] bg-stone-900 text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    {sc === 'all' ? 'All Scopes' : sc}
                  </button>
                );
              })}
            </div>
            <div className="relative min-w-[200px] sm:w-64">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-500" />
              <input
                type="text"
                value={ledgerSearch}
                onChange={(e) => setLedgerSearch(e.target.value)}
                placeholder="Filter accounts, memo, counterparty..."
                className="w-full rounded border border-white/[0.08] bg-stone-900 py-1 pl-8 pr-2.5 text-xs text-stone-100 placeholder:text-stone-500 focus:border-amber-500/60 focus:outline-none"
              />
            </div>
          </div>

          {/* Double-Entry Journal Entries Table */}
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 bg-stone-950/95 border-b border-white/[0.08]">
                <tr>
                  <th className="px-3 py-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400 w-24">Date</th>
                  <th className="px-3 py-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400 w-28">Scope</th>
                  <th className="px-3 py-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400">Debit Account (Dr)</th>
                  <th className="px-3 py-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400">Credit Account (Cr)</th>
                  <th className="px-3 py-2 text-right font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400">Amount</th>
                  <th className="px-3 py-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400">Memo &amp; Counterparty</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {filteredJournal.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-center text-stone-400">
                      No journal entries match the active search or scope filter.
                    </td>
                  </tr>
                ) : (
                  filteredJournal.map((je, idx) => (
                    <tr key={`${je.id}_${idx}`} className="hover:bg-white/[0.02]">
                      <td className="px-3 py-2 font-mono tabular-nums text-stone-400 whitespace-nowrap">
                        Y{je.year} M{String(je.month).padStart(2, '0')}
                      </td>
                      <td className="px-3 py-2 text-amber-200/90 whitespace-nowrap">{je.statementScope}</td>
                      <td className="px-3 py-2 text-stone-100 font-medium">{je.debitAccount}</td>
                      <td className="px-3 py-2 text-stone-300">{je.creditAccount}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-amber-200 whitespace-nowrap">
                        {fmtGold(je.amount)}
                      </td>
                      <td className="px-3 py-2 text-stone-400">
                        <span>{je.memo}</span>
                        {je.counterparty && (
                          <span className="text-stone-500"> · {je.counterparty}</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Account Trial Balance Summary */}
          <div className="border-t border-white/[0.08] bg-stone-950/60">
            <div className="px-4 py-2.5 border-b border-white/[0.06] flex items-center justify-between text-xs">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-300">
                General Ledger Trial Balance
              </span>
              <span className="font-mono tabular-nums text-[11px] text-emerald-400">
                Dr {fmtGold(statements.trialDebitTotal)} = Cr {fmtGold(statements.trialCreditTotal)}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="border-b border-white/[0.08] bg-stone-950/80">
                  <tr>
                    <th className="px-3 py-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400">Account Title</th>
                    <th className="px-3 py-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400 w-24">Class</th>
                    <th className="px-3 py-2 text-right font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400">Total Debits</th>
                    <th className="px-3 py-2 text-right font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400">Total Credits</th>
                    <th className="px-3 py-2 text-right font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400">Net Balance</th>
                    <th className="px-3 py-2 text-right font-mono text-[11px] font-semibold uppercase tracking-wider text-stone-400 w-20">Entries</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {statements.trialBalance.map((tb) => (
                    <tr key={tb.account} className="hover:bg-white/[0.02]">
                      <td className="px-3 py-2 text-stone-100 font-medium">{tb.account}</td>
                      <td className="px-3 py-2 text-stone-400">{tb.category}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-stone-200">
                        {fmtGold(tb.debitTotal)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-stone-200">
                        {fmtGold(tb.creditTotal)}
                      </td>
                      <td className={`px-3 py-2 text-right font-mono tabular-nums ${tb.netBalance >= 0 ? 'text-stone-100' : 'text-amber-200'}`}>
                        {fmtGold(tb.netBalance, true)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-stone-400">
                        {tb.postingsCount}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-amber-950/20 font-semibold border-t border-amber-500/25">
                    <td className="px-3 py-2 text-amber-200" colSpan={2}>
                      TRIAL BALANCE TOTALS
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-amber-200">
                      {fmtGold(statements.trialDebitTotal)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-amber-200">
                      {fmtGold(statements.trialCreditTotal)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-emerald-400">
                      {fmtGold(statements.trialDebitTotal - statements.trialCreditTotal)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-stone-300">
                      {statements.journalEntries.length}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
