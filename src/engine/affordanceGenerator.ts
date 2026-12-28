// src/engine/affordanceGenerator.ts
import type { Burg, Character, WorldState } from '../types/world';
import { getEffectiveDisposition, getOrCreateDisposition } from './dispositionEngine';
import {
  clamp01,
  counterUnit,
  getDepthFlag,
  recordShadowDisagreement,
} from './proceduralDepthCore';
import type { CausalEdge } from './causalGraphEngine';

export type AffordanceKind =
  | 'mint_assay'
  | 'granary_hoard'
  | 'script_forgery'
  | 'embargo_contraband'
  | 'harbor_timber'
  | 'mine_royalty'
  | 'toll_diversion'
  | 'cleric_simony'
  | 'garrison_ghost_roll'
  | 'debt_default_hedge';

export interface StructuralAffordance {
  id: string;
  kind: AffordanceKind;
  burgId?: string;
  burgName?: string;
  commodity?: string;
  oversightGap: number; // [0, 1]
  dispositionFit: number; // [0, 1]
  noveltyFactor: number; // 1 / (1 + countInRealm)
  weight: number;
  renderedText: string;
}

export interface DiscoveredMotif {
  signature: string; // e.g., "scarcity->coercion"
  support: number;
  sampleYear: number;
}

function getTick(world: WorldState): number {
  return (world.currentYear || 1042) * 12 + (world.month || 1);
}

function countSlotCategory(burg: Burg | undefined, tokens: RegExp): number {
  if (!burg?.buildingSlots) return 0;
  let total = 0;
  for (const [slotId, st] of Object.entries(burg.buildingSlots)) {
    if (st && st.level > 0 && tokens.test(slotId)) total += st.level;
  }
  return total;
}

function isBurgCoastal(burg: Burg | undefined, world: WorldState): boolean {
  if (!burg) return false;
  if (burg.type === 'Trade Port' || burg.type === 'Fishing Port') return true;
  if (burg.cellIndex !== undefined && world.cells?.[burg.cellIndex]?.isCoast) return true;
  return false;
}

/**
 * Enumerates concrete structural affordances from actual institutions & oversight gaps.
 * Zero proper-noun branching; works identically on any generated world.
 */
