// heraldry.ts — Contained Medieval European SVG Heraldry Generator (Shields, Circles, Squares, Rectangles, Banners, Ovals)
import { HERALDRY_CHARGE_SVGS } from "../assets/heraldryChargeSvgs";

export type TinctureType = "metal" | "colour";
export type MetalName = "Or" | "Argent";
export type ColourName = "Gules" | "Azure" | "Sable" | "Vert" | "Purpure";
export type TinctureName = MetalName | ColourName;
export type FurName = "Ermine" | "Ermines" | "Erminois" | "Vair" | "Potent";
export type HeraldicFill = TinctureName | FurName;

export type BaseShape =
  | "heater"
  | "kite"
  | "bouche"
  | "french"
  | "iberian"
  | "swiss"
  | "gothic"
  | "cartouche"
  | "lozenge"
  | "circle"
  | "oval"
  | "square"
  | "rectangle"
  | "banner"
  | "pennon"
  | "gonfalon";

/** @deprecated Alias for BaseShape */
export type ShieldShape = BaseShape;

export type DivisionId =
  | "plain"
  | "per-pale"
  | "per-fess"
  | "per-bend"
  | "per-bend-sinister"
  | "per-chevron"
  | "per-pall"
  | "tierced-pale"
  | "tierced-fess"
  | "quarterly"
  | "per-saltire"
  | "gyronny"
  | "paly"
  | "barry"
  | "bendy"
  | "chevronny"
  | "pily"
  | "chequy"
  | "lozengy"
  | "seme-fleur"
  | "seme-mullet"
  | "seme-rose"
  | "seme-crown"
  | "crusilly";

export type LineStyle = "plain" | "wavy" | "indented" | "embattled" | "engrailed" | "invected";

export type OrdinaryId =
  | "none"
  | "chief"
  | "fess"
  | "barrulets"
  | "pale"
  | "cross"
  | "saltire"
  | "pall"
  | "chevron"
  | "chevron-inverted"
  | "bend"
  | "bend-sinister"
  | "bordure"
  | "orle"
  | "double-tressure"
  | "pile"
  | "canton"
  | "quarter"
  | "flaunches";

export type ChargeCategory =
  | "beast"
  | "mythic"
  | "martial"
  | "maritime"
  | "civic"
  | "celestial"
  | "flora"
  | "sacred";

export type ChargeId = keyof typeof HERALDRY_CHARGE_SVGS;

export type BrisureId =
  | "label"
  | "crescent"
  | "mullet"
  | "martlet"
  | "annulet"
  | "fleur"
  | "rose"
  | "cross-moline"
  | "quatrefoil"
  | "cross-pattee"
  | "escallop"
  | "sword"
  | "crown";

export type CadencyMethod =
  | "auto"
  | "brisure"
  | "bordure"
  | "bordure-compony"
  | "bendlet"
  | "baton-sinister"
  | "canton"
  | "invert-tinctures";

export interface TinctureDef {
  name: TinctureName;
  hex: string;
  type: TinctureType;
}

export interface CadencyMark {
  method: Exclude<CadencyMethod, "auto">;
  brisure?: BrisureId;
  sonOrder?: number;
  tincture: TinctureName;
  secondaryTincture?: TinctureName;
  generation: number;
  branchSeed: string;
}

export interface MarshallingConfig {
  mode: "impaled" | "quartered";
  arms: HeraldryConfig[];
  inescutcheon?: HeraldryConfig;
}

export interface HeraldryConfig {
  seed: string;
  shape: BaseShape;
  field: {
    division: DivisionId;
    lineStyle: LineStyle;
    primary: HeraldicFill;
    secondary?: HeraldicFill;
  };
  ordinary: {
    type: OrdinaryId;
    lineStyle: LineStyle;
    tincture?: TinctureName;
    fimbriated?: TinctureName;
  };
  charge: {
    type: ChargeId | string;
    count: 1 | 3;
    context: "field" | "on-chief" | "on-fess" | "on-ordinary";
    tincture?: TinctureName;
    counterchanged: boolean;
    /** Optional SVG fill override hex (e.g. "#F6C844") */
    customFillHex?: string;
    /** Optional SVG transform controls */
    scale?: number;
    offsetX?: number;
    offsetY?: number;
    rotation?: number;
    flipX?: boolean;
    flipY?: boolean;
    opacity?: number;
    /** Optional charge outline — OFF by default so intricate vector charges stay crisp */
    strokeEnabled?: boolean;
    strokeColor?: string;
    strokeWidth?: number;
  } | null;
  cadency: CadencyMark[];
  lineage: {
    parentSeed?: string;
    generation: number;
  };
  marshalling?: MarshallingConfig;
  /** Optional outer shield border overrides */
  shieldOutline?: boolean;
  shieldOutlineColor?: string;
  shieldOutlineWidth?: number;
}

export interface RenderOptions {
  width?: number;
  height?: number;
  sheen?: boolean;
  outline?: boolean;
  chargeDetails?: boolean;
  instanceId?: string;
}

export type HeraldicComplexity = "simple" | "balanced" | "elaborate";

export interface HeraldryOptions extends RenderOptions {
  shape?: BaseShape;
  /** Alias for `shape` */
  shield?: BaseShape;
  complexity?: HeraldicComplexity;
  division?: DivisionId;
  lineStyle?: LineStyle;
  allowFurs?: boolean;
  allowComplexFields?: boolean;
  simple?: boolean;
  ordinary?: OrdinaryId;
  charge?: ChargeId | null;
  skipSvg?: boolean;
}

export interface CadetBranchOptions extends RenderOptions {
  branchSeed?: string | number;
  method?: CadencyMethod;
  subtle?: boolean;
  sonOrder?: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
  tincture?: TinctureName;
}

export type HeraldicRankTier =
  | "emperor"
  | "king"
  | "duke"
  | "count"
  | "baron"
  | "mayor"
  | "commoner";

export interface RenderAchievementOptions extends RenderOptions {
  rankTier?: HeraldicRankTier;
  motto?: string;
  showMotto?: boolean;
  showSupporters?: boolean;
}

export interface HeraldryResult {
  svg: string;
  blazon: string;
  config: HeraldryConfig;
}

// ============================================================================
// Tinctures, Furs & Base Shapes
// ============================================================================

const METALS: readonly TinctureDef[] = [
  { name: "Or", hex: "#F6C844", type: "metal" },
  { name: "Argent", hex: "#F8FAFC", type: "metal" },
];

const COLOURS: readonly TinctureDef[] = [
  { name: "Gules", hex: "#C82829", type: "colour" },
  { name: "Azure", hex: "#1D4ED8", type: "colour" },
  { name: "Sable", hex: "#1E293B", type: "colour" },
  { name: "Vert", hex: "#15803D", type: "colour" },
  { name: "Purpure", hex: "#6D28D9", type: "colour" },
];

export const ALL_TINCTURES: Record<TinctureName, TinctureDef> = Object.fromEntries(
  [...METALS, ...COLOURS].map((t) => [t.name, t])
) as Record<TinctureName, TinctureDef>;

export const FURS: Record<FurName, { name: FurName; effectiveType: TinctureType }> = {
  Ermine: { name: "Ermine", effectiveType: "metal" },
  Ermines: { name: "Ermines", effectiveType: "colour" },
  Erminois: { name: "Erminois", effectiveType: "metal" },
  Vair: { name: "Vair", effectiveType: "metal" },
  Potent: { name: "Potent", effectiveType: "metal" },
};

const FUR_NAMES = Object.keys(FURS) as FurName[];

interface ShapeDef {
  path: string;
  leftX: number;
  rightX: number;
  topY: number;
  bottomY: number;
  cy: number;
  wideChief: boolean;
  isWideBanner?: boolean;
  chargeScale: number;
}

export const SHAPES: Record<BaseShape, ShapeDef> = {
  heater: {
    path: "M 15 15 L 185 15 L 185 110 C 185 170, 145 205, 100 225 C 55 205, 15 170, 15 110 Z",
    leftX: 15,
    rightX: 185,
    topY: 15,
    bottomY: 225,
    cy: 108,
    wideChief: true,
    chargeScale: 1,
  },
  kite: {
    path: "M 20 36 Q 100 6, 180 36 Q 180 125, 100 230 Q 20 125, 20 36 Z",
    leftX: 20,
    rightX: 180,
    topY: 20,
    bottomY: 230,
    cy: 108,
    wideChief: false,
    chargeScale: 0.85,
  },
  bouche: {
    path: "M 15 15 L 185 15 L 185 140 C 185 190, 145 215, 100 225 C 55 215, 15 190, 15 140 L 15 76 C 34 74, 34 46, 15 44 Z",
    leftX: 15,
    rightX: 185,
    topY: 15,
    bottomY: 225,
    cy: 108,
    wideChief: true,
    chargeScale: 0.94,
  },
  french: {
    path: "M 15 15 L 185 15 L 185 190 Q 185 215, 155 215 L 115 215 Q 100 215, 100 227 Q 100 215, 85 215 L 45 215 Q 15 215, 15 190 Z",
    leftX: 15,
    rightX: 185,
    topY: 15,
    bottomY: 227,
    cy: 112,
    wideChief: true,
    chargeScale: 1,
  },
  iberian: {
    path: "M 15 15 L 185 15 L 185 140 A 85 85 0 0 1 15 140 Z",
    leftX: 15,
    rightX: 185,
    topY: 15,
    bottomY: 225,
    cy: 108,
    wideChief: true,
    chargeScale: 0.96,
  },
  swiss: {
    path: "M 15 24 Q 57 12, 100 22 Q 143 12, 185 24 L 185 112 C 185 170, 145 205, 100 225 C 55 205, 15 170, 15 112 Z",
    leftX: 15,
    rightX: 185,
    topY: 18,
    bottomY: 225,
    cy: 112,
    wideChief: true,
    chargeScale: 0.95,
  },
  gothic: {
    path: "M 22 20 H 178 V 126 Q 178 190, 100 228 Q 22 190, 22 126 Z",
    leftX: 22,
    rightX: 178,
    topY: 20,
    bottomY: 228,
    cy: 114,
    wideChief: true,
    chargeScale: 0.94,
  },
  cartouche: {
    path: "M 100 18 C 148 18, 182 52, 176 96 C 173 112, 186 120, 176 142 C 170 188, 140 222, 100 222 C 60 222, 30 188, 24 142 C 14 120, 27 112, 24 96 C 18 52, 52 18, 100 18 Z",
    leftX: 20,
    rightX: 180,
    topY: 18,
    bottomY: 222,
    cy: 120,
    wideChief: false,
    chargeScale: 0.86,
  },
  lozenge: {
    path: "M 100 12 L 185 120 L 100 228 L 15 120 Z",
    leftX: 15,
    rightX: 185,
    topY: 12,
    bottomY: 228,
    cy: 120,
    wideChief: false,
    chargeScale: 0.78,
  },
  circle: {
    path: "M 14 120 A 86 86 0 1 0 186 120 A 86 86 0 1 0 14 120 Z",
    leftX: 14,
    rightX: 186,
    topY: 34,
    bottomY: 206,
    cy: 120,
    wideChief: false,
    chargeScale: 0.92,
  },
  oval: {
    path: "M 24 120 A 76 98 0 1 0 176 120 A 76 98 0 1 0 24 120 Z",
    leftX: 24,
    rightX: 176,
    topY: 22,
    bottomY: 218,
    cy: 120,
    wideChief: false,
    chargeScale: 0.88,
  },
  square: {
    path: "M 15 35 H 185 V 205 H 15 Z",
    leftX: 15,
    rightX: 185,
    topY: 35,
    bottomY: 205,
    cy: 120,
    wideChief: true,
    chargeScale: 0.95,
  },
  rectangle: {
    path: "M 22 16 H 178 V 224 H 22 Z",
    leftX: 22,
    rightX: 178,
    topY: 16,
    bottomY: 224,
    cy: 120,
    wideChief: true,
    chargeScale: 0.96,
  },
  banner: {
    path: "M 10 55 H 190 V 185 H 10 Z",
    leftX: 10,
    rightX: 190,
    topY: 55,
    bottomY: 185,
    cy: 120,
    wideChief: true,
    isWideBanner: true,
    chargeScale: 0.76,
  },
  pennon: {
    path: "M 10 55 H 190 L 148 120 L 190 185 H 10 Z",
    leftX: 10,
    rightX: 176,
    topY: 55,
    bottomY: 185,
    cy: 120,
    wideChief: true,
    isWideBanner: true,
    chargeScale: 0.72,
  },
  gonfalon: {
    path: "M 22 15 H 178 V 192 L 152 225 L 126 192 L 100 227 L 74 192 L 48 225 L 22 192 Z",
    leftX: 22,
    rightX: 178,
    topY: 15,
    bottomY: 227,
    cy: 108,
    wideChief: true,
    chargeScale: 0.9,
  },
};

// ============================================================================
// Deterministic PRNG & Geometry Helpers
// ============================================================================

