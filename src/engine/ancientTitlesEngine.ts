import {
  AncientDuchyTitle,
  AncientKingdomTitle,
  County,
  Holding,
  WorldCell,
  WorldState,
} from '../types/world';
import { PRNG } from '../utils/proceduralNoise';
import { WorldNameRegistry } from './namingEngine';

const ANCIENT_ERA_ADJECTIVES = [
  'Elder', 'Antiquarian', 'Gilded', 'Granite', 'Sovereign', 'Highland',
  'Riverine', 'Boreal', 'Maritime', 'Amber', 'Oaken', 'Astral', 'Founding',
] as const;

const ANCIENT_ERA_NOUNS = [
  'Crown', 'Covenant', 'Hegemony', 'Principality', 'Confederation',
  'Dominion', 'Tetrarchy', 'Realm', 'Patrimony', 'League',
] as const;

function pickProceduralAncientEraLabel(prng: PRNG, terrainHint: string): string {
  const adj = ANCIENT_ERA_ADJECTIVES[Math.floor(prng.next() * ANCIENT_ERA_ADJECTIVES.length)];
  const noun = ANCIENT_ERA_NOUNS[Math.floor(prng.next() * ANCIENT_ERA_NOUNS.length)];
  if (terrainHint === 'highland' && prng.next() < 0.35) return `Crag ${noun}`;
  if (terrainHint === 'arid' && prng.next() < 0.35) return `Sunlit ${noun}`;
  if (terrainHint === 'steppe' && prng.next() < 0.35) return `Steppe ${noun}`;
  return `${adj} ${noun}`;
}

const ANCIENT_KINGDOM_COLORS = [
  '#b45309',
  '#7c2d12',
  '#1d4ed8',
  '#047857',
  '#6d28d9',
  '#be123c',
  '#0f766e',
  '#a16207',
  '#4338ca',
  '#9f1239',
];

function inferTerrainHint(cells: WorldCell[]): 'highland' | 'lowland' | 'steppe' | 'marsh' | 'arid' {
  if (cells.length === 0) return 'lowland';
  let mountains = 0;
  let swamps = 0;
  let arid = 0;
  let steppe = 0;
  for (const c of cells) {
    if (c.reliefType === 'mountain' || c.elevation >= 0.56) mountains++;
    else if (c.reliefType === 'swamp' || c.biome === 'Misty Wetland') swamps++;
    else if (c.biome === 'Scorched Desert' || c.biome === 'Arid Savanna') arid++;
    else if (c.biome === 'Steppe Grassland') steppe++;
  }
  const n = cells.length;
  if (mountains / n >= 0.25) return 'highland';
  if (swamps / n >= 0.22) return 'marsh';
  if (arid / n >= 0.28) return 'arid';
  if (steppe / n >= 0.28) return 'steppe';
  return 'lowland';
}

function createNameRegistryFromWorld(world: WorldState, prng: PRNG): WorldNameRegistry {
  const reg = new WorldNameRegistry(prng);
  if (world.settings?.name?.trim()) {
    reg.reserveName(world.settings.name.trim(), 'realm');
  }
  for (const c of world.cultures || []) {
    if (c.linguisticFamily) {
      reg.registerCultureFamily(c.name, c.linguisticFamily);
    }
  }
  for (const r of world.realms || []) {
    reg.reserveName(r.name, 'realm');
  }
  for (const b of world.burgs || []) {
    reg.reserveName(b.name, 'settlement');
  }
  return reg;
}

/**
 * Automatically creates historical Ancient Kingdoms & De Jure Duchy/State titles
 * covering 100% of the landmass upon world generation (or lazily on older worlds).
 */
