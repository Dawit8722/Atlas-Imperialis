import type { CommodityType, EconomyState, FoodSecurityState } from './economy';
import type {
  CanonicalLedgerEntry,
  CausalEdgeRecord,
  CharacterDispositionState,
  DepthFlags,
  FactionProgram,
  RealmInstitutionalMemory,
  RippleObligation,
  SettlementLaborAndNeedState,
  ShadowDisagreementRecord,
} from './depth';
import type { SiegeState, ActiveWar, Regiment, Army, BattleTactic, RecentBattleMarker, WarBattleRecord, NavalFleet, ShipClass } from './warfare';
import type { HeraldryConfig } from '../engine/heraldry';
import type { CompendiumBookConfig, CompendiumPlate } from './compendium';
import type {
  BeliefSystem,
  EcumenicalSynodRecord,
  MinorityPolicy,
  NuminousEventRecord,
  ProceduralReligionSpec,
  VeneratedFigure,
} from './religion';
import type { CultureNamingPool, ProceduralCultureSpec } from './culture';

export * from './religion';
export * from './culture';
export type TerrainAffinity = 'coastal' | 'mountain' | 'forest' | 'arid' | 'steppe' | 'temperate';

export interface CoatOfArmsData {
  symbol: string;
  bg: string;
  fg: string;
  config?: HeraldryConfig;
  blazon?: string;
}


export type MapMode =
  | 'political'
  | 'geographic'
  | 'economic'
  | 'cultural'
  | 'religious'
  | 'diplomatic'
  | 'population';

export type LoreCategory =
  | 'Kingdoms & Empires'
  | 'Dynasties & Dramatis Personae'
  | 'Settlements & Citadels'
  | 'The High Sagas & Epics'
  | 'Cultures & Peoples'
  | 'Religions & Pantheons'
  | 'Geography & Landmarks'
  | 'Chronicles & Historical Eras';

export interface LoreEntity {
  id: string;
  category: LoreCategory;
  name: string;
  summary: string;
  body_markdown: string;
  stateId?: string;
  burgId?: string;
  characterId?: string;
  tags?: string[];
  chapterOrder?: number;
  isLocked?: boolean;
  isSecret?: boolean;
  epigraph?: string;
  plates?: CompendiumPlate[];
  linkedIds?: string[];
}

export type TraitCategory =
  | 'personality'
  | 'education'
  | 'congenital'
  | 'physical'
  | 'health'
  | 'commander'
  | 'lifestyle'
  | 'fame'
  | 'status';

export interface CharacterTrait {
  id: string;
  name: string;
  description: string;
  category: TraitCategory;
  oppositeId?: string;
  tier?: number;
  diplomacyMod: number;
  martialMod: number;
  stewardshipMod: number;
  intrigueMod: number;
  learningMod: number;
  prowessMod?: number;
  dreadMod?: number;
  aiHonor?: number;
  aiGreed?: number;
  aiRationality?: number;
  aiZeal?: number;
  aiVengefulness?: number;
}

export type CourtRole =
  | 'Monarch'
  | 'Consort'
  | 'Crown Heir'
  | 'Heir'
  | 'Child'
  | 'Cadet Prince'
  | 'Cadet Princess'
  | 'Noble Scion'
  | 'Court Noble'
  | 'Legitimated Bastard'
  | 'Disinherited Bastard'
  | 'Dowager Regent'
  | 'Royal Uncle'
  | 'Chancellor'
  | 'Marshal'
  | 'Steward'
  | 'Spymaster'
  | 'Court Chaplain'
  | 'Grand Admiral'
  | 'Master of the Mint'
  | 'High Archivist'
  | 'Lord Constable'
  | 'Caravan Warden'
  | 'Grand Inquisitor'
  | 'High Almoner'
  | 'Keeper of Rites'
  | 'Court Champion'
  | 'Court Physician'
  | 'Court Antiquarian'
  | 'Grand Equerry'
  | 'Royal Cupbearer'
  | 'High Inquisitor'
  | 'Court Jester'
  | 'Vassal Duke'
  | 'Vassal Count'
  | 'Vassal Baron'
  | 'Lord Mayor'
  | 'Merchant Guildmaster'
  | 'Guildmaster'
  | 'Portmaster'
  | 'Vassal Consort'
  | 'Vassal Heir'
  | 'Dungeon Prisoner'
  | 'Exiled Claimant'
  | 'Master Artisan'
  | 'Peasant Folk Hero'
  | 'Captain of the Guard'
  | 'Hedge Knight'
  | 'Smuggler King'
  | 'Village Bailiff'
  | 'Yeoman Miller'
  | 'Village Herbalist'
  | 'Wandering Bard'
  | 'Rebel Leader';

export type TitleTier = 'Emperor' | 'King' | 'Duke' | 'Count' | 'Baron' | 'Mayor' | 'Commoner';

export type AIArchetype =
  | 'Honorable Paragon'
  | 'Ruthless Schemer'
  | 'Craven Sycophant'
  | 'Religious Zealot'
  | 'Hedonistic Tyrant'
  | 'Scholarly Hermit'
  | 'Warmonger Vanguard'
  | 'Gluttonous Usurper'
  | 'Vengeful Bastard'
  | 'Benevolent Builder'
  | 'Tragic Romantic';

export interface CharacterHook {
  targetId: string;
  targetName: string;
  holderId?: string;
  holderName?: string;
  type: 'Strong' | 'Weak';
  reason: string;
}

export interface V17Secret {
  secretType: string;
  targetId: string;
  holderId: string;
  lethality: number;
}

export interface Character {
  id: string;
  name: string;
  houseName: string;
  houseMotto: string;
  title: string;
  role: CourtRole;
  gender: 'male' | 'female';
  age: number;
  birthYear?: number;
  deathYear?: number;
  causeOfDeath?: string;
  deathCategory?: DeathCategory;
  investitureYear?: number;
  marriageYear?: number;
  marriageType?: 'Patrilineal' | 'Matrilineal' | 'Royal Union' | 'Consanguineous';
  isAlive: boolean;
  realmId: string;
  countyId?: string;

  // The 5 Sovereign Skills + Prowess
  baseDiplomacy: number;
  baseMartial: number;
  baseStewardship: number;
  baseIntrigue: number;
  baseLearning: number;
  baseProwess: number;

  // Character Trait Arrays
  personalityTraits: string[];
  educationTrait?: string;
  congenitalTraits: string[];
  physicalHealthTraits: string[];
  commanderTraits: string[];
  lifestyleTraits: string[];
  statusTrait?: string;
  battlesFought?: number;
  battlesWon?: number;
  battleExperience?: number;
  riverBattlesWon?: number;
  siegesWon?: number;
  cavalryWins?: number;
  encounteredEnemyRealms?: string[];
  warTraitEvents?: string[];
  // Childhood Growth, Evolution, Fosterage & Apprenticeship (traits lock at age 21)
  traitsLockedAt21?: boolean;
  comingOfAgeCompleted?: boolean;
  childhoodFocus?: 'diplomacy' | 'martial' | 'stewardship' | 'intrigue' | 'learning';
  fosterRealmId?: string;
  apprenticeshipType?: 'Squire & Knighthood' | 'Stewardship Guild' | 'Chancery Clerk' | 'Scholastic Abbey' | 'Shadowcraft';
  apprenticeshipMasterId?: string;
  lockedFromAutoSim?: boolean;

  // Psychological & Political Drivers
  aiArchetype: AIArchetype;
  personalityWeights?: {
    ambition: number;
    ruthlessness: number;
    piety: number;
    thrift: number;
    archetypeLabel: 'Thrifty Builder' | 'Ruthless Tyrant' | 'Zealous Reformer' | 'Reckless Conqueror' | 'Balanced Sovereign';
  };
  stress: number;
  stressLevel: 0 | 1 | 2 | 3;
  stressCopingMechanism?: string;
  dread: number;
  prestige: number;
  piety: number;

  // Story & Character Persona
  ambition: string;
  tragicFlaw: string;
  darkSecret: string;
  sacredOath: string;
  dispositionState?: CharacterDispositionState;
  secretAffordanceKind?: string;

  // Secrets & Blackmail Hooks
  knownSecrets: string[];
  hooksHeld: CharacterHook[];
  hooksOnMe: CharacterHook[];
  hooks?: CharacterHook[];

  // Narrative Relationships
  opinions: Record<string, number>;
  spouseId?: string;
  heirId?: string;
  liegeId?: string;
  rivalId?: string;
  friendId?: string;
  loverId?: string;
  bastardIds?: string[];

  // Active Narrative Scheme
  activeScheme?: {
    type: string;
    targetId: string;
    targetName: string;
    motive: string;
    progress: number;
    startedYear?: number;
    isCovert?: boolean;
    coConspiratorIds?: string[];
    secretLeveraged?: string;
  };
  lastMurderPlotYear?: number;
  lastIntrigueSchemeYear?: number;
  spyNetworkStrength?: number; // 0 to 100
  infiltratedRealmIds?: string[];
  counterEspionageActive?: boolean;
  knownCharacterSecrets?: KnownCharacterSecret[];

  coatOfArms?: CoatOfArmsData;
  isNobleHouse?: boolean;
  hasPersonalBanner?: boolean;
  customHeraldry?: boolean;
  isCadetFounder?: boolean;
  cadetParentHouse?: string;
  bannerBestowedById?: string;
  bannerBestowedByName?: string;
  bannerBestowedYear?: number;

  // ==========================================
  // GRAND STRATEGY V17 LIVING ARCHITECTURE
  // ==========================================
  provinceId?: string;
  isTraveling?: boolean;
  travelDestProvinceId?: string;
  travelMonthsLeft?: number;
  travelPurpose?: string;
  homeProvinceId?: string;

  claims?: Claim[];
  organicGravitas?: OrganicGravitas;
  courtPosition?: CourtPosition;
  psychState?: PsychologicalState;
  
  loyalty?: number;
  ambitionScore?: number;
  fiscalStance?: 'Austerity' | 'Balanced' | 'Lavish';
  treasuryCap?: number;
  autoReinvestSurplus?: boolean;
  paranoia?: number;
  contentment?: number;
  menAtArms?: number;
  treasury?: number;