function hashSeed(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomSeedString(): string {
  if (typeof globalThis.crypto !== "undefined" && globalThis.crypto.getRandomValues) {
    const buf = new Uint32Array(2);
    globalThis.crypto.getRandomValues(buf);
    return `${buf[0].toString(36)}-${buf[1].toString(36)}`;
  }
  return `${Math.floor(Math.random() * 1e9).toString(36)}-${Date.now().toString(36)}`;
}

const pick = <T>(rng: () => number, arr: readonly T[]): T =>
  arr[Math.floor(rng() * arr.length)];

const f = (n: number): string => Number(n.toFixed(2)).toString();

function fillType(fill: HeraldicFill): TinctureType {
  if (fill in ALL_TINCTURES) return ALL_TINCTURES[fill as TinctureName].type;
  return FURS[fill as FurName].effectiveType;
}

function contrastPool(type: TinctureType): readonly TinctureDef[] {
  return type === "metal" ? COLOURS : METALS;
}

// ============================================================================
// Perceptual Color Composition & Contrast Helpers (No-Outline Readability)
// ============================================================================

const ALL_TINCTURE_LIST: readonly TinctureDef[] = [...METALS, ...COLOURS];

const SEME_LIGHT_DIVISIONS = new Set<DivisionId>([
  "seme-fleur",
  "seme-mullet",
  "seme-rose",
  "seme-crown",
  "crusilly",
]);

function normalizeHex(hex: string): string | null {
  const clean = hex.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(clean)) return clean.toUpperCase();
  if (/^#[0-9a-fA-F]{8}$/.test(clean)) return clean.slice(0, 7).toUpperCase();
  if (/^#[0-9a-fA-F]{3}$/.test(clean)) {
    const r = clean[1];
    const g = clean[2];
    const b = clean[3];
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return null;
}

function hexToRgb(hex: string): [number, number, number] {
  const norm = normalizeHex(hex) ?? "#000000";
  return [
    parseInt(norm.slice(1, 3), 16),
    parseInt(norm.slice(3, 5), 16),
    parseInt(norm.slice(5, 7), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
  return `#${clamp(r)}${clamp(g)}${clamp(b)}`.toUpperCase();
}

function srgbChannelToLinear(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return (
    0.2126 * srgbChannelToLinear(r) +
    0.7152 * srgbChannelToLinear(g) +
    0.0722 * srgbChannelToLinear(b)
  );
}

export function wcagContrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const bright = Math.max(l1, l2);
  const dark = Math.min(l1, l2);
  return (bright + 0.05) / (dark + 0.05);
}

/** Perceptually weighted RGB Euclidean distance ("redmean" approximation). */
export function colorDistance(hexA: string, hexB: string): number {
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  const rMean = (r1 + r2) / 2;
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(
    (2 + rMean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rMean) / 256) * db * db
  );
}

/** Returns all actual visible hex tones used by a solid tincture or heraldic fur. */
export function getFillRepresentativeHexes(fill: HeraldicFill): string[] {
  if (fill in ALL_TINCTURES) return [ALL_TINCTURES[fill as TinctureName].hex];
  switch (fill) {
    case "Ermine":
      return ["#F8FAFC", "#1E293B"];
    case "Ermines":
      return ["#1E293B", "#F8FAFC"];
    case "Erminois":
      return ["#F6C844", "#1E293B"];
    case "Vair":
    case "Potent":
      return ["#F8FAFC", "#1D4ED8"];
    default:
      return ["#F8FAFC"];
  }
}

interface BgSwatch {
  hex: string;
  weight: number;
}

function getFieldBackgroundSwatches(
  field: HeraldryConfig["field"],
  includeSecondary = true
): BgSwatch[] {
  const swatches: BgSwatch[] = [];
  const pHexes = getFillRepresentativeHexes(field.primary);
  pHexes.forEach((hex, idx) => {
    const isPrimaryFurSpot = pHexes.length > 1 && idx > 0 && field.primary.startsWith("Ermine");
    swatches.push({ hex, weight: isPrimaryFurSpot ? 0.45 : 1 });
  });

  if (includeSecondary && field.division !== "plain" && field.secondary) {
    const secWeight = SEME_LIGHT_DIVISIONS.has(field.division) ? 0.45 : 1;
    const sHexes = getFillRepresentativeHexes(field.secondary);
    sHexes.forEach((hex, idx) => {
      const isFurSpot = sHexes.length > 1 && idx > 0 && field.secondary!.startsWith("Ermine");
      swatches.push({ hex, weight: isFurSpot ? secWeight * 0.45 : secWeight });
    });
  }
  return swatches;
}

function evaluateForegroundContrast(
  fgHex: string,
  swatches: readonly BgSwatch[]
): {
  minRatio: number;
  weightedRatio: number;
  minDist: number;
  score: number;
} {
  if (swatches.length === 0) {
    return { minRatio: 21, weightedRatio: 21, minDist: 765, score: 21 };
  }
  let minRatio = Infinity;
  let minDist = Infinity;
  let weightedSum = 0;
  let weightTotal = 0;

  for (const s of swatches) {
    const ratio = wcagContrastRatio(fgHex, s.hex);
    const dist = colorDistance(fgHex, s.hex);
    if (s.weight >= 0.75) {
      if (ratio < minRatio) minRatio = ratio;
      if (dist < minDist) minDist = dist;
    }
    weightedSum += ratio * s.weight;
    weightTotal += s.weight;
  }

  if (!Number.isFinite(minRatio)) {
    for (const s of swatches) {
      const ratio = wcagContrastRatio(fgHex, s.hex);
      const dist = colorDistance(fgHex, s.hex);
      if (ratio < minRatio) minRatio = ratio;
      if (dist < minDist) minDist = dist;
    }
  }

  const weightedRatio = weightTotal > 0 ? weightedSum / weightTotal : minRatio;
  // Heavily favor keeping BOTH sides readable while breaking ties with average contrast & hue distance
  const score = minRatio * 2.2 + weightedRatio * 0.65 + Math.min(minDist, 320) / 260;
  return { minRatio, weightedRatio, minDist, score };
}

function pickHighContrastTincture(
  rng: () => number,
  swatches: readonly BgSwatch[],
  preferredPool?: readonly TinctureDef[],
  excludeNames?: ReadonlySet<string>
): TinctureDef {
  const rank = (pool: readonly TinctureDef[]) =>
    pool
      .filter((t) => !excludeNames?.has(t.name))
      .map((t) => ({ def: t, ...evaluateForegroundContrast(t.hex, swatches) }))
      .sort((a, b) => b.score - a.score);

  const primaryCandidates = preferredPool ? rank(preferredPool) : [];
  const strongPrimary = primaryCandidates.filter((c) => c.minRatio >= 2.4 && c.minDist >= 110);
  if (strongPrimary.length > 0) {
    return pick(rng, strongPrimary).def;
  }

  const allCandidates = rank(ALL_TINCTURE_LIST);
  const strongAll = allCandidates.filter((c) => c.minRatio >= 2.4 && c.minDist >= 110);
  if (strongAll.length > 0) {
    // Allow natural variety among high-contrast choices within 85% of top score
    const topScore = strongAll[0].score;
    const nearBest = strongAll.filter((c) => c.score >= topScore * 0.78);
    return pick(rng, nearBest).def;
  }

  const bestAny = allCandidates[0] ?? primaryCandidates[0] ?? { def: ALL_TINCTURES.Argent, score: 0 };
  const closeAny = allCandidates.filter((c) => c.score >= bestAny.score - 0.35);
  return closeAny.length > 0 ? pick(rng, closeAny).def : bestAny.def;
}

/**
 * Resolves a guaranteed-readable foreground hex against one or more background swatches.
 * Preserves the requested color whenever it already separates clearly from the background.
 */
function ensureReadableForegroundHex(
  requestedHex: string,
  swatches: readonly BgSwatch[],
  isCustomHex = false
): string {
  const norm = normalizeHex(requestedHex) ?? "#F8FAFC";
  const current = evaluateForegroundContrast(norm, swatches);
  const hasMultipleMajorBgs = swatches.filter((s) => s.weight >= 0.75).length >= 2;
  const minRatioGate = isCustomHex
    ? hasMultipleMajorBgs
      ? 1.55
      : 1.85
    : hasMultipleMajorBgs
      ? 1.85
      : 2.35;
  const minDistGate = isCustomHex ? 55 : 85;

  if (current.minRatio >= minRatioGate && current.minDist >= minDistGate) {
    return norm;
  }

  // For a user's custom hex, try lifting/darkening its hue first to preserve their chosen color family
  if (isCustomHex) {
    const [r, g, b] = hexToRgb(norm);
    let bestHex = norm;
    let bestEval = current;
    const candidates: string[] = [];
    for (const t of [0.28, 0.48, 0.68, 0.84]) {
      candidates.push(rgbToHex(r + (255 - r) * t, g + (255 - g) * t, b + (255 - b) * t));
      candidates.push(rgbToHex(r * (1 - t), g * (1 - t), b * (1 - t)));
    }
    for (const cand of candidates) {
      const ev = evaluateForegroundContrast(cand, swatches);
      if (ev.score > bestEval.score) {
        bestEval = ev;
        bestHex = cand;
      }
    }
    if (bestEval.minRatio >= 2.2 && bestEval.minDist >= 85) {
      return bestHex;
    }
  }

  // Otherwise choose the highest-contrast canonical heraldic tincture
  let bestTincture = ALL_TINCTURE_LIST[0];
  let bestEval = evaluateForegroundContrast(bestTincture.hex, swatches);
  for (const t of ALL_TINCTURE_LIST) {
    const ev = evaluateForegroundContrast(t.hex, swatches);
    if (ev.score > bestEval.score) {
      bestEval = ev;
      bestTincture = t;
    }
  }

  // If even canonical tinctures sit below 2.15 on a mixed light/dark field, compare both deep obsidian and pure ivory
  if (bestEval.minRatio < 2.15) {
    let bestExtremeHex: string | null = null;
    let bestExtremeScore = bestEval.score;
    for (const extremeHex of ["#0F172A", "#FFFFFF"]) {
      const ev = evaluateForegroundContrast(extremeHex, swatches);
      if (ev.score > bestExtremeScore) {
        bestExtremeScore = ev.score;
        bestExtremeHex = extremeHex;
      }
    }
    if (bestExtremeHex) return bestExtremeHex;
  }

  return bestEval.score > current.score ? bestTincture.hex : norm;
}

export interface HeraldryContrastReport {
  chargeMinContrast: number | null;
  chargeMinDistance: number | null;
  ordinaryMinContrast: number | null;
  isReadable: boolean;
}

/** Measures effective perceptual contrast of a heraldry configuration's key silhouettes. */
export function evaluateHeraldryContrast(config: HeraldryConfig): HeraldryContrastReport {
  const fieldSwatches = getFieldBackgroundSwatches(config.field, true);
  let ordinaryMinContrast: number | null = null;
  if (config.ordinary.type !== "none" && config.ordinary.tincture) {
    const oHex = config.ordinary.fimbriated
      ? ALL_TINCTURES[config.ordinary.fimbriated].hex
      : ALL_TINCTURES[config.ordinary.tincture].hex;
    ordinaryMinContrast = Number(
      evaluateForegroundContrast(oHex, fieldSwatches).minRatio.toFixed(2)
    );
  }

  let chargeMinContrast: number | null = null;
  let chargeMinDistance: number | null = null;
  if (config.charge) {
    const canAuditCounterchange =
      Boolean(config.charge.counterchanged && config.field.secondary) &&
      !NON_COUNTERCHANGE_DIVISIONS.has(config.field.division) &&
      (PATTERN_COUNTERCHANGE_DIVISIONS.has(config.field.division)
        ? config.field.primary in ALL_TINCTURES && config.field.secondary! in ALL_TINCTURES
        : !PATTERN_DIVISIONS.has(config.field.division)) &&
      wcagContrastRatio(
        getFillRepresentativeHexes(config.field.primary)[0],
        getFillRepresentativeHexes(config.field.secondary!)[0]
      ) >= 2.4;

    if (canAuditCounterchange && config.field.secondary) {
      const pairRatio = wcagContrastRatio(
        getFillRepresentativeHexes(config.field.primary)[0],
        getFillRepresentativeHexes(config.field.secondary)[0]
      );
      chargeMinContrast = Number(pairRatio.toFixed(2));
      chargeMinDistance = Math.round(
        colorDistance(
          getFillRepresentativeHexes(config.field.primary)[0],
          getFillRepresentativeHexes(config.field.secondary)[0]
        )
      );
    } else {
      const cSwatches =
        config.charge.context !== "field" && config.ordinary.tincture
          ? [{ hex: ALL_TINCTURES[config.ordinary.tincture].hex, weight: 1 }]
          : fieldSwatches;
      const cHex =
        config.charge.customFillHex && normalizeHex(config.charge.customFillHex)
          ? normalizeHex(config.charge.customFillHex)!
          : ALL_TINCTURES[config.charge.tincture ?? "Argent"].hex;
      const safeHex = ensureReadableForegroundHex(
        cHex,
        cSwatches,
        Boolean(config.charge.customFillHex)
      );
      const ev = evaluateForegroundContrast(safeHex, cSwatches);
      chargeMinContrast = Number(ev.minRatio.toFixed(2));
      chargeMinDistance = Math.round(ev.minDist);
    }
  }

  const isReadable =
    (chargeMinContrast === null || chargeMinContrast >= 1.85) &&
    (ordinaryMinContrast === null || ordinaryMinContrast >= 1.75);
  return { chargeMinContrast, chargeMinDistance, ordinaryMinContrast, isReadable };
}

function lineSegment(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  style: LineStyle,
  amp = 5.5,
  stepLen = 22
): string {
  if (style === "plain") return `L ${f(x2)} ${f(y2)}`;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 1) return `L ${f(x2)} ${f(y2)}`;

  const tx = dx / len;
  const ty = dy / len;
  const nx = -ty;
  const ny = tx;
  const n = Math.max(4, Math.round(len / stepLen));
  const pt = (t: number, o: number) =>
    `${f(x1 + tx * t * len + nx * o)} ${f(y1 + ty * t * len + ny * o)}`;

  const cmds: string[] = [];
  for (let i = 0; i < n; i++) {
    const t0 = i / n;
    const t1 = (i + 1) / n;
    const dt = t1 - t0;

    if (style === "wavy") {
      cmds.push(`Q ${pt(t0 + dt * 0.25, amp)} ${pt(t0 + dt * 0.5, 0)}`);
      cmds.push(`Q ${pt(t0 + dt * 0.75, -amp)} ${pt(t1, 0)}`);
    } else if (style === "indented") {
      cmds.push(`L ${pt(t0 + dt * 0.25, amp)} L ${pt(t0 + dt * 0.75, -amp)} L ${pt(t1, 0)}`);
    } else if (style === "embattled") {
      cmds.push(
        `L ${pt(t0 + dt * 0.25, 0)} L ${pt(t0 + dt * 0.25, -amp)} L ${pt(t0 + dt * 0.75, -amp)} L ${pt(t0 + dt * 0.75, 0)} L ${pt(t1, 0)}`
      );
    } else if (style === "engrailed") {
      cmds.push(`Q ${pt(t0 + dt * 0.5, -amp * 1.35)} ${pt(t1, 0)}`);
    } else if (style === "invected") {
      cmds.push(`Q ${pt(t0 + dt * 0.5, amp * 1.35)} ${pt(t1, 0)}`);
    }
  }
  return cmds.join(" ");
}

// ============================================================================
// Geometry Helper for Quatrefoil Brisure
// ============================================================================

function circlePath(cx: number, cy: number, r: number): string {
  return `M ${f(cx - r)} ${f(cy)} A ${f(r)} ${f(r)} 0 1 0 ${f(cx + r)} ${f(cy)} A ${f(r)} ${f(r)} 0 1 0 ${f(cx - r)} ${f(cy)} Z`;
}

function quatrefoilPath(): string {
  return [
    circlePath(0, -17, 15),
    circlePath(17, 0, 15),
    circlePath(0, 17, 15),
    circlePath(-17, 0, 15),
    circlePath(0, 0, 9),
  ].join(" ");
}

export interface ChargeMeta {
  singular: string;
  plural: string;
  category: ChargeCategory;
  path: string;
  viewBoxSize?: number;
  detailPath?: string;
  inkPath?: string;
  isCustom?: boolean;
}

export interface CustomChargeDef {
  id: string;
  label: string;
  category: ChargeCategory;
  path: string;
  viewBoxSize?: number;
}

export const CHARGE_CATEGORIES: ReadonlyArray<{ id: ChargeCategory; label: string }> = [
  { id: "beast", label: "Beasts & Fowl" },
  { id: "mythic", label: "Mythic" },
  { id: "martial", label: "Martial" },
  { id: "maritime", label: "Maritime" },
  { id: "civic", label: "Castles & Civic" },
  { id: "celestial", label: "Celestial" },
  { id: "flora", label: "Flora & Nature" },
  { id: "sacred", label: "Sacred & Arcane" },
];

const cEntry = (
  key: ChargeId,
  singular: string,
  plural: string,
  category: ChargeCategory
): ChargeMeta => ({
  singular,
  plural,
  category,
  path: HERALDRY_CHARGE_SVGS[key].path,
  viewBoxSize: 512,
});

export const CHARGE_META: Record<ChargeId, ChargeMeta> = {
  // Original 39 (preserved & categorized)
  lion: cEntry("lion", "lion rampant", "lions rampant", "beast"),
  eagle: cEntry("eagle", "eagle displayed", "eagles displayed", "beast"),
  fleur: cEntry("fleur", "fleur-de-lis", "fleurs-de-lis", "flora"),
  rose: cEntry("rose", "rose", "roses", "flora"),
  escallop: cEntry("escallop", "escallop", "escallops", "maritime"),
  martlet: cEntry("martlet", "martlet", "martlets", "beast"),
  "cross-pattee": cEntry("cross-pattee", "cross pattée", "crosses pattée", "sacred"),
  "cross-moline": cEntry("cross-moline", "cross moline", "crosses moline", "sacred"),
  mullet: cEntry("mullet", "mullet", "mullets", "celestial"),
  sun: cEntry("sun", "sun in splendour", "suns in splendour", "celestial"),
  crescent: cEntry("crescent", "crescent", "crescents", "celestial"),
  crown: cEntry("crown", "crown", "crowns", "civic"),
  tower: cEntry("tower", "tower", "towers", "civic"),
  sword: cEntry("sword", "sword", "swords", "martial"),
  key: cEntry("key", "key", "keys", "civic"),
  annulet: cEntry("annulet", "annulet", "annulets", "civic"),
  lozenge: cEntry("lozenge", "lozenge", "lozenges", "civic"),
  griffin: cEntry("griffin", "griffin segreant", "griffins segreant", "mythic"),
  dragon: cEntry("dragon", "dragon passant", "dragons passant", "mythic"),
  wyvern: cEntry("wyvern", "wyvern", "wyverns", "mythic"),
  phoenix: cEntry("phoenix", "phoenix rising", "phoenixes rising", "mythic"),
  stag: cEntry("stag", "stag's head cabossed", "stags' heads cabossed", "beast"),
  boar: cEntry("boar", "boar's head erased", "boars' heads erased", "beast"),
  wolf: cEntry("wolf", "wolf's head erased", "wolves' heads erased", "beast"),
  bear: cEntry("bear", "bear rampant", "bears rampant", "beast"),
  bull: cEntry("bull", "bull's head cabossed", "bulls' heads cabossed", "beast"),
  falcon: cEntry("falcon", "falcon rising", "falcons rising", "beast"),
  raven: cEntry("raven", "raven close", "ravens close", "beast"),
  unicorn: cEntry("unicorn", "unicorn's head", "unicorns' heads", "mythic"),
  serpent: cEntry("serpent", "serpent nowed", "serpents nowed", "mythic"),
  "oak-tree": cEntry("oak-tree", "oak tree eradicated", "oak trees eradicated", "flora"),
  chalice: cEntry("chalice", "chalice", "chalices", "sacred"),
  anchor: cEntry("anchor", "anchor", "anchors", "maritime"),
  "crossed-swords": cEntry("crossed-swords", "pair of swords in saltire", "pairs of swords in saltire", "martial"),
  warhammer: cEntry("warhammer", "warhammer", "warhammers", "martial"),
  halberd: cEntry("halberd", "halberd", "halberds", "martial"),
  portcullis: cEntry("portcullis", "portcullis", "portcullises", "civic"),
  scales: cEntry("scales", "scales of justice", "scales of justice", "civic"),
  gauntlet: cEntry("gauntlet", "gauntlet", "gauntlets", "martial"),

  // Medieval expanded charges (56)
  pegasus: cEntry("pegasus", "pegasus volant", "pegasi volant", "mythic"),
  owl: cEntry("owl", "owl affronté", "owls affronté", "beast"),
  swan: cEntry("swan", "swan naiant", "swans naiant", "beast"),
  fox: cEntry("fox", "fox's head", "foxes' heads", "beast"),
  hound: cEntry("hound", "talbot hound", "talbot hounds", "beast"),
  horse: cEntry("horse", "courser's head", "coursers' heads", "beast"),
  squirrel: cEntry("squirrel", "squirrel sejant", "squirrels sejant", "beast"),
  bee: cEntry("bee", "golden bee", "golden bees", "beast"),
  dolphin: cEntry("dolphin", "dolphin hauriant", "dolphins hauriant", "maritime"),
  hydra: cEntry("hydra", "hydra", "hydras", "mythic"),
  gargoyle: cEntry("gargoyle", "gargoyle sejant", "gargoyles sejant", "mythic"),
  mermaid: cEntry("mermaid", "mermaid with mirror", "mermaids", "mythic"),
  seahorse: cEntry("seahorse", "hippocamp", "hippocamps", "maritime"),
  bat: cEntry("bat", "reremouse displayed", "reremice displayed", "beast"),
  caravel: cEntry("caravel", "caravel under sail", "caravels under sail", "maritime"),
  "battle-axe": cEntry("battle-axe", "battle-axe", "battle-axes", "martial"),
  spear: cEntry("spear", "winged spear", "winged spears", "martial"),
  dagger: cEntry("dagger", "baselard dagger", "baselard daggers", "martial"),
  longbow: cEntry("longbow", "drawn longbow", "drawn longbows", "martial"),
  crossbow: cEntry("crossbow", "arbalest crossbow", "arbalest crossbows", "martial"),
  flail: cEntry("flail", "spiked flail", "spiked flails", "martial"),
  mace: cEntry("mace", "flanged mace", "flanged maces", "martial"),
  greathelm: cEntry("greathelm", "closed greathelm", "closed greathelms", "martial"),
  "round-shield": cEntry("round-shield", "roundel buckler", "roundel bucklers", "martial"),
  castle: cEntry("castle", "triple-towered castle", "castles", "civic"),
  "siege-tower": cEntry("siege-tower", "siege belfry", "siege belfries", "martial"),
  anvil: cEntry("anvil", "smith's anvil", "anvils", "civic"),
  pickaxe: cEntry("pickaxe", "miner's pick", "miner's picks", "civic"),
  coins: cEntry("coins", "bezant", "bezants", "civic"),
  hourglass: cEntry("hourglass", "hourglass", "hourglasses", "civic"),
  quill: cEntry("quill", "chronicler's quill", "quills", "civic"),
  scroll: cEntry("scroll", "charter scroll", "charter scrolls", "civic"),
  book: cEntry("book", "codex book", "codex books", "civic"),
  lantern: cEntry("lantern", "watch lantern", "watch lanterns", "civic"),
  bell: cEntry("bell", "sanctuary bell", "bells", "civic"),
  windmill: cEntry("windmill", "windmill", "windmills", "civic"),
  bridge: cEntry("bridge", "arched bridge", "arched bridges", "civic"),
  "chess-rook": cEntry("chess-rook", "chess rook", "chess rooks", "civic"),
  "chess-knight": cEntry("chess-knight", "chess knight", "chess knights", "civic"),
  "hunting-horn": cEntry("hunting-horn", "bugle-horn", "bugle-horns", "civic"),
  harp: cEntry("harp", "bardic harp", "bardic harps", "civic"),
  horseshoe: cEntry("horseshoe", "horseshoe", "horseshoes", "civic"),
  "oak-leaf": cEntry("oak-leaf", "oak leaf", "oak leaves", "flora"),
  wheat: cEntry("wheat", "garb of wheat", "garbs of wheat", "flora"),
  "pine-tree": cEntry("pine-tree", "pine tree", "pine trees", "flora"),
  acorn: cEntry("acorn", "acorn slipped", "acorns slipped", "flora"),
  clover: cEntry("clover", "trefoil clover", "trefoil clovers", "flora"),
  "laurel-crown": cEntry("laurel-crown", "laurel wreath", "laurel wreaths", "flora"),
  mountains: cEntry("mountains", "mountain range", "mountain ranges", "flora"),
  waves: cEntry("waves", "cresting wave", "cresting waves", "maritime"),
  flame: cEntry("flame", "heraldic flame", "flames", "celestial"),
  comet: cEntry("comet", "blazing comet", "blazing comets", "celestial"),
  church: cEntry("church", "abbey kirk", "abbey kirks", "sacred"),
  "angel-wings": cEntry("angel-wings", "seraph wings", "seraph wings", "sacred"),
  triquetra: cEntry("triquetra", "triquetra knot", "triquetra knots", "sacred"),
  skull: cEntry("skull", "memento mori", "memento mori", "sacred"),
};

export const BRISURE_ORDER: readonly BrisureId[] = [
  "label",
  "crescent",
  "mullet",
  "martlet",
  "annulet",
  "fleur",
  "rose",
  "cross-moline",
  "quatrefoil",
  "cross-pattee",
  "escallop",
  "sword",
  "crown",
];

const DELETED_CHARGE_IDS = new Set<string>();
const CUSTOM_CHARGE_MAP = new Map<string, ChargeMeta>();

export function setDeletedChargeIds(ids: string[]): void {
  DELETED_CHARGE_IDS.clear();
  for (const id of ids) {
    if (id) DELETED_CHARGE_IDS.add(id);
  }
}

export function getDeletedChargeIds(): string[] {
  return Array.from(DELETED_CHARGE_IDS);
}

export function isChargeDeleted(id: string): boolean {
  return DELETED_CHARGE_IDS.has(id);
}

export function setCustomCharges(defs: CustomChargeDef[]): void {
  CUSTOM_CHARGE_MAP.clear();
  for (const def of defs) {
    if (!def?.id || !def?.path || DELETED_CHARGE_IDS.has(def.id)) continue;
    const cleanLabel = def.label.trim() || def.id;
    CUSTOM_CHARGE_MAP.set(def.id, {
      singular: cleanLabel,
      plural: cleanLabel.endsWith("s") ? cleanLabel : `${cleanLabel}s`,
      category: def.category || "civic",
      path: def.path,
      viewBoxSize: Number.isFinite(def.viewBoxSize) && (def.viewBoxSize ?? 0) > 0 ? def.viewBoxSize : 512,
      isCustom: true,
    });
  }
}

export function getCustomCharges(): CustomChargeDef[] {
  return Array.from(CUSTOM_CHARGE_MAP.entries()).map(([id, meta]) => ({
    id,
    label: meta.singular,
    category: meta.category,
    path: meta.path,
    viewBoxSize: meta.viewBoxSize ?? 512,
  }));
}

export function getChargeMeta(id: string): ChargeMeta | undefined {
  if (CUSTOM_CHARGE_MAP.has(id)) return CUSTOM_CHARGE_MAP.get(id);
  return (CHARGE_META as Record<string, ChargeMeta | undefined>)[id];
}

export function getAvailableChargeIds(): string[] {
  const builtIns = (Object.keys(CHARGE_META) as string[]).filter((id) => !DELETED_CHARGE_IDS.has(id));
  const customs = Array.from(CUSTOM_CHARGE_MAP.keys()).filter((id) => !DELETED_CHARGE_IDS.has(id));
  return [...customs, ...builtIns];
}

function brisureMeta(id: BrisureId): { path: string; scale: number; name: string; viewBoxSize?: number } {
  if (id === "label") {
    return {
      path: "M -74 -11 H 74 V -2 H 56 V 16 H 43 V -2 H 7 V 16 H -7 V -2 H -43 V 16 H -56 V -2 H -74 Z",
      scale: 1,
      name: "label of three points",
    };
  }
  if (id === "quatrefoil") {
    return { path: quatrefoilPath(), scale: 0.4, name: "double quatrefoil" };
  }
  const c = CHARGE_META[id];
  return { path: c.path, scale: 0.38, name: c.singular, viewBoxSize: c.viewBoxSize };
}

// ============================================================================
// Shape-Aware Division & Ordinary Paths
// ============================================================================

function divisionPath(division: DivisionId, lineStyle: LineStyle, cy: number): string | null {
  switch (division) {
    case "per-pale":
      return `M 100 -300 H 400 V 540 H 100 ${lineSegment(100, 540, 100, -300, lineStyle)} Z`;
    case "per-fess":
      return `M -300 ${cy} ${lineSegment(-300, cy, 400, cy, lineStyle)} V 540 H -300 Z`;
    case "per-bend":
      return `M -240 ${cy - 340} ${lineSegment(-240, cy - 340, 440, cy + 340, lineStyle)} L -240 ${cy + 340} Z`;
    case "per-bend-sinister":
      return `M 440 ${cy - 340} ${lineSegment(440, cy - 340, -240, cy + 340, lineStyle)} L 440 ${cy + 340} Z`;
    case "per-chevron":
      return `M -240 ${cy + 307} L 100 ${cy - 33} L 440 ${cy + 307} V 540 H -240 Z`;
    case "per-pall":
      return `M -240 ${cy - 340} L 100 ${cy} L 440 ${cy - 340} Z M 100 ${cy} V 540 H 440 V ${cy - 340} Z`;
    case "tierced-pale":
      return `M 72 -300 H 128 V 540 H 72 Z`;
    case "tierced-fess":
      return `M -300 ${cy - 34} H 400 V ${cy + 34} H -300 Z`;
    case "pily":
      return `M 12 -40 H 62 L 37 228 Z M 75 -40 H 125 L 100 228 Z M 138 -40 H 188 L 163 228 Z`;
    case "quarterly":
      return `M 100 -300 H 400 V ${cy} H 100 Z M -300 ${cy} H 100 V 540 H -300 Z`;
    case "per-saltire":
      return `M -240 ${cy - 340} L 100 ${cy} L -240 ${cy + 340} Z M 440 ${cy - 340} L 440 ${cy + 340} L 100 ${cy} Z`;
    case "gyronny":
      return [
        `M 100 ${cy} L 100 -300 L 505 ${cy - 405} Z`,
        `M 100 ${cy} L 505 ${cy} L 505 ${cy + 405} Z`,
        `M 100 ${cy} L 100 540 L -305 ${cy + 405} Z`,
        `M 100 ${cy} L -305 ${cy} L -305 ${cy - 405} Z`,
      ].join(" ");
    default:
      return null;
  }
}

const LINE_STYLE_SUPPORTED_ORDINARIES = new Set<OrdinaryId>([
  "chief",
  "fess",
  "pale",
  "bend",
  "bend-sinister",
]);

function ordinaryPath(ordinary: OrdinaryId, lineStyle: LineStyle, shape: ShapeDef): string | null {
  const cy = shape.cy;
  const h = shape.bottomY - shape.topY;
  const chiefBottom = Math.round(shape.topY + h * 0.24);
  const halfBand = shape.isWideBanner ? 16 : 21;

  switch (ordinary) {
    case "chief":
      return `M -300 -300 H 400 V ${chiefBottom} ${lineSegment(400, chiefBottom, -300, chiefBottom, lineStyle)} Z`;
    case "fess":
      return `M -300 ${cy - halfBand} ${lineSegment(-300, cy - halfBand, 400, cy - halfBand, lineStyle)} V ${cy + halfBand} ${lineSegment(400, cy + halfBand, -300, cy + halfBand, lineStyle)} Z`;
    case "barrulets":
      return `M -300 ${cy - 33} H 400 V ${cy - 13} H -300 Z M -300 ${cy + 13} H 400 V ${cy + 33} H -300 Z`;
    case "pale":
      return `M 78 -300 H 122 ${lineSegment(122, -300, 122, 540, lineStyle)} H 78 ${lineSegment(78, 540, 78, -300, lineStyle)} Z`;
    case "cross":
      return `M 82 -300 H 118 V ${cy - halfBand + 2} H 400 V ${cy + halfBand - 2} H 118 V 540 H 82 V ${cy + halfBand - 2} H -300 V ${cy - halfBand + 2} H 82 Z`;
    case "saltire":
      return `M 100 ${cy - 24} L 440 ${cy - 364} L 464 ${cy - 340} L 124 ${cy} L 464 ${cy + 340} L 440 ${cy + 364} L 100 ${cy + 24} L -240 ${cy + 364} L -264 ${cy + 340} L 76 ${cy} L -264 ${cy - 340} L -240 ${cy - 364} Z`;
    case "pall":
      return `M -240 ${cy - 360} L 100 ${cy - 20} L 440 ${cy - 360} L 464 ${cy - 336} L 118 ${cy + 10} V 540 H 82 V ${cy + 10} L -264 ${cy - 336} Z`;
    case "chevron":
      return `M -240 ${cy + 304} L 100 ${cy - 36} L 440 ${cy + 304} V ${cy + 342} L 100 ${cy + 2} L -240 ${cy + 342} Z`;
    case "chevron-inverted":
      return `M -240 ${cy - 304} L 100 ${cy + 36} L 440 ${cy - 304} V ${cy - 342} L 100 ${cy - 2} L -240 ${cy - 342} Z`;
    case "bend":
      return `M -240 ${cy - 362} ${lineSegment(-240, cy - 362, 440, cy + 318, lineStyle)} L 440 ${cy + 362} ${lineSegment(440, cy + 362, -240, cy - 318, lineStyle)} Z`;
    case "bend-sinister":
      return `M 440 ${cy - 362} ${lineSegment(440, cy - 362, -240, cy + 318, lineStyle)} L -240 ${cy + 362} ${lineSegment(-240, cy + 362, 440, cy - 318, lineStyle)} Z`;
    case "pile":
      return `M 42 -120 H 158 L 100 ${shape.bottomY - 24} Z`;
    case "canton":
      return `M -200 -200 H ${shape.leftX + 76} V ${shape.topY + 64} H -200 Z`;
    case "quarter":
      return `M -200 -200 H 100 V ${cy} H -200 Z`;
    case "flaunches":
      return `M -200 -200 H ${shape.leftX + 16} C ${shape.leftX + 52} ${cy - 45}, ${shape.leftX + 52} ${cy + 45}, ${shape.leftX + 16} 340 L -200 440 Z M 400 -200 H ${shape.rightX - 16} C ${shape.rightX - 52} ${cy - 45}, ${shape.rightX - 52} ${cy + 45}, ${shape.rightX - 16} 340 L 400 440 Z`;
    default:
      return null;
  }
}

// ============================================================================
// Pattern Builders (Furs, Varied Fields, Semé)
// ============================================================================

const PATTERN_DIVISIONS = new Set<DivisionId>([
  "paly",
  "barry",
  "bendy",
  "chevronny",
  "chequy",
  "lozengy",
  "seme-fleur",
  "seme-mullet",
  "seme-rose",
  "seme-crown",
  "crusilly",
]);

const PATTERN_COUNTERCHANGE_DIVISIONS = new Set<DivisionId>([
  "paly",
  "barry",
  "bendy",
  "chevronny",
  "chequy",
  "lozengy",
]);

const NON_COUNTERCHANGE_DIVISIONS = new Set<DivisionId>([
  "plain",
  "per-pall",
  "seme-fleur",
  "seme-mullet",
  "seme-rose",
  "seme-crown",
  "crusilly",
]);

function buildPatternMarkup(
  id: string,
  division: DivisionId,
  c1: string,
  c2: string,
  shape: ShapeDef
): string {
  const w = shape.rightX - shape.leftX;
  const h = shape.bottomY - shape.topY;

  if (division === "paly") {
    const pw = w / 3;
    return `<pattern id="${id}" x="${shape.leftX}" y="0" width="${f(pw)}" height="20" patternUnits="userSpaceOnUse"><rect width="${f(pw / 2)}" height="20" fill="${c1}"/><rect x="${f(pw / 2)}" width="${f(pw / 2)}" height="20" fill="${c2}"/></pattern>`;
  }
  if (division === "barry") {
    const ph = h / 3;
    return `<pattern id="${id}" x="0" y="${shape.topY}" width="20" height="${f(ph)}" patternUnits="userSpaceOnUse"><rect width="20" height="${f(ph / 2)}" fill="${c1}"/><rect y="${f(ph / 2)}" width="20" height="${f(ph / 2)}" fill="${c2}"/></pattern>`;
  }
  if (division === "bendy") {
    return `<pattern id="${id}" width="44" height="44" patternTransform="rotate(-45)" patternUnits="userSpaceOnUse"><rect width="22" height="44" fill="${c1}"/><rect x="22" width="22" height="44" fill="${c2}"/></pattern>`;
  }
  if (division === "chevronny") {
    return `<pattern id="${id}" x="0" y="0" width="200" height="44" patternUnits="userSpaceOnUse"><rect width="200" height="44" fill="${c1}"/><path d="M -20 44 L 100 0 L 220 44 V 66 L 100 22 L -20 66 Z M -20 0 L 100 -44 L 220 0 V 22 L 100 -22 L -20 22 Z" fill="${c2}"/></pattern>`;
  }
  if (division === "chequy") {
    const s = Math.min(w, h) / 3;
    return `<pattern id="${id}" x="${shape.leftX}" y="${shape.topY}" width="${f(s)}" height="${f(s)}" patternUnits="userSpaceOnUse"><rect width="${f(s)}" height="${f(s)}" fill="${c1}"/><rect x="${f(s / 2)}" y="0" width="${f(s / 2)}" height="${f(s / 2)}" fill="${c2}"/><rect x="0" y="${f(s / 2)}" width="${f(s / 2)}" height="${f(s / 2)}" fill="${c2}"/></pattern>`;
  }
  if (division === "lozengy") {
    return `<pattern id="${id}" x="${shape.leftX + 1}" y="${shape.topY}" width="28" height="42" patternUnits="userSpaceOnUse"><rect width="28" height="42" fill="${c1}"/><path d="M 14 0 L 28 21 L 14 42 L 0 21 Z" fill="${c2}"/></pattern>`;
  }

  const isImportedMotif =
    division === "seme-fleur" ||
    division === "seme-mullet" ||
    division === "seme-rose" ||
    division === "seme-crown";
  const motif =
    division === "seme-fleur"
      ? CHARGE_META.fleur.path
      : division === "seme-mullet"
        ? CHARGE_META.mullet.path
        : division === "seme-rose"
          ? CHARGE_META.rose.path
          : division === "seme-crown"
            ? CHARGE_META.crown.path
            : "M -7 -26 H 7 V -7 H 26 V 7 H 7 V 26 H -7 V 7 H -26 V -7 H -7 Z";
  const t1 = isImportedMotif
    ? "translate(9.5 10.5) scale(0.028) translate(-256 -256)"
    : "translate(9.5 10.5) scale(0.2)";
  const t2 = isImportedMotif
    ? "translate(28.5 31.5) scale(0.028) translate(-256 -256)"
    : "translate(28.5 31.5) scale(0.2)";
  return (
    `<pattern id="${id}" width="38" height="42" patternUnits="userSpaceOnUse">` +
    `<rect width="38" height="42" fill="${c1}"/>` +
    `<path d="${motif}" fill="${c2}" transform="${t1}"/>` +
    `<path d="${motif}" fill="${c2}" transform="${t2}"/>` +
    `</pattern>`
  );
}

function buildFillDefs(
  uid: string,
  primary: HeraldicFill,
  secondary: HeraldicFill | undefined,
  division: DivisionId,
  shape: ShapeDef
): { defs: string; fillAttr: (fill: HeraldicFill) => string; ccPatternId: string | null; ccInkPatternId: string | null } {
  const patterns: string[] = [];

  const registerFur = (fur: FurName, id: string) => {
    if (fur === "Ermine" || fur === "Ermines" || fur === "Erminois") {
      const bg = fur === "Ermine" ? "#F8FAFC" : fur === "Ermines" ? "#1E293B" : "#F6C844";
      const fg = fur === "Ermines" ? "#F8FAFC" : "#1E293B";
      const spot = (cx: number, cy: number) =>
        `<g transform="translate(${cx} ${cy})" fill="${fg}">` +
        `<circle cx="0" cy="-7" r="1.1"/><circle cx="-2.4" cy="-4.8" r="1.1"/><circle cx="2.4" cy="-4.8" r="1.1"/>` +
        `<path d="M 0 -3.2 L 3 5.5 L 1.2 4.5 L 0 7 L -1.2 4.5 L -3 5.5 Z"/></g>`;
      patterns.push(
        `<pattern id="${id}" width="26" height="30" patternUnits="userSpaceOnUse"><rect width="26" height="30" fill="${bg}"/>${spot(6.5, 9)}${spot(19.5, 24)}</pattern>`
      );
    } else if (fur === "Vair") {
      patterns.push(
        `<pattern id="${id}" width="28" height="28" patternUnits="userSpaceOnUse"><rect width="28" height="28" fill="#F8FAFC"/><path d="M 0 14 L 5 11 L 9 3 Q 14 0, 19 3 L 23 11 L 28 14 Z" fill="#1D4ED8"/><path d="M -14 28 L -9 25 L -5 17 Q 0 14, 5 17 L 9 25 L 14 28 Z M 14 28 L 19 25 L 23 17 Q 28 14, 33 17 L 37 25 L 42 28 Z" fill="#1D4ED8"/></pattern>`
      );
    } else if (fur === "Potent") {
      patterns.push(
        `<pattern id="${id}" width="28" height="28" patternUnits="userSpaceOnUse"><rect width="28" height="28" fill="#F8FAFC"/><path d="M 4 2 H 24 V 7 H 17 V 14 H 11 V 7 H 4 Z" fill="#1D4ED8"/><path d="M -10 16 H 10 V 21 H 3 V 28 H -3 V 21 H -10 Z M 18 16 H 38 V 21 H 31 V 28 H 25 V 21 H 18 Z" fill="#1D4ED8"/></pattern>`
      );
    }
  };

  const hexOf = (fill: HeraldicFill): string =>
    fill in ALL_TINCTURES ? ALL_TINCTURES[fill as TinctureName].hex : "#F8FAFC";

  const variedId = `h-varied-${uid}`;
  let ccPatternId: string | null = null;
  let ccInkPatternId: string | null = null;
  if (secondary && PATTERN_DIVISIONS.has(division)) {
    const c1 = hexOf(primary);
    const c2 = hexOf(secondary);
    patterns.push(buildPatternMarkup(variedId, division, c1, c2, shape));

    if (
      PATTERN_COUNTERCHANGE_DIVISIONS.has(division) &&
      primary in ALL_TINCTURES &&
      secondary in ALL_TINCTURES
    ) {
      ccPatternId = `h-varied-cc-${uid}`;
      ccInkPatternId = `h-varied-cc-ink-${uid}`;
      // Swap c1 and c2 using identical geometry so every stripe/check/lozenge inverts cleanly
      patterns.push(buildPatternMarkup(ccPatternId, division, c2, c1, shape));
      const inkForC2 = relativeLuminance(c2) < 0.14 ? "#E2E8F0" : "#0f172a";
      const inkForC1 = relativeLuminance(c1) < 0.14 ? "#E2E8F0" : "#0f172a";
      patterns.push(buildPatternMarkup(ccInkPatternId, division, inkForC2, inkForC1, shape));
    }
  }

  const furMap = new Map<FurName, string>();
  [primary, secondary].forEach((fill) => {
    if (fill && fill in FURS && !furMap.has(fill as FurName)) {
      const id = `h-fur-${fill.toLowerCase()}-${uid}`;
      furMap.set(fill as FurName, id);
      registerFur(fill as FurName, id);
    }
  });

  const fillAttr = (fill: HeraldicFill): string => {
    if (fill in ALL_TINCTURES) return ALL_TINCTURES[fill as TinctureName].hex;
    return `url(#${furMap.get(fill as FurName)})`;
  };

  return { defs: patterns.join(""), fillAttr, ccPatternId, ccInkPatternId };
}

// ============================================================================
// Blazon Builder & Parser
// ============================================================================

const DIV_NAMES: Record<DivisionId, string | null> = {
  plain: null,
  "per-pale": "Per pale",
  "per-fess": "Per fess",
  "per-bend": "Per bend",
  "per-bend-sinister": "Per bend sinister",
  "per-chevron": "Per chevron",
  "per-pall": "Tierced per pall",
  "tierced-pale": "Tierced in pale",
  "tierced-fess": "Tierced in fess",
  quarterly: "Quarterly",
  "per-saltire": "Per saltire",
  gyronny: "Gyronny of eight",
  paly: "Paly of six",
  barry: "Barry of six",
  bendy: "Bendy of six",
  chevronny: "Chevronny",
  pily: "Pily",
  chequy: "Chequy",
  lozengy: "Lozengy",
  "seme-fleur": "Semé-de-lis",
  "seme-mullet": "Semé of mullets",
  "seme-rose": "Semé of roses",
  "seme-crown": "Semé of crowns",
  crusilly: "Crusilly",
};

const ORD_NAMES: Record<OrdinaryId, string | null> = {
  none: null,
  chief: "chief",
  fess: "fess",
  barrulets: "twin barrulets",
  pale: "pale",
  cross: "cross",
  saltire: "saltire",
  pall: "pall",
  chevron: "chevron",
  "chevron-inverted": "chevron inverted",
  bend: "bend",
  "bend-sinister": "bend sinister",
  bordure: "bordure",
  orle: "orle",
  "double-tressure": "double tressure",
  pile: "pile",
  canton: "canton",
  quarter: "quarter",
  flaunches: "flaunches",
};

function buildBlazon(cfg: HeraldryConfig): string {
  if (cfg.marshalling) {
    const subBlazons = cfg.marshalling.arms.map((a, i) => `(${i + 1}) ${buildBlazon(a)}`);
    const base =
      cfg.marshalling.mode === "impaled"
        ? `Impaled: ${subBlazons.join("; ")}`
        : `Quarterly: ${subBlazons.join("; ")}`;
    return cfg.marshalling.inescutcheon
      ? `${base}; over all an inescutcheon of (${buildBlazon(cfg.marshalling.inescutcheon)})`
      : base;
  }

  const ls = (style: LineStyle) => (style === "plain" ? "" : ` ${style}`);
  const fieldText =
    cfg.field.division === "plain"
      ? cfg.field.primary
      : `${DIV_NAMES[cfg.field.division]}${ls(cfg.field.lineStyle)} ${cfg.field.primary} and ${cfg.field.secondary}`;

  const parts: string[] = [fieldText];

  if (cfg.ordinary.type !== "none") {
    const oName = ORD_NAMES[cfg.ordinary.type]!;
    const oPrefix =
      cfg.ordinary.type === "flaunches" || cfg.ordinary.type === "barrulets" ? "" : "a ";
    const oLine = ls(cfg.ordinary.lineStyle);
    const fimb = cfg.ordinary.fimbriated ? ` fimbriated ${cfg.ordinary.fimbriated}` : "";

    if (
      cfg.charge &&
      (cfg.charge.context === "on-chief" ||
        cfg.charge.context === "on-fess" ||
        cfg.charge.context === "on-ordinary")
    ) {
      const meta = getChargeMeta(cfg.charge.type);
      if (meta) {
        const cWord = cfg.charge.count === 3 ? "three" : "a";
        const cNoun = cfg.charge.count === 3 ? meta.plural : meta.singular;
        parts.push(
          `on ${oPrefix}${oName}${oLine} ${cfg.ordinary.tincture}${fimb} ${cWord} ${cNoun} ${cfg.charge.tincture}`
        );
      } else {
        parts.push(`${oPrefix}${oName}${oLine} ${cfg.ordinary.tincture}${fimb}`);
      }
    } else {
      parts.push(`${oPrefix}${oName}${oLine} ${cfg.ordinary.tincture}${fimb}`);
      if (cfg.charge) {
        const meta = getChargeMeta(cfg.charge.type);
        if (meta) {
          const cNoun = cfg.charge.count === 3 ? meta.plural : meta.singular;
          const cWord =
            cfg.charge.count === 3
              ? "three"
              : /^[aeiou]/i.test(cNoun)
              ? "an"
              : "a";
          parts.push(
            cfg.charge.counterchanged
              ? `${cWord} ${cNoun} counterchanged`
              : `${cWord} ${cNoun} ${cfg.charge.tincture}`
          );
        }
      }
    }
  } else if (cfg.charge) {
    const meta = getChargeMeta(cfg.charge.type);
    if (meta) {
      const cNoun = cfg.charge.count === 3 ? meta.plural : meta.singular;
      const cWord =
        cfg.charge.count === 3
          ? "three"
          : /^[aeiou]/i.test(cNoun)
          ? "an"
          : "a";
      parts.push(
        cfg.charge.counterchanged
          ? `${cWord} ${cNoun} counterchanged`
          : `${cWord} ${cNoun} ${cfg.charge.tincture}`
      );
    }
  }

  for (const mark of cfg.cadency) {
    if (mark.method === "brisure" && mark.brisure) {
      const b = brisureMeta(mark.brisure);
      const bArt = /^[aeiou]/i.test(b.name) ? "an" : "a";
      parts.push(
        mark.brisure === "label"
          ? `overall ${bArt} ${b.name} ${mark.tincture} for difference`
          : `in chief ${bArt} ${b.name} ${mark.tincture} for difference`
      );
    } else if (mark.method === "bordure") {
      parts.push(`all within a bordure ${mark.tincture} for difference`);
    } else if (mark.method === "bordure-compony") {
      parts.push(
        `all within a bordure compony ${mark.tincture} and ${mark.secondaryTincture} for difference`
      );
    } else if (mark.method === "bendlet") {
      parts.push(`overall a bendlet ${mark.tincture} for difference`);
    } else if (mark.method === "baton-sinister") {
      parts.push(`overall a baton sinister ${mark.tincture} for difference`);
    } else if (mark.method === "canton") {
      parts.push(`a canton ${mark.tincture} for difference`);
    } else if (mark.method === "invert-tinctures") {
      parts.push(`tinctures differenced for a cadet branch`);
    }
  }

  return parts.join(", ");
}

export function parseBlazon(blazonText: string, shape: BaseShape = "heater"): HeraldryConfig {
  const norm = blazonText.trim();
  const clauses = norm.split(",").map((s) => s.trim()).filter(Boolean);

  const fillNames = [...Object.keys(ALL_TINCTURES), ...FUR_NAMES];
  const fillRegex = new RegExp(`\\b(${fillNames.join("|")})\\b`, "gi");
  const tinctureNames = Object.keys(ALL_TINCTURES) as TinctureName[];
  const tinctureRegex = new RegExp(`\\b(${tinctureNames.join("|")})\\b`, "gi");

  const canonicalFill = (raw: string): HeraldicFill =>
    fillNames.find((fn) => fn.toLowerCase() === raw.toLowerCase()) as HeraldicFill;

  const lineStyles: LineStyle[] = ["wavy", "indented", "embattled", "engrailed", "invected"];
  const findLineStyle = (txt: string): LineStyle =>
    lineStyles.find((ls) => new RegExp(`\\b${ls}\\b`, "i").test(txt)) ?? "plain";

  const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const uWord = (pattern: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${pattern})(?![\\p{L}\\p{N}])`, "iu");

  const fieldClause = (clauses[0] ?? "Gules").replace(/seme/gi, "Semé");
  const fieldFills = (fieldClause.match(fillRegex) ?? []).map(canonicalFill);
  let division: DivisionId = "plain";
  const divEntries = Object.entries(DIV_NAMES).filter(([, v]) => v !== null) as Array<
    [DivisionId, string]
  >;
  divEntries.sort((a, b) => b[1].length - a[1].length);
  for (const [id, label] of divEntries) {
    if (uWord(escRe(label)).test(fieldClause)) {
      division = id;
      break;
    }
  }

  const primary: HeraldicFill = fieldFills[0] ?? "Gules";
  const secondary: HeraldicFill | undefined =
    division !== "plain" ? fieldFills[1] ?? (fillType(primary) === "metal" ? "Azure" : "Or") : undefined;

  let ordinary: HeraldryConfig["ordinary"] = { type: "none", lineStyle: "plain" };
  let charge: HeraldryConfig["charge"] = null;
  const cadency: CadencyMark[] = [];

  const ordEntries = Object.entries(ORD_NAMES).filter(([, v]) => v !== null) as Array<
    [OrdinaryId, string]
  >;
  ordEntries.sort((a, b) => b[1].length - a[1].length);

  const chargeEntries = getAvailableChargeIds()
    .map((id) => [id, getChargeMeta(id)!] as [string, ChargeMeta])
    .filter(([, meta]) => Boolean(meta));
  chargeEntries.sort((a, b) => b[1].singular.length - a[1].singular.length);

  for (const rawClause of clauses.slice(1)) {
    const clause = rawClause.replace(/\b(cross(?:es)?)\s+pattee\b/gi, "$1 pattée");
    const gen = cadency.length + 1;

    if (/for difference/i.test(clause)) {
      const cTincts = (clause.match(tinctureRegex) ?? []).map(canonicalFill) as TinctureName[];
      const t = cTincts[0] ?? "Argent";
      if (/bordure compony/i.test(clause)) {
        cadency.push({
          method: "bordure-compony",
          tincture: t,
          secondaryTincture: cTincts[1] ?? "Azure",
          generation: gen,
          branchSeed: "parsed",
        });
      } else if (/bordure/i.test(clause)) {
        cadency.push({ method: "bordure", tincture: t, generation: gen, branchSeed: "parsed" });
      } else if (/baton sinister/i.test(clause)) {
        cadency.push({ method: "baton-sinister", tincture: t, generation: gen, branchSeed: "parsed" });
      } else if (/bendlet/i.test(clause)) {
        cadency.push({ method: "bendlet", tincture: t, generation: gen, branchSeed: "parsed" });
      } else if (/canton/i.test(clause)) {
        cadency.push({ method: "canton", tincture: t, generation: gen, branchSeed: "parsed" });
      } else if (/label/i.test(clause)) {
        cadency.push({
          method: "brisure",
          brisure: "label",
          sonOrder: 1,
          tincture: t,
          generation: gen,
          branchSeed: "parsed",
        });
      } else {
        const bId = BRISURE_ORDER.find((b) =>
          uWord(escRe(brisureMeta(b).name)).test(clause)
        );
        cadency.push({
          method: "brisure",
          brisure: bId ?? "crescent",
          tincture: t,
          generation: gen,
          branchSeed: "parsed",
        });
      }
      continue;
    }

    // Mask compound charge phrases before scanning for ordinaries ("cross", "saltire", "pile")
    const ordScanText = clause
      .replace(/\bcross(?:es)?\s+(?:patt[eé]e|moline)\b/gi, " ")
      .replace(/\bin\s+saltire\b/gi, " ");
    const foundOrd = ordEntries.find(([, label]) =>
      uWord(escRe(label)).test(ordScanText)
    );
    const foundCharge = chargeEntries.find(([, meta]) =>
      uWord(`${escRe(meta.plural)}|${escRe(meta.singular)}`).test(clause)
    );
    const clauseTincts = (clause.match(tinctureRegex) ?? []).map(canonicalFill) as TinctureName[];
    const fimbMatch = clause.match(/fimbriated\s+([a-z]+)/i);
    const fimbTincture = fimbMatch ? (canonicalFill(fimbMatch[1]) as TinctureName) : undefined;

    if (foundOrd && /^on\s/i.test(clause) && foundCharge) {
      const ordId = foundOrd[0];
      ordinary = {
        type: ordId,
        lineStyle: LINE_STYLE_SUPPORTED_ORDINARIES.has(ordId) ? findLineStyle(clause) : "plain",
        tincture: clauseTincts[0] ?? "Or",
        fimbriated: fimbTincture,
      };
      const chargeTinctIdx = fimbTincture ? 2 : 1;
      charge = {
        type: foundCharge[0],
        count: /\bthree\b/i.test(clause) ? 3 : 1,
        context: ordId === "chief" ? "on-chief" : ordId === "fess" ? "on-fess" : "on-ordinary",
        tincture: clauseTincts[chargeTinctIdx] ?? "Argent",
        counterchanged: false,
      };
    } else if (foundOrd) {
      const ordId = foundOrd[0];
      ordinary = {
        type: ordId,
        lineStyle: LINE_STYLE_SUPPORTED_ORDINARIES.has(ordId) ? findLineStyle(clause) : "plain",
        tincture: clauseTincts[0] ?? "Or",
        fimbriated: fimbTincture,
      };
    } else if (foundCharge) {
      const counterchanged = /\bcounterchanged\b/i.test(clause);
      charge = {
        type: foundCharge[0],
        count: /\bthree\b/i.test(clause) ? 3 : 1,
        context: "field",
        tincture: counterchanged ? undefined : clauseTincts[0] ?? "Or",
        counterchanged,
      };
    }
  }

  return {
    seed: `parsed:${norm}`,
    shape,
    field: {
      division,
      lineStyle: findLineStyle(fieldClause),
      primary,
      secondary,
    },
    ordinary,
    charge,
    cadency,
    lineage: { generation: cadency.length },
  };
}

// ============================================================================
// Core Contained Renderer (All Shapes, Zero Text, Zero External Extensions)
// ============================================================================

function renderContainedContent(
  config: HeraldryConfig,
  uid: string,
  chargeDetails: boolean
): { defs: string; layers: string } {
  const shape = SHAPES[config.shape];
  const cy = shape.cy;
  const h = shape.bottomY - shape.topY;
  const chiefBottom = Math.round(shape.topY + h * 0.24);

  // Marshalled Arms (Impaled or Quartered)
  if (config.marshalling) {
    const subDefs: string[] = [];
    const subLayers: string[] = [];
    const clipPaths: string[] = [];

    if (config.marshalling.mode === "impaled") {
      const [dexter, sinister] = config.marshalling.arms;
      const dRes = renderContainedContent({ ...dexter, shape: config.shape }, `${uid}-q0`, chargeDetails);
      const sRes = renderContainedContent({ ...sinister, shape: config.shape }, `${uid}-q1`, chargeDetails);
      subDefs.push(dRes.defs, sRes.defs);
      clipPaths.push(
        `<clipPath id="h-imp-l-${uid}"><rect x="-50" y="-50" width="150" height="340"/></clipPath>`,
        `<clipPath id="h-imp-r-${uid}"><rect x="100" y="-50" width="150" height="340"/></clipPath>`
      );
      const scale = shape.isWideBanner ? 0.48 : 0.5;
      subLayers.push(
        `<g clip-path="url(#h-imp-l-${uid})"><g transform="translate(57.5 ${cy}) scale(${scale}) translate(-100 -${cy})">${dRes.layers}</g></g>`,
        `<g clip-path="url(#h-imp-r-${uid})"><g transform="translate(142.5 ${cy}) scale(${scale}) translate(-100 -${cy})">${sRes.layers}</g></g>`,
        `<path d="M 100 0 V 240" stroke="#0f172a" stroke-width="1.4"/>`
      );
    } else {
      const isTapered = config.shape === "kite" || config.shape === "lozenge";
      const sTop = shape.isWideBanner ? 0.34 : isTapered ? 0.38 : 0.45;
      const sBot = shape.isWideBanner ? 0.34 : isTapered ? 0.36 : 0.44;
      const topY = (shape.topY + cy) / 2 + (isTapered ? 6 : 0);
      const botY = (cy + shape.bottomY) / 2 - (isTapered ? 8 : 0);
      const bxTopL = isTapered ? 66 : 57.5;
      const bxTopR = isTapered ? 134 : 142.5;
      const bxBotL = isTapered ? 68 : 60;
      const bxBotR = isTapered ? 132 : 140;
      const boxes = [
        { x: -50, y: -50, w: 150, h: cy + 50, tx: bxTopL, ty: topY, s: sTop },
        { x: 100, y: -50, w: 150, h: cy + 50, tx: bxTopR, ty: topY, s: sTop },
        { x: -50, y: cy, w: 150, h: 290 - cy, tx: bxBotL, ty: botY, s: sBot },
        { x: 100, y: cy, w: 150, h: 290 - cy, tx: bxBotR, ty: botY, s: sBot },
      ];
      config.marshalling.arms.slice(0, 4).forEach((arm, idx) => {
        const b = boxes[idx];
        const qRes = renderContainedContent({ ...arm, shape: config.shape }, `${uid}-q${idx}`, chargeDetails);
        subDefs.push(qRes.defs);
        clipPaths.push(
          `<clipPath id="h-qtr-${idx}-${uid}"><rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}"/></clipPath>`
        );
        subLayers.push(
          `<g clip-path="url(#h-qtr-${idx}-${uid})"><g transform="translate(${b.tx} ${b.ty}) scale(${b.s}) translate(-100 -${cy})">${qRes.layers}</g></g>`
        );
      });
      subLayers.push(`<path d="M 100 0 V 240 M 0 ${cy} H 200" stroke="#0f172a" stroke-width="1.3"/>`);
    }

    if (config.marshalling.inescutcheon) {
      const esc = config.marshalling.inescutcheon;
      const eRes = renderContainedContent({ ...esc, shape: "heater" }, `${uid}-esc`, chargeDetails);
      subDefs.push(eRes.defs);
      clipPaths.push(`<clipPath id="h-esc-clip-${uid}"><path d="${SHAPES.heater.path}"/></clipPath>`);
      const escScale = shape.isWideBanner ? 0.28 : 0.35;
      subLayers.push(
        `<g transform="translate(100 ${cy}) scale(${escScale}) translate(-100 -108)">` +
          `<g clip-path="url(#h-esc-clip-${uid})">${eRes.layers}</g>` +
          `<path d="${SHAPES.heater.path}" fill="none" stroke="#0f172a" stroke-width="6" stroke-linejoin="round"/>` +
          `</g>`
      );
    }

    return { defs: [...clipPaths, ...subDefs].join(""), layers: subLayers.join("") };
  }

  const divClipId = `h-div-${uid}`;
  const variedId = `h-varied-${uid}`;

  const { defs: fillDefs, fillAttr, ccPatternId, ccInkPatternId } = buildFillDefs(
    uid,
    config.field.primary,
    config.field.secondary,
    config.field.division,
    shape
  );

  const isPatternDiv = PATTERN_DIVISIONS.has(config.field.division);
  const divPathStr = isPatternDiv
    ? null
    : divisionPath(config.field.division, config.field.lineStyle, cy);

  const fieldLayer = isPatternDiv
    ? `<rect x="-250" y="-250" width="700" height="740" fill="url(#${variedId})"/>`
    : `<rect x="-250" y="-250" width="700" height="740" fill="${fillAttr(config.field.primary)}"/>` +
      (divPathStr && config.field.secondary
        ? `<path d="${divPathStr}" fill="${fillAttr(config.field.secondary)}"/>`
        : "") +
      (config.field.division === "per-pall"
        ? `<path d="M 100 ${cy} V 540" stroke="#0f172a" stroke-width="1.3"/>`
        : "");

  const fieldSwatches = getFieldBackgroundSwatches(config.field, true);
  const primaryOnlySwatches = getFieldBackgroundSwatches(config.field, false);

  let ordinaryLayer = "";
  let resolvedOrdinaryHex: string | null = null;
  if (config.ordinary.type !== "none" && config.ordinary.tincture) {
    const rawOrdHex = ALL_TINCTURES[config.ordinary.tincture].hex;
    const isFrameOrd =
      config.ordinary.type === "bordure" ||
      config.ordinary.type === "orle" ||
      config.ordinary.type === "double-tressure";
    const oHex = config.ordinary.fimbriated
      ? rawOrdHex
      : ensureReadableForegroundHex(rawOrdHex, isFrameOrd ? fieldSwatches : primaryOnlySwatches, false);
    resolvedOrdinaryHex = oHex;
    const fimbHex = config.ordinary.fimbriated
      ? ensureReadableForegroundHex(
          ALL_TINCTURES[config.ordinary.fimbriated].hex,
          [...fieldSwatches, { hex: oHex, weight: 1 }],
          false
        )
      : null;

    if (config.ordinary.type === "bordure") {
      ordinaryLayer = `<path d="${shape.path}" fill="none" stroke="${oHex}" stroke-width="${shape.isWideBanner ? 20 : 26}"/>`;
    } else if (config.ordinary.type === "orle") {
      ordinaryLayer = `<path d="${shape.path}" fill="none" stroke="${oHex}" stroke-width="8" transform="translate(100 ${cy}) scale(0.76) translate(-100 -${cy})"/>`;
    } else if (config.ordinary.type === "double-tressure") {
      ordinaryLayer =
        `<path d="${shape.path}" fill="none" stroke="${oHex}" stroke-width="4.5" transform="translate(100 ${cy}) scale(0.83) translate(-100 -${cy})"/>` +
        `<path d="${shape.path}" fill="none" stroke="${oHex}" stroke-width="4.5" transform="translate(100 ${cy}) scale(0.71) translate(-100 -${cy})"/>`;
    } else {
      const oPath = ordinaryPath(config.ordinary.type, config.ordinary.lineStyle, shape);
      if (oPath) {
        if (fimbHex) {
          ordinaryLayer = `<path d="${oPath}" fill="${oHex}" stroke="${fimbHex}" stroke-width="4" paint-order="stroke"/>`;
        } else {
          ordinaryLayer = `<path d="${oPath}" fill="${oHex}"/>`;
        }
      }
    }
  }

  let chargeLayer = "";
  const cMeta = config.charge ? getChargeMeta(config.charge.type) : undefined;
  if (config.charge && cMeta) {
    const cs = shape.chargeScale;
    let placements: Array<{ x: number; y: number; s: number }> = [];

    if (config.charge.context === "on-chief") {
      const chiefCy = Math.round((shape.topY + chiefBottom) / 2);
      const s = shape.isWideBanner ? 0.3 : 0.4;
      placements =
        config.charge.count === 3
          ? [
              { x: 54, y: chiefCy, s },
              { x: 100, y: chiefCy, s },
              { x: 146, y: chiefCy, s },
            ]
          : [{ x: 100, y: chiefCy, s: s + 0.03 }];
    } else if (config.charge.context === "on-fess") {
      const s = shape.isWideBanner ? 0.34 : 0.4;
      placements =
        config.charge.count === 3
          ? [
              { x: 54, y: cy, s },
              { x: 100, y: cy, s },
              { x: 146, y: cy, s },
            ]
          : [{ x: 100, y: cy, s: s + 0.05 }];
    } else if (config.charge.context === "on-ordinary") {
      if (config.ordinary.type === "canton") {
        placements = [{ x: shape.leftX + 38, y: shape.topY + 32, s: 0.36 }];
      } else if (config.ordinary.type === "quarter") {
        placements = [{ x: shape.leftX + 44, y: shape.topY + 46, s: 0.48 }];
      } else if (config.ordinary.type === "pile") {
        placements = [{ x: 100, y: cy - 18, s: 0.42 }];
      } else {
        placements = [{ x: 100, y: cy, s: shape.isWideBanner ? 0.42 : 0.46 }];
      }
    } else if (config.ordinary.type === "chevron") {
      placements =
        config.charge.count === 3
          ? [
              { x: 60, y: shape.topY + h * 0.23, s: 0.54 * cs },
              { x: 140, y: shape.topY + h * 0.23, s: 0.54 * cs },
              { x: 100, y: cy + h * 0.24, s: 0.54 * cs },
            ]
          : [{ x: 100, y: cy + h * 0.23, s: 0.76 * cs }];
    } else if (config.ordinary.type === "chevron-inverted") {
      placements = [{ x: 100, y: shape.topY + h * 0.27, s: 0.68 * cs }];
    } else if (config.ordinary.type === "chief") {
      const lowerH = shape.bottomY - chiefBottom;
      const belowChiefCy = Math.round((chiefBottom + shape.bottomY) / 2) - 3;
      placements =
        config.charge.count === 3 && shape.wideChief
          ? [
              { x: 64, y: Math.round(chiefBottom + lowerH * 0.28), s: 0.62 * cs },
              { x: 136, y: Math.round(chiefBottom + lowerH * 0.28), s: 0.62 * cs },
              { x: 100, y: Math.round(chiefBottom + lowerH * 0.68), s: 0.62 * cs },
            ]
          : [{ x: 100, y: belowChiefCy, s: 1.0 * cs }];
    } else if (
      config.ordinary.type === "bordure" ||
      config.ordinary.type === "orle" ||
      config.ordinary.type === "double-tressure"
    ) {
      placements =
        config.charge.count === 3 && shape.wideChief
          ? [
              { x: 70, y: shape.topY + h * 0.31, s: 0.54 * cs },
              { x: 130, y: shape.topY + h * 0.31, s: 0.54 * cs },
              { x: 100, y: shape.topY + h * 0.66, s: 0.54 * cs },
            ]
          : [{ x: 100, y: cy, s: 0.94 * cs }];
    } else if (config.ordinary.type === "flaunches") {
      placements = [{ x: 100, y: cy, s: 0.96 * cs }];
    } else if (config.charge.count === 3) {
      if (shape.isWideBanner) {
        placements = [
          { x: 50, y: cy, s: 0.65 * cs },
          { x: 100, y: cy, s: 0.65 * cs },
          { x: 150, y: cy, s: 0.65 * cs },
        ];
      } else if (!shape.wideChief) {
        placements = [
          { x: 74, y: shape.topY + h * 0.35, s: 0.56 * cs },
          { x: 126, y: shape.topY + h * 0.35, s: 0.56 * cs },
          { x: 100, y: shape.topY + h * 0.67, s: 0.56 * cs },
        ];
      } else {
        placements = [
          { x: 64, y: shape.topY + h * 0.29, s: 0.7 * cs },
          { x: 136, y: shape.topY + h * 0.29, s: 0.7 * cs },
          { x: 100, y: shape.topY + h * 0.68, s: 0.7 * cs },
        ];
      }
    } else {
      placements = [{ x: 100, y: cy, s: 1.24 * cs }];
    }

    const chargeBgSwatches: BgSwatch[] =
      config.charge.context !== "field" && resolvedOrdinaryHex
        ? [{ hex: resolvedOrdinaryHex, weight: 1 }]
        : config.ordinary.type === "chevron" && resolvedOrdinaryHex
          ? [...fieldSwatches, { hex: resolvedOrdinaryHex, weight: 0.45 }]
          : fieldSwatches;

    const requestedCustomHex =
      config.charge.customFillHex && normalizeHex(config.charge.customFillHex)
        ? normalizeHex(config.charge.customFillHex)!
        : null;
    const rawChargeTincture =
      config.charge.tincture ??
      pickHighContrastTincture(() => 0, chargeBgSwatches, contrastPool(fillType(config.field.primary))).name;
    const safeChargeHex = requestedCustomHex
      ? ensureReadableForegroundHex(requestedCustomHex, chargeBgSwatches, true)
      : ensureReadableForegroundHex(ALL_TINCTURES[rawChargeTincture].hex, chargeBgSwatches, false);

    const detailCandidate =
      config.charge.type === "rose"
        ? relativeLuminance(safeChargeHex) > 0.45
          ? "#C82829"
          : "#F6C844"
        : wcagContrastRatio("#C82829", safeChargeHex) >= 2.2
          ? "#C82829"
          : wcagContrastRatio("#1D4ED8", safeChargeHex) >= 2.2
            ? "#1D4ED8"
            : "#F6C844";
    const detailHex =
      wcagContrastRatio(detailCandidate, safeChargeHex) >= 1.8
        ? detailCandidate
        : relativeLuminance(safeChargeHex) > 0.4
          ? "#1E293B"
          : "#F8FAFC";
    const inkHex = relativeLuminance(safeChargeHex) < 0.14 ? "#E2E8F0" : "#0f172a";

    const chargeScaleMul = Math.max(0.25, Math.min(2.2, config.charge.scale ?? 1));
    const chargeOffsetX = Math.max(-80, Math.min(80, config.charge.offsetX ?? 0));
    const chargeOffsetY = Math.max(-80, Math.min(80, config.charge.offsetY ?? 0));
    const chargeRotation = Math.max(-180, Math.min(180, config.charge.rotation ?? 0));
    const flipXSign = config.charge.flipX ? -1 : 1;
    const flipYSign = config.charge.flipY ? -1 : 1;
    const chargeOpacity = Math.max(0.1, Math.min(1, config.charge.opacity ?? 1));
    const opacityAttr = chargeOpacity < 0.999 ? ` opacity="${f(chargeOpacity)}"` : "";

    const strokeEnabled = Boolean(config.charge.strokeEnabled && (config.charge.strokeWidth ?? 1) > 0);
    const strokeColor = config.charge.strokeColor || "#0f172a";
    const strokeWidth = Math.max(0, Math.min(4, config.charge.strokeWidth ?? 1));
    const strokeAttr = strokeEnabled
      ? ` stroke="${escapeXml(strokeColor)}" stroke-width="${f(strokeWidth)}" vector-effect="non-scaling-stroke" stroke-linejoin="round"`
      : "";

    const vb = cMeta.viewBoxSize && cMeta.viewBoxSize > 0 ? cMeta.viewBoxSize : 512;
    const normScale = 75.776 / vb; // matches 512 * 0.148
    const halfVb = vb / 2;

    const buildChargeTransform = (x: number, y: number, s: number) => {
      const tx = x + chargeOffsetX;
      const ty = y + chargeOffsetY;
      const rotPart = chargeRotation !== 0 ? ` rotate(${f(chargeRotation)})` : "";
      if (cMeta.viewBoxSize !== undefined || cMeta.isCustom) {
        const sx = flipXSign * s * chargeScaleMul * normScale;
        const sy = flipYSign * s * chargeScaleMul * normScale;
        return `translate(${f(tx)} ${f(ty)})${rotPart} scale(${f(sx)} ${f(sy)}) translate(${f(-halfVb)} ${f(-halfVb)})`;
      }
      return `translate(${f(tx)} ${f(ty)})${rotPart} scale(${f(flipXSign * s * chargeScaleMul)} ${f(flipYSign * s * chargeScaleMul)})`;
    };

    const fillRuleAttr =
      cMeta.viewBoxSize !== undefined || cMeta.isCustom
        ? `fill-rule="nonzero"`
        : `fill-rule="evenodd"`;

    const renderBaseAndDetails = (fill: string, withDetails = false, dHex = detailHex, iHex = inkHex) =>
      placements
        .map(({ x, y, s }) => {
          const tf = buildChargeTransform(x, y, s);
          const base = `<path d="${cMeta.path}" fill="${fill}" ${fillRuleAttr}${opacityAttr}${strokeAttr} transform="${tf}"/>`;
          const det =
            withDetails && chargeDetails && cMeta.detailPath
              ? `<path d="${cMeta.detailPath}" fill="${dHex}" ${fillRuleAttr}${opacityAttr} transform="${tf}"/>`
              : "";
          const ink =
            withDetails && chargeDetails && cMeta.inkPath
              ? `<path d="${cMeta.inkPath}" fill="none" stroke="${iHex}" stroke-width="1.2" stroke-opacity="0.82" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round" transform="${tf}"/>`
              : "";
          return base + det + ink;
        })
        .join("");

    const pairContrast = config.field.secondary
      ? wcagContrastRatio(
          getFillRepresentativeHexes(config.field.primary)[0],
          getFillRepresentativeHexes(config.field.secondary)[0]
        )
      : 0;
    const isPatternCounterchange =
      Boolean(config.charge.counterchanged && ccPatternId && config.field.secondary) &&
      pairContrast >= 2.4;
    const isGeometricCounterchange =
      Boolean(config.charge.counterchanged && divPathStr && config.field.secondary) &&
      !NON_COUNTERCHANGE_DIVISIONS.has(config.field.division) &&
      pairContrast >= 2.4;

    const pickDetailAndInk = (bgHex: string): { det: string; ink: string } => {
      const dCand =
        config.charge?.type === "rose"
          ? relativeLuminance(bgHex) > 0.45
            ? "#C82829"
            : "#F6C844"
          : wcagContrastRatio("#C82829", bgHex) >= 2.2
            ? "#C82829"
            : wcagContrastRatio("#1D4ED8", bgHex) >= 2.2
              ? "#1D4ED8"
              : "#F6C844";
      const det =
        wcagContrastRatio(dCand, bgHex) >= 1.8
          ? dCand
          : relativeLuminance(bgHex) > 0.4
            ? "#1E293B"
            : "#F8FAFC";
      const ink = relativeLuminance(bgHex) < 0.14 ? "#E2E8F0" : "#0f172a";
      return { det, ink };
    };

    if (isPatternCounterchange && ccPatternId) {
      // Exact swapped-pattern counterchange so stripes, checks, bends, chevrons & lozenges invert pixel-for-pixel
      const inkStroke = ccInkPatternId ? `url(#${ccInkPatternId})` : inkHex;
      const base = placements
        .map(({ x, y, s }) => {
          const tf = buildChargeTransform(x, y, s);
          const shapeEl = `<path d="${cMeta.path}" fill="url(#${ccPatternId})" ${fillRuleAttr}${opacityAttr}${strokeAttr} transform="${tf}"/>`;
          const inkEl =
            chargeDetails && cMeta.inkPath
              ? `<path d="${cMeta.inkPath}" fill="none" stroke="${inkStroke}" stroke-width="1.2" stroke-opacity="0.8" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round" transform="${tf}"/>`
              : "";
          return shapeEl + inkEl;
        })
        .join("");
      chargeLayer = `<g>${base}</g>`;
    } else if (isGeometricCounterchange && config.field.secondary) {
      // True 2-half geometric counterchange with luminance-matched detail & ink per half
      const secRep = getFillRepresentativeHexes(config.field.secondary)[0];
      const priRep = getFillRepresentativeHexes(config.field.primary)[0];
      const secTone = pickDetailAndInk(secRep);
      const priTone = pickDetailAndInk(priRep);
      chargeLayer =
        `<g>${renderBaseAndDetails(fillAttr(config.field.secondary), true, secTone.det, secTone.ink)}</g>` +
        `<g clip-path="url(#${divClipId})">${renderBaseAndDetails(fillAttr(config.field.primary), true, priTone.det, priTone.ink)}</g>`;
    } else {
      // Unified single high-contrast fill (no unwanted half-and-half auto-splitting)
      chargeLayer = `<g>${renderBaseAndDetails(safeChargeHex, true)}</g>`;
    }
  }

  const cadencyLayer = config.cadency
    .map((mark, idx) => {
      const chiefOccupied =
        (config.ordinary.type === "chief" && config.charge?.context === "on-chief") ||
        config.ordinary.type === "canton";
      const brisureBgSwatches: BgSwatch[] =
        mark.method === "brisure"
          ? config.ordinary.type === "chief" && resolvedOrdinaryHex && mark.brisure !== "label" && !chiefOccupied
            ? [{ hex: resolvedOrdinaryHex, weight: 1 }]
            : config.ordinary.type === "canton" && resolvedOrdinaryHex && idx === 0
              ? [{ hex: resolvedOrdinaryHex, weight: 1 }]
              : fieldSwatches
          : fieldSwatches;
      const cHex = ensureReadableForegroundHex(
        ALL_TINCTURES[mark.tincture].hex,
        brisureBgSwatches,
        false
      );
      if (mark.method === "brisure" && mark.brisure) {
        const b = brisureMeta(mark.brisure);
        let bx = 100;
        let by = mark.brisure === "label" ? shape.topY + 18 : shape.topY + 26;

        if (mark.brisure !== "label") {
          if (chiefOccupied) {
            bx = config.ordinary.type === "canton" ? 142 : 100;
            by = config.ordinary.type === "canton" ? shape.topY + 26 : chiefBottom + 16;
          } else if (idx > 0) {
            bx = idx % 2 === 1 ? 58 : 142;
            by = shape.topY + 26;
          }
        }
        const brisureTf =
          b.viewBoxSize === 512
            ? `translate(${bx} ${by}) scale(${f(b.scale * 0.148)}) translate(-256 -256)`
            : `translate(${bx} ${by}) scale(${b.scale})`;
        const brisureRule = b.viewBoxSize === 512 ? 'nonzero' : 'evenodd';
        return `<path d="${b.path}" fill="${cHex}" fill-rule="${brisureRule}" transform="${brisureTf}"/>`;
      }
      if (mark.method === "bordure") {
        return `<path d="${shape.path}" fill="none" stroke="${cHex}" stroke-width="${shape.isWideBanner ? 18 : 24}"/>`;
      }
      if (mark.method === "bordure-compony" && mark.secondaryTincture) {
        const sHex = ALL_TINCTURES[mark.secondaryTincture].hex;
        const bw = shape.isWideBanner ? 18 : 24;
        return (
          `<path d="${shape.path}" fill="none" stroke="${cHex}" stroke-width="${bw}"/>` +
          `<path d="${shape.path}" fill="none" stroke="${sHex}" stroke-width="${bw}" stroke-dasharray="22 22"/>`
        );
      }
      if (mark.method === "bendlet") {
        return `<path d="M -40 ${cy - 150} L -40 ${cy - 130} L 240 ${cy + 150} L 240 ${cy + 130} Z" fill="${cHex}" stroke="#0f172a" stroke-width="1.2"/>`;
      }
      if (mark.method === "baton-sinister") {
        return `<path d="M 159.5 ${cy - 64} L 168.5 ${cy - 55} L 40.5 ${cy + 73} L 31.5 ${cy + 64} Z" fill="${cHex}" stroke="#0f172a" stroke-width="1.3"/>`;
      }
      if (mark.method === "canton") {
        return `<rect x="-40" y="-40" width="${shape.leftX + 108}" height="${shape.topY + 100}" fill="${cHex}" stroke="#0f172a" stroke-width="1.5"/>`;
      }
      return "";
    })
    .join("");

  const defs = [
    divPathStr ? `<clipPath id="${divClipId}"><path d="${divPathStr}"/></clipPath>` : "",
    fillDefs,
  ]
    .filter(Boolean)
    .join("");

  return { defs, layers: `${fieldLayer}${ordinaryLayer}${chargeLayer}${cadencyLayer}` };
}

