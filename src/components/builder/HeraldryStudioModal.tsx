import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Sparkles,
  Check,
  Shuffle,
  Wand2,
  Search,
  Crown,
  Shield,
  Trash2,
  RotateCcw,
  Upload,
  FlipHorizontal,
  FlipVertical,
  Plus,
} from 'lucide-react';
import {
  ALL_TINCTURES,
  BRISURE_ORDER,
  CHARGE_CATEGORIES,
  FURS,
  SHAPES,
  BaseShape,
  BrisureId,
  CadencyMethod,
  ChargeCategory,
  DivisionId,
  HeraldicFill,
  HeraldicRankTier,
  HeraldryConfig,
  LineStyle,
  OrdinaryId,
  TinctureName,
  generateHeraldry,
  getChargeMeta,
  getAvailableChargeIds,
  parseBlazon,
  renderHeraldry,
} from '../../engine/heraldry';
import {
  cloneHeraldryConfig,
  configToCoatOfArmsData,
} from '../../utils/heraldryBridge';
import {
  deleteHeraldryChargePermanently,
  extractSvgPathAndViewBox,
  getHeraldryCatalog,
  initHeraldryCatalog,
  restoreHeraldryCharge,
  saveCustomHeraldryCharge,
  subscribeHeraldryCatalog,
} from '../../utils/heraldryCatalog';
import type { CoatOfArmsData, WorldState } from '../../types/world';
import { HeraldryShield } from '../HeraldryShield';

export interface HeraldryEditTarget {
  kind: 'realm' | 'county' | 'burg' | 'character' | 'house';
  id: string;
  label: string;
  initialCoatOfArms?: CoatOfArmsData;
}

interface HeraldryStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  world: WorldState;
  target: HeraldryEditTarget | null;
  onSaveCoatOfArms: (target: HeraldryEditTarget, nextArms: CoatOfArmsData) => void;
}

const DIVISIONS: DivisionId[] = [
  'plain',
  'per-pale',
  'per-fess',
  'per-bend',
  'per-bend-sinister',
  'per-chevron',
  'per-pall',
  'tierced-pale',
  'tierced-fess',
  'quarterly',
  'per-saltire',
  'gyronny',
  'paly',
  'barry',
  'bendy',
  'chevronny',
  'pily',
  'chequy',
  'lozengy',
  'seme-fleur',
  'seme-mullet',
  'seme-rose',
  'seme-crown',
  'crusilly',
];

const LINE_STYLES: LineStyle[] = [
  'plain',
  'wavy',
  'indented',
  'embattled',
  'engrailed',
  'invected',
];

const ORDINARIES: OrdinaryId[] = [
  'none',
  'chief',
  'fess',
  'barrulets',
  'pale',
  'cross',
  'saltire',
  'pall',
  'chevron',
  'chevron-inverted',
  'bend',
  'bend-sinister',
  'bordure',
  'orle',
  'double-tressure',
  'pile',
  'canton',
  'quarter',
  'flaunches',
];

const TINCTURE_NAMES = Object.keys(ALL_TINCTURES) as TinctureName[];
const FUR_NAMES = Object.keys(FURS) as (keyof typeof FURS)[];
const ALL_FILLS: HeraldicFill[] = [...TINCTURE_NAMES, ...FUR_NAMES];
const SHAPE_IDS = Object.keys(SHAPES) as BaseShape[];

function resolveInitialConfig(target: HeraldryEditTarget | null, world: WorldState): HeraldryConfig {
  if (target?.initialCoatOfArms?.config) {
    return cloneHeraldryConfig(target.initialCoatOfArms.config);
  }
  if (target) {
    if (target.kind === 'realm') {
      const r = world.realms.find((rm) => rm.id === target.id);
      if (r?.heraldry?.config) return cloneHeraldryConfig(r.heraldry.config);
    } else if (target.kind === 'county') {
      const c = world.counties.find((ct) => ct.id === target.id);
      if (c?.coatOfArms?.config) return cloneHeraldryConfig(c.coatOfArms.config);
    } else if (target.kind === 'burg') {
      const b = world.burgs.find((bg) => bg.id === target.id);
      if (b?.coatOfArms?.config) return cloneHeraldryConfig(b.coatOfArms.config);
      const bCounty = b?.countyId ? world.counties.find((ct) => ct.id === b.countyId) : undefined;
      if (bCounty?.coatOfArms?.config) return cloneHeraldryConfig(bCounty.coatOfArms.config);
      const bRealm = b?.stateId ? world.realms.find((rm) => rm.id === b.stateId) : undefined;
      if (bRealm?.heraldry?.config) return cloneHeraldryConfig(bRealm.heraldry.config);
    } else if (target.kind === 'character') {
      const ch = world.characters.find((c) => c.id === target.id);
      if (ch?.coatOfArms?.config) return cloneHeraldryConfig(ch.coatOfArms.config);
    } else if (target.kind === 'house') {
      const ch = world.characters.find(
        (c) => (c.houseName || '').toLowerCase() === target.id.toLowerCase() && c.coatOfArms?.config
      );
      if (ch?.coatOfArms?.config) return cloneHeraldryConfig(ch.coatOfArms.config);
    }
  }
  return cloneHeraldryConfig(generateHeraldry(target?.label || 'Atlas Imperialis').config);
}

