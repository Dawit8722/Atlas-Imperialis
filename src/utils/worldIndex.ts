import { Burg, Character, County, Realm, WorldCell, WorldState } from '../types/world';

export interface WorldTickIndex {
  livingChars: Character[];
  charById: Map<string, Character>;
  livingByRealm: Map<string, Character[]>;
  livingByCounty: Map<string, Character[]>;
  vassalsByLiege: Map<string, Character[]>;
  charsByHouse: Map<string, Character[]>;
  realmById: Map<string, Realm>;
  realmByRulerId: Map<string, Realm>;
  countyById: Map<string, County>;
  burgById: Map<string, Burg>;
  burgsByOwner: Map<string, Burg[]>;
  burgsByRealm: Map<string, Burg[]>;
  cellByIndex: Map<number, WorldCell>;
  warPairs: Set<string>;
}

/**
 * Single-pass O(N) lookup index built once per simulation tick to replace
 * nested O(N^2) character/burg/cell `.find()` and `.filter()` scans.
 */
export function buildWorldIndex(world: WorldState): WorldTickIndex {
  const livingChars: Character[] = [];
  const charById = new Map<string, Character>();
  const livingByRealm = new Map<string, Character[]>();
  const livingByCounty = new Map<string, Character[]>();
  const vassalsByLiege = new Map<string, Character[]>();
  const charsByHouse = new Map<string, Character[]>();

  for (const ch of world.characters || []) {
    charById.set(ch.id, ch);
    const houseKey = (ch.houseName || '').trim();
    if (houseKey) {
      let hArr = charsByHouse.get(houseKey);
      if (!hArr) {
        hArr = [];
        charsByHouse.set(houseKey, hArr);
      }
      hArr.push(ch);
    }
    if (ch.isAlive === false) continue;

    livingChars.push(ch);

    if (ch.realmId) {
      let rArr = livingByRealm.get(ch.realmId);
      if (!rArr) {
        rArr = [];
        livingByRealm.set(ch.realmId, rArr);
      }
      rArr.push(ch);
    }
    if (ch.countyId) {
      let cArr = livingByCounty.get(ch.countyId);
      if (!cArr) {
        cArr = [];
        livingByCounty.set(ch.countyId, cArr);
      }
      cArr.push(ch);
    }
    if (ch.liegeId) {
      let vArr = vassalsByLiege.get(ch.liegeId);
      if (!vArr) {
        vArr = [];
        vassalsByLiege.set(ch.liegeId, vArr);
      }
      vArr.push(ch);
    }
  }

  const realmById = new Map<string, Realm>();
  const realmByRulerId = new Map<string, Realm>();
  for (const r of world.realms || []) {
    realmById.set(r.id, r);
    if (r.rulerId) realmByRulerId.set(r.rulerId, r);
  }

  const countyById = new Map<string, County>();
  for (const c of world.counties || []) {
    countyById.set(c.id, c);
  }

  const burgById = new Map<string, Burg>();
  const burgsByOwner = new Map<string, Burg[]>();
  const burgsByRealm = new Map<string, Burg[]>();
  for (const b of world.burgs || []) {
    burgById.set(b.id, b);
    if (b.ownerId) {
      let bo = burgsByOwner.get(b.ownerId);
      if (!bo) {
        bo = [];
        burgsByOwner.set(b.ownerId, bo);
      }
      bo.push(b);
    }
    if (b.stateId) {
      let br = burgsByRealm.get(b.stateId);
      if (!br) {
        br = [];
        burgsByRealm.set(b.stateId, br);
      }
      br.push(b);
    }
  }

  const cellByIndex = new Map<number, WorldCell>();
  for (const cell of world.cells || []) {
    cellByIndex.set(cell.index, cell);
  }

  const warPairs = new Set<string>();
  for (const w of world.activeWars || []) {
    warPairs.add(`${w.attackerRealmId}|${w.defenderRealmId}`);
    warPairs.add(`${w.defenderRealmId}|${w.attackerRealmId}`);
  }

  return {
    livingChars,
    charById,
    livingByRealm,
    livingByCounty,
    vassalsByLiege,
    charsByHouse,
    realmById,
    realmByRulerId,
    countyById,
    burgById,
    burgsByOwner,
    burgsByRealm,
    cellByIndex,
    warPairs,
  };
}

export function resolveCellByIndex(world: WorldState, cellIndex?: number, indexMap?: Map<number, WorldCell>): WorldCell | undefined {
  if (cellIndex === undefined || !world.cells || world.cells.length === 0) return world.cells?.[0];
  const direct = world.cells[cellIndex];
  if (direct && direct.index === cellIndex) return direct;
  if (indexMap) return indexMap.get(cellIndex) || world.cells[0];
  return world.cells.find((c) => c.index === cellIndex) || world.cells[0];
}
