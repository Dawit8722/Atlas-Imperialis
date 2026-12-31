import { pushHistoricalEvent } from "../canonicalLedgerEngine";
import type { CommodityType } from '../../types/economy';
import { nextDeterministicId } from '../proceduralDepthCore';
import type {
  CompiledReligionProfile,
  InvestitureStance,
  PilgrimageRoute,
  ProceduralReligionSpec,
  SacredOrder,
  SacredRelic,
  TithePolicy,
} from '../../types/religion';
import type { Character, MercenaryCompany, Religion, WorldState } from '../../types/world';
import { CultureEngine } from '../culture/cultureEngine';
import {
  CLERGY_STRUCTURES,
  CORE_DOCTRINES,
  RELIGION_TENETS,
  SACRED_DOMAINS,
} from './religionDictionaries';
import { ReligionEngine, buildFallbackSpecFromLegacyReligion } from './religionEngine';
import { WorldNameRegistry, cleanEuphony, resolveLinguisticFamily } from '../namingEngine';
import { getCultureNamingBridge } from '../culture/cultureNamingBridge';
import {
  computeBeliefDistance,
  ensureBeliefSystemsInitialized,
  getBeliefSystem,
  stepBeliefSystemsAnnual,
  stepCalendarAndEconomyCouplings,
} from './beliefSystemEngine';
import { PRNG } from '../../utils/proceduralNoise';
import { evaluateDispositionBias } from '../dispositionEngine';

// ============================================================================
// RELIGION DYNAMICS, REFORMATION, PILGRIMAGES, RELICS & DECISION ALIGNMENT
// ============================================================================

export type DecisionAxis =
  | 'piety'
  | 'mercy'
  | 'zeal'
  | 'avarice'
  | 'honor_duel'
  | 'justice_fairness'
  | 'scholarship'
  | 'tolerance'
  | 'austerity'
  | 'diplomacy'
  | 'ambition'
  | 'marital_tradition'
  | 'free_labor';

export interface PersonalDecisionAlignmentResult {
  score: number;
  reasons: string[];
}

function deterministicFloat(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 100000) / 100000;
}

function gatherCharacterTraits(char: Character): Set<string> {
  const set = new Set<string>();
  for (const t of [
    ...(char.v17Traits || []),
    ...(char.personalityTraits || []),
    ...(char.lifestyleTraits || []),
  ]) {
    if (t) set.add(t);
  }
  return set;
}

/**
 * Evaluates how strongly an individual character favors or recoils from a decision
 * based on their personal Traits × Cultural Folkways × Religious Canon × Taboo Commodities.
 */
