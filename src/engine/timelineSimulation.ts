import { WorldState, HistoricalEvent } from '../types/world';
import { PRNG } from '../utils/proceduralNoise';
import { computeCharacterStats, getRealmSovereignRank, stripRealmPrefix } from './fantasyTables';
import { calculateCharacterFeudalStanding, hasEqualMartialGenderLaw } from './feudalEngine';
import {
  advanceV17GrandStrategyStep,
  ClaimAndWarEngine,
  cleanupDeceasedAndEnsureSuccessors,
  demoteUnlandedNoblesToClaimants,
  ensureV17WorldInitialized,
  isInitialPeaceGraceActive,
  killCharacter,
  RealmDiplomacyEngine,
  recalculateAllGravitas,
  recalculateCharacterRelationships,
} from './v17GrandStrategyEngine';
import { cloneWorldState } from '../utils/cloneWorldState';
import { buildWorldIndex } from '../utils/worldIndex';
import { stepAIAutonomy } from './aiAutonomyEngine';
import {
  runAnnualCouncilAndAttributeEffects,
  runAnnualChildhoodGrowth,
} from './childhoodAndCouncilEngine';
import { pickContextualDeathCause, stepAutonomousJustice } from './deathAndJusticeEngine';
import { processDebtLeverageAndDefaults, recordRealmBudgetExtra } from './economyEngine';
import {
  collectAllCharacterTraits,
  filterCompatibleTraits,
  grantCharacterTrait,
  isTraitCompatibleWith,
  syncCharacterTraits,
} from './v17TraitDB';
import {
  formatCharacterDisplayName,
  maybeAwardEpithet,
  recordCharacterMemory,
  refreshCharacterMoodAndStress,
} from './personalityEngine';
import { resolveBackgroundChronicleEvent } from './chronicleEventsEngine';
import { rollDiceCheck } from './diceEngine';
import { getActiveOptionalPlugins } from './optionalModules/pluginHost';
import { formatHouseDisplayName } from './namingEngine';

