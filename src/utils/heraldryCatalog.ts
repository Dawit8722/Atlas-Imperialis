import {
  ChargeCategory,
  CustomChargeDef,
  setCustomCharges,
  setDeletedChargeIds,
} from '../engine/heraldry';
import { clearHeraldryCaches } from './heraldryBridge';

export interface HeraldryCatalogState {
  deletedChargeIds: string[];
  customCharges: CustomChargeDef[];
}

const STORAGE_KEY = 'atlas_imperialis_heraldry_catalog_v1';

let memoryState: HeraldryCatalogState = {
  deletedChargeIds: [],
  customCharges: [],
};
let initialized = false;
const listeners = new Set<(state: HeraldryCatalogState) => void>();

function sanitizeCatalog(raw: unknown): HeraldryCatalogState {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const deletedChargeIds = Array.isArray(obj.deletedChargeIds)
    ? Array.from(
        new Set(
          obj.deletedChargeIds.filter(
            (x): x is string => typeof x === 'string' && x.trim().length > 0 && x.length <= 80
          )
        )
      )
    : [];
  const customCharges = Array.isArray(obj.customCharges)
    ? obj.customCharges
        .filter(
          (c): c is CustomChargeDef =>
            Boolean(c) &&
            typeof c === 'object' &&
            typeof (c as CustomChargeDef).id === 'string' &&
            typeof (c as CustomChargeDef).label === 'string' &&
            typeof (c as CustomChargeDef).path === 'string' &&
            (c as CustomChargeDef).path.trim().length > 0
        )
        .map((c) => ({
          id: c.id,
          label: c.label,
          category: c.category || 'civic',
          path: c.path.trim(),
          viewBoxSize: Number.isFinite(c.viewBoxSize) && (c.viewBoxSize ?? 0) > 0 ? c.viewBoxSize : 512,
        }))
    : [];
  return { deletedChargeIds, customCharges };
}

function readLocalCatalog(): HeraldryCatalogState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { deletedChargeIds: [], customCharges: [] };
    return sanitizeCatalog(JSON.parse(raw));
  } catch {
    return { deletedChargeIds: [], customCharges: [] };
  }
}