export function evaluatePersonalDecisionAlignment(
  char: Character,
  world: WorldState,
  axes: Partial<Record<DecisionAxis, number>>,
  involvedCommodities: CommodityType[] = []
): PersonalDecisionAlignmentResult {
  const traits = gatherCharacterTraits(char);
  const realm = world.realms?.find((r) => r.id === char.realmId);
  const cult = CultureEngine.getCompiledCulture(world, char.cultureId || realm?.cultureId || realm?.culture);
  const rel = ReligionEngine.getCompiledReligion(
    world,
    char.religionId || char.realmReligionId || realm?.religionId || realm?.religion
  );
  const reasons: string[] = [];
  let score = 0;

  const has = (t: string) => traits.has(t);
  const isCynical = has('Cynical') || has('Deceitful') || has('Arbitrary');
  const isZealous = has('Zealous') || has('Martyr-Bound') || has('Dogmatic');

  // 1. Piety & Clerical Deference
  if (axes.piety) {
    const w = axes.piety;
    let mod = 0;
    if (isZealous) mod += 14;
    if (has('Humble') || has('Temperate')) mod += 6;
    if (isCynical) mod -= 12;
    if (rel) {
      mod += Math.round((rel.pietyGainMult - 1) * 28);
      if (rel.clericalShareBonus > 0.02) mod += 4;
    }
    if ((char.piety || 0) >= 180) mod += 6;
    score += w * mod;
    if (Math.abs(w * mod) >= 8) {
      reasons.push(mod > 0 ? 'Conforms to devout conscience' : 'Clashes with skeptical temper');
    }
  }

  // 2. Mercy vs Harsh Retribution
  if (axes.mercy) {
    const w = axes.mercy;
    let mod = 0;
    if (has('Compassionate') || has('Forgiving') || has('Calm')) mod += 14;
    if (has('Sadistic') || has('Wrathful') || has('Callous') || has('Vengeful')) mod -= 16;
    if (cult?.folkwayIds.includes('wergild_fines') || cult?.folkwayIds.includes('hospitality_salt')) mod += 7;
    if (rel?.tabooIds.includes('sanctuary_ward_breach') || rel?.allowsLiberationCB) mod += 6;
    if (rel && rel.battleZealBonus >= 2) mod -= 5;
    score += w * mod;
    if (Math.abs(w * mod) >= 8) {
      reasons.push(mod > 0 ? 'Guided by clemency & restitution' : 'Hardened against leniency');
    }
  }

  // 3. Zeal & Militant Orthodoxy
  if (axes.zeal) {
    const w = axes.zeal;
    let mod = 0;
    if (isZealous) mod += 16;
    if (has('Brave') || has('Wrathful')) mod += 7;
    if (has('Craven') || has('Compassionate') || isCynical) mod -= 10;
    if (rel) {
      mod += rel.battleZealBonus * 7 + (rel.warDesireMult - 1) * 18 - rel.syncretismLevel * 6;
    }
    score += w * mod;
    if (Math.abs(w * mod) >= 8) {
      reasons.push(mod > 0 ? 'Driven by militant orthodoxy' : 'Resists dogmatic crusading');
    }
  }

  // 4. Avarice & Mercantile Gain
  if (axes.avarice) {
    const w = axes.avarice;
    let mod = 0;
    if (has('Greedy') || has('Ambitious') || has('Diligent')) mod += 13;
    if (has('Generous') || has('Content') || has('Humble')) mod -= 11;
    if (cult) {
      mod += Math.round((cult.tradeIncomeMult - 1) * 45);
      if (cult.preferredLifestyleDomain === 'Stewardship') mod += 5;
    }
    if (rel?.tabooIds.includes('usury') || rel?.tabooIds.includes('simony_sale_of_offices')) mod -= 7;
    score += w * mod;
    if (Math.abs(w * mod) >= 8) {
      reasons.push(mod > 0 ? 'Favors fiscal enrichment' : 'Shuns mercenary profit');
    }
  }

  // 5. Honor, Chivalry & Trial by Combat
  if (axes.honor_duel) {
    const w = axes.honor_duel;
    let mod = 0;
    if (has('Brave') || has('Proud') || has('Honest') || has('Chivalrous')) mod += 14;
    if (has('Craven') || has('Deceitful') || has('Shy')) mod -= 15;
    if (cult) {
      mod += cult.duelCultureBonus * 6;
      if (cult.folkwayIds.includes('trial_by_combat')) mod += 8;
    }
    if (rel?.tabooIds.includes('missile_dishonor') || rel?.tabooIds.includes('night_battle')) mod += 5;
    score += w * mod;
    if (Math.abs(w * mod) >= 8) {
      reasons.push(mod > 0 ? 'Upheld by martial honor' : 'Avoids personal duel risk');
    }
  }

  // 6. Justice, Legalism & Fairness
  if (axes.justice_fairness) {
    const w = axes.justice_fairness;
    let mod = 0;
    if (has('Just') || has('Honest')) mod += 15;
    if (has('Arbitrary') || has('Deceitful') || has('Greedy')) mod -= 15;
    if (cult?.folkwayIds.includes('brehon_oaths') || cult?.folkwayIds.includes('chancery_inquest_writs')) mod += 7;
    if (rel) mod += Math.round(rel.corruptionDetectionBonus * 40 + rel.trialBribeDcBonus * 2);
    score += w * mod;
    if (Math.abs(w * mod) >= 8) {
      reasons.push(mod > 0 ? 'Anchored in sworn assize law' : 'Tempers law with arbitrariness');
    }
  }

  // 7. Scholarship & Inquiry
  if (axes.scholarship) {
    const w = axes.scholarship;
    let mod = 0;
    if (has('Scholar') || has('Genius') || has('Quick') || has('Curious') || has('Diligent')) mod += 13;
    if (has('Slow') || has('Imbecile') || has('Stubborn')) mod -= 8;
    if (cult) mod += Math.round((cult.scholarXpMult - 1) * 40);
    if (rel) {
      mod += Math.round((rel.techResearchMult - 1) * 42);
      if (rel.tabooIds.includes('anatomical_study_taboo') || rel.tabooIds.includes('writing_oral_lore')) {
        mod -= 10;
      }
    }
    score += w * mod;
    if (Math.abs(w * mod) >= 8) {
      reasons.push(mod > 0 ? 'Prize natural & scriptorial inquiry' : 'Wary of forbidden inquiries');
    }
  }

  // 8. Tolerance & Pluralism
  if (axes.tolerance) {
    const w = axes.tolerance;
    let mod = 0;
    if (has('Gregarious') || has('Compassionate') || has('Calm') || isCynical) mod += 10;
    if (isZealous || has('Paranoid')) mod -= 12;
    if (rel) mod += rel.syncretismLevel * 8 + Math.round(rel.opinionVsOtherFaith * 0.35);
    if (cult?.folkwayIds.includes('toll_free_fairs') || cult?.folkwayIds.includes('hospitality_salt')) mod += 6;
    score += w * mod;
  }

  // 9. Austerity vs Indulgence
  if (axes.austerity) {
    const w = axes.austerity;
    let mod = 0;
    if (has('Temperate') || has('Humble') || has('Chaste')) mod += 13;
    if (has('Gluttonous') || has('Lustful') || has('Gregarious')) mod -= 13;
    if (rel?.tabooIds.includes('strong_drink') || rel?.tabooIds.includes('sumptuary_purple')) mod += 7;
    if (cult?.tabooGoods?.length) mod += 4;
    score += w * mod;
  }

  // 10. Diplomacy & Conciliation
  if (axes.diplomacy) {
    const w = axes.diplomacy;
    let mod = 0;
    if (has('Gregarious') || has('Calm') || has('Honest')) mod += 10;
    if (has('Wrathful') || has('Shy')) mod -= 10;
    if (cult?.preferredLifestyleDomain === 'Diplomacy') mod += 8;
    if (cult?.folkwayIds.includes('sanctuary_parley_stone') || cult?.folkwayIds.includes('fosterage_bonds')) mod += 6;
    score += w * mod;
  }

  // 11. Ambition & Dynasty Power
  if (axes.ambition) {
    const w = axes.ambition;
    let mod = 0;
    if (has('Ambitious') || has('Proud') || has('Brave')) mod += 14;
    if (has('Content') || has('Humble')) mod -= 14;
    if (cult?.preferredLifestyleDomain === 'Intrigue' || cult?.preferredLifestyleDomain === 'Martial') mod += 5;
    score += w * mod;
  }

  // 12. Marital & Courtship Canon Compliance
  if (axes.marital_tradition) {
    const w = axes.marital_tradition;
    let mod = 0;
    if (has('Chaste') || has('Loyal')) mod += 11;
    if (has('Lustful') || has('Seductive')) mod -= 12;
    if (rel?.unwedCourtshipPolicy === 'restricted') mod += 7;
    if (cult?.folkwayIds.includes('chaperoned_wardship')) mod += 6;
    if (rel?.unwedCourtshipPolicy === 'unregulated') mod -= 5;
    score += w * mod;
  }

  // 13. Free Labor vs Bonded Tribute
  if (axes.free_labor) {
    const w = axes.free_labor;
    let mod = 0;
    if (has('Compassionate') || has('Just')) mod += 9;
    if (has('Callous') || has('Greedy')) mod -= 8;
    if (rel?.laborPolicy === 'free_citizenry' || cult?.allowsFreeCityAsylum) mod += 14;
    if (rel?.laborPolicy === 'bonded_labor' || rel?.laborPolicy === 'captive_tribute') mod -= 12;
    score += w * mod;
  }

  // 14. Commodity Specialties & Sacred Taboos
  if (involvedCommodities.length > 0) {
    for (const comm of involvedCommodities) {
      if (rel?.tabooGoods?.includes(comm) || cult?.tabooGoods?.includes(comm)) {
        const penalty = isCynical ? -7 : -22;
        score += penalty;
        reasons.push(`Taboo commodity: ${comm}`);
      }
      if (rel?.liturgicalGoods?.includes(comm) || cult?.specialtyGoods?.includes(comm)) {
        score += 10;
        reasons.push(`Favored staple: ${comm}`);
      }
    }
  }

  let d1Add = 0;
  if (axes.avarice) d1Add += evaluateDispositionBias(char, 'fiscal_risk', world, score) * 14 * axes.avarice;
  if (axes.zeal || axes.ambition) {
    d1Add +=
      evaluateDispositionBias(char, 'war_utility', world, score) *
      12 *
      ((axes.zeal || 0) + (axes.ambition || 0));
  }
  if (axes.justice_fairness || axes.mercy) {
    d1Add +=
      evaluateDispositionBias(char, 'trial_severity', world, score) *
      12 *
      ((axes.justice_fairness || 0) - (axes.mercy || 0));
  }

  return { score: Math.round(score + d1Add), reasons };
}

const RELIC_PREFIXES = [
  'Gilded Casket of',
  'Chalice of',
  'Signet Ring of',
  'Illuminated Scroll of',
  'Consecrated Banner of',
  'Reliquary Hand of',
  'Bronze Astrolabe of',
  'Iron Nail of',
  'Veiled Mantle of',
  'Votive Crown of',
];

const RELIC_ORIGINS = [
  'the First Martyr',
  'the Desert Anchorite',
  'the Mother Abbey',
  'the Dawn-Council',
  'the Sea-Saint',
  'the Mountain Prophet',
  'the High Confessor',
  'the Founding Abbess',
];

const SACRED_ORDER_PREFIXES = [
  'Knights Hospitaller',
  'Templar Brothers',
  'Consecrated Wardens',
  'Militant Chapter',
  'Sovereign Order',
  'Vigilant Companions',
];

export function isReligionMilitantForOrder(world: WorldState, rel: Religion): boolean {
  const compiled = ReligionEngine.getCompiledReligion(world, rel.id);
  const zealousness = rel.zealousness ?? 50;
  const warMult = compiled?.warDesireMult ?? 1.0;
  const zealBonus = compiled?.battleZealBonus ?? 0;
  const text = `${rel.doctrine || ''} ${rel.deity || ''} ${(rel.tenets || []).join(' ')} ${rel.pilgrimageRite || ''} ${(rel.proceduralSpec?.ritualIds || []).join(' ')}`;
  const militantKeywords =
    /\b(crusad|martial|war|warlord|conquest|sword|wrath|valour|valor|militant|blood|spear|shield|steel|retribution|reclamation|zealot|jihad|righteous fury)\b/i.test(
      text
    );
  if (compiled?.allowsHolyReclamation) return true;
  if (warMult >= 1.15 || zealBonus >= 2) return true;
  if (zealousness >= 72 && warMult >= 1.02) return true;
  if (militantKeywords && zealousness >= 52 && warMult >= 0.92) return true;
  return false;
}