function runAnnualWorldEvents(
  newState: WorldState,
  y: number,
  prng: PRNG,
  newEvents: HistoricalEvent[]
): void {
  const realms = (newState.realms || []).filter((r) => r.id);
  if (realms.length === 0) return;
  const living = (newState.characters || []).filter((c) => c.isAlive !== false);
  if (living.length === 0) return;

  // ~58% chance of a notable realm/world event each year so chronicles stay lively without flooding +25y skips
  if (prng.next() > 0.58) return;

  const roll = prng.next();
  const hostRealm = prng.pick(realms);
  const hostRuler =
    living.find((c) => c.id === hostRealm.rulerId) ||
    living.find((c) => c.realmId === hostRealm.id) ||
    living[0];
  const hostBurg =
    newState.burgs.find((b) => b.id === hostRealm.capitalBurgId) ||
    newState.burgs.find((b) => b.stateId === hostRealm.id) ||
    newState.burgs[0];

  if (roll < 0.20) {
    // 1. Grand Royal Tournament (women compete rarely unless host government grants martial gender equality)
    const equalGenderHost = hasEqualMartialGenderLaw(hostRealm, newState);
    const entrants = living
      .filter((c) => {
        if (c.age < 16 || c.age > 55 || c.isImprisoned || c.isMonk) return false;
        if (!equalGenderHost && c.gender === 'female') {
          return prng.next() < 0.03;
        }
        return true;
      })
      .sort((a, b) => (b.baseProwess || 8) - (a.baseProwess || 8))
      .slice(0, 8);
    if (entrants.length >= 2) {
      const winner = entrants[Math.floor(prng.next() * Math.min(4, entrants.length))];
      const runnerUp = entrants.find((e) => e.id !== winner.id) || entrants[1];
      winner.prestige += 140;
      if (isTraitCompatibleWith(collectAllCharacterTraits(winner), 'Hastiluder', winner.gender)) {
        grantCharacterTrait(winner, 'Hastiluder', 'lifestyleTraits');
      }
      if ((winner.battlesWon || 0) >= 2 && prng.next() < 0.45) {
        maybeAwardEpithet(winner, 'tourney', newState);
      }
      const hostProvId = hostBurg?.countyId || hostRuler.provinceId;
      if (hostProvId) {
        const travelers = living
          .filter((c) => c.isAlive && !c.isImprisoned && !c.isTraveling && c.age >= 16 && c.provinceId && c.provinceId !== hostProvId)
          .slice(0, 5);
        for (const t of travelers) {
          t.homeProvinceId = t.homeProvinceId || t.provinceId;
          t.isTraveling = true;
          t.travelDestProvinceId = hostProvId;
          t.travelMonthsLeft = prng.range(2, 3);
          t.travelPurpose = 'Grand Tournament';
        }
      }
      const hostFee = Math.min(24, Math.round((hostRealm.treasury || 0) * 0.04));
      if (hostFee >= 3) {
        hostRealm.treasury = Math.round(((hostRealm.treasury || 0) - hostFee) * 10) / 10;
        recordRealmBudgetExtra(hostRealm, newState, 'diplomacyAndPatronage', hostFee);
      }
      newEvents.push({
        id: `hist_tourney_${hostRealm.id}_${y}`,
        year: y,
        title: `Grand Tournament of ${hostBurg?.name || hostRealm.name}`,
        category: 'War & Conquest',
        description: `${hostRuler.name} hosted an illustrious tourney at ${hostBurg?.name || hostRealm.name}. ${formatCharacterDisplayName(winner)} unseated ${runnerUp.name} in the final tilt to claim the laurel wreath (+140 Prestige).`,
        primaryActorId: winner.id,
        secondaryActorId: runnerUp.id,
        realmId: hostRealm.id,
      });
    }
  } else if (roll < 0.38) {
    // 2. Continental Trade Fair & Guild Charter
    if (hostBurg) {
      const tollBonus = Math.min(40, Math.max(10, Math.round((hostBurg.population || 600) * 0.012)));
      hostRealm.treasury = Math.round(((hostRealm.treasury || 0) + tollBonus) * 10) / 10;
      recordRealmBudgetExtra(hostRealm, newState, 'scutageAndAidsIncome', tollBonus);
      hostBurg.unrest = Math.max(0, (hostBurg.unrest || 0) - 3);
      hostRuler.prestige += 45;
      const fairProvId = hostBurg.countyId;
      if (fairProvId) {
        const merchantsAndLords = living
          .filter((c) => c.isAlive && !c.isImprisoned && !c.isTraveling && c.provinceId && c.provinceId !== fairProvId)
          .slice(0, 4);
        for (const t of merchantsAndLords) {
          t.homeProvinceId = t.homeProvinceId || t.provinceId;
          t.isTraveling = true;
          t.travelDestProvinceId = fairProvId;
          t.travelMonthsLeft = 2;
          t.travelPurpose = 'Great Charter Fair';
        }
      }
      newEvents.push({
        id: `hist_tradefair_${hostBurg.id}_${y}`,
        year: y,
        title: `Great Charter Fair of ${hostBurg.name}`,
        category: 'Diplomacy',
        description: `Caravans and river barges thronged ${hostBurg.name}'s autumn fair, yielding ${tollBonus}g in crown customs and easing civic unrest.`,
        primaryActorId: hostRuler.id,
        realmId: hostRealm.id,
      });
    }
  } else if (roll < 0.54 && realms.length >= 2) {
    // 3. Bilateral Diplomatic Concordat
    const otherRealms = realms.filter(
      (r) =>
        r.id !== hostRealm.id &&
        !RealmDiplomacyEngine.areRealmsEnemies(hostRealm.id, r.id, newState)
    );
    if (otherRealms.length > 0) {
      const partner = prng.pick(otherRealms);
      const partnerRuler = living.find((c) => c.id === partner.rulerId);
      RealmDiplomacyEngine.adjustRealmRelation(hostRealm.id, partner.id, 14, newState);
      hostRuler.prestige += 40;
      if (partnerRuler) partnerRuler.prestige += 40;
      newEvents.push({
        id: `hist_concordat_${hostRealm.id}_${partner.id}_${y}`,
        year: y,
        title: `Envoy Summit: ${hostRealm.name} & ${partner.name}`,
        category: 'Diplomacy',
        description: `Chancellors from ${hostRealm.name} and ${partner.name} met under white truce banners to reaffirm river navigation and frontier peace (+14 Relations).`,
        primaryActorId: hostRuler.id,
        secondaryActorId: partnerRuler?.id,
        realmId: hostRealm.id,
      });
    }
  } else if (roll < 0.70) {
    // 4. Ecclesiastical Synod or Relic Pilgrimage
    hostRuler.piety += 85;
    if (hostBurg) hostBurg.unrest = Math.max(0, (hostBurg.unrest || 0) - 2);
    newEvents.push({
      id: `hist_synod_${hostRealm.id}_${y}`,
      year: y,
      title: `High Synod of ${hostBurg?.name || hostRealm.name}`,
      category: 'Religious Schism',
      description: `Prelates and abbots gathered beneath ${hostRealm.name}'s patronage to codify parish alms and pilgrimage safe-conducts (+85 Piety).`,
      primaryActorId: hostRuler.id,
      realmId: hostRealm.id,
    });
  } else if (roll < 0.86) {
    // 5. Bumper Harvest or Royal Autumn Hunt
    const realmChars = living.filter((c) => c.realmId === hostRealm.id);
    for (const c of realmChars.slice(0, 6)) {
      c.stress = Math.max(0, c.stress - 18);
    }
    if (hostBurg) {
      hostBurg.monthsOfFoodReserves = Math.min(24, (hostBurg.monthsOfFoodReserves || 4) + 3);
      hostBurg.unrest = Math.max(0, (hostBurg.unrest || 0) - 4);
    }
    newEvents.push({
      id: `hist_harvest_${hostRealm.id}_${y}`,
      year: y,
      title: `Abundant Harvest & Crown Hunt in ${hostRealm.name}`,
      category: 'Dynastic Drama',
      description: `Golden weather filled the granaries of ${hostBurg?.name || hostRealm.name}, easing courtly tensions and fortifying winter food stores.`,
      primaryActorId: hostRuler.id,
      realmId: hostRealm.id,
    });
  } else {
    // 6. Celestial Omen, Gale, or Frost Calamity
    const omenTypes = [
      {
        title: `Blood Comet Over ${hostRealm.name}`,
        desc: `A crimson-tailed comet blazed above ${hostBurg?.name || hostRealm.name} for seven nights, sparking anxious prayers and apocalyptic sermons.`,
        devastation: 0,
      },
      {
        title: `Great Gale & Floods at ${hostBurg?.name || hostRealm.name}`,
        desc: `Fierce tempests battered bridges and storehouses around ${hostBurg?.name || hostRealm.name}, prompting emergency repair levies.`,
        devastation: 6,
      },
      {
        title: `Hard Black Frost Across ${hostRealm.name}`,
        desc: `Unseasonal killing frost gripped ${hostRealm.name}'s river valleys, straining winter stores and testing local bailiffs.`,
        devastation: 4,
      },
    ];
    const picked = prng.pick(omenTypes);
    if (hostBurg && picked.devastation > 0) {
      hostBurg.devastation = Math.min(100, (hostBurg.devastation || 0) + picked.devastation);
      hostBurg.unrest = Math.min(100, (hostBurg.unrest || 0) + 4);
    }
    hostRuler.piety += 35;
    newEvents.push({
      id: `hist_omen_${hostRealm.id}_${y}`,
      year: y,
      title: picked.title,
      category: 'Great Cataclysm',
      description: picked.desc,
      primaryActorId: hostRuler.id,
      realmId: hostRealm.id,
    });
  }
}

