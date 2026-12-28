import type { CityMapStylePreset, Point2D } from '../types/world';
import type {
  CityBlueprint,
  CityBuildingFootprint,
  CityFloraKind,
  CityShipSilhouette,
} from './cityMapGenerator';

export type CityPlanLens = 'standard' | 'topography' | 'trade' | 'defense';

export interface CityStyleTheme {
  id: CityMapStylePreset;
  name: string;
  subtitle: string;
  swatchGround: string;
  swatchWater: string;
  swatchRoof: string;
  swatchInk: string;
  groundStops: [string, string, string];
  ink: string;
  inkMuted: string;
  wallStone: string;
  wallTimber: string;
  wallOutline: string;
  waterFill: string;
  waterDeep: string;
  waterStroke: string;
  waterRipple: string;
  shoreSand: string;
  roadFill: string;
  roadEdge: string;
  plazaFill: string;
  plazaStroke: string;
  citadelFill: string;
  frameBg: string;
  frameStroke: string;
  frameAccent: string;
  districtText: string;
  districtHalo: string;
  roofTint?: { hex: string; weight: number };
  fieldOpacity: number;
  isDark: boolean;
}

export const CITY_STYLE_THEMES: Record<CityMapStylePreset, CityStyleTheme> = {
  vellum: {
    id: 'vellum',
    name: 'Illuminated Vellum',
    subtitle: 'Warm parchment, terracotta roofs & gilded cartography',
    swatchGround: '#ede0c4',
    swatchWater: '#86b2bf',
    swatchRoof: '#9b4f3a',
    swatchInk: '#2f2318',
    groundStops: ['#f4ebd4', '#e5d4b0', '#cfb98c'],
    ink: '#2d2218',
    inkMuted: '#6a553e',
    wallStone: '#d6cab2',
    wallTimber: '#87603b',
    wallOutline: '#2a2017',
    waterFill: '#6fa9be',
    waterDeep: '#4a7f96',
    waterStroke: '#2f596b',
    waterRipple: 'rgba(255, 252, 242, 0.56)',
    shoreSand: '#e4d4af',
    roadFill: '#f5ecd7',
    roadEdge: '#7d694f',
    plazaFill: '#f4e7cd',
    plazaStroke: '#877052',
    citadelFill: 'rgba(222, 210, 186, 0.88)',
    frameBg: '#efe2c6',
    frameStroke: '#38291b',
    frameAccent: '#9b7b43',
    districtText: '#3a2919',
    districtHalo: 'rgba(246, 237, 216, 0.88)',
    fieldOpacity: 0.62,
    isDark: false,
  },
  watercolor: {
    id: 'watercolor',
    name: 'Royal Watercolor',
    subtitle: 'Luminous washes, turquoise shoals & crisp botanical greens',
    swatchGround: '#f6f0e1',
    swatchWater: '#79c2cd',
    swatchRoof: '#b3563f',
    swatchInk: '#31271e',
    groundStops: ['#faf5e9', '#efe5cf', '#dfd0ae'],
    ink: '#31271e',
    inkMuted: '#685947',
    wallStone: '#e2d8c5',
    wallTimber: '#8b623c',
    wallOutline: '#2c231a',
    waterFill: '#7dc3cd',
    waterDeep: '#509aa6',
    waterStroke: '#387480',
    waterRipple: 'rgba(255, 255, 255, 0.56)',
    shoreSand: '#eee0bc',
    roadFill: '#faf2df',
    roadEdge: '#8a7459',
    plazaFill: '#f6ebd2',
    plazaStroke: '#8a7254',
    citadelFill: 'rgba(232, 222, 200, 0.88)',
    frameBg: '#f4ecda',
    frameStroke: '#362a1e',
    frameAccent: '#b0823e',
    districtText: '#2f2217',
    districtHalo: 'rgba(250, 244, 231, 0.9)',
    fieldOpacity: 0.68,
    isDark: false,
  },
  copperplate: {
    id: 'copperplate',
    name: 'Copperplate Ink',
    subtitle: '16th-century engraved town folio with restrained washes',
    swatchGround: '#f3efe4',
    swatchWater: '#a6b7bb',
    swatchRoof: '#8a7562',
    swatchInk: '#1c1915',
    groundStops: ['#f6f3ea', '#ebe5d5', '#dcd3bd'],
    ink: '#1c1915',
    inkMuted: '#524b42',
    wallStone: '#ded7c8',
    wallTimber: '#73614d',
    wallOutline: '#1a1714',
    waterFill: '#aababe',
    waterDeep: '#889ca1',
    waterStroke: '#394649',
    waterRipple: 'rgba(42, 54, 58, 0.25)',
    shoreSand: '#e8e1cf',
    roadFill: '#f7f4eb',
    roadEdge: '#473f36',
    plazaFill: '#f2ede1',
    plazaStroke: '#4a4138',
    citadelFill: 'rgba(228, 222, 209, 0.86)',
    frameBg: '#f2ede0',
    frameStroke: '#1f1a15',
    frameAccent: '#5f5343',
    districtText: '#1c1915',
    districtHalo: 'rgba(246, 242, 233, 0.92)',
    roofTint: { hex: '#a69884', weight: 0.48 },
    fieldOpacity: 0.42,
    isDark: false,
  },
  sepia: {
    id: 'sepia',
    name: 'Aged Cartulary',
    subtitle: 'Rich archival sepia wash & warm chestnut masonry',
    swatchGround: '#e6d0a8',
    swatchWater: '#999278',
    swatchRoof: '#854e2b',
    swatchInk: '#321e0f',
    groundStops: ['#eedab7', '#dcc08f', '#c3a26b'],
    ink: '#321e0f',
    inkMuted: '#694a2e',
    wallStone: '#d6be96',
    wallTimber: '#784e2b',
    wallOutline: '#2e1c0e',
    waterFill: '#7d938f',
    waterDeep: '#5b726f',
    waterStroke: '#384844',
    waterRipple: 'rgba(245, 236, 212, 0.42)',
    shoreSand: '#dfc79a',
    roadFill: '#f1e0be',
    roadEdge: '#6e5033',
    plazaFill: '#eddab6',
    plazaStroke: '#735334',
    citadelFill: 'rgba(222, 198, 158, 0.86)',
    frameBg: '#e7d3ad',
    frameStroke: '#362111',
    frameAccent: '#8c5e2b',
    districtText: '#321e0f',
    districtHalo: 'rgba(240, 221, 185, 0.88)',
    roofTint: { hex: '#8e5a32', weight: 0.42 },
    fieldOpacity: 0.56,
    isDark: false,
  },
  blueprint: {
    id: 'blueprint',
    name: 'Survey Blueprint',
    subtitle: 'Prussian indigo drafting sheet with luminous brass linework',
    swatchGround: '#122a40',
    swatchWater: '#0a1c2d',
    swatchRoof: '#274868',
    swatchInk: '#e6f1fa',
    groundStops: ['#16324d', '#10253a', '#0a1929'],
    ink: '#e5f0f8',
    inkMuted: '#91b6d4',
    wallStone: '#2c5174',
    wallTimber: '#4b6c88',
    wallOutline: '#bfe0f7',
    waterFill: '#0b1e30',
    waterDeep: '#06121e',
    waterStroke: '#5fa6db',
    waterRipple: 'rgba(130, 194, 240, 0.28)',
    shoreSand: '#193956',
    roadFill: '#1e3e5c',
    roadEdge: '#74b5e3',
    plazaFill: '#1f4262',
    plazaStroke: '#89c4ee',
    citadelFill: 'rgba(40, 74, 108, 0.85)',
    frameBg: '#0c1f31',
    frameStroke: '#84bee8',
    frameAccent: '#f5c451',
    districtText: '#fde68a',
    districtHalo: 'rgba(10, 25, 41, 0.9)',
    roofTint: { hex: '#284a6b', weight: 0.86 },
    fieldOpacity: 0.22,
    isDark: true,
  },
};

export type CityFeatureSelectionKind =
  | 'slot'
  | 'house'
  | 'district'
  | 'plaza'
  | 'custom_plaza'
  | 'citadel'
  | 'gatehouse'
  | 'bastion'
  | 'bridge'
  | 'ship'
  | 'road'
  | 'field'
  | 'water'
  | 'river'
  | 'pin'
  | 'custom_pin';

export interface CityFeatureSelection {
  kind: CityFeatureSelectionKind;
  id: string;
}

export interface CityRenderOptions {
  lens: CityPlanLens;
  stylePreset: CityMapStylePreset;
  showLabels: boolean;
  showWaterNames?: boolean;
  showGrid: boolean;
  showEmptyPlots: boolean;
  showDistrictNames: boolean;
  showStreetLabels?: boolean;
  showWaterworks?: boolean;
  showCartouche: boolean;
  showFoliage: boolean;
  outlineOnly?: boolean;
  hoveredSlotId: string | null;
  selectedSlotId: string | null;
  hoveredFeature?: CityFeatureSelection | null;
  selectedFeature?: CityFeatureSelection | null;
  isExport?: boolean;
}

// Cached paper grain canvas patterns per preset
const grainPatternCache = new Map<string, CanvasPattern | null>();

function getPaperGrainPattern(
  ctx: CanvasRenderingContext2D,
  preset: CityMapStylePreset
): CanvasPattern | null {
  if (grainPatternCache.has(preset)) {
    return grainPatternCache.get(preset) ?? null;
  }
  if (typeof document === 'undefined') return null;
  const tile = document.createElement('canvas');
  tile.width = 192;
  tile.height = 192;
  const gctx = tile.getContext('2d');
  if (!gctx) return null;

  const isDark = preset === 'blueprint';
  const isCopper = preset === 'copperplate';

  // Deterministic pseudo-random specks for parchment fiber / paper tooth
  let s = 1337;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };

  for (let i = 0; i < 850; i++) {
    const x = rnd() * 192;
    const y = rnd() * 192;
    const r = 0.4 + rnd() * 1.1;
    const light = rnd() > 0.52;
    if (isDark) {
      gctx.fillStyle = light ? 'rgba(200, 230, 255, 0.035)' : 'rgba(4, 12, 22, 0.08)';
    } else {
      gctx.fillStyle = light
        ? 'rgba(255, 252, 242, 0.14)'
        : isCopper
        ? 'rgba(45, 38, 30, 0.05)'
        : 'rgba(98, 76, 48, 0.045)';
    }
    gctx.fillRect(x, y, r, r);
  }

  // Subtle horizontal/diagonal laid paper fiber lines
  gctx.strokeStyle = isDark ? 'rgba(130, 190, 240, 0.03)' : 'rgba(92, 70, 44, 0.028)';
  gctx.lineWidth = 0.6;
  for (let y = 6; y < 192; y += 12) {
    gctx.beginPath();
    gctx.moveTo(0, y);
    gctx.lineTo(192, y + (rnd() - 0.5) * 2);
    gctx.stroke();
  }

  const pattern = ctx.createPattern(tile, 'repeat');
  grainPatternCache.set(preset, pattern);
  return pattern;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16) || 128,
      parseInt(clean[1] + clean[1], 16) || 128,
      parseInt(clean[2] + clean[2], 16) || 128,
    ];
  }
  const num = parseInt(clean.slice(0, 6), 16);
  if (Number.isNaN(num)) return [140, 110, 90];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

function mixHex(a: string, b: string, t: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  return rgbToHex(ar + (br - ar) * t, ag + (bg - ag) * t, ab + (bb - ab) * t);
}

function shadeHex(hex: string, amount: number): string {
  const [r, g, b] = hexToRgb(hex);
  if (amount >= 0) {
    return rgbToHex(r + (255 - r) * amount, g + (255 - g) * amount, b + (255 - b) * amount);
  }
  const k = 1 + amount;
  return rgbToHex(r * k, g * k, b * k);
}

function resolveRoofColor(rawHex: string, theme: CityStyleTheme): string {
  if (!theme.roofTint) return rawHex;
  return mixHex(rawHex, theme.roofTint.hex, theme.roofTint.weight);
}

function drawPolygonPath(ctx: CanvasRenderingContext2D, pts: Point2D[]) {
  if (pts.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.closePath();
}

function drawArrowHead(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  size: number
) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x - Math.cos(angle - 0.45) * size, y - Math.sin(angle - 0.45) * size);
  ctx.lineTo(x - Math.cos(angle + 0.45) * size, y - Math.sin(angle + 0.45) * size);
  ctx.closePath();
  ctx.fill();
}

