import React, { useState, useEffect, useRef, useCallback } from 'react';
import { BiomeType, CartographyStyle, WorldState } from '../../types/world';
import {
  renderAtlasMap,
  AtlasRenderOptions,
  buildSmoothCoastlines,
  traceMergedGroupLoops,
} from '../../engine/atlasMapRenderer';
import { buildHydraulicRiverNetwork, customRiverToChain } from '../../engine/hydraulicRiverEngine';
import { getCachedTerrainSim } from '../../engine/worldGenerator';
import { Download, Eye, Grid, Image as ImageIcon, Layers, Loader2, X } from 'lucide-react';

const SVG_BIOME_FILL: Record<BiomeType, string> = {
  'Deep Ocean': '#5b7f92',
  'Shallow Sea': '#6e95a8',
  'Glacial Tundra': '#dde5ea',
  'Boreal Taiga': '#7b9a72',
  'Temperate Forest': '#8cae71',
  'Tropical Rainforest': '#5e8f53',
  'Steppe Grassland': '#b7c47a',
  'Arid Savanna': '#ccb776',
  'Scorched Desert': '#dec38a',
  'Misty Wetland': '#7b9c8a',
};

interface MapExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  world: WorldState;
  mapStyle?: CartographyStyle;
  onNotify: (msg: string) => void;
}

type ExportScale = 2 | 4 | 6;
type VttGridMode = 'none' | 'square' | 'hex';
type GridTone = 'dark' | 'light';

const BASE_W = 1000;
const BASE_H = 700;
const PREVIEW_SCALE = 0.48; // 480 × 336 preview canvas

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function nextPaint(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => setTimeout(resolve, 16));
  });
}

