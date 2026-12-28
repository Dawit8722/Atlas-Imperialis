/**
 * Global collision-free ID utilities.
 *
 * Uses a per-session tag combined with a strictly monotonic counter so IDs
 * never collide within the same millisecond, across tight loops, or after
 * saving and reloading a world.
 */

const _sessionTag = (() => {
  const t = Date.now().toString(36);
  const r = Math.floor(Math.random() * 1679616)
    .toString(36)
    .padStart(4, '0');
  return `${t}${r}`;
})();

let _globalUidSeq = 0;

export function makeUniqueId(prefix: string): string {
  _globalUidSeq += 1;
  return `${prefix}_${_sessionTag}_${_globalUidSeq}`;
}

export function nextNumericIdStart(existingIds: Iterable<string>, prefix: string): number {
  const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`^${escaped}_(\\d+)$`);
  let max = 0;
  let count = 0;
  for (const id of existingIds) {
    if (typeof id !== 'string') continue;
    count += 1;
    const m = re.exec(id);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > max) max = n;
    }
  }
  return Math.max(max, count) + 1;
}

export function claimUniqueId(
  preferred: unknown,
  prefix: string,
  usedIds: Set<string>
): string {
  if (typeof preferred === 'string' && preferred.length > 0 && !usedIds.has(preferred)) {
    usedIds.add(preferred);
    return preferred;
  }
  let candidate = makeUniqueId(prefix);
  while (usedIds.has(candidate)) {
    candidate = makeUniqueId(prefix);
  }
  usedIds.add(candidate);
  return candidate;
}

function normalizeArrayIds(
  arr: unknown,
  prefix: string,
  usedIds?: Set<string>
): number {
  if (!Array.isArray(arr) || arr.length === 0) return 0;
  const seen = usedIds || new Set<string>();
  let fixed = 0;
  for (let i = 0; i < arr.length; i++) {
    const item = arr[i];
    if (!item || typeof item !== 'object' || Object.isFrozen(item)) continue;
    const rec = item as Record<string, unknown>;
    const current = rec.id;
    if (typeof current === 'string' && current.length > 0 && !seen.has(current)) {
      seen.add(current);
    } else {
      rec.id = claimUniqueId(current, prefix, seen);
      fixed += 1;
    }
  }
  return fixed;
}

const TOP_LEVEL_ID_COLLECTIONS: Array<[string, string]> = [
  ['realms', 'realm'],
  ['counties', 'county'],
  ['provinces', 'prov'],
  ['holdings', 'holding'],
  ['burgs', 'burg'],
  ['characters', 'char'],
  ['cultures', 'culture'],
  ['religions', 'religion'],
  ['armies', 'army'],
  ['activeWars', 'war'],
  ['activeSieges', 'siege'],
  ['history', 'hist'],
  ['sagas', 'saga'],
  ['loreEntities', 'lore'],
  ['mercenaryCompanies', 'merc'],
  ['tradeRoutes', 'route'],
  ['customRivers', 'river_custom'],
  ['customBorders', 'border'],
  ['mapPins', 'pin'],
  ['eras', 'era'],
  ['recentBattles', 'battle'],
  ['activeCrimes', 'crime'],
  ['pendingRipples', 'ripple'],
];

/**
 * Repairs missing or colliding IDs across all primary and nested entity
 * collections in a world state (e.g., after loading a legacy save or import).
 * Safe to call repeatedly and skips frozen immutable records.
 */
export function ensureWorldUniqueIds<T extends Record<string, any>>(world: T): T {
  if (!world || typeof world !== 'object') return world;

  for (const [key, prefix] of TOP_LEVEL_ID_COLLECTIONS) {
    normalizeArrayIds(world[key], prefix);
  }

  // Nested regiments inside armies
  if (Array.isArray(world.armies)) {
    const regSeen = new Set<string>();
    for (const army of world.armies) {
      if (army && typeof army === 'object' && Array.isArray(army.regiments)) {
        normalizeArrayIds(army.regiments, 'reg', regSeen);
      }
    }
  }

  // Nested war chronicle chapters inside history entries
  if (Array.isArray(world.history)) {
    const chSeen = new Set<string>();
    for (const ev of world.history) {
      if (ev?.warRecord && Array.isArray(ev.warRecord.chapters)) {
        normalizeArrayIds(ev.warRecord.chapters, 'wch', chSeen);
      }
    }
  }

  // Nested character memories (only if they exist as objects)
  if (Array.isArray(world.characters)) {
    for (const ch of world.characters) {
      if (ch && typeof ch === 'object' && Array.isArray(ch.memories) && ch.memories.length > 0) {
        const memSeen = new Set<string>();
        for (const mem of ch.memories) {
          if (!mem || typeof mem !== 'object' || Object.isFrozen(mem)) continue;
          const m = mem as Record<string, unknown>;
          if (typeof m.id !== 'string' || m.id.length === 0 || memSeen.has(m.id)) {
            m.id = claimUniqueId(m.id, 'mem', memSeen);
          } else {
            memSeen.add(m.id);
          }
        }
      }
    }
  }

  return world;
}
