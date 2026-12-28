import type {
  CompiledCultureProfile,
  CultureMechanics,
  CultureTerrainKey,
  ProceduralCultureSpec,
} from '../../types/culture';
import type { CultureLawOverrides } from '../../types/religion';
import type { Culture, WorldState } from '../../types/world';
import {
  ARCHITECTURE_STYLES,
  CULTURAL_ETHOS_DICT,
  CULTURAL_FOLKWAYS_DICT,
  HERITAGE_SUBSTRATES_DICT,
  MARTIAL_TRADITION_DICT,
  type FolkwayDef,
} from './cultureDictionaries';

// ============================================================================
// THE CULTURE COMPILER ENGINE (V17.5 — O(1) Cached Profile & Law Overrides)
// ============================================================================

function cultureSpecFingerprint(spec: ProceduralCultureSpec): string {
  const folkways = spec.folkwayIds ? spec.folkwayIds.join(',') : '';
  const parents = spec.parentCultureIds ? spec.parentCultureIds.join(',') : '';
  return `${spec.id}|${spec.name || ''}|${spec.ethosId}|${spec.heritageId}|${spec.martialId}|${spec.architectureId}|${spec.linguisticBaseId}|${spec.secondaryLinguisticId || ''}|${folkways}|${parents}|${spec.originType || ''}|${spec.foundedYear ?? ''}|${spec.hybridizationRegion || ''}`;
}

export class CultureEngine {
  private static compiledCultures = new Map<string, CompiledCultureProfile>();
  private static specFingerprints = new Map<string, string>();
  private static cultureArrayIndex = new WeakMap<
    Culture[],
    { len: number; byIdOrLower: Map<string, Culture> }
  >();

  static clearCache(): void {
    this.compiledCultures.clear();
    this.specFingerprints.clear();
  }

  private static findCultureFast(
    world: WorldState,
    cultureIdOrName: string
  ): Culture | undefined {
    const arr = world.cultures;
    if (!arr || arr.length === 0) return undefined;
    let entry = this.cultureArrayIndex.get(arr);
    if (!entry || entry.len !== arr.length) {
      const byIdOrLower = new Map<string, Culture>();
      for (let i = 0; i < arr.length; i++) {
        const c = arr[i];
        if (c.id && !byIdOrLower.has(c.id)) byIdOrLower.set(c.id, c);
        if (c.name) {
          const lower = c.name.trim().toLowerCase();
          if (lower && !byIdOrLower.has(lower)) byIdOrLower.set(lower, c);
        }
      }
      entry = { len: arr.length, byIdOrLower };
      this.cultureArrayIndex.set(arr, entry);
    }
    return entry.byIdOrLower.get(cultureIdOrName) ?? entry.byIdOrLower.get(cultureIdOrName.trim().toLowerCase());
  }

