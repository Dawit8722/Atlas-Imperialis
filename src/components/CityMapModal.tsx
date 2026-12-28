import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Download,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Flame,
  ScrollText,
  Layers,
  Pencil,
  Check,
  Mountain,
  Route,
  Shield,
  Map as MapIcon,
  Palette,
  MousePointer2,
  Trees,
  Building2,
  CircleDot,
  MapPin,
  Eraser,
  Shuffle,
  Trash2,
  FileCode2,
  Users,
  ArrowLeft,
  Dices,
} from 'lucide-react';
import type {
  Burg,
  CityMapStylePreset,
  CityPlanConfig,
  CoatOfArmsData,
  CustomCityBuilding,
  CustomCityPin,
  Point2D,
  WorldState,
} from '../types/world';
import { CityBlueprint, CitySlotFeature, generateCityBlueprint } from '../engine/cityMapGenerator';
import {
  CITY_STYLE_THEMES,
  CityFeatureSelection,
  CityPlanLens,
  generateCityBlueprintSvg,
  renderCityBlueprint,
} from '../engine/cityMapRenderer';
import {
  buildCityDemographicsSummary,
  inspectCityFeature,
} from '../engine/cityResidentTelemetry';
import { SettlementBlueprintPanel } from './SettlementBlueprintPanel';
import { HeraldryShield } from './HeraldryShield';
import { randomizeEntityHeraldry, updateBurg } from '../engine/worldEditor';
import { formatHouseDisplayName } from '../engine/namingEngine';

export type { CityPlanLens };

type BuilderBrushTool = 'inspect' | 'grove' | 'building' | 'plaza' | 'pin' | 'erase';

interface CityMapModalProps {
  isOpen: boolean;
  onClose: () => void;
  world: WorldState;
  burg: Burg | undefined;
  onUpdateWorld?: (next: WorldState) => void;
  onNotify?: (msg: string) => void;
  onOpenHeraldryStudio?: (target: {
    kind: 'realm' | 'county' | 'burg' | 'character' | 'house';
    id: string;
    label: string;
    initialCoatOfArms?: CoatOfArmsData;
  }) => void;
}

function pointInPoly2D(pt: Point2D, poly: Point2D[]): boolean {
  if (poly.length < 3) return false;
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

function distPointToSegment2D(pt: Point2D, a: Point2D, b: Point2D): number {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const lenSq = vx * vx + vy * vy;
  if (lenSq < 1e-6) return Math.hypot(pt.x - a.x, pt.y - a.y);
  const t = Math.max(0, Math.min(1, ((pt.x - a.x) * vx + (pt.y - a.y) * vy) / lenSq));
  return Math.hypot(pt.x - (a.x + t * vx), pt.y - (a.y + t * vy));
}

function minDistToPolyline2D(pt: Point2D, pts: Point2D[]): number {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const d = distPointToSegment2D(pt, pts[i], pts[i + 1]);
    if (d < best) best = d;
  }
  return best;
}

