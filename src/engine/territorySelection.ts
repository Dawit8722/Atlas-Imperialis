import type { Burg, Character, County, Realm, WorldCell } from '../types/world';

export type SelectionFocus = 'realm' | 'duchy' | 'county' | 'burg' | 'character';

export interface SelectedTerritoryMask {
  kind: 'realm' | 'duchy' | 'county' | 'barony';
  label: string;
  cellSet: Set<number>;
  strokeColor: string;
  fillColor: string;
}

interface ResolveTerritoryParams {
  selectionFocus?: SelectionFocus;
  selectedRealmId?: string;
  selectedCountyId?: string;
  selectedBurgId?: string;
  selectedCharacterId?: string;
  realms?: Realm[];
  counties: County[];
  burgs: Burg[];
  characters?: Character[];
  cells: WorldCell[];
}

const TERRITORY_STYLES: Record<
  SelectedTerritoryMask['kind'],
  { strokeColor: string; fillColor: string }
> = {
  realm: {
    strokeColor: '#f59e0b',
    fillColor: 'rgba(245, 158, 11, 0.08)',
  },
  duchy: {
    strokeColor: '#d99b1e',
    fillColor: 'rgba(234, 179, 8, 0.05)',
  },
  county: {
    strokeColor: '#e5a928',
    fillColor: 'rgba(234, 179, 8, 0.06)',
  },
  barony: {
    strokeColor: '#e5a928',
    fillColor: 'rgba(234, 179, 8, 0.06)',
  },
};

const DUCHY_NAME_RE = /\bduchy\b/i;

function isDuchyCounty(c: County): boolean {
  return c.tier === 'Duchy' || DUCHY_NAME_RE.test(c.name || '');
}

/**
 * Single-pass collection of all cell indices belonging to any county in `matchingCountyIds`
 * or any burg in `matchingBurgIds`.
 */
function addTerritoryCells(
  matchingCountyIds: Set<string>,
  matchingBurgIds: Set<string>,
  counties: County[],
  burgs: Burg[],
  cells: WorldCell[],
  out: Set<number>
): void {
  const hasCounties = matchingCountyIds.size > 0;
  const hasBurgs = matchingBurgIds.size > 0;
  if (!hasCounties && !hasBurgs) return;

  if (hasCounties) {
    for (const c of counties) {
      if (!matchingCountyIds.has(c.id)) continue;
      for (const idx of c.cellIndices || []) {
        out.add(idx);
      }
    }
  }

  for (const b of burgs) {
    const matchByCounty = hasCounties && b.countyId && matchingCountyIds.has(b.countyId);
    const matchByBurg = hasBurgs && matchingBurgIds.has(b.id);
    if (!matchByCounty && !matchByBurg) continue;

    if (b.cellIndex !== undefined) out.add(b.cellIndex);
    for (const idx of b.cellIndices || []) out.add(idx);
  }

  for (let r = 0; r < cells.length; r++) {
    const cell = cells[r];
    if (!cell) continue;
    if (
      (hasCounties && cell.countyId && matchingCountyIds.has(cell.countyId)) ||
      (hasBurgs && cell.burgId && matchingBurgIds.has(cell.burgId))
    ) {
      out.add(r);
    }
  }
}

function collectSubordinateLordIds(
  rootChar: Character,
  characters: Character[]
): Set<string> {
  const childrenByLiege = new Map<string, string[]>();
  const addEdge = (liegeId: string, vassalId: string) => {
    let list = childrenByLiege.get(liegeId);
    if (!list) {
      list = [];
      childrenByLiege.set(liegeId, list);
    }
    list.push(vassalId);
  };

  for (const ch of characters) {
    if (ch.liegeId) addEdge(ch.liegeId, ch.id);
    if (ch.vassalIds) {
      for (const vId of ch.vassalIds) {
        addEdge(ch.id, vId);
      }
    }
  }

  const result = new Set<string>([rootChar.id]);
  const queue: string[] = [rootChar.id];
  let head = 0;

  while (head < queue.length) {
    const curId = queue[head++];
    const subs = childrenByLiege.get(curId);
    if (!subs) continue;
    for (const vId of subs) {
      if (!result.has(vId)) {
        result.add(vId);
        queue.push(vId);
      }
    }
  }

  return result;
}

