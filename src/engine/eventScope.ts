import type { Character, HistoricalEvent, WorldState } from '../types/world';
import { sanitizeHouseName } from './namingEngine';
import {
  buildRoyalLineageLookup,
  isCharacterRoyalLineage,
  type RoyalLineageLookup,
} from './fantasyTables';

const SCOPED_EVENT_ID_PREFIXES = [
  'hist_coming_of_age_',
  'hist_birth',
  'hist_stillbirth',
  'hist_silent_nursery',
  'hist_build_start_',
  'hist_build_done_',
  'hist_upgrade',
  'hist_ship_launch_',
  'hist_road_',
  'hist_tourney_',
];

/**
 * Returns true for personal life-cycle, local construction, and similar domestic events
 * that should be restricted to the player's selected realm and royal family / selected house.
 */
export function isPersonalOrCivicEvent(ev: Pick<HistoricalEvent, 'id' | 'title'>): boolean {
  const id = String(ev.id || '');
  if (SCOPED_EVENT_ID_PREFIXES.some((prefix) => id.startsWith(prefix))) {
    return true;
  }
  const title = String(ev.title || '');
  return /^(Coming of Age:|Birth in House |Construction Begun:|Civic Expansion:|Warship Launched:|Grand Project (?:Begun|Completed):)/i.test(
    title
  );
}

function getCharacterById(
  id: string | undefined,
  world: WorldState,
  charById?: Map<string, Character>
): Character | undefined {
  if (!id) return undefined;
  return charById ? charById.get(id) : (world.characters || []).find((c) => c.id === id);
}

function isImmediateRoyalFamily(
  ch: Character,
  world: WorldState,
  targetRealmId?: string | null,
  charById?: Map<string, Character>
): boolean {
  if (ch.role === 'Monarch' || ch.role === 'Crown Heir' || ch.role === 'Heir') return true;
  if (ch.id === world.monarchId) return true;
  const realms = targetRealmId
    ? (world.realms || []).filter((r) => r.id === targetRealmId)
    : world.realms || [];
  for (const r of realms) {
    if (!r.rulerId) continue;
    if (ch.id === r.rulerId) return true;
    const ruler = getCharacterById(r.rulerId, world, charById);
    if (!ruler) continue;
    if (ch.spouseId === ruler.id || ruler.spouseId === ch.id) return true;
    if (ruler.heirId && ch.id === ruler.heirId) return true;
    if (ch.knownFatherId === ruler.id || ch.motherId === ruler.id) return true;
    if (ruler.knownFatherId === ch.id || ruler.motherId === ch.id) return true;
    if (
      ruler.children?.includes(ch.id) ||
      (ch.knownFatherId && ch.knownFatherId === ruler.knownFatherId) ||
      (ch.motherId && ch.motherId === ruler.motherId)
    ) {
      return true;
    }
    const rHouse = sanitizeHouseName(ruler.houseName).toLowerCase();
    const cHouse = sanitizeHouseName(ch.houseName).toLowerCase();
    if (rHouse && cHouse && rHouse === cHouse) return true;
  }
  return false;
}

/**
 * Checks whether a personal, dynastic, or construction event should be reported to the player.
 * - Realm scope: if a realm is selected by the player (`world.playerRealmId`), only events in that realm pass.
 * - Family/house scope: only members of the royal family OR the house selected by the user pass.
 */
export function shouldReportScopedEvent(
  world: WorldState,
  opts: {
    realmId?: string;
    primaryActorId?: string;
    secondaryActorId?: string;
    allowNoActorIfSelectedRealm?: boolean;
    charById?: Map<string, Character>;
    royalLookup?: RoyalLineageLookup;
    extraHouseName?: string | null;
  }
): boolean {
  const playerRealmId = world.playerRealmId || null;
  const primary = getCharacterById(opts.primaryActorId, world, opts.charById);
  const secondary = getCharacterById(opts.secondaryActorId, world, opts.charById);
  const eventRealmId = opts.realmId || primary?.realmId || secondary?.realmId;

  // 1. Strict selected-realm gate whenever the player has selected a realm.
  if (playerRealmId && eventRealmId !== playerRealmId) {
    return false;
  }

  // 2. Collect houses considered "selected / royal" for reporting.
  const trackedHouses = new Set<string>();
  const addHouse = (h?: string | null) => {
    const clean = sanitizeHouseName(h || '').toLowerCase();
    if (clean && clean !== 'unknown') trackedHouses.add(clean);
  };
  addHouse(world.playerHouseName);
  addHouse(opts.extraHouseName);

  if (playerRealmId) {
    const pRealm = (world.realms || []).find((r) => r.id === playerRealmId);
    if (pRealm?.rulerId) {
      const ruler = getCharacterById(pRealm.rulerId, world, opts.charById);
      addHouse(ruler?.houseName);
    }
  }

  const actors = [primary, secondary].filter((c): c is Character => Boolean(c));
  if (actors.length === 0) {
    return Boolean(opts.allowNoActorIfSelectedRealm && playerRealmId && eventRealmId === playerRealmId);
  }

  let lookup = opts.royalLookup;
  const getLookup = () => {
    if (!lookup) lookup = buildRoyalLineageLookup(world);
    return lookup;
  };

  for (const actor of actors) {
    const actorHouse = sanitizeHouseName(actor.houseName).toLowerCase();
    if (actorHouse && trackedHouses.has(actorHouse)) return true;
    if (isImmediateRoyalFamily(actor, world, playerRealmId || actor.realmId, opts.charById)) {
      return true;
    }
    if (isCharacterRoyalLineage(actor, world, getLookup())) {
      return true;
    }
  }

  return false;
}