function drawTwoFacetBuilding(
  ctx: CanvasRenderingContext2D,
  bldg: CityBuildingFootprint,
  theme: CityStyleTheme,
  strokeOverride?: string,
  lineWidth = 0.85
) {
  if (bldg.polygon.length < 3) return;
  const baseRoof = bldg.isRuined
    ? theme.isDark
      ? '#1d3247'
      : '#423932'
    : resolveRoofColor(bldg.roofColor, theme);

  // Soft cast shadow toward SE
  ctx.save();
  ctx.translate(bldg.isLandmark ? 2.6 : 1.8, bldg.isLandmark ? 2.6 : 1.8);
  drawPolygonPath(ctx, bldg.polygon);
  ctx.fillStyle = theme.isDark ? 'rgba(3, 10, 18, 0.48)' : 'rgba(34, 25, 16, 0.25)';
  ctx.fill();
  ctx.restore();

  // Base fill
  drawPolygonPath(ctx, bldg.polygon);
  ctx.fillStyle = baseRoof;
  ctx.fill();

  // Two-facet pitched roof shading along ridge spine (NW sunlit, SE shaded)
  if (!bldg.isRuined && bldg.ridgeStart && bldg.ridgeEnd) {
    const rs = bldg.ridgeStart;
    const re = bldg.ridgeEnd;
    const dx = re.x - rs.x;
    const dy = re.y - rs.y;
    const len = Math.hypot(dx, dy) || 1;
    let nx = -dy / len;
    let ny = dx / len;
    // Ensure normal points toward NW (-1, -1)
    if (nx + ny > 0) {
      nx = -nx;
      ny = -ny;
    }

    ctx.save();
    drawPolygonPath(ctx, bldg.polygon);
    ctx.clip();

    const ux = dx / len;
    const uy = dy / len;
    const ext = 64;
    // Sunlit NW facet
    ctx.beginPath();
    ctx.moveTo(rs.x - ux * ext, rs.y - uy * ext);
    ctx.lineTo(re.x + ux * ext, re.y + uy * ext);
    ctx.lineTo(re.x + ux * ext + nx * ext, re.y + uy * ext + ny * ext);
    ctx.lineTo(rs.x - ux * ext + nx * ext, rs.y - uy * ext + ny * ext);
    ctx.closePath();
    ctx.fillStyle = theme.isDark ? 'rgba(150, 210, 250, 0.14)' : 'rgba(255, 248, 224, 0.21)';
    ctx.fill();

    // Shaded SE facet
    ctx.beginPath();
    ctx.moveTo(rs.x - ux * ext, rs.y - uy * ext);
    ctx.lineTo(re.x + ux * ext, re.y + uy * ext);
    ctx.lineTo(re.x + ux * ext - nx * ext, re.y + uy * ext - ny * ext);
    ctx.lineTo(rs.x - ux * ext - nx * ext, rs.y - uy * ext - ny * ext);
    ctx.closePath();
    ctx.fillStyle = theme.isDark ? 'rgba(4, 12, 22, 0.25)' : 'rgba(26, 17, 9, 0.18)';
    ctx.fill();
    ctx.restore();
  } else if (!bldg.isRuined && bldg.isCircular) {
    // Conical turret radial NW highlight
    ctx.save();
    drawPolygonPath(ctx, bldg.polygon);
    ctx.clip();
    const rad = bldg.radius || 8;
    const g = ctx.createRadialGradient(
      bldg.center.x - rad * 0.35,
      bldg.center.y - rad * 0.35,
      1,
      bldg.center.x,
      bldg.center.y,
      rad * 1.15
    );
    g.addColorStop(0, shadeHex(baseRoof, 0.28));
    g.addColorStop(1, shadeHex(baseRoof, -0.22));
    ctx.fillStyle = g;
    ctx.fillRect(bldg.center.x - rad - 2, bldg.center.y - rad - 2, rad * 2 + 4, rad * 2 + 4);
    ctx.restore();
  }

  // Outer crisp architectural stroke
  drawPolygonPath(ctx, bldg.polygon);
  ctx.strokeStyle = strokeOverride || (bldg.isRuined ? theme.inkMuted : theme.ink);
  ctx.lineWidth = bldg.isRuined ? lineWidth + 0.2 : lineWidth;
  if (bldg.isRuined) ctx.setLineDash([3, 2]);
  ctx.stroke();
  ctx.setLineDash([]);

  // Crisp roof ridge highlight line
  if (!bldg.isRuined && bldg.ridgeStart && bldg.ridgeEnd) {
    ctx.beginPath();
    ctx.moveTo(bldg.ridgeStart.x, bldg.ridgeStart.y);
    ctx.lineTo(bldg.ridgeEnd.x, bldg.ridgeEnd.y);
    ctx.strokeStyle = theme.isDark ? 'rgba(186, 226, 255, 0.65)' : 'rgba(255, 250, 236, 0.42)';
    ctx.lineWidth = 0.85;
    ctx.stroke();
  }

  // Inner cloister / burgage courtyard void or residential garden
  if (!bldg.isRuined && bldg.courtyardHole && bldg.courtyardHole.length >= 3) {
    drawPolygonPath(ctx, bldg.courtyardHole);
    ctx.fillStyle = bldg.courtyardIsGarden
      ? theme.isDark
        ? '#1a4240'
        : mixHex('#6d8c52', theme.plazaFill, 0.35)
      : theme.plazaFill;
    ctx.fill();
    ctx.strokeStyle = theme.ink;
    ctx.lineWidth = 0.7;
    ctx.stroke();
  }

  // Masonry chimney dot
  if (!bldg.isRuined && bldg.chimney) {
    ctx.fillStyle = theme.isDark ? '#bfe0f7' : '#574636';
    ctx.fillRect(bldg.chimney.x - 1.2, bldg.chimney.y - 1.2, 2.4, 2.4);
  }
}

function drawFloraCluster(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  floraKind: CityFloraKind,
  fill: string,
  stroke: string,
  isDark: boolean
) {
  ctx.beginPath();
  ctx.arc(x + 1.6, y + 1.6, r * 0.92, 0, Math.PI * 2);
  ctx.fillStyle = isDark ? 'rgba(2, 8, 16, 0.35)' : 'rgba(34, 28, 18, 0.22)';
  ctx.fill();

  const effectiveFill = isDark ? mixHex(fill, '#1f4e5f', 0.55) : fill;
  const effectiveStroke = isDark ? '#7ac6bd' : stroke;

  if (floraKind === 'conifer' || floraKind === 'tundra') {
    ctx.beginPath();
    ctx.moveTo(x, y - r * 1.25);
    ctx.lineTo(x + r * 0.92, y + r * 0.78);
    ctx.lineTo(x - r * 0.92, y + r * 0.78);
    ctx.closePath();
    ctx.fillStyle = effectiveFill;
    ctx.fill();
    ctx.strokeStyle = effectiveStroke;
    ctx.lineWidth = 0.85;
    ctx.stroke();

    if (floraKind === 'tundra') {
      ctx.beginPath();
      ctx.moveTo(x, y - r * 1.25);
      ctx.lineTo(x + r * 0.38, y - r * 0.4);
      ctx.lineTo(x - r * 0.38, y - r * 0.4);
      ctx.closePath();
      ctx.fillStyle = 'rgba(241, 245, 249, 0.72)';
      ctx.fill();
    }
    return;
  }

  if (floraKind === 'palm') {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.25;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(
        x + Math.cos(a + 0.25) * r * 0.7,
        y + Math.sin(a + 0.25) * r * 0.7,
        x + Math.cos(a) * r * 1.25,
        y + Math.sin(a) * r * 1.25
      );
      ctx.strokeStyle = effectiveFill;
      ctx.lineWidth = 2.0;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(x, y, Math.max(1.6, r * 0.26), 0, Math.PI * 2);
    ctx.fillStyle = effectiveStroke;
    ctx.fill();
    return;
  }

  if (floraKind === 'cypress') {
    ctx.beginPath();
    ctx.ellipse(x, y, r * 0.52, r * 1.25, 0, 0, Math.PI * 2);
    ctx.fillStyle = effectiveFill;
    ctx.fill();
    ctx.strokeStyle = effectiveStroke;
    ctx.lineWidth = 0.85;
    ctx.stroke();
    return;
  }

  if (floraKind === 'scrub') {
    ctx.beginPath();
    ctx.arc(x - r * 0.25, y, r * 0.62, 0, Math.PI * 2);
    ctx.arc(x + r * 0.3, y + r * 0.12, r * 0.52, 0, Math.PI * 2);
    ctx.fillStyle = effectiveFill;
    ctx.fill();
    ctx.strokeStyle = effectiveStroke;
    ctx.lineWidth = 0.75;
    ctx.stroke();
    return;
  }

  // Multi-lobe deciduous copse with NW sunlit crown highlight
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = effectiveFill;
  ctx.fill();
  ctx.strokeStyle = effectiveStroke;
  ctx.lineWidth = 0.85;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(x - r * 0.26, y - r * 0.26, r * 0.42, 0, Math.PI * 2);
  ctx.fillStyle = isDark ? 'rgba(180, 240, 230, 0.16)' : 'rgba(255, 250, 215, 0.26)';
  ctx.fill();
}