/**
 * Idempotently seeds Sacred Relics and Sacred Military Orders at simulation start.
 */
export function ensureSacredRelicsAndOrders(world: WorldState): void {
  const religions = world.religions || [];
  const burgs = world.burgs || [];
  if (religions.length === 0 || burgs.length === 0) return;
  const curYear = world.currentYear || 1042;

  if (!world.sacredRelics) world.sacredRelics = [];
  if (!world.pilgrimageRoutes) world.pilgrimageRoutes = [];
  if (!world.sacredOrders) world.sacredOrders = [];
  if (!world.mercenaryCompanies) world.mercenaryCompanies = [];

  if (world.sacredRelics.length === 0) {
    const usedNames = new Set<string>();
    religions.forEach((rel, idx) => {
      const seatBurg =
        burgs.find((b) => b.id === (rel.holySiteBurgId || rel.centerBurgId)) ||
        burgs.find((b) => b.religionId === rel.id && b.isCapital) ||
        burgs.find((b) => b.religionId === rel.id) ||
        burgs[idx % burgs.length];
      if (!seatBurg) return;

      const prefix = RELIC_PREFIXES[idx % RELIC_PREFIXES.length];
      const origin = RELIC_ORIGINS[(idx * 3 + seatBurg.name.length) % RELIC_ORIGINS.length];
      let relicName = `${prefix} ${origin}`;
      if (usedNames.has(relicName)) {
        relicName = `${prefix} ${seatBurg.name}`;
      }
      usedNames.add(relicName);

      const compiled = ReligionEngine.getCompiledReligion(world, rel.id);
      const relic: SacredRelic = {
        id: `relic_${rel.id}_${idx + 1}`,
        name: relicName,
        originReligionId: rel.id,
        originReligionName: rel.name,
        tier: idx < 3 ? 'Apex' : 'Major',
        holderBurgId: seatBurg.id,
        holderRealmId: seatBurg.stateId,
        createdYear: curYear - 120 - idx * 35,
        description: `Venerated sacred treasure of ${rel.name}, enshrined inside ${seatBurg.name}’s ${compiled?.sanctuaryNoun || 'sanctuary'}.`,
        pietyBonus: idx < 3 ? 25 : 15,
        pilgrimagePullBonus: idx < 3 ? 28 : 18,
      };
      world.sacredRelics!.push(relic);
    });
  }

  if (world.sacredOrders.length === 0) {
    const prng = new PRNG(`sacred_orders_${world.settings?.seed || curYear}`);
    const reg = new WorldNameRegistry(prng);
    const maxOrders = Math.min(3, Math.max(1, Math.ceil(religions.length * 0.45)));

    religions.forEach((rel, idx) => {
      if (!isReligionMilitantForOrder(world, rel)) return;
      if (world.sacredOrders!.length >= maxOrders) return;

      const compiled = ReligionEngine.getCompiledReligion(world, rel.id);
      const hqBurg =
        burgs.find((b) => b.id === (rel.holySiteBurgId || rel.centerBurgId)) ||
        burgs.find((b) => b.religionId === rel.id && (b.type === 'Border Fortress' || b.type === 'Ancient Sanctuary')) ||
        burgs.find((b) => b.religionId === rel.id) ||
        burgs[idx % burgs.length];
      if (!hqBurg) return;

      const cult = world.cultures?.find((c) => c.id === hqBurg.cultureId);
      const fam = resolveLinguisticFamily(cult?.name, cult?.linguisticFamily);
      const allowFem = Boolean(compiled?.femaleCommandersAllowed || compiled?.femaleClergyAllowed);
      const gmGender: 'Male' | 'Female' = allowFem && prng.next() < 0.35 ? 'Female' : 'Male';
      const gmFirst = reg.nextFirstName(fam, gmGender, `gm_${rel.id}`);
      const gmHouse = reg.nextHouseName(fam);
      const gmTitle = gmGender === 'Female' ? 'Grand Mistress' : 'Grand Master';
      const grandMasterName = `${gmTitle} ${gmFirst} ${gmHouse}`;

      const prefixIdx = Math.floor(prng.next() * SACRED_ORDER_PREFIXES.length);
      const orderPrefix = SACRED_ORDER_PREFIXES[prefixIdx];
      const rawDomainToken =
        compiled?.domainName?.split(/[\s&-]+/)[0] || rel.name.split(/\s+/).pop() || 'Light';
      const domainWord = rawDomainToken.replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, '') || 'Light';
      const orderName = `${orderPrefix} of the ${domainWord}`;
      const mercId = `merc_order_${rel.id}`;
      const strength = Math.round((340 + prng.next() * 200) / 10) * 10;
      const upkeepPerMonth = Math.round(11 + prng.next() * 7);
      const hiringFee = Math.round((75 + prng.next() * 55) / 5) * 5;

      const order: SacredOrder = {
        id: `order_${rel.id}`,
        name: orderName,
        religionId: rel.id,
        religionName: rel.name,
        headquartersBurgId: hqBurg.id,
        mercenaryCompanyId: mercId,
        foundedYear: curYear - 25 - Math.floor(prng.next() * 65),
        grandMasterName,
        zealBonus: Math.max(1, (compiled?.battleZealBonus || 0) + 1),
        strength,
      };
      world.sacredOrders!.push(order);

      if (!world.mercenaryCompanies!.some((mc) => mc.id === mercId)) {
        const mc: MercenaryCompany = {
          id: mercId,
          name: orderName,
          captainName: grandMasterName,
          captainTrait: 'Zealous',
          regimentType: 'Cavalry',
          homeBurgId: hqBurg.id,
          strength,
          maxStrength: strength + 120,
          upkeepPerMonth,
          hiringFee,
          unpaidMonths: 0,
          cultureId: cult?.id,
          originCulture: cult?.name || hqBurg.culture || 'Chivalric',
          specialtyTag: `${rel.name} Sacred Military Order`,
          description: `Consecrated martial brotherhood of ${rel.name}, headquartered in ${hqBurg.name} and sworn to defend the faithful.`,
          veterancy: Math.round(70 + prng.next() * 14),
          reputation: Math.round(72 + prng.next() * 16),
          isSacredOrder: true,
          religionId: rel.id,
        };
        world.mercenaryCompanies!.push(mc);
      }
    });
  }
}

/**
 * Transfers consecrated relics when a settlement falls to siege conquest.
 */
