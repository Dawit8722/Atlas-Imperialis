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
import { emitRealmFiscalSnapshot, type RealmFiscalSnapshot } from './fiscalSnapshotEngine';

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
  fiscalSnapshot?: RealmFiscalSnapshot;

  // Balance Sheet (Sovereign Crown)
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

  // Memorandum: National & Municipal Market Wealth (Non-Crown Private/Guild Economy)
  marketWealthLines: StatementLineItem[];
  municipalCash: number;
  inventoryValue: number;
  tradeReceivables: number;
  domesticBankCapital: number;
  nationalMarketWealth: number;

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
  nationalMarketWealth: number;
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
  const isCityStateOrSingleBurg = realmBurgs.length <= 1 || realm.government === 'City-State';
  const isMicroPolity =
    realmBurgs.length <= 2 || realm.government === 'City-State' || realm.government === 'Sovereign County';
  const civilListRate = isCityStateOrSingleBurg ? 0.07 : isMicroPolity ? 0.09 : 0.12;
  const civilListStipend = round1(grossIn * civilListRate);
  const maintRate = realm.budget?.armyMaintenanceRate ?? 1.0;
  const monarchMaA = monarch?.menAtArms ?? (isCityStateOrSingleBurg ? 32 : isMicroPolity ? 80 : 320);
  const armyMaintenance = round1(monarchMaA * 0.015 * maintRate);
  const fortCastles = realmBurgs.filter(
    (b) => b.type === 'Capital Citadel' || b.type === 'Border Fortress' || b.type === 'Royal Metropolis'
  ).length;
  const garrisonMicroScale = realmBurgs.length <= 1 ? 0.45 : isMicroPolity ? 0.65 : 1.0;
  const castleAndGarrisonUpkeep = round1(
    (fortCastles * 0.4 + realmBurgs.length * 0.25) * garrisonMicroScale * (0.7 + 0.3 * maintRate)
  );
  const armsAndSuppliesUpkeep = round1(monarchMaA * 0.003);
  const adminBaseFloor = isCityStateOrSingleBurg ? 0.25 : isMicroPolity ? 0.45 : 0.75;
  const dipBaseFloor = isCityStateOrSingleBurg ? 0.20 : isMicroPolity ? 0.35 : 0.55;
  const relBaseFloor = isCityStateOrSingleBurg ? 0.15 : isMicroPolity ? 0.30 : 0.45;
  const administrationAndJustice = round1(
    adminBaseFloor + realmBurgs.length * 0.22 + (realm.countyIds?.length || 1) * 0.18
  );
  const diplomacyAndPatronage = round1(dipBaseFloor + (realm.alliedRealmIds?.length || 0) * 0.35);
  const religiousPatronage = round1(relBaseFloor + realmBurgs.length * 0.12);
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

  const baseReport: RealmBudgetReport = {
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
    provenance: 'estimated',
  };
  const estSnap = emitRealmFiscalSnapshot(realm, world, 'estimated', baseReport);
  baseReport.netBalance = estSnap.netMonthlyCu / 100;
  baseReport.fiscalSnapshotCu = {
    openingCashCu: estSnap.openingCashCu,
    totalRevenueCu: estSnap.totalRevenueCu,
    totalExpenseCu: estSnap.totalExpenseCu,
    totalTransferCu: estSnap.totalTransferCu,
    netMonthlyCu: estSnap.netMonthlyCu,
    closingCashCu: estSnap.closingCashCu,
    provenance: estSnap.provenance,
  };
  return baseReport;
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

