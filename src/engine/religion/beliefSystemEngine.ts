import { pushHistoricalEvent } from "../canonicalLedgerEngine";
import type {
  AffectiveEmotion,
  BeliefGenomeVector,
  BeliefSystem,
  BurialMode,
  CalendarRite,
  CentralMyth,
  CentralMythMotif,
  DomainEntityDef,
  EcumenicalSynodRecord,
  MembershipRule,
  MinorityPolicy,
  NuminousEventRecord,
  PenaltyMode,
  SacredBoundary,
  SacredBoundaryTargetType,
  SacredRelic,
  UltimateTension,
  VeneratedFigure,
} from '../../types/religion';
import type { Burg, Character, Realm, Religion, WorldState } from '../../types/world';
import type { CompiledCultureProfile } from '../../types/culture';
import { CultureEngine } from '../culture/cultureEngine';
import { ReligionEngine, buildFallbackSpecFromLegacyReligion } from './religionEngine';
import { rollDiceCheck, createDiceRng } from '../diceEngine';
import { getMonarchPersonality, getMonarchPietySynodMult } from '../monarchPersonality';

// ============================================================================
// FULL PROCEDURAL RELIGION ENGINE (vNext)
// Durkheim (SacredBoundary) · Ninian Smart (7 Dimensions) · Molloy (Affect)
// Zero hardcoded real-world religions, offices, sects, or taboos.
// ============================================================================

const ULTIMATE_TENSIONS: UltimateTension[] = [
  'ORDER_ENTROPY',
  'PURITY_CORRUPTION',
  'TRANSIENCE_CONTINUITY',
  'DEBT_RELEASE',
  'IGNORANCE_INSIGHT',
];

const PENALTY_MODES: PenaltyMode[] = ['RESTITUTION', 'PENANCE', 'EXCLUSION', 'ELIMINATION'];
const BURIAL_MODES: BurialMode[] = ['PYRE', 'EARTH', 'WATER', 'SKY'];
const MEMBERSHIP_RULES: MembershipRule[] = ['LINEAGE', 'INITIATION', 'TERRITORIAL'];

const AFFECTIVE_EMOTIONS: AffectiveEmotion[] = [
  'AWE_DREAD',
  'GUILT_PENANCE',
  'ECSTATIC_FERVOR',
  'SERENE_DETACHMENT',
  'COMMUNAL_GRIEF',
  'DEFIANT_MARTYRDOM',
];

const LIVE_GOODS_REGISTRY = [
  'grain',
  'salt',
  'timber',
  'iron',
  'wine',
  'spices',
  'wool',
  'silver',
  'livestock',
  'amber',
  'incense',
  'parchment',
] as const;

const LIVE_ACTION_VIRTUES = [
  'famine_relief',
  'sanctuary_protection',
  'pilgrimage_endowment',
  'oath_keeping',
  'fair_arbitration',
  'archive_preservation',
  'civic_stewardship',
] as const;

const LIVE_ACTION_TABOOS = [
  'interest_lending',
  'deep_mining',
  'forest_clearing',
  'taxing_clergy',
  'coin_debasement',
  'interfaith_marriage',
  'sanctuary_breach',
  'charter_burning',
] as const;

const SIGNATURE_RELIC_ITEMS = [
  'Iron Seal',
  'Chalice',
  'Lantern',
  'Travel Staff',
  'Codex Fragment',
  'Signet Ring',
  'Ashen Mantle',
  'Brass Astrolabe',
  'Oath-Stone',
] as const;

const FESTIVAL_NOUNS = [
  'Turning of the Lamps',
  'First Harvest Vows',
  'Procession of Measures',
  'Hearth-Flame Vigil',
  'Tide of Remembrance',
  'Ledger of Mercy',
] as const;

const FAST_NOUNS = [
  'Quiet Hearth Days',
  'Ash-Measure Fast',
  'Reckoning Abstinence',
  'Watch of Silence',
  'Plain Bread Observance',
] as const;

const TRUCE_NOUNS = [
  'Hallowed Truce Moon',
  'Closed-Blade Season',
  'Peace of the Roads',
  'Sanctuary Month',
] as const;

const SUCCESSION_POOL = [
  'Senior Conclave Election',
  'Chapter Ballot',
  'Lineage Custodianship',
  'Council of Elders',
  'Rotating Magistracy',
] as const;

const CIVIC_SCHOOL_NAMES = [
  'Charter of Civic Concord',
  'Guild-League of Balanced Scales',
  'Collegium of Natural Reason',
  'Order of the Public Compact',
  'Commonwealth Ethic of Equal Measure',
] as const;

function hashFloat(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 100000) / 100000;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function pickFrom<T>(arr: readonly T[], rng: () => number): T {
  return arr[Math.floor(rng() * arr.length) % arr.length];
}