function resolveCountyOrDuchyMask(
  selCounty: County,
  counties: County[],
  burgs: Burg[],
  characters: Character[],
  cells: WorldCell[],
  expandDuchy = true,
  forceDuchy = false
): SelectedTerritoryMask | null {
  const isDuchy =
    expandDuchy && (forceDuchy || isDuchyCounty(selCounty));
  const matchingCountyIds = new Set<string>([selCounty.id]);
  let duchySeatLabel = selCounty.name;

  if (isDuchy) {
    if (selCounty.duchyId) {
      for (const c of counties) {
        if (c.duchyId === selCounty.duchyId) {
          matchingCountyIds.add(c.id);
          if (isDuchyCounty(c)) {
            duchySeatLabel = c.name;
          }
        }
      }
    } else if (selCounty.rulerId) {
      const ruler = characters.find((c) => c.id === selCounty.rulerId);
      if (ruler && (ruler.titleTier === 'Duke' || ruler.role === 'Vassal Duke')) {
        const lords = collectSubordinateLordIds(ruler, characters);
        for (const c of counties) {
          if (c.rulerId && lords.has(c.rulerId) && !c.duchyId) {
            matchingCountyIds.add(c.id);
          }
        }
      }
    }
  }

  const cellSet = new Set<number>();
  addTerritoryCells(matchingCountyIds, new Set(), counties, burgs, cells, cellSet);
  if (cellSet.size === 0) return null;

  const kind: SelectedTerritoryMask['kind'] = isDuchy ? 'duchy' : 'county';
  return {
    kind,
    label: isDuchy ? duchySeatLabel : selCounty.name,
    cellSet,
    ...TERRITORY_STYLES[kind],
  };
}

function resolveRealmMask(
  realmId: string,
  realms: Realm[],
  cells: WorldCell[]
): SelectedTerritoryMask | null {
  const cellSet = new Set<number>();
  for (let r = 0; r < cells.length; r++) {
    if (cells[r]?.realmId === realmId) {
      cellSet.add(r);
    }
  }
  if (cellSet.size === 0) return null;
  const realm = realms.find((rm) => rm.id === realmId);
  return {
    kind: 'realm',
    label: realm?.name || 'State',
    cellSet,
    ...TERRITORY_STYLES.realm,
  };
}

function resolveCharacterMask(
  selChar: Character,
  realms: Realm[],
  counties: County[],
  burgs: Burg[],
  characters: Character[],
  cells: WorldCell[]
): SelectedTerritoryMask | null {
  // Monarchs rule the entire state, which is highlighted at the realm level
  if (
    selChar.role === 'Monarch' ||
    selChar.titleTier === 'King' ||
    selChar.titleTier === 'Emperor'
  ) {
    return selChar.realmId ? resolveRealmMask(selChar.realmId, realms, cells) : null;
  }

  const isDuke = selChar.titleTier === 'Duke' || selChar.role === 'Vassal Duke';
  const isCount = selChar.titleTier === 'Count' || selChar.role === 'Vassal Count';

  const lordIds = collectSubordinateLordIds(selChar, characters);
  const duchyIds = new Set<string>();

  for (const c of counties) {
    if (c.rulerId === selChar.id && c.duchyId && (isDuchyCounty(c) || isDuke)) {
      duchyIds.add(c.duchyId);
    }
  }
  if (isDuke && selChar.countyId) {
    const homeCounty = counties.find((c) => c.id === selChar.countyId);
    if (homeCounty?.duchyId) duchyIds.add(homeCounty.duchyId);
  }

  const matchedCountyIds = new Set<string>();
  for (const c of counties) {
    if (c.rulerId && lordIds.has(c.rulerId)) {
      matchedCountyIds.add(c.id);
    } else if (c.duchyId && duchyIds.has(c.duchyId)) {
      matchedCountyIds.add(c.id);
    }
  }

  if (matchedCountyIds.size === 0 && (isDuke || isCount) && selChar.countyId) {
    matchedCountyIds.add(selChar.countyId);
  }

  const ownedBurgIds = new Set<string>();
  for (const b of burgs) {
    if (b.ownerId && lordIds.has(b.ownerId)) {
      ownedBurgIds.add(b.id);
    }
  }

  const cellSet = new Set<number>();
  addTerritoryCells(
    matchedCountyIds,
    ownedBurgIds,
    counties,
    burgs,
    cells,
    cellSet
  );

  if (cellSet.size === 0) return null;

  const kind: SelectedTerritoryMask['kind'] =
    isDuke || duchyIds.size > 0
      ? 'duchy'
      : isCount || matchedCountyIds.size > 0
      ? 'county'
      : 'barony';

  return {
    kind,
    label: selChar.name,
    cellSet,
    ...TERRITORY_STYLES[kind],
  };
}

