import type {
  WorldState,
  Realm,
  Burg,
  Character,
  RealmBudgetReport,
  RealmFinancialJournalEntry,
  RealmFinancialPeriodSnapshot,
} from '../types/world';
import type { BankInstitution, BankLoan, RealmCurrency, BurgMarket } from '../types/economy';
import { getRealmGDP } from './economyEngine';

export interface StatementLineItem {
  id: string;
  section: string;
  code: string;
  account: string;
  note: string;
  amount: number;
  annualized?: number;
  sharePct?: number;
  isSubtotal?: boolean;
  isTotal?: boolean;
  tone?: 'neutral' | 'positive' | 'negative' | 'highlight';
}

export interface TrialBalanceAccount {
  account: string;
  category: 'Asset' | 'Liability' | 'Equity' | 'Revenue' | 'Expense';
  debitTotal: number;
  creditTotal: number;
  netBalance: number;
  postingsCount: number;
}

export interface RealmFinancialStatements {
  realm: Realm;
  asOfYear: number;
  asOfMonth: number;
  currencyName: string;
  currencyStandard: string;
  coinPurityPct: number;
  inflationPct: number;
  hasSettledHistory: boolean;

  // Balance Sheet
  balanceSheetLines: StatementLineItem[];
  currentAssetsTotal: number;
  fixedAssetsTotal: number;
  totalAssets: number;
  currentLiabilitiesTotal: number;
  longTermLiabilitiesTotal: number;
  totalLiabilities: number;
  totalEquity: number;
  crownCash: number;
  privyCash: number;
  municipalCash: number;
  inventoryValue: number;
  creditLimit: number;
  domesticDebt: number;
  externalBankDebt: number;

  // Income Statement
  incomeStatementLines: StatementLineItem[];
  totalRevenue: number;
  defenseCostTotal: number;
  grossSurplus: number;
  operatingExpenseTotal: number;
  operatingIncome: number;
  netNonOperating: number;
  netIncome: number;
  gdpMonthly: number;

  // Cash Flow Statement
  cashFlowLines: StatementLineItem[];
  operatingCashFlow: number;
  investingCashFlow: number;
  financingCashFlow: number;
  netCashChange: number;
  openingCrownCash: number;
  closingCrownCash: number;
  periodHistory: RealmFinancialPeriodSnapshot[];

  // Ratios
  currentRatio: number;
  debtToAssetsPct: number;
  debtToAnnualGdpPct: number;
  operatingMarginPct: number;
  runwayMonthsLabel: string;

  // General Ledger & Trial Balance
  journalEntries: RealmFinancialJournalEntry[];
  trialBalance: TrialBalanceAccount[];
  trialDebitTotal: number;
  trialCreditTotal: number;
}

export interface RealmFinancialOverviewRow {
  realm: Realm;
  sovereignName: string;
  crownCash: number;
  municipalCash: number;
  totalAssets: number;
  totalDebt: number;
  netEquity: number;
  monthlyRevenue: number;
  monthlyExpense: number;
  netIncome: number;
  operatingCashFlow: number;
  debtToGdpPct: number;
  coinPurityPct: number;
  isBankrupt: boolean;
}

function round1(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 10) / 10;
}

function round2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

function estimateBaselineReportForNewWorld(
  realm: Realm,
  monarch: Character | undefined,
  realmBurgs: Burg[],
  gdp: number,
  world: WorldState
): RealmBudgetReport {
  const burgBaseRev = realmBurgs.reduce(
    (sum, b) => sum + (b.economicLedger?.totalRevenue ?? Math.max(18, (b.developmentLevel || 25) * 1.1)),
    0
  );
  const ownedBurgs = monarch ? realmBurgs.filter((b) => b.ownerId === monarch.id) : realmBurgs.slice(0, 1);
  const domainShare = Math.max(0.18, Math.min(0.45, ownedBurgs.length / Math.max(1, realmBurgs.length)));
  const domainTax = round1(burgBaseRev * domainShare * 0.20);
  const vassalTax = round1(burgBaseRev * (1 - domainShare) * 0.08);

  const realmBurgIds = new Set(realmBurgs.map((b) => b.id));
  const burgMarkets = world.economy?.burgMarkets || world.burgMarkets || {};
  let customsTariffs = 0;
  for (const route of world.tradeNetwork?.routes || []) {
    const inA = realmBurgIds.has(route.fromBurgId);
    const inB = realmBurgIds.has(route.toBurgId);
    if (!inA && !inB) continue;
    const routeVolume = Math.min(12, route.trafficVolume || 1) * (route.isMaritime ? 3.2 : 1.8);
    if (inA) customsTariffs += routeVolume * (burgMarkets[route.fromBurgId]?.tariffRate || 0.05);
    if (inB) customsTariffs += routeVolume * (burgMarkets[route.toBurgId]?.tariffRate || 0.05);
  }
  customsTariffs = round1(
    customsTariffs > 0
      ? customsTariffs
      : realmBurgs.reduce((sum, b) => sum + (b.economicLedger?.tradeTolls ?? (b.tradeVolume || 40) * 0.08), 0) * 0.15
  );

  const mintingIncome = round1(realmBurgs.length === 0 ? 0 : Math.min(14 + gdp * 0.004, 1.5 + gdp * 0.012));

  const grossIn = domainTax + vassalTax + customsTariffs + mintingIncome;
  const civilListStipend = round1(grossIn * 0.12);
  const maintRate = realm.budget?.armyMaintenanceRate ?? 1.0;
  const monarchMaA = monarch?.menAtArms ?? 450;
  const armyMaintenance = round1(monarchMaA * 0.015 * maintRate);
  const fortCastles = realmBurgs.filter(
    (b) => b.type === 'Capital Citadel' || b.type === 'Border Fortress' || b.type === 'Royal Metropolis'
  ).length;
  const castleAndGarrisonUpkeep = round1((fortCastles * 0.4 + realmBurgs.length * 0.25) * (0.7 + 0.3 * maintRate));
  const armsAndSuppliesUpkeep = round1(monarchMaA * 0.003);
  const administrationAndJustice = round1(0.75 + realmBurgs.length * 0.22 + (realm.countyIds?.length || 2) * 0.18);
  const diplomacyAndPatronage = round1(0.55 + (realm.alliedRealmIds?.length || 0) * 0.35);
  const religiousPatronage = round1(0.45 + realmBurgs.length * 0.12);
  const loanInterest = round1((realm.budget?.domesticDebtOwed || 0) * 0.006);

  const totalOut =
    civilListStipend +
    armyMaintenance +
    castleAndGarrisonUpkeep +
    armsAndSuppliesUpkeep +
    administrationAndJustice +
    diplomacyAndPatronage +
    religiousPatronage +
    loanInterest;

  return {
    domainTax,
    vassalTax,
    scutageAndAidsIncome: 0,
    customsTariffs,
    mintingIncome,
    civilListStipend,
    armyMaintenance,
    castleAndGarrisonUpkeep,
    armsAndSuppliesUpkeep,
    ransomsPaid: 0,
    administrationAndJustice,
    diplomacyAndPatronage,
    religiousPatronage,
    buildingSubsidies: 0,
    loanInterest,
    netBalance: round1(grossIn - totalOut),
  };
}

