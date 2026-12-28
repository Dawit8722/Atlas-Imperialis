import type { ProceduralReligionSpec } from '../../types/religion';
import type { Culture, Religion, TerrainAffinity, WorldCell, WorldState } from '../../types/world';
import {
  CANON_FORMS,
  CLERGY_STRUCTURES,
  CORE_DOCTRINES,
  RELIGION_TENETS,
  SACRED_DOMAINS,
  SACRED_RITUALS_DICT,
  SACRED_TABOOS,
  THEISM_DICTIONARY,
  type SacredDomainDef,
  type SacredTabooDef,
  type TenetDef,
} from './religionDictionaries';
import { ReligionEngine, buildFallbackSpecFromLegacyReligion } from './religionEngine';
import { getDeityName } from './religionNamingBridge';

// ============================================================================
// PROCEDURAL RELIGION GENERATOR (V17.5 — Terrain-Weighted & Coherence-Checked)
// ============================================================================

const FALLBACK_COLORS = [
  '#EAB308',
  '#0284C7',
  '#16A34A',
  '#DC2626',
  '#9333EA',
  '#0D9488',
  '#F97316',
  '#E11D48',
  '#6366F1',
  '#CA8A04',
];

const SEASONS: Array<'Spring' | 'Summer' | 'Autumn' | 'Winter'> = [
  'Spring',
  'Summer',
  'Autumn',
  'Winter',
];

