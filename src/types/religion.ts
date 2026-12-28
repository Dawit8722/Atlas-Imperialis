import type { CommodityType } from './economy';

// ============================================================================
// PROCEDURAL RELIGION & MORAL LAW CONTRACTS (V17.5)
// ============================================================================

export type LaborStatusPolicy =
  | 'free_citizenry'
  | 'captive_tribute'
  | 'indentured_service'
  | 'bonded_labor';

export type HouseholdCharter =
  | 'single_hearth'
  | 'plural_hearth'
  | 'shared_estate'
  | 'patron_hearth';

export type CourtshipLawPolicy =
  | 'restricted'
  | 'sanctioned_fine'
  | 'unregulated'
  | 'chartered';

export type CompanionshipPolicy =
  | 'prohibited'
  | 'discouraged'
  | 'recognized'
  | 'sworn_brotherhood';

export type UnwedLineagePolicy =
  | 'disinherited'
  | 'legitimizable'
  | 'equal_heir';

export type TabooDomain =
  | 'warfare'
  | 'funerary'
  | 'dietary_corporeal'
  | 'ecology'
  | 'knowledge_canon'
  | 'social_caste'
  | 'kinship_lifecycle'
  | 'courtship_labor';

export type InvestitureStance = 'Clerical Investiture' | 'Free Investiture';
export type TithePolicy = 'Standard Church Tithe' | 'Heavy Crown Tithe' | 'Monastic Tax Exempt';

export interface SacredRelic {
  id: string;
  name: string;
  originReligionId: string;
  originReligionName: string;
  originActorId?: string;
  originSiteId?: string;
  tier: 'Minor' | 'Major' | 'Apex';
  holderBurgId: string;
  holderRealmId?: string;
  createdYear: number;
  lastCapturedYear?: number;
  description: string;
  pietyBonus: number;
  pilgrimagePullBonus: number;
  pilgrimGoldBase?: number;
  isStolen?: boolean;
}

export interface PilgrimageRoute {
  id: string;
  fromRealmId: string;
  fromBurgId: string;
  toBurgId: string;
  religionId: string;
  pilgrimIntensity: number; // 1-100
  tradeSurgeGold: number;
  activeSeason: 'Spring' | 'Summer' | 'Autumn' | 'Winter';
}

export interface SacredOrder {
  id: string;
  name: string;
  religionId: string;
  religionName: string;
  headquartersBurgId: string;
  mercenaryCompanyId: string;
  foundedYear: number;
  grandMasterName: string;
  zealBonus: number;
  strength: number;
}

export interface ProceduralReligionSpec {
  id: string;
  theismId: string;
  domainId: string;
  clergyId: string;
  doctrineId: string;
  tenetIds: string[];      // 3-5 across Martial, Justice, Economy/Labor, Kinship/Courtship, Ritual
  ritualIds: string[];     // 1-3 active liturgical/festive/purification rites
  canonFormId: string;
  tabooIds: string[];      // 2-4 ideological tripwires across anthropological domains
  foundingCultureId?: string;
  holySeason?: 'Spring' | 'Summer' | 'Autumn' | 'Winter';
  centerBurgId?: string;   // Holy Seat / Mother Sanctuary on the map
  holySiteBurgIds?: string[];
  headCharacterId?: string;
  customName?: string;
  customSymbol?: string;
  customColor?: string;
  customDeity?: string;
  customSacredMyth?: string;
  originType?: 'founded' | 'reformed' | 'schismatic' | 'syncretic';
  parentReligionId?: string;
  reformationYear?: number;
  pilgrimageRiteChosen?: string;
  sacredTextChosen?: string;
}

export interface ReligionMechanics {
  // War & Geopolitics
  warDesireMult?: number;
  allowsHolyReclamation?: boolean;
  allowsCaptiveRaids?: boolean;
  allowsLiberationCB?: boolean;
  battleZealBonus?: number;
  siegeDefenseBonus?: number;

