import {
  Burg,
  Character,
  County,
  Faction,
  Holding,
  PoliticalSystemState,
  Province,
  Realm,
  SettlementType,
  TaxPolicy,
  WorldState,
} from '../types/world';
import type { BankInstitution, BankLoan, BurgMarket } from '../types/economy';
import type { ActiveWar, Army, BattleTactic, UnitCategory } from '../types/warfare';
import { buildWorldIndex, type WorldTickIndex } from '../utils/worldIndex';
import { canFoundCadetBranch } from '../utils/heraldryBridge';
import { PRNG } from '../utils/proceduralNoise';
import {
  contributePersonalGoldToCrown,
  ensureRealmBudget,
  repayDomesticRealmLoan,
} from './economyEngine';
import {
  calculateRebuildCost,
  constructOrUpgradeBespokeSlot,
  ensureBurgBuildingSlots,
  executeBurgRebuild,
  getSettlementBlueprint,
} from './settlementDevelopmentEngine';
import {
  MERCENARY_COMPANIES,
  hireMercenaryCompany,
  isBlockingFortifiedSettlement,
  recruitNonLevyTroops,
} from './warfareEngine';
import {
  autoEnfeoffExcessHoldings,
  calculateDemesneLimit,
} from './feudalEngine';
import { selectAITactic } from './battleStrategy';
import {
  AggressiveExpansionEngine,
  ESTATE_PRIVILEGES,
  EstatesEngine,
  LIFESTYLE_AMBITIONS,
  LIFESTYLE_PERKS,
  LifestyleBranch,
  LifestylePerksEngine,
  TradeNodeEngine,
} from './grandStatecraftEngine';
import { assignFosterage } from './childhoodAndCouncilEngine';
import {
  POLITICAL_REFORM_CATALOG,
  attemptRatifyBill,
  dismissBill,
  ensureGovernanceInitialized,
  launchLocalReformPilot,
  persuadeCouncilorOnBill,
  proposeCouncilBill,
} from './governanceEngine';
import { issueSettlementCharter, calculateCharacterFeudalStanding } from './feudalEngine';
import { collectAllCharacterTraits } from './v17TraitDB';
import {
  DynasticFeudEngine,
  PlayerActionEngine,
  RealmDiplomacyEngine,
  generateUniqueId,
} from './v17GrandStrategyEngine';
import { getArchetypeBehavioralProfile, getPrestigeRank } from './characterStandingEngine';
import { WorldNameRegistry } from './namingEngine';

export interface AITickContext {
  idx: WorldTickIndex;
  marketsByBurg: Map<string, BurgMarket>;
  warsByRealm: Map<string, ActiveWar[]>;
  armiesByRealm: Map<string, Army[]>;
  factionsByRealm: Map<string, Faction[]>;
  holdingsByOwner: Map<string, Holding[]>;
  holdingsByBurg: Map<string, Holding>;
  provincesByRealm: Map<string, Province[]>;
  countiesByRealm: Map<string, County[]>;
  borderRivalsByRealm: Map<string, Set<string>>;
  loansByRealm: Map<string, Array<{ bank: BankInstitution; loan: BankLoan }>>;
}

export function isPlayerControlledRealm(world: WorldState, realm: Realm): boolean {
  return world.appMode === 'game' && world.playerRealmId === realm.id;
}

export function getMinReserve(isAtWar: boolean): number {
  return isAtWar ? 150 : 90;
}

export function buildAITickContext(w: WorldState, existingIdx?: WorldTickIndex): AITickContext {
  const idx = existingIdx || buildWorldIndex(w);
  const marketsByBurg = new Map<string, BurgMarket>();
  const warsByRealm = new Map<string, ActiveWar[]>();
  const armiesByRealm = new Map<string, Army[]>();
  const factionsByRealm = new Map<string, Faction[]>();
  const holdingsByOwner = new Map<string, Holding[]>();
  const holdingsByBurg = new Map<string, Holding>();
  const provincesByRealm = new Map<string, Province[]>();
  const countiesByRealm = new Map<string, County[]>();
  const borderRivalsByRealm = new Map<string, Set<string>>();
  const loansByRealm = new Map<string, Array<{ bank: BankInstitution; loan: BankLoan }>>();

  const rawMarkets = w.economy?.burgMarkets || w.burgMarkets || {};
  for (const [bid, mkt] of Object.entries(rawMarkets)) {
    if (mkt) marketsByBurg.set(bid, mkt);
  }

  const pushMap = <T>(map: Map<string, T[]>, key: string | undefined, item: T) => {
    if (!key) return;
    let list = map.get(key);
    if (!list) {
      list = [item];
      map.set(key, list);
    } else {
      list.push(item);
    }
  };

  for (const war of w.activeWars || []) {
    const seen = new Set<string>();
    for (const rid of [war.attackerRealmId, war.defenderRealmId, ...(war.alliedRealmIds || [])]) {
      if (rid && !seen.has(rid)) {
        seen.add(rid);
        pushMap(warsByRealm, rid, war);
      }
    }
  }

  const realmByColor = new Map<string, Realm>();
  for (const r of w.realms || []) {
    if (r.color) realmByColor.set(r.color, r);
    borderRivalsByRealm.set(r.id, new Set<string>());
  }

  for (const army of w.armies || []) {
    const cmd = idx.charById.get(army.commanderId || army.attackerId);
    const rid = army.realmId || cmd?.realmId || (army.color ? realmByColor.get(army.color)?.id : undefined);
    pushMap(armiesByRealm, rid, army);
  }

  for (const faction of w.factions || []) {
    const repId = faction.leaderId || faction.members[0];
    const rep = repId ? idx.charById.get(repId) : undefined;
    pushMap(factionsByRealm, rep?.realmId, faction);
  }

  for (const h of w.holdings || []) {
    pushMap(holdingsByOwner, h.ownerId, h);
    holdingsByBurg.set(h.id, h);
    if (h.id.startsWith('holding_')) {
      holdingsByBurg.set(h.id.slice('holding_'.length), h);
    }
  }

  const provById = new Map<string, Province>();
  const provRealmById = new Map<string, string>();
  for (const p of w.provinces || []) {
    provById.set(p.id, p);
    const rid = p.realmId;
    if (rid) {
      provRealmById.set(p.id, rid);
      pushMap(provincesByRealm, rid, p);
    }
  }

  // Fallback province realm association from counties if province.ownerId was unset
  for (const c of w.counties || []) {
    pushMap(countiesByRealm, c.realmId, c);
    if (c.realmId && !provRealmById.has(c.id)) {
      provRealmById.set(c.id, c.realmId);
    }
  }

  for (const p of w.provinces || []) {
    const rA = provRealmById.get(p.id);
    if (!rA) continue;
    const realmA = idx.realmById.get(rA);
    if (!realmA) continue;
    const rivalSet = borderRivalsByRealm.get(rA)!;
    for (const nId of p.neighbors || []) {
      const rB = provRealmById.get(nId);
      if (!rB || rB === rA) continue;
      const rel = realmA.diplomaticRelations?.[rB] ?? 0;
      const isEnemy = (realmA.enemyRealmIds || []).includes(rB) || rel <= -35;
      if (isEnemy) {
        rivalSet.add(rB);
      }
    }
  }

  for (const bank of w.economy?.bankInstitutions || []) {
    for (const loan of bank.activeLoans || []) {
      if ((loan.remainingBalance || 0) <= 0) continue;
      const borrower = idx.charById.get(loan.borrowerId);
      const bRealm = idx.realmByRulerId.get(loan.borrowerId) || (borrower ? idx.realmById.get(borrower.realmId) : undefined);
      if (bRealm) {
        pushMap(loansByRealm, bRealm.id, { bank, loan });
      }
    }
  }

  return {
    idx,
    marketsByBurg,
    warsByRealm,
    armiesByRealm,
    factionsByRealm,
    holdingsByOwner,
    holdingsByBurg,
    provincesByRealm,
    countiesByRealm,
    borderRivalsByRealm,
    loansByRealm,
  };
}

function getLivingMonarch(realm: Realm, ctx: AITickContext): Character | undefined {
  const c = realm.rulerId ? ctx.idx.charById.get(realm.rulerId) : undefined;
  return c && c.isAlive !== false ? c : undefined;
}

function isRealmAtWar(realmId: string, ctx: AITickContext): boolean {
  return (ctx.warsByRealm.get(realmId)?.length || 0) > 0;
}

// ============================================================================
// MODULE 1: DYNAMIC CROWN BUDGET, MAINTENANCE & DEBT
// ============================================================================

const TAX_TIERS: TaxPolicy[] = ['Low', 'Normal', 'High', 'Extortionate'];

