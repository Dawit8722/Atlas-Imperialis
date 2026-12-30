// src/engine/historyReadModel.ts
// T2: Single canonical read model unioning world.history window with append-only canonicalLedger.
// Ensures Chronicles, histogram, Folio tables, Inbox, and drawers never silently lose archived events.

import type { HistoricalEvent, WorldState } from '../types/world';
import { getChronicleFromLedger } from './canonicalLedgerEngine';

export interface UnifiedHistoryOptions {
  /** Max ledger entries to merge (defaults to 15,000 for complete historical coverage). */
  ledgerLimit?: number;
  /** Optional minimum year filter. */
  minYear?: number;
  /** Optional realm filter. */
  realmId?: string;
}

/**
 * Returns a deduplicated list of HistoricalEvent records combining the active
 * `world.history` window with the append-only `canonicalLedger`, newest first.
 */
export function getUnifiedHistory(
  world: WorldState,
  options: UnifiedHistoryOptions = {}
): HistoricalEvent[] {
  const { ledgerLimit = 15000, minYear, realmId } = options;
  const seen = new Set<string>();
  const combined: HistoricalEvent[] = [];

  for (const ev of world.history || []) {
    if (!ev?.id || seen.has(ev.id)) continue;
    if (minYear !== undefined && (ev.year || 0) < minYear) continue;
    if (realmId && ev.realmId !== realmId && ev.warRecord?.attackerRealmId !== realmId && ev.warRecord?.defenderRealmId !== realmId) {
      continue;
    }
    seen.add(ev.id);
    combined.push(ev);
  }

  if (Array.isArray(world.canonicalLedger) && world.canonicalLedger.length > 0) {
    const ledgerEvents = getChronicleFromLedger(world, { limit: ledgerLimit, realmId });
    for (const ev of ledgerEvents) {
      if (!ev?.id || seen.has(ev.id)) continue;
      if (minYear !== undefined && (ev.year || 0) < minYear) continue;
      seen.add(ev.id);
      combined.push(ev);
    }
  }

  combined.sort((a, b) => (b.year || 0) - (a.year || 0));
  return combined;
}

/**
 * Returns total known historical event counts per year by combining archived
 * digest counts with any year counts present in the unified live/ledger set
 * (taking Math.max per year to avoid double-counting overlapping windows).
 */
export function getUnifiedYearCounts(world: WorldState, unifiedEvents?: HistoricalEvent[]): Map<number, number> {
  const counts = new Map<number, number>();
  const events = unifiedEvents ?? getUnifiedHistory(world);

  for (const ev of events) {
    const yr = ev.year;
    if (typeof yr !== 'number' || !Number.isFinite(yr)) continue;
    counts.set(yr, (counts.get(yr) || 0) + 1);
  }

  const archived = world.archivedHistoryCountsByYear || {};
  for (const [yrStr, bucket] of Object.entries(archived)) {
    const yr = Number(yrStr);
    if (!Number.isFinite(yr) || !bucket) continue;
    const archTotal =
      bucket.totalEvents ??
      (bucket.wars || 0) +
        (bucket.battles || 0) +
        (bucket.rebellions || 0) +
        (bucket.coronations || 0) +
        (bucket.trials || 0) +
        (bucket.plots || 0) +
        (bucket.diplomacy || 0) +
        (bucket.cataclysms || 0) +
        (bucket.foundings || 0);
    const cur = counts.get(yr) || 0;
    if (archTotal > cur) {
      counts.set(yr, archTotal);
    }
  }

  return counts;
}