export function captureRelicOnSiege(
  world: WorldState,
  burgId: string,
  conquerorRealmId?: string
): void {
  const relics = world.sacredRelics || [];
  if (relics.length === 0 || !conquerorRealmId) return;

  const conqueror = world.realms?.find((r) => r.id === conquerorRealmId);
  if (!conqueror) return;
  const destBurg = world.burgs?.find((b) => b.id === conqueror.capitalBurgId);
  const besiegedBurg = world.burgs?.find((b) => b.id === burgId);
  const curYear = world.currentYear || 1042;

  for (const relic of relics) {
    if (relic.holderBurgId !== burgId) continue;

    if (conqueror.religionId === relic.originReligionId || !destBurg) {
      relic.holderRealmId = conqueror.id;
      relic.lastCapturedYear = curYear;
      continue;
    }

    // Translated / Looted by conqueror of rival faith
    relic.holderBurgId = destBurg.id;
    relic.holderRealmId = conqueror.id;
    relic.lastCapturedYear = curYear;

    const monarch = conqueror.rulerId
      ? world.characters?.find((c) => c.id === conqueror.rulerId)
      : undefined;
    if (monarch) {
      monarch.prestige = Math.min(2000, (monarch.prestige || 100) + 65);
    }

    if (!world.history) world.history = [];
    pushHistoricalEvent(world, {
      id: `hist_relic_capture_${curYear}_${relic.id}`,
      year: curYear,
      title: `Sacred Relic Seized: ${relic.name}`,
      category: 'Religious Schism',
      description: `Following the fall of ${besiegedBurg?.name || 'the shrine'}, forces of ${conqueror.name} seized the ${relic.name} (${relic.originReligionName}) and bore it in triumph to ${destBurg.name}.`,
      realmId: conqueror.id,
      primaryActorId: conqueror.rulerId,
      rootCauseTag: 'relic_captured',
    });
  }
}

function spawnProceduralSchismReligion(
  world: WorldState,
  parentRel: Religion,
  epicenterBurg: WorldState['burgs'][number],
  curYear: number,
  isSovereignSchism: boolean
): Religion | undefined {
  if ((world.religions?.length || 0) >= 10) return undefined;

  const r = deterministicFloat(`schism_${curYear}_${parentRel.id}_${epicenterBurg.id}`);
  const parentSpec: ProceduralReligionSpec =
    parentRel.proceduralSpec || buildFallbackSpecFromLegacyReligion(parentRel);
  const domain = SACRED_DOMAINS.find((d) => d.id === parentSpec.domainId) || SACRED_DOMAINS[0];

  const existingNames = new Set((world.religions || []).map((x) => x.name.toLowerCase()));
  const prefixChoices = isSovereignSchism
    ? ['Concordat', 'Crown', 'Patriarchal', 'Sovereign', 'Autocephalous']
    : ['Reformed', 'Observant', 'Purified', 'Vernacular', 'Renewed', 'Scriptural'];
  const prefix = prefixChoices[Math.floor(r * prefixChoices.length)];
  const noun = domain.nouns[Math.floor(((r * 7) % 1) * domain.nouns.length)] || domain.nouns[0];
  const adj = domain.adjectives[Math.floor(((r * 13) % 1) * domain.adjectives.length)] || domain.adjectives[0];
  const parentTail = parentRel.name.split(/\s+/).pop() || noun;

  const epicenterCulture = world.cultures?.find((c) => c.id === epicenterBurg.cultureId);
  const linguisticId =
    epicenterCulture?.proceduralSpec?.linguisticBaseId ||
    epicenterCulture?.linguisticFamily ||
    parentSpec.foundingCultureId;
  const bridge = getCultureNamingBridge(linguisticId);
  let rState = Math.max(1, Math.floor(r * 999983));
  const localPrng = () => {
    rState = (Math.imul(rState, 1664525) + 1013904223) >>> 0;
    return rState / 4294967296;
  };
  const culturalStem = cleanEuphony(bridge.generateEthnonymStem(localPrng));

  const candidateNames = [
    `${prefix} ${parentRel.name.split(/\s+/)[0]} of ${epicenterBurg.name}`,
    `${prefix} Synod of ${culturalStem}`,
    `${culturalStem} Covenant of the ${adj} ${noun}`,
    `${prefix} Creed of ${parentTail}`,
    `Observant ${adj} Order of ${epicenterBurg.name}`,
  ];
  let newName = candidateNames.find((c) => !existingNames.has(c.toLowerCase()));
  if (!newName) newName = `${prefix} Rite of ${epicenterBurg.name}`;

  const doctrinePool = isSovereignSchism
    ? ['reformed_sola_scriptura', 'legalistic_covenant', 'mercantile_stewardship']
    : ['reformed_sola_scriptura', 'apocalyptic_millenarianism', 'scholastic_rationalism', 'ascetic_renunciation'];
  const newDoctrineId = doctrinePool[Math.floor(((r * 11) % 1) * doctrinePool.length)];
  const newDoctrine = CORE_DOCTRINES.find((d) => d.id === newDoctrineId) || CORE_DOCTRINES[0];

  const newClergyId = isSovereignSchism
    ? 'autocephalous_church'
    : r > 0.5
    ? 'synod_elders'
    : 'mendicant_circles';
  const newClergy = CLERGY_STRUCTURES.find((c) => c.id === newClergyId) || CLERGY_STRUCTURES[0];

  const tenetIds = [...(parentSpec.tenetIds || []).slice(0, 2)];
  const reformTenets = isSovereignSchism
    ? ['lay_investiture_accord', 'vernacular_sermons', 'royal_divine_right']
    : ['vernacular_sermons', 'mendicant_poverty', 'heresy_disputation_inquest', 'universal_civic_freedom'];
  for (const tid of reformTenets) {
    if (tenetIds.length >= 4) break;
    const tDef = RELIGION_TENETS.find((t) => t.id === tid);
    if (!tDef) continue;
    if (tDef.excludesDoctrines?.includes(newDoctrineId)) continue;
    const conflict = tenetIds.some((id) => {
      const ex = RELIGION_TENETS.find((t) => t.id === id);
      return ex?.conflictsWith?.includes(tid) || tDef.conflictsWith?.includes(id);
    });
    if (!conflict) tenetIds.push(tid);
  }

  const newId = `religion_schism_${curYear}_${(world.religions?.length || 0) + 1}`;
  const schismPalette = ['#0891B2', '#65A30D', '#DB2777', '#7C3AED', '#D97706', '#2563EB'];
  const usedColors = new Set((world.religions || []).map((x) => x.color.toLowerCase()));
  const color = schismPalette.find((c) => !usedColors.has(c.toLowerCase())) || schismPalette[(world.religions?.length || 0) % schismPalette.length];

  const spec: ProceduralReligionSpec = {
    id: newId,
    theismId: parentSpec.theismId,
    domainId: parentSpec.domainId,
    clergyId: newClergy.id,
    doctrineId: newDoctrine.id,
    tenetIds,
    ritualIds: (parentSpec.ritualIds || []).slice(0, 2),
    canonFormId: isSovereignSchism ? 'edicts' : 'commentaries',
    tabooIds: (parentSpec.tabooIds || []).slice(0, 3),
    foundingCultureId: epicenterBurg.cultureId || parentSpec.foundingCultureId,
    holySeason: parentSpec.holySeason,
    centerBurgId: epicenterBurg.id,
    holySiteBurgIds: [epicenterBurg.id],
    customName: newName,
    customSymbol: parentRel.symbol,
    customColor: color,
    customDeity: parentRel.deity,
    originType: isSovereignSchism ? 'schismatic' : 'reformed',
    parentReligionId: parentRel.id,
    reformationYear: curYear,
    sacredTextChosen: `${isSovereignSchism ? 'Concordat' : 'Vernacular Confession'} of ${epicenterBurg.name}`,
    pilgrimageRiteChosen: domain.pilgrimageRites[(world.religions?.length || 1) % domain.pilgrimageRites.length],
  };

  const compiled = ReligionEngine.compileReligion(spec);
  const newRel: Religion = {
    id: newId,
    name: newName,
    deity: parentRel.deity,
    doctrine: `${newDoctrine.name} — ${newDoctrine.summary}`,
    sacredMyth: `${parentRel.sacredMyth} Renewed in ${curYear} at ${epicenterBurg.name} under ${compiled.sacredText}.`,
    holySiteBurgId: epicenterBurg.id,
    centerBurgId: epicenterBurg.id,
    symbol: parentRel.symbol,
    color,
    theologyFamily: `${domain.name} (${isSovereignSchism ? 'Schismatic' : 'Reformed'})`,
    clergyTitle: compiled.clergyTitle,
    sanctuaryNoun: compiled.sanctuaryNoun,
    sacredText: compiled.sacredText,
    pilgrimageRite: compiled.pilgrimageRite,
    tenets: tenetIds
      .map((tid) => RELIGION_TENETS.find((t) => t.id === tid)?.label)
      .filter((x): x is string => Boolean(x)),
    zealousness: Math.min(92, Math.max(48, (parentRel.zealousness || 60) + (isSovereignSchism ? 6 : 14))),
    proceduralSpec: spec,
  };

  if (!world.religions) world.religions = [];
  world.religions.push(newRel);
  return newRel;
}