  isExcommunicated?: boolean;
  isImprisoned?: boolean;
  isBanished?: boolean;
  isMonk?: boolean;
  isPenalConscript?: boolean;
  isTransientTrialActor?: boolean;
  homeBurgId?: string;
  judicialStigmas?: string[];
  recentlyInherited?: boolean;
  monthsSinceInheritance?: number;

  vassalIds?: string[];
  regentId?: string;
  regencyReason?: 'Minority' | 'Incapacitated' | 'Royal Captivity' | 'Nervous Collapse' | 'Personal Union Viceroy';
  guardianId?: string;

  crimes?: CrimeRecord[];
  grudges?: OpinionMod[];
  v17Traits?: string[];

  // Genetics, Lust & Lineage
  monthsPregnant?: number;
  pregnantBy?: string;
  conceivedInWedlockWith?: string;
  postpartumCooldownMonths?: number;
  consecutivePregnancyLosses?: number;
  hasAppearedInChronicle?: boolean;
  isLandedOrTitled?: boolean;
  trueLoveId?: string;
  netLibidoPressure?: number;
  motherId?: string;
  realFatherId?: string;
  knownFatherId?: string;
  children?: string[];
  v17SecretsHeld?: V17Secret[];

  // Feudal Demesne & Title Tier
  titleTier?: TitleTier;
  demesneLimit?: number;
  heldHoldingIds?: string[];
  overextensionPenalty?: number;

  // Sovereign Lifestyle Skill Trees & Ambitions
  lifestylePerks?: string[];
  lifestyleXp?: number;
  lifestyleFocus?: 'Martial' | 'Stewardship' | 'Intrigue' | 'Diplomacy' | 'Learning';
  lastLifestyleFocusYear?: number;
  lastPerkUnlockYear?: number;
  activeAmbition?: string;
  completedAmbitions?: string[];

  // Narrative Personality, Moods, Memories, Skill Passions & Epithets
  epithet?: string;
  obituaryFacts?: {
    year: number;
    causeOfDeath: string;
    reignYears: number;
    warsFought: number;
    battlesWon: number;
    majorDeeds: string[];
    summary: string;
  };
  activeThoughts?: MoodThought[];
  memories?: CharacterMemory[];
  skillPassions?: Partial<Record<SkillPassionKey, SkillPassionTier>>;
  lastInspirationYear?: number;
  inspirationDiscountPct?: number;
  lastLoanMonth?: number;
  stressCooldownUntilYear?: number;
  extraditionDemandedFromRealms?: Record<string, number>;
  formerSpouseIds?: string[];
  darkSecretRevealed?: boolean;
  formerTitle?: string;
  oathbreakerUntilYear?: number;
  trucebreakerUntilYear?: number;
  religionId?: string;
  realmReligionId?: string;
  cultureId?: string;
  realmCultureId?: string;
  captorId?: string;
  hostageAtRealmId?: string;
  hostageUntilYear?: number;
  excommunicatedYear?: number;
  travellingToBurgId?: string;
  travelReturnYear?: number;
  wardMentorId?: string;
  lifestyleState?: CharacterLifestyleState;
  devotion?: number; // 0..1
  affectiveState?: string;
  sanctityScore?: number;
  clericalOfficeId?: string;
  isOnPilgrimage?: boolean;
  pilgrimageReturnYear?: number;
  famineReliefActions?: number;
  /** Perf: year this deceased character's runtime state was compacted. Genealogy, traits & heraldry survive. */
  compactedAtYear?: number;
}

export type SkillPassionKey =
  | 'diplomacy'
  | 'martial'
  | 'stewardship'
  | 'intrigue'
  | 'learning'
  | 'prowess';

export type SkillPassionTier = 1 | 2;

export interface MoodThought {
  id: string;
  label: string;
  source: string;
  stressDelta: number;
  tone: 'positive' | 'negative' | 'mixed';
  category: 'Rank' | 'Market' | 'Health' | 'War' | 'Court' | 'Passion';
}

export interface OpinionFactor {
  label: string;
  value: number;
}

export interface CharacterMemory {
  id: string;
  year: number;
  type: 'joy' | 'grief' | 'vendetta' | 'pride' | 'trauma';
  label: string;
  detail: string;
  otherCharacterId?: string;
  otherCharacterName?: string;
  opinionDelta?: number;
}

export type SettlementType =
  | 'Capital Citadel'
  | 'Royal Metropolis'
  | 'Trade Port'
  | 'Market Town'
  | 'Farming Village'
  | 'Fishing Port'
  | 'Mountain Hamlet'
  | 'Border Fortress'
  | 'Ancient Sanctuary';

export type SettlementTier = 'citadel' | 'metropolis' | 'port' | 'town' | 'village' | 'hamlet';

export type CityMapStylePreset =
  | 'vellum'
  | 'watercolor'
  | 'copperplate'
  | 'sepia'
  | 'blueprint';

export interface CustomCityBuilding {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  angle: number;
  kind: 'townhouse' | 'living_quarters' | 'hall' | 'tower' | 'warehouse';
}

export interface CustomCityPin {
  id: string;
  x: number;
  y: number;
  label: string;
  kind: 'landmark' | 'tavern' | 'shrine' | 'dock' | 'park';
}

export interface CityPlanConfig {
  stylePreset?: CityMapStylePreset;
  layoutSeedOffset?: number;
  densityScale?: number;
  organicity?: number;
  riverWidthScale?: number;
  wallStyleOverride?: 'auto' | 'open' | 'palisade' | 'stone' | 'star';
  showDistrictNames?: boolean;
  showStreetLabels?: boolean;
  showWaterworks?: boolean;
  showCartouche?: boolean;
  showFoliage?: boolean;
  customGroves?: Array<{ x: number; y: number; r: number }>;
  customPlazas?: Array<{ x: number; y: number; r: number }>;
  customBuildings?: CustomCityBuilding[];
  customPins?: CustomCityPin[];
}

export interface TavernVenue {
  id: string;
  burgId: string;
  name: string;
  tier: 'alehouse' | 'coaching_inn' | 'guild_hall';
  keeperName: string;
  specialtyDrink: 'Ale & Beer' | 'Wine' | 'Distilled Spirits';
  monthlyRevenue: number;
  rumorTags: string[];
  structuredRumors?: Array<{
    text: string;
    truthValue: number;
    distortionLevel: 'verified' | 'embellished' | 'garbled' | 'fabricated';
    sourceEventId?: string;
    tag?: string;
  }>;
  pinX?: number;
  pinY?: number;
}

export interface Burg {
  id: string;
  name: string;
  x: number;
  y: number;
  population: number;
  stateId: string;
  countyId: string;
  isCapital: boolean;
  type: SettlementType;
  tier?: SettlementTier;
  tradeGood: string;
  culture: string;
  lore: string;
  taverns?: TavernVenue[];
  settlementSite?: 'Estuary Harbor' | 'River Confluence' | 'Mountain Pass' | 'Crossroads' | 'Fertile Basin';
  connectedRouteCount?: number;
  tradeVolume?: number;
  isHolySite?: boolean;

  // Systemic Feudal Fief, Economy & Military
  ownerId?: string;
  rulerTitle?: string;
  developmentLevel?: number;
  treasury?: number; // Physical cash in the municipal vault (closed circuit)
  buildings?: string[];
  exports?: string[];
  imports?: string[];
  importFulfillment?: number;
  garrisonCount?: number;
  garrisonMax?: number;
  garrisonUpkeepGold?: number;
  garrisonUpkeepFood?: number;
  levyPool?: number;
  leviesRaised?: boolean;
  cellIndex?: number;
  tradeConnectivity?: number;

  // Ecological Carrying Capacity & Flow Economy
  carryingCapacity?: number;
  foodSurplus?: number;
  overcrowdingRatio?: number;
  isStarving?: boolean;
  starvingMonths?: number;
  foodSecurity?: FoodSecurityState;
  monthsOfFoodReserves?: number;
  demographics?: BurgDemographics;
  /** WD1: Exact-integer monthly demographic attribution record (births, cause-specific deaths, conservative migration). */
  demographicLedger?: {
    year: number;
    month: number;
    birthsLogistic: number;
    famineDeaths: number;
    plagueDeaths: number;
    warDeaths: number;
    ruinDeaths: number;
    inMigration: number;
    outMigration: number;
  };
  /** Compact ring buffer of recent monthly demographic ledgers (last 12 months). */
  demographicLedgerHistory?: Array<{
    year: number;
    month: number;
    birthsLogistic: number;
    famineDeaths: number;
    plagueDeaths: number;
    warDeaths: number;
    ruinDeaths: number;
    inMigration: number;
    outMigration: number;
  }>;

  // Defined Territorial Area & Municipal Vassals
  vassalIds?: string[];
  cellIndices?: number[];
  areaKm2?: number;
  economicLedger?: BurgEconomicLedger;

  // Socioeconomic Classes & Living Standards
  strata?: Record<string, any>;
  standardOfLiving?: number;
  laborAndNeedState?: SettlementLaborAndNeedState;
  unrest?: number;
  unrestFloor?: number;
  riotCooldownMonths?: number;
  religionId?: string;
  cultureId?: string;
  minorityCulture?: string;
  minorityCultureId?: string;
  minorityReligion?: string;
  minorityReligionId?: string;
  syncreticFolkwayNoted?: boolean;
  culturalGrievanceUnrest?: number;
  assimilationProgress?: number;

  // Geographic Mines & Quarry Concessions
  mines?: BurgMine[];
  mineRoyaltyBonus?: number;
  mineDevBonusYr?: number;

