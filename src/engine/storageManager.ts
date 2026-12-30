import { WorldState } from '../types/world';
import {
  exportBrushDiffs,
  rehydrateMeshAndSim,
  resolveDistinctWorldName,
  SparseBrushDiffs,
} from './worldGenerator';
import { ensureEconomy } from './economyEngine';
import { migrateLegacyWorldCanon } from './worldMigration';
import { compactCanonicalLedger, rebuildLedgerIndexes } from './canonicalLedgerEngine';

const STORAGE_INDEX_KEY = 'realmsmith_save_slots_v1';
const STORAGE_PREFIX = 'realmsmith_save_payload_v1_';
const BASELINE_PREFIX = 'atlas_imperialis_baseline_v1_';
const BASELINE_INDEX_KEY = 'atlas_imperialis_baseline_index_v1';
const MAX_SAVE_SLOTS = 12;
const MAX_BASELINE_SLOTS = 4;

export interface SaveSlotMeta {
  slotId: string;
  worldName: string;
  seed: string;
  template: string;
  currentYear: number;
  savedAt: string;
  byteSize: number;
}

export const WORLD_GENERATOR_VERSION = '2026.12.1';

export interface DehydratedWorldPayload {
  version: 2;
  generatorVersion?: string;
  savedAt: string;
  world: Omit<WorldState, 'mesh' | 'sim'>;
  brushDiffs: SparseBrushDiffs;
}

function getUtf8ByteSize(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).length;
  }
  return text.length;
}

function buildSaveMeta(
  slotId: string,
  world: WorldState,
  savedAt: string,
  byteSize: number
): SaveSlotMeta {
  return {
    slotId,
    worldName: world.settings?.name || world.realms?.[0]?.name || 'Unnamed Realm',
    seed: String(world.settings?.seed ?? 'unknown'),
    template: world.settings?.template || 'Continents',
    currentYear: world.currentYear ?? 1,
    savedAt,
    byteSize,
  };
}

/**
 * Strips heavy reconstructible DualMesh, Simulation Float32Arrays, cell Voronoi polygons,
 * and typed grid density buffers while preserving all world history, dynasties, and sparse brush diffs.
 */
export function dehydrateWorldForStorage(
  world: WorldState,
  options?: { compactMicroLimit?: number }
): DehydratedWorldPayload {
  const {
    mesh: _mesh,
    sim: _sim,
    builderBaselineArchive: _baseline,
    ledgerIdIndex: _ledgerIdIdx,
    ledgerChainIndex: _ledgerChainIdx,
    ledgerTagIndex: _ledgerTagIdx,
    canonicalLedger,
    ...restWorld
  } = world;
  const brushDiffs = exportBrushDiffs();

  const strippedCells = (world.cells || []).map((c) => ({
    ...c,
    polygon: [],
  }));

  const strippedTrade = world.tradeNetwork
    ? {
        routes: world.tradeNetwork.routes,
        caravans: world.tradeNetwork.caravans,
        tradeHubs: world.tradeNetwork.tradeHubs,
      }
    : undefined;

  const limit = options?.compactMicroLimit;
  const persistedLedger = Array.isArray(canonicalLedger)
    ? typeof limit === 'number' && limit > 0
      ? compactCanonicalLedger(canonicalLedger, limit)
      : canonicalLedger
    : undefined;

  return {
    version: 2,
    generatorVersion: WORLD_GENERATOR_VERSION,
    savedAt: new Date().toISOString(),
    world: {
      ...restWorld,
      cells: strippedCells,
      tradeNetwork: strippedTrade,
      ...(persistedLedger ? { canonicalLedger: persistedLedger } : {}),
    },
    brushDiffs,
  };
}

/**
 * Deterministically reconstructs DualMesh polygons, Noise2D heightfields, hydrological DAG,
 * and sculpted brush diffs from a dehydrated campaign payload.
 */
