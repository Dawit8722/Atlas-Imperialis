import { pushHistoricalEvent } from "../canonicalLedgerEngine";
import type {
  CompiledReligionProfile,
  CompanionshipPolicy,
  CourtshipLawPolicy,
  CultureLawOverrides,
  EffectiveReligiousSocialLaws,
  HouseholdCharter,
  LaborStatusPolicy,
  ProceduralReligionSpec,
  ReligionMechanics,
  UnwedLineagePolicy,
} from '../../types/religion';
import type { Religion, WorldState } from '../../types/world';
import { nextDeterministicId, worldRand } from '../proceduralDepthCore';
import {
  CANON_FORMS,
  CLERGY_STRUCTURES,
  CORE_DOCTRINES,
  RELIGION_TENETS,
  SACRED_DOMAINS,
  SACRED_RITUALS_DICT,
  SACRED_TABOOS,
  THEISM_DICTIONARY,
  type SacredRitualDef,
  type SacredTabooDef,
  type TenetDef,
} from './religionDictionaries';
import { getCultureNamingBridge } from '../culture/cultureNamingBridge';
import { cleanEuphony } from '../namingEngine';
import { createDiceRng, rollDiceCheck, statToDiceModifier } from '../diceEngine';

// ============================================================================
// THE RELIGION COMPILER ENGINE (V17.5 — O(1) Cached Profile & Social Law)
// ============================================================================

function religionSpecFingerprint(spec: ProceduralReligionSpec): string {
  const tenets = spec.tenetIds ? spec.tenetIds.join(',') : '';
  const rituals = spec.ritualIds ? spec.ritualIds.join(',') : '';
  const taboos = spec.tabooIds ? spec.tabooIds.join(',') : '';
  const sites = spec.holySiteBurgIds ? spec.holySiteBurgIds.join(',') : '';
  return `${spec.id}|${spec.customName || ''}|${spec.theismId}|${spec.domainId}|${spec.clergyId}|${spec.doctrineId}|${spec.canonFormId}|${tenets}|${rituals}|${taboos}|${spec.sacredTextChosen || ''}|${spec.pilgrimageRiteChosen || ''}|${spec.holySeason || ''}|${spec.centerBurgId || ''}|${sites}|${spec.originType || ''}|${spec.parentReligionId || ''}|${spec.reformationYear ?? ''}`;
}

export class ReligionEngine {
  private static compiledReligions = new Map<string, CompiledReligionProfile>();
  private static specFingerprints = new Map<string, string>();
  private static religionArrayIndex = new WeakMap<
    Religion[],
    { len: number; byIdOrLower: Map<string, Religion> }
  >();

  static clearCache(): void {
    this.compiledReligions.clear();
    this.specFingerprints.clear();
  }

  private static findReligionFast(
    world: WorldState,
    religionIdOrName: string
  ): Religion | undefined {
    const arr = world.religions;
    if (!arr || arr.length === 0) return undefined;
    let entry = this.religionArrayIndex.get(arr);
    if (!entry || entry.len !== arr.length) {
      const byIdOrLower = new Map<string, Religion>();
      for (let i = 0; i < arr.length; i++) {
        const r = arr[i];
        if (r.id && !byIdOrLower.has(r.id)) byIdOrLower.set(r.id, r);
        if (r.name) {
          const lower = r.name.trim().toLowerCase();
          if (lower && !byIdOrLower.has(lower)) byIdOrLower.set(lower, r);
        }
      }
      entry = { len: arr.length, byIdOrLower };
      this.religionArrayIndex.set(arr, entry);
    }
    return entry.byIdOrLower.get(religionIdOrName) ?? entry.byIdOrLower.get(religionIdOrName.trim().toLowerCase());
  }

