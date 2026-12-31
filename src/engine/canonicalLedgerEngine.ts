// src/engine/canonicalLedgerEngine.ts
// Immutable, all-encompassing, append-only canonical ledger with automatic background
// tagging, event-chain linking, indexed filtering, and chronicle projection.
import type {
  CanonicalLedgerEntry,
  CausalTag,
  LedgerIntegrityReport,
  LedgerQueryFilter,
  LedgerSeverity,
} from '../types/depth';

// PERF4: intern low-cardinality ledger strings (category, sourceSystem, severity,
// tags, realmId, rootCauseTag). 100k+ entries otherwise each hold fresh copies of
// the same handful of strings. Value-identical: JSON, deepEqual and determinism
// are unchanged. Pool is capped so exotic modded tags can't grow it unbounded.
const LEDGER_STRING_POOL = new Map<string, string>();
const LEDGER_POOL_MAX = 4096;
function internLedgerString<T extends string>(s: T): T {
  const hit = LEDGER_STRING_POOL.get(s);
  if (hit !== undefined) return hit as T;
  if (LEDGER_STRING_POOL.size >= LEDGER_POOL_MAX) return s;
  LEDGER_STRING_POOL.set(s, s);
  return s;
}
import type { HistoricalEvent, WorldState } from '../types/world';
import {
  getCausalAncestry,
  inferCausalContext,
  propagateProceduralOutcomes,
  recordCausalEdge,
} from './causalGraphEngine';
import { nextDeterministicId } from './proceduralDepthCore';
import { freezeIdentitySnapshot } from './identitySnapshot';

const SEVERITY_ORDER: Record<LedgerSeverity, number> = {
  minor: 0,
  notable: 1,
  major: 2,
  landmark: 3,
};

function normalizeTagToken(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9:_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function freezeMeta(
  meta: Record<string, unknown> | undefined
): Readonly<Record<string, unknown>> | undefined {
  if (!meta) return undefined;
  const shallow: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      shallow[k] = Object.freeze({ ...(v as Record<string, unknown>) });
    } else if (Array.isArray(v)) {
      shallow[k] = Object.freeze([...v]);
    } else {
      shallow[k] = v;
    }
  }
  return Object.freeze(shallow);
}

export function inferEventSeverity(ev: {
  category?: string;
  id?: string;
  title?: string;
  description?: string;
  warRecord?: unknown;
  meta?: Record<string, unknown>;
}): LedgerSeverity {
  if (ev.warRecord) return 'landmark';
  const cat = String(ev.category || '');
  const id = String(ev.id || '').toLowerCase();
  const text = `${ev.title || ''} ${ev.description || ''}`;

  if (
    cat === 'Great Cataclysm' ||
    cat === 'Religious Schism' ||
    id === 'hist_1' ||
    id === 'hist_2' ||
    id.startsWith('hist_war_end') ||
    id.startsWith('hist_cw_') ||
    id.startsWith('hist_palace_coup') ||
    id.startsWith('hist_founding') ||
    (cat === 'Coronation' && ev.meta?.isSovereign !== false) ||
    /\b(black death|great plague|civil war|schism|crown fallen|dynasty extinguished|imperial union|sack of)\b/i.test(text)
  ) {
    return 'landmark';
  }
  if (
    cat === 'Assassination' ||
    cat === 'Battle' ||
    cat === 'War & Conquest' ||
    cat === 'Justice & Trials' ||
    id.startsWith('hist_war_decl') ||
    id.startsWith('hist_peace') ||
    id.startsWith('hist_battle') ||
    id.startsWith('hist_siege') ||
    id.startsWith('hist_succ') ||
    id.startsWith('hist_exec') ||
    id.startsWith('hist_trial') ||
    id.startsWith('hist_revolt') ||
    id.startsWith('hist_bankrupt') ||
    /\b(rebellion|uprising|bread riot|bankrupt|default|treason|executed|assassinat|alliance|treaty|embargo|tribute|cadet branch|abdicated|seceded)\b/i.test(text)
  ) {
    return 'major';
  }
  if (
    cat === 'Diplomacy' ||
    cat === 'Dynastic Drama' ||
    cat === 'Death' ||
    id.startsWith('hist_marriage') ||
    id.startsWith('hist_charter') ||
    id.startsWith('hist_bill') ||
    id.startsWith('hist_ai_') ||
    id.startsWith('hist_fleet') ||
    /\b(marriage|betrothal|bill|reform|charter|trade pact|subsidy|envoy|warship|fleet|coinage|famine|drought|flood|plague)\b/i.test(text)
  ) {
    return 'notable';
  }
  return 'minor';
}

