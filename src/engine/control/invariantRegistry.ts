// src/engine/control/invariantRegistry.ts
// T5: Shared invariant registry & deterministic command/event idempotency keys.
// Imported by both the player Command Bus and AI command emitters for parity.

import type { WorldState } from '../../types/world';

export type InvariantId =
  | 'realmExists'
  | 'headAlive'
  | 'aliveActor'
  | 'aliveTarget'
  | 'notSelf'
  | 'distinctHouses'
  | 'warActive'
  | 'siegeTargetNotAlly'
  | 'eventNotFuture'
  | 'sufficientTreasury';

export interface InvariantContext {
  realmId?: string;
  actorId?: string;
  targetId?: string;
  warId?: string;
  eventYear?: number;
  goldCost?: number;
}

export interface InvariantResult {
  id: InvariantId;
  ok: boolean;
  reason?: string;
}

export function evaluateInvariant(
  id: InvariantId,
  world: WorldState,
  ctx: InvariantContext
): InvariantResult {
  switch (id) {
    case 'realmExists': {
      const ok = Boolean(ctx.realmId && world.realms?.some((r) => r.id === ctx.realmId));
      return { id, ok, reason: ok ? undefined : `Realm ${ctx.realmId || '(none)'} does not exist.` };
    }
    case 'headAlive': {
      const realm = ctx.realmId ? world.realms?.find((r) => r.id === ctx.realmId) : undefined;
      if (!realm?.rulerId) return { id, ok: false, reason: 'Realm has no reigning sovereign.' };
      const ruler = world.characters?.find((c) => c.id === realm.rulerId);
      const ok = Boolean(ruler && ruler.isAlive !== false);
      return { id, ok, reason: ok ? undefined : `Sovereign ${realm.rulerId} is deceased or missing.` };
    }
    case 'aliveActor': {
      if (!ctx.actorId) return { id, ok: true };
      const actor = world.characters?.find((c) => c.id === ctx.actorId);
      const ok = Boolean(actor && actor.isAlive !== false);
      return { id, ok, reason: ok ? undefined : `Actor ${ctx.actorId} is not alive.` };
    }
    case 'aliveTarget': {
      if (!ctx.targetId) return { id, ok: true };
      const target = world.characters?.find((c) => c.id === ctx.targetId);
      const ok = Boolean(target && target.isAlive !== false);
      return { id, ok, reason: ok ? undefined : `Target ${ctx.targetId} is not alive.` };
    }
    case 'notSelf': {
      const ok = !ctx.actorId || !ctx.targetId || ctx.actorId !== ctx.targetId;
      return { id, ok, reason: ok ? undefined : 'Actor cannot target themselves.' };
    }
    case 'distinctHouses': {
      if (!ctx.actorId || !ctx.targetId) return { id, ok: true };
      const a = world.characters?.find((c) => c.id === ctx.actorId);
      const b = world.characters?.find((c) => c.id === ctx.targetId);
      const ok = Boolean(a && b && a.houseName !== b.houseName);
      return { id, ok, reason: ok ? undefined : 'Actors must belong to distinct houses.' };
    }
    case 'warActive': {
      const war = ctx.warId ? world.activeWars?.find((w) => w.id === ctx.warId) : undefined;
      if (!war) {
        return { id, ok: false, reason: `War ${ctx.warId || '(none)'} is no longer active.` };
      }
      if (ctx.realmId) {
        const participates =
          war.attackerRealmId === ctx.realmId ||
          war.defenderRealmId === ctx.realmId ||
          (war.attackerAlliedRealmIds || []).includes(ctx.realmId) ||
          (war.defenderAlliedRealmIds || []).includes(ctx.realmId) ||
          (war.alliedRealmIds || []).includes(ctx.realmId);
        if (!participates) {
          return { id, ok: false, reason: `Realm is not a belligerent in war ${ctx.warId}.` };
        }
      }
      return { id, ok: true };
    }
    case 'siegeTargetNotAlly': {
      if (!ctx.realmId || !ctx.targetId) return { id, ok: true };
      const realm = world.realms?.find((r) => r.id === ctx.realmId);
      const ok = !realm?.alliedRealmIds?.includes(ctx.targetId);
      return { id, ok, reason: ok ? undefined : 'Cannot besiege an allied realm.' };
    }
    case 'eventNotFuture': {
      const yr = ctx.eventYear ?? world.currentYear ?? 1042;
      const ok = yr <= (world.currentYear ?? 1042);
      return { id, ok, reason: ok ? undefined : `Event year ${yr} exceeds current year ${world.currentYear}.` };
    }
    case 'sufficientTreasury': {
      const realm = ctx.realmId ? world.realms?.find((r) => r.id === ctx.realmId) : undefined;
      const cost = Math.max(0, ctx.goldCost ?? 0);
      const avail = realm?.treasury ?? 0;
      const ok = Boolean(realm && avail >= cost);
      return {
        id,
        ok,
        reason: ok ? undefined : `Insufficient Crown Fisc: requires ${cost}g (${Math.round(avail)}g available).`,
      };
    }
  }
}

