import React, { useEffect, useMemo, useState } from 'react';
import { Crown, Eye, Search, Swords, X } from 'lucide-react';
import type { Character, Realm, WorldState } from '../types/world';
import { HeraldryShield } from './HeraldryShield';
import { getGovernmentProfile, getRealmSovereignRank } from '../engine/fantasyTables';
import { calculateCharacterFeudalStanding } from '../engine/feudalEngine';
import { formatCharacterDisplayName } from '../engine/personalityEngine';

type RealmFilter = 'all' | 'crowns' | 'duchies' | 'counties' | 'nonfeudal';
type RealmSort = 'population' | 'treasury' | 'counties' | 'military' | 'name';

interface AssumeLeadershipModalProps {
  isOpen: boolean;
  onClose: () => void;
  world: WorldState;
  currentPlayerRealmId: string | null | undefined;
  onAssumeRealm: (realm: Realm) => void;
  onEnterObserver: () => void;
}

function isNonFeudalPolity(realm: Realm): boolean {
  const govProfile = getGovernmentProfile(realm.government);
  return (
    govProfile.category === 'Mercantile' ||
    govProfile.category === 'Ecclesiastical' ||
    realm.governmentType === 'Merchant Republic' ||
    realm.governmentType === 'Theocracy' ||
    /\b(merchant republic|republic|city-state|free.*league|hanseatic|commune|syndic|prince-bishopric|archbishopric|bishopric|theocrac|theocratic|monastic|abbey|holy order|commandery)\b/i.test(
      `${realm.government || ''} ${realm.name || ''}`
    )
  );
}

