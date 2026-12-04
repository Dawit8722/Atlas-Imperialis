import type { AIArchetype, Character, WorldState } from '../types/world';
import type { WorldTickIndex } from '../utils/worldIndex';
import { computeHouseProfile } from './houseEngine';
import { sanitizeHouseName } from './namingEngine';
import { collectAllCharacterTraits } from './v17TraitDB';

// ============================================================================
// 1. PRESTIGE RANK & ACTIVE MODIFIERS
// ============================================================================

export type PrestigeRankLabel =
  | 'Obscure'
  | 'Modest'
  | 'Recognized'
  | 'Illustrious'
  | 'Exalted'
  | 'Living Legend';

export interface PrestigeRankProfile {
  rank: PrestigeRankLabel;
  tierIndex: number; // 0..5
  minPrestige: number;
  nextThreshold: number | null;
  progressToNextPct?: number;
  diplomaticBonus: number;       // Marriage, treaty, & peace leverage
  vassalLoyaltyBonus: number;    // Annual/structural loyalty buffer
  levyMoraleBonusPct: number;    // Battlefield troop morale / power multiplier
  mercenaryDiscountPct: number;  // Cost discount when contracting mercenaries
  plotDeterrence: number;        // Hostile plot resistance
  monthlyPrestigeDecayOrFloor: number;
  summary: string;
}

function calcProgressPct(p: number, min: number, next: number | null): number {
  if (next === null || next <= min) return 100;
  return Math.max(0, Math.min(100, Math.round(((p - min) / (next - min)) * 100)));
}

export function getPrestigeRank(prestigeRaw?: number): PrestigeRankProfile {
  const p = Math.max(0, Number.isFinite(prestigeRaw) ? (prestigeRaw as number) : 0);
  if (p >= 1500) {
    return {
      rank: 'Living Legend',
      tierIndex: 5,
      minPrestige: 1500,
      nextThreshold: null,
      progressToNextPct: 100,
      diplomaticBonus: 16,
      vassalLoyaltyBonus: 14,
      levyMoraleBonusPct: 14,
      mercenaryDiscountPct: 20,
      plotDeterrence: 18,
      monthlyPrestigeDecayOrFloor: 1500,
      summary: '+16 Diplomacy · +14 Vassal Loyalty · +14% Army Morale · -20% Mercenary Cost',
    };
  }
  if (p >= 850) {
    return {
      rank: 'Exalted',
      tierIndex: 4,
      minPrestige: 850,
      nextThreshold: 1500,
      progressToNextPct: calcProgressPct(p, 850, 1500),
      diplomaticBonus: 11,
      vassalLoyaltyBonus: 10,
      levyMoraleBonusPct: 10,
      mercenaryDiscountPct: 15,
      plotDeterrence: 12,
      monthlyPrestigeDecayOrFloor: 850,
      summary: '+11 Diplomacy · +10 Vassal Loyalty · +10% Army Morale · -15% Mercenary Cost',
    };
  }
  if (p >= 450) {
    return {
      rank: 'Illustrious',
      tierIndex: 3,
      minPrestige: 450,
      nextThreshold: 850,
      progressToNextPct: calcProgressPct(p, 450, 850),
      diplomaticBonus: 7,
      vassalLoyaltyBonus: 6,
      levyMoraleBonusPct: 6,
      mercenaryDiscountPct: 10,
      plotDeterrence: 8,
      monthlyPrestigeDecayOrFloor: 450,
      summary: '+7 Diplomacy · +6 Vassal Loyalty · +6% Army Morale · -10% Mercenary Cost',
    };
  }
  if (p >= 220) {
    return {
      rank: 'Recognized',
      tierIndex: 2,
      minPrestige: 220,
      nextThreshold: 450,
      progressToNextPct: calcProgressPct(p, 220, 450),
      diplomaticBonus: 4,
      vassalLoyaltyBonus: 3,
      levyMoraleBonusPct: 3,
      mercenaryDiscountPct: 5,
      plotDeterrence: 4,
      monthlyPrestigeDecayOrFloor: 220,
      summary: '+4 Diplomacy · +3 Vassal Loyalty · +3% Army Morale · -5% Mercenary Cost',
    };
  }
  if (p >= 80) {
    return {
      rank: 'Modest',
      tierIndex: 1,
      minPrestige: 80,
      nextThreshold: 220,
      progressToNextPct: calcProgressPct(p, 80, 220),
      diplomaticBonus: 0,
      vassalLoyaltyBonus: 0,
      levyMoraleBonusPct: 0,
      mercenaryDiscountPct: 0,
      plotDeterrence: 0,
      monthlyPrestigeDecayOrFloor: 80,
      summary: 'Baseline noble standing; no prestige bonuses or penalties',
    };
  }
  return {
    rank: 'Obscure',
    tierIndex: 0,
    minPrestige: 0,
    nextThreshold: 80,
    progressToNextPct: calcProgressPct(p, 0, 80),
    diplomaticBonus: -5,
    vassalLoyaltyBonus: -4,
    levyMoraleBonusPct: -4,
    mercenaryDiscountPct: 0,
    plotDeterrence: -4,
    monthlyPrestigeDecayOrFloor: 0,
    summary: '-5 Diplomacy · -4 Vassal Loyalty · -4% Army Morale (low renown)',
  };
}

