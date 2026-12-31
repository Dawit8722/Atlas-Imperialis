// src/engine/worldMigration.ts
import type { Character, WorldState } from '../types/world';
import type { DepthFlagMode, DepthModuleKey } from './proceduralDepthCore';
import { syncLedgerFromHistory } from './canonicalLedgerEngine';
import type { FrozenIdentityMeta } from './identitySnapshot';

function backfillLegacyLedgerIdentityMeta(world: WorldState): number {
  const ledger = world.canonicalLedger;
  if (!Array.isArray(ledger) || ledger.length === 0) return 0;
  const realmById = new Map((world.realms || []).map((r) => [r.id, r]));
  const charById = new Map((world.characters || []).map((c) => [c.id, c]));
  const chainIndex = world.ledgerChainIndex || {};
  const idIndex = world.ledgerIdIndex || {};
  let updated = 0;

  for (let i = 0; i < ledger.length; i++) {
    const entry = ledger[i];
    const meta = (entry.meta || {}) as Record<string, unknown>;
    if (meta.nameProvenance === 'frozen' || meta.nameProvenance === 'legacy') continue;

    let resolvedRealmName: string | undefined;
    if (entry.chainId && chainIndex[entry.chainId]) {
      for (const relId of chainIndex[entry.chainId]) {
        const relIdx = idIndex[relId];
        const relEntry = relIdx !== undefined ? ledger[relIdx] : undefined;
        const relName = relEntry?.meta?.realmNameAtTime;
        if (typeof relName === 'string' && relName.length > 0) {
          resolvedRealmName = relName;
          break;
        }
      }
    }
    const actor = entry.primaryActorId ? charById.get(entry.primaryActorId) : undefined;
    const realm = entry.realmId ? realmById.get(entry.realmId) : undefined;
    const pronoun: FrozenIdentityMeta['genderPronoun'] =
      actor?.gender === 'female' ? 'she' : actor?.gender === 'male' ? 'he' : 'they';

    const nextMeta = Object.freeze({
      ...meta,
      ...(resolvedRealmName
        ? { realmNameAtTime: resolvedRealmName }
        : realm?.name
        ? { realmNameAtTime: realm.name }
        : {}),
      ...(actor?.titleTier || actor?.title
        ? { titleAtTime: actor.titleTier || actor.title }
        : {}),
      ...(actor ? { genderPronoun: pronoun } : {}),
      nameProvenance: 'legacy' as const,
    });
    ledger[i] = Object.freeze({
      ...entry,
      meta: nextMeta,
    });
    updated++;
  }
  return updated;
}

export const CURRENT_WORLD_SCHEMA_VERSION = 9;

export const ALL_DEPTH_MODULES: readonly DepthModuleKey[] = [
  'disposition_engine',
  'psycho_environment',
  'causal_graph',
  'institutional_memory',
  'consequence_density',
  'affordance_generator',
  'narrative_editor',
  'population_conservation',
  'ai_deliberation',
  'ai_theory_of_mind',
  'epidemic_sir',
  'culture_ethnogenesis',
  'religion_schism_cascade',
  'tech_diffusion_curve',
  'climate_markov_chains',
  'market_price_elasticity',
];

export type DepthPresetName = 'off' | 'shadowAll' | 'liveWaveA' | 'liveWaveB' | 'liveWaveC' | 'liveAll';