export const HeraldryStudioModal: React.FC<HeraldryStudioModalProps> = ({
  isOpen,
  onClose,
  world,
  target,
  onSaveCoatOfArms,
}) => {
  const [config, setConfig] = useState<HeraldryConfig>(() => resolveInitialConfig(target, world));
  const [blazonInput, setBlazonInput] = useState('');
  const [parseFeedback, setParseFeedback] = useState<string | null>(null);
  const [chargeCategory, setChargeCategory] = useState<'all' | ChargeCategory>('all');
  const [chargeSearch, setChargeSearch] = useState('');
  const [previewAchievement, setPreviewAchievement] = useState(false);
  const [previewRankTier, setPreviewRankTier] = useState<HeraldicRankTier>('king');
  const [catalogState, setCatalogState] = useState(() => getHeraldryCatalog());
  const [catalogTick, setCatalogTick] = useState(0);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [catalogFeedback, setCatalogFeedback] = useState<string | null>(null);
  const [showDeletedDrawer, setShowDeletedDrawer] = useState(false);
  const [showImportPanel, setShowImportPanel] = useState(false);
  const [importLabel, setImportLabel] = useState('');
  const [importCategory, setImportCategory] = useState<ChargeCategory>('civic');
  const [importRawSvg, setImportRawSvg] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const svgFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const unsub = subscribeHeraldryCatalog((next) => {
      setCatalogState(next);
      setCatalogTick((t) => t + 1);
    });
    initHeraldryCatalog().catch(() => {});
    return unsub;
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const init = resolveInitialConfig(target, world);
    setConfig(init);
    setBlazonInput('');
    setParseFeedback(null);
    setChargeSearch('');
    setPendingDeleteId(null);
    setCatalogFeedback(null);
    setImportError(null);
    initHeraldryCatalog().catch(() => {});
  }, [isOpen, target?.id, target?.kind, target?.label, target?.initialCoatOfArms]);

  const availableChargeIds = useMemo(
    () => getAvailableChargeIds(),
    [catalogTick, catalogState]
  );

  const previewResult = useMemo(
    () => renderHeraldry(config, { width: 180, height: 216 }),
    [config, catalogTick]
  );
  const previewCoa = useMemo(() => configToCoatOfArmsData(previewResult), [previewResult]);
  const filteredCharges = useMemo(() => {
    const q = chargeSearch.trim().toLowerCase();
    return availableChargeIds.filter((cid) => {
      const meta = getChargeMeta(cid);
      if (!meta) return false;
      if (chargeCategory !== 'all' && meta.category !== chargeCategory) return false;
      if (q && !cid.toLowerCase().includes(q) && !meta.singular.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [availableChargeIds, chargeCategory, chargeSearch]);

  const importPreview = useMemo(() => {
    if (!importRawSvg.trim()) return null;
    return extractSvgPathAndViewBox(importRawSvg);
  }, [importRawSvg]);

  if (!isOpen || !target) return null;

  const updateCharge = (patch: Partial<NonNullable<HeraldryConfig['charge']>>) => {
    setConfig((prev) => (prev.charge ? { ...prev, charge: { ...prev.charge, ...patch } } : prev));
  };

  const resetChargeTransforms = () => {
    updateCharge({
      scale: 1,
      offsetX: 0,
      offsetY: 0,
      rotation: 0,
      flipX: false,
      flipY: false,
      opacity: 1,
      strokeEnabled: false,
      strokeWidth: 1,
      strokeColor: '#0f172a',
      customFillHex: undefined,
    });
  };

  const handleConfirmDeleteCharge = async (id: string) => {
    const meta = getChargeMeta(id);
    const label = meta?.singular || id;
    const res = await deleteHeraldryChargePermanently(id);
    setPendingDeleteId(null);
    if (res.ok) {
      if (config.charge?.type === id) {
        setConfig((prev) => ({ ...prev, charge: null }));
      }
      setCatalogFeedback(
        res.persistedToServer
          ? `Permanently deleted "${label}" from the heraldry library.`
          : `Deleted "${label}" (saved in this browser).`
      );
    } else {
      setCatalogFeedback(res.error || 'Could not delete charge.');
    }
  };

  const handleRestoreCharge = async (id: string) => {
    const meta = getChargeMeta(id);
    await restoreHeraldryCharge(id);
    setCatalogFeedback(`Restored "${meta?.singular || id}".`);
  };

  const handleSvgFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      setImportRawSvg(content);
      if (!importLabel.trim()) {
        setImportLabel(file.name.replace(/\.svg$/i, '').replace(/[_-]+/g, ' ').trim());
      }
      setImportError(null);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleSaveCustomSvg = async () => {
    if (!importPreview || !importPreview.path) {
      setImportError(importPreview?.error || 'Paste valid SVG markup or path data first.');
      return;
    }
    const res = await saveCustomHeraldryCharge({
      label: importLabel,
      category: importCategory,
      path: importPreview.path,
      viewBoxSize: importPreview.viewBoxSize,
    });
    if (!res.ok || !res.id) {
      setImportError(res.error || 'Could not save custom SVG.');
      return;
    }
    setConfig((prev) => ({
      ...prev,
      charge: {
        type: res.id!,
        count: prev.charge?.count || 1,
        context: prev.charge?.context || 'field',
        tincture: prev.charge?.tincture || 'Or',
        counterchanged: false,
        strokeEnabled: false,
      },
    }));
    setCatalogFeedback(
      res.persistedToServer
        ? `Saved custom SVG "${importLabel.trim()}" permanently.`
        : `Saved custom SVG "${importLabel.trim()}" in this browser.`
    );
    setImportLabel('');
    setImportRawSvg('');
    setImportError(null);
    setShowImportPanel(false);
  };

  const updateField = (patch: Partial<HeraldryConfig['field']>) => {
    setConfig((prev) => ({
      ...prev,
      field: {
        ...prev.field,
        ...patch,
        secondary:
          (patch.division ?? prev.field.division) === 'plain'
            ? undefined
            : patch.secondary ?? prev.field.secondary ?? 'Or',
      },
    }));
  };

  const updateOrdinary = (patch: Partial<HeraldryConfig['ordinary']>) => {
    setConfig((prev) => ({
      ...prev,
      ordinary: {
        ...prev.ordinary,
        ...patch,
        tincture:
          (patch.type ?? prev.ordinary.type) === 'none'
            ? undefined
            : patch.tincture ?? prev.ordinary.tincture ?? 'Or',
      },
    }));
  };

  const handleParseBlazon = () => {
    const text = blazonInput.trim();
    if (!text) return;
    const parsed = parseBlazon(text, config.shape);
    setConfig(parsed);
    setParseFeedback('Parsed blazon grammar into shield geometry.');
  };

  const currentCadency = config.cadency?.[0];

  const modalNode = (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 backdrop-blur-sm p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[94vh] sm:max-h-[88vh] bg-stone-950 border border-stone-700/80 rounded-xl shadow-2xl flex flex-col overflow-hidden text-stone-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-5 py-3 border-b border-stone-800 bg-stone-900/90 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-bold tracking-wide text-amber-200 truncate">
                Heraldry &amp; Blazon Studio · {target.label}
              </h2>
              <p className="hidden sm:block text-[11px] text-stone-400">
                Design field partitions, ordinaries, vector charges, cadency marks, or parse classic blazon text
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-stone-400 hover:text-white hover:bg-stone-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 flex flex-col md:grid md:grid-cols-[280px_1fr] min-h-0 overflow-y-auto md:overflow-hidden">
          {/* Left Preview + Blazon */}
          <div className="border-b md:border-b-0 md:border-r border-stone-800 bg-stone-900/40 p-4 sm:p-5 flex flex-col items-center gap-3 sm:gap-4 md:overflow-y-auto shrink-0">
            <div className="flex w-full gap-1 bg-stone-950 p-1 rounded-lg border border-stone-800">
              <button
                type="button"
                onClick={() => setPreviewAchievement(false)}
                className={`flex-1 py-1 px-2 rounded text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
                  !previewAchievement ? 'bg-amber-600/25 text-amber-200 border border-amber-500/40' : 'text-stone-400 hover:text-stone-200'
                }`}
              >
                <Shield className="w-3 h-3" />
                Escutcheon
              </button>
              <button
                type="button"
                onClick={() => setPreviewAchievement(true)}
                className={`flex-1 py-1 px-2 rounded text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${
                  previewAchievement ? 'bg-amber-600/25 text-amber-200 border border-amber-500/40' : 'text-stone-400 hover:text-stone-200'
                }`}
              >
                <Crown className="w-3 h-3" />
                Achievement
              </button>
            </div>

            {previewAchievement && (
              <div className="w-full">
                <select
                  value={previewRankTier}
                  onChange={(e) => setPreviewRankTier(e.target.value as HeraldicRankTier)}
                  className="w-full px-2.5 py-1 rounded-lg bg-stone-950 border border-stone-700 text-[11px] text-amber-200"
                >
                  <option value="emperor">Imperial Crown (Emperor)</option>
                  <option value="king">Sovereign Crown (King)</option>
                  <option value="duke">Ducal Coronet (Duke)</option>
                  <option value="count">Comital Coronet (Count)</option>
                  <option value="baron">Baronial Circlet (Baron)</option>
                  <option value="mayor">Civic Mural Crown (Burg)</option>
                  <option value="commoner">Tilting Helm &amp; Torse</option>
                </select>
              </div>
            )}

            <div className="p-3 sm:p-4 rounded-xl bg-stone-950/90 border border-stone-800 flex items-center justify-center w-full">
              <HeraldryShield
                coatOfArms={previewCoa}
                shape={config.shape}
                width={previewAchievement ? 204 : 152}
                height={previewAchievement ? 218 : 184}
                showTooltip={false}
                achievement={previewAchievement}
                rankTier={previewRankTier}
                motto={target.label}
                showMotto={previewAchievement}
              />
            </div>

            <div className="w-full space-y-1.5">
              <div className="text-[10px] uppercase tracking-wider text-stone-400 font-semibold">
                Official Blazon
              </div>
              <div className="p-2.5 rounded-lg bg-stone-950 border border-stone-800 text-xs italic text-amber-200 leading-relaxed">
                {previewResult.blazon}
              </div>
            </div>

            <div className="w-full space-y-1.5">
              <label className="block text-[10px] uppercase tracking-wider text-stone-400 font-semibold">
                Parse From Blazon
              </label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={blazonInput}
                  onChange={(e) => setBlazonInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleParseBlazon();
                  }}
                  placeholder="Azure, a lion rampant Or"
                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
                />
                <button
                  type="button"
                  onClick={handleParseBlazon}
                  className="px-2.5 py-1.5 rounded-lg bg-stone-800 hover:bg-amber-600/25 border border-stone-700 text-amber-300 text-xs font-medium flex items-center gap-1 cursor-pointer shrink-0"
                  title="Parse Blazon Text"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  Parse
                </button>
              </div>
              {parseFeedback && (
                <p className="text-[10px] text-emerald-400">{parseFeedback}</p>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                const rand = generateHeraldry(`${target.id}_${Date.now()}`, { shape: config.shape });
                setConfig(rand.config);
                setParseFeedback(null);
              }}
              className="w-full py-1.5 px-3 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 text-stone-200 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Shuffle className="w-3.5 h-3.5 text-amber-400" />
              Randomize Escutcheon
            </button>
          </div>

          {/* Right Form Controls */}
          <div className="p-4 sm:p-5 md:overflow-y-auto space-y-5 text-xs">
            {/* 1. Escutcheon & Field */}
            <section className="space-y-3">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-amber-300 border-b border-stone-800 pb-1">
                1. Escutcheon &amp; Field Partition
              </h3>
              <div>
                <label className="block text-[10px] text-stone-400 mb-1.5">Escutcheon Silhouette ({SHAPE_IDS.length})</label>
                <div className="grid grid-cols-8 gap-1.5">
                  {SHAPE_IDS.map((s) => {
                    const active = config.shape === s;
                    return (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setConfig((p) => ({ ...p, shape: s }))}
                        title={s}
                        className={`flex flex-col items-center justify-center p-1 rounded border cursor-pointer transition-colors ${
                          active
                            ? 'bg-amber-600/25 border-amber-500 text-amber-200'
                            : 'bg-stone-900 border-stone-800 text-stone-400 hover:border-stone-600 hover:text-stone-200'
                        }`}
                      >
                        <svg viewBox="0 0 200 240" className="w-5 h-6">
                          <path d={SHAPES[s].path} fill="currentColor" fillOpacity={active ? 0.35 : 0.2} stroke="currentColor" strokeWidth="12" strokeLinejoin="round" />
                        </svg>
                        <span className="text-[9px] truncate max-w-full capitalize">{s}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] text-stone-400 mb-1">Division ({DIVISIONS.length})</label>
                  <select
                    value={config.field.division}
                    onChange={(e) => updateField({ division: e.target.value as DivisionId })}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-stone-900 border border-stone-700 text-stone-100"
                  >
                    {DIVISIONS.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-stone-400 mb-1">Partition Line</label>
                  <select
                    value={config.field.lineStyle}
                    onChange={(e) => updateField({ lineStyle: e.target.value as LineStyle })}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-stone-900 border border-stone-700 text-stone-100"
                  >
                    {LINE_STYLES.map((ls) => (
                      <option key={ls} value={ls}>{ls}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] text-stone-400 mb-1">Primary Tincture / Fur</label>
                  <select
                    value={config.field.primary}
                    onChange={(e) => updateField({ primary: e.target.value as HeraldicFill })}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-stone-900 border border-stone-700 text-stone-100"
                  >
                    {ALL_FILLS.map((fill) => (
                      <option key={fill} value={fill}>{fill}</option>
                    ))}
                  </select>
                </div>
                {config.field.division !== 'plain' && (
                  <div>
                    <label className="block text-[10px] text-stone-400 mb-1">Secondary Tincture / Fur</label>
                    <select
                      value={config.field.secondary || 'Or'}
                      onChange={(e) => updateField({ secondary: e.target.value as HeraldicFill })}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-stone-900 border border-stone-700 text-stone-100"
                    >
                      {ALL_FILLS.map((fill) => (
                        <option key={fill} value={fill}>{fill}</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Shield Outer Border Controls */}
              <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-stone-800/70">
                <label className="flex items-center gap-2 text-[11px] text-stone-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.shieldOutline ?? true}
                    onChange={(e) =>
                      setConfig((p) => ({
                        ...p,
                        shieldOutline: e.target.checked,
                      }))
                    }
                  />
                  <span>Shield Border</span>
                </label>
                {(config.shieldOutline ?? true) && (
                  <>
                    <label className="flex items-center gap-2 text-[10px] text-stone-400">
                      <span>Width</span>
                      <input
                        type="range"
                        min={0.5}
                        max={10}
                        step={0.5}
                        value={config.shieldOutlineWidth ?? 4}
                        onChange={(e) =>
                          setConfig((p) => ({
                            ...p,
                            shieldOutlineWidth: Number(e.target.value),
                          }))
                        }
                        className="w-20 accent-amber-500 cursor-pointer"
                      />
                      <span className="font-mono text-stone-300 w-6">
                        {(config.shieldOutlineWidth ?? 4).toFixed(1)}
                      </span>
                    </label>
                    <label className="flex items-center gap-1.5 text-[10px] text-stone-400 cursor-pointer">
                      <span>Color</span>
                      <input
                        type="color"
                        value={config.shieldOutlineColor || '#0f172a'}
                        onChange={(e) =>
                          setConfig((p) => ({
                            ...p,
                            shieldOutlineColor: e.target.value,
                          }))
                        }
                        className="w-6 h-5 rounded border border-stone-700 bg-transparent cursor-pointer"
                      />
                    </label>
                  </>
                )}
              </div>
            </section>

            {/* 2. Ordinary */}
            <section className="space-y-3">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-amber-300 border-b border-stone-800 pb-1">
                2. Honorable Ordinary
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[10px] text-stone-400 mb-1">Ordinary ({ORDINARIES.length})</label>
                  <select
                    value={config.ordinary.type}
                    onChange={(e) => updateOrdinary({ type: e.target.value as OrdinaryId })}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-stone-900 border border-stone-700 text-stone-100"
                  >
                    {ORDINARIES.map((ord) => (
                      <option key={ord} value={ord}>{ord}</option>
                    ))}
                  </select>
                </div>
                {config.ordinary.type !== 'none' && (
                  <>
                    <div>
                      <label className="block text-[10px] text-stone-400 mb-1">Line Style</label>
                      <select
                        value={config.ordinary.lineStyle}
                        onChange={(e) => updateOrdinary({ lineStyle: e.target.value as LineStyle })}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-stone-900 border border-stone-700 text-stone-100"
                      >
                        {LINE_STYLES.map((ls) => (
                          <option key={ls} value={ls}>{ls}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] text-stone-400 mb-1">Tincture</label>
                      <select
                        value={config.ordinary.tincture || 'Or'}
                        onChange={(e) => updateOrdinary({ tincture: e.target.value as TinctureName })}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-stone-900 border border-stone-700 text-stone-100"
                      >
                        {TINCTURE_NAMES.map((t) => (
                          <option key={t} value={t}>{t}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] text-stone-400 mb-1">Fimbriation</label>
                      <select
                        value={config.ordinary.fimbriated || ''}
                        onChange={(e) =>
                          updateOrdinary({
                            fimbriated: e.target.value ? (e.target.value as TinctureName) : undefined,
                          })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg bg-stone-900 border border-stone-700 text-stone-100"
                      >
                        <option value="">None</option>
                        {TINCTURE_NAMES.map((t) => (
                          <option key={t} value={t}>{t}</option>
                        ))}
                      </select>
                    </div>
                  </>
                )}
              </div>
            </section>

            {/* 3. Charge */}
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-800 pb-1">
                <h3 className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  3. Vector Charge ({availableChargeIds.length} Charges)
                </h3>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowImportPanel((v) => !v);
                      setImportError(null);
                    }}
                    className={`px-2 py-1 rounded border text-[10px] font-medium flex items-center gap-1 cursor-pointer transition-colors ${
                      showImportPanel
                        ? 'bg-amber-600/25 border-amber-500 text-amber-200'
                        : 'bg-stone-900 border-stone-700 text-stone-300 hover:border-amber-500/60 hover:text-amber-200'
                    }`}
                  >
                    <Plus className="w-3 h-3" />
                    Import SVG
                  </button>
                  <div className="relative">
                    <Search className="w-3 h-3 text-stone-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={chargeSearch}
                      onChange={(e) => setChargeSearch(e.target.value)}
                      placeholder="Filter charges..."
                      className="pl-6 pr-2 py-1 rounded bg-stone-900 border border-stone-700 text-[11px] text-stone-100 w-36 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>
              </div>

              {catalogFeedback && (
                <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-emerald-950/50 border border-emerald-700/50 text-[11px] text-emerald-200">
                  <span>{catalogFeedback}</span>
                  <button
                    type="button"
                    onClick={() => setCatalogFeedback(null)}
                    className="text-emerald-300 hover:text-white cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}

              {/* Custom SVG Import Panel */}
              {showImportPanel && (
                <div className="p-3 rounded-lg bg-stone-900/90 border border-stone-700/80 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-amber-200">
                      Add Custom Vector SVG Charge
                    </span>
                    <button
                      type="button"
                      onClick={() => svgFileInputRef.current?.click()}
                      className="px-2 py-1 rounded bg-stone-800 hover:bg-stone-700 border border-stone-600 text-[10px] text-stone-200 flex items-center gap-1 cursor-pointer"
                    >
                      <Upload className="w-3 h-3" />
                      Upload .svg
                    </button>
                    <input
                      ref={svgFileInputRef}
                      type="file"
                      accept=".svg,image/svg+xml"
                      onChange={handleSvgFileSelect}
                      className="hidden"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={importLabel}
                      onChange={(e) => setImportLabel(e.target.value)}
                      placeholder="Charge name (e.g. Sunburst Crest)"
                      className="px-2.5 py-1.5 rounded bg-stone-950 border border-stone-700 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
                    />
                    <select
                      value={importCategory}
                      onChange={(e) => setImportCategory(e.target.value as ChargeCategory)}
                      className="px-2.5 py-1.5 rounded bg-stone-950 border border-stone-700 text-xs text-stone-100"
                    >
                      {CHARGE_CATEGORIES.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex gap-2 items-start">
                    <textarea
                      value={importRawSvg}
                      onChange={(e) => {
                        setImportRawSvg(e.target.value);
                        setImportError(null);
                      }}
                      rows={3}
                      placeholder='Paste <svg>...</svg>, <path d="..."/>, or raw path coordinates'
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded bg-stone-950 border border-stone-700 font-mono text-[10px] text-stone-200 focus:outline-none focus:border-amber-500"
                    />
                    <div className="w-16 h-16 shrink-0 rounded bg-stone-950 border border-stone-800 flex items-center justify-center text-amber-300">
                      {importPreview?.path ? (
                        <svg
                          viewBox={`0 0 ${importPreview.viewBoxSize} ${importPreview.viewBoxSize}`}
                          className="w-12 h-12"
                        >
                          <path d={importPreview.path} fill="currentColor" />
                        </svg>
                      ) : (
                        <span className="text-[9px] text-stone-500 text-center px-1">Preview</span>
                      )}
                    </div>
                  </div>
                  {(importError || (importPreview?.error && importRawSvg.trim())) && (
                    <p className="text-[10px] text-rose-400">{importError || importPreview?.error}</p>
                  )}
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowImportPanel(false)}
                      className="px-2.5 py-1 rounded bg-stone-800 hover:bg-stone-700 text-[11px] text-stone-300 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveCustomSvg}
                      className="px-3 py-1 rounded bg-amber-600 hover:bg-amber-500 text-[11px] font-semibold text-white cursor-pointer"
                    >
                      Save SVG Permanently
                    </button>
                  </div>
                </div>
              )}

              {/* Inline Permanent Delete Confirmation Bar */}
              {pendingDeleteId && (() => {
                const delMeta = getChargeMeta(pendingDeleteId);
                const delVb = delMeta?.viewBoxSize ?? 512;
                return (
                  <div className="flex flex-wrap items-center justify-between gap-2.5 p-2.5 rounded-lg bg-rose-950/60 border border-rose-500/60 text-xs">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {delMeta && (
                        <svg viewBox={`0 0 ${delVb} ${delVb}`} className="w-7 h-7 text-rose-200 shrink-0">
                          <path d={delMeta.path} fill="currentColor" />
                        </svg>
                      )}
                      <div className="min-w-0">
                        <div className="font-semibold text-rose-100 truncate">
                          Permanently delete &ldquo;{delMeta?.singular || pendingDeleteId}&rdquo;?
                        </div>
                        <div className="text-[10px] text-rose-300/90">
                          Removed from the builder library and excluded from future random generation.
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setPendingDeleteId(null)}
                        className="px-2.5 py-1 rounded bg-stone-900 hover:bg-stone-800 border border-stone-700 text-[11px] text-stone-200 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => handleConfirmDeleteCharge(pendingDeleteId)}
                        className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-500 text-[11px] font-semibold text-white flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        Delete Permanently
                      </button>
                    </div>
                  </div>
                );
              })()}

              <div className="flex flex-wrap gap-1">
                <button
                  type="button"
                  onClick={() => setChargeCategory('all')}
                  className={`px-2 py-0.5 rounded text-[10px] border cursor-pointer whitespace-nowrap ${
                    chargeCategory === 'all'
                      ? 'bg-amber-600/25 border-amber-500 text-amber-200'
                      : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200'
                  }`}
                >
                  All ({availableChargeIds.length})
                </button>
                {CHARGE_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setChargeCategory(cat.id)}
                    className={`px-2 py-0.5 rounded text-[10px] border cursor-pointer whitespace-nowrap ${
                      chargeCategory === cat.id
                        ? 'bg-amber-600/25 border-amber-500 text-amber-200'
                        : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              <div className="max-h-48 overflow-y-auto p-1.5 rounded-lg bg-stone-950 border border-stone-800 grid grid-cols-5 sm:grid-cols-7 gap-1">
                <button
                  type="button"
                  onClick={() => setConfig((p) => ({ ...p, charge: null }))}
                  className={`p-1.5 rounded border text-[10px] flex flex-col items-center justify-center cursor-pointer ${
                    !config.charge
                      ? 'bg-amber-600/25 border-amber-500 text-amber-200'
                      : 'bg-stone-900 border-stone-800 text-stone-400 hover:border-stone-600'
                  }`}
                  title="No Charge"
                >
                  <span className="font-semibold">None</span>
                </button>
                {filteredCharges.map((cid) => {
                  const meta = getChargeMeta(cid);
                  if (!meta) return null;
                  const active = config.charge?.type === cid;
                  const vb = meta.viewBoxSize ?? 512;
                  return (
                    <div
                      key={cid}
                      className={`group relative rounded border transition-colors ${
                        active
                          ? 'bg-amber-600/25 border-amber-500 text-amber-200'
                          : 'bg-stone-900 border-stone-800 text-stone-300 hover:border-stone-600 hover:text-amber-100'
                      }`}
                    >
                      <button
                        type="button"
                        title={meta.singular}
                        onClick={() =>
                          setConfig((p) => ({
                            ...p,
                            charge: {
                              ...(p.charge || {}),
                              type: cid,
                              count: p.charge?.count || 1,
                              context: p.charge?.context || 'field',
                              tincture: p.charge?.tincture || 'Or',
                              counterchanged: p.charge?.counterchanged || false,
                              strokeEnabled: p.charge?.strokeEnabled ?? false,
                            },
                          }))
                        }
                        className="w-full p-1.5 flex flex-col items-center justify-center gap-0.5 cursor-pointer"
                      >
                        <svg viewBox={`0 0 ${vb} ${vb}`} className="w-5 h-5 shrink-0">
                          <path d={meta.path} fill="currentColor" />
                        </svg>
                        <span className="text-[9px] leading-tight truncate max-w-full">
                          {meta.isCustom ? meta.singular : cid}
                        </span>
                      </button>
                      <button
                        type="button"
                        title={`Delete ${meta.singular} permanently`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setPendingDeleteId(cid);
                        }}
                        className="opacity-0 group-hover:opacity-100 focus:opacity-100 absolute top-0.5 right-0.5 p-0.5 rounded bg-stone-950/90 text-rose-400 hover:text-rose-200 hover:bg-rose-700/80 transition-opacity cursor-pointer"
                      >
                        <Trash2 className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Optional Recovery Drawer for Previously Deleted Built-in SVGs */}
              {catalogState.deletedChargeIds.length > 0 && (
                <div className="pt-0.5">
                  <button
                    type="button"
                    onClick={() => setShowDeletedDrawer((v) => !v)}
                    className="text-[10px] text-stone-400 hover:text-amber-300 cursor-pointer"
                  >
                    {showDeletedDrawer ? 'Hide' : 'Show'} deleted SVGs ({catalogState.deletedChargeIds.length})
                  </button>
                  {showDeletedDrawer && (
                    <div className="mt-1.5 flex flex-wrap gap-1.5 p-2 rounded-lg bg-stone-900/70 border border-stone-800">
                      {catalogState.deletedChargeIds.map((delId) => {
                        const delMeta = getChargeMeta(delId);
                        return (
                          <button
                            key={delId}
                            type="button"
                            onClick={() => handleRestoreCharge(delId)}
                            className="px-2 py-0.5 rounded bg-stone-950 border border-stone-700 hover:border-amber-500/60 text-[10px] text-stone-300 hover:text-amber-200 flex items-center gap-1 cursor-pointer"
                            title="Restore this SVG to the library"
                          >
                            <RotateCcw className="w-2.5 h-2.5" />
                            <span>{delMeta?.singular || delId}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Active Charge Placement, Tincture & SVG Controls */}
              {config.charge && (
                <div className="space-y-3 p-3 rounded-lg bg-stone-900/60 border border-stone-800">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-stone-800/80">
                    <span className="text-[11px] font-semibold text-amber-200">
                      SVG Controls · {getChargeMeta(config.charge.type)?.singular || config.charge.type}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={resetChargeTransforms}
                        className="px-2 py-0.5 rounded bg-stone-800 hover:bg-stone-700 text-[10px] text-stone-300 flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-2.5 h-2.5" />
                        Reset
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDeleteId(config.charge!.type)}
                        className="px-2 py-0.5 rounded bg-rose-950/70 hover:bg-rose-800/80 border border-rose-700/60 text-[10px] text-rose-200 flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-2.5 h-2.5" />
                        Delete SVG
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                    <div>
                      <label className="block text-[10px] text-stone-400 mb-1">Count &amp; Placement</label>
                      <div className="flex gap-1.5">
                        <select
                          value={config.charge.count}
                          onChange={(e) => updateCharge({ count: Number(e.target.value) as 1 | 3 })}
                          className="w-16 px-2 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                        >
                          <option value={1}>1</option>
                          <option value={3}>3</option>
                        </select>
                        <select
                          value={config.charge.context}
                          onChange={(e) =>
                            updateCharge({
                              context: e.target.value as 'field' | 'on-chief' | 'on-fess' | 'on-ordinary',
                            })
                          }
                          className="flex-1 min-w-0 px-2 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                        >
                          <option value="field">Field</option>
                          <option value="on-chief">On Chief</option>
                          <option value="on-fess">On Fess</option>
                          <option value="on-ordinary">On Ordinary</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10px] text-stone-400 mb-1">Charge Tincture</label>
                      <div className="flex items-center gap-1.5">
                        <select
                          disabled={config.charge.counterchanged}
                          value={config.charge.tincture || 'Or'}
                          onChange={(e) =>
                            updateCharge({
                              tincture: e.target.value as TinctureName,
                              customFillHex: undefined,
                            })
                          }
                          className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-stone-100 disabled:opacity-45"
                        >
                          {TINCTURE_NAMES.map((t) => (
                            <option key={t} value={t}>{t}</option>
                          ))}
                        </select>
                        <input
                          type="color"
                          title="Custom SVG Fill Color"
                          disabled={config.charge.counterchanged}
                          value={
                            config.charge.customFillHex ||
                            ALL_TINCTURES[config.charge.tincture || 'Or']?.hex ||
                            '#F6C844'
                          }
                          onChange={(e) => updateCharge({ customFillHex: e.target.value })}
                          className="w-8 h-8 rounded border border-stone-700 bg-transparent cursor-pointer disabled:opacity-40 shrink-0"
                        />
                      </div>
                    </div>

                    <label className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-stone-950 border border-stone-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={config.charge.counterchanged}
                        onChange={(e) => updateCharge({ counterchanged: e.target.checked })}
                      />
                      <span>Counterchanged</span>
                    </label>
                  </div>

                  {/* Size, Position, Rotation, Opacity & Flip */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                    <label className="space-y-1 text-[10px] text-stone-400">
                      <div className="flex justify-between">
                        <span>Scale</span>
                        <span className="font-mono text-stone-200">
                          {Math.round((config.charge.scale ?? 1) * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.4}
                        max={1.8}
                        step={0.05}
                        value={config.charge.scale ?? 1}
                        onChange={(e) => updateCharge({ scale: Number(e.target.value) })}
                        className="w-full accent-amber-500 cursor-pointer"
                      />
                    </label>
                    <label className="space-y-1 text-[10px] text-stone-400">
                      <div className="flex justify-between">
                        <span>Offset X</span>
                        <span className="font-mono text-stone-200">{config.charge.offsetX ?? 0}</span>
                      </div>
                      <input
                        type="range"
                        min={-60}
                        max={60}
                        step={1}
                        value={config.charge.offsetX ?? 0}
                        onChange={(e) => updateCharge({ offsetX: Number(e.target.value) })}
                        className="w-full accent-amber-500 cursor-pointer"
                      />
                    </label>
                    <label className="space-y-1 text-[10px] text-stone-400">
                      <div className="flex justify-between">
                        <span>Offset Y</span>
                        <span className="font-mono text-stone-200">{config.charge.offsetY ?? 0}</span>
                      </div>
                      <input
                        type="range"
                        min={-60}
                        max={60}
                        step={1}
                        value={config.charge.offsetY ?? 0}
                        onChange={(e) => updateCharge({ offsetY: Number(e.target.value) })}
                        className="w-full accent-amber-500 cursor-pointer"
                      />
                    </label>
                    <label className="space-y-1 text-[10px] text-stone-400">
                      <div className="flex justify-between">
                        <span>Rotation</span>
                        <span className="font-mono text-stone-200">{config.charge.rotation ?? 0}°</span>
                      </div>
                      <input
                        type="range"
                        min={-180}
                        max={180}
                        step={5}
                        value={config.charge.rotation ?? 0}
                        onChange={(e) => updateCharge({ rotation: Number(e.target.value) })}
                        className="w-full accent-amber-500 cursor-pointer"
                      />
                    </label>
                  </div>

                  {/* Flip, Opacity & Optional Outline */}
                  <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-stone-800/70">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => updateCharge({ flipX: !config.charge?.flipX })}
                        className={`px-2 py-1 rounded border text-[10px] flex items-center gap-1 cursor-pointer ${
                          config.charge.flipX
                            ? 'bg-amber-600/25 border-amber-500 text-amber-200'
                            : 'bg-stone-950 border-stone-700 text-stone-300 hover:border-stone-500'
                        }`}
                      >
                        <FlipHorizontal className="w-3 h-3" />
                        Flip H
                      </button>
                      <button
                        type="button"
                        onClick={() => updateCharge({ flipY: !config.charge?.flipY })}
                        className={`px-2 py-1 rounded border text-[10px] flex items-center gap-1 cursor-pointer ${
                          config.charge.flipY
                            ? 'bg-amber-600/25 border-amber-500 text-amber-200'
                            : 'bg-stone-950 border-stone-700 text-stone-300 hover:border-stone-500'
                        }`}
                      >
                        <FlipVertical className="w-3 h-3" />
                        Flip V
                      </button>
                    </div>

                    <label className="flex items-center gap-2 text-[10px] text-stone-400">
                      <span>Opacity</span>
                      <input
                        type="range"
                        min={0.2}
                        max={1}
                        step={0.05}
                        value={config.charge.opacity ?? 1}
                        onChange={(e) => updateCharge({ opacity: Number(e.target.value) })}
                        className="w-20 accent-amber-500 cursor-pointer"
                      />
                      <span className="font-mono text-stone-200 w-8">
                        {Math.round((config.charge.opacity ?? 1) * 100)}%
                      </span>
                    </label>

                    <label className="flex items-center gap-1.5 text-[10px] text-stone-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(config.charge.strokeEnabled)}
                        onChange={(e) => updateCharge({ strokeEnabled: e.target.checked })}
                      />
                      <span>SVG Outline</span>
                    </label>

                    {config.charge.strokeEnabled && (
                      <>
                        <label className="flex items-center gap-1.5 text-[10px] text-stone-400">
                          <span>Stroke</span>
                          <input
                            type="range"
                            min={0.2}
                            max={4}
                            step={0.2}
                            value={config.charge.strokeWidth ?? 1}
                            onChange={(e) => updateCharge({ strokeWidth: Number(e.target.value) })}
                            className="w-16 accent-amber-500 cursor-pointer"
                          />
                          <span className="font-mono text-stone-200 w-6">
                            {(config.charge.strokeWidth ?? 1).toFixed(1)}
                          </span>
                        </label>
                        <input
                          type="color"
                          title="SVG Outline Color"
                          value={config.charge.strokeColor || '#0f172a'}
                          onChange={(e) => updateCharge({ strokeColor: e.target.value })}
                          className="w-6 h-5 rounded border border-stone-700 bg-transparent cursor-pointer"
                        />
                      </>
                    )}
                  </div>
                </div>
              )}
            </section>

            {/* 4. Cadency / Brisure */}
            <section className="space-y-3">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-amber-300 border-b border-stone-800 pb-1">
                4. Cadency &amp; Marks of Difference
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[10px] text-stone-400 mb-1">Cadency Method</label>
                  <select
                    value={currentCadency?.method || 'none'}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === 'none') {
                        setConfig((p) => ({ ...p, cadency: [] }));
                      } else {
                        const method = val as Exclude<CadencyMethod, 'auto'>;
                        setConfig((p) => ({
                          ...p,
                          cadency: [
                            {
                              method,
                              brisure: method === 'brisure' ? currentCadency?.brisure || 'label' : undefined,
                              tincture: currentCadency?.tincture || 'Argent',
                              generation: 1,
                              branchSeed: target.id,
                            },
                          ],
                        }));
                      }
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-stone-900 border border-stone-700 text-stone-100"
                  >
                    <option value="none">None (Head of House)</option>
                    <option value="brisure">Brisure</option>
                    <option value="bordure">Cadency Bordure</option>
                    <option value="bordure-compony">Bordure Compony</option>
                    <option value="bendlet">Bendlet</option>
                    <option value="baton-sinister">Baton Sinister</option>
                    <option value="canton">Cadency Canton</option>
                  </select>
                </div>

                {currentCadency && (
                  <>
                    {currentCadency.method === 'brisure' && (
                      <div>
                        <label className="block text-[10px] text-stone-400 mb-1">Brisure Mark</label>
                        <select
                          value={currentCadency.brisure || 'label'}
                          onChange={(e) =>
                            setConfig((p) => ({
                              ...p,
                              cadency: p.cadency.map((m, i) =>
                                i === 0 ? { ...m, brisure: e.target.value as BrisureId } : m
                              ),
                            }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg bg-stone-900 border border-stone-700 text-stone-100"
                        >
                          {BRISURE_ORDER.map((b, idx) => (
                            <option key={b} value={b}>
                              {idx + 1}. {b}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    <div>
                      <label className="block text-[10px] text-stone-400 mb-1">Mark Tincture</label>
                      <select
                        value={currentCadency.tincture}
                        onChange={(e) =>
                          setConfig((p) => ({
                            ...p,
                            cadency: p.cadency.map((m, i) =>
                              i === 0 ? { ...m, tincture: e.target.value as TinctureName } : m
                            ),
                          }))
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg bg-stone-900 border border-stone-700 text-stone-100"
                      >
                        {TINCTURE_NAMES.map((t) => (
                          <option key={t} value={t}>{t}</option>
                        ))}
                      </select>
                    </div>
                  </>
                )}
              </div>
            </section>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 border-t border-stone-800 bg-stone-900/90 shrink-0">
          <span className="hidden sm:inline text-[11px] text-stone-400">
            Saving syncs banners across royal dynasties, vassal fiefs, and army standards.
          </span>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onSaveCoatOfArms(target, previewCoa);
                onClose();
              }}
              className="px-4 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              Save Coat of Arms
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
};
