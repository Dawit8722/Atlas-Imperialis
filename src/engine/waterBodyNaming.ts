import {
  Burg,
  Culture,
  CustomRiver,
  Realm,
  WaterBodyKind,
  WaterBodyLabel,
  WorldCell,
  WorldState,
} from '../types/world';
import { PRNG } from '../utils/proceduralNoise';
import { VoronoiDualMesh } from './voronoiDualMesh';
import { TerrainSimulationResult } from './terrainSimulationEngine';
import { buildHydraulicRiverNetwork, customRiverToChain, RiverChain } from './hydraulicRiverEngine';
import { WorldNameRegistry } from './namingEngine';

export interface GenerateWaterBodiesInput {
  mesh: VoronoiDualMesh;
  sim: TerrainSimulationResult;
  cells: WorldCell[];
  realms: Realm[];
  cultures: Culture[];
  seaLevel: number;
  seed: string;
  customRivers?: CustomRiver[];
  nameRegistry?: WorldNameRegistry;
  width?: number;
  height?: number;
}

function normalizeReadableAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI / 2) a -= Math.PI;
  while (a < -Math.PI / 2) a += Math.PI;
  return Number(a.toFixed(4));
}

function measureChainLength(chain: RiverChain): { length: number; maxFlow: number } {
  const nodes = chain.nodes;
  let length = 0;
  let maxFlow = 0;
  for (let i = 0; i < nodes.length; i++) {
    if (nodes[i].flow > maxFlow) maxFlow = nodes[i].flow;
    if (i > 0) {
      length += Math.hypot(nodes[i].x - nodes[i - 1].x, nodes[i].y - nodes[i - 1].y);
    }
  }
  return { length, maxFlow };
}

/**
 * Picks the straightest, most readable point along the mid-to-lower course of a river chain
 * so cartographic italic labels follow the channel gracefully without sharp kinks.
 */