  static compileReligion(spec: ProceduralReligionSpec): CompiledReligionProfile {
    const fp = religionSpecFingerprint(spec);
    if (
      this.compiledReligions.has(spec.id) &&
      this.specFingerprints.get(spec.id) === fp
    ) {
      return this.compiledReligions.get(spec.id)!;
    }

    const theism =
      THEISM_DICTIONARY.find((t) => t.id === spec.theismId) ||
      THEISM_DICTIONARY[0];
    const domain =
      SACRED_DOMAINS.find((d) => d.id === spec.domainId) || SACRED_DOMAINS[0];
    const clergy =
      CLERGY_STRUCTURES.find((c) => c.id === spec.clergyId) ||
      CLERGY_STRUCTURES[0];
    const doctrine =
      CORE_DOCTRINES.find((d) => d.id === spec.doctrineId) || CORE_DOCTRINES[0];
    const canon =
      CANON_FORMS.find((cf) => cf.id === spec.canonFormId) || CANON_FORMS[0];
    const tenets = (spec.tenetIds || [])
      .map((id) => RELIGION_TENETS.find((t) => t.id === id))
      .filter((t): t is TenetDef => Boolean(t));
    const rituals = (spec.ritualIds || [])
      .map((id) => SACRED_RITUALS_DICT.find((r) => r.id === id))
      .filter((r): r is SacredRitualDef => Boolean(r));
    const taboos = (spec.tabooIds || [])
      .map((id) => SACRED_TABOOS.find((t) => t.id === id))
      .filter((t): t is SacredTabooDef => Boolean(t));

    // Precedence: Base -> Doctrine -> Rituals -> Tenets -> Explicit Taboos
    const parts: ReligionMechanics[] = [
      theism.mechanics,
      domain.mechanics,
      clergy.mechanics,
      doctrine.mechanics,
      ...rituals.map((r) => r.mechanics),
      ...tenets.map((t) => t.mechanics),
      ...taboos
        .map((tb) => tb.mechanics)
        .filter((m): m is ReligionMechanics => Boolean(m)),
    ];

    const sum = (fn: (m: ReligionMechanics) => number | undefined, base = 0) =>
      parts.reduce((acc, m) => acc + (fn(m) ?? 0), base);

    const mult = (fn: (m: ReligionMechanics) => number | undefined) =>
      parts.reduce((acc, m) => acc * (fn(m) ?? 1.0), 1.0);

    const lastDefined = <T>(
      fn: (m: ReligionMechanics) => T | undefined,
      fallback: T
    ): T => {
      for (let i = parts.length - 1; i >= 0; i--) {
        const val = fn(parts[i]);
        if (val !== undefined) return val;
      }
      return fallback;
    };

    const domainNoun = domain.nouns[0];
    const domainAdj = domain.adjectives[0];
    const litGoodsSet = new Set<NonNullable<ReligionMechanics['liturgicalGoods']>[number]>();
    const tabGoodsSet = new Set<NonNullable<ReligionMechanics['tabooGoods']>[number]>();
    for (const m of parts) {
      if (m.liturgicalGoods) {
        for (const g of m.liturgicalGoods) litGoodsSet.add(g);
      }
      if (m.tabooGoods) {
        for (const g of m.tabooGoods) tabGoodsSet.add(g);
      }
    }
    const tabooGoods = Array.from(tabGoodsSet).slice(0, 5);
    const liturgicalGoods = Array.from(litGoodsSet)
      .filter((g) => !tabGoodsSet.has(g))
      .slice(0, 4);

    const profile: CompiledReligionProfile = {
      id: spec.id,
      name: spec.customName?.trim() || `${domainAdj} ${clergy.name}`,
      theismName: theism.name,
      domainName: domain.name,
      sanctuaryNoun: clergy.sanctuaryNoun,
      pluralSanctuary: clergy.pluralSanctuary,
      clergyTitle: clergy.clergyTitle,
      clergyPlural: clergy.clergyPlural,
      headTitle: clergy.headTitle,
      sacredText: spec.sacredTextChosen?.trim() || `${canon.prefix} of the ${domainAdj} ${domainNoun}`,
      trialHeading: clergy.trialHeading,
      sealNoun: clergy.sealNoun,
      pilgrimageRite: spec.pilgrimageRiteChosen?.trim() || domain.pilgrimageRites[0],
      holySeason: spec.holySeason || 'Winter',
      centerBurgId: spec.centerBurgId,
      ritualIds: rituals.map((r) => r.id),
      ritualLabels: rituals.map((r) => r.label),
      tabooIds: taboos.map((t) => t.id),
      tabooLabels: taboos.map((t) => t.label),
      tabooCrimes: taboos.map((t) => t.crimeIdEquivalent),

      warDesireMult: Math.max(
        0.25,
        Math.min(1.45, Math.round(mult((m) => m.warDesireMult) * 100) / 100)
      ),
      allowsHolyReclamation: parts.some((m) => Boolean(m.allowsHolyReclamation)),
      allowsCaptiveRaids: parts.some((m) => Boolean(m.allowsCaptiveRaids)),
      allowsLiberationCB: parts.some((m) => Boolean(m.allowsLiberationCB)),
      battleZealBonus: Math.min(3, sum((m) => m.battleZealBonus)),
      siegeDefenseBonus: Math.min(25, sum((m) => m.siegeDefenseBonus)),
      syncretismLevel: Math.max(
        0,
        ...parts.map((m) => m.syncretismLevel ?? 0)
      ),
      heresyRateMult: Math.max(
        0.2,
        Math.min(2.0, mult((m) => m.heresyRateMult))
      ),
      heresySuppressionBonus: Math.max(
        -0.25,
        Math.min(0.45, Math.round(sum((m) => m.heresySuppressionBonus) * 100) / 100)
      ),
      investitureTensionBonus: Math.max(
        -5,
        Math.min(6, sum((m) => m.investitureTensionBonus))
      ),
      corruptionDetectionBonus: Math.min(
        0.25,
        sum((m) => m.corruptionDetectionBonus)
      ),
      trialBribeDcBonus: Math.min(4, sum((m) => m.trialBribeDcBonus)),
      sanctuaryProtectionBonus: Math.min(
        35,
        sum((m) => m.sanctuaryProtectionBonus)
      ),
      sanctuaryBreachMult: Math.max(
        1.0,
        Math.min(2.5, mult((m) => m.sanctuaryBreachMult))
      ),
      taxIncomeMult: Math.max(
        0.85,
        Math.min(1.18, mult((m) => m.taxIncomeMult))
      ),
      tradeIncomeMult: Math.max(
        0.85,
        Math.min(1.22, mult((m) => m.tradeIncomeMult))
      ),
      carryingCapMult: Math.max(
        0.9,
        Math.min(1.22, Math.round(mult((m) => m.carryingCapMult) * 100) / 100)
      ),
      fertilityMult: Math.max(
        0.8,
        Math.min(1.25, Math.round(mult((m) => m.fertilityMult) * 100) / 100)
      ),
      epidemicResistanceBonus: Math.max(
        -0.25,
        Math.min(0.25, sum((m) => m.epidemicResistanceBonus))
      ),
      clericalShareBonus: sum((m) => m.clericalShareBonus),
      pietyGainMult: Math.max(
        0.5,
        Math.min(1.5, mult((m) => m.pietyGainMult))
      ),
      techResearchMult: Math.max(
        0.7,
        Math.min(1.45, Math.round(mult((m) => m.techResearchMult) * 100) / 100)
      ),
      pilgrimagePullMult: Math.max(
        0.6,
        Math.min(1.85, Math.round(mult((m) => m.pilgrimagePullMult) * 100) / 100)
      ),
      liturgicalGoods,
      tabooGoods,
      opinionVsOtherFaith: sum((m) => m.opinionVsOtherFaith),
      unrestOffset: Math.max(-5, Math.min(5, sum((m) => m.unrestOffset))),

      laborPolicy: lastDefined<LaborStatusPolicy>(
        (m) => m.laborPolicy,
        'indentured_service'
      ),
      householdCharter: lastDefined<HouseholdCharter>(
        (m) => m.householdCharter,
        'single_hearth'
      ),
      maxSpouses: lastDefined<number>((m) => m.maxSpouses, 1),
      minKinshipDegrees: lastDefined<number>((m) => m.minKinshipDegrees, 3),
      unwedCourtshipPolicy: lastDefined<CourtshipLawPolicy>(
        (m) => m.unwedCourtshipPolicy,
        'sanctioned_fine'
      ),
      hearthVowPolicy: lastDefined<CourtshipLawPolicy>(
        (m) => m.hearthVowPolicy,
        'restricted'
      ),
      companionshipPolicy: lastDefined<CompanionshipPolicy>(
        (m) => m.companionshipPolicy,
        'discouraged'
      ),
      unwedLineagePolicy: lastDefined<UnwedLineagePolicy>(
        (m) => m.unwedLineagePolicy,
        'disinherited'
      ),
      allowsSecondaryConsorts: parts.some((m) => Boolean(m.allowsSecondaryConsorts)),
      clericalCelibacy: lastDefined<boolean>((m) => m.clericalCelibacy, false),
      allowVotiveStewardOffice: parts.some((m) =>
        Boolean(m.allowVotiveStewardOffice)
      ),
      femaleClergyAllowed: lastDefined<boolean>(
        (m) => m.femaleClergyAllowed,
        false
      ),
      femaleCommandersAllowed: lastDefined<boolean>(
        (m) => m.femaleCommandersAllowed,
        false
      ),
    };

    this.compiledReligions.set(spec.id, profile);
    this.specFingerprints.set(spec.id, fp);
    return profile;
  }