export function rehydrateWorldFromStorage(payload: DehydratedWorldPayload): WorldState {
  const rawWorld = payload.world;
  const rawName = rawWorld.settings?.name?.trim();
  const seedVal = rawWorld.settings?.seed ?? 'atlas';
  const resolvedName =
    rawName && rawName !== 'Unnamed Realm'
      ? rawName
      : resolveDistinctWorldName(
          String(seedVal),
          Array.isArray(rawWorld.cultures) ? rawWorld.cultures : [],
          Array.isArray(rawWorld.realms) ? rawWorld.realms : [],
          Array.isArray(rawWorld.burgs) ? rawWorld.burgs : [],
          Array.isArray(rawWorld.characters) ? rawWorld.characters : []
        );
  const normalizedSettings = {
    ...rawWorld.settings,
    name: resolvedName,
    seed: seedVal,
    template: rawWorld.settings?.template || 'Continents',
    terrainSim: rawWorld.settings?.terrainSim || {
      windAngleDeg: 35,
      raininess: 0.65,
      seaLevel: 0.28,
      minRiverFlow: 14,
      brushMode: 'inspect' as const,
      brushSize: 32,
      brushStrength: 0.08,
      brushFalloff: 'soft' as const,
    },
  };

  const baseWorld: WorldState = {
    ...rawWorld,
    settings: normalizedSettings,
    cells: Array.isArray(rawWorld.cells) ? rawWorld.cells : [],
    realms: Array.isArray(rawWorld.realms) ? rawWorld.realms : [],
    burgs: Array.isArray(rawWorld.burgs) ? rawWorld.burgs : [],
    counties: Array.isArray(rawWorld.counties) ? rawWorld.counties : [],
    characters: Array.isArray(rawWorld.characters) ? rawWorld.characters : [],
    history: Array.isArray(rawWorld.history) ? rawWorld.history : [],
    activeWars: Array.isArray(rawWorld.activeWars) ? rawWorld.activeWars : [],
  };

  const safeDiffs = payload.brushDiffs ?? ({} as SparseBrushDiffs);
  const rehydrated = rehydrateMeshAndSim(baseWorld, safeDiffs);
  ensureEconomy(rehydrated);
  migrateLegacyWorldCanon(rehydrated);
  rebuildLedgerIndexes(rehydrated);
  return rehydrated;
}

function normalizeParsedPayload(raw: unknown): DehydratedWorldPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  // Standard v2 wrapped payload
  if (obj.world && typeof obj.world === 'object') {
    const w = obj.world as Record<string, unknown>;
    if (!w.settings || typeof w.settings !== 'object') return null;
    return obj as unknown as DehydratedWorldPayload;
  }

  // Legacy / unwrapped WorldState dump fallback
  if (obj.settings && typeof obj.settings === 'object' && Array.isArray(obj.cells)) {
    return {
      version: 2,
      savedAt: new Date().toISOString(),
      world: obj as unknown as Omit<WorldState, 'mesh' | 'sim'>,
      brushDiffs: {} as SparseBrushDiffs,
    };
  }

  return null;
}

function parseAndRehydrateJson(
  jsonText: string,
  invalidMsg: string
): { ok: boolean; world?: WorldState; error?: string } {
  try {
    const parsed = JSON.parse(jsonText);
    const normalized = normalizeParsedPayload(parsed);
    if (!normalized) {
      return { ok: false, error: invalidMsg };
    }
    return { ok: true, world: rehydrateWorldFromStorage(normalized) };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : invalidMsg,
    };
  }
}

export function listSaveSlots(): SaveSlotMeta[] {
  try {
    const raw = localStorage.getItem(STORAGE_INDEX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (s): s is SaveSlotMeta =>
          Boolean(s && typeof s === 'object' && typeof s.slotId === 'string' && s.slotId.trim())
      )
      .sort((a, b) => String(b.savedAt || '').localeCompare(String(a.savedAt || '')));
  } catch {
    return [];
  }
}