  static compileCulture(spec: ProceduralCultureSpec): CompiledCultureProfile {
    const fp = cultureSpecFingerprint(spec);
    if (
      this.compiledCultures.has(spec.id) &&
      this.specFingerprints.get(spec.id) === fp
    ) {
      return this.compiledCultures.get(spec.id)!;
    }

    const ethos =
      CULTURAL_ETHOS_DICT.find((e) => e.id === spec.ethosId) || CULTURAL_ETHOS_DICT[0];
    const heritage =
      HERITAGE_SUBSTRATES_DICT.find((h) => h.id === spec.heritageId) ||
      HERITAGE_SUBSTRATES_DICT[0];
    const martial =
      MARTIAL_TRADITION_DICT.find((m) => m.id === spec.martialId) ||
      MARTIAL_TRADITION_DICT[0];
    const arch =
      ARCHITECTURE_STYLES.find((a) => a.id === spec.architectureId) ||
      ARCHITECTURE_STYLES[0];
    const folkways = (spec.folkwayIds || [])
      .map((id) => CULTURAL_FOLKWAYS_DICT.find((f) => f.id === id))
      .filter((f): f is FolkwayDef => Boolean(f));

    const parts: CultureMechanics[] = [
      ethos.mechanics,
      heritage.mechanics,
      martial.mechanics,
      ...folkways.map((f) => f.mechanics),
    ];

    const terrainBonuses: Record<CultureTerrainKey, number> = {
      Coastal: 0,
      Forest: 0,
      Highlands: 0,
      Plains: 0,
      Desert: 0,
      Marsh: 0,
    };
    for (const m of parts) {
      if (m.terrainBonuses) {
        for (const [k, v] of Object.entries(m.terrainBonuses)) {
          const key = k as CultureTerrainKey;
          terrainBonuses[key] = Math.min(4, terrainBonuses[key] + (v ?? 0));
        }
      }
    }

    const sum = (fn: (m: CultureMechanics) => number | undefined, base = 0) =>
      parts.reduce((acc, m) => acc + (fn(m) ?? 0), base);
    const mult = (fn: (m: CultureMechanics) => number | undefined) =>
      parts.reduce((acc, m) => acc * (fn(m) ?? 1.0), 1.0);
    const lastDefined = <T>(fn: (m: CultureMechanics) => T | undefined): T | undefined => {
      for (let i = parts.length - 1; i >= 0; i--) {
        const val = fn(parts[i]);
        if (val !== undefined) return val;
      }
      return undefined;
    };

    const specialtySet = new Set<NonNullable<CultureMechanics['specialtyGoods']>[number]>();
    const tabooSet = new Set<NonNullable<CultureMechanics['tabooGoods']>[number]>();
    for (const m of parts) {
      if (m.specialtyGoods) {
        for (const g of m.specialtyGoods) specialtySet.add(g);
      }
      if (m.tabooGoods) {
        for (const g of m.tabooGoods) tabooSet.add(g);
      }
    }
    const specialtyGoods = Array.from(specialtySet).filter((g) => !tabooSet.has(g)).slice(0, 4);
    const tabooGoods = Array.from(tabooSet).slice(0, 4);

    const profile: CompiledCultureProfile = {
      id: spec.id,
      name: spec.name?.trim() || `${ethos.label} ${heritage.name}`,
      linguisticBaseId: spec.linguisticBaseId,
      secondaryLinguisticId: spec.secondaryLinguisticId,
      unitNoun: heritage.unitNoun,
      preferredTactic: martial.preferredTactic,
      preferredSuccession:
        lastDefined((m) => m.preferredSuccession) || ethos.preferredSuccession || 'Primogeniture',
      folkwayIds: folkways.map((f) => f.id),
      folkwayNames: folkways.map((f) => f.name),
      terrainBonuses,
      siegeAttackBonus: Math.min(14, sum((m) => m.siegeAttackBonus)),
      siegeDefenseBonus: Math.min(20, sum((m) => m.siegeDefenseBonus)),
      navalBonus: Math.min(4, sum((m) => m.navalBonus)),
      carryingCapMult: Math.max(
        0.92,
        Math.min(1.22, Math.round(mult((m) => m.carryingCapMult) * 100) / 100)
      ),
      fertilityMult: Math.max(
        0.85,
        Math.min(1.2, Math.round(mult((m) => m.fertilityMult) * 100) / 100)
      ),
      unrestOffset: Math.max(-5, Math.min(5, sum((m) => m.unrestOffset))),
      levyRecoveryMult: Math.max(
        0.85,
        Math.min(1.3, Math.round(mult((m) => m.levyRecoveryMult) * 100) / 100)
      ),
      tradeIncomeMult: Math.max(
        0.85,
        Math.min(1.25, Math.round(mult((m) => m.tradeIncomeMult) * 100) / 100)
      ),
      taxIncomeMult: Math.max(
        0.9,
        Math.min(1.15, Math.round(mult((m) => m.taxIncomeMult) * 100) / 100)
      ),
      duelCultureBonus: Math.min(4, sum((m) => m.duelCultureBonus)),
      assimilationSpeedMult: Math.max(
        0.55,
        Math.min(1.75, Math.round(mult((m) => m.assimilationSpeedMult) * 100) / 100)
      ),
      assimilationResistance: Math.max(
        0.55,
        Math.min(1.75, Math.round(mult((m) => m.assimilationResistance) * 100) / 100)
      ),
      scholarXpMult: Math.max(
        0.75,
        Math.min(1.45, Math.round(mult((m) => m.scholarXpMult) * 100) / 100)
      ),
      preferredLifestyleDomain:
        lastDefined((m) => m.preferredLifestyleDomain) ||
        ethos.mechanics.preferredLifestyleDomain ||
        'Martial',
      specialtyGoods,
      tabooGoods,
      architectureMaterials: arch.materialsDescription,
      iconicStructures: arch.iconicStructures,

      preferredLaborPolicy: lastDefined((m) => m.preferredLaborPolicy),
      preferredHouseholdCharter: lastDefined((m) => m.preferredHouseholdCharter),
      preferredUnwedCourtshipPolicy: lastDefined((m) => m.preferredUnwedCourtshipPolicy),
      allowsRansomCourtship: parts.some((m) => Boolean(m.allowsRansomCourtship)),
      allowsWardGuard: parts.some((m) => Boolean(m.allowsWardGuard)),
      allowsFreeCityAsylum: parts.some((m) => Boolean(m.allowsFreeCityAsylum)),
      femaleCommandersAllowed: lastDefined((m) => m.femaleCommandersAllowed) ?? false,
    };

    this.compiledCultures.set(spec.id, profile);
    this.specFingerprints.set(spec.id, fp);
    return profile;
  }

  static getCompiledCulture(
    world: WorldState,
    cultureIdOrName?: string
  ): CompiledCultureProfile | undefined {
    if (!cultureIdOrName) return undefined;
    const cult = this.findCultureFast(world, cultureIdOrName);
    if (!cult) return undefined;
    if (cult.proceduralSpec) {
      const compiled = this.compileCulture(cult.proceduralSpec);
      if (cult.name && compiled.name !== cult.name) {
        return { ...compiled, name: cult.name };
      }
      return compiled;
    }

    return this.compileCulture(buildFallbackSpecFromLegacyCulture(cult));
  }