  /**
   * Resolves active social law from the State Religion + optional Culture overrides.
   */
  static resolveReligiousSocialLaws(
    world: WorldState,
    realmReligionIdOrName?: string,
    cultureOverrides?: CultureLawOverrides
  ): EffectiveReligiousSocialLaws {
    const rel = this.getCompiledReligion(world, realmReligionIdOrName);
    const cultName = cultureOverrides?.cultureName || 'Local Folk';
    const frictionReasons: string[] = [];
    let friction = 0;

    let laborPolicy: LaborStatusPolicy =
      rel?.laborPolicy ||
      cultureOverrides?.preferredLaborPolicy ||
      'indentured_service';
    if (rel && cultureOverrides?.preferredLaborPolicy) {
      if (
        rel.laborPolicy === 'free_citizenry' &&
        (cultureOverrides.preferredLaborPolicy === 'bonded_labor' ||
          cultureOverrides.preferredLaborPolicy === 'captive_tribute')
      ) {
        friction += 3;
        frictionReasons.push(
          `${rel.name} forbids hereditary bondage, clashing with ${cultName} captive-labor traditions.`
        );
      } else if (
        rel.laborPolicy === 'bonded_labor' &&
        cultureOverrides.preferredLaborPolicy === 'free_citizenry'
      ) {
        laborPolicy = 'indentured_service';
        friction += 3;
        frictionReasons.push(
          `Free-burghers of ${cultName} resist ${rel.name} bonded-labor tithes.`
        );
      }
    }

    const unwedCourtshipPolicy: CourtshipLawPolicy =
      rel?.unwedCourtshipPolicy ||
      cultureOverrides?.preferredUnwedCourtshipPolicy ||
      'sanctioned_fine';
    if (rel && cultureOverrides?.preferredUnwedCourtshipPolicy) {
      if (
        rel.unwedCourtshipPolicy === 'restricted' &&
        (cultureOverrides.preferredUnwedCourtshipPolicy === 'chartered' ||
          cultureOverrides.preferredUnwedCourtshipPolicy === 'unregulated')
      ) {
        friction += 2;
        frictionReasons.push(
          `Clerical wardship courts clash with ${cultName} handfasting and courtship folkways.`
        );
      }
    }

    const householdCharter: HouseholdCharter =
      rel?.householdCharter ||
      cultureOverrides?.preferredHouseholdCharter ||
      'single_hearth';
    if (
      rel &&
      cultureOverrides?.preferredHouseholdCharter &&
      rel.householdCharter !== cultureOverrides.preferredHouseholdCharter
    ) {
      friction += 2;
      frictionReasons.push(
        `Canonical ${rel.householdCharter} charter opposes ancestral ${cultureOverrides.preferredHouseholdCharter} custom.`
      );
    }

    return {
      laborPolicy,
      householdCharter,
      unwedCourtshipPolicy,
      hearthVowPolicy: rel?.hearthVowPolicy || 'restricted',
      companionshipPolicy: rel?.companionshipPolicy || 'discouraged',
      unwedLineagePolicy: rel?.unwedLineagePolicy || 'disinherited',
      culturalReligiousFriction: friction,
      frictionReasons,
    };
  }

  static getCompiledReligion(
    world: WorldState,
    religionIdOrName?: string
  ): CompiledReligionProfile | undefined {
    if (!religionIdOrName) return undefined;
    const rel = this.findReligionFast(world, religionIdOrName);
    if (!rel) return undefined;
    if (rel.proceduralSpec) {
      const compiled = this.compileReligion(rel.proceduralSpec);
      if (rel.name && compiled.name !== rel.name) {
        return {
          ...compiled,
          name: rel.name,
          clergyTitle: rel.clergyTitle || compiled.clergyTitle,
          sanctuaryNoun: rel.sanctuaryNoun || compiled.sanctuaryNoun,
          sacredText: rel.sacredText || compiled.sacredText,
          pilgrimageRite: rel.pilgrimageRite || compiled.pilgrimageRite,
          centerBurgId: rel.centerBurgId || rel.holySiteBurgId || compiled.centerBurgId,
        };
      }
      return compiled;
    }

    return this.compileReligion(buildFallbackSpecFromLegacyReligion(rel));
  }

