// src/engine/control/playerAffordanceRegistry.ts
// §4: Player Actions Rail registry modeled on affordanceGenerator.ts shape.
// Separates player-actionable verbs, gates, and live dryRun previews from AI opportunity scoring.

import type { WorldState } from '../../types/world';
import { dryRunCommand, type GateRequirement, type PlayerCommandAction, type PreviewDelta } from './commandBus';
import { VERB_INVARIANTS, type InvariantId } from './invariantRegistry';
import { EXPANDED_VERB_LIST } from './expandedVerbs';

export type AffordanceScope = 'realm' | 'character' | 'burg' | 'war' | 'world';

export interface PlayerAffordanceEntry {
  id: string;
  verb: string;
  domain: 'fiscal' | 'court' | 'justice' | 'war' | 'diplomacy' | 'world';
  scope: AffordanceScope;
  label: string;
  description: string;
  invariants: InvariantId[];
  buildAction?: (world: WorldState, entityId: string) => PlayerCommandAction | null;
}

export interface EvaluatedAffordance {
  id: string;
  verb: string;
  domain: PlayerAffordanceEntry['domain'];
  label: string;
  description: string;
  ok: boolean;
  gates: GateRequirement[];
  previews: PreviewDelta[];
  summary: string;
  action: PlayerCommandAction;
}

