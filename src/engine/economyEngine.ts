import { pushHistoricalEvent } from "./canonicalLedgerEngine";
import {
  CommodityType,
  CommodityCategory,
  CommodityGeography,
  CommodityPurpose,
  CommodityAccessibility,
  CommodityDurability,
  CommodityMetadata,
  CommodityMarket,
  BurgMarket,
  BankInstitution,
  BankLoan,
  FiscalProfile,
  EconomyState,
  FoodSecurityState,
  RealmCurrency,
  BarterTransaction,
  BarterRatio,
  ProductionRecipe,
  SocialStratum,
  PopulationStratumData,
  StratumSentiment,
  CollateralPledge,
} from '../types/economy';
export type { CommodityType };
import {
  WorldState,
  Character,
  Burg,
  Realm,
  TaxPolicy,
  RealmBudgetState,
  RealmBudgetReport,
} from '../types/world';
import { getV17Trait } from './v17TraitDB';
import { generateUniqueId } from './v17GrandStrategyEngine';
import { classifyClimateFlags } from './geographyExportsEngine';
import { calculateBurgEconomicLedger } from './feudalEngine';
import { ReligionEngine } from './religion/religionEngine';
import { CultureEngine } from './culture/cultureEngine';
import { emitRealmFiscalSnapshot } from './fiscalSnapshotEngine';
import { counterUnit, worldRand } from './proceduralDepthCore';
import {
  computeBurgBuildingMaintenance,
  computeSettlementEconomicProfile,
  ensureBurgBuildingSlots,
  advanceSettlementDevelopmentYear,
  constructOrUpgradeBespokeSlot,
  getSettlementBlueprint,
} from './settlementDevelopmentEngine';
import { globalModRegistry } from './modSystem/registryManager';
import { stepBurgTavernsMonthly } from './tavernEngine';
import { getActiveOptionalPlugins } from './optionalModules/pluginHost';
import { recordCharacterMemory, maybeAwardEpithet } from './personalityEngine';
import { buildWorldIndex, resolveCellByIndex, WorldTickIndex } from '../utils/worldIndex';
import { getBurgMiningSummary } from './miningEngine';
import { generateCultureAwareFirstName, generateCultureAwareHouseName } from './namingEngine';
import { PRNG } from '../utils/proceduralNoise';
import { isReligionMilitantForOrder } from './religion/religionDynamicsEngine';
import {
  calculateRealmScholarAnnualStipends,
  getRealmEffectiveMasteries,
  settleRealmScholarsAnnualOutcome,
} from './lifestyleEngine';
import { hasBurgTech, realmHasTech } from './techEngine';
import { computeCrownBalanceSheetSnapshot } from './realmAccountingEngine';
import { registerDopplerWave } from './consequenceDensityEngine';

// ============================================================================
// 1. MASTER 52-COMMODITY CATALOG & METADATA (BY GEOGRAPHY, PURPOSE, ACCESSIBILITY, DURABILITY)
// ============================================================================

export interface ExtendedCommodityMeta extends CommodityMetadata {
  priceFloor: number;
  priceCeiling: number;
}

export const COMMODITIES: Record<CommodityType, ExtendedCommodityMeta> = {
  // --- ESSENTIAL FOODS ---
  Grain: {
    commodity: 'Grain',
    category: 'ESSENTIAL_FOOD',
    geography: 'Fertile Lowlands',
    purpose: 'Staple Food',
    accessibility: 'Abundant',
    durability: 'Semi-durable',
    basePrice: 10,
    defaultElasticity: 1.4,
    spoilageRate: 0.04,
    transportWeight: 1.0,
    essentialTier: 0,
    priceFloor: 2,
    priceCeiling: 80,
  },
  Livestock: {
    commodity: 'Livestock',
    category: 'ESSENTIAL_FOOD',
    geography: 'Fertile Lowlands',
    purpose: 'Staple Food',
    accessibility: 'Abundant',
    durability: 'Perishable',
    basePrice: 18,
    defaultElasticity: 1.2,
    spoilageRate: 0.02,
    transportWeight: 2.0,
    essentialTier: 0,
    priceFloor: 4,
    priceCeiling: 120,
  },
  'Dried Fish': {
    commodity: 'Dried Fish',
    category: 'ESSENTIAL_FOOD',
    geography: 'Coastal/Maritime',
    purpose: 'Staple Food',
    accessibility: 'Abundant',
    durability: 'Semi-durable',
    basePrice: 12,
    defaultElasticity: 1.3,
    spoilageRate: 0.015,
    transportWeight: 0.9,
    essentialTier: 0,
    priceFloor: 3,
    priceCeiling: 75,
  },
  Salt: {
    commodity: 'Salt',
    category: 'ESSENTIAL_FOOD',
    geography: 'Coastal/Maritime',
    purpose: 'Staple Food',
    accessibility: 'Regional',
    durability: 'Imperishable',
    basePrice: 22,
    defaultElasticity: 0.9,
    spoilageRate: 0.001,
    transportWeight: 0.8,
    essentialTier: 0,
    priceFloor: 5,
    priceCeiling: 150,
  },
  'Olive Oil': {
    commodity: 'Olive Oil',
    category: 'ESSENTIAL_FOOD',
    geography: 'Fertile Lowlands',
    purpose: 'Staple Food',
    accessibility: 'Regional',
    durability: 'Semi-durable',
    basePrice: 26,
    defaultElasticity: 0.8,
    spoilageRate: 0.003,
    transportWeight: 1.2,
    essentialTier: 1,
    priceFloor: 7,
    priceCeiling: 160,
  },
  'Ale & Beer': {
    commodity: 'Ale & Beer',
    category: 'ESSENTIAL_FOOD',
    geography: 'Fertile Lowlands',
    purpose: 'Staple Food',
    accessibility: 'Abundant',
    durability: 'Perishable',
    basePrice: 14,
    defaultElasticity: 1.1,
    spoilageRate: 0.05,
    transportWeight: 1.4,
    essentialTier: 1,
    priceFloor: 3,
    priceCeiling: 85,
  },
  Cheese: {
    commodity: 'Cheese',
    category: 'ESSENTIAL_FOOD',
    geography: 'Highlands/Mountains',
    purpose: 'Staple Food',
    accessibility: 'Regional',
    durability: 'Perishable',
    basePrice: 19,
    defaultElasticity: 0.9,
    spoilageRate: 0.04,
    transportWeight: 0.8,
    essentialTier: 1,
    priceFloor: 5,
    priceCeiling: 110,
  },
  'Orchard Fruit': {
    commodity: 'Orchard Fruit',
    category: 'ESSENTIAL_FOOD',
    geography: 'Fertile Lowlands',
    purpose: 'Staple Food',
    accessibility: 'Regional',
    durability: 'Perishable',
    basePrice: 16,
    defaultElasticity: 1.2,
    spoilageRate: 0.08,
    transportWeight: 1.0,
    essentialTier: 1,
    priceFloor: 3,
    priceCeiling: 95,
  },
  Honey: {
    commodity: 'Honey',
    category: 'ESSENTIAL_FOOD',
    geography: 'Fertile Lowlands',
    purpose: 'Staple Food',
    accessibility: 'Regional',
    durability: 'Imperishable',
    basePrice: 24,
    defaultElasticity: 0.7,
    spoilageRate: 0.001,
    transportWeight: 0.5,
    essentialTier: 1,
    priceFloor: 5,
    priceCeiling: 140,
  },
  Herbs: {
    commodity: 'Herbs',
    category: 'ESSENTIAL_FOOD',
    geography: 'River Basin',
    purpose: 'Medicinal & Sacred',
    accessibility: 'Abundant',
    durability: 'Perishable',
    basePrice: 20,
    defaultElasticity: 0.8,
    spoilageRate: 0.06,
    transportWeight: 0.3,
    essentialTier: 1,
    priceFloor: 4,
    priceCeiling: 120,
  },

  // --- RAW MATERIALS & MINERALS ---
  Timber: {
    commodity: 'Timber',
    category: 'RAW_MATERIAL',
    geography: 'Boreal Forest/Taiga',
    purpose: 'Civic & Construction',
    accessibility: 'Abundant',
    durability: 'Semi-durable',
    basePrice: 14,
    defaultElasticity: 0.8,
    spoilageRate: 0.005,
    transportWeight: 2.5,
    essentialTier: 1,
    priceFloor: 3,
    priceCeiling: 90,
  },
  Iron: {
    commodity: 'Iron',
    category: 'RAW_MATERIAL',
    geography: 'Highlands/Mountains',
    purpose: 'Military & Strategic',
    accessibility: 'Regional',
    durability: 'Imperishable',
    basePrice: 30,
    defaultElasticity: 1.0,
    spoilageRate: 0.001,
    transportWeight: 3.0,
    essentialTier: 1,
    priceFloor: 8,
    priceCeiling: 200,
  },
  Copper: {
    commodity: 'Copper',
    category: 'RAW_MATERIAL',
    geography: 'Highlands/Mountains',
    purpose: 'Manufactured & Textile',
    accessibility: 'Regional',
    durability: 'Imperishable',
    basePrice: 28,
    defaultElasticity: 0.85,
    spoilageRate: 0.001,
    transportWeight: 2.8,
    essentialTier: 1,
    priceFloor: 7,
    priceCeiling: 180,
  },
  Tin: {
    commodity: 'Tin',
    category: 'RAW_MATERIAL',
    geography: 'Highlands/Mountains',
    purpose: 'Military & Strategic',
    accessibility: 'Scarce',
    durability: 'Imperishable',
    basePrice: 34,
    defaultElasticity: 0.8,
    spoilageRate: 0.0,
    transportWeight: 2.6,
    essentialTier: 1,
    priceFloor: 9,
    priceCeiling: 210,
  },
  Lead: {
    commodity: 'Lead',
    category: 'RAW_MATERIAL',
    geography: 'Highlands/Mountains',
    purpose: 'Military & Strategic',
    accessibility: 'Regional',
    durability: 'Imperishable',
    basePrice: 22,
    defaultElasticity: 0.7,
    spoilageRate: 0.0,
    transportWeight: 3.5,
    essentialTier: 1,
    priceFloor: 6,
    priceCeiling: 140,
  },
  Coal: {
    commodity: 'Coal',
    category: 'RAW_MATERIAL',
    geography: 'Highlands/Mountains',
    purpose: 'Civic & Construction',
    accessibility: 'Regional',
    durability: 'Imperishable',
    basePrice: 16,
    defaultElasticity: 0.75,
    spoilageRate: 0.002,
    transportWeight: 2.2,
    essentialTier: 1,
    priceFloor: 4,
    priceCeiling: 100,
  },
  Sulfur: {
    commodity: 'Sulfur',
    category: 'RAW_MATERIAL',
    geography: 'Highlands/Mountains',
    purpose: 'Military & Strategic',
    accessibility: 'Scarce',
    durability: 'Imperishable',
    basePrice: 48,
    defaultElasticity: 0.6,
    spoilageRate: 0.0,
    transportWeight: 1.8,
    essentialTier: 2,
    priceFloor: 12,
    priceCeiling: 290,
  },
  'Tar & Pitch': {
    commodity: 'Tar & Pitch',
    category: 'RAW_MATERIAL',
    geography: 'Boreal Forest/Taiga',
    purpose: 'Military & Strategic',
    accessibility: 'Regional',
    durability: 'Semi-durable',
    basePrice: 25,
    defaultElasticity: 0.75,
    spoilageRate: 0.005,
    transportWeight: 2.2,
    essentialTier: 1,
    priceFloor: 6,
    priceCeiling: 155,
  },
  Stone: {
    commodity: 'Stone',
    category: 'RAW_MATERIAL',
    geography: 'Highlands/Mountains',
    purpose: 'Civic & Construction',
    accessibility: 'Abundant',
    durability: 'Imperishable',
    basePrice: 12,
    defaultElasticity: 0.6,
    spoilageRate: 0.0,
    transportWeight: 4.0,
    essentialTier: 1,
    priceFloor: 3,
    priceCeiling: 80,
  },
  Marble: {
    commodity: 'Marble',
    category: 'RAW_MATERIAL',
    geography: 'Highlands/Mountains',
    purpose: 'Civic & Construction',
    accessibility: 'Scarce',
    durability: 'Imperishable',
    basePrice: 75,
    defaultElasticity: 0.5,
    spoilageRate: 0.0,
    transportWeight: 4.5,
    essentialTier: 2,
    priceFloor: 20,
    priceCeiling: 480,
  },
  'Quarried Slate': {
    commodity: 'Quarried Slate',
    category: 'RAW_MATERIAL',
    geography: 'Highlands/Mountains',
    purpose: 'Civic & Construction',
    accessibility: 'Regional',
    durability: 'Imperishable',
    basePrice: 20,
    defaultElasticity: 0.65,
    spoilageRate: 0.0,
    transportWeight: 3.0,
    essentialTier: 1,
    priceFloor: 5,
    priceCeiling: 125,
  },
  'Bricks & Mortar': {
    commodity: 'Bricks & Mortar',
    category: 'RAW_MATERIAL',
    geography: 'River Basin',
    purpose: 'Civic & Construction',
    accessibility: 'Abundant',
    durability: 'Imperishable',
    basePrice: 13,
    defaultElasticity: 0.7,
    spoilageRate: 0.0,
    transportWeight: 3.5,
    essentialTier: 1,
    priceFloor: 3,
    priceCeiling: 80,
  },
  'Linen & Flax': {
    commodity: 'Linen & Flax',
    category: 'RAW_MATERIAL',
    geography: 'River Basin',
    purpose: 'Manufactured & Textile',
    accessibility: 'Abundant',
    durability: 'Semi-durable',
    basePrice: 17,
    defaultElasticity: 0.85,
    spoilageRate: 0.01,
    transportWeight: 0.9,
    essentialTier: 1,
    priceFloor: 4,
    priceCeiling: 105,
  },
  'Alchemical Mercury': {
    commodity: 'Alchemical Mercury',
    category: 'RAW_MATERIAL',
    geography: 'Highlands/Mountains',
    purpose: 'Medicinal & Sacred',
    accessibility: 'Scarce',
    durability: 'Imperishable',
    basePrice: 72,
    defaultElasticity: 0.45,
    spoilageRate: 0.0,
    transportWeight: 1.8,
    essentialTier: 3,
    priceFloor: 20,
    priceCeiling: 450,
  },

  // --- MANUFACTURED GOODS & TEXTILES ---
  Wool: {
    commodity: 'Wool',
    category: 'MANUFACTURED',
    geography: 'Fertile Lowlands',
    purpose: 'Manufactured & Textile',
    accessibility: 'Abundant',
    durability: 'Semi-durable',
    basePrice: 20,
    defaultElasticity: 0.8,
    spoilageRate: 0.01,
    transportWeight: 1.0,
    essentialTier: 1,
    priceFloor: 5,
    priceCeiling: 120,
  },
  'Fine Woolen Cloth': {
    commodity: 'Fine Woolen Cloth',
    category: 'MANUFACTURED',
    geography: 'Fertile Lowlands',
    purpose: 'Manufactured & Textile',
    accessibility: 'Regional',
    durability: 'Semi-durable',
    basePrice: 44,
    defaultElasticity: 0.65,
    spoilageRate: 0.005,
    transportWeight: 0.7,
    essentialTier: 2,
    priceFloor: 12,
    priceCeiling: 270,
  },
  'Tanned Leather': {
    commodity: 'Tanned Leather',
    category: 'MANUFACTURED',
    geography: 'Fertile Lowlands',
    purpose: 'Manufactured & Textile',
    accessibility: 'Abundant',
    durability: 'Semi-durable',
    basePrice: 24,
    defaultElasticity: 0.8,
    spoilageRate: 0.005,
    transportWeight: 1.3,
    essentialTier: 1,
    priceFloor: 6,
    priceCeiling: 145,
  },
  'Parchment & Vellum': {
    commodity: 'Parchment & Vellum',
    category: 'MANUFACTURED',
    geography: 'Fertile Lowlands',
    purpose: 'Manufactured & Textile',
    accessibility: 'Regional',
    durability: 'Semi-durable',
    basePrice: 40,
    defaultElasticity: 0.6,
    spoilageRate: 0.002,
    transportWeight: 0.4,
    essentialTier: 2,
    priceFloor: 10,
    priceCeiling: 250,
  },
  'Rope & Cordage': {
    commodity: 'Rope & Cordage',
    category: 'MANUFACTURED',
    geography: 'Coastal/Maritime',
    purpose: 'Civic & Construction',
    accessibility: 'Abundant',
    durability: 'Semi-durable',
    basePrice: 15,
    defaultElasticity: 0.9,
    spoilageRate: 0.005,
    transportWeight: 1.1,
    essentialTier: 1,
    priceFloor: 3,
    priceCeiling: 90,
  },
  'Clay & Pottery': {
    commodity: 'Clay & Pottery',
    category: 'MANUFACTURED',
    geography: 'River Basin',
    purpose: 'Civic & Construction',
    accessibility: 'Abundant',
    durability: 'Imperishable',
    basePrice: 18,
    defaultElasticity: 0.75,
    spoilageRate: 0.0,
    transportWeight: 2.0,
    essentialTier: 1,
    priceFloor: 4,
    priceCeiling: 110,
  },
  Glassware: {
    commodity: 'Glassware',
    category: 'MANUFACTURED',
    geography: 'Coastal/Maritime',
    purpose: 'Luxury & Prestige',
    accessibility: 'Scarce',
    durability: 'Imperishable',
    basePrice: 45,
    defaultElasticity: 0.55,
    spoilageRate: 0.005,
    transportWeight: 1.2,
    essentialTier: 2,
    priceFloor: 12,
    priceCeiling: 280,
  },
  Dyes: {
    commodity: 'Dyes',
    category: 'MANUFACTURED',
    geography: 'Coastal/Maritime',
    purpose: 'Manufactured & Textile',
    accessibility: 'Scarce',
    durability: 'Semi-durable',
    basePrice: 50,
    defaultElasticity: 0.7,
    spoilageRate: 0.01,
    transportWeight: 0.6,
    essentialTier: 2,
    priceFloor: 15,
    priceCeiling: 300,
  },
  Wine: {
    commodity: 'Wine',
    category: 'MANUFACTURED',
    geography: 'Fertile Lowlands',
    purpose: 'Luxury & Prestige',
    accessibility: 'Regional',
    durability: 'Semi-durable',
    basePrice: 32,
    defaultElasticity: 0.6,
    spoilageRate: 0.005,
    transportWeight: 1.5,
    essentialTier: 2,
    priceFloor: 8,
    priceCeiling: 220,
  },
  Furs: {
    commodity: 'Furs',
    category: 'MANUFACTURED',
    geography: 'Boreal Forest/Taiga',
    purpose: 'Luxury & Prestige',
    accessibility: 'Regional',
    durability: 'Semi-durable',
    basePrice: 42,
    defaultElasticity: 0.65,
    spoilageRate: 0.02,
    transportWeight: 0.8,
    essentialTier: 2,
    priceFloor: 10,
    priceCeiling: 260,
  },
  Warhorses: {
    commodity: 'Warhorses',
    category: 'MANUFACTURED',
    geography: 'Arid Steppe/Desert',
    purpose: 'Military & Strategic',
    accessibility: 'Scarce',
    durability: 'Perishable',
    basePrice: 120,
    defaultElasticity: 0.45,
    spoilageRate: 0.01,
    transportWeight: 5.0,
    essentialTier: 2,
    priceFloor: 35,
    priceCeiling: 720,
  },
  'Crossbow Bolts': {
    commodity: 'Crossbow Bolts',
    category: 'MANUFACTURED',
    geography: 'Boreal Forest/Taiga',
    purpose: 'Military & Strategic',
    accessibility: 'Regional',
    durability: 'Semi-durable',
    basePrice: 38,
    defaultElasticity: 0.7,
    spoilageRate: 0.002,
    transportWeight: 1.1,
    essentialTier: 1,
    priceFloor: 10,
    priceCeiling: 230,
  },
  'Medicinal Leeches': {
    commodity: 'Medicinal Leeches',
    category: 'MANUFACTURED',
    geography: 'River Basin',
    purpose: 'Medicinal & Sacred',
    accessibility: 'Regional',
    durability: 'Perishable',
    basePrice: 28,
    defaultElasticity: 0.65,
    spoilageRate: 0.10,
    transportWeight: 0.4,
    essentialTier: 2,
    priceFloor: 7,
    priceCeiling: 170,
  },
  'Beeswax Candles': {
    commodity: 'Beeswax Candles',
    category: 'MANUFACTURED',
    geography: 'Fertile Lowlands',
    purpose: 'Civic & Construction',
    accessibility: 'Regional',
    durability: 'Semi-durable',
    basePrice: 21,
    defaultElasticity: 0.85,
    spoilageRate: 0.002,
    transportWeight: 0.6,
    essentialTier: 1,
    priceFloor: 5,
    priceCeiling: 130,
  },

  // --- LUXURIES & PRESTIGE GOODS ---
  Silk: {
    commodity: 'Silk',
    category: 'LUXURY',
    geography: 'Fertile Lowlands',
    purpose: 'Luxury & Prestige',
    accessibility: 'Exotic',
    durability: 'Semi-durable',
    basePrice: 90,
    defaultElasticity: 0.5,
    spoilageRate: 0.005,
    transportWeight: 0.4,
    essentialTier: 3,
    priceFloor: 25,
    priceCeiling: 550,
  },
  Spices: {
    commodity: 'Spices',
    category: 'LUXURY',
    geography: 'Arid Steppe/Desert',
    purpose: 'Luxury & Prestige',
    accessibility: 'Exotic',
    durability: 'Semi-durable',
    basePrice: 85,
    defaultElasticity: 0.5,
    spoilageRate: 0.01,
    transportWeight: 0.3,
    essentialTier: 3,
    priceFloor: 25,
    priceCeiling: 500,
  },
  Incense: {
    commodity: 'Incense',
    category: 'LUXURY',
    geography: 'Arid Steppe/Desert',
    purpose: 'Medicinal & Sacred',
    accessibility: 'Exotic',
    durability: 'Semi-durable',
    basePrice: 60,
    defaultElasticity: 0.5,
    spoilageRate: 0.002,
    transportWeight: 0.3,
    essentialTier: 3,
    priceFloor: 18,
    priceCeiling: 380,
  },
  'Fine Porcelain': {
    commodity: 'Fine Porcelain',
    category: 'LUXURY',
    geography: 'River Basin',
    purpose: 'Luxury & Prestige',
    accessibility: 'Exotic',
    durability: 'Imperishable',
    basePrice: 110,
    defaultElasticity: 0.45,
    spoilageRate: 0.005,
    transportWeight: 1.0,
    essentialTier: 3,
    priceFloor: 30,
    priceCeiling: 700,
  },
  Gems: {
    commodity: 'Gems',
    category: 'LUXURY',
    geography: 'Highlands/Mountains',
    purpose: 'Luxury & Prestige',
    accessibility: 'Scarce',
    durability: 'Imperishable',
    basePrice: 150,
    defaultElasticity: 0.4,
    spoilageRate: 0.0,
    transportWeight: 0.1,
    essentialTier: 3,
    priceFloor: 45,
    priceCeiling: 900,
  },
  Amber: {
    commodity: 'Amber',
    category: 'LUXURY',
    geography: 'Coastal/Maritime',
    purpose: 'Luxury & Prestige',
    accessibility: 'Scarce',
    durability: 'Imperishable',
    basePrice: 95,
    defaultElasticity: 0.45,
    spoilageRate: 0.0,
    transportWeight: 0.3,
    essentialTier: 3,
    priceFloor: 25,
    priceCeiling: 600,
  },
  Pearls: {
    commodity: 'Pearls',
    category: 'LUXURY',
    geography: 'Coastal/Maritime',
    purpose: 'Luxury & Prestige',
    accessibility: 'Exotic',
    durability: 'Imperishable',
    basePrice: 135,
    defaultElasticity: 0.35,
    spoilageRate: 0.0,
    transportWeight: 0.1,
    essentialTier: 3,
    priceFloor: 40,
    priceCeiling: 850,
  },
  Ivory: {
    commodity: 'Ivory',
    category: 'LUXURY',
    geography: 'Arid Steppe/Desert',
    purpose: 'Luxury & Prestige',
    accessibility: 'Exotic',
    durability: 'Imperishable',
    basePrice: 140,
    defaultElasticity: 0.35,
    spoilageRate: 0.0,
    transportWeight: 1.2,
    essentialTier: 3,
    priceFloor: 40,
    priceCeiling: 880,
  },
  Tapestries: {
    commodity: 'Tapestries',
    category: 'LUXURY',
    geography: 'Fertile Lowlands',
    purpose: 'Luxury & Prestige',
    accessibility: 'Scarce',
    durability: 'Semi-durable',
    basePrice: 88,
    defaultElasticity: 0.5,
    spoilageRate: 0.005,
    transportWeight: 1.5,
    essentialTier: 3,
    priceFloor: 24,
    priceCeiling: 540,
  },
  'Fine Saffron': {
    commodity: 'Fine Saffron',
    category: 'LUXURY',
    geography: 'Arid Steppe/Desert',
    purpose: 'Luxury & Prestige',
    accessibility: 'Exotic',
    durability: 'Semi-durable',
    basePrice: 165,
    defaultElasticity: 0.3,
    spoilageRate: 0.008,
    transportWeight: 0.1,
    essentialTier: 3,
    priceFloor: 50,
    priceCeiling: 1050,
  },
  'Myrrh & Resins': {
    commodity: 'Myrrh & Resins',
    category: 'LUXURY',
    geography: 'Arid Steppe/Desert',
    purpose: 'Medicinal & Sacred',
    accessibility: 'Exotic',
    durability: 'Semi-durable',
    basePrice: 65,
    defaultElasticity: 0.5,
    spoilageRate: 0.003,
    transportWeight: 0.5,
    essentialTier: 3,
    priceFloor: 18,
    priceCeiling: 410,
  },
  'Holy Relics': {
    commodity: 'Holy Relics',
    category: 'LUXURY',
    geography: 'River Basin',
    purpose: 'Medicinal & Sacred',
    accessibility: 'Scarce',
    durability: 'Imperishable',
    basePrice: 180,
    defaultElasticity: 0.25,
    spoilageRate: 0.0,
    transportWeight: 0.8,
    essentialTier: 3,
    priceFloor: 55,
    priceCeiling: 1100,
  },

  // --- BULLION ---
  Silver: {
    commodity: 'Silver',
    category: 'BULLION',
    geography: 'Highlands/Mountains',
    purpose: 'Luxury & Prestige',
    accessibility: 'Scarce',
    durability: 'Imperishable',
    basePrice: 70,
    defaultElasticity: 0.5,
    spoilageRate: 0.0,
    transportWeight: 1.5,
    essentialTier: 4,
    priceFloor: 20,
    priceCeiling: 450,
  },
  Gold: {
    commodity: 'Gold',
    category: 'BULLION',
    geography: 'Highlands/Mountains',
    purpose: 'Luxury & Prestige',
    accessibility: 'Exotic',
    durability: 'Imperishable',
    basePrice: 200,
    defaultElasticity: 0.3,
    spoilageRate: 0.0,
    transportWeight: 1.5,
    essentialTier: 4,
    priceFloor: 60,
    priceCeiling: 1200,
  },

  // --- 10 ESSENTIAL STRATEGIC, CIVIC, MEDICINAL & PLANTATION COMMODITIES ---
  'Tools & Ironware': {
    commodity: 'Tools & Ironware',
    category: 'MANUFACTURED',
    geography: 'Highlands/Mountains',
    purpose: 'Civic & Construction',
    accessibility: 'Regional',
    durability: 'Imperishable',
    basePrice: 26,
    defaultElasticity: 0.8,
    spoilageRate: 0.001,
    transportWeight: 1.8,
    essentialTier: 1,
    priceFloor: 7,
    priceCeiling: 160,
  },
  'Steel Arms & Armor': {
    commodity: 'Steel Arms & Armor',
    category: 'MANUFACTURED',
    geography: 'Highlands/Mountains',
    purpose: 'Military & Strategic',
    accessibility: 'Regional',
    durability: 'Imperishable',
    basePrice: 48,
    defaultElasticity: 0.65,
    spoilageRate: 0.001,
    transportWeight: 2.2,
    essentialTier: 1,
    priceFloor: 14,
    priceCeiling: 290,
  },
  'Bronze & Brassware': {
    commodity: 'Bronze & Brassware',
    category: 'MANUFACTURED',
    geography: 'Highlands/Mountains',
    purpose: 'Civic & Construction',
    accessibility: 'Regional',
    durability: 'Imperishable',
    basePrice: 34,
    defaultElasticity: 0.7,
    spoilageRate: 0.001,
    transportWeight: 2.0,
    essentialTier: 1,
    priceFloor: 10,
    priceCeiling: 210,
  },
  Saltpeter: {
    commodity: 'Saltpeter',
    category: 'RAW_MATERIAL',
    geography: 'Arid Steppe/Desert',
    purpose: 'Military & Strategic',
    accessibility: 'Regional',
    durability: 'Semi-durable',
    basePrice: 22,
    defaultElasticity: 0.7,
    spoilageRate: 0.004,
    transportWeight: 1.2,
    essentialTier: 2,
    priceFloor: 6,
    priceCeiling: 140,
  },
  Blackpowder: {
    commodity: 'Blackpowder',
    category: 'MANUFACTURED',
    geography: 'Highlands/Mountains',
    purpose: 'Military & Strategic',
    accessibility: 'Scarce',
    durability: 'Semi-durable',
    basePrice: 55,
    defaultElasticity: 0.55,
    spoilageRate: 0.006,
    transportWeight: 1.4,
    essentialTier: 2,
    priceFloor: 16,
    priceCeiling: 340,
  },
  'Paper & Codices': {
    commodity: 'Paper & Codices',
    category: 'MANUFACTURED',
    geography: 'River Basin',
    purpose: 'Civic & Construction',
    accessibility: 'Regional',
    durability: 'Semi-durable',
    basePrice: 30,
    defaultElasticity: 0.65,
    spoilageRate: 0.003,
    transportWeight: 0.5,
    essentialTier: 1,
    priceFloor: 8,
    priceCeiling: 185,
  },
  'Apothecary Remedies': {
    commodity: 'Apothecary Remedies',
    category: 'MANUFACTURED',
    geography: 'River Basin',
    purpose: 'Medicinal & Sacred',
    accessibility: 'Regional',
    durability: 'Semi-durable',
    basePrice: 38,
    defaultElasticity: 0.6,
    spoilageRate: 0.02,
    transportWeight: 0.4,
    essentialTier: 1,
    priceFloor: 10,
    priceCeiling: 240,
  },
  'Jewelry & Regalia': {
    commodity: 'Jewelry & Regalia',
    category: 'LUXURY',
    geography: 'Highlands/Mountains',
    purpose: 'Luxury & Prestige',
    accessibility: 'Exotic',
    durability: 'Imperishable',
    basePrice: 145,
    defaultElasticity: 0.4,
    spoilageRate: 0.0,
    transportWeight: 0.2,
    essentialTier: 3,
    priceFloor: 42,
    priceCeiling: 880,
  },
  'Cane Sugar': {
    commodity: 'Cane Sugar',
    category: 'ESSENTIAL_FOOD',
    geography: 'Arid Steppe/Desert',
    purpose: 'Staple Food',
    accessibility: 'Regional',
    durability: 'Semi-durable',
    basePrice: 28,
    defaultElasticity: 0.85,
    spoilageRate: 0.01,
    transportWeight: 0.9,
    essentialTier: 2,
    priceFloor: 7,
    priceCeiling: 175,
  },
  'Distilled Spirits': {
    commodity: 'Distilled Spirits',
    category: 'MANUFACTURED',
    geography: 'Coastal/Maritime',
    purpose: 'Staple Food',
    accessibility: 'Regional',
    durability: 'Imperishable',
    basePrice: 32,
    defaultElasticity: 0.75,
    spoilageRate: 0.001,
    transportWeight: 1.3,
    essentialTier: 1,
    priceFloor: 8,
    priceCeiling: 200,
  },
};

export const BASE_PRICES: Record<CommodityType, number> = Object.fromEntries(
  Object.entries(COMMODITIES).map(([k, v]) => [k, v.basePrice])
) as Record<CommodityType, number>;

const LEGACY_TRADE_GOOD_MAP: Record<string, CommodityType> = {
  'Salted Fish & Oil': 'Dried Fish',
  'Grain & Flour': 'Grain',
  'Fine Steel & Swords': 'Steel Arms & Armor',
  'Aged Cask Wine': 'Wine',
  'Timber & Resin': 'Timber',
  'Spices & Saffron': 'Spices',
  'Royal Purple Silk': 'Silk',
  'Silver Bullion': 'Silver',
  Weapons: 'Steel Arms & Armor',
  Armor: 'Steel Arms & Armor',
};
export function getFamineGrainPriceThreshold(): number {
  const base = COMMODITIES['Grain']?.basePrice ?? 10;
  return Math.max(3.2, base * 1.6);
}

export function isFamineGrainPrice(grainPrice: number): boolean {
  return grainPrice >= getFamineGrainPriceThreshold();
}
export function canonicalizeTradeGood(raw?: string): CommodityType {
  if (!raw) return 'Grain';
  const trimmed = raw.trim();
  if (LEGACY_TRADE_GOOD_MAP[trimmed]) return LEGACY_TRADE_GOOD_MAP[trimmed];
  if ((COMMODITIES as Record<string, unknown>)[trimmed]) return trimmed as CommodityType;
  return 'Grain';
}

// ============================================================================
// 2. EQUILIBRIUM & PRICE RESOLUTION
// ============================================================================

export function calculateMarketPrice(
  market: CommodityMarket,
  inflationFactor: number = 1.0,
  damping: number = 0.20
): number {
  const meta = COMMODITIES[market.commodity];
  const effectiveSupply = market.monthlyProduction + Math.max(0, market.stockpile * 0.22) + 0.001;
  const effectiveDemand = market.monthlyConsumption + 0.001;

  const pressureRatio = effectiveDemand / effectiveSupply;
  const targetPrice = meta.basePrice * Math.pow(pressureRatio, meta.defaultElasticity) * inflationFactor;

  const rawAdjusted = market.currentPrice + (targetPrice - market.currentPrice) * damping;
  const floor = market.priceFloor || meta.priceFloor;
  const ceiling = market.priceCeiling || meta.priceCeiling;

  return Math.min(ceiling, Math.max(floor, Math.round(rawAdjusted * 10) / 10));
}

export function updateBurgFoodSecurity(burgMarket: BurgMarket, worldBurg?: Burg): void {
  const grain = burgMarket.markets['Grain'];
  const livestock = burgMarket.markets['Livestock'];
  const fish = burgMarket.markets['Dried Fish'];
  const cheese = burgMarket.markets['Cheese'];

  const totalFoodStock =
    (grain?.stockpile || 0) +
    (livestock?.stockpile || 0) +
    (fish?.stockpile || 0) * 0.7 +
    (cheese?.stockpile || 0) * 0.5;
  const monthlyDemand =
    (grain?.monthlyConsumption || 0) +
      (livestock?.monthlyConsumption || 0) +
      (fish?.monthlyConsumption || 0) * 0.7 +
      (cheese?.monthlyConsumption || 0) * 0.5 || 12;
  const monthlySupply =
    (grain?.monthlyProduction || 0) +
    (livestock?.monthlyProduction || 0) +
    (fish?.monthlyProduction || 0) * 0.7 +
    (cheese?.monthlyProduction || 0) * 0.5;

  const monthsRemaining = Math.round((totalFoodStock / monthlyDemand) * 10) / 10;
  burgMarket.monthsOfFoodReserves = monthsRemaining;

  let state: FoodSecurityState = 'SECURE';
  if (monthsRemaining >= 6.0) state = 'SECURE';
  else if (monthsRemaining >= 3.0) state = 'STRAINED';
  else if (monthsRemaining >= 1.0) state = 'RATIONED';
  else if (monthlySupply >= monthlyDemand * 1.15 && (grain?.currentPrice ?? 10) < getFamineGrainPriceThreshold()) {
    state = 'RATIONED';
  } else {
    state = 'FAMINE';
  }

  burgMarket.foodSecurity = state;
  burgMarket.isStarving = state === 'FAMINE';

  if (worldBurg) {
    worldBurg.foodSecurity = state;
    worldBurg.monthsOfFoodReserves = monthsRemaining;
    worldBurg.isStarving = burgMarket.isStarving;
  }
}

// ============================================================================
// 3. FACTORY INITIALIZATION
// ============================================================================

export function createDefaultBurgMarket(
  burgId: string,
  burgName: string,
  initialWorkingCapital: number = 180
): BurgMarket {
  const markets = {} as Record<CommodityType, CommodityMarket>;
  const activeCommodities = getActiveCommodities();

  for (const [key, meta] of Object.entries(activeCommodities)) {
    const comm = key as CommodityType;
    markets[comm] = {
      commodity: comm,
      basePrice: meta.basePrice,
      currentPrice: meta.basePrice,
      lastMonthPrice: meta.basePrice,
      stockpile: 40 + Math.floor(counterUnit('market_init', 'economy_market', burgId, 0, `stock:${comm}`) * 25),
      maxStockpileCapacity: 1200,
      monthlyProduction: 8 + Math.floor(counterUnit('market_init', 'economy_market', burgId, 0, `prod:${comm}`) * 6),
      monthlyConsumption: 8 + Math.floor(counterUnit('market_init', 'economy_market', burgId, 0, `cons:${comm}`) * 5),
      elasticity: meta.defaultElasticity,
      priceFloor: meta.priceFloor,
      priceCeiling: meta.priceCeiling,
    };
  }

  // Ensure food stockpiles start healthy
  markets['Grain'].stockpile = 80 + Math.floor(counterUnit('market_init', 'economy_market', burgId, 0, 'grain_init') * 40);
  markets['Livestock'].stockpile = 50 + Math.floor(counterUnit('market_init', 'economy_market', burgId, 0, 'livestock_init') * 30);

  const floatVal = Math.max(120, Math.round(initialWorkingCapital));

  const burgMarket: BurgMarket = {
    burgId,
    burgName,
    markets,
    tariffRate: 0.05,
    isStarving: false,
    foodSecurity: 'SECURE',
    monthsOfFoodReserves: 9,
    tradeConnectivity: 1.0,
    totalMarketVolume: 0,
    connectedBurgIds: [],
    treasury: floatVal,
    workingCapitalFloat: floatVal,
  };

  updateBurgFoodSecurity(burgMarket);
  return burgMarket;
}

export function createDefaultBanks(): BankInstitution[] {
  return [
    {
      id: 'bank_vane',
      name: 'House of Vane Bank & Bourse',
      headquartersBurgId: 'burg_1',
      treasury: 3200,
      baseInterestRate: 0.075,
      activeLoans: [],
      isSolvent: true,
      specialty: 'merchant_bourse',
      liquidityRatio: 1.0,
      syndicateShares: [
        { syndicateHouse: 'House of Vane', capitalPledged: 2100, dividendShare: 0.65 },
        { syndicateHouse: 'Harbor Draper Syndicate', capitalPledged: 1100, dividendShare: 0.35 },
      ],
      pledgedCollaterals: [],
      hostileRealmIds: [],
      opinionOfCrown: 25,
      patricianCharacterId: 'patrician_1',
      patricianName: 'Lord Lorenzo Vane',
      houseName: 'House of Vane',
      patricianTitle: 'Grand Prior of Coin',
      reputationDescription: 'Calculating and merciless with delinquent sovereigns; generous to loyal crowns.',
    },
    {
      id: 'bank_ironweavers',
      name: 'The Iron Guild Creditors',
      headquartersBurgId: 'burg_2',
      treasury: 2400,
      baseInterestRate: 0.105,
      activeLoans: [],
      isSolvent: true,
      specialty: 'mining_consortium',
      liquidityRatio: 1.0,
      syndicateShares: [
        { syndicateHouse: 'The Ironweavers', capitalPledged: 1450, dividendShare: 0.6 },
        { syndicateHouse: 'Deep-Vein Smelters', capitalPledged: 950, dividendShare: 0.4 },
      ],
      pledgedCollaterals: [],
      hostileRealmIds: [],
      opinionOfCrown: 10,
      patricianCharacterId: 'patrician_2',
      patricianName: 'Master Jakob Ironweaver',
      houseName: 'The Ironweavers',
      patricianTitle: 'High Syndic',
      reputationDescription: 'Backed by mining conglomerates; holds vast mortgage rights across the western marches.',
    },
  ];
}

export function createWorldBanks(world: WorldState): BankInstitution[] {
  const burgs = world.burgs || [];
  const realms = world.realms || [];
  const religions = world.religions || [];
  const seed = world.settings?.seed || 'realmsmith';
  const rng = new PRNG(`world_banks_${seed}`);

  const ports = [...burgs]
    .filter((b) => b.type === 'Trade Port' || b.type === 'Fishing Port' || b.tier === 'port')
    .sort((a, b) => (b.population || 0) - (a.population || 0));
  const metropolises = [...burgs].sort(
    (a, b) => ((b.population || 0) + (b.developmentLevel || 0) * 180) - ((a.population || 0) + (a.developmentLevel || 0) * 180)
  );
  const miningHubs = [...burgs]
    .filter((b) => (b.mines || []).some((m) => !m.exhausted))
    .sort((a, b) => (b.mineRoyaltyBonus || 0) - (a.mineRoyaltyBonus || 0));
  const holyHubs = [...burgs]
    .filter((b) => b.isHolySite || b.type === 'Ancient Sanctuary')
    .sort((a, b) => (b.population || 0) - (a.population || 0));
  const inlandTowns = [...burgs]
    .filter((b) => b.type === 'Market Town' || b.type === 'Royal Metropolis')
    .sort((a, b) => (b.tradeVolume || 0) - (a.tradeVolume || 0));

  const primaryBourseBurg = ports[0] || metropolises[0] || burgs[0];
  const miningBurg = miningHubs[0] || metropolises.find((b) => b.id !== primaryBourseBurg?.id) || burgs[1] || primaryBourseBurg;
  const maritimeBurg =
    ports.find((b) => b.id !== primaryBourseBurg?.id && b.id !== miningBurg?.id) ||
    metropolises.find((b) => b.id !== primaryBourseBurg?.id && b.id !== miningBurg?.id) ||
    primaryBourseBurg;
  const holyBurg =
    holyHubs[0] ||
    metropolises.find((b) => b.id !== primaryBourseBurg?.id && b.id !== maritimeBurg?.id) ||
    primaryBourseBurg;
  const inlandBurg =
    inlandTowns.find((b) => b.id !== primaryBourseBurg?.id && b.id !== miningBurg?.id && b.id !== maritimeBurg?.id) ||
    burgs.find((b) => b.id !== primaryBourseBurg?.id) ||
    primaryBourseBurg;

  const usedHouses = new Set<string>();
  const usedFirsts = new Set<string>();

  const pickChar = (cult: string | undefined, tag: string, preferredGender?: 'male' | 'female') => {
    const gender: 'male' | 'female' = preferredGender || (rng.next() < 0.42 ? 'female' : 'male');
    const first = generateCultureAwareFirstName(cult, gender, usedFirsts, `${seed}_bank_f_${tag}`);
    const house = generateCultureAwareHouseName(cult, usedHouses, undefined, `${seed}_bank_h_${tag}`);
    usedFirsts.add(first.toLowerCase());
    usedHouses.add(house.toLowerCase());
    return { first, house, gender };
  };

  const randTreasury = (min: number, max: number) => Math.round((min + rng.next() * (max - min)) / 50) * 50;
  const randRate = (min: number, max: number) => Number((min + rng.next() * (max - min)).toFixed(3));
  const pickFrom = <T>(arr: readonly T[]): T => arr[Math.floor(rng.next() * arr.length)];

  const banks: BankInstitution[] = [];

  // 1. Primary Merchant Bourse
  {
    const cult = primaryBourseBurg?.culture || realms[0]?.culture;
    const founder = pickChar(cult, 'bourse_lead');
    const partner = pickChar(cult, 'bourse_partner');
    const treasury = randTreasury(2450, 3950);
    const leadShare = Number((0.55 + rng.next() * 0.16).toFixed(2));
    const leadCap = Math.round(treasury * leadShare);
    const titleStr = founder.gender === 'female' ? 'Lady' : 'Lord';
    const bourseName = rng.next() < 0.55
      ? `House ${founder.house} Bank & Bourse`
      : `${primaryBourseBurg?.name || founder.house} Grand Bourse`;
    banks.push({
      id: 'bank_vane',
      name: bourseName,
      headquartersBurgId: primaryBourseBurg?.id || 'burg_1',
      regionalFocusRealmId: primaryBourseBurg?.stateId,
      treasury,
      baseInterestRate: randRate(0.062, 0.088),
      activeLoans: [],
      isSolvent: true,
      specialty: 'merchant_bourse',
      liquidityRatio: 1.0,
      syndicateShares: [
        { syndicateHouse: `House ${founder.house}`, capitalPledged: leadCap, dividendShare: leadShare },
        { syndicateHouse: `${partner.house} Draper Syndicate`, capitalPledged: treasury - leadCap, dividendShare: Number((1 - leadShare).toFixed(2)) },
      ],
      pledgedCollaterals: [],
      hostileRealmIds: [],
      opinionOfCrown: Math.round(14 + rng.next() * 20),
      patricianCharacterId: 'patrician_1',
      patricianName: `${titleStr} ${founder.first} ${founder.house}`,
      houseName: founder.house,
      patricianTitle: pickFrom(['Grand Prior of Coin', 'Chancellor of Bills', 'High Bursar']),
      reputationDescription: 'Calculating and merciless with delinquent sovereigns; generous to loyal crowns.',
    });
  }

  // 2. Mining Consortium Bank
  {
    const cult = miningBurg?.culture || realms[0]?.culture;
    const founder = pickChar(cult, 'mining_lead');
    const partner = pickChar(cult, 'mining_partner');
    const treasury = randTreasury(1900, 3100);
    const leadShare = Number((0.54 + rng.next() * 0.14).toFixed(2));
    const leadCap = Math.round(treasury * leadShare);
    const miningNames = [
      `The ${founder.house} Ore-Guild Creditors`,
      `${miningBurg?.name || founder.house} Smelters Bank`,
      `${founder.house} Deep-Vein Syndicate`,
    ];
    const honorific = founder.gender === 'female' ? 'Mistress' : 'Master';
    banks.push({
      id: 'bank_ironweavers',
      name: pickFrom(miningNames),
      headquartersBurgId: miningBurg?.id || primaryBourseBurg?.id || 'burg_2',
      regionalFocusRealmId: miningBurg?.stateId,
      treasury,
      baseInterestRate: randRate(0.086, 0.118),
      activeLoans: [],
      isSolvent: true,
      specialty: 'mining_consortium',
      liquidityRatio: 1.0,
      syndicateShares: [
        { syndicateHouse: `House ${founder.house}`, capitalPledged: leadCap, dividendShare: leadShare },
        { syndicateHouse: `${partner.house} Deep-Vein Smelters`, capitalPledged: treasury - leadCap, dividendShare: Number((1 - leadShare).toFixed(2)) },
      ],
      pledgedCollaterals: [],
      hostileRealmIds: [],
      opinionOfCrown: Math.round(6 + rng.next() * 16),
      patricianCharacterId: 'patrician_2',
      patricianName: `${honorific} ${founder.first} ${founder.house}`,
      houseName: founder.house,
      patricianTitle: pickFrom(['High Syndic', 'Warden of Bullion', 'Chief Assayer']),
      reputationDescription: 'Backed by mining conglomerates; holds vast mortgage rights across ore-rich marches.',
    });
  }

  // 3. Maritime Exchange Bank
  if (maritimeBurg) {
    const marActor = pickChar(maritimeBurg.culture, 'maritime');
    const partner = pickChar(maritimeBurg.culture, 'maritime_p');
    const treasury = randTreasury(1750, 2850);
    const leadShare = Number((0.56 + rng.next() * 0.12).toFixed(2));
    const leadCap = Math.round(treasury * leadShare);
    banks.push({
      id: 'bank_maritime_compass',
      name: rng.next() < 0.6 ? `${marActor.house} Maritime Exchange` : `${maritimeBurg.name} Harbor Compass`,
      headquartersBurgId: maritimeBurg.id,
      regionalFocusRealmId: maritimeBurg.stateId,
      treasury,
      baseInterestRate: randRate(0.07, 0.102),
      activeLoans: [],
      isSolvent: true,
      specialty: 'maritime_exchange',
      liquidityRatio: 1.0,
      syndicateShares: [
        { syndicateHouse: `House ${marActor.house}`, capitalPledged: leadCap, dividendShare: leadShare },
        { syndicateHouse: `House ${partner.house}`, capitalPledged: treasury - leadCap, dividendShare: Number((1 - leadShare).toFixed(2)) },
      ],
      pledgedCollaterals: [],
      hostileRealmIds: [],
      opinionOfCrown: Math.round(10 + rng.next() * 18),
      patricianCharacterId: 'patrician_maritime',
      patricianName: `Syndic ${marActor.first} ${marActor.house}`,
      houseName: marActor.house,
      patricianTitle: marActor.gender === 'female' ? 'Mistress of Bills' : 'Admiral of Bills',
      reputationDescription: 'Underwrites maritime charters, harbor warehouses, and port customs notes.',
    });
  }

  // 4. Sacred Order Treasury (only militant if at least one faith sponsors Sacred Military Orders; otherwise Monastic Almonry Endowment)
  const militantFaith = religions.find((rel) => isReligionMilitantForOrder(world, rel));
  const patronFaith = militantFaith || religions[0];
  if (holyBurg || patronFaith) {
    const orderCult = holyBurg?.culture || realms[0]?.culture;
    const preceptor = pickChar(orderCult, 'order', militantFaith ? 'male' : undefined);
    const faithLabel = patronFaith?.name || 'Sacred Crown';
    const preceptoryBurgIds = holyHubs.slice(0, 4).map((b) => b.id);
    if (holyBurg && !preceptoryBurgIds.includes(holyBurg.id)) preceptoryBurgIds.unshift(holyBurg.id);
    const treasury = randTreasury(1950, 3150);
    const leadCap = Math.round(treasury * 0.72);
    if (militantFaith) {
      banks.push({
        id: 'bank_sacred_order',
        name: `Preceptory Treasury of ${faithLabel}`,
        headquartersBurgId: holyBurg?.id || primaryBourseBurg?.id || 'burg_1',
        regionalFocusRealmId: holyBurg?.stateId,
        treasury,
        baseInterestRate: randRate(0.056, 0.082),
        activeLoans: [],
        isSolvent: true,
        specialty: 'military_order',
        isMilitaryOrder: true,
        orderPatronFaithId: militantFaith.id,
        preceptoryBurgIds,
        liquidityRatio: 1.0,
        syndicateShares: [
          { syndicateHouse: `Order of ${faithLabel}`, capitalPledged: leadCap, dividendShare: 0.72 },
          { syndicateHouse: `Chapter of ${preceptor.house}`, capitalPledged: treasury - leadCap, dividendShare: 0.28 },
        ],
        pledgedCollaterals: [],
        hostileRealmIds: [],
        opinionOfCrown: Math.round(10 + rng.next() * 16),
        patricianCharacterId: 'patrician_order',
        patricianName: `Grand Treasurer ${preceptor.first} ${preceptor.house}`,
        houseName: preceptor.house,
        patricianTitle: 'Grand Preceptor',
        reputationDescription: 'Pious knightly treasury offering low rates to orthodox crowns while boycotting heretics.',
      });
    } else {
      banks.push({
        id: 'bank_sacred_order',
        name: `Abbey Endowment of ${holyBurg?.name || faithLabel}`,
        headquartersBurgId: holyBurg?.id || primaryBourseBurg?.id || 'burg_1',
        regionalFocusRealmId: holyBurg?.stateId,
        treasury,
        baseInterestRate: randRate(0.06, 0.085),
        activeLoans: [],
        isSolvent: true,
        specialty: 'regional_clearinghouse',
        isMilitaryOrder: false,
        orderPatronFaithId: patronFaith?.id,
        liquidityRatio: 1.0,
        syndicateShares: [
          { syndicateHouse: `Sanctuary of ${faithLabel}`, capitalPledged: leadCap, dividendShare: 0.72 },
          { syndicateHouse: `Chapter of ${preceptor.house}`, capitalPledged: treasury - leadCap, dividendShare: 0.28 },
        ],
        pledgedCollaterals: [],
        hostileRealmIds: [],
        opinionOfCrown: Math.round(12 + rng.next() * 14),
        patricianCharacterId: 'patrician_order',
        patricianName: `${preceptor.gender === 'female' ? 'Abbess' : 'Abbot'} ${preceptor.first} ${preceptor.house}`,
        houseName: preceptor.house,
        patricianTitle: 'Almoner-Bursar',
        reputationDescription: 'Monastic endowment extending modest reconstruction credit and parish granary bonds.',
      });
    }
  }

  // 5. Lombard Pledge-House
  if (inlandBurg) {
    const lombard = pickChar(inlandBurg.culture, 'lombard');
    const coSyndic = pickChar(inlandBurg.culture, 'lombard_co');
    const treasury = randTreasury(1400, 2350);
    const leadShare = Number((0.55 + rng.next() * 0.14).toFixed(2));
    const leadCap = Math.round(treasury * leadShare);
    const lombardStyle = rng.next() < 0.55
      ? `${inlandBurg.name} Lombard & Pledge-House`
      : `${lombard.house} Granary & Pawn-House`;
    const honorific = lombard.gender === 'female' ? 'Lady' : 'Lord';
    banks.push({
      id: 'bank_lombard_granary',
      name: lombardStyle,
      headquartersBurgId: inlandBurg.id,
      regionalFocusRealmId: inlandBurg.stateId,
      treasury,
      baseInterestRate: randRate(0.102, 0.138),
      activeLoans: [],
      isSolvent: true,
      specialty: 'lombard_broker',
      liquidityRatio: 1.0,
      syndicateShares: [
        { syndicateHouse: `House ${lombard.house}`, capitalPledged: leadCap, dividendShare: leadShare },
        { syndicateHouse: `House ${coSyndic.house}`, capitalPledged: treasury - leadCap, dividendShare: Number((1 - leadShare).toFixed(2)) },
      ],
      pledgedCollaterals: [],
      hostileRealmIds: [],
      opinionOfCrown: Math.round(2 + rng.next() * 14),
      patricianCharacterId: 'patrician_lombard',
      patricianName: `${honorific} ${lombard.first} ${lombard.house}`,
      houseName: lombard.house,
      patricianTitle: lombard.gender === 'female' ? 'Mistress of Pawns' : 'Master of Pawns',
      reputationDescription: 'Finances high-risk border campaigns and distress bonds in exchange for steep collateral.',
    });
  }

  // 6-7. Regional Clearinghouses anchored to distinct kingdoms not yet hosting a bank HQ
  const hostedRealmIds = new Set(banks.map((b) => b.regionalFocusRealmId).filter(Boolean));
  const candidateRealms = realms.filter(
    (r) => !hostedRealmIds.has(r.id) && burgs.some((b) => b.stateId === r.id)
  );
  const regionalLimit = realms.length >= 6 ? 2 : realms.length >= 4 ? 1 : 0;
  for (let i = 0; i < Math.min(regionalLimit, candidateRealms.length); i++) {
    const regRealm = candidateRealms[i];
    const seat =
      burgs.find((b) => b.id === regRealm.capitalBurgId) ||
      burgs.find((b) => b.stateId === regRealm.id);
    if (!seat) continue;
    const broker = pickChar(regRealm.culture, `reg_${i}`);
    const junior = pickChar(regRealm.culture, `reg_jr_${i}`);
    const treasury = randTreasury(1550, 2550);
    const leadShare = Number((0.56 + rng.next() * 0.14).toFixed(2));
    const leadCap = Math.round(treasury * leadShare);
    banks.push({
      id: `bank_regional_${regRealm.id}`,
      name: `${broker.house} Clearinghouse of ${seat.name}`,
      headquartersBurgId: seat.id,
      regionalFocusRealmId: regRealm.id,
      treasury,
      baseInterestRate: randRate(0.074, 0.106),
      activeLoans: [],
      isSolvent: true,
      specialty: 'regional_clearinghouse',
      liquidityRatio: 1.0,
      syndicateShares: [
        { syndicateHouse: `House ${broker.house}`, capitalPledged: leadCap, dividendShare: leadShare },
        { syndicateHouse: `House ${junior.house}`, capitalPledged: treasury - leadCap, dividendShare: Number((1 - leadShare).toFixed(2)) },
      ],
      pledgedCollaterals: [],
      hostileRealmIds: [],
      opinionOfCrown: Math.round(12 + rng.next() * 16),
      patricianCharacterId: `patrician_reg_${i + 1}`,
      patricianName: `Factor ${broker.first} ${broker.house}`,
      houseName: broker.house,
      patricianTitle: broker.gender === 'female' ? 'Mistress of the Clearinghouse' : 'Master of the Clearinghouse',
      reputationDescription: `Regional mercantile consortium financing caravans and royal charters across ${regRealm.name}.`,
    });
  }

  return banks;
}

// ============================================================================
// 4. FISCAL PROFILES & MONETARY POLICY
// ============================================================================

export interface FiscalLookupContext {
  siegedBurgIds?: Set<string>;
  siegedBurgNames?: string[];
  ownActiveArmiesByLeader?: Map<string, NonNullable<WorldState['armies']>>;
  econProfilesByBurgId?: Map<string, ReturnType<typeof computeSettlementEconomicProfile>>;
  ledgerByBurgId?: Map<string, ReturnType<typeof calculateBurgEconomicLedger>>;
  occupiedBurgIds?: Set<string>;
  livingChildrenByParentId?: Map<string, Character[]>;
  atWarRealmIds?: Set<string>;
}

export function calculateFiscalProfile(
  ruler: Character,
  world: WorldState,
  economy: EconomyState,
  idx?: WorldTickIndex,
  fiscalCtx?: FiscalLookupContext
): FiscalProfile {
  let stewBonus = 0.0;
  let econMultiplier = 1.0;
  const seenTraits = new Set<string>();
  const applyTrait = (t: string | undefined) => {
    if (!t || seenTraits.has(t)) return;
    seenTraits.add(t);
    const def = getV17Trait(t);
    if (!def) return;
    if (def.stats?.STEWARDSHIP !== undefined) stewBonus += def.stats.STEWARDSHIP;
    if (def.hooks?.ECONOMY !== undefined) econMultiplier *= def.hooks.ECONOMY;
  };
  const applyTraitList = (list: string[] | undefined) => {
    if (!list) return;
    for (let i = 0; i < list.length; i++) applyTrait(list[i]);
  };
  applyTraitList(ruler.v17Traits);
  applyTraitList(ruler.personalityTraits);
  applyTraitList(ruler.congenitalTraits);
  applyTraitList(ruler.physicalHealthTraits);
  applyTraitList(ruler.commanderTraits);
  applyTraitList(ruler.lifestyleTraits);
  applyTrait(ruler.educationTrait);
  applyTrait(ruler.statusTrait);

  // 1. REAL DEMESNE EXTRACTION (Capped workingFloat so large capitals never zero out taxes)
  const personallyHeld = idx
    ? idx.burgsByOwner.get(ruler.id) || []
    : (world.burgs || []).filter((b) => b.ownerId === ruler.id);

  let demesne = 0;
  let totalFiefCoffers = 0;
  const activeSieges = world.activeSieges || [];
  const siegedBurgNames = fiscalCtx?.siegedBurgNames;
  const hasSiegedBurgNames = Boolean(siegedBurgNames && siegedBurgNames.length > 0);
  const resolveEconProfile = (b: Burg) => {
    let ep = fiscalCtx?.econProfilesByBurgId?.get(b.id);
    if (!ep) {
      ep = computeSettlementEconomicProfile(b);
      fiscalCtx?.econProfilesByBurgId?.set(b.id, ep);
    }
    return ep;
  };
  const resolveLedger = (b: Burg) => {
    if (b.economicLedger) return b.economicLedger;
    const cached = fiscalCtx?.ledgerByBurgId?.get(b.id);
    if (cached) return cached;
    const computed = calculateBurgEconomicLedger(b, world, {
      realm: idx?.realmById.get(b.stateId),
      isOccupied: fiscalCtx?.occupiedBurgIds ? fiscalCtx.occupiedBurgIds.has(b.id) : undefined,
      econProfile: resolveEconProfile(b),
    });
    fiscalCtx?.ledgerByBurgId?.set(b.id, computed);
    return computed;
  };

  for (const b of personallyHeld) {
    const bMkt = economy.burgMarkets?.[b.id];
    const defaultFloat = Math.max(120, Math.round((b.developmentLevel || 30) * 8 + (b.population || 3000) * 0.018));
    if (b.treasury === undefined) {
      b.treasury = bMkt?.treasury ?? Math.max(180, Math.round((b.developmentLevel || 30) * 14 + (b.population || 5000) * 0.032));
    }
    const workingFloat = Math.min(480, bMkt?.workingCapitalFloat ?? defaultFloat);
    totalFiefCoffers += b.treasury;

    const isUnderSiege = fiscalCtx?.siegedBurgIds
      ? fiscalCtx.siegedBurgIds.has(b.id) ||
        (hasSiegedBurgNames && siegedBurgNames!.some((hn) => hn.includes(b.name)))
      : activeSieges.some((s) => s.holdingId === b.id || s.holdingName.includes(b.name));
    const siegeFactor = isUnderSiege ? 0.35 : 1.0;
    const famineFactor = b.isStarving || b.foodSecurity === 'FAMINE' ? 0.60 : 1.0;
    const strikeFactor = (b.unrest || 0) >= 75 ? 0.35 : 1.0;
    // Note: calculateBurgEconomicLedger already incorporates SettlementEconomicProfile taxBonus,
    // taxEfficiencyMult, tradeVolumeMult, and devastationMult — avoid double-counting.
    const severeDevastationExtra = (b.devastation || 0) >= 55 ? 0.85 : 1.0;

    const bRealm = idx ? idx.realmById.get(b.stateId) : world.realms?.find((r) => r.id === b.stateId);
    const bAuthority = bRealm?.realmLaws?.authority || world.realmLaws?.authority;
    const authorityTaxMult =
      bAuthority === 'Absolute' ? 1.15 : bAuthority === 'High' ? 1.08 : bAuthority === 'Autonomous' ? 0.85 : 0.95;

    const ledger = resolveLedger(b);
    const townRev = ledger.totalRevenue * siegeFactor * famineFactor * strikeFactor * severeDevastationExtra;
    const targetTax = townRev * 0.20 * (1.0 + stewBonus) * econMultiplier * authorityTaxMult;
    const minFloorTax = Math.min(Math.max(0, b.treasury) * 0.12, targetTax * 0.35);

    const taxableSurplus = Math.max(0, b.treasury - workingFloat);
    const extractedTax = Math.max(minFloorTax, Math.min(taxableSurplus, targetTax));
    demesne += extractedTax;
  }

  // 2. VASSAL TITHES (Fixes the 0.075 * 0.14 = 1.05% double-fraction bug)
  const computeSingleVassalTribute = (v: Character, liegeId: string): number => {
    const vBurgs = idx
      ? idx.burgsByOwner.get(v.id) || []
      : (world.burgs || []).filter((b) => b.ownerId === v.id);
    if (vBurgs.length === 0) return 0;
    let vFiefYield = 0;
    for (const vb of vBurgs) {
      const vl = resolveLedger(vb);
      vFiefYield += vl.totalRevenue * 0.22;
    }
    const vTierFloor =
      v.titleTier === 'Duke'
        ? 2.4
        : v.titleTier === 'Count'
        ? 1.2
        : v.titleTier === 'Mayor'
        ? 0.6
        : v.titleTier === 'Baron'
        ? 0.5
        : 0;
    const vOp = v.opinions?.[liegeId] ?? 15;
    const compliance = vOp >= 40 ? 1.15 : vOp <= -30 ? 0.60 : vOp < 0 ? 0.85 : 1.0;
    const targetTribute = (vFiefYield * 0.36 + vTierFloor) * compliance;
    return Math.min(Math.max(0, ((v.treasury || 0) + vFiefYield) * 0.35), targetTribute);
  };

  const vassals = idx
    ? idx.vassalsByLiege.get(ruler.id) || []
    : (world.characters || []).filter((c) => c.liegeId === ruler.id && c.isAlive);
  let tribute = 0;
  for (const v of vassals) {
    tribute += computeSingleVassalTribute(v, ruler.id);
  }

  const rawLiege = ruler.liegeId
    ? idx
      ? idx.charById.get(ruler.liegeId)
      : (world.characters || []).find((c) => c.id === ruler.liegeId)
    : undefined;
  const liegeChar = rawLiege && rawLiege.isAlive !== false ? rawLiege : undefined;
  const tributeOwedToLiege = liegeChar ? computeSingleVassalTribute(ruler, liegeChar.id) : 0;

  // 3. MUNICIPAL TARIFFS & CUSTOMS (scaled by bespoke trade & commercial development)
  let tariffs = 0;
  if (!ruler.isImprisoned && !ruler.isBanished && economy.burgMarkets) {
    for (const b of personallyHeld) {
      const m = economy.burgMarkets[b.id];
      if (!m) continue;
      const bProf = resolveEconProfile(b);
      const localTariff = Math.min(
        24,
        m.totalMarketVolume * (m.tariffRate || 0.05) * 0.015 * Math.min(1.6, bProf.tradeVolumeMult)
      );
      tariffs += Math.min(Math.max(0, (b.treasury || 0) * 0.18), localTariff);
    }
    if (ruler.role === 'Monarch' && ruler.realmId) {
      const heldIds = new Set(personallyHeld.map((b) => b.id));
      const realmBurgsList = idx
        ? idx.burgsByRealm.get(ruler.realmId) || []
        : (world.burgs || []).filter((x) => x.stateId === ruler.realmId);
      let nonHeldCustoms = 0;
      for (const b of realmBurgsList) {
        if (heldIds.has(b.id)) continue;
        const m = economy.burgMarkets[b.id];
        if (m) {
          const bProf = resolveEconProfile(b);
          nonHeldCustoms +=
            m.totalMarketVolume * (m.tariffRate || 0.05) * 0.006 * Math.min(1.5, bProf.tradeVolumeMult);
        }
      }
      tariffs += Math.min(34, nonHeldCustoms);
    }
  }

  const isCouncilOrGuard =
    [
      'Chancellor',
      'Marshal',
      'Steward',
      'Spymaster',
      'Court Chaplain',
      'Hand of the King',
      'Master of Coin',
      'Court Champion',
      'Captain of the Guard',
    ].includes(ruler.role) || ruler.courtPosition?.orbit === 'INNER_RING';
  const courtStipend =
    personallyHeld.length === 0 &&
    vassals.length === 0 &&
    !ruler.isImprisoned &&
    !ruler.isBanished &&
    isCouncilOrGuard
      ? 2.5
      : 0;

  const coinPurity = economy.realmCoinPurity?.[ruler.realmId || ''] ?? 1.0;
  const inflationFactor = Math.round((1.0 / Math.max(0.2, coinPurity)) * 100) / 100;
  const expenseInflationMult = Math.min(2.2, Math.sqrt(inflationFactor));

  const fiscalStance = ruler.fiscalStance || 'Balanced';
  const stanceMult = fiscalStance === 'Austerity' ? 0.72 : fiscalStance === 'Lavish' ? 1.45 : 1.0;
  const allTraits = [
    ...(ruler.personalityTraits || []),
    ...(ruler.lifestyleTraits || []),
    ...(ruler.v17Traits || []),
  ];
  let traitSpendMult = 1.0;
  for (const t of allTraits) {
    if (['Generous', 'Gluttonous', 'Profligate', 'Lustful', 'Gregarious', 'Ambitious', 'Comfort Eater', 'Rakish'].includes(t)) {
      traitSpendMult += 0.14;
    } else if (['Greedy', 'Temperate', 'Content', 'Diligent', 'Shy', 'Reclusive'].includes(t)) {
      traitSpendMult -= 0.1;
    }
  }
  traitSpendMult = Math.max(0.65, Math.min(1.85, traitSpendMult));

  // 4. MILITARY, NAVAL TRANSPORT & COURT EXPENSES
  const hasRaisedLevies = personallyHeld.some((b) => b.leviesRaised);
  const baseMaAUpkeep = (ruler.menAtArms ?? 0) * 0.011;
  const ownActiveArmies = fiscalCtx?.ownActiveArmiesByLeader
    ? fiscalCtx.ownActiveArmiesByLeader.get(ruler.id) || []
    : (world.armies || []).filter(
        (a) =>
          !a.isReturning &&
          (a.attackerId === ruler.id || (!a.attackerId && a.commanderId === ruler.id))
      );
  const fieldedSoldiers = ownActiveArmies.reduce((acc, a) => acc + Math.max(0, a.strength || 0), 0);
  const largeHostSurcharge = fieldedSoldiers > 20000 ? (fieldedSoldiers - 20000) * 0.006 : 0;
  const activeFieldUpkeep = fieldedSoldiers * 0.011 + largeHostSurcharge;
  const armyUpkeep =
    ((hasRaisedLevies ? baseMaAUpkeep * 1.45 : baseMaAUpkeep) + activeFieldUpkeep) *
    expenseInflationMult;

  const navalTransportUpkeep =
    ownActiveArmies
      .filter((a) => a.isEmbarked)
      .reduce((acc, a) => acc + (Math.max(0, a.strength || 0) / 100) * 3.5, 0) *
    expenseInflationMult;

  const vaultCap = ruler.treasuryCap ?? getDefaultVaultCap(ruler);
  const currentReserves = Math.max(0, ruler.treasury || 0);
  const reserveRatio = currentReserves / Math.max(1, vaultCap);
  const austerityTier: 'none' | 'tightening' | 'retrenchment' =
    reserveRatio < 0.1 ? 'retrenchment' : reserveRatio < 0.25 ? 'tightening' : 'none';
  const austerityCourtMult =
    austerityTier === 'retrenchment' ? 0.45 : austerityTier === 'tightening' ? 0.72 : 1.0;
  const austerityHouseholdMult =
    austerityTier === 'retrenchment' ? 0.55 : austerityTier === 'tightening' ? 0.8 : 1.0;
  const austerityShockMult =
    austerityTier === 'retrenchment' ? 0.25 : austerityTier === 'tightening' ? 0.55 : 1.0;

  const baseTierCourt =
    ruler.titleTier === 'King' || ruler.titleTier === 'Emperor'
      ? 5.2
      : ruler.titleTier === 'Duke'
      ? 3.6
      : ruler.titleTier === 'Count'
      ? 1.75
      : ruler.titleTier === 'Baron' || ruler.titleTier === 'Mayor'
      ? 0.85
      : 0.3;
  const effectiveCourtBase =
    personallyHeld.length === 0 && vassals.length === 0 && ruler.role !== 'Monarch'
      ? Math.min(baseTierCourt, 0.8)
      : baseTierCourt;
  const wealthDrain = currentReserves > 40000 ? (currentReserves - 40000) * 0.0012 : 0;
  const courtSplendorCost =
    ruler.isImprisoned || ruler.isBanished
      ? 0.3
      : Math.max(
          0.3,
          (effectiveCourtBase + Math.min(10, (ruler.prestige || 40) * 0.005)) *
            stanceMult *
            traitSpendMult *
            austerityCourtMult *
            expenseInflationMult +
            wealthDrain
        );

  const season = world.currentSeason || 'Spring';
  const weatherWearMult =
    season === 'Winter'
      ? 1.22
      : world.activeWeather && ['Storm', 'Blizzard', 'Flood', 'Drought'].includes(String(world.activeWeather.type || ''))
      ? 1.15
      : 1.0;
  let estateMaintenance = 0;
  for (const b of personallyHeld) {
    const dev = b.developmentLevel || 25;
    const bMaint = computeBurgBuildingMaintenance(b);
    const baseManor = 0.4 + dev * 0.016;
    const burgMaint = (baseManor + bMaint.monthlyGoldUpkeep * 0.5) * weatherWearMult;
    estateMaintenance += burgMaint;
  }
  estateMaintenance =
    estateMaintenance *
    (fiscalStance === 'Austerity' ? 0.82 : fiscalStance === 'Lavish' ? 1.2 : 1.0) *
    expenseInflationMult;

  const estateAdministration =
    ruler.isImprisoned || ruler.isBanished || personallyHeld.length === 0
      ? 0
      : (0.2 + personallyHeld.length * 0.25 + Math.min(1.4, demesne * 0.035)) * expenseInflationMult;

  let allLivingChildren: Character[] = [];
  if (fiscalCtx?.livingChildrenByParentId) {
    allLivingChildren = fiscalCtx.livingChildrenByParentId.get(ruler.id) || [];
  } else if (idx && ruler.children && ruler.children.length > 0) {
    for (const cid of ruler.children) {
      const ch = idx.charById.get(cid);
      if (ch && ch.isAlive) allLivingChildren.push(ch);
    }
  } else if (idx) {
    const scopeChars = ruler.realmId ? idx.livingByRealm.get(ruler.realmId) || [] : idx.livingChars;
    for (const c of scopeChars) {
      if (c.knownFatherId === ruler.id || c.motherId === ruler.id) allLivingChildren.push(c);
    }
  } else {
    for (const c of world.characters || []) {
      if (c.isAlive && (c.knownFatherId === ruler.id || c.motherId === ruler.id)) {
        allLivingChildren.push(c);
      }
    }
  }
  const livingChildrenCount = allLivingChildren.length;
  const hasLivingSpouse = Boolean(
    ruler.spouseId &&
      (idx
        ? idx.charById.get(ruler.spouseId)?.isAlive
        : (world.characters || []).some((c) => c.id === ruler.spouseId && c.isAlive))
  );
  const tierFamilyUnit =
    ruler.titleTier === 'King' || ruler.titleTier === 'Emperor'
      ? 2.1
      : ruler.titleTier === 'Duke'
      ? 1.15
      : ruler.titleTier === 'Count'
      ? 0.6
      : ruler.titleTier === 'Baron' || ruler.titleTier === 'Mayor'
      ? 0.3
      : 0.15;
  const householdUpkeep =
    ruler.isImprisoned || ruler.isBanished
      ? 0.15
      : (tierFamilyUnit * (1 + (hasLivingSpouse ? 0.5 : 0) + Math.min(6, livingChildrenCount) * 0.22) +
          Math.min(12, vassals.length) * 0.3) *
        stanceMult *
        traitSpendMult *
        austerityHouseholdMult *
        expenseInflationMult;

  const isVassalOfRealm =
    Boolean(liegeChar) &&
    ruler.role !== 'Monarch' &&
    !(idx ? idx.realmByRulerId.has(ruler.id) : (world.realms || []).some((r) => r.rulerId === ruler.id));
  const rulerRealmAtWar = Boolean(
    ruler.realmId &&
      (fiscalCtx?.atWarRealmIds
        ? fiscalCtx.atWarRealmIds.has(ruler.realmId)
        : (world.activeWars || []).some(
            (w) =>
              w.attackerRealmId === ruler.realmId ||
              w.defenderRealmId === ruler.realmId ||
              (w.alliedRealmIds || []).includes(ruler.realmId!)
          ))
  );
  const attendingCourtCost =
    isVassalOfRealm && !ruler.isImprisoned && !ruler.isBanished
      ? (ruler.titleTier === 'Duke'
          ? 0.6
          : ruler.titleTier === 'Count'
          ? 0.32
          : ruler.titleTier === 'Baron' || ruler.titleTier === 'Mayor'
          ? 0.15
          : 0.05) *
        stanceMult *
        austerityCourtMult
      : 0;
  const scutageDue =
    isVassalOfRealm &&
    rulerRealmAtWar &&
    personallyHeld.length > 0 &&
    ownActiveArmies.length === 0 &&
    !ruler.isImprisoned &&
    !ruler.isBanished
      ? ruler.titleTier === 'Duke'
        ? 1.75
        : ruler.titleTier === 'Count'
        ? 0.9
        : ruler.titleTier === 'Baron' || ruler.titleTier === 'Mayor'
        ? 0.42
        : 0
      : 0;
  const scutageAndAidsExpense = (attendingCourtCost + scutageDue) * expenseInflationMult;

  const unlandedYoungerSons = allLivingChildren.filter(
    (c) =>
      c.gender !== 'female' &&
      c.age >= 16 &&
      c.id !== ruler.heirId &&
      !(idx ? (idx.burgsByOwner.get(c.id)?.length || 0) > 0 : (world.burgs || []).some((b) => b.ownerId === c.id))
  ).length;
  const unmarriedDaughters = allLivingChildren.filter(
    (c) => c.gender === 'female' && c.age >= 14 && !c.spouseId
  ).length;
  const youngerSonsAndDowries =
    ruler.isImprisoned || ruler.isBanished
      ? 0
      : Math.min(2.2, unlandedYoungerSons * 0.25 + unmarriedDaughters * 0.15) *
        austerityHouseholdMult *
        expenseInflationMult;

  const isZealousChar = allTraits.some((t) => ['Zealous', 'Pious', 'Compassionate', 'Theologian'].includes(t));
  const isCynicalChar = allTraits.some((t) => ['Cynical', 'Greedy', 'Arbitrary'].includes(t));
  const religiousPatronage =
    ruler.isImprisoned || ruler.isBanished
      ? 0
      : (ruler.titleTier === 'King' || ruler.titleTier === 'Emperor'
          ? 0.75
          : ruler.titleTier === 'Duke'
          ? 0.48
          : ruler.titleTier === 'Count'
          ? 0.25
          : personallyHeld.length > 0
          ? 0.12
          : 0.04) *
        (isZealousChar ? 1.35 : isCynicalChar ? 0.55 : 1.0) *
        austerityCourtMult *
        expenseInflationMult;

  const isClergyChar = ['Court Chaplain', 'Bishop', 'Archbishop', 'Priest'].includes(ruler.role) || ruler.isMonk;
  const isChivalricChar = allTraits.some((t) => ['Brave', 'Gregarious', 'Gallant', 'Tourney Knight', 'Prideful'].includes(t));
  const tournamentAndPageantry =
    ruler.isImprisoned || ruler.isBanished || isClergyChar || personallyHeld.length === 0
      ? 0
      : (ruler.titleTier === 'King' || ruler.titleTier === 'Emperor'
          ? 0.45
          : ruler.titleTier === 'Duke'
          ? 0.35
          : ruler.titleTier === 'Count'
          ? 0.18
          : 0.08) *
        (isChivalricChar ? 1.3 : 1.0) *
        austerityCourtMult *
        expenseInflationMult;

  const yearNum = world.currentYear || 1000;
  const monthNum = world.month || 1;
  let hash = 2166136261;
  const hashKey = `${ruler.id}_${yearNum}_${monthNum}`;
  for (let i = 0; i < hashKey.length; i++) {
    hash ^= hashKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const unitRoll = ((hash >>> 0) % 1000) / 1000;
  const grossInflow = demesne + tribute + tariffs;
  const scaleRef = Math.max(1.5, grossInflow * 0.18 + effectiveCourtBase * 0.25);

  let seasonalShockExpense = 0;
  let seasonalExpenseLabel = 'Routine Household Accounts';
  if (
    !ruler.isImprisoned &&
    !ruler.isBanished &&
    (personallyHeld.length > 0 || ruler.role === 'Monarch' || ruler.titleTier === 'Duke' || ruler.titleTier === 'Count')
  ) {
    if (unitRoll < 0.12) {
      const spikeLabels = [
        'Emergency Keep & Curtain-Wall Repairs',
        'Grand Court Banquet & Minstrel Patronage',
        'Famine Relief & Parish Grain Alms',
        'Tax Collector Pilferage & Audit Loss',
        'Tournament Prizes & Heraldic Pageantry',
        'Manorial Legal Fees & Bailiff Disputes',
      ];
      seasonalExpenseLabel = spikeLabels[Math.floor(unitRoll * 100) % spikeLabels.length];
      seasonalShockExpense = scaleRef * (0.6 + (unitRoll / 0.12) * 0.4) * traitSpendMult * stanceMult;
    } else if (season === 'Winter') {
      seasonalExpenseLabel = 'Winter Provisions, Fuel & Garrison Furs';
      seasonalShockExpense = scaleRef * (0.25 + unitRoll * 0.2) * stanceMult;
    } else if (season === 'Spring') {
      seasonalExpenseLabel = unitRoll > 0.55 ? 'Spring Road, Bridge & Mill Repairs' : 'Vernal Hunt, Hounds & Falcons';
      seasonalShockExpense = scaleRef * (0.11 + unitRoll * 0.16) * stanceMult;
    } else if (season === 'Summer') {
      seasonalExpenseLabel = unitRoll > 0.5 ? 'Hospitality for Bishops & Envoys' : 'Royal Progress & Retinue Provisions';
      seasonalShockExpense = scaleRef * (0.12 + unitRoll * 0.18) * stanceMult;
    } else {
      seasonalExpenseLabel = unitRoll > 0.5 ? 'Harvest Festival & Wine Cellar Stocking' : 'Autumn Granary & Wool Liveries';
      seasonalShockExpense = scaleRef * (0.13 + unitRoll * 0.16) * stanceMult;
    }
    seasonalShockExpense *= austerityShockMult * expenseInflationMult;
  }

  let vaultHoardingDrag = 0;
  if (currentReserves > vaultCap * 0.72) {
    const overSoft = currentReserves - vaultCap * 0.72;
    vaultHoardingDrag = overSoft * 0.015;
  }
  if (currentReserves > vaultCap) {
    const overHard = currentReserves - vaultCap;
    vaultHoardingDrag += overHard * 0.05;
  }

  const rulerCrownRealm = idx ? idx.realmByRulerId.get(ruler.id) : (world.realms || []).find((r) => r.rulerId === ruler.id);
  const myLoans = economy.bankInstitutions
    .flatMap((b) => b.activeLoans)
    .filter((l) => !l.isDefaulted && (l.borrowerId === ruler.id || (rulerCrownRealm && l.realmId === rulerCrownRealm.id)));

  const debtServicing = myLoans.reduce((acc, l) => {
    const monthlyInterest = (l.remainingBalance * l.annualInterestRate) / 12;
    const monthlyPrincipal = l.remainingBalance / Math.max(1, l.monthsRemaining);
    return acc + monthlyInterest + monthlyPrincipal;
  }, 0);

  const totalDemesne = demesne + courtStipend;
  const totalRevenue = Math.round((totalDemesne + tribute + tariffs) * 10) / 10;
  const totalExpenses =
    Math.round(
      (armyUpkeep +
        navalTransportUpkeep +
        courtSplendorCost +
        estateMaintenance +
        estateAdministration +
        householdUpkeep +
        scutageAndAidsExpense +
        youngerSonsAndDowries +
        religiousPatronage +
        tournamentAndPageantry +
        seasonalShockExpense +
        vaultHoardingDrag +
        debtServicing +
        tributeOwedToLiege) *
        10
    ) / 10;
  const netMonthlyCashflow = Math.round((totalRevenue - totalExpenses) * 10) / 10;

  return {
    entityId: ruler.id,
    demesneIncome: Math.round(totalDemesne * 10) / 10,
    vassalTribute: Math.round(tribute * 10) / 10,
    tariffIncome: Math.round(tariffs * 10) / 10,
    totalRevenue,
    armyUpkeep: Math.round(armyUpkeep * 10) / 10,
    navalTransportUpkeep: Math.round(navalTransportUpkeep * 10) / 10,
    courtSplendorCost: Math.round(courtSplendorCost * 10) / 10,
    estateMaintenance: Math.round(estateMaintenance * 10) / 10,
    estateAdministration: Math.round(estateAdministration * 10) / 10,
    householdUpkeep: Math.round(householdUpkeep * 10) / 10,
    scutageAndAidsExpense: Math.round(scutageAndAidsExpense * 10) / 10,
    youngerSonsAndDowries: Math.round(youngerSonsAndDowries * 10) / 10,
    religiousPatronage: Math.round(religiousPatronage * 10) / 10,
    tournamentAndPageantry: Math.round(tournamentAndPageantry * 10) / 10,
    seasonalShockExpense: Math.round(seasonalShockExpense * 10) / 10,
    seasonalExpenseLabel,
    vaultHoardingDrag: Math.round(vaultHoardingDrag * 10) / 10,
    surplusReinvested: 0,
    debtServicing: Math.round(debtServicing * 10) / 10,
    totalExpenses,
    netMonthlyCashflow,
    treasuryReserves: ruler.treasury || 0,
    vaultCap,
    fiscalStance,
    austerityTier,
    coinPurity,
    inflationFactor,
    retainedFiefReserves: Math.round(totalFiefCoffers),
    wagesInjectedLocally:
      Math.round(
        (armyUpkeep * 0.85 +
          courtSplendorCost * 0.65 +
          estateMaintenance * 0.8 +
          estateAdministration * 0.85 +
          householdUpkeep * 0.7 +
          religiousPatronage * 0.7 +
          tournamentAndPageantry * 0.75 +
          seasonalShockExpense * 0.6) *
          10
      ) / 10,
    fiefSolvencyRatio:
      totalFiefCoffers > 300
        ? 1.0
        : Math.max(0.15, Math.round((totalFiefCoffers / 300) * 100) / 100),
    tributeOwedToLiege: Math.round(tributeOwedToLiege * 10) / 10,
  };
}
export function getDefaultVaultCap(char: Character): number {
  if (char.titleTier === 'Emperor') return 5000;
  if (char.titleTier === 'King' || char.role === 'Monarch') return 3200;
  if (char.titleTier === 'Duke' || char.role === 'Vassal Duke') return 1600;
  if (char.titleTier === 'Count' || char.role === 'Vassal Count') return 850;
  if (char.titleTier === 'Baron' || char.titleTier === 'Mayor') return 450;
  return 220;
}

export function disburseTreasuryAction(
  char: Character,
  action: 'feast' | 'public_works' | 'alms' | 'tournament' | 'monastery',
  world: WorldState
): { success: boolean; summary: string } {
  const reserves = Math.max(0, char.treasury || 0);
  const heldBurgs = (world.burgs || []).filter((b) => b.ownerId === char.id);

  if (action === 'feast') {
    const cost = Math.round(Math.min(220, Math.max(45, reserves * 0.22)));
    if (reserves < cost) return { success: false, summary: `Requires at least ${cost}g in treasury to host a Grand Feast.` };
    char.treasury = Math.round((reserves - cost) * 10) / 10;
    char.prestige = (char.prestige || 100) + 38;
    char.stress = Math.max(0, (char.stress || 0) - 25);
    for (const v of world.characters || []) {
      if (v.isAlive && v.liegeId === char.id) {
        v.loyalty = Math.min(100, (v.loyalty ?? 55) + 8);
      }
    }
    return {
      success: true,
      summary: `${char.name} hosted a Grand Feast for ${cost}g (+38 Prestige, -25 Stress, +8 Vassal Loyalty).`,
    };
  }

  if (action === 'public_works') {
    const cost = Math.round(Math.max(1, heldBurgs.length) * 220 + Math.min(450, reserves * 0.20));
    if (reserves < cost) return { success: false, summary: `Requires at least ${cost}g to fund Civic Public Works.` };
    char.treasury = Math.round((reserves - cost) * 10) / 10;
    if (heldBurgs.length > 0) {
      const share = cost / heldBurgs.length;
      for (const b of heldBurgs) {
        b.treasury = Math.round(((b.treasury || 0) + share * 0.35) * 10) / 10;
        b.developmentLevel = Math.min(100, (b.developmentLevel || 25) + 1);
        b.unrest = Math.max(0, (b.unrest || 0) - 8);
      }
    }
    char.prestige = (char.prestige || 100) + 22;
    const fiefCount = heldBurgs.length || 1;
    return {
      success: true,
      summary: `${char.name} invested ${cost}g in Civic Public Works across ${fiefCount} ${fiefCount === 1 ? 'fief' : 'fiefs'} (+1 Dev, -8 Unrest).`,
    };
  }

  if (action === 'tournament') {
    const tierFloor = char.titleTier === 'King' || char.titleTier === 'Emperor' ? 95 : char.titleTier === 'Duke' ? 65 : 40;
    const cost = Math.round(Math.min(260, Math.max(tierFloor, reserves * 0.24)));
    if (reserves < cost) {
      return { success: false, summary: `Requires at least ${cost}g to host a Chivalric Tournament.` };
    }
    char.treasury = Math.round((reserves - cost) * 10) / 10;
    char.prestige = (char.prestige || 100) + 45;
    char.stress = Math.max(0, (char.stress || 0) - 18);
    for (const v of world.characters || []) {
      if (v.isAlive && (v.liegeId === char.id || (char.realmId && v.realmId === char.realmId && v.id !== char.id))) {
        v.opinions = v.opinions || {};
        v.opinions[char.id] = Math.min(100, (v.opinions[char.id] ?? 15) + 6);
      }
    }
    if (heldBurgs.length > 0) {
      const host = heldBurgs[0];
      const nextT = Math.round(((host.treasury || 0) + cost * 0.4) * 10) / 10;
      host.treasury = nextT;
      const mkt = world.economy?.burgMarkets?.[host.id];
      if (mkt) mkt.treasury = nextT;
    }
    return {
      success: true,
      summary: `${char.name} hosted a Grand Tournament for ${cost}g (+45 Prestige, -18 Stress, +6 Realm Opinion).`,
    };
  }

  if (action === 'monastery') {
    const cost = Math.round(Math.min(210, Math.max(50, reserves * 0.2)));
    if (reserves < cost) {
      return { success: false, summary: `Requires at least ${cost}g to endow a Chantry & Monastery.` };
    }
    char.treasury = Math.round((reserves - cost) * 10) / 10;
    char.piety = (char.piety || 50) + 55;
    char.prestige = (char.prestige || 100) + 15;
    for (const v of world.characters || []) {
      if (v.isAlive && v.realmId === char.realmId && (v.role === 'Court Chaplain' || v.isMonk || (v.v17Traits || []).includes('Zealous'))) {
        v.opinions = v.opinions || {};
        v.opinions[char.id] = Math.min(100, (v.opinions[char.id] ?? 15) + 15);
      }
    }
    if (heldBurgs.length > 0) {
      const host = heldBurgs[0];
      host.unrest = Math.max(0, (host.unrest || 0) - 6);
      const nextT = Math.round(((host.treasury || 0) + cost * 0.35) * 10) / 10;
      host.treasury = nextT;
      const mkt = world.economy?.burgMarkets?.[host.id];
      if (mkt) mkt.treasury = nextT;
    }
    return {
      success: true,
      summary: `${char.name} endowed a Monastery & Chantry for ${cost}g (+55 Piety, +15 Clergy Opinion).`,
    };
  }

  // action === 'alms'
  const cost = Math.round(Math.min(160, Math.max(35, reserves * 0.18)));
  if (reserves < cost) return { success: false, summary: `Requires at least ${cost}g to distribute Royal Alms.` };
  char.treasury = Math.round((reserves - cost) * 10) / 10;
  char.piety = (char.piety || 50) + 30;
  for (const b of heldBurgs) {
    b.unrest = Math.max(0, (b.unrest || 0) - 14);
    b.treasury = Math.round(((b.treasury || 0) + (cost * 0.75) / Math.max(1, heldBurgs.length)) * 10) / 10;
  }
  return {
    success: true,
    summary: `${char.name} distributed ${cost}g in Parish Alms & Grain Relief (+30 Piety, -14 Unrest).`,
  };
}

export function getRealmGDP(realmId: string, world: WorldState, idx?: WorldTickIndex): number {
  const realmBurgs = idx ? idx.burgsByRealm.get(realmId) || [] : (world.burgs || []).filter((b) => b.stateId === realmId);
  if (realmBurgs.length === 0) return 0;
  return realmBurgs.reduce((acc, b) => {
    const popRaw = b.population < 50 ? Math.round(b.population * 1000) : (b.population || 2500);
    const rev = b.economicLedger?.totalRevenue
      ?? Math.max(20, (b.developmentLevel || 25) * 1.35 * Math.min(1, popRaw / 12000));
    return acc + rev;
  }, 0);
}
export function getRealmChanceryEfficiency(
  realmId: string,
  world: WorldState,
  idx?: WorldTickIndex
): { taxEfficiency: number; reformSpeedMult: number; paperCoverage: number } {
  const economy = world.economy;
  if (!economy?.burgMarkets) {
    return { taxEfficiency: 1.0, reformSpeedMult: 1.0, paperCoverage: 0.6 };
  }
  const realmBurgs = idx ? idx.burgsByRealm.get(realmId) || [] : (world.burgs || []).filter((b) => b.stateId === realmId);
  if (realmBurgs.length === 0) {
    return { taxEfficiency: 1.0, reformSpeedMult: 1.0, paperCoverage: 0.6 };
  }

  let totalWeight = 0;
  let weightedCov = 0;
  for (const b of realmBurgs) {
    const mkt = economy.burgMarkets[b.id];
    if (!mkt) continue;
    const paperM = mkt.markets['Paper & Codices'];
    const vellumM = mkt.markets['Parchment & Vellum'];
    const paperNeed = Math.max(1, (paperM?.monthlyConsumption || 2) * 2);
    const vellumNeed = Math.max(1, (vellumM?.monthlyConsumption || 2) * 2);
    const pRatio = paperM ? Math.min(1.0, paperM.stockpile / paperNeed) : 0.5;
    const vRatio = vellumM ? Math.min(1.0, vellumM.stockpile / vellumNeed) : 0.5;
    const cov = pRatio * 0.6 + vRatio * 0.4;
    const w = b.isCapital ? 2.5 : 1.0;
    weightedCov += cov * w;
    totalWeight += w;
  }

  const paperCoverage = totalWeight > 0 ? Math.max(0, Math.min(1.0, weightedCov / totalWeight)) : 0.6;
  const realm = idx ? idx.realmById.get(realmId) : (world.realms || []).find((r) => r.id === realmId);
  const eff = realm ? getRealmEffectiveMasteries(realm, world) : null;
  const doubleEntryBonus = realmHasTech(realmId, 'double_entry_ledgers', world, realmBurgs) ? 0.12 : 0;
  const auditorBonus =
    (eff?.has('cadastral_auditor') ? 0.08 * eff.strength('cadastral_auditor') : 0) +
    (eff?.has('royal_estate_surveyor') ? 0.1 * eff.strength('royal_estate_surveyor') : 0) +
    (eff?.has('golden_age_treasurer') ? 0.15 * eff.strength('golden_age_treasurer') : 0);
  const taxEfficiency = Math.round((0.78 + (1.15 - 0.78) * paperCoverage + doubleEntryBonus + auditorBonus) * 1000) / 1000;
  const reformSpeedMult =
    paperCoverage >= 0.65
      ? 1.25
      : Math.round((0.90 + 0.35 * (paperCoverage / 0.65)) * 1000) / 1000;

  return { taxEfficiency, reformSpeedMult, paperCoverage };
}

export function ensureRealmBudget(realm: Realm, world: WorldState): RealmBudgetState {
  if (realm.treasury === undefined || Number.isNaN(realm.treasury)) {
    const realmBurgs = (world.burgs || []).filter((b) => b.stateId === realm.id);
    const ruler = world.characters?.find((c) => c.id === realm.rulerId);
    realm.treasury = Math.max(
      120,
      Math.round(realmBurgs.reduce((acc, b) => acc + (b.developmentLevel || 20) * 1.4, 80) + (ruler?.treasury || 120) * 0.25)
    );
  }
  if (!realm.budget) {
    realm.budget = {
      taxPolicy: 'Normal',
      armyMaintenanceRate: 1.0,
      bankruptcyUntilYear: 0,
      domesticDebtOwed: 0,
      lastReport: {
        domainTax: 0,
        vassalTax: 0,
        scutageAndAidsIncome: 0,
        customsTariffs: 0,
        mintingIncome: 0,
        civilListStipend: 0,
        armyMaintenance: 0,
        castleAndGarrisonUpkeep: 0,
        armsAndSuppliesUpkeep: 0,
        ransomsPaid: 0,
        administrationAndJustice: 0,
        diplomacyAndPatronage: 0,
        religiousPatronage: 0,
        buildingSubsidies: 0,
        loanInterest: 0,
        netBalance: 0,
      },
      pendingCycleTotals: {},
    };
  }
  if (!realm.budget.lastReport) {
    realm.budget.lastReport = {
      domainTax: 0,
      vassalTax: 0,
      scutageAndAidsIncome: 0,
      customsTariffs: 0,
      mintingIncome: 0,
      civilListStipend: 0,
      armyMaintenance: 0,
      castleAndGarrisonUpkeep: 0,
      armsAndSuppliesUpkeep: 0,
      ransomsPaid: 0,
      administrationAndJustice: 0,
      diplomacyAndPatronage: 0,
      religiousPatronage: 0,
      buildingSubsidies: 0,
      loanInterest: 0,
      netBalance: 0,
    };
  }
  if (!realm.budget.pendingCycleTotals) {
    realm.budget.pendingCycleTotals = {};
  }
  return realm.budget;
}

export function recordRealmJournalEntry(
  realm: Realm | undefined,
  world: WorldState,
  entry: {
    statementScope: 'Operating' | 'Investing' | 'Financing' | 'Balance Sheet';
    debitAccount: string;
    creditAccount: string;
    amount: number;
    memo: string;
    counterparty?: string;
  }
): void {
  if (!realm || !Number.isFinite(entry.amount) || entry.amount <= 0.05) return;
  const budget = ensureRealmBudget(realm, world);
  budget.financialJournal = budget.financialJournal || [];
  budget.financialJournal.push({
    id: generateUniqueId(`je-${realm.id}`),
    year: world.currentYear || 1042,
    month: world.month || 1,
    statementScope: entry.statementScope,
    debitAccount: entry.debitAccount,
    creditAccount: entry.creditAccount,
    amount: Math.round(entry.amount * 10) / 10,
    memo: entry.memo,
    counterparty: entry.counterparty,
  });
  const isLowRam =
    typeof document !== 'undefined' && document.documentElement?.dataset?.perf === 'legacy';
  const maxYears = isLowRam ? 2 : 5;
  const maxTrigger = isLowRam ? 280 : 700;
  const maxKeep = isLowRam ? 240 : 600;
  const cutoffYear = (world.currentYear || 1042) - maxYears;
  if (budget.financialJournal.length > maxTrigger) {
    const filtered = budget.financialJournal.filter((je) => je.year >= cutoffYear);
    budget.financialJournal = filtered.length > maxKeep ? filtered.slice(-maxKeep) : filtered;
  }
}

export function recordRealmBudgetExtra(
  realm: Realm | undefined,
  world: WorldState,
  field:
    | 'domainTax'
    | 'scutageAndAidsIncome'
    | 'customsTariffs'
    | 'mintingIncome'
    | 'ransomsPaid'
    | 'administrationAndJustice'
    | 'diplomacyAndPatronage'
    | 'religiousPatronage'
    | 'buildingSubsidies'
    | 'debtIssued'
    | 'debtRepaid'
    | 'privyContribution'
    | 'debasementProceeds'
    | 'fleetCharter'
    | 'militaryCapex'
    | 'plunderAndIndemnityIncome'
    | 'indemnityPaid',
  amount: number
): void {
  if (!realm || amount <= 0) return;
  const budget = ensureRealmBudget(realm, world);
  budget.pendingCycleTotals = budget.pendingCycleTotals || {};
  budget.pendingCycleTotals[field] = Math.round(((budget.pendingCycleTotals[field] || 0) + amount) * 10) / 10;
  if (field in budget.lastReport) {
    (budget.lastReport as any)[field] = Math.round((((budget.lastReport as any)[field] || 0) + amount) * 10) / 10;
  }
}

export function executeCrownBudgetAction(
  realmId: string,
  action: 'royal_assizes' | 'endow_abbey' | 'patronize_nobles',
  world: WorldState
): { success: boolean; message: string } {
  const realm = world.realms?.find((r) => r.id === realmId);
  if (!realm) return { success: false, message: 'Realm not found.' };
  ensureRealmBudget(realm, world);
  const crownGold = Math.max(0, realm.treasury || 0);
  const monarch = world.characters?.find((c) => c.id === realm.rulerId && c.isAlive);
  const realmBurgs = (world.burgs || []).filter((b) => b.stateId === realm.id);

  if (action === 'royal_assizes') {
    const cost = Math.round(Math.max(70, realmBurgs.length * 14));
    if (crownGold < cost) {
      return { success: false, message: `Insufficient Crown Fisc: Itinerant Royal Assizes require ${cost}g.` };
    }
    realm.treasury = Math.round((crownGold - cost) * 10) / 10;
    for (const b of realmBurgs) {
      b.unrest = Math.max(0, (b.unrest || 0) - 10);
    }
    if (monarch) monarch.prestige = (monarch.prestige || 100) + 20;
    recordRealmBudgetExtra(realm, world, 'administrationAndJustice', cost);
    recordRealmJournalEntry(realm, world, {
      statementScope: 'Operating',
      debitAccount: 'Administration & Justice Expense',
      creditAccount: 'Crown Fisc Cash Vault',
      amount: cost,
      memo: 'Dispatched Royal Judges & Circuit Assizes',
      counterparty: `${realmBurgs.length} Settlements`,
    });
    return {
      success: true,
      message: `Dispatched Royal Judges & Circuit Assizes across ${realm.name} for ${cost}g (-10 Unrest across fiefs, +20 Prestige).`,
    };
  }

  if (action === 'endow_abbey') {
    const cost = Math.round(Math.min(260, Math.max(85, crownGold * 0.16)));
    if (crownGold < cost) {
      return { success: false, message: `Insufficient Crown Fisc: Endowing a Royal Abbey requires ${cost}g.` };
    }
    realm.treasury = Math.round((crownGold - cost) * 10) / 10;
    if (monarch) {
      monarch.piety = (monarch.piety || 50) + 65;
      monarch.prestige = (monarch.prestige || 100) + 20;
    }
    for (const c of world.characters || []) {
      if (c.isAlive && c.realmId === realm.id && (c.role === 'Court Chaplain' || c.isMonk || (c.v17Traits || []).includes('Zealous'))) {
        c.opinions = c.opinions || {};
        if (monarch) c.opinions[monarch.id] = Math.min(100, (c.opinions[monarch.id] ?? 15) + 18);
      }
    }
    recordRealmBudgetExtra(realm, world, 'religiousPatronage', cost);
    recordRealmJournalEntry(realm, world, {
      statementScope: 'Operating',
      debitAccount: 'Ecclesiastical Patronage Expense',
      creditAccount: 'Crown Fisc Cash Vault',
      amount: cost,
      memo: 'Endowed Royal Abbey & Chantry',
      counterparty: 'Clergy Estate',
    });
    return {
      success: true,
      message: `Endowed a Royal Abbey & Chantry in ${realm.name} for ${cost}g (+65 Piety, +18 Clergy Opinion).`,
    };
  }

  // patronize_nobles
  const vassals = (world.characters || []).filter(
    (c) => c.isAlive && c.realmId === realm.id && c.id !== realm.rulerId && (c.titleTier === 'Duke' || c.titleTier === 'Count')
  );
  const cost = Math.round(Math.max(80, Math.min(240, vassals.length * 35 || 80)));
  if (crownGold < cost) {
    return { success: false, message: `Insufficient Crown Fisc: Patronizing Barons requires ${cost}g.` };
  }
  realm.treasury = Math.round((crownGold - cost) * 10) / 10;
  if (vassals.length > 0) {
    const giftShare = Math.round((cost * 0.7 / vassals.length) * 10) / 10;
    for (const v of vassals) {
      v.treasury = Math.round(((v.treasury || 0) + giftShare) * 10) / 10;
      v.loyalty = Math.min(100, (v.loyalty ?? 55) + 10);
      if (monarch) {
        v.opinions = v.opinions || {};
        v.opinions[monarch.id] = Math.min(100, (v.opinions[monarch.id] ?? 15) + 14);
      }
    }
  }
  if (monarch) monarch.prestige = (monarch.prestige || 100) + 25;
  recordRealmBudgetExtra(realm, world, 'diplomacyAndPatronage', cost);
  recordRealmJournalEntry(realm, world, {
    statementScope: 'Operating',
    debitAccount: 'Diplomacy & Noble Patronage Expense',
    creditAccount: 'Crown Fisc Cash Vault',
    amount: cost,
    memo: 'Bestowed Royal Patronage & Warhorse Gifts',
    counterparty: `${vassals.length || 'Court'} Vassals`,
  });
  const nobleTargetText =
    vassals.length === 0
      ? 'court nobles'
      : vassals.length === 1
      ? '1 noble'
      : `${vassals.length} nobles`;
  return {
    success: true,
    message: `Bestowed ${cost}g in Royal Patronage, Warhorses & Favors upon ${nobleTargetText} (+10 Loyalty, +14 Opinion).`,
  };
}

export function getTaxPolicyMultipliers(policy: TaxPolicy): { taxMult: number; unrestDelta: number; opinionDelta: number } {
  switch (policy) {
    case 'Low':
      return { taxMult: 0.72, unrestDelta: -1.6, opinionDelta: 0.8 };
    case 'High':
      return { taxMult: 1.24, unrestDelta: 2.2, opinionDelta: -1.4 };
    case 'Extortionate':
      return { taxMult: 1.45, unrestDelta: 6.0, opinionDelta: -3.8 };
    case 'Normal':
    default:
      return { taxMult: 1.0, unrestDelta: 0, opinionDelta: 0 };
  }
}

export function takeDomesticRealmLoan(
  realmId: string,
  world: WorldState,
  requestedAmount?: number
): { success: boolean; message: string; amountBorrowed: number } {
  const realm = world.realms?.find((r) => r.id === realmId);
  if (!realm) return { success: false, message: 'Realm not found.', amountBorrowed: 0 };
  const budget = ensureRealmBudget(realm, world);
  if (budget.bankruptcyUntilYear > world.currentYear) {
    return {
      success: false,
      message: `Crown Credit Suspended: ${realm.name} is in Crown Bankruptcy until ${budget.bankruptcyUntilYear}.`,
      amountBorrowed: 0,
    };
  }

  const gdp = getRealmGDP(realmId, world);
  if (gdp <= 0) {
    return {
      success: false,
      message: `${realm.name} holds no taxable settlements to back sovereign bonds.`,
      amountBorrowed: 0,
    };
  }

  const loanUnit = Math.max(60, Math.round(gdp * 0.45));
  const creditLimit = Math.max(240, Math.round(gdp * 4.5));
  const availableHeadroom = Math.max(0, creditLimit - budget.domesticDebtOwed);
  const amount = Math.min(availableHeadroom, requestedAmount ? Math.max(10, Math.round(requestedAmount)) : loanUnit);

  if (amount <= 0) {
    return {
      success: false,
      message: `Domestic Credit Exhausted (${Math.round(budget.domesticDebtOwed)}g / ${Math.round(creditLimit)}g limit).`,
      amountBorrowed: 0,
    };
  }

  const economy = ensureEconomy(world);
  const realmBurgs = (world.burgs || []).filter((b) => b.stateId === realmId);
  let mobilized = 0;
  for (const b of realmBurgs) {
    if (mobilized >= amount) break;
    const bMkt = economy.burgMarkets?.[b.id];
    const mktTreasury = bMkt?.treasury ?? b.treasury ?? 0;
    const reserveFloor = Math.min(480, bMkt?.workingCapitalFloat ?? 120) * 0.90;
    const lendable = Math.max(0, mktTreasury - reserveFloor);
    const take = Math.min(amount - mobilized, lendable);
    if (take > 0) {
      const nextT = Math.round((mktTreasury - take) * 10) / 10;
      b.treasury = nextT;
      if (bMkt) bMkt.treasury = nextT;
      mobilized += take;
    }
  }

  const guildUnderwrite =
    budget.domesticDebtOwed < loanUnit
      ? Math.min(Math.max(0, amount - mobilized), Math.round(loanUnit * 0.35))
      : 0;
  const granted = Math.round(Math.min(amount, mobilized + guildUnderwrite) * 10) / 10;
  if (granted < 5) {
    return {
      success: false,
      message: `Domestic towns in ${realm.name} lack liquid silver reserves above working capital to underwrite new Crown bonds.`,
      amountBorrowed: 0,
    };
  }
  budget.domesticDebtOwed = Math.round((budget.domesticDebtOwed + granted) * 10) / 10;
  budget.lastLoanMonth = world.month || 1;
  realm.treasury = Math.round(((realm.treasury || 0) + granted) * 10) / 10;
  recordRealmBudgetExtra(realm, world, 'debtIssued', granted);
  recordRealmJournalEntry(realm, world, {
    statementScope: 'Financing',
    debitAccount: 'Crown Fisc Cash Vault',
    creditAccount: 'Domestic Crown Bonds Payable',
    amount: granted,
    memo: 'Issued Domestic Crown Bond',
    counterparty: 'Domestic Burgher Guilds',
  });

  return {
    success: true,
    message: `Issued ${granted}g Domestic Crown Bond (Total Debt: ${budget.domesticDebtOwed}g / ${creditLimit}g).`,
    amountBorrowed: granted,
  };
}
export function repayDomesticRealmLoan(
  realmId: string,
  world: WorldState,
  requestedAmount?: number
): { success: boolean; message: string; amountRepaid: number } {
  const realm = world.realms?.find((r) => r.id === realmId);
  if (!realm) return { success: false, message: 'Realm not found.', amountRepaid: 0 };
  const budget = ensureRealmBudget(realm, world);
  if (budget.domesticDebtOwed <= 0) {
    return { success: false, message: 'No domestic Crown debt is currently owed.', amountRepaid: 0 };
  }

  const crownGold = Math.max(0, realm.treasury || 0);
  const target = requestedAmount ? Math.min(budget.domesticDebtOwed, requestedAmount) : budget.domesticDebtOwed;
  const pay = Math.min(crownGold, target);
  if (pay < 1) {
    return { success: false, message: 'Insufficient gold in Crown Fisc to repay principal.', amountRepaid: 0 };
  }

  realm.treasury = Math.round((crownGold - pay) * 10) / 10;
  budget.domesticDebtOwed = Math.round(Math.max(0, budget.domesticDebtOwed - pay) * 10) / 10;

  // Return repaid liquidity proportionally to realm municipal markets
  const economy = ensureEconomy(world);
  const realmBurgs = (world.burgs || []).filter((b) => b.stateId === realmId);
  if (realmBurgs.length > 0) {
    const share = pay / realmBurgs.length;
    for (const b of realmBurgs) {
      const bMkt = economy.burgMarkets?.[b.id];
      const nextT = Math.round(((bMkt?.treasury ?? b.treasury ?? 0) + share) * 10) / 10;
      b.treasury = nextT;
      if (bMkt) bMkt.treasury = nextT;
    }
  }
  recordRealmBudgetExtra(realm, world, 'debtRepaid', pay);
  recordRealmJournalEntry(realm, world, {
    statementScope: 'Financing',
    debitAccount: 'Domestic Crown Bonds Payable',
    creditAccount: 'Crown Fisc Cash Vault',
    amount: pay,
    memo: 'Repaid Domestic Crown Bond Principal',
    counterparty: 'Domestic Burgher Guilds',
  });

  return {
    success: true,
    message: `Repaid ${Math.round(pay)}g of domestic Crown debt (Remaining: ${Math.round(budget.domesticDebtOwed)}g).`,
    amountRepaid: pay,
  };
}

export function contributePersonalGoldToCrown(
  realmId: string,
  world: WorldState,
  amount: number
): { success: boolean; message: string } {
  const realm = world.realms?.find((r) => r.id === realmId);
  const monarch = world.characters?.find((c) => c.id === realm?.rulerId);
  if (!realm || !monarch) return { success: false, message: 'Sovereign or realm not found.' };
  const transfer = Math.max(0, Math.round(amount));
  if (transfer <= 0) return { success: false, message: 'Enter a positive gold amount.' };
  if ((monarch.treasury || 0) < transfer) {
    return { success: false, message: `Personal Privy Purse only holds ${Math.round(monarch.treasury || 0)}g.` };
  }
  ensureRealmBudget(realm, world);
  monarch.treasury = Math.round(((monarch.treasury || 0) - transfer) * 10) / 10;
  realm.treasury = Math.round(((realm.treasury || 0) + transfer) * 10) / 10;
  monarch.prestige = (monarch.prestige || 100) + Math.min(25, Math.round(transfer / 20));
  recordRealmBudgetExtra(realm, world, 'privyContribution', transfer);
  recordRealmJournalEntry(realm, world, {
    statementScope: 'Financing',
    debitAccount: 'Crown Fisc Cash Vault',
    creditAccount: 'Paid-In Royal Privy Capital Equity',
    amount: transfer,
    memo: `${monarch.name} contributed personal Privy gold to Crown Fisc`,
    counterparty: monarch.name,
  });
  return {
    success: true,
    message: `${monarch.name} contributed ${transfer}g from Privy Purse to the Crown Fisc of ${realm.name}.`,
  };
}

export function initEconomyState(world: WorldState): EconomyState {
  const burgMarkets: Record<string, BurgMarket> = {};
  const realmCoinPurity: Record<string, number> = {};
  for (const realm of world.realms || []) {
    realmCoinPurity[realm.id] = 1.0;
    ensureRealmBudget(realm, world);
  }

  for (const burg of world.burgs || []) {
    const defaultFloat = Math.max(120, Math.round((burg.developmentLevel || 30) * 8 + (burg.population || 3000) * 0.018));
    if (burg.treasury === undefined) {
      burg.treasury = Math.max(180, Math.round((burg.developmentLevel || 30) * 14 + (burg.population || 5000) * 0.032));
    }
    if (burg.tradeGood) {
      burg.tradeGood = canonicalizeTradeGood(burg.tradeGood);
    }
    const bMarket = createDefaultBurgMarket(burg.id, burg.name, defaultFloat);
    bMarket.treasury = burg.treasury;
    bMarket.workingCapitalFloat = defaultFloat;
    const coinPurity = realmCoinPurity[burg.stateId] ?? 1.0;
    syncBurgStructuralMarkets(burg, bMarket, world, true, 1.0 / Math.max(0.2, coinPurity));
    burgMarkets[burg.id] = bMarket;
    updateSocioeconomicStrata(burg, bMarket, world);
  }

  const bankInstitutions = createWorldBanks(world);
  const fiscalProfiles: Record<string, FiscalProfile> = {};

  const tempEconomy: EconomyState = {
    burgMarkets,
    bankInstitutions,
    fiscalProfiles,
    realmCoinPurity,
    totalTradeFlowVolume: 350,
    lootedCaravansCount: 0,
  };

  for (const realm of world.realms || []) {
    const ruler = world.characters?.find((c) => c.id === realm.rulerId);
    if (ruler) {
      fiscalProfiles[ruler.id] = calculateFiscalProfile(ruler, world, tempEconomy);
    }
  }

  const totalVolume = Object.values(burgMarkets).reduce((acc, m) => acc + (m.totalMarketVolume || 0), 0);
  tempEconomy.totalTradeFlowVolume = Math.max(320, Math.round(totalVolume * 0.02));

  world.economy = tempEconomy;
  world.burgMarkets = burgMarkets;
  world.fiscalProfiles = fiscalProfiles;

  tempEconomy.realmCurrencies = createDefaultRealmCurrencies(world);

  return tempEconomy;
}

export function ensureEconomy(world: WorldState): EconomyState {
  if (!world.economy) {
    return initEconomyState(world);
  }
  if (!world.economy.realmCurrencies) {
    world.economy.realmCurrencies = createDefaultRealmCurrencies(world);
  }
  const activeCommodities = getActiveCommodities();

  // Save-backfill Realm Crown Fisc & Budget State
  for (const realm of world.realms || []) {
    ensureRealmBudget(realm, world);
  }

  // Save-backfill BurgMarket treasury, workingCapitalFloat, and the 10 new commodities
  for (const burg of world.burgs || []) {
    if (burg.tradeGood) {
      burg.tradeGood = canonicalizeTradeGood(burg.tradeGood);
    }
    const defaultFloat = Math.max(120, Math.round((burg.developmentLevel || 30) * 8 + (burg.population || 3000) * 0.018));
    if (burg.treasury === undefined) {
      burg.treasury = Math.max(180, Math.round((burg.developmentLevel || 30) * 14 + (burg.population || 5000) * 0.032));
    }
    let bMarket = world.economy.burgMarkets[burg.id];
    if (!bMarket) {
      bMarket = createDefaultBurgMarket(burg.id, burg.name, defaultFloat);
      bMarket.treasury = burg.treasury;
      world.economy.burgMarkets[burg.id] = bMarket;
    }
    if (bMarket.workingCapitalFloat === undefined) {
      bMarket.workingCapitalFloat = defaultFloat;
    }
    if (bMarket.treasury === undefined) {
      bMarket.treasury = burg.treasury;
    }
    for (const [key, meta] of Object.entries(activeCommodities)) {
      const comm = key as CommodityType;
      if (!bMarket.markets[comm]) {
        bMarket.markets[comm] = {
          commodity: comm,
          basePrice: meta.basePrice,
          currentPrice: meta.basePrice,
          lastMonthPrice: meta.basePrice,
          stockpile: 24 + Math.floor(worldRand(world, 'economy_market', burg.id, `backfill:${comm}`) * 14),
          maxStockpileCapacity: 1200,
          monthlyProduction: 4,
          monthlyConsumption: 4,
          elasticity: meta.defaultElasticity,
          priceFloor: meta.priceFloor,
          priceCeiling: meta.priceCeiling,
        };
      }
    }
  }

  // Backfill bank consortia risk, real HQ anchors, & expanded banking houses on legacy saves
  const existingBankIds = new Set((world.economy.bankInstitutions || []).map((b) => b.id));
  if ((world.economy.bankInstitutions || []).length < 4 && (world.burgs?.length || 0) >= 3) {
    const generatedBanks = createWorldBanks(world);
    for (const gb of generatedBanks) {
      if (!existingBankIds.has(gb.id)) {
        world.economy.bankInstitutions.push(gb);
        existingBankIds.add(gb.id);
      }
    }
  }
  const burgIdsSet = new Set((world.burgs || []).map((b) => b.id));
  for (const bank of world.economy.bankInstitutions || []) {
    if (!bank.pledgedCollaterals) bank.pledgedCollaterals = [];
    if (!bank.syndicateShares) bank.syndicateShares = [];
    if (!bank.hostileRealmIds) bank.hostileRealmIds = [];
    if (!bank.specialty) {
      bank.specialty = bank.id === 'bank_ironweavers'
        ? 'mining_consortium'
        : bank.isMilitaryOrder
        ? 'military_order'
        : 'merchant_bourse';
    }
    if (bank.headquartersBurgId && !burgIdsSet.has(bank.headquartersBurgId) && world.burgs?.length) {
      bank.headquartersBurgId = world.burgs[0].id;
    }
    const activePrincipal = (bank.activeLoans || [])
      .filter((l) => !l.isDefaulted && l.remainingBalance > 0)
      .reduce((s, l) => s + l.remainingBalance, 0);
    bank.liquidityRatio = Math.round((bank.treasury / Math.max(1, bank.treasury + activePrincipal)) * 100) / 100;
  }

  return world.economy;
}

// ============================================================================
// 5. BANK LOANS, DEFAULTS & PATRICIAN LEVERAGE
// ============================================================================

export function computeBankLiquidityRatio(bank: BankInstitution): number {
  const activePrincipal = (bank.activeLoans || [])
    .filter((l) => !l.isDefaulted && l.remainingBalance > 0)
    .reduce((sum, l) => sum + l.remainingBalance, 0);
  const ratio = bank.treasury / Math.max(1, bank.treasury + activePrincipal);
  return Math.round(ratio * 100) / 100;
}

export function triggerBankInsolvencyAndFreeze(
  bank: BankInstitution,
  world: WorldState,
  defaultingRealmId?: string,
  reasonNote?: string
): void {
  const curYear = world.currentYear || 1042;
  const alreadyFrozenFreshly =
    !bank.isSolvent &&
    bank.lastInsolvencyYear === curYear &&
    (bank.creditFreezeUntilYear || 0) >= curYear + 5;

  bank.isSolvent = false;
  bank.lastInsolvencyYear = curYear;
  bank.creditFreezeUntilYear = Math.max(bank.creditFreezeUntilYear || 0, curYear + 5);
  bank.liquidityRatio = computeBankLiquidityRatio(bank);

  if (defaultingRealmId) {
    if (!bank.hostileRealmIds) bank.hostileRealmIds = [];
    if (!bank.hostileRealmIds.includes(defaultingRealmId)) {
      bank.hostileRealmIds.push(defaultingRealmId);
    }
    const defaultingRealm = world.realms?.find((r) => r.id === defaultingRealmId);
    const defaultingRuler = defaultingRealm?.rulerId
      ? world.characters?.find((c) => c.id === defaultingRealm.rulerId)
      : undefined;
    if (defaultingRuler) {
      defaultingRuler.prestige = Math.max(0, (defaultingRuler.prestige || 100) - 35);
    }
    for (const b of world.burgs || []) {
      if (b.stateId === defaultingRealmId) {
        const mkt = world.economy?.burgMarkets?.[b.id];
        if (mkt) {
          mkt.tariffRate = Math.min(0.35, Math.round(((mkt.tariffRate || 0.05) + 0.04) * 100) / 100);
          mkt.tradeConnectivity = Math.max(0.45, Math.round(((mkt.tradeConnectivity || 1.0) * 0.9) * 100) / 100);
        }
        b.unrest = Math.min(100, (b.unrest || 0) + 6);
      }
    }
  }

  if (!alreadyFrozenFreshly) {
    if (!world.history) world.history = [];
    pushHistoricalEvent(world, {
      id: generateUniqueId('hist_bank_freeze'),
      year: curYear,
      title: `Banking Insolvency & Credit Freeze: ${bank.name}`,
      category: 'Great Cataclysm',
      description: `${bank.name} fell below the 20% bullion reserve floor (${reasonNote || 'sovereign default contagion'}) and suspended all continental underwriting until ${bank.creditFreezeUntilYear} AC.`,
      realmId: defaultingRealmId,
      rootCauseTag: 'credit_freeze',
    });
  }
}

export function recapitalizeInsolventBank(
  bankId: string,
  sponsorRealmId: string,
  world: WorldState
): { success: boolean; message: string } {
  const economy = ensureEconomy(world);
  const bank = economy.bankInstitutions.find((b) => b.id === bankId);
  const sponsorRealm = world.realms?.find((r) => r.id === sponsorRealmId);
  const sponsorRuler = sponsorRealm?.rulerId
    ? world.characters?.find((c) => c.id === sponsorRealm.rulerId && c.isAlive !== false)
    : undefined;
  if (!bank || !sponsorRealm) {
    return { success: false, message: 'Bank or sponsoring realm not found.' };
  }
  const bailoutGold = 500;
  if ((sponsorRealm.treasury || 0) < bailoutGold) {
    return {
      success: false,
      message: `${sponsorRealm.name} lacks ${bailoutGold}g in the Crown Fisc to recapitalize ${bank.name}.`,
    };
  }
  sponsorRealm.treasury = Math.round(((sponsorRealm.treasury || 0) - bailoutGold) * 10) / 10;
  recordRealmBudgetExtra(sponsorRealm, world, 'buildingSubsidies', bailoutGold);
  recordRealmJournalEntry(sponsorRealm, world, {
    statementScope: 'Investing',
    debitAccount: 'Civic Infrastructure & Municipal CapEx',
    creditAccount: 'Crown Fisc Cash Vault',
    amount: bailoutGold,
    memo: `Crown recapitalization bailout for ${bank.name}`,
    counterparty: bank.name,
  });

  bank.treasury = Math.round((bank.treasury + bailoutGold) * 10) / 10;
  bank.isSolvent = true;
  bank.creditFreezeUntilYear = undefined;
  bank.liquidityRatio = computeBankLiquidityRatio(bank);
  bank.opinionOfCrown = Math.min(100, (bank.opinionOfCrown || 0) + 35);
  if (bank.hostileRealmIds) {
    bank.hostileRealmIds = bank.hostileRealmIds.filter((id) => id !== sponsorRealm.id);
  }
  if (sponsorRuler && bank.patricianCharacterId) {
    sponsorRuler.hooksHeld = sponsorRuler.hooksHeld || [];
    sponsorRuler.hooksHeld.push({
      targetId: bank.patricianCharacterId,
      targetName: bank.patricianName || bank.name,
      holderId: sponsorRuler.id,
      holderName: sponsorRuler.name,
      type: 'Strong',
      reason: `Underwrote ${bailoutGold}g Crown recapitalization of ${bank.name}`,
    });
    sponsorRuler.prestige = (sponsorRuler.prestige || 100) + 60;
  }

  if (!world.history) world.history = [];
  pushHistoricalEvent(world, {
    id: generateUniqueId('hist_bank_bailout'),
    year: world.currentYear || 1042,
    title: `${sponsorRealm.name} Recapitalizes ${bank.name}`,
    category: 'Diplomacy',
    description: `${sponsorRuler?.name || sponsorRealm.name} injected ${bailoutGold}g of hard bullion into ${bank.name}, lifting the continental credit freeze and binding ${bank.patricianName} by a Strong Hook.`,
    realmId: sponsorRealm.id,
    primaryActorId: sponsorRuler?.id,
  });

  return {
    success: true,
    message: `Recapitalized ${bank.name} with ${bailoutGold}g and lifted its credit freeze.`,
  };
}

export function takeBankLoan(
  world: WorldState,
  bankId: string,
  borrowerId: string,
  principal: number
): { success: boolean; message: string; loan?: BankLoan } {
  const economy = ensureEconomy(world);
  const bank = economy.bankInstitutions.find((b) => b.id === bankId);
  const borrower = world.characters?.find((c) => c.id === borrowerId);

  if (!bank || !borrower) {
    return { success: false, message: 'Invalid bank or borrower entity.' };
  }

  if (bank.creditFreezeUntilYear && bank.creditFreezeUntilYear >= (world.currentYear || 1042)) {
    return {
      success: false,
      message: `Credit Freeze: ${bank.name} has suspended new underwriting until ${bank.creditFreezeUntilYear} AC.`,
    };
  }

  const borrowerRealm = world.realms?.find((r) => r.rulerId === borrower.id);
  if (borrowerRealm && bank.hostileRealmIds?.includes(borrowerRealm.id)) {
    return {
      success: false,
      message: `Credit Denied: ${bank.name} maintains a merchant boycott against ${borrowerRealm.name}.`,
    };
  }
  const borrowerRealmBudget = borrowerRealm ? ensureRealmBudget(borrowerRealm, world) : undefined;
  if (borrowerRealmBudget && borrowerRealmBudget.bankruptcyUntilYear > world.currentYear) {
    return {
      success: false,
      message: `Credit Denied: ${borrowerRealm!.name} is under Crown Bankruptcy until ${borrowerRealmBudget.bankruptcyUntilYear}.`,
    };
  }

  let activeBorrowerLoans = 0;
  let borrowerExistingBankDebt = 0;
  for (const bk of economy.bankInstitutions) {
    for (const l of bk.activeLoans) {
      const sameAccount =
        l.borrowerId === borrowerId || (borrowerRealm && l.realmId === borrowerRealm.id);
      if (!sameAccount) continue;
      if (l.isDefaulted) {
        return { success: false, message: `Credit Denied: ${borrower.name} has an unresolved loan default on record.` };
      }
      if (l.remainingBalance > 0) {
        activeBorrowerLoans += 1;
        borrowerExistingBankDebt += l.remainingBalance;
      }
    }
  }
  if (activeBorrowerLoans >= 2) {
    return { success: false, message: `Credit Denied: ${borrower.name} already carries ${activeBorrowerLoans} active bank indentures.` };
  }

  if (bank.treasury < principal || !bank.isSolvent) {
    return { success: false, message: `${bank.name} does not hold sufficient vault bullion to underwrite this indenture.` };
  }

  // Risk-adjusted interest formula & mandatory asset-backed collateral pledge
  const coinPurity = borrowerRealm ? (economy.realmCoinPurity?.[borrowerRealm.id] ?? 1.0) : 1.0;
  const debasementRisk = Math.max(0, (1.0 - coinPurity) * 0.40);
  const realmGdp = borrowerRealm ? getRealmGDP(borrowerRealm.id, world) : 250;
  const totalLeverage = (borrowerRealmBudget?.domesticDebtOwed || 0) + borrowerExistingBankDebt + principal;
  const debtToGdp = totalLeverage / Math.max(100, realmGdp);
  const sovereignLeverage = Math.max(0, (debtToGdp - 0.45) * 0.12);
  const politicalStigma =
    (borrowerRealm?.clericalDossier?.isExcommunicated ? 0.04 : 0) +
    ((bank.opinionOfCrown || 0) < -15 ? 0.03 : 0);

  let createdCollateral: CollateralPledge | undefined;
  const requiresCollateral = Boolean(borrowerRealm && (coinPurity < 0.90 || debtToGdp > 0.80));
  if (requiresCollateral && borrowerRealm) {
    const existingPledgedBurgIds = new Set(
      (bank.pledgedCollaterals || []).filter((p) => !p.foreclosed).map((p) => p.burgId)
    );
    const realmBurgs = (world.burgs || []).filter((b) => b.stateId === borrowerRealm.id && !existingPledgedBurgIds.has(b.id));
    const portTarget = realmBurgs.find((b) => b.type === 'Trade Port' || b.type === 'Fishing Port' || b.tier === 'port');
    const mineTarget = realmBurgs.find((b) => (b.mines && b.mines.length > 0) || b.type === 'Mountain Hamlet');
  const collateralTarget =
    bank.specialty === 'mining_consortium'
      ? mineTarget || portTarget || realmBurgs[0]
      : portTarget || mineTarget || realmBurgs[0];
    if (collateralTarget) {
      const isPort = Boolean(portTarget && collateralTarget.id === portTarget.id);
      createdCollateral = {
        loanId: '',
        realmId: borrowerRealm.id,
        burgId: collateralTarget.id,
        pledgeType: isPort ? 'port_customs' : 'mine_royalty',
        pledgedSharePct: isPort ? 0.40 : 0.50,
        foreclosed: false,
      };
    }
  }
  const collateralDiscount = createdCollateral ? 0.02 : 0;
  const homeAffinityDiscount =
    borrowerRealm &&
    ((bank.regionalFocusRealmId && bank.regionalFocusRealmId === borrowerRealm.id) ||
      (bank.isMilitaryOrder &&
        (!bank.orderPatronFaithId || bank.orderPatronFaithId === (borrowerRealm.religionId || borrowerRealm.religion)) &&
        !borrowerRealm.clericalDossier?.isExcommunicated &&
        !borrowerRealm.clericalDossier?.isSchismatic))
      ? 0.01
      : 0;
  const borrowerEff = borrowerRealm ? getRealmEffectiveMasteries(borrowerRealm, world) : null;
  const billsDiscount = realmHasTech(borrowerRealm?.id, 'bills_of_exchange', world) ? 0.015 : 0;
  const guildFactorDiscount =
    (borrowerEff?.has('guild_factor') ? 0.012 * borrowerEff.strength('guild_factor') : 0) +
    (borrowerEff?.has('golden_age_treasurer') ? 0.02 * borrowerEff.strength('golden_age_treasurer') : 0);
  const effectiveInterestRate = Math.max(
    0.04,
    Math.min(
      0.35,
      Math.round(
        ((bank.baseInterestRate || 0.07) +
          debasementRisk +
          sovereignLeverage +
          politicalStigma -
          collateralDiscount -
          homeAffinityDiscount -
          billsDiscount -
          guildFactorDiscount) *
          1000
      ) / 1000
    )
  );

  bank.treasury = Math.round((bank.treasury - principal) * 10) / 10;
  if (borrowerRealm) {
    borrowerRealm.treasury = Math.round(((borrowerRealm.treasury || 0) + principal) * 10) / 10;
    const budget = borrowerRealmBudget || ensureRealmBudget(borrowerRealm, world);
    budget.lastLoanMonth = world.month || 1;
    recordRealmBudgetExtra(borrowerRealm, world, 'debtIssued', principal);
  } else {
    borrower.treasury = Math.round(((borrower.treasury || 0) + principal) * 10) / 10;
    borrower.lastLoanMonth = world.month || 1;
  }

  const loan: BankLoan = {
    id: generateUniqueId('loan'),
    bankName: bank.name,
    bankId: bank.id,
    borrowerId,
    realmId: borrowerRealm?.id,
    principal,
    remainingBalance: principal,
    annualInterestRate: effectiveInterestRate,
    monthsRemaining: 36,
    isDefaulted: false,
    patricianHookGranted: false,
  };

  bank.activeLoans.push(loan);
  if (createdCollateral) {
    createdCollateral.loanId = loan.id;
    if (!bank.pledgedCollaterals) bank.pledgedCollaterals = [];
    bank.pledgedCollaterals.push(createdCollateral);
  }
  bank.liquidityRatio = computeBankLiquidityRatio(bank);

  return {
    success: true,
    message: `DEBT INDENTURE SEALED: Borrowed ${principal} gold from ${bank.name} at ${(effectiveInterestRate * 100).toFixed(1)}% annual interest${createdCollateral ? ` (collateralized on ${createdCollateral.pledgeType === 'port_customs' ? 'port customs' : 'mineral royalties'})` : ''}.`,
    loan,
  };
}
// ============================================================================
// STRUCTURAL SUPPLY & DEMAND ENGINE (62 COMMODITIES, CLIMATE-LOCKED EXTRACTION)
// ============================================================================

export interface SupplyDemandResult {
  production: number;
  consumption: number;
}

export function calculateStructuralSupplyAndDemand(
  burg: Burg,
  world: WorldState,
  tickCtx?: {
    idx: WorldTickIndex;
    siegedBurgIds: Set<string>;
    armyColors: Set<string>;
    infectedCountyIds: Set<string>;
    blockadedBurgIds?: Set<string>;
  }
): Record<CommodityType, SupplyDemandResult> {
  const result = {} as Record<CommodityType, SupplyDemandResult>;

  // 1. Gather Municipal & Climate Context (using cached static biome extraction flags when paintRevision matches)
  const paintRev = world.paintRevision || 0;
  let cli = burg.cachedExtractionProfile;
  if (!cli || cli.paintRevision !== paintRev) {
    const cell = resolveCellByIndex(world, burg.cellIndex, tickCtx?.idx.cellByIndex);
    const computed = classifyClimateFlags({
      biome: cell?.biome || '',
      elevation: cell?.elevation ?? 0.35,
      temperature: cell?.temperature,
      moisture: cell?.moisture,
      isCoast: Boolean(cell?.isCoast || burg.type?.includes('Port')),
      isRiver: cell?.isRiver,
      reliefType: cell?.reliefType,
    });
    cli = { paintRevision: paintRev, ...computed };
    burg.cachedExtractionProfile = cli;
  }

  const econProfile = computeSettlementEconomicProfile(burg);
  const dev = econProfile.developmentLevel;
  const pop = burg.population < 50 ? Math.round(burg.population * 1000) : (burg.population || 2500);
  const popK = Math.max(0.25, pop / 1000);
  const buildings = burg.buildings || [];
  const slotMap = burg.buildingSlots || {};
  const hasBuildingFamily = (keywords: string[]) =>
    buildings.some((b) => keywords.some((kw) => b.toLowerCase().includes(kw)));

  const hasGuild =
    hasBuildingFamily(['guild', 'bourse', 'exchange', 'bank']) ||
    (slotMap.mt_guilds?.level || 0) > 0 ||
    (slotMap.mt_bourse?.level || 0) > 0 ||
    (slotMap.rm_bourse?.level || 0) > 0 ||
    (slotMap.rm_manufactories?.level || 0) > 0 ||
    (slotMap.tp_bank?.level || 0) > 0;
  const hasMill =
    hasBuildingFamily(['mill', 'granary', 'silo']) ||
    (slotMap.fv_mill?.level || 0) > 0 ||
    (slotMap.fv_tillage?.level || 0) > 0 ||
    (slotMap.mt_cisterns?.level || 0) > 0;
  const hasFoundry =
    hasBuildingFamily(['foundry', 'armory', 'smithy', 'forge']) ||
    (slotMap.mh_smelter?.level || 0) > 0 ||
    (slotMap.bf_arsenal?.level || 0) > 0 ||
    (slotMap.rm_manufactories?.level || 0) > 0;
  const hasKeep =
    hasBuildingFamily(['keep', 'citadel', 'bastion', 'wall']) ||
    (slotMap.bf_keep?.level || 0) > 0 ||
    (slotMap.cc_palace?.level || 0) > 0 ||
    (slotMap.mt_walls?.level || 0) > 0;
  const hasWonder =
    hasBuildingFamily(['wonder', 'cathedral', 'monastery']) ||
    (slotMap.as_cathedral?.level || 0) > 0 ||
    (slotMap.rm_wonder?.level || 0) > 0 ||
    (slotMap.tp_pharos?.level || 0) > 0 ||
    (slotMap.cc_monument?.level || 0) > 0;

  const season = world.currentSeason || 'Summer';
  const leviesRaised = Boolean(burg.leviesRaised);
  const isCoastal = Boolean(cli.isCoastal || burg.type.includes('Port'));
  const isMountain = Boolean(
    cli.isMountain ||
      burg.type === 'Mountain Hamlet' ||
      burg.type === 'Border Fortress'
  );
  const isHillsOrHighland = Boolean(cli.isHighland || isMountain);
  const isForest = cli.isForest;
  const isArid = cli.isDesert || cli.isSavanna || cli.isSteppe;
  const isWarm = cli.isWarm;
  const isWetland = cli.isWetland;
  const isRiver = cli.isRiver;
  const isAgrarian = burg.type === 'Farming Village' || burg.type === 'Market Town';
  const isUrbanHub =
    burg.type === 'Capital Citadel' || burg.type === 'Royal Metropolis' || burg.type === 'Trade Port';

  // 2. Warfare & Siege Modifiers
  const isUnderSiege = tickCtx
    ? tickCtx.siegedBurgIds.has(burg.id)
    : (world.activeSieges || []).some((s) => s.holdingId === burg.id || s.holdingName.includes(burg.name));
  const realmColor = tickCtx
    ? tickCtx.idx.realmById.get(burg.stateId)?.color
    : world.realms.find((r) => r.id === burg.stateId)?.color;
  const atWar = tickCtx
    ? Boolean(isUnderSiege || (realmColor && tickCtx.armyColors.has(realmColor)))
    : (world.armies || []).some((a) => a.color === realmColor) || isUnderSiege;

  // 3. Health & Plague Context
  const hasPlague = tickCtx
    ? tickCtx.infectedCountyIds.has(burg.countyId)
    : (world.epidemics || []).some((e) => e.infectedProvinceIds.includes(burg.countyId));

  // 4. Noble Court Splendor & Prestige
  const ruler = burg.ownerId
    ? tickCtx
      ? tickCtx.idx.charById.get(burg.ownerId)
      : world.characters?.find((c) => c.id === burg.ownerId)
    : undefined;
  const prestige = ruler?.prestige || 100;
  const isCapital = burg.isCapital;
  const weatherTradeMult = world.activeWeatherMod?.tradeFlowMult ?? 1.0;
  const tradePull = Math.min(
    1.8,
    Math.max(
      0.7,
      ((burg.tradeConnectivity || 1.0) * 0.8 + (burg.connectedRouteCount || 1) * 0.08) * weatherTradeMult
    )
  );

  // Winter Fuel Surge (+65% on heating & spirits) modulated by climate epoch
  const climateHeatMult = world.climateEpoch?.winterHeatMult ?? 1.0;
  const winterHeatMult = (season === 'Winter' ? 1.65 : 1.0) * climateHeatMult;

  // Helper setter supporting climate-locked zero extraction
  const setFlow = (comm: CommodityType, prod: number, cons: number, minProd: number = 0.2) => {
    result[comm] = {
      production: Math.max(minProd, Math.round(prod * 10) / 10),
      consumption: Math.max(0.2, Math.round(cons * 10) / 10),
    };
  };

  // ==========================================================================
  // A. STAPLE SUSTENANCE, CASH CROPS & REFINED FOOD/DRINK (12 Commodities)
  // ==========================================================================
  const seasonHarvest =
    season === 'Winter' ? 0.35 : season === 'Autumn' ? 1.45 : season === 'Spring' ? 0.95 : 1.15;
  // Linear in labor scarcity (was 1/sqrt floored at 0.84, which hid depopulation).
  // A 1.5x-scarce workforce now yields ~0.67x output instead of 0.84x.
  const laborScarcityOutFactor = (burg.laborScarcityMult || 1.0) > 1.05 ? Math.max(0.55, 1 / burg.laborScarcityMult!) : 1.0;
  const laborMult = (leviesRaised ? 0.65 : 1.0) * (isUnderSiege ? 0.30 : 1.0) * laborScarcityOutFactor;
  const millBoost = hasMill ? 1.22 : 1.0;
  const agrarianAreaBoost = isAgrarian ? 1.55 : isUrbanHub ? 0.72 : 1.1;
  const weatherHarvest = (world.activeWeatherMod?.harvestMult ?? 1.0) * (world.climateEpoch?.harvestMult ?? 1.0);
  const weatherLivestock = world.activeWeatherMod?.livestockMult ?? 1.0;
  const harvestMult = seasonHarvest * laborMult * millBoost * weatherHarvest;

  const hinterlandBoost = 1 + Math.min(3.2, popK * 0.042);
  const biomeGrainMult = cli.isTundra
    ? 0.18
    : cli.isDesert
    ? (isRiver ? 0.80 : 0.22)
    : cli.isTaiga
    ? 0.48
    : cli.isRainforest
    ? 0.62
    : isRiver
    ? 1.38
    : cli.isSteppe
    ? 1.05
    : 1.0;
  const baseFoodProd =
    (isMountain ? 5.2 : 9.8) *
    biomeGrainMult *
    harvestMult *
    agrarianAreaBoost *
    econProfile.primaryOutputMult *
    hinterlandBoost;
  const effectivePopLoad = popK <= 24 ? popK : 24 + (popK - 24) * 0.36;
  const foodCons = Math.max(1.2, effectivePopLoad * (isUrbanHub ? 0.92 : 0.72) + (leviesRaised ? 1.5 : 0));

  setFlow('Grain', baseFoodProd * 1.35, foodCons * 1.15);
  setFlow('Livestock', (cli.isSteppe || cli.isSavanna ? 12.0 : isAgrarian ? 9.5 : cli.isTundra ? 4.5 : 6.0) * harvestMult * weatherLivestock, foodCons * 0.48);
  const isPortBlockaded = tickCtx?.blockadedBurgIds
    ? tickCtx.blockadedBurgIds.has(burg.id)
    : (world.activeWars || []).some((w) => (w.blockadedBurgIds || []).includes(burg.id));
  const fishSeaIcePenalty = world.activeWeather?.frozenSeaLanes ? 0.45 : 1.0;
  const fishBlockadePenalty = isPortBlockaded ? 0.15 : 1.0;
  setFlow(
    'Dried Fish',
    isCoastal || isRiver ? (cli.isCold ? 18.0 : 14.5) * (season === 'Winter' ? 0.65 : 1.2) * fishSeaIcePenalty * fishBlockadePenalty : 0,
    isCoastal ? foodCons * 0.38 : foodCons * 0.16,
    0
  );
  setFlow('Salt', isCoastal ? 14 : cli.isDesert ? 11.5 : isMountain ? 7 : 0.4, foodCons * 0.32 + (season === 'Autumn' ? 5.5 : 1.8));
  setFlow('Olive Oil', !isMountain && !cli.isCold && !cli.isDesert && !cli.isRainforest && !isWetland && isWarm ? 9.5 * harvestMult : 0, Math.min(12, popK * 0.16), 0);
  setFlow('Ale & Beer', (isCapital ? 15.0 : hasGuild || isUrbanHub ? 11.0 : 5.5) * Math.max(0.55, harvestMult), Math.min(18, popK * 0.24));
  setFlow('Cheese', (isMountain || isArid || isAgrarian ? 10.5 : 5.5) * Math.max(0.45, harvestMult * weatherLivestock), foodCons * 0.24);
  setFlow('Orchard Fruit', !isMountain && !cli.isTundra && !cli.isDesert ? 9.5 * (season === 'Autumn' ? 1.9 : season === 'Winter' ? 0.08 : 0.85) : 0, Math.min(12, popK * 0.18), 0);
  setFlow('Honey', isForest || (!isMountain && !cli.isTundra && !cli.isDesert) ? 8.0 * (season === 'Winter' ? 0.15 : 1.15) : 0.3, Math.min(9, popK * 0.12));
  setFlow('Herbs', isForest || isRiver || isWetland ? 9.5 : 1.8, hasPlague ? Math.min(28, popK * 0.9) + 4 : Math.min(11, popK * 0.18));
  // Climate-locked warm-latitude plantation & tavern spirit chain
  setFlow(
    'Cane Sugar',
    isWarm && !cli.isTundra && !cli.isTaiga && !isMountain && (!cli.isDesert || isRiver) && (cli.isRainforest || isCoastal || isRiver)
      ? (isCoastal || isRiver ? 12.5 : 8.5) * Math.max(0.45, harvestMult)
      : 0,
    Math.min(10, popK * 0.14) + (isCapital || isUrbanHub ? 2.8 : 0.6),
    0
  );
  setFlow(
    'Distilled Spirits',
    isUrbanHub || isCoastal || isCapital ? 10.5 : 3.5,
    (Math.min(10, popK * 0.14) + (isCoastal ? 3.0 : 0.8) + (hasPlague ? 2.5 : 0)) * winterHeatMult
  );

  // ==========================================================================
  // B. STRATEGIC METALLURGY, TOOLS, ARMS & GUNPOWDER (14 Commodities)
  // ==========================================================================
  const devExtractionScale =
    1.0 + (dev >= 70 ? 0.22 : 0) + (dev >= 85 ? 0.22 : 0) + (dev >= 100 ? 0.28 : 0);
  const mineMult = (isMountain ? 2.4 : isHillsOrHighland ? 1.25 : isUrbanHub ? 0.45 : 0.25) * devExtractionScale;
  const warDemandMult = atWar || isUnderSiege || leviesRaised ? 2.4 : 1.0;

  setFlow(
    'Iron',
    12.5 * mineMult * (hasFoundry ? 1.25 : 1.0),
    (Math.min(16, popK * 0.28) + dev * 0.18 + (atWar ? 14 : 3)) * warDemandMult
  );
  setFlow('Copper', 9.0 * mineMult, Math.min(10, popK * 0.16) + dev * 0.15 + (hasGuild ? 4.5 : 1.5));
  setFlow('Tin', isHillsOrHighland ? 6.0 * mineMult : 0.4, 3.0 + (hasFoundry ? 4.5 : 1.0));
  setFlow(
    'Lead',
    isHillsOrHighland ? 7.5 * mineMult : 0.3,
    (isCapital || hasKeep ? 7 : 2) + (isUnderSiege ? 13 : 0) + (dev > 40 ? 3.5 : 1)
  );
  setFlow(
    'Coal',
    (isHillsOrHighland ? 12.5 * mineMult : isForest ? 3.5 * devExtractionScale : 0.5),
    (4.5 + (hasFoundry ? 7 : 1.5) + dev * 0.08) * winterHeatMult
  );
  setFlow('Sulfur', isMountain ? 7.5 : 0, isUnderSiege ? 11 : atWar ? 5.5 : 1.4, 0);
  setFlow(
    'Saltpeter',
    isArid || (isWarm && isCoastal) ? 8.5 : isUrbanHub && dev > 45 ? 2.5 : 0,
    (atWar ? 7.0 : 1.5) + (isUnderSiege ? 6.0 : 0),
    0
  );
  setFlow(
    'Blackpowder',
    isCapital || hasFoundry || isUrbanHub ? 9.0 : 1.5,
    (isUnderSiege ? 12.0 : atWar ? 6.5 : 1.2) + (hasKeep ? 2.0 : 0)
  );
  setFlow(
    'Tools & Ironware',
    (hasFoundry || isUrbanHub || isCapital ? 17.5 : 6.5) * devExtractionScale,
    Math.max(2.0, Math.min(16, popK * 0.28) + dev * 0.14 + (isMountain ? 3.5 : 1.2))
  );
  setFlow(
    'Steel Arms & Armor',
    hasFoundry || isCapital ? 11.5 : isUrbanHub ? 6.0 : 1.2,
    (2.0 + (atWar ? 11.0 : 2.2) + (isUnderSiege ? 6.0 : 0)) * (leviesRaised ? 1.4 : 1.0)
  );
  setFlow(
    'Bronze & Brassware',
    hasFoundry || isUrbanHub || isCapital ? 10.0 : 2.5,
    2.2 + (isCoastal ? 2.5 : 0.6) + (hasWonder ? 3.0 : 0) + (atWar ? 3.5 : 0)
  );
  setFlow('Tar & Pitch', isForest ? 13 : 0.6, (isCoastal ? 8.5 : 1.8) + (isUnderSiege ? 14 : atWar ? 5.5 : 1.0));
  setFlow('Warhorses', isArid || (!isForest && !isMountain) ? 7.5 : 0.5, (atWar ? 7.5 : 1.8) + (isCapital ? 3.5 : 0.8));
  setFlow('Crossbow Bolts', isCapital || isForest || hasFoundry ? 17.5 : 3.5, isUnderSiege ? 18 : leviesRaised ? 9 : 3.5);
  setFlow('Tanned Leather', (isUrbanHub ? 14.5 : 9.0) * Math.max(0.55, harvestMult), 3.5 + Math.min(10, popK * 0.16) + (atWar ? 7 : 2));

  // ==========================================================================
  // C. CIVIC CONSTRUCTION, MASONRY & ROPE (8 Commodities)
  // ==========================================================================
  const reconBoost = (burg.reconstructionBoostUntilYear || 0) >= (world.currentYear || 1042) ? 1.45 : 1.0;
  setFlow(
    'Timber',
    (isForest ? 22 : isRiver ? 5.0 : 1.5) * devExtractionScale,
    (Math.min(14, popK * 0.25) + dev * 0.22 + (isUnderSiege ? 10 : 0)) * winterHeatMult * reconBoost
  );
  setFlow('Stone', isMountain ? 20 : isHillsOrHighland ? 9 : 2.5, (dev * 0.32 + buildings.length * 2.2) * reconBoost);
  setFlow('Marble', isMountain && dev > 35 ? 6.5 : 0, (isCapital ? 5.5 : 0.8) + (hasWonder ? 7.5 : 0), 0);
  setFlow('Quarried Slate', isHillsOrHighland ? 12.5 : 0, (dev * 0.22 + (hasKeep ? 4.5 : 1)) * reconBoost, 0);
  setFlow('Bricks & Mortar', isRiver || isUrbanHub ? 15 : 4.5, (dev * 0.26 + Math.min(8, popK * 0.14)) * reconBoost);
  setFlow('Clay & Pottery', (isRiver ? 15 : 5.5) * devExtractionScale, Math.min(12, popK * 0.22));
  setFlow('Rope & Cordage', isCoastal ? 13.5 : 4.5, (isCoastal ? 9.5 : 2.5) + (atWar ? 4.5 : 0.8));
  setFlow(
    'Beeswax Candles',
    isForest ? 8.5 : 3.0,
    (Math.min(9, popK * 0.16) + (isCapital || hasWonder ? 4.5 : 0.8)) * winterHeatMult
  );

  // ==========================================================================
  // D. TEXTILES, CHANCERY & CODICES (7 Commodities)
  // ==========================================================================
  setFlow('Wool', !isForest ? 14 * Math.max(0.5, harvestMult) : 3.5, Math.min(14, popK * 0.25) + (season === 'Winter' ? 7 : 1.8));
  setFlow('Linen & Flax', (isRiver ? 12.5 : 3.0) * Math.max(0.5, harvestMult) * devExtractionScale, Math.min(11, popK * 0.20));
  setFlow('Fine Woolen Cloth', isCapital ? 24.0 : hasGuild || isUrbanHub ? 16.5 : 2.8, Math.min(12, popK * 0.15) + (prestige > 450 ? 3.5 : 1.0));
  setFlow(
    'Parchment & Vellum',
    (isCapital ? 21.0 : isUrbanHub ? 13.0 : 5.5) * Math.max(0.65, harvestMult),
    (isCapital ? 7.5 : 3.2) + (dev > 45 ? 3.0 : 0.8) + (hasWonder ? 2.5 : 0)
  );
  setFlow(
    'Paper & Codices',
    isCapital ? 18.0 : isUrbanHub || hasWonder ? 11.0 : 3.0,
    (isCapital ? 8.5 : 3.0) + (dev > 40 ? 3.5 : 0.8) + (hasGuild ? 2.0 : 0)
  );
  setFlow('Dyes', isCoastal || isCapital ? 10.5 : 1.4, 2.2 + (hasGuild ? 4.5 : 1.0));
  setFlow('Glassware', (isCapital || isCoastal || hasGuild) && dev > 30 ? 15.0 : 1.0, 2.0 + (dev > 45 ? 3.5 : 0.8) + (hasWonder ? 2.0 : 0));

  // ==========================================================================
  // E. MEDICINE, APOTHECARY & PLAGUE DEFENSE (4 Commodities)
  // ==========================================================================
  const plagueMult = hasPlague ? 4.5 : 1.0;
  setFlow(
    'Medicinal Leeches',
    isRiver || isWetland || isForest ? 9.0 : 0,
    (1.8 + Math.min(6, popK * 0.10)) * plagueMult,
    0
  );
  setFlow(
    'Alchemical Mercury',
    isMountain ? 6.5 : 0,
    (1.2 + (dev > 45 ? 2.8 : 0.8)) * plagueMult,
    0
  );
  setFlow(
    'Myrrh & Resins',
    isWarm && isArid ? 7.5 : 0,
    (1.6 + (isCapital || hasWonder ? 2.8 : 0.8)) * (hasPlague ? 2.4 : 1.0),
    0
  );
  setFlow(
    'Apothecary Remedies',
    isCapital || isUrbanHub || hasWonder ? 10.5 : 2.5,
    (2.0 + Math.min(7, popK * 0.12)) * plagueMult
  );

  // ==========================================================================
  // F. NOBLE LUXURIES, REGALIA, PRESTIGE & RELIGION (14 Commodities)
  // ==========================================================================
  const nobleDemand = Math.max(0.4, prestige / 320 + (isCapital ? 2.4 : isUrbanHub ? 1.3 : 0.4));

  setFlow(
    'Wine',
    cli.isMildTemperate && !cli.isWetland && (!isMountain || dev > 36) ? 16.5 * Math.max(0.6, harvestMult) : 0,
    Math.min(12, popK * 0.18) + nobleDemand * 1.4,
    0
  );
  setFlow('Silk', isWarm && !cli.isDesert ? 10.5 * tradePull * 0.72 : 0, nobleDemand * 1.8, 0);
  setFlow('Spices', isWarm && !cli.isTundra && !cli.isTaiga ? 11.5 * tradePull * 0.72 : 0, Math.min(8, popK * 0.10) + nobleDemand * 1.6, 0);
  setFlow('Incense', cli.isDesert || cli.isSavanna || cli.isRainforest ? 8.5 : 0, 1.6 + (burg.isHolySite || hasWonder ? 7.5 : 1.5), 0);
  setFlow('Fine Porcelain', dev > 50 && (isRiver || isCapital) ? 8.5 : 0.5, nobleDemand * 1.6);
  setFlow('Gems', isMountain || (cli.isDesert && isHillsOrHighland) ? 5.2 : 0, nobleDemand * 1.4, 0);
  setFlow('Amber', isCoastal && !isWarm ? 7.2 : 0, nobleDemand * 1.1, 0);
  setFlow('Pearls', isCoastal && isWarm ? 6.8 : 0, nobleDemand * 1.3, 0);
  setFlow('Ivory', cli.isSavanna || cli.isRainforest ? 6.2 : 0, nobleDemand * 1.1, 0);
  setFlow('Tapestries', isCapital || dev > 36 ? 14.5 : 1.0, (isCapital ? 4.2 : 1.0) + nobleDemand);
  setFlow('Fine Saffron', isWarm && !cli.isDesert && !cli.isRainforest ? 6.2 : 0, nobleDemand * 1.4, 0);
  setFlow(
    'Furs',
    cli.isTundra || cli.isTaiga
      ? (season === 'Winter' || season === 'Autumn' ? 15.0 : 9.5)
      : isForest && !cli.isRainforest
      ? (season === 'Winter' || season === 'Autumn' ? 10.5 : 5.0)
      : 0,
    (1.8 + nobleDemand) * winterHeatMult,
    0
  );
  setFlow('Holy Relics', burg.isHolySite ? 3.8 : 0.1, burg.isHolySite ? 1.0 : 2.5);
  setFlow(
    'Jewelry & Regalia',
    isCapital || (hasGuild && dev > 45) ? 5.5 : 0.8,
    nobleDemand * 1.35 + (isCapital ? 1.8 : 0.2)
  );

  // ==========================================================================
  // G. BULLION (2 Commodities - Climate/Geology Locked)
  // ==========================================================================
  setFlow('Silver', isMountain ? 2.0 : isHillsOrHighland ? 0.6 : 0, 2.5 + Math.min(8, popK * 0.12) + (dev > 45 ? 3.5 : 1.0), 0);
  setFlow('Gold', isMountain && (dev > 38 || isCapital) ? 0.85 : isMountain ? 0.4 : isHillsOrHighland && dev > 48 ? 0.2 : 0, 1.5 + (isCapital ? 3.8 : 0.8), 0);

  // Apply SettlementEconomicProfile multipliers across primary, artisan, and urban/luxury demand tiers
  // (Grain already scaled via baseFoodProd; avoid double-scaling Grain)
  const ARTISAN_GOODS = new Set<CommodityType>([
    'Ale & Beer',
    'Distilled Spirits',
    'Blackpowder',
    'Tools & Ironware',
    'Steel Arms & Armor',
    'Bronze & Brassware',
    'Crossbow Bolts',
    'Tanned Leather',
    'Bricks & Mortar',
    'Rope & Cordage',
    'Fine Woolen Cloth',
    'Parchment & Vellum',
    'Paper & Codices',
    'Glassware',
    'Apothecary Remedies',
    'Fine Porcelain',
    'Tapestries',
    'Jewelry & Regalia',
  ]);
  const LUXURY_GOODS = new Set<CommodityType>([
    'Wine',
    'Silk',
    'Spices',
    'Incense',
    'Fine Porcelain',
    'Gems',
    'Amber',
    'Pearls',
    'Ivory',
    'Tapestries',
    'Fine Saffron',
    'Furs',
    'Jewelry & Regalia',
  ]);
  const REFINED_DEMAND_GOODS = new Set<CommodityType>([
    'Tools & Ironware',
    'Timber',
    'Stone',
    'Bricks & Mortar',
    'Quarried Slate',
    'Fine Woolen Cloth',
    'Parchment & Vellum',
    'Paper & Codices',
    'Glassware',
    'Bronze & Brassware',
    'Beeswax Candles',
    'Tanned Leather',
    'Apothecary Remedies',
  ]);

  for (const commKey in result) {
    const comm = commKey as CommodityType;
    const flow = result[comm];
    if (!flow) continue;
    if (comm !== 'Grain' && flow.production > 0) {
      const prodScale = ARTISAN_GOODS.has(comm)
        ? econProfile.artisanOutputMult
        : econProfile.primaryOutputMult;
      flow.production = Math.round(flow.production * prodScale * 10) / 10;
    }
    if (LUXURY_GOODS.has(comm)) {
      flow.consumption = Math.max(0.2, Math.round(flow.consumption * econProfile.luxuryDemandMult * 10) / 10);
    } else if (REFINED_DEMAND_GOODS.has(comm)) {
      flow.consumption = Math.max(0.2, Math.round(flow.consumption * econProfile.refinedDemandMult * 10) / 10);
    }
  }

  // Bespoke building monthly commodity upkeep feeds genuine local demand for construction/craft materials
  for (const [upkeepComm, upkeepAmt] of Object.entries(econProfile.maintenance.monthlyCommodities || {})) {
    const comm = upkeepComm as CommodityType;
    const flow = result[comm];
    if (flow && upkeepAmt && upkeepAmt > 0) {
      flow.consumption = Math.round((flow.consumption + upkeepAmt * 0.45) * 10) / 10;
    }
  }

  // Reinforce declared local export specialties when physically viable in this biome/geography
  const specialtyGoods = new Set<CommodityType>(
    [burg.tradeGood, ...(burg.exports || [])].filter((g): g is CommodityType => Boolean(g && (result as any)[g]))
  );
  for (const spec of specialtyGoods) {
    const flow = result[spec];
    if (flow && flow.production > 0) {
      flow.production = Math.round(flow.production * 1.35 * 10) / 10;
    }
  }

  // Geographic Mines: inject active mineral extraction & industrial input demand
  const mineSummary = getBurgMiningSummary(burg);
  if (mineSummary.activeMines.length > 0) {
    for (const [commKey, extraOut] of Object.entries(mineSummary.productionByCommodity)) {
      const comm = commKey as CommodityType;
      const flow = result[comm];
      if (flow && extraOut) {
        flow.production = Math.round((flow.production + extraOut) * 10) / 10;
      }
    }
    for (const [inpKey, extraDemand] of Object.entries(mineSummary.inputDemandByCommodity)) {
      const inp = inpKey as CommodityType;
      const flow = result[inp];
      if (flow && extraDemand) {
        flow.consumption = Math.round((flow.consumption + extraDemand) * 10) / 10;
      }
    }
  }

  // Adopted Settlement Technologies: structural production & demand shifts
  if (burg.adoptedTechIds && burg.adoptedTechIds.length > 0) {
    const scaleProd = (c: CommodityType, mult: number) => {
      if (result[c] && result[c].production > 0) {
        result[c].production = Math.round(result[c].production * mult * 10) / 10;
      }
    };
    const scaleCons = (c: CommodityType, mult: number) => {
      if (result[c] && result[c].consumption > 0) {
        result[c].consumption = Math.round(result[c].consumption * mult * 10) / 10;
      }
    };
    if (hasBurgTech(burg, 'heavy_moldboard_plow')) {
      scaleProd('Grain', 1.25);
    }
    if (hasBurgTech(burg, 'three_field_rotation')) {
      scaleProd('Grain', 1.20);
      scaleProd('Linen & Flax', 1.15);
    }
    if (hasBurgTech(burg, 'selective_livestock_breeding')) {
      scaleProd('Livestock', 1.25);
      scaleProd('Wool', 1.25);
      scaleProd('Warhorses', 1.25);
    }
    if (hasBurgTech(burg, 'empirical_agronomy')) {
      scaleProd('Grain', 1.18);
      scaleProd('Orchard Fruit', 1.18);
      scaleProd('Linen & Flax', 1.18);
      scaleProd('Wine', 1.18);
    }
    if (hasBurgTech(burg, 'watermill_trip_hammers')) {
      scaleProd('Tools & Ironware', 1.22);
      scaleProd('Steel Arms & Armor', 1.18);
      scaleProd('Timber', 1.16);
    }
    if (hasBurgTech(burg, 'vertical_fulling_looms')) {
      scaleProd('Fine Woolen Cloth', 1.28);
      scaleProd('Tapestries', 1.25);
    }
    if (hasBurgTech(burg, 'blast_furnace_coke')) {
      scaleProd('Steel Arms & Armor', 1.30);
      scaleProd('Iron', 1.12);
      scaleProd('Coal', 1.12);
    }
    if (hasBurgTech(burg, 'monastic_scriptoria')) {
      scaleProd('Parchment & Vellum', 1.20);
      scaleProd('Paper & Codices', 1.20);
    }
    if (hasBurgTech(burg, 'moveable_type_press')) {
      scaleCons('Paper & Codices', 1.20);
    }
    if (hasBurgTech(burg, 'precision_clockwork')) {
      for (const ag of ARTISAN_GOODS) scaleProd(ag, 1.12);
    }
    if (hasBurgTech(burg, 'joint_stock_ventures')) {
      scaleProd('Silver', 1.15);
      scaleProd('Gold', 1.12);
      scaleProd('Tools & Ironware', 1.12);
    }
  }

  // Culture Specialties, Religious Liturgical Goods, Taboos & Pilgrimage Surges
  const burgRealmObj = burg.stateId
    ? tickCtx
      ? tickCtx.idx.realmById.get(burg.stateId)
      : world.realms?.find((r) => r.id === burg.stateId)
    : undefined;
  const burgCult = CultureEngine.getCompiledCulture(
    world,
    burg.cultureId || burg.culture || burgRealmObj?.cultureId || burgRealmObj?.culture
  );
  const burgRel = ReligionEngine.getCompiledReligion(
    world,
    burg.religionId || burgRealmObj?.religionId || burgRealmObj?.religion
  );

  if (burgCult) {
    for (const sg of burgCult.specialtyGoods) {
      const f = result[sg];
      if (!f) continue;
      if (f.production > 0) {
        f.production = Math.round(f.production * 1.24 * 10) / 10;
      } else if (!isUnderSiege && !isPortBlockaded && dev >= 24) {
        f.production = Math.round((1.4 + dev * 0.03) * 10) / 10;
      }
    }
    for (const tg of burgCult.tabooGoods) {
      const f = result[tg];
      if (!f) continue;
      f.consumption = Math.max(0.2, Math.round(f.consumption * 0.48 * 10) / 10);
    }
  }

  if (burgRel) {
    for (const lg of burgRel.liturgicalGoods) {
      const f = result[lg];
      if (!f) continue;
      f.consumption = Math.round(f.consumption * (burg.isHolySite || hasWonder ? 1.48 : 1.28) * 10) / 10;
    }
    for (const tg of burgRel.tabooGoods) {
      const f = result[tg];
      if (!f) continue;
      f.consumption = Math.max(0.2, Math.round(f.consumption * 0.42 * 10) / 10);
      if (f.production > 0 && !specialtyGoods.has(tg)) {
        f.production = Math.round(f.production * 0.6 * 10) / 10;
      }
    }
  }

  // Active Pilgrimage Routes drive shrine hospitality & devotional consumption
  let pilgrimIntensitySum = 0;
  for (const pr of world.pilgrimageRoutes || []) {
    if (pr.toBurgId === burg.id) pilgrimIntensitySum += pr.pilgrimIntensity;
  }
  if (pilgrimIntensitySum > 0 && !isUnderSiege) {
    const pMult = 1 + Math.min(0.45, pilgrimIntensitySum / 220);
    for (const pComm of ['Grain', 'Beeswax Candles', 'Incense', 'Holy Relics', 'Parchment & Vellum'] as CommodityType[]) {
      const f = result[pComm];
      if (f) f.consumption = Math.round(f.consumption * pMult * 10) / 10;
    }
  }

  // Peaceful burgher/urban investment expands regional raw extraction alongside city growth
  if (!isUnderSiege && (burg.devastation || 0) < 25 && dev > 30) {
    const devRawBoost = 1 + Math.min(0.42, (dev - 30) * 0.011);
    for (const rawComm of ['Timber', 'Coal', 'Iron', 'Livestock', 'Wool', 'Clay & Pottery', 'Linen & Flax'] as CommodityType[]) {
      const f = result[rawComm];
      if (f && f.production > 0) {
        f.production = Math.round(f.production * devRawBoost * 10) / 10;
      }
    }
  }

  // Resilient non-crisis artisanal & rural raw-material floor so peaceful trade hubs keep supply circulating
  // even after local surface mines pinch out, while war/siege/blockade/famine crises still bite acutely.
  if (!isUnderSiege && !isPortBlockaded && !hasPlague && (burg.devastation || 0) < 35 && dev >= 22) {
    const resilientFlows: Partial<Record<CommodityType, number>> = {
      'Timber': isUrbanHub || isCapital ? 5.2 : 2.8,
      'Iron': isHillsOrHighland || isUrbanHub || isCapital ? 4.0 : 1.8,
      'Coal': isHillsOrHighland || isUrbanHub || isCapital ? 4.6 : 1.8,
      'Salt': isCoastal || isUrbanHub || isCapital ? 3.2 : 1.4,
      'Livestock': isUrbanHub || isCapital ? 4.4 : 2.4,
      'Wool': isUrbanHub || isCapital ? 3.0 : 1.6,
      'Clay & Pottery': isUrbanHub || isCapital || isRiver ? 4.2 : 2.0,
      'Linen & Flax': isUrbanHub || isCapital || isRiver ? 3.6 : 1.6,
      'Orchard Fruit': isUrbanHub || isCapital ? 3.2 : 1.4,
      'Herbs': isUrbanHub || isCapital ? 2.4 : 1.0,
      'Tools & Ironware': 3.6,
      'Tar & Pitch': isCapital || isUrbanHub ? 2.0 : 0.8,
      'Tanned Leather': 2.6,
      'Parchment & Vellum': isCapital || hasWonder || isUrbanHub ? 2.6 : 1.2,
      'Paper & Codices': isCapital || hasWonder || isUrbanHub ? 2.0 : 0.9,
    };
    const tradeFloorScale = Math.min(1.45, Math.max(0.80, tradePull * 0.90));
    for (const [ck, floorAmt] of Object.entries(resilientFlows)) {
      const c = ck as CommodityType;
      const f = result[c];
      const tabooBlocked = Boolean(burgRel?.tabooGoods.includes(c) || burgCult?.tabooGoods.includes(c));
      if (f && floorAmt && !tabooBlocked && f.production < floorAmt * tradeFloorScale) {
        f.production = Math.round(floorAmt * tradeFloorScale * 10) / 10;
      }
    }
  }

  return result;
}

export function syncBurgStructuralMarkets(
  burg: Burg,
  bMarket: BurgMarket,
  world: WorldState,
  isInit: boolean = false,
  inflationFactor: number = 1.0
): void {
  const flows = calculateStructuralSupplyAndDemand(burg, world);
  let monthlyTurnover = 0;

  for (const commKey in bMarket.markets) {
    const comm = commKey as CommodityType;
    const market = bMarket.markets[comm];
    const flow = flows[comm];
    if (flow) {
      market.monthlyProduction = flow.production;
      market.monthlyConsumption = flow.consumption;
    }

    if (isInit) {
      const isStaple = comm === 'Grain' || comm === 'Livestock' || comm === 'Dried Fish';
      const isLocallyProduced = (market.monthlyProduction || 0) > 0.5;
      const targetMonths = isStaple ? 5.5 : isLocallyProduced ? 2.2 : 0.75;
      const capLimit = isStaple ? 1200 : 500;
      market.maxStockpileCapacity = capLimit;
      const seededStock = Math.max(
        isStaple ? 24 : isLocallyProduced ? 4 : 1,
        Math.round(market.monthlyConsumption * targetMonths + market.monthlyProduction * 0.65)
      );
      market.stockpile = Math.min(capLimit, seededStock);
      market.currentPrice = calculateMarketPrice(market, inflationFactor, 0.85);
      market.lastMonthPrice = market.currentPrice;
    }

    // Real (base-price) output volume for the GDP proxy. Cash still settles at
    // currentPrice elsewhere; only the volume statistic is deflated so famine
    // price spikes can't masquerade as growth.
    monthlyTurnover += Math.min(market.monthlyProduction, market.monthlyConsumption) * (market.basePrice || market.currentPrice);
  }

  bMarket.tradeConnectivity = burg.tradeConnectivity || bMarket.tradeConnectivity;
  bMarket.totalMarketVolume = Math.round(monthlyTurnover);
  updateBurgFoodSecurity(bMarket, burg);
}
// ============================================================================
// MASTER 27 ACYCLIC RECIPE CATALOG (STRICT TOPOLOGICAL ORDER: DEPTH 1 -> 2 -> 3)
// ============================================================================

export const PRODUCTION_RECIPES: Record<string, ProductionRecipe> = {
  // --- DEPTH 1: RAW-ONLY RECIPES (19) ---
  'Tools & Ironware': {
    outputGood: 'Tools & Ironware',
    inputs: [{ commodity: 'Iron', amount: 0.72 }, { commodity: 'Coal', amount: 0.38 }, { commodity: 'Timber', amount: 0.32 }],
    baseYield: 1.55,
    description: 'Blacksmiths forge iron bars with coal and ash handles into plows, axes, and mining picks.',
  },
  'Bronze & Brassware': {
    outputGood: 'Bronze & Brassware',
    inputs: [{ commodity: 'Copper', amount: 1.0 }, { commodity: 'Tin', amount: 0.35 }, { commodity: 'Coal', amount: 0.5 }],
    baseYield: 1.1,
    description: 'Foundries alloy copper and tin into durable brass fittings, bells, and bronze ordnance.',
  },
  'Crossbow Bolts': {
    outputGood: 'Crossbow Bolts',
    inputs: [{ commodity: 'Iron', amount: 0.7 }, { commodity: 'Timber', amount: 0.8 }, { commodity: 'Furs', amount: 0.15 }],
    baseYield: 1.5,
    description: 'Fletchers and armorers shape seasoned wood shafts and forge hardened iron bolt points.',
  },
  'Blackpowder': {
    outputGood: 'Blackpowder',
    inputs: [{ commodity: 'Saltpeter', amount: 1.1 }, { commodity: 'Sulfur', amount: 0.45 }, { commodity: 'Coal', amount: 0.5 }],
    baseYield: 1.0,
    description: 'Powder mills grind purified saltpeter, brimstone sulfur, and charcoal into ordnance powder.',
  },
  'Ale & Beer': {
    outputGood: 'Ale & Beer',
    inputs: [{ commodity: 'Grain', amount: 1.2 }, { commodity: 'Timber', amount: 0.25 }],
    baseYield: 1.15,
    description: 'Breweries consume malted grain and timber casks to brew ale.',
  },
  'Wine': {
    outputGood: 'Wine',
    inputs: [{ commodity: 'Orchard Fruit', amount: 1.4 }, { commodity: 'Timber', amount: 0.25 }, { commodity: 'Clay & Pottery', amount: 0.2 }],
    baseYield: 1.0,
    description: 'Presses and vintners age orchard grapes inside seasoned oak casks and amphorae.',
  },
  'Cheese': {
    outputGood: 'Cheese',
    inputs: [{ commodity: 'Livestock', amount: 0.8 }, { commodity: 'Salt', amount: 0.2 }],
    baseYield: 1.1,
    description: 'Dairies consume livestock milk and salt to preserve hard wheels of cheese.',
  },
  'Dried Fish': {
    outputGood: 'Dried Fish',
    inputs: [{ commodity: 'Salt', amount: 0.45 }, { commodity: 'Timber', amount: 0.25 }],
    baseYield: 1.4,
    description: 'Coastal smokehouses cure and dry maritime catches over hardwood embers and sea salt.',
  },
  'Olive Oil': {
    outputGood: 'Olive Oil',
    inputs: [{ commodity: 'Orchard Fruit', amount: 1.5 }, { commodity: 'Clay & Pottery', amount: 0.25 }],
    baseYield: 1.0,
    description: 'Stone presses crush orchard olives into clay amphorae for lamp oil and cuisine.',
  },
  'Bricks & Mortar': {
    outputGood: 'Bricks & Mortar',
    inputs: [{ commodity: 'Clay & Pottery', amount: 1.2 }, { commodity: 'Coal', amount: 0.45 }],
    baseYield: 1.1,
    description: 'Kilns bake river clay using coal into durable ashlar bricks and lime mortar.',
  },
  'Glassware': {
    outputGood: 'Glassware',
    inputs: [{ commodity: 'Stone', amount: 0.8 }, { commodity: 'Coal', amount: 0.6 }, { commodity: 'Lead', amount: 0.3 }],
    baseYield: 0.9,
    description: 'Glassworks melt quartz sandstone and lead fluxes under high coal heat.',
  },
  'Fine Porcelain': {
    outputGood: 'Fine Porcelain',
    inputs: [{ commodity: 'Clay & Pottery', amount: 1.1 }, { commodity: 'Coal', amount: 0.7 }, { commodity: 'Tin', amount: 0.3 }],
    baseYield: 0.7,
    description: 'Artisan potters fire fine kaolin clay with tin-white glazes in ultra-high kilns.',
  },
  'Fine Woolen Cloth': {
    outputGood: 'Fine Woolen Cloth',
    inputs: [{ commodity: 'Wool', amount: 1.4 }, { commodity: 'Dyes', amount: 0.25 }],
    baseYield: 1.0,
    description: 'Weaving looms consume raw wool fleeces and dyes to produce fine cloth.',
  },
  'Parchment & Vellum': {
    outputGood: 'Parchment & Vellum',
    inputs: [{ commodity: 'Livestock', amount: 0.7 }, { commodity: 'Salt', amount: 0.2 }, { commodity: 'Herbs', amount: 0.15 }],
    baseYield: 0.95,
    description: 'Scriptoriums scrape and treat sheepskins for legal rolls and illuminated codices.',
  },
  'Paper & Codices': {
    outputGood: 'Paper & Codices',
    inputs: [{ commodity: 'Linen & Flax', amount: 1.1 }, { commodity: 'Timber', amount: 0.5 }, { commodity: 'Dyes', amount: 0.15 }],
    baseYield: 1.15,
    description: 'Water-powered rag mills pulp flax linen into bound chancery ledgers and codices.',
  },
  'Beeswax Candles': {
    outputGood: 'Beeswax Candles',
    inputs: [{ commodity: 'Honey', amount: 0.8 }, { commodity: 'Linen & Flax', amount: 0.2 }],
    baseYield: 1.05,
    description: 'Chandlers separate beeswax from honeycomb and insert spun flax wicks.',
  },
  'Tar & Pitch': {
    outputGood: 'Tar & Pitch',
    inputs: [{ commodity: 'Timber', amount: 1.1 }, { commodity: 'Coal', amount: 0.3 }],
    baseYield: 1.05,
    description: 'Forest kilns distill resinous pine heartwood into waterproof naval pitch.',
  },
  'Incense': {
    outputGood: 'Incense',
    inputs: [{ commodity: 'Myrrh & Resins', amount: 0.8 }, { commodity: 'Herbs', amount: 0.4 }, { commodity: 'Spices', amount: 0.3 }],
    baseYield: 0.9,
    description: 'Temple perfumers blend myrrh resins, aromatic herbs, and eastern spices into sacred incense.',
  },
  'Jewelry & Regalia': {
    outputGood: 'Jewelry & Regalia',
    inputs: [{ commodity: 'Gold', amount: 0.45 }, { commodity: 'Silver', amount: 0.6 }, { commodity: 'Gems', amount: 0.35 }, { commodity: 'Pearls', amount: 0.15 }],
    baseYield: 0.6,
    description: 'Royal goldsmiths craft crowns, signet rings, and filigree regalia from bullion and jewels.',
  },

  // --- DEPTH 2: USES DEPTH-1 GOODS (5) ---
  'Distilled Spirits': {
    outputGood: 'Distilled Spirits',
    inputs: [{ commodity: 'Cane Sugar', amount: 1.0 }, { commodity: 'Bronze & Brassware', amount: 0.15 }, { commodity: 'Timber', amount: 0.3 }],
    baseYield: 0.9,
    description: 'Alembic brass stills ferment cane molasses into high-proof naval spirits.',
  },
  'Tanned Leather': {
    outputGood: 'Tanned Leather',
    inputs: [{ commodity: 'Livestock', amount: 0.9 }, { commodity: 'Salt', amount: 0.25 }, { commodity: 'Tar & Pitch', amount: 0.2 }],
    baseYield: 1.0,
    description: 'Tanyards cure raw hides with salt brine and pitch tannins.',
  },
  'Rope & Cordage': {
    outputGood: 'Rope & Cordage',
    inputs: [{ commodity: 'Linen & Flax', amount: 1.2 }, { commodity: 'Tar & Pitch', amount: 0.3 }],
    baseYield: 1.2,
    description: 'Ropewalks twist raw flax and seal cordage with pine pitch for maritime rigging.',
  },
  'Tapestries': {
    outputGood: 'Tapestries',
    inputs: [{ commodity: 'Fine Woolen Cloth', amount: 1.0 }, { commodity: 'Silk', amount: 0.4 }, { commodity: 'Dyes', amount: 0.3 }],
    baseYield: 0.55,
    description: 'Master artisans weave dyed silk threads and fine wool into palace tapestries.',
  },
  'Holy Relics': {
    outputGood: 'Holy Relics',
    inputs: [
      { commodity: 'Gold', amount: 0.3 },
      { commodity: 'Incense', amount: 0.4 },
      { commodity: 'Gems', amount: 0.2 },
      { commodity: 'Ivory', amount: 0.25 },
    ],
    baseYield: 0.25,
    description: 'Cathedral goldsmiths encase sacred relics inside carved ivory and jeweled gold reliquaries.',
  },

  // --- DEPTH 3: USES DEPTH-2 GOODS (3) ---
  'Steel Arms & Armor': {
    outputGood: 'Steel Arms & Armor',
    inputs: [{ commodity: 'Iron', amount: 1.3 }, { commodity: 'Coal', amount: 0.9 }, { commodity: 'Tanned Leather', amount: 0.35 }],
    baseYield: 0.85,
    description: 'Master armorers carburize iron with coal and fit leather straps into plate and blades.',
  },
  'Warhorses': {
    outputGood: 'Warhorses',
    inputs: [{ commodity: 'Livestock', amount: 1.0 }, { commodity: 'Grain', amount: 1.8 }, { commodity: 'Tanned Leather', amount: 0.4 }],
    baseYield: 0.45,
    description: 'Royal studs consume grain fodder and leather barding to train armored destriers.',
  },
  'Apothecary Remedies': {
    outputGood: 'Apothecary Remedies',
    inputs: [{ commodity: 'Herbs', amount: 1.1 }, { commodity: 'Medicinal Leeches', amount: 0.5 }, { commodity: 'Distilled Spirits', amount: 0.25 }],
    baseYield: 0.95,
    description: 'Physicians compound herbal tinctures, distilled spirits, and leech kits to halt epidemics.',
  },
};

export function getActiveCommodities(): Record<string, ExtendedCommodityMeta> {
  const reg = globalModRegistry.getRegistry<ExtendedCommodityMeta & { id: string }>('commodities');
  if (reg.size() === 0) return COMMODITIES;
  const out: Record<string, ExtendedCommodityMeta> = {};
  for (const item of reg.getAll()) {
    out[item.id] = item;
  }
  return out;
}

export function getActiveProductionRecipes(): Record<string, ProductionRecipe> {
  const reg = globalModRegistry.getRegistry<ProductionRecipe & { id: string }>('recipes');
  if (reg.size() === 0) return PRODUCTION_RECIPES;
  const out: Record<string, ProductionRecipe> = {};
  for (const item of reg.getAll()) {
    out[item.id] = item;
  }
  return out;
}

const recipesListCache = new WeakMap<object, ReturnType<typeof Object.values>>();
function getCachedRecipesList<T extends Record<string, unknown>>(recipes: T): Array<T[keyof T]> {
  let list = recipesListCache.get(recipes) as Array<T[keyof T]> | undefined;
  if (!list) {
    list = Object.values(recipes) as Array<T[keyof T]>;
    recipesListCache.set(recipes, list);
  }
  return list;
}

export function processDebtLeverageAndDefaults(
  world: WorldState,
  monthsDelta: number = 1,
  sharedIdx?: WorldTickIndex
): void {
  const r1 = (n: number) => Math.round((Number.isFinite(n) ? n : 0) * 10) / 10;
  const stepMonths = Math.max(1, monthsDelta);
  const economy = ensureEconomy(world);
  const activeRecipes = getActiveProductionRecipes();
  const activeRecipesList = getCachedRecipesList(activeRecipes);
  const activeCommodities = getActiveCommodities();
  const idx = sharedIdx || buildWorldIndex(world);

  const siegedBurgIds = new Set<string>();
  const siegedBurgNames: string[] = [];
  for (const s of world.activeSieges || []) {
    if (s.holdingId) siegedBurgIds.add(s.holdingId);
    if (s.holdingName) siegedBurgNames.push(s.holdingName);
  }
  const occupiedBurgIds = new Set<string>();
  for (const h of world.holdings || []) {
    if (!h.occupiedByRealmId) continue;
    const rawId = h.id.startsWith('holding_') ? h.id.slice(8) : h.id;
    const b = idx.burgById.get(rawId) || idx.burgById.get(h.id);
    if (b && h.occupiedByRealmId !== b.stateId) {
      occupiedBurgIds.add(b.id);
    }
  }
  const armyColors = new Set<string>();
  const activeArmiesByColor = new Map<string, typeof world.armies>();
  const activeArmiesByRealm = new Map<string, typeof world.armies>();
  const ownActiveArmiesByLeader = new Map<string, NonNullable<typeof world.armies>>();
  for (const a of world.armies || []) {
    if (a.color) armyColors.add(a.color);
    if (!a.isReturning) {
      const leaderKey = a.attackerId || a.commanderId;
      if (leaderKey) {
        let la = ownActiveArmiesByLeader.get(leaderKey);
        if (!la) {
          la = [];
          ownActiveArmiesByLeader.set(leaderKey, la);
        }
        la.push(a);
      }
      const cmd = idx.charById.get(a.commanderId || a.attackerId || '');
      const armyRealmId = (a as { realmId?: string }).realmId || cmd?.realmId;
      if (armyRealmId) {
        let rArr = activeArmiesByRealm.get(armyRealmId);
        if (!rArr) {
          rArr = [];
          activeArmiesByRealm.set(armyRealmId, rArr);
        }
        rArr.push(a);
      } else if (a.color) {
        let arr = activeArmiesByColor.get(a.color);
        if (!arr) {
          arr = [];
          activeArmiesByColor.set(a.color, arr);
        }
        arr.push(a);
      }
    }
  }
  const infectedCountyIds = new Set<string>();
  for (const ep of world.epidemics || []) {
    for (const pid of ep.infectedProvinceIds || []) infectedCountyIds.add(pid);
  }
  const blockadedBurgIds = new Set<string>();
  for (const w of world.activeWars || []) {
    for (const bid of w.blockadedBurgIds || []) blockadedBurgIds.add(bid);
  }
  const tickCtx = { idx, siegedBurgIds, armyColors, infectedCountyIds, blockadedBurgIds };

  // P4: capture sovereign privy purses before ANY personal or crown mutation this tick
  const privyOpeningByRealm = new Map<string, number>();
  for (const r of world.realms || []) {
    const mc = r.rulerId ? idx.charById.get(r.rulerId) : undefined;
    privyOpeningByRealm.set(r.id, r1(Math.max(0, mc?.treasury || 0)));
  }
  const realmGoldExtracted: Record<string, number> = {};
  const realmSilverExtracted: Record<string, number> = {};
  // P4: capture sovereign privy purses before ANY personal or crown mutation this tick,
  // so the disclosure entry can explain the full period movement.

 // ========================================================================
  // 1. INPUT-OUTPUT TRANSFORMATION, TOOLS MULTIPLIER & MUNICIPAL CLEARING
  // ========================================================================
  const econProfilesByBurgId = new Map<string, ReturnType<typeof computeSettlementEconomicProfile>>();
  const passContexts: Record<
    string,
    {
      bMarket: BurgMarket;
      worldBurg?: Burg;
      realmId: string;
      inflationFactor: number;
      dev: number;
      defaultFloat: number;
      econProfile: ReturnType<typeof computeSettlementEconomicProfile> | null;
      foodBufferMult: number;
    }
  > = {};

  for (const burgId in economy.burgMarkets) {
    const bMarket = economy.burgMarkets[burgId];
    const worldBurg = idx.burgById.get(burgId);
    const realmId = worldBurg?.stateId || '';
    const coinPurity = economy.realmCoinPurity?.[realmId] ?? 1.0;
    const inflationFactor = 1.0 / Math.max(0.2, coinPurity);
    const dev = worldBurg?.developmentLevel || 30;
    const defaultFloat = Math.max(120, Math.round(dev * 8 + (worldBurg?.population || 3000) * 0.018));
    if (bMarket.workingCapitalFloat === undefined) bMarket.workingCapitalFloat = defaultFloat;
    if (bMarket.treasury === undefined) bMarket.treasury = worldBurg?.treasury ?? defaultFloat;
    if (worldBurg) {
      if (worldBurg.treasury === undefined) worldBurg.treasury = bMarket.treasury;
      bMarket.treasury = worldBurg.treasury;

      const flows = calculateStructuralSupplyAndDemand(worldBurg, world, tickCtx);
      for (const commKey in flows) {
        const comm = commKey as CommodityType;
        if (bMarket.markets[comm]) {
          bMarket.markets[comm].monthlyProduction = flows[comm].production;
          bMarket.markets[comm].monthlyConsumption = flows[comm].consumption;
        }
      }
      bMarket.tradeConnectivity = worldBurg.tradeConnectivity || bMarket.tradeConnectivity;
    }

    const toolsMarket = bMarket.markets['Tools & Ironware'];
    const toolsStock = toolsMarket?.stockpile || 0;
    const toolsNeed = Math.max(1, toolsMarket?.monthlyConsumption || 6);
    const toolsRatio = Math.max(0.25, Math.min(1.25, toolsStock / toolsNeed));
    const toolsMultiplier = 0.80 + 0.45 * toolsRatio;

    const econProfile = worldBurg ? computeSettlementEconomicProfile(worldBurg) : null;
    if (worldBurg && econProfile) econProfilesByBurgId.set(worldBurg.id, econProfile);
    const foodBufferMult = econProfile?.foodReserveBufferMult ?? 1.0;

    // STEP A: RAW EXTRACTION WITH SATURATION THROTTLE (Prevents 1.3M dead inventory)
    for (const commKey in bMarket.markets) {
      const comm = commKey as CommodityType;
      const market = bMarket.markets[comm];
      const meta = activeCommodities[comm] || COMMODITIES[comm];
      const isStaple = comm === 'Grain' || comm === 'Livestock' || comm === 'Dried Fish';
      const baseCapLimit = isStaple ? (market.maxStockpileCapacity || 1200) : Math.min(market.maxStockpileCapacity || 500, 500);
      const capLimit = isStaple ? Math.round(baseCapLimit * foodBufferMult) : baseCapLimit;

      if (meta && meta.spoilageRate > 0 && market.stockpile > 0) {
        // Granaries, saltworks, cisterns & aqueducts cut staple spoilage by up to 35%
        const storageSpoilageMult = isStaple ? Math.max(0.65, 1 / Math.sqrt(foodBufferMult)) : 1.0;
        const periodSpoilage = stepMonths === 1
          ? meta.spoilageRate * storageSpoilageMult
          : 1 - Math.pow(1 - meta.spoilageRate * storageSpoilageMult, stepMonths);
        market.stockpile = Math.max(0, market.stockpile - market.stockpile * periodSpoilage);
      }

      if (!activeRecipes[comm]) {
        const maxDesired = Math.max(12, market.monthlyConsumption * (isStaple ? 7 * Math.min(1.4, foodBufferMult) : 5));
        const saturationThrottle =
          market.stockpile > maxDesired
            ? Math.max(0.05, 1.0 - (market.stockpile - maxDesired) / maxDesired)
            : 1.0;
        const extracted = market.monthlyProduction * toolsMultiplier * saturationThrottle * stepMonths;
        market.stockpile = Math.min(capLimit, market.stockpile + extracted);
        // Track bullion minting flow from real productive capacity (tools-adjusted) rather than local town stockpile saturation cliff
        if (comm === 'Gold') realmGoldExtracted[realmId] = (realmGoldExtracted[realmId] || 0) + market.monthlyProduction * toolsMultiplier * stepMonths;
        if (comm === 'Silver') realmSilverExtracted[realmId] = (realmSilverExtracted[realmId] || 0) + market.monthlyProduction * toolsMultiplier * stepMonths;
      }
    }

    passContexts[burgId] = {
      bMarket,
      worldBurg,
      realmId,
      inflationFactor,
      dev,
      defaultFloat,
      econProfile,
      foodBufferMult,
    };
  }

  // INTRA-REALM RURAL-TO-CAPITAL FEEDER:
  // Allow peaceful non-sieged burgs in the same realm to supply surplus raw workshop inputs to sister urban/capital workshops.
  const intraRealmFeedGoods: CommodityType[] = [
    'Coal',
    'Timber',
    'Livestock',
    'Clay & Pottery',
    'Linen & Flax',
    'Orchard Fruit',
    'Salt',
    'Herbs',
    'Wool',
    'Iron',
    'Honey',
    'Stone',
    'Copper',
    'Tin',
    'Lead',
    'Tar & Pitch',
    'Tanned Leather',
    'Rope & Cordage',
  ];
  const realmMarketLists = new Map<string, Array<{ burg: Burg; bMarket: BurgMarket }>>();
  for (const burgId in passContexts) {
    const ctx = passContexts[burgId];
    if (!ctx.worldBurg || !ctx.realmId) continue;
    if (siegedBurgIds.has(burgId) || blockadedBurgIds.has(burgId)) continue;
    let list = realmMarketLists.get(ctx.realmId);
    if (!list) {
      list = [];
      realmMarketLists.set(ctx.realmId, list);
    }
    list.push({ burg: ctx.worldBurg, bMarket: ctx.bMarket });
  }
  for (const members of realmMarketLists.values()) {
    if (members.length < 2) continue;
    for (const comm of intraRealmFeedGoods) {
      const donors = members.filter((m) => {
        const mk = m.bMarket.markets[comm];
        if (!mk) return false;
        const keepFloor = Math.max(2.0, (mk.monthlyConsumption || 0) * 1.75);
        return mk.stockpile > keepFloor + 1.2;
      });
      if (donors.length === 0) continue;
      // Prioritize capitals and burgs with active workshops needing this commodity
      const receivers = members
        .filter((m) => {
          const mk = m.bMarket.markets[comm];
          if (!mk) return false;
          const desired = Math.max(5.0, (mk.monthlyConsumption || 0) * 2.4);
          return mk.stockpile < desired;
        })
        .sort((a, b) => (b.burg.isCapital ? 1 : 0) - (a.burg.isCapital ? 1 : 0));
      for (const rec of receivers) {
        const recMk = rec.bMarket.markets[comm];
        if (!recMk) continue;
        const desired = Math.max(5.0, (recMk.monthlyConsumption || 0) * 2.4);
        let need = Math.max(0, desired - recMk.stockpile);
        for (const don of donors) {
          if (don.burg.id === rec.burg.id || need <= 0.2) continue;
          const donMk = don.bMarket.markets[comm];
          if (!donMk) continue;
          const keepFloor = Math.max(2.0, (donMk.monthlyConsumption || 0) * 1.75);
          const avail = Math.max(0, donMk.stockpile - keepFloor) * 0.65;
          if (avail <= 0.2) continue;
          const qty = Math.min(need, avail);
          donMk.stockpile = Math.max(0, donMk.stockpile - qty);
          recMk.stockpile = Math.min(recMk.maxStockpileCapacity || 500, recMk.stockpile + qty);
          need -= qty;
        }
      }
    }
  }

  for (const burgId in passContexts) {
    const { bMarket, worldBurg, inflationFactor, dev, defaultFloat, econProfile, foodBufferMult } = passContexts[burgId];
    const isPeacefulConnected =
      !siegedBurgIds.has(burgId) && !blockadedBurgIds.has(burgId);
    const isHubBurg = Boolean(
      worldBurg &&
        (worldBurg.isCapital ||
          worldBurg.type === 'Royal Metropolis' ||
          worldBurg.type === 'Trade Port' ||
          worldBurg.type === 'Market Town' ||
          (worldBurg.developmentLevel || 0) >= 48)
    );

    // STEP B: ACYCLIC WORKSHOP TRANSFORMATION (Saturation-throttled & food-reserve-protected)
    for (const recipe of activeRecipesList) {
      const outputMarket = bMarket.markets[recipe.outputGood];
      if (!outputMarket) continue;

      const baseOutProd = outputMarket.monthlyProduction || 0;
      if (baseOutProd <= 0) {
        // Inactive / climate-absent workshop: do not flag as a 0% starved bottleneck
        outputMarket.throughputRate = 1;
        outputMarket.bottleneckInput = undefined;
        continue;
      }

      const isOutStaple = recipe.outputGood === 'Dried Fish';
      const outCap = isOutStaple
        ? Math.round((outputMarket.maxStockpileCapacity || 1200) * foodBufferMult)
        : Math.min(outputMarket.maxStockpileCapacity || 500, 500);
      const maxDesiredOut = Math.max(10, outputMarket.monthlyConsumption * (isOutStaple ? 6 : 4.5));
      const outSaturation =
        outputMarket.stockpile > maxDesiredOut
          ? Math.max(0.05, 1.0 - (outputMarket.stockpile - maxDesiredOut) / maxDesiredOut)
          : 1.0;

      // baseOutProd already carries econProfile.artisanOutputMult from calculateStructuralSupplyAndDemand;
      // apply a bounded secondary workshop-efficiency factor without starving raw inputs.
      const workshopEff = econProfile
        ? Math.max(0.65, Math.min(1.22, Math.sqrt(econProfile.artisanOutputMult)))
        : Math.min(1.22, 0.75 + dev / 95);
      const targetProduction = baseOutProd * workshopEff * outSaturation * stepMonths;
      const isNonEssentialFoodBurner =
        recipe.outputGood !== 'Dried Fish' && recipe.outputGood !== 'Cheese';
      const foodReserveMonths =
        worldBurg?.isStarving || worldBurg?.foodSecurity === 'FAMINE'
          ? 2.5
          : worldBurg?.foodSecurity === 'RATIONED'
          ? 1.4
          : worldBurg?.foodSecurity === 'STRAINED'
          ? 1.0
          : 0.55;
      let limitingRatio = 1.0;
      let worstBottleneck: CommodityType | undefined = undefined;

      const hasBlastFurnace = Boolean(worldBurg && hasBurgTech(worldBurg, 'blast_furnace_coke'));
      const ironEfficiencyScale =
        hasBlastFurnace && (recipe.outputGood === 'Steel Arms & Armor' || recipe.outputGood === 'Tools & Ironware')
          ? 0.5
          : 1.0;

      for (const ingredient of recipe.inputs) {
        const inputMarket = bMarket.markets[ingredient.commodity];
        const effAmt = ingredient.commodity === 'Iron' ? ingredient.amount * ironEfficiencyScale : ingredient.amount;
        const neededAmount = effAmt * targetProduction * recipe.baseYield;
        const foodProtectedFloor =
          isNonEssentialFoodBurner && (ingredient.commodity === 'Grain' || ingredient.commodity === 'Livestock')
            ? (inputMarket?.monthlyConsumption || 0) * foodReserveMonths
            : 0;
        const availableStock = Math.max(0, (inputMarket?.stockpile || 0) - foodProtectedFloor);

        if (neededAmount > 0) {
          const ratio = Math.max(0, Math.min(1.0, availableStock / neededAmount));
          if (ratio < limitingRatio) {
            limitingRatio = ratio;
            worstBottleneck = ingredient.commodity;
          }
        }
      }

      // Peacetime guild-salvage & spot-carter floor: scales with dev and coffer reserves rather than a static 0.36
      const blockedByFamine = Boolean(
        isNonEssentialFoodBurner &&
          (worldBurg?.isStarving || worldBurg?.foodSecurity === 'FAMINE') &&
          (worstBottleneck === 'Grain' || worstBottleneck === 'Livestock')
      );
      // Wealthy capitals with solvent coffers negotiate emergency input caravans to lift throughput
      const cofferSurplus = Math.max(0, ((bMarket.treasury ?? worldBurg?.treasury ?? 0) - defaultFloat) / 300);
      const dynamicHubFloor = isHubBurg
        ? Math.min(0.65, 0.28 + (dev / 200) + cofferSurplus * 0.12)
        : 0.20;
      const effectiveRatio =
        isPeacefulConnected && !blockedByFamine
          ? Math.max(limitingRatio, dynamicHubFloor)
          : Math.max(0.05, limitingRatio);

      outputMarket.throughputRate = Math.round(effectiveRatio * 100) / 100;
      outputMarket.bottleneckInput = effectiveRatio < 0.85 ? worstBottleneck : undefined;

      const actualProduced = targetProduction * effectiveRatio * recipe.baseYield;

      for (const ingredient of recipe.inputs) {
        const inputMarket = bMarket.markets[ingredient.commodity];
        if (inputMarket) {
          const effAmt = ingredient.commodity === 'Iron' ? ingredient.amount * ironEfficiencyScale : ingredient.amount;
          const foodProtectedFloor =
            isNonEssentialFoodBurner && (ingredient.commodity === 'Grain' || ingredient.commodity === 'Livestock')
              ? (inputMarket.monthlyConsumption || 0) * foodReserveMonths
              : 0;
          const availableForBurn = Math.max(0, (inputMarket.stockpile || 0) - foodProtectedFloor);
          const consumedAmount = Math.min(availableForBurn, effAmt * actualProduced);
          inputMarket.stockpile = Math.max(0, inputMarket.stockpile - consumedAmount);
        }
      }

      outputMarket.stockpile = Math.min(outCap, outputMarket.stockpile + actualProduced);
    }

    if (worldBurg) {
      stepBurgTavernsMonthly(worldBurg, bMarket, world, idx);
      const activeBurgPlugins = getActiveOptionalPlugins(world);
      for (const plugin of activeBurgPlugins) {
        plugin.onMonthlyBurgTick?.(world, worldBurg);
      }
    }

    // STEP C: CONSUMER SUBSISTENCE & MARKET PRICE EQUILIBRIUM
    let monthlyTurnover = 0;

    for (const commKey in bMarket.markets) {
      const comm = commKey as CommodityType;
      const market = bMarket.markets[comm];

      market.stockpile = Math.max(0, market.stockpile - market.monthlyConsumption * stepMonths);
      market.lastMonthPrice = market.currentPrice;

      market.currentPrice = calculateMarketPrice(market, inflationFactor, 0.22);
      // Real (base-price) output volume for the GDP proxy. Cash still settles at
      // currentPrice elsewhere; only the volume statistic is deflated so famine
      // price spikes can't masquerade as growth.
      monthlyTurnover += Math.min(market.monthlyProduction, market.monthlyConsumption) * (market.basePrice || market.currentPrice);
    }

    // REGIONAL TRADE HUB TRICKLE-RESTOCK:
    // Peaceful, solvent trade hubs slowly import depleted commodities via distant caravans/ships
    // so non-local market slots do not stay permanently frozen at 0.
    if (isPeacefulConnected && isHubBurg && worldBurg && (bMarket.treasury || 0) > 160) {
      let restockedSlots = 0;
      let totalRestockSpend = 0;
      const maxSlotsPerTick = worldBurg.isCapital || worldBurg.type === 'Royal Metropolis' ? 10 : 6;
      const restockBudget = Math.min(10 * stepMonths, Math.max(0, (bMarket.treasury || 0) - 160) * 0.03 * stepMonths);
      for (const commKey in bMarket.markets) {
        if (restockedSlots >= maxSlotsPerTick || totalRestockSpend >= restockBudget) break;
        const comm = commKey as CommodityType;
        const market = bMarket.markets[comm];
        if ((market.stockpile || 0) >= 0.5) continue;
        // Scale import quantity to support multiple active workshops (e.g. coal, timber, iron)
        const isCriticalRaw = comm === 'Coal' || comm === 'Timber' || comm === 'Iron' || comm === 'Livestock' || comm === 'Orchard Fruit';
        const baseDemand = (market.monthlyConsumption || 0) * 1.5 + (isCriticalRaw ? 3.5 : 1.0);
        const qty = r1(
          Math.max(
            worldBurg.type === 'Trade Port' || worldBurg.isCapital ? 4.5 : 2.2,
            baseDemand
          )
        );
        const unitCost = Math.min(3.5, Math.max(0.6, (market.basePrice || 2.0) * 0.55));
        const cost = r1(qty * unitCost);
        const netTownOutflow = r1(cost * 0.06);
        if (totalRestockSpend + netTownOutflow > restockBudget) continue;
        market.stockpile = r1((market.stockpile || 0) + qty);
        totalRestockSpend += netTownOutflow;
        monthlyTurnover += cost;
        restockedSlots += 1;
      }
      if (totalRestockSpend > 0) {
        const nextT = r1(Math.max(0, (bMarket.treasury || 0) - totalRestockSpend));
        bMarket.treasury = nextT;
        worldBurg.treasury = nextT;
      }
    }

    bMarket.totalMarketVolume = Math.round(monthlyTurnover);
    updateBurgFoodSecurity(bMarket, worldBurg);

    if (worldBurg) {
      updateSocioeconomicStrata(worldBurg, bMarket, world, tickCtx.infectedCountyIds.has(worldBurg.countyId));

      const isUnderSiege = siegedBurgIds.has(worldBurg.id);
      const isTaxStrike = (worldBurg.unrest || 0) >= 75;
      const mercSeizureFactor = worldBurg.seizedByMercenaryId ? 0.25 : 1.0;
      const faminePenalty = worldBurg.isStarving || worldBurg.foodSecurity === 'FAMINE' ? 0.55 : 1.0;
      // Recompute municipal ledger so development, bespoke buildings, and devastation stay live
      const ledger = calculateBurgEconomicLedger(worldBurg, world, {
        realm: idx.realmById.get(worldBurg.stateId),
        isOccupied: occupiedBurgIds.has(worldBurg.id),
        econProfile: econProfile || undefined,
      });
      worldBurg.economicLedger = ledger;
      const tradeMultLocal = econProfile ? Math.min(1.5, econProfile.tradeVolumeMult) : 1.0;
      const baseCommerce = ledger.totalRevenue * 0.24 + bMarket.totalMarketVolume * 0.00025 * tradeMultLocal;
      const municipalUpkeep = (ledger.garrisonUpkeep + ledger.civicMaintenance + ledger.adminOverhead) * 0.24;
      const grossInflow =
        baseCommerce *
        (isUnderSiege ? 0.12 : 1.0) *
        (isTaxStrike ? 0.15 : 1.0) *
        mercSeizureFactor *
        faminePenalty;
      const netMunicipalDelta = (grossInflow - municipalUpkeep) * stepMonths;
      const maxTownCap = Math.max(3200, Math.round(defaultFloat * (2.6 + (dev / 100) * 1.4)));
      const nextBurgTreasury = Math.max(
        0,
        Math.min(maxTownCap, r1((bMarket.treasury || 0) + netMunicipalDelta))
      );
      bMarket.treasury = nextBurgTreasury;
      worldBurg.treasury = nextBurgTreasury;
      ledger.cofferBalance = Math.round(nextBurgTreasury);
    }
  }

  economy.totalTradeFlowVolume = Math.max(
    100,
    Math.round(Object.values(economy.burgMarkets).reduce((acc, m) => acc + (m.totalMarketVolume || 0), 0) * 0.02)
  );

  // ========================================================================
  // 2. BANK LOANS SERVICING, COLLATERAL FORECLOSURES & DEFAULT CONTAGION
  // ========================================================================
  const realmBankInterestPaid: Record<string, number> = {};
  const loanTicks = Math.max(1, monthsDelta);
  for (const bank of economy.bankInstitutions) {
    if (!bank.pledgedCollaterals) bank.pledgedCollaterals = [];
    if (!bank.hostileRealmIds) bank.hostileRealmIds = [];
    if (bank.isMilitaryOrder) {
      for (const r of world.realms || []) {
        const sameFaith = !bank.orderPatronFaithId || bank.orderPatronFaithId === (r.religionId || r.religion);
        const underCensure = Boolean(r.clericalDossier?.isExcommunicated || r.clericalDossier?.isSchismatic);
        if (sameFaith && underCensure && !bank.hostileRealmIds.includes(r.id)) {
          bank.hostileRealmIds.push(r.id);
        }
      }
    }
    let unrecoveredDebt = 0;
    let lastDefaultingRealmId: string | undefined;

    for (const loan of bank.activeLoans) {
      if (loan.isDefaulted || loan.monthsRemaining <= 0) continue;

      const loanRealm =
        (loan.realmId ? idx.realmById.get(loan.realmId) : undefined) ||
        idx.realmByRulerId.get(loan.borrowerId);
      const rawBorrower = idx.charById.get(loan.borrowerId);
      const borrower =
        rawBorrower && rawBorrower.isAlive !== false
          ? rawBorrower
          : loanRealm?.rulerId
          ? idx.charById.get(loanRealm.rulerId)
          : rawBorrower;
      if (loanRealm && !loan.realmId) loan.realmId = loanRealm.id;

      const stepsToRun = Math.min(loanTicks, loan.monthsRemaining);

      for (let lt = 0; lt < stepsToRun; lt++) {
        if (loan.isDefaulted || loan.monthsRemaining <= 0 || loan.remainingBalance <= 0.05) break;

        loan.monthsRemaining -= 1;
        const monthlyInterest = (loan.remainingBalance * loan.annualInterestRate) / 12;
        const monthlyPrincipal = loan.remainingBalance / Math.max(1, loan.monthsRemaining + 1);
        const totalDue = Math.min(loan.remainingBalance + monthlyInterest, monthlyInterest + monthlyPrincipal);

        const crownCanPay = Boolean(loanRealm && (loanRealm.treasury || 0) >= totalDue);
        const personalCanPay = Boolean(borrower && (borrower.treasury || 0) >= totalDue);

        if (crownCanPay && loanRealm) {
          const prevLoanRealmTreasury = loanRealm.treasury || 0;
          const nextLoanRealmTreasury = r1(Math.max(0, prevLoanRealmTreasury - totalDue));
          const actualPaid = r1(prevLoanRealmTreasury - nextLoanRealmTreasury);
          loanRealm.treasury = nextLoanRealmTreasury;
          loan.remainingBalance = r1(Math.max(0, loan.remainingBalance - monthlyPrincipal));
          const realmPurity = economy.realmCoinPurity?.[loanRealm.id] ?? 1.0;
          const bullionRealization = realmPurity < 0.80 ? Math.max(0.55, realmPurity) : 1.0;
          bank.treasury += r1(actualPaid * bullionRealization);
          const interestPart = r1(Math.min(actualPaid, monthlyInterest));
          const principalPart = r1(Math.max(0, actualPaid - interestPart));
          if (principalPart > 0) recordRealmBudgetExtra(loanRealm, world, 'debtRepaid', principalPart);
          if (interestPart > 0) {
            realmBankInterestPaid[loanRealm.id] = r1((realmBankInterestPaid[loanRealm.id] || 0) + interestPart);
          }
        } else if (personalCanPay && borrower) {
          borrower.treasury = r1(Math.max(0, (borrower.treasury || 0) - totalDue));
          loan.remainingBalance = r1(Math.max(0, loan.remainingBalance - monthlyPrincipal));
          bank.treasury += totalDue;
        } else {
          if (loan.monthsRemaining > 0) {
            loan.remainingBalance = r1(loan.remainingBalance + monthlyInterest);
            bank.opinionOfCrown = Math.max(-100, (bank.opinionOfCrown || 0) - 3);
            if (borrower) {
              borrower.prestige = Math.max(0, (borrower.prestige || 100) - 5);
            }
          } else if (loan.monthsRemaining === 0 && loan.remainingBalance > 10) {
            loan.isDefaulted = true;
            loan.patricianHookGranted = true;
            unrecoveredDebt += loan.remainingBalance;
            if (loanRealm) lastDefaultingRealmId = loanRealm.id;

            // Collateral Foreclosure
            for (const pledge of bank.pledgedCollaterals) {
              if (!pledge.foreclosed && (pledge.loanId === loan.id || (loanRealm && pledge.realmId === loanRealm.id))) {
                pledge.foreclosed = true;
                const pledgeBurg = idx.burgById.get(pledge.burgId);
                if (!world.history) world.history = [];
                pushHistoricalEvent(world, {
                  id: generateUniqueId('hist_foreclosure'),
                  year: world.currentYear || 1042,
                  title: `Collateral Foreclosed: ${pledgeBurg?.name || 'Royal Concession'}`,
                  category: 'Diplomacy',
                  description: `Following sovereign loan default, ${bank.name} foreclosed on ${Math.round(pledge.pledgedSharePct * 100)}% of ${pledge.pledgeType === 'port_customs' ? 'harbor customs' : 'mineral royalties'} at ${pledgeBurg?.name || pledge.burgId}.`,
                  realmId: loanRealm?.id,
                  primaryActorId: borrower?.id,
                });
              }
            }

            if (loanRealm) {
              const bgt = ensureRealmBudget(loanRealm, world);
              bgt.bankruptcyUntilYear = Math.max(bgt.bankruptcyUntilYear || 0, world.currentYear + 3);
            }

            if (borrower) {
              borrower.dread = Math.min(100, (borrower.dread || 0) + 20);
              borrower.stress = Math.min(300, (borrower.stress || 0) + 40);

              if (bank.patricianCharacterId) {
                borrower.hooksOnMe = borrower.hooksOnMe || [];
                borrower.hooksOnMe.push({
                  targetId: borrower.id,
                  targetName: borrower.name,
                  holderId: bank.patricianCharacterId,
                  holderName: bank.patricianName,
                  type: 'Strong',
                  reason: `Defaulted on sovereign debt of ${loan.principal}g with ${bank.name}`,
                });
              }
            }
            bank.opinionOfCrown = Math.max(-100, (bank.opinionOfCrown || 0) - 45);
          }
        }
      }

      if (loan.remainingBalance <= 0.05 && !loan.isDefaulted) {
        loan.remainingBalance = 0;
        loan.monthsRemaining = 0;
        // Release un-foreclosed collateral when loan is paid off cleanly
        bank.pledgedCollaterals = bank.pledgedCollaterals.filter((p) => p.loanId !== loan.id || p.foreclosed);
      }
    }

    bank.activeLoans = bank.activeLoans.filter((l) => l.isDefaulted || l.remainingBalance > 0.05);
    bank.treasury = r1(bank.treasury);
    bank.liquidityRatio = computeBankLiquidityRatio(bank);
    if ((bank.liquidityRatio < 0.20 || (bank.treasury < 250 && unrecoveredDebt > 300)) && bank.isSolvent) {
      triggerBankInsolvencyAndFreeze(
        bank,
        world,
        lastDefaultingRealmId,
        unrecoveredDebt > 0 ? `unrecovered sovereign defaults (${Math.round(unrecoveredDebt)}g)` : 'liquidity ratio fell below 20%'
      );
    } else if (!bank.isSolvent && bank.treasury >= 900 && bank.liquidityRatio >= 0.35 && (!bank.creditFreezeUntilYear || (world.currentYear || 1042) > bank.creditFreezeUntilYear)) {
      bank.isSolvent = true;
    }
  }

  // ========================================================================
  // 3. NOBLE PERSONAL / VASSAL PRIVY PURSES & AUTO-BUY BUILDING UPKEEP
  // ========================================================================
  const circuitMonths = Math.max(1, monthsDelta);
  const realmCollectedVassalTax: Record<string, number> = {};
  const realmCollectedScutage: Record<string, number> = {};
  const realmCollectedDomainTax: Record<string, number> = {};
  const liegeReceivedVassalTribute: Record<string, number> = {};

  interface PendingCharFiscalStep {
    char: Character;
    profile: FiscalProfile;
    charRealm?: Realm;
    isMonarchOfRealm: boolean;
    heldBurgs: Burg[];
    realDomainCollected: number;
    paidTribute: number;
  }
  const pendingFiscalSteps: PendingCharFiscalStep[] = [];

  const chanceryCache = new Map<string, ReturnType<typeof getRealmChanceryEfficiency>>();
  const getChanceryCached = (rId: string) => {
    let hit = chanceryCache.get(rId);
    if (!hit) {
      hit = getRealmChanceryEfficiency(rId, world, idx);
      chanceryCache.set(rId, hit);
    }
    return hit;
  };

  const livingChildrenByParentId = new Map<string, Character[]>();
  for (const ch of idx.livingChars) {
    const fId = ch.knownFatherId;
    if (fId) {
      let arr = livingChildrenByParentId.get(fId);
      if (!arr) { arr = []; livingChildrenByParentId.set(fId, arr); }
      arr.push(ch);
    }
    const mId = ch.motherId;
    if (mId && mId !== fId) {
      let arr = livingChildrenByParentId.get(mId);
      if (!arr) { arr = []; livingChildrenByParentId.set(mId, arr); }
      arr.push(ch);
    }
  }
  const atWarRealmIds = new Set<string>();
  for (const wr of world.activeWars || []) {
    if (wr.attackerRealmId) atWarRealmIds.add(wr.attackerRealmId);
    if (wr.defenderRealmId) atWarRealmIds.add(wr.defenderRealmId);
    for (const aid of wr.alliedRealmIds || []) atWarRealmIds.add(aid);
  }
  const ledgerByBurgId = new Map<string, ReturnType<typeof calculateBurgEconomicLedger>>();
  const fiscalCtx: FiscalLookupContext = {
    siegedBurgIds,
    siegedBurgNames,
    ownActiveArmiesByLeader,
    econProfilesByBurgId,
    ledgerByBurgId,
    occupiedBurgIds,
    livingChildrenByParentId,
    atWarRealmIds,
  };

  for (const char of idx.livingChars) {
    const profile = calculateFiscalProfile(char, world, economy, idx, fiscalCtx);
    economy.fiscalProfiles[char.id] = profile;

    const charRealm = char.realmId ? idx.realmById.get(char.realmId) : undefined;
    const isMonarchOfRealm = Boolean(charRealm && charRealm.rulerId === char.id);
    const charBudget = charRealm ? ensureRealmBudget(charRealm, world) : undefined;
    const policyMods = charBudget
      ? getTaxPolicyMultipliers(charBudget.taxPolicy)
      : { taxMult: 1.0, unrestDelta: 0, opinionDelta: 0 };
    const chanceryEff = charRealm ? getChanceryCached(charRealm.id).taxEfficiency : 1.0;
    const isRealmBankrupt = Boolean(charBudget && charBudget.bankruptcyUntilYear > world.currentYear);
    const bankruptcyTaxMult = isRealmBankrupt ? 0.5 : 1.0;
    const warExhaustionTaxMult = charRealm
      ? Math.max(0.72, 1 - Math.max(0, charRealm.warExhaustion || 0) * 0.0028)
      : 1.0;

    // STEP A: BURG TURNOVER TAX (Capped workingFloat + floor tax so big cities never pay 0)
    const heldBurgs = idx.burgsByOwner.get(char.id) || [];
    const charCultProfile = CultureEngine.getCompiledCulture(
      world,
      char.cultureId || charRealm?.cultureId || charRealm?.culture
    );
    const charRelProfile = ReligionEngine.getCompiledReligion(
      world,
      char.religionId || charRealm?.religionId || charRealm?.religion
    );
    const cultRelTaxMult = Math.max(
      0.78,
      Math.min(1.28, (charCultProfile?.taxIncomeMult ?? 1.0) * (charRelProfile?.taxIncomeMult ?? 1.0))
    );
    const clericalDossier = charRealm?.clericalDossier;
    const clericalTaxStanceMult = isMonarchOfRealm
      ? (clericalDossier?.investitureStance === 'Free Investiture' ? 1.08 : 1.0) *
        (clericalDossier?.tithePolicy === 'Heavy Crown Tithe'
          ? 1.10
          : clericalDossier?.tithePolicy === 'Monastic Tax Exempt'
          ? 0.92
          : 1.0)
      : 1.0;

    const townTaxPerBurg =
      (profile.demesneIncome *
        policyMods.taxMult *
        chanceryEff *
        bankruptcyTaxMult *
        warExhaustionTaxMult *
        cultRelTaxMult *
        clericalTaxStanceMult *
        circuitMonths) /
      Math.max(1, heldBurgs.length);
    const localTariffShare =
      char.role === 'Monarch' ? Math.min(profile.tariffIncome * 0.5, profile.tariffIncome) : profile.tariffIncome;
    const townTariffPerBurg = (localTariffShare * circuitMonths) / Math.max(1, heldBurgs.length);

    let realDomainCollected = 0;

    for (const b of heldBurgs) {
      const mkt = economy.burgMarkets?.[b.id];
      const workingFloat = Math.min(480, mkt?.workingCapitalFloat ?? 120);
      const currentCoffer = mkt?.treasury ?? b.treasury ?? 0;

      const pacificationTaxMult = (b.pacifiedUntilYear || 0) > world.currentYear ? 0.72 : 1.0;
      const rawOutflow = townTaxPerBurg * pacificationTaxMult + townTariffPerBurg;
      const floorOutflow = Math.min(Math.max(0, currentCoffer) * 0.12, rawOutflow * 0.35);
      const taxableSurplus = Math.max(0, currentCoffer - workingFloat);
      const townOutflow = Math.max(floorOutflow, Math.min(taxableSurplus, rawOutflow));
      const postTaxCoffer = r1(Math.max(0, currentCoffer - townOutflow));
      b.treasury = postTaxCoffer;
      if (mkt) mkt.treasury = postTaxCoffer;

      realDomainCollected += townOutflow;

      const warExhUnrest = charRealm && (charRealm.warExhaustion || 0) >= 60 ? 0.25 * circuitMonths : 0;
      if (policyMods.unrestDelta !== 0 || warExhUnrest > 0) {
        b.unrest = Math.max(0, Math.min(100, r1((b.unrest || 0) + policyMods.unrestDelta + warExhUnrest)));
      }

      if (b.economicLedger) {
        b.economicLedger.cofferBalance = Math.round(b.treasury);
      }

      const bSlots = ensureBurgBuildingSlots(b);
      const bMaint = computeBurgBuildingMaintenance(b);
      let commodityShortage = false;
      if (mkt) {
        for (const [k, req] of Object.entries(bMaint.monthlyCommodities)) {
          const cm = mkt.markets[k as CommodityType];
          const needed = (req || 0) * circuitMonths;
          if (cm && needed > 0) {
            if (cm.stockpile >= needed) {
              cm.stockpile = r1(cm.stockpile - needed);
            } else {
              const shortfall = needed - cm.stockpile;
              const buyCost = r1(shortfall * cm.currentPrice * 1.15);
              const spendableTownCash = Math.max(0, (mkt.treasury ?? b.treasury ?? 0) - workingFloat * 0.35);
              if (spendableTownCash >= buyCost) {
                const currentTownCash: number = mkt.treasury ?? b.treasury ?? 0;
                // Return 45% as local caravan/merchant commission so imports do not destroy gold globally
                const netCost = r1(buyCost * 0.55);
                const updatedTownCash: number = r1(Math.max(0, currentTownCash - netCost));
                mkt.treasury = updatedTownCash;
                b.treasury = updatedTownCash;
                cm.stockpile = 0;
                mkt.totalMarketVolume = Math.round((mkt.totalMarketVolume || 0) + buyCost);
              } else {
                cm.stockpile = 0;
                commodityShortage = true;
              }
            }
          }
        }
      }

      const lordBankrupt = (char.treasury || 0) <= 0 && profile.netMonthlyCashflow < 0;
      for (const st of Object.values(bSlots)) {
        if (st.level >= 3 && (lordBankrupt || commodityShortage)) {
          st.monthsUnmaintained = (st.monthsUnmaintained || 0) + circuitMonths;
          if (st.monthsUnmaintained >= 6) st.dilapidated = true;
        } else if (st.level > 0 && !lordBankrupt && !commodityShortage) {
          st.monthsUnmaintained = Math.max(0, (st.monthsUnmaintained || 0) - circuitMonths);
        }
      }
    }

    if (isMonarchOfRealm && charRealm) {
      realmCollectedDomainTax[charRealm.id] = (realmCollectedDomainTax[charRealm.id] || 0) + realDomainCollected;
    }

    let paidTribute = 0;
    if (!isMonarchOfRealm && charRealm && char.realmId === charRealm.id) {
      const feudalTaxRate = policyMods.taxMult * chanceryEff * bankruptcyTaxMult;
      const baseTribute = Math.max(0, (profile.tributeOwedToLiege || 0) * feudalTaxRate * circuitMonths);
      const scutageOut = Math.max(0, (profile.scutageAndAidsExpense || 0) * circuitMonths);
      const rawTribute = baseTribute + scutageOut;
      const maxPayable = Math.max(0, ((char.treasury || 0) + realDomainCollected) * 0.45);
      paidTribute = r1(Math.min(maxPayable, rawTribute));

      if (paidTribute > 0) {
        const scutageShare = rawTribute > 0 ? r1(paidTribute * (scutageOut / rawTribute)) : 0;
        const regularShare = r1(paidTribute - scutageShare);
        const directLiegeCandidate =
          char.liegeId && char.liegeId !== charRealm.rulerId ? idx.charById.get(char.liegeId) : undefined;
        const directLiege =
          directLiegeCandidate && directLiegeCandidate.isAlive && directLiegeCandidate.realmId === charRealm.id
            ? directLiegeCandidate
            : undefined;
        if (directLiege) {
          liegeReceivedVassalTribute[directLiege.id] =
            (liegeReceivedVassalTribute[directLiege.id] || 0) + paidTribute;
        } else {
          realmCollectedVassalTax[charRealm.id] =
            (realmCollectedVassalTax[charRealm.id] || 0) + regularShare;
          if (scutageShare > 0) {
            realmCollectedScutage[charRealm.id] =
              (realmCollectedScutage[charRealm.id] || 0) + scutageShare;
          }
        }

        if (policyMods.opinionDelta !== 0) {
          char.opinions = char.opinions || {};
          char.opinions[charRealm.rulerId] = Math.max(
            -100,
            Math.min(100, Math.round((char.opinions[charRealm.rulerId] ?? 15) + policyMods.opinionDelta))
          );
        }
      }
    }

    pendingFiscalSteps.push({
      char,
      profile,
      charRealm,
      isMonarchOfRealm,
      heldBurgs,
      realDomainCollected,
      paidTribute,
    });
  }

  for (const step of pendingFiscalSteps) {
    const { char, profile, charRealm, isMonarchOfRealm, heldBurgs, realDomainCollected, paidTribute } = step;

    const homeBurg =
      heldBurgs[0] ||
      (char.countyId ? idx.burgById.get(idx.countyById.get(char.countyId)?.capitalBurgId || '') : undefined) ||
      (charRealm ? idx.burgById.get(charRealm.capitalBurgId) : undefined) ||
      world.burgs?.[0];
    const homeMarket = homeBurg ? economy.burgMarkets?.[homeBurg.id] : undefined;

    const householdCost =
      (profile.courtSplendorCost + (profile.householdUpkeep || 0) + (profile.seasonalShockExpense || 0)) *
      circuitMonths;

    if (homeBurg && householdCost > 0) {
      if (homeBurg.strata) {
        if (homeBurg.strata.Artisans) {
          homeBurg.strata.Artisans.averageIncome =
            r1(homeBurg.strata.Artisans.averageIncome + (householdCost * 0.55) / circuitMonths * 0.08);
        }
        if (homeBurg.strata.Merchants) {
          homeBurg.strata.Merchants.averageIncome =
            r1(homeBurg.strata.Merchants.averageIncome + (householdCost * 0.30) / circuitMonths * 0.06);
        }
        if (homeBurg.strata.Peasants) {
          homeBurg.strata.Peasants.averageIncome =
            r1(homeBurg.strata.Peasants.averageIncome + (householdCost * 0.15) / circuitMonths * 0.04);
        }
      }
      if (homeMarket) {
        const liquidityBoost = r1(householdCost * 0.45);
        const nextHomeTreasury = r1((homeMarket.treasury ?? homeBurg.treasury ?? 0) + liquidityBoost);
        homeMarket.treasury = nextHomeTreasury;
        homeBurg.treasury = nextHomeTreasury;
      }
    }

    const vaultCap = char.treasuryCap ?? getDefaultVaultCap(char);
    const autoReinvest = char.autoReinvestSurplus !== false;
    let surplusReinvested = 0;

    if (isMonarchOfRealm) {
      const personalNet =
        -(
          profile.courtSplendorCost +
          (profile.householdUpkeep || 0) +
          (profile.youngerSonsAndDowries || 0) +
          (profile.seasonalShockExpense || 0) +
          (profile.vaultHoardingDrag || 0)
        ) * circuitMonths;
      let nextPrivy = (char.treasury || 0) + personalNet;
      if (nextPrivy > vaultCap) {
        const overflow = nextPrivy - vaultCap;
        if (autoReinvest) {
          surplusReinvested = r1(overflow * 0.85);
          nextPrivy = vaultCap + overflow * 0.15;
        } else {
          nextPrivy = vaultCap + overflow * 0.45;
        }
      }
      char.treasury = Math.max(0, r1(nextPrivy));
    } else {
      const receivedFromSubVassals = liegeReceivedVassalTribute[char.id] || 0;
      const personalCashflow =
        realDomainCollected +
        receivedFromSubVassals -
        (profile.courtSplendorCost +
          (profile.estateMaintenance || 0) +
          (profile.estateAdministration || 0) +
          (profile.householdUpkeep || 0) +
          (profile.youngerSonsAndDowries || 0) +
          (profile.religiousPatronage || 0) +
          (profile.tournamentAndPageantry || 0) +
          (profile.seasonalShockExpense || 0) +
          (profile.vaultHoardingDrag || 0)) *
          circuitMonths -
        paidTribute;

      let newTreasury = (char.treasury || 0) + personalCashflow;
      if (newTreasury > vaultCap) {
        const overflow = newTreasury - vaultCap;
        if (autoReinvest) {
          surplusReinvested = r1(overflow * 0.85);
          newTreasury = vaultCap + overflow * 0.15;
        } else {
          newTreasury = vaultCap + overflow * 0.45;
        }
      }

      const stance = char.fiscalStance || 'Balanced';
      if (stance === 'Lavish') {
        char.prestige = (char.prestige || 100) + 3 * circuitMonths;
        char.stress = Math.max(0, (char.stress || 0) - 2 * circuitMonths);
      } else if (stance === 'Austerity') {
        char.prestige = Math.max(0, (char.prestige || 100) - 2 * circuitMonths);
      }
      if (char.id !== world.monarchId) {
        if (newTreasury > vaultCap * 0.88 && stance !== 'Lavish') {
          char.fiscalStance = 'Lavish';
        } else if (newTreasury < vaultCap * 0.18 && profile.netMonthlyCashflow < 0 && stance !== 'Austerity') {
          char.fiscalStance = 'Austerity';
        } else if (newTreasury > vaultCap * 0.35 && newTreasury < vaultCap * 0.72 && stance !== 'Balanced') {
          char.fiscalStance = 'Balanced';
        }
      }

      if (newTreasury < 0) {
        char.treasury = 0;
        const householdFloor =
          char.titleTier === 'King' || char.titleTier === 'Emperor' ? 250 :
          char.titleTier === 'Duke' ? 110 :
          char.titleTier === 'Count' ? 45 : 15;
        if (char.menAtArms && char.menAtArms > householdFloor) {
          const desertion = Math.floor(char.menAtArms * 0.07);
          char.menAtArms = Math.max(householdFloor, char.menAtArms - desertion);
        }
        char.prestige = Math.max(0, (char.prestige || 100) - 10);
        char.stress = Math.min(300, (char.stress || 0) + 8);
      } else {
        char.treasury = r1(newTreasury);

        const hasActiveDebt = economy.bankInstitutions.some((bk) =>
          bk.activeLoans.some((l) => l.borrowerId === char.id && !l.isDefaulted && l.remainingBalance > 0)
        );
        if (hasActiveDebt && (char.treasury || 0) > 180) {
          for (const bk of economy.bankInstitutions) {
            const openLoan = bk.activeLoans.find((l) => l.borrowerId === char.id && !l.isDefaulted && l.remainingBalance > 0);
            if (!openLoan) continue;
            const payAmt = Math.min(openLoan.remainingBalance, Math.max(0, (char.treasury || 0) - 90));
            if (payAmt > 0) {
              char.treasury = r1((char.treasury || 0) - payAmt);
              openLoan.remainingBalance = r1(openLoan.remainingBalance - payAmt);
              bk.treasury = r1((bk.treasury || 0) + payAmt);
              bk.isSolvent = bk.treasury >= 900;
              if (openLoan.remainingBalance <= 0.05) {
                openLoan.remainingBalance = 0;
                openLoan.monthsRemaining = 0;
                bk.activeLoans = bk.activeLoans.filter((l) => l.id !== openLoan.id);
              }
              break;
            }
          }
        } else if (!hasActiveDebt && char.id !== world.monarchId && (char.treasury || 0) > 220 && heldBurgs.length > 0) {
          const charRealm = world.realms?.find((r) => r.id === char.realmId);
          const realmDeficitHeavy = (charRealm?.budget?.lastReport?.netBalance ?? 0) < -50;
          if (!realmDeficitHeavy) {
            const targetBurg = [...heldBurgs].sort((a, b) => (a.developmentLevel || 25) - (b.developmentLevel || 25))[0];
            const slots = ensureBurgBuildingSlots(targetBurg);
            const bp = getSettlementBlueprint(targetBurg.type);
            const dev = Math.floor(targetBurg.developmentLevel ?? 10);
            const candidateEntry = Object.entries(slots).find(([slotId, s]) => {
              if (s.dilapidated) return false;
              const slotDef = bp.slots.find((sd) => sd.id === slotId);
              if (!slotDef || dev < slotDef.unlockDev) return false;
              const nextDef = slotDef.levels.find((l) => l.level === s.level + 1);
              return Boolean(nextDef && dev >= nextDef.minDev && (char.treasury || 0) - nextDef.goldCost >= 90);
            });
            if (candidateEntry) {
              constructOrUpgradeBespokeSlot(targetBurg.id, candidateEntry[0], world, 'personal');
            }
          }
        }
      }
    }

    const wageStimulus =
      ((profile.estateMaintenance || 0) * 0.8 + (profile.seasonalShockExpense || 0) * 0.4) * circuitMonths +
      surplusReinvested;
    if (heldBurgs.length > 0 && wageStimulus > 0) {
      const stimulusPerBurg = wageStimulus / heldBurgs.length;
      for (const b of heldBurgs) {
        const mkt = economy.burgMarkets?.[b.id];
        const nextB = r1((mkt?.treasury ?? b.treasury ?? 0) + stimulusPerBurg);
        b.treasury = nextB;
        if (mkt) mkt.treasury = nextB;
        if (surplusReinvested >= 60 && (b.developmentLevel || 25) < 95) {
          b.developmentLevel = Math.min(95, r1((b.developmentLevel || 25) + 0.4));
        }
        if (!b.economicLedger) b.economicLedger = calculateBurgEconomicLedger(b, world);
        b.economicLedger.localWageInjection = r1(stimulusPerBurg / circuitMonths);
        b.economicLedger.cofferBalance = Math.round(b.treasury);
      }
    }

    profile.surplusReinvested = surplusReinvested;
    profile.treasuryReserves = char.treasury || 0;
  }

  // Run settlement development & mining royalties BEFORE Crown Fisc closing so all yields reconcile in-period
  advanceSettlementDevelopmentYear(world, circuitMonths / 12);

  // ========================================================================
  // 3B. SOVEREIGN CROWN FISC SETTLEMENT (ROUTE CUSTOMS, DEBT CAP, BANKRUPTCY, RECONCILIATION)
  // ========================================================================
  const routeCustomsByRealm: Record<string, number> = {};
  const routeCustomsByBurg: Record<string, number> = {};
  if (world.tradeNetwork?.routes && world.tradeNetwork.routes.length > 0) {
    const lockedSet = new Set(world.lockedDownProvinces || []);
    for (const route of world.tradeNetwork.routes) {
      if ((route.blockedMonthsRemaining || 0) > 0) continue;
      const bA = idx.burgById.get(route.fromBurgId);
      const bB = idx.burgById.get(route.toBurgId);
      if (!bA || !bB) continue;
      if ((bA.countyId && lockedSet.has(bA.countyId)) || (bB.countyId && lockedSet.has(bB.countyId))) continue;
      if (route.isMaritime && (blockadedBurgIds.has(bA.id) || blockadedBurgIds.has(bB.id))) continue;

      const sameRealm = bA.stateId === bB.stateId;
      const rA = idx.realmById.get(bA.stateId);
      const rB = idx.realmById.get(bB.stateId);
      const atWar = !sameRealm && (world.activeWars || []).some(
        (w) =>
          (w.attackerRealmId === bA.stateId && w.defenderRealmId === bB.stateId) ||
          (w.attackerRealmId === bB.stateId && w.defenderRealmId === bA.stateId)
      );
      const embargoed = !sameRealm && Boolean(
        rA?.embargoedRealmIds?.includes(bB.stateId) || rB?.embargoedRealmIds?.includes(bA.stateId)
      );
      const tradeMult = atWar ? 0.20 : embargoed ? 0.45 : 1.0;

      const mA = economy.burgMarkets?.[bA.id];
      const mB = economy.burgMarkets?.[bB.id];
      const profA = computeSettlementEconomicProfile(bA);
      const profB = computeSettlementEconomicProfile(bB);
      const carvelBoost = route.isMaritime && (hasBurgTech(bA, 'carvel_rigged_hulls') || hasBurgTech(bB, 'carvel_rigged_hulls')) ? 1.22 : 1.0;
      const exchangeBoost = (hasBurgTech(bA, 'bills_of_exchange') || hasBurgTech(bB, 'bills_of_exchange')) ? 1.20 : 1.0;
      const clockworkBoost = (hasBurgTech(bA, 'precision_clockwork') || hasBurgTech(bB, 'precision_clockwork')) ? 1.10 : 1.0;
      const corridorTradeScale = Math.max(0.45, Math.min(1.85, Math.sqrt(profA.tradeVolumeMult * profB.tradeVolumeMult)));
      const routeVolume = Math.min(12, route.trafficVolume || 1) * (route.isMaritime ? 3.2 : 1.8) * corridorTradeScale * carvelBoost * exchangeBoost * clockworkBoost;
      if (rA) {
        const cultA = CultureEngine.getCompiledCulture(world, bA.cultureId || bA.culture || rA.cultureId || rA.culture);
        const relA = ReligionEngine.getCompiledReligion(world, rA.religionId || rA.religion);
        const tradeMultA = (cultA?.tradeIncomeMult ?? 1.0) * (relA?.tradeIncomeMult ?? 1.0);
        const dutyA = routeVolume * (mA?.tariffRate || 0.05) * tradeMult * tradeMultA;
        routeCustomsByRealm[rA.id] = (routeCustomsByRealm[rA.id] || 0) + dutyA;
        routeCustomsByBurg[bA.id] = (routeCustomsByBurg[bA.id] || 0) + dutyA;
      }
      if (rB) {
        const cultB = CultureEngine.getCompiledCulture(world, bB.cultureId || bB.culture || rB.cultureId || rB.culture);
        const relB = ReligionEngine.getCompiledReligion(world, rB.religionId || rB.religion);
        const tradeMultB = (cultB?.tradeIncomeMult ?? 1.0) * (relB?.tradeIncomeMult ?? 1.0);
        const dutyB = routeVolume * (mB?.tariffRate || 0.05) * tradeMult * tradeMultB;
        routeCustomsByRealm[rB.id] = (routeCustomsByRealm[rB.id] || 0) + dutyB;
        routeCustomsByBurg[bB.id] = (routeCustomsByBurg[bB.id] || 0) + dutyB;
      }
    }
  }

  // Dynamically evolve tributary bondage from war score anchor, suzerain tyranny, power balance, and coalition pressure
  const tributePaidByRealm: Record<string, number> = {};
  const tributeIncomeByRealm: Record<string, number> = {};
  for (const tribRealm of world.realms || []) {
    if (!tribRealm.suzerainRealmId) continue;
    const suzerain = idx.realmById.get(tribRealm.suzerainRealmId);
    const tribBurgsCount = idx.burgsByRealm.get(tribRealm.id)?.length || 0;
    const suzBurgsCount = suzerain ? (idx.burgsByRealm.get(suzerain.id)?.length || 0) : 0;
    const atWarWithSuzerain = Boolean(
      suzerain &&
        (world.activeWars || []).some(
          (w) =>
            (w.attackerRealmId === tribRealm.id && w.defenderRealmId === suzerain.id) ||
            (w.attackerRealmId === suzerain.id && w.defenderRealmId === tribRealm.id)
        )
    );
    if (
      !suzerain ||
      suzerain.id === tribRealm.id ||
      tribBurgsCount === 0 ||
      suzBurgsCount === 0 ||
      atWarWithSuzerain
    ) {
      tribRealm.suzerainRealmId = undefined;
      tribRealm.tributaryUntilYear = undefined;
      tribRealm.tributaryRatePct = undefined;
      tribRealm.tributeStartedYear = undefined;
      tribRealm.tributaryBondageScore = undefined;
      tribRealm.tributaryWarScoreAtSubjugation = undefined;
      tribRealm.tributaryTyrannyPressure = undefined;
      continue;
    }

    const curYear = world.currentYear || 1042;
    const rel = suzerain.diplomaticRelations?.[tribRealm.id] ?? 0;
    const powerRatio = suzBurgsCount / Math.max(1, tribBurgsCount);
    const backedByCoalition = (world.coalitions || []).some(
      (c) => c.targetRealmId === suzerain.id && c.memberRealmIds.length >= 2
    );
    const suzerainMonarch = suzerain.rulerId ? idx.charById.get(suzerain.rulerId) : undefined;
    const suzTyranny = Math.max(
      0,
      Math.min(100, (suzerain.tyranny || 0) + (suzerainMonarch?.dread || 0) * 0.25)
    );
    const rate = Math.max(0.10, Math.min(0.35, tribRealm.tributaryRatePct ?? 0.22));
    const rateStrain = Math.max(0, (rate - 0.18) * 100); // >18% extraction accelerates resentment
    const suzExhaustion = suzerain.warExhaustion || 0;
    const suzInOtherWar = (world.activeWars || []).some(
      (w) => w.attackerRealmId === suzerain.id || w.defenderRealmId === suzerain.id
    );

    // Initialize dynamic bondage for legacy saves missing the field
    if (tribRealm.tributaryBondageScore === undefined) {
      const fallbackWS = Math.max(25, Math.min(95, Math.round(35 + powerRatio * 18)));
      tribRealm.tributaryWarScoreAtSubjugation = tribRealm.tributaryWarScoreAtSubjugation ?? fallbackWS;
      tribRealm.tributaryBondageScore = Math.max(
        20,
        Math.min(92, Math.round(30 + fallbackWS * 0.55 - Math.max(0, suzTyranny - 30) * 0.25))
      );
      tribRealm.tributaryTyrannyPressure = Math.max(0, Math.min(100, Math.round(suzTyranny * 0.4 + rateStrain * 0.35)));
      tribRealm.tributaryUntilYear = undefined;
    }

    const anchoredWS = Math.max(15, Math.min(100, tribRealm.tributaryWarScoreAtSubjugation ?? 55));
    // Stronger victory war score slows erosion of subjugation leverage dramatically.
    const wsAnchorDampener = 1 / (0.6 + anchoredWS / 65);

    // Track cumulative tyranny resentment (softens under benign suzerain rule, surges under tyrannical/extractive rule)
    const tyrannyDeltaPerMonth =
      suzTyranny > 30
        ? (suzTyranny - 28) * 0.045 + rateStrain * 0.03
        : (suzTyranny - 25) * 0.02 + rateStrain * 0.015 - (rel >= 15 ? 0.35 : 0.08);
    const nextTyrannyPressure = Math.max(
      0,
      Math.min(100, (tribRealm.tributaryTyrannyPressure || 0) + tyrannyDeltaPerMonth * circuitMonths)
    );
    tribRealm.tributaryTyrannyPressure = Math.round(nextTyrannyPressure * 10) / 10;

    // Monthly bondage drift: war score anchors it; tyranny, recovering parity, suzerain fatigue, and coalitions break it.
    let bondageDelta = -0.35 * wsAnchorDampener;
    // Tyranny erodes durable loyalty/submission and pushes toward breakaway flashpoints.
    if (suzTyranny > 35) bondageDelta -= (suzTyranny - 35) * 0.028;
    if (nextTyrannyPressure > 45) bondageDelta -= (nextTyrannyPressure - 45) * 0.022;
    if (rateStrain > 0) bondageDelta -= rateStrain * 0.022;
    // Military recovery vs suzerain
    if (powerRatio < 1.25) bondageDelta -= 1.35;
    else if (powerRatio < 1.8) bondageDelta -= 0.45;
    else if (powerRatio >= 3.2 && suzTyranny < 35 && rel >= -10) bondageDelta += 0.25;
    // Suzerain distraction & hostility
    if (suzInOtherWar) bondageDelta -= 0.4;
    if (suzExhaustion >= 40) bondageDelta -= (suzExhaustion - 35) * 0.03;
    if (backedByCoalition) bondageDelta -= 1.1;
    // Diplomatic warmth helps a non-tyrannical protectorate endure naturally
    if (rel >= 20 && suzTyranny < 30 && rate <= 0.22) bondageDelta += 0.42;
    else if (rel <= -30) bondageDelta -= 0.5;

    const nextBondage = Math.max(0, Math.min(100, tribRealm.tributaryBondageScore + bondageDelta * circuitMonths));
    tribRealm.tributaryBondageScore = Math.round(nextBondage * 10) / 10;
    tribRealm.tributaryUntilYear = undefined;

    // Organic deeper fiscal integration under overwhelming, non-tyrannical dominance
    if (
      nextBondage >= 88 &&
      powerRatio >= 3.2 &&
      suzTyranny < 28 &&
      rel >= 12 &&
      rate < 0.30 &&
      (world.currentYear || 1042) - (tribRealm.tributeStartedYear || curYear) >= 3
    ) {
      tribRealm.tributaryRatePct = Math.min(0.32, Math.round((rate + 0.02) * 100) / 100);
      tribRealm.tributaryBondageScore = 76;
      if (!world.history) world.history = [];
      pushHistoricalEvent(world, {
        id: generateUniqueId('hist_trib_integ'),
        year: curYear,
        title: `Deeper Vassal Integration: ${tribRealm.name}`,
        category: 'Diplomacy',
        description: `Held in tight subjugation under ${suzerain.name}'s steady ascendancy (Bondage Grip ${Math.round(nextBondage)}/100, War Score anchor ${anchoredWS}), ${tribRealm.name} accepted tighter fiscal tribute terms.`,
        realmId: suzerain.id,
        secondaryActorId: tribRealm.rulerId,
        rootCauseTag: 'extraction',
        tags: ['tributary', 'integration', 'diplomacy'],
      });
    }

    const tyrannyFlashpoint = nextTyrannyPressure >= 92 && (powerRatio < 2.6 || backedByCoalition || suzExhaustion >= 35);
    if (nextBondage <= 0 || tyrannyFlashpoint) {
      if (!world.history) world.history = [];
      const isDefiant = tyrannyFlashpoint || suzTyranny >= 40 || nextTyrannyPressure >= 55 || backedByCoalition || rel <= -20;
      if (isDefiant) {
        suzerain.diplomaticRelations = suzerain.diplomaticRelations || {};
        tribRealm.diplomaticRelations = tribRealm.diplomaticRelations || {};
        suzerain.diplomaticRelations[tribRealm.id] = Math.max(-100, (suzerain.diplomaticRelations[tribRealm.id] ?? 0) - 28);
        tribRealm.diplomaticRelations[suzerain.id] = Math.max(-100, (tribRealm.diplomaticRelations[suzerain.id] ?? 0) - 28);
        const reasonText = tyrannyFlashpoint || suzTyranny >= 40
          ? `reeling under ${suzerain.name}'s tyranny`
          : backedByCoalition
          ? 'emboldened by rival coalition backing'
          : 'as the weight of past defeat faded';
        pushHistoricalEvent(world, {
          id: generateUniqueId('hist_trib_defy'),
          year: curYear,
          title: `Tributary Defiance: ${tribRealm.name} Breaks from ${suzerain.name}`,
          category: 'Diplomacy',
          description: `After years ${reasonText}, ${tribRealm.name} cast off its tributary yoke to ${suzerain.name} and asserted contested sovereignty.`,
          realmId: tribRealm.id,
          secondaryActorId: suzerain.rulerId,
          rootCauseTag: 'legitimacy',
          tags: ['tributary', 'diplomacy', 'grudge'],
        });
      } else {
        pushHistoricalEvent(world, {
          id: generateUniqueId('hist_trib_end'),
          year: curYear,
          title: `Tributary Compact Dissolved: ${tribRealm.name}`,
          category: 'Diplomacy',
          description: `With the leverage of the original war score (${anchoredWS}) eroded and ${suzerain.name}'s grip faded, the tributary bond on ${tribRealm.name} ended cleanly and full independence was restored.`,
          realmId: tribRealm.id,
          rootCauseTag: 'diplomacy',
          tags: ['tributary', 'independence', 'diplomacy'],
        });
      }
      tribRealm.suzerainRealmId = undefined;
      tribRealm.tributaryUntilYear = undefined;
      tribRealm.tributaryRatePct = undefined;
      tribRealm.tributeStartedYear = undefined;
      tribRealm.tributaryBondageScore = undefined;
      tribRealm.tributaryWarScoreAtSubjugation = undefined;
      tribRealm.tributaryTyrannyPressure = undefined;
      continue;
    }

    const tribDomainTax = realmCollectedDomainTax[tribRealm.id] || 0;
    const tribVassalTax = realmCollectedVassalTax[tribRealm.id] || 0;
    const tribCustoms = (routeCustomsByRealm[tribRealm.id] || 0) * circuitMonths;
    const grossTribBase =
      tribDomainTax + tribVassalTax + tribCustoms > 0
        ? tribDomainTax + tribVassalTax + tribCustoms
        : ((tribRealm.budget?.lastReport?.domainTax || 0) + (tribRealm.budget?.lastReport?.customsTariffs || 0)) *
          circuitMonths;
    const tribGrossBaseRate = Math.max(0.10, Math.min(0.35, tribRealm.tributaryRatePct ?? 0.22));
    const maxPayable = Math.max(0, (tribRealm.treasury || 0) + grossTribBase * 0.55);
    const tributeAmt = r1(Math.min(maxPayable, Math.max(0, grossTribBase * tribGrossBaseRate)));
    if (tributeAmt > 0) {
      tributePaidByRealm[tribRealm.id] = tributeAmt;
      tributeIncomeByRealm[suzerain.id] = r1((tributeIncomeByRealm[suzerain.id] || 0) + tributeAmt);
    }
  }

  for (const realm of world.realms || []) {
    const budget = ensureRealmBudget(realm, world);
    const realmBurgs = idx.burgsByRealm.get(realm.id) || [];

    // Zero out defunct 0-burg realms cleanly
    if (realmBurgs.length === 0) {
      realm.treasury = 0;
      budget.domesticDebtOwed = 0;
      budget.pendingCycleTotals = {};
      continue;
    }

    const prevHistory = budget.periodHistory && budget.periodHistory.length > 0
      ? budget.periodHistory[budget.periodHistory.length - 1]
      : undefined;
    const pendingExtras = budget.pendingCycleTotals || {};
    const pendingDomainTax = r1(pendingExtras.domainTax || 0);
    const pendingMintingIncome = r1(pendingExtras.mintingIncome || 0);
    const caravanCustomsCollected = r1(pendingExtras.customsTariffs || 0);
    const manualDebtIssuedPre = pendingExtras.debtIssued || 0;
    const manualDebtRepaidPre = pendingExtras.debtRepaid || 0;
    const cycleFleetCharter = r1(pendingExtras.fleetCharter || 0);
    const cycleMilitaryCapex = r1(pendingExtras.militaryCapex || 0);
    const cycleWarIncome = r1(pendingExtras.plunderAndIndemnityIncome || 0);
    const cycleIndemnityPaid = r1(pendingExtras.indemnityPaid || 0);
    const cycleDebaseProceeds = pendingExtras.debasementProceeds || 0;
    const totalRansomsPre = r1(pendingExtras.ransomsPaid || 0);
    const externalBankInterest = r1(realmBankInterestPaid[realm.id] || 0);
    const loggedInterTickDelta = r1(
      pendingDomainTax +
        pendingMintingIncome +
        caravanCustomsCollected +
        (pendingExtras.scutageAndAidsIncome || 0) +
        manualDebtIssuedPre -
        manualDebtRepaidPre +
        (pendingExtras.privyContribution || 0) +
        cycleDebaseProceeds +
        cycleWarIncome -
        (pendingExtras.administrationAndJustice || 0) -
        (pendingExtras.diplomacyAndPatronage || 0) -
        (pendingExtras.religiousPatronage || 0) -
        (pendingExtras.buildingSubsidies || 0) -
        externalBankInterest -
        cycleFleetCharter -
        cycleMilitaryCapex -
        cycleIndemnityPaid -
        totalRansomsPre
    );

    const cashBeforeStep = r1(Math.max(0, realm.treasury || 0));
    const trueOpeningCash = prevHistory
      ? prevHistory.closingCrownCash
      : r1(Math.max(0, cashBeforeStep - loggedInterTickDelta));
    const interTickCashDelta = r1(cashBeforeStep - trueOpeningCash);

    let cycleDebtIssued = manualDebtIssuedPre;
    let cycleDebtRepaid = manualDebtRepaidPre;
    let cyclePrivyInject = pendingExtras.privyContribution || 0;

    const rawMonarch = realm.rulerId ? idx.charById.get(realm.rulerId) : undefined;
    const monarch = rawMonarch && rawMonarch.isAlive !== false ? rawMonarch : undefined;

    // P4: privy balance snapshotted BEFORE the personal-fiscal pass this tick
    const privyOpeningCash = privyOpeningByRealm.get(realm.id) ?? r1(Math.max(0, monarch?.treasury || 0));
    const gdp = getRealmGDP(realm.id, world, idx);
    const isBankrupt = budget.bankruptcyUntilYear > world.currentYear;

    const realmArmies = [
      ...(activeArmiesByRealm.get(realm.id) || []),
      ...(realm.color ? activeArmiesByColor.get(realm.color) || [] : []),
    ];
    const realmAtWar =
      (world.activeWars || []).some(
        (w) =>
          w.attackerRealmId === realm.id ||
          w.defenderRealmId === realm.id ||
          (w.alliedRealmIds || []).includes(realm.id)
      ) ||
      realmArmies.length > 0;
    if (!Number.isFinite(budget.armyMaintenanceRate)) {
      budget.armyMaintenanceRate = realmAtWar ? 1.0 : 0.55;
    }

    // 1. Crown Revenues (including deterministic route customs & harbor fallback minus already logged caravans)
    const domainTax = r1((realmCollectedDomainTax[realm.id] || 0) + pendingDomainTax);
    const vassalTax = r1(realmCollectedVassalTax[realm.id] || 0);
    const scutageAndAidsIncome = r1((realmCollectedScutage[realm.id] || 0) + (pendingExtras.scutageAndAidsIncome || 0));
    const realmBurgIdSet = new Set(realmBurgs.map((b) => b.id));
    const pilgrimageCustoms = (world.pilgrimageRoutes || []).reduce(
      (sum, pr) => (realmBurgIdSet.has(pr.toBurgId) ? sum + pr.tradeSurgeGold * 0.12 : sum),
      0
    );
    const rawRouteCustoms = (routeCustomsByRealm[realm.id] || 0) + pilgrimageCustoms;
    const harborCustomsFallback =
      rawRouteCustoms > 0
        ? rawRouteCustoms
        : realmBurgs.reduce((sum, b) => sum + (b.economicLedger?.tradeTolls ?? (b.tradeVolume || 40) * 0.08), 0) * 0.15;
    const targetRouteCustoms = r1(harborCustomsFallback * circuitMonths);
    let extraRouteCustoms = Math.max(0, r1(targetRouteCustoms - caravanCustomsCollected));

    const goldOut = realmGoldExtracted[realm.id] || 0;
    const silverOut = realmSilverExtracted[realm.id] || 0;
    const rawSeigniorage = goldOut * 1.35 + silverOut * 0.55 + 0.0009 * gdp;
    let stepMintingIncome = r1(Math.min(14 + gdp * 0.004, rawSeigniorage) * circuitMonths);

    // Foreclosed bank collateral diversion (deducted prior to Crown Fisc crediting so CFI-4 === 0.0)
    for (const bk of economy.bankInstitutions || []) {
      for (const pledge of bk.pledgedCollaterals || []) {
        if (!pledge.foreclosed || pledge.realmId !== realm.id) continue;
        if (pledge.pledgeType === 'port_customs' && extraRouteCustoms > 0) {
          const burgShare = (routeCustomsByBurg[pledge.burgId] || 0) * circuitMonths;
          const basePortCustoms = burgShare > 0 ? Math.min(extraRouteCustoms, burgShare) : extraRouteCustoms * 0.35;
          const diverted = r1(Math.min(extraRouteCustoms, basePortCustoms * pledge.pledgedSharePct));
          if (diverted > 0) {
            extraRouteCustoms = r1(extraRouteCustoms - diverted);
            bk.treasury = r1((bk.treasury || 0) + diverted);
          }
        } else if (pledge.pledgeType === 'mine_royalty' && stepMintingIncome > 0) {
          const diverted = r1(Math.min(stepMintingIncome, stepMintingIncome * pledge.pledgedSharePct * 0.5));
          if (diverted > 0) {
            stepMintingIncome = r1(stepMintingIncome - diverted);
            bk.treasury = r1((bk.treasury || 0) + diverted);
          }
        }
      }
    }

    const customsTariffs = r1(caravanCustomsCollected + extraRouteCustoms);
    const mintingIncome = r1(stepMintingIncome + pendingMintingIncome);

    const tributeIncome = r1(tributeIncomeByRealm[realm.id] || 0);
    const tributePaid = r1(tributePaidByRealm[realm.id] || 0);

    const grossCrownInflow =
      (realmCollectedDomainTax[realm.id] || 0) +
      vassalTax +
      (realmCollectedScutage[realm.id] || 0) +
      extraRouteCustoms +
      stepMintingIncome +
      tributeIncome;

    // 2. Royal Household Civil List Stipend (scaled modestly for single-burg republics & micro-polities)
    const isCityStateOrSingleBurg = realmBurgs.length <= 1 || realm.government === 'City-State';
    const isMicroPolity =
      realmBurgs.length <= 2 || realm.government === 'City-State' || realm.government === 'Sovereign County';
    const totalGrossForCivilList = domainTax + vassalTax + scutageAndAidsIncome + customsTariffs + mintingIncome;
    const civilListRate = isBankrupt
      ? 0.05
      : isCityStateOrSingleBurg
        ? 0.07
        : isMicroPolity
          ? 0.09
          : 0.12;
    const civilListStipend = r1(totalGrossForCivilList * civilListRate);

    // 3. Military & Defense
    const fieldedMen = realmArmies.reduce((acc, a) => acc + Math.max(0, a.strength || 0), 0);
    const embarkedMen = realmArmies.filter((a) => a.isEmbarked).reduce((acc, a) => acc + Math.max(0, a.strength || 0), 0);
    const monarchMaA = monarch?.menAtArms ?? 0;
    const rawArmyCost =
      (monarchMaA * 0.015 + fieldedMen * (realmAtWar ? 0.014 : 0.011) + (embarkedMen / 100) * 2.5) * circuitMonths;
    const armyMaintenance = r1(rawArmyCost * budget.armyMaintenanceRate);

    let fortLevels = 0;
    let fortCastles = 0;
    let holySitesCount = 0;
    for (const b of realmBurgs) {
      if (b.type === 'Capital Citadel' || b.type === 'Border Fortress' || b.type === 'Royal Metropolis') {
        fortCastles += 1;
      }
      const slots = b.buildingSlots || {};
      for (const [sid, sl] of Object.entries(slots)) {
        if ((sl?.level || 0) <= 0) continue;
        if (sid.includes('wall') || sid.includes('keep') || sid.includes('citadel') || sid.includes('fort') || sid.includes('watch')) {
          fortLevels += sl.level;
        }
        if (sid.includes('abbey') || sid.includes('cathedral') || sid.includes('monastery') || sid.includes('church') || sid.includes('shrine') || sid.includes('parish')) {
          holySitesCount += 1;
        }
      }
    }
    const garrisonMicroScale =
      realmBurgs.length <= 1 ? (realmAtWar ? 0.75 : 0.45) : isMicroPolity ? (realmAtWar ? 0.85 : 0.65) : 1.0;
    const hasStarFortTech = realmBurgs.some((b) => hasBurgTech(b, 'trace_italienne_bastions'));
    const hasBombardTech = realmBurgs.some((b) => hasBurgTech(b, 'corved_bombards'));
    const castleAndGarrisonUpkeep =
      r1(
        (fortCastles * 0.4 + fortLevels * 0.12) *
          garrisonMicroScale *
          (0.7 + 0.3 * budget.armyMaintenanceRate) *
          (hasStarFortTech ? 1.2 : 1.0) *
          circuitMonths
      );
    const armsAndSuppliesUpkeep =
      r1(
        (monarchMaA * 0.003 + fieldedMen * 0.0045 * (realmAtWar ? 1.3 : 0.65)) *
          (hasBombardTech ? 1.18 : 1.0) *
          circuitMonths
      );

    // 4. Administration, Justice & Recent-Conquest Pacification Burden
    const chanceryInfo = getChanceryCached(realm.id);
    const realmCountiesCount = (realm.countyIds || []).length || Math.max(1, Math.ceil(realmBurgs.length / 2));
    const austerityScale = isBankrupt ? 0.5 : 1.0;
    const unpacifiedCounties = (world.counties || []).filter(
      (ct) => ct.realmId === realm.id && (ct.pacifiedUntilYear || 0) >= world.currentYear
    ).length;
    const hasPacificationPenalty = (realm.pacificationPenaltyUntilYear || 0) >= world.currentYear;
    const pacificationRate = hasPacificationPenalty ? (realm.pacificationPenaltyRate || 0) : 0;
    if (!hasPacificationPenalty && (realm.pacificationPenaltyRate || 0) > 0) {
      realm.pacificationPenaltyRate = 0;
    }
    const pacificationSurcharge = r1(
      (pacificationRate + unpacifiedCounties * 1.8) * austerityScale * circuitMonths
    );
    const adminBaseFloor = realmBurgs.length <= 1 ? 0.25 : realmBurgs.length === 2 ? 0.45 : 0.75;
    const adminPerBurg = realmBurgs.length <= 1 ? 0.14 : 0.22;
    const adminPerCounty = realmBurgs.length <= 1 ? 0.10 : 0.18;
    let administrationAndJustice = r1(
      (adminBaseFloor + realmBurgs.length * adminPerBurg + realmCountiesCount * adminPerCounty) *
        (1.1 - chanceryInfo.paperCoverage * 0.18) *
        austerityScale *
        circuitMonths +
        pacificationSurcharge
    );

    // 5. Diplomacy, Patronage & Court Scholar Stipends (settled inside recurringStateExpenses => zero CFI-4 drift)
    const alliesCount = (realm.alliedRealmIds || []).length;
    const directVassalsCount = (idx.livingByRealm.get(realm.id) || []).filter(
      (c) => c.id !== realm.rulerId && (c.titleTier === 'Duke' || c.titleTier === 'Count')
    ).length;
    const dipBaseFloor = realmBurgs.length <= 1 ? 0.20 : realmBurgs.length === 2 ? 0.35 : 0.55;
    const scholarAnnual = calculateRealmScholarAnnualStipends(realm.id, world);
    const scholarStipendCycle = r1((scholarAnnual / 12) * circuitMonths * austerityScale);
    const diplomacyAndPatronage = r1(
      (dipBaseFloor + alliesCount * 0.35 + directVassalsCount * 0.16) * austerityScale * circuitMonths +
        scholarStipendCycle
    );

    // 6. Religious Patronage
    const atReligiousWar = (world.activeWars || []).some((w) => {
      if (w.attackerRealmId !== realm.id && w.defenderRealmId !== realm.id) return false;
      const foeId = w.attackerRealmId === realm.id ? w.defenderRealmId : w.attackerRealmId;
      const foe = idx.realmById.get(foeId);
      return Boolean(foe && foe.religion !== realm.religion);
    });
    const monarchZealous = Boolean(monarch && (monarch.v17Traits || []).includes('Zealous'));
    const relBaseFloor = realmBurgs.length <= 1 ? 0.15 : realmBurgs.length === 2 ? 0.30 : 0.45;
    const religiousPatronage = r1(
      (relBaseFloor + holySitesCount * 0.14) * (atReligiousWar ? 1.6 : 1.0) * (monarchZealous ? 1.25 : 1.0) * austerityScale * circuitMonths
    );

    // 7. Infrastructure Building Subsidies (Vault Cap overflow)
    const crownCap = Math.max(1200, Math.round(gdp * 8));
    let buildingSubsidies = 0;
    if ((realm.treasury || 0) > crownCap && realmBurgs.length > 0) {
      buildingSubsidies = r1(((realm.treasury || 0) - crownCap) * 0.12);
      const subShare = buildingSubsidies / realmBurgs.length;
      for (const b of realmBurgs) {
        const mkt = economy.burgMarkets?.[b.id];
        const nextB = r1((mkt?.treasury ?? b.treasury ?? 0) + subShare);
        b.treasury = nextB;
        if (mkt) mkt.treasury = nextB;
      }
    }

    if (realmBurgs.length > 0) {
      const crownLocalStimulus = (castleAndGarrisonUpkeep + armsAndSuppliesUpkeep + administrationAndJustice) * 0.55;
      const sharePerBurg = crownLocalStimulus / realmBurgs.length;
      for (const b of realmBurgs) {
        const mkt = economy.burgMarkets?.[b.id];
        const nextB = r1((mkt?.treasury ?? b.treasury ?? 0) + sharePerBurg);
        b.treasury = nextB;
        if (mkt) mkt.treasury = nextB;
      }
    }

    // 8. Domestic Debt Interest (~0.6% per month) + External Bank Interest (already deducted from Crown Cash in Step 2)
    const domesticLoanInterest = r1(budget.domesticDebtOwed * 0.006 * circuitMonths);
    const loanInterest = r1(domesticLoanInterest + externalBankInterest);

    let recurringStateExpenses =
      civilListStipend +
      armyMaintenance +
      castleAndGarrisonUpkeep +
      armsAndSuppliesUpkeep +
      administrationAndJustice +
      diplomacyAndPatronage +
      religiousPatronage +
      buildingSubsidies +
      domesticLoanInterest +
      tributePaid;

    let nextCrown = (realm.treasury || 0) + grossCrownInflow - recurringStateExpenses;

    let privyStipendPaid = 0;
    if (monarch && civilListStipend > 0) {
      const actualPaidStipend = nextCrown >= 0 ? civilListStipend : Math.max(0, civilListStipend + nextCrown);
      privyStipendPaid = r1(actualPaidStipend);
      monarch.treasury = r1((monarch.treasury || 0) + privyStipendPaid);
    }
    // 8B. Auto-amortize domestic Crown debt ONLY from true surplus above interest
    const primarySurplusAfterInterest = grossCrownInflow - recurringStateExpenses;
    if (budget.domesticDebtOwed > 0 && primarySurplusAfterInterest > 5 && nextCrown > 70) {
      const regularPaydown = Math.min(
        primarySurplusAfterInterest * 0.65,
        budget.domesticDebtOwed * Math.min(0.10, 0.015 * circuitMonths)
      );
      const flushSurplusPaydown = nextCrown > gdp * 1.5 ? (nextCrown - gdp * 1.5) * 0.4 : 0;
      const repayAmt = Math.min(
        budget.domesticDebtOwed,
        Math.max(0, nextCrown - 55),
        regularPaydown + flushSurplusPaydown
      );
      if (repayAmt > 0) {
        const roundedRepay = r1(repayAmt);
        budget.domesticDebtOwed = Math.max(0, r1(budget.domesticDebtOwed - roundedRepay));
        nextCrown = r1(nextCrown - roundedRepay);
        cycleDebtRepaid += roundedRepay;
      }
    }

    // 9. Emergency Monarch Privy Injection, Shortfall-Only Credit & Interest-Coverage Bankruptcy
    if (nextCrown < 0 && monarch && (monarch.treasury || 0) > 100) {
      const inject = Math.min(Math.abs(nextCrown) + 25, (monarch.treasury || 0) - 60);
      if (inject > 5) {
        monarch.treasury = r1((monarch.treasury || 0) - inject);
        nextCrown = r1(nextCrown + inject);
        cyclePrivyInject += r1(inject);
      }
    }

    if (nextCrown < 0) {
      const deficit = Math.abs(nextCrown);
      const creditLimit = Math.max(240, Math.round(gdp * 4.5));
      const totalMonthlyRev = Math.max(1, totalGrossForCivilList / circuitMonths);
      const monthlyInterest = loanInterest / circuitMonths;
      const debtServiceUnsustainable =
        monthlyInterest > totalMonthlyRev * 0.65 && budget.domesticDebtOwed > gdp * 1.5;

      const onRecentOverdraftCooldown =
        budget.lastLoanMonth !== undefined && (world.month || 1) - budget.lastLoanMonth < 3;

      if (isBankrupt) {
        budget.armyMaintenanceRate = Math.min(budget.armyMaintenanceRate ?? 0.35, 0.25);
        if (deficit > 0.05) {
          recordRealmJournalEntry(realm, world, {
            statementScope: 'Balance Sheet',
            debitAccount: 'Crown Fisc Cash Vault',
            creditAccount: 'Bankruptcy Deficit Forbearance',
            amount: r1(deficit),
            memo: 'Unfunded deficit suspended under ongoing Crown Bankruptcy',
            counterparty: 'Realm Creditors',
          });
        }
        nextCrown = 0;
      } else if (onRecentOverdraftCooldown && deficit < 35 && !realmAtWar) {
        budget.armyMaintenanceRate = Math.min(budget.armyMaintenanceRate ?? 0.55, 0.35);
        if (deficit > 0.05) {
          recordRealmJournalEntry(realm, world, {
            statementScope: 'Balance Sheet',
            debitAccount: 'Crown Fisc Cash Vault',
            creditAccount: 'Shortfall Forbearance & Arrears',
            amount: r1(deficit),
            memo: 'Minor shortfall absorbed during overdraft cooldown',
            counterparty: 'Realm Creditors',
          });
        }
        nextCrown = 0;
      } else if (budget.domesticDebtOwed + deficit <= creditLimit && !debtServiceUnsustainable) {
        const borrowAmt = Math.min(r1(deficit + 25), creditLimit - budget.domesticDebtOwed);
        // Mobilize real municipal reserves above working float before creating guild debt
        let mobilizedFromTowns = 0;
        for (const b of realmBurgs) {
          if (mobilizedFromTowns >= borrowAmt) break;
          const bMkt = economy.burgMarkets?.[b.id];
          const mktTreasury = bMkt?.treasury ?? b.treasury ?? 0;
          const reserveFloor = Math.min(480, bMkt?.workingCapitalFloat ?? 120);
          const take = Math.min(borrowAmt - mobilizedFromTowns, Math.max(0, mktTreasury - reserveFloor));
          if (take > 0) {
            const nextT = r1(mktTreasury - take);
            b.treasury = nextT;
            if (bMkt) bMkt.treasury = nextT;
            mobilizedFromTowns += take;
          }
        }
        budget.domesticDebtOwed = r1(budget.domesticDebtOwed + borrowAmt);
        budget.lastLoanMonth = world.month || 1;
        nextCrown = r1(nextCrown + borrowAmt);
        cycleDebtIssued += borrowAmt;
      } else {
        // CROWN BANKRUPTCY!
        const wipedDebt = r1(budget.domesticDebtOwed || 0);
        if (wipedDebt > 0) {
          recordRealmJournalEntry(realm, world, {
            statementScope: 'Balance Sheet',
            debitAccount: 'Domestic Crown Bonds Payable',
            creditAccount: 'Crown Bankruptcy Debt Write-Off Gain',
            amount: wipedDebt,
            memo: 'Domestic sovereign bonds defaulted in Crown Bankruptcy',
            counterparty: 'Domestic Bondholders',
          });
        }
        if (deficit > 0.05) {
          recordRealmJournalEntry(realm, world, {
            statementScope: 'Balance Sheet',
            debitAccount: 'Crown Fisc Cash Vault',
            creditAccount: 'Crown Bankruptcy Deficit Discharge',
            amount: r1(deficit),
            memo: 'Unfunded sovereign cash shortfall discharged in bankruptcy',
            counterparty: 'Realm Creditors',
          });
        }
        nextCrown = 0;
        budget.domesticDebtOwed = 0;
        budget.bankruptcyUntilYear = world.currentYear + 5;
        budget.lastLoanMonth = world.month || 1;
        budget.armyMaintenanceRate = Math.min(budget.armyMaintenanceRate ?? 0.35, 0.25);

        if (world.economy?.bankInstitutions) {
          for (const bank of world.economy.bankInstitutions) {
            if (!bank.activeLoans) continue;
            for (const loan of bank.activeLoans) {
              if (loan.realmId === realm.id || (monarch && loan.borrowerId === monarch.id)) {
                loan.remainingBalance = r1(loan.remainingBalance * 0.5);
                loan.principal = r1(loan.principal * 0.5);
                if (loan.remainingBalance < 15) {
                  loan.remainingBalance = 0;
                  loan.isDefaulted = true;
                }
              }
            }
            bank.activeLoans = bank.activeLoans.filter((l) => l.remainingBalance > 0);
          }
        }

        if (monarch) {
          monarch.prestige = Math.max(0, (monarch.prestige || 100) - 80);
          monarch.stress = Math.min(300, (monarch.stress || 0) + 45);
          recordCharacterMemory(monarch, {
            year: world.currentYear,
            type: 'trauma',
            label: `Crown Bankruptcy in ${realm.name}`,
            detail: `Declared Crown Bankruptcy in ${realm.name}, humbling royal creditors and soldiers alike.`,
            opinionDelta: 0,
          });
          maybeAwardEpithet(monarch, 'bankruptcy', world);
        }
        if (world.armies) {
          world.armies = world.armies.filter((army) => {
            if (army.realmId !== realm.id) return true;
            if ((army as any).isMercenary) return false;
            if (army.regiments) {
              army.regiments = army.regiments.filter((reg) => (reg.category as string) !== 'Mercenary');
              if (army.regiments.length === 0) return false;
              army.strength = Math.max(10, army.regiments.reduce((sum, reg) => sum + reg.count, 0));
            }
            return true;
          });
        }
        for (const army of realmArmies) {
          if (!world.armies?.includes(army)) continue;
          army.strength = Math.max(10, Math.round(army.strength * 0.85));
          if (army.regiments) {
            for (const reg of army.regiments) {
              reg.morale = Math.max(5, Math.round(reg.morale * 0.5));
            }
          }
        }
        const bankEvId = generateUniqueId('hist_bankruptcy');
        if (!world.history) world.history = [];
        pushHistoricalEvent(world, {
          id: bankEvId,
          year: world.currentYear,
          title: `Crown Bankruptcy Declared in ${realm.name}`,
          category: 'Great Cataclysm',
          description: `Exhausting all sustainable debt service capacity, the Crown Fisc of ${realm.name} defaulted on sovereign obligations. Mercenary contracts were annulled, external debts restructured, and army morale and tax collection efficiency halved until ${world.currentYear + 5}.`,
          realmId: realm.id,
          primaryActorId: monarch?.id,
        });
        registerDopplerWave(world, {
          sourceEventId: bankEvId,
          waveType: 'economic',
          tag: 'extraction',
          sourceRealmId: realm.id,
          intensity: 0.72,
          epicenterChannel: 'fairness',
          nearChannel: 'extraction',
          midChannel: 'subsistence',
          tailChannel: 'dignity',
          tailTag: 'reputation',
          label: `Crown bankruptcy in ${realm.name}`,
        });
      }
    }

    // B2 idle-vault carrying cost, folded INTO the cycle: reduces nextCrown and
    // raises the admin expense accumulator so lastReport, periodEntry.closingCrownCash
    // and fiscalSnapshotCu all reflect it in the SAME period.
    const idleMonthlyOut = Math.max(60, armyMaintenance + castleAndGarrisonUpkeep + civilListStipend);
    const idleCeiling = idleMonthlyOut * 12;
    if (nextCrown > idleCeiling) {
      const idleDecay = r1((nextCrown - idleCeiling) * 0.004);
      if (idleDecay >= 0.1) {
        nextCrown = r1(nextCrown - idleDecay);
        administrationAndJustice = r1(administrationAndJustice + idleDecay);
        recurringStateExpenses = r1(recurringStateExpenses + idleDecay);
        recordRealmJournalEntry(realm, world, {
          statementScope: 'Operating',
          debitAccount: 'Idle Bullion Custody & Attrition Expense',
          creditAccount: 'Crown Fisc Cash Vault',
          amount: idleDecay,
          memo: 'Carrying cost on idle vault reserves above 12 months of state outlays',
          counterparty: 'Royal Treasury',
        });
      }
    }
    realm.treasury = Math.max(0, r1(nextCrown));
    if (scholarAnnual > 0 && ((world.month || 1) === 1 || circuitMonths >= 12)) {
      const scholarPaid = !isBankrupt && budget.bankruptcyUntilYear <= world.currentYear && realm.treasury >= 5;
      settleRealmScholarsAnnualOutcome(realm.id, scholarPaid, world);
    }
    const totalAdminReported = r1(administrationAndJustice + (pendingExtras.administrationAndJustice || 0));
    const totalDiplomacyReported = r1(diplomacyAndPatronage + (pendingExtras.diplomacyAndPatronage || 0));
    const totalReligionReported = r1(religiousPatronage + (pendingExtras.religiousPatronage || 0));
    const totalSubsidiesReported = r1(buildingSubsidies + (pendingExtras.buildingSubsidies || 0));
    const totalRansomsReported = totalRansomsPre;

    budget.lastReport = {
      domainTax: r1(domainTax / circuitMonths),
      vassalTax: r1(vassalTax / circuitMonths),
      scutageAndAidsIncome: r1(scutageAndAidsIncome / circuitMonths),
      customsTariffs: r1(customsTariffs / circuitMonths),
      mintingIncome: r1(mintingIncome / circuitMonths),
      civilListStipend: r1(civilListStipend / circuitMonths),
      armyMaintenance: r1(armyMaintenance / circuitMonths),
      castleAndGarrisonUpkeep: r1(castleAndGarrisonUpkeep / circuitMonths),
      armsAndSuppliesUpkeep: r1(armsAndSuppliesUpkeep / circuitMonths),
      ransomsPaid: r1(totalRansomsReported / circuitMonths),
      administrationAndJustice: r1(totalAdminReported / circuitMonths),
      diplomacyAndPatronage: r1(totalDiplomacyReported / circuitMonths),
      religiousPatronage: r1(totalReligionReported / circuitMonths),
      buildingSubsidies: r1(totalSubsidiesReported / circuitMonths),
      loanInterest: r1(loanInterest / circuitMonths),
      tributeIncome: r1(tributeIncome / circuitMonths),
      tributePaid: r1(tributePaid / circuitMonths),
      netBalance: r1(
        (totalGrossForCivilList +
          tributeIncome +
          cycleWarIncome -
          recurringStateExpenses -
          externalBankInterest -
          (pendingExtras.administrationAndJustice || 0) -
          (pendingExtras.diplomacyAndPatronage || 0) -
          (pendingExtras.religiousPatronage || 0) -
          (pendingExtras.buildingSubsidies || 0) -
          cycleIndemnityPaid -
          totalRansomsReported) /
          circuitMonths
      ),
      civilListRatePct: Math.round(civilListRate * 100),
      provenance: 'computed',
    };
    // T4 ordering fix: snapshot emission is deferred until AFTER this period's
    // entry is pushed to periodHistory. The emitter reads periodHistory[last]
    // for opening cash & transfers; emitting here read the PREVIOUS period.
    budget.pendingCycleTotals = {};

    // Reconcile Cash Flow & Balance Sheet identically with zero inter-tick drift
    const closingCrownCash = realm.treasury;
    const totalCycleDelta = r1(closingCrownCash - trueOpeningCash);
    const unloggedInterTick = r1(interTickCashDelta - loggedInterTickDelta);

    const cycleRev = r1(totalGrossForCivilList + tributeIncome + cycleWarIncome);
    const cycleTotalExp = r1(
      recurringStateExpenses +
        externalBankInterest +
        (pendingExtras.administrationAndJustice || 0) +
        (pendingExtras.diplomacyAndPatronage || 0) +
        (pendingExtras.religiousPatronage || 0) +
        (pendingExtras.buildingSubsidies || 0) +
        cycleIndemnityPaid +
        totalRansomsReported
    );

    // P1: decompose investing into named components instead of one mislabeled plug.
    // W3: Capture BOTH positive and negative unattributed drift (signed)
    const cycleUnreconciled = r1(unloggedInterTick);
    const cycleInvestingCF = r1(-totalSubsidiesReported - cycleFleetCharter - cycleMilitaryCapex + cycleUnreconciled);
    const cycleFinancingCF = r1(cycleDebtIssued - cycleDebtRepaid + cyclePrivyInject + cycleDebaseProceeds);
    const cycleOperatingCF = r1(totalCycleDelta - cycleInvestingCF - cycleFinancingCF);
    const cycleNetCashChange = totalCycleDelta;

    const bsSnap = computeCrownBalanceSheetSnapshot(realm, world);
    const estTotalAssets = bsSnap.totalAssets;
    const estTotalLiabilities = bsSnap.totalLiabilities;

    const privyClosingCash = r1(Math.max(0, monarch?.treasury || 0));

    const curPeriodYear = world.currentYear || 1042;
    const curPeriodMonth = world.month || 1;
    const periodEntry = {
      year: curPeriodYear,
      month: curPeriodMonth,
      openingCrownCash: trueOpeningCash,
      closingCrownCash,
      operatingCashFlow: cycleOperatingCF,
      investingCashFlow: cycleInvestingCF,
      financingCashFlow: cycleFinancingCF,
      netCashChange: cycleNetCashChange,
      totalRevenue: cycleRev,
      totalExpense: cycleTotalExp,
      netIncome: r1(cycleRev - cycleTotalExp),
      totalAssets: estTotalAssets,
      totalLiabilities: estTotalLiabilities,
      netEquity: r1(estTotalAssets - estTotalLiabilities),
      debtIssued: r1(cycleDebtIssued),
      debtRepaid: r1(cycleDebtRepaid),
      buildingCapex: totalSubsidiesReported,
      fleetCharterOutflow: cycleFleetCharter,
      militaryCapex: cycleMilitaryCapex,
      debasementProceeds: r1(cycleDebaseProceeds),
      plunderAndIndemnityIncome: cycleWarIncome,
      indemnityPaid: cycleIndemnityPaid,
      unreconciledMovement: cycleUnreconciled,
      privyOpening: privyOpeningCash,
      privyClosing: privyClosingCash,
      privyTransfer: r1(cyclePrivyInject),
    };
    budget.periodHistory = budget.periodHistory || [];
    const existingPeriodIdx = budget.periodHistory.findIndex(
      (p) => p.year === curPeriodYear && p.month === curPeriodMonth
    );
    if (existingPeriodIdx >= 0) {
      budget.periodHistory[existingPeriodIdx] = periodEntry;
    } else {
      budget.periodHistory.push(periodEntry);
    }
    // Retain two full decades (20 years = 240 monthly closes)
    const twoDecadeCutoffYear = curPeriodYear - 20;
    budget.periodHistory = budget.periodHistory.filter((p) => p.year >= twoDecadeCutoffYear);
    if (budget.periodHistory.length > 240) {
      budget.periodHistory = budget.periodHistory.slice(-240);
    }

    // T4: emit AFTER this period is in periodHistory so the snapshot reads THIS
    // period's openingCrownCash and transfer fields. For multi-month circuits
    // (+5y/+25y jumps), scale the monthly-averaged report to cycle totals so the
    // revenue/expense lines match the period's opening→closing cash span.
    const snapReport =
      circuitMonths > 1
        ? (Object.fromEntries(
            Object.entries(budget.lastReport).map(([k, v]) =>
              typeof v === 'number' && k !== 'civilListRatePct'
                ? [k, r1((v as number) * circuitMonths)]
                : [k, v]
            )
          ) as typeof budget.lastReport)
        : budget.lastReport;
    const settledSnap = emitRealmFiscalSnapshot(realm, world, 'computed', snapReport);
    budget.lastReport.netBalance = r1(settledSnap.netMonthlyCu / 100 / circuitMonths);
    budget.lastReport.fiscalSnapshotCu = {
      openingCashCu: settledSnap.openingCashCu,
      totalRevenueCu: settledSnap.totalRevenueCu,
      totalExpenseCu: settledSnap.totalExpenseCu,
      totalTransferCu: settledSnap.totalTransferCu,
      netMonthlyCu: settledSnap.netMonthlyCu,
      closingCashCu: settledSnap.closingCashCu,
      provenance: settledSnap.provenance,
      residualBridgeCu: settledSnap.residualBridgeCu,
    };

    if (domainTax + vassalTax > 0) {
      recordRealmJournalEntry(realm, world, {
        statementScope: 'Operating',
        debitAccount: 'Crown Fisc Cash Vault',
        creditAccount: 'Crown Domain & Vassal Tax Revenue',
        amount: r1(domainTax + vassalTax),
        memo: `Cycle tax settlement (${circuitMonths}m)`,
        counterparty: 'Realm Vassals & Demesne',
      });
    }
    if (scutageAndAidsIncome > 0) {
      recordRealmJournalEntry(realm, world, {
        statementScope: 'Operating',
        debitAccount: 'Crown Fisc Cash Vault',
        creditAccount: 'Scutage & Feudal Aids Revenue',
        amount: scutageAndAidsIncome,
        memo: 'Wartime scutage & succession reliefs',
        counterparty: 'Realm Vassals',
      });
    }
    if (customsTariffs > 0) {
      recordRealmJournalEntry(realm, world, {
        statementScope: 'Operating',
        debitAccount: 'Crown Fisc Cash Vault',
        creditAccount: 'Trade Node Customs Revenue',
        amount: customsTariffs,
        memo: 'Port duties & trade corridor customs',
        counterparty: 'Trade Nodes',
      });
    }
    if (mintingIncome > 0) {
      recordRealmJournalEntry(realm, world, {
        statementScope: 'Operating',
        debitAccount: 'Crown Fisc Cash Vault',
        creditAccount: 'Sovereign Minting & Seigniorage Revenue',
        amount: mintingIncome,
        memo: 'Royal Mint bullion & seigniorage cycle',
        counterparty: 'Royal Mint',
      });
    }
    if (armyMaintenance + castleAndGarrisonUpkeep + armsAndSuppliesUpkeep > 0) {
      recordRealmJournalEntry(realm, world, {
        statementScope: 'Operating',
        debitAccount: 'Military, Garrison & Arsenal Expense',
        creditAccount: 'Crown Fisc Cash Vault',
        amount: r1(armyMaintenance + castleAndGarrisonUpkeep + armsAndSuppliesUpkeep),
        memo: `Standing force & garrison pay (${Math.round(budget.armyMaintenanceRate * 100)}% readiness)`,
        counterparty: 'Royal Marshalcy',
      });
    }
    if (civilListStipend > 0) {
      recordRealmJournalEntry(realm, world, {
        statementScope: 'Operating',
        debitAccount: 'Royal Household Civil List Expense',
        creditAccount: 'Crown Fisc Cash Vault',
        amount: civilListStipend,
        memo: `${Math.round(civilListRate * 100)}% Monarch Civil List stipend disbursement`,
        counterparty: monarch?.name || 'Royal Household',
      });
    }
    const adminCourtOut = r1(totalAdminReported + totalDiplomacyReported + totalReligionReported);
    if (adminCourtOut > 0) {
      recordRealmJournalEntry(realm, world, {
        statementScope: 'Operating',
        debitAccount: 'Chancery, Diplomacy & Patronage Expense',
        creditAccount: 'Crown Fisc Cash Vault',
        amount: adminCourtOut,
        memo: 'Assizes, foreign envoys, ecclesiastical grants & inter-tick outlays',
        counterparty: 'Realm Governance',
      });
    }
    if (tributeIncome > 0) {
      recordRealmJournalEntry(realm, world, {
        statementScope: 'Operating',
        debitAccount: 'Crown Fisc Cash Vault',
        creditAccount: 'Tributary Remittance Revenue',
        amount: tributeIncome,
        memo: 'Suzerain tribute received from subject realms',
        counterparty: 'Tributary Realms',
      });
    }
    if (tributePaid > 0) {
      recordRealmJournalEntry(realm, world, {
        statementScope: 'Operating',
        debitAccount: 'Tributary Remittance Expense',
        creditAccount: 'Crown Fisc Cash Vault',
        amount: tributePaid,
        memo: 'Treaty tribute remitted to foreign suzerain',
        counterparty: 'Suzerain Crown',
      });
    }
    if (cycleWarIncome > 0) {
      recordRealmJournalEntry(realm, world, {
        statementScope: 'Operating',
        debitAccount: 'Crown Fisc Cash Vault',
        creditAccount: 'War Plunder & Reparations Revenue',
        amount: cycleWarIncome,
        memo: 'Battle booty, corsair prizes & war indemnities received',
        counterparty: 'Foreign Belligerents',
      });
    }
    if (cycleIndemnityPaid > 0) {
      recordRealmJournalEntry(realm, world, {
        statementScope: 'Operating',
        debitAccount: 'War Indemnities & Reparations Expense',
        creditAccount: 'Crown Fisc Cash Vault',
        amount: cycleIndemnityPaid,
        memo: 'Peace treaty reparations & war indemnities paid',
        counterparty: 'Foreign Belligerents',
      });
    }
    if (totalRansomsReported > 0) {
      recordRealmJournalEntry(realm, world, {
        statementScope: 'Operating',
        debitAccount: 'Royal Ransoms Disbursed Expense',
        creditAccount: 'Crown Fisc Cash Vault',
        amount: totalRansomsReported,
        memo: 'Captive noble & commander ransoms paid',
        counterparty: 'Foreign Captors',
      });
    }
    if (totalSubsidiesReported > 0) {
      recordRealmJournalEntry(realm, world, {
      statementScope: 'Investing',
      debitAccount: 'Civic Infrastructure & Municipal CapEx',
      creditAccount: 'Crown Fisc Cash Vault',
      amount: totalSubsidiesReported,
      memo: `Municipal capital deployment (${circuitMonths}m cycle, incl. one-off subsidies)`,
      counterparty: `${realmBurgs.length} Settlements`,
      });
    }
    if (loanInterest > 0) {
      recordRealmJournalEntry(realm, world, {
        statementScope: 'Operating',
        debitAccount: 'Domestic Debt Interest Expense',
        creditAccount: 'Crown Fisc Cash Vault',
        amount: loanInterest,
        memo: 'Monthly service on domestic Crown bonds',
        counterparty: 'Domestic Bondholders',
      });
    }
    const autoPrivyInject = r1(Math.max(0, cyclePrivyInject - (pendingExtras.privyContribution || 0)));
    if (autoPrivyInject > 0) {
      recordRealmJournalEntry(realm, world, {
        statementScope: 'Financing',
        debitAccount: 'Crown Fisc Cash Vault',
        creditAccount: 'Paid-In Royal Privy Capital Equity',
        amount: autoPrivyInject,
        memo: 'Emergency Monarch Privy Purse bailout',
        counterparty: monarch?.name || 'Monarch',
      });
    }
    const autoDebtIssued = r1(Math.max(0, cycleDebtIssued - manualDebtIssuedPre));
    if (autoDebtIssued > 0) {
      recordRealmJournalEntry(realm, world, {
        statementScope: 'Financing',
        debitAccount: 'Crown Fisc Cash Vault',
        creditAccount: 'Domestic Crown Bonds Payable',
        amount: autoDebtIssued,
        memo: 'Shortfall overdraft Crown bond underwriting',
        counterparty: 'Burgher Credit Pool',
      });
    }
    const autoDebtRepaid = r1(Math.max(0, cycleDebtRepaid - manualDebtRepaidPre));
    if (autoDebtRepaid > 0) {
      recordRealmJournalEntry(realm, world, {
        statementScope: 'Financing',
        debitAccount: 'Domestic Crown Bonds Payable',
        creditAccount: 'Crown Fisc Cash Vault',
        amount: autoDebtRepaid,
        memo: 'Surplus Crown bond principal amortization',
        counterparty: 'Domestic Settlements',
      });
    }

    // P4: disclose privy movement the crown settlement cannot explain.
    // WARNING: this entry does NOT touch Crown Fisc Cash Vault. Exclude from cash-tie assertions.
    if (monarch) {
      const privyResidual = r1(
        privyClosingCash - privyOpeningCash - privyStipendPaid + cyclePrivyInject
      );
      if (Math.abs(privyResidual) >= 0.1) {
        const increase = privyResidual > 0;
        recordRealmJournalEntry(realm, world, {
          statementScope: 'Financing',
          debitAccount: increase ? 'Sovereign Privy Purse' : 'Royal Privy Disbursement Expense',
          creditAccount: increase ? 'Paid-In Royal Privy Capital Equity' : 'Sovereign Privy Purse',
          amount: r1(Math.abs(privyResidual)),
          memo: 'Privy movement outside crown settlement (personal court ledger, plunder, disbursements)',
          counterparty: monarch.name,
        });
      }
    }

    if (monarch && economy.fiscalProfiles[monarch.id]) {
      economy.fiscalProfiles[monarch.id].treasuryReserves = monarch.treasury || 0;
    }
  }

  // 4. Synchronize Realm Currencies
  if (economy.realmCurrencies) {
    for (const realm of world.realms || []) {
      const currency = economy.realmCurrencies[realm.id];
      if (!currency) continue;
      const vault = Math.max(0, Math.round(realm.treasury || 0));
      const realmBurgs = idx.burgsByRealm.get(realm.id) || [];
      const realmUrbanPop = realmBurgs.reduce((acc, b) => acc + (b.population < 50 ? b.population * 1000 : b.population), 0);
      const totalCoffers = realmBurgs.reduce((acc, b) => acc + (b.treasury || 0), 0);
      const realmTurnover = realmBurgs.reduce((acc, b) => acc + (economy.burgMarkets[b.id]?.totalMarketVolume || 0), 0);
      const purity = economy.realmCoinPurity?.[realm.id] ?? 1.0;

      const hoardingDrag = Math.max(0, vault - 7500) * 0.65;
      const circulating = Math.max(3500, Math.round(realmUrbanPop * 0.055 + totalCoffers * 3.0 - hoardingDrag));
      currency.vaultReserves = vault;
      currency.circulatingSupply = circulating;
      currency.totalMintedSupply = vault + circulating;
      currency.coinPurity = purity;
      currency.velocity = Math.min(3.5, Math.max(0.75, Math.round((1.2 + realmTurnover / Math.max(15000, circulating)) * 100) / 100));
      currency.inflationRate = Math.round((((1.0 / Math.max(0.2, purity)) - 1.0) * 100 + (currency.velocity - 1.5) * 1.4) * 10) / 10;
    }
  }

  // 5. AI Wartime Emergency Coin Debasement (per-realm 8-year cooldown when treasury is critically low)
  if ((world.activeWars?.length || 0) > 0) {
    const curYear = world.currentYear || 1042;
    const warRealmIds = new Set<string>();
    for (const w of world.activeWars || []) {
      warRealmIds.add(w.attackerRealmId);
      warRealmIds.add(w.defenderRealmId);
    }
    for (const realm of world.realms || []) {
      if (realm.id === world.playerRealmId || realm.lockedFromAutoSim) continue;
      if (!warRealmIds.has(realm.id)) continue;
      if ((realm.treasury || 0) >= 120) continue;
      const purity = economy.realmCoinPurity?.[realm.id] ?? 1.0;
      if (purity <= 0.65) continue;
      if (realm.lastDebasementYear && curYear - realm.lastDebasementYear < 8) continue;

      const res = debaseCurrency(world, realm.id, 0.08);
      if (res.success) {
        for (const b of idx.burgsByRealm.get(realm.id) || []) {
          b.unrest = Math.min(100, Math.round(((b.unrest || 0) + 3) * 10) / 10);
        }
        if (!world.history) world.history = [];
        pushHistoricalEvent(world, {
          id: generateUniqueId('hist_debase'),
          year: curYear,
          title: `Currency Debased in ${realm.name}`,
          category: 'Diplomacy',
          description: `Pressed by wartime deficits, the royal mint of ${realm.name} struck lighter coin (${Math.round(res.newPurity * 100)}% fineness), raising ${res.lumpSumGained}g at the cost of merchant unrest and higher prices.`,
          realmId: realm.id,
          primaryActorId: realm.rulerId,
        });
      }
    }
  }
}
// ============================================
// 6. GRESHAM'S LAW DEBASEMENT & INFLATION
// ============================================

export function debaseCurrency(
  world: WorldState,
  realmId: string,
  debasePurityDelta: number
): { success: boolean; message: string; newPurity: number; lumpSumGained: number } {
  const economy = ensureEconomy(world);
  const curPurity = economy.realmCoinPurity?.[realmId] ?? 1.0;
  const newPurity = Math.max(0.35, Math.round((curPurity - debasePurityDelta) * 100) / 100);

  if (economy.realmCoinPurity) {
    economy.realmCoinPurity[realmId] = newPurity;
  }

  const realm = world.realms?.find((r) => r.id === realmId);
  const lumpSumGained = Math.max(85, Math.min(280, Math.round(280 * (1.0 - newPurity + debasePurityDelta) * 2.5)));
  if (realm) {
    ensureRealmBudget(realm, world);
    realm.lastDebasementYear = world.currentYear;
    realm.treasury = Math.round(((realm.treasury || 0) + lumpSumGained) * 10) / 10;
    recordRealmBudgetExtra(realm, world, 'debasementProceeds', lumpSumGained);
    recordRealmJournalEntry(realm, world, {
      statementScope: 'Financing',
      debitAccount: 'Crown Fisc Cash Vault',
      creditAccount: 'Extraordinary Seigniorage & Debasement Equity',
      amount: lumpSumGained,
      memo: `Currency debased to ${(newPurity * 100).toFixed(0)}% fineness`,
      counterparty: 'Royal Mint',
    });
  }
  const monarch = world.characters?.find((c) => c.id === realm?.rulerId);
  if (monarch) {
    monarch.prestige = Math.max(0, (monarch.prestige || 100) - 50);
    monarch.stress = Math.min(300, (monarch.stress || 0) + 25);
  }

  const effDebaseRealm = realm ? getRealmEffectiveMasteries(realm, world) : null;
  const mintDirFactor = Math.max(
    0.55,
    1 -
      (effDebaseRealm?.has('royal_mint_director') ? 0.25 * effDebaseRealm.strength('royal_mint_director') : 0) -
      (effDebaseRealm?.has('bullion_assayer_general') ? 0.2 * effDebaseRealm.strength('bullion_assayer_general') : 0)
  );

  for (const burg of world.burgs || []) {
    if (burg.stateId === realmId && economy.burgMarkets[burg.id]) {
      const bMarket = economy.burgMarkets[burg.id];
      const inflation = 1.0 + ((1.0 / newPurity) - 1.0) * mintDirFactor;
      for (const commKey in bMarket.markets) {
        const m = bMarket.markets[commKey as CommodityType];
        m.currentPrice = calculateMarketPrice(m, inflation, 0.40);
      }
    }
  }

  // Severe debasement (< 80% fineness) hits merchant bank balance sheets with depreciated coin
  if (newPurity < 0.80) {
    for (const bank of economy.bankInstitutions || []) {
      const exposedLoans = (bank.activeLoans || []).filter(
        (l) => !l.isDefaulted && l.remainingBalance > 0 && l.realmId === realmId
      );
      if (exposedLoans.length === 0) continue;
      const exposedTotal = exposedLoans.reduce((s, l) => s + l.remainingBalance, 0);
      const depreciationHaircut = Math.round(exposedTotal * 0.08 * 10) / 10;
      bank.treasury = Math.max(0, Math.round((bank.treasury - depreciationHaircut) * 10) / 10);
      bank.opinionOfCrown = Math.max(-100, (bank.opinionOfCrown || 0) - 25);
      bank.liquidityRatio = computeBankLiquidityRatio(bank);
      if (bank.liquidityRatio < 0.20 && bank.isSolvent) {
        triggerBankInsolvencyAndFreeze(
          bank,
          world,
          realmId,
          `severe coin debasement (${Math.round(newPurity * 100)}% fineness) in ${realm?.name || realmId}`
        );
      }
    }
  }

  return {
    success: true,
    message: `CURRENCY DEBASED: Coin purity reduced to ${(newPurity * 100).toFixed(0)}%. Royal mint yielded an emergency liquidity windfall of ${lumpSumGained}g into the Crown Fisc, spurring realm-wide market inflation.`,
    newPurity,
    lumpSumGained,
  };
}

export function recoinCurrency(
  world: WorldState,
  realmId: string,
  restorePurityDelta: number = 0.08
): { success: boolean; message: string; newPurity: number; costPaid: number } {
  const economy = ensureEconomy(world);
  const realm = world.realms?.find((r) => r.id === realmId);
  if (!realm) return { success: false, message: 'Realm not found.', newPurity: 1, costPaid: 0 };
  const curPurity = economy.realmCoinPurity?.[realmId] ?? 1.0;
  if (curPurity >= 0.995) {
    return { success: false, message: 'Coinage is already at full fineness.', newPurity: curPurity, costPaid: 0 };
  }
  const targetDelta = Math.min(Math.max(0.01, restorePurityDelta), 1.0 - curPurity);
  const cost = Math.max(60, Math.round(targetDelta * 1400));
  if ((realm.treasury || 0) < cost) {
    return {
      success: false,
      message: `Insufficient Crown Fisc: recoinage requires ${cost}g.`,
      newPurity: curPurity,
      costPaid: 0,
    };
  }
  const newPurity = Math.min(1.0, Math.round((curPurity + targetDelta) * 100) / 100);
  realm.treasury = Math.round(((realm.treasury || 0) - cost) * 10) / 10;
  economy.realmCoinPurity[realmId] = newPurity;
  if (economy.realmCurrencies?.[realmId]) {
    economy.realmCurrencies[realmId].coinPurity = newPurity;
  }
  recordRealmBudgetExtra(realm, world, 'administrationAndJustice', cost);
  recordRealmJournalEntry(realm, world, {
    statementScope: 'Operating',
    debitAccount: 'Royal Mint Recoinage Expense',
    creditAccount: 'Crown Fisc Cash Vault',
    amount: cost,
    memo: `Restored coinage purity to ${(newPurity * 100).toFixed(0)}% fineness`,
    counterparty: 'Royal Mint',
  });
  return {
    success: true,
    message: `CURRENCY RECOINED: Restored coin fineness to ${(newPurity * 100).toFixed(0)}% (-${cost}g).`,
    newPurity,
    costPaid: cost,
  };
}

// ============================================
// 7. DEFINED CURRENCIES & FINITE MONEY SUPPLY
// ============================================

export function createDefaultRealmCurrencies(world: WorldState): Record<string, RealmCurrency> {
  const result: Record<string, RealmCurrency> = {};
  const currencyTemplates = [
    { name: 'Imperial Golden Crown', symbol: '👑', standard: 'Gold' as const },
    { name: 'Royal Silver Florin', symbol: '⚜️', standard: 'Silver' as const },
    { name: 'Lion Ducat', symbol: '🦁', standard: 'Gold' as const },
    { name: 'Sterling Groat', symbol: '🪙', standard: 'Silver' as const },
    { name: 'Dragon Guilder', symbol: '🐉', standard: 'Bimetallic' as const },
    { name: 'Gilded Thaler', symbol: '✦', standard: 'Gold' as const },
  ];

  const realms = world.realms || [];
  for (let i = 0; i < realms.length; i++) {
    const realm = realms[i];
    const tmpl = currencyTemplates[i % currencyTemplates.length];
    const ruler = world.characters?.find((c) => c.id === realm.rulerId);
    
    // DYNAMIC LINK: The Vault Reserves are the ruler's actual treasury bullion!
    const vault = Math.max(250, Math.round(ruler?.treasury || 4800));
    
    // Circulating supply in peasant/merchant hands scales with county count and dev
    const numCounties = realm.countyIds?.length || 4;
    const circulating = Math.round(numCounties * 1800 + vault * 2.5);
    const totalMinted = vault + circulating;
    
    const purity = world.economy?.realmCoinPurity?.[realm.id] ?? 1.0;

    result[realm.id] = {
      realmId: realm.id,
      currencyName: `${realm.name} ${tmpl.name.split(' ').slice(1).join(' ')}`,
      symbol: tmpl.symbol,
      standard: tmpl.standard,
      totalMintedSupply: totalMinted,
      circulatingSupply: circulating,
      vaultReserves: vault,
      coinPurity: purity,
      velocity: 1.85,
      inflationRate: Math.round(((1.0 / purity) - 1.0) * 100 * 10) / 10 + 2.1,
      seigniorageMonthly: Math.round(numCounties * 0.45 * 10) / 10,
    };
  }
  return result;
}
export function getRealmCurrency(realmId: string, world: WorldState): RealmCurrency {
  const economy = ensureEconomy(world);
  if (!economy.realmCurrencies) {
    economy.realmCurrencies = createDefaultRealmCurrencies(world);
  }
  if (!economy.realmCurrencies[realmId]) {
    const realm = world.realms?.find(r => r.id === realmId);
    const realmName = realm?.name || 'Sovereign Realm';
    const ruler = realm?.rulerId ? world.characters?.find((c) => c.id === realm.rulerId) : undefined;
    const vault = Math.max(20, Math.round(ruler?.treasury || 350));
    const circulating = Math.round(vault * 3.5 + 1200);

    economy.realmCurrencies[realmId] = {
      realmId,
      currencyName: `${realmName} Royal Crown`,
      symbol: '👑',
      standard: 'Gold',
      totalMintedSupply: vault + circulating,
      circulatingSupply: circulating,
      vaultReserves: vault,
      coinPurity: economy.realmCoinPurity?.[realmId] ?? 1.0,
      velocity: 1.8,
      inflationRate: 2.2,
      seigniorageMonthly: 2.5,
    };
  }
  return economy.realmCurrencies[realmId];
}

// ============================================
// 8. HISTORICAL BARTERING & PHYSICAL COMMODITY EXCHANGE
// ============================================

export function calculateBarterRatio(
  goodA: CommodityType,
  goodB: CommodityType,
  market?: BurgMarket
): { ratio: number; explanation: string } {
  const metaA = COMMODITIES[goodA];
  const metaB = COMMODITIES[goodB];
  const priceA = market?.markets[goodA]?.currentPrice || metaA?.basePrice || 10;
  const priceB = market?.markets[goodB]?.currentPrice || metaB?.basePrice || 10;

  // Durability premium: Imperishable goods command a slight barter premium over perishable goods
  const durabilityScoreA = metaA?.durability === 'Imperishable' ? 1.0 : metaA?.durability === 'Semi-durable' ? 0.92 : 0.82;
  const durabilityScoreB = metaB?.durability === 'Imperishable' ? 1.0 : metaB?.durability === 'Semi-durable' ? 0.92 : 0.82;
  const durabilityFactor = durabilityScoreB / durabilityScoreA;

  // How many units of Good A are needed to trade for 1 unit of Good B
  const rawRatio = (priceB / priceA) * durabilityFactor;
  const ratio = Math.round(rawRatio * 100) / 100;

  return {
    ratio,
    explanation: `${ratio} ${goodA} (${metaA?.durability || 'Semi-durable'}) for 1 ${goodB} (${metaB?.durability || 'Semi-durable'})`,
  };
}

export function calculateBurgBarterShare(burg: Burg, world: WorldState): number {
  const baseShare =
    burg.type === 'Farming Village' || burg.type === 'Mountain Hamlet' ? 0.72 :
    burg.type === 'Border Fortress' || burg.type === 'Ancient Sanctuary' ? 0.58 :
    burg.type === 'Market Town' || burg.type === 'Fishing Port' ? 0.44 :
    burg.type === 'Trade Port' ? 0.24 :
    burg.type === 'Capital Citadel' ? 0.18 : 0.12;

  // Currency debasement & hoarding coin shortage effect: when coins are debased or scarce, citizens revert to barter!
  const economy = ensureEconomy(world);
  const coinPurity = economy.realmCoinPurity?.[burg.stateId] ?? 1.0;
  const ledgerDampen = hasBurgTech(burg, 'double_entry_ledgers') ? 0.80 : 1.0;
  const debasementBarterSurge = Math.max(0, (1.0 - coinPurity) * 0.60) * ledgerDampen;
  const cofferCash = burg.treasury ?? 30;
  const coinShortageBarterSurge = (cofferCash < 20 ? ((20 - cofferCash) / 20) * 0.25 : 0) * ledgerDampen;

  return Math.min(0.95, Math.round((baseShare + debasementBarterSurge + coinShortageBarterSurge) * 100) / 100);
}

export function getBurgBarterTransactions(burg: Burg, world: WorldState): BarterTransaction[] {
  const market = world.economy?.burgMarkets?.[burg.id];

  const barterPairs: [CommodityType, CommodityType, string][] = [
    ['Grain', 'Iron', 'Agrarian smallfolk barter grain for smithing plows & sickle blades'],
    ['Timber', 'Dried Fish', 'Foresters trade seasoned timbers for salt-cured maritime protein'],
    ['Wool', 'Salt', 'Shepherds exchange raw fleeces for brine to cure and preserve meats'],
    ['Clay & Pottery', 'Olive Oil', 'Potters trade amphora storage vessels for pressed winter lamp oil'],
    ['Linen & Flax', 'Crossbow Bolts', 'Weavers trade spun flax cloth to citadel garrison for fletched bolts'],
    ['Tanned Leather', 'Ale & Beer', 'Cobblers barter cowhide boot leather at the town tavern fair'],
    ['Coal', 'Cheese', 'Highland colliers trade fuel lump coal for highland cheese wheels'],
    ['Herbs', 'Honey', 'Village herbalists trade mountain remedies for winter comb honey'],
  ];

  return barterPairs.slice(0, 4).map(([goodA, goodB, reason], idx) => {
    const { ratio } = calculateBarterRatio(goodA, goodB, market);
    const amountB = idx % 2 === 0 ? 2 : 1;
    const amountA = Math.max(1, Math.round(ratio * amountB * 10) / 10);
    const metaB = COMMODITIES[goodB];
    const estGold = Math.round((metaB?.basePrice || 15) * amountB);

    return {
      id: `barter_${burg.id}_${idx}`,
      burgId: burg.id,
      offeredGood: goodA,
      offeredAmount: amountA,
      demandedGood: goodB,
      demandedAmount: amountB,
      exchangeRatio: ratio,
      estimatedGoldValue: estGold,
      reason,
    };
  });
}

// ============================================================================
// 9. POPULATION STRATA, REAL WAGES & LIVING STANDARDS SIMULATION
// ============================================================================

export function updateSocioeconomicStrata(
  burg: Burg,
  bMarket: BurgMarket,
  world: WorldState,
  precomputedHasPlague?: boolean
): void {
  const totalPop = burg.population || 2500;
  const dev = burg.developmentLevel || 30;

  // 1. Demographics breakdown based on settlement classification
  const ratios: Record<SocialStratum, number> =
    burg.type === 'Farming Village'
      ? { Peasants: 0.85, Artisans: 0.08, Merchants: 0.03, Clergy: 0.03, Nobility: 0.01 }
      : burg.type === 'Trade Port' || burg.type === 'Fishing Port'
      ? { Peasants: 0.48, Artisans: 0.22, Merchants: 0.20, Clergy: 0.06, Nobility: 0.04 }
      : burg.type === 'Capital Citadel'
      ? { Peasants: 0.36, Artisans: 0.28, Merchants: 0.16, Clergy: 0.10, Nobility: 0.10 }
      : burg.type === 'Border Fortress' || burg.type === 'Mountain Hamlet'
      ? { Peasants: 0.52, Artisans: 0.24, Merchants: 0.06, Clergy: 0.06, Nobility: 0.12 }
      : /* Market Town / Royal Metropolis */
        { Peasants: 0.55, Artisans: 0.25, Merchants: 0.12, Clergy: 0.05, Nobility: 0.03 };

  // 2. Pricing lookups for living baskets
  const getPrice = (comm: CommodityType, fallback: number) =>
    bMarket.markets[comm]?.currentPrice || fallback;

  const grainPrice = getPrice('Grain', 10);
  const saltPrice = getPrice('Salt', 22);
  const alePrice = getPrice('Ale & Beer', 14);
  const timberPrice = getPrice('Timber', 14);
  const coalPrice = getPrice('Coal', 15);
  const woolPrice = getPrice('Wool', 20);
  const leatherPrice = getPrice('Tanned Leather', 24);
  const clothPrice = getPrice('Fine Woolen Cloth', 44);
  const winePrice = getPrice('Wine', 32);
  const silkPrice = getPrice('Silk', 90);
  const toolsPrice = getPrice('Tools & Ironware', 26);
  const medPrice = getPrice('Apothecary Remedies', 38);

  const isWinter = world.currentSeason === 'Winter';
  const hasPlague = precomputedHasPlague !== undefined
    ? precomputedHasPlague
    : (world.epidemics || []).some((e) => e.infectedProvinceIds.includes(burg.countyId));
  const winterFuelCost = isWinter ? timberPrice * 0.14 + coalPrice * 0.12 : 0;
  const plagueMedCost = hasPlague ? medPrice * 0.18 : 0;

  // 3. Basket costs per class (with Winter Fuel & Plague Meds)
  const peasantBasketCost =
    grainPrice * 0.4 +
    saltPrice * 0.05 +
    alePrice * 0.15 +
    timberPrice * 0.15 +
    woolPrice * 0.1 +
    winterFuelCost +
    plagueMedCost * 0.7;
  const artisanBasketCost =
    grainPrice * 0.3 +
    alePrice * 0.2 +
    leatherPrice * 0.15 +
    timberPrice * 0.15 +
    clothPrice * 0.1 +
    toolsPrice * 0.08 +
    winterFuelCost +
    plagueMedCost;
  const merchantBasketCost =
    grainPrice * 0.2 +
    winePrice * 0.25 +
    clothPrice * 0.2 +
    silkPrice * 0.1 +
    timberPrice * 0.15 +
    winterFuelCost * 0.8 +
    plagueMedCost;
  const clergyBasketCost =
    grainPrice * 0.25 +
    Math.min(winePrice, 44) * 0.22 +
    Math.min(saltPrice, 32) * 0.1 +
    Math.min(timberPrice, 22) * 0.18 +
    winterFuelCost * 0.5 +
    plagueMedCost * 0.85;
  // Elite households substitute imported status luxuries when spot prices spike instead of starving into rebellion
  const nobilityBasketCost =
    Math.min(winePrice, 48) * 0.28 +
    Math.min(silkPrice, 120) * 0.16 +
    Math.min(clothPrice, 60) * 0.16 +
    Math.min(getPrice('Crossbow Bolts', 38), 54) * 0.06 +
    Math.min(getPrice('Jewelry & Regalia', 110), 145) * 0.05 +
    Math.min(getPrice('Tapestries', 95), 125) * 0.04 +
    Math.min(getPrice('Fine Saffron', 120), 155) * 0.025 +
    Math.min(getPrice('Distilled Spirits', 52), 72) * 0.05 +
    Math.min(getPrice('Pearls', 105), 135) * 0.025 +
    plagueMedCost * 0.75;

  // Coin shortage / hoarding dampens real local wages when town coffers run dry
  const cofferLiquidity = Math.min(1.12, Math.max(0.65, (bMarket.treasury ?? burg.treasury ?? 40) / 30));
  const localStimulus = burg.economicLedger?.localWageInjection || 0;
  const isFamine = burg.foodSecurity === 'FAMINE' || Boolean(burg.isStarving);
  const isRationed = !isFamine && burg.foodSecurity === 'RATIONED';
  const scarcityIncomeMult = isFamine ? 0.58 : isRationed ? 0.80 : 1.0;
  const devastationPenalty = Math.max(0.55, 1 - (burg.devastation || 0) * 0.008);
  const realWageMult = scarcityIncomeMult * devastationPenalty;
  // Anchor wage baseline so soaring famine grain prices cannot inflate peasant/artisan wages during scarcity
  const wageGrainAnchor = Math.min(grainPrice, 14);

  // 4. Incomes earned from real productivity + closed-circuit local wage stimulus
  const baseAgriWage =
    (Math.max(4.0, (wageGrainAnchor * 0.55 + Math.min(alePrice, 22) * 0.22 + Math.min(timberPrice, 22) * 0.12) * (0.75 + dev / 45) * cofferLiquidity) +
      localStimulus * 0.03) *
    realWageMult;
  const baseArtisanWage =
    (Math.max(5.5, (Math.min(clothPrice, 55) * 0.15 + Math.min(leatherPrice, 34) * 0.14 + Math.min(timberPrice, 22) * 0.12) * (0.75 + dev / 40) * cofferLiquidity) +
      localStimulus * 0.06) *
    realWageMult;

  // Normalize commerce & estate rents by sublinear scale so Trade Ports & Royal Metropolises prosper over villages
  const popUnits = Math.max(1.5, Math.pow(Math.max(1000, totalPop) / 1000, 0.75));
  const isMajorTradeHub = burg.type === 'Trade Port' || burg.type === 'Royal Metropolis' || burg.type === 'Capital Citadel';
  const merchantTradeBonus = isMajorTradeHub ? 1.15 : burg.type === 'Market Town' || burg.type === 'Fishing Port' ? 1.04 : 0.92;
  const baseMerchantIncome =
    Math.max(
      14.0,
      ((bMarket.totalMarketVolume / popUnits) * 0.032 + dev * 0.14) * merchantTradeBonus * cofferLiquidity
    ) *
    (isFamine ? 0.68 : isRationed ? 0.86 : 1.0) *
    devastationPenalty;

  // Clergy revenue: ecclesiastical tithes on agrarian/artisan output, market stipends & abbey/glebe endowments
  const isEcclesCenter = burg.type === 'Capital Citadel' || burg.type === 'Royal Metropolis' || burg.type === 'Ancient Sanctuary';
  const clergyEndowment = isEcclesCenter ? 2.8 : burg.type === 'Market Town' || burg.type === 'Trade Port' ? 1.8 : 1.0;
  const baseClergyIncome =
    Math.max(
      9.0,
      (baseAgriWage * 0.48 + baseArtisanWage * 0.24 + baseMerchantIncome * 0.08 + dev * 0.05 + clergyEndowment) *
        (isFamine ? 0.72 : isRationed ? 0.88 : 1.0) *
        Math.max(0.65, 1 - (burg.devastation || 0) * 0.006)
    );

  // Nobility revenue: manorial estate rents, feudal demesne dues, market tolls & court stipends
  const ledgerRev = burg.economicLedger?.totalRevenue || Math.max(40, dev * 2.2);
  const nobleScaleBonus =
    burg.type === 'Capital Citadel' || burg.type === 'Royal Metropolis'
      ? 1.18
      : burg.type === 'Border Fortress' || burg.type === 'Trade Port'
      ? 1.08
      : 1.0;
  const manorRentPerNobleHouse = (ledgerRev / popUnits) * 0.42;
  const baseNobilityIncome =
    Math.max(
      28.0,
      (manorRentPerNobleHouse + baseMerchantIncome * 0.34 + baseAgriWage * 1.15 + dev * 0.36) *
        nobleScaleBonus *
        Math.min(1.08, Math.max(0.78, cofferLiquidity)) *
        (isFamine ? 0.64 : isRationed ? 0.86 : 1.0) *
        devastationPenalty
    );

  const strataData: Record<SocialStratum, PopulationStratumData> = {
    Peasants: createStratum('Peasants', Math.round(totalPop * ratios.Peasants), baseAgriWage, peasantBasketCost, burg),
    Artisans: createStratum('Artisans', Math.round(totalPop * ratios.Artisans), baseArtisanWage, artisanBasketCost, burg),
    Merchants: createStratum('Merchants', Math.round(totalPop * ratios.Merchants), baseMerchantIncome, merchantBasketCost, burg),
    Clergy: createStratum('Clergy', Math.round(totalPop * ratios.Clergy), baseClergyIncome, clergyBasketCost, burg),
    Nobility: createStratum('Nobility', Math.round(totalPop * ratios.Nobility), baseNobilityIncome, nobilityBasketCost, burg),
  };

  burg.strata = strataData;

  let weightedSoL =
    (strataData.Peasants.standardOfLiving * strataData.Peasants.count +
      strataData.Artisans.standardOfLiving * strataData.Artisans.count +
      strataData.Merchants.standardOfLiving * strataData.Merchants.count +
      strataData.Clergy.standardOfLiving * strataData.Clergy.count +
      strataData.Nobility.standardOfLiving * strataData.Nobility.count) /
    totalPop;

  if (isFamine) {
    weightedSoL = Math.min(weightedSoL, 0.76);
  } else if (isRationed) {
    weightedSoL = Math.min(weightedSoL, 1.12);
  }

  burg.standardOfLiving = Math.round(Math.max(0.32, Math.min(2.25, weightedSoL)) * 100) / 100;

  const smallfolkTotal = Math.max(1, strataData.Peasants.count + strataData.Artisans.count + strataData.Merchants.count);
  const weightedUnrest =
    (strataData.Peasants.unrest * strataData.Peasants.count +
      strataData.Artisans.unrest * strataData.Artisans.count +
      strataData.Merchants.unrest * strataData.Merchants.count) /
    smallfolkTotal;

  burg.unrest = Math.max(burg.unrestFloor || 0, Math.round(weightedUnrest));

  // COMPOUND BREAD RIOT TRIGGER (requires genuine grain inflation, low SoL, and clear riot cooldown)
  const grainPriceIsFamine = isFamineGrainPrice(grainPrice);
  const isAcuteHardship =
    (burg.foodSecurity === 'FAMINE' && Boolean(burg.isStarving) && (burg.starvingMonths || 0) >= 3) ||
    strataData.Peasants.standardOfLiving < 0.70;
  const granaryStock = world.economy?.burgMarkets?.[burg.id]?.markets?.['Grain']?.stockpile ?? 0;
  const hasGranaryTarget = granaryStock > 0 || (burg.population || 0) >= 1200;
  const riotCooldownClear = (burg.riotCooldownMonths || 0) <= 0;

  if (
    riotCooldownClear &&
    strataData.Peasants.unrest >= 78 &&
    grainPriceIsFamine &&
    isAcuteHardship &&
    hasGranaryTarget &&
    worldRand(world, 'peasant_unrest', burg.id, 'bread_riot_roll') < 0.20
  ) {
    burg.developmentLevel = Math.max(5, (burg.developmentLevel || 30) - 2);
    burg.riotCooldownMonths = 24;
    burg.starvingMonths = 0;
    const armedRioters = Math.max(
      45,
      Math.min(
        2800,
        Math.round(
          strataData.Peasants.count *
            (0.04 + worldRand(world, 'peasant_unrest', burg.id, 'bread_riot_size') * 0.04)
        )
      )
    );
    if (!world.history) world.history = [];
    const riotCause = grainPriceIsFamine
      ? `soaring grain costs (${grainPrice.toFixed(1)}g)`
      : `empty granaries after ${burg.starvingMonths || 0} months of scarcity`;

    pushHistoricalEvent(world, {
      id: generateUniqueId('hist_unrest_riot'),
      year: world.currentYear,
      title: `Bread Riot: Smallfolk Uprising in ${burg.name}`,
      category: 'Great Cataclysm',
      description: `Spurred by ${riotCause} and a collapsing standard of living (SoL: ${strataData.Peasants.standardOfLiving.toFixed(2)}), ~${armedRioters.toLocaleString()} armed smallfolk took up scythes and ransacked municipal granaries!`,
      realmId: burg.stateId,
      primaryActorId: burg.ownerId,
    });
  } else if (
    riotCooldownClear &&
    strataData.Peasants.unrest >= 85 &&
    !isAcuteHardship &&
    worldRand(world, 'peasant_unrest', burg.id, 'tax_protest_roll') < 0.06
  ) {
    // Non-famine civic unrest reflects taxes, conscription, or local misrule — never fake famine prose
    burg.riotCooldownMonths = 18;
    const protesters = Math.max(
      35,
      Math.min(
        1800,
        Math.round(
          strataData.Peasants.count *
            (0.03 + worldRand(world, 'peasant_unrest', burg.id, 'tax_protest_size') * 0.03)
        )
      )
    );
    if (!world.history) world.history = [];
    pushHistoricalEvent(world, {
      id: generateUniqueId('hist_tax_protest'),
      year: world.currentYear,
      title: `Tax & Toll Protest in ${burg.name}`,
      category: 'Dynastic Drama',
      description: `Angered by heavy dues and local grievances (Unrest ${Math.round(strataData.Peasants.unrest)}%, SoL ${strataData.Peasants.standardOfLiving.toFixed(2)}), roughly ${protesters.toLocaleString()} townsfolk and villagers gathered outside the bailiff's hall demanding relief.`,
      realmId: burg.stateId,
      primaryActorId: burg.ownerId,
    });
  }
}

function createStratum(
  stratum: SocialStratum,
  count: number,
  income: number,
  livingCost: number,
  burg: Burg
): PopulationStratumData {
  const safeIncome = Number.isFinite(income) ? income : 0;
  const safeCost = Number.isFinite(livingCost) && livingCost > 0.5 ? livingCost : 1;
  const rawSol = safeIncome / safeCost;
  let compressedSol = rawSol <= 1.65 ? rawSol : 1.65 + (rawSol - 1.65) * 0.35;
  const isFamine = burg.foodSecurity === 'FAMINE' || Boolean(burg.isStarving);
  const isRationed = !isFamine && burg.foodSecurity === 'RATIONED';
  if (isFamine) {
    // Continuous famine severity curve eliminates the identical 0.62 SoL cluster across rioting burgs
    const reserveRatio = Math.max(0, Math.min(1, (burg.monthsOfFoodReserves ?? 0.35) / 1.5));
    const devDrag = Math.min(0.18, (burg.devastation || 0) * 0.0022);
    const wageFactor = Math.max(0, Math.min(0.14, (rawSol - 0.35) * 0.14));
    const baseCap =
      stratum === 'Peasants'
        ? 0.44 + reserveRatio * 0.22 + wageFactor - devDrag
        : stratum === 'Artisans'
        ? 0.54 + reserveRatio * 0.22 + wageFactor - devDrag * 0.85
        : stratum === 'Nobility'
        ? 0.88 + reserveRatio * 0.24 + wageFactor * 0.6 - devDrag * 0.5
        : 0.68 + reserveRatio * 0.22 + wageFactor * 0.8 - devDrag * 0.7;
    const cap = Math.max(0.30, Math.min(stratum === 'Nobility' ? 1.18 : 0.92, baseCap));
    compressedSol = Math.min(compressedSol, cap);
  } else if (isRationed) {
    // Continuous reserve-proportional dampening eliminates identical 0.97 SoL clustering across capitals
    const reserveRatio = Math.max(0, Math.min(1, ((burg.monthsOfFoodReserves ?? 2.0) - 1.0) / 2.0));
    const cap =
      stratum === 'Peasants'
        ? 0.76 + reserveRatio * 0.24
        : stratum === 'Artisans'
        ? 0.88 + reserveRatio * 0.24
        : stratum === 'Nobility'
        ? 1.25 + reserveRatio * 0.32
        : 1.00 + reserveRatio * 0.25;
    compressedSol = Math.min(compressedSol, cap);
  }
  const sol = Math.round(Math.max(0.28, Math.min(2.45, compressedSol)) * 100) / 100;

  let sentiment: StratumSentiment = 'Content';
  let unrestDelta = 0;

  if (sol >= 1.35) {
    sentiment = 'Thriving';
    unrestDelta = -12;
  } else if (sol >= 1.0) {
    sentiment = 'Content';
    unrestDelta = -9;
  } else if (sol >= 0.85) {
    sentiment = 'Content';
    unrestDelta = -6;
  } else if (sol >= 0.68) {
    sentiment = 'Struggling';
    unrestDelta = +2;
  } else {
    sentiment = 'Rebellious';
    unrestDelta = +5;
  }

  const existingUnrest = burg.strata?.[stratum]?.unrest ?? 10;
  const unrest = Math.max(0, Math.min(100, existingUnrest + unrestDelta));

  return {
    stratum,
    count,
    averageIncome: Math.round(income * 10) / 10,
    livingCost: Math.round(livingCost * 10) / 10,
    standardOfLiving: sol,
    unrest,
    sentiment,
  };
}