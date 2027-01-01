import { WorldState, Burg, BurgDemographics } from '../types/world';
import { getDepthFlag, recordShadowDisagreement, worldRand } from './proceduralDepthCore';
import { appendToLedger } from './canonicalLedgerEngine';
import { pickRegisterForRealm, renderGrammarLine } from './narrative/proseGrammarEngine';
import { updateBurgFoodSecurity, isFamineGrainPrice } from './economyEngine';
import { generateUniqueId } from './v17GrandStrategyEngine';
import { ReligionEngine } from './religion/religionEngine';
import { CultureEngine } from './culture/cultureEngine';
import { computeBiomeClimateHabitability, getBurgMiningSummary } from './miningEngine';
import { computeSettlementEconomicProfile } from './settlementDevelopmentEngine';
import { hasBurgTech } from './techEngine';
import { getRealmEffectiveMasteries } from './lifestyleEngine';
import {
  stepPendingRipplesMonthly,
  stepSettlementLaborAndNeeds,
} from './consequenceDensityEngine';

// ============================================================================
// ECOLOGICAL CARRYING CAPACITY & NATURAL DEMOGRAPHIC DYNAMICS
// ============================================================================

export class CarryingCapacityEngine {
  /**
   * Calculates a settlement's maximum sustainable population capacity (in actual citizens)
   * based on tier, geography, hydrology, civic development, and infrastructure.
   */
  static calculateBurgCapacity(burg: Burg, w: WorldState): number {
    const ci = burg.cellIndex ?? -1;
    const directCell = ci >= 0 ? w.cells?.[ci] : undefined;
    const cell = (directCell && directCell.index === ci ? directCell : w.cells?.find((c) => c.index === ci)) || w.cells?.[0];

    let baseCap =
      burg.type === 'Royal Metropolis' ? 165000 :
      burg.type === 'Capital Citadel' ? 115000 :
      burg.type === 'Trade Port' ? 68000 :
      burg.type === 'Market Town' ? 36000 :
      burg.type === 'Fishing Port' ? 13000 :
      burg.type === 'Border Fortress' ? 12500 :
      burg.type === 'Ancient Sanctuary' ? 8500 :
      burg.type === 'Farming Village' ? 7800 :
      burg.type === 'Mountain Hamlet' ? 4400 : 8500;

    if (cell) {
      if (cell.moisture > 0.45) baseCap *= 1 + (cell.moisture - 0.45) * 0.35;
      else if (cell.moisture < 0.25) baseCap *= 0.80;
      if (cell.isCoast) baseCap *= 1.14;
      if (cell.isRiver) baseCap *= 1.18;
      if (cell.elevation > 0.60) baseCap *= Math.max(0.55, 1.0 - (cell.elevation - 0.60) * 1.1);
    }

    // Civic Development, Devastation & Bespoke Infrastructure (aqueducts, sanitation, cisterns, granaries)
    const econProfile = computeSettlementEconomicProfile(burg);
    baseCap *= econProfile.carryingCapMult;

    // Trade Route Connectivity lifts sustainable urban food supply (amplified by harbors/bourses)
    const routeCount = burg.connectedRouteCount || 1;
    // Infrastructure can only carry the people who exist to work it. Without this,
    // K grows with tiers/routes while population falls, and (1 - P/K) never brakes.
    const staffedRatio = Math.min(
      1,
      (burg.population || 0) / Math.max(1, burg.rollingPeakPop10Yr || burg.population || 1)
    );
    baseCap += Math.min(
      18000,
      Math.round(routeCount * 1250 * Math.min(1.5, econProfile.tradeVolumeMult) * staffedRatio)
    );

    // Bespoke Slot Carrying Capacity Expansions (falls back to legacy buildings scan if uninitialized)
    if (econProfile.maintenance.carryingCapBonus > 0) {
      baseCap += econProfile.maintenance.carryingCapBonus;
    } else {
      const buildings = burg.buildings || [];
      for (const bId of buildings) {
        const lower = bId.toLowerCase();
        if (lower.includes('mill') || lower.includes('silo') || lower.includes('granary')) {
          const tier = lower.includes('_2') || lower.includes('imperial') || lower.includes('wind') ? 2 : 1;
          baseCap += tier * 3800;
        } else if (lower.includes('wall') || lower.includes('curtain')) {
          baseCap += 1400;
        } else if (lower.includes('keep') || lower.includes('citadel')) {
          baseCap += 1800;
        } else if (lower.includes('guild') || lower.includes('bourse')) {
          baseCap += 2400;
        }
      }
    }
    const weatherHarvestMod = (w.activeWeatherMod?.harvestMult ?? 1.0) * (w.climateEpoch?.harvestMult ?? 1.0);
    baseCap *= Math.max(0.75, Math.min(1.15, 0.72 + weatherHarvestMod * 0.28));
    if ((w.activeWeather?.frozenSeaLanes || w.climateEpoch?.frozenSeaLanes) && cell?.isCoast) {
      baseCap *= 0.92;
    }
    if (burg.isCapital) {
      baseCap *= 1.12;
    }

    const realm = w.realms?.find((r) => r.id === burg.stateId);
    const rel = ReligionEngine.getCompiledReligion(w, realm?.religionId || realm?.religion);
    const cult = CultureEngine.getCompiledCulture(w, burg.cultureId || burg.culture || realm?.cultureId || realm?.culture);
    const heldRelicsCount = (w.sacredRelics || []).filter((sr) => sr.holderBurgId === burg.id).length;
    const relicUrbanPull = heldRelicsCount > 0 ? 1 + Math.min(0.08, heldRelicsCount * 0.04) : 1.0;
    baseCap *= (rel?.carryingCapMult ?? 1.0) * (cult?.carryingCapMult ?? 1.0) * relicUrbanPull;

    const habitability = computeBiomeClimateHabitability(cell, (burg.x || 1) * 31 + (burg.y || 1) * 17);
    const mineSummary = getBurgMiningSummary(burg);
    baseCap *= habitability.capMultiplier * mineSummary.carryingCapMult;

    if (hasBurgTech(burg, 'heavy_moldboard_plow')) baseCap *= 1.12;
    if (
      hasBurgTech(burg, 'polder_drainage') &&
      (cell?.isRiver || cell?.isCoast || cell?.biome === 'Misty Wetland')
    ) {
      baseCap *= 1.25;
    }
    if (hasBurgTech(burg, 'guild_charter_universities')) baseCap *= 1.12;
    const realmEff = realm ? getRealmEffectiveMasteries(realm, w) : null;
    const capBonus =
      (realmEff?.has('polder_and_granary_warden') ? 0.1 * realmEff.strength('polder_and_granary_warden') : 0) +
      (realmEff?.has('royal_estate_surveyor') ? 0.12 * realmEff.strength('royal_estate_surveyor') : 0) +
      (realmEff?.has('grand_chirurgeon_warden') ? 0.08 * realmEff.strength('grand_chirurgeon_warden') : 0);
    if (capBonus > 0) baseCap *= 1 + capBonus;

    return Math.max(900, Math.round(baseCap));
  }

