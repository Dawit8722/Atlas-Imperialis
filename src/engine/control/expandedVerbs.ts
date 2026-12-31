// src/engine/control/expandedVerbs.ts
// Full 70+ verb matrix extension for the Command Bus: 38 additional real, undoable,
// invariant-checked sovereign decrees across Fiscal, Court/IC, Dynasty, Church,
// Intrigue, Military/Naval, and Diplomacy domains.

import type { HistoricalEvent, WorldState } from '../../types/world';
import { appendToLedger } from '../canonicalLedgerEngine';
import {
  ensureRealmBudget,
  recordRealmBudgetExtra,
  recordRealmJournalEntry,
} from '../economyEngine';
import { checkVerbInvariants } from './invariantRegistry';
import { scaleDecreeCost } from './simTuning';

export type ExpandedVerbName =
  // Fiscal & Economy (8)
  | 'charter_royal_mint'
  | 'issue_war_bonds'
  | 'audit_customs_houses'
  | 'fund_granary_reserves'
  | 'subsidize_guild_hall'
  | 'reform_land_cadastre'
  | 'grant_freeport_status'
  | 'open_royal_exchange'
  // Court & Inner Chamber (8)
  | 'appoint_royal_chancellor'
  | 'appoint_lord_steward'
  | 'appoint_high_marshal'
  | 'appoint_lord_justiciar'
  | 'grant_royal_pension'
  | 'commission_royal_chronicle'
  | 'host_coronation_banquet'
  | 'proclaim_royal_progress'
  // Dynasty & Estates (6)
  | 'arrange_royal_betrothal'
  | 'legitimize_royal_bastard'
  | 'designate_crown_heir'
  | 'grant_estate_privilege'
  | 'revoke_estate_privilege'
  | 'patronize_royal_academy'
  // Church & Faith (5)
  | 'endow_royal_abbey'
  | 'commission_cathedral_works'
  | 'petition_clergy_tithe'
  | 'proclaim_day_of_prayer'
  | 'call_synod'
  // Intrigue & Espionage (4)
  | 'fund_spy_network'
  | 'expose_court_conspiracy'
  | 'bribe_rival_captain'
  | 'spread_royal_propaganda'
  // War, Military & Naval (4)
  | 'expand_royal_armory'
  | 'commission_war_galley'
  | 'drill_standing_guard'
  | 'establish_march_garrison'
  // Diplomacy & Realmcraft (4)
  | 'propose_defensive_alliance'
  | 'send_royal_envoy'
  | 'denounce_rival_crown'
  | 'proclaim_royal_amnesty_treaty';

export interface ExpandedVerbAction {
  verb: ExpandedVerbName;
  realmId: string;
  targetRealmId?: string;
}

export interface ExpandedVerbSpec {
  verb: ExpandedVerbName;
  domain: 'fiscal' | 'court' | 'justice' | 'war' | 'diplomacy' | 'world';
  label: string;
  description: string;
  baseCost: number;
  revenueGain?: number;
  unrestDelta?: number; // per burg
  prestigeDelta?: number;
  tyrannyDelta?: number;
  devDelta?: number; // top/neediest burg
  menAtArmsDelta?: number;
  debtIssued?: number;
  appointRole?: 'Chancellor' | 'Steward' | 'Marshal' | 'Spymaster';
  appointStat?: 'baseDiplomacy' | 'baseStewardship' | 'baseMartial' | 'baseLearning';
  relationDelta?: number;
  forgeAlliance?: boolean;
  denounceRival?: boolean;
  estateDelta?: number;
  pietyDelta?: number;
  category: HistoricalEvent['category'];
  ledgerTitle: (realmName: string, extra?: string) => string;
  ledgerDesc: (realmName: string, cost: number, extra?: string) => string;
  budgetLine?:
    | 'administrationAndJustice'
    | 'buildingSubsidies'
    | 'diplomacyAndPatronage'
    | 'militaryCapex'
    | 'scutageAndAidsIncome';
  statementScope?: 'Operating' | 'Investing' | 'Financing';
  debitAccount?: string;
  creditAccount?: string;
}