function cleanText(s: string): string {
  return s
    .replace(/\bthe\s+the\b/gi, (m) => (m[0] === 'T' ? 'The' : 'the'))
    .replace(/\bof\s+the\s+The\s+/g, 'of the ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function extractGenomeVector(bs: BeliefSystem): BeliefGenomeVector {
  return {
    theismArity: clamp01(bs.doctrine.theismArity / 8),
    coherenceRigidity: clamp01(bs.doctrine.coherenceRigidity),
    exclusivity: clamp01(bs.doctrine.exclusivity),
    coercionAxis: clamp01(bs.ethics.coercionAxis),
    hierarchy: clamp01(bs.institutional.hierarchy),
    clericalAutonomy: clamp01(bs.institutional.clericalAutonomy),
    literacyGate: clamp01(bs.institutional.literacyGate),
    materialInvestment: clamp01(bs.material.materialInvestment),
    corruptionLevel: clamp01(bs.institutional.corruptionLevel),
  };
}

export function computeVectorStrain(a: BeliefGenomeVector, b: BeliefGenomeVector): number {
  const weights: Record<keyof BeliefGenomeVector, number> = {
    theismArity: 1.4,
    coherenceRigidity: 1.0,
    exclusivity: 1.1,
    coercionAxis: 1.15,
    hierarchy: 1.0,
    clericalAutonomy: 1.1,
    literacyGate: 1.15,
    materialInvestment: 1.25,
    corruptionLevel: 1.6,
  };
  let sum = 0;
  let totalW = 0;
  for (const key of Object.keys(weights) as Array<keyof BeliefGenomeVector>) {
    sum += Math.abs((a[key] ?? 0) - (b[key] ?? 0)) * weights[key];
    totalW += weights[key];
  }
  return clamp01(sum / totalW);
}

/**
 * Inter-System Distance Matrix: weighted vector difference across doctrine,
 * ethics, sacred boundaries, and shared central myths (0.0 = identical, 1.0 = alien).
 */
export function computeBeliefDistance(
  a: BeliefSystem | undefined,
  b: BeliefSystem | undefined
): number {
  if (!a || !b) return 0.5;
  if (a.id === b.id) return 0;

  const coreDiff = computeVectorStrain(extractGenomeVector(a), extractGenomeVector(b));
  const tensionDiff = a.doctrine.ultimateTension === b.doctrine.ultimateTension ? 0 : 0.22;
  const burialDiff = a.ethics.burialMode === b.ethics.burialMode ? 0 : 0.08;

  const aTaboos = new Set(a.ethics.tabooActions);
  const bTaboos = new Set(b.ethics.tabooActions);
  const unionTaboos = new Set([...aTaboos, ...bTaboos]);
  const interTaboos = [...aTaboos].filter((x) => bTaboos.has(x)).length;
  const tabooDiff = unionTaboos.size > 0 ? 1 - interTaboos / unionTaboos.size : 0;

  const aMyths = new Set(a.centralMyths.map((m) => m.summaryKey));
  const bMyths = new Set(b.centralMyths.map((m) => m.summaryKey));
  const sharedMythBonus = [...aMyths].some((k) => bMyths.has(k)) ? -0.18 : 0;

  const raw = coreDiff * 0.62 + tensionDiff + burialDiff + tabooDiff * 0.2 + sharedMythBonus;
  return round2(Math.max(0.04, Math.min(1.0, raw)));
}

/**
 * Bidirectional Culture × BeliefSystem friction score (0.0 = harmonious, 1.0 = severe clash).
 * Compares linguistic roots, scholar/mercantile/martial ethos, social laws, and taboo goods.
 */
export function computeCulturalBeliefFriction(
  culture: CompiledCultureProfile | undefined,
  bs: BeliefSystem | undefined
): { friction: number; reasons: string[] } {
  if (!culture || !bs) return { friction: 0.15, reasons: [] };
  let friction = 0;
  const reasons: string[] = [];

  // Linguistic kinship lowers liturgical friction
  const sameRoot =
    culture.linguisticBaseId === bs.linguisticRootId ||
    culture.secondaryLinguisticId === bs.linguisticRootId;
  if (!sameRoot && bs.institutional.literacyGate > 0.55) {
    friction += 0.18;
    reasons.push('foreign sacred script');
  } else if (sameRoot) {
    friction -= 0.08;
  }

  // Mercantile culture vs interest-lending taboo / high anti-materiality
  if (culture.tradeIncomeMult > 1.05 && bs.ethics.tabooActions.includes('interest_lending')) {
    friction += 0.16;
    reasons.push('credit taboo vs mercantile ethos');
  }

  // Scholarly culture vs high literacy gate
  if (culture.scholarXpMult > 1.08 && bs.institutional.literacyGate > 0.55) {
    friction += 0.15;
    reasons.push('restricted sacred literacy');
  }

  // Martial culture vs pacifist coercion axis
  if (culture.preferredLifestyleDomain === 'Martial' && bs.ethics.coercionAxis < 0.25) {
    friction += 0.12;
    reasons.push('pacifist canon vs martial ethos');
  }

  // Taboo-good vs specialty-good clash
  const specialtyLower = new Set((culture.specialtyGoods || []).map((g) => String(g).toLowerCase()));
  const forbiddenOverlap = bs.material.forbiddenGoods.filter((g) => specialtyLower.has(g.toLowerCase()));
  if (forbiddenOverlap.length > 0) {
    friction += 0.14 * forbiddenOverlap.length;
    reasons.push(`forbidden local specialty (${forbiddenOverlap.join(', ')})`);
  }

  // Shared taboo good lowers friction (mutual reverence)
  const cultTabooLower = new Set((culture.tabooGoods || []).map((g) => String(g).toLowerCase()));
  if (bs.material.forbiddenGoods.some((g) => cultTabooLower.has(g.toLowerCase()))) {
    friction -= 0.1;
  }

  // Social law tension (culture preferred labor/household vs rigid exclusivity)
  if (culture.allowsFreeCityAsylum && bs.doctrine.exclusivity > 0.72) {
    friction += 0.1;
    reasons.push('free-city asylum vs doctrinal exclusivity');
  }

  return { friction: round2(clamp01(0.18 + friction)), reasons };
}

/**
 * Helper to look up a BeliefSystem by Religion ID, Name, or BeliefSystem ID.
 */
export function getBeliefSystem(
  world: WorldState,
  idOrName?: string | null
): BeliefSystem | undefined {
  if (!idOrName) return undefined;
  const key = idOrName.trim().toLowerCase();
  const rel = (world.religions || []).find(
    (r) =>
      r.id === idOrName ||
      r.beliefSystem?.id === idOrName ||
      r.name.trim().toLowerCase() === key
  );
  return rel?.beliefSystem;
}

/**
 * Compact 1-line Ninian Smart 7-Dimension fingerprint for Folio XIX.
 */
export function formatSmartFingerprint(bs: BeliefSystem): string {
  const arityLabel =
    bs.doctrine.theismArity === 0
      ? 'Non-Theistic Civic'
      : bs.doctrine.theismArity === 1
      ? 'Monist'
      : bs.doctrine.theismArity === 2
      ? 'Dualist'
      : `Pantheon(${bs.doctrine.theismArity})`;
  const tensionShort = bs.doctrine.ultimateTension.replace('_', '/').toLowerCase();
  const topEmotion = Object.entries(bs.experiential.affectivePalette)
    .sort((a, b) => (b[1] || 0) - (a[1] || 0))[0]?.[0]
    ?.replace('_', ' ')
    .toLowerCase();
  const modeTag = bs.ethics.burialMode.toLowerCase();
  return `${arityLabel} · ${tensionShort} · H:${Math.round(bs.institutional.hierarchy * 100)} A:${Math.round(
    bs.institutional.clericalAutonomy * 100
  )} C:${Math.round(bs.ethics.coercionAxis * 100)} · ${modeTag}${topEmotion ? ` · ${topEmotion}` : ''}`;
}

/**
 * Builds a complete BeliefSystem genome for an existing Religion (or civic school).
 */
export function synthesizeBeliefSystemFromReligion(
  world: WorldState,
  rel: Religion,
  forceNonTheistic: boolean = false
): BeliefSystem {
  const seed = `${world.settings?.seed || 'w'}_bs_${rel.id}_${rel.name}`;
  const rng = createDiceRng(seed);
  const spec = rel.proceduralSpec || buildFallbackSpecFromLegacyReligion(rel);
  const curYear = world.currentYear || world.settings?.year || 1042;
  const compiled = ReligionEngine.compileReligion(spec);

  const foundingCulture = (world.cultures || []).find(
    (c) => c.id === spec.foundingCultureId || c.id === (rel as any).cultureId
  );
  const compiledFoundingCulture = foundingCulture
    ? CultureEngine.getCompiledCulture(world, foundingCulture.id)
    : undefined;
  const linguisticRootId =
    compiledFoundingCulture?.linguisticBaseId ||
    foundingCulture?.proceduralSpec?.linguisticBaseId ||
    foundingCulture?.languageGroup ||
    'vernacular';

  // Smart 1: Doctrine & theism_arity (0..8)
  const docText = `${rel.doctrine || ''} ${rel.theologyFamily || ''}`.toLowerCase();
  let theismArity = forceNonTheistic
    ? 0
    : /non-theist|civic|philosoph|animis|impersonal/.test(docText)
    ? 0
    : /monist|monotheis|unitary|one/.test(docText)
    ? 1
    : /dualist|twin|oppos/.test(docText)
    ? 2
    : Math.max(3, Math.min(8, 3 + Math.floor(rng() * 6)));

  const ultimateTension = pickFrom(ULTIMATE_TENSIONS, rng);
  const exclusivity = clamp01(
    round2(0.55 - compiled.syncretismLevel * 0.2 + (compiled.warDesireMult - 1) * 0.35 + (rng() - 0.5) * 0.2)
  );
  const coherenceRigidity = clamp01(
    round2(0.42 + (1 - compiled.heresyRateMult) * 0.25 + (rng() - 0.5) * 0.3)
  );

  const domainEntities: DomainEntityDef[] =
    theismArity === 0
      ? []
      : [
          {
            name: cleanText(rel.deity || 'First Principle'),
            domain: spec.domainId || 'cosmology',
          },
        ];

  // Smart 2: Primordial Central Myth
  const holyBurg = (world.burgs || []).find((b) => b.id === (rel.holySiteBurgId || rel.centerBurgId));
  const cell = holyBurg?.cellIndex !== undefined ? world.cells?.[holyBurg.cellIndex] : undefined;
  const biomeLabel = cell?.biome || 'highland marches';
  const originMyth: CentralMyth = {
    id: `myth_origin_${rel.id}`,
    sourceEventId: null,
    motif: theismArity === 0 ? 'FOUNDATION' : 'ORIGIN',
    yearRecorded: Math.max(100, curYear - 180 - Math.floor(rng() * 240)),
    actors: theismArity === 0 ? ['Founding Syndics'] : [cleanText(rel.deity || 'The First Witness')],
    places: holyBurg ? [holyBurg.name] : ['the First Hall'],
    summaryKey: `primordial_${rel.id}_${ultimateTension.toLowerCase()}`,
    summaryText:
      theismArity === 0
        ? cleanText(
            `Sworn across the ${biomeLabel} at ${holyBurg?.name || 'the Guild Hall'}, the founding charter framed ${ultimateTension.replace('_', ' versus ').toLowerCase()} as a civic duty binding magistrates and citizens alike.`
          )
        : cleanText(rel.sacredMyth || `${rel.deity} sealed the primordial covenant in ${holyBurg?.name || 'the sanctuary'}.`),
  };

  // Smart 3: Ethics bound to live action registry
  const coercionAxis = clamp01(
    round2(
      /militant|crusad|holy war|righteous/.test(docText)
        ? 0.72 + rng() * 0.22
        : /pacifist|sanctuary|mercy|refuge/.test(docText)
        ? 0.08 + rng() * 0.2
        : 0.35 + (compiled.warDesireMult - 1) * 0.4 + (rng() - 0.5) * 0.2
    )
  );
  const virtueActions = [
    pickFrom(LIVE_ACTION_VIRTUES, rng),
    pickFrom(LIVE_ACTION_VIRTUES, rng),
  ].filter((v, i, arr) => arr.indexOf(v) === i);
  const tabooActions = [
    theismArity === 0 ? 'charter_burning' : 'sanctuary_breach',
    pickFrom(LIVE_ACTION_TABOOS, rng),
  ].filter((v, i, arr) => arr.indexOf(v) === i);

  // Smart 4: Calendar Rites
  const m1 = 1 + Math.floor(rng() * 12);
  let m2 = 1 + Math.floor(rng() * 12);
  if (m2 === m1) m2 = (m2 % 12) + 1;
  let m3 = 1 + Math.floor(rng() * 12);
  if (m3 === m1 || m3 === m2) m3 = (m3 % 12) + 1;
  const sanctifiedGoods = [
    ...(compiled.liturgicalGoods || []).slice(0, 2).map((g) => String(g).toLowerCase()),
  ];
  if (sanctifiedGoods.length === 0) sanctifiedGoods.push(pickFrom(LIVE_GOODS_REGISTRY, rng));
  const forbiddenGoods = [
    ...(compiled.tabooGoods || []).slice(0, 2).map((g) => String(g).toLowerCase()),
  ];
  if (forbiddenGoods.length === 0) {
    const fg = pickFrom(LIVE_GOODS_REGISTRY, rng);
    if (!sanctifiedGoods.includes(fg)) forbiddenGoods.push(fg);
  }
  const calendarRites: CalendarRite[] = [
    {
      month: m1,
      kind: 'FESTIVAL',
      name: pickFrom(FESTIVAL_NOUNS, rng),
      targetGoodId: sanctifiedGoods[0],
      cohesionDelta: round2(1.4 + rng() * 1.4),
    },
    {
      month: m2,
      kind: 'FAST',
      name: pickFrom(FAST_NOUNS, rng),
      targetGoodId: forbiddenGoods[0] || sanctifiedGoods[0],
      cohesionDelta: round2(0.8 + rng() * 0.8),
    },
    {
      month: m3,
      kind: 'SUSPENDED_CONFLICT',
      name: pickFrom(TRUCE_NOUNS, rng),
      cohesionDelta: round2(1.0 + rng() * 0.9),
    },
  ];

  // Smart 5: Molloy Affective Palette (top 2–3 emotions)
  const palette: Partial<Record<AffectiveEmotion, number>> = {};
  const shuffledEmotions = [...AFFECTIVE_EMOTIONS].sort(() => rng() - 0.5);
  const emCount = rng() > 0.45 ? 3 : 2;
  for (let i = 0; i < emCount; i++) {
    palette[shuffledEmotions[i]] = round2(0.45 + rng() * 0.5);
  }

  // Smart 6: Institutional Structure
  const hierarchy = clamp01(
    round2(
      forceNonTheistic
        ? 0.35 + rng() * 0.25
        : /central|hierarch|primacy|apex|cathedral/.test(compiled.name.toLowerCase() + ' ' + docText)
        ? 0.68 + rng() * 0.25
        : 0.3 + rng() * 0.55
    )
  );
  const clericalAutonomy = clamp01(
    round2(0.28 + compiled.clericalShareBonus * 3.0 + (rng() - 0.35) * 0.45)
  );
  const literacyGate = clamp01(
    round2(
      /vernacular|scriptura|reform|scholar|print/.test(docText)
        ? 0.15 + rng() * 0.25
        : 0.35 + rng() * 0.5
    )
  );
  const materialInvestment = clamp01(
    round2(
      /ascetic|poverty|mendicant|aniconic/.test(docText)
        ? 0.12 + rng() * 0.22
        : 0.35 + rng() * 0.5
    )
  );

  // Sacred Boundaries bound to live registries
  const sacredBoundaries: SacredBoundary[] = [];
  if (holyBurg) {
    sacredBoundaries.push({
      id: `sb_place_${rel.id}_${holyBurg.id}`,
      targetType: 'PLACE',
      targetId: holyBurg.id,
      label: holyBurg.name,
      status: 'REVERED',
      origin: 'PRIMORDIAL',
      intensity: round2(0.75 + rng() * 0.2),
    });
  }
  const truceRite = calendarRites.find((c) => c.kind === 'SUSPENDED_CONFLICT');
  if (truceRite) {
    sacredBoundaries.push({
      id: `sb_time_${rel.id}_m${truceRite.month}`,
      targetType: 'TIME',
      targetId: `month_${truceRite.month}`,
      label: `${truceRite.name} (Month ${truceRite.month})`,
      status: 'FORBIDDEN',
      origin: 'PRIMORDIAL',
      intensity: round2(0.55 + rng() * 0.25),
    });
  }
  if (forbiddenGoods[0]) {
    sacredBoundaries.push({
      id: `sb_good_${rel.id}_${forbiddenGoods[0]}`,
      targetType: 'GOOD',
      targetId: forbiddenGoods[0],
      label: forbiddenGoods[0],
      status: 'FORBIDDEN',
      origin: 'PRIMORDIAL',
      intensity: round2(0.45 + rng() * 0.35),
    });
  }
  if (tabooActions[0]) {
    sacredBoundaries.push({
      id: `sb_act_${rel.id}_${tabooActions[0]}`,
      targetType: 'ACTION',
      targetId: tabooActions[0],
      label: tabooActions[0].replace(/_/g, ' '),
      status: 'FORBIDDEN',
      origin: 'PRIMORDIAL',
      intensity: round2(0.65 + rng() * 0.25),
    });
  }
  sacredBoundaries.push({
    id: `sb_text_${rel.id}`,
    targetType: 'TEXT',
    targetId: spec.sacredTextChosen || rel.sacredText || `${rel.name} Codex`,
    label: spec.sacredTextChosen || rel.sacredText || `${rel.name} Codex`,
    status: 'REVERED',
    origin: 'PRIMORDIAL',
    intensity: round2(0.6 + rng() * 0.25),
  });

  const baseTreasury = forceNonTheistic ? 80 + Math.round(rng() * 140) : 140 + Math.round(rng() * 320);

  const bs: BeliefSystem = {
    id: `bs_${rel.id}`,
    name: cleanText(rel.name),
    parentSystemId: spec.parentReligionId ? `bs_${spec.parentReligionId}` : null,
    linguisticRootId,
    isNonTheisticCivic: theismArity === 0,
    doctrine: {
      theismArity,
      domainEntities,
      ultimateTension,
      coherenceRigidity,
      exclusivity,
    },
    centralMyths: [originMyth],
    ethics: {
      virtueActions,
      tabooActions,
      penaltyMode: pickFrom(PENALTY_MODES, rng),
      coercionAxis,
      burialMode: pickFrom(BURIAL_MODES, rng),
      clericalMarriage: !compiled.clericalCelibacy,
    },
    ritual: {
      calendarRites,
      initiationAge: 7 + Math.floor(rng() * 10),
      participationWeight: round2(0.45 + rng() * 0.45),
    },
    experiential: {
      affectivePalette: palette,
    },
    institutional: {
      hierarchy,
      clericalAutonomy,
      literacyGate,
      membershipRule: forceNonTheistic ? 'INITIATION' : pickFrom(MEMBERSHIP_RULES, rng),
      successionLaw: pickFrom(SUCCESSION_POOL, rng),
      apexActorId: null,
      rivalApexActorId: null,
      treasuryGold: baseTreasury,
      corruptionLevel: round2(0.12 + rng() * 0.22),
      sacredOrderId: null,
    },
    material: {
      sacredLanguageId: linguisticRootId,
      materialInvestment,
      sanctifiedGoods,
      forbiddenGoods,
      emblemToken: rel.symbol || '✦',
      colorPalette: rel.color || '#ca8a04',
    },
    sacredBoundaries,
    holySiteIds: holyBurg ? [holyBurg.id] : [],
    patronRealmIds: [],
    followerBurgsCount: 0,
    zealTension: rel.zealTension ?? 0,
    cohesion: Math.round(52 + rng() * 28),
    internalStrain: 0,
    baselineCoreSnapshot: {
      theismArity: 0,
      coherenceRigidity: 0,
      exclusivity: 0,
      coercionAxis: 0,
      hierarchy: 0,
      clericalAutonomy: 0,
      literacyGate: 0,
      materialInvestment: 0,
      corruptionLevel: 0,
    },
  };

  bs.baselineCoreSnapshot = extractGenomeVector(bs);
  return bs;
}

/**
 * Ensures every Religion in the world carries a full vNext BeliefSystem genome,
 * syncs polity/burg/actor hooks, and guarantees at least 1 non-theistic civic/guild
 * system (theism_arity == 0) operates natively alongside theistic faiths.
 */
export function ensureBeliefSystemsInitialized(world: WorldState): void {
  if (!world.religions || world.religions.length === 0) return;
  if (!world.veneratedFigures) world.veneratedFigures = [];
  if (!world.ecumenicalSynods) world.ecumenicalSynods = [];
  if (!world.numinousEvents) world.numinousEvents = [];

  for (const rel of world.religions) {
    if (!rel.beliefSystem) {
      rel.beliefSystem = synthesizeBeliefSystemFromReligion(world, rel, false);
    }
    // Backfill missing baseline snapshot defensively
    if (!rel.beliefSystem.baselineCoreSnapshot) {
      rel.beliefSystem.baselineCoreSnapshot = extractGenomeVector(rel.beliefSystem);
    }
    // Bind linked Sacred Order ID if present
    const linkedOrder = (world.sacredOrders || []).find((o) => o.religionId === rel.id);
    if (linkedOrder) {
      rel.beliefSystem.institutional.sacredOrderId = linkedOrder.id;
    }
  }

  // Ensure at least 1 non-theistic civic/guild BeliefSystem (theism_arity === 0) exists naturally
  const hasCivicSystem = world.religions.some((r) => r.beliefSystem?.doctrine.theismArity === 0);
  if (!hasCivicSystem && (world.burgs || []).length > 0) {
    const rng = createDiceRng(`civic_sys_${world.settings?.seed || 'w'}`);
    const republic = (world.realms || []).find((r) => r.governmentType === 'Merchant Republic');
    const hostBurg =
      (republic && (world.burgs || []).find((b) => b.id === republic.capitalBurgId)) ||
      (world.burgs || []).find((b) => !b.isHolySite && (b.population || 0) >= 1500) ||
      world.burgs[0];

    const civicId = `religion_civic_${world.religions.length + 1}`;
    const civicName = pickFrom(CIVIC_SCHOOL_NAMES, rng);
    const curYear = world.currentYear || world.settings?.year || 1042;
    const civicRel: Religion = {
      id: civicId,
      name: civicName,
      deity: 'Civic Compact & Shared Measure',
      doctrine: 'Non-Theistic Civic Ethic — Binds magistrates, guilds, and free burghers by sworn charter rather than deity.',
      sacredMyth: `In ${hostBurg?.name || 'the guild hall'}, merchants and jurists swore the ${civicName} to keep honest weights, open ledgers, and refuge for free citizens.`,
      holySiteBurgId: hostBurg?.id || '',
      centerBurgId: hostBurg?.id,
      symbol: '⚖️',
      color: '#475569',
      theologyFamily: 'Non-Theistic Civic Charter',
      clergyTitle: 'Charter-Syndic',
      sanctuaryNoun: 'assembly hall',
      sacredText: `Ledger of ${hostBurg?.name || 'the Commons'}`,
      pilgrimageRite: 'Annual Reading of the Charter',
      tenets: ['Equal Civic Measure', 'Open Archive', 'Arbitrated Restitution'],
      zealousness: 32,
      zealTension: 0,
      followerBurgsCount: hostBurg ? 1 : 0,
    };
    civicRel.proceduralSpec = buildFallbackSpecFromLegacyReligion(civicRel);
    civicRel.beliefSystem = synthesizeBeliefSystemFromReligion(world, civicRel, true);
    civicRel.beliefSystem.doctrine.theismArity = 0;
    civicRel.beliefSystem.isNonTheisticCivic = true;
    civicRel.beliefSystem.doctrine.domainEntities = [];
    world.religions.push(civicRel);

    if (hostBurg) {
      if (!hostBurg.minorityReligionId && hostBurg.religionId !== civicId) {
        hostBurg.minorityReligionId = civicId;
      }
      if (!hostBurg.minoritySystemCounts) hostBurg.minoritySystemCounts = {};
      hostBurg.minoritySystemCounts[civicRel.beliefSystem.id] = 0.28;
    }
    if (!world.history) world.history = [];
    pushHistoricalEvent(world, {
      id: `hist_civic_bs_${curYear}_${civicId}`,
      year: curYear,
      title: `Civic Ethic Codified: ${civicName}`,
      category: 'Diplomacy',
      description: `Jurists and guild-masters at ${hostBurg?.name || 'the town hall'} formalized the non-theistic ${civicName}, anchoring civic oaths in charter law and shared weights.`,
      realmId: republic?.id || hostBurg?.stateId,
      rootCauseTag: 'civic_belief_system',
    });
  }

  // Sync patronRealmIds, followerBurgsCount, Polity hooks, Burg hooks, Character devotion
  const realmIdsByRel = new Map<string, string[]>();
  for (const r of world.realms || []) {
    const relObj = world.religions.find((x) => x.id === r.religionId || x.name === r.religion);
    if (relObj?.beliefSystem) {
      r.beliefSystemId = relObj.beliefSystem.id;
      const arr = realmIdsByRel.get(relObj.id) || [];
      arr.push(r.id);
      realmIdsByRel.set(relObj.id, arr);
    }
    if (!r.minorityPolicy) {
      const bs = relObj?.beliefSystem;
      r.minorityPolicy =
        bs && bs.doctrine.exclusivity > 0.7
          ? 'FORCED_CONVERSION'
          : bs && bs.doctrine.exclusivity < 0.35
          ? 'EQUAL'
          : 'TAXED_PROTECTED';
    }
    r.isExcluded = Boolean(r.isExcluded || r.clericalDossier?.isExcommunicated);
  }

  const burgCounts = new Map<string, number>();
  for (const b of world.burgs || []) {
    const domRel = world.religions.find((x) => x.id === b.religionId);
    if (domRel?.beliefSystem) {
      b.dominantSystemId = domRel.beliefSystem.id;
      burgCounts.set(domRel.id, (burgCounts.get(domRel.id) || 0) + 1);
    }
    if (b.minorityReligionId && b.minorityReligionId !== b.religionId) {
      const minRel = world.religions.find((x) => x.id === b.minorityReligionId);
      if (minRel?.beliefSystem) {
        burgCounts.set(minRel.id, (burgCounts.get(minRel.id) || 0) + 1);
        if (!b.minoritySystemCounts) b.minoritySystemCounts = {};
        if (!b.minoritySystemCounts[minRel.beliefSystem.id]) {
          b.minoritySystemCounts[minRel.beliefSystem.id] = 0.22;
        }
      }
    }
  }

  for (const rel of world.religions) {
    if (!rel.beliefSystem) continue;
    rel.beliefSystem.patronRealmIds = realmIdsByRel.get(rel.id) || [];
    rel.beliefSystem.followerBurgsCount = burgCounts.get(rel.id) || 0;
    rel.followerBurgsCount = rel.beliefSystem.followerBurgsCount;
    rel.beliefSystem.zealTension = rel.zealTension ?? rel.beliefSystem.zealTension;
    if (rel.holySiteBurgId && !rel.beliefSystem.holySiteIds.includes(rel.holySiteBurgId)) {
      rel.beliefSystem.holySiteIds.push(rel.holySiteBurgId);
    }
  }

  for (const ch of world.characters || []) {
    if (ch.devotion === undefined) {
      const traits = [...(ch.personalityTraits || []), ...(ch.v17Traits || [])];
      const base = traits.includes('Zealous')
        ? 0.82
        : traits.includes('Cynical')
        ? 0.18
        : traits.includes('Humble')
        ? 0.65
        : 0.45 + (hashFloat(`dev_${ch.id}`) - 0.5) * 0.35;
      ch.devotion = round2(clamp01(base));
    }
  }
}

// ============================================================================
// 4.1 UNIFIED DESECRATION ENGINE (One Root Primitive)
// ============================================================================

export function checkDesecration(
  world: WorldState,
  actor: Character | undefined,
  action: string,
  targetType: SacredBoundaryTargetType,
  targetId: string,
  settlement?: Burg,
  reasonLabel?: string
): { triggered: boolean; outrage: number; boundary?: SacredBoundary; system?: BeliefSystem } {
  ensureBeliefSystemsInitialized(world);
  const realmId = actor?.realmId || settlement?.stateId;
  const realm = realmId ? (world.realms || []).find((r) => r.id === realmId) : undefined;
  const rel =
    (realm?.religionId ? world.religions.find((r) => r.id === realm.religionId) : undefined) ||
    (settlement?.religionId ? world.religions.find((r) => r.id === settlement.religionId) : undefined);
  const bs = rel?.beliefSystem;
  if (!bs || !rel) return { triggered: false, outrage: 0 };

  const matched = bs.sacredBoundaries.find(
    (b) =>
      b.targetType === targetType &&
      (b.targetId === targetId ||
        b.targetId.toLowerCase() === targetId.toLowerCase() ||
        (targetType === 'ACTION' && b.targetId.toLowerCase() === action.toLowerCase()))
  );
  if (!matched) return { triggered: false, outrage: 0 };

  const outrage = round2(
    matched.intensity * (bs.cohesion / 100) * (0.5 + bs.doctrine.exclusivity) * 24
  );
  if (outrage <= 0) return { triggered: false, outrage: 0 };

  // Strengthen boundary intensity slightly when challenged
  matched.intensity = round2(clamp01(matched.intensity + 0.03));
  bs.zealTension = Math.min(100, Math.round(bs.zealTension + outrage * 0.25));
  rel.zealTension = bs.zealTension;

  const reason = reasonLabel || `${action.replace(/_/g, ' ')} touching sacred ${targetType.toLowerCase()} (${matched.label || targetId})`;
  if (realm) {
    ReligionEngine.recordClericalSacrilege(realm.id, Math.max(4, Math.round(outrage)), reason, world);
    if (realm.clericalDossier?.warningIssuedYear && !realm.sanctionDeadlineYear) {
      realm.sanctionDeadlineYear = (world.currentYear || 1042) + 1;
    }
    realm.isExcluded = Boolean(realm.isExcluded || realm.clericalDossier?.isExcommunicated);
  }

  return { triggered: true, outrage, boundary: matched, system: bs };
}

// ============================================================================
// 4.2 PARA-HISTORICAL vs HISTORICAL DRIFT & GENE-DIFF SCHISMS
// ============================================================================

export function stepBeliefSystemDriftAndSchisms(world: WorldState): void {
  ensureBeliefSystemsInitialized(world);
  const curYear = world.currentYear || 1042;
  const realms = world.realms || [];
  const burgs = world.burgs || [];
  const techFirstMovers = world.techState?.firstMoverByTech || {};
  const printingActive = Object.keys(techFirstMovers).some((k) => /print|press|movable/i.test(k));

  for (const rel of world.religions || []) {
    const bs = rel.beliefSystem;
    if (!bs) continue;

    const patronRealms = realms.filter((r) => bs.patronRealmIds.includes(r.id));
    const avgTreasury =
      patronRealms.length > 0
        ? patronRealms.reduce((s, r) => s + (r.treasury || 0), 0) / patronRealms.length
        : 150;
    const anyCensorship = patronRealms.some((r) => Boolean(r.realmLaws?.censorship));
    const avgSoLLow = patronRealms.some(
      (r) => (r.budget?.lastReport?.netBalance ?? 0) < -10
    );

    const driftNotes: string[] = [];

    // Fast-drifting Smart #4–7 axes only (generational pacing over decades):
    // A) High institutional treasury while populace struggles -> material_investment & corruption rise
    if (bs.institutional.treasuryGold > 260 && (avgSoLLow || avgTreasury < 120)) {
      const inReformCooldown =
        ((bs.institutional as typeof bs.institutional & { reformCooldownUntilYear?: number }).reformCooldownUntilYear || 0) >= curYear;
      const mult = inReformCooldown ? 0.35 : 1.0;
      bs.material.materialInvestment = round2(clamp01(bs.material.materialInvestment + 0.012 * mult));
      bs.institutional.corruptionLevel = round2(clamp01(bs.institutional.corruptionLevel + 0.014 * mult));
      driftNotes.push(
        inReformCooldown
          ? 'reform discipline damped institutional corruption drift'
          : 'institutional wealth gradually inflated materiality & corruption'
      );
    } else if (bs.institutional.corruptionLevel > 0.25 && bs.ethics.coercionAxis < 0.4) {
      bs.institutional.corruptionLevel = round2(clamp01(bs.institutional.corruptionLevel - 0.005));
    }

    // B) Printing press drives literacy_gate downward over decades (faster without censorship)
    if (printingActive) {
      const drop = anyCensorship ? 0.008 : 0.018;
      bs.institutional.literacyGate = round2(clamp01(bs.institutional.literacyGate - drop));
      driftNotes.push('printing gradually loosened script access');
    }

    // C) Ongoing multi-faith trade exposure eases exclusivity slightly across decades
    const mixedHubCount = burgs.filter(
      (b) => b.religionId === rel.id && b.minorityReligionId && b.minorityReligionId !== rel.id
    ).length;
    if (mixedHubCount >= 2) {
      bs.doctrine.exclusivity = round2(clamp01(bs.doctrine.exclusivity - 0.004));
    }

    // D) Prolonged wars nudge coercion upward gradually
    const activePatronWars = (world.activeWars || []).filter((w) =>
      bs.patronRealmIds.includes(w.attackerRealmId) || bs.patronRealmIds.includes(w.defenderRealmId)
    ).length;
    if (activePatronWars >= 1) {
      bs.ethics.coercionAxis = round2(clamp01(bs.ethics.coercionAxis + 0.006));
      driftNotes.push('wartime zeal slowly raised coercion');
    }

    // E) Cultural Ethos Feedback (CultureEngine -> BeliefSystem)
    const patronCultures = patronRealms
      .map((r) => CultureEngine.getCompiledCulture(world, r.cultureId || r.culture))
      .filter((c): c is CompiledCultureProfile => Boolean(c));
    if (patronCultures.length > 0) {
      const avgScholar = patronCultures.reduce((s, c) => s + (c.scholarXpMult || 1), 0) / patronCultures.length;
      const avgTrade = patronCultures.reduce((s, c) => s + (c.tradeIncomeMult || 1), 0) / patronCultures.length;
      const mostlyMartial =
        patronCultures.filter((c) => c.preferredLifestyleDomain === 'Martial').length >=
        Math.ceil(patronCultures.length / 2);

      if (avgScholar > 1.08 && bs.institutional.literacyGate > 0.12) {
        bs.institutional.literacyGate = round2(clamp01(bs.institutional.literacyGate - 0.005));
        driftNotes.push('scholarly culture slowly opened sacred texts');
      }
      if (avgTrade > 1.06 && bs.ethics.tabooActions.includes('interest_lending') && hashFloat(`lending_${curYear}_${rel.id}`) < 0.02) {
        bs.ethics.tabooActions = bs.ethics.tabooActions.filter((a) => a !== 'interest_lending');
        bs.sacredBoundaries = bs.sacredBoundaries.filter((b) => !(b.targetType === 'ACTION' && b.targetId === 'interest_lending'));
        driftNotes.push('mercantile pressure lifted interest taboo');
      }
      if (mostlyMartial && bs.ethics.coercionAxis < 0.85) {
        bs.ethics.coercionAxis = round2(clamp01(bs.ethics.coercionAxis + 0.003));
      }
      // Shared taboo goods reinforce SacredBoundary intensity
      const cultTaboos = new Set(patronCultures.flatMap((c) => (c.tabooGoods || []).map((g) => String(g).toLowerCase())));
      for (const sb of bs.sacredBoundaries) {
        if (sb.targetType === 'GOOD' && cultTaboos.has(sb.targetId.toLowerCase())) {
          sb.intensity = round2(clamp01(sb.intensity + 0.004));
        }
      }
    }

    // Natural gentle growth of institutional treasury from patron tithes
    if (patronRealms.length > 0 && bs.institutional.clericalAutonomy > 0.2) {
      bs.institutional.treasuryGold = Math.min(
        2500,
        Math.round(bs.institutional.treasuryGold + patronRealms.length * (6 + bs.institutional.clericalAutonomy * 10))
      );
    }

    // Compute internal strain relative to baseline snapshot
    const curVec = extractGenomeVector(bs);
    bs.internalStrain = round2(computeVectorStrain(curVec, bs.baselineCoreSnapshot));
    if (driftNotes.length > 0) bs.lastDriftSummary = driftNotes.join('; ');

    // Automatic Gene-Diff Schism Check (generational rupture requiring decades of strain)
    const cooldownOk = (world.lastReformationSchismYear ?? -999) + 25 <= curYear;
    const targetBurg = burgs
      .filter((b) => b.religionId === rel.id && !b.hasHeresy)
      .sort((a, b) => (b.unrest || 0) - (a.unrest || 0))[0];

    const strainReady =
      bs.internalStrain >= 0.34 ||
      bs.institutional.corruptionLevel >= 0.8 ||
      (targetBurg && (targetBurg.unrest || 0) >= 68 && bs.internalStrain >= 0.28);

    if (
      cooldownOk &&
      strainReady &&
      targetBurg &&
      (world.religions || []).length < 12 &&
      hashFloat(`gdiff_sch_${curYear}_${rel.id}_${targetBurg.id}`) < 0.04
    ) {
      spawnGeneDiffSchism(world, rel, targetBurg, curYear);
    }
  }
}

export function spawnGeneDiffSchism(
  world: WorldState,
  parentRel: Religion,
  burg: Burg,
  curYear: number
): Religion | undefined {
  const parentBs = parentRel.beliefSystem;
  if (!parentBs) return undefined;

  const curVec = extractGenomeVector(parentBs);
  const baseVec = parentBs.baselineCoreSnapshot;
  const diffs = (Object.keys(curVec) as Array<keyof BeliefGenomeVector>)
    .map((k) => ({ key: k, delta: curVec[k] - baseVec[k], abs: Math.abs(curVec[k] - baseVec[k]) }))
    .sort((a, b) => b.abs - a.abs);

  const topMut1 = diffs[0]?.key || 'corruptionLevel';
  const topMut2 = diffs[1]?.key || 'materialInvestment';
  const newId = `religion_sch_${curYear}_${(world.religions || []).length + 1}`;
  const rng = createDiceRng(`sch_${curYear}_${parentRel.id}_${burg.id}`);

  const reformAdjectives = ['Purified', 'Renewed', 'Free', 'Humble', 'Plain', 'Reformed', 'Observant'];
  const reformNouns = ['Assembly', 'Fellowship', 'Confession', 'Brotherhood', 'Compact', 'Observance'];
  const mutantName = `${pickFrom(reformAdjectives, rng)} ${pickFrom(reformNouns, rng)} of ${burg.name}`;

  // Deep-clone belief system and flip exact highest-strain axes
  const mutantBs: BeliefSystem = JSON.parse(JSON.stringify(parentBs));
  mutantBs.id = `bs_${newId}`;
  mutantBs.name = mutantName;
  mutantBs.parentSystemId = parentBs.id;

  const axisDescriptions: string[] = [];
  const flipAxis = (axis: keyof BeliefGenomeVector) => {
    if (axis === 'corruptionLevel') {
      mutantBs.institutional.corruptionLevel = 0.08;
      axisDescriptions.push('rejected institutional corruption');
    } else if (axis === 'materialInvestment') {
      mutantBs.material.materialInvestment = round2(Math.max(0.08, parentBs.material.materialInvestment - 0.45));
      axisDescriptions.push('stripped monumental luxury');
    } else if (axis === 'literacyGate') {
      mutantBs.institutional.literacyGate = round2(Math.max(0.05, parentBs.institutional.literacyGate - 0.4));
      axisDescriptions.push('opened sacred texts to vernacular speech');
    } else if (axis === 'hierarchy') {
      mutantBs.institutional.hierarchy = round2(Math.max(0.1, parentBs.institutional.hierarchy - 0.4));
      axisDescriptions.push('replaced central apex rule with local elders');
    } else if (axis === 'coercionAxis') {
      mutantBs.ethics.coercionAxis = round2(parentBs.ethics.coercionAxis > 0.5 ? 0.2 : 0.72);
      axisDescriptions.push(mutantBs.ethics.coercionAxis < 0.4 ? 'embraced pacifist refuge' : 'adopted militant discipline');
    } else if (axis === 'exclusivity') {
      mutantBs.doctrine.exclusivity = round2(parentBs.doctrine.exclusivity > 0.5 ? 0.25 : 0.78);
      axisDescriptions.push(mutantBs.doctrine.exclusivity < 0.4 ? 'welcomed plural coexistence' : 'hardened doctrinal boundaries');
    } else {
      mutantBs.institutional.clericalAutonomy = round2(Math.max(0.15, 1 - parentBs.institutional.clericalAutonomy));
      axisDescriptions.push('reordered clerical autonomy');
    }
  };
  flipAxis(topMut1);
  if (topMut2 !== topMut1 && axisDescriptions.length < 2) flipAxis(topMut2);

  mutantBs.cohesion = 72;
  mutantBs.internalStrain = 0;
  mutantBs.patronRealmIds = [];
  mutantBs.followerBurgsCount = 1;
  mutantBs.holySiteIds = [burg.id];
  mutantBs.baselineCoreSnapshot = extractGenomeVector(mutantBs);
  mutantBs.centralMyths.push({
    id: `myth_schism_${newId}`,
    sourceEventId: `hist_gdiff_${curYear}_${newId}`,
    motif: 'BETRAYAL',
    yearRecorded: curYear,
    actors: [mutantName],
    places: [burg.name],
    summaryKey: `schism_${parentRel.id}_${burg.id}`,
    summaryText: `Disillusioned dissenters in ${burg.name} broke from ${parentRel.name} after internal strain reached ${Math.round(parentBs.internalStrain * 100)}%, having ${axisDescriptions.join(' and ')}.`,
  });

  const mutantRel: Religion = {
    ...parentRel,
    id: newId,
    name: mutantName,
    doctrine: `Gene-Diff Schism (${axisDescriptions.join('; ')})`,
    holySiteBurgId: burg.id,
    centerBurgId: burg.id,
    followerBurgsCount: 1,
    zealTension: 18,
    proceduralSpec: {
      ...(parentRel.proceduralSpec || buildFallbackSpecFromLegacyReligion(parentRel)),
      id: newId,
      customName: mutantName,
      originType: 'schismatic',
      parentReligionId: parentRel.id,
      reformationYear: curYear,
      centerBurgId: burg.id,
    },
    beliefSystem: mutantBs,
  };

  world.religions.push(mutantRel);
  world.lastReformationSchismYear = curYear;

  // Reset parent's snapshot slightly to avoid back-to-back spam
  parentBs.baselineCoreSnapshot = extractGenomeVector(parentBs);
  parentBs.internalStrain = 0;

  burg.hasHeresy = true;
  burg.heresySectName = mutantName;
  burg.heresyOriginYear = curYear;
  burg.dissidentConventicleId = mutantBs.id;
  if (!burg.minoritySystemCounts) burg.minoritySystemCounts = {};
  burg.minoritySystemCounts[mutantBs.id] = 0.35;
  burg.minorityReligionId = newId;
  burg.religiousUnrest = Math.min(100, (burg.religiousUnrest || 0) + 12);

  if (!world.history) world.history = [];
  pushHistoricalEvent(world, {
    id: `hist_gdiff_${curYear}_${newId}`,
    year: curYear,
    title: `Doctrinal Schism in ${burg.name}: ${mutantName}`,
    category: 'Religious Schism',
    description: `Triggered by accumulated institutional strain (${topMut1}, ${topMut2}), dissenters in ${burg.name} broke from ${parentRel.name}, ${axisDescriptions.join(' and ')}.`,
    realmId: burg.stateId,
    rootCauseTag: 'gene_diff_schism',
  });

  return mutantRel;
}

// ============================================================================
// 4.4 CALENDAR RITES, BURIAL MODE & CHURCH WEALTH COUPLINGS
// ============================================================================

export function stepCalendarAndEconomyCouplings(world: WorldState): void {
  ensureBeliefSystemsInitialized(world);
  const curMonth = world.month || 1;
  const curYear = world.currentYear || 1042;
  const burgs = world.burgs || [];
  const realms = world.realms || [];

  for (const rel of world.religions || []) {
    const bs = rel.beliefSystem;
    if (!bs) continue;

    // Active Calendar Rite effects for this month
    const activeRite = bs.ritual.calendarRites.find((r) => r.month === curMonth);
    if (activeRite) {
      bs.cohesion = Math.max(15, Math.min(100, Math.round(bs.cohesion + activeRite.cohesionDelta)));
      if (activeRite.kind === 'FESTIVAL') {
        for (const b of burgs) {
          if (b.religionId === rel.id) {
            b.unrest = Math.max(0, (b.unrest || 0) - 0.8);
          }
        }
      } else if (activeRite.kind === 'FAST') {
        for (const sb of bs.sacredBoundaries) {
          if (sb.targetType === 'GOOD') sb.intensity = round2(clamp01(sb.intensity + 0.015));
        }
      }
    }

    // Cultural × Religious Friction coupling across patron settlements
    let totalFriction = 0;
    let frictionSamples = 0;
    for (const b of burgs) {
      if (b.religionId !== rel.id) continue;
      const bCult = CultureEngine.getCompiledCulture(world, b.cultureId || b.culture);
      if (!bCult) continue;
      const { friction } = computeCulturalBeliefFriction(bCult, bs);
      totalFriction += friction;
      frictionSamples++;
      if (friction >= 0.45) {
        b.religiousUnrest = Math.min(100, (b.religiousUnrest || 0) + 0.6);
      } else if (friction <= 0.16 && (b.religiousUnrest || 0) > 0) {
        b.religiousUnrest = Math.max(0, (b.religiousUnrest || 0) - 0.4);
      }
    }
    if (frictionSamples > 0) {
      const avgFriction = totalFriction / frictionSamples;
      if (avgFriction <= 0.2) bs.cohesion = Math.min(100, bs.cohesion + 1);
      else if (avgFriction >= 0.48) bs.cohesion = Math.max(15, bs.cohesion - 1);
    }

    // Minority policy effects (EQUAL / TAXED_PROTECTED / FORCED_CONVERSION / EXPULSION)
    for (const r of realms) {
      if (r.religionId !== rel.id) continue;
      const realmBurgs = burgs.filter(
        (b) => b.stateId === r.id && b.minorityReligionId && b.minorityReligionId !== rel.id
      );
      for (const mb of realmBurgs) {
        const minBs = getBeliefSystem(world, mb.minorityReligionId);
        const dist = computeBeliefDistance(bs, minBs);
        if (dist > 0.55) {
          if (r.minorityPolicy === 'FORCED_CONVERSION') {
            mb.religiousUnrest = Math.min(100, (mb.religiousUnrest || 0) + 1.4);
            if ((mb.religiousUnrest || 0) >= 65 && hashFloat(`fconv_${curYear}_${mb.id}`) < 0.08) {
              mb.minorityReligionId = undefined;
              mb.religiousUnrest = Math.max(20, (mb.religiousUnrest || 0) - 25);
              if (!world.history) world.history = [];
              pushHistoricalEvent(world, {
                id: `hist_fconv_${curYear}_${mb.id}`,
                year: curYear,
                title: `Forced Conversion in ${mb.name}`,
                category: 'Religious Schism',
                description: `Facing rising decrees under ${r.name}, minority congregations in ${mb.name} were folded into ${rel.name} amidst lingering resentment.`,
                realmId: r.id,
                rootCauseTag: 'faith',
                tags: ['domain:religion', 'conversion', 'minority'],
              });
            }
          } else if (r.minorityPolicy === 'EXPULSION') {
            mb.religiousUnrest = Math.min(100, (mb.religiousUnrest || 0) + 0.8);
            const expelledPop = Math.min(Math.max(0, (mb.population || 800) - 400), Math.round((mb.population || 800) * 0.04));
            const tolerantDest = burgs.find(
              (tb) =>
                tb.id !== mb.id &&
                tb.stateId !== r.id &&
                realms.some(
                  (tr) =>
                    tr.id === tb.stateId &&
                    (tr.minorityPolicy === 'EQUAL' || tr.minorityPolicy === 'TAXED_PROTECTED')
                )
            );
            if (expelledPop > 0 && tolerantDest) {
              mb.population = Math.max(400, (mb.population || 800) - expelledPop);
              tolerantDest.population = (tolerantDest.population || 1000) + expelledPop;
              tolerantDest.minorityReligionId = tolerantDest.minorityReligionId || mb.minorityReligionId;
              if (!world.history) world.history = [];
              pushHistoricalEvent(world, {
                id: `hist_expel_${curYear}_${mb.id}`,
                year: curYear,
                title: `Minority Flight: ${mb.name} to ${tolerantDest.name}`,
                category: 'Religious Schism',
                description: `Expulsion edicts drove ${expelledPop.toLocaleString()} artisans and townsfolk from ${mb.name} into tolerant ${tolerantDest.name}.`,
                realmId: r.id,
                rootCauseTag: 'faith',
                tags: ['domain:religion', 'refugees', 'minority', 'demography'],
              });
            }
            mb.minorityReligionId = undefined;
          } else if (r.minorityPolicy === 'TAXED_PROTECTED') {
            mb.religiousUnrest = Math.max(0, (mb.religiousUnrest || 0) - 0.35);
          }
        }
      }

      // Church Wealth Temptation: heavy deficit + wealthy church + low devotion ruler
      const monarch = r.rulerId ? (world.characters || []).find((c) => c.id === r.rulerId) : undefined;
      if (
        curMonth === 6 &&
        (r.treasury || 0) < 35 &&
        bs.institutional.treasuryGold >= 320 &&
        (monarch?.devotion ?? 0.5) < 0.35 &&
        hashFloat(`seize_${curYear}_${r.id}`) < 0.06
      ) {
        const seized = Math.min(120, Math.round(bs.institutional.treasuryGold * 0.25));
        bs.institutional.treasuryGold -= seized;
        r.treasury = Math.round(((r.treasury || 0) + seized) * 10) / 10;
        if (seized > 0 && r.budget) {
          if (!r.budget.pendingCycleTotals) r.budget.pendingCycleTotals = {};
          r.budget.pendingCycleTotals.scutageAndAidsIncome =
            Math.round(((r.budget.pendingCycleTotals.scutageAndAidsIncome || 0) + seized) * 10) / 10;
        }
        checkDesecration(world, monarch, 'taxing_clergy', 'ACTION', 'taxing_clergy', undefined, `seized ${seized}g of institutional reserves`);
      }
    }
  }
}

// ============================================================================
// 4.5 LIVE MYTH PROMOTION, CANONIZATION & EXPERIENTIAL NUMINOUS EVENTS
// ============================================================================

function trimAtWordBoundary(text: string, maxLen: number): string {
  const normalized = cleanText(text).replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLen) return normalized;
  const sliced = normalized.slice(0, maxLen);
  const sentenceBreak = Math.max(sliced.lastIndexOf('. '), sliced.lastIndexOf('! '), sliced.lastIndexOf('? '));
  if (sentenceBreak >= Math.floor(maxLen * 0.55)) {
    return sliced.slice(0, sentenceBreak + 1).trim();
  }
  const lastSpace = sliced.lastIndexOf(' ');
  const trimmed = (lastSpace > 0 ? sliced.slice(0, lastSpace) : sliced).replace(/[,;:(\-–—]+$/, '').trim();
  // Close any unclosed parenthesis left by trimming
  const openCount = (trimmed.match(/\(/g) || []).length;
  const closeCount = (trimmed.match(/\)/g) || []).length;
  return `${trimmed}${openCount > closeCount ? ')' : ''}...`;
}

export function promoteHistoricalMyths(world: WorldState): void {
  ensureBeliefSystemsInitialized(world);
  const curYear = world.currentYear || 1042;
  const recent = (world.history || []).slice(-60);

  for (const evt of recent) {
    if (!evt.id) continue;
    const text = `${evt.title || ''} ${evt.description || ''}`;
    // Skip mundane fiscal/tax petitions from becoming sacred myths
    if (/tax relief petition|petition\b|tariff adjustment|routine audit|tax collection/i.test(text)) continue;

    let motif: CentralMythMotif | null = null;
    if (/fall of|capital.*captured|sacked/i.test(text)) motif = 'CRISIS';
    else if (/decisive victory|great victory|reclaim.*holy|triumph/i.test(text)) motif = 'VICTORY';
    else if (/famine.*survived|granary.*opened|relief convoy|blight ended/i.test(text)) motif = 'FOUNDATION';
    else if (/executed|martyr|betray/i.test(text)) motif = 'MARTYRDOM';
    else if (/republic.*proclaimed|charter.*sealed|civic/i.test(text)) motif = 'FOUNDATION';
    if (!motif) continue;

    const realm = evt.realmId ? (world.realms || []).find((r) => r.id === evt.realmId) : undefined;
    const rel =
      (realm?.religionId && world.religions.find((r) => r.id === realm.religionId)) ||
      world.religions[0];
    const bs = rel?.beliefSystem;
    if (!bs || bs.centralMyths.some((m) => m.sourceEventId === evt.id)) continue;
    // Cap to 1 live promoted myth per motif category for narrative variety
    if (bs.centralMyths.some((m) => m.sourceEventId && m.motif === motif)) continue;
    if (bs.centralMyths.length >= 6) continue;

    const capBurg = realm?.capitalBurgId ? (world.burgs || []).find((b) => b.id === realm.capitalBurgId) : undefined;
    bs.centralMyths.push({
      id: `myth_live_${evt.id}`,
      sourceEventId: evt.id,
      motif,
      yearRecorded: evt.year || curYear,
      actors: realm ? [realm.name] : [],
      places: capBurg ? [capBurg.name] : [],
      summaryKey: `live_${evt.rootCauseTag || motif.toLowerCase()}_${evt.year}`,
      summaryText: trimAtWordBoundary(`${evt.title} (${evt.year || curYear} AC): ${evt.description || ''}`, 220),
    });
  }
}

export function evaluateCanonizationSweep(world: WorldState): void {
  ensureBeliefSystemsInitialized(world);
  if (!world.veneratedFigures) world.veneratedFigures = [];
  if (!world.sacredRelics) world.sacredRelics = [];
  const curYear = world.currentYear || 1042;

  // Veneration of individuals is historically extraordinary: hard global cap and cooldown
  const MAX_VENERATED_FIGURES = 12;
  const GLOBAL_COOLDOWN_YEARS = 10;
  const PER_FAITH_COOLDOWN_YEARS = 25;
  if (world.veneratedFigures.length >= MAX_VENERATED_FIGURES) return;

  let lastGlobalCanonYear = -Infinity;
  const lastCanonBySystem = new Map<string, number>();
  for (const vf of world.veneratedFigures) {
    const yr = vf.yearCanonized ?? -Infinity;
    if (yr > lastGlobalCanonYear) lastGlobalCanonYear = yr;
    if (vf.systemId && yr > (lastCanonBySystem.get(vf.systemId) ?? -Infinity)) {
      lastCanonBySystem.set(vf.systemId, yr);
    }
  }
  if (curYear - lastGlobalCanonYear < GLOBAL_COOLDOWN_YEARS) return;

  const alreadyIds = new Set(world.veneratedFigures.map((v) => v.actorId));

  const deadCandidates = (world.characters || []).filter(
    (c) => c.isAlive === false && !alreadyIds.has(c.id) && (c.deathYear || curYear) >= curYear - 5
  );

  for (const actor of deadCandidates) {
    const cause = `${actor.causeOfDeath || ''}`.toLowerCase();
    const execSentence = (world.judicialSentences || []).find(
      (s) => s.subjectId === actor.id && s.sentence === 'Execution'
    );
    const verdict = execSentence?.legalityVerdict || '';
    const isLawfulExecution = Boolean(execSentence && /^lawful/i.test(verdict));
    // A lawfully executed criminal is never venerated as a saint
    if (isLawfulExecution) {
      actor.sanctityScore = 0;
      continue;
    }

    const diedDefendingSacred = /battle|siege|crusad|holy/.test(cause) && (actor.devotion ?? 0.4) >= 0.8;
    const executedTyrannically =
      (execSentence
        ? /tyran|civic_abuse|unjust|arbitrary|corrupt/i.test(verdict)
        : /murder|assassin|burn.*stake|behead.*tyran/.test(cause)) && (actor.devotion ?? 0.4) >= 0.65;
    const relief = actor.famineReliefActions || 0;
    const hasMajorRelief = relief >= 2;
    const hasMonumentalPiety = (actor.piety || 0) >= 400;
    const pietyBonus = hasMonumentalPiety ? 22 : (actor.piety || 0) >= 250 ? 10 : 0;

    const sanctity =
      Math.round((actor.devotion ?? 0.4) * 28) +
      Math.min(36, relief * 12) +
      pietyBonus +
      (diedDefendingSacred ? 32 : 0) +
      (executedTyrannically ? 28 : 0);
    actor.sanctityScore = Math.max(0, sanctity);

    // Require both an extraordinary defining distinction and very high sanctity
    if (!diedDefendingSacred && !executedTyrannically && !hasMajorRelief && !hasMonumentalPiety) {
      continue;
    }
    if (sanctity < 88) continue;

    const realm = actor.realmId ? (world.realms || []).find((r) => r.id === actor.realmId) : undefined;
    const rel =
      (actor.religionId && world.religions.find((r) => r.id === actor.religionId)) ||
      (realm?.religionId && world.religions.find((r) => r.id === realm.religionId)) ||
      world.religions[0];
    if (!rel?.beliefSystem) continue;

    // Enforce per-religion cooldown so each faith only recognizes a saint rarely
    const lastRelYear = lastCanonBySystem.get(rel.beliefSystem.id) ?? -Infinity;
    if (curYear - lastRelYear < PER_FAITH_COOLDOWN_YEARS) continue;

    // Even qualifying martyrs/paragons are only rarely elevated in any given year
    if (hashFloat(`canon_rare_${curYear}_${actor.id}`) >= 0.25) continue;

    const burg =
      (realm?.capitalBurgId && (world.burgs || []).find((b) => b.id === realm.capitalBurgId)) ||
      (world.burgs || []).find((b) => b.religionId === rel.id) ||
      world.burgs[0];
    if (!burg) continue;

    const rng = createDiceRng(`canon_${actor.id}_${curYear}`);
    const relicName = `${actor.name}'s ${pickFrom(SIGNATURE_RELIC_ITEMS, rng)}`;
    const relicId = `relic_canon_${actor.id}`;
    const reason = diedDefendingSacred
      ? 'fell defending the faithful'
      : executedTyrannically
      ? 'suffered unjust execution'
      : hasMajorRelief
      ? 'relieved grave famine hardship'
      : 'extraordinary devotion';

    const relic: SacredRelic = {
      id: relicId,
      name: relicName,
      originReligionId: rel.id,
      originReligionName: rel.name,
      originActorId: actor.id,
      originSiteId: burg.id,
      tier: sanctity >= 96 ? 'Apex' : 'Major',
      holderBurgId: burg.id,
      holderRealmId: realm?.id,
      createdYear: curYear,
      description: `Venerated relic of ${actor.name}, who ${reason}.`,
      pietyBonus: 12,
      pilgrimagePullBonus: 16,
      pilgrimGoldBase: 4.5,
      isStolen: false,
    };
    world.sacredRelics.push(relic);

    world.veneratedFigures.push({
      id: `venerated_${actor.id}`,
      actorId: actor.id,
      name: actor.name,
      systemId: rel.beliefSystem.id,
      systemName: rel.name,
      burgId: burg.id,
      burgName: burg.name,
      yearCanonized: curYear,
      sanctityScore: sanctity,
      reason,
      relicId,
    });

    if (!world.history) world.history = [];
    pushHistoricalEvent(world, {
      id: `hist_canon_${curYear}_${actor.id}`,
      year: curYear,
      title: `Venerated Figure Recognized: ${actor.name}`,
      category: 'Religious Schism',
      description: `${rel.name} enshrined ${actor.name} at ${burg.name} (${reason}, sanctity ${sanctity}), consecrating ${relicName}.`,
      realmId: realm?.id,
      primaryActorId: actor.id,
      rootCauseTag: 'canonization',
    });

    // At most one canonization per sweep
    break;
  }
}

export function stepExperientialNuminousEvents(world: WorldState): void {
  ensureBeliefSystemsInitialized(world);
  if (!world.numinousEvents) world.numinousEvents = [];
  const curYear = world.currentYear || 1042;

  // Pool eligible actors deterministically shuffled across realms so one realm never dominates
  const eligible = (world.characters || [])
    .filter((c) => c.isAlive !== false && ((c.stress || 0) >= 35 || (c.devotion ?? 0.5) >= 0.7))
    .sort((a, b) => hashFloat(`num_ord_${curYear}_${a.id}`) - hashFloat(`num_ord_${curYear}_${b.id}`));

  const realmsSeenThisYear = new Set<string>();
  const picked: typeof eligible = [];
  for (const ch of eligible) {
    const rKey = ch.realmId || 'unlanded';
    if (realmsSeenThisYear.has(rKey)) continue;
    realmsSeenThisYear.add(rKey);
    picked.push(ch);
    if (picked.length >= 10) break;
  }

  for (const actor of picked) {
    if (hashFloat(`num_${curYear}_${actor.id}`) > 0.16) continue;
    const realm = actor.realmId ? (world.realms || []).find((r) => r.id === actor.realmId) : undefined;
    const rel =
      (actor.religionId && world.religions.find((r) => r.id === actor.religionId)) ||
      (realm?.religionId && world.religions.find((r) => r.id === realm.religionId)) ||
      world.religions[0];
    const bs = rel?.beliefSystem;
    if (!bs || !rel) continue;

    const paletteKeys = Object.keys(bs.experiential.affectivePalette) as AffectiveEmotion[];
    const emoIdx = Math.floor(hashFloat(`num_emo_${curYear}_${actor.id}`) * Math.max(1, paletteKeys.length));
    const domEmotion = paletteKeys[emoIdx] || 'AWE_DREAD';
    const emoPhrase = domEmotion.replace(/_/g, ' ').toLowerCase();
    actor.affectiveState = domEmotion;

    const isSkeptical = (actor.devotion ?? 0.5) < 0.25;
    const kind: NuminousEventRecord['kind'] = isSkeptical
      ? 'secret_skepticism'
      : (actor.stress || 0) >= 60
      ? 'prophetic_warning'
      : 'ecstatic_revival';

    const capBurg = realm?.capitalBurgId ? (world.burgs || []).find((b) => b.id === realm.capitalBurgId) : undefined;
    const place = capBurg?.name || realm?.name || 'the court';

    const skepticTexts = [
      `${actor.name} harbored quiet doubts regarding ${rel.name} ceremonies at ${place}.`,
      `Behind closed doors in ${place}, ${actor.name} questioned the antiquity of ${rel.name}'s rites.`,
      `${actor.name} murmured privately that ${rel.name} owed more to custom than revelation.`,
      `Court letters reveal ${actor.name} kept polite silence during ${rel.name} observances in ${place}.`,
      `In private correspondence from ${place}, ${actor.name} noted growing skepticism over ${rel.name}'s temporal dues.`,
    ];
    const warningTexts = [
      `${actor.name} endured a harrowing ${emoPhrase} vigil and proclaimed warnings across ${place}.`,
      `Roused from feverish sleep in ${place}, ${actor.name} delivered stark omens invoking ${rel.name}.`,
      `Standing beside the cold hearth of ${place}, ${actor.name} urged its magistrates to brace for coming trial.`,
      `Shaken by ${emoPhrase}, ${actor.name} spoke urgently of looming reckoning before ${place}'s shrine.`,
      `Before an uneasy congregation in ${place}, ${actor.name} recounted troubling portents of ${rel.name}.`,
      `During an overcast dusk in ${place}, ${actor.name} cautioned elders that old compacts stood at risk.`,
    ];
    const revivalTexts = [
      `${actor.name} led a brief ${emoPhrase} revival strengthening local ${rel.name} cohesion in ${place}.`,
      `Candlelit hymns convened by ${actor.name} drew burghers of ${place} back to ${rel.name}'s fold.`,
      `A solemn procession sponsored by ${actor.name} rekindled ${emoPhrase} across ${place}.`,
      `${actor.name} publicly endowed a seasonal vigil, rallying ${rel.name} adherents in ${place}.`,
      `At the request of ${actor.name}, pilgrims carried fresh lanterns through ${place} in renewed devotion to ${rel.name}.`,
    ];

    const pool =
      kind === 'secret_skepticism'
        ? skepticTexts
        : kind === 'prophetic_warning'
        ? warningTexts
        : revivalTexts;
    const summary = pool[Math.floor(hashFloat(`num_var_${curYear}_${actor.id}_${kind}`) * pool.length)];

    world.numinousEvents.push({
      id: `num_${curYear}_${actor.id}`,
      year: curYear,
      kind,
      actorId: actor.id,
      actorName: actor.name,
      systemId: bs.id,
      systemName: rel.name,
      burgName: capBurg?.name,
      summary,
    });
    if (kind === 'ecstatic_revival') bs.cohesion = Math.min(100, bs.cohesion + 2);
    if (world.numinousEvents.length > 40) world.numinousEvents.shift();
  }
}

// ============================================================================
// 4.6 INSTITUTIONAL POLITICS, APEX HEADS, SYNODS & SACRED ORDERS
// ============================================================================

export function stepInstitutionalPoliticsAndSynods(world: WorldState): void {
  ensureBeliefSystemsInitialized(world);
  if (!world.ecumenicalSynods) world.ecumenicalSynods = [];
  const curYear = world.currentYear || 1042;
  const rng = createDiceRng(`inst_${world.settings?.seed || 'w'}_${curYear}`);

  for (const rel of world.religions || []) {
    const bs = rel.beliefSystem;
    if (!bs) continue;

    // Living Apex Head & rival claimant hygiene — never leave a deceased character seated
    const rulerIds = new Set((world.realms || []).map((rm) => rm.rulerId).filter(Boolean));
    if (bs.institutional.apexActorId) {
      const existingApex = (world.characters || []).find((c) => c.id === bs.institutional.apexActorId);
      if (!existingApex || existingApex.isAlive === false) {
        bs.institutional.apexActorId = null;
      }
    }
    if (bs.institutional.rivalApexActorId) {
      const existingRival = (world.characters || []).find((c) => c.id === bs.institutional.rivalApexActorId);
      if (!existingRival || existingRival.isAlive === false) {
        bs.institutional.rivalApexActorId = null;
      }
    }
    if (bs.institutional.hierarchy >= 0.55 && !bs.institutional.apexActorId) {
      const candidate = (world.characters || [])
        .filter(
          (c) =>
            c.isAlive !== false &&
            (c.religionId === rel.id || c.realmReligionId === rel.id) &&
            (c.age || 30) >= 28 &&
            !rulerIds.has(c.id)
        )
        .sort((a, b) => (b.devotion ?? 0.5) - (a.devotion ?? 0.5))[0];
      if (candidate) {
        bs.institutional.apexActorId = candidate.id;
        candidate.clericalOfficeId = `apex_${bs.id}`;
      }
    }

    // Rival Anti-Head check when patron realm defies investiture OR corruption reaches 55%
    const defiantRealm = (world.realms || []).find(
      (r) =>
        r.religionId === rel.id &&
        ((r.clericalDossier?.investitureStance === 'Free Investiture' &&
          (r.clericalDossier?.sacrilegePoints || 0) >= 35 &&
          bs.institutional.clericalAutonomy < 0.55) ||
          bs.institutional.corruptionLevel >= 0.55)
    );
    if (defiantRealm && !bs.institutional.rivalApexActorId && rng() < (bs.institutional.corruptionLevel >= 0.55 ? 0.22 : 0.12)) {
      const rival = (world.characters || []).find(
        (c) => c.isAlive !== false && c.realmId === defiantRealm.id && c.id !== bs.institutional.apexActorId && !rulerIds.has(c.id)
      );
      if (rival) {
        bs.institutional.rivalApexActorId = rival.id;
        // Split part of institutional treasury to the rival reformist see
        if (bs.institutional.treasuryGold >= 200) {
          const splitGold = Math.round(bs.institutional.treasuryGold * 0.28);
          bs.institutional.treasuryGold -= splitGold;
          rival.treasury = (rival.treasury || 0) + splitGold;
        }
        if (!world.history) world.history = [];
        pushHistoricalEvent(world, {
          id: `hist_antihead_${curYear}_${rel.id}`,
          year: curYear,
          title: `Rival Hierarch Installed in ${defiantRealm.name} (${rel.name})`,
          category: 'Religious Schism',
          description:
            bs.institutional.corruptionLevel >= 0.55
              ? `Rebelling against rampant corruption (${Math.round(bs.institutional.corruptionLevel * 100)}%) inside ${rel.name}, ${defiantRealm.name} elevated ${rival.name} as a reformist competing claimant.`
              : `Disputing ${rel.name} appointments, ${defiantRealm.name} elevated ${rival.name} as a competing apex claimant.`,
          realmId: defiantRealm.id,
          primaryActorId: rival.id,
          rootCauseTag: 'rival_apex_head',
          tags: ['domain:religion', 'schism', 'anti_head'],
        });
      }
    }

    // Ecumenical Synod vote when strain or corruption rises (Folio XVIII integration), scaled by patron monarchs' piety
    const leadPatronRealm = bs.patronRealmIds[0]
      ? (world.realms || []).find((r) => r.id === bs.patronRealmIds[0])
      : undefined;
    const pietySynodMult = getMonarchPietySynodMult(getMonarchPersonality(world, leadPatronRealm));
    const lastSynod = [...world.ecumenicalSynods].reverse().find((s) => s.systemId === bs.id);
    const synodCooldownOk = !lastSynod || curYear - lastSynod.year >= 6;
    if (
      synodCooldownOk &&
      (bs.internalStrain >= 0.10 / Math.max(0.8, pietySynodMult * 0.85) ||
        bs.institutional.corruptionLevel >= 0.38 ||
        rng() < 0.04 * pietySynodMult)
    ) {
      const seatBurg = (world.burgs || []).find((b) => b.id === rel.holySiteBurgId) || world.burgs[0];
      const patrons = Math.max(2, bs.patronRealmIds.length + 2);
      const vote = rollDiceCheck({
        statName: 'Conciliar Reform',
        modifier: Math.round(bs.internalStrain * 6 + bs.institutional.corruptionLevel * 4 + (pietySynodMult - 1.0) * 3),
        dc: 12,
        rng,
      });
      const passed = vote.tier === 'success' || vote.tier === 'critical_success';
      const axisProposed =
        bs.institutional.corruptionLevel >= 0.35 || bs.material.materialInvestment >= 0.72
          ? 'Clerical Discipline'
          : bs.institutional.literacyGate >= 0.45
          ? 'Vernacular Script Access'
          : 'Exclusivity & Toleration';
      const direction = passed ? 'Reform Enacted' : 'Status Quo Retained';

      if (passed) {
        if (axisProposed === 'Clerical Discipline') {
          bs.institutional.corruptionLevel = round2(Math.max(0.08, bs.institutional.corruptionLevel - 0.18));
          bs.material.materialInvestment = round2(Math.max(0.15, bs.material.materialInvestment - 0.12));
          (bs.institutional as typeof bs.institutional & { reformCooldownUntilYear?: number }).reformCooldownUntilYear = curYear + 10;
        } else if (axisProposed === 'Vernacular Script Access') {
          bs.institutional.literacyGate = round2(Math.max(0.08, bs.institutional.literacyGate - 0.15));
        } else {
          bs.doctrine.exclusivity = round2(Math.max(0.15, bs.doctrine.exclusivity - 0.1));
        }
        bs.baselineCoreSnapshot = extractGenomeVector(bs);
        bs.internalStrain = 0;
        bs.cohesion = Math.min(100, bs.cohesion + 4);
      } else if (axisProposed === 'Clerical Discipline' && bs.institutional.corruptionLevel >= 0.65 && !bs.institutional.rivalApexActorId) {
        const disaffected = (world.characters || []).find(
          (c) => c.isAlive !== false && (c.religionId === rel.id || c.realmReligionId === rel.id) && c.id !== bs.institutional.apexActorId && !rulerIds.has(c.id)
        );
        if (disaffected) {
          bs.institutional.rivalApexActorId = disaffected.id;
          if (!world.history) world.history = [];
          pushHistoricalEvent(world, {
            id: `hist_synod_antihead_${curYear}_${rel.id}`,
            year: curYear,
            title: `Reformist Anti-Head Declared (${rel.name})`,
            category: 'Religious Schism',
            description: `After the failed Clerical Discipline vote at ${Math.round(bs.institutional.corruptionLevel * 100)}% corruption, disaffected patrons backed ${disaffected.name} as rival apex head.`,
            realmId: disaffected.realmId,
            primaryActorId: disaffected.id,
            rootCauseTag: 'rival_apex_head',
            tags: ['domain:religion', 'schism', 'anti_head'],
          });
        }
      }

      const ayes = passed ? Math.ceil(patrons * 0.65) : Math.floor(patrons * 0.35);
      const nays = patrons - ayes;
      const synod: EcumenicalSynodRecord = {
        id: `synod_${curYear}_${bs.id}`,
        year: curYear,
        systemId: bs.id,
        systemName: rel.name,
        seatBurgName: seatBurg?.name || 'the Mother Sanctuary',
        axisProposed,
        direction,
        passed,
        ayes,
        nays,
        summary: `${rel.name} Synod at ${seatBurg?.name || 'the sanctuary'} voted ${ayes}-${nays} on ${axisProposed} (${direction}).`,
      };
      world.ecumenicalSynods.push(synod);
      if (world.ecumenicalSynods.length > 24) world.ecumenicalSynods.shift();

      if (!world.history) world.history = [];
      pushHistoricalEvent(world, {
        id: `hist_synod_${curYear}_${bs.id}`,
        year: curYear,
        title: `Ecumenical Synod of ${seatBurg?.name || rel.name}: ${axisProposed}`,
        category: 'Diplomacy',
        description: synod.summary,
        realmId: bs.patronRealmIds[0],
        rootCauseTag: 'ecumenical_synod',
      });
    }
  }

  // Active Sacred Military Order Rally (0g / half retainer for defensive co-religionist or Holy Site wars!)
  for (const order of world.sacredOrders || []) {
    const comp = (world.mercenaryCompanies || []).find((m) => m.id === order.mercenaryCompanyId);
    if (!comp || comp.contractedRealmId) continue;
    const rel = world.religions.find((r) => r.id === order.religionId);
    const bs = rel?.beliefSystem;
    if (!rel || !bs) continue;

    const defensiveWar = (world.activeWars || []).find((w) => {
      const def = (world.realms || []).find((r) => r.id === w.defenderRealmId);
      const atk = (world.realms || []).find((r) => r.id === w.attackerRealmId);
      if (!def || !atk || def.religionId !== rel.id) return false;
      const atkBs = getBeliefSystem(world, atk.religionId);
      return computeBeliefDistance(bs, atkBs) > 0.25 || bs.zealTension >= 35;
    });
    if (defensiveWar) {
      comp.contractedRealmId = defensiveWar.defenderRealmId;
      comp.upkeepPerMonth = Math.round(comp.upkeepPerMonth * 0.5); // Half retainer defense rally
      const defRealm = (world.realms || []).find((r) => r.id === defensiveWar.defenderRealmId);
      if (!world.history) world.history = [];
      pushHistoricalEvent(world, {
        id: `hist_order_rally_${curYear}_${order.id}`,
        year: curYear,
        title: `${order.name} Rallies to Defend ${defRealm?.name || 'the Faith'}`,
        category: 'War & Conquest',
        description: `Answering a defensive call against a rival faith, the ${order.name} marched at reduced retainer to reinforce ${defRealm?.name || 'co-religionist banners'}.`,
        realmId: defRealm?.id,
        rootCauseTag: 'sacred_order_rally',
      });
    }
  }
}

/**
 * Convenience annual runner invoked from stepReligionDynamicsQuarterly on Q1/Q4
 * (or directly in tests).
 */
export function stepBeliefSystemsAnnual(world: WorldState): void {
  ensureBeliefSystemsInitialized(world);
  stepBeliefSystemDriftAndSchisms(world);
  promoteHistoricalMyths(world);
  evaluateCanonizationSweep(world);
  stepExperientialNuminousEvents(world);
  stepInstitutionalPoliticsAndSynods(world);
}