  /**
   * Computes authentic medieval social estate & occupational composition for a settlement.
   */
  static computeBurgDemographics(
    burg: Burg,
    annualGrowthRatePct: number,
    w?: WorldState
  ): BurgDemographics {
    const pop = Math.max(100, burg.population || 1500);
    const dev = burg.developmentLevel || 30;
    const buildings = burg.buildings || [];

    const hasCathedral = burg.isHolySite || buildings.some((b) => b.toLowerCase().includes('wonder') || b.toLowerCase().includes('cathedral'));
    const hasGuild = buildings.some((b) => b.toLowerCase().includes('guild') || b.toLowerCase().includes('bourse'));

    // Base shares by settlement role (medieval continental target: ~78-82% peasantry, 14-18% artisans, 2-3% clergy, 1.2-1.8% garrisons)
    let artisanShare = 0.06;
    let clergyShare = 0.014;
    let urbanSharePct = 12;

    if (burg.type === 'Capital Citadel') {
      artisanShare = 0.16 + (dev / 100) * 0.04;
      clergyShare = 0.030;
      urbanSharePct = 56;
    } else if (burg.type === 'Royal Metropolis') {
      artisanShare = 0.17 + (dev / 100) * 0.04;
      clergyShare = 0.028;
      urbanSharePct = 54;
    } else if (burg.type === 'Trade Port') {
      artisanShare = 0.19 + (dev / 100) * 0.04;
      clergyShare = 0.022;
      urbanSharePct = 58;
    } else if (burg.type === 'Market Town') {
      artisanShare = 0.13 + (dev / 100) * 0.03;
      clergyShare = 0.022;
      urbanSharePct = 40;
    } else if (burg.type === 'Ancient Sanctuary') {
      artisanShare = 0.08;
      clergyShare = 0.09;
      urbanSharePct = 26;
    } else if (burg.type === 'Border Fortress') {
      artisanShare = 0.07;
      clergyShare = 0.016;
      urbanSharePct = 20;
    } else if (burg.type === 'Fishing Port') {
      artisanShare = 0.09;
      clergyShare = 0.016;
      urbanSharePct = 20;
    } else if (burg.type === 'Farming Village') {
      artisanShare = 0.05;
      clergyShare = 0.012;
      urbanSharePct = 10;
    } else if (burg.type === 'Mountain Hamlet') {
      artisanShare = 0.05;
      clergyShare = 0.012;
      urbanSharePct = 11;
    }

    const econProfile = computeSettlementEconomicProfile(burg);
    const artisanDevLift = Math.max(-0.01, Math.min(0.03, (econProfile.artisanOutputMult - 1.0) * 0.025));
    artisanShare = Math.max(0.04, Math.min(0.32, artisanShare + artisanDevLift));
    if (hasGuild) artisanShare += 0.015;
    if (hasCathedral) clergyShare += 0.008;

    if (w) {
      const realm = w.realms?.find((r) => r.id === burg.stateId);
      const rel = ReligionEngine.getCompiledReligion(w, realm?.religionId || realm?.religion);
      if (rel?.clericalShareBonus) {
        clergyShare = Math.max(0.008, Math.min(0.16, clergyShare + rel.clericalShareBonus * 0.3));
      }
    }

    // Soldiery derived from garrison + watch, capped realistically relative to settlement pop
    const rawGarrison = burg.garrisonCount
      ? Math.max(Math.round(pop * 0.012), Math.min(burg.garrisonCount, Math.round(pop * 0.024)))
      : Math.round(pop * 0.014);
    const soldiery = Math.min(Math.round(pop * 0.08), Math.max(8, rawGarrison));
    const clergy = Math.max(2, Math.round(pop * clergyShare));
    const minPeasantReserve = Math.round(pop * (burg.type === 'Farming Village' || burg.type === 'Mountain Hamlet' ? 0.88 : 0.62));
    const artisans = Math.max(8, Math.round(Math.min(Math.max(0, pop - soldiery - clergy - minPeasantReserve), pop * artisanShare)));
    const peasantry = Math.max(20, pop - soldiery - clergy - artisans);

    const urbanDevLift = Math.round(Math.max(-4, Math.min(8, (dev - 30) * 0.10)));
    return {
      peasantry,
      artisans,
      clergy,
      soldiery,
      urbanSharePct: Math.min(72, Math.max(8, Math.round(urbanSharePct + urbanDevLift + (hasGuild ? 3 : 0)))),
      annualGrowthRatePct: Math.round(annualGrowthRatePct * 100) / 100,
    };
  }