export function inferSourceSystem(ev: {
  id?: string;
  category?: string;
  sourceSystem?: string;
  title?: string;
}): string {
  if (ev.sourceSystem) return ev.sourceSystem;
  const id = String(ev.id || '').toLowerCase();
  if (id.startsWith('hist_ai_')) return 'ai_autonomy';
  if (id.startsWith('hist_causal_')) return 'causal_engine';
  if (id.startsWith('hist_war') || id.startsWith('hist_battle') || id.startsWith('hist_siege') || id.startsWith('hist_merc')) return 'warfare';
  if (id.startsWith('hist_naval') || id.startsWith('hist_fleet') || id.startsWith('hist_ship')) return 'naval';
  if (id.startsWith('hist_trial') || id.startsWith('hist_exec') || id.startsWith('hist_crime')) return 'justice';
  if (id.startsWith('hist_marriage') || id.startsWith('hist_cadet') || id.startsWith('hist_birth') || id.startsWith('hist_succ')) return 'dynasty';
  if (id.startsWith('hist_bill') || id.startsWith('hist_reform') || id.startsWith('hist_gov')) return 'governance';
  if (id.startsWith('hist_econ') || id.startsWith('hist_bank') || id.startsWith('hist_recoin') || id.startsWith('hist_trade') || id.startsWith('hist_embargo')) return 'economy';
  if (id.startsWith('hist_rel') || id.startsWith('hist_schism') || id.startsWith('hist_heresy')) return 'religion';
  if (id.startsWith('hist_ce_') || id.startsWith('ce_')) return 'chronicle_events';
  if (ev.category === 'Battle' || ev.category === 'War & Conquest') return 'warfare';
  if (ev.category === 'Justice & Trials') return 'justice';
  if (ev.category === 'Religious Schism') return 'religion';
  if (ev.category === 'Diplomacy') return 'diplomacy';
  if (ev.category === 'Dynastic Drama' || ev.category === 'Coronation') return 'dynasty';
  if (ev.category === 'Great Cataclysm') return 'environment';
  return 'world_simulation';
}

/**
 * Assigns structured background tags for fast, accurate filtering of event chains.
 */