export function stepAIBudgetAndDebt(realm: Realm, w: WorldState, ctx: AITickContext): void {
  if (isPlayerControlledRealm(w, realm) || realm.lockedFromAutoSim) return;
  const budget = ensureRealmBudget(realm, w);
  const monarch = getLivingMonarch(realm, ctx);
  const isAtWar = isRealmAtWar(realm.id, ctx);
  const minReserve = getMinReserve(isAtWar);
  const burgs = ctx.idx.burgsByRealm.get(realm.id) || [];
  const factions = ctx.factionsByRealm.get(realm.id) || [];

  let hasFamine = false;
  let maxUnrest = 0;
  for (const b of burgs) {
    if (b.foodSecurity === 'FAMINE' || b.isStarving) hasFamine = true;
    if ((b.unrest || 0) > maxUnrest) maxUnrest = b.unrest || 0;
  }

  let hasActiveFactionThreat = false;
  let threatScore = isAtWar ? 1.0 : 0.0;
  for (const f of factions) {
    if (f.ultimatumIssued || f.members.length >= 2) {
      hasActiveFactionThreat = true;
      threatScore = Math.max(threatScore, f.ultimatumIssued ? 0.9 : 0.75);
    }
  }
  const hostileNeighbors = ctx.borderRivalsByRealm.get(realm.id);
  if (hostileNeighbors && hostileNeighbors.size > 0) {
    for (const rid of hostileNeighbors) {
      const rel = realm.diplomaticRelations?.[rid] ?? 0;
      if ((realm.enemyRealmIds || []).includes(rid)) threatScore = Math.max(threatScore, 0.78);
      else if (rel <= -55) threatScore = Math.max(threatScore, 0.72);
    }
  }
  for (const col of w.coalitions || []) {
    if (col.targetRealmId === realm.id && col.memberRealmIds.length >= 2) {
      threatScore = Math.max(threatScore, 0.85);
    }
  }

  // 1. Army Maintenance Mothballing
  budget.armyMaintenanceRate = isAtWar || hasActiveFactionThreat || threatScore > 0.7 ? 1.0 : 0.55;

  // 2. Adaptive TaxPolicy (modulated by sovereign archetype & personality traits)
  const traits = new Set(monarch ? collectAllCharacterTraits(monarch) : []);
  const arch = getArchetypeBehavioralProfile(monarch?.aiArchetype);
  const isGreedy = traits.has('Greedy') || traits.has('Avaricious');
  const isCompassionateOrJust = traits.has('Just') || traits.has('Compassionate');
  const unrestDropThreshold = isGreedy ? Math.max(72, arch.taxUnrestTolerance) : arch.taxUnrestTolerance;
  const currentTierIdx = Math.max(0, TAX_TIERS.indexOf(budget.taxPolicy || 'Normal'));

  if (hasFamine || maxUnrest >= unrestDropThreshold) {
    if (currentTierIdx > 0) {
      budget.taxPolicy = TAX_TIERS[currentTierIdx - 1];
    }
  } else {
    const allSecure = burgs.every((b) => !b.foodSecurity || b.foodSecurity === 'SECURE');
    if (allSecure && maxUnrest < 25 && (realm.treasury || 0) < 160) {
      const maxTierIdx = isCompassionateOrJust ? Math.min(1, arch.preferredTaxMaxIdx) : arch.preferredTaxMaxIdx;
      if (currentTierIdx < maxTierIdx) {
        budget.taxPolicy = TAX_TIERS[currentTierIdx + 1];
      }
    }
  }

  // 3. Early External Bank Loan Payoff (highest interest first)
  const loans = ctx.loansByRealm.get(realm.id) || [];
  if (!isAtWar && loans.length > 0) {
    const sorted = [...loans].sort((a, b) => (b.loan.annualInterestRate || 0) - (a.loan.annualInterestRate || 0));
    for (const entry of sorted) {
      const payoff = Math.round((entry.loan.remainingBalance || entry.loan.principal) * 10) / 10;
      const treasury = realm.treasury || 0;
      if (payoff > 0 && treasury > Math.max(entry.loan.principal * 1.4, payoff + minReserve)) {
        realm.treasury = Math.round((treasury - payoff) * 10) / 10;
        entry.bank.treasury = Math.round(((entry.bank.treasury || 0) + payoff) * 10) / 10;
        entry.bank.isSolvent = entry.bank.treasury >= 900;
        entry.loan.remainingBalance = 0;
        entry.loan.monthsRemaining = 0;
        entry.loan.isDefaulted = false;
        entry.bank.activeLoans = entry.bank.activeLoans.filter((l) => l.id !== entry.loan.id);
        break;
      }
    }
  }

  if (!isAtWar && (budget.domesticDebtOwed || 0) > 0 && (realm.treasury || 0) > budget.domesticDebtOwed * 1.4 + minReserve) {
    repayDomesticRealmLoan(realm.id, w);
  }

  // 4. Monarch Privy Contribution when Crown broke & Monarch flush (scaled by archetype reinvestment rate)
  if ((realm.treasury || 0) < 50 && monarch && (monarch.treasury || 0) > 260 && !isGreedy && arch.crownReinvestRate >= 0.7) {
    const excess = (monarch.treasury || 0) - 180;
    const gift = Math.max(10, Math.round(excess * 0.45 * arch.crownReinvestRate));
    contributePersonalGoldToCrown(realm.id, w, gift);
  }
}

// ============================================================================
// MODULE 2: SETTLEMENT REBUILDS & BESPOKE SLOT UPGRADES
// ============================================================================

const FOOD_SLOT_IDS = new Set([
  'fv_tillage',
  'fv_mill',
  'fv_pasture',
  'fp_jetty',
  'fp_saltworks',
  'mh_pasture',
  'mt_cisterns',
  'bf_cistern',
  'rm_aqueducts',
]);

const MILITARY_SLOT_IDS = new Set([
  'bf_keep',
  'bf_walls',
  'bf_barracks',
  'bf_arsenal',
  'bf_beacons',
  'mt_walls',
  'rm_walls',
  'cc_palace',
  'cc_guard',
  'cc_walls',
  'tp_seawall',
  'as_walls',
  'fv_defense',
  'mh_watchtower',
  'fp_beacon',
]);

const TRADE_MARITIME_SLOT_IDS = new Set([
  'tp_harbor',
  'tp_customs',
  'tp_shipyard',
  'tp_fondaco',
  'tp_bank',
  'mt_bourse',
  'mt_fairground',
  'mt_guilds',
  'rm_bourse',
  'cc_markets',
  'fp_exchange',
  'fp_jetty',
  'fp_boatyard',
]);

const INDUSTRY_CIVIC_SLOT_IDS = new Set([
  'cc_chancery',
  'cc_mint',
  'rm_university',
  'rm_manufactories',
  'rm_mint',
  'as_scriptorium',
  'mh_smelter',
  'mh_mine',
  'mt_guilds',
]);

function pickBestUpgradeSlotForBurg(
  burg: Burg,
  availableGold: number,
  w: WorldState,
  ctx: AITickContext,
  needsFood: boolean,
  hasMilitaryThreat: boolean,
  needsToolsOrPaper: boolean,
  preferredBuilds?: string[]
): { slotId: string; cost: number; score: number } | null {
  const bp = getSettlementBlueprint(burg.type);
  const slots = ensureBurgBuildingSlots(burg);
  const dev = Math.floor(burg.developmentLevel ?? 10);
  const market = ctx.marketsByBurg.get(burg.id);
  const isTradeHub =
    burg.type === 'Trade Port' ||
    burg.type === 'Market Town' ||
    burg.type === 'Royal Metropolis' ||
    (burg.tradeConnectivity || 1) >= 1.2;

  let best: { slotId: string; cost: number; score: number } | null = null;

  for (const slotDef of bp.slots) {
    if (dev < slotDef.unlockDev) continue;
    const cur = slots[slotDef.id] || { level: 0 };
    if (cur.dilapidated) continue;
    const nextLvl = slotDef.levels.find((l) => l.level === cur.level + 1);
    if (!nextLvl || dev < nextLvl.minDev) continue;

    let surcharge = 0;
    for (const [k, amt] of Object.entries(nextLvl.commodityCosts || {})) {
      const needed = amt || 0;
      if (needed <= 0) continue;
      const cm = market?.markets?.[k as keyof typeof market.markets];
      const avail = cm ? Math.max(0, cm.stockpile || 0) : 0;
      const missing = Math.max(0, needed - avail);
      if (missing > 0) {
        surcharge += Math.round(missing * (cm?.currentPrice || 12) * 0.45 * 1.45);
      }
    }
    const totalCost = Math.round(nextLvl.goldCost + surcharge);
    if (totalCost > availableGold) continue;

    let score = 10 + (nextLvl.taxBonus || 0) * 1.5 + (nextLvl.devGrowthYr || 0) * 35;
    if (needsFood && FOOD_SLOT_IDS.has(slotDef.id)) score += 25;
    if (hasMilitaryThreat && (MILITARY_SLOT_IDS.has(slotDef.id) || slotDef.category === 'military')) score += 22;
    if (isTradeHub && (TRADE_MARITIME_SLOT_IDS.has(slotDef.id) || slotDef.category === 'maritime')) score += 18;
    if (needsToolsOrPaper && INDUSTRY_CIVIC_SLOT_IDS.has(slotDef.id)) score += 15;
    if (preferredBuilds && preferredBuilds.length > 0) {
      const cat = String(slotDef.category || '').toLowerCase();
      const sid = slotDef.id.toLowerCase();
      for (let pi = 0; pi < preferredBuilds.length; pi++) {
        const focus = preferredBuilds[pi];
        const bonus = pi === 0 ? 16 : 10;
        if (focus === 'food' && (FOOD_SLOT_IDS.has(slotDef.id) || cat === 'food')) score += bonus;
        else if (focus === 'military' && (MILITARY_SLOT_IDS.has(slotDef.id) || cat === 'military')) score += bonus;
        else if (focus === 'trade' && (TRADE_MARITIME_SLOT_IDS.has(slotDef.id) || cat === 'maritime' || cat === 'trade')) score += bonus;
        else if (focus === 'industry' && (INDUSTRY_CIVIC_SLOT_IDS.has(slotDef.id) || cat === 'industry')) score += bonus;
        else if (focus === 'temple' && (cat === 'temple' || /temple|abbey|scriptorium|cathedral|shrine/.test(sid))) score += bonus;
        else if (focus === 'civic' && (INDUSTRY_CIVIC_SLOT_IDS.has(slotDef.id) || cat === 'civic' || /guild|mint|chancery|university|aqueduct/.test(sid))) score += bonus;
      }
    }
    if (cur.level === 0) score += 6;
    if (surcharge > nextLvl.goldCost * 0.5) score -= 5;

    if (!best || score > best.score) {
      best = { slotId: slotDef.id, cost: totalCost, score };
    }
  }

  return best;
}