  /**
   * Event-Driven Canon Law Sacrilege Accrual:
   * Invoked when rulers execute clergy, breach sanctuary, commit kinslaying, or defile shrines.
   */
  static recordClericalSacrilege(
    realmId: string | undefined,
    points: number,
    reason: string,
    world: WorldState
  ): void {
    if (!realmId || points <= 0) return;
    const realm = world.realms?.find((r) => r.id === realmId);
    if (!realm) return;
    const dossier = realm.clericalDossier ?? (realm.clericalDossier = { sacrilegePoints: 0 });
    if (dossier.isSchismatic) return;

    const rel = this.getCompiledReligion(world, realm.religionId || realm.religion);
    const rawRel = (world.religions || []).find((r) => r.id === realm.religionId || r.name === realm.religion);
    const zealNorm = (rawRel?.zealousness ?? 55) / 100;
    const doctrineText = (rawRel?.doctrine || '').toLowerCase();
    const doctrineMult =
      /militant|legalistic|inquisit|millenarian/.test(doctrineText) ? 1.25
      : /pacifist|syncret|sanctuary|plural/.test(doctrineText) ? 0.72
      : 1.0;

    const scaledPoints = Math.max(1, Math.round(points * (0.75 + zealNorm * 0.55) * doctrineMult));
    dossier.sacrilegePoints = Math.min(200, (dossier.sacrilegePoints || 0) + scaledPoints);
    dossier.lastSacrilegeReason = reason;
    const curYear = world.currentYear || 1042;
    const curMonth = world.month || 1;
    const headTitle = rel?.headTitle || 'High Prelate';
    const monarch = realm.rulerId ? (world.characters || []).find((c) => c.id === realm.rulerId) : undefined;
    const clergyLoyalty = world.estatesByRealm?.[realm.id]?.estates?.Clergy?.loyalty ?? 55;
    const rng = createDiceRng(`canon_rec_${world.settings?.seed || 'w'}_${realm.id}_${curYear}_${curMonth}_${Math.round(dossier.sacrilegePoints)}`);

    // Organic Monition Check: rare unless serious sacrilege accumulates or clergy are deeply alienated
    if (!dossier.warningIssuedYear && dossier.sacrilegePoints >= 26) {
      const recentlyReconciled =
        dossier.lastReconciliationYear !== undefined && curYear - dossier.lastReconciliationYear < 8;
      if (recentlyReconciled) return;
      const pressureMod =
        Math.round((dossier.sacrilegePoints - 38) / 14) +
        Math.round((45 - clergyLoyalty) / 20) +
        Math.round((zealNorm - 0.5) * 3) -
        statToDiceModifier(monarch?.baseDiplomacy ?? 10);
      const monitionCheck = rollDiceCheck({
        statName: 'Clerical Grievance',
        modifier: pressureMod,
        dc: 15,
        rng,
      });

      if (monitionCheck.tier === 'success' || monitionCheck.tier === 'critical_success') {
        const realmBurgsCount = (world.burgs || []).filter((b) => b.stateId === realm.id).length;
        const realmBurg = (world.burgs || []).find((b) => b.id === realm.capitalBurgId);
        const rawDemand = (55 + realmBurgsCount * 16 + dossier.sacrilegePoints * 1.1) * (0.85 + rng() * 0.45);
        const demand = Math.max(60, Math.min(360, Math.round(rawDemand / 5) * 5));
        dossier.warningIssuedYear = curYear;
        dossier.warningIssuedMonth = curMonth;
        dossier.legateDemandGold = demand;

        const monitionForms = [
          `${headTitle}'s Monition Sent to ${realm.name}`,
          `Canonical Rebuke of ${monarch?.name || realm.name}`,
          `Synodal Summons Delivered at ${realmBurg?.name || realm.name}`,
          `Writ of Contrition Against ${realm.name}`,
        ];
        const title = monitionForms[Math.floor(rng() * monitionForms.length)];
        const scriptureRef = rawRel?.sacredText ? ` citing the *${rawRel.sacredText}*` : '';
        if (!world.history) world.history = [];
        pushHistoricalEvent(world, {
          id: nextDeterministicId(world, 'hist_monition'),
          year: curYear,
          title,
          category: 'Religious Schism',
          description: `Offended by ${reason.toLowerCase()}, the ${headTitle}${scriptureRef} dispatched a formal writ seeking ${demand}g in penitential restitution and submission from ${realm.name} (${monitionCheck.summary}).`,
          realmId: realm.id,
          primaryActorId: realm.rulerId,
          rootCauseTag: 'clerical_sacrilege',
        });
      }
    }
  }