// ============================================================================
// 2. STATUS TRAIT MECHANICS
// ============================================================================

export interface StatusTraitMechanics {
  traitName: string;
  influenceDelta: number;
  councilVoteWeightBonus: number;
  diplomacyDelta: number;
  prowessDelta: number;
  armyMoralePct: number;
  annualPrestigeBonus: number;
  annualPietyBonus: number;
  annualStressDelta: number;
  diseaseMortalityReductionPct: number;
  woundRecoveryBonusPct: number;
  liegePoisonDefenseBonus: number;
  hostileSchemePowerBonus: number;
  hostileSchemeDefenseBonus: number;
  vassalLoyaltyAura: number;
  unrestDelta: number;
  peasantLevyBonusPct: number;
  successionWeightBonus: number;
  mechanicsSummary: string;
}

const DEFAULT_STATUS_MECHANICS: StatusTraitMechanics = {
  traitName: '',
  influenceDelta: 0,
  councilVoteWeightBonus: 0,
  diplomacyDelta: 0,
  prowessDelta: 0,
  armyMoralePct: 0,
  annualPrestigeBonus: 0,
  annualPietyBonus: 0,
  annualStressDelta: 0,
  diseaseMortalityReductionPct: 0,
  woundRecoveryBonusPct: 0,
  liegePoisonDefenseBonus: 0,
  hostileSchemePowerBonus: 0,
  hostileSchemeDefenseBonus: 0,
  vassalLoyaltyAura: 0,
  unrestDelta: 0,
  peasantLevyBonusPct: 0,
  successionWeightBonus: 0,
  mechanicsSummary: 'No special court status modifier.',
};