export function inferEventTags(
  ev: {
    id?: string;
    year: number;
    category: string;
    title: string;
    description: string;
    primaryActorId?: string;
    secondaryActorId?: string;
    realmId?: string;
    rootCauseTag?: string;
    chainId?: string;
    causeEventId?: string;
    sourceSystem?: string;
    severity: LedgerSeverity;
    warRecord?: unknown;
    tags?: readonly string[];
  }
): readonly string[] {
  const tags = new Set<string>();
  const add = (t: string | undefined) => {
    if (!t) return;
    const norm = normalizeTagToken(t);
    if (norm) tags.add(norm);
  };

  for (const existing of ev.tags || []) add(existing);

  const text = `${ev.title || ''} ${ev.description || ''}`.toLowerCase();
  const id = String(ev.id || '').toLowerCase();
  const cat = String(ev.category || '').toLowerCase();

  add(`severity:${ev.severity}`);
  add(`source:${ev.sourceSystem || inferSourceSystem(ev)}`);
  add(`era:${Math.floor((ev.year || 1042) / 50) * 50}`);
  if (ev.realmId) add(`realm:${ev.realmId}`);
  if (ev.primaryActorId) add(`actor:${ev.primaryActorId}`);
  if (ev.secondaryActorId) add(`actor:${ev.secondaryActorId}`);
  if (ev.rootCauseTag) add(`cause:${ev.rootCauseTag}`);
  if (ev.chainId) add(`chain:${ev.chainId}`);
  if (ev.causeEventId) add('has_cause');

  // Domain & thematic tags
  if (ev.warRecord || cat.includes('war') || cat === 'battle' || id.startsWith('hist_war') || id.startsWith('hist_battle') || id.startsWith('hist_siege')) {
    add('domain:war');
  }
  if (cat === 'diplomacy' || /\b(treaty|alliance|pact|envoy|subsidy|tribute|truce|rivalry|coalition)\b/.test(text)) {
    add('domain:diplomacy');
  }
  if (cat.includes('dynast') || cat === 'coronation' || cat === 'death' || /\b(marriage|heir|succession|cadet branch|dynast|birth|coronation|abdicated|house)\b/.test(text)) {
    add('domain:dynasty');
  }
  if (cat.includes('justice') || /\b(trial|executed|hanged|beheaded|crime|verdict|imprisoned|banished|treason|embezzl)\b/.test(text)) {
    add('domain:justice');
  }
  if (cat === 'assassination' || /\b(plot|murder|poison|assassination|blackmail|scheme|coup|conspiracy|spy)\b/.test(text)) {
    add('domain:intrigue');
  }
  if (cat.includes('religious') || /\b(schism|heresy|church|temple|clergy|tithe|interdict|crusade|synod|faith|investiture|excommunicat)\b/.test(text)) {
    add('domain:religion');
  }
  if (/\b(treasury|tax|debt|loan|bankrupt|default|recoin|mint|coinage|trade|tariff|embargo|guild|grain|market|merchant|purse|subsidy)\b/.test(text)) {
    add('domain:economy');
  }
  if (/\b(bill|reform|charter|law|council|authority|decentraliz|edict|statute|pilot|ratif)\b/.test(text)) {
    add('domain:governance');
  }
  if (cat.includes('cataclysm') || /\b(plague|pestilence|famine|starv|blight|earthquake|flood|blizzard|drought|hurricane|fire)\b/.test(text)) {
    add('domain:cataclysm');
  }
  if (/\b(fleet|warship|shipyard|admiral|naval|blockade|sea lane|cog|galley|port|harbor|amphibious)\b/.test(text)) {
    add('domain:naval');
  }
  if (/\b(built|construction|rebuilt|upgrade|chartered|founded|fortress|citadel|walls|mill|aqueduct|cathedral)\b/.test(text)) {
    add('domain:settlement');
  }
  if (id.startsWith('hist_ai_') || ev.sourceSystem === 'ai_autonomy') {
    add('domain:autonomy');
    add('ai_decision');
  }

  // Fine-grained event tags for chain filtering
  const rules: Array<[RegExp, string]> = [
    [/\bbattle\b/, 'battle'],
    [/\bsiege\b/, 'siege'],
    [/\bsack(?:ed)?\b/, 'sack'],
    [/\bpeace\b|\btruce\b/, 'peace'],
    [/\balliance\b|\ballied\b/, 'alliance'],
    [/\btribute\b|\btributary\b/, 'tribute'],
    [/\bembargo\b/, 'embargo'],
    [/\btrade pact\b|\btrade\b/, 'trade'],
    [/\bmarriage\b|\bwed\b|\bbetroth/, 'marriage'],
    [/\bcadet\b/, 'cadet_branch'],
    [/\bsuccession\b|\bheir\b/, 'succession'],
    [/\bcoronation\b|\bcrowned\b/, 'coronation'],
    [/\bfeud\b|\bvendetta\b|\bgrudge\b/, 'feud'],
    [/\bdeath\b|\bdied\b|\bslain\b/, 'death'],
    [/\bassassinat|\bpoison|\bmurder\b/, 'assassination'],
    [/\bplot\b|\bscheme\b|\bcoup\b/, 'plot'],
    [/\btrial\b|\bverdict\b|\bconvict/, 'trial'],
    [/\bexecut|\bhanged\b|\bbehead/, 'execution'],
    [/\bfamine\b|\bstarv|\bbread riot|\bgrain riot/, 'famine'],
    [/\bplague\b|\bpestilence\b|\bblack death/, 'plague'],
    [/\bbankrupt|\bdefault\b|\binsolven/, 'bankruptcy'],
    [/\btax\b|\btax relief|\bextortion/, 'tax'],
    [/\brecoin|\bcoinage\b|\bdebase/, 'recoinage'],
    [/\brebellion\b|\buprising\b|\brevolt\b|\bseparatist/, 'revolt'],
    [/\bcivil war\b/, 'civil_war'],
    [/\bschism\b|\bheresy\b|\binterdict/, 'schism'],
    [/\bbill\b|\breform\b|\bstatute\b|\bedict\b/, 'reform'],
    [/\bcharter\b/, 'charter'],
    [/\bripple\b|\bcascade\b/, 'causal_cascade'],
  ];
  for (const [rx, tag] of rules) {
    if (rx.test(text)) add(tag);
  }

  return Object.freeze(Array.from(tags).sort());
}