export function stepAISettlementDevelopment(realm: Realm, w: WorldState, ctx: AITickContext): void {
  const isPlayerRealm = isPlayerControlledRealm(w, realm);
  const realmBurgs = ctx.idx.burgsByRealm.get(realm.id) || [];
  if (realmBurgs.length === 0) return;

  const isAtWar = isRealmAtWar(realm.id, ctx);
  const minReserve = getMinReserve(isAtWar);
  const monarch = getLivingMonarch(realm, ctx);
  const crownArch = getArchetypeBehavioralProfile(monarch?.aiArchetype);

  // 1 & 2. Crown Post-War Reconstruction & Crown Strategic Slot Upgrades (NEVER for player realm!)
  if (!isPlayerRealm && !realm.lockedFromAutoSim) {
    const treasury = realm.treasury || 0;

    // 1. Crown Post-War Reconstruction
    if (!isAtWar && treasury > 240) {
      let worstBurg: Burg | undefined;
      for (const b of realmBurgs) {
        if ((b.devastation || 0) >= 15 && (!worstBurg || (b.devastation || 0) > (worstBurg.devastation || 0))) {
          worstBurg = b;
        }
      }
      if (worstBurg) {
        const fullEst = calculateRebuildCost(worstBurg, w, 1.0);
        const maxSpend = Math.max(0, treasury - minReserve);
        if (fullEst.totalGoldIfImportingMissing > 0 && fullEst.totalGoldIfImportingMissing <= maxSpend) {
          executeBurgRebuild(worstBurg.id, 1.0, w);
        } else {
          const halfEst = calculateRebuildCost(worstBurg, w, 0.5);
          if (halfEst.totalGoldIfImportingMissing > 0 && halfEst.totalGoldIfImportingMissing <= maxSpend) {
            executeBurgRebuild(worstBurg.id, 0.5, w);
          }
        }
      }
    }

    // 2. Crown Strategic Slot Upgrades (threshold scaled by archetype crownReinvestRate)
    const afterRebuildTreasury = realm.treasury || 0;
    const crownUpgradeThreshold = Math.round(360 / Math.max(0.65, crownArch.crownReinvestRate));
    if (afterRebuildTreasury > crownUpgradeThreshold) {
      const maxCrownSpend = Math.max(0, afterRebuildTreasury - minReserve);
      const needsFood = realmBurgs.some((b) => b.foodSecurity && b.foodSecurity !== 'SECURE');
      const hasMilitaryThreat = isAtWar || (ctx.borderRivalsByRealm.get(realm.id)?.size || 0) > 0;

      let totalPaper = 0;
      let totalIron = 0;
      for (const b of realmBurgs) {
        const mkt = ctx.marketsByBurg.get(b.id);
        if (mkt) {
          totalPaper += mkt.markets?.['Paper & Codices']?.stockpile || mkt.markets?.['Parchment & Vellum']?.stockpile || 0;
          totalIron += mkt.markets?.Iron?.stockpile || 0;
        }
      }
      const needsToolsOrPaper = totalPaper < realmBurgs.length * 1.5 || totalIron < realmBurgs.length * 1.5;

      let bestCandidate: { burg: Burg; slotId: string; score: number } | null = null;
      for (const b of realmBurgs) {
        const mkt = ctx.marketsByBurg.get(b.id);
        const cofferSpendable = Math.max(0, (mkt?.treasury ?? b.treasury ?? 0) - (mkt?.workingCapitalFloat ?? 0) * 0.4);
        const pick = pickBestUpgradeSlotForBurg(
          b,
          maxCrownSpend + cofferSpendable,
          w,
          ctx,
          needsFood,
          hasMilitaryThreat,
          needsToolsOrPaper,
          crownArch.preferredBuilds
        );
        if (pick && (!bestCandidate || pick.score > bestCandidate.score)) {
          bestCandidate = { burg: b, slotId: pick.slotId, score: pick.score };
        }
      }
      if (bestCandidate) {
        constructOrUpgradeBespokeSlot(bestCandidate.burg.id, bestCandidate.slotId, w, 'sovereign');
      }
    }
  }

  // 3. Vassal Noble Auto-Reinvestment (Stops Noble Hoarding; allowed inside player realm for AI vassals!)
  if (!isAtWar) {
    const realmChars = [...(ctx.idx.livingByRealm.get(realm.id) || [])]
      .filter(
        (ch) =>
          ch.id !== monarch?.id &&
          ch.id !== realm.rulerId &&
          !ch.lockedFromAutoSim &&
          !ch.isImprisoned &&
          (ch.treasury || 0) > 190 &&
          (ctx.idx.burgsByOwner.get(ch.id)?.length || 0) > 0
      )
      .sort((a, b) => (b.treasury || 0) - (a.treasury || 0));
    let vassalUpgradesThisQuarter = 0;
    for (const ch of realmChars) {
      if (vassalUpgradesThisQuarter >= 2) break;
      const personalGold = ch.treasury || 0;
      const hasActiveDebt = (w.economy?.bankInstitutions || []).some((bk) =>
        bk.activeLoans.some((l) => l.borrowerId === ch.id && !l.isDefaulted && l.remainingBalance > 0)
      );
      if (hasActiveDebt) {
        if (personalGold > 180) {
          for (const bk of w.economy?.bankInstitutions || []) {
            const openLoan = bk.activeLoans.find((l) => l.borrowerId === ch.id && !l.isDefaulted && l.remainingBalance > 0);
            if (!openLoan) continue;
            const payAmt = Math.min(openLoan.remainingBalance, personalGold - 90);
            if (payAmt > 0) {
              ch.treasury = Math.round((personalGold - payAmt) * 10) / 10;
              openLoan.remainingBalance = Math.round((openLoan.remainingBalance - payAmt) * 10) / 10;
              bk.treasury = Math.round(((bk.treasury || 0) + payAmt) * 10) / 10;
              bk.isSolvent = bk.treasury >= 900;
              if (openLoan.remainingBalance <= 0.05) {
                openLoan.remainingBalance = 0;
                openLoan.monthsRemaining = 0;
                bk.activeLoans = bk.activeLoans.filter((l) => l.id !== openLoan.id);
              }
              break;
            }
          }
        }
        continue;
      }
      const ownedBurgs = ctx.idx.burgsByOwner.get(ch.id) || [];
      const vassalArch = getArchetypeBehavioralProfile(ch.aiArchetype);

      const spendCap = Math.min((personalGold - 120) * 0.6 * vassalArch.crownReinvestRate, personalGold - 90);
      if (spendCap < 80) continue;

      for (const b of ownedBurgs) {
        const needsFood = b.foodSecurity !== 'SECURE';
        const pick = pickBestUpgradeSlotForBurg(
          b,
          spendCap,
          w,
          ctx,
          needsFood,
          false,
          false,
          vassalArch.preferredBuilds
        );
        if (pick) {
          const res = constructOrUpgradeBespokeSlot(b.id, pick.slotId, w, 'personal');
          if (res.success) {
            vassalUpgradesThisQuarter++;
            break;
          }
        }
      }
    }
  }
}

// ============================================================================
// MODULE 3: SPECIALIZED MEN-AT-ARMS, SIEGE CORPS & MERCENARIES
// ============================================================================