function classifyAccountCategory(account: string): TrialBalanceAccount['category'] {
  const lower = account.toLowerCase();
  if (
    lower.includes('cash') ||
    lower.includes('fisc') ||
    lower.includes('purse') ||
    lower.includes('inventory') ||
    lower.includes('estate') ||
    lower.includes('infrastructure') ||
    lower.includes('receivable') ||
    lower.includes('arsenal') ||
    lower.includes('bank')
  ) {
    if (lower.includes('payable') || lower.includes('loan') || lower.includes('debt') || lower.includes('bond')) {
      return 'Liability';
    }
    return 'Asset';
  }
  if (lower.includes('payable') || lower.includes('bond') || lower.includes('debt') || lower.includes('loan')) {
    return 'Liability';
  }
  if (lower.includes('equity') || lower.includes('patrimony') || lower.includes('surplus') || lower.includes('capital')) {
    return 'Equity';
  }
  if (
    lower.includes('tax') ||
    lower.includes('revenue') ||
    lower.includes('tribute') ||
    lower.includes('tariff') ||
    lower.includes('minting') ||
    lower.includes('seigniorage') ||
    lower.includes('scutage')
  ) {
    return 'Revenue';
  }
  return 'Expense';
}

export function computeRealmFinancialStatements(realmId: string, world: WorldState): RealmFinancialStatements | null {
  const realm = (world.realms || []).find((r) => r.id === realmId);
  if (!realm) return null;

  const year = world.currentYear || 1042;
  const month = world.month || 1;
  const monarch = (world.characters || []).find((c) => c.id === realm.rulerId && c.isAlive !== false);
  const realmBurgs = (world.burgs || []).filter((b) => b.stateId === realm.id);
  const realmBurgIds = new Set(realmBurgs.map((b) => b.id));
  const realmCounties = (world.counties || []).filter((c) => c.realmId === realm.id);
  const realmCharIds = new Set(
    (world.characters || []).filter((c) => c.realmId === realm.id).map((c) => c.id)
  );
  const burgMarkets: Record<string, BurgMarket> = world.economy?.burgMarkets || world.burgMarkets || {};
  const gdpMonthly = Math.max(40, round1(getRealmGDP(realm.id, world)));

  const currency: RealmCurrency | undefined = world.economy?.realmCurrencies?.[realm.id];
  const coinPurity = world.economy?.realmCoinPurity?.[realm.id] ?? currency?.coinPurity ?? 1.0;

  // =========================================================================
  // 1. BALANCE SHEET COMPUTATION
  // =========================================================================
  const crownCash = round1(Math.max(0, realm.treasury ?? 0));
  const privyCash = round1(Math.max(0, monarch?.treasury ?? 0));
  const municipalCash = round1(
    realmBurgs.reduce((sum, b) => sum + Math.max(0, b.treasury ?? burgMarkets[b.id]?.treasury ?? 0), 0)
  );

  let inventoryValue = 0;
  for (const b of realmBurgs) {
    const bm = burgMarkets[b.id];
    if (!bm?.markets) continue;
    for (const cm of Object.values(bm.markets)) {
      if (!cm) continue;
      inventoryValue += Math.max(0, (cm.stockpile || 0) * (cm.currentPrice || cm.basePrice || 1));
    }
  }
  inventoryValue = round1(inventoryValue);

  const tradeReceivables = round1(
    (world.tradeNetwork?.caravans || [])
      .filter((cv) => !cv.isLooted && cv.fromBurgId && realmBurgIds.has(cv.fromBurgId))
      .reduce((sum, cv) => sum + Math.max(0, cv.cargoValue || 0), 0)
  );

  // Non-Current / Fixed Assets
  const realmProvinces = new Set(
    (world.provinces || []).filter((p) => p.realmId === realm.id).map((p) => p.id)
  );
  const realmHoldings = (world.holdings || []).filter(
    (h) => realmProvinces.has(h.provinceId) || realmCharIds.has(h.ownerId)
  );
  const landedEstatesValue =
    realmHoldings.length > 0
      ? round1(realmHoldings.reduce((s, h) => s + (h.baseTax || 4) * 24 + (h.dev || 25) * 6, 0))
      : round1(realmCounties.reduce((s, ct) => s + (ct.development || 30) * 18 + 260, 0));

  let infrastructureValue = 0;
  for (const b of realmBurgs) {
    const tierBase =
      b.type === 'Capital Citadel' || b.type === 'Royal Metropolis'
        ? 420
        : b.type === 'Border Fortress' || b.type === 'Trade Port'
          ? 280
          : b.type === 'Market Town'
            ? 160
            : 95;
    let slotLevels = 0;
    for (const sl of Object.values(b.buildingSlots || {})) {
      slotLevels += sl?.dilapidated ? (sl.level || 0) * 0.45 : sl?.level || 0;
    }
    const devFactor = 1 + (b.developmentLevel || 25) / 100;
    infrastructureValue += (tierBase + slotLevels * 55) * devFactor;
  }
  infrastructureValue = round1(infrastructureValue);

  const fieldedArmies = (world.armies || []).filter(
    (a) => (a.realmId === realm.id || a.attackerId === realm.id) && !a.isGarrison
  );
  const standingForceStrength =
    (monarch?.menAtArms || 0) + fieldedArmies.reduce((s, a) => s + Math.max(0, a.strength || 0), 0);
  const charteredShips = fieldedArmies.reduce((s, a) => s + (a.shipsChartered || 0), 0);
  const militaryArsenalValue = round1(standingForceStrength * 0.65 + charteredShips * 38);

  const domesticBankCapital = round1(
    (world.economy?.bankInstitutions || [])
      .filter((bk: BankInstitution) => realmBurgIds.has(bk.headquartersBurgId))
      .reduce((s, bk) => s + Math.max(0, bk.treasury || 0), 0)
  );

  const currentAssetsTotal = round1(
    crownCash + privyCash + municipalCash + inventoryValue + tradeReceivables
  );
  const fixedAssetsTotal = round1(
    landedEstatesValue + infrastructureValue + militaryArsenalValue + domesticBankCapital
  );
  const totalAssets = round1(currentAssetsTotal + fixedAssetsTotal);

  // Liabilities
  const domesticDebt = round1(Math.max(0, realm.budget?.domesticDebtOwed ?? 0));

  const externalLoans: BankLoan[] = [];
  const seenLoanIds = new Set<string>();
  for (const bk of world.economy?.bankInstitutions || []) {
    for (const ln of bk.activeLoans || []) {
      if (seenLoanIds.has(ln.id)) continue;
      if (ln.realmId === realm.id || realmCharIds.has(ln.borrowerId)) {
        seenLoanIds.add(ln.id);
        externalLoans.push(ln);
      }
    }
  }
  for (const ln of world.bankLoans || []) {
    if (seenLoanIds.has(ln.id)) continue;
    if (ln.realmId === realm.id || realmCharIds.has(ln.borrowerId)) {
      seenLoanIds.add(ln.id);
      externalLoans.push(ln);
    }
  }
  const externalBankDebt = round1(
    externalLoans.reduce((s, l) => s + Math.max(0, l.remainingBalance || 0), 0)
  );

  // Accrued monthly operating & interest payables (derived from active report rates)
  const rawReport = realm.budget?.lastReport;
  const hasSettledReport = Boolean(
    rawReport &&
      (rawReport.domainTax > 0 ||
        rawReport.vassalTax > 0 ||
        rawReport.armyMaintenance > 0 ||
        rawReport.civilListStipend > 0)
  );
  const report = hasSettledReport
    ? rawReport!
    : estimateBaselineReportForNewWorld(realm, monarch, realmBurgs, gdpMonthly, world);

  const accruedInterestPayable = round1(
    (report.loanInterest || 0) +
      externalLoans.reduce((s, l) => s + ((l.remainingBalance || 0) * (l.annualInterestRate || 0.08)) / 12, 0)
  );
  const accruedMilitaryCivicPayables = round1(
    ((report.armyMaintenance || 0) + (report.administrationAndJustice || 0)) * 0.25
  );

  const currentLiabilitiesTotal = round1(accruedInterestPayable + accruedMilitaryCivicPayables);
  const longTermLiabilitiesTotal = round1(domesticDebt + externalBankDebt);
  const totalLiabilities = round1(currentLiabilitiesTotal + longTermLiabilitiesTotal);

  // Sovereign Equity (reconciled identically: Equity = Assets - Liabilities)
  const totalEquity = round1(totalAssets - totalLiabilities);
  const crownPatrimony = round1(landedEstatesValue + infrastructureValue);
  const retainedSovereignReserves = round1(totalEquity - crownPatrimony);

  const balanceSheetLines: StatementLineItem[] = [
    {
      id: 'bs-curr-cash-crown',
      section: 'Current Assets',
      code: '1010',
      account: 'Crown Fisc Cash Vault',
      note: 'Liquid gold reserves in royal exchequer',
      amount: crownCash,
    },
    {
      id: 'bs-curr-cash-privy',
      section: 'Current Assets',
      code: '1020',
      account: 'Sovereign Privy Purse',
      note: monarch ? `Personal liquid holdings of ${monarch.name}` : 'Vacant throne privy reserve',
      amount: privyCash,
    },
    {
      id: 'bs-curr-cash-muni',
      section: 'Current Assets',
      code: '1030',
      account: 'Municipal & Market Treasuries',
      note: `Across ${realmBurgs.length} realm settlements`,
      amount: municipalCash,
    },
    {
      id: 'bs-curr-inv',
      section: 'Current Assets',
      code: '1200',
      account: 'Market Commodity Inventories',
      note: 'Mark-to-market stockpiles across domestic burgs',
      amount: inventoryValue,
    },
    {
      id: 'bs-curr-rec',
      section: 'Current Assets',
      code: '1300',
      account: 'Caravan & Trade Receivables',
      note: 'Unsettled cargo in transit from domestic ports & roads',
      amount: tradeReceivables,
    },
    {
      id: 'bs-curr-total',
      section: 'Current Assets',
      code: '1999',
      account: 'Total Current Assets',
      note: 'Liquid coin, municipal floats & working inventory',
      amount: currentAssetsTotal,
      isSubtotal: true,
    },
    {
      id: 'bs-fix-land',
      section: 'Fixed & Capital Assets',
      code: '1510',
      account: 'Crown & Feudal Estates',
      note: `${realmCounties.length} counties / ${realmHoldings.length || realmBurgs.length} capitalized seats`,
      amount: landedEstatesValue,
    },
    {
      id: 'bs-fix-infra',
      section: 'Fixed & Capital Assets',
      code: '1520',
      account: 'Civic Infrastructure & Fortifications',
      note: 'Walls, keeps, guild halls, markets & ports',
      amount: infrastructureValue,
    },
    {
      id: 'bs-fix-arsenal',
      section: 'Fixed & Capital Assets',
      code: '1540',
      account: 'Standing Forces & Chartered Fleet',
      note: `${standingForceStrength.toLocaleString()} arms & ${charteredShips} chartered vessels`,
      amount: militaryArsenalValue,
    },
    {
      id: 'bs-fix-bank',
      section: 'Fixed & Capital Assets',
      code: '1600',
      account: 'Domestic Patrician Banking Equity',
      note: 'Capital base of banking houses headquartered in realm',
      amount: domesticBankCapital,
    },
    {
      id: 'bs-fix-total',
      section: 'Fixed & Capital Assets',
      code: '1899',
      account: 'Total Fixed & Capital Assets',
      note: 'Real estate, fortifications, arms & banking holdings',
      amount: fixedAssetsTotal,
      isSubtotal: true,
    },
    {
      id: 'bs-assets-total',
      section: 'Total Assets',
      code: '1000',
      account: 'TOTAL ASSETS',
      note: 'Current + Fixed & Capital Assets',
      amount: totalAssets,
      isTotal: true,
      tone: 'highlight',
    },
    {
      id: 'bs-liab-accrued-int',
      section: 'Current Liabilities',
      code: '2010',
      account: 'Accrued Debt Service Payable',
      note: 'Current monthly interest due on bonds & bank notes',
      amount: accruedInterestPayable,
    },
    {
      id: 'bs-liab-accrued-op',
      section: 'Current Liabilities',
      code: '2020',
      account: 'Accrued Garrison & Chancery Payables',
      note: 'Accrued quarter-cycle wages & administrative writs',
      amount: accruedMilitaryCivicPayables,
    },
    {
      id: 'bs-liab-curr-total',
      section: 'Current Liabilities',
      code: '2099',
      account: 'Total Current Liabilities',
      note: 'Short-term accrued state obligations',
      amount: currentLiabilitiesTotal,
      isSubtotal: true,
    },
    {
      id: 'bs-liab-bonds',
      section: 'Long-Term Debt',
      code: '2210',
      account: 'Domestic Crown Bonds Payable',
      note: 'Internal sovereign debt underwritten by domestic guilds',
      amount: domesticDebt,
      tone: domesticDebt > 0 ? 'negative' : 'neutral',
    },
    {
      id: 'bs-liab-bank',
      section: 'Long-Term Debt',
      code: '2220',
      account: 'Patrician & Foreign Bank Notes',
      note: `${externalLoans.length} active external & noble loan contract(s)`,
      amount: externalBankDebt,
      tone: externalBankDebt > 0 ? 'negative' : 'neutral',
    },
    {
      id: 'bs-liab-lt-total',
      section: 'Long-Term Debt',
      code: '2299',
      account: 'Total Long-Term Liabilities',
      note: 'Domestic bonds + external patrician loans',
      amount: longTermLiabilitiesTotal,
      isSubtotal: true,
    },
    {
      id: 'bs-liab-total',
      section: 'Total Liabilities',
      code: '2000',
      account: 'TOTAL LIABILITIES',
      note: 'Current + Long-Term State Debt',
      amount: totalLiabilities,
      isTotal: true,
      tone: totalLiabilities > 0 ? 'negative' : 'neutral',
    },
    {
      id: 'bs-eq-patrimony',
      section: 'Sovereign Equity',
      code: '3010',
      account: 'Crown Patrimony & Landed Endowment',
      note: 'Original territorial & architectural capital stock',
      amount: crownPatrimony,
    },
    {
      id: 'bs-eq-retained',
      section: 'Sovereign Equity',
      code: '3020',
      account: 'Accumulated Reserves & Net Treasury Capital',
      note: 'Retained surplus, working inventories & net financial cushion',
      amount: retainedSovereignReserves,
      tone: retainedSovereignReserves >= 0 ? 'positive' : 'negative',
    },
    {
      id: 'bs-eq-total',
      section: 'Sovereign Equity',
      code: '3000',
      account: 'TOTAL SOVEREIGN EQUITY',
      note: 'Assets minus Liabilities (Net Worth)',
      amount: totalEquity,
      isTotal: true,
      tone: 'positive',
    },
    {
      id: 'bs-check',
      section: 'Accounting Identity',
      code: '3999',
      account: 'TOTAL LIABILITIES & EQUITY',
      note: 'Balances identically with Total Assets',
      amount: round1(totalLiabilities + totalEquity),
      isTotal: true,
      tone: 'highlight',
    },
  ];

  // =========================================================================
  // 2. INCOME STATEMENT (PROFIT & LOSS — MONTHLY & ANNUALIZED)
  // =========================================================================
  const domainTax = round1(report.domainTax || 0);
  const vassalTax = round1(report.vassalTax || 0);
  const scutageIncome = round1(report.scutageAndAidsIncome || 0);
  const customsTariffs = round1(report.customsTariffs || 0);
  const mintingIncome = round1(report.mintingIncome || 0);
  const operatingRevenue = round1(domainTax + vassalTax + scutageIncome + customsTariffs);
  const totalRevenue = round1(operatingRevenue + mintingIncome);

  const armyMaintenance = round1(report.armyMaintenance || 0);
  const castleUpkeep = round1(report.castleAndGarrisonUpkeep || 0);
  const armsSupplies = round1(report.armsAndSuppliesUpkeep || 0);
  const defenseCostTotal = round1(armyMaintenance + castleUpkeep + armsSupplies);
  const grossSurplus = round1(operatingRevenue - defenseCostTotal);

  const civilList = round1(report.civilListStipend || 0);
  const adminJustice = round1(report.administrationAndJustice || 0);
  const diplomacyPatronage = round1(report.diplomacyAndPatronage || 0);
  const religiousPatronage = round1(report.religiousPatronage || 0);
  const ransomsPaid = round1(report.ransomsPaid || 0);
  const operatingExpenseTotal = round1(
    civilList + adminJustice + diplomacyPatronage + religiousPatronage + ransomsPaid
  );
  const operatingIncome = round1(grossSurplus - operatingExpenseTotal);

  const buildingSubsidies = round1(report.buildingSubsidies || 0);
  const loanInterest = round1(report.loanInterest || 0);
  const netNonOperating = round1(mintingIncome - buildingSubsidies - loanInterest);
  const netIncome = round1(operatingIncome + netNonOperating);

  // PATCH 3: Calculate actual civil list percentage dynamically instead of hardcoding 18%
  const civilListPct =
    report.civilListRatePct ?? (totalRevenue > 0 ? Math.round((civilList / totalRevenue) * 100) : 0);

  const revDenom = Math.max(0.1, totalRevenue);
  const makePnLLine = (
    id: string,
    section: string,
    code: string,
    account: string,
    note: string,
    amount: number,
    opts?: { isSubtotal?: boolean; isTotal?: boolean; tone?: StatementLineItem['tone'] }
  ): StatementLineItem => ({
    id,
    section,
    code,
    account,
    note,
    amount,
    annualized: round1(amount * 12),
    sharePct: round1((Math.abs(amount) / revDenom) * 100),
    isSubtotal: opts?.isSubtotal,
    isTotal: opts?.isTotal,
    tone: opts?.tone,
  });

  const incomeStatementLines: StatementLineItem[] = [
    makePnLLine('is-rev-dom', 'Operating Revenues', '4010', 'Crown Domain Taxation', 'Direct taxes collected from royal demesne settlements', domainTax, { tone: 'positive' }),
    makePnLLine('is-rev-vas', 'Operating Revenues', '4020', 'Vassal Feudal Tribute', 'Obligations remitted by ducal & comital vassals', vassalTax, { tone: 'positive' }),
    makePnLLine('is-rev-sct', 'Operating Revenues', '4030', 'Scutage, Feudal Aids & Reliefs', 'Commuted levy fees & succession reliefs', scutageIncome, { tone: 'positive' }),
    makePnLLine('is-rev-cus', 'Operating Revenues', '4040', 'Trade Node Customs & Tolls', 'Port duties, river tolls & trade node collections', customsTariffs, { tone: 'positive' }),
    makePnLLine('is-rev-op', 'Operating Revenues', '4099', 'Total Operating Sovereign Revenue', 'Recurring fiscal receipts excluding minting', operatingRevenue, { isSubtotal: true, tone: 'positive' }),

    makePnLLine('is-def-army', 'Cost of Defense', '5010', 'Field Army & Mercenary Pay', `Maintenance at ${Math.round((realm.budget?.armyMaintenanceRate ?? 1) * 100)}% readiness`, -armyMaintenance, { tone: 'negative' }),
    makePnLLine('is-def-cast', 'Cost of Defense', '5020', 'Castles & Permanent Garrisons', 'Fortress watch & permanent castle upkeep', -castleUpkeep, { tone: 'negative' }),
    makePnLLine('is-def-arms', 'Cost of Defense', '5030', 'Arms, Siege Engines & Rations', 'Munitions, trebuchet teams & field provisions', -armsSupplies, { tone: 'negative' }),
    makePnLLine('is-def-tot', 'Cost of Defense', '5099', 'Total Direct Defense Cost', 'All standing and mobilized military outlays', -defenseCostTotal, { isSubtotal: true, tone: 'negative' }),
    makePnLLine('is-gross', 'Cost of Defense', '5999', 'Gross Fiscal Surplus (Before Court & Admin)', 'Operating revenue net of military readiness', grossSurplus, { isSubtotal: true, tone: grossSurplus >= 0 ? 'positive' : 'negative' }),

    // PATCH 3 APPLIED HERE
    makePnLLine('is-opx-civ', 'Operating Expenses', '6010', 'Royal Household & Civil List', `${civilListPct}% of crown revenue funding court staff, liveries & hospitality`, -civilList, { tone: 'negative' }),
    makePnLLine('is-opx-adm', 'Operating Expenses', '6020', 'Administration, Sheriffs & Justice', 'Chancery writs, assizes, judges & royal progresses', -adminJustice, { tone: 'negative' }),
    makePnLLine('is-opx-dip', 'Operating Expenses', '6030', 'Diplomacy & Noble Patronage', 'Foreign envoys, vassal favors & court gifts', -diplomacyPatronage, { tone: 'negative' }),
    makePnLLine('is-opx-rel', 'Operating Expenses', '6040', 'Ecclesiastical & Abbey Patronage', 'Monastic endowments & sacred tithes', -religiousPatronage, { tone: 'negative' }),
    makePnLLine('is-opx-ran', 'Operating Expenses', '6050', 'Royal Ransoms Disbursed', 'Captive noble & commander ransoms paid', -ransomsPaid, { tone: ransomsPaid > 0 ? 'negative' : 'neutral' }),
    makePnLLine('is-opx-tot', 'Operating Expenses', '6099', 'Total Administrative & Court Expenses', 'Civil governance, patronage & diplomatic overhead', -operatingExpenseTotal, { isSubtotal: true, tone: 'negative' }),
    makePnLLine('is-ebit', 'Operating Income', '6999', 'Operating Fiscal Income (EBIT)', 'Core recurring fiscal performance before minting & debt', operatingIncome, { isSubtotal: true, tone: operatingIncome >= 0 ? 'positive' : 'negative' }),

    makePnLLine('is-non-mint', 'Non-Operating & Financial', '7010', 'Sovereign Minting & Seigniorage', 'Bullion extraction & coinage seigniorage', mintingIncome, { tone: 'positive' }),
    makePnLLine('is-non-sub', 'Non-Operating & Financial', '7020', 'Infrastructure & Building Subsidies', 'Municipal development & vault cap reinvestments', -buildingSubsidies, { tone: buildingSubsidies > 0 ? 'negative' : 'neutral' }),
    makePnLLine('is-non-int', 'Non-Operating & Financial', '7030', 'Domestic Debt Interest Expense', 'Monthly interest charge on Crown bonds (0.6%/mo)', -loanInterest, { tone: loanInterest > 0 ? 'negative' : 'neutral' }),
    makePnLLine('is-net', 'Net Sovereign Income', '9000', 'NET SOVEREIGN INCOME (SURPLUS / DEFICIT)', 'Bottom-line monthly Crown fiscal result', netIncome, { isTotal: true, tone: netIncome >= 0 ? 'positive' : 'negative' }),
  ];

  // =========================================================================
  // 3. CASH FLOW STATEMENT (OPERATING, INVESTING, FINANCING)
  // =========================================================================
  const periodHistory = realm.budget?.periodHistory || [];
  const latestPeriod = periodHistory.length > 0 ? periodHistory[periodHistory.length - 1] : undefined;

  // Working capital / accrual timing adjustment on customs & accrued payables
  const workingCapitalAdj = round1(accruedMilitaryCivicPayables * 0.05);
  const operatingCashFlow = latestPeriod
    ? latestPeriod.operatingCashFlow
    : round1(operatingIncome + mintingIncome - loanInterest + workingCapitalAdj);

  const buildingCapexOutflow = latestPeriod ? -Math.abs(latestPeriod.buildingCapex) : -buildingSubsidies;
  
  // PATCH 1: Read explicit fleet charter & military capex outflows if available (falls back to heuristic for Turn 0)
  const fleetInvestmentOutflow = latestPeriod
    ? -Math.abs(latestPeriod.fleetCharterOutflow ?? 0)
    : round1(-charteredShips * 1.2);
  const militaryCapexOutflow = latestPeriod
    ? -Math.abs(latestPeriod.militaryCapex ?? 0)
    : 0;

  const investingCashFlow = latestPeriod
    ? latestPeriod.investingCashFlow
    : round1(buildingCapexOutflow + fleetInvestmentOutflow + militaryCapexOutflow);

  // PATCH 1: Calculate the unreconciled residual plug transparently
  const unreconciledOutflow = round1(
    investingCashFlow - buildingCapexOutflow - fleetInvestmentOutflow - militaryCapexOutflow
  );

  const debtIssued = latestPeriod ? latestPeriod.debtIssued : round1(realm.budget?.pendingCycleTotals?.debtIssued || 0);
  const debtRepaid = latestPeriod ? latestPeriod.debtRepaid : round1(realm.budget?.pendingCycleTotals?.debtRepaid || 0);
  const privyTransfer = latestPeriod
    ? latestPeriod.privyTransfer
    : round1(realm.budget?.pendingCycleTotals?.privyContribution || 0);
  const debasementProceeds = round1(realm.budget?.pendingCycleTotals?.debasementProceeds || 0);
  const financingCashFlow = latestPeriod
    ? latestPeriod.financingCashFlow
    : round1(debtIssued - debtRepaid + privyTransfer + debasementProceeds);

  const netCashChange = latestPeriod
    ? latestPeriod.netCashChange
    : round1(operatingCashFlow + investingCashFlow + financingCashFlow);
  const closingCrownCash = crownCash;
  const openingCrownCash = latestPeriod
    ? latestPeriod.openingCrownCash
    : round1(Math.max(0, closingCrownCash - netCashChange));

  const cashFlowLines: StatementLineItem[] = [
    {
      id: 'cf-op-ni',
      section: 'Operating Activities',
      code: 'CFO-1',
      account: 'Net Sovereign Income',
      note: 'Accrual surplus / deficit before capital & financing flows',
      amount: netIncome,
      tone: netIncome >= 0 ? 'positive' : 'negative',
    },
    {
      id: 'cf-op-capex-addback',
      section: 'Operating Activities',
      code: 'CFO-2',
      account: 'Reclassify Capital Building Subsidies to Investing',
      note: 'Non-operating capital transfers removed from operating cash',
      amount: buildingSubsidies,
    },
    {
      id: 'cf-op-wc',
      section: 'Operating Activities',
      code: 'CFO-3',
      account: 'Net Working Capital & Payables Timing',
      note: 'Accrued payables & customs settlement variance',
      amount: round1(operatingCashFlow - (netIncome + buildingSubsidies)),
    },
    {
      id: 'cf-op-total',
      section: 'Operating Activities',
      code: 'CFO-9',
      account: 'Net Cash Provided by Operating Activities',
      note: latestPeriod ? `Settled period Year ${latestPeriod.year} M${latestPeriod.month}` : 'Current annualized cash run-rate',
      amount: operatingCashFlow,
      isSubtotal: true,
      tone: operatingCashFlow >= 0 ? 'positive' : 'negative',
    },
    {
      id: 'cf-inv-bld',
      section: 'Investing Activities',
      code: 'CFI-1',
      account: 'Municipal Infrastructure & Slot Subsidies',
      note: 'Crown capital deployed into settlement construction',
      amount: buildingCapexOutflow,
      tone: buildingCapexOutflow < 0 ? 'negative' : 'neutral',
    },
    // PATCH 1 APPLIED HERE: Separate Fleet and Unreconciled lines
    {
      id: 'cf-inv-fleet',
      section: 'Investing Activities',
      code: 'CFI-2',
      account: 'Chartered Naval Transport & Logistics',
      note: 'Ship charters & maritime logistics deployment',
      amount: fleetInvestmentOutflow,
      tone: fleetInvestmentOutflow < 0 ? 'negative' : 'neutral',
    },
    {
      id: 'cf-inv-mil',
      section: 'Investing Activities',
      code: 'CFI-3',
      account: 'Troop Levies & Mercenary Charters',
      note: 'Standing men-at-arms recruitment & mercenary contracts',
      amount: militaryCapexOutflow,
      tone: militaryCapexOutflow < 0 ? 'negative' : 'neutral',
    },
    {
      id: 'cf-inv-unrec',
      section: 'Investing Activities',
      code: 'CFI-4',
      account: 'Unreconciled Treasury Movement',
      note: 'Outflow not attributable to a recorded capital or financing event — investigate',
      amount: unreconciledOutflow,
      tone: unreconciledOutflow < 0 ? 'negative' : 'neutral',
    },
    {
      id: 'cf-inv-total',
      section: 'Investing Activities',
      code: 'CFI-9',
      account: 'Net Cash Used in Investing Activities',
      note: 'Capital formation & strategic logistics outflows',
      amount: investingCashFlow,
      isSubtotal: true,
      tone: investingCashFlow >= 0 ? 'positive' : 'negative',
    },
    {
      id: 'cf-fin-issued',
      section: 'Financing Activities',
      code: 'CFF-1',
      account: 'Proceeds from Domestic Crown Bonds',
      note: 'New sovereign credit drawn from domestic guild markets',
      amount: debtIssued,
      tone: debtIssued > 0 ? 'positive' : 'neutral',
    },
    {
      id: 'cf-fin-repaid',
      section: 'Financing Activities',
      code: 'CFF-2',
      account: 'Repayment of Domestic Debt Principal',
      note: 'Principal amortized back to realm settlement treasuries',
      amount: -debtRepaid,
      tone: debtRepaid > 0 ? 'negative' : 'neutral',
    },
    {
      id: 'cf-fin-privy',
      section: 'Financing Activities',
      code: 'CFF-3',
      account: 'Privy Purse Capital Injections & Mint Windfalls',
      note: 'Monarch personal contributions & emergency debasement proceeds',
      amount: round1(privyTransfer + debasementProceeds),
      tone: privyTransfer + debasementProceeds > 0 ? 'positive' : 'neutral',
    },
    {
      id: 'cf-fin-total',
      section: 'Financing Activities',
      code: 'CFF-9',
      account: 'Net Cash Provided by Financing Activities',
      note: 'Debt issuance, amortization & monarch equity funding',
      amount: financingCashFlow,
      isSubtotal: true,
      tone: financingCashFlow >= 0 ? 'positive' : 'negative',
    },
    {
      id: 'cf-net-delta',
      section: 'Cash Reconciliation',
      code: 'CASH-1',
      account: 'Net Increase / (Decrease) in Crown Cash',
      note: 'Operating + Investing + Financing Cash Flows',
      amount: netCashChange,
      isSubtotal: true,
      tone: netCashChange >= 0 ? 'positive' : 'negative',
    },
    {
      id: 'cf-open',
      section: 'Cash Reconciliation',
      code: 'CASH-2',
      account: 'Opening Crown Fisc Cash Balance',
      note: latestPeriod ? `Start of Year ${latestPeriod.year} Month ${latestPeriod.month}` : 'Prior cycle baseline',
      amount: openingCrownCash,
    },
    {
      id: 'cf-close',
      section: 'Cash Reconciliation',
      code: 'CASH-9',
      account: 'CLOSING CROWN FISC CASH BALANCE',
      note: 'Reconciles directly to Balance Sheet Account 1010',
      amount: closingCrownCash,
      isTotal: true,
      tone: 'highlight',
    },
  ];

  // =========================================================================
  // 4. GENERAL LEDGER JOURNAL & TRIAL BALANCE
  // =========================================================================
  const recordedJournal = (realm.budget?.financialJournal || []).slice();
  const baselineEntries: RealmFinancialJournalEntry[] = [];
  if (recordedJournal.length === 0) {
    // Seed balanced opening & accrued cycle journal entries on Turn 0 so the General Ledger is complete immediately
    if (crownCash > 0) {
      baselineEntries.push({
        id: `open-cash-${realm.id}`,
        year,
        month,
        statementScope: 'Balance Sheet',
        debitAccount: 'Crown Fisc Cash Vault',
        creditAccount: 'Crown Patrimony & Landed Endowment',
        amount: crownCash,
        memo: 'Opening Sovereign Exchequer Balance',
        counterparty: 'Royal Exchequer',
      });
    }
    if (landedEstatesValue + infrastructureValue > 0) {
      baselineEntries.push({
        id: `open-est-${realm.id}`,
        year,
        month,
        statementScope: 'Balance Sheet',
        debitAccount: 'Crown & Feudal Estates',
        creditAccount: 'Crown Patrimony & Landed Endowment',
        amount: round1(landedEstatesValue + infrastructureValue),
        memo: 'Capitalized Demesne Holdings & Fortifications',
        counterparty: `${realmCounties.length} Counties / ${realmBurgs.length} Burgs`,
      });
    }
    if (domainTax + vassalTax > 0) {
      baselineEntries.push({
        id: `accr-tax-${realm.id}`,
        year,
        month,
        statementScope: 'Operating',
        debitAccount: 'Crown Fisc Cash Vault',
        creditAccount: 'Crown Domain Taxation Revenue',
        amount: round1(domainTax + vassalTax),
        memo: 'Accrued Monthly Feudal & Domain Tax Assessment',
        counterparty: 'Domestic Settlements & Vassals',
      });
    }
    if (customsTariffs > 0) {
      baselineEntries.push({
        id: `accr-cus-${realm.id}`,
        year,
        month,
        statementScope: 'Operating',
        debitAccount: 'Crown Fisc Cash Vault',
        creditAccount: 'Trade Node Customs Revenue',
        amount: customsTariffs,
        memo: 'Accrued Port & Trade Corridor Customs Duties',
        counterparty: 'Trade Nodes',
      });
    }
    if (armyMaintenance + castleUpkeep + armsSupplies > 0) {
      baselineEntries.push({
        id: `accr-mil-${realm.id}`,
        year,
        month,
        statementScope: 'Operating',
        debitAccount: 'Military & Garrison Expense',
        creditAccount: 'Crown Fisc Cash Vault',
        amount: round1(armyMaintenance + castleUpkeep + armsSupplies),
        memo: 'Standing Men-at-Arms & Garrison Readiness Pay',
        counterparty: 'Royal Marshalcy',
      });
    }
    if (civilList + adminJustice > 0) {
      baselineEntries.push({
        id: `accr-civ-${realm.id}`,
        year,
        month,
        statementScope: 'Operating',
        debitAccount: 'Civil List & Chancery Expense',
        creditAccount: 'Crown Fisc Cash Vault',
        amount: round1(civilList + adminJustice),
        memo: 'Royal Household Stipend & Chancery Writs',
        counterparty: monarch?.name || 'Royal Court',
      });
    }
    if (domesticDebt > 0) {
      baselineEntries.push({
        id: `open-debt-${realm.id}`,
        year,
        month,
        statementScope: 'Financing',
        debitAccount: 'Crown Fisc Cash Vault',
        creditAccount: 'Domestic Crown Bonds Payable',
        amount: domesticDebt,
        memo: 'Outstanding Domestic Guild Bond Obligations',
        counterparty: 'Burgher Credit Pool',
      });
    }
  }

  const journalEntries = (recordedJournal.length > 0 ? recordedJournal : baselineEntries)
    .slice()
    .sort((a, b) => b.year - a.year || b.month - a.month);

  const trialMap = new Map<string, TrialBalanceAccount>();
  let trialDebitTotal = 0;
  let trialCreditTotal = 0;

  for (const je of journalEntries) {
    const amt = round1(Math.max(0, je.amount || 0));
    if (amt <= 0) continue;
    trialDebitTotal += amt;
    trialCreditTotal += amt;

    const dAcc = trialMap.get(je.debitAccount) || {
      account: je.debitAccount,
      category: classifyAccountCategory(je.debitAccount),
      debitTotal: 0,
      creditTotal: 0,
      netBalance: 0,
      postingsCount: 0,
    };
    dAcc.debitTotal = round1(dAcc.debitTotal + amt);
    dAcc.netBalance = round1(dAcc.debitTotal - dAcc.creditTotal);
    dAcc.postingsCount += 1;
    trialMap.set(je.debitAccount, dAcc);

    const cAcc = trialMap.get(je.creditAccount) || {
      account: je.creditAccount,
      category: classifyAccountCategory(je.creditAccount),
      debitTotal: 0,
      creditTotal: 0,
      netBalance: 0,
      postingsCount: 0,
    };
    cAcc.creditTotal = round1(cAcc.creditTotal + amt);
    cAcc.netBalance = round1(cAcc.debitTotal - cAcc.creditTotal);
    cAcc.postingsCount += 1;
    trialMap.set(je.creditAccount, cAcc);
  }

  const trialBalance = Array.from(trialMap.values()).sort(
    (a, b) => a.category.localeCompare(b.category) || Math.abs(b.netBalance) - Math.abs(a.netBalance)
  );

  // =========================================================================
  // 5. FINANCIAL RATIOS
  // =========================================================================
  const loanUnit = Math.max(60, Math.round(gdpMonthly * 0.45));
  const maxLoans = Math.max(3, Math.floor(gdpMonthly / 40));
  const creditLimit = Math.max(240, Math.round(gdpMonthly * 4.5));
  const currentRatio =
    currentLiabilitiesTotal > 0 ? round2(currentAssetsTotal / currentLiabilitiesTotal) : round2(currentAssetsTotal);
  const debtToAssetsPct = totalAssets > 0 ? round1((totalLiabilities / totalAssets) * 100) : 0;
  const annualGdp = Math.max(1, gdpMonthly * 12);
  const debtToAnnualGdpPct = round1(((domesticDebt + externalBankDebt) / annualGdp) * 100);
  const operatingMarginPct =
    operatingRevenue > 0 ? round1((operatingIncome / operatingRevenue) * 100) : 0;
  const runwayMonthsLabel =
    netIncome >= 0
      ? 'Fiscal Surplus'
      : `${Math.max(0, Math.round((crownCash / Math.max(0.1, Math.abs(netIncome))) * 10) / 10)} mo`;

  return {
    realm,
    asOfYear: year,
    asOfMonth: month,
    currencyName: currency?.currencyName || 'Royal Sovereign Crown',
    currencyStandard: currency?.standard || 'Gold',
    coinPurityPct: Math.round(coinPurity * 100),
    inflationPct: round1(currency?.inflationRate ?? 0),
    hasSettledHistory: recordedJournal.length > 0 || periodHistory.length > 0,

    balanceSheetLines,
    currentAssetsTotal,
    fixedAssetsTotal,
    totalAssets,
    currentLiabilitiesTotal,
    longTermLiabilitiesTotal,
    totalLiabilities,
    totalEquity,
    crownCash,
    privyCash,
    municipalCash,
    inventoryValue,
    creditLimit,
    domesticDebt,
    externalBankDebt,

    incomeStatementLines,
    totalRevenue,
    defenseCostTotal,
    grossSurplus,
    operatingExpenseTotal,
    operatingIncome,
    netNonOperating,
    netIncome,
    gdpMonthly,

    cashFlowLines,
    operatingCashFlow,
    investingCashFlow,
    financingCashFlow,
    netCashChange,
    openingCrownCash,
    closingCrownCash,
    periodHistory,

    currentRatio,
    debtToAssetsPct,
    debtToAnnualGdpPct,
    operatingMarginPct,
    runwayMonthsLabel,

    journalEntries,
    trialBalance,
    trialDebitTotal: round1(trialDebitTotal),
    trialCreditTotal: round1(trialCreditTotal),
  };
}