  static getUrbanPopulationFloor(burg: Burg): number {
    if ((burg.devastation || 0) >= 60) return 500;
    if (burg.isCapital || burg.type === 'Capital Citadel') return 3500;
    if (burg.type === 'Royal Metropolis' || burg.type === 'Trade Port' || burg.type === 'Market Town') {
      return 1200;
    }
    return 120;
  }

  static syncSettlementTierAndType(b: Burg, w: WorldState): void {
    const pop = Math.max(0, b.population || 0);
    const dev = b.developmentLevel || 20;
    const cell = b.cellIndex !== undefined ? w.cells?.[b.cellIndex] : undefined;
    const isCoastal = Boolean(
      b.type === 'Trade Port' ||
        b.type === 'Fishing Port' ||
        b.tier === 'port' ||
        b.settlementSite === 'Estuary Harbor' ||
        cell?.isCoast
    );

    if (b.isCapital) {
      if (pop >= 28000 && dev >= 65) {
        b.type = 'Royal Metropolis';
        b.tier = 'metropolis';
      } else if (b.type === 'Royal Metropolis') {
        b.tier = 'metropolis';
      } else if (b.type === 'Trade Port') {
        b.tier = 'port';
      } else if (b.type === 'Market Town') {
        b.tier = 'town';
      } else if (b.type === 'Border Fortress') {
        b.tier = 'citadel';
      } else {
        b.type = 'Capital Citadel';
        b.tier = 'citadel';
      }
      return;
    }

    // Preserve explicit fortress or sanctuary designations unless they swell into a full metropolis
    if (b.type === 'Border Fortress') {
      b.tier = 'citadel';
      if (pop >= 28000 && dev >= 65) {
        b.type = 'Royal Metropolis';
        b.tier = 'metropolis';
      }
      return;
    }
    if (b.type === 'Ancient Sanctuary') {
      b.tier = pop >= 24000 ? 'metropolis' : 'town';
      if (pop >= 28000 && dev >= 65) {
        b.type = 'Royal Metropolis';
        b.tier = 'metropolis';
      }
      return;
    }

    // Hysteresis guard: never demote established urban tiers on minor monthly pop dips
    // (organic multi-year decay demotion is handled conservatively by advanceSettlementDevelopmentYear)
    if (b.type === 'Royal Metropolis') {
      b.tier = 'metropolis';
      return;
    }
    if (b.type === 'Capital Citadel') {
      b.tier = 'citadel';
      return;
    }
    if (b.type === 'Trade Port') {
      b.tier = 'port';
      return;
    }
    if (b.type === 'Market Town') {
      b.tier = 'town';
      return;
    }

    if (b.type === 'Fishing Port') {
      b.tier = 'port';
      return;
    }
    if (b.type === 'Farming Village') {
      b.tier = 'village';
      return;
    }
    if (b.type === 'Mountain Hamlet') {
      b.tier = 'hamlet';
      return;
    }

    // Fallback for legacy or untyped burgs
    if (pop >= 24000) {
      b.type = 'Royal Metropolis';
      b.tier = 'metropolis';
    } else if (pop >= 6000) {
      b.type = isCoastal ? 'Trade Port' : 'Market Town';
      b.tier = isCoastal ? 'port' : 'town';
    } else {
      b.type = isCoastal ? 'Fishing Port' : 'Farming Village';
      b.tier = isCoastal ? 'port' : 'village';
    }
  }