  // Tolerance, Schism & Justice
  syncretismLevel?: number;          // 0 = Rigid, 1 = Tolerant, 2 = Pluralist
  heresyRateMult?: number;
  heresySuppressionBonus?: number;
  investitureTensionBonus?: number;
  corruptionDetectionBonus?: number;
  trialBribeDcBonus?: number;
  sanctuaryProtectionBonus?: number;
  sanctuaryBreachMult?: number;      // Severity multiplier for wardship/seizure crimes (1.0 - 2.5)

  // Economy, Labor, Research & Demographics
  taxIncomeMult?: number;
  tradeIncomeMult?: number;
  carryingCapMult?: number;
  fertilityMult?: number;
  epidemicResistanceBonus?: number;  // -0.25 to +0.25
  clericalShareBonus?: number;
  pietyGainMult?: number;
  techResearchMult?: number;
  pilgrimagePullMult?: number;
  liturgicalGoods?: CommodityType[];
  tabooGoods?: CommodityType[];
  opinionVsOtherFaith?: number;
  unrestOffset?: number;

  // Institutional, Household & Labor Policies
  laborPolicy?: LaborStatusPolicy;
  householdCharter?: HouseholdCharter;
  maxSpouses?: number;
  minKinshipDegrees?: number;        // 1 (close-kin royal) to 4 (strict exogamy)
  unwedCourtshipPolicy?: CourtshipLawPolicy;
  hearthVowPolicy?: CourtshipLawPolicy;
  companionshipPolicy?: CompanionshipPolicy;
  unwedLineagePolicy?: UnwedLineagePolicy;
  allowsSecondaryConsorts?: boolean;
  clericalCelibacy?: boolean;
  allowVotiveStewardOffice?: boolean;
  femaleClergyAllowed?: boolean;
  femaleCommandersAllowed?: boolean;
}

export interface CompiledReligionProfile {
  id: string;
  name: string;
  theismName: string;
  domainName: string;
  sanctuaryNoun: string;
  pluralSanctuary: string;
  clergyTitle: string;
  clergyPlural: string;
  headTitle: string;
  sacredText: string;
  trialHeading: string;
  sealNoun: string;
  pilgrimageRite: string;
  holySeason: 'Spring' | 'Summer' | 'Autumn' | 'Winter';
  centerBurgId?: string;
  ritualIds: string[];
  ritualLabels: string[];
  tabooIds: string[];
  tabooLabels: string[];
  tabooCrimes: string[];

  // Numeric Mechanics
  warDesireMult: number;
  allowsHolyReclamation: boolean;
  allowsCaptiveRaids: boolean;
  allowsLiberationCB: boolean;
  battleZealBonus: number;
  siegeDefenseBonus: number;
  syncretismLevel: number;
  heresyRateMult: number;
  heresySuppressionBonus: number;
  investitureTensionBonus: number;
  corruptionDetectionBonus: number;
  trialBribeDcBonus: number;
  sanctuaryProtectionBonus: number;
  sanctuaryBreachMult: number;
  taxIncomeMult: number;
  tradeIncomeMult: number;
  carryingCapMult: number;
  fertilityMult: number;
  epidemicResistanceBonus: number;
  clericalShareBonus: number;
  pietyGainMult: number;
  techResearchMult: number;
  pilgrimagePullMult: number;
  liturgicalGoods: CommodityType[];
  tabooGoods: CommodityType[];
  opinionVsOtherFaith: number;
  unrestOffset: number;

  // Institutional Policies
  laborPolicy: LaborStatusPolicy;
  householdCharter: HouseholdCharter;
  maxSpouses: number;
  minKinshipDegrees: number;
  unwedCourtshipPolicy: CourtshipLawPolicy;
  hearthVowPolicy: CourtshipLawPolicy;
  companionshipPolicy: CompanionshipPolicy;
  unwedLineagePolicy: UnwedLineagePolicy;
  allowsSecondaryConsorts: boolean;
  clericalCelibacy: boolean;
  allowVotiveStewardOffice: boolean;
  femaleClergyAllowed: boolean;
  femaleCommandersAllowed: boolean;
}