export function stepAIMilitaryAndMercenaries(realm: Realm, w: WorldState, ctx: AITickContext): void {
  if (isPlayerControlledRealm(w, realm) || realm.lockedFromAutoSim) return;
  const monarch = getLivingMonarch(realm, ctx);
  if (!monarch) return;

  const isAtWar = isRealmAtWar(realm.id, ctx);
  const realmArmies = ctx.armiesByRealm.get(realm.id) || [];

  // Peace Disband: immediately dismiss mercenary contracts once all wars end
  if (!isAtWar) {
    for (let i = realmArmies.length - 1; i >= 0; i--) {
      const army = realmArmies[i];
      if (!army.regiments || army.regiments.length === 0) continue;
      let removedTroops = 0;
      const kept = army.regiments.filter((reg) => {
        if (reg.id.startsWith('merc')) {
          removedTroops += Math.max(0, reg.count || 0);
          return false;
        }
        return true;
      });
      if (removedTroops > 0) {
        army.regiments = kept;
        army.strength = Math.max(0, kept.reduce((acc, r) => acc + Math.max(0, r.count || 0), 0));
        monarch.menAtArms = Math.max(0, (monarch.menAtArms || 0) - removedTroops);
        if (army.strength <= 0 && w.armies) {
          const idxInWorld = w.armies.indexOf(army);
          if (idxInWorld >= 0) w.armies.splice(idxInWorld, 1);
        }
      }
    }
    return;
  }

  const wars = ctx.warsByRealm.get(realm.id) || [];
  const activeFieldArmies = realmArmies.filter((a) => !a.isReturning && !a.isGarrison);
  const primaryArmy = activeFieldArmies.sort((a, b) => b.strength - a.strength)[0];
  const minReserve = getMinReserve(true);

  // Check if enemy holds any Tier 2+ fortified burgs
  let enemyHasFortress = false;
  let worstWarScore = 0;
  for (const war of wars) {
    const enemyRealmId = war.attackerRealmId === realm.id ? war.defenderRealmId : war.attackerRealmId;
    const pScore = war.attackerRealmId === realm.id ? war.warScore : -war.warScore;
    if (pScore < worstWarScore) worstWarScore = pScore;
    if (!enemyHasFortress && enemyRealmId) {
      for (const b of ctx.idx.burgsByRealm.get(enemyRealmId) || []) {
        const h = ctx.holdingsByBurg.get(b.id);
        if (h && isBlockingFortifiedSettlement(h, b).blocks) {
          enemyHasFortress = true;
          break;
        }
      }
    }
  }

  // Gather local commodity stockpiles across realm markets
  const realmBurgs = ctx.idx.burgsByRealm.get(realm.id) || [];
  let hasSiegeMats = false;
  let hasSteelArms = false;
  let hasCrossbowBolts = false;
  let hasWarhorses = false;
  for (const b of realmBurgs) {
    const mkts = ctx.marketsByBurg.get(b.id)?.markets;
    if (!mkts) continue;
    if ((mkts.Blackpowder?.stockpile || 0) >= 1 || (mkts['Bronze & Brassware']?.stockpile || 0) >= 1 || (mkts.Timber?.stockpile || 0) >= 4) {
      hasSiegeMats = true;
    }
    if ((mkts['Steel Arms & Armor']?.stockpile || 0) >= 1) hasSteelArms = true;
    if ((mkts['Crossbow Bolts']?.stockpile || 0) >= 1) hasCrossbowBolts = true;
    if ((mkts.Warhorses?.stockpile || 0) >= 1) hasWarhorses = true;
  }

  // 1. Counter Tier 2+ Castle Zones of Control & balance Men-at-Arms roles
  const regs = primaryArmy?.regiments || [];
  const siegeCount = regs.filter((r) => r.category === 'Siege').reduce((s, r) => s + r.count, 0);
  const treasury = realm.treasury || 0;

  if (treasury > 220 && primaryArmy) {
    let desiredCat: Exclude<UnitCategory, 'Levy'> | null = null;
    if (enemyHasFortress && siegeCount < 1 && hasSiegeMats && treasury - 90 >= minReserve) {
      desiredCat = 'Siege';
    } else {
      const counts: Record<string, number> = {};
      for (const r of regs) counts[r.category] = (counts[r.category] || 0) + r.count;
      if ((counts.Infantry || 0) < 100 && hasSteelArms && treasury - 40 >= minReserve) desiredCat = 'Infantry';
      else if ((counts.Ranged || 0) < 100 && hasCrossbowBolts && treasury - 30 >= minReserve) desiredCat = 'Ranged';
      else if ((counts.Cavalry || 0) < 100 && hasWarhorses && treasury - 75 >= minReserve) desiredCat = 'Cavalry';
      else if ((counts.CulturalSpecial || 0) < 100 && hasSteelArms && treasury - 85 >= minReserve) desiredCat = 'CulturalSpecial';
    }
    if (desiredCat) {
      recruitNonLevyTroops(monarch.id, desiredCat, 100, w);
    }
  }

  // 2. Emergency Mercenary Hiring (threshold & cost modulated by AI archetype & Prestige discount)
  let activeMercCompanies = 0;
  for (const a of realmArmies) {
    if (a.isReturning || a.isGarrison) continue;
    for (const r of a.regiments || []) {
      if (r.id.startsWith('merc')) activeMercCompanies++;
    }
  }
  const hiredMercRecently = (w.history || []).some(
    (h) =>
      h.year >= w.currentYear - 1 &&
      (h.id.startsWith('hist_merc') || h.title.startsWith('Mercenaries Hired:')) &&
      (h.realmId === realm.id || h.primaryActorId === monarch.id)
  );

  const monarchArch = getArchetypeBehavioralProfile(monarch.aiArchetype);
  const prestigeDiscountMult = Math.max(0.75, 1 - getPrestigeRank(monarch.prestige).mercenaryDiscountPct / 100);
  const postRecruitTreasury = realm.treasury || 0;
  if (
    primaryArmy &&
    worstWarScore <= monarchArch.mercenaryUrgencyWarScore &&
    postRecruitTreasury >= Math.round(240 * prestigeDiscountMult) &&
    activeMercCompanies === 0 &&
    !hiredMercRecently
  ) {
    let pickId: (typeof MERCENARY_COMPANIES)[number]['id'] | null = null;
    if (enemyHasFortress && postRecruitTreasury - Math.round(160 * prestigeDiscountMult) >= 120) {
      pickId = 'siege_engineers';
    } else if (postRecruitTreasury - Math.round(195 * prestigeDiscountMult) >= minReserve) {
      pickId = 'condottieri';
    } else if (postRecruitTreasury - Math.round(110 * prestigeDiscountMult) >= 125) {
      pickId = 'crossbow_company';
    }
    if (pickId) {
      hireMercenaryCompany(monarch.id, pickId, w);
    }
  }
}

// Monthly wartime tactics refresh & amphibious port consolidation
function stepAIWarfareMonthly(realm: Realm, w: WorldState, ctx: AITickContext): void {
  if (isPlayerControlledRealm(w, realm) || realm.lockedFromAutoSim) return;
  const wars = ctx.warsByRealm.get(realm.id) || [];
  const realmArmies = ctx.armiesByRealm.get(realm.id) || [];

  // Run Military & Mercenaries (includes immediate peacetime mercenary disband if !isAtWar)
  stepAIMilitaryAndMercenaries(realm, w, ctx);

  if (wars.length === 0) return;

  // 1. Dynamic Tactics Counter-Picking for active AI field armies
  const warById = new Map(wars.map((war) => [war.id, war]));
  for (const army of realmArmies) {
    if (army.isPlayerControlled || army.isReturning || army.isGarrison) continue;
    const war = army.warId ? warById.get(army.warId) : wars[0];
    const enemyRealmId = war
      ? war.attackerRealmId === realm.id
        ? war.defenderRealmId
        : war.attackerRealmId
      : undefined;
    const enemyPrev: BattleTactic | undefined = enemyRealmId ? war?.lastTacticByRealm?.[enemyRealmId] : undefined;
    const cmd = ctx.idx.charById.get(army.commanderId || army.attackerId);
    const tgtHolding = army.targetHoldingId ? w.holdings?.find((h) => h.id === army.targetHoldingId) : undefined;
    const tgtProv = tgtHolding ? w.provinces?.find((p) => p.id === tgtHolding.provinceId) : undefined;
    const armyTerrain = tgtProv?.terrain || 'Plains';
    const wt = w.activeWeather?.type;
    const curWeather =
      wt === 'Heavy Blizzard' || wt === 'Alpine Whiteout'
        ? 'blizzard'
        : wt === 'Spring Thaw & Deluge' || wt === 'Autumn Gale & Tempest'
        ? 'rain_storm'
        : w.currentSeason === 'Winter'
        ? 'blizzard'
        : 'clear';
    army.tactic = selectAITactic({
      army,
      terrain: armyTerrain,
      isDefender: Boolean(army.isDefender),
      commander: cmd,
      enemyPreviousTactic: enemyPrev || army.previousTactic,
      weather: curWeather,
    });
  }

  // 2. Amphibious Sea Consolidation: merge smaller staged AI armies waiting at the same embarkation port
  const stagedByPort = new Map<string, Army[]>();
  for (const army of realmArmies) {
    if (army.isPlayerControlled || army.isReturning || army.isGarrison || army.isEmbarked) continue;
    if (army.stagedAtPortBurgId) {
      const key = `${army.warId || 'war'}_${army.stagedAtPortBurgId}`;
      const list = stagedByPort.get(key) || [];
      list.push(army);
      stagedByPort.set(key, list);
    }
  }
  for (const group of stagedByPort.values()) {
    if (group.length < 2) continue;
    group.sort((a, b) => b.strength - a.strength);
    const primary = group[0];
    for (let j = 1; j < group.length; j++) {
      const donor = group[j];
      primary.strength += donor.strength;
      if (donor.regiments && donor.regiments.length > 0) {
        if (!primary.regiments) primary.regiments = [];
        primary.regiments.push(...donor.regiments);
      }
      if (w.armies) {
        const idxInW = w.armies.indexOf(donor);
        if (idxInW >= 0) w.armies.splice(idxInW, 1);
      }
    }
  }
}

