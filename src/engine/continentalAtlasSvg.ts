import type { Burg, Point2D, Realm, WorldState } from '../types/world';
import type { RenderedCompendiumPlate } from './compendiumPlates';

function escXml(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizeHex(color: string | undefined, fallback = '#8c6d46'): string {
  if (!color || typeof color !== 'string') return fallback;
  const trimmed = color.trim();
  if (/^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(trimmed)) return trimmed;
  if (/^rgb/i.test(trimmed)) return trimmed;
  return fallback;
}

function darkenColor(hex: string, factor = 0.62): string {
  const m = hex.trim().match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (!m) return '#3f2e1e';
  const r = Math.max(0, Math.min(255, Math.round(parseInt(m[1], 16) * factor)));
  const g = Math.max(0, Math.min(255, Math.round(parseInt(m[2], 16) * factor)));
  const b = Math.max(0, Math.min(255, Math.round(parseInt(m[3], 16) * factor)));
  return `rgb(${r},${g},${b})`;
}

interface BBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/**
 * Generates an archival engraved schematic SVG Atlas of the continent (or a focused realm & neighbors).
 * Pure vector SVG — works identically in the in-app Compendium reader, HTML/PDF exports, and Node.js.
 */
export function renderContinentalAtlasPlateSvg(
  world: WorldState,
  targetId = 'world',
  caption?: string
): RenderedCompendiumPlate | null {
  const W = 760;
  const H = 480;
  const MAP_X = 16;
  const MAP_Y = 44;
  const MAP_W = W - 32;
  const MAP_H = H - 86;

  const realms = world.realms || [];
  const burgs = world.burgs || [];
  const cells = world.cells || [];
  if (realms.length === 0 && burgs.length === 0) return null;

  const realmById = new Map<string, Realm>(realms.map((r) => [r.id, r]));
  const burgById = new Map<string, Burg>(burgs.map((b) => [b.id, b]));
  const focusRealmId = targetId && targetId !== 'world' && realmById.has(targetId) ? targetId : undefined;
  const focusRealm = focusRealmId ? realmById.get(focusRealmId) : undefined;

  // Determine focus neighbor realms if zoomed to a single polity
  const focusNeighborIds = new Set<string>();
  if (focusRealmId) {
    focusNeighborIds.add(focusRealmId);
    for (const r of realms) {
      if (r.alliedRealmIds?.includes(focusRealmId) || r.enemyRealmIds?.includes(focusRealmId)) {
        focusNeighborIds.add(r.id);
      }
      if (focusRealm?.alliedRealmIds?.includes(r.id) || focusRealm?.enemyRealmIds?.includes(r.id)) {
        focusNeighborIds.add(r.id);
      }
    }
    for (const w of world.activeWars || []) {
      if (w.attackerRealmId === focusRealmId) focusNeighborIds.add(w.defenderRealmId);
      if (w.defenderRealmId === focusRealmId) focusNeighborIds.add(w.attackerRealmId);
    }
  }

  // Compute world-space bounding box from land cells (or burgs as fallback)
  const landCells = cells.filter((c) => !c.isOcean && !c.isEndorheicSea && c.polygon && c.polygon.length >= 3);
  const bboxPts: Point2D[] = [];
  if (focusRealmId) {
    for (const c of landCells) {
      if (c.realmId === focusRealmId) bboxPts.push({ x: c.x, y: c.y });
    }
    for (const b of burgs) {
      if (b.stateId === focusRealmId) bboxPts.push({ x: b.x, y: b.y });
    }
  }
  if (bboxPts.length < 3) {
    for (const c of landCells) bboxPts.push({ x: c.x, y: c.y });
    if (bboxPts.length === 0) {
      for (const b of burgs) bboxPts.push({ x: b.x, y: b.y });
    }
  }
  if (bboxPts.length === 0) return null;

  const box: BBox = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const p of bboxPts) {
    if (p.x < box.minX) box.minX = p.x;
    if (p.y < box.minY) box.minY = p.y;
    if (p.x > box.maxX) box.maxX = p.x;
    if (p.y > box.maxY) box.maxY = p.y;
  }

  const rawW = Math.max(80, box.maxX - box.minX);
  const rawH = Math.max(60, box.maxY - box.minY);
  const padX = focusRealmId ? Math.max(60, rawW * 0.45) : Math.max(32, rawW * 0.08);
  const padY = focusRealmId ? Math.max(48, rawH * 0.45) : Math.max(26, rawH * 0.09);

  let vx = box.minX - padX;
  let vy = box.minY - padY;
  let vw = rawW + padX * 2;
  let vh = rawH + padY * 2;

  // Match viewport aspect ratio to inner map frame
  const frameRatio = MAP_W / MAP_H;
  if (vw / vh > frameRatio) {
    const newH = vw / frameRatio;
    vy -= (newH - vh) / 2;
    vh = newH;
  } else {
    const newW = vh * frameRatio;
    vx -= (newW - vw) / 2;
    vw = newW;
  }

  const toX = (x: number) => Number((MAP_X + ((x - vx) / vw) * MAP_W).toFixed(1));
  const toY = (y: number) => Number((MAP_Y + ((y - vy) / vh) * MAP_H).toFixed(1));
  const inFrame = (x: number, y: number, margin = 40) =>
    x >= MAP_X - margin && x <= MAP_X + MAP_W + margin && y >= MAP_Y - margin && y <= MAP_Y + MAP_H + margin;

  // 1. Graticule / rhumb lines on sea parchment
  const graticule: string[] = [];
  for (let gx = MAP_X + 60; gx < MAP_X + MAP_W; gx += 90) {
    graticule.push(`<line x1="${gx}" y1="${MAP_Y}" x2="${gx}" y2="${MAP_Y + MAP_H}" stroke="#8ea3a8" stroke-opacity="0.22" stroke-width="0.6" stroke-dasharray="3 4"/>`);
  }
  for (let gy = MAP_Y + 52; gy < MAP_Y + MAP_H; gy += 76) {
    graticule.push(`<line x1="${MAP_X}" y1="${gy}" x2="${MAP_X + MAP_W}" y2="${gy}" stroke="#8ea3a8" stroke-opacity="0.22" stroke-width="0.6" stroke-dasharray="3 4"/>`);
  }

  // 2. Realm polygons & schematic borders from Voronoi land cells
  const cellPaths: string[] = [];
  const realmCentroids = new Map<string, { sx: number; sy: number; count: number }>();

  // Track border edges between adjacent differing realms using rounded vertex pair keys
  const edgeOwners = new Map<string, { x1: number; y1: number; x2: number; y2: number; realms: Set<string>; coast: number }>();
  const edgeKey = (a: Point2D, b: Point2D) => {
    const k1 = `${Math.round(a.x * 2)}:${Math.round(a.y * 2)}`;
    const k2 = `${Math.round(b.x * 2)}:${Math.round(b.y * 2)}`;
    return k1 < k2 ? `${k1}|${k2}` : `${k2}|${k1}`;
  };

  if (landCells.length > 0) {
    for (const c of landCells) {
      const rId = c.realmId || '__unclaimed__';
      const realm = c.realmId ? realmById.get(c.realmId) : undefined;
      const fillBase = realm ? normalizeHex(realm.color, '#b99f77') : '#ddd4c0';
      const isDimmed = Boolean(focusRealmId && c.realmId && !focusNeighborIds.has(c.realmId));
      const fillOpacity = !realm ? '0.68' : focusRealmId ? (c.realmId === focusRealmId ? '0.58' : isDimmed ? '0.18' : '0.32') : '0.44';

      const pts = c.polygon.map((pt) => `${toX(pt.x)},${toY(pt.y)}`).join(' ');
      cellPaths.push(
        `<polygon points="${pts}" fill="${escXml(fillBase)}" fill-opacity="${fillOpacity}" stroke="${escXml(fillBase)}" stroke-opacity="${isDimmed ? '0.12' : '0.22'}" stroke-width="0.45"/>`
      );

      if (c.realmId && realm) {
        const px = toX(c.x);
        const py = toY(c.y);
        if (px >= MAP_X && px <= MAP_X + MAP_W && py >= MAP_Y && py <= MAP_Y + MAP_H) {
          const acc = realmCentroids.get(c.realmId) || { sx: 0, sy: 0, count: 0 };
          acc.sx += px;
          acc.sy += py;
          acc.count += 1;
          realmCentroids.set(c.realmId, acc);
        }
      }

      const poly = c.polygon;
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        const ek = edgeKey(a, b);
        let entry = edgeOwners.get(ek);
        if (!entry) {
          entry = { x1: toX(a.x), y1: toY(a.y), x2: toX(b.x), y2: toY(b.y), realms: new Set(), coast: 0 };
          edgeOwners.set(ek, entry);
        }
        entry.realms.add(rId);
        entry.coast += 1;
      }
    }
  } else {
    // Schematic fallback: Voronoi-free soft parchment bubbles anchored on capitals/burgs
    for (const r of realms) {
      const rBurgs = burgs.filter((b) => b.stateId === r.id);
      if (rBurgs.length === 0) continue;
      const fillBase = normalizeHex(r.color, '#b99f77');
      let sx = 0;
      let sy = 0;
      for (const b of rBurgs) {
        const px = toX(b.x);
        const py = toY(b.y);
        sx += px;
        sy += py;
        cellPaths.push(
          `<circle cx="${px}" cy="${py}" r="${b.isCapital ? 34 : 22}" fill="${escXml(fillBase)}" fill-opacity="0.34" stroke="${escXml(darkenColor(fillBase, 0.55))}" stroke-width="1" stroke-dasharray="3 2"/>`
        );
      }
      realmCentroids.set(r.id, { sx, sy, count: rBurgs.length });
    }
  }

  // Build crisp engraved coastline & inter-realm border lines
  const coastSegments: string[] = [];
  const borderSegments: string[] = [];
  for (const e of edgeOwners.values()) {
    if (!inFrame(e.x1, e.y1, 20) && !inFrame(e.x2, e.y2, 20)) continue;
    if (e.coast === 1) {
      coastSegments.push(`<line x1="${e.x1}" y1="${e.y1}" x2="${e.x2}" y2="${e.y2}" />`);
    } else if (e.realms.size > 1) {
      borderSegments.push(`<line x1="${e.x1}" y1="${e.y1}" x2="${e.x2}" y2="${e.y2}" />`);
    }
  }

  // 3. Trade corridors (land bronze solid, maritime indigo dashed)
  const tradeSvg: string[] = [];
  const routes = (world.tradeNetwork?.routes || [])
    .slice()
    .sort((a, b) => (b.trafficVolume || 0) - (a.trafficVolume || 0))
    .slice(0, 36);
  for (const rt of routes) {
    let pts: Point2D[] = [];
    if (rt.pathPoints && rt.pathPoints.length >= 2) {
      // Decimate overly dense paths for lightweight crisp SVG
      const step = Math.max(1, Math.floor(rt.pathPoints.length / 8));
      for (let i = 0; i < rt.pathPoints.length; i += step) pts.push(rt.pathPoints[i]);
      const last = rt.pathPoints[rt.pathPoints.length - 1];
      if (pts[pts.length - 1] !== last) pts.push(last);
    } else {
      const a = burgById.get(rt.fromBurgId);
      const b = burgById.get(rt.toBurgId);
      if (a && b) pts = [{ x: a.x, y: a.y }, { x: b.x, y: b.y }];
    }
    if (pts.length < 2) continue;
    const d = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(p.x)} ${toY(p.y)}`)
      .join(' ');
    const width = Math.max(0.85, Math.min(2.1, 0.8 + (rt.trafficVolume || 0.3) * 1.4));
    if (rt.isMaritime) {
      tradeSvg.push(`<path d="${d}" fill="none" stroke="#334e68" stroke-opacity="0.52" stroke-width="${width.toFixed(1)}" stroke-dasharray="4 3"/>`);
    } else {
      tradeSvg.push(`<path d="${d}" fill="none" stroke="#7c4a1b" stroke-opacity="0.58" stroke-width="${width.toFixed(1)}" stroke-linecap="round"/>`);
    }
  }

  // 4. Pilgrimage roads linking realm capitals to their faith's Holy Site
  const pilgrimSvg: string[] = [];
  const holySiteIds = new Set<string>();
  const pilgrimPairs = new Set<string>();
  for (const rel of world.religions || []) {
    const holyId = rel.holySiteBurgId || rel.centerBurgId;
    if (!holyId) continue;
    const holyBurg = burgById.get(holyId);
    if (!holyBurg) continue;
    holySiteIds.add(holyBurg.id);
    const hx = toX(holyBurg.x);
    const hy = toY(holyBurg.y);
    for (const r of realms) {
      if (r.religionId !== rel.id && r.religion !== rel.name) continue;
      if (!r.capitalBurgId || r.capitalBurgId === holyBurg.id) continue;
      const cap = burgById.get(r.capitalBurgId);
      if (!cap) continue;
      const pairKey = `${cap.id}->${holyBurg.id}`;
      if (pilgrimPairs.has(pairKey)) continue;
      pilgrimPairs.add(pairKey);
      const cx = toX(cap.x);
      const cy = toY(cap.y);
      const mx = Number(((cx + hx) / 2 + (hy - cy) * 0.1).toFixed(1));
      const my = Number(((cy + hy) / 2 - (hx - cx) * 0.1).toFixed(1));
      pilgrimSvg.push(
        `<path d="M ${cx} ${cy} Q ${mx} ${my} ${hx} ${hy}" fill="none" stroke="#b45309" stroke-opacity="0.52" stroke-width="1.15" stroke-dasharray="2 3.5"/>`
      );
    }
  }

  // 5. Active sieges mapped to settlement coordinates
  const siegeBurgIds = new Set<string>();
  const siegeSvg: string[] = [];
  for (const siege of world.activeSieges || []) {
    let targetBurg = burgById.get(siege.holdingId);
    if (!targetBurg && siege.holdingName) {
      const low = siege.holdingName.toLowerCase();
      targetBurg = burgs.find((b) => b.name.toLowerCase() === low);
    }
    if (!targetBurg && siege.provinceId) {
      targetBurg = burgs.find((b) => b.countyId === siege.provinceId);
    }
    if (!targetBurg) continue;
    const sx = toX(targetBurg.x);
    const sy = toY(targetBurg.y);
    if (!inFrame(sx, sy, 4)) continue;
    siegeBurgIds.add(targetBurg.id);
    // Crimson 8-point starburst for active siege
    siegeSvg.push(`
      <g transform="translate(${sx} ${sy})">
        <circle r="10" fill="#991b1b" fill-opacity="0.18" stroke="#991b1b" stroke-width="1" stroke-dasharray="2 2"/>
        <path d="M 0 -7.5 L 2 -2.2 L 7.5 -2.2 L 3 1.2 L 4.8 6.8 L 0 3.4 L -4.8 6.8 L -3 1.2 L -7.5 -2.2 L -2 -2.2 Z" fill="#b91c1c" stroke="#fbf9f5" stroke-width="0.7"/>
      </g>
    `);
  }

  // 6. Settlements: secondary burgs, Holy Sites, and capitals
  const burgSvg: string[] = [];
  const capLabels: Array<{ x: number; y: number; text: string; isCapital: boolean }> = [];
  for (const b of burgs) {
    const bx = toX(b.x);
    const by = toY(b.y);
    if (!inFrame(bx, by, 2)) continue;
    const isHoly = holySiteIds.has(b.id);
    const isSieged = siegeBurgIds.has(b.id);
    if (b.isCapital) {
      burgSvg.push(
        `<rect x="${bx - 3.6}" y="${by - 3.6}" width="7.2" height="7.2" fill="#1c1917" stroke="#fbf9f5" stroke-width="1.2"/>` +
        `<rect x="${bx - 1.4}" y="${by - 1.4}" width="2.8" height="2.8" fill="#d97706"/>`
      );
      capLabels.push({ x: bx, y: by + 11.5, text: b.name, isCapital: true });
    } else if (isHoly) {
      burgSvg.push(
        `<circle cx="${bx}" cy="${by}" r="5.6" fill="#d97706" fill-opacity="0.24" stroke="#92400e" stroke-width="1"/>` +
        `<path d="M ${bx} ${by - 4} L ${bx + 3.6} ${by} L ${bx} ${by + 4} L ${bx - 3.6} ${by} Z" fill="#b45309" stroke="#fbf9f5" stroke-width="0.7"/>`
      );
      capLabels.push({ x: bx, y: by + 11, text: b.name, isCapital: false });
    } else if ((b.population || 0) >= 6000 || isSieged) {
      burgSvg.push(`<circle cx="${bx}" cy="${by}" r="2.1" fill="#292524" stroke="#fbf9f5" stroke-width="0.7"/>`);
    } else {
      burgSvg.push(`<circle cx="${bx}" cy="${by}" r="1.4" fill="#44403c" fill-opacity="0.78"/>`);
    }
  }

  // 7. Smart collision-avoided Realm Name Labels
  interface PlacedLabel { x: number; y: number; w: number; h: number; text: string; color: string; isFocus: boolean }
  const placedLabels: PlacedLabel[] = [];
  const sortedRealms = [...realms].sort((a, b) => (b.countyIds?.length || 0) - (a.countyIds?.length || 0));
  for (const r of sortedRealms) {
    const cent = realmCentroids.get(r.id);
    if (!cent || cent.count === 0) continue;
    if (focusRealmId && !focusNeighborIds.has(r.id)) continue;
    const isFocus = focusRealmId === r.id;
    const shortName = r.name.replace(/^(Kingdom|Empire|Duchy|Republic|Grand Duchy|Principality|Serene Republic|Sovereign League|Commonwealth)\s+of\s+/i, '').trim();
    const labelText = shortName.length <= 20 ? shortName : shortName.slice(0, 18).trim() + '…';
    const estW = Math.max(38, labelText.length * 6.0);
    const estH = 14;
    let lx = Math.max(MAP_X + estW / 2 + 6, Math.min(MAP_X + MAP_W - estW / 2 - 6, cent.sx / cent.count));
    let ly = Math.max(MAP_Y + 18, Math.min(MAP_Y + MAP_H - 18, cent.sy / cent.count));

    // Nudge vertically if overlapping an existing realm label
    for (let iter = 0; iter < 6; iter++) {
      let collided = false;
      for (const pl of placedLabels) {
        if (Math.abs(lx - pl.x) < (estW + pl.w) * 0.46 && Math.abs(ly - pl.y) < estH + 2) {
          ly += ly >= pl.y ? 14 : -14;
          ly = Math.max(MAP_Y + 18, Math.min(MAP_Y + MAP_H - 18, ly));
          collided = true;
        }
      }
      if (!collided) break;
    }

    placedLabels.push({
      x: Number(lx.toFixed(1)),
      y: Number(ly.toFixed(1)),
      w: estW,
      h: estH,
      text: labelText.toUpperCase(),
      color: darkenColor(normalizeHex(r.color, '#3f2e1e'), 0.42),
      isFocus,
    });
  }

  const realmLabelSvg = placedLabels.map((pl) => `
    <text x="${pl.x}" y="${pl.y}" text-anchor="middle" font-family="Georgia, serif" font-size="${pl.isFocus ? '10.6' : '8.8'}" font-weight="700" letter-spacing="1.05" fill="${escXml(pl.color)}" stroke="#f8f3e8" stroke-width="3.2" stroke-linejoin="round" paint-order="stroke">${escXml(pl.text)}</text>
  `);

  // Add compact capital labels where they don't collide with realm labels
  const capLabelSvg: string[] = [];
  for (const cl of capLabels.slice(0, 14)) {
    const overlapsRealm = placedLabels.some((pl) => Math.abs(cl.x - pl.x) < pl.w * 0.48 && Math.abs(cl.y - pl.y) < 11);
    if (overlapsRealm) continue;
    capLabelSvg.push(
      `<text x="${cl.x}" y="${cl.y}" text-anchor="middle" font-family="Georgia, serif" font-size="6.9" font-style="italic" font-weight="${cl.isCapital ? '600' : '400'}" fill="#292524" stroke="#fbf9f5" stroke-width="2.2" paint-order="stroke">${escXml(cl.text)}</text>`
    );
  }

  const worldName = world.settings?.name || 'the Known World';
  const mapTitle = focusRealm
    ? `Strategic Survey: ${focusRealm.name} & Marches (${world.currentYear || 1042} AC)`
    : `Continental Atlas of ${worldName} — Year ${world.currentYear || 1042} AC`;

  // Ornate Top-Right Compass Rose
  const crx = MAP_X + MAP_W - 34;
  const cry = MAP_Y + 34;
  const compassSvg = `
    <g transform="translate(${crx} ${cry})">
      <circle r="21" fill="#fbf9f5" fill-opacity="0.88" stroke="#574230" stroke-width="1"/>
      <circle r="17.5" fill="none" stroke="#8a7c68" stroke-width="0.6" stroke-dasharray="2 2"/>
      <path d="M 0 -15 L 3.4 -3.4 L 15 0 L 3.4 3.4 L 0 15 L -3.4 3.4 L -15 0 L -3.4 -3.4 Z" fill="#78350f" stroke="#1c1917" stroke-width="0.5"/>
      <path d="M 0 -15 L 3.4 -3.4 L 0 0 Z M 0 15 L -3.4 3.4 L 0 0 Z M 15 0 L 3.4 3.4 L 0 0 Z M -15 0 L -3.4 -3.4 L 0 0 Z" fill="#e7dec9"/>
      <text x="0" y="-17.5" text-anchor="middle" font-family="Georgia, serif" font-size="6.8" font-weight="700" fill="#78350f">N</text>
    </g>
  `;

  // Bottom Engraved Legend Strip
  const legY = H - 22;
  const activeSiegesCount = siegeBurgIds.size;
  const legendSvg = `
    <g font-family="sans-serif" font-size="7.8" fill="#3f2e1e">
      <rect x="${MAP_X + 6}" y="${legY - 5}" width="6.5" height="6.5" fill="#1c1917" stroke="#fbf9f5" stroke-width="0.8"/>
      <rect x="${MAP_X + 8}" y="${legY - 3}" width="2.5" height="2.5" fill="#d97706"/>
      <text x="${MAP_X + 17}" y="${legY + 1}">Capital</text>

      <path d="M ${MAP_X + 68} ${legY - 5.5} L ${MAP_X + 71.5} ${legY - 2} L ${MAP_X + 68} ${legY + 1.5} L ${MAP_X + 64.5} ${legY - 2} Z" fill="#b45309"/>
      <text x="${MAP_X + 76}" y="${legY + 1}">Holy Site (${holySiteIds.size})</text>

      <path d="M ${MAP_X + 150} ${legY - 2} L ${MAP_X + 168} ${legY - 2}" stroke="#7c4a1b" stroke-width="1.8"/>
      <text x="${MAP_X + 173}" y="${legY + 1}">Trade Road</text>

      <path d="M ${MAP_X + 240} ${legY - 2} L ${MAP_X + 258} ${legY - 2}" stroke="#334e68" stroke-width="1.5" stroke-dasharray="4 2.5"/>
      <text x="${MAP_X + 263}" y="${legY + 1}">Sea Lane</text>

      <path d="M ${MAP_X + 324} ${legY - 2} L ${MAP_X + 342} ${legY - 2}" stroke="#b45309" stroke-width="1.3" stroke-dasharray="2 3"/>
      <text x="${MAP_X + 347}" y="${legY + 1}">Pilgrimage</text>

      <path d="M ${MAP_X + 414} ${legY - 6.5} L ${MAP_X + 415.6} ${legY - 3} L ${MAP_X + 419.5} ${legY - 3} L ${MAP_X + 416.3} ${legY - 0.5} L ${MAP_X + 417.5} ${legY + 3.5} L ${MAP_X + 414} ${legY + 1} L ${MAP_X + 410.5} ${legY + 3.5} L ${MAP_X + 411.7} ${legY - 0.5} L ${MAP_X + 408.5} ${legY - 3} L ${MAP_X + 412.4} ${legY - 3} Z" fill="#b91c1c"/>
      <text x="${MAP_X + 424}" y="${legY + 1}">Active Siege (${activeSiegesCount})</text>

      <text x="${W - 22}" y="${legY + 1}" text-anchor="end" font-style="italic" fill="#57534e">${realms.length} Realms · ${burgs.length} Settlements · ${routes.length} Corridors</text>
    </g>
  `;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${escXml(mapTitle)}">
  <defs>
    <clipPath id="atlas_clip_${escXml(focusRealmId || 'world')}">
      <rect x="${MAP_X}" y="${MAP_Y}" width="${MAP_W}" height="${MAP_H}"/>
    </clipPath>
    <linearGradient id="atlas_sea" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#d4e1e4"/>
      <stop offset="50%" stop-color="#dce6e6"/>
      <stop offset="100%" stop-color="#cedbe0"/>
    </linearGradient>
  </defs>

  <!-- Outer Engraved Parchment Frame -->
  <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="4" fill="#f6f1e6" stroke="#3f2e1e" stroke-width="1.8"/>
  <rect x="6" y="6" width="${W - 12}" height="${H - 12}" rx="2" fill="none" stroke="#8a7c68" stroke-opacity="0.7" stroke-width="0.9"/>

  <!-- Header Cartouche -->
  <text x="${W / 2}" y="22" text-anchor="middle" font-family="sans-serif" font-size="8.0" font-weight="700" letter-spacing="2.2" fill="#78350f">TABULA GEOGRAPHICA · SCHEMATIC REALM &amp; CORRIDOR ATLAS</text>
  <text x="${W / 2}" y="36" text-anchor="middle" font-family="Georgia, serif" font-size="13.5" font-weight="700" fill="#1c1917">${escXml(mapTitle)}</text>

  <!-- Sea Basin -->
  <rect x="${MAP_X}" y="${MAP_Y}" width="${MAP_W}" height="${MAP_H}" fill="url(#atlas_sea)" stroke="#574230" stroke-width="1.2"/>

  <!-- Clipped Map Layers -->
  <g clip-path="url(#atlas_clip_${escXml(focusRealmId || 'world')})">
    ${graticule.join('\n    ')}
    ${cellPaths.join('\n    ')}
    <g fill="none" stroke="#2c241b" stroke-width="1.05" stroke-opacity="0.72" stroke-linejoin="round">
      ${coastSegments.join('\n      ')}
    </g>
    <g fill="none" stroke="#3b2615" stroke-width="1.35" stroke-opacity="0.82" stroke-linejoin="round">
      ${borderSegments.join('\n      ')}
    </g>
    ${tradeSvg.join('\n    ')}
    ${pilgrimSvg.join('\n    ')}
    ${burgSvg.join('\n    ')}
    ${siegeSvg.join('\n    ')}
    ${realmLabelSvg.join('\n    ')}
    ${capLabelSvg.join('\n    ')}
    ${compassSvg}
  </g>

  <!-- Inner Double Border around Map Frame -->
  <rect x="${MAP_X}" y="${MAP_Y}" width="${MAP_W}" height="${MAP_H}" fill="none" stroke="#3f2e1e" stroke-width="1.3"/>
  ${legendSvg}
</svg>`;

  return {
    type: 'continental_atlas',
    targetId,
    caption: caption || mapTitle,
    svg,
  };
}