/**
 * Rebuilds the derived in-memory ledger lookup indexes (id, chain, tag) from
 * world.canonicalLedger. Safe to call after loading a dehydrated save.
 */
export function rebuildLedgerIndexes(world: WorldState): void {
  const ledger = Array.isArray(world.canonicalLedger)
    ? (world.canonicalLedger as CanonicalLedgerEntry[])
    : [];
  const idIndex: Record<string, number> = {};
  const chainIndex: Record<string, string[]> = {};
  const tagIndex: Record<string, string[]> = {};
  for (let i = 0; i < ledger.length; i++) {
    const entry = ledger[i];
    if (!entry || !entry.id) continue;
    idIndex[entry.id] = i;
    if (entry.chainId) {
      if (!chainIndex[entry.chainId]) chainIndex[entry.chainId] = [];
      chainIndex[entry.chainId].push(entry.id);
    }
    if (Array.isArray(entry.tags)) {
      for (const t of entry.tags) {
        if (!tagIndex[t]) tagIndex[t] = [];
        tagIndex[t].push(entry.id);
      }
    }
  }
  world.ledgerIdIndex = idIndex;
  world.ledgerChainIndex = chainIndex;
  world.ledgerTagIndex = tagIndex;
  if (typeof world.ledgerSeq !== 'number' || !Number.isFinite(world.ledgerSeq) || world.ledgerSeq < ledger.length) {
    world.ledgerSeq = ledger.length;
  }
}

const MACRO_CANON_CATEGORIES = new Set<string>([
  'Coronation',
  'Succession',
  'Great Cataclysm',
  'Religious Schism',
  'War',
  'Treaty',
  'Peace',
  'Epoch',
  'Monument',
  'Foundation',
  'Extinction',
  'Dynasty',
]);

export function isMacroCanonEntry(e: CanonicalLedgerEntry | undefined): boolean {
  if (!e) return false;
  return Boolean(
    e.severity === 'landmark' ||
      e.severity === 'major' ||
      e.warRecord ||
      MACRO_CANON_CATEGORIES.has(e.category) ||
      (Array.isArray(e.tags) &&
        e.tags.some((t) =>
          t === 'war' ||
          t === 'treaty' ||
          t === 'epoch' ||
          t === 'coronation' ||
          t === 'schism' ||
          t === 'monument' ||
          t === 'extinction'
        ))
  );
}

/**
 * Two-tier ledger compaction:
 * 1. Uncapped Macro Canon: wars, treaties, epochs, coronations, schisms, monuments,
 *    extinctions, and all landmark/major entries are preserved indefinitely.
 * 2. Capped Micro Buffer: routine/minor entries are trimmed to the newest `maxMicroEntries`.
 */
export function compactCanonicalLedger(
  entries: CanonicalLedgerEntry[] | undefined,
  maxMicroEntries = 2000
): CanonicalLedgerEntry[] {
  if (!Array.isArray(entries) || entries.length === 0) {
    return [];
  }
  const microIndices: number[] = [];
  for (let i = 0; i < entries.length; i++) {
    if (!isMacroCanonEntry(entries[i])) {
      microIndices.push(i);
    }
  }
  if (microIndices.length <= maxMicroEntries) {
    return entries;
  }
  const droppedMicro = new Set<number>(
    microIndices.slice(0, microIndices.length - maxMicroEntries)
  );
  const out: CanonicalLedgerEntry[] = [];
  for (let i = 0; i < entries.length; i++) {
    if (!droppedMicro.has(i)) out.push(entries[i]);
  }
  return out;
}

function ensureLedgerContainers(world: WorldState): {
  ledger: CanonicalLedgerEntry[];
  idIndex: Record<string, number>;
  chainIndex: Record<string, string[]>;
  tagIndex: Record<string, string[]>;
} {
  if (!Array.isArray(world.canonicalLedger)) {
    world.canonicalLedger = [];
  }
  const ledger = world.canonicalLedger as CanonicalLedgerEntry[];
  if (
    !world.ledgerIdIndex ||
    !world.ledgerChainIndex ||
    !world.ledgerTagIndex ||
    (ledger.length > 0 && Object.keys(world.ledgerIdIndex).length === 0)
  ) {
    rebuildLedgerIndexes(world);
  }
  if (typeof world.ledgerSeq !== 'number' || !Number.isFinite(world.ledgerSeq)) {
    world.ledgerSeq = ledger.length;
  }
  return {
    ledger,
    idIndex: world.ledgerIdIndex!,
    chainIndex: world.ledgerChainIndex!,
    tagIndex: world.ledgerTagIndex!,
  };
}

