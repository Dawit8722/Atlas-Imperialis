import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Compass,
  Crown,
  Globe2,
  Landmark,
  MapPin,
  Search,
  ScrollText,
  Sparkles,
  Users,
} from 'lucide-react';
import type { Burg, Culture, Realm, Religion, WorldState } from '../types/world';
import { CultureEngine } from '../engine/culture/cultureEngine';
import { getCultureNamingBridge } from '../engine/culture/cultureNamingBridge';
import { ReligionEngine } from '../engine/religion/religionEngine';
import {
  CANON_FORMS,
  CLERGY_STRUCTURES,
  CORE_DOCTRINES,
  RELIGION_TENETS,
  SACRED_DOMAINS,
  SACRED_RITUALS_DICT,
  SACRED_TABOOS,
  THEISM_DICTIONARY,
} from '../engine/religion/religionDictionaries';
import {
  ARCHITECTURE_STYLES,
  CULTURAL_ETHOS_DICT,
  CULTURAL_FOLKWAYS_DICT,
  HERITAGE_SUBSTRATES_DICT,
  MARTIAL_TRADITION_DICT,
} from '../engine/culture/cultureDictionaries';
import { createDiceRng } from '../engine/diceEngine';
import { setRealmEcclesiasticalPolicy } from '../engine/religion/religionDynamicsEngine';
import type { InvestitureStance, TithePolicy } from '../types/religion';

interface CulturesAndReligionsViewProps {
  world: WorldState;
  initialSection?: 'cultures' | 'religions';
  onUpdateWorld?: (next: WorldState) => void;
  onNotify?: (msg: string) => void;
  onFocusMapMode?: (mode: 'cultural' | 'religious') => void;
  onSelectRealm?: (realm: Realm) => void;
  onSelectBurg?: (burg: Burg) => void;
  onOpenCompendiumForEntity?: (entityId: string) => void;
  onOpenReligionBuilder?: (religionKey: string) => void;
}

interface CultureStats {
  culture: Culture;
  population: number;
  popSharePct: number;
  cellCount: number;
  cellSharePct: number;
  minorityCount: number;
  realms: Realm[];
  burgs: Burg[];
  minorityBurgs: Burg[];
}

interface ReligionStats {
  religion: Religion;
  population: number;
  popSharePct: number;
  cellCount: number;
  cellSharePct: number;
  minorityCount: number;
  realms: Realm[];
  burgs: Burg[];
  minorityBurgs: Burg[];
  holySeat?: Burg;
}

