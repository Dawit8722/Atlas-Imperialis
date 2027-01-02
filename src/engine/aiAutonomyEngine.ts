import { getDepthFlag, nextDeterministicId, worldRand } from './proceduralDepthCore';
import { appendToLedger, syncLedgerFromHistory } from './canonicalLedgerEngine';
import { checkVerbInvariants } from './control/invariantRegistry';
import {
  commissionShipsAtPort,
  countTotalShips,
  getBurgShipyardLevel,
  isCoastalPortBurg,
} from './navalEngine';
import {
  registerEventRipples,
  stepPendingRipplesMonthly,
  stepSettlementLaborAndNeeds,
} from './consequenceDensityEngine';
import { stepActorPsychoEnvironment } from './psychoEnvironmentEngine';
import { enumerateActorAffordances } from './affordanceGenerator';
import { assignBlameForEvent } from './causalGraphEngine';
import { applyCivilianRebellionMeasure } from './battleStrategy';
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
import { getMonarchBuildPriority, getMonarchPersonality } from './monarchPersonality';
import { canFoundCadetBranch } from '../utils/heraldryBridge';
import { PRNG } from '../utils/proceduralNoise';
import {
  computeBankLiquidityRatio,
  contributePersonalGoldToCrown,
  ensureRealmBudget,
  recoinCurrency,
  recordRealmBudgetExtra,
  repayDomesticRealmLoan,
  takeBankLoan,
} from './economyEngine';
import {
  calculateRebuildCost,
  computeSettlementEconomicProfile,
  constructOrUpgradeBespokeSlot,
  ensureBurgBuildingSlots,
  executeBurgRebuild,
  getSettlementBlueprint,
  repairDilapidatedSlot,
} from './settlementDevelopmentEngine';
import {
  ensureMercenaryCompaniesInitialized,
  hireMercenaryCompany,
  isBlockingFortifiedSettlement,
  recruitNonLevyTroops,
} from './warfareEngine';
import {
  autoEnfeoffExcessHoldings,
  calculateDemesneLimit,
  computeFiscalMenAtArmsCap,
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
import {
  MASTERY_CATALOG,
  ensureCharacterLifestyle,
  unlockMasteryForCharacter,
} from './lifestyleEngine';
import {
  assignFosterage,
  ensureAICouncilAppointments,
  getRealmCouncilConfiguration,
  isCouncilOffice,
  stepQuarterlyCouncilAgency,
} from './childhoodAndCouncilEngine';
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
  ClaimAndWarEngine,
  DynasticFeudEngine,
  PlayerActionEngine,
  RealmDiplomacyEngine,
  generateUniqueId,
} from './v17GrandStrategyEngine';
import { getArchetypeBehavioralProfile, getPrestigeRank } from './characterStandingEngine';
import {
  computeDecayedGrudgeScore,
  getOrCreateRealmMemory,
  synthesizeFactionProgram,
} from './institutionalMemoryEngine';
import { WorldNameRegistry } from './namingEngine';
import { CultureEngine } from './culture/cultureEngine';
import { ReligionEngine } from './religion/religionEngine';
import { getBeliefSystem } from './religion/beliefSystemEngine';
import { evaluatePersonalDecisionAlignment } from './religion/religionDynamicsEngine';
import {
  evaluateDispositionBias,
  recordBehaviorChannel,
  selectRegulationStrategy,
} from './dispositionEngine';
import { buildAiUtilityContext, type UtilityContext } from './ai/goalCatalog';
import { getConsentScore } from './ai/theoryOfMindEngine';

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
  /** WA1: Shared unified UtilityContext per realm consumed across all ~12 reactive scorers. */
  utilityByRealm: Map<string, UtilityContext>;
}

export function isPlayerControlledRealm(world: WorldState, realm: Realm): boolean {
  return world.appMode === 'game' && world.playerRealmId === realm.id;
}

export function getMinReserve(isAtWar: boolean): number {
  return isAtWar ? 150 : 90;
}

