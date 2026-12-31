import { pushHistoricalEvent } from "./canonicalLedgerEngine";
import type { ActiveWar, Character, HistoricalEvent, Realm, WorldState } from '../types/world';

type EraModulatorId = NonNullable<WorldState['activeEraModulator']>['id'];

interface EraTemplate {
  id: EraModulatorId;
  name: string;
  foodMult: number;
  tradeMult: number;
  inflationDelta: number;
  plagueRiskMult: number;
  schismStrainMult: number;
  description: string;
}

const ERA_TEMPLATES: EraTemplate[] = [
  {
    id: 'agrarian_harvest_age',
    name: 'Age of Abundant Harvests',
    foodMult: 1.16,
    tradeMult: 1.08,
    inflationDelta: -0.02,
    plagueRiskMult: 0.75,
    schismStrainMult: 0.85,
    description: 'Long temperate summers swell royal granaries, lowering bread prices and calming urban unrest.',
  },
  {
    id: 'golden_maritime_boom',
    name: 'Golden Maritime Boom',
    foodMult: 1.08,
    tradeMult: 1.32,
    inflationDelta: 0.02,
    plagueRiskMult: 0.72,
    schismStrainMult: 0.82,
    description: 'Favorable trade winds and bustling port charters flood merchant houses and harbor customs with silver.',
  },
  {
    id: 'silver_inflation_glut',
    name: 'Silver Inflation Glut',
    foodMult: 1.04,
    tradeMult: 1.18,
    inflationDelta: 0.16,
    plagueRiskMult: 0.85,
    schismStrainMult: 1.0,
    description: 'Fresh bullion veins drive rapid mint expansion, enriching merchants while eroding fixed crown stipends.',
  },
  {
    id: 'little_ice_age',
    name: 'The Little Ice Age',
    foodMult: 0.84,
    tradeMult: 0.92,
    inflationDelta: 0.05,
    plagueRiskMult: 1.15,
    schismStrainMult: 1.15,
    description: 'Shortened growing seasons and harsh frosts tighten grain margins and test realm relief coffers.',
  },
  {
    id: 'great_pestilence',
    name: 'Shadows of Great Pestilence',
    foodMult: 0.95,
    tradeMult: 0.78,
    inflationDelta: 0.04,
    plagueRiskMult: 1.75,
    schismStrainMult: 1.35,
    description: 'Recurring harbor fevers slow caravan traffic and sharpen penitential fervor across walled cities.',
  },
  {
    id: 'schismatic_reformation',
    name: 'Era of Schismatic Ferment',
    foodMult: 1.03,
    tradeMult: 1.02,
    inflationDelta: 0.0,
    plagueRiskMult: 0.95,
    schismStrainMult: 1.75,
    description: 'Rival preachers, pamphlets, and synods challenge established hierarchies across neighboring crowns.',
  },
];

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
}

function pickNextEraTemplate(world: WorldState, year: number): EraTemplate {
  const prevId = world.activeEraModulator?.id;
  const candidates = ERA_TEMPLATES.filter((t) => t.id !== prevId);
  const idx = Math.floor(hashStr(`${world.settings?.seed || 'w'}_era_${year}`) * candidates.length);
  return candidates[idx] || ERA_TEMPLATES[0];
}

/**
 * Ensures the world always carries a dynamic macro-era modulator and rolls a fresh catalyst every 8–12 years.
 * Also applies a mild baseline agricultural cushion so every run doesn't converge on identical Year-10 bread riots.
 */
