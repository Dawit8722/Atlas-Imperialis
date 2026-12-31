// PERF3: bounded hot working set. Characters dead >= COMPACT_AFTER_YEARS keep
// identity, genealogy, trait display, heraldry & death facts (dynasty tree and
// chronicles stay intact) but release heavy runtime object arrays. The ledger —
// not character state — is the historical record (T2), so this is lossless
// where it matters. Deterministic: no RNG, idempotent via compactedAtYear.
import type { WorldState } from '../../types/world';

export const COMPACT_AFTER_YEARS = 25;

export function compactLongDead(world: WorldState, afterYears = COMPACT_AFTER_YEARS): number {
  const y = world.currentYear || 1042;
  let n = 0;
  for (const c of world.characters || []) {
    if (c.isAlive !== false) continue;
    if (c.deathYear === undefined || y - c.deathYear < afterYears) continue;
    if (c.compactedAtYear !== undefined) continue;

    // KEEP: name, house, titles, role, gender, age, birth/death facts, epithet,
    // personality/congenital/physicalHealth traits, education, coatOfArms,
    // motherId/realFatherId/knownFatherId/children/bastardIds/spouse & bond ids,
    // battle counters, darkSecret/tragicFlaw/ambition strings.

    // CLEAR: heavy runtime objects & unbounded logs.
    c.memories = undefined;
    c.activeThoughts = undefined;
    c.lifestyleState = undefined;          // deedsLog grows unbounded per character
    c.lifestylePerks = undefined;
    c.completedAmbitions = undefined;
    c.claims = undefined;
    c.crimes = undefined;
    c.grudges = undefined;
    c.judicialStigmas = undefined;
    c.skillPassions = undefined;
    c.courtPosition = undefined;
    c.organicGravitas = undefined;
    c.dispositionState = undefined;
    c.personalityWeights = undefined;
    c.activeScheme = undefined;
    c.knownCharacterSecrets = undefined;
    c.v17SecretsHeld = undefined;
    c.v17Traits = undefined;
    c.commanderTraits = [];
    c.lifestyleTraits = [];
    c.knownSecrets = [];
    c.hooksHeld = [];
    c.hooksOnMe = [];
    c.hooks = undefined;
    c.opinions = {};
    c.vassalIds = undefined;               // stale post-succession; living index ignores dead
    c.heldHoldingIds = undefined;          // stale post-succession
    c.encounteredEnemyRealms = undefined;
    c.warTraitEvents = undefined;
    c.extraditionDemandedFromRealms = undefined;
    c.regentId = undefined;

    c.compactedAtYear = y;
    n++;
  }
  return n;
}