export function getScaledMinReserve(realm: Realm, isAtWar: boolean): number {
  const rep = realm.budget?.lastReport;
  if (!rep) return getMinReserve(isAtWar);
  const monthlyBurn =
    (rep.civilListStipend || 0) +
    (rep.armyMaintenance || 0) +
    (rep.castleAndGarrisonUpkeep || 0) +
    (rep.armsAndSuppliesUpkeep || 0) +
    (rep.administrationAndJustice || 0) +
    (rep.diplomacyAndPatronage || 0) +
    (rep.religiousPatronage || 0) +
    (rep.loanInterest || 0) +
    (rep.tributePaid || 0);
  if (monthlyBurn <= 1) return getMinReserve(isAtWar);
  return Math.max(getMinReserve(isAtWar) * 0.5, Math.round(monthlyBurn * (isAtWar ? 5.0 : 3.0)));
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

  const utilityByRealm = new Map<string, UtilityContext>();
  for (const r of w.realms || []) {
    const realmBurgs = idx.burgsByRealm.get(r.id) || [];
    const monarch = r.rulerId ? idx.charById.get(r.rulerId) : undefined;
    const isAtWar = (warsByRealm.get(r.id)?.length || 0) > 0;
    utilityByRealm.set(
      r.id,
      buildAiUtilityContext(w, r, {
        realmBurgs,
        monarch: monarch && monarch.isAlive !== false ? monarch : undefined,
        isAtWar,
      })
    );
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
    utilityByRealm,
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
  const uCtx = ctx.utilityByRealm?.get(realm.id);
  const minReserve = Math.round(getScaledMinReserve(realm, isAtWar) * (uCtx?.needsCash ? 1.15 : 1.0));
  const burgs = ctx.idx.burgsByRealm.get(realm.id) || [];
  const factions = ctx.factionsByRealm.get(realm.id) || [];

  let hasFamine = Boolean(uCtx?.hasFamine);
  let maxUnrest = uCtx?.maxUnrest ?? 0;
  for (const b of burgs) {
    if (b.foodSecurity === 'FAMINE' || b.isStarving) hasFamine = true;
    if ((b.unrest || 0) > maxUnrest) maxUnrest = b.unrest || 0;
  }

  let hasActiveFactionThreat = false;
  let threatScore = isAtWar ? 1.0 : uCtx?.needsDefense ? 0.72 : 0.0;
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

  // 1. Army Maintenance Mothballing & Deficit Troop Retrenchment
  budget.armyMaintenanceRate = isAtWar || hasActiveFactionThreat || threatScore > 0.7 ? 1.0 : 0.55;
  const netBalance = budget.lastReport?.netBalance || 0;
  const fiscalWeight = uCtx?.roiWeights.fiscal ?? 1.0;
  const sustainableMaAFloor = Math.max(200, burgs.length * 95);
  const fiscalCap = monarch ? Math.round(computeFiscalMenAtArmsCap(realm, monarch, w) * (uCtx?.needsDefense ? 1.1 : fiscalWeight > 1.25 ? 0.92 : 1.0)) : sustainableMaAFloor;
  const targetCeiling = Math.max(sustainableMaAFloor, fiscalCap);

  if (monarch && (monarch.menAtArms || 0) > targetCeiling) {
    const inHeavyDeficit = netBalance < -50;
    const inPeaceDeficit = !isAtWar && !hasActiveFactionThreat && threatScore <= 0.7 && netBalance < -5 && ((realm.treasury || 0) < 160 || (monarch.menAtArms || 0) > fiscalCap);
    const grosslyBloated = (monarch.menAtArms || 0) > Math.round(fiscalCap * 1.45) && netBalance < 10;

    if (inHeavyDeficit || inPeaceDeficit || grosslyBloated) {
      const cutFraction = inHeavyDeficit ? 0.35 : grosslyBloated ? 0.25 : 0.15;
      const trimAmt = Math.max(25, Math.round(((monarch.menAtArms || 0) - targetCeiling) * cutFraction));
      monarch.menAtArms = Math.max(targetCeiling, (monarch.menAtArms || 0) - trimAmt);
    }
  }

  // Also trim bloated AI non-garrison field armies & merc banners when running severe monthly deficits
  if (netBalance < -50 && !isPlayerControlledRealm(w, realm) && !realm.lockedFromAutoSim) {
    const realmArmies = ctx.armiesByRealm.get(realm.id) || [];
    for (const army of realmArmies) {
      if (army.isGarrison) continue;
      if (army.regiments && army.regiments.length > 0 && army.strength > Math.max(600, fiscalCap * 1.3)) {
        const scale = Math.max(0.55, Math.min(0.85, (fiscalCap * 1.15) / Math.max(1, army.strength)));
        let newTotal = 0;
        for (const reg of army.regiments) {
          if (typeof reg.id === 'string' && reg.id.startsWith('merc') && !isAtWar) {
            reg.count = 0;
          } else {
            reg.count = Math.max(10, Math.round(reg.count * scale));
            newTotal += reg.count;
          }
        }
        army.regiments = army.regiments.filter((r) => r.count > 0);
        army.strength = newTotal;
      }
    }
  }

  // 2. Adaptive TaxPolicy (modulated by sovereign archetype & personality traits)
  const traits = new Set(monarch ? collectAllCharacterTraits(monarch) : []);
  const arch = getArchetypeBehavioralProfile(monarch?.aiArchetype);
  const isGreedy = traits.has('Greedy') || traits.has('Avaricious');
  const isCompassionateOrJust = traits.has('Just') || traits.has('Compassionate');
  const unrestDropThreshold = isGreedy ? Math.max(72, arch.taxUnrestTolerance) : arch.taxUnrestTolerance;
  const currentTierIdx = Math.max(0, TAX_TIERS.indexOf(budget.taxPolicy || 'Normal'));

  const fiscalBiasD1 = monarch
    ? evaluateDispositionBias(monarch, 'fiscal_risk', w, arch.preferredTaxMaxIdx)
    : 0;
  if (hasFamine || maxUnrest >= unrestDropThreshold) {
    if (
      currentTierIdx > 0 &&
      checkVerbInvariants('adjust_tax_policy', w, { realmId: realm.id, actorId: monarch?.id }).ok
    ) {
      const prevTax = budget.taxPolicy || 'Normal';
      budget.taxPolicy = TAX_TIERS[currentTierIdx - 1];
      if (monarch) recordBehaviorChannel(monarch, 'conciliatory', false, w);
      appendToLedger(w, {
        id: nextDeterministicId(w, 'hist_ai_tax'),
        category: 'Diplomacy',
        title: `${realm.name} Grants Tax Relief`,
        description: `Under ${hasFamine ? 'famine distress' : `rising unrest (${Math.round(maxUnrest)})`}, ${realm.name} lowered taxes from ${prevTax} to ${budget.taxPolicy}.`,
        primaryActorId: monarch?.id,
        realmId: realm.id,
        rootCauseTag: hasFamine ? 'scarcity' : 'extraction',
        sourceSystem: 'ai_autonomy',
        tags: ['ai_decision', 'tax'],
      });
    }
  } else {
    const allSecure = burgs.every((b) => !b.foodSecurity || b.foodSecurity === 'SECURE');
    if (allSecure && maxUnrest < 25 && (realm.treasury || 0) < 160) {
      const d1TierShift = fiscalBiasD1 >= 0.18 ? 1 : fiscalBiasD1 <= -0.18 ? -1 : 0;
      const baseMaxIdx = isCompassionateOrJust ? Math.min(1, arch.preferredTaxMaxIdx) : arch.preferredTaxMaxIdx;
      const maxTierIdx = Math.max(0, Math.min(TAX_TIERS.length - 1, baseMaxIdx + d1TierShift));
      if (
        currentTierIdx < maxTierIdx &&
        checkVerbInvariants('adjust_tax_policy', w, { realmId: realm.id, actorId: monarch?.id }).ok
      ) {
        const prevTax = budget.taxPolicy || 'Normal';
        budget.taxPolicy = TAX_TIERS[currentTierIdx + 1];
        if (monarch) recordBehaviorChannel(monarch, 'extractive', false, w);
        appendToLedger(w, {
          id: nextDeterministicId(w, 'hist_ai_tax'),
          category: 'Diplomacy',
          title: `${realm.name} Raises Royal Taxes`,
          description: `To shore up a lean treasury (${Math.round(realm.treasury || 0)}g), ${realm.name} raised taxes from ${prevTax} to ${budget.taxPolicy}.`,
          primaryActorId: monarch?.id,
          realmId: realm.id,
          rootCauseTag: 'extraction',
          sourceSystem: 'ai_autonomy',
          tags: ['ai_decision', 'tax'],
        });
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
        const nextTreasury = Math.round((treasury - payoff) * 10) / 10;
        const actualPaid = Math.round((treasury - nextTreasury) * 10) / 10;
        realm.treasury = nextTreasury;
        if (actualPaid > 0) {
          recordRealmBudgetExtra(realm, w, 'debtRepaid', actualPaid);
        }
        entry.bank.treasury = Math.round(((entry.bank.treasury || 0) + payoff) * 10) / 10;
        entry.bank.liquidityRatio = computeBankLiquidityRatio(entry.bank);
        entry.bank.isSolvent = entry.bank.liquidityRatio >= 0.25;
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

  // 3B. Autonomous Recoinage when coin is debased below 96% fineness and Crown holds healthy reserves
  const currentPurity = w.economy?.realmCoinPurity?.[realm.id] ?? 1.0;
  if (!isAtWar && currentPurity < 0.96 && (realm.treasury || 0) > minReserve + 180) {
    recoinCurrency(w, realm.id, 0.08);
  }

  // 3C. Imperial Overextension, Standing Garrisons & Late-Game Money Sinks
  // Prevents massive empires from turning treasury into an unconstrained high score.
  if ((realm.treasury || 0) > 4500 || burgs.length >= 10) {
    const excessCash = Math.max(0, (realm.treasury || 0) - 4500);
    const empireSizeTax = Math.max(0, burgs.length - 8) * 18;
    const sink = Math.round(Math.min((realm.treasury || 0) * 0.045, excessCash * 0.025 + empireSizeTax) * 10) / 10;
    if (sink >= 12) {
      realm.treasury = Math.max(0, Math.round(((realm.treasury || 0) - sink) * 10) / 10);
      recordRealmBudgetExtra(realm, w, 'administrationAndJustice', sink);
    }
  }

  // 3D. Active Sovereign Credit Market (fixes dormant 100%-liquidity banks with 0 active loans)
  const isBankrupt = (budget.bankruptcyUntilYear || 0) >= (w.currentYear || 1042);
  if (
    monarch &&
    !isBankrupt &&
    loans.length === 0 &&
    ((isAtWar && (realm.treasury || 0) < minReserve * 1.6) || (realm.treasury || 0) < minReserve * 0.85)
  ) {
    const candidateBank = (w.economy?.bankInstitutions || [])
      .filter(
        (bk) =>
          bk.isSolvent &&
          (!bk.creditFreezeUntilYear || bk.creditFreezeUntilYear < (w.currentYear || 1042)) &&
          !bk.hostileRealmIds?.includes(realm.id) &&
          (bk.treasury || 0) >= 240
      )
      .sort((a, b) => (b.treasury || 0) - (a.treasury || 0))[0];
    if (candidateBank) {
      const targetLoan = Math.round(
        Math.min(
          candidateBank.treasury * 0.32,
          Math.max(200, minReserve * 1.25 - (realm.treasury || 0))
        )
      );
      if (targetLoan >= 180) {
        const res = takeBankLoan(w, candidateBank.id, monarch.id, targetLoan);
        if (res.success) {
          appendToLedger(w, {
            id: nextDeterministicId(w, 'hist_ai_loan'),
            category: 'Diplomacy',
            title: `Royal Credit Drawn: ${realm.name}`,
            description: `${realm.name} borrowed ${targetLoan}g from ${candidateBank.name} to cover ${isAtWar ? 'wartime obligations' : 'treasury shortfalls'}.`,
            primaryActorId: monarch.id,
            realmId: realm.id,
            rootCauseTag: 'extraction',
            sourceSystem: 'ai_autonomy',
            tags: ['domain:economy', 'debt', 'ai_decision'],
          });
        }
      }
    }
  }

  // 4. Monarch Privy Contribution when Crown broke & Monarch flush (scaled by archetype reinvestment rate)
  if ((realm.treasury || 0) < 50 && monarch && (monarch.treasury || 0) > 260 && !isGreedy && arch.crownReinvestRate >= 0.7) {
    const excess = (monarch.treasury || 0) - 180;
    const gift = Math.max(10, Math.round(excess * 0.45 * arch.crownReinvestRate));
    contributePersonalGoldToCrown(realm.id, w, gift);
  }

  // 5. Stage 2 Popular Grievance Petition Response (Concessions vs. Callous Refusal -> Stage 3-4 Revolt)
  const isHarshOrCallous =
    traits.has('Greedy') ||
    traits.has('Avaricious') ||
    traits.has('Callous') ||
    traits.has('Sadistic') ||
    traits.has('Arbitrary') ||
    traits.has('Wrathful');
  for (const b of burgs) {
    const pet = b.grievancePetitionPending;
    if (!pet) continue;

    // Compassionate/Just rulers yield quickly; pragmatic rulers concede if already at war or unrest >= 72
    const willingToConcede =
      !isBankrupt &&
      (isCompassionateOrJust ||
        (!isHarshOrCallous && (isAtWar || (b.unrest || 0) >= 72 || pet.monthsWaiting >= 2)));

    if (!willingToConcede) continue;

    if (pet.type === 'tax_relief') {
      const idxTier = Math.max(0, TAX_TIERS.indexOf(budget.taxPolicy || 'Normal'));
      if (
        idxTier > 0 &&
        checkVerbInvariants('adjust_tax_policy', w, { realmId: realm.id, actorId: monarch?.id }).ok
      ) {
        budget.taxPolicy = TAX_TIERS[idxTier - 1];
      }
      b.unrest = Math.max(5, Math.round((b.unrest || 40) - 24));
      b.grievancePetitionPending = undefined;
    } else if (pet.type === 'grain_dole') {
      const mkt = ctx.marketsByBurg.get(b.id);
      const crownGold = realm.treasury || 0;
      const burgGold = b.treasury || 0;
      const doleCost = 35;
      if (crownGold >= doleCost + (isAtWar ? 60 : 20)) {
        const nextT = Math.round((crownGold - doleCost) * 10) / 10;
        const paid = Math.round((crownGold - nextT) * 10) / 10;
        realm.treasury = nextT;
        if (paid > 0) recordRealmBudgetExtra(realm, w, 'administrationAndJustice', paid);
        if (mkt?.markets?.Grain) {
          mkt.markets.Grain.stockpile = Math.round(((mkt.markets.Grain.stockpile || 0) + 12) * 10) / 10;
        }
        b.unrest = Math.max(5, Math.round((b.unrest || 40) - 22));
        b.isStarving = false;
        b.grievancePetitionPending = undefined;
      } else if (burgGold >= doleCost) {
        b.treasury = Math.round((burgGold - doleCost) * 10) / 10;
        if (mkt?.markets?.Grain) {
          mkt.markets.Grain.stockpile = Math.round(((mkt.markets.Grain.stockpile || 0) + 12) * 10) / 10;
        }
        b.unrest = Math.max(5, Math.round((b.unrest || 40) - 22));
        b.isStarving = false;
        b.grievancePetitionPending = undefined;
      }
    } else {
      // 'guild_charter' or 'serf_emancipation'
      b.unrest = Math.max(5, Math.round((b.unrest || 40) - 20));
      const estState = w.estatesByRealm?.[realm.id];
      if (estState?.estates?.Burghers) {
        estState.estates.Burghers.loyalty = Math.min(100, (estState.estates.Burghers.loyalty ?? 50) + 6);
      }
      b.grievancePetitionPending = undefined;
    }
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

import { DEV_GOVERNOR } from './control/devGovernor';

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

  const econProfile = computeSettlementEconomicProfile(burg);
  const popRaw = burg.population < 50 ? Math.round(burg.population * 1000) : (burg.population || 2500);
  const capRatio = popRaw / Math.max(1000, burg.carryingCapacity || popRaw * 1.25);
  const nearCap = capRatio >= 0.85;
  const ledgerNet = burg.economicLedger?.netMonthlyGold ?? 2;

  // SLOW-BUILD: one live project per burg; Dev-scaled cooldown between starts.
  // Military threat overrides — sieged towns still raise walls.
  const queued = burg.constructionQueue || [];
  if (queued.length >= DEV_GOVERNOR.maxConcurrentProjects) return null;
  if (!hasMilitaryThreat && queued.length > 0) {
    const curYear = w.currentYear || 1042;
    const newestStart = queued.reduce((m, q) => Math.max(m, q.startedYear || 0), 0);
    const topTier = Object.values(burg.buildingSlots || {}).reduce(
      (m, s) => Math.max(m, s?.level || 0),
      0
    );
    const cooldown =
      DEV_GOVERNOR.cooldownBase +
      Math.floor((burg.developmentLevel || 0) / DEV_GOVERNOR.cooldownDevStep) +
      Math.max(0, topTier - 2) * 2;
    if (curYear - newestStart < cooldown) return null;
  }

  let best: { slotId: string; cost: number; score: number } | null = null;

  for (const slotDef of bp.slots) {
    if (dev < slotDef.unlockDev) continue;
    if ((burg.constructionQueue || []).some((p) => (p.kind === 'building' || p.kind === 'grand_project') && p.slotId === slotDef.id)) continue;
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

    const netTaxRoi = (nextLvl.taxBonus || 0) - (nextLvl.monthlyGoldUpkeep || 0) * 0.65;
    const uCtx = burg.stateId ? ctx.utilityByRealm?.get(burg.stateId) : undefined;
    const rw = uCtx?.roiWeights;
    // Dev growth no longer outweighs solvency 20:1, and a shrinking workforce
    // suppresses expansion (post-plague labor scarcity means empty new capacity).
    const laborDrag = Math.max(0.35, 1 / Math.max(1, burg.laborScarcityMult || 1));
    const popTrend = (burg.population || 0) < (burg.rollingPeakPop10Yr || burg.population || 0) * 0.9 ? 0.5 : 1;
    let score =
      10 +
      netTaxRoi * 4.5 * (rw?.fiscal ?? 1.0) +
      (nextLvl.devGrowthYr || 0) * 14 * laborDrag * popTrend * (rw?.civic ?? 1.0);
    if ((nextLvl.carryingCapBonus || 0) > 0 && nearCap) {
      score += Math.min(24, (nextLvl.carryingCapBonus || 0) / 250);
    }
    if (ledgerNet < 0 && netTaxRoi < 0 && !hasMilitaryThreat) {
      // Avoid overbuilding high-upkeep non-revenue structures in cash-strapped settlements
      score -= 14;
    }
    const isBeaconOnly = slotDef.id === 'fp_beacon' || slotDef.id === 'bf_beacons' || slotDef.id === 'mh_watchtower';
    if ((needsFood || uCtx?.hasFamine) && FOOD_SLOT_IDS.has(slotDef.id)) {
      score += Math.round(25 * (rw?.food ?? 1.0));
    }
    if ((hasMilitaryThreat || uCtx?.needsDefense) && !isBeaconOnly && (MILITARY_SLOT_IDS.has(slotDef.id) || slotDef.category === 'military')) {
      score += Math.round(22 * (rw?.military ?? 1.0));
    } else if (hasMilitaryThreat && isBeaconOnly && cur.level === 0) {
      score += 6;
    }
    if (isTradeHub && (TRADE_MARITIME_SLOT_IDS.has(slotDef.id) || slotDef.category === 'maritime')) {
      const harborLvlPenalty = slotDef.id === 'tp_harbor' && cur.level >= 2 ? 16 : 0;
      score += Math.round((18 + Math.round((econProfile.tradeVolumeMult - 1) * 10) - harborLvlPenalty) * (rw?.trade ?? 1.0));
    }
    if (needsToolsOrPaper && INDUSTRY_CIVIC_SLOT_IDS.has(slotDef.id)) score += 15;
    // Boost slots that relieve critically depleted raw-material bottlenecks (<= 0.1 stockpile)
    if (market?.markets) {
      const m = market.markets;
      const sid = slotDef.id.toLowerCase();
      const cat = String(slotDef.category || '').toLowerCase();
      const criticalPitchOrTimber = ((m['Tar & Pitch']?.stockpile ?? 5) <= 0.1) || ((m.Timber?.stockpile ?? 5) <= 0.1);
      const criticalIronOrStone = ((m.Iron?.stockpile ?? 5) <= 0.1) || ((m.Stone?.stockpile ?? 5) <= 0.1) || ((m.Coal?.stockpile ?? 5) <= 0.1);
      const criticalGrain = (m.Grain?.stockpile ?? 5) <= 0.1;
      if (criticalPitchOrTimber && (/sawmill|timber|tar|pitch|forest|lumber|dock|ship|port|harbor/.test(sid) || cat === 'maritime')) {
        score += 20;
      }
      if (criticalIronOrStone && (/mine|quarry|forge|smelt|foundry|mason|brick/.test(sid) || INDUSTRY_CIVIC_SLOT_IDS.has(slotDef.id))) {
        score += 18;
      }
      if (criticalGrain && (FOOD_SLOT_IDS.has(slotDef.id) || /granary|mill|farm|field|fish/.test(sid))) {
        score += 22;
      }
    }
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
    if ((burg.reconstructionBoostUntilYear || 0) >= (w.currentYear || 1042)) {
      score += 15;
    }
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
  const uCtx = ctx.utilityByRealm?.get(realm.id);
  const minReserve = getScaledMinReserve(realm, isAtWar);
  const monarch = getLivingMonarch(realm, ctx);
  const crownArch = getArchetypeBehavioralProfile(monarch?.aiArchetype);

  // 1 & 2. Crown Post-War Reconstruction & Crown Strategic Slot Upgrades (NEVER for player realm!)
  if (!isPlayerRealm && !realm.lockedFromAutoSim) {
    const treasury = realm.treasury || 0;
    const rep = realm.budget?.lastReport;
    const netBalance = rep?.netBalance ?? 0;
    const grossRev = rep
      ? Math.max(
          10,
          (rep.domainTax || 0) +
            (rep.vassalTax || 0) +
            (rep.scutageAndAidsIncome || 0) +
            (rep.customsTariffs || 0) +
            (rep.mintingIncome || 0) +
            (rep.tributeIncome || 0)
        )
      : Math.max(25, realmBurgs.length * 25);

    // Hard Deficit Guardrail: realms bleeding >50g/month halt Crown construction & multi-hundred-gold rebuilds
    const blockHeavyCrownCapex = netBalance < -50;
    const deficitSpendMultiplier =
      (netBalance < 0 ? Math.max(0.25, 1 + netBalance / 65) : 1.0) *
      (uCtx?.needsRecovery ? 0.9 : uCtx && uCtx.roiWeights.fiscal > 1.25 ? 0.95 : 1.0);
    const effectiveMinReserve =
      netBalance < 0
        ? Math.max(minReserve, Math.round(Math.abs(netBalance) * 10))
        : Math.round(minReserve * (uCtx?.needsCash ? 1.15 : 1.0));
    const maxSingleProjectSpend =
      netBalance < 0
        ? Math.max(180, Math.round(grossRev * 5 * deficitSpendMultiplier))
        : Math.max(450, Math.round(treasury - effectiveMinReserve));

    const SLOT_HUMAN_LABELS: Record<string, string> = {
      fv_tillage: 'Model Tillage',
      fv_parish: 'Parish Granary',
      fv_pasture: 'Pasture Grange',
      fv_mill: 'Grain Mill',
      fv_granary: 'Commons Granary',
      mt_guilds: 'Guild Hall',
      mt_market: 'Market Square',
      mt_mint: 'Royal Mint',
      mt_bourse: 'Merchant Bourse',
      fp_boatyard: 'Shipwright Yard',
      fp_beacon: 'Harbor Beacon',
      fp_wharf: 'Stone Wharf',
      tp_harbor: 'Great Harbor',
      tp_emporium: 'Trade Emporium',
      bf_keep: 'Frontier Keep',
      bf_walls: 'Curtain Walls',
      bf_barracks: 'Garrison Barracks',
      bf_arsenal: 'Royal Arsenal',
      bf_cistern: 'Citadel Cistern',
      bf_beacons: 'Watchtower Beacons',
      mh_watchtower: 'Highland Watchtower',
    };
    const humanSlotLabel = (slotId: string) =>
      SLOT_HUMAN_LABELS[slotId] ||
      slotId
        .replace(/^(?:fv|fp|mt|tp|bf|mh|cc|rm|as)_/i, '')
        .split('_')
        .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ''))
        .join(' ');

    // 0. Edifice Maintenance, Condition Decay & Historical Ruin Lifecycle + SupplyShortage Price Signal
    const canMaintain = !blockHeavyCrownCapex && netBalance >= -15 && treasury >= effectiveMinReserve * 0.85;
    for (const b of realmBurgs) {
      const mkt = ctx.marketsByBurg.get(b.id);
      if (mkt?.markets) {
        for (const key of ['Tar & Pitch', 'Iron', 'Coal', 'Timber', 'Stone', 'Grain'] as const) {
          const cm = mkt.markets[key];
          if (cm && (cm.stockpile ?? 5) <= 0.15) {
            cm.currentPrice = Math.round(Math.min(cm.basePrice * 2.5, cm.currentPrice * 1.15) * 100) / 100;
          }
        }
      }
      for (const [sid, rawSlot] of Object.entries(b.buildingSlots || {})) {
        if (!rawSlot || rawSlot.level <= 0) continue;
        const sl = rawSlot as typeof rawSlot & { condition?: number };
        if (sl.condition === undefined) sl.condition = sl.dilapidated ? 48 : 92;
        // Solvent undamaged realms pay maintenance -> 0% structural decay!
        const devastated = (b.devastation || 0) >= 20;
        const decay = devastated ? 1.8 : canMaintain ? 0 : 0.25;
        if (decay <= 0) {
          if (sl.condition < 90 && !sl.dilapidated) {
            sl.condition = Math.min(100, Math.round((sl.condition + 0.5) * 10) / 10);
          }
          continue;
        }
        sl.condition = Math.max(0, Math.round((sl.condition - decay) * 10) / 10);
        if (sl.condition < 60 && sl.condition >= 20 && !sl.dilapidated) {
          sl.dilapidated = true;
        } else if (sl.condition < 20 && sl.level > 0) {
          const prevLvl = sl.level;
          sl.level = Math.max(0, sl.level - 1);
          sl.condition = sl.level > 0 ? 58 : 0;
          sl.dilapidated = sl.level > 0;
          if (prevLvl >= 3) {
            appendToLedger(w, {
              id: nextDeterministicId(w, 'hist_ruin'),
              category: 'Diplomacy',
              title: `Monument Ruined at ${b.name}: ${humanSlotLabel(sid)}`,
              description: `Deferred maintenance and local ruin reduced a Tier ${prevLvl} ${humanSlotLabel(sid)} in ${b.name} to historic ruins.`,
              realmId: realm.id,
              rootCauseTag: 'scarcity',
              sourceSystem: 'ai_autonomy',
              tags: ['construction', 'infrastructure', 'ruin'],
            });
          }
        }
      }
    }

    // 1. Urgent Dilapidated Monument & Slot Repair (2x priority for Lv.3-5 edifices, runs even when devastation < 15!)
    if (!blockHeavyCrownCapex && !isAtWar && treasury > Math.max(180, effectiveMinReserve * 0.85)) {
      const dilapidatedCandidates: Array<{ burg: Burg; slotId: string; level: number; priority: number }> = [];
      for (const b of realmBurgs) {
        for (const [sid, sl] of Object.entries(b.buildingSlots || {})) {
          if (sl && sl.level > 0 && sl.dilapidated) {
            const isMonument = sl.level >= 3 || /emporium|bourse|cathedral|university|citadel|palace|harbor|aqueduct/i.test(sid);
            const priority = sl.level * (isMonument ? 2.0 : 1.0);
            dilapidatedCandidates.push({ burg: b, slotId: sid, level: sl.level, priority });
          }
        }
      }
      dilapidatedCandidates.sort((a, b) => b.priority - a.priority || b.level - a.level);
      for (const cand of dilapidatedCandidates.slice(0, 3)) {
        if (repairDilapidatedSlot(cand.burg.id, cand.slotId, w, 'sovereign').success) {
          break;
        }
      }
    }

    // 1B. Crown Post-War & Cataclysm Reconstruction
    if (!blockHeavyCrownCapex && !isAtWar && treasury > Math.max(240, effectiveMinReserve + 80)) {
      let worstBurg: Burg | undefined;
      let worstScore = 0;
      for (const b of realmBurgs) {
        if ((b.devastation || 0) < 15) continue;
        const boostBonus = (b.reconstructionBoostUntilYear || 0) >= (w.currentYear || 1042) ? 18 : 0;
        const sc = (b.devastation || 0) + boostBonus;
        if (!worstBurg || sc > worstScore) {
          worstBurg = b;
          worstScore = sc;
        }
      }
      if (worstBurg) {
        const fullEst = calculateRebuildCost(worstBurg, w, 1.0);
        const maxSpend = Math.min(maxSingleProjectSpend, Math.max(0, treasury - effectiveMinReserve));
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

    // 2. Crown Strategic Slot Upgrades (threshold scaled by archetype crownReinvestRate & monarch thrift/build personality)
    const afterRebuildTreasury = realm.treasury || 0;
    const monarchBuildMult = getMonarchBuildPriority(getMonarchPersonality(w, realm, monarch));
    const crownUpgradeThreshold = Math.round(360 / Math.max(0.55, crownArch.crownReinvestRate * monarchBuildMult));
    if (!blockHeavyCrownCapex && afterRebuildTreasury > Math.max(crownUpgradeThreshold, effectiveMinReserve + 90)) {
      const maxCrownSpend = Math.min(
        maxSingleProjectSpend,
        Math.max(0, afterRebuildTreasury - effectiveMinReserve)
      );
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
          Math.min(maxSingleProjectSpend, maxCrownSpend + cofferSpendable),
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
              bk.liquidityRatio = computeBankLiquidityRatio(bk);
              bk.isSolvent = bk.liquidityRatio >= 0.25;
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
        if (typeof reg.id === 'string' && reg.id.startsWith('merc')) {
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
  const uCtx = ctx.utilityByRealm?.get(realm.id);
  const activeFieldArmies = realmArmies.filter((a) => !a.isReturning && !a.isGarrison);
  const primaryArmy = activeFieldArmies.sort((a, b) => b.strength - a.strength)[0];
  const minReserve = Math.round(getScaledMinReserve(realm, true) * (uCtx?.needsDefense ? 0.85 : 1.0));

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

  // 1. Counter Tier 2+ Castle Zones of Control & balance Men-at-Arms roles (blocked if in severe deficit or at fiscal troop cap)
  const regs = primaryArmy?.regiments || [];
  const siegeCount = regs.filter((r) => r.category === 'Siege').reduce((s, r) => s + r.count, 0);
  const treasury = realm.treasury || 0;
  const netBalance = realm.budget?.lastReport?.netBalance ?? 0;
  const militaryWeight = uCtx?.roiWeights.military ?? 1.0;
  const fiscalCap = Math.round(computeFiscalMenAtArmsCap(realm, monarch, w) * Math.max(0.85, Math.min(1.2, militaryWeight)));
  const currentMaA = monarch.menAtArms || 0;

  if (netBalance >= -50 && currentMaA < fiscalCap && treasury > 220 && primaryArmy) {
    let desiredCat: Exclude<UnitCategory, 'Levy'> | null = null;
    if (enemyHasFortress && siegeCount < 1 && hasSiegeMats && treasury - 90 >= minReserve) {
      desiredCat = 'Siege';
    } else {
      const counts: Record<string, number> = {};
      for (const r of regs) counts[r.category] = (counts[r.category] || 0) + r.count;
      const desiredInfFloor = uCtx?.needsDefense ? 120 : 100;
      if ((counts.Infantry || 0) < desiredInfFloor && hasSteelArms && treasury - 40 >= minReserve) desiredCat = 'Infantry';
      else if ((counts.Ranged || 0) < 100 && hasCrossbowBolts && treasury - 30 >= minReserve) desiredCat = 'Ranged';
      else if ((counts.Cavalry || 0) < 100 && hasWarhorses && treasury - 75 >= minReserve) desiredCat = 'Cavalry';
      else if ((counts.CulturalSpecial || 0) < 100 && hasSteelArms && treasury - 85 >= minReserve) desiredCat = 'CulturalSpecial';
    }
    if (desiredCat) {
      recruitNonLevyTroops(monarch.id, desiredCat, 100, w);
    }
  }

  // 2. Emergency Mercenary Hiring (blocked when bleeding >-50g/month or well above fiscal cap)
  let activeMercCompanies = 0;
  for (const a of realmArmies) {
    if (a.isReturning || a.isGarrison) continue;
    for (const r of a.regiments || []) {
      if (typeof r.id === 'string' && r.id.startsWith('merc')) activeMercCompanies++;
    }
  }
  const hiredMercRecently = (w.history || []).some(
    (h) =>
      h.year >= w.currentYear - 1 &&
      ((typeof h.id === 'string' && h.id.startsWith('hist_merc')) ||
        (typeof h.title === 'string' && h.title.startsWith('Mercenaries Hired:'))) &&
      (h.realmId === realm.id || h.primaryActorId === monarch.id)
  );

  const monarchArch = getArchetypeBehavioralProfile(monarch.aiArchetype);
  const prestigeDiscountMult = Math.max(0.75, 1 - getPrestigeRank(monarch.prestige).mercenaryDiscountPct / 100);
  const postRecruitTreasury = realm.treasury || 0;
  if (
    netBalance >= -50 &&
    (monarch.menAtArms || 0) < Math.round(fiscalCap * 1.15) &&
    primaryArmy &&
    worstWarScore <= monarchArch.mercenaryUrgencyWarScore &&
    postRecruitTreasury >= Math.round(210 * prestigeDiscountMult) &&
    activeMercCompanies === 0 &&
    !hiredMercRecently
  ) {
    const companies = ensureMercenaryCompaniesInitialized(w);
    const isFightingRivalFaith = wars.some((war) => {
      const foeId = war.attackerRealmId === realm.id ? war.defenderRealmId : war.attackerRealmId;
      const foe = ctx.idx.realmById.get(foeId);
      return Boolean(foe && foe.religionId && realm.religionId && foe.religionId !== realm.religionId);
    });
    const available = companies
      .filter((mc) => {
        if (mc.contractedRealmId || mc.isMutinous || mc.strength < 60) return false;
        if (mc.isSacredOrder && mc.religionId && realm.religionId && mc.religionId !== realm.religionId) {
          return false;
        }
        const estCost = Math.max(40, Math.round(mc.hiringFee * prestigeDiscountMult));
        return postRecruitTreasury - estCost >= Math.max(95, minReserve * 0.75);
      })
      .sort((a, b) => {
        const score = (mc: typeof a) => {
          let s = mc.strength * 0.25 + (mc.veterancy ?? 50) * 0.45 - mc.upkeepPerMonth * 2.5;
          if (mc.isSacredOrder && mc.religionId === realm.religionId) {
            s += isFightingRivalFaith ? 110 : 25;
          }
          if (enemyHasFortress && mc.regimentType === 'Siege') s += 85;
          if (!enemyHasFortress && (mc.regimentType === 'Cavalry' || mc.regimentType === 'CulturalSpecial')) s += 40;
          if (mc.regimentType === 'Spear' || mc.regimentType === 'Infantry' || mc.regimentType === 'Ranged') s += 20;
          return s;
        };
        return score(b) - score(a);
      });
    const pick = available[0];
    if (pick) {
      hireMercenaryCompany(monarch.id, pick.id, w);
    } else if (postRecruitTreasury >= 300) {
      const standby = ensureMercenaryCompaniesInitialized(w).find(
        (mc) => !mc.contractedRealmId && !mc.isMutinous && !mc.isSacredOrder && (mc.strength || 0) >= 25
      );
      if (standby) hireMercenaryCompany(monarch.id, standby.id, w);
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

  const uCtx = ctx.utilityByRealm?.get(realm.id);
  const embargoRelThreshold = uCtx && uCtx.roiWeights.trade >= 1.2 ? -72 : -65;

  for (const other of w.realms || []) {
    if (other.id === realm.id) continue;
    const rel = RealmDiplomacyEngine.getRealmRelation(realm.id, other.id, w);
    const isEnemy = warEnemies.has(other.id) || (realm.enemyRealmIds || []).includes(other.id);
    if (isEnemy || rel <= embargoRelThreshold) {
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
  const uCtx = ctx.utilityByRealm?.get(realm.id);
  const monarch = getLivingMonarch(realm, ctx);
  const traits = new Set(monarch ? collectAllCharacterTraits(monarch) : []);
  const isZealous = traits.has('Zealous') || traits.has('Religious Zealot');
  const appeasementThreshold = uCtx?.needsLegitimacy ? 36 : 32;

  // 1. Crisis Appeasement
  const kinds: Array<'Nobility' | 'Clergy' | 'Burghers'> = ['Nobility', 'Clergy', 'Burghers'];
  for (const kind of kinds) {
    const estate = rs.estates[kind];
    if (estate.loyalty < appeasementThreshold && estate.grantedPrivilegeIds.length < 3 && rs.crownLand >= 5) {
      const preferredOrder: string[] =
        kind === 'Nobility'
          ? isAtWar
            ? ['nobility_levy_rights', 'nobility_primacy']
            : ['nobility_primacy', 'nobility_levy_rights']
          : kind === 'Burghers'
          ? uCtx?.needsCash || (realm.treasury || 0) < 150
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
  const atWar = isRealmAtWar(realm.id, ctx);
  const inFiscalCrisis = (realm.treasury || 0) < 60 || (realm.budget?.lastReport?.netBalance || 0) < -20;
  const inPlague = (w.epidemics || []).some((ep) =>
    (ep.infectedProvinceIds || []).some((pid) =>
      (w.provinces || []).some((p) => p.id === pid && p.realmId === realm.id)
    )
  );
  const hasCoalitionRisk = (w.coalitions || []).some((co) => co.targetRealmId === realm.id);

  // 1. Dynamic Archetype + Trait + Crisis-Aware Focus Selection (on coronation / every 4+ years)
  if (
    !monarch.lifestyleFocus ||
    monarch.lastLifestyleFocusYear === undefined ||
    w.currentYear - monarch.lastLifestyleFocusYear >= 4
  ) {
    const arch = getArchetypeBehavioralProfile(monarch.aiArchetype);
    const scores: Record<NonNullable<Character['lifestyleFocus']>, number> = {
      Martial:
        (monarch.baseMartial || 10) +
        (traits.has('Brave') ? 4 : 0) +
        (traits.has('Aggressive') || traits.has('Aggressive Attacker') ? 5 : 0) +
        (traits.has('Brilliant Strategist') ? 4 : 0) +
        (atWar ? 6 : 0),
      Stewardship:
        (monarch.baseStewardship || 10) +
        (traits.has('Greedy') ? 4 : 0) +
        (traits.has('Diligent') ? 4 : 0) +
        (traits.has('Architect') || traits.has('Midas Touched') ? 4 : 0) +
        (inFiscalCrisis ? 7 : 0),
      Intrigue:
        (monarch.baseIntrigue || 10) +
        (traits.has('Deceitful') ? 4 : 0) +
        (traits.has('Paranoid') ? 4 : 0) +
        (traits.has('Schemer') || traits.has('Elusive Shadow') ? 4 : 0) +
        ((realm.unrestPenalty || 0) > 10 ? 5 : 0),
      Learning:
        (monarch.baseLearning || 10) +
        (traits.has('Scholar') ? 5 : 0) +
        (traits.has('Zealous') ? 4 : 0) +
        (traits.has('Genius') ? 3 : 0) +
        (inPlague ? 7 : 0),
      Diplomacy:
        (monarch.baseDiplomacy || 10) +
        (traits.has('Gregarious') ? 4 : 0) +
        (traits.has('Just') ? 4 : 0) +
        (traits.has('Diplomat') || traits.has('Grey Eminence') ? 4 : 0) +
        (hasCoalitionRisk ? 7 : 0),
    };
    scores[arch.preferredLifestyle] += 7;
    const uCtx = ctx.utilityByRealm?.get(realm.id);
    if (uCtx) {
      scores.Martial += Math.round((uCtx.roiWeights.military - 1) * 4);
      scores.Stewardship += Math.round((uCtx.roiWeights.fiscal - 1) * 4);
      scores.Diplomacy += Math.round((uCtx.roiWeights.diplomacy - 1) * 4);
      scores.Learning += Math.round((uCtx.roiWeights.civic - 1) * 3);
    }
    const cultProfile = CultureEngine.getCompiledCulture(w, monarch.cultureId || realm.cultureId || realm.culture);
    if (cultProfile?.preferredLifestyleDomain) {
      scores[cultProfile.preferredLifestyleDomain] += 6;
    }

    let bestFocus: NonNullable<Character['lifestyleFocus']> = 'Diplomacy';
    let bestScore = -1;
    for (const [f, sc] of Object.entries(scores) as Array<[NonNullable<Character['lifestyleFocus']>, number]>) {
      if (sc > bestScore) {
        bestScore = sc;
        bestFocus = f;
      }
    }
    if (!monarch.lifestyleFocus) {
      monarch.lifestyleFocus = bestFocus;
      monarch.lastLifestyleFocusYear = w.currentYear;
      const stInit = ensureCharacterLifestyle(monarch, w.currentYear);
      if (stInit) {
        stInit.activeDomain = bestFocus;
        stInit.focusChangedYear = w.currentYear;
      }
    } else if (bestFocus !== monarch.lifestyleFocus) {
      // Uses standard 3-year focus-switch cooldown via lifestyleEngine
      const stCur = ensureCharacterLifestyle(monarch, w.currentYear);
      if (stCur && w.currentYear - (stCur.focusChangedYear ?? monarch.lastLifestyleFocusYear) >= 3) {
        stCur.activeDomain = bestFocus;
        stCur.focusChangedYear = w.currentYear;
        monarch.lifestyleFocus = bestFocus;
        monarch.lastLifestyleFocusYear = w.currentYear;
      }
    }

    if (!monarch.activeAmbition) {
      const targetBranch: LifestyleBranch = bestFocus === 'Learning' ? 'Diplomacy' : bestFocus;
      const amb = LIFESTYLE_AMBITIONS.find(
        (a) => a.branch === targetBranch && !(monarch.completedAmbitions || []).includes(a.id)
      );
      if (amb) LifestylePerksEngine.setMonarchAmbition(monarch, amb.id);
    }
  }

  // 2. Strategic Tiered Mastery Progression (honors XP costs, deeds & per-tier cooldowns)
  const st = ensureCharacterLifestyle(monarch, w.currentYear);
  const owned = new Set(st?.masteries || []);
  const focus = monarch.lifestyleFocus || 'Diplomacy';

  if (owned.size < 10) {
    const scoreMastery = (m: (typeof MASTERY_CATALOG)[number]): number => {
      let s = m.tier * 12;
      if (m.domain === focus) s += 30;
      if (atWar && m.domain === 'Martial') s += 18;
      if (atWar && (m.id === 'siege_sapper_captain' || m.id === 'artillery_ordnance_master')) s += 8;
      if (inFiscalCrisis && m.domain === 'Stewardship') s += 20;
      if (inPlague && (m.id === 'physic_almoner' || m.id === 'grand_chirurgeon_warden')) s += 28;
      if (hasCoalitionRisk && m.domain === 'Diplomacy') s += 20;
      if ((monarch.dread || 0) >= 25 && m.domain === 'Intrigue') s += 12;
      return s;
    };

    let bestCandidate: (typeof MASTERY_CATALOG)[number] | undefined;
    let bestScore = -1;
    for (const m of MASTERY_CATALOG) {
      if (owned.has(m.id)) continue;
      if (m.requiresAnyOf && m.requiresAnyOf.length > 0) {
        if (!m.requiresAnyOf.some((id) => owned.has(id))) continue;
      } else if (m.requiresId && !owned.has(m.requiresId)) {
        continue;
      }
      if (m.deedGate && !m.deedGate(monarch, w)) continue;
      const cd = m.cooldownYears || 0;
      const lastYear = st?.lastUnlockYearByDomain?.[m.domain] ?? monarch.lastPerkUnlockYear;
      if (cd > 0 && lastYear !== undefined && w.currentYear - lastYear < cd) continue;
      const availXp = Math.max(monarch.lifestyleXp || 0, st?.domainXp[m.domain] || 0);
      if (availXp < m.xpCost) continue;
      const sc = scoreMastery(m);
      if (sc > bestScore) {
        bestScore = sc;
        bestCandidate = m;
      }
    }

    if (bestCandidate) {
      const res = unlockMasteryForCharacter(monarch, bestCandidate.id, w);
      if (res.success && bestCandidate.id === 'cadastral_auditor') {
        ensureRealmBudget(realm, w);
        realm.treasury = Math.round(((realm.treasury || 0) + 180) * 10) / 10;
        recordRealmBudgetExtra(realm, w, 'domainTax', 180);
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

  // 1. Actively appoint & replace vacant, imprisoned, or weak councilors across core + cultural/religious seats
  ensureAICouncilAppointments(realm, w, undefined, false);

  const cfg = getRealmCouncilConfiguration(realm, w);
  const isAtWar = isRealmAtWar(realm.id, ctx);
  const burgs = ctx.idx.burgsByRealm.get(realm.id) || [];
  const factions = ctx.factionsByRealm.get(realm.id) || [];
  const realmChars = ctx.idx.livingByRealm.get(realm.id) || [];
  const monarch = getLivingMonarch(realm, ctx);

  let maxUnrest = 0;
  let minFoodMonths = 12;
  let anyStarving = false;
  let maxDevastation = 0;
  for (const b of burgs) {
    if ((b.unrest || 0) > maxUnrest) maxUnrest = b.unrest || 0;
    const foodMo = b.monthsOfFoodReserves ?? 4.5;
    if (foodMo < minFoodMonths) minFoodMonths = foodMo;
    if (b.isStarving || b.foodSecurity === 'FAMINE' || b.foodSecurity === 'RATIONED') {
      anyStarving = true;
    }
    if ((b.devastation || 0) > maxDevastation) maxDevastation = b.devastation || 0;
  }

  const realmCurrency = w.economy?.realmCurrencies?.[realm.id];
  const rawPurity = realmCurrency?.coinPurity ?? w.economy?.realmCoinPurity?.[realm.id] ?? 1.0;
  const mintPurity = Math.round(rawPurity * 100);
  const domesticDebt = realm.budget?.domesticDebtOwed || 0;
  const unsolvedColdCases = realmChars.reduce(
    (sum, c) => sum + (c.crimes || []).filter((cr) => !cr.resolved).length,
    0
  );

  const hasBorderThreat = (ctx.borderRivalsByRealm.get(realm.id)?.size || 0) > 0;
  const hasLoans = (ctx.loansByRealm.get(realm.id)?.length || 0) > 0 || domesticDebt > 40;
  const hasFactionTension = factions.some((f) => f.ultimatumIssued || f.members.length >= 2);
  const lowFood = anyStarving || minFoodMonths < 2.4;
  const highTyranny = (realm.tyranny || 0) >= 20;
  const highWarExhaustion = (realm.warExhaustion || 0) >= 18;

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

  let hasDisgruntledVassal = false;
  let hasNobleYouth = false;
  for (const c of realmChars) {
    if (
      monarch &&
      c.id !== monarch.id &&
      c.liegeId === monarch.id &&
      (c.titleTier === 'Duke' || c.titleTier === 'Count' || c.role === 'Vassal Duke')
    ) {
      if ((c.opinions?.[monarch.id] ?? 0) < 12) hasDisgruntledVassal = true;
    }
    if (c.age >= 6 && c.age <= 20 && c.titleTier !== 'Commoner') {
      hasNobleYouth = true;
    }
  }

  const arch = getArchetypeBehavioralProfile(monarch?.aiArchetype);
  const uCtx = ctx.utilityByRealm?.get(realm.id);

  // Core 5 seats
  realm.councilTasks.Marshal =
    maxUnrest >= 38
      ? 'suppress_unrest'
      : isAtWar || hasBorderThreat || uCtx?.needsDefense || arch.warDesireMult >= 1.25
      ? 'train_levies'
      : 'patrol_roads';

  realm.councilTasks.Steward =
    mintPurity < 98
      ? 'stabilize_coinage'
      : (realm.treasury || 0) < 160 || hasLoans || uCtx?.needsCash || arch.preferredTaxMaxIdx >= 3
      ? 'collect_taxes'
      : 'promote_development';

  realm.councilTasks.Spymaster =
    hasFactionTension || plotTargetsCourt || arch.schemeDesireMult < 0.7
      ? 'disrupt_schemes'
      : unsolvedColdCases >= 2
      ? 'uncover_cold_cases'
      : 'gather_secrets';

  realm.councilTasks.Chancellor =
    maxAE >= 30 || (realm.tradePactRealmIds || []).length === 0
      ? 'foreign_affairs'
      : hasDisgruntledVassal || hasFactionTension || uCtx?.needsLegitimacy
      ? 'domestic_harmony'
      : 'crown_prestige';

  realm.councilTasks['Court Chaplain'] = lowFood || uCtx?.needsRecovery
    ? 'bless_harvests'
    : hasNobleYouth
    ? 'tutor_youths'
    : 'spiritual_guidance';

  // Cultural specialist seat task selection
  const culturalOffice = cfg.culturalSeat.office;
  if (culturalOffice === 'Grand Admiral') {
    realm.councilTasks['Grand Admiral'] =
      isAtWar || maxUnrest >= 38
        ? 'coastal_defense'
        : (realm.tradePactRealmIds || []).length < 2 && (realm.treasury || 0) >= 140
        ? 'chart_sea_lanes'
        : 'maritime_trade_escort';
  } else if (culturalOffice === 'Master of the Mint') {
    realm.councilTasks['Master of the Mint'] =
      mintPurity < 99
        ? 'coinage_reform'
        : domesticDebt > 60
        ? 'crown_credit_brokerage'
        : 'charter_guilds';
  } else if (culturalOffice === 'High Archivist') {
    realm.councilTasks['High Archivist'] =
      highTyranny || hasDisgruntledVassal || maxUnrest >= 30
        ? 'codify_laws'
        : hasNobleYouth
        ? 'academy_patronage'
        : 'imperial_chronicles';
  } else if (culturalOffice === 'Lord Constable') {
    realm.councilTasks['Lord Constable'] =
      isAtWar
        ? 'drill_garrisons'
        : maxDevastation >= 15 || highWarExhaustion
        ? 'fortify_marches'
        : 'warden_of_passes';
  } else if (culturalOffice === 'Caravan Warden') {
    realm.councilTasks['Caravan Warden'] = lowFood
      ? 'oasis_granaries'
      : maxUnrest >= 35 || plotTargetsCourt
      ? 'frontier_scouts'
      : 'escort_caravans';
  }

  // Religious specialist seat task selection
  const religiousOffice = cfg.religiousSeat.office;
  if (religiousOffice === 'Grand Inquisitor') {
    realm.councilTasks['Grand Inquisitor'] =
      unsolvedColdCases >= 1 || (realm.treasury || 0) < 130
        ? 'audit_treasury_oaths'
        : plotTargetsCourt
        ? 'sacred_vigilance'
        : 'purge_heresy';
  } else if (religiousOffice === 'High Almoner') {
    realm.councilTasks['High Almoner'] =
      lowFood || maxUnrest >= 25 || maxDevastation >= 12
        ? 'famine_and_plague_relief'
        : hasDisgruntledVassal || highWarExhaustion
        ? 'charitable_diplomacy'
        : 'hospices_and_guilds';
  } else if (religiousOffice === 'Keeper of Rites') {
    realm.councilTasks['Keeper of Rites'] =
      maxUnrest >= 24 || hasDisgruntledVassal
        ? 'ancestral_harmony'
        : plotTargetsCourt
        ? 'oracle_counsel'
        : 'seasonal_rites';
  }

  // 2. Apply live quarterly council work directly to the world economy, stability & security
  stepQuarterlyCouncilAgency(realm, w, 3);
}

export function stepAICouncilBills(realm: Realm, w: WorldState, ctx: AITickContext): void {
  if (isPlayerControlledRealm(w, realm) || realm.lockedFromAutoSim) return;

  ensureGovernanceInitialized(w);
  const monarch = getLivingMonarch(realm, ctx);
  if (!monarch) return;

  let urgentFactionProgram: ReturnType<typeof synthesizeFactionProgram> = null;
  for (const faction of ctx.factionsByRealm.get(realm.id) || []) {
    const members = (faction.members || [])
      .map((mid) => ctx.idx.charById.get(mid))
      .filter((ch): ch is Character => Boolean(ch && ch.isAlive !== false));
    if (members.length > 0) {
      const prog = synthesizeFactionProgram(faction, realm, members, w);
      if (prog && (!urgentFactionProgram || prog.urgency > urgentFactionProgram.urgency)) {
        urgentFactionProgram = prog;
      }
    }
  }
  const d4Live = getDepthFlag(w, 'institutional_memory') === 'LIVE';
  if (
    d4Live &&
    urgentFactionProgram &&
    urgentFactionProgram.urgency >= 0.65 &&
    urgentFactionProgram.targetDomain === 'taxPolicy' &&
    realm.budget?.taxPolicy &&
    realm.budget.taxPolicy !== 'Low'
  ) {
    const idxTax = TAX_TIERS.indexOf(realm.budget.taxPolicy);
    if (
      idxTax > 0 &&
      checkVerbInvariants('adjust_tax_policy', w, { realmId: realm.id, actorId: monarch?.id }).ok
    ) {
      realm.budget.taxPolicy = TAX_TIERS[idxTax - 1];
    }
  }

  const estatesMap = EstatesEngine.ensureEstatesInitialized(w);
  const crownLand = estatesMap[realm.id]?.crownLand ?? 40;
  const isAtWar = isRealmAtWar(realm.id, ctx);
  const minReserve = getScaledMinReserve(realm, isAtWar);
  const traits = new Set(collectAllCharacterTraits(monarch));

  const realmPendingBills = (w.pendingBills || []).filter((b) => b.realmId === realm.id);

  // 1. Propose new bill every 5-8 years if this realm's docket is empty
  if (realmPendingBills.length === 0) {
    const yearsSinceBill = realm.lastBillProposalYear !== undefined ? w.currentYear - realm.lastBillProposalYear : 10;
    if (yearsSinceBill < 5) return;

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

    const uCtx = ctx.utilityByRealm?.get(realm.id);
    if (crownLand < (uCtx?.needsLegitimacy ? 36 : 30) || (arch.reformBias === 'appease' && crownLand < 42)) {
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
    } else if (
      traits.has('Zealous') ||
      arch.reformBias === 'zealotry' ||
      evaluatePersonalDecisionAlignment(monarch, w, { zeal: 1.0, piety: 0.8, tolerance: -0.6 }).score >= 14
    ) {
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
      proposeCouncilBill(w, { ...proposal, realmId: realm.id });
      realm.lastBillProposalYear = w.currentYear;
    }
  }

  // 2. Advance this realm's open pending bill with up to 1 County Pilot + <= 80g persuasion if within 18% of passing
  const bill = (w.pendingBills || []).find((b) => b.realmId === realm.id);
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
  const uCtx = ctx.utilityByRealm?.get(realm.id);
  const minReserve = Math.round(
    getScaledMinReserve(realm, isAtWar) * (uCtx?.needsLegitimacy ? 0.9 : uCtx?.needsCash ? 1.15 : 1.0)
  );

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
        ch.role !== 'Monarch' &&
        ch.role !== 'Crown Heir' &&
        !isCouncilOffice(ch.role) &&
        ch.age >= 21
      ) {
        // (b) Claim vacant council seat (including cultural/religious seats) or unseat weaker councilor via Strong Hook
        const councilCfg = getRealmCouncilConfiguration(realm, w);
        const offices = councilCfg.seats.map((s) => s.office);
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

  // 3. Cadet Branches (strictly Baron+ AND married couple with similar individual powerbase & influence)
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
      !canFoundCadetBranch(ch, w)
    ) {
      continue;
    }

    const livingKids = (ch.children || []).filter((cid) => ctx.idx.charById.get(cid)?.isAlive).length;
    if (livingKids < 2) continue;
    if (worldRand(w, 'ai_dynasty', ch.id, 'cadet_branch') > 0.08) continue;

    const holdings = ctx.holdingsByOwner.get(ch.id) || [];
    if (holdings.length > 0) {
      const spouse = ch.spouseId ? ctx.idx.charById.get(ch.spouseId) : undefined;
      if (
        !checkVerbInvariants('create_cadet_branch', w, {
          realmId: realm.id,
          actorId: ch.id,
          targetId: spouse?.id,
        }).ok
      ) {
        continue;
      }
      const created = DynasticFeudEngine.createCadetBranch(
        ch,
        holdings[0],
        w,
        spouse?.houseName,
        'Balanced Noble Union Charter'
      );
      if (created) {
        appendToLedger(w, {
          id: nextDeterministicId(w, 'hist_ai_cadet'),
          category: 'Dynastic Drama',
          title: `Cadet Branch Founded: House ${created.name}`,
          description: `${ch.name}${spouse ? ` and ${spouse.name}` : ''}, holding comparable individual powerbases and standing, established Cadet House ${created.name} at ${holdings[0].name}.`,
          primaryActorId: ch.id,
          secondaryActorId: spouse?.id,
          realmId: realm.id,
          rootCauseTag: 'dynasty',
          sourceSystem: 'ai_autonomy',
          tags: ['cadet_branch', 'ai_decision', 'dynasty'],
        });
      }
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

  // 5. Autonomous Investiture & Tithe Policy (Personal Alignment x Fiscal State)
  if (monarch) {
    const dossier = realm.clericalDossier ?? (realm.clericalDossier = { sacrilegePoints: 0 });
    if (!dossier.isSchismatic) {
      const pietyAlign = evaluatePersonalDecisionAlignment(monarch, w, {
        piety: 1.0,
        avarice: -0.8,
        ambition: -0.5,
      });
      const fiscalDeficit = (realm.treasury || 0) < 120 || (realm.budget?.lastReport?.netBalance || 0) < -12;
      const clergyLoyalty = w.estatesByRealm?.[realm.id]?.estates?.Clergy?.loyalty ?? 55;
      const relProfile = ReligionEngine.getCompiledReligion(w, realm.religionId || realm.religion);

      if ((dossier.sacrilegePoints || 0) >= 70 || clergyLoyalty < 32 || (pietyAlign.score >= 14 && !fiscalDeficit)) {
        dossier.investitureStance = 'Clerical Investiture';
        dossier.tithePolicy = (realm.treasury || 0) > 260 && pietyAlign.score >= 16 ? 'Monastic Tax Exempt' : 'Standard Church Tithe';
      } else if ((fiscalDeficit || pietyAlign.score <= -8) && (relProfile?.investitureTensionBonus ?? 0) >= -0.2) {
        dossier.investitureStance = 'Free Investiture';
        dossier.tithePolicy = (realm.treasury || 0) < 110 ? 'Heavy Crown Tithe' : 'Standard Church Tithe';
      }
    }
  }
}

// ============================================================================
// MODULE 9: GRAND STRATEGY, DIPLOMACY, ALLIANCES, PACTS & TRIBUTE
// ============================================================================

export function stepAIDiplomacyAndGrandStrategy(realm: Realm, w: WorldState, ctx: AITickContext): void {
  if (isPlayerControlledRealm(w, realm) || realm.lockedFromAutoSim) return;
  const monarch = getLivingMonarch(realm, ctx);
  if (!monarch) return;

  RealmDiplomacyEngine.ensureRealmDiplomacy(w);
  const isAtWar = isRealmAtWar(realm.id, ctx);
  const uCtx = ctx.utilityByRealm?.get(realm.id);
  const minReserve = Math.round(getScaledMinReserve(realm, isAtWar) * (uCtx?.needsCash ? 1.1 : 1.0));
  const arch = getArchetypeBehavioralProfile(monarch.aiArchetype);
  const aggressionBias = evaluateDispositionBias(monarch, 'war_utility', w, arch.warDesireMult * (uCtx?.riskAppetite ?? 1.0));
  const memory = getOrCreateRealmMemory(realm, w);
  const maxAllies = RealmDiplomacyEngine.getMaxAlliancesForRealm(realm.id, w);
  const currentAllies = (realm.alliedRealmIds || []).length;
  const myBurgs = ctx.idx.burgsByRealm.get(realm.id) || [];

  const others = (w.realms || []).filter((r) => r.id !== realm.id);
  if (others.length === 0) return;

  let diplomaticActionsTaken = 0;

  // 1. Evaluate diplomatic ties with neighbors/rivals using D1 disposition + D4 grudges/persona
  for (const other of others) {
    if (diplomaticActionsTaken >= 2) break;
    if (RealmDiplomacyEngine.isUnderTruce(realm.id, other.id, w)) continue;
    const rel = RealmDiplomacyEngine.getRealmRelation(realm.id, other.id, w);
    const isAllied = RealmDiplomacyEngine.areRealmsAllied(realm.id, other.id, w);
    const isRival = (realm.enemyRealmIds || []).includes(other.id);
    const otherBurgs = ctx.idx.burgsByRealm.get(other.id) || [];
    const aeOnUs = AggressiveExpansionEngine.getAEBetween(other.id, realm.id, w);
    const harms = (w.canonicalLedger || [])
      .filter(
        (ev) =>
          (ev.realmId === realm.id || ev.secondaryActorId === monarch.id) &&
          (ev.primaryActorId === other.rulerId || ev.description.includes(other.name)) &&
          (ev.severity === 'major' || ev.severity === 'landmark') &&
          (ev.category === 'War & Conquest' || ev.category === 'Battle' || ev.category === 'Assassination')
      )
      .slice(-8)
      .map((ev) => ({
        magnitude: ev.severity === 'landmark' ? 0.8 : 0.45,
        ageYears: Math.max(0, (w.currentYear || 1042) - ev.year),
      }));
    const capRatio = Math.max(0.25, myBurgs.length / Math.max(1, otherBurgs.length));
    const grudge = harms.length > 0 ? computeDecayedGrudgeScore(harms, capRatio) : 0;
    // WA3 Theory-of-Mind: ledger-derived trust & oathbreaker/trucebreaker reputation gates diplomatic consent
    const consentToUs = getConsentScore(w, realm.id, other.id);

    // (a) Forge Alliance with friendly peers when below alliance cap (especially if threatened or AE is high)
    if (
      !isAllied &&
      !isRival &&
      currentAllies < maxAllies &&
      rel >= (uCtx?.needsDefense ? 30 : 38) &&
      consentToUs >= 30 &&
      grudge < 0.25 &&
      checkVerbInvariants('propose_defensive_alliance', w, { realmId: realm.id, actorId: monarch.id }).ok
    ) {
      const res = RealmDiplomacyEngine.forgeAlliance(realm.id, other.id, w, false, 'Full Military Alliance');
      if (res.success) {
        recordBehaviorChannel(monarch, 'conciliatory', false, w);
        appendToLedger(w, {
          id: nextDeterministicId(w, 'hist_ai_ally'),
          category: 'Diplomacy',
          title: `Alliance Forged: ${realm.name} & ${other.name}`,
          description: res.summary,
          primaryActorId: monarch.id,
          secondaryActorId: other.rulerId,
          realmId: realm.id,
          rootCauseTag: 'diplomacy',
          sourceSystem: 'ai_autonomy',
          tags: ['alliance', 'ai_decision'],
        });
        diplomaticActionsTaken++;
        continue;
      }
    }

    // (b) Sign Trade Pact with neutral/friendly commercial peers
    if (
      !isRival &&
      !(realm.tradePactRealmIds || []).includes(other.id) &&
      rel >= (uCtx && uCtx.roiWeights.trade >= 1.2 ? 8 : 12) &&
      consentToUs >= 22 &&
      (memory.persona.mercantile >= 0.4 || uCtx?.needsCash || (realm.treasury || 0) < 220) &&
      checkVerbInvariants('propose_trade_pact', w, { realmId: realm.id, actorId: monarch.id }).ok
    ) {
      const res = RealmDiplomacyEngine.signTradePact(realm.id, other.id, w, false);
      if (res.success) {
        recordBehaviorChannel(monarch, 'conciliatory', false, w);
        appendToLedger(w, {
          id: nextDeterministicId(w, 'hist_ai_pact'),
          category: 'Diplomacy',
          title: `Trade Pact: ${realm.name} & ${other.name}`,
          description: res.summary,
          primaryActorId: monarch.id,
          secondaryActorId: other.rulerId,
          realmId: realm.id,
          rootCauseTag: 'diplomacy',
          sourceSystem: 'ai_autonomy',
          tags: ['trade', 'ai_decision'],
        });
        diplomaticActionsTaken++;
        continue;
      }
    }

    // (c) Sign Non-Aggression Pact when war-exhausted or facing high AE
    if (
      !isAllied &&
      !isRival &&
      !RealmDiplomacyEngine.isUnderTruce(realm.id, other.id, w) &&
      rel >= -5 &&
      (aeOnUs >= 22 || (realm.warExhaustion || 0) >= 20)
    ) {
      const res = RealmDiplomacyEngine.signNonAggressionPact(realm.id, other.id, w, false);
      if (res.success) {
        diplomaticActionsTaken++;
        continue;
      }
    }

    // (d) Send diplomatic envoy to calm AE or warm promising partners
    if (
      !isAtWar &&
      !isRival &&
      (aeOnUs >= 25 || (rel >= 8 && rel < 42 && currentAllies < maxAllies)) &&
      (realm.treasury || 0) > minReserve + 60 &&
      worldRand(w, 'ai_diplo', `${realm.id}_${other.id}`, 'envoy') < 0.25 &&
      checkVerbInvariants('send_royal_envoy', w, { realmId: realm.id, actorId: monarch.id }).ok
    ) {
      const res = RealmDiplomacyEngine.sendDiplomaticEnvoy(realm.id, other.id, w);
      if (res.success) {
        recordBehaviorChannel(monarch, 'conciliatory', false, w);
        diplomaticActionsTaken++;
        continue;
      }
    }

    // (e) Subsidize hard-pressed allies at war
    if (
      isAllied &&
      !isAtWar &&
      isRealmAtWar(other.id, ctx) &&
      (realm.treasury || 0) > minReserve + 180 &&
      (other.treasury || 0) < 100
    ) {
      const gift = Math.min(80, Math.round(((realm.treasury || 0) - minReserve) * 0.25));
      if (gift >= 30 && RealmDiplomacyEngine.sendForeignSubsidy(realm.id, other.id, gift, w).success) {
        diplomaticActionsTaken++;
        continue;
      }
    }

    // (f) Declare or end rivalry based on D4 grudge + D1 aggression bias
    if (
      !isAllied &&
      !isRival &&
      (rel <= -52 || (grudge >= 0.6 && aggressionBias >= 0.1)) &&
      checkVerbInvariants('denounce_rival_crown', w, { realmId: realm.id, actorId: monarch.id }).ok
    ) {
      if (RealmDiplomacyEngine.declareRivalry(realm.id, other.id, w).success) {
        recordBehaviorChannel(monarch, 'aggressive', false, w);
        appendToLedger(w, {
          id: nextDeterministicId(w, 'hist_ai_rival'),
          category: 'Diplomacy',
          title: `Rivalry Declared: ${realm.name} vs ${other.name}`,
          description: `${realm.name} formally named ${other.name} a strategic rival amid deteriorating relations (${rel}) and remembered grievances.`,
          primaryActorId: monarch.id,
          secondaryActorId: other.rulerId,
          realmId: realm.id,
          rootCauseTag: 'coercion',
          sourceSystem: 'ai_autonomy',
          tags: ['diplomacy', 'feud', 'ai_decision'],
        });
        diplomaticActionsTaken++;
        continue;
      }
    } else if (isRival && !isAtWar && rel >= 18 && grudge < 0.2) {
      if (RealmDiplomacyEngine.endRivalry(realm.id, other.id, w).success) {
        recordBehaviorChannel(monarch, 'conciliatory', false, w);
        diplomaticActionsTaken++;
        continue;
      }
    }

    // (g) Strong aggressive realms demand tribute from much smaller, hostile neighbors
    if (
      !isAtWar &&
      !isAllied &&
      myBurgs.length >= Math.max(4, otherBurgs.length * 2.2) &&
      (aggressionBias >= 0.2 || memory.persona.martial >= 0.65) &&
      rel <= -25 &&
      worldRand(w, 'ai_diplo', `${realm.id}_${other.id}`, 'tribute') < 0.14
    ) {
      const res = RealmDiplomacyEngine.demandTribute(realm.id, other.id, w);
      if (res.success) {
        recordBehaviorChannel(monarch, 'extractive', false, w);
        diplomaticActionsTaken++;
      }
    }
  }

  // 2. Tributary Dynamic Independence Push:
  // Oppressed tributaries pushed by suzerain tyranny, weakening bondage leverage, or coalition backing declare defiance.
  if (realm.suzerainRealmId && !isAtWar) {
    const suzerain = ctx.idx.realmById.get(realm.suzerainRealmId);
    const suzRel = RealmDiplomacyEngine.getRealmRelation(realm.id, realm.suzerainRealmId, w);
    const backedByCoalition = (w.coalitions || []).some(
      (c) => c.targetRealmId === realm.suzerainRealmId && c.memberRealmIds.length >= 2
    );
    const suzTyranny = suzerain?.tyranny || 0;
    const bondageScore = realm.tributaryBondageScore ?? 55;
    const tyrannyPressure = realm.tributaryTyrannyPressure ?? 0;
    const tyrannyTriggered = suzTyranny >= 45 || tyrannyPressure >= 60;
    const weakGrip = bondageScore <= 38;
    const revoltChance =
      (weakGrip ? 0.24 : 0.06) +
      (tyrannyTriggered ? 0.14 : 0) +
      (backedByCoalition ? 0.12 : 0) +
      (suzRel <= -40 ? 0.08 : 0);
    if (
      suzerain &&
      (backedByCoalition || tyrannyTriggered || weakGrip || suzRel <= -40) &&
      worldRand(w, 'ai_diplo', realm.id, 'tributary_revolt') < Math.min(0.45, revoltChance)
    ) {
      realm.suzerainRealmId = undefined;
      realm.tributaryUntilYear = undefined;
      realm.tributaryRatePct = undefined;
      realm.tributeStartedYear = undefined;
      realm.tributaryBondageScore = undefined;
      realm.tributaryWarScoreAtSubjugation = undefined;
      realm.tributaryTyrannyPressure = undefined;
      RealmDiplomacyEngine.adjustRealmRelation(realm.id, suzerain.id, -35, w);
      appendToLedger(w, {
        id: nextDeterministicId(w, 'hist_ai_trib_defy'),
        category: 'Diplomacy',
        title: `${realm.name} Defies Tributary Bond to ${suzerain.name}`,
        description: `Emboldened by ${
          tyrannyTriggered
            ? `${suzerain.name}'s escalating tyranny`
            : backedByCoalition
            ? 'rising coalition hostility'
            : weakGrip
            ? 'eroding war-score leverage'
            : 'longstanding grievances'
        }, ${realm.name} unilaterally suspended tribute to ${suzerain.name}.`,
        primaryActorId: monarch.id,
        secondaryActorId: suzerain.rulerId,
        realmId: realm.id,
        rootCauseTag: 'legitimacy',
        sourceSystem: 'ai_autonomy',
        tags: ['tributary', 'revolt', 'diplomacy', 'ai_decision'],
      });
    }
  }

  // 3. Activate Defensive Coalition Wars when a coalition outweighs its hegemonic target
  for (const col of w.coalitions || []) {
    if (!col.memberRealmIds.includes(realm.id)) continue;
    const target = ctx.idx.realmById.get(col.targetRealmId);
    if (!target || isAtWar || RealmDiplomacyEngine.isUnderTruce(realm.id, target.id, w)) continue;
    const coalitionBurgs = col.memberRealmIds.reduce(
      (sum, rid) => sum + (ctx.idx.burgsByRealm.get(rid)?.length || 0),
      0
    );
    const targetBurgs = Math.max(1, ctx.idx.burgsByRealm.get(target.id)?.length || 0);
    if (coalitionBurgs >= targetBurgs * 0.75 && worldRand(w, 'ai_coalition_war', realm.id, target.id) < 0.14) {
      RealmDiplomacyEngine.declareRivalry(realm.id, target.id, w);
      RealmDiplomacyEngine.adjustRealmRelation(realm.id, target.id, -25, w);
      const warRes = ClaimAndWarEngine.declareBorderWar(realm.id, target.id, w, { allowTruceBreak: true });
      appendToLedger(w, {
        id: nextDeterministicId(w, 'hist_ai_coalition_mob'),
        category: 'War & Conquest',
        title: warRes.won
          ? `Coalition War Launched Against ${target.name}`
          : `Coalition Mobilization Against ${target.name}`,
        description: `${realm.name} rallied ${col.memberRealmIds.length} coalition crowns against the hegemony of ${target.name}${warRes.won ? ', sparking open punitive war.' : ', severing truces and preparing punitive war.'}`,
        primaryActorId: monarch.id,
        secondaryActorId: target.rulerId,
        realmId: realm.id,
        rootCauseTag: 'diplomacy',
        sourceSystem: 'ai_autonomy',
        tags: ['coalition', 'war', 'diplomacy', 'ai_decision'],
        severity: 'major',
      });
      break;
    }
  }

  // 4. Activate Cross-Border Succession / Dynastic Claim Wars (and expire stale claims after 55 yrs)
  const curYear = w.currentYear || 1042;
  if (monarch.claims && monarch.claims.length > 0) {
    const remaining = [];
    for (const cl of monarch.claims) {
      if (cl.grantedYear && curYear - cl.grantedYear > 55 && !cl.isPressed) {
        appendToLedger(w, {
          id: nextDeterministicId(w, 'hist_claim_lapse'),
          category: 'Dynastic Drama',
          title: `Dynastic Claim Lapsed: ${monarch.name}`,
          description: `After more than half a century unpressed, ${monarch.name}'s claim on ${cl.holdingId} lapsed into history.`,
          primaryActorId: monarch.id,
          realmId: realm.id,
          rootCauseTag: 'succession',
          sourceSystem: 'ai_autonomy',
          tags: ['succession', 'dynasty', 'claim_lapsed'],
        });
        continue;
      }
      remaining.push(cl);
    }
    monarch.claims = remaining;
  }

  const foreignClaim = (monarch.claims || []).find((cl) => {
    if (cl.revokedByDecree) return false;
    const h = (w.holdings || []).find((x) => x.id === cl.holdingId);
    if (!h) return false;
    const targetBurg = ctx.idx.burgById.get(h.id.startsWith('holding_') ? h.id.slice('holding_'.length) : h.id);
    return Boolean(targetBurg && targetBurg.stateId && targetBurg.stateId !== realm.id);
  });
  if (foreignClaim && !isAtWar) {
    const h = (w.holdings || []).find((x) => x.id === foreignClaim.holdingId);
    const targetBurg = h ? ctx.idx.burgById.get(h.id.startsWith('holding_') ? h.id.slice('holding_'.length) : h.id) : undefined;
    const targetRealm = targetBurg ? ctx.idx.realmById.get(targetBurg.stateId) : undefined;
    const targetRuler = targetRealm?.rulerId ? ctx.idx.charById.get(targetRealm.rulerId) : undefined;
    const targetVulnerable = Boolean(
      targetRuler &&
        ((targetRuler.age || 30) < 16 ||
          targetRuler.isImprisoned ||
          targetRuler.statusTrait === 'Incapable' ||
          targetRuler.statusTrait === 'Infirm')
    );
    const pressChance = targetVulnerable ? 0.35 : 0.12;
    if (targetRealm && !RealmDiplomacyEngine.isUnderTruce(realm.id, targetRealm.id, w) && worldRand(w, 'ai_succ_claim', monarch.id, foreignClaim.holdingId) < pressChance) {
      foreignClaim.isPressed = true;
      RealmDiplomacyEngine.adjustRealmRelation(realm.id, targetRealm.id, -22, w);
      const claimWarRes = ClaimAndWarEngine.declareClaimantWar(monarch, foreignClaim, w, { warType: 'claim' });
      const titleLabel = h?.name || targetBurg?.name || targetRealm.name;
      appendToLedger(w, {
        id: nextDeterministicId(w, 'hist_ai_succ_claim'),
        category: claimWarRes.won ? 'War & Conquest' : 'Dynastic Drama',
        title: claimWarRes.won
          ? `Succession War: ${realm.name} Claims ${titleLabel}`
          : `Dynastic Claim Pressed: ${realm.name} vs ${targetRealm.name}`,
        description: `${monarch.name} pressed a cross-border claim to ${titleLabel}${targetVulnerable ? ' during a vulnerable regency' : ''}${claimWarRes.won ? `, launching war against ${targetRealm.name}.` : `, escalating succession tensions with ${targetRealm.name}.`}`,
        primaryActorId: monarch.id,
        secondaryActorId: targetRealm.rulerId,
        realmId: realm.id,
        rootCauseTag: 'succession',
        sourceSystem: 'ai_autonomy',
        tags: ['succession', 'dynasty', 'diplomacy', 'ai_decision', ...(claimWarRes.won ? ['war'] : [])],
      });
    }
  }

  // 4B. Activate Sacred / Schism Wars against rival-faith neighbors with deep enmity or active Interdict
  const sacredWarCooldownOk = ((realm as any).lastSacredWarYear ?? -999) + 20 <= curYear;
  if (!isAtWar && sacredWarCooldownOk) {
    const myRelId = realm.religionId || realm.religion;
    const isZealousOrPious =
      (monarch.personalityTraits || []).some((t) => /zeal|pious|fanatic|crusad|devout|wrath|ambit/i.test(String(t))) ||
      (monarch.piety || 0) >= 65;
    if (myRelId) {
      const myFaith = getBeliefSystem(w, myRelId);
      const faithTarget = (w.realms || []).find((o) => {
        if (o.id === realm.id) return false;
        const otherRelId = o.religionId || o.religion;
        if (!otherRelId || otherRelId === myRelId) return false;
        if (RealmDiplomacyEngine.isUnderTruce(realm.id, o.id, w)) return false;
        const relScore = RealmDiplomacyEngine.getRealmRelation(realm.id, o.id, w);
        const targetRuler = o.rulerId ? ctx.idx.charById.get(o.rulerId) : undefined;
        const hasSanction = Boolean(
          targetRuler?.isExcommunicated ||
            (o.interdictUntilYear && o.interdictUntilYear >= curYear)
        );
        return relScore <= -70 || (hasSanction && relScore <= -45);
      });
      if (faithTarget) {
        const otherFaith = getBeliefSystem(w, faithTarget.religionId || faithTarget.religion || '');
        const sacredChance = isZealousOrPious ? 0.035 : 0.012;
        if (worldRand(w, 'ai_sacred_war', realm.id, `${faithTarget.id}_${curYear}`) < sacredChance) {
          RealmDiplomacyEngine.adjustRealmRelation(realm.id, faithTarget.id, -18, w);
          const sacredRes = ClaimAndWarEngine.declareBorderWar(realm.id, faithTarget.id, w, { allowTruceBreak: false });
          if (sacredRes.won) {
            (realm as any).lastSacredWarYear = curYear;
            appendToLedger(w, {
              id: nextDeterministicId(w, 'hist_ai_sacred_war'),
              category: 'War & Conquest',
              title: `Sacred War: ${realm.name} vs ${faithTarget.name}`,
              description: `Driven by generations of doctrinal hostility between ${myFaith?.name || 'the state creed'} and ${otherFaith?.name || 'rival rites'}, ${monarch.name} proclaimed a sacred campaign against ${faithTarget.name}.`,
              primaryActorId: monarch.id,
              secondaryActorId: faithTarget.rulerId,
              realmId: realm.id,
              rootCauseTag: 'faith',
              sourceSystem: 'ai_autonomy',
              tags: ['war', 'faith', 'sacred_war', 'schism', 'ai_decision'],
              severity: 'major',
            });
          }
        }
      }
    }
  }

  // 5. Soft-Power Border Burg Purchase for wealthy, peaceful mercantile/thrifty crowns
  if (!isAtWar && (realm.treasury || 0) >= 2400 && worldRand(w, 'ai_soft_buy', realm.id, String(curYear)) < 0.06) {
    const cashPoorNeighbor = (w.realms || []).find(
      (o) =>
        o.id !== realm.id &&
        (o.treasury || 0) < 120 &&
        (realm.diplomaticRelations?.[o.id] ?? 0) >= 10 &&
        (ctx.idx.burgsByRealm.get(o.id)?.length || 0) >= 3
    );
    const saleBurg = cashPoorNeighbor
      ? (ctx.idx.burgsByRealm.get(cashPoorNeighbor.id) || []).find((b) => !b.isCapital && b.id !== cashPoorNeighbor.capitalBurgId && (b.developmentLevel || 20) <= 35)
      : undefined;
    if (cashPoorNeighbor && saleBurg) {
      const price = Math.round(650 + (saleBurg.developmentLevel || 20) * 18);
      if (
        (realm.treasury || 0) >= price + 800 &&
        checkVerbInvariants('purchase_border_charter', w, {
          realmId: realm.id,
          actorId: monarch.id,
          goldCost: price,
        }).ok
      ) {
        realm.treasury = Math.round(((realm.treasury || 0) - price) * 10) / 10;
        recordRealmBudgetExtra(realm, w, 'diplomacyAndPatronage', price);
        cashPoorNeighbor.treasury = Math.round(((cashPoorNeighbor.treasury || 0) + price) * 10) / 10;
        recordRealmBudgetExtra(cashPoorNeighbor, w, 'scutageAndAidsIncome', price);
        saleBurg.stateId = realm.id;
        appendToLedger(w, {
          id: nextDeterministicId(w, 'hist_soft_buy'),
          category: 'Diplomacy',
          title: `Border Charter Sold: ${saleBurg.name} to ${realm.name}`,
          description: `Cash-strapped ${cashPoorNeighbor.name} sold the charter of ${saleBurg.name} to ${realm.name} for ${price}g in a peaceful territorial pact.`,
          primaryActorId: monarch.id,
          secondaryActorId: cashPoorNeighbor.rulerId,
          realmId: realm.id,
          rootCauseTag: 'diplomacy',
          sourceSystem: 'ai_autonomy',
          tags: ['diplomacy', 'purchase', 'border_transfer'],
        });
      }
    }
  }

  // 6. Active Crown & Rebel-Faction Dynamics for Civilian / Non-Noble Rebellions
  const civWars = (w.activeWars || []).filter((aw) => {
    const anyAw = aw as { isCivilianRebellion?: boolean; warType?: string };
    return (
      aw.defenderRealmId === realm.id &&
      (anyAw.isCivilianRebellion === true ||
        anyAw.warType === 'popular_revolt' ||
        anyAw.warType === 'republic_charter')
    );
  });
  for (const cw of civWars) {
    if (worldRand(w, 'ai_civ_reb_act', cw.id, String(curYear)) >= 0.45) continue;
    const traits = monarch.personalityTraits || [];
    const prefersMercy = traits.some((t) => /compassion|generous|just|forgiv|temperate/i.test(String(t)));
    const prefersIntrigue = traits.some((t) => /deceit|cunning|schem|paranoid|greedy/i.test(String(t)));
    const measure =
      prefersMercy && (realm.treasury || 0) >= 80
        ? 'grain_concessions'
        : prefersIntrigue && (realm.treasury || 0) >= 60
        ? 'coopt_ringleaders'
        : 'show_of_force';
    applyCivilianRebellionMeasure(w, cw.id, measure);
    // Rare chance disaffected veterans rally to drill a stubborn uprising
    if (
      (cw.monthsActive || 0) >= 12 &&
      worldRand(w, 'ai_civ_reb_vet', cw.id, String(curYear)) < 0.14
    ) {
      applyCivilianRebellionMeasure(w, cw.id, 'embed_veterans');
    }
    break;
  }
}

// ============================================================================
// MODULE 9B: FAITH TABOO → TRADE CHOKING, SMUGGLING TRIALS & FAITH FRICTION
// ============================================================================

export function stepFaithTradeAndTabooFriction(realm: Realm, w: WorldState, ctx: AITickContext): void {
  if (isPlayerControlledRealm(w, realm) || realm.lockedFromAutoSim) return;
  const relId = realm.religionId || realm.religion;
  if (!relId) return;
  const bs = getBeliefSystem(w, relId);
  const forbidden = (bs?.material?.forbiddenGoods || []).map((g) => String(g).toLowerCase()).filter(Boolean);
  if (forbidden.length === 0) return;

  const uCtx = ctx.utilityByRealm?.get(realm.id);
  const seizureChance = uCtx?.needsLegitimacy ? 0.13 : 0.10;
  const realmBurgs = ctx.idx.burgsByRealm.get(realm.id) || [];
  for (const b of realmBurgs) {
    const mkt = ctx.marketsByBurg.get(b.id);
    if (!mkt?.markets) continue;
    for (const [goodName, cm] of Object.entries(mkt.markets)) {
      const lower = goodName.toLowerCase();
      if (!forbidden.some((fg) => lower.includes(fg) || fg.includes(lower))) continue;
      if ((cm.stockpile || 0) <= 0.5) continue;
      // Religious prohibition raises contraband friction & price premium while throttling throughput
      cm.currentPrice = Math.round(Math.min(cm.basePrice * 2.4, cm.currentPrice * 1.06) * 100) / 100;
      if (worldRand(w, 'faith_taboo', b.id, goodName) < seizureChance) {
        // Real Contraband Seizure: deduct actual supply & spike black-market premium (+15% to +35%)
        const seizedUnits = Math.max(0.5, Math.round((cm.stockpile || 0) * 0.28 * 10) / 10);
        cm.stockpile = Math.max(0, Math.round(((cm.stockpile || 0) - seizedUnits) * 10) / 10);
        cm.currentPrice = Math.round(Math.min(cm.basePrice * 2.8, cm.currentPrice * 1.24) * 100) / 100;
        const clergy = w.estatesByRealm?.[realm.id]?.estates?.Clergy;
        if (clergy) clergy.loyalty = Math.max(0, Math.min(100, Math.round((clergy.loyalty - 2) * 10) / 10));
        appendToLedger(w, {
          id: nextDeterministicId(w, 'hist_ai_smuggle'),
          category: 'Justice & Trials',
          title: `Contraband Trial in ${b.name} (${goodName})`,
          description: `Ecclesiastical magistrates in ${b.name} seized ${seizedUnits} units of banned ${goodName} violating ${bs?.name || 'state faith'} taboos, driving black-market prices up to ${cm.currentPrice.toFixed(1)}g.`,
          primaryActorId: realm.rulerId,
          realmId: realm.id,
          rootCauseTag: 'faith',
          sourceSystem: 'ai_autonomy',
          tags: ['domain:religion', 'domain:economy', 'trial', 'smuggling', 'profane_commerce'],
        });
        // Erode ties & escalate Profane Commerce friction toward embargo/war with exporting neighbors
        for (const other of w.realms || []) {
          if (other.id === realm.id) continue;
          const otherRel = CultureEngine.getCompiledCulture(w, other.cultureId || other.culture);
          if ((otherRel?.specialtyGoods || []).some((sg) => sg.toLowerCase().includes(lower) || lower.includes(sg.toLowerCase()))) {
            RealmDiplomacyEngine.adjustRealmRelation(realm.id, other.id, -8, w);
            const relAfter = RealmDiplomacyEngine.getRealmRelation(realm.id, other.id, w);
            if (relAfter <= -45 && !isRealmAtWar(realm.id, ctx) && !RealmDiplomacyEngine.isUnderTruce(realm.id, other.id, w) && worldRand(w, 'contraband_war', realm.id, other.id) < 0.12) {
              ClaimAndWarEngine.declareBorderWar(realm.id, other.id, w, { allowTruceBreak: false });
              appendToLedger(w, {
                id: nextDeterministicId(w, 'hist_contra_war'),
                category: 'War & Conquest',
                title: `Contraband War: ${realm.name} vs ${other.name}`,
                description: `Repeated seizures of forbidden ${goodName} shipments pushed ${realm.name} into open trade conflict with ${other.name}.`,
                primaryActorId: realm.rulerId,
                secondaryActorId: other.rulerId,
                realmId: realm.id,
                rootCauseTag: 'faith',
                sourceSystem: 'ai_autonomy',
                tags: ['war', 'faith', 'trade', 'profane_commerce'],
              });
            }
          }
        }
        return;
      }
    }
  }
}

// ============================================================================
// MODULE 10: AUTONOMOUS NAVAL STRATEGY & FLEET COMMISSIONING
// ============================================================================

export function stepAINavalStrategy(realm: Realm, w: WorldState, ctx: AITickContext): void {
  if (isPlayerControlledRealm(w, realm) || realm.lockedFromAutoSim) return;
  const realmBurgs = ctx.idx.burgsByRealm.get(realm.id) || [];
  const ports = realmBurgs
    .filter((b) => isCoastalPortBurg(b))
    .sort((a, b) => getBurgShipyardLevel(b) - getBurgShipyardLevel(a) || (b.population || 0) - (a.population || 0));
  if (ports.length === 0) return;

  const isAtWar = isRealmAtWar(realm.id, ctx);
  const uCtx = ctx.utilityByRealm?.get(realm.id);
  const minReserve = getScaledMinReserve(realm, isAtWar);
  const treasury = realm.treasury || 0;
  if (treasury < minReserve + 120) return;

  const realmFleets = (w.fleets || []).filter((f) => f.realmId === realm.id);
  const totalShips = realmFleets.reduce((sum, f) => sum + countTotalShips(f.ships), 0);
  const fleetWeightBonus = uCtx && uCtx.roiWeights.trade >= 1.25 ? 2 : uCtx?.needsDefense ? 2 : 0;
  const targetShips = Math.min(20, Math.max(3, ports.length * 2 + (isAtWar ? 4 : 0) + fleetWeightBonus));
  if (totalShips >= targetShips) return;

  const bestPort = ports[0];
  const shipClass = isAtWar || uCtx?.needsDefense ? 'carrack' : totalShips < 2 ? 'cog' : 'galley';
  const res = commissionShipsAtPort(w, realm.id, bestPort.id, shipClass, 1);
  if (res.success) {
    appendToLedger(w, {
      id: nextDeterministicId(w, 'hist_ai_fleet'),
      category: 'Diplomacy',
      title: `Keel Laid in ${bestPort.name}`,
      description: `${realm.name} commissioned a new ${shipClass} at ${bestPort.name} to expand its coastal fleet (${totalShips + 1}/${targetShips}).`,
      primaryActorId: realm.rulerId,
      realmId: realm.id,
      rootCauseTag: 'maritime',
      sourceSystem: 'ai_autonomy',
      tags: ['domain:naval', 'fleet', 'ai_decision'],
    });
  }
}

// ============================================================================
// MODULE 11: COGNITIVE, CAUSAL & CONSEQUENCE-DENSITY LOOP
// ============================================================================

export function stepAIConsequenceAndCognition(realm: Realm, w: WorldState, ctx: AITickContext): void {
  const monarch = getLivingMonarch(realm, ctx);
  const realmBurgs = ctx.idx.burgsByRealm.get(realm.id) || [];

  // 1. Update D5 5-channel labor & unmet-need vectors for every settlement
  let highestCrisisBurg: { burg: Burg; unrest: number; channel: 'subsistence' | 'extraction' | 'dignity' | 'autonomy' | 'fairness' } | null = null;
  for (const b of realmBurgs) {
    const need = stepSettlementLaborAndNeeds(b, realm, w);
    if (need && need.compositeUnrest >= 58) {
      if (!highestCrisisBurg || need.compositeUnrest > highestCrisisBurg.unrest) {
        highestCrisisBurg = { burg: b, unrest: need.compositeUnrest, channel: need.dominantChannel };
      }
    }
  }

  // 2. Register delayed causal ripples & blame assignment when a settlement enters crisis
  if (highestCrisisBurg && !isPlayerControlledRealm(w, realm) && !realm.lockedFromAutoSim) {
    const crisisTag = highestCrisisBurg.channel === 'subsistence' ? 'scarcity' : 'extraction';
    const existingPending = (w.pendingRipples || []).some(
      (r) => !r.applied && r.targetBurgId === highestCrisisBurg!.burg.id
    );
    if (!existingPending) {
      const evId = nextDeterministicId(w, 'hist_ai_crisis');
      appendToLedger(w, {
        id: evId,
        category: 'Dynastic Drama',
        title: `Growing ${highestCrisisBurg.channel[0].toUpperCase()}${highestCrisisBurg.channel.slice(1)} Pressure in ${highestCrisisBurg.burg.name}`,
        description: `Unrest in ${highestCrisisBurg.burg.name} reached ${Math.round(highestCrisisBurg.unrest)}, driven chiefly by ${highestCrisisBurg.channel} strain across the local populace.`,
        primaryActorId: monarch?.id,
        realmId: realm.id,
        rootCauseTag: crisisTag,
        sourceSystem: 'ai_autonomy',
        tags: ['ai_decision', 'unrest', crisisTag],
        severity: highestCrisisBurg.unrest >= 78 ? 'major' : 'notable',
      });
      registerEventRipples(w, evId, [
        {
          targetBurgId: highestCrisisBurg.burg.id,
          tag: crisisTag,
          channel: highestCrisisBurg.channel,
          delta: 0.25,
          delayMonths: 2,
        },
        {
          targetRealmId: realm.id,
          tag: 'legitimacy',
          channel: 'dignity',
          delta: 0.15,
          delayMonths: 4,
        },
      ]);
      if (monarch) {
        assignBlameForEvent(w, monarch, evId, 3);
      }
    }
  }

  // 3. D2 psycho-environment & D1 regulation + D6 affordances for sovereign and councilors
  if (monarch && !isPlayerControlledRealm(w, realm) && !realm.lockedFromAutoSim) {
    const capBurg = ctx.idx.burgById.get(realm.capitalBurgId) || realmBurgs[0];
    const envDelta = stepActorPsychoEnvironment(monarch, capBurg, w);
    if ((monarch.stress || 0) >= 60) {
      const reg = selectRegulationStrategy(
        monarch,
        Math.max(4, Math.abs(envDelta) + (monarch.stress || 0) * 0.04),
        w
      );
      monarch.stress = Math.max(0, Math.min(300, Math.round(((monarch.stress || 0) + reg.stressDelta) * 10) / 10));
    }
    // Probe structural affordances so high-stress rulers surface authentic behavioral channels
    const affordances = enumerateActorAffordances(monarch, capBurg, w, new Map());
    if (affordances.length > 0 && worldRand(w, 'ai_cogn', monarch.id, 'channel') < 0.2) {
      const top = affordances[0];
      if (
        top.kind === 'mint_assay' ||
        top.kind === 'toll_diversion' ||
        top.kind === 'granary_hoard' ||
        top.kind === 'debt_default_hedge'
      ) {
        recordBehaviorChannel(monarch, 'extractive', true, w);
      } else if (top.kind === 'embargo_contraband' || top.kind === 'cleric_simony') {
        recordBehaviorChannel(monarch, 'aggressive', true, w);
      } else {
        recordBehaviorChannel(monarch, 'cautious', true, w);
      }
    }
  }
}

// ============================================================================
// MODULE 12: FULL AUTONOMY AWAKENING GATE
// ============================================================================

const ALL_DEPTH_KEYS = [
  'disposition_engine',
  'psycho_environment',
  'causal_graph',
  'institutional_memory',
  'consequence_density',
  'affordance_generator',
  'narrative_editor',
] as const;

/**
 * Awakens all 7 procedural depth systems to LIVE mode for live gameplay worlds.
 * Respects explicit caller overrides (e.g. shadow isolation audits that pre-populate depthFlags
 * or set aiAutonomyAwakened = false).
 */
export function ensureAIAutonomyAwakened(w: WorldState): void {
  if (w.aiAutonomyAwakened === false) return;
  if (!w.depthFlags) {
    w.depthFlags = {
      disposition_engine: 'LIVE',
      psycho_environment: 'LIVE',
      causal_graph: 'LIVE',
      institutional_memory: 'LIVE',
      consequence_density: 'LIVE',
      affordance_generator: 'LIVE',
      narrative_editor: 'LIVE',
    };
    w.aiAutonomyAwakened = true;
    return;
  }
  // If any module is already explicitly set (OFF/SHADOW/LIVE by test/user preset), respect it.
  const anyExplicit = ALL_DEPTH_KEYS.some((k) => w.depthFlags?.[k] !== undefined);
  if (!anyExplicit) {
    for (const k of ALL_DEPTH_KEYS) {
      w.depthFlags[k] = 'LIVE';
    }
  }
  w.aiAutonomyAwakened = true;
}

// ============================================================================
// MAIN ORCHESTRATOR (ALL 12 FULLY AWAKENED SYSTEMS)
// ============================================================================

export function stepAIAutonomy(
  w: WorldState,
  options?: { idx?: WorldTickIndex; monthsDelta?: number; skipSyncLedger?: boolean }
): void {
  if (!w.realms || w.realms.length === 0) return;
  ensureAIAutonomyAwakened(w);

  const m = Math.max(1, w.month || 1);
  const monthsDelta = Math.max(1, options?.monthsDelta || 1);
  const ctx = buildAITickContext(w, options?.idx);

  for (let realmIdx = 0; realmIdx < w.realms.length; realmIdx++) {
    const realm = w.realms[realmIdx];
    const isPlayer = isPlayerControlledRealm(w, realm);

    // 1. Every Month: Warfare, tactics, mercenaries & cognitive/consequence pressure
    if (!isPlayer && !realm.lockedFromAutoSim) {
      stepAIWarfareMonthly(realm, w, ctx);
    }
    stepAIConsequenceAndCognition(realm, w, ctx);

    // 2. Quarterly Slice (staggered, or full sweep on multi-month fast-forward)
    if (monthsDelta >= 3 || m % 3 === realmIdx % 3) {
      if (!isPlayer && !realm.lockedFromAutoSim) {
        stepAIBudgetAndDebt(realm, w, ctx);
        stepAITradeAndEmbargoes(realm, w, ctx);
        stepAIEstatesManagement(realm, w, ctx);
        stepAICouncilTasks(realm, w, ctx);
        stepAIDiplomacyAndGrandStrategy(realm, w, ctx);
        stepAINavalStrategy(realm, w, ctx);
        stepFaithTradeAndTabooFriction(realm, w, ctx);
      }
      // Runs Crown rebuilds/upgrades for AI realms AND personal-treasury upgrades for AI vassals
      stepAISettlementDevelopment(realm, w, ctx);
    }

    // 3. Semi-Annual Slice (or full sweep on >= 6mo fast-forward)
    if (monthsDelta >= 6 || m % 6 === realmIdx % 6) {
      if (!isPlayer && !realm.lockedFromAutoSim) {
        stepAILifestylePerks(realm, w, ctx);
        stepAICouncilBills(realm, w, ctx);
        stepAIDynasticStatecraft(realm, w, ctx);
      }
    }
  }

  // Always drain due delayed ripples and ingest all emitted events into the immutable ledger
  stepPendingRipplesMonthly(w);
  if (!options?.skipSyncLedger) {
    syncLedgerFromHistory(w);
  }
}

export { calculateCharacterFeudalStanding, generateUniqueId };
