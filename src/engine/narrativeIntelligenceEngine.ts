// src/engine/narrativeIntelligenceEngine.ts
import type { Character, HistoricalEvent, WorldState } from '../types/world';
import { computeCausalCentrality, getCausalAncestry } from './causalGraphEngine';
import { discoverCausalMotifs, type DiscoveredMotif } from './affordanceGenerator';
import { getOrCreateDisposition } from './dispositionEngine';
import { clamp01, getDepthFlag, recordShadowDisagreement } from './proceduralDepthCore';

export interface SignificanceBreakdown {
  eventId: string;
  surprise: number;
  causalCentrality: number;
  fortuneReversal: number;
  personaDissonance: number;
  motifRecurrence: number;
  rarity: number;
  totalScore: number; // [0, 100]
}

export interface NarrativeAbsenceNote {
  code: string;
  expectedMetric: string;
  observedMetric: string;
  summary: string;
}

const DEFAULT_WEIGHTS = {
  surprise: 0.18,
  causalCentrality: 0.26,
  fortuneReversal: 0.18,
  personaDissonance: 0.14,
  motifRecurrence: 0.10,
  rarity: 0.14,
};

/**
 * Scores a single historical event purely from structural graph/distribution signals.
 * Zero proper nouns or authored story checks.
 */
export function scoreEventNarrativeSignificance(
  ev: HistoricalEvent,
  world: WorldState,
  precomputed?: {
    centrality?: Map<string, number>;
    categoryCounts?: Map<string, number>;
    totalEvents?: number;
    charById?: Map<string, Character>;
    motifs?: DiscoveredMotif[];
  }
): SignificanceBreakdown {
  const centralityMap = precomputed?.centrality ?? computeCausalCentrality(world);
  const allEvents = world.history || [];
  const totalEvents = Math.max(1, precomputed?.totalEvents ?? allEvents.length);

  let catCount = precomputed?.categoryCounts?.get(ev.category);
  if (catCount === undefined) {
    catCount = allEvents.filter((h) => h.category === ev.category).length;
  }

  // 1. Rarity (inverse log frequency of event category)
  const catFreq = clamp01(catCount / totalEvents);
  const rarity = clamp01(1 - Math.sqrt(catFreq));

  // 2. Causal Centrality from D3 graph
  const causalCentrality = clamp01(centralityMap.get(ev.id) ?? 0);

  // 3. Surprise (ancestry depth / cross-realm disruption)
  const ancestry = getCausalAncestry(world, ev.id, 3);
  const surprise = clamp01(
    (ancestry.length >= 2 ? 0.55 : ancestry.length === 1 ? 0.3 : 0.15) +
      (ev.category === 'Great Cataclysm' || ev.category === 'Religious Schism' || ev.category === 'Assassination' ? 0.4 : 0)
  );

  // 4. Fortune Reversal (high-severity loss/gain/title shift)
  const hasCasualties = Boolean(ev.meta && Number(ev.meta.totalCasualties || 0) > 0);
  const isReversalCat =
    ev.category === 'Coronation' ||
    ev.category === 'Death' ||
    ev.category === 'Justice & Trials' ||
    ev.category === 'Assassination';
  const fortuneReversal = clamp01(
    (isReversalCat ? 0.55 : 0.2) +
      (hasCasualties ? 0.35 : 0) +
      (ev.warRecord?.territoryChanged ? 0.4 : 0)
  );

  // 5. Persona Dissonance from D1 (high gap between public & private behavior)
  const charById = precomputed?.charById;
  const actor = ev.primaryActorId
    ? charById
      ? charById.get(ev.primaryActorId)
      : (world.characters || []).find((c) => c.id === ev.primaryActorId)
    : undefined;
  const personaDissonance = actor
    ? clamp01(getOrCreateDisposition(actor, world).personaGap * 1.6)
    : 0;

  // 6. Motif Recurrence from D6 discovered 2-step subgraphs
  const motifs = precomputed?.motifs ?? discoverCausalMotifs(world, 2);
  const tagHit = ev.rootCauseTag && motifs.some((m) => m.signature.includes(String(ev.rootCauseTag)));
  const motifRecurrence = tagHit ? 0.85 : clamp01(motifs.length > 0 && ancestry.length > 0 ? 0.35 : 0);

  const weighted =
    DEFAULT_WEIGHTS.surprise * surprise +
    DEFAULT_WEIGHTS.causalCentrality * causalCentrality +
    DEFAULT_WEIGHTS.fortuneReversal * fortuneReversal +
    DEFAULT_WEIGHTS.personaDissonance * personaDissonance +
    DEFAULT_WEIGHTS.motifRecurrence * motifRecurrence +
    DEFAULT_WEIGHTS.rarity * rarity;

  return {
    eventId: ev.id,
    surprise: Math.round(surprise * 1000) / 1000,
    causalCentrality: Math.round(causalCentrality * 1000) / 1000,
    fortuneReversal: Math.round(fortuneReversal * 1000) / 1000,
    personaDissonance: Math.round(personaDissonance * 1000) / 1000,
    motifRecurrence: Math.round(motifRecurrence * 1000) / 1000,
    rarity: Math.round(rarity * 1000) / 1000,
    totalScore: Math.round(clamp01(weighted) * 1000) / 10, // [0, 100]
  };
}

