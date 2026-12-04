import type { Burg, Character, Realm, WorldState } from '../../types/world';

export interface PluginSettingAction {
  id: string;
  label: string;
  description: string;
  currentValueLabel: string;
  tone?: 'neutral' | 'amber' | 'rose' | 'emerald';
  execute: (world: WorldState, realm: Realm) => string;
}

export interface PluginUiCardRow {
  label: string;
  value: string;
  tone?: 'neutral' | 'good' | 'warn' | 'bad';
  detail?: string;
}

export interface PluginEventOption {
  label: string;
  flavor?: string;
  moralTag?: 'pious' | 'pragmatic' | 'indulgent' | 'ruthless';
  goldCost?: number;
  traitRelief?: string[];
  traitConflicts?: string[];
  traitRequirements?: string[];
  diceStatName?: string;
  diceDc?: number;
  consequencesSummary?: string[];
  onSelect: (world: WorldState, char: Character, rollOutcome?: 'critical_success' | 'success' | 'partial' | 'failure' | 'critical_failure') => string;
}

export interface PluginEventCard {
  id: string;
  title: string;
  category: 'Intrigue' | 'Stewardship' | 'Romance' | 'Faith' | 'Diplomacy' | 'Mental Break' | 'Dynasty';
  illustration?: string;
  body: string;
  weight?: number;
  minStress?: number;
  options: PluginEventOption[];
}

export interface PluginCouncilProposal {
  id: string;
  title: string;
  summary: string;
  favoredTraits: string[];
  opposedTraits: string[];
  onEnact: (world: WorldState, realm: Realm) => string;
}

export interface OptionalWorldPlugin {
  readonly id: string;
  readonly displayName: string;
  readonly description: string;
  readonly defaultEnabled: boolean;
  readonly requiresAdultConfirmation?: boolean;
  readonly adultConfirmationText?: string;

  onMonthlyRealmTick?: (world: WorldState, realm: Realm) => void;
  onMonthlyBurgTick?: (world: WorldState, burg: Burg) => void;
  onMonthlyCharacterTick?: (world: WorldState, char: Character) => void;

  getRealmActions?: (world: WorldState, realm: Realm) => PluginSettingAction[];
  getBurgUiRows?: (world: WorldState, burg: Burg) => PluginUiCardRow[];
  getDynamicEvents?: (world: WorldState, char: Character) => PluginEventCard[];
  getCouncilProposals?: (world: WorldState, realm: Realm) => PluginCouncilProposal[];
}