export function ensureAncientKingdomsInitialized(
  world: WorldState,
  existingRegistry?: WorldNameRegistry
): AncientKingdomTitle[] {
  const seaLevel = world.settings?.terrainSim?.seaLevel ?? world.settings?.seaLevel ?? 0.22;
  const landCells = (world.cells || []).filter((c) => c.elevation >= seaLevel);
  if (landCells.length === 0) {
    world.ancientKingdoms = world.ancientKingdoms || [];
    return world.ancientKingdoms;
  }

  const alreadyComplete =
    world.ancientKingdoms &&
    world.ancientKingdoms.length > 0 &&
    landCells.every((c) => Boolean(c.ancientKingdomId && c.deJureDuchyId)) &&
    (world.counties || []).every((ct) => Boolean(ct.ancientKingdomId && ct.deJureDuchyId));

  if (alreadyComplete) {
    return world.ancientKingdoms!;
  }

  const prng = new PRNG(`${world.settings?.seed || 'ancient'}_de_jure_crowns`);
  const reg = existingRegistry || createNameRegistryFromWorld(world, prng);
  const realmById = new Map((world.realms || []).map((r) => [r.id, r]));
  const burgById = new Map((world.burgs || []).map((b) => [b.id, b]));
  const countyById = new Map((world.counties || []).map((c) => [c.id, c]));
  const cellByIndex = new Map((world.cells || []).map((c) => [c.index, c]));

  // Group all land cells by continent (fallback 0 for single landmass)
  const cellsByCont = new Map<number, WorldCell[]>();
  for (const cell of landCells) {
    const cid = cell.continentId ?? 0;
    const arr = cellsByCont.get(cid);
    if (arr) arr.push(cell);
    else cellsByCont.set(cid, [cell]);
  }

  const ancientKingdoms: AncientKingdomTitle[] = [];
  let akCounter = 1;
  let adCounter = 1;

  const sortedContEntries = Array.from(cellsByCont.entries()).sort((a, b) => b[1].length - a[1].length);

  for (const [continentId, contCells] of sortedContEntries) {
    const realmsOnCont = (world.realms || []).filter((r) => {
      if (r.continentId !== undefined) return r.continentId === continentId;
      const cap = burgById.get(r.capitalBurgId);
      const capCell = cap?.cellIndex !== undefined ? cellByIndex.get(cap.cellIndex) : undefined;
      return (capCell?.continentId ?? 0) === continentId;
    });

    // Aim for cohesive regional ancient kingdoms (slightly larger than modern successor states, never spanning an entire huge continent awkwardly)
    const targetByArea = Math.max(1, Math.round(contCells.length / 82));
    const targetByRealms = realmsOnCont.length > 1 ? Math.max(1, Math.round(realmsOnCont.length * 0.72)) : 1;
    const numAncientKingdoms = Math.max(1, Math.min(6, Math.min(contCells.length, Math.round((targetByArea + targetByRealms) / 2))));

    // Seed capitals using existing realm capitals on the continent + farthest-point spread
    const seeds: WorldCell[] = [];
    const seedIdxSet = new Set<number>();

    for (const r of realmsOnCont) {
      if (seeds.length >= numAncientKingdoms) break;
      const capBurg = burgById.get(r.capitalBurgId);
      const capCell = capBurg?.cellIndex !== undefined ? cellByIndex.get(capBurg.cellIndex) : undefined;
      if (capCell && capCell.elevation >= seaLevel && !seedIdxSet.has(capCell.index)) {
        const tooClose = seeds.some((s) => Math.hypot(s.x - capCell.x, s.y - capCell.y) < 110);
        if (!tooClose || seeds.length === 0) {
          seeds.push(capCell);
          seedIdxSet.add(capCell.index);
        }
      }
    }

    if (seeds.length === 0) {
      const centerCell = contCells[Math.floor(contCells.length / 2)];
      seeds.push(centerCell);
      seedIdxSet.add(centerCell.index);
    }

    while (seeds.length < numAncientKingdoms) {
      let bestCell: WorldCell | undefined;
      let bestDist = -1;
      for (const cand of contCells) {
        if (seedIdxSet.has(cand.index)) continue;
        let minD = Infinity;
        for (const s of seeds) {
          const d = Math.hypot(cand.x - s.x, cand.y - s.y);
          if (d < minD) minD = d;
        }
        if (minD > bestDist) {
          bestDist = minD;
          bestCell = cand;
        }
      }
      if (!bestCell) break;
      seeds.push(bestCell);
      seedIdxSet.add(bestCell.index);
    }

    // Partition 100% of land cells on this continent across Ancient Kingdoms (with mountain/river barrier resistance)
    const akCellBuckets = new Map<string, WorldCell[]>();
    const akMetaById = new Map<string, AncientKingdomTitle>();

    for (let si = 0; si < seeds.length; si++) {
      const s = seeds[si];
      const seedRealm = s.realmId ? realmById.get(s.realmId) : undefined;
      const culture =
        seedRealm?.culture ||
        world.cultures?.[si % Math.max(1, world.cultures?.length || 1)]?.name ||
        'Valorian';
      const stem = reg.nextRealmName(culture);
      const hint = inferTerrainHint([s]);
      const eraLabel = pickProceduralAncientEraLabel(prng, hint);
      const prefixRoll = prng.next();
      const prefix =
        prefixRoll < 0.34
          ? `Old Kingdom of ${stem}`
          : prefixRoll < 0.68
          ? `Elder Crown of ${stem}`
          : `Ancient Realm of ${stem}`;

      const akId = `ak_${akCounter}`;
      const ak: AncientKingdomTitle = {
        id: akId,
        name: prefix,
        continentId,
        culture,
        eraLabel,
        capitalCountyId: s.countyId,
        capitalBurgId: s.burgId,
        capitalCellIndex: s.index,
        color: ANCIENT_KINGDOM_COLORS[(akCounter - 1) % ANCIENT_KINGDOM_COLORS.length],
        countyIds: [],
        cellIndices: [],
        duchyTitles: [],
      };
      akCounter++;
      ancientKingdoms.push(ak);
      akMetaById.set(akId, ak);
      akCellBuckets.set(akId, []);
    }

    for (const cell of contCells) {
      let bestAk = ancientKingdoms[ancientKingdoms.length - seeds.length];
      let bestScore = Infinity;
      for (let si = 0; si < seeds.length; si++) {
        const s = seeds[si];
        const ak = ancientKingdoms[ancientKingdoms.length - seeds.length + si];
        const dist = Math.hypot(cell.x - s.x, cell.y - s.y);
        const barrierMult = cell.reliefType === 'mountain' ? 1.18 : 1.0;
        const score = dist * barrierMult;
        if (score < bestScore) {
          bestScore = score;
          bestAk = ak;
        }
      }
      cell.ancientKingdomId = bestAk.id;
      bestAk.cellIndices.push(cell.index);
      akCellBuckets.get(bestAk.id)!.push(cell);
    }

    // Subdivide each Ancient Kingdom's entire land area into historical De Jure Duchy / State titles
    for (let si = 0; si < seeds.length; si++) {
      const ak = ancientKingdoms[ancientKingdoms.length - seeds.length + si];
      const akCells = akCellBuckets.get(ak.id) || [];
      if (akCells.length === 0) continue;

      const numDuchies = Math.max(
        1,
        Math.min(5, akCells.length < 18 ? 1 : Math.round(akCells.length / 26))
      );
      const capCell = cellByIndex.get(ak.capitalCellIndex) || akCells[0];
      const dSeeds: WorldCell[] = [capCell];
      const dSeedSet = new Set<number>([capCell.index]);

      while (dSeeds.length < numDuchies) {
        let bestCell: WorldCell | undefined;
        let bestDist = -1;
        for (const cand of akCells) {
          if (dSeedSet.has(cand.index)) continue;
          let minD = Infinity;
          for (const ds of dSeeds) {
            const d = Math.hypot(cand.x - ds.x, cand.y - ds.y);
            if (d < minD) minD = d;
          }
          if (minD > bestDist) {
            bestDist = minD;
            bestCell = cand;
          }
        }
        if (!bestCell) break;
        dSeeds.push(bestCell);
        dSeedSet.add(bestCell.index);
      }

      const duchies: AncientDuchyTitle[] = dSeeds.map((ds) => {
        const hint = inferTerrainHint([ds]);
        let dName = reg.nextFeatureName(ak.culture, 'region');
        if (hint === 'highland' && prng.next() < 0.25 && !/\b(?:Highlands|Heights|March|Reach)\b/i.test(dName)) {
          dName = `${dName} Heights`;
        } else if (hint === 'marsh' && prng.next() < 0.25 && !/\b(?:Fen|Marshes|Mire)\b/i.test(dName)) {
          dName = `${dName} Fen`;
        }
        return {
          id: `adj_${adCounter++}`,
          name: dName,
          ancientKingdomId: ak.id,
          culture: ak.culture,
          countyIds: [],
          cellIndices: [],
        };
      });

      for (const cell of akCells) {
        let bestDi = 0;
        let minD = Infinity;
        for (let di = 0; di < dSeeds.length; di++) {
          const d = Math.hypot(cell.x - dSeeds[di].x, cell.y - dSeeds[di].y);
          if (d < minD) {
            minD = d;
            bestDi = di;
          }
        }
        cell.deJureDuchyId = duchies[bestDi].id;
        duchies[bestDi].cellIndices.push(cell.index);
      }

      ak.duchyTitles = duchies;
    }
  }

  const akById = new Map(ancientKingdoms.map((ak) => [ak.id, ak]));
  const duchyById = new Map<string, AncientDuchyTitle>();
  for (const ak of ancientKingdoms) {
    for (const d of ak.duchyTitles) {
      duchyById.set(d.id, d);
    }
  }

  // Link every County (and Province) to its enclosing Ancient Kingdom & De Jure Duchy
  for (const county of world.counties || []) {
    const countyCells = (county.cellIndices || [])
      .map((ci) => cellByIndex.get(ci))
      .filter((c): c is WorldCell => Boolean(c));

    const akCounts = new Map<string, number>();
    const djCounts = new Map<string, number>();
    for (const cell of countyCells) {
      if (cell.ancientKingdomId) {
        akCounts.set(cell.ancientKingdomId, (akCounts.get(cell.ancientKingdomId) || 0) + 1);
      }
      if (cell.deJureDuchyId) {
        djCounts.set(cell.deJureDuchyId, (djCounts.get(cell.deJureDuchyId) || 0) + 1);
      }
    }

    let chosenAkId: string | undefined;
    let maxAkCount = -1;
    for (const [akId, cnt] of akCounts.entries()) {
      if (cnt > maxAkCount) {
        maxAkCount = cnt;
        chosenAkId = akId;
      }
    }

    if (!chosenAkId && ancientKingdoms.length > 0) {
      const capBurg = burgById.get(county.capitalBurgId);
      const cx = capBurg?.x ?? 500;
      const cy = capBurg?.y ?? 350;
      let bestD = Infinity;
      for (const ak of ancientKingdoms) {
        const capCell = cellByIndex.get(ak.capitalCellIndex);
        const d = capCell ? Math.hypot(capCell.x - cx, capCell.y - cy) : Infinity;
        if (d < bestD) {
          bestD = d;
          chosenAkId = ak.id;
        }
      }
    }

    const chosenAk = chosenAkId ? akById.get(chosenAkId) : ancientKingdoms[0];
    if (!chosenAk) continue;

    let chosenDjId: string | undefined;
    let maxDjCount = -1;
    for (const [djId, cnt] of djCounts.entries()) {
      const dj = duchyById.get(djId);
      if (dj && dj.ancientKingdomId === chosenAk.id && cnt > maxDjCount) {
        maxDjCount = cnt;
        chosenDjId = djId;
      }
    }
    const chosenDj = (chosenDjId ? duchyById.get(chosenDjId) : undefined) || chosenAk.duchyTitles[0];

    county.ancientKingdomId = chosenAk.id;
    county.ancientKingdomName = chosenAk.name;
    if (!chosenAk.countyIds.includes(county.id)) {
      chosenAk.countyIds.push(county.id);
    }
    if (chosenDj) {
      county.deJureDuchyId = chosenDj.id;
      county.deJureDuchyName = chosenDj.name;
      if (!chosenDj.countyIds.includes(county.id)) {
        chosenDj.countyIds.push(county.id);
      }
    }
  }

  // Mirror onto Provinces and compute heirRealmId for each Ancient Kingdom
  for (const prov of world.provinces || []) {
    const county = countyById.get(prov.id);
    if (county) {
      prov.ancientKingdomId = county.ancientKingdomId;
      prov.ancientKingdomName = county.ancientKingdomName;
      prov.deJureDuchyId = county.deJureDuchyId;
      prov.deJureDuchyName = county.deJureDuchyName;
    }
  }

  for (const ak of ancientKingdoms) {
    const capCounty = ak.capitalCountyId ? countyById.get(ak.capitalCountyId) : undefined;
    const realmCountyCount = new Map<string, number>();
    for (const cid of ak.countyIds) {
      const ct = countyById.get(cid);
      if (ct?.realmId) {
        realmCountyCount.set(ct.realmId, (realmCountyCount.get(ct.realmId) || 0) + 1);
      }
    }
    let bestRealmId = capCounty?.realmId;
    let bestCount = -1;
    for (const [rid, cnt] of realmCountyCount.entries()) {
      if (cnt > bestCount) {
        bestCount = cnt;
        bestRealmId = rid;
      }
    }
    ak.heirRealmId = bestRealmId;
  }

  world.ancientKingdoms = ancientKingdoms;
  return ancientKingdoms;
}