export function stepEraModulator(
  world: WorldState,
  year: number,
  outEvents?: HistoricalEvent[]
): void {
  if (!world.activeEraModulator || year > world.activeEraModulator.endYear) {
    if (world.activeEraModulator) {
      if (!world.eraModulatorHistory) world.eraModulatorHistory = [];
      world.eraModulatorHistory.push({
        id: world.activeEraModulator.id,
        name: world.activeEraModulator.name,
        startYear: world.activeEraModulator.startYear,
        endYear: world.activeEraModulator.endYear,
        description: world.activeEraModulator.description,
      });
    }
    const tpl = pickNextEraTemplate(world, year);
    const dur = 8 + Math.floor(hashStr(`${world.settings?.seed || 'w'}_eradur_${year}`) * 5);
    world.activeEraModulator = {
      ...tpl,
      startYear: year,
      endYear: year + dur,
    };
    const ev: HistoricalEvent = {
      id: `hist_era_mod_${year}_${tpl.id}`,
      year,
      title: `New Continental Tide: ${tpl.name}`,
      category: tpl.id === 'schismatic_reformation' ? 'Religious Schism' : tpl.id === 'great_pestilence' ? 'Great Cataclysm' : 'Diplomacy',
      description: `${tpl.description} (Expected span: ${year}–${year + dur} AC).`,
      rootCauseTag: 'era_modulator',
    };
    if (outEvents) outEvents.push(ev);
    else {
      if (!world.history) world.history = [];
      pushHistoricalEvent(world, ev);
    }
  }

  const mod = world.activeEraModulator;
  // 1. Apply food cushion / frost pressure to burgs (prevents universal Year-10 bread riot convergence)
  for (const b of world.burgs || []) {
    const baselineCushion = 0.08;
    const deltaReserve = (mod.foodMult - 1.0) * 1.4 + baselineCushion;
    if (b.monthsOfFoodReserves !== undefined) {
      b.monthsOfFoodReserves = Math.max(0.2, Math.min(18, b.monthsOfFoodReserves + deltaReserve));
    }
    if (mod.foodMult >= 1.05 && b.foodSecurity === 'RATIONED' && (b.monthsOfFoodReserves ?? 3) >= 2.5) {
      b.foodSecurity = 'SECURE';
    }
    if (mod.foodMult >= 1.04 && b.standardOfLiving !== undefined && b.standardOfLiving < 1.15) {
      b.standardOfLiving = Math.min(1.8, b.standardOfLiving + 0.03);
    }
  }

  // 2. Apply trade boom / pestilence slump to realm treasuries (ledger-logged, 0.1g precision)
  for (const r of world.realms || []) {
    const tradeSwing = Math.round((mod.tradeMult - 1.0) * 28);
    if (tradeSwing !== 0) {
      const prevTreasury = Math.round((r.treasury || 0) * 10) / 10;
      const nextTreasury = Math.max(0, Math.round((prevTreasury + tradeSwing) * 10) / 10);
      const actualDelta = Math.round((nextTreasury - prevTreasury) * 10) / 10;
      r.treasury = nextTreasury;
      if (actualDelta !== 0 && r.budget) {
        if (!r.budget.pendingCycleTotals) r.budget.pendingCycleTotals = {};
        if (actualDelta > 0) {
          r.budget.pendingCycleTotals.customsTariffs =
            Math.round(((r.budget.pendingCycleTotals.customsTariffs || 0) + actualDelta) * 10) / 10;
          r.budget.financialJournal = r.budget.financialJournal || [];
          r.budget.financialJournal.push({
            id: `je_era_${year}_${r.id}_trade`,
            year,
            month: world.month || 1,
            statementScope: 'Operating',
            debitAccount: 'Crown Fisc Cash Vault',
            creditAccount: 'Trade Node Customs Revenue',
            amount: actualDelta,
            memo: `Macro-era trade tailwind (${mod.name})`,
            counterparty: 'Continental Trade',
          });
        } else {
          const loss = Math.abs(actualDelta);
          r.budget.pendingCycleTotals.administrationAndJustice =
            Math.round(((r.budget.pendingCycleTotals.administrationAndJustice || 0) + loss) * 10) / 10;
          r.budget.financialJournal = r.budget.financialJournal || [];
          r.budget.financialJournal.push({
            id: `je_era_${year}_${r.id}_slump`,
            year,
            month: world.month || 1,
            statementScope: 'Operating',
            debitAccount: 'Chancery, Diplomacy & Patronage Expense',
            creditAccount: 'Crown Fisc Cash Vault',
            amount: loss,
            memo: `Macro-era trade contraction (${mod.name})`,
            counterparty: 'Continental Trade',
          });
        }
      }
    }
    if (mod.inflationDelta >= 0.10 && r.budget?.domesticDebtOwed) {
      // Silver glut eases nominal debt pressure slightly — log the real liability reduction
      const prevDebt = Math.round(r.budget.domesticDebtOwed * 10) / 10;
      const nextDebt = Math.max(0, Math.round(prevDebt * 0.96 * 10) / 10);
      const haircut = Math.round((prevDebt - nextDebt) * 10) / 10;
      r.budget.domesticDebtOwed = nextDebt;
      if (haircut > 0) {
        r.budget.financialJournal = r.budget.financialJournal || [];
        r.budget.financialJournal.push({
          id: `je_era_${year}_${r.id}_debt`,
          year,
          month: world.month || 1,
          statementScope: 'Balance Sheet',
          debitAccount: 'Domestic Crown Bonds Payable',
          creditAccount: 'Bullion Inflation Debt Relief Gain',
          amount: haircut,
          memo: `Real debt erosion during ${mod.name} (4% nominal relief)`,
          counterparty: 'Domestic Bondholders',
        });
      }
    }
  }

  // 3. Apply Schismatic Ferment strain across living belief systems
  if (mod.schismStrainMult > 1.2) {
    for (const rel of world.religions || []) {
      const bs = rel.beliefSystem;
      if (!bs) continue;
      bs.internalStrain = Math.min(1, Math.round((bs.internalStrain + 0.015 * (mod.schismStrainMult - 1.0)) * 100) / 100);
    }
  }
}