function humanizeSlug(val?: string): string {
  if (!val) return 'Balanced';
  return val
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function formatModPct(mult: number | undefined): string {
  if (mult === undefined) return '+0%';
  const delta = Math.round((mult - 1) * 100);
  return delta >= 0 ? `+${delta}%` : `${delta}%`;
}

export const CulturesAndReligionsView: React.FC<CulturesAndReligionsViewProps> = ({
  world,
  initialSection = 'cultures',
  onUpdateWorld,
  onNotify,
  onFocusMapMode,
  onSelectRealm,
  onSelectBurg,
  onOpenCompendiumForEntity,
  onOpenReligionBuilder,
}) => {
  const [section, setSection] = useState<'cultures' | 'religions'>(initialSection);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCultureId, setSelectedCultureId] = useState<string | null>(
    () => world.cultures?.[0]?.id || null
  );
  const [selectedReligionId, setSelectedReligionId] = useState<string | null>(
    () => world.religions?.[0]?.id || null
  );

  const seaLevel = world.settings?.terrainSim?.seaLevel ?? 0.28;
  const totalWorldPop = useMemo(
    () => Math.max(1, (world.burgs || []).reduce((s, b) => s + (b.population || 0), 0)),
    [world.burgs]
  );
  const totalLandCells = useMemo(
    () => Math.max(1, (world.cells || []).filter((c) => c.elevation >= seaLevel).length),
    [world.cells, seaLevel]
  );

  const cultureStatsList = useMemo<CultureStats[]>(() => {
    const cultures = world.cultures || [];
    const burgs = world.burgs || [];
    const realms = world.realms || [];
    const cells = world.cells || [];

    const byKey = new Map<string, Culture>();
    for (const c of cultures) {
      byKey.set(c.id, c);
      byKey.set(c.name.trim().toLowerCase(), c);
    }

    const statsMap = new Map<string, CultureStats>();
    for (const c of cultures) {
      statsMap.set(c.id, {
        culture: c,
        population: 0,
        popSharePct: 0,
        cellCount: 0,
        cellSharePct: 0,
        minorityCount: 0,
        realms: [],
        burgs: [],
        minorityBurgs: [],
      });
    }

    for (const r of realms) {
      const matched = byKey.get(r.cultureId || '') || byKey.get((r.culture || '').trim().toLowerCase());
      if (matched) statsMap.get(matched.id)?.realms.push(r);
    }

    for (const b of burgs) {
      const maj = byKey.get(b.cultureId || '') || byKey.get((b.culture || '').trim().toLowerCase());
      if (maj) {
        const entry = statsMap.get(maj.id)!;
        entry.population += b.population || 0;
        entry.burgs.push(b);
      }
      const min = byKey.get(b.minorityCultureId || '') || byKey.get((b.minorityCulture || '').trim().toLowerCase());
      if (min && min.id !== maj?.id) {
        const minEntry = statsMap.get(min.id)!;
        minEntry.minorityBurgs.push(b);
        minEntry.minorityCount += 1;
      }
    }

    for (const cell of cells) {
      if (cell.elevation < seaLevel) continue;
      if (cell.cultureId && statsMap.has(cell.cultureId)) {
        statsMap.get(cell.cultureId)!.cellCount += 1;
      }
    }

    return Array.from(statsMap.values())
      .map((st) => ({
        ...st,
        popSharePct: Math.round((st.population / totalWorldPop) * 1000) / 10,
        cellSharePct: Math.round((st.cellCount / totalLandCells) * 1000) / 10,
      }))
      .sort((a, b) => b.population - a.population || b.cellCount - a.cellCount);
  }, [world.cultures, world.burgs, world.realms, world.cells, seaLevel, totalWorldPop, totalLandCells]);

  const religionStatsList = useMemo<ReligionStats[]>(() => {
    const religions = world.religions || [];
    const burgs = world.burgs || [];
    const realms = world.realms || [];
    const cells = world.cells || [];

    const byKey = new Map<string, Religion>();
    for (const r of religions) {
      byKey.set(r.id, r);
      byKey.set(r.name.trim().toLowerCase(), r);
    }
    const realmMap = new Map(realms.map((r) => [r.id, r]));
    const countyMap = new Map((world.counties || []).map((c) => [c.id, c]));
    const burgMap = new Map(burgs.map((b) => [b.id, b]));

    const statsMap = new Map<string, ReligionStats>();
    for (const rel of religions) {
      const seatId = rel.holySiteBurgId || rel.centerBurgId;
      statsMap.set(rel.id, {
        religion: rel,
        population: 0,
        popSharePct: 0,
        cellCount: 0,
        cellSharePct: 0,
        minorityCount: 0,
        realms: [],
        burgs: [],
        minorityBurgs: [],
        holySeat: seatId ? burgMap.get(seatId) : undefined,
      });
    }

    for (const r of realms) {
      const matched = byKey.get(r.religionId || '') || byKey.get((r.religion || '').trim().toLowerCase());
      if (matched) statsMap.get(matched.id)?.realms.push(r);
    }

    for (const b of burgs) {
      const bCell = b.cellIndex !== undefined ? cells[b.cellIndex] : undefined;
      const bCounty = b.countyId ? countyMap.get(b.countyId) : undefined;
      const bRealm = realmMap.get(b.stateId);
      const raw =
        b.religionId ||
        bCell?.religionId ||
        bCounty?.religionId ||
        bCounty?.religion ||
        bRealm?.religionId ||
        bRealm?.religion ||
        '';
      const maj = byKey.get(raw) || byKey.get(raw.trim().toLowerCase());
      if (maj) {
        const entry = statsMap.get(maj.id)!;
        entry.population += b.population || 0;
        entry.burgs.push(b);
      }
      const min =
        byKey.get(b.minorityReligionId || '') ||
        byKey.get((b.minorityReligion || '').trim().toLowerCase()) ||
        byKey.get(bCell?.minorityReligionId || '');
      if (min && min.id !== maj?.id) {
        const minEntry = statsMap.get(min.id)!;
        minEntry.minorityBurgs.push(b);
        minEntry.minorityCount += 1;
      }
    }

    for (const cell of cells) {
      if (cell.elevation < seaLevel) continue;
      if (cell.religionId && statsMap.has(cell.religionId)) {
        statsMap.get(cell.religionId)!.cellCount += 1;
      }
    }

    return Array.from(statsMap.values())
      .map((st) => ({
        ...st,
        popSharePct: Math.round((st.population / totalWorldPop) * 1000) / 10,
        cellSharePct: Math.round((st.cellCount / totalLandCells) * 1000) / 10,
      }))
      .sort((a, b) => b.population - a.population || b.cellCount - a.cellCount);
  }, [world.religions, world.burgs, world.realms, world.counties, world.cells, seaLevel, totalWorldPop, totalLandCells]);

  const filteredCultures = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return cultureStatsList;
    return cultureStatsList.filter(
      ({ culture }) =>
        culture.name.toLowerCase().includes(q) ||
        culture.ethos.toLowerCase().includes(q) ||
        culture.languageGroup.toLowerCase().includes(q) ||
        culture.heritage.toLowerCase().includes(q)
    );
  }, [cultureStatsList, searchQuery]);

  const filteredReligions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return religionStatsList;
    return religionStatsList.filter(
      ({ religion }) =>
        religion.name.toLowerCase().includes(q) ||
        religion.deity.toLowerCase().includes(q) ||
        religion.doctrine.toLowerCase().includes(q) ||
        (religion.theologyFamily || '').toLowerCase().includes(q)
    );
  }, [religionStatsList, searchQuery]);

  const activeCultureStat =
    filteredCultures.find((c) => c.culture.id === selectedCultureId) ||
    filteredCultures[0] ||
    cultureStatsList[0] ||
    null;

  const activeReligionStat =
    filteredReligions.find((r) => r.religion.id === selectedReligionId) ||
    filteredReligions[0] ||
    religionStatsList[0] ||
    null;

  const compiledActiveCulture = useMemo(() => {
    if (!activeCultureStat) return undefined;
    return CultureEngine.getCompiledCulture(world, activeCultureStat.culture.id);
  }, [world, activeCultureStat]);

  const cultureOnomasticon = useMemo(() => {
    if (!activeCultureStat) return null;
    const cult = activeCultureStat.culture;
    const bridge = getCultureNamingBridge(cult.linguisticFamily || cult.proceduralSpec?.linguisticBaseId || 'valorian');
    const rng = createDiceRng(`${world.settings?.seed || 'atlas'}_onomasticon_${cult.id}`);
    const maleNames =
      cult.namingPool?.male && cult.namingPool.male.length >= 4
        ? cult.namingPool.male.slice(0, 5)
        : Array.from({ length: 5 }, () => bridge.generateGivenName('male', rng));
    const femaleNames =
      cult.namingPool?.female && cult.namingPool.female.length >= 4
        ? cult.namingPool.female.slice(0, 5)
        : Array.from({ length: 5 }, () => bridge.generateGivenName('female', rng));
    const houses =
      cult.namingPool?.houses && cult.namingPool.houses.length >= 4
        ? cult.namingPool.houses.slice(0, 5)
        : Array.from({ length: 5 }, () => bridge.generateHouseName(rng));
    const settlements =
      cult.namingPool?.burgs && cult.namingPool.burgs.length >= 4
        ? cult.namingPool.burgs.slice(0, 5)
        : Array.from({ length: 5 }, () => bridge.generateBurgName(rng));
    const mottos =
      cult.namingPool?.mottos && cult.namingPool.mottos.length >= 2
        ? cult.namingPool.mottos.slice(0, 3)
        : Array.from({ length: 3 }, () => bridge.generateMotto(rng));
    return { maleNames, femaleNames, houses, settlements, mottos };
  }, [activeCultureStat, world.settings?.seed]);

  const activeCultureDictDetails = useMemo(() => {
    if (!activeCultureStat?.culture.proceduralSpec) return null;
    const sp = activeCultureStat.culture.proceduralSpec;
    return {
      ethos: CULTURAL_ETHOS_DICT.find((e) => e.id === sp.ethosId),
      heritage: HERITAGE_SUBSTRATES_DICT.find((h) => h.id === sp.heritageId),
      martial: MARTIAL_TRADITION_DICT.find((m) => m.id === sp.martialId),
      arch: ARCHITECTURE_STYLES.find((a) => a.id === sp.architectureId),
      folkways: (sp.folkwayIds || [])
        .map((fid) => CULTURAL_FOLKWAYS_DICT.find((f) => f.id === fid))
        .filter(Boolean),
    };
  }, [activeCultureStat]);

  const compiledActiveReligion = useMemo(() => {
    if (!activeReligionStat) return undefined;
    return ReligionEngine.getCompiledReligion(world, activeReligionStat.religion.id);
  }, [world, activeReligionStat]);

  const activeReligionDictDetails = useMemo(() => {
    if (!activeReligionStat?.religion.proceduralSpec) return null;
    const sp = activeReligionStat.religion.proceduralSpec;
    return {
      theism: THEISM_DICTIONARY.find((t) => t.id === sp.theismId),
      domain: SACRED_DOMAINS.find((d) => d.id === sp.domainId),
      clergy: CLERGY_STRUCTURES.find((c) => c.id === sp.clergyId),
      doctrine: CORE_DOCTRINES.find((d) => d.id === sp.doctrineId),
      canon: CANON_FORMS.find((c) => c.id === sp.canonFormId),
      tenets: (sp.tenetIds || [])
        .map((id) => RELIGION_TENETS.find((t) => t.id === id))
        .filter(Boolean),
      rituals: (sp.ritualIds || [])
        .map((id) => SACRED_RITUALS_DICT.find((r) => r.id === id))
        .filter(Boolean),
      taboos: (sp.tabooIds || [])
        .map((id) => SACRED_TABOOS.find((t) => t.id === id))
        .filter(Boolean),
    };
  }, [activeReligionStat]);

  const cultureEvolutionInsights = useMemo(() => {
    if (!activeCultureStat) return null;
    const cult = activeCultureStat.culture;
    const allCultures = world.cultures || [];
    const spec = cult.proceduralSpec;
    const originType = spec?.originType || 'ancient';
    const parents = (spec?.parentCultureIds || [])
      .map((pid) => allCultures.find((c) => c.id === pid))
      .filter((c): c is Culture => Boolean(c));
    const descendants = allCultures.filter((c) =>
      c.proceduralSpec?.parentCultureIds?.includes(cult.id)
    );
    const burgs = world.burgs || [];
    const incomingDriftBurgs = burgs
      .filter((b) => b.culturalDriftTargetId === cult.id && (b.culturalDriftProgress || 0) > 0)
      .sort((a, b) => (b.culturalDriftProgress || 0) - (a.culturalDriftProgress || 0));
    const outgoingDriftBurgs = burgs
      .filter(
        (b) =>
          b.cultureId === cult.id &&
          b.culturalDriftTargetId &&
          b.culturalDriftTargetId !== cult.id &&
          (b.culturalDriftProgress || 0) > 0
      )
      .sort((a, b) => (b.culturalDriftProgress || 0) - (a.culturalDriftProgress || 0));
    return {
      originType,
      foundedYear: spec?.foundedYear,
      hybridizationRegion: spec?.hybridizationRegion,
      parents,
      descendants,
      incomingDriftBurgs,
      outgoingDriftBurgs,
    };
  }, [activeCultureStat, world.cultures, world.burgs]);

  const religionDynamicsInsights = useMemo(() => {
    if (!activeReligionStat) return null;
    const rel = activeReligionStat.religion;
    const allReligions = world.religions || [];
    const burgs = world.burgs || [];
    const realms = world.realms || [];
    const burgById = new Map(burgs.map((b) => [b.id, b]));
    const realmById = new Map(realms.map((r) => [r.id, r]));
    const spec = rel.proceduralSpec;
    const parentReligion = spec?.parentReligionId
      ? allReligions.find((r) => r.id === spec.parentReligionId)
      : undefined;
    const offshoots = allReligions.filter((r) => r.proceduralSpec?.parentReligionId === rel.id);
    const relics = (world.sacredRelics || []).filter(
      (sr) => sr.originReligionId === rel.id || burgById.get(sr.holderBurgId)?.religionId === rel.id
    );
    const routes = (world.pilgrimageRoutes || []).filter((pr) => pr.religionId === rel.id);
    const orders = (world.sacredOrders || []).filter((so) => so.religionId === rel.id);
    const heresyBurgs = burgs.filter(
      (b) =>
        b.hasHeresy &&
        (b.religionId === rel.id || (!b.religionId && realmById.get(b.stateId)?.religionId === rel.id))
    );
    const playerRealm =
      world.appMode === 'game' && world.playerRealmId
        ? realms.find((r) => r.id === world.playerRealmId)
        : undefined;
    const playerFollowsThisCreed = Boolean(
      playerRealm &&
        (playerRealm.religionId === rel.id ||
          playerRealm.religion.trim().toLowerCase() === rel.name.trim().toLowerCase())
    );
    return {
      originType: spec?.originType || 'founded',
      reformationYear: spec?.reformationYear,
      parentReligion,
      offshoots,
      relics,
      routes,
      orders,
      heresyBurgs,
      burgById,
      realmById,
      playerRealm: playerFollowsThisCreed ? playerRealm : undefined,
    };
  }, [
    activeReligionStat,
    world.religions,
    world.burgs,
    world.realms,
    world.sacredRelics,
    world.pilgrimageRoutes,
    world.sacredOrders,
    world.appMode,
    world.playerRealmId,
  ]);

  return (
    <div className="flex-1 flex flex-col bg-[#110f0d] text-stone-200 overflow-hidden">
      {/* Institutional Header Strip */}
      <div className="shrink-0 border-b border-stone-800/80 bg-[#151210] px-6 py-3 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-2.5">
            <Globe2 className="w-4 h-4 text-amber-400 shrink-0" />
            <div>
              <p className="text-[10px] uppercase tracking-[0.22em] text-stone-500">
                Imperial Ethnographic &amp; Ecclesiastical Archive
              </p>
              <h1 className="font-cinzel text-sm font-semibold text-amber-100 tracking-wide">
                Peoples, Tongues &amp; Sacred Faiths of {world.settings?.name || 'the Known World'}
              </h1>
            </div>
          </div>

          <div className="flex items-center border-b border-transparent gap-5 h-full">
            <button
              type="button"
              onClick={() => setSection('cultures')}
              className={`flex items-center gap-1.5 py-1.5 border-b-2 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                section === 'cultures'
                  ? 'border-amber-400 text-amber-200'
                  : 'border-transparent text-stone-400 hover:text-stone-200'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Cultures &amp; Peoples ({cultureStatsList.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setSection('religions')}
              className={`flex items-center gap-1.5 py-1.5 border-b-2 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                section === 'religions'
                  ? 'border-amber-400 text-amber-200'
                  : 'border-transparent text-stone-400 hover:text-stone-200'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Religions &amp; Creeds ({religionStatsList.length})</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-stone-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`Search ${section === 'cultures' ? 'cultures & tongues' : 'faiths & deities'}...`}
              className="pl-8 pr-3 py-1.5 bg-stone-950 border border-stone-800 text-xs text-stone-200 placeholder:text-stone-500 focus:outline-none focus:border-amber-500/70 w-56"
            />
          </div>
          {onFocusMapMode && (
            <button
              type="button"
              onClick={() => onFocusMapMode(section === 'cultures' ? 'cultural' : 'religious')}
              className="flex items-center gap-1.5 px-3 py-1.5 border border-stone-700 bg-stone-900 hover:bg-stone-800 text-xs font-medium text-amber-200 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Compass className="w-3.5 h-3.5 text-amber-400" />
              <span>View on Atlas Map</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Archive Body: Left Catalogue Rail + Right Asymmetric Monograph */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Archive Index */}
        <aside className="w-72 lg:w-80 shrink-0 border-r border-stone-800/80 bg-[#14110f] overflow-y-auto">
          <div className="px-4 py-2.5 border-b border-stone-800/70 flex items-center justify-between text-[10px] uppercase tracking-[0.2em] text-stone-500">
            <span>{section === 'cultures' ? 'Catalogued Peoples' : 'Recognized Creeds'}</span>
            <span className="font-mono tabular-nums">
              {section === 'cultures' ? filteredCultures.length : filteredReligions.length} entries
            </span>
          </div>

          {section === 'cultures' ? (
            <div className="divide-y divide-stone-800/60">
              {filteredCultures.map((st, idx) => {
                const isSelected = activeCultureStat?.culture.id === st.culture.id;
                return (
                  <button
                    key={st.culture.id}
                    type="button"
                    onClick={() => setSelectedCultureId(st.culture.id)}
                    className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer block ${
                      isSelected ? 'bg-amber-950/25' : 'hover:bg-stone-900/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 shrink-0 border border-stone-950/60"
                          style={{ backgroundColor: st.culture.color }}
                        />
                        <span className="font-cinzel text-xs font-semibold text-stone-100 truncate">
                          {st.culture.name}
                        </span>
                      </div>
                      <span className="font-mono tabular-nums text-[11px] text-amber-300/90 shrink-0">
                        {st.popSharePct.toFixed(1)}%
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-stone-400 truncate pl-4">
                      {st.culture.languageGroup}
                    </p>
                    <div className="mt-1.5 flex items-center justify-between text-[10px] font-mono tabular-nums text-stone-500 pl-4">
                      <span>INDEX {String(idx + 1).padStart(2, '0')}</span>
                      <span>
                        {st.burgs.length} burgs · {st.cellSharePct.toFixed(0)}% land
                      </span>
                    </div>
                  </button>
                );
              })}
              {filteredCultures.length === 0 && (
                <p className="p-6 text-xs text-stone-500 italic">No cultures match your filter.</p>
              )}
            </div>
          ) : (
            <div className="divide-y divide-stone-800/60">
              {filteredReligions.map((st, idx) => {
                const isSelected = activeReligionStat?.religion.id === st.religion.id;
                return (
                  <button
                    key={st.religion.id}
                    type="button"
                    onClick={() => setSelectedReligionId(st.religion.id)}
                    className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer block ${
                      isSelected ? 'bg-amber-950/25' : 'hover:bg-stone-900/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 shrink-0 border border-stone-950/60"
                          style={{ backgroundColor: st.religion.color }}
                        />
                        <span className="font-cinzel text-xs font-semibold text-stone-100 truncate">
                          {st.religion.symbol ? `${st.religion.symbol} ` : ''}
                          {st.religion.name}
                        </span>
                      </div>
                      <span className="font-mono tabular-nums text-[11px] text-amber-300/90 shrink-0">
                        {st.popSharePct.toFixed(1)}%
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-stone-400 truncate pl-4">
                      {st.religion.deity}
                    </p>
                    <div className="mt-1.5 flex items-center justify-between text-[10px] font-mono tabular-nums text-stone-500 pl-4">
                      <span>CANON {String(idx + 1).padStart(2, '0')}</span>
                      <span>
                        {st.burgs.length} parishes · Zeal {st.religion.zealousness ?? 50}
                      </span>
                    </div>
                  </button>
                );
              })}
              {filteredReligions.length === 0 && (
                <p className="p-6 text-xs text-stone-500 italic">No faiths match your filter.</p>
              )}
            </div>
          )}
        </aside>

        {/* Right Editorial Monograph Canvas */}
        <main className="flex-1 overflow-y-auto px-6 lg:px-10 py-8">
          {section === 'cultures' && activeCultureStat && (
            <div className="max-w-5xl mx-auto grid grid-cols-1 xl:grid-cols-12 gap-10">
              {/* 70% Lead Monograph Column */}
              <article className="xl:col-span-8 space-y-8">
                <header className="pb-6 border-b border-stone-800">
                  <div className="flex flex-wrap items-center gap-3 text-[11px] uppercase tracking-[0.22em] text-stone-500 font-sans">
                    <span
                      className="inline-block w-3 h-3 shrink-0 border border-stone-950/60"
                      style={{ backgroundColor: activeCultureStat.culture.color }}
                    />
                    <span>Ethnographic Monograph</span>
                    <span>·</span>
                    <span>{activeCultureStat.culture.languageGroup}</span>
                    {cultureEvolutionInsights && (
                      <>
                        <span>·</span>
                        <span>{humanizeSlug(cultureEvolutionInsights.originType)} Lineage</span>
                      </>
                    )}
                  </div>
                  <h2 className="mt-3 font-cinzel text-3xl lg:text-4xl font-semibold text-stone-100 tracking-wide">
                    {activeCultureStat.culture.name}
                  </h2>
                  <p className="mt-2 text-xs uppercase tracking-[0.16em] text-amber-400/90">
                    {activeCultureStat.culture.heritage} · {activeCultureStat.culture.martialTradition || 'Regional Retinues'}
                  </p>
                  {cultureEvolutionInsights &&
                    (cultureEvolutionInsights.parents.length > 0 || cultureEvolutionInsights.descendants.length > 0) && (
                      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-400">
                        {cultureEvolutionInsights.parents.length > 0 && (
                          <span>
                            {cultureEvolutionInsights.originType === 'hybrid' ? 'Synthesized from ' : 'Diverged from '}
                            {cultureEvolutionInsights.parents.map((p, idx) => (
                              <React.Fragment key={p.id}>
                                {idx > 0 ? ' & ' : ''}
                                <button
                                  type="button"
                                  onClick={() => setSelectedCultureId(p.id)}
                                  className="text-amber-300 hover:text-amber-200 underline underline-offset-4 cursor-pointer"
                                >
                                  {p.name}
                                </button>
                              </React.Fragment>
                            ))}
                            {cultureEvolutionInsights.foundedYear
                              ? ` (Year ${cultureEvolutionInsights.foundedYear} AC${
                                  cultureEvolutionInsights.hybridizationRegion
                                    ? ` in ${cultureEvolutionInsights.hybridizationRegion}`
                                    : ''
                                })`
                              : ''}
                          </span>
                        )}
                        {cultureEvolutionInsights.descendants.length > 0 && (
                          <span>
                            Offshoots:{' '}
                            {cultureEvolutionInsights.descendants.map((d, idx) => (
                              <React.Fragment key={d.id}>
                                {idx > 0 ? ', ' : ''}
                                <button
                                  type="button"
                                  onClick={() => setSelectedCultureId(d.id)}
                                  className="text-stone-200 hover:text-amber-200 underline underline-offset-4 cursor-pointer"
                                >
                                  {d.name}
                                </button>
                              </React.Fragment>
                            ))}
                          </span>
                        )}
                      </div>
                    )}
                </header>

                {/* Drop-Cap Opening Narrative */}
                <section className="max-w-2xl space-y-4 font-editorial text-[15px] leading-[1.82] text-stone-300">
                  <p className="first-letter:text-5xl first-letter:font-cinzel first-letter:font-bold first-letter:text-amber-300 first-letter:float-left first-letter:mr-3 first-letter:mt-1 first-letter:leading-none">
                    {activeCultureStat.culture.ethos}. Rooted in the traditions of{' '}
                    <span className="text-stone-100 font-medium">{activeCultureStat.culture.heritage}</span>,
                    the {activeCultureStat.culture.name} measure honor and belonging through customary assemblies,
                    regional craft, and ancestral memory preserved across{' '}
                    <span className="font-mono tabular-nums text-amber-200">{activeCultureStat.burgs.length}</span>{' '}
                    chartered settlements.
                  </p>
                  <p>
                    {activeCultureStat.culture.folklore} Their halls and keeps exemplify{' '}
                    <span className="text-stone-100">{activeCultureStat.culture.architectureStyle || 'timber and dressed stone masonry'}</span>
                    {activeCultureDictDetails?.arch?.iconicStructures && activeCultureDictDetails.arch.iconicStructures.length > 0
                      ? `, distinguished above all by ${activeCultureDictDetails.arch.iconicStructures.join(', ').toLowerCase()}.`
                      : '.'}
                  </p>
                </section>

                {/* Customary Folkways & Governance */}
                <section className="pt-6 border-t border-stone-800/80 max-w-2xl space-y-4">
                  <h3 className="text-xs uppercase tracking-[0.2em] text-stone-400 font-sans">
                    Customary Folkways &amp; Societal Doctrine
                  </h3>
                  <div className="divide-y divide-stone-800/70 border-y border-stone-800/70">
                    {(activeCultureDictDetails?.folkways && activeCultureDictDetails.folkways.length > 0
                      ? activeCultureDictDetails.folkways.map((fw) => ({
                          title: fw!.name,
                          desc: fw!.description,
                        }))
                      : (activeCultureStat.culture.customs || []).map((c) => ({
                          title: c,
                          desc: 'Traditional regional usage respected across noble and burgher courts.',
                        }))
                    ).map((item) => (
                      <div key={item.title} className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <dt className="font-cinzel text-xs font-semibold text-amber-200">
                          {item.title}
                        </dt>
                        <dd className="sm:col-span-2 font-editorial text-xs leading-relaxed text-stone-300">
                          {item.desc}
                        </dd>
                      </div>
                    ))}
                  </div>
                </section>

                {/* Linguistic Profile & Cross-Cultural Language Interactions */}
                <section className="pt-6 border-t border-stone-800/80 max-w-2xl space-y-4">
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 className="text-xs uppercase tracking-[0.2em] text-stone-400 font-sans">
                      Philology &amp; Neighboring Language Contact
                    </h3>
                    <span className="text-[11px] font-mono text-stone-500">
                      {activeCultureStat.culture.dialectSignature || activeCultureStat.culture.languageGroup}
                    </span>
                  </div>

                  {activeCultureStat.culture.languageInteractions &&
                  activeCultureStat.culture.languageInteractions.length > 0 ? (
                    <div className="divide-y divide-stone-800/70 border-y border-stone-800/70">
                      {activeCultureStat.culture.languageInteractions.map((li) => (
                        <div key={`${li.targetCultureId}_${li.relation}`} className="py-3.5 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => setSelectedCultureId(li.targetCultureId)}
                              className="font-cinzel text-xs font-semibold text-amber-300 hover:text-amber-200 underline underline-offset-4 cursor-pointer"
                            >
                              {li.targetCultureName}
                            </button>
                            <span className="text-[10px] uppercase tracking-[0.16em] text-stone-400 font-mono">
                              {li.relation} influence
                            </span>
                          </div>
                          <p className="font-editorial text-xs text-stone-300 leading-relaxed">
                            {li.note}
                          </p>
                          {(li.loanPrefixes?.length || li.loanSuffixes?.length) && (
                            <p className="text-[11px] font-mono text-stone-400">
                              Lexical Stems:{' '}
                              {li.loanPrefixes?.slice(0, 3).map((p) => `${p}-`).join(', ')}
                              {li.loanPrefixes?.length && li.loanSuffixes?.length ? ' · ' : ''}
                              {li.loanSuffixes?.slice(0, 3).map((s) => `-${s}`).join(', ')}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="font-editorial text-xs text-stone-400 italic">
                      Developed in relative geographic isolation along its regional hearths.
                    </p>
                  )}

                  {cultureOnomasticon && (
                    <div className="bg-stone-950/70 border border-stone-800/80 p-4 space-y-3">
                      <p className="text-[10px] uppercase tracking-[0.2em] text-stone-500">
                        Onomasticon &amp; Naming Specimens
                      </p>
                      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div>
                          <dt className="text-[10px] uppercase tracking-wider text-stone-500">
                            Masculine Forenames
                          </dt>
                          <dd className="mt-0.5 font-editorial text-stone-200">
                            {cultureOnomasticon.maleNames.join(', ')}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[10px] uppercase tracking-wider text-stone-500">
                            Feminine Forenames
                          </dt>
                          <dd className="mt-0.5 font-editorial text-stone-200">
                            {cultureOnomasticon.femaleNames.join(', ')}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[10px] uppercase tracking-wider text-stone-500">
                            Noble House Stems
                          </dt>
                          <dd className="mt-0.5 font-editorial text-amber-200/90">
                            {cultureOnomasticon.houses.join(', ')}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[10px] uppercase tracking-wider text-stone-500">
                            Typical Place-Names
                          </dt>
                          <dd className="mt-0.5 font-editorial text-stone-200">
                            {cultureOnomasticon.settlements.join(', ')}
                          </dd>
                        </div>
                      </dl>
                    </div>
                  )}
                </section>

                {/* Geographic Settlements & Realms */}
                <section className="pt-6 border-t border-stone-800/80 max-w-2xl space-y-4">
                  <h3 className="text-xs uppercase tracking-[0.2em] text-stone-400 font-sans">
                    Territorial Distribution &amp; Principal Seats
                  </h3>
                  {activeCultureStat.realms.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[11px] text-stone-500 uppercase tracking-wider">
                        Patron Sovereign Realms
                      </p>
                      <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                        {activeCultureStat.realms.map((realm) => (
                          <button
                            key={realm.id}
                            type="button"
                            onClick={() => onSelectRealm?.(realm)}
                            className="inline-flex items-center gap-1.5 text-xs font-cinzel text-amber-300 hover:text-amber-200 underline underline-offset-4 cursor-pointer"
                          >
                            <Crown className="w-3 h-3" />
                            <span>{realm.name}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {activeCultureStat.burgs.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[11px] text-stone-500 uppercase tracking-wider">
                        Majority Cultural Settlements ({activeCultureStat.burgs.length})
                      </p>
                      <div className="divide-y divide-stone-800/50 border-y border-stone-800/50">
                        {activeCultureStat.burgs.slice(0, 8).map((b) => (
                          <div key={b.id} className="py-2 flex items-center justify-between text-xs">
                            <button
                              type="button"
                              onClick={() => onSelectBurg?.(b)}
                              className="inline-flex items-center gap-1.5 text-stone-200 hover:text-amber-200 underline underline-offset-4 cursor-pointer"
                            >
                              <MapPin className="w-3 h-3 text-amber-400/80" />
                              <span>{b.name}</span>
                              <span className="text-stone-500 no-underline text-[11px]">({b.type})</span>
                            </button>
                            <span className="font-mono tabular-nums text-stone-400">
                              {b.population.toLocaleString()} souls
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {activeCultureStat.minorityBurgs.length > 0 && (
                    <p className="text-xs font-editorial text-stone-400">
                      Borderland &amp; mercantile diaspora enclaves documented in{' '}
                      {activeCultureStat.minorityBurgs
                        .slice(0, 5)
                        .map((b) => b.name)
                        .join(', ')}
                      {activeCultureStat.minorityBurgs.length > 5
                        ? ` and ${activeCultureStat.minorityBurgs.length - 5} other towns.`
                        : '.'}
                    </p>
                  )}

                  {cultureEvolutionInsights &&
                    (cultureEvolutionInsights.incomingDriftBurgs.length > 0 ||
                      cultureEvolutionInsights.outgoingDriftBurgs.length > 0) && (
                      <div className="pt-4 border-t border-stone-800/60 space-y-2">
                        <p className="text-[11px] text-stone-500 uppercase tracking-wider">
                          Active Assimilation &amp; Cultural Drift
                        </p>
                        <div className="divide-y divide-stone-800/50 border-y border-stone-800/50 text-xs">
                          {cultureEvolutionInsights.incomingDriftBurgs.slice(0, 4).map((b) => (
                            <div key={`in_${b.id}`} className="py-2 flex items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => onSelectBurg?.(b)}
                                className="text-stone-200 hover:text-amber-200 underline underline-offset-4 cursor-pointer"
                              >
                                {b.name}
                              </button>
                              <span className="font-mono tabular-nums text-emerald-300/90">
                                Assimilating toward {activeCultureStat.culture.name} ({Math.round(b.culturalDriftProgress || 0)}%)
                              </span>
                            </div>
                          ))}
                          {cultureEvolutionInsights.outgoingDriftBurgs.slice(0, 4).map((b) => {
                            const target = (world.cultures || []).find((c) => c.id === b.culturalDriftTargetId);
                            return (
                              <div key={`out_${b.id}`} className="py-2 flex items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => onSelectBurg?.(b)}
                                  className="text-stone-200 hover:text-amber-200 underline underline-offset-4 cursor-pointer"
                                >
                                  {b.name}
                                </button>
                                <span className="font-mono tabular-nums text-amber-300/90">
                                  Drifting toward {target?.name || 'Neighboring Tongue'} ({Math.round(b.culturalDriftProgress || 0)}%)
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                </section>
              </article>

              {/* 30% Margin Accession & Mechanics Rail */}
              <aside className="xl:col-span-4 space-y-6">
                <div className="border border-stone-800/80 bg-[#151210] p-5 space-y-4">
                  <div className="pb-3 border-b border-stone-800 flex items-center justify-between">
                    <span className="text-[10px] uppercase tracking-[0.22em] text-stone-500">
                      Census &amp; Accession Data
                    </span>
                    <ScrollText className="w-3.5 h-3.5 text-amber-400" />
                  </div>
                  <dl className="divide-y divide-stone-800/70 text-xs">
                    <div className="py-2.5 flex justify-between gap-2">
                      <dt className="text-stone-400">World Population</dt>
                      <dd className="font-mono tabular-nums text-stone-100">
                        {activeCultureStat.population.toLocaleString()} ({activeCultureStat.popSharePct}%)
                      </dd>
                    </div>
                    <div className="py-2.5 flex justify-between gap-2">
                      <dt className="text-stone-400">Land Footprint</dt>
                      <dd className="font-mono tabular-nums text-stone-100">
                        {activeCultureStat.cellCount} regions ({activeCultureStat.cellSharePct}%)
                      </dd>
                    </div>
                    <div className="py-2.5 flex justify-between gap-2">
                      <dt className="text-stone-400">Diaspora Enclaves</dt>
                      <dd className="font-mono tabular-nums text-stone-100">
                        {activeCultureStat.minorityCount} towns
                      </dd>
                    </div>
                    {compiledActiveCulture && (
                      <>
                        <div className="py-2.5 flex justify-between gap-2">
                          <dt className="text-stone-400">Preferred Succession</dt>
                          <dd className="text-amber-200 text-right">{compiledActiveCulture.preferredSuccession}</dd>
                        </div>
                        <div className="py-2.5 flex justify-between gap-2">
                          <dt className="text-stone-400">Battle Doctrine</dt>
                          <dd className="text-stone-200 text-right">{compiledActiveCulture.preferredTactic}</dd>
                        </div>
                        <div className="py-2.5 flex justify-between gap-2">
                          <dt className="text-stone-400">Levy Recovery</dt>
                          <dd className="font-mono tabular-nums text-stone-200">
                            {formatModPct(compiledActiveCulture.levyRecoveryMult)}
                          </dd>
                        </div>
                        <div className="py-2.5 flex justify-between gap-2">
                          <dt className="text-stone-400">Trade Output</dt>
                          <dd className="font-mono tabular-nums text-stone-200">
                            {formatModPct(compiledActiveCulture.tradeIncomeMult)}
                          </dd>
                        </div>
                        <div className="py-2.5 flex justify-between gap-2">
                          <dt className="text-stone-400">Carrying Capacity</dt>
                          <dd className="font-mono tabular-nums text-stone-200">
                            {formatModPct(compiledActiveCulture.carryingCapMult)}
                          </dd>
                        </div>
                        <div className="py-2.5 flex justify-between gap-2">
                          <dt className="text-stone-400">Women Commanders</dt>
                          <dd className="text-stone-200">
                            {compiledActiveCulture.femaleCommandersAllowed ? 'Honored Custom' : 'Rare / Restricted'}
                          </dd>
                        </div>
                        <div className="py-2.5 flex justify-between gap-2">
                          <dt className="text-stone-400">Favored Vocation</dt>
                          <dd className="text-amber-200 text-right">{compiledActiveCulture.preferredLifestyleDomain}</dd>
                        </div>
                        {compiledActiveCulture.specialtyGoods.length > 0 && (
                          <div className="py-2.5 flex justify-between gap-2">
                            <dt className="text-stone-400 shrink-0">Signature Crafts</dt>
                            <dd className="text-stone-200 text-right">
                              {compiledActiveCulture.specialtyGoods.join(', ')}
                            </dd>
                          </div>
                        )}
                        {compiledActiveCulture.tabooGoods.length > 0 && (
                          <div className="py-2.5 flex justify-between gap-2">
                            <dt className="text-stone-400 shrink-0">Prohibited Goods</dt>
                            <dd className="text-rose-300/90 text-right">
                              {compiledActiveCulture.tabooGoods.join(', ')}
                            </dd>
                          </div>
                        )}
                      </>
                    )}
                  </dl>

                  {onOpenCompendiumForEntity && (
                    <button
                      type="button"
                      onClick={() => onOpenCompendiumForEntity(`lore_culture_${activeCultureStat.culture.id}`)}
                      className="w-full flex items-center justify-center gap-2 py-2 border border-amber-600/50 bg-amber-600/15 hover:bg-amber-600/25 text-xs font-medium text-amber-200 transition-colors cursor-pointer"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      <span>Read Full Compendium Folio</span>
                    </button>
                  )}
                </div>
              </aside>
            </div>
          )}

          {section === 'religions' && activeReligionStat && (
            <div className="max-w-5xl mx-auto grid grid-cols-1 xl:grid-cols-12 gap-10">
              {/* 70% Lead Ecclesiastical Essay */}
              <article className="xl:col-span-8 space-y-8">
                <header className="pb-6 border-b border-stone-800">
                  <div className="flex flex-wrap items-center gap-3 text-[11px] uppercase tracking-[0.22em] text-stone-500 font-sans">
                    <span
                      className="inline-block w-3 h-3 shrink-0 border border-stone-950/60"
                      style={{ backgroundColor: activeReligionStat.religion.color }}
                    />
                    <span>Ecclesiastical Canon</span>
                    <span>·</span>
                    <span>{activeReligionStat.religion.theologyFamily || 'Sacred Orthodoxy'}</span>
                    {religionDynamicsInsights && (
                      <>
                        <span>·</span>
                        <span>{humanizeSlug(religionDynamicsInsights.originType)} Creed</span>
                      </>
                    )}
                  </div>
                  <h2 className="mt-3 font-cinzel text-3xl lg:text-4xl font-semibold text-stone-100 tracking-wide">
                    {activeReligionStat.religion.symbol ? `${activeReligionStat.religion.symbol} ` : ''}
                    {activeReligionStat.religion.name}
                  </h2>
                  <p className="mt-2 text-xs uppercase tracking-[0.16em] text-amber-400/90">
                    Devotion to {activeReligionStat.religion.deity}
                  </p>
                  {religionDynamicsInsights &&
                    (religionDynamicsInsights.parentReligion || religionDynamicsInsights.offshoots.length > 0) && (
                      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-400">
                        {religionDynamicsInsights.parentReligion && (
                          <span>
                            Separated from{' '}
                            <button
                              type="button"
                              onClick={() => setSelectedReligionId(religionDynamicsInsights.parentReligion!.id)}
                              className="text-amber-300 hover:text-amber-200 underline underline-offset-4 cursor-pointer"
                            >
                              {religionDynamicsInsights.parentReligion.name}
                            </button>
                            {religionDynamicsInsights.reformationYear
                              ? ` (Year ${religionDynamicsInsights.reformationYear} AC)`
                              : ''}
                          </span>
                        )}
                        {religionDynamicsInsights.offshoots.length > 0 && (
                          <span>
                            Schismatic Branches:{' '}
                            {religionDynamicsInsights.offshoots.map((off, idx) => (
                              <React.Fragment key={off.id}>
                                {idx > 0 ? ', ' : ''}
                                <button
                                  type="button"
                                  onClick={() => setSelectedReligionId(off.id)}
                                  className="text-stone-200 hover:text-amber-200 underline underline-offset-4 cursor-pointer"
                                >
                                  {off.name}
                                </button>
                              </React.Fragment>
                            ))}
                          </span>
                        )}
                      </div>
                    )}
                </header>

                {/* Drop-Cap Creation Myth & Doctrine */}
                <section className="max-w-2xl space-y-4 font-editorial text-[15px] leading-[1.82] text-stone-300">
                  <p className="first-letter:text-5xl first-letter:font-cinzel first-letter:font-bold first-letter:text-amber-300 first-letter:float-left first-letter:mr-3 first-letter:mt-1 first-letter:leading-none">
                    {activeReligionStat.religion.sacredMyth}
                  </p>
                  <p>
                    <strong className="text-stone-100 font-medium">Core Doctrine:</strong>{' '}
                    {activeReligionStat.religion.doctrine}. Its ordained{' '}
                    <span className="text-stone-100">{activeReligionStat.religion.clergyTitle || 'clergy'}</span>{' '}
                    keep vigil within each{' '}
                    <span className="text-stone-100">{activeReligionStat.religion.sanctuaryNoun || 'sanctuary'}</span>,
                    expounding the{' '}
                    <em className="text-amber-200/90">{activeReligionStat.religion.sacredText || 'Sacred Canon'}</em>{' '}
                    and summoning pilgrims during the{' '}
                    <span className="text-stone-100">
                      {activeReligionStat.religion.proceduralSpec?.holySeason || 'High'} Solstice
                    </span>{' '}
                    to observe <em className="text-stone-200">{activeReligionStat.religion.pilgrimageRite || 'the Sacred Pilgrimage'}</em>.
                  </p>
                </section>

                {/* Tenets, Rituals & Taboos */}
                <section className="pt-6 border-t border-stone-800/80 max-w-2xl space-y-4">
                  <h3 className="text-xs uppercase tracking-[0.2em] text-stone-400 font-sans">
                    Sacred Tenets, Liturgies &amp; Canonical Taboos
                  </h3>
                  <div className="divide-y divide-stone-800/70 border-y border-stone-800/70">
                    {(activeReligionDictDetails?.tenets && activeReligionDictDetails.tenets.length > 0
                      ? activeReligionDictDetails.tenets.map((t) => ({
                          kind: 'Tenet',
                          title: t!.label,
                          desc: t!.description,
                        }))
                      : (activeReligionStat.religion.tenets || []).map((t) => ({
                          kind: 'Tenet',
                          title: t,
                          desc: 'Foundational article of observance across parishes and sanctuaries.',
                        }))
                    ).map((item) => (
                      <div key={`t_${item.title}`} className="py-3 grid grid-cols-1 sm:grid-cols-4 gap-2">
                        <dt className="text-[10px] uppercase tracking-[0.16em] text-stone-500 font-mono">
                          {item.kind}
                        </dt>
                        <dd className="sm:col-span-3 space-y-0.5">
                          <div className="font-cinzel text-xs font-semibold text-amber-200">{item.title}</div>
                          <p className="font-editorial text-xs text-stone-300 leading-relaxed">{item.desc}</p>
                        </dd>
                      </div>
                    ))}

                    {activeReligionDictDetails?.rituals.map((rit) => (
                      <div key={`r_${rit!.id}`} className="py-3 grid grid-cols-1 sm:grid-cols-4 gap-2">
                        <dt className="text-[10px] uppercase tracking-[0.16em] text-emerald-400/80 font-mono">
                          Sacred Rite
                        </dt>
                        <dd className="sm:col-span-3 space-y-0.5">
                          <div className="font-cinzel text-xs font-semibold text-stone-100">{rit!.label}</div>
                          <p className="font-editorial text-xs text-stone-300 leading-relaxed">{rit!.description}</p>
                        </dd>
                      </div>
                    ))}

                    {activeReligionDictDetails?.taboos.map((tb) => (
                      <div key={`tb_${tb!.id}`} className="py-3 grid grid-cols-1 sm:grid-cols-4 gap-2">
                        <dt className="text-[10px] uppercase tracking-[0.16em] text-rose-400/80 font-mono">
                          Taboo
                        </dt>
                        <dd className="sm:col-span-3 space-y-0.5">
                          <div className="font-cinzel text-xs font-semibold text-rose-200">{tb!.label}</div>
                          <p className="font-editorial text-xs text-stone-300 leading-relaxed">{tb!.scandalTriggerDescription}</p>
                        </dd>
                      </div>
                    ))}
                  </div>
                </section>

                {/* Confessional Geography & Holy Seat */}
                <section className="pt-6 border-t border-stone-800/80 max-w-2xl space-y-4">
                  <h3 className="text-xs uppercase tracking-[0.2em] text-stone-400 font-sans">
                    Confessional Geography &amp; Holy Seat
                  </h3>

                  {activeReligionStat.holySeat && (
                    <div className="border border-stone-800 bg-stone-950/70 p-4 flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <p className="text-[10px] uppercase tracking-[0.2em] text-amber-400/90">
                          Mother Sanctuary &amp; Holy Seat
                        </p>
                        <p className="font-cinzel text-sm font-semibold text-stone-100">
                          {activeReligionStat.holySeat.name}
                        </p>
                        <p className="text-xs text-stone-400">
                          {activeReligionStat.holySeat.type} · {activeReligionStat.holySeat.population.toLocaleString()} souls
                        </p>
                      </div>
                      {onSelectBurg && (
                        <button
                          type="button"
                          onClick={() => onSelectBurg(activeReligionStat.holySeat!)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-stone-700 hover:border-amber-500/60 bg-stone-900 text-xs text-amber-200 cursor-pointer"
                        >
                          <Landmark className="w-3.5 h-3.5 text-amber-400" />
                          <span>Inspect Holy Seat</span>
                        </button>
                      )}
                    </div>
                  )}

                  {activeReligionStat.realms.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[11px] text-stone-500 uppercase tracking-wider">
                        Patron Realms of This Creed
                      </p>
                      <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                        {activeReligionStat.realms.map((realm) => (
                          <button
                            key={realm.id}
                            type="button"
                            onClick={() => onSelectRealm?.(realm)}
                            className="inline-flex items-center gap-1.5 text-xs font-cinzel text-amber-300 hover:text-amber-200 underline underline-offset-4 cursor-pointer"
                          >
                            <Crown className="w-3 h-3" />
                            <span>{realm.name}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {activeReligionStat.burgs.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[11px] text-stone-500 uppercase tracking-wider">
                        Principal Parishes &amp; Sanctuaries ({activeReligionStat.burgs.length})
                      </p>
                      <div className="divide-y divide-stone-800/50 border-y border-stone-800/50">
                        {activeReligionStat.burgs.slice(0, 8).map((b) => (
                          <div key={b.id} className="py-2 flex items-center justify-between text-xs">
                            <button
                              type="button"
                              onClick={() => onSelectBurg?.(b)}
                              className="inline-flex items-center gap-1.5 text-stone-200 hover:text-amber-200 underline underline-offset-4 cursor-pointer"
                            >
                              <MapPin className="w-3 h-3 text-amber-400/80" />
                              <span>{b.name}</span>
                              {b.isHolySite && (
                                <span className="text-[10px] uppercase tracking-wider text-amber-400 no-underline">
                                  · Holy Site
                                </span>
                              )}
                            </button>
                            <span className="font-mono tabular-nums text-stone-400">
                              {b.population.toLocaleString()} faithful
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {activeReligionStat.minorityBurgs.length > 0 && (
                    <p className="text-xs font-editorial text-stone-400">
                      Missionary &amp; minority congregations active in{' '}
                      {activeReligionStat.minorityBurgs
                        .slice(0, 5)
                        .map((b) => b.name)
                        .join(', ')}
                      {activeReligionStat.minorityBurgs.length > 5
                        ? ` and ${activeReligionStat.minorityBurgs.length - 5} other towns.`
                        : '.'}
                    </p>
                  )}
                </section>

                {/* Living Ecclesiastical Institutions: Relics, Pilgrimages, Orders, Heresy & Investiture */}
                {religionDynamicsInsights && (
                  <section className="pt-6 border-t border-stone-800/80 max-w-2xl space-y-6">
                    <h3 className="text-xs uppercase tracking-[0.2em] text-stone-400 font-sans">
                      Relics, Pilgrimages, Military Orders &amp; Concordats
                    </h3>

                    {religionDynamicsInsights.playerRealm && onUpdateWorld && (
                      <div className="border border-stone-800 bg-stone-950/70 p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-[11px] uppercase tracking-[0.18em] text-amber-400/90">
                            Royal Ecclesiastical Policy ({religionDynamicsInsights.playerRealm.name})
                          </p>
                          <span className="font-mono tabular-nums text-[11px] text-stone-400">
                            Clerical Tension {Math.round(religionDynamicsInsights.playerRealm.clericalDossier?.sacrilegePoints || 0)}
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                          <div className="space-y-1.5">
                            <p className="text-[11px] text-stone-400">Bishopric Investiture</p>
                            <div className="flex flex-wrap gap-1.5">
                              {(['Clerical Investiture', 'Free Investiture'] as InvestitureStance[]).map((st) => {
                                const current =
                                  religionDynamicsInsights.playerRealm?.clericalDossier?.investitureStance ||
                                  'Clerical Investiture';
                                const active = current === st;
                                return (
                                  <button
                                    key={st}
                                    type="button"
                                    onClick={() => {
                                      const next = setRealmEcclesiasticalPolicy(
                                        world,
                                        religionDynamicsInsights.playerRealm!.id,
                                        { investitureStance: st }
                                      );
                                      onUpdateWorld(next);
                                      onNotify?.(`Proclaimed ${st} in ${religionDynamicsInsights.playerRealm!.name}.`);
                                    }}
                                    className={`px-2.5 py-1.5 border text-xs whitespace-nowrap cursor-pointer transition-colors ${
                                      active
                                        ? 'border-amber-500/80 bg-amber-950/50 text-amber-200'
                                        : 'border-stone-800 bg-stone-900 text-stone-400 hover:text-stone-200'
                                    }`}
                                  >
                                    {st}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                          <div className="space-y-1.5">
                            <p className="text-[11px] text-stone-400">Church Tithe Settlement</p>
                            <div className="flex flex-wrap gap-1.5">
                              {(
                                [
                                  'Standard Church Tithe',
                                  'Heavy Crown Tithe',
                                  'Monastic Tax Exempt',
                                ] as TithePolicy[]
                              ).map((tp) => {
                                const current =
                                  religionDynamicsInsights.playerRealm?.clericalDossier?.tithePolicy ||
                                  'Standard Church Tithe';
                                const active = current === tp;
                                return (
                                  <button
                                    key={tp}
                                    type="button"
                                    onClick={() => {
                                      const next = setRealmEcclesiasticalPolicy(
                                        world,
                                        religionDynamicsInsights.playerRealm!.id,
                                        { tithePolicy: tp }
                                      );
                                      onUpdateWorld(next);
                                      onNotify?.(`Enacted ${tp} in ${religionDynamicsInsights.playerRealm!.name}.`);
                                    }}
                                    className={`px-2.5 py-1.5 border text-xs whitespace-nowrap cursor-pointer transition-colors ${
                                      active
                                        ? 'border-amber-500/80 bg-amber-950/50 text-amber-200'
                                        : 'border-stone-800 bg-stone-900 text-stone-400 hover:text-stone-200'
                                    }`}
                                  >
                                    {tp}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {religionDynamicsInsights.relics.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="text-[11px] text-stone-500 uppercase tracking-wider">
                          Consecrated Relics ({religionDynamicsInsights.relics.length})
                        </p>
                        <div className="divide-y divide-stone-800/50 border-y border-stone-800/50">
                          {religionDynamicsInsights.relics.map((relic) => {
                            const holderBurg = religionDynamicsInsights.burgById.get(relic.holderBurgId);
                            const holderRealm = holderBurg
                              ? religionDynamicsInsights.realmById.get(holderBurg.stateId)
                              : undefined;
                            return (
                              <div key={relic.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                                <div className="space-y-0.5">
                                  <div className="font-cinzel font-semibold text-amber-200">
                                    {relic.name} · {relic.tier} Relic
                                  </div>
                                  <p className="font-editorial text-stone-300">{relic.description}</p>
                                </div>
                                {holderBurg && (
                                  <button
                                    type="button"
                                    onClick={() => onSelectBurg?.(holderBurg)}
                                    className="text-right text-stone-300 hover:text-amber-200 underline underline-offset-4 shrink-0 cursor-pointer"
                                  >
                                    {holderBurg.name}
                                    {holderRealm ? ` (${holderRealm.name})` : ''}
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {religionDynamicsInsights.routes.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="text-[11px] text-stone-500 uppercase tracking-wider">
                          Active Pilgrimage Roads ({religionDynamicsInsights.routes.length})
                        </p>
                        <div className="divide-y divide-stone-800/50 border-y border-stone-800/50 text-xs">
                          {religionDynamicsInsights.routes.map((route) => {
                            const fromBurg = religionDynamicsInsights.burgById.get(route.fromBurgId);
                            const toBurg = religionDynamicsInsights.burgById.get(route.toBurgId);
                            return (
                              <div key={route.id} className="py-2 flex items-center justify-between gap-2">
                                <span className="text-stone-200">
                                  {fromBurg?.name || 'Borderland'} → {toBurg?.name || 'Holy Seat'} · {route.activeSeason} Devotion
                                </span>
                                <span className="font-mono tabular-nums text-amber-300/90 shrink-0">
                                  Intensity {route.pilgrimIntensity} · +{route.tradeSurgeGold.toFixed(1)}g fair trade
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {religionDynamicsInsights.orders.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="text-[11px] text-stone-500 uppercase tracking-wider">
                          Sacred Military Orders ({religionDynamicsInsights.orders.length})
                        </p>
                        <div className="divide-y divide-stone-800/50 border-y border-stone-800/50 text-xs">
                          {religionDynamicsInsights.orders.map((order) => {
                            const hq = religionDynamicsInsights.burgById.get(order.headquartersBurgId);
                            const mc = (world.mercenaryCompanies || []).find((m) => m.id === order.mercenaryCompanyId);
                            const patron = mc?.contractedRealmId
                              ? religionDynamicsInsights.realmById.get(mc.contractedRealmId)
                              : undefined;
                            return (
                              <div key={order.id} className="py-2.5 flex items-center justify-between gap-3">
                                <div>
                                  <p className="font-cinzel font-semibold text-stone-100">{order.name}</p>
                                  <p className="text-stone-400">
                                    Grand Master {order.grandMasterName} · Chapterhouse {hq?.name || 'Frontier Keep'}
                                    {patron ? ` · Mobilized by ${patron.name}` : ' · Garrisoned'}
                                  </p>
                                </div>
                                <span className="font-mono tabular-nums text-amber-200 shrink-0">
                                  {order.strength.toLocaleString()} knights
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {religionDynamicsInsights.heresyBurgs.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="text-[11px] text-rose-400/90 uppercase tracking-wider">
                          Active Dissident Movements ({religionDynamicsInsights.heresyBurgs.length})
                        </p>
                        <div className="divide-y divide-stone-800/50 border-y border-stone-800/50 text-xs">
                          {religionDynamicsInsights.heresyBurgs.map((hb) => (
                            <div key={hb.id} className="py-2 flex items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => onSelectBurg?.(hb)}
                                className="text-rose-200 hover:text-amber-200 underline underline-offset-4 cursor-pointer"
                              >
                                {hb.name} — {hb.heresySectName || 'Underground Conventicle'}
                              </button>
                              <span className="font-mono tabular-nums text-stone-400">
                                Pressure {Math.round(hb.heresySpreadPressure || 0)}%
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </section>
                )}
              </article>

              {/* 30% Margin Ecclesiastical Data Rail */}
              <aside className="xl:col-span-4 space-y-6">
                <div className="border border-stone-800/80 bg-[#151210] p-5 space-y-4">
                  <div className="pb-3 border-b border-stone-800 flex items-center justify-between">
                    <span className="text-[10px] uppercase tracking-[0.22em] text-stone-500">
                      Ecclesiastical Registry
                    </span>
                    <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                  </div>
                  <dl className="divide-y divide-stone-800/70 text-xs">
                    <div className="py-2.5 flex justify-between gap-2">
                      <dt className="text-stone-400">Adherents</dt>
                      <dd className="font-mono tabular-nums text-stone-100">
                        {activeReligionStat.population.toLocaleString()} ({activeReligionStat.popSharePct}%)
                      </dd>
                    </div>
                    <div className="py-2.5 flex justify-between gap-2">
                      <dt className="text-stone-400">Geographic Reach</dt>
                      <dd className="font-mono tabular-nums text-stone-100">
                        {activeReligionStat.cellCount} regions ({activeReligionStat.cellSharePct}%)
                      </dd>
                    </div>
                    <div className="py-2.5 flex justify-between gap-2">
                      <dt className="text-stone-400">Zealousness Index</dt>
                      <dd className="font-mono tabular-nums text-amber-300">
                        {activeReligionStat.religion.zealousness ?? 50} / 100
                      </dd>
                    </div>
                    {compiledActiveReligion && (
                      <>
                        <div className="py-2.5 flex justify-between gap-2">
                          <dt className="text-stone-400">Supreme Office</dt>
                          <dd className="text-stone-200 text-right">{compiledActiveReligion.headTitle}</dd>
                        </div>
                        <div className="py-2.5 flex justify-between gap-2">
                          <dt className="text-stone-400">Clerical Celibacy</dt>
                          <dd className="text-stone-200">
                            {compiledActiveReligion.clericalCelibacy ? 'Mandated' : 'Permitted Marriage'}
                          </dd>
                        </div>
                        <div className="py-2.5 flex justify-between gap-2">
                          <dt className="text-stone-400">Female Clergy</dt>
                          <dd className="text-stone-200">
                            {compiledActiveReligion.femaleClergyAllowed ? 'Ordained' : 'Excluded'}
                          </dd>
                        </div>
                        <div className="py-2.5 flex justify-between gap-2">
                          <dt className="text-stone-400">Women Commanders</dt>
                          <dd className="text-stone-200">
                            {compiledActiveReligion.femaleCommandersAllowed ? 'Sanctioned' : 'Restricted'}
                          </dd>
                        </div>
                        <div className="py-2.5 flex justify-between gap-2">
                          <dt className="text-stone-400">Labor Ethic</dt>
                          <dd className="text-stone-200 text-right">{humanizeSlug(compiledActiveReligion.laborPolicy)}</dd>
                        </div>
                        <div className="py-2.5 flex justify-between gap-2">
                          <dt className="text-stone-400">Household Charter</dt>
                          <dd className="text-stone-200 text-right">{humanizeSlug(compiledActiveReligion.householdCharter)}</dd>
                        </div>
                        <div className="py-2.5 flex justify-between gap-2">
                          <dt className="text-stone-400">Sacred Season</dt>
                          <dd className="text-amber-200 text-right">{compiledActiveReligion.holySeason}</dd>
                        </div>
                        {compiledActiveReligion.liturgicalGoods.length > 0 && (
                          <div className="py-2.5 flex justify-between gap-2">
                            <dt className="text-stone-400 shrink-0">Liturgical Goods</dt>
                            <dd className="text-stone-200 text-right">
                              {compiledActiveReligion.liturgicalGoods.join(', ')}
                            </dd>
                          </div>
                        )}
                        {compiledActiveReligion.tabooGoods.length > 0 && (
                          <div className="py-2.5 flex justify-between gap-2">
                            <dt className="text-stone-400 shrink-0">Sacred Abstinences</dt>
                            <dd className="text-rose-300/90 text-right">
                              {compiledActiveReligion.tabooGoods.join(', ')}
                            </dd>
                          </div>
                        )}
                      </>
                    )}
                  </dl>

                  <div className="space-y-2 pt-2">
                    {onOpenCompendiumForEntity && (
                      <button
                        type="button"
                        onClick={() => onOpenCompendiumForEntity(`lore_religion_${activeReligionStat.religion.id}`)}
                        className="w-full flex items-center justify-center gap-2 py-2 border border-amber-600/50 bg-amber-600/15 hover:bg-amber-600/25 text-xs font-medium text-amber-200 transition-colors cursor-pointer"
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        <span>Read Faith Compendium Folio</span>
                      </button>
                    )}
                    {onOpenReligionBuilder && world.appMode === 'builder' && (
                      <button
                        type="button"
                        onClick={() => onOpenReligionBuilder(activeReligionStat.religion.id)}
                        className="w-full flex items-center justify-center gap-2 py-2 border border-stone-700 bg-stone-900 hover:bg-stone-800 text-xs text-stone-200 transition-colors cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                        <span>Edit Creed in Religion Studio</span>
                      </button>
                    )}
                  </div>
                </div>
              </aside>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};