  /**
   * Evaluates carrying capacity, overcrowding ratios, food security, and natural
   * demographic composition across all settlements.
   */
  static updateAllBurgs(
    w: WorldState,
    applyDemographicTick: boolean = true,
    options?: { staggerMod?: number; staggerSlot?: number; monthsDelta?: number; sharedIdx?: { countyById?: Map<string, any>; charById?: Map<string, any> } }
  ): void {
    if (!w.burgs) return;
    const staggerMod = Math.max(1, options?.staggerMod || 1);
    const staggerSlot = staggerMod > 1 ? ((options?.staggerSlot ?? (w.month || 1)) % staggerMod + staggerMod) % staggerMod : 0;
    const stepMonths = Math.max(1, options?.monthsDelta ?? staggerMod);
    const countyById = options?.sharedIdx?.countyById || new Map((w.counties || []).map((c) => [c.id, c]));
    const charById = options?.sharedIdx?.charById || new Map((w.characters || []).map((c) => [c.id, c]));

    for (let bi = 0; bi < w.burgs.length; bi++) {
      if (staggerMod > 1 && bi % staggerMod !== staggerSlot) continue;
      const b = w.burgs[bi];
      const cap = CarryingCapacityEngine.calculateBurgCapacity(b, w);
      b.carryingCapacity = cap;

      const popFloor = CarryingCapacityEngine.getUrbanPopulationFloor(b);
      const currentPop = Math.max(popFloor, b.population || 1500);
      if (applyDemographicTick && (b.population || 0) < popFloor) {
        b.population = popFloor;
      }
      b.overcrowdingRatio = Math.round((currentPop / Math.max(1, cap)) * 100) / 100;

      const bMarket = w.economy?.burgMarkets?.[b.id];
      if (bMarket) {
        updateBurgFoodSecurity(bMarket, b);

        const grain = bMarket.markets['Grain'];
        const livestock = bMarket.markets['Livestock'];
        const fish = bMarket.markets['Dried Fish'];
        const totalStock = (grain?.stockpile || 0) + (livestock?.stockpile || 0) + (fish?.stockpile || 0) * 0.6;
        const monthlyDemand =
          (grain?.monthlyConsumption || 0) + (livestock?.monthlyConsumption || 0) + (fish?.monthlyConsumption || 0) * 0.6 || 12;

        b.foodSurplus = Math.round((totalStock - monthlyDemand * 2) * 10) / 10;
      }

      const annualGrowthPct = CarryingCapacityEngine.processFamineAndOvercrowding(
        b,
        w,
        applyDemographicTick,
        countyById,
        charById,
        stepMonths
      );
      CarryingCapacityEngine.syncSettlementTierAndType(b, w);
      b.demographics = CarryingCapacityEngine.computeBurgDemographics(b, annualGrowthPct, w);
    }

    if (applyDemographicTick && staggerSlot === 0) {
      stepPendingRipplesMonthly(w);
    }

    // Automatic Capital Relocation if an official capital collapses (< 2,000 souls) while a loyal metropolis (> 20,000) thrives
    if (applyDemographicTick && w.realms && w.realms.length > 0) {
      for (const realm of w.realms) {
        const cap =
          w.burgs.find((b) => b.id === realm.capitalBurgId && b.stateId === realm.id) ||
          w.burgs.find((b) => b.stateId === realm.id && b.isCapital);
        if (!cap || (cap.population || 0) >= 2000) continue;

        const thrivingCities = w.burgs
          .filter(
            (b) =>
              b.stateId === realm.id &&
              b.id !== cap.id &&
              (b.population || 0) >= 20000 &&
              !(w.activeSieges || []).some((s) => s.holdingId === b.id)
          )
          .sort((a, b) => (b.population || 0) - (a.population || 0));

        const newCap = thrivingCities[0];
        if (!newCap) continue;

        cap.isCapital = false;
        newCap.isCapital = true;
        realm.capitalBurgId = newCap.id;
        newCap.population = Math.max(3500, newCap.population || 20000);
        CarryingCapacityEngine.syncSettlementTierAndType(cap, w);
        CarryingCapacityEngine.syncSettlementTierAndType(newCap, w);
        if (realm.rulerId) {
          newCap.ownerId = realm.rulerId;
          const newCapHolding = (w.holdings || []).find(
            (h) => h.id === newCap.id || h.id === `holding_${newCap.id}`
          );
          if (newCapHolding) newCapHolding.ownerId = realm.rulerId;
          const monarch = charById.get(realm.rulerId);
          if (monarch) {
            if (monarch.title) newCap.rulerTitle = monarch.title;
            monarch.countyId = newCap.countyId || monarch.countyId;
            monarch.provinceId = newCap.countyId || monarch.provinceId;
            monarch.homeBurgId = newCap.id;
          }
        }
        appendToLedger(w, {
          id: generateUniqueId('hist_cap_reloc'),
          year: w.currentYear,
          month: w.month || 1,
          title: `Seat of ${realm.name} Relocated to ${newCap.name}`,
          category: 'Diplomacy',
          description: `With the old capital ${cap.name} hollowed to ${Math.round(cap.population || 0).toLocaleString()} souls, the Crown moved its royal chancery and seat of rule to the thriving city of ${newCap.name} (${Math.round(newCap.population || 0).toLocaleString()} citizens).`,
          realmId: realm.id,
          primaryActorId: realm.rulerId,
          sourceSystem: 'carrying_capacity',
          severity: 'major',
        });
      }
    }
  }

