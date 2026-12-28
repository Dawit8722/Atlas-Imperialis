import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import {
  X,
  Sparkles,
  Waves,
  ImageUp,
  Dices,
  Hammer,
  Swords,
  Check,
  AlertCircle,
  Loader2,
  Trash2,
  RefreshCw,
} from 'lucide-react';
import {
  WorldState,
  WorldSettings,
  WorldTemplate,
  ClimateTemplate,
  AppMode,
} from '../../types/world';
import {
  generateWorldWithWarmupProgress,
  WarmupProgress,
  generateWorldSeedFromNamingEngine,
  createBlankOceanWorld,
  createWorldFromHeightmap,
} from '../../engine/worldGenerator';
import { serializeWorldArchive } from '../../engine/storageManager';
import { AtlasLoadingOverlay } from '../AtlasLoadingOverlay';

export interface NewWorldModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentSettings: WorldSettings;
  onCreateWorld: (nextWorld: WorldState) => void;
  onNotify?: (msg: string) => void;
}

type CreationMode = 'procedural' | 'blank' | 'heightmap';

interface HeightmapBuffer {
  data: Float32Array;
  width: number;
  height: number;
}

const TEMPLATES: WorldTemplate[] = [
  'Continents',
  'Archipelago',
  'High Island',
  'Low Island',
  'Volcano',
  'Atoll',
  'Mediterranean',
  'Peninsula',
  'Isthmus',
  'Pangaea',
  'Inland Sea',
  'Shattered Realm',
];

const CLIMATES: ClimateTemplate[] = [
  'Temperate Hearth',
  'Whole World',
  'Northern Hemisphere',
  'Southern Hemisphere',
  'Equatorial',
  'Nordic Boreal',
  'Arid Steppe',
  'Glacial Age',
];

const SEA_LEVEL_LIMITS: Record<CreationMode, { min: number; max: number }> = {
  procedural: { min: 0.15, max: 0.48 },
  blank: { min: 0.18, max: 0.45 },
  heightmap: { min: 0.12, max: 0.62 },
};

function clampSeaLevel(value: number, mode: CreationMode): number {
  const { min, max } = SEA_LEVEL_LIMITS[mode];
  return Math.min(max, Math.max(min, Number(value.toFixed(2))));
}

function makeFreshSeed(): string {
  return generateWorldSeedFromNamingEngine();
}