/**
 * Quarterly systemic religious dynamics:
 * - Missionary conversion of foreign-faith settlements
 * - Active heresy pressure & Reformation Schisms
 * - Investiture Contest & Church Tithe tensions
 * - Dynamic Pilgrimage Routes (trade surges & piety)
 * - Sacred Military Orders reinforcement
 */
export function stepReligionDynamicsQuarterly(
  world: WorldState,
  quarters: number = 1
): void {
  const religions = world.religions || [];
  const burgs = world.burgs || [];
  const realms = world.realms || [];
  if (religions.length === 0 || burgs.length === 0 || realms.length === 0) return;

  ensureSacredRelicsAndOrders(world);
  ensureBeliefSystemsInitialized(world);
  stepCalendarAndEconomyCouplings(world);

  const curYear = world.currentYear || 1042;
  const relById = new Map(religions.map((r) => [r.id, r]));
  const realmById = new Map(realms.map((r) => [r.id, r]));
  const burgById = new Map(burgs.map((b) => [b.id, b]));
  const activeWars = world.activeWars || [];

  // Run vNext BeliefSystem annual drift, gene-diff schisms, myth promotion, canonization & synods once per year
  if ((world as any)._lastBeliefSystemAnnualYear !== curYear) {
    (world as any)._lastBeliefSystemAnnualYear = curYear;
    stepBeliefSystemsAnnual(world);
  }

  // 1. Update Clergy Dossier Investiture, Tithe, & Heresy Tracking per Realm
  for (const realm of realms) {
    const dossier = realm.clericalDossier ?? (realm.clericalDossier = { sacrilegePoints: 0 });
    if (!dossier.investitureStance) dossier.investitureStance = 'Clerical Investiture';
    if (!dossier.tithePolicy) dossier.tithePolicy = 'Standard Church Tithe';

    const rel = ReligionEngine.getCompiledReligion(world, realm.religionId || realm.religion);
    const estates = world.estatesByRealm?.[realm.id];
    const realmBurgs = burgs.filter((b) => b.stateId === realm.id);

    const activeHeresyBurgs = realmBurgs.filter((b) => b.hasHeresy);
    dossier.activeHeresyBurgCount = activeHeresyBurgs.length;

    // Investiture Contest & Tithe Grievance drift
    if (!dossier.isSchismatic) {
      const stance: InvestitureStance = dossier.investitureStance;
      const tithe: TithePolicy = dossier.tithePolicy;
      let tensionDelta = 0;

      if (stance === 'Free Investiture') {
        tensionDelta += 0.45 + Math.max(0, rel?.investitureTensionBonus || 0) * 0.18;
      } else {
        tensionDelta -= 0.4;
      }

      if (tithe === 'Heavy Crown Tithe') {
        tensionDelta += 0.35;
        if (estates?.estates?.Clergy) {
          estates.estates.Clergy.loyalty = Math.max(0, estates.estates.Clergy.loyalty - 0.3 * quarters);
        }
      } else if (tithe === 'Monastic Tax Exempt') {
        tensionDelta -= 0.4;
        if (estates?.estates?.Clergy) {
          estates.estates.Clergy.loyalty = Math.min(100, estates.estates.Clergy.loyalty + 0.3 * quarters);
        }
      }

      if (tensionDelta > 0) {
        dossier.sacrilegePoints = Math.min(180, (dossier.sacrilegePoints || 0) + tensionDelta * quarters);
        if (!dossier.lastSacrilegeReason && dossier.sacrilegePoints >= 25) {
          dossier.lastSacrilegeReason =
            stance === 'Free Investiture' ? 'lay investiture of bishoprics' : 'crown taxation of prebends';
        }
      } else if (tensionDelta < 0 && !dossier.warningIssuedYear && dossier.sacrilegePoints > 0) {
        dossier.sacrilegePoints = Math.max(0, dossier.sacrilegePoints + tensionDelta * quarters);
      }
    }

    // Sovereign Schism materializes into a distinct Schismatic Creed gradually when unresolved for >= 15 years
    if (
      dossier.isSchismatic &&
      realm.religionId &&
      relById.get(realm.religionId)?.proceduralSpec?.originType !== 'schismatic' &&
      curYear - (dossier.schismFoundedYear || curYear) >= 15
    ) {
      const parentRel = relById.get(realm.religionId);
      const capBurg = realmBurgs.find((b) => b.id === realm.capitalBurgId) || realmBurgs[0];
      if (parentRel && capBurg) {
        const schismRel = spawnProceduralSchismReligion(world, parentRel, capBurg, curYear, true);
        if (schismRel) {
          relById.set(schismRel.id, schismRel);
          realm.religionId = schismRel.id;
          realm.religion = schismRel.name;
          for (const rb of realmBurgs) {
            rb.religionId = schismRel.id;
            rb.hasHeresy = false;
            rb.heresySpreadPressure = 0;
          }
          if (!world.history) world.history = [];
          pushHistoricalEvent(world, {
            id: `hist_schism_formal_${curYear}_${realm.id}`,
            year: curYear,
            title: `Autocephalous Church Proclaimed: ${schismRel.name}`,
            category: 'Religious Schism',
            description: `${realm.name} formalized its Sovereign Schism in ${capBurg.name}, establishing the ${schismRel.name} (${schismRel.doctrine.split('—')[0].trim()}).`,
            realmId: realm.id,
            primaryActorId: realm.rulerId,
            rootCauseTag: 'sovereign_schism',
          });
        }
      }
    }

    // Majority-burg faith adoption when >= 65% of settlements (min 2) follow a new creed
    if (realmBurgs.length >= 2 && realm.id !== world.playerRealmId && !realm.lockedFromAutoSim) {
      const counts = new Map<string, number>();
      for (const rb of realmBurgs) {
        if (rb.religionId) counts.set(rb.religionId, (counts.get(rb.religionId) || 0) + 1);
      }
      let topRelId: string | undefined;
      let topCount = 0;
      for (const [rid, cnt] of counts.entries()) {
        if (cnt > topCount) {
          topCount = cnt;
          topRelId = rid;
        }
      }
      if (topRelId && topRelId !== realm.religionId && topCount / realmBurgs.length >= 0.75) {
        const targetRel = relById.get(topRelId);
        if (targetRel && deterministicFloat(`rconv_${curYear}_${realm.id}_${topRelId}`) < 0.06) {
          const oldRelName = realm.religion;
          realm.religionId = targetRel.id;
          realm.religion = targetRel.name;
          if (!world.history) world.history = [];
          pushHistoricalEvent(world, {
            id: `hist_realm_conv_${curYear}_${realm.id}`,
            year: curYear,
            title: `${realm.name} Embraces ${targetRel.name}`,
            category: 'Religious Schism',
            description: `With ${topCount} of ${realmBurgs.length} settlements practicing ${targetRel.name}, the court of ${realm.name} formally turned from ${oldRelName}.`,
            realmId: realm.id,
            primaryActorId: realm.rulerId,
            rootCauseTag: 'realm_conversion',
          });
        }
      }
    }
  }

  // 2. Missionary Conversion & Active Heresy Spread / Suppression
  for (const burg of burgs) {
    const realm = realmById.get(burg.stateId);
    if (!realm || !realm.religionId) continue;
    const realmRel = ReligionEngine.getCompiledReligion(world, realm.religionId);
    const burgRel = ReligionEngine.getCompiledReligion(world, burg.religionId);
    if (!realmRel) continue;

    // A) Missionary conversion of non-state-faith settlements (distance & minorityPolicy aware)
    if (burg.religionId && burg.religionId !== realm.religionId && !burg.isHolySite) {
      const realmBs = getBeliefSystem(world, realm.religionId);
      const burgBs = getBeliefSystem(world, burg.religionId);
      const bsDist = realmBs && burgBs ? computeBeliefDistance(realmBs, burgBs) : 0.5;
      const syncreticBrake = realmRel.syncretismLevel >= 2 ? 0.35 : realmRel.syncretismLevel === 1 ? 0.7 : 1.15;
      const policyMult =
        realm.minorityPolicy === 'EQUAL'
          ? 0.4
          : realm.minorityPolicy === 'FORCED_CONVERSION'
          ? 1.55
          : 1.0;
      const distMult = bsDist > 0.65 ? 0.8 : bsDist < 0.3 ? 1.25 : 1.0;
      const zealPush = (realmRel.warDesireMult >= 1.1 ? 1.25 : 1.0) * (1 + (realmRel.heresySuppressionBonus || 0));
      const targetBonus = realm.clericalDossier?.missionaryTargetBurgId === burg.id ? 2.2 : 1.0;
      const convChance = 0.003 * syncreticBrake * policyMult * distMult * zealPush * targetBonus * quarters;
      const roll = deterministicFloat(`miss_${curYear}_${world.month}_${burg.id}`);
      if (roll < convChance) {
        const oldName = burgRel?.name || 'the Old Faith';
        burg.minorityReligionId = burg.religionId;
        burg.minorityReligion = oldName;
        burg.religionId = realm.religionId;
        burg.unrest = Math.min(100, (burg.unrest || 0) + 4);
        if (realm.clericalDossier?.missionaryTargetBurgId === burg.id) {
          realm.clericalDossier.missionaryTargetBurgId = undefined;
        }
        if (!world.history) world.history = [];
        pushHistoricalEvent(world, {
          id: `hist_conv_${curYear}_${burg.id}`,
          year: curYear,
          title: `Missionaries Convert ${burg.name} to ${realmRel.name}`,
          category: 'Religious Schism',
          description: `Preachers and ${realmRel.clergyPlural} backed by ${realm.name} won the parishes of ${burg.name} away from ${oldName}.`,
          realmId: realm.id,
          rootCauseTag: 'missionary_conversion',
        });
      }
    }

    // B) Active Heresy Spread, Suppression, or Gradual Reformation Schism
    if (burg.hasHeresy) {
      if (!burg.heresyOriginYear) burg.heresyOriginYear = curYear;
      const suppression = (realmRel.heresySuppressionBonus || 0) + (realm.clericalDossier?.tithePolicy === 'Monastic Tax Exempt' ? 0.08 : 0);
      const unrestFeed = (burg.unrest || 0) > 55 ? 1.2 : 0.35;
      const heavyTitheFeed = realm.clericalDossier?.tithePolicy === 'Heavy Crown Tithe' ? 0.9 : 0;
      const netPressureDelta = (unrestFeed + heavyTitheFeed + 0.6 * realmRel.heresyRateMult - suppression * 8) * quarters;

      burg.heresySpreadPressure = Math.max(
        0,
        Math.min(100, (burg.heresySpreadPressure || 20) + netPressureDelta)
      );

      // Suppression path if clerical zeal / disputation tribunals prevail
      if (burg.heresySpreadPressure <= 5 || (suppression >= 0.22 && (burg.unrest || 0) < 25 && deterministicFloat(`sup_${curYear}_${burg.id}`) < 0.14)) {
        burg.hasHeresy = false;
        burg.heresySpreadPressure = 0;
        burg.heresyOriginYear = undefined;
        burg.heresySectName = undefined;
        continue;
      }

      // Reformation Schism path requires prolonged heresy across at least 28 years + 35-year world cooldown
      const existingHeresyCount = realm.clericalDossier?.activeHeresyBurgCount || 1;
      const cooldownOk = (world.lastReformationSchismYear ?? -999) + 35 <= curYear;
      if (
        cooldownOk &&
        curYear - burg.heresyOriginYear >= 28 &&
        (burg.heresySpreadPressure >= 98 || (existingHeresyCount >= 4 && burg.heresySpreadPressure >= 88)) &&
        world.religions.length < 10 &&
        deterministicFloat(`ref_${curYear}_${burg.id}`) < 0.025
      ) {
        const parentRel = relById.get(burg.religionId || realm.religionId);
        if (parentRel) {
          const reformedRel = spawnProceduralSchismReligion(world, parentRel, burg, curYear, false);
          if (reformedRel) {
            world.lastReformationSchismYear = curYear;
            relById.set(reformedRel.id, reformedRel);
            // Convert all heretical burgs in this realm to the new Reformed Church
            for (const rb of burgs) {
              if (rb.stateId === realm.id && (rb.hasHeresy || rb.id === burg.id)) {
                rb.religionId = reformedRel.id;
                rb.hasHeresy = false;
                rb.heresySpreadPressure = 0;
                rb.heresySectName = undefined;
                rb.heresyOriginYear = undefined;
                rb.unrest = Math.max(0, (rb.unrest || 0) - 8);
              }
            }
            if (!world.history) world.history = [];
            pushHistoricalEvent(world, {
              id: `hist_reformation_${curYear}_${reformedRel.id}`,
              year: curYear,
              title: `Reformation Schism: The ${reformedRel.name} Proclaimed in ${burg.name}`,
              category: 'Religious Schism',
              description: `Outgrowing underground conventicles (${burg.heresySectName || 'dissident preachers'}), reformists in ${burg.name} broke permanently from ${parentRel.name} to establish the ${reformedRel.name}!`,
              realmId: realm.id,
              rootCauseTag: 'reformation_schism',
            });
          }
        }
      }
    }
  }

  // 3. Recompute Dynamic Pilgrimage Routes (Holy Sites + Relic Shrines)
  const seasonIdx = Math.floor(((world.month || 1) - 1) / 3) % 4;
  const activeSeason: ('Spring' | 'Summer' | 'Autumn' | 'Winter') = (['Winter', 'Spring', 'Summer', 'Autumn'] as const)[seasonIdx];
  const relicsByBurg = new Map<string, SacredRelic[]>();
  for (const relic of world.sacredRelics || []) {
    const arr = relicsByBurg.get(relic.holderBurgId) || [];
    arr.push(relic);
    relicsByBurg.set(relic.holderBurgId, arr);
  }

  const nextRoutes: PilgrimageRoute[] = [];
  for (const rel of religions) {
    const compiled = ReligionEngine.getCompiledReligion(world, rel.id);
    const shrineBurg =
      burgs.find((b) => b.id === (rel.holySiteBurgId || rel.centerBurgId)) ||
      burgs.find((b) => b.religionId === rel.id && b.isHolySite);
    if (!shrineBurg) continue;

    const shrineRelics = relicsByBurg.get(shrineBurg.id) || [];
    const relicPull = shrineRelics.reduce((s, r) => s + r.pilgrimagePullBonus, 0);
    const basePull = (compiled?.pilgrimagePullMult || 1.0) * (35 + relicPull);
    const isShrineSieged = (world.activeSieges || []).some((s) => s.holdingId === shrineBurg.id);
    if (isShrineSieged || (shrineBurg.devastation || 0) >= 75) continue;

    // Select up to 2 faithful sender realms/burgs per religion
    const faithfulRealms = realms
      .filter((r) => r.religionId === rel.id && r.capitalBurgId && r.capitalBurgId !== shrineBurg.id)
      .slice(0, 2);

    for (const srcRealm of faithfulRealms) {
      const srcBurg = burgById.get(srcRealm.capitalBurgId);
      if (!srcBurg) continue;
      const atWarWithHost = activeWars.some(
        (w) =>
          (w.attackerRealmId === srcRealm.id && w.defenderRealmId === shrineBurg.stateId) ||
          (w.defenderRealmId === srcRealm.id && w.attackerRealmId === shrineBurg.stateId)
      );
      if (atWarWithHost) continue;

      const seasonalBonus = compiled?.holySeason === activeSeason ? 1.4 : 1.0;
      const intensity = Math.min(100, Math.round(basePull * seasonalBonus));
      const tradeSurgeGold = Math.round((intensity * 0.28 + (shrineBurg.population || 2000) / 1500) * 10) / 10;

      nextRoutes.push({
        id: `pilgrim_${srcBurg.id}_to_${shrineBurg.id}`,
        fromRealmId: srcRealm.id,
        fromBurgId: srcBurg.id,
        toBurgId: shrineBurg.id,
        religionId: rel.id,
        pilgrimIntensity: intensity,
        tradeSurgeGold,
        activeSeason,
      });
    }
  }
  world.pilgrimageRoutes = nextRoutes;

  // 3B. Track followerBurgsCount, Occupied Holy Site zealTension, & Heresy/Printing Press diffusion
  const burgCountByRelId = new Map<string, number>();
  for (const b of burgs) {
    if (b.religionId) burgCountByRelId.set(b.religionId, (burgCountByRelId.get(b.religionId) || 0) + 1);
    if (b.minorityReligionId && b.minorityReligionId !== b.religionId) {
      burgCountByRelId.set(b.minorityReligionId, (burgCountByRelId.get(b.minorityReligionId) || 0) + 1);
    }
  }
  for (const rel of religions) {
    rel.followerBurgsCount = burgCountByRelId.get(rel.id) || 0;
    const holyBurg = rel.holySiteBurgId ? burgById.get(rel.holySiteBurgId) : undefined;
    const holyRealm = holyBurg ? realmById.get(holyBurg.stateId) : undefined;
    const zealNorm = (rel.zealousness ?? 55) / 100;
    const docText = (rel.doctrine || '').toLowerCase();
    const docMult = /militant|crusad|millenarian/.test(docText) ? 1.35 : /pacifist|syncret/.test(docText) ? 0.6 : 1.0;

    if (holyRealm && holyRealm.religionId && holyRealm.religionId !== rel.id) {
      const prevTension = rel.zealTension || 0;
      const gain = Math.max(1, Math.round((1.2 + zealNorm * 2.5) * docMult * quarters));
      rel.zealTension = Math.min(100, prevTension + gain);
      const bandChanged =
        (prevTension < 35 && rel.zealTension >= 35) ||
        (prevTension < 70 && rel.zealTension >= 70);
      if (bandChanged && deterministicFloat(`hs_evt_${curYear}_${rel.id}_${rel.zealTension}`) < 0.85) {
        const shrineName = holyBurg?.name || 'the shrine';
        const variant = Math.floor(deterministicFloat(`hs_var_${curYear}_${rel.id}`) * 3);
        const isHigh = rel.zealTension >= 70;
        const titles = isHigh
          ? [
              `Crusading Vows Sworn for ${shrineName} (${rel.name})`,
              `Pilgrims' Lament Ignites ${rel.name} Against ${holyRealm.name}`,
              `Call to Reclaim ${shrineName} Echoes Across ${rel.name}`,
            ]
          : [
              `Sermons Mourn ${shrineName} Under ${holyRealm.name}`,
              `Rising Pilgrimage Friction Around ${shrineName}`,
              `${rel.name} Faithful Stir Over Occupied ${shrineName}`,
            ];
        if (!world.history) world.history = [];
        pushHistoricalEvent(world, {
          id: `hist_holysite_occ_${curYear}_${rel.id}_${isHigh ? 'hi' : 'mid'}`,
          year: curYear,
          title: titles[variant],
          category: 'Religious Schism',
          description: `With ${shrineName} governed by ${holyRealm.name}, devotional tension within ${rel.name} reached ${rel.zealTension}/100${isHigh ? ', pressing co-religionist crowns toward armed reclamation.' : ', drawing somber vigils and fiery sermons from border abbeys.'}`,
          realmId: holyRealm.id,
          rootCauseTag: 'holy_site_occupied',
        });
      }
    } else if ((rel.zealTension || 0) > 0) {
      const decay = Math.max(1, Math.round((1.5 + (1 - zealNorm) * 2) * quarters));
      rel.zealTension = Math.max(0, (rel.zealTension || 0) - decay);
    }
  }

  // Spread heresy along trade corridors (2x faster if Printing Press active & no Crown Censorship)
  const printingActive = Object.keys(world.techState?.firstMoverByTech || {}).some((id) =>
    /printing|moveable_type_press/i.test(id)
  );
  const tradeRoutes = world.tradeNetwork?.routes || [];
  const heresySourceBurgs = burgs.filter((b) => b.hasHeresy);
  if (heresySourceBurgs.length > 0 && tradeRoutes.length > 0) {
    for (const src of heresySourceBurgs.slice(0, 6)) {
      for (const tr of tradeRoutes) {
        const nbrId = tr.fromBurgId === src.id ? tr.toBurgId : tr.toBurgId === src.id ? tr.fromBurgId : undefined;
        if (!nbrId) continue;
        const nbr = burgById.get(nbrId);
        if (!nbr || nbr.hasHeresy) continue;
        const nRealm = realmById.get(nbr.stateId);
        const censored = Boolean(nRealm?.realmLaws?.censorship || nRealm?.realmLaws?.activeLawCodes?.includes('Crown Censorship'));
        const spreadChance = 0.006 * (printingActive ? 2.0 : 1.0) * (censored ? 0.4 : 1.0) * quarters;
        if (deterministicFloat(`heresy_tr_${curYear}_${world.month}_${src.id}_${nbr.id}`) < spreadChance) {
          nbr.hasHeresy = true;
          nbr.heresySectName = src.heresySectName || 'Reformist Conventicle';
          nbr.unrest = Math.min(100, (nbr.unrest || 0) + 6);
        }
      }
    }
  }

  // 4. Maintain Sacred Military Orders Strength & Headquarters
  for (const order of world.sacredOrders || []) {
    const mc = world.mercenaryCompanies?.find((m) => m.id === order.mercenaryCompanyId);
    if (!mc) continue;
    const hq = burgById.get(order.headquartersBurgId);
    if (hq && !mc.contractedRealmId) {
      mc.homeBurgId = hq.id;
    }
    if (!mc.contractedRealmId && mc.strength < mc.maxStrength) {
      mc.strength = Math.min(mc.maxStrength, mc.strength + Math.round(18 * quarters));
    }
    order.strength = mc.strength;
  }

  // 5. Frontier Syncretic Folkways (peaceful mixed-religion towns soften sectarian friction)
  for (const burg of burgs) {
    if (!burg.minorityReligionId || burg.minorityReligionId === burg.religionId) continue;
    if ((burg.devastation || 0) >= 40 || burg.hasHeresy) continue;
    const realm = realmById.get(burg.stateId);
    if (!realm) continue;
    const atWar = activeWars.some((w) => w.attackerRealmId === realm.id || w.defenderRealmId === realm.id);
    if (atWar) continue;

    // Gentle syncretic easing of sectarian unrest
    if ((burg.unrest || 0) > 8) {
      burg.unrest = Math.max(0, Math.round(((burg.unrest || 0) - 0.35 * quarters) * 10) / 10);
    }

    // Rare chronicled local syncretic shrine / folkway synthesis
    const syncRoll = deterministicFloat(`sync_${curYear}_${world.month}_${burg.id}`);
    if (syncRoll < 0.006 * quarters && !burg.syncreticFolkwayNoted) {
      const majName = relById.get(burg.religionId || '')?.name || 'the Crown Faith';
      const minName = relById.get(burg.minorityReligionId)?.name || 'the Old Faith';
      burg.syncreticFolkwayNoted = true;
      if (!world.history) world.history = [];
      pushHistoricalEvent(world, {
        id: `hist_syncret_${curYear}_${burg.id}`,
        year: curYear,
        title: `Frontier Syncretism in ${burg.name}`,
        category: 'Religious Schism',
        description: `Generations of peaceful trade in ${burg.name} blended rites of ${majName} and ${minName} into shared local feast days, easing sectarian tension.`,
        realmId: realm.id,
        rootCauseTag: 'frontier_syncretism',
      });
    }
  }

  // 6. Ecumenical Reconciliation Councils (peaceful schismatic/reformed & parent realms mend the rift)
  if (realms.length >= 2) {
    const activeWarRealmSet = new Set<string>();
    for (const w of activeWars) {
      activeWarRealmSet.add(w.attackerRealmId);
      activeWarRealmSet.add(w.defenderRealmId);
    }
    const reconciledThisYear = new Set<string>();
    for (const r of realms) {
      if (!r.religionId || activeWarRealmSet.has(r.id) || reconciledThisYear.has(r.id)) continue;
      const rel = relById.get(r.religionId);
      const parentId = rel?.proceduralSpec?.parentReligionId;
      if (!parentId || (rel.proceduralSpec?.originType !== 'schismatic' && rel.proceduralSpec?.originType !== 'reformed')) {
        continue;
      }
      const parentRel = relById.get(parentId);
      if (!parentRel) continue;
      const parentRealm = realms.find((pr) => pr.id !== r.id && pr.religionId === parentId && !activeWarRealmSet.has(pr.id));
      if (!parentRealm) continue;
      if (r.clericalDossier?.lastReconciliationYear && curYear - r.clericalDossier.lastReconciliationYear < 12) continue;

      const roll = deterministicFloat(`ecum_${curYear}_${r.id}_${parentId}`);
      if (roll < 0.035) {
        if (!r.clericalDossier) r.clericalDossier = { sacrilegePoints: 0 };
        r.clericalDossier.lastReconciliationYear = curYear;
        // Sign toleration accord; rare full communion if relation is warm or realm is peaceful
        const fullCommunion = roll < 0.012 && !r.lockedFromAutoSim && r.id !== world.playerRealmId;
        if (fullCommunion) {
          r.religionId = parentRel.id;
          r.religion = parentRel.name;
          r.clericalDossier.isSchismatic = false;
          r.clericalDossier.isExcommunicated = false;
          for (const rb of burgs) {
            if (rb.stateId === r.id && rb.religionId === rel.id) {
              rb.minorityReligionId = rel.id;
              rb.religionId = parentRel.id;
              rb.unrest = Math.max(0, (rb.unrest || 0) - 5);
            }
          }
        } else {
          for (const rb of burgs) {
            if (rb.stateId === r.id || rb.stateId === parentRealm.id) {
              rb.unrest = Math.max(0, Math.round(((rb.unrest || 0) - 2) * 10) / 10);
            }
          }
        }
        reconciledThisYear.add(r.id);
        reconciledThisYear.add(parentRealm.id);
        if (!world.history) world.history = [];
        pushHistoricalEvent(world, {
          id: `hist_ecum_${curYear}_${r.id}`,
          year: curYear,
          title: fullCommunion
            ? `Council of Reunion: ${r.name} Returns to ${parentRel.name}`
            : `Ecumenical Accord Between ${r.name} and ${parentRealm.name}`,
          category: 'Religious Schism',
          description: fullCommunion
            ? `Bishops and envoys from ${r.name} and ${parentRealm.name} ended the long breach, restoring ${r.name} to communion with ${parentRel.name}.`
            : `Clerics of ${rel.name} and ${parentRel.name} convened a council of toleration, quieting border polemics and easing parish unrest.`,
          realmId: r.id,
          rootCauseTag: fullCommunion ? 'ecumenical_reunion' : 'ecumenical_toleration',
        });
      }
    }
  }
}

