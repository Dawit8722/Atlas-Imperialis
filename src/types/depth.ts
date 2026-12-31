// src/types/depth.ts
// Pure type-only interfaces for Blueprint II / 9.0 depth systems (zero runtime imports).

export type DepthFlagMode = 'OFF' | 'SHADOW' | 'LIVE';

export type DepthModuleKey =
  | 'disposition_engine'
  | 'psycho_environment'
  | 'causal_graph'
  | 'institutional_memory'
  | 'consequence_density'
  | 'affordance_generator'
  | 'narrative_editor'
  | 'population_conservation'
  | 'ai_deliberation'
  | 'ai_theory_of_mind'
  | 'epidemic_sir'
  | 'culture_ethnogenesis'
  | 'religion_schism_cascade'
  | 'tech_diffusion_curve'
  | 'climate_markov_chains'
  | 'market_price_elasticity';

export type DepthFlags = Partial<Record<DepthModuleKey, DepthFlagMode>>;

export interface ShadowDisagreementRecord {
  module: DepthModuleKey;
  tick: number;
  year: number;
  entityId: string;
  seam: string;
  baseline: number;
  proposed: number;
  delta: number;
  note?: string;
}

export type ShadowDisagreementEntry = ShadowDisagreementRecord;

export type CausalTag =
  | 'scarcity'
  | 'coercion'
  | 'contagion'
  | 'obligation'
  | 'reputation'
  | 'kinship'
  | 'extraction'
  | 'information'
  | 'legitimacy'
  | 'faith'
  | 'succession'
  | 'diplomacy'
  | 'governance'
  | 'maritime'
  | 'dynasty';

export interface CausalEdgeRecord {
  key: string;
  causeEventId: string;
  effectEventId: string;
  weight: number;
  tag: CausalTag;
  lagMonths: number;
  tick: number;
  year: number;
  actorIds?: string[];
}

export type DispositionAxisKey =
  | 'sensory_gain'
  | 'threat_bias'
  | 'reward_drive'
  | 'recovery_rate'
  | 'pain_tolerance'
  | 'illness_load';

export type RegulationStrategy = 'suppress' | 'reappraise' | 'ruminate' | 'act_out';

export type DispositionVector = Record<DispositionAxisKey, number>;

export interface RegulationBanditState {
  counts: Record<RegulationStrategy, number>;
  avgPayoff: Record<RegulationStrategy, number>;
}

export interface BehaviorHistogram {
  aggressive: number;
  conciliatory: number;
  extractive: number;
  cautious: number;
  pious: number;
}

export interface CharacterDispositionState {
  constitution: DispositionVector;
  development: DispositionVector;
  bandit: RegulationBanditState;
  publicBehavior: BehaviorHistogram;
  privateBehavior: BehaviorHistogram;
  personaGap: number;
  lastUpdatedTick: number;
}

export type UnrestChannel =
  | 'subsistence'
  | 'extraction'
  | 'dignity'
  | 'autonomy'
  | 'fairness';

export type UnrestChannelVector = Record<UnrestChannel, number>;

export interface RealmPersonaEMA {
  litigiousness: number;
  mercy: number;
  centralization: number;
  mercantile: number;
  martial: number;
}

export interface PrecedentEntry {
  key: string;
  count: number;
  avgSeverity: number;
  mercifulShare: number;
  lastYear: number;
}

export interface RealmInstitutionalMemory {
  realmId: string;
  persona: RealmPersonaEMA;
  precedents: Record<string, PrecedentEntry>;
  lastUpdatedYear: number;
}

export interface FactionProgram {
  factionId: string;
  channel: UnrestChannel;
  targetDomain: 'taxPolicy' | 'authority' | 'justice' | 'trade';
  desiredDirection: -1 | 1;
  urgency: number;
  computedYear: number;
}

export interface SettlementLaborAndNeedState {
  realWageRatio: number;
  guildHHI: number;
  channels: UnrestChannelVector;
  dominantChannel: UnrestChannel;
  compositeUnrest: number;
  lastUpdatedTick: number;
}

export interface RippleObligation {
  id: string;
  sourceEventId: string;
  targetBurgId?: string;
  targetRealmId?: string;
  tag: CausalTag;
  channel: UnrestChannel;
  delta: number;
  delayMonths: number;
  dueTick: number;
  applied: boolean;
}

export type LedgerSeverity = 'minor' | 'notable' | 'major' | 'landmark';

export interface CanonicalLedgerEntry {
  readonly seq: number;
  readonly id: string;
  readonly year: number;
  readonly month: number;
  readonly category: string;
  readonly title: string;
  readonly description: string;
  readonly primaryActorId?: string;
  readonly secondaryActorId?: string;
  readonly realmId?: string;
  readonly tags: readonly string[];
  readonly chainId?: string;
  readonly causeEventId?: string;
  readonly rootCauseTag?: CausalTag;
  readonly sourceSystem: string;
  readonly severity: LedgerSeverity;
  readonly warRecord?: unknown;
  readonly meta?: Readonly<Record<string, unknown>>;
  readonly immutable: true;
}

export interface LedgerQueryFilter {
  tags?: readonly string[];
  allTags?: readonly string[];
  excludeTags?: readonly string[];
  chainId?: string;
  causeEventId?: string;
  realmId?: string;
  actorId?: string;
  category?: string;
  minYear?: number;
  maxYear?: number;
  minSeverity?: LedgerSeverity;
  searchText?: string;
  limit?: number;
}

export interface LedgerIntegrityReport {
  valid: boolean;
  entryCount: number;
  monotonicSeqOk: boolean;
  uniqueIdsOk: boolean;
  frozenOk: boolean;
  tagsCompleteOk: boolean;
  issues: string[];
}