export const NewWorldModal: React.FC<NewWorldModalProps> = ({
  isOpen,
  onClose,
  currentSettings,
  onCreateWorld,
  onNotify,
}) => {
  const [mode, setMode] = useState<CreationMode>('procedural');
  const [seed, setSeed] = useState<string>(() => makeFreshSeed());
  const [template, setTemplate] = useState<WorldTemplate>(currentSettings.template || 'Continents');
  const [climate, setClimate] = useState<ClimateTemplate>(
    currentSettings.climateTemplate || 'Temperate Hearth'
  );
  const [continentCount, setContinentCount] = useState<number>(currentSettings.continentCount ?? 2);
  const [realmCount, setRealmCount] = useState<number>(currentSettings.realmCount ?? 10);
  const [cultureCount, setCultureCount] = useState<number>(currentSettings.cultureCount ?? 7);
  const [worldName, setWorldName] = useState<string>('');
  const [startYear, setStartYear] = useState<number>(currentSettings.year ?? 1042);
  const [startMode, setStartMode] = useState<AppMode>('builder');
  const [seaLevel, setSeaLevel] = useState<number>(currentSettings.terrainSim?.seaLevel ?? 0.28);

  const [isGenerating, setIsGenerating] = useState(false);
  const [warmupProgress, setWarmupProgress] = useState<WarmupProgress | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);

  // Heightmap upload state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [invertHeightmap, setInvertHeightmap] = useState(false);
  const [heightmapName, setHeightmapName] = useState<string>('');
  const [heightmapBuffer, setHeightmapBuffer] = useState<HeightmapBuffer | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Sync settings and refresh seed whenever modal opens
  const prevOpenRef = useRef(false);
  useEffect(() => {
    if (isOpen && !prevOpenRef.current) {
      setSeed(makeFreshSeed());
      setTemplate(currentSettings.template || 'Continents');
      setClimate(currentSettings.climateTemplate || 'Temperate Hearth');
      setContinentCount(currentSettings.continentCount ?? 2);
      setRealmCount(currentSettings.realmCount ?? 10);
      setCultureCount(currentSettings.cultureCount ?? 7);
      setWorldName('');
      setStartYear(currentSettings.year ?? 1042);
      setSeaLevel(clampSeaLevel(currentSettings.terrainSim?.seaLevel ?? 0.28, 'procedural'));
      setCreateError(null);
      setUploadError(null);
      setIsGenerating(false);
      setWarmupProgress(null);
    }
    prevOpenRef.current = isOpen;
  }, [isOpen, currentSettings]);

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isGenerating) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isGenerating, onClose]);

  const handleModeChange = (nextMode: CreationMode) => {
    setMode(nextMode);
    setCreateError(null);
    setSeaLevel((prev) => clampSeaLevel(prev, nextMode));
  };

  const clearHeightmap = useCallback(() => {
    setHeightmapBuffer(null);
    setHeightmapName('');
    setInvertHeightmap(false);
    setUploadError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, []);

  const handleHeightmapFile = useCallback((file: File | undefined) => {
    if (!file) return;
    setUploadError(null);
    setCreateError(null);

    if (!file.type.startsWith('image/')) {
      setUploadError('Please select a valid PNG, JPG, or WebP image file.');
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      try {
        // Preserve aspect ratio within [32..500] x [24..350]
        const maxScale = Math.min(1, 500 / img.width, 350 / img.height);
        const w = Math.max(32, Math.min(500, Math.round(img.width * maxScale)));
        const h = Math.max(24, Math.min(350, Math.round(img.height * maxScale)));

        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          setUploadError('Offscreen 2D canvas is unavailable in this browser.');
          return;
        }

        ctx.drawImage(img, 0, 0, w, h);
        const rgba = ctx.getImageData(0, 0, w, h).data;
        const floats = new Float32Array(w * h);

        for (let i = 0; i < w * h; i++) {
          const r = rgba[i * 4];
          const g = rgba[i * 4 + 1];
          const b = rgba[i * 4 + 2];
          floats[i] = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        }

        setHeightmapBuffer({ data: floats, width: w, height: h });
        setHeightmapName(file.name);
        setInvertHeightmap(false);
      } catch {
        setUploadError('Failed to read pixel data from the selected image.');
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      setUploadError('Invalid or corrupted PNG, JPG, or WebP image file.');
    };

    img.src = objectUrl;
  }, []);

  // Compute land percentage & render live sea-level preview for heightmap mode
  const landRatio = useMemo(() => {
    if (!heightmapBuffer) return 0;
    const { data } = heightmapBuffer;
    let landCount = 0;
    for (let i = 0; i < data.length; i++) {
      const h = invertHeightmap ? 1 - data[i] : data[i];
      if (h >= seaLevel) landCount++;
    }
    return data.length > 0 ? Math.round((landCount / data.length) * 100) : 0;
  }, [heightmapBuffer, seaLevel, invertHeightmap]);

  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !heightmapBuffer) return;
    const { data, width, height } = heightmapBuffer;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const imgData = ctx.createImageData(width, height);
    const pixels = imgData.data;

    for (let i = 0; i < data.length; i++) {
      const val = invertHeightmap ? 1 - data[i] : data[i];
      const idx = i * 4;

      if (val < seaLevel) {
        // Ocean bathymetry shading
        const depth = Math.max(0, Math.min(1, val / Math.max(0.01, seaLevel)));
        pixels[idx] = Math.round(10 + depth * 22);
        pixels[idx + 1] = Math.round(32 + depth * 66);
        pixels[idx + 2] = Math.round(68 + depth * 90);
      } else {
        // Land hypsometric tint
        const elev = Math.max(0, Math.min(1, (val - seaLevel) / Math.max(0.01, 1 - seaLevel)));
        if (elev < 0.35) {
          const t = elev / 0.35;
          pixels[idx] = Math.round(58 + t * 65);
          pixels[idx + 1] = Math.round(118 + t * 35);
          pixels[idx + 2] = Math.round(58 + t * 18);
        } else if (elev < 0.75) {
          const t = (elev - 0.35) / 0.4;
          pixels[idx] = Math.round(123 + t * 55);
          pixels[idx + 1] = Math.round(153 - t * 28);
          pixels[idx + 2] = Math.round(76 + t * 28);
        } else {
          const t = (elev - 0.75) / 0.25;
          pixels[idx] = Math.round(178 + t * 68);
          pixels[idx + 1] = Math.round(125 + t * 118);
          pixels[idx + 2] = Math.round(104 + t * 140);
        }
      }
      pixels[idx + 3] = 255;
    }

    ctx.putImageData(imgData, 0, 0);
  }, [heightmapBuffer, seaLevel, invertHeightmap]);

  if (!isOpen) return null;

  const handleCreate = () => {
    if (isGenerating) return;
    if (mode === 'heightmap' && !heightmapBuffer) {
      setUploadError('Select a grayscale heightmap PNG/JPG before creating.');
      return;
    }

    setCreateError(null);
    setIsGenerating(true);

    const cleanSeed = seed.trim() || makeFreshSeed();

    if (mode === 'procedural') {
      const cleanName = worldName.trim() || undefined;
      const cleanYear = Number.isFinite(startYear) ? Math.max(1, Math.min(9999, Math.round(startYear))) : 1042;
      setWarmupProgress({
        phase: 'terrain',
        completedYears: 0,
        totalYears: 10,
        currentYear: cleanYear - 10,
        targetYear: cleanYear,
        percent: 4,
        message: 'Sculpting continents, rivers, and realms',
      });

      void generateWorldWithWarmupProgress(
        {
          ...currentSettings,
          name: cleanName,
          year: cleanYear,
          seed: cleanSeed,
          template,
          climateTemplate: climate,
          continentCount,
          realmCount,
          cultureCount,
          seaLevel,
          terrainSim: {
            ...currentSettings.terrainSim,
            seaLevel,
            brushMode: 'inspect',
          },
        },
        (p) => setWarmupProgress(p)
      )
        .then((nextWorld) => {
          nextWorld.appMode = startMode;
          nextWorld.builderBaselineArchive = serializeWorldArchive(nextWorld);
          onCreateWorld(nextWorld);
          onNotify?.(
            `Generated ${template} world (${cleanSeed}) in ${startMode === 'builder' ? 'Builder' : 'Simulator'} mode.`
          );
          onClose();
        })
        .catch((err) => {
          setCreateError(err instanceof Error ? err.message : 'Failed to create world.');
        })
        .finally(() => {
          setIsGenerating(false);
          setWarmupProgress(null);
        });
      return;
    }

    setWarmupProgress(null);
    // Yield a frame so the loading state renders before heavy Voronoi/world generation runs
    requestAnimationFrame(() => {
      setTimeout(() => {
        try {

          if (mode === 'blank') {
            const cleanName = worldName.trim() || undefined;
            const cleanYear = Number.isFinite(startYear) ? Math.max(1, Math.min(9999, Math.round(startYear))) : 1042;
            const blank = createBlankOceanWorld(cleanSeed, {
              ...currentSettings,
              name: cleanName,
              year: cleanYear,
              climateTemplate: climate,
              seaLevel,
              terrainSim: {
                ...currentSettings.terrainSim,
                seaLevel,
                brushMode: 'mountain',
              },
            });
            blank.appMode = 'builder';
            blank.builderBaselineArchive = serializeWorldArchive(blank);
            onCreateWorld(blank);
            onNotify?.(
              `Created Blank Ocean Canvas (${cleanSeed}). Sculpt continents, then Auto-Populate Terrain.`
            );
            onClose();
            return;
          }

          if (mode === 'heightmap' && heightmapBuffer) {
            const elevationData = invertHeightmap
              ? heightmapBuffer.data.map((v) => 1 - v)
              : heightmapBuffer.data;

            const cleanName = worldName.trim() || undefined;
            const cleanYear = Number.isFinite(startYear) ? Math.max(1, Math.min(9999, Math.round(startYear))) : 1042;
            const imported = createWorldFromHeightmap(
              elevationData,
              heightmapBuffer.width,
              heightmapBuffer.height,
              cleanSeed,
              {
                ...currentSettings,
                name: cleanName,
                year: cleanYear,
                climateTemplate: climate,
                seaLevel,
                terrainSim: {
                  ...currentSettings.terrainSim,
                  seaLevel,
                  brushMode: 'inspect',
                },
              }
            );
            imported.appMode = 'builder';
            imported.builderBaselineArchive = serializeWorldArchive(imported);
            onCreateWorld(imported);
            onNotify?.(`Imported heightmap "${heightmapName}" into World Builder.`);
            onClose();
          }
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Unexpected error while creating world.';
          setCreateError(message);
        } finally {
          setIsGenerating(false);
        }
      }, 16);
    });
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 backdrop-blur-sm p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-world-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isGenerating) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-3xl rounded-2xl border border-stone-700/80 bg-stone-950 text-stone-100 shadow-2xl overflow-hidden flex flex-col max-h-[94vh] sm:max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-stone-800 bg-stone-900/70">
          <div>
            <h2 id="new-world-modal-title" className="font-cinzel text-lg font-bold text-amber-200">
              Create New World
            </h2>
            <p className="text-xs text-stone-400">
              Start from a procedural atlas, a blank ocean canvas, or your own grayscale heightmap.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isGenerating}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-stone-400 hover:text-white hover:bg-stone-800 disabled:opacity-40 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 space-y-5 overflow-y-auto">
          {/* 3 Mode Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3" role="radiogroup" aria-label="Creation Mode">
            <button
              type="button"
              role="radio"
              aria-checked={mode === 'procedural'}
              onClick={() => handleModeChange('procedural')}
              className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                mode === 'procedural'
                  ? 'bg-amber-950/50 border-amber-500 ring-1 ring-amber-500/40'
                  : 'bg-stone-900/60 border-stone-800 hover:border-stone-700'
              }`}
            >
              <div className="flex items-center justify-between mb-1.5">
                <Sparkles className="w-4 h-4 text-amber-400" />
                {mode === 'procedural' && <Check className="w-4 h-4 text-amber-400" />}
              </div>
              <div className="text-xs font-bold text-stone-100">Procedural Generator</div>
              <div className="text-[11px] text-stone-400 mt-0.5 leading-snug">
                Full continents, rivers, kingdoms, feudal houses, and trade routes.
              </div>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={mode === 'blank'}
              onClick={() => handleModeChange('blank')}
              className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                mode === 'blank'
                  ? 'bg-sky-950/50 border-sky-500 ring-1 ring-sky-500/40'
                  : 'bg-stone-900/60 border-stone-800 hover:border-stone-700'
              }`}
            >
              <div className="flex items-center justify-between mb-1.5">
                <Waves className="w-4 h-4 text-sky-400" />
                {mode === 'blank' && <Check className="w-4 h-4 text-sky-400" />}
              </div>
              <div className="text-xs font-bold text-stone-100">Blank Ocean Canvas</div>
              <div className="text-[11px] text-stone-400 mt-0.5 leading-snug">
                Empty sea mesh ready for hand-sculpted islands, custom rivers &amp; cities.
              </div>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={mode === 'heightmap'}
              onClick={() => handleModeChange('heightmap')}
              className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                mode === 'heightmap'
                  ? 'bg-emerald-950/50 border-emerald-500 ring-1 ring-emerald-500/40'
                  : 'bg-stone-900/60 border-stone-800 hover:border-stone-700'
              }`}
            >
              <div className="flex items-center justify-between mb-1.5">
                <ImageUp className="w-4 h-4 text-emerald-400" />
                {mode === 'heightmap' && <Check className="w-4 h-4 text-emerald-400" />}
              </div>
              <div className="text-xs font-bold text-stone-100">Import Heightmap PNG</div>
              <div className="text-[11px] text-stone-400 mt-0.5 leading-snug">
                Convert any grayscale elevation image into playable terrain &amp; hydrology.
              </div>
            </button>
          </div>

          {/* Seed Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label
                htmlFor="world-seed-input"
                className="text-[11px] font-semibold uppercase tracking-wider text-stone-400"
              >
                World Seed
              </label>
              <div className="flex gap-1.5">
                <input
                  id="world-seed-input"
                  type="text"
                  value={seed}
                  onChange={(e) => setSeed(e.target.value)}
                  placeholder="Enter seed or roll random..."
                  className="flex-1 px-3 py-1.5 rounded-lg bg-stone-900 border border-stone-700 font-mono text-xs text-stone-100 focus:outline-none focus:border-amber-500"
                />
                <button
                  type="button"
                  onClick={() => setSeed(makeFreshSeed())}
                  aria-label="Generate random seed"
                  className="px-2.5 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 text-amber-300 cursor-pointer"
                  title="Random Seed"
                >
                  <Dices className="w-4 h-4" />
                </button>
              </div>
            </div>

            {mode === 'procedural' ? (
              <div className="space-y-1">
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                  Initial Mode
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    aria-pressed={startMode === 'builder'}
                    onClick={() => setStartMode('builder')}
                    className={`flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                      startMode === 'builder'
                        ? 'bg-amber-600/25 border-amber-500 text-amber-200'
                        : 'bg-stone-900 border-stone-800 text-stone-400 hover:border-stone-700'
                    }`}
                  >
                    <Hammer className="w-3.5 h-3.5" />
                    Builder Mode
                  </button>
                  <button
                    type="button"
                    aria-pressed={startMode === 'game'}
                    onClick={() => setStartMode('game')}
                    className={`flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                      startMode === 'game'
                        ? 'bg-emerald-600/25 border-emerald-500 text-emerald-200'
                        : 'bg-stone-900 border-stone-800 text-stone-400 hover:border-stone-700'
                    }`}
                  >
                    <Swords className="w-3.5 h-3.5" />
                    Simulator Mode
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-1">
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                  Initial Mode
                </span>
                <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-stone-900/70 border border-stone-800 text-xs text-stone-300">
                  <Hammer className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>Opens in World Builder for terrain &amp; settlement setup</span>
                </div>
              </div>
            )}
          </div>

          {/* Optional World Name & Starting Year */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2 space-y-1">
              <label
                htmlFor="world-name-input"
                className="text-[11px] font-semibold uppercase tracking-wider text-stone-400"
              >
                World Name <span className="font-normal normal-case text-stone-500">(optional)</span>
              </label>
              <input
                id="world-name-input"
                type="text"
                value={worldName}
                onChange={(e) => setWorldName(e.target.value)}
                placeholder="Auto-generated if left blank..."
                className="w-full px-3 py-1.5 rounded-lg bg-stone-900 border border-stone-700 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor="world-year-input"
                className="text-[11px] font-semibold uppercase tracking-wider text-stone-400"
              >
                Starting Year (AC)
              </label>
              <input
                id="world-year-input"
                type="number"
                min={1}
                max={9999}
                value={startYear}
                onChange={(e) => setStartYear(Number(e.target.value) || 1042)}
                className="w-full px-3 py-1.5 rounded-lg bg-stone-900 border border-stone-700 font-mono text-xs text-stone-100 focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>

          {/* Mode-Specific Controls */}
          {mode === 'procedural' && (
            <div className="p-4 rounded-xl bg-stone-900/55 border border-stone-800 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="template-select" className="text-[11px] text-stone-400 font-semibold">
                    Landmass Template
                  </label>
                  <select
                    id="template-select"
                    value={template}
                    onChange={(e) => setTemplate(e.target.value as WorldTemplate)}
                    className="w-full px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
                  >
                    {TEMPLATES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label htmlFor="climate-select-proc" className="text-[11px] text-stone-400 font-semibold">
                    Climate Preset
                  </label>
                  <select
                    id="climate-select-proc"
                    value={climate}
                    onChange={(e) => setClimate(e.target.value as ClimateTemplate)}
                    className="w-full px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
                  >
                    {CLIMATES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <label htmlFor="continents-range" className="text-stone-400">
                      Continents
                    </label>
                    <span className="font-mono text-amber-300 tabular-nums">{continentCount}</span>
                  </div>
                  <input
                    id="continents-range"
                    type="range"
                    min={1}
                    max={4}
                    step={1}
                    value={continentCount}
                    onChange={(e) => setContinentCount(Number(e.target.value))}
                    className="w-full accent-amber-500"
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <label htmlFor="kingdoms-range" className="text-stone-400">
                      Kingdoms
                    </label>
                    <span className="font-mono text-amber-300 tabular-nums">{realmCount}</span>
                  </div>
                  <input
                    id="kingdoms-range"
                    type="range"
                    min={1}
                    max={24}
                    step={1}
                    value={realmCount}
                    onChange={(e) => setRealmCount(Number(e.target.value))}
                    className="w-full accent-amber-500"
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <label htmlFor="cultures-range" className="text-stone-400">
                      Cultures
                    </label>
                    <span className="font-mono text-emerald-300 tabular-nums">{cultureCount}</span>
                  </div>
                  <input
                    id="cultures-range"
                    type="range"
                    min={4}
                    max={16}
                    step={1}
                    value={cultureCount}
                    onChange={(e) => setCultureCount(Number(e.target.value))}
                    className="w-full accent-emerald-500"
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <label htmlFor="sealevel-proc-range" className="text-stone-400">
                      Sea Level
                    </label>
                    <span className="font-mono text-sky-300 tabular-nums">{seaLevel.toFixed(2)}</span>
                  </div>
                  <input
                    id="sealevel-proc-range"
                    type="range"
                    min={SEA_LEVEL_LIMITS.procedural.min}
                    max={SEA_LEVEL_LIMITS.procedural.max}
                    step={0.01}
                    value={seaLevel}
                    onChange={(e) => setSeaLevel(Number(e.target.value))}
                    className="w-full accent-sky-500"
                  />
                </div>
              </div>
            </div>
          )}

          {mode === 'blank' && (
            <div className="p-4 rounded-xl bg-sky-950/20 border border-sky-800/40 space-y-3">
              <div className="text-xs font-semibold text-sky-200">Blank Ocean Canvas Setup</div>
              <p className="text-xs text-stone-300 leading-relaxed">
                Starts with a submerged Voronoi mesh and zero kingdoms, counties, or settlements. Use{' '}
                <strong className="text-amber-300">Raise Terrain</strong> to sculpt landmasses, draw custom rivers,
                stamp cities, or run <strong className="text-amber-300">Auto-Populate Terrain</strong> whenever your
                coastline is finished.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="climate-select-blank" className="block text-[11px] text-stone-400 mb-1">
                    Climate Preset
                  </label>
                  <select
                    id="climate-select-blank"
                    value={climate}
                    onChange={(e) => setClimate(e.target.value as ClimateTemplate)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-100 focus:outline-none focus:border-sky-500"
                  >
                    {CLIMATES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <label htmlFor="sealevel-blank-range" className="text-stone-400">
                      Ocean Sea Level
                    </label>
                    <span className="font-mono text-sky-300 tabular-nums">{seaLevel.toFixed(2)}</span>
                  </div>
                  <input
                    id="sealevel-blank-range"
                    type="range"
                    min={SEA_LEVEL_LIMITS.blank.min}
                    max={SEA_LEVEL_LIMITS.blank.max}
                    step={0.01}
                    value={seaLevel}
                    onChange={(e) => setSeaLevel(Number(e.target.value))}
                    className="w-full accent-sky-500 mt-1"
                  />
                </div>
              </div>
            </div>
          )}

          {mode === 'heightmap' && (
            <div className="p-4 rounded-xl bg-emerald-950/20 border border-emerald-800/40 space-y-3">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => handleHeightmapFile(e.target.files?.[0])}
                className="hidden"
              />

              {/* Drag-and-drop Upload Zone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  handleHeightmapFile(e.dataTransfer.files?.[0]);
                }}
                className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed p-3.5 transition-colors ${
                  isDragging
                    ? 'border-emerald-400 bg-emerald-900/30'
                    : 'border-emerald-800/60 bg-stone-900/40'
                }`}
              >
                <div>
                  <div className="text-xs font-semibold text-emerald-200">Grayscale Heightmap Image</div>
                  <div className="text-[11px] text-stone-400">
                    Drag &amp; drop a PNG, JPG, or WebP here — dark pixels become ocean, bright pixels become peaks.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold cursor-pointer flex items-center gap-1.5 shrink-0"
                >
                  <ImageUp className="w-3.5 h-3.5" />
                  {heightmapBuffer ? 'Replace Image' : 'Choose PNG / JPG'}
                </button>
              </div>

              {uploadError && (
                <div className="flex items-center gap-2 text-xs text-rose-300 bg-rose-950/50 border border-rose-800/60 rounded-lg px-3 py-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{uploadError}</span>
                </div>
              )}

              {heightmapBuffer && (
                <div className="flex flex-col sm:flex-row gap-4 items-center bg-stone-900/70 border border-stone-800 rounded-xl p-3">
                  {/* Live Terrain / Sea-Level Preview Canvas */}
                  <div className="relative shrink-0">
                    <canvas
                      ref={previewCanvasRef}
                      className="w-48 h-32 object-contain rounded-lg bg-black border border-stone-700"
                    />
                    <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/75 text-[10px] font-mono text-stone-200">
                      {landRatio}% land · {100 - landRatio}% sea
                    </span>
                  </div>

                  <div className="flex-1 space-y-3 w-full">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-mono text-emerald-300 truncate">
                        {heightmapName} ({heightmapBuffer.width} × {heightmapBuffer.height})
                      </div>
                      <button
                        type="button"
                        onClick={clearHeightmap}
                        aria-label="Remove heightmap"
                        className="p-1 rounded text-stone-400 hover:text-rose-300 hover:bg-stone-800 cursor-pointer"
                        title="Remove heightmap"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px]">
                          <label htmlFor="sealevel-hm-range" className="text-stone-400">
                            Sea Level Cutoff
                          </label>
                          <span className="font-mono text-sky-300 tabular-nums">{seaLevel.toFixed(2)}</span>
                        </div>
                        <input
                          id="sealevel-hm-range"
                          type="range"
                          min={SEA_LEVEL_LIMITS.heightmap.min}
                          max={SEA_LEVEL_LIMITS.heightmap.max}
                          step={0.01}
                          value={seaLevel}
                          onChange={(e) => setSeaLevel(Number(e.target.value))}
                          className="w-full accent-sky-500"
                        />
                      </div>

                      <div className="space-y-1">
                        <label htmlFor="climate-select-hm" className="text-[11px] text-stone-400 block">
                          Climate Preset
                        </label>
                        <select
                          id="climate-select-hm"
                          value={climate}
                          onChange={(e) => setClimate(e.target.value as ClimateTemplate)}
                          className="w-full px-2 py-1 rounded bg-stone-950 border border-stone-700 text-xs text-stone-100 focus:outline-none focus:border-emerald-500"
                        >
                          {CLIMATES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <button
                      type="button"
                      aria-pressed={invertHeightmap}
                      onClick={() => setInvertHeightmap((v) => !v)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium border cursor-pointer ${
                        invertHeightmap
                          ? 'bg-emerald-800/40 border-emerald-500 text-emerald-200'
                          : 'bg-stone-950 border-stone-700 text-stone-400 hover:text-stone-200'
                      }`}
                    >
                      <RefreshCw className="w-3 h-3" />
                      Invert Elevation (Dark = Land)
                    </button>

                    {(landRatio < 3 || landRatio > 95) && (
                      <div className="flex items-center gap-2 text-[11px] text-amber-200 bg-amber-950/50 border border-amber-600/50 rounded-lg px-2.5 py-1.5">
                        <AlertCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span>
                          {landRatio < 3
                            ? 'Almost all ocean detected — lower Sea Level Cutoff or toggle Invert Elevation.'
                            : 'Almost all landmass detected — raise Sea Level Cutoff or toggle Invert Elevation.'}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {createError && (
            <div className="flex items-center gap-2 text-xs text-rose-300 bg-rose-950/50 border border-rose-800/60 rounded-lg px-3 py-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{createError}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3.5 border-t border-stone-800 bg-stone-900/70 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={isGenerating}
            className="px-3.5 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 disabled:opacity-45 text-xs font-medium text-stone-300 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleCreate}
            disabled={isGenerating || (mode === 'heightmap' && !heightmapBuffer)}
            className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-45 disabled:cursor-not-allowed text-xs font-semibold text-white shadow-lg cursor-pointer inline-flex items-center gap-2"
          >
            {isGenerating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {isGenerating
              ? 'Forging World...'
              : mode === 'procedural'
              ? 'Generate Procedural World'
              : mode === 'blank'
              ? 'Open Blank Ocean Canvas'
              : 'Import Heightmap into Builder'}
          </button>
        </div>
      </div>
      <AtlasLoadingOverlay
        visible={isGenerating}
        title={
          mode === 'procedural'
            ? warmupProgress?.phase === 'terrain'
              ? 'Charting continents & realms'
              : warmupProgress?.phase === 'finalizing'
              ? 'Binding the opening chronicles'
              : 'Simulating ten-year pre-history'
            : mode === 'blank'
            ? 'Preparing blank ocean canvas'
            : 'Importing heightmap terrain'
        }
        subtitle={
          warmupProgress?.message ||
          (mode === 'blank'
            ? 'Shaping open waters for sculpting'
            : 'Converting elevation map into settlements and rivers')
        }
        percent={warmupProgress?.percent ?? 0}
        currentYear={warmupProgress?.currentYear}
        targetYear={warmupProgress?.targetYear}
        completedYears={warmupProgress?.completedYears}
        totalYears={warmupProgress?.totalYears}
        indeterminate={!warmupProgress}
      />
    </div>
  );
};