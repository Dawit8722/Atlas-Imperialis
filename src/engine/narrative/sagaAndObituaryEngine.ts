// src/engine/narrative/sagaAndObituaryEngine.ts
// WN2: Multi-event Saga Arc miner extending discoverCausalMotifs.
// WN3: Deterministic obituary & epithet fact aggregator at character death.

import type { Character, WorldState } from '../../types/world';
import { discoverCausalMotifs } from '../affordanceGenerator';
import { queryLedger } from '../canonicalLedgerEngine';
import { computeCharacterStats } from '../fantasyTables';

export interface SagaArc {
  id: string;
  arcType: 'rise_and_fall' | 'scarcity_to_uprising' | 'betrayal_and_vengeance' | 'faith_and_schism' | 'causal_motif';
  title: string;
  spanYears: [number, number];
  eventIds: string[];
  realmId?: string;
  summary: string;
  significance: number;
}

/**
 * WN2: Mines recurring multi-event causal saga arcs from canonicalLedger & causalEdges.
 */
export function mineSagaArcs(world: WorldState, maxArcs = 8): SagaArc[] {
  const arcs: SagaArc[] = [];
  const motifs = discoverCausalMotifs(world, 2);

  for (let i = 0; i < motifs.length && arcs.length < maxArcs; i++) {
    const m = motifs[i];
    const sigLower = m.signature.toLowerCase();
    let arcType: SagaArc['arcType'] = 'causal_motif';
    if (sigLower.includes('scarcity') && (sigLower.includes('coercion') || sigLower.includes('legitimacy'))) {
      arcType = 'scarcity_to_uprising';
    } else if (sigLower.includes('reputation') || sigLower.includes('kinship')) {
      arcType = 'betrayal_and_vengeance';
    } else if (sigLower.includes('faith')) {
      arcType = 'faith_and_schism';
    } else if (sigLower.includes('succession') || sigLower.includes('diplomacy')) {
      arcType = 'rise_and_fall';
    }
    arcs.push({
      id: `saga_motif_${i}_${m.signature.replace(/[^a-z0-9]+/gi, '_')}`,
      arcType,
      title: m.signature.replace(/\s*->\s*/g, ' → '),
      spanYears: [m.sampleYear || (world.currentYear || 1042) - 5, m.sampleYear || (world.currentYear || 1042)],
      eventIds: [],
      summary: `Recurring chain observed ${m.support} times (latest ${m.sampleYear || world.currentYear} AC): ${m.signature}.`,
      significance: Math.min(100, 40 + m.support * 12),
    });
  }

  // Also mine realm-level multi-event arcs directly from ledger chains
  const chainMap = world.ledgerChainIndex || {};
  const ledger = world.canonicalLedger || [];
  const idIndex = world.ledgerIdIndex || {};
  for (const [chainId, evIds] of Object.entries(chainMap)) {
    if (evIds.length < 3 || arcs.length >= maxArcs) continue;
    const entries = evIds
      .map((id) => ledger[idIndex[id]])
      .filter((e): e is NonNullable<typeof e> => Boolean(e))
      .sort((a, b) => a.year - b.year || a.month - b.month);
    if (entries.length < 3) continue;
    const first = entries[0];
    const last = entries[entries.length - 1];
    arcs.push({
      id: `saga_chain_${chainId}`,
      arcType: first.rootCauseTag === 'scarcity' ? 'scarcity_to_uprising' : 'rise_and_fall',
      title: `${first.title} → ${last.title}`,
      spanYears: [first.year, last.year],
      eventIds: entries.map((e) => e.id),
      realmId: first.realmId,
      summary: `A ${Math.max(1, last.year - first.year + 1)}-year arc linking ${entries.length} chronicle events from "${first.title}" (${first.year} AC) to "${last.title}" (${last.year} AC).`,
      significance: Math.min(100, 50 + entries.length * 8),
    });
  }

  arcs.sort((a, b) => b.significance - a.significance);
  return arcs.slice(0, maxArcs);
}

/**
 * WN3: Aggregates deterministic ledger facts upon character death to generate
 * a concise historical obituary and epithet (never calls an LLM).
 */
export function generateObituaryAndEpithet(
  world: WorldState,
  character: Character,
  causeOfDeath?: string
): {
  epithet: string;
  obituaryFacts: NonNullable<Character['obituaryFacts']>;
} {
  const curYear = world.currentYear || 1042;
  const resolvedCause = causeOfDeath || character.causeOfDeath || 'natural causes';
  const charEvents = queryLedger(world, { actorId: character.id, limit: 60 });
  const warsFought = charEvents.filter((e) => e.category === 'War & Conquest' || e.category === 'Battle').length;
  const battlesWon = charEvents.filter(
    (e) => e.category === 'Battle' && /victory|triumph|won|routed|captured/i.test(`${e.title} ${e.description}`)
  ).length;
  const reforms = charEvents.filter((e) => /reform|assize|charter|law|academy|codex/i.test(`${e.title} ${e.description}`)).length;
  const betrayals = charEvents.filter((e) => /oathbreak|trucebreak|treason|assassinat/i.test(`${e.title} ${e.description}`)).length;
  const piousActs = charEvents.filter((e) => /abbey|cathedral|synod|prayer|pilgrim/i.test(`${e.title} ${e.description}`)).length;

  const reignYears = Math.min(45, Math.max(1, (character.age || 35) - 18));
  const stats = computeCharacterStats(character);

  let epithet = character.epithet || '';
  if (!epithet) {
    if ((character.oathbreakerUntilYear || 0) >= curYear || betrayals >= 2) epithet = 'the Oathbreaker';
    else if (battlesWon >= 3 || stats.martial >= 16) epithet = 'the Ironhanded';
    else if (reforms >= 2 || stats.stewardship >= 15) epithet = 'the Lawgiver';
    else if (piousActs >= 2 || (character.piety || 0) >= 160) epithet = 'the Pious';
    else if (reignYears >= 30) epithet = 'the Long-Reigning';
    else if (warsFought >= 3) epithet = 'the Undaunted';
    else if (stats.learning >= 15) epithet = 'the Wise';
    else if ((character.age || 40) < 28) epithet = 'the Young';
    else epithet = 'the Remembered';
  }

  const majorDeeds = charEvents
    .filter((e) => e.severity === 'major' || e.severity === 'landmark')
    .slice(0, 4)
    .map((e) => `${e.year} AC: ${e.title}`);

  const summary = `${character.name} ${epithet} passed in ${curYear} AC of ${resolvedCause} after ${reignYears} year${reignYears === 1 ? '' : 's'} of active station (${warsFought} war${warsFought === 1 ? '' : 's'}, ${battlesWon} notable victor${battlesWon === 1 ? 'y' : 'ies'}).`;

  const obituaryFacts: NonNullable<Character['obituaryFacts']> = {
    year: curYear,
    causeOfDeath: resolvedCause,
    reignYears,
    warsFought,
    battlesWon,
    majorDeeds,
    summary,
  };

  character.epithet = epithet;
  character.obituaryFacts = obituaryFacts;
  return { epithet, obituaryFacts };
}