export function renderHeraldry(
  config: HeraldryConfig,
  options: RenderOptions = {}
): HeraldryResult {
  const sheen = options.sheen ?? true;
  const outline = options.outline ?? true;
  const chargeDetails = options.chargeDetails ?? true;
  const w = options.width ?? 200;
  const h = options.height ?? 240;

  const fullHash = hashSeed(`${JSON.stringify(config)}::${options.instanceId ?? ""}`);
  const uid = fullHash.toString(36);
  const shape = SHAPES[config.shape];
  const blazon = buildBlazon(config);

  const clipId = `h-clip-${uid}`;
  const sheenId = `h-sheen-${uid}`;

  const { defs: contentDefs, layers } = renderContainedContent(config, uid, chargeDetails);

  const shapeDefs = [
    `<clipPath id="${clipId}"><path d="${shape.path}"/></clipPath>`,
    contentDefs,
    sheen
      ? `<linearGradient id="${sheenId}" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fff" stop-opacity="0.14"/><stop offset="50%" stop-color="#fff" stop-opacity="0"/><stop offset="100%" stop-color="#000" stop-opacity="0.15"/></linearGradient>`
      : "",
  ]
    .filter(Boolean)
    .join("");

  const showOutline = config.shieldOutline !== undefined ? config.shieldOutline : outline;
  const oColor = config.shieldOutlineColor || "#0f172a";
  const oWidth = Math.max(0, Math.min(10, config.shieldOutlineWidth ?? 4));
  const inner = [
    `<g clip-path="url(#${clipId})">`,
    layers,
    sheen ? `<rect x="0" y="0" width="200" height="240" fill="url(#${sheenId})" pointer-events="none"/>` : "",
    `</g>`,
    showOutline && oWidth > 0 ? `<path d="${shape.path}" fill="none" stroke="${escapeXml(oColor)}" stroke-width="${f(oWidth)}" stroke-linejoin="round"/>` : "",
  ]
    .filter(Boolean)
    .join("");

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 240" width="${w}" height="${h}" role="img" aria-label="${escapeXml(blazon)}"><defs>${shapeDefs}</defs>${inner}</svg>`;
  return { svg, blazon, config };
}

