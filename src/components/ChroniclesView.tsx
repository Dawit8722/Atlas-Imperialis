import React, { useMemo, useState } from 'react';
import { WorldState, HistoricalEvent } from '../types/world';
import { isNotableForDeathChronicle } from '../engine/v17GrandStrategyEngine';
import { isPersonalOrCivicEvent, shouldReportScopedEvent } from '../engine/eventScope';
import { isElectronDesktop } from '../utils/runtimeEnv';
import { formatCharacterDisplayName } from '../engine/personalityEngine';
import { formatHouseDisplayName, sanitizeHouseName } from '../engine/namingEngine';
import { findBestCompendiumChapterForEvent } from '../engine/narrativeCompendiumEngine';
import { getUnifiedHistory, getUnifiedYearCounts } from '../engine/historyReadModel';
import { HeraldryShield } from './HeraldryShield';
import { ReaderMeasure, ReaderFontSize } from '../utils/uxPreferences';
import {
  Clock,
  Shield,
  Skull,
  Crown,
  Flame,
  Search,
  Sparkles,
  Swords,
  BookOpen,
  X,
  ScrollText,
  Users,
  Flag,
  Handshake,
  AlertTriangle,
  Dices,
  Scale,
  Bookmark,
  MapPin,
} from 'lucide-react';

interface ChroniclesViewProps {
  world: WorldState;
  onSelectRealmById: (realmId: string) => void;
  onOpenCompendiumForEntity?: (entityId: string) => void;
  onSelectCharacterById?: (characterId: string) => void;
  onOpenHouse?: (houseName: string) => void;
  onTriggerCourtEvent?: () => void;
  savedIds?: string[];
  onToggleSaveId?: (id: string) => void;
  readerMeasure?: ReaderMeasure;
  readerFontSize?: ReaderFontSize;
  onChangeReaderMeasure?: (m: ReaderMeasure) => void;
  onChangeReaderFontSize?: (s: ReaderFontSize) => void;
  initialSearchQuery?: string;
}

type PeekEntity =
  | { kind: 'realm'; id: string }
  | { kind: 'character'; id: string };

interface EpochSummary {
  epochTitle: string;
  summary: string;
  turningPoint: string;
  source: 'ai' | 'local';
}