  // Bespoke Settlement Development, Devastation & Glacial Urbanization
  buildingSlots?: Record<string, BurgBuildingSlotState>;
  devastation?: number; // 0 to 100
  postWarRecoveryYears?: number;
  promotionStreakYears?: number;
  decayStreakYears?: number;
  lastConqueredYear?: number;
  pacifiedUntilYear?: number;
  recentConquestCount?: number;
  rebellionCooldownUntilYear?: number;
  lockedFromAutoSim?: boolean;
  coatOfArms?: CoatOfArmsData;
  customHeraldry?: boolean;
  cityPlanConfig?: CityPlanConfig;
  cachedExtractionProfile?: {
    paintRevision: number;
    temp: number;
    elev: number;
    moist: number;
    isTundra: boolean;
    isTaiga: boolean;
    isCold: boolean;
    isRainforest: boolean;
    isDesert: boolean;
    isSavanna: boolean;
    isSteppe: boolean;
    isWetland: boolean;
    isTemperateForest: boolean;
    isForest: boolean;
    isWarm: boolean;
    isMildTemperate: boolean;
    isMountain: boolean;
    isHighland: boolean;
    isCoastal: boolean;
    isRiver: boolean;
  };
  rollingPeakPop10Yr?: number;
  laborScarcityMult?: number;
  hasHeresy?: boolean;
  heresySectName?: string;
  heresyOriginYear?: number;
  heresySpreadPressure?: number;
  dominantSystemId?: string;
  minoritySystemCounts?: Record<string, number>;
  dissidentConventicleId?: string;
  religiousUnrest?: number;
  culturalDriftTargetId?: string;
  culturalDriftProgress?: number;
  reconstructionBoostUntilYear?: number;
  seizedByMercenaryId?: string;
  brigandageThreat?: number;
  culturalExposureByCulture?: Record<string, number>;
  grievancePetitionPending?: {
    type: 'tax_relief' | 'grain_dole' | 'guild_charter' | 'serf_emancipation';
    issuedYear: number;
    monthsWaiting: number;
  };
  adoptedTechIds?: string[];
  innovationProgress?: Record<string, BurgInnovationProgress>;
  lastBlastFurnaceUnrestYear?: number;
  lastBombardBreachYear?: number;
  censorshipUnrestScore?: number;
  constructionQueue?: ConstructionProject[];
  /** Dev-governor: Dev at start of current year; organic growth clamped against it. */
  devGovernorBaseline?: number;
  /** Dev added by player decrees this year (exempt from the organic cap). */
  decreeDevThisYear?: number;
  /** Dev added by completed construction this year (exempt from the organic cap). */
  builtDevThisYear?: number;
}

export type ConstructionProjectKind = 'building' | 'ship' | 'rebuild' | 'grand_project';

export interface ConstructionProject {
  id: string;
  burgId: string;
  kind: ConstructionProjectKind;
  name: string;
  slotId?: string;
  targetLevel?: number;
  category?: 'economic' | 'military' | 'civic' | 'ecclesiastical' | 'maritime' | 'wonder';
  shipClass?: ShipClass;
  shipCount?: number;
  rebuildFraction?: number;
  totalMonths: number;
  monthsRemaining: number;
  progressPct: number; // 0 to 100
  startedYear: number;
  startedMonth: number;
  estimatedEndYear: number;
  totalGoldCost: number;
  devGain?: number;
  carryingCapBonus?: number;
  garrisonBonus?: number;
  unrestDelta?: number;
  isTradeRole?: boolean;
  isWonder?: boolean;
  payerMode?: 'sovereign' | 'personal';
  pausedReason?: string;
  fundedByActorId?: string;
  fundedByRealmId?: string;
}

export interface KnownCharacterSecret {
  targetId: string;
  targetName: string;
  secret: string;
  discoveredYear: number;
  severity: 'Scandal' | 'Crime' | 'High Treason';
  isFabricated?: boolean;
  usedForBlackmail?: boolean;
}

export type MineGrade = 'Surface Seam' | 'Deep Vein' | 'Rich Lode' | 'Imperial Motherlode';

export interface BurgMine {
  id: string;
  name: string;
  commodity: CommodityType;
  grade: MineGrade;
  monthlyOutput: number;
  reservesRemaining: number; // 0 to 100
  yearlyDepletionRate: number;
  inputsRequired: CommodityType[];
  devBonusYr: number;
  royaltyGoldMo: number;
  populationDrawBonus: number;
  minersCount: number;
  hazardLevel: number; // 0 to 1
  exhausted?: boolean;
  lastIncidentYear?: number;
  extractionMethod?:
    | 'Deep Shaft'
    | 'Open Quarry'
    | 'Alluvial Placer'
    | 'Brine Pan'
    | 'Fumarole Pit'
    | 'Tidal Dredge';
  byproductCommodity?: CommodityType;
  byproductOutput?: number;
  discoveredYear?: number;
  specialtyTrait?: string;
}

export interface BurgBuildingSlotState {
  level: number;
  dilapidated?: boolean;
  monthsUnmaintained?: number;
}

export interface BurgDemographics {
  peasantry: number;
  artisans: number;
  clergy: number;
  soldiery: number;
  urbanSharePct: number;
  annualGrowthRatePct: number;
}

export interface BurgEconomicLedger {
  baseTax: number;
  tradeTolls: number;
  totalRevenue: number;
  titheToLiege: number;
  garrisonUpkeep: number;
  civicMaintenance: number;
  adminOverhead: number;
  totalExpenses: number;
  netMonthlyGold: number;
  levyContribution: number;
  foodSurplusMonthly: number;
  // Closed-Loop Money Circuit
  cofferBalance?: number;        // Physical liquid cash held in the municipal vault
  localWageInjection?: number;   // Gold received from garrison pay and court spending
}

export type RouteClassification =
  | 'Imperial Highway'
  | 'Merchant Road'
  | 'Mountain Pass'
  | 'River Barge Route'
  | 'Maritime Sea Lane';

export interface TradeRoute {
  id: string;
  fromBurgId: string;
  toBurgId: string;
  fromBurgName: string;
  toBurgName: string;
  type: RouteClassification;
  pathPoints: Point2D[];
  distanceKm: number;
  trafficVolume: number;
  primaryGood: string;
  isMaritime: boolean;
  isCustom?: boolean;
  blockedUntilMonth?: number;
  blockedMonthsRemaining?: number;
}

export type { SiegeState, ActiveWar, Regiment, Army, FoodSecurityState };
export interface TraderCaravan {
  id: string;
  routeId: string;
  fromBurgId?: string;
  toBurgId?: string;
  fromBurgName: string;
  toBurgName: string;
  commodity: string;
  progress: number;
  speed: number;
  isMaritime: boolean;
  heraldryColor: string;
  direction?: 1 | -1;
  antIndex?: number;
  // Dynamic Flow Economy & Cargo
  cargoUnits?: number;
  cargoValue?: number;
  isLooted?: boolean;
  currentX?: number;
  currentY?: number;
}

export interface TradeHub {
  burgId: string;
  name: string;
  connectedRoutesCount: number;
  totalTradeVolume: number;
  primaryExports: string[];
}

export interface TradeNetwork {
  routes: TradeRoute[];
  caravans: TraderCaravan[];
  tradeHubs: TradeHub[];
  cellTrafficVolume?: Float32Array;
  cellPopulationDensity?: Float32Array;
}

export interface County {
  id: string;
  name: string;
  realmId: string;
  rulerId: string;
  capitalBurgId: string;
  cellIndices: number[];
  development: number;
  tradition: string;
  tier?: 'Duchy' | 'County';
  duchyId?: string;
  duchyName?: string;
  color?: string;
  culture?: string;
  cultureId?: string;
  minorityCulture?: string;
  minorityCultureId?: string;
  religion?: string;
  religionId?: string;
  minorityReligion?: string;
  minorityReligionId?: string;
  baronyBurgIds?: string[];
  coatOfArms?: CoatOfArmsData;
  customHeraldry?: boolean;
  lockedFromAutoSim?: boolean;
  ancientKingdomId?: string;
  ancientKingdomName?: string;
  deJureDuchyId?: string;
  deJureDuchyName?: string;
  lastConqueredYear?: number;
  pacifiedUntilYear?: number;
  recentConquestCount?: number;
}

export type TaxPolicy = 'Low' | 'Normal' | 'High' | 'Extortionate';

export interface RealmBudgetReport {
  domainTax: number;
  vassalTax: number;
  scutageAndAidsIncome?: number;
  customsTariffs: number;
  mintingIncome: number;
  civilListStipend: number;
  armyMaintenance: number;
  castleAndGarrisonUpkeep?: number;
  armsAndSuppliesUpkeep?: number;
  ransomsPaid?: number;
  administrationAndJustice?: number;
  diplomacyAndPatronage?: number;
  religiousPatronage?: number;
  buildingSubsidies: number;
  loanInterest: number;
  tributeIncome?: number;
  tributePaid?: number;
  netBalance: number;
  /** NEW: configured civil-list rate as a percentage, for statement disclosure. */
  civilListRatePct?: number;
  /** T4: Origin of this report ('computed' from settled tick or 'estimated' baseline). */
  provenance?: 'computed' | 'estimated';
  /** T4: Canonical integer-copper snapshot summary (1/100g) verifying exact P&L and cash roll-forward. */
  fiscalSnapshotCu?: {
    openingCashCu: number;
    totalRevenueCu: number;
    totalExpenseCu: number;
    totalTransferCu: number;
    netMonthlyCu: number;
    closingCashCu: number;
    provenance: 'computed' | 'estimated';
    residualBridgeCu?: number;
  };
}

export interface RealmFinancialJournalEntry {
  id: string;
  year: number;
  month: number;
  statementScope: 'Operating' | 'Investing' | 'Financing' | 'Balance Sheet';
  debitAccount: string;
  creditAccount: string;
  amount: number;
  memo: string;
  counterparty?: string;
}

export interface RealmFinancialPeriodSnapshot {
  year: number;
  month: number;
  openingCrownCash: number;
  closingCrownCash: number;
  operatingCashFlow: number;
  investingCashFlow: number;
  financingCashFlow: number;
  netCashChange: number;
  totalRevenue: number;
  totalExpense: number;
  netIncome: number;
  totalAssets: number;
  totalLiabilities: number;
  netEquity: number;
  debtIssued: number;
  debtRepaid: number;
  buildingCapex: number;
  privyTransfer: number;
  /** NEW: explicit ship-charter / maritime spend, if any was booked this cycle. */
  fleetCharterOutflow?: number;
  /** NEW: explicit military recruitment & mercenary capex booked this cycle. */
  militaryCapex?: number;
  /** NEW: currency debasement bullion proceeds booked this cycle. */
  debasementProceeds?: number;
  /** NEW: war plunder, battle booty, and reparations received this cycle. */
  plunderAndIndemnityIncome?: number;
  /** NEW: treaty indemnities and reparations paid this cycle. */
  indemnityPaid?: number;
  /** NEW: negative treasury drift the engine could not attribute to a known flow. */
  unreconciledMovement?: number;
  /** NEW: monarch treasury at cycle open/close, for privy disclosure (P4). */
  privyOpening?: number;
  privyClosing?: number;
}