export const DEPTH_PRESETS: Record<DepthPresetName, Record<DepthModuleKey, DepthFlagMode>> = {
  off: {
    disposition_engine: 'OFF',
    psycho_environment: 'OFF',
    causal_graph: 'OFF',
    institutional_memory: 'OFF',
    consequence_density: 'OFF',
    affordance_generator: 'OFF',
    narrative_editor: 'OFF',
    population_conservation: 'OFF',
    ai_deliberation: 'OFF',
    ai_theory_of_mind: 'OFF',
    epidemic_sir: 'OFF',
    culture_ethnogenesis: 'OFF',
    religion_schism_cascade: 'OFF',
    tech_diffusion_curve: 'OFF',
    climate_markov_chains: 'OFF',
    market_price_elasticity: 'OFF',
  },
  shadowAll: {
    disposition_engine: 'SHADOW',
    psycho_environment: 'SHADOW',
    causal_graph: 'SHADOW',
    institutional_memory: 'SHADOW',
    consequence_density: 'SHADOW',
    affordance_generator: 'SHADOW',
    narrative_editor: 'SHADOW',
    population_conservation: 'SHADOW',
    ai_deliberation: 'SHADOW',
    ai_theory_of_mind: 'SHADOW',
    epidemic_sir: 'SHADOW',
    culture_ethnogenesis: 'SHADOW',
    religion_schism_cascade: 'SHADOW',
    tech_diffusion_curve: 'SHADOW',
    climate_markov_chains: 'SHADOW',
    market_price_elasticity: 'SHADOW',
  },
  liveWaveA: {
    disposition_engine: 'LIVE',
    psycho_environment: 'LIVE',
    causal_graph: 'SHADOW',
    institutional_memory: 'SHADOW',
    consequence_density: 'OFF',
    affordance_generator: 'OFF',
    narrative_editor: 'OFF',
    population_conservation: 'SHADOW',
    ai_deliberation: 'OFF',
    ai_theory_of_mind: 'OFF',
    epidemic_sir: 'SHADOW',
    culture_ethnogenesis: 'OFF',
    religion_schism_cascade: 'OFF',
    tech_diffusion_curve: 'OFF',
    climate_markov_chains: 'SHADOW',
    market_price_elasticity: 'SHADOW',
  },
  liveWaveB: {
    disposition_engine: 'LIVE',
    psycho_environment: 'LIVE',
    causal_graph: 'LIVE',
    institutional_memory: 'LIVE',
    consequence_density: 'SHADOW',
    affordance_generator: 'SHADOW',
    narrative_editor: 'OFF',
    population_conservation: 'LIVE',
    ai_deliberation: 'SHADOW',
    ai_theory_of_mind: 'SHADOW',
    epidemic_sir: 'LIVE',
    culture_ethnogenesis: 'SHADOW',
    religion_schism_cascade: 'SHADOW',
    tech_diffusion_curve: 'SHADOW',
    climate_markov_chains: 'LIVE',
    market_price_elasticity: 'LIVE',
  },
  liveWaveC: {
    disposition_engine: 'LIVE',
    psycho_environment: 'LIVE',
    causal_graph: 'LIVE',
    institutional_memory: 'LIVE',
    consequence_density: 'LIVE',
    affordance_generator: 'LIVE',
    narrative_editor: 'SHADOW',
    population_conservation: 'LIVE',
    ai_deliberation: 'SHADOW',
    ai_theory_of_mind: 'LIVE',
    epidemic_sir: 'LIVE',
    culture_ethnogenesis: 'LIVE',
    religion_schism_cascade: 'LIVE',
    tech_diffusion_curve: 'LIVE',
    climate_markov_chains: 'LIVE',
    market_price_elasticity: 'LIVE',
  },
  liveAll: {
    disposition_engine: 'LIVE',
    psycho_environment: 'LIVE',
    causal_graph: 'LIVE',
    institutional_memory: 'LIVE',
    consequence_density: 'LIVE',
    affordance_generator: 'LIVE',
    narrative_editor: 'LIVE',
    population_conservation: 'LIVE',
    ai_deliberation: 'LIVE',
    ai_theory_of_mind: 'LIVE',
    epidemic_sir: 'LIVE',
    culture_ethnogenesis: 'LIVE',
    religion_schism_cascade: 'LIVE',
    tech_diffusion_curve: 'LIVE',
    climate_markov_chains: 'LIVE',
    market_price_elasticity: 'LIVE',
  },
};

export function applyDepthPreset(world: WorldState, preset: DepthPresetName): void {
  world.depthFlags = { ...DEPTH_PRESETS[preset] };
}

export interface WorldMigrationReport {
  migrated: boolean;
  fromVersion: number;
  toVersion: number;
  changes: string[];
}

function stripStaleChildPrefix(title: string | undefined): string | undefined {
  if (!title) return title;
  const trimmed = title.trim();
  const cleaned = trimmed
    .replace(/^(?:Bastard\s+)?Child\s+of\s+House\s+/i, 'Scion of House ')
    .replace(/^Youth\s+of\s+/i, 'Scion of ')
    .replace(/^Child\s+/i, '');
  return cleaned || undefined;
}