export interface NarrativeScoringBundle {
  centrality: Map<string, number>;
  categoryCounts: Map<string, number>;
  totalEvents: number;
  charById: Map<string, Character>;
  motifs: DiscoveredMotif[];
}

/**
 * Precomputes graph centrality, category frequencies, character lookup, and motifs once
 * per chronicle compile. Returns undefined immediately when narrative_editor is OFF.
 */
export function buildNarrativeScoringBundle(
  world: WorldState | undefined,
  charById?: Map<string, Character>
): NarrativeScoringBundle | undefined {
  if (!world) return undefined;
  if (getDepthFlag(world, 'narrative_editor') === 'OFF') return undefined;

  const allEvents = world.history || [];
  const categoryCounts = new Map<string, number>();
  for (const ev of allEvents) {
    categoryCounts.set(ev.category, (categoryCounts.get(ev.category) || 0) + 1);
  }
  const resolvedChars =
    charById ?? new Map((world.characters || []).map((c) => [c.id, c]));

  return {
    centrality: computeCausalCentrality(world),
    categoryCounts,
    totalEvents: Math.max(1, allEvents.length),
    charById: resolvedChars,
    motifs: discoverCausalMotifs(world, 2),
  };
}

/**
 * Returns additive editorial salience adjustment for chronicle selection.
 * OFF -> 0, SHADOW -> logs disagreement & returns 0, LIVE -> returns scaled boost.
 */
export function evaluateNarrativeSalienceBonus(
  ev: HistoricalEvent,
  world: WorldState | undefined,
  baselineScore: number,
  precomputed?: NarrativeScoringBundle
): number {
  if (!world) return 0;
  const mode = getDepthFlag(world, 'narrative_editor');
  if (mode === 'OFF') return 0;

  const bd = scoreEventNarrativeSignificance(ev, world, precomputed);
  const bonus = Math.round(bd.totalScore * 0.65);

  if (mode === 'SHADOW') {
    recordShadowDisagreement(world, {
      module: 'narrative_editor',
      tick: (world.currentYear || 1042) * 12 + (world.month || 1),
      year: world.currentYear || 1042,
      entityId: ev.id,
      seam: 'eventSalience',
      baseline: baselineScore,
      proposed: baselineScore + bonus,
      delta: bonus,
      note: `cent=${bd.causalCentrality},gap=${bd.personaDissonance}`,
    });
    return 0;
  }
  return bonus;
}

/**
 * Negative-space detection: identifies statistically expected events that DID NOT occur.
 */
