import React, { useState, useMemo } from 'react';
import {
  X,
  Inbox,
  CheckCheck,
  MapPin,
  ArrowUpRight,
  Trash2,
  Pin,
  PinOff,
  AlertTriangle,
  Swords,
  Shield,
  Crown,
  ScrollText,
} from 'lucide-react';
import { WorldState } from '../../types/world';
import {
  InboxItem,
  InboxPriority,
  computeSiegeReadiness,
  resolveBurgForHoldingId,
  getArmyTroopCount,
} from './eventInbox';
import { SIEGE_GARRISON_MIN_RATIO } from '../../engine/warfareEngine';
import { RichTooltip } from './RichTooltip';

interface InboxDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  items: InboxItem[];
  onFocusItem: (item: InboxItem) => void;
  onActionItem: (item: InboxItem) => void;
  onDismissItem: (id: string) => void;
  onClearDigest: () => void;
  onMarkAllRead: () => void;
  isOutlinerPinned: boolean;
  onToggleOutlinerPin: () => void;
}

const PRIORITY_LABEL: Record<InboxPriority, { text: string; tone: string }> = {
  urgent: { text: 'Urgent', tone: 'text-rose-300' },
  notable: { text: 'Notable', tone: 'text-amber-300' },
  digest: { text: 'Digest', tone: 'text-stone-400' },
};