  /**
   * Organic Monthly Canon Law Escalation, Absolution & Heresy Seeding:
   * - Tracks real elapsed months (year * 12 + month).
   * - Uses weighted 2d10 checks driven by faith zealousness, doctrine, clergy loyalty/power,
   *   and monarch traits/piety/dread/diplomacy.
   * - Supports organic penance, absolution on succession or cooling tension, Interdict,
   *   Conciliar Appeal, Excommunication, and Sovereign Schism with procedural naming.
   */
  static stepCanonLawMonthly(world: WorldState, monthsDelta: number = 1): void {
    const delta = Math.max(1, monthsDelta);
    const curYear = world.currentYear || 1042;
    const curMonth = world.month || 1;
    const charById = new Map((world.characters || []).map((c) => [c.id, c]));

    for (const realm of world.realms || []) {
      const realmBurgs = (world.burgs || []).filter((b) => b.stateId === realm.id);
      if (realmBurgs.length === 0) continue;
      if (!realm.clericalDossier) continue;
      const dossier = realm.clericalDossier;
      if (dossier.isSchismatic) continue;

      const monarch = realm.rulerId ? charById.get(realm.rulerId) : undefined;
      const monarchTraits = monarch
        ? [
            ...(monarch.v17Traits || []),
            ...(monarch.personalityTraits || []),
          ]
        : [];
      const rel = this.getCompiledReligion(world, realm.religionId || realm.religion);
      const rawRel = (world.religions || []).find((r) => r.id === realm.religionId || r.name === realm.religion);
      const headTitle = rel?.headTitle || 'High Prelate';
      const relName = rel?.name || realm.religion || 'the State Faith';
      const zealNorm = (rawRel?.zealousness ?? 55) / 100;
      const doctrineText = (rawRel?.doctrine || '').toLowerCase();
      const clergyLoyalty = world.estatesByRealm?.[realm.id]?.estates?.Clergy?.loyalty ?? 55;
      const clergyPower = world.estatesByRealm?.[realm.id]?.estates?.Clergy?.influence ?? 35;
      const capBurg = realmBurgs.find((b) => b.id === realm.capitalBurgId) || realmBurgs[0];
      const rng = createDiceRng(`canon_step_${world.settings?.seed || 'w'}_${realm.id}_${curYear}_${curMonth}`);

      // Absolve posthumously or if the realm passed to a new unstained monarch
      if (dossier.isExcommunicated && (!monarch || !monarch.isExcommunicated)) {
        dossier.isExcommunicated = false;
        dossier.excommunicatedUntilYear = undefined;
        dossier.interdictActive = false;
        dossier.interdictSinceYear = undefined;
        dossier.interdictSinceMonth = undefined;
        dossier.warningIssuedYear = undefined;
        dossier.warningIssuedMonth = undefined;
        dossier.sacrilegePoints = Math.max(0, Math.round((dossier.sacrilegePoints || 0) * 0.35));
        dossier.lastReconciliationYear = curYear;
        realm.interdictUntilYear = undefined;
        if (!world.history) world.history = [];
        pushHistoricalEvent(world, {
          id: nextDeterministicId(world, `hist_absolve_succ_${realm.id}`),
          year: curYear,
          title: `New Reign Reconciled With the ${headTitle}: ${realm.name}`,
          category: 'Religious Schism',
          description: `With ${monarch?.name || 'the new sovereign'} taking the throne of ${realm.name}, the ${headTitle} lifted the censure carried by the former reign.`,
          realmId: realm.id,
          primaryActorId: monarch?.id,
        });
        continue;
      }

      // Natural slow cooling when not under active warning (faster for tolerant/pacifist faiths or loyal clergy)
      if (!dossier.warningIssuedYear && !dossier.interdictActive && !dossier.isExcommunicated && dossier.sacrilegePoints > 0) {
        const coolRate = (0.35 + (clergyLoyalty / 100) * 0.55) * (/pacifist|syncret/.test(doctrineText) ? 1.4 : 1.0);
        dossier.sacrilegePoints = Math.max(0, dossier.sacrilegePoints - coolRate * delta);
      }

      // Organic Absolution from Excommunication (time + piety + clergy thaw, not a rigid fixed year)
      if (dossier.isExcommunicated && monarch) {
        const pastHorizon = dossier.excommunicatedUntilYear ? curYear >= dossier.excommunicatedUntilYear : false;
        const penitentShift =
          monarchTraits.includes('Humble') || monarchTraits.includes('Zealous') || (monarch.piety || 0) >= 240;
        const affordPenance = (realm.treasury || 0) >= Math.max(120, (dossier.legateDemandGold || 150) + 80);
        if ((pastHorizon || (penitentShift && affordPenance)) && rng() < 0.08 * delta) {
          const absolveCheck = rollDiceCheck({
            statName: 'Royal Contrition',
            modifier:
              statToDiceModifier(monarch.baseDiplomacy ?? 10) +
              (penitentShift ? 2 : 0) +
              (pastHorizon ? 2 : 0) +
              Math.round((clergyLoyalty - 45) / 18),
            dc: 12,
            rng,
          });
          if (absolveCheck.tier === 'success' || absolveCheck.tier === 'critical_success') {
            const fee = affordPenance ? Math.round(Math.min(200, dossier.legateDemandGold || 120)) : 0;
            if (fee > 0) {
              realm.treasury = Math.round(((realm.treasury || 0) - fee) * 10) / 10;
              if (realm.budget) {
                if (!realm.budget.pendingCycleTotals) realm.budget.pendingCycleTotals = {};
                realm.budget.pendingCycleTotals.religiousPatronage =
                  Math.round(((realm.budget.pendingCycleTotals.religiousPatronage || 0) + fee) * 10) / 10;
              }
            }
            dossier.isExcommunicated = false;
            dossier.excommunicatedUntilYear = undefined;
            dossier.interdictActive = false;
            dossier.interdictSinceYear = undefined;
            dossier.interdictSinceMonth = undefined;
            dossier.warningIssuedYear = undefined;
            dossier.warningIssuedMonth = undefined;
            dossier.legateDemandGold = undefined;
            dossier.sacrilegePoints = Math.max(0, (dossier.sacrilegePoints || 0) - 60);
            dossier.lastReconciliationYear = curYear;
            realm.interdictUntilYear = undefined;
            monarch.isExcommunicated = false;
            if (monarch.judicialStigmas) {
              monarch.judicialStigmas = monarch.judicialStigmas.filter((s) => s !== 'Excommunicated');
            }
            if (!world.history) world.history = [];
            const absTitles = [
              `Rite of Absolution at ${capBurg.name}: ${monarch.name} Restored`,
              `${headTitle} Lifts the Ban on ${monarch.name}`,
              `Penitential Concord Ends ${realm.name}'s Estrangement`,
            ];
            pushHistoricalEvent(world, {
              id: nextDeterministicId(world, `hist_absolve_${realm.id}`),
              year: curYear,
              title: absTitles[Math.floor(rng() * absTitles.length)],
              category: 'Religious Schism',
              description: `After ${fee > 0 ? `endowing ${fee}g in penance and ` : ''}submitting before the ${headTitle}, ${monarch.name} of ${realm.name} was restored to ${relName} communion (${absolveCheck.summary}).`,
              realmId: realm.id,
              primaryActorId: monarch.id,
            });
            continue;
          }
        }
      }

      // Voluntary Penance Option: weighed by monarch personality, solvency, and clergy prestige (favors peaceful resolution)
      const legateDemand = dossier.legateDemandGold || 0;
      const netBal = realm.budget?.lastReport?.netBalance ?? 0;
      const traitPenanceBias =
        (monarchTraits.includes('Zealous') ? 3 : 0) +
        (monarchTraits.includes('Humble') ? 3 : 0) +
        (monarchTraits.includes('Just') ? 2 : 0) +
        (monarchTraits.includes('Cynical') ? -2 : 0) +
        (monarchTraits.includes('Arbitrary') ? -2 : 0) +
        (monarchTraits.includes('Greedy') ? -1 : 0) +
        (monarchTraits.includes('Proud') ? -1 : 0);

      if (
        (dossier.warningIssuedYear || dossier.interdictActive) &&
        !dossier.isExcommunicated &&
        legateDemand > 0 &&
        (realm.treasury || 0) >= legateDemand + 50 &&
        netBal >= -30 &&
        rng() < (0.22 + Math.max(0, traitPenanceBias) * 0.06) * delta
      ) {
        const penanceCheck = rollDiceCheck({
          statName: 'Royal Humility',
          modifier: traitPenanceBias + (dossier.interdictActive ? 3 : 1) + Math.round(((monarch?.piety || 0) - 40) / 80),
          dc: 10,
          rng,
        });
        if (penanceCheck.tier === 'success' || penanceCheck.tier === 'critical_success') {
          realm.treasury = Math.round(((realm.treasury || 0) - legateDemand) * 10) / 10;
          if (realm.budget) {
            if (!realm.budget.pendingCycleTotals) realm.budget.pendingCycleTotals = {};
            realm.budget.pendingCycleTotals.religiousPatronage =
              (realm.budget.pendingCycleTotals.religiousPatronage || 0) + legateDemand;
          }
          dossier.sacrilegePoints = Math.max(0, (dossier.sacrilegePoints || 0) - (35 + Math.round(rng() * 25)));
          dossier.warningIssuedYear = undefined;
          dossier.warningIssuedMonth = undefined;
          dossier.interdictActive = false;
          dossier.interdictSinceYear = undefined;
          dossier.interdictSinceMonth = undefined;
          dossier.legateDemandGold = undefined;
          dossier.lastReconciliationYear = curYear;
          realm.interdictUntilYear = undefined;
          if (!world.history) world.history = [];
          const penTitles = [
            `Canonical Penance: ${monarch?.name || realm.name} Reconciles`,
            `Concord of ${capBurg.name}: Crown Yields to the ${headTitle}`,
            `Endowment of Atonement Settles ${realm.name}'s Dispute`,
          ];
          pushHistoricalEvent(world, {
            id: nextDeterministicId(world, 'hist_penance'),
            year: curYear,
            title: penTitles[Math.floor(rng() * penTitles.length)],
            category: 'Religious Schism',
            description: `${monarch?.name || realm.name} rendered ${legateDemand}g in penitential restitution to the ${headTitle}, easing canonical censures across ${realm.name} (${penanceCheck.summary}).`,
            realmId: realm.id,
            primaryActorId: monarch?.id,
          });
          continue;
        }
      }

      // Compute REAL elapsed months using year + month (fixes 1..12 wraparound bug!)
      const warnElapsed = dossier.warningIssuedYear
        ? Math.max(0, (curYear - dossier.warningIssuedYear) * 12 + (curMonth - (dossier.warningIssuedMonth || curMonth)))
        : 0;
      const interdictElapsed = dossier.interdictActive
        ? Math.max(0, (curYear - (dossier.interdictSinceYear || curYear)) * 12 + (curMonth - (dossier.interdictSinceMonth || curMonth)))
        : 0;

      // Stage 2: Organic Monition -> Interdict Escalation (deliberate, rare escalation)
      if (dossier.warningIssuedYear && !dossier.interdictActive && warnElapsed >= 12) {
        const escalationChance = Math.min(
          0.12,
          (0.012 + (warnElapsed - 11) * 0.004 + Math.max(0, dossier.sacrilegePoints - 30) * 0.0008) *
            (0.65 + zealNorm * 0.65) *
            delta
        );
        if (rng() < escalationChance) {
          const check = rollDiceCheck({
            statName: 'Prelate Resolve',
            modifier:
              Math.round((dossier.sacrilegePoints - 42) / 16) +
              Math.round((warnElapsed - 18) / 10) +
              Math.round((clergyPower - 35) / 18) +
              Math.round((42 - clergyLoyalty) / 18) -
              statToDiceModifier(monarch?.baseDiplomacy ?? 10),
            dc: 15,
            rng,
          });
          if (check.tier === 'success' || check.tier === 'critical_success') {
            dossier.interdictActive = true;
            dossier.interdictSinceYear = curYear;
            dossier.interdictSinceMonth = curMonth;
            const spanYears = 2 + Math.floor(rng() * 4);
            realm.interdictUntilYear = Math.max(realm.interdictUntilYear || 0, curYear + spanYears);
            const unrestHit = 6 + Math.round(zealNorm * 8 + rng() * 4);
            for (const b of realmBurgs) {
              b.unrest = Math.min(100, (b.unrest || 0) + unrestHit);
            }
            const estates = world.estatesByRealm?.[realm.id];
            if (estates?.estates?.Clergy) {
              estates.estates.Clergy.loyalty = Math.max(0, estates.estates.Clergy.loyalty - (20 + Math.round(zealNorm * 20)));
            }
            const interdictTitles = [
              `Interdict Laid Upon ${realm.name}`,
              `Bells Silenced Across ${realm.name} by the ${headTitle}`,
              `Sacraments Suspended Over ${capBurg.name} and ${realm.name}`,
            ];
            if (!world.history) world.history = [];
            pushHistoricalEvent(world, {
              id: nextDeterministicId(world, 'hist_interdict_canon'),
              year: curYear,
              title: interdictTitles[Math.floor(rng() * interdictTitles.length)],
              category: 'Religious Schism',
              description: `After ${warnElapsed} months of unresolved dispute with the ${headTitle}, altars were veiled and bells silenced across ${realm.name} (+${unrestHit} urban unrest; ${check.summary}).`,
              realmId: realm.id,
              primaryActorId: monarch?.id,
              rootCauseTag: 'clerical_sacrilege',
            });
          }
        }
      }

      // Stage 3: Organic Interdict -> Rare Excommunication OR Very Rare Sovereign Schism OR Conciliar Stay
      if (dossier.interdictActive && !dossier.isExcommunicated && interdictElapsed >= 48) {
        const crisisChance = Math.min(
          0.025,
          (0.0025 + (interdictElapsed - 47) * 0.0008 + Math.max(0, dossier.sacrilegePoints - 65) * 0.00025) *
            (0.65 + zealNorm * 0.65) *
            delta
        );
        if (rng() < crisisChance) {
          const escalationCheck = rollDiceCheck({
            statName: 'Ecclesiastical Crisis',
            modifier:
              Math.round((dossier.sacrilegePoints - 55) / 16) +
              Math.round((interdictElapsed - 30) / 12) +
              Math.round((zealNorm - 0.5) * 3) +
              Math.round((45 - clergyLoyalty) / 20),
            dc: 16,
            rng,
          });
          if (escalationCheck.tier === 'failure' || escalationCheck.tier === 'critical_failure') {
            // Conciliar truce: moderate clergy negotiate a stay before reaching nuclear censure
            if (rng() < 0.45) {
              dossier.interdictActive = false;
              dossier.interdictSinceYear = undefined;
              dossier.interdictSinceMonth = undefined;
              dossier.warningIssuedYear = curYear;
              dossier.warningIssuedMonth = curMonth;
              realm.interdictUntilYear = undefined;
              if (!world.history) world.history = [];
              pushHistoricalEvent(world, {
                id: nextDeterministicId(world, 'hist_conciliar'),
                year: curYear,
                title: `Conciliar Stay Granted to ${realm.name}`,
                category: 'Religious Schism',
                description: `Moderate prelates at ${capBurg.name} brokered a lifting of the interdict over ${realm.name}, reopening altars while disputes remain under synodal review.`,
                realmId: realm.id,
                primaryActorId: monarch?.id,
              });
            }
          } else if (escalationCheck.tier === 'success' || escalationCheck.tier === 'critical_success') {
            const defianceScore =
              (monarchTraits.includes('Cynical') ? 16 : 0) +
              (monarchTraits.includes('Arbitrary') ? 10 : 0) +
              (monarchTraits.includes('Wrathful') ? 8 : 0) +
              (monarchTraits.includes('Ambitious') ? 10 : 0) +
              (monarchTraits.includes('Proud') ? 6 : 0) +
              (monarchTraits.includes('Humble') ? -24 : 0) +
              (monarchTraits.includes('Zealous') ? -18 : 0) +
              Math.round((dossier.sacrilegePoints - 75) * 0.3) -
              Math.round((clergyPower - 35) * 0.4);
            // Schisms are generational ruptures — only possible when sacrilege is extreme & on a 25-year global cooldown
            const schismCooldownOk = (world.lastReformationSchismYear ?? -999) + 25 <= curYear;
            const schismProb =
              schismCooldownOk && dossier.sacrilegePoints >= 95
                ? Math.max(0.015, Math.min(0.08, 0.02 + defianceScore / 320))
                : 0;

            if (rng() < schismProb) {
              world.lastReformationSchismYear = curYear;
              dossier.isSchismatic = true;
              dossier.schismFoundedYear = curYear;
              dossier.interdictActive = false;
              dossier.interdictSinceYear = undefined;
              dossier.interdictSinceMonth = undefined;
              realm.interdictUntilYear = undefined;
              const schismTitles = [
                `Sovereign Schism: ${realm.name} Breaks With ${relName}`,
                `Act of Supremacy at ${capBurg.name}: ${realm.name} Defies the ${headTitle}`,
                `Rupture of ${capBurg.name}: ${realm.name} Severs Ties With ${relName}`,
              ];
              if (!world.history) world.history = [];
              pushHistoricalEvent(world, {
                id: nextDeterministicId(world, 'hist_schism'),
                year: curYear,
                title: schismTitles[Math.floor(rng() * schismTitles.length)],
                category: 'Religious Schism',
                description: `Refusing coercion after ${interdictElapsed} months of interdict, ${monarch?.name || realm.name} proclaimed crown oversight over domestic altars, severing ${realm.name} from the ${headTitle}'s authority.`,
                realmId: realm.id,
                primaryActorId: monarch?.id,
                rootCauseTag: 'sovereign_schism',
              });
            } else {
              dossier.isExcommunicated = true;
              const excommYears = 4 + Math.floor(rng() * 7);
              dossier.excommunicatedUntilYear = curYear + excommYears;
              if (monarch) {
                monarch.isExcommunicated = true;
                monarch.excommunicatedYear = curYear;
                monarch.prestige = Math.max(0, (monarch.prestige || 100) - (65 + Math.round(zealNorm * 50)));
                if (!monarch.judicialStigmas) monarch.judicialStigmas = [];
                if (!monarch.judicialStigmas.includes('Excommunicated')) {
                  monarch.judicialStigmas.push('Excommunicated');
                }
              }
              // Spawn an organically named noble resistance faction if an aggrieved magnate exists
              if (!world.factions) world.factions = [];
              const hasDepose = world.factions.some((f) => {
                const leader = (world.characters || []).find((c) => c.id === f.leaderId);
                return leader?.realmId === realm.id && /Depose|Defenders of|League of|Remonstrance/i.test(f.name);
              });
              let factionLine = '';
              if (!hasDepose && monarch) {
                const candidates = (world.characters || []).filter(
                  (c) =>
                    c.isAlive !== false &&
                    c.realmId === realm.id &&
                    c.id !== monarch.id &&
                    (c.role === 'Vassal Duke' || c.role === 'Vassal Count') &&
                    !c.isImprisoned
                );
                const noblePlotter = candidates.sort(
                  (a, b) => (a.opinions?.[monarch.id] ?? 0) - (b.opinions?.[monarch.id] ?? 0)
                )[0];
                if (noblePlotter && ((noblePlotter.opinions?.[monarch.id] ?? 0) < 25 || rng() < 0.65)) {
                  const facNames = [
                    `League to Depose ${monarch.name}`,
                    `Defenders of the ${relName} at ${capBurg.name}`,
                    `House ${noblePlotter.houseName || 'Vassal'}'s Remonstrance`,
                    `Covenant of the Faithful Lords`,
                  ];
                  const facName = facNames[Math.floor(rng() * facNames.length)];
                  world.factions.push({
                    id: `fac_depose_${realm.id}_${curYear}`,
                    name: facName,
                    leaderId: noblePlotter.id,
                    members: [noblePlotter.id],
                    ultimatumIssued: false,
                  });
                  factionLine = ` Within the realm, ${noblePlotter.name} rallied peers under the **${facName}**.`;
                }
              }
              const excommTitles = [
                `Solemn Excommunication: ${monarch?.name || realm.name} Cast Out`,
                `Sentence of Anathema Against ${monarch?.name || realm.name}`,
                `${headTitle} Strikes ${monarch?.name || realm.name} From the Rolls`,
              ];
              if (!world.history) world.history = [];
              pushHistoricalEvent(world, {
                id: nextDeterministicId(world, 'hist_excomm'),
                year: curYear,
                title: excommTitles[Math.floor(rng() * excommTitles.length)],
                category: 'Religious Schism',
                description: `After ${interdictElapsed} months under interdict, the ${headTitle} cast ${monarch?.name || realm.name} out of the ${relName} communion, inviting rival crusades.${factionLine}`,
                realmId: realm.id,
                primaryActorId: monarch?.id,
                rootCauseTag: 'excommunication',
              });
            }
          }
        }
      }
    }

    // Heresy Seeding scaled organically by devastation, unrest, clergy loyalty, interdict, & doctrine
    for (const burg of world.burgs || []) {
      if (burg.hasHeresy) continue;
      const realm = world.realms?.find((r) => r.id === burg.stateId);
      const isInterdicted = Boolean(realm?.clericalDossier?.interdictActive || (realm?.interdictUntilYear || 0) >= curYear);
      const devastation = burg.devastation || 0;
      const unrest = burg.unrest || 0;
      const clergyLoyalty = world.estatesByRealm?.[burg.stateId]?.estates?.Clergy?.loyalty ?? 55;
      const pressure =
        (isInterdicted ? 0.0012 : 0) +
        Math.max(0, devastation - 65) * 0.00002 +
        Math.max(0, unrest - 55) * 0.000018 +
        Math.max(0, 22 - clergyLoyalty) * 0.00003;
      if (pressure <= 0) continue;

      const rel = realm ? this.getCompiledReligion(world, realm.religionId || realm.religion) : undefined;
      const rateMult = rel?.heresyRateMult ?? 1.0;
      const chance = pressure * rateMult * Math.min(3, delta);
      if (worldRand(world, 'religion_heresy', burg.id, 'outbreak') < chance) {
        burg.hasHeresy = true;
        burg.heresyOriginYear = curYear;
        burg.heresySectName = generateProceduralHeresySectName(world, burg, rel, curYear);
        const unrestBump = 5 + Math.floor(worldRand(world, 'religion_heresy', burg.id, 'unrest_bump') * 7);
        burg.unrest = Math.min(100, unrest + unrestBump);
        const cause = isInterdicted
          ? 'silenced altars under interdict'
          : devastation >= 40
          ? 'unrelieved war devastation'
          : unrest >= 30
          ? 'rising municipal grievance'
          : 'waning trust in the local clergy';
        if (!world.history) world.history = [];
        pushHistoricalEvent(world, {
          id: nextDeterministicId(world, 'hist_heresy'),
          year: curYear,
          title: `Heresy Takes Root in ${burg.name}`,
          category: 'Religious Schism',
          description: `Disillusioned by ${cause}, townsfolk of ${burg.name} gathered around the ${burg.heresySectName} (+${unrestBump} unrest).`,
          realmId: burg.stateId,
          rootCauseTag: 'heresy_outbreak',
        });
      }
    }
  }
}