export function detectNarrativeAbsences(
  world: WorldState,
  windowEvents: HistoricalEvent[],
  startYear: number,
  endYear: number
): NarrativeAbsenceNote[] {
  const mode = getDepthFlag(world, 'narrative_editor');
  if (mode === 'OFF') return [];

  const spanYears = Math.max(1, endYear - startYear + 1);
  const notes: NarrativeAbsenceNote[] = [];
  const realms = world.realms || [];
  const burgs = world.burgs || [];

  // 1. High AE / rivalries with zero pitched battles
  let highAERelPairs = 0;
  for (const r of realms) {
    const aeRow = world.aggressiveExpansion?.[r.id];
    if (!aeRow) continue;
    for (const val of Object.values(aeRow)) {
      if ((val || 0) >= 35) highAERelPairs++;
    }
  }
  const battleCount = windowEvents.filter((e) => e.category === 'Battle' || Boolean(e.warRecord)).length;
  if (spanYears >= 5 && highAERelPairs >= 2 && battleCount === 0) {
    notes.push({
      code: 'cold_standoff',
      expectedMetric: `${highAERelPairs} high-AE tensions`,
      observedMetric: '0 formal wars/battles',
      summary: `Despite ${highAERelPairs} elevated expansion rivalries over ${spanYears} years, no power crossed into open battle — an unusually prolonged cold standoff.`,
    });
  }

  // 2. Widespread food distress with zero riots / uprisings
  const famineBurgs = burgs.filter((b) => b.isStarving || b.foodSecurity === 'FAMINE' || b.foodSecurity === 'RATIONED').length;
  const unrestEvents = windowEvents.filter((e) => /riot|uprising|revolt|protest/i.test(`${e.title} ${e.description}`)).length;
  if (famineBurgs >= Math.max(2, Math.ceil(burgs.length * 0.2)) && unrestEvents === 0) {
    notes.push({
      code: 'silent_scarcity',
      expectedMetric: `${famineBurgs} food-stressed settlements`,
      observedMetric: '0 logged riots/uprisings',
      summary: `Although ${famineBurgs} settlements endured rationed or famine-tier granaries, no open bread riot or uprising erupted in the annals.`,
    });
  }

  // 3. Long span with zero sovereign assassinations despite many exposed plots/secrets
  const activeSecrets = (world.characters || []).filter(
    (c) => c.isAlive !== false && c.darkSecret && c.darkSecret !== 'None'
  ).length;
  const murders = windowEvents.filter((e) => e.category === 'Assassination').length;
  if (spanYears >= 10 && activeSecrets >= 12 && murders === 0) {
    notes.push({
      code: 'unbroken_peace_at_court',
      expectedMetric: `${activeSecrets} live court secrets`,
      observedMetric: '0 assassinations',
      summary: `Across ${spanYears} years and ${activeSecrets} recorded court secrets, no assassination successfully breached the sovereign inner circle.`,
    });
  }

  // 4. Elevated debasement with zero defaults/bankruptcies
  const debasedCount = Object.values(world.economy?.realmCoinPurity || {}).filter((p) => p < 0.92).length;
  const bankruptcies = realms.filter((r) => (r.budget?.bankruptcyUntilYear || 0) >= endYear).length;
  if (debasedCount >= 2 && bankruptcies === 0) {
    notes.push({
      code: 'averted_default',
      expectedMetric: `${debasedCount} debased mints`,
      observedMetric: '0 crown bankruptcies',
      summary: `${debasedCount} realms circulated debased coinage below 92% purity without triggering a single formal sovereign default.`,
    });
  }

  return notes;
}

/**
 * Renders an optional Folio VII appendix listing discovered causal motifs & negative-space notes.
 */
export function renderNarrativeIntelligenceAppendix(
  world: WorldState,
  windowEvents: HistoricalEvent[],
  startYear: number,
  endYear: number
): string {
  const mode = getDepthFlag(world, 'narrative_editor');
  if (mode !== 'LIVE') return '';

  const motifs = discoverCausalMotifs(world, 2)
    .filter((m) => (m.sampleYear || 0) <= endYear)
    .slice(0, 5);
  const absences = detectNarrativeAbsences(world, windowEvents, startYear, endYear);
  if (motifs.length === 0 && absences.length === 0) return '';

  const parts: string[] = [];
  const ABSENCE_LABELS: Record<string, string> = {
    cold_standoff: 'Prolonged Cold Standoff',
    silent_scarcity: 'Silent Scarcity',
    unbroken_peace_at_court: 'Unbroken Peace at Court',
    averted_default: 'Averted Sovereign Default',
  };
  if (motifs.length > 0) {
    parts.push(
      `### Discovered Structural Motifs\n${motifs
        .map((m) => `- **${m.signature.replace(/\s*->\s*/g, ' fueling ')}** (*${m.support} occurrences*, latest ${m.sampleYear} AC)`)
        .join('\n')}`
    );
  }
  if (absences.length > 0) {
    parts.push(
      `### Notable Absences (Negative-Space Audit)\n${absences
        .map((a) => `- **${ABSENCE_LABELS[a.code] || a.code.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}** (*expected via ${a.expectedMetric}; observed ${a.observedMetric}*): ${a.summary}`)
        .join('\n')}`
    );
  }
  return `\n\n${parts.join('\n\n')}`;
}