export interface AppendLedgerInput {
  id?: string;
  year?: number;
  month?: number;
  category: HistoricalEvent['category'];
  title: string;
  description: string;
  primaryActorId?: string;
  secondaryActorId?: string;
  realmId?: string;
  tags?: string[];
  chainId?: string;
  causeEventId?: string;
  rootCauseTag?: CausalTag;
  sourceSystem?: string;
  severity?: LedgerSeverity;
  warRecord?: HistoricalEvent['warRecord'];
  meta?: Record<string, unknown>;
  /** When true (default), mirrors entry onto world.history for UI/legacy compatibility. */
  mirrorToHistory?: boolean;
  /** When true (default), auto-links causal parent and triggers bounded procedural outcomes. */
  evaluateCausation?: boolean;
}

/**
 * Strictly append-only, immutable canonical ledger writer.
 * Existing entries are never deleted, pruned, or overwritten.
 */
export function appendToLedger(
  world: WorldState,
  input: AppendLedgerInput
): CanonicalLedgerEntry {
  const { ledger, idIndex, chainIndex, tagIndex } = ensureLedgerContainers(world);

  const resolvedId =
    input.id && input.id.trim().length > 0
      ? input.id.trim()
      : nextDeterministicId(world, 'hist_ledger');

  // Strict append-only idempotency: never overwrite an existing ledger row.
  const existingIdx = idIndex[resolvedId];
  if (existingIdx !== undefined && ledger[existingIdx]) {
    return ledger[existingIdx];
  }

  const year = input.year ?? world.currentYear ?? 1042;
  const month = Math.max(1, Math.min(12, Math.round(input.month ?? world.month ?? 1)));
  const sourceSystem = inferSourceSystem({
    id: resolvedId,
    category: input.category,
    sourceSystem: input.sourceSystem,
    title: input.title,
  });
  const severity = input.severity ?? inferEventSeverity({ ...input, id: resolvedId });

  // Automatic causal context inference when no explicit causeEventId was provided
  let causeEventId = input.causeEventId;
  let rootCauseTag: CausalTag | undefined = input.rootCauseTag;
  let chainId = input.chainId;
  let inferredWeight = 0.65;
  let inferredLagMonths = 0;

  if (input.evaluateCausation !== false && (!causeEventId || !rootCauseTag)) {
    const inferred = inferCausalContext(world, {
      id: resolvedId,
      year,
      month,
      category: input.category,
      title: input.title,
      description: input.description,
      realmId: input.realmId,
      primaryActorId: input.primaryActorId,
      secondaryActorId: input.secondaryActorId,
      recentLedger: ledger,
    });
    if (inferred) {
      if (!causeEventId) causeEventId = inferred.causeEventId;
      if (!rootCauseTag) rootCauseTag = inferred.tag;
      if (!chainId) chainId = inferred.chainId;
      inferredWeight = inferred.weight;
      inferredLagMonths = inferred.lagMonths;
    }
  }

  if (!chainId) {
    if (causeEventId) {
      const parentIdx = idIndex[causeEventId];
      const parent = parentIdx !== undefined ? ledger[parentIdx] : undefined;
      chainId = parent?.chainId || `chain_${causeEventId}`;
    } else if (severity === 'major' || severity === 'landmark') {
      chainId = `chain_${resolvedId}`;
    }
  }

  const seq = (world.ledgerSeq ?? ledger.length) + 1;
  world.ledgerSeq = seq;

  const tags = inferEventTags({
    id: resolvedId,
    year,
    category: input.category,
    title: input.title,
    description: input.description,
    primaryActorId: input.primaryActorId,
    secondaryActorId: input.secondaryActorId,
    realmId: input.realmId,
    rootCauseTag,
    chainId,
    causeEventId,
    sourceSystem,
    severity,
    warRecord: input.warRecord,
    tags: input.tags,
  });

  const entry: CanonicalLedgerEntry = Object.freeze({
    seq,
    id: resolvedId,
    year,
    month,
    category: internLedgerString(input.category),
    title: input.title,
    description: input.description,
    ...(input.primaryActorId ? { primaryActorId: input.primaryActorId } : {}),
    ...(input.secondaryActorId ? { secondaryActorId: input.secondaryActorId } : {}),
    ...(input.realmId ? { realmId: internLedgerString(input.realmId) } : {}),
    tags: Object.freeze(tags.map(internLedgerString)),
    ...(chainId ? { chainId } : {}),
    ...(causeEventId ? { causeEventId } : {}),
    ...(rootCauseTag ? { rootCauseTag: internLedgerString(rootCauseTag) } : {}),
    sourceSystem: internLedgerString(sourceSystem),
    severity: internLedgerString(severity),
    ...(input.warRecord ? { warRecord: input.warRecord } : {}),
    meta: freezeMeta({
      ...freezeIdentitySnapshot(world, input.realmId, input.primaryActorId),
      ...(input.meta || {}),
    }),
    immutable: true as const,
  });

  const idx = ledger.length;
  ledger.push(entry);
  idIndex[entry.id] = idx;

  if (entry.chainId) {
    if (!chainIndex[entry.chainId]) chainIndex[entry.chainId] = [];
    chainIndex[entry.chainId].push(entry.id);
  }
  for (const t of entry.tags) {
    if (!tagIndex[t]) tagIndex[t] = [];
    tagIndex[t].push(entry.id);
  }

  // Mirror onto world.history so legacy UI panels remain synchronized
  if (input.mirrorToHistory !== false) {
    if (!world.history) world.history = [];
    const alreadyInHistory = world.history.some((h) => h.id === entry.id);
    if (!alreadyInHistory) {
      world.history.push(ledgerEntryToHistoricalEvent(entry));
    }
  }

  // Register causal edge & propagate procedural outcomes for real causal links
  if (input.evaluateCausation !== false && causeEventId && rootCauseTag) {
    const edge = recordCausalEdge(world, {
      causeEventId,
      effectEventId: entry.id,
      weight: inferredWeight,
      tag: rootCauseTag,
      lagMonths: inferredLagMonths,
      actorIds: [entry.primaryActorId, entry.secondaryActorId].filter(
        (x): x is string => Boolean(x)
      ),
    });
    if (edge && (severity === 'major' || severity === 'landmark')) {
      propagateProceduralOutcomes(world, {
        id: entry.id,
        title: entry.title,
        realmId: entry.realmId,
        primaryActorId: entry.primaryActorId,
        secondaryActorId: entry.secondaryActorId,
        category: entry.category,
        severity: entry.severity,
      }, edge);
    }
  }

  return entry;
}

