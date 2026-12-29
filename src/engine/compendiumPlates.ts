import type { Burg, Character, CoatOfArmsData, Culture, HistoricalEvent, Realm, Religion, WarChronicleData, WorldState } from '../types/world';
import type { CompendiumPlate } from '../types/compendium';
import { renderAtlasMap } from './atlasMapRenderer';
import { generateCityBlueprint } from './cityMapGenerator';
import { renderCityBlueprint } from './cityMapRenderer';
import type { HeraldicRankTier } from './heraldry';
import { getCompendiumEmblemPath } from '../assets/compendiumIcons';
import { mapTitleTierToRankTier, resolveAchievementResult, resolveHeraldryResult, resolveTitleTier } from '../utils/heraldryBridge';
import { renderContinentalAtlasPlateSvg } from './continentalAtlasSvg';
import { formatHouseLabel } from './namingEngine';
import { getChronicleFromLedger } from './canonicalLedgerEngine';
import { computeRealmFinancialStatements } from './realmAccountingEngine';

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
const MAX_PLATE_CACHE = 240;

interface PlateWorldIndex {
  charById: Map<string, Character>;
  realmById: Map<string, Realm>;
  burgById: Map<string, Burg>;
  countyById: Map<string, WorldState['counties'][number]>;
  childrenByParentId: Map<string, Character[]>;
  totalLandCells: number;
  cultureCells: Map<string, number>;
  religionCells: Map<string, number>;
}

const PLATE_WORLD_INDEX = new WeakMap<WorldState, PlateWorldIndex>();

function getPlateWorldIndex(world: WorldState): PlateWorldIndex {
  const existing = PLATE_WORLD_INDEX.get(world);
  if (existing) return existing;

  const charById = new Map<string, Character>();
  const childrenByParentId = new Map<string, Character[]>();
  for (const ch of world.characters || []) {
    charById.set(ch.id, ch);
    if (ch.knownFatherId && ch.knownFatherId !== ch.id) {
      let arr = childrenByParentId.get(ch.knownFatherId);
      if (!arr) { arr = []; childrenByParentId.set(ch.knownFatherId, arr); }
      arr.push(ch);
    }
    if (ch.motherId && ch.motherId !== ch.id && ch.motherId !== ch.knownFatherId) {
      let arr = childrenByParentId.get(ch.motherId);
      if (!arr) { arr = []; childrenByParentId.set(ch.motherId, arr); }
      arr.push(ch);
    }
  }
  const realmById = new Map((world.realms || []).map((r) => [r.id, r]));
  const burgById = new Map((world.burgs || []).map((b) => [b.id, b]));
  const countyById = new Map((world.counties || []).map((c) => [c.id, c]));

  let totalLandCells = 0;
  const cultureCells = new Map<string, number>();
  const religionCells = new Map<string, number>();
  for (const cell of world.cells || []) {
    if (cell.isOcean) continue;
    totalLandCells++;
    if (cell.cultureId) cultureCells.set(cell.cultureId, (cultureCells.get(cell.cultureId) || 0) + 1);
    if (cell.religionId) religionCells.set(cell.religionId, (religionCells.get(cell.religionId) || 0) + 1);
  }

  const idx: PlateWorldIndex = {
    charById,
    realmById,
    burgById,
    countyById,
    childrenByParentId,
    totalLandCells: Math.max(1, totalLandCells),
    cultureCells,
    religionCells,
  };
  PLATE_WORLD_INDEX.set(world, idx);
  return idx;
}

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

function wrapSvgTextLines(raw: string, maxCharsPerLine: number, maxLines: number): string[] {
  const clean = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [''];
  if (clean.length <= maxCharsPerLine || maxLines <= 1) {
    if (clean.length <= maxCharsPerLine) return [clean];
    const cut = clean.slice(0, Math.max(1, maxCharsPerLine - 1));
    const sp = cut.lastIndexOf(' ');
    return [`${(sp > maxCharsPerLine * 0.4 ? cut.slice(0, sp) : cut).trimEnd()}…`];
  }
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const test = current ? `${current} ${word}` : word;
    if (test.length <= maxCharsPerLine) {
      current = test;
    } else {
      if (current) {
        lines.push(current);
        current = word;
      } else {
        lines.push(word);
        current = '';
      }
      if (lines.length === maxLines - 1) {
        const rest = [current, ...words.slice(i + 1)].filter(Boolean).join(' ');
        if (rest.length <= maxCharsPerLine) {
          lines.push(rest);
        } else {
          const cut = rest.slice(0, Math.max(1, maxCharsPerLine - 1));
          const sp = cut.lastIndexOf(' ');
          lines.push(`${(sp > maxCharsPerLine * 0.4 ? cut.slice(0, sp) : cut).trimEnd()}…`);
        }
        return lines;
      }
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, maxLines);
}

function fitSvgFontSize(
  text: string,
  maxWidthPx: number,
  baseFontSize: number,
  minFontSize = 6.6,
  avgCharFactor = 0.54
): number {
  const len = Math.max(1, String(text || '').length);
  const estWidth = len * baseFontSize * avgCharFactor;
  if (estWidth <= maxWidthPx) return baseFontSize;
  return Math.max(minFontSize, Number((maxWidthPx / (len * avgCharFactor)).toFixed(1)));
}