  /**
   * Bridge adapter: feeds Culture customs into ReligionEngine.resolveReligiousSocialLaws(...)
   */
  static toLawOverrides(culture?: CompiledCultureProfile): CultureLawOverrides | undefined {
    if (!culture) return undefined;
    return {
      cultureName: culture.name,
      preferredLaborPolicy: culture.preferredLaborPolicy,
      preferredHouseholdCharter: culture.preferredHouseholdCharter,
      preferredUnwedCourtshipPolicy: culture.preferredUnwedCourtshipPolicy,
      allowsRansomCourtship: culture.allowsRansomCourtship,
      allowsFreeCityAsylum: culture.allowsFreeCityAsylum,
    };
  }
}

export function buildFallbackSpecFromLegacyCulture(cult: Culture): ProceduralCultureSpec {
  const raw = `${cult.ethos || ''} ${cult.heritage || ''} ${cult.languageGroup || ''} ${
    cult.martialTradition || ''
  } ${cult.name || ''}`.toLowerCase();

  let linguisticBaseId = cult.linguisticFamily || 'valorian';
  if (raw.includes('alpine') || raw.includes('canton') || raw.includes('alemann')) {
    linguisticBaseId = 'alpine';
  } else if (raw.includes('estuar') || raw.includes('hanse') || raw.includes('drecht') || raw.includes('tidal')) {
    linguisticBaseId = 'estuary';
  } else if (raw.includes('sunsteppe') || raw.includes('sogd') || raw.includes('caravan')) {
    linguisticBaseId = 'sunsteppe';
  } else if (raw.includes('insular') || raw.includes('pelag') || raw.includes('archipel')) {
    linguisticBaseId = 'insular';
  } else if (raw.includes('fenland') || raw.includes('mire') || raw.includes('sluice') || raw.includes('reed-')) {
    linguisticBaseId = 'fenland';
  } else if (raw.includes('taiga') || raw.includes('kalev') || raw.includes('boreal')) {
    linguisticBaseId = 'taiga';
  } else if (raw.includes('skald') || raw.includes('norse') || raw.includes('fjord')) {
    linguisticBaseId = 'skaldic';
  } else if (raw.includes('qadiri') || raw.includes('desert') || raw.includes('oasis')) {
    linguisticBaseId = 'qadiri';
  } else if (raw.includes('sylv') || raw.includes('forest') || raw.includes('bryth')) {
    linguisticBaseId = 'sylvathi';
  } else if (raw.includes('kharaz') || raw.includes('dwarf') || raw.includes('forge') || raw.includes('mountain')) {
    linguisticBaseId = 'kharaz';
  } else if (raw.includes('byzant') || raw.includes('hellen')) {
    linguisticBaseId = 'byzantion';
  } else if (raw.includes('stepp') || raw.includes('nomad')) {
    linguisticBaseId = 'steppic';
  } else if (raw.includes('ostland') || raw.includes('boyar')) {
    linguisticBaseId = 'ostlandic';
  } else if (raw.includes('iber') || raw.includes('sierra')) {
    linguisticBaseId = 'iberan';
  } else if (raw.includes('maritim') || raw.includes('lagoon') || raw.includes('port')) {
    linguisticBaseId = 'maritime';
  }

  let ethosId = 'vassal_proud_martial';
  if (raw.includes('alpine') || raw.includes('canton')) {
    ethosId = 'alpine_confederate';
  } else if (raw.includes('syndic') || raw.includes('bourse') || raw.includes('republic')) {
    ethosId = 'syndic_republican';
  } else if (raw.includes('mercant') || raw.includes('guild') || raw.includes('trade')) {
    ethosId = 'litigious_mercantile';
  } else if (raw.includes('seafar') || raw.includes('corsair') || raw.includes('maritime') || raw.includes('tidal')) {
    ethosId = 'corsair_maritime';
  } else if (raw.includes('nomad') || raw.includes('steppe')) {
    ethosId = 'pastoral_nomadic';
  } else if (raw.includes('sylvan') || raw.includes('forest')) {
    ethosId = 'spiritual_sylvan';
  } else if (raw.includes('stoic') || raw.includes('egalitarian')) {
    ethosId = 'stoic_egalitarian';
  }

  let heritageId = 'chartered_crown_lords';
  if (raw.includes('fjord') || raw.includes('coast')) heritageId = 'fjord_navigators';
  else if (raw.includes('mountain') || raw.includes('crag') || raw.includes('highland') || raw.includes('basalt')) {
    heritageId = 'crag_bridge_masons';
  } else if (raw.includes('forest') || raw.includes('sylvan')) {
    heritageId = 'elder_grove_keepers';
  } else if (raw.includes('steppe')) heritageId = 'steppe_outriders';

  return {
    id: cult.id || 'legacy_cult',
    name: cult.name || 'Traditional Folk',
    linguisticBaseId,
    ethosId,
    heritageId,
    martialId: 'shieldwall_discipline',
    folkwayIds: ['wergild_fines', 'hospitality_salt', 'apprentice_masterworks'],
    architectureId: 'ashlar_roman',
  };
}