export function saveToSlot(
  slotId: string,
  world: WorldState
): { ok: boolean; error?: string; meta?: SaveSlotMeta } {
  const cleanSlotId = String(slotId || '').trim();
  if (!cleanSlotId) {
    return { ok: false, error: 'Invalid save slot ID.' };
  }

  try {
    const payload = dehydrateWorldForStorage(world);
    const json = JSON.stringify(payload);
    const byteSize = getUtf8ByteSize(json);
    const meta = buildSaveMeta(cleanSlotId, world, payload.savedAt, byteSize);

    const existing = listSaveSlots().filter((s) => s.slotId !== cleanSlotId);
    const nextList = [meta, ...existing];
    const kept = nextList.slice(0, MAX_SAVE_SLOTS);
    const evicted = nextList.slice(MAX_SAVE_SLOTS);

    // Free space from evicted slots first
    for (const old of evicted) {
      try {
        localStorage.removeItem(`${STORAGE_PREFIX}${old.slotId}`);
      } catch {
        // Ignore cleanup failures
      }
    }

    const payloadKey = `${STORAGE_PREFIX}${cleanSlotId}`;
    let finalMeta = meta;
    try {
      localStorage.setItem(payloadKey, json);
    } catch {
      // Retry once after pruning cached Day-1 baselines if storage is tight
      pruneOldBaselines(1);
      try {
        localStorage.setItem(payloadKey, json);
      } catch {
        // Explicit last-resort fallback: compact routine micro entries while keeping all macro canon intact
        const compactedPayload = dehydrateWorldForStorage(world, { compactMicroLimit: 2000 });
        const compactedJson = JSON.stringify(compactedPayload);
        localStorage.setItem(payloadKey, compactedJson);
        finalMeta = buildSaveMeta(
          cleanSlotId,
          world,
          compactedPayload.savedAt,
          getUtf8ByteSize(compactedJson)
        );
        console.warn(
          '[storageManager] localStorage quota exceeded; compacted micro ledger entries to 2000 while keeping full macro canon. Export .json for an uncompacted archive.'
        );
      }
    }

    localStorage.setItem(STORAGE_INDEX_KEY, JSON.stringify([finalMeta, ...kept.slice(1)]));
    return { ok: true, meta: finalMeta };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Storage quota exceeded';
    return {
      ok: false,
      error: `Save failed: ${msg}. Try deleting an older slot or exporting .json.`,
    };
  }
}