export interface RealmBudgetState {
  taxPolicy: TaxPolicy;
  armyMaintenanceRate: number;   // 0.50 (peacetime mothball) to 1.00 (full war readiness)
  bankruptcyUntilYear: number;   // > currentYear applies bankruptcy debuffs
  domesticDebtOwed: number;      // Borrowed from internal Merchants/Nobility/BurgMarkets
  lastLoanMonth?: number;
  lastReport: RealmBudgetReport;
  pendingCycleTotals?: {
    domainTax?: number;
    scutageAndAidsIncome?: number;
    customsTariffs?: number;
    mintingIncome?: number;
    ransomsPaid?: number;
    administrationAndJustice?: number;
    diplomacyAndPatronage?: number;
    religiousPatronage?: number;
    buildingSubsidies?: number;
    debtIssued?: number;
    debtRepaid?: number;
    loanInterest?: number;
    privyContribution?: number;
    debasementProceeds?: number;
    fleetCharter?: number;
    militaryCapex?: number;
    plunderAndIndemnityIncome?: number;
    indemnityPaid?: number;
    tributeIncome?: number;
    tributePaid?: number;
  };
  financialJournal?: RealmFinancialJournalEntry[];
  periodHistory?: RealmFinancialPeriodSnapshot[];
}

export interface RealmSovereigntyCharter {
  archetype:
    | 'Alpine Bastion'
    | 'Maritime Thalassocracy'
    | 'Fenland Redoubt'
    | 'Buffer March'
    | 'Chartered Free Port'
    | 'Sacred Sanctuary';
  title: string;
  reason: string;
  guarantorRealmIds: string[];
  defenseBonusPct: number;
  deterrenceScore: number;
  tradeProtected?: boolean;
  sacredSanctuary?: boolean;
}

export type AllianceType =
  | 'Defensive Pact'
  | 'Full Military Alliance'
  | 'Dynastic Marriage Pact'
  | 'Mercantile League';

export interface CouncilActionLogEntry {
  year: number;
  office: string;
  localizedTitle: string;
  councillorId?: string;
  councillorName: string;
  taskLabel: string;
  summary: string;
  domain: 'economy' | 'military' | 'diplomacy' | 'intrigue' | 'religion' | 'civic';
}

export interface Realm {
  id: string;
  name: string;
  color: string;
  rulerId: string;
  capitalBurgId: string;
  culture: string;
  cultureId?: string;
  religion: string;
  religionId?: string;
  successionLaw?: SuccessionLaw;
  bondedLaborPool?: number;
  unrestPenalty?: number;
  government: string;
  societyType?: string;
  foundingLegend: string;
  countyIds: string[];
  continentId?: number;
  lore?: string;
  heraldry: CoatOfArmsData;
  coatOfArms?: CoatOfArmsData;
  customHeraldry?: boolean;
  sovereigntyCharter?: RealmSovereigntyCharter;
  alliedRealmIds?: string[];
  allianceTypesByRealm?: Record<string, AllianceType>;
  enemyRealmIds?: string[];
  tradePactRealmIds?: string[];
  embargoedRealmIds?: string[];
  diplomaticRelations?: Record<string, number>;
  truceUntilYearByRealm?: Record<string, number>;
  lastDebasementYear?: number;
  oathbreakerUntilYear?: number;
  trucebreakerUntilYear?: number;
  foundedBySecession?: boolean;
  elevatedTierCount?: number;
  preferredBattleTactic?: BattleTactic;
  councilTasks?: Partial<Record<string, string>>;
  councilLog?: CouncilActionLogEntry[];
  archivedCouncilLogsByYear?: Record<number, number>;
  lastCouncilYear?: number;
  treasury?: number;             // Crown Fisc (EU4 State Purse)
  budget?: RealmBudgetState;
  tyranny?: number;              // 0-100 Crown judicial tyranny (Noble revolts escalate at >= 65)
  interdictUntilYear?: number;   // Ecclesiastical interdict when Monarch exposed for severe/church crimes
  lockedFromAutoSim?: boolean;
  lastFrontierCharterYear?: number;
  lastBillProposalYear?: number;
  lastWarDeclaredYear?: number;
  lastSecessionYear?: number;
  lastCivilWarYear?: number;
  warExhaustion?: number;                  // 0-100 persistent realm war fatigue
  lastConqueredYear?: number;              // Most recent year territory/throne was conquered
  recentlyConqueredUntilYear?: number;     // Window during which reconquest triggers double-conquest penalties
  recentConquestCount?: number;            // Cumulative recent conquest upheaval count
  pacificationPenaltyUntilYear?: number;   // Conqueror fiscal pacification burden window
  pacificationPenaltyRate?: number;        // Ongoing monthly Crown Fisc pacification burden
  overextensionScore?: number;             // Dynamic aggregate conquest overextension
  realmLaws?: RealmLaws;                   // Randomized per-realm laws tailored to government type
  lastNaturalEventYear?: number;           // Throttle natural event frequency per realm
  lastNaturalEventMonth?: number;
  suzerainRealmId?: string;
  /** @deprecated Legacy save compatibility only; duration is driven dynamically by war score and tyranny. */
  tributaryUntilYear?: number;
  tributaryRatePct?: number;
  tributaryRate?: number;
  tributeStartedYear?: number;
  /** 0-100 dynamic grip of the tributary yoke; breaks naturally when it falls to 0. */
  tributaryBondageScore?: number;
  /** 0-100 victory war score at subjugation; stronger defeats anchor bondage longer. */
  tributaryWarScoreAtSubjugation?: number;
  /** 0-100 resentment accumulated from suzerain tyranny, harsh extraction, and unrest. */
  tributaryTyrannyPressure?: number;
  personalUnionWithRealmId?: string;
  regentId?: string;
  tradePrivilegeToRealmId?: string;
  tradePrivilegeRate?: number;
  tradePrivilegeUntilYear?: number;
  clericalDossier?: ClericalDossier;
  lastBorderRaidYear?: number;
  lastCataclysmYear?: number;
  governmentType?: 'Feudal Monarchy' | 'Merchant Republic' | 'Theocracy' | 'Elective Crown';
  elevationPetition?: RealmElevationPetition;
  beliefSystemId?: string;
  minorityPolicy?: MinorityPolicy;
  sanctionDeadlineYear?: number;
  isExcluded?: boolean;
  activeSacredLaws?: string[];
}

export interface RealmElevationPetition {
  targetTier: 'Duke' | 'King';
  targetTitleId: string;
  targetTitleName: string;
  proposedRealmName: string;
  petitionerRulerId: string;
  startedYear: number;
  requiredYears: number;
  progressYears: number;
  upkeepPaidTotal: number;
  interruptedCount: number;
  lastTickYear: number;
}

export interface CultureLanguageInteraction {
  targetCultureId: string;
  targetCultureName: string;
  targetFamily: string;
  relation: 'superstrate' | 'substrate' | 'adstrate' | 'liturgical';
  loanPrefixes?: string[];
  loanSuffixes?: string[];
  note: string;
}

export interface Culture {
  id: string;
  name: string;
  ethos: string;
  heritage: string;
  folklore: string;
  languageGroup: string;
  linguisticFamily?: string;
  dialectSignature?: string;
  languageInteractions?: CultureLanguageInteraction[];
  martialTradition?: string;
  architectureStyle?: string;
  customs?: string[];
  color: string;
  burgPrefixes?: string[];
  burgSuffixes?: string[];
  namingPool?: CultureNamingPool;
  proceduralSpec?: ProceduralCultureSpec;
}

export interface Religion {
  id: string;
  name: string;
  deity: string;
  doctrine: string;
  sacredMyth: string;
  holySiteBurgId: string;
  centerBurgId?: string;
  symbol: string;
  color: string;
  theologyFamily?: string;
  clergyTitle?: string;
  sanctuaryNoun?: string;
  sacredText?: string;
  pilgrimageRite?: string;
  tenets?: string[];
  zealousness?: number;
  zealTension?: number;
  followerBurgsCount?: number;
  proceduralSpec?: ProceduralReligionSpec;
  beliefSystem?: BeliefSystem;
}

export type BiomeType =
  | 'Deep Ocean'
  | 'Shallow Sea'
  | 'Glacial Tundra'
  | 'Boreal Taiga'
  | 'Temperate Forest'
  | 'Steppe Grassland'
  | 'Arid Savanna'
  | 'Scorched Desert'
  | 'Tropical Rainforest'
  | 'Misty Wetland';

export interface Point2D {
  x: number;
  y: number;
}

export interface River {
  id: string;
  name: string;
  points: [number, number][];
  width?: number;
}

export type WaterBodyKind = 'ocean' | 'sea' | 'bay' | 'strait' | 'lake' | 'river';

export interface WaterBodyLabel {
  id: string;
  name: string;
  kind: WaterBodyKind;
  x: number;
  y: number;
  /** Optional label rotation in radians, normalized to [-PI/2, PI/2] for readable orientation. */
  angle?: number;
  /** Approximate cell count or hydraulic weight used for visual hierarchy and zoom visibility. */
  areaCells: number;
  /** Dominant nearby culture used to name this water body. */
  culture?: string;
}

export interface WorldCell {
  index: number;
  x: number;
  y: number;
  polygon: Point2D[];
  elevation: number;
  temperature: number;
  moisture: number;
  biome: BiomeType;
  realmId?: string;
  countyId?: string;
  provinceId?: string;
  burgId?: string;
  continentId?: number;
  isCoast: boolean;
  isRiver: boolean;
  isLake?: boolean;
  isOcean?: boolean;
  isEndorheicSea?: boolean;
  lakeElevation?: number;
  lakeDepth?: number;
  riverFlow?: number;
  reliefType?: 'mountain' | 'hill' | 'forest' | 'tree' | 'plain' | 'plateau' | 'swamp' | null;
  shadedRelief?: number;
  populationDensity?: number;
  trafficVolume?: number;
  isManualForest?: boolean;
  ancientKingdomId?: string;
  deJureDuchyId?: string;
  cultureId?: string;
  minorityCultureId?: string;
  religionId?: string;
  minorityReligionId?: string;
}

