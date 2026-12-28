import type { Burg, CoatOfArmsData, County, Realm } from '../types/world';
import { toDataUrl } from './heraldry';
import { resolveHeraldryResult } from '../utils/heraldryBridge';

const MAX_CACHE_ENTRIES = 400;
const shieldImageCache = new Map<string, HTMLImageElement | null>();

function getOrLoadHeraldryImage(
  key: string,
  coa: CoatOfArmsData | undefined,
  seed: string
): HTMLImageElement | null {
  if (shieldImageCache.has(key)) {
    return shieldImageCache.get(key) || null;
  }
  if (typeof window === 'undefined' || typeof Image === 'undefined') return null;

  if (shieldImageCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = shieldImageCache.keys().next().value;
    if (oldestKey !== undefined) shieldImageCache.delete(oldestKey);
  }

  try {
    const res = resolveHeraldryResult(coa, seed);
    if (!res?.svg) {
      shieldImageCache.set(key, null);
      return null;
    }
    const img = new Image();
    img.onerror = () => {
      shieldImageCache.set(key, null);
    };
    img.src = toDataUrl(res.svg);
    shieldImageCache.set(key, img);
    return img;
  } catch {
    shieldImageCache.set(key, null);
    return null;
  }
}

function getCoaSignature(coa: CoatOfArmsData | undefined): string {
  if (!coa) return '';
  if (coa.config) {
    const c = coa.config;
    return [
      c.seed,
      c.shape,
      c.field.division,
      c.field.primary,
      c.field.secondary ?? '',
      c.ordinary.type,
      c.ordinary.tincture ?? '',
      c.charge?.type ?? '',
      c.charge?.tincture ?? '',
      c.cadency.length,
    ].join('|');
  }
  return `${coa.blazon || ''}_${coa.bg || ''}_${coa.fg || ''}`;
}

function traceBannerClothPath(
  ctx: CanvasRenderingContext2D,
  bx: number,
  by: number,
  bannerW: number,
  bannerH: number,
  isState: boolean
): void {
  ctx.beginPath();
  if (isState) {
    ctx.moveTo(bx, by);
    ctx.lineTo(bx + bannerW, by);
    ctx.lineTo(bx + bannerW, by + bannerH);
    ctx.lineTo(bx + bannerW * 0.5, by + bannerH * 0.78);
    ctx.lineTo(bx, by + bannerH);
  } else {
    ctx.moveTo(bx, by);
    ctx.lineTo(bx + bannerW, by + bannerH * 0.28);
    ctx.lineTo(bx + bannerW * 0.85, by + bannerH * 0.86);
    ctx.lineTo(bx, by + bannerH);
  }
  ctx.closePath();
}

