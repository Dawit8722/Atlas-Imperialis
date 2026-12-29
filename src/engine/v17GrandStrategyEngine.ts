import {
  AllianceType,
  TitleTier,
  WorldState,
  Character,
  Holding,
  Province,
  Claim,
  Epidemic,
  CadetHouse,
  CourtPosition,
  OrganicGravitas,
  CrimeRecord,
  CrimeType,
  PunishmentType,
  OpinionMod,
  Favor,
  Faction,
  RealmLaws,
  Realm,
  RealmState,
  ForeignNation,
  PsychologicalState,
  TerrainType,
  AccessLevel,
  EstateType,
  HistoricalEvent,
  WarChronicleData,
  V17Secret,
  DeathCategory,
  DiplomaticProposal,
  DiplomaticProposalKind,
} from '../types/world';
import { counterUnit, getDepthFlag, worldRand } from './proceduralDepthCore';
import {
  adjudicateTrialWithTraitsAndDice,
  areHousesInFeud,
  checkMarriageLegality,
  distributeInheritanceTreasury,
  evaluateMarriageHindrance,
  inferDeathCategory,
  isLandedNobleCharacter,
  pickContextualDeathCause,
  registerHouseFeud,
  resolveMinorAppropriateCharge,
  routeCrimeToCourt,
  stepAutonomousJustice,
  stepHouseFeudsMonthly,
} from './deathAndJusticeEngine';
import {
  generateOrganicCharacterSecret,
  generateOrganicHookReason,
  isCharacterPregnant,
} from './organicSecretsEngine';
import { CouncilOffice, getLocalizedCouncilTitle } from './childhoodAndCouncilEngine';
import {
  WorldNameRegistry,
  generateCultureAwareFirstName,
  generateCultureAwareHouseName,
  generateHouseMotto,
  formatCharacterWithHouseSafe,
  pluralizeTroopCount,
  sanitizeHouseName,
} from './namingEngine';
import { PRNG } from '../utils/proceduralNoise';
import { CRIME_BY_ID, createCrimeRecord, getCrimeDefinition } from './crimeCatalog';
import { shouldReportScopedEvent } from './eventScope';
import { ensureBurgTaverns, stepCharacterTavernSocialMonthly } from './tavernEngine';
import {
  V17_TRAIT_DB,
  getHookMultiplier,
  computeV17StatModifier,
  computeAIStrategyWeight,
  computeDispositionModifiers,
  syncCharacterTraits,
  isTraitCompatibleWith,
  grantCharacterTrait,
  V17Stat,
} from './v17TraitDB';
import {
  buildRoyalLineageLookup,
  deriveAIArchetype,
  getGovernmentProfile,
  getRealmSovereignRank,
  isCharacterRoyalLineage,
  stripRealmPrefix,
  getCharacterRankTitle,
  getTitleTierRank,
  getLowerTitleTier,
  getHeirStyleForRealm,
  getSubordinateVassalStyle,
  getChildRoleForParents,
} from './fantasyTables';
import { FlowEconomyEngine } from './flowEconomyEngine';
import { CarryingCapacityEngine } from './carryingCapacityEngine';
import { ReligionEngine } from './religion/religionEngine';
import { CultureEngine } from './culture/cultureEngine';
import { stepCultureEvolutionQuarterly } from './culture/cultureEvolutionEngine';
import { ensureSacredRelicsAndOrders, stepReligionDynamicsQuarterly } from './religion/religionDynamicsEngine';
import {
  computeHouseProfile,
  evaluateAllianceNegotiation,
  evaluateBilateralConsent,
  evaluateMarriageProspect,
  seedBeginningHouseAncestralClaims,
} from './houseEngine';
import {
  buildUsedHeraldrySet,
  generateUniqueHouseHeraldry,
  differenceCadetHouseArms,
  promoteHeirArmsToHead,
  cloneCoatOfArmsData,
  canBestowBanner,
  canFoundCadetBranch,
  getCharacterIndividualPowerbase,
  isNobleOrigin,
  syncWorldBanners,
} from '../utils/heraldryBridge';
import { syncLedgerFromHistory } from './canonicalLedgerEngine';
import {
  buildArmyRegiments,
  resolveTacticalFieldBattle,
  SiegeAndPeaceEngine,
  computeArmyDiscipline,
  applyWarConductAndPopulationCasualties,
  getCastleFortificationTier,
  isBlockingFortifiedSettlement,
  computeRequiredSiegeForce,
  SIEGE_GARRISON_MIN_RATIO,
  recomputeWarScores,
  clearOccupationForBelligerents,
  sanitizeWarsArmiesAndOccupations,
  evaluateSettlementWarValue,
  applySettlementPeaceConsequences,
  ensureMercenaryCompaniesInitialized,
  stepMercenaryCompaniesMonthly,
} from './warfareEngine';
import {
  ensureEconomy,
  ensureRealmBudget,
  processDebtLeverageAndDefaults,
  takeBankLoan,
  takeDomesticRealmLoan,
  debaseCurrency,
  recordRealmBudgetExtra,
  recordRealmJournalEntry,
} from './economyEngine';
import { ensureGovernanceInitialized, generateGovernmentRealmLaws, stepGovernanceSystem } from './governanceEngine';
import { stepClimateEpochAndCataclysms, stepNaturalWorldEvents } from './naturalEventsEngine';
import { launchSuccessionWarIfEligible } from './eraModulatorEngine';
import {
  getMonarchBorrowDebaseMult,
  getMonarchPersonality,
  getMonarchWarAppetite,
} from './monarchPersonality';
import {
  autoEnfeoffExcessHoldings,
  calculateCharacterFeudalStanding,
  calculateDemesneLimit,
  computeCountyPopulation,
  computeFiscalMenAtArmsCap,
  decideAutomaticSubjugationOrTributary,
  ensureDynastyOnTitleGrant,
  establishTributaryTreaty,
  hasEqualMartialGenderLaw,
  recalculateFeudalDemesne,
  reconcileFeudalHierarchy,
  setRealmTruce,
  subjugateDefeatedRealm,
  transferCountySovereignty,
  transferHoldingSovereignty,
  evaluateCapitalTransferEligibility,
  adjustRealmWarExhaustion,
  snapshotBurgStateOwnership,
  collectTransferredBurgs,
  formatTransferredSettlementsSummary,
} from './feudalEngine';
import {
  ensureAncientKingdomsInitialized,
  seedDeJureClaimsFromAncientKingdoms,
} from './ancientTitlesEngine';
import { cloneWorldState } from '../utils/cloneWorldState';
import {
  computeArmyMarchPath,
  getArmyPositionAtProgress,
  reverseArmyWaypoints,
  calculateNavalCharterCost,
} from './armyPathfinding';
import {
  applyWarDevastationToBurg,
  stepConstructionQueues,
} from './settlementDevelopmentEngine';
import {
  getFriendlyNavalEscortBonus,
  stepNavalOperations,
} from './navalEngine';
import {
  pickSmartBattleTactic,
  getActiveArmyCommander,
  getHealthCombatEffects,
  resolveBattleRoundWithDice,
  resolvePostBattleCharacterEvolution,
} from './battleStrategy';
import type {
  ActiveWar,
  Army,
  BattleTactic,
  CasusBelliEntry,
  RecentBattleMarker,
  WarBattleRecord,
  WarPeaceTerms,
} from '../types/warfare';
import {
  TradeNodeEngine,
  EstatesEngine,
  AggressiveExpansionEngine,
  LifestylePerksEngine,
} from './grandStatecraftEngine';
import { recordCharacterMemory, maybeAwardEpithet, ensureCharacterPassions, alignTitleToGender } from './personalityEngine';
import { maybeGenerateEmergentHighSaga } from './storyGenerator';
import { buildWorldIndex, type WorldTickIndex } from '../utils/worldIndex';
import { ensureLifestyleAndTechInitialized, stepTechnologyAndDiffusion } from './techEngine';
import { getRealmEffectiveMasteries } from './lifestyleEngine';
import { stepAIAutonomy } from './aiAutonomyEngine';
import { rollDiceCheck, rollOpposedBattleDice2d10, statToDiceModifier } from './diceEngine';
import { assignBlameForEvent, recordCausalEdge } from './causalGraphEngine';
import {
  computeDecayedGrudgeScore,
  getOrCreateRealmMemory,
  updateRealmPersonaEMA,
} from './institutionalMemoryEngine';
import {
  computeAnnualPrestigeDelta,
  computeAnnualPrestigeNetDelta,
  computeCharacterInfluence,
  getArchetypeBehavioralProfile,
  getCharacterTraitAwareStressRelief,
  getPrestigeRank,
  getStatusTraitMechanics,
} from './characterStandingEngine';
import {
  applyEventAppraisal,
  computePairwiseChemistry,
  evaluateDispositionBias,
  recordBehaviorChannel,
  selectRegulationStrategy,
} from './dispositionEngine';
import { stepActorPsychoEnvironment } from './psychoEnvironmentEngine';
import { sampleStructuralSecret } from './affordanceGenerator';
import { registerDopplerWave, registerEventRipples, stepPendingRipplesMonthly } from './consequenceDensityEngine';
export { evaluateBilateralConsent };
// ============================================================================
// 1. STATS, MATH & SAFE ID HELPERS
// ============================================================================

import { makeUniqueId } from '../utils/uniqueId';
export function generateUniqueId(prefix: string): string {
  return makeUniqueId(prefix);
}

export function getTerrainTravelModifier(terrain: TerrainType): number {
  switch (terrain) {
    case 'Plains': return 1.0;
    case 'Forest': return 1.3;
    case 'Mountains': return 1.8;
    case 'Coastal': return 1.1;
  }
}

export function collectAllCharacterTraits(char: Character): string[] {
  return Array.from(
    new Set([
      ...(char.v17Traits || []),
      ...(char.personalityTraits || []),
      ...(char.congenitalTraits || []),
      ...(char.physicalHealthTraits || []),
      ...(char.commanderTraits || []),
      ...(char.lifestyleTraits || []),
      ...(char.educationTrait ? [char.educationTrait] : []),
      ...(char.statusTrait ? [char.statusTrait] : []),
    ])
  );
}

export function getCharacterV17Stat(
  char: Character,
  stat: V17Stat,
  world?: WorldState,
  sharedIdx?: WorldTickIndex
): number {
  let base = 10;
  switch (stat) {
    case 'MARTIAL': base = char.baseMartial || 10; break;
    case 'DIPLOMACY': base = char.baseDiplomacy || 10; break;
    case 'STEWARDSHIP': base = char.baseStewardship || 10; break;
    case 'INTRIGUE': base = char.baseIntrigue || 10; break;
    case 'LEARNING': base = char.baseLearning || 10; break;
  }

  const traits = collectAllCharacterTraits(char);
  const mod = computeV17StatModifier(traits, stat);

  if (sharedIdx) {
    const ownedHoldings = sharedIdx.holdingsByOwner.get(char.id);
    if (ownedHoldings) {
      for (const h of ownedHoldings) {
        if (stat === 'LEARNING' && h.estateType === 'Temple') base += 2.0;
        else if (stat === 'MARTIAL' && h.estateType === 'Castle') base += 0.5;
        else if (stat === 'STEWARDSHIP' && h.estateType === 'City') base += 0.5;
      }
    }
  } else if (world && world.holdings) {
    for (const h of world.holdings) {
      if (h.ownerId === char.id) {
        if (stat === 'LEARNING' && h.estateType === 'Temple') base += 2.0;
        else if (stat === 'MARTIAL' && h.estateType === 'Castle') base += 0.5;
        else if (stat === 'STEWARDSHIP' && h.estateType === 'City') base += 0.5;
      }
    }
  }

  return Math.max(0, base * (1.0 + mod));
}

export function computeTotalGravitas(g: OrganicGravitas): number {
  const mil = Math.min(350, Math.round(Math.max(0, g.militaryAutonomy)));
  const econ = Math.min(250, Math.round(Math.max(0, g.economicExtraction)));
  const pop = Math.min(200, Math.round(Math.max(0, g.populistLoyalty)));
  const linRaw = Math.max(0, g.lineagePrestige);
  const lin = Math.min(180, Math.round(linRaw > 180 ? Math.log10(1 + linRaw) * 52 : linRaw));
  const debt = Math.min(120, Math.round(Math.max(0, g.sovereignDebtHeld * 0.5)));
  return Math.max(25, Math.min(1000, mil + econ + pop + lin + debt));
}

export interface GravitasBreakdown {
  total: number;
  military: number;
  economic: number;
  populist: number;
  lineage: number;
  debtLeverage: number;
  tierLabel: 'Paramount Hegemon' | 'Grand Magnate' | 'Notable Lord' | 'Minor Noble';
  councilWeight: number;
  trialShieldPct: number;
}

export function getGravitasBreakdown(char: Character): GravitasBreakdown {
  const g: OrganicGravitas = char.organicGravitas || {
    militaryAutonomy: 60,
    economicExtraction: 35,
    populistLoyalty: 65,
    lineagePrestige: 90,
    sovereignDebtHeld: 0,
  };
  const military = Math.min(350, Math.round(Math.max(0, g.militaryAutonomy)));
  const economic = Math.min(250, Math.round(Math.max(0, g.economicExtraction)));
  const populist = Math.min(200, Math.round(Math.max(0, g.populistLoyalty)));
  const linRaw = Math.max(0, g.lineagePrestige);
  const lineage = Math.min(180, Math.round(linRaw > 180 ? Math.log10(1 + linRaw) * 52 : linRaw));
  const debtLeverage = Math.min(120, Math.round(Math.max(0, g.sovereignDebtHeld * 0.5)));
  const total = Math.max(25, Math.min(1000, military + economic + populist + lineage + debtLeverage));

  const tierLabel: GravitasBreakdown['tierLabel'] =
    total >= 650 ? 'Paramount Hegemon' : total >= 450 ? 'Grand Magnate' : total >= 280 ? 'Notable Lord' : 'Minor Noble';
  const councilWeight = total >= 550 ? 3 : total >= 360 || char.role === 'Vassal Duke' || char.role === 'Chancellor' ? 2 : 1;
  const trialShieldPct = Math.round(Math.min(42, (total / 1000) * 42));

  return {
    total,
    military,
    economic,
    populist,
    lineage,
    debtLeverage,
    tierLabel,
    councilWeight,
    trialShieldPct,
  };
}

export function recalculateAllGravitas(w: WorldState, sharedIdx?: WorldTickIndex): void {
  recalculateFeudalDemesne(w);
  const idx = sharedIdx || buildWorldIndex(w);
  const houseCache = new Map<string, ReturnType<typeof computeHouseProfile>>();
  for (const c of idx.livingChars) {
    if (!c.organicGravitas) continue;
    const hKey = sanitizeHouseName(c.houseName);
    let hp = houseCache.get(hKey);
    if (!hp) {
      hp = computeHouseProfile(hKey, w, idx, { lightweight: true });
      houseCache.set(hKey, hp);
    }
    c.organicGravitas.lineagePrestige = Math.max(
      20,
      Math.round((c.prestige || 100) + hp.influenceScore * 4 + hp.negotiatingPower * 3)
    );
  }
}

const OPPOSITE_TRAIT_PAIRS: [string, string][] = [
  ['Just', 'Arbitrary'],
  ['Honest', 'Deceitful'],
  ['Compassionate', 'Sadistic'],
  ['Compassionate', 'Callous'],
  ['Compassionate', 'Ruthless'],
  ['Brave', 'Craven'],
  ['Generous', 'Greedy'],
  ['Forgiving', 'Vengeful'],
  ['Forgiving', 'Sadistic'],
  ['Humble', 'Arrogant'],
  ['Zealous', 'Cynical'],
  ['Patient', 'Impatient'],
  ['Wrathful', 'Calm'],
  ['Wrathful', 'Patient'],
  ['Diligent', 'Lazy'],
  ['Gregarious', 'Shy'],
  ['Gregarious', 'Reclusive'],
  ['Temperate', 'Gluttonous'],
  ['Temperate', 'Drunkard'],
  ['Chaste', 'Lustful'],
  ['Content', 'Ambitious'],
  ['Trusting', 'Paranoid'],
];

const charHasTraitFast = (c: Character, trait: string): boolean => {
  const p = c.personalityTraits;
  if (p && p.includes(trait)) return true;
  const v = c.v17Traits;
  return Boolean(v && v.includes(trait));
};

function computeTraitAffinity(a: Character, b: Character): number {
  let score = 0;
  const aP = a.personalityTraits || [];
  const aV = a.v17Traits || [];
  const bP = b.personalityTraits || [];
  const bV = b.v17Traits || [];

  for (let i = 0; i < aP.length; i++) {
    const t = aP[i];
    if (bP.includes(t) || bV.includes(t)) score += t === 'Ambitious' ? -14 : 10;
  }
  for (let i = 0; i < aV.length; i++) {
    const t = aV[i];
    if (aP.includes(t)) continue;
    if (bP.includes(t) || bV.includes(t)) score += t === 'Ambitious' ? -14 : 10;
  }
  for (let i = 0; i < OPPOSITE_TRAIT_PAIRS.length; i++) {
    const [x, y] = OPPOSITE_TRAIT_PAIRS[i];
    if (
      (charHasTraitFast(a, x) && charHasTraitFast(b, y)) ||
      (charHasTraitFast(a, y) && charHasTraitFast(b, x))
    ) {
      score -= 16;
    }
  }
  return score;
}

export function recalculateCharacterRelationships(w: WorldState, sharedIdx?: WorldTickIndex): void {
  const idx = sharedIdx || buildWorldIndex(w);
  const living = idx.livingChars;
  if (living.length === 0) return;

  const isAtWar = (r1?: string, r2?: string) =>
    Boolean(r1 && r2 && r1 !== r2 && idx.warPairs.has(`${r1}|${r2}`));

  const monarchIds = new Set<string>();
  const monarchChars: Character[] = [];
  for (const r of w.realms || []) {
    if (r.rulerId) {
      monarchIds.add(r.rulerId);
      const mc = idx.charById.get(r.rulerId);
      if (mc && mc.isAlive !== false) monarchChars.push(mc);
    }
  }

  const councilRoleSet = new Set(['Chancellor', 'Marshal', 'Steward', 'Spymaster', 'Court Chaplain', 'High Inquisitor']);
  const notableByRealm = new Map<string, Character[]>();
  const isNotableChar = (ch: Character): boolean =>
    monarchIds.has(ch.id) ||
    ch.id === w.monarchId ||
    ch.titleTier === 'Emperor' ||
    ch.titleTier === 'King' ||
    ch.titleTier === 'Duke' ||
    ch.titleTier === 'Count' ||
    ch.role === 'Crown Heir' ||
    ch.role === 'Heir' ||
    ch.role === 'Monarch' ||
    councilRoleSet.has(ch.role);

  for (const ch of living) {
    if (!isNotableChar(ch)) continue;
    let arr = notableByRealm.get(ch.realmId);
    if (!arr) {
      arr = [];
      notableByRealm.set(ch.realmId, arr);
    }
    arr.push(ch);
  }

  const livingByRealmAndHouse = new Map<string, Character[]>();
  for (const ch of living) {
    if (!ch.houseName) continue;
    const key = `${ch.realmId}|${ch.houseName}`;
    let arr = livingByRealmAndHouse.get(key);
    if (!arr) {
      arr = [];
      livingByRealmAndHouse.set(key, arr);
    }
    arr.push(ch);
  }

  for (const a of living) {
    if (!a.opinions) a.opinions = {};

    const peerSet = new Set<Character>();
    const notablePeers = notableByRealm.get(a.realmId);
    if (notablePeers) {
      for (const b of notablePeers) {
        if (b.id !== a.id) peerSet.add(b);
      }
    }
    if (a.houseName) {
      const kinPeers = livingByRealmAndHouse.get(`${a.realmId}|${a.houseName}`);
      if (kinPeers) {
        for (const b of kinPeers) {
          if (b.id !== a.id) peerSet.add(b);
        }
      }
    }
    if (isNotableChar(a)) {
      for (const mc of monarchChars) {
        if (mc.id !== a.id) peerSet.add(mc);
      }
    } else if (a.realmId) {
      const ownRealm = idx.realmById.get(a.realmId);
      const ownMon = ownRealm?.rulerId ? idx.charById.get(ownRealm.rulerId) : undefined;
      if (ownMon && ownMon.isAlive !== false && ownMon.id !== a.id) peerSet.add(ownMon);
    }
    for (const relId of [a.spouseId, a.friendId, a.rivalId, a.loverId, a.liegeId]) {
      if (!relId || relId === a.id) continue;
      const rc = idx.charById.get(relId);
      if (rc && rc.isAlive !== false) peerSet.add(rc);
    }
    const directVassals = idx.vassalsByLiege.get(a.id);
    if (directVassals) {
      for (const v of directVassals) {
        if (v.id !== a.id) peerSet.add(v);
      }
    }

    for (const b of peerSet) {
      const existing = a.opinions[b.id];
      let target = existing;

      if (target === undefined) {
        let base = 8 + computeTraitAffinity(a, b);
        if (a.houseName && a.houseName === b.houseName) base += 16;
        if (a.spouseId === b.id) base += 32;
        if (a.loverId === b.id) base += 50;
        if (a.friendId === b.id) base += 48;
        if (a.rivalId === b.id) base -= 60;
        if (a.liegeId === b.id) {
          base += ((b.baseDiplomacy || 10) - 10) * 2;
          if ((b.dread || 0) > 65) base -= 12;
        }
        if (a.realmId !== b.realmId && monarchIds.has(a.id) && monarchIds.has(b.id)) {
          base -= 10; // Geopolitical crown friction
        }
        if (isAtWar(a.realmId, b.realmId)) {
          base -= 50;
        }
        // Religion & Culture opinion effects for character sex in ruling/martial roles
        if (b.gender === 'female' && (b.role === 'Monarch' || b.role === 'Marshal' || b.titleTier === 'King' || b.titleTier === 'Emperor')) {
          const aRealm = idx.realmById.get(a.realmId);
          const aRel = ReligionEngine.getCompiledReligion(w, a.religionId || aRealm?.religionId || aRealm?.religion);
          const aCult = CultureEngine.getCompiledCulture(w, a.cultureId || a.realmCultureId || aRealm?.cultureId || aRealm?.culture);
          const aMatrilineal = Boolean(aCult?.folkwayIds?.includes('matrilineal_hearth'));
          const bLaws = idx.realmById.get(b.realmId)?.realmLaws || w.realmLaws;
          const aIsDevout = (a.role === 'Court Chaplain' || a.role === 'High Inquisitor' || (a.v17Traits || a.personalityTraits || []).includes('Zealous'));
          if (aRel?.femaleCommandersAllowed === false && b.role === 'Marshal') {
            base -= aIsDevout ? 18 : 10;
          } else if (bLaws?.gender === 'Agnatic' && (b.role === 'Monarch' || b.titleTier === 'King' || b.titleTier === 'Emperor')) {
            base -= aIsDevout ? 14 : 8;
          } else if (aMatrilineal || aRel?.femaleCommandersAllowed === true || aCult?.femaleCommandersAllowed === true) {
            base += 6;
          }
        }
        // Religion & Culture opinion effects for open/known same-sex liaisons
        if (b.loverId) {
          const bLover = idx.charById.get(b.loverId);
          if (bLover && bLover.gender === b.gender) {
            const aRealm = idx.realmById.get(a.realmId);
            const aRel = ReligionEngine.getCompiledReligion(w, a.religionId || aRealm?.religionId || aRealm?.religion);
            const aIsDevout = a.role === 'Court Chaplain' || a.role === 'High Inquisitor' || (a.v17Traits || a.personalityTraits || []).includes('Zealous');
            const isExposed = Boolean(b.darkSecretRevealed || bLover.darkSecretRevealed);
            if (isExposed && a.id !== bLover.id) {
              const policy = aRel?.companionshipPolicy || 'discouraged';
              if (policy === 'prohibited') base -= aIsDevout ? 32 : 18;
              else if (policy === 'discouraged') base -= aIsDevout ? 14 : 7;
              else if (policy === 'sworn_brotherhood') base += a.role === 'Marshal' || a.role === 'Court Champion' ? 8 : (aIsDevout ? -5 : 2);
              else if (policy === 'recognized') base += 5;
            }
          }
        }
        target = Math.max(-100, Math.min(100, Math.round(base)));
        a.opinions[b.id] = target;
      } else {
        // Gentle war/bond alignment without wiping player diplomatic shifts
        if (isAtWar(a.realmId, b.realmId) && target > -25) {
          a.opinions[b.id] = Math.max(-100, target - 25);
        }
      }
    }
  }

  // Ensure prominent characters have coherent mutual Friend & Rival links if missing
  for (const a of living) {
    const isNotable =
      monarchIds.has(a.id) ||
      a.id === w.monarchId ||
      a.titleTier === 'King' ||
      a.titleTier === 'Duke' ||
      ['Chancellor', 'Marshal', 'Steward', 'Spymaster', 'Court Chaplain'].includes(a.role);
    if (!isNotable) continue;

    if (!a.friendId) {
      let bestFriend: Character | undefined;
      let bestFriendOp = 23;
      const realmPool = idx.livingByRealm.get(a.realmId) || [];
      for (const b of realmPool) {
        if (b.id === a.id || b.id === a.rivalId) continue;
        const op = a.opinions[b.id] ?? 0;
        if (op > bestFriendOp) {
          bestFriendOp = op;
          bestFriend = b;
        }
      }
      if (bestFriend) {
        a.friendId = bestFriend.id;
        if (!bestFriend.friendId) bestFriend.friendId = a.id;
        a.opinions[bestFriend.id] = Math.min(100, Math.max(a.opinions[bestFriend.id] ?? 30, 45));
        bestFriend.opinions[a.id] = Math.min(100, Math.max(bestFriend.opinions[a.id] ?? 30, 45));
      }
    }

    if (!a.rivalId) {
      let bestRival: Character | undefined;
      let worstOp = -19;
      for (const [peerId, op] of Object.entries(a.opinions)) {
        if (op >= worstOp) continue;
        if (peerId === a.id || peerId === a.friendId || peerId === a.spouseId) continue;
        const b = idx.charById.get(peerId);
        if (b && b.isAlive !== false) {
          worstOp = op;
          bestRival = b;
        }
      }
      if (bestRival) {
        a.rivalId = bestRival.id;
        if (!bestRival.rivalId) bestRival.rivalId = a.id;
        a.opinions[bestRival.id] = Math.max(-100, Math.min(a.opinions[bestRival.id] ?? -30, -45));
        bestRival.opinions[a.id] = Math.max(-100, Math.min(bestRival.opinions[a.id] ?? -30, -45));
      }
    }
  }

  recalculateDynamicLoyalty(w, false, idx);
}

/**
 * Computes a vassal's dynamic loyalty target (5–100) from:
 * - Bilateral opinion & recent character interactions (gifts, rivalries, grudges, council seat, imprisonment)
 * - Personality & V17 traits (Content, Trusting, Honest vs Ambitious, Deceitful, Paranoid, Vengeful)
 * - Trait affinity with their liege
 * - Kinship / marriage / Crown Heir bonds
 * - Liege's House Prestige / Negotiating Power advantage, Dread, and Realm Hegemony
 */
export function computeDynamicLoyaltyTarget(
  c: Character,
  w: WorldState,
  options?: {
    isInExclave?: boolean;
    idx?: WorldTickIndex;
    houseCache?: Map<string, ReturnType<typeof computeHouseProfile>>;
  }
): number {
  const idx = options?.idx;
  const primaryRealm = idx
    ? idx.realmById.get(c.realmId)
    : w.realms?.find((r) => r.id === c.realmId);
  const isRealmMonarch = c.id === primaryRealm?.rulerId || c.role === 'Monarch';
  if (isRealmMonarch) return 100;

  const effectiveLiegeId = c.liegeId || primaryRealm?.rulerId;
  if (!effectiveLiegeId) return c.loyalty ?? 60;

  const liege = idx
    ? idx.charById.get(effectiveLiegeId)
    : w.characters.find((x) => x.id === effectiveLiegeId);
  if (!liege) return c.loyalty ?? 60;

  const op = c.opinions?.[liege.id] ?? 0;
  const disp = computeDispositionModifiers(c.v17Traits || []);

  let target = 56 + op * 0.45;

  // Disposition & trait drivers
  target += (disp.loy_mult - 1.0) * 24 + (disp.con_mult - 1.0) * 14 - (disp.amb_mult - 1.0) * 20;
  if (charHasTraitFast(c, 'Content')) target += 15;
  if (charHasTraitFast(c, 'Trusting')) target += 11;
  if (charHasTraitFast(c, 'Honest') || charHasTraitFast(c, 'Just')) target += 7;
  if (charHasTraitFast(c, 'Forgiving') || charHasTraitFast(c, 'Humble')) target += 8;
  if (charHasTraitFast(c, 'Ambitious')) target -= 16;
  if (charHasTraitFast(c, 'Deceitful')) target -= 12;
  if (charHasTraitFast(c, 'Paranoid')) target -= 10;
  if (charHasTraitFast(c, 'Vengeful') || charHasTraitFast(c, 'Arbitrary') || charHasTraitFast(c, 'Wrathful')) target -= 8;
  if (charHasTraitFast(c, 'Greedy') || charHasTraitFast(c, 'Arrogant') || charHasTraitFast(c, 'Sadistic')) target -= 6;

  // Personality affinity between vassal and liege
  target += computeTraitAffinity(c, liege) * 0.35;

  // Direct character interactions & social bonds
  if (c.friendId === liege.id || liege.friendId === c.id) target += 16;
  if (c.loverId === liege.id || liege.loverId === c.id) target += 14;
  if (c.spouseId === liege.id) target += 14;
  if (c.rivalId === liege.id || liege.rivalId === c.id) target -= 28;
  const grudgePenalty = (c.grudges || []).reduce((acc, g) => acc + (g.value < 0 ? g.value : -10), 0);
  if (grudgePenalty < 0) target += Math.max(-24, Math.round(grudgePenalty * 0.45));
  if (c.isImprisoned) target -= 30;

  // Council seat & kinship bonuses
  if (['Chancellor', 'Marshal', 'Steward', 'Spymaster', 'Court Chaplain'].includes(c.role)) {
    target += 10;
  }
  const isSameHouse = Boolean(c.houseName && liege.houseName && c.houseName === liege.houseName);
  const isChildOfLiege = c.knownFatherId === liege.id || c.motherId === liege.id;
  if ((c.role === 'Crown Heir' || c.role === 'Heir') && isChildOfLiege) {
    target += 14;
  } else if (isChildOfLiege || isSameHouse) {
    target += 8;
  }

  // House Prestige negotiating leverage (cached per tick)
  if (c.houseName && liege.houseName && c.houseName !== liege.houseName) {
    let liegeHouse = options?.houseCache?.get(liege.houseName);
    if (!liegeHouse) {
      liegeHouse = computeHouseProfile(liege.houseName, w, idx);
      options?.houseCache?.set(liege.houseName, liegeHouse);
    }
    let vassalHouse = options?.houseCache?.get(c.houseName);
    if (!vassalHouse) {
      vassalHouse = computeHouseProfile(c.houseName, w, idx);
      options?.houseCache?.set(c.houseName, vassalHouse);
    }
    target += Math.max(-10, Math.min(12, Math.round((liegeHouse.negotiatingPower - vassalHouse.negotiatingPower) * 0.35)));
  }

  if (primaryRealm?.government) {
    target += getGovernmentProfile(primaryRealm.government).vassalLoyaltyMod;
  }

  // Liege Prestige Rank & Status Trait Loyalty Aura
  const liegePrestige = getPrestigeRank(liege.prestige);
  target += liegePrestige.vassalLoyaltyBonus;
  const liegeStatus = getStatusTraitMechanics(liege.statusTrait);
  target += liegeStatus.vassalLoyaltyAura;

  if ((w.hegemony || 1) < 0.75) target -= 8;
  if ((liege.dread || 0) > 65) target += 8;
  if (options?.isInExclave) target -= 24;

  // Demesne Overextension Penalty: Subjects resent an overlord hoarding titles past their administrative capacity
  const liegeHeldCount =
    liege.heldHoldingIds?.length ??
    (idx ? idx.burgsByOwner.get(liege.id)?.length || 0 : (w.burgs || []).filter((b) => b.ownerId === liege.id).length);
  const liegeLimit = liege.demesneLimit ?? calculateDemesneLimit(liege);
  const liegeExcess = Math.max(0, liegeHeldCount - liegeLimit);
  if (liegeExcess > 0) {
    target -= Math.min(28, liegeExcess * 6);
  }
  const ownHeldCount = c.heldHoldingIds?.length ?? 0;
  const ownLimit = c.demesneLimit ?? calculateDemesneLimit(c);
  if (ownHeldCount > ownLimit) {
    target -= Math.min(12, (ownHeldCount - ownLimit) * 3);
  }

  return Math.max(5, Math.min(100, Math.round(target)));
}

export function recalculateDynamicLoyalty(
  w: WorldState,
  immediate = false,
  sharedIdx?: WorldTickIndex
): void {
  const idx = sharedIdx || buildWorldIndex(w);
  const houseCache = new Map<string, ReturnType<typeof computeHouseProfile>>();
  for (const c of idx.livingChars) {
    const primaryRealm = idx.realmById.get(c.realmId);
    if (c.id === primaryRealm?.rulerId || c.role === 'Monarch') {
      c.loyalty = 100;
      continue;
    }
    const target = computeDynamicLoyaltyTarget(c, w, { idx, houseCache });
    if (immediate || c.loyalty === undefined) {
      c.loyalty = target;
    } else {
      c.loyalty = Math.max(5, Math.min(100, Math.round(c.loyalty * 0.65 + target * 0.35)));
    }
  }
}

export function getHoldingYields(h: Holding): { tax: number; levy: number } {
  const rawTax = h.baseTax * (h.dev / 10.0);
  const rawLevy = Math.floor(h.baseLevy * (h.dev / 10.0));
  if (h.estateType === 'Castle') return { tax: rawTax * 0.7, levy: Math.floor(rawLevy * 1.3) };
  if (h.estateType === 'City') return { tax: rawTax * 1.6, levy: Math.floor(rawLevy * 0.5) };
  if (h.estateType === 'Temple') return { tax: rawTax * 1.1, levy: Math.floor(rawLevy * 0.8) };
  return { tax: rawTax, levy: rawLevy };
}

/**
 * Only Counts, Dukes, Kings, Emperors (and landed County/Realm rulers) have their deaths
 * recorded in the High Annals & Chronicles, keeping the historical ledger focused on major nobility.
 */
export function isNotableForDeathChronicle(c: Character, w: WorldState): boolean {
  if (c.id === w.monarchId || (w.realms || []).some((r) => r.rulerId === c.id)) return true;
  if (c.titleTier === 'Emperor' || c.titleTier === 'King' || c.titleTier === 'Duke' || c.titleTier === 'Count') {
    return true;
  }
  if (c.role === 'Monarch' || c.role === 'Vassal Duke' || c.role === 'Vassal Count') {
    return true;
  }
  if ((w.counties || []).some((ct) => ct.rulerId === c.id)) {
    return true;
  }
  return false;
}

function upsertWarChronicle(
  w: WorldState,
  warId: string,
  updater: (record: WarChronicleData, ev: HistoricalEvent) => void
): void {
  if (!w.history) w.history = [];
  const existing = w.history.find((ev) => ev.warRecord?.warId === warId);
  if (existing && existing.warRecord) {
    updater(existing.warRecord, existing);
  }
}

/**
 * Centralized character death handler.
 * Triggers full succession transitions and cleans deceased references from active rosters.
 */
export function killCharacter(
  victim: Character,
  cause: string,
  w: WorldState,
  category?: DeathCategory
): void {
  if (!victim.isAlive) return;
  victim.isAlive = false;
  if (victim.deathYear === undefined) victim.deathYear = w.currentYear;
  victim.causeOfDeath = cause;
  victim.deathCategory = category || inferDeathCategory(cause);
  // Infants and children younger than 16 must never carry adult professional/career backgrounds into death records
  if ((victim.age ?? 0) < 16) {
    victim.educationTrait = undefined;
    victim.lifestyleTraits = [];
    victim.apprenticeshipType = undefined;
    victim.apprenticeshipMasterId = undefined;
    if (!(victim.battlesFought && victim.battlesFought > 0)) {
      victim.commanderTraits = [];
    }
    syncCharacterTraits(victim);
  }
  // Release living-actor runtime state immediately to bound long-run RAM while preserving full genealogy
  victim.opinions = {};
  victim.activeThoughts = undefined;
  victim.hooksHeld = [];
  victim.hooksOnMe = [];
  victim.knownSecrets = [];
  victim.activeScheme = undefined;
  // Remove deceased actor from admiralty assignments
  for (const r of w.realms || []) {
    if ((r as { admiralId?: string }).admiralId === victim.id) {
      (r as { admiralId?: string }).admiralId = undefined;
    }
  }
  for (const fl of (w as { fleets?: Array<{ admiralId?: string; commanderId?: string }> }).fleets || []) {
    if (fl.admiralId === victim.id) fl.admiralId = undefined;
    if (fl.commanderId === victim.id) fl.commanderId = undefined;
  }
  if (victim.spouseId) {
    if (!victim.formerSpouseIds) victim.formerSpouseIds = [];
    if (!victim.formerSpouseIds.includes(victim.spouseId)) {
      victim.formerSpouseIds.push(victim.spouseId);
    }
    const livingSpouse = w.characters?.find((sp) => sp.id === victim.spouseId);
    if (livingSpouse) {
      if (!livingSpouse.formerSpouseIds) livingSpouse.formerSpouseIds = [];
      if (!livingSpouse.formerSpouseIds.includes(victim.id)) {
        livingSpouse.formerSpouseIds.push(victim.id);
      }
      if (livingSpouse.spouseId === victim.id) {
        livingSpouse.spouseId = undefined;
      }
    }
  }

  if (isNotableForDeathChronicle(victim, w)) {
    if (!w.history) w.history = [];
    const isMinorVictim = (victim.age ?? 0) < 16;
    const rawRankLabel = victim.title || victim.titleTier || victim.role;
    const isHereditaryMinorTitle = Boolean(
      rawRankLabel && /^(?:Prince|Princess|King|Queen|Emperor|Empress|Duke|Duchess|Count|Countess|Baron|Baroness|Crown Heir|Heir)\b/i.test(rawRankLabel.trim())
    );
    const rankLabel = isMinorVictim && !isHereditaryMinorTitle
      ? ((victim.age ?? 0) <= 2 ? 'Infant' : 'Child')
      : rawRankLabel;
    const victimName = victim.name || 'Unnamed';
    const escapedRank = rankLabel ? rankLabel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : '';
    const alreadyHasRank = Boolean(escapedRank && new RegExp(`^${escapedRank}\\b`, 'i').test(victimName.trim()));
    const titleLabel = alreadyHasRank || !rankLabel ? victimName : `${rankLabel} ${victimName}`;
    const safeName = formatCharacterWithHouseSafe(victimName, victim.houseName);
    const descHasRank = Boolean(escapedRank && new RegExp(`^${escapedRank}\\b`, 'i').test(safeName.trim()));
    const descLabel = descHasRank || !rankLabel ? safeName : `${rankLabel} ${safeName}`;
    const deathHistId = generateUniqueId('hist_death');
    w.history.push({
      id: deathHistId,
      year: w.currentYear,
      title: `Passing of ${titleLabel}`,
      category: 'Death',
      description: `${descLabel} died of ${cause} at the age of ${victim.age}.`,
      primaryActorId: victim.id,
      realmId: victim.realmId,
    });
    const resolvedDeathCat = category || inferDeathCategory(cause);
    if (resolvedDeathCat === 'Disease & Illness' || resolvedDeathCat === 'War & Violence' || resolvedDeathCat === 'Execution') {
      const priorEvent = [...w.history].reverse().find(
        (ev) =>
          ev.id !== deathHistId &&
          ev.realmId === victim.realmId &&
          w.currentYear - ev.year <= 2 &&
          (resolvedDeathCat === 'Disease & Illness'
            ? ev.category === 'Great Cataclysm'
            : resolvedDeathCat === 'War & Violence'
            ? ev.category === 'Battle' || ev.category === 'Assassination' || ev.category === 'War & Conquest'
            : ev.category === 'Justice & Trials')
      );
      if (priorEvent) {
        recordCausalEdge(w, {
          causeEventId: priorEvent.id,
          effectEventId: deathHistId,
          weight: 0.78,
          tag:
            resolvedDeathCat === 'Disease & Illness'
              ? 'contagion'
              : 'coercion',
          lagMonths: Math.max(0, (w.currentYear - priorEvent.year) * 12),
          actorIds: [victim.id, ...(priorEvent.primaryActorId ? [priorEvent.primaryActorId] : [])],
        });
      }
    }
  }

  if (w.loreEntities) {
    const loreEntry = w.loreEntities.find(
      (e) => e.characterId === victim.id || e.id === `lore_${victim.id}`
    );
    if (loreEntry) {
      const safeVictHouse = sanitizeHouseName(victim.houseName);
      if ((victim.age ?? 0) < 16) {
        const youthLabel = (victim.age ?? 0) <= 2 ? 'infant' : 'child';
        loreEntry.summary = `Late ${youthLabel}${safeVictHouse ? ` of House ${safeVictHouse}` : ''} (Age ${victim.age}, d. ${w.currentYear}) · ${cause}.`;
      } else {
        loreEntry.summary = `Late ${safeVictHouse ? `noble of House ${safeVictHouse}` : 'notable figure'} (Age ${victim.age}, d. ${w.currentYear}) · ${victim.houseMotto || cause}.`;
      }
    }
  }

  const holdsTitles =
    (w.holdings || []).some((h) => h.ownerId === victim.id) ||
    (w.burgs || []).some((b) => b.ownerId === victim.id) ||
    (w.counties || []).some((ct) => ct.rulerId === victim.id);
  const isMonarch = w.monarchId === victim.id || (w.realms && w.realms.some((r) => r.rulerId === victim.id));
  const hasOffice = ['Chancellor', 'Marshal', 'Steward', 'Spymaster', 'Court Chaplain', 'Court Physician'].includes(victim.role);

  if (holdsTitles || isMonarch || hasOffice || (victim.vassalIds && victim.vassalIds.length > 0)) {
    const res = SuccessionEngine.resolveSuccession(victim, w);
    if (res.events.length > 0) {
      w.history.push(...res.events);
    }
  }
  distributeInheritanceTreasury(victim, w);
}

const COUNCIL_OFFICES: Array<{
  role: Character['role'];
  titlePrefix: string;
}> = [
  { role: 'Chancellor', titlePrefix: 'High Chancellor' },
  { role: 'Marshal', titlePrefix: 'Grand Marshal' },
  { role: 'Steward', titlePrefix: 'Lord High Steward' },
  { role: 'Spymaster', titlePrefix: 'Master of Whispers' },
  { role: 'Court Chaplain', titlePrefix: 'Arch-Prelate' },
];

export function cleanupDeceasedAndEnsureSuccessors(w: WorldState): void {
  if (!w.characters) return;

  // 1. Trigger succession for any dead noble still referenced as owner/ruler before purging
  const deadIds = new Set<string>();
  const referencedDeadIds = new Set<string>();
  if (w.monarchId) referencedDeadIds.add(w.monarchId);
  for (const r of w.realms || []) if (r.rulerId) referencedDeadIds.add(r.rulerId);
  for (const ct of w.counties || []) if (ct.rulerId) referencedDeadIds.add(ct.rulerId);
  for (const b of w.burgs || []) if (b.ownerId) referencedDeadIds.add(b.ownerId);
  for (const h of w.holdings || []) if (h.ownerId) referencedDeadIds.add(h.ownerId);

  for (const dead of w.characters) {
    if (!dead.isAlive) {
      deadIds.add(dead.id);
      if (referencedDeadIds.has(dead.id)) {
        const res = SuccessionEngine.resolveSuccession(dead, w);
        if (res.events.length > 0) {
          if (!w.history) w.history = [];
          w.history.push(...res.events);
        }
      }
    }
  }

  // 2. Retain ALL deceased noble/dynastic ancestors AND their spouses (transitive walk) so Dynasty Trees preserve multi-generation lineage,
  //    while purging only unlinked deceased commoners with no house or parent/child/spouse links.
  const referencedAncestorIds = new Set<string>();
  const preCharById = new Map(w.characters.map((ch) => [ch.id, ch]));
  const refQueue: string[] = [];
  const enqueueRef = (id?: string) => {
    if (id && !referencedAncestorIds.has(id) && preCharById.has(id)) {
      referencedAncestorIds.add(id);
      refQueue.push(id);
    }
  };
  for (const ch of w.characters) {
    if (ch.isAlive !== false || Boolean((ch.houseName || '').trim()) || Boolean(ch.isNobleHouse)) {
      enqueueRef(ch.knownFatherId);
      enqueueRef(ch.realFatherId);
      enqueueRef(ch.motherId);
      enqueueRef(ch.spouseId);
    }
  }
  let refHead = 0;
  while (refHead < refQueue.length) {
    const cur = preCharById.get(refQueue[refHead++]);
    if (!cur) continue;
    enqueueRef(cur.knownFatherId);
    enqueueRef(cur.realFatherId);
    enqueueRef(cur.motherId);
    enqueueRef(cur.spouseId);
  }
  w.characters = w.characters.filter((c) => {
    if (c.isTransientTrialActor && (c.isAlive === false || c.isBanished || c.isPenalConscript || c.isMonk)) {
      return false;
    }
    return (
      c.isAlive !== false ||
      Boolean((c.houseName || '').trim()) ||
      Boolean(c.isNobleHouse) ||
      referencedAncestorIds.has(c.id)
    );
  });
  const aliveSet = new Set<string>();
  const postFilterCharById = new Map<string, Character>();
  const livingByRealm = new Map<string, Character[]>();
  const livingByCounty = new Map<string, Character[]>();
  const existingHouses = new Set<string>();
  let firstLivingChar: Character | undefined;
  for (const c of w.characters) {
    postFilterCharById.set(c.id, c);
    const sh = sanitizeHouseName(c.houseName).toLowerCase();
    if (sh) existingHouses.add(sh);
    if (c.isAlive !== false) {
      aliveSet.add(c.id);
      if (!firstLivingChar) firstLivingChar = c;
      if (c.realmId) {
        let arr = livingByRealm.get(c.realmId);
        if (!arr) { arr = []; livingByRealm.set(c.realmId, arr); }
        arr.push(c);
      }
      if (c.countyId) {
        let carr = livingByCounty.get(c.countyId);
        if (!carr) { carr = []; livingByCounty.set(c.countyId, carr); }
        carr.push(c);
      }
    }
  }
  const preBurgsByRealm = new Map<string, NonNullable<WorldState['burgs']>>();
  const preBurgById = new Map<string, NonNullable<WorldState['burgs']>[number]>();
  for (const b of w.burgs || []) {
    preBurgById.set(b.id, b);
    if (b.stateId) {
      let arr = preBurgsByRealm.get(b.stateId);
      if (!arr) { arr = []; preBurgsByRealm.set(b.stateId, arr); }
      arr.push(b);
    }
  }

  // Helper to ensure every realm has at least a living ruler and living nobles
  for (const realm of w.realms || []) {
    let realmAlive = livingByRealm.get(realm.id) || [];
    const realmCleanName = stripRealmPrefix(realm.name);
    if (realmAlive.length === 0) {
      const rBurgs = preBurgsByRealm.get(realm.id) || [];
      const capBurg = rBurgs.find((b) => b.isCapital) || rBurgs[0];
      const houseBase = generateCultureAwareHouseName(realm.culture, existingHouses, realmCleanName.split(' ')[0], `${realm.id}_restore_${w.currentYear}`);
      existingHouses.add(houseBase.toLowerCase());
      const realmFirstExclusions = (w.characters || []).filter((c) => c.realmId === realm.id).map((c) => c.name);
      const restoredFirst = generateCultureAwareFirstName(realm.culture, 'male', realmFirstExclusions, `${realm.id}_rest_first_${w.currentYear}`);
      const restoredRank = getRealmSovereignRank(realm, 'male');
      const freshMonarch: Character = {
        id: generateUniqueId('char_succ'),
        name: `${restoredFirst} of House ${houseBase}`,
        houseName: houseBase,
        houseMotto: generateHouseMotto(realm.culture, `${realm.id}_${houseBase}_${w.currentYear}`),
        title: `${restoredRank.rankTitle} of ${realmCleanName}`,
        role: 'Monarch',
        titleTier: restoredRank.titleTier,
        gender: 'male',
        age: 29,
        birthYear: (w.currentYear || 1042) - 29,
        investitureYear: w.currentYear || 1042,
        isAlive: true,
        realmId: realm.id,
        countyId: capBurg?.countyId,
        provinceId: capBurg?.countyId,
        baseDiplomacy: 12,
        baseMartial: 13,
        baseStewardship: 12,
        baseIntrigue: 10,
        baseLearning: 11,
        baseProwess: 13,
        personalityTraits: ['Just', 'Brave', 'Diligent'],
        v17Traits: ['Just', 'Brave', 'Diligent'],
        congenitalTraits: [],
        physicalHealthTraits: [],
        commanderTraits: [],
        lifestyleTraits: [],
        aiArchetype: 'Honorable Paragon',
        stress: 10,
        stressLevel: 0,
        dread: 15,
        prestige: 250,
        piety: 120,
        treasury: 420,
        menAtArms: 180,
        ambition: 'Restore dynastic order across the realm',
        tragicFlaw: 'Pride in restored lineage',
        darkSecret: 'None',
        darkSecretRevealed: false,
        sacredOath: 'Uphold the ancient charters',
        knownSecrets: [],
        hooksHeld: [],
        hooksOnMe: [],
        opinions: {},
        coatOfArms: realm.heraldry?.config
          ? cloneCoatOfArmsData(realm.heraldry)
          : generateUniqueHouseHeraldry(
              `${realm.id}_restore_${w.currentYear}`,
              buildUsedHeraldrySet(w),
              { isSovereign: true }
            ),
        isNobleHouse: true,
        hasPersonalBanner: true,
      };
      ensureCharacterPassions(freshMonarch);
      w.characters.push(freshMonarch);
      postFilterCharById.set(freshMonarch.id, freshMonarch);
      aliveSet.add(freshMonarch.id);
      realmAlive = [freshMonarch];
      livingByRealm.set(realm.id, realmAlive);
      if (freshMonarch.countyId) {
        let carr = livingByCounty.get(freshMonarch.countyId);
        if (!carr) { carr = []; livingByCounty.set(freshMonarch.countyId, carr); }
        carr.push(freshMonarch);
      }
    }

    // Ensure realm.rulerId points to a living character
    const prevRealmRulerId = realm.rulerId;
    const rawRuler = realm.rulerId ? postFilterCharById.get(realm.rulerId) : undefined;
    let ruler = rawRuler && rawRuler.isAlive ? rawRuler : undefined;
    if (!ruler) {
      const heirCandidate = realmAlive.find((c) => c.role === 'Crown Heir' || c.role === 'Heir' || c.role === 'Monarch');
      const gravitasSorted = heirCandidate
        ? []
        : realmAlive.slice().sort((a, b) => computeTotalGravitas(b.organicGravitas || { militaryAutonomy: 80, economicExtraction: 30, populistLoyalty: 60, lineagePrestige: 80, sovereignDebtHeld: 0 }) - computeTotalGravitas(a.organicGravitas || { militaryAutonomy: 80, economicExtraction: 30, populistLoyalty: 60, lineagePrestige: 80, sovereignDebtHeld: 0 }));
      ruler = heirCandidate || gravitasSorted[0];
      if (ruler) {
        const isContestedGravitasFallback = !heirCandidate && gravitasSorted.length >= 2;
        const rulerRank = getRealmSovereignRank(realm, ruler.gender);
        ruler.role = 'Monarch';
        ruler.title = `${rulerRank.rankTitle} of ${realmCleanName}`;
        ruler.titleTier = rulerRank.titleTier;
        ruler.liegeId = undefined;
        ruler.investitureYear = ruler.investitureYear ?? w.currentYear;
        realm.rulerId = ruler.id;
        LifestylePerksEngine.bindMonarchDefaults(ruler);
        if (isContestedGravitasFallback) {
          realm.tyranny = Math.min(100, (realm.tyranny || 0) + 10);
          ruler.dread = Math.min(100, (ruler.dread || 0) + 12);
          for (const rival of gravitasSorted.slice(1, 4)) {
            if (!rival.opinions) rival.opinions = {};
            rival.opinions[ruler.id] = Math.max(-100, (rival.opinions[ruler.id] ?? 0) - 25);
          }
        }
        if (prevRealmRulerId !== ruler.id) {
          if (!w.history) w.history = [];
          const curY = w.currentYear || 1042;
          const alreadyLogged = w.history.some(
            (ev) =>
              ev.year === curY &&
              (ev.category === 'Coronation' || ev.meta?.isSovereign === true) &&
              ev.realmId === realm.id &&
              ev.primaryActorId === ruler!.id &&
              ev.meta?.isSovereign !== false
          );
          if (!alreadyLogged) {
            const prevChar = prevRealmRulerId ? preCharById.get(prevRealmRulerId) : undefined;
            w.history.push({
              id: generateUniqueId('hist_coron'),
              year: curY,
              title: isContestedGravitasFallback
                ? `Contested Ascension: ${ruler.name} Seizes ${realm.name}`
                : `Coronation of ${ruler.name} of ${realm.name}`,
              category: 'Coronation',
              description: isContestedGravitasFallback
                ? `${ruler.name} seized the vacant throne of ${realm.name} over rival claimants${prevChar ? ` following ${prevChar.name}` : ''}, sparking immediate noble resentment.`
                : `${ruler.name} ascended the throne of ${realm.name}${prevChar ? ` following ${prevChar.name}` : ''}.`,
              primaryActorId: ruler.id,
              secondaryActorId: prevRealmRulerId,
              realmId: realm.id,
              meta: { isSovereign: true, fromRulerId: prevRealmRulerId, toRulerId: ruler.id },
            });
          }
        }
      }
    }
    if (ruler) {
      LifestylePerksEngine.bindMonarchDefaults(ruler);
    }

    // Replenish a living Heir & basic court if court shrunk below 4 nobles
    const hasHeir = realmAlive.some(
      (c) =>
        c.id !== ruler?.id &&
        (c.role === 'Crown Heir' ||
          c.role === 'Heir' ||
          c.role === 'Child' ||
          c.role === 'Cadet Prince' ||
          c.role === 'Cadet Princess' ||
          c.role === 'Noble Scion')
    );
    if (!hasHeir && ruler) {
      const heirMale = worldRand(w, 'heir_replenish', ruler.id, 'gender') < 0.82;
      const existingRealmFirsts = realmAlive.map((c) => c.name);
      const heirFirst = generateCultureAwareFirstName(
        realm.culture,
        heirMale ? 'male' : 'female',
        existingRealmFirsts,
        `${realm.id}_heir_${w.currentYear}_${w.characters.length}`
      );
      if (!sanitizeHouseName(ruler.houseName)) {
        const capBurg = (realm.capitalBurgId ? preBurgById.get(realm.capitalBurgId) : undefined) || (preBurgsByRealm.get(realm.id) || [])[0];
        ensureDynastyOnTitleGrant(ruler, capBurg, w);
      }
      const heirHouse = sanitizeHouseName(ruler.houseName) || generateCultureAwareHouseName(realm.culture, undefined, realmCleanName);
      const rulerRankForHeir = getRealmSovereignRank(realm, ruler.gender);
      const heirStyle = getHeirStyleForRealm(
        realm,
        rulerRankForHeir.titleTier,
        heirMale ? 'male' : 'female'
      );
      const heirChar: Character = {
        id: generateUniqueId('char_heir'),
        name: `${heirFirst} of House ${heirHouse}`,
        houseName: heirHouse,
        houseMotto: ruler.houseMotto || 'Honor Above All',
        title: heirStyle.title,
        role: rulerRankForHeir.isRoyalOrHigher ? 'Crown Heir' : 'Heir',
        titleTier: heirStyle.titleTier,
        gender: heirMale ? 'male' : 'female',
        age: 18 + Math.floor(worldRand(w, 'heir_replenish', ruler.id, 'age') * 10),
        birthYear: (w.currentYear || 1042) - 22,
        investitureYear: w.currentYear || 1042,
        isAlive: true,
        realmId: realm.id,
        countyId: ruler.countyId,
        provinceId: ruler.provinceId,
        liegeId: ruler.id,
        knownFatherId: ruler.gender === 'male' ? ruler.id : undefined,
        motherId: ruler.gender === 'female' ? ruler.id : undefined,
        baseDiplomacy: 10 + Math.floor(worldRand(w, 'heir_replenish', ruler.id, 'dip') * 5),
        baseMartial: 10 + Math.floor(worldRand(w, 'heir_replenish', ruler.id, 'mar') * 5),
        baseStewardship: 10 + Math.floor(worldRand(w, 'heir_replenish', ruler.id, 'ste') * 4),
        baseIntrigue: 8 + Math.floor(worldRand(w, 'heir_replenish', ruler.id, 'int') * 5),
        baseLearning: 9 + Math.floor(worldRand(w, 'heir_replenish', ruler.id, 'lea') * 4),
        baseProwess: 10 + Math.floor(worldRand(w, 'heir_replenish', ruler.id, 'pro') * 5),
        personalityTraits: ['Brave', 'Honest', 'Diligent'],
        v17Traits: ['Brave', 'Honest', 'Diligent'],
        congenitalTraits: [],
        physicalHealthTraits: [],
        commanderTraits: [],
        lifestyleTraits: [],
        aiArchetype: 'Honorable Paragon',
        stress: 5,
        stressLevel: 0,
        dread: 5,
        prestige: 160,
        piety: 80,
        treasury: 115,
        menAtArms: 75,
        ambition: 'Prepare for lawful succession',
        tragicFlaw: 'Youthful impatience',
        darkSecret: 'None',
        darkSecretRevealed: false,
        sacredOath: 'Serve the Crown faithfully',
        knownSecrets: [],
        hooksHeld: [],
        hooksOnMe: [],
        opinions: { [ruler.id]: 45 },
        isNobleHouse: true,
        hasPersonalBanner: false,
        coatOfArms: ruler.coatOfArms
          ? cloneCoatOfArmsData(ruler.coatOfArms)
          : generateUniqueHouseHeraldry(
              `${realm.id}_House_${ruler.houseName}`,
              buildUsedHeraldrySet(w),
              { isSovereign: true }
            ),
      };
      ensureCharacterPassions(heirChar);
      ruler.heirId = heirChar.id;
      if (!ruler.children) ruler.children = [];
      ruler.children.push(heirChar.id);
      w.characters.push(heirChar);
      postFilterCharById.set(heirChar.id, heirChar);
      aliveSet.add(heirChar.id);
      realmAlive.push(heirChar);
      if (heirChar.countyId) {
        let carr = livingByCounty.get(heirChar.countyId);
        if (!carr) { carr = []; livingByCounty.set(heirChar.countyId, carr); }
        carr.push(heirChar);
      }
    }

    // Ensure no minor (<16) holds a non-monarch active court orbit or adult council office
    for (const c of realmAlive) {
      if ((c.age ?? 0) < 16 && c.id !== ruler?.id) {
        if (COUNCIL_OFFICES.some((o) => o.role === c.role)) {
          c.role = 'Child';
          c.title = `Youth of ${realm.name}`;
        }
        if (c.courtPosition && c.courtPosition.orbit !== 'NONE') {
          c.courtPosition.orbit = 'NONE';
        }
      }
    }

    // Fill vacant Council seats by promoting living adult (16+) non-monarch realm nobles
    for (const office of COUNCIL_OFFICES) {
      const holder = realmAlive.find((c) => c.role === office.role && c.isAlive && (c.age ?? 0) >= 16);
      if (!holder && ruler) {
        const candidate = realmAlive.find(
          (c) =>
            c.id !== ruler!.id &&
            (c.age ?? 0) >= 16 &&
            c.role !== 'Crown Heir' &&
            c.role !== 'Heir' &&
            !COUNCIL_OFFICES.some((o) => o.role === c.role) &&
            !c.isImprisoned &&
            !c.isMonk
        );
        if (candidate) {
          candidate.role = office.role;
          candidate.title = `${office.titlePrefix} of ${realm.name}`;
          candidate.courtPosition = {
            orbit: 'INNER_RING',
            capitalSecrets: candidate.courtPosition?.capitalSecrets ?? 15,
            capitalBottlenecks: candidate.courtPosition?.capitalBottlenecks ?? 20,
            capitalFavors: candidate.courtPosition?.capitalFavors ?? 15,
            decayPressure: 0,
          };
        }
      }
    }
  }

  // 3. Guarantee w.monarchId, counties, burgs, holdings, armies, activeWars, factions only point to alive IDs
  const cleanupRealmById = new Map((w.realms || []).map((r) => [r.id, r]));
  const cleanupRealmByColor = new Map((w.realms || []).map((r) => [r.color, r]));
  const firstLivingRealmRulerId = (w.realms || []).find((r) => r.rulerId && aliveSet.has(r.rulerId))?.rulerId;
  const cleanupCountyById = new Map((w.counties || []).map((ct) => [ct.id, ct]));
  const cleanupBurgById = preBurgById;
  const cleanupHoldingById = new Map((w.holdings || []).map((hh) => [hh.id, hh]));
  const cleanupArmyById = new Map((w.armies || []).map((am) => [am.id, am]));
  const cleanupWarById = new Map((w.activeWars || []).map((wr) => [wr.id, wr]));
  const cleanupCharById = postFilterCharById;

  const primaryRealmRuler = w.realms?.[0]?.rulerId;
  if (!w.monarchId || !aliveSet.has(w.monarchId)) {
    w.monarchId = primaryRealmRuler && aliveSet.has(primaryRealmRuler) ? primaryRealmRuler : firstLivingChar?.id;
  }

  for (const county of w.counties || []) {
    if (!county.rulerId || !aliveSet.has(county.rulerId)) {
      const realm = cleanupRealmById.get(county.realmId);
      const realmRuler = realm?.rulerId ? cleanupCharById.get(realm.rulerId) : undefined;
      const fallbackOwner =
        livingByCounty.get(county.id)?.[0] ||
        (realmRuler && realmRuler.isAlive !== false ? realmRuler : undefined) ||
        livingByRealm.get(county.realmId)?.[0] ||
        firstLivingChar;
      if (fallbackOwner) county.rulerId = fallbackOwner.id;
    }
  }

  for (const burg of w.burgs || []) {
    if (!burg.ownerId || !aliveSet.has(burg.ownerId)) {
      const county = cleanupCountyById.get(burg.countyId);
      const realm = cleanupRealmById.get(burg.stateId);
      const ctChar = county?.rulerId ? cleanupCharById.get(county.rulerId) : undefined;
      const rlChar = realm?.rulerId ? cleanupCharById.get(realm.rulerId) : undefined;
      const successor =
        (ctChar && ctChar.isAlive !== false ? ctChar : undefined) ||
        (rlChar && rlChar.isAlive !== false ? rlChar : undefined) ||
        firstLivingChar;
      if (successor) {
        burg.ownerId = successor.id;
        burg.rulerTitle = successor.title;
      }
    }
  }

  for (const holding of w.holdings || []) {
    if (!holding.ownerId || !aliveSet.has(holding.ownerId)) {
      const strippedId = holding.id.startsWith('holding_') ? holding.id.slice(8) : holding.id;
      const matchingBurg = cleanupBurgById.get(holding.id) || cleanupBurgById.get(strippedId);
      const county = cleanupCountyById.get(holding.provinceId);
      const bgChar = matchingBurg?.ownerId ? cleanupCharById.get(matchingBurg.ownerId) : undefined;
      const ctChar = county?.rulerId ? cleanupCharById.get(county.rulerId) : undefined;
      const monChar = w.monarchId ? cleanupCharById.get(w.monarchId) : undefined;
      const successor =
        (bgChar && bgChar.isAlive !== false ? bgChar : undefined) ||
        (ctChar && ctChar.isAlive !== false ? ctChar : undefined) ||
        (monChar && monChar.isAlive !== false ? monChar : undefined) ||
        firstLivingChar;
      if (successor) holding.ownerId = successor.id;
    }
  }

  for (const war of w.activeWars || []) {
    if (!aliveSet.has(war.attackerLeaderId)) {
      const realm = cleanupRealmById.get(war.attackerRealmId);
      if (realm?.rulerId && aliveSet.has(realm.rulerId)) war.attackerLeaderId = realm.rulerId;
    }
    if (!aliveSet.has(war.defenderLeaderId)) {
      const realm = cleanupRealmById.get(war.defenderRealmId);
      if (realm?.rulerId && aliveSet.has(realm.rulerId)) war.defenderLeaderId = realm.rulerId;
    }
  }

  for (const army of w.armies || []) {
    const curCmd = army.commanderId ? cleanupCharById.get(army.commanderId) : undefined;
    const cmdInvalid =
      !curCmd ||
      !aliveSet.has(curCmd.id) ||
      isCharacterPregnant(curCmd) ||
      getHealthCombatEffects(curCmd).commandLocked;
    if (army.commanderId && cmdInvalid) {
      const aRealm = (army.realmId ? cleanupRealmById.get(army.realmId) : undefined) || cleanupRealmByColor.get(army.color);
      const leaderId = aliveSet.has(army.attackerId)
        ? army.attackerId
        : aRealm?.rulerId && aliveSet.has(aRealm.rulerId)
        ? aRealm.rulerId
        : firstLivingRealmRulerId;
      const leaderObj = leaderId ? cleanupCharById.get(leaderId) : undefined;
      if (aRealm && leaderObj) {
        const replacement = ArmyCommandEngine.pickDefaultCommander(leaderObj, aRealm.id, w);
        army.commanderId = replacement.id;
        army.commanderName = `${getCharacterRankTitle(replacement, w)} ${replacement.name}`;
      } else if (leaderId && leaderObj && !isCharacterPregnant(leaderObj)) {
        army.commanderId = leaderId;
        army.commanderName = `${getCharacterRankTitle(leaderObj, w)} ${leaderObj.name}`;
      }
    }
    if (!aliveSet.has(army.attackerId)) {
      const war = army.warId ? cleanupWarById.get(army.warId) : undefined;
      if (war) army.attackerId = army.isDefender ? war.defenderLeaderId : war.attackerLeaderId;
    }
    if (!aliveSet.has(army.defenderId)) {
      const war = army.warId ? cleanupWarById.get(army.warId) : undefined;
      if (war) army.defenderId = army.isDefender ? war.attackerLeaderId : war.defenderLeaderId;
    }
  }

  for (const siege of w.activeSieges || []) {
    if (!aliveSet.has(siege.attackerCommanderId)) {
      const besieger = cleanupArmyById.get(siege.besiegerArmyId);
      const fallbackAtk =
        (besieger?.commanderId && aliveSet.has(besieger.commanderId) ? besieger.commanderId : undefined) ||
        (besieger?.attackerId && aliveSet.has(besieger.attackerId) ? besieger.attackerId : undefined) ||
        w.monarchId;
      if (fallbackAtk) siege.attackerCommanderId = fallbackAtk;
    }
    if (!aliveSet.has(siege.defenderLeaderId)) {
      const h = cleanupHoldingById.get(siege.holdingId);
      const stripped = siege.holdingId.startsWith('holding_') ? siege.holdingId.slice(8) : siege.holdingId;
      const b = cleanupBurgById.get(siege.holdingId) || cleanupBurgById.get(stripped);
      const r = b ? cleanupRealmById.get(b.stateId) : undefined;
      const fallbackDef =
        (h?.ownerId && aliveSet.has(h.ownerId) ? h.ownerId : undefined) ||
        (r?.rulerId && aliveSet.has(r.rulerId) ? r.rulerId : undefined) ||
        w.monarchId;
      if (fallbackDef) siege.defenderLeaderId = fallbackDef;
    }
  }

  if (w.factions) {
    const monarchRealmMap = new Map<string, string>();
    for (const r of w.realms || []) {
      if (r.rulerId) monarchRealmMap.set(r.rulerId, r.id);
    }
    const charRealmById = new Map<string, string>();
    for (const ch of w.characters || []) {
      if (ch.id && ch.realmId) charRealmById.set(ch.id, ch.realmId);
    }
    const dedupedFactions: typeof w.factions = [];
    const byLeader = new Map<string, (typeof w.factions)[number]>();
    for (const rawF of w.factions) {
      // A reigning monarch cannot lead or join a seditious faction against their own throne
      const survivingMembers = Array.from(
        new Set(
          rawF.members.filter((id) => {
            if (!aliveSet.has(id)) return false;
            const ruledRealm = monarchRealmMap.get(id);
            if (!ruledRealm) return true;
            const factionRealm = charRealmById.get(rawF.leaderId);
            if (factionRealm === ruledRealm) return false;
            const targetRealm = w.realms?.find((r) => r.id === ruledRealm);
            if (targetRealm && rawF.name.includes(targetRealm.name)) return false;
            return true;
          })
        )
      );
      if (survivingMembers.length === 0) continue;
      const rawLeaderRuled = monarchRealmMap.get(rawF.leaderId);
      const rawLeaderMatchesName =
        rawLeaderRuled &&
        w.realms?.some((r) => r.id === rawLeaderRuled && rawF.name.includes(r.name));
      let nextLeader =
        aliveSet.has(rawF.leaderId) &&
        !rawLeaderMatchesName &&
        survivingMembers.includes(rawF.leaderId)
          ? rawF.leaderId
          : undefined;
      if (!nextLeader) {
        nextLeader = survivingMembers.find((id) => !byLeader.has(id)) || survivingMembers[0];
      }
      const existingSameLeader = byLeader.get(nextLeader);
      if (existingSameLeader) {
        existingSameLeader.members = Array.from(new Set([...existingSameLeader.members, ...survivingMembers]));
        existingSameLeader.ultimatumIssued = Boolean(existingSameLeader.ultimatumIssued || rawF.ultimatumIssued);
      } else {
        const cleaned = {
          ...rawF,
          leaderId: nextLeader,
          members: survivingMembers.includes(nextLeader) ? survivingMembers : [nextLeader, ...survivingMembers],
        };
        byLeader.set(nextLeader, cleaned);
        dedupedFactions.push(cleaned);
      }
    }
    w.factions = dedupedFactions;
  }

  reconcileFeudalHierarchy(w);
  demoteUnlandedNoblesToClaimants(w);

  // 4. Scrub transient active links from living character objects while preserving genealogical spouse/parent lineage,
  // and release bloated transient arrays/maps on deceased characters to keep RAM and snapshots lean.
  for (const char of w.characters) {
    if (char.isAlive === false) {
      if (char.activeThoughts && char.activeThoughts.length > 0) char.activeThoughts = undefined;
      if (char.opinions && Object.keys(char.opinions).length > 0) char.opinions = {};
      if (char.hooksHeld && char.hooksHeld.length > 0) char.hooksHeld = [];
      if (char.hooksOnMe && char.hooksOnMe.length > 0) char.hooksOnMe = [];
      if (char.knownSecrets && char.knownSecrets.length > 0) char.knownSecrets = [];
      if (char.activeScheme) char.activeScheme = undefined;
      if (char.memories && char.memories.length > 6) char.memories = char.memories.slice(0, 6);
      continue;
    }
    if (char.rivalId && !aliveSet.has(char.rivalId)) char.rivalId = undefined;
    if (char.friendId && !aliveSet.has(char.friendId)) char.friendId = undefined;
    if (char.loverId && !aliveSet.has(char.loverId)) char.loverId = undefined;
    if (char.trueLoveId && !aliveSet.has(char.trueLoveId)) char.trueLoveId = undefined;
    if (char.guardianId && !aliveSet.has(char.guardianId)) char.guardianId = undefined;
    if (char.regentId && !aliveSet.has(char.regentId)) char.regentId = undefined;
    if (char.liegeId && !aliveSet.has(char.liegeId)) {
      const realm = cleanupRealmById.get(char.realmId);
      char.liegeId = realm && realm.rulerId !== char.id ? realm.rulerId : undefined;
    }
    if (char.heirId && !aliveSet.has(char.heirId)) {
      const nextLine = SuccessionEngine.getSuccessionLine(char, w);
      const nextHeir = nextLine[0];
      char.heirId = nextHeir?.id;
      if (nextHeir) {
        const realm = cleanupRealmById.get(char.realmId);
        if (realm && realm.rulerId === char.id) {
          const sovTier = char.titleTier || getRealmSovereignRank(realm, char.gender).titleTier;
          if (!nextHeir.titleTier || getTitleTierRank(nextHeir.titleTier) >= getTitleTierRank(sovTier)) {
            const heirStyle = getHeirStyleForRealm(realm, sovTier, nextHeir.gender || 'male');
            nextHeir.titleTier = heirStyle.titleTier;
          }
        }
      }
    }
    if (char.vassalIds) {
      char.vassalIds = char.vassalIds.filter((id) => aliveSet.has(id));
    }
    if (char.activeScheme && !aliveSet.has(char.activeScheme.targetId)) {
      char.activeScheme = undefined;
    }
    if (char.opinions) {
      for (const key of Object.keys(char.opinions)) {
        if (deadIds.has(key) || !aliveSet.has(key)) {
          delete char.opinions[key];
        }
      }
    }
  }
}

// ============================================================================
// 2. GENETICS & REPRODUCTION ENGINE
// ============================================================================

export class GeneticsEngine {
  static areSiblings(a: Character, b: Character): boolean {
    if (a.id === b.id) return false;
    return (
      (Boolean(a.motherId) && a.motherId === b.motherId) ||
      (Boolean(a.realFatherId) && a.realFatherId === b.realFatherId)
    );
  }

  static areCousins(a: Character, b: Character, w: WorldState): boolean {
    const aParents = [a.motherId, a.realFatherId].filter(Boolean).map(id => w.characters.find(c => c.id === id)).filter(Boolean) as Character[];
    const bParents = [b.motherId, b.realFatherId].filter(Boolean).map(id => w.characters.find(c => c.id === id)).filter(Boolean) as Character[];

    for (const ap of aParents) {
      for (const bp of bParents) {
        if (ap.id !== bp.id && GeneticsEngine.areSiblings(ap, bp)) {
          return true;
        }
      }
    }
    return false;
  }

  static generate(mother: Character | undefined, father: Character | undefined, w: WorldState): string[] {
    const chosen: string[] = [];
    const parents = [mother, father].filter(Boolean) as Character[];
    const RARE_HEREDITARY_TRAITS = new Set([
      'Genius', 'Genius_Blood', 'Herculean', 'Herculean_Blood', 'Blessed_Blood',
      'Pure-Blooded', 'Beautiful_Blood', 'Beautiful', 'Giant', 'Dwarf', 'Albino',
      'Scaly', 'Hunchbacked', 'Bleeder', 'Imbecile', 'Hideous', 'Feeble',
      'Lunatic', 'Lunatic_Blood', 'Cursed_Blood', 'Possessed', 'Leprous',
    ]);

    const tryPush = (tName: string) => {
      if (isTraitCompatibleWith(chosen, tName)) {
        chosen.push(tName);
      }
    };

    // 1. Inherit Physical & Mental traits from parents (rarity-gated so special/rare traits remain scarce)
    for (const p of parents) {
      const pTraits = p.v17Traits || p.personalityTraits || [];
      for (const tName of pTraits) {
        const def = V17_TRAIT_DB[tName];
        if (def && def.inheritable && (def.category === 'PHYSICAL' || def.category === 'MENTAL')) {
          const inheritProb = RARE_HEREDITARY_TRAITS.has(tName) ? 0.10 : 0.18;
          if (worldRand(w, 'genetics', `${mother?.id || 'nm'}:${father?.id || 'nf'}`, `inh:${p.id}:${tName}`) < inheritProb) tryPush(tName);
        }
      }
    }

    // 2. Behavioral personality traits (pick 1-3 randomly, excluding all incompatible traits)
    const behavioralDefs = Object.values(V17_TRAIT_DB).filter(
      (t) => t.category === 'BEHAVIORAL' && t.minAge === 0 && !t.reqEvent
    );
    const count = 1 + Math.floor(worldRand(w, 'genetics', `${mother?.id || 'nm'}:${father?.id || 'nf'}`, `bcount:${w.characters?.length || 0}`) * 3);
    let attempts = 0;
    let behavioralAdded = 0;
    while (behavioralAdded < count && attempts < 20 && behavioralDefs.length > 0) {
      attempts++;
      const pick =
        behavioralDefs[
          Math.floor(
            worldRand(w, 'genetics', `${mother?.id || 'nm'}:${father?.id || 'nf'}`, `bpick:${w.characters?.length || 0}:${attempts}`) *
              behavioralDefs.length
          )
        ];
      if (isTraitCompatibleWith(chosen, pick.name)) {
        chosen.push(pick.name);
        behavioralAdded++;
      }
    }

    // 3. Inbreeding checks (Inbred restricted strictly to close consanguinity, never stacked with Pure-Blooded / Blessed_Blood)
    if (mother && father) {
      if (GeneticsEngine.areSiblings(mother, father)) {
        if (worldRand(w, 'genetics', `${mother.id}:${father.id}`, `inbred_sib:${w.characters?.length || 0}`) < 0.25) {
          for (let i = chosen.length - 1; i >= 0; i--) {
            if (chosen[i] === 'Pure-Blooded' || chosen[i] === 'Blessed_Blood') chosen.splice(i, 1);
          }
          tryPush('Inbred');
        }
      } else if (GeneticsEngine.areCousins(mother, father, w)) {
        if (worldRand(w, 'genetics', `${mother.id}:${father.id}`, `inbred_cuz:${w.characters?.length || 0}`) < 0.03 && !chosen.includes('Pure-Blooded') && !chosen.includes('Blessed_Blood')) {
          tryPush('Inbred');
        }
      }
      // Congenital bloodlines pass-through (restricted probabilities for rare bloodlines)
      for (const t of Object.values(V17_TRAIT_DB)) {
        if (t.category === 'CONGENITAL' && parents.some(p => (p.v17Traits || []).includes(t.name))) {
          const congProb = RARE_HEREDITARY_TRAITS.has(t.name) ? 0.08 : 0.18;
          if (worldRand(w, 'genetics', `${mother.id}:${father.id}`, `cong:${t.name}:${w.characters?.length || 0}`) < congProb) tryPush(t.name);
        }
      }
    }

    return chosen;
  }
}

// ============================================
// 3. LUST, PREGNANCY & DYNASTY ENGINE
// ============================================

export class LustAndDynastyEngine {
  static getAgeLibido(age: number): number {
    if (age < 20) return 30.0;
    if (age < 35) return 50.0;
    if (age < 50) return 40.0;
    if (age < 65) return 25.0;
    return 15.0;
  }

  static process(c: Character, w: WorldState, monthsDelta: number = 1, sharedIdx?: WorldTickIndex): void {
    if (!c.isAlive) return;
    const isFemale = c.gender === 'female';
    const hasPregState = c.monthsPregnant !== undefined && c.monthsPregnant >= 0;
    const hasPartner = Boolean(c.loverId || c.spouseId);

    // Only compute full libido/fertility hook multiplier when needed
    const needsFertility = isFemale && (hasPregState || (c.age >= 16 && c.age <= 48 && hasPartner));
    const baseLibido = LustAndDynastyEngine.getAgeLibido(c.age);
    const suppression = c.loverId ? 0.5 : 0.0;
    const fertilityMod = needsFertility
      ? getHookMultiplier(c.v17Traits || c.personalityTraits || [], 'FERTILITY')
      : 1.0;
    c.netLibidoPressure = Math.max(0.0, baseLibido * fertilityMod * (1.0 - suppression));

    if (!isFemale) return;

    const hasPhysPreg = Boolean(c.physicalHealthTraits?.includes('Pregnant'));
    const hasV17Preg = Boolean(c.v17Traits?.includes('Pregnant'));
    const hasPregnantTrait = hasPhysPreg || hasV17Preg;
    if (hasPregnantTrait && !hasPregState) {
      c.monthsPregnant = 0;
      if (!c.pregnantBy) c.pregnantBy = c.loverId || c.spouseId;
      if (c.conceivedInWedlockWith === undefined && c.spouseId && c.pregnantBy === c.spouseId) {
        c.conceivedInWedlockWith = c.spouseId;
      }
    }

    // Tick postpartum recovery cooldown before allowing new conception
    if ((c.postpartumCooldownMonths || 0) > 0) {
      c.postpartumCooldownMonths = Math.max(0, (c.postpartumCooldownMonths || 0) - Math.max(1, monthsDelta));
    }

    // Advance Pregnancy (9-month gestation -> Miscarriage / Stillbirth / Live Birth)
    if (c.monthsPregnant !== undefined && c.monthsPregnant >= 0) {
      if (!hasPhysPreg) {
        if (!c.physicalHealthTraits) c.physicalHealthTraits = [];
        c.physicalHealthTraits.push('Pregnant');
        syncCharacterTraits(c);
      }

      c.monthsPregnant += Math.max(1, monthsDelta);
      if (c.monthsPregnant >= 9) {
        c.monthsPregnant = undefined;
        c.physicalHealthTraits = (c.physicalHealthTraits || []).filter((t) => t !== 'Pregnant');
        c.v17Traits = (c.v17Traits || []).filter((t) => t !== 'Pregnant');
        syncCharacterTraits(c);
        LustAndDynastyEngine.resolvePregnancyOutcome(c, w, sharedIdx);
      }
      return;
    }

    // Check Conception (female 16-44 with an opposite-sex partner, zero postpartum cooldown)
    const rawLover = c.loverId ? (sharedIdx ? sharedIdx.charById.get(c.loverId) : w.characters.find((x) => x.id === c.loverId)) : undefined;
    const rawSpouse = c.spouseId ? (sharedIdx ? sharedIdx.charById.get(c.spouseId) : w.characters.find((x) => x.id === c.spouseId)) : undefined;
    const bioPartner =
      rawLover && rawLover.isAlive !== false && rawLover.gender !== c.gender
        ? rawLover
        : rawSpouse && rawSpouse.isAlive !== false && rawSpouse.gender !== c.gender
        ? rawSpouse
        : undefined;
    const partnerId = bioPartner?.id;
    if (c.age >= 16 && c.age <= 44 && partnerId && (c.postpartumCooldownMonths || 0) <= 0) {
      const cRealm = sharedIdx ? sharedIdx.realmById.get(c.realmId) : w.realms?.find((r) => r.id === c.realmId);
      const cRel = ReligionEngine.getCompiledReligion(w, c.religionId || cRealm?.religionId || cRealm?.religion);
      const cCult = CultureEngine.getCompiledCulture(w, c.cultureId || c.realmCultureId || cRealm?.cultureId || cRealm?.culture);
      const livingTotal = sharedIdx ? sharedIdx.livingChars.length : (w.characters || []).length;
      const isRoyalOrHeir =
        c.role === 'Monarch' || c.role === 'Consort' || c.role === 'Heir' || c.role === 'Crown Heir' ||
        (cRealm?.rulerId === c.id) || (cRealm?.rulerId === c.spouseId);

      // Module 1.2: Annual conception probability curve converted to monthly step probability
      const annualConceptionProb =
        c.age <= 19 ? 0.18
        : c.age <= 29 ? 0.35
        : c.age <= 34 ? 0.26
        : c.age <= 39 ? 0.15
        : 0.05;

      // Count living children for >= 4 density dampener (0.75x) instead of hard cap on landed couples
      const pool = sharedIdx ? sharedIdx.livingChars : (w.characters || []);
      let livingKidsCount = 0;
      for (let ki = 0; ki < pool.length; ki++) {
        const x = pool[ki];
        if (x.isAlive !== false && x.motherId === c.id) livingKidsCount++;
      }
      const densityMult = livingKidsCount >= 4 ? 0.75 : 1.0;

      // Check home settlement food security for FAMINE penalty (0.6x)
      const homeBurg = (sharedIdx ? sharedIdx.burgsByRealm.get(c.realmId) : w.burgs?.filter((b) => b.stateId === c.realmId))
        ?.find((b) => (c.homeBurgId && b.id === c.homeBurgId) || (c.countyId && b.countyId === c.countyId)) ||
        (sharedIdx ? sharedIdx.burgsByRealm.get(c.realmId)?.[0] : w.burgs?.find((b) => b.stateId === c.realmId));
      const famineMult = homeBurg?.foodSecurity === 'FAMINE' || homeBurg?.isStarving ? 0.6 : 1.0;

      // Gentle global performance safety brake only for unlanded non-noble households at extreme pop counts
      const isNobleOrLanded = isRoyalOrHeir || isLandedNobleCharacter(c, w, sharedIdx);
      const crowdMult =
        livingTotal > 2500 ? (isNobleOrLanded ? 0.75 : 0.15)
        : livingTotal > 1800 ? (isNobleOrLanded ? 0.92 : 0.45)
        : 1.0;

      // House-level carrying capacity dampener: exempt rulers & heirs without heirs
      const cHouseKey = sanitizeHouseName(c.houseName).toLowerCase();
      let houseLivingScions = 0;
      if (cHouseKey && cHouseKey !== 'commoners') {
        for (let hi = 0; hi < pool.length; hi++) {
          const hx = pool[hi];
          if (hx.isAlive !== false && sanitizeHouseName(hx.houseName).toLowerCase() === cHouseKey) {
            houseLivingScions++;
          }
        }
      }
      const needsDynasticHeir = isNobleOrLanded && livingKidsCount < 2;
      const houseCapMult = needsDynasticHeir
        ? 1.0 // Reigning rulers & heirs seeking children are NEVER sterilized
        : isRoyalOrHeir
        ? (houseLivingScions >= 55 ? 0.0 : houseLivingScions >= 45 ? 0.20 : houseLivingScions >= 35 ? 0.50 : 1.0)
        : (houseLivingScions >= 38 ? 0.0 : houseLivingScions >= 28 ? 0.15 : houseLivingScions >= 20 ? 0.40 : 1.0);

      const stepAnnual = Math.max(
        0,
        Math.min(0.85, annualConceptionProb * densityMult * houseCapMult * famineMult * fertilityMod * (cRel?.fertilityMult ?? 1.0) * (cCult?.fertilityMult ?? 1.0) * crowdMult * (c.trueLoveId === partnerId ? 1.35 : 1.0))
      );
      const stepChance = 1 - Math.pow(1 - stepAnnual, Math.max(1, monthsDelta) / 12);

      if (worldRand(w, 'conception', c.id, partnerId) < stepChance) {
        c.monthsPregnant = 0;
        c.pregnantBy = partnerId;
        c.conceivedInWedlockWith = partnerId === c.spouseId ? c.spouseId : undefined;
        if (!c.physicalHealthTraits) c.physicalHealthTraits = [];
        if (!c.physicalHealthTraits.includes('Pregnant')) c.physicalHealthTraits.push('Pregnant');
        syncCharacterTraits(c);
        // Auto-delegate any active army commands held by a newly pregnant commander
        for (const army of w.armies || []) {
          if (army.commanderId === c.id) {
            const aRealmId = army.realmId || c.realmId;
            const aRealm = sharedIdx ? sharedIdx.realmById.get(aRealmId) : w.realms?.find((r) => r.id === aRealmId);
            const rawRuler = aRealm?.rulerId
              ? (sharedIdx ? sharedIdx.charById.get(aRealm.rulerId) : w.characters.find((x) => x.id === aRealm.rulerId))
              : undefined;
            const fallbackLeader = (rawRuler && rawRuler.isAlive !== false ? rawRuler : undefined) || c;
            const replacement = ArmyCommandEngine.pickDefaultCommander(fallbackLeader, aRealmId, w);
            if (replacement.id !== c.id) {
              army.commanderId = replacement.id;
              army.commanderName = `${getCharacterRankTitle(replacement, w)} ${replacement.name}`;
            }
          }
        }
      }
    }

    // Adultery & Private Liaison Discovery Roll (impact scaled by Religion & Culture laws)
    if (c.loverId && worldRand(w, 'adultery_discovery', c.id, c.loverId) < (c.spouseId ? 0.03 : 0.012)) {
      const spouse = c.spouseId ? (sharedIdx ? sharedIdx.charById.get(c.spouseId) : w.characters.find(x => x.id === c.spouseId)) : undefined;
      const lover = sharedIdx ? sharedIdx.charById.get(c.loverId) : w.characters.find(x => x.id === c.loverId);
      if (lover && lover.isAlive !== false) {
        const isSameSex = c.gender === lover.gender;
        const cRealm = sharedIdx ? sharedIdx.realmById.get(c.realmId) : w.realms?.find((r) => r.id === c.realmId);
        const cRel = ReligionEngine.getCompiledReligion(w, c.religionId || cRealm?.religionId || cRealm?.religion);
        const cCult = CultureEngine.getCompiledCulture(w, c.cultureId || c.realmCultureId || cRealm?.cultureId || cRealm?.culture);
        const compPolicy = cRel?.companionshipPolicy || 'discouraged';
        const courtPolicy = cRel?.unwedCourtshipPolicy || 'sanctioned_fine';
        const isStrict = isSameSex ? compPolicy === 'prohibited' : courtPolicy === 'restricted';
        const isPermissive = isSameSex
          ? (compPolicy === 'recognized' || compPolicy === 'sworn_brotherhood')
          : (courtPolicy === 'chartered' || courtPolicy === 'unregulated');

        // Apply opinion ripple across realm peers based on religion & culture
        const applyPeerScandal = (prestigePen: number, pietyPen: number, peerOpDelta: number, devoutOpDelta: number) => {
          c.prestige = Math.max(-150, (c.prestige || 0) - prestigePen);
          c.piety = Math.max(0, (c.piety || 0) - pietyPen);
          lover.prestige = Math.max(-150, (lover.prestige || 0) - Math.round(prestigePen * 0.75));
          const realmPeers = sharedIdx ? (sharedIdx.livingByRealm.get(c.realmId) || []) : w.characters.filter((x) => x.isAlive !== false && x.realmId === c.realmId);
          for (const peer of realmPeers) {
            if (peer.id === c.id || peer.id === lover.id || (spouse && peer.id === spouse.id)) continue;
            const pTraits = peer.v17Traits || peer.personalityTraits || [];
            const pDevout = peer.role === 'Court Chaplain' || peer.role === 'High Inquisitor' || pTraits.includes('Zealous');
            const pDelta = pDevout ? devoutOpDelta : peerOpDelta;
            if (pDelta !== 0) {
              if (!peer.opinions) peer.opinions = {};
              peer.opinions[c.id] = Math.max(-100, Math.min(100, (peer.opinions[c.id] ?? 0) + pDelta));
            }
          }
        };

        if (spouse && spouse.isAlive !== false) {
          c.loverId = undefined;
          lover.loverId = undefined;
          c.stress = Math.min(300, c.stress + (isStrict ? 65 : isPermissive ? 30 : 48));
          if (!spouse.grudges) spouse.grudges = [];
          spouse.grudges.push({ reason: isSameSex ? 'Betrayed in Discreet Liaison' : 'Cuckolded Me', value: -100, months: 240 });
          const spouseTraits = spouse.v17Traits || spouse.personalityTraits || [];
          if (!spouseTraits.includes('Betrayed')) {
            spouseTraits.push('Betrayed');
            spouse.v17Traits = spouseTraits;
          }
          if (isSameSex) {
            c.darkSecretRevealed = true;
            lover.darkSecretRevealed = true;
            if (compPolicy === 'prohibited') applyPeerScandal(55, 70, -16, -34);
            else if (compPolicy === 'discouraged') applyPeerScandal(25, 22, -6, -16);
            else if (compPolicy === 'sworn_brotherhood') applyPeerScandal(8, 5, 2, -6);
            else applyPeerScandal(5, 0, 0, -2);
          } else if (isStrict) {
            applyPeerScandal(42, 40, -8, -18);
          } else if (isPermissive) {
            applyPeerScandal(14, 5, -2, -5);
          } else {
            applyPeerScandal(26, 18, -5, -10);
          }

          const relLabel = cRel?.name || cCult?.name || 'court custom';
          w.history.push({
            id: generateUniqueId('hist_adultery_disc'),
            year: w.currentYear,
            title: isSameSex ? `Scandal: Prohibited Liaison Exposed` : `Scandal: Adultery Discovered!`,
            category: 'Dynastic Drama',
            description: isSameSex
              ? `${spouse.name} uncovered ${c.name}'s discreet same-sex liaison with ${lover.name}. Under ${relLabel} doctrine (${compPolicy.replace('_', ' ')}), the revelation ${isStrict ? 'ignited fierce condemnation at court' : isPermissive ? 'caused private turmoil without broad clerical censure' : 'stirred quiet disapproval among devout peers'}.`
              : `${spouse.name} discovered ${c.name}'s illicit affair with ${lover.name}! Under ${relLabel} norms, the scandal ${isStrict ? 'provoked grave moral censure and' : 'has'} torn the marriage.`,
            primaryActorId: spouse.id,
            secondaryActorId: c.id,
            realmId: c.realmId,
          });

          const willAccuse =
            isStrict
              ? (spouseTraits.includes('Wrathful') || spouseTraits.includes('Just') || spouseTraits.includes('Zealous') || worldRand(w, 'adultery_accuse', c.id, spouse.id) < 0.5)
              : (!isPermissive && (spouseTraits.includes('Wrathful') || spouseTraits.includes('Just')));
          if (willAccuse) {
            JusticeEngine.accuse(spouse, c, 'Adultery', w);
          } else {
            if (!spouse.v17SecretsHeld) spouse.v17SecretsHeld = [];
            spouse.v17SecretsHeld.push({
              secretType: 'Adultery',
              targetId: c.id,
              holderId: spouse.id,
              lethality: isStrict ? 92.0 : isPermissive ? 40.0 : 72.0,
            });
          }
        } else if (isSameSex && !c.darkSecretRevealed && isStrict && worldRand(w, 'adultery_expose', c.id, lover.id) < 0.45) {
          // Unmarried same-sex liaison exposed in a prohibitive faith
          c.darkSecretRevealed = true;
          lover.darkSecretRevealed = true;
          applyPeerScandal(35, 50, -14, -28);
          w.history.push({
            id: generateUniqueId('hist_comp_disc'),
            year: w.currentYear,
            title: `Court Whisper: ${c.name} Censured for Liaison`,
            category: 'Dynastic Drama',
            description: `Rival tongues exposed ${c.name}'s private same-sex attachment to ${lover.name}, drawing condemnation under ${cRel?.name || 'orthodox'} teaching.`,
            primaryActorId: c.id,
            secondaryActorId: lover.id,
            realmId: c.realmId,
          });
        }
      }
    }

    // Subtle Organic Courtly Liaison Roll (predominantly heterosexual ~94%, rare same-sex ~6%)
    if (!c.loverId && c.age >= 18 && c.age <= 52 && !c.isImprisoned && !c.isMonk && (c.netLibidoPressure || 0) >= 42) {
      const cTraits = c.v17Traits || c.personalityTraits || [];
      if (!cTraits.includes('Chaste') && worldRand(w, 'liaison', c.id, 'roll') < (cTraits.includes('Lustful') ? 0.004 : 0.0012)) {
        const realmPool = sharedIdx ? (sharedIdx.livingByRealm.get(c.realmId) || []) : w.characters.filter((x) => x.isAlive !== false && x.realmId === c.realmId);
        const wantSameSex = worldRand(w, 'liaison', c.id, 'samesex') < 0.06;
        const cands = realmPool.filter((p) =>
          p.id !== c.id &&
          p.id !== c.spouseId &&
          !p.loverId &&
          !p.isImprisoned &&
          !p.isMonk &&
          p.age >= 18 && p.age <= 52 &&
          Math.abs(p.age - c.age) <= 18 &&
          (wantSameSex ? p.gender === c.gender : p.gender !== c.gender) &&
          p.motherId !== c.id && c.motherId !== p.id &&
          p.knownFatherId !== c.id && c.knownFatherId !== p.id &&
          !(c.houseName && p.houseName && c.houseName === p.houseName && c.isNobleHouse !== false)
        );
        if (cands.length > 0) {
          const pick = cands[Math.floor(worldRand(w, 'liaison', c.id, 'pick') * cands.length)];
          c.loverId = pick.id;
          pick.loverId = c.id;
          if (wantSameSex) {
            c.darkSecret = `Maintains a discreet private bond with ${pick.name}`;
            c.darkSecretRevealed = false;
            pick.darkSecret = `Maintains a discreet private bond with ${c.name}`;
            pick.darkSecretRevealed = false;
          }
        }
      }
    }
  }

  static hasSurvivingHeirForCouple(mother: Character, father: Character | undefined, w: WorldState): boolean {
    const check = (parent?: Character) => {
      if (!parent) return false;
      if (parent.heirId) {
        const hr = w.characters.find((x) => x.id === parent.heirId && x.isAlive !== false);
        if (hr) return true;
      }
      return (parent.children || []).some((cid) =>
        w.characters.some((x) => x.id === cid && x.isAlive !== false)
      );
    };
    return check(mother) || check(father);
  }

  static resolvePregnancyOutcome(mother: Character, w: WorldState, sharedIdx?: WorldTickIndex): void {
    const father = mother.pregnantBy
      ? (sharedIdx ? sharedIdx.charById.get(mother.pregnantBy) : w.characters.find((c) => c.id === mother.pregnantBy))
      : mother.spouseId
      ? (sharedIdx ? sharedIdx.charById.get(mother.spouseId) : w.characters.find((c) => c.id === mother.spouseId))
      : undefined;
    const realm = sharedIdx ? sharedIdx.realmById.get(mother.realmId) : w.realms?.find((r) => r.id === mother.realmId);
    const homeBurg = (sharedIdx ? sharedIdx.burgsByRealm.get(mother.realmId) : w.burgs?.filter((b) => b.stateId === mother.realmId))
      ?.find((b) => (mother.homeBurgId && b.id === mother.homeBurgId) || (mother.countyId && b.countyId === mother.countyId)) ||
      (sharedIdx ? sharedIdx.burgsByRealm.get(mother.realmId)?.[0] : w.burgs?.find((b) => b.stateId === mother.realmId));
    const capBurg = realm?.capitalBurgId
      ? (w.burgs?.find((b) => b.id === realm.capitalBurgId) || homeBurg)
      : homeBurg;

    // Environmental & medical modifiers (Module 1.3)
    let miscRisk = mother.age >= 40 ? 0.45 : mother.age >= 35 ? 0.28 : 0.15;
    let stillRisk = mother.age >= 40 ? 0.08 : mother.age >= 35 ? 0.06 : 0.04;
    let envAdd = 0;

    if (homeBurg?.foodSecurity === 'FAMINE' || homeBurg?.isStarving) envAdd += 0.14;
    else if (homeBurg?.foodSecurity === 'RATIONED') envAdd += 0.05;

    const realmHasEpidemic = (w.epidemics || []).some((ep) => {
      if ((ep.monthsRemaining || 0) <= 0) return false;
      const realmProvs = new Set(
        (w.provinces || []).filter((p) => p.realmId === mother.realmId).map((p) => p.id)
      );
      return ep.infectedProvinceIds.some((pid) => pid === mother.provinceId || realmProvs.has(pid));
    });
    if (realmHasEpidemic) envAdd += 0.15;

    const isBesieged = Boolean(homeBurg && (w.activeSieges || []).some((s) => s.holdingId === homeBurg.id));
    const hasHighStress = (mother.stressLevel ?? 0) >= 2 || (mother.stress || 0) >= 150;
    if (isBesieged || mother.isImprisoned || mother.isBanished || hasHighStress) envAdd += 0.08;

    const hasLazarettoOrPhysician =
      Boolean(homeBurg?.buildings?.some((b) => /lazaret|hospital|infirmary|physician|almoner/i.test(b))) ||
      Boolean((w.characters || []).some((ch) => ch.isAlive !== false && ch.realmId === mother.realmId && ch.role === 'Court Physician'));
    const medicalReliefMult = hasLazarettoOrPhysician ? 0.8 : 1.0;

    miscRisk = Math.min(0.75, miscRisk + envAdd * 0.65);
    stillRisk = Math.min(0.35, (stillRisk + envAdd * 0.35) * medicalReliefMult);

    const isMonarchOrHeirSpouse = Boolean(
      realm &&
      (mother.id === realm.rulerId ||
        mother.spouseId === realm.rulerId ||
        mother.role === 'Monarch' ||
        mother.role === 'Crown Heir' ||
        mother.role === 'Heir' ||
        father?.role === 'Monarch' ||
        father?.role === 'Crown Heir' ||
        father?.role === 'Heir')
    );

    const outcomeRoll = worldRand(w, 'birth_outcome', mother.id, 'outcome');
    let outcome: 'miscarriage' | 'stillbirth' | 'live' = 'live';
    if (outcomeRoll < miscRisk) outcome = 'miscarriage';
    else if (outcomeRoll < miscRisk + stillRisk) outcome = 'stillbirth';

    // Reset pregnancy traits cleanly
    const clearPregnancy = () => {
      mother.pregnantBy = undefined;
      mother.conceivedInWedlockWith = undefined;
      mother.physicalHealthTraits = (mother.physicalHealthTraits || []).filter((t) => t !== 'Pregnant');
      mother.v17Traits = (mother.v17Traits || []).filter((t) => t !== 'Pregnant');
      syncCharacterTraits(mother);
    };

    if (outcome === 'miscarriage' || outcome === 'stillbirth') {
      const isStill = outcome === 'stillbirth';
      clearPregnancy();
      mother.postpartumCooldownMonths = isStill
        ? 9 + Math.floor(worldRand(w, 'birth_outcome', mother.id, 'cool_still') * 4) // 9-12 mo
        : 4 + Math.floor(worldRand(w, 'birth_outcome', mother.id, 'cool_misc') * 3); // 4-6 mo
      mother.consecutivePregnancyLosses = (mother.consecutivePregnancyLosses || 0) + 1;

      const hasHeir = LustAndDynastyEngine.hasSurvivingHeirForCouple(mother, father, w);

      // Module 2.2: Royal stillbirths add +30 Stress to both parents
      if (isStill && isMonarchOrHeirSpouse) {
        mother.stress = Math.min(300, (mother.stress || 0) + 30);
        if (father && father.isAlive !== false) {
          father.stress = Math.min(300, (father.stress || 0) + 30);
        }
      }

      // Maternal death risk (1% miscarriage, 4% stillbirth * medical relief)
      const matDeathRisk = (isStill ? 0.04 : 0.01) * medicalReliefMult;
      const motherDied = worldRand(w, 'birth_outcome', mother.id, 'mat_death') < matDeathRisk;

      // Module 2.1: Silent logging for routine losses; chronicle ONLY heir-critical royal tragedies
      if (isMonarchOrHeirSpouse && (!hasHeir || motherDied || (mother.consecutivePregnancyLosses || 0) >= 2)) {
        const capLabel = capBurg?.name || realm?.name || 'the Royal Court';
        if ((mother.consecutivePregnancyLosses || 0) >= 2 && !hasHeir) {
          w.history.push({
            id: generateUniqueId('hist_silent_nursery'),
            year: w.currentYear,
            title: `Silent Nursery in ${capLabel}`,
            category: 'Dynastic Drama',
            description: `${mother.name}${father ? ` and ${father.name}` : ''} endured another ${outcome} (${mother.consecutivePregnancyLosses} consecutive losses) with no living heir, deepening court anxiety over the succession.`,
            primaryActorId: mother.id,
            secondaryActorId: father?.id,
            realmId: mother.realmId,
          });
        } else if (
          isStill &&
          !hasHeir &&
          shouldReportScopedEvent(w, {
            realmId: mother.realmId,
            primaryActorId: mother.id,
            secondaryActorId: father?.id,
          })
        ) {
          w.history.push({
            id: generateUniqueId('hist_stillbirth'),
            year: w.currentYear,
            title: `Royal Stillbirth at ${capLabel}`,
            category: 'Dynastic Drama',
            description: `Grief gripped ${realm?.name || 'the court'} after ${mother.name} delivered a stillborn child, leaving the crown without a direct heir.`,
            primaryActorId: mother.id,
            secondaryActorId: father?.id,
            realmId: mother.realmId,
          });
        }
      }

      if (motherDied) {
        if (isMonarchOrHeirSpouse) {
          w.history.push({
            id: generateUniqueId('hist_mat_death'),
            year: w.currentYear,
            title: `Tragedy in Childbed: ${mother.name}`,
            category: 'Death',
            description: `${mother.name} succumbed to complications following a ${outcome} at age ${mother.age}, plunging ${realm?.name || 'the court'} into mourning.`,
            primaryActorId: mother.id,
            realmId: mother.realmId,
          });
        }
        killCharacter(mother, isStill ? 'Stillbirth Complications' : 'Childbed Fever', w, 'Disease & Illness');
      }
      return;
    }

    // LIVE BIRTH (1.5% Twin Chance, 18-24 month postpartum cooldown, 5% maternal fever * medical relief)
    mother.consecutivePregnancyLosses = 0;
    mother.postpartumCooldownMonths = 18 + Math.floor(worldRand(w, 'birth_outcome', mother.id, 'cool_live') * 7); // 18-24 mo
    const isTwins = worldRand(w, 'birth_outcome', mother.id, 'twins') < 0.015;
    const savedPregnantBy = mother.pregnantBy;
    const savedWedlock = mother.conceivedInWedlockWith;
    LustAndDynastyEngine.giveBirth(mother, w, { isSilentNonRoyal: !isMonarchOrHeirSpouse, twinIndex: isTwins ? 1 : 0 });
    if (isTwins) {
      mother.pregnantBy = savedPregnantBy;
      mother.conceivedInWedlockWith = savedWedlock;
      LustAndDynastyEngine.giveBirth(mother, w, { isSilentNonRoyal: !isMonarchOrHeirSpouse, twinIndex: 2 });
    }
    const feverRisk = 0.05 * medicalReliefMult;
    if (worldRand(w, 'birth_outcome', mother.id, 'fever') < feverRisk) {
      if (isMonarchOrHeirSpouse) {
        w.history.push({
          id: generateUniqueId('hist_mat_fever'),
          year: w.currentYear,
          title: `Death in Childbirth: ${mother.name}`,
          category: 'Death',
          description: `${mother.name} died of childbirth fever after delivering ${isTwins ? 'royal twins' : 'an heir'} at age ${mother.age}.`,
          primaryActorId: mother.id,
          realmId: mother.realmId,
        });
      }
      killCharacter(mother, 'Complications of Childbirth', w, 'Disease & Illness');
    }
  }

  static giveBirth(
    mother: Character,
    w: WorldState,
    opts?: { isSilentNonRoyal?: boolean; twinIndex?: number }
  ): void {
    // Hard carrying capacity brake inside giveBirth checks BOTH maternal and paternal/child houses
    // so patrilineal cross-house marriages cannot explode a single dynasty past ~40–55 living scions.
    const realFatherCheck = mother.pregnantBy
      ? w.characters.find((c) => c.id === mother.pregnantBy)
      : undefined;
    const spouseCheck = mother.spouseId
      ? w.characters.find((c) => c.id === mother.spouseId)
      : undefined;
    const motherHouse = sanitizeHouseName(mother.houseName).toLowerCase();
    const childHouse = sanitizeHouseName(
      (mother.conceivedInWedlockWith ? spouseCheck?.houseName : undefined) ||
        (spouseCheck && spouseCheck.id === mother.pregnantBy ? spouseCheck.houseName : undefined) ||
        realFatherCheck?.houseName ||
        mother.houseName
    ).toLowerCase();
    const isRoyalLine =
      mother.role === 'Monarch' ||
      mother.role === 'Crown Heir' ||
      Boolean(mother.spouseId && w.realms?.some((r) => r.rulerId === mother.spouseId)) ||
      Boolean(realFatherCheck && w.realms?.some((r) => r.rulerId === realFatherCheck.id));
    const isLandedLine = isRoyalLine || isLandedNobleCharacter(mother, w) || (spouseCheck && isLandedNobleCharacter(spouseCheck, w));
    const motherLivingKids = (mother.children || []).filter(cid => w.characters.some(x => x.id === cid && x.isAlive !== false)).length;
    const mustPreserveLine = isLandedLine && motherLivingKids < 2;

    const houseCap = isRoyalLine ? 55 : 38;
    const targetHouseToCheck = childHouse || motherHouse;
    if (!mustPreserveLine && targetHouseToCheck && targetHouseToCheck !== 'commoners') {
      let houseCount = 0;
      for (const c of w.characters || []) {
        if (c.isAlive !== false && sanitizeHouseName(c.houseName).toLowerCase() === targetHouseToCheck) {
          houseCount++;
        }
      }
      if (houseCount >= houseCap) {
        mother.monthsPregnant = undefined;
        mother.pregnantBy = undefined;
        mother.conceivedInWedlockWith = undefined;
        mother.physicalHealthTraits = (mother.physicalHealthTraits || []).filter((t) => t !== 'Pregnant');
        return;
      }
    }

    const realFather = w.characters.find(c => c.id === mother.pregnantBy);
    let isKnownBastard = false;
    let knownFatherId = mother.spouseId;

    const adulteryExposed = (mother.crimes || []).some(
      cr => cr.crimeType === 'Adultery' && (cr.monthRecorded ?? 0) >= ((w.month || 0) - 9)
    );

    if (mother.conceivedInWedlockWith) {
      knownFatherId = mother.conceivedInWedlockWith;
      isKnownBastard = false;
      mother.conceivedInWedlockWith = undefined;
    } else if (!mother.spouseId) {
      knownFatherId = realFather?.id;
      isKnownBastard = true;
    } else if (mother.spouseId !== mother.pregnantBy) {
      if (adulteryExposed) {
        knownFatherId = realFather?.id;
        isKnownBastard = true;
      } else {
        knownFatherId = mother.spouseId;
        if (realFather) {
          if (!realFather.v17SecretsHeld) realFather.v17SecretsHeld = [];
          realFather.v17SecretsHeld.push({
            secretType: 'Illegitimate_Child',
            targetId: mother.id,
            holderId: realFather.id,
            lethality: 90.0,
          });
        }
      }
    }
    mother.monthsPregnant = undefined;
    mother.pregnantBy = undefined;
    mother.conceivedInWedlockWith = undefined;
    mother.physicalHealthTraits = (mother.physicalHealthTraits || []).filter((t) => t !== 'Pregnant');
    mother.v17Traits = (mother.v17Traits || []).filter((t) => t !== 'Pregnant');
    syncCharacterTraits(mother);

    const cid = generateUniqueId('char_birth');
    const kFather = w.characters.find(c => c.id === knownFatherId);
    const birthRealm = w.realms?.find((r) => r.id === mother.realmId);
    const homeBurg = w.burgs?.find((b) => b.id === mother.homeBurgId || b.countyId === mother.countyId || b.stateId === mother.realmId);
    const unionType = mother.marriageType || kFather?.marriageType;
    const sharedCadetHouse = Boolean(
      (mother.isCadetFounder || kFather?.isCadetFounder) &&
        mother.houseName &&
        kFather?.houseName &&
        sanitizeHouseName(mother.houseName).toLowerCase() === sanitizeHouseName(kFather.houseName).toLowerCase()
    );
    const motherHasHigherDynasticClaim =
      mother.role === 'Monarch' ||
      mother.role === 'Crown Heir' ||
      mother.role === 'Heir' ||
      ['Emperor', 'King', 'Duke', 'Count'].includes(mother.titleTier || '');
    const fatherIsSovereign = Boolean(
      kFather && (kFather.role === 'Monarch' || ['Emperor', 'King'].includes(kFather.titleTier || ''))
    );
    const isMatrilineal =
      !isKnownBastard &&
      !sharedCadetHouse &&
      (unionType === 'Matrilineal' ||
        (unionType !== 'Patrilineal' && motherHasHigherDynasticClaim && !fatherIsSovereign));

    const rawDynName = sharedCadetHouse
      ? mother.houseName
      : isKnownBastard || isMatrilineal
      ? (mother.houseName || kFather?.houseName)
      : (kFather?.houseName || mother.houseName);
    let dynName = sanitizeHouseName(rawDynName);
    if (!dynName && (isLandedNobleCharacter(mother, w) || (kFather && isLandedNobleCharacter(kFather, w)))) {
      dynName = generateCultureAwareHouseName(
        birthRealm?.culture || homeBurg?.culture,
        undefined,
        homeBurg?.name,
        `${cid}_dyn`
      );
      if (!sanitizeHouseName(mother.houseName) && isLandedNobleCharacter(mother, w)) mother.houseName = dynName;
      if (kFather && !sanitizeHouseName(kFather.houseName) && isLandedNobleCharacter(kFather, w)) kFather.houseName = dynName;
    }
    const dynPrestige = isKnownBastard || isMatrilineal ? (mother.prestige || 100) : (kFather?.prestige || mother.prestige || 100);

    const isBoy = worldRand(w, 'birth_child', cid, 'gender') < 0.5;
    const birthCulture = birthRealm?.culture || homeBurg?.culture;
    const familyAndCourtNames: string[] = [mother.name];
    if (kFather) familyAndCourtNames.push(kFather.name);
    for (const ch of w.characters || []) {
      if (
        ch.motherId === mother.id ||
        (kFather && ch.knownFatherId === kFather.id) ||
        (dynName && sanitizeHouseName(ch.houseName).toLowerCase() === dynName.toLowerCase()) ||
        (birthRealm && ch.realmId === birthRealm.id && ch.isAlive)
      ) {
        familyAndCourtNames.push(ch.name);
      }
    }
    const childFirst = generateCultureAwareFirstName(
      birthCulture,
      isBoy ? 'male' : 'female',
      familyAndCourtNames,
      `${cid}_${w.currentYear}`
    );
    const chosenName = formatCharacterWithHouseSafe(childFirst, dynName, homeBurg?.name);

    const childTraits = GeneticsEngine.generate(mother, realFather, w);
    if (isKnownBastard && !childTraits.includes('Bastard')) {
      childTraits.push('Bastard');
    }

    const childPersonality = childTraits
      .filter((t) => V17_TRAIT_DB[t]?.category === 'BEHAVIORAL')
      .slice(0, 3);
    const childCongenital = childTraits.filter(
      (t) =>
        V17_TRAIT_DB[t]?.category === 'CONGENITAL' ||
        t.includes('Blood') ||
        t === 'Inbred' ||
        t === 'Genius'
    );
    const birthMonarch = birthRealm?.rulerId ? w.characters.find((c) => c.id === birthRealm.rulerId) : undefined;
    const childIdentity = getChildRoleForParents(
      mother,
      isKnownBastard ? undefined : kFather,
      birthRealm,
      isBoy,
      isKnownBastard,
      birthMonarch,
      w.characters
    );
    const parentRef = (isMatrilineal || mother.houseName === dynName ? mother : kFather) || mother;
    const childIsNoble = isNobleOrigin(parentRef);
    const parentHouseArms =
      ((isMatrilineal || mother.houseName === dynName) ? mother.coatOfArms : kFather?.coatOfArms) || mother.coatOfArms;

    const child: Character = {
      id: cid,
      name: chosenName,
      houseName: dynName,
      houseMotto: (isMatrilineal ? mother.houseMotto : kFather?.houseMotto || mother.houseMotto) || 'Unbroken by Time',
      title: childIdentity.title,
      role: childIdentity.role,
      titleTier: 'Commoner',
      isNobleHouse: childIsNoble,
      hasPersonalBanner: false,
      gender: isBoy ? 'male' : 'female',
      age: 0,
      birthYear: w.currentYear,
      isAlive: true,
      realmId: mother.realmId,
      provinceId: mother.provinceId,
      baseDiplomacy: 4,
      baseMartial: 4,
      baseStewardship: 4,
      baseIntrigue: 4,
      baseLearning: 4,
      baseProwess: 2,
      traitsLockedAt21: false,
      personalityTraits: childPersonality.slice(0, 1),
      v17Traits: childTraits,
      congenitalTraits: childCongenital,
      physicalHealthTraits: [],
      commanderTraits: [],
      lifestyleTraits: [],
      aiArchetype: deriveAIArchetype(childPersonality, undefined, childIdentity.role),
      stress: 0,
      stressLevel: 0,
      dread: 0,
      prestige: Math.round(dynPrestige * 0.5),
      piety: 50,
      ambition: 'Growing within the cradle of the house',
      tragicFlaw: 'Infancy',
      darkSecret: isKnownBastard ? 'Born of forbidden passion outside royal wedlock' : 'None',
      darkSecretRevealed: false,
      sacredOath: 'None yet sworn',
      knownSecrets: [],
      hooksHeld: [],
      hooksOnMe: [],
      opinions: {},
      coatOfArms: childIsNoble && parentHouseArms ? cloneCoatOfArmsData(parentHouseArms) : undefined,
      motherId: mother.id,
      realFatherId: realFather?.id,
      knownFatherId: knownFatherId,
    };
    syncCharacterTraits(child);
    ensureCharacterPassions(child);

    w.characters.push(child);
    if (!mother.children) mother.children = [];
    mother.children.push(cid);
    if (knownFatherId && kFather) {
      if (!kFather.children) kFather.children = [];
      kFather.children.push(cid);
    }

    // Module 2.1: Report births only in the selected realm and for royal family / selected house
    if (
      !opts?.isSilentNonRoyal &&
      shouldReportScopedEvent(w, {
        realmId: mother.realmId,
        primaryActorId: mother.id,
        secondaryActorId: kFather?.id,
      })
    ) {
      const twinTag = opts?.twinIndex === 2 ? ' (Twin)' : '';
      w.history.push({
        id: generateUniqueId('hist_birth'),
        year: w.currentYear,
        title: `Birth in House ${dynName}: ${chosenName}${twinTag}`,
        category: 'Dynastic Drama',
        description: `${mother.name} safely gave birth to ${chosenName}${twinTag}${isKnownBastard ? ' (Born out of wedlock as a Bastard)' : ''}!`,
        primaryActorId: mother.id,
        secondaryActorId: kFather?.id,
        realmId: mother.realmId,
      });
    }
  }
}

// ============================================
// 4. GEOGRAPHY & TRAVEL ENGINE
// ============================================

export class GeographyAndTravelEngine {
  static initiateTravel(
    c: Character,
    destProvId: string,
    purpose: string,
    w: WorldState
  ): boolean {
    if (c.isImprisoned || c.provinceId === destProvId) return false;
    const prov = w.provinces?.find((p) => p.id === c.provinceId);
    const dest = w.provinces?.find((p) => p.id === destProvId);
    if (!prov || !dest) return false;

    const hops = prov.neighbors.includes(destProvId) ? 1 : 2;
    const terrainMod = getTerrainTravelModifier(dest.terrain);
    const travelTime = Math.max(1, Math.round(hops * terrainMod));

    c.isTraveling = true;
    c.travelDestProvinceId = destProvId;
    c.travelMonthsLeft = travelTime;
    c.travelPurpose = purpose;

    w.history.push({
      id: generateUniqueId('hist_travel'),
      year: w.currentYear,
      title: `Noble Journey: ${c.name}`,
      category: 'Dynastic Drama',
      description: `${c.name} departed ${prov.name} traveling to ${dest.name} for ${purpose} (Expected Journey: ${travelTime} months across ${dest.terrain} lands).`,
      primaryActorId: c.id,
      realmId: c.realmId,
    });

    return true;
  }

  static step(w: WorldState, monthsDelta: number = 1): void {
    if (!w.provinces) return;
    const stepMonths = Math.max(1, monthsDelta);

    for (const c of w.characters) {
      if (!c.isAlive) continue;

      if (!c.isTraveling) {
        if (
          c.courtPosition &&
          (c.courtPosition.orbit === 'INNER_RING' || c.courtPosition.orbit === 'MIDDLE_RING')
        ) {
          if (w.capitalProvinceId && c.provinceId !== w.capitalProvinceId && c.id !== w.monarchId) {
            GeographyAndTravelEngine.initiateTravel(c, w.capitalProvinceId, 'Court Duty', w);
          }
        }
        continue;
      }

      c.travelMonthsLeft = Math.max(0, (c.travelMonthsLeft || 1) - stepMonths);

      const currentProv = w.provinces.find((p) => p.id === c.provinceId);
      const isPageantTravel =
        c.travelPurpose === 'Grand Tournament' || c.travelPurpose === 'Great Charter Fair';
      let hazardChance = isPageantTravel ? 0.025 : 0.04;
      if (currentProv && currentProv.terrain === 'Mountains') hazardChance += 0.04;

      if (isPageantTravel && worldRand(w, 'travel', c.id, 'pageant') < 0.22) {
        const reportRoadEvent = shouldReportScopedEvent(w, {
          realmId: c.realmId,
          primaryActorId: c.id,
        });
        const encounterRoll = worldRand(w, 'travel', c.id, 'encounter');
        if (encounterRoll < 0.34) {
          c.prestige = (c.prestige || 100) + 25;
          c.baseProwess = Math.min(26, (c.baseProwess || 8) + (worldRand(w, 'travel', c.id, 'prowess') < 0.35 ? 1 : 0));
          recordCharacterMemory(c, {
            year: w.currentYear,
            type: 'pride',
            label: `Bridge Joust on the Road`,
            detail: `Broke a lance in an impromptu bridge joust en route to the ${c.travelPurpose}.`,
          });
          if (reportRoadEvent) {
            w.history.push({
              id: generateUniqueId('hist_road_joust'),
              year: w.currentYear,
              title: `Bridge Joust on the High Road`,
              category: 'War & Conquest',
              description: `Traveling toward ${c.travelPurpose}, ${c.name} accepted an impromptu bridge tilt and upheld House ${c.houseName}'s honor (+25 Prestige).`,
              primaryActorId: c.id,
              realmId: c.realmId,
            });
          }
        } else if (encounterRoll < 0.68) {
          c.stress = Math.max(0, (c.stress || 0) - 18);
          c.prestige = (c.prestige || 100) + 15;
          if (reportRoadEvent) {
            w.history.push({
              id: generateUniqueId('hist_road_inn'),
              year: w.currentYear,
              title: `Roadside Revelry: ${c.name}`,
              category: 'Diplomacy',
              description: `${c.name}'s retinue was warmly fêted at a coaching inn while bound for the ${c.travelPurpose} (-18 Stress).`,
              primaryActorId: c.id,
              realmId: c.realmId,
            });
          }
        } else {
          const loss = Math.min(c.treasury || 0, 12);
          c.treasury = Math.max(0, (c.treasury || 0) - loss);
          c.stress = Math.min(300, (c.stress || 0) + 14);
          if (reportRoadEvent) {
            w.history.push({
              id: generateUniqueId('hist_road_hedge'),
              year: w.currentYear,
              title: `Hedge Knights on the March`,
              category: 'Dynastic Drama',
              description: `${c.name}'s entourage fought off toll-demanding hedge knights on the way to ${c.travelPurpose}.`,
              primaryActorId: c.id,
              realmId: c.realmId,
            });
          }
        }
      } else if (worldRand(w, 'travel', c.id, 'hazard') < hazardChance) {
        const hazards = ['Bandit Ambush', 'Treacherous Mountain Storm', 'Alpine Rockslide'];
        const chosenHazard = hazards[Math.floor(worldRand(w, 'travel', c.id, 'hazard_pick') * hazards.length)];
        c.stress = Math.min(300, c.stress + 25);

        let injured = false;
        const traits = c.v17Traits || c.personalityTraits || [];
        if (worldRand(w, 'travel', c.id, 'hazard_wound') < 0.4 && !traits.includes('Wounded')) {
          traits.push('Wounded');
          c.v17Traits = traits;
          injured = true;
          maybeAwardEpithet(c, 'scarred', w);
        }

        w.history.push({
          id: generateUniqueId('hist_hazard'),
          year: w.currentYear,
          title: `Travel Peril: ${c.name}`,
          category: 'Dynastic Drama',
          description: `${c.name} encountered a ${chosenHazard} while journeying along the high road!${
            injured ? ' The noble suffered severe wounds.' : ''
          }`,
          primaryActorId: c.id,
          realmId: c.realmId,
        });
      }

      if ((c.travelMonthsLeft || 0) <= 0) {
        const arrivedPurpose = c.travelPurpose;
        c.provinceId = c.travelDestProvinceId || c.provinceId;
        const dest = w.provinces.find((p) => p.id === c.provinceId);

        if (
          (arrivedPurpose === 'Grand Tournament' || arrivedPurpose === 'Great Charter Fair') &&
          c.homeProvinceId &&
          c.homeProvinceId !== c.provinceId
        ) {
          c.isTraveling = true;
          c.travelDestProvinceId = c.homeProvinceId;
          c.travelMonthsLeft = 2;
          c.travelPurpose = 'Return Home';
          c.homeProvinceId = undefined;
        } else {
          c.isTraveling = false;
          c.travelDestProvinceId = undefined;
          c.travelPurpose = '';
          c.homeProvinceId = undefined;
        }

        w.history.push({
          id: generateUniqueId('hist_arrival'),
          year: w.currentYear,
          title: `Arrival at ${dest?.name || 'Destination'}`,
          category: 'Dynastic Drama',
          description: `${c.name} has arrived safely in ${dest?.name || 'the province'}${
            c.isTraveling ? ' and prepares to return homeward.' : ' to take up residence.'
          }`,
          primaryActorId: c.id,
          realmId: c.realmId,
        });
      }
    }
  }
}

// ============================================
// 5. PLAGUE & PROVINCIAL QUARANTINE ENGINE
// ============================================
// 4B. LAND-ADJACENT PROVINCE TOPOLOGY & EXCLAVES
// ============================================

/**
 * Rebuilds `prov.neighbors` strictly from land-to-land adjacency so straits/oceans
 * do not falsely bridge provinces into fake overland contiguity.
 */
export function rebuildProvinceLandNeighbors(w: WorldState): void {
  const provinces = w.provinces || [];
  if (provinces.length === 0) return;

  const seaLevel = w.settings?.seaLevel ?? 0.28;
  const adj = new Map<string, Set<string>>();
  const cellProvMap = new Map<number, string>();

  for (const p of provinces) {
    adj.set(p.id, new Set<string>());
    for (const ci of p.cellIndices || []) {
      cellProvMap.set(ci, p.id);
    }
  }

  let builtFromMesh = false;
  if (w.cells && w.cells.length > 0) {
    // Ensure cell -> province lookup covers countyId too
    for (const c of w.cells) {
      if (c.countyId && adj.has(c.countyId) && !cellProvMap.has(c.index)) {
        cellProvMap.set(c.index, c.countyId);
      }
    }

    if (w.mesh?.r_neighbors) {
      for (const c of w.cells) {
        if (c.elevation < seaLevel) continue;
        const pId = cellProvMap.get(c.index);
        if (!pId) continue;
        const nList: number[] =
          typeof w.mesh.r_neighbors === 'function'
            ? w.mesh.r_neighbors(c.index) || []
            : Array.isArray(w.mesh.r_neighbors[c.index])
            ? w.mesh.r_neighbors[c.index]
            : [];
        for (const ni of nList) {
          const nc = w.cells[ni];
          if (!nc || nc.elevation < seaLevel) continue;
          const npId = cellProvMap.get(nc.index);
          if (npId && npId !== pId) {
            adj.get(pId)!.add(npId);
            adj.get(npId)!.add(pId);
            builtFromMesh = true;
          }
        }
      }
    }

    // Fallback when mesh is absent: compare land cell proximity between provinces
    if (!builtFromMesh) {
      const landCellsByProv = new Map<string, { x: number; y: number }[]>();
      for (const p of provinces) landCellsByProv.set(p.id, []);
      for (const c of w.cells) {
        if (c.elevation < seaLevel) continue;
        const pId = cellProvMap.get(c.index);
        if (pId) landCellsByProv.get(pId)!.push({ x: c.x, y: c.y });
      }
      const contactThreshold = 26;
      for (let i = 0; i < provinces.length; i++) {
        const p1 = provinces[i];
        const lc1 = landCellsByProv.get(p1.id) || [];
        if (lc1.length === 0) continue;
        for (let j = i + 1; j < provinces.length; j++) {
          const p2 = provinces[j];
          const lc2 = landCellsByProv.get(p2.id) || [];
          if (lc2.length === 0) continue;
          let touches = false;
          for (const a of lc1) {
            for (const b of lc2) {
              if (Math.hypot(a.x - b.x, a.y - b.y) <= contactThreshold) {
                touches = true;
                break;
              }
            }
            if (touches) break;
          }
          if (touches) {
            adj.get(p1.id)!.add(p2.id);
            adj.get(p2.id)!.add(p1.id);
            builtFromMesh = true;
          }
        }
      }
    }
  }

  // Last-resort synthetic test fallback (when world has provinces without cells)
  if (!builtFromMesh && (!w.cells || w.cells.length === 0)) {
    for (let i = 0; i < provinces.length; i++) {
      for (let j = i + 1; j < provinces.length; j++) {
        const p1 = provinces[i];
        const p2 = provinces[j];
        if (Math.hypot(p1.capitalX - p2.capitalX, p1.capitalY - p2.capitalY) < 160) {
          adj.get(p1.id)!.add(p2.id);
          adj.get(p2.id)!.add(p1.id);
        }
      }
    }
  }

  for (const p of provinces) {
    p.neighbors = Array.from(adj.get(p.id) || []);
  }
}

/**
 * Identifies all provinces that are physically separated/cut off overland from their
 * realm's main territory / capital (for instance after losing connecting borderlands in a war).
 * Marks `prov.isExclave = true | false` and returns the set of exclave province IDs.
 */
export function computeExclaveProvinceIds(w: WorldState): Set<string> {
  const exclaveIds = new Set<string>();
  const provinces = w.provinces || [];
  if (provinces.length === 0) return exclaveIds;

  const provById = new Map<string, Province>(provinces.map((p) => [p.id, p]));
  const countyById = new Map((w.counties || []).map((c) => [c.id, c]));
  const realmById = new Map((w.realms || []).map((r) => [r.id, r]));
  const burgById = new Map((w.burgs || []).map((b) => [b.id, b]));
  const livingCharById = new Map<string, Character>();
  for (const c of w.characters || []) {
    if (c.isAlive) livingCharById.set(c.id, c);
  }

  // Group provinces by current realmId (syncing from county if needed)
  for (const p of provinces) {
    const county = countyById.get(p.id);
    if (county && county.realmId && county.realmId !== p.realmId) {
      p.realmId = county.realmId;
    }
    p.isExclave = false;
  }

  const provsByRealm = new Map<string, Province[]>();
  for (const p of provinces) {
    if (!p.realmId) continue;
    const list = provsByRealm.get(p.realmId) || [];
    list.push(p);
    provsByRealm.set(p.realmId, list);
  }

  for (const [realmId, realmProvs] of provsByRealm.entries()) {
    if (realmProvs.length <= 1) continue;
    const realm = realmById.get(realmId);
    const capBurg = realm?.capitalBurgId ? burgById.get(realm.capitalBurgId) : undefined;
    const ruler = realm?.rulerId ? livingCharById.get(realm.rulerId) : undefined;

    const anchorProv =
      (capBurg?.countyId ? provById.get(capBurg.countyId) : undefined) ||
      (realmId === w.realms?.[0]?.id && w.capitalProvinceId
        ? provById.get(w.capitalProvinceId)
        : undefined) ||
      (ruler?.provinceId ? provById.get(ruler.provinceId) : undefined) ||
      realmProvs[0];
    const resolvedAnchorProv = anchorProv && anchorProv.realmId === realmId ? anchorProv : realmProvs[0];

    if (!resolvedAnchorProv) continue;

    // BFS across same-realm overland neighbors
    const reachable = new Set<string>([resolvedAnchorProv.id]);
    const queue: string[] = [resolvedAnchorProv.id];
    while (queue.length > 0) {
      const curId = queue.shift()!;
      const cur = provById.get(curId);
      if (!cur) continue;
      for (const nid of cur.neighbors || []) {
        if (reachable.has(nid)) continue;
        const np = provById.get(nid);
        if (np && np.realmId === realmId) {
          reachable.add(nid);
          queue.push(nid);
        }
      }
    }

    // Check if capital has harbor/coastal access
    const anchorBurg = w.burgs?.find((b) => b.id === realm?.capitalBurgId);
    const anchorHasPort = Boolean(
      anchorBurg && (anchorBurg.type.includes('Port') || anchorBurg.settlementSite === 'Estuary Harbor')
    );

    for (const p of realmProvs) {
      if (!reachable.has(p.id)) {
        // Coastal provinces connected by sea to the capital port are NOT isolated exclaves
        const provBurgs = (w.burgs || []).filter((b) => b.countyId === p.id);
        const hasConnectedPort = provBurgs.some(
          (b) => b.type.includes('Port') || b.settlementSite === 'Estuary Harbor'
        );
        const hasTradeRouteToCapital = (w.tradeNetwork?.routes || []).some(
          (r) =>
            (provBurgs.some((b) => b.id === r.fromBurgId) && r.toBurgId === realm?.capitalBurgId) ||
            (provBurgs.some((b) => b.id === r.toBurgId) && r.fromBurgId === realm?.capitalBurgId)
        );

        if (anchorHasPort && (hasConnectedPort || hasTradeRouteToCapital)) {
          p.isExclave = false; // Accessible via sea routes
        } else {
          p.isExclave = true;
          exclaveIds.add(p.id);
        }
      }
    }
  }

  return exclaveIds;
}

/**
 * Triggers an independence / secession rebellion in a cut-off exclave province
 * separated from its kingdom's mainland.
 */
function triggerExclaveRebellion(rebelLeader: Character, exclaveProv: Province, w: WorldState): void {
  const oldRealm = w.realms?.find((r) => r.id === exclaveProv.realmId);
  if (!oldRealm || !exclaveProv.isExclave) return;
  oldRealm.lastSecessionYear = w.currentYear; // Prevents back-to-back realm fragmentation
  const oldMonarch = w.characters.find((c) => c.id === oldRealm.rulerId && c.isAlive);

  // Gather the contiguous cut-off component around exclaveProv
  const provById = new Map<string, Province>((w.provinces || []).map((p) => [p.id, p]));
  const componentIds = new Set<string>([exclaveProv.id]);
  const q: string[] = [exclaveProv.id];
  while (q.length > 0) {
    const cid = q.shift()!;
    const cp = provById.get(cid);
    if (!cp) continue;
    for (const nid of cp.neighbors || []) {
      const np = provById.get(nid);
      if (np && np.realmId === oldRealm.id && np.isExclave && !componentIds.has(nid)) {
        componentIds.add(nid);
        q.push(nid);
      }
    }
  }

  const newRealmId = generateUniqueId('realm_sec');
  const seatBurg =
    w.burgs?.find((b) => componentIds.has(b.countyId) && b.ownerId === rebelLeader.id) ||
    w.burgs?.find((b) => componentIds.has(b.countyId)) ||
    w.burgs?.[0];
  const cleanProvName = exclaveProv.name
    .replace(
      /^(Principality of|Margraviate of|March of|Republic of|City-State of|League of|Free March of|Free State of|Free Duchy of|Free County of|Grand Duchy of|Royal Duchy of|Duchy of|Crown County of|Appanage County of|County of|Earldom of|Lordship of|Palatinate of)\s*/i,
      ''
    )
    .trim();
  const seatName = seatBurg?.name || cleanProvName || rebelLeader.houseName;
  const existingRealmNames = new Set((w.realms || []).map((r) => r.name.toLowerCase()));
  const isMercantileHub = Boolean(seatBurg?.type.includes('Port') || seatBurg?.type.includes('Market'));
  const rebelHouse = sanitizeHouseName(rebelLeader.houseName);
  const candidateTitles = isMercantileHub
    ? [
        `Republic of ${seatName}`,
        `Free Port of ${seatName}`,
        `Maritime League of ${cleanProvName}`,
        `Commonwealth of ${seatName}`,
        `Merchant League of ${cleanProvName}`,
      ]
    : componentIds.size >= 2
    ? [
        rebelHouse ? `Duchy of ${rebelHouse}` : `Duchy of ${cleanProvName}`,
        `Principality of ${cleanProvName}`,
        `Margraviate of ${cleanProvName}`,
        `Free March of ${seatName}`,
        rebelHouse ? `Palatinate of ${rebelHouse}` : `Palatinate of ${cleanProvName}`,
        `Duchy of ${cleanProvName}`,
      ]
    : [
        rebelHouse ? `County of ${rebelHouse}` : `County of ${cleanProvName}`,
        `Lordship of ${seatName}`,
        `Free March of ${cleanProvName}`,
        `Earldom of ${cleanProvName}`,
        rebelHouse ? `Barony of ${rebelHouse}` : `Barony of ${seatName}`,
      ];
  const realmTitle =
    candidateTitles.find((t) => !existingRealmNames.has(t.toLowerCase())) ||
    `Principality of ${seatName} ${w.realms.length + 1}`;
  if (!rebelLeader.coatOfArms?.config) {
    rebelLeader.coatOfArms = generateUniqueHouseHeraldry(
      `${newRealmId}_${realmTitle}_${w.currentYear}`,
      buildUsedHeraldrySet(w),
      { isSovereign: true }
    );
  }
  rebelLeader.isNobleHouse = true;
  rebelLeader.hasPersonalBanner = true;
  const heraldry = cloneCoatOfArmsData(rebelLeader.coatOfArms);
  const palette = [
    '#2E7D78', '#B88635', '#7A4E8A', '#A14B5C', '#3B7894', '#5C8047',
    '#A86B38', '#3C7A63', '#995140', '#466CA3', '#7D5B96', '#3B7194',
    '#748540', '#9E3F3B', '#535894', '#853A3A', '#8C7258', '#5B7D8F',
    '#99594A', '#5B805F', '#825469', '#A6895B', '#408A7E', '#6B5E8A',
  ];
  const usedRealmColors = new Set((w.realms || []).map((r) => (r.color || '').toLowerCase()));
  const chosenBreakawayColor =
    palette.find((c) => !usedRealmColors.has(c.toLowerCase())) ||
    palette[(w.realms?.length || 0) % palette.length];

  const breakawayGov = isMercantileHub
    ? 'City-State'
    : componentIds.size >= 2
    ? 'High Duchy'
    : 'Sovereign County';

  const secedingBurgs = (w.burgs || []).filter((b) => componentIds.has(b.countyId));
  const burgDevSum = secedingBurgs.reduce((acc, b) => acc + (b.developmentLevel || 20), 0);
  const initialSecessionTreasury = Math.max(
    110,
    Math.round(90 + burgDevSum * 1.4 + (rebelLeader.treasury || 60) * 0.2)
  );

  const secedingCult = CultureEngine.getCompiledCulture(w, oldRealm.cultureId || oldRealm.culture);
  const secedingRel = ReligionEngine.getCompiledReligion(w, oldRealm.religionId || oldRealm.religion);
  const secedingLaws = generateGovernmentRealmLaws(breakawayGov, secedingCult, secedingRel);

  const newRealm = {
    id: newRealmId,
    name: realmTitle,
    color: chosenBreakawayColor,
    rulerId: rebelLeader.id,
    capitalBurgId: seatBurg?.id || '',
    treasury: initialSecessionTreasury,
    culture: oldRealm.culture,
    cultureId: oldRealm.cultureId,
    religion: oldRealm.religion,
    religionId: oldRealm.religionId,
    successionLaw: secedingLaws.succession,
    realmLaws: secedingLaws,
    government: breakawayGov,
    societyType: oldRealm.societyType || 'Borderland March-Folk',
    foundingLegend: `a ${breakawayGov.toLowerCase()} forged in ${w.currentYear} when isolated marches severed ties from ${oldRealm.name}`,
    countyIds: Array.from(componentIds),
    heraldry,
    coatOfArms: cloneCoatOfArmsData(heraldry),
    diplomaticRelations: { [oldRealm.id]: -65 },
    enemyRealmIds: [oldRealm.id],
    alliedRealmIds: [],
    allianceTypesByRealm: {},
    truceUntilYearByRealm: {},
    foundedBySecession: true,
    elevatedTierCount: 0,
  };

  w.realms = w.realms || [];
  w.realms.push(newRealm as any);

  // Promote rebel leader to sovereign ruler of the seceding exclave
  const rebRank = getRealmSovereignRank(newRealm, rebelLeader.gender);
  rebelLeader.realmId = newRealmId;
  rebelLeader.liegeId = undefined;
  rebelLeader.role = 'Monarch';
  rebelLeader.titleTier = rebRank.titleTier;
  rebelLeader.title = `${rebRank.rankTitle} of ${stripRealmPrefix(realmTitle)}`;
  rebelLeader.loyalty = 85;
  rebelLeader.prestige = (rebelLeader.prestige || 100) + 180;
  const microStandingCap =
    breakawayGov === 'City-State' || secedingBurgs.length <= 1
      ? 36
      : Math.max(42, secedingBurgs.length * 40);
  rebelLeader.menAtArms = Math.min(rebelLeader.menAtArms || microStandingCap, microStandingCap);
  if (seatBurg) seatBurg.isCapital = true;

  // Transfer all contiguous cut-off counties/provinces & their burgs/holdings to the breakaway state
  for (const pid of componentIds) {
    transferCountySovereignty(pid, rebelLeader, w);
    const pr = provById.get(pid);
    if (pr) {
      pr.realmId = newRealmId;
      pr.isExclave = false;
    }
  }

  ensureRealmBudget(newRealm as any, w);

  rebelLeader.realmCultureId = newRealm.cultureId || rebelLeader.realmCultureId;
  rebelLeader.realmReligionId = newRealm.religionId || rebelLeader.realmReligionId;

  // Transfer any other characters living inside those seceding provinces
  for (const ch of w.characters || []) {
    if (ch.id !== rebelLeader.id && ch.provinceId && componentIds.has(ch.provinceId) && ch.realmId === oldRealm.id) {
      ch.realmId = newRealmId;
      ch.liegeId = rebelLeader.id;
      ch.realmCultureId = newRealm.cultureId || ch.realmCultureId;
      ch.realmReligionId = newRealm.religionId || ch.realmReligionId;
    }
  }

  // Record hostility on former overlord, grant pressed reclamation claims on ALL seceded lands, and clear blocking truces
  if (!oldRealm.enemyRealmIds) oldRealm.enemyRealmIds = [];
  if (!oldRealm.enemyRealmIds.includes(newRealmId)) oldRealm.enemyRealmIds.push(newRealmId);
  if (!oldRealm.diplomaticRelations) oldRealm.diplomaticRelations = {};
  oldRealm.diplomaticRelations[newRealmId] = -80;
  if (oldRealm.truceUntilYearByRealm && oldRealm.truceUntilYearByRealm[newRealmId]) {
    delete oldRealm.truceUntilYearByRealm[newRealmId];
  }

  if (oldMonarch) {
    if (!oldMonarch.claims) oldMonarch.claims = [];
    for (const h of w.holdings || []) {
      if (componentIds.has(h.provinceId) && !oldMonarch.claims.some((cl) => cl.holdingId === h.id)) {
        oldMonarch.claims.push({
          holdingId: h.id,
          claimantId: oldMonarch.id,
          isPressed: true,
          isStrong: true,
          isAncestral: true,
          originHouse: oldMonarch.houseName,
        });
      }
    }
    if (!oldMonarch.opinions) oldMonarch.opinions = {};
    oldMonarch.opinions[rebelLeader.id] = -95;
    if (!rebelLeader.opinions) rebelLeader.opinions = {};
    rebelLeader.opinions[oldMonarch.id] = -80;
  }
  if (w.factions) {
    w.factions = w.factions
      .map((f) => ({ ...f, members: f.members.filter((m) => m !== rebelLeader.id) }))
      .filter((f) => f.members.length > 0 && !componentIds.has(w.characters.find((x) => x.id === f.leaderId)?.provinceId || ''));
  }

  computeExclaveProvinceIds(w);
  reconcileFeudalHierarchy(w);

  if (!w.history) w.history = [];
  w.history.push({
    id: generateUniqueId('hist_exclave_rebel'),
    year: w.currentYear,
    title: `Exclave Secession: ${realmTitle}`,
    category: 'Coronation',
    description: `Taking advantage of weakened royal authority, ${rebelLeader.name} rallied isolated garrisons in ${exclaveProv.name} and proclaimed the independent ${realmTitle}, prompting ${oldMonarch?.name || oldRealm.name} to swear reclamation of the severed crownlands!`,
    primaryActorId: rebelLeader.id,
    secondaryActorId: oldMonarch?.id,
    realmId: newRealmId,
    meta: { isSovereign: true, transitionKind: 'secession' },
  });
}

// ============================================
// 5. PLAGUE & QUARANTINE ENGINE (RARE EVENTS)
// ============================================

export class PlagueEngine {
  static step(w: WorldState, monthsDelta: number = 1): void {
    if (!w.epidemics) w.epidemics = [];
    if (!w.lockedDownProvinces) w.lockedDownProvinces = [];
    if (!w.provinces) return;

    let overcrowdingMultiplier = 1.0;
    if (w.burgs) {
      for (const b of w.burgs) {
        if (b.overcrowdingRatio && b.overcrowdingRatio > 1.0) {
          const ratioBonus = Math.min(4.0, Math.pow(b.overcrowdingRatio, 1.8));
          if (ratioBonus > overcrowdingMultiplier) overcrowdingMultiplier = ratioBonus;
        }
      }
    }

    // Limit epidemics and plagues to rare generational events with a strict multi-year cooldown
    const yearsSinceLastPlague = w.lastPlagueYear !== undefined ? w.currentYear - w.lastPlagueYear : 999;
    const cooldownReady = yearsSinceLastPlague >= 16;
    const outbreakChance = cooldownReady ? Math.min(0.006, 0.0018 * overcrowdingMultiplier) : 0;

    if (w.epidemics.length === 0 && outbreakChance > 0 && worldRand(w, 'epidemic', 'global', 'outbreak') < outbreakChance) {
      const cityHoldings = w.holdings?.filter((h) => h.estateType === 'City') || [];
      if (cityHoldings.length > 0) {
        const epicenter = cityHoldings[Math.floor(worldRand(w, 'epidemic', 'global', 'epicenter') * cityHoldings.length)];
        const names = ['The Grey Pox', 'The Red Death', 'Sweating Sickness', 'Bubonic Plague'];
        const chosenName = names[Math.floor(worldRand(w, 'epidemic', 'global', 'name') * names.length)];
        const plague: Epidemic = {
          id: generateUniqueId('epidemic'),
          name: chosenName,
          infectedProvinceIds: [epicenter.provinceId],
          lethality: 0.25 + worldRand(w, 'epidemic', 'global', 'lethality') * 0.25,
          monthsRemaining: 10 + Math.floor(worldRand(w, 'epidemic', 'global', 'months') * 4),
        };
        w.epidemics.push(plague);
        w.lastPlagueYear = w.currentYear;

        const prov = w.provinces.find((p) => p.id === epicenter.provinceId);
        const plagueEventId = generateUniqueId('hist_plague');
        w.history.push({
          id: plagueEventId,
          year: w.currentYear,
          title: `Pestilence Erupts: ${chosenName}`,
          category: 'Great Cataclysm',
          description: `An outbreak of ${chosenName} has erupted in the trading streets of ${
            prov?.name || 'the realm'
          }!`,
          realmId: prov?.realmId,
        });
        registerDopplerWave(w, {
          sourceEventId: plagueEventId,
          waveType: 'cataclysm',
          tag: 'contagion',
          sourceBurgId: epicenter.id.replace(/^holding_/, ''),
          sourceRealmId: prov?.realmId,
          intensity: 0.64,
          epicenterChannel: 'subsistence',
          nearChannel: 'subsistence',
          midChannel: 'extraction',
          tailChannel: 'autonomy',
          tailTag: 'scarcity',
          label: `${chosenName} outbreak`,
        });
      }
    }

    for (let i = w.epidemics.length - 1; i >= 0; i--) {
      const ep = w.epidemics[i];
      ep.monthsRemaining -= Math.max(1, monthsDelta);
      if (ep.monthsRemaining <= 0) {
        w.lastPlagueYear = w.currentYear;
        w.history.push({
          id: generateUniqueId('hist_remission'),
          year: w.currentYear,
          title: `Remission: ${ep.name}`,
          category: 'Great Cataclysm',
          description: `${ep.name} has finally burned itself out across the provinces. Purifying bonfires celebrate the return of health.`,
        });
        w.epidemics.splice(i, 1);
        continue;
      }

      // Spread with Set-based deduplication across land-adjacent frontiers
      const newlyInfected = new Set<string>();
      for (const pid of ep.infectedProvinceIds) {
        const prov = w.provinces.find((p) => p.id === pid);
        if (!prov) continue;

        for (const neighborId of prov.neighbors) {
          if (
            !ep.infectedProvinceIds.includes(neighborId) &&
            !w.lockedDownProvinces.includes(neighborId)
          ) {
            if (worldRand(w, 'epidemic_spread', ep.id, `${pid}:${neighborId}`) < 0.14) {
              newlyInfected.add(neighborId);
              const nProv = w.provinces.find((p) => p.id === neighborId);
              w.history.push({
                id: generateUniqueId('hist_plague_spread'),
                year: w.currentYear,
                title: `Plague Frontier: ${ep.name}`,
                category: 'Great Cataclysm',
                description: `${ep.name} has crossed the borderlands into ${nProv?.name || 'neighboring province'}!`,
                realmId: nProv?.realmId,
              });
            }
          }
        }
      }

      ep.infectedProvinceIds.push(...Array.from(newlyInfected));

      const infectedSet = new Set(ep.infectedProvinceIds);
      let waveDeaths = 0;
      let worstBurgName = '';
      let worstBurgDeaths = 0;
      let worstBurgRealmId: string | undefined;
      for (const b of w.burgs || []) {
        if (!infectedSet.has(b.countyId) || w.lockedDownProvinces.includes(b.countyId)) continue;
        const bExt = b as typeof b & { lastPlagueYear?: number };
        const yearsSinceLast = bExt.lastPlagueYear ? Math.max(0, (w.currentYear || 1042) - bExt.lastPlagueYear) : 25;
        // Acquired immunity dampens repeat waves, fading back to full susceptibility after ~18 years
        const immunityMult = yearsSinceLast < 6 ? 0.38 : yearsSinceLast < 18 ? 0.38 + ((yearsSinceLast - 6) / 12) * 0.62 : 1.0;
        const hasLazaretto = Boolean(b.adoptedTechIds?.includes('lazaretto_quarantines'));
        const mitigation = hasLazaretto ? 0.45 : 1.0;
        const oldPop = Math.max(200, b.population || 1000);
        const cap = Math.max(500, b.carryingCapacity || oldPop * 1.25);
        // Urban density asymmetry: crowded cities suffer up to 1.8x mortality vs dispersed rural shires
        const isUrban = b.type === 'Royal Metropolis' || b.type === 'Capital Citadel' || b.type === 'Trade Port' || b.type === 'Market Town';
        const crowdingExcess = Math.max(0, oldPop / cap - 0.72);
        const densityMult = (isUrban ? 1.22 : 0.82) * (1 + Math.min(0.65, crowdingExcess * 1.1));
        const mortalityRate = Math.min(0.065, ep.lethality * 0.026 * mitigation * densityMult * immunityMult) * Math.max(1, monthsDelta);
        const deaths = Math.min(Math.max(0, oldPop - 200), Math.round(oldPop * mortalityRate));
        if (deaths > 0) {
          b.population = oldPop - deaths;
          bExt.lastPlagueYear = w.currentYear || 1042;
          const shareLost = deaths / Math.max(1, oldPop);
          b.laborScarcityMult = Math.min(1.85, Math.round(((b.laborScarcityMult ?? 1.0) + Math.max(0.04, shareLost * 3.8)) * 100) / 100);
          b.unrest = Math.min(100, Math.round(((b.unrest || 0) + shareLost * 48) * 10) / 10);
          waveDeaths += deaths;
          if (deaths > worstBurgDeaths) {
            worstBurgDeaths = deaths;
            worstBurgName = b.name;
            worstBurgRealmId = b.stateId;
          }
        }
      }
      if (waveDeaths >= 300) {
        if (!w.history) w.history = [];
        w.history.push({
          id: generateUniqueId('hist_plague_census'),
          year: w.currentYear,
          title: `Pestilence Toll: ${ep.name} at ${worstBurgName}`,
          category: 'Great Cataclysm',
          description: `${ep.name} claimed ${waveDeaths.toLocaleString()} souls across infected provinces this wave, driving labor scarcity and wage pressure around ${worstBurgName} (${worstBurgDeaths.toLocaleString()} dead).`,
          realmId: worstBurgRealmId,
          rootCauseTag: 'contagion',
          tags: ['plague', 'demography', 'domain:cataclysm'],
        });
      }

      const physicianReductionByRealm = new Map<string, number>();
      for (const doc of w.characters || []) {
        if (!doc.isAlive || doc.isImprisoned || !doc.realmId || !doc.statusTrait) continue;
        const red = getStatusTraitMechanics(doc.statusTrait).diseaseMortalityReductionPct;
        if (red > (physicianReductionByRealm.get(doc.realmId) || 0)) {
          physicianReductionByRealm.set(doc.realmId, red);
        }
      }

      for (const c of w.characters) {
        if (!c.isAlive || !c.provinceId) continue;
        if (ep.infectedProvinceIds.includes(c.provinceId)) {
          if (w.lockedDownProvinces.includes(c.provinceId)) continue;

          const traits = collectAllCharacterTraits(c);
          if (worldRand(w, 'epidemic_char', ep.id, `${c.id}:infect`) < 0.08 && !traits.includes('Ill')) {
            grantCharacterTrait(c, 'Ill', 'physicalHealthTraits', { replaceConflicts: true });
            c.stress = Math.min(300, c.stress + 40);

            const cRealmPl = w.realms?.find((r) => r.id === c.realmId);
            const cRelPl = ReligionEngine.getCompiledReligion(w, c.religionId || cRealmPl?.religionId || cRealmPl?.religion);
            const relPlagueMult = Math.max(0.7, 1.0 - (cRelPl?.epidemicResistanceBonus ?? 0));
            const docRed = c.realmId ? (physicianReductionByRealm.get(c.realmId) || 0) : 0;
            const healthMod = getHookMultiplier(traits, 'HEALTH') * Math.max(0.4, 1 - docRed / 100);
            if (worldRand(w, 'epidemic_char', ep.id, `${c.id}:die`) < ep.lethality * 0.6 * healthMod * relPlagueMult) {
              killCharacter(c, ep.name, w, 'Disease & Illness');
            } else if (worldRand(w, 'epidemic_char', ep.id, `${c.id}:survive`) < 0.25) {
              maybeAwardEpithet(c, 'plague_survivor', w);
            }
          }
        }
      }
    }
  }

  static toggleQuarantine(provId: string, w: WorldState): boolean {
    if (!w.lockedDownProvinces) w.lockedDownProvinces = [];
    const prov = w.provinces?.find((p) => p.id === provId);
    if (!prov) return false;

    const idx = w.lockedDownProvinces.indexOf(provId);
    if (idx >= 0) {
      w.lockedDownProvinces.splice(idx, 1);
      prov.isQuarantined = false;
      w.history.push({
        id: generateUniqueId('hist_quarantine_lifted'),
        year: w.currentYear,
        title: `Quarantine Lifted: ${prov.name}`,
        category: 'Dynastic Drama',
        description: `Gates in ${prov.name} were unbarred; commercial caravans and trade flow resume.`,
        realmId: prov.realmId,
      });
      return false;
    } else {
      w.lockedDownProvinces.push(provId);
      prov.isQuarantined = true;
      w.history.push({
        id: generateUniqueId('hist_quarantine_enforced'),
        year: w.currentYear,
        title: `Quarantine Enforced: ${prov.name}`,
        category: 'Dynastic Drama',
        description: `By royal decree, ${prov.name} is placed under strict lockdown to ward off pestilence.`,
        realmId: prov.realmId,
      });
      return true;
    }
  }
}

// ============================================
// 5A-PLUS. WAR GRACE PERIOD, LOGICAL CLAIMS, SECESSION AMBITION & UNLANDED CLAIMANTS
// ============================================

/**
 * Enforces a 1-year initial peace grace period from campaign genesis before any wars ignite.
 */
export function isInitialPeaceGraceActive(w: WorldState): boolean {
  const startYear = w.settings?.year ?? 1042;
  const curYear = w.currentYear ?? startYear;
  if (curYear <= startYear) return true;
  // During the first simulated year (advanceTimeline(w,1) sets currentYear = startYear+1 while month <= 13)
  if (curYear === startYear + 1 && (w.month ?? 1) <= 13) return true;
  return false;
}

export function isTargetWithinLogicalWarReach(
  attackerRealmId: string | undefined,
  targetHolding: Holding,
  claim: Claim | undefined,
  w: WorldState
): boolean {
  if (!attackerRealmId) return false;
  const targetBurg = w.burgs?.find(
    (b) => b.id === targetHolding.id || `holding_${b.id}` === targetHolding.id || targetHolding.id.endsWith(b.id)
  );
  const targetCounty =
    (targetBurg?.countyId ? w.counties?.find((ct) => ct.id === targetBurg.countyId) : undefined) ||
    w.counties?.find((ct) => ct.id === targetHolding.provinceId) ||
    w.provinces?.find((p) => p.id === targetHolding.provinceId);

  const atkRealm = w.realms?.find((r) => r.id === attackerRealmId);
  const defRealm = w.realms?.find(
    (r) => r.id === targetBurg?.stateId || r.id === targetCounty?.realmId
  );

  if (claim?.isAncestral) return true;
  if (defRealm?.foundedBySecession) return true;

  // Authentic De Jure / Ancient Kingdom heritage link or Holy Seat reclamation bypasses pure border checks
  const atkAncientIds = new Set<string>();
  const atkDuchyIds = new Set<string>();
  for (const ct of w.counties || []) {
    if (ct.realmId === attackerRealmId) {
      if (ct.ancientKingdomId) atkAncientIds.add(ct.ancientKingdomId);
      if (ct.deJureDuchyId) atkDuchyIds.add(ct.deJureDuchyId);
    }
  }
  for (const ak of w.ancientKingdoms || []) {
    if (ak.heirRealmId === attackerRealmId) atkAncientIds.add(ak.id);
  }
  const hasDeJureOrAncestralTitle = Boolean(
    (targetCounty?.deJureDuchyId && atkDuchyIds.has(targetCounty.deJureDuchyId)) ||
      (targetCounty?.ancientKingdomId && atkAncientIds.has(targetCounty.ancientKingdomId))
  );
  if (hasDeJureOrAncestralTitle) return true;

  if (atkRealm) {
    const atkRel = ReligionEngine.getCompiledReligion(w, atkRealm.religionId || atkRealm.religion);
    if (atkRel?.allowsHolyReclamation && atkRel.centerBurgId && targetBurg?.id === atkRel.centerBurgId) {
      return true;
    }
  }

  // Adjacency check across province border graph
  for (const p of w.provinces || []) {
    if (p.realmId === attackerRealmId) {
      if (p.id === targetHolding.provinceId || (p.neighbors || []).includes(targetHolding.provinceId)) {
        return true;
      }
    }
  }

  // Otherwise check realistic regional land reach (<= 260px) or coastal port sea-lane (<= 310px)
  const tx = targetBurg?.x ?? (targetCounty as any)?.capitalX ?? 0;
  const ty = targetBurg?.y ?? (targetCounty as any)?.capitalY ?? 0;
  const isBurgCoastal = (b: (typeof w.burgs)[number] | undefined): boolean =>
    Boolean(
      b &&
        (b.type.includes('Port') ||
          b.settlementSite === 'Estuary Harbor' ||
          (b.cellIndex !== undefined && w.cells?.[b.cellIndex]?.isCoast))
    );
  const isTargetCoastal = isBurgCoastal(targetBurg);

  let minLandDist = Infinity;
  let minSeaDist = Infinity;
  for (const b of w.burgs || []) {
    if (b.stateId !== attackerRealmId) continue;
    const d = Math.hypot(b.x - tx, b.y - ty);
    if (d < minLandDist) minLandDist = d;
    if (isTargetCoastal && isBurgCoastal(b)) {
      if (d < minSeaDist) minSeaDist = d;
    }
  }
  if (minSeaDist <= 310) return true;
  if (minLandDist <= 260) {
    // Same-continent check when available on provinces/counties
    const targetCont = (targetCounty as any)?.continentId;
    if (targetCont !== undefined) {
      const sharesContinent = (w.counties || []).some(
        (ct) => ct.realmId === attackerRealmId && (ct as any).continentId === targetCont
      );
      if (!sharesContinent) return false;
    }
    return true;
  }
  return false;
}

/**
 * Filters foreign holdings to geographically contiguous, sea-lane coastal, rival-adjacent,
 * or ancestrally linked targets so AI claim fabrication is strategic and spatial rather than random.
 */
export function getLogicalClaimTargets(
  c: Character,
  w: WorldState,
  sharedIdx?: WorldTickIndex
): Holding[] {
  const idx = sharedIdx || buildWorldIndex(w);
  const holdings = w.holdings || [];
  if (holdings.length === 0) return [];

  const ownProvIds = new Set<string>();
  const ownProvNeighbors = new Set<string>();
  const ownAncientKingdomIds = new Set<string>();
  const ownDeJureDuchyIds = new Set<string>();
  const heirAncientKingdomIds = new Set<string>();
  const ownCoastalCoords: Array<{ x: number; y: number }> = [];
  const ownLandCoords: Array<{ x: number; y: number }> = [];
  const ownContinentIds = new Set<number | string>();
  for (const ct of w.counties || []) {
    if (ct.realmId === c.realmId) {
      if (ct.ancientKingdomId) ownAncientKingdomIds.add(ct.ancientKingdomId);
      if (ct.deJureDuchyId) ownDeJureDuchyIds.add(ct.deJureDuchyId);
      if ((ct as any).continentId !== undefined) ownContinentIds.add((ct as any).continentId);
    }
  }
  for (const ak of w.ancientKingdoms || []) {
    if (ak.heirRealmId === c.realmId) {
      heirAncientKingdomIds.add(ak.id);
    }
  }
  for (const p of w.provinces || []) {
    if (p.realmId === c.realmId) {
      ownProvIds.add(p.id);
      for (const nid of p.neighbors || []) ownProvNeighbors.add(nid);
      if (p.ancientKingdomId) ownAncientKingdomIds.add(p.ancientKingdomId);
      if (p.deJureDuchyId) ownDeJureDuchyIds.add(p.deJureDuchyId);
    }
  }
  const isCoastalBurg = (b: (typeof w.burgs)[number] | undefined): boolean =>
    Boolean(
      b &&
        (b.type.includes('Port') ||
          b.settlementSite === 'Estuary Harbor' ||
          (b.cellIndex !== undefined && w.cells?.[b.cellIndex]?.isCoast))
    );
  for (const b of w.burgs || []) {
    if (b.stateId === c.realmId) {
      ownLandCoords.push({ x: b.x, y: b.y });
      if (isCoastalBurg(b)) {
        ownCoastalCoords.push({ x: b.x, y: b.y });
      }
    }
  }

  const burgsByHoldingId = new Map<string, (typeof w.burgs)[number]>();
  for (const b of w.burgs || []) {
    burgsByHoldingId.set(`holding_${b.id}`, b);
    burgsByHoldingId.set(b.id, b);
  }
  const countyById = idx.countyById;

  const curYear = w.currentYear || 1042;
  const activeWarTargetHoldings = new Set<string>();
  for (const wr of w.activeWars || []) {
    for (const hid of wr.targetHoldingIds || []) activeWarTargetHoldings.add(hid);
    for (const cb of wr.casusBellis || []) {
      if (cb.targetHoldingId) activeWarTargetHoldings.add(cb.targetHoldingId);
    }
  }
  const holdingOwnerRealmById = new Map<string, string>();
  for (const h of holdings) {
    const own = h.ownerId ? idx.charById.get(h.ownerId) : undefined;
    if (own?.realmId) holdingOwnerRealmById.set(h.id, own.realmId);
  }
  const foreignClaimsByHolding = new Map<string, number>();
  for (const ch of idx.livingChars) {
    if (!ch.claims || ch.claims.length === 0) continue;
    for (const cl of ch.claims) {
      const hOwnerRealm = holdingOwnerRealmById.get(cl.holdingId);
      if (hOwnerRealm && ch.realmId && ch.realmId !== hOwnerRealm) {
        foreignClaimsByHolding.set(cl.holdingId, (foreignClaimsByHolding.get(cl.holdingId) || 0) + 1);
      }
    }
  }

  const candidateScoreList: Array<{ holding: Holding; score: number }> = [];
  for (const h of holdings) {
    const owner = h.ownerId ? idx.charById.get(h.ownerId) : undefined;
    if (!owner || !owner.isAlive || owner.realmId === c.realmId) continue;
    if (owner.id === c.spouseId || owner.id === c.friendId) continue;
    if (c.claims?.some((cl) => cl.holdingId === h.id)) continue;
    if (RealmDiplomacyEngine.areRealmsAllied(c.realmId, owner.realmId, w)) continue;
    if (RealmDiplomacyEngine.isUnderTruce(c.realmId, owner.realmId, w)) continue;

    const targetCounty = countyById.get(h.provinceId);
    const sameDeJureDuchy = Boolean(targetCounty?.deJureDuchyId && ownDeJureDuchyIds.has(targetCounty.deJureDuchyId));
    const sameAncientKingdom = Boolean(targetCounty?.ancientKingdomId && ownAncientKingdomIds.has(targetCounty.ancientKingdomId));
    const isHeirDeJureClaim = Boolean(targetCounty?.ancientKingdomId && heirAncientKingdomIds.has(targetCounty.ancientKingdomId));

    const isAdjacentBorder = ownProvNeighbors.has(h.provinceId) || ownProvIds.has(h.provinceId);
    const hBurg = burgsByHoldingId.get(h.id);
    const isTargetCoastal = isCoastalBurg(hBurg);
    const minSeaDist =
      hBurg && isTargetCoastal && ownCoastalCoords.length > 0
        ? Math.min(...ownCoastalCoords.map((oc) => Math.hypot(oc.x - hBurg.x, oc.y - hBurg.y)))
        : Infinity;
    const minLandDist =
      hBurg && ownLandCoords.length > 0
        ? Math.min(...ownLandCoords.map((oc) => Math.hypot(oc.x - hBurg.x, oc.y - hBurg.y)))
        : Infinity;
    const isReachableSeaLane = minSeaDist <= 310;
    const targetContId = (targetCounty as any)?.continentId;
    const sharesContinent =
      ownContinentIds.size === 0 || targetContId === undefined || ownContinentIds.has(targetContId);
    const isRegionalLandReach = sharesContinent && minLandDist <= 260;
    const isEnemyRealm = RealmDiplomacyEngine.areRealmsEnemies(c.realmId, owner.realmId, w);
    const isAncestralClaim = Boolean((c.claims || []).some((cl) => cl.isAncestral && cl.holdingId === h.id));
    const isHouseClaim = Boolean(isAncestralClaim || (owner.id === c.rivalId && (isAdjacentBorder || isReachableSeaLane || isRegionalLandReach)));
    const hCulture =
      hBurg?.culture || (owner.realmId ? idx.realmById.get(owner.realmId)?.culture : undefined);
    const sameCultureOrHeritage = Boolean(
      hCulture && c.realmId && idx.realmById.get(c.realmId)?.culture === hCulture
    );

    const atkRealm = c.realmId ? idx.realmById.get(c.realmId) : undefined;
    const defRealm = owner.realmId ? idx.realmById.get(owner.realmId) : undefined;
    const atkRel = ReligionEngine.getCompiledReligion(w, c.religionId || atkRealm?.religionId || atkRealm?.religion);
    const atkCult = CultureEngine.getCompiledCulture(w, c.cultureId || atkRealm?.cultureId || atkRealm?.culture);
    const tgtRel = ReligionEngine.getCompiledReligion(w, hBurg?.religionId || defRealm?.religionId || defRealm?.religion);
    const tgtCult = CultureEngine.getCompiledCulture(w, hBurg?.cultureId || hBurg?.culture || defRealm?.cultureId || defRealm?.culture);
    const tgtLaws = ReligionEngine.resolveReligiousSocialLaws(w, tgtRel?.id, CultureEngine.toLawOverrides(tgtCult));

    const isHolySeatReclaim = Boolean(
      atkRel?.allowsHolyReclamation &&
      atkRel.centerBurgId &&
      hBurg?.id === atkRel.centerBurgId &&
      tgtRel?.id !== atkRel.id
    );
    const isLiberationCB = Boolean(
      (isAdjacentBorder || isReachableSeaLane || isRegionalLandReach) &&
      atkRel?.allowsLiberationCB &&
      (tgtLaws.laborPolicy === 'bonded_labor' || tgtLaws.laborPolicy === 'captive_tribute')
    );
    const isCaptiveRaidCB = Boolean(
      (isAdjacentBorder || isReachableSeaLane) &&
      atkRel?.allowsCaptiveRaids &&
      atkRel &&
      tgtRel &&
      tgtRel.id !== atkRel.id
    );
    const isFreeBurgAsylumCB = Boolean(
      (isAdjacentBorder || isReachableSeaLane) &&
      atkCult?.allowsFreeCityAsylum &&
      (tgtLaws.laborPolicy === 'bonded_labor' || tgtCult?.preferredLaborPolicy === 'bonded_labor')
    );

    const hasAncestralOrDeJureRight = sameDeJureDuchy || isHeirDeJureClaim || sameAncientKingdom || isAncestralClaim || isHolySeatReclaim;
    const hasSpatialReach = isAdjacentBorder || isReachableSeaLane || isRegionalLandReach;

    if (!hasAncestralOrDeJureRight && !hasSpatialReach) {
      continue;
    }

    // Prevent claim dogpiling and back-to-back re-contestation of the same settlement
    const onContestCooldown = (h.contestCooldownUntilYear || 0) > curYear;
    if (onContestCooldown && !isHolySeatReclaim) continue;
    if (activeWarTargetHoldings.has(h.id) && !isHolySeatReclaim) continue;

    const existingForeignClaims = foreignClaimsByHolding.get(h.id) || 0;
    if (existingForeignClaims >= 2 && !isHolySeatReclaim && !sameDeJureDuchy) {
      continue;
    }

    // Deterministic per-realm-per-holding spread so neighboring realms diversify targets
    const spreadKey = `${c.realmId || c.id}:${h.id}`;
    let spreadHash = 0;
    for (let si = 0; si < spreadKey.length; si++) {
      spreadHash = (spreadHash * 31 + spreadKey.charCodeAt(si)) | 0;
    }
    const diversityJitter = (Math.abs(spreadHash) % 19) - 9;

    const atkRealmForTier = c.realmId ? idx.realmById.get(c.realmId) : undefined;
    const atkSovTier = atkRealmForTier ? getRealmSovereignRank(atkRealmForTier, c.gender).titleTier : c.titleTier;
    const isSecededAtk = Boolean(atkRealmForTier?.foundedBySecession || atkRealmForTier?.id.startsWith('realm_sec'));
    const isStrivingCounty =
      atkSovTier === 'Count' || atkSovTier === 'Baron' || atkSovTier === 'Mayor';
    const isStrivingDuchy = atkSovTier === 'Duke';

    const targetOwnerRealm = owner.realmId ? idx.realmById.get(owner.realmId) : undefined;
    const targetRealmBurgCount = owner.realmId ? idx.burgsByRealm.get(owner.realmId)?.length || 0 : 0;
    const isEnemyCapital = Boolean(
      hBurg?.isCapital || (targetOwnerRealm && hBurg && targetOwnerRealm.capitalBurgId === hBurg.id)
    );

    // Hard safeguard: never fabricate/target an intact foreign realm's royal capital while outer provinces remain
    if (isEnemyCapital && targetRealmBurgCount > 2 && !isHolySeatReclaim) {
      continue;
    }

    let score = diversityJitter;
    if (existingForeignClaims === 1) score -= 45;
    else if (existingForeignClaims >= 2) score -= 85;
    if (sameDeJureDuchy) {
      score += isStrivingCounty || isSecededAtk ? 115 : 65;
    }
    if (isHeirDeJureClaim) score += isStrivingDuchy || isSecededAtk ? 75 : 45;
    if (sameAncientKingdom) {
      score += isStrivingDuchy || isSecededAtk ? 85 : isStrivingCounty ? 45 : 28;
    }
    if (isAdjacentBorder) score += 45;
    if (isReachableSeaLane) score += Math.round(32 - minSeaDist * 0.05);
    if (isEnemyRealm) score += 25;
    if (sameCultureOrHeritage) score += 16;
    if (isHouseClaim) score += 20;
    if (isHolySeatReclaim) score += 95;
    if (isLiberationCB) score += 45;
    if (isCaptiveRaidCB) score += 30;
    if (isFreeBurgAsylumCB) score += 20;

    if (isEnemyCapital) {
      // Even when reduced to 1-2 burgs, capitals remain far harder to claim than non-capital seats
      score -= targetRealmBurgCount >= 2 ? 190 : 45;
    } else if (hBurg) {
      score += 24; // Strongly prioritize border towns and frontier keeps
    }
    candidateScoreList.push({ holding: h, score });
  }

  candidateScoreList.sort((a, b) => b.score - a.score);
  return candidateScoreList.map((entry) => entry.holding);
}

/**
 * Strips landed noble titles from unlanded nobles (holding 0 burgs, 0 counties, 0 holdings,
 * or reigning over an exiled 0-settlement realm) and converts them into Claimants carrying
 * strong pressed claims on lost seats instead of styled sovereigns.
 */
export function demoteUnlandedNoblesToClaimants(w: WorldState, sharedIdx?: WorldTickIndex): void {
  const idx = sharedIdx || buildWorldIndex(w);
  const ownedHoldingIdsByChar = new Map<string, string[]>();
  for (const h of w.holdings || []) {
    if (!h.ownerId) continue;
    const list = ownedHoldingIdsByChar.get(h.ownerId) || [];
    list.push(h.id);
    ownedHoldingIdsByChar.set(h.ownerId, list);
  }
  const ownedCountyIdsByChar = new Map<string, string[]>();
  for (const ct of w.counties || []) {
    if (!ct.rulerId) continue;
    const list = ownedCountyIdsByChar.get(ct.rulerId) || [];
    list.push(ct.id);
    ownedCountyIdsByChar.set(ct.rulerId, list);
  }
  const realmBurgCounts = new Map<string, number>();
  for (const b of w.burgs || []) {
    realmBurgCounts.set(b.stateId, (realmBurgCounts.get(b.stateId) || 0) + 1);
  }
  const hasAnyMapBurgs = (w.burgs || []).length > 0;

  const landedRankTiers = new Set<TitleTier>(['Emperor', 'King', 'Duke', 'Count']);
  const landedRoles = new Set(['Monarch', 'Vassal Duke', 'Vassal Count', 'Vassal Baron']);

  for (const ch of idx.livingChars) {
    if (ch.isAlive === false) continue;
    const ownedBurgs = idx.burgsByOwner.get(ch.id)?.length || 0;
    const ownedCounties = ownedCountyIdsByChar.get(ch.id)?.length || 0;
    const ownedHoldings = ownedHoldingIdsByChar.get(ch.id)?.length || 0;
    const hasPersonalLand = ownedBurgs > 0 || ownedCounties > 0 || ownedHoldings > 0;

    const ruledRealm = idx.realmByRulerId.get(ch.id);
    const ruledRealmHasLand = Boolean(
      ruledRealm && (!hasAnyMapBurgs || (realmBurgCounts.get(ruledRealm.id) || 0) > 0)
    );

    if (hasPersonalLand || ruledRealmHasLand) continue;

    // Preserve active royal court family roles inside a landed court (Queen Consort, Crown Heir, Child)
    const isLandedCourtFamily =
      Boolean(ch.realmId && (!hasAnyMapBurgs || (realmBurgCounts.get(ch.realmId) || 0) > 0)) &&
      ['Consort', 'Crown Heir', 'Heir', 'Child', 'Cadet Prince', 'Cadet Princess', 'Dowager Regent', 'Royal Uncle', 'Vassal Consort', 'Vassal Heir'].includes(ch.role);
    if (isLandedCourtFamily && !ruledRealm) continue;

    const holdsLandedTitle =
      landedRoles.has(ch.role) ||
      landedRankTiers.has(ch.titleTier || 'Commoner') ||
      Boolean(ruledRealm && !ruledRealmHasLand) ||
      Boolean(ch.title && /^(Emperor|Empress|King|Queen|Duke|Duchess|Margrave|Margravine|Archduke|Grand Duke|Prince|Princess|Count|Countess|Earl|Baron|Baroness|Deposed)\b/i.test(ch.title));

    if (!holdsLandedTitle) continue;

    // Snapshot lost landed title once so lore & claim heritage remain accurate
    if (!ch.formerTitle && ch.title && !ch.title.startsWith('Claimant') && !ch.title.startsWith('Deposed')) {
      ch.formerTitle = ch.title;
    }

    // Ensure they possess at least a strong claim if evicted from an identifiable realm/county seat
    if (!ch.claims) ch.claims = [];
    if (ch.claims.length === 0 && ch.countyId) {
      const seatH = (w.holdings || []).find((h) => h.provinceId === ch.countyId);
      if (seatH) {
        ch.claims.push({
          holdingId: seatH.id,
          claimantId: ch.id,
          isPressed: true,
          isStrong: true,
          isAncestral: true,
          originHouse: ch.houseName,
          grantedYear: w.currentYear || 1042,
        });
      }
    }

    const claimSeatName =
      (ch.formerTitle && ch.formerTitle.replace(/^.*\bof\s+/i, '').trim()) ||
      idx.realmById.get(ch.realmId)?.name.replace(/^(Kingdom|Duchy|Principality|County|Earldom)\s+of\s+/i, '').trim() ||
      sanitizeHouseName(ch.houseName) ||
      'the Realm';

    if (!ch.isImprisoned) {
      ch.role = 'Exiled Claimant';
    }
    ch.titleTier = 'Commoner';
    ch.title = `Claimant of ${claimSeatName}`;
  }
}

/**
 * Gives independent state counties, duchies, and breakaway realms proactive De Jure ambition:
 * pursuing missing De Jure counties/duchies, forging survival alliances, and ascending the
 * feudal title ladder (County -> De Jure Duchy -> De Jure Kingdom) as they unite their patrimony.
 */
export function stepSecededRealmAmbition(w: WorldState, sharedIdx?: WorldTickIndex): void {
  const idx = sharedIdx || buildWorldIndex(w);
  const ancientKingdoms = w.ancientKingdoms || [];
  const duchyById = new Map<string, { id: string; name: string; ancientKingdomId: string; countyIds: string[] }>();
  const akById = new Map(ancientKingdoms.map((ak) => [ak.id, ak]));
  for (const ak of ancientKingdoms) {
    for (const dj of ak.duchyTitles || []) {
      duchyById.set(dj.id, dj);
    }
  }

  const stripAncientCrownPrefix = (name: string): string =>
    name
      .replace(/^(Old Kingdom of|Elder Crown of|Ancient Realm of|Kingdom of|High Kingdom of|Crown of)\s+/i, '')
      .trim();

  const isHoldingForeignCapital = (h: Holding, attackerRealmId: string): { isCap: boolean; otherBurgs: number } => {
    const hBurg = (w.burgs || []).find(
      (b) => b.id === h.id || `holding_${b.id}` === h.id || h.id.endsWith(b.id)
    );
    const ownerRealmId = hBurg?.stateId || idx.charById.get(h.ownerId || '')?.realmId;
    if (!ownerRealmId || ownerRealmId === attackerRealmId) return { isCap: false, otherBurgs: 0 };
    const ownerRealm = idx.realmById.get(ownerRealmId);
    const isCap = Boolean(hBurg?.isCapital || (ownerRealm && hBurg && ownerRealm.capitalBurgId === hBurg.id));
    const otherBurgs = (idx.burgsByRealm.get(ownerRealmId) || []).filter((b) => b.id !== hBurg?.id).length;
    return { isCap, otherBurgs };
  };

  for (const realm of w.realms || []) {
    const ruler = realm.rulerId ? idx.charById.get(realm.rulerId) : undefined;
    if (!ruler || ruler.isAlive === false) continue;

    const realmBurgs = idx.burgsByRealm.get(realm.id) || [];
    if (realmBurgs.length === 0) continue;

    const curRank = getRealmSovereignRank(realm, ruler.gender);
    const isSeceded = Boolean(realm.foundedBySecession || realm.id.startsWith('realm_sec'));
    const isSubRoyalState =
      curRank.titleTier === 'Count' ||
      curRank.titleTier === 'Baron' ||
      curRank.titleTier === 'Mayor' ||
      curRank.titleTier === 'Duke';
    if (!isSeceded && !isSubRoyalState) continue;

    const isPlayerRealm = w.appMode === 'game' && Boolean(w.playerRealmId) && w.playerRealmId === realm.id;
    const realmCounties = (w.counties || []).filter((ct) => ct.realmId === realm.id);
    const realmCountyIdSet = new Set(realmCounties.map((ct) => ct.id));

    // Determine primary De Jure Duchy and De Jure Ancient Kingdom for this realm
    const duchyCounts = new Map<string, number>();
    const akCounts = new Map<string, number>();
    const capBurg = realmBurgs.find((b) => b.id === realm.capitalBurgId || b.isCapital) || realmBurgs[0];
    const capCounty = capBurg?.countyId ? idx.countyById.get(capBurg.countyId) : realmCounties[0];

    for (const ct of realmCounties) {
      if (ct.deJureDuchyId) duchyCounts.set(ct.deJureDuchyId, (duchyCounts.get(ct.deJureDuchyId) || 0) + 1);
      if (ct.ancientKingdomId) akCounts.set(ct.ancientKingdomId, (akCounts.get(ct.ancientKingdomId) || 0) + 1);
    }

    let targetDuchyId = capCounty?.deJureDuchyId;
    let bestDuchyCnt = targetDuchyId ? duchyCounts.get(targetDuchyId) || 0 : 0;
    for (const [did, cnt] of duchyCounts.entries()) {
      if (cnt > bestDuchyCnt) {
        bestDuchyCnt = cnt;
        targetDuchyId = did;
      }
    }
    const targetDuchy = targetDuchyId ? duchyById.get(targetDuchyId) : undefined;

    let targetAkId = capCounty?.ancientKingdomId;
    let bestAkCnt = targetAkId ? akCounts.get(targetAkId) || 0 : 0;
    for (const [aid, cnt] of akCounts.entries()) {
      if (cnt > bestAkCnt) {
        bestAkCnt = cnt;
        targetAkId = aid;
      }
    }
    const targetAk = targetAkId ? akById.get(targetAkId) : undefined;

    const isCountTier =
      curRank.titleTier === 'Count' || curRank.titleTier === 'Baron' || curRank.titleTier === 'Mayor';
    const isDukeTier = curRank.titleTier === 'Duke';

    // Non-feudal polities (Merchant Republics, Free Leagues, City-States, Prince-Bishoprics,
    // Theocratic Orders, Monastic Commonwealths) completely avoid feudal de jure title elevation.
    const govProfile = getGovernmentProfile(realm.government);
    const isExcludedFromFeudalElevation =
      govProfile.category === 'Mercantile' ||
      govProfile.category === 'Ecclesiastical' ||
      realm.governmentType === 'Merchant Republic' ||
      realm.governmentType === 'Theocracy' ||
      /\b(merchant republic|republic|city-state|free.*league|hanseatic|commune|syndic|prince-bishopric|archbishopric|bishopric|theocrac|theocratic|monastic|abbey|holy order|commandery)\b/i.test(
        `${realm.government || ''} ${realm.name || ''}`
      );
    if (isExcludedFromFeudalElevation) {
      if (realm.elevationPetition) delete realm.elevationPetition;
      continue;
    }

    // 1. Seek defensive alliances with enemies of our enemies / non-hostile neighbors (AI-controlled states)
    if (
      !isPlayerRealm &&
      (realm.alliedRealmIds?.length || 0) < RealmDiplomacyEngine.getMaxAlliancesForRealm(realm.id, w) &&
      worldRand(w, 'realm_ambition', realm.id, 'seek_ally') < (isSeceded ? 0.22 : 0.1)
    ) {
      const candidateAlly = (w.realms || []).find((other) => {
        if (other.id === realm.id) return false;
        if (RealmDiplomacyEngine.areRealmsAllied(realm.id, other.id, w)) return false;
        if (RealmDiplomacyEngine.areRealmsEnemies(realm.id, other.id, w)) return false;
        const sharesRival = (realm.enemyRealmIds || []).some((eid) => other.enemyRealmIds?.includes(eid));
        return sharesRival || (realm.diplomaticRelations?.[other.id] ?? 0) >= 15;
      });
      if (candidateAlly) {
        RealmDiplomacyEngine.forgeAlliance(realm.id, candidateAlly.id, w, false, 'Defensive Pact');
      }
    }

    // 2. Active military standing build-up for seceded & ambitious sub-royal states seeking higher crowns
    const availGold = realm.treasury ?? ruler.treasury ?? 0;
    if (!isPlayerRealm) {
      const standingCap = calculateCharacterFeudalStanding(ruler, w, {
        burgsByOwner: idx.burgsByOwner,
        childrenByLiege: idx.vassalsByLiege,
      }).menAtArms;
      const fiscalCap = computeFiscalMenAtArmsCap(realm, ruler, w);
      const minStandingTarget = realmBurgs.length <= 1 ? 28 : realmBurgs.length <= 2 ? 55 : 100;
      const targetStandingMaA = Math.min(
        fiscalCap,
        Math.max(minStandingTarget, Math.round(standingCap * (isSeceded ? 1.12 : 1.05)))
      );
      const netMonthlyBal = realm.budget?.lastReport?.netBalance ?? 1;
      if (
        availGold >= 160 &&
        netMonthlyBal > 1.5 &&
        (ruler.menAtArms || 0) < targetStandingMaA &&
        worldRand(w, 'realm_ambition', realm.id, 'raise_maa') < (isSeceded ? 0.35 : 0.18)
      ) {
        if (realm.treasury !== undefined) {
          realm.treasury = Math.round((realm.treasury - 45) * 10) / 10;
          recordRealmBudgetExtra(realm, w, 'militaryCapex', 45);
        } else {
          ruler.treasury = Math.round(((ruler.treasury || 0) - 45) * 10) / 10;
        }
        ruler.menAtArms = (ruler.menAtArms || 0) + 35;
        ruler.prestige = (ruler.prestige || 0) + 12;
      }
    }

    // 3. Proactive De Jure Ambition: counties strictly strive for their De Jure Duchy;
    //    duchies strictly strive for their De Jure Kingdom (NO skipping a tier!).
    const curYear = w.currentYear || 1042;
    const isAtWar = ClaimAndWarEngine.isRealmInActiveWar(realm.id, w);
    if (
      !isPlayerRealm &&
      (isCountTier || isDukeTier || isSeceded) &&
      (ruler.age ?? 25) >= 16 &&
      !isAtWar &&
      (ruler.claims?.filter((cl) => cl.isDeJure && !cl.revokedByDecree).length || 0) < 3 &&
      availGold >= 260 &&
      (ruler.prestige || 0) >= (isCountTier ? 160 : 320) &&
      worldRand(w, 'realm_ambition', realm.id, 'dejure_claim') < (isSeceded ? 0.11 : 0.06)
    ) {
      const desiredCountyIds: string[] = [];
      if (isCountTier && targetDuchy) {
        for (const cid of targetDuchy.countyIds) {
          if (!realmCountyIdSet.has(cid)) desiredCountyIds.push(cid);
        }
      } else if (isDukeTier && targetAk) {
        for (const cid of targetAk.countyIds) {
          if (!realmCountyIdSet.has(cid)) desiredCountyIds.push(cid);
        }
      }

      if (desiredCountyIds.length > 0) {
        const desiredSet = new Set(desiredCountyIds);
        const targetHoldings = (w.holdings || []).filter((h) => {
          if (!desiredSet.has(h.provinceId)) return false;
          const owner = h.ownerId ? idx.charById.get(h.ownerId) : undefined;
          if (!owner || !owner.isAlive || owner.realmId === realm.id) return false;
          if (ruler.claims?.some((cl) => cl.holdingId === h.id)) return false;
          if ((h.contestCooldownUntilYear || 0) > curYear) return false;
          if (RealmDiplomacyEngine.areRealmsAllied(realm.id, owner.realmId, w)) return false;
          if (RealmDiplomacyEngine.isUnderTruce(realm.id, owner.realmId, w)) return false;
          const capCheck = isHoldingForeignCapital(h, realm.id);
          if (capCheck.isCap && capCheck.otherBurgs >= 2) return false;
          return true;
        });

        if (targetHoldings.length > 0) {
          targetHoldings.sort((a, b) => {
            const aCap = isHoldingForeignCapital(a, realm.id).isCap ? 1 : 0;
            const bCap = isHoldingForeignCapital(b, realm.id).isCap ? 1 : 0;
            if (aCap !== bCap) return aCap - bCap;
            const aSameDj = targetDuchy?.countyIds.includes(a.provinceId) ? 1 : 0;
            const bSameDj = targetDuchy?.countyIds.includes(b.provinceId) ? 1 : 0;
            return bSameDj - aSameDj;
          });
          const pickedHolding = targetHoldings[0];
          const pickedCounty = idx.countyById.get(pickedHolding.provinceId);
          const charterCost = isDukeTier ? 240 : 180;
          if (realm.treasury !== undefined && realm.treasury >= charterCost) {
            realm.treasury = Math.round((realm.treasury - charterCost) * 10) / 10;
            recordRealmBudgetExtra(realm, w, 'diplomacyAndPatronage', charterCost);
          } else if ((ruler.treasury || 0) >= charterCost) {
            ruler.treasury = Math.round(((ruler.treasury || 0) - charterCost) * 10) / 10;
          } else {
            continue;
          }

          if (!ruler.claims) ruler.claims = [];
          const higherTitleLabel = isCountTier
            ? targetDuchy?.name || pickedCounty?.name || pickedHolding.name
            : targetAk?.name || pickedCounty?.name || pickedHolding.name;
          ruler.claims.push({
            holdingId: pickedHolding.id,
            claimantId: ruler.id,
            isPressed: true,
            isStrong: true,
            isDeJure: true,
            deJureKingdomId: isDukeTier ? targetAk?.id || pickedCounty?.ancientKingdomId : undefined,
            deJureTitleName: higherTitleLabel,
            claimReason: isCountTier
              ? `De jure ambition to unite 75% of the Duchy of ${higherTitleLabel}`
              : `De jure claim to restore 75% of the ${higherTitleLabel}`,
            grantedYear: curYear,
          });
          if (!w.history) w.history = [];
          w.history.push({
            id: generateUniqueId('hist_dejure_strive'),
            year: curYear,
            title: `De Jure Ambition: ${realm.name} Claims ${pickedHolding.name}`,
            category: 'Dynastic Drama',
            description: `Striving to secure the requisite 75% of the de jure realm of ${higherTitleLabel}, ${ruler.name} of ${realm.name} asserted historic charters over ${pickedHolding.name}.`,
            primaryActorId: ruler.id,
            realmId: realm.id,
          });
        }
      }
    }

    // 4. REVISED ANCIENT DE JURE TITLE ELEVATION PROTOCOL:
    //    - Strict step-by-step hierarchy: Count/Earl -> Duke -> King (NEVER jump Count -> King!)
    //    - Must hold >= 75% of the historical de jure title's counties directly OR via sworn vassals
    //    - Costly, multi-year sustained petition (4 yrs / ~890g for Duchy, 8 yrs / ~2820g for Kingdom)
    //    - High prestige, piety, peace, low unrest, and good standing with the faith required
    //    - Provokes severe diplomatic backlash, pressed rival claims, and potential de jure wars!
    const directAndVassalCountyIds = new Set<string>(realmCountyIdSet);
    const realmCharIds = new Set<string>([ruler.id]);
    for (const ch of w.characters || []) {
      if (ch.isAlive !== false && ch.realmId === realm.id) realmCharIds.add(ch.id);
    }
    for (const ct of w.counties || []) {
      if (ct.rulerId && realmCharIds.has(ct.rulerId)) directAndVassalCountyIds.add(ct.id);
    }

    const avgUnrest =
      realmBurgs.reduce((sum, b) => sum + (b.unrest || 0), 0) / Math.max(1, realmBurgs.length);
    const prestige = ruler.prestige || 0;
    const piety = ruler.piety || 0;
    const warExhaustion = realm.warExhaustion || 0;
    const isUnderCensure = Boolean(
      realm.clericalDossier?.isExcommunicated ||
        realm.clericalDossier?.interdictActive ||
        (realm.interdictUntilYear !== undefined && realm.interdictUntilYear >= curYear)
    );
    const cleanRealmCore = stripRealmPrefix(realm.name) || sanitizeHouseName(ruler.houseName) || 'the Marches';
    const existingNames = new Set(
      (w.realms || []).filter((r) => r.id !== realm.id).map((r) => r.name.toLowerCase())
    );

    const duchyTotal = targetDuchy?.countyIds.length || 0;
    const duchyOwned = targetDuchy
      ? targetDuchy.countyIds.filter((cid) => directAndVassalCountyIds.has(cid)).length
      : 0;
    const duchyShare = duchyTotal > 0 ? duchyOwned / duchyTotal : 0;

    const akTotal = targetAk?.countyIds.length || 0;
    const akOwned = targetAk
      ? targetAk.countyIds.filter((cid) => directAndVassalCountyIds.has(cid)).length
      : 0;
    const akShare = akTotal > 0 ? akOwned / akTotal : 0;

    const payRealmOrRuler = (cost: number): boolean => {
      if (realm.treasury !== undefined && realm.treasury >= cost) {
        realm.treasury = Math.round((realm.treasury - cost) * 10) / 10;
        recordRealmBudgetExtra(realm, w, 'diplomacyAndPatronage', cost);
        return true;
      }
      if ((ruler.treasury || 0) >= cost) {
        ruler.treasury = Math.round(((ruler.treasury || 0) - cost) * 10) / 10;
        return true;
      }
      return false;
    };

    const triggerDeJureBacklash = (
      targetTier: 'Duke' | 'King',
      deJureCountyIds: string[],
      titleName: string,
      isOpeningPetition: boolean
    ) => {
      const rivalRealmIds = new Set<string>();
      for (const ct of w.counties || []) {
        if (deJureCountyIds.includes(ct.id) && ct.realmId && ct.realmId !== realm.id) {
          rivalRealmIds.add(ct.realmId);
        }
      }
      const penOpin = targetTier === 'King' ? (isOpeningPetition ? -38 : -65) : isOpeningPetition ? -24 : -42;

      for (const rivalId of rivalRealmIds) {
        const rivalRealm = idx.realmById.get(rivalId);
        if (!rivalRealm) continue;
        if (!realm.diplomaticRelations) realm.diplomaticRelations = {};
        if (!rivalRealm.diplomaticRelations) rivalRealm.diplomaticRelations = {};
        realm.diplomaticRelations[rivalId] = Math.max(-100, (realm.diplomaticRelations[rivalId] ?? 0) + penOpin);
        rivalRealm.diplomaticRelations[realm.id] = Math.max(
          -100,
          (rivalRealm.diplomaticRelations[realm.id] ?? 0) + penOpin
        );
        if (!isOpeningPetition) {
          if (!rivalRealm.enemyRealmIds) rivalRealm.enemyRealmIds = [];
          if (!rivalRealm.enemyRealmIds.includes(realm.id)) rivalRealm.enemyRealmIds.push(realm.id);
        }
        const rivalRuler = rivalRealm.rulerId ? idx.charById.get(rivalRealm.rulerId) : undefined;
        if (rivalRuler && rivalRuler.isAlive !== false) {
          if (!rivalRuler.opinions) rivalRuler.opinions = {};
          rivalRuler.opinions[ruler.id] = Math.max(-100, (rivalRuler.opinions[ruler.id] ?? 0) + penOpin);
          // Grant pressed de jure counter-claim on one of petitioner's contested border holdings
          if (!rivalRuler.claims) rivalRuler.claims = [];
          const borderHolding = (w.holdings || []).find(
            (h) =>
              deJureCountyIds.includes(h.provinceId) &&
              directAndVassalCountyIds.has(h.provinceId) &&
              !rivalRuler.claims!.some((cl) => cl.holdingId === h.id)
          );
          if (borderHolding) {
            rivalRuler.claims.push({
              holdingId: borderHolding.id,
              claimantId: rivalRuler.id,
              isPressed: true,
              isStrong: !isOpeningPetition,
              isDeJure: true,
              deJureTitleName: titleName,
              claimReason: `Contested elevation of ${titleName} by ${realm.name}`,
              grantedYear: curYear,
            });
          }
        }
      }

      // Existing crowns resent an "Upstart Kingdom"
      if (targetTier === 'King' && !isOpeningPetition) {
        for (const other of w.realms || []) {
          if (other.id === realm.id || rivalRealmIds.has(other.id)) continue;
          if (RealmDiplomacyEngine.areRealmsAllied(realm.id, other.id, w)) continue;
          const otherRank = getRealmSovereignRank(other);
          if (otherRank.titleTier !== 'King' && otherRank.titleTier !== 'Emperor') continue;
          const sameCultureOrFaith =
            (other.cultureId && other.cultureId === realm.cultureId) ||
            (other.religionId && other.religionId === realm.religionId);
          if (!sameCultureOrFaith) continue;
          if (!other.diplomaticRelations) other.diplomaticRelations = {};
          other.diplomaticRelations[realm.id] = Math.max(-100, (other.diplomaticRelations[realm.id] ?? 0) - 20);
        }
      }
    };

    // Advance or invalidate an active elevation petition
    const activePet = realm.elevationPetition;
    if (activePet) {
      if (activePet.lastTickYear === curYear) continue;
      activePet.lastTickYear = curYear;

      const isDuchyPet = activePet.targetTier === 'Duke';
      const petObj = isDuchyPet ? duchyById.get(activePet.targetTitleId) : akById.get(activePet.targetTitleId);
      const petTotal = petObj?.countyIds.length || 0;
      const petOwned = petObj
        ? petObj.countyIds.filter((cid) => directAndVassalCountyIds.has(cid)).length
        : 0;
      const petShare = petTotal > 0 ? petOwned / petTotal : 0;
      const tierValid = isDuchyPet ? isCountTier : isDukeTier;

      // Collapse condition: dropped below 75%, wrong tier, ruler changed/imprisoned, or excommunicated for King
      if (
        !tierValid ||
        petShare < 0.75 ||
        activePet.petitionerRulerId !== ruler.id ||
        ruler.isImprisoned ||
        (!isDuchyPet && isUnderCensure)
      ) {
        const failPrestigeLoss = isDuchyPet ? 60 : 140;
        ruler.prestige = Math.max(0, (ruler.prestige || 0) - failPrestigeLoss);
        if (!w.history) w.history = [];
        w.history.push({
          id: generateUniqueId('hist_elev_fail'),
          year: curYear,
          title: `Elevation Petition Collapsed: ${realm.name}`,
          category: 'Dynastic Drama',
          description: `${ruler.name}'s bid to proclaim the ${activePet.proposedRealmName} (${petOwned}/${petTotal} counties held) collapsed after failing to sustain 75% de jure control, legitimacy, or royal favor.`,
          primaryActorId: ruler.id,
          realmId: realm.id,
        });
        delete realm.elevationPetition;
        continue;
      }

      // Active war pauses the coronation negotiations
      if (isAtWar) {
        activePet.interruptedCount += 1;
        continue;
      }

      // Annual diplomatic & chancery upkeep
      const annualFee = isDuchyPet ? 60 : 140;
      if (!payRealmOrRuler(annualFee)) {
        activePet.interruptedCount += 1;
        continue;
      }
      activePet.upkeepPaidTotal += annualFee;
      activePet.progressYears += 1;

      if (activePet.progressYears < activePet.requiredYears) {
        continue;
      }

      // Final Coronation / Investiture Gate
      const finalCost = isDuchyPet ? 200 : 500;
      const minPrestige = isDuchyPet ? 450 : 1000;
      if (prestige < minPrestige || !payRealmOrRuler(finalCost)) {
        continue;
      }
      activePet.upkeepPaidTotal += finalCost;

      const oldName = realm.name;
      if (isDuchyPet) {
        const isTribal = realm.government === 'Tribal' || /^chiefdom|^tribe/i.test(realm.name);
        realm.government = isTribal ? 'Tribal' : 'High Duchy';
      } else {
        const isNomad = realm.government === 'Nomadic Horde';
        realm.government = isNomad ? 'Nomadic Horde' : 'Feudal Kingdom';
        const petitionedAk = akById.get(activePet.targetTitleId);
        if (petitionedAk) petitionedAk.heirRealmId = realm.id;
      }
      realm.name = activePet.proposedRealmName;
      realm.elevatedTierCount = (realm.elevatedTierCount || 0) + 1;
      const newRank = getRealmSovereignRank(realm, ruler.gender);
      ruler.role = 'Monarch';
      ruler.titleTier = newRank.titleTier;
      ruler.title = `${newRank.rankTitle} of ${stripRealmPrefix(realm.name)}`;
      ruler.prestige = (ruler.prestige || 0) + (isDuchyPet ? 180 : 350);
      for (const b of realmBurgs) {
        if (b.ownerId === ruler.id) b.rulerTitle = ruler.title;
      }

      triggerDeJureBacklash(activePet.targetTier, petObj?.countyIds || [], activePet.targetTitleName, false);
      delete realm.elevationPetition;

      if (!w.history) w.history = [];
      w.history.push({
        id: generateUniqueId('hist_elev'),
        year: curYear,
        title: `${newRank.rankTitle} Proclaimed: ${realm.name}`,
        category: 'Coronation',
        description: `After ${activePet.requiredYears} years of petitioning and ${activePet.upkeepPaidTotal}g spent holding ${petOwned}/${petTotal} (${Math.round(petShare * 100)}%) de jure counties of ${activePet.targetTitleName}, ${ruler.name} elevated ${oldName} into the sovereign ${realm.name}, provoking fierce resentment among rival de jure claimants.`,
        primaryActorId: ruler.id,
        realmId: realm.id,
        meta: {
          isSovereign: true,
          transitionKind: 'elevation',
          previousRealmName: oldName,
        },
      });
      continue;
    }

    // No active petition yet — check strict eligibility to OPEN a costly, multi-year de jure petition!
    const canPetitionDuchy =
      isCountTier &&
      Boolean(targetDuchy) &&
      duchyTotal >= 1 &&
      duchyShare >= 0.75 &&
      !isAtWar &&
      warExhaustion < 25 &&
      avgUnrest < 35 &&
      prestige >= 450 &&
      piety >= 40 &&
      availGold >= 450 &&
      !ruler.isImprisoned;

    const canPetitionKingdom =
      isDukeTier &&
      Boolean(targetAk) &&
      akTotal >= 2 &&
      akShare >= 0.75 &&
      !isAtWar &&
      warExhaustion < 20 &&
      avgUnrest < 30 &&
      prestige >= 1000 &&
      piety >= 120 &&
      availGold >= 1200 &&
      !isUnderCensure &&
      !ruler.isImprisoned;

    if (canPetitionDuchy && targetDuchy) {
      const upfrontCost = 450;
      if (payRealmOrRuler(upfrontCost)) {
        const isTribal = realm.government === 'Tribal' || /^chiefdom|^tribe/i.test(realm.name);
        const djCore = stripRealmPrefix(targetDuchy.name) || cleanRealmCore;
        const dukeOpts = isTribal
          ? [`High Chiefdom of ${djCore}`, `Clans of ${djCore}`, `High Chiefdom of ${cleanRealmCore}`]
          : [
              `Duchy of ${djCore}`,
              `Grand Duchy of ${djCore}`,
              `Principality of ${djCore}`,
              `Duchy of ${cleanRealmCore}`,
            ];
        const proposedRealmName =
          dukeOpts.find((n) => !existingNames.has(n.toLowerCase())) || `Principality of ${cleanRealmCore}`;
        realm.elevationPetition = {
          targetTier: 'Duke',
          targetTitleId: targetDuchy.id,
          targetTitleName: targetDuchy.name,
          proposedRealmName,
          petitionerRulerId: ruler.id,
          startedYear: curYear,
          requiredYears: 4,
          progressYears: 0,
          upkeepPaidTotal: upfrontCost,
          interruptedCount: 0,
          lastTickYear: curYear,
        };
        triggerDeJureBacklash('Duke', targetDuchy.countyIds, targetDuchy.name, true);
        if (!w.history) w.history = [];
        w.history.push({
          id: generateUniqueId('hist_elev_pet'),
          year: curYear,
          title: `De Jure Petition Opened: ${proposedRealmName}`,
          category: 'Dynastic Drama',
          description: `Holding ${duchyOwned}/${duchyTotal} (${Math.round(duchyShare * 100)}%) counties of ${targetDuchy.name}, ${ruler.name} of ${realm.name} committed ${upfrontCost}g to a 4-year petition for Ducal status — alarming rival claimants.`,
          primaryActorId: ruler.id,
          realmId: realm.id,
        });
      }
    } else if (canPetitionKingdom && targetAk) {
      const upfrontCost = 1200;
      if (payRealmOrRuler(upfrontCost)) {
        const isNomad = realm.government === 'Nomadic Horde';
        const akCore = stripAncientCrownPrefix(targetAk.name) || cleanRealmCore;
        const kingOpts = isNomad
          ? [`Khanate of ${akCore}`, `Golden Horde of ${akCore}`, `Khanate of ${cleanRealmCore}`]
          : [
              `Kingdom of ${akCore}`,
              `High Kingdom of ${akCore}`,
              `Crown of ${akCore}`,
              `Kingdom of ${cleanRealmCore}`,
            ];
        const proposedRealmName =
          kingOpts.find((n) => !existingNames.has(n.toLowerCase())) || `Crown of ${cleanRealmCore}`;
        realm.elevationPetition = {
          targetTier: 'King',
          targetTitleId: targetAk.id,
          targetTitleName: targetAk.name,
          proposedRealmName,
          petitionerRulerId: ruler.id,
          startedYear: curYear,
          requiredYears: 8,
          progressYears: 0,
          upkeepPaidTotal: upfrontCost,
          interruptedCount: 0,
          lastTickYear: curYear,
        };
        triggerDeJureBacklash('King', targetAk.countyIds, targetAk.name, true);
        if (!w.history) w.history = [];
        w.history.push({
          id: generateUniqueId('hist_elev_pet'),
          year: curYear,
          title: `Royal Petition Opened: ${proposedRealmName}`,
          category: 'Dynastic Drama',
          description: `Holding ${akOwned}/${akTotal} (${Math.round(akShare * 100)}%) counties of the ancient realm of ${targetAk.name}, ${ruler.name} of ${realm.name} committed ${upfrontCost}g to an 8-year royal coronation petition — stirring outrage across rival courts.`,
          primaryActorId: ruler.id,
          realmId: realm.id,
        });
      }
    }
  }
}

// ============================================
// 5B. INTER-STATE DIPLOMACY (ALLIES & ENEMIES)
// ============================================

export class RealmDiplomacyEngine {
  static ensureRealmDiplomacy(w: WorldState): void {
    for (const r of w.realms || []) {
      if (!r.alliedRealmIds) r.alliedRealmIds = [];
      if (!r.enemyRealmIds) r.enemyRealmIds = [];
      if (!r.diplomaticRelations) r.diplomaticRelations = {};
      if (!r.truceUntilYearByRealm) r.truceUntilYearByRealm = {};
    }
  }

  static isUnderTruce(realmAId: string, realmBId: string, w: WorldState): boolean {
    if (!realmAId || !realmBId || realmAId === realmBId) return false;
    const ra = w.realms?.find((r) => r.id === realmAId);
    const rb = w.realms?.find((r) => r.id === realmBId);
    const nowYear = w.currentYear || 0;
    const untilA = ra?.truceUntilYearByRealm?.[realmBId] || 0;
    const untilB = rb?.truceUntilYearByRealm?.[realmAId] || 0;
    return Math.max(untilA, untilB) > nowYear;
  }

  static setRealmTruce(realmAId: string, realmBId: string, years: number, w: WorldState): void {
    setRealmTruce(realmAId, realmBId, years, w);
  }

  static areRealmsAllied(realmAId: string, realmBId: string, w: WorldState): boolean {
    if (!realmAId || !realmBId || realmAId === realmBId) return false;
    const ra = w.realms?.find((r) => r.id === realmAId);
    const rb = w.realms?.find((r) => r.id === realmBId);
    return Boolean(ra?.alliedRealmIds?.includes(realmBId) || rb?.alliedRealmIds?.includes(realmAId));
  }

  static areRealmsEnemies(realmAId: string, realmBId: string, w: WorldState): boolean {
    if (!realmAId || !realmBId || realmAId === realmBId) return false;
    const ra = w.realms?.find((r) => r.id === realmAId);
    const rb = w.realms?.find((r) => r.id === realmBId);
    const atWar = (w.activeWars || []).some(
      (war) =>
        (war.attackerRealmId === realmAId && war.defenderRealmId === realmBId) ||
        (war.attackerRealmId === realmBId && war.defenderRealmId === realmAId)
    );
    return (
      atWar ||
      Boolean(ra?.enemyRealmIds?.includes(realmBId) || rb?.enemyRealmIds?.includes(realmAId))
    );
  }

  static getRealmRelation(realmAId: string, realmBId: string, w: WorldState): number {
    const ra = w.realms?.find((r) => r.id === realmAId);
    return ra?.diplomaticRelations?.[realmBId] ?? 0;
  }

  static adjustRealmRelation(realmAId: string, realmBId: string, delta: number, w: WorldState): void {
    if (!realmAId || !realmBId || realmAId === realmBId) return;
    RealmDiplomacyEngine.ensureRealmDiplomacy(w);
    const ra = w.realms?.find((r) => r.id === realmAId);
    const rb = w.realms?.find((r) => r.id === realmBId);
    if (!ra || !rb) return;
    ra.diplomaticRelations![realmBId] = Math.max(-100, Math.min(100, (ra.diplomaticRelations![realmBId] ?? 0) + delta));
    rb.diplomaticRelations![realmAId] = Math.max(-100, Math.min(100, (rb.diplomaticRelations![realmAId] ?? 0) + delta));
  }

  static seedInitialRealmDiplomacy(w: WorldState): void {
    RealmDiplomacyEngine.ensureRealmDiplomacy(w);
    const realms = w.realms || [];
    if (realms.length < 2) return;

    const alreadySeeded = realms.some(
      (r) =>
        (r.alliedRealmIds && r.alliedRealmIds.length > 0) ||
        (r.enemyRealmIds && r.enemyRealmIds.length > 0) ||
        (r.diplomaticRelations && Object.keys(r.diplomaticRelations).length > 0)
    );
    if (alreadySeeded) return;

    const allianceCandidates: Array<{ ra: (typeof realms)[number]; rb: (typeof realms)[number]; rel: number; married: boolean }> = [];

    for (let i = 0; i < realms.length; i++) {
      for (let j = i + 1; j < realms.length; j++) {
        const ra = realms[i];
        const rb = realms[j];
        const ka = w.characters.find((c) => c.id === ra.rulerId);
        const kb = w.characters.find((c) => c.id === rb.rulerId);
        const married = Boolean(ka && kb && (ka.spouseId === kb.id || kb.spouseId === ka.id));
        let rel = 0;
        const relAObj = ReligionEngine.getCompiledReligion(w, ra.religionId || ra.religion);
        const relBObj = ReligionEngine.getCompiledReligion(w, rb.religionId || rb.religion);
        const cultAObj = CultureEngine.getCompiledCulture(w, ra.cultureId || ra.culture);
        const cultBObj = CultureEngine.getCompiledCulture(w, rb.cultureId || rb.culture);

        if (ra.religionId === rb.religionId || ra.religion === rb.religion) {
          rel += 12;
        } else if (relAObj || relBObj) {
          const syn = Math.max(relAObj?.syncretismLevel || 0, relBObj?.syncretismLevel || 0);
          const avgFaithOp = ((relAObj?.opinionVsOtherFaith ?? -10) + (relBObj?.opinionVsOtherFaith ?? -10)) * 0.35;
          rel += Math.round(avgFaithOp + syn * 5);
        }
        if (ra.cultureId === rb.cultureId || ra.culture === rb.culture) {
          rel += 10;
        } else if (cultAObj && cultBObj && cultAObj.linguisticBaseId === cultBObj.linguisticBaseId) {
          rel += 5;
        }
        if (ka && kb) {
          rel += Math.round(((ka.opinions?.[kb.id] ?? 0) + (kb.opinions?.[ka.id] ?? 0)) * 0.2);
          if (married) rel += 42;
        }
        const capA = w.burgs?.find((b) => b.id === ra.capitalBurgId);
        const capB = w.burgs?.find((b) => b.id === rb.capitalBurgId);
        const dist = capA && capB ? Math.hypot(capA.x - capB.x, capA.y - capB.y) : 300;
        // Close neighbors tend to have border friction unless bound by marriage
        if (dist < 240 && !married) rel -= 14;

        rel = Math.max(-100, Math.min(100, rel));
        ra.diplomaticRelations![rb.id] = rel;
        rb.diplomaticRelations![ra.id] = rel;

        if (rel >= 32 || married) {
          allianceCandidates.push({ ra, rb, rel, married });
        } else if (rel <= -32) {
          ra.enemyRealmIds!.push(rb.id);
          rb.enemyRealmIds!.push(ra.id);
        }
      }
    }

    // Prioritize marriages & highest-trust pairs while capping initial alliances at 2 per realm
    allianceCandidates.sort((a, b) => Number(b.married) - Number(a.married) || b.rel - a.rel);
    for (const cand of allianceCandidates) {
      if ((cand.ra.alliedRealmIds?.length || 0) >= 2 || (cand.rb.alliedRealmIds?.length || 0) >= 2) {
        continue;
      }
      cand.ra.alliedRealmIds!.push(cand.rb.id);
      cand.rb.alliedRealmIds!.push(cand.ra.id);
    }
  }

  static getMaxAlliancesForRealm(realmId: string, w: WorldState): number {
    const realm = w.realms?.find((r) => r.id === realmId);
    const ruler = realm?.rulerId ? w.characters.find((c) => c.id === realm.rulerId && c.isAlive !== false) : undefined;
    const traits = ruler ? collectAllCharacterTraits(ruler) : [];
    const hasDiplomatBonus = traits.includes('Diplomat') || traits.includes('Grey Eminence');
    return hasDiplomatBonus ? 3 : 2;
  }

  static forgeAlliance(
    realmAId: string,
    realmBId: string,
    w: WorldState,
    bypassNegotiation = false,
    allianceType: AllianceType = 'Full Military Alliance'
  ): { success: boolean; summary: string } {
    if (realmAId === realmBId) return { success: false, summary: 'A realm cannot ally with itself.' };
    RealmDiplomacyEngine.ensureRealmDiplomacy(w);
    const ra = w.realms?.find((r) => r.id === realmAId);
    const rb = w.realms?.find((r) => r.id === realmBId);
    if (!ra || !rb) return { success: false, summary: 'Realm not found.' };

    const atWar = (w.activeWars || []).some((war) => {
      const atkSide = new Set([war.attackerRealmId, ...(war.attackerAlliedRealmIds || [])]);
      const defSide = new Set([war.defenderRealmId, ...(war.defenderAlliedRealmIds || [])]);
      return (
        (atkSide.has(realmAId) && defSide.has(realmBId)) ||
        (defSide.has(realmAId) && atkSide.has(realmBId))
      );
    });
    if (atWar) {
      return {
        success: false,
        summary: 'Cannot forge an alliance with a realm fighting on the opposite side of an active war!',
      };
    }

    if (RealmDiplomacyEngine.areRealmsAllied(realmAId, realmBId, w)) {
      return { success: false, summary: `${ra.name} and ${rb.name} are already bound by alliance.` };
    }

    const maxAlliesA = RealmDiplomacyEngine.getMaxAlliancesForRealm(realmAId, w);
    const maxAlliesB = RealmDiplomacyEngine.getMaxAlliancesForRealm(realmBId, w);
    const isPlayerInvolved = Boolean(w.playerRealmId && (realmAId === w.playerRealmId || realmBId === w.playerRealmId));
    if (!isPlayerInvolved || !bypassNegotiation) {
      if ((ra.alliedRealmIds?.length || 0) >= maxAlliesA || (rb.alliedRealmIds?.length || 0) >= maxAlliesB) {
        return {
          success: false,
          summary: `Diplomatic capacity reached (${ra.name} or ${rb.name} already maintains maximum standing alliances).`,
        };
      }
    }

    if (!bypassNegotiation) {
      const consent = evaluateBilateralConsent(realmAId, realmBId, 'alliance', w, allianceType);
      const evalRes = evaluateAllianceNegotiation(realmAId, realmBId, w, allianceType);
      if (!consent.accepted || !evalRes.accepted) {
        return {
          success: false,
          summary: `${rb.name} declined ${allianceType} (Mutual Consent ${consent.score >= 0 ? '+' : ''}${consent.score}): ${consent.reasons[0] || evalRes.reasons[0] || 'Requires stronger bilateral trust & House Prestige.'}`,
        };
      }
    }

    ra.enemyRealmIds = (ra.enemyRealmIds || []).filter((id) => id !== realmBId);
    rb.enemyRealmIds = (rb.enemyRealmIds || []).filter((id) => id !== realmAId);
    if (!ra.alliedRealmIds!.includes(realmBId)) ra.alliedRealmIds!.push(realmBId);
    if (!rb.alliedRealmIds!.includes(realmAId)) rb.alliedRealmIds!.push(realmAId);
    if (!ra.allianceTypesByRealm) ra.allianceTypesByRealm = {};
    if (!rb.allianceTypesByRealm) rb.allianceTypesByRealm = {};
    ra.allianceTypesByRealm[realmBId] = allianceType;
    rb.allianceTypesByRealm[realmAId] = allianceType;
    if (allianceType === 'Mercantile League') {
      if (!ra.tradePactRealmIds) ra.tradePactRealmIds = [];
      if (!rb.tradePactRealmIds) rb.tradePactRealmIds = [];
      if (!ra.tradePactRealmIds.includes(realmBId)) ra.tradePactRealmIds.push(realmBId);
      if (!rb.tradePactRealmIds.includes(realmAId)) rb.tradePactRealmIds.push(realmAId);
    }
    RealmDiplomacyEngine.adjustRealmRelation(realmAId, realmBId, 38, w);

    const ka = w.characters.find((c) => c.id === ra.rulerId);
    const kb = w.characters.find((c) => c.id === rb.rulerId);
    if (ka && kb) {
      if (!ka.opinions) ka.opinions = {};
      if (!kb.opinions) kb.opinions = {};
      ka.opinions[kb.id] = Math.min(100, (ka.opinions[kb.id] ?? 0) + 25);
      kb.opinions[ka.id] = Math.min(100, (kb.opinions[ka.id] ?? 0) + 25);
    }

    const pactDetail =
      allianceType === 'Defensive Pact'
        ? 'a solemn Defensive Pact pledging mutual aid against foreign aggression'
        : allianceType === 'Mercantile League'
        ? 'a Mercantile League charter uniting ports, merchant tariffs, and coastal defense'
        : allianceType === 'Dynastic Marriage Pact'
        ? 'a Dynastic Marriage Pact binding both houses in blood and mutual security'
        : 'a Full Military Alliance pledging offensive banners, mutual defense, and free trade';

    if (!w.history) w.history = [];
    w.history.push({
      id: generateUniqueId('hist_ally'),
      year: w.currentYear,
      title: `${allianceType}: ${ra.name} & ${rb.name}`,
      category: 'Diplomacy',
      description: `${ra.name} and ${rb.name} sealed ${pactDetail}.`,
      primaryActorId: ka?.id,
      secondaryActorId: kb?.id,
      realmId: ra.id,
    });
    return { success: true, summary: `${allianceType} sealed between ${ra.name} and ${rb.name}!` };
  }

  static breakAlliance(
    realmAId: string,
    realmBId: string,
    w: WorldState,
    refusedWarCall = false
  ): { success: boolean; summary: string } {
    RealmDiplomacyEngine.ensureRealmDiplomacy(w);
    const ra = w.realms?.find((r) => r.id === realmAId);
    const rb = w.realms?.find((r) => r.id === realmBId);
    if (!ra || !rb) return { success: false, summary: 'Realm not found.' };
    const priorType = ra.allianceTypesByRealm?.[realmBId] || rb.allianceTypesByRealm?.[realmAId] || 'Alliance';
    ra.alliedRealmIds = (ra.alliedRealmIds || []).filter((id) => id !== realmBId);
    rb.alliedRealmIds = (rb.alliedRealmIds || []).filter((id) => id !== realmAId);
    if (ra.allianceTypesByRealm) delete ra.allianceTypesByRealm[realmBId];
    if (rb.allianceTypesByRealm) delete rb.allianceTypesByRealm[realmAId];

    // Oathbreaker Penalty: severe prestige, piety, tyranny, bilateral & international reputation fallout
    const curYear = w.currentYear || 1042;
    const raEff = getRealmEffectiveMasteries(ra, w);
    const tyrannyMult = raEff.has('imperial_lawgiver') ? 0.75 : 1.0;
    ra.oathbreakerUntilYear = Math.max(ra.oathbreakerUntilYear || 0, curYear + 10);
    ra.tyranny = Math.min(100, (ra.tyranny || 0) + Math.round((refusedWarCall ? 15 : 12) * tyrannyMult));
    RealmDiplomacyEngine.adjustRealmRelation(realmAId, realmBId, refusedWarCall ? -55 : -45, w);
    RealmDiplomacyEngine.setRealmTruce(realmAId, realmBId, 3, w);

    // Every third-party court views the oathbreaker with distrust
    for (const third of w.realms || []) {
      if (third.id !== realmAId && third.id !== realmBId) {
        RealmDiplomacyEngine.adjustRealmRelation(realmAId, third.id, -15, w);
      }
    }

    const ka = w.characters.find((c) => c.id === ra.rulerId);
    const kb = w.characters.find((c) => c.id === rb.rulerId);
    if (ka) {
      ka.oathbreakerUntilYear = Math.max(ka.oathbreakerUntilYear || 0, curYear + 10);
      ka.prestige = Math.max(-200, (ka.prestige ?? 100) - (refusedWarCall ? 140 : 115));
      ka.piety = Math.max(0, (ka.piety || 50) - 50);
      ka.stress = Math.min(300, (ka.stress || 0) + 25);
      // Vassals lose faith in an oathbreaking liege
      for (const ch of w.characters || []) {
        if (ch.isAlive !== false && ch.realmId === ra.id && ch.id !== ka.id) {
          if (!ch.opinions) ch.opinions = {};
          ch.opinions[ka.id] = Math.max(-100, (ch.opinions[ka.id] ?? 0) - 18);
          ch.loyalty = Math.max(5, (ch.loyalty ?? 55) - 10);
        }
      }
    }
    if (ka && kb) {
      if (!ka.opinions) ka.opinions = {};
      if (!kb.opinions) kb.opinions = {};
      ka.opinions[kb.id] = Math.max(-100, (ka.opinions[kb.id] ?? 0) - 35);
      kb.opinions[ka.id] = Math.max(-100, (kb.opinions[ka.id] ?? 0) - 55);
      if (!kb.grudges) kb.grudges = [];
      kb.grudges.push({
        reason: refusedWarCall
          ? `${ra.name} betrayed our ${priorType} by refusing our call to arms`
          : `${ra.name} tore up our sworn ${priorType}`,
        value: -45,
        months: 120,
      });
    }

    if (!w.history) w.history = [];
    w.history.push({
      id: generateUniqueId('hist_oathbreak'),
      year: curYear,
      title: `Oathbreaker: ${ra.name} Breaks ${priorType} with ${rb.name}`,
      category: 'Diplomacy',
      description: refusedWarCall
        ? `${ra.name} dishonored its sworn ${priorType} and abandoned ${rb.name} in its hour of need, earning the Oathbreaker stain across neighboring courts (-95+ Prestige, -15 global relations).`
        : `${ra.name} unilaterally dissolved its ${priorType} with ${rb.name}, staining ${ka?.name || 'its sovereign'} as an Oathbreaker (-95 Prestige, +12 Tyranny, -15 global relations).`,
      primaryActorId: ka?.id,
      secondaryActorId: kb?.id,
      realmId: ra.id,
    });
    return {
      success: true,
      summary: `${priorType} broken! ${ra.name} brands itself Oathbreaker (-95 Prestige, -50 Piety, +12 Tyranny, -15 all foreign relations).`,
    };
  }

  static declareRivalry(realmAId: string, realmBId: string, w: WorldState): { success: boolean; summary: string } {
    if (realmAId === realmBId) return { success: false, summary: 'Cannot rival oneself.' };
    RealmDiplomacyEngine.ensureRealmDiplomacy(w);
    const ra = w.realms?.find((r) => r.id === realmAId);
    const rb = w.realms?.find((r) => r.id === realmBId);
    if (!ra || !rb) return { success: false, summary: 'Realm not found.' };

    ra.alliedRealmIds = (ra.alliedRealmIds || []).filter((id) => id !== realmBId);
    rb.alliedRealmIds = (rb.alliedRealmIds || []).filter((id) => id !== realmAId);
    if (!ra.enemyRealmIds!.includes(realmBId)) ra.enemyRealmIds!.push(realmBId);
    if (!rb.enemyRealmIds!.includes(realmAId)) rb.enemyRealmIds!.push(realmAId);
    RealmDiplomacyEngine.adjustRealmRelation(realmAId, realmBId, -50, w);

    const ka = w.characters.find((c) => c.id === ra.rulerId);
    const kb = w.characters.find((c) => c.id === rb.rulerId);
    if (ka && kb) {
      if (!ka.opinions) ka.opinions = {};
      if (!kb.opinions) kb.opinions = {};
      ka.opinions[kb.id] = Math.max(-100, (ka.opinions[kb.id] ?? 0) - 40);
      kb.opinions[ka.id] = Math.max(-100, (kb.opinions[ka.id] ?? 0) - 45);
    }

    if (!w.history) w.history = [];
    w.history.push({
      id: generateUniqueId('hist_enemy'),
      year: w.currentYear,
      title: `State Enmity Proclaimed: ${ra.name} vs ${rb.name}`,
      category: 'Diplomacy',
      description: `${ra.name} proclaimed ${rb.name} a mortal Enemy of the Realm. Royal trade embargoes and dynastic bans take immediate effect.`,
      primaryActorId: ka?.id,
      secondaryActorId: kb?.id,
      realmId: ra.id,
    });
    return { success: true, summary: `${rb.name} proclaimed an Enemy State! Trade embargo & marriage ban active.` };
  }

  static endRivalry(
    realmAId: string,
    realmBId: string,
    w: WorldState,
    bypassConsent = false
  ): { success: boolean; summary: string } {
    RealmDiplomacyEngine.ensureRealmDiplomacy(w);
    const ra = w.realms?.find((r) => r.id === realmAId);
    const rb = w.realms?.find((r) => r.id === realmBId);
    if (!ra || !rb) return { success: false, summary: 'Realm not found.' };
    if (!bypassConsent) {
      const consent = evaluateBilateralConsent(realmAId, realmBId, 'end_rivalry', w);
      if (!consent.accepted) {
        return {
          success: false,
          summary: `${rb.name} refused to normalize relations (Consent ${consent.score >= 0 ? '+' : ''}${consent.score}): ${consent.reasons[0] || 'Dispatch envoys to thaw hostility before reconciling.'}`,
        };
      }
    }
    ra.enemyRealmIds = (ra.enemyRealmIds || []).filter((id) => id !== realmBId);
    rb.enemyRealmIds = (rb.enemyRealmIds || []).filter((id) => id !== realmAId);
    RealmDiplomacyEngine.adjustRealmRelation(realmAId, realmBId, 25, w);
    if (!w.history) w.history = [];
    w.history.push({
      id: generateUniqueId('hist_detente'),
      year: w.currentYear,
      title: `Détente Accord: ${ra.name} & ${rb.name}`,
      category: 'Diplomacy',
      description: `${ra.name} and ${rb.name} mutually ended their proclaimed state enmity and restored normal diplomatic standing.`,
      realmId: ra.id,
    });
    return { success: true, summary: `Mutual normalization ratified between ${ra.name} and ${rb.name}; enmity lifted.` };
  }

  static sendDiplomaticEnvoy(realmAId: string, realmBId: string, w: WorldState): { success: boolean; summary: string } {
    if (realmAId === realmBId) return { success: false, summary: 'Cannot dispatch envoy to your own court.' };
    RealmDiplomacyEngine.ensureRealmDiplomacy(w);
    const ra = w.realms?.find((r) => r.id === realmAId);
    const rb = w.realms?.find((r) => r.id === realmBId);
    if (!ra || !rb) return { success: false, summary: 'Realm not found.' };
    const atWar = (w.activeWars || []).some(
      (war) =>
        (war.attackerRealmId === realmAId && war.defenderRealmId === realmBId) ||
        (war.attackerRealmId === realmBId && war.defenderRealmId === realmAId)
    );
    if (atWar) {
      return { success: false, summary: `Envoys cannot pass while ${ra.name} and ${rb.name} are at open war.` };
    }
    const ka = w.characters.find((c) => c.id === ra.rulerId);
    const kb = w.characters.find((c) => c.id === rb.rulerId);
    if (!ka) return { success: false, summary: 'No sovereign ruler to dispatch envoy.' };
    const crownCash = ra.treasury ?? 0;
    const useCrown = crownCash >= 40;
    if (!useCrown && (ka.treasury ?? 0) < 40) {
      return { success: false, summary: 'Requires 40g in Crown Fisc or Privy Purse to dispatch an embassy.' };
    }

    if (useCrown) {
      ra.treasury = Math.round((crownCash - 40) * 10) / 10;
      recordRealmBudgetExtra(ra, w, 'diplomacyAndPatronage', 40);
    } else {
      ka.treasury = Math.max(0, (ka.treasury ?? 0) - 40);
    }
    const houseA = ka.houseName ? computeHouseProfile(ka.houseName, w) : null;
    const dipGain = Math.max(12, Math.min(30, Math.round(14 + (ka.baseDiplomacy || 10) * 0.5 + (houseA?.negotiatingPower ?? 0) * 0.35)));
    RealmDiplomacyEngine.adjustRealmRelation(realmAId, realmBId, dipGain, w);

    if (kb) {
      if (!kb.opinions) kb.opinions = {};
      if (!ka.opinions) ka.opinions = {};
      kb.opinions[ka.id] = Math.min(100, (kb.opinions[ka.id] ?? 0) + 15);
      ka.opinions[kb.id] = Math.min(100, (ka.opinions[kb.id] ?? 0) + 10);
    }

    return {
      success: true,
      summary: `Royal Embassy received in ${rb.name}: Bilateral relations improved by +${dipGain} (-40g).`,
    };
  }

  static sendForeignSubsidy(
    fromRealmId: string,
    toRealmId: string,
    amount: number,
    w: WorldState
  ): { success: boolean; summary: string } {
    if (fromRealmId === toRealmId) return { success: false, summary: 'Cannot subsidize your own realm.' };
    RealmDiplomacyEngine.ensureRealmDiplomacy(w);
    const ra = w.realms?.find((r) => r.id === fromRealmId);
    const rb = w.realms?.find((r) => r.id === toRealmId);
    if (!ra || !rb) return { success: false, summary: 'Realm not found.' };
    if (RealmDiplomacyEngine.areRealmsEnemies(fromRealmId, toRealmId, w)) {
      return { success: false, summary: `Cannot send war subsidies to proclaimed enemy ${rb.name}.` };
    }
    const subsidy = Math.max(25, Math.round(amount));
    const crownGold = ra.treasury ?? 0;
    if (crownGold < subsidy) {
      return { success: false, summary: `Insufficient Crown Fisc: sending ${subsidy}g subsidy requires ${subsidy}g (Available: ${Math.round(crownGold)}g).` };
    }

    ra.treasury = Math.round((crownGold - subsidy) * 10) / 10;
    rb.treasury = Math.round(((rb.treasury ?? 0) + subsidy) * 10) / 10;
    recordRealmBudgetExtra(ra, w, 'diplomacyAndPatronage', subsidy);
    recordRealmBudgetExtra(rb, w, 'scutageAndAidsIncome', subsidy);

    const relGain = Math.min(28, Math.max(10, Math.round(subsidy / 8)));
    RealmDiplomacyEngine.adjustRealmRelation(fromRealmId, toRealmId, relGain, w);

    const ka = w.characters.find((c) => c.id === ra.rulerId);
    const kb = w.characters.find((c) => c.id === rb.rulerId);
    if (ka && kb) {
      kb.opinions = kb.opinions || {};
      kb.opinions[ka.id] = Math.min(100, (kb.opinions[ka.id] ?? 0) + Math.round(relGain * 0.8));
      ka.prestige = (ka.prestige || 100) + Math.min(25, Math.round(subsidy / 10));
    }

    if (!w.history) w.history = [];
    w.history.push({
      id: generateUniqueId('hist_subsidy'),
      year: w.currentYear,
      title: `Foreign Subsidy: ${ra.name} → ${rb.name}`,
      category: 'Diplomacy',
      description: `${ra.name} dispatched ${subsidy}g from the Crown Fisc to bolster ${rb.name}'s treasury (+${relGain} relations).`,
      primaryActorId: ka?.id,
      secondaryActorId: kb?.id,
      realmId: ra.id,
    });

    return {
      success: true,
      summary: `Sent ${subsidy}g Crown subsidy to ${rb.name} (+${relGain} relations).`,
    };
  }

  static signTradePact(
    realmAId: string,
    realmBId: string,
    w: WorldState,
    bypassConsent = false
  ): { success: boolean; summary: string } {
    if (realmAId === realmBId) return { success: false, summary: 'Cannot sign a trade pact with yourself.' };
    RealmDiplomacyEngine.ensureRealmDiplomacy(w);
    const ra = w.realms?.find((r) => r.id === realmAId);
    const rb = w.realms?.find((r) => r.id === realmBId);
    if (!ra || !rb) return { success: false, summary: 'Realm not found.' };
    if (RealmDiplomacyEngine.areRealmsEnemies(realmAId, realmBId, w)) {
      return { success: false, summary: `Trade Pact refused: ${ra.name} and ${rb.name} are proclaimed Enemies.` };
    }
    if ((ra.tradePactRealmIds || []).includes(realmBId)) {
      return { success: false, summary: `A Commercial Trade Pact is already active with ${rb.name}.` };
    }

    if (!bypassConsent) {
      const consent = evaluateBilateralConsent(realmAId, realmBId, 'trade_pact', w);
      if (!consent.accepted) {
        return {
          success: false,
          summary: `${rb.name} declined the Trade Pact (Consent ${consent.score >= 0 ? '+' : ''}${consent.score}): ${consent.reasons[0] || 'Insufficient bilateral goodwill or active embargo.'}`,
        };
      }
    }

    const ka = w.characters.find((c) => c.id === ra.rulerId);
    const kb = w.characters.find((c) => c.id === rb.rulerId);
    ra.tradePactRealmIds = Array.from(new Set([...(ra.tradePactRealmIds || []), realmBId]));
    rb.tradePactRealmIds = Array.from(new Set([...(rb.tradePactRealmIds || []), realmAId]));
    RealmDiplomacyEngine.adjustRealmRelation(realmAId, realmBId, 18, w);
    if (ka) ka.treasury = (ka.treasury ?? 0) + 15;
    if (kb) kb.treasury = (kb.treasury ?? 0) + 15;

    if (!w.history) w.history = [];
    w.history.push({
      id: generateUniqueId('hist_trade_pact'),
      year: w.currentYear,
      title: `Commercial Charter: ${ra.name} & ${rb.name}`,
      category: 'Diplomacy',
      description: `${ra.name} and ${rb.name} signed a reciprocal Trade & Tariff Charter, enriching merchant guilds across both realms (+18 relations).`,
      primaryActorId: ka?.id,
      secondaryActorId: kb?.id,
      realmId: ra.id,
    });

    return {
      success: true,
      summary: `Commercial Trade Pact ratified by both ${ra.name} and ${rb.name}! (+18 relations, +15g customs windfall).`,
    };
  }

  static signNonAggressionPact(
    realmAId: string,
    realmBId: string,
    w: WorldState,
    bypassConsent = false
  ): { success: boolean; summary: string } {
    if (realmAId === realmBId) return { success: false, summary: 'Invalid target realm.' };
    RealmDiplomacyEngine.ensureRealmDiplomacy(w);
    const ra = w.realms?.find((r) => r.id === realmAId);
    const rb = w.realms?.find((r) => r.id === realmBId);
    if (!ra || !rb) return { success: false, summary: 'Realm not found.' };
    if (RealmDiplomacyEngine.isUnderTruce(realmAId, realmBId, w)) {
      return { success: false, summary: `A truce or non-aggression pact is already active with ${rb.name}.` };
    }
    if (!bypassConsent) {
      const consent = evaluateBilateralConsent(realmAId, realmBId, 'non_aggression', w);
      if (!consent.accepted) {
        return {
          success: false,
          summary: `${rb.name} declined the Non-Aggression Pact (Consent ${consent.score >= 0 ? '+' : ''}${consent.score}): ${consent.reasons[0] || 'Hostility is too deep.'}`,
        };
      }
    }
    const ka = w.characters.find((c) => c.id === ra.rulerId);
    const kb = w.characters.find((c) => c.id === rb.rulerId);

    RealmDiplomacyEngine.setRealmTruce(realmAId, realmBId, 10, w);
    RealmDiplomacyEngine.adjustRealmRelation(realmAId, realmBId, 14, w);
    if (!w.history) w.history = [];
    w.history.push({
      id: generateUniqueId('hist_nap'),
      year: w.currentYear,
      title: `Non-Aggression Pact: ${ra.name} & ${rb.name}`,
      category: 'Diplomacy',
      description: `${ra.name} and ${rb.name} swore a 10-year Pact of Mutual Non-Aggression securing their shared marches.`,
      primaryActorId: ka?.id,
      secondaryActorId: kb?.id,
      realmId: ra.id,
    });

    return {
      success: true,
      summary: `10-year Non-Aggression Pact ratified with ${rb.name} (+14 relations).`,
    };
  }

  static imposeTradeEmbargo(realmAId: string, realmBId: string, w: WorldState): { success: boolean; summary: string } {
    if (realmAId === realmBId) return { success: false, summary: 'Cannot embargo your own realm.' };
    RealmDiplomacyEngine.ensureRealmDiplomacy(w);
    const ra = w.realms?.find((r) => r.id === realmAId);
    const rb = w.realms?.find((r) => r.id === realmBId);
    if (!ra || !rb) return { success: false, summary: 'Realm not found.' };
    if (!ra.embargoedRealmIds) ra.embargoedRealmIds = [];
    if (ra.embargoedRealmIds.includes(realmBId)) {
      return { success: false, summary: `A Trade Embargo is already enforced against ${rb.name}.` };
    }
    ra.embargoedRealmIds.push(realmBId);
    ra.tradePactRealmIds = (ra.tradePactRealmIds || []).filter((id) => id !== realmBId);
    rb.tradePactRealmIds = (rb.tradePactRealmIds || []).filter((id) => id !== realmAId);
    RealmDiplomacyEngine.adjustRealmRelation(realmAId, realmBId, -28, w);

    const ka = w.characters.find((c) => c.id === ra.rulerId);
    const kb = w.characters.find((c) => c.id === rb.rulerId);
    if (!w.history) w.history = [];
    w.history.push({
      id: generateUniqueId('hist_embargo'),
      year: w.currentYear,
      title: `Trade Embargo: ${ra.name} Closes Ports to ${rb.name}`,
      category: 'Diplomacy',
      description: `${ra.name} imposed a royal trade embargo against ${rb.name}, severing commercial pacts and halting cross-border merchant caravans.`,
      primaryActorId: ka?.id,
      secondaryActorId: kb?.id,
      realmId: ra.id,
    });
    return {
      success: true,
      summary: `Trade Embargo imposed on ${rb.name}! Merchant caravans halted & trade pacts voided (-28 relations).`,
    };
  }

  static liftTradeEmbargo(
    realmAId: string,
    realmBId: string,
    w: WorldState,
    bypassConsent = false
  ): { success: boolean; summary: string } {
    RealmDiplomacyEngine.ensureRealmDiplomacy(w);
    const ra = w.realms?.find((r) => r.id === realmAId);
    const rb = w.realms?.find((r) => r.id === realmBId);
    if (!ra || !rb) return { success: false, summary: 'Realm not found.' };
    if (!bypassConsent) {
      const consent = evaluateBilateralConsent(realmAId, realmBId, 'lift_embargo', w);
      if (!consent.accepted) {
        return {
          success: false,
          summary: `${rb.name} rejected the commercial thaw (Consent ${consent.score >= 0 ? '+' : ''}${consent.score}): ${consent.reasons[0] || 'Normalize state enmity first.'}`,
        };
      }
    }
    ra.embargoedRealmIds = (ra.embargoedRealmIds || []).filter((id) => id !== realmBId);
    rb.embargoedRealmIds = (rb.embargoedRealmIds || []).filter((id) => id !== realmAId);
    RealmDiplomacyEngine.adjustRealmRelation(realmAId, realmBId, 14, w);
    return {
      success: true,
      summary: `Mutual Trade Embargo between ${ra.name} and ${rb.name} lifted (+14 relations). Cross-border commerce may resume.`,
    };
  }

  static sendDiplomaticInsult(realmAId: string, realmBId: string, w: WorldState): { success: boolean; summary: string } {
    if (realmAId === realmBId) return { success: false, summary: 'Invalid target realm.' };
    RealmDiplomacyEngine.ensureRealmDiplomacy(w);
    const ra = w.realms?.find((r) => r.id === realmAId);
    const rb = w.realms?.find((r) => r.id === realmBId);
    if (!ra || !rb) return { success: false, summary: 'Realm not found.' };
    const ka = w.characters.find((c) => c.id === ra.rulerId);
    const kb = w.characters.find((c) => c.id === rb.rulerId);
    RealmDiplomacyEngine.adjustRealmRelation(realmAId, realmBId, -32, w);
    if (ka) {
      ka.dread = Math.min(100, (ka.dread || 0) + 8);
      ka.prestige = (ka.prestige || 0) + 35;
    }
    if (kb && ka) {
      if (!kb.opinions) kb.opinions = {};
      kb.opinions[ka.id] = Math.max(-100, (kb.opinions[ka.id] ?? 0) - 35);
    }
    if (!w.history) w.history = [];
    w.history.push({
      id: generateUniqueId('hist_insult'),
      year: w.currentYear,
      title: `Diplomatic Scorn: ${ra.name} Denounces ${rb.name}`,
      category: 'Diplomacy',
      description: `${ra.name} dispatched a scathing heraldic denunciation to the court of ${rb.name}, provoking severe tension (-32 relations).`,
      primaryActorId: ka?.id,
      secondaryActorId: kb?.id,
      realmId: ra.id,
    });
    return {
      success: true,
      summary: `Scathing denunciation sent to ${rb.name}! (+8 Dread, +35 Prestige, -32 relations).`,
    };
  }

  static demandTribute(realmAId: string, realmBId: string, w: WorldState): { success: boolean; summary: string } {
    if (realmAId === realmBId) return { success: false, summary: 'Invalid target realm.' };
    RealmDiplomacyEngine.ensureRealmDiplomacy(w);
    const ra = w.realms?.find((r) => r.id === realmAId);
    const rb = w.realms?.find((r) => r.id === realmBId);
    if (!ra || !rb) return { success: false, summary: 'Realm not found.' };
    const ka = w.characters.find((c) => c.id === ra.rulerId);
    const kb = w.characters.find((c) => c.id === rb.rulerId);
    if (!ka || !kb) return { success: false, summary: 'Both realms require active rulers.' };

    const houseA = computeHouseProfile(ka.houseName, w);
    const houseB = computeHouseProfile(kb.houseName, w);
    const powerGap = (houseA.influenceScore - houseB.influenceScore) + ((ra.countyIds?.length || 1) - (rb.countyIds?.length || 1)) * 6;
    if (powerGap >= 14 && (kb.treasury ?? 0) >= 40) {
      const tribute = Math.min(65, Math.round(kb.treasury ?? 40));
      kb.treasury = Math.max(0, (kb.treasury ?? 0) - tribute);
      ka.treasury = (ka.treasury ?? 0) + tribute;
      ka.prestige = (ka.prestige || 100) + 25;
      RealmDiplomacyEngine.adjustRealmRelation(realmAId, realmBId, -15, w);
      return {
        success: true,
        summary: `${rb.name} yielded to House ${ka.houseName}'s dominance and paid ${tribute}g in border tribute!`,
      };
    }

    RealmDiplomacyEngine.adjustRealmRelation(realmAId, realmBId, -25, w);
    if (!kb.opinions) kb.opinions = {};
    kb.opinions[ka.id] = Math.max(-100, (kb.opinions[ka.id] ?? 0) - 20);
    return {
      success: false,
      summary: `${rb.name} defiantly rejected the tribute demand! (-25 relations).`,
    };
  }

  static respondToProposal(
    proposalId: string,
    accept: boolean,
    w: WorldState
  ): { success: boolean; summary: string } {
    const proposals = w.pendingDiplomaticProposals || [];
    const idx = proposals.findIndex((p) => p.id === proposalId);
    if (idx === -1) return { success: false, summary: 'Diplomatic proposal not found or already answered.' };
    const proposal = proposals[idx];
    w.pendingDiplomaticProposals = proposals.filter((p) => p.id !== proposalId);

    const ra = w.realms?.find((r) => r.id === proposal.fromRealmId);
    const rb = w.realms?.find((r) => r.id === proposal.toRealmId);
    if (!ra || !rb) return { success: false, summary: 'Signatory realm no longer exists.' };

    if (!accept) {
      RealmDiplomacyEngine.adjustRealmRelation(proposal.fromRealmId, proposal.toRealmId, -6, w);
      return {
        success: true,
        summary: `Envoy from ${ra.name} dismissed; ${proposal.kind.replace('_', ' ')} proposal declined (-6 relations).`,
      };
    }

    switch (proposal.kind) {
      case 'alliance':
        return RealmDiplomacyEngine.forgeAlliance(proposal.fromRealmId, proposal.toRealmId, w, true);
      case 'trade_pact':
        return RealmDiplomacyEngine.signTradePact(proposal.fromRealmId, proposal.toRealmId, w, true);
      case 'non_aggression':
        return RealmDiplomacyEngine.signNonAggressionPact(proposal.fromRealmId, proposal.toRealmId, w, true);
      case 'end_rivalry':
        return RealmDiplomacyEngine.endRivalry(proposal.fromRealmId, proposal.toRealmId, w, true);
      case 'lift_embargo':
        return RealmDiplomacyEngine.liftTradeEmbargo(proposal.fromRealmId, proposal.toRealmId, w, true);
      default:
        return { success: false, summary: 'Unsupported diplomatic proposal kind.' };
    }
  }

  static queueProposalForPlayer(
    fromRealmId: string,
    toRealmId: string,
    kind: DiplomaticProposalKind,
    w: WorldState
  ): void {
    if (!w.pendingDiplomaticProposals) w.pendingDiplomaticProposals = [];
    if (w.pendingDiplomaticProposals.length >= 4) return;
    if (w.pendingDiplomaticProposals.some((p) => p.fromRealmId === fromRealmId && p.toRealmId === toRealmId && p.kind === kind)) {
      return;
    }
    const ra = w.realms?.find((r) => r.id === fromRealmId);
    const consent = evaluateBilateralConsent(fromRealmId, toRealmId, kind, w);
    const kindLabel: Record<DiplomaticProposalKind, string> = {
      alliance: 'Mutual Defensive Alliance',
      trade_pact: 'Commercial Trade Charter',
      non_aggression: '10-Year Non-Aggression Pact',
      end_rivalry: 'Mutual Normalization & Détente',
      lift_embargo: 'Mutual Embargo Repeal',
      peace: 'Negotiated Peace Settlement',
    };
    const prop: DiplomaticProposal = {
      id: generateUniqueId('prop'),
      fromRealmId,
      toRealmId,
      kind,
      year: w.currentYear,
      summary: `${ra?.name || 'Foreign Court'} proposes a ${kindLabel[kind]}.`,
      consentScore: consent.score,
      reasons: consent.reasons,
    };
    w.pendingDiplomaticProposals.push(prop);
  }

  static stepAI(w: WorldState): void {
    RealmDiplomacyEngine.ensureRealmDiplomacy(w);
    const realms = w.realms || [];
    if (realms.length < 2 || worldRand(w, 'diplomacy_ai', 'pair', 'gate') > 0.12) return;

    const ra = realms[Math.floor(worldRand(w, 'diplomacy_ai', 'pair', 'ra') * realms.length)];
    const others = realms.filter((r) => r.id !== ra.id);
    if (others.length === 0) return;
    const rb = others[Math.floor(worldRand(w, 'diplomacy_ai', ra.id, 'rb') * others.length)];
    // Never autonomously initiate treaties *as* the player realm; if targeting the player realm, queue a proposal for player consent
    if (w.playerRealmId && ra.id === w.playerRealmId) {
      return;
    }
    const targetIsPlayer = Boolean(w.playerRealmId && rb.id === w.playerRealmId);
    const rel = RealmDiplomacyEngine.getRealmRelation(ra.id, rb.id, w);

    const ka = w.characters.find((c) => c.id === ra.rulerId && c.isAlive !== false);
    const kb = w.characters.find((c) => c.id === rb.rulerId && c.isAlive !== false);
    const tA = ka ? collectAllCharacterTraits(ka) : [];
    const tB = kb ? collectAllCharacterTraits(kb) : [];
    const courtA = computeAIStrategyWeight(tA, 'COURT_PROXIMITY');
    const courtB = computeAIStrategyWeight(tB, 'COURT_PROXIMITY');
    const dispA = computeDispositionModifiers(tA);
    const dispB = computeDispositionModifiers(tB);

    const friendlyTraitsA = tA.filter((t) => ['Gregarious', 'Forgiving', 'Compassionate', 'Just', 'Honest', 'Diplomat', 'Grey Eminence'].includes(t)).length;
    const friendlyTraitsB = tB.filter((t) => ['Gregarious', 'Forgiving', 'Compassionate', 'Just', 'Honest', 'Diplomat', 'Grey Eminence'].includes(t)).length;
    const hostileTraitsA = tA.filter((t) => ['Wrathful', 'Paranoid', 'Vengeful', 'Deceitful', 'Arrogant', 'Aggressive Attacker', 'Aggressive'].includes(t)).length;
    const hostileTraitsB = tB.filter((t) => ['Wrathful', 'Paranoid', 'Vengeful', 'Deceitful', 'Arrogant', 'Aggressive Attacker', 'Aggressive'].includes(t)).length;

    const sameReligion = ra.religionId === rb.religionId || ra.religion === rb.religion;
    const relObjA = (w.religions || []).find((r) => r.id === ra.religionId || r.name === ra.religion);
    const relObjB = (w.religions || []).find((r) => r.id === rb.religionId || r.name === rb.religion);
    const compRelA = ReligionEngine.getCompiledReligion(w, ra.religionId || ra.religion);
    const compRelB = ReligionEngine.getCompiledReligion(w, rb.religionId || rb.religion);
    const isSyncretic =
      (compRelA?.syncretismLevel || 0) >= 1 ||
      (compRelB?.syncretismLevel || 0) >= 1 ||
      Boolean(relObjA?.doctrine.toLowerCase().includes('syncretic')) ||
      Boolean(relObjB?.doctrine.toLowerCase().includes('syncretic'));
    const highZealFaith =
      (relObjA?.zealousness || 50) >= 72 || (relObjB?.zealousness || 50) >= 72;
    const zealousClash = !sameReligion && !isSyncretic && (tA.includes('Zealous') || tB.includes('Zealous') || highZealFaith);
    const sameSociety = Boolean(ra.societyType && rb.societyType && ra.societyType === rb.societyType);
    const sameGovCat = getGovernmentProfile(ra.government).category === getGovernmentProfile(rb.government).category;
    const rivalRelicFriction = (w.sacredRelics || []).some(
      (sr) =>
        (sr.originReligionId === ra.religionId && sr.holderRealmId === rb.id && rb.religionId !== ra.religionId) ||
        (sr.originReligionId === rb.religionId && sr.holderRealmId === ra.id && ra.religionId !== rb.religionId)
    )
      ? -16
      : 0;

    const faithOpOffset = !sameReligion
      ? Math.round(((compRelA?.opinionVsOtherFaith ?? -8) + (compRelB?.opinionVsOtherFaith ?? -8)) * 0.25)
      : 8;

    const traitAffinityBonus =
      (friendlyTraitsA + friendlyTraitsB) * 6 -
      (hostileTraitsA + hostileTraitsB) * 7 +
      (sameReligion ? 8 : zealousClash ? -22 : isSyncretic ? 2 : faithOpOffset) +
      rivalRelicFriction +
      (sameSociety ? 4 : 0) +
      (sameGovCat ? 3 : 0);
    const effectiveRel = rel + traitAffinityBonus;

    const hasSharedEnemy = (ra.enemyRealmIds || []).some((eid) => (rb.enemyRealmIds || []).includes(eid));
    const atWar = (w.activeWars || []).some(
      (war) =>
        (war.attackerRealmId === ra.id && war.defenderRealmId === rb.id) ||
        (war.attackerRealmId === rb.id && war.defenderRealmId === ra.id)
    );
    if (atWar) return;

    if (!RealmDiplomacyEngine.areRealmsAllied(ra.id, rb.id, w) && !RealmDiplomacyEngine.areRealmsEnemies(ra.id, rb.id, w)) {
      const allyLikelihood = Math.min(
        0.75,
        Math.max(
          0.02,
          0.22 * ((courtA + courtB) * 0.5) * (1 + (friendlyTraitsA + friendlyTraitsB) * 0.25) -
            (hostileTraitsA + hostileTraitsB) * 0.08 -
            (zealousClash ? 0.20 : 0)
        )
      );
      const rivalryLikelihood = Math.min(
        0.65,
        Math.max(
          0.02,
          0.16 * ((dispA.par_mult + dispB.par_mult) * 0.5) * (1 + (hostileTraitsA + hostileTraitsB) * 0.35 + (zealousClash ? 0.5 : 0)) -
            (friendlyTraitsA + friendlyTraitsB) * 0.05
        )
      );

      const maxAlliesA = RealmDiplomacyEngine.getMaxAlliancesForRealm(ra.id, w);
      const maxAlliesB = RealmDiplomacyEngine.getMaxAlliancesForRealm(rb.id, w);
      const allianceScore = effectiveRel + (hasSharedEnemy ? 10 : 0);

      if (
        allianceScore >= 24 &&
        !zealousClash &&
        (ra.alliedRealmIds?.length || 0) < maxAlliesA &&
        (rb.alliedRealmIds?.length || 0) < maxAlliesB &&
        worldRand(w, 'diplomacy_ai', `${ra.id}:${rb.id}`, 'ally') < allyLikelihood
      ) {
        if (targetIsPlayer) {
          RealmDiplomacyEngine.queueProposalForPlayer(ra.id, rb.id, 'alliance', w);
        } else {
          const hasPortsBoth =
            (w.burgs || []).some((b) => b.stateId === ra.id && b.type.includes('Port')) &&
            (w.burgs || []).some((b) => b.stateId === rb.id && b.type.includes('Port'));
          const areKin = Boolean(ka?.spouseId && ka.spouseId === kb?.id);
          const aiAllianceType: AllianceType = areKin
            ? 'Dynastic Marriage Pact'
            : hasPortsBoth && (ra.government === 'Republic' || rb.government === 'Republic' || worldRand(w, 'diplomacy_ai', `${ra.id}:${rb.id}`, 'league') < 0.45)
            ? 'Mercantile League'
            : effectiveRel >= 42
            ? 'Full Military Alliance'
            : 'Defensive Pact';
          RealmDiplomacyEngine.forgeAlliance(ra.id, rb.id, w, false, aiAllianceType);
        }
      } else if (
        !(ra.tradePactRealmIds || []).includes(rb.id) &&
        effectiveRel >= 10 &&
        worldRand(w, 'diplomacy_ai', `${ra.id}:${rb.id}`, 'trade') < 0.24
      ) {
        if (targetIsPlayer) {
          RealmDiplomacyEngine.queueProposalForPlayer(ra.id, rb.id, 'trade_pact', w);
        } else {
          RealmDiplomacyEngine.signTradePact(ra.id, rb.id, w);
        }
      } else if (
        !targetIsPlayer &&
        (effectiveRel <= -28 || (zealousClash && effectiveRel <= -10)) &&
        !RealmDiplomacyEngine.isUnderTruce(ra.id, rb.id, w) &&
        (ra.enemyRealmIds?.length || 0) < 2 &&
        worldRand(w, 'diplomacy_ai', `${ra.id}:${rb.id}`, 'rivalry') < rivalryLikelihood
      ) {
        RealmDiplomacyEngine.declareRivalry(ra.id, rb.id, w);
      }
    } else if (targetIsPlayer && RealmDiplomacyEngine.areRealmsEnemies(ra.id, rb.id, w) && rel >= -15 && worldRand(w, 'diplomacy_ai', `${ra.id}:${rb.id}`, 'end_rivalry') < 0.15) {
      RealmDiplomacyEngine.queueProposalForPlayer(ra.id, rb.id, 'end_rivalry', w);
    }
  }
}

// ============================================
// 5C. ARMY COMMAND & BATTLE STRATEGY ENGINE
// ============================================

export class ArmyCommandEngine {
  static getEligibleCommanders(realmId: string, w: WorldState): Character[] {
    const tierRank: Record<string, number> = {
      Emperor: 6,
      King: 5,
      Duke: 4,
      Count: 3,
      Baron: 2,
      Mayor: 1,
      Commoner: 0,
    };
    const realm = w.realms?.find((r) => r.id === realmId);
    const realmRel = realm ? ReligionEngine.getCompiledReligion(w, realm.religionId || realm.religion) : undefined;
    const realmCult = realm ? CultureEngine.getCompiledCulture(w, realm.cultureId || realm.culture) : undefined;
    const equalGender =
      realmRel?.femaleCommandersAllowed === false
        ? (realm?.realmLaws?.gender || w.realmLaws?.gender) === 'Cognatic'
        : hasEqualMartialGenderLaw(realm, w) || Boolean(realmCult?.folkwayIds?.includes('matrilineal_hearth'));
    const allQualified = (w.characters || [])
      .filter(
        (c) =>
          c.isAlive !== false &&
          !c.isImprisoned &&
          !c.isMonk &&
          (c.age ?? 25) >= 16 &&
          !isCharacterPregnant(c) &&
          !getHealthCombatEffects(c).commandLocked &&
          c.realmId === realmId &&
          (c.titleTier !== 'Commoner' || ['Marshal', 'Court Champion', 'Captain of the Guard', 'Hedge Knight'].includes(c.role))
      )
      .sort((a, b) => {
        const ra = (a.role === 'Marshal' ? 1 : 0) + (tierRank[a.titleTier || 'Commoner'] || 0);
        const rb = (b.role === 'Marshal' ? 1 : 0) + (tierRank[b.titleTier || 'Commoner'] || 0);
        if (rb !== ra) return rb - ra;
        return (b.baseMartial || 10) - (a.baseMartial || 10);
      });
    if (equalGender) return allQualified;
    const traditionalQualified = allQualified.filter((c) => c.gender !== 'female');
    return traditionalQualified.length > 0 ? traditionalQualified : allQualified;
  }

  static pickDefaultCommander(leader: Character, realmId: string, w: WorldState): Character {
    const realm = w.realms?.find((r) => r.id === realmId);
    const realmRel = realm ? ReligionEngine.getCompiledReligion(w, realm.religionId || realm.religion) : undefined;
    const realmCult = realm ? CultureEngine.getCompiledCulture(w, realm.cultureId || realm.culture) : undefined;
    const equalGender =
      realmRel?.femaleCommandersAllowed === false
        ? (realm?.realmLaws?.gender || w.realmLaws?.gender) === 'Cognatic'
        : hasEqualMartialGenderLaw(realm, w) || Boolean(realmCult?.folkwayIds?.includes('matrilineal_hearth'));
    const eligible = ArmyCommandEngine.getEligibleCommanders(realmId, w);
    const leaderLocked = isCharacterPregnant(leader) || getHealthCombatEffects(leader).commandLocked;
    const leaderPermitted = !leaderLocked && (equalGender || leader.gender !== 'female');
    const marshal = eligible.find((c) => c.role === 'Marshal');
    if (marshal && (!leaderPermitted || (marshal.baseMartial || 10) >= (leader.baseMartial || 10))) return marshal;
    if (!leaderPermitted && eligible.length > 0) return eligible[0];
    const bestNoble = eligible.find(
      (c) => (c.titleTier === 'Duke' || c.titleTier === 'Count') && (c.baseMartial || 10) >= 12
    );
    return bestNoble || (leaderPermitted ? leader : eligible[0] || leader);
  }

  static assignArmyCommander(
    armyId: string,
    commanderId: string,
    w: WorldState
  ): { success: boolean; summary: string } {
    const army = (w.armies || []).find((a) => a.id === armyId);
    const commander = (w.characters || []).find((c) => c.id === commanderId && c.isAlive !== false);
    if (!army || !commander) return { success: false, summary: 'Army or living noble commander not found.' };
    if (isCharacterPregnant(commander)) {
      return { success: false, summary: `${commander.name} is pregnant and may not take field command.` };
    }
    if (getHealthCombatEffects(commander).commandLocked) {
      return { success: false, summary: `${commander.name} is unfit for active field command.` };
    }

    const prevCmd = army.commanderId ? w.characters.find((c) => c.id === army.commanderId) : undefined;
    const realm = w.realms?.find((r) => r.id === (commander.realmId || army.realmId));
    const realmRel = realm ? ReligionEngine.getCompiledReligion(w, realm.religionId || realm.religion) : undefined;
    const realmCult = realm ? CultureEngine.getCompiledCulture(w, realm.cultureId || realm.culture) : undefined;
    const equalGender =
      realmRel?.femaleCommandersAllowed === false
        ? (realm?.realmLaws?.gender || w.realmLaws?.gender) === 'Cognatic'
        : hasEqualMartialGenderLaw(realm, w) || Boolean(realmCult?.folkwayIds?.includes('matrilineal_hearth'));
    if (commander.gender === 'female' && !equalGender) {
      return { success: false, summary: `Realm culture and faith reserve military command to male nobles.` };
    }

    const monarch = realm ? w.characters.find((c) => c.id === realm.rulerId) : undefined;

    if (prevCmd && prevCmd.id !== commander.id && monarch && prevCmd.id !== monarch.id) {
      if (!prevCmd.opinions) prevCmd.opinions = {};
      prevCmd.opinions[monarch.id] = Math.max(-100, (prevCmd.opinions[monarch.id] ?? 0) - 8);
    }

    const titleBadge = getCharacterRankTitle(commander, w);

    army.commanderId = commander.id;
    army.commanderName = `${titleBadge} ${commander.name}`;

    if (monarch && commander.id !== monarch.id) {
      if (!commander.opinions) commander.opinions = {};
      commander.opinions[monarch.id] = Math.min(100, (commander.opinions[monarch.id] ?? 0) + 10);
      commander.prestige = (commander.prestige || 100) + 15;
    }
    return { success: true, summary: `Assigned ${army.commanderName} (Martial ${commander.baseMartial}) to command field host.` };
  }

  static setArmyTactic(armyId: string, tactic: BattleTactic, w: WorldState): { success: boolean; summary: string } {
    const army = (w.armies || []).find((a) => a.id === armyId);
    if (!army) return { success: false, summary: 'Army not found.' };
    army.tactic = tactic;
    return { success: true, summary: `Battle doctrine set to ${tactic}.` };
  }

  static orderArmyMarch(
    armyId: string,
    targetX: number,
    targetY: string | number,
    holdingOrBurgId: string | undefined,
    w: WorldState
  ): { success: boolean; summary: string } {
    const destY = typeof targetY === 'number' ? targetY : Number(targetY);
    const army = (w.armies || []).find((a) => a.id === armyId);
    if (!army) return { success: false, summary: 'Field host not found.' };

    const curPos = getArmyPositionAtProgress(army);
    const armyCmd = w.characters?.find((c) => c.id === army.commanderId);
    const march = computeArmyMarchPath(curPos.x, curPos.y, targetX, destY, w, armyCmd);

    army.startX = curPos.x;
    army.startY = curPos.y;
    army.targetX = targetX;
    army.targetY = destY;
    army.waypoints = march.waypoints;
    army.totalMarchCost = march.totalMarchCost;
    army.speed = march.speed;
    army.progress = 0;
    army.isReturning = false;
    army.isPlayerControlled = true;
    army.orderType = 'manual_march';

    if (holdingOrBurgId) {
      const resolvedHolding =
        w.holdings?.find(
          (h) => h.id === holdingOrBurgId || h.id === `holding_${holdingOrBurgId}`
        ) ||
        w.holdings?.find((h) => h.provinceId === holdingOrBurgId);
      if (resolvedHolding) {
        army.targetHoldingId = resolvedHolding.id;
      }
    }

    // Lift any active siege tied solely to this marching army and clear siege starvation
    if (w.activeSieges) {
      w.activeSieges = w.activeSieges.filter((s) => {
        if (s.besiegerArmyId !== army.id) return true;
        const b = w.burgs?.find((bg) => bg.id === s.holdingId || `holding_${bg.id}` === s.holdingId);
        if (b) {
          b.foodSecurity = 'SECURE';
          b.isStarving = false;
        }
        return false;
      });
    }

    const destBurg = w.burgs?.find(
      (b) => b.id === holdingOrBurgId || `holding_${b.id}` === army.targetHoldingId
    );
    return {
      success: true,
      summary: `${army.commanderName || 'Host'} ordered to march on ${destBurg?.name || 'selected coordinates'}.`,
    };
  }
}

// ============================================
// 6. CLAIMS, MARCHING ARMIES & WARFARE
// ============================================

function distPointToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 0.001) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

function traceArmySupplyCorridor(army: Army, w: WorldState): boolean {
  if (army.isEmbarked || army.isReturning) return true;
  if (!army.realmId) return false;
  const pos = getArmyPositionAtProgress(army);
  const friendlyBurgs = (w.burgs || []).filter((b) => {
    if (b.stateId !== army.realmId) return false;
    const h = (w.holdings || []).find((x) => x.id === `holding_${b.id}` || x.id === b.id);
    return !h?.occupiedByRealmId || h.occupiedByRealmId === army.realmId;
  });
  if (friendlyBurgs.length === 0) return false;

  const activeWar = army.warId ? (w.activeWars || []).find((wr) => wr.id === army.warId) : undefined;
  const enemyRealms = new Set<string>();
  if (activeWar) {
    const onAtk =
      army.realmId === activeWar.attackerRealmId ||
      (activeWar.attackerAlliedRealmIds || []).includes(army.realmId);
    if (onAtk) {
      enemyRealms.add(activeWar.defenderRealmId);
      for (const r of activeWar.defenderAlliedRealmIds || []) enemyRealms.add(r);
    } else {
      enemyRealms.add(activeWar.attackerRealmId);
      for (const r of activeWar.attackerAlliedRealmIds || []) enemyRealms.add(r);
    }
  } else if (army.defenderId) {
    const dChar = w.characters?.find((c) => c.id === army.defenderId);
    if (dChar?.realmId && dChar.realmId !== army.realmId) enemyRealms.add(dChar.realmId);
  }

  // Sort friendly burgs by distance from army
  const sortedFriendly = friendlyBurgs
    .map((b) => ({ b, dist: Math.hypot(b.x - pos.x, b.y - pos.y) }))
    .sort((a, b) => a.dist - b.dist);

  const nearest = sortedFriendly[0];
  if (!nearest) return false;

  const curTotalMonths = (w.currentYear || 1042) * 12 + (w.month || 1);
  // Check if an unblocked trade route reaches from a friendly burg to a burg near the army
  const openRouteBurgs = new Set<string>();
  if (nearest.dist > 90 && w.tradeNetwork?.routes) {
    const nearAnyBurg = (w.burgs || []).find((b) => Math.hypot(b.x - pos.x, b.y - pos.y) <= 80);
    if (nearAnyBurg) {
      for (const rt of w.tradeNetwork.routes) {
        if (rt.blockedUntilMonth && rt.blockedUntilMonth >= curTotalMonths) continue;
        if (rt.fromBurgId === nearAnyBurg.id || rt.toBurgId === nearAnyBurg.id) {
          openRouteBurgs.add(rt.fromBurgId === nearAnyBurg.id ? rt.toBurgId : rt.fromBurgId);
        }
      }
    }
  }

  const anchorBurg =
    nearest.dist <= 90
      ? nearest.b
      : friendlyBurgs.find((b) => openRouteBurgs.has(b.id)) || (nearest.dist <= 185 ? nearest.b : undefined);
  if (!anchorBurg) return false;

  // Check if larger enemy host or unoccupied Tier 2+ enemy fortress sits on the supply corridor
  for (const other of w.armies || []) {
    if (!other || other.id === army.id || other.isReturning || other.isEmbarked) continue;
    if (!other.realmId || !enemyRealms.has(other.realmId)) continue;
    if (other.strength < army.strength * 0.5) continue;
    const oPos = getArmyPositionAtProgress(other);
    if (distPointToSegment(oPos.x, oPos.y, pos.x, pos.y, anchorBurg.x, anchorBurg.y) <= 48) {
      return false;
    }
  }

  for (const h of w.holdings || []) {
    if (h.occupiedByRealmId === army.realmId) continue;
    const hOwner = w.characters?.find((c) => c.id === h.ownerId);
    const hRealm = h.occupiedByRealmId || hOwner?.realmId;
    if (!hRealm || !enemyRealms.has(hRealm)) continue;
    const hb = (w.burgs || []).find((b) => b.id === h.id || `holding_${b.id}` === h.id);
    const fort = isBlockingFortifiedSettlement(h, hb);
    if (!fort.blocks || fort.tier < 2) continue;
    if (!hb) continue;
    if (distPointToSegment(hb.x, hb.y, pos.x, pos.y, anchorBurg.x, anchorBurg.y) <= 44) {
      return false;
    }
  }

  return true;
}

export function stepPopularRevoltsMonthly(w: WorldState, monthsDelta: number = 1): void {
  if (!w.burgs || w.burgs.length === 0 || !w.realms || w.realms.length === 0) return;
  if (!w.activeWars) w.activeWars = [];
  const stepM = Math.max(1, monthsDelta);

  for (const b of w.burgs) {
    if ((b.riotCooldownMonths || 0) > 0) {
      b.riotCooldownMonths = Math.max(0, (b.riotCooldownMonths || 0) - stepM);
    }
  }
  if (w.activeWars.length >= 8 || isInitialPeaceGraceActive(w)) return;

  const activeRevoltRealmIds = new Set(
    w.activeWars
      .filter((wr) => wr.warType === 'popular_revolt' || wr.warType === 'republic_charter')
      .map((wr) => wr.defenderRealmId)
  );

  for (const b of w.burgs) {
    if (w.activeWars.length >= 8) break;
    const pet = b.grievancePetitionPending;
    if (
      !pet ||
      pet.monthsWaiting < 6 ||
      (b.unrest || 0) < 85 ||
      (b.riotCooldownMonths || 0) > 0 ||
      (b.rebellionCooldownUntilYear || 0) > (w.currentYear || 1042)
    ) {
      continue;
    }
    const realm = w.realms.find((r) => r.id === b.stateId);
    if (!realm || activeRevoltRealmIds.has(realm.id)) continue;
    const ruler = w.characters.find((c) => c.id === realm.rulerId && c.isAlive !== false);
    if (!ruler) continue;

    const realmBurgs = w.burgs.filter((rb) => rb.stateId === realm.id);
    const isRichNonCapUrban =
      !b.isCapital &&
      realm.capitalBurgId !== b.id &&
      realmBurgs.length >= 2 &&
      (b.population || 0) >= 8500 &&
      (b.type === 'Trade Port' ||
        b.type === 'Market Town' ||
        b.type === 'Royal Metropolis' ||
        (b.treasury || 0) >= 180);

    const rebelStrengthEstimate = Math.round(
      (b.population || 3000) *
        (isRichNonCapUrban ? 0.08 : 0.065) *
        ((b.unrest || 75) >= 85 ? 1.15 : 1.0)
    );
    const hasFortifications = (b.buildings || []).some((bld) =>
      /wall|keep|citadel|fort|bastion|castle/i.test(bld)
    );
    const localGarrisonEstimate = Math.max(
      90,
      (b.garrisonCount || Math.round((b.population || 2000) * 0.032)) + (hasFortifications ? 65 : 0)
    );
    if (
      rebelStrengthEstimate < Math.max(150, Math.round(localGarrisonEstimate * 0.85))
    ) {
      // Insufficient able-bodied levy to contest the garrison: disperse as a local street riot instead of declaring a 0-battle formal war
      b.grievancePetitionPending = undefined;
      b.unrest = Math.max(12, (b.unrest || 75) - 28);
      b.riotCooldownMonths = 48;
      b.rebellionCooldownUntilYear = Math.max(
        b.rebellionCooldownUntilYear || 0,
        (w.currentYear || 1042) + 12
      );
      if (!w.history) w.history = [];
      w.history.push({
        id: generateUniqueId('hist_riot_disp'),
        year: w.currentYear,
        title: `Civic Riot Dispersed in ${b.name}`,
        category: 'Diplomacy',
        description: `Discontented commons in ${b.name} demonstrated after petition delays, but the town garrison swiftly secured the gates and dispersed the crowd without open war.`,
        primaryActorId: ruler.id,
        realmId: realm.id,
        rootCauseTag: 'popular_grievance',
        meta: { burgId: b.id },
      });
      continue;
    }

    const warType: ActiveWar['warType'] = isRichNonCapUrban ? 'republic_charter' : 'popular_revolt';
    const rebelFactionName = isRichNonCapUrban ? `${b.name} Civic League` : `${b.name} Commons Levy`;
    const cultureName = b.culture || realm.culture || 'Valorian';
    const gender: 'male' | 'female' = worldRand(w, 'rebel_leader', b.id, 'gender') < 0.7 ? 'male' : 'female';
    const firstName = generateCultureAwareFirstName(cultureName, gender, `${w.settings?.seed || 'world'}_rev_${b.id}_${w.currentYear}`);
    const rebelHouse = generateCultureAwareHouseName(cultureName, `${w.settings?.seed || 'world'}_revh_${b.id}_${w.currentYear}`);
    const leaderId = generateUniqueId('char_rebel');
    const leaderTraits = isRichNonCapUrban ? ['Ambitious', 'Steward', 'Brave'] : ['Brave', 'Stubborn', 'Wrathful'];
    const leaderStrength = Math.max(150, Math.min(1800, rebelStrengthEstimate));

    const rebelLeader: Character = {
      id: leaderId,
      name: `${firstName} ${rebelHouse}`,
      age: 32 + Math.floor(worldRand(w, 'rebel_leader', b.id, 'age') * 14),
      birthYear: (w.currentYear || 1042) - 36,
      gender,
      isAlive: true,
      role: 'Rebel Leader',
      title: isRichNonCapUrban ? 'Syndic Tribune' : 'Commons Captain',
      titleTier: 'Baron',
      houseName: rebelHouse,
      houseMotto: generateHouseMotto(rebelHouse, 'Ambitious'),
      realmId: realm.id,
      homeBurgId: b.id,
      countyId: b.countyId,
      provinceId: b.countyId,
      treasury: isRichNonCapUrban ? Math.min(120, Math.round((b.treasury || 0) * 0.25)) : 45,
      menAtArms: Math.round(leaderStrength * 0.4),
      prestige: 90,
      piety: 25,
      dread: 10,
      loyalty: 0,
      aiArchetype: isRichNonCapUrban ? 'Benevolent Builder' : 'Honorable Paragon',
      stress: 10,
      stressLevel: 0,
      ambition: isRichNonCapUrban ? 'Secure Civic Independence' : 'Win Commons Liberty Charter',
      ambitionScore: 78,
      tragicFlaw: 'Reckless Defiance',
      darkSecret: '',
      sacredOath: isRichNonCapUrban ? 'Guard Municipal Liberty' : 'Secure Commons Charter',
      knownSecrets: [],
      hooksHeld: [],
      hooksOnMe: [],
      baseDiplomacy: 10,
      baseMartial: 13,
      baseStewardship: isRichNonCapUrban ? 14 : 9,
      baseIntrigue: 10,
      baseLearning: 9,
      baseProwess: 12,
      personalityTraits: leaderTraits,
      congenitalTraits: [],
      physicalHealthTraits: [],
      commanderTraits: [],
      lifestyleTraits: [],
      v17Traits: leaderTraits,
      opinions: { [ruler.id]: -90 },
      isNobleHouse: false,
      coatOfArms: undefined,
    };
    w.characters.push(rebelLeader);

    const holding = (w.holdings || []).find((h) => h.id === `holding_${b.id}` || h.id === b.id);
    const targetBurg = holding ? b : realmBurgs.find((rb) => rb.id === realm.capitalBurgId) || b;
    const capBurg = realmBurgs.find((rb) => rb.id === realm.capitalBurgId) || realmBurgs[0] || b;
    const reliefOriginBurg =
      capBurg.id !== b.id
        ? capBurg
        : realmBurgs.find((rb) => rb.id !== b.id) || capBurg;
    const targetHoldingId = holding?.id || `holding_${targetBurg.id}`;

    const warId = generateUniqueId('war_rev');
    const histId = generateUniqueId('hist_revolt');
    const cbTitle = isRichNonCapUrban
      ? `Charter Secession of ${b.name}`
      : `Commons Uprising of ${b.name}`;

    b.grievancePetitionPending = undefined;
    b.riotCooldownMonths = 24;
    b.rebellionCooldownUntilYear = Math.max(b.rebellionCooldownUntilYear || 0, (w.currentYear || 1042) + 4);
    activeRevoltRealmIds.add(realm.id);

    if (!w.history) w.history = [];
    w.history.push({
      id: histId,
      year: w.currentYear,
      title: `${cbTitle} Erupts`,
      category: 'War & Conquest',
      description: isRichNonCapUrban
        ? `When the Crown refused ${b.name}'s long-pending charter petition, merchant guilds under ${rebelLeader.name} barred the gates and proclaimed a sovereign civic uprising against ${realm.name}.`
        : `After months of ignored petitions in ${b.name}, hungry commons and tradesfolk rallied behind ${rebelLeader.name}, storming local toll-bars against ${realm.name}.`,
      primaryActorId: rebelLeader.id,
      secondaryActorId: ruler.id,
      realmId: realm.id,
      rootCauseTag: isRichNonCapUrban ? 'republic_charter_revolt' : 'popular_revolt',
      meta: { burgId: b.id },
      warRecord: {
        warId,
        warTitle: cbTitle,
        casusBelli: cbTitle,
        attackerRealmId: realm.id,
        attackerRealmName: rebelFactionName,
        defenderRealmId: realm.id,
        defenderRealmName: realm.name,
        attackerLeaderName: rebelLeader.name,
        defenderLeaderName: ruler.name,
        startYear: w.currentYear,
        status: 'Ongoing',
        battlesFought: 0,
        totalCasualties: 0,
        isCivilConflict: true,
        chapters: [
          {
            year: w.currentYear,
            title: `Outbreak of Revolt: ${cbTitle}`,
            summary: `${rebelFactionName} under ${rebelLeader.name} rose against ${ruler.name} of ${realm.name}.`,
          },
        ],
      },
    });

    const civRebDiscipline = isRichNonCapUrban ? 0.58 : 0.34;
    const civRebCohesion = isRichNonCapUrban ? 68 : 52;
    const civLevyCount = Math.round(leaderStrength * (isRichNonCapUrban ? 0.56 : 0.78));
    const civSpearCount = Math.round(leaderStrength * (isRichNonCapUrban ? 0.24 : 0.12));
    const civRangedCount = Math.max(0, leaderStrength - civLevyCount - civSpearCount);
    const civRegMorale = isRichNonCapUrban ? 78 : 68;
    const civRegVet = isRichNonCapUrban ? 32 : 18;
    const civRegOrigin = {
      originRealmId: realm.id,
      originRealmName: rebelFactionName,
      originCulture: realm.culture || 'Local',
    };
    const civLevyName = isRichNonCapUrban ? 'Civic Militia Foot' : 'Peasant Levy';
    const civSpearName = isRichNonCapUrban ? 'Guild Halberdiers' : 'Pitchfork & Billmen';
    const civRangedName = isRichNonCapUrban ? 'Town Crossbowmen' : 'Slings & Hunting Bows';
    const civilianRegiments = [
      {
        id: generateUniqueId('reg_levy'),
        category: 'Levy' as const,
        name: civLevyName,
        placeholderName: civLevyName,
        count: civLevyCount,
        maxCount: civLevyCount,
        morale: civRegMorale,
        veterancy: civRegVet,
        attack: 4,
        defense: 4,
        upkeep: 0.008,
        ...civRegOrigin,
      },
      ...(civSpearCount > 0
        ? [
            {
              id: generateUniqueId('reg_spear'),
              category: 'Spear' as const,
              name: civSpearName,
              placeholderName: civSpearName,
              count: civSpearCount,
              maxCount: civSpearCount,
              morale: civRegMorale,
              veterancy: civRegVet,
              attack: 5,
              defense: 6,
              upkeep: 0.01,
              ...civRegOrigin,
            },
          ]
        : []),
      ...(civRangedCount > 0
        ? [
            {
              id: generateUniqueId('reg_ranged'),
              category: 'Ranged' as const,
              name: civRangedName,
              placeholderName: civRangedName,
              count: civRangedCount,
              maxCount: civRangedCount,
              morale: civRegMorale,
              veterancy: civRegVet,
              attack: 5,
              defense: 3,
              upkeep: 0.01,
              ...civRegOrigin,
            },
          ]
        : []),
    ];

    w.activeWars.push({
      id: warId,
      attackerRealmId: realm.id,
      defenderRealmId: realm.id,
      attackerLeaderId: rebelLeader.id,
      defenderLeaderId: ruler.id,
      casusBelli: cbTitle,
      casusBellis: [
        {
          type: 'Liberty Rebellion',
          claimantId: rebelLeader.id,
          targetHoldingId,
          label: cbTitle,
        },
      ],
      warScore: 0,
      monthsActive: 0,
      targetHoldingIds: [targetHoldingId],
      battlesFought: 0,
      attackerExhaustion: 0,
      defenderExhaustion: 0,
      warType,
      attackerFactionName: rebelFactionName,
      causeEventId: histId,
      ...( { isCivilianRebellion: true, rebellionDiscipline: civRebDiscipline, rebellionCohesion: civRebCohesion } as any ),
    });

    const marchTargetBurg = capBurg.id !== b.id ? capBurg : reliefOriginBurg;
    const revPath = computeArmyMarchPath(b.x, b.y, marchTargetBurg.x, marchTargetBurg.y, w, rebelLeader);
    w.armies = w.armies || [];
    w.armies.push({
      id: generateUniqueId('army_rev'),
      warId,
      realmId: realm.id,
      commanderId: rebelLeader.id,
      commanderName: `${rebelLeader.title || 'Tribune'} ${rebelLeader.name}`,
      attackerId: rebelLeader.id,
      defenderId: ruler.id,
      targetHoldingId: capBurg.id === b.id ? targetHoldingId : `holding_${capBurg.id}`,
      regiments: civilianRegiments as any,
      startX: b.x,
      startY: b.y,
      targetX: marchTargetBurg.x,
      targetY: marchTargetBurg.y,
      waypoints: revPath.waypoints,
      totalMarchCost: revPath.totalMarchCost,
      progress: 0,
      strength: leaderStrength,
      speed: revPath.speed,
      color: '#eab308',
      isDefender: false,
      rationsMonths: 4,
      hasSupplyCorridor: true,
      ...( { isCivilianRebellion: true, rebellionDiscipline: civRebDiscipline, rebellionCohesion: civRebCohesion } as any ),
    });

    // Loyalist Crown relief force marches toward the rebellious burg
    const crownStanding = calculateCharacterFeudalStanding(ruler, w);
    const defStrength = Math.max(120, Math.min(2600, Math.round(crownStanding.menAtArms * 0.6 + crownStanding.demesneLevies * 0.45)));
    const defCmd = ArmyCommandEngine.pickDefaultCommander(ruler, realm.id, w);
    const defPath = computeArmyMarchPath(reliefOriginBurg.x, reliefOriginBurg.y, b.x, b.y, w, defCmd);
    w.armies.push({
      id: generateUniqueId('army_rev_def'),
      warId,
      realmId: realm.id,
      commanderId: defCmd.id,
      commanderName: `${getCharacterRankTitle(defCmd, w)} ${defCmd.name}`,
      attackerId: ruler.id,
      defenderId: rebelLeader.id,
      targetHoldingId,
      regiments: buildArmyRegiments(defCmd, defStrength, w, realm.id),
      startX: reliefOriginBurg.x,
      startY: reliefOriginBurg.y,
      targetX: b.x,
      targetY: b.y,
      waypoints: defPath.waypoints,
      totalMarchCost: defPath.totalMarchCost,
      progress: 0,
      strength: defStrength,
      speed: defPath.speed,
      color: realm.color || '#2563eb',
      isDefender: true,
      rationsMonths: 4,
      hasSupplyCorridor: true,
    });
    break; // Max 1 newly ignited revolt per month
  }
}

export function evaluateOffensiveWarPowerBalance(
  atkRealmId: string,
  defRealmId: string,
  w: WorldState
): { atkPower: number; defPower: number; powerRatio: number } {
  const burgsByOwner = new Map<string, WorldState['burgs'][number][]>();
  const burgStateById = new Map<string, string>();
  for (const b of w.burgs || []) {
    burgStateById.set(b.id, b.stateId);
    if (!b.ownerId) continue;
    let arr = burgsByOwner.get(b.ownerId);
    if (!arr) { arr = []; burgsByOwner.set(b.ownerId, arr); }
    arr.push(b);
  }
  const childrenByLiege = new Map<string, Character[]>();
  const livingByRealm = new Map<string, Character[]>();
  for (const c of w.characters || []) {
    if (c.isAlive === false || c.isImprisoned) continue;
    if (c.liegeId) {
      let la = childrenByLiege.get(c.liegeId);
      if (!la) { la = []; childrenByLiege.set(c.liegeId, la); }
      la.push(c);
    }
    if (c.realmId) {
      let ra = livingByRealm.get(c.realmId);
      if (!ra) { ra = []; livingByRealm.set(c.realmId, ra); }
      ra.push(c);
    }
  }
  const occupiedBurgIds = new Set<string>();
  for (const h of w.holdings || []) {
    if (!h.occupiedByRealmId) continue;
    const rawId = h.id.startsWith('holding_') ? h.id.slice(8) : h.id;
    const bState = burgStateById.get(rawId);
    if (bState !== undefined && h.occupiedByRealmId !== bState) occupiedBurgIds.add(rawId);
  }
  const sharedStandingIdx = {
    burgsByOwner,
    childrenByLiege,
    occupiedBurgIds,
    popByBurgId: new Map(),
    directByCharId: new Map(),
    vassalContribCache: new Map(),
  };

  const estimateRealmForce = (realmId: string): number => {
    const realm = w.realms.find((r) => r.id === realmId);
    if (!realm) return 100;
    const realmChars = livingByRealm.get(realmId) || [];
    const ruler = realmChars.find((c) => c.id === realm.rulerId);
    let force = 0;
    if (ruler) {
      const st = calculateCharacterFeudalStanding(ruler, w, sharedStandingIdx);
      force += st.menAtArms + st.demesneLevies;
    }
    for (const ch of realmChars) {
      if (ch.id === realm.rulerId) continue;
      if (ch.role === 'Vassal Duke' || ch.role === 'Vassal Count' || ch.role === 'Vassal Baron') {
        const vst = calculateCharacterFeudalStanding(ch, w, sharedStandingIdx);
        force += Math.round(vst.demesneLevies * 0.7 + (ch.menAtArms || 0) * 0.6);
      }
    }
    let garrisons = 0;
    for (const b of w.burgs || []) {
      if (b.stateId === realmId) garrisons += b.garrisonCount || 0;
    }
    force += Math.round(garrisons * 0.45);
    const treas = Math.max(0, realm.treasury || 0);
    if (treas >= 140) {
      force += Math.min(1800, Math.round((treas - 100) * 3.0));
    }
    return Math.max(120, force);
  };

  let atkPower = estimateRealmForce(atkRealmId);
  let defPower = estimateRealmForce(defRealmId);

  const atkRealm = w.realms.find((r) => r.id === atkRealmId);
  const defRealm = w.realms.find((r) => r.id === defRealmId);

  for (const allyId of atkRealm?.alliedRealmIds || []) {
    if (allyId === defRealmId) continue;
    const pact = atkRealm?.allianceTypesByRealm?.[allyId];
    if (pact === 'Defensive Pact' || pact === 'Mercantile League') continue;
    if (!ClaimAndWarEngine.isRealmInActiveWar(allyId, w)) {
      atkPower += Math.round(estimateRealmForce(allyId) * 0.55);
    }
  }

  const defGuarantors = new Set<string>([
    ...(defRealm?.alliedRealmIds || []),
    ...(defRealm?.sovereigntyCharter?.guarantorRealmIds || []),
  ]);
  for (const allyId of defGuarantors) {
    if (allyId === atkRealmId) continue;
    if ((atkRealm?.alliedRealmIds || []).includes(allyId)) continue;
    const allyR = w.realms.find((r) => r.id === allyId);
    if (!allyR || (allyR.budget && allyR.budget.bankruptcyUntilYear > w.currentYear)) continue;
    defPower += Math.round(estimateRealmForce(allyId) * 0.72);
  }

  return {
    atkPower,
    defPower,
    powerRatio: atkPower / Math.max(120, defPower),
  };
}

export class ClaimAndWarEngine {
  static findActiveWarBetweenRealms(realmAId: string, realmBId: string, w: WorldState) {
    return (w.activeWars || []).find(
      (war) =>
        (war.attackerRealmId === realmAId && war.defenderRealmId === realmBId) ||
        (war.attackerRealmId === realmBId && war.defenderRealmId === realmAId)
    );
  }

  static isRealmInActiveWar(realmId: string, w: WorldState): boolean {
    return (w.activeWars || []).some(
      (war) =>
        war.attackerRealmId === realmId ||
        war.defenderRealmId === realmId ||
        (war.alliedRealmIds || []).includes(realmId)
    );
  }

  static isRealmDefendingInWar(realmId: string, w: WorldState): boolean {
    return (w.activeWars || []).some((war) => war.defenderRealmId === realmId);
  }

  static isTargetAlreadyOverwhelmedOrAttackerBusy(
    attackerRealmId: string,
    defenderRealmId: string,
    w: WorldState
  ): boolean {
    if (!attackerRealmId || !defenderRealmId || attackerRealmId === defenderRealmId) return true;
    // Allow escalating an already existing bilateral war with another CB, otherwise keep AI focused
    const existing = ClaimAndWarEngine.findActiveWarBetweenRealms(attackerRealmId, defenderRealmId, w);
    if (!existing && ClaimAndWarEngine.isRealmInActiveWar(attackerRealmId, w)) return true;
    // Prevent AI dogpiling a realm that is already defending against another war
    if (!existing && ClaimAndWarEngine.isRealmDefendingInWar(defenderRealmId, w)) return true;
    return false;
  }

  static fabricateClaim(c: Character, targetHolding: Holding, w: WorldState): boolean {
    if (!c.claims) c.claims = [];
    if (c.claims.some((cl) => cl.holdingId === targetHolding.id)) return false;

    const curYear = w.currentYear || 1042;
    if ((targetHolding.contestCooldownUntilYear || 0) > curYear) return false;
    const isAlreadyWarTarget = (w.activeWars || []).some(
      (wr) =>
        wr.targetHoldingIds.includes(targetHolding.id) ||
        (wr.casusBellis || []).some((cb) => cb.targetHoldingId === targetHolding.id)
    );
    if (isAlreadyWarTarget) return false;

    const targetCounty = w.counties?.find((ct) => ct.id === targetHolding.provinceId);
    const realmCounties = (w.counties || []).filter((ct) => ct.realmId === c.realmId);
    const sameDuchy = Boolean(
      targetCounty?.deJureDuchyId &&
        realmCounties.some((ct) => ct.deJureDuchyId === targetCounty.deJureDuchyId)
    );
    const sameAncientKingdom = Boolean(
      targetCounty?.ancientKingdomId &&
        realmCounties.some((ct) => ct.ancientKingdomId === targetCounty.ancientKingdomId)
    );
    const isHeirCrown = Boolean(
      targetCounty?.ancientKingdomId &&
        (w.ancientKingdoms || []).some(
          (ak) => ak.id === targetCounty.ancientKingdomId && ak.heirRealmId === c.realmId
        )
    );
    const isDeJureLink = sameDuchy || sameAncientKingdom || isHeirCrown;

    const targetBurg = (w.burgs || []).find(
      (b) => b.id === targetHolding.id || `holding_${b.id}` === targetHolding.id || targetHolding.id.endsWith(b.id)
    );
    const ownerRealmId =
      targetBurg?.stateId || w.characters?.find((ch) => ch.id === targetHolding.ownerId)?.realmId;
    const ownerRealm = ownerRealmId ? w.realms?.find((r) => r.id === ownerRealmId) : undefined;
    const isForeignCapital = Boolean(
      ownerRealmId &&
        ownerRealmId !== c.realmId &&
        (targetBurg?.isCapital ||
          targetBurg?.type === 'Capital Citadel' ||
          (ownerRealm && targetBurg && ownerRealm.capitalBurgId === targetBurg.id))
    );
    const ownerOtherBurgCount = ownerRealmId
      ? (w.burgs || []).filter((b) => b.stateId === ownerRealmId && b.id !== targetBurg?.id).length
      : 0;

    // Very hard to claim another country's capital: blocked while the target retains 2+ outer settlements,
    // and extraordinarily costly in gold, prestige, tyranny, and diplomatic relations even when isolated
    if (isForeignCapital) {
      if (ownerOtherBurgCount >= 2) {
        return false;
      }
      if ((c.prestige || 0) < 450) {
        return false;
      }
    }

    const existingForeignClaims = (w.characters || []).filter(
      (ch) =>
        ch.isAlive !== false &&
        ch.realmId !== ownerRealmId &&
        ch.claims?.some((cl) => cl.holdingId === targetHolding.id)
    ).length;
    if (existingForeignClaims >= 2 && !isDeJureLink) return false;

    const cost = isForeignCapital
      ? ownerOtherBurgCount >= 1
        ? 850
        : 650
      : isDeJureLink
      ? 200
      : 300;
    if ((c.treasury || 0) < cost) return false;
    c.treasury = (c.treasury || 0) - cost;

    if (isForeignCapital) {
      c.prestige = Math.max(0, (c.prestige || 0) - 150);
      const claimantRealm = w.realms?.find((r) => r.id === c.realmId);
      if (claimantRealm) {
        claimantRealm.tyranny = Math.min(100, (claimantRealm.tyranny || 0) + 12);
      }
      if (ownerRealmId && c.realmId) {
        RealmDiplomacyEngine.adjustRealmRelation(c.realmId, ownerRealmId, -35, w);
      }
    }

    const titleName =
      targetCounty?.deJureDuchyName || targetCounty?.ancientKingdomName || targetCounty?.name || targetHolding.name;
    const claimReason = isDeJureLink
      ? `De jure charter of ${targetCounty?.ancientKingdomName || titleName}${sameDuchy && targetCounty?.deJureDuchyName ? ` (${targetCounty.deJureDuchyName})` : ''}`
      : isForeignCapital
      ? 'Contested sovereign capital charter'
      : 'Frontier cartulary & dynastic marriage precedent';

    const claimRealm = w.realms?.find((r) => r.id === c.realmId);
    const claimRel = ReligionEngine.getCompiledReligion(w, c.religionId || claimRealm?.religionId || claimRealm?.religion);
    const isHolySeatTarget = Boolean(
      claimRel?.allowsHolyReclamation &&
        claimRel.centerBurgId &&
        targetBurg?.id === claimRel.centerBurgId &&
        targetBurg.religionId !== claimRel.id
    );
    c.claims.push({
      holdingId: targetHolding.id,
      claimantId: c.id,
      isPressed: sameDuchy || isHeirCrown || isHolySeatTarget,
      isStrong: sameDuchy || isHeirCrown || isHolySeatTarget,
      isDeJure: isDeJureLink,
      isAncestral: isHolySeatTarget,
      deJureKingdomId: isDeJureLink ? targetCounty?.ancientKingdomId : undefined,
      deJureTitleName: isDeJureLink ? titleName : undefined,
      claimReason: isHolySeatTarget
        ? `Sacred Reclamation of ${targetBurg?.name || targetHolding.name} (${claimRel?.name || 'Faith'})`
        : claimReason,
      grantedYear: w.currentYear,
    });

    if (!w.history) w.history = [];
    w.history.push({
      id: generateUniqueId('hist_fab_claim'),
      year: w.currentYear,
      title: isDeJureLink
        ? `De Jure Claim Asserted: ${targetHolding.name}`
        : `Claim Fabricated: ${targetHolding.name}`,
      category: 'Dynastic Drama',
      description: isDeJureLink
        ? `Invoking the ancient royal charters of ${targetCounty?.ancientKingdomName || titleName}, jurists of ${c.name} established a legitimate de jure claim on ${targetHolding.name}.`
        : `Presenting border cartularies and ancient marriage precedents, ${c.name}'s chancery asserted a formal claim on ${targetHolding.name}.`,
      primaryActorId: c.id,
      realmId: c.realmId,
    });

    return true;
  }

  static declareClaimantWar(
    attacker: Character,
    claim: Claim,
    w: WorldState,
    options?: { allowTruceBreak?: boolean; warType?: ActiveWar['warType']; causeEventId?: string }
  ): { won: boolean; summary: string } {
    if (isInitialPeaceGraceActive(w)) {
      return {
        won: false,
        summary: 'Year 1 Peace Accord: Realms must complete one full year of realm-building before wars may begin.',
      };
    }
    if (claim.revokedByDecree) {
      return { won: false, summary: 'This ancestral claim was revoked by Royal Decree and cannot be pressed.' };
    }
    const holding = w.holdings?.find((h) => h.id === claim.holdingId);
    if (!holding || !holding.ownerId) return { won: false, summary: 'Holding has no ruler.' };
    const defender = w.characters.find((c) => c.id === holding.ownerId);
    if (!defender || defender.id === attacker.id) return { won: false, summary: 'Invalid defender.' };
    if (!(w.burgs || []).some((b) => b.stateId === attacker.realmId)) {
      return { won: false, summary: 'Courts in exile without settled lands cannot launch offensive claim wars.' };
    }
    if (
      attacker.realmId !== defender.realmId &&
      !isTargetWithinLogicalWarReach(attacker.realmId, holding, claim, w)
    ) {
      return {
        won: false,
        summary: 'Casus Belli rejected: Distant foreign county lies beyond continental reach without an authentic ancestral or De Jure claim.',
      };
    }

    if (
      attacker.realmId !== defender.realmId &&
      RealmDiplomacyEngine.areRealmsAllied(attacker.realmId, defender.realmId, w)
    ) {
      return {
        won: false,
        summary: 'Cannot declare war against an Allied state! Dissolve the alliance first (incurring Oathbreaker penalties).',
      };
    }
    const defGuarCheck = w.realms?.find((r) => r.id === defender.realmId);
    const atkGuarCheck = w.realms?.find((r) => r.id === attacker.realmId);
    if (
      attacker.realmId !== defender.realmId &&
      defGuarCheck?.sovereigntyCharter?.guarantorRealmIds?.includes(attacker.realmId)
    ) {
      if (!options?.allowTruceBreak) {
        return {
          won: false,
          summary: `Cannot invade ${defGuarCheck.name}: ${atkGuarCheck?.name || attacker.name} is a sworn Charter Guarantor!`,
        };
      }
      defGuarCheck.sovereigntyCharter.guarantorRealmIds =
        defGuarCheck.sovereigntyCharter.guarantorRealmIds.filter((id) => id !== attacker.realmId);
      if (atkGuarCheck) {
        atkGuarCheck.oathbreakerUntilYear = Math.max(
          atkGuarCheck.oathbreakerUntilYear || 0,
          (w.currentYear || 1042) + 10
        );
        atkGuarCheck.tyranny = Math.min(100, (atkGuarCheck.tyranny || 0) + 16);
      }
      attacker.prestige = Math.max(0, (attacker.prestige || 100) - 120);
      RealmDiplomacyEngine.adjustRealmRelation(attacker.realmId, defender.realmId, -50, w);
      if (!w.history) w.history = [];
      w.history.push({
        id: generateUniqueId('hist_guar_revoked'),
        year: w.currentYear,
        title: `Guarantee Violated: ${atkGuarCheck?.name || attacker.name} Turns on ${defGuarCheck.name}`,
        category: 'Diplomacy',
        description: `${attacker.name} revoked its sworn Sovereignty Charter guarantee and struck ${defGuarCheck.name}.`,
        primaryActorId: attacker.id,
        secondaryActorId: defender.id,
        realmId: attacker.realmId,
      });
    }
    const atkRealmCheck = w.realms?.find((r) => r.id === attacker.realmId);
    const defRealmCheck = w.realms?.find((r) => r.id === defender.realmId);
    if (
      attacker.realmId !== defender.realmId &&
      defRealmCheck?.suzerainRealmId === attacker.realmId &&
      !options?.allowTruceBreak
    ) {
      return {
        won: false,
        summary: `${defRealmCheck.name} already pays tribute as your loyal Tributary State.`,
      };
    }
    if (attacker.realmId !== defender.realmId && atkRealmCheck?.suzerainRealmId === defender.realmId) {
      // Throwing off suzerainty dissolves the tributary bond immediately
      atkRealmCheck.suzerainRealmId = undefined;
      atkRealmCheck.tributaryUntilYear = undefined;
      atkRealmCheck.tributaryRatePct = undefined;
      atkRealmCheck.tributeStartedYear = undefined;
      atkRealmCheck.tributaryBondageScore = undefined;
      atkRealmCheck.tributaryWarScoreAtSubjugation = undefined;
      atkRealmCheck.tributaryTyrannyPressure = undefined;
    }

    const activeBetween =
      attacker.realmId !== defender.realmId
        ? ClaimAndWarEngine.findActiveWarBetweenRealms(attacker.realmId, defender.realmId, w)
        : undefined;
    if (
      attacker.realmId !== defender.realmId &&
      !activeBetween &&
      RealmDiplomacyEngine.isUnderTruce(attacker.realmId, defender.realmId, w)
    ) {
      if (!options?.allowTruceBreak) {
        return {
          won: false,
          summary: 'Cannot declare war while bound by a Peace Truce (unless deliberately Trucebreaking).',
        };
      }
      // Deliberate Trucebreaker Fallout
      const atkR = w.realms.find((r) => r.id === attacker.realmId);
      const defR = w.realms.find((r) => r.id === defender.realmId);
      const curY = w.currentYear || 1042;
      if (atkR) {
        if (atkR.truceUntilYearByRealm) delete atkR.truceUntilYearByRealm[defender.realmId];
        atkR.trucebreakerUntilYear = Math.max(atkR.trucebreakerUntilYear || 0, curY + 10);
        atkR.tyranny = Math.min(100, (atkR.tyranny || 0) + 18);
      }
      if (defR?.truceUntilYearByRealm) delete defR.truceUntilYearByRealm[attacker.realmId];
      attacker.trucebreakerUntilYear = Math.max(attacker.trucebreakerUntilYear || 0, curY + 10);
      attacker.prestige = Math.max(0, (attacker.prestige || 100) - 120);
      attacker.piety = Math.max(0, (attacker.piety || 50) - 75);
      RealmDiplomacyEngine.adjustRealmRelation(attacker.realmId, defender.realmId, -65, w);
      for (const third of w.realms || []) {
        if (third.id !== attacker.realmId && third.id !== defender.realmId) {
          RealmDiplomacyEngine.adjustRealmRelation(attacker.realmId, third.id, -20, w);
        }
      }
      if (!w.history) w.history = [];
      w.history.push({
        id: generateUniqueId('hist_trucebreak'),
        year: curY,
        title: `Trucebreaker: ${atkR?.name || attacker.name} Shatters Peace!`,
        category: 'Diplomacy',
        description: `${attacker.name} violated an active Peace Truce to strike ${defR?.name || defender.name}, suffering severe Trucebreaker infamy (-120 Prestige, -75 Piety, +18 Tyranny, -20 global relations).`,
        primaryActorId: attacker.id,
        secondaryActorId: defender.id,
        realmId: attacker.realmId,
      });
    }

    if (!w.armies) w.armies = [];
    if (!w.activeWars) w.activeWars = [];

    const attackerBurg = w.burgs?.find((b) => b.ownerId === attacker.id || (b.isCapital && b.stateId === attacker.realmId));
    const defBurg = w.burgs?.find((b) => `holding_${b.id}` === holding.id || b.id === holding.id);

    const attackerProv =
      w.provinces?.find((p) => p.id === attacker.provinceId) ||
      w.provinces?.find((p) => p.id === attackerBurg?.countyId) ||
      w.provinces?.find((p) => p.realmId === attacker.realmId) ||
      w.provinces?.[0];
    const defProv =
      w.provinces?.find((p) => p.id === holding.provinceId) ||
      w.provinces?.find((p) => p.id === defBurg?.countyId) ||
      w.provinces?.find((p) => p.realmId === defender.realmId) ||
      w.provinces?.[0];
    if (!attackerProv || !defProv) return { won: false, summary: 'Location unknown.' };

    const startX = attackerBurg?.x ?? attackerProv.capitalX;
    const startY = attackerBurg?.y ?? attackerProv.capitalY;
    const targetX = defBurg?.x ?? defProv.capitalX;
    const targetY = defBurg?.y ?? defProv.capitalY;

    const attackerRealm = w.realms.find((r) => r.id === attacker.realmId);
    const defenderRealm = w.realms.find((r) => r.id === defender.realmId);

    const newCbLabel = `Claim on ${holding.name}`;
    const newCbEntry: CasusBelliEntry = {
      type: 'Claim Conquest',
      label: newCbLabel,
      targetHoldingId: holding.id,
      claimantId: attacker.id,
    };

    // ENFORCE SINGLE CONSOLIDATED WAR PER PAIR OF COUNTRIES
    const existingWar =
      attacker.realmId !== defender.realmId
        ? ClaimAndWarEngine.findActiveWarBetweenRealms(attacker.realmId, defender.realmId, w)
        : w.activeWars.find(
            (war) =>
              (war.attackerLeaderId === attacker.id && war.defenderLeaderId === defender.id) ||
              (war.attackerLeaderId === defender.id && war.defenderLeaderId === attacker.id)
          );

    if (existingWar) {
      if (existingWar.targetHoldingIds.includes(holding.id)) {
        return { won: false, summary: 'This Casus Belli is already contested in the ongoing war.' };
      }

      if (!existingWar.casusBellis || existingWar.casusBellis.length === 0) {
        existingWar.casusBellis = existingWar.targetHoldingIds.map((hid) => ({
          type: 'Claim Conquest',
          label: existingWar.casusBelli,
          targetHoldingId: hid,
          claimantId: existingWar.attackerLeaderId,
        }));
      }
      existingWar.casusBellis.push(newCbEntry);
      existingWar.targetHoldingIds.push(holding.id);
      existingWar.casusBelli =
        existingWar.casusBellis.length > 1
          ? `${existingWar.casusBellis.length} Casus Bellis: ${existingWar.casusBellis
              .slice(0, 2)
              .map((c) => c.label)
              .join(' + ')}${existingWar.casusBellis.length > 2 ? '…' : ''}`
          : newCbLabel;

      const isOriginalAttackerSide = existingWar.attackerRealmId === attacker.realmId;
      const marchPath = computeArmyMarchPath(startX, startY, targetX, targetY, w);
      const atkCmd = ArmyCommandEngine.pickDefaultCommander(attacker, attacker.realmId, w);
      const standing = calculateCharacterFeudalStanding(attacker, w);
      const mil = Math.max(70, Math.round((standing.menAtArms + standing.demesneLevies * 0.55) * 0.75));
      w.armies.push({
        id: generateUniqueId('army_cb'),
        warId: existingWar.id,
        realmId: attacker.realmId,
        commanderId: atkCmd.id,
        commanderName: `${getCharacterRankTitle(atkCmd, w)} ${atkCmd.name}`,
        attackerId: attacker.id,
        defenderId: defender.id,
        targetHoldingId: holding.id,
        regiments: buildArmyRegiments(atkCmd, mil, w, attacker.realmId),
        startX,
        startY,
        targetX,
        targetY,
        waypoints: marchPath.waypoints,
        totalMarchCost: marchPath.totalMarchCost,
        progress: 0,
        strength: mil,
        speed: marchPath.speed,
        color: attackerRealm?.color || '#dc2626',
        claim,
        isDefender: !isOriginalAttackerSide,
        tactic: pickSmartBattleTactic(undefined, defProv.terrain || 'Plains', !isOriginalAttackerSide, atkCmd),
      });

      if (!w.history) w.history = [];
      w.history.push({
        id: generateUniqueId('hist_war_cb'),
        year: w.currentYear,
        title: `War Escalated: ${newCbLabel}`,
        category: 'War & Conquest',
        description: `${attacker.name} pressed an additional Casus Belli (${newCbLabel}) into the single ongoing war between ${attackerRealm?.name || 'Aggressor'} and ${defenderRealm?.name || 'Defender'}.`,
        primaryActorId: attacker.id,
        secondaryActorId: defender.id,
        realmId: attacker.realmId,
      });

      return {
        won: true,
        summary: `Added Casus Belli (${newCbLabel}) to the active war! Both claims will be settled by its outcome.`,
      };
    }

    const warId = generateUniqueId('war');

    const resolvedCbLabel =
      options?.warType === 'holy_league'
        ? `Holy Deposition against ${defender.name}`
        : options?.warType === 'deposition'
        ? `War of Deposition on ${holding.name}`
        : options?.warType === 'liberation'
        ? `War of Liberation for ${holding.name}`
        : newCbLabel;

    // 1. REGISTER THE SINGLE STRATEGIC WAR
    w.activeWars.push({
      id: warId,
      attackerRealmId: attacker.realmId,
      defenderRealmId: defender.realmId,
      attackerLeaderId: attacker.id,
      defenderLeaderId: defender.id,
      casusBelli: resolvedCbLabel,
      casusBellis: [
        {
          ...newCbEntry,
          type: options?.warType === 'holy_league' ? 'Holy War' : newCbEntry.type,
          label: resolvedCbLabel,
        },
      ],
      warScore: 0,
      monthsActive: 0,
      targetHoldingIds: [holding.id],
      battlesFought: 0,
      attackerExhaustion: 0,
      defenderExhaustion: 0,
      attackerWavesSpawned: 0,
      defenderWavesSpawned: 0,
      alliedRealmIds: [],
      attackerAlliedRealmIds: [],
      defenderAlliedRealmIds: [],
      warType: options?.warType || 'claim',
      causeEventId: options?.causeEventId,
    });
    if (attackerRealm) attackerRealm.lastWarDeclaredYear = w.currentYear;

    // 2. SPAWN ATTACKER ARMY (Road & Terrain Weighted Pathfinding + Noble Commander)
    const atkCmd = ArmyCommandEngine.pickDefaultCommander(attacker, attacker.realmId, w);
    const atkPath = computeArmyMarchPath(startX, startY, targetX, targetY, w, atkCmd);

    const attackerStanding = calculateCharacterFeudalStanding(attacker, w);
    const attackerMil = Math.max(
      80,
      Math.round(
        attackerStanding.menAtArms +
          attackerStanding.demesneLevies * 0.75 +
          attackerStanding.vassalLevies * 0.65
      )
    );
    const regiments = buildArmyRegiments(atkCmd, attackerMil, w, attacker.realmId);

    w.armies.push({
      id: generateUniqueId('army_atk'),
      warId,
      realmId: attacker.realmId,
      commanderId: atkCmd.id,
      commanderName: `${getCharacterRankTitle(atkCmd, w)} ${atkCmd.name}`,
      attackerId: attacker.id,
      defenderId: defender.id,
      targetHoldingId: holding.id,
      regiments,
      startX,
      startY,
      targetX,
      targetY,
      waypoints: atkPath.waypoints,
      totalMarchCost: atkPath.totalMarchCost,
      progress: 0,
      strength: attackerMil,
      speed: atkPath.speed,
      color: attackerRealm?.color || '#dc2626',
      claim: claim,
      isDefender: false,
      tactic: pickSmartBattleTactic(undefined, defProv.terrain || 'Plains', false, atkCmd),
    });

    // 3. DEFENDER MUSTERS RELIEF COUNTER-HOST (Feudal Arrière-ban: Crown demesne + loyal vassal hosts)
    const defRealmMonarch = defenderRealm?.rulerId
      ? w.characters.find((c) => c.id === defenderRealm.rulerId && c.isAlive !== false)
      : defender;
    const effectiveDefLeader = defRealmMonarch || defender;

    let defenderMil = 0;
    // Mobilize the defender leader's own forces
    const leaderStanding = calculateCharacterFeudalStanding(effectiveDefLeader, w);
    defenderMil += leaderStanding.menAtArms + Math.round(leaderStanding.demesneLevies * 0.85);

    // If the holding owner is a vassal, add their full demesne forces too
    if (defender.id !== effectiveDefLeader.id) {
      const targetOwnerStanding = calculateCharacterFeudalStanding(defender, w);
      defenderMil += targetOwnerStanding.menAtArms + Math.round(targetOwnerStanding.demesneLevies * 0.85);
    }

    // Mobilize all loyal vassals in the realm (loyalty >= 35, not imprisoned, not rebelling)
    if (defender.realmId) {
      for (const vassal of w.characters || []) {
        if (!vassal.isAlive || vassal.isImprisoned || vassal.realmId !== defender.realmId) continue;
        if (vassal.id === effectiveDefLeader.id || vassal.id === defender.id) continue;
        const isRebel = (w.factions || []).some(
          (f) => f.ultimatumIssued && (f.leaderId === vassal.id || f.members?.includes(vassal.id))
        );
        if (isRebel) continue;

        const isLoyal = (vassal.loyalty ?? 55) >= 35 && (vassal.opinions?.[effectiveDefLeader.id] ?? 15) >= -20;
        if (isLoyal) {
          const vStanding = calculateCharacterFeudalStanding(vassal, w);
          // Vassals contribute their demesne levies and 60% of their Men-at-Arms to defend the realm
          defenderMil += Math.round(vStanding.demesneLevies * 0.75 + (vassal.menAtArms || 0) * 0.60);
        }
      }
    }
    defenderMil = Math.max(80, defenderMil);

    if (defenderMil > 50) {
      const defCmd = ArmyCommandEngine.pickDefaultCommander(defender, defender.realmId, w);
      const defCapitalBurg = w.burgs?.find((b) => b.id === defenderRealm?.capitalBurgId || b.ownerId === defender.id);
      const defStartX = defCapitalBurg?.x ?? targetX;
      const defStartY = defCapitalBurg?.y ?? targetY;
      const defPath = computeArmyMarchPath(defStartX, defStartY, targetX, targetY, w, defCmd);
      const defRegiments = buildArmyRegiments(defCmd, defenderMil, w, defender.realmId);
      w.armies.push({
        id: generateUniqueId('army_def'),
        warId,
        realmId: defender.realmId,
        commanderId: defCmd.id,
        commanderName: `${getCharacterRankTitle(defCmd, w)} ${defCmd.name}`,
        attackerId: defender.id,
        defenderId: attacker.id,
        targetHoldingId: holding.id,
        regiments: defRegiments,
        startX: defStartX,
        startY: defStartY,
        targetX,
        targetY,
        waypoints: defPath.waypoints,
        totalMarchCost: defPath.totalMarchCost,
        progress: Math.hypot(defStartX - targetX, defStartY - targetY) < 25 ? 0.5 : 0.08,
        strength: defenderMil,
        speed: defPath.speed,
        color: defenderRealm?.color || '#2563eb',
        isDefender: true,
        tactic: pickSmartBattleTactic(undefined, defProv.terrain || 'Plains', true, defCmd),
      });
    }

    // 4. CALL STATE ALLIES & MARITAL ALLIES TO ARMS (strictly slotted into Attacker vs Defender camps)
    const warRec = w.activeWars[w.activeWars.length - 1];
    const calledRealmSet = new Set<string>([attacker.realmId, defender.realmId]);
    const attackerSideRealms = new Set<string>([attacker.realmId]);
    const defenderSideRealms = new Set<string>([defender.realmId]);

    const MAX_ALLIES_PER_SIDE = 3;
    const summonAllyRealm = (allyRealmId: string, isDefendingSide: boolean, allyReason: string) => {
      if (calledRealmSet.has(allyRealmId)) return;
      const sideAllyCount = isDefendingSide ? defenderSideRealms.size - 1 : attackerSideRealms.size - 1;
      if (sideAllyCount >= MAX_ALLIES_PER_SIDE) return;

      const opposingSide = isDefendingSide ? attackerSideRealms : defenderSideRealms;
      const ownLeaderRealmId = isDefendingSide ? defender.realmId : attacker.realmId;
      // Never summon an ally who has ties/pacts/truces with any member of the opposing side or is hostile to own leader
      if (opposingSide.has(allyRealmId)) return;
      for (const oppId of opposingSide) {
        if (RealmDiplomacyEngine.areRealmsAllied(allyRealmId, oppId, w)) return;
        if (RealmDiplomacyEngine.isUnderTruce(allyRealmId, oppId, w)) return;
      }
      if (RealmDiplomacyEngine.areRealmsEnemies(allyRealmId, ownLeaderRealmId, w)) return;

      const allyRealm = w.realms.find((r) => r.id === allyRealmId);
      const allyKing = w.characters.find((c) => c.id === allyRealm?.rulerId && c.isAlive !== false);
      if (!allyRealm || !allyKing) return;
      // Do not drag bankrupt, broke, or already committed realms into another war
      const isAllyBankrupt = Boolean(allyRealm.budget && allyRealm.budget.bankruptcyUntilYear > w.currentYear);
      if (isAllyBankrupt || (allyRealm.treasury ?? 0) < 55) return;
      if (ClaimAndWarEngine.isRealmInActiveWar(allyRealmId, w)) return;

      // Alliance Type & Call-to-Arms Obligation Rules
      const callingRealm = w.realms.find((r) => r.id === ownLeaderRealmId);
      const pactType: AllianceType =
        allyRealm.allianceTypesByRealm?.[ownLeaderRealmId] ||
        callingRealm?.allianceTypesByRealm?.[allyRealmId] ||
        'Full Military Alliance';
      const bilatRel = RealmDiplomacyEngine.getRealmRelation(allyRealmId, ownLeaderRealmId, w);

      if (pactType === 'Defensive Pact' && !isDefendingSide) return;
      if (pactType === 'Mercantile League' && (!isDefendingSide || bilatRel < 10)) return;
      if (!isDefendingSide) {
        if (bilatRel < 20) return;
        for (const oppId of opposingSide) {
          if (RealmDiplomacyEngine.getRealmRelation(allyRealmId, oppId, w) >= 12) return;
        }
        const allyTraits = collectAllCharacterTraits(allyKing);
        if (allyTraits.includes('Content') || allyTraits.includes('Craven')) return;
      } else {
        // Defensive Call Refusal Check: if bound by Defensive Pact / Full Alliance, refusing costs Oathbreaker penalties!
        const allyTraits = collectAllCharacterTraits(allyKing);
        const wouldBetrayDefense =
          (pactType === 'Full Military Alliance' || pactType === 'Defensive Pact') &&
          ((allyTraits.includes('Craven') && allyTraits.includes('Deceitful') && bilatRel < 5) || bilatRel < -25);
        if (wouldBetrayDefense && allyReason === 'Allied') {
          RealmDiplomacyEngine.breakAlliance(allyRealmId, ownLeaderRealmId, w, true);
          return;
        }
      }

      const allyStanding = calculateCharacterFeudalStanding(allyKing, w);
      const allyMil = Math.round((allyStanding.menAtArms + allyStanding.demesneLevies * 0.55) * 0.72);
      if (allyMil <= 200) return;

      calledRealmSet.add(allyRealmId);
      if (isDefendingSide) {
        defenderSideRealms.add(allyRealmId);
        if (!warRec.defenderAlliedRealmIds) warRec.defenderAlliedRealmIds = [];
        warRec.defenderAlliedRealmIds.push(allyRealmId);
      } else {
        attackerSideRealms.add(allyRealmId);
        if (!warRec.attackerAlliedRealmIds) warRec.attackerAlliedRealmIds = [];
        warRec.attackerAlliedRealmIds.push(allyRealmId);
      }
      warRec.alliedRealmIds?.push(allyRealmId);

      const allyCmd = ArmyCommandEngine.pickDefaultCommander(allyKing, allyRealm.id, w);
      const allyCapBurg = w.burgs?.find((b) => b.id === allyRealm.capitalBurgId);
      const allyProv = w.provinces?.find((p) => p.id === allyKing.provinceId || p.realmId === allyRealm.id) || attackerProv;
      const ax = allyCapBurg?.x ?? allyProv.capitalX;
      const ay = allyCapBurg?.y ?? allyProv.capitalY;
      const allyPath = computeArmyMarchPath(ax, ay, targetX, targetY, w);

      w.armies!.push({
        id: generateUniqueId('army_ally'),
        warId,
        realmId: allyRealm.id,
        commanderId: allyCmd.id,
        commanderName: `${allyReason} ${allyCmd.name}`,
        attackerId: isDefendingSide ? defender.id : attacker.id,
        defenderId: isDefendingSide ? attacker.id : defender.id,
        targetHoldingId: holding.id,
        regiments: buildArmyRegiments(allyCmd, allyMil, w, allyKing.realmId),
        startX: ax,
        startY: ay,
        targetX,
        targetY,
        waypoints: allyPath.waypoints,
        totalMarchCost: allyPath.totalMarchCost,
        progress: 0,
        strength: allyMil,
        speed: allyPath.speed,
        color: allyRealm.color || '#f59e0b',
        isDefender: isDefendingSide,
        tactic: pickSmartBattleTactic(undefined, defProv.terrain || 'Plains', isDefendingSide, allyCmd),
      });
    };

    for (const allyId of attackerRealm?.alliedRealmIds || []) {
      if (!RealmDiplomacyEngine.areRealmsAllied(allyId, defender.realmId, w)) {
        summonAllyRealm(allyId, false, 'Allied');
      }
    }
    for (const allyId of defenderRealm?.alliedRealmIds || []) {
      if (!RealmDiplomacyEngine.areRealmsAllied(allyId, attacker.realmId, w)) {
        summonAllyRealm(allyId, true, 'Allied');
      }
    }
    if (
      defenderRealm?.suzerainRealmId &&
      defenderRealm.suzerainRealmId !== attacker.realmId &&
      !RealmDiplomacyEngine.areRealmsAllied(defenderRealm.suzerainRealmId, attacker.realmId, w)
    ) {
      summonAllyRealm(defenderRealm.suzerainRealmId, true, 'Suzerain Protector');
    }

    if (attacker.spouseId) {
      const spouse = w.characters.find((c) => c.id === attacker.spouseId && c.isAlive);
      if (
        spouse &&
        spouse.realmId !== attacker.realmId &&
        spouse.realmId !== defender.realmId &&
        !RealmDiplomacyEngine.areRealmsEnemies(spouse.realmId, attacker.realmId, w) &&
        !RealmDiplomacyEngine.areRealmsAllied(spouse.realmId, defender.realmId, w)
      ) {
        const allyRealm = w.realms.find((r) => r.id === spouse.realmId);
        const allyKing = w.characters.find((c) => c.id === allyRealm?.rulerId && c.isAlive);
        const allyOpinion = allyKing ? (allyKing.opinions?.[attacker.id] ?? 15) : -100;
        if (allyRealm && allyKing && allyKing.id !== attacker.id && allyOpinion >= 10) {
          const atkCallRoll = rollDiceCheck({
            statName: 'Alliance Summons (Diplomacy)',
            modifier: statToDiceModifier(attacker.baseDiplomacy) + Math.floor(allyOpinion / 20),
            dc: 13,
          });
          if (atkCallRoll.tier === 'critical_success' || atkCallRoll.tier === 'success') {
            summonAllyRealm(allyRealm.id, false, 'Marital Ally');
          }
        }
      }
    }
    if (defender.spouseId) {
      const defSpouse = w.characters.find((c) => c.id === defender.spouseId && c.isAlive);
      if (
        defSpouse &&
        defSpouse.realmId !== defender.realmId &&
        defSpouse.realmId !== attacker.realmId &&
        !RealmDiplomacyEngine.areRealmsEnemies(defSpouse.realmId, defender.realmId, w) &&
        !RealmDiplomacyEngine.areRealmsAllied(defSpouse.realmId, attacker.realmId, w)
      ) {
        const allyRealm = w.realms.find((r) => r.id === defSpouse.realmId);
        const allyKing = w.characters.find((c) => c.id === allyRealm?.rulerId && c.isAlive);
        const allyOpinion = allyKing ? (allyKing.opinions?.[defender.id] ?? 15) : -100;
        if (allyRealm && allyKing && allyKing.id !== defender.id && allyOpinion >= -10) {
          const defCallRoll = rollDiceCheck({
            statName: 'Defensive Kinship Pact (Diplomacy)',
            modifier: statToDiceModifier(defender.baseDiplomacy) + Math.floor(allyOpinion / 20),
            dc: 11,
            rollMode: allyOpinion >= 25 ? 'advantage' : 'normal',
          });
          if (defCallRoll.tier === 'critical_success' || defCallRoll.tier === 'success' || defCallRoll.tier === 'partial') {
            summonAllyRealm(allyRealm.id, true, 'Marital Ally');
          }
        }
      }
    }

    // 4b. Sovereignty Charter Guarantors & Sanctuary Sanctions
    if (defenderRealm?.sovereigntyCharter && attacker.realmId !== defender.realmId) {
      const charter = defenderRealm.sovereigntyCharter;
      for (const gId of charter.guarantorRealmIds || []) {
        if (
          gId !== attacker.realmId &&
          gId !== defender.realmId &&
          !RealmDiplomacyEngine.areRealmsAllied(gId, attacker.realmId, w) &&
          !RealmDiplomacyEngine.areRealmsEnemies(gId, defender.realmId, w)
        ) {
          summonAllyRealm(gId, true, 'Charter Guarantor');
        }
      }
      if (charter.sacredSanctuary) {
        attacker.piety = Math.max(0, (attacker.piety || 0) - 60);
        for (const coFaithRealm of w.realms) {
          if (coFaithRealm.id !== attacker.realmId && coFaithRealm.religion === defenderRealm.religion) {
            RealmDiplomacyEngine.adjustRealmRelation(attacker.realmId, coFaithRealm.id, -20, w);
          }
        }
      }
      if (charter.tradeProtected) {
        attacker.prestige = Math.max(0, (attacker.prestige || 0) - 45);
      }
    }

    // Immediate diplomatic fallout
    RealmDiplomacyEngine.adjustRealmRelation(attacker.realmId, defender.realmId, -45, w);
    if (!defender.opinions) defender.opinions = {};
    defender.opinions[attacker.id] = Math.max(-100, (defender.opinions[attacker.id] ?? 0) - 45);
    if (!attacker.opinions) attacker.opinions = {};
    attacker.opinions[defender.id] = Math.max(-100, (attacker.opinions[defender.id] ?? 0) - 35);

    if (!w.history) w.history = [];
    const isCivilWar = attacker.realmId === defender.realmId;
    const atkSideLabel = isCivilWar
      ? `Rebel Coalition of House ${sanitizeHouseName(attacker.houseName) || attacker.name}`
      : attackerRealm?.name || attacker.name;
    const defSideLabel = defenderRealm?.name || defender.name;
    const warTitle = `War for ${holding.name}: ${atkSideLabel} vs. ${defSideLabel}`;
    const activeWarObj = w.activeWars.find((wr) => wr.id === warId);
    const allyNames = (activeWarObj?.alliedRealmIds || [])
      .map((rid) => w.realms.find((r) => r.id === rid)?.name)
      .filter((n): n is string => Boolean(n));
    w.history.push({
      id: generateUniqueId('hist_war_decl'),
      year: w.currentYear,
      title: warTitle,
      category: 'War & Conquest',
      description: `${attacker.name} (${atkSideLabel}) pressed a claim on ${holding.name} held by ${defender.name} (${defSideLabel}). Armies mobilized across the marches.`,
      primaryActorId: attacker.id,
      secondaryActorId: defender.id,
      realmId: attacker.realmId,
      warRecord: {
        warId,
        warTitle,
        casusBelli: newCbLabel,
        attackerRealmId: attacker.realmId,
        attackerRealmName: atkSideLabel,
        defenderRealmId: defender.realmId,
        defenderRealmName: defSideLabel,
        attackerLeaderName: attacker.name,
        defenderLeaderName: defender.name,
        startYear: w.currentYear,
        status: 'Ongoing',
        battlesFought: 0,
        totalCasualties: 0,
        alliesInvolved: allyNames,
        chapters: [
          {
            year: w.currentYear,
            title: `Outbreak of War: ${newCbLabel}`,
            summary: `${attacker.name} of ${attackerRealm?.name || 'the Crown'} formally declared war upon ${defender.name} of ${defenderRealm?.name || 'the Rival Crown'} to enforce ${newCbLabel}.${allyNames.length > 0 ? ` Allied banners summoned: ${allyNames.join(', ')}.` : ''}`,
          },
        ],
      },
    });

    updateRealmPersonaEMA(attackerRealm, { martial: 0.9, centralization: 0.65 }, w);
    const summary = `WAR DECLARED: ${atkCmd.name} leads ${attackerRealm?.name || 'the Crown'}'s host along the roads toward ${holding.name}! ${defender.name} has rallied a counter-host!`;
    return { won: true, summary };
  }

  static declareBorderWar(
    attackerRealmId: string,
    defenderRealmId: string,
    w: WorldState,
    options?: { allowTruceBreak?: boolean }
  ): { won: boolean; summary: string } {
    if (isInitialPeaceGraceActive(w)) {
      return {
        won: false,
        summary: 'Year 1 Peace Accord: Realms must complete one full year of realm-building before wars may begin.',
      };
    }
    if (attackerRealmId === defenderRealmId) {
      return { won: false, summary: 'A realm cannot declare border war upon itself.' };
    }
    if (RealmDiplomacyEngine.areRealmsAllied(attackerRealmId, defenderRealmId, w)) {
      return { won: false, summary: 'Cannot declare border war against an Allied state! Break the alliance first.' };
    }
    const existingWar = ClaimAndWarEngine.findActiveWarBetweenRealms(attackerRealmId, defenderRealmId, w);
    if (!existingWar && !options?.allowTruceBreak && RealmDiplomacyEngine.isUnderTruce(attackerRealmId, defenderRealmId, w)) {
      return { won: false, summary: 'Cannot declare border war while bound by a Peace Truce (unless Trucebreaking).' };
    }
    const attackerRealm = w.realms.find((r) => r.id === attackerRealmId);
    const defenderRealm = w.realms.find((r) => r.id === defenderRealmId);
    if (attackerRealm?.suzerainRealmId === defenderRealmId || defenderRealm?.suzerainRealmId === attackerRealmId) {
      return { won: false, summary: 'Suzerain and Tributary realms are bound by tributary truce.' };
    }
    const attacker = w.characters.find((c) => c.id === attackerRealm?.rulerId && c.isAlive);
    if (!attacker || !defenderRealm) return { won: false, summary: 'Sovereign leader unavailable.' };
    if (!(w.burgs || []).some((b) => b.stateId === attackerRealmId)) {
      return { won: false, summary: 'Courts in exile without settled lands cannot wage offensive border wars.' };
    }

    const alreadyTargeted = new Set(existingWar?.targetHoldingIds || []);

    const targetBurg =
      w.burgs.find((b) => b.stateId === defenderRealmId && !b.isCapital && !alreadyTargeted.has(`holding_${b.id}`)) ||
      w.burgs.find((b) => b.stateId === defenderRealmId && !alreadyTargeted.has(`holding_${b.id}`)) ||
      w.burgs.find((b) => b.stateId === defenderRealmId);
    const targetHolding = targetBurg
      ? w.holdings?.find((h) => h.id === `holding_${targetBurg.id}` || h.id === targetBurg.id || h.name.startsWith(targetBurg.name))
      : w.holdings?.find((h) => {
          const owner = w.characters.find((c) => c.id === h.ownerId);
          return owner?.realmId === defenderRealmId && !alreadyTargeted.has(h.id);
        });

    if (!targetHolding) return { won: false, summary: 'No further contested holding found in target realm.' };

    const claim: Claim = {
      holdingId: targetHolding.id,
      claimantId: attacker.id,
      isPressed: true,
      isStrong: true,
    };
    if (!attacker.claims) attacker.claims = [];
    if (!attacker.claims.some((cl) => cl.holdingId === targetHolding.id)) {
      attacker.claims.push(claim);
    }
    return ClaimAndWarEngine.declareClaimantWar(attacker, claim, w, options);
  }

  static resolveWarPeace(
    warId: string,
    outcome: 'attacker_win' | 'defender_win' | 'white_peace',
    w: WorldState
  ): { resolved: boolean; summary: string } {
    const warIdx = (w.activeWars || []).findIndex((wr) => wr.id === warId);
    if (warIdx === -1) return { resolved: false, summary: 'Active war not found.' };
    const war = w.activeWars![warIdx];
    const attacker = w.characters.find((c) => c.id === war.attackerLeaderId);
    const defender = w.characters.find((c) => c.id === war.defenderLeaderId);

    const allHoldingsToSettle = new Set<string>(war.targetHoldingIds || []);
    for (const cb of war.casusBellis || []) {
      if (cb.targetHoldingId) allHoldingsToSettle.add(cb.targetHoldingId);
    }

    const transferHoldingToVictor = (hid: string, victor: Character, allowCapitalTransfer = false) => {
      transferHoldingSovereignty(hid, victor, w, { allowCapitalTransfer });
    };

    const preTreatyBurgSnap = snapshotBurgStateOwnership(w);
    const cbCount = Math.max(1, war.casusBellis?.length || allHoldingsToSettle.size || 1);
    let defenderConquestCount = 0;
    const cededByAttacker: string[] = [];
    const cededByDefender: string[] = [];
    let subjugationResult: ReturnType<typeof subjugateDefeatedRealm> | null = null;
    let tributaryResult: ReturnType<typeof establishTributaryTreaty> | null = null;
    let republicSecessionRealmName: string | null = null;
    let republicSecessionRealmId: string | null = null;
    let commonsCharterRealmName: string | null = null;
    const initialDefRealmName = w.realms.find((r) => r.id === war.defenderRealmId)?.name;

    const isRevoltWar = war.warType === 'popular_revolt' || war.warType === 'republic_charter';
    if (isRevoltWar) {
      const defRealmObj = w.realms.find((r) => r.id === war.defenderRealmId);
      const firstGoalId = Array.from(allHoldingsToSettle)[0];
      const goalBurg = firstGoalId
        ? (w.burgs || []).find((b) => b.id === firstGoalId || `holding_${b.id}` === firstGoalId)
        : undefined;
      if (outcome === 'attacker_win' && attacker && defRealmObj) {
        const defRealmBurgs = (w.burgs || []).filter((b) => b.stateId === defRealmObj.id);
        const isDecisiveSecessionCampaign =
          (war.battlesFought || 0) >= 2 || (war.monthsActive || 0) >= 6 || war.warScore >= 75;
        if (
          war.warType === 'republic_charter' &&
          goalBurg &&
          !goalBurg.isCapital &&
          defRealmObj.capitalBurgId !== goalBurg.id &&
          defRealmBurgs.length >= 2 &&
          isDecisiveSecessionCampaign
        ) {
          // Merchant Republic Secession: cash-conserving seed drawn solely from municipal coffer
          const newRealmId = generateUniqueId('realm_rep');
          const republicTitle = `Serene Republic of ${goalBurg.name}`;
          const takenFromBurg = Math.min(Math.round((goalBurg.treasury || 0) * 0.65), 180);
          if (takenFromBurg > 0) {
            goalBurg.treasury = Math.round(((goalBurg.treasury || 0) - takenFromBurg) * 10) / 10;
          }
          const repCult = CultureEngine.getCompiledCulture(w, goalBurg.cultureId || defRealmObj.cultureId || defRealmObj.culture);
          const repRel = ReligionEngine.getCompiledReligion(w, goalBurg.religionId || defRealmObj.religionId || defRealmObj.religion);
          const repLaws = generateGovernmentRealmLaws('Merchant Republic', repCult, repRel);
          const usedArms = buildUsedHeraldrySet(w);
          const repHeraldry = generateUniqueHouseHeraldry(
            sanitizeHouseName(attacker.houseName) || goalBurg.name,
            usedArms,
            { isSovereign: true }
          );

          const newRealm = {
            id: newRealmId,
            name: republicTitle,
            color: '#0d9488',
            rulerId: attacker.id,
            capitalBurgId: goalBurg.id,
            treasury: takenFromBurg,
            culture: goalBurg.culture || defRealmObj.culture,
            cultureId: goalBurg.cultureId || defRealmObj.cultureId,
            religion: repRel?.name || defRealmObj.religion,
            religionId: goalBurg.religionId || defRealmObj.religionId,
            successionLaw: repLaws.succession,
            realmLaws: repLaws,
            government: 'Merchant Republic',
            governmentType: 'Merchant Republic' as const,
            societyType: 'Maritime Guild Republic',
            foundingLegend: `won municipal independence from ${defRealmObj.name} in ${w.currentYear} AC`,
            countyIds: goalBurg.countyId ? [goalBurg.countyId] : [],
            heraldry: repHeraldry,
            coatOfArms: cloneCoatOfArmsData(repHeraldry),
            diplomaticRelations: { [defRealmObj.id]: -55 },
            enemyRealmIds: [defRealmObj.id],
            alliedRealmIds: [],
            allianceTypesByRealm: {},
            truceUntilYearByRealm: { [defRealmObj.id]: (w.currentYear || 1042) + 8 },
            foundedBySecession: true,
            elevatedTierCount: 0,
          };
          w.realms.push(newRealm as any);

          attacker.realmId = newRealmId;
          attacker.liegeId = undefined;
          attacker.role = 'Monarch';
          attacker.titleTier = 'Duke';
          attacker.title = attacker.gender === 'female' ? 'Dogessa' : 'Doge';
          attacker.prestige = (attacker.prestige || 100) + 200;

          goalBurg.stateId = newRealmId;
          goalBurg.ownerId = attacker.id;
          goalBurg.isCapital = true;
          goalBurg.unrest = 15;
          goalBurg.grievancePetitionPending = undefined;

          const goalHolding = (w.holdings || []).find((h) => h.id === `holding_${goalBurg.id}` || h.id === goalBurg.id);
          if (goalHolding) {
            goalHolding.ownerId = attacker.id;
            goalHolding.occupiedByRealmId = undefined;
          }
          if (goalBurg.countyId) {
            const ct = (w.counties || []).find((c) => c.id === goalBurg.countyId);
            const otherOldBurgsInCt = (w.burgs || []).some((ob) => ob.id !== goalBurg.id && ob.countyId === goalBurg.countyId && ob.stateId === defRealmObj.id);
            if (ct && !otherOldBurgsInCt) {
              ct.realmId = newRealmId;
              defRealmObj.countyIds = (defRealmObj.countyIds || []).filter((id) => id !== ct.id);
            }
            const pr = (w.provinces || []).find((p) => p.id === goalBurg.countyId);
            if (pr && !otherOldBurgsInCt) {
              pr.realmId = newRealmId;
            }
          }
          ensureRealmBudget(newRealm as any, w);
          if (newRealm && (newRealm as any).budget) {
            (newRealm as any).budget.lastClosingCash = takenFromBurg;
          }
          republicSecessionRealmName = republicTitle;
          republicSecessionRealmId = newRealmId;
          if (!w.history) w.history = [];
          w.history.push({
            id: generateUniqueId('hist_republic_charter'),
            year: w.currentYear,
            title: `Dogeship Proclaimed: ${republicTitle}`,
            category: 'Coronation',
            description: `Upon winning municipal independence from ${defRealmObj.name}, guilds and patricians of ${goalBurg.name} invested ${attacker.name} as sovereign ${attacker.title} of the ${republicTitle}.`,
            primaryActorId: attacker.id,
            secondaryActorId: defender?.id,
            realmId: newRealmId,
            meta: { isSovereign: true, transitionKind: 'republic_establishment' },
          });
        } else {
          // Popular Revolt Victory -> Great Commons Charter
          const bdg = ensureRealmBudget(defRealmObj, w);
          bdg.taxPolicy = 'Low';
          defRealmObj.tyranny = Math.max(0, (defRealmObj.tyranny || 0) - 25);
          if (defRealmObj.realmLaws) defRealmObj.realmLaws.authority = 'Autonomous';
          for (const rb of defRealmBurgs) {
            rb.unrest = Math.min(20, rb.unrest || 20);
            rb.grievancePetitionPending = undefined;
            rb.riotCooldownMonths = Math.max(rb.riotCooldownMonths || 0, 36);
            rb.rebellionCooldownUntilYear = Math.max(
              rb.rebellionCooldownUntilYear || 0,
              (w.currentYear || 1042) + 5
            );
          }
          commonsCharterRealmName = defRealmObj.name;
        }
      } else if (outcome === 'defender_win') {
        if (attacker) {
          attacker.isImprisoned = true;
          attacker.v17Traits = Array.from(new Set([...(attacker.v17Traits || []), 'Imprisoned']));
        }
        if (goalBurg) {
          goalBurg.unrest = Math.min(24, Math.round((goalBurg.unrest || 45) * 0.45));
          goalBurg.grievancePetitionPending = undefined;
          goalBurg.riotCooldownMonths = Math.max(goalBurg.riotCooldownMonths || 0, 48);
          goalBurg.rebellionCooldownUntilYear = Math.max(
            goalBurg.rebellionCooldownUntilYear || 0,
            (w.currentYear || 1042) + 5
          );
        }
        for (const rb of (w.burgs || []).filter((b) => b.stateId === war.defenderRealmId)) {
          rb.grievancePetitionPending = undefined;
          rb.rebellionCooldownUntilYear = Math.max(
            rb.rebellionCooldownUntilYear || 0,
            (w.currentYear || 1042) + 3
          );
        }
        if (defender) defender.dread = Math.min(100, (defender.dread || 0) + 10);
      } else if (outcome === 'white_peace') {
        if (attacker && attacker.role === 'Rebel Leader') {
          attacker.role = 'Village Bailiff';
          attacker.title = 'Pardoned Spokesman';
        }
        if (goalBurg) {
          goalBurg.unrest = Math.min(22, Math.round((goalBurg.unrest || 45) * 0.4));
          goalBurg.grievancePetitionPending = undefined;
          goalBurg.riotCooldownMonths = Math.max(goalBurg.riotCooldownMonths || 0, 48);
          goalBurg.rebellionCooldownUntilYear = Math.max(
            goalBurg.rebellionCooldownUntilYear || 0,
            (w.currentYear || 1042) + 5
          );
        }
        for (const rb of (w.burgs || []).filter((b) => b.stateId === war.defenderRealmId)) {
          rb.grievancePetitionPending = undefined;
          rb.rebellionCooldownUntilYear = Math.max(
            rb.rebellionCooldownUntilYear || 0,
            (w.currentYear || 1042) + 3
          );
        }
      }
    } else if (outcome === 'attacker_win' && attacker) {
      const minorTreatyMode =
        war.attackerRealmId && war.defenderRealmId && war.attackerRealmId !== war.defenderRealmId
          ? decideAutomaticSubjugationOrTributary(war.attackerRealmId, war.defenderRealmId, war, w)
          : 'none';

      if (minorTreatyMode === 'vassalize' && war.attackerRealmId && war.defenderRealmId) {
        const res = subjugateDefeatedRealm(war.attackerRealmId, war.defenderRealmId, w);
        if (res.success) {
          subjugationResult = res;
        }
      }

      if (!subjugationResult && minorTreatyMode === 'tributary' && war.attackerRealmId && war.defenderRealmId) {
        const defCountiesCount = (w.counties || []).filter((c) => c.realmId === war.defenderRealmId).length;
        const defRealmObj = w.realms.find((r) => r.id === war.defenderRealmId);
        if (defCountiesCount >= 2) {
          const nonCapGoal = Array.from(allHoldingsToSettle).find((hid) => {
            const bObj = (w.burgs || []).find((b) => b.id === hid || `holding_${b.id}` === hid);
            return Boolean(
              bObj &&
                bObj.stateId === war.defenderRealmId &&
                !bObj.isCapital &&
                bObj.type !== 'Capital Citadel' &&
                defRealmObj?.capitalBurgId !== bObj.id
            );
          });
          if (nonCapGoal) {
            cededByAttacker.push(nonCapGoal);
            transferHoldingToVictor(nonCapGoal, attacker);
          }
        }
        const trib = establishTributaryTreaty(war.attackerRealmId, war.defenderRealmId, 10, 0.22, w, {
          warScore: Math.abs(war.warScore || 65),
        });
        if (trib.success) {
          tributaryResult = trib;
        }
      }

      let illegitimateConquestCount = 0;
      let capitalAnnexedWithoutClaim = false;

      if (!subjugationResult && !tributaryResult) {
        for (const hid of allHoldingsToSettle) {
          const cbEntry = (war.casusBellis || []).find((cb) => cb.targetHoldingId === hid);
          // Only transfer holdings claimed by attacker side (not defender counter-claims)
          if (!cbEntry?.claimantId || cbEntry.claimantId !== defender?.id) {
            const hasLegitClaim = (attacker.claims || []).some(
              (cl) => cl.holdingId === hid && !cl.revokedByDecree
            );
            const bObj = (w.burgs || []).find((b) => b.id === hid || `holding_${b.id}` === hid);
            const hObj = (w.holdings || []).find((h) => h.id === hid);
            const defRealmObj = w.realms.find((r) => r.id === war.defenderRealmId);

            const capCheck = evaluateCapitalTransferEligibility(
              bObj,
              defRealmObj,
              war.attackerRealmId,
              attacker,
              w,
              war.warScore,
              hObj?.occupiedByRealmId === war.attackerRealmId,
              hid
            );

            if (capCheck.isCapital && !capCheck.allowed) {
              const fallbackHolding = (w.holdings || []).find((fh) => {
                if (fh.id === hid || cededByAttacker.includes(fh.id)) return false;
                const fb = (w.burgs || []).find((b) => b.id === fh.id || `holding_${b.id}` === fh.id);
                if (
                  !fb ||
                  fb.stateId !== war.defenderRealmId ||
                  fb.isCapital ||
                  fb.type === 'Capital Citadel' ||
                  fb.id === defRealmObj?.capitalBurgId
                ) {
                  return false;
                }
                return true;
              });
              if (fallbackHolding) {
                cededByAttacker.push(fallbackHolding.id);
                transferHoldingToVictor(fallbackHolding.id, attacker, false);
              } else if (defender) {
                const extraTrib = Math.min(Math.max(0, defender.treasury || 0), 240);
                defender.treasury = Math.max(0, (defender.treasury || 0) - extraTrib);
                attacker.treasury = (attacker.treasury || 0) + extraTrib;
              }
              continue;
            }

            if (!hasLegitClaim) {
              illegitimateConquestCount += 1;
              if (bObj?.isCapital) capitalAnnexedWithoutClaim = true;
              if (bObj) {
                bObj.unrest = Math.min(100, (bObj.unrest || 0) + 45);
                bObj.pacifiedUntilYear = (w.currentYear || 1042) + 10;
                bObj.devastation = Math.min(100, (bObj.devastation || 0) + 30);
                if (!w.history) w.history = [];
                w.history.push({
                  id: generateUniqueId('hist_dev_occ'),
                  year: w.currentYear || 1042,
                  title: `Harrying & Unrest at ${bObj.name}`,
                  category: 'War & Conquest',
                  description: `Following forced annexation without a lawful claim, requisitions and partisan reprisals left ${bObj.name} heavily devastated (${Math.round(bObj.devastation)}%).`,
                  realmId: war.attackerRealmId,
                  rootCauseTag: 'coercion',
                  tags: ['devastation', 'occupation', 'siege'],
                });
              }
            }

            cededByAttacker.push(hid);
            transferHoldingToVictor(hid, attacker, capCheck.isCapital && capCheck.allowed);
          }
        }
      }

      // Punish lawless conquest without Casus Belli
      const atkRealmObj = w.realms.find((r) => r.id === war.attackerRealmId);
      if (illegitimateConquestCount > 0 && atkRealmObj) {
        const atkLawEff = getRealmEffectiveMasteries(atkRealmObj, w);
        const lawTyrannyMult = atkLawEff.has('imperial_lawgiver') ? 0.75 : 1.0;
        const tyrannySurge = Math.round((illegitimateConquestCount * 18 + (capitalAnnexedWithoutClaim ? 25 : 0)) * lawTyrannyMult);
        atkRealmObj.tyranny = Math.min(100, (atkRealmObj.tyranny || 0) + tyrannySurge);
        atkRealmObj.warExhaustion = Math.min(100, (atkRealmObj.warExhaustion || 0) + 20 * illegitimateConquestCount);
        atkRealmObj.pacificationPenaltyUntilYear = Math.max(
          atkRealmObj.pacificationPenaltyUntilYear || 0,
          (w.currentYear || 1042) + 8
        );
        attacker.prestige = Math.max(0, (attacker.prestige || 100) - 35 * illegitimateConquestCount);
        attacker.piety = Math.max(0, (attacker.piety || 50) - 45 * illegitimateConquestCount);

        for (const vassal of w.characters || []) {
          if (vassal.isAlive && vassal.realmId === atkRealmObj.id && vassal.id !== attacker.id) {
            vassal.loyalty = Math.max(0, (vassal.loyalty ?? 55) - 16 * illegitimateConquestCount);
          }
        }
        for (const otherR of w.realms || []) {
          if (otherR.id === atkRealmObj.id) continue;
          otherR.diplomaticRelations = otherR.diplomaticRelations || {};
          otherR.diplomaticRelations[atkRealmObj.id] = Math.max(
            -100,
            (otherR.diplomaticRelations[atkRealmObj.id] ?? 0) - (capitalAnnexedWithoutClaim ? 45 : 25)
          );
        }
      }

      if (defender?.claims && !subjugationResult) {
        defender.claims = defender.claims.filter((cl) => !allHoldingsToSettle.has(cl.holdingId));
      }
      const indemnity = Math.min(Math.max(0, defender?.treasury || 0), 220 * cbCount);
      if (defender) defender.treasury = Math.max(0, (defender.treasury || 0) - indemnity);
      attacker.treasury = (attacker.treasury || 0) + indemnity;
      attacker.prestige = (attacker.prestige || 100) + 150 * cbCount;
    } else if (!isRevoltWar && outcome === 'defender_win' && defender) {
      // Strip all attacker claims & fulfill any defender counter-claims bundled in this war
      if (attacker?.claims) {
        attacker.claims = attacker.claims.filter((cl) => !allHoldingsToSettle.has(cl.holdingId));
      }
      for (const cb of war.casusBellis || []) {
        if (cb.claimantId === defender.id && cb.targetHoldingId) {
          cededByDefender.push(cb.targetHoldingId);
          transferHoldingToVictor(cb.targetHoldingId, defender);
          defenderConquestCount++;
        }
      }
      const indemnity = Math.min(Math.max(0, attacker?.treasury || 0), 200 * cbCount);
      if (attacker) attacker.treasury = Math.max(0, (attacker.treasury || 0) - indemnity);
      defender.treasury = (defender.treasury || 0) + indemnity;
      defender.prestige = (defender.prestige || 100) + 140 * cbCount;
    } else if (!isRevoltWar && outcome === 'white_peace' && attacker?.claims) {
      attacker.claims = attacker.claims.filter(
        (cl) => !allHoldingsToSettle.has(cl.holdingId) || Boolean(cl.isAncestral)
      );
    }

    // 1b. King's Ransom Settlement if an opposing sovereign or war leader was captured on the field
    let ransomSettlementNote = '';
    if (war.capturedLeaderSide) {
      const prisoner = war.capturedLeaderSide === 'defender' ? defender : attacker;
      const captor = war.capturedLeaderSide === 'defender' ? attacker : defender;
      const prisonerRealm = w.realms.find((r) => r.id === (war.capturedLeaderSide === 'defender' ? war.defenderRealmId : war.attackerRealmId));
      const captorRealm = w.realms.find((r) => r.id === (war.capturedLeaderSide === 'defender' ? war.attackerRealmId : war.defenderRealmId));
      if (prisoner) {
        const tierRansom =
          prisoner.titleTier === 'Emperor' || prisoner.titleTier === 'King' ? 380 : prisoner.titleTier === 'Duke' ? 220 : 110;
        const crownPaid =
          prisonerRealm && (prisonerRealm.treasury || 0) >= tierRansom * 0.5
            ? Math.min(tierRansom, Math.max(0, Math.round(prisonerRealm.treasury || 0)))
            : 0;
        const paidRansom = crownPaid > 0
          ? crownPaid
          : Math.min(tierRansom, Math.max(0, Math.round(prisoner.treasury || 0)));
        if (paidRansom > 0 && captor) {
          if (crownPaid > 0 && prisonerRealm) {
            prisonerRealm.treasury = Math.max(0, Math.round(((prisonerRealm.treasury || 0) - paidRansom) * 10) / 10);
            recordRealmBudgetExtra(prisonerRealm, w, 'ransomsPaid', paidRansom);
          } else {
            prisoner.treasury = Math.max(0, Math.round(((prisoner.treasury || 0) - paidRansom) * 10) / 10);
          }
          if (captorRealm && captorRealm.treasury !== undefined) {
            captorRealm.treasury = Math.round((captorRealm.treasury + paidRansom) * 10) / 10;
            recordRealmBudgetExtra(captorRealm, w, 'plunderAndIndemnityIncome', paidRansom);
          } else {
            captor.treasury = Math.round(((captor.treasury || 0) + paidRansom) * 10) / 10;
          }
        }
        prisoner.isImprisoned = false;
        prisoner.captorId = undefined;
        prisoner.hostageAtRealmId = undefined;
        prisoner.hostageUntilYear = undefined;
        prisoner.v17Traits = (prisoner.v17Traits || []).filter((t) => t !== 'Imprisoned');
        ransomSettlementNote = paidRansom > 0
          ? ` (King's Ransom of ${paidRansom}g freed ${prisoner.name})`
          : ` (${prisoner.name} released upon peace)`;
      }
      war.capturedLeaderSide = undefined;
    }

    const atkPeaceImpact =
      outcome === 'attacker_win'
        ? applySettlementPeaceConsequences(
            cededByAttacker,
            war.attackerRealmId,
            war.defenderRealmId,
            attacker,
            w,
            war,
            subjugationResult ? 22 : tributaryResult ? 12 : 0,
            subjugationResult ? 18 : 0
          )
        : undefined;
    const defPeaceImpact =
      outcome === 'defender_win' && defenderConquestCount > 0
        ? applySettlementPeaceConsequences(cededByDefender, war.defenderRealmId, war.attackerRealmId, defender, w, war)
        : undefined;

    // 2. Remove settled war FIRST, then clear ALL occupation stripes involving belligerents & allies
    w.activeWars!.splice(warIdx, 1);

    const belligerentIds = new Set<string>(
      [war.attackerRealmId, war.defenderRealmId, ...(war.alliedRealmIds || [])].filter(Boolean)
    );
    clearOccupationForBelligerents(w, belligerentIds);
    const curYearStamp = w.currentYear || 1042;
    const cooldownYears = outcome === 'white_peace' ? 8 : 12;
    for (const h of w.holdings || []) {
      if (allHoldingsToSettle.has(h.id)) {
        h.occupiedByRealmId = undefined;
        h.occupiedSinceYear = undefined;
        h.lastContestedYear = curYearStamp;
        h.contestCooldownUntilYear = Math.max(h.contestCooldownUntilYear || 0, curYearStamp + cooldownYears);
      }
    }
    const cededHoldingsSet = new Set<string>([...cededByAttacker, ...cededByDefender]);
    if (cededHoldingsSet.size > 0) {
      for (const ch of w.characters || []) {
        if (!ch.claims || ch.claims.length === 0) continue;
        ch.claims = ch.claims.filter((cl) => {
          if (!cededHoldingsSet.has(cl.holdingId)) return true;
          if (cl.isAncestral || cl.isDeJure) return true;
          const age = curYearStamp - (cl.grantedYear || curYearStamp);
          return age <= 6;
        });
      }
    }
    if (w.activeSieges) {
      w.activeSieges = w.activeSieges.filter((s) => !allHoldingsToSettle.has(s.holdingId));
    }
    for (const b of w.burgs || []) {
      const hId = `holding_${b.id}`;
      if (allHoldingsToSettle.has(hId) || allHoldingsToSettle.has(b.id)) {
        b.isStarving = false;
        b.foodSecurity = 'SECURE';
      }
    }
    if (w.armies) {
      w.armies = w.armies.filter((a) => a.warId !== war.id && !allHoldingsToSettle.has(a.targetHoldingId));
    }
    sanitizeWarsArmiesAndOccupations(w);
    recomputeWarScores(w);

    // 2b. Civil War domestic resolution (reset realmState & apply constitutional outcome)
    if (war.attackerRealmId && war.attackerRealmId === war.defenderRealmId) {
      const cwRealm = w.realms.find((r) => r.id === war.attackerRealmId);
      if (outcome === 'attacker_win') {
        if (cwRealm?.realmLaws) cwRealm.realmLaws.authority = 'Autonomous';
        if (w.realmLaws && (!w.playerRealmId || w.playerRealmId === cwRealm?.id)) {
          w.realmLaws.authority = 'Autonomous';
        }
        if (cwRealm) {
          cwRealm.tyranny = Math.max(0, (cwRealm.tyranny || 0) - 20);
          cwRealm.unrestPenalty = Math.max(0, (cwRealm.unrestPenalty || 0) - 10);
        }
      } else if (outcome === 'defender_win' && attacker) {
        attacker.isImprisoned = true;
        if (!attacker.v17Traits) attacker.v17Traits = [];
        if (!attacker.v17Traits.includes('Imprisoned')) attacker.v17Traits.push('Imprisoned');
      }
      w.realmState = 'Balanced Feudalism';
    }

    // 3. Enforce 8-year Peace Truce, +18 relation stabilization, War Cooldown & Settlement-Scaled Aggressive Expansion
    if (war.attackerRealmId && war.defenderRealmId && war.attackerRealmId !== war.defenderRealmId) {
      RealmDiplomacyEngine.setRealmTruce(war.attackerRealmId, war.defenderRealmId, 8, w);
      RealmDiplomacyEngine.adjustRealmRelation(war.attackerRealmId, war.defenderRealmId, 18, w);
      const atkR = w.realms.find((r) => r.id === war.attackerRealmId);
      const defR = w.realms.find((r) => r.id === war.defenderRealmId);
      if (atkR) atkR.lastWarDeclaredYear = w.currentYear;
      if (defR) defR.lastWarDeclaredYear = w.currentYear;
      if (outcome === 'attacker_win') {
        const aeScore = Math.max(12, atkPeaceImpact?.totalAE || 16 * cbCount);
        AggressiveExpansionEngine.recordConquestAE(war.attackerRealmId, war.defenderRealmId, aeScore, w);
      } else if (outcome === 'defender_win' && defenderConquestCount > 0) {
        const aeScore = Math.max(10, defPeaceImpact?.totalAE || 12 * defenderConquestCount);
        AggressiveExpansionEngine.recordConquestAE(war.defenderRealmId, war.attackerRealmId, aeScore, w);
      }
    }

    // 4. Reconcile hierarchy, strip unlanded deposed nobles to Claimants, detect exclaves & record chronicle
    reconcileFeudalHierarchy(w);
    demoteUnlandedNoblesToClaimants(w);

    const prevExclaveIds = new Set((w.provinces || []).filter((p) => p.isExclave).map((p) => p.id));
    const currentExclaveIds = computeExclaveProvinceIds(w);
    const newlySeveredExclaves = Array.from(currentExclaveIds).filter((pid) => !prevExclaveIds.has(pid));
    if (newlySeveredExclaves.length > 0) {
      const severedSet = new Set(newlySeveredExclaves);
      for (const ch of w.characters || []) {
        if (!ch.isAlive) continue;
        const holdsSevered =
          (ch.provinceId && severedSet.has(ch.provinceId)) ||
          (w.holdings || []).some((h) => h.ownerId === ch.id && severedSet.has(h.provinceId));
        if (holdsSevered && ch.liegeId) {
          ch.loyalty = Math.max(8, (ch.loyalty ?? 55) - 18);
          if (!ch.opinions) ch.opinions = {};
          ch.opinions[ch.liegeId] = Math.max(-100, (ch.opinions[ch.liegeId] ?? 0) - 15);
        }
      }
      for (const b of w.burgs || []) {
        if (severedSet.has(b.countyId)) {
          b.unrest = Math.min(100, (b.unrest || 10) + 22);
        }
      }
    }

    const atkRealmObj = w.realms.find((r) => r.id === war.attackerRealmId);
    const defRealmObj = w.realms.find((r) => r.id === war.defenderRealmId);
    const victorSideRealmId =
      outcome === 'attacker_win'
        ? republicSecessionRealmId || war.attackerRealmId
        : outcome === 'defender_win'
        ? war.defenderRealmId
        : undefined;
    const transferredBurgs = outcome !== 'white_peace'
      ? collectTransferredBurgs(
          w,
          preTreatyBurgSnap,
          victorSideRealmId,
          outcome === 'attacker_win' ? cededByAttacker : outcome === 'defender_win' ? cededByDefender : undefined
        )
      : [];
    const contestedHoldingNames = transferredBurgs.length > 0
      ? transferredBurgs.map((b) => b.name)
      : Array.from(
          new Set(
            [
              ...(war.casusBellis || []).map((cb) => cb.targetHoldingId),
              ...(war.targetHoldingIds || []),
            ]
              .filter(Boolean)
              .map((hid) => (w.holdings || []).find((h) => h.id === hid)?.name || (w.burgs || []).find((b) => b.id === hid || `holding_${b.id}` === hid)?.name)
              .filter((n): n is string => Boolean(n))
          )
        );
    const cbWord = cbCount === 1 ? 'claim' : 'claims';
    const targetPhrase =
      transferredBurgs.length > 0
        ? formatTransferredSettlementsSummary(transferredBurgs, '').trim()
        : contestedHoldingNames.length > 0
        ? contestedHoldingNames.join(', ')
        : `${cbCount} ${cbWord}`;
    const outcomeLabel =
      outcome === 'attacker_win'
        ? republicSecessionRealmName
          ? `Charter Triumph — ${republicSecessionRealmName} broke free as an independent Merchant Republic (${targetPhrase})`
          : commonsCharterRealmName
          ? `Commons Charter Enforced — ${commonsCharterRealmName} bowed to popular demands, slashing taxes and unrest`
          : subjugationResult
          ? `Victory for ${atkRealmObj?.name || attacker?.name || 'the Attacker'} — ${initialDefRealmName || defender?.name || 'the defeated house'} swore feudal fealty as ${subjugationResult.vassalTitle || 'a vassal fief'}${transferredBurgs.length > 0 ? ` (${formatTransferredSettlementsSummary(transferredBurgs, 'absorbed')})` : ''}`
          : tributaryResult
          ? `Victory for ${atkRealmObj?.name || attacker?.name || 'the Attacker'} — ${defRealmObj?.name || initialDefRealmName || defender?.name || 'the Defender'} bound as a 10-year Tributary State${transferredBurgs.length > 0 ? ` (after ceding ${targetPhrase})` : ''}`
          : atkRealmObj && defRealmObj && atkRealmObj.id === defRealmObj.id
          ? `Victory for ${war.attackerFactionName || attacker?.name || 'the Insurgent House'} — ${targetPhrase} wrested from the crown of ${defRealmObj.name}`
          : `Victory for ${atkRealmObj?.name || attacker?.name || 'the Attacker'} — ${targetPhrase} seized from ${defRealmObj?.name || initialDefRealmName || defender?.name || 'the Defender'}`
        : outcome === 'defender_win'
        ? war.warType === 'popular_revolt' || war.warType === 'republic_charter'
          ? `Triumph for ${defRealmObj?.name || defender?.name || 'the Crown'} — ${targetPhrase} held against ${war.attackerFactionName || 'the rebel faction'}`
          : `Triumph for ${defRealmObj?.name || defender?.name || 'the Defender'} — ${targetPhrase} defended against ${atkRealmObj?.name || attacker?.name || 'the Attacker'}`
        : `White Peace agreed between ${atkRealmObj?.name || attacker?.name || 'Attacker'} and ${defRealmObj?.name || defender?.name || 'Defender'} (Status Quo)`;
    const fullOutcomeLabel = `${outcomeLabel}${ransomSettlementNote}`;

    if (!w.history) w.history = [];
    const warStatus: WarChronicleData['status'] =
      outcome === 'attacker_win'
        ? 'Attacker Victory'
        : outcome === 'defender_win'
        ? 'Defender Victory'
        : 'White Peace';
    const monthWord = war.monthsActive === 1 ? 'month' : 'months';
    const existingChronicle = w.history.find((ev) => ev.warRecord?.warId === war.id);
    if (existingChronicle?.warRecord) {
      upsertWarChronicle(w, war.id, (rec, ev) => {
        rec.endYear = w.currentYear;
        rec.status = warStatus;
        rec.battlesFought = Math.max(rec.battlesFought, war.battlesFought || 0);
        if (war.battleLog && war.battleLog.length > 0) {
          const existingLog = rec.battleLog || [];
          const seenIds = new Set(existingLog.map((b) => b.id));
          rec.battleLog = [
            ...existingLog,
            ...war.battleLog.filter((b) => !seenIds.has(b.id)),
          ].slice(0, 120);
          const summedCasualties = rec.battleLog.reduce(
            (sum, b) => sum + Math.abs(b.attackerCasualties || 0) + Math.abs(b.defenderCasualties || 0),
            0
          );
          if (summedCasualties > 0) {
            rec.totalCasualties = Math.max(rec.totalCasualties || 0, summedCasualties);
          }
          rec.battlesFought = Math.max(rec.battlesFought, rec.battleLog.length);
        }
        rec.treatySummary = fullOutcomeLabel;
        if (outcome === 'attacker_win') {
          if (republicSecessionRealmName) {
            rec.territoryChanged = `${targetPhrase} seceded as ${republicSecessionRealmName}`;
          } else if (subjugationResult) {
            rec.territoryChanged = `${initialDefRealmName || 'Minor realm'} subjugated as ${subjugationResult.vassalTitle || 'vassal'}${transferredBurgs.length > 0 ? ` (${formatTransferredSettlementsSummary(transferredBurgs, 'transferred')})` : ''}`;
          } else if (tributaryResult) {
            rec.territoryChanged = `${defRealmObj?.name || initialDefRealmName || 'Minor realm'} made Tributary${transferredBurgs.length > 0 ? ` (${formatTransferredSettlementsSummary(transferredBurgs, 'ceded')})` : ''}`;
          } else if (transferredBurgs.length > 0) {
            rec.territoryChanged = formatTransferredSettlementsSummary(transferredBurgs, 'ceded');
          } else if (contestedHoldingNames.length > 0) {
            rec.territoryChanged = `${contestedHoldingNames.join(', ')} ceded`;
          }
        } else if (outcome === 'defender_win' && transferredBurgs.length > 0) {
          rec.territoryChanged = formatTransferredSettlementsSummary(transferredBurgs, 'ceded');
        }
        const bWord = rec.battlesFought === 1 ? 'pitched battle' : 'pitched battles';
        rec.chapters.push({
          id: generateUniqueId('wch'),
          year: w.currentYear,
          title: `Treaty of Peace (${warStatus})`,
          summary: `${fullOutcomeLabel}. The conflict concluded after ${war.monthsActive} ${monthWord} and ${rec.battlesFought} ${bWord}.`,
        });
        ev.description = `${fullOutcomeLabel}. ${rec.battlesFought} ${bWord} fought over ${war.monthsActive} ${monthWord} (${rec.startYear}–${w.currentYear} AC).`;
      });
    } else {
      const atkRealm = atkRealmObj;
      const defRealm = defRealmObj;
      const bCount = war.battlesFought || 0;
      const bWord = bCount === 1 ? 'pitched battle' : 'pitched battles';
      w.history.push({
        id: generateUniqueId('hist_war_end'),
        year: w.currentYear,
        title: `War Concluded: ${war.casusBelli}`,
        category: 'War & Conquest',
        description: `${fullOutcomeLabel}. ${bCount} ${bWord} fought over ${war.monthsActive} ${monthWord}.`,
        primaryActorId: outcome === 'defender_win' ? defender?.id : attacker?.id,
        secondaryActorId: outcome === 'defender_win' ? attacker?.id : defender?.id,
        realmId: attacker?.realmId || war.attackerRealmId,
        causeEventId: war.causeEventId,
        warRecord: {
          warId: war.id,
          warTitle: isRevoltWar ? war.casusBelli : `War of ${war.casusBelli}`,
          casusBelli: war.casusBelli,
          attackerRealmId: war.attackerRealmId,
          attackerRealmName:
            war.attackerFactionName ||
            (war.attackerRealmId === war.defenderRealmId
              ? `${attacker?.name || 'Rebel Coalition'}'s Insurgents`
              : atkRealm?.name || 'Attacker'),
          defenderRealmId: war.defenderRealmId,
          defenderRealmName: defRealm?.name || 'Defender',
          attackerLeaderName: attacker?.name || 'Attacker Commander',
          defenderLeaderName: defender?.name || 'Defender Commander',
          startYear: Math.max(1000, w.currentYear - Math.max(1, Math.round((war.monthsActive || 12) / 12))),
          endYear: w.currentYear,
          status: warStatus,
          battlesFought: Math.max(bCount, war.battleLog?.length || 0),
          totalCasualties:
            war.battleLog && war.battleLog.length > 0
              ? war.battleLog.reduce(
                  (sum, b) => sum + Math.abs(b.attackerCasualties || 0) + Math.abs(b.defenderCasualties || 0),
                  0
                )
              : bCount > 0
              ? bCount * 420
              : 0,
          isCivilConflict: isRevoltWar || war.attackerRealmId === war.defenderRealmId,
          battleLog: war.battleLog && war.battleLog.length > 0 ? [...war.battleLog].slice(0, 120) : undefined,
          treatySummary: fullOutcomeLabel,
          chapters: [
            {
              year: w.currentYear,
              title: `Treaty of Peace (${warStatus})`,
              summary: `${fullOutcomeLabel}. Concluded after ${war.monthsActive} months of campaigning.`,
            },
          ],
        },
      });
    }

    const warDeclEv = (w.history || []).find((ev) => ev.warRecord?.warId === war.id);
    if (warDeclEv) {
      const peaceEffectId = `${war.id}:peace:${w.currentYear}`;
      recordCausalEdge(w, {
        causeEventId: warDeclEv.id,
        effectEventId: peaceEffectId,
        weight: 0.92,
        tag: 'coercion',
        lagMonths: Math.max(1, war.monthsActive || 1),
        actorIds: [war.attackerLeaderId, war.defenderLeaderId],
      });
      const loserRealmId = outcome === 'attacker_win' ? war.defenderRealmId : outcome === 'defender_win' ? war.attackerRealmId : undefined;
      if (loserRealmId) {
        registerEventRipples(w, peaceEffectId, [
          {
            targetRealmId: loserRealmId,
            tag: 'extraction',
            channel: 'dignity',
            delta: 0.5,
            delayMonths: 2,
          },
          {
            targetRealmId: loserRealmId,
            tag: 'reputation',
            channel: 'autonomy',
            delta: 0.4,
            delayMonths: 4,
          },
        ]);
      }
    }
    recalculateAllGravitas(w);
    recalculateCharacterRelationships(w);
    return { resolved: true, summary: fullOutcomeLabel };
  }

  static negotiateCustomPeace(
    warId: string,
    terms: WarPeaceTerms,
    w: WorldState
  ): { resolved: boolean; summary: string } {
    recomputeWarScores(w);
    const warIdx = (w.activeWars || []).findIndex((wr) => wr.id === warId);
    if (warIdx === -1) return { resolved: false, summary: 'Active war not found.' };
    const war = w.activeWars![warIdx];

    const uniqueDemands: string[] = Array.from(new Set(terms.cededHoldingIds || []));
    const isImplicitWhitePeace =
      terms.isWhitePeace ||
      (uniqueDemands.length === 0 && (terms.reparationsGold || 0) <= 0 && !terms.vassalizeLoser && !terms.demandTribute);
    if (isImplicitWhitePeace) {
      if ((war.monthsActive || 0) < 6 && Math.abs(war.warScore || 0) < 12) {
        const consent = evaluateBilateralConsent(war.attackerRealmId, war.defenderRealmId, 'peace', w);
        if (!consent.accepted) {
          return {
            resolved: false,
            summary: `White Peace refused: Neither side has exhausted operations yet (${war.monthsActive || 0}m) and counterparty withholds consent (${consent.score >= 0 ? '+' : ''}${consent.score}).`,
          };
        }
      }
      return ClaimAndWarEngine.resolveWarPeace(warId, 'white_peace', w);
    }

    const attackerSideWinning = war.warScore >= 0;
    const victorRealmId = attackerSideWinning ? war.attackerRealmId : war.defenderRealmId;
    const loserRealmId = attackerSideWinning ? war.defenderRealmId : war.attackerRealmId;
    if (terms.winnerRealmId && terms.winnerRealmId !== victorRealmId) {
      return {
        resolved: false,
        summary: 'Your realm lacks positive warscore leverage to enforce unilateral concessions.',
      };
    }
    const victor = w.characters.find(
      (c) => c.id === (attackerSideWinning ? war.attackerLeaderId : war.defenderLeaderId)
    );
    const loser = w.characters.find(
      (c) => c.id === (attackerSideWinning ? war.defenderLeaderId : war.attackerLeaderId)
    );
    const availableScore = Math.abs(Math.round(war.warScore || 0));

    const loserRealmForCap = w.realms?.find((r) => r.id === loserRealmId);
    const loserBurgsAll = (w.burgs || []).filter((b) => b.stateId === loserRealmId);

    let totalCost = 0;
    for (const hid of uniqueDemands) {
      const h = (w.holdings || []).find((x) => x.id === hid);
      if (!h) continue;
      const bMatch = loserBurgsAll.find((b) => b.id === hid || `holding_${b.id}` === hid || hid.endsWith(b.id));
      const isLoserCapital = Boolean(
        victorRealmId !== loserRealmId &&
          bMatch &&
          (bMatch.isCapital || bMatch.type === 'Capital Citadel' || loserRealmForCap?.capitalBurgId === bMatch.id)
      );
      if (isLoserCapital) {
        const capCheck = evaluateCapitalTransferEligibility(
          bMatch,
          loserRealmForCap,
          victorRealmId,
          victor,
          w,
          availableScore,
          h.occupiedByRealmId === victorRealmId,
          hid
        );
        if (!capCheck.allowed) {
          return {
            resolved: false,
            summary: `Cannot annex ${bMatch!.name}: sovereign capitals are almost never ceded in war (requires occupying the capital at 95+ warscore with a direct claim and at most 1 outer settlement left, or total capitulation of the realm's last holding at 90+ score).`,
          };
        }
      }
      totalCost += evaluateSettlementWarValue(h, w, war, victorRealmId).peaceCost;
    }
    if ((terms.reparationsGold || 0) > 0) totalCost += 15;
    if (terms.vassalizeLoser) totalCost += 75;
    else if (terms.demandTribute) totalCost += 35;

    if (totalCost > availableScore) {
      return {
        resolved: false,
        summary: `Peace treaty exceeds warscore budget (${totalCost} demanded vs ${availableScore} available).`,
      };
    }

    if (!victor || !loser) {
      return ClaimAndWarEngine.resolveWarPeace(warId, 'white_peace', w);
    }

    const customPeaceImpact = applySettlementPeaceConsequences(
      uniqueDemands,
      victorRealmId,
      loserRealmId,
      victor,
      w,
      war,
      terms.vassalizeLoser ? 26 : terms.demandTribute ? 12 : 0,
      terms.vassalizeLoser ? 24 : 0
    );

    const preCustomBurgSnap = snapshotBurgStateOwnership(w);
    let transferredCount = 0;
    for (const hid of uniqueDemands) {
      transferHoldingSovereignty(hid, victor, w);
      transferredCount++;
    }

    let paidGold = 0;
    if ((terms.reparationsGold || 0) > 0) {
      paidGold = Math.min(Math.max(0, loser.treasury || 0), Math.round(terms.reparationsGold));
      loser.treasury = Math.max(0, (loser.treasury || 0) - paidGold);
      victor.treasury = (victor.treasury || 0) + paidGold;
    }

    let subjugatedCustom = false;
    let tributaryCustom = false;
    if (terms.vassalizeLoser && victorRealmId !== loserRealmId) {
      const subj = subjugateDefeatedRealm(victorRealmId, loserRealmId, w, { allowPlayerDeletion: true });
      subjugatedCustom = subj.success;
      if (subj.success) {
        RealmDiplomacyEngine.adjustRealmRelation(victorRealmId, loserRealmId, -25, w);
      }
    } else if (terms.demandTribute && victorRealmId !== loserRealmId) {
      const trib = establishTributaryTreaty(
        victorRealmId,
        loserRealmId,
        10,
        terms.tributaryRatePct ?? 0.22,
        w,
        { warScore: Math.abs(war.warScore || 50) }
      );
      tributaryCustom = trib.success;
    }

    const customTransferredBurgs = collectTransferredBurgs(
      w,
      preCustomBurgSnap,
      victorRealmId,
      uniqueDemands
    );

    // Conclude settled war FIRST, then clear all occupation stripes & war forces cleanly
    w.activeWars!.splice(warIdx, 1);

    const customContestedSet = new Set<string>([...(war.targetHoldingIds || []), ...uniqueDemands]);
    const customCurYear = w.currentYear || 1042;
    const customCooldown = transferredCount > 0 ? 12 : 8;
    for (const h of w.holdings || []) {
      if (customContestedSet.has(h.id)) {
        h.occupiedByRealmId = undefined;
        h.occupiedSinceYear = undefined;
        h.lastContestedYear = customCurYear;
        h.contestCooldownUntilYear = Math.max(h.contestCooldownUntilYear || 0, customCurYear + customCooldown);
      }
    }
    if (uniqueDemands.length > 0) {
      const demandSet = new Set(uniqueDemands);
      for (const ch of w.characters || []) {
        if (!ch.claims || ch.claims.length === 0) continue;
        ch.claims = ch.claims.filter((cl) => {
          if (!demandSet.has(cl.holdingId)) return true;
          if (cl.isAncestral || cl.isDeJure) return true;
          return customCurYear - (cl.grantedYear || customCurYear) <= 6;
        });
      }
    }

    const belligerents = new Set<string>(
      [war.attackerRealmId, war.defenderRealmId, ...(war.alliedRealmIds || [])].filter(Boolean)
    );
    clearOccupationForBelligerents(w, belligerents);
    if (w.activeSieges) {
      const targetSet = new Set(war.targetHoldingIds || []);
      w.activeSieges = w.activeSieges.filter((s) => !targetSet.has(s.holdingId) && !uniqueDemands.includes(s.holdingId));
    }
    if (w.armies) {
      w.armies = w.armies.filter((a) => a.warId !== war.id);
    }
    sanitizeWarsArmiesAndOccupations(w);
    recomputeWarScores(w);

    RealmDiplomacyEngine.setRealmTruce(war.attackerRealmId, war.defenderRealmId, tributaryCustom ? 10 : 8, w);
    const atkCustomR = w.realms.find((r) => r.id === war.attackerRealmId);
    const defCustomR = w.realms.find((r) => r.id === war.defenderRealmId);
    if (atkCustomR) atkCustomR.lastWarDeclaredYear = w.currentYear;
    if (defCustomR) defCustomR.lastWarDeclaredYear = w.currentYear;
    victor.prestige = (victor.prestige || 100) + 110 + transferredCount * 45;
    if (victorRealmId !== loserRealmId && (transferredCount > 0 || subjugatedCustom || tributaryCustom)) {
      AggressiveExpansionEngine.recordConquestAE(
        victorRealmId,
        loserRealmId,
        Math.max(10, customPeaceImpact.totalAE),
        w
      );
    }

    reconcileFeudalHierarchy(w);
    computeExclaveProvinceIds(w);
    recalculateAllGravitas(w);
    recalculateCharacterRelationships(w);

    const oeNote = customPeaceImpact.totalOverextension > 0
      ? `, +${Math.round(customPeaceImpact.totalOverextension)} OE / +${Math.round(customPeaceImpact.totalAE)} AE`
      : '';
    const holdingNoun = transferredCount === 1 ? 'holding' : 'holdings';
    const customSettlementClause =
      customTransferredBurgs.length > 0
        ? formatTransferredSettlementsSummary(customTransferredBurgs, 'ceded')
        : transferredCount > 0
        ? `${transferredCount} ${holdingNoun} ceded`
        : null;
    const treatyClauses = [
      customSettlementClause,
      paidGold > 0 ? `${paidGold}g reparations` : null,
      subjugatedCustom ? 'Feudal Subjugation enforced' : null,
      tributaryCustom ? '10-year Tributary Treaty enforced' : null,
    ].filter(Boolean);
    const summary = `Treaty Signed (${victor.name}): ${treatyClauses.length > 0 ? treatyClauses.join(', ') : 'Status quo upheld'}${oeNote}.`;
    const territoryNote = subjugatedCustom
      ? `${loserRealmForCap?.name || loser.name} subjugated as a vassal${customTransferredBurgs.length > 0 ? ` (${formatTransferredSettlementsSummary(customTransferredBurgs, 'transferred')})` : ''}`
      : tributaryCustom
      ? `${loserRealmForCap?.name || loser.name} bound as a Tributary State${customTransferredBurgs.length > 0 ? ` (${formatTransferredSettlementsSummary(customTransferredBurgs, 'ceded')})` : ''}`
      : customTransferredBurgs.length > 0
      ? formatTransferredSettlementsSummary(customTransferredBurgs, 'ceded')
      : transferredCount > 0
      ? `${transferredCount} ${holdingNoun} transferred`
      : 'No territory changed hands';
    if (!w.history) w.history = [];
    const existingCustomWar = w.history.find((ev) => ev.warRecord?.warId === war.id);
    if (existingCustomWar?.warRecord) {
      upsertWarChronicle(w, war.id, (rec, ev) => {
        rec.endYear = w.currentYear;
        rec.status = 'Negotiated Peace';
        rec.battlesFought = Math.max(rec.battlesFought, war.battlesFought || 0);
        if (war.battleLog && war.battleLog.length > 0) {
          const existingLog = rec.battleLog || [];
          const seenIds = new Set(existingLog.map((b) => b.id));
          rec.battleLog = [
            ...existingLog,
            ...war.battleLog.filter((b) => !seenIds.has(b.id)),
          ].slice(0, 120);
          const summedCasualties = rec.battleLog.reduce(
            (sum, b) => sum + Math.abs(b.attackerCasualties || 0) + Math.abs(b.defenderCasualties || 0),
            0
          );
          if (summedCasualties > 0) {
            rec.totalCasualties = Math.max(rec.totalCasualties || 0, summedCasualties);
          }
          rec.battlesFought = Math.max(rec.battlesFought, rec.battleLog.length);
        }
        rec.territoryChanged = territoryNote;
        rec.treatySummary = summary;
        rec.chapters.push({
          id: generateUniqueId('wch'),
          year: w.currentYear,
          title: `Peace Conference Concluded`,
          summary,
        });
        const bWord = rec.battlesFought === 1 ? 'battle' : 'battles';
        ev.description = `${summary} (${rec.startYear}–${w.currentYear} AC · ${rec.battlesFought} ${bWord}).`;
      });
    } else {
      const atkRealm = w.realms.find((r) => r.id === war.attackerRealmId);
      const defRealm = w.realms.find((r) => r.id === war.defenderRealmId);
      w.history.push({
        id: generateUniqueId('hist_custom_peace'),
        year: w.currentYear,
        title: `Peace Conference Concluded: ${war.casusBelli}`,
        category: 'War & Conquest',
        description: summary,
        primaryActorId: victor.id,
        secondaryActorId: loser.id,
        realmId: victor.realmId,
        warRecord: {
          warId: war.id,
          warTitle: `War of ${war.casusBelli}`,
          casusBelli: war.casusBelli,
          attackerRealmId: war.attackerRealmId,
          attackerRealmName:
            war.attackerFactionName ||
            (war.attackerRealmId === war.defenderRealmId
              ? `${w.characters.find((c) => c.id === war.attackerLeaderId)?.name || victor.name}'s Insurgents`
              : atkRealm?.name || 'Attacker'),
          defenderRealmId: war.defenderRealmId,
          defenderRealmName: defRealm?.name || 'Defender',
          attackerLeaderName: w.characters.find((c) => c.id === war.attackerLeaderId)?.name || victor.name,
          defenderLeaderName: w.characters.find((c) => c.id === war.defenderLeaderId)?.name || loser.name,
          startYear: Math.max(1000, w.currentYear - Math.max(1, Math.round((war.monthsActive || 12) / 12))),
          endYear: w.currentYear,
          status: 'Negotiated Peace',
          battlesFought: Math.max(war.battlesFought || 0, war.battleLog?.length || 0),
          totalCasualties:
            war.battleLog && war.battleLog.length > 0
              ? war.battleLog.reduce(
                  (sum, b) => sum + Math.abs(b.attackerCasualties || 0) + Math.abs(b.defenderCasualties || 0),
                  0
                )
              : (war.battlesFought || 0) > 0
              ? (war.battlesFought || 0) * 450
              : 0,
          isCivilConflict: war.attackerRealmId === war.defenderRealmId || war.warType === 'popular_revolt' || war.warType === 'republic_charter',
          battleLog: war.battleLog && war.battleLog.length > 0 ? [...war.battleLog].slice(0, 120) : undefined,
          territoryChanged: territoryNote,
          treatySummary: summary,
          chapters: [
            {
              year: w.currentYear,
              title: 'Peace Conference Concluded',
              summary,
            },
          ],
        },
      });
    }

    return { resolved: true, summary };
  }

  static advanceWarsMonthly(w: WorldState, monthsDelta: number = 1): void {
    const delta = Math.max(1, monthsDelta);
    if (w.recentBattles && w.recentBattles.length > 0) {
      w.recentBattles = w.recentBattles
        .map((b) => ({ ...b, ttlMonths: b.ttlMonths - delta }))
        .filter((b) => b.ttlMonths > 0);
    }

    sanitizeWarsArmiesAndOccupations(w);
    if (!w.activeWars || w.activeWars.length === 0) return;
    recomputeWarScores(w);

    const getCoordsForHolding = (h: Holding): { x: number; y: number } => {
      const b = w.burgs?.find((bg) => `holding_${bg.id}` === h.id || bg.id === h.id || h.id.endsWith(bg.id));
      const p = w.provinces?.find((pr) => pr.id === h.provinceId);
      return { x: b?.x ?? p?.capitalX ?? 450, y: b?.y ?? p?.capitalY ?? 320 };
    };

    const dispatchOrRetaskLiberation = (
      war: NonNullable<WorldState['activeWars']>[number],
      friendlyRealmId: string,
      friendlyLeaderId: string,
      enemyLeaderId: string,
      isDefSide: boolean,
      occupiedHoldings: Holding[]
    ) => {
      if (occupiedHoldings.length === 0) return;
      const leader = w.characters.find((c) => c.id === friendlyLeaderId && c.isAlive !== false);
      if (!leader) return;
      const realm = w.realms.find((r) => r.id === friendlyRealmId);
      const occupiedIds = new Set(occupiedHoldings.map((h) => h.id));

      // Check if any active friendly army is already marching toward an occupied holding
      const friendlyArmies = (w.armies || []).filter(
        (a) =>
          a.warId === war.id &&
          !a.isReturning &&
          Boolean(a.isDefender) === isDefSide &&
          !(w.activeSieges || []).some((s) => s.besiegerArmyId === a.id)
      );
      const alreadyEnRoute = friendlyArmies.some(
        (a) =>
          a.orderType === 'liberate' ||
          a.orderType === 'relieve_siege' ||
          occupiedIds.has(a.targetHoldingId)
      );
      if (alreadyEnRoute) return;

      // Retask an idle/parked friendly army first rather than leaving it parked
      const idleArmy = friendlyArmies.find((a) => {
        const tgt = w.holdings?.find((h) => h.id === a.targetHoldingId);
        const tgtUnderSiege = Boolean(tgt && (w.activeSieges || []).some((s) => s.holdingId === tgt.id));
        return a.progress >= 0.98 || !tgt || (!tgt.occupiedByRealmId && !tgtUnderSiege);
      });
      const targetH = occupiedHoldings[0];
      const targetIsBesieged = Boolean((w.activeSieges || []).some((s) => s.holdingId === targetH.id));
      const reliefOrderType: Army['orderType'] = targetIsBesieged ? 'relieve_siege' : 'liberate';
      const targetPos = getCoordsForHolding(targetH);

      if (idleArmy) {
        const cur = getArmyPositionAtProgress(idleArmy);
        const path = computeArmyMarchPath(cur.x, cur.y, targetPos.x, targetPos.y, w);
        idleArmy.startX = cur.x;
        idleArmy.startY = cur.y;
        idleArmy.targetX = targetPos.x;
        idleArmy.targetY = targetPos.y;
        idleArmy.waypoints = path.waypoints;
        idleArmy.totalMarchCost = path.totalMarchCost;
        idleArmy.speed = path.speed;
        idleArmy.targetHoldingId = targetH.id;
        idleArmy.orderType = reliefOrderType;
        idleArmy.progress = 0;
        return;
      }

      // Bounded Relief Host (max 1 per side per war, requires muster funds & non-bankrupt crown)
      const sideWaves = isDefSide ? war.defenderWavesSpawned || 0 : war.attackerWavesSpawned || 0;
      const isRealmBankrupt = Boolean(realm?.budget && realm.budget.bankruptcyUntilYear > w.currentYear);
      const availGold = realm?.treasury ?? leader.treasury ?? 0;
      const musterCost = 65;

      if (
        friendlyArmies.length === 0 &&
        sideWaves < 1 &&
        (war.monthsActive || 0) < 20 &&
        !isRealmBankrupt &&
        availGold >= musterCost
      ) {
        if (realm?.treasury !== undefined) {
          realm.treasury = Math.max(0, Math.round((realm.treasury - musterCost) * 10) / 10);
          recordRealmBudgetExtra(realm, w, 'militaryCapex', musterCost);
        } else {
          leader.treasury = Math.max(0, Math.round(((leader.treasury || 0) - musterCost) * 10) / 10);
        }
        if (isDefSide) {
          war.defenderWavesSpawned = sideWaves + 1;
        } else {
          war.attackerWavesSpawned = sideWaves + 1;
        }
        war.wavesSpawned = (war.wavesSpawned || 0) + 1;

        const capBurg = w.burgs?.find((b) => b.id === realm?.capitalBurgId || (b.stateId === friendlyRealmId && b.isCapital));
        const capHolding = capBurg
          ? w.holdings?.find((h) => h.id === `holding_${capBurg.id}` || h.id === capBurg.id)
          : undefined;
        // Prefer rallying from an unoccupied friendly holding/province
        const safeProv =
          (capHolding && !capHolding.occupiedByRealmId ? w.provinces?.find((p) => p.id === capHolding.provinceId) : undefined) ||
          w.provinces?.find((p) => p.realmId === friendlyRealmId);
        const startX = capBurg && !capHolding?.occupiedByRealmId ? capBurg.x : safeProv?.capitalX ?? targetPos.x;
        const startY = capBurg && !capHolding?.occupiedByRealmId ? capBurg.y : safeProv?.capitalY ?? targetPos.y;
        const reliefPath = computeArmyMarchPath(startX, startY, targetPos.x, targetPos.y, w);
        const cmd = ArmyCommandEngine.pickDefaultCommander(leader, friendlyRealmId, w);
        const standing = calculateCharacterFeudalStanding(leader, w);
        const strength = Math.max(70, Math.round((standing.menAtArms + standing.demesneLevies * 0.55) * 0.78));
        w.armies = w.armies || [];
        w.armies.push({
          id: generateUniqueId('army_relief'),
          warId: war.id,
          realmId: friendlyRealmId,
          commanderId: cmd.id,
          commanderName: `${getCharacterRankTitle(cmd, w)} ${cmd.name} (Relief Host)`,
          attackerId: friendlyLeaderId,
          defenderId: enemyLeaderId,
          targetHoldingId: targetH.id,
          regiments: buildArmyRegiments(cmd, strength, w, friendlyRealmId),
          startX,
          startY,
          targetX: targetPos.x,
          targetY: targetPos.y,
          waypoints: reliefPath.waypoints,
          totalMarchCost: reliefPath.totalMarchCost,
          progress: 0,
          strength,
          speed: reliefPath.speed,
          color: realm?.color || (isDefSide ? '#2563eb' : '#dc2626'),
          isDefender: isDefSide,
          orderType: reliefOrderType,
          tactic: pickSmartBattleTactic(undefined, safeProv?.terrain || 'Plains', isDefSide, cmd),
        });
      }
    };

    const warsSnapshot = [...w.activeWars];
    for (const war of warsSnapshot) {
      war.monthsActive = (war.monthsActive || 0) + delta;

      // Auto-conclude stagnant wars (>= 36 months with low battle progress) so wars never stay stuck Ongoing
      const warExt = war as typeof war & { lastBattleCount?: number; stagnantMonths?: number };
      if ((war.battlesFought || 0) > (warExt.lastBattleCount || 0)) {
        warExt.lastBattleCount = war.battlesFought || 0;
        warExt.stagnantMonths = 0;
      } else {
        warExt.stagnantMonths = (warExt.stagnantMonths || 0) + delta;
      }
      if ((war.monthsActive || 0) >= 60 || ((warExt.stagnantMonths || 0) >= 36 && Math.abs(war.warScore || 0) < 35)) {
        ClaimAndWarEngine.resolveWarPeace(
          war.id,
          (war.warScore || 0) >= 35 ? 'attacker_win' : (war.warScore || 0) <= -35 ? 'defender_win' : 'white_peace',
          w
        );
        continue;
      }

      // 0. Reconcile Realm Existence & Dead Rulers so mid-war succession never orphans a conflict
      const atkRealm = w.realms.find((r) => r.id === war.attackerRealmId);
      const defRealm = w.realms.find((r) => r.id === war.defenderRealmId);
      if (!atkRealm || !defRealm) {
        ClaimAndWarEngine.resolveWarPeace(
          war.id,
          !defRealm ? 'attacker_win' : !atkRealm ? 'defender_win' : 'white_peace',
          w
        );
        continue;
      }

      const prevAtkLeaderId = war.attackerLeaderId;
      const prevDefLeaderId = war.defenderLeaderId;
      const atkLeaderLiving = w.characters.find((c) => c.id === war.attackerLeaderId && c.isAlive !== false);
      const defLeaderLiving = w.characters.find((c) => c.id === war.defenderLeaderId && c.isAlive !== false);
      if (!atkLeaderLiving && atkRealm.rulerId) {
        const successor = w.characters.find((c) => c.id === atkRealm.rulerId && c.isAlive !== false);
        if (successor) war.attackerLeaderId = successor.id;
      }
      if (!defLeaderLiving && defRealm.rulerId) {
        const successor = w.characters.find((c) => c.id === defRealm.rulerId && c.isAlive !== false);
        if (successor) war.defenderLeaderId = successor.id;
      }
      if (war.attackerLeaderId !== prevAtkLeaderId || war.defenderLeaderId !== prevDefLeaderId) {
        for (const army of w.armies || []) {
          if (army.warId !== war.id) continue;
          if (!army.isDefender && army.attackerId === prevAtkLeaderId) army.attackerId = war.attackerLeaderId;
          if (army.isDefender && army.attackerId === prevDefLeaderId) army.attackerId = war.defenderLeaderId;
          if (!army.isDefender && army.defenderId === prevDefLeaderId) army.defenderId = war.defenderLeaderId;
          if (army.isDefender && army.defenderId === prevAtkLeaderId) army.defenderId = war.attackerLeaderId;
        }
        for (const s of w.activeSieges || []) {
          if (s.defenderLeaderId === prevDefLeaderId) s.defenderLeaderId = war.defenderLeaderId;
        }
      }

      // Check if either realm has collapsed to 0 holdings (full conquest / annihilation)
      const atkHoldingsCount = (w.holdings || []).filter((h) => {
        const owner = w.characters.find((c) => c.id === h.ownerId);
        return (owner?.realmId || w.counties?.find((ct) => ct.id === h.provinceId)?.realmId) === war.attackerRealmId;
      }).length;
      const defHoldingsCount = (w.holdings || []).filter((h) => {
        const owner = w.characters.find((c) => c.id === h.ownerId);
        return (owner?.realmId || w.counties?.find((ct) => ct.id === h.provinceId)?.realmId) === war.defenderRealmId;
      }).length;
      if (defHoldingsCount === 0) {
        ClaimAndWarEngine.resolveWarPeace(war.id, 'attacker_win', w);
        continue;
      }
      if (atkHoldingsCount === 0) {
        ClaimAndWarEngine.resolveWarPeace(war.id, 'defender_win', w);
        continue;
      }

      // 1. Actively dispatch siege relief & liberation forces (targeting active sieges + occupied holdings)
      const defOccupied = (w.holdings || []).filter((h) => {
        if (!h.occupiedByRealmId) return false;
        const owner = w.characters.find((c) => c.id === h.ownerId);
        const oRealm = owner?.realmId || w.counties?.find((ct) => ct.id === h.provinceId)?.realmId;
        return oRealm === war.defenderRealmId && h.occupiedByRealmId !== war.defenderRealmId;
      });
      const atkOccupied = (w.holdings || []).filter((h) => {
        if (!h.occupiedByRealmId) return false;
        const owner = w.characters.find((c) => c.id === h.ownerId);
        const oRealm = owner?.realmId || w.counties?.find((ct) => ct.id === h.provinceId)?.realmId;
        return oRealm === war.attackerRealmId && h.occupiedByRealmId !== war.attackerRealmId;
      });
      const defBesieged = (w.activeSieges || [])
        .map((s) => w.holdings?.find((h) => h.id === s.holdingId))
        .filter((h): h is Holding => {
          if (!h || h.occupiedByRealmId) return false;
          const owner = w.characters.find((c) => c.id === h.ownerId);
          const oRealm = owner?.realmId || w.counties?.find((ct) => ct.id === h.provinceId)?.realmId;
          return oRealm === war.defenderRealmId;
        });
      const atkBesieged = (w.activeSieges || [])
        .map((s) => w.holdings?.find((h) => h.id === s.holdingId))
        .filter((h): h is Holding => {
          if (!h || h.occupiedByRealmId) return false;
          const owner = w.characters.find((c) => c.id === h.ownerId);
          const oRealm = owner?.realmId || w.counties?.find((ct) => ct.id === h.provinceId)?.realmId;
          return oRealm === war.attackerRealmId;
        });

      const defReliefTargets = [...defBesieged, ...defOccupied];
      const atkReliefTargets = [...atkBesieged, ...atkOccupied];

      if (defReliefTargets.length > 0) {
        dispatchOrRetaskLiberation(war, war.defenderRealmId, war.defenderLeaderId, war.attackerLeaderId, true, defReliefTargets);
      }
      if (atkReliefTargets.length > 0) {
        dispatchOrRetaskLiberation(war, war.attackerRealmId, war.attackerLeaderId, war.defenderLeaderId, false, atkReliefTargets);
      }

      // 2. Accumulate War Exhaustion (0..100) from duration, occupations, battles & bankruptcy
      const atkBankrupt = Boolean(atkRealm.budget && atkRealm.budget.bankruptcyUntilYear > w.currentYear);
      const defBankrupt = Boolean(defRealm.budget && defRealm.budget.bankruptcyUntilYear > w.currentYear);
      const atkOccRatio = atkOccupied.length / Math.max(1, atkHoldingsCount);
      const defOccRatio = defOccupied.length / Math.max(1, defHoldingsCount);

      const atkExhGain = (2.4 + atkOccRatio * 8.0 + (atkBankrupt ? 4.5 : 0) + (war.battlesFought || 0) * 0.22) * delta;
      const defExhGain = (2.2 + defOccRatio * 8.5 + (defBankrupt ? 4.5 : 0) + (war.battlesFought || 0) * 0.22) * delta;
      war.attackerExhaustion = Math.min(100, Math.round(((war.attackerExhaustion || 0) + atkExhGain) * 10) / 10);
      war.defenderExhaustion = Math.min(100, Math.round(((war.defenderExhaustion || 0) + defExhGain) * 10) / 10);
      adjustRealmWarExhaustion(atkRealm.id, atkExhGain * 0.55, w);
      adjustRealmWarExhaustion(defRealm.id, defExhGain * 0.55, w);

      const warArmies = (w.armies || []).filter((a) => a.warId === war.id && !a.isReturning);
      const warSieges = (w.activeSieges || []).filter(
        (s) =>
          (war.targetHoldingIds || []).includes(s.holdingId) ||
          warArmies.some((a) => s.besiegerArmyId === a.id)
      );

      // 3. Decisive & Proactive AI Peace Convergence (eliminates endless wars)
      if (war.warScore >= 100) {
        ClaimAndWarEngine.resolveWarPeace(war.id, 'attacker_win', w);
        continue;
      }
      if (war.warScore <= -100) {
        ClaimAndWarEngine.resolveWarPeace(war.id, 'defender_win', w);
        continue;
      }

      const atkActiveField = warArmies.filter((a) => !a.isDefender);
      const defActiveField = warArmies.filter((a) => a.isDefender);
      const isDomesticConflict =
        war.attackerRealmId === war.defenderRealmId ||
        war.warType === 'popular_revolt' ||
        war.warType === 'republic_charter';
      const effectiveAtkExh = isDomesticConflict
        ? war.attackerExhaustion || 0
        : Math.max(war.attackerExhaustion || 0, atkRealm.warExhaustion || 0);
      const effectiveDefExh = isDomesticConflict
        ? war.defenderExhaustion || 0
        : Math.max(war.defenderExhaustion || 0, defRealm.warExhaustion || 0);
      if ((war.monthsActive || 0) >= 6 && war.warScore >= 62 && (effectiveDefExh >= 40 || defActiveField.length === 0)) {
        ClaimAndWarEngine.resolveWarPeace(war.id, 'attacker_win', w);
        continue;
      }
      if ((war.monthsActive || 0) >= 6 && war.warScore <= -62 && (effectiveAtkExh >= 40 || atkActiveField.length === 0)) {
        ClaimAndWarEngine.resolveWarPeace(war.id, 'defender_win', w);
        continue;
      }

      if (
        (war.monthsActive || 0) >= 24 ||
        (isDomesticConflict && (war.monthsActive || 0) >= 36 && Math.abs(war.warScore || 0) <= 25) ||
        ((war.monthsActive || 0) >= 4 &&
          ((effectiveAtkExh >= 88 && effectiveDefExh >= 72) ||
            (effectiveAtkExh >= 95 && war.warScore < 20) ||
            (effectiveDefExh >= 95 && war.warScore > -20)))
      ) {
        const outcome =
          war.warScore >= 18
            ? 'attacker_win'
            : war.warScore <= -18 ||
              (isDomesticConflict && ((war.battlesFought || 0) === 0 || atkActiveField.length === 0))
            ? 'defender_win'
            : 'white_peace';
        ClaimAndWarEngine.resolveWarPeace(war.id, outcome, w);
        continue;
      }

      if (warArmies.length === 0 && warSieges.length === 0) {
        const isDomesticRevolt = war.warType === 'popular_revolt' || war.warType === 'republic_charter';
        if (war.warScore >= 48) {
          ClaimAndWarEngine.resolveWarPeace(war.id, 'attacker_win', w);
        } else if (war.warScore <= -48) {
          ClaimAndWarEngine.resolveWarPeace(war.id, 'defender_win', w);
        } else if (isDomesticRevolt && (war.monthsActive || 0) >= 4) {
          // Rebel armies dispersed or crushed with no remaining field host -> require sustained victory for secession
          const outcome = (war.battlesFought || 0) >= 2 && war.warScore >= 40 ? 'attacker_win' : 'defender_win';
          ClaimAndWarEngine.resolveWarPeace(war.id, outcome, w);
        } else if ((war.monthsActive || 0) >= 10 || (war.attackerWavesSpawned || 0) >= 1 || (war.wavesSpawned || 0) >= 1) {
          const outcome =
            war.warScore >= 20 ? 'attacker_win' : war.warScore <= -20 ? 'defender_win' : 'white_peace';
          ClaimAndWarEngine.resolveWarPeace(war.id, outcome, w);
        } else {
          const atkLeader = w.characters.find((c) => c.id === war.attackerLeaderId && c.isAlive !== false);
          const defLeader = w.characters.find((c) => c.id === war.defenderLeaderId && c.isAlive !== false);
          const targetHId = war.targetHoldingIds?.[0];
          const targetH = w.holdings?.find((h) => h.id === targetHId);
          const waveTreasury = atkRealm.treasury ?? atkLeader?.treasury ?? 0;
          if (atkLeader && defLeader && targetH && !atkBankrupt && waveTreasury >= 180) {
            if (atkRealm.treasury !== undefined) {
              atkRealm.treasury = Math.max(0, Math.round((atkRealm.treasury - 140) * 10) / 10);
              recordRealmBudgetExtra(atkRealm, w, 'militaryCapex', 140);
            } else {
              atkLeader.treasury = Math.max(0, (atkLeader.treasury || 0) - 140);
            }
            war.attackerWavesSpawned = (war.attackerWavesSpawned || 0) + 1;
            war.wavesSpawned = (war.wavesSpawned || 0) + 1;
            const atkProv = w.provinces?.find((p) => p.id === atkLeader.provinceId || p.realmId === atkLeader.realmId);
            const atkBurg = w.burgs?.find((b) => b.id === atkRealm.capitalBurgId || b.ownerId === atkLeader.id);
            const defBurg = w.burgs?.find((b) => `holding_${b.id}` === targetH.id || b.id === targetH.id);
            const defProv = w.provinces?.find((p) => p.id === targetH.provinceId);
            const startX = atkBurg?.x ?? atkProv?.capitalX ?? 400;
            const startY = atkBurg?.y ?? atkProv?.capitalY ?? 300;
            const targetX = defBurg?.x ?? defProv?.capitalX ?? 500;
            const targetY = defBurg?.y ?? defProv?.capitalY ?? 350;
            const marchPath = computeArmyMarchPath(startX, startY, targetX, targetY, w);
            const waveCmd = ArmyCommandEngine.pickDefaultCommander(atkLeader, atkLeader.realmId, w);
            const standing = calculateCharacterFeudalStanding(atkLeader, w);
            const strength = Math.max(80, Math.round((standing.menAtArms + standing.demesneLevies * 0.65) * 0.85));
            w.armies = w.armies || [];
            w.armies.push({
              id: generateUniqueId('army_wave'),
              warId: war.id,
              realmId: atkLeader.realmId,
              commanderId: waveCmd.id,
              commanderName: `${getCharacterRankTitle(waveCmd, w)} ${waveCmd.name}`,
              attackerId: atkLeader.id,
              defenderId: defLeader.id,
              targetHoldingId: targetH.id,
              regiments: buildArmyRegiments(waveCmd, strength, w, atkLeader.realmId),
              startX,
              startY,
              targetX,
              targetY,
              waypoints: marchPath.waypoints,
              totalMarchCost: marchPath.totalMarchCost,
              progress: 0,
              strength,
              speed: marchPath.speed,
              color: atkRealm.color || '#dc2626',
              isDefender: false,
              tactic: pickSmartBattleTactic(undefined, defProv?.terrain || 'Plains', false, waveCmd),
            });
          } else {
            const outcome =
              war.warScore >= 20 ? 'attacker_win' : war.warScore <= -20 ? 'defender_win' : 'white_peace';
            ClaimAndWarEngine.resolveWarPeace(war.id, outcome, w);
          }
        }
      }
    }
  }

  /**
   * Computes and applies protracted-campaign logistics constraints for invading armies
   * once their active war exceeds 7 months. Returns modifiers used by the march/supply loop.
   */
  static applyInvaderLogisticsConstraints(
    army: NonNullable<WorldState['armies']>[number],
    w: WorldState,
    stepMult: number = 1
  ): {
    isOverextended: boolean;
    monthsOver: number;
    logisticsStrain: number;
    supplyLimitMult: number;
    marchSpeedMult: number;
    rationReplenishMult: number;
    rationDrainMult: number;
    upkeepCost: number;
    arrearsTriggered: boolean;
    campLosses: number;
  } {
    const armyWar = army.warId ? (w.activeWars || []).find((aw) => aw.id === army.warId) : undefined;
    const monthsActive = armyWar?.monthsActive || 0;
    const isOverextended = Boolean(armyWar && monthsActive > 7 && !army.isDefender && !army.isReturning);
    if (!isOverextended) {
      army.logisticsStrain = 0;
      return {
        isOverextended: false,
        monthsOver: 0,
        logisticsStrain: 0,
        supplyLimitMult: 1.0,
        marchSpeedMult: 1.0,
        rationReplenishMult: 1.0,
        rationDrainMult: 1.0,
        upkeepCost: 0,
        arrearsTriggered: false,
        campLosses: 0,
      };
    }

    const monthsOver = Math.max(1, monthsActive - 7);
    const overextension = Math.min(3.0, monthsOver / 6);
    const logisticsStrain = Math.min(1, Math.round((monthsOver / 18) * 100) / 100);
    army.logisticsStrain = logisticsStrain;

    const supplyLimitMult = Math.max(0.5, 0.85 - overextension * 0.12);
    const marchSpeedMult = Math.max(0.65, 1.0 - logisticsStrain * 0.3);
    const rationReplenishMult = 0.5;
    const rationDrainMult = 1.25 + overextension * 0.25;

    // Extended supply-train upkeep billed to the invading realm's treasury
    const upkeepCost = Math.max(
      1,
      Math.round((army.strength || 0) * 0.008 * (1 + overextension * 0.5) * stepMult)
    );
    const invRealm = w.realms?.find((r) => r.id === army.realmId);
    let arrearsTriggered = false;
    if (invRealm && invRealm.treasury !== undefined) {
      if ((invRealm.treasury || 0) >= upkeepCost) {
        invRealm.treasury = Math.round(((invRealm.treasury || 0) - upkeepCost) * 10) / 10;
        recordRealmBudgetExtra(invRealm, w, 'militaryCapex', upkeepCost);
      } else {
        const paid = Math.max(0, Math.round((invRealm.treasury || 0) * 10) / 10);
        invRealm.treasury = 0;
        if (paid > 0) recordRealmBudgetExtra(invRealm, w, 'militaryCapex', paid);
        arrearsTriggered = true;
      }
    }

    // Camp sickness, desertion, and morale drag from prolonged foreign campaigning
    const baseLossRate = (0.01 + overextension * 0.006 + (w.currentSeason === 'Winter' ? 0.012 : 0)) * stepMult;
    const arrearsLossRate = arrearsTriggered ? 0.025 * stepMult : 0;
    const totalLossRate = Math.min(0.18, baseLossRate + arrearsLossRate);
    const prevStrength = Math.max(1, army.strength || 0);
    const campLosses = Math.max(0, Math.min(prevStrength - 20, Math.round(prevStrength * totalLossRate)));
    if (campLosses > 0) {
      army.strength = Math.max(20, prevStrength - campLosses);
    }
    const moraleDecay = Math.round((2 + overextension * 1.2 + (arrearsTriggered ? 5 : 0)) * stepMult);
    const sRatio = Math.max(0.05, (army.strength || 0) / prevStrength);
    if (army.regiments) {
      for (const reg of army.regiments) {
        if (campLosses > 0) reg.count = Math.max(1, Math.round(reg.count * sRatio));
        reg.morale = Math.max(10, reg.morale - moraleDecay);
      }
    }

    if (armyWar && !(armyWar as any).logisticsStrainLogged) {
      (armyWar as any).logisticsStrainLogged = true;
      if (!w.history) w.history = [];
      w.history.push({
        id: generateUniqueId('hist_log_strain'),
        year: w.currentYear,
        title: 'Campaign Logistics Strained',
        category: 'War & Conquest',
        description: `With the war stretching past seven months, ${army.commanderName || 'the invading host'} faces overextended supply wagons, rising upkeep, camp sickness, and slower marches.`,
        realmId: army.realmId,
        primaryActorId: army.commanderId,
        meta: { warId: armyWar.id, monthsActive, logisticsStrain },
      });
    }

    return {
      isOverextended: true,
      monthsOver,
      logisticsStrain,
      supplyLimitMult,
      marchSpeedMult,
      rationReplenishMult,
      rationDrainMult,
      upkeepCost,
      arrearsTriggered,
      campLosses,
    };
  }

  static stepArmies(w: WorldState, monthsDelta: number = 1) {
    sanitizeWarsArmiesAndOccupations(w);
    for (const war of w.activeWars || []) {
      war.blockadedBurgIds = [];
    }
    if (!w.armies || w.armies.length === 0) return;
    const stepMult = Math.max(1, monthsDelta);

    const routeArmyHome = (a: (typeof w.armies)[number], remainRatio: number) => {
      a.strength = Math.max(25, Math.round(a.strength * remainRatio));
      if (a.regiments) {
        for (const reg of a.regiments) {
          reg.count = Math.max(1, Math.round(reg.count * remainRatio));
          reg.morale = Math.max(15, Math.round(reg.morale * 0.65));
        }
      }
      reverseArmyWaypoints(a);
      a.isReturning = true;
      a.progress = 0;
    };

    for (let i = w.armies.length - 1; i >= 0; i--) {
      const army: Army | undefined = w.armies[i];
      if (!army) continue;

      // Lazily populate road/terrain/port waypoints if missing on legacy army
      if (!army.waypoints || army.waypoints.length < 2) {
        const path = computeArmyMarchPath(army.startX, army.startY, army.targetX, army.targetY, w);
        army.waypoints = path.waypoints;
        army.totalMarchCost = path.totalMarchCost;
        army.speed = path.speed;
        army.embarkationPortId = path.embarkationPortId;
        army.embarkationPortName = path.embarkationPortName;
        army.destinationPortId = path.destinationPortId;
        army.destinationPortName = path.destinationPortName;
        army.seaDistanceKm = path.seaDistanceKm;
      }

      army.prevProgress = army.progress;
      // Cap single-tick progress step so armies visibly march/sail rather than teleporting
      const maxTickAdvance = 0.22;

      // 1. Returning armies march home faster along reversed route and disband cleanly
      if (army.isReturning) {
        const retStep = Math.min(0.32, Math.max(0.14, (army.speed || 0.05) * 1.65) * stepMult);
        army.progress = Math.min(1.0, army.progress + retStep);
        const retPos = getArmyPositionAtProgress(army);
        army.isEmbarked = retPos.isSea;
        if (army.progress >= 1.0) {
          w.armies.splice(i, 1);
        }
        continue;
      }

      const activeSiegeIdx = (w.activeSieges || []).findIndex(
        (s) => s.besiegerArmyId === army.id
      );
      const isBesieging = activeSiegeIdx !== -1;

      if (!isBesieging) {
        const speedDrag = Math.max(0.65, 1.0 - Math.max(0, Math.min(1, army.logisticsStrain || 0)) * 0.3);
        const desiredStep = Math.min(maxTickAdvance, (army.speed || 0.04) * speedDrag * stepMult);
        const candidateProgress = Math.min(1.0, army.progress + desiredStep);
        const candidatePos = getArmyPositionAtProgress(army, candidateProgress);

        // Army Maintenance & Bankruptcy Morale Cap
        const armyRealm = w.realms?.find((r) => r.id === army.realmId);
        if (armyRealm?.budget) {
          const maintRate = armyRealm.budget.armyMaintenanceRate ?? 1.0;
          const isBankrupt = armyRealm.budget.bankruptcyUntilYear > w.currentYear;
          const moraleCap = (50 + 50 * maintRate) * (isBankrupt ? 0.5 : 1.0);
          if (army.regiments) {
            for (const reg of army.regiments) {
              reg.morale = Math.min(moraleCap, reg.morale);
            }
          }
        }

        // Port Embarkation & Ship Charter Gate: entering sea waypoints requires paying ship charter fee
        if (candidatePos.isSea && !army.shipCharterPaid) {
          const embarkBurg = army.embarkationPortId
            ? w.burgs?.find((b) => b.id === army.embarkationPortId)
            : undefined;
          const charter = calculateNavalCharterCost(
            army.strength,
            army.seaDistanceKm || 220,
            embarkBurg,
            w
          );
          army.shipCharterCost = charter.charterGold;
          army.shipsChartered = charter.shipsRequired;

          const sponsor = w.characters?.find(
            (c) => c.id === army.attackerId || c.id === army.commanderId
          );
          const sponsorRealm = w.realms?.find(
            (r) => r.id === (army.realmId || sponsor?.realmId)
          );
          const useCrownFisc = Boolean(sponsorRealm && sponsorRealm.treasury !== undefined);
          const sponsorGold = Math.max(0, useCrownFisc ? (sponsorRealm!.treasury || 0) : (sponsor?.treasury || 0));
          const realmMonarch = sponsorRealm?.rulerId ? w.characters?.find((c) => c.id === sponsorRealm.rulerId && c.isAlive) : sponsor;
          const realmCapacity = realmMonarch ? calculateCharacterFeudalStanding(realmMonarch, w).totalLevies : army.strength;
          const shouldConsolidateAtPort =
            !army.isPlayerControlled &&
            !army.isSiegeDetachment &&
            (army.consolidationMonths || 0) < 3 &&
            ((useCrownFisc && sponsorGold < charter.charterGold + 120) ||
              (army.strength < realmCapacity * 0.65 && (army.consolidationMonths || 0) < 3));

          if (shouldConsolidateAtPort) {
            army.stagedAtPortBurgId = army.embarkationPortId || 'port';
            army.consolidationMonths = (army.consolidationMonths || 0) + stepMult;
            army.awaitingShipFunds = true;
            army.isEmbarked = false;
          } else if ((useCrownFisc ? sponsorRealm : sponsor) && sponsorGold >= charter.charterGold) {
            if (useCrownFisc && sponsorRealm) {
              sponsorRealm.treasury = Math.round((sponsorGold - charter.charterGold) * 10) / 10;
              recordRealmBudgetExtra(sponsorRealm, w, 'fleetCharter', charter.charterGold);
            } else if (sponsor) {
              sponsor.treasury = Math.round((sponsorGold - charter.charterGold) * 10) / 10;
            }
            army.shipCharterPaid = true;
            army.awaitingShipFunds = false;
            army.stagedAtPortBurgId = undefined;
            army.progress = candidateProgress;
            army.isEmbarked = true;
          } else if ((useCrownFisc ? sponsorRealm : sponsor) && !army.isPlayerControlled && sponsorGold >= charter.charterGold * 0.35) {
            // AI lords pay what they can scrape together at port so AI wars don't permanently stall
            if (useCrownFisc && sponsorRealm) {
              const nextTreasury = Math.max(0, Math.round((sponsorGold - charter.charterGold * 0.5) * 10) / 10);
              const paidCharter = Math.round((sponsorGold - nextTreasury) * 10) / 10;
              sponsorRealm.treasury = nextTreasury;
              recordRealmBudgetExtra(sponsorRealm, w, 'fleetCharter', paidCharter);
            } else if (sponsor) {
              sponsor.treasury = Math.max(0, Math.round((sponsorGold - charter.charterGold * 0.5) * 10) / 10);
            }
            army.shipCharterPaid = true;
            army.awaitingShipFunds = false;
            army.stagedAtPortBurgId = undefined;
            army.progress = candidateProgress;
            army.isEmbarked = true;
          } else if (!army.isPlayerControlled && (army.consolidationMonths || 0) >= 4) {
            // Abort unaffordable overseas crossing after 4 months instead of parking at port forever
            if (army.progress <= 0.15) {
              w.armies.splice(i, 1);
            } else {
              routeArmyHome(army, 0.95);
            }
            continue;
          } else {
            // Halt visibly at the embarkation port awaiting ship charter funds
            army.stagedAtPortBurgId = army.embarkationPortId || 'port';
            army.consolidationMonths = (army.consolidationMonths || 0) + stepMult;
            army.awaitingShipFunds = true;
            army.isEmbarked = false;
          }
        } else {
          army.awaitingShipFunds = false;
          army.progress = candidateProgress;
          army.isEmbarked = candidatePos.isSea;
        }
      } else {
        army.progress = 1.0;
        army.isEmbarked = false;
      }

      const pos = getArmyPositionAtProgress(army);
      const currentX = pos.x;
      const currentY = pos.y;

      // 2. Terrain & Supply-limit attrition + Supply Corridors & Forced Foraging
      let nearestProv = w.provinces?.[0];
      let minD = Infinity;
      for (const prov of w.provinces || []) {
        const d = Math.hypot(prov.capitalX - currentX, prov.capitalY - currentY);
        if (d < minD) {
          minD = d;
          nearestProv = prov;
        }
      }

      const invLog = ClaimAndWarEngine.applyInvaderLogisticsConstraints(army, w, stepMult);

      if (army.rationsMonths === undefined) army.rationsMonths = 4;
      const hasSupplyCorridor = traceArmySupplyCorridor(army, w);
      army.hasSupplyCorridor = hasSupplyCorridor;
      if (hasSupplyCorridor || army.isEmbarked) {
        army.rationsMonths = Math.min(
          4,
          Math.round((army.rationsMonths + 0.75 * invLog.rationReplenishMult * stepMult) * 10) / 10
        );
      } else {
        army.rationsMonths = Math.max(
          0,
          Math.round((army.rationsMonths - stepMult * invLog.rationDrainMult) * 10) / 10
        );
      }

      const nearestCounty = nearestProv ? w.counties?.find((ct) => ct.id === nearestProv!.id) : undefined;
      const provPop = nearestCounty ? computeCountyPopulation(nearestCounty, w).totalPop : 12000;
      let supplyLimit = Math.max(2500, Math.round(3500 + provPop * 0.06));
      if (pos.isRoad) supplyLimit *= 1.25;
      if (w.currentSeason === 'Winter') supplyLimit *= 0.45;
      if (pos.terrainLabel === 'Mountains' || nearestProv?.terrain === 'Mountains') supplyLimit *= 0.6;
      else if (pos.terrainLabel === 'Wetland') supplyLimit *= 0.72;
      supplyLimit *= invLog.supplyLimitMult;

      const isForagingStarved = !hasSupplyCorridor && !army.isEmbarked && army.rationsMonths <= 0;
      if (isForagingStarved) {
        // Forced foraging spares troops half the starvation losses at severe local devastation & morale cost
        const forageDesertion = Math.max(5, Math.round(army.strength * 0.03 * stepMult));
        const prevS = Math.max(1, army.strength);
        army.strength = Math.max(20, army.strength - forageDesertion);
        const fRatio = army.strength / prevS;
        if (army.regiments) {
          for (const reg of army.regiments) {
            reg.count = Math.max(1, Math.round(reg.count * fRatio));
            reg.morale = Math.max(10, reg.morale - 4 * stepMult);
          }
        }
        const forageBurg = (w.burgs || []).find(
          (b) =>
            Math.hypot(b.x - currentX, b.y - currentY) <= 120 &&
            !(b.stateId === army.realmId && b.isCapital)
        );
        if (forageBurg && (forageBurg.devastation || 0) < 55) {
          const prevDev = forageBurg.devastation || 0;
          forageBurg.devastation = Math.min(55, Math.round((prevDev + 2) * 10) / 10);
          forageBurg.unrest = Math.min(100, (forageBurg.unrest || 0) + 4);
          if ((w.month || 1) % 3 === 1 || prevDev < 20) {
            if (!w.history) w.history = [];
            w.history.push({
              id: generateUniqueId('hist_forage_dev'),
              year: w.currentYear,
              title: `Foraging Ravages ${forageBurg.name}`,
              category: 'War & Conquest',
              description: `Cut off from supply wagons, ${army.commanderName || 'a marching host'} forcibly foraged around ${forageBurg.name} (+2% devastation, +4 unrest).`,
              realmId: forageBurg.stateId,
              primaryActorId: army.commanderId,
              meta: { burgId: forageBurg.id, causeKind: 'forced_foraging' },
            });
          }
        }
      }

      if (army.strength > supplyLimit) {
        const excess = army.strength - supplyLimit;
        const stepCmd = w.characters.find((c) => c.id === army.commanderId && c.isAlive !== false);
        const stepHealth = getHealthCombatEffects(stepCmd);
        const fatigueMult = (stepHealth.doubleFatigue ? 1.5 : 1.0) * (isForagingStarved ? 0.5 : 1.0);
        const casualties = Math.round(excess * 0.06 * fatigueMult);
        const prevStrength = Math.max(1, army.strength);
        army.strength = Math.max(20, army.strength - casualties);
        const ratio = army.strength / prevStrength;

        if (army.regiments) {
          for (const reg of army.regiments) {
            reg.count = Math.max(1, Math.round(reg.count * ratio));
            reg.morale = Math.max(10, reg.morale - Math.round(6 * fatigueMult));
          }
        }
        if (stepCmd && stepHealth.doubleFatigue && w.currentSeason === 'Winter' && worldRand(w, 'army_march', stepCmd.id, 'winter_collapse') < stepHealth.weatherCollapseRisk) {
          stepCmd.stress = Math.min(300, (stepCmd.stress || 0) + 30);
        }
      }

      if (army.isEvading && army.progress >= 0.85) {
        army.isEvading = false;
        army.orderType = 'auto';
      }

      // 2A. Naval Port Blockades: embarked fleets patrolling near enemy coastal ports project a sea blockade
      if ((army.isEmbarked || pos.isSea) && army.warId) {
        const patrolWar = (w.activeWars || []).find((war) => war.id === army.warId);
        if (patrolWar) {
          const armySideAtk = army.realmId === patrolWar.attackerRealmId || (patrolWar.attackerAlliedRealmIds || []).includes(army.realmId || '');
          const enemyRealms = new Set<string>(
            armySideAtk
              ? [patrolWar.defenderRealmId, ...(patrolWar.defenderAlliedRealmIds || [])]
              : [patrolWar.attackerRealmId, ...(patrolWar.attackerAlliedRealmIds || [])]
          );
          for (const b of w.burgs || []) {
            if (!enemyRealms.has(b.stateId)) continue;
            if (b.type !== 'Trade Port' && b.type !== 'Fishing Port' && b.tier !== 'port') continue;
            const seawallLvl = b.buildingSlots?.tp_seawall?.level || 0;
            if (seawallLvl >= 2 && army.strength < 450) continue;
            if (Math.hypot(b.x - currentX, b.y - currentY) <= 95) {
              if (!patrolWar.blockadedBurgIds) patrolWar.blockadedBurgIds = [];
              if (!patrolWar.blockadedBurgIds.includes(b.id)) {
                patrolWar.blockadedBurgIds.push(b.id);
              }
            }
          }
        }
      }

      // 2B. Dynamic Land & Naval Interception (Strength Ratio Check, Evasion vs Last Stand, Siege Sally-Forth & Naval Combat)
      const opposing: Army | undefined = army.isEvading
        ? undefined
        : w.armies.find((other) => {
        if (!other || other.id === army.id || other.isReturning || other.isEvading) return false;
        if (army.warId && other.warId && army.warId !== other.warId) return false;
        const sameWar =
          (army.warId && other.warId === army.warId) ||
          (!army.warId && !other.warId && army.targetHoldingId && army.targetHoldingId === other.targetHoldingId);
        if (!sameWar) return false;
        if (Boolean(army.isDefender) === Boolean(other.isDefender)) return false;
        if (army.attackerId && other.attackerId && army.attackerId === other.attackerId) return false;
        if (army.realmId && other.realmId) {
          const warMeta = army.warId ? (w.activeWars || []).find((wr) => wr.id === army.warId) : undefined;
          const isCivilWarClash = Boolean(warMeta && warMeta.attackerRealmId === warMeta.defenderRealmId);
          if (!isCivilWarClash) {
            if (army.realmId === other.realmId) return false;
            if (RealmDiplomacyEngine.areRealmsAllied(army.realmId, other.realmId, w)) return false;
            if (warMeta) {
              const atkTeam = new Set([warMeta.attackerRealmId, ...(warMeta.attackerAlliedRealmIds || [])]);
              const defTeam = new Set([warMeta.defenderRealmId, ...(warMeta.defenderAlliedRealmIds || [])]);
              if ((atkTeam.has(army.realmId) && atkTeam.has(other.realmId)) || (defTeam.has(army.realmId) && defTeam.has(other.realmId))) {
                return false;
              }
            }
          }
        }
        const oPos = getArmyPositionAtProgress(other);
        const dist = Math.hypot(oPos.x - currentX, oPos.y - currentY);
        const seaIntersect = (pos.isSea || army.isEmbarked) && (oPos.isSea || other.isEmbarked);
        if (seaIntersect) {
          return dist < 56;
        }
        return (
          dist < 44 ||
          (army.progress >= 0.92 &&
            other.progress >= 0.92 &&
            !pos.isSea &&
            !oPos.isSea &&
            (army.targetHoldingId === other.targetHoldingId || dist < 65))
        );
      });

      if (opposing) {
        const oPos = getArmyPositionAtProgress(opposing);
        const isNavalBattle = Boolean((pos.isSea || army.isEmbarked) && (oPos.isSea || opposing.isEmbarked));

        const atkSide: Army = army.isDefender ? opposing : army;
        const defSide: Army = army.isDefender ? army : opposing;
        const atkSideRealm = w.realms.find((r) => r.id === atkSide.realmId);
        const defSideRealm = w.realms.find((r) => r.id === defSide.realmId);
        const nominalAtkCmd = w.characters.find((c) => c.id === atkSide.commanderId && c.isAlive);
        const nominalDefCmd = w.characters.find((c) => c.id === defSide.commanderId && c.isAlive);
        const { effectiveCommander: atkCmd } = getActiveArmyCommander(nominalAtkCmd, atkSide.realmId, w);
        const { effectiveCommander: rawDefCmd } = getActiveArmyCommander(nominalDefCmd, defSide.realmId, w, atkCmd?.id);
        const defCmd = rawDefCmd && atkCmd && rawDefCmd.id === atkCmd.id ? undefined : rawDefCmd;

        if (
          (atkSide.attackerId && defSide.attackerId && atkSide.attackerId === defSide.attackerId) ||
          (atkCmd && defCmd && atkCmd.id === defCmd.id)
        ) {
          continue;
        }
        if (atkCmd) {
          atkSide.commanderId = atkCmd.id;
          atkSide.commanderName = atkCmd.name;
        }
        if (defCmd) {
          defSide.commanderId = defCmd.id;
          defSide.commanderName = defCmd.name;
        } else if (defSide.commanderId === atkCmd?.id || defSide.commanderName === atkSide.commanderName) {
          defSide.commanderId = undefined;
          defSide.commanderName = `${defSideRealm?.name || 'Defending'} Vanguard Captain`;
        }

        // Check if this clash is a Siege Relief Attack where the besieged garrison sallies forward!
        const atkBesiege = !isNavalBattle
          ? (w.activeSieges || []).find((s) => s.besiegerArmyId === atkSide.id && s.garrisonCount > 20)
          : undefined;
        const defBesiege =
          !atkBesiege && !isNavalBattle
            ? (w.activeSieges || []).find((s) => s.besiegerArmyId === defSide.id && s.garrisonCount > 20)
            : undefined;
        const activeSiege = atkBesiege || defBesiege;
        const sallyToDefSide = Boolean(atkBesiege);
        const sallyStrength = activeSiege ? Math.round(activeSiege.garrisonCount * 0.85) : 0;
        const garrisonSallied = sallyStrength > 0;
        const atkSally = !sallyToDefSide ? sallyStrength : 0;
        const defSally = sallyToDefSide ? sallyStrength : 0;

        // Calculate friendly combined nearby armies (within 65px) before deciding whether to fight or evade
        const sumNearbyStrength = (sideArmy: Army, isDef: boolean): number =>
          (w.armies || [])
            .filter(
              (a) =>
                !a.isReturning &&
                a.warId === sideArmy.warId &&
                Boolean(a.isDefender) === isDef &&
                Math.hypot(
                  getArmyPositionAtProgress(a).x - getArmyPositionAtProgress(sideArmy).x,
                  getArmyPositionAtProgress(a).y - getArmyPositionAtProgress(sideArmy).y
                ) <= 65
            )
            .reduce((sum, a) => sum + (a.strength || 0), 0);

        const atkCombined = sumNearbyStrength(atkSide, false) + atkSally;
        const defCombined = sumNearbyStrength(defSide, true) + defSally;

        // Logical Engagement Check: Outnumbered smaller army (< ~53% of enemy host, e.g. 500 vs 2000) evades UNLESS Last Stand / Desperate!
        const weakSide = atkCombined <= defCombined ? atkSide : defSide;
        const weakStrength = Math.min(atkCombined, defCombined);
        const strongStrength = Math.max(atkCombined, defCombined);
        const isSeriouslyOutnumbered = weakStrength * 2.4 < strongStrength;
        const clashWarMeta = atkSide.warId ? (w.activeWars || []).find((wr) => wr.id === atkSide.warId) : undefined;
        const isDesperateRevolt =
          clashWarMeta?.warType === 'popular_revolt' || clashWarMeta?.warType === 'republic_charter';

        let isLastStand = false;
        let shouldEvade = false;
        if (isDesperateRevolt) {
          isLastStand = isSeriouslyOutnumbered;
          shouldEvade = false;
        } else if (isSeriouslyOutnumbered) {
          const weakRealmId = weakSide.realmId;
          const weakHoldings = (w.holdings || []).filter((h) => {
            const hOwner = w.characters.find((c) => c.id === h.ownerId);
            return hOwner?.realmId === weakRealmId && (!h.occupiedByRealmId || h.occupiedByRealmId === weakRealmId);
          });
          const weakRealmObj = w.realms.find((r) => r.id === weakRealmId);
          const weakCapId = weakRealmObj?.capitalBurgId;
          const targetBurgMatch = w.burgs?.find(
            (b) => b.id === weakSide.targetHoldingId || `holding_${b.id}` === weakSide.targetHoldingId
          );
          const defendingCapital = Boolean(weakSide.isDefender && weakCapId && targetBurgMatch?.id === weakCapId);
          const lastBastionDesperate = weakHoldings.length <= 1 || (weakSide.isDefender && weakSide.progress >= 0.94 && weakHoldings.length <= 1);
          const isBesiegedLastStand = Boolean(
            activeSiege && activeSiege.besiegerArmyId === weakSide.id && activeSiege.monthsActive >= 4
          );

          if (defendingCapital || lastBastionDesperate || isBesiegedLastStand) {
            isLastStand = true;
          } else {
            shouldEvade = true;
          }
        }

        if (shouldEvade && !isNavalBattle) {
          // Smaller force refuses suicidal battle and retreats cleanly to an allied host or safest friendly stronghold
          const strongSide = weakSide === atkSide ? defSide : atkSide;
          const strongCur = getArmyPositionAtProgress(strongSide);
          const weakCur = getArmyPositionAtProgress(weakSide);
          const weakRealmId = weakSide.realmId;
          const alliedHost = (w.armies || []).find(
            (a) =>
              a.id !== weakSide.id &&
              !a.isReturning &&
              !a.isEvading &&
              a.warId === weakSide.warId &&
              Boolean(a.isDefender) === Boolean(weakSide.isDefender) &&
              a.strength > weakSide.strength
          );
          const friendlyUnoccupiedBurgs = (w.burgs || []).filter(
            (b) =>
              b.stateId === weakRealmId &&
              !w.holdings?.some(
                (h) =>
                  (h.id === `holding_${b.id}` || h.id === b.id) &&
                  h.occupiedByRealmId &&
                  h.occupiedByRealmId !== weakRealmId
              )
          );
          friendlyUnoccupiedBurgs.sort(
            (a, b) =>
              Math.hypot(b.x - strongCur.x, b.y - strongCur.y) -
              Math.hypot(a.x - strongCur.x, a.y - strongCur.y)
          );
          const fallbackBurg = friendlyUnoccupiedBurgs[0];
          const fallbackHolding = fallbackBurg
            ? w.holdings?.find((h) => h.id === `holding_${fallbackBurg.id}` || h.id === fallbackBurg.id)
            : undefined;
          const destX = alliedHost ? getArmyPositionAtProgress(alliedHost).x : fallbackBurg?.x ?? weakSide.startX;
          const destY = alliedHost ? getArmyPositionAtProgress(alliedHost).y : fallbackBurg?.y ?? weakSide.startY;
          const evadePath = computeArmyMarchPath(weakCur.x, weakCur.y, destX, destY, w);
          weakSide.startX = weakCur.x;
          weakSide.startY = weakCur.y;
          weakSide.targetX = destX;
          weakSide.targetY = destY;
          weakSide.waypoints = evadePath.waypoints;
          weakSide.totalMarchCost = evadePath.totalMarchCost;
          weakSide.speed = Math.max(0.08, (evadePath.speed || 0.05) * 1.35);
          weakSide.progress = 0.25;
          weakSide.orderType = 'evade';
          weakSide.isEvading = true;
          if (fallbackHolding) weakSide.targetHoldingId = fallbackHolding.id;
          if (weakSide.id === army.id) {
            continue;
          }
        } else {

        const clashWar = (w.activeWars || []).find(
          (war) =>
            war.id === atkSide.warId ||
            (war.attackerLeaderId === atkSide.attackerId && war.defenderLeaderId === atkSide.defenderId)
        );
        const atkClashRealmId = atkSide.realmId || atkCmd?.realmId;
        const defClashRealmId = defSide.realmId || defCmd?.realmId;
        const atkMarkerRealm = w.realms.find((r) => r.id === atkSide.realmId);
        const defMarkerRealm = w.realms.find((r) => r.id === defSide.realmId);

        if (isNavalBattle) {
          // ACTIVE NAVAL BATTLE RESOLUTION ON WATER
          const atkPortBonus = (w.burgs || []).some(
            (b) => b.stateId === atkSide.realmId && b.buildings?.some((bld) => bld.includes('shipyard') || bld.includes('harbor'))
          ) ? 1.12 : 1.0;
          const defPortBonus = (w.burgs || []).some(
            (b) => b.stateId === defSide.realmId && b.buildings?.some((bld) => bld.includes('shipyard') || bld.includes('harbor'))
          ) ? 1.12 : 1.0;
          const atkSeamanship = 1 + ((atkCmd?.baseMartial || 10) * 0.015 + (atkCmd?.baseStewardship || 10) * 0.01);
          const defSeamanship = 1 + ((defCmd?.baseMartial || 10) * 0.015 + (defCmd?.baseStewardship || 10) * 0.01);
          const activeWeatherLabel = w.activeWeather?.title || w.activeWeather?.type || 'Clear & Fair';
          const tempestMod =
            w.activeWeather?.frozenSeaLanes || /Gale|Tempest|Storm|Blizzard|Ice/i.test(activeWeatherLabel)
              ? 1.18
              : 1.0;

          const atkEscort = getFriendlyNavalEscortBonus(w, atkSide.realmId, currentX, currentY);
          const defEscort = getFriendlyNavalEscortBonus(w, defSide.realmId, currentX, currentY);
          const atkRawNaval = atkSide.strength * atkPortBonus * atkSeamanship * atkEscort.bonusMult;
          const defRawNaval = defSide.strength * defPortBonus * defSeamanship * defEscort.bonusMult;
          const navalRatioMod = Math.max(
            -6,
            Math.min(6, Math.round(Math.log2(Math.max(1, atkRawNaval) / Math.max(1, defRawNaval)) * 4))
          );
          const atkSeaMod =
            statToDiceModifier(atkCmd?.baseMartial ?? 10) + (navalRatioMod > 0 ? navalRatioMod : 0);
          const defSeaMod =
            statToDiceModifier(defCmd?.baseMartial ?? 10) + (navalRatioMod < 0 ? -navalRatioMod : 0);
          const navalDice = rollOpposedBattleDice2d10(atkSeaMod, defSeaMod);
          const atkWonNaval =
            navalDice.margin > 0 || (navalDice.margin === 0 && atkRawNaval >= defRawNaval);

          const winner = atkWonNaval ? atkSide : defSide;
          const loser = atkWonNaval ? defSide : atkSide;
          const winnerCmd = atkWonNaval ? atkCmd : defCmd;
          const loserCmd = atkWonNaval ? defCmd : atkCmd;

          // Sunken transports inflict heavier drowning attrition on the defeated fleet
          const atkLossRate = Math.min(0.65, (atkWonNaval ? 0.14 : 0.38) * tempestMod);
          const defLossRate = Math.min(0.65, (atkWonNaval ? 0.38 : 0.14) * tempestMod);
          const atkCas = Math.min(atkSide.strength, Math.max(15, Math.round(atkSide.strength * atkLossRate)));
          const defCas = Math.min(defSide.strength, Math.max(15, Math.round(defSide.strength * defLossRate)));
          const winnerKeep = Math.max(0.45, 1 - (atkWonNaval ? atkCas : defCas) / Math.max(1, winner.strength));
          const loserKeep = Math.max(0.20, 1 - (atkWonNaval ? defCas : atkCas) / Math.max(1, loser.strength));

          winner.strength = Math.max(30, Math.round(winner.strength * winnerKeep));
          if (winner.regiments) {
            for (const reg of winner.regiments) reg.count = Math.max(1, Math.round(reg.count * winnerKeep));
          }
          if (loser.shipsChartered) {
            loser.shipsChartered = Math.max(1, Math.round(loser.shipsChartered * 0.5));
          }

          const seaTitle = `Naval Battle in the ${nearestProv?.name || 'Open'} Waters`;
          const winnerSeaLabel = winnerCmd?.name || (winner.commanderName && winner.commanderName !== loser.commanderName ? winner.commanderName : `${(atkWonNaval ? atkMarkerRealm : defMarkerRealm)?.name || 'Victor'} Admiral`);
          const loserSeaLabel = loserCmd?.name || (loser.commanderName && loser.commanderName !== winnerSeaLabel ? loser.commanderName : `${(atkWonNaval ? defMarkerRealm : atkMarkerRealm)?.name || 'Opposing'} Admiral`);
          const navalSummary = `${winnerSeaLabel} sank enemy transports and defeated ${loserSeaLabel} at sea (${atkCas} vs ${defCas} lost${tempestMod > 1 ? ` amid ${activeWeatherLabel}` : ''}).`;
          const navalReport = {
            id: generateUniqueId('report_naval'),
            year: w.currentYear,
            attackerWon: atkWonNaval,
            terrain: 'Coast' as TerrainType,
            attackerCasualties: atkCas,
            defenderCasualties: defCas,
            attackerRemainingStrength: atkWonNaval ? winner.strength : Math.round(atkSide.strength * loserKeep),
            defenderRemainingStrength: atkWonNaval ? Math.round(defSide.strength * loserKeep) : winner.strength,
            tacticalSummary: navalSummary,
            narrativeSummary: navalSummary,
          };
          winner.lastBattleReport = navalReport;
          loser.lastBattleReport = navalReport;

          if (clashWar) {
            clashWar.battlesFought += 1;
            clashWar.battleWarScore = Math.max(-65, Math.min(65, (clashWar.battleWarScore ?? 0) + (atkWonNaval ? 18 : -18)));
            const navalRec: WarBattleRecord = {
              id: navalReport.id,
              year: w.currentYear,
              holdingName: `${nearestProv?.name || 'Open'} Sea`,
              x: currentX,
              y: currentY,
              terrain: 'High Seas',
              weatherCondition: activeWeatherLabel,
              attackerCommanderId: atkCmd?.id,
              attackerCommanderName: atkCmd?.name || atkSide.commanderName || 'Admiral',
              defenderCommanderId: defCmd?.id,
              defenderCommanderName: defCmd?.name || defSide.commanderName || 'Admiral',
              attackerWon: atkWonNaval,
              attackerTactic: atkSide.tactic || 'Standard Line',
              defenderTactic: defSide.tactic || 'Standard Line',
              attackerCasualties: atkCas,
              defenderCasualties: defCas,
              tacticalSummary: navalSummary,
              isNavalBattle: true,
            };
            clashWar.battleLog = [navalRec, ...(clashWar.battleLog || [])].slice(0, 120);
            recomputeWarScores(w);
          }

          w.recentBattles = [
            {
              id: navalReport.id,
              warId: clashWar?.id || army.warId || '',
              x: currentX,
              y: currentY,
              holdingName: `${nearestProv?.name || 'Open'} Sea`,
              attackerRealmId: atkMarkerRealm?.id,
              defenderRealmId: defMarkerRealm?.id,
              attackerColor: atkMarkerRealm?.color || atkSide.color,
              defenderColor: defMarkerRealm?.color || defSide.color,
              attackerCommanderName: atkCmd?.name || atkSide.commanderName || 'Admiral',
              defenderCommanderName: defCmd?.name || defSide.commanderName || 'Admiral',
              attackerWon: atkWonNaval,
              attackerCasualties: atkCas,
              defenderCasualties: defCas,
              winnerColor: (atkWonNaval ? atkMarkerRealm?.color : defMarkerRealm?.color) || winner.color || '#0284c7',
              ttlMonths: 3,
              year: w.currentYear,
              isNavalBattle: true,
            },
            ...(w.recentBattles || []),
          ].slice(0, 12);

          if (!w.history) w.history = [];
          const totalSeaCas = atkCas + defCas;
          if (army.warId) {
            upsertWarChronicle(w, army.warId, (rec) => {
              rec.battlesFought += 1;
              rec.totalCasualties += totalSeaCas;
              rec.chapters.push({
                id: generateUniqueId('wch'),
                year: w.currentYear,
                title: seaTitle,
                summary: `${navalSummary} (${totalSeaCas.toLocaleString()} lost at sea).`,
              });
            });
          }
          w.history.push({
            id: generateUniqueId('hist_naval'),
            year: w.currentYear,
            title: seaTitle,
            category: 'Battle',
            description: navalSummary,
            primaryActorId: winnerCmd?.id || winner.commanderId,
            secondaryActorId: loserCmd?.id || loser.commanderId,
            realmId: atkCmd?.realmId,
            meta: {
              attackerLosses: atkCas,
              defenderLosses: defCas,
              civilianLosses: 0,
              totalCasualties: totalSeaCas,
            },
          });

          // Victor fleet establishes blockade on the defeated realm's nearest port
          if (clashWar && loser.realmId) {
            const enemyPorts = (w.burgs || [])
              .filter((b) => b.stateId === loser.realmId && (b.type === 'Trade Port' || b.type === 'Fishing Port' || b.tier === 'port'))
              .sort((a, b) => Math.hypot(a.x - currentX, a.y - currentY) - Math.hypot(b.x - currentX, b.y - currentY));
            const targetPort = enemyPorts[0];
            if (targetPort) {
              const seawallLvl = targetPort.buildingSlots?.tp_seawall?.level || 0;
              if (seawallLvl < 2 || winner.strength >= 450) {
                if (!clashWar.blockadedBurgIds) clashWar.blockadedBurgIds = [];
                if (!clashWar.blockadedBurgIds.includes(targetPort.id)) {
                  clashWar.blockadedBurgIds.push(targetPort.id);
                }
              }
            }
          }

          routeArmyHome(loser, loserKeep);
          if (army.id === loser.id) {
            continue;
          }
          continue;
        }

        const battleTerrain: TerrainType =
          pos.terrainLabel === 'Mountains'
            ? 'Mountains'
            : pos.terrainLabel === 'Forest' || pos.terrainLabel === 'Wetland'
            ? 'Forest'
            : nearestProv?.terrain || 'Plains';

        const defPrevTactic = defClashRealmId ? clashWar?.lastTacticByRealm?.[defClashRealmId] : undefined;
        const atkPrevTactic = atkClashRealmId ? clashWar?.lastTacticByRealm?.[atkClashRealmId] : undefined;

        const atkTactic = pickSmartBattleTactic(atkSide, battleTerrain, false, atkCmd, defPrevTactic, defSide.strength + sallyStrength);
        const defTactic = pickSmartBattleTactic(defSide, battleTerrain, true, defCmd, atkPrevTactic, atkSide.strength);
        atkSide.tactic = atkTactic;
        atkSide.previousTactic = atkTactic;
        defSide.tactic = defTactic;
        defSide.previousTactic = defTactic;
        if (clashWar) {
          if (!clashWar.lastTacticByRealm) clashWar.lastTacticByRealm = {};
          if (atkClashRealmId) clashWar.lastTacticByRealm[atkClashRealmId] = atkTactic;
          if (defClashRealmId) clashWar.lastTacticByRealm[defClashRealmId] = defTactic;
        }

        // Apply desperate Last Stand resilience (+15% effective stand) and Siege Garrison Sally-Forth (+sallyStrength)
        const effAtkInput = Math.round(Math.max(40, atkSide.strength + atkSally) * (isLastStand && weakSide === atkSide ? 1.15 : 1));
        const effDefInput = Math.round(Math.max(40, defSide.strength + defSally) * (isLastStand && weakSide === defSide ? 1.15 : 1));

        const resolved = resolveBattleRoundWithDice({
          attackerArmy: atkSide,
          defenderArmy: defSide,
          attackerStrength: effAtkInput,
          defenderStrength: effDefInput,
          attackerTactic: atkTactic,
          defenderTactic: defTactic,
          terrain: battleTerrain,
          attackerCommander: atkCmd,
          defenderCommander: defCmd,
          world: w,
          roundNumber: (clashWar?.battlesFought || 0) + 1,
          waypointTerrainLabel: pos.terrainLabel,
          hasRiverCell: pos.terrainLabel === 'River Ford',
        });

        const { attackerWon: atkWonClash, roundReport } = resolved;

        // If garrison sallied out during relief battle, partition casualties proportionally between field relief host & sallying garrison
        const totalGarrisonedSide = Math.max(1, (sallyToDefSide ? defSide.strength : atkSide.strength) + sallyStrength);
        const garrisonShare = garrisonSallied ? sallyStrength / totalGarrisonedSide : 0;
        const garrisonCas = garrisonSallied
          ? Math.round((sallyToDefSide ? resolved.defCasualties : resolved.atkCasualties) * garrisonShare)
          : 0;
        const fieldAtkCas = sallyToDefSide ? resolved.atkCasualties : Math.max(0, resolved.atkCasualties - garrisonCas);
        const fieldDefCas = sallyToDefSide ? Math.max(0, resolved.defCasualties - garrisonCas) : resolved.defCasualties;

        if (activeSiege && garrisonSallied) {
          activeSiege.garrisonCount = Math.max(15, activeSiege.garrisonCount - garrisonCas);
          const siegedBurg = w.burgs?.find((b) => b.id === activeSiege.holdingId || `holding_${b.id}` === activeSiege.holdingId);
          if (siegedBurg) siegedBurg.garrisonCount = activeSiege.garrisonCount;
        }

        // Prefer the besieged settlement during a relief battle; otherwise devastate nearest burg
        const siegedBurgMatch = activeSiege
          ? w.burgs?.find((b) => b.id === activeSiege.holdingId || `holding_${b.id}` === activeSiege.holdingId)
          : undefined;
        const battleBurg =
          siegedBurgMatch ||
          (w.burgs || []).reduce<{ b: (typeof w.burgs)[number] | null; d: number }>(
            (best, b) => {
              const dist = Math.hypot(b.x - currentX, b.y - currentY);
              return dist < best.d ? { b, d: dist } : best;
            },
            { b: null, d: 120 }
          ).b;
        if (battleBurg) {
          applyWarDevastationToBurg(battleBurg, 'field_battle', w);
        }

        const winner = atkWonClash ? atkSide : defSide;
        const loser = atkWonClash ? defSide : atkSide;
        const winnerCmd = atkWonClash ? atkCmd : defCmd;
        const loserCmd = atkWonClash ? defCmd : atkCmd;
        const atkCas = Math.min(atkSide.strength, fieldAtkCas);
        const defCas = Math.min(defSide.strength, fieldDefCas);
        const winnerKeep = Math.max(
          0.45,
          1 - (atkWonClash ? atkCas : defCas) / Math.max(1, winner.strength)
        );
        const loserKeep = Math.max(
          0.25,
          1 - (atkWonClash ? defCas : atkCas) / Math.max(1, loser.strength)
        );

        winner.strength = Math.max(35, Math.round(winner.strength * winnerKeep));
        if (winner.regiments) {
          for (const reg of winner.regiments) {
            reg.count = Math.max(1, Math.round(reg.count * winnerKeep));
          }
        }

        const traitNotes = [
          ...resolvePostBattleCharacterEvolution({
            commander: atkCmd,
            enemyRealmId: defClashRealmId,
            won: atkWonClash,
            isDefending: false,
            ownLossRatio: atkCas / Math.max(1, atkSide.strength),
            enemyCasualties: defCas + (sallyToDefSide ? garrisonCas : 0),
            terrainKey: roundReport.environment.terrainKey,
            battleName: nearestProv?.name || 'the Frontier',
            world: w,
          }),
          ...resolvePostBattleCharacterEvolution({
            commander: defCmd,
            enemyRealmId: atkClashRealmId,
            won: !atkWonClash,
            isDefending: true,
            ownLossRatio: defCas / Math.max(1, defSide.strength),
            enemyCasualties: atkCas + (!sallyToDefSide ? garrisonCas : 0),
            terrainKey: roundReport.environment.terrainKey,
            battleName: nearestProv?.name || 'the Frontier',
            world: w,
          }),
        ];

        // Compute discipline for both armies and apply battle conduct + civilian & levy population losses
        computeArmyDiscipline(atkSide, atkCmd, w);
        computeArmyDiscipline(defSide, defCmd, w);
        const battleConduct = battleBurg
          ? applyWarConductAndPopulationCasualties({
              army: winner,
              commander: winnerCmd,
              defenderLeader: loserCmd,
              burg: battleBurg,
              context: 'field_battle',
              militaryCasualties: atkCas + defCas + garrisonCas,
              w,
            })
          : null;

        const specialBattleTags = [
          garrisonSallied && activeSiege ? `Garrison of ${activeSiege.holdingName} sallied forth (${sallyStrength} men)` : '',
          isLastStand ? 'Desperate Last Stand' : '',
        ]
          .filter(Boolean)
          .join(' · ');

        const atkLabel =
          atkCmd?.name ||
          (atkSide.commanderName && atkSide.commanderName !== defSide.commanderName
            ? atkSide.commanderName
            : `${atkMarkerRealm?.name || 'Attacking'} Commander`);
        const defLabel =
          defCmd?.name ||
          (defSide.commanderName && defSide.commanderName !== atkLabel
            ? defSide.commanderName
            : `${defMarkerRealm?.name || 'Defending'} Commander`);
        const clashWinnerLabel = atkWonClash ? atkLabel : defLabel;
        const clashLoserLabel = atkWonClash ? defLabel : atkLabel;
        const clashSideTag = atkWonClash ? 'Attacker Victory' : 'Defender Victory';

        const clashReport = {
          id: generateUniqueId('report_clash'),
          year: w.currentYear,
          attackerWon: atkWonClash,
          terrain: battleTerrain,
          attackerCasualties: atkCas + (!sallyToDefSide ? garrisonCas : 0),
          defenderCasualties: defCas + (sallyToDefSide ? garrisonCas : 0),
          attackerRemainingStrength: Math.max(0, Math.round(atkSide.strength * (!atkWonClash ? loserKeep : 1))),
          defenderRemainingStrength: Math.max(0, Math.round(defSide.strength * (atkWonClash ? loserKeep : 1))),
          duelResult: roundReport.duelReport
            ? {
                commanderWon: roundReport.duelReport.winnerSide === 'attacker',
                attackerProwess: roundReport.duelReport.attackerProwess,
                defenderProwess: roundReport.duelReport.defenderProwess,
                outcomeDescription: roundReport.duelReport.summary,
                fatalityOrInjury: roundReport.duelReport.outcome,
              }
            : undefined,
          attackerTactic: atkTactic,
          defenderTactic: defTactic,
          weatherCondition: roundReport.environment.weatherLabel,
          weatherType: roundReport.environment.weather,
          windDirection: roundReport.environment.wind,
          frontageCap: roundReport.environment.frontageCap,
          tacticalSummary: resolved.tacticalSummary,
          tacticalNarrative: roundReport.tacticalNarrative,
          turningPoint: roundReport.turningPointSummary,
          diceSwingPct: roundReport.shockMargin * 3,
          civilianCasualties: battleConduct?.civilianCasualties || 0,
          levyPopulationLoss: battleConduct?.levyPopulationLoss || 0,
          conductOutcome: battleConduct?.conductTier,
          plunderedGold: battleConduct?.plunderedGold || 0,
          conductSummary: battleConduct?.summary,
          retreatHazardNotes: roundReport.retreatHazards.length > 0 ? roundReport.retreatHazards : undefined,
          roundReport,
          narrativeSummary: `${clashWinnerLabel} (${atkWonClash ? atkTactic : defTactic}) defeated ${clashLoserLabel} (${atkWonClash ? defTactic : atkTactic}) on ${battleTerrain}${specialBattleTags ? ` [${specialBattleTags}]` : ''}. ${roundReport.turningPointSummary || `${clashSideTag}: Atk (${atkLabel}) vs Def (${defLabel}) · ${roundReport.shockRollSummary}.`}${battleConduct ? ` ${battleConduct.summary}` : ''}`,
        };
        winner.lastBattleReport = clashReport;
        loser.lastBattleReport = clashReport;

        if (w.activeSieges && activeSiege) {
          const besiegerLost =
            (activeSiege.besiegerArmyId === atkSide.id && !atkWonClash) ||
            (activeSiege.besiegerArmyId === defSide.id && atkWonClash);
          if (besiegerLost) {
            w.activeSieges = w.activeSieges.filter((s) => {
              if (s.besiegerArmyId !== activeSiege.besiegerArmyId) return true;
              const b = w.burgs?.find((bg) => bg.id === s.holdingId || `holding_${bg.id}` === s.holdingId);
              if (b) {
                b.foodSecurity = 'SECURE';
                b.isStarving = false;
              }
              return false;
            });
          }
        }

        const activeWar = (w.activeWars || []).find(
          (war) =>
            war.id === atkSide.warId ||
            (war.attackerLeaderId === atkSide.attackerId && war.defenderLeaderId === atkSide.defenderId)
        );

        // Encirclement Capture & Loyal Bodyguard Sacrifice Resolution on decisive battlefield rout
        if (
          loserCmd &&
          loserCmd.isAlive !== false &&
          !loserCmd.isImprisoned &&
          loserCmd.id !== winnerCmd?.id &&
          activeWar &&
          !activeWar.capturedLeaderSide
        ) {
          const isEncircledRout =
            roundReport.duelReport?.outcome === 'Captured' ||
            (loserKeep <= 0.68 && winner.strength > loser.strength * 1.45) ||
            isLastStand;
          const captureProb =
            roundReport.duelReport?.outcome === 'Captured'
              ? 1.0
              : isLastStand
              ? 0.28
              : loserKeep <= 0.55
              ? 0.22
              : 0.14;
          if (isEncircledRout && worldRand(w, 'battle_capture', loserCmd.id, 'capture') < captureProb) {
            const isLoserRebel =
              /rebel|insurg|peasant|conventicle|separat/i.test(`${loserCmd.role || ''} ${loser.name || ''}`) ||
              loser.claim?.type === 'rebellion';
            const bodyguard = isLoserRebel
              ? undefined
              : w.characters.find(
                  (ch) =>
                    ch.isAlive !== false &&
                    !ch.isImprisoned &&
                    ch.realmId === loserCmd.realmId &&
                    ch.id !== loserCmd.id &&
                    ch.id !== winnerCmd?.id &&
                    ch.id !== winner.commanderId &&
                    (ch.role === 'Court Champion' ||
                      ch.role === 'Captain of the Guard' ||
                      ch.role === 'Hedge Knight' ||
                      ch.role === 'Vassal Baron') &&
                    (ch.opinions?.[loserCmd.id] ?? 10) >= 10
                );
            if (bodyguard && roundReport.duelReport?.outcome !== 'Captured' && worldRand(w, 'battle_capture', bodyguard.id, 'shield') < 0.45) {
              // Loyal Bodyguard throws himself into the breach so the sovereign/commander escapes
              const fatalSacrifice = worldRand(w, 'battle_capture', bodyguard.id, 'sacrifice') < 0.55;
              if (fatalSacrifice) {
                killCharacter(bodyguard, `Died shielding ${loserCmd.name} in battle encirclement`, w, 'War & Violence');
              } else {
                bodyguard.physicalHealthTraits = Array.from(new Set([...(bodyguard.physicalHealthTraits || []), 'Wounded']));
              }
              loserCmd.opinions = loserCmd.opinions || {};
              loserCmd.opinions[bodyguard.id] = Math.min(100, (loserCmd.opinions[bodyguard.id] ?? 20) + 40);
              w.history = w.history || [];
              w.history.push({
                id: generateUniqueId('hist_bodyguard'),
                year: w.currentYear,
                title: `Heroic Bodyguard Sacrifice: ${bodyguard.name}`,
                category: 'Battle',
                description: `When enemy horsemen encircled ${loserCmd.name} after the rout near ${nearestProv?.name || 'the frontier'}, ${bodyguard.name} held the breach ${fatalSacrifice ? 'to the death' : 'suffering grievous wounds'} so ${loserCmd.name} could escape capture.`,
                primaryActorId: bodyguard.id,
                secondaryActorId: loserCmd.id,
                realmId: loserCmd.realmId,
              });
            } else {
              // Encirclement succeeds: commander or king is taken captive!
              loserCmd.isImprisoned = true;
              loserCmd.captorId = winnerCmd?.id || winner.attackerId;
              loserCmd.hostageAtRealmId = winner.realmId || winnerCmd?.realmId;
              loserCmd.hostageUntilYear = w.currentYear + 5;
              loserCmd.v17Traits = Array.from(new Set([...(loserCmd.v17Traits || []), 'Imprisoned']));
              if (loserCmd.id === activeWar.attackerLeaderId) {
                activeWar.capturedLeaderSide = 'attacker';
              } else if (loserCmd.id === activeWar.defenderLeaderId) {
                activeWar.capturedLeaderSide = 'defender';
              }
              w.history = w.history || [];
              w.history.push({
                id: generateUniqueId('hist_capture'),
                year: w.currentYear,
                title: `Commander Captured: ${loserCmd.name} Held for Ransom`,
                category: 'Battle',
                description: `Encircled in the rout near ${nearestProv?.name || 'the field'}, ${loserCmd.name} yielded sword and banner to ${winnerCmd?.name || winner.commanderName || 'the victor'}, tilting the war decisively toward a King's Ransom peace!`,
                primaryActorId: winnerCmd?.id || winner.attackerId,
                secondaryActorId: loserCmd.id,
                realmId: winner.realmId || loserCmd.realmId,
              });
            }
          }
        }

        if (activeWar) {
          activeWar.battlesFought += 1;
          activeWar.battleWarScore = Math.max(
            -65,
            Math.min(65, (activeWar.battleWarScore ?? 0) + (atkWonClash ? 18 : -18))
          );
          const clashRec: WarBattleRecord = {
            id: clashReport.id,
            year: w.currentYear,
            holdingName: activeSiege?.holdingName || nearestProv?.name || 'Frontier Field',
            x: currentX,
            y: currentY,
            terrain: battleTerrain,
            weatherCondition: roundReport.environment.weatherLabel,
            weatherType: roundReport.environment.weather,
            windDirection: roundReport.environment.wind,
            frontageCap: roundReport.environment.frontageCap,
            attackerCommanderId: atkCmd?.id,
            attackerCommanderName: atkCmd?.name || atkSide.commanderName || 'Vanguard',
            defenderCommanderId: defCmd?.id,
            defenderCommanderName: defCmd?.name || defSide.commanderName || 'Defender',
            attackerWon: atkWonClash,
            attackerTactic: atkTactic,
            defenderTactic: defTactic,
            attackerCasualties: atkCas,
            defenderCasualties: defCas + garrisonCas,
            tacticalSummary: resolved.tacticalSummary,
            tacticalNarrative: roundReport.tacticalNarrative,
            turningPoint: roundReport.turningPointSummary,
            duelSummary: roundReport.duelReport?.summary,
            traitNotes: traitNotes.length > 0 ? traitNotes : undefined,
            roundReport,
            isLastStand,
            garrisonSallied,
          };
          activeWar.battleLog = [clashRec, ...(activeWar.battleLog || [])].slice(0, 120);
          recomputeWarScores(w);
        }

        const marker: RecentBattleMarker = {
          id: clashReport.id,
          warId: activeWar?.id || army.warId || '',
          x: currentX,
          y: currentY,
          holdingName: activeSiege?.holdingName || battleBurg?.name || nearestProv?.name || 'Frontier Field',
          attackerRealmId: atkMarkerRealm?.id,
          defenderRealmId: defMarkerRealm?.id,
          attackerColor: atkMarkerRealm?.color || atkSide.color,
          defenderColor: defMarkerRealm?.color || defSide.color,
          attackerCommanderName: atkCmd?.name || atkSide.commanderName || 'Vanguard',
          defenderCommanderName: defCmd?.name || defSide.commanderName || 'Defender',
          attackerWon: atkWonClash,
          attackerCasualties: atkCas,
          defenderCasualties: defCas + garrisonCas,
          shockTierLabel: roundReport.shockTierLabel,
          duelSummary: roundReport.duelReport?.summary,
          winnerColor: (atkWonClash ? atkMarkerRealm?.color : defMarkerRealm?.color) || winner.color || '#f59e0b',
          ttlMonths: 3,
          year: w.currentYear,
          isLastStand,
          garrisonSallied,
        };
        w.recentBattles = [marker, ...(w.recentBattles || [])].slice(0, 12);

        if (!w.history) w.history = [];
        const battleCasualties = Math.round((clashReport.attackerCasualties || 0) + (clashReport.defenderCasualties || 0));
        const battleTitle = garrisonSallied && activeSiege
          ? `Relief Battle & Garrison Sally at ${activeSiege.holdingName}`
          : isLastStand
          ? `Heroic Last Stand near ${nearestProv?.name || 'the Frontier'}`
          : `Field Battle near ${nearestProv?.name || 'the Frontier'}`;
        if (army.warId) {
          upsertWarChronicle(w, army.warId, (rec) => {
            rec.battlesFought += 1;
            rec.totalCasualties += battleCasualties;
            rec.chapters.push({
              id: generateUniqueId('wch'),
              year: w.currentYear,
              title: battleTitle,
              summary: roundReport.tacticalNarrative
                ? `${clashReport.narrativeSummary} (${battleCasualties.toLocaleString()} casualties).\n${roundReport.tacticalNarrative}`
                : `${clashReport.narrativeSummary} (${battleCasualties.toLocaleString()} casualties).`,
            });
          });
        }
        w.history.push({
          id: generateUniqueId('hist_clash'),
          year: w.currentYear,
          title: battleTitle,
          category: 'Battle',
          description: roundReport.tacticalNarrative
            ? `${clashReport.narrativeSummary}\n\n${roundReport.tacticalNarrative}`
            : clashReport.narrativeSummary,
          primaryActorId: winner.commanderId,
          secondaryActorId: loser.commanderId,
          realmId: atkCmd?.realmId,
          meta: {
            attackerLosses: clashReport.attackerCasualties,
            defenderLosses: clashReport.defenderCasualties,
            civilianLosses: clashReport.civilianCasualties,
            totalCasualties: battleCasualties + clashReport.civilianCasualties,
          },
        });

        routeArmyHome(loser, loserKeep);
        if (army.id === loser.id) {
          continue;
        }
        }
      }

      if (isBesieging) {
        if (army.strength <= 25) {
          w.activeSieges?.splice(activeSiegeIdx, 1);
          w.armies.splice(i, 1);
        }
        continue;
      }

      // 2C. Fortified Stronghold Zone-of-Control Interception:
      // Invading armies cannot roam freely past hostile, unoccupied Tier 2+ castles or
      // well-garrisoned walled settlements. They must either leave a proportional-or-greater
      // siege detachment to pin & besiege the stronghold, or halt the entire army to besiege it.
      if (!army.isDefender && !army.isEmbarked && army.progress < 1.0 && w.holdings && w.holdings.length > 0) {
        const prevPos = getArmyPositionAtProgress(army, army.prevProgress ?? Math.max(0, army.progress - 0.05));
        const segDx = currentX - prevPos.x;
        const segDy = currentY - prevPos.y;
        const segLenSq = segDx * segDx + segDy * segDy;

        const atkChar = w.characters.find((c) => c.id === army.attackerId || c.id === army.commanderId);
        const defChar = w.characters.find((c) => c.id === army.defenderId);
        const activeWar = (w.activeWars || []).find((war) => war.id === army.warId);
        const invadingRealmId = army.realmId || atkChar?.realmId || activeWar?.attackerRealmId;
        const enemyRealmId = activeWar
          ? (invadingRealmId === activeWar.attackerRealmId ? activeWar.defenderRealmId : activeWar.attackerRealmId)
          : defChar?.realmId;

        let bestBlocking: {
          holding: (typeof w.holdings)[number];
          x: number;
          y: number;
          tier: number;
          garrison: number;
          reason: string;
          requiredForce: number;
          alongT: number;
        } | null = null;

        for (const h of w.holdings) {
          if (h.id === army.targetHoldingId) continue;
          // Once occupied by the invading realm, armies may pass freely
          if (invadingRealmId && h.occupiedByRealmId === invadingRealmId) continue;

          // Only hostile enemy strongholds block this invasion
          const hOwner = w.characters.find((c) => c.id === h.ownerId);
          const hRealmId = h.occupiedByRealmId || hOwner?.realmId;
          const isHostile =
            (enemyRealmId && hRealmId === enemyRealmId) ||
            (army.defenderId && h.ownerId === army.defenderId) ||
            (activeWar &&
              (h.ownerId === activeWar.defenderLeaderId ||
                activeWar.targetHoldingIds.includes(h.id)));
          if (!isHostile) continue;
          if (invadingRealmId && hRealmId === invadingRealmId) continue;

          const hBurg = w.burgs?.find(
            (b) => b.id === h.id || `holding_${b.id}` === h.id || h.id.endsWith(b.id)
          );
          const fortCheck = isBlockingFortifiedSettlement(h, hBurg);
          if (!fortCheck.blocks) continue;

          const requiredForce = computeRequiredSiegeForce(fortCheck.garrison, fortCheck.tier);

          // If another allied/same-realm force is already besieging this stronghold with a
          // proportional-or-greater force, the garrison is already pinned and this host may pass
          const existingBesiegingStrength = (w.activeSieges || [])
            .filter((s) => s.holdingId === h.id)
            .reduce((sum, s) => {
              const bArmy = (w.armies || []).find((a) => a.id === s.besiegerArmyId);
              if (!bArmy || bArmy.isDefender || bArmy.isReturning) return sum;
              const bRealm =
                bArmy.realmId ||
                w.characters.find((c) => c.id === bArmy.attackerId || c.id === bArmy.commanderId)?.realmId;
              if (invadingRealmId && bRealm && bRealm !== invadingRealmId) return sum;
              return sum + (bArmy.strength || 0);
            }, 0);
          if (existingBesiegingStrength >= requiredForce) continue;

          const hProv = w.provinces?.find((p) => p.id === h.provinceId);
          const cx = hBurg?.x ?? hProv?.capitalX;
          const cy = hBurg?.y ?? hProv?.capitalY;
          if (cx === undefined || cy === undefined) continue;

          // Closest point on the march segment [prevPos -> pos] so sped-up ticks cannot skip strongholds
          let t = 1.0;
          if (segLenSq > 0.001) {
            t = Math.max(0, Math.min(1, ((cx - prevPos.x) * segDx + (cy - prevPos.y) * segDy) / segLenSq));
          }
          const closestX = prevPos.x + segDx * t;
          const closestY = prevPos.y + segDy * t;
          const distToStronghold = Math.hypot(cx - closestX, cy - closestY);

          const zocRadius = 40 + Math.min(3, Math.max(0, fortCheck.tier - 1)) * 7;

          if (distToStronghold <= zocRadius) {
            if (!bestBlocking || t < bestBlocking.alongT) {
              bestBlocking = {
                holding: h,
                x: cx,
                y: cy,
                tier: fortCheck.tier,
                garrison: fortCheck.garrison,
                reason: fortCheck.reason,
                requiredForce,
                alongT: t,
              };
            }
          }
        }

        if (bestBlocking && army.targetHoldingId !== bestBlocking.holding.id) {
          const alreadyBesiegingSameHolding =
            (w.activeSieges || []).some((s) => s.holdingId === bestBlocking!.holding.id) ||
            (w.armies || []).some(
              (other) =>
                other.id !== army.id &&
                !other.isReturning &&
                other.targetHoldingId === bestBlocking!.holding.id &&
                (other.parentArmyId === army.id || (other.isSiegeDetachment && other.realmId === invadingRealmId))
            );
          const minMainHostAfterSplit = Math.max(260, Math.round(bestBlocking.requiredForce * 0.65));
          const minSiegeRatioForce = Math.ceil(bestBlocking.garrison * SIEGE_GARRISON_MIN_RATIO);
          const desiredDetach = Math.max(bestBlocking.requiredForce, minSiegeRatioForce);
          const detachStrengthEstimate = Math.min(
            Math.round(army.strength * 0.48),
            Math.max(bestBlocking.requiredForce, desiredDetach)
          );
          const canDetachProportionalForce =
            !alreadyBesiegingSameHolding &&
            !army.isSiegeDetachment &&
            detachStrengthEstimate >= minSiegeRatioForce &&
            army.strength >= desiredDetach + minMainHostAfterSplit;

          if (canDetachProportionalForce) {
            // Split off a Siege Corps (>= 2.2x garrison) to pin & besiege the stronghold
            // while the main field army presses on toward its objective
            const detachStrength = detachStrengthEstimate;
            const detachRatio = Math.max(0.15, Math.min(0.48, detachStrength / Math.max(1, army.strength)));
            const keepRatio = 1 - detachRatio;

            const detachedRegs = army.regiments
              ? army.regiments.map((reg) => {
                  const splitCount = Math.max(1, Math.round(reg.count * detachRatio));
                  reg.count = Math.max(1, reg.count - splitCount);
                  return {
                    ...reg,
                    id: generateUniqueId('reg_det'),
                    count: splitCount,
                  };
                })
              : undefined;

            const holdingDefender =
              w.characters.find((c) => c.id === bestBlocking!.holding.ownerId) ||
              defChar ||
              w.characters.find((c) => c.id === army.defenderId);

            const siegeDetachment: (typeof w.armies)[number] = {
              id: generateUniqueId('army_siege_corps'),
              warId: army.warId,
              realmId: invadingRealmId,
              attackerId: army.attackerId,
              defenderId: holdingDefender?.id || army.defenderId,
              commanderId: army.commanderId,
              commanderName: `${army.commanderName || 'Vanguard'} (Siege Corps)`,
              targetHoldingId: bestBlocking.holding.id,
              startX: bestBlocking.x,
              startY: bestBlocking.y,
              targetX: bestBlocking.x,
              targetY: bestBlocking.y,
              waypoints: [
                { x: currentX, y: currentY, cumCost: 0 },
                { x: bestBlocking.x, y: bestBlocking.y, cumCost: 1 },
              ],
              totalMarchCost: 1,
              progress: 1.0,
              strength: detachStrength,
              regiments: detachedRegs,
              speed: army.speed || 0.04,
              color: army.color,
              isDefender: false,
              isPlayerControlled: army.isPlayerControlled,
              isSiegeDetachment: true,
              parentArmyId: army.id,
              discipline: army.discipline,
              conductPolicy: army.conductPolicy,
              interceptedByCastleName: bestBlocking.holding.name,
            };

            const startedSiege = holdingDefender
              ? SiegeAndPeaceEngine.startSiege(siegeDetachment as any, bestBlocking.holding, holdingDefender, w)
              : null;

            if (startedSiege) {
              army.strength = Math.max(100, Math.round(army.strength * keepRatio));
              w.armies.push(siegeDetachment);

              if (army.warId) {
                const detachTitle = `Siege Corps Detached at ${bestBlocking!.holding.name}`;
                upsertWarChronicle(w, army.warId, (rec) => {
                  if (!rec.chapters.some((c) => c.title === detachTitle && Math.abs(c.year - w.currentYear) <= 1)) {
                    rec.chapters.push({
                      id: generateUniqueId('wch'),
                      year: w.currentYear,
                      title: detachTitle,
                      summary: `${army.commanderName || 'The invading host'} detached ${detachStrength.toLocaleString()} troops to invest the ${bestBlocking!.reason} of ${bestBlocking!.holding.name} (garrison ~${bestBlocking!.garrison.toLocaleString()}) while the main army continued its advance.`,
                    });
                  }
                });
              }
            } else {
              // Restore split counts if the siege could not be legally established (< 2.2x garrison)
              if (army.regiments && detachedRegs) {
                for (let ri = 0; ri < army.regiments.length; ri++) {
                  army.regiments[ri].count += detachedRegs[ri]?.count || 0;
                }
              }
            }
          } else {
            // Whole army must halt and lay siege to the blocking stronghold before passing
            if (!army.deferredTargetHoldingId) {
              army.deferredTargetHoldingId = army.targetHoldingId;
              army.deferredTargetX = army.targetX;
              army.deferredTargetY = army.targetY;
            }
            army.targetHoldingId = bestBlocking.holding.id;
            army.targetX = bestBlocking.x;
            army.targetY = bestBlocking.y;
            army.startX = currentX;
            army.startY = currentY;
            army.waypoints = [
              { x: currentX, y: currentY, cumCost: 0 },
              { x: bestBlocking.x, y: bestBlocking.y, cumCost: 1 },
            ];
            army.totalMarchCost = 1;
            army.progress = 1.0;
            army.interceptedByCastleName = bestBlocking.holding.name;

            if (army.warId) {
              const haltTitle = `Advance Halted at ${bestBlocking!.holding.name}`;
              upsertWarChronicle(w, army.warId, (rec) => {
                if (!rec.chapters.some((c) => c.title === haltTitle && Math.abs(c.year - w.currentYear) <= 1)) {
                  rec.chapters.push({
                    id: generateUniqueId('wch'),
                    year: w.currentYear,
                    title: haltTitle,
                    summary: `${army.commanderName || 'The invading host'} was blocked by the ${bestBlocking!.reason} of ${bestBlocking!.holding.name} (garrison ~${bestBlocking!.garrison.toLocaleString()}) and forced to lay siege with its full strength before passing.`,
                  });
                }
              });
            }
          }
        }
      }

      // 3. Arrival at target holding: Liberation (for defender) or Garrison Assault & Siege Investment
      if (army.progress >= 1.0) {
        const holding = w.holdings?.find((h) => h.id === army.targetHoldingId);
        const attacker = w.characters.find((c) => c.id === army.attackerId);
        const defender = w.characters.find((c) => c.id === army.defenderId);

        if (!holding || !attacker || !defender) {
          w.armies.splice(i, 1);
          continue;
        }

        const ownerChar = w.characters.find((c) => c.id === holding.ownerId);
        const ownerRealmId = ownerChar?.realmId || w.counties?.find((ct) => ct.id === holding.provinceId)?.realmId;
        const armyOwner = w.characters.find((c) => c.id === army.commanderId) || attacker;
        const armyRealmId = army.realmId || armyOwner?.realmId;
        const activeWar = (w.activeWars || []).find(
          (war) => war.id === army.warId || war.targetHoldingIds.includes(holding.id)
        );

        // If the war already ended, cleanly dismiss the army (zero post-war ghost armies)
        if (army.warId && !activeWar) {
          w.armies.splice(i, 1);
          continue;
        }

        const isCivilWarTarget = Boolean(activeWar && activeWar.attackerRealmId === activeWar.defenderRealmId);
        const isFriendlyToHolding = isCivilWarTarget
          ? Boolean(army.isDefender || army.orderType === 'liberate' || holding.ownerId === army.attackerId)
          : Boolean(
              army.isDefender ||
                army.orderType === 'liberate' ||
                (armyRealmId &&
                  ownerRealmId &&
                  (armyRealmId === ownerRealmId || RealmDiplomacyEngine.areRealmsAllied(armyRealmId, ownerRealmId, w)))
            );

        if (isFriendlyToHolding) {
          // Liberate own/allied holding if enemy-occupied & recalculate dynamic warscore
          const canLiberateOccupied = isCivilWarTarget
            ? (army.isDefender && holding.ownerId === activeWar?.defenderLeaderId) ||
              (!army.isDefender && holding.ownerId === activeWar?.attackerLeaderId)
            : holding.occupiedByRealmId !== ownerRealmId &&
              (!armyRealmId || holding.occupiedByRealmId !== armyRealmId);
          if (holding.occupiedByRealmId && canLiberateOccupied) {
            holding.occupiedByRealmId = undefined;
            holding.occupiedSinceYear = undefined;
            if (w.activeSieges) {
              w.activeSieges = w.activeSieges.filter((s) => {
                if (s.holdingId !== holding.id) return true;
                const b = w.burgs?.find((bg) => bg.id === holding.id || `holding_${bg.id}` === holding.id);
                if (b) {
                  b.foodSecurity = 'SECURE';
                  b.isStarving = false;
                }
                return false;
              });
            }
            recalculateFeudalDemesne(w);
            recomputeWarScores(w);
            if (activeWar) {
              upsertWarChronicle(w, activeWar.id, (rec) => {
                rec.chapters.push({
                  id: generateUniqueId('wch'),
                  year: w.currentYear,
                  title: `Liberation of ${holding.name}`,
                  summary: `${army.commanderName || defender.name} drove out the occupying garrison and liberated ${holding.name}.`,
                });
              });
            }
            if (!w.history) w.history = [];
            w.history.push({
              id: generateUniqueId('hist_liberate'),
              year: w.currentYear,
              title: `Holding Liberated: ${holding.name}`,
              category: 'War & Conquest',
              description: `${army.commanderName || defender.name} liberated ${holding.name} from enemy occupation.`,
              primaryActorId: army.commanderId || defender.id,
              realmId: ownerRealmId || armyRealmId,
            });
          }

          if (!activeWar) {
            w.armies.splice(i, 1);
            continue;
          }

          // Retask to another occupied holding belonging to our side, or march home (never linger as a ghost army)
          const sideRealmId = armyRealmId || ownerRealmId;
          const nextOccupied = (w.holdings || []).find(
            (h) =>
              h.id !== holding.id &&
              h.occupiedByRealmId &&
              h.occupiedByRealmId !== sideRealmId &&
              (w.characters.find((c) => c.id === h.ownerId)?.realmId === sideRealmId ||
                w.counties?.find((ct) => ct.id === h.provinceId)?.realmId === sideRealmId)
          );
          if (nextOccupied) {
            const nb = w.burgs?.find((b) => `holding_${b.id}` === nextOccupied.id || b.id === nextOccupied.id);
            const np = w.provinces?.find((p) => p.id === nextOccupied.provinceId);
            const nx = nb?.x ?? np?.capitalX;
            const ny = nb?.y ?? np?.capitalY;
            if (nx !== undefined && ny !== undefined) {
              const path = computeArmyMarchPath(army.targetX, army.targetY, nx, ny, w);
              army.startX = army.targetX;
              army.startY = army.targetY;
              army.targetX = nx;
              army.targetY = ny;
              army.waypoints = path.waypoints;
              army.totalMarchCost = path.totalMarchCost;
              army.speed = path.speed;
              army.targetHoldingId = nextOccupied.id;
              army.orderType = 'liberate';
              army.progress = 0;
              continue;
            }
          }

          routeArmyHome(army, 1.0);
          continue;
        }

        // If target is already occupied by our own side, advance to next enemy holding or march home
        if (armyRealmId && holding.occupiedByRealmId === armyRealmId) {
          const nextEnemyH = (activeWar?.targetHoldingIds || [])
            .map((hid) => w.holdings?.find((h) => h.id === hid && h.occupiedByRealmId !== armyRealmId))
            .find(Boolean);
          if (nextEnemyH) {
            const nb = w.burgs?.find((b) => `holding_${b.id}` === nextEnemyH.id || b.id === nextEnemyH.id);
            const np = w.provinces?.find((p) => p.id === nextEnemyH.provinceId);
            const nx = nb?.x ?? np?.capitalX;
            const ny = nb?.y ?? np?.capitalY;
            if (nx !== undefined && ny !== undefined) {
              const path = computeArmyMarchPath(army.targetX, army.targetY, nx, ny, w);
              army.startX = army.targetX;
              army.startY = army.targetY;
              army.targetX = nx;
              army.targetY = ny;
              army.waypoints = path.waypoints;
              army.totalMarchCost = path.totalMarchCost;
              army.speed = path.speed;
              army.targetHoldingId = nextEnemyH.id;
              army.progress = 0;
              continue;
            }
          }
          routeArmyHome(army, 1.0);
          continue;
        }

        if (!army.regiments || army.regiments.length === 0) {
          army.regiments = buildArmyRegiments(attacker, army.strength, w, attacker.realmId);
        }

        const report = resolveTacticalFieldBattle(army as any, holding, defender, w);

        if (report.attackerWon) {
          army.strength = Math.max(40, report.attackerRemainingStrength);
          const startedSiege = SiegeAndPeaceEngine.startSiege(army as any, holding, defender, w);
          if (startedSiege) {
            army.progress = 1.0;
          } else {
            // Surviving force is below 2.2x the garrison and cannot legally invest the stronghold
            if (army.warId) {
              const abTitle = `Insufficient Force to Besiege ${holding.name}`;
              upsertWarChronicle(w, army.warId, (rec) => {
                if (!rec.chapters.some((c) => c.title === abTitle && Math.abs(c.year - w.currentYear) <= 1)) {
                  rec.chapters.push({
                    id: generateUniqueId('wch'),
                    year: w.currentYear,
                    title: abTitle,
                    summary: `Though victorious in the field, ${army.commanderName || 'the host'} (${Math.round(army.strength).toLocaleString()} strong) lacked the numbers to invest ${holding.name} and withdrew to regroup.`,
                  });
                }
              });
            }
            routeArmyHome(army, 1.0);
          }
        } else {
          const atkRealmR = w.realms.find((r) => r.rulerId === attacker.id || r.id === army.realmId);
          const defRealmR = w.realms.find((r) => r.rulerId === defender.id || r.id === defender.realmId);
          const atkAvail = atkRealmR?.treasury ?? attacker.treasury ?? 0;
          const repGold = Math.round(Math.min(Math.max(0, atkAvail), 280) * 10) / 10;
          if (repGold > 0) {
            if (atkRealmR?.treasury !== undefined) {
              atkRealmR.treasury = Math.max(0, Math.round((atkRealmR.treasury - repGold) * 10) / 10);
              recordRealmBudgetExtra(atkRealmR, w, 'indemnityPaid', repGold);
            } else {
              attacker.treasury = Math.max(0, Math.round(((attacker.treasury || 0) - repGold) * 10) / 10);
            }
            if (defRealmR?.treasury !== undefined) {
              defRealmR.treasury = Math.round((defRealmR.treasury + repGold) * 10) / 10;
              recordRealmBudgetExtra(defRealmR, w, 'plunderAndIndemnityIncome', repGold);
            } else {
              defender.treasury = Math.round(((defender.treasury || 0) + repGold) * 10) / 10;
            }
          }
          attacker.stress = Math.min(300, (attacker.stress || 0) + 45);
          routeArmyHome(army, Math.max(0.35, report.attackerRemainingStrength / Math.max(1, army.strength)));
        }
      }
    }

    ClaimAndWarEngine.consolidateSameRealmWarArmies(w, stepMult);
    ClaimAndWarEngine.maybeApplyStrategicArmySplit(w);
  }

  /**
   * Unifies active field armies of the same kingdom/realm in a war under one senior commander.
   * Strictly excludes garrisons (`isGarrison`) and active temporary strategic split columns.
   */
  static consolidateSameRealmWarArmies(w: WorldState, monthsDelta: number = 1): void {
    if (!w.armies || w.armies.length === 0) return;

    const siegeArmyIds = new Set((w.activeSieges || []).map((s) => s.besiegerArmyId));
    const stepMult = Math.max(1, monthsDelta);

    // 1. Tick down strategic split timers & clear expired siege-detachment flags once siege ends
    for (const army of w.armies) {
      if (army.isGarrison || army.id.includes('garrison')) {
        army.isGarrison = true;
        continue;
      }
      if (army.isSiegeDetachment && !siegeArmyIds.has(army.id)) {
        army.isSiegeDetachment = false;
      }
      if (army.isStrategicSplit) {
        const targetH = w.holdings?.find((h) => h.id === army.targetHoldingId);
        const armyRealmId = army.realmId || w.characters.find((c) => c.id === army.attackerId)?.realmId;
        const targetResolved =
          !targetH ||
          (army.isDefender
            ? !targetH.occupiedByRealmId
            : Boolean(armyRealmId && targetH.occupiedByRealmId === armyRealmId));

        if (army.splitExpiresMonths !== undefined) {
          army.splitExpiresMonths -= stepMult;
        }
        if (
          army.isReturning ||
          army.strength < 220 ||
          (army.splitExpiresMonths !== undefined && army.splitExpiresMonths <= 0) ||
          (targetResolved && army.progress >= 0.95)
        ) {
          army.isStrategicSplit = false;
          army.splitGroupId = undefined;
          army.splitExpiresMonths = undefined;
          army.splitReason = undefined;
        }
      }
    }

    // 2. Group active field armies of the same realm in the same war (excluding garrisons & temporary split wings)
    const groups = new Map<string, (typeof w.armies)[number][]>();
    for (const army of w.armies) {
      if (
        !army ||
        army.isReturning ||
        army.isGarrison ||
        army.id.includes('garrison') ||
        army.isStrategicSplit ||
        army.isSiegeDetachment
      ) {
        continue;
      }
      const ownerRealmId =
        army.realmId || w.characters.find((c) => c.id === army.attackerId || c.id === army.commanderId)?.realmId;
      if (!ownerRealmId) continue;
      const key = `${army.warId || 'skirmish'}::${ownerRealmId}::${Boolean(army.isDefender)}`;
      const list = groups.get(key) || [];
      list.push(army);
      groups.set(key, list);
    }

    const tierScore: Record<string, number> = {
      Emperor: 60,
      King: 50,
      Duke: 40,
      Count: 30,
      Baron: 20,
      Mayor: 15,
      Commoner: 5,
    };

    const pickSeniorCommander = (cands: Character[]): Character | undefined => {
      const living = cands.filter((c) => c && c.isAlive !== false);
      if (living.length === 0) return undefined;
      living.sort((a, b) => {
        const sa =
          (a.role === 'Monarch' ? 100 : a.role === 'Marshal' ? 25 : 0) +
          (tierScore[a.titleTier || 'Commoner'] || 5) +
          (a.baseMartial || 10);
        const sb =
          (b.role === 'Monarch' ? 100 : b.role === 'Marshal' ? 25 : 0) +
          (tierScore[b.titleTier || 'Commoner'] || 5) +
          (b.baseMartial || 10);
        return sb - sa;
      });
      return living[0];
    };

    const absorbedIds = new Set<string>();
    for (const [, list] of groups.entries()) {
      if (list.length < 2) continue;

      // Choose anchor: active besieger first, otherwise strongest host
      const sorted = list.slice().sort((a, b) => {
        const aBesiege = siegeArmyIds.has(a.id) ? 1 : 0;
        const bBesiege = siegeArmyIds.has(b.id) ? 1 : 0;
        if (bBesiege !== aBesiege) return bBesiege - aBesiege;
        return (b.strength || 0) - (a.strength || 0);
      });

      const anchor = sorted[0];
      const anchorPos = getArmyPositionAtProgress(anchor);
      const ownerRealmId =
        anchor.realmId || w.characters.find((c) => c.id === anchor.attackerId || c.id === anchor.commanderId)?.realmId || '';

      for (let idx = 1; idx < sorted.length; idx++) {
        const sec = sorted[idx];
        if (absorbedIds.has(sec.id)) continue;
        const secPos = getArmyPositionAtProgress(sec);
        const dist = Math.hypot(secPos.x - anchorPos.x, secPos.y - anchorPos.y);
        const sameHoldingTarget =
          Boolean(anchor.targetHoldingId && sec.targetHoldingId === anchor.targetHoldingId) &&
          anchor.progress >= 0.94 &&
          sec.progress >= 0.94;

        if (dist <= 65 || sameHoldingTarget) {
          // Unite regiments & strength under the senior commander
          anchor.strength = (anchor.strength || 0) + (sec.strength || 0);
          if (!anchor.regiments) anchor.regiments = [];
          for (const reg of sec.regiments || []) {
            const match = anchor.regiments.find((r) => r.category === reg.category);
            if (match) {
              const totalMen = match.count + reg.count;
              if (totalMen > 0) {
                match.morale = Math.round((match.morale * match.count + reg.morale * reg.count) / totalMen);
                match.veterancy = Math.round((match.veterancy * match.count + reg.veterancy * reg.count) / totalMen);
              }
              match.count += reg.count;
              match.maxCount += reg.maxCount;
            } else {
              anchor.regiments.push({ ...reg });
            }
          }

          const cmdA = w.characters.find((c) => c.id === anchor.commanderId);
          const cmdB = w.characters.find((c) => c.id === sec.commanderId);
          const bestCmd =
            pickSeniorCommander([cmdA, cmdB].filter(Boolean) as Character[]) ||
            (ownerRealmId ? ArmyCommandEngine.getEligibleCommanders(ownerRealmId, w)[0] : undefined);
          if (bestCmd) {
            anchor.commanderId = bestCmd.id;
            anchor.commanderName = `${getCharacterRankTitle(bestCmd, w)} ${bestCmd.name}`;
            const anchorSiege = (w.activeSieges || []).find((s) => s.besiegerArmyId === anchor.id);
            if (anchorSiege) anchorSiege.attackerCommanderId = bestCmd.id;
          }

          if (w.activeSieges) {
            w.activeSieges = w.activeSieges.filter((s) => {
              if (s.besiegerArmyId !== sec.id) return true;
              const b = w.burgs?.find((bg) => bg.id === s.holdingId || `holding_${bg.id}` === s.holdingId);
              if (b) {
                b.foodSecurity = 'SECURE';
                b.isStarving = false;
              }
              return false;
            });
          }
          absorbedIds.add(sec.id);
        } else if (!siegeArmyIds.has(sec.id) && !sec.isPlayerControlled && !sec.isEmbarked && !anchor.isEmbarked) {
          // March toward anchor army to rally together under one commander
          const march = computeArmyMarchPath(secPos.x, secPos.y, anchorPos.x, anchorPos.y, w);
          sec.startX = secPos.x;
          sec.startY = secPos.y;
          sec.targetX = anchorPos.x;
          sec.targetY = anchorPos.y;
          sec.waypoints = march.waypoints;
          sec.totalMarchCost = march.totalMarchCost;
          sec.speed = march.speed;
          sec.progress = 0;
          sec.targetHoldingId = anchor.targetHoldingId;
          sec.orderType = 'auto';
        }
      }
    }

    if (absorbedIds.size > 0) {
      w.armies = w.armies.filter((a) => !absorbedIds.has(a.id));
    }
  }

  /**
   * Rarely divides a large field army into 2 (or very rarely 3) strategic columns
   * under subordinate commanders based on multi-front objectives, harsh attrition, or flanking doctrine.
   * Never splits garrisons (`isGarrison`).
   */
  static maybeApplyStrategicArmySplit(w: WorldState): void {
    if (!w.armies || w.armies.length === 0 || !w.activeWars || w.activeWars.length === 0) return;
    const siegeArmyIds = new Set((w.activeSieges || []).map((s) => s.besiegerArmyId));

    for (const war of w.activeWars) {
      const warArmies = w.armies.filter(
        (a) =>
          a.warId === war.id &&
          !a.isReturning &&
          !a.isGarrison &&
          !a.id.includes('garrison') &&
          !a.isSiegeDetachment
      );

      for (const side of [false, true] as const) {
        const sideRealmId = side ? war.defenderRealmId : war.attackerRealmId;
        const sideArmies = warArmies.filter(
          (a) => Boolean(a.isDefender) === side && (a.realmId || sideRealmId) === sideRealmId
        );
        if (sideArmies.length === 0) continue;
        // Max 1 strategic split active per kingdom per war so armies generally fight unified
        if (sideArmies.some((a) => a.isStrategicSplit)) continue;

        const lead = sideArmies
          .filter((a) => !a.isEmbarked && !a.awaitingShipFunds && !siegeArmyIds.has(a.id) && a.strength >= 950)
          .sort((a, b) => (b.strength || 0) - (a.strength || 0))[0];
        if (!lead) continue;

        const leadCmd = w.characters.find((c) => c.id === lead.commanderId && c.isAlive !== false);
        const martialSkill = leadCmd?.baseMartial || 10;
        const cmdTraits = collectAllCharacterTraits(leadCmd || ({} as Character));
        const hasStrategicDoctrine =
          martialSkill >= 13 ||
          cmdTraits.some((t) => ['Organizer', 'Flexible Leader', 'Maneuver', 'Cavalry Leader', 'Aggressive Attacker'].includes(t));

        const leadPos = getArmyPositionAtProgress(lead);
        const enemyRealmId = side ? war.attackerRealmId : war.defenderRealmId;

        // Identify genuinely distinct strategic targets for multi-front division
        const candidateTargetHoldings = (w.holdings || []).filter((h) => {
          if (h.id === lead.targetHoldingId) return false;
          if (side) {
            const hRealm =
              w.characters.find((c) => c.id === h.ownerId)?.realmId ||
              w.counties?.find((ct) => ct.id === h.provinceId)?.realmId;
            return hRealm === sideRealmId && h.occupiedByRealmId && h.occupiedByRealmId !== sideRealmId;
          }
          const hRealm =
            w.characters.find((c) => c.id === h.ownerId)?.realmId ||
            w.counties?.find((ct) => ct.id === h.provinceId)?.realmId;
          return (
            (hRealm === enemyRealmId || war.targetHoldingIds.includes(h.id)) &&
            h.occupiedByRealmId !== sideRealmId
          );
        });

        const enemyFieldStrength = warArmies
          .filter((a) => Boolean(a.isDefender) !== side)
          .reduce((sum, a) => sum + (a.strength || 0), 0);

        const isWinterOrMountain =
          w.currentSeason === 'Winter' ||
          leadPos.terrainLabel === 'Mountains' ||
          leadPos.terrainLabel === 'Wetland' ||
          Boolean(lead.waypoints?.some((wp) => wp.terrainLabel === 'Mountains' || wp.terrainLabel === 'Wetland'));
        const severeAttritionCircumstance = Boolean(isWinterOrMountain && lead.strength >= 1800);
        const multiFrontCircumstance = candidateTargetHoldings.length >= 1 && lead.strength >= 1000;
        const flankingCircumstance =
          hasStrategicDoctrine && enemyFieldStrength >= Math.round(lead.strength * 0.72) && lead.strength >= 1150;

        if (!multiFrontCircumstance && !severeAttritionCircumstance && !flankingCircumstance) continue;

        // Keep strategic splits genuinely rare (~5% per step when circumstances justify it)
        if (worldRand(w, 'army_split', lead.id, 'gate') > 0.055) continue;

        const splitCount: 2 | 3 =
          lead.strength >= 2200 && candidateTargetHoldings.length >= 2 && worldRand(w, 'army_split', lead.id, 'three_way') < 0.2
            ? 3
            : 2;

        const eligibleCmds = ArmyCommandEngine.getEligibleCommanders(sideRealmId, w).filter(
          (c) => c.id !== lead.commanderId
        );
        if (eligibleCmds.length < splitCount - 1) continue;

        const reason = multiFrontCircumstance
          ? 'Multi-Front Offensive'
          : severeAttritionCircumstance
          ? 'Forage & Supply Dispersion'
          : 'Pincer Envelopment';

        const splitGroupId = generateUniqueId('split');
        const baseShare = splitCount === 3 ? 0.3 : 0.45;
        const splitSpecs: Array<{ ratio: number; targetH?: Holding; offset: { dx: number; dy: number } }> = [];
        for (let k = 0; k < splitCount - 1; k++) {
          splitSpecs.push({
            ratio: baseShare,
            targetH: candidateTargetHoldings[k],
            offset: k === 0 ? { dx: 26, dy: -22 } : { dx: -24, dy: 26 },
          });
        }

        lead.isStrategicSplit = true;
        lead.splitGroupId = splitGroupId;
        lead.splitExpiresMonths = 5;
        lead.splitReason = reason;

        const totalStrengthBefore = lead.strength;
        for (let k = 0; k < splitSpecs.length; k++) {
          const spec = splitSpecs[k];
          const subCmd = eligibleCmds[k];
          if (!subCmd) continue;

          const subStrength = Math.max(180, Math.round(totalStrengthBefore * spec.ratio));
          if (lead.strength - subStrength < 320) break;

          const ratioOfCurrent = Math.max(0.15, Math.min(0.48, subStrength / Math.max(1, lead.strength)));
          const subRegiments = (lead.regiments || []).map((reg) => {
            const takeCount = Math.max(1, Math.round(reg.count * ratioOfCurrent));
            reg.count = Math.max(1, reg.count - takeCount);
            reg.maxCount = Math.max(reg.count, reg.maxCount - takeCount);
            return {
              ...reg,
              id: generateUniqueId('reg_split'),
              count: takeCount,
              maxCount: takeCount,
            };
          });

          lead.strength = Math.max(250, lead.strength - subStrength);

          const destH = spec.targetH || w.holdings?.find((h) => h.id === lead.targetHoldingId);
          const destBurg = destH
            ? w.burgs?.find((b) => `holding_${b.id}` === destH.id || b.id === destH.id)
            : undefined;
          const destProv = destH ? w.provinces?.find((p) => p.id === destH.provinceId) : undefined;
          const destX = destH && spec.targetH ? (destBurg?.x ?? destProv?.capitalX ?? lead.targetX) : lead.targetX + spec.offset.dx;
          const destY = destH && spec.targetH ? (destBurg?.y ?? destProv?.capitalY ?? lead.targetY) : lead.targetY + spec.offset.dy;
          const marchPath = computeArmyMarchPath(leadPos.x, leadPos.y, destX, destY, w);

          w.armies.push({
            id: generateUniqueId('army_wing'),
            warId: lead.warId,
            realmId: sideRealmId,
            commanderId: subCmd.id,
            commanderName: `${getCharacterRankTitle(subCmd, w)} ${subCmd.name}`,
            attackerId: lead.attackerId,
            defenderId: lead.defenderId,
            targetHoldingId: destH?.id || lead.targetHoldingId,
            regiments: subRegiments,
            startX: leadPos.x,
            startY: leadPos.y,
            targetX: destX,
            targetY: destY,
            waypoints: marchPath.waypoints,
            totalMarchCost: marchPath.totalMarchCost,
            progress: 0,
            strength: subStrength,
            speed: marchPath.speed,
            color: lead.color,
            isDefender: lead.isDefender,
            tactic: pickSmartBattleTactic(undefined, destProv?.terrain || 'Plains', Boolean(lead.isDefender), subCmd),
            isStrategicSplit: true,
            splitGroupId,
            splitExpiresMonths: 5,
            splitReason: reason,
            parentArmyId: lead.id,
          });
        }

        upsertWarChronicle(w, war.id, (rec) => {
          rec.chapters.push({
            id: generateUniqueId('wch'),
            year: w.currentYear,
            title: `Strategic Division (${reason})`,
            summary: `${lead.commanderName || 'The war host'} temporarily divided into ${splitCount} maneuvering wings for a ${reason.toLowerCase()}.`,
          });
        });
      }
    }
  }
}

// ============================================
// 7. CADET HOUSES & DYNASTIC FEUDS
// ============================================

export class DynasticFeudEngine {
  static createCadetBranch(
    founder: Character,
    estate: Holding,
    w: WorldState,
    connectedHouseHint?: string,
    formationCause?: string
  ): CadetHouse | null {
    if (!canFoundCadetBranch(founder, w)) {
      return null;
    }
    if (!w.cadetHouses) w.cadetHouses = {};
    const existingByFounder = Object.values(w.cadetHouses).find(
      (ch) => ch && ch.founderId === founder.id && (ch.foundedYear === w.currentYear || ch.seatName === estate.name)
    );
    if (existingByFounder) {
      return existingByFounder;
    }

    const cleanHouseNoNumbers = (raw?: string): string => {
      const cleaned = sanitizeHouseName(raw || '')
        .replace(/-\d+/g, '')
        .replace(/\d+/g, '')
        .replace(/-+/g, '-')
        .replace(/^-+|-+$/g, '')
        .replace(/\s+/g, ' ')
        .trim();
      return cleaned.replace(/\s+(?:I|II|III|IV|V|VI|VII|VIII|IX|X)$/i, '').trim();
    };

    const parentHouse = cleanHouseNoNumbers(founder.houseName) || 'Ironcrown';
    const parentRealm = w.realms?.find((r) => r.id === founder.realmId);

    const resolveConnectedHouse = (): string | undefined => {
      const candidates: Array<string | undefined> = [connectedHouseHint];
      if (founder.spouseId) {
        candidates.push(w.characters?.find((c) => c.id === founder.spouseId)?.houseName);
      }
      if (founder.motherId) {
        candidates.push(w.characters?.find((c) => c.id === founder.motherId)?.houseName);
      }
      if (founder.knownFatherId) {
        candidates.push(w.characters?.find((c) => c.id === founder.knownFatherId)?.houseName);
      }
      if (founder.liegeId) {
        candidates.push(w.characters?.find((c) => c.id === founder.liegeId)?.houseName);
      }
      if (parentRealm?.rulerId) {
        candidates.push(w.characters?.find((c) => c.id === parentRealm.rulerId)?.houseName);
      }
      for (const cand of candidates) {
        const cleaned = cleanHouseNoNumbers(cand);
        if (
          cleaned &&
          cleaned.toLowerCase() !== parentHouse.toLowerCase() &&
          !/^(commoner|commoners|unknown|lowborn)$/i.test(cleaned)
        ) {
          return cleaned;
        }
      }
      const otherRealmHouse = (w.characters || []).find(
        (c) =>
          c.isAlive !== false &&
          c.realmId === founder.realmId &&
          isNobleOrigin(c) &&
          cleanHouseNoNumbers(c.houseName) &&
          cleanHouseNoNumbers(c.houseName).toLowerCase() !== parentHouse.toLowerCase()
      )?.houseName;
      return otherRealmHouse ? cleanHouseNoNumbers(otherRealmHouse) : undefined;
    };

    const connectedHouse = resolveConnectedHouse();
    const existingHouses = new Set<string>([parentHouse.toLowerCase()]);
    if (connectedHouse) existingHouses.add(connectedHouse.toLowerCase());
    for (const key of Object.keys(w.cadetHouses || {})) {
      existingHouses.add(key.toLowerCase());
    }
    for (const c of w.characters || []) {
      const ch = cleanHouseNoNumbers(c.houseName);
      if (ch) existingHouses.add(ch.toLowerCase());
    }

    const cultureObj = (w.cultures || []).find(
      (cu) => cu.id === founder.cultureId || cu.name === parentRealm?.culture
    );
    const cultureLabel = cultureObj?.name || parentRealm?.culture;
    const baseSeed = `${founder.id}_${estate.id}_${w.currentYear}_${Object.keys(w.cadetHouses).length}`;
    const parentCore = parentHouse.toLowerCase().replace(/[^a-z]/g, '');

    let cadetName = '';
    for (let attempt = 0; attempt < 18; attempt++) {
      const candidate = cleanHouseNoNumbers(
        generateCultureAwareHouseName(
          cultureLabel,
          existingHouses,
          estate.name,
          `${baseSeed}_cadet_${attempt}`
        )
      );
      const candCore = candidate.toLowerCase().replace(/[^a-z]/g, '');
      const sharesParentRoot =
        parentCore.length >= 4 &&
        (candCore.startsWith(parentCore.slice(0, 4)) || candCore.includes(parentCore));
      if (candidate && !existingHouses.has(candidate.toLowerCase()) && !/\d/.test(candidate) && !sharesParentRoot) {
        cadetName = candidate;
        break;
      }
    }
    if (!cadetName) {
      const fallbackPool = [
        'Valemont', 'Cresthold', 'Moorwyn', 'Alderford', 'Brightkeep', 'Thornwick',
        'Oakhaven', 'Highwater', 'Briarwood', 'Stonebridge', 'Ravenhall', 'Goldcrest',
        'Ashbourne', 'Westgard', 'Silvermere', 'Hawksmoor', 'Hartwell', 'Stormgard',
      ];
      for (const root of fallbackPool) {
        if (!existingHouses.has(root.toLowerCase())) {
          cadetName = root;
          break;
        }
      }
      if (!cadetName) {
        const seatWord = cleanHouseNoNumbers((estate.name || 'March').split(/[\s-]+/)[0]) || 'March';
        cadetName = cleanHouseNoNumbers(`${seatWord}crest`) || 'Aldercrest';
      }
    }

    const resolvedCause =
      formationCause ||
      (connectedHouseHint ? 'Marriage Alliance Endowment' : 'Royal Enfeoffment & Seat Grant');
    const foundedYear = w.currentYear || 1042;

    const parentArms =
      founder.coatOfArms?.config
        ? founder.coatOfArms
        : parentRealm?.heraldry?.config
        ? parentRealm.heraldry
        : undefined;
    const cadetArms = differenceCadetHouseArms(
      parentArms,
      `${founder.realmId}_${parentHouse}`,
      cadetName
    );
    const connectionPhrase = connectedHouse
      ? `uniting the lines of House ${parentHouse} and House ${connectedHouse}`
      : `branching from senior House ${parentHouse}`;
    const cleanFounderDisplay = /\bof\s+House\s+/i.test(founder.name)
      ? founder.name.replace(/\s+of\s+House\s+.+$/i, ` of House ${parentHouse}`)
      : `${founder.name} of House ${parentHouse}`;
    const formationSummary = `Chartered in ${foundedYear} AC by ${cleanFounderDisplay} upon taking seat at ${estate.name} through ${resolvedCause.toLowerCase()}, ${connectionPhrase} under differenced arms (${cadetArms.blazon || 'differenced arms'}).`;

    const cadet: CadetHouse = {
      name: cadetName,
      parentDynasty: parentHouse,
      connectedHouse,
      seatName: estate.name,
      founderId: founder.id,
      founderName: founder.name,
      foundedYear,
      formationCause: resolvedCause,
      formationSummary,
      prestige: (founder.prestige || 100) * 0.8,
      coatOfArms: cadetArms,
    };

    w.cadetHouses[cadetName] = cadet;
    founder.cadetParentHouse = parentHouse;
    founder.houseName = cadetName;
    founder.isCadetFounder = true;
    founder.isNobleHouse = true;
    founder.hasPersonalBanner = true;
    founder.coatOfArms = cloneCoatOfArmsData(cadetArms);
    syncWorldBanners(w);

    w.history.push({
      id: generateUniqueId('hist_cadet'),
      year: foundedYear,
      title: `Cadet Branch Founded: House ${cadetName}`,
      category: 'Dynastic Drama',
      description: formationSummary,
      primaryActorId: founder.id,
      realmId: founder.realmId,
    });

    return cadet;
  }

  static declareFeud(houseAName: string, houseBName: string, reason: string, w: WorldState): void {
    if (!w.cadetHouses) w.cadetHouses = {};
    const houseA = w.cadetHouses[houseAName];
    if (houseA) {
      houseA.feudTargetDynasty = houseBName;
      houseA.feudReason = reason;
    }
    registerHouseFeud(houseAName, houseBName, reason, undefined, w, 65);
  }
}

// ============================================
// 8. JUSTICE & COURT TRIALS
// ============================================

export class JusticeEngine {
  static accuse(
    accuser: Character,
    accused: Character,
    crime: CrimeType,
    w: WorldState
  ): { convicted: boolean; punishment?: PunishmentType; summary: string } {
    if (!accuser.isAlive || !accused.isAlive) {
      return { convicted: false, summary: 'Judicial accusations require living accuser and defendant.' };
    }
    if (accuser.id === accused.id) {
      return { convicted: false, summary: 'A noble cannot bring formal accusation against themselves.' };
    }
    if (accuser.realmId && accused.realmId && accuser.realmId !== accused.realmId && !accused.isImprisoned) {
      return {
        convicted: false,
        summary: `${accused.name} lies outside ${accuser.name}'s jurisdiction without capture or extradition.`,
      };
    }
    const crimeAliasMap: Record<string, string> = {
      Treason: 'high_treason',
      Murder: 'premeditated_murder',
      Kingsblood: 'kinslaying',
      Adultery: 'adultery_court_scandal',
      Heresy: 'heresy_apostasy',
      Embezzlement: 'crown_fisc_embezzlement',
      'Tax Evasion': 'peasant_tax_evasion',
      'Refuse Levy': 'refusing_summons',
      'Plot Against Liege': 'high_treason',
      'Lèse-Majesté': 'lese_majeste',
      'Illegal Fortification': 'illegal_fortification',
      'Private Warfare': 'private_warfare',
      'Foreign Pension': 'foreign_pension',
      'Heir Abduction': 'heir_abduction',
      'Succession Fraud': 'succession_fraud',
      'Unlawful Enclosure': 'unlawful_enclosure',
      'Ransom Betrayal': 'ransom_betrayal',
      'Banner Desertion': 'banner_desertion',
      'Plundering Allies': 'plundering_allies',
      'Unlawful Dueling': 'unlawful_dueling',
      'Border Raiding': 'border_raiding',
      Simony: 'simony',
      'Usury Predation': 'usury_predation',
      'False Weights': 'false_weights',
      'Relic Forgery': 'relic_forgery',
      'Seditious Libel': 'seditious_libel',
      'Harbor Wrecking': 'harbor_wrecking',
      Smuggling: 'smuggling',
      Arson: 'arson',
      Witchcraft: 'witchcraft',
      Poaching: 'royal_forest_poaching',
      Bribery: 'bribery',
      Perjury: 'perjury',
      Poisoning: 'poisoning',
    };
    const rawCrimeDef = getCrimeDefinition(crimeAliasMap[crime] || crime);
    const resolvedMinorCharge = resolveMinorAppropriateCharge(accused, crime, rawCrimeDef, w);
    const effectiveCrime = resolvedMinorCharge.wasRemapped ? resolvedMinorCharge.crimeLabel : crime;
    const crimeDef = resolvedMinorCharge.crimeDef;
    const createdRec: CrimeRecord = crimeDef
      ? {
          ...createCrimeRecord({
            def: crimeDef,
            accused,
            evidenceStrength: 'Proven',
            world: w,
            victim: accuser,
          }),
          label: resolvedMinorCharge.wasRemapped ? resolvedMinorCharge.crimeLabel : crimeDef.label,
          crimeType: effectiveCrime,
          perpetratorId: accused.id,
          monthRecorded: w.month || 0,
          discoveredById: accuser.id,
        }
      : {
          id: generateUniqueId('crime'),
          crimeId: resolvedMinorCharge.wasRemapped
            ? resolvedMinorCharge.crimeId
            : effectiveCrime.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
          label: effectiveCrime,
          gravity:
            effectiveCrime === 'Treason' ||
            effectiveCrime === 'Kingsblood' ||
            effectiveCrime === 'Murder' ||
            resolvedMinorCharge.wasRemapped
              ? 8
              : 6,
          isCapital:
            effectiveCrime === 'Treason' ||
            effectiveCrime === 'Kingsblood' ||
            effectiveCrime === 'Murder' ||
            effectiveCrime === 'Treason by Bloodline' ||
            effectiveCrime === 'Dynastic Pretender Threat',
          isKinslaying: effectiveCrime === 'Kingsblood',
          offenderTier: 'gentry',
          evidenceStrength: 'Proven',
          victimId: accuser.id,
          year: w.currentYear,
          resolved: false,
          courtType: 'Royal',
          crimeType: effectiveCrime,
          perpetratorId: accused.id,
          monthRecorded: w.month || 0,
          discoveredById: accuser.id,
        };

    if (!accused.crimes) accused.crimes = [];
    accused.crimes.push(createdRec);

    const realm = (w.realms || []).find((r) => r.id === accused.realmId);
    const judgeId = realm?.rulerId || w.monarchId || w.characters[0]?.id;
    if (w.favors) {
      const debtIdx = w.favors.findIndex(
        (f) => f.creditorId === accused.id && f.debtorId === judgeId
      );
      if (debtIdx >= 0) {
        w.favors.splice(debtIdx, 1);
        createdRec.resolved = true;
        accused.isImprisoned = false;
        if (accused.v17Traits) accused.v17Traits = accused.v17Traits.filter((t) => t !== 'Imprisoned');
        accused.loyalty = Math.max(accused.loyalty ?? 58, 58);
        if (w.factions) {
          w.factions = w.factions
            .map((f) => ({ ...f, members: f.members.filter((m) => m !== accused.id) }))
            .filter((f) => f.members.length > 0);
        }
        const summary = `PARDON: ${accused.name} cashed in an ancient debt over the Crown, forcing all charges of ${effectiveCrime} to be dismissed!`;
        if (!w.history) w.history = [];
        w.history.push({
          id: generateUniqueId('hist_pardon'),
          year: w.currentYear,
          title: `Royal Pardon: ${accused.name}`,
          category: 'Justice & Trials',
          description: summary,
          primaryActorId: accused.id,
          realmId: accused.realmId,
        });
        return { convicted: false, summary };
      }
    }

    const court = createdRec.courtType || routeCrimeToCourt(accuser, accused, createdRec.crimeId || crime, w);
    const livingRealmChars = (w.characters || []).filter((c) => c.isAlive && c.realmId === accused.realmId);
    const monarch = livingRealmChars.find((c) => c.id === realm?.rulerId) || livingRealmChars.find((c) => c.id === w.monarchId);
    let judge: Character | undefined;
    if (accuser.id !== accused.id && (accuser.id === monarch?.id || accuser.titleTier === 'Duke')) {
      judge = accuser;
    } else if (court === 'Ecclesiastical') {
      judge = livingRealmChars.find((c) => (c.role === 'High Inquisitor' || c.role === 'Court Chaplain') && c.id !== accused.id);
    } else if (court === 'Military') {
      judge = livingRealmChars.find((c) => c.role === 'Marshal' && c.id !== accused.id);
    }
    if (!judge || judge.id === accused.id) {
      judge = monarch && monarch.id !== accused.id ? monarch : accuser;
    }

    const trialRes = adjudicateTrialWithTraitsAndDice({
      judge,
      accused,
      crimeIdOrLabel: createdRec.crimeId || createdRec.label,
      crimeRecord: createdRec,
      evidenceStrength: createdRec.evidenceStrength,
      world: w,
      onKillCharacter: killCharacter,
    });

    if (!trialRes.success || !trialRes.sentence || trialRes.sentence === 'Acquittal') {
      return { convicted: false, summary: trialRes.summary };
    }

    const sentenceMap: Record<string, PunishmentType> = {
      Execution: 'Execution',
      Imprisonment: 'Dungeon',
      Oubliette: 'Dungeon',
      'House Arrest': 'Dungeon',
      'Penal Labor': 'Dungeon',
      'Demand Hostage': 'Dungeon',
      Banishment: 'Banishment',
      Outlawry: 'Banishment',
      'Penal Conscription': 'Banishment',
      'Monastic Confinement': 'Monastery',
      'Title Revocation': 'Revocation',
      'Stocks / Strip Title': 'Humiliation',
      'Branding & Pillory': 'Humiliation',
      'Flogging / Whipping': 'Humiliation',
      'Mutilation / Blinding': 'Mutilation',
      'Wergild / Fine': 'Fine',
      'Fine & Confiscation': 'Fine',
      'Public Penance': 'Humiliation',
      'Pilgrimage Penance': 'Monastery',
      'Royal Pardon Sale': 'Fine',
    };
    const punishment = sentenceMap[trialRes.sentence] || 'Dungeon';
    return { convicted: true, punishment, summary: trialRes.summary };
  }

  static applySentence(accused: Character, p: PunishmentType, w: WorldState): void {
    // No hard block on execution by age or gender; culture/religion penalties apply in deathAndJusticeEngine
    if (p === 'Execution') {
      const execDeath = pickContextualDeathCause(accused, 'execution');
      killCharacter(accused, execDeath.cause, w, 'Execution');
    } else if (p === 'Mutilation') {
      const traits = accused.v17Traits || accused.personalityTraits || [];
      const injury = worldRand(w, 'punish_v17', accused.id, 'mutilate') < 0.5 ? 'Maimed' : 'Blinded';
      if (!traits.includes(injury)) traits.push(injury);
      accused.v17Traits = traits;
      accused.stress = Math.min(300, accused.stress + 60);
      accused.prestige = Math.max(0, (accused.prestige || 100) - 65);
    } else if (p === 'Humiliation') {
      const traits = accused.v17Traits || [];
      if (!traits.includes('Branded') && worldRand(w, 'punish_v17', accused.id, 'brand') < 0.4) traits.push('Branded');
      accused.v17Traits = traits;
      accused.stress = Math.min(300, accused.stress + 30);
      accused.prestige = Math.max(0, (accused.prestige || 100) - 45);
    } else if (p === 'Revocation') {
      const newOwnerId = w.monarchId || accused.liegeId || '';
      const newOwner = w.characters.find((c) => c.id === newOwnerId && c.isAlive !== false);
      if (w.holdings) {
        for (const h of w.holdings) {
          if (h.ownerId === accused.id) {
            h.ownerId = newOwnerId;
            const matchingBurg = w.burgs?.find(b => b.id === h.id || `holding_${b.id}` === h.id);
            if (matchingBurg) {
              matchingBurg.ownerId = newOwnerId;
              if (newOwner?.title) matchingBurg.rulerTitle = newOwner.title;
            }
          }
        }
      }
      for (const ct of w.counties || []) {
        if (ct.rulerId === accused.id) ct.rulerId = newOwnerId;
      }
      accused.heldHoldingIds = [];
      accused.vassalIds = [];
      accused.menAtArms = 0;
      const safeAccHouse = sanitizeHouseName(accused.houseName);
      accused.role = safeAccHouse ? 'Court Noble' : 'Hedge Knight';
      accused.titleTier = 'Commoner';
      accused.title = safeAccHouse ? `Dispossessed Scion of House ${safeAccHouse}` : 'Stripped Subject';
      accused.hasPersonalBanner = false;
      recalculateFeudalDemesne(w);
      if (newOwner) autoEnfeoffExcessHoldings(newOwner, w);
    } else if (p === 'Banishment') {
      accused.isBanished = true;
      accused.activeScheme = undefined;
      for (const r of w.realms || []) {
        if ((r as { admiralId?: string }).admiralId === accused.id) {
          (r as { admiralId?: string }).admiralId = undefined;
        }
      }
      if (accused.courtPosition) accused.courtPosition.orbit = 'NONE';
      if (['Marshal', 'Spymaster', 'Steward', 'Chancellor', 'Chaplain', 'Court Chaplain'].includes(accused.role || '')) {
        accused.role = 'Court Noble';
      }
      const traits = accused.v17Traits || accused.personalityTraits || [];
      if (!traits.includes('Exiled')) traits.push('Exiled');
      accused.v17Traits = traits;
    } else if (p === 'Dungeon') {
      accused.isImprisoned = true;
      accused.activeScheme = undefined;
      for (const r of w.realms || []) {
        if ((r as { admiralId?: string }).admiralId === accused.id) {
          (r as { admiralId?: string }).admiralId = undefined;
        }
      }
      if (accused.courtPosition) accused.courtPosition.orbit = 'NONE';
      const traits = accused.v17Traits || accused.personalityTraits || [];
      if (!traits.includes('Imprisoned')) traits.push('Imprisoned');
      accused.v17Traits = traits;
    } else if (p === 'Monastery') {
      accused.isMonk = true;
      if (accused.courtPosition) accused.courtPosition.orbit = 'NONE';
    } else if (p === 'Fine') {
      const fine = Math.min(accused.treasury || 40, 35);
      accused.treasury = Math.max(0, (accused.treasury || 0) - fine);
    }
  }
}

// ============================================
// 9. AUTONOMOUS AI BRAIN & FACTIONS
// ============================================

export class AutonomousAIBrain {
  static act(
    c: Character,
    w: WorldState,
    sharedIdx?: WorldTickIndex,
    houseCache?: Map<string, ReturnType<typeof computeHouseProfile>>,
    precomputedExclaveProvsByCharId?: Map<string, Province[]>,
    precomputedExclaveByProvId?: Map<string, Province>,
    guardianPoolByRealm?: Map<string, Character[]>,
    aiCtx?: {
      feudEnemyHousesByLowerHouse?: Map<string, Set<string>>;
      charsByLowerHouse?: Map<string, Character[]>;
      lastGlobalWarYear?: number;
      activeWarLeaderIds?: Set<string>;
    }
  ): void {
    const idx = sharedIdx || buildWorldIndex(w);
    const isObserverMode = !w.playerRealmId;
    const playerRealm = isObserverMode
      ? undefined
      : idx.realmById.get(w.playerRealmId!);
    const playerMonarchId = isObserverMode ? undefined : playerRealm?.rulerId || w.monarchId;

    if (!c.isAlive || c.isMonk || (playerMonarchId && c.id === playerMonarchId)) return;

    // 1. Self-Ransom from Dungeons BEFORE heavy trait/exclave/disposition work
    if (c.isImprisoned) {
      const inRebelWar = aiCtx?.activeWarLeaderIds
        ? aiCtx.activeWarLeaderIds.has(c.id)
        : (w.activeWars || []).some(
            (war) => war.attackerLeaderId === c.id || war.defenderLeaderId === c.id
          );
      if (w.realmState !== 'Civil War' && !inRebelWar) {
        const ransomCost = c.titleTier === 'King' || c.titleTier === 'Emperor' ? 420 : c.titleTier === 'Duke' ? 240 : 120;
        const cRealm = idx.realmByRulerId.get(c.id);
        const canUseCrown = Boolean(cRealm && (cRealm.treasury ?? 0) >= ransomCost);
        if (canUseCrown || (c.treasury || 0) >= ransomCost) {
          const captorId = c.liegeId || w.monarchId;
          const captor = captorId ? idx.charById.get(captorId) : undefined;
          if (captor && captor.id !== c.id) {
            if (canUseCrown && cRealm) {
              cRealm.treasury = Math.round(((cRealm.treasury ?? 0) - ransomCost) * 10) / 10;
              recordRealmBudgetExtra(cRealm, w, 'ransomsPaid', ransomCost);
              let aidCollected = 0;
              for (const v of idx.livingByRealm.get(cRealm.id) || []) {
                if (v.id !== c.id && (v.treasury || 0) >= 40) {
                  const vShare = Math.min(18, Math.round((v.treasury || 0) * 0.05));
                  if (vShare >= 2) {
                    v.treasury = Math.round(((v.treasury || 0) - vShare) * 10) / 10;
                    aidCollected += vShare;
                  }
                }
              }
              if (aidCollected > 0) {
                cRealm.treasury = Math.round(((cRealm.treasury ?? 0) + aidCollected) * 10) / 10;
                recordRealmBudgetExtra(cRealm, w, 'scutageAndAidsIncome', aidCollected);
              }
            } else {
              c.treasury = Math.round(((c.treasury || 0) - ransomCost) * 10) / 10;
            }
            captor.treasury = Math.round(((captor.treasury || 0) + ransomCost) * 10) / 10;
            c.isImprisoned = false;
            c.loyalty = 58;
            if (c.v17Traits) c.v17Traits = c.v17Traits.filter((t) => t !== 'Imprisoned');
            if (w.factions) {
              w.factions = w.factions
                .map((f) => ({ ...f, members: f.members.filter((m) => m !== c.id) }))
                .filter((f) => f.members.length > 0);
            }
            w.history.push({
              id: generateUniqueId('hist_ransom'),
              year: w.currentYear,
              title: `Ransom Paid: ${c.name}`,
              category: 'Dynastic Drama',
              description: `${c.name} paid a ${ransomCost}g ransom to ${captor.name} for freedom!`,
              primaryActorId: c.id,
              realmId: c.realmId,
            });
          }
        }
      }
      return;
    }

    const cTraits = collectAllCharacterTraits(c);
    const disp = computeDispositionModifiers(cTraits);
    const gravitasWeight = computeAIStrategyWeight(cTraits, 'SOVEREIGN_GRAVITAS');
    const rebellionWeight = computeAIStrategyWeight(cTraits, 'FACTION_REBELLION');

    const primaryRealm = idx.realmById.get(c.realmId);
    const isRealmMonarch = Boolean(primaryRealm && primaryRealm.rulerId === c.id);
    const isPlayerRealmVassal = Boolean(playerRealm && c.realmId === playerRealm.id && !isRealmMonarch);

    let heldExclaveProvs: Province[] = [];
    if (!isRealmMonarch) {
      if (precomputedExclaveProvsByCharId && precomputedExclaveByProvId) {
        const directProv = c.provinceId ? precomputedExclaveByProvId.get(c.provinceId) : undefined;
        const ownedProvs = precomputedExclaveProvsByCharId.get(c.id);
        if (directProv && ownedProvs) {
          heldExclaveProvs = ownedProvs.includes(directProv) ? ownedProvs : [directProv, ...ownedProvs];
        } else if (directProv) {
          heldExclaveProvs = [directProv];
        } else if (ownedProvs) {
          heldExclaveProvs = ownedProvs;
        }
      } else {
        heldExclaveProvs = (w.provinces || []).filter(
          (p) =>
            p.isExclave &&
            (p.id === c.provinceId || (idx.holdingsByOwner.get(c.id) || []).some((h) => h.provinceId === p.id))
        );
      }
    }
    const isInExclave = !isRealmMonarch && heldExclaveProvs.length > 0;

    // Dynamic loyalty drift for vassals (responds to character interactions, traits, affinity, house prestige & exclave separation)
    const effectiveLiegeId = c.liegeId || (!isRealmMonarch ? primaryRealm?.rulerId : undefined);
    if (effectiveLiegeId && !isRealmMonarch) {
      const liege = idx.charById.get(effectiveLiegeId);
      const targetLoyalty = computeDynamicLoyaltyTarget(c, w, { isInExclave, idx, houseCache });
      if (isInExclave && liege) {
        if (!c.opinions) c.opinions = {};
        if ((c.opinions[liege.id] ?? 0) > -45) {
          c.opinions[liege.id] = Math.max(-45, (c.opinions[liege.id] ?? 0) - 2);
        }
      }
      c.loyalty = Math.max(5, Math.min(100, Math.round((c.loyalty ?? targetLoyalty) * 0.72 + targetLoyalty * 0.28)));
    }

    // Organic Prestige progression & diminishing-returns fame decay + status trait piety/unrest pacing
    const stMech = getStatusTraitMechanics(c.statusTrait);
    const annualPrestigeNet = computeAnnualPrestigeNetDelta(c, w, idx);
    if (annualPrestigeNet !== 0) {
      c.prestige = Math.max(-200, Math.round(((c.prestige ?? 0) + annualPrestigeNet / 12) * 10) / 10);
    }
    if (stMech.annualPietyBonus !== 0) {
      c.piety = Math.max(0, Math.round(((c.piety || 0) + stMech.annualPietyBonus / 12) * 10) / 10);
    }
    const stressStep = getCharacterTraitAwareStressRelief(c) / 12;
    if (stressStep !== 0) {
      c.stress = Math.max(0, Math.min(300, Math.round(((c.stress || 0) + stressStep) * 10) / 10));
    }
    if (stMech.unrestDelta !== 0) {
      const ownedBurgs = idx.burgsByOwner.get(c.id) || [];
      for (const ob of ownedBurgs) {
        ob.unrest = Math.max(0, Math.min(100, Math.round(((ob.unrest || 0) + stMech.unrestDelta / 12) * 10) / 10));
      }
    }

    // 2. Emergency Bastard Legitimization & 3. Proactive Guardianship (only if character has children)
    if (c.children && c.children.length > 0) {
      const kids = c.children.map((id) => idx.charById.get(id)).filter(Boolean) as Character[];
      if (c.age > 45) {
        const hasLegitKid = kids.some((k) => k.isAlive && !k.isMonk && !(k.v17Traits || []).includes('Bastard'));
        if (!hasLegitKid) {
          const chosen = kids.find((k) => k.isAlive && (k.v17Traits || []).includes('Bastard'));
          if (chosen) {
            grantCharacterTrait(chosen, 'Legitimized_Bastard', 'v17Traits', { replaceConflicts: true });
            if (primaryRealm && primaryRealm.rulerId === c.id) {
              const sovRank = getRealmSovereignRank(primaryRealm, c.gender);
              const sovTier = c.titleTier || sovRank.titleTier;
              chosen.role = sovRank.isRoyalOrHigher ? 'Crown Heir' : 'Heir';
              const hStyle = getHeirStyleForRealm(primaryRealm, sovTier, chosen.gender || 'male');
              chosen.titleTier = hStyle.titleTier;
              chosen.title = hStyle.title;
            } else {
              chosen.role = 'Vassal Heir';
            }
            c.stress = Math.min(300, c.stress + 15);
            w.history.push({
              id: generateUniqueId('hist_legit'),
              year: w.currentYear,
              title: `Dynastic Legitimization: ${chosen.name}`,
              category: 'Dynastic Drama',
              description: `Facing dynastic extinction, ${c.name} issued a decree legitimizing ${chosen.name} as heir!`,
              primaryActorId: c.id,
              secondaryActorId: chosen.id,
              realmId: c.realmId,
            });
          }
        }
      }

      for (const kid of kids) {
        if (kid.isAlive !== false && kid.age >= 6 && kid.age < 16 && !kid.guardianId) {
          let potentialGuardians = guardianPoolByRealm?.get(c.realmId);
          if (!potentialGuardians) {
            const realmPool = idx.livingByRealm.get(c.realmId) || idx.livingChars;
            potentialGuardians = realmPool.filter((x) => x.age >= 25 && !x.isImprisoned && !x.isMonk);
            guardianPoolByRealm?.set(c.realmId, potentialGuardians);
          }
          if (potentialGuardians.length > 0) {
            const mentor = potentialGuardians[Math.floor(worldRand(w, 'ward_guardian', kid.id, 'pick') * potentialGuardians.length)];
            if (mentor.id !== kid.id) kid.guardianId = mentor.id;
          }
        }
      }
    }

    // 4. Intrigue Schemes (Gated by moral personality, AI archetype & trait weights)
    const arch = getArchetypeBehavioralProfile(c.aiArchetype);
    const intrigueStat = getCharacterV17Stat(c, 'INTRIGUE', w, idx);
    const hasMurderScruples =
      (cTraits.includes('Compassionate') || cTraits.includes('Honest') || cTraits.includes('Forgiving') || cTraits.includes('Just')) &&
      !(cTraits.includes('Vengeful') || cTraits.includes('Sadistic') || cTraits.includes('Deceitful') || cTraits.includes('Callous'));
    const hasSchemerNature =
      arch.schemeDesireMult >= 1.3 ||
      cTraits.includes('Deceitful') ||
      cTraits.includes('Sadistic') ||
      cTraits.includes('Callous') ||
      cTraits.includes('Vengeful') ||
      cTraits.includes('Master Schemer') ||
      cTraits.includes('Elusive Shadow');

    const murderOnCooldown =
      (c.lastMurderPlotYear !== undefined && w.currentYear - c.lastMurderPlotYear < 8) ||
      (w.lastGlobalAssassinationYear !== undefined && w.currentYear - w.lastGlobalAssassinationYear < 2);
    const rawMurderChance =
      hasMurderScruples || murderOnCooldown
        ? 0
        : Math.min(0.012, 0.0022 * gravitasWeight * disp.amb_mult * arch.schemeDesireMult * (hasSchemerNature ? 1.5 : 0.45));
    const plotBiasD1 = hasMurderScruples || murderOnCooldown
      ? 0
      : evaluateDispositionBias(c, 'plot_hostility', w, rawMurderChance);
    const murderChance = Math.max(0, Math.min(0.018, rawMurderChance * (1 + plotBiasD1)));

    if (!c.activeScheme && (intrigueStat >= 12 || (c.ambitionScore || 0) > 68 || hasSchemerNature)) {
      let rivalTarget: Character | undefined =
        c.rivalId ? idx.charById.get(c.rivalId) : undefined;
      if (rivalTarget && !rivalTarget.isAlive) rivalTarget = undefined;
      if (!rivalTarget && c.opinions && !hasMurderScruples && !murderOnCooldown) {
        for (const peerId in c.opinions) {
          if (c.opinions[peerId] < -55 && peerId !== c.id) {
            const p = idx.charById.get(peerId);
            if (p && p.isAlive) {
              rivalTarget = p;
              break;
            }
          }
        }
      }
      if (!rivalTarget && c.houseName && !hasMurderScruples && !murderOnCooldown) {
        if (aiCtx?.feudEnemyHousesByLowerHouse && aiCtx?.charsByLowerHouse) {
          const enemyHouses = aiCtx.feudEnemyHousesByLowerHouse.get(sanitizeHouseName(c.houseName).toLowerCase());
          if (enemyHouses && enemyHouses.size > 0) {
            for (const eh of enemyHouses) {
              const candList = aiCtx.charsByLowerHouse.get(eh);
              if (!candList) continue;
              const match = candList.find((p) => p.isAlive !== false && p.id !== c.id && p.age >= 16);
              if (match) {
                rivalTarget = match;
                break;
              }
            }
          }
        } else {
          rivalTarget = idx.livingChars.find(
            (p) => p.id !== c.id && p.age >= 16 && Boolean(areHousesInFeud(c.houseName, p.houseName, w))
          );
        }
      }
      let inBloodFeud = false;
      if (rivalTarget && c.houseName && rivalTarget.houseName) {
        if (aiCtx?.feudEnemyHousesByLowerHouse) {
          const ehSet = aiCtx.feudEnemyHousesByLowerHouse.get(sanitizeHouseName(c.houseName).toLowerCase());
          inBloodFeud = Boolean(ehSet?.has(sanitizeHouseName(rivalTarget.houseName).toLowerCase()));
        } else {
          inBloodFeud = Boolean(areHousesInFeud(c.houseName, rivalTarget.houseName, w));
        }
      }
      const baseEffectiveMurder = inBloodFeud ? Math.min(0.025, murderChance * 2.5) : murderChance;
      const chemD1 =
        rivalTarget && !hasMurderScruples && !murderOnCooldown
          ? computePairwiseChemistry(c, rivalTarget, w)
          : 0;
      // Negative chemistry amplifies hostility only when disposition_engine === 'LIVE'
      const chemMultD1 =
        getDepthFlag(w, 'disposition_engine') === 'LIVE'
          ? Math.max(0.65, Math.min(1.45, 1 - chemD1 * 0.35))
          : 1.0;
      const effectiveMurderChance = Math.min(0.03, baseEffectiveMurder * chemMultD1);
      if (rivalTarget && !hasMurderScruples && !murderOnCooldown && worldRand(w, 'scheme_start', c.id, 'murder') < effectiveMurderChance) {
        c.lastMurderPlotYear = w.currentYear;
        const usePoisonBanquet =
          (cTraits.includes('Sadistic') || cTraits.includes('Vengeful')) && worldRand(w, 'scheme_start', c.id, 'poison') < 0.35;
        c.activeScheme = {
          type: usePoisonBanquet ? 'Poison Banquet' : 'Murder',
          targetId: rivalTarget.id,
          targetName: rivalTarget.name,
          motive: inBloodFeud ? '40-Year House Blood Feud' : 'Blood Feud & Court Ambition',
          progress: 4,
          startedYear: w.currentYear,
          isCovert: true,
        };
      } else if (
        (c.knownCharacterSecrets?.some((s) => !s.usedForBlackmail && s.targetId !== c.id) ||
          (c.hooksHeld?.length || 0) > 0) &&
        !cTraits.includes('Honest') &&
        (c.lastIntrigueSchemeYear === undefined || w.currentYear - c.lastIntrigueSchemeYear >= 5) &&
        worldRand(w, 'scheme_start', c.id, 'blackmail') < Math.min(0.015, 0.0065 * gravitasWeight * arch.schemeDesireMult)
      ) {
        const usableSecret = c.knownCharacterSecrets?.find((s) => !s.usedForBlackmail && s.targetId !== c.id);
        const bmTarget = usableSecret
          ? idx.charById.get(usableSecret.targetId)
          : c.hooksHeld?.[0]?.targetId
          ? idx.charById.get(c.hooksHeld[0].targetId)
          : undefined;
        if (bmTarget && bmTarget.isAlive !== false && bmTarget.id !== c.id) {
          c.lastIntrigueSchemeYear = w.currentYear;
          c.activeScheme = {
            type: 'Blackmail',
            targetId: bmTarget.id,
            targetName: bmTarget.name,
            motive: usableSecret ? 'Extort Leveraged Secret' : 'Collect Hidden Debt',
            progress: 12,
            startedYear: w.currentYear,
            isCovert: true,
            secretLeveraged: usableSecret?.secret,
          };
        }
      } else if (
        rivalTarget &&
        rivalTarget.id !== c.id &&
        rivalTarget.age >= 16 &&
        !cTraits.includes('Honest') &&
        (c.lastIntrigueSchemeYear === undefined || w.currentYear - c.lastIntrigueSchemeYear >= 4) &&
        worldRand(w, 'scheme_start', c.id, 'intrigue') < Math.min(0.022, 0.011 * gravitasWeight * arch.schemeDesireMult)
      ) {
        c.lastIntrigueSchemeYear = w.currentYear;
        const pickRoll = worldRand(w, 'scheme_start', c.id, 'intrigue_kind');
        const schemeType =
          pickRoll < 0.45
            ? 'Fabricate Scandal'
            : 'Infiltrate Court';
        c.activeScheme = {
          type: schemeType,
          targetId: rivalTarget.id,
          targetName: rivalTarget.name,
          motive:
            schemeType === 'Fabricate Scandal'
              ? `Discredit ${rivalTarget.name} before the court`
              : `Establish informants inside ${rivalTarget.name}'s household`,
          progress: 10,
          startedYear: w.currentYear,
          isCovert: true,
        };
      } else if (
        isRealmMonarch &&
        w.holdings &&
        w.holdings.length > 0 &&
        !cTraits.includes('Content') &&
        !cTraits.includes('Honest') &&
        worldRand(w, 'scheme_start', c.id, 'claim') < Math.min(0.035, 0.018 * gravitasWeight * disp.amb_mult * arch.schemeDesireMult)
      ) {
        const logicalTargets = getLogicalClaimTargets(c, w, idx);
        const targetH = logicalTargets[0];
        const ownerChar = targetH?.ownerId ? idx.charById.get(targetH.ownerId) : undefined;
        if (targetH?.ownerId && targetH.ownerId !== c.id) {
          c.activeScheme = {
            type: 'Fabricate Claim',
            targetId: targetH.ownerId,
            targetName: ownerChar?.name || targetH.name,
            motive: `Strategic Claim over ${targetH.name}`,
            progress: 15,
            startedYear: w.currentYear,
            isCovert: true,
          };
        }
      }
    }

    // 5. Diversified Court Scandals & Embezzlement (rebalanced so embezzlement no longer dominates trials)
    const ps = w.politicalSystem;
    const antiCorruptionShield =
      (ps?.financialDisclosure === 'Real-Time Public Disclosure' ? 0.35 : 0) +
      (ps?.judiciary === 'Independent Judiciary & Oversight' ? 0.25 : 0) +
      (ps?.revolvingDoor === 'Mandatory Cooling-Off' ? 0.15 : 0) +
      (ps?.eGovernance === 'Open Data & E-Services' ? 0.15 : 0);
    // Sharply reduced from 6%/mo to 0.8%/mo so embezzlement is a real but uncommon scandal rather than every trial.
    const embezzlementChance = Math.max(0.002, 0.008 * (1 - antiCorruptionShield));

    if (
      (c.age ?? 0) >= 16 &&
      cTraits.includes('Greedy') &&
      c.courtPosition?.orbit !== 'NONE' &&
      !isRealmMonarch &&
      worldRand(w, 'scheme_start', c.id, 'embezzle') < embezzlementChance
    ) {
      const localRealm =
        primaryRealm ||
        (c.realmId ? idx.realmById.get(c.realmId) : undefined) ||
        (c.liegeId ? idx.realmByRulerId.get(c.liegeId) : undefined);
      const localRuler = localRealm?.rulerId ? idx.charById.get(localRealm.rulerId) : undefined;
      const localLiege = c.liegeId ? idx.charById.get(c.liegeId) : undefined;
      const monarch =
        (localRuler && localRuler.isAlive && localRuler.id !== c.id ? localRuler : undefined) ||
        (localLiege && localLiege.isAlive && localLiege.id !== c.id ? localLiege : undefined);
      const embezzledRealm = localRealm || (monarch ? idx.realmByRulerId.get(monarch.id) || idx.realmById.get(monarch.realmId) : undefined);
      const crownVault = embezzledRealm?.treasury ?? monarch?.treasury ?? 0;
      if (monarch && monarch.id !== c.id && crownVault > 400) {
        const stolen = Math.min(Math.round(crownVault * 0.05), 320);
        if (embezzledRealm?.treasury !== undefined) {
          embezzledRealm.treasury = Math.max(0, Math.round((embezzledRealm.treasury - stolen) * 10) / 10);
          recordRealmBudgetExtra(embezzledRealm, w, 'administrationAndJustice', stolen);
          recordRealmJournalEntry(embezzledRealm, w, {
            statementScope: 'Operating',
            debitAccount: 'Administration & Audit Loss',
            creditAccount: 'Crown Fisc Cash Vault',
            amount: stolen,
            memo: `Treasury embezzlement by ${c.name}`,
            counterparty: c.name,
          });
        } else {
          monarch.treasury = Math.max(0, Math.round(((monarch.treasury || 1000) - stolen) * 10) / 10);
        }
        c.treasury = Math.round(((c.treasury || 0) + stolen) * 10) / 10;
        const detectChance =
          0.50 +
          (ps?.financialDisclosure === 'Real-Time Public Disclosure' ? 0.25 : 0) +
          (ps?.mediaIndependence === 'Independent & Local Media' ? 0.20 : 0);
        const hasStrictDisclosure = ps?.financialDisclosure === 'Real-Time Public Disclosure';
        const hasFreePress = ps?.mediaIndependence === 'Independent & Local Media';
        const auditDC = Math.max(8, Math.min(20, Math.round(16 - Math.min(0.95, detectChance) * 8)));
        const coverupRoll = rollDiceCheck({
          statName: 'Embezzlement Cover-Up (Intrigue)',
          modifier: statToDiceModifier(c.baseIntrigue),
          dc: auditDC,
          rollMode: hasStrictDisclosure && hasFreePress ? 'disadvantage' : 'normal',
        });
        if (coverupRoll.tier === 'failure' || coverupRoll.tier === 'critical_failure') {
          JusticeEngine.accuse(monarch, c, 'Embezzlement', w);
          if (w.governanceHealth && embezzledRealm?.id === (w.playerRealmId || w.realms?.[0]?.id)) {
            w.governanceHealth.crisisCatalystMonths = Math.max(w.governanceHealth.crisisCatalystMonths || 0, 6);
            w.governanceHealth.crisisCatalystReason = `Embezzlement Scandal (${c.name})`;
          }
        }
      }
    } else if (
      (c.age ?? 0) >= 16 &&
      !isRealmMonarch &&
      c.courtPosition?.orbit !== 'NONE' &&
      worldRand(w, 'scheme_start', c.id, 'diverse_scandal') < 0.005
    ) {
      const localRealm =
        primaryRealm ||
        (c.realmId ? idx.realmById.get(c.realmId) : undefined) ||
        (c.liegeId ? idx.realmByRulerId.get(c.liegeId) : undefined);
      const localRuler = localRealm?.rulerId ? idx.charById.get(localRealm.rulerId) : undefined;
      if (localRuler && localRuler.isAlive && localRuler.id !== c.id) {
        const scandalPool: CrimeType[] = [];
        if (cTraits.includes('Ambitious')) scandalPool.push('Illegal Fortification', 'Succession Fraud', 'Private Warfare', 'Foreign Pension', 'Lèse-Majesté');
        if (cTraits.includes('Deceitful')) scandalPool.push('Foreign Pension', 'Bribery', 'Perjury', 'Succession Fraud', 'Smuggling', 'Relic Forgery', 'Seditious Libel');
        if (cTraits.includes('Wrathful') || cTraits.includes('Arrogant')) scandalPool.push('Unlawful Dueling', 'Border Raiding', 'Lèse-Majesté', 'Private Warfare', 'Seditious Libel');
        if (cTraits.includes('Greedy')) scandalPool.push('Unlawful Enclosure', 'Usury Predation', 'Smuggling', 'False Weights', 'Simony', 'Ransom Betrayal', 'Bribery');
        if (cTraits.includes('Cynical')) scandalPool.push('Heresy', 'Simony', 'Relic Forgery', 'Seditious Libel');
        if (cTraits.includes('Lustful')) scandalPool.push('Adultery', 'Heir Abduction');
        if (cTraits.includes('Sadistic') || cTraits.includes('Callous')) scandalPool.push('Plundering Allies', 'Arson', 'Unlawful Enclosure', 'Harbor Wrecking');
        if (cTraits.includes('Craven')) scandalPool.push('Banner Desertion', 'Refuse Levy');
        if (scandalPool.length === 0) {
          scandalPool.push('Lèse-Majesté', 'Bribery', 'Perjury', 'Smuggling', 'Tax Evasion', 'Unlawful Dueling', 'Border Raiding', 'Poaching');
        }
        const pickedCrime = scandalPool[Math.floor(worldRand(w, 'scheme_start', c.id, 'diverse_pick') * scandalPool.length)];
        if (CRIME_BY_ID.size > 0 && pickedCrime !== 'Embezzlement') {
          JusticeEngine.accuse(localRuler, c, pickedCrime, w);
        }
      }
    }

    // ==========================================
    // ECONOMIC CRISIS MANAGEMENT (GRAND STRATEGY AI)
    // ==========================================
    const fiscal = w.economy?.fiscalProfiles?.[c.id];
    const effectiveTreasury = isRealmMonarch && primaryRealm?.treasury !== undefined ? primaryRealm.treasury : (c.treasury || 0);

    // Trigger credit/recoinage if reserves < 65g OR runway < 5 months on a steep monthly deficit (e.g. Hafalund)
    const monthlyDeficitBurn =
      isRealmMonarch && (primaryRealm?.budget?.lastReport?.netBalance ?? 0) < -40
        ? Math.abs(primaryRealm!.budget!.lastReport!.netBalance)
        : 0;
    const lowRunway =
      monthlyDeficitBurn > 0 && effectiveTreasury < monthlyDeficitBurn * 5;

    if (fiscal && (effectiveTreasury < 65 || lowRunway)) {
      const isMonarch = c.id === w.monarchId;
      const isLandedRuler = isRealmMonarch || c.titleTier === 'Duke' || c.titleTier === 'Count';
      const isCrownBankrupt = Boolean(primaryRealm?.budget && primaryRealm.budget.bankruptcyUntilYear > w.currentYear);
      const lastLoanMo = isRealmMonarch
        ? primaryRealm?.budget?.lastLoanMonth ?? c.lastLoanMonth
        : c.lastLoanMonth;
      const loanCooldownOk = lastLoanMo === undefined || (w.month || 0) - lastLoanMo >= 12;
      let crisisResolved = false;

      // 0. SOVEREIGN DOMESTIC CREDIT POOL FIRST (for Monarchs facing Crown Fisc deficit)
      if (isRealmMonarch && primaryRealm && effectiveTreasury < 45 && !isCrownBankrupt && loanCooldownOk) {
        const domRes = takeDomesticRealmLoan(primaryRealm.id, w);
        if (domRes.success) {
          crisisResolved = true;
        }
      }

      // 1. ATTEMPT TO SECURE A BANK LOAN (Only landed rulers in actual deficit crisis)
      if (
        !crisisResolved &&
        !isCrownBankrupt &&
        loanCooldownOk &&
        isLandedRuler &&
        effectiveTreasury < 45 &&
        fiscal.netMonthlyCashflow < 0 &&
        w.economy &&
        w.economy.bankInstitutions
      ) {
        const monarchDebtMult = getMonarchBorrowDebaseMult(getMonarchPersonality(w, primaryRealm, c));
        if (fiscal.debtServicing < fiscal.totalRevenue * (0.34 * monarchDebtMult)) {
          const desiredLoan = Math.min(340, Math.max(110, Math.round((fiscal.totalRevenue || 20) * 5.2 * monarchDebtMult)));
          const curYr = w.currentYear || 1042;
          const eligibleBanks = [...w.economy.bankInstitutions]
            .filter(
              (bank) =>
                bank.isSolvent !== false &&
                bank.treasury >= desiredLoan &&
                (!bank.creditFreezeUntilYear || bank.creditFreezeUntilYear < curYr) &&
                !(c.realmId && bank.hostileRealmIds?.includes(c.realmId))
            )
            .sort((a, b) => (a.baseInterestRate || 0.08) - (b.baseInterestRate || 0.08));
          for (const bank of eligibleBanks) {
            const loanAmount = desiredLoan;
            const res = takeBankLoan(w, bank.id, c.id, loanAmount);
            if (res.success) {
              crisisResolved = true;
              w.history.push({
                id: generateUniqueId('hist_ai_loan'),
                year: w.currentYear,
                title: `Emergency Loan: ${c.name}`,
                category: 'Dynastic Drama',
                description: `${c.name} secured a ${loanAmount}g sovereign bond from ${bank.name} to avert bankruptcy.`,
                primaryActorId: c.id,
                realmId: c.realmId,
              });
              break;
            }
          }
        }
      }

      // 2. MONETARY DEBASEMENT (only in severe treasury crisis & minimum 3-year cooldown)
      if (!crisisResolved && isMonarch && w.economy && effectiveTreasury < 65) {
        const currentPurity = w.economy.realmCoinPurity[c.realmId] ?? 1.0;
        const lastDebaseYear = primaryRealm?.lastDebasementYear;
        const cooldownElapsed = lastDebaseYear === undefined || (w.currentYear - lastDebaseYear) >= 3;
        const debaseMult = getMonarchBorrowDebaseMult(getMonarchPersonality(w, primaryRealm, c));
        const willDebase =
          cooldownElapsed &&
          currentPurity > 0.45 &&
          (cTraits.includes('Greedy') ||
            cTraits.includes('Arbitrary') ||
            cTraits.includes('Callous') ||
            debaseMult >= 1.25 ||
            effectiveTreasury < 35);

        if (willDebase) {
          const { success, lumpSumGained, newPurity } = debaseCurrency(w, c.realmId, 0.1);
          if (success) {
            if (primaryRealm) primaryRealm.lastDebasementYear = w.currentYear;
            crisisResolved = true;
            w.history.push({
              id: generateUniqueId('hist_ai_debase'),
              year: w.currentYear,
              title: `Crown Debases Currency!`,
              category: 'Great Cataclysm',
              description: `Facing severe sovereign debt, ${c.name} ordered the royal mints to debase the currency to ${(newPurity * 100).toFixed(0)}% purity, seizing ${lumpSumGained}g bullion!`,
              primaryActorId: c.id,
              realmId: c.realmId,
            });
          }
        }
      }

      // 3. AUSTERITY MEASURES (Disband excess Men-at-Arms down to household guard floor in clean increments)
      const austerityGuardFloor =
        c.titleTier === 'King' || c.titleTier === 'Emperor' ? 250 :
        c.titleTier === 'Duke' ? 110 :
        c.titleTier === 'Count' ? 45 : 20;
      if (!crisisResolved && fiscal.netMonthlyCashflow < 0 && (c.menAtArms || 0) > austerityGuardFloor) {
        const prevTroops = c.menAtArms || 0;
        const deficit = Math.abs(fiscal.netMonthlyCashflow);
        const reducible = Math.max(0, prevTroops - austerityGuardFloor);
        const rawCut = Math.max(10, Math.round(deficit * 4));
        const troopsToFire = Math.min(reducible, rawCut);

        if (troopsToFire > 0) {
          c.menAtArms = Math.max(austerityGuardFloor, prevTroops - troopsToFire);
          c.prestige = Math.max(0, (c.prestige || 100) - 20);
          c.stress = Math.min(300, (c.stress || 0) + 15);

          if (troopsToFire >= 25 || troopsToFire >= Math.round(prevTroops * 0.2)) {
            const safeAusterityHouse = sanitizeHouseName(c.houseName);
            w.history.push({
              id: generateUniqueId('hist_ai_austerity'),
              year: w.currentYear,
              title: safeAusterityHouse ? `Austerity in House ${safeAusterityHouse}` : `Retrenchment of ${c.name}`,
              category: 'Dynastic Drama',
              description: `Unable to pay wages, ${c.name} disbanded ${pluralizeTroopCount(troopsToFire)} to balance the ledger.`,
              primaryActorId: c.id,
              realmId: c.realmId,
            });
          }
        }
      }
    }

    // 5B. PROACTIVE CROWN DEFICIT SCALING (Prevents AI realms bleeding into permanent bankruptcy or hoarding bloated armies)
    const isPlayerMonarch = Boolean(w.appMode === 'game' && w.playerRealmId && primaryRealm?.id === w.playerRealmId);
    if (isRealmMonarch && !isPlayerMonarch && primaryRealm?.budget?.lastReport) {
      const rep = primaryRealm.budget.lastReport;
      const grossRev =
        (rep.domainTax || 0) +
        (rep.vassalTax || 0) +
        (rep.scutageAndAidsIncome || 0) +
        (rep.customsTariffs || 0) +
        (rep.mintingIncome || 0) +
        (rep.tributeIncome || 0);
      const milSpend = (rep.armyMaintenance || 0) + (rep.armsAndSuppliesUpkeep || 0);
      const realmAtWarNow = (w.activeWars || []).some(
        (war) => war.attackerRealmId === primaryRealm.id || war.defenderRealmId === primaryRealm.id
      );
      const realmBurgCount = idx.burgsByRealm.get(primaryRealm.id)?.length || 1;
      const minMaAFloor = realmBurgCount <= 1 ? 12 : realmBurgCount <= 2 ? 22 : 45;
      const deficitThreshold = realmBurgCount <= 2 ? -1.5 : -6;
      const fiscalCap = computeFiscalMenAtArmsCap(primaryRealm, c, w);
      const severeDeficit = rep.netBalance < -50;

      if (
        severeDeficit ||
        (rep.netBalance < deficitThreshold && (primaryRealm.treasury || 0) < Math.max(95, grossRev * 3.5)) ||
        (rep.netBalance < -0.5 && (primaryRealm.treasury || 0) < 35)
      ) {
        primaryRealm.budget.armyMaintenanceRate = realmAtWarNow ? (severeDeficit ? 0.55 : 0.65) : 0.35;
        const affordableMaA = Math.min(
          fiscalCap,
          Math.max(
            minMaAFloor,
            Math.round((Math.max(6, grossRev) * (realmAtWarNow ? 0.62 : 0.38)) / 0.018)
          )
        );
        if ((c.menAtArms || 0) > affordableMaA && (severeDeficit || milSpend > grossRev * 0.45)) {
          const retainMult = severeDeficit ? 0.65 : 0.7;
          c.menAtArms = Math.max(affordableMaA, Math.round((c.menAtArms || 0) * retainMult));
        }
        if (!realmAtWarNow && w.armies) {
          w.armies = w.armies.filter((a) => !(a.realmId === primaryRealm.id && (a as any).isMercenary));
        }
      } else if (!realmAtWarNow && (primaryRealm.budget.armyMaintenanceRate || 1.0) > 0.65 && rep.netBalance < 5) {
        primaryRealm.budget.armyMaintenanceRate = 0.55;
      } else if (realmAtWarNow && (primaryRealm.treasury || 0) > 150) {
        primaryRealm.budget.armyMaintenanceRate = 1.0;
      }
    }

    // 6. Domestic Factions & Exclave Rebellion Coalitions (Weighted by FACTION_REBELLION, par_mult, and Exclave isolation)
    const realmMonarchId = primaryRealm?.rulerId || w.monarchId;
    const monarch = realmMonarchId ? idx.charById.get(realmMonarchId) : undefined;
    const myOpinionOfMonarch = monarch ? (c.opinions?.[monarch.id] ?? 15) : 15;
    const isFriendOfMonarch = Boolean(monarch && (c.friendId === monarch.id || myOpinionOfMonarch >= 35));
    const isRivalOrHostile = Boolean(monarch && (c.rivalId === monarch.id || myOpinionOfMonarch <= -15));
    const monarchGrav = monarch ? computeTotalGravitas(monarch.organicGravitas || { militaryAutonomy: 120, economicExtraction: 80, populistLoyalty: 100, lineagePrestige: 120, sovereignDebtHeld: 0 }) : 350;
    const cGrav = computeTotalGravitas(c.organicGravitas || { militaryAutonomy: 60, economicExtraction: 35, populistLoyalty: 65, lineagePrestige: 80, sovereignDebtHeld: 0 });
    const gravitasDeterrence = monarchGrav > cGrav * 1.85 ? 0.5 : 1.0;

    const passivePeaceful = (cTraits.includes('Craven') || cTraits.includes('Content') || cTraits.includes('Trusting')) && !isInExclave;
    const loyaltyGate = isInExclave ? 38 : 24;
    const factionProb = Math.min(
      0.08,
      (passivePeaceful ? 0.002 : 0.012) * rebellionWeight * disp.par_mult * gravitasDeterrence * (isInExclave ? 1.6 : 1.0)
    );
    const isLandedPeer = !isRealmMonarch && c.age >= 16 && (c.titleTier === 'Duke' || c.titleTier === 'Count' || isPlayerRealmVassal);

    if (
      isLandedPeer &&
      monarch &&
      (!isFriendOfMonarch || isInExclave) &&
      ((c.loyalty ?? 58) < loyaltyGate || isRivalOrHostile || isInExclave) &&
      ((c.ambitionScore || 50) > 45 || cTraits.includes('Ambitious') || isRivalOrHostile || isInExclave) &&
      worldRand(w, 'faction_join', c.id, 'prob') < factionProb
    ) {
      if (!w.factions) w.factions = [];
      let faction = w.factions.find((f) => f.members.includes(c.id) || f.leaderId === c.id);
      if (!faction) {
        const safeFactionHouse = sanitizeHouseName(c.houseName);
        const housePactLabel = safeFactionHouse ? `House ${safeFactionHouse}` : c.name;
        const factionNames = isInExclave
          ? [
              `The ${heldExclaveProvs[0].name} Separatist League`,
              `${housePactLabel}'s Frontier Compact`,
              'The Severed Marches Coalition',
            ]
          : [
              'The Liberty League',
              'The Baronial Fronde',
              'The Sovereign Compact',
              `${housePactLabel}'s Pact`,
            ];
        const existingFactionNames = new Set(w.factions.map((f) => f.name.toLowerCase()));
        const unusedNames = factionNames.filter((n) => !existingFactionNames.has(n.toLowerCase()));
        const chosenName =
          unusedNames.length > 0
            ? unusedNames[w.factions.length % unusedNames.length]
            : `${housePactLabel}'s ${isInExclave ? 'Marches' : 'Noble'} Coalition`;
        faction = {
          id: generateUniqueId('fact'),
          leaderId: c.id,
          name: chosenName,
          members: [c.id],
          ultimatumIssued: false,
        };
        w.factions.push(faction);
        w.history.push({
          id: generateUniqueId('hist_faction'),
          year: w.currentYear,
          title: `Faction Formed: ${chosenName}`,
          category: 'Dynastic Drama',
          description: isInExclave
            ? `Isolated from royal protection in ${heldExclaveProvs[0].name}, ${c.name} rallied discontented locals into ${chosenName}.`
            : `Discontented nobles led by ${c.name} founded ${chosenName} to check royal overreach.`,
          primaryActorId: c.id,
          realmId: c.realmId,
        });
      } else if (faction.leaderId === c.id) {
        const realmPeers = idx.livingByRealm.get(c.realmId) || [];
        const potentialMember = realmPeers.find(
          (x) =>
            !faction!.members.includes(x.id) &&
            x.id !== monarch.id &&
            x.friendId !== monarch.id &&
            (x.opinions?.[monarch.id] ?? 15) < 15 &&
            ((x.loyalty ?? 58) < 42 || (x.opinions?.[monarch.id] ?? 0) <= -20)
        );
        if (potentialMember) {
          faction.members.push(potentialMember.id);
        }
      }

      const standingIdx = { burgsByOwner: idx.burgsByOwner, childrenByLiege: idx.vassalsByLiege };
      const factionLevies = faction.members.reduce((acc, mid) => {
        const noble = idx.charById.get(mid);
        return acc + (noble ? calculateCharacterFeudalStanding(noble, w, standingIdx).totalLevies : 0);
      }, 0);

      const crownLevies = monarch ? calculateCharacterFeudalStanding(monarch, w, standingIdx).totalLevies : 500;
      const ultimatumThreshold = isInExclave ? 0.55 : monarchGrav >= 650 ? 0.95 : 0.80;

      if (factionLevies > crownLevies * ultimatumThreshold && !faction.ultimatumIssued) {
        faction.ultimatumIssued = true;
        w.history.push({
          id: generateUniqueId('hist_ultimatum'),
          year: w.currentYear,
          title: `Ultimatum: ${faction.name}`,
          category: 'Dynastic Drama',
          description: `The ${faction.name} coalition has massed its armies and issued an ultimatum to the Crown demanding autonomous liberties!`,
          realmId: c.realmId,
        });

        if (monarch && (collectAllCharacterTraits(monarch).includes('Craven') || (w.hegemony || 1) < 0.75)) {
          if (primaryRealm?.realmLaws) {
            primaryRealm.realmLaws.authority = 'Autonomous';
          }
          if (w.realmLaws && (!w.playerRealmId || w.playerRealmId === primaryRealm?.id)) {
            w.realmLaws.authority = 'Autonomous';
          }
          w.factions = w.factions.filter((f) => f.id !== faction!.id);
        } else {
          w.realmState = 'Civil War';
        }
      }
    }

    // 6B. Exclave Secession Revolt: Strictly gated to Annual Checks, Genuine Disloyalty & 8-Year Realm Cooldown
    const isAnnualTick = (w.month || 1) % 12 === 1;
    const startYear = w.settings?.year ?? 1042;
    const curYear = w.currentYear || startYear;
    const gracePeriodClear = curYear >= startYear + 4; // Zero secessions in first 4 years
    const lastSecession = primaryRealm?.lastSecessionYear ?? -999;
    const realmCooldownClear = curYear - lastSecession >= 8; // Max 1 secession per realm per 8 years

    const crownAuth = primaryRealm?.realmLaws?.authority || w.realmLaws?.authority || 'Limited';
    const isCrownAuthorityExtremelyLimited =
      crownAuth === 'Autonomous' || (w.hegemony ?? 1) < 0.55;

    if (
      isAnnualTick &&
      gracePeriodClear &&
      realmCooldownClear &&
      isInExclave &&
      !isRealmMonarch &&
      isCrownAuthorityExtremelyLimited &&
      c.age >= 16 &&
      heldExclaveProvs[0]
    ) {
      const standingIdxSec = { burgsByOwner: idx.burgsByOwner, childrenByLiege: idx.vassalsByLiege };
      const rebelStrength = calculateCharacterFeudalStanding(c, w, standingIdxSec).totalLevies + (c.menAtArms || 0);
      const overlordMonarch = primaryRealm?.rulerId ? idx.charById.get(primaryRealm.rulerId) : undefined;
      const crownStrength = overlordMonarch
        ? calculateCharacterFeudalStanding(overlordMonarch, w, standingIdxSec).totalLevies + (overlordMonarch.menAtArms || 0)
        : 500;

      // 1. Must be genuinely disloyal (opinions of monarch < -15 and loyalty <= 28)
      const monarchId = primaryRealm?.rulerId;
      const opinionOfMonarch = monarchId ? (c.opinions?.[monarchId] ?? 0) : 0;
      const isGenuinelyDisloyal = (c.loyalty ?? 55) <= 20 && opinionOfMonarch < -30;

      // 2. High military confidence: Rebel force must clearly overpower the crown's local strength
      const isConfidentToSecede = rebelStrength >= Math.max(160, crownStrength * 1.25);

      // 3. Extreme desperation: Tyranny must be high AND the lord must actively hate the liege
      const isDesperateToSecede =
        (c.loyalty ?? 55) <= 10 && opinionOfMonarch < -55 && (primaryRealm?.tyranny ?? 0) >= 60;

      // Annual probability (not monthly!)
      if (
        isGenuinelyDisloyal &&
        (isConfidentToSecede || isDesperateToSecede) &&
        worldRand(w, 'exclave_rebel', c.id, 'trigger') < 0.03 * Math.max(0.5, rebellionWeight)
      ) {
        triggerExclaveRebellion(c, heldExclaveProvs[0], w);
        return;
      }
    }

    // 7. Sovereign External Claims & Trait-Gated Diplomacy-Aware Wars + Breakaway Reclamation
    const activeWarCount = (w.activeWars || []).length;
    const maxConcurrentWars = Math.max(1, Math.min(2, Math.floor((w.realms?.length || 2) / 5)));
    const realmOnWarCooldown =
      primaryRealm?.lastWarDeclaredYear !== undefined &&
      w.currentYear - primaryRealm.lastWarDeclaredYear < 7;
    const lastGlobalWarYear =
      aiCtx?.lastGlobalWarYear !== undefined
        ? aiCtx.lastGlobalWarYear
        : Math.max(0, ...(w.realms || []).map((r) => r.lastWarDeclaredYear || 0));
    const globalWarPacingCooldown = lastGlobalWarYear > 0 && w.currentYear - lastGlobalWarYear < 1;

    const reclamationClaim =
      isRealmMonarch && c.age >= 16 && c.claims?.length
        ? c.claims.find((cl) => {
            if (cl.revokedByDecree) return false;
            const h = idx.holdingById.get(cl.holdingId);
            const owner = h ? idx.charById.get(h.ownerId) : undefined;
            if (!h || !owner || !owner.isAlive || owner.realmId === c.realmId) return false;
            const ownerRealm = idx.realmById.get(owner.realmId);
            if (!owner.realmId.startsWith('realm_sec') && !ownerRealm?.foundedBySecession) return false;
            if (RealmDiplomacyEngine.areRealmsAllied(c.realmId, owner.realmId, w)) return false;
            if (RealmDiplomacyEngine.isUnderTruce(c.realmId, owner.realmId, w)) return false;
            return !ClaimAndWarEngine.isTargetAlreadyOverwhelmedOrAttackerBusy(c.realmId, owner.realmId, w);
          })
        : undefined;

    if (isRealmMonarch && c.age >= 16 && (!realmOnWarCooldown || Boolean(reclamationClaim)) && w.holdings && w.holdings.length > 0) {
      const canFabricateClaims =
        !realmOnWarCooldown &&
        !cTraits.includes('Content') &&
        !(cTraits.includes('Honest') && !cTraits.includes('Ambitious') && !cTraits.includes('Wrathful'));
      const claimMotivation =
        (cTraits.includes('Ambitious') || cTraits.includes('Wrathful') || cTraits.includes('Greedy') || c.aiArchetype === 'Warmonger Vanguard' ? 1.5 : 0.45) *
        disp.amb_mult;

      if (
        canFabricateClaims &&
        (!c.claims || c.claims.length < 3) &&
        (c.treasury || 0) >= 320 &&
        worldRand(w, 'claim_fab', c.id, 'gate') < Math.min(0.025, 0.006 * claimMotivation)
      ) {
        const logicalCandidates = getLogicalClaimTargets(c, w, idx);
        if (logicalCandidates.length > 0) {
          const topSlice = logicalCandidates.slice(0, Math.min(3, logicalCandidates.length));
          const targetH = topSlice[Math.floor(worldRand(w, 'claim_fab', c.id, 'pick') * topSlice.length)];
          ClaimAndWarEngine.fabricateClaim(c, targetH, w);
        }
      }

      const isCrownBankruptAI = Boolean(primaryRealm?.budget && primaryRealm.budget.bankruptcyUntilYear > w.currentYear);
      const realmWarExhaustion = primaryRealm?.warExhaustion || 0;
      const hasLandedSettlements = (idx.burgsByRealm.get(c.realmId)?.length || 0) > 0;
      const crownFiscAvail = primaryRealm?.treasury ?? c.treasury ?? 0;

      if (
        !isInitialPeaceGraceActive(w) &&
        (!globalWarPacingCooldown || Boolean(reclamationClaim)) &&
        hasLandedSettlements &&
        activeWarCount < maxConcurrentWars &&
        !isCrownBankruptAI &&
        (realmWarExhaustion < 40 || Boolean(reclamationClaim)) &&
        !ClaimAndWarEngine.isRealmInActiveWar(c.realmId, w) &&
        c.claims &&
        c.claims.length > 0 &&
        crownFiscAvail >= (reclamationClaim ? 120 : 280) &&
        (c.menAtArms || 0) >= (reclamationClaim ? 20 : 45)
      ) {
        const activeWarHoldingTargets = new Set<string>();
        for (const wr of w.activeWars || []) {
          for (const hid of wr.targetHoldingIds || []) activeWarHoldingTargets.add(hid);
        }
        const primarySovTier = primaryRealm ? getRealmSovereignRank(primaryRealm, c.gender).titleTier : c.titleTier;
        const isStrivingForHigherTitle =
          primarySovTier === 'Count' ||
          primarySovTier === 'Baron' ||
          primarySovTier === 'Mayor' ||
          primarySovTier === 'Duke' ||
          Boolean(primaryRealm?.foundedBySecession || primaryRealm?.id.startsWith('realm_sec'));

        const eligibleClaims = (c.claims || []).filter((cl) => {
          if (cl.revokedByDecree) return false;
          const h = idx.holdingById.get(cl.holdingId);
          const owner = h ? idx.charById.get(h.ownerId) : undefined;
          if (!h || !owner || !owner.isAlive || owner.id === c.id) return false;
          if (owner.realmId === c.realmId) return false;
          if (owner.id === c.spouseId || owner.id === c.friendId) return false;
          if ((h.contestCooldownUntilYear || 0) > w.currentYear) return false;
          if (activeWarHoldingTargets.has(h.id)) return false;
          if (RealmDiplomacyEngine.areRealmsAllied(c.realmId, owner.realmId, w)) return false;
          if (RealmDiplomacyEngine.isUnderTruce(c.realmId, owner.realmId, w)) return false;
          if (ClaimAndWarEngine.isTargetAlreadyOverwhelmedOrAttackerBusy(c.realmId, owner.realmId, w)) return false;
          if (!isTargetWithinLogicalWarReach(c.realmId, h, cl, w)) return false;
          const existingWar = ClaimAndWarEngine.findActiveWarBetweenRealms(c.realmId, owner.realmId, w);
          if (existingWar && existingWar.targetHoldingIds.includes(h.id)) return false;
          // Strongly avoid pressing wars directly on an intact foreign country's capital
          const targetR = idx.realmById.get(owner.realmId);
          const targetBurgs = idx.burgsByRealm.get(owner.realmId) || [];
          const hBurg = targetBurgs.find((b) => b.id === h.id || `holding_${b.id}` === h.id);
          const isForeignCap = Boolean(hBurg?.isCapital || (targetR && hBurg && targetR.capitalBurgId === hBurg.id));
          if (isForeignCap && targetBurgs.length > 2 && !cl.isAncestral) return false;
          return true;
        });

        // Counties, duchies, and breakaway states strongly prioritize De Jure claims toward their higher title
        if (eligibleClaims.length > 1) {
          eligibleClaims.sort((a, b) => {
            const aDeJure = a.isDeJure ? 1 : 0;
            const bDeJure = b.isDeJure ? 1 : 0;
            if (isStrivingForHigherTitle && bDeJure !== aDeJure) return bDeJure - aDeJure;
            return (b.isStrong ? 1 : 0) - (a.isStrong ? 1 : 0);
          });
        }
        const claimToPress = reclamationClaim || eligibleClaims[0];
        if (claimToPress) {
          const h = idx.holdingById.get(claimToPress.holdingId);
          const targetOwner = h ? idx.charById.get(h.ownerId) : undefined;
          const targetRealmObj = targetOwner ? idx.realmById.get(targetOwner.realmId) : undefined;
          const targetSovereign = targetRealmObj?.rulerId ? idx.charById.get(targetRealmObj.rulerId) : targetOwner;
          const isBreakawayReclamation = Boolean(
            targetOwner?.realmId.startsWith('realm_sec') || targetRealmObj?.foundedBySecession
          );
          const isEnemyState = targetOwner ? RealmDiplomacyEngine.areRealmsEnemies(c.realmId, targetOwner.realmId, w) : false;
          const isTargetExcommunicated = Boolean(targetSovereign?.isExcommunicated);
          const targetOp = targetOwner ? (c.opinions?.[targetOwner.id] ?? 0) : 0;

          const targetHoldsOwnRelic = Boolean(
            targetRealmObj &&
              (w.sacredRelics || []).some(
                (sr) =>
                  sr.originReligionId === (primaryRealm?.religionId || c.religionId) &&
                  sr.holderRealmId === targetRealmObj.id &&
                  targetRealmObj.religionId !== sr.originReligionId
              )
          );
          const deJureScore = isStrivingForHigherTitle && claimToPress.isDeJure ? 0.35 : claimToPress.isDeJure ? 0.16 : 0;
          const grievanceScore =
            (isEnemyState ? 0.25 : 0) +
            (targetOwner?.id === c.rivalId ? 0.22 : targetOp <= -35 ? 0.12 : 0) +
            (claimToPress.isAncestral ? 0.18 : 0) +
            (targetHoldsOwnRelic ? 0.22 : 0) +
            (isTargetExcommunicated && (cTraits.includes('Zealous') || c.piety >= 40) ? 0.28 : 0);
          const isPacifist = cTraits.includes('Content') || cTraits.includes('Craven') || cTraits.includes('Calm');
          const isWarmonger =
            cTraits.includes('Ambitious') ||
            cTraits.includes('Wrathful') ||
            cTraits.includes('Brave') ||
            cTraits.includes('Aggressive Attacker') ||
            arch.warDesireMult >= 1.3;
          const personalityBase = isBreakawayReclamation ? 0.85 : isPacifist ? 0.18 : isWarmonger ? 0.62 : 0.38;
          const actorRel = ReligionEngine.getCompiledReligion(w, c.religionId || primaryRealm?.religionId || primaryRealm?.religion);
          const warDesireRelMult = actorRel?.warDesireMult ?? 1.0;
          const monarchWarMult = getMonarchWarAppetite(getMonarchPersonality(w, primaryRealm, c));
          const d4InstLive = getDepthFlag(w, 'institutional_memory') === 'LIVE';
          const realmPersonaMult =
            d4InstLive && primaryRealm
              ? 0.78 + getOrCreateRealmMemory(primaryRealm, w).persona.martial * 0.44
              : 1.0;
          const grudgeHarms =
            d4InstLive && targetOwner
              ? (c.grudges || [])
                  .filter((g) => g.targetId === targetOwner.id)
                  .map((g) => ({ magnitude: Math.abs(g.value || 10) / 100, ageYears: Math.max(0, (120 - (g.months || 60)) / 12) }))
              : [];
          const grudgeBoost =
            grudgeHarms.length > 0
              ? Math.min(0.25, computeDecayedGrudgeScore(grudgeHarms, 1.0) * 0.2)
              : 0;
          const motive = Math.min(
            1.0,
            (personalityBase + deJureScore + grievanceScore + grudgeBoost) *
              disp.amb_mult *
              arch.warDesireMult *
              warDesireRelMult *
              monarchWarMult *
              realmPersonaMult
          );

          // Gate 2: READINESS (Crown Cashflow, Reserve Buffer, Credit Solvency, Exhaustion)
          const ownNetBalance = primaryRealm?.budget?.lastReport?.netBalance ?? 0;
          const creditFrozenContinent = (w.economy?.bankInstitutions || []).some(
            (bk) => (bk.creditFreezeUntilYear || 0) >= w.currentYear
          );
          const fiscalHealthy =
            ownNetBalance >= -25 &&
            crownFiscAvail >= (reclamationClaim ? 120 : creditFrozenContinent ? 420 : 280);
          const readiness = !fiscalHealthy && !isBreakawayReclamation
            ? 0
            : Math.max(0.15, Math.min(1.0, (1 - realmWarExhaustion / 65) * (ownNetBalance < -10 ? 0.55 : 1.0) * (creditFrozenContinent ? 0.65 : 1.0)));

          // Gate 3: OPPORTUNITY (Coalition-Adjusted Relative Martial Ratio, Target Preoccupation, Prestige Deterrence)
          const targetRealmIdForBal = targetRealmObj?.id || targetOwner?.realmId || '';
          const warBal =
            targetRealmIdForBal && c.realmId !== targetRealmIdForBal
              ? evaluateOffensiveWarPowerBalance(c.realmId, targetRealmIdForBal, w)
              : null;
          const ownStanding = calculateCharacterFeudalStanding(c, w, { burgsByOwner: idx.burgsByOwner, childrenByLiege: idx.vassalsByLiege });
          const targetStanding = targetSovereign
            ? calculateCharacterFeudalStanding(targetSovereign, w, { burgsByOwner: idx.burgsByOwner, childrenByLiege: idx.vassalsByLiege })
            : { menAtArms: 120, demesneLevies: 200, vassalLevies: 100, totalLevies: 420 };
          const ownPower = warBal ? warBal.atkPower : Math.max(120, ownStanding.menAtArms + ownStanding.totalLevies);
          const targetPower = warBal ? warBal.defPower : Math.max(100, targetStanding.menAtArms + targetStanding.totalLevies);
          const powerRatio = ownPower / Math.max(100, targetPower);

          // Hard military sanity floor: never declare offensive war into overwhelming coalition strength
          if (powerRatio < (isBreakawayReclamation ? 0.50 : 0.68)) {
            return;
          }

          const targetAtWar = targetRealmObj ? ClaimAndWarEngine.isRealmInActiveWar(targetRealmObj.id, w) : false;
          const targetDistractedBonus =
            (targetAtWar ? 0.25 : 0) +
            (targetRealmObj?.clericalDossier?.interdictActive ? 0.20 : 0) +
            ((targetRealmObj?.budget?.bankruptcyUntilYear || 0) >= w.currentYear ? 0.22 : 0);
          const targetPrestige = getPrestigeRank(targetOwner?.prestige);
          const prestigeDeterrence = Math.max(0.60, 1 - targetPrestige.diplomaticBonus * 0.015);
          const rawOpportunity =
            (powerRatio >= 1.15 ? 0.65 : powerRatio >= 0.85 ? 0.45 : isBreakawayReclamation ? 0.52 : 0.20) +
            targetDistractedBonus;
          const opportunity = Math.min(1.0, rawOpportunity * prestigeDeterrence);

          // Convergent War Probability: Motive × Readiness × Opportunity (+ D1 additive bias)
          const baseConvergentProb = Math.min(
            0.1,
            0.011 * motive * readiness * opportunity * Math.max(0.5, rebellionWeight * 0.7)
          );
          const warBiasD1 = evaluateDispositionBias(c, 'war_utility', w, baseConvergentProb);
          const convergentProb = Math.max(0, Math.min(0.12, baseConvergentProb * (1 + warBiasD1)));
          if (worldRand(w, 'war_join', c.id, 'convergent') < convergentProb) {
            const warType: ActiveWar['warType'] = isTargetExcommunicated
              ? 'holy_league'
              : isBreakawayReclamation
              ? 'liberation'
              : 'claim';
            ClaimAndWarEngine.declareClaimantWar(c, claimToPress, w, { warType });
          }
        }
      }
    }
  }
}

// ============================================
// 10. CIVIL WAR & FOREIGN INVASIONS
// ============================================

export class CivilWarEngine {
  static resolve(w: WorldState): void {
    const activeFaction = (w.factions || []).find((f) => f.ultimatumIssued);
    if (!activeFaction) {
      w.realmState = 'Balanced Feudalism';
      return;
    }
    const factionLeader = w.characters.find((c) => c.id === activeFaction.leaderId);
    const monarchRealm = w.realms?.find((r) => r.id === factionLeader?.realmId) || w.realms?.find((r) => r.rulerId === w.monarchId);
    const monarch = w.characters.find((c) => c.id === (monarchRealm?.rulerId || w.monarchId));
    if (!monarch) {
      w.realmState = 'Balanced Feudalism';
      return;
    }
    if (monarchRealm?.lastCivilWarYear !== undefined && w.currentYear - monarchRealm.lastCivilWarYear < 6) {
      activeFaction.ultimatumIssued = false;
      w.realmState = 'Balanced Feudalism';
      return;
    }
    if (monarchRealm) monarchRealm.lastCivilWarYear = w.currentYear;

    const rebelMembers = activeFaction.members
      .map((mid) => w.characters.find((c) => c.id === mid))
      .filter(Boolean) as Character[];
    if (rebelMembers.length === 0) {
      w.factions = (w.factions || []).filter((f) => f.id !== activeFaction.id);
      w.realmState = 'Balanced Feudalism';
      return;
    }

    const rebelLevies = rebelMembers.reduce(
      (acc, m) => acc + calculateCharacterFeudalStanding(m, w).totalLevies,
      0
    );
    const monarchLevies = calculateCharacterFeudalStanding(monarch, w).totalLevies;

    const rebelLeaderObj = w.characters.find((c) => c.id === activeFaction.leaderId);
    const uprisingRatioMod = Math.max(
      -6,
      Math.min(6, Math.round(Math.log2(Math.max(10, rebelLevies) / Math.max(10, monarchLevies)) * 4))
    );
    const rebelCmdMod =
      statToDiceModifier(rebelLeaderObj?.baseMartial ?? 10) +
      Math.round(statToDiceModifier(rebelLeaderObj?.baseDiplomacy ?? 10) * 0.5) +
      (uprisingRatioMod > 0 ? uprisingRatioMod : 0);
    const crownCmdMod =
      statToDiceModifier(monarch.baseMartial ?? 10) +
      Math.round(statToDiceModifier(monarch.baseDiplomacy ?? 10) * 0.5) +
      (uprisingRatioMod < 0 ? -uprisingRatioMod : 0);
    const uprisingRoll = rollOpposedBattleDice2d10(rebelCmdMod, crownCmdMod, undefined, {
      attMode: rebelLevies >= monarchLevies * 1.4 ? 'advantage' : rebelLevies <= monarchLevies * 0.6 ? 'disadvantage' : 'normal',
      defMode: monarchLevies >= rebelLevies * 1.4 ? 'advantage' : monarchLevies <= rebelLevies * 0.6 ? 'disadvantage' : 'normal',
    });

    if (uprisingRoll.margin > 0 || (uprisingRoll.margin === 0 && rebelLevies > monarchLevies)) {
      const rebelLeader = w.characters.find((c) => c.id === activeFaction.leaderId);
      const capitalHolding = w.holdings?.find((h) => h.ownerId === monarch.id);

      if (rebelLeader && capitalHolding) {
        const rebellionClaim = {
          holdingId: capitalHolding.id,
          claimantId: rebelLeader.id,
          isPressed: true,
          isStrong: true,
        };

        ClaimAndWarEngine.declareClaimantWar(rebelLeader, rebellionClaim, w);

        w.history.push({
          id: generateUniqueId('hist_cw_start'),
          year: w.currentYear,
          title: `Civil War Erupts!`,
          category: 'War & Conquest',
          description: `The ${activeFaction.name} has raised their banners in open rebellion against the Crown! Armies are on the march.`,
          realmId: monarch.realmId,
        });
      }
      w.factions = (w.factions || []).filter((f) => f.id !== activeFaction.id);
    } else {
      w.realmState = 'Absolute Autocracy';
      for (const rebel of rebelMembers) {
        rebel.isImprisoned = true;
        if (!rebel.v17Traits) rebel.v17Traits = [];
        if (!rebel.v17Traits.includes('Imprisoned')) rebel.v17Traits.push('Imprisoned');
      }
      w.history.push({
        id: generateUniqueId('hist_cw_crushed'),
        year: w.currentYear,
        title: `Civil War: Rebellion Crushed!`,
        category: 'War & Conquest',
        description: `The royal host smashed the rebel coalition! All traitorous lords cast into dungeons.`,
        realmId: monarch.realmId,
      });
    }

    w.factions = (w.factions || []).filter((f) => f.id !== activeFaction.id);
  }
}

export class ForeignInvasionEngine {
  static step(w: WorldState, _monthsDelta: number = 1): void {
    // Off-map phantom invasions disabled: all warfare must originate from real realms on the map.
    if (w.realmState === 'Foreign Invasion') {
      w.realmState = 'Balanced Feudalism';
    }
  }
}
// ============================================
// 11. DEEP SUCCESSION LAW ENGINE
// ============================================

export class SuccessionEngine {
  static getSuccessionLine(ruler: Character, world: WorldState): Character[] {
    const rulerRealm = world.realms?.find((r) => r.id === ruler.realmId || r.rulerId === ruler.id);
    const laws = rulerRealm?.realmLaws || world.realmLaws || {
      succession: 'Partition',
      gender: 'Agnatic-Cognatic',
      authority: 'Limited',
      justice: 'Traditional',
    };
    const rulerCult = CultureEngine.getCompiledCulture(world, rulerRealm?.cultureId || rulerRealm?.culture || ruler.cultureId);
    const effectiveSuccession = rulerRealm?.realmLaws?.succession || rulerRealm?.successionLaw || rulerCult?.preferredSuccession || laws.succession;

    let candidates: Character[] = [];

    const isDisqualified = (c: Character) => {
      if (!c.isAlive || c.isMonk || c.isBanished) return true;
      const traits = c.v17Traits || c.personalityTraits || [];
      return traits.includes('Bastard') && !traits.includes('Legitimized_Bastard');
    };

    // 1. SENIORITY (prioritizes living adults age >= 18 by age descending within same realm & dynasty)
    if (effectiveSuccession === 'Seniority') {
      candidates = world.characters.filter(
        (x) =>
          x.houseName === ruler.houseName &&
          x.realmId === ruler.realmId &&
          x.id !== ruler.id &&
          !isDisqualified(x)
      );
      candidates.sort((a, b) => {
        const adultDiff = (b.age >= 18 ? 1 : 0) - (a.age >= 18 ? 1 : 0);
        if (adultDiff !== 0) return adultDiff;
        return b.age - a.age;
      });

      if (laws.gender === 'Agnatic') {
        candidates = candidates.filter((c) => c.gender === 'male');
      }
      return candidates;
    }

    // 2. ELECTIVE
    if (effectiveSuccession === 'Elective') {
      const potentialCandidates = world.characters.filter(
        (x) =>
          !isDisqualified(x) &&
          x.realmId === ruler.realmId &&
          ((x.houseName === ruler.houseName) || (ruler.vassalIds || []).includes(x.id))
      );

      let eligibleCandidates = potentialCandidates;
      if (laws.gender === 'Agnatic') {
        eligibleCandidates = potentialCandidates.filter((c) => c.gender === 'male');
      }

      if (eligibleCandidates.length === 0) return [];

      const electors = [
        ruler,
        ...world.characters.filter((c) => c.isAlive && (ruler.vassalIds || []).includes(c.id)),
      ];

      const votes: Record<string, number> = {};
      for (const cand of eligibleCandidates) votes[cand.id] = 0;

      for (const elector of electors) {
        if (!elector.isAlive || elector.isImprisoned) continue;
        const electorDiplomacy = elector.baseDiplomacy || 10;
        const electorWeight = Math.max(10, computeTotalGravitas(elector.organicGravitas || {
          militaryAutonomy: 100, economicExtraction: 30, populistLoyalty: 50, lineagePrestige: 50, sovereignDebtHeld: 0
        }));

        let bestCandidate = eligibleCandidates[0];
        let bestScore = -Infinity;

        for (const cand of eligibleCandidates) {
          const candGravitas = computeTotalGravitas(cand.organicGravitas || {
            militaryAutonomy: 100, economicExtraction: 30, populistLoyalty: 50, lineagePrestige: 50, sovereignDebtHeld: 0
          });
          const opinionMod = (elector.opinions?.[cand.id] ?? 0) * 1.2;
          const bondMod = (elector.friendId === cand.id ? 45 : 0) - (elector.rivalId === cand.id ? 80 : 0);
          const designatedMod = ruler.heirId === cand.id ? 30 : 0;
          const score =
            candGravitas +
            electorDiplomacy * 6 +
            (cand.houseName === elector.houseName ? 40 : 0) +
            opinionMod +
            bondMod +
            designatedMod;
          if (score > bestScore) {
            bestScore = score;
            bestCandidate = cand;
          }
        }

        if (bestCandidate) {
          votes[bestCandidate.id] = (votes[bestCandidate.id] || 0) + electorWeight;
        }
      }

      eligibleCandidates.sort((a, b) => (votes[b.id] || 0) - (votes[a.id] || 0));
      return eligibleCandidates;
    }

    // 3. PRIMOGENITURE & PARTITION (Respect designated heirId first)
    const designatedHeir = ruler.heirId
      ? world.characters.find((c) => c.id === ruler.heirId && !isDisqualified(c) && (laws.gender !== 'Agnatic' || c.gender === 'male'))
      : undefined;

    const childIds = ruler.children || [];
    const directChildren = world.characters.filter(
      (c) => childIds.includes(c.id) || c.knownFatherId === ruler.id || c.motherId === ruler.id
    );
    candidates = directChildren.filter((c) => !isDisqualified(c));

    if (candidates.length === 0) {
      const parents = [ruler.motherId, ruler.knownFatherId, ruler.realFatherId].filter(Boolean);
      candidates = world.characters.filter(
        (c) =>
          c.id !== ruler.id &&
          !isDisqualified(c) &&
          parents.some((p) => p === c.motherId || p === c.knownFatherId || p === c.realFatherId)
      );
    }

    if (candidates.length === 0) {
      candidates = world.characters.filter(
        (c) =>
          c.houseName === ruler.houseName &&
          c.realmId === ruler.realmId &&
          c.id !== ruler.id &&
          !isDisqualified(c)
      );
    }

    if (laws.gender === 'Agnatic') {
      candidates = candidates.filter((c) => c.gender === 'male');
      candidates.sort((a, b) => b.age - a.age);
    } else if (laws.gender === 'Agnatic-Cognatic') {
      const sons = candidates.filter((c) => c.gender === 'male').sort((a, b) => b.age - a.age);
      const daughters = candidates.filter((c) => c.gender === 'female').sort((a, b) => b.age - a.age);
      candidates = [...sons, ...daughters];
    } else {
      candidates.sort((a, b) => b.age - a.age);
    }

    if (designatedHeir) {
      candidates = [designatedHeir, ...candidates.filter((c) => c.id !== designatedHeir.id)];
    }

    return candidates;
  }

  static resolveSuccession(
    ruler: Character,
    world: WorldState
  ): { newRuler?: Character; events: HistoricalEvent[] } {
    const events: HistoricalEvent[] = [];
    const realm = world.realms.find((r) => r.id === ruler.realmId || r.rulerId === ruler.id);
    const isMonarch = Boolean(realm && (realm.rulerId === ruler.id || world.monarchId === ruler.id)) || ruler.role === 'Monarch';
    const laws = realm?.realmLaws || world.realmLaws || {
      succession: 'Partition',
      gender: 'Agnatic-Cognatic',
      authority: 'Limited',
      justice: 'Traditional',
    };

    const heirs = SuccessionEngine.getSuccessionLine(ruler, world);
    const holdings = (world.holdings || []).filter((h) => h.ownerId === ruler.id);

    // ==========================================
    // CASE A: NO HEIRS (ESCHEAT OR EXTINCTION)
    // ==========================================
    if (!heirs || heirs.length === 0) {
      if (isMonarch && realm) {
        // Interregnum Crisis: House extinct, highest gravitas noble seizes crown
        const realmNobles = world.characters.filter(
          (c) => c.realmId === realm.id && c.isAlive && !c.isMonk && !c.isImprisoned && c.id !== ruler.id
        );

        let usurper: Character | undefined = undefined;

        if (realmNobles.length > 0) {
          realmNobles.sort((a, b) => {
            const gravA = computeTotalGravitas(a.organicGravitas || { militaryAutonomy: 100, economicExtraction: 30, populistLoyalty: 50, lineagePrestige: 50, sovereignDebtHeld: 0 });
            const gravB = computeTotalGravitas(b.organicGravitas || { militaryAutonomy: 100, economicExtraction: 30, populistLoyalty: 50, lineagePrestige: 50, sovereignDebtHeld: 0 });
            return gravB - gravA;
          });
          usurper = realmNobles[0];
        } else {
          // Fallback 1: Any living eligible noble across the entire world
          const worldNobles = world.characters.filter(
            (c) => c.isAlive && !c.isMonk && !c.isImprisoned && c.id !== ruler.id
          );
          if (worldNobles.length > 0) {
            worldNobles.sort((a, b) => (b.prestige || 0) - (a.prestige || 0));
            usurper = worldNobles[0];
          } else {
            // Fallback 2: Emergency Regent Council creation (prevents game deadlock)
            const fallbackRank = getRealmSovereignRank(realm, 'male');
            const realmClean = stripRealmPrefix(realm.name);
            const usedHousesFallback = new Set((world.characters || []).map((c) => sanitizeHouseName(c.houseName).toLowerCase()).filter(Boolean));
            const regHouse = generateCultureAwareHouseName(realm.culture, usedHousesFallback, realmClean, `${realm.id}_reg_${world.currentYear}`);
            const regFirstExclusions = (world.characters || []).filter((c) => c.realmId === realm.id).map((c) => c.name);
            const regFirst = generateCultureAwareFirstName(realm.culture, 'male', regFirstExclusions, `${realm.id}_regfirst_${world.currentYear}`);
            const regentChar: Character = {
              id: generateUniqueId('char_regent'),
              name: `${regFirst} of House ${regHouse}`,
              houseName: regHouse,
              houseMotto: generateHouseMotto(realm.culture, `${realm.id}_reg_${regHouse}_${world.currentYear}`),
              title: `${fallbackRank.rankTitle} of ${realmClean}`,
              role: 'Monarch',
              titleTier: fallbackRank.titleTier,
              gender: 'male',
              age: 34,
              birthYear: world.currentYear - 34,
              investitureYear: world.currentYear,
              isAlive: true,
              realmId: realm.id,
              baseDiplomacy: 12,
              baseMartial: 12,
              baseStewardship: 14,
              baseIntrigue: 10,
              baseLearning: 12,
              baseProwess: 12,
              personalityTraits: ['Diligent', 'Just'],
              v17Traits: ['Diligent', 'Just'],
              congenitalTraits: [],
              physicalHealthTraits: [],
              commanderTraits: [],
              lifestyleTraits: [],
              aiArchetype: 'Benevolent Builder',
              stress: 0,
              stressLevel: 0,
              dread: 0,
              prestige: 100,
              piety: 50,
              treasury: 100,
              ambition: 'Preserve the Realm',
              tragicFlaw: 'Overcautious',
              darkSecret: 'None',
              sacredOath: 'Protect the High Crown',
              knownSecrets: [],
              hooksHeld: [],
              hooksOnMe: [],
              opinions: {},
              isNobleHouse: true,
              hasPersonalBanner: true,
              coatOfArms: generateUniqueHouseHeraldry(
                `${realm.id}_Regent_${regHouse}_${world.currentYear}`,
                buildUsedHeraldrySet(world),
                { isSovereign: true }
              ),
            };
            ensureCharacterPassions(regentChar);
            usurper = regentChar;
            world.characters.push(regentChar);
          }
        }

        if (usurper) {
          const otherNobles = realmNobles.filter((n) => n.id !== usurper!.id);
          const getGrav = (c: Character) =>
            computeTotalGravitas(c.organicGravitas || { militaryAutonomy: 100, economicExtraction: 30, populistLoyalty: 50, lineagePrestige: 50, sovereignDebtHeld: 0 });
          const usurperGrav = getGrav(usurper);
          const secondGrav = otherNobles.length > 0 ? getGrav(otherNobles[0]) : 0;
          const strongRivals = otherNobles.filter((n) => getGrav(n) >= Math.max(120, usurperGrav * 0.6));
          let supporters = 0;
          let oppositionCount = 0;
          for (const n of otherNobles) {
            const op = n.opinions?.[usurper.id] ?? 0;
            const isFeudFoe = Boolean(areHousesInFeud(n.houseName, usurper.houseName, world));
            const isAlly = n.friendId === usurper.id || n.houseName === usurper.houseName;
            if (isFeudFoe || n.rivalId === usurper.id || op <= -10) {
              oppositionCount++;
            } else if (isAlly || op >= 35) {
              supporters++;
            }
          }
          const supportRatio = otherNobles.length > 0 ? supporters / otherNobles.length : 1;
          // Claiming a throne peacefully by gravitas alone is near impossible: requires towering dominance,
          // no strong rivals, near-unanimous backing, zero active opponents, AND a narrow consensus roll.
          const peacefulRoll = worldRand(world, 'interregnum_peaceful', realm.id, usurper.id);
          const canClaimPeacefully =
            otherNobles.length === 0 ||
            (usurperGrav >= 650 &&
              strongRivals.length === 0 &&
              usurperGrav >= secondGrav * 2.0 &&
              supportRatio >= 0.85 &&
              oppositionCount === 0 &&
              peacefulRoll < 0.12);

          const usurperRank = getRealmSovereignRank(realm, usurper.gender);
          const realmClean = stripRealmPrefix(realm.name);
          usurper.role = 'Monarch';
          usurper.title = `${usurperRank.rankTitle} of ${realmClean}`;
          usurper.titleTier = usurperRank.titleTier;
          usurper.liegeId = undefined;
          usurper.recentlyInherited = true;
          usurper.monthsSinceInheritance = 0;
          usurper.investitureYear = world.currentYear;
          realm.rulerId = usurper.id;
          if (world.monarchId === ruler.id) world.monarchId = usurper.id;

          for (const ct of world.counties || []) {
            if (ct.rulerId === ruler.id) ct.rulerId = usurper.id;
          }
          for (const h of holdings) {
            h.ownerId = usurper.id;
          }
          for (const b of world.burgs || []) {
            if (b.ownerId === ruler.id) {
              b.ownerId = usurper.id;
              b.rulerTitle = usurper.title;
            }
          }
          for (const a of world.armies || []) {
            if (a.commanderId === ruler.id) {
              a.commanderId = usurper.id;
              a.commanderName = `${getCharacterRankTitle(usurper, world)} ${usurper.name}`;
            }
          }
          distributeInheritanceTreasury(ruler, world);

          const houseStillLivesElsewhere = Boolean(
            ruler.houseName &&
              world.characters.some(
                (ch) =>
                  ch.isAlive !== false &&
                  ch.id !== ruler.id &&
                  ch.houseName &&
                  ch.houseName.toLowerCase() === ruler.houseName!.toLowerCase()
              )
          );
          const extinctionClause = houseStillLivesElsewhere
            ? `The ruling branch of House ${ruler.houseName} in ${realm.name} ended without a lawful local heir (surviving kin endure abroad)!`
            : `House ${ruler.houseName} died out with no lawful heirs!`;

          if (canClaimPeacefully) {
            usurper.prestige = (usurper.prestige || 100) + 150;
            events.push({
              id: generateUniqueId('hist_extinct_usurp'),
              year: world.currentYear,
              title: `Interregnum Ended: ${usurper.name} Acclaimed for ${realm.name}`,
              category: 'Coronation',
              description: `${extinctionClause} In an extraordinary feat of authority, ${usurper.name} achieved near-unanimous submission (${usurperGrav} gravitas) and peacefully claimed the crown of ${realm.name}.`,
              primaryActorId: usurper.id,
              secondaryActorId: ruler.id,
              realmId: realm.id,
              meta: { isSovereign: true, fromRulerId: ruler.id, toRulerId: usurper.id },
            });
          } else {
            // Contested seizure: noble backlash, tyranny/dread spike, rival strong claims, and blood feud risk.
            const contestedRivals = (strongRivals.length > 0 ? strongRivals : otherNobles).slice(0, 3);
            realm.tyranny = Math.min(100, (realm.tyranny || 0) + 16 + Math.min(12, contestedRivals.length * 4));
            usurper.dread = Math.min(100, (usurper.dread || 10) + 22);
            usurper.stress = Math.min(200, (usurper.stress || 0) + 18);
            usurper.prestige = Math.max(0, (usurper.prestige || 100) - 45);
            const primaryHoldingId = holdings[0]?.id;

            for (const n of otherNobles) {
              if (!n.opinions) n.opinions = {};
              if (!usurper.opinions) usurper.opinions = {};
              const isBacker = n.friendId === usurper.id || n.houseName === usurper.houseName;
              const drop = isBacker ? 0 : contestedRivals.some((r) => r.id === n.id) ? 42 : 24;
              if (drop > 0) {
                n.opinions[usurper.id] = Math.max(-100, (n.opinions[usurper.id] ?? 0) - drop);
                usurper.opinions[n.id] = Math.max(-100, (usurper.opinions[n.id] ?? 0) - Math.round(drop * 0.6));
              }
            }

            const rivalNames: string[] = [];
            for (const rv of contestedRivals) {
              rivalNames.push(rv.name);
              if (!rv.rivalId && rv.houseName !== usurper.houseName) {
                rv.rivalId = usurper.id;
              }
              if (primaryHoldingId) {
                if (!rv.claims) rv.claims = [];
                if (!rv.claims.some((cl) => cl.holdingId === primaryHoldingId)) {
                  rv.claims.push({
                    holdingId: primaryHoldingId,
                    claimantId: rv.id,
                    isPressed: true,
                    isStrong: true,
                  });
                }
              }
            }

            const leadRival = contestedRivals[0];
            if (
              leadRival &&
              leadRival.houseName &&
              usurper.houseName &&
              leadRival.houseName.toLowerCase() !== usurper.houseName.toLowerCase()
            ) {
              registerHouseFeud(
                usurper.houseName,
                leadRival.houseName,
                `contested seizure of the crown of ${realm.name}`,
                undefined,
                world,
                70
              );
            }

            events.push({
              id: generateUniqueId('hist_extinct_usurp'),
              year: world.currentYear,
              title: `Contested Interregnum: ${usurper.name} Seizes ${realm.name} by Force`,
              category: 'Coronation',
              description: `${extinctionClause} Refused peaceful submission despite ${usurperGrav} gravitas, ${usurper.name} seized the crown of ${realm.name} by intimidation and steel${rivalNames.length > 0 ? `, provoking pressed rival claims from ${rivalNames.join(', ')}` : ''}.`,
              primaryActorId: usurper.id,
              secondaryActorId: leadRival?.id || ruler.id,
              realmId: realm.id,
              meta: { isSovereign: true, fromRulerId: ruler.id, toRulerId: usurper.id },
            });
          }

          ruler.regentId = undefined;
          ruler.regencyReason = undefined;
          if (realm && !realm.personalUnionWithRealmId) {
            realm.regentId = undefined;
          }
          if (usurper.age >= 16 && !usurper.isImprisoned) {
            usurper.regentId = undefined;
            usurper.regencyReason = undefined;
          }
          return { newRuler: usurper, events };
        }
      } else {
        // Escheat: Vassal lands & counties revert to liege
        const liegeId = ruler.liegeId || realm?.rulerId || world.monarchId;
        const liege = world.characters.find((c) => c.id === liegeId && c.isAlive);
        const resolvedOwner = liege?.id || realm?.rulerId || '';
        for (const ct of world.counties || []) {
          if (ct.rulerId === ruler.id) ct.rulerId = resolvedOwner;
        }
        for (const h of holdings) {
          h.ownerId = resolvedOwner;
        }
        for (const b of world.burgs || []) {
          if (b.ownerId === ruler.id) {
            b.ownerId = resolvedOwner;
            if (liege) b.rulerTitle = liege.title;
          }
        }
        distributeInheritanceTreasury(ruler, world);
        if (liege) {
          autoEnfeoffExcessHoldings(liege, world);
        }
        reconcileFeudalHierarchy(world);

        events.push({
          id: generateUniqueId('hist_escheat'),
          year: world.currentYear,
          title: `Fief Escheat: House ${ruler.houseName}`,
          category: 'Dynastic Drama',
          description: `With no heirs, ${ruler.name}'s fiefs escheated back to Liege ${liege?.name || 'the Crown'}.`,
          primaryActorId: liege?.id,
          secondaryActorId: ruler.id,
          realmId: ruler.realmId,
        });
        return { newRuler: liege, events };
      }

      return { events };
    }

    // ==========================================
    // CASE B: SUCCESSION OCCURS (WITH EMERGENCY PRAGMATIC SENIORITY & INTER-STATE CRISIS HANDLING)
    // ==========================================
    let primary = heirs[0];
    if (!primary) {
      return { events };
    }

    // Emergency Pragmatic Succession: if direct heir is a young child (< 12) while realm is at war, insolvent, or an infant monarch < 8,
    // the Privy Council may elevate an adult collateral kinsman (uncle/brother/cousin age >= 18) ahead of a fragile toddler regency.
    if (primary.age < 12 && realm && (laws.succession === 'Primogeniture' || laws.succession === 'Partition')) {
      const realmAtWar = (world.activeWars || []).some(
        (wr) => wr.attackerRealmId === realm.id || wr.defenderRealmId === realm.id
      );
      const realmBankrupt =
        (realm.treasury ?? 0) < 25 || (realm.budget?.bankruptcyUntilYear ?? 0) >= world.currentYear;
      if (realmAtWar || realmBankrupt || (isMonarch && primary.age < 8)) {
        const adultKinsman = world.characters
          .filter(
            (c) =>
              c.isAlive &&
              !c.isMonk &&
              !c.isBanished &&
              !c.isImprisoned &&
              c.id !== ruler.id &&
              c.id !== primary.id &&
              c.realmId === realm.id &&
              c.houseName === ruler.houseName &&
              c.age >= 18 &&
              (laws.gender !== 'Agnatic' || c.gender === 'male')
          )
          .sort((a, b) => {
            const scoreA = (a.baseDiplomacy || 8) + (a.baseMartial || 8) + Math.min(35, a.age) * 0.5;
            const scoreB = (b.baseDiplomacy || 8) + (b.baseMartial || 8) + Math.min(35, b.age) * 0.5;
            return scoreB - scoreA;
          })[0];

        if (adultKinsman) {
          const bypassedMinor = primary;
          if (!bypassedMinor.claims) bypassedMinor.claims = [];
          for (const h of holdings.slice(0, 1)) {
            if (!bypassedMinor.claims.some((cl) => cl.holdingId === h.id)) {
              bypassedMinor.claims.push({
                holdingId: h.id,
                claimantId: bypassedMinor.id,
                isPressed: true,
                isStrong: false,
                isAncestral: true,
                originHouse: bypassedMinor.houseName,
              });
            }
          }
          primary = adultKinsman;
          events.push({
            id: generateUniqueId('hist_pragmatic_succ'),
            year: world.currentYear,
            title: `Pragmatic Council Succession in ${realm.name}: ${adultKinsman.name} Elevated`,
            category: 'Coronation',
            description: `Facing ${realmAtWar ? 'active war' : realmBankrupt ? 'crown insolvency' : 'an infant minority'}, the realm council invoked Pragmatic Seniority, passing over young ${bypassedMinor.name} (age ${bypassedMinor.age}) to crown seasoned kinsman ${adultKinsman.name} (age ${adultKinsman.age}).`,
            primaryActorId: adultKinsman.id,
            secondaryActorId: bypassedMinor.id,
            realmId: realm.id,
            meta: { isSovereign: true, fromRulerId: ruler.id, toRulerId: adultKinsman.id },
          });
        }
      }
    }

    let formedPersonalUnionSenior: Realm | undefined;
    const isCrossBorderHeir =
      Boolean(ruler.realmId && primary.realmId && primary.realmId !== ruler.realmId);
    const foreignSovereignRealm = (world.realms || []).find(
      (r) => r.rulerId === primary.id && r.id !== ruler.realmId
    );
    const isForeignSovereign = Boolean(foreignSovereignRealm);
    const foreignInheritanceLaw = laws.foreignInheritance || 'Permitted';

    if (isCrossBorderHeir || isForeignSovereign) {
      const originRealm = (world.realms || []).find((r) => r.id === ruler.realmId);
      const heirRealm = foreignSovereignRealm || (world.realms || []).find((r) => r.id === primary.realmId);

      if (foreignInheritanceLaw === 'Salic Exclusion') {
        // Bar foreign heir by law, grant them a Strong Pressed Claim, and promote a domestic heir if available
        const excludedHeir = primary;
        if (!excludedHeir.claims) excludedHeir.claims = [];
        for (const h of holdings.slice(0, 2)) {
          if (!excludedHeir.claims.some((cl) => cl.holdingId === h.id)) {
            excludedHeir.claims.push({
              holdingId: h.id,
              claimantId: excludedHeir.id,
              isPressed: true,
              isStrong: true,
              isAncestral: true,
              originHouse: excludedHeir.houseName,
            });
          }
        }
        if (originRealm && heirRealm) {
          RealmDiplomacyEngine.adjustRealmRelation(originRealm.id, heirRealm.id, -35, world);
        }
        const domesticAlternative =
          heirs.find((h) => h.id !== excludedHeir.id && h.realmId === ruler.realmId) ||
          world.characters.find(
            (c) =>
              c.isAlive &&
              c.id !== ruler.id &&
              c.id !== excludedHeir.id &&
              c.realmId === ruler.realmId &&
              c.houseName === ruler.houseName
          );
        if (domesticAlternative) {
          primary = domesticAlternative;
          events.push({
            id: generateUniqueId('hist_salic_crisis'),
            year: world.currentYear,
            title: isMonarch
              ? `Coronation Crisis: ${primary.name} Ascends ${originRealm?.name || 'the Throne'}`
              : `Inter-State Succession Crisis: ${excludedHeir.name} Barred by Law`,
            category: isMonarch ? 'Coronation' : 'Dynastic Drama',
            description: `Under Salic Exclusion law, foreign heir ${excludedHeir.name} of ${heirRealm?.name || 'abroad'} was barred from inheriting ${ruler.name}'s titles in ${originRealm?.name || 'the realm'}. ${primary.name} assumed the seat while ${excludedHeir.name} pressed a Strong Claim!`,
            primaryActorId: primary.id,
            secondaryActorId: excludedHeir.id,
            realmId: ruler.realmId,
            meta: { isSovereign: isMonarch, fromRulerId: ruler.id, toRulerId: primary.id },
          });
        }
      } else if (isMonarch && isForeignSovereign && originRealm && foreignSovereignRealm) {
        // Emergent Personal Union: Great Council deliberates whether to accept dual crown or resist with a native claimant
        const domesticVassals = world.characters.filter(
          (c) => c.isAlive && c.realmId === originRealm.id && c.id !== ruler.id && c.id !== primary.id
        );
        const domesticClaimant = domesticVassals
          .filter((c) => c.titleTier === 'Duke' || c.titleTier === 'Count' || c.houseName === ruler.houseName)
          .sort((a, b) => (b.prestige || 0) - (a.prestige || 0))[0];

        const relStanding = RealmDiplomacyEngine.getRealmRelation(originRealm.id, foreignSovereignRealm.id, world);
        const sameFaith = originRealm.religion === foreignSovereignRealm.religion;
        const foreignPrestige = primary.prestige || 100;
        const councilAcceptScore =
          50 +
          relStanding * 0.4 +
          (sameFaith ? 14 : -18) +
          (foreignPrestige - 150) * 0.08 +
          (laws.authority === 'Absolute' ? 16 : laws.authority === 'High' ? 8 : -8);
        const councilAcceptsUnion = !domesticClaimant || councilAcceptScore >= 42;

        if (councilAcceptsUnion) {
          formedPersonalUnionSenior = foreignSovereignRealm;
          originRealm.personalUnionWithRealmId = foreignSovereignRealm.id;
          // Appoint local Viceroy (keeps domestic governance intact while senior crown shares sovereign)
          const viceroy = domesticVassals
            .filter((c) => !c.isImprisoned && !c.isMonk)
            .sort((a, b) => ((b.opinions?.[primary.id] ?? 0) + (b.baseStewardship || 8) * 3) - ((a.opinions?.[primary.id] ?? 0) + (a.baseStewardship || 8) * 3))[0];
          if (viceroy) {
            originRealm.regentId = viceroy.id;
          }
          // Formalize union alliance while keeping treasuries and realm laws strictly separate
          if (!originRealm.alliedRealmIds) originRealm.alliedRealmIds = [];
          if (!originRealm.alliedRealmIds.includes(foreignSovereignRealm.id)) {
            originRealm.alliedRealmIds.push(foreignSovereignRealm.id);
          }
          if (!foreignSovereignRealm.alliedRealmIds) foreignSovereignRealm.alliedRealmIds = [];
          if (!foreignSovereignRealm.alliedRealmIds.includes(originRealm.id)) {
            foreignSovereignRealm.alliedRealmIds.push(originRealm.id);
          }

          events.push({
            id: generateUniqueId('hist_personal_union'),
            year: world.currentYear,
            title: `Personal Union Sealed: Crowns of ${originRealm.name} & ${foreignSovereignRealm.name}`,
            category: 'Coronation',
            description: `Upon ${ruler.name}'s passing, the Great Council of ${originRealm.name} ratified a Personal Union with ${primary.name} of ${foreignSovereignRealm.name}. Separate laws and treasuries remain intact under Viceroy ${viceroy?.name || 'the Royal Council'}.`,
            primaryActorId: primary.id,
            secondaryActorId: viceroy?.id || ruler.id,
            realmId: originRealm.id,
            meta: { isSovereign: true },
          });
        } else if (domesticClaimant) {
          // Great Council refuses foreign rule: elevates domestic claimant, giving foreign sovereign a Strong Claim!
          const spurnedForeignMonarch = primary;
          if (!spurnedForeignMonarch.claims) spurnedForeignMonarch.claims = [];
          for (const h of holdings.slice(0, 2)) {
            if (!spurnedForeignMonarch.claims.some((cl) => cl.holdingId === h.id)) {
              spurnedForeignMonarch.claims.push({
                holdingId: h.id,
                claimantId: spurnedForeignMonarch.id,
                isPressed: true,
                isStrong: true,
                isAncestral: true,
                originHouse: ruler.houseName,
              });
            }
          }
          RealmDiplomacyEngine.adjustRealmRelation(originRealm.id, foreignSovereignRealm.id, -55, world);
          primary = domesticClaimant;
          events.push({
            id: generateUniqueId('hist_union_refused'),
            year: world.currentYear,
            title: `Succession Crisis: ${originRealm.name} Rejects ${spurnedForeignMonarch.name}`,
            category: 'Coronation',
            description: `Fearing foreign absorption by ${foreignSovereignRealm.name}, the Great Council rejected ${spurnedForeignMonarch.name} and crowned ${domesticClaimant.name}, provoking a dynastic War of Succession threat.`,
            primaryActorId: domesticClaimant.id,
            secondaryActorId: spurnedForeignMonarch.id,
            realmId: originRealm.id,
            meta: { isSovereign: true },
          });
          launchSuccessionWarIfEligible(
            world,
            originRealm,
            foreignSovereignRealm,
            spurnedForeignMonarch,
            domesticClaimant,
            events
          );
        }
      } else {
        // Cross-border non-sovereign inheritance or single-realm dispute
        const domesticClaimant = world.characters.find(
          (c) =>
            c.isAlive &&
            c.id !== ruler.id &&
            c.id !== primary.id &&
            c.realmId === ruler.realmId &&
            (c.titleTier === 'Duke' || c.titleTier === 'Count' || c.houseName === ruler.houseName)
        );
        if (domesticClaimant && holdings.length > 0) {
          if (!domesticClaimant.claims) domesticClaimant.claims = [];
          if (!domesticClaimant.claims.some((cl) => cl.holdingId === holdings[0].id)) {
            domesticClaimant.claims.push({
              holdingId: holdings[0].id,
              claimantId: domesticClaimant.id,
              isPressed: true,
              isStrong: true,
            });
          }
          domesticClaimant.loyalty = Math.max(10, (domesticClaimant.loyalty ?? 55) - 25);
        }
        for (const vassal of world.characters) {
          if (vassal.isAlive && vassal.realmId === ruler.realmId && vassal.id !== primary.id) {
            vassal.loyalty = Math.max(15, (vassal.loyalty ?? 55) - (isMonarch ? 18 : 10));
          }
        }
        events.push({
          id: generateUniqueId('hist_interstate_succ'),
          year: world.currentYear,
          title: isMonarch
            ? `Crown Union Crisis: ${primary.name} Claims ${originRealm?.name || 'the Throne'}`
            : `Cross-Border Inheritance: House ${primary.houseName} Inherits in ${originRealm?.name || 'the Realm'}`,
          category: isMonarch ? 'Coronation' : 'Dynastic Drama',
          description: `Through inter-state royal & noble marriage, ${primary.name} of ${heirRealm?.name || 'a foreign court'} inherited ${ruler.name}'s titles in ${originRealm?.name || 'the realm'}${domesticClaimant ? `, provoking fierce opposition from ${domesticClaimant.name} (Strong Claim)` : ''}.`,
          primaryActorId: primary.id,
          secondaryActorId: domesticClaimant?.id || ruler.id,
          realmId: ruler.realmId,
          meta: { isSovereign: isMonarch, fromRulerId: ruler.id, toRulerId: primary.id },
        });
      }
    }

    ruler.regentId = undefined;
    ruler.regencyReason = undefined;
    if (realm && !formedPersonalUnionSenior && !realm.personalUnionWithRealmId) {
      realm.regentId = undefined;
    }
    primary.recentlyInherited = true;
    primary.monthsSinceInheritance = 0;
    primary.investitureYear = world.currentYear;
    if (primary.age >= 16 && !primary.isImprisoned) {
      primary.regentId = undefined;
      primary.regencyReason = undefined;
    }
    if (!primary.titleTier || primary.titleTier === 'Commoner' || primary.titleTier === 'Baron') {
      primary.titleTier = ruler.titleTier || (isMonarch ? 'King' : 'Count');
    }
    if (primary.houseName === ruler.houseName) {
      const promoted = promoteHeirArmsToHead(primary.coatOfArms, ruler.coatOfArms);
      if (promoted) primary.coatOfArms = promoted;
    }
    primary.isNobleHouse = true;
    primary.hasPersonalBanner = true;

    // Renew vassal oaths
    if (ruler.vassalIds) {
      if (!primary.vassalIds) primary.vassalIds = [];
      for (const vid of ruler.vassalIds) {
        if (vid !== primary.id && !primary.vassalIds.includes(vid)) {
          primary.vassalIds.push(vid);
          const vassal = world.characters.find((c) => c.id === vid);
          if (vassal) vassal.liegeId = primary.id;
        }
      }
    }
    for (const c of world.characters) {
      if (c.isAlive && c.liegeId === ruler.id && c.id !== primary.id) {
        c.liegeId = primary.id;
      }
    }

    // Transfer dynasty favors & armies
    if (world.favors) {
      for (const f of world.favors) {
        if (f.isDynastyLevel) {
          if (f.creditorId === ruler.id) f.creditorId = primary.id;
          if (f.debtorId === ruler.id) f.debtorId = primary.id;
        }
      }
    }
    for (const a of world.armies || []) {
      if (a.commanderId === ruler.id) {
        a.commanderId = primary.id;
        a.commanderName = primary.name;
      }
    }

    // Pass enduring ancestral and de jure/pressed claims to primary heir for 1 generation
    if (ruler.claims && ruler.claims.length > 0) {
      if (!primary.claims) primary.claims = [];
      for (const cl of ruler.claims) {
        const isInheritable = !cl.revokedByDecree && (cl.isAncestral || cl.isDeJure || cl.isPressed);
        if (isInheritable) {
          if (!primary.claims.some((existing) => existing.holdingId === cl.holdingId && !existing.revokedByDecree)) {
            primary.claims.push({
              ...cl,
              isPressed: Boolean(cl.isAncestral || cl.isDeJure), // Non-ancestral marital claims step down to unpressed
              claimantId: primary.id,
            });
          }
        }
      }
    }

    // Hereditary claims for cadet siblings
    for (const cadet of heirs.slice(1)) {
      if (!cadet.claims) cadet.claims = [];
      for (const h of holdings) {
        if (!cadet.claims.some((cl) => cl.holdingId === h.id)) {
          cadet.claims.push({
            holdingId: h.id,
            claimantId: cadet.id,
            isPressed: false,
            isStrong: true,
          });
        }
      }
    }

    // Assign royal, ducal & county titles (Duchies are only held under Royal/Imperial crowns,
    // and every vassal/heir always remains strictly below their liege and sovereign)
    const inheritedDuchy = (world.counties || []).find(
      (ct) => ct.rulerId === ruler.id && (ct.tier === 'Duchy' || ct.name.includes('Duchy'))
    );
    if (isMonarch && realm) {
      if (formedPersonalUnionSenior) {
        // Shared monarch keeps senior realmId & senior title while reigning over junior realm via Viceroy regentId
        realm.rulerId = primary.id;
        primary.realmId = formedPersonalUnionSenior.id;
        primary.liegeId = undefined;
      } else {
        const primaryRank = getRealmSovereignRank(realm, primary.gender);
        primary.role = 'Monarch';
        primary.titleTier = primaryRank.titleTier;
        primary.title = `${primaryRank.rankTitle} of ${stripRealmPrefix(realm.name)}`;
        primary.liegeId = undefined;
        primary.realmId = realm.id;
        realm.rulerId = primary.id;
        if (world.monarchId === ruler.id) world.monarchId = primary.id;
      }
    } else {
      const isSovereignElsewhere = (world.realms || []).some(
        (r) => r.rulerId === primary.id && r.id !== ruler.realmId
      );
      if (ruler.realmId && primary.realmId !== ruler.realmId && !isSovereignElsewhere) {
        primary.realmId = ruler.realmId;
        primary.liegeId =
          ruler.liegeId || world.realms?.find((r) => r.id === ruler.realmId)?.rulerId;
      }
      const targetRealm = world.realms?.find((r) => r.id === (primary.realmId || ruler.realmId));
      const sovRank = targetRealm ? getRealmSovereignRank(targetRealm) : undefined;
      const liegeChar = primary.liegeId
        ? world.characters.find((c) => c.id === primary.liegeId && c.isAlive !== false)
        : undefined;
      const ceilingTier: TitleTier =
        liegeChar?.titleTier && sovRank && getTitleTierRank(liegeChar.titleTier) < getTitleTierRank(sovRank.titleTier)
          ? liegeChar.titleTier
          : (sovRank?.titleTier || liegeChar?.titleTier || 'King');

      if (inheritedDuchy && sovRank?.isRoyalOrHigher !== false && getTitleTierRank(ceilingTier) > getTitleTierRank('Duke')) {
        primary.role = 'Vassal Duke';
        primary.titleTier = 'Duke';
        const duchySeatName = inheritedDuchy.name.replace(/^(Grand )?Duchy of\s*/i, '');
        primary.title = primary.gender === 'female' ? `Duchess of ${duchySeatName}` : `Duke of ${duchySeatName}`;
      } else if (ruler.role && !['Monarch', 'Child', 'Cadet Prince', 'Cadet Princess', 'Noble Scion'].includes(ruler.role)) {
        if (['Vassal Duke', 'Vassal Count', 'Lord Mayor', 'Merchant Guildmaster', 'Guildmaster', 'Portmaster', 'Vassal Baron'].includes(ruler.role)) {
          const preferredTier: TitleTier =
            ruler.titleTier ||
            (ruler.role === 'Vassal Duke'
              ? 'Duke'
              : ruler.role === 'Vassal Count'
              ? 'Count'
              : ruler.role === 'Vassal Baron'
              ? 'Baron'
              : 'Mayor');
          const clampedTier = getLowerTitleTier(ceilingTier, preferredTier);
          primary.titleTier = clampedTier;
          if (clampedTier !== preferredTier) {
            const inheritedCounty = (world.counties || []).find((ct) => ct.rulerId === ruler.id);
            const seatName =
              inheritedCounty?.name.replace(/^(Grand Duchy of|Royal Duchy of|Duchy of|Barony of|Earldom of|County of)\s*/i, '').trim() ||
              ruler.houseName;
            const subStyle = getSubordinateVassalStyle(
              targetRealm,
              ceilingTier,
              primary.gender || 'male',
              seatName,
              'county_fief'
            );
            primary.role = subStyle.role;
            primary.title = subStyle.title;
          } else {
            primary.role = ruler.role;
            primary.title = alignTitleToGender(ruler.title, primary.gender);
          }
        }
      }
    }

    for (const ct of world.counties || []) {
      if (ct.rulerId === ruler.id) ct.rulerId = primary.id;
    }

    // Partition vs Single-Heir Succession
    if (laws.succession === 'Partition' && heirs.length > 1 && holdings.length > 1) {
      const numShares = Math.min(heirs.length, holdings.length);
      const chunkSize = Math.floor(holdings.length / numShares);

      let holdingIdx = 0;
      for (let i = 0; i < numShares; i++) {
        const heir = heirs[i];
        if (!heir) continue;

        const count = chunkSize + (i === 0 ? holdings.length % numShares : 0);
        const givenHoldings = holdings.slice(holdingIdx, holdingIdx + count);
        holdingIdx += count;

        for (const gh of givenHoldings) {
          gh.ownerId = heir.id;
          const b = world.burgs?.find(
            (bg) => bg.id === gh.id || `holding_${bg.id}` === gh.id || gh.id.endsWith(bg.id)
          );
          if (b) {
            b.ownerId = heir.id;
            b.rulerTitle = heir.title;
          }
        }

        if (i > 0) {
          heir.liegeId = primary.id;
          if (givenHoldings.length > 0 && heir.investitureYear === undefined) {
            heir.investitureYear = world.currentYear;
          }
          if (!primary.vassalIds) primary.vassalIds = [];
          if (!primary.vassalIds.includes(heir.id)) primary.vassalIds.push(heir.id);

          const heirAmbition = heir.ambitionScore || ((heir.v17Traits || []).includes('Ambitious') ? 80 : 30);
          if (heirAmbition >= 50 && givenHoldings.length > 0 && canFoundCadetBranch(heir, world)) {
            const cadetHouse = DynasticFeudEngine.createCadetBranch(
              heir,
              givenHoldings[0],
              world,
              undefined,
              'Inheritance Partition'
            );
            const heirTraits = heir.v17Traits || heir.personalityTraits || [];
            if (cadetHouse && (heirTraits.includes('Wrathful') || heirTraits.includes('Paranoid'))) {
              DynasticFeudEngine.declareFeud(cadetHouse.name, primary.houseName, 'Disputed Partition Inheritance', world);
            }
          }
        }
      }

      // Ensure any remaining burgs owned by ruler transfer cleanly
      for (const b of world.burgs || []) {
        if (b.ownerId === ruler.id) {
          b.ownerId = primary.id;
          b.rulerTitle = primary.title;
        }
      }

      distributeInheritanceTreasury(ruler, world);

      const succRealm = world.realms?.find((r) => r.id === ruler.realmId);
      const isSovereignSuccession =
        Boolean(succRealm && (succRealm.rulerId === primary.id || succRealm.rulerId === ruler.id)) ||
        ruler.role === 'Monarch' ||
        primary.role === 'Monarch';

      events.push({
        id: generateUniqueId('hist_succ_partition'),
        year: world.currentYear,
        title: isSovereignSuccession
          ? `Coronation & Partition: ${primary.name} of ${succRealm?.name || 'the Realm'}`
          : `Fief Partition: ${primary.name} Succeeds ${ruler.name}`,
        category: isSovereignSuccession ? 'Coronation' : 'Diplomacy',
        description: isSovereignSuccession
          ? `Following ${ruler.name}'s ${ruler.isAlive === false ? 'death' : 'abdication'}, ${primary.name} ascended the throne of ${succRealm?.name || 'the realm'} under ${laws.gender} Partition law while junior heirs received cadet fiefs.`
          : `Following ${ruler.name}'s ${ruler.isAlive === false ? 'death' : 'relinquishment'}, ${primary.name} inherited the senior fiefs under ${laws.gender} Partition law while junior heirs received cadet estates.`,
        primaryActorId: primary.id,
        secondaryActorId: ruler.id,
        realmId: ruler.realmId,
        meta: { isSovereign: isSovereignSuccession, fromRulerId: ruler.id, toRulerId: primary.id },
      });
    } else {
      for (const h of holdings) {
        h.ownerId = primary.id;
      }
      for (const b of world.burgs || []) {
        if (b.ownerId === ruler.id) {
          b.ownerId = primary.id;
          b.rulerTitle = alignTitleToGender(primary.title, primary.gender);
        }
      }
      distributeInheritanceTreasury(ruler, world);

      const lawDescription =
        laws.succession === 'Seniority'
          ? `Agnatic Seniority (eldest living dynast, age ${primary.age})`
          : laws.succession === 'Elective'
          ? 'Elective Moot by the High Council of Vassals'
          : `${laws.gender} Primogeniture`;
      const succRealm = world.realms?.find((r) => r.id === ruler.realmId);
      const isSovereignSuccession =
        Boolean(succRealm && (succRealm.rulerId === primary.id || succRealm.rulerId === ruler.id)) ||
        ruler.role === 'Monarch' ||
        primary.role === 'Monarch';

      events.push({
        id: generateUniqueId('hist_succ_full'),
        year: world.currentYear,
        title: isSovereignSuccession
          ? `Coronation of ${primary.name} of ${succRealm?.name || 'the Realm'}`
          : `Fief Succession: ${primary.name}`,
        category: isSovereignSuccession ? 'Coronation' : 'Diplomacy',
        description: isSovereignSuccession
          ? `${primary.name} ascended the throne of ${succRealm?.name || 'the realm'} under ${lawDescription}, taking possession of the crown holdings and treasury.`
          : `${primary.name} succeeded to the fiefs of ${ruler.name} under ${lawDescription}, assuming stewardship of the local holdings.`,
        primaryActorId: primary.id,
        secondaryActorId: ruler.id,
        realmId: ruler.realmId,
        meta: { isSovereign: isSovereignSuccession, fromRulerId: ruler.id, toRulerId: primary.id },
      });
    }

    autoEnfeoffExcessHoldings(primary, world);
    reconcileFeudalHierarchy(world);
    syncWorldBanners(world);
    return { newRuler: primary, events };
  }
}

export function stepPersonalUnionsMonthly(w: WorldState, monthsDelta: number = 1): void {
  const delta = Math.max(1, monthsDelta);
  const realms = w.realms || [];
  const chars = w.characters || [];
  const burgs = w.burgs || [];

  for (const juniorRealm of realms) {
    if (!juniorRealm.personalUnionWithRealmId) continue;
    const seniorRealm = realms.find((r) => r.id === juniorRealm.personalUnionWithRealmId);

    // Union severed naturally if realms no longer share a living monarch or senior realm collapsed
    if (
      !seniorRealm ||
      seniorRealm.id === juniorRealm.id ||
      !seniorRealm.rulerId ||
      juniorRealm.rulerId !== seniorRealm.rulerId
    ) {
      juniorRealm.personalUnionWithRealmId = undefined;
      juniorRealm.regentId = undefined;
      continue;
    }

    const juniorBurgs = burgs.filter((b) => b.stateId === juniorRealm.id);
    if (juniorBurgs.length === 0) {
      juniorRealm.personalUnionWithRealmId = undefined;
      juniorRealm.regentId = undefined;
      continue;
    }

    // Cultural / religious union friction
    const cultureMismatch = juniorRealm.culture !== seniorRealm.culture;
    const religionMismatch = juniorRealm.religion !== seniorRealm.religion;
    if (cultureMismatch || religionMismatch) {
      const frictionUnrest = (cultureMismatch ? 0.35 : 0) + (religionMismatch ? 0.45 : 0);
      for (const jb of juniorBurgs) {
        jb.unrest = Math.min(100, (jb.unrest || 0) + frictionUnrest * delta);
      }
    }

    const juniorNobles = chars.filter(
      (c) => c.isAlive && c.realmId === juniorRealm.id && c.id !== juniorRealm.rulerId && !c.isMonk && !c.isImprisoned
    );
    const avgLoyalty =
      juniorNobles.length > 0
        ? juniorNobles.reduce((s, c) => s + (c.loyalty ?? 55), 0) / juniorNobles.length
        : 60;
    const maxUnrest = juniorBurgs.reduce((m, b) => Math.max(m, b.unrest || 0), 0);
    const seniorBankrupt = (seniorRealm.budget?.bankruptcyUntilYear || 0) >= (w.currentYear || 1042);

    // Dissolution League if union friction boils over
    if ((avgLoyalty < 32 || maxUnrest >= 58 || (seniorBankrupt && maxUnrest >= 40)) && juniorNobles.length > 0) {
      const rebelLeader =
        (juniorRealm.regentId ? juniorNobles.find((n) => n.id === juniorRealm.regentId) : undefined) ||
        juniorNobles.sort((a, b) => (b.prestige || 0) - (a.prestige || 0))[0];
      if (!rebelLeader) continue;

      const seniorMonarch = chars.find((c) => c.id === seniorRealm.rulerId);
      const rebelRank = getRealmSovereignRank(juniorRealm, rebelLeader.gender);
      rebelLeader.role = 'Monarch';
      rebelLeader.titleTier = rebelRank.titleTier;
      rebelLeader.title = `${rebelRank.rankTitle} of ${stripRealmPrefix(juniorRealm.name)}`;
      rebelLeader.liegeId = undefined;
      juniorRealm.rulerId = rebelLeader.id;
      juniorRealm.personalUnionWithRealmId = undefined;
      juniorRealm.regentId = undefined;

      // Remove union alliance and declare War of Dissolution if senior monarch is able to contest
      juniorRealm.alliedRealmIds = (juniorRealm.alliedRealmIds || []).filter((id) => id !== seniorRealm.id);
      seniorRealm.alliedRealmIds = (seniorRealm.alliedRealmIds || []).filter((id) => id !== juniorRealm.id);
      RealmDiplomacyEngine.adjustRealmRelation(juniorRealm.id, seniorRealm.id, -60, w);

      const juniorTargetHolding = (w.holdings || []).find((h) => {
        const b = burgs.find((bg) => bg.id === juniorRealm.capitalBurgId);
        return b && (h.id === b.id || h.id === `holding_${b.id}`);
      });
      if (seniorMonarch && juniorTargetHolding && (seniorRealm.treasury || 0) >= 160 && !seniorBankrupt) {
        if (!seniorMonarch.claims) seniorMonarch.claims = [];
        let juniorClaim = seniorMonarch.claims.find((cl) => cl.holdingId === juniorTargetHolding.id);
        if (!juniorClaim) {
          juniorClaim = {
            holdingId: juniorTargetHolding.id,
            claimantId: seniorMonarch.id,
            isPressed: true,
            isStrong: true,
          };
          seniorMonarch.claims.push(juniorClaim);
        }
        ClaimAndWarEngine.declareClaimantWar(seniorMonarch, juniorClaim, w, {
          allowTruceBreak: true,
          warType: 'liberation',
        });
      }

      if (!w.history) w.history = [];
      w.history.push({
        id: generateUniqueId('hist_union_dissolved'),
        year: w.currentYear || 1042,
        title: `Dissolution League: ${juniorRealm.name} Breaks From ${seniorRealm.name}`,
        category: 'Coronation',
        description: `Driven by union grievances (${maxUnrest >= 58 ? 'urban unrest' : 'noble discontent'}), ${rebelLeader.name} dissolved the Personal Union with ${seniorRealm.name} and claimed sovereign rule over ${juniorRealm.name}!`,
        primaryActorId: rebelLeader.id,
        secondaryActorId: seniorMonarch?.id,
        realmId: juniorRealm.id,
        rootCauseTag: 'union_dissolution',
        meta: { isSovereign: true, toRulerId: rebelLeader.id },
      });
    }
  }
}

// ============================================
// 12. PLAYER FEUDAL ACTION ENGINE
// ============================================

export class PlayerActionEngine {
  static sendGift(donor: Character, target: Character, amount: number, world: WorldState): boolean {
    if ((donor.treasury || 0) < amount || amount <= 0) {
      return false; // Prevent infinite gold exploit
    }
    donor.treasury = Math.round(((donor.treasury || 0) - amount) * 10) / 10;
    target.treasury = Math.round(((target.treasury || 0) + amount) * 10) / 10;

    if (!target.opinions) target.opinions = {};
    target.opinions[donor.id] = Math.min(100, (target.opinions[donor.id] || 0) + 25);

    donor.prestige = (donor.prestige || 0) + 15;

    world.history.push({
      id: generateUniqueId('hist_gift'),
      year: world.currentYear,
      title: `Imperial Gift to ${target.name}`,
      category: 'Dynastic Drama',
      description: `${donor.name} bestowed ${amount} gold sovereigns upon ${target.name}.`,
      primaryActorId: donor.id,
      secondaryActorId: target.id,
      realmId: donor.realmId,
    });
    return true;
  }

  static ransomPrisoner(
    payer: Character,
    prisoner: Character,
    world: WorldState
  ): { success: boolean; summary: string } {
    if (!prisoner.isAlive || !prisoner.isImprisoned) {
      return { success: false, summary: `${prisoner.name} is not currently imprisoned.` };
    }
    const ransomCost =
      prisoner.titleTier === 'Emperor' || prisoner.titleTier === 'King'
        ? 400
        : prisoner.titleTier === 'Duke'
        ? 220
        : prisoner.titleTier === 'Count'
        ? 120
        : 65;

    const payerRealm = world.realms?.find((r) => r.rulerId === payer.id);
    const useCrown = Boolean(payerRealm && (payerRealm.treasury ?? 0) >= ransomCost);
    const avail = useCrown ? (payerRealm?.treasury ?? 0) : (payer.treasury || 0);
    if (avail < ransomCost) {
      return {
        success: false,
        summary: `Ransoming ${prisoner.name} requires ${ransomCost}g (Available: ${Math.round(avail)}g).`,
      };
    }

    if (useCrown && payerRealm) {
      payerRealm.treasury = Math.round(((payerRealm.treasury ?? 0) - ransomCost) * 10) / 10;
      recordRealmBudgetExtra(payerRealm, world, 'ransomsPaid', ransomCost);
    } else {
      payer.treasury = Math.round(((payer.treasury || 0) - ransomCost) * 10) / 10;
    }

    const captorRealm = world.realms?.find((r) => r.id === prisoner.realmId);
    const captor =
      world.characters.find((c) => c.id === prisoner.liegeId && c.isAlive) ||
      world.characters.find((c) => c.id === captorRealm?.rulerId && c.isAlive);
    if (captor && captor.id !== prisoner.id && captor.id !== payer.id) {
      captor.treasury = Math.round(((captor.treasury || 0) + ransomCost) * 10) / 10;
    }

    prisoner.isImprisoned = false;
    if (prisoner.v17Traits) prisoner.v17Traits = prisoner.v17Traits.filter((t) => t !== 'Imprisoned');
    prisoner.opinions = prisoner.opinions || {};
    prisoner.opinions[payer.id] = Math.min(100, (prisoner.opinions[payer.id] ?? 15) + 35);
    payer.prestige = (payer.prestige || 100) + 20;

    if (!world.history) world.history = [];
    world.history.push({
      id: generateUniqueId('hist_ransom_paid'),
      year: world.currentYear,
      title: `Royal Ransom Paid for ${prisoner.name}`,
      category: 'Dynastic Drama',
      description: `${payer.name} paid ${ransomCost}g to ransom ${prisoner.name} from captivity.`,
      primaryActorId: payer.id,
      secondaryActorId: prisoner.id,
      realmId: payer.realmId,
    });
    return {
      success: true,
      summary: `Paid ${ransomCost}g ransom to free ${prisoner.name}!`,
    };
  }

  static bestowHonorificTitle(monarch: Character, target: Character, titleName: string, world: WorldState): void {
    target.title = `${titleName} of ${world.realms.find((r) => r.id === monarch.realmId)?.name || 'the Realm'}`;
    target.prestige = (target.prestige || 0) + 50;
    if (!target.opinions) target.opinions = {};
    target.opinions[monarch.id] = Math.min(100, (target.opinions[monarch.id] || 0) + 30);
    recalculateAllGravitas(world);
  }

  /**
   * Grants the high honor of a personal heraldic banner to a lower-rank subject.
   * Strictly restricted to bestowers of Duke, King, or Emperor rank.
   */
  static bestowPersonalBanner(
    bestower: Character,
    target: Character,
    world: WorldState
  ): { success: boolean; summary: string } {
    if (!bestower || !target || !target.isAlive) {
      return { success: false, summary: 'Both granter and recipient must be living members of the realm.' };
    }
    if (bestower.id === target.id) {
      return { success: false, summary: 'A ruler cannot bestow an honorific banner upon themselves.' };
    }
    if (!canBestowBanner(bestower)) {
      return {
        success: false,
        summary: `Denied: ${bestower.name} (${bestower.titleTier || bestower.role}) lacks ducal or royal authority. Only a Duke or King may bestow a personal banner.`,
      };
    }
    if (target.hasPersonalBanner) {
      return {
        success: false,
        summary: `${target.name} already holds a personal heraldic banner.`,
      };
    }

    const fromNobleHouse = isNobleOrigin(target) && Boolean(target.coatOfArms?.config);
    const grantedArms = fromNobleHouse
      ? differenceCadetHouseArms(
          target.coatOfArms,
          `${target.realmId}_${target.houseName}`,
          `${target.houseName}_${target.id}_${world.currentYear}`
        )
      : generateUniqueHouseHeraldry(
          `bestowed_${bestower.id}_${target.id}_${world.currentYear}`,
          buildUsedHeraldrySet(world),
          {
            gender: target.gender,
            isLanded: true,
          }
        );

    target.coatOfArms = cloneCoatOfArmsData(grantedArms);
    target.hasPersonalBanner = true;
    target.bannerBestowedById = bestower.id;
    target.bannerBestowedByName = bestower.title || bestower.name;
    target.bannerBestowedYear = world.currentYear;
    target.prestige = (target.prestige || 100) + 85;
    target.loyalty = Math.min(100, (target.loyalty ?? 60) + 25);
    if (!target.opinions) target.opinions = {};
    target.opinions[bestower.id] = Math.min(100, (target.opinions[bestower.id] ?? 10) + 45);

    if (!world.history) world.history = [];
    world.history.push({
      id: generateUniqueId('hist_banner'),
      year: world.currentYear,
      title: `Great Honor: Banner Bestowed on ${target.name}`,
      category: 'Coronation',
      description: `By decree of ${bestower.title || bestower.name}, ${target.name} was granted the rare honor of bearing a personal heraldic banner (${grantedArms.blazon || 'newly blazoned arms'}).`,
      primaryActorId: bestower.id,
      secondaryActorId: target.id,
      realmId: bestower.realmId,
    });

    syncWorldBanners(world);
    recalculateAllGravitas(world);
    return {
      success: true,
      summary: `Bestowed personal banner upon ${target.name} (+85 Prestige, +45 Opinion)!`,
    };
  }

  static befriendCharacter(actor: Character, target: Character, world: WorldState): { success: boolean; summary: string } {
    if (!actor.isAlive || !target.isAlive || actor.id === target.id) {
      return { success: false, summary: 'Invalid diplomatic target.' };
    }
    if (!actor.opinions) actor.opinions = {};
    if (!target.opinions) target.opinions = {};
    actor.opinions[target.id] = Math.min(100, (actor.opinions[target.id] ?? 0) + 35);
    target.opinions[actor.id] = Math.min(100, (target.opinions[actor.id] ?? 0) + 35);

    if (actor.rivalId === target.id) actor.rivalId = undefined;
    if (target.rivalId === actor.id) target.rivalId = undefined;

    if ((target.opinions[actor.id] ?? 0) >= 35) {
      actor.friendId = target.id;
      target.friendId = actor.id;
    }
    actor.stress = Math.max(0, (actor.stress || 0) - 18);
    target.loyalty = Math.min(100, (target.loyalty ?? 55) + 18);

    world.history.push({
      id: generateUniqueId('hist_befriend'),
      year: world.currentYear,
      title: `Bond of Friendship: ${actor.name} & ${target.name}`,
      category: 'Dynastic Drama',
      description: `${actor.name} and ${target.name} swore mutual fellowship in council, strengthening realm harmony.`,
      primaryActorId: actor.id,
      secondaryActorId: target.id,
      realmId: actor.realmId,
    });
    recalculateAllGravitas(world);
    return { success: true, summary: `Befriended ${target.name} (+35 opinion, loyal bond forged).` };
  }

  static denounceCharacter(actor: Character, target: Character, world: WorldState): { success: boolean; summary: string } {
    if (!actor.isAlive || !target.isAlive || actor.id === target.id) {
      return { success: false, summary: 'Invalid rivalry target.' };
    }
    if (!actor.opinions) actor.opinions = {};
    if (!target.opinions) target.opinions = {};
    actor.opinions[target.id] = Math.max(-100, (actor.opinions[target.id] ?? 0) - 45);
    target.opinions[actor.id] = Math.max(-100, (target.opinions[actor.id] ?? 0) - 45);

    if (actor.friendId === target.id) actor.friendId = undefined;
    if (target.friendId === actor.id) target.friendId = undefined;
    actor.rivalId = target.id;
    target.rivalId = actor.id;
    actor.dread = Math.min(100, (actor.dread || 10) + 8);
    target.loyalty = Math.max(5, (target.loyalty ?? 55) - 22);

    world.history.push({
      id: generateUniqueId('hist_denounce'),
      year: world.currentYear,
      title: `Court Rivalry: ${actor.name} Denounces ${target.name}`,
      category: 'Dynastic Drama',
      description: `${actor.name} publicly denounced ${target.name} before the peers of the realm, igniting an open rivalry.`,
      primaryActorId: actor.id,
      secondaryActorId: target.id,
      realmId: actor.realmId,
    });
    recalculateAllGravitas(world);
    return { success: true, summary: `Declared rivalry with ${target.name} (-45 opinion).` };
  }

  static arrangeMarriage(
    charA: Character,
    charB: Character,
    world: WorldState,
    options?: {
      marriageType?: 'Patrilineal' | 'Matrilineal';
      idx?: WorldTickIndex;
      houseCache?: Map<string, ReturnType<typeof computeHouseProfile>>;
      precomputedLegality?: ReturnType<typeof checkMarriageLegality>;
      precomputedProspect?: ReturnType<typeof evaluateMarriageProspect>;
      royalLookup?: ReturnType<typeof buildRoyalLineageLookup>;
      feudEnemyHouses?: Map<string, Set<string>>;
    }
  ): { success: boolean; summary: string } {
    const legality =
      options?.precomputedLegality ||
      checkMarriageLegality(charA, charB, world, options?.idx?.charById, options?.idx?.realmById, {
        royalLookup: options?.royalLookup,
        feudEnemyHouses: options?.feudEnemyHouses,
      });
    if (!legality.allowed) {
      return { success: false, summary: legality.reason || 'Marriage prohibited by Crown Law.' };
    }
    if (charA.realmId !== charB.realmId && RealmDiplomacyEngine.areRealmsEnemies(charA.realmId, charB.realmId, world)) {
      return {
        success: false,
        summary: 'Marriage refused: the two realms are proclaimed Enemies! End enmity or sign peace first.',
      };
    }

    // Hard unlanded scion carrying capacity cap (>= 35 living blood scions per house)
    const isImportantParty = (c: Character) =>
      c.role === 'Monarch' ||
      c.role === 'Crown Heir' ||
      c.titleTier === 'Emperor' ||
      c.titleTier === 'King' ||
      c.titleTier === 'Duke' ||
      c.titleTier === 'Count' ||
      c.titleTier === 'Baron' ||
      Boolean(c.heldHoldingIds && c.heldHoldingIds.length > 0);
    if (!isImportantParty(charA) && !isImportantParty(charB)) {
      const countLiving = (house?: string) =>
        house
          ? (world.characters || []).filter((c) => c.isAlive !== false && c.houseName === house).length
          : 0;
      if (countLiving(charA.houseName) >= 35 || countLiving(charB.houseName) >= 35) {
        return {
          success: false,
          summary: 'House carrying capacity reached: surplus unlanded scions are directed toward orders, guilds, or clergy.',
        };
      }
    }

    const prospect =
      options?.precomputedProspect ||
      evaluateMarriageProspect(charA, charB, world, {
        idx: options?.idx,
        houseCache: options?.houseCache,
        legality,
      });
    if (!prospect.accepted) {
      return {
        success: false,
        summary: `Marriage refused (Score ${prospect.score >= 0 ? '+' : ''}${prospect.score}): ${prospect.reasons[0] || 'House prestige disparity.'}`,
      };
    }

    const isAlliedMatch =
      charA.realmId !== charB.realmId && RealmDiplomacyEngine.areRealmsAllied(charA.realmId, charB.realmId, world);

    charA.spouseId = charB.id;
    charB.spouseId = charA.id;
    charA.marriageYear = world.currentYear;
    charB.marriageYear = world.currentYear;
    const isFemalePrimary = (ch: Character, partner: Character): boolean =>
      ch.gender === 'female' &&
      (ch.role === 'Monarch' ||
        ch.role === 'Crown Heir' ||
        ch.role === 'Heir' ||
        (['Emperor', 'King', 'Duke', 'Count'].includes(ch.titleTier || '') &&
          !['Emperor', 'King', 'Duke'].includes(partner.titleTier || '')));
    const powerA = getCharacterIndividualPowerbase(charA, world);
    const powerB = getCharacterIndividualPowerbase(charB, world);
    let mType: Character['marriageType'];
    if (options?.marriageType === 'Matrilineal' || options?.marriageType === 'Patrilineal') {
      mType = options.marriageType;
    } else if (isFemalePrimary(charA, charB) || isFemalePrimary(charB, charA)) {
      mType = 'Matrilineal';
    } else if (legality.isBloodRelative) {
      mType = 'Consanguineous';
    } else if (legality.isRoyalMatch && !['Commoner', 'Baron'].includes(charA.titleTier || '') && !['Commoner', 'Baron'].includes(charB.titleTier || '')) {
      mType = 'Royal Union';
    } else {
      const femalePartner = charB.gender === 'female' ? charB : charA.gender === 'female' ? charA : undefined;
      const malePartner = charA.gender === 'male' ? charA : charB.gender === 'male' ? charB : undefined;
      if (femalePartner && malePartner) {
        const fPower = femalePartner.id === charA.id ? powerA : powerB;
        const mPower = malePartner.id === charA.id ? powerA : powerB;
        mType = fPower > mPower * 1.15 ? 'Matrilineal' : 'Patrilineal';
      } else {
        mType =
          prospect.candidateHouse.influenceScore > prospect.suitorHouse.influenceScore + 18 && charB.gender === 'female'
            ? 'Matrilineal'
            : 'Patrilineal';
      }
    }
    charA.marriageType = mType;
    charB.marriageType = mType;

    if (!charA.opinions) charA.opinions = {};
    if (!charB.opinions) charB.opinions = {};
    const opGain = isAlliedMatch ? 45 : 35;
    charA.opinions[charB.id] = Math.min(100, (charA.opinions[charB.id] ?? 15) + opGain);
    charB.opinions[charA.id] = Math.min(100, (charB.opinions[charA.id] ?? 15) + opGain);
    const prestigeGainA = Math.round((isAlliedMatch ? 80 : 50) + prospect.candidateHouse.influenceScore * 0.65);
    const prestigeGainB = Math.round((isAlliedMatch ? 80 : 50) + prospect.suitorHouse.influenceScore * 0.65);
    charA.prestige = (charA.prestige || 100) + prestigeGainA;
    charB.prestige = (charB.prestige || 100) + prestigeGainB;

    // --- MARRIAGE DOWRY, WEDDING PAGEANTRY & ROYAL FEUDAL AID ---
    const bride = charB.gender === 'female' ? charB : charA;
    const groom = bride.id === charA.id ? charB : charA;
    const brideRealm = world.realms?.find((r) => r.id === bride.realmId);
    const brideFather = bride.knownFatherId
      ? world.characters.find((c) => c.id === bride.knownFatherId && c.isAlive)
      : undefined;
    const isBridePrincess = Boolean(
      brideRealm &&
        getRealmSovereignRank(brideRealm).isRoyalOrHigher &&
        (brideRealm.rulerId === bride.id ||
          brideRealm.rulerId === bride.knownFatherId ||
          brideRealm.rulerId === bride.motherId)
    );
    const brideTierBase =
      isBridePrincess || bride.titleTier === 'King' || bride.titleTier === 'Emperor'
        ? 75
        : bride.titleTier === 'Duke'
        ? 45
        : bride.titleTier === 'Count'
        ? 22
        : 10;

    let dowryNote = '';
    if (isBridePrincess && brideRealm && (brideRealm.treasury ?? 0) >= brideTierBase * 0.6) {
      const dowryPaid = Math.round(Math.min(brideTierBase, (brideRealm.treasury ?? 0) * 0.16));
      if (dowryPaid >= 5) {
        brideRealm.treasury = Math.round(((brideRealm.treasury ?? 0) - dowryPaid) * 10) / 10;
        recordRealmBudgetExtra(brideRealm, world, 'diplomacyAndPatronage', dowryPaid);
        groom.treasury = Math.round(((groom.treasury || 0) + dowryPaid * 0.75) * 10) / 10;
        const capBurg = world.burgs?.find((b) => b.id === brideRealm.capitalBurgId);
        if (capBurg) {
          const nextT = Math.round(((capBurg.treasury || 0) + dowryPaid * 0.25) * 10) / 10;
          capBurg.treasury = nextT;
          const mkt = world.economy?.burgMarkets?.[capBurg.id];
          if (mkt) mkt.treasury = nextT;
        }
        // Feudal Aid levied on landed vassals for the marriage of the Monarch's daughter/son
        let weddingAid = 0;
        for (const v of world.characters) {
          if (v.isAlive && v.realmId === brideRealm.id && v.id !== brideRealm.rulerId && (v.treasury || 0) >= 35) {
            const aid = Math.min(10, Math.round((v.treasury || 0) * 0.025));
            if (aid >= 2) {
              v.treasury = Math.round(((v.treasury || 0) - aid) * 10) / 10;
              weddingAid += aid;
            }
          }
        }
        if (weddingAid > 0) {
          brideRealm.treasury = Math.round(((brideRealm.treasury ?? 0) + weddingAid) * 10) / 10;
          recordRealmBudgetExtra(brideRealm, world, 'scutageAndAidsIncome', weddingAid);
        }
        dowryNote = ` (${dowryPaid}g Royal Dowry${weddingAid > 0 ? ` · ${weddingAid}g Vassal Aid` : ''})`;
      }
    } else {
      const sponsor = brideFather && (brideFather.treasury || 0) >= 15 ? brideFather : bride;
      const dowryPaid = Math.round(Math.min(brideTierBase, (sponsor.treasury || 0) * 0.2));
      if (dowryPaid >= 3) {
        sponsor.treasury = Math.round(((sponsor.treasury || 0) - dowryPaid) * 10) / 10;
        groom.treasury = Math.round(((groom.treasury || 0) + dowryPaid * 0.75) * 10) / 10;
        const hostBurg =
          world.burgs?.find((b) => b.ownerId === groom.id || b.ownerId === sponsor.id) ||
          world.burgs?.find((b) => b.stateId === groom.realmId && b.isCapital);
        if (hostBurg) {
          const nextT = Math.round(((hostBurg.treasury || 0) + dowryPaid * 0.25) * 10) / 10;
          hostBurg.treasury = nextT;
          const mkt = world.economy?.burgMarkets?.[hostBurg.id];
          if (mkt) mkt.treasury = nextT;
        }
        dowryNote = ` (${dowryPaid}g Dowry & Wedding Feast)`;
      }
    }

    let allianceNote = dowryNote;
    if (legality.isBloodRelative) {
      allianceNote += ` (${legality.kinship} Union)`;
    }

    recordCharacterMemory(charA, {
      year: world.currentYear,
      type: 'joy',
      label: `Wedded ${charB.name}`,
      detail: `Wedded ${formatCharacterWithHouseSafe(charB.name, charB.houseName)}${allianceNote}.`,
      otherCharacterId: charB.id,
      otherCharacterName: charB.name,
      opinionDelta: opGain,
    });
    recordCharacterMemory(charB, {
      year: world.currentYear,
      type: 'joy',
      label: `Wedded ${charA.name}`,
      detail: `Wedded ${formatCharacterWithHouseSafe(charA.name, charA.houseName)}${allianceNote}.`,
      otherCharacterId: charA.id,
      otherCharacterName: charA.name,
      opinionDelta: opGain,
    });

    // Cross-border intermarriage creates hereditary dynastic claims & succession entanglements
    if (charA.realmId !== charB.realmId) {
      const relBoost = Math.round(22 + Math.max(prospect.suitorHouse.negotiatingPower, prospect.candidateHouse.negotiatingPower) * 0.5);
      RealmDiplomacyEngine.adjustRealmRelation(charA.realmId, charB.realmId, relBoost, world);

      const grantMaritalClaim = (claimant: Character, spouse: Character) => {
        const spouseHolding = (world.holdings || []).find((h) => h.ownerId === spouse.id);
        if (!spouseHolding) return;
        if (!claimant.claims) claimant.claims = [];
        if (!claimant.claims.some((cl) => cl.holdingId === spouseHolding.id)) {
          claimant.claims.push({
            holdingId: spouseHolding.id,
            claimantId: claimant.id,
            isPressed: false,
            isStrong: false,
            isAncestral: false,
            originHouse: spouse.houseName,
            grantedYear: world.currentYear,
          });
        }
      };
      grantMaritalClaim(charA, charB);
      grantMaritalClaim(charB, charA);

      const isHighNobleMatch =
        ['Emperor', 'King', 'Duke'].includes(charA.titleTier || '') ||
        ['Emperor', 'King', 'Duke'].includes(charB.titleTier || '') ||
        charA.role === 'Crown Heir' ||
        charA.role === 'Heir' ||
        charB.role === 'Crown Heir' ||
        charB.role === 'Heir' ||
        prospect.suitorHouse.influenceScore >= 55 ||
        prospect.candidateHouse.influenceScore >= 55;
      const allianceRelThreshold =
        prospect.suitorHouse.influenceScore >= 60 || prospect.candidateHouse.influenceScore >= 60 ? 15 : 26;
      const realmAObj = world.realms.find((r) => r.id === charA.realmId);
      const realmBObj = world.realms.find((r) => r.id === charB.realmId);
      const canExpandAllies =
        (realmAObj?.alliedRealmIds?.length || 0) < RealmDiplomacyEngine.getMaxAlliancesForRealm(charA.realmId, world) &&
        (realmBObj?.alliedRealmIds?.length || 0) < RealmDiplomacyEngine.getMaxAlliancesForRealm(charB.realmId, world);
      if (
        isHighNobleMatch &&
        !isAlliedMatch &&
        canExpandAllies &&
        RealmDiplomacyEngine.getRealmRelation(charA.realmId, charB.realmId, world) >= allianceRelThreshold
      ) {
        const res = RealmDiplomacyEngine.forgeAlliance(charA.realmId, charB.realmId, world, true, 'Dynastic Marriage Pact');
        allianceNote += res.success
          ? ' & Inter-State Dynastic Marriage Pact forged!'
          : ' (Cross-Border Dynastic Claims seeded!)';
      } else if (isAlliedMatch) {
        allianceNote += ' (Allied Pact & Succession Ties reinforced!)';
      } else {
        allianceNote += ' (Cross-Border Dynastic Claims seeded!)';
      }
      // Actually seed a real Weak Dynastic Claim on the foreign capital holding so Succession Wars can fire!
      const capBurgB = world.burgs?.find((b) => b.id === realmBObj?.capitalBurgId);
      const capHoldingB = capBurgB
        ? world.holdings?.find((h) => h.id === `holding_${capBurgB.id}` || h.name === capBurgB.name)
        : undefined;
      if (capHoldingB && !charA.claims?.some((cl) => cl.holdingId === capHoldingB.id)) {
        if (!charA.claims) charA.claims = [];
        charA.claims.push({
          holdingId: capHoldingB.id,
          claimantId: charA.id,
          isPressed: false,
          isStrong: false,
          claimReason: `Cross-border marriage union with ${charB.name} of House ${charB.houseName}`,
          originHouse: charB.houseName,
          grantedYear: world.currentYear || 1042,
        });
      }
    }

    // Marriage-driven Cadet Branch formation ONLY when holding Baron+ title AND
    // husband and wife possess similar individual powerbases and influence.
    // Otherwise the union strictly preserves its original Matrilineal / Patrilineal lineage.
    const cadetCandidate = [charA, charB].find((c) => {
      const spouse = c.id === charA.id ? charB : charA;
      return (
        !c.isCadetFounder &&
        c.role !== 'Monarch' &&
        c.role !== 'Crown Heir' &&
        c.role !== 'Heir' &&
        canFoundCadetBranch(c, world, spouse)
      );
    });
    if (cadetCandidate && worldRand(world, 'succession_cadet', cadetCandidate.id, 'pick') < (legality.isForeign ? 0.35 : 0.25)) {
      const seatHolding =
        (world.holdings || []).find((h) => h.ownerId === cadetCandidate.id) ||
        (world.holdings || []).find((h) => h.ownerId === (cadetCandidate.id === charA.id ? charB.id : charA.id));
      if (seatHolding) {
        const spouse = cadetCandidate.id === charA.id ? charB : charA;
        const created = DynasticFeudEngine.createCadetBranch(
          cadetCandidate,
          seatHolding,
          world,
          spouse.houseName,
          legality.isForeign ? 'Balanced Foreign Union Endowment' : 'Balanced Noble Union Endowment'
        );
        if (created) {
          allianceNote += ` · Cadet House ${created.name} (${created.parentDynasty}${created.connectedHouse ? ` & ${created.connectedHouse}` : ''}) founded!`;
        }
      }
    }

    if (!world.history) world.history = [];
    world.history.push({
      id: generateUniqueId('hist_marriage'),
      year: world.currentYear,
      title: `Dynastic Marriage: ${charA.name} & ${charB.name}`,
      category: 'Dynastic Drama',
      description: `House ${charA.houseName} (${prospect.suitorHouse.powerTier}) and House ${charB.houseName} (${prospect.candidateHouse.powerTier}) sealed a ${mType} marital pact in Year ${world.currentYear}.${allianceNote}`,
      primaryActorId: charA.id,
      secondaryActorId: charB.id,
      realmId: charA.realmId,
    });
    recalculateAllGravitas(world);
    return { success: true, summary: `Marriage pact sealed between ${charA.name} and ${charB.name}${allianceNote}` };
  }

  static appointCouncilSeat(
    monarch: Character,
    target: Character,
    role: CouncilOffice,
    world: WorldState
  ): { success: boolean; summary: string } {
    if (!target.isAlive || target.id === monarch.id || (target.age ?? 0) < 16) {
      return { success: false, summary: 'Cannot appoint minor or invalid target to council seat.' };
    }
    const prevHolder = world.characters.find(
      (c) => c.isAlive && c.realmId === monarch.realmId && c.role === role && c.id !== target.id
    );
    if (prevHolder) {
      const monarchTier = monarch.titleTier || 'King';
      const cappedPrevTier =
        prevHolder.titleTier && getTitleTierRank(prevHolder.titleTier) < getTitleTierRank(monarchTier)
          ? prevHolder.titleTier
          : getLowerTitleTier(monarchTier);
      prevHolder.titleTier = cappedPrevTier;
      prevHolder.role =
        cappedPrevTier === 'Duke'
          ? 'Vassal Duke'
          : cappedPrevTier === 'Count'
          ? 'Vassal Count'
          : cappedPrevTier === 'Baron'
          ? 'Vassal Baron'
          : 'Hedge Knight';
      if (!prevHolder.opinions) prevHolder.opinions = {};
      prevHolder.opinions[monarch.id] = Math.max(-100, (prevHolder.opinions[monarch.id] ?? 0) - 20);
    }

    const targetRealm = world.realms.find((r) => r.id === monarch.realmId);
    const realmName = targetRealm?.name || 'the Realm';
    const localizedTitle = targetRealm ? getLocalizedCouncilTitle(role, targetRealm, world) : role;
    const monarchTier = monarch.titleTier || 'King';
    if (getTitleTierRank(target.titleTier) >= getTitleTierRank(monarchTier)) {
      target.titleTier = getLowerTitleTier(monarchTier);
    }
    target.role = role;
    target.title = `${localizedTitle} of ${realmName}`;
    target.courtPosition = {
      orbit: 'INNER_RING',
      capitalSecrets: target.courtPosition?.capitalSecrets ?? 20,
      capitalBottlenecks: target.courtPosition?.capitalBottlenecks ?? 20,
      capitalFavors: target.courtPosition?.capitalFavors ?? 20,
      decayPressure: 0,
    };
    if (!target.opinions) target.opinions = {};
    target.opinions[monarch.id] = Math.min(100, (target.opinions[monarch.id] ?? 0) + 25);
    target.loyalty = Math.min(100, (target.loyalty ?? 55) + 20);
    recalculateAllGravitas(world);
    recalculateDynamicLoyalty(world, false);
    return { success: true, summary: `${target.name} appointed ${localizedTitle} of ${realmName}!` };
  }

  static confirmVassalCharter(
    monarch: Character,
    vassal: Character,
    world: WorldState
  ): { success: boolean; summary: string } {
    if (!vassal.isAlive || vassal.id === monarch.id) {
      return { success: false, summary: 'Invalid vassal target.' };
    }
    monarch.prestige = Math.max(0, (monarch.prestige || 100) - 25);
    if (!vassal.opinions) vassal.opinions = {};
    vassal.opinions[monarch.id] = Math.min(100, (vassal.opinions[monarch.id] ?? 0) + 20);
    vassal.grudges = [];
    vassal.loyalty = Math.min(100, (vassal.loyalty ?? 55) + 16);
    recalculateDynamicLoyalty(world, false);
    return {
      success: true,
      summary: `Feudal Charters confirmed for ${vassal.name} (+20 opinion, +16 loyalty, grudges cleared; -25 prestige).`,
    };
  }

  static demandOathOfFealty(
    monarch: Character,
    vassal: Character,
    world: WorldState
  ): { success: boolean; summary: string } {
    if (!vassal.isAlive || vassal.id === monarch.id) {
      return { success: false, summary: 'Invalid vassal target.' };
    }
    const mHouse = computeHouseProfile(monarch.houseName, world);
    const vHouse = computeHouseProfile(vassal.houseName, world);
    const op = vassal.opinions?.[monarch.id] ?? 0;
    const isAmbitious = (vassal.personalityTraits || []).includes('Ambitious') || (vassal.v17Traits || []).includes('Ambitious');
    const leverage = op + (mHouse.negotiatingPower - vHouse.negotiatingPower) * 1.4 + ((monarch.dread || 0) > 50 ? 15 : 0) - (isAmbitious ? 18 : 0);

    if (!vassal.opinions) vassal.opinions = {};
    if (leverage >= 5) {
      vassal.opinions[monarch.id] = Math.min(100, op + 10);
      vassal.loyalty = Math.min(100, (vassal.loyalty ?? 55) + 15);
      monarch.prestige = (monarch.prestige || 100) + 15;
      recalculateDynamicLoyalty(world, false);
      return {
        success: true,
        summary: `${vassal.name} knelt and renewed their Oath of Fealty (+15 loyalty, +10 opinion, +15 prestige).`,
      };
    }

    vassal.opinions[monarch.id] = Math.max(-100, op - 15);
    vassal.loyalty = Math.max(5, (vassal.loyalty ?? 55) - 10);
    recalculateDynamicLoyalty(world, false);
    return {
      success: false,
      summary: `${vassal.name} balked at renewing fealty! (-15 opinion, -10 loyalty).`,
    };
  }

  static grantCountyToLord(
    monarch: Character,
    countyId: string,
    recipientId: string,
    world: WorldState
  ): { success: boolean; summary: string } {
    const county = (world.counties || []).find((c) => c.id === countyId);
    const recipient = (world.characters || []).find((c) => c.id === recipientId && c.isAlive !== false);
    if (!county || !recipient) return { success: false, summary: 'County or recipient lord not found.' };
    if (county.rulerId !== monarch.id) return { success: false, summary: 'You do not directly hold this county.' };
    const realm = world.realms.find((r) => r.id === county.realmId);
    if (realm?.capitalBurgId && county.capitalBurgId === realm.capitalBurgId) {
      return { success: false, summary: 'Cannot give away the Royal Capital seat.' };
    }

    county.rulerId = recipient.id;
    if (recipient.coatOfArms) county.coatOfArms = cloneCoatOfArmsData(recipient.coatOfArms);
    const capBurg = (world.burgs || []).find((b) => b.id === county.capitalBurgId);
    if (capBurg) {
      capBurg.ownerId = recipient.id;
      capBurg.rulerTitle = recipient.title;
    }
    for (const h of world.holdings || []) {
      if (h.provinceId === county.id && h.ownerId === monarch.id) {
        h.ownerId = recipient.id;
      }
    }

    recipient.countyId = recipient.countyId || county.id;
    recipient.liegeId = monarch.id;
    const grantorTier: TitleTier =
      monarch.titleTier || getRealmSovereignRank(realm, monarch.gender).titleTier;
    const fiefClean = (capBurg?.name || county.name.replace(/^(Barony of|Earldom of|County of|Crown County of|Appanage County of)\s*/i, '')).trim();
    const useEarl = county.name.toLowerCase().startsWith('earldom');
    const grantStyle = getSubordinateVassalStyle(
      realm,
      grantorTier,
      recipient.gender || 'male',
      fiefClean,
      'county_fief',
      useEarl
    );
    if (
      !recipient.titleTier ||
      ['Commoner', 'Mayor', 'Baron'].includes(recipient.titleTier) ||
      getTitleTierRank(recipient.titleTier) >= getTitleTierRank(grantorTier)
    ) {
      recipient.titleTier = grantStyle.titleTier;
      recipient.role = grantStyle.role;
      recipient.title = grantStyle.title;
      if (capBurg) capBurg.rulerTitle = grantStyle.title;
    }
    monarch.vassalIds = monarch.vassalIds || [];
    if (!monarch.vassalIds.includes(recipient.id)) monarch.vassalIds.push(recipient.id);

    if (!recipient.opinions) recipient.opinions = {};
    recipient.opinions[monarch.id] = Math.min(100, (recipient.opinions[monarch.id] ?? 0) + 35);
    recipient.loyalty = Math.min(100, (recipient.loyalty ?? 55) + 28);
    monarch.prestige = (monarch.prestige || 100) + 20;

    ensureDynastyOnTitleGrant(recipient, capBurg, world);
    if (!world.history) world.history = [];
    world.history.push({
      id: generateUniqueId('hist_grant'),
      year: world.currentYear,
      title: `Fief Granted: ${county.name} to ${recipient.name}`,
      category: 'Dynastic Drama',
      description: `${monarch.name} invested ${formatCharacterWithHouseSafe(recipient.name, recipient.houseName, capBurg?.name)} with the hereditary fief of ${county.name}.`,
      primaryActorId: monarch.id,
      secondaryActorId: recipient.id,
      realmId: monarch.realmId,
    });

    recalculateAllGravitas(world);
    recalculateDynamicLoyalty(world, false);
    return {
      success: true,
      summary: `Granted ${county.name} to ${recipient.name} (+35 opinion, +28 loyalty).`,
    };
  }

  static ennobleNewLordForCounty(
    monarch: Character,
    countyId: string,
    world: WorldState
  ): { success: boolean; summary: string } {
    const county = (world.counties || []).find((c) => c.id === countyId);
    if (!county) return { success: false, summary: 'County not found.' };
    if (county.rulerId !== monarch.id) return { success: false, summary: 'You do not directly hold this county.' };
    const realm = world.realms.find((r) => r.id === county.realmId);
    if (realm?.capitalBurgId && county.capitalBurgId === realm.capitalBurgId) {
      return { success: false, summary: 'Cannot ennoble a new lord over the Royal Capital seat.' };
    }

    const capBurg = (world.burgs || []).find((b) => b.id === county.capitalBurgId);
    const fiefBase = (capBurg?.name || county.name.replace(/^(Barony of|Crown |County of |Appanage County of )/i, '')).trim();
    const isMale = hasEqualMartialGenderLaw(realm, world)
      ? worldRand(world, 'grant_county', county.id, 'gender_eq') < 0.5
      : worldRand(world, 'grant_county', county.id, 'gender') < 0.85;
    const existingHouses = new Set(
      (world.characters || [])
        .map((c) => sanitizeHouseName(c.houseName).toLowerCase())
        .filter(Boolean)
    );
    const newHouseName = generateCultureAwareHouseName(
      realm?.culture || capBurg?.culture,
      existingHouses,
      fiefBase,
      `${realm?.id || 'r'}_${county.id}_${world.currentYear}_${world.characters?.length || 0}`
    );
    const realmFirstExclusions = (world.characters || [])
      .filter((c) => c.realmId === monarch.realmId)
      .map((c) => c.name);
    const firstName = generateCultureAwareFirstName(
      realm?.culture || capBurg?.culture,
      isMale ? 'Male' : 'Female',
      realmFirstExclusions,
      `${newHouseName}_${county.id}_${world.currentYear}`
    );

    const usedSigs = buildUsedHeraldrySet(world);
    const newArms = generateUniqueHouseHeraldry(
      `ennobled_${realm?.id || 'r'}_${newHouseName}_${world.currentYear}`,
      usedSigs,
      { isLanded: true, gender: isMale ? 'male' : 'female' }
    );

    const newLordId = generateUniqueId('char_noble');
    const lordUseEarl = county.name.toLowerCase().startsWith('earldom');
    const monarchTier: TitleTier =
      monarch.titleTier || getRealmSovereignRank(realm, monarch.gender).titleTier;
    const lordStyle = getSubordinateVassalStyle(
      realm,
      monarchTier,
      isMale ? 'male' : 'female',
      fiefBase,
      'county_fief',
      lordUseEarl
    );
    const newLord: Character = {
      id: newLordId,
      name: `${firstName} of House ${newHouseName}`,
      houseName: newHouseName,
      houseMotto: generateHouseMotto(realm?.culture || capBurg?.culture, `${realm?.id || 'r'}_${newHouseName}_${world.currentYear}`),
      title: lordStyle.title,
      role: lordStyle.role,
      titleTier: lordStyle.titleTier,
      gender: isMale ? 'male' : 'female',
      age: 26 + Math.floor(worldRand(world, 'grant_county', county.id, 'age') * 14),
      birthYear: world.currentYear - 30,
      realmId: monarch.realmId,
      countyId: county.id,
      provinceId: county.id,
      liegeId: monarch.id,
      isAlive: true,
      isNobleHouse: true,
      hasPersonalBanner: true,
      coatOfArms: newArms,
      baseDiplomacy: 9 + Math.floor(worldRand(world, 'grant_county', county.id, 'dip') * 7),
      baseMartial: 9 + Math.floor(worldRand(world, 'grant_county', county.id, 'mar') * 7),
      baseStewardship: 9 + Math.floor(worldRand(world, 'grant_county', county.id, 'ste') * 7),
      baseIntrigue: 7 + Math.floor(worldRand(world, 'grant_county', county.id, 'int') * 7),
      baseLearning: 7 + Math.floor(worldRand(world, 'grant_county', county.id, 'lea') * 7),
      baseProwess: 8 + Math.floor(worldRand(world, 'grant_county', county.id, 'pro') * 8),
      personalityTraits: ['Content', 'Honest'],
      v17Traits: ['Content', 'Honest'],
      congenitalTraits: [],
      physicalHealthTraits: [],
      commanderTraits: [],
      lifestyleTraits: [],
      aiArchetype: 'Honorable Paragon',
      treasury: 95,
      menAtArms: 75,
      prestige: 140,
      piety: 80,
      stress: 0,
      stressLevel: 0,
      dread: 8,
      loyalty: 86,
      ambition: `Establish House ${newHouseName} as a steadfast pillar of the realm`,
      tragicFlaw: 'Eagerness to prove noble worth',
      darkSecret: 'None',
      darkSecretRevealed: false,
      sacredOath: `Serve the Crown of ${realm?.name || 'the Realm'} faithfully`,
      knownSecrets: [],
      hooksHeld: [],
      hooksOnMe: [],
      opinions: { [monarch.id]: 45 },
      vassalIds: [],
      claims: [],
      grudges: [],
      crimes: [],
    };

    ensureCharacterPassions(newLord);
    world.characters.push(newLord);
    county.rulerId = newLord.id;
    county.coatOfArms = cloneCoatOfArmsData(newArms);
    if (capBurg) {
      capBurg.ownerId = newLord.id;
      capBurg.rulerTitle = newLord.title;
    }
    for (const h of world.holdings || []) {
      if (h.provinceId === county.id && h.ownerId === monarch.id) {
        h.ownerId = newLord.id;
      }
    }
    monarch.vassalIds = monarch.vassalIds || [];
    monarch.vassalIds.push(newLord.id);
    monarch.prestige = (monarch.prestige || 100) + 30;

    if (!world.history) world.history = [];
    world.history.push({
      id: generateUniqueId('hist_ennoble'),
      year: world.currentYear,
      title: `New Noble House Raised: House ${newHouseName}`,
      category: 'Dynastic Drama',
      description: `${monarch.name} elevated ${newLord.name} to the peerage as ${newLord.title}, founding House ${newHouseName} with unique heraldry.`,
      primaryActorId: monarch.id,
      secondaryActorId: newLord.id,
      realmId: monarch.realmId,
    });

    recalculateAllGravitas(world);
    recalculateDynamicLoyalty(world, false);
    return {
      success: true,
      summary: `Ennobled ${newLord.name} as ${newLord.title}! House ${newHouseName} swore loyal fealty.`,
    };
  }
}

// ============================================
// 13. WORLD INITIALIZATION & MONTHLY STEP
// ============================================

export function ensureV17WorldInitialized(
  world: WorldState,
  options?: { forceRecalc?: boolean; inPlace?: boolean }
): WorldState {
  if (world.provinces && world.holdings && world.realmLaws) {
    ensureAncientKingdomsInitialized(world);
    ensureSacredRelicsAndOrders(world);
    ensureGovernanceInitialized(world);
    TradeNodeEngine.ensureTradeNodesInitialized(world);
    EstatesEngine.ensureEstatesInitialized(world);
    AggressiveExpansionEngine.ensureAE(world);
    const needsFirstRecalc =
      options?.forceRecalc ||
      !world.governanceHealth ||
      !world.tradeNodes ||
      !world.estatesByRealm ||
      !world.aggressiveExpansion;
    if (needsFirstRecalc) {
      cleanupDeceasedAndEnsureSuccessors(world);
      const initIdx = buildWorldIndex(world);
      recalculateAllGravitas(world, initIdx);
      recalculateCharacterRelationships(world, initIdx);
      const cy = world.currentYear || 1042;
      const charLookup = new Map((world.characters || []).map((x) => [x.id, x]));
      // Pass 1: ensure every character has a birthYear before parent-child age checks
      for (const c of world.characters || []) {
        const refYear = c.deathYear ?? cy;
        if (c.birthYear === undefined) {
          c.birthYear = refYear - c.age;
        }
      }
      // Pass 2: Parent-child sanity guard — enforce child.birthYear >= parent.birthYear + 15
      for (const c of world.characters || []) {
        const refYear = c.deathYear ?? cy;
        for (const parentId of [c.motherId, c.knownFatherId, c.realFatherId]) {
          if (!parentId) continue;
          const p = charLookup.get(parentId);
          if (p && p.birthYear !== undefined && c.birthYear !== undefined && c.birthYear < p.birthYear + 15) {
            p.birthYear = c.birthYear - (18 + (Math.abs((p.name || '').charCodeAt(0) || 1) % 8));
            if (p.isAlive !== false) {
              p.age = Math.max(15, cy - p.birthYear);
            } else if (p.deathYear !== undefined) {
              p.age = Math.max(15, p.deathYear - p.birthYear);
            }
          }
        }
        if (
          c.investitureYear === undefined &&
          c.age >= 16 &&
          c.role !== 'Child' &&
          c.role !== 'Cadet Prince' &&
          c.role !== 'Cadet Princess' &&
          c.role !== 'Noble Scion' &&
          c.role !== 'Disinherited Bastard'
        ) {
          c.investitureYear = Math.min(refYear, (c.birthYear ?? refYear - c.age) + Math.max(16, Math.floor(c.age * 0.55)));
        }
        if (c.spouseId && c.marriageYear === undefined) {
          c.marriageYear = Math.min(refYear, (c.birthYear ?? refYear - c.age) + Math.max(16, Math.floor(c.age * 0.67)));
        }
      }
      const hasAncestralClaims = (world.characters || []).some((c) => (c.claims || []).some((cl) => cl.isAncestral));
      if (!hasAncestralClaims && world.holdings && world.holdings.length > 0) {
        seedBeginningHouseAncestralClaims(world);
      }
      const hasDeJureClaims = (world.characters || []).some((c) => (c.claims || []).some((cl) => cl.isDeJure));
      if (!hasDeJureClaims && world.holdings && world.holdings.length > 0) {
        seedDeJureClaimsFromAncientKingdoms(world);
      }
    }
    return world;
  }
  const w = options?.inPlace ? world : cloneWorldState(world);
  if (!options?.inPlace) {
    w.mesh = world.mesh;
    w.sim = world.sim;
    w.rivers = world.rivers;
  }
  w.month = w.month || 1;
  w.currentYear = w.currentYear || 1042;
  if (!w.currentSeason) {
    const m0 = ((Math.max(1, w.month) - 1) % 12);
    w.currentSeason = m0 < 3 ? 'Spring' : m0 < 6 ? 'Summer' : m0 < 9 ? 'Autumn' : 'Winter';
  }
  w.hegemony = w.hegemony || 1.15;
  w.realmState = w.realmState || 'Balanced Feudalism';
  w.lockedDownProvinces = w.lockedDownProvinces || [];
  w.epidemics = w.epidemics || [];
  w.cadetHouses = w.cadetHouses || {};
  w.factions = w.factions || [];
  w.favors = w.favors || [];
  w.armies = w.armies || [];

  w.foreignNations = [];

  for (const r of w.realms || []) {
    if (!r.realmLaws) {
      const rCult = CultureEngine.getCompiledCulture(w, r.cultureId || r.culture);
      const rRel = ReligionEngine.getCompiledReligion(w, r.religionId || r.religion);
      r.realmLaws = generateGovernmentRealmLaws(r.government, rCult, rRel);
      r.successionLaw = r.realmLaws.succession;
    }
  }
  const activeLawRealm =
    (w.playerRealmId ? (w.realms || []).find((r) => r.id === w.playerRealmId) : undefined) || w.realms?.[0];
  w.realmLaws = w.realmLaws || (activeLawRealm?.realmLaws ? { ...activeLawRealm.realmLaws } : {
    succession: 'Partition',
    gender: 'Agnatic-Cognatic',
    authority: 'Limited',
    justice: 'Traditional',
  });

  const provinces: Province[] = [];
  const holdings: Holding[] = [];

  const cells = w.cells || [];
  const cellsByCountyId = new Map<string, (typeof cells)[number][]>();
  for (const cell of cells) {
    if (!cell.countyId) continue;
    let arr = cellsByCountyId.get(cell.countyId);
    if (!arr) {
      arr = [];
      cellsByCountyId.set(cell.countyId, arr);
    }
    arr.push(cell);
  }
  const initBurgById = new Map((w.burgs || []).map((b) => [b.id, b]));
  const initProvById = new Map<string, Province>();

  let provCounter = 1;
  for (const c of (w.counties || [])) {
    const baseCells = cellsByCountyId.get(c.id);
    let countyCells: typeof cells;
    if (c.cellIndices && c.cellIndices.length > 0) {
      if (!baseCells || baseCells.length === 0) {
        countyCells = [];
        for (const ci of c.cellIndices) {
          const cell = cells[ci];
          if (cell) countyCells.push(cell);
        }
      } else {
        const seenIdx = new Set<number>();
        countyCells = [];
        for (const cell of baseCells) {
          seenIdx.add(cell.index);
          countyCells.push(cell);
        }
        for (const ci of c.cellIndices) {
          if (!seenIdx.has(ci)) {
            const cell = cells[ci];
            if (cell) {
              seenIdx.add(ci);
              countyCells.push(cell);
            }
          }
        }
      }
    } else {
      countyCells = baseCells || [];
    }

    let elevSum = 0;
    let hasCoast = false;
    let hasForest = false;
    for (const cell of countyCells) {
      elevSum += cell.elevation;
      if (cell.isCoast) hasCoast = true;
      if (cell.reliefType === 'forest') hasForest = true;
    }
    const avgElev = elevSum / (countyCells.length || 1);

    let terrain: TerrainType = 'Plains';
    if (avgElev > 0.65) terrain = 'Mountains';
    else if (hasCoast) terrain = 'Coastal';
    else if (hasForest) terrain = 'Forest';

    const capitalBurg = initBurgById.get(c.capitalBurgId) || w.burgs[0];

    const prov: Province = {
      id: c.id || `prov_${provCounter++}`,
      name: c.name,
      realmId: c.realmId,
      terrain,
      neighbors: [],
      holdingIds: [],
      cellIndices: c.cellIndices || [],
      capitalX: capitalBurg ? capitalBurg.x : 500,
      capitalY: capitalBurg ? capitalBurg.y : 350,
      isQuarantined: false,
    };
    provinces.push(prov);
    initProvById.set(prov.id, prov);
  }

  for (const burg of (w.burgs || [])) {
    ensureBurgTaverns(burg, w);
    const estateType: EstateType =
      burg.type === 'Border Fortress' || burg.type === 'Capital Citadel'
        ? 'Castle'
        : burg.type === 'Ancient Sanctuary'
        ? 'Temple'
        : 'City';

    const h: Holding = {
      id: `holding_${burg.id}`,
      name: `${burg.name} ${estateType}`,
      estateType,
      provinceId: burg.countyId,
      baseTax: estateType === 'City' ? 35 : estateType === 'Temple' ? 18 : 12,
      baseLevy: burg.garrisonCount || Math.max(40, Math.round((burg.population || 2500) * 0.015)),
      dev: burg.developmentLevel || 30,
      adminOverhead: 10,
      ownerId: burg.ownerId || w.monarchId || w.characters[0]?.id || 'char_1',
    };
    holdings.push(h);

    const prov = initProvById.get(burg.countyId);
    if (prov) {
      prov.holdingIds.push(h.id);
    }
  }

  w.provinces = provinces;
  w.holdings = holdings;
  rebuildProvinceLandNeighbors(w);
  computeExclaveProvinceIds(w);

  const realm1 =
    (w.playerRealmId ? w.realms.find((r) => r.id === w.playerRealmId) : undefined) ||
    w.realms[0];
  const capBurg = realm1?.capitalBurgId ? initBurgById.get(realm1.capitalBurgId) : undefined;
  const capProv =
    (capBurg?.countyId ? initProvById.get(capBurg.countyId) : undefined) ||
    provinces.find((p) => p.capitalX === capBurg?.x) ||
    provinces[0];
  w.capitalProvinceId = capProv?.id || provinces[0]?.id;
  w.monarchId = realm1?.rulerId || w.characters[0]?.id;

  const initIdx = buildWorldIndex(w);
  const firstOwnedBurgByChar = new Map<string, (typeof w.burgs)[number]>();
  for (const b of w.burgs || []) {
    if (b.ownerId && !firstOwnedBurgByChar.has(b.ownerId)) {
      firstOwnedBurgByChar.set(b.ownerId, b);
    }
  }
  const standingSharedIdx = {
    burgsByOwner: initIdx.burgsByOwner,
    childrenByLiege: initIdx.vassalsByLiege,
  };

  for (let idx = 0; idx < w.characters.length; idx++) {
    const char = w.characters[idx];
    const ownedBurg = firstOwnedBurgByChar.get(char.id);
    const prov = (ownedBurg?.countyId ? initProvById.get(ownedBurg.countyId) : undefined) || provinces[idx % provinces.length];
    const refYear = char.deathYear ?? w.currentYear;
    if (char.birthYear === undefined) {
      char.birthYear = refYear - char.age;
    }
    if (
      char.investitureYear === undefined &&
      char.age >= 16 &&
      char.role !== 'Child' &&
      char.role !== 'Cadet Prince' &&
      char.role !== 'Cadet Princess' &&
      char.role !== 'Noble Scion' &&
      char.role !== 'Disinherited Bastard'
    ) {
      char.investitureYear = Math.min(refYear, char.birthYear + Math.max(16, Math.floor(char.age * 0.55)));
    }
    if (char.spouseId && char.marriageYear === undefined) {
      char.marriageYear = Math.min(refYear, char.birthYear + Math.max(16, Math.floor(char.age * 0.67)));
    }
    char.provinceId = prov?.id;
    char.isTraveling = false;
    char.travelMonthsLeft = 0;
    char.travelPurpose = '';
    if (char.menAtArms === undefined || char.organicGravitas === undefined) {
      const standing = calculateCharacterFeudalStanding(char, w, standingSharedIdx);
      if (char.menAtArms === undefined) {
        char.menAtArms = standing.menAtArms;
      }
      if (!char.organicGravitas) {
        char.organicGravitas = {
          militaryAutonomy: standing.demesneLevies + standing.vassalLevies,
          economicExtraction: 40 + (idx % 4) * 15,
          populistLoyalty: 120 + (idx % 3) * 50,
          lineagePrestige: char.prestige || 100,
          sovereignDebtHeld: idx === 2 ? 100 : 0,
        };
      }
    }
    if (char.isAlive === false) {
      char.treasury = 0;
    } else if (char.treasury === undefined) {
      char.treasury =
        char.titleTier === 'King' || char.titleTier === 'Emperor'
          ? 240
          : char.titleTier === 'Duke'
          ? 160
          : char.titleTier === 'Count'
          ? 90
          : 40;
    }

    syncCharacterTraits(char);
    const syncedTraits = char.v17Traits || [];

    // Realistic varied loyalty so ambitious or alienated nobles can form factions organically
    if (char.loyalty === undefined) {
      const liegeOp = char.liegeId ? (char.opinions?.[char.liegeId] ?? 0) : 0;
      let baseLoyalty = 58 + Math.round(liegeOp * 0.4) + ((idx % 5) - 2) * 6;
      if (syncedTraits.includes('Ambitious') || syncedTraits.includes('Deceitful')) baseLoyalty -= 12;
      if (syncedTraits.includes('Content') || syncedTraits.includes('Trusting')) baseLoyalty += 16;
      char.loyalty = Math.max(18, Math.min(95, baseLoyalty));
    }
    char.ambitionScore = char.ambitionScore ?? 35 + (idx % 6) * 12;
    char.paranoia = char.paranoia ?? 15 + (idx % 3) * 15;
    char.contentment = char.contentment ?? 60;
    char.psychState = char.psychState || 'Normal';
    char.vassalIds = char.vassalIds || [];
    char.crimes = char.crimes || [];
    char.grudges = char.grudges || [];

    const orbitRing: AccessLevel =
      (char.age ?? 16) < 16 && char.id !== w.monarchId
        ? 'NONE'
        : char.id === w.monarchId
        ? 'INNER_RING'
        : idx < 4
        ? 'INNER_RING'
        : idx < 8
        ? 'MIDDLE_RING'
        : 'OUTER_RING';
    char.courtPosition = char.courtPosition || {
      orbit: orbitRing,
      capitalSecrets: 10 + (idx % 5) * 5,
      capitalBottlenecks: 15,
      capitalFavors: 10,
      decayPressure: 0,
    };

    if (!char.claims) char.claims = [];
    // Seed initial hereditary claims on geographically nearby neighbors (never piling everyone onto holdings[0])
    const isMonarchOrDuke = char.titleTier === 'King' || char.titleTier === 'Emperor' || char.titleTier === 'Duke';
    if (char.claims.length === 0 && (idx === 1 || (isMonarchOrDuke && char.id !== w.monarchId && idx % 3 === 1))) {
      const logicalTargets = getLogicalClaimTargets(char, w, initIdx);
      const targetH =
        logicalTargets.length > 0
          ? logicalTargets[idx % Math.min(3, logicalTargets.length)]
          : undefined;
      if (targetH) {
        char.claims.push({
          holdingId: targetH.id,
          claimantId: char.id,
          isPressed: true,
          isStrong: true,
        });
      }
    }
  }

  // Populate vassalIds from liegeId relationships
  for (const char of w.characters) {
    if (char.liegeId) {
      const liege = initIdx.charById.get(char.liegeId);
      if (liege) {
        if (!liege.vassalIds) liege.vassalIds = [];
        if (!liege.vassalIds.includes(char.id)) liege.vassalIds.push(char.id);
      }
    }
  }

  if (w.characters.length >= 2) {
    w.favors.push({
      id: generateUniqueId('favor_init'),
      debtorId: w.monarchId || w.characters[0].id,
      creditorId: w.characters[1].id,
      value: 100,
      origin: 'Ancient Dynastic Blood Debt',
      isDynastyLevel: true,
      ageInYears: 12,
    });
  }

  ensureAncientKingdomsInitialized(w);
  ensureSacredRelicsAndOrders(w);
  ensureMercenaryCompaniesInitialized(w);
  ensureEconomy(w);
  ensureGovernanceInitialized(w);
  TradeNodeEngine.ensureTradeNodesInitialized(w);
  EstatesEngine.ensureEstatesInitialized(w);
  AggressiveExpansionEngine.ensureAE(w);
  RealmDiplomacyEngine.seedInitialRealmDiplomacy(w);
  seedBeginningHouseAncestralClaims(w);
  seedDeJureClaimsFromAncientKingdoms(w);
  cleanupDeceasedAndEnsureSuccessors(w);
  ensureLifestyleAndTechInitialized(w);
  const postInitIdx = buildWorldIndex(w);
  recalculateCharacterRelationships(w, postInitIdx);
  recalculateAllGravitas(w, postInitIdx);
  return w;
}

export function advanceV17GrandStrategyStep(
  world: WorldState,
  options?: {
    skipCaravanProgress?: boolean;
    monthsDelta?: number;
    skipInit?: boolean;
    skipPostCleanup?: boolean;
    skipAIAutonomy?: boolean;
    skipAutonomousJustice?: boolean;
    skipEconomySettlement?: boolean;
  }
): WorldState {
  const w = options?.skipInit ? world : ensureV17WorldInitialized(world);
  if (!w.techState) ensureLifestyleAndTechInitialized(w);
  const monthsDelta = Math.max(1, options?.monthsDelta || 1);
  w.month = (w.month || 0) + monthsDelta;

  for (const rt of w.tradeNetwork?.routes || []) {
    if ((rt.blockedMonthsRemaining || 0) > 0) {
      rt.blockedMonthsRemaining = Math.max(0, (rt.blockedMonthsRemaining || 0) - monthsDelta);
    }
  }

  const idx = buildWorldIndex(w);

  // 1. Geography & Spatial Travel
  GeographyAndTravelEngine.step(w, monthsDelta);

  // 2. Ecological Carrying Capacity & Food Deficit Check
  CarryingCapacityEngine.updateAllBurgs(w);

  // 3. Dynamic Flow Economy & Caravans (settle/remove arrivals first, then spawn if conditions met)
  FlowEconomyEngine.stepFlowCaravans(w, !!options?.skipCaravanProgress, idx.charById);
  FlowEconomyEngine.spawnFlowCaravans(w, 6, false);

  // 4. Plague, Climate Epochs & Continental Cataclysms
  PlagueEngine.step(w, monthsDelta);
  stepClimateEpochAndCataclysms(w, monthsDelta);

  // 5. Marching Armies, Pitched Clashes, Sieges, Mercenary Contracts & Active War Resolution
  ClaimAndWarEngine.stepArmies(w, monthsDelta);
  SiegeAndPeaceEngine.step(w, monthsDelta);
  stepMercenaryCompaniesMonthly(w, monthsDelta);
  ClaimAndWarEngine.advanceWarsMonthly(w, monthsDelta);
  // Peacetime War Exhaustion recovery for realms not engaged in active wars
  const activeWarRealms = new Set<string>();
  for (const war of w.activeWars || []) {
    activeWarRealms.add(war.attackerRealmId);
    activeWarRealms.add(war.defenderRealmId);
    for (const aid of war.alliedRealmIds || []) activeWarRealms.add(aid);
  }
  for (const r of w.realms || []) {
    if ((r.warExhaustion || 0) > 0 && !activeWarRealms.has(r.id)) {
      const sov = r.rulerId ? idx.charById.get(r.rulerId) : undefined;
      const dip = sov ? getCharacterV17Stat(sov, 'DIPLOMACY') : 8;
      const stw = sov ? getCharacterV17Stat(sov, 'STEWARDSHIP') : 8;
      const monthlyRecovery = 0.45 + Math.max(0, (dip + stw - 16) * 0.02);
      adjustRealmWarExhaustion(r.id, -monthlyRecovery * monthsDelta, w);
    }
  }
  RealmDiplomacyEngine.stepAI(w);
  stepPopularRevoltsMonthly(w, monthsDelta);
  stepSecededRealmAmbition(w, idx);
  stepPendingRipplesMonthly(w);
  syncLedgerFromHistory(w);

  // 6. Lust, Dynasty, Tavern Fellowship, Psycho-Environment, D1 Regulation, AI Marriages & Solvent Peacetime Reinforcement
  for (const c of idx.livingChars) {
    LustAndDynastyEngine.process(c, w, monthsDelta, idx);
    stepCharacterTavernSocialMonthly(c, w, idx);
    const actorBurg =
      idx.burgsByOwner.get(c.id)?.[0] ||
      (c.homeBurgId ? idx.burgById.get(c.homeBurgId) : undefined);
    const envDelta = stepActorPsychoEnvironment(c, actorBurg, w);
    if (getDepthFlag(w, 'disposition_engine') === 'LIVE' && (c.stress || 0) >= 65) {
      const reg = selectRegulationStrategy(c, Math.max(4, Math.abs(envDelta) + (c.stress || 0) * 0.04), w);
      c.stress = Math.max(0, Math.min(300, Math.round(((c.stress || 0) + reg.stressDelta) * 10) / 10));
    }
  }

  // Proactive Noble Marriage Drive:
  // 1) ALL single Landed Nobles (Monarchs, Dukes, Counts, Barons, fief-holders) actively try to wed unless hindered by a trait.
  // 2) Unlanded noble scions & offspring pursue dynastic matches with remaining peers.
  const hasLivingSpouseChar = (ch: Character) => {
    if (!ch.spouseId) return false;
    const sp = idx.charById.get(ch.spouseId);
    return Boolean(sp && sp.isAlive !== false);
  };
  const hasLivingHeirChar = (ch: Character) => {
    if (!ch.heirId) return false;
    const hr = idx.charById.get(ch.heirId);
    return Boolean(hr && hr.isAlive !== false);
  };

  const tierScore: Record<string, number> = {
    Emperor: 65,
    King: 55,
    Duke: 38,
    Count: 25,
    Baron: 14,
    Mayor: 10,
  };
  const wedThisStep = new Set<string>();

  const singleMales: Character[] = [];
  const singleFemales: Character[] = [];
  const landedSingleSuitors: Character[] = [];
  const landedSet = new Set<string>();
  const hindCache = new Map<string, ReturnType<typeof evaluateMarriageHindrance>>();

  for (const c of idx.livingChars) {
    if (hasLivingSpouseChar(c)) continue;
    if (c.isMonk || c.isImprisoned || c.isBanished) continue;
    if (c.age < 18 || c.titleTier === 'Commoner') continue;
    const landed = isLandedNobleCharacter(c, w, idx);
    if (landed ? c.age > 68 : c.age > 48) continue;
    const hRes = evaluateMarriageHindrance(c);
    if (hRes.hindered) continue;
    hindCache.set(c.id, hRes);
    if (c.gender === 'male') singleMales.push(c);
    else if (c.gender === 'female') singleFemales.push(c);
    if (landed) {
      landedSet.add(c.id);
      landedSingleSuitors.push(c);
    }
  }

  // Pre-sort pools by rank/prestige so highest-tier eligible matches are always evaluated first
  const byRankThenPrestige = (a: Character, b: Character) =>
    (tierScore[b.titleTier || 'Baron'] || 10) - (tierScore[a.titleTier || 'Baron'] || 10) ||
    (b.prestige || 0) - (a.prestige || 0);
  singleMales.sort(byRankThenPrestige);
  singleFemales.sort(byRankThenPrestige);

  // Pass 1: Dedicated Landed Noble Marriage Drive (every unhindered single landed noble attempts to wed)
  landedSingleSuitors.sort((a, b) => {
    const aNoHeir = hasLivingHeirChar(a) ? 0 : 30;
    const bNoHeir = hasLivingHeirChar(b) ? 0 : 30;
    return (
      (tierScore[b.titleTier || 'Baron'] || 10) + bNoHeir -
      ((tierScore[a.titleTier || 'Baron'] || 10) + aNoHeir)
    );
  });

  // Precompute shared feud map, royal lineage lookup, and marriage prospect metrics once per tick
  const feudEnemyHousesByLowerHouse = new Map<string, Set<string>>();
  for (const feud of w.houseFeuds || []) {
    if (feud.active === false) continue;
    const hA = sanitizeHouseName(feud.houseA).toLowerCase();
    const hB = sanitizeHouseName(feud.houseB).toLowerCase();
    if (!hA || !hB || hA === hB) continue;
    let sA = feudEnemyHousesByLowerHouse.get(hA);
    if (!sA) { sA = new Set(); feudEnemyHousesByLowerHouse.set(hA, sA); }
    sA.add(hB);
    let sB = feudEnemyHousesByLowerHouse.get(hB);
    if (!sB) { sB = new Set(); feudEnemyHousesByLowerHouse.set(hB, sB); }
    sB.add(hA);
  }
  const marriageRoyalLookup = buildRoyalLineageLookup(w);
  const isRoyalCache = new Map<string, boolean>();
  const getIsRoyalCached = (ch: Character): boolean => {
    let val = isRoyalCache.get(ch.id);
    if (val === undefined) {
      val =
        ch.titleTier === 'King' ||
        ch.titleTier === 'Emperor' ||
        isCharacterRoyalLineage(ch, w, marriageRoyalLookup);
      isRoyalCache.set(ch.id, val);
    }
    return val;
  };
  const aliveChildCache = new Map<string, boolean>();
  const getHasAliveChildCached = (ch: Character): boolean => {
    let val = aliveChildCache.get(ch.id);
    if (val === undefined) {
      val = Boolean(ch.heirId) || Boolean(ch.children?.some((cid) => {
        const kid = idx.charById.get(cid);
        return Boolean(kid && kid.isAlive !== false);
      }));
      aliveChildCache.set(ch.id, val);
    }
    return val;
  };
  const milPowerByRealm = new Map<string, number>();
  const getRealmMilPower = (realmId: string): number => {
    let mp = milPowerByRealm.get(realmId);
    if (mp === undefined) {
      const rObj = idx.realmById.get(realmId);
      let levyPool = 0;
      for (const b of idx.burgsByRealm.get(realmId) || []) levyPool += b.levyPool || 0;
      let totalMaa = 0;
      for (const ch of idx.livingByRealm.get(realmId) || []) totalMaa += ch.menAtArms || 0;
      mp = totalMaa + Math.round(levyPool * 0.45) + (rObj?.alliedRealmIds?.length || 0) * 350;
      milPowerByRealm.set(realmId, mp);
    }
    return mp;
  };
  const marriageHouseCache = new Map<string, ReturnType<typeof computeHouseProfile>>();
  const suitorInfluenceCache = new Map<string, ReturnType<typeof computeCharacterInfluence>>();
  const enemyRealmsByRealm = new Map<string, Set<string>>();
  for (const r of w.realms || []) {
    if (r.enemyRealmIds && r.enemyRealmIds.length > 0) {
      enemyRealmsByRealm.set(r.id, new Set(r.enemyRealmIds));
    }
  }

  const tryArrangeFromPool = (suitor: Character, isLandedSuitor: boolean): boolean => {
    if (wedThisStep.has(suitor.id) || hasLivingSpouseChar(suitor)) return false;
    const hindrance = hindCache.get(suitor.id) || evaluateMarriageHindrance(suitor);
    if (hindrance.hindered) return false;

    const suitorTraits = collectAllCharacterTraits(suitor);
    const suitorDynastyWeight = computeAIStrategyWeight(suitorTraits, 'ROMANCE_AND_DYNASTY');
    const needsHeir = isLandedSuitor && !hasLivingHeirChar(suitor);
    const eagerness = isLandedSuitor
      ? (needsHeir
          ? Math.max(0.75, Math.min(1.0, 0.98 * hindrance.eagernessMultiplier))
          : Math.max(0.65, Math.min(1.0, 0.94 * hindrance.eagernessMultiplier)))
      : Math.min(0.85, 0.48 * suitorDynastyWeight * hindrance.eagernessMultiplier);
    if (worldRand(w, 'marriage_match', suitor.id, 'eagerness') > eagerness) return false;

    const isAmbitiousSuitor = suitorTraits.includes('Ambitious') || suitorTraits.includes('Greedy');
    const legalityCache = new Map<string, ReturnType<typeof checkMarriageLegality>>();
    const prospectCache = new Map<string, ReturnType<typeof evaluateMarriageProspect>>();
    const oppositePool = suitor.gender === 'male' ? singleFemales : singleMales;
    const suitorIsRoyal = getIsRoyalCached(suitor);
    const suitorAliveChild = getHasAliveChildCached(suitor);
    const suitorMilPower = getRealmMilPower(suitor.realmId);
    const suitorEnemySet = enemyRealmsByRealm.get(suitor.realmId);
    let suitorInf = suitorInfluenceCache.get(suitor.id);
    if (!suitorInf) {
      suitorInf = computeCharacterInfluence(suitor, w, idx);
      suitorInfluenceCache.set(suitor.id, suitorInf);
    }

    const candidates: Character[] = [];
    for (const b of oppositePool) {
      if (b.id === suitor.id || wedThisStep.has(b.id) || hasLivingSpouseChar(b)) continue;
      const gap = Math.abs((suitor.age || 22) - (b.age || 22));
      const minA = Math.min(suitor.age || 22, b.age || 22);
      const maxA = Math.max(suitor.age || 22, b.age || 22);
      if (gap > 18 || (minA <= 25 && maxA >= 42)) continue;
      if (b.realmId !== suitor.realmId) {
        if (suitorEnemySet?.has(b.realmId) || enemyRealmsByRealm.get(b.realmId)?.has(suitor.realmId)) {
          continue;
        }
      }
      const leg = checkMarriageLegality(suitor, b, w, idx.charById, idx.realmById, {
        royalLookup: marriageRoyalLookup,
        isRoyalA: suitorIsRoyal,
        isRoyalB: getIsRoyalCached(b),
        hindA: hindrance,
        hindB: hindCache.get(b.id),
        feudEnemyHouses: feudEnemyHousesByLowerHouse,
      });
      if (!leg.allowed) continue;
      const prospectEval = evaluateMarriageProspect(suitor, b, w, {
        idx,
        houseCache: marriageHouseCache,
        legality: leg,
        suitorInfluence: suitorInf,
        suitorLanded: isLandedSuitor,
        candidateLanded: landedSet.has(b.id),
        suitorMilPower,
        suitorHind: hindrance,
        suitorAliveChild,
        candidateAliveChild: getHasAliveChildCached(b),
      });
      if (!prospectEval.accepted) continue;
      legalityCache.set(b.id, leg);
      prospectCache.set(b.id, prospectEval);
      candidates.push(b);
      if (candidates.length >= 28) break;
    }

    if (candidates.length > 0) {
      candidates.sort((a, b) => {
        const legA = legalityCache.get(a.id)!;
        const legB = legalityCache.get(b.id)!;
        const fertBonusA = needsHeir && a.gender === 'female' ? (a.age <= 36 ? 26 : a.age <= 42 ? 12 : -25) : 0;
        const fertBonusB = needsHeir && b.gender === 'female' ? (b.age <= 36 ? 26 : b.age <= 42 ? 12 : -25) : 0;
        const ageDiffPenA = Math.abs((suitor.age || 22) - (a.age || 22)) * 0.8;
        const ageDiffPenB = Math.abs((suitor.age || 22) - (b.age || 22)) * 0.8;
        const rankScoreA =
          (tierScore[a.titleTier || 'Baron'] || 10) * (isAmbitiousSuitor ? 1.8 : 1.0) +
          (a.prestige || 0) * 0.015 +
          (legA.isRoyalMatch ? 22 : 0) +
          (legA.isForeign ? 14 : 8) -
          (legA.isCloseKin ? 16 : 0) -
          ageDiffPenA +
          fertBonusA;
        const rankScoreB =
          (tierScore[b.titleTier || 'Baron'] || 10) * (isAmbitiousSuitor ? 1.8 : 1.0) +
          (b.prestige || 0) * 0.015 +
          (legB.isRoyalMatch ? 22 : 0) +
          (legB.isForeign ? 14 : 8) -
          (legB.isCloseKin ? 16 : 0) -
          ageDiffPenB +
          fertBonusB;
        return rankScoreB - rankScoreA;
      });
      const topLimit = Math.min(5, candidates.length);
      for (let idxCand = 0; idxCand < topLimit; idxCand++) {
        const partner = candidates[idxCand];
        const preferMatri =
          (suitor.gender === 'female' &&
            (isLandedSuitor || suitor.role === 'Monarch' || suitor.role === 'Crown Heir' || suitor.role === 'Heir') &&
            partner.role !== 'Monarch' &&
            !['Emperor', 'King'].includes(partner.titleTier || '')) ||
          (partner.gender === 'female' &&
            (partner.role === 'Monarch' || partner.role === 'Crown Heir' || partner.role === 'Heir') &&
            suitor.role !== 'Monarch' &&
            !['Emperor', 'King'].includes(suitor.titleTier || ''));
        const res = PlayerActionEngine.arrangeMarriage(suitor, partner, w, {
          ...(preferMatri ? { marriageType: 'Matrilineal' } : {}),
          idx,
          houseCache: marriageHouseCache,
          precomputedLegality: legalityCache.get(partner.id),
          precomputedProspect: prospectCache.get(partner.id),
          royalLookup: marriageRoyalLookup,
          feudEnemyHouses: feudEnemyHousesByLowerHouse,
        });
        if (res.success) {
          wedThisStep.add(suitor.id);
          wedThisStep.add(partner.id);
          if (suitor.houseName) marriageHouseCache.delete(sanitizeHouseName(suitor.houseName));
          if (partner.houseName) marriageHouseCache.delete(sanitizeHouseName(partner.houseName));
          return true;
        }
      }
    }
    return false;
  };

  let fallbackUsedHouses: Set<string> | null = null;
  let fallbackReg: WorldNameRegistry | null = null;
  let fallbackUsedHeraldry: Set<string> | null = null;

  for (const landedLord of landedSingleSuitors) {
    if (tryArrangeFromPool(landedLord, true)) continue;
    if (wedThisStep.has(landedLord.id) || hasLivingSpouseChar(landedLord)) continue;

    // Fallback Court Matchmaking: if an unhindered landed noble still has no willing peer in the pool,
    // introduce an eligible minor gentleborn match from a loyal vassal house in their realm
    const hind = hindCache.get(landedLord.id) || evaluateMarriageHindrance(landedLord);
    if (!hind.hindered && hind.eagernessMultiplier >= 0.55) {
      const suitorRealm = idx.realmById.get(landedLord.realmId) || w.realms?.[0];
      if (!suitorRealm) continue;
      const partnerMale = landedLord.gender === 'female';
      const needsHeir = !hasLivingHeirChar(landedLord);
      const minAllowedAge = Math.max(18, landedLord.age - 15);
      const maxAllowedAge = Math.min(48, landedLord.age + 15);
      const rawPartnerAge =
        !partnerMale && needsHeir
          ? 19 + Math.floor(worldRand(w, 'marriage_fallback', landedLord.id, 'age_heir') * 11)
          : landedLord.age + Math.floor(worldRand(w, 'marriage_fallback', landedLord.id, 'age_peer') * 9) - 4;
      const partnerAge = Math.max(minAllowedAge, Math.min(maxAllowedAge, rawPartnerAge));
      if (!fallbackReg) {
        const matchPrng = new PRNG(`${w.settings?.seed || 'match'}_${w.currentYear}_${w.characters.length}`);
        fallbackReg = new WorldNameRegistry(matchPrng);
        fallbackReg.seedExistingNames(w);
      }
      if (!fallbackUsedHouses) {
        fallbackUsedHouses = new Set<string>();
        for (const ch of w.characters || []) {
          const cleanH = sanitizeHouseName(ch.houseName).toLowerCase();
          if (cleanH) fallbackUsedHouses.add(cleanH);
        }
      }
      if (landedLord.houseName) fallbackUsedHouses.add(landedLord.houseName.toLowerCase());
      const existingPeerHouse = (idx.livingByRealm.get(suitorRealm.id) || []).find(
        (c) =>
          c.isAlive &&
          c.isNobleHouse !== false &&
          c.houseName &&
          c.houseName.trim().length > 0 &&
          c.houseName !== landedLord.houseName &&
          !c.houseName.startsWith('Guildhouse') &&
          !c.houseName.startsWith('Syndicate')
      );
      const peerHouseName = existingPeerHouse?.houseName
        ? sanitizeHouseName(existingPeerHouse.houseName).toLowerCase()
        : '';
      let peerHouseOverCap = false;
      if (peerHouseName && peerHouseName !== 'commoners') {
        const peerIsRoyal = Boolean(w.realms?.some((r) => r.rulerId && w.characters?.some((c) => c.id === r.rulerId && sanitizeHouseName(c.houseName).toLowerCase() === peerHouseName)));
        const peerCap = peerIsRoyal ? 55 : 38;
        let peerLiving = 0;
        for (const ch of w.characters || []) {
          if (ch.isAlive !== false && sanitizeHouseName(ch.houseName).toLowerCase() === peerHouseName) {
            peerLiving++;
            if (peerLiving >= peerCap) {
              peerHouseOverCap = true;
              break;
            }
          }
        }
      }
      const pHouse =
        existingPeerHouse?.houseName && !peerHouseOverCap
          ? existingPeerHouse.houseName
          : fallbackReg.nextHouseName(suitorRealm.culture, fallbackUsedHouses);
      fallbackUsedHouses.add(sanitizeHouseName(pHouse).toLowerCase());
      const pFirst = fallbackReg.nextFirstName(suitorRealm.culture, partnerMale ? 'Male' : 'Female', pHouse, suitorRealm.id);
      const pTier: TitleTier = landedLord.titleTier === 'King' || landedLord.titleTier === 'Emperor' ? 'Count' : 'Baron';
      const pTraits = partnerMale ? ['Diligent', 'Brave', 'Trusting'] : ['Kind', 'Diligent', 'Gregarious'];
      let debutanteArms;
      if (existingPeerHouse?.coatOfArms) {
        debutanteArms = cloneCoatOfArmsData(existingPeerHouse.coatOfArms);
      } else {
        if (!fallbackUsedHeraldry) fallbackUsedHeraldry = buildUsedHeraldrySet(w);
        debutanteArms = generateUniqueHouseHeraldry(
          `${suitorRealm.id}_House_${pHouse}_${w.currentYear}`,
          fallbackUsedHeraldry,
          { gender: partnerMale ? 'male' : 'female', isLanded: true }
        );
      }
      const debutante: Character = {
        id: generateUniqueId('char_match'),
        name: `${pFirst} of House ${pHouse}`,
        houseName: pHouse,
        houseMotto: existingPeerHouse?.houseMotto || generateHouseMotto(suitorRealm.culture, `${suitorRealm.id}_${pHouse}_${w.currentYear}`),
        title: partnerMale ? `Lord of House ${pHouse}` : `Lady of House ${pHouse}`,
        role: 'Noble Scion',
        titleTier: pTier,
        gender: partnerMale ? 'male' : 'female',
        age: partnerAge,
        birthYear: (w.currentYear || 1042) - partnerAge,
        investitureYear: w.currentYear || 1042,
        isAlive: true,
        realmId: suitorRealm.id,
        countyId: landedLord.countyId,
        provinceId: landedLord.provinceId,
        liegeId: landedLord.id,
        knownFatherId: (() => {
          const debutanteBirthYear = (w.currentYear || 1042) - partnerAge;
          const candFatherId = existingPeerHouse?.knownFatherId || existingPeerHouse?.id;
          if (!candFatherId) return undefined;
          const candFather = idx.charById.get(candFatherId) || existingPeerHouse;
          const candBirthYear = candFather?.birthYear ?? (candFather ? (w.currentYear || 1042) - candFather.age : undefined);
          return candBirthYear !== undefined && candBirthYear <= debutanteBirthYear - 15 ? candFatherId : undefined;
        })(),
        baseDiplomacy: 10 + Math.floor(worldRand(w, 'marriage_fallback', landedLord.id, 'dip') * 4),
        baseMartial: 9 + Math.floor(worldRand(w, 'marriage_fallback', landedLord.id, 'mar') * 4),
        baseStewardship: 10 + Math.floor(worldRand(w, 'marriage_fallback', landedLord.id, 'ste') * 4),
        baseIntrigue: 8 + Math.floor(worldRand(w, 'marriage_fallback', landedLord.id, 'int') * 4),
        baseLearning: 10 + Math.floor(worldRand(w, 'marriage_fallback', landedLord.id, 'lea') * 4),
        baseProwess: 8 + Math.floor(worldRand(w, 'marriage_fallback', landedLord.id, 'pro') * 4),
        personalityTraits: pTraits,
        v17Traits: pTraits,
        congenitalTraits: [],
        physicalHealthTraits: [],
        commanderTraits: [],
        lifestyleTraits: [],
        aiArchetype: 'Honorable Paragon',
        stress: 5,
        stressLevel: 0,
        dread: 5,
        prestige: 95,
        piety: 60,
        treasury: 35,
        menAtArms: 0,
        ambition: 'Secure a noble alliance and uphold the house',
        tragicFlaw: 'Untested at high court',
        darkSecret: 'None',
        darkSecretRevealed: false,
        sacredOath: 'Serve my spouse and house faithfully',
        knownSecrets: [],
        hooksHeld: [],
        hooksOnMe: [],
        opinions: { [landedLord.id]: 30 },
        isNobleHouse: true,
        hasPersonalBanner: false,
        coatOfArms: debutanteArms,
      };
      w.characters.push(debutante);
      idx.charById.set(debutante.id, debutante);
      const res = PlayerActionEngine.arrangeMarriage(landedLord, debutante, w, {
        ...(landedLord.gender === 'female' ? { marriageType: 'Matrilineal' } : {}),
        idx,
        houseCache: marriageHouseCache,
        royalLookup: marriageRoyalLookup,
        feudEnemyHouses: feudEnemyHousesByLowerHouse,
      });
      if (res.success) {
        wedThisStep.add(landedLord.id);
        wedThisStep.add(debutante.id);
      }
    }
  }

  // Pass 2: Remaining Unlanded Noble Offspring & Courtiers (with Module 1.2 Blood Scion Throttling)
  const livingBloodScionsByHouse = new Map<string, number>();
  for (const ch of idx.livingChars) {
    if (ch.isNobleHouse === false) continue;
    const hKey = sanitizeHouseName(ch.houseName).toLowerCase();
    if (!hKey || hKey === 'commoners') continue;
    livingBloodScionsByHouse.set(hKey, (livingBloodScionsByHouse.get(hKey) || 0) + 1);
  }
  const hasCourtOffice = (c: Character): boolean =>
    c.role === 'Marshal' || c.role === 'Spymaster' || c.role === 'Steward' || c.role === 'Chancellor' || Boolean(c.isCadetFounder);

  const unlandedSuitors = [...singleMales, ...singleFemales]
    .filter((c) => {
      if (wedThisStep.has(c.id) || landedSet.has(c.id) || c.age > 48) return false;
      const hKey = sanitizeHouseName(c.houseName).toLowerCase();
      const houseScions = hKey ? (livingBloodScionsByHouse.get(hKey) || 0) : 0;
      const isCloseToRuler = Boolean(c.knownFatherId && landedSet.has(c.knownFatherId)) || Boolean(c.motherId && landedSet.has(c.motherId));
      const capThreshold = isCloseToRuler ? 38 : 28;
      if (houseScions >= capThreshold && !hasCourtOffice(c)) return false;
      return true;
    })
    .sort((a, b) => {
      const aOffspringBoost = (a.knownFatherId || a.motherId) && a.age <= 32 ? 25 : 0;
      const bOffspringBoost = (b.knownFatherId || b.motherId) && b.age <= 32 ? 25 : 0;
      const aScore = (tierScore[a.titleTier || 'Baron'] || 10) + aOffspringBoost + worldRand(w, 'marriage_sort', a.id, 'score') * 18;
      const bScore = (tierScore[b.titleTier || 'Baron'] || 10) + bOffspringBoost + worldRand(w, 'marriage_sort', b.id, 'score') * 18;
      return bScore - aScore;
    });

  const maxUnlandedAttempts = Math.min(6, Math.floor(unlandedSuitors.length / 2));
  let unlandedForged = 0;
  for (const suitor of unlandedSuitors) {
    if (unlandedForged >= maxUnlandedAttempts) break;
    if (tryArrangeFromPool(suitor, false)) {
      unlandedForged++;
    }
  }

  // Solvent peacetime Men-at-Arms reinforcement toward feudal standing ceiling
  const sharedStandingIdx = { burgsByOwner: idx.burgsByOwner, childrenByLiege: idx.vassalsByLiege };
  const atWarLeaderIds = new Set<string>();
  for (const war of w.activeWars || []) {
    atWarLeaderIds.add(war.attackerLeaderId);
    atWarLeaderIds.add(war.defenderLeaderId);
  }
  for (const c of idx.livingChars) {
    const cRealm = idx.realmByRulerId.get(c.id);
    const availGold = cRealm?.treasury !== undefined ? cRealm.treasury : (c.treasury || 0);
    const realmNet = cRealm?.budget?.lastReport?.netBalance ?? 0;
    if (!c.isImprisoned && availGold >= 80 && realmNet >= -15 && !atWarLeaderIds.has(c.id)) {
      const standingCap = calculateCharacterFeudalStanding(c, w, sharedStandingIdx).menAtArms;
      const cap = cRealm ? Math.min(standingCap, computeFiscalMenAtArmsCap(cRealm, c, w)) : standingCap;
      const cur = c.menAtArms ?? cap;
      if (cur < cap) {
        const gain = Math.max(1, Math.ceil(cap * 0.1 * Math.min(3, monthsDelta)));
        c.menAtArms = Math.min(cap, cur + gain);
      }
    }
  }

  // 7. Autonomous AI Brain (Embezzlement, Factions, Ransoms, Wars)
  const aiHouseCache = new Map<string, ReturnType<typeof computeHouseProfile>>();
  const guardianPoolByRealm = new Map<string, Character[]>();
  const exclaveByProvId = new Map<string, Province>();
  const exclaveProvsByCharId = new Map<string, Province[]>();
  for (const p of w.provinces || []) {
    if (p.isExclave) exclaveByProvId.set(p.id, p);
  }
  if (exclaveByProvId.size > 0) {
    for (const h of w.holdings || []) {
      const ep = exclaveByProvId.get(h.provinceId);
      if (ep && h.ownerId) {
        let arr = exclaveProvsByCharId.get(h.ownerId);
        if (!arr) {
          arr = [ep];
          exclaveProvsByCharId.set(h.ownerId, arr);
        } else if (!arr.includes(ep)) {
          arr.push(ep);
        }
      }
    }
  }
  // Reuse feudEnemyHousesByLowerHouse already computed above for the marriage loop
  const charsByLowerHouse = new Map<string, Character[]>();
  if (feudEnemyHousesByLowerHouse.size > 0) {
    for (const ch of idx.livingChars) {
      const hLow = sanitizeHouseName(ch.houseName).toLowerCase();
      if (!hLow) continue;
      let arr = charsByLowerHouse.get(hLow);
      if (!arr) { arr = []; charsByLowerHouse.set(hLow, arr); }
      arr.push(ch);
    }
  }
  let lastGlobalWarYear = 0;
  for (const r of w.realms || []) {
    if ((r.lastWarDeclaredYear || 0) > lastGlobalWarYear) {
      lastGlobalWarYear = r.lastWarDeclaredYear || 0;
    }
  }
  const sharedAiCtx = {
    feudEnemyHousesByLowerHouse,
    charsByLowerHouse,
    lastGlobalWarYear,
    activeWarLeaderIds: atWarLeaderIds,
  };
  for (const c of idx.livingChars) {
    AutonomousAIBrain.act(
      c,
      w,
      idx,
      aiHouseCache,
      exclaveProvsByCharId,
      exclaveByProvId,
      guardianPoolByRealm,
      sharedAiCtx
    );
  }

  // 8. Advance & Resolve ALL Active Plots & Intrigue Schemes Monthly + Dynamic Secret Revelations
  stepActivePlotsAndSchemes(w, monthsDelta, idx);
  maybeRevealCharacterSecretsStep(w, monthsDelta, idx);

  // 9. Civil War Resolution (ensure realmState doesn't remain stuck if no active war/faction exists)
  const hasRebelFaction = (w.factions || []).some((f) => f.ultimatumIssued);
  const hasActiveArmies = (w.armies || []).length > 0;
  if (w.realmState === 'Civil War') {
    if (hasRebelFaction) {
      CivilWarEngine.resolve(w);
    } else if (!hasActiveArmies && (w.activeWars || []).length === 0) {
      w.realmState = 'Balanced Feudalism';
    }
  }

  // 10. Foreign Invasions, Persistent Navies & Construction Queues
  ForeignInvasionEngine.step(w, monthsDelta);
  stepNavalOperations(w, monthsDelta, idx);
  stepConstructionQueues(w, monthsDelta);

  // 11. Sovereign Hegemony Check (strictly scoped to disloyal domestic vassals in primary/player realm)
  const primaryRealm =
    (w.playerRealmId ? idx.realmById.get(w.playerRealmId) : undefined) ||
    w.realms?.[0];
  const primaryMonarchId = primaryRealm?.rulerId || w.monarchId;
  const primaryRealmId = primaryRealm?.id;
  const factionMemberIds = new Set<string>((w.factions || []).flatMap((f) => f.members));

  let crownLevies = 260;
  let disloyalVassalLevies = 0;
  let allDomesticVassalLevies = 0;
  for (const h of w.holdings || []) {
    const levy = getHoldingYields(h).levy;
    if (h.ownerId === primaryMonarchId) {
      crownLevies += levy;
      continue;
    }
    const owner = idx.charById.get(h.ownerId);
    if (!owner || (primaryRealmId && owner.realmId !== primaryRealmId)) continue;
    allDomesticVassalLevies += levy;
    const lowLoyalty = (owner.loyalty ?? 58) < 48;
    const hostileOpinion = (owner.opinions?.[primaryMonarchId || ''] ?? 0) < -10;
    if (lowLoyalty || hostileOpinion || factionMemberIds.has(owner.id)) {
      disloyalVassalLevies += levy;
    }
  }

  const effectiveDomesticOpposition = Math.max(200, disloyalVassalLevies + allDomesticVassalLevies * 0.25);
  w.hegemony = Math.min(3.0, Math.max(0.05, Math.round((crownLevies / effectiveDomesticOpposition) * 100) / 100));
  if (w.realmState !== 'Civil War' && w.realmState !== 'Foreign Invasion') {
    if (w.hegemony >= 1.5) w.realmState = 'Absolute Autocracy';
    else if (w.hegemony >= 0.75) w.realmState = 'Balanced Feudalism';
    else w.realmState = 'Fragmentation';
  }

  // 12. Exclave Topology Refresh, Deceased Cleanup, Successor Continuity, Relationships & Gravitas Recalibration
  computeExclaveProvinceIds(w);
  if (!options?.skipPostCleanup) {
    cleanupDeceasedAndEnsureSuccessors(w);
    const postIdx = buildWorldIndex(w);
    recalculateCharacterRelationships(w, postIdx);
    recalculateAllGravitas(w, postIdx);
  }

  // 13. Political System Reforms, Anti-Corruption, Canon Law, Personal Unions & Feuds
  stepGovernanceSystem(w);
  ReligionEngine.stepCanonLawMonthly(w, monthsDelta);
  stepPersonalUnionsMonthly(w, monthsDelta);
  stepHouseFeudsMonthly(w);

  // 13B. Contextual Natural Events (AI auto-resolves unless user rules a country)
  stepNaturalWorldEvents(w, monthsDelta);

  // 14. Macro-Statecraft: Topologically Sorted Trade Nodes, Estates, AE Coalitions & Monarch Lifestyles
  TradeNodeEngine.stepTradeNodes(w, monthsDelta);
  EstatesEngine.stepEstatesMonthly(w, monthsDelta);
  AggressiveExpansionEngine.stepAEAndCoalitions(w, monthsDelta);
  LifestylePerksEngine.stepMonarchLifestyleMonthly(w, monthsDelta);
  if (monthsDelta >= 3 || (w.month || 1) % 3 === 1) {
    const qSteps = Math.max(1, Math.round(monthsDelta / 3));
    stepTechnologyAndDiffusion(w, qSteps);
    stepCultureEvolutionQuarterly(w, qSteps);
    stepReligionDynamicsQuarterly(w, qSteps);
  }
  for (const r of w.realms || []) {
    if ((r.overextensionScore || 0) > 0) {
      r.overextensionScore = Math.max(0, Math.round((r.overextensionScore! - 0.55 * monthsDelta) * 10) / 10);
    }
  }

  // 15. Staggered AI Autonomy Orchestrator (all 12 systems, unless caller runs stepAIAutonomy directly)
  if (!options?.skipAIAutonomy) {
    stepAIAutonomy(w, { idx, monthsDelta });
  }
  syncLedgerFromHistory(w);

  // 16. Quarterly Crime Emergence, Cold Cases & Autonomous Court Trials
  if (!options?.skipAutonomousJustice && (monthsDelta >= 3 || (w.month || 1) % 3 === 1)) {
    stepAutonomousJustice(w, { idx, onKillCharacter: killCharacter });
  }

  // 16B. Periodic Post-Genesis High Saga Weaving from Major Historical Turning Points
  maybeGenerateEmergentHighSaga(w);

  // 17. Final Debt Leverage, Crown Fisc, Market Clearing & Ledger Close
  // Runs LAST with a fresh WorldTickIndex so Trade Nodes, AI upgrades, wars, and succession all reconcile identically.
  if (!options?.skipEconomySettlement) {
    processDebtLeverageAndDefaults(w, monthsDelta, buildWorldIndex(w));
  }

  return w;
}
export function maybeRevealCharacterSecretsStep(
  w: WorldState,
  monthsDelta: number = 1,
  sharedIdx?: WorldTickIndex
): void {
  if (!w.characters || w.characters.length === 0) return;
  const idx = sharedIdx || buildWorldIndex(w);
  const spymasterByRealm = new Map<string, Character>();
  for (const ch of idx.livingChars) {
    if (ch.role === 'Spymaster' && !ch.isImprisoned) {
      spymasterByRealm.set(ch.realmId, ch);
    }
  }
  const stepScale = Math.max(1, Math.min(12, monthsDelta));
  for (const char of idx.livingChars) {
    if (!char.isAlive || !char.darkSecret || char.darkSecret === 'None' || char.darkSecretRevealed) continue;
    const traits = collectAllCharacterTraits(char);
    const spymaster = spymasterByRealm.get(char.realmId);
    const spymasterBonus =
      spymaster && spymaster.id !== char.id && (spymaster.baseIntrigue || 10) >= 12 ? 0.004 : 0;
    const leakChancePerMonth = Math.max(
      0.0005,
      Math.min(
        0.018,
        0.0015 +
          (traits.includes('Honest') ? 0.0045 : 0) +
          (traits.includes('Drunkard') || char.stressCopingMechanism === 'Drunkard' ? 0.005 : 0) +
          (traits.includes('Gregarious') ? 0.002 : 0) +
          ((char.stressLevel || 0) >= 2 ? 0.003 : 0) +
          spymasterBonus -
          (traits.includes('Deceitful') || traits.includes('Elusive Shadow') ? 0.0025 : 0) -
          (traits.includes('Paranoid') || traits.includes('Shy') ? 0.0015 : 0)
      )
    );
    if (worldRand(w, 'secret_leak', char.id, 'leak') < leakChancePerMonth * stepScale) {
      const secretText = char.darkSecret;
      const isTreasonSecret = /\b(foreign|safe-conduct|sally-port|admiral|tide-charts|treason|rebellion|spy)\b/i.test(secretText);
      const isCrimeSecret = /\b(hemlock|poison|skimm|smuggl|bribe|embezzl|torched|vanished|forged|scales|unregistered)\b/i.test(secretText);
      const severity: 'Scandal' | 'Crime' | 'High Treason' = isTreasonSecret
        ? 'High Treason'
        : isCrimeSecret
        ? 'Crime'
        : 'Scandal';

      const blackmailer =
        (spymaster && spymaster.id !== char.id ? spymaster : undefined) ||
        idx.livingChars.find(
          (cand) =>
            cand.id !== char.id &&
            cand.realmId === char.realmId &&
            !cand.isImprisoned &&
            cand.age >= 18 &&
            (cand.hooksHeld?.length || 0) < 3 &&
            (cand.baseIntrigue || 8) >= 11
        );

      // Covert discovery: deceitful/calculating spymasters quietly hoard secrets for blackmail first
      const hoardSilently =
        Boolean(blackmailer) &&
        ((blackmailer!.baseIntrigue || 8) >= 13 || collectAllCharacterTraits(blackmailer!).includes('Deceitful')) &&
        worldRand(w, 'secret_leak', char.id, 'hoard') < 0.48;

      if (hoardSilently && blackmailer) {
        if (!blackmailer.knownCharacterSecrets) blackmailer.knownCharacterSecrets = [];
        if (!blackmailer.knownCharacterSecrets.some((s) => s.targetId === char.id && s.secret === secretText)) {
          blackmailer.knownCharacterSecrets.push({
            targetId: char.id,
            targetName: char.name,
            secret: secretText,
            discoveredYear: w.currentYear,
            severity,
          });
          blackmailer.spyNetworkStrength = Math.min(100, (blackmailer.spyNetworkStrength || 15) + 8);
        }
        if (!(blackmailer.hooksHeld || []).some((h) => h.targetId === char.id)) {
          if (!blackmailer.hooksHeld) blackmailer.hooksHeld = [];
          if (!char.hooksOnMe) char.hooksOnMe = [];
          const hookObj = {
            targetId: char.id,
            targetName: char.name,
            holderId: blackmailer.id,
            holderName: blackmailer.name,
            type: (severity === 'High Treason' || (blackmailer.baseIntrigue || 10) >= 14 ? 'Strong' : 'Weak') as 'Strong' | 'Weak',
            reason: secretText,
          };
          blackmailer.hooksHeld.push(hookObj);
          char.hooksOnMe.push(hookObj);
        }
        continue;
      }

      char.darkSecretRevealed = true;
      if (!char.knownSecrets) char.knownSecrets = [];
      if (!char.knownSecrets.includes(secretText)) {
        char.knownSecrets.push(secretText);
      }
      char.prestige = Math.max(0, (char.prestige || 0) - (severity === 'High Treason' ? 65 : 35));

      // Crime/Treason secret exposure feeds directly into the Justice & Trials system (adults only)
      if ((char.age ?? 18) >= 16 && (severity === 'High Treason' || severity === 'Crime')) {
        const mappedCrimeId = severity === 'High Treason' ? 'high_treason' : 'court_embezzlement';
        const crimeDef = getCrimeDefinition(mappedCrimeId);
        if (crimeDef && !(char.crimes || []).some((cr) => !cr.resolved && cr.crimeId === mappedCrimeId)) {
          if (!char.crimes) char.crimes = [];
          char.crimes.push(
            createCrimeRecord({
              def: crimeDef,
              accused: char,
              evidenceStrength: 'Circumstantial',
              world: w,
            })
          );
        }
      }

      // Spymaster or court rival gains leverage hook upon exposing secret
      if (blackmailer && !(blackmailer.hooksHeld || []).some((h) => h.targetId === char.id)) {
        const hookType = (blackmailer.baseIntrigue || 10) >= 14 ? 'Strong' : 'Weak';
        if (!blackmailer.hooksHeld) blackmailer.hooksHeld = [];
        if (!char.hooksOnMe) char.hooksOnMe = [];
        blackmailer.hooksHeld.push({
          targetId: char.id,
          targetName: char.name,
          holderId: blackmailer.id,
          holderName: blackmailer.name,
          type: hookType,
          reason: secretText,
        });
        char.hooksOnMe.push({
          targetId: char.id,
          targetName: char.name,
          holderId: blackmailer.id,
          holderName: blackmailer.name,
          type: hookType,
          reason: secretText,
        });
      }
      if (!w.history) w.history = [];
      w.history.push({
        id: generateUniqueId('hist_secret_exposed'),
        year: w.currentYear,
        title: `${severity === 'High Treason' ? 'Treasonous ' : ''}Secret Brought to Light: ${char.name}`,
        category: 'Dynastic Drama',
        description: `${spymaster && spymaster.id !== char.id ? `Court whispers tracked by ${spymaster.name}` : 'Unsettled rumors'} exposed ${char.name}'s secret (${severity}): ${secretText}`,
        primaryActorId: char.id,
        secondaryActorId: spymaster?.id !== char.id ? spymaster?.id : undefined,
        realmId: char.realmId,
      });
    }
  }

  // Continuous Emergence of New Personal Secrets & Court Hooks
  const secretPrng = new PRNG(`sec_${w.settings?.seed || 'w'}_${w.currentYear}_${w.month || 1}`);
  let newSecretsThisStep = 0;
  let newHooksThisStep = 0;
  const burgsByRealm = idx.burgsByRealm;

  let currentUnrevealedSecrets = 0;
  const usedSecretsByRealm = new Map<string, Set<string>>();
  for (const ch of idx.livingChars) {
    if (ch.darkSecret && ch.darkSecret !== 'None') {
      if (!ch.darkSecretRevealed) currentUnrevealedSecrets++;
      let rSet = usedSecretsByRealm.get(ch.realmId);
      if (!rSet) {
        rSet = new Set<string>();
        usedSecretsByRealm.set(ch.realmId, rSet);
      }
      rSet.add(ch.darkSecret);
    }
  }
  const maxNewSecretsThisStep =
    currentUnrevealedSecrets < 130
      ? Math.max(8, Math.min(24, Math.ceil(stepScale * 2.2)))
      : Math.max(3, Math.min(12, Math.ceil(stepScale * 1.0)));

  for (const char of idx.livingChars) {
    if (!char.isAlive || char.isImprisoned || char.age < 18) continue;
    const realm = idx.realmById.get(char.realmId);
    const realmBurgs = burgsByRealm.get(char.realmId) || [];
    const homeBurg =
      realmBurgs.find((b) => b.ownerId === char.id) ||
      (realm?.capitalBurgId ? idx.burgById.get(realm.capitalBurgId) : undefined) ||
      realmBurgs[0];
    const traits = collectAllCharacterTraits(char);

    // 1) Seed fresh organic secret when an active noble/councilor has none or previous one expired/exposed
    if (
      newSecretsThisStep < maxNewSecretsThisStep &&
      (!char.darkSecret || char.darkSecret === 'None' || char.darkSecretRevealed) &&
      (char.titleTier !== 'Commoner' || char.role !== 'Court Noble')
    ) {
      const lowPoolBoost = currentUnrevealedSecrets < 130 ? 0.012 : 0;
      const intrigueTraitBias =
        (traits.includes('Deceitful') || traits.includes('Greedy') || traits.includes('Lustful') || traits.includes('Ambitious') ? 0.012 : 0.005) +
        lowPoolBoost;
      if (secretPrng.next() < intrigueTraitBias * stepScale) {
        const spouse = char.spouseId ? idx.charById.get(char.spouseId) : undefined;
        const rival = char.rivalId ? idx.charById.get(char.rivalId) : undefined;
        const relProfile = ReligionEngine.getCompiledReligion(w, char.religionId || realm?.religionId || realm?.religion);
        let realmUsedSecrets = usedSecretsByRealm.get(char.realmId);
        if (!realmUsedSecrets) {
          realmUsedSecrets = new Set<string>();
          usedSecretsByRealm.set(char.realmId, realmUsedSecrets);
        }
        const homeIsCoastal = Boolean(
          homeBurg &&
            (homeBurg.type === 'Trade Port' ||
              homeBurg.type === 'Fishing Port' ||
              homeBurg.settlementSite === 'Estuary Harbor' ||
              (homeBurg.cellIndex !== undefined && w.cells?.[homeBurg.cellIndex]?.isCoast))
        );
        const freshSecret = generateOrganicCharacterSecret({
          role: char.role,
          traits,
          aiArchetype: char.aiArchetype,
          isHighNoble: char.titleTier === 'King' || char.titleTier === 'Emperor' || char.titleTier === 'Duke',
          realmName: realm?.name || 'the realm',
          burgName: homeBurg?.name || 'the capital',
          localGood: homeBurg?.tradeGood || 'grain',
          mineCommodity: homeBurg?.mines?.find((m) => !m.exhausted)?.commodity,
          religionName: relProfile?.name || realm?.religion || 'the High Faith',
          clergyTitle: relProfile?.clergyTitle || 'Prelate',
          spouseName: spouse?.name,
          rivalName: rival?.name,
          isCoastal: homeIsCoastal,
          usedSecrets: realmUsedSecrets,
          prngNext: () => secretPrng.next(),
        });
        char.darkSecret = freshSecret;
        char.darkSecretRevealed = false;
        newSecretsThisStep++;
      }
    }

    // 2) Cultivate fresh inter-character leverage hooks (councils, mines, debts, customs)
    if (
      newHooksThisStep < 2 &&
      (char.hooksHeld?.length || 0) < 3 &&
      ((char.baseIntrigue || 8) >= 11 || char.role === 'Spymaster' || char.role === 'Steward' || char.titleTier === 'Duke') &&
      secretPrng.next() < 0.008 * stepScale
    ) {
      const realmPeers = (idx.livingByRealm.get(char.realmId) || []).filter(
        (t) =>
          t.id !== char.id &&
          t.age >= 18 &&
          !t.isImprisoned &&
          (t.titleTier !== 'Commoner' || t.role !== 'Court Noble') &&
          !(char.hooksHeld || []).some((h) => h.targetId === t.id)
      );
      if (realmPeers.length > 0) {
        const target = realmPeers[Math.floor(secretPrng.next() * realmPeers.length)];
        const targetTraits = collectAllCharacterTraits(target);
        const targetBurg = realmBurgs.find((b) => b.ownerId === target.id) || homeBurg;
        const reason = generateOrganicHookReason({
          holderName: char.name,
          holderRole: char.role,
          targetName: target.name,
          targetRole: target.role,
          targetTraits,
          burgName: targetBurg?.name || 'the capital',
          localGood: targetBurg?.tradeGood || 'grain',
          mineCommodity: targetBurg?.mines?.find((m) => !m.exhausted)?.commodity,
          prngNext: () => secretPrng.next(),
        });
        const hookType: 'Weak' | 'Strong' =
          (char.baseIntrigue || 8) >= 14 && (target.darkSecret && target.darkSecret !== 'None') ? 'Strong' : 'Weak';
        if (!char.hooksHeld) char.hooksHeld = [];
        if (!target.hooksOnMe) target.hooksOnMe = [];
        const newHook = {
          targetId: target.id,
          targetName: target.name,
          holderId: char.id,
          holderName: char.name,
          type: hookType,
          reason,
        };
        char.hooksHeld.push(newHook);
        target.hooksOnMe.push(newHook);
        newHooksThisStep++;
      }
    }
  }
}

/**
 * Advances and resolves ALL active intrigue plots/schemes every month so plots
 * mature deliberately (~20-45 months), resolve via explicit 2d10 dice checks,
 * and impose lasting consequences when failed schemes are exposed.
 */
export function stepActivePlotsAndSchemes(
  w: WorldState,
  monthsDelta: number = 1,
  sharedIdx?: WorldTickIndex
): void {
  if (!w.characters || w.characters.length === 0) return;
  if (!w.history) w.history = [];
  const stepMonths = Math.max(1, Math.min(12, monthsDelta));
  const idx = sharedIdx || buildWorldIndex(w);

  const spymasterByRealm = new Map<string, Character>();
  for (const ch of idx.livingChars) {
    if (ch.role === 'Spymaster' && !ch.isImprisoned) {
      spymasterByRealm.set(ch.realmId, ch);
    }
  }

  // Passive spy ring decay & counter-intelligence detection
  for (const agent of idx.livingChars) {
    if (!agent.infiltratedRealmIds || agent.infiltratedRealmIds.length === 0) continue;
    const stillActive: string[] = [];
    for (const targetRealmId of agent.infiltratedRealmIds) {
      const targetRealm = idx.realmById.get(targetRealmId);
      if (!targetRealm) continue;
      const targetSpy = spymasterByRealm.get(targetRealmId);
      const targetMonarch = targetRealm.rulerId ? idx.charById.get(targetRealm.rulerId) : undefined;
      const spySkill = targetSpy?.baseIntrigue || 9;
      const detectChance =
        Math.min(0.045, (0.0025 + Math.max(0, spySkill - 10) * 0.0012 + (targetMonarch?.counterEspionageActive ? 0.012 : 0)) * stepMonths);
      if (worldRand(w, 'spy_detect', agent.id, targetRealmId) < detectChance) {
        agent.spyNetworkStrength = Math.max(0, (agent.spyNetworkStrength || 20) - 14);
        w.history.push({
          id: generateUniqueId('hist_spyring_caught'),
          year: w.currentYear,
          title: `Spy Ring Rolled Up in ${targetRealm.name}`,
          category: 'Dynastic Drama',
          description: `${targetSpy?.name || 'Royal watchmen'} unmasked cipher-runners answering to ${agent.name} inside ${targetRealm.name}, severing the covert network.`,
          primaryActorId: targetSpy?.id || targetMonarch?.id,
          secondaryActorId: agent.id,
          realmId: targetRealmId,
        });
      } else {
        stillActive.push(targetRealmId);
      }
    }
    agent.infiltratedRealmIds = stillActive;
  }

  for (const char of idx.livingChars) {
    if (!char.isAlive || !char.activeScheme) continue;
    const scheme = char.activeScheme;
    if (char.isImprisoned) {
      scheme.progress = Math.max(0, (scheme.progress || 0) - stepMonths);
      if (scheme.progress === 0) char.activeScheme = undefined;
      continue;
    }
    const target = idx.charById.get(scheme.targetId);

    // Abort cleanly if target no longer exists, is already dead, or is self-targeted
    if (!target || !target.isAlive || target.id === char.id) {
      char.activeScheme = undefined;
      continue;
    }

    const schemeKind = String(scheme.type || 'Murder').toLowerCase();
    const isMurder = schemeKind.includes('murder') || schemeKind.includes('assassin') || schemeKind.includes('poison');
    const isPoisonBanquet = schemeKind.includes('poison banquet');
    const isAbduct = schemeKind.includes('abduct') || schemeKind.includes('kidnap');
    const isSway = schemeKind.includes('sway') || schemeKind.includes('befriend');
    const isScandal = schemeKind.includes('scandal') || schemeKind.includes('slander');
    const isInfiltrate = schemeKind.includes('infiltrat') || schemeKind.includes('spy ring');
    const isCounterSpy = schemeKind.includes('counter');
    const isBlackmail = schemeKind.includes('blackmail') || schemeKind.includes('extort');

    // Prune dead co-conspirators and occasionally recruit up to 2 willing allies
    if (scheme.coConspiratorIds && scheme.coConspiratorIds.length > 0) {
      scheme.coConspiratorIds = scheme.coConspiratorIds.filter((cid) => {
        const ally = idx.charById.get(cid);
        return Boolean(ally && ally.isAlive !== false && !ally.isImprisoned);
      });
    }
    const canRecruitAllies = isMurder || isAbduct || isScandal || isInfiltrate;
    if (
      canRecruitAllies &&
      (scheme.coConspiratorIds?.length || 0) < 2 &&
      worldRand(w, 'scheme_tick', char.id, 'recruit_ally') < 0.045 * stepMonths
    ) {
      const candidate = (idx.livingByRealm.get(target.realmId) || []).find((cand) => {
        if (cand.id === char.id || cand.id === target.id || cand.isImprisoned || cand.age < 16) return false;
        if (scheme.coConspiratorIds?.includes(cand.id)) return false;
        const relToTarget = cand.opinions?.[target.id] ?? 0;
        const cTraits = collectAllCharacterTraits(cand);
        return relToTarget <= -15 || cand.rivalId === target.id || cTraits.includes('Deceitful') || cTraits.includes('Ambitious');
      });
      if (candidate) {
        if (!scheme.coConspiratorIds) scheme.coConspiratorIds = [];
        scheme.coConspiratorIds.push(candidate.id);
      }
    }
    const livingAlliesCount = scheme.coConspiratorIds?.length || 0;

    const actorIntrigue = getCharacterV17Stat(char, 'INTRIGUE', w, idx);
    const targetIntrigue = getCharacterV17Stat(target, 'INTRIGUE', w, idx);

    // Deliberate pace: dangerous conspiracies take ~20-45 months (2-5% progress/month, faster with co-conspirators)
    const rawMonthlyGain = isSway || isCounterSpy
      ? 3 + Math.floor(Math.max(0, actorIntrigue - 8) * 0.25) + (worldRand(w, 'scheme_tick', char.id, 'sway_gain') < 0.5 ? 1 : 0)
      : 2 + Math.floor(Math.max(0, actorIntrigue - targetIntrigue * 0.5) * 0.22) + (worldRand(w, 'scheme_tick', char.id, 'plot_gain') < 0.35 ? 1 : 0) + livingAlliesCount;
    const clampedMonthlyGain = Math.max(2, Math.min(isSway ? 6 : 6, rawMonthlyGain));
    scheme.progress = Math.min(100, Math.round((scheme.progress || 0) + clampedMonthlyGain * stepMonths));

    if (scheme.progress < 100) continue;

    const charTraits = collectAllCharacterTraits(char);
    const isTargetHighRank =
      target.role === 'Monarch' || target.role === 'Vassal Duke' || target.titleTier === 'King' || target.titleTier === 'Emperor';
    const targetSpymaster = spymasterByRealm.get(target.realmId);
    const spymasterGuard = targetSpymaster && targetSpymaster.id !== char.id && targetSpymaster.id !== target.id ? 2 : 0;

    const actorInf = computeCharacterInfluence(char, w, idx);
    const targetInf = computeCharacterInfluence(target, w, idx);
    let courtSecurityBonus = 0;
    for (const rc of idx.livingByRealm.get(target.realmId) || []) {
      if (rc.id === char.id || rc.isImprisoned || !rc.statusTrait) continue;
      const rcMech = getStatusTraitMechanics(rc.statusTrait);
      if (isMurder && rcMech.liegePoisonDefenseBonus > 0 && target.role === 'Monarch') {
        courtSecurityBonus += Math.round(rcMech.liegePoisonDefenseBonus / 5);
      }
      if (rcMech.hostileSchemeDefenseBonus > 0 && rc.statusTrait === 'High Inquisitor') {
        courtSecurityBonus += Math.round(rcMech.hostileSchemeDefenseBonus / 5);
      }
    }

    const hasInfiltrated = Boolean(
      target.realmId && (char.infiltratedRealmIds || []).includes(target.realmId)
    );
    const plotMod =
      Math.floor((actorIntrigue - 10) / 2) +
      Math.round(actorInf.schemePowerBonus / 4) +
      (hasInfiltrated ? 2 : 0) +
      livingAlliesCount * 2 +
      (charTraits.includes('Deceitful') || charTraits.includes('Elusive Shadow') || charTraits.includes('Master Schemer') ? 2 : 0) -
      (charTraits.includes('Honest') ? 3 : 0);

    const dc =
      14 +
      Math.floor(Math.max(0, targetIntrigue - 10) / 2) +
      Math.round(targetInf.schemeDefenseBonus / 5) +
      courtSecurityBonus +
      (target.counterEspionageActive ? 2 : 0) +
      (isTargetHighRank ? 4 : 0) +
      spymasterGuard +
      (isMurder ? 5 : isAbduct ? 3 : isSway || isCounterSpy ? -3 : isScandal || isInfiltrate ? 1 : 0);

    const roll = rollDiceCheck({
      sides: 10,
      count: 2,
      modifier: plotMod,
      statName: 'Intrigue',
      dc,
    });
    const rollNote = `(${roll.tierLabel.toLowerCase()})`;

    const globalAssassinationThrottled =
      isMurder &&
      isTargetHighRank &&
      w.lastGlobalAssassinationYear !== undefined &&
      w.currentYear - w.lastGlobalAssassinationYear < 2;

    const succeeded =
      !globalAssassinationThrottled &&
      (isSway
        ? roll.tier === 'success' || roll.tier === 'critical_success' || roll.tier === 'partial'
        : roll.tier === 'success' || roll.tier === 'critical_success');

    const applyPlotFailureConsequences = (severity: 'severe' | 'moderate') => {
      const leakRiskBonus = livingAlliesCount * 0.14;
      const exposed =
        roll.tier === 'failure' ||
        roll.tier === 'critical_failure' ||
        worldRand(w, 'scheme_resolve', char.id, 'exposed') < Math.min(0.95, (severity === 'severe' ? 0.65 : 0.45) + leakRiskBonus);
      if (!exposed) return false;

      if (!char.opinions) char.opinions = {};
      if (!target.opinions) target.opinions = {};
      char.opinions[target.id] = -90;
      target.opinions[char.id] = -100;
      if (severity === 'severe') {
        char.rivalId = target.id;
        target.rivalId = char.id;
      }

      if (!target.grudges) target.grudges = [];
      target.grudges.push({
        reason: severity === 'severe' ? `Plotted my assassination/abduction (${char.name})` : `Discovered hostile scheme (${scheme.type})`,
        value: severity === 'severe' ? -90 : -55,
        months: 180,
      });

      char.prestige = Math.max(-200, (char.prestige ?? 100) - (severity === 'severe' ? 135 : 65));
      char.piety = Math.max(0, (char.piety || 50) - (severity === 'severe' ? 45 : 20));
      char.stress = Math.min(300, (char.stress || 0) + (severity === 'severe' ? 35 : 20));

      const crimeId = isMurder
        ? target.role === 'Monarch'
          ? 'plot_regicide'
          : 'poisoning'
        : isAbduct
        ? 'abducting_hostage'
        : 'high_treason';
      const crimeDef = getCrimeDefinition(crimeId);
      if (crimeDef) {
        if (!char.crimes) char.crimes = [];
        char.crimes.push(
          createCrimeRecord({
            def: crimeDef,
            accused: char,
            evidenceStrength: 'Proven',
            world: w,
            victim: target,
          })
        );
      }

      if (char.darkSecret && char.darkSecret !== 'None' && !char.darkSecretRevealed) {
        char.darkSecretRevealed = true;
        if (!char.knownSecrets) char.knownSecrets = [];
        if (!char.knownSecrets.includes(char.darkSecret)) char.knownSecrets.push(char.darkSecret);
      }

      const targetMonarch = idx.realmById.get(target.realmId)?.rulerId
        ? idx.charById.get(idx.realmById.get(target.realmId)!.rulerId)
        : undefined;
      if (targetMonarch && targetMonarch.id !== char.id && targetMonarch.isAlive) {
        if (!targetMonarch.opinions) targetMonarch.opinions = {};
        targetMonarch.opinions[char.id] = Math.max(-100, (targetMonarch.opinions[char.id] ?? 0) - 40);
      }

      if (severity === 'severe' && (roll.tier === 'critical_failure' || (isTargetHighRank && worldRand(w, 'scheme_resolve', char.id, 'arrest') < 0.45))) {
        char.isImprisoned = true;
      }
      return true;
    };

    if (isMurder) {
      char.lastMurderPlotYear = w.currentYear;
      if (succeeded) {
        w.lastGlobalAssassinationYear = w.currentYear;
        char.prestige = (char.prestige || 100) + 90;
        char.dread = Math.min(100, (char.dread || 0) + 22);
        let _deathIdx = 0;
        const picked = pickContextualDeathCause(target, 'assassination', () =>
          worldRand(w, 'scheme_resolve', target.id, `assassinate:${_deathIdx++}`)
        );
        killCharacter(target, picked.cause, w, picked.category);
        const murderHistId = generateUniqueId('hist_plot_murder');
        w.history.push({
          id: murderHistId,
          year: w.currentYear,
          title: `Assassination Plot Succeeds: ${target.name} Slain`,
          category: 'Assassination',
          description: `${char.name}'s long-laid plot reached fruition: ${target.name} died under dark circumstances (${picked.cause}) ${rollNote}.`,
          primaryActorId: char.id,
          secondaryActorId: target.id,
          realmId: target.realmId || char.realmId,
          rootCauseTag: 'assassination',
        });
        recordCausalEdge(w, {
          causeEventId: scheme.targetId,
          effectEventId: murderHistId,
          weight: 0.9,
          tag: 'coercion',
          lagMonths: 1,
          actorIds: [char.id, target.id],
        });
        if (target.heirId) {
          const targetHeir = idx.charById.get(target.heirId);
          if (targetHeir?.isAlive) {
            assignBlameForEvent(w, targetHeir, murderHistId);
          }
        }
        registerHouseFeud(char.houseName, target.houseName, `assassination of ${target.name}`, murderHistId, w, 75);
        if (target.role === 'Court Chaplain' || target.role === 'High Inquisitor' || target.isMonk) {
          ReligionEngine.recordClericalSacrilege(char.realmId, 30, `assassination of cleric ${target.name}`, w);
        }
      } else {
        const wasExposed = applyPlotFailureConsequences('severe');
        const foiledHistId = generateUniqueId('hist_plot_foiled');
        w.history.push({
          id: foiledHistId,
          year: w.currentYear,
          title: wasExposed
            ? `Assassination Plot Exposed Against ${target.name}`
            : `Assassination Attempt Thwarted at ${target.name}'s Court`,
          category: 'Dynastic Drama',
          description: wasExposed
            ? `Guards foiled ${char.name}'s conspiracy targeting ${target.name} ${rollNote}, igniting a bitter feud and stripping ${char.name} of standing${char.isImprisoned ? ' before casting the plotter into chains' : ''}.`
            : `Bodyguards quietly thwarted a shadowy murder attempt on ${target.name} ${rollNote}, though ${char.name}'s hand remained veiled.`,
          primaryActorId: char.id,
          secondaryActorId: target.id,
          realmId: target.realmId || char.realmId,
        });
        if (wasExposed) {
          registerHouseFeud(char.houseName, target.houseName, `exposed murder plot against ${target.name}`, foiledHistId, w, 45);
        }
      }
    } else if (schemeKind.includes('claim') || schemeKind.includes('fabricat')) {
      const logicalTargets = getLogicalClaimTargets(char, w, idx);
      const targetHolding = logicalTargets.find((h) => h.ownerId === target.id) || logicalTargets[0];
      const plotTargetOnCooldown = Boolean(
        targetHolding && (targetHolding.contestCooldownUntilYear || 0) > (w.currentYear || 1042)
      );
      const plotTargetBurg = targetHolding
        ? (w.burgs || []).find((b) => b.id === targetHolding.id || `holding_${b.id}` === targetHolding.id)
        : undefined;
      const plotTargetRealm = plotTargetBurg?.stateId ? idx.realmById.get(plotTargetBurg.stateId) : undefined;
      const plotTargetOtherBurgs = plotTargetBurg?.stateId
        ? (idx.burgsByRealm.get(plotTargetBurg.stateId) || []).filter((b) => b.id !== plotTargetBurg.id).length
        : 0;
      const isProtectedForeignCapital = Boolean(
        plotTargetBurg &&
          plotTargetBurg.stateId !== char.realmId &&
          (plotTargetBurg.isCapital || plotTargetRealm?.capitalBurgId === plotTargetBurg.id) &&
          plotTargetOtherBurgs >= 2
      );
      if (succeeded && targetHolding && !plotTargetOnCooldown && !isProtectedForeignCapital) {
        if (!char.claims) char.claims = [];
        const targetCounty = w.counties?.find((ct) => ct.id === targetHolding.provinceId);
        const realmCounties = (w.counties || []).filter((ct) => ct.realmId === char.realmId);
        const isDeJureLink = Boolean(
          targetCounty?.ancientKingdomId &&
            realmCounties.some((ct) => ct.ancientKingdomId === targetCounty.ancientKingdomId)
        );
        const titleName =
          targetCounty?.deJureDuchyName || targetCounty?.ancientKingdomName || targetCounty?.name;
        if (!char.claims.some((cl) => cl.holdingId === targetHolding.id)) {
          char.claims.push({
            holdingId: targetHolding.id,
            claimantId: char.id,
            isPressed: true,
            isStrong: true,
            isDeJure: isDeJureLink,
            deJureKingdomId: isDeJureLink ? targetCounty?.ancientKingdomId : undefined,
            deJureTitleName: isDeJureLink ? titleName : undefined,
            claimReason: isDeJureLink
              ? `De jure charter of ${targetCounty?.ancientKingdomName || titleName}`
              : 'Chancery genealogical brief',
            grantedYear: w.currentYear,
          });
        }
        w.history.push({
          id: generateUniqueId('hist_plot_claim'),
          year: w.currentYear,
          title: isDeJureLink
            ? `De Jure Claim Established on ${targetHolding.name}`
            : `Claim Fabricated on ${targetHolding.name}`,
          category: 'Dynastic Drama',
          description: isDeJureLink
            ? `${char.name} recovered ancient charters of ${targetCounty?.ancientKingdomName || titleName} asserting de jure rights to ${targetHolding.name}, held by ${target.name} ${rollNote}.`
            : `${char.name} compiled contested border charters asserting rights to ${targetHolding.name}, held by ${target.name} ${rollNote}.`,
          primaryActorId: char.id,
          secondaryActorId: target.id,
          realmId: char.realmId,
        });
      } else {
        const exposed = applyPlotFailureConsequences('moderate');
        w.history.push({
          id: generateUniqueId('hist_plot_claim_fail'),
          year: w.currentYear,
          title: `Forged Claim Discredited`,
          category: 'Dynastic Drama',
          description: `Heralds exposed ${char.name}'s fabricated claim against ${target.name} as a clumsy forgery ${rollNote}${exposed ? ', bringing public censure upon the conspirator' : ''}.`,
          primaryActorId: char.id,
          secondaryActorId: target.id,
          realmId: char.realmId,
        });
      }
    } else if (isAbduct) {
      if (succeeded) {
        target.isImprisoned = true;
        w.history.push({
          id: generateUniqueId('hist_plot_abduct'),
          year: w.currentYear,
          title: `Abduction Plot: ${target.name} Seized`,
          category: 'Dynastic Drama',
          description: `Agents of ${char.name} ambushed and spirited away ${target.name} into secret captivity ${rollNote}.`,
          primaryActorId: char.id,
          secondaryActorId: target.id,
          realmId: target.realmId || char.realmId,
        });
      } else {
        const exposed = applyPlotFailureConsequences('severe');
        w.history.push({
          id: generateUniqueId('hist_plot_abduct_fail'),
          year: w.currentYear,
          title: exposed ? `Abduction Plot Exposed: ${char.name} Denounced` : `Abduction Attempt Foiled`,
          category: 'Dynastic Drama',
          description: `Bodyguards thwarted ${char.name}'s plot to abduct ${target.name} ${rollNote}${exposed ? ', exposing the conspiracy to royal justice' : ''}.`,
          primaryActorId: char.id,
          secondaryActorId: target.id,
          realmId: target.realmId || char.realmId,
        });
      }
    } else if (schemeKind.includes('seduc') || schemeKind.includes('romanc')) {
      const isSameSex = char.gender === target.gender;
      const cRealm = w.realms?.find((r) => r.id === char.realmId);
      const cRel = ReligionEngine.getCompiledReligion(w, char.religionId || cRealm?.religionId || cRealm?.religion);
      const compPolicy = cRel?.companionshipPolicy || 'discouraged';
      if (succeeded) {
        char.loverId = target.id;
        target.loverId = char.id;
        if (!target.opinions) target.opinions = {};
        target.opinions[char.id] = Math.min(100, (target.opinions[char.id] ?? 0) + 45);
        if (isSameSex) {
          char.darkSecret = `Maintains a discreet private bond with ${target.name}`;
          char.darkSecretRevealed = false;
          target.darkSecret = `Maintains a discreet private bond with ${char.name}`;
          target.darkSecretRevealed = false;
          if (compPolicy === 'prohibited' || compPolicy === 'discouraged') {
            char.prestige = Math.max(-100, (char.prestige || 0) - (compPolicy === 'prohibited' ? 18 : 6));
          }
        }
        w.history.push({
          id: generateUniqueId('hist_plot_seduce'),
          year: w.currentYear,
          title: isSameSex ? `Discreet Bond: ${char.name} & ${target.name}` : `Courtly Liaison: ${char.name} & ${target.name}`,
          category: 'Dynastic Drama',
          description: isSameSex
            ? `${char.name} and ${target.name} formed a quiet, discreet attachment ${rollNote}${compPolicy === 'prohibited' ? ', risking severe censure under orthodox law' : compPolicy === 'recognized' ? ', warmly accepted among peers' : ', kept carefully behind palace curtains'}.`
            : `${char.name}'s quiet courtship won the affection of ${target.name} ${rollNote}, stirring whispers in the royal court.`,
          primaryActorId: char.id,
          secondaryActorId: target.id,
          realmId: char.realmId,
        });
      } else if (roll.tier === 'critical_failure') {
        if (!target.opinions) target.opinions = {};
        target.opinions[char.id] = Math.max(-100, (target.opinions[char.id] ?? 0) - (isSameSex && compPolicy === 'prohibited' ? 50 : 35));
        char.prestige = Math.max(0, (char.prestige || 0) - (isSameSex && compPolicy === 'prohibited' ? 45 : 30));
      }
    } else if (isSway) {
      if (!target.opinions) target.opinions = {};
      target.opinions[char.id] = Math.min(100, (target.opinions[char.id] ?? 0) + (succeeded ? 35 : 8));
      if (roll.tier === 'success' || roll.tier === 'critical_success') {
        char.friendId = target.id;
        target.friendId = char.id;
      }
      w.history.push({
        id: generateUniqueId('hist_plot_sway'),
        year: w.currentYear,
        title: `Diplomatic Sway: ${char.name} Courts ${target.name}`,
        category: 'Diplomacy',
        description: `${char.name} cultivated goodwill with ${target.name} ${rollNote}${succeeded ? ', strengthening courtly rapport' : ''}.`,
        primaryActorId: char.id,
        secondaryActorId: target.id,
        realmId: char.realmId,
      });
    } else if (isInfiltrate) {
      if (succeeded) {
        if (!char.infiltratedRealmIds) char.infiltratedRealmIds = [];
        if (target.realmId && !char.infiltratedRealmIds.includes(target.realmId)) {
          char.infiltratedRealmIds.push(target.realmId);
        }
        char.spyNetworkStrength = Math.min(100, (char.spyNetworkStrength || 15) + 22);
        if (target.darkSecret && target.darkSecret !== 'None' && !target.darkSecretRevealed) {
          if (!char.knownCharacterSecrets) char.knownCharacterSecrets = [];
          if (!char.knownCharacterSecrets.some((s) => s.targetId === target.id)) {
            char.knownCharacterSecrets.push({
              targetId: target.id,
              targetName: target.name,
              secret: target.darkSecret,
              discoveredYear: w.currentYear,
              severity: 'Crime',
            });
          }
        }
        w.history.push({
          id: generateUniqueId('hist_plot_spyring'),
          year: w.currentYear,
          title: `Spy Ring Planted in ${target.name}'s Court`,
          category: 'Dynastic Drama',
          description: `Cipher-runners loyal to ${char.name} bribed scribes and chamberlains at ${target.name}'s court ${rollNote}, opening a covert informant ring.`,
          primaryActorId: char.id,
          secondaryActorId: target.id,
          realmId: target.realmId || char.realmId,
        });
      } else {
        applyPlotFailureConsequences('moderate');
        w.history.push({
          id: generateUniqueId('hist_plot_spyring_fail'),
          year: w.currentYear,
          title: `Informants Expelled from ${target.name}'s Court`,
          category: 'Dynastic Drama',
          description: `Stewards uncovered ${char.name}'s attempted spy ring targeting ${target.name} ${rollNote} and burned the cipher-books.`,
          primaryActorId: char.id,
          secondaryActorId: target.id,
          realmId: target.realmId || char.realmId,
        });
      }
    } else if (isScandal) {
      if (succeeded) {
        const fabSecret = `Circulated rumor accuses ${target.name} of selling court dispatches and defying orthodox oaths`;
        target.prestige = Math.max(-100, (target.prestige || 100) - 85);
        target.piety = Math.max(0, (target.piety || 50) - 35);
        if (!target.knownSecrets) target.knownSecrets = [];
        if (!target.knownSecrets.includes(fabSecret)) target.knownSecrets.push(fabSecret);
        if (!char.knownCharacterSecrets) char.knownCharacterSecrets = [];
        char.knownCharacterSecrets.push({
          targetId: target.id,
          targetName: target.name,
          secret: fabSecret,
          discoveredYear: w.currentYear,
          severity: 'Scandal',
          isFabricated: true,
        });
        w.history.push({
          id: generateUniqueId('hist_plot_scandal'),
          year: w.currentYear,
          title: `Fabricated Scandal Ruins ${target.name}'s Name`,
          category: 'Dynastic Drama',
          description: `Forged broadsheets sponsored by ${char.name} tarnished ${target.name} before the realm ${rollNote}: "${fabSecret}."`,
          primaryActorId: char.id,
          secondaryActorId: target.id,
          realmId: target.realmId || char.realmId,
        });
      } else {
        applyPlotFailureConsequences('moderate');
        w.history.push({
          id: generateUniqueId('hist_plot_scandal_fail'),
          year: w.currentYear,
          title: `Slander Campaign Backfires on ${char.name}`,
          category: 'Dynastic Drama',
          description: `Royal clerks traced forged scandal pamphlets against ${target.name} directly to ${char.name}'s scribes ${rollNote}.`,
          primaryActorId: char.id,
          secondaryActorId: target.id,
          realmId: char.realmId,
        });
      }
    } else if (isCounterSpy) {
      char.counterEspionageActive = true;
      char.spyNetworkStrength = Math.min(100, (char.spyNetworkStrength || 15) + 12);
      let caughtCount = 0;
      for (const rival of idx.livingByRealm.get(char.realmId) || []) {
        if (rival.id === char.id) continue;
        if (rival.infiltratedRealmIds?.includes(char.realmId)) {
          rival.infiltratedRealmIds = rival.infiltratedRealmIds.filter((rid) => rid !== char.realmId);
          caughtCount += 1;
        }
        if (rival.activeScheme && rival.activeScheme.targetId === char.id) {
          rival.activeScheme = undefined;
          caughtCount += 1;
        }
      }
      w.history.push({
        id: generateUniqueId('hist_plot_counterspy'),
        year: w.currentYear,
        title: `Counter-Espionage Sweep by ${char.name}`,
        category: 'Dynastic Drama',
        description: `${char.name} tightened cipher controls and purged double-agents ${rollNote}${caughtCount > 0 ? `, rolling up ${caughtCount} hostile operation(s)` : ', deterring courtly espionage'}.`,
        primaryActorId: char.id,
        realmId: char.realmId,
      });
    } else {
      if (succeeded) {
        const targetRealmObj = w.realms?.find((r) => r.id === target.realmId);
        const isSovereignTarget = target.role === 'Monarch' || target.role === 'Crown Heir' || target.titleTier === 'Duke';
        const realmBackstop = isSovereignTarget ? (targetRealmObj?.treasury || 0) * 0.06 : 0;
        const liquidBase = Math.max(target.treasury || 0, realmBackstop);
        const rawCut = Math.round(liquidBase * (isSovereignTarget ? 0.05 : 0.08));
        const maxCap = isSovereignTarget ? 450 : 160;
        const extracted = Math.max(25, Math.min(maxCap, rawCut));
        const paidPersonal = Math.min(Math.max(0, target.treasury || 0), extracted);
        target.treasury = Math.max(0, Math.round(((target.treasury || 0) - paidPersonal) * 10) / 10);
        char.treasury = Math.round(((char.treasury || 0) + paidPersonal) * 10) / 10;
        char.prestige = (char.prestige || 100) + 45;
        if (scheme.secretLeveraged && char.knownCharacterSecrets) {
          const rec = char.knownCharacterSecrets.find((s) => s.targetId === target.id && s.secret === scheme.secretLeveraged);
          if (rec) rec.usedForBlackmail = true;
        }
        if (target.opinions) {
          target.opinions[char.id] = Math.max(-100, (target.opinions[char.id] ?? 0) - 35);
        }
        let favorNote = '';
        if (isBlackmail) {
          // Enforce concrete political favors alongside hush-gold
          if (target.activeScheme && target.activeScheme.targetId === char.id) {
            target.activeScheme = undefined;
            favorNote = ' and forced them to abandon a rival conspiracy';
          } else if (target.rivalId === char.id && worldRand(w, 'scheme_blackmail', char.id, 'truce') < 0.5) {
            target.rivalId = undefined;
            favorNote = ' and forced a tense public truce';
          } else {
            if (!char.hooksHeld) char.hooksHeld = [];
            if (!target.hooksOnMe) target.hooksOnMe = [];
            if (!char.hooksHeld.some((h) => h.targetId === target.id)) {
              const favorHook = {
                targetId: target.id,
                targetName: target.name,
                holderId: char.id,
                holderName: char.name,
                type: 'Strong' as const,
                reason: scheme.secretLeveraged || 'Blackmail Leverage',
              };
              char.hooksHeld.push(favorHook);
              target.hooksOnMe.push(favorHook);
              favorNote = ' and secured a binding council favor';
            }
          }
          // Victim may still snap and turn hostile after extortion
          if (!favorNote.includes('truce') && worldRand(w, 'scheme_blackmail', char.id, 'backlash') < 0.28) {
            target.rivalId = char.id;
          }
        }
        if (!isBlackmail && target.darkSecret && target.darkSecret !== 'None' && !target.darkSecretRevealed) {
          target.darkSecretRevealed = true;
          if (!target.knownSecrets) target.knownSecrets = [];
          if (!target.knownSecrets.includes(target.darkSecret)) target.knownSecrets.push(target.darkSecret);
        }
        const alliesTag = livingAlliesCount > 0 ? ` (aided by ${livingAlliesCount} co-conspirator${livingAlliesCount === 1 ? '' : 's'})` : '';
        w.history.push({
          id: generateUniqueId('hist_plot_scheme'),
          year: w.currentYear,
          title: isBlackmail ? `Blackmail Paid: ${target.name} Extorted` : `Scheme Concluded: ${scheme.type}`,
          category: 'Dynastic Drama',
          description: `${char.name} successfully executed a ${scheme.type} plot against ${target.name}${alliesTag} (${scheme.motive}) ${rollNote}, extracting ${extracted}g${favorNote}.`,
          primaryActorId: char.id,
          secondaryActorId: target.id,
          realmId: char.realmId,
        });
      } else {
        const exposed = applyPlotFailureConsequences('moderate');
        w.history.push({
          id: generateUniqueId('hist_plot_scheme_fail'),
          year: w.currentYear,
          title: `Scheme Uncovered: ${scheme.type}`,
          category: 'Dynastic Drama',
          description: `${char.name}'s ${scheme.type} conspiracy against ${target.name} was uncovered before bearing fruit ${rollNote}${exposed ? ', costing prestige and courtly trust' : ''}.`,
          primaryActorId: char.id,
          secondaryActorId: target.id,
          realmId: char.realmId,
        });
      }
    }

    if (isPoisonBanquet && succeeded) {
      w.history.push({
        id: generateUniqueId('hist_poison_banquet'),
        year: w.currentYear,
        title: `Poisoned Banquet at ${target.name}'s Table`,
        category: 'Assassination',
        description: `Whispered terror swept the halls after poisoned wine felled ${target.name} during a feast orchestrated behind ${char.name}'s shadows.`,
        primaryActorId: char.id,
        secondaryActorId: target.id,
        realmId: target.realmId || char.realmId,
      });
    }

    recordBehaviorChannel(
      char,
      isSway ? 'conciliatory' : isMurder || isAbduct ? 'aggressive' : 'extractive',
      Boolean(scheme.isCovert),
      w
    );
    const plotTick = (w.currentYear || 1042) * 12 + (w.month || 1);
    applyEventAppraisal(
      char,
      {
        tick: plotTick,
        valence: succeeded ? 0.65 : -0.75,
        agency: 0.9,
        expectancyViolation: succeeded ? 0.35 : 0.7,
        isReward: succeeded,
        isThreat: !succeeded,
        isLoss: !succeeded,
      },
      w
    );
    if (target.isAlive) {
      applyEventAppraisal(
        target,
        {
          tick: plotTick,
          valence: isSway ? 0.55 : -0.85,
          agency: -0.6,
          expectancyViolation: 0.8,
          isThreat: !isSway,
          isReward: isSway,
        },
        w
      );
    }

    char.activeScheme = undefined;
  }
}