export const EXPANDED_VERB_SPECS: Record<ExpandedVerbName, ExpandedVerbSpec> = {
  // Fiscal & Economy (8)
  charter_royal_mint: {
    verb: 'charter_royal_mint',
    domain: 'fiscal',
    label: 'Charter Royal Mint',
    description: 'Establish a regulated royal mint, lifting coinage prestige and commercial trust.',
    baseCost: 120,
    devDelta: 3,
    prestigeDelta: 14,
    unrestDelta: -2,
    category: 'Diplomacy',
    budgetLine: 'buildingSubsidies',
    statementScope: 'Investing',
    debitAccount: 'Royal Mint Charter Works',
    creditAccount: 'Crown Fisc Cash Vault',
    ledgerTitle: (r) => `${r} Charters a Royal Mint`,
    ledgerDesc: (r, c) => `${r} endowed a royal mint (${c}g), standardizing weights and boosting merchant confidence.`,
  },
  issue_war_bonds: {
    verb: 'issue_war_bonds',
    domain: 'fiscal',
    label: 'Issue Crown War Bonds',
    description: 'Raise 140g liquid cash as domestic debt (balance-sheet financing, not P&L).',
    baseCost: 0,
    debtIssued: 140,
    prestigeDelta: -4,
    category: 'Diplomacy',
    statementScope: 'Financing',
    debitAccount: 'Crown Fisc Cash Vault',
    creditAccount: 'Domestic Crown Debt Principal',
    ledgerTitle: (r) => `${r} Issues Crown War Bonds`,
    ledgerDesc: (r) => `The treasury of ${r} subscribed 140g in domestic Crown bonds to strengthen cash reserves.`,
  },
  audit_customs_houses: {
    verb: 'audit_customs_houses',
    domain: 'fiscal',
    label: 'Audit Customs Houses',
    description: 'Send royal auditors to curb port smuggling and recover 85g in tariff arrears.',
    baseCost: 30,
    revenueGain: 85,
    unrestDelta: 2,
    category: 'Diplomacy',
    budgetLine: 'scutageAndAidsIncome',
    statementScope: 'Operating',
    debitAccount: 'Crown Fisc Cash Vault',
    creditAccount: 'Customs Arrears & Tariff Audits',
    ledgerTitle: (r) => `${r} Audits Royal Customs`,
    ledgerDesc: (r) => `Exchequer auditors in ${r} uncovered skimming at toll houses, recovering 85g net of 30g inspection costs.`,
  },
  fund_granary_reserves: {
    verb: 'fund_granary_reserves',
    domain: 'fiscal',
    label: 'Fill Royal Granaries',
    description: 'Stockpile grain across settlements to calm food anxiety and lower unrest.',
    baseCost: 75,
    unrestDelta: -7,
    prestigeDelta: 6,
    category: 'Diplomacy',
    budgetLine: 'buildingSubsidies',
    statementScope: 'Operating',
    debitAccount: 'Grain Reserve & Relief Outlays',
    creditAccount: 'Crown Fisc Cash Vault',
    ledgerTitle: (r) => `${r} Fills Royal Granaries`,
    ledgerDesc: (r, c) => `${r} invested ${c}g in public grain stores, calming popular fear of dearth.`,
  },
  subsidize_guild_hall: {
    verb: 'subsidize_guild_hall',
    domain: 'fiscal',
    label: 'Subsidize Guild Hall',
    description: 'Back artisan workshops in the realm’s neediest town to raise development.',
    baseCost: 90,
    devDelta: 5,
    unrestDelta: -3,
    category: 'Diplomacy',
    budgetLine: 'buildingSubsidies',
    statementScope: 'Investing',
    debitAccount: 'Civic Charter & Infrastructure Subsidies',
    creditAccount: 'Crown Fisc Cash Vault',
    ledgerTitle: (r, b) => `${r} Endows Guild Hall${b ? ` in ${b}` : ''}`,
    ledgerDesc: (r, c, b) => `${r} funded master guild halls${b ? ` at ${b}` : ''} (${c}g), accelerating urban craft output.`,
  },
  reform_land_cadastre: {
    verb: 'reform_land_cadastre',
    domain: 'fiscal',
    label: 'Reform Land Cadastre',
    description: 'Survey realm hides and ploughlands to sharpen future assessments.',
    baseCost: 95,
    devDelta: 2,
    prestigeDelta: 10,
    unrestDelta: 3,
    category: 'Diplomacy',
    budgetLine: 'administrationAndJustice',
    statementScope: 'Operating',
    debitAccount: 'Chancery, Diplomacy & Patronage Expense',
    creditAccount: 'Crown Fisc Cash Vault',
    ledgerTitle: (r) => `${r} Compiles New Land Cadastre`,
    ledgerDesc: (r, c) => `Royal scribes surveyed the estates of ${r} (${c}g), modernizing tax rolls.`,
  },
  grant_freeport_status: {
    verb: 'grant_freeport_status',
    domain: 'fiscal',
    label: 'Grant Freeport Charter',
    description: 'Open a town to foreign merchants with lowered duties and rapid urban growth.',
    baseCost: 110,
    devDelta: 6,
    prestigeDelta: 8,
    unrestDelta: -4,
    category: 'Diplomacy',
    budgetLine: 'buildingSubsidies',
    statementScope: 'Investing',
    debitAccount: 'Civic Charter & Infrastructure Subsidies',
    creditAccount: 'Crown Fisc Cash Vault',
    ledgerTitle: (r, b) => `${r} Proclaims Freeport${b ? ` at ${b}` : ''}`,
    ledgerDesc: (r, c, b) => `${r} granted freeport liberties${b ? ` to ${b}` : ''} (${c}g), welcoming foreign traders.`,
  },
  open_royal_exchange: {
    verb: 'open_royal_exchange',
    domain: 'fiscal',
    label: 'Open Royal Exchange',
    description: 'Found a central merchant exchange to boost prestige and civic prosperity.',
    baseCost: 160,
    devDelta: 6,
    prestigeDelta: 22,
    unrestDelta: -3,
    category: 'Diplomacy',
    budgetLine: 'buildingSubsidies',
    statementScope: 'Investing',
    debitAccount: 'Civic Charter & Infrastructure Subsidies',
    creditAccount: 'Crown Fisc Cash Vault',
    ledgerTitle: (r) => `${r} Opens Royal Exchange`,
    ledgerDesc: (r, c) => `${r} inaugurated a grand royal exchange (${c}g) uniting regional financiers and guilds.`,
  },

  // Court & Inner Chamber (8)
  appoint_royal_chancellor: {
    verb: 'appoint_royal_chancellor',
    domain: 'court',
    label: 'Appoint Royal Chancellor',
    description: 'Elevate the realm’s ablest diplomat to the Privy Council Chancellor seat.',
    baseCost: 25,
    appointRole: 'Chancellor',
    appointStat: 'baseDiplomacy',
    prestigeDelta: 6,
    category: 'Diplomacy',
    budgetLine: 'diplomacyAndPatronage',
    statementScope: 'Operating',
    debitAccount: 'Chancery, Diplomacy & Patronage Expense',
    creditAccount: 'Crown Fisc Cash Vault',
    ledgerTitle: (r, n) => `${r} Names ${n || 'New'} Royal Chancellor`,
    ledgerDesc: (r, c, n) => `${n || 'A senior courtier'} received the Great Seal of ${r} (${c}g investiture).`,
  },
  appoint_lord_steward: {
    verb: 'appoint_lord_steward',
    domain: 'court',
    label: 'Appoint Lord Steward',
    description: 'Elevate the realm’s ablest administrator to oversee the Crown Fisc.',
    baseCost: 25,
    appointRole: 'Steward',
    appointStat: 'baseStewardship',
    prestigeDelta: 6,
    category: 'Diplomacy',
    budgetLine: 'diplomacyAndPatronage',
    statementScope: 'Operating',
    debitAccount: 'Chancery, Diplomacy & Patronage Expense',
    creditAccount: 'Crown Fisc Cash Vault',
    ledgerTitle: (r, n) => `${r} Names ${n || 'New'} Lord Steward`,
    ledgerDesc: (r, c, n) => `${n || 'A senior steward'} assumed charge of the treasury of ${r} (${c}g).`,
  },
  appoint_high_marshal: {
    verb: 'appoint_high_marshal',
    domain: 'court',
    label: 'Appoint High Marshal',
    description: 'Elevate the realm’s ablest captain to lead levies and royal arms.',
    baseCost: 25,
    appointRole: 'Marshal',
    appointStat: 'baseMartial',
    prestigeDelta: 6,
    category: 'Diplomacy',
    budgetLine: 'diplomacyAndPatronage',
    statementScope: 'Operating',
    debitAccount: 'Chancery, Diplomacy & Patronage Expense',
    creditAccount: 'Crown Fisc Cash Vault',
    ledgerTitle: (r, n) => `${r} Names ${n || 'New'} High Marshal`,
    ledgerDesc: (r, c, n) => `${n || 'A veteran captain'} received the marshal’s baton of ${r} (${c}g).`,
  },
  appoint_lord_justiciar: {
    verb: 'appoint_lord_justiciar',
    domain: 'court',
    label: 'Appoint Lord Justiciar',
    description: 'Elevate the realm’s ablest jurist to guard the King’s Peace.',
    baseCost: 25,
    appointRole: 'Spymaster',
    appointStat: 'baseLearning',
    prestigeDelta: 6,
    tyrannyDelta: -2,
    category: 'Justice & Trials',
    budgetLine: 'administrationAndJustice',
    statementScope: 'Operating',
    debitAccount: 'Chancery, Diplomacy & Patronage Expense',
    creditAccount: 'Crown Fisc Cash Vault',
    ledgerTitle: (r, n) => `${r} Names ${n || 'New'} Lord Justiciar`,
    ledgerDesc: (r, c, n) => `${n || 'A learned jurist'} took the Royal Bench of ${r} (${c}g).`,
  },
  grant_royal_pension: {
    verb: 'grant_royal_pension',
    domain: 'court',
    label: 'Grant Court Pensions',
    description: 'Endow loyal courtiers and widows to reduce tyranny and steady court morale.',
    baseCost: 50,
    tyrannyDelta: -5,
    unrestDelta: -3,
    prestigeDelta: 10,
    category: 'Diplomacy',
    budgetLine: 'diplomacyAndPatronage',
    statementScope: 'Operating',
    debitAccount: 'Chancery, Diplomacy & Patronage Expense',
    creditAccount: 'Crown Fisc Cash Vault',
    ledgerTitle: (r) => `${r} Grants Royal Pensions`,
    ledgerDesc: (r, c) => `The Crown of ${r} distributed ${c}g in stipends to loyal retainers and councilors.`,
  },
  commission_royal_chronicle: {
    verb: 'commission_royal_chronicle',
    domain: 'court',
    label: 'Commission Royal Chronicle',
    description: 'Sponsor court historians to glorify the dynasty and record royal deeds.',
    baseCost: 45,
    prestigeDelta: 24,
    tyrannyDelta: -2,
    category: 'Coronation',
    budgetLine: 'diplomacyAndPatronage',
    statementScope: 'Operating',
    debitAccount: 'Chancery, Diplomacy & Patronage Expense',
    creditAccount: 'Crown Fisc Cash Vault',
    ledgerTitle: (r) => `${r} Commissions Official Chronicle`,
    ledgerDesc: (r, c) => `Master chroniclers in ${r} began an illuminated history of the Crown (${c}g).`,
  },
  host_coronation_banquet: {
    verb: 'host_coronation_banquet',
    domain: 'court',
    label: 'Host Court Banquet',
    description: 'Fete visiting peers and magnates to bolster prestige and lower tyranny.',
    baseCost: 70,
    prestigeDelta: 20,
    tyrannyDelta: -4,
    unrestDelta: -4,
    category: 'Coronation',
    budgetLine: 'diplomacyAndPatronage',
    statementScope: 'Operating',
    debitAccount: 'Chancery, Diplomacy & Patronage Expense',
    creditAccount: 'Crown Fisc Cash Vault',
    ledgerTitle: (r) => `Grand Court Banquet in ${r}`,
    ledgerDesc: (r, c) => `Magnates gathered for a lavish banquet at the court of ${r} (${c}g).`,
  },
  proclaim_royal_progress: {
    verb: 'proclaim_royal_progress',
    domain: 'court',
    label: 'Undertake Royal Progress',
    description: 'Tour provincial towns in person to hear petitions and ease unrest.',
    baseCost: 65,
    unrestDelta: -7,
    prestigeDelta: 15,
    tyrannyDelta: -3,
    category: 'Diplomacy',
    budgetLine: 'diplomacyAndPatronage',
    statementScope: 'Operating',
    debitAccount: 'Chancery, Diplomacy & Patronage Expense',
    creditAccount: 'Crown Fisc Cash Vault',
    ledgerTitle: (r) => `Royal Progress Through ${r}`,
    ledgerDesc: (r, c) => `The sovereign rode in state through ${r} (${c}g), hearing petitions across the provinces.`,
  },

  // Dynasty & Estates (6)
  arrange_royal_betrothal: {
    verb: 'arrange_royal_betrothal',
    domain: 'court',
    label: 'Sponsor Noble Betrothal',
    description: 'Arrange prestigious house alliances to raise dynastic standing.',
    baseCost: 55,
    prestigeDelta: 18,
    relationDelta: 8,
    category: 'Dynastic Drama',
    budgetLine: 'diplomacyAndPatronage',
    statementScope: 'Operating',
    debitAccount: 'Chancery, Diplomacy & Patronage Expense',
    creditAccount: 'Crown Fisc Cash Vault',
    ledgerTitle: (r) => `Royal Betrothal Sponsored in ${r}`,
    ledgerDesc: (r, c) => `${r} sponsored noble marriage contracts (${c}g), cementing court loyalty.`,
  },
  legitimize_royal_bastard: {
    verb: 'legitimize_royal_bastard',
    domain: 'court',
    label: 'Issue Legitimation Writ',
    description: 'Grant full dynastic standing by Crown patent at modest prestige cost.',
    baseCost: 0,
    prestigeDelta: -8,
    unrestDelta: -2,
    tyrannyDelta: 2,
    category: 'Dynastic Drama',
    ledgerTitle: (r) => `${r} Issues Writ of Legitimation`,
    ledgerDesc: (r) => `By sovereign patent, ${r} recognized disputed heirs within the royal house.`,
  },
  designate_crown_heir: {
    verb: 'designate_crown_heir',
    domain: 'court',
    label: 'Confirm Crown Heir',
    description: 'Proclaim the succession before the assembled estates to steady peace.',
    baseCost: 0,
    unrestDelta: -4,
    prestigeDelta: 10,
    category: 'Coronation',
    ledgerTitle: (r) => `${r} Confirms the Succession`,
    ledgerDesc: (r) => `The estates of ${r} swore fealty to the confirmed Crown succession.`,
  },
  grant_estate_privilege: {
    verb: 'grant_estate_privilege',
    domain: 'fiscal',
    label: 'Grant Estate Privilege',
    description: 'Concede liberties to the great estates, sharply lowering unrest.',
    baseCost: 0,
    estateDelta: 12,
    unrestDelta: -6,
    tyrannyDelta: -4,
    category: 'Diplomacy',
    ledgerTitle: (r) => `${r} Grants Estate Liberties`,
    ledgerDesc: (r) => `${r} sealed new estate charters, strengthening noble loyalty and civil peace.`,
  },
  revoke_estate_privilege: {
    verb: 'revoke_estate_privilege',
    domain: 'fiscal',
    label: 'Revoke Estate Privilege',
    description: 'Resume royal prerogatives, raising tyranny and unrest for fiscal leverage.',
    baseCost: 0,
    estateDelta: -12,
    revenueGain: 55,
    unrestDelta: 5,
    tyrannyDelta: 7,
    category: 'Diplomacy',
    budgetLine: 'scutageAndAidsIncome',
    statementScope: 'Operating',
    debitAccount: 'Crown Fisc Cash Vault',
    creditAccount: 'Resumed Estate Rights Income',
    ledgerTitle: (r) => `${r} Resumes Estate Privileges`,
    ledgerDesc: (r) => `${r} curtailed traditional estate exemptions, reclaiming 55g while angering magnates.`,
  },
  patronize_royal_academy: {
    verb: 'patronize_royal_academy',
    domain: 'court',
    label: 'Patronize Royal Academy',
    description: 'Endow scholars, law clerks, and engineers to lift realm development.',
    baseCost: 115,
    devDelta: 4,
    prestigeDelta: 20,
    category: 'Diplomacy',
    budgetLine: 'diplomacyAndPatronage',
    statementScope: 'Investing',
    debitAccount: 'Royal Academy Endowment',
    creditAccount: 'Crown Fisc Cash Vault',
    ledgerTitle: (r) => `${r} Endows Royal Academy`,
    ledgerDesc: (r, c) => `${r} endowed a college of arts and law (${c}g), drawing learned minds to court.`,
  },

  // Church & Faith (4)
  endow_royal_abbey: {
    verb: 'endow_royal_abbey',
    domain: 'court',
    label: 'Endow Royal Abbey',
    description: 'Grant lands and silver to monastic foundations, soothing tyranny and unrest.',
    baseCost: 75,
    pietyDelta: 15,
    unrestDelta: -5,
    tyrannyDelta: -4,
    prestigeDelta: 10,
    category: 'Diplomacy',
    budgetLine: 'diplomacyAndPatronage',
    statementScope: 'Operating',
    debitAccount: 'Chancery, Diplomacy & Patronage Expense',
    creditAccount: 'Crown Fisc Cash Vault',
    ledgerTitle: (r) => `${r} Endows a Royal Abbey`,
    ledgerDesc: (r, c) => `${r} bestowed ${c}g upon monastic orders, winning clerical blessing and calm.`,
  },
  commission_cathedral_works: {
    verb: 'commission_cathedral_works',
    domain: 'court',
    label: 'Fund Cathedral Works',
    description: 'Sponsor soaring stonework to awe the faithful and elevate Crown prestige.',
    baseCost: 150,
    pietyDelta: 25,
    devDelta: 4,
    prestigeDelta: 30,
    unrestDelta: -4,
    category: 'Coronation',
    budgetLine: 'buildingSubsidies',
    statementScope: 'Investing',
    debitAccount: 'Cathedral & Monument Works',
    creditAccount: 'Crown Fisc Cash Vault',
    ledgerTitle: (r) => `${r} Funds Cathedral Construction`,
    ledgerDesc: (r, c) => `${r} committed ${c}g toward new cathedral vaults and bell towers.`,
  },
  petition_clergy_tithe: {
    verb: 'petition_clergy_tithe',
    domain: 'fiscal',
    label: 'Petition Clergy Subsidy',
    description: 'Request a 70g clerical contribution at the expense of slight resentment.',
    baseCost: 0,
    revenueGain: 70,
    pietyDelta: -10,
    unrestDelta: 3,
    category: 'Diplomacy',
    budgetLine: 'scutageAndAidsIncome',
    statementScope: 'Operating',
    debitAccount: 'Crown Fisc Cash Vault',
    creditAccount: 'Clerical Subsidy & Tithe Share',
    ledgerTitle: (r) => `${r} Collects Clerical Subsidy`,
    ledgerDesc: (r) => `Synod bishops in ${r} reluctantly granted 70g to aid the Crown fisc.`,
  },
  proclaim_day_of_prayer: {
    verb: 'proclaim_day_of_prayer',
    domain: 'court',
    label: 'Proclaim Day of Prayer',
    description: 'Order realm-wide vigils to ease fear, unrest, and royal tyranny.',
    baseCost: 20,
    pietyDelta: 10,
    unrestDelta: -5,
    tyrannyDelta: -2,
    category: 'Diplomacy',
    budgetLine: 'diplomacyAndPatronage',
    statementScope: 'Operating',
    debitAccount: 'Chancery, Diplomacy & Patronage Expense',
    creditAccount: 'Crown Fisc Cash Vault',
    ledgerTitle: (r) => `${r} Proclaims Day of Prayer`,
    ledgerDesc: (r, c) => `Bells tolled across ${r} (${c}g alms) as parishes prayed for concord and harvest.`,
  },
  call_synod: {
    verb: 'call_synod',
    domain: 'court',
    label: 'Call Ecumenical Synod',
    description: 'Convene bishops and theologians to settle doctrine and ease schism strain.',
    baseCost: 85,
    pietyDelta: 20,
    prestigeDelta: 15,
    unrestDelta: -4,
    category: 'Diplomacy',
    budgetLine: 'diplomacyAndPatronage',
    statementScope: 'Operating',
    debitAccount: 'Chancery, Diplomacy & Patronage Expense',
    creditAccount: 'Crown Fisc Cash Vault',
    ledgerTitle: (r) => `${r} Convenes an Ecumenical Synod`,
    ledgerDesc: (r, c) => `${r} spent ${c}g assembling bishops and scholars to mend doctrinal fractures.`,
  },

  // Intrigue & Espionage (4)
  fund_spy_network: {
    verb: 'fund_spy_network',
    domain: 'justice',
    label: 'Fund Spy Network',
    description: 'Expand informers and cipher clerks to keep watch on court factions.',
    baseCost: 60,
    unrestDelta: -3,
    prestigeDelta: 4,
    tyrannyDelta: 2,
    category: 'Assassination',
    budgetLine: 'administrationAndJustice',
    statementScope: 'Operating',
    debitAccount: 'Chancery, Diplomacy & Patronage Expense',
    creditAccount: 'Crown Fisc Cash Vault',
    ledgerTitle: (r) => `${r} Expands Royal Informers`,
    ledgerDesc: (r, c) => `${r} financed a discreet network of watchers across inns and courts (${c}g).`,
  },
  expose_court_conspiracy: {
    verb: 'expose_court_conspiracy',
    domain: 'justice',
    label: 'Expose Court Plot',
    description: 'Raid suspected cabals, seizing fines and asserting Crown vigilance.',
    baseCost: 40,
    revenueGain: 60,
    tyrannyDelta: 4,
    unrestDelta: -2,
    prestigeDelta: 10,
    category: 'Justice & Trials',
    budgetLine: 'administrationAndJustice',
    statementScope: 'Operating',
    debitAccount: 'Chancery, Diplomacy & Patronage Expense',
    creditAccount: 'Crown Fisc Cash Vault',
    ledgerTitle: (r) => `${r} Exposes Court Conspiracy`,
    ledgerDesc: (r) => `Agents of ${r} unmasked treasonous correspondence, netting 60g in seized surety.`,
  },
  bribe_rival_captain: {
    verb: 'bribe_rival_captain',
    domain: 'war',
    label: 'Bribe Rival Captains',
    description: 'Sow desertion among frontier mercenaries and bolster domestic readiness.',
    baseCost: 75,
    menAtArmsDelta: 90,
    prestigeDelta: -3,
    category: 'Battle',
    budgetLine: 'militaryCapex',
    statementScope: 'Operating',
    debitAccount: 'Military Arms & Recruitment CapEx',
    creditAccount: 'Crown Fisc Cash Vault',
    ledgerTitle: (r) => `${r} Turns Rival Mercenaries`,
    ledgerDesc: (r, c) => `Silver sent across the border (${c}g) induced 90 sellswords to swear to ${r}.`,
  },
  spread_royal_propaganda: {
    verb: 'spread_royal_propaganda',
    domain: 'court',
    label: 'Distribute Broadsheets',
    description: 'Send criers and heralds to praise the Crown and soften public dissent.',
    baseCost: 35,
    unrestDelta: -6,
    prestigeDelta: 8,
    category: 'Diplomacy',
    budgetLine: 'diplomacyAndPatronage',
    statementScope: 'Operating',
    debitAccount: 'Chancery, Diplomacy & Patronage Expense',
    creditAccount: 'Crown Fisc Cash Vault',
    ledgerTitle: (r) => `${r} Circulates Royal Proclamations`,
    ledgerDesc: (r, c) => `Heralds read royal manifestos across ${r} (${c}g), dampening rumors of revolt.`,
  },

  // War, Military & Naval (4)
  expand_royal_armory: {
    verb: 'expand_royal_armory',
    domain: 'war',
    label: 'Expand Royal Armory',
    description: 'Forge steel plate and crossbows to enlarge the Crown’s equipped reserve.',
    baseCost: 95,
    menAtArmsDelta: 180,
    devDelta: 2,
    category: 'Battle',
    budgetLine: 'militaryCapex',
    statementScope: 'Investing',
    debitAccount: 'Military Arms & Recruitment CapEx',
    creditAccount: 'Crown Fisc Cash Vault',
    ledgerTitle: (r) => `${r} Expands Royal Armory`,
    ledgerDesc: (r, c) => `Armorers of ${r} stocked new halberds and harnesses (${c}g), arming 180 soldiers.`,
  },
  commission_war_galley: {
    verb: 'commission_war_galley',
    domain: 'war',
    label: 'Launch War Galley',
    description: 'Build an armed coastal galley to guard sea lanes and project prestige.',
    baseCost: 130,
    menAtArmsDelta: 140,
    prestigeDelta: 14,
    category: 'Battle',
    budgetLine: 'militaryCapex',
    statementScope: 'Investing',
    debitAccount: 'Naval Dockyard & Galley CapEx',
    creditAccount: 'Crown Fisc Cash Vault',
    ledgerTitle: (r) => `${r} Launches Royal War Galley`,
    ledgerDesc: (r, c) => `Shipwrights launched a new war galley for ${r} (${c}g), expanding coastal reach.`,
  },
  drill_standing_guard: {
    verb: 'drill_standing_guard',
    domain: 'war',
    label: 'Drill Standing Guard',
    description: 'Hold seasonal muster drills sharpening discipline and deterring unrest.',
    baseCost: 45,
    menAtArmsDelta: 60,
    unrestDelta: -3,
    prestigeDelta: 6,
    category: 'Battle',
    budgetLine: 'militaryCapex',
    statementScope: 'Operating',
    debitAccount: 'Military Arms & Recruitment CapEx',
    creditAccount: 'Crown Fisc Cash Vault',
    ledgerTitle: (r) => `${r} Drills the Standing Guard`,
    ledgerDesc: (r, c) => `Company captains drilled royal levies across ${r} (${c}g) in pike and shield order.`,
  },
  establish_march_garrison: {
    verb: 'establish_march_garrison',
    domain: 'war',
    label: 'Establish March Garrison',
    description: 'Station border wardens to guard frontier passes and lower border unrest.',
    baseCost: 85,
    menAtArmsDelta: 130,
    unrestDelta: -4,
    category: 'Battle',
    budgetLine: 'militaryCapex',
    statementScope: 'Investing',
    debitAccount: 'Military Arms & Recruitment CapEx',
    creditAccount: 'Crown Fisc Cash Vault',
    ledgerTitle: (r) => `${r} Sets March Garrison`,
    ledgerDesc: (r, c) => `${r} stationed 130 border wardens (${c}g) along exposed frontier roads.`,
  },

  // Diplomacy & Realmcraft (4)
  propose_defensive_alliance: {
    verb: 'propose_defensive_alliance',
    domain: 'diplomacy',
    label: 'Forge Defensive Alliance',
    description: 'Sign a mutual defense pact with a friendly non-rival realm.',
    baseCost: 65,
    relationDelta: 18,
    forgeAlliance: true,
    prestigeDelta: 12,
    category: 'Diplomacy',
    budgetLine: 'diplomacyAndPatronage',
    statementScope: 'Operating',
    debitAccount: 'Chancery, Diplomacy & Patronage Expense',
    creditAccount: 'Crown Fisc Cash Vault',
    ledgerTitle: (r, p) => `Defensive Alliance: ${r} & ${p || 'Neighbor'}`,
    ledgerDesc: (r, c, p) => `Envoys sealed a defensive league between ${r} and ${p || 'a neighboring crown'} (${c}g).`,
  },
  send_royal_envoy: {
    verb: 'send_royal_envoy',
    domain: 'diplomacy',
    label: 'Dispatch Royal Envoy',
    description: 'Send gifts and ambassadors to warm relations with a neighboring court.',
    baseCost: 35,
    relationDelta: 14,
    prestigeDelta: 5,
    category: 'Diplomacy',
    budgetLine: 'diplomacyAndPatronage',
    statementScope: 'Operating',
    debitAccount: 'Chancery, Diplomacy & Patronage Expense',
    creditAccount: 'Crown Fisc Cash Vault',
    ledgerTitle: (r, p) => `${r} Sends Envoy to ${p || 'Foreign Court'}`,
    ledgerDesc: (r, c, p) => `Royal ambassadors bore gifts (${c}g) to cultivate goodwill with ${p || 'a neighbor'}.`,
  },
  denounce_rival_crown: {
    verb: 'denounce_rival_crown',
    domain: 'diplomacy',
    label: 'Denounce Rival Crown',
    description: 'Publicly indict a hostile crown before Christendom to rally prestige.',
    baseCost: 0,
    denounceRival: true,
    relationDelta: -18,
    prestigeDelta: 12,
    unrestDelta: -2,
    category: 'Diplomacy',
    ledgerTitle: (r, p) => `${r} Denounces ${p || 'Rival Crown'}`,
    ledgerDesc: (r, _c, p) => `Heralds of ${r} formally denounced the conduct of ${p || 'a rival realm'}.`,
  },
  proclaim_royal_amnesty_treaty: {
    verb: 'proclaim_royal_amnesty_treaty',
    domain: 'diplomacy',
    label: 'Proclaim Border Amnesty',
    description: 'Settle frontier raids with neighboring crowns, calming unrest and lifting trust.',
    baseCost: 45,
    relationDelta: 10,
    unrestDelta: -5,
    tyrannyDelta: -2,
    category: 'Diplomacy',
    budgetLine: 'diplomacyAndPatronage',
    statementScope: 'Operating',
    debitAccount: 'Chancery, Diplomacy & Patronage Expense',
    creditAccount: 'Crown Fisc Cash Vault',
    ledgerTitle: (r, p) => `${r} Seals Border Amnesty${p ? ` with ${p}` : ''}`,
    ledgerDesc: (r, c, p) => `Wardens settled cross-border grievances${p ? ` with ${p}` : ''} (${c}g), easing frontier tension.`,
  },
};