const STATUS_TRAIT_TABLE: Record<string, Partial<StatusTraitMechanics>> = {
  'Crown Heir': {
    influenceDelta: 12,
    councilVoteWeightBonus: 1,
    diplomacyDelta: 3,
    annualPrestigeBonus: 14,
    vassalLoyaltyAura: 5,
    successionWeightBonus: 25,
    mechanicsSummary: '+12 Influence · +1 Council Vote · +14 Prestige/yr · +25 Succession Weight',
  },
  Regent: {
    influenceDelta: 16,
    councilVoteWeightBonus: 2,
    diplomacyDelta: 4,
    annualPrestigeBonus: 18,
    hostileSchemeDefenseBonus: 8,
    vassalLoyaltyAura: 4,
    mechanicsSummary: '+16 Influence · +2 Council Votes · +18 Prestige/yr · +8 Plot Defense',
  },
  'Court Champion': {
    influenceDelta: 7,
    prowessDelta: 8,
    armyMoralePct: 7,
    annualPrestigeBonus: 12,
    hostileSchemeDefenseBonus: 6,
    mechanicsSummary: '+8 Duel Prowess · +7% Army Morale · +12 Prestige/yr · +6 Plot Deterrence',
  },
  'Court Physician': {
    influenceDelta: 6,
    diseaseMortalityReductionPct: 35,
    woundRecoveryBonusPct: 28,
    annualPrestigeBonus: 8,
    mechanicsSummary: '-35% Court Disease Mortality · +28% Wound Recovery · +8 Prestige/yr',
  },
  'Grand Antiquarian': {
    influenceDelta: 8,
    diplomacyDelta: 2,
    annualPrestigeBonus: 20,
    mechanicsSummary: '+20 Prestige/yr · +8 Influence · +2 Diplomatic Standing',
  },
  'Royal Cupbearer': {
    influenceDelta: 6,
    liegePoisonDefenseBonus: 18,
    hostileSchemePowerBonus: 12,
    mechanicsSummary: '+18 Liege Poison Defense · +12 Intrigue Leverage at Court',
  },
  'High Inquisitor': {
    influenceDelta: 10,
    hostileSchemeDefenseBonus: 15,
    hostileSchemePowerBonus: 10,
    annualPietyBonus: 10,
    unrestDelta: -6,
    mechanicsSummary: '+15 Counter-Plot Security · +10 Piety/yr · -6 Heresy/Unrest',
  },
  'Court Jester': {
    influenceDelta: 2,
    annualStressDelta: -5,
    hostileSchemePowerBonus: 6,
    mechanicsSummary: '-5 Annual Court Stress Relief · +6 Eavesdropping Intrigue',
  },
  'Paragon of Virtue': {
    influenceDelta: 10,
    diplomacyDelta: 8,
    annualPietyBonus: 22,
    annualPrestigeBonus: 15,
    vassalLoyaltyAura: 10,
    unrestDelta: -5,
    mechanicsSummary: '+10 Vassal Loyalty · +22 Piety/yr · +15 Prestige/yr · -5 Unrest',
  },
  'Religious Icon': {
    influenceDelta: 12,
    diplomacyDelta: 6,
    annualPietyBonus: 28,
    unrestDelta: -8,
    vassalLoyaltyAura: 8,
    mechanicsSummary: '+28 Piety/yr · +12 Influence · -8 Religious Unrest · +8 Loyalty',
  },
  Kinslayer: {
    influenceDelta: -10,
    diplomacyDelta: -14,
    vassalLoyaltyAura: -12,
    annualPietyBonus: -12,
    mechanicsSummary: '-14 Diplomacy · -12 Vassal Loyalty · -10 Influence · -12 Piety/yr',
  },
  'Familial Kinslayer': {
    influenceDelta: -8,
    diplomacyDelta: -10,
    vassalLoyaltyAura: -8,
    annualPietyBonus: -8,
    mechanicsSummary: '-10 Diplomacy · -8 Vassal Loyalty · -8 Influence · -8 Piety/yr',
  },
  Excommunicated: {
    influenceDelta: -14,
    diplomacyDelta: -16,
    vassalLoyaltyAura: -14,
    annualPietyBonus: -20,
    mechanicsSummary: '-16 Diplomacy · -14 Vassal Loyalty · -20 Piety/yr · Invites Holy CBs',
  },
  Heresiarch: {
    influenceDelta: -6,
    diplomacyDelta: -12,
    peasantLevyBonusPct: 12,
    unrestDelta: 14,
    mechanicsSummary: '+12% Zealot Levy Muster · +14 Religious Unrest · -12 Orthodox Diplomacy',
  },
  'Legitimated Bastard': {
    influenceDelta: 2,
    diplomacyDelta: -3,
    successionWeightBonus: 8,
    mechanicsSummary: 'Full Inheritance Eligibility Restored · -3 Traditionalist Opinion',
  },
  'Disinherited Bastard': {
    influenceDelta: -7,
    successionWeightBonus: -100,
    hostileSchemePowerBonus: 8,
    mechanicsSummary: 'Barred from Dynastic Inheritance · +8 Claimant Scheme Ambition',
  },
  Bastard: {
    influenceDelta: -4,
    diplomacyDelta: -2,
    successionWeightBonus: -40,
    mechanicsSummary: '-40 Inheritance Priority · -4 Influence · -2 Traditionalist Opinion',
  },
  'Born in the Purple': {
    influenceDelta: 9,
    annualPrestigeBonus: 16,
    successionWeightBonus: 20,
    vassalLoyaltyAura: 5,
    mechanicsSummary: '+20 Imperial Succession Priority · +16 Prestige/yr · +9 Influence',
  },
  'Favored Child': {
    influenceDelta: 5,
    diplomacyDelta: 4,
    successionWeightBonus: 12,
    mechanicsSummary: '+12 Succession Priority · +5 Influence · +4 Court Favor',
  },
  'Peasant Leader': {
    influenceDelta: 6,
    peasantLevyBonusPct: 20,
    unrestDelta: -12,
    armyMoralePct: 6,
    mechanicsSummary: '+20% Peasant Levy Muster · -12 Popular Unrest · +6% Morale',
  },
  Crusader: {
    influenceDelta: 8,
    prowessDelta: 3,
    armyMoralePct: 6,
    annualPietyBonus: 12,
    annualPrestigeBonus: 10,
    vassalLoyaltyAura: 4,
    mechanicsSummary: '+8 Influence · +3 Prowess · +6% Morale · +12 Piety/yr',
  },
  Pilgrim: {
    influenceDelta: 3,
    diplomacyDelta: 2,
    annualPietyBonus: 10,
    annualStressDelta: -3,
    mechanicsSummary: '+10 Piety/yr · +2 Diplomacy · -3 Annual Stress',
  },
  Conqueror: {
    influenceDelta: 14,
    armyMoralePct: 10,
    annualPrestigeBonus: 22,
    vassalLoyaltyAura: 6,
    mechanicsSummary: '+14 Influence · +10% Army Morale · +22 Prestige/yr · +6 Vassal Loyalty',
  },
  Usurper: {
    influenceDelta: -4,
    diplomacyDelta: -8,
    vassalLoyaltyAura: -10,
    hostileSchemeDefenseBonus: 5,
    mechanicsSummary: '-10 Vassal Loyalty · -8 Diplomacy · +5 Plot Vigilance',
  },
  Adulterer: {
    influenceDelta: -5,
    diplomacyDelta: -6,
    annualPietyBonus: -8,
    vassalLoyaltyAura: -4,
    mechanicsSummary: '-6 Diplomacy · -8 Piety/yr · -5 Influence (Court Scandal)',
  },
  Fornicator: {
    influenceDelta: -4,
    diplomacyDelta: -4,
    annualPietyBonus: -6,
    mechanicsSummary: '-4 Diplomacy · -6 Piety/yr · -4 Influence (Carnal Scandal)',
  },
  Witch: {
    influenceDelta: -6,
    diplomacyDelta: -10,
    annualPietyBonus: -14,
    hostileSchemePowerBonus: 10,
    mechanicsSummary: '-10 Orthodox Diplomacy · -14 Piety/yr · +10 Occult Scheme Power',
  },
};

