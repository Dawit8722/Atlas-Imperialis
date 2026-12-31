import React, { useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Gavel, History, RotateCcw, Scale, ShieldAlert } from 'lucide-react';
import type { Character, Realm, WorldState } from '../types/world';
import {
  evaluateCharacterAffordances,
  evaluateRealmAffordances,
  type EvaluatedAffordance,
} from '../engine/control/playerAffordanceRegistry';
import {
  executeCommand,
  undoCommandBatch,
  type CommandBatchRecord,
} from '../engine/control/commandBus';
import { evaluateInnerChamber } from '../engine/control/innerChamber';
import {
  AI_PROFILE_PRESETS,
  CONTROL_PROFILE_PRESETS,
  type AiProfileId,
  type ControlProfileId,
} from '../engine/control/simTuning';

interface ActionsRailProps {
  world: WorldState;
  realm: Realm;
  selectedCharacter?: Character | null;
  onUpdateWorld: (nextWorld: WorldState) => void;
  onNotify?: (message: string) => void;
}

type DomainFilter = 'all' | 'fiscal' | 'court' | 'justice' | 'war' | 'diplomacy' | 'bench' | 'chamber';

interface IssuedLogEntry {
  id: string;
  label: string;
  summary: string;
  year: number;
  month: number;
}

