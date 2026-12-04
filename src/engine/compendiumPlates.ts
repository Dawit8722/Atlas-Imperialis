import type { Burg, Character, CoatOfArmsData, WorldState } from '../types/world';
import type { CompendiumPlate } from '../types/compendium';
import { renderAtlasMap } from './atlasMapRenderer';
import { generateCityBlueprint } from './cityMapGenerator';
import { renderCityBlueprint } from './cityMapRenderer';
import { resolveHeraldryResult } from '../utils/heraldryBridge';

export interface RenderedCompendiumPlate {
  type: CompendiumPlate['type'];
  targetId: string;
  caption: string;
  dataUrl?: string;
  svg?: string;
  blazon?: string;
  legendItems?: Array<{ number: number; title: string; subtitle: string }>;
}

const PLATE_CACHE = new Map<string, RenderedCompendiumPlate>();
const MAX_PLATE_CACHE = 96;

function setPlateCache(key: string, val: RenderedCompendiumPlate) {
  if (PLATE_CACHE.size >= MAX_PLATE_CACHE) {
    const first = PLATE_CACHE.keys().next().value;
    if (first !== undefined) PLATE_CACHE.delete(first);
  }
  PLATE_CACHE.set(key, val);
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function drawArchivalFrame(ctx: CanvasRenderingContext2D, w: number, h: number, label: string) {
  // Parchment edge vignette
  const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, Math.min(w, h) * 0.34, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
  grad.addColorStop(0, 'rgba(247, 244, 238, 0)');
  grad.addColorStop(1, 'rgba(64, 46, 28, 0.16)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Double hairline engraving frame
  ctx.strokeStyle = '#3f2e1e';
  ctx.lineWidth = 2;
  ctx.strokeRect(4, 4, w - 8, h - 8);
  ctx.strokeStyle = 'rgba(120, 53, 15, 0.55)';
  ctx.lineWidth = 1;
  ctx.strokeRect(9, 9, w - 18, h - 18);

  // Subtle corner compass ornament (top-right)
  const cx = w - 28;
  const cy = 28;
  ctx.save();
  ctx.strokeStyle = 'rgba(41, 37, 36, 0.72)';
  ctx.fillStyle = 'rgba(251, 249, 245, 0.85)';
  ctx.beginPath();
  ctx.arc(cx, cy, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx, cy - 9);
  ctx.lineTo(cx, cy + 9);
  ctx.moveTo(cx - 9, cy);
  ctx.lineTo(cx + 9, cy);
  ctx.stroke();
  ctx.fillStyle = '#78350f';
  ctx.font = 'bold 8px serif';
  ctx.textAlign = 'center';
  ctx.fillText('N', cx, cy - 11);
  ctx.restore();

  // Bottom engraved cartouche strip
  if (label) {
    ctx.save();
    ctx.font = '600 11px Georgia, serif';
    const textW = Math.min(w - 48, ctx.measureText(label).width + 24);
    const bx = 16;
    const by = h - 34;
    ctx.fillStyle = 'rgba(251, 249, 245, 0.92)';
    ctx.fillRect(bx, by, textW, 20);
    ctx.strokeStyle = '#574230';
    ctx.lineWidth = 1;
    ctx.strokeRect(bx, by, textW, 20);
    ctx.fillStyle = '#1c1917';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(label, bx + 10, by + 10, textW - 20);
    ctx.restore();
  }
}

export function renderRealmAtlasPlatePng(
  world: WorldState,
  realmId: string,
  caption?: string,
  width = 600,
  height = 420
): RenderedCompendiumPlate | null {
  if (typeof document === 'undefined') return null;
  const realm = (world.realms || []).find((r) => r.id === realmId);
  const rev = `${world.settings?.seed}_${world.paintRevision || 0}_${world.territoryRevision || 0}_${world.burgRevision || 0}`;
  const key = `region_map|${realmId}|${rev}|${width}x${height}`;
  const cached = PLATE_CACHE.get(key);
  if (cached) return cached;

  // Compute realm bounding box in map space (1000x700 coordinate system)
  const realmCells = (world.cells || []).filter((c) => c.realmId === realmId);
  let minX = 0;
  let minY = 0;
  let maxX = 1000;
  let maxY = 700;

  if (realmCells.length > 0) {
    minX = Infinity;
    minY = Infinity;
    maxX = -Infinity;
    maxY = -Infinity;
    for (const c of realmCells) {
      if (c.x < minX) minX = c.x;
      if (c.y < minY) minY = c.y;
      if (c.x > maxX) maxX = c.x;
      if (c.y > maxY) maxY = c.y;
    }
    const spanX = Math.max(120, maxX - minX);
    const spanY = Math.max(90, maxY - minY);
    const padX = Math.max(55, spanX * 0.28);
    const padY = Math.max(45, spanY * 0.28);
    minX = Math.max(0, minX - padX);
    minY = Math.max(0, minY - padY);
    maxX = Math.min(1000, maxX + padX);
    maxY = Math.min(700, maxY + padY);
  }

  // Fit 10:7 crop aspect cleanly to match target canvas aspect (600x420)
  const targetRatio = width / height;
  let cropW = Math.max(180, maxX - minX);
  let cropH = Math.max(126, maxY - minY);
  if (cropW / cropH > targetRatio) {
    cropH = cropW / targetRatio;
  } else {
    cropW = cropH * targetRatio;
  }
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  cropW = Math.min(1000, cropW);
  cropH = Math.min(700, cropH);
  const sx = Math.max(0, Math.min(1000 - cropW, cx - cropW / 2));
  const sy = Math.max(0, Math.min(700 - cropH, cy - cropH / 2));

  const plateCanvas = document.createElement('canvas');
  plateCanvas.width = width;
  plateCanvas.height = height;
  const pctx = plateCanvas.getContext('2d');
  if (!pctx) return null;

  if (world.mesh && world.sim) {
    const fullCanvas = document.createElement('canvas');
    fullCanvas.width = 1000;
    fullCanvas.height = 700;
    const fctx = fullCanvas.getContext('2d');
    if (fctx) {
      renderAtlasMap(
        fctx,
        world.mesh,
        world.sim,
        world.burgs || [],
        world.realms || [],
        world.counties || [],
        world.cells || [],
        {
          renderMode: 'all',
          activeLayers: {
            political: true,
            feudal: true,
            heightmap: true,
            biomes: false,
            rainfall: false,
            wind: false,
            burgs: true,
            rivers: true,
            relief: true,
            routes: true,
            caravans: false,
            contours: false,
            textures: true,
            banners: true,
            armies: false,
            weather: false,
          },
          seaLevel: world.settings?.terrainSim?.seaLevel ?? 0.28,
          mapStyle: 'parchment',
          season: world.currentSeason || 'Summer',
          selectedRealmId: realmId,
          worldName: world.settings?.name || 'Atlas Imperialis',
          currentYear: world.currentYear,
          tradeNetwork: world.tradeNetwork,
          characters: world.characters,
          cultures: world.cultures,
          religions: world.religions,
          mapMode: 'political',
          paintRevision: world.paintRevision,
        },
        1000,
        700
      );
      pctx.drawImage(fullCanvas, sx, sy, cropW, cropH, 0, 0, width, height);
    }
  } else {
    // Fallback vector cell render if mesh/sim not hydrated
    pctx.fillStyle = '#e7dec9';
    pctx.fillRect(0, 0, width, height);
    const scaleX = width / cropW;
    const scaleY = height / cropH;
    const realmColorMap = new Map((world.realms || []).map((r) => [r.id, r.color]));
    for (const cell of world.cells || []) {
      if (cell.x < sx - 40 || cell.x > sx + cropW + 40 || cell.y < sy - 40 || cell.y > sy + cropH + 40) continue;
      if (!cell.polygon || cell.polygon.length < 3) continue;
      pctx.beginPath();
      cell.polygon.forEach((pt, idx) => {
        const px = (pt.x - sx) * scaleX;
        const py = (pt.y - sy) * scaleY;
        if (idx === 0) pctx.moveTo(px, py);
        else pctx.lineTo(px, py);
      });
      pctx.closePath();
      if (cell.isOcean) {
        pctx.fillStyle = '#c5d6d9';
      } else if (cell.realmId) {
        pctx.fillStyle = cell.realmId === realmId ? realmColorMap.get(cell.realmId) || '#b58454' : '#ded4be';
      } else {
        pctx.fillStyle = '#ede5d2';
      }
      pctx.fill();
    }
    for (const b of world.burgs || []) {
      if (b.x < sx || b.x > sx + cropW || b.y < sy || b.y > sy + cropH) continue;
      const bx = (b.x - sx) * scaleX;
      const by = (b.y - sy) * scaleY;
      pctx.fillStyle = '#1c1917';
      pctx.beginPath();
      pctx.arc(bx, by, b.isCapital ? 4 : 2.5, 0, Math.PI * 2);
      pctx.fill();
      pctx.font = b.isCapital ? 'bold 11px Georgia, serif' : '10px Georgia, serif';
      pctx.fillText(b.name, bx + 6, by + 3);
    }
  }

  const label = caption || (realm ? `Atlas Plate — ${realm.name}` : 'Regional Survey Plate');
  drawArchivalFrame(pctx, width, height, label);

  const result: RenderedCompendiumPlate = {
    type: 'region_map',
    targetId: realmId,
    caption: label,
    dataUrl: plateCanvas.toDataURL('image/png'),
  };
  setPlateCache(key, result);
  return result;
}

export function renderCityPlanPlatePng(
  world: WorldState,
  burgId: string,
  caption?: string,
  width = 600,
  height = 440
): RenderedCompendiumPlate | null {
  if (typeof document === 'undefined') return null;
  const burg: Burg | undefined = (world.burgs || []).find((b) => b.id === burgId);
  if (!burg) return null;

  const rev = `${world.burgRevision || 0}_${burg.population}_${JSON.stringify(burg.buildingSlots || {})}`;
  const key = `city_plan|${burgId}|${rev}|${width}x${height}`;
  const cached = PLATE_CACHE.get(key);
  if (cached) return cached;

  const city = generateCityBlueprint(world, burg);
  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = city.width;
  srcCanvas.height = city.height;
  const sctx = srcCanvas.getContext('2d');
  if (!sctx) return null;

  renderCityBlueprint(sctx, city, {
    lens: 'standard',
    stylePreset: burg.cityPlanConfig?.stylePreset || 'vellum',
    showLabels: true,
    showGrid: false,
    showEmptyPlots: false,
    showDistrictNames: burg.cityPlanConfig?.showDistrictNames ?? true,
    showCartouche: false,
    showFoliage: burg.cityPlanConfig?.showFoliage ?? true,
    hoveredSlotId: null,
    selectedSlotId: null,
    isExport: true,
  });

  const outCanvas = document.createElement('canvas');
  outCanvas.width = width;
  outCanvas.height = height;
  const octx = outCanvas.getContext('2d');
  if (!octx) return null;

  octx.fillStyle = '#f3ebd8';
  octx.fillRect(0, 0, width, height);
  octx.drawImage(srcCanvas, 0, 0, city.width, city.height, 0, 0, width, height);

  const label = caption || `Urban Survey of ${burg.name} (${burg.type})`;
  drawArchivalFrame(octx, width, height, label);

  const legendItems = (city.legend || []).slice(0, 10).map((item) => ({
    number: item.number,
    title: item.title,
    subtitle: item.subtitle,
  }));

  const result: RenderedCompendiumPlate = {
    type: 'city_plan',
    targetId: burgId,
    caption: label,
    dataUrl: outCanvas.toDataURL('image/png'),
    legendItems,
  };
  setPlateCache(key, result);
  return result;
}

export function renderHeraldryPlateSvg(
  world: WorldState,
  targetId: string,
  caption?: string
): RenderedCompendiumPlate | null {
  const bare = targetId.replace(/^lore_/, '');
  const realm = (world.realms || []).find((r) => r.id === targetId || r.id === bare);
  const burg = (world.burgs || []).find((b) => b.id === targetId || b.id === bare);
  const county = (world.counties || []).find((c) => c.id === targetId || c.id === bare);
  const char = (world.characters || []).find((c) => c.id === targetId || c.id === bare);

  let coa: CoatOfArmsData | undefined;
  let label = caption || 'Heraldic Achievement';
  let seed = targetId;

  if (realm) {
    coa = realm.heraldry || realm.coatOfArms;
    label = caption || `Arms of ${realm.name}`;
    seed = `${realm.id}_${realm.name}`;
  } else if (char) {
    coa = char.coatOfArms;
    label = caption || `Arms of House ${char.houseName}`;
    seed = `${char.id}_${char.houseName}`;
  } else if (burg) {
    const parentRealm = (world.realms || []).find((r) => r.id === burg.stateId);
    coa = burg.coatOfArms || parentRealm?.heraldry;
    label = caption || `Civic Seal of ${burg.name}`;
    seed = `${burg.id}_${burg.name}`;
  } else if (county) {
    coa = county.coatOfArms;
    label = caption || `Arms of ${county.name}`;
    seed = `${county.id}_${county.name}`;
  }

  const res = resolveHeraldryResult(coa, seed, {
    width: 140,
    height: 168,
    sheen: true,
    outline: true,
  });

  return {
    type: 'heraldry',
    targetId,
    caption: label,
    svg: res.svg,
    blazon: res.blazon,
  };
}

export function renderPedigreePlateSvg(
  world: WorldState,
  targetId: string,
  caption?: string
): RenderedCompendiumPlate | null {
  const bare = targetId.replace(/^lore_/, '');
  const charById = new Map<string, Character>((world.characters || []).map((c) => [c.id, c]));
  let subject = charById.get(targetId) || charById.get(bare);
  if (!subject) {
    const realm = (world.realms || []).find((r) => r.id === targetId || r.id === bare);
    if (realm) subject = charById.get(realm.rulerId);
  }
  if (!subject) return null;

  const father = subject.knownFatherId
    ? charById.get(subject.knownFatherId)
    : subject.realFatherId
    ? charById.get(subject.realFatherId)
    : undefined;
  const mother = subject.motherId ? charById.get(subject.motherId) : undefined;

  const patGF = father?.knownFatherId ? charById.get(father.knownFatherId) : undefined;
  const patGM = father?.motherId ? charById.get(father.motherId) : undefined;
  const matGF = mother?.knownFatherId ? charById.get(mother.knownFatherId) : undefined;
  const matGM = mother?.motherId ? charById.get(mother.motherId) : undefined;
  const spouse = subject.spouseId ? charById.get(subject.spouseId) : undefined;
  const heir = subject.heirId ? charById.get(subject.heirId) : undefined;

  const fmtYears = (c?: Character) => {
    if (!c) return '';
    const b = c.birthYear ?? world.currentYear - (c.age || 30);
    return c.isAlive === false ? `${b}–${c.deathYear ?? b + c.age}` : `b. ${b}`;
  };

  const nodeBox = (
    x: number,
    y: number,
    w: number,
    h: number,
    c: Character | undefined,
    fallback: string,
    highlight = false
  ) => {
    const name = c ? c.name : fallback;
    const sub = c ? [c.houseName, fmtYears(c)].filter(Boolean).join(' · ') : 'Unrecorded';
    const fill = highlight ? '#f4ebd4' : '#fbf9f5';
    const stroke = highlight ? '#78350f' : '#a89f91';
    const sw = highlight ? '1.6' : '1';
    return `
      <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" />
      <text x="${x + w / 2}" y="${y + 15}" text-anchor="middle" font-family="Georgia, serif" font-size="10.5" font-weight="${highlight ? '700' : '600'}" fill="#1c1917">${escapeXml(name.slice(0, 20))}</text>
      <text x="${x + w / 2}" y="${y + 27}" text-anchor="middle" font-family="sans-serif" font-size="8.5" fill="#57534e">${escapeXml(sub.slice(0, 24))}</text>
    `;
  };

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 218" width="560" height="218" role="img" aria-label="Three-Generation Pedigree of ${escapeXml(subject.name)}">
    <rect x="1" y="1" width="558" height="216" rx="4" fill="#f7f4ee" stroke="#c7bfb0" stroke-width="1"/>
    <!-- Connector Lines -->
    <path d="M 68 48 V 62 H 196 V 48 M 132 62 V 76" fill="none" stroke="#8a7c68" stroke-width="1.1"/>
    <path d="M 340 48 V 62 H 468 V 48 M 404 62 V 76" fill="none" stroke="#8a7c68" stroke-width="1.1"/>
    <path d="M 132 112 V 128 H 404 V 112 M 268 128 V 144" fill="none" stroke="#78350f" stroke-width="1.3"/>
    ${heir ? `<path d="M 218 180 V 192 H 390" fill="none" stroke="#8a7c68" stroke-width="1.1" stroke-dasharray="3 2"/>` : ''}
    <!-- Gen 1: Grandparents -->
    ${nodeBox(12, 12, 112, 36, patGF, 'Paternal Grandsire')}
    ${nodeBox(140, 12, 112, 36, patGM, 'Paternal Granddam')}
    ${nodeBox(284, 12, 112, 36, matGF, 'Maternal Grandsire')}
    ${nodeBox(412, 12, 112, 36, matGM, 'Maternal Granddam')}
    <!-- Gen 2: Parents -->
    ${nodeBox(64, 76, 136, 36, father, 'Sire Unknown')}
    ${nodeBox(336, 76, 136, 36, mother, 'Dam Unknown')}
    <!-- Gen 3: Subject & Consort / Heir -->
    ${nodeBox(142, 144, 152, 36, subject, subject.name, true)}
    ${spouse ? nodeBox(314, 144, 144, 36, spouse, spouse.name) : ''}
    ${heir ? `<text x="275" y="204" font-family="Georgia, serif" font-size="9.5" fill="#44403c">Designated Heir: ${escapeXml(heir.name)} (${escapeXml(heir.role)})</text>` : ''}
  </svg>`;

  return {
    type: 'pedigree',
    targetId,
    caption: caption || `Ancestral Pedigree of ${subject.name} (House ${subject.houseName})`,
    svg,
  };
}

export function resolveCompendiumPlate(
  world: WorldState,
  plate: CompendiumPlate
): RenderedCompendiumPlate | null {
  switch (plate.type) {
    case 'region_map':
      return renderRealmAtlasPlatePng(world, plate.targetId, plate.caption);
    case 'city_plan':
      return renderCityPlanPlatePng(world, plate.targetId, plate.caption);
    case 'heraldry':
      return renderHeraldryPlateSvg(world, plate.targetId, plate.caption);
    case 'pedigree':
      return renderPedigreePlateSvg(world, plate.targetId, plate.caption);
    default:
      return null;
  }
}