// ============================================================================
// MODULE 4: EU4 TRADE STEERING & STRATEGIC EMBARGOES
// ============================================================================

export function stepAITradeAndEmbargoes(realm: Realm, w: WorldState, ctx: AITickContext): void {
  if (isPlayerControlledRealm(w, realm) || realm.lockedFromAutoSim) return;
  const nodes = TradeNodeEngine.ensureTradeNodesInitialized(w);
  if (nodes.length > 0) {
    const capBurg = ctx.idx.burgById.get(realm.capitalBurgId);
    const capCountyId = capBurg?.countyId;

    let homeNode =
      nodes.find((n) => n.hubBurgId === realm.capitalBurgId) ||
      (capCountyId ? nodes.find((n) => n.countyIds.includes(capCountyId)) : undefined);
    if (!homeNode) {
      let bestPower = -1;
      for (const n of nodes) {
        const s = n.shares.find((sh) => sh.realmId === realm.id);
        if (s && s.power > bestPower) {
          bestPower = s.power;
          homeNode = n;
        }
      }
    }

    if (homeNode) {
      const homeShare = homeNode.shares.find((s) => s.realmId === realm.id);
      if (!homeShare || homeShare.policy !== 'Collect') {
        TradeNodeEngine.setRealmTradePolicy(homeNode.id, realm.id, 'Collect', w);
      }

      // BFS upstream from homeNode so any node with a directed path into homeNode steers toward it
      const canReachHome = new Set<string>([homeNode.id]);
      let changed = true;
      while (changed) {
        changed = false;
        for (const n of nodes) {
          if (canReachHome.has(n.id)) continue;
          if ((n.downstreamNodeIds || []).some((dst) => canReachHome.has(dst))) {
            canReachHome.add(n.id);
            changed = true;
          }
        }
      }

      for (const n of nodes) {
        if (n.id === homeNode.id) continue;
        const share = n.shares.find((s) => s.realmId === realm.id);
        if (!share || share.power < 4) continue;
        const isTerminal = !n.downstreamNodeIds || n.downstreamNodeIds.length === 0;
        if (!isTerminal && canReachHome.has(n.id) && share.policy !== 'Steer') {
          TradeNodeEngine.setRealmTradePolicy(n.id, realm.id, 'Steer', w);
        }
      }
    }
  }

  // Wartime & Rival Embargoes
  const warEnemies = new Set<string>();
  for (const war of ctx.warsByRealm.get(realm.id) || []) {
    const enemy = war.attackerRealmId === realm.id ? war.defenderRealmId : war.attackerRealmId;
    if (enemy && enemy !== realm.id) warEnemies.add(enemy);
  }
  const currentEmbargoes = new Set<string>(realm.embargoedRealmIds || []);
  let embargoChanged = false;

  for (const other of w.realms || []) {
    if (other.id === realm.id) continue;
    const rel = RealmDiplomacyEngine.getRealmRelation(realm.id, other.id, w);
    const isEnemy = warEnemies.has(other.id) || (realm.enemyRealmIds || []).includes(other.id);
    if (isEnemy || rel <= -65) {
      if (!currentEmbargoes.has(other.id)) {
        currentEmbargoes.add(other.id);
        embargoChanged = true;
      }
    } else if (!isEnemy && rel > -20) {
      if (currentEmbargoes.has(other.id)) {
        currentEmbargoes.delete(other.id);
        embargoChanged = true;
      }
    }
  }

  if (embargoChanged) {
    realm.embargoedRealmIds = Array.from(currentEmbargoes);
  }
}

// ============================================================================
// MODULE 5: ESTATE PRIVILEGES & SEIZING CROWNLAND
// ============================================================================

export function stepAIEstatesManagement(realm: Realm, w: WorldState, ctx: AITickContext): void {
  if (isPlayerControlledRealm(w, realm) || realm.lockedFromAutoSim) return;
  const estatesMap = EstatesEngine.ensureEstatesInitialized(w);
  const rs = estatesMap[realm.id];
  if (!rs) return;

  const isAtWar = isRealmAtWar(realm.id, ctx);
  const monarch = getLivingMonarch(realm, ctx);
  const traits = new Set(monarch ? collectAllCharacterTraits(monarch) : []);
  const isZealous = traits.has('Zealous') || traits.has('Religious Zealot');

  // 1. Crisis Appeasement
  const kinds: Array<'Nobility' | 'Clergy' | 'Burghers'> = ['Nobility', 'Clergy', 'Burghers'];
  for (const kind of kinds) {
    const estate = rs.estates[kind];
    if (estate.loyalty < 32 && estate.grantedPrivilegeIds.length < 3 && rs.crownLand >= 5) {
      const preferredOrder: string[] =
        kind === 'Nobility'
          ? isAtWar
            ? ['nobility_levy_rights', 'nobility_primacy']
            : ['nobility_primacy', 'nobility_levy_rights']
          : kind === 'Burghers'
          ? (realm.treasury || 0) < 150
            ? ['burghers_indebted', 'burghers_free_enterprise']
            : ['burghers_free_enterprise', 'burghers_indebted']
          : isZealous || (monarch?.piety || 0) < 20
          ? ['clergy_church_sanctuary', 'clergy_religious_diplomats']
          : ['clergy_religious_diplomats', 'clergy_church_sanctuary'];

      const pick = preferredOrder.find((id) => !estate.grantedPrivilegeIds.includes(id)) ||
        ESTATE_PRIVILEGES.find((p) => p.estate === kind && !estate.grantedPrivilegeIds.includes(p.id))?.id;
      if (pick) {
        EstatesEngine.grantPrivilege(realm.id, pick, w);
      }
    }
  }

  // 2. Crownland Consolidation
  const canSeizeCooldown = rs.lastSeizeYear === undefined || w.currentYear - rs.lastSeizeYear >= 3;
  if (
    rs.crownLand < 35 &&
    !isAtWar &&
    canSeizeCooldown &&
    rs.estates.Nobility.loyalty >= 52 &&
    rs.estates.Clergy.loyalty >= 52 &&
    rs.estates.Burghers.loyalty >= 52
  ) {
    EstatesEngine.seizeCrownLand(realm.id, w);
  }

  // 3. AI Demesne Redistribution: Enfeoff excess holdings to loyal landless nobles/courtiers
  if (monarch) {
    const monarchHeld = (monarch.heldHoldingIds || []).length;
    if (monarchHeld > calculateDemesneLimit(monarch)) {
      autoEnfeoffExcessHoldings(monarch, w);
    }
  }
  const realmOverextendedLords = (ctx.idx.livingByRealm.get(realm.id) || []).filter(
    (c) =>
      c.id !== monarch?.id &&
      !c.lockedFromAutoSim &&
      (c.heldHoldingIds || []).length > calculateDemesneLimit(c)
  );
  for (const overLord of realmOverextendedLords) {
    autoEnfeoffExcessHoldings(overLord, w);
  }
}

// ============================================================================
// MODULE 6: SOVEREIGN LIFESTYLE FOCUSES & PERKS
// ============================================================================

