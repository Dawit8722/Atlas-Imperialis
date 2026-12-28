import type {
  CourtshipLawPolicy,
  HouseholdCharter,
  LaborStatusPolicy,
} from './religion';
import type { CommodityType } from './economy';

// ============================================================================
// PROCEDURAL CULTURE & FOLKWAY CONTRACTS (V17.5)
// ============================================================================

export type CultureTerrainKey =
  | 'Coastal'
  | 'Forest'
  | 'Highlands'
  | 'Plains'
  | 'Desert'
  | 'Marsh';

export type CultureSuccessionLaw =
  | 'Primogeniture'
  | 'Partition'
  | 'Elective'
  | 'Seniority';

export type CultureLifestyleAffinity =
  | 'Martial'
  | 'Stewardship'
  | 'Intrigue'
  | 'Diplomacy'
  | 'Learning';

export interface ProceduralCultureSpec {
  id: string;
  name: string;
  linguisticBaseId: string;       // Bridges to namingEngine / fantasyTables
  secondaryLinguisticId?: string; // Populated if hybridized mid-game (50/50 naming blend)
  ethosId: string;
  heritageId: string;
  martialId: string;
  folkwayIds: string[];           // 3-5 across Legal, Kinship/Courtship, Civic/Labor, Folklore
  architectureId: string;
  parentCultureIds?: string[];
  originType?: 'ancient' | 'hybrid' | 'divergent';
  foundedYear?: number;
  hybridizationRegion?: string;
}

export interface CultureMechanics {
  terrainBonuses?: Partial<Record<CultureTerrainKey, number>>;
  siegeAttackBonus?: number;
  siegeDefenseBonus?: number;
  navalBonus?: number;
  carryingCapMult?: number;
  fertilityMult?: number;
  unrestOffset?: number;          // Baseline settlement unrest offset (-5 to +5)
  levyRecoveryMult?: number;
  tradeIncomeMult?: number;
  taxIncomeMult?: number;
  preferredSuccession?: CultureSuccessionLaw;
  duelCultureBonus?: number;      // Additive prowess bonus in judicial/tourney duels
  assimilationSpeedMult?: number;
  assimilationResistance?: number;
  scholarXpMult?: number;
  preferredLifestyleDomain?: CultureLifestyleAffinity;
  specialtyGoods?: CommodityType[];
  tabooGoods?: CommodityType[];

  // Cultural Customs (passed to ReligionEngine.resolveReligiousSocialLaws via CultureLawOverrides)
  preferredLaborPolicy?: LaborStatusPolicy;
  preferredHouseholdCharter?: HouseholdCharter;
  preferredUnwedCourtshipPolicy?: CourtshipLawPolicy;
  allowsRansomCourtship?: boolean;
  allowsWardGuard?: boolean;
  allowsFreeCityAsylum?: boolean; // "City air makes free" against bonded-labor neighbors
  femaleCommandersAllowed?: boolean;
}

export interface CompiledCultureProfile {
  id: string;
  name: string;
  linguisticBaseId: string;
  secondaryLinguisticId?: string;
  unitNoun: string;
  preferredTactic: string;
  preferredSuccession: CultureSuccessionLaw;
  folkwayIds: string[];
  folkwayNames: string[];
  terrainBonuses: Record<CultureTerrainKey, number>;
  siegeAttackBonus: number;
  siegeDefenseBonus: number;
  navalBonus: number;
  carryingCapMult: number;
  fertilityMult: number;
  unrestOffset: number;
  levyRecoveryMult: number;
  tradeIncomeMult: number;
  taxIncomeMult: number;
  duelCultureBonus: number;
  assimilationSpeedMult: number;
  assimilationResistance: number;
  scholarXpMult: number;
  preferredLifestyleDomain: CultureLifestyleAffinity;
  specialtyGoods: CommodityType[];
  tabooGoods: CommodityType[];
  architectureMaterials: string;
  iconicStructures: string[];

  // Cultural Customs
  preferredLaborPolicy?: LaborStatusPolicy;
  preferredHouseholdCharter?: HouseholdCharter;
  preferredUnwedCourtshipPolicy?: CourtshipLawPolicy;
  allowsRansomCourtship: boolean;
  allowsWardGuard: boolean;
  allowsFreeCityAsylum: boolean;
  femaleCommandersAllowed: boolean;
}

export interface CultureNamingPool {
  male: string[];
  female: string[];
  houses: string[];
  burgs: string[];
  mottos: string[];
}