export const ActionsRail: React.FC<ActionsRailProps> = ({
  world,
  realm,
  selectedCharacter,
  onUpdateWorld,
  onNotify,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [domainFilter, setDomainFilter] = useState<DomainFilter>('all');
  const [benchQuery, setBenchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [lastBatch, setLastBatch] = useState<CommandBatchRecord | null>(null);
  const [recentLog, setRecentLog] = useState<IssuedLogEntry[]>([]);
  const [showLog, setShowLog] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const realmAffordances = useMemo(
    () => evaluateRealmAffordances(world, realm.id),
    [world, realm.id]
  );

  const benchAffordances = useMemo(() => {
    if (!selectedCharacter || selectedCharacter.id === realm.rulerId) return [];
    return evaluateCharacterAffordances(world, realm.id, selectedCharacter.id);
  }, [world, realm.id, selectedCharacter]);

  const effectiveFilter: DomainFilter =
    domainFilter === 'bench' && benchAffordances.length === 0 ? 'all' : domainFilter;

  const [decreeQuery, setDecreeQuery] = useState('');

  const innerChamber = useMemo(
    () => evaluateInnerChamber(world, realm),
    [world, realm]
  );

  const filteredAffordances = useMemo(() => {
    if (effectiveFilter === 'chamber') return [];
    if (effectiveFilter === 'bench') {
      const q = benchQuery.trim().toLowerCase();
      return q
        ? benchAffordances.filter(
            (a) => a.label.toLowerCase().includes(q) || a.description.toLowerCase().includes(q)
          )
        : benchAffordances;
    }
    const base =
      effectiveFilter === 'all'
        ? realmAffordances
        : realmAffordances.filter((a) => a.domain === effectiveFilter);
    const q = decreeQuery.trim().toLowerCase();
    return q
      ? base.filter((a) => a.label.toLowerCase().includes(q) || a.description.toLowerCase().includes(q))
      : base;
  }, [effectiveFilter, realmAffordances, benchAffordances, benchQuery, decreeQuery]);

  const handleSetProfile = (profileId: ControlProfileId) => {
    const preset = CONTROL_PROFILE_PRESETS[profileId];
    onUpdateWorld({
      ...world,
      settings: {
        ...world.settings,
        controlProfile: profileId,
        simTuning: { ...preset.recommendedTuning },
      },
    });
    onNotify?.(`Control profile set to ${preset.label}.`);
  };

  const handleSetAiProfile = (aiProfile: AiProfileId) => {
    const meta = AI_PROFILE_PRESETS[aiProfile];
    onUpdateWorld({
      ...world,
      settings: {
        ...world.settings,
        simTuning: {
          ...world.settings?.simTuning,
          aiProfile,
        },
      },
    });
    onNotify?.(`AI profile set to ${meta.label} (perception +${Math.round(meta.perceptionBonus * 100)}%).`);
  };

  const handleTogglePortfolio = (
    portfolio: 'steward_fiscal' | 'marshal_levies' | 'chancellor_pacts' | 'justiciar_peace',
    enabled: boolean
  ) => {
    const res = executeCommand(
      world,
      { verb: 'delegate_council_portfolio', realmId: realm.id, portfolio, enabled },
      'player'
    );
    if (res.ok) {
      onUpdateWorld(res.nextWorld);
      onNotify?.(res.summary);
    } else {
      onNotify?.(res.errors[0] || res.summary);
    }
  };

  const activeDelegations = useMemo(
    () =>
      Object.values(realm.councilTasks || {}).filter((v) => v === 'delegated').length,
    [realm.councilTasks]
  );

  const activeAffordance: EvaluatedAffordance | null = useMemo(() => {
    if (filteredAffordances.length === 0) return null;
    if (selectedId) {
      const found = filteredAffordances.find((a) => a.id === selectedId);
      if (found) return found;
    }
    return filteredAffordances[0];
  }, [filteredAffordances, selectedId]);

  const snapCu = realm.budget?.lastReport?.fiscalSnapshotCu;
  const canUndo =
    lastBatch !== null &&
    lastBatch.year === (world.currentYear || 1042) &&
    lastBatch.month === (world.month || 1);

  const handleExecute = (aff: EvaluatedAffordance) => {
    const res = executeCommand(world, aff.action, 'player');
    if (!res.ok) {
      const msg = res.errors[0] || res.summary;
      setFeedback(msg);
      onNotify?.(msg);
      return;
    }
    const yr = world.currentYear || 1042;
    const mo = world.month || 1;
    const batch: CommandBatchRecord = {
      id: `${res.eventKey}_${Date.now()}`,
      eventKey: res.eventKey,
      verb: aff.action.verb,
      source: 'player',
      year: yr,
      month: mo,
      patches: res.patches,
      inversePatches: res.inversePatches,
    };
    setLastBatch(batch);
    setRecentLog((prev) => [
      { id: batch.id, label: aff.label, summary: res.summary, year: yr, month: mo },
      ...prev.slice(0, 4),
    ]);
    setFeedback(res.summary);
    onUpdateWorld(res.nextWorld);
    onNotify?.(res.summary);
  };

  const handleUndo = () => {
    if (!lastBatch) return;
    const restored = undoCommandBatch(world, lastBatch);
    setLastBatch(null);
    setRecentLog((prev) => prev.filter((e) => e.id !== lastBatch.id));
    setFeedback(`Reverted ${lastBatch.verb.replace(/_/g, ' ')}.`);
    onUpdateWorld(restored);
    onNotify?.(`Decree reverted.`);
  };

  if (realmAffordances.length === 0 && benchAffordances.length === 0) return null;

  const domainTabs: Array<{ id: DomainFilter; label: string; count: number }> = [
    { id: 'all', label: 'All', count: realmAffordances.length },
    { id: 'fiscal', label: 'Fiscal', count: realmAffordances.filter((a) => a.domain === 'fiscal').length },
    { id: 'court', label: 'Court', count: realmAffordances.filter((a) => a.domain === 'court').length },
    { id: 'war', label: 'War', count: realmAffordances.filter((a) => a.domain === 'war').length },
    { id: 'diplomacy', label: 'Dip', count: realmAffordances.filter((a) => a.domain === 'diplomacy').length },
    { id: 'justice', label: 'Law', count: realmAffordances.filter((a) => a.domain === 'justice').length },
  ];

  return (
    <div className="shrink-0 border-b border-amber-500/20 bg-stone-950/95">
      <div className="flex items-center justify-between gap-2 px-3 py-1.5">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-[11px] font-medium tracking-wide text-amber-200/95 hover:text-amber-100 cursor-pointer"
        >
          <Gavel className="h-3.5 w-3.5 shrink-0 text-amber-400/90" />
          <span className="truncate">Sovereign&apos;s Actions Rail</span>
          {snapCu && (
            <span
              className="ml-1 shrink-0 rounded border border-white/10 bg-stone-900 px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-stone-400"
              title="Canonical integer-copper fiscal snapshot provenance"
            >
              {snapCu.provenance} · {snapCu.netMonthlyCu >= 0 ? '+' : ''}
              {(snapCu.netMonthlyCu / 100).toFixed(2)}g/mo
            </span>
          )}
          {activeDelegations > 0 && (
            <span
              className="shrink-0 rounded border border-emerald-500/30 bg-emerald-950/40 px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-emerald-300"
              title="Active reversible council delegation mandates"
            >
              {activeDelegations} delegated
            </span>
          )}
          {expanded ? (
            <ChevronUp className="ml-auto h-3.5 w-3.5 shrink-0 text-stone-400" />
          ) : (
            <ChevronDown className="ml-auto h-3.5 w-3.5 shrink-0 text-stone-400" />
          )}
        </button>
        {canUndo && (
          <button
            type="button"
            onClick={handleUndo}
            className="inline-flex shrink-0 items-center gap-1 rounded border border-amber-500/35 bg-amber-950/40 px-2 py-0.5 text-[10px] font-medium text-amber-200 hover:bg-amber-900/50 cursor-pointer"
            title="Undo latest decree issued this month"
          >
            <RotateCcw className="h-2.5 w-2.5" />
            Undo
          </button>
        )}
      </div>

      {expanded && (
        <div className="space-y-2 border-t border-white/[0.06] px-3 py-2 text-[11px]">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex flex-wrap items-center gap-1">
              {domainTabs.map((tab) => {
                if (tab.id !== 'all' && tab.count === 0) return null;
                const active = effectiveFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setDomainFilter(tab.id)}
                    className={`rounded px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wider transition-colors cursor-pointer ${
                      active
                        ? 'bg-amber-500/20 text-amber-200 border border-amber-400/40'
                        : 'text-stone-400 border border-transparent hover:text-stone-200 hover:bg-stone-900'
                    }`}
                  >
                    {tab.label} ({tab.count})
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setDomainFilter('chamber')}
                className={`rounded px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wider transition-colors cursor-pointer ${
                  effectiveFilter === 'chamber'
                    ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
                    : 'text-emerald-300/80 border border-emerald-500/20 hover:bg-emerald-950/40'
                }`}
              >
                Chamber
              </button>
              {benchAffordances.length > 0 && selectedCharacter && (
                <button
                  type="button"
                  onClick={() => setDomainFilter('bench')}
                  className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wider transition-colors cursor-pointer ${
                    effectiveFilter === 'bench'
                      ? 'bg-rose-500/20 text-rose-200 border border-rose-400/40'
                      : 'text-rose-300/80 border border-rose-500/20 hover:bg-rose-950/40'
                  }`}
                >
                  <Scale className="h-2.5 w-2.5" />
                  Bench: {selectedCharacter.name.split(' ')[0]}
                </button>
              )}
            </div>
            {recentLog.length > 0 && (
              <button
                type="button"
                onClick={() => setShowLog((v) => !v)}
                className="inline-flex items-center gap-1 text-[9px] uppercase tracking-wider text-stone-400 hover:text-amber-200 cursor-pointer"
              >
                <History className="h-2.5 w-2.5" />
                Log ({recentLog.length})
              </button>
            )}
          </div>

          {effectiveFilter === 'chamber' && (
            <div className="space-y-2 rounded border border-emerald-500/20 bg-stone-900/75 p-2">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                  Inner Chamber · Consensus {innerChamber.consensusScore}/100
                </span>
                <span className="text-[9px] text-stone-400">
                  Tyranny {innerChamber.tyrannyLevel} · {innerChamber.delegatedSeats}/4 delegated
                </span>
              </div>
              <div className="flex flex-wrap gap-1">
                {(['absolutist', 'sovereign', 'constitutional', 'observer'] as ControlProfileId[]).map((pid) => {
                  const p = CONTROL_PROFILE_PRESETS[pid];
                  const active = innerChamber.profile.id === pid;
                  return (
                    <button
                      key={pid}
                      type="button"
                      onClick={() => handleSetProfile(pid)}
                      title={p.tagline}
                      className={`rounded border px-1.5 py-0.5 text-[9px] uppercase tracking-wider cursor-pointer ${
                        active
                          ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                          : 'border-white/10 bg-stone-950/60 text-stone-400 hover:text-stone-200'
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>
              <div className="space-y-1">
                {innerChamber.seats.map((seat) => (
                  <div
                    key={seat.portfolio}
                    className="flex items-center justify-between gap-2 rounded border border-white/[0.06] bg-stone-950/60 px-2 py-1 text-[10px]"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-medium text-stone-200">{seat.officeTitle}</span>
                        <span className="text-stone-400 truncate">
                          {seat.holder ? seat.holder.name : 'Vacant'}
                        </span>
                        {seat.oversightGap !== 'none' && (
                          <span
                            className={`rounded px-1 text-[8px] uppercase ${
                              seat.oversightGap === 'critical'
                                ? 'bg-red-950/60 text-red-300 border border-red-500/30'
                                : 'bg-amber-950/60 text-amber-300 border border-amber-500/30'
                            }`}
                          >
                            {seat.oversightGap}
                          </span>
                        )}
                      </div>
                      <div className="text-[9px] text-stone-500 truncate">{seat.recommendation}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleTogglePortfolio(seat.portfolio, !seat.delegated)}
                      className={`shrink-0 rounded border px-1.5 py-0.5 text-[9px] cursor-pointer ${
                        seat.delegated
                          ? 'border-emerald-500/40 bg-emerald-950/50 text-emerald-300'
                          : 'border-white/15 bg-stone-900 text-stone-300 hover:border-amber-400/40'
                      }`}
                    >
                      {seat.delegated ? 'Recall' : 'Delegate'}
                    </button>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-white/[0.06]">
                <span className="text-[9px] uppercase tracking-wider text-stone-400 mr-1">AI Mind:</span>
                {(['chronicler', 'sovereign', 'nemesis'] as AiProfileId[]).map((aid) => {
                  const meta = AI_PROFILE_PRESETS[aid];
                  const active = innerChamber.tuning.aiProfile === aid;
                  return (
                    <button
                      key={aid}
                      type="button"
                      onClick={() => handleSetAiProfile(aid)}
                      title={`${meta.tagline} (perception +${Math.round(meta.perceptionBonus * 100)}%, horizon ${meta.horizonBonusYears >= 0 ? '+' : ''}${meta.horizonBonusYears}y)`}
                      className={`rounded border px-1.5 py-0.5 text-[9px] uppercase tracking-wider cursor-pointer ${
                        active
                          ? 'border-sky-400/60 bg-sky-500/20 text-sky-200'
                          : 'border-white/10 bg-stone-950/60 text-stone-400 hover:text-stone-200'
                      }`}
                    >
                      {meta.label}
                    </button>
                  );
                })}
              </div>
              <div className="text-[9px] text-stone-500">
                Tuning: decree cost ×{innerChamber.tuning.decreeCostMult.toFixed(2)} · reserve ×{innerChamber.tuning.ministerReserveMult.toFixed(2)} · tyranny ×{innerChamber.tuning.tyrannyMult.toFixed(2)} · AI perception +{Math.round(AI_PROFILE_PRESETS[innerChamber.tuning.aiProfile].perceptionBonus * 100)}%
              </div>
            </div>
          )}

          {effectiveFilter === 'bench' && (
            <input
              type="text"
              value={benchQuery}
              onChange={(e) => setBenchQuery(e.target.value)}
              placeholder="Filter 21 royal sentences (e.g. fine, exile, penance, execute)..."
              className="w-full rounded border border-rose-500/25 bg-stone-900/90 px-2 py-1 text-[10px] text-stone-200 placeholder-stone-500 focus:border-rose-400/50 focus:outline-none"
            />
          )}

          {effectiveFilter !== 'bench' && effectiveFilter !== 'chamber' && (
            <input
              type="text"
              value={decreeQuery}
              onChange={(e) => setDecreeQuery(e.target.value)}
              placeholder={`Search ${realmAffordances.length} royal decrees (mint, spy, abbey, galley, alliance)...`}
              className="w-full rounded border border-white/10 bg-stone-900/90 px-2 py-1 text-[10px] text-stone-200 placeholder-stone-500 focus:border-amber-400/50 focus:outline-none"
            />
          )}

          {effectiveFilter !== 'chamber' && (
          <div className="flex flex-wrap gap-1 max-h-28 overflow-y-auto">
            {filteredAffordances.map((aff) => {
              const isSel = activeAffordance?.id === aff.id;
              return (
                <button
                  key={aff.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(aff.id);
                    setFeedback(null);
                  }}
                  className={`rounded border px-2 py-1 text-[10px] font-medium transition-colors cursor-pointer ${
                    isSel
                      ? effectiveFilter === 'bench'
                        ? 'border-rose-400/60 bg-rose-500/15 text-rose-100'
                        : 'border-amber-400/60 bg-amber-500/15 text-amber-100'
                      : aff.ok
                      ? 'border-white/10 bg-stone-900/80 text-stone-300 hover:border-amber-400/30 hover:text-amber-100'
                      : 'border-red-500/20 bg-stone-900/50 text-stone-500'
                  }`}
                >
                  {aff.label}
                </button>
              );
            })}
          </div>
          )}

          {activeAffordance && (
            <div className="rounded border border-white/[0.08] bg-stone-900/70 p-2 space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-medium text-stone-100">{activeAffordance.label}</div>
                  <div className="text-[10px] text-stone-400">{activeAffordance.description}</div>
                </div>
                <button
                  type="button"
                  disabled={!activeAffordance.ok}
                  onClick={() => handleExecute(activeAffordance)}
                  className={`shrink-0 rounded px-2.5 py-1 text-[10px] font-semibold transition-colors ${
                    activeAffordance.ok
                      ? effectiveFilter === 'bench'
                        ? 'bg-rose-500/90 text-stone-950 hover:bg-rose-400 cursor-pointer'
                        : 'bg-amber-500/90 text-stone-950 hover:bg-amber-400 cursor-pointer'
                      : 'bg-stone-800 text-stone-500 cursor-not-allowed'
                  }`}
                >
                  {effectiveFilter === 'bench' ? 'Pronounce' : 'Issue Decree'}
                </button>
              </div>

              {activeAffordance.gates.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {activeAffordance.gates.map((g) => (
                    <span
                      key={g.id}
                      className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[9px] ${
                        g.satisfied
                          ? 'border-emerald-500/30 bg-emerald-950/30 text-emerald-300'
                          : 'border-red-500/30 bg-red-950/30 text-red-300'
                      }`}
                    >
                      {g.satisfied ? (
                        <Check className="h-2.5 w-2.5" />
                      ) : (
                        <ShieldAlert className="h-2.5 w-2.5" />
                      )}
                      {g.label}
                    </span>
                  ))}
                </div>
              )}

              {activeAffordance.previews.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {activeAffordance.previews.map((p, i) => (
                    <span
                      key={`${p.label}_${i}`}
                      className={`rounded border px-1.5 py-0.5 text-[9px] ${
                        p.tone === 'positive'
                          ? 'border-emerald-500/25 bg-emerald-950/20 text-emerald-300'
                          : p.tone === 'negative'
                          ? 'border-amber-500/25 bg-amber-950/20 text-amber-300'
                          : 'border-white/10 bg-stone-800/70 text-stone-300'
                      }`}
                    >
                      {p.label}: {p.deltaText}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {showLog && recentLog.length > 0 && (
            <div className="space-y-1 rounded border border-white/[0.06] bg-stone-950/90 p-2">
              {recentLog.map((entry) => (
                <div key={entry.id} className="text-[10px] leading-snug text-stone-400">
                  <span className="text-amber-300/90">{entry.label}</span>{' '}
                  <span className="text-stone-500">(M{entry.month}/{entry.year})</span> — {entry.summary}
                </div>
              ))}
            </div>
          )}

          {feedback && (
            <div className="text-[10px] text-amber-200/85">{feedback}</div>
          )}
        </div>
      )}
    </div>
  );
};