export interface SagaStory {
  id: string;
  title: string;
  year: number;
  genre:
    | 'Tragedy'
    | 'Betrayal'
    | 'Succession Crisis'
    | 'Dynastic Feud'
    | 'Forbidden Love'
    | 'Religious Inquisitor'
    | 'Bastard\'s Revenge'
    | 'Heroic Defense'
    | 'Blackmail & Intrigue';
  protagonistId: string;
  antagonistId?: string;
  locationBurgId?: string;
  realmId?: string;
  premise: string;
  fullProse: string;
  dialogueSnippet: string;
  consequences: string;
}

export interface WarChronicleChapter {
  id?: string;
  year: number;
  title: string;
  summary: string;
}

export interface WarChronicleData {
  warId: string;
  warTitle: string;
  casusBelli: string;
  attackerRealmId: string;
  attackerRealmName: string;
  defenderRealmId: string;
  defenderRealmName: string;
  attackerLeaderName: string;
  defenderLeaderName: string;
  startYear: number;
  endYear?: number;
  status: 'Ongoing' | 'Attacker Victory' | 'Defender Victory' | 'White Peace' | 'Negotiated Peace';
  battlesFought: number;
  totalCasualties: number;
  territoryChanged?: string;
  treatySummary?: string;
  alliesInvolved?: string[];
  isCivilConflict?: boolean;
  battleLog?: WarBattleRecord[];
  chapters: WarChronicleChapter[];
}

export interface ArchivedHistoryHighlight {
  id: string;
  title: string;
  category: string;
  realmId?: string;
  primaryActorId?: string;
  summary?: string;
}

export interface ArchivedHistoryRealmStats {
  total: number;
  wars: number;
  battles: number;
  rebellions: number;
  trials: number;
  diplomacy: number;
  cataclysms: number;
  foundings: number;
  religious: number;
  casualties: number;
}

export interface ArchivedHistoryYearBucket {
  wars: number;
  battles: number;
  rebellions: number;
  coronations: number;
  trials: number;
  plots: number;
  diplomacy: number;
  cataclysms: number;
  foundings: number;
  totalEvents?: number;
  successions?: number;
  religious?: number;
  dynastic?: number;
  cultural?: number;
  economic?: number;
  casualties?: number;
  byRealm?: Record<string, ArchivedHistoryRealmStats>;
  crimesByType?: Record<string, number>;
  notableActors?: Record<string, number>;
  highlights?: ArchivedHistoryHighlight[];
}

export interface HistoricalEvent {
  id: string;
  year: number;
  title: string;
  category: 
    | 'War & Conquest' 
    | 'Dynastic Drama' 
    | 'Coronation' 
    | 'Assassination' 
    | 'Religious Schism' 
    | 'Great Cataclysm' 
    | 'Death' 
    | 'Battle'
    | 'Diplomacy'
    | 'Justice & Trials';
  description: string;
  primaryActorId?: string;
  secondaryActorId?: string;
  realmId?: string;
  warRecord?: WarChronicleData;
  meta?: Record<string, any>;
  causeEventId?: string;
  rootCauseTag?: string;
  tags?: string[];
  chainId?: string;
  sourceSystem?: string;
}

export type BorderKind =
  | 'interstate'
  | 'inter_duchy'
  | 'county'
  | 'barony'
  | 'march'
  | 'disputed'
  | 'ecclesiastical';

export interface CustomBorderEdge {
  id: string;
  kind: BorderKind;
  points: Point2D[];
  label?: string;
}

export type PaintBrushMode =
  | 'inspect'
  | 'mountain'
  | 'hill'
  | 'valley'
  | 'plateau'
  | 'smooth'
  | 'ocean'
  | 'forest'
  | 'tree'
  | 'desert'
  | 'snow'
  | 'swamp'
  | 'clear_biome'
  | 'clear_relief'
  | 'realm'
  | 'duchy'
  | 'county'
  | 'religion'
  | 'draw_border'
  | 'clear_border'
  | 'draw_route'
  | 'place_burg'
  | 'draw_river'
  | 'place_pin';

export type BrushFalloff = 'soft' | 'medium' | 'hard';

export interface TerrainSimConfig {
  windAngleDeg: number;
  raininess: number;
  seaLevel: number;
  minRiverFlow: number;
  brushMode: PaintBrushMode;
  brushSize: number;
  brushStrength: number;
  brushFalloff?: BrushFalloff;
  targetRealmId?: string;
  targetDuchyId?: string;
  targetCountyId?: string;
  targetReligionId?: string;
  targetBorderKind?: BorderKind;
  routeCategory?: RouteClassification;
  routeUsePathfinding?: boolean;
  routeSnapToBurgs?: boolean;
}

export type WorldTemplate =
  | 'Continents'
  | 'Volcano'
  | 'High Island'
  | 'Low Island'
  | 'Archipelago'
  | 'Atoll'
  | 'Mediterranean'
  | 'Peninsula'
  | 'Isthmus'
  | 'Pangaea'
  | 'Inland Sea'
  | 'Shattered Realm';

export type ClimateTemplate =
  | 'Temperate Hearth'
  | 'Whole World'
  | 'Northern Hemisphere'
  | 'Southern Hemisphere'
  | 'Equatorial'
  | 'Nordic Boreal'
  | 'Arid Steppe'
  | 'Glacial Age';

export interface ContinentConfig {
  id: number;
  name?: string;
  realmCount: number;
  duchiesPerRealm: number;
  countiesPerRealm: number;
  sizeScale?: number;
  reliefBias?: number;
}

export interface ContinentSummary {
  id: number;
  name: string;
  cellCount: number;
  centerX: number;
  centerY: number;
}

export interface WorldSettings {
  name?: string;
  seed: string;
  year?: number;
  eraName?: string;
  loreTheme?: 'high-fantasy' | 'gritty-medieval' | 'renaissance' | 'ancient-imperial';
  cultures?: Record<string, { name: string; prefix: string; colors: string[]; names: string[] }>;
  template?: WorldTemplate;
  climateTemplate?: ClimateTemplate;
  realmCount?: number;
  duchiesPerRealm?: number;
  countiesPerRealm?: number;
  countiesPerDuchy?: number;
  cultureCount?: number;
  seaLevel?: number;
  continentCount?: number;
  perContinentMode?: boolean;
  continentConfigs?: ContinentConfig[];
  terrainSim: TerrainSimConfig;
  enabledOptionalPlugins?: Record<string, boolean>;
  /** Sovereign's Hand control profile preset (defaults to 'sovereign'). */
  controlProfile?: 'absolutist' | 'sovereign' | 'constitutional' | 'observer';
  /** Save-visible balance tuning knobs (B1–B6) & AI profile (WA4). */
  simTuning?: {
    decreeCostMult?: number;
    unrestPressureMult?: number;
    aiAggressionMult?: number;
    ministerReserveMult?: number;
    allowDelegationOnJump?: boolean;
    tyrannyMult?: number;
    aiProfile?: 'chronicler' | 'sovereign' | 'nemesis';
  };
  /** WG3: World generation quality tier. */
  qualityTier?: 'draft' | 'standard' | 'lush';
}

export type Season = 'Spring' | 'Summer' | 'Autumn' | 'Winter';

export type WeatherType =
  | 'Clear & Fair'
  | 'Heavy Blizzard'
  | 'Spring Thaw & Deluge'
  | 'Scorching Heatwave'
  | 'Autumn Gale & Tempest'
  | 'Sea Pack Ice'
  | 'Alpine Whiteout';

export interface WeatherEvent {
  id: string;
  season: Season;
  type: WeatherType;
  title: string;
  description: string;
  effect: string;
  affectedBurgId?: string;
  affectedRealmId?: string;
  snowlineOffset: number;
  frozenSeaLanes: boolean;
}

export interface SeasonalState {
  phase: number;
  currentSeason: Season;
  nextSeason: Season;
  transitionProgress: number;
  snowline: number;
  packIceAlpha: number;
  riverSwelling: number;
  springWeight: number;
  summerWeight: number;
  autumnWeight: number;
  winterWeight: number;
}

// ============================================================================
// GRAND STRATEGY V17 LIVING ARCHITECTURE TYPES
// ============================================================================

export type TerrainType = 'Plains' | 'Forest' | 'Mountains' | 'Coastal';

export interface Province {
  id: string;
  name: string;
  realmId: string;
  terrain: TerrainType;
  neighbors: string[];
  holdingIds: string[];
  cellIndices: number[];
  capitalX: number;
  capitalY: number;
  isQuarantined?: boolean;
  isExclave?: boolean;
  ancientKingdomId?: string;
  ancientKingdomName?: string;
  deJureDuchyId?: string;
  deJureDuchyName?: string;
}

export type EstateType = 'Castle' | 'City' | 'Temple';

export interface Holding {
  id: string;
  name: string;
  estateType: EstateType;
  provinceId: string;
  baseTax: number;
  baseLevy: number;
  dev: number;
  adminOverhead: number;
  ownerId: string;
  occupiedByRealmId?: string;
  occupiedSinceYear?: number;
  lastConqueredYear?: number;
  pacifiedUntilYear?: number;
  recentConquestCount?: number;
  lastContestedYear?: number;
  contestCooldownUntilYear?: number;
}

export interface Claim {
  holdingId: string;
  claimantId: string;
  isPressed: boolean;
  isStrong: boolean;
  isAncestral?: boolean;
  isDeJure?: boolean;
  deJureKingdomId?: string;
  deJureTitleName?: string;
  claimReason?: string;
  originHouse?: string;
  grantedYear?: number;
  revokedByDecree?: boolean;
  revokedYear?: number;
  revokedByCharacterId?: string;
}

export interface Epidemic {
  id: string;
  name: string;
  infectedProvinceIds: string[];
  lethality: number;
  monthsRemaining: number;
}