export const VERB_INVARIANTS: Record<string, InvariantId[]> = {
  // Core Crown & P0–P3
  issue_royal_assizes: ['realmExists', 'headAlive', 'sufficientTreasury'],
  adjust_tax_policy: ['realmExists', 'headAlive'],
  grant_estate_charter: ['realmExists', 'headAlive', 'sufficientTreasury'],
  commission_festival: ['realmExists', 'headAlive', 'sufficientTreasury'],
  levy_extraordinary_aid: ['realmExists', 'headAlive'],
  service_domestic_debt: ['realmExists', 'headAlive', 'sufficientTreasury'],
  proclaim_royal_pardon: ['realmExists', 'headAlive'],
  recoin_crown_currency: ['realmExists', 'headAlive', 'sufficientTreasury'],
  conscript_royal_levies: ['realmExists', 'headAlive', 'sufficientTreasury'],
  fortify_border_holding: ['realmExists', 'headAlive', 'sufficientTreasury'],
  propose_trade_pact: ['realmExists', 'headAlive', 'sufficientTreasury'],
  offer_truce_settlement: ['realmExists', 'headAlive', 'warActive'],
  convene_royal_council: ['realmExists', 'headAlive', 'sufficientTreasury'],
  delegate_council_portfolio: ['realmExists', 'headAlive'],
  proclaim_war: ['realmExists', 'headAlive', 'siegeTargetNotAlly'],
  declare_war: ['realmExists', 'headAlive', 'siegeTargetNotAlly'],
  sign_peace_treaty: ['realmExists', 'headAlive', 'warActive'],
  purchase_border_charter: ['realmExists', 'headAlive', 'sufficientTreasury'],
  sentence_subject: ['realmExists', 'headAlive', 'aliveActor', 'aliveTarget', 'notSelf'],
  create_cadet_branch: ['realmExists', 'aliveActor', 'distinctHouses'],

  // Expanded Fiscal & Economy (8)
  charter_royal_mint: ['realmExists', 'headAlive', 'sufficientTreasury'],
  issue_war_bonds: ['realmExists', 'headAlive'],
  audit_customs_houses: ['realmExists', 'headAlive', 'sufficientTreasury'],
  fund_granary_reserves: ['realmExists', 'headAlive', 'sufficientTreasury'],
  subsidize_guild_hall: ['realmExists', 'headAlive', 'sufficientTreasury'],
  reform_land_cadastre: ['realmExists', 'headAlive', 'sufficientTreasury'],
  grant_freeport_status: ['realmExists', 'headAlive', 'sufficientTreasury'],
  open_royal_exchange: ['realmExists', 'headAlive', 'sufficientTreasury'],

  // Expanded Court & Inner Chamber (8)
  appoint_royal_chancellor: ['realmExists', 'headAlive', 'sufficientTreasury'],
  appoint_lord_steward: ['realmExists', 'headAlive', 'sufficientTreasury'],
  appoint_high_marshal: ['realmExists', 'headAlive', 'sufficientTreasury'],
  appoint_lord_justiciar: ['realmExists', 'headAlive', 'sufficientTreasury'],
  grant_royal_pension: ['realmExists', 'headAlive', 'sufficientTreasury'],
  commission_royal_chronicle: ['realmExists', 'headAlive', 'sufficientTreasury'],
  host_coronation_banquet: ['realmExists', 'headAlive', 'sufficientTreasury'],
  proclaim_royal_progress: ['realmExists', 'headAlive', 'sufficientTreasury'],

  // Expanded Dynasty & Estates (6)
  arrange_royal_betrothal: ['realmExists', 'headAlive', 'sufficientTreasury'],
  legitimize_royal_bastard: ['realmExists', 'headAlive'],
  designate_crown_heir: ['realmExists', 'headAlive'],
  grant_estate_privilege: ['realmExists', 'headAlive'],
  revoke_estate_privilege: ['realmExists', 'headAlive'],
  patronize_royal_academy: ['realmExists', 'headAlive', 'sufficientTreasury'],

  // Expanded Church & Faith (4)
  endow_royal_abbey: ['realmExists', 'headAlive', 'sufficientTreasury'],
  commission_cathedral_works: ['realmExists', 'headAlive', 'sufficientTreasury'],
  petition_clergy_tithe: ['realmExists', 'headAlive'],
  proclaim_day_of_prayer: ['realmExists', 'headAlive', 'sufficientTreasury'],
  call_synod: ['realmExists', 'headAlive', 'sufficientTreasury'],

  // Expanded Intrigue & Espionage (4)
  fund_spy_network: ['realmExists', 'headAlive', 'sufficientTreasury'],
  expose_court_conspiracy: ['realmExists', 'headAlive', 'sufficientTreasury'],
  bribe_rival_captain: ['realmExists', 'headAlive', 'sufficientTreasury'],
  spread_royal_propaganda: ['realmExists', 'headAlive', 'sufficientTreasury'],

  // Expanded War, Military & Naval (4)
  expand_royal_armory: ['realmExists', 'headAlive', 'sufficientTreasury'],
  commission_war_galley: ['realmExists', 'headAlive', 'sufficientTreasury'],
  drill_standing_guard: ['realmExists', 'headAlive', 'sufficientTreasury'],
  establish_march_garrison: ['realmExists', 'headAlive', 'sufficientTreasury'],

  // Expanded Diplomacy & Realmcraft (4)
  propose_defensive_alliance: ['realmExists', 'headAlive', 'sufficientTreasury'],
  send_royal_envoy: ['realmExists', 'headAlive', 'sufficientTreasury'],
  denounce_rival_crown: ['realmExists', 'headAlive'],
  proclaim_royal_amnesty_treaty: ['realmExists', 'headAlive', 'sufficientTreasury'],
};