export function stepAILifestylePerks(realm: Realm, w: WorldState, ctx: AITickContext): void {
  if (isPlayerControlledRealm(w, realm) || realm.lockedFromAutoSim) return;
  const monarch = getLivingMonarch(realm, ctx);
  if (!monarch) return;

  LifestylePerksEngine.bindMonarchDefaults(monarch);
  const traits = new Set(collectAllCharacterTraits(monarch));

  // 1. Archetype-Matched Focus Selection (on coronation / every 4 years)
  if (!monarch.lifestyleFocus || monarch.lastLifestyleFocusYear === undefined || w.currentYear - monarch.lastLifestyleFocusYear >= 4) {
    const arch = getArchetypeBehavioralProfile(monarch.aiArchetype);
    const scores: Record<NonNullable<Character['lifestyleFocus']>, number> = {
      Martial: (monarch.baseMartial || 10) + (traits.has('Brave') ? 4 : 0) + (traits.has('Aggressive') || traits.has('Aggressive Attacker') ? 5 : 0) + (traits.has('Brilliant Strategist') ? 4 : 0),
      Stewardship: (monarch.baseStewardship || 10) + (traits.has('Greedy') ? 4 : 0) + (traits.has('Diligent') ? 4 : 0) + (traits.has('Architect') || traits.has('Midas Touched') ? 4 : 0),
      Intrigue: (monarch.baseIntrigue || 10) + (traits.has('Deceitful') ? 4 : 0) + (traits.has('Paranoid') ? 4 : 0) + (traits.has('Schemer') || traits.has('Elusive Shadow') ? 4 : 0),
      Learning: (monarch.baseLearning || 10) + (traits.has('Scholar') ? 5 : 0) + (traits.has('Zealous') ? 4 : 0) + (traits.has('Genius') ? 3 : 0),
      Diplomacy: (monarch.baseDiplomacy || 10) + (traits.has('Gregarious') ? 4 : 0) + (traits.has('Just') ? 4 : 0) + (traits.has('Diplomat') || traits.has('Grey Eminence') ? 4 : 0),
    };
    scores[arch.preferredLifestyle] += 7;

    let bestFocus: NonNullable<Character['lifestyleFocus']> = 'Diplomacy';
    let bestScore = -1;
    for (const [f, sc] of Object.entries(scores) as Array<[NonNullable<Character['lifestyleFocus']>, number]>) {
      if (sc > bestScore) {
        bestScore = sc;
        bestFocus = f;
      }
    }
    monarch.lifestyleFocus = bestFocus;
    monarch.lastLifestyleFocusYear = w.currentYear;

    if (!monarch.activeAmbition) {
      const targetBranch: LifestyleBranch =
        bestFocus === 'Learning' ? 'Diplomacy' : bestFocus;
      const amb = LIFESTYLE_AMBITIONS.find((a) => a.branch === targetBranch && !(monarch.completedAmbitions || []).includes(a.id));
      if (amb) LifestylePerksEngine.setMonarchAmbition(monarch, amb.id);
    }
  }

  // 2. Automatic Perk Progression (every 4-5 years alive as ruler, capped at 6 perks)
  const owned = new Set(monarch.lifestylePerks || []);
  const yearsSinceLastPerk =
    monarch.lastPerkUnlockYear !== undefined
      ? w.currentYear - monarch.lastPerkUnlockYear
      : monarch.investitureYear !== undefined
      ? w.currentYear - monarch.investitureYear
      : 4;

  if (owned.size < 6 && yearsSinceLastPerk >= 4) {
    const focus = monarch.lifestyleFocus || 'Diplomacy';
    const primaryBranch: LifestyleBranch = focus === 'Learning' ? 'Diplomacy' : focus;
    const branchOrder: LifestyleBranch[] = [
      primaryBranch,
      'Stewardship',
      'Diplomacy',
      'Martial',
      'Intrigue',
    ];

    let candidatePerk: (typeof LIFESTYLE_PERKS)[number] | undefined;
    for (const branch of branchOrder) {
      candidatePerk = LIFESTYLE_PERKS.find(
        (p) =>
          p.branch === branch &&
          !owned.has(p.id) &&
          (!p.requiresId || owned.has(p.requiresId))
      );
      if (candidatePerk) break;
    }

    if (candidatePerk && (monarch.lifestyleXp || 0) >= candidatePerk.xpCost) {
      const res = LifestylePerksEngine.unlockPerkForMonarch(monarch, candidatePerk.id, w);
      if (res.success) {
        monarch.lastPerkUnlockYear = w.currentYear;
      }
    }
  }

  if (!w.activePerksByRealm) w.activePerksByRealm = {};
  w.activePerksByRealm[realm.id] = [...(monarch.lifestylePerks || [])];
}

// ============================================================================
// MODULE 7: DYNAMIC COUNCILOR TASKS & AUTONOMOUS BILLS
// ============================================================================

export function stepAICouncilTasks(realm: Realm, w: WorldState, ctx: AITickContext): void {
  if (isPlayerControlledRealm(w, realm) || realm.lockedFromAutoSim) return;
  if (!realm.councilTasks) realm.councilTasks = {};

  const isAtWar = isRealmAtWar(realm.id, ctx);
  const burgs = ctx.idx.burgsByRealm.get(realm.id) || [];
  const factions = ctx.factionsByRealm.get(realm.id) || [];
  const realmChars = ctx.idx.livingByRealm.get(realm.id) || [];
  const monarch = getLivingMonarch(realm, ctx);

  let maxUnrest = 0;
  for (const b of burgs) {
    if ((b.unrest || 0) > maxUnrest) maxUnrest = b.unrest || 0;
  }

  const hasBorderThreat = (ctx.borderRivalsByRealm.get(realm.id)?.size || 0) > 0;
  const hasLoans = (ctx.loansByRealm.get(realm.id)?.length || 0) > 0 || (realm.budget?.domesticDebtOwed || 0) > 0;
  const hasFactionTension = factions.some((f) => f.ultimatumIssued || f.members.length >= 2);

  let plotTargetsCourt = false;
  for (const c of realmChars) {
    if (c.activeScheme) {
      const t = ctx.idx.charById.get(c.activeScheme.targetId);
      if (t?.realmId === realm.id) {
        plotTargetsCourt = true;
        break;
      }
    }
  }

  let maxAE = 0;
  for (const other of w.realms || []) {
    if (other.id === realm.id) continue;
    const ae = AggressiveExpansionEngine.getAEBetween(other.id, realm.id, w);
    if (ae > maxAE) maxAE = ae;
  }

  let hasDisgruntledDuke = false;
  let hasNobleYouth = false;
  for (const c of realmChars) {
    if (monarch && c.id !== monarch.id && c.liegeId === monarch.id && (c.titleTier === 'Duke' || c.role === 'Vassal Duke')) {
      if ((c.opinions?.[monarch.id] ?? 0) < 10) hasDisgruntledDuke = true;
    }
    if (c.age >= 6 && c.age <= 20 && c.titleTier !== 'Commoner') {
      hasNobleYouth = true;
    }
  }

  const arch = getArchetypeBehavioralProfile(monarch?.aiArchetype);

  realm.councilTasks.Marshal =
    maxUnrest >= 45
      ? 'suppress_unrest'
      : isAtWar || hasBorderThreat || arch.warDesireMult >= 1.25
      ? 'train_levies'
      : 'patrol_roads';

  realm.councilTasks.Steward =
    (realm.treasury || 0) < 160 || hasLoans || arch.preferredTaxMaxIdx >= 3
      ? 'collect_taxes'
      : arch.crownReinvestRate >= 1.1
      ? 'promote_development'
      : 'promote_development';

  realm.councilTasks.Spymaster =
    hasFactionTension || plotTargetsCourt || arch.schemeDesireMult < 0.7
      ? 'disrupt_schemes'
      : 'gather_secrets';

  realm.councilTasks.Chancellor =
    maxAE >= 35 ? 'foreign_affairs' : hasDisgruntledDuke ? 'domestic_harmony' : 'crown_prestige';

  realm.councilTasks['Court Chaplain'] =
    hasNobleYouth ? 'tutor_youths' : 'spiritual_guidance';
}