export interface CadetHouse {
  name: string;
  parentDynasty: string;
  connectedHouse?: string;
  seatName?: string;
  founderId: string;
  founderName?: string;
  foundedYear?: number;
  formationCause?: string;
  formationSummary?: string;
  prestige: number;
  coatOfArms?: CoatOfArmsData;
  feudTargetDynasty?: string | null;
  feudReason?: string;
}

export type AccessLevel = 'INNER_RING' | 'MIDDLE_RING' | 'OUTER_RING' | 'NONE';

export interface CourtPosition {
  orbit: AccessLevel;
  capitalSecrets: number;
  capitalBottlenecks: number;
  capitalFavors: number;
  decayPressure: number;
}

export interface OrganicGravitas {
  militaryAutonomy: number;
  economicExtraction: number;
  populistLoyalty: number;
  lineagePrestige: number;
  sovereignDebtHeld: number;
}

export type CartographyStyle = 'atlas' | 'parchment' | 'vintage' | 'ink' | 'hand_drawn' | 'relief';

export type CrimeType =
  | 'Treason'
  | 'Murder'
  | 'Adultery'
  | 'Embezzlement'
  | 'Kingsblood'
  | 'Heresy'
  | 'Plot Against Liege'
  | 'Refuse Levy'
  | 'Tax Evasion'
  | 'Lèse-Majesté'
  | 'Illegal Fortification'
  | 'Private Warfare'
  | 'Foreign Pension'
  | 'Heir Abduction'
  | 'Succession Fraud'
  | 'Unlawful Enclosure'
  | 'Ransom Betrayal'
  | 'Banner Desertion'
  | 'Plundering Allies'
  | 'Unlawful Dueling'
  | 'Border Raiding'
  | 'Simony'
  | 'Usury Predation'
  | 'False Weights'
  | 'Relic Forgery'
  | 'Seditious Libel'
  | 'Harbor Wrecking'
  | 'Smuggling'
  | 'Arson'
  | 'Witchcraft'
  | 'Poaching'
  | 'Bribery'
  | 'Perjury'
  | 'Poisoning';

export type PunishmentType =
  | 'Execution'
  | 'Mutilation'
  | 'Revocation'
  | 'Banishment'
  | 'Dungeon'
  | 'Monastery'
  | 'Humiliation'
  | 'Fine';

export type SocialTier = 'high_noble' | 'gentry' | 'civic_clergy' | 'commoner';
export type EvidenceStrength = 'Rumored' | 'Circumstantial' | 'Proven' | 'Fabricated';
export type CourtJurisdiction = 'Manorial' | 'Ducal' | 'Royal' | 'Ecclesiastical' | 'Military';

export interface CrimeRecord {
  id: string;
  crimeId: string;
  label: string;
  gravity: number;
  isCapital: boolean;
  isKinslaying?: boolean;
  offenderTier: SocialTier;
  evidenceStrength: EvidenceStrength;
  victimId?: string;
  victimTier?: SocialTier;
  patronId?: string; // Noble patron behind commoner/smuggler crime
  framerId?: string; // Set when evidenceStrength === 'Fabricated'
  year: number;
  resolved?: boolean;
  courtType?: CourtJurisdiction;
  burgId?: string;
  // Legacy compatibility optional aliases
  crimeType?: CrimeType | string;
  perpetratorId?: string;
  monthRecorded?: number;
  discoveredById?: string;
  isSacredTabooViolation?: boolean;
  isInsolventDebt?: boolean;
  accusedIsClergy?: boolean;
  culturalRansomExempt?: boolean;
  wasConsensualMock?: boolean;
}

export interface OpinionMod {
  reason: string;
  value: number;
  months: number;
  targetId?: string;
}

export interface Favor {
  id: string;
  debtorId: string;
  creditorId: string;
  value: number;
  origin: string;
  isDynastyLevel: boolean;
  ageInYears: number;
}

export interface Faction {
  id: string;
  leaderId: string;
  name: string;
  members: string[];
  ultimatumIssued: boolean;
}

export type DeathCategory =
  | 'Old Age & Natural Decline'
  | 'Disease & Illness'
  | 'War & Violence'
  | 'Execution'
  | 'Accident & Misfortune';

export type ExecutionMethod =
  | 'Beheading on the Block'
  | 'Hanged at the Gallows'
  | 'Broken on the Wheel'
  | 'Burned at the Stake'
  | 'Drawn & Quartered'
  | 'Cast from the Keep'
  | 'Strangled in the Dungeon'
  | 'Drowned in the River'
  | 'Starved in the Oubliette'
  | 'Impaled on the Ramparts';

export type JudicialSentenceType =
  | 'Execution'
  | 'Imprisonment'
  | 'Banishment'
  | 'Fine & Confiscation'
  | 'Title Revocation'
  | 'House Arrest'
  | 'Monastic Confinement'
  | 'Penal Labor'
  | 'Penal Conscription'
  | 'Demand Hostage'
  | 'Wergild / Fine'
  | 'Public Penance'
  | 'Pilgrimage Penance'
  | 'Royal Pardon Sale'
  | 'Stocks / Strip Title'
  | 'Branding & Pillory'
  | 'Flogging / Whipping'
  | 'Mutilation / Blinding'
  | 'Outlawry'
  | 'Oubliette'
  | 'Acquittal';

export interface JudicialSentenceRecord {
  id: string;
  year: number;
  judgeId: string;
  judgeName: string;
  judgeTier: 'Monarch' | 'Duke' | 'Ecclesiastical' | 'Military' | 'Manorial';
  courtType?: CourtJurisdiction;
  subjectId: string;
  subjectName: string;
  realmId: string;
  duchyId?: string;
  burgId?: string;
  crimeId?: string;
  crime: string;
  victimId?: string;
  victimName?: string;
  gravity?: number;
  evidenceStrength?: EvidenceStrength;
  crossClassTag?: string;
  sentence: JudicialSentenceType;
  executionMethod?: ExecutionMethod;
  rollSummary?: string;
  legalityVerdict?: 'Lawful' | 'Tyrannical' | 'Civic Abuse';
  legalityReason?: string;
  tyrannyDelta?: number;
  unrestDelta?: number;
  canAppealToKing: boolean;
  status: 'Enforced' | 'Pending Appeal' | 'Overturned by King' | 'Commuted by King' | 'Upheld by King';
  appealResolutionNote?: string;
  culturalReligiousNote?: string;
}

export type SuccessionLaw = 'Primogeniture' | 'Partition' | 'Seniority' | 'Elective';
export type GenderLaw = 'Agnatic' | 'Agnatic-Cognatic' | 'Cognatic';
export type CrownAuthority = 'Autonomous' | 'Limited' | 'High' | 'Absolute';
export type JusticeLaw = 'Traditional' | 'Noble Immunity' | 'Draconian';
export type ConsanguinityLaw = 'Unrestricted' | 'Close-Kin Forbidden' | 'Strict Exogamy';
export type ForeignMarriageLaw = 'Open Alliances' | 'Royal Permission Only' | 'Domestic Only';
export type ForeignInheritanceLaw = 'Permitted' | 'Crown Approval' | 'Salic Exclusion';

export interface RealmLaws {
  succession: SuccessionLaw;
  gender: GenderLaw;
  authority: CrownAuthority;
  justice: JusticeLaw;
  consanguinity?: ConsanguinityLaw;
  foreignMarriage?: ForeignMarriageLaw;
  foreignInheritance?: ForeignInheritanceLaw;
  censorship?: boolean;
  activeLawCodes?: string[];
}

export type VotingSystemReform = 'Plurality (FPTP)' | 'Ranked-Choice (IRV)' | 'Proportional Representation';
export type RedistrictingReform = 'Partisan Boundaries' | 'Independent Commission';
export type SuffrageReform = 'Property Franchise' | 'Universal Accessible';
export type CampaignFinanceReform = 'Unrestricted Patronage' | 'Donation Caps & Vouchers';
export type DisclosureReform = 'Opaque Ledgers' | 'Real-Time Public Disclosure';
export type RevolvingDoorReform = 'Unregulated Lobbying' | 'Mandatory Cooling-Off';
export type JudiciaryReform = 'Crown-Controlled Courts' | 'Independent Judiciary & Oversight';
export type CivilServiceReform = 'Political Patronage' | 'Merit-Based Civil Service';
export type CodifiedNormsReform = 'Unwritten Customs' | 'Codified Norms & Term Limits';
export type CitizensAssemblyReform = 'None' | 'Sortition Citizens Assembly';
export type ParticipatoryBudgetReform = 'Centralized Allocation' | 'Participatory Budgeting';
export type DecentralizationReform = 'Centralized Crown' | 'Devolved Local Autonomy';
export type MinorityProtectionReform = 'Majoritarian Rule' | 'Consociational Power-Sharing';
export type ParityReform = 'Traditional Exclusion' | 'Gender & Youth Parity';
export type MediaReform = 'Factional Mouthpieces' | 'Independent & Local Media';
export type CivicEducationReform = 'Elite Scholarship' | 'Universal Civic & Media Literacy';
export type PlatformTransparencyReform = 'Opaque Rumors' | 'Heraldic & Algorithmic Transparency';
export type EGovernanceReform = 'Parchment Bottlenecks' | 'Open Data & E-Services';

export interface PoliticalSystemState {
  // 1. Electoral & Representation
  votingSystem: VotingSystemReform;
  redistricting: RedistrictingReform;
  suffrageAccess: SuffrageReform;
  // 2. Money & Lobbying
  campaignFinance: CampaignFinanceReform;
  financialDisclosure: DisclosureReform;
  revolvingDoor: RevolvingDoorReform;
  // 3. Institutional Checks & Balances
  judiciary: JudiciaryReform;
  civilService: CivilServiceReform;
  codifiedNorms: CodifiedNormsReform;
  // 4. Citizen Participation (Deliberative Democracy)
  citizensAssembly: CitizensAssemblyReform;
  participatoryBudgeting: ParticipatoryBudgetReform;
  decentralization: DecentralizationReform;
  // 5. Inclusivity & Minority Protection
  minorityProtection: MinorityProtectionReform;
  parity: ParityReform;
  // 6. Information Ecosystem & Civic Education
  mediaIndependence: MediaReform;
  civicEducation: CivicEducationReform;
  platformTransparency: PlatformTransparencyReform;
  // 7. Modernizing Public Administration
  eGovernance: EGovernanceReform;
}

