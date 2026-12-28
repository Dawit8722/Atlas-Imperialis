import React from 'react';
import {
  Eye,
  Crosshair,
  Coins,
  Swords,
  History,
  Shield,
  AlertTriangle,
} from 'lucide-react';
import { WorldState, Realm, Burg, Army } from '../../types/world';
import { SIEGE_GARRISON_MIN_RATIO } from '../../engine/warfareEngine';
import { getArmyTroopCount } from './eventInbox';
import { RichTooltip } from './RichTooltip';

interface MapQuickActionBarProps {
  world: WorldState;
  selectedRealm?: Realm | null;
  selectedBurg?: Burg | null;
  selectedArmy?: Army | null;
  selectionFocus: 'realm' | 'duchy' | 'county' | 'burg' | 'character' | 'army';
  onInspect: () => void;
  onZoomToSelection: () => void;
  onOpenBudget: () => void;
  onOpenWars: () => void;
  onOpenChronicles: () => void;
}

export const MapQuickActionBar: React.FC<MapQuickActionBarProps> = ({
  world,
  selectedRealm,
  selectedBurg,
  selectedArmy,
  selectionFocus,
  onInspect,
  onZoomToSelection,
  onOpenBudget,
  onOpenWars,
  onOpenChronicles,
}) => {
  const showArmy = selectionFocus === 'army' && Boolean(selectedArmy);
  const showBurg = selectionFocus === 'burg' && Boolean(selectedBurg);
  const showRealm = Boolean(selectedRealm) && !showArmy && !showBurg;

  if (!showArmy && !showBurg && !showRealm) return null;

  const title = showArmy
    ? selectedArmy?.name || 'Field Army'
    : showBurg
    ? selectedBurg?.name || 'Settlement'
    : selectedRealm?.name || 'Realm';

  const subtitle = showArmy
    ? `${getArmyTroopCount(selectedArmy).toLocaleString()} troops`
    : showBurg
    ? `${(selectedBurg?.garrisonCount || 0).toLocaleString()} garrison`
    : selectedRealm?.government || 'Realm';

  // Live siege ratio cue for selected burg or army
  const activeSiege = (world.activeSieges || []).find(
    (s) =>
      (showBurg && selectedBurg && (s.holdingId === selectedBurg.id || s.holdingId === `holding_${selectedBurg.id}`)) ||
      (showArmy && selectedArmy && s.besiegerArmyId === selectedArmy.id)
  );
  const besiegerArmy = activeSiege
    ? (world.armies || []).find((a) => a.id === activeSiege.besiegerArmyId)
    : selectedArmy;
  const besiegerCount = getArmyTroopCount(besiegerArmy);
  const garrisonCount = Math.max(1, activeSiege?.garrisonCount ?? selectedBurg?.garrisonCount ?? 1);
  const requiredCount = Math.ceil(garrisonCount * SIEGE_GARRISON_MIN_RATIO);
  const ratio = activeSiege ? besiegerCount / garrisonCount : 0;
  const strain = Math.max(0, Math.min(1, besiegerArmy?.logisticsStrain || 0));

  return (
    <div
      role="toolbar"
      aria-label="Selection quick actions"
      className="flex items-center gap-2 max-w-[calc(100vw-24px)] overflow-x-auto no-scrollbar rounded-xl border border-white/[0.1] bg-stone-950/92 backdrop-blur-xl shadow-2xl px-3 py-1.5 text-xs"
    >
      <div className="flex items-center gap-2 min-w-0 pr-2 border-r border-white/[0.08]">
        <span className="font-cinzel font-semibold text-amber-100 truncate max-w-[150px]">
          {title}
        </span>
        <span className="text-[11px] font-mono tabular-nums text-stone-400 whitespace-nowrap">
          {subtitle}
        </span>
      </div>

      {activeSiege && (
        <RichTooltip
          placement="top"
          content={{
            label: ratio >= SIEGE_GARRISON_MIN_RATIO ? 'Siege Threshold Met' : 'Siege Understrength',
            value: `${ratio.toFixed(1)}× / ${SIEGE_GARRISON_MIN_RATIO}×`,
            summary:
              ratio >= SIEGE_GARRISON_MIN_RATIO
                ? `Besieging force meets the ${SIEGE_GARRISON_MIN_RATIO}× garrison requirement to maintain siege.`
                : `Armies need at least ${SIEGE_GARRISON_MIN_RATIO}× the garrison (${requiredCount.toLocaleString()} troops) to sustain a siege.`,
            breakdown: [
              { label: 'Besiegers', value: besiegerCount.toLocaleString() },
              { label: 'Garrison', value: garrisonCount.toLocaleString() },
              { label: 'Minimum Required', value: requiredCount.toLocaleString(), tone: ratio >= SIEGE_GARRISON_MIN_RATIO ? 'positive' : 'warning' },
            ],
          }}
        >
          <span
            className={`inline-flex items-center gap-1 text-[11px] font-mono tabular-nums whitespace-nowrap px-1.5 py-0.5 rounded ${
              ratio >= SIEGE_GARRISON_MIN_RATIO
                ? 'text-emerald-300 bg-emerald-500/10'
                : 'text-amber-300 bg-amber-500/10'
            }`}
          >
            <Shield className="w-3 h-3 shrink-0" />
            {ratio.toFixed(1)}× siege
          </span>
        </RichTooltip>
      )}

      {strain >= 0.08 && (
        <RichTooltip
          placement="top"
          content={{
            label: 'Campaign Supply Strain',
            value: `${Math.round(strain * 100)}%`,
            summary:
              'Wars lasting beyond 7 months strain invading supply lines, slowing sieges, raising army upkeep, and inflicting attrition.',
            breakdown: [
              { label: 'Strain Level', value: `${Math.round(strain * 100)}%`, tone: strain >= 0.35 ? 'negative' : 'warning' },
              { label: 'Siege Penalty', value: `-${Math.round(strain * 40)}%`, tone: 'negative' },
            ],
          }}
        >
          <span className="inline-flex items-center gap-1 text-[11px] font-mono tabular-nums whitespace-nowrap px-1.5 py-0.5 rounded text-rose-300 bg-rose-500/10">
            <AlertTriangle className="w-3 h-3 shrink-0" />
            {Math.round(strain * 100)}% strain
          </span>
        </RichTooltip>
      )}

      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={onInspect}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-stone-200 hover:bg-white/[0.06] cursor-pointer whitespace-nowrap"
        >
          <Eye className="w-3.5 h-3.5 text-amber-400" />
          <span>Inspect</span>
        </button>
        <button
          type="button"
          onClick={onZoomToSelection}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-stone-300 hover:bg-white/[0.06] cursor-pointer whitespace-nowrap"
        >
          <Crosshair className="w-3.5 h-3.5 text-stone-400" />
          <span>Center</span>
        </button>
        {selectedRealm && world.appMode !== 'builder' && (
          <button
            type="button"
            onClick={onOpenBudget}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-stone-300 hover:bg-white/[0.06] cursor-pointer whitespace-nowrap"
          >
            <Coins className="w-3.5 h-3.5 text-amber-400" />
            <span>Budget</span>
          </button>
        )}
        <button
          type="button"
          onClick={onOpenWars}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-stone-300 hover:bg-white/[0.06] cursor-pointer whitespace-nowrap"
        >
          <Swords className="w-3.5 h-3.5 text-rose-400" />
          <span>Wars</span>
        </button>
        <button
          type="button"
          onClick={onOpenChronicles}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-stone-300 hover:bg-white/[0.06] cursor-pointer whitespace-nowrap"
        >
          <History className="w-3.5 h-3.5 text-stone-400" />
          <span>History</span>
        </button>
      </div>
    </div>
  );
};