function drawShipSilhouette(
  ctx: CanvasRenderingContext2D,
  ship: CityShipSilhouette,
  theme: CityStyleTheme
) {
  ctx.save();
  ctx.translate(ship.x, ship.y);
  ctx.rotate(ship.angle);

  // Water wake ripples around hull
  ctx.strokeStyle = theme.waterRipple;
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.ellipse(0, 0, ship.length * 0.68, ship.beam * 0.82, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Wooden hull silhouette
  const hl = ship.length * 0.5;
  const hb = ship.beam * 0.5;
  ctx.beginPath();
  ctx.moveTo(hl, 0);
  ctx.quadraticCurveTo(hl * 0.35, hb, -hl * 0.78, hb * 0.72);
  ctx.lineTo(-hl, 0);
  ctx.lineTo(-hl * 0.78, -hb * 0.72);
  ctx.quadraticCurveTo(hl * 0.35, -hb, hl, 0);
  ctx.closePath();
  ctx.fillStyle = theme.isDark ? '#8b6f4e' : '#6c492b';
  ctx.fill();
  ctx.strokeStyle = theme.ink;
  ctx.lineWidth = 0.9;
  ctx.stroke();

  // Mast & yard / sail
  if (ship.kind !== 'barge') {
    ctx.beginPath();
    ctx.moveTo(-1, -hb * 1.45);
    ctx.quadraticCurveTo(3.8, 0, -1, hb * 1.45);
    ctx.strokeStyle = theme.isDark ? '#fde68a' : '#f5ebd6';
    ctx.lineWidth = ship.kind === 'caravel' ? 2.4 : 2.0;
    ctx.stroke();
    ctx.strokeStyle = theme.ink;
    ctx.lineWidth = 0.7;
    ctx.stroke();
  } else {
    ctx.fillStyle = theme.isDark ? '#a68967' : '#a88358';
    ctx.fillRect(-hl * 0.4, -hb * 0.45, hl * 0.8, hb * 0.9);
  }
  ctx.restore();
}

export function drawCompassRose(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  theme: CityStyleTheme = CITY_STYLE_THEMES.vellum
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = theme.ink;
  ctx.fillStyle = theme.ink;
  ctx.lineWidth = 1.25;

  // Soft parchment backing disk
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.08, 0, Math.PI * 2);
  ctx.fillStyle = theme.isDark ? 'rgba(12, 31, 49, 0.82)' : 'rgba(246, 238, 218, 0.82)';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, r * 0.76, 0, Math.PI * 2);
  ctx.stroke();

  // Minor diagonal points
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.rotate(Math.PI / 4 + (i * Math.PI) / 2);
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.7);
    ctx.lineTo(r * 0.1, 0);
    ctx.lineTo(-r * 0.1, 0);
    ctx.closePath();
    ctx.fillStyle = theme.inkMuted;
    ctx.fill();
    ctx.restore();
  }

  // Cardinal 4 points
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 2);
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.96);
    ctx.lineTo(r * 0.17, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fillStyle = i === 0 ? '#9a3412' : theme.ink;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(0, -r * 0.96);
    ctx.lineTo(-r * 0.17, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fillStyle = theme.frameBg;
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  ctx.font = 'bold 11px Cinzel, Georgia, serif';
  ctx.fillStyle = theme.ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('N', 0, -r - 9);
  ctx.restore();
}

export function renderCityBlueprint(
  ctx: CanvasRenderingContext2D,
  city: CityBlueprint,
  opts: CityRenderOptions
) {
  const { width, height, palette } = city;
  const theme = CITY_STYLE_THEMES[opts.stylePreset] || CITY_STYLE_THEMES.vellum;
  const isTopo = opts.lens === 'topography';
  const isTrade = opts.lens === 'trade';
  const isDefense = opts.lens === 'defense';

  // 1. Climate & Theme Ground Gradient
  const useClimateGround = opts.stylePreset === 'vellum' || opts.stylePreset === 'watercolor';
  const g0 = useClimateGround ? mixHex(palette.groundBase, theme.groundStops[0], 0.45) : theme.groundStops[0];
  const g1 = useClimateGround ? mixHex(palette.groundMid, theme.groundStops[1], 0.45) : theme.groundStops[1];
  const g2 = useClimateGround ? mixHex(palette.groundEdge, theme.groundStops[2], 0.45) : theme.groundStops[2];

  const grad = ctx.createRadialGradient(
    city.center.x,
    city.center.y,
    55,
    city.center.x,
    city.center.y,
    Math.max(width, height) * 0.72
  );
  grad.addColorStop(0, g0);
  grad.addColorStop(0.55, g1);
  grad.addColorStop(1, g2);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Tactile Paper Tooth / Grain Overlay
  const grain = getPaperGrainPattern(ctx, opts.stylePreset);
  if (grain) {
    ctx.save();
    ctx.fillStyle = grain;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  // Elevation Contours & Cartographic Slope Hachures
  if (city.contours && city.contours.length > 0) {
    city.contours.forEach((contour, idx) => {
      if (contour.polygon.length < 3) return;
      drawPolygonPath(ctx, contour.polygon);
      if (isTopo) {
        ctx.fillStyle = contour.isUpland
          ? `rgba(180, 120, 62, ${0.13 + idx * 0.05})`
          : `rgba(125, 110, 82, ${0.07 + idx * 0.03})`;
        ctx.fill();
        ctx.strokeStyle = contour.isUpland ? 'rgba(135, 80, 32, 0.72)' : 'rgba(92, 74, 52, 0.5)';
        ctx.lineWidth = 1.35;
        ctx.stroke();

        const topPt = contour.polygon.reduce(
          (best, pt) => (pt.y < best.y ? pt : best),
          contour.polygon[0]
        );
        ctx.save();
        ctx.font = 'bold 9.5px monospace';
        ctx.fillStyle = theme.ink;
        ctx.textAlign = 'center';
        ctx.fillText(contour.label, topPt.x, Math.max(14, topPt.y - 4));
        ctx.restore();
      } else {
        ctx.strokeStyle = theme.isDark ? 'rgba(142, 197, 235, 0.14)' : 'rgba(92, 74, 52, 0.14)';
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }

      // Engraved military-survey slope hachure ticks along upland scarps
      if (contour.isUpland || isTopo) {
        const cCx = contour.polygon.reduce((s, p) => s + p.x, 0) / contour.polygon.length;
        const cCy = contour.polygon.reduce((s, p) => s + p.y, 0) / contour.polygon.length;
        ctx.save();
        ctx.strokeStyle = isTopo
          ? 'rgba(120, 65, 22, 0.42)'
          : theme.isDark
          ? 'rgba(142, 197, 235, 0.15)'
          : 'rgba(92, 74, 52, 0.18)';
        ctx.lineWidth = isTopo ? 0.9 : 0.65;
        for (let vi = 0; vi < contour.polygon.length; vi += 2) {
          const vp = contour.polygon[vi];
          const outAng = Math.atan2(vp.y - cCy, vp.x - cCx);
          const tickLen = isTopo ? 5.5 : 3.8;
          ctx.beginPath();
          ctx.moveTo(vp.x, vp.y);
          ctx.lineTo(vp.x + Math.cos(outAng) * tickLen, vp.y + Math.sin(outAng) * tickLen);
          ctx.stroke();
        }
        ctx.restore();
      }
    });
  }

  // Survey Grid
  if (opts.showGrid || opts.stylePreset === 'blueprint') {
    ctx.save();
    ctx.strokeStyle =
      opts.stylePreset === 'blueprint'
        ? opts.showGrid
          ? 'rgba(142, 197, 235, 0.18)'
          : 'rgba(142, 197, 235, 0.09)'
        : 'rgba(92, 74, 52, 0.12)';
    ctx.lineWidth = 0.75;
    for (let x = 0; x <= width; x += 50) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 0; y <= height; y += 50) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 2. Quilted Farmland Strips, Furrows & Hedgerow Scrub
  for (const f of city.fields) {
    if (f.polygon.length < 3) continue;
    drawPolygonPath(ctx, f.polygon);
    ctx.fillStyle = theme.isDark
      ? mixHex(f.fillColor, '#193b52', 0.75)
      : opts.stylePreset === 'copperplate'
      ? mixHex(f.fillColor, '#dfd6bf', 0.55)
      : f.fillColor;
    ctx.globalAlpha = isTopo ? theme.fieldOpacity * 0.55 : theme.fieldOpacity;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = theme.isDark ? 'rgba(120, 185, 225, 0.25)' : 'rgba(92, 98, 62, 0.36)';
    ctx.lineWidth = 0.9;
    ctx.stroke();

    if (f.kind === 'crop') {
      const cx = f.polygon.reduce((s, p) => s + p.x, 0) / f.polygon.length;
      const cy = f.polygon.reduce((s, p) => s + p.y, 0) / f.polygon.length;
      ctx.save();
      ctx.beginPath();
      drawPolygonPath(ctx, f.polygon);
      ctx.clip();
      ctx.strokeStyle = theme.isDark ? 'rgba(140, 200, 235, 0.15)' : 'rgba(102, 92, 56, 0.22)';
      ctx.lineWidth = 0.7;
      const cos = Math.cos(f.furrowAngle);
      const sin = Math.sin(f.furrowAngle);
      for (let off = -42; off <= 42; off += 6) {
        const ox = -sin * off;
        const oy = cos * off;
        ctx.beginPath();
        ctx.moveTo(cx + ox - cos * 60, cy + oy - sin * 60);
        ctx.lineTo(cx + ox + cos * 60, cy + oy + sin * 60);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // Orderly Orchard Tree Dots
  if (opts.showFoliage && city.orchardTrees) {
    for (const ot of city.orchardTrees) {
      ctx.beginPath();
      ctx.arc(ot.x + 0.8, ot.y + 0.8, ot.r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(30, 24, 16, 0.16)';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(ot.x, ot.y, ot.r, 0, Math.PI * 2);
      ctx.fillStyle = theme.isDark ? '#2a6b6e' : palette.foliageColors[0];
      ctx.fill();
      ctx.strokeStyle = theme.isDark ? '#7ac6bd' : palette.foliageStroke;
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }
  }

  // Woodland Flora Clusters
  if (opts.showFoliage) {
    for (let i = 0; i < city.treeClusters.length; i++) {
      const t = city.treeClusters[i];
      const fColor =
        palette.foliageColors[i % Math.max(1, palette.foliageColors.length)] || '#7b8d56';
      drawFloraCluster(
        ctx,
        t.x,
        t.y,
        t.r,
        palette.floraKind,
        fColor,
        palette.foliageStroke,
        theme.isDark
      );
    }
  }

  // 3. Level 3 Moat Ring (drawn under walls & bridges)
  if (city.moatLoop.length >= 3) {
    drawPolygonPath(ctx, city.moatLoop);
    ctx.strokeStyle = theme.waterFill;
    ctx.lineWidth = isDefense ? 13 : 11;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.strokeStyle = isDefense ? '#1d4ed8' : theme.waterStroke;
    ctx.lineWidth = isDefense ? 1.8 : 1.25;
    ctx.stroke();
  }

  // 3B. Geographic Wetland Marsh Pools & Desert Oasis Spring
  if (city.marshPools && city.marshPools.length > 0) {
    for (const mp of city.marshPools) {
      ctx.save();
      ctx.translate(mp.x, mp.y);
      ctx.rotate(mp.angle);
      ctx.beginPath();
      ctx.ellipse(0, 0, mp.rx, mp.ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = theme.isDark ? 'rgba(42, 108, 128, 0.48)' : 'rgba(96, 138, 132, 0.48)';
      ctx.fill();
      ctx.strokeStyle = theme.waterStroke;
      ctx.lineWidth = 0.9;
      ctx.stroke();
      // Subtle marsh reed strokes
      ctx.strokeStyle = theme.isDark ? 'rgba(130, 198, 162, 0.55)' : 'rgba(72, 92, 54, 0.55)';
      ctx.lineWidth = 0.85;
      for (let r = -2; r <= 2; r++) {
        const rx = r * (mp.rx * 0.28);
        ctx.beginPath();
        ctx.moveTo(rx, -mp.ry * 0.2);
        ctx.lineTo(rx - 1.5, -mp.ry * 0.75);
        ctx.moveTo(rx + 2, -mp.ry * 0.15);
        ctx.lineTo(rx + 3.2, -mp.ry * 0.65);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  if (city.oasisPool) {
    const op = city.oasisPool;
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(op.x, op.y, op.rx + 5, op.ry + 4, 0, 0, Math.PI * 2);
    ctx.fillStyle = theme.isDark ? 'rgba(46, 102, 74, 0.45)' : 'rgba(122, 152, 82, 0.45)';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(op.x, op.y, op.rx, op.ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = theme.waterFill;
    ctx.fill();
    ctx.strokeStyle = theme.waterStroke;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(op.x - 3, op.y - 2, op.rx * 0.62, op.ry * 0.56, 0, 0, Math.PI * 2);
    ctx.strokeStyle = theme.waterRipple;
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.restore();
  }

  // 4. Coastal Water with Rich Bathymetry, Shoreline Ripples, Piers & Rivers
  if (city.hasCoastalWater && city.waterPolygon.length >= 3) {
    // Foreshore beach/gravel halo along coast
    drawPolygonPath(ctx, city.waterPolygon);
    ctx.strokeStyle = theme.shoreSand;
    ctx.lineWidth = 9.5;
    ctx.stroke();

    // Base sea fill + 3-zone bathymetric depth gradient (shoal -> coastal -> deep)
    drawPolygonPath(ctx, city.waterPolygon);
    ctx.fillStyle = theme.waterFill;
    ctx.fill();

    ctx.save();
    drawPolygonPath(ctx, city.waterPolygon);
    ctx.clip();

    const waterGrad = ctx.createRadialGradient(
      city.center.x,
      city.center.y,
      city.parishRadius * 0.32,
      city.center.x,
      city.center.y,
      Math.max(width, height) * 0.66
    );
    waterGrad.addColorStop(0, mixHex(theme.waterFill, '#dff4fa', theme.isDark ? 0.08 : 0.28));
    waterGrad.addColorStop(0.45, theme.waterFill);
    waterGrad.addColorStop(1, theme.waterDeep);
    ctx.fillStyle = waterGrad;
    ctx.fillRect(0, 0, width, height);

    // Concentric engraved shoreline ripple rings (calmer for freshwater lakes)
    const isCalmLake = city.waterKind === 'lake';
    const rippleBands = isCalmLake
      ? ([
          [1, 6],
          [2, 14],
        ] as const)
      : ([
          [1, 6],
          [2, 16],
          [3, 28],
        ] as const);
    for (const [ri, rw] of rippleBands) {
      drawPolygonPath(ctx, city.waterPolygon);
      ctx.strokeStyle = theme.waterRipple;
      ctx.globalAlpha = (isCalmLake ? 0.62 : 0.78) - ri * 0.17;
      ctx.lineWidth = rw;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Subtle engraved wave hatches across open sea & inland seas
    if (!isCalmLake) {
      ctx.strokeStyle = theme.isDark ? 'rgba(145, 210, 248, 0.18)' : 'rgba(255, 252, 245, 0.24)';
      ctx.lineWidth = 0.95;
      const stepY = city.waterKind === 'inland_sea' ? 20 : 15;
      for (let y = 10; y < height; y += stepY) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }
    }
    ctx.restore();

    // Crisp coastline ink border
    drawPolygonPath(ctx, city.waterPolygon);
    ctx.strokeStyle = theme.waterStroke;
    ctx.lineWidth = isCalmLake ? 2.0 : 2.5;
    ctx.stroke();
  }

  for (const rPoly of city.riverPolygons) {
    if (rPoly.length < 3) continue;
    // Soft riverbank embankment
    drawPolygonPath(ctx, rPoly);
    ctx.strokeStyle = theme.shoreSand;
    ctx.lineWidth = 5.4;
    ctx.stroke();

    drawPolygonPath(ctx, rPoly);
    ctx.fillStyle = theme.waterFill;
    ctx.fill();

    ctx.save();
    drawPolygonPath(ctx, rPoly);
    ctx.clip();
    drawPolygonPath(ctx, rPoly);
    ctx.strokeStyle = theme.waterDeep;
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 10;
    ctx.stroke();
    ctx.globalAlpha = 0.7;
    ctx.strokeStyle = theme.waterRipple;
    ctx.lineWidth = 3.5;
    ctx.stroke();
    ctx.restore();

    drawPolygonPath(ctx, rPoly);
    ctx.strokeStyle = theme.waterStroke;
    ctx.lineWidth = 1.85;
    ctx.stroke();
  }

  // Automatic Harbor Breakwater Mole & Waterfront Piers/Jetties
  if (city.harborBreakwater && city.harborBreakwater.length >= 2) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(city.harborBreakwater[0].x, city.harborBreakwater[0].y);
    for (let i = 1; i < city.harborBreakwater.length; i++) {
      ctx.lineTo(city.harborBreakwater[i].x, city.harborBreakwater[i].y);
    }
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = theme.wallOutline;
    ctx.lineWidth = 8.4;
    ctx.stroke();
    ctx.strokeStyle = theme.wallStone;
    ctx.lineWidth = 5.4;
    ctx.stroke();

    // Sea-beacon turret at tip of breakwater mole
    const tip = city.harborBreakwater[city.harborBreakwater.length - 1];
    ctx.beginPath();
    ctx.arc(tip.x, tip.y, 5.2, 0, Math.PI * 2);
    ctx.fillStyle = theme.wallStone;
    ctx.fill();
    ctx.strokeStyle = theme.wallOutline;
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(tip.x, tip.y, 2.2, 0, Math.PI * 2);
    ctx.fillStyle = '#d97706';
    ctx.fill();
    ctx.restore();
  }

  if (city.waterfrontPiers && city.waterfrontPiers.length > 0) {
    for (const pier of city.waterfrontPiers) {
      if (pier.length < 3) continue;
      drawPolygonPath(ctx, pier);
      ctx.fillStyle = isTrade ? '#d97706' : city.harborLevel >= 2 ? theme.wallStone : theme.wallTimber;
      ctx.fill();
      ctx.strokeStyle = theme.ink;
      ctx.lineWidth = 0.95;
      ctx.stroke();
    }
  }

  // Downstream River Flow Chevrons
  if (city.hasRiver && city.riverPolygons.length > 0) {
    const rPoly = city.riverPolygons[0];
    if (rPoly.length >= 6) {
      const half = Math.floor(rPoly.length / 2);
      ctx.save();
      ctx.fillStyle = isTopo ? '#1e40af' : theme.isDark ? '#7dd3fc' : 'rgba(30, 58, 95, 0.55)';
      ctx.strokeStyle = isTopo ? '#1e40af' : theme.isDark ? '#7dd3fc' : 'rgba(30, 58, 95, 0.55)';
      ctx.lineWidth = isTopo ? 1.6 : 1.1;
      for (const frac of [0.22, 0.5, 0.78]) {
        const idx = Math.max(1, Math.min(half - 2, Math.floor(frac * half)));
        const pA = rPoly[idx];
        const pB = rPoly[rPoly.length - 1 - idx];
        if (!pA || !pB) continue;
        const mx = (pA.x + pB.x) * 0.5;
        const my = (pA.y + pB.y) * 0.5;
        const len = isTopo ? 16 : 11;
        const sx = mx - Math.cos(city.riverFlowAngle) * len * 0.5;
        const sy = my - Math.sin(city.riverFlowAngle) * len * 0.5;
        const ex = mx + Math.cos(city.riverFlowAngle) * len * 0.5;
        const ey = my + Math.sin(city.riverFlowAngle) * len * 0.5;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(ex, ey);
        ctx.stroke();
        drawArrowHead(ctx, ex, ey, city.riverFlowAngle, isTopo ? 6.5 : 4.5);
      }
      ctx.restore();
    }
  }

  // Moored Ships & River Barges
  for (const ship of city.ships || []) {
    drawShipSilhouette(ctx, ship, theme);
  }

  // 5. Arterial Highways, Secondary Streets, Quaysides, Canals & Market Plaza (2-pass seamless intersections)
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const streetRoads = city.roads.filter((r) => r.kind !== 'canal' && !r.isCanal);
  const canalRoads = city.roads.filter((r) => r.kind === 'canal' || r.isCanal);

  // Pass 1: Outer road casings
  for (const road of streetRoads) {
    if (road.points.length < 2) continue;
    ctx.beginPath();
    ctx.moveTo(road.points[0].x, road.points[0].y);
    for (let i = 1; i < road.points.length; i++) {
      ctx.lineTo(road.points[i].x, road.points[i].y);
    }
    if (isTrade && road.kind === 'artery') {
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = road.width + 4.2;
    } else {
      ctx.strokeStyle = theme.roadEdge;
      ctx.lineWidth = road.width + 2.2;
    }
    ctx.stroke();
  }

  // Pass 2: Inner road fills (clean merged intersections with zero dark seams)
  for (const road of streetRoads) {
    if (road.points.length < 2) continue;
    ctx.beginPath();
    ctx.moveTo(road.points[0].x, road.points[0].y);
    for (let i = 1; i < road.points.length; i++) {
      ctx.lineTo(road.points[i].x, road.points[i].y);
    }
    if (isTrade && road.kind === 'artery') {
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = road.width + 0.8;
    } else {
      ctx.strokeStyle = theme.roadFill;
      ctx.lineWidth = road.width;
    }
    ctx.stroke();

    // Subtle cobbled crown stitch on grand arteries and waterfront quaysides
    if ((road.kind === 'artery' || road.kind === 'quayside') && !isTrade) {
      ctx.save();
      ctx.setLineDash([2.5, 6.5]);
      ctx.strokeStyle = theme.isDark ? 'rgba(135, 195, 238, 0.22)' : 'rgba(122, 98, 68, 0.22)';
      ctx.lineWidth = 0.85;
      ctx.stroke();
      ctx.restore();
    }
  }

  // Hydraulic Mill-Race Canals (stone embankment + water channel)
  if (opts.showWaterworks !== false && canalRoads.length > 0) {
    for (const canal of canalRoads) {
      if (canal.points.length < 2) continue;
      ctx.beginPath();
      ctx.moveTo(canal.points[0].x, canal.points[0].y);
      for (let i = 1; i < canal.points.length; i++) {
        ctx.lineTo(canal.points[i].x, canal.points[i].y);
      }
      ctx.strokeStyle = theme.waterStroke;
      ctx.lineWidth = canal.width + 2.4;
      ctx.stroke();

      ctx.strokeStyle = theme.waterFill;
      ctx.lineWidth = canal.width;
      ctx.stroke();

      ctx.save();
      ctx.setLineDash([4, 5]);
      ctx.strokeStyle = theme.waterRipple;
      ctx.lineWidth = 1.1;
      ctx.stroke();
      ctx.restore();
    }
  }

  // Custom Public Squares / Parks
  for (const cp of city.customPlazas || []) {
    if (cp.length < 3) continue;
    drawPolygonPath(ctx, cp);
    ctx.fillStyle = theme.plazaFill;
    ctx.fill();
    ctx.strokeStyle = theme.plazaStroke;
    ctx.lineWidth = 1.3;
    ctx.stroke();
  }

  // Central Market Plaza with miniature market stalls & market cross
  if (city.marketPlaza.length >= 3) {
    if (isTrade) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(city.center.x, city.center.y, 44 + city.marketLevel * 14, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(217, 119, 6, 0.16)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(180, 83, 9, 0.55)';
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();
    }
    drawPolygonPath(ctx, city.marketPlaza);
    ctx.fillStyle = isTrade ? '#fef3c7' : theme.plazaFill;
    ctx.fill();
    ctx.strokeStyle = isTrade ? '#b45309' : theme.plazaStroke;
    ctx.lineWidth = isTrade ? 2.2 : 1.55;
    ctx.stroke();

    // Miniature market canopy stalls & fountain
    if (city.marketLevel > 0) {
      const stallCount = Math.min(6, 2 + city.marketLevel);
      for (let i = 0; i < stallCount; i++) {
        const sa = (i / stallCount) * Math.PI * 2 + 0.4;
        const sr = 12 + city.marketLevel * 2.5;
        const sx = city.center.x + Math.cos(sa) * sr;
        const sy = city.center.y + Math.sin(sa) * sr;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(sa + Math.PI * 0.5);
        ctx.fillStyle = i % 2 === 0 ? '#b45309' : '#991b1b';
        ctx.fillRect(-3.8, -1.8, 7.6, 3.6);
        ctx.strokeStyle = theme.ink;
        ctx.lineWidth = 0.55;
        ctx.strokeRect(-3.8, -1.8, 7.6, 3.6);
        ctx.restore();
      }
      ctx.beginPath();
      ctx.arc(city.center.x, city.center.y, 4.4, 0, Math.PI * 2);
      ctx.fillStyle = theme.wallStone;
      ctx.fill();
      ctx.strokeStyle = theme.ink;
      ctx.lineWidth = 1.1;
      ctx.stroke();
    }
  }

  // Masonry Arch Bridges with Cutwater Piers & Engraved Arch Parapets
  for (const br of city.bridges) {
    ctx.save();
    ctx.translate(br.center.x, br.center.y);
    ctx.rotate(br.angle);
    // Upstream/downstream pier shadows
    ctx.fillStyle = theme.inkMuted;
    ctx.beginPath();
    ctx.arc(-br.length * 0.2, -br.width * 0.55, 2.3, 0, Math.PI * 2);
    ctx.arc(br.length * 0.2, -br.width * 0.55, 2.3, 0, Math.PI * 2);
    ctx.arc(-br.length * 0.2, br.width * 0.55, 2.3, 0, Math.PI * 2);
    ctx.arc(br.length * 0.2, br.width * 0.55, 2.3, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = isTrade ? '#e7d5b2' : theme.roadFill;
    ctx.fillRect(-br.length * 0.5, -br.width * 0.5, br.length, br.width);
    ctx.strokeStyle = isTrade ? '#92400e' : theme.ink;
    ctx.lineWidth = 1.65;
    ctx.beginPath();
    ctx.moveTo(-br.length * 0.5, -br.width * 0.5);
    ctx.lineTo(br.length * 0.5, -br.width * 0.5);
    ctx.moveTo(-br.length * 0.5, br.width * 0.5);
    ctx.lineTo(br.length * 0.5, br.width * 0.5);
    ctx.stroke();

    // Subtle stone parapet rib ticks along bridge edge
    ctx.strokeStyle = theme.inkMuted;
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    for (let sx = -br.length * 0.32; sx <= br.length * 0.32; sx += 5.5) {
      ctx.moveTo(sx, -br.width * 0.5);
      ctx.lineTo(sx, -br.width * 0.5 + 1.8);
      ctx.moveTo(sx, br.width * 0.5);
      ctx.lineTo(sx, br.width * 0.5 - 1.8);
    }
    ctx.stroke();
    ctx.restore();
  }

  // 5B. Civic Waterworks (Public Fountains, Cisterns, Wells, Watermills & Aqueducts)
  if (opts.showWaterworks !== false && city.waterworks && city.waterworks.length > 0) {
    const aqPiers = city.waterworks.filter((w) => w.kind === 'aqueduct_arch');
    if (aqPiers.length >= 2) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(aqPiers[0].x, aqPiers[0].y);
      for (let i = 1; i < aqPiers.length; i++) {
        ctx.lineTo(aqPiers[i].x, aqPiers[i].y);
      }
      ctx.strokeStyle = theme.wallOutline;
      ctx.lineWidth = 3.2;
      ctx.stroke();
      ctx.strokeStyle = theme.waterFill;
      ctx.lineWidth = 1.3;
      ctx.stroke();
      ctx.restore();
    }

    for (const ww of city.waterworks) {
      ctx.save();
      ctx.translate(ww.x, ww.y);
      if (ww.kind === 'fountain') {
        ctx.beginPath();
        ctx.arc(0, 0, ww.radius + 1.2, 0, Math.PI * 2);
        ctx.fillStyle = theme.wallStone;
        ctx.fill();
        ctx.strokeStyle = theme.ink;
        ctx.lineWidth = 1.1;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, ww.radius * 0.68, 0, Math.PI * 2);
        ctx.fillStyle = theme.waterFill;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(0, 0, 1.3, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
      } else if (ww.kind === 'cistern') {
        ctx.fillStyle = theme.wallStone;
        ctx.strokeStyle = theme.ink;
        ctx.lineWidth = 1.0;
        ctx.fillRect(-ww.radius, -ww.radius * 0.78, ww.radius * 2, ww.radius * 1.56);
        ctx.strokeRect(-ww.radius, -ww.radius * 0.78, ww.radius * 2, ww.radius * 1.56);
        ctx.fillStyle = theme.waterFill;
        ctx.fillRect(-ww.radius * 0.7, -ww.radius * 0.48, ww.radius * 1.4, ww.radius * 0.96);
      } else if (ww.kind === 'millwheel') {
        ctx.rotate(ww.angle || 0);
        ctx.fillStyle = theme.wallTimber;
        ctx.strokeStyle = theme.ink;
        ctx.lineWidth = 0.9;
        ctx.fillRect(-4.5, -4, 9, 6);
        ctx.strokeRect(-4.5, -4, 9, 6);
        ctx.beginPath();
        ctx.arc(0, 4.5, 3.2, 0, Math.PI * 2);
        ctx.fillStyle = theme.isDark ? '#785a3a' : '#8d643b';
        ctx.fill();
        ctx.stroke();
      } else if (ww.kind === 'aqueduct_arch') {
        ctx.beginPath();
        ctx.arc(0, 0, ww.radius, 0, Math.PI * 2);
        ctx.fillStyle = theme.wallStone;
        ctx.fill();
        ctx.strokeStyle = theme.wallOutline;
        ctx.lineWidth = 0.9;
        ctx.stroke();
      } else {
        // Civic well
        ctx.beginPath();
        ctx.arc(0, 0, ww.radius, 0, Math.PI * 2);
        ctx.fillStyle = theme.wallStone;
        ctx.fill();
        ctx.strokeStyle = theme.ink;
        ctx.lineWidth = 0.9;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, ww.radius * 0.48, 0, Math.PI * 2);
        ctx.fillStyle = theme.waterDeep;
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // 6. Citadel Inner Ward Perimeter
  if (city.citadelWardLoop.length >= 3) {
    drawPolygonPath(ctx, city.citadelWardLoop);
    ctx.fillStyle = isDefense ? 'rgba(220, 38, 38, 0.14)' : theme.citadelFill;
    ctx.fill();
    ctx.strokeStyle = isDefense ? '#991b1b' : theme.wallOutline;
    ctx.lineWidth = isDefense ? 3.8 : 3.2;
    ctx.stroke();
  }

  // 7. Piers & Harbor Quays (Slot-Driven)
  for (const sf of city.slotFeatures) {
    if (sf.piers) {
      for (const pier of sf.piers) {
        drawPolygonPath(ctx, pier);
        ctx.fillStyle = isTrade ? '#d97706' : sf.level >= 2 ? theme.wallStone : theme.wallTimber;
        ctx.fill();
        ctx.strokeStyle = theme.ink;
        ctx.lineWidth = 1.05;
        ctx.stroke();
      }
    }
    if (sf.courtyards) {
      for (const cy of sf.courtyards) {
        drawPolygonPath(ctx, cy);
        ctx.fillStyle = theme.plazaFill;
        ctx.fill();
        ctx.strokeStyle = theme.inkMuted;
        ctx.lineWidth = 1.1;
        ctx.stroke();
      }
    }
  }

  // 8. Two-Facet NW-Lit Urban Houses OR Ward Block Outlines Only
  if (!opts.outlineOnly) {
    ctx.save();
    if (isTopo || isDefense || isTrade) {
      ctx.globalAlpha = 0.78;
    }
    for (const h of city.houses) {
      drawTwoFacetBuilding(ctx, h, theme, undefined, h.isLandmark ? 1.15 : 0.85);
    }
    ctx.restore();
  } else {
    ctx.save();
    for (const wb of city.wardBlocks || []) {
      if (wb.polygon.length < 3) continue;
      drawPolygonPath(ctx, wb.polygon);
      ctx.fillStyle =
        wb.wardKind === 'suburb'
          ? theme.isDark
            ? 'rgba(130, 195, 240, 0.05)'
            : 'rgba(120, 96, 62, 0.07)'
          : theme.isDark
          ? 'rgba(130, 195, 240, 0.11)'
          : 'rgba(120, 96, 62, 0.13)';
      ctx.fill();
      ctx.strokeStyle = wb.wardKind === 'suburb' ? theme.inkMuted : theme.ink;
      ctx.lineWidth = wb.wardKind === 'suburb' ? 0.85 : 1.1;
      if (wb.wardKind === 'suburb') ctx.setLineDash([3, 2]);
      else ctx.setLineDash([]);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    // For unwalled towns/villages, draw a crisp urban boundary perimeter loop
    if (city.wallSegments.length === 0 && (city.urbanPerimeterLoops || []).length > 0) {
      for (const loop of city.urbanPerimeterLoops) {
        if (loop.length < 3) continue;
        drawPolygonPath(ctx, loop);
        ctx.strokeStyle = theme.wallOutline;
        ctx.lineWidth = 2.0;
        ctx.setLineDash([6, 4]);
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  // 9. Slot Landmarks & Buildable Empty Ward Plots
  for (const sf of city.slotFeatures) {
    const isHovered = opts.hoveredSlotId === sf.slotId;
    const isSelected = opts.selectedSlotId === sf.slotId;

    if (sf.level === 0 || opts.outlineOnly) {
      if (opts.showEmptyPlots || (opts.outlineOnly && sf.level > 0) || isHovered || isSelected) {
        drawPolygonPath(ctx, sf.plotPolygon);
        ctx.fillStyle =
          isHovered || isSelected
            ? 'rgba(217, 119, 6, 0.24)'
            : sf.level > 0
            ? 'rgba(180, 148, 92, 0.12)'
            : sf.isUnlocked
            ? 'rgba(180, 148, 92, 0.16)'
            : 'rgba(120, 113, 108, 0.08)';
        ctx.fill();
        ctx.save();
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle =
          isHovered || isSelected
            ? '#d97706'
            : sf.level > 0
            ? 'rgba(135, 92, 36, 0.72)'
            : sf.isUnlocked
            ? 'rgba(180, 130, 58, 0.78)'
            : 'rgba(120, 113, 108, 0.42)';
        ctx.lineWidth = isHovered || isSelected ? 2 : 1.1;
        ctx.stroke();
        ctx.restore();
      }
    } else {
      for (const st of sf.structures) {
        drawTwoFacetBuilding(
          ctx,
          st,
          theme,
          st.isRuined ? '#991b1b' : theme.ink,
          1.35
        );
      }
    }

    if (isHovered || isSelected) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(sf.center.x, sf.center.y, sf.boundsRadius + 6, 0, Math.PI * 2);
      ctx.strokeStyle = isSelected ? '#d97706' : '#f59e0b';
      ctx.lineWidth = isSelected ? 2.8 : 2;
      if (!isSelected) ctx.setLineDash([5, 3]);
      ctx.stroke();
      ctx.fillStyle = 'rgba(245, 158, 11, 0.14)';
      ctx.fill();
      ctx.restore();
    }
  }

  // 10. War Devastation Rubble Patches
  for (const rb of city.rubblePatches) {
    ctx.save();
    ctx.translate(rb.x, rb.y);
    ctx.rotate(rb.angle);
    ctx.fillStyle = 'rgba(54, 46, 40, 0.55)';
    ctx.beginPath();
    ctx.arc(0, 0, rb.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(92, 82, 74, 0.8)';
    ctx.fillRect(-rb.radius * 0.5, -2, 3, 3);
    ctx.fillRect(rb.radius * 0.2, 1, 2.5, 2.5);
    ctx.restore();
  }

  // 11. Defense Flanking Fire-Arcs (Defense Lens)
  if (isDefense && city.bastions.length > 0) {
    ctx.save();
    for (const bt of city.bastions) {
      if (bt.isBreached) continue;
      const fireRadius = bt.kind === 'star' ? 92 : bt.kind === 'round' ? 72 : 52;
      ctx.beginPath();
      ctx.moveTo(bt.x, bt.y);
      ctx.arc(bt.x, bt.y, fireRadius, bt.angle - 0.65, bt.angle + 0.65);
      ctx.closePath();
      ctx.fillStyle = 'rgba(220, 38, 38, 0.09)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(185, 28, 28, 0.34)';
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.restore();
  }

  // 12. Crenellated Curtain Walls, Bastions & Gatehouses
  for (const ws of city.wallSegments) {
    if (ws.isBreached) {
      const mx = (ws.a.x + ws.b.x) * 0.5;
      const my = (ws.a.y + ws.b.y) * 0.5;
      ctx.beginPath();
      ctx.moveTo(ws.a.x, ws.a.y);
      ctx.lineTo(ws.a.x + (mx - ws.a.x) * 0.45, ws.a.y + (my - ws.a.y) * 0.45);
      ctx.moveTo(ws.b.x, ws.b.y);
      ctx.lineTo(ws.b.x + (mx - ws.b.x) * 0.45, ws.b.y + (my - ws.b.y) * 0.45);
      ctx.strokeStyle = isDefense ? '#dc2626' : ws.tier === 1 ? theme.wallTimber : theme.inkMuted;
      ctx.lineWidth = ws.tier === 1 ? 3.2 : ws.isOuter ? 3.6 : 5;
      ctx.stroke();
      continue;
    }

    // Wall shadow
    ctx.save();
    ctx.translate(1.8, 1.8);
    ctx.beginPath();
    ctx.moveTo(ws.a.x, ws.a.y);
    ctx.lineTo(ws.b.x, ws.b.y);
    ctx.strokeStyle = 'rgba(20, 16, 10, 0.28)';
    ctx.lineWidth = ws.tier === 1 ? 4.6 : ws.isOuter ? 4.8 : 6.6;
    ctx.stroke();
    ctx.restore();

    // Outer casing ink
    ctx.beginPath();
    ctx.moveTo(ws.a.x, ws.a.y);
    ctx.lineTo(ws.b.x, ws.b.y);
    ctx.strokeStyle = isDefense ? '#7f1d1d' : theme.wallOutline;
    ctx.lineWidth = ws.tier === 1 ? 4.4 : ws.isOuter ? 4.6 : 6.6;
    ctx.stroke();

    // Inner stone/timber parapet walk
    ctx.beginPath();
    ctx.moveTo(ws.a.x, ws.a.y);
    ctx.lineTo(ws.b.x, ws.b.y);
    ctx.strokeStyle = isDefense ? '#efe4cc' : ws.tier === 1 ? theme.wallTimber : theme.wallStone;
    ctx.lineWidth = ws.tier === 1 ? 2.4 : ws.isOuter ? 2.6 : 3.9;
    ctx.stroke();

    // Subtle merlon / crenellation ticks on stone walls
    if (ws.tier >= 2 && !ws.isOuter) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(ws.a.x, ws.a.y);
      ctx.lineTo(ws.b.x, ws.b.y);
      ctx.setLineDash([2.5, 4.5]);
      ctx.strokeStyle = theme.wallOutline;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
    }
  }

  for (const bt of city.bastions) {
    if (bt.isBreached) {
      if (isDefense) {
        ctx.beginPath();
        ctx.arc(bt.x, bt.y, bt.radius + 3, 0, Math.PI * 2);
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
      continue;
    }
    ctx.save();
    ctx.translate(bt.x, bt.y);
    ctx.rotate(bt.angle);
    if (bt.kind === 'star') {
      drawPolygonPath(ctx, [
        { x: bt.radius * 1.38, y: 0 },
        { x: 0, y: bt.radius * 0.88 },
        { x: -bt.radius * 0.62, y: bt.radius * 0.5 },
        { x: -bt.radius * 0.62, y: -bt.radius * 0.5 },
        { x: 0, y: -bt.radius * 0.88 },
      ]);
      ctx.fillStyle = isDefense ? '#fef3c7' : theme.wallStone;
      ctx.fill();
      ctx.strokeStyle = isDefense ? '#991b1b' : theme.wallOutline;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(1.2, 1.2, bt.radius, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(20, 16, 10, 0.25)';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(0, 0, bt.radius, 0, Math.PI * 2);
      ctx.fillStyle = bt.kind === 'timber' ? theme.wallTimber : theme.wallStone;
      ctx.fill();
      ctx.strokeStyle = isDefense ? '#991b1b' : theme.wallOutline;
      ctx.lineWidth = 1.25;
      ctx.stroke();
    }
    ctx.restore();
  }

  for (const gh of city.gatehouses) {
    if (isDefense) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(gh.x, gh.y, 18, 0, Math.PI * 2);
      ctx.strokeStyle = gh.isBreached ? '#dc2626' : '#b45309';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }
    ctx.save();
    ctx.translate(gh.x, gh.y);
    ctx.rotate(gh.angle);
    const w = gh.tier >= 2 ? 12 : 8;
    const d = gh.tier >= 2 ? 14 : 10;
    ctx.fillStyle = gh.isBreached ? '#7f1d1d' : gh.tier === 1 ? theme.wallTimber : theme.wallStone;
    ctx.strokeStyle = theme.wallOutline;
    ctx.lineWidth = 1.4;
    ctx.fillRect(-d * 0.5, -w * 0.85, d, w * 0.5);
    ctx.strokeRect(-d * 0.5, -w * 0.85, d, w * 0.5);
    ctx.fillRect(-d * 0.5, w * 0.35, d, w * 0.5);
    ctx.strokeRect(-d * 0.5, w * 0.35, d, w * 0.5);
    ctx.restore();
  }

  // 13. Outgoing Trade & Maritime Corridors Overlay (Trade Lens)
  if (isTrade && city.tradeCorridors.length > 0) {
    ctx.save();
    for (const tc of city.tradeCorridors) {
      const startR = tc.isMaritime ? city.parishRadius * 0.86 : city.parishRadius * 0.92;
      const endR = Math.min(width, height) * 0.47;
      const sx = city.center.x + Math.cos(tc.angle) * startR;
      const sy = city.center.y + Math.sin(tc.angle) * startR;
      const ex = Math.max(48, Math.min(width - 48, city.center.x + Math.cos(tc.angle) * endR));
      const ey = Math.max(28, Math.min(height - 28, city.center.y + Math.sin(tc.angle) * endR));

      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.strokeStyle = tc.isMaritime ? '#0284c7' : '#b45309';
      ctx.lineWidth = tc.kind === 'Imperial Highway' ? 2.4 : 1.7;
      ctx.setLineDash([6, 4]);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = tc.isMaritime ? '#0284c7' : '#b45309';
      drawArrowHead(ctx, ex, ey, tc.angle, 7);

      const labelText = `${tc.isMaritime ? 'Sea' : '→'} ${tc.destinationName} (${tc.primaryGood})`;
      ctx.font = 'bold 9.5px Lora, Georgia, serif';
      const tw = ctx.measureText(labelText).width;
      const lx = Math.max(tw * 0.5 + 10, Math.min(width - tw * 0.5 - 10, ex));
      const ly = Math.max(18, Math.min(height - 14, ey - 10));
      ctx.fillStyle = 'rgba(245, 236, 214, 0.92)';
      ctx.fillRect(lx - tw * 0.5 - 5, ly - 8, tw + 10, 15);
      ctx.strokeStyle = tc.isMaritime ? '#0284c7' : '#b45309';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(lx - tw * 0.5 - 5, ly - 8, tw + 10, 15);
      ctx.fillStyle = tc.isMaritime ? '#0c4a6e' : '#451a03';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(labelText, lx, ly - 0.5);
    }
    ctx.restore();
  }

  // Topography Slope Vector Card
  if (isTopo) {
    ctx.save();
    const cx = width - 92;
    const cy = 62;
    ctx.fillStyle = theme.isDark ? 'rgba(12, 31, 49, 0.92)' : 'rgba(239, 229, 206, 0.92)';
    ctx.strokeStyle = theme.inkMuted;
    ctx.lineWidth = 1.1;
    ctx.fillRect(cx - 72, cy - 28, 144, 56);
    ctx.strokeRect(cx - 72, cy - 28, 144, 56);

    const ax = cx - 42;
    const ay = cy;
    const sx = ax - Math.cos(city.slopeAngle) * 14;
    const sy = ay - Math.sin(city.slopeAngle) * 14;
    const ex = ax + Math.cos(city.slopeAngle) * 14;
    const ey = ay + Math.sin(city.slopeAngle) * 14;
    ctx.strokeStyle = '#d97706';
    ctx.fillStyle = '#d97706';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    drawArrowHead(ctx, ex, ey, city.slopeAngle, 6);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = 'bold 10px monospace';
    ctx.fillStyle = theme.ink;
    ctx.fillText(`ELEV ${city.elevationMeters}m`, cx - 18, cy - 5);
    ctx.font = '10px monospace';
    ctx.fillStyle = theme.inkMuted;
    ctx.fillText(`SLOPE ${city.slopeGradePct}% ${city.slopeAspectLabel}`, cx - 18, cy + 11);
    ctx.restore();
  }

  // 13B. Interactive Hover & Selection Highlights for Non-Slot Map Parts
  const drawFeatureHighlight = (
    feat: CityFeatureSelection | null | undefined,
    isSelected: boolean
  ) => {
    if (!feat || feat.kind === 'slot') return;
    const strokeCol = isSelected ? '#f59e0b' : '#fbbf24';
    const fillCol = isSelected ? 'rgba(245, 158, 11, 0.24)' : 'rgba(251, 191, 36, 0.16)';
    ctx.save();
    ctx.strokeStyle = strokeCol;
    ctx.fillStyle = fillCol;
    ctx.lineWidth = isSelected ? 2.6 : 1.8;
    if (!isSelected) ctx.setLineDash([5, 3]);

    if (feat.kind === 'house') {
      const h = city.houses.find((item) => item.id === feat.id);
      if (h) {
        if (h.isCircular && h.radius) {
          ctx.beginPath();
          ctx.arc(h.center.x, h.center.y, h.radius + 3.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        } else if (h.polygon.length >= 3) {
          drawPolygonPath(ctx, h.polygon);
          ctx.fill();
          ctx.stroke();
        }
      }
    } else if (feat.kind === 'district') {
      const d = (city.districts || []).find((item) => item.id === feat.id);
      if (d) {
        const matchQuarter =
          d.kind === 'noble_quarters'
            ? 'noble'
            : d.kind === 'living_quarters'
            ? 'burgher'
            : d.kind === 'commons'
            ? 'commons'
            : null;
        if (d.kind === 'parish_rural') {
          for (const f of city.fields) {
            if ((f.districtId === d.id || !f.districtId) && f.polygon.length >= 3) {
              drawPolygonPath(ctx, f.polygon);
              ctx.fillStyle = isSelected ? 'rgba(245, 158, 11, 0.22)' : 'rgba(251, 191, 36, 0.14)';
              ctx.fill();
              ctx.strokeStyle = strokeCol;
              ctx.lineWidth = isSelected ? 1.5 : 1.1;
              ctx.stroke();
            }
          }
        } else {
          for (const h of city.houses) {
            const matchesDistrict = h.districtId
              ? h.districtId === d.id
              : matchQuarter !== null && h.quarterType === matchQuarter;
            if (matchesDistrict && h.polygon.length >= 3) {
              drawPolygonPath(ctx, h.polygon);
              ctx.fillStyle = isSelected ? 'rgba(245, 158, 11, 0.22)' : 'rgba(251, 191, 36, 0.14)';
              ctx.fill();
              ctx.strokeStyle = strokeCol;
              ctx.lineWidth = isSelected ? 1.5 : 1.1;
              ctx.stroke();
            }
          }
        }
        ctx.beginPath();
        ctx.arc(d.center.x, d.center.y, 44, 0, Math.PI * 2);
        ctx.fillStyle = isSelected ? 'rgba(245, 158, 11, 0.12)' : 'rgba(251, 191, 36, 0.08)';
        ctx.fill();
        ctx.strokeStyle = strokeCol;
        ctx.lineWidth = isSelected ? 2.4 : 1.8;
        ctx.stroke();
      }
    } else if (feat.kind === 'plaza' && city.marketPlaza.length >= 3) {
      drawPolygonPath(ctx, city.marketPlaza);
      ctx.fill();
      ctx.stroke();
    } else if (feat.kind === 'custom_plaza') {
      const idx = Number(feat.id.replace('custom_plaza_', ''));
      const cp = (city.customPlazas || [])[idx];
      if (cp && cp.length >= 3) {
        drawPolygonPath(ctx, cp);
        ctx.fill();
        ctx.stroke();
      }
    } else if (feat.kind === 'citadel' && city.citadelWardLoop.length >= 3) {
      drawPolygonPath(ctx, city.citadelWardLoop);
      ctx.fill();
      ctx.stroke();
    } else if (feat.kind === 'gatehouse') {
      const gh = city.gatehouses.find((item) => item.id === feat.id);
      if (gh) {
        ctx.beginPath();
        ctx.arc(gh.x, gh.y, 17, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    } else if (feat.kind === 'bastion') {
      const bt = city.bastions.find((item) => item.id === feat.id);
      if (bt) {
        ctx.beginPath();
        ctx.arc(bt.x, bt.y, bt.radius + 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    } else if (feat.kind === 'bridge') {
      const br = city.bridges.find((item) => item.id === feat.id);
      if (br) {
        ctx.beginPath();
        ctx.arc(br.center.x, br.center.y, Math.max(br.length, br.width) * 0.65 + 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    } else if (feat.kind === 'ship') {
      const ship = (city.ships || []).find((item) => item.id === feat.id);
      if (ship) {
        ctx.beginPath();
        ctx.arc(ship.x, ship.y, ship.length * 0.68 + 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    } else if (feat.kind === 'road') {
      const r = city.roads.find((item) => item.id === feat.id);
      if (r && r.points.length >= 2) {
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(r.points[0].x, r.points[0].y);
        for (let i = 1; i < r.points.length; i++) {
          ctx.lineTo(r.points[i].x, r.points[i].y);
        }
        ctx.strokeStyle = isSelected ? 'rgba(245, 158, 11, 0.72)' : 'rgba(251, 191, 36, 0.55)';
        ctx.lineWidth = r.width + 6;
        ctx.stroke();
      }
    } else if (feat.kind === 'field') {
      const f = city.fields.find((item) => item.id === feat.id);
      if (f && f.polygon.length >= 3) {
        drawPolygonPath(ctx, f.polygon);
        ctx.fill();
        ctx.stroke();
      }
    } else if (feat.kind === 'river') {
      const idx = Number(feat.id.replace('river_', ''));
      const rp = city.riverPolygons[idx];
      if (rp && rp.length >= 3) {
        drawPolygonPath(ctx, rp);
        ctx.fillStyle = isSelected ? 'rgba(56, 189, 248, 0.25)' : 'rgba(56, 189, 248, 0.16)';
        ctx.strokeStyle = isSelected ? '#0ea5e9' : '#38bdf8';
        ctx.fill();
        ctx.stroke();
      }
    } else if (feat.kind === 'water' && city.hasCoastalWater && city.waterPolygon.length >= 3) {
      drawPolygonPath(ctx, city.waterPolygon);
      ctx.fillStyle = isSelected ? 'rgba(56, 189, 248, 0.18)' : 'rgba(56, 189, 248, 0.1)';
      ctx.strokeStyle = isSelected ? '#0ea5e9' : '#38bdf8';
      ctx.fill();
      ctx.stroke();
    } else if (feat.kind === 'pin') {
      const pf = (city.pinFeatures || []).find((item) => item.id === feat.id);
      if (pf) {
        ctx.beginPath();
        ctx.arc(pf.center.x, pf.center.y, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    } else if (feat.kind === 'custom_pin') {
      const cp = (city.customPins || []).find((item) => item.id === feat.id);
      if (cp) {
        ctx.beginPath();
        ctx.arc(cp.center.x, cp.center.y, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.restore();
  };

  if (!opts.isExport) {
    if (
      opts.hoveredFeature &&
      (!opts.selectedFeature ||
        opts.hoveredFeature.kind !== opts.selectedFeature.kind ||
        opts.hoveredFeature.id !== opts.selectedFeature.id)
    ) {
      drawFeatureHighlight(opts.hoveredFeature, false);
    }
    if (opts.selectedFeature) {
      drawFeatureHighlight(opts.selectedFeature, true);
    }
  }

  // 14. Named District Labels (subtle halo calligraphy)
  const labelOccupiedBoxes: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  const boxOverlaps = (b: { x1: number; y1: number; x2: number; y2: number }) =>
    labelOccupiedBoxes.some(
      (o) => !(b.x2 < o.x1 || b.x1 > o.x2 || b.y2 < o.y1 || b.y1 > o.y2)
    );

  if (opts.showLabels) {
    for (const item of city.legend) {
      labelOccupiedBoxes.push({
        x1: item.center.x - 14,
        y1: item.center.y - 26,
        x2: item.center.x + 14,
        y2: item.center.y + 4,
      });
    }
  }

  if (opts.showDistrictNames && city.districts) {
    ctx.save();
    ctx.font = 'italic 600 11.5px Cinzel, Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const d of city.districts) {
      const dx = Math.max(75, Math.min(width - 75, d.center.x));
      const dy = Math.max(36, Math.min(height - 36, d.center.y));
      const labelUpper = d.name.toUpperCase();
      const tw = ctx.measureText(labelUpper).width;
      labelOccupiedBoxes.push({
        x1: dx - tw * 0.5 - 4,
        y1: dy - 9,
        x2: dx + tw * 0.5 + 4,
        y2: dy + 9,
      });
      const isDistrictActive =
        (opts.selectedFeature?.kind === 'district' && opts.selectedFeature.id === d.id) ||
        (opts.hoveredFeature?.kind === 'district' && opts.hoveredFeature.id === d.id);
      ctx.lineWidth = isDistrictActive ? 4.2 : 3.2;
      ctx.strokeStyle = isDistrictActive ? '#fef3c7' : theme.districtHalo;
      ctx.strokeText(labelUpper, dx, dy);
      ctx.fillStyle = isDistrictActive ? '#b45309' : theme.districtText;
      ctx.fillText(labelUpper, dx, dy);
    }
    ctx.restore();
  }

  // 15. Road Destination Labels, Engraved Street/Bridge Names, Custom Pins & Keyed Legend Markers
  if (opts.showLabels) {
    if (opts.showStreetLabels !== false) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // Engraved Bridge Names
      ctx.font = 'italic 600 8.5px Lora, Georgia, serif';
      for (const br of city.bridges) {
        if (!br.name) continue;
        const bw = ctx.measureText(br.name).width;
        const bx = br.center.x;
        const by = br.center.y - br.width * 0.5 - 7;
        const box = { x1: bx - bw * 0.5 - 4, y1: by - 6, x2: bx + bw * 0.5 + 4, y2: by + 6 };
        if (boxOverlaps(box)) continue;
        labelOccupiedBoxes.push(box);
        ctx.lineWidth = 2.6;
        ctx.strokeStyle = theme.districtHalo;
        ctx.strokeText(br.name, bx, by);
        ctx.fillStyle = theme.ink;
        ctx.fillText(br.name, bx, by);
      }

      // Engraved Artery, Quayside, Canal & Major Street Labels along road vector
      ctx.font = 'italic 8.5px Lora, Georgia, serif';
      const namedCandidates = city.roads
        .filter((r) => Boolean(r.name) && r.points.length >= 2)
        .sort((a, b) => {
          const prio = (k: string) => (k === 'artery' ? 0 : k === 'canal' ? 1 : k === 'quayside' ? 2 : 3);
          return prio(a.kind) - prio(b.kind);
        });
      const shownRoadNames = new Set<string>();
      for (const r of namedCandidates) {
        if (!r.name || shownRoadNames.has(r.name)) continue;
        const segIdx =
          r.kind === 'artery'
            ? Math.min(r.points.length - 2, Math.max(1, Math.floor(r.points.length * 0.42)))
            : Math.floor((r.points.length - 1) * 0.5);
        const pA = r.points[segIdx];
        const pB = r.points[segIdx + 1];
        if (!pA || !pB) continue;
        const segLen = Math.hypot(pB.x - pA.x, pB.y - pA.y);
        if (r.kind !== 'artery' && segLen < 38) continue;
        const mx = (pA.x + pB.x) * 0.5;
        const my = (pA.y + pB.y) * 0.5;
        if (mx < 70 || mx > width - 70 || my < 32 || my > height - 32) continue;

        const tw = ctx.measureText(r.name).width;
        const box = {
          x1: mx - tw * 0.5 - 4,
          y1: my - 8,
          x2: mx + tw * 0.5 + 4,
          y2: my + 8,
        };
        if (boxOverlaps(box)) continue;
        labelOccupiedBoxes.push(box);
        shownRoadNames.add(r.name);

        let ang = Math.atan2(pB.y - pA.y, pB.x - pA.x);
        if (ang > Math.PI * 0.5) ang -= Math.PI;
        if (ang < -Math.PI * 0.5) ang += Math.PI;

        ctx.save();
        ctx.translate(mx, my);
        ctx.rotate(ang);
        ctx.lineWidth = 2.6;
        ctx.strokeStyle = theme.districtHalo;
        ctx.strokeText(r.name, 0, -(r.width * 0.5 + 5));
        ctx.fillStyle = r.isCanal ? theme.waterStroke : theme.inkMuted;
        ctx.fillText(r.name, 0, -(r.width * 0.5 + 5));
        ctx.restore();
      }
      ctx.restore();
    }

    if (!isTrade) {
      ctx.font = 'italic 10px Lora, Georgia, serif';
      ctx.textAlign = 'center';
      for (const r of city.roads) {
        if (r.kind !== 'artery' || !r.destinationLabel || r.points.length < 2) continue;
        const tip = r.points[Math.max(1, r.points.length - 2)];
        const tx = Math.max(64, Math.min(width - 64, tip.x));
        const ty = Math.max(26, Math.min(height - 26, tip.y));
        ctx.lineWidth = 2.6;
        ctx.strokeStyle = theme.districtHalo;
        ctx.strokeText(r.destinationLabel, tx, ty - 6);
        ctx.fillStyle = theme.ink;
        ctx.fillText(r.destinationLabel, tx, ty - 6);
      }
    }

    // Custom Pins non-numbered label callout
    for (const cp of city.customPins || []) {
      if (cp.legendNumber) continue;
      const pinActive =
        (opts.selectedFeature?.kind === 'custom_pin' && opts.selectedFeature.id === cp.id) ||
        (opts.hoveredFeature?.kind === 'custom_pin' && opts.hoveredFeature.id === cp.id);
      ctx.save();
      ctx.beginPath();
      ctx.arc(cp.center.x, cp.center.y, pinActive ? 7.5 : 5.5, 0, Math.PI * 2);
      ctx.fillStyle = pinActive ? '#d97706' : '#9a3412';
      ctx.fill();
      ctx.strokeStyle = '#fde68a';
      ctx.lineWidth = pinActive ? 2 : 1.4;
      ctx.stroke();
      ctx.font = 'bold 9.5px Lora, Georgia, serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = theme.districtHalo;
      ctx.lineWidth = 2.6;
      ctx.strokeText(cp.label, cp.center.x, cp.center.y - 11);
      ctx.fillStyle = theme.ink;
      ctx.fillText(cp.label, cp.center.x, cp.center.y - 11);
      ctx.restore();
    }

    for (const item of city.legend) {
      const isSlotHighlighted =
        item.kind === 'slot' &&
        (opts.hoveredSlotId === item.id ||
          opts.selectedSlotId === item.id ||
          (opts.hoveredFeature?.kind === 'slot' && opts.hoveredFeature.id === item.id) ||
          (opts.selectedFeature?.kind === 'slot' && opts.selectedFeature.id === item.id));
      const isPinHighlighted =
        item.kind === 'pin' &&
        (((opts.hoveredFeature?.kind === 'pin' || opts.hoveredFeature?.kind === 'custom_pin') &&
          opts.hoveredFeature.id === item.id) ||
          ((opts.selectedFeature?.kind === 'pin' || opts.selectedFeature?.kind === 'custom_pin') &&
            opts.selectedFeature.id === item.id));
      const isHighlighted = isSlotHighlighted || isPinHighlighted;
      const r = isHighlighted ? 11.5 : 9.5;
      ctx.beginPath();
      ctx.arc(item.center.x, item.center.y - 12, r, 0, Math.PI * 2);
      ctx.fillStyle = isHighlighted
        ? '#d97706'
        : item.kind === 'pin'
        ? '#7c2d12'
        : theme.isDark
        ? '#1e3a5f'
        : '#29221a';
      ctx.fill();
      ctx.strokeStyle = item.dilapidated ? '#ef4444' : '#f3d38b';
      ctx.lineWidth = isHighlighted ? 2.2 : 1.5;
      ctx.stroke();

      ctx.font = 'bold 10px monospace';
      ctx.fillStyle = '#fef3c7';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(item.number), item.center.x, item.center.y - 11.5);
    }
  }

  // 15B. Cartographic Water-Body Label (optional layer, off by default)
  if (city.waterBodyName && city.waterLabelPoint && opts.showWaterNames === true) {
    ctx.save();
    ctx.translate(city.waterLabelPoint.x, city.waterLabelPoint.y);
    if (!city.hasCoastalWater && city.hasRiver) {
      let deg = city.riverFlowAngle;
      if (deg > Math.PI * 0.5) deg -= Math.PI;
      if (deg < -Math.PI * 0.5) deg += Math.PI;
      ctx.rotate(deg);
    }
    const labelStr = city.waterBodyName.toUpperCase();
    ctx.font = city.hasCoastalWater
      ? 'italic 600 13.5px Cinzel, Georgia, serif'
      : 'italic 600 11.5px Lora, Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = theme.isDark ? 'rgba(10, 32, 52, 0.85)' : 'rgba(244, 249, 252, 0.82)';
    ctx.strokeText(labelStr, 0, 0);
    ctx.fillStyle = theme.isDark ? '#bfe8ff' : '#183d52';
    ctx.fillText(labelStr, 0, 0);
    ctx.restore();
  }

  // 16. Ornamental In-Viewport Cartouche & Compass Rose
  if (opts.showCartouche || opts.isExport) {
    // Double border inside viewport when cartouche enabled (non-export)
    if (!opts.isExport) {
      ctx.save();
      ctx.strokeStyle = theme.frameStroke;
      ctx.lineWidth = 2.4;
      ctx.strokeRect(10, 10, width - 20, height - 20);
      ctx.strokeStyle = theme.frameAccent;
      ctx.lineWidth = 1;
      ctx.strokeRect(15, 15, width - 30, height - 30);

      // Compact Bottom-Right Title Cartouche Ribbon
      const titleText = city.burgName.toUpperCase();
      const subText = `${city.geographicArchetype || city.settlementType} · Pop. ${city.population.toLocaleString()}`;
      ctx.font = 'bold 15px Cinzel, Georgia, serif';
      const tw = Math.max(ctx.measureText(titleText).width, ctx.measureText(subText).width * 0.78, 175) + 34;
      const bx = width - tw - 24;
      const by = height - 62;
      ctx.fillStyle = theme.isDark ? 'rgba(12, 31, 49, 0.92)' : 'rgba(244, 234, 212, 0.92)';
      ctx.fillRect(bx, by, tw, 38);
      ctx.strokeStyle = theme.frameStroke;
      ctx.lineWidth = 1.6;
      ctx.strokeRect(bx, by, tw, 38);
      ctx.strokeStyle = theme.frameAccent;
      ctx.lineWidth = 0.8;
      ctx.strokeRect(bx + 3, by + 3, tw - 6, 32);

      ctx.fillStyle = theme.ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(titleText, bx + tw * 0.5, by + 18);
      ctx.font = 'italic 10px Lora, Georgia, serif';
      ctx.fillStyle = theme.inkMuted;
      ctx.fillText(subText, bx + tw * 0.5, by + 31);
      ctx.restore();
    }

    drawCompassRose(ctx, 56, 62, 24, theme);
  }
}

function escapeXml(str?: string | null): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function ptsToSvg(pts: Point2D[]): string {
  return pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
}

export function generateCityBlueprintSvg(
  city: CityBlueprint,
  opts: CityRenderOptions,
  currentYear: number
): string {
  const theme = CITY_STYLE_THEMES[opts.stylePreset] || CITY_STYLE_THEMES.vellum;
  const outW = 1380;
  const outH = 860;
  const mapOffX = 24;
  const mapOffY = 30;
  const legendX = 1044;
  const legendW = outW - legendX - 24;

  const useClimate = opts.stylePreset === 'vellum' || opts.stylePreset === 'watercolor';
  const g0 = useClimate ? mixHex(city.palette.groundBase, theme.groundStops[0], 0.45) : theme.groundStops[0];
  const g1 = useClimate ? mixHex(city.palette.groundMid, theme.groundStops[1], 0.45) : theme.groundStops[1];
  const g2 = useClimate ? mixHex(city.palette.groundEdge, theme.groundStops[2], 0.45) : theme.groundStops[2];

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${outW}" height="${outH}" viewBox="0 0 ${outW} ${outH}">`
  );
  parts.push('<defs>');
  parts.push(
    `<radialGradient id="groundGrad" cx="50%" cy="50%" r="68%">` +
      `<stop offset="0%" stop-color="${g0}"/>` +
      `<stop offset="55%" stop-color="${g1}"/>` +
      `<stop offset="100%" stop-color="${g2}"/>` +
      `</radialGradient>`
  );
  parts.push(`<clipPath id="mapClip"><rect x="0" y="0" width="${city.width}" height="${city.height}"/></clipPath>`);
  parts.push('</defs>');

  // Folio Background & Border
  parts.push(`<rect x="0" y="0" width="${outW}" height="${outH}" fill="${theme.frameBg}"/>`);
  parts.push(`<rect x="10" y="10" width="${outW - 20}" height="${outH - 20}" fill="none" stroke="${theme.frameStroke}" stroke-width="3"/>`);

  // Map Viewport Group
  parts.push(`<g transform="translate(${mapOffX}, ${mapOffY})" clip-path="url(#mapClip)">`);
  parts.push(`<rect x="0" y="0" width="${city.width}" height="${city.height}" fill="url(#groundGrad)"/>`);

  // Contours
  for (const c of city.contours) {
    if (c.polygon.length < 3) continue;
    parts.push(
      `<polygon points="${ptsToSvg(c.polygon)}" fill="none" stroke="${
        theme.isDark ? 'rgba(142,197,235,0.18)' : 'rgba(92,74,52,0.16)'
      }" stroke-width="0.9"/>`
    );
  }

  // Fields
  for (const f of city.fields) {
    if (f.polygon.length < 3) continue;
    const fill = theme.isDark ? mixHex(f.fillColor, '#193b52', 0.75) : f.fillColor;
    parts.push(
      `<polygon points="${ptsToSvg(f.polygon)}" fill="${fill}" fill-opacity="${theme.fieldOpacity}" stroke="rgba(92,98,62,0.35)" stroke-width="0.8"/>`
    );
  }

  // Moat
  if (city.moatLoop.length >= 3) {
    parts.push(
      `<polygon points="${ptsToSvg(city.moatLoop)}" fill="none" stroke="${theme.waterFill}" stroke-width="11" stroke-linejoin="round"/>`
    );
  }

  // Coastal Water, Rivers, Breakwater & Waterfront Piers
  if (city.hasCoastalWater && city.waterPolygon.length >= 3) {
    parts.push(
      `<polygon points="${ptsToSvg(city.waterPolygon)}" fill="${theme.waterFill}" stroke="${theme.waterStroke}" stroke-width="2.2"/>`
    );
  }
  for (const rp of city.riverPolygons) {
    if (rp.length < 3) continue;
    parts.push(
      `<polygon points="${ptsToSvg(rp)}" fill="${theme.waterFill}" stroke="${theme.waterStroke}" stroke-width="1.6"/>`
    );
  }
  if (city.harborBreakwater && city.harborBreakwater.length >= 2) {
    const bd = 'M ' + city.harborBreakwater.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' L ');
    parts.push(`<path d="${bd}" fill="none" stroke="${theme.wallOutline}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>`);
    parts.push(`<path d="${bd}" fill="none" stroke="${theme.wallStone}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`);
  }
  for (const pier of city.waterfrontPiers || []) {
    if (pier.length < 3) continue;
    parts.push(`<polygon points="${ptsToSvg(pier)}" fill="${city.harborLevel >= 2 ? theme.wallStone : theme.wallTimber}" stroke="${theme.ink}" stroke-width="0.9"/>`);
  }
  if (city.waterBodyName && city.waterLabelPoint && opts.showWaterNames === true) {
    parts.push(
      `<text x="${city.waterLabelPoint.x.toFixed(1)}" y="${city.waterLabelPoint.y.toFixed(1)}" text-anchor="middle" font-family="Cinzel, Georgia, serif" font-style="italic" font-weight="600" font-size="13" fill="${theme.isDark ? '#bfe8ff' : '#183d52'}">${escapeXml(city.waterBodyName.toUpperCase())}</text>`
    );
  }

  // Roads & Mill-Race Canals (2-pass seamless intersections)
  const svgStreets = city.roads.filter((r) => r.kind !== 'canal' && !r.isCanal);
  const svgCanals = city.roads.filter((r) => r.kind === 'canal' || r.isCanal);
  for (const r of svgStreets) {
    if (r.points.length < 2) continue;
    const d = 'M ' + r.points.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' L ');
    parts.push(`<path d="${d}" fill="none" stroke="${theme.roadEdge}" stroke-width="${r.width + 2.2}" stroke-linecap="round" stroke-linejoin="round"/>`);
  }
  for (const r of svgStreets) {
    if (r.points.length < 2) continue;
    const d = 'M ' + r.points.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' L ');
    parts.push(`<path d="${d}" fill="none" stroke="${theme.roadFill}" stroke-width="${r.width}" stroke-linecap="round" stroke-linejoin="round"/>`);
  }
  if (opts.showWaterworks !== false) {
    for (const r of svgCanals) {
      if (r.points.length < 2) continue;
      const d = 'M ' + r.points.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' L ');
      parts.push(`<path d="${d}" fill="none" stroke="${theme.waterStroke}" stroke-width="${r.width + 2.2}" stroke-linecap="round" stroke-linejoin="round"/>`);
      parts.push(`<path d="${d}" fill="none" stroke="${theme.waterFill}" stroke-width="${r.width}" stroke-linecap="round" stroke-linejoin="round"/>`);
    }
  }

  // Plazas
  for (const cp of city.customPlazas) {
    parts.push(`<polygon points="${ptsToSvg(cp)}" fill="${theme.plazaFill}" stroke="${theme.plazaStroke}" stroke-width="1.3"/>`);
  }
  if (city.marketPlaza.length >= 3) {
    parts.push(`<polygon points="${ptsToSvg(city.marketPlaza)}" fill="${theme.plazaFill}" stroke="${theme.plazaStroke}" stroke-width="1.5"/>`);
  }

  // Bridges & Waterworks
  for (const br of city.bridges) {
    const deg = ((br.angle * 180) / Math.PI).toFixed(1);
    parts.push(
      `<rect x="${(-br.length * 0.5).toFixed(1)}" y="${(-br.width * 0.5).toFixed(1)}" width="${br.length}" height="${br.width}" transform="translate(${br.center.x.toFixed(1)},${br.center.y.toFixed(1)}) rotate(${deg})" fill="${theme.roadFill}" stroke="${theme.ink}" stroke-width="1.4"/>`
    );
  }
  if (opts.showWaterworks !== false && city.waterworks) {
    for (const ww of city.waterworks) {
      if (ww.kind === 'fountain' || ww.kind === 'well') {
        parts.push(`<circle cx="${ww.x.toFixed(1)}" cy="${ww.y.toFixed(1)}" r="${ww.radius.toFixed(1)}" fill="${theme.wallStone}" stroke="${theme.ink}" stroke-width="0.9"/>`);
        parts.push(`<circle cx="${ww.x.toFixed(1)}" cy="${ww.y.toFixed(1)}" r="${(ww.radius * 0.55).toFixed(1)}" fill="${theme.waterFill}"/>`);
      } else if (ww.kind === 'cistern') {
        parts.push(`<rect x="${(ww.x - ww.radius).toFixed(1)}" y="${(ww.y - ww.radius * 0.78).toFixed(1)}" width="${(ww.radius * 2).toFixed(1)}" height="${(ww.radius * 1.56).toFixed(1)}" fill="${theme.wallStone}" stroke="${theme.ink}" stroke-width="0.9"/>`);
        parts.push(`<rect x="${(ww.x - ww.radius * 0.7).toFixed(1)}" y="${(ww.y - ww.radius * 0.48).toFixed(1)}" width="${(ww.radius * 1.4).toFixed(1)}" height="${(ww.radius * 0.96).toFixed(1)}" fill="${theme.waterFill}"/>`);
      } else {
        parts.push(`<circle cx="${ww.x.toFixed(1)}" cy="${ww.y.toFixed(1)}" r="${ww.radius.toFixed(1)}" fill="${theme.wallTimber}" stroke="${theme.ink}" stroke-width="0.9"/>`);
      }
    }
  }

  // Citadel Ward & Piers
  if (city.citadelWardLoop.length >= 3) {
    parts.push(`<polygon points="${ptsToSvg(city.citadelWardLoop)}" fill="${theme.citadelFill}" stroke="${theme.wallOutline}" stroke-width="3"/>`);
  }
  for (const sf of city.slotFeatures) {
    for (const pier of sf.piers || []) {
      parts.push(`<polygon points="${ptsToSvg(pier)}" fill="${sf.level >= 2 ? theme.wallStone : theme.wallTimber}" stroke="${theme.ink}" stroke-width="1"/>`);
    }
  }

  // Houses & Slot Structures
  const emitBuilding = (b: CityBuildingFootprint, sw = 0.85) => {
    if (b.polygon.length < 3) return;
    const fill = b.isRuined ? '#423932' : resolveRoofColor(b.roofColor, theme);
    parts.push(`<polygon points="${ptsToSvg(b.polygon)}" fill="${fill}" stroke="${theme.ink}" stroke-width="${sw}"/>`);
    if (!b.isRuined && b.ridgeStart && b.ridgeEnd) {
      parts.push(
        `<line x1="${b.ridgeStart.x.toFixed(1)}" y1="${b.ridgeStart.y.toFixed(1)}" x2="${b.ridgeEnd.x.toFixed(1)}" y2="${b.ridgeEnd.y.toFixed(1)}" stroke="rgba(255,250,235,0.42)" stroke-width="0.8"/>`
      );
    }
    if (!b.isRuined && b.courtyardHole && b.courtyardHole.length >= 3) {
      const cyFill = b.courtyardIsGarden
        ? theme.isDark
          ? '#1a4240'
          : mixHex('#6d8c52', theme.plazaFill, 0.35)
        : theme.plazaFill;
      parts.push(`<polygon points="${ptsToSvg(b.courtyardHole)}" fill="${cyFill}" stroke="${theme.ink}" stroke-width="0.6"/>`);
    }
  };
  if (!opts.outlineOnly) {
    for (const h of city.houses) emitBuilding(h, 0.85);
    for (const sf of city.slotFeatures) {
      if (sf.level > 0) {
        for (const st of sf.structures) emitBuilding(st, 1.3);
      }
    }
  } else {
    for (const wb of city.wardBlocks || []) {
      if (wb.polygon.length < 3) continue;
      parts.push(
        `<polygon points="${ptsToSvg(wb.polygon)}" fill="rgba(120,96,62,0.11)" stroke="${
          wb.wardKind === 'suburb' ? theme.inkMuted : theme.ink
        }" stroke-width="${wb.wardKind === 'suburb' ? 0.85 : 1.1}"${
          wb.wardKind === 'suburb' ? ' stroke-dasharray="3 2"' : ''
        }/>`
      );
    }
    if (city.wallSegments.length === 0) {
      for (const loop of city.urbanPerimeterLoops || []) {
        if (loop.length < 3) continue;
        parts.push(
          `<polygon points="${ptsToSvg(loop)}" fill="none" stroke="${theme.wallOutline}" stroke-width="2" stroke-dasharray="6 4"/>`
        );
      }
    }
  }

  // Foliage
  if (opts.showFoliage) {
    for (let i = 0; i < city.treeClusters.length; i++) {
      const t = city.treeClusters[i];
      const fc = city.palette.foliageColors[i % Math.max(1, city.palette.foliageColors.length)] || '#7b8d56';
      parts.push(`<circle cx="${t.x.toFixed(1)}" cy="${t.y.toFixed(1)}" r="${t.r.toFixed(1)}" fill="${fc}" stroke="${city.palette.foliageStroke}" stroke-width="0.8"/>`);
    }
  }

  // Walls, Bastions, Gatehouses
  for (const ws of city.wallSegments) {
    parts.push(`<line x1="${ws.a.x.toFixed(1)}" y1="${ws.a.y.toFixed(1)}" x2="${ws.b.x.toFixed(1)}" y2="${ws.b.y.toFixed(1)}" stroke="${theme.wallOutline}" stroke-width="${ws.tier === 1 ? 4.4 : 6.2}" stroke-linecap="round"/>`);
    parts.push(`<line x1="${ws.a.x.toFixed(1)}" y1="${ws.a.y.toFixed(1)}" x2="${ws.b.x.toFixed(1)}" y2="${ws.b.y.toFixed(1)}" stroke="${ws.tier === 1 ? theme.wallTimber : theme.wallStone}" stroke-width="${ws.tier === 1 ? 2.4 : 3.6}" stroke-linecap="round"/>`);
  }
  for (const bt of city.bastions) {
    if (bt.isBreached) continue;
    parts.push(`<circle cx="${bt.x.toFixed(1)}" cy="${bt.y.toFixed(1)}" r="${bt.radius.toFixed(1)}" fill="${theme.wallStone}" stroke="${theme.wallOutline}" stroke-width="1.2"/>`);
  }

  // District Labels
  if (opts.showDistrictNames) {
    for (const d of city.districts) {
      parts.push(
        `<text x="${d.center.x.toFixed(1)}" y="${d.center.y.toFixed(1)}" text-anchor="middle" font-family="Cinzel, Georgia, serif" font-style="italic" font-weight="600" font-size="11" fill="${theme.districtText}">${escapeXml(d.name.toUpperCase())}</text>`
      );
    }
  }

  // Street & Bridge Labels
  if (opts.showLabels && opts.showStreetLabels !== false) {
    for (const br of city.bridges) {
      if (!br.name) continue;
      parts.push(
        `<text x="${br.center.x.toFixed(1)}" y="${(br.center.y - br.width * 0.5 - 6).toFixed(1)}" text-anchor="middle" font-family="Lora, Georgia, serif" font-style="italic" font-weight="600" font-size="8.5" fill="${theme.ink}">${escapeXml(br.name)}</text>`
      );
    }
    const seenSvgStreets = new Set<string>();
    for (const r of city.roads) {
      if (r.kind !== 'artery' || !r.name || seenSvgStreets.has(r.name) || r.points.length < 3) continue;
      seenSvgStreets.add(r.name);
      const midIdx = Math.min(r.points.length - 2, Math.max(1, Math.floor(r.points.length * 0.42)));
      const pA = r.points[midIdx];
      const pB = r.points[midIdx + 1];
      const mx = (pA.x + pB.x) * 0.5;
      const my = (pA.y + pB.y) * 0.5;
      let deg = (Math.atan2(pB.y - pA.y, pB.x - pA.x) * 180) / Math.PI;
      if (deg > 90) deg -= 180;
      if (deg < -90) deg += 180;
      parts.push(
        `<text x="${mx.toFixed(1)}" y="${(my - r.width * 0.5 - 5).toFixed(1)}" text-anchor="middle" transform="rotate(${deg.toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)})" font-family="Lora, Georgia, serif" font-style="italic" font-size="8.5" fill="${theme.inkMuted}">${escapeXml(r.name)}</text>`
      );
    }
  }

  // Keyed Markers
  for (const item of city.legend) {
    parts.push(`<circle cx="${item.center.x.toFixed(1)}" cy="${(item.center.y - 12).toFixed(1)}" r="9.5" fill="${item.kind === 'pin' ? '#7c2d12' : '#29221a'}" stroke="#f3d38b" stroke-width="1.5"/>`);
    parts.push(`<text x="${item.center.x.toFixed(1)}" y="${(item.center.y - 8.5).toFixed(1)}" text-anchor="middle" font-family="monospace" font-weight="bold" font-size="10" fill="#fef3c7">${item.number}</text>`);
  }

  parts.push('</g>');
  parts.push(`<rect x="${mapOffX}" y="${mapOffY}" width="${city.width}" height="${city.height}" fill="none" stroke="${theme.frameStroke}" stroke-width="2"/>`);

  // Side Keyed Legend Folio
  parts.push(`<rect x="${legendX}" y="${mapOffY}" width="${legendW}" height="${city.height}" fill="${theme.frameBg}" stroke="${theme.frameStroke}" stroke-width="2"/>`);
  parts.push(`<text x="${legendX + 18}" y="${mapOffY + 34}" font-family="Cinzel, Georgia, serif" font-weight="bold" font-size="22" fill="${theme.ink}">${escapeXml(city.burgName)}</text>`);
  parts.push(`<text x="${legendX + 18}" y="${mapOffY + 54}" font-family="Lora, Georgia, serif" font-style="italic" font-size="12" fill="${theme.inkMuted}">${escapeXml(city.settlementType)} · Pop. ${city.population.toLocaleString()} · Year ${currentYear}</text>`);
  parts.push(`<line x1="${legendX + 18}" y1="${mapOffY + 68}" x2="${legendX + legendW - 18}" y2="${mapOffY + 68}" stroke="${theme.frameAccent}" stroke-width="1.2"/>`);
  parts.push(`<text x="${legendX + 18}" y="${mapOffY + 92}" font-family="Cinzel, Georgia, serif" font-weight="bold" font-size="14" fill="${theme.ink}">Keyed Landmarks &amp; Wards</text>`);

  let ly = mapOffY + 120;
  for (const entry of city.legend) {
    parts.push(`<circle cx="${legendX + 28}" cy="${ly - 4}" r="10" fill="${entry.kind === 'pin' ? '#7c2d12' : '#29221a'}" stroke="${theme.frameAccent}" stroke-width="1.4"/>`);
    parts.push(`<text x="${legendX + 28}" y="${ly}" text-anchor="middle" font-family="monospace" font-weight="bold" font-size="10" fill="#fef3c7">${entry.number}</text>`);
    parts.push(`<text x="${legendX + 46}" y="${ly - 2}" font-family="Cinzel, Georgia, serif" font-weight="bold" font-size="12.5" fill="${theme.ink}">${escapeXml(entry.title)}</text>`);
    parts.push(`<text x="${legendX + 46}" y="${ly + 13}" font-family="Lora, Georgia, serif" font-size="11" fill="${theme.inkMuted}">${escapeXml(entry.subtitle)}</text>`);
    ly += 42;
  }

  parts.push('</svg>');
  return parts.join('\n');
}