/**
 * Idempotently upgrades legacy saved worlds to CURRENT_WORLD_SCHEMA_VERSION.
 * Safe to call on every load; preserves any explicit depthFlags already configured.
 */
export function migrateLegacyWorldCanon(world: WorldState): WorldMigrationReport {
  const fromVersion = typeof world.schemaVersion === 'number' ? world.schemaVersion : 0;
  const changes: string[] = [];

  // 1. Ensure depthFlags exist with safe 'OFF' defaults
  if (!world.depthFlags) {
    world.depthFlags = { ...DEPTH_PRESETS.off };
    changes.push('initialized depthFlags to OFF');
  } else {
    let added = 0;
    for (const key of ALL_DEPTH_MODULES) {
      if (!world.depthFlags[key]) {
        world.depthFlags[key] = 'OFF';
        added++;
      }
    }
    if (added > 0) {
      changes.push(`backfilled ${added} missing depthFlags to OFF`);
    }
  }

  // 2. Ensure append-only epoch boundary tracker exists
  if (!Array.isArray(world.frozenEpochEndYears)) {
    world.frozenEpochEndYears = [];
    changes.push('initialized frozenEpochEndYears');
  }

  // 3. Clean stale "Child" role/title prefixes on adults (age >= 16)
  let promotedAdults = 0;
  let backfilledEpithetYears = 0;
  for (const ch of world.characters || []) {
    if ((ch.age ?? 18) >= 16) {
      if (ch.role === 'Child') {
        ch.role = ch.houseName ? 'Noble Scion' : 'Court Noble';
        promotedAdults++;
      }
      if (ch.title && /^(?:bastard\s+)?child\b|^youth\s+of\b/i.test(ch.title.trim())) {
        const nextTitle = stripStaleChildPrefix(ch.title);
        if (nextTitle && nextTitle !== ch.title) {
          ch.title = nextTitle;
          promotedAdults++;
        }
      }
    }

    // 4. Backfill epithetYear from existing memory entries if absent
    const chExt = ch as Character & { epithetYear?: number };
    if (ch.epithet && typeof chExt.epithetYear !== 'number' && Array.isArray(ch.memories)) {
      for (let i = ch.memories.length - 1; i >= 0; i--) {
        const m = ch.memories[i];
        if (m.label?.startsWith('Known as "') && typeof m.year === 'number') {
          chExt.epithetYear = m.year;
          backfilledEpithetYears++;
          break;
        }
      }
    }
  }
  if (promotedAdults > 0) {
    changes.push(`cleared ${promotedAdults} stale adult Child role/title prefixes`);
  }
  if (backfilledEpithetYears > 0) {
    changes.push(`backfilled ${backfilledEpithetYears} epithetYear timestamps`);
  }

  // 5. Deduplicate saga entries by ID if any legacy save accrued duplicates
  if (Array.isArray(world.sagas) && world.sagas.length > 1) {
    const seen = new Set<string>();
    const deduped = world.sagas.filter((s) => {
      if (seen.has(s.id)) return false;
      seen.add(s.id);
      return true;
    });
    if (deduped.length !== world.sagas.length) {
      changes.push(`removed ${world.sagas.length - deduped.length} duplicate sagas`);
      world.sagas = deduped;
    }
  }

  const ingestedLedger = syncLedgerFromHistory(world);
  if (ingestedLedger > 0) {
    changes.push(`synced ${ingestedLedger} legacy events into immutable canonical ledger`);
  }

  const backfilledIdentity = backfillLegacyLedgerIdentityMeta(world);
  if (backfilledIdentity > 0) {
    changes.push(`tagged ${backfilledIdentity} legacy ledger entries with nameProvenance='legacy'`);
  }

  if (fromVersion < CURRENT_WORLD_SCHEMA_VERSION) {
    world.schemaVersion = CURRENT_WORLD_SCHEMA_VERSION;
    changes.push(`stamped schemaVersion=${CURRENT_WORLD_SCHEMA_VERSION}`);
  }

  return {
    migrated: changes.length > 0,
    fromVersion,
    toVersion: world.schemaVersion ?? CURRENT_WORLD_SCHEMA_VERSION,
    changes,
  };
}