function pickRiverLabelAnchor(chain: RiverChain): { x: number; y: number; angle: number } | null {
  const nodes = chain.nodes;
  if (nodes.length < 2) return null;

  const cumDist: number[] = [0];
  for (let i = 1; i < nodes.length; i++) {
    cumDist.push(cumDist[i - 1] + Math.hypot(nodes[i].x - nodes[i - 1].x, nodes[i].y - nodes[i - 1].y));
  }
  const totalLen = cumDist[cumDist.length - 1];
  if (totalLen < 12) return null;

  let bestIdx = Math.floor(nodes.length * 0.55);
  let bestScore = Infinity;

  for (let i = 1; i < nodes.length - 1; i++) {
    const t = cumDist[i] / totalLen;
    if (t < 0.28 || t > 0.78) continue;
    const prev = nodes[Math.max(0, i - 2)];
    const cur = nodes[i];
    const next = nodes[Math.min(nodes.length - 1, i + 2)];
    const a1 = Math.atan2(cur.y - prev.y, cur.x - prev.x);
    const a2 = Math.atan2(next.y - cur.y, next.x - cur.x);
    let turn = Math.abs(a2 - a1);
    if (turn > Math.PI) turn = 2 * Math.PI - turn;
    // Prefer straight sections near the 55% mark of the river
    const score = turn * 2.4 + Math.abs(t - 0.55);
    if (score < bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  const pPrev = nodes[Math.max(0, bestIdx - 2)];
  const pNext = nodes[Math.min(nodes.length - 1, bestIdx + 2)];
  const anchor = nodes[bestIdx];
  const rawAngle = Math.atan2(pNext.y - pPrev.y, pNext.x - pPrev.x);
  return {
    x: Math.round(anchor.x * 10) / 10,
    y: Math.round(anchor.y * 10) / 10,
    angle: normalizeReadableAngle(rawAngle),
  };
}

/**
 * Detects and procedurally names the world's major water bodies:
 * oceans, open/inland seas, coastal bays/gulfs, straits/narrows, lakes, and major rivers.
 * Uses the world's cultural geography and anti-repetition WorldNameRegistry.
 */
export function generateWorldWaterBodies(input: GenerateWaterBodiesInput): WaterBodyLabel[] {
  const {
    mesh,
    sim,
    cells,
    realms,
    cultures,
    seaLevel,
    seed,
    customRivers = [],
    width = 1000,
    height = 700,
  } = input;

  if (!mesh || !sim || !cells || cells.length === 0) return [];

  const registry = input.nameRegistry || new WorldNameRegistry(new PRNG(`${seed}_water_bodies`));
  const numRegions = mesh.numRegions;

  const realmCultureById = new Map<string, string>();
  for (const r of realms) {
    if (r.culture) realmCultureById.set(r.id, r.culture);
  }
  const cultureNames = cultures.map((c) => c.name).filter(Boolean);

  const isWaterCell = new Uint8Array(numRegions);
  const isLakeCell = new Uint8Array(numRegions);
  const isEndorheicCell = new Uint8Array(numRegions);

  for (let r = 0; r < numRegions; r++) {
    const cell = cells[r];
    const lake = Boolean(sim.isLake?.[r] || cell?.isLake);
    const endo = Boolean(sim.isEndorheicSea?.[r] || cell?.isEndorheicSea);
    const belowSea = (sim.elevation?.[r] ?? cell?.elevation ?? 1) < seaLevel;
    if (lake) isLakeCell[r] = 1;
    if (endo) isEndorheicCell[r] = 1;
    if (lake || endo || belowSea) isWaterCell[r] = 1;
  }

  // BFS distance from nearest land cell (0 = land, 1 = coastal water, 2+ = open water)
  const distFromLand = new Int16Array(numRegions);
  distFromLand.fill(-1);
  const queue = new Int32Array(numRegions);
  let qHead = 0;
  let qTail = 0;

  for (let r = 0; r < numRegions; r++) {
    if (!isWaterCell[r]) {
      distFromLand[r] = 0;
      queue[qTail++] = r;
    }
  }

  // Track nearest land cell for each water cell so cultural naming reflects bordering realms
  const nearestLandCell = new Int32Array(numRegions);
  nearestLandCell.fill(-1);
  for (let r = 0; r < numRegions; r++) {
    if (!isWaterCell[r]) nearestLandCell[r] = r;
  }

  while (qHead < qTail) {
    const cur = queue[qHead++];
    const nextDist = distFromLand[cur] + 1;
    const neighbors = mesh.r_neighbors[cur] || [];
    for (let i = 0; i < neighbors.length; i++) {
      const nb = neighbors[i];
      if (nb >= 0 && nb < numRegions && distFromLand[nb] === -1) {
        distFromLand[nb] = nextDist;
        nearestLandCell[nb] = nearestLandCell[cur];
        queue[qTail++] = nb;
      }
    }
  }

  // Helper: determine the dominant culture nearest to a cell or world point
  const resolveCultureNearCell = (cellIdx: number, fallbackX: number, fallbackY: number): string | undefined => {
    const landIdx = cellIdx >= 0 && cellIdx < numRegions ? nearestLandCell[cellIdx] : -1;
    if (landIdx >= 0 && landIdx < cells.length) {
      const rid = cells[landIdx]?.realmId;
      if (rid && realmCultureById.has(rid)) return realmCultureById.get(rid);
      // Search 2-hop land neighborhood for a claimed realm
      const ring1 = mesh.r_neighbors[landIdx] || [];
      for (const n1 of ring1) {
        const r1 = cells[n1]?.realmId;
        if (r1 && realmCultureById.has(r1)) return realmCultureById.get(r1);
      }
      for (const n1 of ring1) {
        const ring2 = mesh.r_neighbors[n1] || [];
        for (const n2 of ring2) {
          const r2 = cells[n2]?.realmId;
          if (r2 && realmCultureById.has(r2)) return realmCultureById.get(r2);
        }
      }
    }

    // Fallback: closest land cell with a realmId (sampled for speed)
    let bestDistSq = Infinity;
    let bestCulture: string | undefined;
    const step = Math.max(1, Math.floor(cells.length / 400));
    for (let i = 0; i < cells.length; i += step) {
      const c = cells[i];
      if (!c?.realmId) continue;
      const cult = realmCultureById.get(c.realmId);
      if (!cult) continue;
      const dSq = (c.x - fallbackX) ** 2 + (c.y - fallbackY) ** 2;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestCulture = cult;
      }
    }
    if (bestCulture) return bestCulture;
    if (cultureNames.length > 0) {
      const idx = Math.abs(Math.floor(fallbackX * 13 + fallbackY * 7)) % cultureNames.length;
      return cultureNames[idx];
    }
    return undefined;
  };

  const resolveCultureNearPoint = (x: number, y: number): string | undefined => {
    let bestIdx = -1;
    let bestDistSq = Infinity;
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      const dSq = (c.x - x) ** 2 + (c.y - y) ** 2;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }
    return resolveCultureNearCell(bestIdx, x, y);
  };

  const labels: WaterBodyLabel[] = [];
  let seq = 1;

  const isWellSpacedFrom = (
    x: number,
    y: number,
    minDist: number,
    filterKinds?: WaterBodyKind[]
  ): boolean => {
    const minDistSq = minDist * minDist;
    for (const lb of labels) {
      if (filterKinds && !filterKinds.includes(lb.kind)) continue;
      const dSq = (lb.x - x) ** 2 + (lb.y - y) ** 2;
      if (dSq < minDistSq) return false;
    }
    return true;
  };

  // =========================================================================
  // 1. INLAND (ENDORHEIC) SEAS
  // =========================================================================
  const visitedEndo = new Uint8Array(numRegions);
  const endoComponents: number[][] = [];
  for (let r = 0; r < numRegions; r++) {
    if (!isEndorheicCell[r] || visitedEndo[r]) continue;
    const comp: number[] = [];
    const stack = [r];
    visitedEndo[r] = 1;
    while (stack.length > 0) {
      const cur = stack.pop()!;
      comp.push(cur);
      for (const nb of mesh.r_neighbors[cur] || []) {
        if (nb >= 0 && nb < numRegions && isEndorheicCell[nb] && !visitedEndo[nb]) {
          visitedEndo[nb] = 1;
          stack.push(nb);
        }
      }
    }
    if (comp.length >= 2) endoComponents.push(comp);
  }
  endoComponents.sort((a, b) => b.length - a.length);

  for (const comp of endoComponents.slice(0, 6)) {
    let cx = 0;
    let cy = 0;
    for (const r of comp) {
      cx += mesh.r_x[r];
      cy += mesh.r_y[r];
    }
    cx /= comp.length;
    cy /= comp.length;
    // Choose interior cell maximizing distFromLand and closeness to centroid
    let anchorCell = comp[0];
    let bestScore = -Infinity;
    for (const r of comp) {
      const dx = mesh.r_x[r] - cx;
      const dy = mesh.r_y[r] - cy;
      const score = distFromLand[r] * 40 - Math.hypot(dx, dy);
      if (score > bestScore) {
        bestScore = score;
        anchorCell = r;
      }
    }
    const ax = Math.round(mesh.r_x[anchorCell] * 10) / 10;
    const ay = Math.round(mesh.r_y[anchorCell] * 10) / 10;
    if (!isWellSpacedFrom(ax, ay, 70)) continue;
    const culture = resolveCultureNearCell(anchorCell, ax, ay);
    const kind: WaterBodyKind = comp.length >= 4 ? 'sea' : 'lake';
    labels.push({
      id: `wb_${kind}_${seq++}`,
      name: registry.nextWaterBodyName(culture, kind),
      kind,
      x: ax,
      y: ay,
      angle: 0,
      areaCells: comp.length,
      culture,
    });
  }

  // =========================================================================
  // 2. OPEN OCEANS & MARGINAL SEAS
  // =========================================================================
  const marginX = Math.max(68, width * 0.075);
  const marginY = Math.max(52, height * 0.08);

  const openWaterCandidates: Array<{ r: number; dist: number; x: number; y: number }> = [];
  let maxOpenDist = 0;
  for (let r = 0; r < numRegions; r++) {
    if (!isWaterCell[r] || isLakeCell[r] || isEndorheicCell[r]) continue;
    const d = distFromLand[r];
    if (d < 2) continue;
    const x = mesh.r_x[r];
    const y = mesh.r_y[r];
    if (x < marginX || x > width - marginX || y < marginY || y > height - marginY) continue;
    if (d > maxOpenDist) maxOpenDist = d;
    openWaterCandidates.push({ r, dist: d, x, y });
  }

  // Sort deepest first, with gentle preference for balanced spread away from edges
  openWaterCandidates.sort((a, b) => {
    if (b.dist !== a.dist) return b.dist - a.dist;
    const ca = Math.hypot(a.x - width * 0.5, a.y - height * 0.5);
    const cb = Math.hypot(b.x - width * 0.5, b.y - height * 0.5);
    return ca - cb;
  });

  const selectedBasins: Array<{ r: number; dist: number; x: number; y: number; kind: 'ocean' | 'sea' }> = [];
  const oceanThreshold = Math.max(5, Math.floor(maxOpenDist * 0.72));
  let oceanCount = 0;

  for (const cand of openWaterCandidates) {
    if (selectedBasins.length >= 6) break;
    if (cand.dist < 3 && selectedBasins.length >= 2) break;

    const minSpacing = cand.dist >= oceanThreshold ? 235 : 175;
    let tooClose = false;
    for (const chosen of selectedBasins) {
      if (Math.hypot(chosen.x - cand.x, chosen.y - cand.y) < minSpacing) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;
    if (!isWellSpacedFrom(cand.x, cand.y, 120, ['sea'])) continue;

    const isOcean =
      oceanCount < 2 &&
      (cand.dist >= oceanThreshold || (oceanCount === 0 && cand.dist >= 4));
    if (isOcean) oceanCount++;

    selectedBasins.push({
      ...cand,
      kind: isOcean ? 'ocean' : 'sea',
    });
  }

  // Estimate basin cell counts by nearest-basin partition of open water
  const basinCounts = new Int32Array(selectedBasins.length);
  if (selectedBasins.length > 0) {
    for (let r = 0; r < numRegions; r++) {
      if (!isWaterCell[r] || isLakeCell[r] || isEndorheicCell[r]) continue;
      const rx = mesh.r_x[r];
      const ry = mesh.r_y[r];
      let bestB = 0;
      let bestD = Infinity;
      for (let b = 0; b < selectedBasins.length; b++) {
        const dSq = (rx - selectedBasins[b].x) ** 2 + (ry - selectedBasins[b].y) ** 2;
        if (dSq < bestD) {
          bestD = dSq;
          bestB = b;
        }
      }
      basinCounts[bestB]++;
    }
  }

  for (let b = 0; b < selectedBasins.length; b++) {
    const basin = selectedBasins[b];
    const culture = resolveCultureNearCell(basin.r, basin.x, basin.y);
    labels.push({
      id: `wb_${basin.kind}_${seq++}`,
      name: registry.nextWaterBodyName(culture, basin.kind),
      kind: basin.kind,
      x: Math.round(basin.x * 10) / 10,
      y: Math.round(basin.y * 10) / 10,
      angle: 0,
      areaCells: Math.max(20, basinCounts[b]),
      culture,
    });
  }

  // =========================================================================
  // 3. FRESHWATER LAKES
  // =========================================================================
  const visitedLake = new Uint8Array(numRegions);
  const lakeComponents: number[][] = [];
  for (let r = 0; r < numRegions; r++) {
    if (!isLakeCell[r] || visitedLake[r]) continue;
    const comp: number[] = [];
    const stack = [r];
    visitedLake[r] = 1;
    while (stack.length > 0) {
      const cur = stack.pop()!;
      comp.push(cur);
      for (const nb of mesh.r_neighbors[cur] || []) {
        if (nb >= 0 && nb < numRegions && isLakeCell[nb] && !visitedLake[nb]) {
          visitedLake[nb] = 1;
          stack.push(nb);
        }
      }
    }
    lakeComponents.push(comp);
  }
  lakeComponents.sort((a, b) => b.length - a.length);

  let lakeCount = 0;
  for (const comp of lakeComponents) {
    if (lakeCount >= 14) break;
    if (comp.length < 2 && lakeCount >= 6) break;

    let cx = 0;
    let cy = 0;
    for (const r of comp) {
      cx += mesh.r_x[r];
      cy += mesh.r_y[r];
    }
    cx /= comp.length;
    cy /= comp.length;

    let anchorCell = comp[0];
    let bestD = Infinity;
    for (const r of comp) {
      const d = Math.hypot(mesh.r_x[r] - cx, mesh.r_y[r] - cy);
      if (d < bestD) {
        bestD = d;
        anchorCell = r;
      }
    }
    const lx = Math.round(mesh.r_x[anchorCell] * 10) / 10;
    const ly = Math.round(mesh.r_y[anchorCell] * 10) / 10;
    if (!isWellSpacedFrom(lx, ly, 46, ['lake', 'sea'])) continue;

    const culture = resolveCultureNearCell(anchorCell, lx, ly);
    labels.push({
      id: `wb_lake_${seq++}`,
      name: registry.nextWaterBodyName(culture, 'lake'),
      kind: 'lake',
      x: lx,
      y: ly,
      angle: 0,
      areaCells: comp.length,
      culture,
    });
    lakeCount++;
  }

  // =========================================================================
  // 4. COASTAL BAYS / GULFS & STRAITS
  // =========================================================================
  const isEnclosedPocket = new Uint8Array(numRegions);
  const isStraitCell = new Uint8Array(numRegions);
  const straitAngleByCell = new Float32Array(numRegions);

  for (let r = 0; r < numRegions; r++) {
    if (!isWaterCell[r] || isLakeCell[r] || isEndorheicCell[r]) continue;
    if (distFromLand[r] > 2) continue;
    const rx = mesh.r_x[r];
    const ry = mesh.r_y[r];
    if (rx < 40 || rx > width - 40 || ry < 35 || ry > height - 35) continue;

    const nbs = mesh.r_neighbors[r] || [];
    const landDirs: Array<{ dx: number; dy: number }> = [];
    const waterDirs: Array<{ dx: number; dy: number }> = [];

    for (const nb of nbs) {
      if (nb < 0 || nb >= numRegions) continue;
      const dx = mesh.r_x[nb] - rx;
      const dy = mesh.r_y[nb] - ry;
      const len = Math.hypot(dx, dy) || 1;
      if (!isWaterCell[nb]) {
        landDirs.push({ dx: dx / len, dy: dy / len });
      } else {
        waterDirs.push({ dx: dx / len, dy: dy / len });
      }
    }

    // Strait signature: land on two opposite sides AND open water on two opposite sides
    let hasOpposingLand = false;
    let opposingLandAngle = 0;
    for (let i = 0; i < landDirs.length && !hasOpposingLand; i++) {
      for (let j = i + 1; j < landDirs.length; j++) {
        const dot = landDirs[i].dx * landDirs[j].dx + landDirs[i].dy * landDirs[j].dy;
        if (dot < -0.58) {
          hasOpposingLand = true;
          opposingLandAngle = Math.atan2(landDirs[j].dy - landDirs[i].dy, landDirs[j].dx - landDirs[i].dx);
          break;
        }
      }
    }
    let hasOpposingWater = false;
    for (let i = 0; i < waterDirs.length && !hasOpposingWater; i++) {
      for (let j = i + 1; j < waterDirs.length; j++) {
        const dot = waterDirs[i].dx * waterDirs[j].dx + waterDirs[i].dy * waterDirs[j].dy;
        if (dot < -0.45) {
          hasOpposingWater = true;
          break;
        }
      }
    }

    if (hasOpposingLand && hasOpposingWater && waterDirs.length >= 2) {
      isStraitCell[r] = 1;
      isEnclosedPocket[r] = 1;
      // Channel runs perpendicular to the axis between the two opposing shores
      straitAngleByCell[r] = normalizeReadableAngle(opposingLandAngle + Math.PI / 2);
    } else if (landDirs.length >= 3 && waterDirs.length >= 1) {
      isEnclosedPocket[r] = 1;
    }
  }

  const visitedPocket = new Uint8Array(numRegions);
  const pocketFeatures: Array<{
    kind: 'bay' | 'strait';
    cells: number[];
    x: number;
    y: number;
    angle: number;
    anchorCell: number;
    score: number;
  }> = [];

  for (let r = 0; r < numRegions; r++) {
    if (!isEnclosedPocket[r] || visitedPocket[r]) continue;
    const comp: number[] = [];
    const stack = [r];
    visitedPocket[r] = 1;
    while (stack.length > 0) {
      const cur = stack.pop()!;
      comp.push(cur);
      for (const nb of mesh.r_neighbors[cur] || []) {
        if (nb >= 0 && nb < numRegions && isEnclosedPocket[nb] && !visitedPocket[nb]) {
          visitedPocket[nb] = 1;
          stack.push(nb);
        }
      }
    }

    const straitCount = comp.reduce((acc, idx) => acc + isStraitCell[idx], 0);
    const isStrait = straitCount >= 1 && (comp.length <= 8 || straitCount / comp.length >= 0.35);
    if (!isStrait && comp.length < 2) continue;
    if (comp.length > 26) continue;

    let cx = 0;
    let cy = 0;
    for (const idx of comp) {
      cx += mesh.r_x[idx];
      cy += mesh.r_y[idx];
    }
    cx /= comp.length;
    cy /= comp.length;

    let anchorCell = comp[0];
    let bestD = Infinity;
    for (const idx of comp) {
      if (isStrait && !isStraitCell[idx]) continue;
      const d = Math.hypot(mesh.r_x[idx] - cx, mesh.r_y[idx] - cy);
      if (d < bestD) {
        bestD = d;
        anchorCell = idx;
      }
    }

    pocketFeatures.push({
      kind: isStrait ? 'strait' : 'bay',
      cells: comp,
      x: Math.round(mesh.r_x[anchorCell] * 10) / 10,
      y: Math.round(mesh.r_y[anchorCell] * 10) / 10,
      angle: isStrait ? straitAngleByCell[anchorCell] : 0,
      anchorCell,
      score: isStrait ? comp.length * 1.5 + straitCount * 3 : comp.length * 1.2,
    });
  }

  pocketFeatures.sort((a, b) => b.score - a.score);

  let bayCount = 0;
  let straitCount = 0;
  for (const feat of pocketFeatures) {
    if (feat.kind === 'bay' && bayCount >= 7) continue;
    if (feat.kind === 'strait' && straitCount >= 4) continue;
    if (!isWellSpacedFrom(feat.x, feat.y, 92, ['bay', 'strait', 'ocean', 'sea'])) continue;

    const culture = resolveCultureNearCell(feat.anchorCell, feat.x, feat.y);
    labels.push({
      id: `wb_${feat.kind}_${seq++}`,
      name: registry.nextWaterBodyName(culture, feat.kind),
      kind: feat.kind,
      x: feat.x,
      y: feat.y,
      angle: feat.angle,
      areaCells: feat.cells.length,
      culture,
    });
    if (feat.kind === 'bay') bayCount++;
    else straitCount++;
  }

  // =========================================================================
  // 5. MAJOR PROCEDURAL RIVERS & CUSTOM RIVERS
  // =========================================================================
  // First add user-authored custom rivers so their explicit names are always honored
  for (const cr of customRivers) {
    if (!cr.points || cr.points.length < 2) continue;
    const chain = customRiverToChain(cr, 1.0);
    const anchor = pickRiverLabelAnchor(chain);
    if (!anchor) continue;
    const { length } = measureChainLength(chain);
    const culture = resolveCultureNearPoint(anchor.x, anchor.y);
    const trimmed = cr.name?.trim();
    labels.push({
      id: `wb_river_custom_${cr.id}`,
      name: trimmed || registry.nextWaterBodyName(culture, 'river'),
      kind: 'river',
      x: anchor.x,
      y: anchor.y,
      angle: anchor.angle,
      areaCells: Math.max(6, Math.round(length / 8)),
      culture,
    });
  }

  const riverData = buildHydraulicRiverNetwork(mesh, sim, seaLevel, 1.0);
  const rankedChains = riverData.chains
    .map((chain) => {
      const { length, maxFlow } = measureChainLength(chain);
      const anchor = pickRiverLabelAnchor(chain);
      return {
        chain,
        length,
        maxFlow,
        anchor,
        weight: length * Math.sqrt(Math.max(1, maxFlow)),
      };
    })
    .filter((item) => item.anchor !== null && item.length >= 34 && (item.maxFlow >= 3.0 || item.length >= 60))
    .sort((a, b) => b.weight - a.weight);

  let riverCount = 0;
  for (const item of rankedChains) {
    if (riverCount >= 14) break;
    const anchor = item.anchor!;
    if (!isWellSpacedFrom(anchor.x, anchor.y, 70, ['river'])) continue;
    if (!isWellSpacedFrom(anchor.x, anchor.y, 32, ['lake'])) continue;

    const culture = resolveCultureNearPoint(anchor.x, anchor.y);
    labels.push({
      id: `wb_river_${seq++}`,
      name: registry.nextWaterBodyName(culture, 'river'),
      kind: 'river',
      x: anchor.x,
      y: anchor.y,
      angle: anchor.angle,
      areaCells: Math.max(4, Math.round(item.length / 8)),
      culture,
    });
    riverCount++;
  }

  return labels;
}

/**
 * Finds the nearest named water body to a settlement, prioritizing matching water kinds
 * (e.g., lake for lakeside cities, river for river cities, bay/strait/sea/ocean for coastal cities).
 */
export function findNearestWaterBodyForBurg(
  world: Pick<WorldState, 'waterBodies'>,
  burg: Pick<Burg, 'x' | 'y'>,
  preferredKinds?: WaterBodyKind[]
): WaterBodyLabel | null {
  const bodies = world.waterBodies;
  if (!bodies || bodies.length === 0) return null;

  const maxRadiusByKind: Record<WaterBodyKind, number> = {
    ocean: 240,
    sea: 210,
    bay: 155,
    strait: 155,
    lake: 110,
    river: 95,
  };

  let best: WaterBodyLabel | null = null;
  let bestScore = Infinity;

  for (const wb of bodies) {
    const dist = Math.hypot(wb.x - burg.x, wb.y - burg.y);
    const maxR = maxRadiusByKind[wb.kind] ?? 150;
    if (dist > maxR) continue;
    const prefIdx = preferredKinds ? preferredKinds.indexOf(wb.kind) : -1;
    if (preferredKinds && preferredKinds.length > 0 && prefIdx === -1) continue;
    // Slightly prefer earlier kinds in preferredKinds (e.g., bay/strait over distant ocean)
    const priorityPenalty = prefIdx >= 0 ? prefIdx * 24 : 0;
    const score = dist + priorityPenalty;
    if (score < bestScore) {
      bestScore = score;
      best = wb;
    }
  }

  return best;
}