export function stepAICouncilBills(realm: Realm, w: WorldState, ctx: AITickContext): void {
  if (isPlayerControlledRealm(w, realm) || realm.lockedFromAutoSim) return;
  // Global realmLaws/pendingBills belong to the primary central realm (w.realms[0])
  if (w.realms?.[0]?.id !== realm.id) return;

  ensureGovernanceInitialized(w);
  const monarch = getLivingMonarch(realm, ctx);
  if (!monarch) return;

  const estatesMap = EstatesEngine.ensureEstatesInitialized(w);
  const crownLand = estatesMap[realm.id]?.crownLand ?? 40;
  const isAtWar = isRealmAtWar(realm.id, ctx);
  const minReserve = getMinReserve(isAtWar);
  const traits = new Set(collectAllCharacterTraits(monarch));

  // 1. Propose new bill every 6-10 years if docket is empty
  if ((w.pendingBills || []).length === 0) {
    const yearsSinceBill = realm.lastBillProposalYear !== undefined ? w.currentYear - realm.lastBillProposalYear : 10;
    if (yearsSinceBill < 6) return;

    const ps = w.politicalSystem!;
    const laws = w.realmLaws!;
    const arch = getArchetypeBehavioralProfile(monarch.aiArchetype);

    let proposal:
      | {
          title: string;
          summary: string;
          category: 'crown_law' | 'political_reform';
          targetDomain: 'realmLaws' | 'politicalSystem';
          targetKey: string;
          proposedValue: string;
          proposerId: string;
        }
      | undefined;

    if (crownLand < 30 || (arch.reformBias === 'appease' && crownLand < 42)) {
      const leadingDuke = (ctx.idx.livingByRealm.get(realm.id) || [])
        .filter((c) => c.id !== monarch.id && (c.titleTier === 'Duke' || c.role === 'Vassal Duke'))
        .sort((a, b) => (b.prestige || 0) - (a.prestige || 0))[0];
      if (leadingDuke) {
        if (ps.decentralization !== 'Devolved Local Autonomy') {
          proposal = {
            title: 'Charter of Provincial Liberties',
            summary: 'Devolution of municipal & ducal administration proposed by leading magnates.',
            category: 'political_reform',
            targetDomain: 'politicalSystem',
            targetKey: 'decentralization',
            proposedValue: 'Devolved Local Autonomy',
            proposerId: leadingDuke.id,
          };
        } else if (laws.authority === 'Absolute' || laws.authority === 'High') {
          proposal = {
            title: 'Statute of Council Concessions',
            summary: 'Magnates demand constitutional checks on high royal authority.',
            category: 'crown_law',
            targetDomain: 'realmLaws',
            targetKey: 'authority',
            proposedValue: 'Limited',
            proposerId: leadingDuke.id,
          };
        }
      }
    } else if (traits.has('Zealous') || arch.reformBias === 'zealotry') {
      if (ps.civicEducation !== 'Universal Civic & Media Literacy') {
        proposal = {
          title: 'Cathedral & Parish Schools Act',
          summary: 'Establishes ecclesiastical and civic academies across the realm.',
          category: 'political_reform',
          targetDomain: 'politicalSystem',
          targetKey: 'civicEducation',
          proposedValue: 'Universal Civic & Media Literacy',
          proposerId: monarch.id,
        };
      }
    } else if (arch.reformBias === 'autocracy' || arch.reformBias === 'centralization' || arch.reformBias === 'oligarchy') {
      if (laws.authority !== 'High' && laws.authority !== 'Absolute') {
        proposal = {
          title: 'Edict of Royal Prerogative',
          summary: 'Strengthens sovereign executive authority over baronial assemblies and regional levies.',
          category: 'crown_law',
          targetDomain: 'realmLaws',
          targetKey: 'authority',
          proposedValue: 'High',
          proposerId: monarch.id,
        };
      }
    } else if (
      arch.reformBias === 'anti_corruption' ||
      arch.reformBias === 'education_merit' ||
      traits.has('Ambitious') ||
      traits.has('Diligent') ||
      (monarch.baseStewardship || 10) >= 13
    ) {
      const bureaucratTargets: Array<{ key: keyof PoliticalSystemState; val: string; title: string; summary: string }> = [
        {
          key: 'financialDisclosure',
          val: 'Real-Time Public Disclosure',
          title: 'Royal Exchequer Audit Bill',
          summary: 'Mandates transparent crown & provincial ledger disclosure to curb embezzlement.',
        },
        {
          key: 'civilService',
          val: 'Merit-Based Civil Service',
          title: 'Meritocratic Chancery Reform',
          summary: 'Replaces patronage offices with examined clerks and royal mint auditors.',
        },
        {
          key: 'eGovernance',
          val: 'Open Data & E-Services',
          title: 'Standardized Tax & Mint Rolls',
          summary: 'Modernizes royal procurement, minting assay, and customs rolls.',
        },
        {
          key: 'judiciary',
          val: 'Independent Judiciary & Oversight',
          title: 'Assize & Royal Courts Charter',
          summary: 'Empowers circuit judges and treasury auditors to police graft.',
        },
      ];
      const next = bureaucratTargets.find((t) => ps[t.key] !== t.val);
      if (next) {
        proposal = {
          title: next.title,
          summary: next.summary,
          category: 'political_reform',
          targetDomain: 'politicalSystem',
          targetKey: next.key,
          proposedValue: next.val,
          proposerId: monarch.id,
        };
      }
    } else if (arch.reformBias === 'participatory') {
      const nextReform = POLITICAL_REFORM_CATALOG.find((r) => {
        const progOpt = r.options.find((o) => o.isProgressive);
        return progOpt && (ps[r.key] as string) !== progOpt.value;
      });
      const opt = nextReform?.options.find((o) => o.isProgressive);
      if (nextReform && opt) {
        proposal = {
          title: `${nextReform.label} Reform`,
          summary: opt.effect,
          category: 'political_reform',
          targetDomain: 'politicalSystem',
          targetKey: nextReform.key,
          proposedValue: opt.value,
          proposerId: monarch.id,
        };
      }
    }

    if (proposal) {
      proposeCouncilBill(w, proposal);
      realm.lastBillProposalYear = w.currentYear;
    }
  }

  // 2. Advance open pending bill with up to 1 County Pilot + <= 80g persuasion if within 15% of passing
  const bill = w.pendingBills?.[0];
  if (!bill) return;

  const gap = bill.requiredConsensusPct - bill.ayePct;
  if (gap <= 0) {
    attemptRatifyBill(w, bill.id);
    return;
  }

  if (gap <= 0.18) {
    if (!bill.localPilotCountyId && bill.targetDomain === 'politicalSystem' && (realm.treasury || 0) - 25 >= minReserve) {
      const realmCounties = ctx.countiesByRealm.get(realm.id) || w.counties || [];
      const bestCounty = [...realmCounties].sort((a, b) => (b.development || 0) - (a.development || 0))[0];
      if (bestCounty) {
        launchLocalReformPilot(w, bill.targetKey as keyof PoliticalSystemState, bill.proposedValue, bestCounty.id);
      }
    }

    let persuasionGoldBudget = Math.min(80, Math.max(0, (realm.treasury || 0) - minReserve));
    for (const vote of bill.votes) {
      if (bill.ayePct >= bill.requiredConsensusPct) break;
      if (vote.vote === 'Aye') continue;
      if (vote.canFlipWithFavor) {
        persuadeCouncilorOnBill(w, bill.id, vote.voterId, 'favor');
      } else if (vote.canFlipWithDiplomacy && persuasionGoldBudget >= 15) {
        const beforeGold = realm.treasury || 0;
        const res = persuadeCouncilorOnBill(w, bill.id, vote.voterId, 'diplomacy');
        if (res.success) {
          persuasionGoldBudget = Math.max(0, persuasionGoldBudget - Math.max(0, beforeGold - (realm.treasury || 0)));
        }
      }
    }

    if (bill.ayePct >= bill.requiredConsensusPct) {
      attemptRatifyBill(w, bill.id);
      return;
    }
  }

  // Drop stalled bills after 5 years so new ones can cycle
  if (w.currentYear - (bill.proposedYear || w.currentYear) >= 5) {
    dismissBill(w, bill.id);
  }
}

// ============================================================================
// MODULE 8: HOOKS, FOSTERAGE, CADET BRANCHES & FRONTIER CHARTERS
// ============================================================================