export function checkVerbInvariants(
  verb: string,
  world: WorldState,
  ctx: InvariantContext
): { ok: boolean; failures: InvariantResult[] } {
  const list = VERB_INVARIANTS[verb] || [];
  const failures: InvariantResult[] = [];
  for (const inv of list) {
    const res = evaluateInvariant(inv, world, ctx);
    if (!res.ok) failures.push(res);
  }
  return { ok: failures.length === 0, failures };
}

/**
 * Deterministic FNV-1a 32-bit hash for command & event idempotency keys.
 * Eliminates duplicate wars, sieges, cadet branches, and decree execution by construction.
 */
export function computeCommandEventKey(
  scope: string,
  verb: string,
  payload: unknown,
  year: number,
  month: number
): string {
  const canonical = `${scope}|${verb}|${year}|${month}|${stableStringify(payload)}`;
  let hash = 2166136261;
  for (let i = 0; i < canonical.length; i++) {
    hash ^= canonical.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `evt_${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

function stableStringify(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (typeof val !== 'object') return String(val);
  if (Array.isArray(val)) return `[${val.map(stableStringify).join(',')}]`;
  const rec = val as Record<string, unknown>;
  const keys = Object.keys(rec).sort();
  return `{${keys.map((k) => `${k}:${stableStringify(rec[k])}`).join(',')}}`;
}