export function resolveSelectedTerritoryMask(
  params: ResolveTerritoryParams
): SelectedTerritoryMask | null {
  const {
    selectionFocus,
    selectedRealmId,
    selectedCountyId,
    selectedBurgId,
    selectedCharacterId,
    realms = [],
    counties,
    burgs,
    characters = [],
    cells,
  } = params;

  if (selectionFocus === 'realm') {
    return selectedRealmId ? resolveRealmMask(selectedRealmId, realms, cells) : null;
  }

  if (selectionFocus === 'burg' || (!selectionFocus && selectedBurgId)) {
    const selBurg = burgs.find((b) => b.id === selectedBurgId);
    // Settlements are emphasized via the amber-gold circle ring rather than a 1-cell polygon;
    // keep the parent County outline active around the settlement.
    const parentCountyId =
      selBurg?.countyId ||
      (selBurg?.cellIndex !== undefined ? cells[selBurg.cellIndex]?.countyId : undefined);
    if (parentCountyId) {
      const parentCounty = counties.find((c) => c.id === parentCountyId);
      if (parentCounty) {
        return resolveCountyOrDuchyMask(
          parentCounty,
          counties,
          burgs,
          characters,
          cells,
          false
        );
      }
    }
    return null;
  }

  if (selectionFocus === 'duchy') {
    const selCounty = counties.find((c) => c.id === selectedCountyId);
    if (selCounty) {
      return resolveCountyOrDuchyMask(
        selCounty,
        counties,
        burgs,
        characters,
        cells,
        true,
        true
      );
    }
  }

  if (selectionFocus === 'county' || (!selectionFocus && selectedCountyId)) {
    const selCounty = counties.find((c) => c.id === selectedCountyId);
    if (selCounty) {
      // Strictly select ONLY this single county (never re-expand a duchy seat into the whole duchy)
      return resolveCountyOrDuchyMask(
        selCounty,
        counties,
        burgs,
        characters,
        cells,
        false
      );
    }
  }

  if (selectionFocus === 'character' || (!selectionFocus && selectedCharacterId)) {
    const selChar = characters.find((c) => c.id === selectedCharacterId);
    if (selChar) {
      return resolveCharacterMask(selChar, realms, counties, burgs, characters, cells);
    }
  }

  if (!selectionFocus && selectedRealmId) {
    return resolveRealmMask(selectedRealmId, realms, cells);
  }

  return null;
}