function renderCrownGraphic(tier: HeraldicRankTier, accentHex: string): string {
  // Centered at x=140, y=38
  if (tier === "emperor") {
    return (
      `<g transform="translate(140 38)" stroke="#0f172a" stroke-width="1.3" stroke-linejoin="round">` +
      `<path d="M -38 14 C -42 -10, -24 -26, 0 -28 C 24 -26, 42 -10, 38 14 Z" fill="#991B1B"/>` +
      `<path d="M -26 12 C -26 -14, -10 -28, 0 -30 C 10 -28, 26 -14, 26 12" fill="none" stroke="#F6C844" stroke-width="4.5"/>` +
      `<path d="M 0 -30 V 14" fill="none" stroke="#F6C844" stroke-width="4"/>` +
      `<path d="M -42 14 L -48 -6 L -28 3 L -15 -14 L 0 0 L 15 -14 L 28 3 L 48 -6 L 42 14 Z" fill="#F6C844"/>` +
      `<rect x="-42" y="12" width="84" height="9" rx="2" fill="#F6C844"/>` +
      `<path d="M 0 -38 V -27 M -4 -33 H 4" stroke="#F6C844" stroke-width="2.6" stroke-linecap="round"/>` +
      `<circle cx="-22" cy="16.5" r="2.2" fill="#1D4ED8"/><circle cx="0" cy="16.5" r="2.5" fill="#DC2626"/><circle cx="22" cy="16.5" r="2.2" fill="#1D4ED8"/>` +
      `</g>`
    );
  }
  if (tier === "king") {
    return (
      `<g transform="translate(140 40)" stroke="#0f172a" stroke-width="1.3" stroke-linejoin="round">` +
      `<path d="M -34 12 C -34 -8, -14 -20, 0 -20 C 14 -20, 34 -8, 34 12 Z" fill="${accentHex}" opacity="0.88"/>` +
      `<path d="M -40 12 L -46 -12 L -26 2 L -14 -16 L 0 0 L 14 -16 L 26 2 L 46 -12 L 40 12 Z" fill="#F6C844"/>` +
      `<rect x="-40" y="10" width="80" height="8.5" rx="2" fill="#F6C844"/>` +
      `<circle cx="-46" cy="-14" r="3" fill="#F6C844"/><circle cx="-14" cy="-18" r="3.4" fill="#F6C844"/><circle cx="14" cy="-18" r="3.4" fill="#F6C844"/><circle cx="46" cy="-14" r="3" fill="#F6C844"/>` +
      `<circle cx="0" cy="14.2" r="2.4" fill="#DC2626"/><circle cx="-20" cy="14.2" r="2" fill="#F8FAFC"/><circle cx="20" cy="14.2" r="2" fill="#F8FAFC"/>` +
      `</g>`
    );
  }
  if (tier === "duke") {
    return (
      `<g transform="translate(140 42)" stroke="#0f172a" stroke-width="1.3" stroke-linejoin="round">` +
      `<path d="M -36 12 L -40 -6 L -24 3 L -12 -11 L 0 3 L 12 -11 L 24 3 L 40 -6 L 36 12 Z" fill="#F6C844"/>` +
      `<rect x="-36" y="10" width="72" height="8" rx="2" fill="#F6C844"/>` +
      `<circle cx="-24" cy="-2" r="2.5" fill="#F8FAFC"/><circle cx="0" cy="-2" r="2.5" fill="#F8FAFC"/><circle cx="24" cy="-2" r="2.5" fill="#F8FAFC"/>` +
      `</g>`
    );
  }
  if (tier === "count") {
    return (
      `<g transform="translate(140 43)" stroke="#0f172a" stroke-width="1.2" stroke-linejoin="round">` +
      `<rect x="-34" y="8" width="68" height="8" rx="2" fill="#F6C844"/>` +
      `<path d="M -28 8 V -3 M -14 8 V -5 M 0 8 V -6 M 14 8 V -5 M 28 8 V -3" stroke="#F6C844" stroke-width="2.4"/>` +
      `<circle cx="-28" cy="-5" r="3.2" fill="#F8FAFC"/><circle cx="-14" cy="-7" r="3.2" fill="#F8FAFC"/><circle cx="0" cy="-8" r="3.6" fill="#F8FAFC"/><circle cx="14" cy="-7" r="3.2" fill="#F8FAFC"/><circle cx="28" cy="-5" r="3.2" fill="#F8FAFC"/>` +
      `</g>`
    );
  }
  if (tier === "baron") {
    return (
      `<g transform="translate(140 44)" stroke="#0f172a" stroke-width="1.2" stroke-linejoin="round">` +
      `<rect x="-32" y="7" width="64" height="8" rx="2" fill="#D97706"/>` +
      `<circle cx="-22" cy="4" r="3.5" fill="#F8FAFC"/><circle cx="0" cy="3" r="3.8" fill="#F8FAFC"/><circle cx="22" cy="4" r="3.5" fill="#F8FAFC"/>` +
      `</g>`
    );
  }
  if (tier === "mayor") {
    return (
      `<g transform="translate(140 42)" stroke="#0f172a" stroke-width="1.3" stroke-linejoin="round" fill="#D6CEBE">` +
      `<rect x="-36" y="4" width="72" height="14" rx="1"/>` +
      `<path d="M -36 4 V -7 H -22 V 4 M -12 4 V -9 H 12 V 4 M 22 4 V -7 H 36 V 4"/>` +
      `<path d="M -30 -7 H -26 M -4 -9 H 4 M 26 -7 H 30" stroke="#0f172a" stroke-width="2"/>` +
      `</g>`
    );
  }
  // commoner / knightly tilting helm + torse
  return (
    `<g transform="translate(140 42)" stroke="#0f172a" stroke-width="1.3" stroke-linejoin="round">` +
    `<path d="M -22 14 L -18 -14 C -10 -22, 10 -22, 18 -14 L 22 14 Z" fill="#94A3B8"/>` +
    `<path d="M -14 -4 H 14 M 0 -10 V 8" stroke="#1E293B" stroke-width="2"/>` +
    `<rect x="-25" y="10" width="50" height="6" rx="3" fill="#F6C844"/>` +
    `</g>`
  );
}

