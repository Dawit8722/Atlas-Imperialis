import { WorldState, Burg, BurgDemographics } from '../types/world';
import { updateBurgFoodSecurity } from './economyEngine';
import { generateUniqueId } from './v17GrandStrategyEngine';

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

    // Civic Development (aqueducts, sanitation, paved roads, irrigation canals)
    const dev = burg.developmentLevel || 30;
    baseCap *= 0.84 + (dev / 100) * 0.58;

    // Trade Route Connectivity lifts sustainable urban food supply
    const routeCount = burg.connectedRouteCount || 1;
    baseCap += Math.min(14000, routeCount * 1250);

    // Infrastructure & Agricultural Building Expansions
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
    const weatherHarvestMod = w.activeWeatherMod?.harvestMult ?? 1.0;
    baseCap *= Math.max(0.75, Math.min(1.15, 0.72 + weatherHarvestMod * 0.28));
    if (w.activeWeather?.frozenSeaLanes && cell?.isCoast) {
      baseCap *= 0.92;
    }
    if (burg.isCapital) {
      baseCap *= 1.12;
    }

    return Math.max(1400, Math.round(baseCap));
  }

  /**
   * Computes authentic medieval social estate & occupational composition for a settlement.
   */
  static computeBurgDemographics(
    burg: Burg,
    annualGrowthRatePct: number
  ): BurgDemographics {
    const pop = Math.max(100, burg.population || 1500);
    const dev = burg.developmentLevel || 30;
    const buildings = burg.buildings || [];

    const hasCathedral = burg.isHolySite || buildings.some((b) => b.toLowerCase().includes('wonder') || b.toLowerCase().includes('cathedral'));
    const hasGuild = buildings.some((b) => b.toLowerCase().includes('guild') || b.toLowerCase().includes('bourse'));

    // Base shares by settlement role
    let artisanShare = 0.14;
    let clergyShare = 0.04;
    let urbanSharePct = 22;

    if (burg.type === 'Capital Citadel') {
      artisanShare = 0.40 + (dev / 100) * 0.08;
      clergyShare = 0.09;
      urbanSharePct = 76;
    } else if (burg.type === 'Royal Metropolis') {
      artisanShare = 0.42 + (dev / 100) * 0.07;
      clergyShare = 0.08;
      urbanSharePct = 72;
    } else if (burg.type === 'Trade Port') {
      artisanShare = 0.46 + (dev / 100) * 0.06;
      clergyShare = 0.06;
      urbanSharePct = 74;
    } else if (burg.type === 'Market Town') {
      artisanShare = 0.36 + (dev / 100) * 0.06;
      clergyShare = 0.06;
      urbanSharePct = 58;
    } else if (burg.type === 'Ancient Sanctuary') {
      artisanShare = 0.16;
      clergyShare = 0.34;
      urbanSharePct = 42;
    } else if (burg.type === 'Border Fortress') {
      artisanShare = 0.16;
      clergyShare = 0.05;
      urbanSharePct = 36;
    } else if (burg.type === 'Fishing Port') {
      artisanShare = 0.24;
      clergyShare = 0.04;
      urbanSharePct = 34;
    } else if (burg.type === 'Farming Village') {
      artisanShare = 0.11;
      clergyShare = 0.035;
      urbanSharePct = 15;
    } else if (burg.type === 'Mountain Hamlet') {
      artisanShare = 0.13;
      clergyShare = 0.035;
      urbanSharePct = 16;
    }

    if (hasGuild) artisanShare += 0.04;
    if (hasCathedral) clergyShare += 0.03;

    // Soldiery derived directly from garrison + watch
    const rawGarrison = burg.garrisonCount || Math.round(pop * 0.035);
    const soldiery = Math.min(Math.round(pop * 0.42), Math.max(12, rawGarrison));
    const clergy = Math.max(4, Math.round(pop * clergyShare));
    const artisans = Math.max(15, Math.round(Math.min(pop - soldiery - clergy - Math.round(pop * 0.18), pop * artisanShare)));
    const peasantry = Math.max(20, pop - soldiery - clergy - artisans);

    return {
      peasantry,
      artisans,
      clergy,
      soldiery,
      urbanSharePct: Math.min(92, Math.max(10, Math.round(urbanSharePct + (hasGuild ? 4 : 0)))),
      annualGrowthRatePct: Math.round(annualGrowthRatePct * 100) / 100,
    };
  }

  static getUrbanPopulationFloor(burg: Burg): number {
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
  static updateAllBurgs(w: WorldState, applyDemographicTick: boolean = true): void {
    if (!w.burgs) return;
    const countyById = new Map((w.counties || []).map((c) => [c.id, c]));
    const charById = new Map((w.characters || []).map((c) => [c.id, c]));

    for (const b of w.burgs) {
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
        charById
      );
      CarryingCapacityEngine.syncSettlementTierAndType(b, w);
      b.demographics = CarryingCapacityEngine.computeBurgDemographics(b, annualGrowthPct);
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
          const monarch = charById.get(realm.rulerId);
          if (monarch) {
            monarch.countyId = newCap.countyId || monarch.countyId;
            monarch.provinceId = newCap.countyId || monarch.provinceId;
            monarch.homeBurgId = newCap.id;
          }
        }
        if (!w.history) w.history = [];
        w.history.unshift({
          id: generateUniqueId('hist_cap_reloc'),
          year: w.currentYear,
          title: `Seat of ${realm.name} Relocated to ${newCap.name}`,
          category: 'Coronation',
          description: `With the old capital ${cap.name} hollowed to ${Math.round(cap.population || 0).toLocaleString()} souls, the Crown moved its royal chancery and seat of rule to the thriving city of ${newCap.name} (${Math.round(newCap.population || 0).toLocaleString()} citizens).`,
          realmId: realm.id,
          primaryActorId: realm.rulerId,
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
    charById?: Map<string, any>
  ): number {
    if (applyDemographicTick && (b.riotCooldownMonths || 0) > 0) {
      b.riotCooldownMonths = Math.max(0, (b.riotCooldownMonths || 0) - 1);
    }

    // A. Chronic Famine & Bread Riots (requires confirmed grain scarcity/inflation, resets on riot, decays rapidly when fed)
    const bGrain = w.economy?.burgMarkets?.[b.id]?.markets?.['Grain'];
    const grainStressed = !bGrain || bGrain.currentPrice >= 3.2 || bGrain.stockpile <= 5;
    if (b.foodSecurity === 'FAMINE' && b.isStarving && grainStressed) {
      b.starvingMonths = (b.starvingMonths || 0) + 1;
      const solLow = (b.standardOfLiving ?? 0.65) < 0.72;
      const cooldownClear = (b.riotCooldownMonths || 0) <= 0;

      if (applyDemographicTick && cooldownClear && solLow && b.starvingMonths >= 3 && Math.random() < 0.28) {
        const owner = b.ownerId ? (charById ? charById.get(b.ownerId) : w.characters?.find((c) => c.id === b.ownerId)) : undefined;
        if (owner) {
          owner.stress = Math.min(300, (owner.stress || 0) + 20);
          owner.prestige = Math.max(0, (owner.prestige || 100) - 25);
          owner.dread = Math.min(100, (owner.dread || 0) + 8);
        }

        b.developmentLevel = Math.max(5, (b.developmentLevel || 30) - 2);
        b.riotCooldownMonths = 12;
        const priorMonths = b.starvingMonths;
        b.starvingMonths = 0;

        if (!w.history) w.history = [];
        w.history.unshift({
          id: generateUniqueId('hist_famine_riot'),
          year: w.currentYear,
          title: `Bread Riots in ${b.name}`,
          category: 'Great Cataclysm',
          description: `Desperate commoners in ${b.name} broke open municipal granaries after ${priorMonths} months of starvation${bGrain ? ` (Grain: ${bGrain.currentPrice.toFixed(1)}g)` : ''}. Banners were torn down and trade was paralyzed.`,
          primaryActorId: owner?.id,
          realmId: b.stateId,
        });
      }
    } else if (b.starvingMonths && b.starvingMonths > 0) {
      b.starvingMonths = Math.max(0, b.starvingMonths - 3);
    }

    // B. Continuous Verhulst Logistic Demographic Model
    const popFloor = CarryingCapacityEngine.getUrbanPopulationFloor(b);
    const currentPop = Math.max(popFloor, b.population || 1500);
    const cap = Math.max(500, b.carryingCapacity || currentPop * 1.25);
    const loadRatio = currentPop / cap; // P / K
    const dev = b.developmentLevel || 30;
    const season = w.currentSeason || 'Summer';

    // Environmental & trade vitality (slightly faster peaceful growth & recovery)
    const tradePull = Math.min(0.00055, ((b.connectedRouteCount || 1) - 1) * 0.00013);
    const devVitality = 0.00072 + (dev / 100) * 0.00072 + tradePull; // ~0.9% - 2.2% baseline annual potential
    const weatherMod = w.activeWeatherMod?.harvestMult ?? 1.0;
    const seasonalFactor = (season === 'Winter' ? 0.72 : season === 'Autumn' ? 1.15 : 1.0) * Math.max(0.6, weatherMod);

    let monthlyDeltaRate = 0;

    if (b.foodSecurity === 'FAMINE' || b.isStarving) {
      // Acute starvation mortality (serious ~4%–10% annualized loss, not ~30% extinction)
      const severity = Math.min(3, Math.max(1, b.starvingMonths || 1));
      monthlyDeltaRate = -(0.0025 + severity * 0.0018);
    } else if (b.foodSecurity === 'RATIONED') {
      // Food scarcity slows births and triggers modest urban emigration
      monthlyDeltaRate = -0.0009 - Math.max(0, loadRatio - 0.92) * 0.0015;
    } else if (b.foodSecurity === 'STRAINED') {
      // Strained grain supply dampens logistic growth
      monthlyDeltaRate = devVitality * seasonalFactor * 0.45 * Math.max(-0.4, 0.96 - loadRatio);
    } else {
      // SECURE: Smooth S-curve logistic growth r * (1 - P / K) + modest post-war recovery bounce
      // Above carrying capacity (P > K), Malthusian crowding gradually pushes emigration
      const recoveryBoost = (b.postWarRecoveryYears || 0) > 0 && loadRatio < 0.85 ? 0.0004 : 0;
      monthlyDeltaRate = devVitality * seasonalFactor * (1.0 - loadRatio) + recoveryBoost;
      if (loadRatio > 1.0) {
        monthlyDeltaRate = Math.max(-0.0025, monthlyDeltaRate * 1.6);
      }
    }

    // Mega-city sanitation & overcrowding ceiling (> 165,000 souls)
    if (currentPop > 165000) {
      const megaDrag = Math.min(0.0035, ((currentPop - 165000) / 165000) * 0.002);
      monthlyDeltaRate -= megaDrag;
    }

    // C. Epidemic / Plague Attrition (mitigated 35%-50% by Apothecary Remedies)
    const activePlague = (w.epidemics || []).find((ep) =>
      ep.infectedProvinceIds.includes(b.countyId)
    );
    if (activePlague) {
      const crowdAmplifier = Math.max(0.85, Math.min(1.8, loadRatio));
      let plagueLoss = (0.006 + activePlague.lethality * 0.014) * crowdAmplifier;
      const medMarket = w.economy?.burgMarkets?.[b.id]?.markets?.['Apothecary Remedies'];
      const medStock = medMarket?.stockpile || 0;
      const medNeed = Math.max(1, medMarket?.monthlyConsumption || 2);
      if (medStock > 0) {
        const medCoverage = Math.min(1.0, medStock / medNeed);
        const mitigation = 0.35 + 0.15 * medCoverage;
        plagueLoss *= (1 - mitigation);
        if (applyDemographicTick && medMarket) {
          medMarket.stockpile = Math.max(0, Math.round((medStock - Math.min(medStock, medNeed * 0.25)) * 10) / 10);
        }
      }
      monthlyDeltaRate -= plagueLoss;
    }

    // D. Active Siege / Wartime Attrition (gentle here since warfareEngine already deducts direct siege/famine losses)
    const underSiege = (w.activeSieges || []).some(
      (s) => s.holdingId === b.id || s.holdingName.includes(b.name)
    );
    if (underSiege) {
      monthlyDeltaRate = Math.min(monthlyDeltaRate, 0) - 0.0018;
    }

    const annualGrowthRatePct = ((Math.pow(1 + monthlyDeltaRate, 12) - 1) * 100);

    if (applyDemographicTick) {
      const nextPop = Math.max(popFloor, Math.round(currentPop * (1.0 + monthlyDeltaRate)));
      const popChangeRatio = nextPop / currentPop;
      b.population = nextPop;
      b.levyPool = Math.max(15, Math.round(nextPop * 0.042));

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
}