function shuffleWithPrng<T>(items: T[], prng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(prng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function pickWeightedDomain(
  cell: Partial<WorldCell> | undefined,
  prng: () => number,
  fallbackAffinities: TerrainAffinity[] = []
): SacredDomainDef {
  const affinitySet = new Set(fallbackAffinities);
  const weights = SACRED_DOMAINS.map((d) => {
    let w = 1.0;
    if (cell) {
      if (cell.isCoast && d.terrainBias.coast) w *= d.terrainBias.coast;
      if (cell.isRiver && d.terrainBias.river) w *= d.terrainBias.river;
      if ((cell.elevation || 0) > 0.55 && d.terrainBias.highland) w *= d.terrainBias.highland;
      if ((cell.moisture || 0) > 0.55 && d.terrainBias.forestOrWet) w *= d.terrainBias.forestOrWet;
      if ((cell.moisture || 0) < 0.3 && d.terrainBias.arid) w *= d.terrainBias.arid;
    } else if (affinitySet.size > 0) {
      if (affinitySet.has('coastal') && d.terrainBias.coast) w *= d.terrainBias.coast;
      if ((affinitySet.has('temperate') || affinitySet.has('coastal')) && d.terrainBias.river) w *= d.terrainBias.river;
      if (affinitySet.has('mountain') && d.terrainBias.highland) w *= d.terrainBias.highland;
      if (affinitySet.has('forest') && d.terrainBias.forestOrWet) {
        w *= d.terrainBias.forestOrWet;
      }
      if ((affinitySet.has('arid') || affinitySet.has('steppe')) && d.terrainBias.arid) w *= d.terrainBias.arid;
    }
    return w;
  });

  const total = weights.reduce((a, b) => a + b, 0);
  let roll = prng() * total;
  for (let i = 0; i < SACRED_DOMAINS.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return SACRED_DOMAINS[i];
  }
  return SACRED_DOMAINS[0];
}

function buildUniqueReligionName(
  domain: SacredDomainDef,
  clergy: (typeof CLERGY_STRUCTURES)[number],
  doctrine: (typeof CORE_DOCTRINES)[number],
  rawDeityName: string,
  prng: () => number,
  usedNames: Set<string>
): string {
  const adjPool = shuffleWithPrng(domain.adjectives, prng);
  const nounPool = shuffleWithPrng(domain.nouns, prng);
  const shortDeity = rawDeityName.replace(/^The\s+/i, '');
  const clergyWord = clergy.name.split(/[\s&-]+/).pop() || 'Prelacy';
  const docWord = doctrine.name.split(/\s+/)[0] || 'True';

  const candidates: string[] = [];
  for (const adj of adjPool) {
    for (const noun of nounPool) {
      candidates.push(
        `Order of the ${adj} ${noun}`,
        `${adj} ${clergy.name.split(' ')[0]} of the ${noun}`,
        `Covenant of the ${adj} ${noun}`,
        `${adj} Way of ${shortDeity}`,
        `Church of the ${adj} ${noun}`,
        `Sanctum of the ${adj} ${noun}`,
        `${docWord} Creed of ${shortDeity}`,
        `Testament of the ${adj} ${noun}`,
        `Synod of the ${noun}`,
        `${shortDeity}’s ${adj} Rite`,
        `Confraternity of ${noun} & ${adj} Light`,
        `${clergyWord} of ${shortDeity}`,
        `Fellowship of the ${adj} ${noun}`,
        `Canonical Faith of ${shortDeity}`
      );
    }
  }
  candidates.push(`${docWord} Faith of ${shortDeity}`);

  const shuffled = shuffleWithPrng(candidates, prng);
  for (const name of shuffled) {
    if (!usedNames.has(name.toLowerCase())) {
      usedNames.add(name.toLowerCase());
      return name;
    }
  }

  const fallback = `${domain.adjectives[0]} ${domain.nouns[0]} Rite`;
  usedNames.add(fallback.toLowerCase());
  return fallback;
}

function cleanDoubleThe(text: string): string {
  return text
    .replace(/\bthe\s+the\b/gi, (m) => (m[0] === 'T' ? 'The' : 'the'))
    .replace(/\bof\s+the\s+The\s+/g, 'of the ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export interface BuildSingleReligionOptions {
  id: string;
  prng: () => number;
  foundingCulture?: Culture;
  seatCell?: Partial<WorldCell>;
  holySeatBurgId?: string;
  fallbackAffinities?: TerrainAffinity[];
  usedNames: Set<string>;
  usedColors: Set<string>;
  usedSymbols: Set<string>;
  usedEpithets?: Set<string>;
  usedDeityTitles?: Set<string>;
  index: number;
}

export function synthesizeSingleProceduralReligion(opts: BuildSingleReligionOptions): Religion {
  const {
    id,
    prng,
    foundingCulture,
    seatCell,
    holySeatBurgId,
    fallbackAffinities,
    usedNames,
    usedColors,
    usedSymbols,
    usedEpithets,
    usedDeityTitles,
    index,
  } = opts;

  const domain = pickWeightedDomain(seatCell, prng, fallbackAffinities);
  const theism = THEISM_DICTIONARY[Math.floor(prng() * THEISM_DICTIONARY.length)];
  const clergy = CLERGY_STRUCTURES[Math.floor(prng() * CLERGY_STRUCTURES.length)];
  const docPool = CORE_DOCTRINES.filter((d) => !d.incompatibleDomains?.includes(domain.id));
  const doctrine = docPool[Math.floor(prng() * docPool.length)] || CORE_DOCTRINES[0];
  const canon = CANON_FORMS[Math.floor(prng() * CANON_FORMS.length)];

  // Select 3-5 mutually coherent tenets
  const targetTenets = prng() > 0.72 ? 5 : prng() > 0.35 ? 4 : 3;
  const chosenTenets: TenetDef[] = [];
  const tenetPool = shuffleWithPrng(
    RELIGION_TENETS.filter(
      (t) =>
        !t.excludesDoctrines?.includes(doctrine.id) &&
        !theism.forbiddenTenets?.includes(t.id) &&
        !(clergy.mechanics.clericalCelibacy && t.id === 'dynastic_consorts')
    ),
    prng
  );

  for (const cand of tenetPool) {
    if (chosenTenets.length >= targetTenets) break;
    const conflicts = chosenTenets.some(
      (ct) =>
        ct.id === cand.id ||
        ct.conflictsWith?.includes(cand.id) ||
        cand.conflictsWith?.includes(ct.id)
    );
    if (!conflicts) chosenTenets.push(cand);
  }

  // Select 1-3 compatible sacred rituals (enforcing ascetic / iron_restraint / theism rules)
  const isAscetic =
    doctrine.id === 'ascetic_renunciation' ||
    chosenTenets.some((t) => t.id === 'iron_restraint_vows');
  const ritualPool = shuffleWithPrng(
    SACRED_RITUALS_DICT.filter(
      (r) =>
        !r.excludesDoctrines?.includes(doctrine.id) &&
        !theism.forbiddenRituals?.includes(r.id) &&
        !(isAscetic && (r.id === 'equinox_hearth_rite' || r.id === 'temple_cantors'))
    ),
    prng
  );
  const targetRituals = prng() > 0.78 ? 3 : prng() > 0.45 ? 2 : 1;
  const chosenRituals = ritualPool.slice(0, targetRituals);

  // Select 2-4 ideological taboos from distinct domains without contradicting core tenets/doctrine
  const isFreeCitizenry =
    chosenTenets.some((t) => t.id === 'universal_civic_freedom') ||
    doctrine.mechanics.laborPolicy === 'free_citizenry';
  const isCaptiveHolder =
    chosenTenets.some((t) => t.id === 'captive_tribute_mandate') ||
    doctrine.mechanics.laborPolicy === 'bonded_labor';
  const allowsUnwedCourtship = chosenTenets.some(
    (t) => t.id === 'handfasting_blessing' || t.id === 'hearth_liberty'
  );
  const hasHearthLiberty = chosenTenets.some((t) => t.id === 'hearth_liberty');
  const allowsBrotherhood = chosenTenets.some((t) => t.id === 'sacred_band_brotherhood');
  const allowsPluralOrConsorts = chosenTenets.some(
    (t) => t.id === 'dynastic_consorts' || t.id === 'plural_hearth_canon'
  );
  const isClericalCelibate =
    Boolean(clergy.mechanics.clericalCelibacy) ||
    chosenTenets.some((t) => t.id === 'clerical_celibacy') ||
    chosenRituals.some((r) => r.id === 'votive_steward_orders');

  const tabooPool = shuffleWithPrng(
    SACRED_TABOOS.filter((tb) => {
      if (isCaptiveHolder && tb.id === 'bonded_servitude_ban') return false;
      if (isFreeCitizenry && (tb.id === 'conscripting_faithful' || tb.id === 'ward_mistreatment')) {
        return false;
      }
      if (allowsUnwedCourtship && tb.id === 'unwed_wardship_breach') return false;
      if (hasHearthLiberty && (tb.id === 'unlicensed_companionship' || tb.id === 'hearth_vow_breach')) {
        return false;
      }
      if (allowsBrotherhood && tb.id === 'unlicensed_companionship') return false;
      if (allowsPluralOrConsorts && tb.id === 'clerical_vow_breach') return false;
      if (!isClericalCelibate && tb.id === 'clerical_vow_breach') return false;
      if (
        chosenTenets.some((t) => t.id === 'jurist_courts') &&
        tb.id === 'writing_oral_lore'
      ) {
        return false;
      }
      return true;
    }),
    prng
  );

  const targetTaboos = prng() > 0.68 ? 4 : prng() > 0.2 ? 3 : 2;
  const chosenTaboos: SacredTabooDef[] = [];
  for (const tb of tabooPool) {
    if (chosenTaboos.length >= targetTaboos) break;
    if (!chosenTaboos.some((existing) => existing.domain === tb.domain)) {
      chosenTaboos.push(tb);
    }
  }

  let rawDeityName = getDeityName(foundingCulture?.proceduralSpec?.linguisticBaseId, prng);
  const epithetPool = shuffleWithPrng(domain.epithets, prng);
  const chosenEpithet =
    epithetPool.find((ep) => !usedEpithets || !usedEpithets.has(ep.toLowerCase())) ||
    `${domain.adjectives[index % domain.adjectives.length]} ${epithetPool[0] || domain.nouns[0]}`;
  usedEpithets?.add(chosenEpithet.toLowerCase());

  let fullDeityTitle = cleanDoubleThe(theism.deityTitleTemplate(rawDeityName, chosenEpithet));
  if (usedDeityTitles && usedDeityTitles.has(fullDeityTitle.toLowerCase())) {
    const altAdj = domain.adjectives[Math.floor(prng() * domain.adjectives.length)] || 'Exalted';
    rawDeityName = getDeityName(foundingCulture?.proceduralSpec?.linguisticBaseId, () => (prng() + 0.37) % 1);
    fullDeityTitle = cleanDoubleThe(theism.deityTitleTemplate(rawDeityName, `${altAdj} ${chosenEpithet}`));
  }
  usedDeityTitles?.add(fullDeityTitle.toLowerCase());

  const customName = cleanDoubleThe(
    buildUniqueReligionName(domain, clergy, doctrine, rawDeityName, prng, usedNames)
  );

  const symbol = domain.icons.find((s) => !usedSymbols.has(s)) || domain.icons[index % domain.icons.length];
  usedSymbols.add(symbol);

  const color =
    domain.colors.find((c) => !usedColors.has(c.toLowerCase())) ||
    FALLBACK_COLORS.find((c) => !usedColors.has(c.toLowerCase())) ||
    FALLBACK_COLORS[index % FALLBACK_COLORS.length];
  usedColors.add(color.toLowerCase());

  const randNoun = domain.nouns[Math.floor(prng() * domain.nouns.length)] || domain.nouns[0];
  const randAdj = domain.adjectives[Math.floor(prng() * domain.adjectives.length)] || domain.adjectives[0];
  const shortDeity = rawDeityName.replace(/^The\s+/i, '');
  const cleanDomainLead = domain.name.split('&')[0].trim().replace(/^The\s+/i, '');
  const textVariants = [
    `${canon.prefix} of the ${randAdj} ${randNoun}`,
    `${canon.prefix} of ${shortDeity}`,
    `The ${randAdj} ${canon.prefix}`,
    `${canon.prefix} of the ${cleanDomainLead}`,
    `Book of the ${randAdj} ${randNoun}`,
    `Testament of ${shortDeity}’s ${randNoun}`,
  ];
  const sacredTextChosen = cleanDoubleThe(textVariants[Math.floor(prng() * textVariants.length)]);
  const pilgrimageRiteChosen = cleanDoubleThe(
    domain.pilgrimageRites[Math.floor(prng() * domain.pilgrimageRites.length)] ||
      domain.pilgrimageRites[0]
  );

  const relSpec: ProceduralReligionSpec = {
    id,
    theismId: theism.id,
    domainId: domain.id,
    clergyId: clergy.id,
    doctrineId: doctrine.id,
    tenetIds: chosenTenets.map((t) => t.id),
    ritualIds: chosenRituals.map((r) => r.id),
    canonFormId: canon.id,
    tabooIds: chosenTaboos.map((tb) => tb.id),
    foundingCultureId: foundingCulture?.id,
    holySeason: SEASONS[Math.floor(prng() * SEASONS.length)],
    centerBurgId: holySeatBurgId,
    holySiteBurgIds: holySeatBurgId ? [holySeatBurgId] : undefined,
    customName,
    customSymbol: symbol,
    customColor: color,
    customDeity: fullDeityTitle,
    originType: 'founded',
    sacredTextChosen,
    pilgrimageRiteChosen,
  };

  const compiled = ReligionEngine.compileReligion(relSpec);
  const sacredMyth = cleanDoubleThe(
    `In the dawn before memory, ${fullDeityTitle} ${theism.mythGrammar.creationVerb} from ${theism.mythGrammar.divineRealm}, bequeathing the ${compiled.sacredText} (${canon.medium}, ${canon.preservationSite}) to guard mortals against ${theism.mythGrammar.transgressionNoun}.`
  );
  relSpec.customSacredMyth = sacredMyth;

  const zealousness = Math.max(
    25,
    Math.min(
      95,
      Math.round(
        50 +
          (compiled.heresyRateMult - 1) * 28 +
          Math.max(0, -compiled.opinionVsOtherFaith) * 0.9 +
          (compiled.warDesireMult - 1) * 20
      )
    )
  );

  return {
    id,
    name: customName,
    deity: fullDeityTitle,
    doctrine: `${doctrine.name} — ${doctrine.summary}`,
    sacredMyth,
    holySiteBurgId: holySeatBurgId || '',
    centerBurgId: holySeatBurgId,
    symbol,
    color,
    theologyFamily: `${domain.name} (${theism.name})`,
    clergyTitle: compiled.clergyTitle,
    sanctuaryNoun: compiled.sanctuaryNoun,
    sacredText: compiled.sacredText,
    pilgrimageRite: compiled.pilgrimageRite,
    tenets: chosenTenets.map((t) => t.label),
    zealousness,
    proceduralSpec: relSpec,
  };
}

/**
 * Generates initial faiths before or after burgs exist (for WorldGenerator & Builder worlds),
 * respecting any modded preset religions while attaching full ProceduralReligionSpec profiles.
 */
export function synthesizeProceduralReligionBatch(
  count: number,
  prng: () => number,
  dominantAffinities: TerrainAffinity[] = [],
  cultures: Culture[] = [],
  moddedReligions: Array<{ name: string; deity: string; doctrine: string; symbol: string; color: string }> = []
): Religion[] {
  ReligionEngine.clearCache();
  const result: Religion[] = [];
  const usedNames = new Set<string>();
  const usedColors = new Set<string>();
  const usedSymbols = new Set<string>();
  const usedEpithets = new Set<string>();
  const usedDeityTitles = new Set<string>();

  for (const mr of moddedReligions) {
    if (result.length >= count) break;
    usedNames.add(mr.name.toLowerCase());
    usedColors.add(mr.color.toLowerCase());
    usedSymbols.add(mr.symbol);
    const id = `religion_${result.length + 1}`;
    const base: Religion = {
      id,
      name: mr.name,
      deity: mr.deity,
      doctrine: mr.doctrine,
      sacredMyth: `Ancient testament of ${mr.deity} handed down through consecrated sanctuaries.`,
      holySiteBurgId: '',
      symbol: mr.symbol,
      color: mr.color,
      theologyFamily: 'Custom Modded Tradition',
      clergyTitle: 'High Prelate',
      sanctuaryNoun: 'high sanctuary',
      sacredText: `Codex of ${mr.name}`,
      pilgrimageRite: 'Annual Pilgrimage to the Mother Sanctuary',
      tenets: mr.doctrine
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      zealousness: 55,
    };
    base.proceduralSpec = buildFallbackSpecFromLegacyReligion(base);
    result.push(base);
  }

  for (let i = result.length; i < count; i++) {
    const foundingCulture = cultures.length > 0 ? cultures[i % cultures.length] : undefined;
    result.push(
      synthesizeSingleProceduralReligion({
        id: `religion_${i + 1}`,
        prng,
        foundingCulture,
        fallbackAffinities: dominantAffinities,
        usedNames,
        usedColors,
        usedSymbols,
        usedEpithets,
        usedDeityTitles,
        index: i,
      })
    );
  }

  return result;
}

/**
 * Full V17.5 Procedural Religion Generation Pipeline on an existing WorldState
 * (requires burgs; binds Holy Seats, Realms, Counties, Burgs, and Characters).
 */
export function generateProceduralReligions(
  world: WorldState,
  prng: () => number
): void {
  ReligionEngine.clearCache();
  const burgs = world.burgs || [];
  if (burgs.length === 0) return;

  const cultures = world.cultures || [];
  const numReligions = Math.max(
    3,
    Math.min(6, world.realms?.length || cultures.length || 4)
  );
  const usedNames = new Set<string>();
  const usedColors = new Set<string>();
  const usedSymbols = new Set<string>();
  const usedEpithets = new Set<string>();
  const usedDeityTitles = new Set<string>();
  const usedSeatIds = new Set<string>();

  world.religions = [];

  for (let i = 0; i < numReligions; i++) {
    const foundingCulture = cultures.length > 0 ? cultures[i % cultures.length] : undefined;
    const culturalBurgs = foundingCulture
      ? burgs.filter(
          (b) =>
            !usedSeatIds.has(b.id) &&
            (b.cultureId === foundingCulture.id || b.culture === foundingCulture.name)
        )
      : [];
    const fallbackBurgs = burgs.filter((b) => !usedSeatIds.has(b.id));
    const holySeat =
      culturalBurgs.find((b) => b.isCapital) ||
      culturalBurgs[0] ||
      fallbackBurgs.find((b) => b.type === 'Ancient Sanctuary') ||
      fallbackBurgs[0] ||
      burgs[i % burgs.length];

    if (holySeat) usedSeatIds.add(holySeat.id);
    const seatCell =
      holySeat?.cellIndex !== undefined ? world.cells?.[holySeat.cellIndex] : undefined;

    const rel = synthesizeSingleProceduralReligion({
      id: `religion_${i + 1}`,
      prng,
      foundingCulture,
      seatCell,
      holySeatBurgId: holySeat?.id,
      usedNames,
      usedColors,
      usedSymbols,
      usedEpithets,
      usedDeityTitles,
      index: i,
    });

    world.religions.push(rel);

    if (holySeat) {
      holySeat.isHolySite = true;
      holySeat.religionId = rel.id;
    }
  }

  bindProceduralReligionsToWorld(world);
}

/**
 * Synchronizes religionId, centerBurgId, holySiteBurgId, and character realmReligionId
 * across realms, counties, burgs, and characters after territories & settlements exist.
 */
export function bindProceduralReligionsToWorld(world: WorldState): void {
  const religions = world.religions || [];
  const burgs = world.burgs || [];
  const realms = world.realms || [];
  const counties = world.counties || [];
  const characters = world.characters || [];

  if (religions.length === 0) return;

  const relByNameLower = new Map<string, Religion>();
  const relById = new Map<string, Religion>();
  for (const r of religions) {
    relById.set(r.id, r);
    relByNameLower.set(r.name.trim().toLowerCase(), r);
    if (!r.proceduralSpec) {
      r.proceduralSpec = buildFallbackSpecFromLegacyReligion(r);
    }
  }

  // Ensure every religion has a bound physical Holy Seat & centerBurgId
  const usedHolySites = new Set<string>(
    religions
      .map((r) => r.holySiteBurgId || r.centerBurgId)
      .filter((id): id is string => Boolean(id))
  );

  religions.forEach((rel, i) => {
    let seatId = rel.holySiteBurgId || rel.centerBurgId;
    if (!seatId || !burgs.some((b) => b.id === seatId)) {
      const faithfulRealmIds = new Set(
        realms
          .filter(
            (rm) =>
              rm.religionId === rel.id ||
              (rm.religion || '').trim().toLowerCase() === rel.name.trim().toLowerCase()
          )
          .map((rm) => rm.id)
      );
      const candidates = burgs.filter((b) => !usedHolySites.has(b.id));
      const picked =
        candidates.find((b) => faithfulRealmIds.has(b.stateId) && b.type === 'Ancient Sanctuary') ||
        candidates.find((b) => b.type === 'Ancient Sanctuary') ||
        candidates.find((b) => faithfulRealmIds.has(b.stateId) && b.isCapital) ||
        candidates.find((b) => faithfulRealmIds.has(b.stateId)) ||
        candidates[i % Math.max(1, candidates.length)] ||
        burgs[i % Math.max(1, burgs.length)];
      seatId = picked?.id || '';
      if (seatId) usedHolySites.add(seatId);
    }

    rel.holySiteBurgId = seatId;
    rel.centerBurgId = seatId || undefined;
    if (rel.proceduralSpec) {
      rel.proceduralSpec.centerBurgId = seatId || undefined;
      rel.proceduralSpec.holySiteBurgIds = seatId ? [seatId] : undefined;
    }
    const seatBurg = seatId ? burgs.find((b) => b.id === seatId) : undefined;
    if (seatBurg) {
      seatBurg.isHolySite = true;
      seatBurg.religionId = rel.id;
    }
  });

  // Bind realms
  realms.forEach((realm, idx) => {
    const matched =
      (realm.religionId && relById.get(realm.religionId)) ||
      (realm.religion && relByNameLower.get(realm.religion.trim().toLowerCase())) ||
      religions[idx % religions.length];
    if (matched) {
      realm.religionId = matched.id;
      realm.religion = matched.name;
    }
  });

  const realmMap = new Map(realms.map((r) => [r.id, r]));

  // Bind counties
  for (const county of counties) {
    const parentRealm = realmMap.get(county.realmId);
    const matched =
      (county.religionId && relById.get(county.religionId)) ||
      (county.religion && relByNameLower.get(county.religion.trim().toLowerCase())) ||
      (parentRealm?.religionId && relById.get(parentRealm.religionId)) ||
      religions[0];
    if (matched) {
      county.religionId = matched.id;
      county.religion = matched.name;
    }
  }

  const countyMap = new Map(counties.map((c) => [c.id, c]));

  // Bind burgs
  for (const burg of burgs) {
    if (burg.religionId && relById.has(burg.religionId)) continue;
    const county = burg.countyId ? countyMap.get(burg.countyId) : undefined;
    const realm = realmMap.get(burg.stateId);
    const fallbackId = county?.religionId || realm?.religionId || religions[0]?.id;
    if (fallbackId) {
      burg.religionId = fallbackId;
    }
  }

  // Bind characters to their sovereign realm faith if not explicitly assigned
  for (const ch of characters) {
    if (!ch.realmReligionId) {
      const realm = realmMap.get(ch.realmId);
      if (realm?.religionId) ch.realmReligionId = realm.religionId;
    }
  }

  ReligionEngine.clearCache();
}

function scoreBurgForReligionSeat(
  burg: WorldState['burgs'][number],
  cell: WorldCell | undefined,
  rel: Religion
): number {
  let s = 12;
  if (burg.type === 'Ancient Sanctuary') s += 26;
  if (burg.isCapital) s += 12;
  const dom = rel.proceduralSpec?.domainId || '';
  if (rel.proceduralSpec?.foundingCultureId && (burg.cultureId === rel.proceduralSpec.foundingCultureId || cell?.cultureId === rel.proceduralSpec.foundingCultureId)) {
    s += 20;
  }
  if (cell) {
    if ((dom.includes('sea') || dom.includes('tempest') || dom.includes('tides')) && cell.isCoast) s += 24;
    if ((dom.includes('forge') || dom.includes('stone') || dom.includes('crag') || dom.includes('mountain')) && (cell.elevation > 0.52 || cell.reliefType === 'mountain')) s += 24;
    if ((dom.includes('verdant') || dom.includes('sylvan') || dom.includes('hearth') || dom.includes('grove')) && (cell.biome.includes('Forest') || cell.reliefType === 'forest')) s += 22;
    if ((dom.includes('sun') || dom.includes('dawn') || dom.includes('dune') || dom.includes('sky')) && (cell.temperature > 0.55 || cell.elevation > 0.44)) s += 16;
    if (cell.isRiver) s += 6;
  }
  return s;
}

/**
 * Propagates faiths organically across world cells via Holy Sites, cultural kinship,
 * rivers, coasts, and trade corridors, producing natural religious regions, border minorities,
 * and cross-border confessions.
 */
export function distributeReligionsSpatially(
  world: WorldState,
  prng: () => number
): void {
  const religions = world.religions || [];
  const cells = world.cells || [];
  const burgs = world.burgs || [];
  const counties = world.counties || [];
  const realms = world.realms || [];
  const neighbors: number[][] | undefined = world.mesh?.r_neighbors;
  const seaLevel = world.settings?.terrainSim?.seaLevel ?? 0.28;

  if (religions.length === 0 || cells.length === 0 || !neighbors) return;

  const relById = new Map(religions.map((r) => [r.id, r]));
  const cultureById = new Map((world.cultures || []).map((c) => [c.id, c]));

  // Reset old holy-site tags before reassigning clean seats
  for (const b of burgs) {
    b.isHolySite = false;
  }

  // 1. Choose geographically & culturally matched, spatially distributed Holy Seats
  const seedNodes: Array<{ cellIdx: number; relIdx: number; initialCost: number }> = [];
  const usedBurgIds = new Set<string>();
  const usedCells = new Set<number>();

  religions.forEach((rel, relIdx) => {
    const existingSeat = (rel.holySiteBurgId || rel.centerBurgId)
      ? burgs.find((b) => b.id === (rel.holySiteBurgId || rel.centerBurgId) && !usedBurgIds.has(b.id))
      : undefined;

    let chosenBurg = existingSeat;
    if (!chosenBurg && burgs.length > 0) {
      let bestB = burgs[relIdx % burgs.length];
      let bestScore = -Infinity;
      for (const b of burgs) {
        if (usedBurgIds.has(b.id)) continue;
        const bCell = b.cellIndex !== undefined ? cells[b.cellIndex] : undefined;
        let minSeatDist = Infinity;
        for (const s of seedNodes) {
          const sc = cells[s.cellIdx];
          if (!sc) continue;
          const d = Math.hypot(b.x - sc.x, b.y - sc.y);
          if (d < minSeatDist) minSeatDist = d;
        }
        const spacingBonus = seedNodes.length === 0 ? 30 : Math.min(200, minSeatDist) * 0.42;
        const crowdPenalty = minSeatDist < 85 ? -75 : 0;
        const score = scoreBurgForReligionSeat(b, bCell, rel) + spacingBonus + crowdPenalty + prng() * 5;
        if (score > bestScore) {
          bestScore = score;
          bestB = b;
        }
      }
      chosenBurg = bestB;
    }

    if (chosenBurg) {
      usedBurgIds.add(chosenBurg.id);
      chosenBurg.isHolySite = true;
      chosenBurg.religionId = rel.id;
      rel.holySiteBurgId = chosenBurg.id;
      rel.centerBurgId = chosenBurg.id;
      if (rel.proceduralSpec) {
        rel.proceduralSpec.centerBurgId = chosenBurg.id;
        rel.proceduralSpec.holySiteBurgIds = [chosenBurg.id];
      }
      const seatCellIdx = chosenBurg.cellIndex !== undefined ? chosenBurg.cellIndex : cells.findIndex((c) => c.burgId === chosenBurg!.id);
      if (seatCellIdx >= 0 && cells[seatCellIdx]) {
        usedCells.add(seatCellIdx);
        seedNodes.push({ cellIdx: seatCellIdx, relIdx, initialCost: 0 });
      }
    } else {
      // Fallback: pick a land cell directly
      const landCells = cells.filter((c) => c.elevation >= seaLevel && !usedCells.has(c.index));
      const pickedCell = landCells[Math.floor((relIdx / religions.length) * landCells.length)] || landCells[0];
      if (pickedCell) {
        usedCells.add(pickedCell.index);
        seedNodes.push({ cellIdx: pickedCell.index, relIdx, initialCost: 0 });
      }
    }

    // Zealous / proselytizing faiths also establish a distant missionary port/shrine
    if ((rel.zealousness ?? 50) >= 62 && burgs.length > religions.length * 2) {
      const missionCand = burgs.find(
        (b) =>
          !usedBurgIds.has(b.id) &&
          (b.type === 'Trade Port' || b.type === 'Ancient Sanctuary' || (b.connectedRouteCount || 0) >= 3) &&
          (!chosenBurg || Math.hypot(b.x - chosenBurg.x, b.y - chosenBurg.y) > 150)
      );
      if (missionCand && missionCand.cellIndex !== undefined && !usedCells.has(missionCand.cellIndex)) {
        usedCells.add(missionCand.cellIndex);
        seedNodes.push({ cellIdx: missionCand.cellIndex, relIdx, initialCost: 4.5 });
      }
    }
  });

  if (seedNodes.length === 0) return;

  // 2. Multi-source Dijkstra over cells combining cultural kinship, trade routes, & geography
  type RelNode = { cellIdx: number; relIdx: number; cost: number };
  const heap: RelNode[] = [];
  const push = (n: RelNode) => {
    heap.push(n);
    let idx = heap.length - 1;
    while (idx > 0) {
      const p = (idx - 1) >> 1;
      if (heap[p].cost <= heap[idx].cost) break;
      [heap[p], heap[idx]] = [heap[idx], heap[p]];
      idx = p;
    }
  };
  const pop = (): RelNode | undefined => {
    if (heap.length === 0) return undefined;
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      let idx = 0;
      const len = heap.length;
      while (true) {
        const l = idx * 2 + 1;
        const r = idx * 2 + 2;
        let sm = idx;
        if (l < len && heap[l].cost < heap[sm].cost) sm = l;
        if (r < len && heap[r].cost < heap[sm].cost) sm = r;
        if (sm === idx) break;
        [heap[idx], heap[sm]] = [heap[sm], heap[idx]];
        idx = sm;
      }
    }
    return top;
  };

  const nCells = cells.length;
  const bestRel = new Int16Array(nCells).fill(-1);
  const bestCost = new Float32Array(nCells).fill(Infinity);
  const secRel = new Int16Array(nCells).fill(-1);
  const secCost = new Float32Array(nCells).fill(Infinity);

  for (const sn of seedNodes) {
    if (sn.initialCost < bestCost[sn.cellIdx]) {
      bestRel[sn.cellIdx] = sn.relIdx;
      bestCost[sn.cellIdx] = sn.initialCost;
      push({ cellIdx: sn.cellIdx, relIdx: sn.relIdx, cost: sn.initialCost });
    }
  }

  while (heap.length > 0) {
    const cur = pop()!;
    const { cellIdx, relIdx, cost } = cur;
    if (cost > secCost[cellIdx]) continue;
    const rel = religions[relIdx];
    const zealMult = Math.max(0.76, Math.min(1.22, 1.18 - ((rel.zealousness ?? 50) - 35) * 0.005));
    const foundingCultId = rel.proceduralSpec?.foundingCultureId;
    const foundingFam = foundingCultId ? cultureById.get(foundingCultId)?.linguisticFamily : undefined;
    const curCell = cells[cellIdx];

    for (const nIdx of neighbors[cellIdx] || []) {
      const nbr = cells[nIdx];
      if (!nbr) continue;

      let stepCost = 1.0 * zealMult;
      const isWater = nbr.elevation < seaLevel;
      if (isWater) {
        const seaDomain = rel.proceduralSpec?.domainId?.includes('sea') || rel.proceduralSpec?.domainId?.includes('tempest');
        stepCost *= seaDomain ? 5.2 : 12.5;
      } else {
        // Cultural kinship speeds religious conversion dramatically
        if (foundingCultId && nbr.cultureId === foundingCultId) {
          stepCost *= 0.56;
        } else if (foundingFam && nbr.cultureId && cultureById.get(nbr.cultureId)?.linguisticFamily === foundingFam) {
          stepCost *= 0.78;
        }
        // Trade corridors, rivers & coastal sea lanes carry missionaries
        if ((nbr.trafficVolume || 0) > 0.25) stepCost *= 0.64;
        if (nbr.isRiver) stepCost *= 0.74;
        if (nbr.isCoast) stepCost *= 0.82;
        if (nbr.reliefType === 'mountain' || nbr.elevation >= 0.62) stepCost *= 1.85;
        if (curCell.realmId && nbr.realmId && curCell.realmId !== nbr.realmId) {
          stepCost *= 1.24; // State patronage slows—but never blocks—cross-border faith spread
        }
      }

      const warp = 1.0 + Math.cos(nbr.x * 0.025 - nbr.y * 0.031 + relIdx * 2.3) * 0.26;
      const nextCost = cost + stepCost * Math.max(0.55, warp);
      if (isWater && nextCost > 24) continue;

      if (bestRel[nIdx] === relIdx) {
        if (nextCost < bestCost[nIdx]) {
          bestCost[nIdx] = nextCost;
          push({ cellIdx: nIdx, relIdx, cost: nextCost });
        }
      } else if (nextCost < bestCost[nIdx]) {
        if (bestRel[nIdx] !== -1) {
          secRel[nIdx] = bestRel[nIdx];
          secCost[nIdx] = bestCost[nIdx];
        }
        bestRel[nIdx] = relIdx;
        bestCost[nIdx] = nextCost;
        push({ cellIdx: nIdx, relIdx, cost: nextCost });
      } else if (nextCost < secCost[nIdx] && bestRel[nIdx] !== relIdx) {
        secRel[nIdx] = relIdx;
        secCost[nIdx] = nextCost;
        push({ cellIdx: nIdx, relIdx, cost: nextCost });
      }
    }
  }

  for (const cell of cells) {
    if (cell.elevation < seaLevel) {
      cell.religionId = undefined;
      cell.minorityReligionId = undefined;
      continue;
    }
    let idx = bestRel[cell.index];
    if (idx < 0) {
      let minD = Infinity;
      seedNodes.forEach((sn) => {
        const sc = cells[sn.cellIdx];
        if (!sc) return;
        const d = Math.hypot(cell.x - sc.x, cell.y - sc.y);
        if (d < minD) {
          minD = d;
          idx = sn.relIdx;
        }
      });
    }
    if (idx >= 0 && religions[idx]) {
      cell.religionId = religions[idx].id;
      const sec = secRel[cell.index];
      if (
        sec >= 0 &&
        sec !== idx &&
        religions[sec] &&
        secCost[cell.index] <= Math.max(bestCost[cell.index], 1) * 1.24
      ) {
        cell.minorityReligionId = religions[sec].id;
      } else {
        cell.minorityReligionId = undefined;
      }
    }
  }

  // 3. Synchronize counties, burgs, realms, and characters from spatial cell distribution
  for (const county of counties) {
    const counts = new Map<string, number>();
    const minCounts = new Map<string, number>();
    for (const cIdx of county.cellIndices || []) {
      const cell = cells[cIdx];
      if (!cell || cell.elevation < seaLevel) continue;
      if (cell.religionId) counts.set(cell.religionId, (counts.get(cell.religionId) || 0) + 1);
      if (cell.minorityReligionId) minCounts.set(cell.minorityReligionId, (minCounts.get(cell.minorityReligionId) || 0) + 1);
    }
    if (counts.size > 0) {
      const sorted = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
      const majRel = relById.get(sorted[0][0]);
      if (majRel) {
        county.religionId = majRel.id;
        county.religion = majRel.name;
      }
      const totalC = Array.from(counts.values()).reduce((s, v) => s + v, 0);
      const runnerId = sorted[1]?.[0] || Array.from(minCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0];
      const runnerRel = runnerId && runnerId !== majRel?.id ? relById.get(runnerId) : undefined;
      const runnerShare = runnerId ? ((counts.get(runnerId) || 0) + (minCounts.get(runnerId) || 0) * 0.6) / Math.max(1, totalC) : 0;
      if (runnerRel && runnerShare >= 0.16) {
        county.minorityReligionId = runnerRel.id;
        county.minorityReligion = runnerRel.name;
      } else {
        county.minorityReligionId = undefined;
        county.minorityReligion = undefined;
      }
    }
  }

  for (const burg of burgs) {
    if (burg.isHolySite && burg.religionId && relById.has(burg.religionId)) continue;
    const bCell = burg.cellIndex !== undefined ? cells[burg.cellIndex] : undefined;
    if (bCell?.religionId && relById.has(bCell.religionId)) {
      burg.religionId = bCell.religionId;
      if (bCell.minorityReligionId && relById.has(bCell.minorityReligionId)) {
        const mr = relById.get(bCell.minorityReligionId)!;
        burg.minorityReligionId = mr.id;
        burg.minorityReligion = mr.name;
      } else {
        burg.minorityReligionId = undefined;
        burg.minorityReligion = undefined;
      }
    }
  }

  for (const realm of realms) {
    const capBurg = burgs.find((b) => b.id === realm.capitalBurgId);
    const crownCounts = new Map<string, number>();
    for (const c of cells) {
      if (c.realmId === realm.id && c.elevation >= seaLevel && c.religionId) {
        crownCounts.set(c.religionId, (crownCounts.get(c.religionId) || 0) + 1);
      }
    }
    const topRealmRelId =
      capBurg?.religionId ||
      Array.from(crownCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0];
    const matched = topRealmRelId ? relById.get(topRealmRelId) : undefined;
    if (matched) {
      realm.religionId = matched.id;
      realm.religion = matched.name;
    }
  }

  bindProceduralReligionsToWorld(world);
}