export function renderAchievementSvg(
  config: HeraldryConfig,
  options: RenderAchievementOptions = {}
): HeraldryResult {
  const sheen = options.sheen ?? true;
  const outline = options.outline ?? true;
  const chargeDetails = options.chargeDetails ?? true;
  const rankTier: HeraldicRankTier = options.rankTier ?? "king";
  const showSupporters = options.showSupporters ?? true;
  const mottoText = (options.motto || "").trim();
  const showMotto = (options.showMotto ?? Boolean(mottoText)) && mottoText.length > 0;
  const w = options.width ?? 280;
  const h = options.height ?? 300;

  const fullHash = hashSeed(`${JSON.stringify(config)}::ach::${rankTier}::${mottoText}::${options.instanceId ?? ""}`);
  const uid = fullHash.toString(36);
  const shape = SHAPES[config.shape];
  const blazon = buildBlazon(config);

  const clipId = `ha-clip-${uid}`;
  const sheenId = `ha-sheen-${uid}`;
  const { defs: contentDefs, layers } = renderContainedContent(config, uid, chargeDetails);

  const primaryHex =
    config.field.primary in ALL_TINCTURES
      ? ALL_TINCTURES[config.field.primary as TinctureName].hex
      : "#991B1B";

  // Mantling / Laurel Wreath framing
  const laurelPath = getAchievementLaurelSvg(primaryHex);
  const crownSvg = renderCrownGraphic(rankTier, primaryHex);
  const mottoUpper = mottoText.toUpperCase();
  const mottoDisplay = mottoUpper.length > 44 ? `${mottoUpper.slice(0, 43).trimEnd()}…` : mottoUpper;
  const mottoFontSize =
    mottoDisplay.length > 34 ? 7.0 :
    mottoDisplay.length > 28 ? 8.0 :
    mottoDisplay.length > 22 ? 8.9 :
    mottoDisplay.length > 18 ? 9.7 : 10.5;
  const mottoLetterSpacing = mottoDisplay.length > 28 ? 0.35 : mottoDisplay.length > 20 ? 0.75 : 1.2;
  const mottoFitAttr = mottoDisplay.length > 26 ? ` textLength="194" lengthAdjust="spacingAndGlyphs"` : "";
  const mottoSvg = showMotto
    ? `<g transform="translate(140 272)">` +
      `<path d="M -108 -10 Q -55 -2, 0 -4 Q 55 -2, 108 -10 L 118 4 L 104 14 Q 52 21, 0 18 Q -52 21, -104 14 L -118 4 Z" fill="#F4EFE4" stroke="#78350F" stroke-width="1.3"/>` +
      `<path d="M -104 14 L -96 4 L -108 -10 M 104 14 L 96 4 L 108 -10" fill="none" stroke="#B45309" stroke-width="1"/>` +
      `<text x="0" y="9" text-anchor="middle" font-family="Cinzel, Georgia, serif" font-size="${mottoFontSize}" font-weight="700" letter-spacing="${mottoLetterSpacing}" fill="#292524"${mottoFitAttr}>${escapeXml(mottoDisplay)}</text>` +
      `</g>`
    : "";

  const defs = [
    `<clipPath id="${clipId}"><path d="${shape.path}"/></clipPath>`,
    contentDefs,
    sheen
      ? `<linearGradient id="${sheenId}" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fff" stop-opacity="0.14"/><stop offset="50%" stop-color="#fff" stop-opacity="0"/><stop offset="100%" stop-color="#000" stop-opacity="0.16"/></linearGradient>`
      : "",
  ]
    .filter(Boolean)
    .join("");

  const showAchOutline = config.shieldOutline !== undefined ? config.shieldOutline : outline;
  const achOColor = config.shieldOutlineColor || "#0f172a";
  const achOWidth = Math.max(0, Math.min(10, config.shieldOutlineWidth ?? 4.2));
  const shieldGroup =
    `<g transform="translate(140 156) scale(0.84) translate(-100 -120)">` +
    `<g clip-path="url(#${clipId})">${layers}` +
    (sheen ? `<rect x="0" y="0" width="200" height="240" fill="url(#${sheenId})" pointer-events="none"/>` : "") +
    `</g>` +
    (showAchOutline && achOWidth > 0 ? `<path d="${shape.path}" fill="none" stroke="${escapeXml(achOColor)}" stroke-width="${f(achOWidth)}" stroke-linejoin="round"/>` : "") +
    `</g>`;

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 300" width="${w}" height="${h}" role="img" aria-label="${escapeXml(blazon)}">` +
    `<defs>${defs}</defs>` +
    (showSupporters ? laurelPath : "") +
    crownSvg +
    shieldGroup +
    mottoSvg +
    `</svg>`;

  return { svg, blazon, config };
}

