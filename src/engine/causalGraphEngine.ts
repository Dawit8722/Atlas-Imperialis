// causalGraphEngine.ts
import type { Character, WorldState } from '../types/world';
import { getEffectiveDisposition, getOrCreateDisposition } from './dispositionEngine';
import { clamp, clamp01, getDepthFlag, recordShadowDisagreement } from './proceduralDepthCore';

import type { CanonicalLedgerEntry, CausalTag, LedgerSeverity } from '../types/depth';
export type { CausalTag };

export interface CausalEdge {
  key: string;             // `${causeEventId}->${effectEventId}:${tag}`
  causeEventId: string;
  effectEventId: string;
  weight: number;          // [0, 1]
  tag: CausalTag;
  lagMonths: number;
  tick: number;
  year: number;
  actorIds?: string[];
}

export interface CausalAncestryNode {
  eventId: string;
  depth: number;
  pathWeight: number;
  tag: CausalTag;
  lagMonths: number;
}

export interface BlameCandidateScore {
  actorId: string;
  score: number;
  primaryTag: CausalTag;
  sourceEventId: string;
}

type WorldWithCausalGraph = WorldState & {
  causalEdges?: CausalEdge[];
  causalEdgeIndexByEffect?: Record<string, CausalEdge[]>;
};

const MAX_CAUSAL_EDGES = 6000;

function getTick(world: WorldState): number {
  return (world.currentYear || 1042) * 12 + (world.month || 1);
}

/**
 * Records a causal edge when flag is SHADOW or LIVE.
 * Never mutates simulation outcomes in SHADOW — only populates the graph for inspection & centrality.
 */
export function recordCausalEdge(
  world: WorldState,
  params: {
    causeEventId?: string;
    effectEventId?: string;
    weight: number;
    tag: CausalTag;
    lagMonths?: number;
    actorIds?: string[];
  }
): CausalEdge | null {
  const mode = getDepthFlag(world, 'causal_graph');
  if (mode === 'OFF') return null;
  if (!params.causeEventId || !params.effectEventId || params.causeEventId === params.effectEventId) {
    return null;
  }

  const host = world as WorldWithCausalGraph;
  if (!host.causalEdges) host.causalEdges = [];
  const key = `${params.causeEventId}->${params.effectEventId}:${params.tag}`;
  const existing = host.causalEdges.find((e) => e.key === key);
  if (existing) {
    existing.weight = clamp01(Math.max(existing.weight, params.weight));
    return existing;
  }

  const edge: CausalEdge = {
    key,
    causeEventId: params.causeEventId,
    effectEventId: params.effectEventId,
    weight: Math.round(clamp01(params.weight) * 1000) / 1000,
    tag: params.tag,
    lagMonths: Math.max(0, Math.round(params.lagMonths ?? 0)),
    tick: getTick(world),
    year: world.currentYear || 1042,
    actorIds: params.actorIds?.filter(Boolean),
  };

  host.causalEdges.push(edge);
  if (host.causalEdges.length > MAX_CAUSAL_EDGES) {
    host.causalEdges.splice(0, host.causalEdges.length - MAX_CAUSAL_EDGES);
  }
  return edge;
}

/**
 * Walks reverse causal edges up to maxDepth to produce explainable ancestry chains.
 */
export function getCausalAncestry(
  world: WorldState,
  effectEventId: string,
  maxDepth = 4
): CausalAncestryNode[] {
  const edges = (world as WorldWithCausalGraph).causalEdges || [];
  if (edges.length === 0) return [];

  const incoming = new Map<string, CausalEdge[]>();
  for (const e of edges) {
    let arr = incoming.get(e.effectEventId);
    if (!arr) {
      arr = [];
      incoming.set(e.effectEventId, arr);
    }
    arr.push(e);
  }

  const results: CausalAncestryNode[] = [];
  const bestByNode = new Map<string, number>();
  const queue: Array<{ id: string; depth: number; weight: number }> = [
    { id: effectEventId, depth: 0, weight: 1 },
  ];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur.depth >= maxDepth) continue;
    const preds = incoming.get(cur.id) || [];
    for (const e of preds) {
      const nextWeight = cur.weight * e.weight * 0.85;
      const prev = bestByNode.get(e.causeEventId) ?? 0;
      if (nextWeight <= prev || nextWeight < 0.04) continue;
      bestByNode.set(e.causeEventId, nextWeight);
      results.push({
        eventId: e.causeEventId,
        depth: cur.depth + 1,
        pathWeight: Math.round(nextWeight * 1000) / 1000,
        tag: e.tag,
        lagMonths: e.lagMonths,
      });
      queue.push({ id: e.causeEventId, depth: cur.depth + 1, weight: nextWeight });
    }
  }

  return results.sort((a, b) => b.pathWeight - a.pathWeight || a.depth - b.depth);
}