export const ChroniclesView: React.FC<ChroniclesViewProps> = ({
  world,
  onSelectRealmById,
  onOpenCompendiumForEntity,
  onSelectCharacterById,
  onOpenHouse,
  onTriggerCourtEvent,
  savedIds = [],
  onToggleSaveId,
  readerMeasure = 'comfortable',
  readerFontSize = 'base',
  onChangeReaderMeasure,
  onChangeReaderFontSize,
  initialSearchQuery = '',
}) => {
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState(initialSearchQuery);
  React.useEffect(() => {
    if (initialSearchQuery) {
      setSearchQuery(initialSearchQuery);
      setSelectedCategory('All');
      setSelectedEraIndex(null);
    }
  }, [initialSearchQuery]);
  const [epochSummary, setEpochSummary] = useState<EpochSummary | null>(null);
  const [isSummarizing, setIsSummarizing] = useState(false);
  const [openWarEvent, setOpenWarEvent] = useState<HistoricalEvent | null>(null);
  const [onlyMyRealm, setOnlyMyRealm] = useState(false);
  const [onlySaved, setOnlySaved] = useState(false);
  const [selectedEraIndex, setSelectedEraIndex] = useState<number | null>(null);
  const [peekEntity, setPeekEntity] = useState<PeekEntity | null>(null);
  const [visibleCount, setVisibleCount] = useState<number>(60);

  React.useEffect(() => {
    setVisibleCount(60);
  }, [selectedCategory, searchQuery, onlyMyRealm, onlySaved, selectedEraIndex]);

  const savedSet = useMemo(() => new Set(savedIds), [savedIds]);
  const foundingYear = world.settings.year ?? 1042;
  const recordedSpan = Math.max(1, world.currentYear - foundingYear + 1);

  const categories = [
    'All',
    'War & Conquest',
    'Battle',
    'Diplomacy',
    'Justice & Trials',
    'Dynastic Drama',
    'Coronation',
    'Death',
    'Assassination',
    'Religious Schism',
    'Great Cataclysm',
  ];

  const charById = useMemo(() => {
    const map = new Map<string, WorldState['characters'][number]>();
    for (const c of world.characters || []) map.set(c.id, c);
    return map;
  }, [world.characters]);

  const realmById = useMemo(() => {
    const map = new Map<string, WorldState['realms'][number]>();
    for (const r of world.realms || []) map.set(r.id, r);
    return map;
  }, [world.realms]);

  const archivedDigest = useMemo(() => {
    const archiveEntries = Object.entries(world.archivedHistoryCountsByYear || {})
      .map(([yr, bucket]) => ({ year: Number(yr), bucket }))
      .filter(({ bucket }) => Boolean(bucket))
      .sort((a, b) => b.year - a.year);
    if (archiveEntries.length === 0) return null;

    const totals = archiveEntries.reduce(
      (acc, { bucket }) => {
        const evCount =
          bucket.totalEvents ??
          bucket.wars +
            bucket.battles +
            bucket.rebellions +
            bucket.coronations +
            bucket.trials +
            bucket.plots +
            bucket.diplomacy +
            bucket.cataclysms +
            bucket.foundings;
        acc.events += evCount;
        acc.wars += bucket.wars || 0;
        acc.battles += bucket.battles || 0;
        acc.rebellions += bucket.rebellions || 0;
        acc.trials += bucket.trials || 0;
        acc.religious += bucket.religious || 0;
        acc.casualties += bucket.casualties || 0;
        if (bucket.crimesByType) {
          for (const [crime, cnt] of Object.entries(bucket.crimesByType)) {
            acc.crimes[crime] = (acc.crimes[crime] || 0) + cnt;
          }
        }
        return acc;
      },
      {
        events: 0,
        wars: 0,
        battles: 0,
        rebellions: 0,
        trials: 0,
        religious: 0,
        casualties: 0,
        crimes: {} as Record<string, number>,
      }
    );
    const topCrimes = Object.entries(totals.crimes)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);
    return { archiveEntries, totals, topCrimes };
  }, [world.archivedHistoryCountsByYear]);

  const notableHistory = useMemo(() => {
    // T2 Archive-don't-prune: unified append-only canonicalLedger ∪ active world.history window
    const combined: HistoricalEvent[] = getUnifiedHistory(world, { ledgerLimit: 15000 });

    return combined.filter((ev) => {
      // Only document deaths of Counts, Dukes, Kings, Emperors (and landed County/Realm rulers)
      if (ev.category === 'Death' && ev.primaryActorId) {
        const deceased = charById.get(ev.primaryActorId);
        if (deceased && !isNotableForDeathChronicle(deceased, world)) {
          return false;
        }
      }
      // Restrict coming of age, construction, births, and similar domestic events to selected realm + royal family / selected house
      if (isPersonalOrCivicEvent(ev)) {
        const isCivicNoActor = /^(hist_build_start_|hist_build_done_|hist_upgrade|hist_ship_launch_)/.test(
          String(ev.id || '')
        );
        if (
          !shouldReportScopedEvent(world, {
            realmId: ev.realmId,
            primaryActorId: ev.primaryActorId,
            secondaryActorId: ev.secondaryActorId,
            allowNoActorIfSelectedRealm: isCivicNoActor,
            charById,
          })
        ) {
          return false;
        }
      }
      return true;
    });
  }, [world, charById]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { All: notableHistory.length };
    for (const ev of notableHistory) {
      counts[ev.category] = (counts[ev.category] || 0) + 1;
    }
    return counts;
  }, [notableHistory]);

  const eraBuckets = useMemo(() => {
    const bucketCount = Math.min(8, Math.max(1, Math.ceil(recordedSpan / Math.max(5, Math.ceil(recordedSpan / 8)))));
    const step = Math.max(1, Math.ceil(recordedSpan / bucketCount));
    const buckets: Array<{ idx: number; start: number; end: number; count: number; warCount: number }> = [];
    for (let i = 0; i < bucketCount; i++) {
      const start = foundingYear + i * step;
      const end = i === bucketCount - 1 ? world.currentYear : Math.min(world.currentYear, start + step - 1);
      if (start > world.currentYear) break;
      buckets.push({ idx: i, start, end, count: 0, warCount: 0 });
    }
    const yearCounts = getUnifiedYearCounts(world, notableHistory);
    for (const ev of notableHistory) {
      const b = buckets.find((x) => ev.year >= x.start && ev.year <= x.end);
      if (b && (ev.category === 'War & Conquest' || ev.category === 'Battle')) {
        b.warCount++;
      }
    }
    for (const [yr, cnt] of yearCounts.entries()) {
      const b = buckets.find((x) => yr >= x.start && yr <= x.end);
      if (b) b.count += cnt;
    }
    return buckets;
  }, [notableHistory, world, foundingYear, recordedSpan]);

  const maxBucketCount = useMemo(
    () => Math.max(1, ...eraBuckets.map((b) => b.count)),
    [eraBuckets]
  );

  const filteredHistory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const activeEra = selectedEraIndex !== null ? eraBuckets[selectedEraIndex] : null;
    return notableHistory.filter((ev) => {
      const matchesCat = selectedCategory === 'All' || ev.category === selectedCategory;
      const matchesRealm =
        !onlyMyRealm ||
        !world.playerRealmId ||
        ev.realmId === world.playerRealmId ||
        ev.warRecord?.attackerRealmId === world.playerRealmId ||
        ev.warRecord?.defenderRealmId === world.playerRealmId;
      const matchesSaved = !onlySaved || savedSet.has(ev.id);
      const matchesEra = !activeEra || (ev.year >= activeEra.start && ev.year <= activeEra.end);
      const matchesQuery =
        !q ||
        ev.title.toLowerCase().includes(q) ||
        ev.description.toLowerCase().includes(q) ||
        ev.year.toString().includes(q) ||
        (ev.warRecord?.attackerRealmName || '').toLowerCase().includes(q) ||
        (ev.warRecord?.defenderRealmName || '').toLowerCase().includes(q);
      return matchesCat && matchesRealm && matchesSaved && matchesEra && matchesQuery;
    });
  }, [notableHistory, selectedCategory, searchQuery, onlyMyRealm, onlySaved, savedSet, world.playerRealmId, selectedEraIndex, eraBuckets]);

  const measureClass =
    readerMeasure === 'narrow'
      ? 'max-w-[68ch]'
      : readerMeasure === 'wide'
      ? 'max-w-none'
      : 'max-w-[92ch]';
  const proseSizeClass =
    readerFontSize === 'sm' ? 'text-xs' : readerFontSize === 'lg' ? 'text-[15px]' : 'text-[13px]';

  const handleSynthesizeEpoch = async () => {
    setIsSummarizing(true);
    const worldDisplayName = world.settings.name || world.realms[0]?.name || 'The Known Realm';
    const recentEvents = filteredHistory.slice(0, 16);
    try {
      if (!isElectronDesktop()) {
        const resp = await fetch('/api/ai/chronicle', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            worldName: worldDisplayName,
            foundingYear,
            currentYear: world.currentYear,
            realms: world.realms.map((r) => `${r.name} (${r.government})`),
            events: recentEvents.map((e) => `Year ${e.year} [${e.category}] ${e.title}: ${e.description}`),
          }),
        });
        if (resp.ok) {
          const data = await resp.json();
          if (data?.ok && data?.chronicle?.summary) {
            setEpochSummary({
              epochTitle: data.chronicle.epochTitle,
              summary: data.chronicle.summary,
              turningPoint: data.chronicle.turningPoint,
              source: 'ai',
            });
            return;
          }
        }
      }
    } catch {
      // Fall back to deterministic epoch compilation
    } finally {
      setIsSummarizing(false);
    }

    const wars = recentEvents.filter((e) => e.category === 'War & Conquest' || e.category === 'Battle').length;
    const coronations = recentEvents.filter((e) => e.category === 'Coronation').length;
    const intrigues = recentEvents.filter((e) => e.category === 'Assassination' || e.category === 'Dynastic Drama').length;
    const topEvent = recentEvents[0];
    setEpochSummary({
      epochTitle: `Annals of ${worldDisplayName} (${foundingYear}–${world.currentYear} AC)`,
      summary: `Across ${recordedSpan} recorded years, ${world.realms.length} sovereign realms contested the continent through ${wars} recorded campaigns, ${coronations} crown investitures, and ${intrigues} courtly upheavals.`,
      turningPoint: topEvent
        ? `Year ${topEvent.year}: ${topEvent.title} — ${topEvent.description}`
        : 'Consolidation of regional marches and trade corridors.',
      source: 'local',
    });
  };

  const getEventIcon = (category: HistoricalEvent['category']) => {
    switch (category) {
      case 'War & Conquest':
        return <Shield className="w-4 h-4 text-red-400" />;
      case 'Battle':
        return <Swords className="w-4 h-4 text-rose-400" />;
      case 'Death':
        return <Skull className="w-4 h-4 text-stone-400" />;
      case 'Assassination':
        return <Skull className="w-4 h-4 text-purple-400" />;
      case 'Coronation':
        return <Crown className="w-4 h-4 text-amber-400" />;
      case 'Religious Schism':
        return <Flame className="w-4 h-4 text-orange-400" />;
      case 'Diplomacy':
        return <Handshake className="w-4 h-4 text-emerald-400" />;
      case 'Justice & Trials':
        return <Scale className="w-4 h-4 text-amber-400" />;
      case 'Great Cataclysm':
        return <AlertTriangle className="w-4 h-4 text-amber-500" />;
      default:
        return <Clock className="w-4 h-4 text-sky-400" />;
    }
  };

  const isReadableWarEvent = (ev: HistoricalEvent) =>
    ev.category === 'War & Conquest' || ev.category === 'Battle' || Boolean(ev.warRecord);

  const statusBadgeClass = (status: string) => {
    switch (status) {
      case 'Ongoing':
        return 'bg-red-950/70 text-red-300 border-red-700/60';
      case 'Attacker Victory':
      case 'Defender Victory':
        return 'bg-amber-950/70 text-amber-300 border-amber-700/60';
      case 'Negotiated Peace':
      case 'White Peace':
        return 'bg-emerald-950/70 text-emerald-300 border-emerald-700/60';
      default:
        return 'bg-stone-800 text-stone-300 border-stone-700';
    }
  };

  return (
    <div className="flex-1 flex flex-col bg-stone-950 text-stone-200 overflow-hidden relative">
      {/* View Header */}
      <div className="px-6 py-5 border-b border-white/[0.08] bg-stone-950 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-cinzel text-lg sm:text-xl font-bold text-amber-100 flex items-center gap-2.5">
            <Clock className="w-5 h-5 text-amber-400 shrink-0" />
            <span>High Annals &amp; Dynastic Chronicles</span>
          </h2>
          <p className="text-xs text-stone-400 mt-1 tabular-nums">
            Wars, passing of Counts, Dukes &amp; Sovereigns, and courtly turning points across {recordedSpan}{' '}
            {recordedSpan === 1 ? 'year' : 'years'} ({foundingYear}–{world.currentYear} AC).
          </p>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          {onTriggerCourtEvent && (
            <button
              type="button"
              onClick={onTriggerCourtEvent}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 border border-amber-500/40 text-amber-200 text-xs font-medium transition-colors shrink-0 cursor-pointer whitespace-nowrap"
            >
              <Dices className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>Court Event</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleSynthesizeEpoch}
            disabled={isSummarizing}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-60 text-white text-xs font-medium transition-colors shrink-0 cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>{isSummarizing ? 'Compiling...' : 'Epoch Summary'}</span>
          </button>

          {/* Search */}
          <div className="relative flex-1 sm:w-56">
            <Search className="w-3.5 h-3.5 absolute left-3 top-2 text-stone-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search chronicles..."
              className="w-full pl-8 pr-3 py-1.5 bg-stone-900 border border-white/[0.08] rounded-lg text-xs text-stone-200 placeholder-stone-500 focus:outline-none focus:border-amber-500"
            />
          </div>
        </div>
      </div>

      {/* Underline Filter Tabs */}
      <div className="px-6 border-b border-white/[0.08] bg-stone-950/60 flex items-center gap-5 overflow-x-auto no-scrollbar shrink-0">
        {categories.map((cat) => {
          const count = categoryCounts[cat] || 0;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`py-2.5 border-b-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
                selectedCategory === cat
                  ? 'border-amber-400 text-amber-200'
                  : 'border-transparent text-stone-400 hover:text-stone-200'
              }`}
            >
              <span>{cat}</span>
              <span className="font-mono text-[10px] text-stone-500 tabular-nums">({count})</span>
            </button>
          );
        })}
      </div>

      {/* Reading Comfort & Scope Bar + Era Scrubber */}
      <div className="px-6 py-2.5 border-b border-white/[0.06] bg-stone-950/80 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2 flex-wrap">
          {world.playerRealmId && (
            <button
              type="button"
              onClick={() => setOnlyMyRealm((v) => !v)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                onlyMyRealm
                  ? 'bg-amber-600/25 text-amber-200 border border-amber-500/40'
                  : 'text-stone-400 hover:text-stone-200 border border-white/[0.07]'
              }`}
            >
              My Realm Only
            </button>
          )}
          <button
            type="button"
            onClick={() => setOnlySaved((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
              onlySaved
                ? 'bg-amber-600/25 text-amber-200 border border-amber-500/40'
                : 'text-stone-400 hover:text-stone-200 border border-white/[0.07]'
            }`}
          >
            <Bookmark className="w-3 h-3" />
            <span>Saved ({savedIds.length})</span>
          </button>
        </div>

        <div className="flex items-center gap-3 text-[11px]">
          {onChangeReaderMeasure && (
            <div className="hidden sm:flex items-center gap-1 bg-stone-900 p-0.5 rounded-md">
              {(['narrow', 'comfortable', 'wide'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onChangeReaderMeasure(m)}
                  className={`px-2 py-0.5 rounded text-[10px] font-medium cursor-pointer ${
                    readerMeasure === m ? 'bg-stone-800 text-amber-200' : 'text-stone-400 hover:text-stone-200'
                  }`}
                >
                  {m === 'narrow' ? 'Narrow' : m === 'comfortable' ? 'Reading' : 'Wide'}
                </button>
              ))}
            </div>
          )}
          {onChangeReaderFontSize && (
            <div className="flex items-center gap-1 bg-stone-900 p-0.5 rounded-md">
              {(['sm', 'base', 'lg'] as const).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => onChangeReaderFontSize(sz)}
                  className={`px-2 py-0.5 rounded font-mono text-[10px] cursor-pointer ${
                    readerFontSize === sz ? 'bg-stone-800 text-amber-200' : 'text-stone-400 hover:text-stone-200'
                  }`}
                >
                  {sz === 'sm' ? 'A-' : sz === 'base' ? 'A' : 'A+'}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {eraBuckets.length > 1 && (
        <div className="px-6 py-2 border-b border-white/[0.06] bg-stone-950/40 flex items-center gap-2 overflow-x-auto no-scrollbar shrink-0">
          <button
            type="button"
            onClick={() => setSelectedEraIndex(null)}
            className={`px-2 py-1 rounded text-[10px] font-mono shrink-0 cursor-pointer transition-colors ${
              selectedEraIndex === null
                ? 'bg-stone-800 text-amber-200'
                : 'text-stone-400 hover:text-stone-200'
            }`}
          >
            All Years
          </button>
          <div className="flex-1 min-w-[260px] flex items-end gap-1 h-8">
            {eraBuckets.map((b) => {
              const active = selectedEraIndex === b.idx;
              const barPct = Math.max(18, Math.round((b.count / maxBucketCount) * 100));
              return (
                <button
                  key={b.idx}
                  type="button"
                  onClick={() => setSelectedEraIndex(active ? null : b.idx)}
                  title={`${b.start}–${b.end} AC: ${b.count} events (${b.warCount} wars/battles)`}
                  className={`flex-1 flex flex-col justify-end h-full rounded-sm px-1 py-0.5 transition-colors cursor-pointer group ${
                    active ? 'bg-amber-500/20' : 'hover:bg-white/[0.04]'
                  }`}
                >
                  <div
                    style={{ height: `${barPct}%` }}
                    className={`w-full rounded-sm transition-colors ${
                      active
                        ? 'bg-amber-400'
                        : b.warCount > 0
                        ? 'bg-rose-400/50 group-hover:bg-rose-400/80'
                        : 'bg-stone-700/80 group-hover:bg-stone-500'
                    }`}
                  />
                  <span className="mt-0.5 text-[9px] font-mono tabular-nums text-stone-500 group-hover:text-stone-300 text-center leading-none">
                    {b.start}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Timeline Scroll */}
      <div className="flex-1 overflow-y-auto p-6">
        <div className={`mx-auto space-y-4 ${measureClass}`}>
        {epochSummary && (
          <div className="p-5 bg-stone-900 border border-amber-700/50 rounded-xl space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-serif text-base font-bold text-amber-200">
                {epochSummary.epochTitle}
              </h3>
              <span className="text-[10px] font-mono text-stone-400 uppercase">
                {epochSummary.source === 'ai' ? 'Royal Historian AI' : 'Archival Synthesis'}
              </span>
            </div>
            <p className="text-xs text-stone-200 font-serif leading-relaxed whitespace-pre-line">
              {epochSummary.summary}
            </p>
            <div className="pt-2 border-t border-stone-800 text-xs text-amber-300/90 font-serif italic">
              Turning Point: {epochSummary.turningPoint}
            </div>
          </div>
        )}

        {filteredHistory.length === 0 ? (
          <div className="p-12 text-center text-stone-500 text-xs">
            No chronicle entries match your filter.
          </div>
        ) : (
          filteredHistory.slice(0, visibleCount).map((ev, idx) => {
            const actor = ev.primaryActorId ? charById.get(ev.primaryActorId) : undefined;
            const realm = ev.realmId ? realmById.get(ev.realmId) : undefined;
            const canReadWar = isReadableWarEvent(ev);
            const wr = ev.warRecord;

            return (
              <div
                key={`${ev.id}_${idx}`}
                onClick={() => setOpenWarEvent(ev)}
                className={`p-4 bg-stone-900/50 border border-white/[0.08] rounded-xl transition-colors flex items-start gap-4 cursor-pointer ${
                  canReadWar
                    ? 'hover:border-red-500/45 hover:bg-stone-900/80'
                    : 'hover:border-amber-500/45 hover:bg-stone-900/80'
                }`}
              >
                <div className="p-2.5 bg-stone-950 rounded-lg border border-white/[0.07] shrink-0 mt-0.5">
                  {getEventIcon(ev.category)}
                </div>

                <div className="flex-1 space-y-1.5 min-w-0">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold text-amber-400 tabular-nums">
                        {wr?.endYear && wr.endYear !== wr.startYear
                          ? `Years ${wr.startYear}–${wr.endYear} AC`
                          : `Year ${ev.year} AC`}
                      </span>
                      <span className="text-stone-600">·</span>
                      <span className="text-[11px] uppercase tracking-wider font-semibold text-stone-400">
                        {ev.category}
                      </span>
                      {wr && (
                        <>
                          <span className="text-stone-600">·</span>
                          <span
                            className={`text-[11px] font-semibold ${
                              wr.status === 'Ongoing'
                                ? 'text-rose-400'
                                : wr.status.includes('Victory')
                                ? 'text-amber-300'
                                : 'text-emerald-400'
                            }`}
                          >
                            {wr.status}
                          </span>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {realm && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setPeekEntity({ kind: 'realm', id: realm.id });
                          }}
                          className="text-[11px] text-amber-400 hover:underline flex items-center gap-1 font-medium cursor-pointer"
                        >
                          <span>{realm.name}</span>
                        </button>
                      )}
                      {onToggleSaveId && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleSaveId(ev.id);
                          }}
                          aria-label={savedSet.has(ev.id) ? 'Remove bookmark' : 'Bookmark entry'}
                          title={savedSet.has(ev.id) ? 'Saved — click to remove' : 'Bookmark story'}
                          className={`p-1 rounded transition-colors cursor-pointer ${
                            savedSet.has(ev.id)
                              ? 'text-amber-300 hover:text-amber-200'
                              : 'text-stone-600 hover:text-stone-300'
                          }`}
                        >
                          <Bookmark className={`w-3.5 h-3.5 ${savedSet.has(ev.id) ? 'fill-amber-300/30' : ''}`} />
                        </button>
                      )}
                      {canReadWar && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenWarEvent(ev);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-red-950/60 hover:bg-red-900/70 border border-red-700/50 text-[11px] font-semibold text-red-200 transition-colors cursor-pointer"
                        >
                          <BookOpen className="w-3 h-3" />
                          <span>Read Chronicle</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <h3 className="font-serif font-bold text-sm text-stone-100">{ev.title}</h3>

                  <p className={`${proseSizeClass} text-stone-300 leading-relaxed font-serif`}>
                    {ev.description}
                  </p>

                  {wr && (
                    <div className="pt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-stone-400 tabular-nums">
                      <span>
                        <strong className="text-stone-200">{wr.attackerRealmName}</strong> vs.{' '}
                        <strong className="text-stone-200">{wr.defenderRealmName}</strong>
                      </span>
                      <span>· {wr.battlesFought} {wr.battlesFought === 1 ? 'Battle' : 'Battles'}</span>
                      {wr.totalCasualties > 0 && (
                        <span>· {wr.totalCasualties.toLocaleString()} Casualties</span>
                      )}
                      <span>· {wr.chapters.length} Campaign {wr.chapters.length === 1 ? 'Dispatch' : 'Dispatches'}</span>
                    </div>
                  )}

                  {ev.meta?.courtType && !wr && (
                    <div className="pt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-stone-400 tabular-nums">
                      <span className="text-amber-300 font-medium">{ev.meta.courtType} Court</span>
                      {ev.meta.evidenceStrength && (
                        <>
                          <span className="text-stone-600">·</span>
                          <span>{ev.meta.evidenceStrength} Evidence</span>
                        </>
                      )}
                      {ev.meta.sentence && (
                        <>
                          <span className="text-stone-600">·</span>
                          <span className="text-stone-200 font-medium">{ev.meta.sentence}</span>
                        </>
                      )}
                      {ev.meta.legalityVerdict && (
                        <>
                          <span className="text-stone-600">·</span>
                          <span
                            className={
                              ev.meta.legalityVerdict === 'Lawful'
                                ? 'text-emerald-400'
                                : ev.meta.legalityVerdict === 'Tyrannical'
                                ? 'text-rose-400'
                                : 'text-amber-400'
                            }
                          >
                            {ev.meta.legalityVerdict}
                          </span>
                        </>
                      )}
                      {ev.meta.rollSummary && (
                        <>
                          <span className="text-stone-600">·</span>
                          <span className="font-mono text-[10px] text-stone-400">{ev.meta.rollSummary}</span>
                        </>
                      )}
                    </div>
                  )}

                  {(actor || ev.meta?.houseName) && !wr && (
                    <div className="text-[11px] text-stone-400 pt-1 flex items-center gap-2 flex-wrap">
                      {actor && (
                        <>
                          <span>Primary Figure:</span>
                          {onSelectCharacterById ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setPeekEntity({ kind: 'character', id: actor.id });
                              }}
                              className="font-medium text-amber-200 hover:underline cursor-pointer"
                            >
                              {formatCharacterDisplayName(actor)}
                            </button>
                          ) : (
                            <span className="font-medium text-stone-200">{formatCharacterDisplayName(actor)}</span>
                          )}
                        </>
                      )}
                      {(() => {
                        const rawHouse = actor?.houseName || ev.meta?.houseName;
                        const cleanH = sanitizeHouseName(rawHouse);
                        if (!cleanH) return null;
                        const label = actor
                          ? formatHouseDisplayName(actor.houseName, actor.isNobleHouse)
                          : `House ${cleanH}`;
                        return (
                          <>
                            {actor && <span className="text-stone-600">·</span>}
                            {onOpenHouse ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenHouse(cleanH);
                                }}
                                className="text-sky-300 hover:underline cursor-pointer font-medium"
                              >
                                {label}
                              </button>
                            ) : (
                              <span>{label}</span>
                            )}
                          </>
                        );
                      })()}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}

        {filteredHistory.length > visibleCount && (
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => setVisibleCount((n) => n + 60)}
              className="px-4 py-2 rounded-lg bg-stone-900 hover:bg-stone-800 border border-white/[0.1] text-xs font-medium text-amber-200 transition-colors cursor-pointer"
            >
              Show 60 more ({(filteredHistory.length - visibleCount).toLocaleString()} remaining)
            </button>
            <button
              type="button"
              onClick={() => setVisibleCount(filteredHistory.length)}
              className="px-3 py-2 rounded-lg bg-stone-950 hover:bg-stone-900 border border-white/[0.08] text-xs text-stone-400 hover:text-stone-200 transition-colors cursor-pointer"
            >
              Show all
            </button>
          </div>
        )}

        {/* Collapsible Archived Annals Digest (preserves pruned years' stats & highlights) */}
        {archivedDigest && (() => {
          const { archiveEntries, totals, topCrimes } = archivedDigest;

          return (
            <details className="mt-6 rounded-xl border border-white/[0.08] bg-stone-900/40 overflow-hidden group">
              <summary className="px-4 py-3 flex items-center justify-between gap-3 cursor-pointer select-none hover:bg-stone-900/70 transition-colors">
                <div className="flex items-center gap-2 min-w-0">
                  <ScrollText className="w-4 h-4 text-amber-400 shrink-0" />
                  <span className="text-xs font-semibold text-amber-100">
                    Archived Annals Digest
                  </span>
                  <span className="text-[11px] font-mono text-stone-400 tabular-nums truncate">
                    {archiveEntries.length} {archiveEntries.length === 1 ? 'year' : 'years'} · {totals.events.toLocaleString()} condensed entries
                  </span>
                </div>
                {totals.casualties > 0 && (
                  <span className="text-[11px] font-mono text-rose-300/90 tabular-nums shrink-0">
                    {totals.casualties.toLocaleString()} casualties
                  </span>
                )}
              </summary>
              <div className="px-4 pb-4 pt-2 border-t border-white/[0.06] space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center font-mono tabular-nums">
                  {[
                    ['Wars', totals.wars],
                    ['Battles', totals.battles],
                    ['Revolts', totals.rebellions],
                    ['Trials', totals.trials],
                    ['Faith', totals.religious],
                  ].map(([label, val]) => (
                    <div key={String(label)} className="rounded-lg bg-stone-950/70 border border-white/[0.06] px-2 py-1.5">
                      <div className="text-[10px] font-sans uppercase tracking-wider text-stone-500">{label}</div>
                      <div className="text-xs font-semibold text-stone-200">{Number(val).toLocaleString()}</div>
                    </div>
                  ))}
                </div>
                {topCrimes.length > 0 && (
                  <div className="text-[11px] text-stone-400 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="uppercase tracking-wider text-[10px] font-semibold text-stone-500">Top Archived Crimes:</span>
                    {topCrimes.map(([label, cnt]) => (
                      <span key={label} className="tabular-nums">
                        {label} <span className="text-stone-200 font-mono">({cnt})</span>
                      </span>
                    ))}
                  </div>
                )}
                <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                  {archiveEntries.slice(0, 20).map(({ year, bucket }) => {
                    const hl = bucket.highlights || [];
                    return (
                      <div key={year} className="rounded-lg bg-stone-950/60 border border-white/[0.06] p-2.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-mono font-bold text-amber-400 tabular-nums">Year {year} AC</span>
                          <span className="font-mono text-stone-500 tabular-nums">
                            {(bucket.totalEvents ?? 0) > 0 ? `${bucket.totalEvents} archived` : `${bucket.wars + bucket.battles + bucket.trials + bucket.diplomacy} records`}
                            {bucket.casualties ? ` · ${bucket.casualties.toLocaleString()} slain` : ''}
                          </span>
                        </div>
                        {hl.length > 0 && (
                          <ul className="space-y-1 text-[11px] text-stone-300">
                            {hl.map((h) => (
                              <li key={h.id} className="leading-snug">
                                <span className="text-stone-100 font-medium">{h.title}</span>
                                <span className="text-stone-500"> · {h.category}</span>
                                {h.summary && <span className="block text-stone-400 font-serif">{h.summary}</span>}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </details>
          );
        })()}
        </div>
      </div>

      {/* Floating Entity Peek Card (keeps reading scroll intact) */}
      {peekEntity && (() => {
        const realm = peekEntity.kind === 'realm' ? world.realms.find((r) => r.id === peekEntity.id) : undefined;
        const char = peekEntity.kind === 'character' ? charById.get(peekEntity.id) : undefined;
        if (!realm && !char) return null;
        const charRealm = char ? world.realms.find((r) => r.id === char.realmId) : undefined;

        return (
          <div
            role="dialog"
            aria-label="Entity Peek Card"
            className="fixed bottom-16 right-4 z-[65] w-80 max-w-[calc(100vw-32px)] rounded-xl border border-white/[0.12] bg-stone-950/98 backdrop-blur-xl shadow-2xl p-4 text-xs"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                {realm && (
                  <HeraldryShield
                    coatOfArms={realm.heraldry}
                    seed={`${realm.id}_${realm.name}`}
                    size={28}
                  />
                )}
                <div className="min-w-0">
                  <p className="font-cinzel text-sm font-semibold text-amber-100 truncate">
                    {realm ? realm.name : formatCharacterDisplayName(char!)}
                  </p>
                  <p className="text-[11px] text-stone-400 truncate">
                    {realm
                      ? `${realm.government} · ${realm.culture}`
                      : `${char!.isAlive === false ? 'Deceased' : `Age ${char!.age}`} · ${charRealm?.name || 'Wanderer'}`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPeekEntity(null)}
                aria-label="Close preview"
                className="p-0.5 text-stone-500 hover:text-stone-200 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {realm && (
              <div className="mt-3 grid grid-cols-2 gap-2 pt-2.5 border-t border-white/[0.08] font-mono text-[11px] tabular-nums">
                <div>
                  <span className="text-stone-500 block font-sans">Treasury</span>
                  <span className="text-amber-200">{Math.round(realm.treasury || 0).toLocaleString()}g</span>
                </div>
                <div>
                  <span className="text-stone-500 block font-sans">Religion</span>
                  <span className="text-stone-200 font-sans truncate block">{realm.religion}</span>
                </div>
              </div>
            )}

            {char && (
              <div className="mt-3 grid grid-cols-2 gap-2 pt-2.5 border-t border-white/[0.08] font-mono text-[11px] tabular-nums">
                <div>
                  <span className="text-stone-500 block font-sans">Prestige</span>
                  <span className="text-amber-200">{Math.round(char.prestige || 0).toLocaleString()}</span>
                </div>
                <div>
                  <span className="text-stone-500 block font-sans">Status</span>
                  <span className="text-stone-200 font-sans">
                    {char.isAlive === false ? `Died ${char.deathYear ?? ''}` : 'Living'}
                  </span>
                </div>
              </div>
            )}

            <div className="mt-3 pt-2.5 border-t border-white/[0.08] flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (realm) onSelectRealmById(realm.id);
                  else if (char && onSelectCharacterById) onSelectCharacterById(char.id);
                  setPeekEntity(null);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-stone-950 font-semibold text-[11px] cursor-pointer"
              >
                <MapPin className="w-3 h-3" />
                <span>Show on Map</span>
              </button>
              {char && onOpenHouse && sanitizeHouseName(char.houseName) && (
                <button
                  type="button"
                  onClick={() => {
                    onOpenHouse(sanitizeHouseName(char.houseName)!);
                    setPeekEntity(null);
                  }}
                  className="px-2.5 py-1.5 rounded-lg border border-white/[0.1] hover:bg-white/[0.05] text-stone-200 text-[11px] cursor-pointer"
                >
                  House
                </button>
              )}
            </div>
          </div>
        );
      })()}

      {/* War Chronicle Reader Modal */}
      {openWarEvent && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          onClick={() => setOpenWarEvent(null)}
        >
          <div
            className="w-full max-w-3xl max-h-[85vh] bg-stone-950 border border-amber-700/40 rounded-xl shadow-2xl flex flex-col overflow-hidden text-stone-100"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-stone-800 bg-stone-900/90 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-[11px] uppercase tracking-wider text-amber-400 font-semibold">
                  <ScrollText className="w-3.5 h-3.5" />
                  <span>{openWarEvent.warRecord ? 'Imperial War Chronicle' : `Royal Annals · ${openWarEvent.category}`}</span>
                  {openWarEvent.warRecord && (
                    <>
                      <span className="text-stone-600">·</span>
                      <span
                        className={`px-1.5 py-0.5 text-[10px] border rounded ${statusBadgeClass(
                          openWarEvent.warRecord.status
                        )}`}
                      >
                        {openWarEvent.warRecord.status}
                      </span>
                    </>
                  )}
                </div>
                <h3 className="font-cinzel text-lg font-bold text-amber-100 mt-1">
                  {openWarEvent.warRecord?.warTitle || openWarEvent.title}
                </h3>
                <p className="text-xs text-stone-400 mt-0.5 tabular-nums">
                  {openWarEvent.warRecord
                    ? `${openWarEvent.warRecord.startYear}–${openWarEvent.warRecord.endYear ?? world.currentYear} AC · Casus Belli: ${openWarEvent.warRecord.casusBelli}`
                    : `Year ${openWarEvent.year} AC · ${openWarEvent.category}`}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {onOpenCompendiumForEntity && (() => {
                  const targetId = findBestCompendiumChapterForEvent(openWarEvent, world);
                  if (!targetId) return null;
                  return (
                    <button
                      type="button"
                      onClick={() => {
                        setOpenWarEvent(null);
                        onOpenCompendiumForEntity(targetId);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-600 text-white text-xs font-medium transition-colors cursor-pointer"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      <span>Open in Scriptorium</span>
                    </button>
                  );
                })()}
                <button
                  onClick={() => setOpenWarEvent(null)}
                  className="p-1.5 rounded-lg text-stone-400 hover:text-white hover:bg-stone-800 transition-colors cursor-pointer"
                  title="Close War Chronicle"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {openWarEvent.warRecord ? (
                <>
                  {/* Belligerents Split */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-3.5 rounded-lg bg-red-950/20 border border-red-800/40">
                      <div className="text-[10px] uppercase tracking-wider text-red-300 font-bold flex items-center gap-1.5">
                        <Swords className="w-3 h-3" />
                        Aggressor Host
                      </div>
                      <button
                        onClick={() => {
                          onSelectRealmById(openWarEvent.warRecord!.attackerRealmId);
                          setOpenWarEvent(null);
                        }}
                        className="text-sm font-bold text-amber-100 hover:underline mt-1 text-left cursor-pointer"
                      >
                        {openWarEvent.warRecord.attackerRealmName}
                      </button>
                      <div className="text-xs text-stone-400 mt-0.5">
                        Led by {openWarEvent.warRecord.attackerLeaderName}
                      </div>
                    </div>

                    <div className="p-3.5 rounded-lg bg-sky-950/20 border border-sky-800/40">
                      <div className="text-[10px] uppercase tracking-wider text-sky-300 font-bold flex items-center gap-1.5">
                        <Shield className="w-3 h-3" />
                        Defending Coalition
                      </div>
                      <button
                        onClick={() => {
                          onSelectRealmById(openWarEvent.warRecord!.defenderRealmId);
                          setOpenWarEvent(null);
                        }}
                        className="text-sm font-bold text-amber-100 hover:underline mt-1 text-left cursor-pointer"
                      >
                        {openWarEvent.warRecord.defenderRealmName}
                      </button>
                      <div className="text-xs text-stone-400 mt-0.5">
                        Led by {openWarEvent.warRecord.defenderLeaderName}
                      </div>
                    </div>
                  </div>

                  {/* Campaign Metrics */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-white/[0.07] rounded-xl bg-stone-900/70 border border-white/[0.08] tabular-nums">
                    <div className="p-3">
                      <div className="text-[11px] uppercase tracking-wider text-stone-400">Battles Fought</div>
                      <div className="text-base font-mono font-bold text-amber-200 mt-0.5">
                        {openWarEvent.warRecord.battlesFought}
                      </div>
                    </div>
                    <div className="p-3">
                      <div className="text-[11px] uppercase tracking-wider text-stone-400">Casualties</div>
                      <div className="text-base font-mono font-bold text-rose-300 mt-0.5">
                        {openWarEvent.warRecord.totalCasualties.toLocaleString()}
                      </div>
                    </div>
                    <div className="p-3">
                      <div className="text-[11px] uppercase tracking-wider text-stone-400">Duration</div>
                      <div className="text-base font-mono font-bold text-stone-100 mt-0.5">
                        {Math.max(
                          1,
                          (openWarEvent.warRecord.endYear ?? world.currentYear) - openWarEvent.warRecord.startYear + 1
                        )}{' '}
                        yr
                      </div>
                    </div>
                    <div className="p-3">
                      <div className="text-[11px] uppercase tracking-wider text-stone-400">Outcome</div>
                      <div className="text-xs font-semibold text-emerald-300 mt-1 truncate">
                        {openWarEvent.warRecord.territoryChanged || openWarEvent.warRecord.status}
                      </div>
                    </div>
                  </div>

                  {openWarEvent.warRecord.alliesInvolved && openWarEvent.warRecord.alliesInvolved.length > 0 && (
                    <div className="p-3 rounded-lg bg-stone-900/70 border border-stone-800 flex items-center gap-2 text-xs text-stone-300">
                      <Users className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span className="text-stone-400">Allied Realms Summoned:</span>
                      <span className="font-semibold text-stone-100">
                        {openWarEvent.warRecord.alliesInvolved.join(', ')}
                      </span>
                    </div>
                  )}

                  {openWarEvent.warRecord.treatySummary && (
                    <div className="p-3.5 rounded-lg bg-amber-950/20 border border-amber-700/40 text-xs text-amber-100 font-serif leading-relaxed">
                      <div className="text-[10px] font-sans uppercase tracking-wider font-bold text-amber-400 mb-1 flex items-center gap-1.5">
                        <Flag className="w-3 h-3" />
                        Treaty Terms &amp; Settlement
                      </div>
                      {openWarEvent.warRecord.treatySummary}
                    </div>
                  )}

                  {/* Chronological Campaign Chapters */}
                  <div className="space-y-3">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-stone-400">
                      Campaign Dispatches &amp; Chapters ({openWarEvent.warRecord.chapters.length})
                    </h4>
                    <div className="space-y-2.5">
                      {openWarEvent.warRecord.chapters.map((ch, idx) => (
                        <div
                          key={ch.id || `${ch.year}_${idx}`}
                          className="p-3.5 rounded-lg bg-stone-900/80 border border-stone-800 space-y-1"
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[11px] font-bold text-amber-400 tabular-nums">
                              Year {ch.year} AC
                            </span>
                            <span className="text-stone-600">·</span>
                            <span className="text-xs font-bold text-stone-100">{ch.title}</span>
                          </div>
                          <p className="text-xs text-stone-300 font-serif leading-relaxed">
                            {ch.summary}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              ) : (
                <div className="space-y-4">
                  <div className="p-4 rounded-lg bg-stone-900 border border-stone-800 font-serif text-sm text-stone-200 leading-relaxed">
                    {openWarEvent.description}
                  </div>
                  {openWarEvent.meta?.courtType && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-white/[0.07] rounded-xl bg-stone-900/70 border border-white/[0.08] tabular-nums">
                      <div className="p-3">
                        <div className="text-[11px] uppercase tracking-wider text-stone-400">Court</div>
                        <div className="text-xs font-semibold text-amber-200 mt-0.5">{openWarEvent.meta.courtType}</div>
                      </div>
                      <div className="p-3">
                        <div className="text-[11px] uppercase tracking-wider text-stone-400">Evidence</div>
                        <div className="text-xs font-semibold text-stone-100 mt-0.5">{openWarEvent.meta.evidenceStrength || 'Proven'}</div>
                      </div>
                      <div className="p-3">
                        <div className="text-[11px] uppercase tracking-wider text-stone-400">Verdict</div>
                        <div className="text-xs font-semibold text-stone-100 mt-0.5">{openWarEvent.meta.sentence || 'Recorded'}</div>
                      </div>
                      <div className="p-3">
                        <div className="text-[11px] uppercase tracking-wider text-stone-400">Legality</div>
                        <div
                          className={`text-xs font-semibold mt-0.5 ${
                            openWarEvent.meta.legalityVerdict === 'Lawful'
                              ? 'text-emerald-300'
                              : openWarEvent.meta.legalityVerdict === 'Tyrannical'
                              ? 'text-rose-300'
                              : 'text-amber-300'
                          }`}
                        >
                          {openWarEvent.meta.legalityVerdict || 'Lawful'}
                        </div>
                      </div>
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    {openWarEvent.primaryActorId && charById.get(openWarEvent.primaryActorId) && (() => {
                      const p = charById.get(openWarEvent.primaryActorId!)!;
                      const pHouse = sanitizeHouseName(p.houseName);
                      return (
                        <div className="p-3 rounded-lg bg-stone-900/70 border border-stone-800 space-y-1">
                          <div className="text-[10px] uppercase tracking-wider text-stone-400">Primary Figure</div>
                          {onSelectCharacterById ? (
                            <button
                              type="button"
                              onClick={() => {
                                onSelectCharacterById(p.id);
                                setOpenWarEvent(null);
                              }}
                              className="font-semibold text-amber-200 hover:underline mt-0.5 text-left cursor-pointer block"
                            >
                              {formatCharacterDisplayName(p)} ({p.title})
                            </button>
                          ) : (
                            <div className="font-semibold text-amber-200 mt-0.5">{formatCharacterDisplayName(p)}</div>
                          )}
                          {pHouse && onOpenHouse && (
                            <button
                              type="button"
                              onClick={() => {
                                onOpenHouse(pHouse);
                                setOpenWarEvent(null);
                              }}
                              className="text-[11px] text-sky-300 hover:underline cursor-pointer block"
                            >
                              House {pHouse} →
                            </button>
                          )}
                        </div>
                      );
                    })()}
                    {openWarEvent.secondaryActorId && charById.get(openWarEvent.secondaryActorId) && (() => {
                      const s = charById.get(openWarEvent.secondaryActorId!)!;
                      const sHouse = sanitizeHouseName(s.houseName);
                      return (
                        <div className="p-3 rounded-lg bg-stone-900/70 border border-stone-800 space-y-1">
                          <div className="text-[10px] uppercase tracking-wider text-stone-400">Counterpart</div>
                          {onSelectCharacterById ? (
                            <button
                              type="button"
                              onClick={() => {
                                onSelectCharacterById(s.id);
                                setOpenWarEvent(null);
                              }}
                              className="font-semibold text-stone-200 hover:text-amber-200 hover:underline mt-0.5 text-left cursor-pointer block"
                            >
                              {formatCharacterDisplayName(s)} ({s.title})
                            </button>
                          ) : (
                            <div className="font-semibold text-stone-200 mt-0.5">{formatCharacterDisplayName(s)}</div>
                          )}
                          {sHouse && onOpenHouse && (
                            <button
                              type="button"
                              onClick={() => {
                                onOpenHouse(sHouse);
                                setOpenWarEvent(null);
                              }}
                              className="text-[11px] text-sky-300 hover:underline cursor-pointer block"
                            >
                              House {sHouse} →
                            </button>
                          )}
                        </div>
                      );
                    })()}
                    {openWarEvent.realmId && (() => {
                      const relRealm = world.realms.find((r) => r.id === openWarEvent.realmId);
                      if (!relRealm) return null;
                      return (
                        <div className="p-3 rounded-lg bg-stone-900/70 border border-stone-800 sm:col-span-2 flex items-center justify-between gap-2">
                          <div>
                            <div className="text-[10px] uppercase tracking-wider text-stone-400">Realm Involved</div>
                            <div className="font-semibold text-stone-100 mt-0.5">{relRealm.name}</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              onSelectRealmById(relRealm.id);
                              setOpenWarEvent(null);
                            }}
                            className="px-2.5 py-1 rounded bg-amber-950/60 hover:bg-amber-900/70 border border-amber-700/50 text-amber-200 font-medium cursor-pointer"
                          >
                            Inspect Realm
                          </button>
                        </div>
                      );
                    })()}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