function getAchievementLaurelSvg(accentHex: string): string {
  // Subtle acanthus mantling plumes + heraldic laurel boughs flanking the shield
  const leafPair = (side: 1 | -1, y: number, ang: number) =>
    `<g transform="translate(${140 + side * 86} ${y}) rotate(${side * ang}) scale(${side} 1)">` +
    `<path d="M 0 0 C -12 -16, -24 -12, -26 4 C -18 14, -4 12, 0 0 Z" fill="#D97706" fill-opacity="0.22" stroke="#78350F" stroke-width="1"/>` +
    `</g>`;
  const leaves = [
    leafPair(-1, 108, -28),
    leafPair(1, 108, -28),
    leafPair(-1, 134, -18),
    leafPair(1, 134, -18),
    leafPair(-1, 162, -6),
    leafPair(1, 162, -6),
    leafPair(-1, 190, 12),
    leafPair(1, 190, 12),
    leafPair(-1, 214, 30),
    leafPair(1, 214, 30),
  ].join("");
  return (
    `<g opacity="0.95">` +
    `<path d="M 140 56 C 95 62, 62 90, 48 134 C 42 152, 54 168, 62 156 C 68 142, 74 114, 102 96 Z" fill="${accentHex}" fill-opacity="0.18" stroke="#78350F" stroke-width="1"/>` +
    `<path d="M 140 56 C 185 62, 218 90, 232 134 C 238 152, 226 168, 218 156 C 212 142, 206 114, 178 96 Z" fill="${accentHex}" fill-opacity="0.18" stroke="#78350F" stroke-width="1"/>` +
    `<path d="M 60 228 Q 34 176, 56 102" fill="none" stroke="#78350F" stroke-width="1.4" stroke-linecap="round"/>` +
    `<path d="M 220 228 Q 246 176, 224 102" fill="none" stroke="#78350F" stroke-width="1.4" stroke-linecap="round"/>` +
    leaves +
    `</g>`
  );
}

