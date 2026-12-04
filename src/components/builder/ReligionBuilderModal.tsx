import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Plus,
  Shuffle,
  Check,
  Trash2,
  Paintbrush,
  Search,
  MapPin,
  BookOpen,
  Scale,
  Globe,
} from 'lucide-react';
import type { Religion, WorldState } from '../../types/world';
import {
  RELIGION_ARCHETYPES,
  RELIGION_SYMBOL_POOL,
  RELIGION_COLOR_PALETTE,
  ALL_RELIGION_TENETS,
  generateDraftReligionFromArchetype,
} from '../../engine/fantasyTables';
import {
  createReligion,
  updateReligion,
  deleteReligion,
  assignReligionToTerritories,
} from '../../engine/worldEditor';

export interface ReligionBuilderModalProps {
  isOpen: boolean;
  onClose: () => void;
  world: WorldState;
  initialReligionKey?: string | null;
  onUpdateWorld: (nextWorld: WorldState) => void;
  onPaintReligionOnMap?: (religionIdOrName: string) => void;
  onNotify?: (message: string) => void;
}

type BuilderTab = 'creed' | 'tenets' | 'territories';

interface ReligionDraft {
  name: string;
  theologyFamily: string;
  deity: string;
  clergyTitle: string;
  sacredText: string;
  pilgrimageRite: string;
  doctrine: string;
  sacredMyth: string;
  holySiteBurgId: string;
  symbol: string;
  color: string;
  tenets: string[];
  zealousness: number;
}

function religionToDraft(rel: Religion): ReligionDraft {
  return {
    name: rel.name || '',
    theologyFamily: rel.theologyFamily || 'Custom Tradition',
    deity: rel.deity || '',
    clergyTitle: rel.clergyTitle || 'High Prelate',
    sacredText: rel.sacredText || '',
    pilgrimageRite: rel.pilgrimageRite || '',
    doctrine: rel.doctrine || '',
    sacredMyth: rel.sacredMyth || '',
    holySiteBurgId: rel.holySiteBurgId || '',
    symbol: rel.symbol || '☀️',
    color: rel.color || '#EAB308',
    tenets: [...(rel.tenets || [])],
    zealousness: Math.round(rel.zealousness ?? 55),
  };
}

function buildBlankDraft(world: WorldState, family?: string): ReligionDraft {
  const existingNames = new Set((world.religions || []).map((r) => r.name.toLowerCase()));
  const gen = generateDraftReligionFromArchetype(family, undefined, existingNames);
  return {
    name: gen.name,
    theologyFamily: gen.theologyFamily || 'Solar & Celestial Monotheism',
    deity: gen.deity,
    clergyTitle: gen.clergyTitle || 'High Prelate',
    sacredText: gen.sacredText || '',
    pilgrimageRite: gen.pilgrimageRite || '',
    doctrine: gen.doctrine,
    sacredMyth: gen.sacredMyth,
    holySiteBurgId: '',
    symbol: gen.symbol,
    color: gen.color,
    tenets: [...(gen.tenets || [])],
    zealousness: Math.round(gen.zealousness ?? 55),
  };
}