export function stepAIDynasticStatecraft(realm: Realm, w: WorldState, ctx: AITickContext): void {
  if (isPlayerControlledRealm(w, realm) || realm.lockedFromAutoSim) return;
  const monarch = getLivingMonarch(realm, ctx);
  const realmChars = ctx.idx.livingByRealm.get(realm.id) || [];
  const isAtWar = isRealmAtWar(realm.id, ctx);
  const minReserve = getMinReserve(isAtWar);

  // 1. Cashing In hooksHeld against Monarch / Liege
  for (const ch of realmChars) {
    if (!ch.hooksHeld || ch.hooksHeld.length === 0) continue;
    for (let hi = ch.hooksHeld.length - 1; hi >= 0; hi--) {
      const hook = ch.hooksHeld[hi];
      if (hook.type !== 'Strong') continue;
      const target = ctx.idx.charById.get(hook.targetId);
      if (!target || !target.isAlive) continue;
      const isLiegeOrMonarch = target.id === ch.liegeId || target.id === monarch?.id;
      if (!isLiegeOrMonarch) continue;

      let cashed = false;
      // (a) Demand release from prison
      if (ch.isImprisoned) {
        ch.isImprisoned = false;
        ch.v17Traits = (ch.v17Traits || []).filter((t) => t !== 'Imprisoned');
        cashed = true;
      } else if (
        target.id === monarch?.id &&
        !['Monarch', 'Crown Heir', 'Chancellor', 'Marshal', 'Steward', 'Spymaster', 'Court Chaplain'].includes(ch.role) &&
        ch.age >= 21
      ) {
        // (b) Claim vacant council seat (or unseat weaker councilor via Strong Hook)
        const offices: Array<'Chancellor' | 'Marshal' | 'Steward' | 'Spymaster' | 'Court Chaplain'> = [
          'Chancellor',
          'Marshal',
          'Steward',
          'Spymaster',
          'Court Chaplain',
        ];
        const vacant = offices.find((off) => !realmChars.some((rc) => rc.role === off));
        const bestRole =
          vacant ||
          ((ch.baseMartial || 8) >= (ch.baseStewardship || 8)
            ? 'Marshal'
            : (ch.baseStewardship || 8) >= (ch.baseDiplomacy || 8)
            ? 'Steward'
            : 'Chancellor');
        const res = PlayerActionEngine.appointCouncilSeat(monarch, ch, bestRole, w);
        cashed = res.success;
      } else if (!ch.spouseId && ch.age >= 18 && !ch.isMonk) {
        // (c) Force advantageous dynastic betrothal/marriage with target's eligible house member
        const partner = realmChars.find(
          (cand) =>
            cand.id !== ch.id &&
            !cand.spouseId &&
            cand.age >= 18 &&
            cand.age <= 42 &&
            cand.gender !== ch.gender &&
            (cand.id === target.id || cand.knownFatherId === target.id || cand.motherId === target.id || cand.houseName === target.houseName)
        );
        if (partner) {
          const res = PlayerActionEngine.arrangeMarriage(ch, partner, w);
          cashed = res.success;
        }
      }

      if (cashed) {
        ch.hooksHeld.splice(hi, 1);
        target.hooksOnMe = (target.hooksOnMe || []).filter((h) => h.targetId !== ch.id);
        break;
      }
    }
  }

  // 2. Alliance Fosterage (Kings/Dukes place children aged 6-12 as wards under loyal/high-skill vassal Dukes/Councilors)
  const wardCounts = new Map<string, number>();
  const potentialGuardians: Character[] = [];
  const childrenNeedingFosterage: Character[] = [];

  for (const ch of realmChars) {
    if (ch.guardianId) {
      wardCounts.set(ch.guardianId, (wardCounts.get(ch.guardianId) || 0) + 1);
    }
    if (
      ch.age >= 21 &&
      !ch.isImprisoned &&
      ch.id !== monarch?.id &&
      (ch.titleTier === 'Duke' || ch.role === 'Vassal Duke' || ['Chancellor', 'Marshal', 'Steward', 'Court Chaplain'].includes(ch.role))
    ) {
      potentialGuardians.push(ch);
    }
    if (
      ch.age >= 6 &&
      ch.age <= 12 &&
      !ch.guardianId &&
      !ch.isImprisoned &&
      ch.titleTier !== 'Commoner' &&
      (ch.knownFatherId === monarch?.id || ch.motherId === monarch?.id || ch.role === 'Child' || ch.role === 'Crown Heir' || ch.role === 'Heir')
    ) {
      childrenNeedingFosterage.push(ch);
    }
  }

  if (childrenNeedingFosterage.length > 0 && potentialGuardians.length > 0) {
    potentialGuardians.sort((a, b) => {
      const aSkill = (a.baseMartial || 8) + (a.baseStewardship || 8) + (a.baseDiplomacy || 8) + (a.baseLearning || 8) + (a.opinions?.[monarch?.id || ''] ?? 0) * 0.4;
      const bSkill = (b.baseMartial || 8) + (b.baseStewardship || 8) + (b.baseDiplomacy || 8) + (b.baseLearning || 8) + (b.opinions?.[monarch?.id || ''] ?? 0) * 0.4;
      return bSkill - aSkill;
    });

    let fostered = 0;
    for (const child of childrenNeedingFosterage) {
      if (fostered >= 2) break;
      const guardian = potentialGuardians.find((g) => g.id !== child.knownFatherId && (wardCounts.get(g.id) || 0) < 2);
      if (guardian) {
        const res = assignFosterage(child, guardian, w);
        if (res.success) {
          wardCounts.set(guardian.id, (wardCounts.get(guardian.id) || 0) + 1);
          fostered++;
        }
      }
    }
  }

  // 3. Cadet Branches (landed junior relatives aged >= 24, prestige >= 180, >= 2 living children, 15% annual -> ~8% semi-annual)
  for (const ch of realmChars) {
    if (
      ch.isCadetFounder ||
      ch.id === monarch?.id ||
      ch.id === monarch?.heirId ||
      ch.role === 'Monarch' ||
      ch.role === 'Crown Heir' ||
      ch.role === 'Heir' ||
      ch.age < 24 ||
      (ch.prestige || 0) < 180 ||
      !['Baron', 'Count', 'Duke'].includes(ch.titleTier || '') ||
      !canFoundCadetBranch(ch)
    ) {
      continue;
    }

    const livingKids = (ch.children || []).filter((cid) => ctx.idx.charById.get(cid)?.isAlive).length;
    if (livingKids < 2) continue;
    if (Math.random() > 0.08) continue;

    const holdings = ctx.holdingsByOwner.get(ch.id) || [];
    if (holdings.length > 0) {
      DynasticFeudEngine.createCadetBranch(ch, holdings[0], w);
      break;
    }
  }

  // 4. Frontier Settlement Charters
  const yearsSinceCharter =
    realm.lastFrontierCharterYear !== undefined ? w.currentYear - realm.lastFrontierCharterYear : 12;
  if (!isAtWar && monarch && (realm.treasury || 0) > 480 && (realm.treasury || 0) - 150 >= minReserve && yearsSinceCharter >= 10) {
    const counties = ctx.countiesByRealm.get(realm.id) || [];
    const occupiedCells = new Set<number>();
    for (const b of w.burgs || []) {
      if (b.cellIndex !== undefined) occupiedCells.add(b.cellIndex);
    }

    const burgsByCountyCount = new Map<string, number>();
    for (const b of ctx.idx.burgsByRealm.get(realm.id) || []) {
      burgsByCountyCount.set(b.countyId, (burgsByCountyCount.get(b.countyId) || 0) + 1);
    }

    const targetCounty = counties.find((ct) => (burgsByCountyCount.get(ct.id) || 0) < 3);
    if (targetCounty) {
      const candidateCellIdx = (targetCounty.cellIndices || []).find((ci) => {
        const cell = w.cells?.[ci];
        return Boolean(cell && !occupiedCells.has(ci) && !cell.isOcean && !cell.isLake && cell.elevation >= 0.2);
      });
      if (candidateCellIdx !== undefined) {
        const cell = w.cells[candidateCellIdx];
        const stType: SettlementType = cell.isCoast
          ? 'Trade Port'
          : cell.elevation > 0.6
          ? 'Border Fortress'
          : 'Market Town';
        const charterSeed = `${w.settings?.seed || 'atlas'}_charter_${realm.id}_${w.currentYear}_${w.month || 1}_${candidateCellIdx}`;
        const nameReg = new WorldNameRegistry(new PRNG(charterSeed));
        nameReg.seedExistingNames(w);
        const biomeKind = cell.isCoast ? 'coastal' : cell.elevation > 0.6 ? 'mountain' : 'inland';
        const newName = nameReg.nextBurgName(realm.culture || 'Valorian', biomeKind);
        const res = issueSettlementCharter({
          founderId: monarch.id,
          realmId: realm.id,
          cellIndex: candidateCellIdx,
          name: newName,
          settlementType: stType,
          delegateToVassal: true,
          world: w,
        });
        if (res.success) {
          realm.lastFrontierCharterYear = w.currentYear;
        }
      }
    }
  }
}

// ============================================================================
// MAIN ORCHESTRATOR (STAGGERED QUARTERLY / SEMI-ANNUAL SCHEDULING)
// ============================================================================

export function stepAIAutonomy(
  w: WorldState,
  options?: { idx?: WorldTickIndex; monthsDelta?: number }
): void {
  if (!w.realms || w.realms.length === 0) return;
  const m = Math.max(1, w.month || 1);
  const monthsDelta = Math.max(1, options?.monthsDelta || 1);
  const ctx = buildAITickContext(w, options?.idx);

  for (let realmIdx = 0; realmIdx < w.realms.length; realmIdx++) {
    const realm = w.realms[realmIdx];
    const isPlayer = isPlayerControlledRealm(w, realm);

    // 1. Every Month (At War Only + Peace Mercenary Cleanup)
    if (!isPlayer && !realm.lockedFromAutoSim) {
      stepAIWarfareMonthly(realm, w, ctx);
    }

    // 2. Quarterly Slice (m % 3 === realmIdx % 3, or full sweep on multi-month fast-forward)
    if (monthsDelta >= 3 || m % 3 === realmIdx % 3) {
      if (!isPlayer && !realm.lockedFromAutoSim) {
        stepAIBudgetAndDebt(realm, w, ctx);
        stepAITradeAndEmbargoes(realm, w, ctx);
        stepAIEstatesManagement(realm, w, ctx);
        stepAICouncilTasks(realm, w, ctx);
      }
      // Runs Crown rebuilds/upgrades for AI realms AND personal-treasury upgrades for AI vassals
      stepAISettlementDevelopment(realm, w, ctx);
    }

    // 3. Semi-Annual Slice (m % 6 === realmIdx % 6, or full sweep on >= 6mo fast-forward)
    if (monthsDelta >= 6 || m % 6 === realmIdx % 6) {
      if (!isPlayer && !realm.lockedFromAutoSim) {
        stepAILifestylePerks(realm, w, ctx);
        stepAICouncilBills(realm, w, ctx);
        stepAIDynasticStatecraft(realm, w, ctx);
      }
    }
  }
}

export { calculateCharacterFeudalStanding, generateUniqueId };