/**
 * Computes normalized downstream reachability centrality in [0, 1] per event ID.
 * Consumed by D7 Narrative Intelligence.
 */
export function computeCausalCentrality(world: WorldState): Map<string, number> {
  const edges = (world as WorldWithCausalGraph).causalEdges || [];
  const raw = new Map<string, number>();
  if (edges.length === 0) return raw;

  for (const e of edges) {
    raw.set(e.causeEventId, (raw.get(e.causeEventId) || 0) + e.weight);
    raw.set(e.effectEventId, (raw.get(e.effectEventId) || 0) + e.weight * 0.35);
  }

  let maxScore = 0;
  for (const v of raw.values()) {
    if (v > maxScore) maxScore = v;
  }
  if (maxScore <= 0) return raw;

  const normalized = new Map<string, number>();
  for (const [id, v] of raw.entries()) {
    normalized.set(id, Math.round((v / maxScore) * 1000) / 1000);
  }
  return normalized;
}

/**
 * Pure counterfactual query: returns downstream event IDs impacted if an edge is severed.
 */
export function counterfactualDownstreamImpact(
  world: WorldState,
  severedEdgeKey: string
): string[] {
  const edges = ((world as WorldWithCausalGraph).causalEdges || []).filter(
    (e) => e.key !== severedEdgeKey
  );
  const fullEdges = (world as WorldWithCausalGraph).causalEdges || [];
  const target = fullEdges.find((e) => e.key === severedEdgeKey);
  if (!target) return [];

  const reach = (edgeList: CausalEdge[], start: string): Set<string> => {
    const outMap = new Map<string, string[]>();
    for (const e of edgeList) {
      let arr = outMap.get(e.causeEventId);
      if (!arr) {
        arr = [];
        outMap.set(e.causeEventId, arr);
      }
      arr.push(e.effectEventId);
    }
    const seen = new Set<string>([start]);
    const q = [start];
    while (q.length > 0) {
      const id = q.shift()!;
      for (const nxt of outMap.get(id) || []) {
        if (!seen.has(nxt)) {
          seen.add(nxt);
          q.push(nxt);
        }
      }
    }
    return seen;
  };

  const withEdge = reach(fullEdges, target.causeEventId);
  const withoutEdge = reach(edges, target.causeEventId);
  return Array.from(withEdge).filter((id) => !withoutEdge.has(id));
}

/**
 * Blame as a political resource: observer traverses causal ancestry modulated by D1 threat_bias.
 * Logs shadow disagreements in SHADOW; applies grudge/opinion shift only in LIVE.
 */