const NORMALIZED_STATUS_TABLE = new Map<string, { canonical: string; entry: Partial<StatusTraitMechanics> }>();
for (const [key, entry] of Object.entries(STATUS_TRAIT_TABLE)) {
  NORMALIZED_STATUS_TABLE.set(key.toLowerCase(), { canonical: key, entry });
}

export function getStatusTraitMechanics(statusTrait?: string): StatusTraitMechanics {
  const clean = (statusTrait || '').trim();
  if (!clean) return DEFAULT_STATUS_MECHANICS;
  const hit = NORMALIZED_STATUS_TABLE.get(clean.toLowerCase());
  if (!hit) {
    return {
      ...DEFAULT_STATUS_MECHANICS,
      traitName: clean,
      mechanicsSummary: `Court Distinction: ${clean}`,
    };
  }
  return {
    ...DEFAULT_STATUS_MECHANICS,
    ...hit.entry,
    traitName: hit.canonical,
  };
}

// ============================================================================
// 3. PERSONAL CHARACTER INFLUENCE SCORE (0..100)
// ============================================================================

export type CharacterInfluenceRank =
  | 'Peripheral'
  | 'Noteworthy'
  | 'Commanding'
  | 'Preeminent'
  | 'Kingmaker';

export interface CharacterInfluenceProfile {
  score: number; // 0..100
  rank: CharacterInfluenceRank;
  councilVoteWeight: 1 | 2 | 3 | 4;
  diplomaticLeverage: number;      // -6 to +18 added to treaties/marriages
  schemePowerBonus: number;        // 0 to +18
  schemeDefenseBonus: number;      // 0 to +20
  factionWeightMult: number;       // 0.30 to 1.65
  factors: Array<{ label: string; value: number }>;
  summary: string;
}