/**
 * Optional hook populated later when the Culture Engine is attached.
 * Allows ReligionEngine to compile and run standalone without Culture dependencies.
 */
export interface CultureLawOverrides {
  cultureName?: string;
  preferredLaborPolicy?: LaborStatusPolicy;
  preferredHouseholdCharter?: HouseholdCharter;
  preferredUnwedCourtshipPolicy?: CourtshipLawPolicy;
  allowsRansomCourtship?: boolean;
  allowsFreeCityAsylum?: boolean;
}

export interface EffectiveReligiousSocialLaws {
  laborPolicy: LaborStatusPolicy;
  householdCharter: HouseholdCharter;
  unwedCourtshipPolicy: CourtshipLawPolicy;
  hearthVowPolicy: CourtshipLawPolicy;
  companionshipPolicy: CompanionshipPolicy;
  unwedLineagePolicy: UnwedLineagePolicy;
  culturalReligiousFriction: number;
  frictionReasons: string[];
}

// ============================================================================
// FULL PROCEDURAL RELIGION ENGINE BLUEPRINT (vNext)
// Durkheim (SacredBoundary) + Ninian Smart (7 Dimensions) + Molloy (Affect)
// ============================================================================

export type SacredBoundaryTargetType =
  | 'ENTITY'
  | 'PLACE'
  | 'TIME'
  | 'GOOD'
  | 'ACTION'
  | 'TEXT'
  | 'LINEAGE';

export type SacredBoundaryStatus = 'REVERED' | 'FORBIDDEN' | 'INITIATED_ONLY';
export type SacredBoundaryOrigin = 'PRIMORDIAL' | 'HISTORICAL_EVENT';

export interface SacredBoundary {
  id: string;
  targetType: SacredBoundaryTargetType;
  targetId: string;
  label?: string;
  status: SacredBoundaryStatus;
  origin: SacredBoundaryOrigin;
  intensity: number; // 0.0..1.0
}

export type CentralMythMotif =
  | 'ORIGIN'
  | 'CRISIS'
  | 'VICTORY'
  | 'MARTYRDOM'
  | 'FOUNDATION'
  | 'BETRAYAL';

export interface CentralMyth {
  id: string;
  sourceEventId?: string | null;
  motif: CentralMythMotif;
  yearRecorded: number;
  actors: string[];
  places: string[];
  summaryKey: string;
  summaryText: string;
}

export type CalendarRiteKind = 'FESTIVAL' | 'FAST' | 'SUSPENDED_CONFLICT';

export interface CalendarRite {
  month: number; // 1..12
  kind: CalendarRiteKind;
  name: string;
  targetGoodId?: string;
  cohesionDelta: number;
}

export type UltimateTension =
  | 'ORDER_ENTROPY'
  | 'PURITY_CORRUPTION'
  | 'TRANSIENCE_CONTINUITY'
  | 'DEBT_RELEASE'
  | 'IGNORANCE_INSIGHT';

export type PenaltyMode = 'RESTITUTION' | 'PENANCE' | 'EXCLUSION' | 'ELIMINATION';
export type BurialMode = 'PYRE' | 'EARTH' | 'WATER' | 'SKY';
export type MembershipRule = 'LINEAGE' | 'INITIATION' | 'TERRITORIAL';
export type MinorityPolicy = 'EQUAL' | 'TAXED_PROTECTED' | 'FORCED_CONVERSION' | 'EXPULSION';

export type AffectiveEmotion =
  | 'AWE_DREAD'
  | 'GUILT_PENANCE'
  | 'ECSTATIC_FERVOR'
  | 'SERENE_DETACHMENT'
  | 'COMMUNAL_GRIEF'
  | 'DEFIANT_MARTYRDOM';