export function assignBlameForEvent(
  world: WorldState,
  observer: Character,
  effectEventId: string,
  maxDepth = 3
): BlameCandidateScore[] {
  const mode = getDepthFlag(world, 'causal_graph');
  if (mode === 'OFF' || !observer.isAlive) return [];

  const ancestry = getCausalAncestry(world, effectEventId, maxDepth);
  const edges = (world as WorldWithCausalGraph).causalEdges || [];
  const historyById = new Map((world.history || []).map((h) => [h.id, h]));
  const disp = getEffectiveDisposition(getOrCreateDisposition(observer, world));
  const threatBiasMult = 0.55 + disp.threat_bias * 0.9; // High threat_bias blames more readily

  const scores = new Map<string, BlameCandidateScore>();
  const addBlame = (actorId: string, delta: number, tag: CausalTag, sourceEventId: string) => {
    if (!actorId || actorId === observer.id) return;
    const prev = scores.get(actorId);
    if (!prev) {
      scores.set(actorId, { actorId, score: delta, primaryTag: tag, sourceEventId });
    } else {
      prev.score += delta;
      if (delta > 0.2) {
        prev.primaryTag = tag;
        prev.sourceEventId = sourceEventId;
      }
    }
  };

  for (const node of ancestry) {
    const ev = historyById.get(node.eventId);
    const weight = node.pathWeight * threatBiasMult;
    if (ev?.primaryActorId) addBlame(ev.primaryActorId, weight, node.tag, node.eventId);
    for (const e of edges) {
      if (e.causeEventId === node.eventId && e.actorIds) {
        for (const aid of e.actorIds) addBlame(aid, weight * 0.7, e.tag, node.eventId);
      }
    }
  }

  const ranked = Array.from(scores.values())
    .map((s) => ({ ...s, score: Math.round(clamp(s.score, 0, 2) * 1000) / 1000 }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);

  if (ranked.length === 0) return ranked;
  const top = ranked[0];
  const opinionDelta = -Math.round(clamp(top.score * 22, 2, 28));

  if (mode === 'SHADOW') {
    recordShadowDisagreement(world, {
      module: 'causal_graph',
      tick: getTick(world),
      year: world.currentYear || 1042,
      entityId: observer.id,
      seam: `assignBlame:${effectEventId}`,
      baseline: observer.opinions?.[top.actorId] ?? 0,
      proposed: clamp((observer.opinions?.[top.actorId] ?? 0) + opinionDelta, -100, 100),
      delta: opinionDelta,
      note: `blame:${top.actorId}:${top.primaryTag}`,
    });
    return ranked;
  }

  // LIVE: record grudge & opinion hit derived strictly from causal ancestry
  if (!observer.opinions) observer.opinions = {};
  observer.opinions[top.actorId] = clamp((observer.opinions[top.actorId] ?? 0) + opinionDelta, -100, 100);
  if (top.score >= 0.65) {
    if (!observer.grudges) observer.grudges = [];
    const already = observer.grudges.some((g) => g.targetId === top.actorId && g.reason.includes(top.primaryTag));
    if (!already) {
      observer.grudges.push({
        targetId: top.actorId,
        reason: `Blamed via causal ${top.primaryTag} chain (${top.sourceEventId})`,
        value: opinionDelta,
        months: 72,
      });
    }
  }
  return ranked;
}

export interface InferredCausalLink {
  causeEventId: string;
  tag: CausalTag;
  chainId?: string;
  weight: number;
  lagMonths: number;
}

interface CausalPatternRule {
  effectRx: RegExp;
  causeRx: RegExp;
  tag: CausalTag;
  maxYearsBack: number;
  weight: number;
}

const CAUSAL_PATTERN_RULES: readonly CausalPatternRule[] = [
  {
    effectRx: /\b(riot|uprising|revolt|rebellion|starv|famine|peasant)\b/i,
    causeRx: /\b(famine|blight|drought|flood|tax|extortion|embargo|sack|siege|debase|bankrupt)\b/i,
    tag: 'scarcity',
    maxYearsBack: 6,
    weight: 0.78,
  },
  {
    effectRx: /\b(civil war|liberty league|separatist|coup|abdicated|deposed|ultimatum|faction)\b/i,
    causeRx: /\b(tyranny|bankrupt|default|executed|trial|war|defeat|humiliat|schism|excommunicat|tax)\b/i,
    tag: 'legitimacy',
    maxYearsBack: 8,
    weight: 0.82,
  },
  {
    effectRx: /\b(feud|vendetta|duel|assassinat|murder|poison|plot|revenge|rivalry)\b/i,
    causeRx: /\b(assassinat|murder|executed|trial|betray|humiliat|insult|divorce|disinherit|partition|cadet|siege)\b/i,
    tag: 'coercion',
    maxYearsBack: 10,
    weight: 0.8,
  },
  {
    effectRx: /\b(war|invasion|battle|siege|raid|blockade|embargo)\b/i,
    causeRx: /\b(rivalry|insult|claim|border|embargo|assassinat|feud|alliance|coalition|tribute|schism)\b/i,
    tag: 'diplomacy',
    maxYearsBack: 6,
    weight: 0.76,
  },
  {
    effectRx: /\b(peace|truce|tribute|annex|vassal|alliance|pact)\b/i,
    causeRx: /\b(war|battle|siege|sack|exhaustion|marriage|bankrupt|coalition)\b/i,
    tag: 'diplomacy',
    maxYearsBack: 8,
    weight: 0.84,
  },
  {
    effectRx: /\b(bankrupt|default|debt|recoin|debase|tariff|tax relief)\b/i,
    causeRx: /\b(war|mercenary|siege|plague|famine|construction|grand project|embargo|tribute)\b/i,
    tag: 'extraction',
    maxYearsBack: 6,
    weight: 0.75,
  },
  {
    effectRx: /\b(plague|pestilence|quarantine|mortality|depopulat)\b/i,
    causeRx: /\b(siege|famine|trade|caravan|fleet|war|flood)\b/i,
    tag: 'contagion',
    maxYearsBack: 4,
    weight: 0.72,
  },
  {
    effectRx: /\b(schism|heresy|interdict|excommunicat|inquisit|crusade)\b/i,
    causeRx: /\b(investiture|tithe|sacrilege|heresy|schism|executed|blasphem|edict)\b/i,
    tag: 'faith',
    maxYearsBack: 10,
    weight: 0.8,
  },
  {
    effectRx: /\b(succession|coronation|regency|cadet branch|inheritance|partition|claimant)\b/i,
    causeRx: /\b(death|died|slain|assassinat|executed|abdicated|marriage|union|war)\b/i,
    tag: 'succession',
    maxYearsBack: 4,
    weight: 0.82,
  },
  {
    effectRx: /\b(bill|reform|charter|statute|edict|ratif|audit|codif)\b/i,
    causeRx: /\b(riot|unrest|revolt|bankrupt|default|famine|corruption|embezzl|schism|war|faction)\b/i,
    tag: 'governance',
    maxYearsBack: 6,
    weight: 0.68,
  },
  {
    effectRx: /\b(fleet|warship|shipyard|blockade|sea lane|naval|pirat)\b/i,
    causeRx: /\b(war|embargo|trade pact|raid|port|charter|coastal)\b/i,
    tag: 'maritime',
    maxYearsBack: 6,
    weight: 0.66,
  },
];

/**
 * Infers the strongest recent upstream causal event for a newly appended event
 * within the same realm or involving the same actors.
 */
export function inferCausalContext(
  world: WorldState,
  event: {
    id: string;
    year: number;
    month: number;
    category: string;
    title: string;
    description: string;
    realmId?: string;
    primaryActorId?: string;
    secondaryActorId?: string;
    recentLedger?: readonly CanonicalLedgerEntry[];
  }
): InferredCausalLink | null {
  const pool = event.recentLedger || world.canonicalLedger || [];
  if (pool.length === 0) return null;

  const effectText = `${event.title} ${event.description}`;
  const matchingRules = CAUSAL_PATTERN_RULES.filter((r) => r.effectRx.test(effectText));
  if (matchingRules.length === 0) return null;

  const curTick = event.year * 12 + event.month;
  const scanStart = Math.max(0, pool.length - 120);
  let best: { score: number; link: InferredCausalLink } | null = null;

  for (let i = pool.length - 1; i >= scanStart; i--) {
    const cand = pool[i];
    if (!cand || cand.id === event.id) continue;
    const candTick = cand.year * 12 + (cand.month || 1);
    const lagMonths = curTick - candTick;
    if (lagMonths < 0) continue;

    const sameRealm = Boolean(event.realmId && cand.realmId === event.realmId);
    const sharedActor = Boolean(
      (event.primaryActorId &&
        (cand.primaryActorId === event.primaryActorId ||
          cand.secondaryActorId === event.primaryActorId)) ||
        (event.secondaryActorId &&
          (cand.primaryActorId === event.secondaryActorId ||
            cand.secondaryActorId === event.secondaryActorId))
    );
    if (!sameRealm && !sharedActor) continue;

    const candText = `${cand.title} ${cand.description}`;
    for (const rule of matchingRules) {
      if (lagMonths > rule.maxYearsBack * 12) continue;
      if (!rule.causeRx.test(candText)) continue;
      const recencyFactor = 1 - Math.min(0.6, lagMonths / Math.max(12, rule.maxYearsBack * 18));
      const actorBoost = sharedActor ? 0.14 : 0;
      const realmBoost = sameRealm ? 0.1 : 0;
      const sevBoost = cand.severity === 'landmark' ? 0.14 : cand.severity === 'major' ? 0.08 : 0;
      const score = rule.weight * recencyFactor + actorBoost + realmBoost + sevBoost;
      if (!best || score > best.score) {
        best = {
          score,
          link: {
            causeEventId: cand.id,
            tag: rule.tag,
            chainId: cand.chainId || `chain_${cand.id}`,
            weight: Math.round(clamp01(Math.min(0.95, rule.weight * (0.75 + recencyFactor * 0.3))) * 1000) / 1000,
            lagMonths,
          },
        };
      }
    }
  }

  return best && best.score >= 0.42 ? best.link : null;
}

/**
 * Returns all causal edges matching a given CausalTag for background chain filtering.
 */
export function filterCausalChainsByTag(world: WorldState, tag: CausalTag): CausalEdge[] {
  const edges = ((world as WorldWithCausalGraph).causalEdges || []) as CausalEdge[];
  return edges.filter((e) => e.tag === tag);
}

/**
 * Summarizes downstream and upstream causal footprint of a given event.
 */
export function getCausalOutcomeSummary(
  world: WorldState,
  eventId: string
): {
  ancestors: CausalAncestryNode[];
  downstreamCount: number;
  dominantTag?: CausalTag;
  centrality: number;
} {
  const edges = ((world as WorldWithCausalGraph).causalEdges || []) as CausalEdge[];
  const ancestors = getCausalAncestry(world, eventId, 4);
  const downstream = edges.filter((e) => e.causeEventId === eventId);
  const centrality = computeCausalCentrality(world).get(eventId) ?? 0;
  const tagWeights = new Map<CausalTag, number>();
  for (const e of [...ancestors, ...downstream]) {
    tagWeights.set(e.tag, (tagWeights.get(e.tag) || 0) + ('pathWeight' in e ? e.pathWeight : e.weight));
  }
  let dominantTag: CausalTag | undefined;
  let maxW = 0;
  for (const [t, w] of tagWeights.entries()) {
    if (w > maxW) {
      maxW = w;
      dominantTag = t;
    }
  }
  return {
    ancestors,
    downstreamCount: downstream.length,
    dominantTag,
    centrality,
  };
}

/**
 * Bounded, deterministic procedural outcome propagator triggered by major/landmark
 * causal edges. Never mutates simulation state in OFF or SHADOW modes.
 */
export function propagateProceduralOutcomes(
  world: WorldState,
  event: {
    id: string;
    title: string;
    realmId?: string;
    primaryActorId?: string;
    secondaryActorId?: string;
    category?: string;
    severity?: LedgerSeverity;
  },
  edge: CausalEdge
): { applied: boolean; effects: string[] } {
  const mode = getDepthFlag(world, 'causal_graph');
  if (mode === 'OFF') return { applied: false, effects: [] };

  const effects: string[] = [];
  const realm = event.realmId ? (world.realms || []).find((r) => r.id === event.realmId) : undefined;
  const actor = event.primaryActorId
    ? (world.characters || []).find((c) => c.id === event.primaryActorId && c.isAlive !== false)
    : undefined;
  const severityMult = event.severity === 'landmark' ? 1.0 : event.severity === 'major' ? 0.65 : 0.35;
  const intensity = clamp01(edge.weight * severityMult);

  if (mode === 'SHADOW') {
    recordShadowDisagreement(world, {
      module: 'causal_graph',
      tick: getTick(world),
      year: world.currentYear || 1042,
      entityId: event.realmId || event.primaryActorId || event.id,
      seam: `propagate:${edge.tag}`,
      baseline: 0,
      proposed: Math.round(intensity * 100) / 100,
      delta: Math.round(intensity * 100) / 100,
      note: `cause=${edge.causeEventId}`,
    });
    return { applied: false, effects: [`shadow:${edge.tag}`] };
  }

  // LIVE bounded procedural outcomes keyed by causal tag
  const realmBurgs = realm
    ? (world.burgs || []).filter((b) => b.stateId === realm.id)
    : [];
  const capBurg = realm
    ? realmBurgs.find((b) => b.id === realm.capitalBurgId) || realmBurgs[0]
    : undefined;

  // Queue delayed ripple directly on world.pendingRipples (avoids circular imports with consequenceDensityEngine)
  const queueRipple = (
    channel: 'subsistence' | 'extraction' | 'dignity' | 'autonomy' | 'fairness',
    delta: number,
    delayMonths: number,
    targetBurgId?: string
  ) => {
    if (!world.pendingRipples) world.pendingRipples = [];
    const rid = `rip_${event.id}_${channel}_${delayMonths}`;
    if (world.pendingRipples.some((r) => r.id === rid)) return;
    world.pendingRipples.push({
      id: rid,
      sourceEventId: event.id,
      targetBurgId,
      targetRealmId: targetBurgId ? undefined : realm?.id,
      tag: edge.tag,
      channel,
      delta: clamp(Math.round(delta * 100) / 100, -1, 1),
      delayMonths,
      dueTick: getTick(world) + delayMonths,
      applied: false,
    });
    effects.push(`ripple:${channel}:${delta > 0 ? '+' : ''}${Math.round(delta * 100) / 100}`);
  };

  switch (edge.tag) {
    case 'scarcity':
      queueRipple('subsistence', 0.35 * intensity, 2, capBurg?.id);
      queueRipple('fairness', 0.2 * intensity, 4, capBurg?.id);
      break;
    case 'coercion':
      queueRipple('dignity', 0.3 * intensity, 1, capBurg?.id);
      if (actor) {
        actor.stress = clamp(Math.round(((actor.stress || 0) + 6 * intensity) * 10) / 10, 0, 300);
        effects.push('actor:stress');
      }
      if (event.secondaryActorId && actor) {
        assignBlameForEvent(world, actor, event.id, 3);
        effects.push('actor:blame');
      }
      break;
    case 'contagion':
      queueRipple('subsistence', 0.25 * intensity, 3, capBurg?.id);
      if (realm) {
        realm.warExhaustion = clamp(Math.round(((realm.warExhaustion || 0) + 3 * intensity) * 10) / 10, 0, 100);
        effects.push('realm:exhaustion');
      }
      break;
    case 'extraction':
      queueRipple('extraction', 0.32 * intensity, 2, capBurg?.id);
      queueRipple('fairness', 0.18 * intensity, 5, capBurg?.id);
      break;
    case 'legitimacy':
    case 'succession':
      queueRipple('autonomy', 0.28 * intensity, 2, capBurg?.id);
      if (realm) {
        const est = world.estatesByRealm?.[realm.id]?.estates?.Nobility;
        if (est) {
          est.loyalty = clamp(Math.round((est.loyalty - 4 * intensity) * 10) / 10, 0, 100);
          effects.push('nobility:loyalty');
        }
      }
      break;
    case 'faith':
      if (realm) {
        const clergy = world.estatesByRealm?.[realm.id]?.estates?.Clergy;
        if (clergy) {
          clergy.loyalty = clamp(Math.round((clergy.loyalty - 5 * intensity) * 10) / 10, 0, 100);
          effects.push('clergy:loyalty');
        }
        queueRipple('dignity', 0.22 * intensity, 3, capBurg?.id);
      }
      break;
    case 'diplomacy':
    case 'maritime':
      if (realm) {
        const burghers = world.estatesByRealm?.[realm.id]?.estates?.Burghers;
        if (burghers) {
          const shift = /peace|alliance|pact/i.test(event.title) ? 3 * intensity : -3 * intensity;
          burghers.loyalty = clamp(Math.round((burghers.loyalty + shift) * 10) / 10, 0, 100);
          effects.push('burghers:loyalty');
        }
      }
      break;
    case 'governance':
      queueRipple('fairness', -0.18 * intensity, 3, capBurg?.id);
      break;
    case 'obligation':
    case 'kinship':
    case 'dynasty':
    case 'reputation':
    case 'information':
      if (actor) {
        actor.prestige = Math.max(0, Math.round((actor.prestige || 0) + (edge.tag === 'reputation' ? 12 : 6) * intensity));
        effects.push('actor:prestige');
      }
      break;
  }

  return { applied: effects.length > 0, effects };
}