  /**
   * Applies continuous Verhulst logistic population growth, Malthusian overcrowding pressure,
   * seasonal/famine mortality, epidemic attrition, and siege casualties.
   * Returns the annualized demographic growth rate percentage.
   */
  static processFamineAndOvercrowding(
    b: Burg,
    w: WorldState,
    applyDemographicTick: boolean = true,
    countyById?: Map<string, any>,
    charById?: Map<string, any>,
    monthsDelta: number = 1
  ): number {
    // riotCooldownMonths is decremented once per month in v17GrandStrategyEngine to avoid double-ticking.
    const stepMonths = Math.max(1, monthsDelta);

    // A. Chronic Famine & Bread Riots (requires confirmed grain scarcity/inflation, resets on riot, decays rapidly when fed)
    const bGrain = w.economy?.burgMarkets?.[b.id]?.markets?.['Grain'];
    const grainStressed = !bGrain || isFamineGrainPrice(bGrain.currentPrice) || bGrain.stockpile <= 5;
    if (b.foodSecurity === 'FAMINE' && b.isStarving && grainStressed) {
      b.starvingMonths = (b.starvingMonths || 0) + stepMonths;
      const solLow = (b.standardOfLiving ?? 0.65) < 0.72;
      const cooldownClear = (b.riotCooldownMonths || 0) <= 0;
      const riotChance = 1 - Math.pow(1 - 0.28, stepMonths);

      if (applyDemographicTick && cooldownClear && solLow && b.starvingMonths >= 3 && worldRand(w, 'famine_riot', b.id, 'trigger') < riotChance) {
        const owner = b.ownerId ? (charById ? charById.get(b.ownerId) : w.characters?.find((c) => c.id === b.ownerId)) : undefined;
        if (owner) {
          owner.stress = Math.min(300, (owner.stress || 0) + 20);
          owner.prestige = Math.max(0, (owner.prestige || 100) - 25);
          owner.dread = Math.min(100, (owner.dread || 0) + 8);
        }

        b.developmentLevel = Math.max(5, (b.developmentLevel || 30) - 2);
        b.riotCooldownMonths = 24;
        const priorMonths = b.starvingMonths;
        b.starvingMonths = 0;

        appendToLedger(w, {
          id: generateUniqueId('hist_famine_riot'),
          year: w.currentYear,
          month: w.month || 1,
          title: `Bread Riots in ${b.name}`,
          category: 'Great Cataclysm',
          description: `Desperate commoners in ${b.name} broke open municipal granaries after ${priorMonths} months of starvation${bGrain ? ` (Grain: ${bGrain.currentPrice.toFixed(1)}g)` : ''}. Banners were torn down and trade was paralyzed.`,
          primaryActorId: owner?.id,
          realmId: b.stateId,
          rootCauseTag: 'scarcity',
          sourceSystem: 'carrying_capacity',
          severity: 'notable',
        });
      }
    } else if (b.starvingMonths && b.starvingMonths > 0) {
      b.starvingMonths = Math.max(0, b.starvingMonths - 3 * stepMonths);
    }

    // B. Continuous Verhulst Logistic Demographic Model
    const popFloor = CarryingCapacityEngine.getUrbanPopulationFloor(b);
    const currentPop = Math.max(popFloor, b.population || 1500);
    const cap = Math.max(500, b.carryingCapacity || currentPop * 1.25);
    const loadRatio = currentPop / cap; // P / K
    const dev = b.developmentLevel || 30;
    const season = w.currentSeason || 'Summer';

    const realm = w.realms?.find((r) => r.id === b.stateId);
    const county = countyById ? countyById.get(b.countyId) : w.counties?.find((c) => c.id === b.countyId);
    const rel = ReligionEngine.getCompiledReligion(w, realm?.religionId || realm?.religion);
    const burgRelProfile = ReligionEngine.getCompiledReligion(
      w,
      b.religionId || county?.religionId || county?.religion || realm?.religionId || realm?.religion
    );
    const burgCult = CultureEngine.getCompiledCulture(
      w,
      b.cultureId || b.culture || county?.cultureId || county?.culture || realm?.cultureId || realm?.culture
    );
    const realmCult = CultureEngine.getCompiledCulture(w, realm?.cultureId || realm?.culture);
    const combinedLaws = ReligionEngine.resolveReligiousSocialLaws(
      w,
      realm?.religionId || realm?.religion,
      CultureEngine.toLawOverrides(burgCult || realmCult)
    );

    // Cultural-Religious Unrest Floor (syncretism, foreign culture/faith, bonded labor, law friction)
    const isForeignReligion = Boolean(rel && burgRelProfile && rel.id !== burgRelProfile.id);
    const syncretismLevel = rel?.syncretismLevel ?? 0;
    const foreignFaithFloor = isForeignReligion
      ? (syncretismLevel >= 2 ? 0 : syncretismLevel === 1 ? 3 : 7)
      : 0;
    const isForeignCulture = Boolean(burgCult && realmCult && burgCult.id !== realmCult.id);
    const foreignCultureFloor = isForeignCulture
      ? Math.max(0, 5 + (burgCult?.unrestOffset || 0))
      : 0;
    const bondedLaborFloor = combinedLaws.laborPolicy === 'bonded_labor' ? 4 : 0;
    const frictionFloor = combinedLaws.culturalReligiousFriction || 0;
    const culturalRelOffset = Math.max(0, (rel?.unrestOffset || 0) + (burgCult?.unrestOffset || 0));
    const heresyFloor = b.hasHeresy ? 4 : 0;
    const computedUnrestFloor = Math.min(
      28,
      Math.max(0, foreignFaithFloor + foreignCultureFloor + bondedLaborFloor + frictionFloor + culturalRelOffset + heresyFloor)
    );
    b.unrestFloor = computedUnrestFloor;
    if (applyDemographicTick) {
      b.unrest = Math.max(computedUnrestFloor, b.unrest || 0);
    }

    // Environmental & trade vitality (slightly faster peaceful growth & recovery)
    const tradePull = Math.min(0.00055, ((b.connectedRouteCount || 1) - 1) * 0.00013);
    const fertilityModifier = (rel?.fertilityMult ?? 1.0) * (burgCult?.fertilityMult ?? 1.0);
    const devVitality = (0.00072 + (dev / 100) * 0.00072 + tradePull) * fertilityModifier; // ~0.9% - 2.2% baseline annual potential
    const weatherMod = (w.activeWeatherMod?.harvestMult ?? 1.0) * (w.climateEpoch?.harvestMult ?? 1.0);
    const seasonalFactor = (season === 'Winter' ? 0.72 : season === 'Autumn' ? 1.15 : 1.0) * Math.max(0.6, weatherMod);

    let monthlyDeltaRate = 0;
    let growthRateComponent = 0;
    let famineRateComponent = 0;
    let ruinRateComponent = 0;
    let plagueRateComponent = 0;
    let warRateComponent = 0;
    if (b.foodSecurity === 'FAMINE' || b.isStarving) {
      // Acute starvation mortality (serious ~4%–10% annualized loss, not ~30% extinction)
      const severity = Math.min(3, Math.max(1, b.starvingMonths || 1));
      famineRateComponent = -(0.0025 + severity * 0.0018);
      monthlyDeltaRate = famineRateComponent;
    } else if (b.foodSecurity === 'RATIONED') {
      // Food scarcity slows births and triggers modest urban emigration
      famineRateComponent = -0.0009 - Math.max(0, loadRatio - 0.92) * 0.0015;
      monthlyDeltaRate = famineRateComponent;
    } else if (b.foodSecurity === 'STRAINED') {
      // Strained grain supply dampens logistic growth
      growthRateComponent = devVitality * seasonalFactor * 0.45 * Math.max(-0.4, 0.96 - loadRatio);
      monthlyDeltaRate = growthRateComponent;
    } else {
      // SECURE: Smooth S-curve logistic growth r * (1 - P / K) + modest post-war recovery bounce
      // Above carrying capacity (P > K), Malthusian crowding gradually pushes emigration
      const recoveryBoost = (b.postWarRecoveryYears || 0) > 0 && loadRatio < 0.85 ? 0.0004 : 0;
      growthRateComponent = devVitality * seasonalFactor * (1.0 - loadRatio) + recoveryBoost;
      if (loadRatio > 1.0) {
        growthRateComponent = Math.max(-0.0025, growthRateComponent * 1.6);
      }
      monthlyDeltaRate = growthRateComponent;
    }

    // Mega-city sanitation & overcrowding ceiling (> 165,000 souls)
    if (currentPop > 165000) {
      const megaDrag = Math.min(0.0035, ((currentPop - 165000) / 165000) * 0.002);
      ruinRateComponent -= megaDrag;
      monthlyDeltaRate -= megaDrag;
    }

    // C. Epidemic / Plague Attrition (mitigated 35%-50% by Apothecary Remedies)
    const activePlague = (w.epidemics || []).find((ep) =>
      ep.infectedProvinceIds.includes(b.countyId)
    );
    if (activePlague) {
      const crowdAmplifier = Math.max(0.85, Math.min(1.8, loadRatio));
      const epidemicContagionMult = Math.max(0.65, 1.0 - (rel?.epidemicResistanceBonus ?? 0));
      let plagueLoss = (0.006 + activePlague.lethality * 0.014) * crowdAmplifier * epidemicContagionMult;
      if (hasBurgTech(b, 'lazaretto_quarantines')) {
        plagueLoss *= 0.75;
      }
      const bRealm = w.realms?.find((r) => r.id === b.stateId);
      const bEff = bRealm ? getRealmEffectiveMasteries(bRealm, w) : null;
      const plagueRelief =
        (bEff?.has('physic_almoner') ? 0.2 * bEff.strength('physic_almoner') : 0) +
        (bEff?.has('grand_chirurgeon_warden') ? 0.25 * bEff.strength('grand_chirurgeon_warden') : 0);
      if (plagueRelief > 0) {
        plagueLoss *= Math.max(0.5, 1 - plagueRelief);
      }
      const medMarket = w.economy?.burgMarkets?.[b.id]?.markets?.['Apothecary Remedies'];
      const medStock = medMarket?.stockpile || 0;
      const medNeed = Math.max(1, medMarket?.monthlyConsumption || 2);
      if (medStock > 0) {
        const medCoverage = Math.min(1.0, medStock / medNeed);
        const mitigation = 0.35 + 0.15 * medCoverage;
        plagueLoss *= (1 - mitigation);
        if (applyDemographicTick && medMarket) {
          medMarket.stockpile = Math.max(0, Math.round((medStock - Math.min(medStock, medNeed * 0.25 * stepMonths)) * 10) / 10);
        }
      }
      plagueRateComponent -= plagueLoss;
      monthlyDeltaRate -= plagueLoss;
    }

    // D. Active Siege / Wartime Attrition (gentle here since warfareEngine already deducts direct siege/famine losses)
    const underSiege = (w.activeSieges || []).some(
      (s) => s.holdingId === b.id || s.holdingId === `holding_${b.id}`
    );
    if (underSiege) {
      warRateComponent -= 0.0018;
      monthlyDeltaRate = Math.min(monthlyDeltaRate, 0) - 0.0018;
    }

    // E. War Devastation Emigration & Ruin Mortality
    const devPct = b.devastation || 0;
    if (devPct >= 25) {
      const devDrag = ((devPct - 20) / 100) * 0.012;
      ruinRateComponent -= devDrag;
      monthlyDeltaRate -= devDrag;
    }

    // F. Plague Era Modulator Tide Mortality (when no discrete w.epidemics object is active)
    const tide = w.activeEraModulator;
    if (
      !activePlague &&
      tide &&
      /plague|pestilence|pox|blight|fever/i.test(`${tide.name} ${tide.description}`)
    ) {
      const crowdAmp = Math.max(0.85, Math.min(1.6, loadRatio));
      const lazMult = hasBurgTech(b, 'lazaretto_quarantines') ? 0.45 : 1.0;
      const tideLoss = 0.004 * crowdAmp * lazMult;
      plagueRateComponent -= tideLoss;
      monthlyDeltaRate -= tideLoss;
    }

    const annualGrowthRatePct = ((Math.pow(1 + monthlyDeltaRate, 12) - 1) * 100);
    if (applyDemographicTick) {
      const compoundDeltaRate = stepMonths === 1 ? monthlyDeltaRate : Math.pow(1 + monthlyDeltaRate, stepMonths) - 1;
      const nextPop = Math.max(popFloor, Math.round(currentPop * (1.0 + compoundDeltaRate)));
      const popChangeRatio = nextPop / currentPop;
      const netDelta = nextPop - currentPop;
      // WD1: Exact-integer cause attribution reconciling precisely to netDelta
      const rawBirths = growthRateComponent > 0 ? Math.round(currentPop * growthRateComponent * stepMonths) : 0;
      const rawFamine = famineRateComponent < 0 ? Math.round(currentPop * Math.abs(famineRateComponent) * stepMonths) : 0;
      const rawPlague = plagueRateComponent < 0 ? Math.round(currentPop * Math.abs(plagueRateComponent) * stepMonths) : 0;
      const rawWar = warRateComponent < 0 ? Math.round(currentPop * Math.abs(warRateComponent) * stepMonths) : 0;
      const rawRuin = ruinRateComponent < 0 ? Math.round(currentPop * Math.abs(ruinRateComponent) * stepMonths) : 0;
      const crowdingOut = growthRateComponent < 0 ? Math.round(currentPop * Math.abs(growthRateComponent) * stepMonths) : 0;
      const attrDiff = (rawBirths - rawFamine - rawPlague - rawWar - rawRuin - crowdingOut) - netDelta;
      const birthsLogistic = Math.max(0, rawBirths - (attrDiff > 0 ? 0 : attrDiff));
      const ruinDeaths = Math.max(0, rawRuin + crowdingOut + (attrDiff > 0 ? attrDiff : 0));

      const ledgerEntry = {
        year: w.currentYear || 1042,
        month: w.month || 1,
        birthsLogistic,
        famineDeaths: rawFamine,
        plagueDeaths: rawPlague,
        warDeaths: rawWar,
        ruinDeaths,
        inMigration: 0,
        outMigration: 0,
      };
      b.demographicLedger = ledgerEntry;
      if (!b.demographicLedgerHistory) b.demographicLedgerHistory = [];
      b.demographicLedgerHistory.push(ledgerEntry);
      if (b.demographicLedgerHistory.length > 12) {
        b.demographicLedgerHistory.splice(0, b.demographicLedgerHistory.length - 12);
      }

      b.population = nextPop;
      b.levyPool = Math.max(15, Math.round(nextPop * 0.042));

      // Rolling 10-year peak population & post-cataclysm/plague labor scarcity multiplier
      const prevPeak = b.rollingPeakPop10Yr ?? currentPop;
      const nextPeak = Math.max(nextPop, Math.round(prevPeak * 0.992));
      b.rollingPeakPop10Yr = nextPeak;
      b.laborScarcityMult =
        nextPop < nextPeak * 0.85
          ? Math.min(1.5, Math.round((nextPeak / Math.max(1, nextPop)) * 100) / 100)
          : 1.0;
      stepSettlementLaborAndNeeds(b, realm, w);

      // Stage 2 Popular Revolt Escalation: Grievance Petition / Guild Charter Ultimatum at sustained Unrest >= 65
      const startYr = w.settings?.year ?? 1042;
      if (b.grievancePetitionPending) {
        if ((b.unrest || 0) < 40) {
          b.grievancePetitionPending = undefined;
        } else {
          b.grievancePetitionPending.monthsWaiting = (b.grievancePetitionPending.monthsWaiting || 0) + 1;
        }
      } else if (
        (b.unrest || 0) >= 65 &&
        (b.riotCooldownMonths || 0) <= 0 &&
        (b.rebellionCooldownUntilYear || 0) <= w.currentYear &&
        (w.currentYear - startYr) >= 2 &&
        !(w.activeSieges || []).some((s) => s.holdingId === b.id || s.holdingId === `holding_${b.id}`)
      ) {
        const petitionType: NonNullable<Burg['grievancePetitionPending']>['type'] = b.isStarving
          ? 'grain_dole'
          : (b.type === 'Trade Port' || b.type === 'Market Town' || b.type === 'Royal Metropolis') &&
            (b.developmentLevel || 0) >= 52
          ? 'guild_charter'
          : combinedLaws.laborPolicy === 'bonded_labor'
          ? 'serf_emancipation'
          : 'tax_relief';

        b.grievancePetitionPending = {
          type: petitionType,
          issuedYear: w.currentYear,
          monthsWaiting: 0,
        };
        const petitionLabel =
          petitionType === 'grain_dole'
            ? 'Emergency Grain Dole'
            : petitionType === 'guild_charter'
            ? 'Free Municipal Guild Charter'
            : petitionType === 'serf_emancipation'
            ? 'Charter of Manorial Emancipation'
            : 'Tax Relief Petition';
        appendToLedger(w, {
          id: generateUniqueId('hist_petition'),
          year: w.currentYear,
          month: w.month || 1,
          title: `${petitionLabel} Demanded in ${b.name}`,
          category: 'Diplomacy',
          description: `Burghers and commons in ${b.name} (Unrest ${Math.round(b.unrest || 0)}%) delivered a formal ${petitionLabel.toLowerCase()} ultimatum to ${realm?.name || 'the Crown'}.`,
          realmId: b.stateId,
          primaryActorId: b.ownerId || realm?.rulerId,
          rootCauseTag: 'scarcity',
          sourceSystem: 'carrying_capacity',
          severity: 'notable',
          meta: { burgId: b.id },
        });
      }

      // Propagate organic rural growth/decline without 1-decimal rounding stalls or urban-famine death spirals
      if (w.cells && b.countyId && Math.abs(popChangeRatio - 1) > 0.0001) {
        const county = countyById ? countyById.get(b.countyId) : w.counties?.find((c) => c.id === b.countyId);
        if (county && county.capitalBurgId === b.id) {
          const scaleFactor = popChangeRatio < 1 ? 0.2 : 0.65;
          const ruralScale = 1 + (popChangeRatio - 1) * scaleFactor;
          for (const idx of county.cellIndices || []) {
            const cell = w.cells[idx];
            if (cell && cell.populationDensity && cell.populationDensity > 0) {
              cell.populationDensity = Math.max(
                1,
                Math.min(240, Math.round(cell.populationDensity * ruralScale * 1000) / 1000)
              );
            }
          }
        }
      }
    }

    return annualGrowthRatePct;
  }