export function ledgerEntryToHistoricalEvent(entry: CanonicalLedgerEntry): HistoricalEvent {
  return {
    id: entry.id,
    year: entry.year,
    title: entry.title,
    category: entry.category as HistoricalEvent['category'],
    description: entry.description,
    ...(entry.primaryActorId ? { primaryActorId: entry.primaryActorId } : {}),
    ...(entry.secondaryActorId ? { secondaryActorId: entry.secondaryActorId } : {}),
    ...(entry.realmId ? { realmId: entry.realmId } : {}),
    ...(entry.warRecord ? { warRecord: entry.warRecord as HistoricalEvent['warRecord'] } : {}),
    ...(entry.meta ? { meta: { ...entry.meta } } : {}),
    ...(entry.causeEventId ? { causeEventId: entry.causeEventId } : {}),
    ...(entry.rootCauseTag ? { rootCauseTag: entry.rootCauseTag } : {}),
    tags: [...entry.tags],
    ...(entry.chainId ? { chainId: entry.chainId } : {}),
    sourceSystem: entry.sourceSystem,
  };
}

/**
 * F7: Canonical replacement for direct `world.history.push(...)` calls across legacy engines.
 * Routes every event through appendToLedger (mirrorToHistory defaults to true).
 */
export function pushHistoricalEvent(
  world: WorldState,
  ...events: Array<HistoricalEvent | undefined | null>
): void {
  for (const ev of events) {
    if (!ev) continue;
    appendToLedger(world, {
      id: ev.id,
      year: ev.year ?? world.currentYear ?? 1042,
      month: (ev.meta?.month as number | undefined) ?? world.month ?? 1,
      category: ev.category,
      title: ev.title,
      description: ev.description,
      primaryActorId: ev.primaryActorId,
      secondaryActorId: ev.secondaryActorId,
      realmId: ev.realmId,
      tags: ev.tags,
      chainId: ev.chainId,
      causeEventId: ev.causeEventId,
      rootCauseTag: ev.rootCauseTag as CausalTag | undefined,
      sourceSystem: ev.sourceSystem,
      warRecord: ev.warRecord,
      meta: ev.meta,
      mirrorToHistory: true,
    });
  }
}