function renderSvgWrappedText(opts: {
  x: number;
  y: number;
  text: string;
  maxCharsPerLine: number;
  maxLines: number;
  lineHeight: number;
  fontFamily: string;
  fontSize: number;
  minFontSize?: number;
  maxWidthPx?: number;
  fontWeight?: string | number;
  fontStyle?: string;
  fill: string;
  textAnchor?: 'start' | 'middle' | 'end';
}): string {
  const lines = wrapSvgTextLines(opts.text, opts.maxCharsPerLine, opts.maxLines);
  const longest = lines.reduce((m, l) => Math.max(m, l.length), 1);
  const fontSize = opts.maxWidthPx
    ? fitSvgFontSize(
        'x'.repeat(longest),
        opts.maxWidthPx,
        opts.fontSize,
        opts.minFontSize ?? Math.max(6.4, opts.fontSize - 2.4)
      )
    : opts.fontSize;
  const anchorAttr = opts.textAnchor ? ` text-anchor="${opts.textAnchor}"` : '';
  const weightAttr = opts.fontWeight !== undefined ? ` font-weight="${opts.fontWeight}"` : '';
  const styleAttr = opts.fontStyle ? ` font-style="${opts.fontStyle}"` : '';
  if (lines.length <= 1) {
    return `<text x="${opts.x}" y="${opts.y}"${anchorAttr} font-family="${opts.fontFamily}" font-size="${fontSize}"${weightAttr}${styleAttr} fill="${opts.fill}">${escapeXml(lines[0] || '')}</text>`;
  }
  const tspans = lines
    .map((line, i) => `<tspan x="${opts.x}" dy="${i === 0 ? 0 : opts.lineHeight}">${escapeXml(line)}</tspan>`)
    .join('');
  return `<text x="${opts.x}" y="${opts.y}"${anchorAttr} font-family="${opts.fontFamily}" font-size="${fontSize}"${weightAttr}${styleAttr} fill="${opts.fill}">${tspans}</text>`;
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
  const idx = getPlateWorldIndex(world);
  const bare = targetId.replace(/^lore_/, '');
  const realm = idx.realmById.get(targetId) || idx.realmById.get(bare);
  const burg = idx.burgById.get(targetId) || idx.burgById.get(bare);
  const county = idx.countyById.get(targetId) || idx.countyById.get(bare);
  const char = idx.charById.get(targetId) || idx.charById.get(bare);

  let coa: CoatOfArmsData | undefined;
  let label = caption || 'Heraldic Achievement';
  let seed = targetId;
  let rankTier: HeraldicRankTier = 'king';
  let motto = '';

  if (realm) {
    coa = realm.heraldry || realm.coatOfArms;
    label = caption || `Royal Achievement of ${realm.name}`;
    seed = `${realm.id}_${realm.name}`;
    const ruler = realm.rulerId ? idx.charById.get(realm.rulerId) : undefined;
    rankTier = ruler
      ? mapTitleTierToRankTier(resolveTitleTier(ruler))
      : /empire/i.test(realm.government || realm.name)
      ? 'emperor'
      : 'king';
    motto = realm.name;
  } else if (char) {
    const houseLbl = formatHouseLabel(char.houseName) || char.name;
    coa = char.coatOfArms;
    label = caption || `Arms of ${houseLbl}`;
    seed = `${char.id}_${char.houseName}`;
    rankTier = mapTitleTierToRankTier(resolveTitleTier(char));
    motto = houseLbl;
  } else if (burg) {
    const parentRealm = idx.realmById.get(burg.stateId);
    coa = burg.coatOfArms || parentRealm?.heraldry;
    label = caption || `Civic Seal of ${burg.name}`;
    seed = `${burg.id}_${burg.name}`;
    rankTier = 'mayor';
    motto = burg.name;
  } else if (county) {
    coa = county.coatOfArms;
    label = caption || `Arms of ${county.name}`;
    seed = `${county.id}_${county.name}`;
    rankTier = county.tier === 'Duchy' ? 'duke' : 'count';
    motto = county.name;
  }

  if (char && !char.coatOfArms && !char.hasPersonalBanner) {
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

  const res = resolveAchievementResult(coa, seed, {
    width: 186,
    height: 200,
    rankTier,
    motto,
    showMotto: Boolean(motto),
    showSupporters: true,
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
  const idx = getPlateWorldIndex(world);
  const bare = targetId.replace(/^lore_/, '');
  const charById = idx.charById;
  let subject = charById.get(targetId) || charById.get(bare);
  if (!subject) {
    const realm = idx.realmById.get(targetId) || idx.realmById.get(bare);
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

  const children = (idx.childrenByParentId.get(subject.id) || []).slice(0, 4);

  const fmtYears = (c?: Character) => {
    if (!c) return '';
    const capYear = world.currentYear || 1042;
    const rawBirth = c.birthYear ?? capYear - (c.age || 30);
    const b = Math.min(capYear, rawBirth);
    if (c.isAlive === false) {
      const rawDeath = c.deathYear ?? b + (c.age || 0);
      const d = Math.max(b, Math.min(capYear, rawDeath));
      return `${b}–${d}`;
    }
    return `b. ${b}`;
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
    const fill = highlight ? '#f4ebd4' : c?.isAlive === false ? '#efebe1' : '#fbf9f5';
    const stroke = highlight ? '#78350f' : '#a89f91';
    const sw = highlight ? '1.6' : '1';
    const statusDot = c
      ? `<circle cx="${x + w - 8}" cy="${y + 8}" r="2.8" fill="${c.isAlive === false ? '#78716c' : '#15803d'}"/>`
      : '';
    const maxNameChars = Math.max(18, Math.floor((w - 14) / 4.3));
    const maxSubChars = Math.max(22, Math.floor((w - 12) / 3.9));
    return `
      <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" />
      ${statusDot}
      ${renderSvgWrappedText({
        x: x + w / 2,
        y: y + 15,
        text: name,
        maxCharsPerLine: maxNameChars,
        maxLines: 1,
        lineHeight: 10,
        fontFamily: 'Georgia, serif',
        fontSize: 9.8,
        minFontSize: 6.8,
        maxWidthPx: w - 16,
        fontWeight: highlight ? '700' : '600',
        fill: '#1c1917',
        textAnchor: 'middle',
      })}
      ${renderSvgWrappedText({
        x: x + w / 2,
        y: y + 27,
        text: sub,
        maxCharsPerLine: maxSubChars,
        maxLines: 1,
        lineHeight: 9,
        fontFamily: 'sans-serif',
        fontSize: 8.0,
        minFontSize: 6.2,
        maxWidthPx: w - 12,
        fill: '#57534e',
        textAnchor: 'middle',
      })}
    `;
  };

  const issueCards = children.map((child, idx) => {
    const gap = 8;
    const cw = children.length <= 2 ? 170 : children.length === 3 ? 156 : 128;
    const totalW = children.length * cw + (children.length - 1) * gap;
    const startX = Math.round((560 - totalW) / 2);
    const cx = startX + idx * (cw + gap);
    const isHeir = heir?.id === child.id;
    return (
      `<path d="M 218 180 V 192 H ${cx + cw / 2} V 202" fill="none" stroke="${isHeir ? '#78350f' : '#8a7c68'}" stroke-width="${isHeir ? '1.4' : '1'}"/>` +
      nodeBox(cx, 202, cw, 36, child, child.name, isHeir)
    );
  }).join('');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 248" width="560" height="248" role="img" aria-label="Dynastic Pedigree of ${escapeXml(subject.name)}">
    <rect x="1" y="1" width="558" height="246" rx="4" fill="#f7f4ee" stroke="#c7bfb0" stroke-width="1"/>
    <!-- Connector Lines -->
    <path d="M 68 48 V 62 H 196 V 48 M 132 62 V 76" fill="none" stroke="#8a7c68" stroke-width="1.1"/>
    <path d="M 340 48 V 62 H 468 V 48 M 404 62 V 76" fill="none" stroke="#8a7c68" stroke-width="1.1"/>
    <path d="M 132 112 V 128 H 404 V 112 M 268 128 V 144" fill="none" stroke="#78350f" stroke-width="1.3"/>
    ${spouse ? `<path d="M 294 162 H 314" fill="none" stroke="#78350f" stroke-width="1.3" stroke-dasharray="3 2"/>` : ''}
    <!-- Gen 1: Grandparents -->
    ${nodeBox(12, 12, 112, 36, patGF, 'Paternal Grandsire')}
    ${nodeBox(140, 12, 112, 36, patGM, 'Paternal Granddam')}
    ${nodeBox(284, 12, 112, 36, matGF, 'Maternal Grandsire')}
    ${nodeBox(412, 12, 112, 36, matGM, 'Maternal Granddam')}
    <!-- Gen 2: Parents -->
    ${nodeBox(64, 76, 136, 36, father, 'Sire Unknown')}
    ${nodeBox(336, 76, 136, 36, mother, 'Dam Unknown')}
    <!-- Gen 3: Subject & Consort -->
    ${nodeBox(142, 144, 152, 36, subject, subject.name, true)}
    ${spouse ? nodeBox(314, 144, 144, 36, spouse, spouse.name) : ''}
    <!-- Gen 4: Issue / Heir -->
    ${
      children.length > 0
        ? issueCards
        : heir
        ? `<path d="M 218 180 V 196 H 264" fill="none" stroke="#8a7c68" stroke-width="1.1" stroke-dasharray="3 2"/>` +
          nodeBox(200, 198, 160, 34, heir, heir.name, true)
        : `<text x="280" y="218" text-anchor="middle" font-family="Georgia, serif" font-size="9.5" font-style="italic" fill="#78716c">No direct issue recorded in this line</text>`
    }
  </svg>`;

  return {
    type: 'pedigree',
    targetId,
    caption: caption || `Ancestral Pedigree of ${subject.name}${subject.houseName ? ` (${formatHouseLabel(subject.houseName)})` : ''}`,
    svg,
  };
}

function chooseCultureEmblemKey(cu: Culture): string {
  const hay = `${cu.ethos} ${cu.heritage} ${cu.martialTradition || ''} ${cu.architectureStyle || ''}`.toLowerCase();
  if (/sea|maritime|sail|port|ship|coast/.test(hay)) return 'caravel';
  if (/war|martial|sword|horse|knight|valor|bellicose/.test(hay)) return 'crossed-swords';
  if (/trade|merchant|guild|coin|artisan|craft/.test(hay)) return 'coins';
  if (/scholar|arcane|lore|book|philosoph/.test(hay)) return 'book';
  if (/forest|wood|oak|ranger|sylvan|pastoral/.test(hay)) return 'oak-tree';
  if (/agrarian|harvest|wheat|fertile/.test(hay)) return 'wheat';
  if (/stone|mountain|citadel|fort/.test(hay)) return 'castle';
  if (/sun|solar|radiant/.test(hay)) return 'sun';
  return 'laurel-crown';
}

function chooseReligionEmblemKey(rel: Religion): string {
  const hay = `${rel.doctrine} ${rel.deity} ${rel.theologyFamily || ''} ${rel.sanctuaryNoun || ''}`.toLowerCase();
  if (/sun|solar|dawn|light|radiant/.test(hay)) return 'sun';
  if (/moon|lunar|night|shadow|star/.test(hay)) return 'moon';
  if (/sea|ocean|tide|tempest|storm/.test(hay)) return 'waves';
  if (/fire|flame|ember|forge|hearth/.test(hay)) return 'flame';
  if (/forest|grove|earth|oak|nature|verdant/.test(hay)) return 'oak-tree';
  if (/sword|war|crusade|justice|marshal/.test(hay)) return 'shield';
  if (/death|ancestor|crypt|skull/.test(hay)) return 'skull';
  if (/temple|basilica|dome/.test(hay)) return 'temple';
  if (/cathedral|abbey|church/.test(hay)) return 'church';
  if (/triad|trinity|three|knot/.test(hay)) return 'triquetra';
  return 'church';
}

export function renderCultureCrestPlateSvg(
  world: WorldState,
  targetId: string,
  caption?: string
): RenderedCompendiumPlate | null {
  const cleanId = targetId.replace(/^(culture:|religion:|lore_)/, '');
  const isReligionHint = targetId.startsWith('religion:');
  const culture = !isReligionHint
    ? (world.cultures || []).find((c) => c.id === cleanId || c.id === targetId || `culture_${c.id}` === targetId)
    : undefined;
  const religion = !culture
    ? (world.religions || []).find((r) => r.id === cleanId || r.id === targetId || `religion_${r.id}` === targetId)
    : undefined;

  if (!culture && !religion) return null;

  const idx = getPlateWorldIndex(world);
  const totalBurgs = Math.max(1, (world.burgs || []).length);
  const totalCells = idx.totalLandCells;

  if (culture) {
    const cu = culture;
    const burgsCount = (world.burgs || []).filter((b) => b.cultureId === cu.id || b.culture === cu.name).length;
    const realmsCount = (world.realms || []).filter((r) => r.cultureId === cu.id || r.culture === cu.name).length;
    const cellsCount = idx.cultureCells.get(cu.id) || 0;
    const sharePct = Math.round(((cellsCount > 0 ? cellsCount / totalCells : burgsCount / totalBurgs) || 0) * 100);
    const accent = cu.color || '#78350f';
    const emblemPath = getCompendiumEmblemPath(chooseCultureEmblemKey(cu));
    const customs = (cu.customs || []).slice(0, 3);

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 212" width="560" height="212" role="img" aria-label="Cultural Emblem of ${escapeXml(cu.name)}">
      <rect x="1" y="1" width="558" height="210" rx="4" fill="#fbf9f5" stroke="#c7bfb0" stroke-width="1"/>
      <rect x="7" y="7" width="546" height="198" rx="2" fill="none" stroke="${escapeXml(accent)}" stroke-opacity="0.35" stroke-width="1"/>
      <circle cx="88" cy="105" r="62" fill="${escapeXml(accent)}" fill-opacity="0.14" stroke="${escapeXml(accent)}" stroke-width="2.2"/>
      <circle cx="88" cy="105" r="54" fill="none" stroke="${escapeXml(accent)}" stroke-opacity="0.55" stroke-width="1" stroke-dasharray="3 2"/>
      <path d="${emblemPath}" fill="${escapeXml(accent)}" fill-rule="nonzero" transform="translate(88 105) scale(0.14) translate(-256 -256)"/>
      <text x="174" y="34" font-family="sans-serif" font-size="9" font-weight="700" letter-spacing="1.8" fill="#78350f">ETHNO-LINGUISTIC FOLKWAY · ${escapeXml((cu.linguisticFamily || cu.languageGroup || 'OLD TONGUE').toUpperCase())}</text>
      ${renderSvgWrappedText({
        x: 174,
        y: 56,
        text: cu.name,
        maxCharsPerLine: 36,
        maxLines: 1,
        lineHeight: 20,
        fontFamily: 'Georgia, serif',
        fontSize: 18.5,
        minFontSize: 13,
        maxWidthPx: 356,
        fontWeight: 700,
        fill: '#1c1917',
      })}
      ${renderSvgWrappedText({
        x: 174,
        y: 75,
        text: `${cu.ethos} Ethos · ${cu.heritage}`,
        maxCharsPerLine: 68,
        maxLines: 1,
        lineHeight: 12,
        fontFamily: 'Georgia, serif',
        fontSize: 10.8,
        minFontSize: 8.2,
        maxWidthPx: 356,
        fontStyle: 'italic',
        fill: '#44403c',
      })}
      <line x1="174" y1="86" x2="532" y2="86" stroke="#d6cebe" stroke-width="1"/>
      <text x="174" y="103" font-family="sans-serif" font-size="9.5" font-weight="600" fill="#292524">Known World Footprint: ${sharePct}% of settled lands · ${realmsCount} realms · ${burgsCount} burgs</text>
      <rect x="174" y="111" width="356" height="8" rx="4" fill="#e7dec9"/>
      <rect x="174" y="111" width="${Math.max(10, Math.round(356 * Math.min(1, sharePct / 100)))}" height="8" rx="4" fill="${escapeXml(accent)}"/>
      <text x="174" y="137" font-family="sans-serif" font-size="9" font-weight="700" letter-spacing="1" fill="#57534e">ARCHITECTURE &amp; MARTIAL CUSTOM</text>
      ${renderSvgWrappedText({
        x: 174,
        y: 152,
        text: cu.architectureStyle || cu.folklore || 'Vernacular Timber & Stone',
        maxCharsPerLine: 68,
        maxLines: 2,
        lineHeight: 11.5,
        fontFamily: 'Georgia, serif',
        fontSize: 10,
        minFontSize: 8.2,
        maxWidthPx: 356,
        fill: '#292524',
      })}
      ${renderSvgWrappedText({
        x: 174,
        y: 178,
        text: customs.length ? `Observed Rites: ${customs.join(' · ')}` : cu.martialTradition || 'Militia & Oathbound Retinues',
        maxCharsPerLine: 72,
        maxLines: 2,
        lineHeight: 11,
        fontFamily: 'sans-serif',
        fontSize: 8.8,
        minFontSize: 7.4,
        maxWidthPx: 356,
        fill: '#57534e',
      })}
    </svg>`;

    return {
      type: 'culture_crest',
      targetId,
      caption: caption || `Ethnographic Plate — ${cu.name} Culture (${cu.languageGroup})`,
      svg,
    };
  }

  const rel = religion!;
  const burgsCount = (world.burgs || []).filter((b) => b.religionId === rel.id).length;
  const realmsCount = (world.realms || []).filter((r) => r.religionId === rel.id || r.religion === rel.name).length;
  const cellsCount = idx.religionCells.get(rel.id) || 0;
  const sharePct = Math.round(((cellsCount > 0 ? cellsCount / totalCells : burgsCount / totalBurgs) || 0) * 100);
  const holyId = rel.holySiteBurgId || rel.centerBurgId;
  const holyBurg = holyId ? idx.burgById.get(holyId) : undefined;
  const accent = rel.color || '#9a3412';
  const emblemPath = getCompendiumEmblemPath(chooseReligionEmblemKey(rel));
  const tenets = (rel.tenets || []).slice(0, 3);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 212" width="560" height="212" role="img" aria-label="Sacred Emblem of ${escapeXml(rel.name)}">
    <rect x="1" y="1" width="558" height="210" rx="4" fill="#fbf9f5" stroke="#c7bfb0" stroke-width="1"/>
    <rect x="7" y="7" width="546" height="198" rx="2" fill="none" stroke="${escapeXml(accent)}" stroke-opacity="0.35" stroke-width="1"/>
    <path d="M 88 32 L 146 66 V 142 L 88 176 L 30 142 V 66 Z" fill="${escapeXml(accent)}" fill-opacity="0.13" stroke="${escapeXml(accent)}" stroke-width="2.2"/>
    <path d="${emblemPath}" fill="${escapeXml(accent)}" fill-rule="nonzero" transform="translate(88 104) scale(0.138) translate(-256 -256)"/>
    <text x="174" y="34" font-family="sans-serif" font-size="9" font-weight="700" letter-spacing="1.8" fill="#78350f">ECCLESIASTICAL SEAL · ${escapeXml((rel.theologyFamily || rel.doctrine || 'CANONICAL CREED').toUpperCase())}</text>
    ${renderSvgWrappedText({
      x: 174,
      y: 56,
      text: rel.name,
      maxCharsPerLine: 36,
      maxLines: 1,
      lineHeight: 20,
      fontFamily: 'Georgia, serif',
      fontSize: 18.5,
      minFontSize: 13,
      maxWidthPx: 356,
      fontWeight: 700,
      fill: '#1c1917',
    })}
    ${renderSvgWrappedText({
      x: 174,
      y: 75,
      text: `Deity: ${rel.deity}${holyBurg ? ` · Sacred Seat: ${holyBurg.name}` : ''}`,
      maxCharsPerLine: 68,
      maxLines: 1,
      lineHeight: 12,
      fontFamily: 'Georgia, serif',
      fontSize: 10.8,
      minFontSize: 8.2,
      maxWidthPx: 356,
      fontStyle: 'italic',
      fill: '#44403c',
    })}
    <line x1="174" y1="86" x2="532" y2="86" stroke="#d6cebe" stroke-width="1"/>
    <text x="174" y="103" font-family="sans-serif" font-size="9.5" font-weight="600" fill="#292524">Devotion Footprint: ${sharePct}% of parishes · ${realmsCount} realms · Zealousness ${rel.zealousness ?? 50}%</text>
    <rect x="174" y="111" width="356" height="8" rx="4" fill="#e7dec9"/>
    <rect x="174" y="111" width="${Math.max(10, Math.round(356 * Math.min(1, sharePct / 100)))}" height="8" rx="4" fill="${escapeXml(accent)}"/>
    <text x="174" y="137" font-family="sans-serif" font-size="9" font-weight="700" letter-spacing="1" fill="#57534e">CANON &amp; LITURGICAL OFFICE</text>
    ${renderSvgWrappedText({
      x: 174,
      y: 152,
      text: `${rel.clergyTitle || 'Clerics'} · Text: ${rel.sacredText || 'Oral Liturgies'}`,
      maxCharsPerLine: 68,
      maxLines: 2,
      lineHeight: 11.5,
      fontFamily: 'Georgia, serif',
      fontSize: 10,
      minFontSize: 8.2,
      maxWidthPx: 356,
      fill: '#292524',
    })}
    ${renderSvgWrappedText({
      x: 174,
      y: 178,
      text: tenets.length ? `Core Tenets: ${tenets.join(' · ')}` : rel.doctrine,
      maxCharsPerLine: 72,
      maxLines: 2,
      lineHeight: 11,
      fontFamily: 'sans-serif',
      fontSize: 8.8,
      minFontSize: 7.4,
      maxWidthPx: 356,
      fill: '#57534e',
    })}
  </svg>`;

  return {
    type: 'culture_crest',
    targetId,
    caption: caption || `Ecclesiastical Plate — ${rel.name} (${rel.doctrine})`,
    svg,
  };
}

function eventCategoryEmblem(cat: HistoricalEvent['category']): string {
  switch (cat) {
    case 'War & Conquest':
    case 'Battle':
      return 'crossed-swords';
    case 'Coronation':
      return 'crown';
    case 'Assassination':
    case 'Death':
      return 'skull';
    case 'Religious Schism':
      return 'church';
    case 'Great Cataclysm':
      return 'flame';
    case 'Diplomacy':
      return 'scroll';
    case 'Justice & Trials':
      return 'scales';
    default:
      return 'quill';
  }
}

export function renderTimelinePlateSvg(
  world: WorldState,
  targetId: string,
  caption?: string
): RenderedCompendiumPlate | null {
  const allEvents = (world.history || []).slice().sort((a, b) => a.year - b.year);
  if (allEvents.length === 0) return null;

  let chosen: HistoricalEvent[] = [];
  let title = caption || 'Chronological Ribbon of the Known World';

  const eraMatch = targetId.match(/^era_(\d+)$/);
  if (eraMatch) {
    const idx = Number(eraMatch[1]);
    const sorted = allEvents.filter((e) => e.category !== 'Death' || e.warRecord || /heir|monarch|king|emperor/i.test(e.description));
    const bucketSize = Math.max(4, Math.ceil(sorted.length / Math.max(1, Math.min(4, Math.ceil(sorted.length / 8)))));
    chosen = sorted.slice(idx * bucketSize, (idx + 1) * bucketSize);
    title = caption || `Chronicle Timeline — Epoch ${idx + 1}`;
  } else if (targetId.startsWith('realm:')) {
    const rid = targetId.slice(6);
    chosen = allEvents.filter((e) => e.realmId === rid);
    const r = (world.realms || []).find((rm) => rm.id === rid);
    if (r) title = caption || `Annals of ${r.name}`;
  } else {
    chosen = allEvents.filter((e) => e.warRecord || e.category === 'Coronation' || e.category === 'Great Cataclysm' || e.category === 'Religious Schism' || e.category === 'Assassination');
  }

  if (chosen.length === 0) chosen = allEvents;
  // Pick up to 6 evenly spaced milestone events
  const milestones: HistoricalEvent[] = [];
  const maxNodes = 6;
  if (chosen.length <= maxNodes) {
    milestones.push(...chosen);
  } else {
    for (let i = 0; i < maxNodes; i++) {
      const idx = Math.round((i / (maxNodes - 1)) * (chosen.length - 1));
      if (!milestones.includes(chosen[idx])) milestones.push(chosen[idx]);
    }
  }

  const startY = milestones[0].year;
  const endY = milestones[milestones.length - 1].year;
  const yAxis = 116;
  const xStart = 80;
  const xEnd = 480;

  const nodesSvg = milestones.map((ev, i) => {
    const cx = milestones.length === 1 ? 280 : Math.round(xStart + (i / (milestones.length - 1)) * (xEnd - xStart));
    const above = i % 2 === 0;
    const cardW = 136;
    const cardH = 68;
    const cardX = Math.max(10, Math.min(550 - cardW, cx - cardW / 2));
    const textCx = Math.round(cardX + cardW / 2);
    const cardY = above ? 24 : 138;
    const stemY1 = above ? yAxis - 10 : yAxis + 10;
    const stemY2 = above ? cardY + cardH : cardY;
    const emblem = getCompendiumEmblemPath(eventCategoryEmblem(ev.category));
    const accent =
      ev.category === 'War & Conquest' || ev.category === 'Battle' || ev.category === 'Assassination'
        ? '#991b1b'
        : ev.category === 'Coronation'
        ? '#92400e'
        : '#3f2e1e';

    return `
      <line x1="${cx}" y1="${stemY1}" x2="${cx}" y2="${stemY2}" stroke="#8a7c68" stroke-width="1.2"/>
      <circle cx="${cx}" cy="${yAxis}" r="10" fill="#fbf9f5" stroke="${accent}" stroke-width="1.8"/>
      <path d="${emblem}" fill="${accent}" fill-rule="nonzero" transform="translate(${cx} ${yAxis}) scale(0.022) translate(-256 -256)"/>
      <rect x="${cardX}" y="${cardY}" width="${cardW}" height="${cardH}" rx="3" fill="#fbf9f5" stroke="#c7bfb0" stroke-width="1"/>
      <text x="${textCx}" y="${cardY + 12}" text-anchor="middle" font-family="sans-serif" font-size="8.0" font-weight="700" fill="${accent}">YR ${ev.year}</text>
      ${renderSvgWrappedText({
        x: textCx,
        y: cardY + 23,
        text: ev.title,
        maxCharsPerLine: 24,
        maxLines: 3,
        lineHeight: 8.8,
        fontFamily: 'Georgia, serif',
        fontSize: 7.9,
        minFontSize: 6.2,
        maxWidthPx: cardW - 10,
        fontWeight: 600,
        fill: '#1c1917',
        textAnchor: 'middle',
      })}
      ${renderSvgWrappedText({
        x: textCx,
        y: cardY + 59,
        text: ev.category,
        maxCharsPerLine: 24,
        maxLines: 1,
        lineHeight: 8,
        fontFamily: 'sans-serif',
        fontSize: 7.0,
        minFontSize: 6.0,
        maxWidthPx: cardW - 10,
        fill: '#57534e',
        textAnchor: 'middle',
      })}
    `;
  }).join('');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 224" width="560" height="224" role="img" aria-label="${escapeXml(title)}">
    <rect x="1" y="1" width="558" height="222" rx="4" fill="#f7f4ee" stroke="#c7bfb0" stroke-width="1"/>
    <text x="16" y="18" font-family="sans-serif" font-size="8.8" font-weight="700" letter-spacing="1.6" fill="#78350f">${escapeXml(title.toUpperCase())} · YEARS ${startY}–${endY}</text>
    <line x1="34" y1="${yAxis}" x2="526" y2="${yAxis}" stroke="#78350f" stroke-width="2.5" stroke-linecap="round"/>
    <path d="M 30 ${yAxis - 4} L 22 ${yAxis} L 30 ${yAxis + 4} Z M 530 ${yAxis - 4} L 538 ${yAxis} L 530 ${yAxis + 4} Z" fill="#78350f"/>
    ${nodesSvg}
  </svg>`;

  return {
    type: 'timeline',
    targetId,
    caption: title,
    svg,
  };
}

export function renderEconomyChartPlateSvg(
  world: WorldState,
  targetId: string,
  caption?: string
): RenderedCompendiumPlate | null {
  const bare = targetId.replace(/^(realm:|burg:|lore_)/, '');
  const realm = (world.realms || []).find((r) => r.id === bare || r.id === targetId);
  const burg = !realm ? (world.burgs || []).find((b) => b.id === bare || b.id === targetId) : undefined;
  const coinsEmblem = getCompendiumEmblemPath('coins');

  if (realm) {
    const history = (realm.budget?.periodHistory || []).slice(-20);
    const rpt = realm.budget?.lastReport;
    const stmt = computeRealmFinancialStatements(realm.id, world);
    const rev = stmt?.totalRevenue ?? (rpt ? rpt.domainTax + rpt.vassalTax + rpt.customsTariffs + rpt.mintingIncome + (rpt.scutageAndAidsIncome || 0) : 0);
    const exp = stmt ? stmt.totalRevenue - stmt.netIncome : (rpt ? rpt.armyMaintenance + rpt.civilListStipend + rpt.buildingSubsidies + rpt.loanInterest + (rpt.castleAndGarrisonUpkeep || 0) : 0);
    const net = stmt?.netIncome ?? (rpt ? rpt.netBalance : rev - exp);
    const treasury = Math.round(realm.treasury || 0);
    const debt = Math.round(stmt?.totalLiabilities ?? (realm.budget?.domesticDebtOwed || 0));

    let chartInner = '';
    if (history.length >= 2) {
      const vals = history.map((h) => h.closingCrownCash);
      const minV = Math.min(...vals, 0);
      const maxV = Math.max(...vals, 10);
      const span = Math.max(1, maxV - minV);
      const plotX = 36;
      const plotY = 66;
      const plotW = 496;
      const plotH = 88;
      const pts = vals.map((v, i) => {
        const px = plotX + (i / (vals.length - 1)) * plotW;
        const py = plotY + plotH - ((v - minV) / span) * plotH;
        return `${px.toFixed(1)},${py.toFixed(1)}`;
      }).join(' ');
      const areaPts = `${plotX},${plotY + plotH} ${pts} ${plotX + plotW},${plotY + plotH}`;
      const barW = Math.max(6, Math.floor(plotW / history.length) - 4);
      const netMax = Math.max(10, ...history.map((h) => Math.abs(h.netIncome)));
      const bars = history.map((h, i) => {
        const bx = plotX + (i / Math.max(1, history.length - 1)) * (plotW - barW);
        const bh = Math.max(2, Math.round((Math.abs(h.netIncome) / netMax) * 24));
        const by = h.netIncome >= 0 ? plotY + plotH - bh : plotY + plotH;
        return `<rect x="${bx.toFixed(1)}" y="${by}" width="${barW}" height="${bh}" fill="${h.netIncome >= 0 ? '#15803d' : '#991b1b'}" opacity="0.45"/>`;
      }).join('');
      chartInner = `
        <line x1="${plotX}" y1="${plotY + plotH}" x2="${plotX + plotW}" y2="${plotY + plotH}" stroke="#c7bfb0" stroke-width="1"/>
        ${bars}
        <polygon points="${areaPts}" fill="#b45309" fill-opacity="0.14"/>
        <polyline points="${pts}" fill="none" stroke="#78350f" stroke-width="2" stroke-linejoin="round"/>
        <text x="${plotX}" y="${plotY - 4}" font-family="sans-serif" font-size="8.5" fill="#57534e">Crown Treasury Curve (${history[0].year}–${history[history.length - 1].year}, max ${Math.round(maxV)}g)</text>
      `;
    } else {
      const items = [
        { label: 'Domain Tax', val: rpt?.domainTax || 0, color: '#15803d' },
        { label: 'Vassal & Aids', val: (rpt?.vassalTax || 0) + (rpt?.scutageAndAidsIncome || 0), color: '#0f766e' },
        { label: 'Tariffs & Mint', val: (rpt?.customsTariffs || 0) + (rpt?.mintingIncome || 0), color: '#b45309' },
        { label: 'Military Upkeep', val: (rpt?.armyMaintenance || 0) + (rpt?.castleAndGarrisonUpkeep || 0), color: '#991b1b' },
        { label: 'Civil & Debt', val: (rpt?.civilListStipend || 0) + (rpt?.loanInterest || 0) + (rpt?.buildingSubsidies || 0), color: '#78350f' },
      ];
      const maxBar = Math.max(10, ...items.map((x) => Math.abs(x.val)));
      chartInner = items.map((it, idx) => {
        const y = 66 + idx * 21;
        const w = Math.max(4, Math.round((Math.abs(it.val) / maxBar) * 320));
        return `
          <text x="26" y="${y + 11}" font-family="sans-serif" font-size="9" fill="#292524">${escapeXml(it.label)}</text>
          <rect x="148" y="${y + 2}" width="${w}" height="12" rx="2" fill="${it.color}" opacity="0.82"/>
          <text x="${154 + w}" y="${y + 11}" font-family="sans-serif" font-size="9" font-weight="600" fill="#1c1917">${Math.round(it.val)}g</text>
        `;
      }).join('');
    }

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 198" width="560" height="198" role="img" aria-label="Fiscal Ledger Chart of ${escapeXml(realm.name)}">
      <rect x="1" y="1" width="558" height="196" rx="4" fill="#fbf9f5" stroke="#c7bfb0" stroke-width="1"/>
      <path d="${coinsEmblem}" fill="#78350f" fill-rule="nonzero" transform="translate(26 26) scale(0.048) translate(-256 -256)"/>
      <text x="46" y="25" font-family="sans-serif" font-size="9" font-weight="700" letter-spacing="1.4" fill="#78350f">EXCHEQUER FISCAL PLATE · ${escapeXml(realm.name.toUpperCase())}</text>
      <text x="46" y="40" font-family="Georgia, serif" font-size="11.5" font-weight="600" fill="#1c1917">Treasury: ${treasury}g · Monthly Net: ${net >= 0 ? '+' : ''}${Math.round(net)}g · Debt: ${debt}g</text>
      <line x1="16" y1="50" x2="544" y2="50" stroke="#e7dec9" stroke-width="1"/>
      ${chartInner}
      <text x="26" y="182" font-family="sans-serif" font-size="8.5" fill="#57534e">Tax Policy: ${escapeXml(realm.budget?.taxPolicy || 'Normal')} · Readiness: ${Math.round((realm.budget?.armyMaintenanceRate ?? 1) * 100)}% · Revenue ${Math.round(rev)}g vs Expense ${Math.round(exp)}g</text>
    </svg>`;

    return {
      type: 'economy_chart',
      targetId,
      caption: caption || `Crown Exchequer & Fiscal Ledger of ${realm.name}`,
      svg,
    };
  }

  if (burg) {
    const bm = world.economy?.burgMarkets?.[burg.id] || world.burgMarkets?.[burg.id];
    const commodities = bm ? Object.values(bm.markets || {}) : [];
    const ranked = commodities
      .map((m) => ({ name: m.commodity, delta: (m.monthlyProduction || 0) - (m.monthlyConsumption || 0), price: m.currentPrice }))
      .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
      .slice(0, 6);
    const maxDelta = Math.max(5, ...ranked.map((r) => Math.abs(r.delta)));

    const barsSvg = ranked.length > 0
      ? ranked.map((r, idx) => {
          const y = 62 + idx * 20;
          const mid = 290;
          const bw = Math.max(4, Math.round((Math.abs(r.delta) / maxDelta) * 185));
          const x = r.delta >= 0 ? mid : mid - bw;
          return `
            <text x="22" y="${y + 11}" font-family="sans-serif" font-size="9" fill="#292524">${escapeXml(r.name)}</text>
            <rect x="${x}" y="${y + 2}" width="${bw}" height="11" rx="2" fill="${r.delta >= 0 ? '#15803d' : '#991b1b'}" opacity="0.78"/>
            <text x="${r.delta >= 0 ? mid + bw + 6 : mid + 6}" y="${y + 11}" font-family="sans-serif" font-size="8.5" fill="#44403c">${r.delta >= 0 ? '+' : ''}${r.delta.toFixed(1)}/mo (${r.price.toFixed(1)}g)</text>
          `;
        }).join('')
      : `<text x="280" y="118" text-anchor="middle" font-family="Georgia, serif" font-size="11" font-style="italic" fill="#78716c">Primary Export: ${escapeXml(burg.tradeGood || 'Regional Wares')} · Municipal Vault: ${Math.round(burg.treasury || 0)}g</text>`;

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 198" width="560" height="198" role="img" aria-label="Municipal Commodity Ledger of ${escapeXml(burg.name)}">
      <rect x="1" y="1" width="558" height="196" rx="4" fill="#fbf9f5" stroke="#c7bfb0" stroke-width="1"/>
      <path d="${coinsEmblem}" fill="#78350f" transform="translate(26 26) scale(0.048) translate(-256 -256)"/>
      <text x="46" y="25" font-family="sans-serif" font-size="9" font-weight="700" letter-spacing="1.4" fill="#78350f">MUNICIPAL MARKET LEDGER · ${escapeXml(burg.name.toUpperCase())}</text>
      <text x="46" y="40" font-family="Georgia, serif" font-size="11.2" font-weight="600" fill="#1c1917">Pop ${burg.population.toLocaleString()} · Vault ${Math.round(burg.treasury || 0)}g · SoL ${(burg.standardOfLiving ?? 1).toFixed(2)} · Food ${burg.foodSecurity || 'SECURE'}</text>
      <line x1="16" y1="50" x2="544" y2="50" stroke="#e7dec9" stroke-width="1"/>
      ${ranked.length > 0 ? `<line x1="290" y1="56" x2="290" y2="178" stroke="#a89f91" stroke-width="1" stroke-dasharray="2 2"/>` : ''}
      ${barsSvg}
    </svg>`;

    return {
      type: 'economy_chart',
      targetId,
      caption: caption || `Commodity Balance & Market Ledger of ${burg.name}`,
      svg,
    };
  }

  // World macro comparison across top 6 realms
  const topRealms = (world.realms || [])
    .slice()
    .sort((a, b) => (b.treasury || 0) - (a.treasury || 0))
    .slice(0, 6);
  if (topRealms.length === 0) return null;
  const maxTreas = Math.max(50, ...topRealms.map((r) => r.treasury || 0));

  const realmBars = topRealms.map((r, idx) => {
    const y = 60 + idx * 21;
    const t = Math.round(r.treasury || 0);
    const w = Math.max(6, Math.round((Math.max(0, t) / maxTreas) * 268));
    const stmt = computeRealmFinancialStatements(r.id, world);
    const net = Math.round(stmt?.netIncome ?? (r.budget?.lastReport?.netBalance || 0));
    const labelFont = fitSvgFontSize(r.name, 146, 9.5, 7.0);
    return `
      <text x="18" y="${y + 11}" font-family="Georgia, serif" font-size="${labelFont}" fill="#1c1917">${escapeXml(r.name)}</text>
      <rect x="174" y="${y + 2}" width="${w}" height="12" rx="2" fill="${escapeXml(r.color || '#78350f')}" opacity="0.82"/>
      <text x="${180 + w}" y="${y + 11}" font-family="sans-serif" font-size="8.8" fill="#44403c">${t}g (${net >= 0 ? '+' : ''}${net}/mo)</text>
    `;
  }).join('');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 198" width="560" height="198" role="img" aria-label="Sovereign Treasuries of the Known World">
    <rect x="1" y="1" width="558" height="196" rx="4" fill="#fbf9f5" stroke="#c7bfb0" stroke-width="1"/>
    <path d="${coinsEmblem}" fill="#78350f" transform="translate(26 26) scale(0.048) translate(-256 -256)"/>
    <text x="46" y="25" font-family="sans-serif" font-size="9" font-weight="700" letter-spacing="1.4" fill="#78350f">CONTINENTAL EXCHEQUER &amp; SOVEREIGN RESERVES</text>
    <text x="46" y="40" font-family="Georgia, serif" font-size="11.2" font-weight="600" fill="#1c1917">Year ${world.currentYear} Comparative Crown Treasuries &amp; Monthly Balances</text>
    <line x1="16" y1="50" x2="544" y2="50" stroke="#e7dec9" stroke-width="1"/>
    ${realmBars}
  </svg>`;

  return {
    type: 'economy_chart',
    targetId,
    caption: caption || `Continental Sovereign Treasuries (Year ${world.currentYear})`,
    svg,
  };
}

export function renderRealmDiplomacyPlateSvg(
  world: WorldState,
  targetId: string,
  caption?: string
): RenderedCompendiumPlate | null {
  const bare = targetId.replace(/^(realm:|lore_)/, '');
  const realms = world.realms || [];
  const centerRealm: Realm | undefined =
    realms.find((r) => r.id === bare || r.id === targetId) || realms[0];
  if (!centerRealm) return null;

  const realmById = new Map(realms.map((r) => [r.id, r]));
  type EdgeItem = { realm: Realm; kind: 'Ally' | 'Trade Pact' | 'Enemy' | 'Embargo' | 'Neighbor'; score: number };
  const edges: EdgeItem[] = [];
  const seen = new Set<string>([centerRealm.id]);

  for (const id of centerRealm.alliedRealmIds || []) {
    const r = realmById.get(id);
    if (r && !seen.has(id)) {
      seen.add(id);
      edges.push({ realm: r, kind: 'Ally', score: centerRealm.diplomaticRelations?.[id] ?? 65 });
    }
  }
  for (const id of centerRealm.enemyRealmIds || []) {
    const r = realmById.get(id);
    if (r && !seen.has(id)) {
      seen.add(id);
      edges.push({ realm: r, kind: 'Enemy', score: centerRealm.diplomaticRelations?.[id] ?? -70 });
    }
  }
  for (const id of centerRealm.tradePactRealmIds || []) {
    const r = realmById.get(id);
    if (r && !seen.has(id)) {
      seen.add(id);
      edges.push({ realm: r, kind: 'Trade Pact', score: centerRealm.diplomaticRelations?.[id] ?? 30 });
    }
  }
  for (const id of centerRealm.embargoedRealmIds || []) {
    const r = realmById.get(id);
    if (r && !seen.has(id)) {
      seen.add(id);
      edges.push({ realm: r, kind: 'Embargo', score: centerRealm.diplomaticRelations?.[id] ?? -35 });
    }
  }
  if (edges.length < 4) {
    for (const r of realms) {
      if (seen.has(r.id)) continue;
      seen.add(r.id);
      edges.push({ realm: r, kind: 'Neighbor', score: centerRealm.diplomaticRelations?.[r.id] ?? 0 });
      if (edges.length >= 6) break;
    }
  }

  const displayed = edges.slice(0, 8);
  const cx = 310;
  const cy = 132;

  const nodesSvg = displayed.map((e, i) => {
    const angle = (i / Math.max(1, displayed.length)) * Math.PI * 2 - Math.PI / 2;
    const rx = cx + Math.cos(angle) * 204;
    const ry = cy + Math.sin(angle) * 86;
    const stroke =
      e.kind === 'Ally'
        ? '#15803d'
        : e.kind === 'Trade Pact'
        ? '#b45309'
        : e.kind === 'Enemy'
        ? '#991b1b'
        : e.kind === 'Embargo'
        ? '#57534e'
        : '#a89f91';
    const dash = e.kind === 'Trade Pact' ? 'stroke-dasharray="5 3"' : e.kind === 'Neighbor' ? 'stroke-dasharray="2 3"' : '';
    const boxW = 178;
    const boxH = 44;
    const wrappedName = wrapSvgTextLines(e.realm.name, 26, 2);
    const nameY = wrappedName.length > 1 ? ry - 7.5 : ry - 2.5;
    const kindY = wrappedName.length > 1 ? ry + 15 : ry + 11;
    return `
      <line x1="${cx}" y1="${cy}" x2="${rx.toFixed(1)}" y2="${ry.toFixed(1)}" stroke="${stroke}" stroke-width="${e.kind === 'Ally' || e.kind === 'Enemy' ? '2' : '1.3'}" ${dash}/>
      <rect x="${(rx - boxW / 2).toFixed(1)}" y="${(ry - boxH / 2).toFixed(1)}" width="${boxW}" height="${boxH}" rx="4" fill="#fbf9f5" stroke="${stroke}" stroke-width="1.5"/>
      ${renderSvgWrappedText({
        x: Number(rx.toFixed(1)),
        y: Number(nameY.toFixed(1)),
        text: e.realm.name,
        maxCharsPerLine: 26,
        maxLines: 2,
        lineHeight: 9.8,
        fontFamily: 'Georgia, serif',
        fontSize: 8.8,
        minFontSize: 6.2,
        maxWidthPx: boxW - 16,
        fontWeight: 700,
        fill: '#1c1917',
        textAnchor: 'middle',
      })}
      <text x="${rx.toFixed(1)}" y="${kindY.toFixed(1)}" text-anchor="middle" font-family="sans-serif" font-size="7.4" fill="${stroke}">${e.kind.toUpperCase()} (${e.score >= 0 ? '+' : ''}${Math.round(e.score)})</text>
    `;
  }).join('');

  const centerLines = wrapSvgTextLines(centerRealm.name, 16, 2);
  const centerY = centerLines.length > 1 ? cy - 8 : cy - 2;
  const govY = centerLines.length > 1 ? cy + 16 : cy + 12;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 620 264" width="620" height="264" role="img" aria-label="Diplomatic Web of ${escapeXml(centerRealm.name)}">
    <rect x="1" y="1" width="618" height="262" rx="4" fill="#f7f4ee" stroke="#c7bfb0" stroke-width="1"/>
    <text x="16" y="18" font-family="sans-serif" font-size="8.6" font-weight="700" letter-spacing="1.4" fill="#78350f">CHANCERY DIPLOMATIC CONSTELLATION · YEAR ${world.currentYear}</text>
    ${nodesSvg}
    <circle cx="${cx}" cy="${cy}" r="53" fill="#fbf9f5" stroke="${escapeXml(centerRealm.color || '#78350f')}" stroke-width="2.5"/>
    ${renderSvgWrappedText({
      x: cx,
      y: centerY,
      text: centerRealm.name,
      maxCharsPerLine: 16,
      maxLines: 2,
      lineHeight: 10.6,
      fontFamily: 'Georgia, serif',
      fontSize: 10.0,
      minFontSize: 6.4,
      maxWidthPx: 92,
      fontWeight: 700,
      fill: '#1c1917',
      textAnchor: 'middle',
    })}
    ${renderSvgWrappedText({
      x: cx,
      y: govY,
      text: centerRealm.government,
      maxCharsPerLine: 18,
      maxLines: 1,
      lineHeight: 9,
      fontFamily: 'sans-serif',
      fontSize: 7.4,
      minFontSize: 5.8,
      maxWidthPx: 88,
      fill: '#78350f',
      textAnchor: 'middle',
    })}
    <text x="${cx}" y="252" text-anchor="middle" font-family="sans-serif" font-size="8" fill="#57534e">Solid Green: Alliance · Dashed Amber: Trade Pact · Crimson: War/Rivalry · Dotted: Border Watch</text>
  </svg>`;

  return {
    type: 'realm_diplomacy',
    targetId,
    caption: caption || `Diplomatic Constellation of ${centerRealm.name}`,
    svg,
  };
}

export function renderBattleDiagramPlateSvg(
  world: WorldState,
  targetId: string,
  caption?: string
): RenderedCompendiumPlate | null {
  const cleanId = targetId.replace(/^war:/, '');
  const chronicleEvents = getChronicleFromLedger(world);
  const searchPool = chronicleEvents.length > 0 ? chronicleEvents : world.history || [];
  let war: WarChronicleData | undefined = searchPool.find(
    (ev) => ev.warRecord && (ev.warRecord.warId === cleanId || ev.id === cleanId)
  )?.warRecord;

  if (!war) {
    // Fallback to bloodiest recorded war in full chronicle ledger
    const wars = searchPool
      .map((ev) => ev.warRecord)
      .filter((w): w is WarChronicleData => Boolean(w))
      .sort((a, b) => (b.totalCasualties || 0) - (a.totalCasualties || 0));
    war = wars[0];
  }
  if (!war) return null;

  const atkRealm = (world.realms || []).find((r) => r.id === war!.attackerRealmId);
  const defRealm = (world.realms || []).find((r) => r.id === war!.defenderRealmId);
  const atkColor = atkRealm?.color || '#991b1b';
  const defColor = defRealm?.color || '#1d4ed8';
  const swordsEmblem = getCompendiumEmblemPath('crossed-swords');
  const shieldEmblem = getCompendiumEmblemPath('shield');

  const spanYears = `${war.startYear}–${war.endYear ?? world.currentYear}`;
  const isAtkWin = war.status === 'Attacker Victory';
  const isDefWin = war.status === 'Defender Victory';

  const treatyNote = war.treatySummary || war.territoryChanged || 'Border garrisons demobilized following armistice.';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 226" width="560" height="226" role="img" aria-label="Campaign Plate: ${escapeXml(war.warTitle)}">
    <rect x="1" y="1" width="558" height="224" rx="4" fill="#fbf9f5" stroke="#c7bfb0" stroke-width="1"/>
    <text x="16" y="20" font-family="sans-serif" font-size="8.8" font-weight="700" letter-spacing="1.4" fill="#991b1b">CAMPAIGN DISPATCH · ${escapeXml(spanYears)} · ${escapeXml(war.status.toUpperCase())}</text>
    ${renderSvgWrappedText({
      x: 16,
      y: 39,
      text: war.warTitle,
      maxCharsPerLine: 72,
      maxLines: 1,
      lineHeight: 16,
      fontFamily: 'Georgia, serif',
      fontSize: 13.8,
      minFontSize: 10.2,
      maxWidthPx: 526,
      fontWeight: 700,
      fill: '#1c1917',
    })}
    <line x1="16" y1="48" x2="544" y2="48" stroke="#d6cebe" stroke-width="1"/>

    <!-- Attacker Card -->
    <rect x="16" y="58" width="218" height="82" rx="4" fill="#f7f4ee" stroke="${escapeXml(atkColor)}" stroke-width="${isAtkWin ? '2.2' : '1.2'}"/>
    <text x="26" y="74" font-family="sans-serif" font-size="8" font-weight="700" letter-spacing="1" fill="#991b1b">BELLIGERENT · AGGRESSOR${isAtkWin ? ' (VICTOR)' : ''}</text>
    ${renderSvgWrappedText({
      x: 26,
      y: 92,
      text: war.attackerRealmName,
      maxCharsPerLine: 26,
      maxLines: 2,
      lineHeight: 13,
      fontFamily: 'Georgia, serif',
      fontSize: 12.2,
      minFontSize: 9.2,
      maxWidthPx: 198,
      fontWeight: 700,
      fill: '#1c1917',
    })}
    ${renderSvgWrappedText({
      x: 26,
      y: 117,
      text: `Commander: ${war.attackerLeaderName}`,
      maxCharsPerLine: 34,
      maxLines: 1,
      lineHeight: 11,
      fontFamily: 'sans-serif',
      fontSize: 8.8,
      minFontSize: 7.0,
      maxWidthPx: 198,
      fill: '#44403c',
    })}
    ${renderSvgWrappedText({
      x: 26,
      y: 131,
      text: `Casus Belli: ${war.casusBelli}`,
      maxCharsPerLine: 36,
      maxLines: 1,
      lineHeight: 10,
      fontFamily: 'sans-serif',
      fontSize: 8.0,
      minFontSize: 6.8,
      maxWidthPx: 198,
      fill: '#57534e',
    })}

    <!-- Center Clash Emblem -->
    <circle cx="280" cy="99" r="24" fill="#f4ebd4" stroke="#78350f" stroke-width="1.5"/>
    <path d="${swordsEmblem}" fill="#991b1b" fill-rule="nonzero" transform="translate(280 99) scale(0.055) translate(-256 -256)"/>

    <!-- Defender Card -->
    <rect x="326" y="58" width="218" height="82" rx="4" fill="#f7f4ee" stroke="${escapeXml(defColor)}" stroke-width="${isDefWin ? '2.2' : '1.2'}"/>
    <text x="336" y="74" font-family="sans-serif" font-size="8" font-weight="700" letter-spacing="1" fill="#1e40af">DEFENDER${isDefWin ? ' (VICTOR)' : ''}</text>
    ${renderSvgWrappedText({
      x: 336,
      y: 92,
      text: war.defenderRealmName,
      maxCharsPerLine: 26,
      maxLines: 2,
      lineHeight: 13,
      fontFamily: 'Georgia, serif',
      fontSize: 12.2,
      minFontSize: 9.2,
      maxWidthPx: 186,
      fontWeight: 700,
      fill: '#1c1917',
    })}
    ${renderSvgWrappedText({
      x: 336,
      y: 117,
      text: `Commander: ${war.defenderLeaderName}`,
      maxCharsPerLine: 34,
      maxLines: 1,
      lineHeight: 11,
      fontFamily: 'sans-serif',
      fontSize: 8.8,
      minFontSize: 7.0,
      maxWidthPx: 186,
      fill: '#44403c',
    })}
    <path d="${shieldEmblem}" fill="${escapeXml(defColor)}" fill-opacity="0.25" fill-rule="nonzero" transform="translate(524 102) scale(0.048) translate(-256 -256)"/>

    <!-- Bottom Toll Bar -->
    <rect x="16" y="150" width="528" height="62" rx="3" fill="#f4efe4" stroke="#d6cebe" stroke-width="1"/>
    <text x="28" y="168" font-family="sans-serif" font-size="9.5" font-weight="700" fill="#1c1917">Pitched Battles: ${war.battlesFought} · Total Casualties: ${(war.totalCasualties || 0).toLocaleString()}</text>
    ${renderSvgWrappedText({
      x: 28,
      y: 184,
      text: treatyNote,
      maxCharsPerLine: 88,
      maxLines: 2,
      lineHeight: 12,
      fontFamily: 'Georgia, serif',
      fontSize: 9.2,
      minFontSize: 7.6,
      maxWidthPx: 504,
      fontStyle: 'italic',
      fill: '#44403c',
    })}
  </svg>`;

  return {
    type: 'battle_diagram',
    targetId,
    caption: caption || `Campaign Plate — ${war.warTitle} (${spanYears})`,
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
    case 'culture_crest':
      return renderCultureCrestPlateSvg(world, plate.targetId, plate.caption);
    case 'timeline':
      return renderTimelinePlateSvg(world, plate.targetId, plate.caption);
    case 'economy_chart':
      return renderEconomyChartPlateSvg(world, plate.targetId, plate.caption);
    case 'realm_diplomacy':
      return renderRealmDiplomacyPlateSvg(world, plate.targetId, plate.caption);
    case 'battle_diagram':
      return renderBattleDiagramPlateSvg(world, plate.targetId, plate.caption);
    case 'continental_atlas':
      return renderContinentalAtlasPlateSvg(world, plate.targetId, plate.caption);
    default:
      return null;
  }
}