export function computeCharacterInfluence(
  char: Character,
  world: WorldState,
  idx?: WorldTickIndex
): CharacterInfluenceProfile {
  const factors: Array<{ label: string; value: number }> = [];
  const allTraits = collectAllCharacterTraits(char);
  const lowerTraits = new Set(allTraits.map((t) => t.toLowerCase()));

  // 1. Title Tier Standing
  const tierVal =
    char.titleTier === 'Emperor' ||
    (char.role === 'Monarch' &&
      world.realms.some((r) => r.rulerId === char.id && (r.countyIds?.length || 0) >= 6))
      ? 26
      : char.role === 'Monarch' || char.titleTier === 'King'
      ? 22
      : char.role === 'Vassal Duke' || char.titleTier === 'Duke'
      ? 16
      : char.role === 'Vassal Count' || char.titleTier === 'Count'
      ? 11
      : char.role === 'Lord Mayor' ||
        char.role === 'Vassal Baron' ||
        char.titleTier === 'Mayor' ||
        char.titleTier === 'Baron'
      ? 6
      : 1;
  factors.push({ label: `Rank (${char.titleTier || char.role})`, value: tierVal });

  // 2. Privy & Court Office
  const hasActiveCourtOrbit =
    char.courtPosition?.orbit === 'INNER_RING' || char.courtPosition?.orbit === 'MIDDLE_RING';
  const officeVal =
    String(char.role) === 'Regent' || /Regent/i.test(String(char.statusTrait || ''))
      ? 14
      : ['Chancellor', 'Marshal', 'Steward', 'Spymaster'].includes(char.role)
      ? 10
      : ['Court Chaplain', 'Crown Heir', 'Heir', 'High Inquisitor'].includes(char.role)
      ? 8
      : hasActiveCourtOrbit ||
        ['Court Physician', 'Court Champion', 'Portmaster'].includes(char.role)
      ? 5
      : 0;
  if (officeVal > 0) {
    factors.push({ label: `Office (${char.role})`, value: officeVal });
  }

  // 3. Prestige Rank Tier
  const pRank = getPrestigeRank(char.prestige);
  const pBonus = pRank.tierIndex * 3 + (pRank.tierIndex >= 4 ? 2 : 0);
  if (pBonus > 0) {
    factors.push({ label: `Prestige (${pRank.rank})`, value: pBonus });
  }

  // 4. Status Trait
  const stMech = getStatusTraitMechanics(char.statusTrait);
  if (stMech.influenceDelta !== 0) {
    factors.push({ label: `Status (${stMech.traitName})`, value: stMech.influenceDelta });
  }

  // Catch major infamy/distinction traits stored in v17Traits if not already the statusTrait
  const statusLower = (stMech.traitName || '').toLowerCase();
  if (lowerTraits.has('excommunicated') && statusLower !== 'excommunicated') {
    factors.push({ label: 'Excommunicated', value: -12 });
  }
  if (lowerTraits.has('kinslayer') && !statusLower.includes('kinslayer')) {
    factors.push({ label: 'Kinslayer Stigma', value: -8 });
  }

  // 5. Personal Capability & Court Presence Traits
  let presenceVal = 0;
  if ((char.baseDiplomacy ?? 0) >= 16 || (char.baseIntrigue ?? 0) >= 16) {
    presenceVal += 4;
  }
  if (
    lowerTraits.has('genius') ||
    lowerTraits.has('grey eminence') ||
    lowerTraits.has('brilliant strategist') ||
    lowerTraits.has('elusive shadow') ||
    lowerTraits.has('midas touched') ||
    lowerTraits.has('august')
  ) {
    presenceVal += 4;
  } else if (lowerTraits.has('gregarious') || lowerTraits.has('diplomat') || lowerTraits.has('schemer')) {
    presenceVal += 2;
  }
  if (lowerTraits.has('incapable')) {
    presenceVal -= 14;
  } else if (lowerTraits.has('infirm') || lowerTraits.has('leprous')) {
    presenceVal -= 6;
  } else if (lowerTraits.has('shy') || lowerTraits.has('craven')) {
    presenceVal -= 3;
  }
  if (presenceVal !== 0) {
    factors.push({ label: 'Personal Presence & Bearing', value: presenceVal });
  }

  // 6. Landed Demesne & Personal Treasury
  const holdingsCount = (char.heldHoldingIds || []).length;
  const wealthLog = Math.min(
    8,
    Math.floor(Math.log10(1 + Math.max(0, char.treasury || 0)) * 2.6)
  );
  const estateVal = Math.min(14, holdingsCount * 3 + wealthLog);
  if (estateVal > 0) {
    factors.push({ label: 'Demesne & Coin', value: estateVal });
  }

  // 7. Hooks & Blackmail Leverage
  const strongHooks = (char.hooksHeld || []).filter((h) => h.type === 'Strong').length;
  const weakHooks = (char.hooksHeld || []).filter((h) => h.type !== 'Strong').length;
  const hookScore = Math.min(14, strongHooks * 6 + Math.round(weakHooks * 2.5));
  if (hookScore > 0) {
    factors.push({ label: `Hooks Held (${char.hooksHeld?.length || 0})`, value: hookScore });
  }

  // 8. House Standing & Gravitas
  const cleanHouse = sanitizeHouseName(char.houseName);
  if (cleanHouse && char.isNobleHouse !== false) {
    const hp = computeHouseProfile(cleanHouse, world, idx);
    const houseBonus = Math.min(12, Math.round(hp.influenceScore * 0.12));
    if (houseBonus > 0) {
      factors.push({ label: `Dynasty (${hp.powerTier})`, value: houseBonus });
    }
  }
  const gravitasPull = char.organicGravitas
    ? Math.min(
        8,
        Math.round(
          (char.organicGravitas.militaryAutonomy + char.organicGravitas.populistLoyalty) *
            0.025
        )
      )
    : 0;
  if (gravitasPull > 0) {
    factors.push({ label: 'Personal Retinue & Popular Pull', value: gravitasPull });
  }

  // Penalties if imprisoned
  if (char.isImprisoned) {
    factors.push({ label: 'Imprisoned', value: -28 });
  }

  const rawSum = factors.reduce((acc, f) => acc + f.value, 0);
  const score = Math.max(2, Math.min(100, Math.round(rawSum)));

  const rank: CharacterInfluenceRank =
    score >= 82
      ? 'Kingmaker'
      : score >= 64
      ? 'Preeminent'
      : score >= 45
      ? 'Commanding'
      : score >= 25
      ? 'Noteworthy'
      : 'Peripheral';

  const baseVotes = score >= 78 ? 3 : score >= 52 ? 2 : 1;
  const councilVoteWeight = (
    char.isImprisoned
      ? 1
      : Math.max(1, Math.min(4, baseVotes + stMech.councilVoteWeightBonus))
  ) as 1 | 2 | 3 | 4;

  const diplomaticLeverage = Math.max(
    -6,
    Math.min(18, Math.round((score - 28) * 0.25))
  );
  const schemePowerBonus = Math.min(
    18,
    Math.round(score * 0.14) + Math.max(0, stMech.hostileSchemePowerBonus)
  );
  const schemeDefenseBonus = Math.min(
    20,
    Math.round(score * 0.12) +
      Math.max(0, stMech.hostileSchemeDefenseBonus) +
      pRank.plotDeterrence
  );
  const rawFactionMult = 0.75 + (score / 100) * 0.9;
  const factionWeightMult =
    Math.round((char.isImprisoned ? rawFactionMult * 0.4 : rawFactionMult) * 100) /
    100;

  const levText =
    diplomaticLeverage >= 0 ? `+${diplomaticLeverage}` : `${diplomaticLeverage}`;

  return {
    score,
    rank,
    councilVoteWeight,
    diplomaticLeverage,
    schemePowerBonus,
    schemeDefenseBonus,
    factionWeightMult,
    factors,
    summary: `${rank} (${score}/100) · ${councilVoteWeight}x Council Vote · ${levText} Leverage`,
  };
}