function drawPoleAndBanner(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  isState: boolean,
  primaryColor: string,
  accentColor: string,
  img: HTMLImageElement | null,
  label: string,
  showLabel: boolean
) {
  ctx.save();
  ctx.translate(x, y);

  const poleHeight = (isState ? 28 : 20) * scale;
  const bannerW = (isState ? 18 : 13) * scale;
  const bannerH = (isState ? 21 : 15) * scale;
  const topY = -poleHeight;

  // Ground shadow
  ctx.beginPath();
  ctx.ellipse(0, 1 * scale, (isState ? 5.5 : 4) * scale, (isState ? 2.2 : 1.6) * scale, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.fill();

  // Pole shaft
  ctx.strokeStyle = isState ? '#f5d073' : '#cbd5e1';
  ctx.lineWidth = Math.max(1.2, (isState ? 2.1 : 1.5) * scale);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, topY);
  ctx.stroke();

  // Finial (spearhead / crown orb)
  ctx.fillStyle = isState ? '#fbbf24' : '#e2e8f0';
  ctx.beginPath();
  ctx.arc(0, topY - 1.5 * scale, (isState ? 2.4 : 1.7) * scale, 0, Math.PI * 2);
  ctx.fill();

  // Crossbar for State gonfalon
  if (isState) {
    ctx.strokeStyle = '#f5d073';
    ctx.lineWidth = Math.max(1, 1.5 * scale);
    ctx.beginPath();
    ctx.moveTo(0, topY + 2 * scale);
    ctx.lineTo(bannerW + 2 * scale, topY + 2 * scale);
    ctx.stroke();
  }

  // Banner cloth silhouette (swallowtail for State, tapered pennon for Duchy)
  const bx = 1.2 * scale;
  const by = topY + (isState ? 2.5 : 1.5) * scale;
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 4 * scale;
  ctx.shadowOffsetY = 1.5 * scale;

  traceBannerClothPath(ctx, bx, by, bannerW, bannerH, isState);
  ctx.fillStyle = primaryColor || '#7f1d1d';
  ctx.fill();
  ctx.restore();

  // Metallic border trim
  ctx.strokeStyle = isState ? '#fbbf24' : accentColor || '#e2e8f0';
  ctx.lineWidth = Math.max(0.8, (isState ? 1.3 : 1.0) * scale);
  ctx.stroke();

  // Heraldic Coat of Arms shield inside banner (true 200:240 = 1:1.2 aspect, clipped to cloth)
  const shieldW = bannerW * (isState ? 0.68 : 0.52);
  const shieldH = shieldW * 1.2;
  const sx = isState ? bx + (bannerW - shieldW) * 0.5 : bx + bannerW * 0.09;
  const sy = isState
    ? by + (bannerH * 0.76 - shieldH) * 0.5
    : by + (bannerH - shieldH) * 0.5;

  if (img && img.complete && img.naturalWidth > 0) {
    ctx.save();
    traceBannerClothPath(ctx, bx, by, bannerW, bannerH, isState);
    ctx.clip();
    ctx.drawImage(img, sx, sy, shieldW, shieldH);
    ctx.restore();
  } else {
    // Clean geometric crest fallback while image loads
    ctx.fillStyle = accentColor || '#fef08a';
    ctx.beginPath();
    ctx.arc(sx + shieldW * 0.5, sy + shieldH * 0.45, shieldW * 0.3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Optional crisp micro-label under pole
  if (showLabel && label) {
    const fontSize = Math.max(8, Math.round((isState ? 9.5 : 8) * scale));
    ctx.font = `600 ${fontSize}px Cinzel, Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const metrics = ctx.measureText(label);
    const padX = Math.max(3.5, 4 * scale);
    const boxW = metrics.width + padX * 2;
    const boxH = Math.max(fontSize + 4, (isState ? 12 : 10) * scale);
    const boxY = 3 * scale;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.fillRect(-boxW / 2, boxY, boxW, boxH);
    ctx.strokeStyle = isState ? 'rgba(251, 191, 36, 0.55)' : 'rgba(148, 163, 184, 0.45)';
    ctx.lineWidth = 0.75;
    ctx.strokeRect(-boxW / 2, boxY, boxW, boxH);
    ctx.fillStyle = isState ? '#fef3c7' : '#e2e8f0';
    ctx.fillText(label, 0, boxY + boxH * 0.5 + 0.5);
  }

  ctx.restore();
}

/**
 * Renders heraldic banners for States (at each Realm's capital) and Duchies (at each Duchy seat).
 * Designed to be toggleable via `activeLayers.banners`.
 */
export function drawStateAndDuchyBanners(
  ctx: CanvasRenderingContext2D,
  realms: Realm[],
  counties: County[],
  burgs: Burg[],
  zoom: number,
  projectY: (x: number, y: number) => number = (_x, y) => y
): void {
  if (!realms || realms.length === 0 || !burgs || burgs.length === 0) return;

  const invScale = Math.max(0.55, Math.min(1.25, 1.0 / Math.pow(Math.max(0.45, zoom), 0.55)));
  const placedPoints: Array<{ x: number; y: number }> = [];
  const capitalBurgIds = new Set<string>();

  // Build O(1) lookup indices so panning/zooming doesn't linearly scan arrays every frame
  const realmById = new Map<string, Realm>();
  for (const r of realms) realmById.set(r.id, r);

  const burgById = new Map<string, Burg>();
  const burgByCountyId = new Map<string, Burg>();
  const capitalByStateId = new Map<string, Burg>();
  const firstBurgByStateId = new Map<string, Burg>();

  for (const b of burgs) {
    burgById.set(b.id, b);
    if (b.countyId && !burgByCountyId.has(b.countyId)) {
      burgByCountyId.set(b.countyId, b);
    }
    if (b.stateId) {
      if (!firstBurgByStateId.has(b.stateId)) {
        firstBurgByStateId.set(b.stateId, b);
      }
      if (b.isCapital && !capitalByStateId.has(b.stateId)) {
        capitalByStateId.set(b.stateId, b);
      }
    }
  }

  // 1. State (Realm) Royal Banners at each capital
  for (const realm of realms) {
    const capBurg =
      (realm.capitalBurgId ? burgById.get(realm.capitalBurgId) : undefined) ||
      capitalByStateId.get(realm.id) ||
      firstBurgByStateId.get(realm.id);
    if (!capBurg) continue;

    capitalBurgIds.add(capBurg.id);
    const px = capBurg.x + 8 * invScale;
    const py = projectY(capBurg.x, capBurg.y) - 6 * invScale;
    const coa = realm.coatOfArms || realm.heraldry;
    const img = getOrLoadHeraldryImage(
      `state_${realm.id}_${getCoaSignature(coa)}`,
      coa,
      `realm_${realm.id}`
    );
    drawPoleAndBanner(
      ctx,
      px,
      py,
      invScale,
      true,
      coa?.bg || realm.color || '#7f1d1d',
      coa?.fg || '#fbbf24',
      img,
      realm.name,
      zoom >= 0.75
    );
    placedPoints.push({ x: px, y: py });
  }

  // 2. Duchy Heraldic Banners at each Grand Duchy seat (excluding Royal Duchies that overlap the capital)
  const seenDuchyIds = new Set<string>();
  const sepX = 26 * invScale;
  const sepY = 24 * invScale;

  for (const county of counties || []) {
    if (county.tier !== 'Duchy') continue;
    const duchyKey = county.duchyId || county.id;
    if (seenDuchyIds.has(duchyKey)) continue;

    const seatBurg =
      (county.capitalBurgId ? burgById.get(county.capitalBurgId) : undefined) ||
      burgByCountyId.get(county.id);
    if (!seatBurg) continue;

    seenDuchyIds.add(duchyKey);
    if (seatBurg.isCapital || capitalBurgIds.has(seatBurg.id)) continue;

    const px = seatBurg.x + 6 * invScale;
    const py = projectY(seatBurg.x, seatBurg.y) - 5 * invScale;

    // Avoid visual clutter right on top of a State banner or nearby Duchy banner
    const collides = placedPoints.some(
      (pt) => Math.abs(pt.x - px) < sepX && Math.abs(pt.y - py) < sepY
    );
    if (collides) continue;

    const parentRealm = county.realmId ? realmById.get(county.realmId) : undefined;
    const coa = county.coatOfArms || parentRealm?.coatOfArms || parentRealm?.heraldry;
    const img = getOrLoadHeraldryImage(
      `duchy_${county.id}_${getCoaSignature(coa)}`,
      coa,
      `duchy_${county.id}`
    );
    const shortName = (county.duchyName || county.name)
      .replace(/^Grand Duchy of\s+/i, '')
      .replace(/^Duchy of\s+/i, '');

    drawPoleAndBanner(
      ctx,
      px,
      py,
      invScale * 0.92,
      false,
      coa?.bg || parentRealm?.color || '#1e3a5f',
      coa?.fg || '#e2e8f0',
      img,
      shortName,
      zoom >= 1.25
    );
    placedPoints.push({ x: px, y: py });
  }
}