export interface CouncilorVote {
  voterId: string;
  voterName: string;
  role: string;
  vote: 'Aye' | 'Nay' | 'Abstain';
  weight: number;
  reason: string;
  canFlipWithFavor?: boolean;
  canFlipWithDiplomacy?: boolean;
}

export interface CouncilBill {
  id: string;
  title: string;
  summary: string;
  category: 'crown_law' | 'political_reform';
  targetDomain: 'realmLaws' | 'politicalSystem';
  targetKey: string;
  proposedValue: string;
  previousValue: string;
  proposerId: string;
  proposedYear: number;
  requiredConsensusPct: number; // e.g., 0.60 means 60% weighted Aye required
  coalitionBuilt: boolean;
  citizenAssemblyEndorsed: boolean;
  localPilotCountyId?: string;
  crisisCatalystApplied: boolean;
  persuadedIds: string[];
  votes: CouncilorVote[];
  ayePct: number;
  status: 'Deliberating' | 'Consensus Reached' | 'Rejected' | 'Enacted';
  realmId?: string;
  realmName?: string;
}

export interface ReformPilot {
  id: string;
  reformKey: keyof PoliticalSystemState;
  proposedValue: string;
  countyId: string;
  countyName: string;
  startedYear: number;
  isSuccessful: boolean;
}

export interface GovernanceHealthMetrics {
  regimeType:
    | 'Autocratic Patronage'
    | 'Transitional State'
    | 'Constitutional Commonwealth'
    | 'Deliberative Democracy'
    | 'Syndic Oligarchy'
    | 'Chartered Constitutionalism'
    | 'Bureaucratic Absolutism';
  democraticIndex: number;
  corruptionRisk: number;
  civicTrust: number;
  minorityInclusion: number;
  administrativeEfficiency: number;
  crisisCatalystMonths: number;
  crisisCatalystReason?: string;
}

export type RealmState =
  | 'Absolute Autocracy'
  | 'Balanced Feudalism'
  | 'Fragmentation'
  | 'Civil War'
  | 'Foreign Invasion';

export interface ForeignNation {
  name: string;
  militaryStrength: number;
  threatLevel: number;
  truceMonths: number;
}

export type PsychologicalState = 'Normal' | 'Cornered' | 'Martyr' | 'Opportunist' | 'Lovesick' | 'Paranoid' | 'Depressed' | 'Lunatic' | 'Wroth';

// ============================================================================
// COMMODITY MARKETS, BANKING & FISCAL PROFILES (SINGLE SOURCE OF TRUTH)
// ============================================================================
export type {
  CommodityType,
  CommodityMarket,
  BurgMarket,
  BankLoan,
  FiscalProfile,
} from './economy';
import type { BurgMarket, BankLoan, FiscalProfile } from './economy';
import type {
  InvestitureStance,
  PilgrimageRoute,
  SacredOrder,
  SacredRelic,
  TithePolicy,
} from './religion';

export type TradeNodePolicy = 'Collect' | 'Steer';

export interface TradeNodeShare {
  realmId: string;
  realmName: string;
  power: number;
  sharePct: number;
  policy: TradeNodePolicy;
  collectedGold: number;
  steeredGold: number;
}

export interface TradeNode {
  id: string;
  name: string;
  hubBurgId: string;
  x: number;
  y: number;
  countyIds: string[];
  downstreamNodeIds: string[];
  localValue: number;
  incomingValue: number;
  totalValue: number;
  shares: TradeNodeShare[];
}

export type EstateKind = 'Nobility' | 'Clergy' | 'Burghers';

export interface EstatePrivilege {
  id: string;
  estate: EstateKind;
  name: string;
  description: string;
  loyaltyMod: number;
  influenceMod: number;
  crownLandCost: number;
}

export interface DietAgenda {
  id: string;
  estate: EstateKind;
  title: string;
  description: string;
  targetType: 'build' | 'treasury' | 'dev' | 'trade';
  targetValue: number;
  targetRealmId: string;
  rewardLoyalty: number;
  rewardGold: number;
  expiresYear: number;
  completed: boolean;
}

export interface EstateState {
  kind: EstateKind;
  loyalty: number; // 0 to 100
  influence: number; // 0 to 100
  landShare: number; // 0 to 100
  grantedPrivilegeIds: string[];
}

export interface RealmEstatesState {
  realmId: string;
  crownLand: number; // 0 to 100
  lastSeizeYear?: number;
  lastDietYear?: number;
  estates: Record<EstateKind, EstateState>;
  activeDiet?: DietAgenda;
}

export interface CoalitionState {
  id: string;
  targetRealmId: string;
  memberRealmIds: string[];
  formedYear: number;
  activeWarId?: string;
}

export interface AncientDuchyTitle {
  id: string;
  name: string;
  ancientKingdomId: string;
  culture: string;
  countyIds: string[];
  cellIndices: number[];
}

export interface AncientKingdomTitle {
  id: string;
  name: string;
  continentId?: number;
  culture: string;
  eraLabel: string;
  capitalCountyId?: string;
  capitalBurgId?: string;
  capitalCellIndex: number;
  color: string;
  countyIds: string[];
  cellIndices: number[];
  duchyTitles: AncientDuchyTitle[];
  heirRealmId?: string;
}

export interface WorldState {
  settings: WorldSettings;
  currentYear: number;
  currentSeason?: Season;
  activeWeather?: WeatherEvent;
  cells: WorldCell[];
  mesh?: any;
  sim?: any;
  realms: Realm[];
  counties: County[];
  burgs: Burg[];
  characters: Character[];
  cultures: Culture[];
  religions: Religion[];
  sagas: SagaStory[];
  history: HistoricalEvent[];
  loreEntities: LoreEntity[];
  tradeNetwork?: TradeNetwork;
  armies?: Army[];
  rivers?: River[];
  waterBodies?: WaterBodyLabel[];
  continents?: ContinentSummary[];
  paintRevision?: number;
  territoryRevision?: number;
  burgRevision?: number;

  // V17 Grand Strategy Extensions
  ancientKingdoms?: AncientKingdomTitle[];
  provinces?: Province[];
  holdings?: Holding[];
  factions?: Faction[];
  favors?: Favor[];
  epidemics?: Epidemic[];
  lastPlagueYear?: number;
  cadetHouses?: Record<string, CadetHouse>;
  judicialSentences?: JudicialSentenceRecord[];
  archivedJudicialStatsByYear?: Record<number, { total: number; executions: number }>;
  archivedHistoryCountsByYear?: Record<number, ArchivedHistoryYearBucket>;
  lockedDownProvinces?: string[];
  lastSimulationWarnings?: string[];
  foreignNations?: ForeignNation[];
  realmLaws?: RealmLaws;
  politicalSystem?: PoliticalSystemState;
  pendingBills?: CouncilBill[];
  legislativeHistory?: CouncilBill[];
  reformPilots?: ReformPilot[];
  governanceHealth?: GovernanceHealthMetrics;
  realmState?: RealmState;
  hegemony?: number;
  capitalProvinceId?: string;
  religiousHeadId?: string;
  monarchId?: string;
  month?: number;
  economy?: EconomyState;

  // Procedural Depth Extensions (Blueprint 9.0)
  schemaVersion?: number;
  nextEntityIdCounter?: number;
  depthFlags?: DepthFlags;
  shadowAuditLog?: ShadowDisagreementRecord[];
  causalEdges?: CausalEdgeRecord[];
  frozenEpochEndYears?: number[];
  institutionalMemoryByRealm?: Record<string, RealmInstitutionalMemory>;
  factionProgramsById?: Record<string, FactionProgram>;
  pendingRipples?: RippleObligation[];
  // Immutable Append-Only Canonical Ledger & Event Chain Indexes
  canonicalLedger?: readonly CanonicalLedgerEntry[];
  ledgerSeq?: number;
  ledgerIdIndex?: Record<string, number>;
  ledgerChainIndex?: Record<string, string[]>;
  ledgerTagIndex?: Record<string, string[]>;
  aiAutonomyAwakened?: boolean;
  /** WA2: Active multi-year deliberative AI plans per realm. */
  aiPlans?: Record<string, {
    realmId: string;
    goalId: string;
    horizonYears: number;
    steps: Array<{ cmd: Record<string, unknown>; earliestYear: number; done: boolean }>;
    replanTriggers: string[];
    distortionNotes?: string[];
    lastEvaluatedYear: number;
  }>;

  // Commodity Markets & Fiscal State
  burgMarkets?: Record<string, BurgMarket>;
  bankLoans?: BankLoan[];
  fiscalProfiles?: Record<string, FiscalProfile>;

  // Tactical Warfare, Navies & Active Sieges
  activeSieges?: SiegeState[];
  activeWars?: ActiveWar[];
  activeEraModulator?: {
    id:
      | 'golden_maritime_boom'
      | 'little_ice_age'
      | 'silver_inflation_glut'
      | 'great_pestilence'
      | 'schismatic_reformation'
      | 'agrarian_harvest_age';
    name: string;
    startYear: number;
    endYear: number;
    foodMult: number;
    tradeMult: number;
    inflationDelta: number;
    plagueRiskMult: number;
    schismStrainMult: number;
    description: string;
  };
  eraModulatorHistory?: Array<{
    id: string;
    name: string;
    startYear: number;
    endYear: number;
    description: string;
  }>;
  preHistoryWarmupComplete?: boolean;
  recentBattles?: RecentBattleMarker[];
  fleets?: NavalFleet[];

  // Macro-Statecraft Systems
  tradeNodes?: TradeNode[];
  estatesByRealm?: Record<string, RealmEstatesState>;
  activePerksByRealm?: Record<string, string[]>;
  aggressiveExpansion?: Record<string, Record<string, number>>;
  coalitions?: CoalitionState[];
  activeWeatherMod?: {
    tradeFlowMult: number;
    harvestMult: number;
    livestockMult: number;
    summary?: string;
  };