export function resolveHoveredTerritoryMask(params: {
  hoveredCell: WorldCell | null;
  hoveredBurg: Burg | null;
  zoom: number;
  seaLevel: number;
  selectionFocus?: 'auto' | SelectionFocus;
  counties: County[];
  burgs: Burg[];
  realms?: Realm[];
  characters?: Character[];
  cells: WorldCell[];
  activeSelectionMask?: SelectedTerritoryMask | null;
}): SelectedTerritoryMask | null {
  const {
    hoveredCell,
    hoveredBurg,
    zoom,
    seaLevel,
    selectionFocus = 'auto',
    counties,
    burgs,
    realms = [],
    characters = [],
    cells,
    activeSelectionMask,
  } = params;

  // Resolve cell from hoveredCell or hoveredBurg (no 1-cell settlement polygons)
  const targetCell =
    hoveredCell && hoveredCell.elevation >= seaLevel
      ? hoveredCell
      : hoveredBurg && hoveredBurg.cellIndex !== undefined
      ? cells[hoveredBurg.cellIndex]
      : null;

  const resolvedRealmId =
    targetCell && targetCell.elevation >= seaLevel
      ? targetCell.realmId
      : hoveredBurg?.stateId;
  const resolvedCountyId =
    targetCell && targetCell.elevation >= seaLevel
      ? targetCell.countyId
      : hoveredBurg?.countyId;

  if (!resolvedRealmId && !resolvedCountyId) return null;

  // Tier 0 (Zoomed-Out State View < 1.25x, or explicit Realm focus): highlight the entire State / Realm
  if ((selectionFocus === 'realm' || (selectionFocus === 'auto' && zoom < 1.25)) && resolvedRealmId) {
    const realmSet = new Set<number>();
    for (let r = 0; r < cells.length; r++) {
      if (cells[r]?.realmId === resolvedRealmId && cells[r].elevation >= seaLevel) {
        realmSet.add(r);
      }
    }
    if (realmSet.size > 0) {
      const realm = realms.find((rm) => rm.id === resolvedRealmId);
      return {
        kind: 'realm',
        label: realm?.name || 'State',
        cellSet: realmSet,
        ...TERRITORY_STYLES.realm,
      };
    }
  }

  if (!resolvedCountyId) return null;

  const cellCounty = counties.find((c) => c.id === resolvedCountyId);
  if (!cellCounty) return null;

  // If hovering a County INSIDE an already-selected Duchy, drill down and highlight ONLY that County
  const targetCellIdx = targetCell?.index ?? hoveredBurg?.cellIndex;
  const hoveringInsideSelectedDuchy = Boolean(
    activeSelectionMask &&
      activeSelectionMask.kind === 'duchy' &&
      targetCellIdx !== undefined &&
      activeSelectionMask.cellSet.has(targetCellIdx)
  );

  // Tier 1 (Meso 1.25x–1.9x, or explicit Duchy focus): highlight Duchy unless drilling down inside a selected Duchy
  const shouldHighlightDuchy =
    selectionFocus === 'duchy' ||
    (selectionFocus === 'auto' && zoom < 1.9 && !hoveringInsideSelectedDuchy);
  if (shouldHighlightDuchy) {
    let duchyCounty: County | undefined = isDuchyCounty(cellCounty)
      ? cellCounty
      : undefined;
    if (!duchyCounty && cellCounty.duchyId) {
      duchyCounty =
        counties.find(
          (c) => isDuchyCounty(c) && c.duchyId === cellCounty.duchyId
        ) || cellCounty;
    }
    if (duchyCounty && (isDuchyCounty(duchyCounty) || Boolean(duchyCounty.duchyId))) {
      return resolveCountyOrDuchyMask(
        duchyCounty,
        counties,
        burgs,
        characters,
        cells,
        true,
        Boolean(duchyCounty.duchyId)
      );
    }
  }

  // Tier 2/3 or drill-down inside a selected Duchy: highlight ONLY the exact County
  const cellSet = new Set<number>();
  addTerritoryCells(new Set([cellCounty.id]), new Set(), counties, burgs, cells, cellSet);
  if (cellSet.size === 0) return null;

  return {
    kind: 'county',
    label: cellCounty.name,
    cellSet,
    ...TERRITORY_STYLES.county,
  };
}