export const EXPANDED_VERB_LIST: ExpandedVerbSpec[] = Object.values(EXPANDED_VERB_SPECS);

export function isExpandedVerb(verb: string): verb is ExpandedVerbName {
  return Object.prototype.hasOwnProperty.call(EXPANDED_VERB_SPECS, verb);
}

export function runExpandedAction(
  world: WorldState,
  action: ExpandedVerbAction,
  ctx: {
    dryRun: boolean;
    source: string;
    emit: (d: { label: string; deltaText: string; tone: 'positive' | 'negative' | 'neutral' }) => void;
    addGate: (g: { id: string; label: string; satisfied: boolean; costLabel?: string }) => void;
  }
): { ok: boolean; summary: string; errors: string[]; costGold: number } {
  const spec = EXPANDED_VERB_SPECS[action.verb];
  const realm = world.realms?.find((r) => r.id === action.realmId);
  if (!realm) {
    return { ok: false, summary: 'Realm not found.', errors: ['Realm does not exist.'], costGold: 0 };
  }

  const realmBurgs = (world.burgs || []).filter((b) => b.stateId === realm.id);
  const monarch = world.characters?.find((c) => c.id === realm.rulerId && c.isAlive !== false);
  const cost = scaleDecreeCost(world, spec.baseCost);

  const inv = checkVerbInvariants(action.verb, world, {
    realmId: realm.id,
    goldCost: cost,
  });

  if (cost > 0) {
    ctx.addGate({
      id: 'treasury',
      label: `Crown Fisc ≥ ${cost}g`,
      satisfied: (realm.treasury || 0) >= cost,
      costLabel: `-${cost}g`,
    });
    ctx.emit({ label: 'Crown Fisc', deltaText: `-${cost}g`, tone: 'negative' });
  } else {
    ctx.addGate({ id: 'sovereign', label: 'Living Sovereign', satisfied: Boolean(monarch) });
  }

  // Pick optional partner/candidate
  let partner = undefined as (typeof world.realms)[number] | undefined;
  if (spec.forgeAlliance || spec.relationDelta || spec.denounceRival) {
    const enemies = new Set(realm.enemyRealmIds || []);
    const allies = new Set(realm.alliedRealmIds || []);
    const others = (world.realms || []).filter((r) => r.id !== realm.id);
    const pool = spec.denounceRival
      ? others.filter((r) => !allies.has(r.id))
      : spec.forgeAlliance
      ? others.filter((r) => !enemies.has(r.id) && !allies.has(r.id))
      : others;
    partner = action.targetRealmId
      ? pool.find((r) => r.id === action.targetRealmId)
      : [...pool].sort((a, b) =>
          spec.denounceRival
            ? (realm.diplomaticRelations?.[a.id] ?? 0) - (realm.diplomaticRelations?.[b.id] ?? 0)
            : (realm.diplomaticRelations?.[b.id] ?? 0) - (realm.diplomaticRelations?.[a.id] ?? 0)
        )[0];

    if (spec.forgeAlliance || spec.denounceRival) {
      ctx.addGate({
        id: 'partner',
        label: partner ? `Target: ${partner.name}` : 'Eligible neighboring realm',
        satisfied: Boolean(partner),
      });
    }
  }

  let appointee = undefined as (typeof world.characters)[number] | undefined;
  if (spec.appointRole && spec.appointStat) {
    const court = (world.characters || []).filter(
      (c) => c.realmId === realm.id && c.isAlive !== false && c.id !== realm.rulerId
    );
    appointee = [...court].sort(
      (a, b) => Number(b[spec.appointStat!] || 0) - Number(a[spec.appointStat!] || 0)
    )[0];
    ctx.addGate({
      id: 'appointee',
      label: appointee ? `Candidate: ${appointee.name}` : 'Eligible courtier',
      satisfied: Boolean(appointee),
    });
  }

  if (spec.revenueGain) {
    ctx.emit({ label: 'Crown Revenue', deltaText: `+${spec.revenueGain}g`, tone: 'positive' });
  }
  if (spec.debtIssued) {
    ctx.emit({ label: 'Cash (Financing)', deltaText: `+${spec.debtIssued}g bond`, tone: 'neutral' });
  }
  if (spec.unrestDelta) {
    ctx.emit({
      label: 'Realm Unrest',
      deltaText: `${spec.unrestDelta > 0 ? '+' : ''}${spec.unrestDelta} per burg`,
      tone: spec.unrestDelta < 0 ? 'positive' : 'negative',
    });
  }
  if (spec.prestigeDelta) {
    ctx.emit({
      label: 'Prestige',
      deltaText: `${spec.prestigeDelta > 0 ? '+' : ''}${spec.prestigeDelta}`,
      tone: spec.prestigeDelta > 0 ? 'positive' : 'negative',
    });
  }
  if (spec.tyrannyDelta) {
    ctx.emit({
      label: 'Tyranny',
      deltaText: `${spec.tyrannyDelta > 0 ? '+' : ''}${spec.tyrannyDelta}`,
      tone: spec.tyrannyDelta < 0 ? 'positive' : 'negative',
    });
  }
  if (spec.devDelta) {
    ctx.emit({ label: 'Development', deltaText: `+${spec.devDelta}`, tone: 'positive' });
  }
  if (spec.menAtArmsDelta) {
    ctx.emit({ label: 'Men-at-Arms', deltaText: `+${spec.menAtArmsDelta}`, tone: 'positive' });
  }
  if (spec.relationDelta && partner) {
    ctx.emit({
      label: `Relations (${partner.name})`,
      deltaText: `${spec.relationDelta > 0 ? '+' : ''}${spec.relationDelta}`,
      tone: spec.relationDelta > 0 ? 'positive' : 'negative',
    });
  }

  const missingPartner = (spec.forgeAlliance || spec.denounceRival) && !partner;
  const missingAppointee = Boolean(spec.appointRole) && !appointee;

  if (!inv.ok || missingPartner || missingAppointee) {
    const reason = missingPartner
      ? 'No eligible neighboring realm available.'
      : missingAppointee
      ? 'No eligible living courtier to appoint.'
      : inv.failures[0]?.reason || `${spec.label} blocked by invariants.`;
    return {
      ok: false,
      summary: reason,
      errors: [reason],
      costGold: cost,
    };
  }

  const targetBurg = spec.devDelta
    ? [...realmBurgs].sort((a, b) => (a.developmentLevel || 0) - (b.developmentLevel || 0))[0]
    : undefined;

  if (!ctx.dryRun) {
    const budget = ensureRealmBudget(realm, world);

    if (cost > 0) {
      realm.treasury = Math.round(((realm.treasury || 0) - cost) * 10) / 10;
      if (spec.budgetLine && spec.budgetLine !== 'scutageAndAidsIncome') {
        recordRealmBudgetExtra(realm, world, spec.budgetLine, cost);
      }
      if (spec.statementScope && spec.debitAccount && spec.creditAccount) {
        recordRealmJournalEntry(realm, world, {
          statementScope: spec.statementScope,
          debitAccount: spec.debitAccount,
          creditAccount: spec.creditAccount,
          amount: cost,
          memo: `${spec.label} (${ctx.source})`,
          counterparty: partner?.name || targetBurg?.name || appointee?.name || realm.name,
        });
      }
    }

    if (spec.revenueGain) {
      realm.treasury = Math.round(((realm.treasury || 0) + spec.revenueGain) * 10) / 10;
      recordRealmBudgetExtra(realm, world, 'scutageAndAidsIncome', spec.revenueGain);
      recordRealmJournalEntry(realm, world, {
        statementScope: 'Operating',
        debitAccount: 'Crown Fisc Cash Vault',
        creditAccount: spec.creditAccount || 'Extraordinary Crown Receipts',
        amount: spec.revenueGain,
        memo: `${spec.label} receipts (${ctx.source})`,
        counterparty: realm.name,
      });
    }

    if (spec.debtIssued) {
      realm.treasury = Math.round(((realm.treasury || 0) + spec.debtIssued) * 10) / 10;
      budget.domesticDebtOwed = Math.round(((budget.domesticDebtOwed || 0) + spec.debtIssued) * 10) / 10;
      if (!budget.pendingCycleTotals) budget.pendingCycleTotals = {};
      budget.pendingCycleTotals.debtIssued = Math.round(((budget.pendingCycleTotals.debtIssued || 0) + spec.debtIssued) * 10) / 10;
      recordRealmJournalEntry(realm, world, {
        statementScope: 'Financing',
        debitAccount: 'Crown Fisc Cash Vault',
        creditAccount: 'Domestic Crown Debt Principal',
        amount: spec.debtIssued,
        memo: `Crown War Bond issuance (${ctx.source})`,
        counterparty: 'Domestic Bondholders',
      });
    }

    if (spec.unrestDelta) {
      for (const b of realmBurgs) {
        b.unrest = Math.max(0, Math.min(100, Math.round(((b.unrest || 0) + spec.unrestDelta) * 10) / 10));
      }
    }

    if (spec.devDelta && targetBurg) {
      targetBurg.developmentLevel = Math.min(100, Math.round((targetBurg.developmentLevel || 20) + spec.devDelta));
    }

    if (spec.prestigeDelta && monarch) {
      monarch.prestige = Math.max(0, (monarch.prestige || 100) + spec.prestigeDelta);
    }

    if (spec.tyrannyDelta) {
      realm.tyranny = Math.max(0, Math.min(100, Math.round((realm.tyranny || 0) + spec.tyrannyDelta)));
    }

    if (spec.menAtArmsDelta && monarch) {
      monarch.menAtArms = (monarch.menAtArms || 0) + spec.menAtArmsDelta;
    }

    if (spec.appointRole && appointee) {
      appointee.role = spec.appointRole;
      appointee.loyalty = Math.min(100, (appointee.loyalty ?? 55) + 12);
    }

    if (spec.pietyDelta && monarch) {
      monarch.piety = Math.max(0, (monarch.piety || 50) + spec.pietyDelta);
    }
    if (action.verb === 'call_synod') {
      const relId = realm.religionId || realm.religion;
      if (relId && world.schismStrainByReligion) {
        const cur = world.schismStrainByReligion[relId] || 0;
        world.schismStrainByReligion[relId] = Math.max(0, Math.round((cur - 28) * 10) / 10);
      }
    }

    if (spec.estateDelta && world.estatesByRealm?.[realm.id]?.estates) {
      const estates = world.estatesByRealm[realm.id].estates;
      for (const est of Object.values(estates)) {
        if (est && typeof est.loyalty === 'number') {
          est.loyalty = Math.max(0, Math.min(100, Math.round(est.loyalty + spec.estateDelta)));
        }
      }
    }

    if (partner) {
      if (!realm.diplomaticRelations) realm.diplomaticRelations = {};
      if (!partner.diplomaticRelations) partner.diplomaticRelations = {};
      if (spec.relationDelta) {
        realm.diplomaticRelations[partner.id] = Math.max(-100, Math.min(100, (realm.diplomaticRelations[partner.id] ?? 0) + spec.relationDelta));
        partner.diplomaticRelations[realm.id] = Math.max(-100, Math.min(100, (partner.diplomaticRelations[realm.id] ?? 0) + spec.relationDelta));
      }
      if (spec.forgeAlliance) {
        realm.alliedRealmIds = Array.from(new Set([...(realm.alliedRealmIds || []), partner.id]));
        partner.alliedRealmIds = Array.from(new Set([...(partner.alliedRealmIds || []), realm.id]));
      }
      if (spec.denounceRival) {
        realm.enemyRealmIds = Array.from(new Set([...(realm.enemyRealmIds || []), partner.id]));
      }
    }

    const extraName = appointee?.name || partner?.name || targetBurg?.name;
    appendToLedger(world, {
      id: `hist_${action.verb}_${world.currentYear}_${world.month || 1}_${realm.id}`,
      year: world.currentYear || 1042,
      month: world.month || 1,
      category: spec.category,
      title: spec.ledgerTitle(realm.name, extraName),
      description: spec.ledgerDesc(realm.name, cost, extraName),
      realmId: realm.id,
      primaryActorId: monarch?.id,
      secondaryActorId: appointee?.id || partner?.rulerId,
      sourceSystem: 'command_bus',
      severity: spec.forgeAlliance || action.verb === 'commission_cathedral_works' ? 'major' : 'minor',
    });
  }

  const extraName = appointee?.name || partner?.name || targetBurg?.name;
  return {
    ok: true,
    summary: `${spec.label}${extraName ? ` (${extraName})` : ''} executed${cost > 0 ? ` (-${cost}g)` : ''}.`,
    errors: [],
    costGold: cost,
  };
}