function runAnnualLifeAndPolitics(
  newState: WorldState,
  y: number,
  prng: PRNG,
  newEvents: HistoricalEvent[],
  skipEndRecalc: boolean = false
): void {
  const idx = buildWorldIndex(newState);

  // 1. Age characters and check mortality
  for (const char of idx.livingChars) {
    if (!char.isAlive) continue;
    const prevAge = char.age;
    if (char.birthYear !== undefined) {
      char.age = Math.max(0, y - char.birthYear);
    } else {
      char.birthYear = y - char.age - 1;
      char.age += 1;
    }

    // Feudal Aid: Knighting of the Monarch's Eldest Son / Crown Heir at age 16
    if (prevAge < 16 && char.age >= 16 && char.gender !== 'female') {
      const candidateRealm = idx.realmById.get(char.realmId);
      const parentRealm =
        candidateRealm &&
        (candidateRealm.rulerId === char.knownFatherId || candidateRealm.rulerId === char.motherId)
          ? candidateRealm
          : undefined;
      const monarch = parentRealm?.rulerId ? idx.charById.get(parentRealm.rulerId) : undefined;
      if (
        parentRealm &&
        monarch &&
        monarch.isAlive &&
        (char.role === 'Crown Heir' || char.role === 'Heir' || monarch.heirId === char.id)
      ) {
        let knightingAid = 0;
        for (const v of idx.livingByRealm.get(parentRealm.id) || []) {
          if (v.isAlive && v.id !== monarch.id && (v.treasury || 0) >= 35) {
            const share = Math.min(10, Math.round((v.treasury || 0) * 0.025));
            if (share >= 2) {
              v.treasury = Math.round(((v.treasury || 0) - share) * 10) / 10;
              knightingAid += share;
            }
          }
        }
        if (knightingAid > 0) {
          parentRealm.treasury = Math.round(((parentRealm.treasury || 0) + knightingAid) * 10) / 10;
          recordRealmBudgetExtra(parentRealm, newState, 'scutageAndAidsIncome', knightingAid);
        }
        const ceremonyCost = Math.min(Math.round(knightingAid * 0.45), Math.round((parentRealm.treasury || 0) * 0.1));
        if (ceremonyCost >= 4) {
          parentRealm.treasury = Math.round(((parentRealm.treasury || 0) - ceremonyCost) * 10) / 10;
          recordRealmBudgetExtra(parentRealm, newState, 'diplomacyAndPatronage', ceremonyCost);
        }
        newEvents.push({
          id: `knighting_${char.id}_${y}`,
          year: y,
          title: `Knighting & Feudal Aid: ${char.name}`,
          category: 'Dynastic Drama',
          description: `Upon ${char.name} coming of age at 16, vassals of ${parentRealm.name} rendered ${knightingAid}g in customary Feudal Aid for his knighting ceremony (${ceremonyCost}g feast & armor).`,
          primaryActorId: char.id,
          realmId: parentRealm.id,
        });
      }
    }

    let mortalityMod = 1.0;
    if (char.congenitalTraits?.includes('Herculean') || char.congenitalTraits?.includes('Robust')) {
      mortalityMod *= 0.6;
    }
    if (char.physicalHealthTraits?.includes('Infirm')) {
      mortalityMod *= 2.5;
    }
    if (
      char.physicalHealthTraits?.includes('Bubonic Plague') ||
      char.physicalHealthTraits?.includes('Leprous')
    ) {
      mortalityMod *= 3.5;
    }
    if (char.physicalHealthTraits?.includes('Severely Injured')) {
      mortalityMod *= 1.8;
    }

    const baseMortality =
      (char.age < 45
        ? 0.008
        : char.age < 60
        ? 0.035
        : char.age < 70
        ? 0.09
        : char.age < 80
        ? 0.22
        : char.age < 90
        ? 0.45
        : 0.80) * mortalityMod;

    if (prng.next() < baseMortality) {
      const picked = pickContextualDeathCause(char, 'natural', () => prng.next());
      killCharacter(char, picked.cause, newState, picked.category);
    }
  }

  // 1B. Natural Child Growth, Evolution, Mentorship & Age-21 Permanent Trait Locking
  runAnnualChildhoodGrowth(newState, y, prng, newEvents);

  // 1C. Royal Council Active Functions & Sovereign 6-Attribute Gameplay Yields
  runAnnualCouncilAndAttributeEffects(newState, y, prng, newEvents);

  // 1D. Refresh MoodThoughts, Stress Drivers & Low-Stress Sovereign Inspirations
  const postIdx = buildWorldIndex(newState);
  for (const char of postIdx.livingChars) {
    if (!char.isAlive) continue;
    const isSovereignOrVassal =
      char.role === 'Monarch' ||
      char.role === 'Vassal Duke' ||
      char.role === 'Vassal Count' ||
      char.id === newState.monarchId;
    refreshCharacterMoodAndStress(char, newState, {
      applyStressShift: true,
      triggerInspirations: isSovereignOrVassal,
    });
  }

  // 1E. Active Crown Regencies (Youth < 16, Imprisoned, Incapable, Infirm, or Mental Break L3)
  for (const realm of newState.realms || []) {
    const ruler = realm.rulerId ? postIdx.charById.get(realm.rulerId) : undefined;
    if (!ruler || !ruler.isAlive) continue;
    const traits = collectAllCharacterTraits(ruler);
    const needsRegency =
      ruler.age < 16 ||
      Boolean(ruler.isImprisoned) ||
      traits.includes('Infirm') ||
      traits.includes('Incapable') ||
      (ruler.stressLevel ?? 0) >= 3;

    if (!needsRegency) {
      ruler.regentId = undefined;
      continue;
    }

    const regentCand = ruler.regentId ? postIdx.charById.get(ruler.regentId) : undefined;
    let regent =
      regentCand &&
      regentCand.isAlive &&
      !regentCand.isImprisoned &&
      !regentCand.isBanished &&
      !regentCand.isMonk &&
      regentCand.age >= 21
        ? regentCand
        : undefined;

    if (!regent) {
      const courtPool = (postIdx.livingByRealm.get(realm.id) || []).filter(
        (c) => !c.isImprisoned && !c.isBanished && !c.isMonk && c.id !== ruler.id && c.age >= 21
      );
      regent =
        courtPool.find((c) => c.role === 'Chancellor') ||
        courtPool.find((c) => c.role === 'Consort') ||
        courtPool.find((c) => c.role === 'Dowager Regent') ||
        courtPool.find((c) => c.role === 'Marshal') ||
        courtPool.find((c) => c.role === 'Steward') ||
        courtPool.sort((a, b) => (b.baseDiplomacy || 8) - (a.baseDiplomacy || 8))[0];

      if (regent) {
        ruler.regentId = regent.id;
        newEvents.push({
          id: `hist_regency_${realm.id}_${regent.id}_${y}`,
          year: y,
          title: `Regency Proclaimed in ${realm.name}`,
          category: 'Coronation',
          description: `${formatCharacterDisplayName(regent)} assumed the Regency Seal for ${ruler.name} (${
            ruler.age < 16 ? `Minority, age ${ruler.age}` : ruler.isImprisoned ? 'Royal Captivity' : 'Infirmity'
          }).`,
          primaryActorId: regent.id,
          secondaryActorId: ruler.id,
          realmId: realm.id,
        });
      }
    }

    if (regent) {
      const rTraits = new Set(collectAllCharacterTraits(regent).map((t) => t.toLowerCase()));
      if (rTraits.has('greedy') || rTraits.has('ambitious') || rTraits.has('deceitful')) {
        const skim = Math.min(18, Math.max(3, Math.round((realm.treasury || 0) * 0.04)));
        if (skim >= 3) {
          realm.treasury = Math.max(0, Math.round(((realm.treasury || 0) - skim) * 10) / 10);
          regent.treasury = Math.round(((regent.treasury || 0) + skim) * 10) / 10;
          regent.dread = Math.min(100, (regent.dread || 10) + 4);
          if (!ruler.opinions) ruler.opinions = {};
          ruler.opinions[regent.id] = Math.max(-100, (ruler.opinions[regent.id] ?? 0) - 5);
        }
      } else if (rTraits.has('just') || rTraits.has('honest') || rTraits.has('compassionate')) {
        const cap = realm.capitalBurgId ? postIdx.burgById.get(realm.capitalBurgId) : undefined;
        if (cap) cap.unrest = Math.max(0, (cap.unrest || 0) - 2);
        ruler.stress = Math.max(0, (ruler.stress || 0) - 12);
      }
    }

    // 1F. Regency Usurpation / Palace Coup when a child monarch presides over acute crisis
    if (ruler.age < 16) {
      const cap = realm.capitalBurgId ? postIdx.burgById.get(realm.capitalBurgId) : undefined;
      const highUnrest = (cap?.unrest || 0) > 50;
      const insolvent = (realm.treasury || 0) <= 0 || (realm.budget?.bankruptcyUntilYear || 0) >= y;
      const activeFaction = (newState.factions || []).some(
        (f) => postIdx.charById.get(f.leaderId)?.realmId === realm.id
      );

      if (highUnrest || insolvent || activeFaction) {
        const crownForce = Math.max(100, calculateCharacterFeudalStanding(ruler, newState).totalLevies);
        const realmAdults = (postIdx.livingByRealm.get(realm.id) || []).filter(
          (c) => c.id !== ruler.id && !c.isImprisoned && !c.isMonk && c.age >= 22
        );
        const usurperCand = realmAdults
          .filter((c) => {
            const ct = new Set(collectAllCharacterTraits(c).map((t) => t.toLowerCase()));
            const isAmbitiousRegent = regent?.id === c.id && (ct.has('ambitious') || ct.has('deceitful') || ct.has('greedy') || ct.has('callous'));
            const isPowerfulVassal =
              ['Vassal Duke', 'Royal Uncle', 'Marshal', 'Vassal Count'].includes(c.role) &&
              calculateCharacterFeudalStanding(c, newState).totalLevies >= crownForce * 0.35;
            return (isAmbitiousRegent || isPowerfulVassal) && !ct.has('content') && !ct.has('craven');
          })
          .sort((a, b) => (b.dread || 0) + (b.baseIntrigue || 10) * 3 - ((a.dread || 0) + (a.baseIntrigue || 10) * 3))[0];

        const coupChance = (highUnrest ? 0.16 : 0.08) + (insolvent ? 0.12 : 0) + (activeFaction ? 0.1 : 0);
        if (usurperCand && prng.next() < Math.min(0.42, coupChance)) {
          const sovRank = getRealmSovereignRank(realm, usurperCand.gender);
          const realmClean = stripRealmPrefix(realm.name);
          const prevTitle = ruler.title;

          usurperCand.role = 'Monarch';
          usurperCand.title = `${sovRank.rankTitle} of ${realmClean}`;
          usurperCand.titleTier = sovRank.titleTier;
          usurperCand.liegeId = undefined;
          usurperCand.investitureYear = y;
          usurperCand.dread = Math.min(100, (usurperCand.dread || 10) + 24);
          usurperCand.prestige = (usurperCand.prestige || 100) + 120;
          realm.rulerId = usurperCand.id;
          if (newState.monarchId === ruler.id) newState.monarchId = usurperCand.id;

          for (const ct of newState.counties || []) {
            if (ct.rulerId === ruler.id) ct.rulerId = usurperCand.id;
          }
          for (const h of newState.holdings || []) {
            if (h.ownerId === ruler.id) {
              h.ownerId = usurperCand.id;
              if (!ruler.claims) ruler.claims = [];
              if (!ruler.claims.some((cl) => cl.holdingId === h.id)) {
                ruler.claims.push({
                  holdingId: h.id,
                  claimantId: ruler.id,
                  isPressed: true,
                  isStrong: true,
                });
              }
            }
          }
          for (const b of newState.burgs || []) {
            if (b.ownerId === ruler.id) {
              b.ownerId = usurperCand.id;
              b.rulerTitle = usurperCand.title;
            }
          }
          for (const c of postIdx.livingByRealm.get(realm.id) || []) {
            if (c.liegeId === ruler.id && c.id !== usurperCand.id) c.liegeId = usurperCand.id;
          }

          const uTraits = new Set(collectAllCharacterTraits(usurperCand).map((t) => t.toLowerCase()));
          const brutalCoup = uTraits.has('sadistic') || uTraits.has('callous') || uTraits.has('deceitful');
          ruler.formerTitle = prevTitle;
          ruler.regentId = undefined;
          ruler.liegeId = usurperCand.id;
          ruler.role = brutalCoup ? 'Dungeon Prisoner' : 'Exiled Claimant';
          ruler.title = `Claimant of ${stripRealmPrefix(realm.name)}`;
          ruler.titleTier = 'Commoner';
          if (brutalCoup) ruler.isImprisoned = true;
          else ruler.isBanished = true;
          ruler.rivalId = usurperCand.id;

          newEvents.push({
            id: `hist_palace_coup_${realm.id}_${usurperCand.id}_${y}`,
            year: y,
            title: `Palace Coup in ${realm.name}: ${usurperCand.name} Seizes the Throne`,
            category: 'Dynastic Drama',
            description: `Amid ${highUnrest ? 'civic unrest' : 'empty crown vaults'}, ${formatCharacterDisplayName(usurperCand)} marched household troops into the citadel, deposed the child-sovereign ${ruler.name} (age ${ruler.age}), and claimed the crown of ${realm.name}.`,
            primaryActorId: usurperCand.id,
            secondaryActorId: ruler.id,
            realmId: realm.id,
          });
        }
      }
    }
  }

  // 2. Trait-Driven Stress & Mental Break (Rare: >= 100 stress, 5-yr cooldown, max 3/year globally)
  let annualMentalBreaks = 0;
  for (const char of postIdx.livingChars) {
    if (!char.isAlive) continue;

    if (char.rivalId && prng.next() < 0.22) char.stress += prng.range(6, 16);
    if (char.personalityTraits.includes('Paranoid')) char.stress += prng.range(4, 10);
    if (char.personalityTraits.includes('Calm')) {
      char.stress = Math.max(0, char.stress - prng.range(12, 26));
    }

    const cooldownReady = (char.stressCooldownUntilYear ?? -999) <= y;
    if (
      annualMentalBreaks < 3 &&
      cooldownReady &&
      char.stress >= 100 &&
      !char.stressCopingMechanism &&
      prng.next() < 0.10
    ) {
      annualMentalBreaks++;
      const copingList = [
        'Drunkard',
        'Flagellant',
        'Hashishiyah',
        'Profligate',
        'Comfort Eater',
        'Journaller',
        'Confider',
        'Athletic',
        'Rakish',
        'Reclusive',
        'Irritable',
        'Contrite',
      ];
      const compatibleCoping = filterCompatibleTraits(collectAllCharacterTraits(char), copingList, char.gender);
      const chosen = compatibleCoping.length > 0 ? prng.pick(compatibleCoping) : 'Journaller';
      char.stressCopingMechanism = chosen;
      char.stressCooldownUntilYear = y + 5;
      grantCharacterTrait(char, chosen, 'lifestyleTraits');
      char.stress = Math.max(0, char.stress - 65);

      newEvents.push({
        id: `hist_stress_${char.id}_${y}`,
        year: y,
        title: `${char.name} Suffers Court Mental Strain`,
        category: 'Dynastic Drama',
        description: `Overwhelmed by court intrigue, ${char.name} developed a coping mechanism (${chosen}) to endure the weight of rule.`,
        primaryActorId: char.id,
        realmId: char.realmId,
      });
    }
  }

  // 3. Trait-Driven Judicial Duels (Very Rare: ~1.5% and max 2 per year globally)
  let annualDuels = 0;
  for (const char of postIdx.livingChars) {
    if (annualDuels >= 2) break;
    if (!char.isAlive || !char.rivalId || char.isImprisoned || char.isMonk) continue;
    const rival = postIdx.charById.get(char.rivalId);
    if (!rival || !rival.isAlive || rival.isImprisoned || rival.isMonk) continue;

    if (
      (char.personalityTraits.includes('Brave') || char.personalityTraits.includes('Wrathful')) &&
      prng.next() < 0.015
    ) {
      annualDuels++;
      const statsA = computeCharacterStats(char);
      const statsB = computeCharacterStats(rival);
      const winA = statsA.prowess + prng.range(1, 10) >= statsB.prowess + prng.range(1, 10);
      const victor = winA ? char : rival;
      const loser = winA ? rival : char;

      victor.prestige += 150;
      victor.dread = Math.min(100, victor.dread + 15);
      loser.stress += 40;
      if (!loser.physicalHealthTraits.includes('Scarred') && prng.next() < 0.6) {
        grantCharacterTrait(loser, 'Scarred', 'physicalHealthTraits');
      }

      newEvents.push({
        id: `hist_duel_${victor.id}_${y}`,
        year: y,
        title: `Judicial Duel: ${victor.name} Defeats ${loser.name}`,
        category: 'War & Conquest',
        description: `A bitter feud culminated in a formal trial by combat. ${victor.name} disarmed ${loser.name} in the list, winning great renown.`,
        primaryActorId: victor.id,
        secondaryActorId: loser.id,
        realmId: victor.realmId,
      });
    }
  }

  // 4. Active Schemes now advance and resolve every month inside advanceV17GrandStrategyStep (stepActivePlotsAndSchemes)

  // 5. Dynamic Inter-Realm Rivalry, Crown Reclamation & Border Wars
  const maxConcurrentWars = Math.max(1, Math.min(3, Math.floor((newState.realms?.length || 2) / 3)));
  if (!isInitialPeaceGraceActive(newState) && newState.realms.length >= 2 && (newState.activeWars?.length || 0) < maxConcurrentWars) {
    const rivalPairs: Array<{ atkRealmId: string; defRealmId: string; isReclamation: boolean }> = [];
    for (const r1 of newState.realms) {
      if ((postIdx.burgsByRealm.get(r1.id)?.length || 0) === 0) continue;
      if (r1.budget && r1.budget.bankruptcyUntilYear > y) continue;
      if ((r1.treasury || 0) < 140) continue;
      if (ClaimAndWarEngine.isRealmInActiveWar(r1.id, newState)) continue;
      const ruler1 = r1.rulerId ? postIdx.charById.get(r1.rulerId) : undefined;
      if (!ruler1 || !ruler1.isAlive || ruler1.age < 16) continue;
      for (const r2 of newState.realms) {
        if (r2.id === r1.id) continue;
        if ((postIdx.burgsByRealm.get(r2.id)?.length || 0) === 0) continue;
        const ruler2 = r2.rulerId ? postIdx.charById.get(r2.rulerId) : undefined;
        if (!ruler2 || !ruler2.isAlive || ruler1.spouseId === ruler2.id || ruler1.friendId === ruler2.id) continue;
        if (postIdx.warPairs.has(`${r1.id}|${r2.id}`)) continue;
        if (ClaimAndWarEngine.isTargetAlreadyOverwhelmedOrAttackerBusy(r1.id, r2.id, newState)) continue;
        if (RealmDiplomacyEngine.areRealmsAllied(r1.id, r2.id, newState)) continue;
        if (RealmDiplomacyEngine.isUnderTruce(r1.id, r2.id, newState)) continue;

        const hasReclamationClaimOnR2 = (ruler1.claims || []).some((cl) => {
          const h = newState.holdings?.find((hh) => hh.id === cl.holdingId);
          const owner = h ? postIdx.charById.get(h.ownerId) : undefined;
          return owner?.realmId === r2.id && (r2.id.startsWith('realm_sec') || Boolean(cl.isAncestral));
        });
        if (!hasReclamationClaimOnR2 && (r1.lastWarDeclaredYear ?? -999) + 3 > y) continue;

        const op = ruler1.opinions?.[ruler2.id] ?? 0;
        const diplomaticRel = RealmDiplomacyEngine.getRealmRelation(r1.id, r2.id, newState);
        const areEnemies = RealmDiplomacyEngine.areRealmsEnemies(r1.id, r2.id, newState);
        if (r2.sovereigntyCharter && !hasReclamationClaimOnR2) {
          const isGuarantor = r2.sovereigntyCharter.guarantorRealmIds.includes(r1.id);
          if (isGuarantor && !areEnemies && op > -80) continue;
          const isLargerBullyingSmall =
            (r1.countyIds?.length || 0) > (r2.countyIds?.length || 0) + 1;
          if (isLargerBullyingSmall && ruler1.rivalId !== ruler2.id && op > -75) {
            continue;
          }
        }
        if (hasReclamationClaimOnR2 || ruler1.rivalId === ruler2.id || areEnemies || op <= -30 || diplomaticRel <= -30) {
          rivalPairs.push({ atkRealmId: r1.id, defRealmId: r2.id, isReclamation: hasReclamationClaimOnR2 });
        }
      }
    }
    const reclamationPairs = rivalPairs.filter((p) => p.isReclamation);
    if (reclamationPairs.length > 0 && prng.next() < 0.65) {
      const chosen = prng.pick(reclamationPairs);
      const atkR = newState.realms.find((r) => r.id === chosen.atkRealmId);
      if (atkR) atkR.lastWarDeclaredYear = y;
      ClaimAndWarEngine.declareBorderWar(chosen.atkRealmId, chosen.defRealmId, newState);
    } else if (rivalPairs.length > 0 && prng.next() < 0.14) {
      const chosen = prng.pick(rivalPairs);
      const atkR = newState.realms.find((r) => r.id === chosen.atkRealmId);
      if (atkR) atkR.lastWarDeclaredYear = y;
      ClaimAndWarEngine.declareBorderWar(chosen.atkRealmId, chosen.defRealmId, newState);
    }
  }

  // 6. Rich World & Realm Historical Events (Tournaments, Trade Fairs, Summits, Synods, Omens)
  runAnnualWorldEvents(newState, y, prng, newEvents);

  // 7. Special Court Roles (Smuggler King, Exiled Claimant) & Bankruptcy Mercenary Mutinies
  for (const char of postIdx.livingChars) {
    if (!char.isAlive || char.isImprisoned) continue;

    if (char.role === 'Smuggler King') {
      const realmBurgs = postIdx.burgsByRealm.get(char.realmId) || [];
      const targetBurg = realmBurgs[0];
      if (targetBurg) {
        const skim = Math.min(12, Math.max(3, Math.round((targetBurg.treasury || 20) * 0.08)));
        targetBurg.treasury = Math.max(0, Math.round(((targetBurg.treasury || 0) - skim) * 10) / 10);
        char.treasury = Math.round(((char.treasury || 0) + skim) * 10) / 10;

        const realmPool = postIdx.livingByRealm.get(char.realmId) || [];
        const spymaster = realmPool.find((s) => !s.isImprisoned && s.role === 'Spymaster');
        if (spymaster && prng.next() < 0.32) {
          const detectRoll = rollDiceCheck({
            sides: 10,
            count: 2,
            modifier: Math.floor((spymaster.baseIntrigue || 10) / 3),
            statName: 'Intrigue',
            dc: 14,
          });
          if (detectRoll.tier === 'success' || detectRoll.tier === 'critical_success') {
            const champion =
              realmPool.find((ch) => ch.role === 'Court Champion' || ch.role === 'Marshal') ||
              spymaster;
            const combatRoll = rollDiceCheck({
              sides: 10,
              count: 2,
              modifier: Math.floor(((char.baseProwess || 10) - (champion.baseProwess || 10)) / 2),
              statName: 'Prowess Trial',
              dc: 12,
            });
            if (combatRoll.tier === 'success' || combatRoll.tier === 'critical_success') {
              char.prestige += 40;
              newEvents.push({
                id: `hist_smuggler_duel_win_${char.id}_${y}`,
                year: y,
                title: `Smuggler Trial by Combat: ${char.name}`,
                category: 'War & Conquest',
                description: `Exposed by Spymaster ${spymaster.name}, Smuggler King ${char.name} demanded Trial by Combat and bested ${champion.name} in the lists!`,
                primaryActorId: char.id,
                secondaryActorId: champion.id,
                realmId: char.realmId,
              });
            } else {
              char.isImprisoned = true;
              char.stress = Math.min(300, (char.stress || 0) + 45);
              newEvents.push({
                id: `hist_smuggler_caught_${char.id}_${y}`,
                year: y,
                title: `Smuggler Ring Broken: ${char.name}`,
                category: 'Dynastic Drama',
                description: `Spymaster ${spymaster.name} unmasked Smuggler King ${char.name}'s contraband ledgers; defeated in Trial by Combat, the syndicate lord was cast into the dungeon.`,
                primaryActorId: spymaster.id,
                secondaryActorId: char.id,
                realmId: char.realmId,
              });
            }
          }
        }
      }
    } else if (
      char.role === 'Exiled Claimant' &&
      !isInitialPeaceGraceActive(newState) &&
      (newState.activeWars?.length || 0) < maxConcurrentWars &&
      prng.next() < 0.22
    ) {
      const originRealm = postIdx.realmById.get(char.realmId);
      const sponsorRealm = (newState.realms || []).find(
        (r) =>
          r.id !== char.realmId &&
          (r.treasury || 0) >= 180 &&
          !(r.budget && r.budget.bankruptcyUntilYear > y) &&
          (r.lastWarDeclaredYear ?? -999) + 3 <= y &&
          !ClaimAndWarEngine.isRealmInActiveWar(r.id, newState) &&
          !originRealm?.sovereigntyCharter?.guarantorRealmIds.includes(r.id) &&
          (RealmDiplomacyEngine.getRealmRelation(r.id, char.realmId, newState) <= -15 ||
            RealmDiplomacyEngine.areRealmsEnemies(r.id, char.realmId, newState))
      );
      if (
        originRealm &&
        sponsorRealm &&
        !RealmDiplomacyEngine.isUnderTruce(sponsorRealm.id, originRealm.id, newState) &&
        !ClaimAndWarEngine.isTargetAlreadyOverwhelmedOrAttackerBusy(sponsorRealm.id, originRealm.id, newState)
      ) {
        const diploRoll = rollDiceCheck({
          sides: 10,
          count: 2,
          modifier: Math.floor((char.baseDiplomacy || 10) / 3),
          statName: 'Diplomacy',
          dc: 15,
        });
        if (diploRoll.tier === 'success' || diploRoll.tier === 'critical_success') {
          const alreadyWar = (newState.activeWars || []).some(
            (w) =>
              (w.attackerRealmId === sponsorRealm.id && w.defenderRealmId === originRealm.id) ||
              (w.attackerRealmId === originRealm.id && w.defenderRealmId === sponsorRealm.id)
          );
          if (!alreadyWar) {
            sponsorRealm.lastWarDeclaredYear = y;
            ClaimAndWarEngine.declareBorderWar(sponsorRealm.id, originRealm.id, newState);
            recordCharacterMemory(char, {
              year: y,
              type: 'pride',
              label: `Backed Claim vs. ${originRealm.name}`,
              detail: `Persuaded ${sponsorRealm.name} to back my ancestral claim against ${originRealm.name}.`,
            });
            newEvents.push({
              id: `hist_claimant_${char.id}_${y}`,
              year: y,
              title: `Exiled Claimant Strikes: ${char.name}`,
              category: 'War & Conquest',
              description: `Exiled Claimant ${char.name} convinced ${sponsorRealm.name} to launch an armed expedition pressing ancestral claims into ${originRealm.name}!`,
              primaryActorId: char.id,
              realmId: originRealm.id,
            });
          }
        }
      }
    }
  }

  // Crown Bankruptcy Mercenary Desertions & Frontier Raids
  for (const realm of newState.realms || []) {
    if (!realm.budget || realm.budget.bankruptcyUntilYear <= y) continue;
    const realmArmies = (newState.armies || []).filter((a) => {
      const cmdId = a.commanderId || a.attackerId;
      const cmd = cmdId ? postIdx.charById.get(cmdId) : undefined;
      return cmd?.realmId === realm.id && !a.isGarrison && a.strength > 40;
    });
    const profArmy = realmArmies.find((a) => (a.regiments || []).some((reg) => (reg.category as string) === 'Mercenary' || (a as any).isMercenary));
    if (profArmy && prng.next() < 0.25) {
      profArmy.regiments = (profArmy.regiments || []).filter((reg) => (reg.category as string) !== 'Mercenary');
      for (const reg of profArmy.regiments || []) {
        if (reg.category !== 'Levy') {
          reg.count = Math.max(5, Math.round(reg.count * 0.75));
          reg.morale = Math.max(5, Math.round(reg.morale * 0.6));
        }
      }
      profArmy.strength = Math.max(20, (profArmy.regiments || []).reduce((s, r) => s + r.count, 0));
      const rBurgs = postIdx.burgsByRealm.get(realm.id) || [];
      const frontierBurg = rBurgs.find((b) => !b.isCapital) || rBurgs[0];
      if (frontierBurg) {
        frontierBurg.devastation = Math.min(100, (frontierBurg.devastation || 0) + 5);
        frontierBurg.unrest = Math.min(100, (frontierBurg.unrest || 0) + 6);
        const loot = Math.min(12, Math.round((frontierBurg.treasury || 0) * 0.15));
        frontierBurg.treasury = Math.max(0, Math.round(((frontierBurg.treasury || 0) - loot) * 10) / 10);
      }
      newEvents.push({
        id: `hist_merc_mutiny_${realm.id}_${y}`,
        year: y,
        title: `Unpaid Mercenaries Mutiny in ${realm.name}`,
        category: 'Great Cataclysm',
        description: `With ${realm.name} in Crown Bankruptcy, unpaid men-at-arms deserted the colors and plundered ${frontierBurg?.name || 'the frontier'} for back-pay.`,
        realmId: realm.id,
      });
    }
  }

  // Trait-driven AI background chronicle resolution (up to 2 autonomous lords/year)
  const aiLords = postIdx.livingChars
    .filter(
      (c) =>
        !c.isImprisoned &&
        c.id !== newState.monarchId &&
        c.age >= 18 &&
        (c.role === 'Monarch' || c.role === 'Vassal Duke')
    )
    .slice(0, 8);
  let resolvedBgCount = 0;
  for (const lord of aiLords) {
    if (resolvedBgCount >= 2) break;
    if (prng.next() < 0.35) {
      const bg = resolveBackgroundChronicleEvent(lord, newState, () => prng.next());
      resolvedBgCount++;
      if (bg && prng.next() < 0.25) {
        newEvents.push({
          id: `hist_bg_${lord.id}_${y}`,
          year: y,
          title: `Court Matter: ${bg.eventTitle}`,
          category: 'Dynastic Drama',
          description: `${formatCharacterDisplayName(lord)} chose "${bg.chosenLabel}": ${bg.outcomeText}`,
          primaryActorId: lord.id,
          realmId: lord.realmId,
        });
      }
    }
  }

  if (!skipEndRecalc) {
    cleanupDeceasedAndEnsureSuccessors(newState);
    demoteUnlandedNoblesToClaimants(newState);
    const endIdx = buildWorldIndex(newState);
    recalculateCharacterRelationships(newState, endIdx);
    recalculateAllGravitas(newState, endIdx);
  }
}