export interface DomainEntityDef {
  name: string;
  domain: string;
}

export interface BeliefGenomeVector {
  theismArity: number;        // normalized 0..1 (raw/8)
  coherenceRigidity: number;  // 0..1
  exclusivity: number;        // 0..1
  coercionAxis: number;       // 0..1
  hierarchy: number;          // 0..1
  clericalAutonomy: number;   // 0..1
  literacyGate: number;       // 0..1
  materialInvestment: number; // 0..1
  corruptionLevel: number;    // 0..1
}

export interface BeliefSystem {
  id: string;
  name: string;
  parentSystemId?: string | null;
  linguisticRootId: string;
  isNonTheisticCivic?: boolean;

  // Smart 1–3: Para-Historical Core (Slow-Drifting)
  doctrine: {
    theismArity: number; // 0=non-theistic, 1=monist, 2=dualist, 3..8=pantheon
    domainEntities: DomainEntityDef[];
    ultimateTension: UltimateTension;
    coherenceRigidity: number; // 0..1
    exclusivity: number;       // 0..1
  };
  centralMyths: CentralMyth[];
  ethics: {
    virtueActions: string[];
    tabooActions: string[];
    penaltyMode: PenaltyMode;
    coercionAxis: number; // 0=refuge/pacifist .. 1=militant/coercive
    burialMode: BurialMode;
    clericalMarriage: boolean;
  };

  // Smart 4–7: Historical Expression (Fast-Drifting)
  ritual: {
    calendarRites: CalendarRite[];
    initiationAge: number;
    participationWeight: number; // 0..1
  };
  experiential: {
    affectivePalette: Partial<Record<AffectiveEmotion, number>>;
  };
  institutional: {
    hierarchy: number;        // 0=local/oral .. 1=single apex office
    clericalAutonomy: number; // 0=crown-controlled .. 1=tax-exempt estate
    literacyGate: number;     // 0=vernacular .. 1=restricted sacred script
    membershipRule: MembershipRule;
    successionLaw: string;    // reuses Folio XIV succession terminology
    apexActorId?: string | null;
    rivalApexActorId?: string | null;
    treasuryGold: number;     // reuses Folio II style treasury tracking
    corruptionLevel: number;  // 0..1
    sacredOrderId?: string | null;
  };
  material: {
    sacredLanguageId: string;
    materialInvestment: number; // 0=aniconic/portable .. 1=monumental
    sanctifiedGoods: string[];
    forbiddenGoods: string[];
    emblemToken: string;
    colorPalette: string;
  };

  // Live Runtime State
  sacredBoundaries: SacredBoundary[];
  holySiteIds: string[];
  patronRealmIds: string[];
  followerBurgsCount: number;
  zealTension: number; // 0..100
  cohesion: number;    // 0..100 (Durkheim moral community strength)
  internalStrain: number; // 0..1 computed from baselineCoreSnapshot diff
  baselineCoreSnapshot: BeliefGenomeVector;
  lastDriftSummary?: string;
}

export interface VeneratedFigure {
  id: string;
  actorId: string;
  name: string;
  systemId: string;
  systemName: string;
  burgId: string;
  burgName: string;
  yearCanonized: number;
  sanctityScore: number;
  reason: string;
  relicId?: string;
}

export interface EcumenicalSynodRecord {
  id: string;
  year: number;
  systemId: string;
  systemName: string;
  seatBurgName: string;
  axisProposed: string;
  direction: string;
  passed: boolean;
  ayes: number;
  nays: number;
  summary: string;
}

export interface NuminousEventRecord {
  id: string;
  year: number;
  kind: 'conversion' | 'prophetic_warning' | 'ecstatic_revival' | 'secret_skepticism' | 'relic_transfer';
  actorId?: string;
  actorName?: string;
  systemId: string;
  systemName: string;
  burgName?: string;
  summary: string;
}