export function buildAllRealmsFinancialOverview(world: WorldState): RealmFinancialOverviewRow[] {
  const charById = new Map((world.characters || []).map((c) => [c.id, c]));
  const rows: RealmFinancialOverviewRow[] = [];
  for (const realm of world.realms || []) {
    const stmt = computeRealmFinancialStatements(realm.id, world);
    if (!stmt) continue;
    const sov = charById.get(realm.rulerId);
    rows.push({
      realm,
      sovereignName: sov?.name || 'Vacant Throne',
      crownCash: stmt.crownCash,
      municipalCash: stmt.municipalCash,
      totalAssets: stmt.totalAssets,
      totalDebt: round1(stmt.domesticDebt + stmt.externalBankDebt),
      netEquity: stmt.totalEquity,
      monthlyRevenue: stmt.totalRevenue,
      monthlyExpense: round1(stmt.totalRevenue - stmt.netIncome),
      netIncome: stmt.netIncome,
      operatingCashFlow: stmt.operatingCashFlow,
      debtToGdpPct: stmt.debtToAnnualGdpPct,
      coinPurityPct: stmt.coinPurityPct,
      isBankrupt: (realm.budget?.bankruptcyUntilYear || 0) > (world.currentYear || 0),
    });
  }
  return rows.sort((a, b) => b.totalAssets - a.totalAssets);
}