export function enumerateActorAffordances(
  actor: Character,
  burg: Burg | undefined,
  world: WorldState,
  usedRealmCounts: Map<string, number>
): StructuralAffordance[] {
  const realm = (world.realms || []).find((r) => r.id === actor.realmId);
  const disp = getEffectiveDisposition(getOrCreateDisposition(actor, world));
  const loc = burg?.name || 'the seat';
  const good = (burg?.tradeGood || 'staple').toLowerCase();
  const mine = burg?.mines?.find((m) => !m.exhausted);
  const relRaw = (world.religions || []).find(
    (r) => r.id === (actor.religionId || realm?.religionId)
  );
  const literacyGate = relRaw?.beliefSystem?.institutional?.literacyGate ?? 0.5;
  const oversightWeakness = clamp01(1 - (realm?.tyranny ? 0.25 : 0) - (world.politicalSystem?.financialDisclosure === 'Real-Time Public Disclosure' ? 0.45 : 0.0));

  const out: StructuralAffordance[] = [];
  const pickVariant = (kind: AffordanceKind, variants: string[]): string => {
    const idx = Math.floor(
      counterUnit(world.settings?.seed ?? 'world', 'd6_aff_var', actor.id, getTick(world), kind) *
        variants.length
    );
    return variants[Math.min(variants.length - 1, Math.max(0, idx))];
  };

  const push = (
    kind: AffordanceKind,
    commodity: string | undefined,
    gap: number,
    fit: number,
    renderedText: string | string[]
  ) => {
    const used = usedRealmCounts.get(kind) || 0;
    const noveltyFactor = 1 / (1 + used);
    const weight = Math.max(0.01, gap * (0.4 + 0.6 * fit) * noveltyFactor);
    const text = Array.isArray(renderedText) ? pickVariant(kind, renderedText) : renderedText;
    out.push({
      id: `aff_${actor.id}_${kind}_${burg?.id || 'r'}`,
      kind,
      burgId: burg?.id,
      burgName: burg?.name,
      commodity,
      oversightGap: Math.round(gap * 1000) / 1000,
      dispositionFit: Math.round(fit * 1000) / 1000,
      noveltyFactor: Math.round(noveltyFactor * 1000) / 1000,
      weight: Math.round(weight * 1000) / 1000,
      renderedText: text,
    });
  };

  // Structural Mint
  if (countSlotCategory(burg, /mint|bank/i) > 0 || (world.economy?.realmCoinPurity?.[actor.realmId] ?? 1) < 0.99) {
    push(
      'mint_assay',
      'Bullion',
      oversightWeakness * 0.9,
      disp.reward_drive,
      `Altered assay weights at ${loc}'s mint before the quarter-cycle tally closed`
    );
  }

  // Structural Granary / Mill
  if (countSlotCategory(burg, /mill|granary|cistern|tillage/i) > 0 || burg?.foodSecurity !== 'SECURE') {
    const scarcityBoost = burg?.foodSecurity === 'FAMINE' ? 1.0 : burg?.foodSecurity === 'RATIONED' ? 0.8 : 0.55;
    push(
      'granary_hoard',
      'Grain',
      clamp01(oversightWeakness * scarcityBoost),
      0.5 * disp.reward_drive + 0.5 * disp.threat_bias,
      `Withheld sealed bushels in ${loc}'s granary ledgers to sell during peak dearth`
    );
  }

  // Structural Restricted Literacy / Scriptorium
  if (literacyGate >= 0.45 || countSlotCategory(burg, /scriptor|chancery|university|archive/i) > 0) {
    push(
      'script_forgery',
      'Parchment',
      clamp01(literacyGate * 0.85 * oversightWeakness),
      disp.sensory_gain,
      `Redrafted an older boundary leaf in ${loc}'s archive under restricted clerk access`
    );
  }

  // Structural Active Embargo
  if ((realm?.embargoedRealmIds?.length || 0) > 0) {
    push(
      'embargo_contraband',
      good,
      clamp01(0.75 * oversightWeakness),
      disp.reward_drive,
      `Routed embargoed ${good} consignments past ${loc}'s toll-chain under forged seals`
    );
  }

  // Structural Coastal / Harbor Slot
  if (isBurgCoastal(burg, world) || countSlotCategory(burg, /harbor|jetty|shipyard|customs/i) > 0) {
    push(
      'harbor_timber',
      'Timber',
      clamp01(0.7 * oversightWeakness),
      0.6 * disp.reward_drive + 0.4 * (1 - disp.pain_tolerance),
      [
        `Diverted seasoned shipyard timber and quay dues at ${loc} into private stores`,
        `Falsified mast-rot write-offs at ${loc}'s slipways to sell royal oak abroad`,
        `Skimmed bronze hull-nails and ballast silver from ${loc}'s harbor ledger`,
      ]
    );
  }

  // Structural Active Mine
  if (mine) {
    push(
      'mine_royalty',
      mine.commodity,
      clamp01(0.85 * oversightWeakness),
      disp.reward_drive,
      `Under-reported ${mine.commodity.toLowerCase()} extraction from ${mine.name} near ${loc}`
    );
  }

  // Structural Debt / Loan Exposure
  if ((realm?.budget?.domesticDebtOwed || 0) > 0) {
    push(
      'debt_default_hedge',
      'Credit',
      clamp01(0.72 * oversightWeakness),
      0.5 * disp.threat_bias + 0.5 * disp.reward_drive,
      `Quietly hedged personal credit against ${loc}'s unpaid Crown bond obligations`
    );
  }

  // Structural Garrison / Martial Roll
  if (countSlotCategory(burg, /barracks|keep|walls|arsenal/i) > 0) {
    push(
      'garrison_ghost_roll',
      'Pay',
      clamp01(0.68 * oversightWeakness),
      0.6 * disp.reward_drive + 0.4 * disp.threat_bias,
      `Billed wages for vacant watch-posts on ${loc}'s garrison muster rolls`
    );
  }

  // Structural Religious / Tithe Office
  if (countSlotCategory(burg, /cathedral|parish|shrine|scriptor/i) > 0 || actor.role === 'Court Chaplain') {
    push(
      'cleric_simony',
      'Tithe',
      clamp01(0.65 * oversightWeakness),
      disp.reward_drive,
      `Accepted quiet coin for a favorable parish assignment in ${loc}`
    );
  }

  // Universal fallback: Toll diversion
  push(
    'toll_diversion',
    good,
    clamp01(0.6 * oversightWeakness),
    0.5 * disp.reward_drive + 0.5 * disp.sensory_gain,
    [
        `Skimmed bridge and gatehouse tolls on ${good} wagons entering ${loc}`,
        `Issued duplicate wooden toll-tallies to ${good} carters bypassing ${loc}'s scale`,
        `Sold night-pass tokens letting untaxed ${good} convoys slip past ${loc}'s gate`,
      ]
  );

  return out;
}