export function generateProceduralHeresySectName(
  world: WorldState,
  burg: WorldState['burgs'][number],
  rel: Religion | CompiledReligionProfile | undefined,
  curYear: number
): string {
  const rawRel =
    rel && 'proceduralSpec' in rel
      ? rel
      : rel
      ? world.religions?.find((r) => r.id === rel.id)
      : undefined;
  const burgCulture = world.cultures?.find((c) => c.id === burg.cultureId);
  const linguisticKey =
    burgCulture?.proceduralSpec?.linguisticBaseId ||
    burgCulture?.linguisticFamily ||
    rawRel?.proceduralSpec?.foundingCultureId;
  const bridge = getCultureNamingBridge(linguisticKey);

  let h = 2166136261;
  const seed = `sect_${burg.id}_${curYear}_${rel?.id || 'faith'}`;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const prng = () => {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    return ((h >>> 0) % 100000) / 100000;
  };

  const domainId = rawRel?.proceduralSpec?.domainId;
  const domainName = rel && 'domainName' in rel ? rel.domainName : undefined;
  const domain =
    (domainId && SACRED_DOMAINS.find((d) => d.id === domainId)) ||
    (domainName && SACRED_DOMAINS.find((d) => d.name === domainName)) ||
    SACRED_DOMAINS[Math.floor(prng() * SACRED_DOMAINS.length)];
  const noun = domain.nouns[Math.floor(prng() * domain.nouns.length)] || 'Hearth';
  const adj = domain.adjectives[Math.floor(prng() * domain.adjectives.length)] || 'Unveiled';
  const stem = cleanEuphony(bridge.generateEthnonymStem(prng));
  const sectFounder = bridge.generateGivenName(prng() > 0.35 ? 'male' : 'female', prng);

  const patterns = [
    `${stem} Seekers of ${burg.name}`,
    `${adj} ${noun} Conventicle of ${burg.name}`,
    `Disciples of ${sectFounder}`,
    `Poor-Preachers of the ${adj} ${noun}`,
    `Vernacular Readers of ${burg.name}`,
    `${stem} Covenant Circle`,
    `Purified ${noun} Brethren`,
    `Witnesses of the ${adj} ${noun}`,
  ];
  return patterns[Math.floor(prng() * patterns.length)] || `${stem} Covenant Circle`;
}