export function advanceTimelineMonths(currentState: WorldState, monthsToAdvance: number): WorldState {
  const newState: WorldState = ensureV17WorldInitialized(cloneWorldState(currentState));
  const prng = new PRNG(`${newState.settings.seed}_m_${newState.currentYear}_${newState.month || 1}`);
  const newEvents: HistoricalEvent[] = [];

  const safeMonths = Math.max(1, Math.min(24, Math.round(monthsToAdvance || 1)));
  newState.month = newState.month || 1;
  for (let i = 0; i < safeMonths; i++) {
    try {
      const prevMonth = ((newState.month || 1) - 1) % 12;
      advanceV17GrandStrategyStep(newState, {
        skipCaravanProgress: false,
        skipInit: true,
        skipPostCleanup: true,
        skipAIAutonomy: true,
        skipAutonomousJustice: true,
        skipEconomySettlement: true,
      });
      stepAIAutonomy(newState, { monthsDelta: 1 });
      const activePlugins = getActiveOptionalPlugins(newState);
      if (activePlugins.length > 0) {
        for (const plugin of activePlugins) {
          if (plugin.onMonthlyRealmTick) {
            for (const r of newState.realms || []) {
              plugin.onMonthlyRealmTick(newState, r);
            }
          }
          if (plugin.onMonthlyCharacterTick) {
            for (const ch of newState.characters || []) {
              if (ch.isAlive !== false) {
                plugin.onMonthlyCharacterTick(newState, ch);
              }
            }
          }
        }
      }
      if ((newState.month || 1) % 3 === 1) {
        const justiceIdx = buildWorldIndex(newState);
        stepAutonomousJustice(newState, { idx: justiceIdx, onKillCharacter: killCharacter });
      }
      const nextMonth = ((newState.month || 1) - 1) % 12;

      // Sync season cleanly from canonical 12-month cycle (1-3 Spring, 4-6 Summer, 7-9 Autumn, 10-12 Winter)
      newState.currentSeason =
        nextMonth < 3 ? 'Spring' : nextMonth < 6 ? 'Summer' : nextMonth < 9 ? 'Autumn' : 'Winter';

      // Year rollover strictly when month 12 wraps to month 1
      if (nextMonth < prevMonth) {
        newState.currentYear += 1;
        runAnnualLifeAndPolitics(newState, newState.currentYear, prng, newEvents, true);
      }

      // Settle Crown Fisc, General Ledger & Cash Flow LAST so all monthly/annual events reconcile cleanly
      processDebtLeverageAndDefaults(newState, 1);
    } catch (err) {
      console.error('Non-fatal monthly simulation step error:', err);
      break;
    }
  }

  try {
    cleanupDeceasedAndEnsureSuccessors(newState);
    demoteUnlandedNoblesToClaimants(newState);
    const endIdx = buildWorldIndex(newState);
    recalculateCharacterRelationships(newState, endIdx);
    recalculateAllGravitas(newState, endIdx);
  } catch (err) {
    console.error('Non-fatal post-month cleanup error:', err);
  }
  if (newEvents.length > 0) {
    newState.history = [...newEvents, ...(newState.history || [])].slice(0, 650);
  }
  newState.loreEntities = refreshLoreEntities(newState);
  return newState;
}