// ============================================================================
// 4. ALL 11 AI ARCHETYPE BEHAVIORAL PROFILES
// ============================================================================

export type ArchetypeBuildFocus =
  | 'food'
  | 'military'
  | 'trade'
  | 'industry'
  | 'trade'
  | 'temple'
  | 'civic';
export type ArchetypeReformBias =
  | 'anti_corruption'
  | 'participatory'
  | 'autocracy'
  | 'zealotry'
  | 'education_merit'
  | 'centralization'
  | 'oligarchy'
  | 'appease';

export interface ArchetypeBehavioralProfile {
  archetype: AIArchetype;
  warDesireMult: number;            // 0.35..1.75 multiplier on AI war declarations
  schemeDesireMult: number;         // 0.25..1.85 multiplier on plotting/murder/hooks
  preferredTaxMaxIdx: 0 | 1 | 2 | 3; // 0 Low, 1 Normal, 2 High, 3 Extortionate
  taxUnrestTolerance: number;       // Unrest level before dropping taxes
  preferredLifestyle: NonNullable<Character['lifestyleFocus']>;
  preferredBuilds: ArchetypeBuildFocus[];
  preferredTacticStyle: 'aggressive' | 'defensive' | 'cunning' | 'balanced';
  mercyDelta: number;               // Affects executions/ransoms (-30..+25)
  allianceFidelityMult: number;     // Willingness to honor defensive/offensive calls
  mercenaryUrgencyWarScore: number; // Warscore threshold to hire mercenaries (-5 to -30)
  crownReinvestRate: number;        // 0.5..1.35 willingness to invest surplus into holdings vs hoard
  reformBias: ArchetypeReformBias;
  councilPriority: string;
  mechanicsSummary: string;
}