function writeLocalCatalog(state: HeraldryCatalogState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

function applyCatalog(next: HeraldryCatalogState, persistLocal = true): HeraldryCatalogState {
  memoryState = sanitizeCatalog(next);
  setDeletedChargeIds(memoryState.deletedChargeIds);
  setCustomCharges(memoryState.customCharges);
  clearHeraldryCaches();
  if (persistLocal) {
    writeLocalCatalog(memoryState);
  }
  listeners.forEach((fn) => {
    try {
      fn(memoryState);
    } catch {
      // ignore listener errors
    }
  });
  return memoryState;
}

export function getHeraldryCatalog(): HeraldryCatalogState {
  if (!initialized) {
    initialized = true;
    applyCatalog(readLocalCatalog(), false);
  }
  return memoryState;
}

export function subscribeHeraldryCatalog(fn: (state: HeraldryCatalogState) => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/**
 * Hydrates the heraldry charge catalog from localStorage immediately,
 * then synchronizes with the persistent server catalog (/api/heraldry/catalog).
 */
export async function initHeraldryCatalog(): Promise<HeraldryCatalogState> {
  if (!initialized) {
    initialized = true;
    applyCatalog(readLocalCatalog(), false);
  }
  try {
    const res = await fetch('/api/heraldry/catalog', { cache: 'no-store' });
    if (!res.ok) return memoryState;
    const data = await res.json();
    if (data?.ok) {
      return applyCatalog({
        deletedChargeIds: data.deletedChargeIds || [],
        customCharges: data.customCharges || [],
      });
    }
  } catch {
    // Offline or static runtime — keep localStorage state
  }
  return memoryState;
}

/**
 * Permanently deletes a vector charge from the catalog (both built-in exclusion
 * and custom SVG removal). Persists to server disk (when available) + localStorage.
 */
export async function deleteHeraldryChargePermanently(
  id: string
): Promise<{ ok: boolean; persistedToServer: boolean; state: HeraldryCatalogState; error?: string }> {
  const cleanId = id.trim();
  if (!cleanId) {
    return { ok: false, persistedToServer: false, state: memoryState, error: 'Missing charge id.' };
  }

  // Optimistically update local state immediately
  const isCustom = memoryState.customCharges.some((c) => c.id === cleanId);
  const optimistic: HeraldryCatalogState = isCustom
    ? {
        deletedChargeIds: memoryState.deletedChargeIds.filter((x) => x !== cleanId),
        customCharges: memoryState.customCharges.filter((c) => c.id !== cleanId),
      }
    : {
        deletedChargeIds: Array.from(new Set([...memoryState.deletedChargeIds, cleanId])),
        customCharges: memoryState.customCharges,
      };
  applyCatalog(optimistic);

  try {
    const res = await fetch(`/api/heraldry/charges/${encodeURIComponent(cleanId)}/delete`, {
      method: 'POST',
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.ok) {
        const synced = applyCatalog({
          deletedChargeIds: data.deletedChargeIds || optimistic.deletedChargeIds,
          customCharges: data.customCharges || optimistic.customCharges,
        });
        return { ok: true, persistedToServer: true, state: synced };
      }
    }
  } catch {
    // Offline fallback — already persisted in localStorage
  }

  return { ok: true, persistedToServer: false, state: memoryState };
}

export async function restoreHeraldryCharge(
  id: string
): Promise<{ ok: boolean; persistedToServer: boolean; state: HeraldryCatalogState }> {
  const cleanId = id.trim();
  const optimistic: HeraldryCatalogState = {
    deletedChargeIds: memoryState.deletedChargeIds.filter((x) => x !== cleanId),
    customCharges: memoryState.customCharges,
  };
  applyCatalog(optimistic);

  try {
    const res = await fetch(`/api/heraldry/charges/${encodeURIComponent(cleanId)}/restore`, {
      method: 'POST',
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.ok) {
        const synced = applyCatalog({
          deletedChargeIds: data.deletedChargeIds || optimistic.deletedChargeIds,
          customCharges: data.customCharges || optimistic.customCharges,
        });
        return { ok: true, persistedToServer: true, state: synced };
      }
    }
  } catch {
    // Offline fallback
  }

  return { ok: true, persistedToServer: false, state: memoryState };
}

export function extractSvgPathAndViewBox(rawInput: string): {
  path: string | null;
  viewBoxSize: number;
  error?: string;
} {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { path: null, viewBoxSize: 512, error: 'Paste SVG markup or path data first.' };
  }

  // Case 1: Full SVG markup or <path ...> snippet
  if (trimmed.includes('<')) {
    let viewBoxSize = 512;
    const vbMatch = trimmed.match(/viewBox\s*=\s*["']\s*[-\d.]+\s+[-\d.]+\s+([\d.]+)\s+([\d.]+)\s*["']/i);
    if (vbMatch) {
      const vbW = Number(vbMatch[1]);
      const vbH = Number(vbMatch[2]);
      if (Number.isFinite(vbW) && Number.isFinite(vbH) && vbW > 0 && vbH > 0) {
        viewBoxSize = Math.round(Math.max(vbW, vbH));
      }
    }
    const pathMatches = Array.from(trimmed.matchAll(/<path[^>]*\sd\s*=\s*["']([^"']+)["']/gi)).map((m) =>
      m[1].trim()
    );
    const combined = pathMatches.filter(Boolean).join(' ');
    if (!combined) {
      return {
        path: null,
        viewBoxSize,
        error: 'No <path d="..."> element found in the pasted SVG.',
      };
    }
    if (!/^[MmZzLlHhVvCcSsQqTtAa0-9eE.,+\-\s]+$/.test(combined)) {
      return {
        path: null,
        viewBoxSize,
        error: 'SVG path contains unsupported characters.',
      };
    }
    return { path: combined, viewBoxSize };
  }

  // Case 2: Raw path "d" string
  if (!/^[MmZzLlHhVvCcSsQqTtAa0-9eE.,+\-\s]+$/.test(trimmed)) {
    return {
      path: null,
      viewBoxSize: 512,
      error: 'Invalid path data. Paste a valid <svg>, <path d="...">, or raw path string.',
    };
  }
  return { path: trimmed, viewBoxSize: 512 };
}

export async function saveCustomHeraldryCharge(input: {
  label: string;
  category: ChargeCategory;
  path: string;
  viewBoxSize?: number;
}): Promise<{ ok: boolean; id?: string; persistedToServer: boolean; state: HeraldryCatalogState; error?: string }> {
  const label = input.label.trim();
  const path = input.path.trim();
  const viewBoxSize =
    Number.isFinite(input.viewBoxSize) && (input.viewBoxSize ?? 0) > 0
      ? Math.round(input.viewBoxSize!)
      : 512;

  if (!label) {
    return { ok: false, persistedToServer: false, state: memoryState, error: 'Enter a name for the SVG charge.' };
  }
  if (!/^[MmZzLlHhVvCcSsQqTtAa0-9eE.,+\-\s]+$/.test(path)) {
    return { ok: false, persistedToServer: false, state: memoryState, error: 'Invalid SVG path coordinates.' };
  }

  try {
    const res = await fetch('/api/heraldry/custom-charges', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ label, category: input.category, path, viewBoxSize }),
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.ok) {
      const synced = applyCatalog({
        deletedChargeIds: data.deletedChargeIds || memoryState.deletedChargeIds,
        customCharges: data.customCharges || memoryState.customCharges,
      });
      return { ok: true, id: data.id, persistedToServer: true, state: synced };
    }
    if (data?.error) {
      return { ok: false, persistedToServer: false, state: memoryState, error: data.error };
    }
  } catch {
    // Offline fallback below
  }

  const slug =
    label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'emblem';
  const id = `custom-${slug}-${Date.now().toString(36).slice(-5)}`;
  const next: HeraldryCatalogState = {
    deletedChargeIds: memoryState.deletedChargeIds.filter((x) => x !== id),
    customCharges: [{ id, label, category: input.category, path, viewBoxSize }, ...memoryState.customCharges],
  };
  applyCatalog(next);
  return { ok: true, id, persistedToServer: false, state: next };
}