  /**
   * WD1: Exact-integer conservative population migration pass.
   * Transfers famine/crowding/devastation migrants from stressed burgs to same-realm
   * destinations with carryingCapacity headroom so ΣinMigration === ΣoutMigration (residual = 0).
   * Respects Law-8 `population_conservation` DepthFlag (OFF | SHADOW | LIVE).
   */
  static stepPopulationMigrationConservation(w: WorldState): {
    mode: 'OFF' | 'SHADOW' | 'LIVE';
    totalMoved: number;
    transfers: number;
  } {
    const mode = getDepthFlag(w, 'population_conservation');
    if (mode === 'OFF') {
      return { mode, totalMoved: 0, transfers: 0 };
    }

    const burgs = w.burgs || [];
    // WD1: Prefer destinations connected along the trade-route graph
    const routeAdj = new Map<string, Set<string>>();
    for (const r of w.tradeNetwork?.routes || []) {
      if (!r.fromBurgId || !r.toBurgId) continue;
      if ((r.blockedMonthsRemaining || 0) > 0) continue;
      if (!routeAdj.has(r.fromBurgId)) routeAdj.set(r.fromBurgId, new Set());
      if (!routeAdj.has(r.toBurgId)) routeAdj.set(r.toBurgId, new Set());
      routeAdj.get(r.fromBurgId)!.add(r.toBurgId);
      routeAdj.get(r.toBurgId)!.add(r.fromBurgId);
    }
    const byRealm = new Map<string, Burg[]>();
    for (const b of burgs) {
      if (!b.stateId) continue;
      let list = byRealm.get(b.stateId);
      if (!list) {
        list = [];
        byRealm.set(b.stateId, list);
      }
      list.push(b);
    }

    let totalMoved = 0;
    let transfers = 0;
    const curYear = w.currentYear || 1042;
    const curMonth = w.month || 1;

    for (const [realmId, group] of byRealm.entries()) {
      if (group.length < 2) continue;
      const senders = group.filter((b) => {
        const pop = b.population || 0;
        const cap = Math.max(500, b.carryingCapacity || pop * 1.25);
        return pop > 600 && (b.foodSecurity === 'FAMINE' || b.isStarving || pop > cap * 1.02);
      });
      const receivers = group
        .filter((b) => {
          const pop = b.population || 0;
          const cap = Math.max(500, b.carryingCapacity || pop * 1.25);
          return b.foodSecurity !== 'FAMINE' && !b.isStarving && cap - pop >= 50;
        })
        .sort((a, b) => {
          const headA = Math.max(500, a.carryingCapacity || (a.population || 0) * 1.25) - (a.population || 0);
          const headB = Math.max(500, b.carryingCapacity || (b.population || 0) * 1.25) - (b.population || 0);
          return headB - headA;
        });

      if (senders.length === 0 || receivers.length === 0) continue;

      for (const src of senders) {
        const directNeighbors = routeAdj.get(src.id);
        const dst =
          receivers.find((r) => {
            if (r.id === src.id || !directNeighbors?.has(r.id)) return false;
            const cap = Math.max(500, r.carryingCapacity || (r.population || 0) * 1.25);
            return cap - (r.population || 0) >= 10;
          }) ||
          receivers.find((r) => {
            if (r.id === src.id) return false;
            const cap = Math.max(500, r.carryingCapacity || (r.population || 0) * 1.25);
            return cap - (r.population || 0) >= 10;
          });
        if (!dst) continue;

        const srcPop = Math.round(src.population || 0);
        const dstPop = Math.round(dst.population || 0);
        const dstCap = Math.max(500, Math.round(dst.carryingCapacity || dstPop * 1.25));
        const headroom = Math.max(0, dstCap - dstPop);
        const popFloor = CarryingCapacityEngine.getUrbanPopulationFloor(src);
        const rate = src.foodSecurity === 'FAMINE' || src.isStarving ? 0.008 : 0.004;
        const desired = Math.max(0, Math.round(srcPop * rate));
        const maxMovable = Math.max(0, srcPop - popFloor);
        const moved = Math.min(desired, headroom, maxMovable);
        if (moved <= 0) continue;

        if (mode === 'SHADOW') {
          recordShadowDisagreement(w, {
            module: 'population_conservation',
            tick: curYear * 12 + curMonth,
            year: curYear,
            entityId: src.id,
            seam: `migration:${src.id}->${dst.id}`,
            baseline: 0,
            proposed: moved,
            delta: moved,
            note: `Would transfer ${moved} souls to ${dst.name} (conservative)`,
          });
          totalMoved += moved;
          transfers++;
          continue;
        }

        // Exact-integer conservative transfer
        src.population = srcPop - moved;
        dst.population = dstPop + moved;
        if (src.demographicLedger) src.demographicLedger.outMigration += moved;
        if (dst.demographicLedger) dst.demographicLedger.inMigration += moved;
        totalMoved += moved;
        transfers++;

        if (moved >= 120) {
          const register = pickRegisterForRealm(w, realmId);
          appendToLedger(w, {
            id: `hist_mig_${curYear}_${curMonth}_${src.id}_${dst.id}`,
            year: curYear,
            month: curMonth,
            category: 'Diplomacy',
            title: `Migrants Move from ${src.name} to ${dst.name}`,
            description: renderGrammarLine(
              'demographic_migration',
              { year: curYear, count: moved.toLocaleString(), actor: src.name, target: dst.name },
              register,
              realmId
            ),
            realmId,
            rootCauseTag: 'scarcity',
            sourceSystem: 'population_conservation',
            severity: 'minor',
          });
        }
      }
    }

    return { mode, totalMoved, transfers };
  }
}