export const ReligionBuilderModal: React.FC<ReligionBuilderModalProps> = ({
  isOpen,
  onClose,
  world,
  initialReligionKey,
  onUpdateWorld,
  onPaintReligionOnMap,
  onNotify,
}) => {
  const religions = world.religions || [];
  const [selectedId, setSelectedId] = useState<string | '__new__'>(() => {
    if (initialReligionKey) {
      const hit = religions.find(
        (r) =>
          r.id === initialReligionKey ||
          r.name.toLowerCase() === initialReligionKey.trim().toLowerCase()
      );
      if (hit) return hit.id;
    }
    return religions[0]?.id || '__new__';
  });
  const [activeTab, setActiveTab] = useState<BuilderTab>('creed');
  const [listFilter, setListFilter] = useState('');
  const [territoryFilter, setTerritoryFilter] = useState('');
  const [customTenetInput, setCustomTenetInput] = useState('');
  const [cascadeCountiesOnAdopt, setCascadeCountiesOnAdopt] = useState(true);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const selectedReligion =
    selectedId === '__new__' ? undefined : religions.find((r) => r.id === selectedId) || religions[0];

  const [draft, setDraft] = useState<ReligionDraft>(() =>
    selectedReligion ? religionToDraft(selectedReligion) : buildBlankDraft(world)
  );

  useEffect(() => {
    if (!isOpen) return;
    setConfirmDelete(false);
    if (initialReligionKey === '__new__') {
      setSelectedId('__new__');
      setDraft(buildBlankDraft(world));
      setActiveTab('creed');
      return;
    }
    const hit = initialReligionKey
      ? religions.find(
          (r) =>
            r.id === initialReligionKey ||
            r.name.toLowerCase() === initialReligionKey.trim().toLowerCase()
        )
      : undefined;
    const target = hit || religions[0];
    if (target) {
      setSelectedId(target.id);
      setDraft(religionToDraft(target));
    } else {
      setSelectedId('__new__');
      setDraft(buildBlankDraft(world));
    }
  }, [isOpen, initialReligionKey]);

  const selectExistingReligion = (rel: Religion) => {
    setSelectedId(rel.id);
    setDraft(religionToDraft(rel));
    setConfirmDelete(false);
  };

  const startNewFaith = () => {
    setSelectedId('__new__');
    setDraft(buildBlankDraft(world));
    setActiveTab('creed');
    setConfirmDelete(false);
  };

  const statsByReligion = useMemo(() => {
    const map = new Map<string, { realms: number; counties: number }>();
    for (const rel of religions) {
      const key = rel.name.trim().toLowerCase();
      map.set(rel.id, {
        realms: (world.realms || []).filter((r) => (r.religion || '').trim().toLowerCase() === key).length,
        counties: (world.counties || []).filter((c) => (c.religion || '').trim().toLowerCase() === key).length,
      });
    }
    return map;
  }, [religions, world.realms, world.counties]);

  const sortedBurgs = useMemo(() => {
    const realmById = new Map((world.realms || []).map((r) => [r.id, r.name]));
    return [...(world.burgs || [])]
      .sort((a, b) => {
        const aScore = (a.type === 'Ancient Sanctuary' ? 0 : 1) + (a.isCapital ? 0 : 1);
        const bScore = (b.type === 'Ancient Sanctuary' ? 0 : 1) + (b.isCapital ? 0 : 1);
        if (aScore !== bScore) return aScore - bScore;
        return a.name.localeCompare(b.name);
      })
      .map((b) => ({
        burg: b,
        realmName: realmById.get(b.stateId) || 'Independent',
      }));
  }, [world.burgs, world.realms]);

  const filteredReligions = useMemo(() => {
    const q = listFilter.trim().toLowerCase();
    if (!q) return religions;
    return religions.filter((r) =>
      `${r.name} ${r.deity} ${r.theologyFamily || ''}`.toLowerCase().includes(q)
    );
  }, [religions, listFilter]);

  if (!isOpen) return null;

  const isCreating = selectedId === '__new__' || !selectedReligion;

  const handleRandomizeDraft = (familyOverride?: string) => {
    const existingNames = new Set(
      religions
        .filter((r) => isCreating || r.id !== selectedReligion?.id)
        .map((r) => r.name.toLowerCase())
    );
    const gen = generateDraftReligionFromArchetype(
      familyOverride || draft.theologyFamily,
      undefined,
      existingNames
    );
    setDraft((prev) => ({
      ...prev,
      name: gen.name,
      theologyFamily: gen.theologyFamily || prev.theologyFamily,
      deity: gen.deity,
      clergyTitle: gen.clergyTitle || 'High Prelate',
      sacredText: gen.sacredText || '',
      pilgrimageRite: gen.pilgrimageRite || '',
      doctrine: gen.doctrine,
      sacredMyth: gen.sacredMyth,
      symbol: gen.symbol,
      color: gen.color,
      tenets: [...(gen.tenets || [])],
      zealousness: Math.round(gen.zealousness ?? 55),
    }));
  };

  const handleSave = () => {
    const cleanName = draft.name.trim() || 'New Sacred Faith';
    const famRoot = (draft.theologyFamily || 'Sacred').split(/[,\s]+/)[0] || 'Sacred';
    const syncedDoctrine =
      draft.doctrine.trim() ||
      (draft.tenets.length > 0 ? `${famRoot}, ${draft.tenets.join(', ')}` : `${famRoot} Tradition`);

    if (isCreating) {
      const { world: nextWorld, religion: created } = createReligion(world, {
        name: cleanName,
        deity: draft.deity.trim() || 'The Eternal Sovereign',
        doctrine: syncedDoctrine,
        sacredMyth: draft.sacredMyth.trim(),
        holySiteBurgId: draft.holySiteBurgId,
        symbol: draft.symbol.trim() || '☀️',
        color: draft.color,
        theologyFamily: draft.theologyFamily.trim() || 'Custom Tradition',
        clergyTitle: draft.clergyTitle.trim() || 'High Prelate',
        sacredText: draft.sacredText.trim() || `Codex of ${cleanName}`,
        pilgrimageRite: draft.pilgrimageRite.trim() || 'Annual Pilgrimage',
        tenets: draft.tenets,
        zealousness: draft.zealousness,
      });
      onUpdateWorld(nextWorld);
      setSelectedId(created.id);
      setDraft(religionToDraft(created));
      onNotify?.(`Created faith "${created.name}".`);
    } else if (selectedReligion) {
      const nextWorld = updateReligion(world, selectedReligion.id, {
        name: cleanName,
        deity: draft.deity.trim(),
        theologyFamily: draft.theologyFamily.trim(),
        clergyTitle: draft.clergyTitle.trim(),
        sacredText: draft.sacredText.trim(),
        pilgrimageRite: draft.pilgrimageRite.trim(),
        doctrine: syncedDoctrine,
        sacredMyth: draft.sacredMyth.trim(),
        holySiteBurgId: draft.holySiteBurgId,
        symbol: draft.symbol.trim(),
        color: draft.color,
        tenets: draft.tenets,
        zealousness: draft.zealousness,
      });
      onUpdateWorld(nextWorld);
      onNotify?.(`Saved changes to "${cleanName}".`);
    }
  };

  const handleDelete = () => {
    if (!selectedReligion || religions.length <= 1) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    const nextWorld = deleteReligion(world, selectedReligion.id);
    const nextFirst = nextWorld.religions?.[0];
    onUpdateWorld(nextWorld);
    setConfirmDelete(false);
    if (nextFirst) {
      setSelectedId(nextFirst.id);
      setDraft(religionToDraft(nextFirst));
    }
    onNotify?.(`Removed "${selectedReligion.name}" and reassigned its followers.`);
  };

  const toggleTenet = (tenet: string) => {
    setDraft((prev) => {
      const exists = prev.tenets.includes(tenet);
      const nextTenets = exists
        ? prev.tenets.filter((t) => t !== tenet)
        : prev.tenets.length < 6
        ? [...prev.tenets, tenet]
        : prev.tenets;
      const famRoot = (prev.theologyFamily || 'Sacred').split(/[,\s]+/)[0] || 'Sacred';
      return {
        ...prev,
        tenets: nextTenets,
        doctrine: nextTenets.length > 0 ? `${famRoot}, ${nextTenets.join(', ')}` : famRoot,
      };
    });
  };

  const addCustomTenet = () => {
    const clean = customTenetInput.trim();
    if (!clean) return;
    if (!draft.tenets.includes(clean) && draft.tenets.length < 6) {
      toggleTenet(clean);
    }
    setCustomTenetInput('');
  };

  const activeFaithName = selectedReligion?.name || draft.name.trim();

  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-6">
      <div
        role="dialog"
        aria-label="Religion Builder"
        className="w-full max-w-5xl h-[88vh] max-h-[780px] rounded-xl border border-stone-800 bg-stone-950 text-stone-100 shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Top Studio Bar */}
        <div className="px-5 py-3.5 border-b border-stone-800 flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2 className="font-cinzel text-base font-bold text-amber-200 tracking-wide truncate">
              Religion Builder
            </h2>
            <p className="text-xs text-stone-400 truncate">
              Craft faiths, theology, tenets, holy sites, and territorial devotion
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Religion Builder"
              className="p-2 rounded-lg text-stone-400 hover:text-white hover:bg-stone-900 cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Main 2-Column Body */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row">
          {/* Left Sidebar: Faith Registry */}
          <aside className="w-full md:w-64 shrink-0 border-b md:border-b-0 md:border-r border-stone-800 flex flex-col bg-stone-950 max-h-48 md:max-h-none">
            <div className="p-3 border-b border-stone-800/80 space-y-2">
              <button
                type="button"
                onClick={startNewFaith}
                className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-stone-950 text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>Create Faith</span>
              </button>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-stone-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={listFilter}
                  onChange={(e) => setListFilter(e.target.value)}
                  placeholder="Filter faiths..."
                  className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-200 placeholder:text-stone-500 focus:outline-none focus:border-amber-500/60"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-stone-900">
              {isCreating && (
                <div className="px-3.5 py-2.5 bg-amber-600/15 border-b border-amber-500/30 flex items-center gap-2.5">
                  <span
                    className="w-3 h-3 rounded-xs shrink-0"
                    style={{ backgroundColor: draft.color }}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-amber-200 truncate">
                      {draft.symbol} {draft.name || 'Untitled Faith'}
                    </div>
                    <div className="text-[11px] text-amber-300/80 truncate">
                      New Draft · Unsaved
                    </div>
                  </div>
                </div>
              )}

              {filteredReligions.map((rel) => {
                const isSelected = !isCreating && selectedReligion?.id === rel.id;
                const counts = statsByReligion.get(rel.id) || { realms: 0, counties: 0 };
                return (
                  <button
                    key={rel.id}
                    type="button"
                    onClick={() => selectExistingReligion(rel)}
                    className={`w-full text-left px-3.5 py-2.5 flex items-start gap-2.5 transition-colors cursor-pointer ${
                      isSelected ? 'bg-stone-900 text-amber-100' : 'hover:bg-stone-900/50 text-stone-300'
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-xs shrink-0 mt-1"
                      style={{ backgroundColor: rel.color }}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold truncate">
                        {rel.symbol} {rel.name}
                      </div>
                      <div className="text-[11px] text-stone-400 truncate mt-0.5 font-mono tabular-nums">
                        {counts.realms} realms · {counts.counties} counties
                      </div>
                    </div>
                  </button>
                );
              })}

              {filteredReligions.length === 0 && !isCreating && (
                <div className="p-4 text-center text-xs text-stone-500">
                  No matching faiths found.
                </div>
              )}
            </div>
          </aside>

          {/* Right Editor Workspace */}
          <div className="flex-1 min-w-0 flex flex-col bg-stone-900/25">
            {/* Active Faith Toolbar */}
            <div className="px-5 py-3 border-b border-stone-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-base border border-white/10 shrink-0"
                  style={{ backgroundColor: `${draft.color}28`, borderColor: `${draft.color}66` }}
                >
                  {draft.symbol || '☀️'}
                </span>
                <div className="min-w-0">
                  <h3 className="font-cinzel text-sm font-bold text-stone-100 truncate">
                    {draft.name || 'Untitled Faith'}
                  </h3>
                  <div className="text-xs text-stone-400 truncate">
                    <span>{draft.theologyFamily || 'Custom Tradition'}</span>
                    <span className="mx-1.5">·</span>
                    <span className="font-mono tabular-nums">Zeal {draft.zealousness}</span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleRandomizeDraft()}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs font-medium text-stone-200 cursor-pointer whitespace-nowrap"
                >
                  <Shuffle className="w-3.5 h-3.5 text-amber-400" />
                  <span>Randomize</span>
                </button>

                {!isCreating && selectedReligion && onPaintReligionOnMap && (
                  <button
                    type="button"
                    onClick={() => {
                      handleSave();
                      onPaintReligionOnMap(selectedReligion.id);
                      onClose();
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs font-medium text-amber-200 cursor-pointer whitespace-nowrap"
                  >
                    <Paintbrush className="w-3.5 h-3.5 text-amber-400" />
                    <span>Paint on Map</span>
                  </button>
                )}

                {!isCreating && selectedReligion && religions.length > 1 && (
                  <button
                    type="button"
                    onClick={handleDelete}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer whitespace-nowrap transition-colors ${
                      confirmDelete
                        ? 'bg-rose-700 hover:bg-rose-600 border-rose-500 text-white'
                        : 'bg-stone-900 hover:bg-stone-800 border-stone-700 text-stone-300 hover:text-rose-300'
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{confirmDelete ? 'Confirm Delete' : 'Delete'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleSave}
                  className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-stone-950 text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{isCreating ? 'Save New Faith' : 'Save Changes'}</span>
                </button>
              </div>
            </div>

            {/* Segmented Tab Controls */}
            <div className="px-5 py-2.5 border-b border-stone-800/80 flex items-center gap-1">
              {(
                [
                  { id: 'creed', label: 'Creed & Identity', icon: BookOpen },
                  { id: 'tenets', label: `Tenets (${draft.tenets.length}/6)`, icon: Scale },
                  { id: 'territories', label: 'Believers & Lands', icon: Globe },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-amber-600/20 text-amber-200 border border-amber-500/40'
                        : 'text-stone-400 hover:text-stone-200 hover:bg-stone-900/60 border border-transparent'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Scrollable Tab Content */}
            <div className="flex-1 overflow-y-auto p-5 space-y-6">
              {activeTab === 'creed' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-stone-300">
                        Faith Name
                      </label>
                      <input
                        type="text"
                        value={draft.name}
                        onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                        placeholder="Order of the Aurelian Dawn"
                        className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-stone-300">
                        Theology Family
                      </label>
                      <select
                        value={
                          RELIGION_ARCHETYPES.some((a) => a.family === draft.theologyFamily)
                            ? draft.theologyFamily
                            : '__custom__'
                        }
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val === '__custom__') {
                            setDraft((d) => ({ ...d, theologyFamily: 'Custom Tradition' }));
                          } else {
                            setDraft((d) => ({ ...d, theologyFamily: val }));
                          }
                        }}
                        className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
                      >
                        {RELIGION_ARCHETYPES.map((arch) => (
                          <option key={arch.family} value={arch.family}>
                            {arch.family}
                          </option>
                        ))}
                        <option value="__custom__">Custom Tradition</option>
                      </select>
                      {!RELIGION_ARCHETYPES.some((a) => a.family === draft.theologyFamily) && (
                        <input
                          type="text"
                          value={draft.theologyFamily}
                          onChange={(e) =>
                            setDraft((d) => ({ ...d, theologyFamily: e.target.value }))
                          }
                          placeholder="Custom theology family..."
                          className="w-full px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-amber-500 mt-1"
                        />
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-stone-300">
                        Supreme Deity or Principle
                      </label>
                      <input
                        type="text"
                        value={draft.deity}
                        onChange={(e) => setDraft((d) => ({ ...d, deity: e.target.value }))}
                        placeholder="Sol Invictus, Unconquered Sun"
                        className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-stone-300">
                        High Clergy Title
                      </label>
                      <input
                        type="text"
                        value={draft.clergyTitle}
                        onChange={(e) => setDraft((d) => ({ ...d, clergyTitle: e.target.value }))}
                        placeholder="Archbishop / High Hierophant"
                        className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-stone-300">
                        Sacred Scripture
                      </label>
                      <input
                        type="text"
                        value={draft.sacredText}
                        onChange={(e) => setDraft((d) => ({ ...d, sacredText: e.target.value }))}
                        placeholder="Codex of Eternal Dawn"
                        className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-stone-300 flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-amber-400" />
                        <span>Mother Holy Site</span>
                      </label>
                      <select
                        value={draft.holySiteBurgId}
                        onChange={(e) => setDraft((d) => ({ ...d, holySiteBurgId: e.target.value }))}
                        className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
                      >
                        <option value="">Uncharted Shrine</option>
                        {sortedBurgs.map(({ burg, realmName }) => (
                          <option key={burg.id} value={burg.id}>
                            {burg.name} ({burg.type} · {realmName})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Symbol, Map Color, and Zealousness */}
                  <div className="pt-4 border-t border-stone-800/80 grid grid-cols-1 lg:grid-cols-3 gap-5">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-medium text-stone-300">Sacred Symbol</label>
                        <input
                          type="text"
                          value={draft.symbol}
                          maxLength={4}
                          onChange={(e) => setDraft((d) => ({ ...d, symbol: e.target.value }))}
                          className="w-14 text-center px-2 py-1 rounded bg-stone-950 border border-stone-800 text-xs text-amber-200"
                        />
                      </div>
                      <div className="grid grid-cols-7 gap-1">
                        {RELIGION_SYMBOL_POOL.slice(0, 21).map((sym) => (
                          <button
                            key={sym}
                            type="button"
                            onClick={() => setDraft((d) => ({ ...d, symbol: sym }))}
                            className={`h-8 rounded-md border text-sm flex items-center justify-center cursor-pointer transition-colors ${
                              draft.symbol === sym
                                ? 'bg-amber-600/25 border-amber-500'
                                : 'bg-stone-950 border-stone-800 hover:border-stone-700'
                            }`}
                          >
                            {sym}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-medium text-stone-300">Map Color</label>
                        <div className="flex items-center gap-2">
                          <input
                            type="color"
                            value={draft.color}
                            onChange={(e) => setDraft((d) => ({ ...d, color: e.target.value }))}
                            className="w-7 h-6 rounded bg-stone-950 border border-stone-800 cursor-pointer"
                          />
                          <span className="font-mono text-[11px] text-stone-400 uppercase">
                            {draft.color}
                          </span>
                        </div>
                      </div>
                      <div className="grid grid-cols-7 gap-1.5 pt-0.5">
                        {RELIGION_COLOR_PALETTE.slice(0, 14).map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            onClick={() => setDraft((d) => ({ ...d, color: hex }))}
                            aria-label={`Select color ${hex}`}
                            className={`h-7 rounded-md border cursor-pointer transition-transform ${
                              draft.color.toLowerCase() === hex.toLowerCase()
                                ? 'border-white scale-105'
                                : 'border-stone-800 hover:scale-105'
                            }`}
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <label className="font-medium text-stone-300">Fervent Zealousness</label>
                        <span className="font-mono tabular-nums text-amber-300 font-semibold">
                          {draft.zealousness} / 100
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={1}
                        value={draft.zealousness}
                        onChange={(e) =>
                          setDraft((d) => ({ ...d, zealousness: Number(e.target.value) }))
                        }
                        className="w-full accent-amber-500 cursor-pointer"
                      />
                      <p className="text-[11px] text-stone-400 leading-relaxed">
                        {draft.zealousness >= 72
                          ? 'Militant orthodoxy: fuels religious diplomacy friction and holy wars.'
                          : draft.zealousness >= 40
                          ? 'Devout tradition: steady ecclesiastical courts and abbey endowments.'
                          : 'Syncretic & tolerant: favors coexistence with minority shrines.'}
                      </p>
                    </div>
                  </div>

                  {/* Doctrine, Pilgrimage, and Sacred Myth */}
                  <div className="pt-4 border-t border-stone-800/80 space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="block text-xs font-medium text-stone-300">
                          Doctrine Summary
                        </label>
                        <input
                          type="text"
                          value={draft.doctrine}
                          onChange={(e) => setDraft((d) => ({ ...d, doctrine: e.target.value }))}
                          placeholder="Solar, Monotheistic Orthodoxy, Armed Pilgrimage"
                          className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-xs font-medium text-stone-300">
                          Pilgrimage Rite
                        </label>
                        <input
                          type="text"
                          value={draft.pilgrimageRite}
                          onChange={(e) =>
                            setDraft((d) => ({ ...d, pilgrimageRite: e.target.value }))
                          }
                          placeholder="Barefoot Dawn Ascent to the High Basilica"
                          className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-stone-300">
                        Sacred Creation Myth & Lore
                      </label>
                      <textarea
                        rows={3}
                        value={draft.sacredMyth}
                        onChange={(e) => setDraft((d) => ({ ...d, sacredMyth: e.target.value }))}
                        placeholder="Describe the founding revelation or sacred legend..."
                        className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-200 leading-relaxed focus:outline-none focus:border-amber-500 resize-y"
                      />
                    </div>
                  </div>
                </>
              )}

              {activeTab === 'tenets' && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-stone-800">
                    <div>
                      <h4 className="text-xs font-semibold text-stone-200">
                        Active Tenets ({draft.tenets.length} of 6 selected)
                      </h4>
                      <p className="text-xs text-stone-400 mt-0.5">
                        Selected tenets automatically shape the faith's doctrine and chronicles.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={customTenetInput}
                        onChange={(e) => setCustomTenetInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addCustomTenet();
                          }
                        }}
                        placeholder="Add custom tenet..."
                        className="px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-amber-500"
                      />
                      <button
                        type="button"
                        onClick={addCustomTenet}
                        disabled={!customTenetInput.trim() || draft.tenets.length >= 6}
                        className="px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 disabled:opacity-40 text-xs font-medium text-amber-200 cursor-pointer whitespace-nowrap"
                      >
                        Add Tenet
                      </button>
                    </div>
                  </div>

                  {draft.tenets.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-xs font-medium text-amber-300">Selected</div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        {draft.tenets.map((t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => toggleTenet(t)}
                            className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-amber-600/20 border border-amber-500/50 text-xs font-medium text-amber-100 cursor-pointer text-left"
                          >
                            <span className="truncate">{t}</span>
                            <X className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="space-y-2">
                    <div className="text-xs font-medium text-stone-300">Canonical Tenets Pool</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {ALL_RELIGION_TENETS.map((t) => {
                        const active = draft.tenets.includes(t);
                        return (
                          <button
                            key={t}
                            type="button"
                            onClick={() => toggleTenet(t)}
                            disabled={!active && draft.tenets.length >= 6}
                            className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs text-left transition-colors cursor-pointer disabled:opacity-40 ${
                              active
                                ? 'bg-amber-600/15 border-amber-500/50 text-amber-200 font-medium'
                                : 'bg-stone-950 border-stone-800 text-stone-300 hover:border-stone-700'
                            }`}
                          >
                            <span className="truncate">{t}</span>
                            {active && <Check className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'territories' && (
                <div className="space-y-5">
                  {isCreating ? (
                    <div className="p-5 rounded-lg border border-stone-800 bg-stone-950/70 text-center space-y-3">
                      <p className="text-xs text-stone-300">
                        Save this new faith first to assign realms, counties, or paint it directly on the atlas.
                      </p>
                      <button
                        type="button"
                        onClick={handleSave}
                        className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-stone-950 text-xs font-semibold cursor-pointer"
                      >
                        Save New Faith
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-stone-800">
                        <label className="flex items-center gap-2 text-xs text-stone-300 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={cascadeCountiesOnAdopt}
                            onChange={(e) => setCascadeCountiesOnAdopt(e.target.checked)}
                            className="accent-amber-500 rounded"
                          />
                          <span>Convert all counties when a realm adopts this faith</span>
                        </label>
                        <div className="relative w-full sm:w-64">
                          <Search className="w-3.5 h-3.5 text-stone-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            value={territoryFilter}
                            onChange={(e) => setTerritoryFilter(e.target.value)}
                            placeholder="Filter realms or counties..."
                            className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-amber-500"
                          />
                        </div>
                      </div>

                      {/* Realms Adoption List */}
                      <div className="space-y-2">
                        <h4 className="text-xs font-semibold text-stone-300">
                          Sovereign Realms ({world.realms.length})
                        </h4>
                        <div className="divide-y divide-stone-800/80 border border-stone-800 rounded-lg bg-stone-950/70">
                          {world.realms
                            .filter(
                              (r) =>
                                !territoryFilter.trim() ||
                                `${r.name} ${r.religion}`.toLowerCase().includes(territoryFilter.trim().toLowerCase())
                            )
                            .map((realm) => {
                              const adopted =
                                (realm.religion || '').trim().toLowerCase() ===
                                activeFaithName.trim().toLowerCase();
                              return (
                                <div
                                  key={realm.id}
                                  className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                                >
                                  <div className="min-w-0">
                                    <div className="text-xs font-semibold text-stone-100 truncate">
                                      {realm.name}
                                    </div>
                                    <div className="text-[11px] text-stone-400 truncate">
                                      Current Faith: {realm.religion || 'Unassigned'}
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    disabled={adopted}
                                    onClick={() => {
                                      const next = assignReligionToTerritories(world, activeFaithName, {
                                        realmIds: [realm.id],
                                        cascadeRealmCounties: cascadeCountiesOnAdopt,
                                      });
                                      onUpdateWorld(next);
                                      onNotify?.(`${realm.name} adopted ${activeFaithName}.`);
                                    }}
                                    className={`px-3 py-1.5 rounded-lg text-xs font-medium shrink-0 whitespace-nowrap transition-colors ${
                                      adopted
                                        ? 'bg-emerald-950/60 border border-emerald-700/50 text-emerald-300 cursor-default'
                                        : 'bg-stone-900 hover:bg-amber-600/25 border border-stone-700 hover:border-amber-500/60 text-amber-200 cursor-pointer'
                                    }`}
                                  >
                                    {adopted ? 'State Faith' : 'Adopt Faith'}
                                  </button>
                                </div>
                              );
                            })}
                        </div>
                      </div>

                      {/* Counties / Local Parishes Assignment List */}
                      <div className="space-y-2">
                        <h4 className="text-xs font-semibold text-stone-300">
                          Counties &amp; Provinces ({world.counties.length})
                        </h4>
                        <div className="divide-y divide-stone-800/80 border border-stone-800 rounded-lg bg-stone-950/70 max-h-72 overflow-y-auto">
                          {world.counties
                            .filter((c) => {
                              const rName = world.realms.find((r) => r.id === c.realmId)?.name || '';
                              return (
                                !territoryFilter.trim() ||
                                `${c.name} ${rName} ${c.religion || ''}`
                                  .toLowerCase()
                                  .includes(territoryFilter.trim().toLowerCase())
                              );
                            })
                            .map((county) => {
                              const parentRealm = world.realms.find((r) => r.id === county.realmId);
                              const countyFaith = county.religion || parentRealm?.religion || 'Unassigned';
                              const converted =
                                countyFaith.trim().toLowerCase() === activeFaithName.trim().toLowerCase();
                              return (
                                <div
                                  key={county.id}
                                  className="px-3.5 py-2 flex items-center justify-between gap-3"
                                >
                                  <div className="min-w-0">
                                    <div className="text-xs font-medium text-stone-200 truncate">
                                      {county.name}
                                    </div>
                                    <div className="text-[11px] text-stone-400 truncate">
                                      {parentRealm?.name || 'Wilds'} · {countyFaith}
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    disabled={converted}
                                    onClick={() => {
                                      const next = assignReligionToTerritories(world, activeFaithName, {
                                        countyIds: [county.id],
                                      });
                                      onUpdateWorld(next);
                                      onNotify?.(`Converted ${county.name} to ${activeFaithName}.`);
                                    }}
                                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium shrink-0 whitespace-nowrap transition-colors ${
                                      converted
                                        ? 'bg-emerald-950/60 border border-emerald-700/50 text-emerald-300 cursor-default'
                                        : 'bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-200 cursor-pointer'
                                    }`}
                                  >
                                    {converted ? 'Converted' : 'Assign'}
                                  </button>
                                </div>
                              );
                            })}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