/**
 * Seeds natural initial De Jure claims where Ancient Kingdoms or Ancient Duchies
 * span modern realm borders, giving sovereigns grounded historical casus bellis.
 */
export function seedDeJureClaimsFromAncientKingdoms(world: WorldState): void {
  const ancientKingdoms = ensureAncientKingdomsInitialized(world);
  if (ancientKingdoms.length === 0 || !world.holdings || world.holdings.length === 0) return;

  const countyById = new Map((world.counties || []).map((c) => [c.id, c]));
  const charById = new Map((world.characters || []).map((c) => [c.id, c]));
  const holdingsByProv = new Map<string, Holding[]>();
  for (const h of world.holdings) {
    const list = holdingsByProv.get(h.provinceId) || [];
    list.push(h);
    holdingsByProv.set(h.provinceId, list);
  }

  const provNeighborsById = new Map<string, Set<string>>();
  for (const p of world.provinces || []) {
    provNeighborsById.set(p.id, new Set(p.neighbors || []));
  }

  const foundingYear = world.currentYear || 1042;

  for (const realm of world.realms || []) {
    const monarch = realm.rulerId ? charById.get(realm.rulerId) : undefined;
    if (!monarch || monarch.isAlive === false) continue;
    if (!monarch.claims) monarch.claims = [];

    const existingDeJureCount = monarch.claims.filter((cl) => cl.isDeJure).length;
    if (existingDeJureCount >= 2) continue;

    const realmCountyIds = new Set(
      (world.counties || []).filter((ct) => ct.realmId === realm.id).map((ct) => ct.id)
    );
    const neighborCountyIds = new Set<string>();
    for (const cid of realmCountyIds) {
      for (const nid of provNeighborsById.get(cid) || []) {
        neighborCountyIds.add(nid);
      }
    }

    // Collect foreign counties inside an Ancient Kingdom or Duchy where this realm holds standing
    const candidateEntries: Array<{ county: County; ak: AncientKingdomTitle; score: number }> = [];

    const realmCountySeats = (world.counties || [])
      .filter((ct) => ct.realmId === realm.id)
      .map((ct) => (world.burgs || []).find((b) => b.id === ct.capitalBurgId))
      .filter((b): b is NonNullable<typeof b> => Boolean(b));

    for (const ak of ancientKingdoms) {
      const ownedInAk = ak.countyIds.filter((cid) => realmCountyIds.has(cid));
      if (ownedInAk.length === 0) continue;
      const isHeirCrown = ak.heirRealmId === realm.id;
      const share = ownedInAk.length / Math.max(1, ak.countyIds.length);
      if (!isHeirCrown && share < 0.34) continue;

      for (const cid of ak.countyIds) {
        if (realmCountyIds.has(cid)) continue;
        const ct = countyById.get(cid);
        if (!ct) continue;
        const targetSeat = (world.burgs || []).find((b) => b.id === ct.capitalBurgId);
        const targetRealmObj = ct.realmId ? (world.realms || []).find((r) => r.id === ct.realmId) : undefined;
        const targetRealmBurgCount = ct.realmId
          ? (world.burgs || []).filter((b) => b.stateId === ct.realmId).length
          : 0;
        const isForeignCapital = Boolean(
          targetSeat?.isCapital ||
            (targetRealmObj && targetSeat && targetRealmObj.capitalBurgId === targetSeat.id)
        );
        // Never seed easy starting claims directly on a foreign realm's royal capital while it still holds outer provinces
        if (isForeignCapital && targetRealmBurgCount > 1) continue;
        const sameDuchy = ak.duchyTitles.some(
          (d) => d.countyIds.includes(cid) && d.countyIds.some((myCid) => realmCountyIds.has(myCid))
        );
        const isAdjacent = neighborCountyIds.has(cid);
        let minSeatDist = Infinity;
        if (targetSeat && realmCountySeats.length > 0) {
          for (const seat of realmCountySeats) {
            const d = Math.hypot(targetSeat.x - seat.x, targetSeat.y - seat.y);
            if (d < minSeatDist) minSeatDist = d;
          }
        }
        // Only grant historical De Jure claims within plausible regional adjacency/reach (never across the continent)
        if (!isAdjacent && minSeatDist > 230) continue;
        if (!sameDuchy && !isAdjacent && (!isHeirCrown || minSeatDist > 180)) continue;

        let score = 0;
        if (sameDuchy) score += 50;
        if (isAdjacent) score += 40;
        if (isHeirCrown) score += 20;
        if (minSeatDist < 160) score += 15;
        if (isForeignCapital) score -= 80;
        candidateEntries.push({ county: ct, ak, score });
      }
    }

    candidateEntries.sort((a, b) => b.score - a.score);
    let added = existingDeJureCount;
    for (const entry of candidateEntries) {
      if (added >= 2) break;
      const provHoldings = holdingsByProv.get(entry.county.id) || [];
      const targetHolding = provHoldings[0];
      if (!targetHolding) continue;
      if (monarch.claims.some((cl) => cl.holdingId === targetHolding.id)) continue;

      const djName = entry.county.deJureDuchyName || entry.ak.name;
      monarch.claims.push({
        holdingId: targetHolding.id,
        claimantId: monarch.id,
        isPressed: true,
        isStrong: true,
        isDeJure: true,
        deJureKingdomId: entry.ak.id,
        deJureTitleName: djName,
        claimReason: `De jure patrimony under the ${entry.ak.name}`,
        grantedYear: foundingYear - 25,
      });
      added++;
    }
  }
}