const REGISTRY: PlayerAffordanceEntry[] = [
  {
    id: 'rail_royal_assizes',
    verb: 'issue_royal_assizes',
    domain: 'fiscal',
    scope: 'realm',
    label: 'Convene Royal Assizes',
    description: 'Dispatch royal judges across all holdings to lower unrest and bolster prestige.',
    invariants: VERB_INVARIANTS.issue_royal_assizes,
    buildAction: (_world, entityId) => ({
      verb: 'issue_royal_assizes',
      realmId: entityId,
    }),
  },
  {
    id: 'rail_tax_low',
    verb: 'adjust_tax_policy',
    domain: 'fiscal',
    scope: 'realm',
    label: 'Lower Taxes (Low)',
    description: 'Ease royal extraction to relieve burgher and peasant unrest.',
    invariants: VERB_INVARIANTS.adjust_tax_policy,
    buildAction: (_world, entityId) => ({
      verb: 'adjust_tax_policy',
      realmId: entityId,
      taxPolicy: 'Low',
    }),
  },
  {
    id: 'rail_tax_normal',
    verb: 'adjust_tax_policy',
    domain: 'fiscal',
    scope: 'realm',
    label: 'Standard Taxes (Normal)',
    description: 'Restore balanced royal taxation across the realm.',
    invariants: VERB_INVARIANTS.adjust_tax_policy,
    buildAction: (_world, entityId) => ({
      verb: 'adjust_tax_policy',
      realmId: entityId,
      taxPolicy: 'Normal',
    }),
  },
  {
    id: 'rail_tax_high',
    verb: 'adjust_tax_policy',
    domain: 'fiscal',
    scope: 'realm',
    label: 'Raise Taxes (High)',
    description: 'Extract heavier Crown duties at the cost of heightened unrest.',
    invariants: VERB_INVARIANTS.adjust_tax_policy,
    buildAction: (_world, entityId) => ({
      verb: 'adjust_tax_policy',
      realmId: entityId,
      taxPolicy: 'High',
    }),
  },
  {
    id: 'rail_estate_charter',
    verb: 'grant_estate_charter',
    domain: 'fiscal',
    scope: 'realm',
    label: 'Grant Market Charter',
    description: 'Endow the most restive holding with royal charter rights to spur development and cut unrest.',
    invariants: VERB_INVARIANTS.grant_estate_charter,
    buildAction: (_world, entityId) => ({
      verb: 'grant_estate_charter',
      realmId: entityId,
    }),
  },
  {
    id: 'rail_levy_aid',
    verb: 'levy_extraordinary_aid',
    domain: 'fiscal',
    scope: 'realm',
    label: 'Levy Extraordinary Aid',
    description: 'Collect emergency feudal aid from holdings in exchange for unrest and prestige.',
    invariants: VERB_INVARIANTS.levy_extraordinary_aid,
    buildAction: (_world, entityId) => ({
      verb: 'levy_extraordinary_aid',
      realmId: entityId,
    }),
  },
  {
    id: 'rail_service_debt',
    verb: 'service_domestic_debt',
    domain: 'fiscal',
    scope: 'realm',
    label: 'Redeem Crown Bonds',
    description: 'Retire domestic debt principal directly as a balance-sheet transfer (not P&L).',
    invariants: VERB_INVARIANTS.service_domestic_debt,
    buildAction: (_world, entityId) => ({
      verb: 'service_domestic_debt',
      realmId: entityId,
    }),
  },
  {
    id: 'rail_recoin_currency',
    verb: 'recoin_crown_currency',
    domain: 'fiscal',
    scope: 'realm',
    label: 'Recoin Crown Currency',
    description: 'Restore debased coinage fineness at the Royal Mint.',
    invariants: VERB_INVARIANTS.recoin_crown_currency,
    buildAction: (_world, entityId) => ({
      verb: 'recoin_crown_currency',
      realmId: entityId,
    }),
  },
  {
    id: 'rail_festival',
    verb: 'commission_festival',
    domain: 'court',
    scope: 'realm',
    label: 'Grand Royal Festival',
    description: 'Host a tournament and feast to raise sovereign prestige and soothe unrest.',
    invariants: VERB_INVARIANTS.commission_festival,
    buildAction: (_world, entityId) => ({
      verb: 'commission_festival',
      realmId: entityId,
    }),
  },
  {
    id: 'rail_royal_pardon',
    verb: 'proclaim_royal_pardon',
    domain: 'justice',
    scope: 'realm',
    label: 'General Royal Pardon',
    description: 'Clear minor judicial stigmas across the realm to win mercy prestige and lower unrest.',
    invariants: VERB_INVARIANTS.proclaim_royal_pardon,
    buildAction: (_world, entityId) => ({
      verb: 'proclaim_royal_pardon',
      realmId: entityId,
    }),
  },
  {
    id: 'rail_conscript_levies',
    verb: 'conscript_royal_levies',
    domain: 'war',
    scope: 'realm',
    label: 'Muster Royal Levies',
    description: 'Conscript men-at-arms from realm holdings as military CapEx.',
    invariants: VERB_INVARIANTS.conscript_royal_levies,
    buildAction: (_world, entityId) => ({
      verb: 'conscript_royal_levies',
      realmId: entityId,
    }),
  },
  {
    id: 'rail_fortify_holding',
    verb: 'fortify_border_holding',
    domain: 'war',
    scope: 'realm',
    label: 'Fortify Holding',
    description: 'Raise stone ramparts at the weakest holding to harden realm defenses.',
    invariants: VERB_INVARIANTS.fortify_border_holding,
    buildAction: (_world, entityId) => ({
      verb: 'fortify_border_holding',
      realmId: entityId,
    }),
  },
  {
    id: 'rail_trade_pact',
    verb: 'propose_trade_pact',
    domain: 'diplomacy',
    scope: 'realm',
    label: 'Seal Trade Pact',
    description: 'Dispatch envoys to establish a bilateral trade pact with a friendly realm.',
    invariants: VERB_INVARIANTS.propose_trade_pact,
    buildAction: (_world, entityId) => ({
      verb: 'propose_trade_pact',
      realmId: entityId,
    }),
  },
  {
    id: 'rail_offer_truce',
    verb: 'offer_truce_settlement',
    domain: 'diplomacy',
    scope: 'realm',
    label: 'Offer White Peace',
    description: 'Negotiate a 5-year truce ending an active war involving this realm.',
    invariants: VERB_INVARIANTS.offer_truce_settlement,
    buildAction: (_world, entityId) => ({
      verb: 'offer_truce_settlement',
      realmId: entityId,
    }),
  },
  {
    id: 'rail_convene_council',
    verb: 'convene_royal_council',
    domain: 'court',
    scope: 'realm',
    label: 'Convene Privy Council',
    description: 'Consult royal councilors to lower tyranny, soothe unrest, and build prestige.',
    invariants: VERB_INVARIANTS.convene_royal_council,
    buildAction: (_world, entityId) => ({
      verb: 'convene_royal_council',
      realmId: entityId,
    }),
  },
  {
    id: 'rail_del_steward',
    verb: 'delegate_council_portfolio',
    domain: 'court',
    scope: 'realm',
    label: 'Delegate Steward Mandate',
    description: 'Toggle reversible delegation for royal fiscal oversight.',
    invariants: VERB_INVARIANTS.delegate_council_portfolio,
    buildAction: (world, entityId) => {
      const realm = world.realms?.find((r) => r.id === entityId);
      const isOn = realm?.councilTasks?.steward_fiscal === 'delegated';
      return {
        verb: 'delegate_council_portfolio',
        realmId: entityId,
        portfolio: 'steward_fiscal',
        enabled: !isOn,
      };
    },
  },
  {
    id: 'rail_del_justiciar',
    verb: 'delegate_council_portfolio',
    domain: 'court',
    scope: 'realm',
    label: 'Delegate Justiciar Mandate',
    description: 'Toggle reversible delegation for royal circuit peace.',
    invariants: VERB_INVARIANTS.delegate_council_portfolio,
    buildAction: (world, entityId) => {
      const realm = world.realms?.find((r) => r.id === entityId);
      const isOn = realm?.councilTasks?.justiciar_peace === 'delegated';
      return {
        verb: 'delegate_council_portfolio',
        realmId: entityId,
        portfolio: 'justiciar_peace',
        enabled: !isOn,
      };
    },
  },
  {
    id: 'rail_del_marshal',
    verb: 'delegate_council_portfolio',
    domain: 'court',
    scope: 'realm',
    label: 'Delegate Marshal Mandate',
    description: 'Toggle reversible delegation for wartime levy readiness.',
    invariants: VERB_INVARIANTS.delegate_council_portfolio,
    buildAction: (world, entityId) => {
      const realm = world.realms?.find((r) => r.id === entityId);
      const isOn = realm?.councilTasks?.marshal_levies === 'delegated';
      return {
        verb: 'delegate_council_portfolio',
        realmId: entityId,
        portfolio: 'marshal_levies',
        enabled: !isOn,
      };
    },
  },
  {
    id: 'rail_del_chancellor',
    verb: 'delegate_council_portfolio',
    domain: 'court',
    scope: 'realm',
    label: 'Delegate Chancellor Mandate',
    description: 'Toggle reversible delegation for bilateral trade envoys.',
    invariants: VERB_INVARIANTS.delegate_council_portfolio,
    buildAction: (world, entityId) => {
      const realm = world.realms?.find((r) => r.id === entityId);
      const isOn = realm?.councilTasks?.chancellor_pacts === 'delegated';
      return {
        verb: 'delegate_council_portfolio',
        realmId: entityId,
        portfolio: 'chancellor_pacts',
        enabled: !isOn,
      };
    },
  },
  ...EXPANDED_VERB_LIST.map<PlayerAffordanceEntry>((spec) => ({
    id: `rail_${spec.verb}`,
    verb: spec.verb,
    domain: spec.domain,
    scope: 'realm',
    label: spec.label,
    description: spec.description,
    invariants: VERB_INVARIANTS[spec.verb] || ['realmExists', 'headAlive'],
    buildAction: (_world, entityId) => ({
      verb: spec.verb,
      realmId: entityId,
    }),
  })),
];