/**
 * Ingests any events appended directly to world.history (by legacy engines) into the
 * immutable append-only ledger so nothing is ever lost or untagged.
 */
export function syncLedgerFromHistory(world: WorldState): number {
  const history = world.history || [];
  if (history.length === 0) {
    ensureLedgerContainers(world);
    return 0;
  }
  const { idIndex } = ensureLedgerContainers(world);
  let ingested = 0;

  for (const ev of history) {
    if (!ev) continue;
    const id = ev.id || nextDeterministicId(world, 'hist_sync');
    if (idIndex[id] !== undefined) continue;
    appendToLedger(world, {
      id,
      year: ev.year ?? world.currentYear ?? 1042,
      month: (ev.meta?.month as number | undefined) ?? world.month ?? 1,
      category: ev.category,
      title: ev.title,
      description: ev.description,
      primaryActorId: ev.primaryActorId,
      secondaryActorId: ev.secondaryActorId,
      realmId: ev.realmId,
      tags: ev.tags,
      chainId: ev.chainId,
      causeEventId: ev.causeEventId,
      rootCauseTag: ev.rootCauseTag as CausalTag | undefined,
      sourceSystem: ev.sourceSystem,
      warRecord: ev.warRecord,
      meta: ev.meta,
      mirrorToHistory: false,
      evaluateCausation: true,
    });
    ingested++;
  }
  return ingested;
}

/**
 * Queries the immutable ledger using background tag/chain/realm/actor/year indexes.
 */
export function queryLedger(
  world: WorldState,
  filter: LedgerQueryFilter = {}
): CanonicalLedgerEntry[] {
  const { ledger, idIndex, tagIndex, chainIndex } = ensureLedgerContainers(world);
  if (ledger.length === 0) return [];

  let candidateIds: Set<string> | null = null;

  if (filter.chainId) {
    candidateIds = new Set(chainIndex[filter.chainId] || []);
  }
  if (filter.allTags && filter.allTags.length > 0) {
    for (const raw of filter.allTags) {
      const t = normalizeTagToken(raw);
      const ids = tagIndex[t] || [];
      if (candidateIds === null) {
        candidateIds = new Set(ids);
      } else {
        const next = new Set<string>();
        for (const id of ids) {
          if (candidateIds.has(id)) next.add(id);
        }
        candidateIds = next;
      }
      if (candidateIds.size === 0) return [];
    }
  }
  if (filter.tags && filter.tags.length > 0) {
    const union = new Set<string>();
    for (const raw of filter.tags) {
      const t = normalizeTagToken(raw);
      for (const id of tagIndex[t] || []) union.add(id);
    }
    if (candidateIds === null) {
      candidateIds = union;
    } else {
      const next = new Set<string>();
      for (const id of union) {
        if (candidateIds.has(id)) next.add(id);
      }
      candidateIds = next;
    }
    if (candidateIds.size === 0) return [];
  }

  const excluded = filter.excludeTags
    ? new Set(filter.excludeTags.map(normalizeTagToken))
    : null;
  const minSev = filter.minSeverity ? SEVERITY_ORDER[filter.minSeverity] : 0;
  const needle = filter.searchText ? filter.searchText.trim().toLowerCase() : '';

  const pool: CanonicalLedgerEntry[] = candidateIds
    ? Array.from(candidateIds)
        .map((id) => {
          const i = idIndex[id];
          return i !== undefined ? ledger[i] : undefined;
        })
        .filter((e): e is CanonicalLedgerEntry => Boolean(e))
        .sort((a, b) => a.seq - b.seq)
    : ledger;

  const out: CanonicalLedgerEntry[] = [];
  for (const e of pool) {
    if (filter.causeEventId && e.causeEventId !== filter.causeEventId) continue;
    if (filter.realmId && e.realmId !== filter.realmId) continue;
    if (
      filter.actorId &&
      e.primaryActorId !== filter.actorId &&
      e.secondaryActorId !== filter.actorId
    ) {
      continue;
    }
    if (filter.category && e.category !== filter.category) continue;
    if (filter.minYear !== undefined && e.year < filter.minYear) continue;
    if (filter.maxYear !== undefined && e.year > filter.maxYear) continue;
    if (SEVERITY_ORDER[e.severity] < minSev) continue;
    if (excluded && e.tags.some((t) => excluded.has(t))) continue;
    if (needle && !`${e.title} ${e.description}`.toLowerCase().includes(needle)) continue;
    out.push(e);
  }

  if (filter.limit && filter.limit > 0 && out.length > filter.limit) {
    return out.slice(-filter.limit);
  }
  return out;
}

