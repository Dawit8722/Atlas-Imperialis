import Delaunator from 'delaunator';
import type {
  Burg,
  CityPlanConfig,
  CustomCityPin,
  MapPin,
  Point2D,
  RouteClassification,
  WorldState,
} from '../types/world';
import { PRNG } from '../utils/proceduralNoise';
import { traceMergedGroupLoops } from './atlasMapRenderer';
import type { VoronoiDualMesh } from './voronoiDualMesh';
import {
  BespokeBuildingSlot,
  ensureBurgBuildingSlots,
  getSettlementBlueprint,
} from './settlementDevelopmentEngine';
import { ensureBurgTaverns } from './tavernEngine';
import {
  generateCityBridgeName,
  generateCityDistrictName,
  generateCityGateName,
  generateCityStreetName,
  generateWaterBodyName,
} from './namingEngine';
import { findNearestWaterBodyForBurg } from './waterBodyNaming';

export type SlotVisualRole =
  | 'fortification'
  | 'citadel'
  | 'market'
  | 'temple'
  | 'harbor'
  | 'industry'
  | 'garrison'
  | 'civic';

export interface CityBuildingFootprint {
  id: string;
  polygon: Point2D[];
  roofColor: string;
  wallColor: string;
  ridgeStart?: Point2D;
  ridgeEnd?: Point2D;
  courtyardHole?: Point2D[];
  courtyardIsGarden?: boolean;
  chimney?: Point2D;
  roofStyle?: 'gabled' | 'hipped' | 'courtyard' | 'tower';
  customId?: string;
  isRuined: boolean;
  isLandmark?: boolean;
  isCircular?: boolean;
  center: Point2D;
  radius?: number;
  wardKind: 'core' | 'suburb' | 'citadel' | 'harbor' | 'rural';
  quarterType?: 'noble' | 'burgher' | 'commons';
  districtId?: string;
}

export interface CityDistrictZone {
  id: string;
  name: string;
  center: Point2D;
  kind:
    | 'citadel'
    | 'market'
    | 'harbor'
    | 'temple'
    | 'artisan'
    | 'commons'
    | 'noble_quarters'
    | 'living_quarters'
    | 'parish_rural';
}

export interface CityShipSilhouette {
  id: string;
  x: number;
  y: number;
  angle: number;
  length: number;
  beam: number;
  kind: 'cog' | 'caravel' | 'barge';
}

export interface CityCustomPinFeature {
  id: string;
  label: string;
  kind: CustomCityPin['kind'];
  center: Point2D;
  legendNumber?: number;
}

export interface CityFieldStrip {
  id: string;
  polygon: Point2D[];
  fillColor: string;
  furrowAngle: number;
  kind: 'crop' | 'pasture' | 'orchard' | 'commons';
  districtId?: string;
}

export interface CityRoadSegment {
  id: string;
  name?: string;
  points: Point2D[];
  width: number;
  kind: 'artery' | 'street' | 'quayside' | 'lane' | 'canal';
  isCanal?: boolean;
  destinationLabel?: string;
}

export interface CityBridge {
  id: string;
  name?: string;
  center: Point2D;
  angle: number;
  width: number;
  length: number;
}

export interface CityGatehouse {
  id: string;
  name?: string;
  x: number;
  y: number;
  angle: number;
  tier: 1 | 2 | 3;
  label: string;
  isBreached: boolean;
}

export interface CityWaterworkFeature {
  id: string;
  kind: 'fountain' | 'cistern' | 'well' | 'millwheel' | 'aqueduct_arch';
  name: string;
  x: number;
  y: number;
  radius: number;
  angle?: number;
  districtId?: string;
}

export interface CityWallSegment {
  id: string;
  a: Point2D;
  b: Point2D;
  isOuter: boolean;
  isBreached: boolean;
  tier: 1 | 2 | 3;
}

export interface CityBastionTower {
  id: string;
  x: number;
  y: number;
  angle: number;
  kind: 'round' | 'star' | 'timber' | 'beacon';
  radius: number;
  isBreached: boolean;
}

export interface CitySlotFeature {
  slotId: string;
  slotIndex: number;
  name: string;
  builtName: string;
  role: SlotVisualRole;
  level: number;
  maxLevel: number;
  isUnlocked: boolean;
  dilapidated: boolean;
  center: Point2D;
  boundsRadius: number;
  plotPolygon: Point2D[];
  structures: CityBuildingFootprint[];
  courtyards?: Point2D[][];
  piers?: Point2D[][];
  legendNumber?: number;
}

export interface CityMapPinFeature {
  id: string;
  label: string;
  category: MapPin['category'];
  notes?: string;
  center: Point2D;
  legendNumber?: number;
}

export interface CityLegendEntry {
  number: number;
  kind: 'slot' | 'pin';
  id: string;
  title: string;
  subtitle: string;
  roleOrCategory: string;
  level?: number;
  center: Point2D;
  dilapidated?: boolean;
}

export interface CityRubblePatch {
  x: number;
  y: number;
  radius: number;
  angle: number;
}

export type CityWaterKind = 'estuary' | 'coast' | 'inland_sea' | 'lake' | 'river' | 'inland';
export type CityFloraKind = 'deciduous' | 'conifer' | 'palm' | 'cypress' | 'scrub' | 'tundra';

export interface CityContourBand {
  elevationM: number;
  label: string;
  polygon: Point2D[];
  isUpland?: boolean;
}

export interface CityTradeCorridor {
  id: string;
  angle: number;
  label: string;
  destinationName: string;
  kind: RouteClassification | 'Parish Road';
  isMaritime: boolean;
  primaryGood: string;
  trafficVolume: number;
}

export interface CityClimatePalette {
  groundBase: string;
  groundMid: string;
  groundEdge: string;
  fieldColors: string[];
  foliageColors: string[];
  foliageStroke: string;
  floraKind: CityFloraKind;
  roofs: string[];
  wall: string;
  waterFill: string;
  waterStroke: string;
}

export interface CityWardBlock {
  id: string;
  polygon: Point2D[];
  center: Point2D;
  wardKind: 'core' | 'suburb' | 'citadel';
}

export interface CityBlueprint {
  burgId: string;
  burgName: string;
  settlementType: string;
  population: number;
  development: number;
  countyDevelopment: number;
  urbanDensityLabel: string;
  devastation: number;
  width: number;
  height: number;
  center: Point2D;
  parishRadius: number;
  fortLevel: number; // 0 = open, 1 = palisade, 2 = curtain wall, 3+ = concentric + moat + bastions
  citadelLevel: number;
  marketLevel: number;
  templeLevel: number;
  harborLevel: number;
  industryLevel: number;
  garrisonLevel: number;
  biomeName: string;
  climateLabel: string;
  geographicArchetype: string;
  elevationMeters: number;
  reliefLabel: string;
  slopeAngle: number;
  slopeDownhillAngle: number;
  slopeGradePct: number;
  slopeAspectLabel: string;
  waterKind: CityWaterKind;
  waterFeatureLabel: string;
  waterBodyName?: string;
  waterLabelPoint?: Point2D;
  riverFlowAngle: number;
  hasCoastalWater: boolean;
  hasRiver: boolean;
  waterAngle: number;
  waterPolygon: Point2D[];
  riverPolygons: Point2D[][];
  waterfrontPiers: Point2D[][];
  harborBreakwater?: Point2D[];
  marshPools?: Array<{ x: number; y: number; rx: number; ry: number; angle: number }>;
  oasisPool?: { x: number; y: number; rx: number; ry: number };
  contours: CityContourBand[];
  tradeCorridors: CityTradeCorridor[];
  palette: CityClimatePalette;
  moatLoop: Point2D[];
  marketPlaza: Point2D[];
  citadelWardLoop: Point2D[];
  fields: CityFieldStrip[];
  treeClusters: Array<{ x: number; y: number; r: number }>;
  orchardTrees: Array<{ x: number; y: number; r: number }>;
  roads: CityRoadSegment[];
  bridges: CityBridge[];
  wallSegments: CityWallSegment[];
  bastions: CityBastionTower[];
  gatehouses: CityGatehouse[];
  urbanPerimeterLoops: Point2D[][];
  wardBlocks: CityWardBlock[];
  houses: CityBuildingFootprint[];
  rubblePatches: CityRubblePatch[];
  slotFeatures: CitySlotFeature[];
  pinFeatures: CityMapPinFeature[];
  customPins: CityCustomPinFeature[];
  customPlazas: Point2D[][];
  districts: CityDistrictZone[];
  waterworks: CityWaterworkFeature[];
  ships: CityShipSilhouette[];
  legend: CityLegendEntry[];
  scaleFeetPer100Units: number;
  config: CityPlanConfig;
}

/**
 * Maps any vanilla or modded BespokeBuildingSlot into a canonical visual role
 * for procedural architecture generation.
 */
export function inferSlotVisualRole(
  slot: BespokeBuildingSlot,
  builtName?: string
): SlotVisualRole {
  const hay = `${slot.id} ${slot.name} ${builtName || ''}`.toLowerCase();

  if (
    /(keep|citadel|donjon|palace|motte)/.test(hay) &&
    !/(curtain|outer|beacon)/.test(hay)
  ) {
    return 'citadel';
  }
  if (/(wall|palisade|stockade|rampart|curtain|moat|bastion|seawall|watchtower|defense)/.test(hay)) {
    return 'fortification';
  }
  if (/(wharf|quay|harbor|port|dock|drydock|shipyard|boatyard|jetty|lighthouse|pharos|beacon)/.test(hay)) {
    return 'harbor';
  }
  if (/(cathedral|abbey|shrine|scriptorium|chapel|sanctum|temple|basilica|relig|church|parish)/.test(hay)) {
    return 'temple';
  }
  if (/(barracks|armory|arsenal|garrison|parade|lists|war college|stable)/.test(hay)) {
    return 'garrison';
  }
  if (/(market|bourse|guild|counting|bank|fondaco|warehouse|customs|fairground|exchange|mint|steelyard)/.test(hay)) {
    return 'market';
  }
  if (/(mill|granary|smelter|bloomery|mine|quarry|tillage|pasture|vineyard|saltworks|cistern|aqueduct)/.test(hay)) {
    return 'industry';
  }

  switch (slot.category) {
    case 'maritime':
      return 'harbor';
    case 'ecclesiastical':
      return 'temple';
    case 'military':
      return 'garrison';
    case 'economic':
      return 'market';
    case 'wonder':
      return /(pharos|harbor|lighthouse)/.test(hay) ? 'harbor' : 'civic';
    default:
      return 'civic';
  }
}

// ============================================================================
// GEOMETRY & MESH HELPERS
// ============================================================================

function dist(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function polygonCentroid(poly: Point2D[]): Point2D {
  if (poly.length === 0) return { x: 500, y: 400 };
  let x = 0;
  let y = 0;
  for (const p of poly) {
    x += p.x;
    y += p.y;
  }
  return { x: x / poly.length, y: y / poly.length };
}

function polygonArea(poly: Point2D[]): number {
  let area = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    area += a.x * b.y - b.x * a.y;
  }
  return Math.abs(area) * 0.5;
}

function insetPolygon(poly: Point2D[], factor: number): Point2D[] {
  const c = polygonCentroid(poly);
  return poly.map((p) => ({
    x: c.x + (p.x - c.x) * factor,
    y: c.y + (p.y - c.y) * factor,
  }));
}

function pointInPolygon(pt: Point2D, poly: Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > pt.y !== yj > pt.y &&
      pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function clipPolyToRect(poly: Point2D[], width: number, height: number): Point2D[] {
  let out = poly;
  const edges = [
    { inside: (p: Point2D) => p.x >= 0, hit: (a: Point2D, b: Point2D) => ({ x: 0, y: a.y + ((0 - a.x) / (b.x - a.x || 1e-9)) * (b.y - a.y) }) },
    { inside: (p: Point2D) => p.x <= width, hit: (a: Point2D, b: Point2D) => ({ x: width, y: a.y + ((width - a.x) / (b.x - a.x || 1e-9)) * (b.y - a.y) }) },
    { inside: (p: Point2D) => p.y >= 0, hit: (a: Point2D, b: Point2D) => ({ x: a.x + ((0 - a.y) / (b.y - a.y || 1e-9)) * (b.x - a.x), y: 0 }) },
    { inside: (p: Point2D) => p.y <= height, hit: (a: Point2D, b: Point2D) => ({ x: a.x + ((height - a.y) / (b.y - a.y || 1e-9)) * (b.x - a.x), y: height }) },
  ];
  for (const edge of edges) {
    if (out.length === 0) break;
    const input = out;
    out = [];
    let s = input[input.length - 1];
    for (const e of input) {
      const eIn = edge.inside(e);
      const sIn = edge.inside(s);
      if (eIn) {
        if (!sIn) out.push(edge.hit(s, e));
        out.push(e);
      } else if (sIn) {
        out.push(edge.hit(s, e));
      }
      s = e;
    }
  }
  return out;
}

function splitPolygonByLine(
  poly: Point2D[],
  p1: Point2D,
  p2: Point2D
): [Point2D[], Point2D[]] {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const side = (p: Point2D) => (p.x - p1.x) * dy - (p.y - p1.y) * dx;

  const left: Point2D[] = [];
  const right: Point2D[] = [];

  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const sa = side(a);
    const sb = side(b);

    if (sa >= 0) left.push(a);
    if (sa <= 0) right.push(a);

    if ((sa > 0 && sb < 0) || (sa < 0 && sb > 0)) {
      const t = sa / (sa - sb);
      const hit = {
        x: a.x + t * (b.x - a.x),
        y: a.y + t * (b.y - a.y),
      };
      left.push(hit);
      right.push(hit);
    }
  }

  return [left, right];
}

function makeRect(cx: number, cy: number, w: number, h: number, angle: number): Point2D[] {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const hw = w * 0.5;
  const hh = h * 0.5;
  const corners = [
    { x: -hw, y: -hh },
    { x: hw, y: -hh },
    { x: hw, y: hh },
    { x: -hw, y: hh },
  ];
  return corners.map((c) => ({
    x: cx + c.x * cos - c.y * sin,
    y: cy + c.x * sin + c.y * cos,
  }));
}

function makeRegularPoly(cx: number, cy: number, radius: number, sides: number, rot = 0): Point2D[] {
  const pts: Point2D[] = [];
  for (let i = 0; i < sides; i++) {
    const a = rot + (i / sides) * Math.PI * 2;
    pts.push({
      x: cx + Math.cos(a) * radius,
      y: cy + Math.sin(a) * radius,
    });
  }
  return pts;
}

function segmentParamIntersect(
  a: Point2D,
  b: Point2D,
  c: Point2D,
  d: Point2D
): { point: Point2D; t: number; u: number } | null {
  const rX = b.x - a.x;
  const rY = b.y - a.y;
  const sX = d.x - c.x;
  const sY = d.y - c.y;
  const denom = rX * sY - rY * sX;
  if (Math.abs(denom) < 1e-6) return null;
  const u = ((c.x - a.x) * rY - (c.y - a.y) * rX) / denom;
  const t = ((c.x - a.x) * sY - (c.y - a.y) * sX) / denom;
  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
    return { point: { x: a.x + t * rX, y: a.y + t * rY }, t, u };
  }
  return null;
}

function segmentIntersect(a: Point2D, b: Point2D, c: Point2D, d: Point2D): Point2D | null {
  return segmentParamIntersect(a, b, c, d)?.point ?? null;
}

function distPointToSegment(p: Point2D, a: Point2D, b: Point2D): number {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const lenSq = vx * vx + vy * vy;
  if (lenSq < 1e-6) return Math.hypot(p.x - a.x, p.y - a.y);
  let t = ((p.x - a.x) * vx + (p.y - a.y) * vy) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  return Math.hypot(p.x - (a.x + t * vx), p.y - (a.y + t * vy));
}

function segmentDistance(a1: Point2D, a2: Point2D, b1: Point2D, b2: Point2D): number {
  if (segmentIntersect(a1, a2, b1, b2)) return 0;
  return Math.min(
    distPointToSegment(a1, b1, b2),
    distPointToSegment(a2, b1, b2),
    distPointToSegment(b1, a1, a2),
    distPointToSegment(b2, a1, a2)
  );
}

function segmentAngleDiff(a1: Point2D, a2: Point2D, b1: Point2D, b2: Point2D): number {
  const angA = Math.atan2(a2.y - a1.y, a2.x - a1.x);
  const angB = Math.atan2(b2.y - b1.y, b2.x - b1.x);
  let diff = Math.abs(Math.atan2(Math.sin(angA - angB), Math.cos(angA - angB)));
  if (diff > Math.PI * 0.5) diff = Math.PI - diff;
  return diff;
}

function minDistToPolyline(p: Point2D, pts: Point2D[], closed = false): number {
  let minD = Infinity;
  const count = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < count; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const d = distPointToSegment(p, a, b);
    if (d < minD) minD = d;
  }
  return minD;
}

function computeRoofRidge(poly: Point2D[]): { start: Point2D; end: Point2D } | null {
  if (poly.length < 3) return null;
  let bestLen = 0;
  let bestAngle = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const l = dist(a, b);
    if (l > bestLen) {
      bestLen = l;
      bestAngle = Math.atan2(b.y - a.y, b.x - a.x);
    }
  }
  const c = polygonCentroid(poly);
  const ux = Math.cos(bestAngle);
  const uy = Math.sin(bestAngle);
  let minProj = Infinity;
  let maxProj = -Infinity;
  for (const p of poly) {
    const proj = (p.x - c.x) * ux + (p.y - c.y) * uy;
    if (proj < minProj) minProj = proj;
    if (proj > maxProj) maxProj = proj;
  }
  const insetMin = minProj * 0.72;
  const insetMax = maxProj * 0.72;
  if (insetMax - insetMin < 3) return null;
  return {
    start: { x: c.x + ux * insetMin, y: c.y + uy * insetMin },
    end: { x: c.x + ux * insetMax, y: c.y + uy * insetMax },
  };
}

/**
 * Insets a convex polygon inward by `marginPx` along every edge's inward normal
 * so urban building blocks stay cleanly clear of Voronoi border streets.
 */
function insetConvexPolygon(poly: Point2D[], marginPx: number): Point2D[] {
  if (poly.length < 3 || marginPx <= 0) return poly;
  const c = polygonCentroid(poly);
  let current = poly;
  for (let i = 0; i < poly.length; i++) {
    if (current.length < 3) return [];
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-4) continue;
    let nx = -dy / len;
    let ny = dx / len;
    if ((c.x - a.x) * nx + (c.y - a.y) * ny < 0) {
      nx = -nx;
      ny = -ny;
    }
    const p1 = { x: a.x + nx * marginPx, y: a.y + ny * marginPx };
    const p2 = { x: b.x + nx * marginPx, y: b.y + ny * marginPx };
    const [left, right] = splitPolygonByLine(current, p1, p2);
    current = nx * dy - ny * dx >= 0 ? left : right;
  }
  return current.length >= 3 ? current : [];
}

/**
 * Recursively bisects an urban ward block along its longest edge with slight angular twist
 * to carve authentic irregular medieval townhouse & cottage footprints strictly inside the block.
 */
