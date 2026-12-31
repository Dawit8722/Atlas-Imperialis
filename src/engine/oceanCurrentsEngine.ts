import { pushHistoricalEvent } from "./canonicalLedgerEngine";
import { WorldCell, WorldState, ClimateTemplate } from '../types/world';

export interface OceanCurrentPoint {
  x: number;
  y: number;
  vx: number;
  vy: number;
  temperatureAnomaly: number; // positive = warm current (Gulf stream), negative = cold subpolar current
}

const baselineMoistureMap = new WeakMap<WorldState, Float32Array>();

function ensureBaselineMoisture(world: WorldState): Float32Array {
  let baseline = baselineMoistureMap.get(world);
  if (!baseline || baseline.length !== world.cells.length) {
    baseline = new Float32Array(world.cells.length);
    for (let i = 0; i < world.cells.length; i++) {
      baseline[i] = world.cells[i].moisture;
    }
    baselineMoistureMap.set(world, baseline);
  }
  return baseline;
}

interface OceanGrid {
  cols: number;
  rows: number;
  cw: number;
  ch: number;
  oceanFrac: Float32Array;
}

function buildOceanGrid(
  cells: WorldCell[],
  width: number,
  height: number,
  seaLevel: number,
  cols = 40,
  rows = 28
): OceanGrid {
  const cw = width / cols;
  const ch = height / rows;
  const total = cols * rows;
  const oceanCount = new Int32Array(total);
  const cellCount = new Int32Array(total);

  for (const c of cells) {
    const gx = Math.max(0, Math.min(cols - 1, Math.floor(c.x / cw)));
    const gy = Math.max(0, Math.min(rows - 1, Math.floor(c.y / ch)));
    const idx = gy * cols + gx;
    cellCount[idx]++;
    if (c.elevation < seaLevel) oceanCount[idx]++;
  }

  const oceanFrac = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    oceanFrac[i] = cellCount[i] > 0 ? oceanCount[i] / cellCount[i] : 0;
  }

  return { cols, rows, cw, ch, oceanFrac };
}

function getLocalOceanVector(grid: OceanGrid, x: number, y: number): { ox: number; oy: number } {
  const gx = Math.max(0, Math.min(grid.cols - 1, Math.floor(x / grid.cw)));
  const gy = Math.max(0, Math.min(grid.rows - 1, Math.floor(y / grid.ch)));
  let ox = 0;
  let oy = 0;

  for (let dy = -1; dy <= 1; dy++) {
    const ny = gy + dy;
    if (ny < 0 || ny >= grid.rows) continue;
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const nx = gx + dx;
      if (nx < 0 || nx >= grid.cols) continue;
      const w = grid.oceanFrac[ny * grid.cols + nx];
      ox += dx * w;
      oy += dy * w;
    }
  }

  const len = Math.hypot(ox, oy);
  return len > 0.001 ? { ox: ox / len, oy: oy / len } : { ox: 0, oy: 0 };
}