const BENCH_SENTENCES: Array<{
  id: string;
  label: string;
  sentence: import('../../types/world').JudicialSentenceType;
  description: string;
}> = [
  { id: 'bench_acquit', label: 'Acquit', sentence: 'Acquittal', description: 'Release prisoner and clear stigmas.' },
  { id: 'bench_penance', label: 'Public Penance', sentence: 'Public Penance', description: 'Public contrition lowering tyranny and unrest.' },
  { id: 'bench_pilgrim', label: 'Pilgrimage', sentence: 'Pilgrimage Penance', description: 'Sacred pilgrimage restoring standing.' },
  { id: 'bench_pardon_sale', label: 'Sell Pardon', sentence: 'Royal Pardon Sale', description: 'Grant clemency for 45g into the fisc.' },
  { id: 'bench_wergild', label: 'Wergild / Fine', sentence: 'Wergild / Fine', description: 'Collect 30g restitution into the fisc.' },
  { id: 'bench_fine', label: 'Fine & Confiscation', sentence: 'Fine & Confiscation', description: 'Seize 60g into the Crown Fisc.' },
  { id: 'bench_house_arrest', label: 'House Arrest', sentence: 'House Arrest', description: 'Restrict subject to manor custody.' },
  { id: 'bench_monastic', label: 'Monastic Vow', sentence: 'Monastic Confinement', description: 'Confine subject to a monastery.' },
  { id: 'bench_imprison', label: 'Imprison', sentence: 'Imprisonment', description: 'Confine subject to the royal dungeon.' },
  { id: 'bench_hostage', label: 'Demand Hostage', sentence: 'Demand Hostage', description: 'Hold subject as a political surety.' },
  { id: 'bench_penal_labor', label: 'Penal Labor', sentence: 'Penal Labor', description: 'Sentence subject to Crown public works.' },
  { id: 'bench_conscript', label: 'Penal Levy', sentence: 'Penal Conscription', description: 'Press subject into frontier service.' },
  { id: 'bench_revoke', label: 'Revoke Title', sentence: 'Title Revocation', description: 'Strip noble title and apply stigma.' },
  { id: 'bench_stocks', label: 'Stocks / Strip', sentence: 'Stocks / Strip Title', description: 'Public humiliation and title stripping.' },
  { id: 'bench_branding', label: 'Brand & Pillory', sentence: 'Branding & Pillory', description: 'Mark subject publicly as a felon.' },
  { id: 'bench_flog', label: 'Flog', sentence: 'Flogging / Whipping', description: 'Corporal punishment for civil offenses.' },
  { id: 'bench_banish', label: 'Banish', sentence: 'Banishment', description: 'Expel subject from the realm.' },
  { id: 'bench_outlaw', label: 'Outlaw', sentence: 'Outlawry', description: 'Strip legal protection and expel.' },
  { id: 'bench_mutilate', label: 'Mutilate / Blind', sentence: 'Mutilation / Blinding', description: 'Severe maiming — raises tyranny.' },
  { id: 'bench_oubliette', label: 'Oubliette', sentence: 'Oubliette', description: 'Seal in the deep pit — high tyranny.' },
  { id: 'bench_execute', label: 'Execute', sentence: 'Execution', description: 'Capital punishment — raises tyranny and unrest.' },
];