const ARCHETYPE_PROFILES: Record<AIArchetype, ArchetypeBehavioralProfile> = {
  'Honorable Paragon': {
    archetype: 'Honorable Paragon',
    warDesireMult: 0.72,
    schemeDesireMult: 0.25,
    preferredTaxMaxIdx: 1,
    taxUnrestTolerance: 50,
    preferredLifestyle: 'Diplomacy',
    preferredBuilds: ['civic', 'food', 'temple'],
    preferredTacticStyle: 'balanced',
    mercyDelta: 25,
    allianceFidelityMult: 1.5,
    mercenaryUrgencyWarScore: -20,
    crownReinvestRate: 1.15,
    reformBias: 'anti_corruption',
    councilPriority:
      'Favors fair courts, honors alliances (+50%), refuses extortionate taxes',
    mechanicsSummary:
      'Low schemes (0.25x) · High Alliance Fidelity (1.5x) · Caps Taxes at Normal · Anti-Corruption Reforms',
  },
  'Ruthless Schemer': {
    archetype: 'Ruthless Schemer',
    warDesireMult: 0.95,
    schemeDesireMult: 1.85,
    preferredTaxMaxIdx: 3,
    taxUnrestTolerance: 74,
    preferredLifestyle: 'Intrigue',
    preferredBuilds: ['industry', 'military'],
    preferredTacticStyle: 'cunning',
    mercyDelta: -22,
    allianceFidelityMult: 0.55,
    mercenaryUrgencyWarScore: -15,
    crownReinvestRate: 0.9,
    reformBias: 'autocracy',
    councilPriority:
      'Pursues blackmail & plots (1.85x), resists oversight bills, centralizes spycraft',
    mechanicsSummary:
      'High Schemes (1.85x) · Opportunistic Alliances (0.55x) · Intrigue Lifestyle · Resists Audits',
  },
  'Craven Sycophant': {
    archetype: 'Craven Sycophant',
    warDesireMult: 0.35,
    schemeDesireMult: 0.9,
    preferredTaxMaxIdx: 1,
    taxUnrestTolerance: 42,
    preferredLifestyle: 'Diplomacy',
    preferredBuilds: ['military', 'food'],
    preferredTacticStyle: 'defensive',
    mercyDelta: 12,
    allianceFidelityMult: 0.7,
    mercenaryUrgencyWarScore: -8,
    crownReinvestRate: 0.85,
    reformBias: 'appease',
    councilPriority:
      'Avoids offensive wars (0.35x), hires defensive mercenaries early, appeases magnates',
    mechanicsSummary:
      'War-Averse (0.35x) · Early Defensive Mercenaries · Appeases Factions · Fortifies Walls',
  },
  'Religious Zealot': {
    archetype: 'Religious Zealot',
    warDesireMult: 1.2,
    schemeDesireMult: 0.7,
    preferredTaxMaxIdx: 2,
    taxUnrestTolerance: 62,
    preferredLifestyle: 'Learning',
    preferredBuilds: ['temple', 'military'],
    preferredTacticStyle: 'aggressive',
    mercyDelta: -8,
    allianceFidelityMult: 1.15,
    mercenaryUrgencyWarScore: -20,
    crownReinvestRate: 1.05,
    reformBias: 'zealotry',
    councilPriority:
      'Champions cathedral schools, funds temples & clergy privileges, strikes heretics',
    mechanicsSummary:
      'Religious Wars (1.2x) · Learning/Theology Focus · Builds Temples · Strict Orthodoxy',
  },
  'Hedonistic Tyrant': {
    archetype: 'Hedonistic Tyrant',
    warDesireMult: 1.05,
    schemeDesireMult: 1.2,
    preferredTaxMaxIdx: 3,
    taxUnrestTolerance: 78,
    preferredLifestyle: 'Intrigue',
    preferredBuilds: ['trade', 'civic'],
    preferredTacticStyle: 'aggressive',
    mercyDelta: -25,
    allianceFidelityMult: 0.6,
    mercenaryUrgencyWarScore: -18,
    crownReinvestRate: 0.6,
    reformBias: 'autocracy',
    councilPriority:
      'Pushes extortionate taxation, hoards privy gold, rejects constitutional limits',
    mechanicsSummary:
      'Extortionate Taxes (Max Tier) · Low Crown Reinvestment (0.6x) · Harsh Sentences',
  },
  'Scholarly Hermit': {
    archetype: 'Scholarly Hermit',
    warDesireMult: 0.45,
    schemeDesireMult: 0.45,
    preferredTaxMaxIdx: 1,
    taxUnrestTolerance: 52,
    preferredLifestyle: 'Learning',
    preferredBuilds: ['industry', 'temple', 'civic'],
    preferredTacticStyle: 'defensive',
    mercyDelta: 12,
    allianceFidelityMult: 1.05,
    mercenaryUrgencyWarScore: -24,
    crownReinvestRate: 1.2,
    reformBias: 'education_merit',
    councilPriority:
      'Funds scriptoriums, universities & mints; champions meritocratic civil service',
    mechanicsSummary:
      'Peaceful Builder (0.45x War) · Learning Focus · Meritocratic & Civic Reforms',
  },
  'Warmonger Vanguard': {
    archetype: 'Warmonger Vanguard',
    warDesireMult: 1.75,
    schemeDesireMult: 0.65,
    preferredTaxMaxIdx: 2,
    taxUnrestTolerance: 68,
    preferredLifestyle: 'Martial',
    preferredBuilds: ['military', 'industry'],
    preferredTacticStyle: 'aggressive',
    mercyDelta: -10,
    allianceFidelityMult: 0.95,
    mercenaryUrgencyWarScore: -10,
    crownReinvestRate: 1.0,
    reformBias: 'centralization',
    councilPriority:
      'Leads vanguard assaults (1.75x war), prioritizes barracks/siege/armories',
    mechanicsSummary:
      'Warmonger (1.75x War Desire) · Martial Focus · Early Mercenaries & Siege Corps',
  },
  'Gluttonous Usurper': {
    archetype: 'Gluttonous Usurper',
    warDesireMult: 1.2,
    schemeDesireMult: 1.45,
    preferredTaxMaxIdx: 3,
    taxUnrestTolerance: 72,
    preferredLifestyle: 'Stewardship',
    preferredBuilds: ['food', 'trade'],
    preferredTacticStyle: 'cunning',
    mercyDelta: -15,
    allianceFidelityMult: 0.55,
    mercenaryUrgencyWarScore: -18,
    crownReinvestRate: 0.78,
    reformBias: 'oligarchy',
    councilPriority:
      'Amasses granaries & trade tolls, plots usurpations (1.45x), favors noble immunity',
    mechanicsSummary:
      'High Intrigue/Claim Ambition (1.45x) · Food & Trade Focus · High Tax Ceiling',
  },
  'Vengeful Bastard': {
    archetype: 'Vengeful Bastard',
    warDesireMult: 1.35,
    schemeDesireMult: 1.6,
    preferredTaxMaxIdx: 2,
    taxUnrestTolerance: 66,
    preferredLifestyle: 'Martial',
    preferredBuilds: ['military', 'civic'],
    preferredTacticStyle: 'aggressive',
    mercyDelta: -30,
    allianceFidelityMult: 0.72,
    mercenaryUrgencyWarScore: -14,
    crownReinvestRate: 0.95,
    reformBias: 'autocracy',
    councilPriority:
      'Relentlessly prosecutes rivalries (1.6x plots, 1.35x war) and refuses clemency',
    mechanicsSummary:
      'Vendetta Driven (1.6x Schemes, 1.35x War) · Harsh (-30 Mercy) · Martial Focus',
  },
  'Benevolent Builder': {
    archetype: 'Benevolent Builder',
    warDesireMult: 0.55,
    schemeDesireMult: 0.35,
    preferredTaxMaxIdx: 1,
    taxUnrestTolerance: 48,
    preferredLifestyle: 'Stewardship',
    preferredBuilds: ['food', 'trade', 'industry', 'civic'],
    preferredTacticStyle: 'defensive',
    mercyDelta: 20,
    allianceFidelityMult: 1.25,
    mercenaryUrgencyWarScore: -25,
    crownReinvestRate: 1.35,
    reformBias: 'participatory',
    councilPriority:
      'Reinvests crown surpluses (1.35x) into granaries, guilds, markets & public works',
    mechanicsSummary:
      'Top Urban Investor (1.35x) · Low Taxes · Stewardship Focus · Participatory Reforms',
  },
  'Tragic Romantic': {
    archetype: 'Tragic Romantic',
    warDesireMult: 0.85,
    schemeDesireMult: 0.6,
    preferredTaxMaxIdx: 1,
    taxUnrestTolerance: 50,
    preferredLifestyle: 'Diplomacy',
    preferredBuilds: ['temple', 'civic', 'food'],
    preferredTacticStyle: 'balanced',
    mercyDelta: 18,
    allianceFidelityMult: 1.4,
    mercenaryUrgencyWarScore: -20,
    crownReinvestRate: 1.05,
    reformBias: 'participatory',
    councilPriority:
      'Stands fiercely by sworn bonds & loves (1.4x fidelity), favors clemency & chivalry',
    mechanicsSummary:
      'Oath-Bound Fidelity (1.4x) · High Clemency (+18) · Diplomacy & Cultural Patronage',
  },
};