export const InboxDrawer: React.FC<InboxDrawerProps> = ({
  isOpen,
  onClose,
  items,
  onFocusItem,
  onActionItem,
  onDismissItem,
  onClearDigest,
  onMarkAllRead,
  isOutlinerPinned,
  onToggleOutlinerPin,
}) => {
  const [filter, setFilter] = useState<'all' | InboxPriority>('all');

  const counts = useMemo(() => {
    const c = { all: items.length, urgent: 0, notable: 0, digest: 0 };
    for (const item of items) c[item.priority]++;
    return c;
  }, [items]);

  const visible = useMemo(
    () => (filter === 'all' ? items : items.filter((i) => i.priority === filter)),
    [items, filter]
  );

  if (!isOpen) return null;

  return (
    <aside
      aria-label="Event Inbox"
      className="fixed inset-y-0 right-0 z-[75] w-full sm:w-[400px] border-l border-white/[0.1] bg-stone-950/98 backdrop-blur-xl shadow-2xl flex flex-col"
    >
      <div className="px-4 py-3.5 border-b border-white/[0.08] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Inbox className="w-4 h-4 text-amber-400 shrink-0" />
          <h2 className="font-cinzel text-sm font-semibold text-amber-100 truncate">
            Event Inbox
          </h2>
          <span className="font-mono text-xs tabular-nums text-stone-400">
            · {counts.all}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onToggleOutlinerPin}
            title={isOutlinerPinned ? 'Unpin Outliner from Map' : 'Pin Outliner to Map'}
            className={`p-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
              isOutlinerPinned
                ? 'bg-amber-600/20 text-amber-200'
                : 'text-stone-400 hover:text-stone-200 hover:bg-white/[0.05]'
            }`}
          >
            {isOutlinerPinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={onMarkAllRead}
            title="Mark all as read"
            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-200 hover:bg-white/[0.05] cursor-pointer"
          >
            <CheckCheck className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close inbox"
            className="p-1.5 rounded-lg text-stone-400 hover:text-white hover:bg-white/[0.05] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Filter Segmented Bar */}
      <div className="px-4 py-2.5 border-b border-white/[0.06] flex items-center justify-between gap-2">
        <div className="flex items-center gap-1 bg-stone-900/90 p-0.5 rounded-lg">
          {(['all', 'urgent', 'notable', 'digest'] as const).map((key) => {
            const active = filter === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
                  active
                    ? 'bg-stone-800 text-amber-200'
                    : 'text-stone-400 hover:text-stone-200'
                }`}
              >
                {key.charAt(0).toUpperCase() + key.slice(1)} {counts[key] > 0 ? `(${counts[key]})` : ''}
              </button>
            );
          })}
        </div>
        {counts.digest > 0 && (
          <button
            type="button"
            onClick={onClearDigest}
            className="text-[11px] text-stone-400 hover:text-stone-200 whitespace-nowrap cursor-pointer"
          >
            Clear digest
          </button>
        )}
      </div>

      {/* Item List */}
      <div className="flex-1 overflow-y-auto divide-y divide-white/[0.06]">
        {visible.length === 0 ? (
          <div className="px-6 py-16 text-center space-y-2">
            <ScrollText className="w-7 h-7 text-stone-600 mx-auto" />
            <p className="text-sm font-medium text-stone-300">All caught up</p>
            <p className="text-xs text-stone-500 leading-relaxed max-w-[240px] mx-auto">
              New wars, sieges, supply warnings, and court decisions will appear here automatically.
            </p>
          </div>
        ) : (
          visible.map((item) => {
            const pMeta = PRIORITY_LABEL[item.priority];
            return (
              <div
                key={item.id}
                className={`px-4 py-3.5 transition-colors hover:bg-white/[0.025] ${
                  !item.read ? 'bg-amber-500/[0.03]' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-1.5 min-w-0 truncate">
                    <span className={`font-semibold ${pMeta.tone}`}>{pMeta.text}</span>
                    <span className="text-stone-600" aria-hidden="true">·</span>
                    <span className="text-stone-400 truncate">{item.meta}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDismissItem(item.id)}
                    aria-label="Dismiss notice"
                    className="p-0.5 text-stone-600 hover:text-stone-300 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>

                <h3 className="mt-1 text-xs font-semibold text-stone-100 leading-snug">
                  {item.title}
                </h3>
                <p className="mt-1 text-[11px] text-stone-400 leading-relaxed line-clamp-3">
                  {item.summary}
                </p>

                <div className="mt-2.5 flex items-center gap-2">
                  {item.actionLabel && (
                    <button
                      type="button"
                      onClick={() => onActionItem(item)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-stone-900 hover:bg-stone-800 border border-white/[0.1] text-[11px] font-medium text-amber-200 transition-colors cursor-pointer"
                    >
                      <span>{item.actionLabel}</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                  )}
                  {item.target && (
                    <button
                      type="button"
                      onClick={() => onFocusItem(item)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] text-stone-400 hover:text-stone-200 hover:bg-white/[0.04] transition-colors cursor-pointer"
                    >
                      <MapPin className="w-3 h-3" />
                      <span>Show on Map</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
};

interface WorldOutlinerProps {
  world: WorldState;
  isObserver: boolean;
  onUnpin: () => void;
  onFocusBurgId: (burgId: string) => void;
  onFocusArmyId: (armyId: string) => void;
  onFocusRealmId: (realmId: string) => void;
  onOpenCourtEvent: () => void;
}

export const WorldOutliner: React.FC<WorldOutlinerProps> = ({
  world,
  isObserver,
  onUnpin,
  onFocusBurgId,
  onFocusArmyId,
  onFocusRealmId,
  onOpenCourtEvent,
}) => {
  const playerRealmId = !isObserver && world.appMode === 'game' ? world.playerRealmId : null;
  const pendingCount = playerRealmId
    ? (world.pendingWorldEvents || []).filter((e) => e.realmId === playerRealmId).length
    : 0;
  const wars = useMemo(
    () =>
      (world.activeWars || []).filter(
        (w) => !playerRealmId || w.attackerRealmId === playerRealmId || w.defenderRealmId === playerRealmId
      ),
    [world.activeWars, playerRealmId]
  );
  const sieges = useMemo(() => computeSiegeReadiness(world), [world]);
  const strainedArmies = useMemo(
    () =>
      (world.armies || []).filter(
        (a) => (a.logisticsStrain || 0) >= 0.08 && (!playerRealmId || a.realmId === playerRealmId)
      ),
    [world.armies, playerRealmId]
  );

  const realmById = useMemo(
    () => new Map((world.realms || []).map((r) => [r.id, r])),
    [world.realms]
  );

  return (
    <aside
      aria-label="Campaign Outliner"
      className="hidden md:flex flex-col w-60 max-h-[calc(100vh-12rem)] rounded-xl border border-white/[0.1] bg-stone-950/92 backdrop-blur-xl shadow-2xl overflow-hidden text-xs"
    >
      <div className="px-3 py-2 border-b border-white/[0.08] flex items-center justify-between">
        <span className="font-cinzel text-[11px] font-semibold text-amber-200 tracking-wide">
          Outliner
        </span>
        <button
          type="button"
          onClick={onUnpin}
          title="Unpin Outliner (O)"
          className="p-0.5 text-stone-500 hover:text-stone-200 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="overflow-y-auto divide-y divide-white/[0.06] text-[11px]">
        {pendingCount > 0 && (
          <button
            type="button"
            onClick={onOpenCourtEvent}
            className="w-full px-3 py-2 flex items-center justify-between gap-2 hover:bg-white/[0.04] text-left cursor-pointer"
          >
            <span className="inline-flex items-center gap-1.5 text-amber-200 font-medium">
              <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              Court Decisions
            </span>
            <span className="font-mono tabular-nums text-amber-300">{pendingCount}</span>
          </button>
        )}

        <div className="px-3 py-2 space-y-1.5">
          <div className="flex items-center justify-between text-stone-400 font-medium">
            <span className="inline-flex items-center gap-1.5">
              <Swords className="w-3 h-3 text-rose-400" /> Active Wars
            </span>
            <span className="font-mono tabular-nums">{wars.length}</span>
          </div>
          {wars.length === 0 ? (
            <p className="text-stone-500 text-[11px]">No ongoing wars.</p>
          ) : (
            wars.slice(0, 4).map((w) => {
              const atk = realmById.get(w.attackerRealmId);
              const def = realmById.get(w.defenderRealmId);
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => atk && onFocusRealmId(atk.id)}
                  className="w-full text-left py-0.5 text-stone-200 hover:text-amber-200 truncate cursor-pointer"
                >
                  {atk?.name || 'Attacker'} vs {def?.name || 'Defender'}
                </button>
              );
            })
          )}
        </div>

        <div className="px-3 py-2 space-y-1.5">
          <div className="flex items-center justify-between text-stone-400 font-medium">
            <span className="inline-flex items-center gap-1.5">
              <Shield className="w-3 h-3 text-amber-400" /> Active Sieges
            </span>
            <span className="font-mono tabular-nums">{sieges.length}</span>
          </div>
          {sieges.length === 0 ? (
            <p className="text-stone-500 text-[11px]">No active sieges.</p>
          ) : (
            sieges.slice(0, 5).map((s) => {
              const burg = resolveBurgForHoldingId(world, s.holdingId);
              return (
                <RichTooltip
                  key={s.siegeId}
                  placement="bottom"
                  align="end"
                  className="w-full"
                  content={{
                    label: s.holdingName,
                    value: `${s.ratio.toFixed(1)}× ratio`,
                    summary: s.isReady
                      ? `Meets the ${SIEGE_GARRISON_MIN_RATIO}× besieger-to-garrison threshold.`
                      : `Below ${SIEGE_GARRISON_MIN_RATIO}× threshold — reinforce to hold siege.`,
                    breakdown: [
                      { label: 'Besiegers', value: s.besiegerCount.toLocaleString() },
                      { label: 'Garrison', value: s.garrisonCount.toLocaleString() },
                      { label: 'Needed', value: s.requiredCount.toLocaleString(), tone: s.isReady ? 'positive' : 'warning' },
                      { label: 'Supply Strain', value: `${Math.round(s.logisticsStrain * 100)}%`, tone: s.logisticsStrain > 0.15 ? 'negative' : 'neutral' },
                    ],
                  }}
                >
                  <button
                    type="button"
                    onClick={() => burg && onFocusBurgId(burg.id)}
                    className="w-full flex items-center justify-between gap-2 py-0.5 text-left hover:text-amber-200 cursor-pointer"
                  >
                    <span className="truncate text-stone-200">{s.holdingName}</span>
                    <span
                      className={`font-mono tabular-nums shrink-0 ${
                        s.isReady ? 'text-emerald-400' : 'text-amber-300'
                      }`}
                    >
                      {s.ratio.toFixed(1)}×
                    </span>
                  </button>
                </RichTooltip>
              );
            })
          )}
        </div>

        {strainedArmies.length > 0 && (
          <div className="px-3 py-2 space-y-1.5">
            <div className="flex items-center justify-between text-stone-400 font-medium">
              <span className="inline-flex items-center gap-1.5">
                <AlertTriangle className="w-3 h-3 text-rose-400" /> Supply Strain
              </span>
              <span className="font-mono tabular-nums">{strainedArmies.length}</span>
            </div>
            {strainedArmies.slice(0, 4).map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => onFocusArmyId(a.id)}
                className="w-full flex items-center justify-between gap-2 py-0.5 text-left hover:text-amber-200 cursor-pointer"
              >
                <span className="truncate text-stone-300">
                  {a.name || 'Field Army'} ({getArmyTroopCount(a).toLocaleString()})
                </span>
                <span className="font-mono tabular-nums text-rose-300 shrink-0">
                  {Math.round((a.logisticsStrain || 0) * 100)}%
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
};