function escapeXml(str: string): string {
  return str.replace(/[<>&"']/g, (ch) =>
    ch === "<" ? "&lt;" : ch === ">" ? "&gt;" : ch === "&" ? "&amp;" : ch === '"' ? "&quot;" : "&apos;"
  );
}

export function toDataUrl(svg: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

// ============================================================================
// Main Generator (Includes Shields, Circles, Squares, Rectangles, Banners)
// ============================================================================

const SIMPLE_PARTITIONS: readonly DivisionId[] = [
  "per-pale",
  "per-fess",
  "per-bend",
  "per-bend-sinister",
  "per-chevron",
  "per-pall",
  "tierced-pale",
  "tierced-fess",
  "quarterly",
  "per-saltire",
];

const COMPLEX_PARTITIONS: readonly DivisionId[] = [
  "gyronny",
  "paly",
  "barry",
  "bendy",
  "chevronny",
  "pily",
  "chequy",
  "lozengy",
  "seme-fleur",
  "seme-mullet",
  "seme-rose",
  "seme-crown",
  "crusilly",
];

const LINE_STYLES: readonly LineStyle[] = ["wavy", "indented", "embattled", "engrailed", "invected"];

const CLASSIC_ORDINARIES: readonly OrdinaryId[] = [
  "chief",
  "fess",
  "barrulets",
  "pale",
  "cross",
  "saltire",
  "pall",
  "chevron",
  "chevron-inverted",
  "bend",
  "bend-sinister",
  "bordure",
  "orle",
  "double-tressure",
  "pile",
  "canton",
  "quarter",
  "flaunches",
];

const CHARGE_KEYS = Object.keys(CHARGE_META) as ChargeId[];
const MEDIEVAL_SHIELD_SHAPES: readonly BaseShape[] = [
  "heater",
  "heater",
  "kite",
  "bouche",
  "french",
  "iberian",
  "swiss",
  "gothic",
];

// Historically weighted medieval European colours (Purpure is authentically rare)
const MEDIEVAL_COLOURS_WEIGHTED: readonly TinctureDef[] = [
  COLOURS[0], // Gules
  COLOURS[0],
  COLOURS[0],
  COLOURS[1], // Azure
  COLOURS[1],
  COLOURS[1],
  COLOURS[2], // Sable
  COLOURS[2],
  COLOURS[2],
  COLOURS[3], // Vert
  COLOURS[3],
  COLOURS[4], // Purpure (rare)
];

const SEME_OR_GEOMETRIC_DIVISIONS = new Set<DivisionId>([
  "chequy",
  "lozengy",
  "seme-fleur",
  "seme-mullet",
  "seme-rose",
  "seme-crown",
  "crusilly",
]);

const BALANCED_COUNTERCHANGE_DIVISIONS = new Set<DivisionId>([
  "per-pale",
  "per-fess",
  "per-bend",
  "per-bend-sinister",
  "per-chevron",
  "tierced-pale",
  "tierced-fess",
  "quarterly",
  "per-saltire",
  "gyronny",
  "paly",
  "barry",
  "bendy",
  "chevronny",
  "chequy",
  "lozengy",
]);

const DIVIDED_CHIEF_OK = new Set<DivisionId>([
  "per-pale",
  "quarterly",
  "tierced-pale",
]);

const NON_BORDER_ORDINARIES = new Set<OrdinaryId>([
  "chief",
  "fess",
  "pale",
  "cross",
  "saltire",
  "pall",
  "chevron",
  "chevron-inverted",
  "bend",
  "bend-sinister",
  "pile",
]);

export function generateHeraldry(
  seed?: string | number,
  options: HeraldryOptions = {}
): HeraldryResult {
  const resolvedSeed = seed !== undefined ? String(seed) : randomSeedString();
  const rng = createRng(hashSeed(resolvedSeed));

  const shapeKey: BaseShape = options.shape ?? options.shield ?? pick(rng, MEDIEVAL_SHIELD_SHAPES);
  const shape = SHAPES[shapeKey];

  const complexity: HeraldicComplexity =
    options.complexity ?? (options.simple === false ? "balanced" : "simple");
  const isSimple = complexity === "simple";
  const allowFurs = options.allowFurs ?? complexity !== "simple";
  const allowComplex = options.allowComplexFields ?? true;

  let division: DivisionId;
  if (options.division) {
    division = options.division;
  } else {
    const r = rng();
    const plainCutoff =
      complexity === "simple"
        ? shape.isWideBanner ? 0.72 : 0.78
        : complexity === "balanced"
          ? 0.62
          : 0.44;
    const complexCutoff =
      complexity === "simple" ? 0.96 : complexity === "balanced" ? 0.88 : 0.72;

    if (r < plainCutoff) {
      division = "plain";
    } else if (r < complexCutoff || !allowComplex) {
      division = shape.isWideBanner
        ? pick(rng, [
            "per-pale",
            "per-pale",
            "per-fess",
            "per-fess",
            "per-bend",
            "per-bend-sinister",
            "tierced-pale",
            "tierced-fess",
            "quarterly",
            "per-saltire",
          ] as const)
        : pick(rng, [
            "per-pale",
            "per-pale",
            "per-fess",
            "per-fess",
            "per-bend",
            "per-bend-sinister",
            "per-chevron",
            "quarterly",
            "per-saltire",
            "tierced-pale",
          ] as const);
    } else {
      division = isSimple
        ? pick(rng, ["barry", "paly", "bendy", "chequy"] as const)
        : pick(rng, COMPLEX_PARTITIONS);
    }
  }

  const lineStyleChance =
    complexity === "simple" ? 0.04 : complexity === "balanced" ? 0.12 : 0.25;
  const lineStyle: LineStyle =
    options.lineStyle ?? (rng() < lineStyleChance ? pick(rng, LINE_STYLES) : "plain");

  const furChance =
    complexity === "simple" ? 0.02 : complexity === "balanced" ? 0.04 : 0.08;
  const useFur = allowFurs && division === "plain" && rng() < furChance;
  const primary: HeraldicFill = useFur
    ? pick(rng, FUR_NAMES)
    : (rng() < 0.5 ? pick(rng, METALS) : pick(rng, MEDIEVAL_COLOURS_WEIGHTED)).name;

  const primarySwatches = getFieldBackgroundSwatches(
    { division: "plain", lineStyle: "plain", primary },
    false
  );
  const secondary: HeraldicFill | undefined =
    division !== "plain"
      ? pickHighContrastTincture(
          rng,
          primarySwatches,
          fillType(primary) === "metal" ? MEDIEVAL_COLOURS_WEIGHTED : METALS,
          new Set([primary])
        ).name
      : undefined;

  let ordinaryType: OrdinaryId = "none";
  if (options.ordinary !== undefined) {
    ordinaryType = options.ordinary;
  } else if (division === "plain") {
    const ordChance =
      complexity === "simple" ? 0.34 : complexity === "balanced" ? 0.42 : 0.48;
    if (rng() < ordChance) {
      ordinaryType =
        complexity === "elaborate"
          ? pick(rng, CLASSIC_ORDINARIES)
          : pick(rng, [
              "fess",
              "fess",
              "chief",
              "cross",
              "cross",
              "chevron",
              "chevron",
              "saltire",
              "pale",
              "bend",
              "bend-sinister",
              "bordure",
            ] as const);
    }
  } else if (!PATTERN_DIVISIONS.has(division)) {
    const divOrdChance =
      complexity === "simple" ? 0.04 : complexity === "balanced" ? 0.1 : 0.18;
    if (rng() < divOrdChance) {
      ordinaryType = DIVIDED_CHIEF_OK.has(division)
        ? pick(rng, ["chief", "bordure"] as const)
        : "bordure";
    }
  }

  const ordLineChance =
    complexity === "simple" ? 0.04 : complexity === "balanced" ? 0.12 : 0.24;
  const ordinaryLine: LineStyle = LINE_STYLE_SUPPORTED_ORDINARIES.has(ordinaryType)
    ? options.lineStyle ?? (lineStyle === "plain" && rng() < ordLineChance ? pick(rng, LINE_STYLES) : "plain")
    : "plain";

  const fieldAndSecSwatches = getFieldBackgroundSwatches(
    { division, lineStyle, primary, secondary },
    true
  );
  const ordinaryTincture: TinctureName | undefined =
    ordinaryType !== "none"
      ? pickHighContrastTincture(
          rng,
          division !== "plain" ? fieldAndSecSwatches : primarySwatches,
          fillType(primary) === "metal" ? MEDIEVAL_COLOURS_WEIGHTED : METALS
        ).name
      : undefined;

  const fimbChance =
    complexity === "simple" ? 0.12 : complexity === "balanced" ? 0.35 : 0.65;
  let ordinaryFimbriated: TinctureName | undefined = undefined;
  if (
    ordinaryType !== "none" &&
    ordinaryTincture &&
    division !== "plain" &&
    NON_BORDER_ORDINARIES.has(ordinaryType) &&
    rng() < fimbChance
  ) {
    const fimbSwatches: BgSwatch[] = [
      { hex: ALL_TINCTURES[ordinaryTincture].hex, weight: 1 },
      ...fieldAndSecSwatches,
    ];
    const candidateFimb = pickHighContrastTincture(
      rng,
      fimbSwatches,
      ALL_TINCTURES[ordinaryTincture].type === "metal" ? MEDIEVAL_COLOURS_WEIGHTED : METALS,
      new Set([ordinaryTincture])
    );
    if (evaluateForegroundContrast(candidateFimb.hex, fimbSwatches).minRatio >= 1.85) {
      ordinaryFimbriated = candidateFimb.name;
    }
  }

  let chargeConfig: HeraldryConfig["charge"] = null;
  const unchargedOrdinary =
    ordinaryType === "barrulets" ||
    ordinaryType === "pall" ||
    ordinaryType === "bend" ||
    ordinaryType === "bend-sinister";

  const wantCharge =
    options.charge !== undefined
      ? options.charge !== null
      : division === "plain" && ordinaryType === "none"
        ? rng() < 0.98
        : ordinaryType !== "none"
          ? unchargedOrdinary
            ? false
            : rng() < (complexity === "simple" ? 0.22 : complexity === "balanced" ? 0.38 : 0.55)
          : SEME_OR_GEOMETRIC_DIVISIONS.has(division)
            ? rng() < (complexity === "simple" ? 0.08 : 0.22)
            : PATTERN_DIVISIONS.has(division)
              ? rng() < (complexity === "simple" ? 0.12 : 0.32)
              : rng() < (complexity === "simple" ? 0.26 : complexity === "balanced" ? 0.48 : 0.66);

  if (wantCharge) {
    const ROYAL_SIMPLE_CHARGES: readonly ChargeId[] = [
      "lion",
      "eagle",
      "griffin",
      "dragon",
      "wyvern",
      "phoenix",
      "pegasus",
      "unicorn",
      "stag",
      "boar",
      "wolf",
      "bear",
      "bull",
      "falcon",
      "swan",
      "owl",
      "hound",
      "horse",
      "dolphin",
      "seahorse",
      "crown",
      "fleur",
      "rose",
      "sun",
      "crescent",
      "mullet",
      "flame",
      "comet",
      "cross-pattee",
      "cross-moline",
      "tower",
      "castle",
      "portcullis",
      "bridge",
      "sword",
      "crossed-swords",
      "battle-axe",
      "halberd",
      "spear",
      "warhammer",
      "mace",
      "greathelm",
      "gauntlet",
      "round-shield",
      "longbow",
      "anchor",
      "caravel",
      "oak-tree",
      "pine-tree",
      "wheat",
      "laurel-crown",
      "chalice",
      "scales",
      "key",
      "martlet",
      "escallop",
      "hunting-horn",
      "bell",
      "church",
      "triquetra",
    ];
    const rawPool = isSimple ? ROYAL_SIMPLE_CHARGES : CHARGE_KEYS;
    const filteredPool = rawPool.filter((id) => !DELETED_CHARGE_IDS.has(id));
    const fallbackPool = getAvailableChargeIds();
    const chargePool = filteredPool.length > 0 ? filteredPool : fallbackPool;
    const cType: string | null =
      options.charge !== undefined && options.charge !== null
        ? options.charge
        : chargePool.length > 0
          ? pick(rng, chargePool)
          : null;
    if (!cType) {
      chargeConfig = null;
    } else {
    const pType = fillType(primary);
    const preferredFieldChargePool =
      pType === "metal" ? MEDIEVAL_COLOURS_WEIGHTED : METALS;

    const onOrdTincture = (ordTinct: TinctureName): TinctureName => {
      const ordType = ALL_TINCTURES[ordTinct].type;
      const ordBg: BgSwatch[] = [{ hex: ALL_TINCTURES[ordTinct].hex, weight: 1 }];
      if (primary in ALL_TINCTURES && ALL_TINCTURES[primary as TinctureName].type !== ordType) {
        const primRatio = wcagContrastRatio(
          ALL_TINCTURES[primary as TinctureName].hex,
          ALL_TINCTURES[ordTinct].hex
        );
        if (primRatio >= 3.0) return primary as TinctureName;
      }
      return pickHighContrastTincture(
        rng,
        ordBg,
        ordType === "metal" ? MEDIEVAL_COLOURS_WEIGHTED : METALS,
        new Set([ordTinct])
      ).name;
    };

    const pickFieldChargeTincture = (extraSwatches: readonly BgSwatch[] = []): TinctureName => {
      const bg = extraSwatches.length > 0 ? [...fieldAndSecSwatches, ...extraSwatches] : fieldAndSecSwatches;
      return pickHighContrastTincture(rng, bg, preferredFieldChargePool).name;
    };

    const tripleChance = complexity === "simple" ? 0.08 : 0.18;

    if (division === "plain" && ordinaryType === "none") {
      const count: 1 | 3 = shape.wideChief && rng() < tripleChance ? 3 : 1;
      chargeConfig = {
        type: cType,
        count,
        context: "field",
        tincture: pickFieldChargeTincture(),
        counterchanged: false,
      };
    } else if (division !== "plain" && ordinaryType === "none") {
      const bothSolidTinctures =
        primary in ALL_TINCTURES && Boolean(secondary && secondary in ALL_TINCTURES);
      const pairContrast = bothSolidTinctures
        ? wcagContrastRatio(
            ALL_TINCTURES[primary as TinctureName].hex,
            ALL_TINCTURES[secondary as TinctureName].hex
          )
        : 0;
      const canCounterchange =
        bothSolidTinctures &&
        BALANCED_COUNTERCHANGE_DIVISIONS.has(division) &&
        pairContrast >= 2.8;
      const fieldChargeTinct = pickFieldChargeTincture();
      const solidContrast = evaluateForegroundContrast(
        ALL_TINCTURES[fieldChargeTinct].hex,
        fieldAndSecSwatches
      ).minRatio;
      const useCounterchange =
        canCounterchange && (solidContrast < 2.25 || rng() < 0.55);
      chargeConfig = {
        type: cType,
        count: 1,
        context: "field",
        tincture: useCounterchange ? undefined : fieldChargeTinct,
        counterchanged: useCounterchange,
      };
    } else if (ordinaryType === "chief" && ordinaryTincture) {
      if (shape.wideChief && rng() < 0.32) {
        chargeConfig = {
          type: cType,
          count: 3,
          context: "on-chief",
          tincture: onOrdTincture(ordinaryTincture),
          counterchanged: false,
        };
      } else {
        chargeConfig = {
          type: cType,
          count: 1,
          context: "field",
          tincture:
            division === "plain" &&
            evaluateForegroundContrast(ALL_TINCTURES[ordinaryTincture].hex, primarySwatches).minRatio >= 2.5
              ? ordinaryTincture
              : pickFieldChargeTincture(),
          counterchanged: false,
        };
      }
    } else if (ordinaryType === "fess" && ordinaryTincture) {
      chargeConfig = {
        type: cType,
        count: shape.wideChief && rng() < 0.2 ? 3 : 1,
        context: "on-fess",
        tincture: onOrdTincture(ordinaryTincture),
        counterchanged: false,
      };
    } else if (ordinaryType === "chevron" && ordinaryTincture) {
      chargeConfig = {
        type: cType,
        count: shape.wideChief && rng() < (complexity === "simple" ? 0.14 : 0.28) ? 3 : 1,
        context: "field",
        tincture:
          division === "plain" &&
          evaluateForegroundContrast(ALL_TINCTURES[ordinaryTincture].hex, primarySwatches).minRatio >= 2.5
            ? ordinaryTincture
            : pickFieldChargeTincture(),
        counterchanged: false,
      };
    } else if (ordinaryType === "chevron-inverted" && ordinaryTincture) {
      chargeConfig = {
        type: cType,
        count: 1,
        context: "field",
        tincture:
          division === "plain" &&
          evaluateForegroundContrast(ALL_TINCTURES[ordinaryTincture].hex, primarySwatches).minRatio >= 2.5
            ? ordinaryTincture
            : pickFieldChargeTincture(),
        counterchanged: false,
      };
    } else if (
      (ordinaryType === "bordure" ||
        ordinaryType === "orle" ||
        ordinaryType === "double-tressure" ||
        ordinaryType === "flaunches") &&
      ordinaryTincture
    ) {
      chargeConfig = {
        type: cType,
        count: 1,
        context: "field",
        tincture:
          division === "plain" &&
          evaluateForegroundContrast(ALL_TINCTURES[ordinaryTincture].hex, primarySwatches).minRatio >= 2.5
            ? ordinaryTincture
            : pickFieldChargeTincture(),
        counterchanged: false,
      };
    } else if (ordinaryType === "canton" && ordinaryTincture) {
      if (rng() < 0.45) {
        chargeConfig = {
          type: cType,
          count: 1,
          context: "on-ordinary",
          tincture: onOrdTincture(ordinaryTincture),
          counterchanged: false,
        };
      } else {
        chargeConfig = {
          type: cType,
          count: 1,
          context: "field",
          tincture:
            division === "plain" &&
            evaluateForegroundContrast(ALL_TINCTURES[ordinaryTincture].hex, primarySwatches).minRatio >= 2.5
              ? ordinaryTincture
              : pickFieldChargeTincture(),
          counterchanged: false,
        };
      }
    } else if (ordinaryTincture) {
      chargeConfig = {
        type: cType,
        count: 1,
        context: "on-ordinary",
        tincture: onOrdTincture(ordinaryTincture),
        counterchanged: false,
      };
    }
    }
  }

  const config: HeraldryConfig = {
    seed: resolvedSeed,
    shape: shapeKey,
    field: {
      division,
      lineStyle: ["per-pale", "per-fess", "per-bend", "per-bend-sinister"].includes(division)
        ? lineStyle
        : "plain",
      primary,
      secondary,
    },
    ordinary: {
      type: ordinaryType,
      lineStyle: ordinaryLine,
      tincture: ordinaryTincture,
      fimbriated: ordinaryFimbriated,
    },
    charge: chargeConfig,
    cadency: [],
    lineage: { generation: 0 },
  };

  if (options.skipSvg) {
    return { svg: "", blazon: buildBlazon(config), config };
  }
  return renderHeraldry(config, options);
}

export function randomHeraldry(options: HeraldryOptions = {}): HeraldryResult {
  return generateHeraldry(undefined, options);
}

// ============================================================================
// Cadet Branches & Marshalling
// ============================================================================

export function createCadetBranch(
  parent: HeraldryResult | HeraldryConfig | string | number,
  options: CadetBranchOptions = {}
): HeraldryResult {
  const parentConfig: HeraldryConfig =
    typeof parent === "string" || typeof parent === "number"
      ? generateHeraldry(parent).config
      : "config" in parent
        ? parent.config
        : parent;

  const branchSeed =
    options.branchSeed !== undefined ? String(options.branchSeed) : randomSeedString();
  const rng = createRng(hashSeed(`${parentConfig.seed}::cadet::${branchSeed}`));

  const nextConfig: HeraldryConfig = JSON.parse(JSON.stringify(parentConfig));
  const generation = parentConfig.lineage.generation + 1;
  nextConfig.seed = `${parentConfig.seed}/${branchSeed}`;
  nextConfig.lineage = { parentSeed: parentConfig.seed, generation };

  const existingMethods = new Set(nextConfig.cadency.map((m) => m.method));
  const hasBordure =
    nextConfig.ordinary.type === "bordure" ||
    existingMethods.has("bordure") ||
    existingMethods.has("bordure-compony");

  const canInvert =
    (nextConfig.field.secondary && nextConfig.field.secondary in ALL_TINCTURES) ||
    (nextConfig.field.primary in ALL_TINCTURES &&
      (Boolean(nextConfig.ordinary.tincture) || Boolean(nextConfig.charge?.tincture)));

  let method: Exclude<CadencyMethod, "auto">;
  if (options.sonOrder) {
    method = "brisure";
  } else if (options.method && options.method !== "auto") {
    method = options.method;
  } else if (options.subtle) {
    const subtlePool: Exclude<CadencyMethod, "auto">[] = hasBordure
      ? ["brisure"]
      : ["brisure", "brisure", "brisure", "bordure"];
    method = pick(rng, subtlePool);
  } else {
    const isAlreadyBusy =
      nextConfig.field.division !== "plain" || nextConfig.ordinary.type !== "none";
    const pool: Exclude<CadencyMethod, "auto">[] = isAlreadyBusy
      ? ["brisure", "brisure", "brisure", "bordure", "invert-tinctures"]
      : ["brisure", "brisure", "bordure", "bordure-compony", "bendlet", "canton", "invert-tinctures"];
    const filtered = pool.filter((m) => {
      if ((m === "bordure" || m === "bordure-compony") && hasBordure) return false;
      if (m === "canton" && (nextConfig.ordinary.type === "canton" || existingMethods.has("canton"))) return false;
      if (m === "bendlet" && existingMethods.has("bendlet")) return false;
      if (m === "invert-tinctures" && (!canInvert || existingMethods.has("invert-tinctures"))) return false;
      return true;
    });
    method = pick(rng, filtered.length > 0 ? filtered : (["brisure"] as const));
  }

  const pType = fillType(nextConfig.field.primary);
  const cadetSwatches = getFieldBackgroundSwatches(nextConfig.field, true);
  const markTincture: TinctureName =
    options.tincture ??
    pickHighContrastTincture(
      rng,
      cadetSwatches,
      pType === "metal" ? MEDIEVAL_COLOURS_WEIGHTED : METALS
    ).name;

  if (method === "invert-tinctures") {
    if (nextConfig.field.secondary && nextConfig.field.secondary in ALL_TINCTURES) {
      const oldP = nextConfig.field.primary;
      nextConfig.field.primary = nextConfig.field.secondary;
      nextConfig.field.secondary = oldP;
    } else if (nextConfig.ordinary.tincture && nextConfig.field.primary in ALL_TINCTURES) {
      const oldP = nextConfig.field.primary as TinctureName;
      nextConfig.field.primary = nextConfig.ordinary.tincture;
      nextConfig.ordinary.tincture = oldP;
      if (
        nextConfig.charge &&
        nextConfig.charge.tincture &&
        nextConfig.charge.context !== "field"
      ) {
        const newOrdHex = ALL_TINCTURES[nextConfig.ordinary.tincture].hex;
        const newOrdType = ALL_TINCTURES[nextConfig.ordinary.tincture].type;
        if (wcagContrastRatio(ALL_TINCTURES[nextConfig.charge.tincture].hex, newOrdHex) < 2.5) {
          nextConfig.charge.tincture = pickHighContrastTincture(
            rng,
            [{ hex: newOrdHex, weight: 1 }],
            newOrdType === "metal" ? MEDIEVAL_COLOURS_WEIGHTED : METALS,
            new Set([nextConfig.ordinary.tincture])
          ).name;
        }
      }
    } else if (nextConfig.charge?.tincture && nextConfig.field.primary in ALL_TINCTURES) {
      const oldP = nextConfig.field.primary as TinctureName;
      nextConfig.field.primary = nextConfig.charge.tincture;
      nextConfig.charge.tincture = oldP;
    }
    nextConfig.cadency.push({ method: "invert-tinctures", tincture: markTincture, generation, branchSeed });
  } else if (method === "brisure") {
    const sonOrder =
      options.sonOrder ?? ((Math.floor(rng() * 9) + 1) as CadetBranchOptions["sonOrder"])!;
    nextConfig.cadency.push({
      method: "brisure",
      brisure: BRISURE_ORDER[sonOrder - 1],
      sonOrder,
      tincture: markTincture,
      generation,
      branchSeed,
    });
  } else if (method === "bordure-compony") {
    const secondaryTincture = pickHighContrastTincture(
      rng,
      [{ hex: ALL_TINCTURES[markTincture].hex, weight: 1 }],
      ALL_TINCTURES[markTincture].type === "metal" ? MEDIEVAL_COLOURS_WEIGHTED : METALS,
      new Set([markTincture])
    ).name;
    nextConfig.cadency.push({
      method: "bordure-compony",
      tincture: markTincture,
      secondaryTincture,
      generation,
      branchSeed,
    });
  } else {
    nextConfig.cadency.push({ method, tincture: markTincture, generation, branchSeed });
  }

  return renderHeraldry(nextConfig, options);
}

const toConfig = (input: HeraldryResult | HeraldryConfig | string | number): HeraldryConfig =>
  typeof input === "string" || typeof input === "number"
    ? generateHeraldry(input).config
    : "config" in input
      ? input.config
      : input;

export function impaleArms(
  dexter: HeraldryResult | HeraldryConfig | string | number,
  sinister: HeraldryResult | HeraldryConfig | string | number,
  options: RenderOptions & { shape?: BaseShape; shield?: BaseShape } = {}
): HeraldryResult {
  const c1 = toConfig(dexter);
  const c2 = toConfig(sinister);
  const config: HeraldryConfig = {
    seed: `impaled(${c1.seed},${c2.seed})`,
    shape: options.shape ?? options.shield ?? c1.shape,
    field: { division: "plain", lineStyle: "plain", primary: c1.field.primary },
    ordinary: { type: "none", lineStyle: "plain" },
    charge: null,
    cadency: [],
    lineage: { generation: 0 },
    marshalling: { mode: "impaled", arms: [c1, c2] },
  };
  return renderHeraldry(config, options);
}

export function quarterArms(
  houses: Array<HeraldryResult | HeraldryConfig | string | number>,
  options: RenderOptions & {
    shape?: BaseShape;
    shield?: BaseShape;
    inescutcheon?: HeraldryResult | HeraldryConfig | string | number;
  } = {}
): HeraldryResult {
  const resolved = houses.map(toConfig);
  const quarters =
    resolved.length === 2
      ? [resolved[0], resolved[1], resolved[1], resolved[0]]
      : resolved.length === 3
        ? [resolved[0], resolved[1], resolved[2], resolved[0]]
        : resolved.slice(0, 4);

  const config: HeraldryConfig = {
    seed: `quartered(${quarters.map((q) => q.seed).join(",")})`,
    shape: options.shape ?? options.shield ?? quarters[0].shape,
    field: { division: "plain", lineStyle: "plain", primary: quarters[0].field.primary },
    ordinary: { type: "none", lineStyle: "plain" },
    charge: null,
    cadency: [],
    lineage: { generation: 0 },
    marshalling: {
      mode: "quartered",
      arms: quarters,
      inescutcheon: options.inescutcheon ? toConfig(options.inescutcheon) : undefined,
    },
  };
  return renderHeraldry(config, options);
}