const NORMALIZED_ARCHETYPES = new Map<string, ArchetypeBehavioralProfile>();
for (const [k, v] of Object.entries(ARCHETYPE_PROFILES)) {
  NORMALIZED_ARCHETYPES.set(k.toLowerCase(), v);
}

export function getArchetypeBehavioralProfile(
  archetype?: AIArchetype | string
): ArchetypeBehavioralProfile {
  const clean = (archetype || '').trim();
  if (clean) {
    const direct = ARCHETYPE_PROFILES[clean as AIArchetype];
    if (direct) return direct;
    const norm = NORMALIZED_ARCHETYPES.get(clean.toLowerCase());
    if (norm) return norm;
  }
  return ARCHETYPE_PROFILES['Honorable Paragon'];
}

export function getCharacterTraitAwareStressRelief(char: Character): number {
  const st = getStatusTraitMechanics(char.statusTrait);
  const arch = getArchetypeBehavioralProfile(char.aiArchetype);
  const traits = new Set(collectAllCharacterTraits(char).map((t) => t.toLowerCase()));
  let delta = st.annualStressDelta;

  // Calming / disciplined traits
  if (traits.has('content') || traits.has('calm')) delta -= 3;
  if (traits.has('patient') || traits.has('forgiving') || traits.has('humble')) delta -= 2;
  if (traits.has('temperate') || traits.has('athletic') || traits.has('poet')) delta -= 1;

  // Restless / high-tension traits
  if (traits.has('ambitious') || traits.has('paranoid')) delta += 2;
  if (traits.has('wrathful') || traits.has('impatient') || traits.has('vengeful')) delta += 2;

  // Intimate / social fulfillment vs isolation
  const hasWarmBond = Boolean(char.loverId || char.trueLoveId || char.spouseId || char.friendId);
  if (traits.has('lustful') || traits.has('hedonist') || traits.has('gregarious')) {
    delta += hasWarmBond && !char.isImprisoned ? -2 : 2;
  }

  // Imprisonment & Archetype baseline
  if (char.isImprisoned) delta += 8;
  if (arch.archetype === 'Tragic Romantic') delta += 2;
  else if (arch.archetype === 'Scholarly Hermit' || arch.archetype === 'Benevolent Builder') delta -= 2;
  else if (arch.archetype === 'Vengeful Bastard' || arch.archetype === 'Hedonistic Tyrant') delta += 2;

  return delta;
}