export class OceanCurrentsEngine {
  /**
   * Simulates planetary circular oceanic currents (gyres).
   * Generates warm poleward currents along western continental margins
   * (simulating the Gulf Stream / North Atlantic Drift) and cool subpolar currents on eastern margins.
   */
  static applyOceanicCurrents(
    cells: WorldCell[],
    width = 1000,
    height = 700,
    seaLevel = 0.28,
    climateTemplate: ClimateTemplate = 'Temperate Hearth'
  ): { warmCoastCount: number; coolCoastCount: number } {
    const safeW = Math.max(1, width);
    const safeH = Math.max(1, height);
    let warmCoastCount = 0;
    let coolCoastCount = 0;

    // Glacial Age, Nordic Boreal, and Arid Steppe suppress mild Gulf Stream warming
    const currentScale =
      climateTemplate === 'Glacial Age'
        ? 0.15
        : climateTemplate === 'Nordic Boreal'
        ? 0.25
        : climateTemplate === 'Arid Steppe'
        ? 0.30
        : climateTemplate === 'Equatorial'
        ? 0.35
        : 0.75;

    const grid = buildOceanGrid(cells, safeW, safeH, seaLevel);
    const warmBuckets = new Uint8Array(grid.cols * grid.rows);

    const isCoolTemperateLat = (ny: number) =>
      climateTemplate === 'Southern Hemisphere'
        ? ny >= 0.52 && ny <= 0.84
        : climateTemplate === 'Whole World'
        ? (ny >= 0.14 && ny <= 0.32) || (ny >= 0.68 && ny <= 0.86)
        : ny >= 0.14 && ny <= 0.52;

    const isSubpolarLat = (ny: number) =>
      climateTemplate === 'Southern Hemisphere'
        ? ny >= 0.68
        : climateTemplate === 'Whole World'
        ? ny <= 0.24 || ny >= 0.76
        : ny <= 0.34;

    const moderateColdBiome = (cell: WorldCell) => {
      if (cell.biome === 'Boreal Taiga' || cell.biome === 'Glacial Tundra') {
        if (cell.temperature >= 0.36 && cell.moisture >= 0.72 && cell.elevation < seaLevel + 0.13) {
          cell.biome = 'Misty Wetland';
        } else if (cell.temperature >= 0.36 && cell.moisture >= 0.34) {
          cell.biome = 'Temperate Forest';
        } else if (cell.temperature >= 0.36) {
          cell.biome = 'Steppe Grassland';
        } else if (cell.biome === 'Glacial Tundra' && cell.temperature >= 0.19 && cell.moisture >= 0.23) {
          cell.biome = 'Boreal Taiga';
        }
      }
    };

    const coolCoastalBiome = (cell: WorldCell) => {
      if (cell.temperature < 0.19 || (cell.temperature < 0.25 && cell.moisture < 0.23)) {
        cell.biome = 'Glacial Tundra';
      } else if (cell.temperature < 0.36 && cell.biome !== 'Glacial Tundra') {
        cell.biome = cell.moisture >= 0.23 ? 'Boreal Taiga' : 'Steppe Grassland';
      }
    };

    // Pass 1: Direct coastal currents based on ocean-facing aspect
    for (const cell of cells) {
      if (cell.elevation < seaLevel || cell.isLake || !cell.isCoast) continue;

      const nx = cell.x / safeW;
      const ny = cell.y / safeH;
      const { ox } = getLocalOceanVector(grid, cell.x, cell.y);

      // True west-facing coast (ocean lies to the west), or spatial fallback if grid lacks contrast
      const facesWest = ox < -0.15 || (ox === 0 && nx >= 0.08 && nx <= 0.58);
      const facesEast = ox > 0.15;

      if (isCoolTemperateLat(ny) && facesWest) {
        const currentStrength = 0.09 * currentScale;
        cell.temperature = Math.min(1.0, cell.temperature + currentStrength);
        cell.moisture = Math.min(1.0, cell.moisture + currentStrength * 0.45);
        warmCoastCount++;

        const gx = Math.max(0, Math.min(grid.cols - 1, Math.floor(cell.x / grid.cw)));
        const gy = Math.max(0, Math.min(grid.rows - 1, Math.floor(cell.y / grid.ch)));
        warmBuckets[gy * grid.cols + gx] = 1;

        moderateColdBiome(cell);
      } else if (isSubpolarLat(ny) && facesEast) {
        const cooling = 0.06 * currentScale;
        cell.temperature = Math.max(0.02, cell.temperature - cooling);
        coolCoastalBiome(cell);
        coolCoastCount++;
      }
    }

    // Pass 2: Attenuated maritime thermal moderation into adjacent low-lying coastal hinterland
    for (const cell of cells) {
      if (cell.elevation < seaLevel || cell.isLake || cell.isCoast || cell.elevation > seaLevel + 0.14) continue;

      const gx = Math.max(0, Math.min(grid.cols - 1, Math.floor(cell.x / grid.cw)));
      const gy = Math.max(0, Math.min(grid.rows - 1, Math.floor(cell.y / grid.ch)));
      let nearWarmCoast = false;

      for (let dy = -1; dy <= 1 && !nearWarmCoast; dy++) {
        const ny = gy + dy;
        if (ny < 0 || ny >= grid.rows) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = gx + dx;
          if (nx < 0 || nx >= grid.cols) continue;
          if (warmBuckets[ny * grid.cols + nx]) {
            nearWarmCoast = true;
            break;
          }
        }
      }

      if (nearWarmCoast) {
        const inlandBoost = 0.04 * currentScale;
        cell.temperature = Math.min(1.0, cell.temperature + inlandBoost);
        cell.moisture = Math.min(1.0, cell.moisture + inlandBoost * 0.35);
        moderateColdBiome(cell);
      }
    }