export const CityMapModal: React.FC<CityMapModalProps> = ({
  isOpen,
  onClose,
  world,
  burg,
  onUpdateWorld,
  onNotify,
  onOpenHeraldryStudio,
}) => {
  const isBuilderMode = world.appMode === 'builder';
  const canEditCity = isBuilderMode && Boolean(onUpdateWorld);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [rightTab, setRightTab] = useState<'inspect' | 'aesthetics' | 'blueprint' | 'legend'>(
    'inspect'
  );
  const [mobilePane, setMobilePane] = useState<'map' | 'panel'>('map');
  const [lens, setLens] = useState<CityPlanLens>('standard');
  const [brushTool, setBrushTool] = useState<BuilderBrushTool>('inspect');
  const [buildingKind, setBuildingKind] = useState<CustomCityBuilding['kind']>('townhouse');
  const [buildingAngleDeg, setBuildingAngleDeg] = useState<number>(15);
  const [pinLabelDraft, setPinLabelDraft] = useState<string>('The Golden Stag Inn');
  const [pinKind, setPinKind] = useState<CustomCityPin['kind']>('tavern');

  const [hoveredFeature, setHoveredFeature] = useState<CityFeatureSelection | null>(null);
  const [selectedFeature, setSelectedFeature] = useState<CityFeatureSelection | null>(null);

  const [showLabels, setShowLabels] = useState<boolean>(true);
  const [showWaterNames, setShowWaterNames] = useState<boolean>(false);
  const [showGrid, setShowGrid] = useState<boolean>(false);
  const [showEmptyPlots, setShowEmptyPlots] = useState<boolean>(false);
  const [outlineOnly, setOutlineOnly] = useState<boolean>(false);
  const [isRenamingBurg, setIsRenamingBurg] = useState<boolean>(false);
  const [burgNameDraft, setBurgNameDraft] = useState<string>('');

  const [zoom, setZoom] = useState<number>(1.0);
  const [pan, setPan] = useState<Point2D>({ x: 0, y: 0 });
  const dragRef = useRef<{ active: boolean; moved: boolean; lastX: number; lastY: number }>({
    active: false,
    moved: false,
    lastX: 0,
    lastY: 0,
  });

  const liveBurg = useMemo(
    () => (burg ? world.burgs.find((b) => b.id === burg.id) || burg : undefined),
    [world.burgs, burg]
  );

  const liveCounty = useMemo(
    () =>
      liveBurg?.countyId
        ? world.counties.find((c) => c.id === liveBurg.countyId)
        : undefined,
    [world.counties, liveBurg?.countyId]
  );

  const liveRealm = useMemo(
    () =>
      liveBurg?.stateId
        ? world.realms.find((r) => r.id === liveBurg.stateId)
        : undefined,
    [world.realms, liveBurg?.stateId]
  );

  const planConfig: CityPlanConfig = useMemo(
    () => liveBurg?.cityPlanConfig || {},
    [liveBurg?.cityPlanConfig]
  );

  const stylePreset: CityMapStylePreset = planConfig.stylePreset || 'vellum';
  const showDistrictNames = planConfig.showDistrictNames ?? true;
  const showStreetLabels = planConfig.showStreetLabels ?? true;
  const showWaterworks = planConfig.showWaterworks ?? true;
  const showCartouche = planConfig.showCartouche ?? true;
  const showFoliage = planConfig.showFoliage ?? true;

  const city = useMemo(() => {
    if (!isOpen || !liveBurg) return null;
    return generateCityBlueprint(world, liveBurg);
  }, [isOpen, world, liveBurg]);

  const hoveredSlotId = hoveredFeature?.kind === 'slot' ? hoveredFeature.id : null;
  const selectedSlotId = selectedFeature?.kind === 'slot' ? selectedFeature.id : null;

  const demographicsSummary = useMemo(() => {
    if (!city || !liveBurg) return null;
    return buildCityDemographicsSummary(world, liveBurg, city);
  }, [world, liveBurg, city]);

  const hoveredDetails = useMemo(() => {
    if (!city || !liveBurg || !hoveredFeature) return null;
    return inspectCityFeature(world, liveBurg, city, hoveredFeature);
  }, [world, liveBurg, city, hoveredFeature]);

  const selectedDetails = useMemo(() => {
    if (!city || !liveBurg || !selectedFeature) return null;
    return inspectCityFeature(world, liveBurg, city, selectedFeature);
  }, [world, liveBurg, city, selectedFeature]);

  // Reset camera, selection, and rename input when switching settlements
  useEffect(() => {
    setZoom(1.0);
    setPan({ x: 0, y: 0 });
    setSelectedFeature(null);
    setHoveredFeature(null);
    setIsRenamingBurg(false);
    setBurgNameDraft(liveBurg?.name || '');
    setBrushTool('inspect');
  }, [liveBurg?.id]);

  // Enforce read-only city inspection whenever outside Builder Mode
  useEffect(() => {
    if (!isBuilderMode) {
      setIsRenamingBurg(false);
      setBrushTool('inspect');
      setRightTab((prev) => (prev === 'aesthetics' ? 'inspect' : prev));
    }
  }, [isBuilderMode]);

  const patchCityConfig = useCallback(
    (patch: Partial<CityPlanConfig>) => {
      if (!liveBurg || !onUpdateWorld || !isBuilderMode) return;
      const next = updateBurg(world, liveBurg.id, {
        cityPlanConfig: {
          ...(liveBurg.cityPlanConfig || {}),
          ...patch,
        },
      });
      onUpdateWorld(next);
    },
    [liveBurg, onUpdateWorld, isBuilderMode, world]
  );

  const handleRandomizeCity = useCallback(() => {
    if (!liveBurg || !onUpdateWorld || !isBuilderMode) return;
    const nextOffset =
      ((planConfig.layoutSeedOffset || 0) + 1 + Math.floor(Math.random() * 997)) % 100000;
    const nextDensity = Math.round((0.85 + Math.random() * 0.4) * 20) / 20;
    const nextOrganicity = Math.round((0.75 + Math.random() * 0.7) * 20) / 20;
    patchCityConfig({
      layoutSeedOffset: nextOffset,
      densityScale: nextDensity,
      organicity: nextOrganicity,
    });
    setSelectedFeature(null);
    setHoveredFeature(null);
    onNotify?.(`Randomized urban street plan & wards for ${liveBurg.name}.`);
  }, [
    liveBurg,
    onUpdateWorld,
    isBuilderMode,
    planConfig.layoutSeedOffset,
    patchCityConfig,
    onNotify,
  ]);

  const handleRandomizeBurgArms = useCallback(() => {
    if (!liveBurg || !onUpdateWorld || !isBuilderMode) return;
    const next = randomizeEntityHeraldry(world, 'burg', liveBurg.id);
    onUpdateWorld(next);
    onNotify?.(`Generated new civic coat of arms for ${liveBurg.name}.`);
  }, [liveBurg, onUpdateWorld, isBuilderMode, world, onNotify]);

  const handleResetCustomizations = useCallback(() => {
    if (!liveBurg || !onUpdateWorld || !isBuilderMode) return;
    const next = updateBurg(world, liveBurg.id, {
      cityPlanConfig: {
        stylePreset: 'vellum',
        layoutSeedOffset: 0,
        densityScale: 1,
        organicity: 1,
        riverWidthScale: 1,
        wallStyleOverride: 'auto',
        showDistrictNames: true,
        showStreetLabels: true,
        showWaterworks: true,
        showCartouche: true,
        showFoliage: true,
        customGroves: [],
        customPlazas: [],
        customBuildings: [],
        customPins: [],
      },
    });
    onUpdateWorld(next);
    onNotify?.(`Reset ${liveBurg.name} city plan customizations to default.`);
  }, [liveBurg, onUpdateWorld, isBuilderMode, onNotify, world]);

  const handleSaveBurgRename = () => {
    if (!isBuilderMode) {
      setIsRenamingBurg(false);
      return;
    }
    const trimmed = burgNameDraft.trim();
    if (!liveBurg || !trimmed || trimmed === liveBurg.name || !onUpdateWorld) {
      setIsRenamingBurg(false);
      return;
    }
    const next = updateBurg(world, liveBurg.id, { name: trimmed });
    onUpdateWorld(next);
    setIsRenamingBurg(false);
    onNotify?.(`Renamed settlement to ${trimmed}.`);
  };

  const clientToLogical = useCallback(
    (clientX: number, clientY: number): Point2D | null => {
      const canvas = canvasRef.current;
      if (!canvas || !city) return null;
      const rect = canvas.getBoundingClientRect();
      const sx = ((clientX - rect.left) / Math.max(1, rect.width)) * canvas.width;
      const sy = ((clientY - rect.top) / Math.max(1, rect.height)) * canvas.height;
      const baseScale = Math.min(canvas.width / city.width, canvas.height / city.height);
      const effScale = baseScale * zoom;
      const ox = (canvas.width - city.width * effScale) * 0.5 + pan.x;
      const oy = (canvas.height - city.height * effScale) * 0.5 + pan.y;
      return {
        x: (sx - ox) / effScale,
        y: (sy - oy) / effScale,
      };
    },
    [city, zoom, pan]
  );

  const findSlotAtPoint = useCallback(
    (pt: Point2D): CitySlotFeature | null => {
      if (!city) return null;
      let best: CitySlotFeature | null = null;
      let bestDist = Infinity;
      for (const sf of city.slotFeatures) {
        const d = Math.hypot(pt.x - sf.center.x, pt.y - sf.center.y);
        const hitR = Math.max(24, sf.boundsRadius + 4);
        if (d <= hitR && d < bestDist) {
          best = sf;
          bestDist = d;
        }
      }
      return best;
    },
    [city]
  );

  const findFeatureAtPoint = useCallback(
    (pt: Point2D): CityFeatureSelection | null => {
      if (!city) return null;

      // 1. Ward Slots & Built Landmarks
      const slot = findSlotAtPoint(pt);
      if (slot) return { kind: 'slot', id: slot.slotId };

      // 2. Custom & World Map Pins
      for (const cp of city.customPins || []) {
        if (Math.hypot(pt.x - cp.center.x, pt.y - cp.center.y) <= 16) {
          return { kind: 'custom_pin', id: cp.id };
        }
      }
      for (const pf of city.pinFeatures || []) {
        if (Math.hypot(pt.x - pf.center.x, pt.y - pf.center.y) <= 16) {
          return { kind: 'pin', id: pf.id };
        }
      }

      // 3. Gatehouses, Bastions, Bridges, Ships
      for (const gh of city.gatehouses) {
        if (Math.hypot(pt.x - gh.x, pt.y - gh.y) <= 16) {
          return { kind: 'gatehouse', id: gh.id };
        }
      }
      for (const bt of city.bastions) {
        if (Math.hypot(pt.x - bt.x, pt.y - bt.y) <= bt.radius + 7) {
          return { kind: 'bastion', id: bt.id };
        }
      }
      for (const br of city.bridges) {
        if (Math.hypot(pt.x - br.center.x, pt.y - br.center.y) <= 18) {
          return { kind: 'bridge', id: br.id };
        }
      }
      for (const ship of city.ships || []) {
        if (Math.hypot(pt.x - ship.x, pt.y - ship.y) <= 16) {
          return { kind: 'ship', id: ship.id };
        }
      }

      // 4. Named District Labels (clickable neighborhood selector)
      if (showDistrictNames) {
        for (const d of city.districts || []) {
          const dx = Math.max(75, Math.min(city.width - 75, d.center.x));
          const dy = Math.max(36, Math.min(city.height - 36, d.center.y));
          if (Math.abs(pt.x - dx) <= 58 && Math.abs(pt.y - dy) <= 14) {
            return { kind: 'district', id: d.id };
          }
        }
      }

      // 5. Individual Living Quarters & Houses (exact polygon hit first, then radius)
      if (!outlineOnly) {
        for (const h of city.houses) {
          if (!h.isCircular && h.polygon.length >= 3 && pointInPoly2D(pt, h.polygon)) {
            return { kind: 'house', id: h.id };
          }
          const hitR = h.isCircular && h.radius ? h.radius + 4 : 9;
          if (Math.hypot(pt.x - h.center.x, pt.y - h.center.y) <= hitR) {
            return { kind: 'house', id: h.id };
          }
        }
      }

      // 6. Central Market Plaza & Custom Squares
      if (city.marketPlaza.length >= 3 && pointInPoly2D(pt, city.marketPlaza)) {
        return { kind: 'plaza', id: 'market_plaza' };
      }
      for (let idx = 0; idx < (city.customPlazas || []).length; idx++) {
        const cp = city.customPlazas[idx];
        if (cp.length >= 3 && pointInPoly2D(pt, cp)) {
          return { kind: 'custom_plaza', id: `custom_plaza_${idx}` };
        }
      }

      // 7. Citadel Inner Ward
      if (city.citadelWardLoop.length >= 3 && pointInPoly2D(pt, city.citadelWardLoop)) {
        return { kind: 'citadel', id: 'citadel_ward' };
      }

      // 8. Streets & Trade Arteries
      for (const r of city.roads) {
        if (r.points.length >= 2 && minDistToPolyline2D(pt, r.points) <= r.width * 0.5 + 4.5) {
          return { kind: 'road', id: r.id };
        }
      }

      // 9. River Channels & Coastal / Lake Waters
      for (let idx = 0; idx < city.riverPolygons.length; idx++) {
        const rp = city.riverPolygons[idx];
        if (rp.length >= 3 && pointInPoly2D(pt, rp)) {
          return { kind: 'river', id: `river_${idx}` };
        }
      }
      if (city.hasCoastalWater && city.waterPolygon.length >= 3 && pointInPoly2D(pt, city.waterPolygon)) {
        return { kind: 'water', id: 'coastal_water' };
      }

      // 9B. Outlined Ward Blocks in Outline Only mode -> inspect enclosing neighborhood district
      if (outlineOnly && (city.districts || []).length > 0) {
        for (const wb of city.wardBlocks || []) {
          if (wb.polygon.length >= 3 && pointInPoly2D(pt, wb.polygon)) {
            let bestDist = Infinity;
            let bestDistrict = city.districts[0];
            for (const d of city.districts) {
              const dd = Math.hypot(d.center.x - pt.x, d.center.y - pt.y);
              if (dd < bestDist) {
                bestDist = dd;
                bestDistrict = d;
              }
            }
            if (bestDistrict) {
              return { kind: 'district', id: bestDistrict.id };
            }
          }
        }
      }

      // 10. Parish Fields, Orchards & Pastures
      for (const f of city.fields) {
        if (f.polygon.length >= 3 && pointInPoly2D(pt, f.polygon)) {
          return { kind: 'field', id: f.id };
        }
      }

      return null;
    },
    [city, findSlotAtPoint, showDistrictNames, outlineOnly]
  );

  const handleCanvasToolClick = useCallback(
    (pt: Point2D) => {
      if (!city || !liveBurg) return;
      if (pt.x < 8 || pt.x > city.width - 8 || pt.y < 8 || pt.y > city.height - 8) return;

      if (brushTool === 'inspect' || !canEditCity) {
        const hit = findFeatureAtPoint(pt);
        setSelectedFeature(hit);
        if (hit) {
          setRightTab('inspect');
        }
        return;
      }

      if (!onUpdateWorld) return;
      const cfg = liveBurg.cityPlanConfig || {};

      if (brushTool === 'grove') {
        const prev = cfg.customGroves || [];
        const cluster = [
          { x: pt.x, y: pt.y, r: 7.5 },
          { x: pt.x + 8, y: pt.y - 5, r: 6 },
          { x: pt.x - 7, y: pt.y + 6, r: 5.5 },
        ];
        patchCityConfig({
          showFoliage: true,
          customGroves: [...prev, ...cluster],
        });
        return;
      }

      if (brushTool === 'plaza') {
        const prev = cfg.customPlazas || [];
        patchCityConfig({
          customPlazas: [...prev, { x: Math.round(pt.x), y: Math.round(pt.y), r: 19 }],
        });
        return;
      }

      if (brushTool === 'building') {
        const prev = cfg.customBuildings || [];
        const dims =
          buildingKind === 'living_quarters'
            ? { w: 24, h: 17 }
            : buildingKind === 'hall'
            ? { w: 26, h: 13 }
            : buildingKind === 'warehouse'
            ? { w: 22, h: 11 }
            : buildingKind === 'tower'
            ? { w: 13, h: 13 }
            : { w: 15, h: 9 };
        patchCityConfig({
          customBuildings: [
            ...prev,
            {
              id: `cb_${Date.now()}_${Math.floor(Math.random() * 999)}`,
              x: Math.round(pt.x),
              y: Math.round(pt.y),
              w: dims.w,
              h: dims.h,
              angle: (buildingAngleDeg * Math.PI) / 180,
              kind: buildingKind,
            },
          ],
        });
        return;
      }

      if (brushTool === 'pin') {
        const prev = cfg.customPins || [];
        const label = pinLabelDraft.trim() || 'City Landmark';
        patchCityConfig({
          customPins: [
            ...prev,
            {
              id: `cpin_${Date.now()}_${Math.floor(Math.random() * 999)}`,
              x: Math.round(pt.x),
              y: Math.round(pt.y),
              label,
              kind: pinKind,
            },
          ],
        });
        setShowLabels(true);
        return;
      }

      if (brushTool === 'erase') {
        const rThresh = 24;
        const customGroves = (cfg.customGroves || []).filter(
          (g) => Math.hypot(g.x - pt.x, g.y - pt.y) > rThresh
        );
        const customPlazas = (cfg.customPlazas || []).filter(
          (p) => Math.hypot(p.x - pt.x, p.y - pt.y) > rThresh
        );
        const customBuildings = (cfg.customBuildings || []).filter(
          (b) => Math.hypot(b.x - pt.x, b.y - pt.y) > rThresh
        );
        const customPins = (cfg.customPins || []).filter(
          (p) => Math.hypot(p.x - pt.x, p.y - pt.y) > rThresh
        );
        patchCityConfig({
          customGroves,
          customPlazas,
          customBuildings,
          customPins,
        });
      }
    },
    [
      city,
      liveBurg,
      brushTool,
      canEditCity,
      findFeatureAtPoint,
      onUpdateWorld,
      patchCityConfig,
      buildingKind,
      buildingAngleDeg,
      pinLabelDraft,
      pinKind,
    ]
  );

  // Redraw Interactive Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !city || !isOpen) return;
    const parent = canvas.parentElement;
    if (parent) {
      const dpr = window.devicePixelRatio || 1;
      const w = Math.max(400, Math.floor(parent.clientWidth * dpr));
      const h = Math.max(320, Math.floor(parent.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const theme = CITY_STYLE_THEMES[stylePreset] || CITY_STYLE_THEMES.vellum;
    ctx.fillStyle = theme.isDark ? '#06121e' : '#0c0a09';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const baseScale = Math.min(canvas.width / city.width, canvas.height / city.height);
    const effScale = baseScale * zoom;
    const ox = (canvas.width - city.width * effScale) * 0.5 + pan.x;
    const oy = (canvas.height - city.height * effScale) * 0.5 + pan.y;

    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(effScale, effScale);
    renderCityBlueprint(ctx, city, {
      lens,
      stylePreset,
      showLabels,
      showWaterNames,
      showGrid,
      showEmptyPlots,
      showDistrictNames,
      showStreetLabels,
      showWaterworks,
      showCartouche,
      showFoliage,
      outlineOnly,
      hoveredSlotId,
      selectedSlotId,
      hoveredFeature,
      selectedFeature,
      isExport: false,
    });
    ctx.restore();
  }, [
    city,
    isOpen,
    zoom,
    pan,
    lens,
    stylePreset,
    showLabels,
    showWaterNames,
    showGrid,
    showEmptyPlots,
    showDistrictNames,
    showStreetLabels,
    showWaterworks,
    showCartouche,
    showFoliage,
    outlineOnly,
    hoveredSlotId,
    selectedSlotId,
    hoveredFeature,
    selectedFeature,
  ]);

  const handleExportPng = async () => {
    if (!city) return;
    try {
      const theme = CITY_STYLE_THEMES[stylePreset] || CITY_STYLE_THEMES.vellum;
      const outW = 2400;
      const outH = 1540;
      const mapAreaW = 1780;
      const off = document.createElement('canvas');
      off.width = outW;
      off.height = outH;
      const ctx = off.getContext('2d');
      if (!ctx) {
        onNotify?.('Unable to initialize canvas export context.');
        return;
      }

      ctx.fillStyle = theme.frameBg;
      ctx.fillRect(0, 0, outW, outH);

      const pad = 42;
      const availW = mapAreaW - pad * 2;
      const availH = outH - pad * 2;
      const s = Math.min(availW / city.width, availH / city.height);
      const mx = pad + (availW - city.width * s) * 0.5;
      const my = pad + (availH - city.height * s) * 0.5;

      ctx.save();
      ctx.translate(mx, my);
      ctx.scale(s, s);
      renderCityBlueprint(ctx, city, {
        lens,
        stylePreset,
        showLabels: true,
        showWaterNames,
        showGrid,
        showEmptyPlots: false,
        showDistrictNames,
        showStreetLabels,
        showWaterworks,
        showCartouche: true,
        showFoliage,
        outlineOnly,
        hoveredSlotId: null,
        selectedSlotId: null,
        isExport: true,
      });
      ctx.restore();

      ctx.strokeStyle = theme.frameStroke;
      ctx.lineWidth = 4;
      ctx.strokeRect(pad - 6, pad - 6, mapAreaW - pad * 2 + 12, outH - pad * 2 + 12);
      ctx.strokeStyle = theme.frameAccent;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(pad, pad, mapAreaW - pad * 2, outH - pad * 2);

      // Scale Bar
      const sbX = pad + 36;
      const sbY = outH - pad - 34;
      const barPx = Math.round(100 * s);
      ctx.fillStyle = theme.isDark ? 'rgba(12, 31, 49, 0.9)' : 'rgba(235, 224, 198, 0.9)';
      ctx.fillRect(sbX - 12, sbY - 26, barPx * 2 + 34, 42);
      ctx.strokeStyle = theme.frameStroke;
      ctx.lineWidth = 1.2;
      ctx.strokeRect(sbX - 12, sbY - 26, barPx * 2 + 34, 42);

      ctx.fillStyle = theme.ink;
      ctx.fillRect(sbX, sbY, barPx, 6);
      ctx.strokeRect(sbX, sbY, barPx * 2, 6);
      ctx.font = 'bold 13px monospace';
      ctx.textAlign = 'left';
      ctx.fillText('0', sbX - 2, sbY - 8);
      ctx.fillText(`${city.scaleFeetPer100Units} ft`, sbX + barPx - 20, sbY - 8);
      ctx.fillText(`${city.scaleFeetPer100Units * 2} ft`, sbX + barPx * 2 - 24, sbY - 8);

      // Right Side Legend Panel
      const legX = mapAreaW + 18;
      const legW = outW - legX - 42;
      ctx.fillStyle = theme.frameBg;
      ctx.fillRect(legX, pad - 6, legW, outH - pad * 2 + 12);
      ctx.strokeStyle = theme.frameStroke;
      ctx.lineWidth = 3;
      ctx.strokeRect(legX, pad - 6, legW, outH - pad * 2 + 12);

      let cursorY = pad + 42;
      ctx.fillStyle = theme.ink;
      ctx.font = 'bold 34px Cinzel, Georgia, serif';
      ctx.textAlign = 'left';
      ctx.fillText(city.burgName, legX + 26, cursorY);
      cursorY += 28;

      ctx.fillStyle = theme.inkMuted;
      ctx.font = 'italic 17px Lora, Georgia, serif';
      ctx.fillText(
        `${city.settlementType} · Pop. ${city.population.toLocaleString()} · Year ${world.currentYear}`,
        legX + 26,
        cursorY
      );
      cursorY += 22;
      ctx.font = '14px Lora, Georgia, serif';
      ctx.fillText(
        `${city.geographicArchetype} · ${city.biomeName} (${city.elevationMeters}m) · ${city.waterBodyName || city.waterFeatureLabel}`,
        legX + 26,
        cursorY
      );
      cursorY += 18;

      ctx.beginPath();
      ctx.moveTo(legX + 26, cursorY);
      ctx.lineTo(legX + legW - 26, cursorY);
      ctx.strokeStyle = theme.frameAccent;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      cursorY += 32;

      ctx.fillStyle = theme.ink;
      ctx.font = 'bold 20px Cinzel, Georgia, serif';
      ctx.fillText('Keyed Landmarks & Wards', legX + 26, cursorY);
      cursorY += 34;

      if (city.legend.length === 0) {
        ctx.fillStyle = theme.inkMuted;
        ctx.font = 'italic 16px Lora, Georgia, serif';
        ctx.fillText('Unfortified open frontier settlement.', legX + 26, cursorY);
      } else {
        for (const entry of city.legend) {
          ctx.beginPath();
          ctx.arc(legX + 42, cursorY - 5, 14, 0, Math.PI * 2);
          ctx.fillStyle = entry.kind === 'pin' ? '#7c2d12' : '#29221a';
          ctx.fill();
          ctx.strokeStyle = theme.frameAccent;
          ctx.lineWidth = 2;
          ctx.stroke();

          ctx.fillStyle = '#fef3c7';
          ctx.font = 'bold 14px monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(entry.number), legX + 42, cursorY - 4.5);

          ctx.textAlign = 'left';
          ctx.textBaseline = 'alphabetic';
          ctx.fillStyle = theme.ink;
          ctx.font = 'bold 17px Cinzel, Georgia, serif';
          ctx.fillText(entry.title, legX + 68, cursorY - 2);

          ctx.fillStyle = theme.inkMuted;
          ctx.font = '14px Lora, Georgia, serif';
          ctx.fillText(entry.subtitle, legX + 68, cursorY + 18);
          cursorY += 62;
        }
      }

      ctx.strokeStyle = theme.frameStroke;
      ctx.lineWidth = 5;
      ctx.strokeRect(18, 18, outW - 36, outH - 36);

      const url = off.toDataURL('image/png');
      const filename = `${city.burgName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${stylePreset}_city_plan.png`;
      if (window.desktopAPI?.exportImage) {
        const res = await window.desktopAPI.exportImage(filename, url, 'png');
        if (res.ok) onNotify?.(`Exported ${theme.name} PNG map for ${city.burgName}.`);
      } else {
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        onNotify?.(`Exported ${theme.name} PNG map for ${city.burgName}.`);
      }
    } catch (err) {
      onNotify?.(
        `City plan export failed: ${err instanceof Error ? err.message : 'unexpected canvas error'}.`
      );
    }
  };

  const handleExportSvg = async () => {
    if (!city) return;
    try {
      const svgText = generateCityBlueprintSvg(
        city,
        {
          lens,
          stylePreset,
          showLabels: true,
          showWaterNames,
          showGrid,
          showEmptyPlots: false,
          showDistrictNames,
          showStreetLabels,
          showWaterworks,
          showCartouche: true,
          showFoliage,
          outlineOnly,
          hoveredSlotId: null,
          selectedSlotId: null,
          isExport: true,
        },
        world.currentYear
      );
      const filename = `${city.burgName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${stylePreset}_city_plan.svg`;
      if (window.desktopAPI?.exportImage) {
        const res = await window.desktopAPI.exportImage(filename, svgText, 'svg');
        if (res.ok) onNotify?.(`Exported vector SVG map for ${city.burgName}.`);
      } else {
        const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
        onNotify?.(`Exported vector SVG map for ${city.burgName}.`);
      }
    } catch (err) {
      onNotify?.(
        `SVG export failed: ${err instanceof Error ? err.message : 'unexpected error'}.`
      );
    }
  };

  if (!isOpen || !liveBurg || !city) return null;

  const wallLabel =
    city.fortLevel === 0
      ? 'Open Town'
      : city.fortLevel === 1
      ? 'Timber Palisade'
      : city.fortLevel === 2
      ? 'Stone Curtain Wall'
      : 'Concentric Star Bastions';
  const worldRouteCount = city.tradeCorridors.filter((c) => c.kind !== 'Parish Road').length;
  const customEditCount =
    (planConfig.customGroves?.length || 0) +
    (planConfig.customPlazas?.length || 0) +
    (planConfig.customBuildings?.length || 0) +
    (planConfig.customPins?.length || 0);

  const modalNode = (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-0 sm:p-3 lg:p-4"
      onClick={onClose}
    >
      <div
        className="flex flex-col w-full max-w-[1440px] h-full sm:h-[94vh] sm:rounded-lg border-0 sm:border border-stone-800 bg-stone-950 text-stone-100 overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar */}
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2 border-b border-stone-800 px-3 sm:px-4 py-2 sm:py-2.5 shrink-0">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-2.5 min-w-0">
              {isBuilderMode && onOpenHeraldryStudio ? (
                <button
                  type="button"
                  onClick={() =>
                    onOpenHeraldryStudio({
                      kind: 'burg',
                      id: liveBurg.id,
                      label: liveBurg.name,
                      initialCoatOfArms: liveBurg.coatOfArms,
                    })
                  }
                  title="Edit Settlement Civic Arms"
                  className="shrink-0 rounded hover:ring-2 hover:ring-amber-400/60 transition-all cursor-pointer"
                >
                  <HeraldryShield
                    coatOfArms={liveBurg.coatOfArms || liveCounty?.coatOfArms || liveRealm?.heraldry}
                    seed={`burg_${liveBurg.id}_${liveBurg.name}`}
                    size={28}
                  />
                </button>
              ) : (
                <HeraldryShield
                  coatOfArms={liveBurg.coatOfArms || liveCounty?.coatOfArms || liveRealm?.heraldry}
                  seed={`burg_${liveBurg.id}_${liveBurg.name}`}
                  size={28}
                />
              )}
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  {isBuilderMode && isRenamingBurg ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={burgNameDraft}
                        onChange={(e) => setBurgNameDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleSaveBurgRename();
                          else if (e.key === 'Escape') {
                            setBurgNameDraft(liveBurg.name);
                            setIsRenamingBurg(false);
                          }
                        }}
                        autoFocus
                        className="px-2 py-0.5 rounded border border-amber-500/70 bg-stone-900 font-cinzel text-sm font-bold text-amber-100 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleSaveBurgRename}
                        className="p-1 rounded border border-emerald-600/60 bg-emerald-700/30 text-emerald-200 hover:bg-emerald-700/50 cursor-pointer"
                        title="Save Settlement Name"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setBurgNameDraft(liveBurg.name);
                          setIsRenamingBurg(false);
                        }}
                        className="p-1 rounded border border-stone-700 bg-stone-900 text-stone-300 hover:bg-stone-800 cursor-pointer"
                        title="Cancel"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <h2 className="font-cinzel text-sm sm:text-base font-bold text-stone-100 truncate">
                        {city.burgName} — City Plan
                      </h2>
                      {canEditCity && (
                        <button
                          type="button"
                          onClick={() => {
                            setBurgNameDraft(liveBurg.name);
                            setIsRenamingBurg(true);
                          }}
                          className="p-1 rounded text-stone-400 hover:text-amber-300 hover:bg-stone-900 cursor-pointer shrink-0"
                          title="Rename Settlement"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {city.devastation > 0 && (
                        <span className="flex items-center gap-1 text-xs font-mono tabular-nums text-rose-400 shrink-0">
                          <Flame className="w-3.5 h-3.5 shrink-0" />
                          {city.devastation}%
                        </span>
                      )}
                    </>
                  )}
                </div>
                <div className="text-[11px] font-mono tabular-nums text-stone-400 truncate">
                  {city.settlementType} · Pop. {city.population.toLocaleString()} · {wallLabel}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="lg:hidden flex items-center justify-center p-2 rounded border border-stone-800 bg-stone-900 text-stone-300 hover:bg-stone-800 hover:text-white cursor-pointer shrink-0"
              aria-label="Close city plan"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0 pb-0.5 lg:pb-0">
            {canEditCity && (
              <button
                type="button"
                onClick={handleRandomizeCity}
                className="flex items-center gap-1 rounded border border-amber-500/50 bg-amber-600/20 px-2.5 py-1.5 sm:py-1 text-xs font-medium text-amber-200 hover:bg-amber-600/35 cursor-pointer whitespace-nowrap shrink-0"
                title="Randomize street layout & district arrangement"
              >
                <Shuffle className="w-3.5 h-3.5 shrink-0" />
                <span>Randomize City</span>
              </button>
            )}
            {canEditCity && (
              <button
                type="button"
                onClick={handleRandomizeBurgArms}
                className="flex items-center gap-1 rounded border border-stone-800 bg-stone-900 px-2.5 py-1.5 sm:py-1 text-xs text-amber-300 hover:bg-stone-800 cursor-pointer whitespace-nowrap shrink-0"
                title="Randomize Civic Coat of Arms"
              >
                <Dices className="w-3.5 h-3.5 shrink-0" />
                <span>Randomize Arms</span>
              </button>
            )}
            {isBuilderMode && onOpenHeraldryStudio && (
              <button
                type="button"
                onClick={() =>
                  onOpenHeraldryStudio({
                    kind: 'burg',
                    id: liveBurg.id,
                    label: liveBurg.name,
                    initialCoatOfArms: liveBurg.coatOfArms,
                  })
                }
                className="rounded border border-stone-800 bg-stone-900 px-2.5 py-1.5 sm:py-1 text-xs text-amber-300 hover:bg-stone-800 cursor-pointer whitespace-nowrap shrink-0"
              >
                Edit Arms
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowLabels((v) => !v)}
              className={`rounded border px-2.5 py-1.5 sm:py-1 text-xs cursor-pointer whitespace-nowrap shrink-0 ${
                showLabels
                  ? 'border-amber-500/60 bg-amber-600/20 text-amber-200'
                  : 'border-stone-800 bg-stone-900 text-stone-400'
              }`}
            >
              Labels
            </button>
            <button
              type="button"
              onClick={() => setShowWaterNames((v) => !v)}
              className={`rounded border px-2.5 py-1.5 sm:py-1 text-xs cursor-pointer whitespace-nowrap shrink-0 ${
                showWaterNames
                  ? 'border-sky-500/60 bg-sky-600/20 text-sky-200'
                  : 'border-stone-800 bg-stone-900 text-stone-400'
              }`}
              title="Toggle water body names on the city plan (off by default)"
            >
              Water Names
            </button>
            <button
              type="button"
              onClick={() => setShowEmptyPlots((v) => !v)}
              className={`rounded border px-2.5 py-1.5 sm:py-1 text-xs cursor-pointer whitespace-nowrap shrink-0 ${
                showEmptyPlots
                  ? 'border-amber-500/60 bg-amber-600/20 text-amber-200'
                  : 'border-stone-800 bg-stone-900 text-stone-400'
              }`}
            >
              Plots
            </button>
            <button
              type="button"
              onClick={() => {
                setOutlineOnly((v) => {
                  const next = !v;
                  if (next && selectedFeature?.kind === 'house') {
                    setSelectedFeature(null);
                  }
                  if (next && hoveredFeature?.kind === 'house') {
                    setHoveredFeature(null);
                  }
                  return next;
                });
              }}
              className={`rounded border px-2.5 py-1.5 sm:py-1 text-xs cursor-pointer whitespace-nowrap shrink-0 ${
                outlineOnly
                  ? 'border-amber-500/60 bg-amber-600/20 text-amber-200'
                  : 'border-stone-800 bg-stone-900 text-stone-400'
              }`}
              title="View walls, roads, plazas, and wards without buildings"
            >
              Outline Only
            </button>
            <button
              type="button"
              onClick={() => setShowGrid((v) => !v)}
              className={`rounded border px-2.5 py-1.5 sm:py-1 text-xs cursor-pointer whitespace-nowrap shrink-0 ${
                showGrid
                  ? 'border-amber-500/60 bg-amber-600/20 text-amber-200'
                  : 'border-stone-800 bg-stone-900 text-stone-400'
              }`}
            >
              Grid
            </button>

            <div className="h-4 w-px bg-stone-800 mx-0.5 shrink-0" />

            <button
              type="button"
              onClick={handleExportPng}
              className="flex items-center gap-1.5 rounded border border-amber-500/60 bg-amber-600/25 px-2.5 py-1.5 sm:py-1 text-xs font-semibold text-amber-200 hover:bg-amber-600/40 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>PNG</span>
            </button>
            <button
              type="button"
              onClick={handleExportSvg}
              className="flex items-center gap-1.5 rounded border border-stone-700 bg-stone-900 px-2.5 py-1.5 sm:py-1 text-xs font-medium text-stone-200 hover:bg-stone-800 cursor-pointer whitespace-nowrap shrink-0"
              title="Export scalable vector city plan (.svg)"
            >
              <FileCode2 className="w-3.5 h-3.5 shrink-0 text-amber-300" />
              <span>SVG</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="hidden lg:flex items-center gap-1 rounded border border-stone-800 bg-stone-900 px-2.5 py-1 text-xs text-stone-300 hover:bg-stone-800 hover:text-white cursor-pointer whitespace-nowrap shrink-0"
            >
              <X className="w-3.5 h-3.5 shrink-0" />
              <span>Close</span>
            </button>
          </div>
        </div>

        {/* Geographic Readout & Inspection Lens Bar */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-1.5 border-b border-stone-800 bg-stone-900/55 px-3 sm:px-4 py-1.5 text-[11px] shrink-0">
          <div className="flex items-center gap-x-2 text-stone-300 font-mono tabular-nums overflow-x-auto no-scrollbar whitespace-nowrap">
            <span className="text-amber-200 font-sans font-medium shrink-0">
              {city.geographicArchetype} · {city.biomeName}
            </span>
            <span className="text-stone-600 shrink-0">·</span>
            <span className="shrink-0">
              {city.elevationMeters}m ({city.reliefLabel}) · {city.slopeGradePct}% {city.slopeAspectLabel}
            </span>
            <span className="text-stone-600 shrink-0">·</span>
            <span className="text-sky-300 font-medium shrink-0">
              {city.waterBodyName && !city.waterFeatureLabel.includes(city.waterBodyName)
                ? `${city.waterFeatureLabel} · ${city.waterBodyName}`
                : city.waterFeatureLabel}
            </span>
            <span className="text-stone-600 shrink-0">·</span>
            <span className="shrink-0">
              {worldRouteCount} Trade {worldRouteCount === 1 ? 'Corridor' : 'Corridors'}
            </span>
            <span className="text-stone-600 shrink-0">·</span>
            <span className="shrink-0">
              {city.urbanDensityLabel} (Dev {city.development})
            </span>
          </div>

          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar shrink-0">
            {(
              [
                { id: 'standard', label: 'Standard', icon: MapIcon },
                { id: 'topography', label: 'Topography', icon: Mountain },
                { id: 'trade', label: 'Trade', icon: Route },
                { id: 'defense', label: 'Defense', icon: Shield },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = lens === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setLens(item.id)}
                  className={`flex items-center gap-1 rounded border px-2 py-1 sm:py-0.5 text-[11px] font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-amber-500/70 bg-amber-600/25 text-amber-200'
                      : 'border-stone-800 bg-stone-950/70 text-stone-400 hover:text-stone-200'
                  }`}
                >
                  <Icon className="w-3 h-3 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Handheld Pane Switcher (< lg screens only) */}
        <div className="grid grid-cols-2 lg:hidden border-b border-stone-800 bg-stone-950 shrink-0">
          <button
            type="button"
            onClick={() => setMobilePane('map')}
            className={`py-2 text-xs font-semibold border-b-2 cursor-pointer flex items-center justify-center gap-1.5 ${
              mobilePane === 'map'
                ? 'border-amber-500 text-amber-200 bg-stone-900/60'
                : 'border-transparent text-stone-400'
            }`}
          >
            <MapIcon className="w-3.5 h-3.5" />
            <span>City Map</span>
          </button>
          <button
            type="button"
            onClick={() => setMobilePane('panel')}
            className={`py-2 text-xs font-semibold border-b-2 cursor-pointer flex items-center justify-center gap-1.5 ${
              mobilePane === 'panel'
                ? 'border-amber-500 text-amber-200 bg-stone-900/60'
                : 'border-transparent text-stone-400'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>{selectedDetails ? `Inspect: ${selectedDetails.title}` : 'Inspector & Slots'}</span>
          </button>
        </div>

        {/* Workspace Split */}
        <div className="flex-1 min-h-0 flex flex-col lg:grid lg:grid-cols-[1fr_400px] xl:grid-cols-[1fr_430px]">
          {/* Left: Interactive City Plan & Dedicated Builder/Telemetry Bars (Zero Overlapping Map HUD) */}
          <div
            className={`${
              mobilePane === 'map' ? 'flex' : 'hidden lg:flex'
            } flex-1 flex-col min-h-0 bg-stone-950`}
          >
            {/* Dedicated Builder Brush Bar Above Canvas (Never Covers Buildings or Cartouche) */}
            {canEditCity && (
              <div className="shrink-0 border-b border-stone-800 bg-stone-900/80 px-3 py-1.5 flex flex-wrap items-center gap-1.5">
                <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                  {(
                    [
                      { id: 'inspect', label: 'Inspect', icon: MousePointer2 },
                      { id: 'grove', label: 'Grove', icon: Trees },
                      { id: 'building', label: 'Building', icon: Building2 },
                      { id: 'plaza', label: 'Square', icon: CircleDot },
                      { id: 'pin', label: 'Marker', icon: MapPin },
                      { id: 'erase', label: 'Erase', icon: Eraser },
                    ] as const
                  ).map((tool) => {
                    const Icon = tool.icon;
                    const active = brushTool === tool.id;
                    return (
                      <button
                        key={tool.id}
                        type="button"
                        onClick={() => setBrushTool(tool.id)}
                        className={`flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                          active
                            ? tool.id === 'erase'
                              ? 'bg-rose-600/30 text-rose-200 border border-rose-500/60'
                              : 'bg-amber-600/30 text-amber-200 border border-amber-500/60'
                            : 'text-stone-300 hover:bg-stone-800/80 border border-stone-800 bg-stone-950/60'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{tool.label}</span>
                      </button>
                    );
                  })}
                </div>

                {brushTool === 'building' && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] pl-1 border-l border-stone-800">
                    {(
                      [
                        ['living_quarters', 'Quarters'],
                        ['townhouse', 'House'],
                        ['hall', 'Hall'],
                        ['warehouse', 'Depot'],
                        ['tower', 'Tower'],
                      ] as const
                    ).map(([k, lbl]) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setBuildingKind(k)}
                        className={`rounded px-2 py-0.5 cursor-pointer whitespace-nowrap shrink-0 ${
                          buildingKind === k
                            ? 'bg-amber-600/30 text-amber-200 border border-amber-500/50'
                            : 'text-stone-300 bg-stone-950 border border-stone-800'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                    <label className="flex items-center gap-1 text-stone-400 font-mono tabular-nums ml-1">
                      <span>{buildingAngleDeg}°</span>
                      <input
                        type="range"
                        min={0}
                        max={165}
                        step={15}
                        value={buildingAngleDeg}
                        onChange={(e) => setBuildingAngleDeg(Number(e.target.value))}
                        className="w-16 accent-amber-500"
                      />
                    </label>
                  </div>
                )}

                {brushTool === 'pin' && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] pl-1 border-l border-stone-800">
                    <input
                      type="text"
                      value={pinLabelDraft}
                      onChange={(e) => setPinLabelDraft(e.target.value)}
                      placeholder="Marker name..."
                      className="w-32 sm:w-36 rounded border border-stone-700 bg-stone-950 px-2 py-0.5 text-xs text-stone-100 focus:border-amber-500 focus:outline-none"
                    />
                    <select
                      value={pinKind}
                      onChange={(e) => setPinKind(e.target.value as CustomCityPin['kind'])}
                      className="rounded border border-stone-700 bg-stone-950 px-1.5 py-0.5 text-xs text-stone-200 focus:outline-none"
                    >
                      <option value="tavern">Tavern</option>
                      <option value="landmark">Landmark</option>
                      <option value="shrine">Shrine</option>
                      <option value="dock">Dock</option>
                      <option value="park">Garden</option>
                    </select>
                  </div>
                )}
              </div>
            )}

            {/* Clean Unobstructed Map Canvas Viewport */}
            <div className="relative flex-1 min-h-[260px] bg-stone-950 overflow-hidden">
              <canvas
                ref={canvasRef}
                className={`w-full h-full block touch-none ${
                  brushTool === 'inspect'
                    ? hoveredFeature
                      ? 'cursor-pointer active:cursor-grabbing'
                      : 'cursor-grab active:cursor-grabbing'
                    : 'cursor-crosshair'
                }`}
                onWheel={(e) => {
                  e.preventDefault();
                  const factor = e.deltaY < 0 ? 1.12 : 0.89;
                  setZoom((prev) =>
                    Math.max(0.55, Math.min(4.0, Math.round(prev * factor * 100) / 100))
                  );
                }}
                onMouseDown={(e) => {
                  dragRef.current = {
                    active: true,
                    moved: false,
                    lastX: e.clientX,
                    lastY: e.clientY,
                  };
                }}
                onMouseMove={(e) => {
                  if (dragRef.current.active) {
                    const dx = e.clientX - dragRef.current.lastX;
                    const dy = e.clientY - dragRef.current.lastY;
                    if (Math.abs(dx) > 2 || Math.abs(dy) > 2) {
                      dragRef.current.moved = true;
                    }
                    dragRef.current.lastX = e.clientX;
                    dragRef.current.lastY = e.clientY;
                    const dpr = window.devicePixelRatio || 1;
                    setPan((prev) => ({ x: prev.x + dx * dpr, y: prev.y + dy * dpr }));
                    return;
                  }
                  const pt = clientToLogical(e.clientX, e.clientY);
                  if (!pt) return;
                  setHoveredFeature(findFeatureAtPoint(pt));
                }}
                onMouseUp={(e) => {
                  const wasMoved = dragRef.current.moved;
                  dragRef.current.active = false;
                  if (!wasMoved) {
                    const pt = clientToLogical(e.clientX, e.clientY);
                    if (!pt) return;
                    handleCanvasToolClick(pt);
                  }
                }}
                onMouseLeave={() => {
                  dragRef.current.active = false;
                  setHoveredFeature(null);
                }}
                onTouchStart={(e) => {
                  if (e.touches.length !== 1) return;
                  const t = e.touches[0];
                  dragRef.current = {
                    active: true,
                    moved: false,
                    lastX: t.clientX,
                    lastY: t.clientY,
                  };
                }}
                onTouchMove={(e) => {
                  if (!dragRef.current.active || e.touches.length !== 1) return;
                  const t = e.touches[0];
                  const dx = t.clientX - dragRef.current.lastX;
                  const dy = t.clientY - dragRef.current.lastY;
                  if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
                    dragRef.current.moved = true;
                  }
                  dragRef.current.lastX = t.clientX;
                  dragRef.current.lastY = t.clientY;
                  const dpr = window.devicePixelRatio || 1;
                  setPan((prev) => ({ x: prev.x + dx * dpr, y: prev.y + dy * dpr }));
                }}
                onTouchEnd={(e) => {
                  const wasMoved = dragRef.current.moved;
                  dragRef.current.active = false;
                  if (!wasMoved && e.changedTouches.length === 1) {
                    const t = e.changedTouches[0];
                    const pt = clientToLogical(t.clientX, t.clientY);
                    if (pt) handleCanvasToolClick(pt);
                  }
                }}
              />

              {/* Compact Canvas Zoom Controls (Top-Right Edge Only) */}
              <div className="absolute top-2.5 right-2.5 flex items-center gap-0.5 rounded border border-stone-800 bg-stone-950/90 p-0.5 shadow-lg">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(4.0, Math.round(z * 1.2 * 100) / 100))}
                  className="p-2 sm:p-1.5 rounded text-stone-300 hover:bg-stone-800 cursor-pointer"
                  title="Zoom In"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.55, Math.round(z * 0.82 * 100) / 100))}
                  className="p-2 sm:p-1.5 rounded text-stone-300 hover:bg-stone-800 cursor-pointer"
                  title="Zoom Out"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setZoom(1.0);
                    setPan({ x: 0, y: 0 });
                  }}
                  className="p-2 sm:p-1.5 rounded text-stone-300 hover:bg-stone-800 cursor-pointer"
                  title="Reset View"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Dedicated Telemetry Status Bar Below Canvas (Never Covers City Map) */}
            <div className="shrink-0 border-t border-stone-800 bg-stone-900/80 px-3 py-1.5 text-xs flex items-center justify-between gap-3">
              {brushTool !== 'inspect' ? (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                  <span className="font-semibold text-amber-200 shrink-0">
                    {brushTool === 'grove'
                      ? 'Plant Woodland Grove'
                      : brushTool === 'building'
                      ? `Place ${buildingKind === 'living_quarters' ? 'Living Quarters' : buildingKind.charAt(0).toUpperCase() + buildingKind.slice(1)}`
                      : brushTool === 'plaza'
                      ? 'Carve Cobblestone Square'
                      : brushTool === 'pin'
                      ? `Place Marker: "${pinLabelDraft.trim() || 'City Landmark'}"`
                      : 'Erase Custom City Feature'}
                  </span>
                  <span className="text-[11px] text-stone-400 truncate">
                    Tap map to apply · Drag to pan · Scroll to zoom
                  </span>
                </div>
              ) : hoveredDetails ? (
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 min-w-0">
                  <span className="font-semibold text-amber-200 shrink-0">{hoveredDetails.title}</span>
                  <span className="text-[11px] font-mono tabular-nums text-stone-200 truncate">
                    {hoveredDetails.hoverResidentLine}
                  </span>
                  <span className="hidden sm:inline text-[11px] text-stone-400 shrink-0">
                    · {hoveredDetails.districtName}
                  </span>
                </div>
              ) : selectedDetails ? (
                <div className="flex items-center justify-between gap-2 w-full min-w-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-semibold text-amber-200 shrink-0">{selectedDetails.title}</span>
                    <span className="text-[11px] font-mono tabular-nums text-stone-300 truncate">
                      {selectedDetails.hoverResidentLine}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setRightTab('inspect');
                      setMobilePane('panel');
                    }}
                    className="lg:hidden px-2 py-0.5 rounded bg-amber-600/25 border border-amber-500/50 text-amber-200 text-[11px] font-medium shrink-0 cursor-pointer"
                  >
                    Details →
                  </button>
                </div>
              ) : (
                <div className="text-[11px] text-stone-400 truncate">
                  Hover or tap any house, living quarter, district, gatehouse, ship, road, or field to inspect residents
                </div>
              )}
            </div>
          </div>

          {/* Right: Inspect (Residents & Details), Map Style (Builder), Ward Slots & Keyed Legend */}
          <div
            className={`${
              mobilePane === 'panel' ? 'flex' : 'hidden lg:flex'
            } flex-1 lg:flex-initial flex-col border-t lg:border-t-0 lg:border-l border-stone-800 bg-stone-950 min-h-0`}
          >
            <div className={`grid ${isBuilderMode ? 'grid-cols-4' : 'grid-cols-3'} border-b border-stone-800 shrink-0`}>
              <button
                type="button"
                onClick={() => setRightTab('inspect')}
                className={`flex items-center justify-center gap-1 py-2.5 px-1 text-xs font-semibold border-b-2 cursor-pointer whitespace-nowrap ${
                  rightTab === 'inspect'
                    ? 'border-amber-500 text-amber-300 bg-stone-900/50'
                    : 'border-transparent text-stone-400 hover:text-stone-200'
                }`}
              >
                <Users className="w-3.5 h-3.5 shrink-0" />
                <span>Inspect</span>
              </button>
              {isBuilderMode && (
                <button
                  type="button"
                  onClick={() => setRightTab('aesthetics')}
                  className={`flex items-center justify-center gap-1 py-2.5 px-1 text-xs font-semibold border-b-2 cursor-pointer whitespace-nowrap ${
                    rightTab === 'aesthetics'
                      ? 'border-amber-500 text-amber-300 bg-stone-900/50'
                      : 'border-transparent text-stone-400 hover:text-stone-200'
                  }`}
                >
                  <Palette className="w-3.5 h-3.5 shrink-0" />
                  <span>Style</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setRightTab('blueprint')}
                className={`flex items-center justify-center gap-1 py-2.5 px-1 text-xs font-semibold border-b-2 cursor-pointer whitespace-nowrap ${
                  rightTab === 'blueprint'
                    ? 'border-amber-500 text-amber-300 bg-stone-900/50'
                    : 'border-transparent text-stone-400 hover:text-stone-200'
                }`}
              >
                <Layers className="w-3.5 h-3.5 shrink-0" />
                <span>Slots</span>
              </button>
              <button
                type="button"
                onClick={() => setRightTab('legend')}
                className={`flex items-center justify-center gap-1 py-2.5 px-1 text-xs font-semibold border-b-2 cursor-pointer whitespace-nowrap ${
                  rightTab === 'legend'
                    ? 'border-amber-500 text-amber-300 bg-stone-900/50'
                    : 'border-transparent text-stone-400 hover:text-stone-200'
                }`}
              >
                <ScrollText className="w-3.5 h-3.5 shrink-0" />
                <span>Legend ({city.legend.length})</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3.5">
              {rightTab === 'inspect' ? (
                selectedDetails ? (
                  <div className="space-y-4">
                    {/* Selected Map Part Header */}
                    <div className="space-y-2 pb-3 border-b border-stone-800">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedFeature(null)}
                          className="flex items-center gap-1 text-[11px] font-medium text-stone-400 hover:text-amber-300 cursor-pointer whitespace-nowrap"
                        >
                          <ArrowLeft className="w-3 h-3 shrink-0" />
                          <span>City Overview</span>
                        </button>
                        {selectedDetails.linkedSlot && (
                          <button
                            type="button"
                            onClick={() => setRightTab('blueprint')}
                            className="rounded border border-amber-500/50 bg-amber-600/20 px-2 py-0.5 text-[11px] font-medium text-amber-200 hover:bg-amber-600/35 cursor-pointer whitespace-nowrap"
                          >
                            Manage in Slots
                          </button>
                        )}
                      </div>
                      <div>
                        <h3 className="font-cinzel text-sm font-bold text-amber-200 leading-snug">
                          {selectedDetails.title}
                        </h3>
                        <div className="text-[11px] text-stone-400 mt-0.5">
                          {selectedDetails.category} · {selectedDetails.districtName}
                        </div>
                      </div>
                      <p className="text-xs text-stone-300 leading-relaxed">
                        {selectedDetails.summary}
                      </p>
                    </div>

                    {/* Key Metrics Grid */}
                    <div className="grid grid-cols-2 gap-2">
                      {selectedDetails.metrics.map((m) => (
                        <div
                          key={m.label}
                          className="rounded border border-stone-800 bg-stone-900/55 px-2.5 py-1.5"
                        >
                          <div className="text-[10px] text-stone-400">{m.label}</div>
                          <div
                            className={`text-xs font-mono tabular-nums font-semibold mt-0.5 ${
                              m.tone === 'good'
                                ? 'text-emerald-300'
                                : m.tone === 'warn'
                                ? 'text-amber-300'
                                : m.tone === 'bad'
                                ? 'text-rose-400'
                                : 'text-stone-100'
                            }`}
                          >
                            {m.value}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Residents & Households */}
                    <div className="space-y-2 pt-3 border-t border-stone-800">
                      <div className="flex items-baseline justify-between gap-2">
                        <h4 className="text-xs font-semibold text-stone-200">
                          Residents &amp; Households
                        </h4>
                        <span className="text-[11px] font-mono tabular-nums text-amber-300">
                          {selectedDetails.residents.totalCount.toLocaleString()} souls
                          {selectedDetails.residents.households > 0
                            ? ` · ${selectedDetails.residents.households} ${
                                selectedDetails.residents.households === 1 ? 'household' : 'households'
                              }`
                            : ''}
                        </span>
                      </div>

                      {selectedDetails.residents.occupants.length === 0 ? (
                        <div className="rounded border border-stone-800 bg-stone-900/40 p-3 text-xs text-stone-400">
                          No permanent residents stationed at this unbuilt plot yet.
                        </div>
                      ) : (
                        <div className="border border-stone-800 rounded divide-y divide-stone-800 bg-stone-900/35">
                          {selectedDetails.residents.occupants.map((occ, i) => (
                            <div key={`${occ.name}_${i}`} className="px-2.5 py-2 space-y-0.5">
                              <div className="flex items-baseline justify-between gap-2">
                                <span className="text-xs font-medium text-stone-100">
                                  {occ.name}
                                </span>
                                <span className="text-xs font-mono tabular-nums text-amber-300 shrink-0">
                                  {occ.headcount.toLocaleString()}
                                </span>
                              </div>
                              <div className="text-[11px] text-stone-400">
                                {occ.occupation} · {occ.note}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {selectedDetails.residents.notableCharacters.length > 0 && (
                        <div className="space-y-1.5 pt-2">
                          <div className="text-[11px] font-semibold text-stone-300">
                            Notable Residents &amp; Lords
                          </div>
                          <div className="border border-stone-800 rounded divide-y divide-stone-800 bg-stone-900/35">
                            {selectedDetails.residents.notableCharacters.map((ch) => (
                              <div
                                key={ch.id}
                                className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs"
                              >
                                <div className="min-w-0">
                                  <div className="font-medium text-stone-100 truncate">
                                    {ch.name}
                                  </div>
                                  <div className="text-[11px] text-stone-400 truncate">
                                    {ch.title || ch.role}
                                    {(() => {
                                      const hLabel = formatHouseDisplayName(ch.houseName, ch.isNobleHouse);
                                      return hLabel !== 'Commoner' ? ` · ${hLabel}` : '';
                                    })()}
                                  </div>
                                </div>
                                <span className="text-[11px] font-mono tabular-nums text-stone-400 shrink-0">
                                  Age {ch.age}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Local Goods & Consumption */}
                    {selectedDetails.goods.length > 0 && (
                      <div className="space-y-1 pt-3 border-t border-stone-800">
                        <div className="text-[11px] font-semibold text-stone-300">
                          Key Goods &amp; Provisions
                        </div>
                        <div className="text-xs text-stone-400 leading-relaxed">
                          {selectedDetails.goods.join(' · ')}
                        </div>
                      </div>
                    )}
                  </div>
                ) : demographicsSummary ? (
                  <div className="space-y-4">
                    <div className="space-y-1 pb-2.5 border-b border-stone-800">
                      <h3 className="font-cinzel text-sm font-bold text-amber-200">
                        Residents &amp; Living Quarters
                      </h3>
                      <p className="text-[11px] text-stone-400 leading-snug">
                        Click any house, living quarter, district, gatehouse, ship, road, or field on the map to inspect its residents.
                      </p>
                    </div>

                    {/* City Vital Totals */}
                    <div className="grid grid-cols-2 gap-2">
                      <div className="rounded border border-stone-800 bg-stone-900/55 px-2.5 py-1.5">
                        <div className="text-[10px] text-stone-400">Population</div>
                        <div className="text-xs font-mono tabular-nums font-semibold text-stone-100 mt-0.5">
                          {demographicsSummary.totalPopulation.toLocaleString()}
                        </div>
                      </div>
                      <div className="rounded border border-stone-800 bg-stone-900/55 px-2.5 py-1.5">
                        <div className="text-[10px] text-stone-400">Living Standard &amp; Unrest</div>
                        <div className="text-xs font-mono tabular-nums font-semibold text-amber-300 mt-0.5">
                          {demographicsSummary.overallSol.toFixed(2)} · {demographicsSummary.overallUnrest}%
                        </div>
                      </div>
                      <div className="rounded border border-stone-800 bg-stone-900/55 px-2.5 py-1.5">
                        <div className="text-[10px] text-stone-400">Food Security</div>
                        <div
                          className={`text-xs font-mono tabular-nums font-semibold mt-0.5 ${
                            demographicsSummary.foodSecurity === 'FAMINE'
                              ? 'text-rose-400'
                              : demographicsSummary.foodSecurity === 'RATIONED'
                              ? 'text-amber-300'
                              : 'text-emerald-300'
                          }`}
                        >
                          {demographicsSummary.foodSecurity} ({demographicsSummary.foodReservesMonths} mo)
                        </div>
                      </div>
                      <div className="rounded border border-stone-800 bg-stone-900/55 px-2.5 py-1.5">
                        <div className="text-[10px] text-stone-400">Garrison &amp; Levies</div>
                        <div className="text-xs font-mono tabular-nums font-semibold text-stone-100 mt-0.5">
                          {demographicsSummary.garrisonCount}/{demographicsSummary.garrisonMax} · {demographicsSummary.levyPool} levy
                        </div>
                      </div>
                    </div>

                    {/* Social Strata Table */}
                    <div className="space-y-1.5 pt-2 border-t border-stone-800">
                      <div className="text-xs font-semibold text-stone-200">
                        Population by Social Class
                      </div>
                      <div className="border border-stone-800 rounded divide-y divide-stone-800 bg-stone-900/35">
                        {demographicsSummary.strataList.map((st) => (
                          <div key={st.stratum} className="px-2.5 py-2 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-stone-100">
                                {st.stratum}
                              </div>
                              <div className="text-[11px] font-mono tabular-nums text-stone-400">
                                SoL {st.standardOfLiving.toFixed(2)} · {st.sentiment} · {Math.round(st.unrest)}% unrest
                              </div>
                            </div>
                            <div className="text-right font-mono tabular-nums shrink-0">
                              <div className="text-xs font-semibold text-amber-200">
                                {st.count.toLocaleString()}
                              </div>
                              <div className="text-[10px] text-stone-400">
                                {st.averageIncome.toFixed(1)}g / {st.livingCost.toFixed(1)}g
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Selectable Districts & Quarters */}
                    <div className="space-y-1.5 pt-2 border-t border-stone-800">
                      <div className="text-xs font-semibold text-stone-200">
                        City Districts &amp; Living Quarters
                      </div>
                      <div className="border border-stone-800 rounded divide-y divide-stone-800 bg-stone-900/35">
                        {demographicsSummary.districtSummaries.map((dist) => (
                          <button
                            key={dist.id}
                            type="button"
                            onMouseEnter={() => setHoveredFeature({ kind: 'district', id: dist.id })}
                            onMouseLeave={() => setHoveredFeature(null)}
                            onClick={() => setSelectedFeature({ kind: 'district', id: dist.id })}
                            className="w-full flex items-center justify-between gap-2 px-2.5 py-2 text-left hover:bg-stone-900 transition-colors cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-stone-100 truncate">
                                {dist.name}
                              </div>
                              <div className="text-[11px] text-stone-400 truncate">
                                {dist.stratumLabel} · {dist.sentiment}
                              </div>
                            </div>
                            <div className="text-right font-mono tabular-nums shrink-0">
                              <div className="text-xs text-amber-300">
                                ~{dist.residentCount.toLocaleString()}
                              </div>
                              <div className="text-[10px] text-stone-400">
                                SoL {dist.sol.toFixed(2)}
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Notable Residents */}
                    {demographicsSummary.notableResidents.length > 0 && (
                      <div className="space-y-1.5 pt-2 border-t border-stone-800">
                        <div className="text-xs font-semibold text-stone-200">
                          Notable Residents &amp; Officeholders
                        </div>
                        <div className="border border-stone-800 rounded divide-y divide-stone-800 bg-stone-900/35">
                          {demographicsSummary.notableResidents.map((ch) => (
                            <div
                              key={ch.id}
                              className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="font-medium text-stone-100 truncate">{ch.name}</div>
                                <div className="text-[11px] text-stone-400 truncate">
                                  {ch.title || ch.role}
                                  {(() => {
                                    const hLabel = formatHouseDisplayName(ch.houseName, ch.isNobleHouse);
                                    return hLabel !== 'Commoner' ? ` · ${hLabel}` : '';
                                  })()}
                                </div>
                              </div>
                              <span className="text-[11px] font-mono tabular-nums text-stone-400 shrink-0">
                                Age {ch.age}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : null
              ) : isBuilderMode && rightTab === 'aesthetics' ? (
                <div className="space-y-4">
                  {/* Cartographic Theme Selector */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-300">
                        Cartographic Style
                      </h3>
                      <span className="text-[11px] font-mono text-stone-500">
                        Live Canvas & Export
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-1.5">
                      {(Object.keys(CITY_STYLE_THEMES) as CityMapStylePreset[]).map((presetKey) => {
                        const th = CITY_STYLE_THEMES[presetKey];
                        const active = stylePreset === presetKey;
                        return (
                          <button
                            key={presetKey}
                            type="button"
                            disabled={!onUpdateWorld}
                            onClick={() => patchCityConfig({ stylePreset: presetKey })}
                            className={`flex items-center justify-between gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                              active
                                ? 'border-amber-500/80 bg-amber-950/25'
                                : 'border-stone-800 bg-stone-900/50 hover:bg-stone-900'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-stone-100">
                                {th.name}
                              </div>
                              <div className="text-[11px] text-stone-400 truncate">
                                {th.subtitle}
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <span
                                className="w-3.5 h-3.5 rounded-sm border border-black/30"
                                style={{ backgroundColor: th.swatchGround }}
                                title="Paper Ground"
                              />
                              <span
                                className="w-3.5 h-3.5 rounded-sm border border-black/30"
                                style={{ backgroundColor: th.swatchWater }}
                                title="Water"
                              />
                              <span
                                className="w-3.5 h-3.5 rounded-sm border border-black/30"
                                style={{ backgroundColor: th.swatchRoof }}
                                title="Roofs"
                              />
                              <span
                                className="w-3.5 h-3.5 rounded-sm border border-white/20"
                                style={{ backgroundColor: th.swatchInk }}
                                title="Linework Ink"
                              />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Layout & Proportions Controls */}
                  <div className="space-y-3 pt-3 border-t border-stone-800">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-300">
                        Urban Layout & Proportions
                      </h3>
                      {onUpdateWorld && (
                        <button
                          type="button"
                          onClick={handleRandomizeCity}
                          className="flex items-center gap-1 rounded border border-amber-500/50 bg-amber-600/20 px-2 py-1 text-[11px] font-medium text-amber-200 hover:bg-amber-600/35 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <Shuffle className="w-3 h-3 shrink-0" />
                          <span>Randomize City</span>
                        </button>
                      )}
                    </div>

                    <label className="block space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-stone-300">Building Density</span>
                        <span className="font-mono tabular-nums text-amber-300">
                          {Math.round((planConfig.densityScale ?? 1) * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.6}
                        max={1.45}
                        step={0.05}
                        disabled={!onUpdateWorld}
                        value={planConfig.densityScale ?? 1}
                        onChange={(e) =>
                          patchCityConfig({ densityScale: Number(e.target.value) })
                        }
                        className="w-full accent-amber-500"
                      />
                    </label>

                    <label className="block space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-stone-300">Street Organicity</span>
                        <span className="font-mono tabular-nums text-amber-300">
                          {Math.round((planConfig.organicity ?? 1) * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.45}
                        max={1.7}
                        step={0.05}
                        disabled={!onUpdateWorld}
                        value={planConfig.organicity ?? 1}
                        onChange={(e) =>
                          patchCityConfig({ organicity: Number(e.target.value) })
                        }
                        className="w-full accent-amber-500"
                      />
                    </label>

                    {city.hasRiver && (
                      <label className="block space-y-1">
                        <div className="flex justify-between text-[11px]">
                          <span className="text-stone-300">River Channel Width</span>
                          <span className="font-mono tabular-nums text-amber-300">
                            {Math.round((planConfig.riverWidthScale ?? 1) * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.6}
                          max={1.8}
                          step={0.1}
                          disabled={!onUpdateWorld}
                          value={planConfig.riverWidthScale ?? 1}
                          onChange={(e) =>
                            patchCityConfig({ riverWidthScale: Number(e.target.value) })
                          }
                          className="w-full accent-amber-500"
                        />
                      </label>
                    )}

                    <div className="space-y-1">
                      <div className="text-[11px] text-stone-300">Wall & Fortification Style</div>
                      <div className="grid grid-cols-5 gap-1">
                        {(
                          [
                            ['auto', 'Auto'],
                            ['open', 'Open'],
                            ['palisade', 'Wood'],
                            ['stone', 'Stone'],
                            ['star', 'Star'],
                          ] as const
                        ).map(([val, lbl]) => {
                          const active = (planConfig.wallStyleOverride || 'auto') === val;
                          return (
                            <button
                              key={val}
                              type="button"
                              disabled={!onUpdateWorld}
                              onClick={() => patchCityConfig({ wallStyleOverride: val })}
                              className={`rounded border py-1 text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                                active
                                  ? 'border-amber-500/70 bg-amber-600/25 text-amber-200'
                                  : 'border-stone-800 bg-stone-900 text-stone-400 hover:text-stone-200'
                              }`}
                            >
                              {lbl}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Cartographic Layer Toggles */}
                  <div className="space-y-2 pt-3 border-t border-stone-800">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-300">
                      Map Dressing & Labels
                    </h3>
                    <div className="space-y-1.5 text-xs">
                      <label className="flex items-center justify-between rounded border border-stone-800 bg-stone-900/40 px-2.5 py-1.5 cursor-pointer">
                        <span className="text-stone-200">District & Ward Names</span>
                        <input
                          type="checkbox"
                          checked={showDistrictNames}
                          disabled={!onUpdateWorld}
                          onChange={(e) =>
                            patchCityConfig({ showDistrictNames: e.target.checked })
                          }
                          className="accent-amber-500"
                        />
                      </label>
                      <label className="flex items-center justify-between rounded border border-stone-800 bg-stone-900/40 px-2.5 py-1.5 cursor-pointer">
                        <span className="text-stone-200">Street & Bridge Names</span>
                        <input
                          type="checkbox"
                          checked={showStreetLabels}
                          disabled={!onUpdateWorld}
                          onChange={(e) =>
                            patchCityConfig({ showStreetLabels: e.target.checked })
                          }
                          className="accent-amber-500"
                        />
                      </label>
                      <label className="flex items-center justify-between rounded border border-stone-800 bg-stone-900/40 px-2.5 py-1.5 cursor-pointer">
                        <span className="text-stone-200">Civic Waterworks & Canals</span>
                        <input
                          type="checkbox"
                          checked={showWaterworks}
                          disabled={!onUpdateWorld}
                          onChange={(e) =>
                            patchCityConfig({ showWaterworks: e.target.checked })
                          }
                          className="accent-amber-500"
                        />
                      </label>
                      <label className="flex items-center justify-between rounded border border-stone-800 bg-stone-900/40 px-2.5 py-1.5 cursor-pointer">
                        <span className="text-stone-200">Woodland Copses & Orchards</span>
                        <input
                          type="checkbox"
                          checked={showFoliage}
                          disabled={!onUpdateWorld}
                          onChange={(e) =>
                            patchCityConfig({ showFoliage: e.target.checked })
                          }
                          className="accent-amber-500"
                        />
                      </label>
                      <label className="flex items-center justify-between rounded border border-stone-800 bg-stone-900/40 px-2.5 py-1.5 cursor-pointer">
                        <span className="text-stone-200">Map Frame, Cartouche & Compass</span>
                        <input
                          type="checkbox"
                          checked={showCartouche}
                          disabled={!onUpdateWorld}
                          onChange={(e) =>
                            patchCityConfig({ showCartouche: e.target.checked })
                          }
                          className="accent-amber-500"
                        />
                      </label>
                    </div>
                  </div>

                  {onUpdateWorld && (customEditCount > 0 || (planConfig.layoutSeedOffset || 0) > 0) && (
                    <div className="pt-2 border-t border-stone-800 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono tabular-nums text-stone-400">
                        {customEditCount} custom canvas items
                      </span>
                      <button
                        type="button"
                        onClick={handleResetCustomizations}
                        className="flex items-center gap-1 rounded border border-rose-700/50 bg-rose-950/30 px-2.5 py-1 text-[11px] text-rose-200 hover:bg-rose-900/40 cursor-pointer whitespace-nowrap"
                      >
                        <Trash2 className="w-3 h-3 shrink-0" />
                        <span>Reset Plan Edits</span>
                      </button>
                    </div>
                  )}
                </div>
              ) : rightTab === 'blueprint' ? (
                <SettlementBlueprintPanel
                  burg={liveBurg}
                  world={world}
                  onUpdateWorld={onUpdateWorld}
                  hoveredSlotId={hoveredSlotId}
                  onHoverSlot={(slotId) =>
                    setHoveredFeature(slotId ? { kind: 'slot', id: slotId } : null)
                  }
                  selectedSlotId={selectedSlotId}
                  onSelectSlot={(slotId) =>
                    setSelectedFeature(slotId ? { kind: 'slot', id: slotId } : null)
                  }
                />
              ) : (
                <div className="space-y-2.5">
                  <div className="text-xs text-stone-400 leading-snug">
                    Built settlement slots, custom city markers, and chronicle pins are keyed directly onto the exported folio. Click any item or map area to inspect its residents.
                  </div>

                  {city.legend.length === 0 ? (
                    <div className="rounded border border-stone-800 bg-stone-900/40 p-4 text-center text-xs text-stone-500">
                      No built landmarks or map pins yet. Construct a ward slot or drop a Marker to populate the keyed legend.
                    </div>
                  ) : (
                    <div className="border border-stone-800 rounded divide-y divide-stone-800 bg-stone-900/35">
                      {city.legend.map((item) => {
                        const isUserPin = (planConfig.customPins || []).some(
                          (cp) => cp.id === item.id
                        );
                        const isCustomPin =
                          isUserPin ||
                          (city.customPins || []).some((cp) => cp.id === item.id);
                        const featureTarget: CityFeatureSelection =
                          item.kind === 'slot'
                            ? { kind: 'slot', id: item.id }
                            : isCustomPin
                            ? { kind: 'custom_pin', id: item.id }
                            : { kind: 'pin', id: item.id };
                        return (
                          <div
                            key={`${item.kind}_${item.id}`}
                            onMouseEnter={() => setHoveredFeature(featureTarget)}
                            onMouseLeave={() => setHoveredFeature(null)}
                            onClick={() => {
                              setSelectedFeature(featureTarget);
                              setRightTab('inspect');
                            }}
                            className="w-full flex items-start gap-2.5 px-3 py-2.5 text-left hover:bg-stone-900 transition-colors cursor-pointer"
                          >
                            <span className="w-5 h-5 rounded-full bg-stone-950 border border-amber-500/60 text-amber-200 font-mono tabular-nums text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                              {item.number}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-semibold text-stone-100 truncate">
                                {item.title}
                              </div>
                              <div className="text-[11px] text-stone-400 truncate">
                                {item.subtitle}
                              </div>
                            </div>
                            {isUserPin && canEditCity && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  patchCityConfig({
                                    customPins: (planConfig.customPins || []).filter(
                                      (cp) => cp.id !== item.id
                                    ),
                                  });
                                }}
                                title="Remove Custom Marker"
                                className="p-1 text-stone-500 hover:text-rose-400 shrink-0 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
};