export function setRealmEcclesiasticalPolicy(
  world: WorldState,
  realmId: string,
  updates: { investitureStance?: InvestitureStance; tithePolicy?: TithePolicy }
): WorldState {
  const realms = world.realms || [];
  const realm = realms.find((r) => r.id === realmId);
  if (!realm) return world;

  const curYear = world.currentYear || 1042;
  const prevDossier = realm.clericalDossier || { sacrilegePoints: 0 };
  const nextDossier = {
    ...prevDossier,
    ...(updates.investitureStance ? { investitureStance: updates.investitureStance } : {}),
    ...(updates.tithePolicy ? { tithePolicy: updates.tithePolicy } : {}),
    lastPolicyChangeYear: curYear,
  };

  const changeParts: string[] = [];
  if (updates.investitureStance && updates.investitureStance !== prevDossier.investitureStance) {
    changeParts.push(`Investiture proclaimed as ${updates.investitureStance}`);
  }
  if (updates.tithePolicy && updates.tithePolicy !== prevDossier.tithePolicy) {
    changeParts.push(`Church fiscal edict set to ${updates.tithePolicy}`);
  }

  const nextHistory =
    changeParts.length > 0
      ? [
          {
            id: nextDeterministicId(world, `hist_eccles_${realmId}`),
            year: curYear,
            title: `Ecclesiastical Edict in ${realm.name}`,
            category: 'Religious Schism' as const,
            description: `${realm.name} decreed a royal ecclesiastical settlement: ${changeParts.join(' and ')}.`,
            realmId,
            rootCauseTag: 'ecclesiastical_policy',
          },
          ...(world.history || []),
        ]
      : world.history;

  return {
    ...world,
    realms: realms.map((r) =>
      r.id === realmId ? { ...r, clericalDossier: nextDossier } : r
    ),
    history: nextHistory,
  };
}