export function advanceTimeline(currentState: WorldState, yearsToAdvance: number): WorldState {
  const newState: WorldState = ensureV17WorldInitialized(cloneWorldState(currentState));
  const safeYears = Math.max(1, Math.min(50, Math.round(yearsToAdvance || 1)));
  const prng = new PRNG(`${newState.settings.seed}_year_${newState.currentYear + safeYears}`);

  const targetYear = newState.currentYear + safeYears;
  const newEvents: HistoricalEvent[] = [];

  const stepsPerYear = safeYears >= 25 ? 1 : safeYears >= 5 ? 2 : 12;
  const monthsPerStep = Math.max(1, Math.round(12 / stepsPerYear));

  for (let y = newState.currentYear + 1; y <= targetYear; y++) {
    newState.currentYear = y;

    for (let m = 0; m < stepsPerYear; m++) {
      try {
        const isFinalStepOfYear = m === stepsPerYear - 1;
        advanceV17GrandStrategyStep(newState, {
          skipCaravanProgress: safeYears === 1,
          monthsDelta: monthsPerStep,
          skipInit: true,
          skipPostCleanup: true,
          skipEconomySettlement: isFinalStepOfYear,
        });
      } catch (err) {
        console.error(`Non-fatal simulation error in year ${y}:`, err);
        break;
      }
    }

    try {
      const isLastYear = y === targetYear;
      runAnnualLifeAndPolitics(newState, y, prng, newEvents, isLastYear);
      // Settle final period of the year AFTER annual events (Tournaments, Trade Fairs, Knightings)
      processDebtLeverageAndDefaults(newState, monthsPerStep);
    } catch (err) {
      console.error(`Non-fatal annual politics error in year ${y}:`, err);
    }
  }

  try {
    cleanupDeceasedAndEnsureSuccessors(newState);
    demoteUnlandedNoblesToClaimants(newState);
    const endIdx = buildWorldIndex(newState);
    recalculateCharacterRelationships(newState, endIdx);
    recalculateAllGravitas(newState, endIdx);
  } catch (err) {
    console.error('Non-fatal post-year cleanup error:', err);
  }

  newState.history = [...newEvents, ...(newState.history || [])].slice(0, 650);
  newState.currentYear = targetYear;
  newState.loreEntities = refreshLoreEntities(newState);

  return newState;
}