/**
 * Launches a formal Succession War when a Great Council rejects a foreign Personal Union claim
 * on an heirless throne, turning static claims into dynamic multi-kingdom conflicts.
 */
export function launchSuccessionWarIfEligible(
  world: WorldState,
  originRealm: Realm,
  foreignRealm: Realm,
  spurnedMonarch: Character,
  domesticClaimant: Character,
  outEvents: HistoricalEvent[]
): boolean {
  if (!world.activeWars) world.activeWars = [];
  const alreadyAtWar = world.activeWars.some(
    (w) =>
      (w.attackerRealmId === foreignRealm.id && w.defenderRealmId === originRealm.id) ||
      (w.attackerRealmId === originRealm.id && w.defenderRealmId === foreignRealm.id)
  );
  if (alreadyAtWar || world.activeWars.length >= 10) return false;

  const targetHoldings = (world.burgs || [])
    .filter((b) => b.stateId === originRealm.id && b.isCapital)
    .map((b) => b.id);

  const warId = `war_succ_${world.currentYear}_${originRealm.id}_${foreignRealm.id}`;
  const war: ActiveWar = {
    id: warId,
    attackerRealmId: foreignRealm.id,
    defenderRealmId: originRealm.id,
    attackerLeaderId: spurnedMonarch.id,
    defenderLeaderId: domesticClaimant.id,
    casusBelli: `War of the ${originRealm.name} Succession`,
    targetHoldingIds: targetHoldings,
    warScore: 0,
    monthsActive: 0,
    battlesFought: 0,
    battleLog: [],
    startYear: world.currentYear || 1042,
    isSuccessionWar: true,
  } as ActiveWar;

  world.activeWars.push(war);
  outEvents.push({
    id: `hist_succ_war_${world.currentYear}_${originRealm.id}`,
    year: world.currentYear || 1042,
    title: `War of the ${originRealm.name} Succession Declared`,
    category: 'War & Conquest',
    description: `Rejecting the council's choice of ${domesticClaimant.name}, ${spurnedMonarch.name} of ${foreignRealm.name} mobilized royal banners to claim the vacant throne of ${originRealm.name} by force.`,
    primaryActorId: spurnedMonarch.id,
    secondaryActorId: domesticClaimant.id,
    realmId: originRealm.id,
    rootCauseTag: 'succession_war',
  });
  return true;
}