export function computeCrownBalanceSheetSnapshot(realm: Realm, world: WorldState): {
  crownCash: number;
  privyCash: number;
  municipalCash: number;
  landedEstatesValue: number;
  infrastructureValue: number;
  militaryArsenalValue: number;
  totalAssets: number;
  domesticDebt: number;
  externalBankDebt: number;
  totalLiabilities: number;
  netEquity: number;
} {
  const monarch = (world.characters || []).find((c) => c.id === realm.rulerId && c.isAlive !== false);
  const realmBurgs = (world.burgs || []).filter((b) => b.stateId === realm.id);
  const realmCounties = (world.counties || []).filter((c) => c.realmId === realm.id);
  const realmCharIds = new Set(
    (world.characters || []).filter((c) => c.realmId === realm.id).map((c) => c.id)
  );
  const realmProvinces = new Set(
    (world.provinces || []).filter((p) => p.realmId === realm.id).map((p) => p.id)
  );
  const burgMarkets: Record<string, BurgMarket> = world.economy?.burgMarkets || world.burgMarkets || {};

  const crownCash = round1(Math.max(0, realm.treasury ?? 0));
  const privyCash = round1(Math.max(0, monarch?.treasury ?? 0));
  const municipalCash = round1(
    realmBurgs.reduce((sum, b) => sum + Math.max(0, b.treasury ?? burgMarkets[b.id]?.treasury ?? 0), 0)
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
    infrastructureValue += (tierBase + slotLevels * 55) * (1 + (b.developmentLevel || 25) / 100);
  }
  infrastructureValue = round1(infrastructureValue);

  const fieldedArmies = (world.armies || []).filter(
    (a) => (a.realmId === realm.id || a.attackerId === realm.id) && !a.isGarrison
  );
  const standingForceStrength =
    (monarch?.menAtArms || 0) + fieldedArmies.reduce((s, a) => s + Math.max(0, a.strength || 0), 0);
  const charteredShips = fieldedArmies.reduce((s, a) => s + (a.shipsChartered || 0), 0);
  const militaryArsenalValue = round1(standingForceStrength * 0.65 + charteredShips * 38);

  const domesticDebt = round1(Math.max(0, realm.budget?.domesticDebtOwed ?? 0));
  const seenLoanIds = new Set<string>();
  let externalBankDebt = 0;
  for (const bk of world.economy?.bankInstitutions || []) {
    for (const ln of bk.activeLoans || []) {
      if (ln.isDefaulted || (ln.remainingBalance || 0) <= 0 || seenLoanIds.has(ln.id)) continue;
      if (ln.realmId === realm.id || realmCharIds.has(ln.borrowerId)) {
        seenLoanIds.add(ln.id);
        externalBankDebt += ln.remainingBalance;
      }
    }
  }
  for (const ln of world.bankLoans || []) {
    if (ln.isDefaulted || (ln.remainingBalance || 0) <= 0 || seenLoanIds.has(ln.id)) continue;
    if (ln.realmId === realm.id || realmCharIds.has(ln.borrowerId)) {
      seenLoanIds.add(ln.id);
      externalBankDebt += ln.remainingBalance;
    }
  }
  externalBankDebt = round1(externalBankDebt);

  const totalAssets = round1(
    crownCash + privyCash + landedEstatesValue + infrastructureValue + militaryArsenalValue
  );
  const totalLiabilities = round1(domesticDebt + externalBankDebt);
  return {
    crownCash,
    privyCash,
    municipalCash,
    landedEstatesValue,
    infrastructureValue,
    militaryArsenalValue,
    totalAssets,
    domesticDebt,
    externalBankDebt,
    totalLiabilities,
    netEquity: round1(totalAssets - totalLiabilities),
  };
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

  // Sovereign Balance Sheet includes ONLY Crown & Feudal State wealth;
  // private merchant inventories (Account 1200), municipal floats, transit cargo, and patrician bank capital
  // are disclosed separately under National & Municipal Market Wealth.
  const currentAssetsTotal = round1(crownCash + privyCash);
  const fixedAssetsTotal = round1(landedEstatesValue + infrastructureValue + militaryArsenalValue);
  const totalAssets = round1(currentAssetsTotal + fixedAssetsTotal);
  const nationalMarketWealth = round1(
    municipalCash + inventoryValue + tradeReceivables + domesticBankCapital
  );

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

  // Sovereign Equity (reconciled identically: Equity = Sovereign Assets - Sovereign Liabilities)
  const totalEquity = round1(totalAssets - totalLiabilities);
  const crownPatrimony = round1(landedEstatesValue + infrastructureValue);
  const retainedSovereignReserves = round1(totalEquity - crownPatrimony);

  const balanceSheetLines: StatementLineItem[] = [
    {
      id: 'bs-curr-cash-crown',
      section: 'Current Crown Assets',
      code: '1010',
      account: 'Crown Fisc Cash Vault',
      note: 'Liquid gold reserves in royal exchequer',
      amount: crownCash,
    },
    {
      id: 'bs-curr-cash-privy',
      section: 'Current Crown Assets',
      code: '1020',
      account: 'Sovereign Privy Purse',
      note: monarch ? `Personal liquid holdings of ${monarch.name}` : 'Vacant throne privy reserve',
      amount: privyCash,
    },
    {
      id: 'bs-curr-total',
      section: 'Current Crown Assets',
      code: '1999',
      account: 'Total Current Crown Assets',
      note: 'Liquid royal exchequer & privy reserves',
      amount: currentAssetsTotal,
      isSubtotal: true,
    },
    {
      id: 'bs-fix-land',
      section: 'Fixed & Capital Crown Assets',
      code: '1510',
      account: 'Crown & Feudal Estates',
      note: `${realmCounties.length} counties / ${realmHoldings.length || realmBurgs.length} capitalized seats`,
      amount: landedEstatesValue,
    },
    {
      id: 'bs-fix-infra',
      section: 'Fixed & Capital Crown Assets',
      code: '1520',
      account: 'Civic Infrastructure & Fortifications',
      note: 'Walls, keeps, guild halls, markets & ports',
      amount: infrastructureValue,
    },
    {
      id: 'bs-fix-arsenal',
      section: 'Fixed & Capital Crown Assets',
      code: '1540',
      account: 'Standing Forces & Chartered Fleet',
      note: `${standingForceStrength.toLocaleString()} arms & ${charteredShips} chartered vessels`,
      amount: militaryArsenalValue,
    },
    {
      id: 'bs-fix-total',
      section: 'Fixed & Capital Crown Assets',
      code: '1899',
      account: 'Total Fixed & Capital Crown Assets',
      note: 'Real estate, fortifications & standing martial assets',
      amount: fixedAssetsTotal,
      isSubtotal: true,
    },
    {
      id: 'bs-assets-total',
      section: 'Total Sovereign Assets',
      code: '1000',
      account: 'TOTAL SOVEREIGN ASSETS',
      note: 'Crown Liquid + Capital Assets (excludes private merchant wealth)',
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
      account: 'Accumulated Reserves & Martial Capital',
      note: 'Liquid treasury, martial arsenal & net financial cushion',
      amount: retainedSovereignReserves,
      tone: retainedSovereignReserves >= 0 ? 'positive' : 'negative',
    },
    {
      id: 'bs-eq-total',
      section: 'Sovereign Equity',
      code: '3000',
      account: 'TOTAL SOVEREIGN EQUITY',
      note: 'Crown Assets minus Crown Liabilities (Sovereign Net Worth)',
      amount: totalEquity,
      isTotal: true,
      tone: 'positive',
    },
    {
      id: 'bs-check',
      section: 'Accounting Identity',
      code: '3999',
      account: 'TOTAL LIABILITIES & EQUITY',
      note: 'Balances identically with Total Sovereign Assets',
      amount: round1(totalLiabilities + totalEquity),
      isTotal: true,
      tone: 'highlight',
    },
  ];

  const marketWealthLines: StatementLineItem[] = [
    {
      id: 'mw-muni-cash',
      section: 'Municipal & Merchant Economy (Non-Crown)',
      code: 'M1030',
      account: 'Municipal & Burgh Treasuries',
      note: `Civic coffers across ${realmBurgs.length} realm settlements`,
      amount: municipalCash,
    },
    {
      id: 'mw-inv',
      section: 'Municipal & Merchant Economy (Non-Crown)',
      code: 'M1200',
      account: 'Private Market Commodity Inventories',
      note: 'Mark-to-market merchant & guild stockpiles (excluded from Crown Equity)',
      amount: inventoryValue,
    },
    {
      id: 'mw-rec',
      section: 'Municipal & Merchant Economy (Non-Crown)',
      code: 'M1300',
      account: 'Caravan & Merchant Receivables',
      note: 'Private cargo in transit from domestic ports & roads',
      amount: tradeReceivables,
    },
    {
      id: 'mw-bank',
      section: 'Municipal & Merchant Economy (Non-Crown)',
      code: 'M1600',
      account: 'Private Patrician Banking Capital',
      note: 'Capital base of merchant banking houses headquartered in realm',
      amount: domesticBankCapital,
    },
    {
      id: 'mw-total',
      section: 'National Market Wealth Total',
      code: 'M1999',
      account: 'TOTAL NATIONAL & MUNICIPAL MARKET WEALTH',
      note: 'Private commercial & municipal capital (tax base only; not Crown assets)',
      amount: nationalMarketWealth,
      isTotal: true,
      tone: 'highlight',
    },
  ];

  // =========================================================================
  // 2. INCOME STATEMENT (PROFIT & LOSS — MONTHLY & ANNUALIZED)
  // =========================================================================
  const domainTax = round1(report.domainTax || 0);
  const vassalTax = round1(report.vassalTax || 0);
  const tributeIncome = round1(report.tributeIncome || 0);
  const scutageIncome = round1(report.scutageAndAidsIncome || 0);
  const customsTariffs = round1(report.customsTariffs || 0);
  const mintingIncome = round1(report.mintingIncome || 0);
  const operatingRevenue = round1(domainTax + vassalTax + tributeIncome + scutageIncome + customsTariffs);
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
  const tributePaid = round1(report.tributePaid || 0);
  const ransomsPaid = round1(report.ransomsPaid || 0);
  const operatingExpenseTotal = round1(
    civilList + adminJustice + diplomacyPatronage + religiousPatronage + tributePaid + ransomsPaid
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
    ...(tributeIncome > 0
      ? [makePnLLine('is-rev-trib', 'Operating Revenues', '4025', 'Foreign Tributary Receipts', 'Treaty tribute paid by subjugated tributary realms', tributeIncome, { tone: 'positive' })]
      : []),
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
    ...(tributePaid > 0
      ? [makePnLLine('is-opx-trib', 'Operating Expenses', '6045', 'Suzerain Tribute Remittances', 'Treaty tribute remitted to foreign suzerain crown', -tributePaid, { tone: 'negative' })]
      : []),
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
  const debasementProceeds = latestPeriod
    ? round1(latestPeriod.debasementProceeds ?? 0)
    : round1(realm.budget?.pendingCycleTotals?.debasementProceeds || 0);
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

  const hasSettledHistory = recordedJournal.length > 0 || periodHistory.length > 0;
  const fiscalSnapshot = emitRealmFiscalSnapshot(
    realm,
    world,
    hasSettledHistory && hasSettledReport ? 'computed' : 'estimated',
    report
  );

  return {
    realm,
    asOfYear: year,
    asOfMonth: month,
    currencyName: currency?.currencyName || 'Royal Sovereign Crown',
    currencyStandard: currency?.standard || 'Gold',
    coinPurityPct: Math.round(coinPurity * 100),
    inflationPct: round1(currency?.inflationRate ?? 0),
    hasSettledHistory,
    fiscalSnapshot,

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
    marketWealthLines,
    municipalCash,
    inventoryValue,
    tradeReceivables,
    domesticBankCapital,
    nationalMarketWealth,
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
      nationalMarketWealth: stmt.nationalMarketWealth,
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

export const MAX_FISCAL_ARCHIVE_MONTHS = 240; // 20 years (Two Decades)

export interface ConsolidatedArchivePeriodRow {
  id: string;
  year: number;
  month: number;
  periodLabel: string;
  realmsReporting: number;
  openingCrownCash: number;
  totalRevenue: number;
  totalExpense: number;
  netIncome: number;
  operatingCashFlow: number;
  investingCashFlow: number;
  financingCashFlow: number;
  netCashChange: number;
  closingCrownCash: number;
  totalAssets: number;
  totalLiabilities: number;
  netEquity: number;
}

export interface ConsolidatedTwoDecadeArchive {
  fromYear: number;
  toYear: number;
  monthsTracked: number;
  yearsTracked: number;
  monthlyRows: ConsolidatedArchivePeriodRow[];
  annualRows: ConsolidatedArchivePeriodRow[];
  realmStatements: RealmFinancialStatements[];
}

export function buildConsolidatedTwoDecadeArchive(
  world: WorldState,
  filterRealmId?: string
): ConsolidatedTwoDecadeArchive {
  const curYear = world.currentYear || 1042;
  const minYear = curYear - 20; // Aligned with economyEngine periodHistory retention
  const targetRealms =
    filterRealmId && filterRealmId !== 'all'
      ? (world.realms || []).filter((r) => r.id === filterRealmId)
      : world.realms || [];

  const realmStatements = targetRealms
    .map((r) => computeRealmFinancialStatements(r.id, world))
    .filter((s): s is RealmFinancialStatements => Boolean(s));

  const monthlyMap = new Map<string, ConsolidatedArchivePeriodRow>();
  // Track the latest balance snapshot per realm per year so a partial-month close never halves debt/cash
  const yearRealmLatest = new Map<number, Map<string, typeof realmStatements[number]['periodHistory'][number]>>();

  for (const stmt of realmStatements) {
    const realmPeriodDedup = new Map<string, typeof stmt.periodHistory[number]>();
    for (const p of stmt.periodHistory || []) {
      if (p.year < minYear || p.year > curYear) continue;
      const pKey = `${p.year}-${String(p.month).padStart(2, '0')}`;
      realmPeriodDedup.set(pKey, p); // latest entry wins if a month ran twice
    }
    for (const [key, p] of realmPeriodDedup.entries()) {
      const existing = monthlyMap.get(key) || {
        id: key,
        year: p.year,
        month: p.month,
        periodLabel: `Y${p.year} M${String(p.month).padStart(2, '0')}`,
        realmsReporting: 0,
        openingCrownCash: 0,
        totalRevenue: 0,
        totalExpense: 0,
        netIncome: 0,
        operatingCashFlow: 0,
        investingCashFlow: 0,
        financingCashFlow: 0,
        netCashChange: 0,
        closingCrownCash: 0,
        totalAssets: 0,
        totalLiabilities: 0,
        netEquity: 0,
      };
      existing.realmsReporting += 1;
      existing.openingCrownCash = round1(existing.openingCrownCash + (p.openingCrownCash || 0));
      existing.totalRevenue = round1(existing.totalRevenue + (p.totalRevenue || 0));
      existing.totalExpense = round1(existing.totalExpense + (p.totalExpense || 0));
      existing.netIncome = round1(existing.netIncome + (p.netIncome || 0));
      existing.operatingCashFlow = round1(existing.operatingCashFlow + (p.operatingCashFlow || 0));
      existing.investingCashFlow = round1(existing.investingCashFlow + (p.investingCashFlow || 0));
      existing.financingCashFlow = round1(existing.financingCashFlow + (p.financingCashFlow || 0));
      existing.netCashChange = round1(existing.netCashChange + (p.netCashChange || 0));
      existing.closingCrownCash = round1(existing.closingCrownCash + (p.closingCrownCash || 0));
      existing.totalAssets = round1(existing.totalAssets + (p.totalAssets || 0));
      existing.totalLiabilities = round1(existing.totalLiabilities + (p.totalLiabilities || 0));
      existing.netEquity = round1(existing.netEquity + (p.netEquity || 0));
      monthlyMap.set(key, existing);

      let yrMap = yearRealmLatest.get(p.year);
      if (!yrMap) {
        yrMap = new Map();
        yearRealmLatest.set(p.year, yrMap);
      }
      const prevForRealm = yrMap.get(stmt.realm.id);
      if (!prevForRealm || p.month >= prevForRealm.month) {
        yrMap.set(stmt.realm.id, p);
      }
    }
  }

  const monthlyRows = Array.from(monthlyMap.values())
    .sort((a, b) => b.year - a.year || b.month - a.month)
    .slice(0, MAX_FISCAL_ARCHIVE_MONTHS);

  const annualMap = new Map<number, ConsolidatedArchivePeriodRow>();
  // Sort ascending briefly so year-end closing balances overwrite cleanly with the latest month in each year
  for (const row of [...monthlyRows].sort((a, b) => a.year - b.year || a.month - b.month)) {
    const existing = annualMap.get(row.year) || {
      id: `yr-${row.year}`,
      year: row.year,
      month: row.month,
      periodLabel: `Year ${row.year} AC`,
      realmsReporting: row.realmsReporting,
      openingCrownCash: row.openingCrownCash,
      totalRevenue: 0,
      totalExpense: 0,
      netIncome: 0,
      operatingCashFlow: 0,
      investingCashFlow: 0,
      financingCashFlow: 0,
      netCashChange: 0,
      closingCrownCash: row.closingCrownCash,
      totalAssets: row.totalAssets,
      totalLiabilities: row.totalLiabilities,
      netEquity: row.netEquity,
    };
    existing.month = row.month;
    existing.realmsReporting = Math.max(existing.realmsReporting, row.realmsReporting);
    existing.totalRevenue = round1(existing.totalRevenue + row.totalRevenue);
    existing.totalExpense = round1(existing.totalExpense + row.totalExpense);
    existing.netIncome = round1(existing.netIncome + row.netIncome);
    existing.operatingCashFlow = round1(existing.operatingCashFlow + row.operatingCashFlow);
    existing.investingCashFlow = round1(existing.investingCashFlow + row.investingCashFlow);
    existing.financingCashFlow = round1(existing.financingCashFlow + row.financingCashFlow);
    existing.netCashChange = round1(existing.netCashChange + row.netCashChange);
    existing.closingCrownCash = row.closingCrownCash;
    existing.totalAssets = row.totalAssets;
    existing.totalLiabilities = row.totalLiabilities;
    existing.netEquity = row.netEquity;
    annualMap.set(row.year, existing);
  }

  // Reconcile year-end closing balances across all realms that reported in that year
  for (const [yr, yrRow] of annualMap.entries()) {
    const realmSnaps = yearRealmLatest.get(yr);
    if (!realmSnaps || realmSnaps.size === 0) continue;
    let sumCash = 0;
    let sumAssets = 0;
    let sumLiab = 0;
    let sumEq = 0;
    for (const snap of realmSnaps.values()) {
      sumCash += snap.closingCrownCash || 0;
      sumAssets += snap.totalAssets || 0;
      sumLiab += snap.totalLiabilities || 0;
      sumEq += snap.netEquity || 0;
    }
    yrRow.realmsReporting = Math.max(yrRow.realmsReporting, realmSnaps.size);
    yrRow.closingCrownCash = round1(sumCash);
    yrRow.totalAssets = round1(sumAssets);
    yrRow.totalLiabilities = round1(sumLiab);
    yrRow.netEquity = round1(sumEq);
  }

  const annualRows = Array.from(annualMap.values()).sort((a, b) => b.year - a.year);
  const fromYear = monthlyRows.length > 0 ? monthlyRows[monthlyRows.length - 1].year : curYear;
  const toYear = monthlyRows.length > 0 ? monthlyRows[0].year : curYear;

  return {
    fromYear,
    toYear,
    monthsTracked: monthlyRows.length,
    yearsTracked: annualRows.length,
    monthlyRows,
    annualRows,
    realmStatements,
  };
}

export function buildConsolidatedRealmsStatements(world: WorldState): RealmFinancialStatements {
  const year = world.currentYear || 1042;
  const month = world.month || 1;
  const allStatements = (world.realms || [])
    .map((r) => computeRealmFinancialStatements(r.id, world))
    .filter((s): s is RealmFinancialStatements => Boolean(s));

  const sumLineSeries = (seriesList: StatementLineItem[][]): StatementLineItem[] => {
    const base = seriesList[0] || [];
    return base.map((template, idx) => {
      const amount = round1(seriesList.reduce((sum, list) => sum + (list[idx]?.amount || 0), 0));
      return {
        ...template,
        note: template.isTotal || template.isSubtotal ? template.note : `Aggregated across ${allStatements.length} sovereign realms`,
        amount,
        annualized: template.annualized !== undefined ? round1(amount * 12) : undefined,
      };
    });
  };

  const totalAssets = round1(allStatements.reduce((s, st) => s + st.totalAssets, 0));
  const currentAssetsTotal = round1(allStatements.reduce((s, st) => s + st.currentAssetsTotal, 0));
  const fixedAssetsTotal = round1(allStatements.reduce((s, st) => s + st.fixedAssetsTotal, 0));
  const currentLiabilitiesTotal = round1(allStatements.reduce((s, st) => s + st.currentLiabilitiesTotal, 0));
  const longTermLiabilitiesTotal = round1(allStatements.reduce((s, st) => s + st.longTermLiabilitiesTotal, 0));
  const totalLiabilities = round1(allStatements.reduce((s, st) => s + st.totalLiabilities, 0));
  const totalEquity = round1(allStatements.reduce((s, st) => s + st.totalEquity, 0));
  const crownCash = round1(allStatements.reduce((s, st) => s + st.crownCash, 0));
  const privyCash = round1(allStatements.reduce((s, st) => s + st.privyCash, 0));
  const municipalCash = round1(allStatements.reduce((s, st) => s + st.municipalCash, 0));
  const inventoryValue = round1(allStatements.reduce((s, st) => s + st.inventoryValue, 0));
  const tradeReceivables = round1(allStatements.reduce((s, st) => s + st.tradeReceivables, 0));
  const domesticBankCapital = round1(allStatements.reduce((s, st) => s + st.domesticBankCapital, 0));
  const nationalMarketWealth = round1(allStatements.reduce((s, st) => s + st.nationalMarketWealth, 0));
  const creditLimit = round1(allStatements.reduce((s, st) => s + st.creditLimit, 0));
  const domesticDebt = round1(allStatements.reduce((s, st) => s + st.domesticDebt, 0));
  const externalBankDebt = round1(allStatements.reduce((s, st) => s + st.externalBankDebt, 0));

  const totalRevenue = round1(allStatements.reduce((s, st) => s + st.totalRevenue, 0));
  const defenseCostTotal = round1(allStatements.reduce((s, st) => s + st.defenseCostTotal, 0));
  const grossSurplus = round1(allStatements.reduce((s, st) => s + st.grossSurplus, 0));
  const operatingExpenseTotal = round1(allStatements.reduce((s, st) => s + st.operatingExpenseTotal, 0));
  const operatingIncome = round1(allStatements.reduce((s, st) => s + st.operatingIncome, 0));
  const netNonOperating = round1(allStatements.reduce((s, st) => s + st.netNonOperating, 0));
  const netIncome = round1(allStatements.reduce((s, st) => s + st.netIncome, 0));
  const gdpMonthly = round1(allStatements.reduce((s, st) => s + st.gdpMonthly, 0));

  const operatingCashFlow = round1(allStatements.reduce((s, st) => s + st.operatingCashFlow, 0));
  const investingCashFlow = round1(allStatements.reduce((s, st) => s + st.investingCashFlow, 0));
  const financingCashFlow = round1(allStatements.reduce((s, st) => s + st.financingCashFlow, 0));
  const netCashChange = round1(allStatements.reduce((s, st) => s + st.netCashChange, 0));
  const openingCrownCash = round1(allStatements.reduce((s, st) => s + st.openingCrownCash, 0));
  const closingCrownCash = round1(allStatements.reduce((s, st) => s + st.closingCrownCash, 0));

  const archive = buildConsolidatedTwoDecadeArchive(world);
  const extrasByYm = new Map<
    string,
    {
      debtIssued: number;
      debtRepaid: number;
      buildingCapex: number;
      fleetCharterOutflow: number;
      militaryCapex: number;
      unreconciledMovement: number;
      privyOpening: number;
      privyTransfer: number;
    }
  >();
  for (const st of archive.realmStatements) {
    for (const p of st.periodHistory || []) {
      const k = `${p.year}-${String(p.month).padStart(2, '0')}`;
      const cur = extrasByYm.get(k) || {
        debtIssued: 0,
        debtRepaid: 0,
        buildingCapex: 0,
        fleetCharterOutflow: 0,
        militaryCapex: 0,
        unreconciledMovement: 0,
        privyOpening: 0,
        privyTransfer: 0,
      };
      cur.debtIssued = round1(cur.debtIssued + (p.debtIssued || 0));
      cur.debtRepaid = round1(cur.debtRepaid + (p.debtRepaid || 0));
      cur.buildingCapex = round1(cur.buildingCapex + (p.buildingCapex || 0));
      cur.fleetCharterOutflow = round1(cur.fleetCharterOutflow + (p.fleetCharterOutflow || 0));
      cur.militaryCapex = round1(cur.militaryCapex + (p.militaryCapex || 0));
      cur.unreconciledMovement = round1(cur.unreconciledMovement + (p.unreconciledMovement || 0));
      cur.privyOpening = round1(cur.privyOpening + (p.privyOpening || 0));
      cur.privyTransfer = round1(cur.privyTransfer + (p.privyTransfer || 0));
      extrasByYm.set(k, cur);
    }
  }
  const consolidatedPeriodHistory: RealmFinancialPeriodSnapshot[] = [...archive.monthlyRows]
    .sort((a, b) => a.year - b.year || a.month - b.month)
    .map((r) => {
      const ex = extrasByYm.get(r.id);
      return {
        year: r.year,
        month: r.month,
        openingCrownCash: r.openingCrownCash,
        closingCrownCash: r.closingCrownCash,
        operatingCashFlow: r.operatingCashFlow,
        investingCashFlow: r.investingCashFlow,
        financingCashFlow: r.financingCashFlow,
        netCashChange: r.netCashChange,
        totalRevenue: r.totalRevenue,
        totalExpense: r.totalExpense,
        netIncome: r.netIncome,
        totalAssets: r.totalAssets,
        totalLiabilities: r.totalLiabilities,
        netEquity: r.netEquity,
        debtIssued: ex?.debtIssued ?? 0,
        debtRepaid: ex?.debtRepaid ?? 0,
        buildingCapex: ex?.buildingCapex ?? 0,
        fleetCharterOutflow: ex?.fleetCharterOutflow ?? 0,
        militaryCapex: ex?.militaryCapex ?? 0,
        unreconciledMovement: ex?.unreconciledMovement ?? 0,
        privyOpening: ex?.privyOpening ?? 0,
        privyClosing: privyCash,
        privyTransfer: ex?.privyTransfer ?? 0,
      };
    });

  const mergedJournal = allStatements
    .flatMap((st) =>
      st.journalEntries.map((je) => ({
        ...je,
        counterparty: je.counterparty ? `${st.realm.name} · ${je.counterparty}` : st.realm.name,
      }))
    )
    .sort((a, b) => b.year - a.year || b.month - a.month)
    .slice(0, 600);

  const trialMap = new Map<string, TrialBalanceAccount>();
  let trialDebitTotal = 0;
  let trialCreditTotal = 0;
  for (const st of allStatements) {
    for (const tb of st.trialBalance) {
      const cur = trialMap.get(tb.account) || {
        account: tb.account,
        category: tb.category,
        debitTotal: 0,
        creditTotal: 0,
        netBalance: 0,
        postingsCount: 0,
      };
      cur.debitTotal = round1(cur.debitTotal + tb.debitTotal);
      cur.creditTotal = round1(cur.creditTotal + tb.creditTotal);
      cur.netBalance = round1(cur.debitTotal - cur.creditTotal);
      cur.postingsCount += tb.postingsCount;
      trialMap.set(tb.account, cur);
    }
    trialDebitTotal = round1(trialDebitTotal + st.trialDebitTotal);
    trialCreditTotal = round1(trialCreditTotal + st.trialCreditTotal);
  }

  const avgPurity =
    allStatements.length > 0
      ? Math.round(allStatements.reduce((s, st) => s + st.coinPurityPct, 0) / allStatements.length)
      : 100;
  const revDenom = Math.max(0.1, totalRevenue);
  const incomeLines = sumLineSeries(allStatements.map((st) => st.incomeStatementLines)).map((l) => ({
    ...l,
    sharePct: round1((Math.abs(l.amount) / revDenom) * 100),
  }));

  const syntheticRealm: Realm = {
    ...(world.realms?.[0] || {
      id: 'consolidated_all',
      name: 'All Realms Consolidated',
      color: '#d97706',
      capitalBurgId: '',
      rulerId: '',
      government: 'Imperial Confederation',
      culture: 'Cosmopolitan',
      religion: 'Pluralist',
      treasury: crownCash,
      taxRate: 0.1,
      population: 0,
      burgCount: 0,
      countyIds: [],
      lawPolicy: {},
      relations: {},
      alliedRealmIds: [],
      enemyRealmIds: [],
      truceUntilYearByRealm: {},
    }),
    id: 'consolidated_all',
    name: `All Realms Consolidated (${allStatements.length} Crowns)`,
    treasury: crownCash,
  };

  const annualGdp = Math.max(1, gdpMonthly * 12);
  const opMargin = totalRevenue > 0 ? round1((operatingIncome / totalRevenue) * 100) : 0;

  return {
    realm: syntheticRealm,
    asOfYear: year,
    asOfMonth: month,
    currencyName: 'Multi-Realm Imperial Ledger Standard',
    currencyStandard: 'Composite Gold',
    coinPurityPct: avgPurity,
    inflationPct:
      allStatements.length > 0
        ? round1(allStatements.reduce((s, st) => s + st.inflationPct, 0) / allStatements.length)
        : 0,
    hasSettledHistory: allStatements.some((st) => st.hasSettledHistory),

    balanceSheetLines: sumLineSeries(allStatements.map((st) => st.balanceSheetLines)),
    currentAssetsTotal,
    fixedAssetsTotal,
    totalAssets,
    currentLiabilitiesTotal,
    longTermLiabilitiesTotal,
    totalLiabilities,
    totalEquity,
    crownCash,
    privyCash,

    marketWealthLines: sumLineSeries(allStatements.map((st) => st.marketWealthLines)),
    municipalCash,
    inventoryValue,
    tradeReceivables,
    domesticBankCapital,
    nationalMarketWealth,

    creditLimit,
    domesticDebt,
    externalBankDebt,

    incomeStatementLines: incomeLines,
    totalRevenue,
    defenseCostTotal,
    grossSurplus,
    operatingExpenseTotal,
    operatingIncome,
    netNonOperating,
    netIncome,
    gdpMonthly,

    cashFlowLines: sumLineSeries(allStatements.map((st) => st.cashFlowLines)),
    operatingCashFlow,
    investingCashFlow,
    financingCashFlow,
    netCashChange,
    openingCrownCash,
    closingCrownCash,
    periodHistory: consolidatedPeriodHistory,

    currentRatio: currentLiabilitiesTotal > 0 ? round2(currentAssetsTotal / currentLiabilitiesTotal) : round2(currentAssetsTotal),
    debtToAssetsPct: totalAssets > 0 ? round1((totalLiabilities / totalAssets) * 100) : 0,
    debtToAnnualGdpPct: round1(((domesticDebt + externalBankDebt) / annualGdp) * 100),
    operatingMarginPct: opMargin,
    runwayMonthsLabel:
      netIncome >= 0 ? 'Net Fiscal Surplus' : `${Math.max(0, round1(crownCash / Math.max(0.1, Math.abs(netIncome))))} mo`,

    journalEntries: mergedJournal,
    trialBalance: Array.from(trialMap.values()).sort(
      (a, b) => a.category.localeCompare(b.category) || Math.abs(b.netBalance) - Math.abs(a.netBalance)
    ),
    trialDebitTotal,
    trialCreditTotal,
  };
}

function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function buildAllRealmsConsolidatedFinancialsCsv(world: WorldState): {
  filename: string;
  content: string;
} {
  const year = world.currentYear || 1042;
  const month = world.month || 1;
  const overview = buildAllRealmsFinancialOverview(world);
  const consolidated = buildConsolidatedRealmsStatements(world);
  const archive = buildConsolidatedTwoDecadeArchive(world);

  const rows: Array<Array<string | number>> = [];

  rows.push(['ATLAS IMPERIALIS — CONSOLIDATED MULTI-REALM FINANCIAL LEDGER', `Year ${year} AC Month ${month}`, `Archive Window: ${archive.fromYear}-${archive.toYear} AC (up to 20 Years / 240 Months)`]);
  rows.push([]);

  // Section 1: Executive Comparison Summary Across All Realms
  rows.push(['SECTION 1: ALL-REALMS EXECUTIVE SUMMARY']);
  rows.push([
    'Realm',
    'Sovereign',
    'Crown Cash',
    'Crown Assets',
    'Crown Debt',
    'Crown Equity',
    'Market Wealth',
    'Monthly Revenue',
    'Monthly Expense',
    'Net Income',
    'Operating Cash Flow',
    'Debt / Annual GDP %',
    'Coin Purity %',
    'Status',
  ]);
  for (const r of overview) {
    rows.push([
      r.realm.name,
      r.sovereignName,
      r.crownCash,
      r.totalAssets,
      r.totalDebt,
      r.netEquity,
      r.nationalMarketWealth,
      r.monthlyRevenue,
      r.monthlyExpense,
      r.netIncome,
      r.operatingCashFlow,
      r.debtToGdpPct,
      r.coinPurityPct,
      r.isBankrupt ? 'Bankrupt' : 'Solvent',
    ]);
  }
  rows.push([
    'CONSOLIDATED TOTALS',
    `${overview.length} Crowns`,
    consolidated.crownCash,
    consolidated.totalAssets,
    round1(consolidated.domesticDebt + consolidated.externalBankDebt),
    consolidated.totalEquity,
    consolidated.nationalMarketWealth,
    consolidated.totalRevenue,
    round1(consolidated.totalRevenue - consolidated.netIncome),
    consolidated.netIncome,
    consolidated.operatingCashFlow,
    consolidated.debtToAnnualGdpPct,
    consolidated.coinPurityPct,
    'Consolidated',
  ]);
  rows.push([]);

  // Section 2: Consolidated Financial Statements
  rows.push(['SECTION 2: CONSOLIDATED BALANCE SHEET, INCOME STATEMENT & CASH FLOW (ALL REALMS)']);
  rows.push(['Realm Scope', 'Statement', 'Code', 'Section', 'Account', 'Amount (Gold)', 'Annualized 12x (Gold)', 'Note']);
  for (const line of consolidated.balanceSheetLines) {
    rows.push([consolidated.realm.name, 'Balance Sheet', line.code, line.section, line.account, line.amount, '', line.note]);
  }
  for (const line of consolidated.incomeStatementLines) {
    rows.push([consolidated.realm.name, 'Income Statement', line.code, line.section, line.account, line.amount, line.annualized ?? '', line.note]);
  }
  for (const line of consolidated.cashFlowLines) {
    rows.push([consolidated.realm.name, 'Cash Flow Statement', line.code, line.section, line.account, line.amount, '', line.note]);
  }
  rows.push([]);

  // Section 3: Individual Realm Financial Statements
  rows.push(['SECTION 3: PER-REALM DETAILED FINANCIAL STATEMENTS']);
  rows.push(['Realm', 'Statement', 'Code', 'Section', 'Account', 'Amount (Gold)', 'Annualized 12x (Gold)', 'Note']);
  for (const st of archive.realmStatements) {
    for (const line of st.balanceSheetLines) {
      rows.push([st.realm.name, 'Balance Sheet', line.code, line.section, line.account, line.amount, '', line.note]);
    }
    for (const line of st.incomeStatementLines) {
      rows.push([st.realm.name, 'Income Statement', line.code, line.section, line.account, line.amount, line.annualized ?? '', line.note]);
    }
    for (const line of st.cashFlowLines) {
      rows.push([st.realm.name, 'Cash Flow Statement', line.code, line.section, line.account, line.amount, '', line.note]);
    }
  }
  rows.push([]);

  // Section 4: Two-Decade (20-Year / 240-Month) Historical Archive
  rows.push(['SECTION 4: TWO-DECADE (20-YEAR) HISTORICAL ARCHIVE — CONSOLIDATED ANNUAL SUMMARY']);
  rows.push(['Year AC', 'Realms Reporting', 'Opening Cash', 'Revenue', 'Expense', 'Net Income', 'Operating CF', 'Investing CF', 'Financing CF', 'Net Cash Change', 'Year-End Cash', 'Year-End Assets', 'Year-End Debt', 'Year-End Equity']);
  for (const yr of archive.annualRows) {
    rows.push([
      yr.year,
      yr.realmsReporting,
      yr.openingCrownCash,
      yr.totalRevenue,
      yr.totalExpense,
      yr.netIncome,
      yr.operatingCashFlow,
      yr.investingCashFlow,
      yr.financingCashFlow,
      yr.netCashChange,
      yr.closingCrownCash,
      yr.totalAssets,
      yr.totalLiabilities,
      yr.netEquity,
    ]);
  }
  rows.push([]);

  rows.push(['SECTION 5: TWO-DECADE (20-YEAR / 240-MONTH) PER-REALM MONTHLY LEDGER HISTORY']);
  rows.push(['Realm', 'Year AC', 'Month', 'Opening Cash', 'Revenue', 'Expense', 'Net Income', 'Operating CF', 'Investing CF', 'Financing CF', 'Net Cash Change', 'Closing Cash', 'Total Assets', 'Total Debt', 'Net Equity']);
  for (const st of archive.realmStatements) {
    const sortedHist = [...st.periodHistory].sort((a, b) => b.year - a.year || b.month - a.month);
    for (const p of sortedHist) {
      rows.push([
        st.realm.name,
        p.year,
        p.month,
        p.openingCrownCash,
        p.totalRevenue,
        p.totalExpense,
        p.netIncome,
        p.operatingCashFlow,
        p.investingCashFlow,
        p.financingCashFlow,
        p.netCashChange,
        p.closingCrownCash,
        p.totalAssets,
        p.totalLiabilities,
        p.netEquity,
      ]);
    }
  }

  return {
    filename: `atlas-consolidated-all-realms-ledger-20y-year-${year}.csv`,
    content: rows.map((r) => r.map(csvCell).join(',')).join('\n'),
  };
}

export function downloadAllRealmsConsolidatedFinancialsCsv(world: WorldState): void {
  const { filename, content } = buildAllRealmsConsolidatedFinancialsCsv(world);
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}