    return { warmCoastCount, coolCoastCount };
  }

  /**
   * Generates a coarse oceanic gyre vector field for visualization overlays or maritime drift.
   */
  static generateCurrentField(
    cells: WorldCell[],
    width = 1000,
    height = 700,
    seaLevel = 0.28,
    climateTemplate: ClimateTemplate = 'Temperate Hearth'
  ): OceanCurrentPoint[] {
    const safeW = Math.max(1, width);
    const safeH = Math.max(1, height);
    const grid = buildOceanGrid(cells, safeW, safeH, seaLevel, 24, 16);
    const points: OceanCurrentPoint[] = [];

    for (let gy = 0; gy < grid.rows; gy++) {
      for (let gx = 0; gx < grid.cols; gx++) {
        if (grid.oceanFrac[gy * grid.cols + gx] < 0.5) continue;
        const x = (gx + 0.5) * grid.cw;
        const y = (gy + 0.5) * grid.ch;
        const ny = y / safeH;

        // Northern-hemisphere clockwise subtropical gyre (reversed for Southern Hemisphere)
        const hemiSign =
          climateTemplate === 'Southern Hemisphere'
            ? -1
            : climateTemplate === 'Whole World'
            ? ny < 0.5
              ? 1
              : -1
            : 1;
        const latPhase =
          climateTemplate === 'Whole World'
            ? (ny < 0.5 ? ny / 0.5 : (ny - 0.5) / 0.5) * Math.PI * 2
            : ny * Math.PI * 2;

        const vx = Math.cos(latPhase) * hemiSign;
        const vy = Math.sin(((x / safeW) * Math.PI * 2)) * 0.45 * hemiSign;
        const temperatureAnomaly = vy < 0 ? 0.6 : -0.45;
        points.push({ x, y, vx, vy, temperatureAnomaly });
      }
    }

    return points;
  }

  /**
   * Climatic Drift: Reacts to prolonged multi-year weather anomalies.
   * Scoped to susceptible warm/interior cells while sparing polar, boreal, lakes,
   * and humid coastal rainforests. Captures baseline moisture so wet seasons can recover.
   */
  static applyClimaticDrift(
    world: WorldState,
    consecutiveHeatwaveCount: number
  ): { driftedCells: number; summary: string } {
    if (consecutiveHeatwaveCount < 2) return { driftedCells: 0, summary: 'Climate Stable' };

    ensureBaselineMoisture(world);

    let driftedCells = 0;
    const baseSeverity = Math.min(0.14, (consecutiveHeatwaveCount - 1) * 0.035);
    const seaLevel = world.settings.terrainSim?.seaLevel ?? 0.28;

    for (const cell of world.cells) {
      if (cell.elevation < seaLevel || cell.isLake) continue;
      // Boreal, tundra, and polar zones are not desertified by heatwave events
      if (
        cell.temperature < 0.34 ||
        cell.biome === 'Glacial Tundra' ||
        cell.biome === 'Boreal Taiga'
      ) {
        continue;
      }
      // Humid tropical rainforests and coastal margins resist rapid desiccation
      if (cell.biome === 'Tropical Rainforest' && (cell.isCoast || cell.moisture >= 0.62)) {
        continue;
      }

      const cellSeverity = cell.isCoast ? baseSeverity * 0.25 : baseSeverity;
      const floor = cell.isCoast ? 0.22 : 0.06;
      if (cell.moisture > floor) {
        cell.moisture = Math.max(floor, cell.moisture - cellSeverity);
      }

      // Regional Biome Transitions
      if (cell.biome === 'Steppe Grassland' && cell.temperature >= 0.38 && cell.moisture < 0.18) {
        cell.biome = 'Arid Savanna';
        driftedCells++;
      } else if (cell.biome === 'Arid Savanna' && cell.temperature >= 0.48 && cell.moisture < 0.11) {
        cell.biome = 'Scorched Desert';
        driftedCells++;
      } else if (cell.biome === 'Temperate Forest' && cell.temperature >= 0.38 && cell.moisture < 0.24) {
        cell.biome = 'Steppe Grassland';
        driftedCells++;
      } else if (cell.biome === 'Misty Wetland' && cell.moisture < 0.36) {
        cell.biome = 'Temperate Forest';
        driftedCells++;
      }
    }

    let summary = 'Climate Stable';
    if (driftedCells > 0) {
      summary = `Severe Drought: ${driftedCells} territories desiccated by prolonged heatwave!`;
      if (driftedCells >= 3) {
        const histId = `hist_climate_drift_${world.currentYear}_${consecutiveHeatwaveCount}`;
        const alreadyRecordedThisYear = world.history.some(
          (h) => h.year === world.currentYear && h.id.startsWith('hist_climate_drift_')
        );
        if (!alreadyRecordedThisYear) {
          pushHistoricalEvent(world, {
            id: histId,
            year: world.currentYear,
            title: `Climatic Shift: The Great Desiccation`,
            category: 'Great Cataclysm',
            description: `${consecutiveHeatwaveCount} consecutive seasons of blistering heatwaves have parched susceptible inland territories. ${driftedCells} borderland territories have drifted into arid scrub and desert, threatening harvests!`,
          });
        }
      }
    }

    return { driftedCells, summary };
  }

  /**
   * Wet-Season Recovery: Gradually restores soil moisture and reverses drought-induced
   * biome drift back toward each cell's captured baseline (never greening natural deserts).
   */
  static applyClimaticRecovery(
    world: WorldState,
    wetStrength = 1.0
  ): { recoveredCells: number; summary: string } {
    const baseline = baselineMoistureMap.get(world);
    if (!baseline || baseline.length !== world.cells.length) {
      return { recoveredCells: 0, summary: 'Climate Stable' };
    }

    let recoveredCells = 0;
    const step = Math.max(0.01, Math.min(0.08, 0.045 * wetStrength));
    const seaLevel = world.settings.terrainSim?.seaLevel ?? 0.28;

    for (let i = 0; i < world.cells.length; i++) {
      const cell = world.cells[i];
      if (cell.elevation < seaLevel || cell.isLake) continue;
      const target = baseline[i];
      if (cell.moisture >= target - 1e-4) continue;

      cell.moisture = Math.min(target, cell.moisture + step);

      if (cell.biome === 'Scorched Desert' && cell.moisture >= 0.14) {
        cell.biome = 'Arid Savanna';
        recoveredCells++;
      } else if (cell.biome === 'Arid Savanna' && cell.moisture >= 0.22 && cell.temperature < 0.68) {
        cell.biome = 'Steppe Grassland';
        recoveredCells++;
      } else if (cell.biome === 'Steppe Grassland' && cell.moisture >= 0.34 && cell.temperature >= 0.36 && cell.temperature < 0.64) {
        cell.biome = 'Temperate Forest';
        recoveredCells++;
      } else if (cell.biome === 'Temperate Forest' && cell.moisture >= 0.72 && cell.elevation < seaLevel + 0.13) {
        cell.biome = 'Misty Wetland';
        recoveredCells++;
      }
    }

    return {
      recoveredCells,
      summary:
        recoveredCells > 0
          ? `Seasonal Recovery: ${recoveredCells} parched territories re-greened.`
          : 'Climate Stable',
    };
  }
}