export const AssumeLeadershipModal: React.FC<AssumeLeadershipModalProps> = ({
  isOpen,
  onClose,
  world,
  currentPlayerRealmId,
  onAssumeRealm,
  onEnterObserver,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<RealmFilter>('all');
  const [sortBy, setSortBy] = useState<RealmSort>('population');

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const enrichedRealms = useMemo(() => {
    if (!isOpen) return [];
    const charById = new Map<string, Character>();
    for (const c of world.characters || []) charById.set(c.id, c);

    const popByRealm = new Map<string, number>();
    for (const b of world.burgs || []) {
      if (!b.stateId) continue;
      popByRealm.set(b.stateId, (popByRealm.get(b.stateId) || 0) + (b.population || 0));
    }

    const countyCountByRealm = new Map<string, number>();
    for (const ct of world.counties || []) {
      if (!ct.realmId) continue;
      countyCountByRealm.set(ct.realmId, (countyCountByRealm.get(ct.realmId) || 0) + 1);
    }

    const warCountByRealm = new Map<string, number>();
    for (const war of world.activeWars || []) {
      if (war.attackerRealmId) {
        warCountByRealm.set(war.attackerRealmId, (warCountByRealm.get(war.attackerRealmId) || 0) + 1);
      }
      if (war.defenderRealmId) {
        warCountByRealm.set(war.defenderRealmId, (warCountByRealm.get(war.defenderRealmId) || 0) + 1);
      }
    }

    return (world.realms || []).map((realm) => {
      const ruler = realm.rulerId ? charById.get(realm.rulerId) : undefined;
      const aliveRuler = ruler && ruler.isAlive !== false ? ruler : undefined;
      const rank = getRealmSovereignRank(realm, aliveRuler?.gender);
      const nonFeudal = isNonFeudalPolity(realm);
      const population = popByRealm.get(realm.id) || 0;
      const counties = countyCountByRealm.get(realm.id) || 0;
      const activeWars = warCountByRealm.get(realm.id) || 0;
      const treasury = Math.round(realm.treasury ?? aliveRuler?.treasury ?? 0);
      let levies = 0;
      if (aliveRuler) {
        try {
          levies = Math.round(calculateCharacterFeudalStanding(aliveRuler, world).totalLevies || 0);
        } catch {
          levies = Math.round(aliveRuler.menAtArms || 0);
        }
      }
      const isCrown = rank.titleTier === 'Emperor' || rank.titleTier === 'King';
      const isDuke = rank.titleTier === 'Duke';
      const isCount =
        rank.titleTier === 'Count' || rank.titleTier === 'Baron' || rank.titleTier === 'Mayor';

      const difficultyNote =
        activeWars > 0
          ? `${activeWars} active war${activeWars === 1 ? '' : 's'}`
          : counties >= 12
          ? 'Major power'
          : counties >= 5
          ? 'Regional power'
          : 'Minor realm';

      return {
        realm,
        ruler: aliveRuler,
        rulerName: aliveRuler ? formatCharacterDisplayName(aliveRuler) : 'Interregnum Council',
        rankTitle: rank.rankTitle,
        titleTier: rank.titleTier,
        nonFeudal,
        population,
        counties,
        treasury,
        levies,
        activeWars,
        isCrown,
        isDuke,
        isCount,
        difficultyNote,
      };
    });
  }, [isOpen, world]);

  const filteredRealms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = enrichedRealms.filter((item) => {
      if (filter === 'crowns' && !item.isCrown) return false;
      if (filter === 'duchies' && !item.isDuke) return false;
      if (filter === 'counties' && !item.isCount) return false;
      if (filter === 'nonfeudal' && !item.nonFeudal) return false;
      if (!q) return true;
      return (
        item.realm.name.toLowerCase().includes(q) ||
        item.rulerName.toLowerCase().includes(q) ||
        (item.realm.culture || '').toLowerCase().includes(q) ||
        (item.realm.religion || '').toLowerCase().includes(q) ||
        (item.realm.government || '').toLowerCase().includes(q)
      );
    });

    list.sort((a, b) => {
      if (sortBy === 'treasury') return b.treasury - a.treasury;
      if (sortBy === 'counties') return b.counties - a.counties;
      if (sortBy === 'military') return b.levies - a.levies;
      if (sortBy === 'name') return a.realm.name.localeCompare(b.realm.name);
      return b.population - a.population;
    });
    return list;
  }, [enrichedRealms, filter, searchQuery, sortBy]);

  if (!isOpen) return null;

  const filterOptions: Array<{ id: RealmFilter; label: string }> = [
    { id: 'all', label: 'All Realms' },
    { id: 'crowns', label: 'Empires & Kingdoms' },
    { id: 'duchies', label: 'Duchies' },
    { id: 'counties', label: 'Earldoms & Counties' },
    { id: 'nonfeudal', label: 'Republics & Clergy' },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="assume-leadership-title"
      className="fixed inset-0 z-[75] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl max-h-[88vh] flex flex-col bg-stone-950 border border-stone-800 rounded-xl shadow-2xl text-stone-100 overflow-hidden">
        {/* Header */}
        <div className="px-6 py-5 border-b border-stone-800 flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2
              id="assume-leadership-title"
              className="font-cinzel text-xl sm:text-2xl font-semibold text-amber-100 tracking-tight"
            >
              Assume Leadership of a Realm
            </h2>
            <p className="mt-1 text-xs text-stone-400">
              Select a sovereign to rule directly, steer council decisions, manage wars, and carry on the dynasty.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close realm selector"
            className="p-2 rounded-lg text-stone-400 hover:text-stone-100 hover:bg-stone-900 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search, Filter Tabs, Sort */}
        <div className="px-6 py-4 border-b border-stone-800/80 space-y-3 shrink-0 bg-stone-950">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="relative flex-1 min-w-0">
              <Search className="w-3.5 h-3.5 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by realm, ruler, culture, or faith..."
                className="w-full pl-9 pr-3 py-2 bg-stone-900 border border-stone-800 rounded-lg text-xs text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-500/60"
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-stone-400 shrink-0">
              <span>Sort</span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as RealmSort)}
                className="px-2.5 py-2 bg-stone-900 border border-stone-800 rounded-lg text-xs text-stone-200 focus:outline-none focus:border-amber-500/60 cursor-pointer"
              >
                <option value="population">Population</option>
                <option value="treasury">Treasury</option>
                <option value="counties">Territories</option>
                <option value="military">Military</option>
                <option value="name">Name</option>
              </select>
            </label>
          </div>

          <div className="flex items-center gap-1 p-1 bg-stone-900/90 border border-stone-800/80 rounded-lg overflow-x-auto no-scrollbar">
            {filterOptions.map((opt) => {
              const active = filter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFilter(opt.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-amber-600/25 text-amber-200'
                      : 'text-stone-400 hover:text-stone-200 hover:bg-stone-800/70'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Realm List */}
        <div className="flex-1 overflow-y-auto divide-y divide-stone-800/80">
          {filteredRealms.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-stone-400">
              No realms match your current search or filter.
            </div>
          ) : (
            filteredRealms.map((item) => {
              const isCurrent = item.realm.id === currentPlayerRealmId;
              return (
                <div
                  key={item.realm.id}
                  className={`px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors ${
                    isCurrent ? 'bg-amber-950/20' : 'hover:bg-stone-900/60'
                  }`}
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div className="shrink-0 mt-0.5">
                      <HeraldryShield
                        coatOfArms={item.realm.heraldry}
                        seed={`${item.realm.id}_${item.realm.name}`}
                        size={40}
                      />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <h3 className="font-cinzel text-sm sm:text-base font-semibold text-stone-100 truncate">
                          {item.realm.name}
                        </h3>
                        <span className="text-[11px] text-amber-300/90">
                          {item.realm.government || item.rankTitle}
                        </span>
                        {isCurrent && (
                          <span className="text-[11px] font-medium text-emerald-400">
                            · Currently ruling
                          </span>
                        )}
                      </div>

                      <div className="text-xs text-stone-300 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="truncate">
                          {item.ruler
                            ? `${item.rankTitle} ${item.rulerName}, age ${item.ruler.age}`
                            : item.rulerName}
                        </span>
                        <span aria-hidden="true" className="text-stone-600">·</span>
                        <span className="text-stone-400">{item.realm.culture || 'Unknown culture'}</span>
                        <span aria-hidden="true" className="text-stone-600">·</span>
                        <span className="text-stone-400">{item.realm.religion || 'Unknown faith'}</span>
                      </div>

                      <div className="text-[11px] font-mono tabular-nums text-stone-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span>{item.population.toLocaleString()} pop</span>
                        <span aria-hidden="true" className="text-stone-700">·</span>
                        <span>{item.counties} {item.counties === 1 ? 'county' : 'counties'}</span>
                        <span aria-hidden="true" className="text-stone-700">·</span>
                        <span className={item.treasury < 0 ? 'text-rose-400' : 'text-amber-300/90'}>
                          {item.treasury.toLocaleString()}g
                        </span>
                        <span aria-hidden="true" className="text-stone-700">·</span>
                        <span>{item.levies.toLocaleString()} levies</span>
                        <span aria-hidden="true" className="text-stone-700">·</span>
                        <span
                          className={
                            item.activeWars > 0 ? 'text-rose-300 font-sans inline-flex items-center gap-1' : 'text-stone-500 font-sans'
                          }
                        >
                          {item.activeWars > 0 && <Swords className="w-3 h-3 shrink-0" />}
                          {item.difficultyNote}
                        </span>
                        {item.nonFeudal && (
                          <>
                            <span aria-hidden="true" className="text-stone-700">·</span>
                            <span className="font-sans text-stone-500">Non-feudal polity</span>
                          </>
                        )}
                        {!item.nonFeudal && item.realm.elevationPetition && (
                          <>
                            <span aria-hidden="true" className="text-stone-700">·</span>
                            <span className="font-sans text-amber-300">
                              Petitioning {item.realm.elevationPetition.targetTier}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      onAssumeRealm(item.realm);
                      onClose();
                    }}
                    className={`px-4 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      isCurrent
                        ? 'bg-stone-800 hover:bg-stone-700 text-amber-200 border border-stone-700'
                        : 'bg-amber-600 hover:bg-amber-500 text-stone-950 font-semibold'
                    }`}
                  >
                    <Crown className="w-3.5 h-3.5 shrink-0" />
                    <span>{isCurrent ? 'Resume' : 'Assume Leadership'}</span>
                  </button>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-stone-800 bg-stone-950 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <p className="text-xs text-stone-500 tabular-nums">
            Showing {filteredRealms.length} of {(world.realms || []).length} realms
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onEnterObserver();
                onClose();
              }}
              className="px-3.5 py-2 rounded-lg border border-stone-800 bg-stone-900 hover:bg-stone-800 text-xs font-medium text-stone-300 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5 shrink-0" />
              <span>Observer Mode</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg text-xs font-medium text-stone-400 hover:text-stone-200 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