export const MapExportModal: React.FC<MapExportModalProps> = ({
  isOpen,
  onClose,
  world,
  mapStyle = 'atlas',
  onNotify,
}) => {
  const [scale, setScale] = useState<ExportScale>(4);
  const [vttGrid, setVttGrid] = useState<VttGridMode>('none');
  const [gridCellPx, setGridCellPx] = useState(40);
  const [gridTone, setGridTone] = useState<GridTone>('dark');
  const [showPolitical, setShowPolitical] = useState(true);
  const [showRelief, setShowRelief] = useState(false);
  const [showReliefMountains, setShowReliefMountains] = useState(false);
  const [showReliefHills, setShowReliefHills] = useState(false);
  const [showReliefForests, setShowReliefForests] = useState(false);
  const [showReliefTrees, setShowReliefTrees] = useState(false);
  const [showReliefSwamps, setShowReliefSwamps] = useState(false);
  const [showRivers, setShowRivers] = useState(true);
  const [showWaterNames, setShowWaterNames] = useState(false);
  const [showRoutes, setShowRoutes] = useState(true);
  const [showBurgs, setShowBurgs] = useState(true);
  const [exportStatus, setExportStatus] = useState<'idle' | 'png' | 'svg'>('idle');

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const baseBufferRef = useRef<HTMLCanvasElement | null>(null);
  const [hasPreviewGeometry, setHasPreviewGeometry] = useState(true);

  const isExporting = exportStatus !== 'idle';

  const rawWorldName = world.settings.name || world.realms[0]?.name || 'Atlas Imperialis';
  const fileSlug =
    rawWorldName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'atlas-imperialis';

  const seaLevel = world.settings.terrainSim?.seaLevel ?? 0.28;

  const buildRenderOptions = useCallback(
    (zoomLevel: number): AtlasRenderOptions => {
      const anyRelief =
        showRelief &&
        (showReliefMountains ||
          showReliefHills ||
          showReliefForests ||
          showReliefTrees ||
          showReliefSwamps);

      return {
        renderMode: 'all',
        activeLayers: {
          political: showPolitical,
          feudal: false,
          heightmap: false,
          biomes: !showPolitical,
          rainfall: false,
          wind: false,
          burgs: showBurgs,
          rivers: showRivers,
          waterNames: showWaterNames,
          relief: anyRelief,
          reliefMountains: showRelief && showReliefMountains,
          reliefHills: showRelief && showReliefHills,
          reliefForests: showRelief && showReliefForests,
          reliefTrees: showRelief && showReliefTrees,
          reliefSwamps: showRelief && showReliefSwamps,
          routes: showRoutes,
          caravans: false,
          density: false,
          contours: false,
          textures: true,
          banners: false,
          devastation: false,
          weather: false,
          provinces: false,
          epidemics: false,
        },
        seaLevel,
        worldName: rawWorldName,
        currentYear: world.currentYear,
        tradeNetwork: world.tradeNetwork,
        holdings: world.holdings,
        characters: world.characters,
        cultures: world.cultures,
        religions: world.religions,
        customRivers: world.customRivers,
        waterBodies: world.waterBodies,
        customBorders: world.customBorders,
        borderKindOverrides: world.borderKindOverrides,
        mapPins: world.mapPins,
        mapStyle,
        mapMode: showPolitical ? 'political' : 'geographic',
        zoomLevel,
      };
    },
    [
      showPolitical,
      showBurgs,
      showRivers,
      showWaterNames,
      showRelief,
      showReliefMountains,
      showReliefHills,
      showReliefForests,
      showReliefTrees,
      showReliefSwamps,
      showRoutes,
      seaLevel,
      rawWorldName,
      world,
      mapStyle,
    ]
  );

  const drawVttGrid = useCallback(
    (ctx: CanvasRenderingContext2D, w: number, h: number) => {
      if (vttGrid === 'none') return;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, w, h);
      ctx.clip();

      ctx.strokeStyle =
        gridTone === 'dark' ? 'rgba(20, 18, 15, 0.30)' : 'rgba(250, 248, 240, 0.38)';
      ctx.lineWidth = 0.85;
      const step = Math.max(16, Math.min(120, gridCellPx));

      if (vttGrid === 'square') {
        ctx.beginPath();
        for (let x = 0; x <= w; x += step) {
          ctx.moveTo(x, 0);
          ctx.lineTo(x, h);
        }
        for (let y = 0; y <= h; y += step) {
          ctx.moveTo(0, y);
          ctx.lineTo(w, y);
        }
        ctx.stroke();
      } else if (vttGrid === 'hex') {
        const r = step * 0.55;
        const dx = r * 1.5;
        const dy = r * Math.sqrt(3);
        ctx.beginPath();
        for (let col = -1; col * dx < w + r * 2; col++) {
          for (let row = -1; row * dy < h + r * 2; row++) {
            const cx = col * dx;
            const cy = row * dy + (col % 2 === 0 ? 0 : dy / 2);
            for (let i = 0; i < 6; i++) {
              const ang = (Math.PI / 3) * i;
              const px = cx + r * Math.cos(ang);
              const py = cy + r * Math.sin(ang);
              if (i === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.closePath();
          }
        }
        ctx.stroke();
      }
      ctx.restore();
    },
    [vttGrid, gridTone, gridCellPx]
  );

  const compositePreview = useCallback(() => {
    const preview = previewCanvasRef.current;
    const buffer = baseBufferRef.current;
    if (!preview || !buffer) return;
    const ctx = preview.getContext('2d');
    if (!ctx) return;

    const pw = Math.round(BASE_W * PREVIEW_SCALE);
    const ph = Math.round(BASE_H * PREVIEW_SCALE);
    if (preview.width !== pw || preview.height !== ph) {
      preview.width = pw;
      preview.height = ph;
    }

    ctx.clearRect(0, 0, pw, ph);
    ctx.drawImage(buffer, 0, 0, pw, ph);

    ctx.save();
    ctx.scale(PREVIEW_SCALE, PREVIEW_SCALE);
    drawVttGrid(ctx, BASE_W, BASE_H);
    ctx.restore();
  }, [drawVttGrid]);

  // Render offscreen preview map when layer toggles change (debounced)
  useEffect(() => {
    if (!isOpen) return;

    const timer = window.setTimeout(() => {
      const { mesh, sim } =
        world.mesh && world.sim ? { mesh: world.mesh, sim: world.sim } : getCachedTerrainSim();

      if (!mesh || !sim) {
        setHasPreviewGeometry(false);
        return;
      }
      setHasPreviewGeometry(true);

      const pw = Math.round(BASE_W * PREVIEW_SCALE);
      const ph = Math.round(BASE_H * PREVIEW_SCALE);
      const buffer = baseBufferRef.current || document.createElement('canvas');
      buffer.width = pw;
      buffer.height = ph;
      baseBufferRef.current = buffer;

      const bCtx = buffer.getContext('2d');
      if (!bCtx) return;

      bCtx.save();
      bCtx.scale(PREVIEW_SCALE, PREVIEW_SCALE);
      bCtx.imageSmoothingEnabled = true;
      bCtx.imageSmoothingQuality = 'high';
      renderAtlasMap(
        bCtx,
        mesh,
        sim,
        world.burgs,
        world.realms,
        world.counties,
        world.cells,
        buildRenderOptions(1.0),
        BASE_W,
        BASE_H
      );
      bCtx.restore();

      compositePreview();
    }, 60);

    return () => window.clearTimeout(timer);
  }, [isOpen, world, buildRenderOptions, compositePreview]);

  // Re-composite VTT grid immediately when grid controls change (60fps slider response)
  useEffect(() => {
    if (!isOpen) return;
    compositePreview();
  }, [isOpen, compositePreview]);

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isExporting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isExporting, onClose]);

  if (!isOpen) return null;

  const toggleReliefSub = (
    setter: React.Dispatch<React.SetStateAction<boolean>>,
    checked: boolean,
    otherValues: boolean[]
  ) => {
    setter(checked);
    if (checked) {
      setShowRelief(true);
    } else if (otherValues.every((v) => !v)) {
      setShowRelief(false);
    }
  };

  const handleExportPng = async () => {
    if (isExporting) return;
    setExportStatus('png');

    try {
      await nextPaint();

      const { mesh, sim } =
        world.mesh && world.sim ? { mesh: world.mesh, sim: world.sim } : getCachedTerrainSim();
      if (!mesh || !sim) {
        onNotify('Map geometry is not ready for export.');
        return;
      }

      const outW = BASE_W * scale;
      const outH = BASE_H * scale;
      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        onNotify('Unable to allocate 2D export canvas.');
        return;
      }

      ctx.save();
      ctx.scale(scale, scale);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      renderAtlasMap(
        ctx,
        mesh,
        sim,
        world.burgs,
        world.realms,
        world.counties,
        world.cells,
        buildRenderOptions(Math.max(1.25, scale * 0.45)),
        BASE_W,
        BASE_H
      );

      drawVttGrid(ctx, BASE_W, BASE_H);
      ctx.restore();

      const filename = `${fileSlug}-${outW}x${outH}.png`;

      if (window.desktopAPI?.exportImage) {
        const dataUrl = canvas.toDataURL('image/png');
        const res = await window.desktopAPI.exportImage(filename, dataUrl, 'png');
        if (res.ok) {
          onNotify(`Exported high-res PNG (${outW}×${outH}).`);
        } else {
          onNotify('PNG export was cancelled.');
        }
      } else {
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, 'image/png')
        );
        if (!blob) throw new Error('PNG encoding failed.');
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        onNotify(`Exported high-res PNG (${outW}×${outH}).`);
      }
    } catch (err) {
      onNotify(`PNG export failed: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setExportStatus('idle');
    }
  };

  const handleExportSvg = async () => {
    if (isExporting) return;
    setExportStatus('svg');

    try {
      await nextPaint();

      const filename = `${fileSlug}-vector.svg`;
      const realmById = new Map(world.realms.map((r) => [r.id, r]));
      const { mesh, sim } =
        world.mesh && world.sim ? { mesh: world.mesh, sim: world.sim } : getCachedTerrainSim();

      const landCells = world.cells.filter((c) => !c.isOcean && c.elevation >= seaLevel);

      const polyEls = landCells
        .map((c) => {
          if (!c.polygon || c.polygon.length < 3) return '';
          const pts = c.polygon.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
          const fill =
            showPolitical && c.realmId
              ? realmById.get(c.realmId)?.color || '#c8b896'
              : SVG_BIOME_FILL[c.biome] || '#d6c8a8';
          return `<polygon points="${pts}" fill="${fill}" fill-opacity="${showPolitical ? '0.68' : '0.94'}" stroke="none" />`;
        })
        .join('');

      // Smoothed Coastlines
      let coastEls = '';
      if (mesh && sim) {
        const coastlines = buildSmoothCoastlines(mesh, sim.elevation, seaLevel, sim.isOcean);
        coastEls = coastlines
          .filter((line) => line.length >= 2)
          .map((line) => {
            const d = line
              .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
              .join(' ');
            return `<path d="${d}" fill="none" stroke="#181822" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />`;
          })
          .join('');
      }

      // Freshwater Lakes
      let lakeEls = '';
      if (showRivers && mesh && sim?.isLake) {
        const { loops: lakeLoops } = traceMergedGroupLoops(
          mesh,
          (r) => Boolean(sim.isLake && sim.isLake[r]),
          BASE_W,
          BASE_H,
          2
        );
        lakeEls = lakeLoops
          .filter((loop) => loop.length >= 3)
          .map((loop) => {
            const d =
              loop
                .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
                .join(' ') + ' Z';
            return `<path d="${d}" fill="#5ca8ba" stroke="#182028" stroke-width="1.2" stroke-linejoin="round" />`;
          })
          .join('');
      }

      // Rivers (procedural & custom authored rivers)
      let riverEls = '';
      if (showRivers && mesh && sim) {
        const riverData = buildHydraulicRiverNetwork(mesh, sim, seaLevel, 1.0);
        const customChains = (world.customRivers || []).map((cr) => customRiverToChain(cr, 1.0));
        riverEls = [...riverData.chains, ...customChains]
          .filter((chain) => chain.nodes.length >= 2)
          .map((chain) => {
            const d = chain.nodes
              .map((n, i) => `${i === 0 ? 'M' : 'L'}${n.x.toFixed(1)},${n.y.toFixed(1)}`)
              .join(' ');
            const avgW =
              chain.nodes.reduce((sum, n) => sum + n.width, 0) / Math.max(1, chain.nodes.length);
            const strokeW = Math.max(0.8, Math.min(4.2, avgW)).toFixed(2);
            return `<path d="${d}" fill="none" stroke="#182028" stroke-width="${(Number(strokeW) + 1.1).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round" /><path d="${d}" fill="none" stroke="#5ca8ba" stroke-width="${strokeW}" stroke-linecap="round" stroke-linejoin="round" />`;
          })
          .join('');
      }

      // Political Borders & Custom Frontiers
      let borderEls = '';
      if (showPolitical && mesh && sim) {
        const segments: string[] = [];
        const { halfedges, s_start_r, s_end_r, s_left_t, t_x, t_y, numSides } = mesh;
        const overrides = world.borderKindOverrides || {};
        for (let s = 0; s < numSides; s++) {
          const opp = halfedges[s];
          if (opp === -1 || opp < s) continue;
          const rA = s_start_r[s];
          const rB = s_end_r[s];
          if (sim.elevation[rA] < seaLevel || sim.elevation[rB] < seaLevel) continue;
          const cA = world.cells[rA];
          const cB = world.cells[rB];
          const pairKey = rA < rB ? `${rA}:${rB}` : `${rB}:${rA}`;
          const hasOverride = Boolean(overrides[pairKey]);
          if ((cA?.realmId && cB?.realmId && cA.realmId !== cB.realmId) || hasOverride) {
            const tA = s_left_t[s];
            const tB = s_left_t[opp];
            segments.push(
              `M${t_x[tA].toFixed(1)},${t_y[tA].toFixed(1)}L${t_x[tB].toFixed(1)},${t_y[tB].toFixed(1)}`
            );
          }
        }
        if (segments.length > 0) {
          borderEls += `<path d="${segments.join(' ')}" fill="none" stroke="#1c1917" stroke-opacity="0.78" stroke-width="1.6" stroke-linecap="round" />`;
        }
        if (world.customBorders?.length) {
          borderEls += world.customBorders
            .filter((cb) => cb.points.length >= 2)
            .map((cb) => {
              const d = cb.points
                .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
                .join(' ');
              return `<path d="${d}" fill="none" stroke="#7f1d1d" stroke-opacity="0.82" stroke-width="1.5" stroke-dasharray="${cb.kind === 'disputed' ? '4 3' : 'none'}" stroke-linecap="round" stroke-linejoin="round" />`;
            })
            .join('');
        }
      }

      // Trade Routes
      let routeEls = '';
      if (showRoutes && world.tradeNetwork?.routes?.length) {
        routeEls = world.tradeNetwork.routes
          .filter((rt) => rt.pathPoints && rt.pathPoints.length >= 2)
          .map((rt) => {
            const d = rt.pathPoints
              .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
              .join(' ');
            const isSea = rt.type === 'Maritime Sea Lane';
            const isImperial = rt.type === 'Imperial Highway';
            return `<path d="${d}" fill="none" stroke="${isSea ? '#2c5870' : isImperial ? '#443528' : '#574636'}" stroke-width="${isImperial ? '1.6' : '1.0'}" stroke-opacity="${isSea ? '0.65' : '0.72'}" ${isSea ? 'stroke-dasharray="4 3"' : ''} stroke-linecap="round" stroke-linejoin="round" />`;
          })
          .join('');
      }

      // Settlements & Labels (with legible paper halo)
      const burgEls = showBurgs
        ? world.burgs
            .map(
              (b) =>
                `<g><circle cx="${b.x.toFixed(1)}" cy="${b.y.toFixed(1)}" r="${b.isCapital ? 4.2 : 2.6}" fill="#1c1917" stroke="#fef3c7" stroke-width="1" /><text x="${(b.x + 6).toFixed(1)}" y="${(b.y + 3).toFixed(1)}" font-family="Cinzel, Georgia, serif" font-size="${b.isCapital ? 10 : 7.5}" fill="#1c1917" stroke="#f5efe6" stroke-width="2" paint-order="stroke" stroke-linejoin="round">${escapeXml(b.name)}</text></g>`
            )
            .join('')
        : '';

      // Optional VTT Grid
      let gridEls = '';
      if (vttGrid !== 'none') {
        const step = Math.max(16, Math.min(120, gridCellPx));
        const segs: string[] = [];
        if (vttGrid === 'square') {
          for (let x = 0; x <= BASE_W; x += step) segs.push(`M${x},0L${x},${BASE_H}`);
          for (let y = 0; y <= BASE_H; y += step) segs.push(`M0,${y}L${BASE_W},${y}`);
        } else if (vttGrid === 'hex') {
          const r = step * 0.55;
          const dx = r * 1.5;
          const dy = r * Math.sqrt(3);
          for (let col = -1; col * dx < BASE_W + r * 2; col++) {
            for (let row = -1; row * dy < BASE_H + r * 2; row++) {
              const cx = col * dx;
              const cy = row * dy + (col % 2 === 0 ? 0 : dy / 2);
              const pts: string[] = [];
              for (let i = 0; i < 6; i++) {
                const ang = (Math.PI / 3) * i;
                pts.push(
                  `${i === 0 ? 'M' : 'L'}${(cx + r * Math.cos(ang)).toFixed(1)},${(cy + r * Math.sin(ang)).toFixed(1)}`
                );
              }
              segs.push(`${pts.join('')}Z`);
            }
          }
        }
        const gridStroke = gridTone === 'dark' ? '#14120f' : '#faf8f0';
        const gridOpacity = gridTone === 'dark' ? '0.30' : '0.38';
        gridEls = `<path d="${segs.join(' ')}" fill="none" stroke="${gridStroke}" stroke-opacity="${gridOpacity}" stroke-width="0.85" />`;
      }

      // Map Pins
      const pinEls = showBurgs
        ? (world.mapPins || [])
            .map(
              (p) =>
                `<g><circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.4" fill="#d97706" stroke="#fef3c7" stroke-width="1" /><text x="${(p.x + 5).toFixed(1)}" y="${(p.y + 3).toFixed(1)}" font-family="Lora, Georgia, serif" font-size="7.5" fill="#78350f" stroke="#f5efe6" stroke-width="1.8" paint-order="stroke" stroke-linejoin="round">${escapeXml(p.label)}</text></g>`
            )
            .join('')
        : '';

      // Optional Water Body Names layer (off by default)
      const waterNameEls = showWaterNames
        ? (world.waterBodies || [])
            .filter((wb) => wb.kind !== 'river' || showRivers)
            .map((wb) => {
              const isUpper = wb.kind === 'ocean' || wb.kind === 'sea';
              const text = isUpper ? wb.name.toUpperCase() : wb.name;
              const fontSize =
                wb.kind === 'ocean'
                  ? 13
                  : wb.kind === 'sea'
                  ? 10.5
                  : wb.kind === 'bay' || wb.kind === 'strait'
                  ? 8.8
                  : wb.kind === 'lake'
                  ? 8.5
                  : 8.0;
              const letterSpacing =
                wb.kind === 'ocean' ? '0.2em' : wb.kind === 'sea' ? '0.14em' : '0.05em';
              const fill =
                wb.kind === 'ocean' || wb.kind === 'sea' || wb.kind === 'bay' || wb.kind === 'strait'
                  ? '#1a3b52'
                  : '#163a56';
              const deg = wb.angle ? ((wb.angle * 180) / Math.PI).toFixed(1) : null;
              const transform = deg ? ` transform="rotate(${deg} ${wb.x.toFixed(1)} ${wb.y.toFixed(1)})"` : '';
              return `<text x="${wb.x.toFixed(1)}" y="${wb.y.toFixed(1)}" text-anchor="middle" dominant-baseline="middle" font-family="Cormorant Garamond, Cinzel, Georgia, serif" font-style="italic" font-weight="600" font-size="${fontSize}" letter-spacing="${letterSpacing}" fill="${fill}"${transform}>${escapeXml(text)}</text>`;
            })
            .join('')
        : '';

      const svg = [
        `<?xml version="1.0" encoding="UTF-8"?>`,
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${BASE_W} ${BASE_H}" width="${BASE_W * scale}" height="${BASE_H * scale}">`,
        `  <title>${escapeXml(rawWorldName)}</title>`,
        `  <defs><clipPath id="map-bounds"><rect width="${BASE_W}" height="${BASE_H}" /></clipPath></defs>`,
        `  <rect id="ocean" width="${BASE_W}" height="${BASE_H}" fill="#7fa5b5" />`,
        `  <g id="landmass">${polyEls}</g>`,
        `  <g id="coastlines">${coastEls}</g>`,
        `  <g id="political-borders">${borderEls}</g>`,
        `  <g id="rivers">${riverEls}</g>`,
        `  <g id="lakes">${lakeEls}</g>`,
        `  <g id="trade-routes">${routeEls}</g>`,
        `  <g id="settlements">${burgEls}</g>`,
        waterNameEls ? `  <g id="water-names">${waterNameEls}</g>` : '',
        pinEls ? `  <g id="map-pins">${pinEls}</g>` : '',
        gridEls ? `  <g id="vtt-grid" clip-path="url(#map-bounds)">${gridEls}</g>` : '',
        `</svg>`,
      ]
        .filter(Boolean)
        .join('\n');

      if (window.desktopAPI?.exportImage) {
        const res = await window.desktopAPI.exportImage(filename, svg, 'svg');
        if (res.ok) {
          onNotify('Exported multi-layer Vector SVG atlas.');
        } else {
          onNotify('SVG export was cancelled.');
        }
      } else {
        const blob = new Blob([svg], { type: 'image/svg+xml' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        onNotify('Exported multi-layer Vector SVG atlas.');
      }
    } catch (err) {
      onNotify(`SVG export failed: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setExportStatus('idle');
    }
  };

  // VTT grid calibration readout for Roll20 / FoundryVTT / Owlbear Rodeo
  const scaledCellPx = Math.round(gridCellPx * scale);
  const colsCount = (BASE_W / gridCellPx).toFixed(1).replace(/\.0$/, '');
  const rowsCount = (BASE_H / gridCellPx).toFixed(1).replace(/\.0$/, '');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="map-export-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isExporting) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-2xl bg-stone-950 border border-stone-800 rounded-xl shadow-2xl text-stone-100 overflow-hidden flex flex-col max-h-[94vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-stone-800 bg-stone-900/60">
          <div className="flex items-center gap-2">
            <ImageIcon className="w-4 h-4 text-amber-400" />
            <h2
              id="map-export-modal-title"
              className="text-sm font-serif font-semibold tracking-wide text-amber-300"
            >
              High-Resolution Atlas &amp; VTT Export
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isExporting}
            aria-label="Close export modal"
            className="p-1.5 rounded-lg text-stone-400 hover:text-white hover:bg-stone-800 disabled:opacity-40 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 space-y-4 text-xs overflow-y-auto">
          {/* Live Export Preview */}
          <div className="rounded-xl border border-stone-800 bg-stone-900/50 p-2.5">
            <div className="flex items-center justify-between text-[11px] text-stone-400 mb-2 px-1">
              <span className="inline-flex items-center gap-1.5 font-semibold uppercase tracking-wider">
                <Eye className="w-3.5 h-3.5 text-amber-400" />
                Live Export Preview
              </span>
              <span className="font-mono text-stone-400 tabular-nums">
                {BASE_W * scale} × {BASE_H * scale} px ({mapStyle})
              </span>
            </div>
            {hasPreviewGeometry ? (
              <canvas
                ref={previewCanvasRef}
                className="w-full aspect-[10/7] rounded-lg border border-stone-800 bg-stone-950 block"
              />
            ) : (
              <div className="w-full aspect-[10/7] rounded-lg border border-stone-800 bg-stone-950 flex items-center justify-center text-stone-500">
                Map geometry is not ready for preview.
              </div>
            )}
          </div>

          {/* Resolution */}
          <div>
            <div className="text-[11px] uppercase tracking-wider text-stone-400 font-semibold mb-2">
              Output Resolution
            </div>
            <div className="grid grid-cols-3 gap-2">
              {([2, 4, 6] as ExportScale[]).map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={scale === s}
                  onClick={() => setScale(s)}
                  className={`px-3 py-2 rounded-lg border text-center font-medium transition-colors cursor-pointer ${
                    scale === s
                      ? 'bg-amber-600/20 border-amber-500 text-amber-300'
                      : 'bg-stone-900 border-stone-800 text-stone-300 hover:border-stone-700'
                  }`}
                >
                  <div>{s}× Scale</div>
                  <div className="text-[10px] text-stone-400 tabular-nums">
                    {BASE_W * s} × {BASE_H * s}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Layer Toggles */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-stone-400 font-semibold">
                <Layers className="w-3.5 h-3.5" />
                Export Layers
              </div>
              {showRelief && (
                <span className="text-[10px] text-stone-500">
                  Relief artwork renders in PNG export
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {[
                { label: 'Political Borders & Wash', val: showPolitical, set: setShowPolitical },
                {
                  label: 'Cartographic Relief Art (All)',
                  val: showRelief,
                  set: (checked: boolean) => {
                    setShowRelief(checked);
                    setShowReliefMountains(checked);
                    setShowReliefHills(checked);
                    setShowReliefForests(checked);
                    setShowReliefTrees(checked);
                    setShowReliefSwamps(checked);
                  },
                },
                { label: 'Rivers & Lakes', val: showRivers, set: setShowRivers },
                { label: 'Water Body Names', val: showWaterNames, set: setShowWaterNames },
                { label: 'Trade Roads & Sea Lanes', val: showRoutes, set: setShowRoutes },
                { label: 'Settlements & Labels', val: showBurgs, set: setShowBurgs },
              ].map((item) => (
                <label
                  key={item.label}
                  className="flex items-center gap-2 px-3 py-2 rounded-lg bg-stone-900/70 border border-stone-800 cursor-pointer hover:border-stone-700"
                >
                  <input
                    type="checkbox"
                    checked={item.val}
                    onChange={(e) => item.set(e.target.checked)}
                    className="accent-amber-500"
                  />
                  <span className="text-stone-200">{item.label}</span>
                </label>
              ))}
            </div>
            {showRelief && (
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 mt-2">
                {[
                  {
                    label: 'Mountains',
                    val: showReliefMountains,
                    onChange: (c: boolean) =>
                      toggleReliefSub(setShowReliefMountains, c, [
                        showReliefHills,
                        showReliefForests,
                        showReliefTrees,
                        showReliefSwamps,
                      ]),
                  },
                  {
                    label: 'Hills',
                    val: showReliefHills,
                    onChange: (c: boolean) =>
                      toggleReliefSub(setShowReliefHills, c, [
                        showReliefMountains,
                        showReliefForests,
                        showReliefTrees,
                        showReliefSwamps,
                      ]),
                  },
                  {
                    label: 'Forests',
                    val: showReliefForests,
                    onChange: (c: boolean) =>
                      toggleReliefSub(setShowReliefForests, c, [
                        showReliefMountains,
                        showReliefHills,
                        showReliefTrees,
                        showReliefSwamps,
                      ]),
                  },
                  {
                    label: 'Trees',
                    val: showReliefTrees,
                    onChange: (c: boolean) =>
                      toggleReliefSub(setShowReliefTrees, c, [
                        showReliefMountains,
                        showReliefHills,
                        showReliefForests,
                        showReliefSwamps,
                      ]),
                  },
                  {
                    label: 'Wetlands',
                    val: showReliefSwamps,
                    onChange: (c: boolean) =>
                      toggleReliefSub(setShowReliefSwamps, c, [
                        showReliefMountains,
                        showReliefHills,
                        showReliefForests,
                        showReliefTrees,
                      ]),
                  },
                ].map((sub) => (
                  <label
                    key={sub.label}
                    className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-stone-900/50 border border-stone-800/80 cursor-pointer text-[11px]"
                  >
                    <input
                      type="checkbox"
                      checked={sub.val}
                      onChange={(e) => sub.onChange(e.target.checked)}
                      className="accent-amber-500"
                    />
                    <span className="text-stone-300 truncate">{sub.label}</span>
                  </label>
                ))}
              </div>
            )}
          </div>

          {/* VTT Grid */}
          <div>
            <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-stone-400 font-semibold mb-2">
              <Grid className="w-3.5 h-3.5" />
              VTT Tabletop Grid Overlay
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(['none', 'square', 'hex'] as VttGridMode[]).map((g) => (
                <button
                  key={g}
                  type="button"
                  aria-pressed={vttGrid === g}
                  onClick={() => setVttGrid(g)}
                  className={`px-3 py-1.5 rounded-lg border capitalize transition-colors cursor-pointer ${
                    vttGrid === g
                      ? 'bg-amber-600/20 border-amber-500 text-amber-300'
                      : 'bg-stone-900 border-stone-800 text-stone-300 hover:border-stone-700'
                  }`}
                >
                  {g === 'none' ? 'No Grid' : `${g} Grid`}
                </button>
              ))}
            </div>
            {vttGrid !== 'none' && (
              <div className="mt-2.5 space-y-2 rounded-lg bg-stone-900/50 border border-stone-800/80 p-3">
                <div className="flex items-center gap-3">
                  <label htmlFor="vtt-cell-size" className="text-stone-400 shrink-0">
                    Cell Size:
                  </label>
                  <input
                    id="vtt-cell-size"
                    type="range"
                    min={20}
                    max={80}
                    value={gridCellPx}
                    onChange={(e) => setGridCellPx(Number(e.target.value))}
                    className="flex-1 accent-amber-500"
                  />
                  <span className="tabular-nums text-amber-300 w-10 text-right">{gridCellPx}px</span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="text-stone-400">
                    VTT Scene Grid: <strong className="text-stone-200">{scaledCellPx}px</strong>/cell
                    {vttGrid === 'square' && ` (${colsCount} × ${rowsCount} cells)`}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setGridTone('dark')}
                      className={`px-2 py-0.5 rounded border cursor-pointer ${
                        gridTone === 'dark'
                          ? 'bg-stone-800 border-amber-500/70 text-amber-200'
                          : 'bg-stone-950 border-stone-800 text-stone-400'
                      }`}
                    >
                      Dark Ink
                    </button>
                    <button
                      type="button"
                      onClick={() => setGridTone('light')}
                      className={`px-2 py-0.5 rounded border cursor-pointer ${
                        gridTone === 'light'
                          ? 'bg-stone-800 border-amber-500/70 text-amber-200'
                          : 'bg-stone-950 border-stone-800 text-stone-400'
                      }`}
                    >
                      Light Chalk
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-stone-800 bg-stone-900/60 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={isExporting}
            className="px-3.5 py-2 rounded-lg bg-stone-900 hover:bg-stone-800 disabled:opacity-45 text-xs font-medium text-stone-300 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isExporting}
            onClick={handleExportSvg}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-stone-800 hover:bg-stone-700 disabled:opacity-50 border border-stone-700 text-xs text-stone-200 font-medium cursor-pointer"
          >
            {exportStatus === 'svg' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />
            ) : (
              <Download className="w-3.5 h-3.5 text-sky-400" />
            )}
            {exportStatus === 'svg' ? 'Building SVG…' : 'Export Vector SVG'}
          </button>
          <button
            type="button"
            disabled={isExporting}
            onClick={handleExportPng}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-xs text-stone-950 font-semibold cursor-pointer"
          >
            {exportStatus === 'png' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            {exportStatus === 'png' ? 'Rendering Atlas…' : `Export ${scale}× PNG`}
          </button>
        </div>
      </div>
    </div>
  );
};