function subdivideWardIntoBuildings(
  poly: Point2D[],
  prng: PRNG,
  minArea: number,
  maxArea: number,
  twistScale = 1,
  depth = 0
): Point2D[][] {
  if (poly.length < 3) return [];
  const area = polygonArea(poly);
  if (area < minArea) return [];
  if (depth >= 6 || (area <= maxArea && (depth >= 1 || prng.next() < 0.78))) {
    const shrunk = insetPolygon(poly, 0.9 + prng.next() * 0.06);
    return polygonArea(shrunk) >= minArea * 0.55 ? [shrunk] : [];
  }

  // Find longest edge to cut perpendicular/twisted across it
  let bestLen = 0;
  let bestIdx = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const l = dist(a, b);
    if (l > bestLen) {
      bestLen = l;
      bestIdx = i;
    }
  }
  if (bestLen < 5.5) {
    const shrunk = insetPolygon(poly, 0.92);
    return polygonArea(shrunk) >= minArea * 0.55 ? [shrunk] : [];
  }

  const eA = poly[bestIdx];
  const eB = poly[(bestIdx + 1) % poly.length];
  const ratio = 0.36 + prng.next() * 0.28;
  const mid = {
    x: eA.x + (eB.x - eA.x) * ratio,
    y: eA.y + (eB.y - eA.y) * ratio,
  };
  const edgeAngle = Math.atan2(eB.y - eA.y, eB.x - eA.x);
  const twist = (prng.next() - 0.5) * 0.22 * twistScale;
  const cutAngle = edgeAngle + Math.PI * 0.5 + twist;
  const ux = Math.cos(cutAngle);
  const uy = Math.sin(cutAngle);
  // Offset each cut line inward from the shared seam so halves never spill outside `poly`
  const nx = -uy;
  const ny = ux;
  const halfGap = 0.75;

  const leftCutA = { x: mid.x - nx * halfGap, y: mid.y - ny * halfGap };
  const leftCutB = { x: leftCutA.x + ux * 400, y: leftCutA.y + uy * 400 };
  const [leftTrimmed] = splitPolygonByLine(poly, leftCutA, leftCutB);

  const rightCutA = { x: mid.x + nx * halfGap, y: mid.y + ny * halfGap };
  const rightCutB = { x: rightCutA.x + ux * 400, y: rightCutA.y + uy * 400 };
  const [, rightTrimmed] = splitPolygonByLine(poly, rightCutA, rightCutB);

  const out: Point2D[][] = [];
  if (leftTrimmed.length >= 3) {
    out.push(...subdivideWardIntoBuildings(leftTrimmed, prng, minArea, maxArea, twistScale, depth + 1));
  }
  if (rightTrimmed.length >= 3) {
    out.push(...subdivideWardIntoBuildings(rightTrimmed, prng, minArea, maxArea, twistScale, depth + 1));
  }
  if (out.length === 0 && area >= minArea && area <= maxArea * 1.45) {
    const shrunk = insetPolygon(poly, 0.9);
    if (polygonArea(shrunk) >= minArea * 0.55) out.push(shrunk);
  }
  return out;
}

/**
 * Builds a spiral VoronoiDualMesh compatible with traceMergedGroupLoops.
 */
function buildSpiralCityMesh(
  width: number,
  height: number,
  interiorCount: number,
  prng: PRNG
): VoronoiDualMesh {
  const cx = width * 0.5;
  const cy = height * 0.5;
  const coords: number[] = [];
  const r_is_boundary: boolean[] = [];

  // Golden-angle spiral interior seeds (dense near center, sparser outward)
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const maxSpiralR = Math.min(width, height) * 0.48;
  for (let i = 0; i < interiorCount; i++) {
    const t = (i + 0.5) / interiorCount;
    const r = Math.pow(t, 0.58) * maxSpiralR;
    const ang = i * goldenAngle + (prng.next() - 0.5) * 0.28;
    const px = cx + Math.cos(ang) * r + (prng.next() - 0.5) * 14;
    const py = cy + Math.sin(ang) * r + (prng.next() - 0.5) * 14;
    coords.push(
      Math.max(18, Math.min(width - 18, px)),
      Math.max(18, Math.min(height - 18, py))
    );
    r_is_boundary.push(false);
  }

  // Outer perimeter ring so Voronoi cells around the edge remain closed and finite
  const ringPts = 28;
  for (let i = 0; i < ringPts; i++) {
    const ang = (i / ringPts) * Math.PI * 2;
    const px = cx + Math.cos(ang) * (width * 0.62);
    const py = cy + Math.sin(ang) * (height * 0.62);
    coords.push(px, py);
    r_is_boundary.push(true);
  }

  const numRegions = coords.length / 2;
  const r_x = new Float64Array(numRegions);
  const r_y = new Float64Array(numRegions);
  for (let i = 0; i < numRegions; i++) {
    r_x[i] = coords[i * 2];
    r_y[i] = coords[i * 2 + 1];
  }

  const delaunay = new Delaunator(coords);
  const { triangles, halfedges } = delaunay;
  const numSides = triangles.length;
  const numTriangles = numSides / 3;

  const s_start_r = new Int32Array(numSides);
  const s_end_r = new Int32Array(numSides);
  const s_left_t = new Int32Array(numSides);
  for (let s = 0; s < numSides; s++) {
    s_start_r[s] = triangles[s];
    s_end_r[s] = triangles[s % 3 === 2 ? s - 2 : s + 1];
    s_left_t[s] = Math.floor(s / 3);
  }

  const t_x = new Float64Array(numTriangles);
  const t_y = new Float64Array(numTriangles);
  for (let t = 0; t < numTriangles; t++) {
    const s0 = 3 * t;
    const r0 = triangles[s0];
    const r1 = triangles[s0 + 1];
    const r2 = triangles[s0 + 2];
    const ax = r_x[r0], ay = r_y[r0];
    const bx = r_x[r1], by = r_y[r1];
    const cx0 = r_x[r2], cy0 = r_y[r2];
    const d = 2 * (ax * (by - cy0) + bx * (cy0 - ay) + cx0 * (ay - by));
    if (Math.abs(d) < 1e-6) {
      t_x[t] = (ax + bx + cx0) / 3;
      t_y[t] = (ay + by + cy0) / 3;
    } else {
      const aSq = ax * ax + ay * ay;
      const bSq = bx * bx + by * by;
      const cSq = cx0 * cx0 + cy0 * cy0;
      t_x[t] = (aSq * (by - cy0) + bSq * (cy0 - ay) + cSq * (ay - by)) / d;
      t_y[t] = (aSq * (cx0 - bx) + bSq * (ax - cx0) + cSq * (bx - ax)) / d;
    }
  }

  const r_neighbors: number[][] = new Array(numRegions).fill(null).map(() => []);
  const r_circums: number[][] = new Array(numRegions).fill(null).map(() => []);
  for (let s = 0; s < numSides; s++) {
    const rStart = s_start_r[s];
    const rEnd = s_end_r[s];
    const t = s_left_t[s];
    if (!r_neighbors[rStart].includes(rEnd)) r_neighbors[rStart].push(rEnd);
    if (!r_circums[rStart].includes(t)) r_circums[rStart].push(t);
  }

  const r_polygon: Point2D[][] = new Array(numRegions).fill(null).map(() => []);
  for (let r = 0; r < numRegions; r++) {
    const cPt = { x: r_x[r], y: r_y[r] };
    const sortedTs = [...r_circums[r]].sort(
      (a, b) =>
        Math.atan2(t_y[a] - cPt.y, t_x[a] - cPt.x) -
        Math.atan2(t_y[b] - cPt.y, t_x[b] - cPt.x)
    );
    const rawPts = sortedTs.map((t) => ({ x: t_x[t], y: t_y[t] }));
    r_polygon[r] = clipPolyToRect(rawPts, width, height);
  }

  return {
    numRegions,
    numTriangles,
    numSides,
    r_x,
    r_y,
    r_neighbors,
    r_polygon,
    r_is_boundary,
    t_x,
    t_y,
    halfedges,
    s_start_r,
    s_end_r,
    s_left_t,
  };
}

// ============================================================================
// MAIN PROCEDURAL CITY GENERATOR
// ============================================================================