function refreshLoreEntities(state: WorldState) {
  const entities = [...state.loreEntities];
  const charById = new Map(state.characters.map((c) => [c.id, c]));

  for (const existing of entities) {
    if (!existing.characterId) continue;
    const char = charById.get(existing.characterId);
    if (char) {
      const houseText = formatHouseDisplayName(char.houseName, char.isNobleHouse);
      const standingLabel = char.isNobleHouse !== false && houseText !== 'Commoner'
        ? `noble of ${houseText}`
        : houseText;
      existing.summary = `${char.isAlive ? 'Reigning' : 'Late'} ${standingLabel} (Age ${char.age}) · ${char.houseMotto}.`;
    } else if (!existing.summary.startsWith('Late')) {
      existing.summary = `Late ${existing.summary.replace(/^(Reigning|Living)\s+/i, '')}`;
    }
  }

  for (const ev of state.history) {
    if (ev.category === 'Death' && ev.primaryActorId) {
      const existing = entities.find(
        (e) => e.characterId === ev.primaryActorId || e.id === `lore_${ev.primaryActorId}`
      );
      if (existing && !existing.summary.startsWith('Late')) {
        existing.summary = `Late ${existing.summary.replace(/^(Reigning|Living)\s+/i, '')} (d. ${ev.year})`;
      }
    }
  }

  for (const h of state.history.slice(0, 15)) {
    if (!entities.some((e) => e.name.includes(`Year ${h.year}: ${h.title}`))) {
      entities.push({
        id: `lore_dyn_${h.id}`,
        category: 'Chronicles & Historical Eras',
        name: `Year ${h.year}: ${h.title}`,
        summary: `[${h.category}] ${h.title} — Recorded in the royal annals of Year ${h.year}.`,
        body_markdown: `### Chronicle of Year ${h.year}\n- **Category**: ${h.category}\n\n### Recorded Account\n${h.description}`,
        tags: ['Chronicle', h.category],
      });
    }
  }

  return entities;
}