export function loadFromSlot(slotId: string): { ok: boolean; world?: WorldState; error?: string } {
  try {
    const cleanSlotId = String(slotId || '').trim();
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${cleanSlotId}`);
    if (!raw) return { ok: false, error: 'Save slot not found.' };
    return parseAndRehydrateJson(raw, 'Corrupted save data.');
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to parse save slot.',
    };
  }
}

export function deleteSaveSlot(slotId: string): void {
  try {
    const cleanSlotId = String(slotId || '').trim();
    localStorage.removeItem(`${STORAGE_PREFIX}${cleanSlotId}`);
    const next = listSaveSlots().filter((s) => s.slotId !== cleanSlotId);
    localStorage.setItem(STORAGE_INDEX_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage cleanup errors
  }
}

export function serializeWorldArchive(world: WorldState): string {
  return JSON.stringify(dehydrateWorldForStorage(world));
}

export function parseWorldArchive(
  jsonText: string
): { ok: boolean; world?: WorldState; error?: string } {
  return parseAndRehydrateJson(jsonText, 'Invalid Atlas Imperialis chronicle archive file.');
}

export async function listSaveSlotsAsync(): Promise<SaveSlotMeta[]> {
  if (typeof window !== 'undefined' && window.desktopAPI?.saves) {
    try {
      const list = await window.desktopAPI.saves.list();
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }
  return listSaveSlots();
}

export async function saveToSlotAsync(
  slotId: string,
  world: WorldState
): Promise<{ ok: boolean; error?: string; meta?: SaveSlotMeta }> {
  const cleanSlotId = String(slotId || '').trim();
  if (!cleanSlotId) {
    return { ok: false, error: 'Invalid save slot ID.' };
  }

  if (typeof window !== 'undefined' && window.desktopAPI?.saves) {
    try {
      const payload = dehydrateWorldForStorage(world);
      const json = JSON.stringify(payload);
      const meta = buildSaveMeta(
        cleanSlotId,
        world,
        payload.savedAt,
        getUtf8ByteSize(json)
      );
      const res = await window.desktopAPI.saves.write(cleanSlotId, json, meta);
      return res.ok ? { ok: true, meta } : { ok: false, error: res.error };
    } catch (err: unknown) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Desktop save failed.',
      };
    }
  }
  return saveToSlot(cleanSlotId, world);
}

export async function loadFromSlotAsync(
  slotId: string
): Promise<{ ok: boolean; world?: WorldState; error?: string }> {
  const cleanSlotId = String(slotId || '').trim();
  if (typeof window !== 'undefined' && window.desktopAPI?.saves) {
    try {
      const res = await window.desktopAPI.saves.read(cleanSlotId);
      if (!res.ok || !res.json) {
        return { ok: false, error: res.error || 'Save not found.' };
      }
      return parseAndRehydrateJson(res.json, 'Corrupted save data.');
    } catch (err: unknown) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to parse save.',
      };
    }
  }
  return loadFromSlot(cleanSlotId);
}

export async function deleteSaveSlotAsync(slotId: string): Promise<void> {
  const cleanSlotId = String(slotId || '').trim();
  if (typeof window !== 'undefined' && window.desktopAPI?.saves) {
    try {
      await window.desktopAPI.saves.delete(cleanSlotId);
    } catch {
      // Ignore desktop delete errors
    }
    return;
  }
  deleteSaveSlot(cleanSlotId);
}

function getBaselineStorageKey(seed: string | number | undefined): string {
  const cleanSeed = String(seed ?? 'default').replace(/[^a-zA-Z0-9_-]/g, '_');
  return `${BASELINE_PREFIX}${cleanSeed}`;
}

function readBaselineIndex(): string[] {
  try {
    const raw = localStorage.getItem(BASELINE_INDEX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((k): k is string => typeof k === 'string')
      : [];
  } catch {
    return [];
  }
}

function pruneOldBaselines(maxKeep = MAX_BASELINE_SLOTS): void {
  try {
    const tracked = readBaselineIndex();
    if (tracked.length > maxKeep) {
      const toRemove = tracked.slice(maxKeep);
      for (const key of toRemove) {
        localStorage.removeItem(key);
      }
      localStorage.setItem(BASELINE_INDEX_KEY, JSON.stringify(tracked.slice(0, maxKeep)));
      return;
    }

    // Also sweep untracked legacy baseline keys if over limit
    const allKeys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(BASELINE_PREFIX)) allKeys.push(k);
    }
    for (const k of allKeys) {
      if (!tracked.includes(k) && tracked.length + 1 > maxKeep) {
        localStorage.removeItem(k);
      }
    }
  } catch {
    // Ignore storage cleanup errors
  }
}

export function saveBaselineSlot(world: WorldState): boolean {
  const key = getBaselineStorageKey(world.settings?.seed);
  try {
    const json = serializeWorldArchive(world);
    const nextOrder = [key, ...readBaselineIndex().filter((k) => k !== key)];
    for (const oldKey of nextOrder.slice(MAX_BASELINE_SLOTS)) {
      localStorage.removeItem(oldKey);
    }
    localStorage.setItem(BASELINE_INDEX_KEY, JSON.stringify(nextOrder.slice(0, MAX_BASELINE_SLOTS)));

    try {
      localStorage.setItem(key, json);
    } catch {
      // If quota hit, keep only the newest baseline and retry
      pruneOldBaselines(0);
      localStorage.setItem(BASELINE_INDEX_KEY, JSON.stringify([key]));
      localStorage.setItem(key, json);
    }
    return true;
  } catch {
    return false;
  }
}

export function hasBaselineSlot(seed: string | number | undefined): boolean {
  try {
    const key = getBaselineStorageKey(seed);
    for (let i = 0; i < localStorage.length; i++) {
      if (localStorage.key(i) === key) return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function loadBaselineSlot(
  seed: string | number | undefined
): { ok: boolean; world?: WorldState; error?: string } {
  try {
    const raw = localStorage.getItem(getBaselineStorageKey(seed));
    if (!raw) return { ok: false, error: 'No Day-1 creation baseline found.' };
    return parseWorldArchive(raw);
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to load baseline slot.',
    };
  }
}

export function deleteBaselineSlot(seed: string | number | undefined): void {
  try {
    const key = getBaselineStorageKey(seed);
    localStorage.removeItem(key);
    const next = readBaselineIndex().filter((k) => k !== key);
    localStorage.setItem(BASELINE_INDEX_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage cleanup errors
  }
}