function angleToCompass(rad: number): string {
  const dirs = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'];
  const norm = ((rad % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const idx = Math.round((norm / (Math.PI * 2)) * 8) % 8;
  return dirs[idx];
}

function deriveClimateAndBiomePalette(
  burg: Burg,
  biomeName: string,
  temperature: number,
  moisture: number
): { palette: CityClimatePalette; climateLabel: string } {
  const b = (biomeName || '').toLowerCase();
  const c = (burg.culture || '').toLowerCase();

  let roofs = ['#8d4d3a', '#7c4e3e', '#605b59', '#965c44', '#555d68'];
  let wall = '#cfc3ae';

  if (/(norse|nord|frost|fjord|varang|highland|celt)/.test(c) || b.includes('glacial') || b.includes('taiga')) {
    roofs = ['#4a5562', '#5b636e', '#6f5b47', '#3f4b56'];
    wall = '#c4bdb0';
  } else if (/(desert|qadir|emir|sultan|oasis|sun|caliph|sand|harad)/.test(c) || b.includes('desert') || b.includes('savanna')) {
    roofs = ['#c99e6c', '#b78254', '#d6b489', '#9f6a43'];
    wall = '#e4d3b6';
  } else if (/(mediterr|roman|venet|ionic|thallas|republic|valyr)/.test(c) || (temperature >= 0.62 && moisture >= 0.35 && moisture <= 0.65)) {
    roofs = ['#a9523b', '#ba6648', '#8d4332', '#c27a57'];
    wall = '#d8cbb5';
  }

  if (b.includes('glacial')) {
    return {
      climateLabel: 'Subarctic Frost',
      palette: {
        groundBase: '#e4e9ed',
        groundMid: '#d5dde3',
        groundEdge: '#c3ced6',
        fieldColors: ['#cfd7d9', '#c1cbd0', '#dde2df', '#b8c3c9'],
        foliageColors: ['#5b736f', '#6b827d', '#8da3a0'],
        foliageStroke: '#384b47',
        floraKind: 'tundra',
        roofs,
        wall,
        waterFill: '#7ca2b5',
        waterStroke: '#486878',
      },
    };
  }
  if (b.includes('taiga')) {
    return {
      climateLabel: 'Cool Boreal',
      palette: {
        groundBase: '#dfd9c4',
        groundMid: '#cfd0b8',
        groundEdge: '#bcc1a6',
        fieldColors: ['#b7bf97', '#a8b58b', '#c6c9a2', '#9cab82'],
        foliageColors: ['#4d6b4c', '#5b7856', '#3f5940'],
        foliageStroke: '#2c402c',
        floraKind: 'conifer',
        roofs,
        wall,
        waterFill: '#7fa8b8',
        waterStroke: '#4b6d7c',
      },
    };
  }
  if (b.includes('desert')) {
    return {
      climateLabel: 'Torrid Arid',
      palette: {
        groundBase: '#ede0c0',
        groundMid: '#e2cea2',
        groundEdge: '#d4ba85',
        fieldColors: ['#d7c797', '#c7ba86', '#dfd2a8', '#b9ad78'],
        foliageColors: ['#7d9454', '#8ea15d', '#6b7f46'],
        foliageStroke: '#4c5931',
        floraKind: 'palm',
        roofs,
        wall,
        waterFill: '#87b2bd',
        waterStroke: '#507680',
      },
    };
  }
  if (b.includes('savanna') || b.includes('steppe')) {
    const isHot = temperature >= 0.6 || b.includes('savanna');
    return {
      climateLabel: isHot ? 'Warm Savanna' : 'Semi-Arid Steppe',
      palette: {
        groundBase: '#eae0be',
        groundMid: '#ddd0a6',
        groundEdge: '#cdbc8b',
        fieldColors: ['#cfc891', '#c2be82', '#dad09b', '#b4b276'],
        foliageColors: isHot ? ['#7f8f4f', '#929e59', '#6e7b42'] : ['#768854', '#859661', '#657547'],
        foliageStroke: '#4b5732',
        floraKind: isHot ? 'scrub' : 'cypress',
        roofs,
        wall,
        waterFill: '#8cb3be',
        waterStroke: '#567883',
      },
    };
  }
  if (b.includes('rainforest')) {
    return {
      climateLabel: 'Humid Tropical',
      palette: {
        groundBase: '#dde2bf',
        groundMid: '#ccd7ac',
        groundEdge: '#b8c897',
        fieldColors: ['#b6c888', '#a4ba78', '#c3d096', '#95ad6b'],
        foliageColors: ['#4d7c46', '#5f8f53', '#3f6b3a'],
        foliageStroke: '#294826',
        floraKind: 'palm',
        roofs,
        wall,
        waterFill: '#7ab0bb',
        waterStroke: '#48747e',
      },
    };
  }
  if (b.includes('wetland')) {
    return {
      climateLabel: 'Marsh & Fen',
      palette: {
        groundBase: '#dfe1c4',
        groundMid: '#ced4b2',
        groundEdge: '#bac49f',
        fieldColors: ['#b4c196', '#a4b487', '#c2cb9f', '#97a87d'],
        foliageColors: ['#637c52', '#738c60', '#546b45'],
        foliageStroke: '#38492e',
        floraKind: 'deciduous',
        roofs,
        wall,
        waterFill: '#7ea5ae',
        waterStroke: '#4c6d75',
      },
    };
  }

  // Temperate Forest / Warm Coastal
  const isWarmMed = temperature >= 0.6 && moisture <= 0.65;
  return {
    climateLabel: isWarmMed ? 'Warm Mediterranean' : 'Temperate Hearth',
    palette: {
      groundBase: '#ebe0c6',
      groundMid: '#dfd2b3',
      groundEdge: '#cfbe9a',
      fieldColors: ['#c9cfa3', '#b8c48d', '#d3cb9b', '#a9b882', '#c3be8c'],
      foliageColors: isWarmMed ? ['#657d4a', '#758c58', '#566c3e'] : ['#7b8d56', '#6b7e49', '#8a9a62'],
      foliageStroke: '#485732',
      floraKind: isWarmMed ? 'cypress' : 'deciduous',
      roofs,
      wall,
      waterFill: '#8eb3bf',
      waterStroke: '#5c7c88',
    },
  };
}

function buildCruciformTemple(cx: number, cy: number, radius: number, angle: number, roof: string, wall: string, isRuined: boolean, seedId: string): CityBuildingFootprint[] {
  const naveLen = radius * 1.45;
  const naveW = radius * 0.56;
  const transeptLen = radius * 1.1;
  const transeptW = radius * 0.44;
  return [
    {
      id: `${seedId}_nave`,
      polygon: makeRect(cx, cy, naveLen, naveW, angle),
      roofColor: roof,
      wallColor: wall,
      isRuined,
      isLandmark: true,
      center: { x: cx, y: cy },
      wardKind: 'core',
    },
    {
      id: `${seedId}_transept`,
      polygon: makeRect(cx - Math.cos(angle) * radius * 0.14, cy - Math.sin(angle) * radius * 0.14, transeptW, transeptLen, angle),
      roofColor: roof,
      wallColor: wall,
      isRuined,
      isLandmark: true,
      center: { x: cx, y: cy },
      wardKind: 'core',
    },
  ];
}

export function generateCityBlueprint(world: WorldState, burg: Burg): CityBlueprint {
  const width = 1000;
  const height = 800;
  const center: Point2D = { x: width * 0.5, y: height * 0.5 };
  const cfg: CityPlanConfig = burg.cityPlanConfig || {};
  const seedOffset = cfg.layoutSeedOffset || 0;
  const prng = new PRNG(
    `${world.settings?.seed || 'realmsmith'}:city:${burg.id}:${seedOffset}`
  );
  const densityScale = Math.max(0.55, Math.min(1.5, cfg.densityScale ?? 1.0));
  const organicity = Math.max(0.4, Math.min(1.8, cfg.organicity ?? 1.0));
  const riverWidthScale = Math.max(0.55, Math.min(2.0, cfg.riverWidthScale ?? 1.0));

  const blueprint = getSettlementBlueprint(burg.type);
  const slotStates = ensureBurgBuildingSlots(burg);
  const dev = Math.floor(burg.developmentLevel ?? 15);
  const devastation = Math.max(0, Math.min(100, Math.round(burg.devastation || 0)));
  const pop = burg.population < 50 ? Math.round(burg.population * 1000) : (burg.population || 1500);

  // 1. Analyze Building Slots via Mod-Friendly Role Mapping
  let fortLevel = 0;
  let citadelLevel = 0;
  let marketLevel = 0;
  let templeLevel = 0;
  let harborLevel = 0;
  let industryLevel = 0;
  let garrisonLevel = 0;

  let fortDilapidated = false;
  for (const slot of blueprint.slots) {
    const st = slotStates[slot.id] || { level: 0 };
    const lvl = st.level || 0;
    const lvlDef = lvl > 0 ? slot.levels.find((l) => l.level === lvl) : undefined;
    const role = inferSlotVisualRole(slot, lvlDef?.name);
    if (role === 'fortification') {
      fortLevel = Math.max(fortLevel, lvl);
      if (st.dilapidated) fortDilapidated = true;
    } else if (role === 'citadel') {
      citadelLevel = Math.max(citadelLevel, lvl);
    } else if (role === 'market') {
      marketLevel = Math.max(marketLevel, lvl);
    } else if (role === 'temple') {
      templeLevel = Math.max(templeLevel, lvl);
    } else if (role === 'harbor') {
      harborLevel = Math.max(harborLevel, lvl);
    } else if (role === 'industry') {
      industryLevel = Math.max(industryLevel, lvl);
    } else if (role === 'garrison') {
      garrisonLevel = Math.max(garrisonLevel, lvl);
    }
  }

  if (cfg.wallStyleOverride && cfg.wallStyleOverride !== 'auto') {
    fortLevel =
      cfg.wallStyleOverride === 'open'
        ? 0
        : cfg.wallStyleOverride === 'palisade'
        ? 1
        : cfg.wallStyleOverride === 'stone'
        ? 2
        : 3;
  }

  // 2. Inspect Exact Local WorldCell Neighbors, Elevation Contours, Hydrology & TradeNetwork Bearings
  const cells = world.cells || [];
  let homeCell =
    burg.cellIndex !== undefined && cells[burg.cellIndex] ? cells[burg.cellIndex] : undefined;
  if ((!homeCell || Math.hypot(homeCell.x - burg.x, homeCell.y - burg.y) > 16) && cells.length > 0) {
    let bestC = cells[0];
    let bestD = Infinity;
    for (const c of cells) {
      const d = Math.hypot(c.x - burg.x, c.y - burg.y);
      if (d < bestD) {
        bestD = d;
        bestC = c;
      }
    }
    homeCell = bestD < 45 ? bestC : undefined;
  }

  const homeCounty = burg.countyId ? (world.counties || []).find((c) => c.id === burg.countyId) : undefined;
  const countyDevelopment = Math.round(homeCounty?.development ?? dev);
  const seaLevel = world.settings?.terrainSim?.seaLevel ?? 0.28;
  const homeElev = homeCell?.elevation ?? 0.36;
  const biomeName = homeCell?.biome || 'Temperate Forest';
  const homeTemp = homeCell?.temperature ?? 0.5;
  const homeMoist = homeCell?.moisture ?? 0.5;
  const { palette, climateLabel } = deriveClimateAndBiomePalette(burg, biomeName, homeTemp, homeMoist);

  let oceanVecX = 0;
  let oceanVecY = 0;
  let oceanWeight = 0;
  let inlandSeaVecX = 0;
  let inlandSeaVecY = 0;
  let inlandSeaWeight = 0;
  let lakeVecX = 0;
  let lakeVecY = 0;
  let lakeWeight = 0;
  let riverVecX = 0;
  let riverVecY = 0;
  let riverWeight = 0;
  let downstreamVecX = 0;
  let downstreamVecY = 0;
  let downstreamWeight = 0;
  let gradX = 0;
  let gradY = 0;

  // Slope gradient reads a smooth local window (~42 world units) around the settlement
  const slopeNeighbors = homeCell
    ? cells.filter((c) => c.index !== homeCell.index && Math.hypot(c.x - homeCell.x, c.y - homeCell.y) <= 44)
    : [];

  for (const nc of slopeNeighbors) {
    const dx = nc.x - (homeCell?.x ?? burg.x);
    const dy = nc.y - (homeCell?.y ?? burg.y);
    const d = Math.max(1, Math.hypot(dx, dy));
    const invD = 1 / d;
    const dElev = nc.elevation - homeElev;
    gradX += (dx / d) * dElev * invD * 28;
    gradY += (dy / d) * dElev * invD * 28;
  }

  // Water body detection inspects immediate 1-ring Voronoi neighbors (full weight)
  // AND 2-ring nearby water cells (<= 48u, half weight) so any city on OR near a coast,
  // sea, lake, or river clearly displays that water body in its true compass direction.
  const meshNeighborsIdx: number[] | undefined =
    homeCell && world.mesh?.r_neighbors?.[homeCell.index]
      ? (world.mesh.r_neighbors[homeCell.index] as number[])
      : undefined;
  const ring1Indices = new Set<number>(meshNeighborsIdx || []);
  const immediateWaterNeighbors = homeCell
    ? meshNeighborsIdx
      ? meshNeighborsIdx.map((idx) => cells[idx]).filter(Boolean)
      : cells.filter((c) => c.index !== homeCell.index && Math.hypot(c.x - homeCell.x, c.y - homeCell.y) <= 26)
    : [];

  // 2nd-ring neighbors for cities situated slightly inland from a nearby shore or lake
  const ring2Neighbors: typeof immediateWaterNeighbors = [];
  if (homeCell) {
    const ring2Idx = new Set<number>();
    if (meshNeighborsIdx && world.mesh?.r_neighbors) {
      for (const n1 of meshNeighborsIdx) {
        const n2List = world.mesh.r_neighbors[n1] as number[] | undefined;
        if (!n2List) continue;
        for (const n2 of n2List) {
          if (n2 !== homeCell.index && !ring1Indices.has(n2)) ring2Idx.add(n2);
        }
      }
      for (const idx of ring2Idx) {
        const c = cells[idx];
        if (c && Math.hypot(c.x - homeCell.x, c.y - homeCell.y) <= 52) {
          ring2Neighbors.push(c);
        }
      }
    } else {
      for (const c of cells) {
        if (c.index === homeCell.index) continue;
        const d = Math.hypot(c.x - homeCell.x, c.y - homeCell.y);
        if (d > 26 && d <= 48) ring2Neighbors.push(c);
      }
    }
  }

  const accumulateWaterCell = (nc: WorldState['cells'][number], ringScale: number) => {
    const dx = nc.x - (homeCell?.x ?? burg.x);
    const dy = nc.y - (homeCell?.y ?? burg.y);
    const d = Math.max(1, Math.hypot(dx, dy));
    const invD = (1 / d) * ringScale;

    if (nc.isEndorheicSea) {
      inlandSeaVecX += (dx / d) * invD;
      inlandSeaVecY += (dy / d) * invD;
      inlandSeaWeight += invD;
    } else if (nc.isLake) {
      lakeVecX += (dx / d) * invD;
      lakeVecY += (dy / d) * invD;
      lakeWeight += invD;
    } else if (nc.isOcean || (!nc.isLake && !nc.isEndorheicSea && nc.elevation < seaLevel)) {
      oceanVecX += (dx / d) * invD;
      oceanVecY += (dy / d) * invD;
      oceanWeight += invD;
    }
  };

  for (const nc of immediateWaterNeighbors) {
    accumulateWaterCell(nc, 1.0);
  }
  for (const nc of ring2Neighbors) {
    accumulateWaterCell(nc, 0.55);
  }

  // If the burg itself is explicitly marked coastal/port/estuary but 1-2 ring scan missed water,
  // locate the closest water cell within 96 world units so the shoreline orientation is always real.
  const isMaritimeFlagged = Boolean(
    homeCell?.isCoast ||
      burg.type === 'Trade Port' ||
      burg.type === 'Fishing Port' ||
      burg.settlementSite === 'Estuary Harbor'
  );
  if (isMaritimeFlagged && oceanWeight === 0 && inlandSeaWeight === 0 && lakeWeight === 0 && homeCell) {
    let closestWater: WorldState['cells'][number] | undefined;
    let bestWaterD = 96;
    for (const c of cells) {
      if (c.isOcean || c.isEndorheicSea || c.isLake || c.elevation < seaLevel) {
        const d = Math.hypot(c.x - homeCell.x, c.y - homeCell.y);
        if (d < bestWaterD) {
          bestWaterD = d;
          closestWater = c;
        }
      }
    }
    if (closestWater) {
      accumulateWaterCell(closestWater, 0.85);
    } else if (burg.type === 'Trade Port' || burg.type === 'Fishing Port' || burg.settlementSite === 'Estuary Harbor') {
      oceanVecX = Math.cos(Math.PI * 0.72);
      oceanVecY = Math.sin(Math.PI * 0.72);
      oceanWeight = 0.04;
    }
  }

  // Check homeCell river flag, nearby custom rivers, world rivers, and immediate river neighbors
  let customRiverAngle: number | null = null;
  let nearCustomRiver = false;
  let matchedRiverName: string | undefined;
  let bestCustomRiverDist = 34;
  for (const cr of world.customRivers || []) {
    const pts = cr.points || [];
    for (let i = 0; i < pts.length - 1; i++) {
      const d = distPointToSegment({ x: burg.x, y: burg.y }, pts[i], pts[i + 1]);
      if (d < bestCustomRiverDist) {
        bestCustomRiverDist = d;
        nearCustomRiver = true;
        matchedRiverName = cr.name;
        customRiverAngle = Math.atan2(pts[i + 1].y - pts[i].y, pts[i + 1].x - pts[i].x);
      }
    }
  }
  for (const wr of world.rivers || []) {
    const pts = wr.points || [];
    for (let i = 0; i < pts.length - 1; i++) {
      const p0: Point2D = { x: pts[i][0], y: pts[i][1] };
      const p1: Point2D = { x: pts[i + 1][0], y: pts[i + 1][1] };
      const d = distPointToSegment({ x: burg.x, y: burg.y }, p0, p1);
      if (d < bestCustomRiverDist) {
        bestCustomRiverDist = d;
        nearCustomRiver = true;
        matchedRiverName = wr.name || matchedRiverName;
        customRiverAngle = Math.atan2(p1.y - p0.y, p1.x - p0.x);
      }
    }
  }

  const neighborRiverCells = immediateWaterNeighbors.filter((nc) => Boolean(nc.isRiver));
  const nearNeighborRiver = neighborRiverCells.some(
    (nc) => Math.hypot(nc.x - (homeCell?.x ?? burg.x), nc.y - (homeCell?.y ?? burg.y)) <= 28
  );
  const siteImpliesRiver = /river|estuary|ford|bridge|confluence/i.test(
    `${burg.settlementSite || ''} ${burg.type || ''}`
  );
  const hasRiverSignal = Boolean(
    homeCell?.isRiver ||
      nearCustomRiver ||
      nearNeighborRiver ||
      siteImpliesRiver
  );

  if (hasRiverSignal) {
    for (const nc of [...immediateWaterNeighbors, ...ring2Neighbors]) {
      if (!nc.isRiver) continue;
      const dx = nc.x - (homeCell?.x ?? burg.x);
      const dy = nc.y - (homeCell?.y ?? burg.y);
      const d = Math.max(1, Math.hypot(dx, dy));
      const invD = 1 / d;
      riverVecX += dx / d;
      riverVecY += dy / d;
      riverWeight += 1;
      const flowSign = nc.elevation <= homeElev ? 1 : -1;
      downstreamVecX += (dx / d) * flowSign * invD;
      downstreamVecY += (dy / d) * flowSign * invD;
      downstreamWeight += invD;
    }
  }

  const gradMag = Math.hypot(gradX, gradY);
  const slopeAngle = gradMag > 0.004 ? Math.atan2(gradY, gradX) : -Math.PI * 0.35 + prng.next() * 0.4;
  const slopeDownhillAngle = slopeAngle + Math.PI;
  const slopeGradePct = Math.max(
    1,
    Math.min(34, Math.round(gradMag * 125 + (homeCell?.reliefType === 'mountain' ? 9 : homeCell?.reliefType === 'hill' ? 4 : 0)))
  );
  const slopeAspectLabel = slopeGradePct <= 2 ? 'Flat' : `${angleToCompass(slopeAngle)} ↑`;
  const elevationMeters = Math.max(
    4,
    Math.round(
      Math.max(0.01, homeElev - seaLevel) * 2400 +
        (homeCell?.reliefType === 'mountain' ? 220 : homeCell?.reliefType === 'hill' ? 75 : 10)
    )
  );
  const reliefLabel =
    elevationMeters >= 850
      ? 'Alpine Bastion'
      : elevationMeters >= 450
      ? 'Highland Ridge'
      : elevationMeters >= 180
      ? 'Rolling Foothills'
      : homeCell?.isCoast
      ? 'Coastal Terrace'
      : 'Lowland Basin';

  const isMaritimeSettlement =
    burg.type === 'Trade Port' ||
    burg.type === 'Fishing Port' ||
    burg.settlementSite === 'Estuary Harbor';

  const hasOceanCoast = oceanWeight > 0;
  const hasInlandSea = !hasOceanCoast && inlandSeaWeight > 0;
  const hasLakeFront = !hasOceanCoast && !hasInlandSea && lakeWeight > 0;
  const hasCoastalWater = hasOceanCoast || hasInlandSea || hasLakeFront;

  const waterAngle =
    oceanWeight > 0
      ? Math.atan2(oceanVecY, oceanVecX)
      : inlandSeaWeight > 0
      ? Math.atan2(inlandSeaVecY, inlandSeaVecX)
      : lakeWeight > 0
      ? Math.atan2(lakeVecY, lakeVecX)
      : Math.PI * 0.68 + (prng.next() - 0.5) * 0.5;

  const hasRiver = hasRiverSignal;
  const waterKind: CityWaterKind =
    (hasOceanCoast || hasInlandSea) && hasRiver
      ? 'estuary'
      : hasOceanCoast
      ? 'coast'
      : hasInlandSea
      ? 'inland_sea'
      : hasLakeFront
      ? 'lake'
      : hasRiver
      ? 'river'
      : 'inland';
  const waterFeatureLabel =
    waterKind === 'estuary'
      ? hasInlandSea
        ? 'Inland Sea Estuary'
        : 'Estuary Harbor'
      : waterKind === 'coast'
      ? 'Coastal Bay'
      : waterKind === 'inland_sea'
      ? 'Inland Sea Shore'
      : waterKind === 'lake'
      ? hasRiver
        ? 'Lakeshore & River'
        : 'Freshwater Lakeshore'
      : waterKind === 'river'
      ? 'Riverfront'
      : 'Inland';

  const biomeLow = biomeName.toLowerCase();
  const isAridBiome = /desert|savanna|arid|scrub|steppe|badland/.test(biomeLow);
  const isMarshBiome = /marsh|swamp|wetland|bog|fen|mangrove/.test(biomeLow);
  const isHighlandSite =
    elevationMeters >= 440 || homeCell?.reliefType === 'mountain' || (homeCell?.reliefType === 'hill' && elevationMeters >= 260);
  const isSylvanBiome = /forest|taiga|rainforest|woodland|jungle/.test(biomeLow);
  const isColdBiome = /tundra|glacial|ice|snow|boreal|taiga/.test(biomeLow);

  const geographicArchetype =
    waterKind === 'estuary'
      ? blueprint.tierNum >= 3
        ? 'Estuary Metropolis'
        : 'Estuary Port'
      : waterKind === 'coast' || waterKind === 'inland_sea'
      ? isHighlandSite
        ? 'Sea-Cliff Harbor'
        : 'Coastal Harbor'
      : waterKind === 'lake'
      ? 'Lakeshore Town'
      : waterKind === 'river'
      ? isAridBiome
        ? 'River Oasis'
        : isHighlandSite
        ? 'Gorge Crossing'
        : 'River Crossing'
      : isHighlandSite
      ? elevationMeters >= 720
        ? 'Alpine Bastion'
        : 'Highland Citadel'
      : isAridBiome
      ? 'Desert Oasis'
      : isMarshBiome
      ? 'Marshland Causeway'
      : isColdBiome
      ? 'Northern Timberhold'
      : isSylvanBiome
      ? 'Sylvan Burgh'
      : 'Heartland Market';

  const nearestWorldWater =
    waterKind === 'estuary'
      ? findNearestWaterBodyForBurg(world, burg, ['bay', 'strait', 'river', 'sea', 'ocean'])
      : waterKind === 'coast'
      ? findNearestWaterBodyForBurg(world, burg, ['bay', 'strait', 'sea', 'ocean'])
      : waterKind === 'inland_sea'
      ? findNearestWaterBodyForBurg(world, burg, ['sea', 'lake'])
      : waterKind === 'lake'
      ? findNearestWaterBodyForBurg(world, burg, ['lake'])
      : waterKind === 'river'
      ? findNearestWaterBodyForBurg(world, burg, ['river'])
      : null;

  const waterCulture =
    burg.culture || world.realms.find((r) => r.id === burg.stateId)?.culture;
  const waterSeed = `${world.settings.seed}_${burg.id}_${waterKind}_water`;
  const waterBodyName: string | undefined =
    waterKind === 'estuary'
      ? matchedRiverName
        ? `${matchedRiverName} Estuary`
        : nearestWorldWater?.kind === 'river'
        ? `${nearestWorldWater.name} Estuary`
        : nearestWorldWater?.name || generateWaterBodyName('bay', waterCulture, waterSeed)
      : waterKind === 'coast'
      ? nearestWorldWater?.name || generateWaterBodyName('bay', waterCulture, waterSeed)
      : waterKind === 'inland_sea'
      ? nearestWorldWater?.name || generateWaterBodyName('sea', waterCulture, waterSeed)
      : waterKind === 'lake'
      ? nearestWorldWater?.name || generateWaterBodyName('lake', waterCulture, waterSeed)
      : waterKind === 'river'
      ? matchedRiverName || nearestWorldWater?.name || generateWaterBodyName('river', waterCulture, waterSeed)
      : undefined;

  const riverAngle =
    customRiverAngle !== null
      ? customRiverAngle
      : waterKind === 'estuary'
      ? waterAngle - Math.PI * 0.14
      : downstreamWeight > 0 && Math.hypot(downstreamVecX, downstreamVecY) > 0.001
      ? Math.atan2(downstreamVecY, downstreamVecX)
      : riverWeight > 0
      ? Math.atan2(riverVecY, riverVecX)
      : hasCoastalWater
      ? waterAngle + Math.PI * 0.42
      : slopeDownhillAngle + Math.PI * 0.18;
  const riverFlowAngle = riverAngle;

  // Incoming & outgoing world trade route bearings (both overland and maritime)
  const tradeCorridors: CityTradeCorridor[] = [];
  for (const r of world.tradeNetwork?.routes || []) {
    if (r.fromBurgId !== burg.id && r.toBurgId !== burg.id) continue;
    const pts = r.pathPoints || [];
    if (pts.length < 2) continue;
    const isFrom = r.fromBurgId === burg.id;
    const pSelf = isFrom ? pts[0] : pts[pts.length - 1];
    const pNext = isFrom ? pts[Math.min(2, pts.length - 1)] : pts[Math.max(0, pts.length - 3)];
    const ang = Math.atan2(pNext.y - pSelf.y, pNext.x - pSelf.x);
    const destName = isFrom ? r.toBurgName : r.fromBurgName;
    tradeCorridors.push({
      id: r.id,
      angle: ang,
      label: `to ${destName}`,
      destinationName: destName,
      kind: r.type,
      isMaritime: Boolean(r.isMaritime),
      primaryGood: r.primaryGood || burg.tradeGood || 'Timber',
      trafficVolume: r.trafficVolume ?? 0.4,
    });
  }

  // Ensure at least 3 well-separated overland road bearings (>= 0.58 rad apart) away from ocean/lake shore
  const roadBearings: Array<{ angle: number; label: string }> = [];
  const overlandCorridors = tradeCorridors
    .filter((b) => !b.isMaritime)
    .sort((a, b) => (b.trafficVolume ?? 0) - (a.trafficVolume ?? 0));

  for (const b of overlandCorridors) {
    if (roadBearings.length >= 5) break;
    const tooCloseIdx = roadBearings.findIndex(
      (rb) => Math.abs(Math.atan2(Math.sin(b.angle - rb.angle), Math.cos(b.angle - rb.angle))) < 0.58
    );
    if (tooCloseIdx >= 0) {
      // Combine destination labels cleanly when two trade routes leave via the same gate/corridor
      const existing = roadBearings[tooCloseIdx];
      if (!existing.label.includes(b.destinationName)) {
        existing.label = `${existing.label} & ${b.destinationName}`;
      }
      continue;
    }
    roadBearings.push({ angle: b.angle, label: b.label });
  }

  let candidateCount = 0;
  while (roadBearings.length < 3 && candidateCount < 16) {
    candidateCount++;
    const cand = (candidateCount * 2.1 + prng.next() * 0.5) % (Math.PI * 2);
    const diffFromWater = Math.abs(Math.atan2(Math.sin(cand - waterAngle), Math.cos(cand - waterAngle)));
    if (hasCoastalWater && diffFromWater < 0.85) continue;
    const tooClose = roadBearings.some(
      (rb) => Math.abs(Math.atan2(Math.sin(cand - rb.angle), Math.cos(cand - rb.angle))) < 0.65
    );
    if (!tooClose) {
      const fallbackLabel = roadBearings.length === 0 ? 'Old Highway' : 'Parish Road';
      roadBearings.push({
        angle: cand,
        label: fallbackLabel,
      });
      tradeCorridors.push({
        id: `local_corridor_${candidateCount}`,
        angle: cand,
        label: fallbackLabel,
        destinationName: fallbackLabel,
        kind: 'Parish Road',
        isMaritime: false,
        primaryGood: burg.tradeGood || 'Grain',
        trafficVolume: 0.25,
      });
    }
  }

  // 3. Generate Spiral Voronoi Town Topology (scaled by settlement tier, population & county development density)
  const sizeMult =
    blueprint.tierNum >= 4
      ? 1.24
      : blueprint.tierNum === 3
      ? 1.08
      : blueprint.tierNum === 2
      ? 0.92
      : 0.78;
  const popBonus = Math.min(0.22, Math.log10(Math.max(400, pop)) * 0.045);
  const rawDensityFactor = Math.max(
    0.55,
    Math.min(1.4, 0.62 + (dev / 100) * 0.42 + (countyDevelopment / 100) * 0.32 + ((homeCell?.populationDensity ?? 24) / 160) * 0.2)
  );
  const densityFactor = Math.max(0.45, Math.min(1.55, rawDensityFactor * densityScale));
  const urbanDensityLabel =
    densityFactor >= 1.18
      ? 'Dense Metropolis'
      : densityFactor >= 0.96
      ? 'Thriving Burgh'
      : densityFactor >= 0.78
      ? 'Settled Town'
      : 'Sparse Frontier';
  // Mountain & highland bastions are more compact & terraced; lowland ports spread along quays
  const geoCoreMult = isHighlandSite ? 0.88 : isMarshBiome ? 0.92 : 1.0;
  const parishRadius = Math.round((235 * sizeMult + popBonus * 140) * (isHighlandSite ? 0.94 : 1.0));
  const coreRadius = Math.round(parishRadius * (fortLevel > 0 ? 0.72 : 0.64) * geoCoreMult);
  const seedCount = Math.round((138 + blueprint.tierNum * 28 + Math.min(45, pop / 450)) * (0.85 + densityFactor * 0.18));

  const mesh = buildSpiralCityMesh(width, height, seedCount, prng);

  // Compute exact distance from center to canvas boundary along waterAngle so any nearby
  // ocean, bay, sea, or lake ALWAYS occupies a bold, unmistakable portion of the viewport.
  const cosW = Math.cos(waterAngle);
  const sinW = Math.sin(waterAngle);
  const txEdge = Math.abs(cosW) > 1e-4 ? (cosW > 0 ? (width - center.x) / cosW : -center.x / cosW) : 9999;
  const tyEdge = Math.abs(sinW) > 1e-4 ? (sinW > 0 ? (height - center.y) / sinW : -center.y / sinW) : 9999;
  const distToCanvasEdge = Math.min(txEdge, tyEdge);
  const shoreDist = Math.max(
    112,
    Math.min(coreRadius * 0.68, distToCanvasEdge * 0.56)
  );

  // Identify coastal ocean / sea / lake basin regions
  const waterRegions = new Set<number>();
  if (hasCoastalWater) {
    const covePhase = prng.next() * Math.PI * 2;
    for (let r = 0; r < mesh.numRegions; r++) {
      const dx = mesh.r_x[r] - center.x;
      const dy = mesh.r_y[r] - center.y;
      const proj = dx * cosW + dy * sinW;
      const perp = -dx * sinW + dy * cosW;
      // Natural harbor cove curvature (gently wraps around the town front)
      const coveCurve =
        waterKind === 'lake'
          ? (perp * perp) * 0.00028
          : Math.sin(perp * 0.013 + covePhase) * 20 - Math.cos(perp * 0.006) * 14;
      if (proj > shoreDist + coveCurve) {
        waterRegions.add(r);
      }
    }
  }

  // Trace smooth waterfront polygon if coastal, guaranteeing unmistakable visual area (>= 14% of canvas)
  let waterPolygon: Point2D[] = [];
  if (hasCoastalWater && waterRegions.size > 0) {
    const { loops } = traceMergedGroupLoops(mesh, (r) => waterRegions.has(r), width, height, 1);
    if (loops.length > 0) {
      waterPolygon = loops.sort((a, b) => polygonArea(b) - polygonArea(a))[0];
    }
  }
  const minVisibleWaterArea = width * height * 0.13;
  if (hasCoastalWater && (waterPolygon.length < 3 || polygonArea(waterPolygon) < minVisibleWaterArea)) {
    // Organic scalloped shoreline polygon guaranteed to frame the water body clearly
    const nx = cosW;
    const ny = sinW;
    const tx = -ny;
    const ty = nx;
    const baseD = Math.min(shoreDist, distToCanvasEdge * 0.52);
    const shorePts: Point2D[] = [];
    const segs = 14;
    for (let i = 0; i <= segs; i++) {
      const u = (i / segs - 0.5) * 2;
      const along = u * 920;
      const curve =
        waterKind === 'lake'
          ? Math.abs(u) * 55
          : Math.sin(u * Math.PI * 1.8) * 22 + Math.cos(u * Math.PI * 0.9) * 16;
      const dShore = baseD + curve;
      shorePts.push({
        x: center.x + nx * dShore + tx * along,
        y: center.y + ny * dShore + ty * along,
      });
    }
    shorePts.push(
      { x: center.x + nx * 1050 + tx * 950, y: center.y + ny * 1050 + ty * 950 },
      { x: center.x + nx * 1050 - tx * 950, y: center.y + ny * 1050 - ty * 950 }
    );
    waterPolygon = clipPolyToRect(shorePts, width, height);
  }

  // Build river ribbon if river exists (scaled by flux + settlement tier; flares organically at estuaries)
  const riverPolygons: Point2D[][] = [];
  let riverCenterline: Point2D[] = [];
  const fluxBonus = Math.min(16, Math.round((homeCell?.riverFlow ?? 2) * 3.2));
  const riverW = (24 + fluxBonus + (blueprint.tierNum >= 3 ? 6 : 0)) * riverWidthScale;
  if (hasRiver) {
    const perp = riverAngle + Math.PI * 0.5;
    const offsetDist = hasCoastalWater ? coreRadius * 0.22 : coreRadius * 0.34;
    const anchor = {
      x: center.x + Math.cos(perp) * offsetDist,
      y: center.y + Math.sin(perp) * offsetDist,
    };
    const steps = 18;
    const spine: Point2D[] = [];
    for (let i = 0; i <= steps; i++) {
      const s = (i / steps - 0.5) * 1220;
      const bend = Math.sin((i / steps) * Math.PI * 2.15) * 36 * organicity;
      spine.push({
        x: anchor.x + Math.cos(riverAngle) * s + Math.cos(perp) * bend,
        y: anchor.y + Math.sin(riverAngle) * s + Math.sin(perp) * bend,
      });
    }
    riverCenterline = spine;
    const leftBank: Point2D[] = [];
    const rightBank: Point2D[] = [];
    for (let i = 0; i < spine.length; i++) {
      const prev = spine[Math.max(0, i - 1)];
      const next = spine[Math.min(spine.length - 1, i + 1)];
      const tang = Math.atan2(next.y - prev.y, next.x - prev.x);
      // Estuary mouths flare wider as the river enters coastal waters
      const flare =
        waterKind === 'estuary'
          ? 0.95 + Math.pow(i / Math.max(1, spine.length - 1), 1.6) * 0.85
          : 1.0 + Math.sin((i / Math.max(1, spine.length - 1)) * Math.PI) * 0.14;
      const halfW = riverW * 0.5 * flare;
      const nX = -Math.sin(tang) * halfW;
      const nY = Math.cos(tang) * halfW;
      leftBank.push({ x: spine[i].x + nX, y: spine[i].y + nY });
      rightBank.push({ x: spine[i].x - nX, y: spine[i].y - nY });
    }
    riverPolygons.push([...leftBank, ...rightBank.reverse()]);
  }

  // Compute guaranteed interior label point on the open water body (for cartographic clarity)
  let waterLabelPoint: Point2D | undefined;
  if (hasCoastalWater && waterPolygon.length >= 3) {
    const labelDist = shoreDist + Math.max(46, (distToCanvasEdge - shoreDist) * 0.52);
    const candidate = {
      x: Math.max(105, Math.min(width - 105, center.x + cosW * labelDist)),
      y: Math.max(54, Math.min(height - 58, center.y + sinW * labelDist)),
    };
    waterLabelPoint = pointInPolygon(candidate, waterPolygon)
      ? candidate
      : polygonCentroid(waterPolygon);
  } else if (hasRiver && riverCenterline.length >= 6) {
    const midPt = riverCenterline[Math.floor(riverCenterline.length * 0.68)];
    waterLabelPoint = {
      x: Math.max(95, Math.min(width - 95, midPt.x)),
      y: Math.max(48, Math.min(height - 48, midPt.y)),
    };
  }

  // Automatic Waterfront Piers & Protective Harbor Breakwater Mole for coastal/lake/river towns
  const waterfrontPiers: Point2D[][] = [];
  let harborBreakwater: Point2D[] | undefined;
  if (hasCoastalWater && waterPolygon.length >= 3) {
    const pierCount = Math.max(2, Math.min(5, 2 + harborLevel + (isMaritimeSettlement ? 1 : 0)));
    const tx = -sinW;
    const ty = cosW;
    for (let p = 0; p < pierCount; p++) {
      const along = (p - (pierCount - 1) * 0.5) * 26;
      const pLen = 20 + harborLevel * 7 + (p % 2 === 0 ? 6 : 0);
      // Ray-march from inland outward along waterAngle until hitting waterPolygon edge
      let shoreHit: Point2D | undefined;
      for (let d = Math.max(40, shoreDist - 60); d <= shoreDist + 70; d += 6) {
        const probe = {
          x: center.x + cosW * d + tx * along,
          y: center.y + sinW * d + ty * along,
        };
        if (pointInPolygon(probe, waterPolygon)) {
          shoreHit = probe;
          break;
        }
      }
      if (shoreHit) {
        waterfrontPiers.push(
          makeRect(
            shoreHit.x + cosW * (pLen * 0.45),
            shoreHit.y + sinW * (pLen * 0.45),
            pLen,
            harborLevel >= 2 ? 5.2 : 3.8,
            waterAngle
          )
        );
      }
    }
    // Harbor breakwater stone mole curving out to shelter coastal & estuary bays
    if (waterKind === 'coast' || waterKind === 'estuary' || waterKind === 'inland_sea') {
      const moleSide = prng.next() < 0.5 ? 1 : -1;
      const moleStartDist = shoreDist - 4;
      const basePt = {
        x: center.x + cosW * moleStartDist + tx * (moleSide * 78),
        y: center.y + sinW * moleStartDist + ty * (moleSide * 78),
      };
      const elbowPt = {
        x: basePt.x + cosW * 54 - tx * (moleSide * 10),
        y: basePt.y + sinW * 54 - ty * (moleSide * 10),
      };
      const tipPt = {
        x: elbowPt.x + cosW * 12 - tx * (moleSide * 56),
        y: elbowPt.y + sinW * 12 - ty * (moleSide * 56),
      };
      if (
        elbowPt.x > 22 &&
        elbowPt.x < width - 22 &&
        elbowPt.y > 22 &&
        elbowPt.y < height - 22 &&
        tipPt.x > 22 &&
        tipPt.x < width - 22 &&
        tipPt.y > 22 &&
        tipPt.y < height - 22
      ) {
        harborBreakwater = [basePt, elbowPt, tipPt];
      }
    }
  } else if (hasRiver && riverCenterline.length >= 8) {
    // Riverfront wharves / timber landings on the town-facing riverbank
    for (const frac of [0.38, 0.56]) {
      const idx = Math.floor(riverCenterline.length * frac);
      const rPt = riverCenterline[idx];
      const nextPt = riverCenterline[Math.min(riverCenterline.length - 1, idx + 1)];
      const tang = Math.atan2(nextPt.y - rPt.y, nextPt.x - rPt.x);
      const nx = -Math.sin(tang);
      const ny = Math.cos(tang);
      const toCenterSign =
        (center.x - rPt.x) * nx + (center.y - rPt.y) * ny >= 0 ? 1 : -1;
      const bankX = rPt.x + nx * toCenterSign * (riverW * 0.44);
      const bankY = rPt.y + ny * toCenterSign * (riverW * 0.44);
      waterfrontPiers.push(
        makeRect(
          bankX - nx * toCenterSign * 5,
          bankY - ny * toCenterSign * 5,
          12,
          4.0,
          tang + Math.PI * 0.5
        )
      );
    }
  }

  // Classify spiral Voronoi cells into Urban Core, Suburbs, and Rural Farmland
  const urbanCoreSet = new Set<number>();
  const suburbSet = new Set<number>();
  const citadelCandidateIds: number[] = [];

  for (let r = 0; r < mesh.numRegions; r++) {
    if (mesh.r_is_boundary[r] || waterRegions.has(r)) continue;
    const rx = mesh.r_x[r];
    const ry = mesh.r_y[r];
    const d = Math.hypot(rx - center.x, ry - center.y);
    const poly = mesh.r_polygon[r];
    if (poly.length < 3) continue;

    // Slight organic distortion along trade arteries so cities swell toward highways
    let arteryBoost = 0;
    const cellAng = Math.atan2(ry - center.y, rx - center.x);
    for (const rb of roadBearings) {
      const diff = Math.abs(Math.atan2(Math.sin(cellAng - rb.angle), Math.cos(cellAng - rb.angle)));
      if (diff < 0.35) arteryBoost = Math.max(arteryBoost, (0.35 - diff) * 90);
    }

    if (d <= coreRadius + arteryBoost * 0.45) {
      urbanCoreSet.add(r);
      if (d > coreRadius * 0.28 && d < coreRadius * 0.72) {
        citadelCandidateIds.push(r);
      }
    } else if (d <= coreRadius + 55 + arteryBoost * 0.85) {
      suburbSet.add(r);
    }
  }

  // Pick Citadel Ward regions on highest ground away from shoreline
  const citadelSet = new Set<number>();
  const highBiasAngle = gradMag > 0.004 ? slopeAngle : waterAngle + Math.PI;
  let citadelCenter: Point2D = {
    x: center.x + Math.cos(highBiasAngle) * coreRadius * 0.42,
    y: center.y + Math.sin(highBiasAngle) * coreRadius * 0.42,
  };
  const safeCitCandidates = citadelCandidateIds.filter((r) => {
    const pt = { x: mesh.r_x[r], y: mesh.r_y[r] };
    if (hasCoastalWater && waterPolygon.length >= 3 && pointInPolygon(pt, waterPolygon)) return false;
    return true;
  });
  if (safeCitCandidates.length > 0) {
    const bestCit = [...safeCitCandidates].sort((a, b) => {
      const scoreA =
        (mesh.r_x[a] - center.x) * Math.cos(highBiasAngle) +
        (mesh.r_y[a] - center.y) * Math.sin(highBiasAngle);
      const scoreB =
        (mesh.r_x[b] - center.x) * Math.cos(highBiasAngle) +
        (mesh.r_y[b] - center.y) * Math.sin(highBiasAngle);
      return scoreB - scoreA;
    })[0];
    citadelSet.add(bestCit);
    for (const nb of mesh.r_neighbors[bestCit]) {
      if (urbanCoreSet.has(nb) && !waterRegions.has(nb) && citadelSet.size < (citadelLevel >= 2 ? 3 : 2)) {
        citadelSet.add(nb);
      }
    }
    citadelCenter = { x: mesh.r_x[bestCit], y: mesh.r_y[bestCit] };
  }

  // Build topographic elevation contour bands aligned to world slope vector & citadel knoll
  // Highland/mountain strongholds receive extra terraced scarp rings for crisp vertical drama.
  const contours: CityContourBand[] = [];
  const contourTiers = isHighlandSite
    ? [
        { offsetPx: 165, rx: 355, ry: 280, elevDelta: -Math.max(24, Math.round(slopeGradePct * 2.8)), isUpland: false },
        { offsetPx: 85, rx: 285, ry: 225, elevDelta: -Math.max(10, Math.round(slopeGradePct * 1.4)), isUpland: false },
        { offsetPx: 15, rx: 225, ry: 175, elevDelta: 0, isUpland: true },
        { offsetPx: -45, rx: 165, ry: 132, elevDelta: Math.max(24, Math.round(slopeGradePct * 3.0)), isUpland: true },
        { offsetPx: -95, rx: 112, ry: 88, elevDelta: Math.max(48, Math.round(slopeGradePct * 4.8)), isUpland: true },
        { offsetPx: -130, rx: 66, ry: 52, elevDelta: Math.max(76, Math.round(slopeGradePct * 6.4)), isUpland: true },
      ]
    : [
        { offsetPx: 140, rx: 320, ry: 255, elevDelta: -Math.max(12, Math.round(slopeGradePct * 2.1)), isUpland: false },
        { offsetPx: 45, rx: 245, ry: 190, elevDelta: 0, isUpland: false },
        { offsetPx: -65, rx: 165, ry: 132, elevDelta: Math.max(18, Math.round(slopeGradePct * 2.6)), isUpland: true },
        { offsetPx: -120, rx: 92, ry: 74, elevDelta: Math.max(38, Math.round(slopeGradePct * 4.5)), isUpland: true },
      ];
  const ux = Math.cos(slopeAngle);
  const uy = Math.sin(slopeAngle);
  contourTiers.forEach((tier, idx) => {
    const cx = (idx >= 2 ? (citadelCenter.x + center.x) * 0.5 : center.x) - ux * tier.offsetPx;
    const cy = (idx >= 2 ? (citadelCenter.y + center.y) * 0.5 : center.y) - uy * tier.offsetPx;
    const pts: Point2D[] = [];
    const segs = 28;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const wobble = 1 + Math.sin(a * 3 + idx * 1.3) * 0.08 + Math.cos(a * 5 - idx) * 0.04;
      const lx = Math.cos(a) * tier.rx * wobble;
      const ly = Math.sin(a) * tier.ry * wobble;
      pts.push({
        x: Math.max(12, Math.min(width - 12, cx + lx * ux - ly * uy)),
        y: Math.max(12, Math.min(height - 12, cy + lx * uy + ly * ux)),
      });
    }
    const elevM = Math.max(2, elevationMeters + tier.elevDelta);
    contours.push({
      elevationM: elevM,
      label: `${elevM}m`,
      polygon: pts,
      isUpland: tier.isUpland,
    });
  });

  let citadelWardLoop: Point2D[] = [];
  if (citadelLevel > 0 && citadelSet.size > 0) {
    const { loops } = traceMergedGroupLoops(mesh, (r) => citadelSet.has(r), width, height, 0);
    if (loops.length > 0) {
      citadelWardLoop = loops.sort((a, b) => polygonArea(b) - polygonArea(a))[0];
    }
  }

  // 4. Market Plaza Geometry (scales directly with Market / Guildhall level)
  const plazaRadius = 24 + marketLevel * 12 + (blueprint.tierNum >= 3 ? 6 : 0);
  const marketPlaza = makeRegularPoly(
    center.x,
    center.y,
    plazaRadius,
    marketLevel >= 2 ? 6 : 4,
    0.22 + prng.next() * 0.35
  );

  // 5. Trace Unified Curtain Wall Boundary via traceMergedGroupLoops
  const wallSegments: CityWallSegment[] = [];
  const bastions: CityBastionTower[] = [];
  const gatehouses: CityGatehouse[] = [];
  let moatLoop: Point2D[] = [];
  let wallLoops: Point2D[][] = [];
  let urbanPerimeterLoops: Point2D[][] = [];

  if (urbanCoreSet.size > 0) {
    const coreGroup = new Set<number>(urbanCoreSet);
    const { loops } = traceMergedGroupLoops(mesh, (r) => coreGroup.has(r), width, height, 0);
    urbanPerimeterLoops = loops.filter((l) => l.length >= 4);
  }

  if (fortLevel >= 1 && urbanPerimeterLoops.length > 0) {
    wallLoops = urbanPerimeterLoops;

    // Subdivide wall segments + apply War Devastation breaches
    const tier: 1 | 2 | 3 = fortLevel >= 3 ? 3 : fortLevel === 2 ? 2 : 1;
    const breachChance =
      (fortDilapidated ? 0.22 : 0) + Math.max(0, (devastation - 12) / 140);

    for (let li = 0; li < wallLoops.length; li++) {
      const loop = wallLoops[li];
      for (let i = 0; i < loop.length; i++) {
        const a = loop[i];
        const b = loop[(i + 1) % loop.length];
        const len = dist(a, b);
        if (len < 4) continue;
        const isBreached = breachChance > 0 && prng.next() < breachChance;

        wallSegments.push({
          id: `wall_${li}_${i}`,
          a,
          b,
          isOuter: false,
          isBreached,
          tier,
        });

        // Towers / Bastions at wall vertices
        if (i % (tier >= 2 ? 2 : 3) === 0) {
          const ang = Math.atan2(a.y - center.y, a.x - center.x);
          bastions.push({
            id: `bastion_${li}_${i}`,
            x: a.x,
            y: a.y,
            angle: ang,
            kind: tier === 3 ? 'star' : tier === 2 ? 'round' : 'timber',
            radius: tier === 3 ? 11 : tier === 2 ? 7.5 : 4.5,
            isBreached: isBreached && prng.next() < 0.6,
          });
        }
      }

      // Level 3: Double concentric outer rampart + water/dry moat
      if (tier === 3) {
        const outerLoop = loop.map((p) => {
          const ang = Math.atan2(p.y - center.y, p.x - center.x);
          return {
            x: p.x + Math.cos(ang) * 20,
            y: p.y + Math.sin(ang) * 20,
          };
        });
        moatLoop = loop.map((p) => {
          const ang = Math.atan2(p.y - center.y, p.x - center.x);
          return {
            x: p.x + Math.cos(ang) * 33,
            y: p.y + Math.sin(ang) * 33,
          };
        });
        for (let i = 0; i < outerLoop.length; i++) {
          const a = outerLoop[i];
          const b = outerLoop[(i + 1) % outerLoop.length];
          const isBreached = breachChance > 0 && prng.next() < breachChance * 0.7;
          wallSegments.push({
            id: `outer_wall_${li}_${i}`,
            a,
            b,
            isOuter: true,
            isBreached,
            tier: 3,
          });
        }
      }
    }
  }

  // 6. Arterial Trade Roads, Bridges, Ring Lanes & Non-Overlapping Voronoi-Edge Streets
  const roads: CityRoadSegment[] = [];
  const bridges: CityBridge[] = [];
  const usedStreetNames = new Set<string>();
  const allocStreetName = (
    kind: CityRoadSegment['kind'],
    seedKey: string,
    districtHint?: string
  ): string => {
    for (let attempt = 0; attempt < 10; attempt++) {
      const candidate = generateCityStreetName(
        burg.culture,
        kind,
        `${burg.id}_${seedKey}_${attempt}`,
        districtHint
      );
      const low = candidate.toLowerCase();
      if (!usedStreetNames.has(low)) {
        usedStreetNames.add(low);
        return candidate;
      }
    }
    const fallback = generateCityStreetName(burg.culture, kind, `${burg.id}_${seedKey}_fb`, districtHint);
    return fallback;
  };

  interface PlacedRoadSeg {
    a: Point2D;
    b: Point2D;
    width: number;
    kind: CityRoadSegment['kind'];
    tier: number;
    id: string;
  }
  const placedSegs: PlacedRoadSeg[] = [];

  const registerPolylineSegs = (
    id: string,
    pts: Point2D[],
    width: number,
    kind: CityRoadSegment['kind'],
    tier: number
  ) => {
    for (let i = 0; i < pts.length - 1; i++) {
      if (dist(pts[i], pts[i + 1]) < 1.5) continue;
      placedSegs.push({ a: pts[i], b: pts[i + 1], width, kind, tier, id });
    }
  };

  const crossesRiver = (a: Point2D, b: Point2D): boolean => {
    if (!hasRiver) return false;
    const mid = { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 };
    if (
      riverPolygons.some(
        (rp) =>
          rp.length >= 3 &&
          (pointInPolygon(a, rp) || pointInPolygon(b, rp) || pointInPolygon(mid, rp))
      )
    ) {
      return true;
    }
    for (let j = 0; j < riverCenterline.length - 1; j++) {
      if (segmentIntersect(a, b, riverCenterline[j], riverCenterline[j + 1])) return true;
    }
    return false;
  };

  const isInCoastalWater = (pt: Point2D): boolean =>
    Boolean(hasCoastalWater && waterPolygon.length >= 3 && pointInPolygon(pt, waterPolygon));

  const tryAcceptCleanSubSegment = (
    sa: Point2D,
    sb: Point2D,
    segWidth: number,
    kind: CityRoadSegment['kind'],
    id: string,
    wallClearance: number,
    _tier: number,
    allowShoreTouches = false
  ): { a: Point2D; b: Point2D } | null => {
    const len = dist(sa, sb);
    const minLen = id.startsWith('market_ring') ? 5.5 : 8;
    if (len < minLen) return null;
    const mid = { x: (sa.x + sb.x) * 0.5, y: (sa.y + sb.y) * 0.5 };
    if (
      sa.x < 18 || sa.x > width - 18 || sa.y < 18 || sa.y > height - 18 ||
      sb.x < 18 || sb.x > width - 18 || sb.y < 18 || sb.y > height - 18
    ) {
      return null;
    }
    if (crossesRiver(sa, sb)) return null;
    if (!allowShoreTouches && (isInCoastalWater(sa) || isInCoastalWater(sb) || isInCoastalWater(mid))) {
      return null;
    }
    if (
      marketPlaza.length >= 3 &&
      id !== 'market_ring' &&
      !id.startsWith('market_ring_') &&
      (pointInPolygon(mid, marketPlaza) ||
        (pointInPolygon(sa, marketPlaza) && pointInPolygon(sb, marketPlaza)))
    ) {
      return null;
    }
    if (
      kind !== 'artery' &&
      id !== 'citadel_way' &&
      !id.startsWith('citadel_way_') &&
      citadelWardLoop.length >= 3 &&
      (pointInPolygon(mid, citadelWardLoop) ||
        (pointInPolygon(sa, citadelWardLoop) && pointInPolygon(sb, citadelWardLoop)))
    ) {
      return null;
    }
    if (wallClearance > 0 && fortLevel >= 1) {
      const isPomerium = id.startsWith('pomerium_');
      for (const ws of wallSegments) {
        if (ws.isOuter) continue;
        if (segmentIntersect(sa, sb, ws.a, ws.b)) return null;
        const dMid = distPointToSegment(mid, ws.a, ws.b);
        const dA = distPointToSegment(sa, ws.a, ws.b);
        const dB = distPointToSegment(sb, ws.a, ws.b);
        if (isPomerium) {
          if (segmentDistance(sa, sb, ws.a, ws.b) < wallClearance) return null;
        } else {
          // Interior Voronoi spokes may meet a wall boundary vertex cleanly at an angle,
          // but must not parallel-hug walls or crowd both ends against the curtain wall.
          if (dMid < wallClearance * 0.72) return null;
          if (dA < wallClearance && dB < wallClearance) return null;
          if ((dA < 2.5 || dB < 2.5) && segmentAngleDiff(sa, sb, ws.a, ws.b) < 0.42) return null;
        }
      }
    }

    for (const s of placedSegs) {
      const aTouchesEnd = dist(sa, s.a) <= 3.0 || dist(sa, s.b) <= 3.0;
      const bTouchesEnd = dist(sb, s.a) <= 3.0 || dist(sb, s.b) <= 3.0;
      const aOnSeg = aTouchesEnd || distPointToSegment(sa, s.a, s.b) <= 1.8;
      const bOnSeg = bTouchesEnd || distPointToSegment(sb, s.a, s.b) <= 1.8;

      if (aOnSeg && bOnSeg) return null; // Duplicate / collinear overlap

      const hit = segmentParamIntersect(sa, sb, s.a, s.b);
      if (hit && hit.t > 0.04 && hit.t < 0.96 && hit.u > 0.04 && hit.u < 0.96) {
        return null; // Unsplit mid-segment crossing
      }

      const requiredGap = (segWidth + s.width) * 0.5 + (kind === 'canal' ? 4.5 : 2.6);
      if (!aOnSeg && !bOnSeg) {
        if (segmentDistance(sa, sb, s.a, s.b) < requiredGap) {
          return null;
        }
      } else {
        // Shares a single vertex or T-junction with segment `s`: forbid acute fan slivers
        const angDiff = segmentAngleDiff(sa, sb, s.a, s.b);
        if (angDiff < 0.44) {
          return null;
        }
        const freePt = aOnSeg ? sb : sa;
        const freeClearance = Math.max((segWidth + s.width) * 0.5 + 1.0, requiredGap * 0.65);
        if (distPointToSegment(freePt, s.a, s.b) < freeClearance && angDiff < 0.78) {
          return null;
        }
      }
    }

    return { a: sa, b: sb };
  };

  // Split a candidate segment against higher-tier linear infrastructure (arteries, market ring, citadel way, quays, pomerium)
  // so crossing streets snap cleanly to T-junctions instead of overlapping mid-span.
  const addCleanSegment = (
    rawA: Point2D,
    rawB: Point2D,
    segWidth: number,
    kind: CityRoadSegment['kind'],
    id: string,
    wallClearance: number,
    tier: number,
    allowShoreTouches = false,
    districtHint?: string
  ): boolean => {
    const splits: Array<{ t: number; pt: Point2D }> = [
      { t: 0, pt: rawA },
      { t: 1, pt: rawB },
    ];
    for (const s of placedSegs) {
      if (s.tier > 5) continue;
      const hit = segmentParamIntersect(rawA, rawB, s.a, s.b);
      if (!hit) continue;
      if (hit.t > 0.03 && hit.t < 0.97) {
        if (segmentAngleDiff(rawA, rawB, s.a, s.b) < 0.44) {
          // Shallow crossing against a major highway — reject rather than create a sliver
          return false;
        }
        splits.push({ t: hit.t, pt: hit.point });
      }
    }
    splits.sort((p, q) => p.t - q.t);

    // Collapse nearly coincident split vertices
    const cleanPts: Point2D[] = [];
    for (const sp of splits) {
      const prev = cleanPts[cleanPts.length - 1];
      if (!prev || dist(prev, sp.pt) >= 2.0) {
        cleanPts.push(sp.pt);
      }
    }

    let addedAny = false;
    for (let i = 0; i < cleanPts.length - 1; i++) {
      const accepted = tryAcceptCleanSubSegment(
        cleanPts[i],
        cleanPts[i + 1],
        segWidth,
        kind,
        cleanPts.length > 2 ? `${id}_s${i}` : id,
        wallClearance,
        tier,
        allowShoreTouches
      );
      if (!accepted) continue;
      const segId = cleanPts.length > 2 ? `${id}_s${i}` : id;
      placedSegs.push({
        a: accepted.a,
        b: accepted.b,
        width: segWidth,
        kind,
        tier,
        id: segId,
      });
      roads.push({
        id: segId,
        name: kind === 'street' || kind === 'quayside' || kind === 'canal'
          ? allocStreetName(kind, segId, districtHint)
          : undefined,
        points: [accepted.a, accepted.b],
        width: segWidth,
        kind,
        isCanal: kind === 'canal',
      });
      addedAny = true;
    }
    return addedAny;
  };

  // Tier 1: Arterial Highways radiating from Central Market Plaza
  for (let idx = 0; idx < roadBearings.length; idx++) {
    const rb = roadBearings[idx];
    const startDist = plazaRadius * 1.04;
    const endDist = 560;
    const pts: Point2D[] = [];
    const segs = 14;
    const wobbleSign = idx % 2 === 0 ? 1 : -1;
    const wobbleAmp = (6.5 + prng.next() * 5.0) * organicity;
    for (let s = 0; s <= segs; s++) {
      const r = startDist + ((endDist - startDist) * s) / segs;
      const bend =
        s === 0 ? 0 : Math.sin((s / segs) * Math.PI * 1.25) * wobbleAmp * wobbleSign;
      const px = center.x + Math.cos(rb.angle) * r - Math.sin(rb.angle) * bend;
      const py = center.y + Math.sin(rb.angle) * r + Math.cos(rb.angle) * bend;
      const candidate = { x: px, y: py };

      if (hasCoastalWater && waterPolygon.length >= 3 && pointInPolygon(candidate, waterPolygon)) {
        const prev = pts[pts.length - 1];
        if (prev) {
          for (let j = 0; j < waterPolygon.length; j++) {
            const hit = segmentIntersect(
              prev,
              candidate,
              waterPolygon[j],
              waterPolygon[(j + 1) % waterPolygon.length]
            );
            if (hit) {
              pts.push(hit);
              break;
            }
          }
        }
        break;
      }

      // Guard against curved arteries crossing or drifting within 18px of an already-placed Tier 1 artery
      const prevPt = pts[pts.length - 1];
      const fallbackStraight = {
        x: center.x + Math.cos(rb.angle) * r,
        y: center.y + Math.sin(rb.angle) * r,
      };
      const candidateBad = placedSegs.some(
        (ps) =>
          ps.tier === 1 &&
          (distPointToSegment(candidate, ps.a, ps.b) < 18 ||
            (prevPt ? Boolean(segmentIntersect(prevPt, candidate, ps.a, ps.b)) : false))
      );
      if (candidateBad) {
        const straightBad = placedSegs.some(
          (ps) =>
            ps.tier === 1 &&
            (distPointToSegment(fallbackStraight, ps.a, ps.b) < 16 ||
              (prevPt ? Boolean(segmentIntersect(prevPt, fallbackStraight, ps.a, ps.b)) : false))
        );
        if (straightBad) {
          if (pts.length <= 1) pts.length = 0;
          break;
        }
        pts.push(fallbackStraight);
        continue;
      }
      pts.push(candidate);
    }
    if (pts.length >= 2) {
      const w = idx < 2 ? 9.0 : 7.2;
      const arteryHints = ['market', 'citadel', 'artisan', undefined, 'temple'] as const;
      const rName = allocStreetName('artery', `artery_${idx}`, arteryHints[idx % arteryHints.length]);
      roads.push({
        id: `artery_${idx}`,
        name: rName,
        points: pts,
        width: w,
        kind: 'artery',
        destinationLabel: rb.label,
      });
      registerPolylineSegs(`artery_${idx}`, pts, w, 'artery', 1);

      // Place Gatehouse at intersection of road and primary curtain wall
      if (fortLevel >= 1 && wallLoops.length > 0) {
        const mainLoop = wallLoops[0];
        let placed = false;
        for (let i = 0; i < pts.length - 1 && !placed; i++) {
          for (let j = 0; j < mainLoop.length && !placed; j++) {
            const hit = segmentIntersect(
              pts[i],
              pts[i + 1],
              mainLoop[j],
              mainLoop[(j + 1) % mainLoop.length]
            );
            if (hit) {
              placed = true;
              const tier: 1 | 2 | 3 = fortLevel >= 3 ? 3 : fortLevel === 2 ? 2 : 1;
              gatehouses.push({
                id: `gate_${idx}`,
                name: generateCityGateName(burg.culture, rb.label, rb.angle, `${burg.id}_gate_${idx}`),
                x: hit.x,
                y: hit.y,
                angle: rb.angle,
                tier,
                label: rb.label,
                isBreached: devastation >= 55 && idx === 0,
              });
            }
          }
        }
      }

      // Place at most ONE deduplicated Bridge per artery crossing the river centerline
      if (hasRiver && riverCenterline.length >= 2) {
        let bridgedThisArtery = false;
        for (let i = 0; i < pts.length - 1 && !bridgedThisArtery; i++) {
          for (let j = 0; j < riverCenterline.length - 1 && !bridgedThisArtery; j++) {
            const hit = segmentIntersect(pts[i], pts[i + 1], riverCenterline[j], riverCenterline[j + 1]);
            if (!hit) continue;
            if (isInCoastalWater(hit)) continue;
            const tooCloseBridge = bridges.some((b) => dist(b.center, hit) < 46);
            if (tooCloseBridge) continue;
            const rTang = Math.atan2(
              riverCenterline[j + 1].y - riverCenterline[j].y,
              riverCenterline[j + 1].x - riverCenterline[j].x
            );
            const bIdx = bridges.length;
            bridges.push({
              id: `bridge_${idx}`,
              name: generateCityBridgeName(burg.culture, waterFeatureLabel, bIdx, burg.id),
              center: hit,
              angle: rTang + Math.PI * 0.5,
              width: 11,
              length: riverW + 11,
            });
            bridgedThisArtery = true;
          }
        }
      }
    }
  }

  // Tier 2: Market Plaza Perimeter Ring Road (dry segments split cleanly at arteries)
  if (marketPlaza.length >= 3) {
    const ring = insetPolygon(marketPlaza, 1.14);
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      if (isInCoastalWater(a) || isInCoastalWater(b) || crossesRiver(a, b)) continue;
      if (
        citadelWardLoop.length >= 3 &&
        (pointInPolygon(a, citadelWardLoop) || pointInPolygon(b, citadelWardLoop))
      ) {
        continue;
      }
      addCleanSegment(a, b, 5.2, 'street', `market_ring_${i}`, fortLevel >= 1 ? 4.5 : 0, 2, false, 'market');
    }
  }

  // Tier 3: Citadel Processional Way (split cleanly against arteries/market ring if crossing)
  if (citadelLevel > 0 && dist(citadelCenter, center) > plazaRadius + 16) {
    const angToMarket = Math.atan2(center.y - citadelCenter.y, center.x - citadelCenter.x);
    const citStart = {
      x: citadelCenter.x + Math.cos(angToMarket) * 18,
      y: citadelCenter.y + Math.sin(angToMarket) * 18,
    };
    const citEnd = {
      x: center.x - Math.cos(angToMarket) * (plazaRadius * 1.14),
      y: center.y - Math.sin(angToMarket) * (plazaRadius * 1.14),
    };
    const midCit = { x: (citStart.x + citEnd.x) * 0.5, y: (citStart.y + citEnd.y) * 0.5 };
    const crowdsArtery = placedSegs.some(
      (s) => s.tier === 1 && distPointToSegment(midCit, s.a, s.b) < 14
    );
    if (!crowdsArtery && !crossesRiver(citStart, citEnd) && !isInCoastalWater(citStart) && !isInCoastalWater(citEnd)) {
      addCleanSegment(citStart, citEnd, 5.2, 'street', 'citadel_way', 0, 3, false, 'citadel');
    }
  }

  // Tier 4: Waterfront Quayside Promenades (Voronoi shoreline edges)
  const voronoiCandidates: Array<{
    s: number;
    a: Point2D;
    b: Point2D;
    isShoreQuay: boolean;
    bothCore: boolean;
  }> = [];

  for (let s = 0; s < mesh.numSides; s++) {
    const h = mesh.halfedges[s];
    if (h < 0 || s >= h) continue;
    const r1 = mesh.s_start_r[s];
    const r2 = mesh.s_end_r[s];
    if (mesh.r_is_boundary[r1] || mesh.r_is_boundary[r2]) continue;

    const r1Core = urbanCoreSet.has(r1);
    const r2Core = urbanCoreSet.has(r2);
    const r1Sub = suburbSet.has(r1);
    const r2Sub = suburbSet.has(r2);
    const isShoreQuay =
      hasCoastalWater && ((r1Core && waterRegions.has(r2)) || (r2Core && waterRegions.has(r1)));

    if (!isShoreQuay && waterRegions.has(r1)) continue;
    if (!isShoreQuay && waterRegions.has(r2)) continue;

    const bothCore = r1Core && r2Core;
    const coreToSub = (r1Core && r2Sub) || (r2Core && r1Sub);
    const bothSub = r1Sub && r2Sub;

    if (!isShoreQuay && !bothCore && !(coreToSub && fortLevel === 0) && !bothSub) continue;
    if (bothCore && prng.next() < 0.16) continue;
    if (bothSub && prng.next() < 0.58) continue;

    const t1 = mesh.s_left_t[s];
    const t2 = mesh.s_left_t[h];
    const a = { x: mesh.t_x[t1], y: mesh.t_y[t1] };
    const b = { x: mesh.t_x[t2], y: mesh.t_y[t2] };
    const edgeLen = dist(a, b);
    if (edgeLen < 8 || edgeLen > 92) continue;

    voronoiCandidates.push({ s, a, b, isShoreQuay, bothCore });
  }

  for (const vc of voronoiCandidates) {
    if (!vc.isShoreQuay) continue;
    addCleanSegment(vc.a, vc.b, 5.2, 'quayside', `quay_${vc.s}`, 0, 4, true, 'harbor');
  }

  // Tier 5: Inner Curtain Wall Pomerium Lane (perimeter street cleanly inside walls, split at arteries)
  if (fortLevel >= 1 && wallLoops.length > 0) {
    const mainLoop = wallLoops[0];
    const insetPts: Point2D[] = [];
    for (let i = 0; i < mainLoop.length; i++) {
      const p = mainLoop[i];
      const ang = Math.atan2(p.y - center.y, p.x - center.x);
      const cand = {
        x: p.x - Math.cos(ang) * 9.5,
        y: p.y - Math.sin(ang) * 9.5,
      };
      const prev = insetPts[insetPts.length - 1];
      if (!prev || dist(prev, cand) >= 9) {
        insetPts.push(cand);
      }
    }
    if (insetPts.length >= 3) {
      for (let i = 0; i < insetPts.length; i++) {
        const a = insetPts[i];
        const b = insetPts[(i + 1) % insetPts.length];
        if (dist(a, b) < 8 || dist(a, b) > 95) continue;
        addCleanSegment(a, b, 4.0, 'lane', `pomerium_${i}`, 4.5, 5, false);
      }
    }
  }

  // Tier 5B: Mill-Race Canal Cut (placed before Voronoi streets so blocks & lanes wrap cleanly around the hydraulic channel)
  if (
    hasRiver &&
    riverCenterline.length >= 10 &&
    (blueprint.tierNum >= 3 || industryLevel >= 1 || harborLevel >= 2)
  ) {
    const cStart = riverCenterline[Math.floor(riverCenterline.length * 0.32)];
    const cEnd = riverCenterline[Math.floor(riverCenterline.length * 0.64)];
    const rTang = Math.atan2(cEnd.y - cStart.y, cEnd.x - cStart.x);
    const defaultSide =
      Math.cos(rTang + Math.PI * 0.5) * (center.x - cStart.x) +
        Math.sin(rTang + Math.PI * 0.5) * (center.y - cStart.y) >=
      0
        ? -1
        : 1;
    const canalOff = riverW * 0.5 + 28;
    for (const sideSign of [defaultSide, -defaultSide]) {
      const outNx = Math.cos(rTang + Math.PI * 0.5) * sideSign;
      const outNy = Math.sin(rTang + Math.PI * 0.5) * sideSign;
      const p1 = { x: cStart.x + outNx * (riverW * 0.45), y: cStart.y + outNy * (riverW * 0.45) };
      const p2 = { x: cStart.x + Math.cos(rTang) * 22 + outNx * canalOff, y: cStart.y + Math.sin(rTang) * 22 + outNy * canalOff };
      const p3 = { x: cEnd.x - Math.cos(rTang) * 22 + outNx * canalOff, y: cEnd.y - Math.sin(rTang) * 22 + outNy * canalOff };
      const p4 = { x: cEnd.x + outNx * (riverW * 0.45), y: cEnd.y + outNy * (riverW * 0.45) };
      const canalPts = [p1, p2, p3, p4];
      const canalSegs: Array<[Point2D, Point2D]> = [
        [p1, p2],
        [p2, p3],
        [p3, p4],
      ];
      const canalClear =
        canalPts.every(
          (pt) =>
            pt.x > 26 &&
            pt.x < width - 26 &&
            pt.y > 26 &&
            pt.y < height - 26 &&
            !isInCoastalWater(pt) &&
            !(citadelWardLoop.length >= 3 && pointInPolygon(pt, citadelWardLoop)) &&
            !(marketPlaza.length >= 3 && pointInPolygon(pt, marketPlaza))
        ) &&
        canalSegs.every(([ca, cb]) =>
          placedSegs.every(
            (s) =>
              !segmentIntersect(ca, cb, s.a, s.b) &&
              segmentDistance(ca, cb, s.a, s.b) >= (s.width + 6) * 0.5 + 3.5
          )
        );
      if (canalClear) {
        const cName = allocStreetName('canal', 'mill_canal', 'artisan');
        roads.push({
          id: 'canal_millrace',
          name: cName,
          points: canalPts,
          width: 5.8,
          kind: 'canal',
          isCanal: true,
        });
        registerPolylineSegs('canal_millrace', canalPts, 5.8, 'canal', 5);
        break;
      }
    }
  }

  // Tier 6: Non-Overlapping Voronoi Ward Streets & Suburb Lanes
  for (const vc of voronoiCandidates) {
    if (vc.isShoreQuay) continue;
    const mid = { x: (vc.a.x + vc.b.x) * 0.5, y: (vc.a.y + vc.b.y) * 0.5 };
    if (dist(mid, center) < plazaRadius * 1.08) continue;
    addCleanSegment(
      vc.a,
      vc.b,
      vc.bothCore ? 4.2 : 3.4,
      vc.bothCore ? 'street' : 'lane',
      `st_${vc.s}`,
      fortLevel >= 1 ? 6.2 : 0,
      6,
      false
    );
  }

  // 7. Outer Farmland Quilted Strips, Orchard Rows, Hedges & Biome-Matched Woodland Clusters
  const fields: CityFieldStrip[] = [];
  const treeClusters: Array<{ x: number; y: number; r: number }> = [];
  const orchardTrees: Array<{ x: number; y: number; r: number }> = [];
  const fieldColors = palette.fieldColors;
  const woodlandChance = biomeName.includes('Forest') || biomeName.includes('Taiga') || biomeName.includes('Rainforest')
    ? 0.28
    : biomeName.includes('Desert') || biomeName.includes('Glacial')
    ? 0.08
    : 0.19;

  for (let r = 0; r < mesh.numRegions; r++) {
    if (mesh.r_is_boundary[r] || waterRegions.has(r) || urbanCoreSet.has(r) || suburbSet.has(r)) {
      continue;
    }
    const poly = mesh.r_polygon[r];
    if (poly.length < 3 || polygonArea(poly) < 350) continue;

    // Split farmland cell into 2–3 agricultural strips or woods
    if (prng.next() < woodlandChance) {
      const c = polygonCentroid(poly);
      const trees = 4 + prng.range(0, 4);
      for (let t = 0; t < trees; t++) {
        const ang = prng.next() * Math.PI * 2;
        const rad = prng.next() * 24;
        const pt = { x: c.x + Math.cos(ang) * rad, y: c.y + Math.sin(ang) * rad };
        const inRiver = riverPolygons.some((rp) => rp.length >= 3 && pointInPolygon(pt, rp));
        if (!inRiver) {
          treeClusters.push({
            x: pt.x,
            y: pt.y,
            r: 4.5 + prng.next() * 5.2,
          });
        }
      }
      continue;
    }

    const shrunk = insetPolygon(poly, 0.93);
    const edgeAng = prng.next() * Math.PI;
    const c = polygonCentroid(shrunk);
    const p2 = { x: c.x + Math.cos(edgeAng) * 200, y: c.y + Math.sin(edgeAng) * 200 };
    const [fA, fB] = splitPolygonByLine(shrunk, c, p2);
    for (const [subIdx, sub] of [fA, fB].entries()) {
      if (sub.length >= 3 && polygonArea(sub) > 160) {
        const insetSub = insetPolygon(sub, 0.94);
        const fKind: CityFieldStrip['kind'] =
          prng.next() < 0.24 ? 'pasture' : prng.next() < 0.24 ? 'orchard' : 'crop';
        fields.push({
          id: `field_${r}_${subIdx}`,
          polygon: insetSub,
          fillColor: fieldColors[prng.range(0, fieldColors.length - 1)],
          furrowAngle: edgeAng,
          kind: fKind,
          districtId: 'dist_parish_rural',
        });
        if (fKind === 'orchard') {
          const fc = polygonCentroid(insetSub);
          const cos = Math.cos(edgeAng);
          const sin = Math.sin(edgeAng);
          for (let gx = -18; gx <= 18; gx += 12) {
            for (let gy = -12; gy <= 12; gy += 12) {
              const ox = fc.x + gx * cos - gy * sin;
              const oy = fc.y + gx * sin + gy * cos;
              if (pointInPolygon({ x: ox, y: oy }, insetSub)) {
                orchardTrees.push({ x: ox, y: oy, r: 2.8 });
              }
            }
          }
        }
      }
    }
  }

  // Merge user-painted custom woodland groves
  if (cfg.customGroves) {
    for (const cg of cfg.customGroves) {
      treeClusters.push({ x: cg.x, y: cg.y, r: cg.r });
    }
  }

  // Build custom public plazas / clearings
  const customPlazas: Point2D[][] = (cfg.customPlazas || []).map((cp, idx) =>
    makeRegularPoly(cp.x, cp.y, cp.r, 8, (idx * 0.31) % Math.PI)
  );

  // 8. Slot-Driven Architectural Landmarks & Buildable Empty Plots (placed first so urban blocks wrap around built landmarks)
  const slotFeatures: CitySlotFeature[] = [];
  const usedAngles: number[] = [];

  const pickDistinctAnchor = (preferredAngle: number, radiusDist: number): Point2D => {
    let ang = preferredAngle;
    for (let attempt = 0; attempt < 8; attempt++) {
      const clash = usedAngles.some(
        (ua) => Math.abs(Math.atan2(Math.sin(ang - ua), Math.cos(ang - ua))) < 0.48
      );
      if (!clash) break;
      ang += 0.55;
    }
    usedAngles.push(ang);
    return {
      x: center.x + Math.cos(ang) * radiusDist,
      y: center.y + Math.sin(ang) * radiusDist,
    };
  };

  blueprint.slots.forEach((slot, idx) => {
    const st = slotStates[slot.id] || { level: 0 };
    const lvl = st.level || 0;
    const isUnlocked = dev >= slot.unlockDev;
    const builtDef = lvl > 0 ? slot.levels.find((l) => l.level === lvl) : undefined;
    const role = inferSlotVisualRole(slot, builtDef?.name);
    const isDilapidated = Boolean(st.dilapidated) || (lvl > 0 && devastation >= 60 && idx % 2 === 0);

    let anchor: Point2D;
    const structures: CityBuildingFootprint[] = [];
    const courtyards: Point2D[][] = [];
    const piers: Point2D[][] = [];
    let boundsRadius = 24;

    if (role === 'fortification') {
      const gate = gatehouses[0];
      anchor = gate
        ? { x: gate.x, y: gate.y }
        : {
            x: center.x + Math.cos(waterAngle + Math.PI * 0.85) * (coreRadius * 0.92),
            y: center.y + Math.sin(waterAngle + Math.PI * 0.85) * (coreRadius * 0.92),
          };
      boundsRadius = 26;
      if (lvl > 0) {
        structures.push({
          id: `${slot.id}_barbican`,
          polygon: makeRect(anchor.x, anchor.y, 18 + lvl * 4, 14 + lvl * 2, gate?.angle ?? 0),
          roofColor: lvl >= 2 ? '#5d656f' : '#7b5b3e',
          wallColor: '#cfc5b2',
          isRuined: isDilapidated,
          isLandmark: true,
          center: anchor,
          wardKind: 'core',
        });
      }
    } else if (role === 'citadel') {
      anchor = { ...citadelCenter };
      boundsRadius = 32;
      if (lvl > 0) {
        courtyards.push(makeRegularPoly(anchor.x, anchor.y, 26 + lvl * 3, 6, 0.2));
        structures.push({
          id: `${slot.id}_keep`,
          polygon: makeRect(anchor.x, anchor.y, 20 + lvl * 4, 16 + lvl * 3, 0.35),
          roofColor: '#48525e',
          wallColor: '#dbd1bd',
          isRuined: isDilapidated,
          isLandmark: true,
          center: anchor,
          wardKind: 'citadel',
        });
        if (lvl >= 3) {
          // Corner turret flanks
          for (let t = 0; t < 4; t++) {
            const ta = 0.35 + (t * Math.PI) / 2;
            const tx = anchor.x + Math.cos(ta) * 18;
            const ty = anchor.y + Math.sin(ta) * 18;
            structures.push({
              id: `${slot.id}_turret_${t}`,
              polygon: makeRegularPoly(tx, ty, 5.5, 8),
              roofColor: '#3d4752',
              wallColor: '#e2d8c5',
              isRuined: isDilapidated,
              isLandmark: true,
              isCircular: true,
              center: { x: tx, y: ty },
              radius: 5.5,
              wardKind: 'citadel',
            });
          }
        }
      }
    } else if (role === 'market') {
      const mAng = roadBearings[0]?.angle ? roadBearings[0].angle + 0.45 : -0.7;
      anchor = pickDistinctAnchor(mAng, plazaRadius + 16);
      boundsRadius = 26;
      if (lvl > 0) {
        structures.push({
          id: `${slot.id}_guildhall`,
          polygon: makeRect(anchor.x, anchor.y, 26 + lvl * 4, 12 + lvl * 2, mAng + Math.PI * 0.5),
          roofColor: '#9c4c39',
          wallColor: '#ded1ba',
          isRuined: isDilapidated,
          isLandmark: true,
          center: anchor,
          wardKind: 'core',
        });
        if (lvl >= 2) {
          const wh = {
            x: anchor.x + Math.cos(mAng) * 14,
            y: anchor.y + Math.sin(mAng) * 14,
          };
          structures.push({
            id: `${slot.id}_warehouse`,
            polygon: makeRect(wh.x, wh.y, 18, 10, mAng),
            roofColor: '#7a523e',
            wallColor: '#cfc1aa',
            isRuined: isDilapidated,
            isLandmark: true,
            center: wh,
            wardKind: 'core',
          });
        }
      }
    } else if (role === 'temple') {
      const tAng = waterAngle + Math.PI + 0.42;
      anchor = pickDistinctAnchor(tAng, coreRadius * 0.46);
      boundsRadius = 28;
      if (lvl > 0) {
        courtyards.push(makeRegularPoly(anchor.x, anchor.y, 24 + lvl * 2, 4, 0.3));
        structures.push(
          ...buildCruciformTemple(
            anchor.x,
            anchor.y,
            16 + lvl * 3.5,
            tAng,
            '#4f6277',
            '#e3dac6',
            isDilapidated,
            slot.id
          )
        );
      }
    } else if (role === 'harbor') {
      if (hasCoastalWater) {
        const shoreDist = coreRadius * 0.72;
        const offset = (idx % 2 === 0 ? 1 : -1) * 32;
        anchor = {
          x: center.x + Math.cos(waterAngle) * shoreDist - Math.sin(waterAngle) * offset,
          y: center.y + Math.sin(waterAngle) * shoreDist + Math.cos(waterAngle) * offset,
        };
        boundsRadius = 28;
        const pierCount = lvl === 0 ? 0 : Math.min(4, lvl + 1);
        for (let p = 0; p < pierCount; p++) {
          const perpOff = (p - (pierCount - 1) * 0.5) * 13;
          const px = anchor.x - Math.sin(waterAngle) * perpOff;
          const py = anchor.y + Math.cos(waterAngle) * perpOff;
          const pierLen = 18 + lvl * 10;
          piers.push(
            makeRect(
              px + Math.cos(waterAngle) * (pierLen * 0.5),
              py + Math.sin(waterAngle) * (pierLen * 0.5),
              pierLen,
              lvl >= 2 ? 5.5 : 3.5,
              waterAngle
            )
          );
        }
        if (lvl > 0) {
          structures.push({
            id: `${slot.id}_quayhouse`,
            polygon: makeRect(anchor.x, anchor.y, 22, 11, waterAngle + Math.PI * 0.5),
            roofColor: lvl >= 2 ? '#596673' : '#7d5f44',
            wallColor: '#d7cab4',
            isRuined: isDilapidated,
            isLandmark: true,
            center: anchor,
            wardKind: 'harbor',
          });
        }
        if (lvl >= 3 || /(lighthouse|pharos|beacon)/.test(slot.id)) {
          const bx = anchor.x + Math.cos(waterAngle) * (18 + lvl * 8);
          const by = anchor.y + Math.sin(waterAngle) * (18 + lvl * 8);
          structures.push({
            id: `${slot.id}_beacon`,
            polygon: makeRegularPoly(bx, by, 7, 8),
            roofColor: '#d97706',
            wallColor: '#ebe2cf',
            isRuined: isDilapidated,
            isLandmark: true,
            isCircular: true,
            center: { x: bx, y: by },
            radius: 7,
            wardKind: 'harbor',
          });
        }
      } else if (hasRiver && riverCenterline.length > 4) {
        const rPt = riverCenterline[Math.floor(riverCenterline.length * 0.44)];
        const bankNormal = riverAngle + Math.PI * 0.5;
        anchor = {
          x: rPt.x - Math.cos(bankNormal) * (riverW * 0.6 + 8),
          y: rPt.y - Math.sin(bankNormal) * (riverW * 0.6 + 8),
        };
        boundsRadius = 24;
        const jettyCount = lvl === 0 ? 0 : Math.min(3, lvl);
        for (let p = 0; p < jettyCount; p++) {
          const alongOff = (p - (jettyCount - 1) * 0.5) * 14;
          const px = anchor.x + Math.cos(riverAngle) * alongOff;
          const py = anchor.y + Math.sin(riverAngle) * alongOff;
          const pierLen = 10 + lvl * 4;
          piers.push(
            makeRect(
              px + Math.cos(bankNormal) * (pierLen * 0.5),
              py + Math.sin(bankNormal) * (pierLen * 0.5),
              pierLen,
              3.5,
              bankNormal
            )
          );
        }
        if (lvl > 0) {
          structures.push({
            id: `${slot.id}_riverquay`,
            polygon: makeRect(anchor.x, anchor.y, 20, 10, riverAngle),
            roofColor: '#7d5f44',
            wallColor: '#d7cab4',
            isRuined: isDilapidated,
            isLandmark: true,
            center: anchor,
            wardKind: 'harbor',
          });
        }
      } else {
        // Truly inland settlement: render overland trade depot without waterfront piers
        anchor = pickDistinctAnchor(roadBearings[0]?.angle ? roadBearings[0].angle - 0.35 : 0.8, coreRadius * 0.58);
        boundsRadius = 24;
        if (lvl > 0) {
          structures.push({
            id: `${slot.id}_depot`,
            polygon: makeRect(anchor.x, anchor.y, 22, 11, roadBearings[0]?.angle ?? 0),
            roofColor: '#7d5f44',
            wallColor: '#d7cab4',
            isRuined: isDilapidated,
            isLandmark: true,
            center: anchor,
            wardKind: 'core',
          });
        }
      }
    } else if (role === 'industry') {
      if (hasRiver && riverCenterline.length > 5 && /(mill|water)/.test(slot.name.toLowerCase())) {
        const rPt = riverCenterline[Math.floor(riverCenterline.length * 0.62)];
        anchor = { x: rPt.x, y: rPt.y };
      } else {
        anchor = pickDistinctAnchor(riverAngle + 0.9, coreRadius * 0.68);
      }
      boundsRadius = 24;
      if (lvl > 0) {
        const isSilo = /(granary|mill|cistern|salt|smelter)/.test(slot.name.toLowerCase());
        if (isSilo && lvl >= 2) {
          for (let cIdx = 0; cIdx < 3; cIdx++) {
            const sx = anchor.x + (cIdx - 1) * 11;
            const sy = anchor.y + (cIdx % 2 === 0 ? -4 : 5);
            structures.push({
              id: `${slot.id}_silo_${cIdx}`,
              polygon: makeRegularPoly(sx, sy, 5.5, 10),
              roofColor: '#8d6c4d',
              wallColor: '#d7ccb8',
              isRuined: isDilapidated,
              isLandmark: true,
              isCircular: true,
              center: { x: sx, y: sy },
              radius: 5.5,
              wardKind: 'core',
            });
          }
        } else {
          structures.push({
            id: `${slot.id}_works`,
            polygon: makeRect(anchor.x, anchor.y, 20 + lvl * 3, 12 + lvl * 2, riverAngle),
            roofColor: '#725643',
            wallColor: '#cfc4af',
            isRuined: isDilapidated,
            isLandmark: true,
            center: anchor,
            wardKind: 'core',
          });
        }
      }
    } else if (role === 'garrison') {
      anchor = pickDistinctAnchor(waterAngle + Math.PI - 0.65, coreRadius * 0.64);
      boundsRadius = 26;
      if (lvl > 0) {
        courtyards.push(makeRect(anchor.x, anchor.y, 32, 24, 0.2));
        structures.push({
          id: `${slot.id}_barracks_n`,
          polygon: makeRect(anchor.x, anchor.y - 9, 24, 7, 0.2),
          roofColor: '#5e5552',
          wallColor: '#cfc3ae',
          isRuined: isDilapidated,
          isLandmark: true,
          center: { x: anchor.x, y: anchor.y - 9 },
          wardKind: 'core',
        });
        structures.push({
          id: `${slot.id}_barracks_s`,
          polygon: makeRect(anchor.x, anchor.y + 9, 24, 7, 0.2),
          roofColor: '#5e5552',
          wallColor: '#cfc3ae',
          isRuined: isDilapidated,
          isLandmark: true,
          center: { x: anchor.x, y: anchor.y + 9 },
          wardKind: 'core',
        });
      }
    } else {
      anchor = pickDistinctAnchor(-Math.PI * 0.35 + idx * 0.7, plazaRadius + 24);
      boundsRadius = 22;
      if (lvl > 0) {
        structures.push({
          id: `${slot.id}_hall`,
          polygon: makeRect(anchor.x, anchor.y, 20 + lvl * 3, 12 + lvl * 2, 0.15),
          roofColor: '#546478',
          wallColor: '#ded3bf',
          isRuined: isDilapidated,
          isLandmark: true,
          center: anchor,
          wardKind: 'core',
        });
      }
    }

    const plotPolygon = makeRegularPoly(anchor.x, anchor.y, boundsRadius * 0.85, 6, 0.25);

    slotFeatures.push({
      slotId: slot.id,
      slotIndex: slot.slotIndex,
      name: slot.name,
      builtName: builtDef ? builtDef.name : slot.name,
      role,
      level: lvl,
      maxLevel: slot.levels.length,
      isUnlocked,
      dilapidated: isDilapidated,
      center: anchor,
      boundsRadius,
      plotPolygon,
      structures,
      courtyards,
      piers,
    });
  });

  // 9. Twisted-Bisection Living Quarters & Dense Urban Buildings (strict setback + cell-based district partitioning)
  const houses: CityBuildingFootprint[] = [];
  const ruinRatio = Math.min(0.75, devastation / 118);
  const coreDropChance = Math.max(0.02, Math.min(0.14, 0.11 - densityFactor * 0.05));
  const suburbDropChance = Math.max(0.12, Math.min(0.42, 0.36 - densityFactor * 0.14));

  const harborFeature = slotFeatures.find((sf) => sf.role === 'harbor');
  const templeFeature = slotFeatures.find((sf) => sf.role === 'temple' && sf.level > 0);
  const marketFeature = slotFeatures.find((sf) => sf.role === 'market');
  const industryFeature = slotFeatures.find((sf) => sf.role === 'industry');

  const hasCitadelDistrict = citadelLevel > 0 || blueprint.tierNum >= 2;
  const hasNobleDistrict = citadelLevel > 0 || blueprint.tierNum >= 2;
  const hasCommonsDistrict = suburbSet.size > 0 || blueprint.tierNum >= 2;

  const artisanAng = waterAngle + Math.PI * 0.55;
  const burgherAng = waterAngle + Math.PI * 1.15;
  const subAng = (roadBearings[0]?.angle ?? -0.5) + 0.14;

  const districtSeedSpecs: Array<{
    id: string;
    kind: CityDistrictZone['kind'];
    name: string;
    anchor: Point2D;
    weightBias: number;
  }> = [
    {
      id: 'dist_market',
      kind: 'market',
      name: generateCityDistrictName(burg.culture, 'market', blueprint.tierNum, burg.id),
      anchor: marketFeature ? marketFeature.center : { x: center.x, y: center.y + plazaRadius * 0.65 },
      weightBias: 0.92,
    },
    ...(hasCitadelDistrict
      ? [
          {
            id: 'dist_citadel',
            kind: 'citadel' as const,
            name: generateCityDistrictName(burg.culture, 'citadel', blueprint.tierNum, burg.id),
            anchor: citadelCenter,
            weightBias: 0.9,
          },
        ]
      : []),
    ...(harborFeature
      ? [
          {
            id: 'dist_harbor',
            kind: 'harbor' as const,
            name: generateCityDistrictName(burg.culture, 'harbor', blueprint.tierNum, burg.id),
            anchor: {
              x: harborFeature.center.x - Math.cos(waterAngle) * 24,
              y: harborFeature.center.y - Math.sin(waterAngle) * 24,
            },
            weightBias: 0.88,
          },
        ]
      : []),
    ...(templeFeature
      ? [
          {
            id: 'dist_temple',
            kind: 'temple' as const,
            name: generateCityDistrictName(burg.culture, 'temple', blueprint.tierNum, burg.id),
            anchor: templeFeature.center,
            weightBias: 0.96,
          },
        ]
      : []),
    ...(hasNobleDistrict
      ? [
          {
            id: 'dist_noble_quarters',
            kind: 'noble_quarters' as const,
            name: generateCityDistrictName(burg.culture, 'noble_quarters', blueprint.tierNum, burg.id),
            anchor: {
              x: (center.x + citadelCenter.x) * 0.5,
              y: (center.y + citadelCenter.y) * 0.5,
            },
            weightBias: 0.94,
          },
        ]
      : []),
    {
      id: 'dist_living_quarters',
      kind: 'living_quarters',
      name: generateCityDistrictName(burg.culture, 'living_quarters', blueprint.tierNum, burg.id),
      anchor: {
        x: center.x + Math.cos(burgherAng) * (coreRadius * 0.52),
        y: center.y + Math.sin(burgherAng) * (coreRadius * 0.52),
      },
      weightBias: 0.86,
    },
    {
      id: 'dist_artisan',
      kind: 'artisan',
      name: generateCityDistrictName(burg.culture, 'artisan', blueprint.tierNum, burg.id),
      anchor: industryFeature
        ? industryFeature.center
        : {
            x: center.x + Math.cos(artisanAng) * (coreRadius * 0.56),
            y: center.y + Math.sin(artisanAng) * (coreRadius * 0.56),
          },
      weightBias: 0.92,
    },
  ];

  const assignCityCellDistricts = (): Map<number, string> => {
    const map = new Map<number, string>();
    const coreSeeds = districtSeedSpecs.filter((d) => d.kind !== 'citadel');
    for (const r of urbanCoreSet) {
      if (citadelSet.has(r) && hasCitadelDistrict) {
        map.set(r, 'dist_citadel');
        continue;
      }
      const rx = mesh.r_x[r];
      const ry = mesh.r_y[r];
      const pt = { x: rx, y: ry };
      if (dist(pt, center) <= plazaRadius + 38) {
        map.set(r, 'dist_market');
        continue;
      }
      let bestId = 'dist_living_quarters';
      let bestScore = Infinity;
      for (const spec of coreSeeds) {
        let score = dist(pt, spec.anchor) * spec.weightBias;
        if (spec.kind === 'market' && dist(pt, center) > plazaRadius + 75) {
          score *= 1.35;
        }
        if (spec.kind === 'noble_quarters' && dist(pt, citadelCenter) < coreRadius * 0.48) {
          score *= 0.78;
        }
        if (score < bestScore) {
          bestScore = score;
          bestId = spec.id;
        }
      }
      map.set(r, bestId);
    }
    for (const r of suburbSet) {
      if (hasCommonsDistrict) {
        map.set(r, 'dist_commons');
      } else {
        const pt = { x: mesh.r_x[r], y: mesh.r_y[r] };
        let bestId = 'dist_living_quarters';
        let bestScore = Infinity;
        for (const spec of coreSeeds) {
          const score = dist(pt, spec.anchor);
          if (score < bestScore) {
            bestScore = score;
            bestId = spec.id;
          }
        }
        map.set(r, bestId);
      }
    }
    return map;
  };

  const cellDistrictMap = assignCityCellDistricts();

  const nearestUrbanDistrictId = (pt: Point2D, wardKind: 'core' | 'suburb' | 'citadel'): string => {
    if (wardKind === 'citadel' && hasCitadelDistrict) return 'dist_citadel';
    if (wardKind === 'suburb' && hasCommonsDistrict) return 'dist_commons';
    let bestId = 'dist_living_quarters';
    let bestScore = Infinity;
    for (const spec of districtSeedSpecs) {
      const sc = dist(pt, spec.anchor) * spec.weightBias;
      if (sc < bestScore) {
        bestScore = sc;
        bestId = spec.id;
      }
    }
    return bestId;
  };

  const isInsideCustomPlaza = (pt: Point2D): boolean => {
    for (const cp of cfg.customPlazas || []) {
      if (Math.hypot(pt.x - cp.x, pt.y - cp.y) <= cp.r + 3) return true;
    }
    return false;
  };

  const builtLandmarkCourtyards: Point2D[][] = [];
  const builtLandmarkStructures: CityBuildingFootprint[] = [];
  for (const sf of slotFeatures) {
    if (sf.level <= 0) continue;
    for (const cy of sf.courtyards || []) {
      if (cy.length >= 3) builtLandmarkCourtyards.push(cy);
    }
    for (const st of sf.structures) {
      builtLandmarkStructures.push(st);
    }
  }

  const overlapsRoadOrHazard = (
    fp: Point2D[],
    hCenter: Point2D,
    wardKind: 'core' | 'suburb' | 'citadel'
  ): boolean => {
    const samplePts: Point2D[] = [hCenter, ...fp];
    for (let i = 0; i < fp.length; i++) {
      const a = fp[i];
      const b = fp[(i + 1) % fp.length];
      samplePts.push({ x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 });
    }
    for (const pt of samplePts) {
      if (marketPlaza.length >= 3 && (pointInPolygon(pt, marketPlaza) || minDistToPolyline(pt, marketPlaza, true) < 2.4)) {
        return true;
      }
      if (wardKind !== 'citadel' && citadelLevel > 0 && citadelWardLoop.length >= 3 && pointInPolygon(pt, citadelWardLoop)) {
        return true;
      }
      if (hasCoastalWater && waterPolygon.length >= 3 && pointInPolygon(pt, waterPolygon)) {
        return true;
      }
      if (riverPolygons.some((rp) => rp.length >= 3 && (pointInPolygon(pt, rp) || minDistToPolyline(pt, rp, true) < 2.2))) {
        return true;
      }
      if (isInsideCustomPlaza(pt)) return true;
      for (const cy of builtLandmarkCourtyards) {
        if (pointInPolygon(pt, cy)) return true;
      }
      for (const st of builtLandmarkStructures) {
        if (st.polygon.length >= 3 && (pointInPolygon(pt, st.polygon) || dist(pt, st.center) < 7)) {
          return true;
        }
      }
      for (const road of roads) {
        if (road.points.length < 2) continue;
        // Voronoi-edge streets (`st_*` and `lane`) are already cleared by the pixel block inset;
        // check tighter clearance so border blocks stay packed with townhouses. Canals get extra bank margin.
        const isVoronoiEdge = road.id.startsWith('st_') || (road.kind === 'lane' && !road.id.startsWith('pomerium_'));
        const clearance =
          road.kind === 'canal'
            ? road.width * 0.5 + 2.4
            : isVoronoiEdge
            ? road.width * 0.5 + 0.45
            : road.width * 0.5 + 1.1;
        if (minDistToPolyline(pt, road.points, false) < clearance) {
          return true;
        }
      }
      if (fortLevel >= 1) {
        for (const ws of wallSegments) {
          if (distPointToSegment(pt, ws.a, ws.b) < 3.4) return true;
        }
      }
    }
    return false;
  };

  const wardBlocks: CityWardBlock[] = [];

  const generateHousesInCell = (r: number, wardKind: 'core' | 'suburb' | 'citadel') => {
    const poly = mesh.r_polygon[r];
    if (poly.length < 3) return;
    const c = polygonCentroid(poly);
    if (marketPlaza.length >= 3 && pointInPolygon(c, marketPlaza)) return;
    if (hasCoastalWater && waterPolygon.length >= 3 && pointInPolygon(c, waterPolygon)) return;

    const setbackPx = wardKind === 'core' ? 3.2 : wardKind === 'citadel' ? 4.2 : 3.8;
    const blockPoly = insetConvexPolygon(poly, setbackPx);
    if (blockPoly.length < 3 || polygonArea(blockPoly) < 38) return;

    const blockCenter = polygonCentroid(blockPoly);
    const touchesRiver = riverPolygons.some((rp) => rp.length >= 3 && pointInPolygon(blockCenter, rp));
    if (!touchesRiver) {
      wardBlocks.push({
        id: `ward_block_${r}`,
        polygon: blockPoly,
        center: blockCenter,
        wardKind,
      });
    }

    const rawFootprints = subdivideWardIntoBuildings(
      blockPoly,
      prng,
      wardKind === 'core' ? 38 : wardKind === 'citadel' ? 48 : 54,
      wardKind === 'core' ? 148 : wardKind === 'citadel' ? 175 : 195,
      organicity
    );

    for (let hIdx = 0; hIdx < rawFootprints.length; hIdx++) {
      if (wardKind === 'suburb' && prng.next() < suburbDropChance) continue;
      if (wardKind === 'core' && prng.next() < coreDropChance) continue;
      if (wardKind === 'citadel' && prng.next() < 0.24) continue;

      const fp = rawFootprints[hIdx];
      const hCenter = polygonCentroid(fp);
      if (overlapsRoadOrHazard(fp, hCenter, wardKind)) continue;

      const fpArea = polygonArea(fp);
      const isRuined = ruinRatio > 0 && prng.next() < ruinRatio;
      const ridge = computeRoofRidge(fp);

      const cellDistId = cellDistrictMap.get(r) || nearestUrbanDistrictId(hCenter, wardKind);
      const distCit = dist(hCenter, citadelCenter);
      const distCtr = dist(hCenter, center);
      const quarterType: 'noble' | 'burgher' | 'commons' =
        wardKind === 'suburb' || cellDistId === 'dist_commons'
          ? 'commons'
          : wardKind === 'citadel' ||
            cellDistId === 'dist_citadel' ||
            cellDistId === 'dist_noble_quarters' ||
            (citadelLevel > 0 && distCit < coreRadius * 0.44) ||
            (distCtr < coreRadius * 0.44 && (fpArea >= 92 || distCit < coreRadius * 0.48))
          ? 'noble'
          : 'burgher';

      const courtyardChance = isAridBiome
        ? quarterType === 'noble'
          ? 0.68
          : 0.48
        : quarterType === 'noble'
        ? 0.34
        : 0.16;
      const hasCourtyard =
        !isRuined &&
        wardKind !== 'suburb' &&
        fpArea > (isAridBiome ? 102 : 135) &&
        prng.next() < courtyardChance;
      const courtyardHole = hasCourtyard ? insetPolygon(fp, 0.36) : undefined;
      const courtyardIsGarden = hasCourtyard && (quarterType === 'noble' || isAridBiome || prng.next() < 0.55);
      const hasChimney = !isRuined && !hasCourtyard && !isAridBiome && prng.next() < (isColdBiome ? 0.58 : 0.36);
      const chimney =
        hasChimney && ridge
          ? {
              x: ridge.start.x + (ridge.end.x - ridge.start.x) * (0.25 + prng.next() * 0.5),
              y: ridge.start.y + (ridge.end.y - ridge.start.y) * (0.25 + prng.next() * 0.5),
            }
          : undefined;

      const roofColor = isRuined
        ? '#3b3530'
        : isHighlandSite && prng.next() < 0.45
        ? '#58626e'
        : quarterType === 'noble' && prng.next() < 0.48
        ? '#525e6b'
        : palette.roofs[prng.range(0, palette.roofs.length - 1)];

      houses.push({
        id: `house_${r}_${hIdx}`,
        polygon: fp,
        roofColor,
        wallColor: isRuined ? '#5c534a' : palette.wall,
        ridgeStart: ridge?.start,
        ridgeEnd: ridge?.end,
        courtyardHole,
        courtyardIsGarden,
        chimney,
        roofStyle: hasCourtyard ? 'courtyard' : prng.next() < 0.35 ? 'hipped' : 'gabled',
        isRuined,
        center: hCenter,
        wardKind,
        quarterType,
        districtId: cellDistId,
      });
    }
  };

  for (const r of urbanCoreSet) {
    if (citadelSet.has(r) && citadelLevel > 0) {
      generateHousesInCell(r, 'citadel');
    } else {
      generateHousesInCell(r, 'core');
    }
  }
  for (const r of suburbSet) {
    generateHousesInCell(r, 'suburb');
  }

  // Append custom user-stamped buildings from City Builder
  if (cfg.customBuildings) {
    for (const cb of cfg.customBuildings) {
      const poly =
        cb.kind === 'tower'
          ? makeRegularPoly(cb.x, cb.y, Math.max(cb.w, cb.h) * 0.55, 8, cb.angle)
          : makeRect(cb.x, cb.y, cb.w, cb.h, cb.angle);
      const ridge = cb.kind === 'tower' ? null : computeRoofRidge(poly);
      const isLivingQuarter = cb.kind === 'living_quarters';
      const courtyardHole = isLivingQuarter ? insetPolygon(poly, 0.42) : undefined;
      const roofColor =
        cb.kind === 'hall'
          ? '#7c3f32'
          : cb.kind === 'tower'
          ? '#4b5563'
          : cb.kind === 'warehouse'
          ? '#78573f'
          : cb.kind === 'living_quarters'
          ? '#8c533e'
          : palette.roofs[0];
      const cbCenter = { x: cb.x, y: cb.y };
      houses.push({
        id: `custom_bldg_${cb.id}`,
        customId: cb.id,
        polygon: poly,
        roofColor,
        wallColor: palette.wall,
        ridgeStart: ridge?.start,
        ridgeEnd: ridge?.end,
        courtyardHole,
        courtyardIsGarden: isLivingQuarter,
        roofStyle:
          cb.kind === 'tower'
            ? 'tower'
            : isLivingQuarter
            ? 'courtyard'
            : cb.kind === 'hall'
            ? 'hipped'
            : 'gabled',
        isCircular: cb.kind === 'tower',
        isLandmark: cb.kind === 'hall' || cb.kind === 'tower',
        isRuined: false,
        center: cbCenter,
        radius: cb.kind === 'tower' ? Math.max(cb.w, cb.h) * 0.55 : undefined,
        wardKind: 'core',
        quarterType: cb.kind === 'hall' ? 'noble' : 'burgher',
        districtId: nearestUrbanDistrictId(cbCenter, 'core'),
      });
    }
  }

  // 10. War Rubble Patches inside town when devastation > 10
  const rubblePatches: CityRubblePatch[] = [];
  const rubbleCount = Math.floor(devastation / 5);
  for (let i = 0; i < rubbleCount; i++) {
    const a = prng.next() * Math.PI * 2;
    const r = prng.next() * coreRadius * 0.88;
    rubblePatches.push({
      x: center.x + Math.cos(a) * r,
      y: center.y + Math.sin(a) * r,
      radius: 4 + prng.next() * 7,
      angle: prng.next() * Math.PI,
    });
  }

  // 11. Nearby TTRPG MapPins mapped onto the city quarters
  const nearbyPins = (world.mapPins || []).filter(
    (pin) => Math.hypot(pin.x - burg.x, pin.y - burg.y) <= 45
  );
  const pinFeatures: CityMapPinFeature[] = nearbyPins.slice(0, 6).map((pin, pIdx) => {
    const ang = (pIdx * 1.9 + prng.next() * 0.4) % (Math.PI * 2);
    const rad = coreRadius * (0.28 + (pIdx % 3) * 0.22);
    return {
      id: pin.id,
      label: pin.label,
      category: pin.category,
      notes: pin.notes,
      center: {
        x: center.x + Math.cos(ang) * rad,
        y: center.y + Math.sin(ang) * rad,
      },
    };
  });

  // Ensure every river city has at least one prominent stone bridge if arteries missed the channel
  if (hasRiver && bridges.length === 0 && riverCenterline.length >= 6) {
    const midIdx = Math.floor(riverCenterline.length * 0.5);
    const hit = riverCenterline[midIdx];
    const nextPt = riverCenterline[Math.min(riverCenterline.length - 1, midIdx + 1)];
    if (!isInCoastalWater(hit)) {
      const rTang = Math.atan2(nextPt.y - hit.y, nextPt.x - hit.x);
      bridges.push({
        id: 'bridge_main_crossing',
        name: generateCityBridgeName(burg.culture, waterFeatureLabel, 0, burg.id),
        center: hit,
        angle: rTang + Math.PI * 0.5,
        width: 11.5,
        length: riverW + 12,
      });
    }
  }

  // Geographic Terrain Landmarks: Marshland Wetland Pools & Desert Oasis Spring
  const marshPools: Array<{ x: number; y: number; rx: number; ry: number; angle: number }> = [];
  if (isMarshBiome) {
    for (let i = 0; i < 6; i++) {
      const a = (i * 1.15 + prng.next() * 0.5) % (Math.PI * 2);
      const rad = coreRadius + 46 + prng.next() * 88;
      const mx = center.x + Math.cos(a) * rad;
      const my = center.y + Math.sin(a) * rad;
      if (mx > 45 && mx < width - 45 && my > 45 && my < height - 45 && !isInCoastalWater({ x: mx, y: my })) {
        marshPools.push({
          x: mx,
          y: my,
          rx: 18 + prng.next() * 20,
          ry: 9 + prng.next() * 12,
          angle: prng.next() * Math.PI,
        });
      }
    }
  }

  let oasisPool: { x: number; y: number; rx: number; ry: number } | undefined;
  if (isAridBiome && !hasCoastalWater && !hasRiver) {
    const oAng = slopeDownhillAngle + 0.35;
    const oRad = coreRadius + 38;
    const ox = Math.max(80, Math.min(width - 80, center.x + Math.cos(oAng) * oRad));
    const oy = Math.max(70, Math.min(height - 70, center.y + Math.sin(oAng) * oRad));
    oasisPool = { x: ox, y: oy, rx: 32, ry: 20 };
    // Ring the desert oasis pool with palm trees
    for (let p = 0; p < 7; p++) {
      const pa = (p / 7) * Math.PI * 2 + 0.2;
      treeClusters.push({
        x: ox + Math.cos(pa) * 38,
        y: oy + Math.sin(pa) * 26,
        r: 6 + prng.next() * 3.5,
      });
    }
  }

  // 12. Moored Ships & River Barges (ensures nearby water bodies read unmistakably as navigable water)
  const ships: CityShipSilhouette[] = [];
  if (hasCoastalWater && waterPolygon.length >= 3) {
    const shipTargetCount = Math.max(2, Math.min(6, 2 + harborLevel + (isMaritimeSettlement ? 1 : 0)));
    for (let sIdx = 0; sIdx < shipTargetCount; sIdx++) {
      const baseAng = waterAngle + (sIdx - (shipTargetCount - 1) * 0.5) * 0.24;
      const distOut = shoreDist + 28 + (sIdx % 3) * 24;
      const sx = center.x + Math.cos(baseAng) * distOut;
      const sy = center.y + Math.sin(baseAng) * distOut;
      if (sx > 25 && sx < width - 25 && sy > 25 && sy < height - 25 && pointInPolygon({ x: sx, y: sy }, waterPolygon)) {
        ships.push({
          id: `ship_sea_${sIdx}`,
          x: sx,
          y: sy,
          angle: baseAng + Math.PI * 0.48 + (sIdx % 2 === 0 ? 0.18 : -0.18),
          length: sIdx === 0 && harborLevel >= 2 ? 22 : waterKind === 'lake' ? 14 : 17,
          beam: sIdx === 0 && harborLevel >= 2 ? 7.5 : waterKind === 'lake' ? 4.8 : 5.8,
          kind: sIdx === 0 && harborLevel >= 2 ? 'caravel' : waterKind === 'lake' ? 'barge' : 'cog',
        });
      }
    }
  }
  if (hasRiver && riverCenterline.length >= 8) {
    for (const frac of [0.26, 0.72]) {
      const idx = Math.floor(riverCenterline.length * frac);
      const pt = riverCenterline[idx];
      const nextPt = riverCenterline[Math.min(riverCenterline.length - 1, idx + 1)];
      const nearBridge = bridges.some((b) => dist(b.center, pt) < 28);
      if (!nearBridge) {
        ships.push({
          id: `ship_riv_${idx}`,
          x: pt.x,
          y: pt.y,
          angle: Math.atan2(nextPt.y - pt.y, nextPt.x - pt.x),
          length: 14,
          beam: 4.8,
          kind: 'barge',
        });
      }
    }
  }

  // 13. Named City Districts & Living Quarters (dry-land centroids derived from assigned cells/footprints + rural parish)
  const districts: CityDistrictZone[] = [];
  const ensureDryLabelPoint = (pt: Point2D): Point2D => {
    let lx = Math.max(85, Math.min(width - 85, pt.x));
    let ly = Math.max(42, Math.min(height - 42, pt.y));
    if (hasCoastalWater && waterPolygon.length >= 3) {
      for (let step = 0; step < 6; step++) {
        if (!pointInPolygon({ x: lx, y: ly }, waterPolygon)) break;
        lx = lx + (center.x - lx) * 0.35;
        ly = ly + (center.y - ly) * 0.35;
      }
    }
    return { x: lx, y: ly };
  };

  const placeNonOverlappingDistrict = (zone: CityDistrictZone) => {
    let px = zone.center.x;
    let py = zone.center.y;
    for (let attempt = 0; attempt < 6; attempt++) {
      const clash = districts.find((d) => Math.hypot(d.center.x - px, d.center.y - py) < 76);
      if (!clash) break;
      const ang = Math.atan2(py - clash.center.y, px - clash.center.x) || 0.7;
      px += Math.cos(ang) * 44;
      py += Math.sin(ang) * 44;
    }
    districts.push({
      ...zone,
      center: ensureDryLabelPoint({ x: px, y: py }),
    });
  };

  const housesByDistrict = new Map<string, CityBuildingFootprint[]>();
  for (const h of houses) {
    if (!h.districtId) continue;
    const arr = housesByDistrict.get(h.districtId);
    if (arr) arr.push(h);
    else housesByDistrict.set(h.districtId, [h]);
  }

  for (const spec of districtSeedSpecs) {
    const assignedHouses = housesByDistrict.get(spec.id) || [];
    const labelCenter =
      assignedHouses.length >= 2
        ? polygonCentroid(assignedHouses.slice(0, 18).map((h) => h.center))
        : spec.anchor;
    placeNonOverlappingDistrict({
      id: spec.id,
      name: spec.name,
      center: labelCenter,
      kind: spec.kind,
    });
  }

  if (hasCommonsDistrict) {
    const commonsList = housesByDistrict.get('dist_commons') || [];
    const fallbackPt = {
      x: center.x + Math.cos(subAng) * (coreRadius + 38),
      y: center.y + Math.sin(subAng) * (coreRadius + 38),
    };
    const cc =
      commonsList.length >= 2
        ? polygonCentroid(commonsList.slice(0, 16).map((h) => h.center))
        : fallbackPt;
    placeNonOverlappingDistrict({
      id: 'dist_commons',
      name: generateCityDistrictName(burg.culture, 'commons', blueprint.tierNum, burg.id),
      center: cc,
      kind: 'commons',
    });
  }

  if (fields.length > 0) {
    const dryFieldCenters = fields
      .map((f) => polygonCentroid(f.polygon))
      .filter((pt) => !(hasCoastalWater && waterPolygon.length >= 3 && pointInPolygon(pt, waterPolygon)));
    const parishSeed =
      dryFieldCenters.length > 0
        ? dryFieldCenters.reduce((best, pt) =>
            dist(pt, center) > dist(best, center) &&
            pt.x > 110 &&
            pt.x < width - 110 &&
            pt.y > 55 &&
            pt.y < height - 55
              ? pt
              : best
          )
        : {
            x: center.x - Math.cos(waterAngle) * (coreRadius + 95),
            y: center.y - Math.sin(waterAngle) * (coreRadius + 95),
          };
    placeNonOverlappingDistrict({
      id: 'dist_parish_rural',
      name: generateCityDistrictName(burg.culture, 'parish_rural', blueprint.tierNum, burg.id),
      center: parishSeed,
      kind: 'parish_rural',
    });
  }

  // 13B. Civic Waterworks (Public Fountains, Cisterns, Wells, River Watermills & Aqueduct Arches)
  const waterworks: CityWaterworkFeature[] = [];
  if (marketLevel > 0) {
    waterworks.push({
      id: 'ww_market_fountain',
      kind: 'fountain',
      name: `${burg.name} Conduit Fountain`,
      x: center.x,
      y: center.y,
      radius: 5.5,
      districtId: 'dist_market',
    });
  }
  const canPlaceWaterwork = (x: number, y: number, r: number): boolean => {
    if (x < 28 || x > width - 28 || y < 28 || y > height - 28) return false;
    if (isInCoastalWater({ x, y })) return false;
    if (riverPolygons.some((rp) => rp.length >= 3 && pointInPolygon({ x, y }, rp))) return false;
    if (roads.some((rd) => rd.points.length >= 2 && minDistToPolyline({ x, y }, rd.points, false) < rd.width * 0.5 + r + 2)) {
      return false;
    }
    if (houses.some((h) => pointInPolygon({ x, y }, h.polygon) || minDistToPolyline({ x, y }, h.polygon, true) < r + 1.5)) {
      return false;
    }
    if (builtLandmarkStructures.some((st) => st.polygon.length >= 3 && (pointInPolygon({ x, y }, st.polygon) || dist({ x, y }, st.center) < r + 7))) {
      return false;
    }
    if (waterworks.some((w) => dist({ x, y }, w) < w.radius + r + 26)) return false;
    return true;
  };
  for (const distZone of districts) {
    if (distZone.kind === 'market' || distZone.kind === 'parish_rural') continue;
    if (waterworks.length >= 5) break;
    const offsets = [
      { dx: 0, dy: 0 },
      { dx: 18, dy: 14 },
      { dx: -18, dy: -14 },
      { dx: 24, dy: -12 },
      { dx: -24, dy: 12 },
      { dx: 30, dy: 4 },
      { dx: -30, dy: -4 },
      { dx: 6, dy: 30 },
      { dx: -6, dy: -30 },
      { dx: 36, dy: 24 },
      { dx: -36, dy: -24 },
      { dx: 42, dy: -16 },
    ];
    for (const off of offsets) {
      const wx = distZone.center.x + off.dx;
      const wy = distZone.center.y + off.dy;
      const wwKind: CityWaterworkFeature['kind'] =
        distZone.kind === 'citadel' || distZone.kind === 'temple' ? 'cistern' : 'well';
      const wwRad = wwKind === 'cistern' ? 4.8 : 3.4;
      if (canPlaceWaterwork(wx, wy, wwRad)) {
        waterworks.push({
          id: `ww_${distZone.id}`,
          kind: wwKind,
          name: `${distZone.name} ${wwKind === 'cistern' ? 'Cistern' : 'Well'}`,
          x: wx,
          y: wy,
          radius: wwRad,
          districtId: distZone.id,
        });
        break;
      }
    }
  }
  if (hasRiver && riverCenterline.length >= 6) {
    for (const frac of [0.36, 0.66]) {
      const rIdx = Math.floor(riverCenterline.length * frac);
      const rPt = riverCenterline[rIdx];
      const nextPt = riverCenterline[Math.min(riverCenterline.length - 1, rIdx + 1)];
      const tang = Math.atan2(nextPt.y - rPt.y, nextPt.x - rPt.x);
      const mx = rPt.x - Math.sin(tang) * (riverW * 0.5 + 3.5);
      const my = rPt.y + Math.cos(tang) * (riverW * 0.5 + 3.5);
      const nearBridge = bridges.some((b) => dist(b.center, { x: mx, y: my }) < 24);
      if (!nearBridge && !isInCoastalWater({ x: mx, y: my }) && mx > 35 && mx < width - 35 && my > 35 && my < height - 35) {
        waterworks.push({
          id: `ww_mill_${rIdx}`,
          kind: 'millwheel',
          name: `${burg.name} River Watermill`,
          x: mx,
          y: my,
          radius: 5.5,
          angle: tang,
        });
      }
    }
  }
  if (blueprint.tierNum >= 3 && !hasCoastalWater && elevationMeters >= 120) {
    const aqAng = slopeAngle;
    for (let i = 0; i < 4; i++) {
      const dOut = coreRadius * 0.85 + i * 24;
      const ax = center.x + Math.cos(aqAng) * dOut;
      const ay = center.y + Math.sin(aqAng) * dOut;
      if (ax > 24 && ax < width - 24 && ay > 24 && ay < height - 24 && !crossesRiver(center, { x: ax, y: ay })) {
        waterworks.push({
          id: `ww_aqueduct_${i}`,
          kind: 'aqueduct_arch',
          name: 'Highland Aqueduct Pier',
          x: ax,
          y: ay,
          radius: 3.2,
          angle: aqAng,
        });
      }
    }
  }

  // 14. Custom User Pins, Burg Taverns & Sword-Coast-Style Keyed Legend (1..12)
  const customPins: CityCustomPinFeature[] = (cfg.customPins || []).map((cp) => ({
    id: cp.id,
    label: cp.label,
    kind: cp.kind,
    center: { x: cp.x, y: cp.y },
  }));

  const existingPinIds = new Set(customPins.map((cp) => cp.id));
  const burgTaverns = ensureBurgTaverns(burg, world);
  burgTaverns.forEach((tv, tvIdx) => {
    if (existingPinIds.has(tv.id)) return;
    let tx = tv.pinX;
    let ty = tv.pinY;
    if (tx === undefined || ty === undefined) {
      if (tvIdx > 0 && gatehouses[tvIdx - 1]) {
        const gh = gatehouses[tvIdx - 1];
        tx = gh.x + (center.x - gh.x) * 0.22;
        ty = gh.y + (center.y - gh.y) * 0.22;
      } else {
        const ang = (tvIdx * 2.1 + 0.65) % (Math.PI * 2);
        const rad = plazaRadius + 24 + tvIdx * 12;
        tx = center.x + Math.cos(ang) * rad;
        ty = center.y + Math.sin(ang) * rad;
      }
      if (hasCoastalWater && waterPolygon.length >= 3 && pointInPolygon({ x: tx, y: ty }, waterPolygon)) {
        tx = center.x - Math.cos(waterAngle) * (plazaRadius + 22 + tvIdx * 10);
        ty = center.y - Math.sin(waterAngle) * (plazaRadius + 22 + tvIdx * 10);
      }
      if (riverPolygons.some((rp) => rp.length >= 3 && pointInPolygon({ x: tx!, y: ty! }, rp))) {
        tx = center.x + (tvIdx % 2 === 0 ? 18 : -18);
        ty = center.y + (tvIdx < 2 ? 18 : -18);
      }
    }
    customPins.push({
      id: tv.id,
      label: tv.name,
      kind: 'tavern',
      center: {
        x: Math.max(70, Math.min(width - 70, tx)),
        y: Math.max(40, Math.min(height - 40, ty)),
      },
    });
  });

  const legend: CityLegendEntry[] = [];
  const builtSlots = slotFeatures
    .filter((sf) => sf.level > 0)
    .sort((a, b) => b.level - a.level || a.slotIndex - b.slotIndex)
    .slice(0, 7);

  builtSlots.forEach((sf) => {
    const num = legend.length + 1;
    sf.legendNumber = num;
    legend.push({
      number: num,
      kind: 'slot',
      id: sf.slotId,
      title: sf.builtName,
      subtitle: `${sf.name} — Lvl ${sf.level}/${sf.maxLevel}`,
      roleOrCategory: sf.role,
      level: sf.level,
      center: sf.center,
      dilapidated: sf.dilapidated,
    });
  });

  for (const cp of customPins) {
    if (legend.length >= 12) break;
    const num = legend.length + 1;
    cp.legendNumber = num;
    const tvMatch = cp.kind === 'tavern' ? burgTaverns.find((t) => t.id === cp.id) : undefined;
    legend.push({
      number: num,
      kind: 'pin',
      id: cp.id,
      title: cp.label,
      subtitle: tvMatch
        ? `Innkeeper ${tvMatch.keeperName} · ${tvMatch.specialtyDrink}`
        : `Custom ${cp.kind.charAt(0).toUpperCase() + cp.kind.slice(1)}`,
      roleOrCategory: cp.kind,
      center: cp.center,
    });
  }

  for (const pf of pinFeatures) {
    if (legend.length >= 12) break;
    const num = legend.length + 1;
    pf.legendNumber = num;
    legend.push({
      number: num,
      kind: 'pin',
      id: pf.id,
      title: pf.label,
      subtitle: pf.notes ? pf.notes : `${pf.category} Pin`,
      roleOrCategory: pf.category,
      center: pf.center,
    });
  }

  return {
    burgId: burg.id,
    burgName: burg.name,
    settlementType: burg.type,
    population: pop,
    development: dev,
    countyDevelopment,
    urbanDensityLabel,
    devastation,
    width,
    height,
    center,
    parishRadius,
    fortLevel,
    citadelLevel,
    marketLevel,
    templeLevel,
    harborLevel,
    industryLevel,
    garrisonLevel,
    biomeName,
    climateLabel,
    geographicArchetype,
    elevationMeters,
    reliefLabel,
    slopeAngle,
    slopeDownhillAngle,
    slopeGradePct,
    slopeAspectLabel,
    waterKind,
    waterFeatureLabel,
    waterBodyName,
    waterLabelPoint,
    riverFlowAngle,
    hasCoastalWater,
    hasRiver,
    waterAngle,
    waterPolygon,
    riverPolygons,
    waterfrontPiers,
    harborBreakwater,
    marshPools: marshPools.length > 0 ? marshPools : undefined,
    oasisPool,
    contours,
    tradeCorridors,
    palette,
    moatLoop,
    marketPlaza,
    citadelWardLoop,
    fields,
    treeClusters,
    orchardTrees,
    roads,
    bridges,
    wallSegments,
    bastions,
    gatehouses,
    urbanPerimeterLoops,
    wardBlocks,
    houses,
    rubblePatches,
    slotFeatures,
    pinFeatures,
    customPins,
    customPlazas,
    districts,
    waterworks,
    ships,
    legend,
    scaleFeetPer100Units: Math.round(320 + blueprint.tierNum * 65),
    config: cfg,
  };
}