/**
 * Reconstructs the full chronological event chain containing eventId using both
 * immutable ledger chainId/causeEventId links and the causal graph edges.
 */
export function getEventChain(
  world: WorldState,
  eventId: string
): CanonicalLedgerEntry[] {
  syncLedgerFromHistory(world);
  const { ledger, idIndex, chainIndex } = ensureLedgerContainers(world);
  const startIdx = idIndex[eventId];
  if (startIdx === undefined) return [];
  const start = ledger[startIdx];
  const ids = new Set<string>([eventId]);

  if (start.chainId) {
    for (const cid of chainIndex[start.chainId] || []) ids.add(cid);
  }
  if (start.causeEventId) ids.add(start.causeEventId);

  for (const anc of getCausalAncestry(world, eventId, 5)) {
    ids.add(anc.eventId);
  }
  for (const entry of ledger) {
    if (entry.causeEventId && ids.has(entry.causeEventId)) {
      ids.add(entry.id);
    }
  }

  return Array.from(ids)
    .map((id) => {
      const idx = idIndex[id];
      return idx !== undefined ? ledger[idx] : undefined;
    })
    .filter((e): e is CanonicalLedgerEntry => Boolean(e))
    .sort((a, b) => a.year - b.year || a.month - b.month || a.seq - b.seq);
}

/**
 * Fetches chronological HistoricalEvent projections straight from the immutable
 * canonical ledger so Chronicles never lose pruned/archived history.
 */
export function getChronicleFromLedger(
  world: WorldState,
  filter?: LedgerQueryFilter
): HistoricalEvent[] {
  syncLedgerFromHistory(world);
  const entries = queryLedger(world, filter);
  return entries
    .map(ledgerEntryToHistoricalEvent)
    .sort((a, b) => a.year - b.year);
}

/**
 * Verifies immutability, monotonic sequence order, unique IDs, and tag completeness.
 */
export function verifyLedgerIntegrity(world: WorldState): LedgerIntegrityReport {
  const { ledger } = ensureLedgerContainers(world);
  const issues: string[] = [];
  const seenIds = new Set<string>();
  let prevSeq = 0;
  let monotonicSeqOk = true;
  let uniqueIdsOk = true;
  let frozenOk = true;
  let tagsCompleteOk = true;

  for (const entry of ledger) {
    if (entry.seq <= prevSeq) {
      monotonicSeqOk = false;
      issues.push(`non-monotonic seq ${entry.seq} after ${prevSeq} at ${entry.id}`);
    }
    prevSeq = entry.seq;

    if (seenIds.has(entry.id)) {
      uniqueIdsOk = false;
      issues.push(`duplicate ledger id: ${entry.id}`);
    }
    seenIds.add(entry.id);

    if (!Object.isFrozen(entry) || !Object.isFrozen(entry.tags) || entry.immutable !== true) {
      frozenOk = false;
      issues.push(`mutable ledger entry detected: ${entry.id}`);
    }
    if (!Array.isArray(entry.tags) || entry.tags.length === 0) {
      tagsCompleteOk = false;
      issues.push(`missing tags on ledger entry: ${entry.id}`);
    }
  }

  return {
    valid: monotonicSeqOk && uniqueIdsOk && frozenOk && tagsCompleteOk,
    entryCount: ledger.length,
    monotonicSeqOk,
    uniqueIdsOk,
    frozenOk,
    tagsCompleteOk,
    issues,
  };
}