export function registerPlayerAffordance(entry: PlayerAffordanceEntry): void {
  const existing = REGISTRY.findIndex((e) => e.id === entry.id);
  if (existing >= 0) {
    REGISTRY[existing] = entry;
  } else {
    REGISTRY.push(entry);
  }
}

export function getRegisteredAffordances(scope?: AffordanceScope): readonly PlayerAffordanceEntry[] {
  return scope ? REGISTRY.filter((e) => e.scope === scope) : REGISTRY;
}

export function evaluateRealmAffordances(world: WorldState, realmId: string): EvaluatedAffordance[] {
  const out: EvaluatedAffordance[] = [];
  for (const entry of REGISTRY) {
    if (entry.scope !== 'realm' || !entry.buildAction) continue;
    const action = entry.buildAction(world, realmId);
    if (!action) continue;
    const preview = dryRunCommand(world, action, 'player');
    out.push({
      id: entry.id,
      verb: entry.verb,
      domain: entry.domain,
      label: entry.label,
      description: entry.description,
      ok: preview.ok,
      gates: preview.gates,
      previews: preview.previews,
      summary: preview.summary,
      action,
    });
  }
  return out;
}

export function evaluateCharacterAffordances(
  world: WorldState,
  realmId: string,
  targetCharacterId: string
): EvaluatedAffordance[] {
  const out: EvaluatedAffordance[] = [];
  for (const item of BENCH_SENTENCES) {
    const action: PlayerCommandAction = {
      verb: 'sentence_subject',
      realmId,
      targetId: targetCharacterId,
      sentence: item.sentence,
    };
    const preview = dryRunCommand(world, action, 'player');
    out.push({
      id: `${item.id}_${targetCharacterId}`,
      verb: 'sentence_subject',
      domain: 'justice',
      label: item.label,
      description: item.description,
      ok: preview.ok,
      gates: preview.gates,
      previews: preview.previews,
      summary: preview.summary,
      action,
    });
  }
  return out;
}
