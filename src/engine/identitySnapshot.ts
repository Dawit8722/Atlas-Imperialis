// src/engine/identitySnapshot.ts
// T6: Identity freezing helpers for immutable historical records.
// Prevents later realm renames, rank promotions, or legacy backfills from rewriting past chronicles.

import type { WorldState } from '../types/world';

export interface FrozenIdentityMeta {
  realmNameAtTime?: string;
  titleAtTime?: string;
  genderPronoun?: 'he' | 'she' | 'they';
  nameProvenance: 'frozen' | 'legacy';
}

export function freezeIdentitySnapshot(
  world: WorldState,
  realmId?: string,
  actorId?: string
): FrozenIdentityMeta {
  const realm = realmId ? world.realms?.find((r) => r.id === realmId) : undefined;
  const actor = actorId ? world.characters?.find((c) => c.id === actorId) : undefined;

  const genderPronoun: FrozenIdentityMeta['genderPronoun'] = actor
    ? actor.gender === 'female'
      ? 'she'
      : actor.gender === 'male'
      ? 'he'
      : 'they'
    : undefined;

  return {
    ...(realm?.name ? { realmNameAtTime: realm.name } : {}),
    ...(actor?.titleTier ? { titleAtTime: actor.titleTier } : {}),
    ...(genderPronoun ? { genderPronoun } : {}),
    nameProvenance: realm || actor ? 'frozen' : 'legacy',
  };
}