/**
 * Stratified deterministic sample with novelty penalty (zero realm collisions by construction).
 * Returns null when affordance_generator is OFF or SHADOW (logs proposal in SHADOW).
 */
export function sampleStructuralSecret(
  actor: Character,
  burg: Burg | undefined,
  world: WorldState,
  usedRealmTexts: Set<string>
): StructuralAffordance | null {
  const mode = getDepthFlag(world, 'affordance_generator');
  if (mode === 'OFF') return null;

  const usedKindCounts = new Map<string, number>();
  for (const ch of world.characters || []) {
    if (ch.isAlive === false || ch.realmId !== actor.realmId || !ch.darkSecret || ch.darkSecret === 'None') continue;
    const tag = (ch as Character & { secretAffordanceKind?: string }).secretAffordanceKind;
    if (tag) usedKindCounts.set(tag, (usedKindCounts.get(tag) || 0) + 1);
  }

  const affordances = enumerateActorAffordances(actor, burg, world, usedKindCounts);
  const nonColliding = affordances.filter((a) => !usedRealmTexts.has(a.renderedText));
  const pool = nonColliding.length > 0 ? nonColliding : affordances;
  const totalWeight = pool.reduce((s, a) => s + a.weight, 0) || 1;

  const roll = counterUnit(
    world.settings?.seed ?? 'world',
    'd6_affordance_secret',
    actor.id,
    getTick(world),
    'select'
  ) * totalWeight;

  let acc = 0;
  let picked = pool[pool.length - 1];
  for (const a of pool) {
    acc += a.weight;
    if (roll <= acc) {
      picked = a;
      break;
    }
  }

  if (mode === 'SHADOW') {
    recordShadowDisagreement(world, {
      module: 'affordance_generator',
      tick: getTick(world),
      year: world.currentYear || 1042,
      entityId: actor.id,
      seam: `sampleSecret:${picked.kind}`,
      baseline: usedRealmTexts.size,
      proposed: usedRealmTexts.size + 1,
      delta: picked.weight,
      note: picked.commodity || picked.kind,
    });
    return null;
  }

  usedRealmTexts.add(picked.renderedText);
  (actor as Character & { secretAffordanceKind?: string }).secretAffordanceKind = picked.kind;
  return picked;
}

/**
 * Discovers recurring 2-step causal motifs from the D3 causal edge graph (no authored motif list).
 */
export function discoverCausalMotifs(
  world: WorldState,
  minSupport = 2
): DiscoveredMotif[] {
  const edges = (world as WorldState & { causalEdges?: CausalEdge[] }).causalEdges || [];
  if (edges.length < 2) return [];

  const byCause = new Map<string, CausalEdge[]>();
  for (const e of edges) {
    let arr = byCause.get(e.causeEventId);
    if (!arr) {
      arr = [];
      byCause.set(e.causeEventId, arr);
    }
    arr.push(e);
  }

  const TAG_PHRASES: Record<string, string> = {
    scarcity: 'material scarcity',
    extraction: 'fiscal extraction',
    coercion: 'armed coercion',
    betrayal: 'courtly betrayal',
    contagion: 'spreading pestilence',
    cataclysm: 'natural calamity',
    legitimacy: 'contested legitimacy',
    faith: 'sectarian friction',
    succession: 'disputed succession',
    diplomacy: 'diplomatic friction',
    governance: 'civic reform',
    maritime: 'maritime rivalry',
    dynasty: 'dynastic ambition',
    retaliation: 'escalating retaliation',
    patronage: 'elite patronage',
  };
  const counts = new Map<string, { support: number; sampleYear: number }>();
  for (const e1 of edges) {
    const nextEdges = byCause.get(e1.effectEventId);
    if (!nextEdges) continue;
    for (const e2 of nextEdges) {
      const p1 = TAG_PHRASES[e1.tag] || e1.tag.replace(/_/g, ' ');
      const p2 = TAG_PHRASES[e2.tag] || e2.tag.replace(/_/g, ' ');
      const sig =
        e1.tag === e2.tag
          ? `compounding ${p1}`
          : `${p1} fueling ${p2}`;
      const cur = counts.get(sig);
      if (!cur) counts.set(sig, { support: 1, sampleYear: e2.year });
      else {
        cur.support += 1;
        cur.sampleYear = Math.max(cur.sampleYear, e2.year);
      }
    }
  }

  return Array.from(counts.entries())
    .filter(([, v]) => v.support >= minSupport)
    .map(([signature, v]) => ({ signature, support: v.support, sampleYear: v.sampleYear }))
    .sort((a, b) => b.support - a.support)
    .slice(0, 12);
}