  // Dual-Mode World Builder & Grand Strategy State
  appMode?: AppMode;
  playerRealmId?: string | null; // null = Observer / God Mode
  /** Optional noble house selected by the player for focused event reporting (alongside the royal family). */
  playerHouseName?: string | null;
  builderBaselineArchive?: string; // Dehydrated Day 1 creation snapshot for Rewind
  customRivers?: CustomRiver[];
  customBorders?: CustomBorderEdge[];
  borderKindOverrides?: Record<string, BorderKind>;
  mapPins?: MapPin[];
  pendingDiplomaticProposals?: DiplomaticProposal[];
  pendingWorldEvents?: PendingWorldEvent[];
  compendiumConfig?: CompendiumBookConfig;
  pluginData?: Record<string, Record<string, unknown>>;
  lastGlobalAssassinationYear?: number;

  // Master Blueprint Causal, Mercenary, Climate & Cataclysm Extensions
  mercenaryCompanies?: MercenaryCompany[];
  houseFeuds?: HouseFeud[];
  climateEpoch?: ClimateEpochState;
  activeDisasters?: ActiveDisaster[];
  lastContinentalCataclysmYear?: number;
  lastVolcanicYear?: number;
  lastCultureHybridYear?: number;
  lastReformationSchismYear?: number;
  courtScholars?: CourtScholar[];
  techState?: WorldTechState;

  // Dynamic Religion, Relics, Pilgrimages, Sacred Orders & vNext Belief Systems
  sacredRelics?: SacredRelic[];
  pilgrimageRoutes?: PilgrimageRoute[];
  sacredOrders?: SacredOrder[];
  veneratedFigures?: VeneratedFigure[];
  ecumenicalSynods?: EcumenicalSynodRecord[];
  numinousEvents?: NuminousEventRecord[];
  /** WA3: Ledger-derived reputation and spy-gated rival mind models. */
  reputationAndMindModels?: Record<string, {
    realmId: string;
    trustScore: number;
    oathbreakerPenalty: number;
    trucebreakerPenalty: number;
    justiceLegalityScore: number;
    perceivedThreats: Record<string, { targetRealmId: string; confidence: number; assessedThreat: number; spyGated: boolean }>;
    lastUpdatedYear: number;
  }>;
  /** WD2: Per-burg S/I/R-lite epidemic compartments (S + I + R === pop). */
  epidemicCompartments?: Record<string, {
    burgId: string;
    susceptible: number;
    infected: number;
    recovered: number;
    cumulativeDeaths: number;
    lastUpdatedTick: number;
  }>;
  /** WD3: Formal culture-field exposure scores (burgId -> cultureId -> 0..100). */
  cultureExposure?: Record<string, Record<string, number>>;
  /** WD4: Religion schism strain tracker (religionId -> 0..100). */
  schismStrainByReligion?: Record<string, number>;
  /** WD5: Logistic tech diffusion curves (burgId -> techId -> 0..1). */
  techDiffusionCurves?: Record<string, Record<string, number>>;
  /** WG3: Collision-resolved map label placements. */
  labelPlacements?: Array<{ id: string; text: string; x: number; y: number; width: number; height: number; priority: number; visible: boolean }>;
  /** WG3: Active quality tier used during generation. */
  qualityTier?: 'draft' | 'standard' | 'lush';
}

export type LifestyleDomain = 'Martial' | 'Stewardship' | 'Intrigue' | 'Diplomacy' | 'Learning';

export interface LifestyleDeedEntry {
  year: number;
  domain: LifestyleDomain;
  deed: string;
  xp: number;
}

export interface CharacterLifestyleState {
  activeDomain: LifestyleDomain;
  masteries: string[];
  domainXp: Record<LifestyleDomain, number>;
  focusChangedYear: number;
  lastUnlockMonth?: number;
  lastUnlockYearByDomain?: Partial<Record<LifestyleDomain, number>>;
  deedsLog: LifestyleDeedEntry[];
}

export interface CourtScholar {
  id: string;
  name: string;
  characterId?: string;
  realmId: string;
  patronCharacterId: string;
  discipline: LifestyleDomain;
  learning: number;
  loyalty: number;
  annualStipend: number;
  unpaidYears: number;
  homeBurgId: string;
  activeProjectTechId?: string;
  createdYear: number;
}

export type TechCategory =
  | 'Agriculture & Ecology'
  | 'Metallurgy & Industry'
  | 'Commerce & Finance'
  | 'Military & Siege'
  | 'Civic & Scholastic';

export interface TechDefinition {
  id: string;
  name: string;
  category: TechCategory;
  tier: 1 | 2 | 3 | 4;
  prerequisiteTechIds: string[];
  requiredGoods: { commodity: CommodityType; minSupply: number }[];
  quarterlyConsume?: { commodity: CommodityType; units: number }[];
  requiredBuildings?: string[];
  culturalAffinityTags: string[];
  religiousAffinityTags: string[];
  summary: string;
}

export interface BurgInnovationProgress {
  techId: string;
  progress: number;
  startedYear: number;
  leadScholarId?: string;
}

export interface WorldTechState {
  firstMoverByTech: Record<string, { realmId: string; burgId: string; year: number; monopolyUntilYear: number }>;
  leakedSecretsByTech?: Record<string, string[]>;
  discoveryLog: { year: number; techId: string; burgId: string; realmId: string; isFirst: boolean }[];
}

export interface HouseFeud {
  id: string;
  houseA: string;
  houseB: string;
  originYear: number;
  /** @deprecated Legacy save compatibility only; feuds persist or end based on live cross-house opinions. */
  expiresYear?: number;
  active?: boolean;
  severity: number; // 10–100; fuels duel challenges, assassination plots, and marriage vetos
  /** Cached weighted mean opinion (-100 to +100) between living members of the two houses. */
  avgCrossHouseOpinion?: number;
  /** 0–100 cooling progress earned through sustained neutral/positive cross-house opinions. */
  reconciliationProgress?: number;
  reason: string;
  causeEventId?: string;
}

export interface ClimateEpochState {
  type: 'Temperate Equilibrium' | 'Great Frost' | 'Prolonged Drought' | 'Golden Harvest';
  startYear: number;
  yearsRemaining: number;
  harvestMult: number;
  frozenSeaLanes: boolean;
  winterHeatMult: number;
}

export interface ActiveDisaster {
  id: string;
  type: 'Great Fire' | 'River Flood' | 'Earthquake' | 'Storm Surge' | 'Locust Blight' | 'Volcanic Winter';
  epicenterBurgId: string;
  affectedBurgIds: string[];
  affectedCountyIds: string[];
  startYear: number;
  monthsRemaining: number;
  severity: 1 | 2 | 3;
  blockedRouteIds?: string[];
  causeEventId?: string;
}

export interface ClericalDossier {
  sacrilegePoints: number;          // Accumulated from sacrilege, sanctuary breaches, cleric executions
  grievanceScore?: number;
  lastSacrilegeReason?: string;
  warningIssuedYear?: number;      // Year the clerical legate issued formal monition
  warningIssuedMonth?: number;
  legateDemandGold?: number;       // Reparation demanded to avoid spiritual censure
  interdictActive?: boolean;       // True = sacraments suspended, bells silenced across realm
  interdictSinceYear?: number;
  interdictSinceMonth?: number;
  isExcommunicated?: boolean;
  excommunicatedUntilYear?: number;
  isSchismatic?: boolean;
  schismFoundedYear?: number;
  investitureStance?: InvestitureStance;
  tithePolicy?: TithePolicy;
  lastPolicyChangeYear?: number;
  activeHeresyBurgCount?: number;
  missionaryTargetBurgId?: string;
  lastReconciliationYear?: number;
}

export interface MercenaryCompany {
  id: string;
  name: string;                    // e.g., "Free Crossbow Guild", "Armored Condottieri Banner"
  captainName: string;
  captainTrait?: string;
  regimentType: 'Infantry' | 'Cavalry' | 'Ranged' | 'Spear' | 'Siege' | 'CulturalSpecial';
  homeBurgId: string;              // Base city where they recruit and purchase gear
  strength: number;                // Persistent headcount (depletes in battle!)
  maxStrength: number;
  upkeepPerMonth: number;
  hiringFee: number;
  contractedRealmId?: string;
  unpaidMonths: number;
  arrearsGold?: number;
  isMutinous?: boolean;
  seizedBurgId?: string;           // Town held as collateral when unpaid
  seizedUntilYear?: number;
  cultureId?: string;
  originCulture?: string;
  specialtyTag?: string;
  description?: string;
  captainId?: string;
  veterancy?: number;
  reputation?: number;
  isSacredOrder?: boolean;
  religionId?: string;
}

export interface WorldEventChoice {
  id: string;
  label: string;
  summary: string;
  consequencesLabel: string;
  aiWeightTags?: string[];
  diceCheck?: {
    statName: 'Diplomacy' | 'Martial' | 'Stewardship' | 'Intrigue' | 'Learning' | 'Prowess';
    dc: number;
    advantageTraits?: string[];
  };
}

export interface PendingWorldEvent {
  id: string;
  templateId: string;
  realmId: string;
  realmName: string;
  actorId?: string;
  actorName?: string;
  burgId?: string;
  burgName?: string;
  neighborRealmId?: string;
  neighborRealmName?: string;
  year: number;
  month: number;
  season: string;
  category: 'Economy' | 'Governance' | 'Religion' | 'Diplomacy' | 'Military' | 'Society';
  title: string;
  description: string;
  choices: WorldEventChoice[];
}

export type DiplomaticProposalKind =
  | 'alliance'
  | 'trade_pact'
  | 'non_aggression'
  | 'end_rivalry'
  | 'lift_embargo'
  | 'peace';

export interface DiplomaticProposal {
  id: string;
  fromRealmId: string;
  toRealmId: string;
  kind: DiplomaticProposalKind;
  year: number;
  summary: string;
  consentScore: number;
  reasons: string[];
}

export type AppMode = 'builder' | 'game';

export interface MapPin {
  id: string;
  x: number;
  y: number;
  icon: string;
  label: string;
  category: 'Dungeon' | 'Ruin' | 'Lair' | 'Lore' | 'Marker';
  notes: string;
  loreEntityId?: string;
}

export interface CustomRiver {
  id: string;
  name: string;
  points: Point2D[];
  widthScale: number;
}