export function buildFallbackSpecFromLegacyReligion(
  rel: Religion
): ProceduralReligionSpec {
  const familyLower = `${rel.theologyFamily || ''} ${rel.doctrine || ''} ${rel.name || ''}`.toLowerCase();
  const tenetsLower = (rel.tenets || []).join(' ').toLowerCase();

  let clergyId = 'autocephalous_church';
  if (familyLower.includes('cloister') || familyLower.includes('monast') || familyLower.includes('astral')) {
    clergyId = 'cloistered_orders';
  } else if (familyLower.includes('druid') || familyLower.includes('sylvan') || familyLower.includes('mendicant')) {
    clergyId = 'mendicant_circles';
  } else if (familyLower.includes('tengri') || familyLower.includes('shaman')) {
    clergyId = 'shamanic_oracles';
  } else if (familyLower.includes('forge') || familyLower.includes('guild')) {
    clergyId = 'guild_priesthood';
  } else if (familyLower.includes('meridian') || familyLower.includes('qadi') || familyLower.includes('mufti')) {
    clergyId = 'hereditary_priesthood';
  } else if (familyLower.includes('curia') || familyLower.includes('ecumenical')) {
    clergyId = 'hierarchical_curia';
  }

  let domainId = 'law_covenant';
  if (familyLower.includes('solar') || familyLower.includes('sun')) domainId = 'solar_fire';
  else if (familyLower.includes('sea') || familyLower.includes('tide') || familyLower.includes('abyss')) domainId = 'sea_tempest';
  else if (familyLower.includes('sylvan') || familyLower.includes('grove')) domainId = 'sylvan_cycle';
  else if (familyLower.includes('forge') || familyLower.includes('stone')) domainId = 'forge_stone';
  else if (familyLower.includes('hearth') || familyLower.includes('harvest')) domainId = 'hearth_harvest';
  else if (familyLower.includes('astral') || familyLower.includes('star')) domainId = 'astral_fate';
  else if (familyLower.includes('tengri') || familyLower.includes('sky')) domainId = 'valor_iron';
  else if (familyLower.includes('dual')) domainId = 'ash_rebirth';

  let doctrineId = 'universal_orthodoxy';
  if (tenetsLower.includes('syncret') || tenetsLower.includes('tolerat')) {
    doctrineId = 'syncretic_pluralism';
  } else if (tenetsLower.includes('pacifist')) {
    doctrineId = 'pacifist_sanctuary';
  } else if (tenetsLower.includes('ascetic') || tenetsLower.includes('celibac')) {
    doctrineId = 'ascetic_renunciation';
  } else if (tenetsLower.includes('jurist') || tenetsLower.includes('canon')) {
    doctrineId = 'legalistic_covenant';
  } else if ((rel.zealousness ?? 55) >= 75 || tenetsLower.includes('armed')) {
    doctrineId = 'militant_righteousness';
  }

  const tenetIds: string[] = [];
  if (tenetsLower.includes('jurist') || tenetsLower.includes('canon')) tenetIds.push('jurist_courts');
  if (tenetsLower.includes('charity') || tenetsLower.includes('alms')) tenetIds.push('charity_alms');
  if (tenetsLower.includes('reliquary')) tenetIds.push('reliquary_veneration');
  if (tenetsLower.includes('armed pilgrimage')) tenetIds.push('armed_pilgrimage');
  if (tenetsLower.includes('craft')) tenetIds.push('craft_as_worship');
  if (tenetIds.length === 0) tenetIds.push('jurist_courts', 'charity_alms', 'reliquary_veneration');

  return {
    id: rel.id || 'legacy_rel',
    theismId: familyLower.includes('animist')
      ? 'animism'
      : familyLower.includes('dual')
      ? 'cosmic_dualism'
      : 'monotheism',
    domainId,
    clergyId,
    doctrineId,
    tenetIds,
    ritualIds: ['solstice_vigil'],
    canonFormId: 'epistles',
    tabooIds: ['oathbreaking', 'sanctuary_ward_breach'],
    centerBurgId: rel.centerBurgId || rel.holySiteBurgId || undefined,
    holySiteBurgIds: rel.holySiteBurgId ? [rel.holySiteBurgId] : undefined,
    customName: rel.name,
  };
}
