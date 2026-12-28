import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ActiveWar, Army, BattleRoundReport, Regiment, SiegeState, UnitCategory, WarBattleRecord, WarPeaceTerms } from '../types/warfare';
import { Holding, WorldState } from '../types/world';
import { HeraldryShield } from './HeraldryShield';
import { ClaimAndWarEngine } from '../engine/v17GrandStrategyEngine';
import { evaluateSettlementWarValue, type SettlementWarValueReport } from '../engine/warfareEngine';
import { evaluateCommanderWarfareProfile } from '../engine/battleStrategy';
import { cloneWorldState } from '../utils/cloneWorldState';
import {
  AlertTriangle,
  Castle,
  Check,
  Crown,
  Dices,
  Scale,
  Shield,
  Swords,
  Users,
  Wind,
  X,
} from 'lucide-react';

interface WarRoomModalProps {
  isOpen: boolean;
  onClose: () => void;
  war: ActiveWar | null;
  playerRealmId: string;
  world: WorldState;
  onApplyWorld: (next: WorldState) => void;
  onNotify: (msg: string) => void;
}

type WarRoomTab = 'battles' | 'oob' | 'peace';

const UNIT_COLORS: Record<UnitCategory, string> = {
  Levy: '#78716c',
  Infantry: '#3b82f6',
  Spear: '#10b981',
  Ranged: '#f59e0b',
  Cavalry: '#a855f7',
  Siege: '#ef4444',
  CulturalSpecial: '#ec4899',
};

export const WarRoomModal: React.FC<WarRoomModalProps> = ({
  isOpen,
  onClose,
  war,
  playerRealmId,
  world,
  onApplyWorld,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<WarRoomTab>('battles');
  const [selectedBattleId, setSelectedBattleId] = useState<string | null>(null);
  const [selectedHoldingIds, setSelectedHoldingIds] = useState<string[]>([]);
  const [wantReparations, setWantReparations] = useState(false);
  const [wantVassalize, setWantVassalize] = useState(false);
  const [wantTribute, setWantTribute] = useState(false);
  const [observerSide, setObserverSide] = useState<'attacker' | 'defender'>('attacker');

  useEffect(() => {
    if (isOpen && war) {
      setSelectedHoldingIds([]);
      setWantReparations(false);
      setWantVassalize(false);
      setWantTribute(false);
      setSelectedBattleId(war.battleLog?.[0]?.id ?? null);
      setActiveTab('battles');
    }
  }, [isOpen, war?.id]);

  const isBelligerent =
    Boolean(war) &&
    Boolean(playerRealmId) &&
    (war!.attackerRealmId === playerRealmId || war!.defenderRealmId === playerRealmId);
  const isPlayerAttacker = war
    ? isBelligerent
      ? war.attackerRealmId === playerRealmId
      : observerSide === 'attacker'
    : true;
  const attackerRealm = war ? world.realms.find((r) => r.id === war.attackerRealmId) : undefined;
  const defenderRealm = war ? world.realms.find((r) => r.id === war.defenderRealmId) : undefined;
  const winnerRealm = isPlayerAttacker ? attackerRealm : defenderRealm;
  const loserRealm = isPlayerAttacker ? defenderRealm : attackerRealm;

  const rawScore = war?.warScore || 0;
  const playerLeverage = isPlayerAttacker ? Math.round(rawScore) : Math.round(-rawScore);
  const budget = Math.max(0, playerLeverage);

  const warArmies = useMemo(() => {
    if (!war) return [];
    return (world.armies || []).filter(
      (a) => a.warId === war.id || war.targetHoldingIds.includes(a.targetHoldingId)
    );
  }, [war, world.armies]);

  const warSieges = useMemo(() => {
    if (!war) return [];
    const armyIds = new Set(warArmies.map((a) => a.id));
    return (world.activeSieges || []).filter(
      (s) => war.targetHoldingIds.includes(s.holdingId) || armyIds.has(s.besiegerArmyId)
    );
  }, [war, warArmies, world.activeSieges]);

  const claimableHoldings = useMemo(() => {
    if (!war || !loserRealm || !winnerRealm) return [];
    const results: Array<{
      holding: Holding;
      cost: number;
      valuation: SettlementWarValueReport;
      isOccupiedByUs: boolean;
      isWarGoal: boolean;
    }> = [];

    for (const h of world.holdings || []) {
      const owner = world.characters.find((c) => c.id === h.ownerId);
      if (owner?.realmId !== loserRealm.id) continue;
      const valuation = evaluateSettlementWarValue(h, world, war, winnerRealm.id);
      results.push({
        holding: h,
        cost: valuation.peaceCost,
        valuation,
        isOccupiedByUs: valuation.isOccupied,
        isWarGoal: valuation.isWarGoal,
      });
    }

    return results
      .sort(
        (a, b) =>
          Number(b.isOccupiedByUs) - Number(a.isOccupiedByUs) ||
          Number(b.isWarGoal) - Number(a.isWarGoal) ||
          b.valuation.totalStrategicValue - a.valuation.totalStrategicValue
      )
      .slice(0, 14);
  }, [war, world, loserRealm, winnerRealm]);

  if (!isOpen || !war || !attackerRealm || !defenderRealm || !winnerRealm || !loserRealm) return null;

  const battleLog = war.battleLog || [];
  const selectedBattle: WarBattleRecord | undefined =
    battleLog.find((b) => b.id === selectedBattleId) || battleLog[0];
  const rr: BattleRoundReport | undefined = selectedBattle?.roundReport;

  const atkExhaustion = Math.round(war.attackerExhaustion || 0);
  const defExhaustion = Math.round(war.defenderExhaustion || 0);
  const clampedScore = Math.max(-100, Math.min(100, Math.round(rawScore)));
  const fillWidthPct = Math.min(50, Math.abs(clampedScore) / 2);

  const atkArmies = warArmies.filter((a) => !a.isDefender);
  const defArmies = warArmies.filter((a) => a.isDefender);
  const totalAtkField = atkArmies.reduce((sum, a) => sum + (a.strength || 0), 0);
  const totalDefField = defArmies.reduce((sum, a) => sum + (a.strength || 0), 0);
  const totalCasualties = battleLog.reduce(
    (sum, b) => sum + (b.attackerCasualties || 0) + (b.defenderCasualties || 0),
    0
  );

  const selectedItems = selectedHoldingIds
    .map((hid) => claimableHoldings.find((c) => c.holding.id === hid))
    .filter((item): item is NonNullable<typeof item> => Boolean(item));
  const holdingCostSum = selectedItems.reduce((sum, item) => sum + item.cost, 0);
  const projectedOverextension =
    Math.round(
      (selectedItems.reduce((sum, item) => sum + item.valuation.overextensionImpact, 0) +
        (wantVassalize ? 24 : 0)) *
        10
    ) / 10;
  const projectedAE = Math.round(
    selectedItems.reduce((sum, item) => sum + item.valuation.aeImpact, 0) +
      (wantVassalize ? 26 : wantTribute ? 12 : 0)
  );
  const repCost = wantReparations ? 15 : 0;
  const vassalCost = wantVassalize ? 75 : 0;
  const tributeCost = !wantVassalize && wantTribute ? 35 : 0;
  const totalDemandCost = holdingCostSum + repCost + vassalCost + tributeCost;
  const withinBudget = totalDemandCost <= budget;

  const toggleHolding = (hid: string) => {
    setSelectedHoldingIds((prev) =>
      prev.includes(hid) ? prev.filter((id) => id !== hid) : [...prev, hid]
    );
  };

  const handleSealTreaty = () => {
    if (!withinBudget && totalDemandCost > 0) return;

    const updated = cloneWorldState(world);
    const reparationsGold = wantReparations
      ? Math.min(350, Math.max(80, Math.round(budget * 4)))
      : 0;

    const terms: WarPeaceTerms = {
      winnerRealmId: winnerRealm.id,
      loserRealmId: loserRealm.id,
      cededHoldingIds: selectedHoldingIds,
      cededCountyIds: [],
      reparationsGold,
      vassalizeLoser: wantVassalize,
      demandTribute: !wantVassalize && wantTribute,
      tributaryRatePct: !wantVassalize && wantTribute ? 0.22 : undefined,
      totalDemandCost,
    };

    const res = ClaimAndWarEngine.negotiateCustomPeace(war.id, terms, updated);
    onApplyWorld(updated);
    onNotify(res.summary);
    onClose();
  };

  const renderArmyOOBCard = (army: Army, sideLabel: 'Attacker' | 'Defender') => {
    const cmd = world.characters.find((c) => c.id === (army.commanderId || army.attackerId));
    const realmObj = world.realms.find((r) => r.id === army.realmId);
    const regs: Regiment[] = army.regiments || [];
    const totalRegCount = Math.max(
      1,
      regs.reduce((sum, r) => sum + r.count, 0) || army.strength
    );
    const avgMorale =
      regs.length > 0
        ? Math.round(regs.reduce((sum, r) => sum + r.morale, 0) / regs.length)
        : 100;
    const disc = Math.round(army.discipline ?? 65);

    const byCategory = regs.reduce<Partial<Record<UnitCategory, number>>>((acc, r) => {
      acc[r.category] = (acc[r.category] || 0) + r.count;
      return acc;
    }, {});

    return (
      <div
        key={army.id}
        className="p-3.5 rounded-lg bg-[#121110] border border-white/[0.08] space-y-2.5"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-stone-100 truncate">
              {army.name || army.commanderName || cmd?.name || 'Field Host'}
            </div>
            <div className="text-[11px] text-stone-400">
              {realmObj?.name || sideLabel} · {army.tactic || 'Standard Line'}
              {army.isReturning ? ' · Returning Home' : army.awaitingShipFunds ? ' · Embarking at Port' : ''}
            </div>
          </div>
          <div className="text-right shrink-0 tabular-nums">
            <div className="text-xs font-mono font-semibold text-amber-300">
              {Math.round(army.strength).toLocaleString()} troops
            </div>
            <div className="text-[10px] font-mono text-stone-400">
              Morale {avgMorale}% · Disc {disc}
            </div>
          </div>
        </div>

        {/* Stacked Proportional Regiment Composition Bar */}
        {regs.length > 0 && (
          <div className="space-y-1.5">
            <div className="w-full h-2 rounded-sm overflow-hidden bg-stone-900 flex border border-white/[0.06]">
              {(Object.entries(byCategory) as Array<[UnitCategory, number]>).map(([cat, count]) => {
                const pct = (count / totalRegCount) * 100;
                return (
                  <div
                    key={cat}
                    title={`${cat}: ${count.toLocaleString()} (${Math.round(pct)}%)`}
                    style={{
                      width: `${Math.max(2, pct)}%`,
                      backgroundColor: UNIT_COLORS[cat] || '#78716c',
                    }}
                  />
                );
              })}
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10px] font-mono tabular-nums text-stone-300">
              {(Object.entries(byCategory) as Array<[UnitCategory, number]>).map(([cat, count]) => (
                <span key={cat} className="inline-flex items-center gap-1.5">
                  <span
                    className="w-2 h-2 rounded-xs inline-block"
                    style={{ backgroundColor: UNIT_COLORS[cat] || '#78716c' }}
                  />
                  <span className="text-stone-400">{cat}</span>
                  <span>{count.toLocaleString()}</span>
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderCommandBrief = () => {
    const ourLeader = world.characters.find((c) => c.id === winnerRealm.rulerId);
    const ourArmy = warArmies.find((a) => a.realmId === winnerRealm.id);
    const ourCmd = ourArmy?.commanderId
      ? world.characters.find((c) => c.id === ourArmy.commanderId)
      : ourLeader;
    const profile = evaluateCommanderWarfareProfile(ourCmd, ourArmy, undefined, world, loserRealm.id);

    return (
      <div className="p-3.5 rounded-lg bg-[#121110] border border-white/[0.08] space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/[0.06]">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
            Command Intelligence · {profile.commanderName}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-stone-300">
            MAR {profile.martial} · PRW {profile.prowess} · STW {profile.stewardship} · INT {profile.intrigue} · DIP {profile.diplomacy}
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono tabular-nums">
          <div className="p-2 rounded bg-black/30 border border-white/[0.06]">
            <div className="text-[10px] text-stone-500">Shock / Frontage</div>
            <div className="text-stone-100">
              {profile.tacticalDiceBonus >= 0 ? `+${profile.tacticalDiceBonus}` : profile.tacticalDiceBonus} · +{profile.frontageExpansionPct}%
            </div>
          </div>
          <div className="p-2 rounded bg-black/30 border border-white/[0.06]">
            <div className="text-[10px] text-stone-500">Logistics &amp; Grace</div>
            <div className="text-stone-100">
              -{profile.supplyReductionPct}% Grain · {profile.outOfSupplyGraceMonths}m
            </div>
          </div>
          <div className="p-2 rounded bg-black/30 border border-white/[0.06]">
            <div className="text-[10px] text-stone-500">Siege &amp; Triage</div>
            <div className="text-stone-100">
              +{Math.round(profile.siegeSpeedBonus * 100)}% · {profile.triageRecoveryPct}% Saved
            </div>
          </div>
          <div className="p-2 rounded bg-black/30 border border-white/[0.06]">
            <div className="text-[10px] text-stone-500">Duel &amp; Anti-Trap</div>
            <div className="text-stone-100">
              {profile.duelDiceBonus >= 0 ? `+${profile.duelDiceBonus}` : profile.duelDiceBonus} · {profile.counterAmbushPct}%
            </div>
          </div>
        </div>
      </div>
    );
  };

  const modalNode = (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4">
      <div className="w-full max-w-4xl bg-[#0c0b0a] border border-white/[0.1] rounded-xl shadow-2xl text-stone-100 overflow-hidden flex flex-col max-h-[88vh]">
        {/* Header & Belligerents */}
        <div className="px-5 py-4 border-b border-white/[0.08] bg-[#141210] space-y-3">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-amber-300">
                <Swords className="w-4 h-4 shrink-0" />
                <h2 className="font-serif text-base font-bold tracking-tight truncate">
                  Royal War Room · {war.casusBelli}
                </h2>
              </div>
              <p className="text-[11px] text-stone-400 tabular-nums mt-0.5">
                {war.monthsActive} months active · {war.battlesFought} pitched battles · {totalCasualties.toLocaleString()} total casualties · {warSieges.length} active {warSieges.length === 1 ? 'siege' : 'sieges'}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-md text-stone-400 hover:text-stone-100 hover:bg-white/[0.06] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Belligerent Bar + Tug-of-War Warscore + Exhaustion */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-center pt-1">
            <div className="flex items-center gap-2.5 min-w-0">
              <HeraldryShield coatOfArms={attackerRealm.heraldry} seed={attackerRealm.id} size={30} />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-stone-100 truncate">
                  {attackerRealm.name}
                </div>
                <div className="text-[10px] text-stone-400 tabular-nums">
                  Aggressor · Exhaustion {atkExhaustion}%
                </div>
                <div className="w-full h-1 bg-stone-800 rounded-full overflow-hidden mt-1">
                  <div
                    className="h-full bg-rose-500 transition-all"
                    style={{ width: `${atkExhaustion}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] font-mono tabular-nums">
                <span className="text-rose-300">ATK</span>
                <span className="font-semibold text-amber-300">
                  War Score {clampedScore > 0 ? `+${clampedScore}%` : `${clampedScore}%`}
                </span>
                <span className="text-sky-300">DEF</span>
              </div>
              <div className="relative w-full h-2 bg-stone-900 rounded-full overflow-hidden border border-white/[0.08]">
                <div className="absolute left-1/2 top-0 bottom-0 w-px bg-stone-500 z-10" />
                {clampedScore >= 0 ? (
                  <div
                    className="absolute top-0 bottom-0 left-1/2 bg-rose-500 transition-all"
                    style={{ width: `${fillWidthPct}%` }}
                  />
                ) : (
                  <div
                    className="absolute top-0 bottom-0 bg-sky-500 transition-all"
                    style={{
                      left: `${50 - fillWidthPct}%`,
                      width: `${fillWidthPct}%`,
                    }}
                  />
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 min-w-0 text-right">
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-stone-100 truncate">
                  {defenderRealm.name}
                </div>
                <div className="text-[10px] text-stone-400 tabular-nums">
                  Defender · Exhaustion {defExhaustion}%
                </div>
                <div className="w-full h-1 bg-stone-800 rounded-full overflow-hidden mt-1">
                  <div
                    className="h-full bg-sky-500 transition-all ml-auto"
                    style={{ width: `${defExhaustion}%` }}
                  />
                </div>
              </div>
              <HeraldryShield coatOfArms={defenderRealm.heraldry} seed={defenderRealm.id} size={30} />
            </div>
          </div>

          {/* 3-Tab Navigation */}
          <div className="flex items-center gap-1 pt-2 border-t border-white/[0.06]">
            {[
              { id: 'battles' as const, label: 'Campaign & Battles', icon: Dices, count: battleLog.length },
              { id: 'oob' as const, label: 'Order of Battle', icon: Users, count: warArmies.length },
              { id: 'peace' as const, label: 'Peace Conference', icon: Scale, count: undefined },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-amber-600/20 text-amber-200 border border-amber-500/40'
                      : 'text-stone-400 hover:text-stone-200 hover:bg-white/[0.04] border border-transparent'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                  {tab.count !== undefined && (
                    <span className="font-mono text-[10px] text-stone-400 tabular-nums">
                      ({tab.count})
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {activeTab === 'battles' && (
            <div className="space-y-4">
              {renderCommandBrief()}

              {/* Active Sieges Strip */}
              {warSieges.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                    Active Sieges ({warSieges.length})
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {warSieges.map((s: SiegeState) => {
                      const wallPct = Math.max(0, Math.min(100, Math.round(s.wallIntegrity)));
                      const provMonths = Math.max(0, Math.round(s.provisionsMonths));
                      return (
                        <div
                          key={s.id}
                          className="p-3 rounded-lg bg-[#121110] border border-white/[0.08] space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-stone-100 flex items-center gap-1.5">
                              <Castle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                              <span>{s.holdingName}</span>
                            </span>
                            <span className="font-mono text-[10px] text-rose-300 tabular-nums">
                              {s.phase} · {s.monthsActive}m
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-2 text-[10px] font-mono tabular-nums">
                            <div>
                              <div className="flex justify-between text-stone-400 mb-1">
                                <span>Walls</span>
                                <span className="text-stone-200">{wallPct}%</span>
                              </div>
                              <div className="w-full h-1.5 bg-stone-900 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-rose-500"
                                  style={{ width: `${wallPct}%` }}
                                />
                              </div>
                            </div>
                            <div>
                              <div className="flex justify-between text-stone-400 mb-1">
                                <span>Provisions</span>
                                <span className={provMonths <= 0 ? 'text-rose-400' : 'text-stone-200'}>
                                  {provMonths}m · {s.garrisonCount} men
                                </span>
                              </div>
                              <div className="w-full h-1.5 bg-stone-900 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-amber-500"
                                  style={{ width: `${Math.min(100, provMonths * 10)}%` }}
                                />
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Battle Timeline & 3-Phase 2d10 Clash Inspector */}
              {battleLog.length === 0 ? (
                <div className="p-6 rounded-lg bg-[#121110] border border-white/[0.08] text-center text-xs text-stone-400">
                  No pitched battles recorded in this campaign yet. Armies are maneuvering along the roads toward the frontier.
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                  {/* Battle Timeline Selector */}
                  <div className="lg:col-span-4 space-y-1.5 max-h-[340px] overflow-y-auto pr-1">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 pb-1">
                      Battle Chronicle ({battleLog.length})
                    </div>
                    {battleLog.map((b) => {
                      const active = selectedBattle?.id === b.id;
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => setSelectedBattleId(b.id)}
                          className={`w-full text-left p-2.5 rounded-lg border transition-colors cursor-pointer space-y-1 ${
                            active
                              ? 'bg-amber-950/35 border-amber-500/50'
                              : 'bg-[#121110] border-white/[0.08] hover:border-white/[0.16]'
                          }`}
                        >
                          <div className="flex items-center justify-between text-xs font-semibold">
                            <span className="truncate text-stone-100">{b.holdingName}</span>
                            <span className="font-mono text-[10px] text-stone-400 tabular-nums">
                              {b.year} AC
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-[10px] font-mono tabular-nums">
                            <span className={b.attackerWon ? 'text-emerald-400' : 'text-sky-400'}>
                              {b.attackerWon ? 'Attacker Victor' : 'Defender Repulse'}
                            </span>
                            <span className="text-stone-400">
                              -{b.attackerCasualties} / -{b.defenderCasualties}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Selected Battle 3-Phase Clash Breakdown */}
                  {selectedBattle && (
                    <div className="lg:col-span-8 p-4 rounded-lg bg-[#121110] border border-white/[0.08] space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.06]">
                        <div>
                          <div className="text-sm font-serif font-bold text-amber-200">
                            Battle of {selectedBattle.holdingName} ({selectedBattle.year} AC)
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-stone-400 mt-0.5">
                            <span>{selectedBattle.attackerCommanderName} ({selectedBattle.attackerTactic})</span>
                            {rr?.attackerPosture && (
                              <span
                                className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded border ${
                                  rr.attackerPosture === 'offensive'
                                    ? 'bg-rose-950/60 text-rose-300 border-rose-500/40'
                                    : rr.attackerPosture === 'defensive'
                                    ? 'bg-sky-950/60 text-sky-300 border-sky-500/40'
                                    : 'bg-stone-800 text-stone-300 border-white/15'
                                }`}
                              >
                                {rr.attackerPosture}
                              </span>
                            )}
                            <span>vs</span>
                            <span>{selectedBattle.defenderCommanderName} ({selectedBattle.defenderTactic})</span>
                            {rr?.defenderPosture && (
                              <span
                                className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded border ${
                                  rr.defenderPosture === 'offensive'
                                    ? 'bg-rose-950/60 text-rose-300 border-rose-500/40'
                                    : rr.defenderPosture === 'defensive'
                                    ? 'bg-sky-950/60 text-sky-300 border-sky-500/40'
                                    : 'bg-stone-800 text-stone-300 border-white/15'
                                }`}
                              >
                                {rr.defenderPosture}
                              </span>
                            )}
                          </div>
                        </div>
                        {rr && (
                          <span className="font-mono text-xs font-semibold text-amber-300 tabular-nums">
                            {rr.shockTierLabel} ({rr.shockMargin >= 0 ? `+${rr.shockMargin}` : rr.shockMargin})
                          </span>
                        )}
                      </div>

                      {/* Environment Triad */}
                      <div className="grid grid-cols-3 gap-2 text-[11px]">
                        <div className="p-2 rounded bg-black/30 border border-white/[0.06]">
                          <div className="text-[10px] text-stone-500">Terrain &amp; Frontage</div>
                          <div className="font-mono text-stone-200 tabular-nums">
                            {rr?.environment.terrain || selectedBattle.terrain} · Cap{' '}
                            {(rr?.environment.frontageCap || selectedBattle.frontageCap || 2000).toLocaleString()}
                          </div>
                        </div>
                        <div className="p-2 rounded bg-black/30 border border-white/[0.06]">
                          <div className="text-[10px] text-stone-500">Weather</div>
                          <div className="font-mono text-stone-200">
                            {rr?.environment.weatherLabel || selectedBattle.weatherCondition || 'Clear Skies'}
                          </div>
                        </div>
                        <div className="p-2 rounded bg-black/30 border border-white/[0.06]">
                          <div className="text-[10px] text-stone-500 flex items-center gap-1">
                            <Wind className="w-3 h-3 text-sky-400" />
                            <span>Wind</span>
                          </div>
                          <div className="font-mono text-stone-200">
                            {rr?.environment.windLabel || selectedBattle.windDirection || 'Calm'}
                          </div>
                        </div>
                      </div>

                      {(rr?.turningPointSummary || selectedBattle.turningPoint) && (
                        <div className="p-2.5 rounded-lg bg-amber-950/25 border border-amber-500/35 text-[11px] text-amber-100 leading-relaxed">
                          <span className="text-[10px] uppercase tracking-wider font-bold text-amber-400 mr-1.5">
                            Decisive Turning Point:
                          </span>
                          {rr?.turningPointSummary || selectedBattle.turningPoint}
                        </div>
                      )}

                      {/* 3-Phase Battle Visualizer */}
                      {rr ? (
                        <div className="space-y-3">
                          <div className="p-2.5 rounded-lg bg-black/30 border border-white/[0.06] text-[11px] space-y-1.5">
                            <div className="text-[10px] uppercase tracking-wider font-semibold text-stone-400">
                              Phase I · Opening Skirmish
                            </div>
                            <div className="text-stone-200 leading-relaxed">
                              {rr.phase1Narrative || rr.skirmishPhaseSummary}
                            </div>
                            {rr.phase1Narrative && (
                              <div className="text-[10px] font-mono text-stone-400">{rr.skirmishPhaseSummary}</div>
                            )}
                          </div>

                          <div className="space-y-2.5 p-3 rounded-lg bg-black/35 border border-white/[0.06]">
                            <div className="text-[10px] uppercase tracking-wider font-semibold text-stone-400">
                              Phase II · 2d10 Opposed Shock Clash
                            </div>
                            <div className="grid grid-cols-2 gap-3 text-xs font-mono tabular-nums">
                              <div>
                                <div className="flex justify-between text-rose-300">
                                  <span>Attacker Total</span>
                                  <span>{rr.shockAttackerTotal}</span>
                                </div>
                                <div className="text-[10px] text-stone-400 mt-0.5">
                                  2d10 [{rr.shockAttackerRoll[0]}+{rr.shockAttackerRoll[1]}]{' '}
                                  {rr.attackerTotalDiceMod >= 0 ? `+${rr.attackerTotalDiceMod}` : rr.attackerTotalDiceMod}
                                </div>
                                <div className="w-full h-1.5 bg-stone-900 rounded overflow-hidden mt-1.5">
                                  <div
                                    className="h-full bg-rose-500"
                                    style={{ width: `${Math.min(100, Math.max(10, rr.shockAttackerTotal * 3))}%` }}
                                  />
                                </div>
                              </div>
                              <div>
                                <div className="flex justify-between text-sky-300">
                                  <span>Defender Total</span>
                                  <span>{rr.shockDefenderTotal}</span>
                                </div>
                                <div className="text-[10px] text-stone-400 mt-0.5">
                                  2d10 [{rr.shockDefenderRoll[0]}+{rr.shockDefenderRoll[1]}]{' '}
                                  {rr.defenderTotalDiceMod >= 0 ? `+${rr.defenderTotalDiceMod}` : rr.defenderTotalDiceMod}
                                </div>
                                <div className="w-full h-1.5 bg-stone-900 rounded overflow-hidden mt-1.5">
                                  <div
                                    className="h-full bg-sky-500"
                                    style={{ width: `${Math.min(100, Math.max(10, rr.shockDefenderTotal * 3))}%` }}
                                  />
                                </div>
                              </div>
                            </div>
                            {rr.phase2Narrative && (
                              <div className="text-[11px] text-stone-200 leading-relaxed">{rr.phase2Narrative}</div>
                            )}
                            <div className="text-[10px] font-mono text-stone-400">{rr.shockRollSummary}</div>
                          </div>

                          <div className="p-2.5 rounded-lg bg-black/30 border border-white/[0.06] text-[11px] space-y-1.5">
                            <div className="flex items-center justify-between">
                              <span className="text-[10px] uppercase tracking-wider font-semibold text-stone-400">
                                Phase III · Pursuit &amp; Retreat Retention
                              </span>
                              <span className="font-mono text-[10px] text-stone-400 tabular-nums">
                                Atk {Math.round(rr.attackerRetreatRetention * 100)}% · Def {Math.round(rr.defenderRetreatRetention * 100)}%
                              </span>
                            </div>
                            <div className="text-stone-200 leading-relaxed">
                              {rr.phase3Narrative || rr.pursuitPhaseSummary}
                            </div>
                            {rr.phase3Narrative && (
                              <div className="text-[10px] font-mono text-stone-400">{rr.pursuitPhaseSummary}</div>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="p-3 rounded-lg bg-black/35 border border-white/[0.06] text-[11px] text-stone-200 leading-relaxed whitespace-pre-line">
                          {selectedBattle.tacticalNarrative || selectedBattle.tacticalSummary}
                        </div>
                      )}

                      {/* Phase III: Casualties, Commander Duel & Retreat Hazards */}
                      <div className="grid grid-cols-2 gap-3 text-xs font-mono tabular-nums">
                        <div className="p-2.5 rounded bg-black/30 border border-white/[0.06]">
                          <div className="text-[10px] text-stone-500">Attacker Losses</div>
                          <div className="text-rose-300 font-semibold">
                            -{selectedBattle.attackerCasualties.toLocaleString()} troops
                          </div>
                        </div>
                        <div className="p-2.5 rounded bg-black/30 border border-white/[0.06]">
                          <div className="text-[10px] text-stone-500">Defender Losses</div>
                          <div className="text-sky-300 font-semibold">
                            -{selectedBattle.defenderCasualties.toLocaleString()} troops
                          </div>
                        </div>
                      </div>

                      {rr?.heroicDeeds && rr.heroicDeeds.length > 0 && (
                        <div className="p-2.5 rounded bg-emerald-950/25 border border-emerald-500/30 text-[11px] text-emerald-200 space-y-0.5">
                          <div className="text-[10px] uppercase tracking-wider font-bold text-emerald-400">
                            Heroic Deeds &amp; Tactical Moments
                          </div>
                          {rr.heroicDeeds.map((d, idx) => (
                            <div key={idx}>• {d}</div>
                          ))}
                        </div>
                      )}

                      {(rr?.duelReport || selectedBattle.duelSummary) && (
                        <div className="p-2.5 rounded bg-amber-950/25 border border-amber-500/30 text-[11px] text-amber-200 flex items-start gap-2">
                          <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                          <span>{rr?.duelReport?.summary || selectedBattle.duelSummary}</span>
                        </div>
                      )}

                      {rr && rr.retreatHazards.length > 0 && (
                        <div className="p-2.5 rounded bg-rose-950/25 border border-rose-500/30 text-[11px] text-rose-200 flex items-start gap-2">
                          <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                          <span>{rr.retreatHazards.join(' · ')}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {activeTab === 'oob' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 text-xs font-mono tabular-nums">
                <div className="p-3 rounded-lg bg-[#121110] border border-white/[0.08] flex items-center justify-between">
                  <span className="text-rose-300">{attackerRealm.name} Fielded</span>
                  <span className="font-semibold text-stone-100">
                    {atkArmies.length} hosts · {totalAtkField.toLocaleString()} men
                  </span>
                </div>
                <div className="p-3 rounded-lg bg-[#121110] border border-white/[0.08] flex items-center justify-between">
                  <span className="text-sky-300">{defenderRealm.name} Fielded</span>
                  <span className="font-semibold text-stone-100">
                    {defArmies.length} hosts · {totalDefField.toLocaleString()} men
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2.5">
                  <div className="text-[11px] uppercase tracking-wider font-semibold text-rose-300">
                    Aggressor Camp ({atkArmies.length})
                  </div>
                  {atkArmies.length === 0 ? (
                    <div className="p-4 rounded-lg bg-[#121110] border border-white/[0.08] text-xs text-stone-400">
                      No active attacker hosts currently deployed on the map.
                    </div>
                  ) : (
                    atkArmies.map((a) => renderArmyOOBCard(a, 'Attacker'))
                  )}
                </div>

                <div className="space-y-2.5">
                  <div className="text-[11px] uppercase tracking-wider font-semibold text-sky-300">
                    Defender Camp ({defArmies.length})
                  </div>
                  {defArmies.length === 0 ? (
                    <div className="p-4 rounded-lg bg-[#121110] border border-white/[0.08] text-xs text-stone-400">
                      Defender forces are relying on fortified city garrisons.
                    </div>
                  ) : (
                    defArmies.map((a) => renderArmyOOBCard(a, 'Defender'))
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'peace' && (
            <div className="space-y-4">
              {!isBelligerent && (
                <div className="p-3 rounded-lg bg-[#121110] border border-white/[0.08] flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-stone-400">
                    Foreign Mediation — Select beneficiary to broker terms:
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setObserverSide('attacker');
                        setSelectedHoldingIds([]);
                      }}
                      className={`px-2.5 py-1 rounded text-xs cursor-pointer border ${
                        observerSide === 'attacker'
                          ? 'bg-amber-600/25 border-amber-500/50 text-amber-200 font-semibold'
                          : 'bg-stone-900 border-white/[0.08] text-stone-300'
                      }`}
                    >
                      {attackerRealm.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setObserverSide('defender');
                        setSelectedHoldingIds([]);
                      }}
                      className={`px-2.5 py-1 rounded text-xs cursor-pointer border ${
                        observerSide === 'defender'
                          ? 'bg-amber-600/25 border-amber-500/50 text-amber-200 font-semibold'
                          : 'bg-stone-900 border-white/[0.08] text-stone-300'
                      }`}
                    >
                      {defenderRealm.name}
                    </button>
                  </div>
                </div>
              )}

              {budget <= 0 && (
                <div className="p-3 rounded-lg bg-[#121110] border border-white/[0.08] text-xs text-stone-300">
                  {winnerRealm.name} holds {playerLeverage}% warscore leverage. Occupy enemy fortresses or win battles to unlock territorial concessions, or sign a 0-cost White Peace.
                </div>
              )}

              {/* Territorial Cessions */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] uppercase tracking-wider font-semibold text-stone-400">
                  <span>Territorial Cessions ({loserRealm.name})</span>
                  <span className="font-mono tabular-nums text-amber-300">
                    {selectedHoldingIds.length} Selected ({holdingCostSum} pts) · Budget {budget} pts
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
                  {claimableHoldings.map(({ holding, cost, valuation, isOccupiedByUs, isWarGoal }) => {
                    const checked = selectedHoldingIds.includes(holding.id);
                    return (
                      <button
                        key={holding.id}
                        type="button"
                        onClick={() => toggleHolding(holding.id)}
                        className={`p-2.5 rounded-lg border text-left transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                          checked
                            ? 'bg-amber-950/50 border-amber-500/60 text-amber-100'
                            : 'bg-[#121110] border-white/[0.08] hover:border-white/[0.16] text-stone-200'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium truncate">{holding.name}</div>
                          <div className="text-[10px] text-stone-400 truncate tabular-nums">
                            {isOccupiedByUs ? 'Occupied' : holding.estateType}
                            {isWarGoal ? ' · War Goal' : ''}
                            {` · ${valuation.reasons.slice(0, 3).join(' · ')}`}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0 font-mono text-[11px] tabular-nums">
                          <span className={checked ? 'text-amber-300' : 'text-stone-400'}>{cost} pts</span>
                          <span
                            className={`w-4 h-4 rounded flex items-center justify-center border ${
                              checked ? 'bg-amber-500 border-amber-400 text-stone-950' : 'border-stone-600'
                            }`}
                          >
                            {checked && <Check className="w-3 h-3" />}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Sovereign Clauses */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setWantReparations((v) => !v)}
                  className={`p-3 rounded-lg border text-left transition-colors flex items-center justify-between cursor-pointer ${
                    wantReparations
                      ? 'bg-amber-950/50 border-amber-500/60'
                      : 'bg-[#121110] border-white/[0.08] hover:border-white/[0.16]'
                  }`}
                >
                  <div>
                    <div className="text-xs font-semibold text-stone-100">War Reparations</div>
                    <div className="text-[10px] text-stone-400">Gold indemnity from loser treasury</div>
                  </div>
                  <span className="font-mono text-xs text-amber-300 tabular-nums">15 pts</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setWantTribute((v) => {
                      const next = !v;
                      if (next) setWantVassalize(false);
                      return next;
                    });
                  }}
                  className={`p-3 rounded-lg border text-left transition-colors flex items-center justify-between cursor-pointer ${
                    wantTribute && !wantVassalize
                      ? 'bg-amber-950/50 border-amber-500/60'
                      : 'bg-[#121110] border-white/[0.08] hover:border-white/[0.16]'
                  }`}
                >
                  <div>
                    <div className="text-xs font-semibold text-stone-100">Demand Tributary</div>
                    <div className="text-[10px] text-stone-400">22% monthly Crown tribute for 10y</div>
                  </div>
                  <span className="font-mono text-xs text-amber-300 tabular-nums">35 pts</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setWantVassalize((v) => {
                      const next = !v;
                      if (next) setWantTribute(false);
                      return next;
                    });
                  }}
                  className={`p-3 rounded-lg border text-left transition-colors flex items-center justify-between cursor-pointer ${
                    wantVassalize
                      ? 'bg-amber-950/50 border-amber-500/60'
                      : 'bg-[#121110] border-white/[0.08] hover:border-white/[0.16]'
                  }`}
                >
                  <div>
                    <div className="text-xs font-semibold text-stone-100">Subjugate Rival Crown</div>
                    <div className="text-[10px] text-stone-400">Fold realm into sworn vassal fief</div>
                  </div>
                  <span className="font-mono text-xs text-amber-300 tabular-nums">75 pts</span>
                </button>
              </div>

              {/* Budget Summary & Seal Button */}
              <div className="p-4 rounded-lg bg-[#121110] border border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs tabular-nums space-y-0.5">
                  <div>
                    <span className="text-stone-400">Treaty Cost: </span>
                    <span className={`font-mono font-bold ${withinBudget ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {totalDemandCost} / {budget} pts
                    </span>
                    {(projectedOverextension > 0 || projectedAE > 0) && (
                      <span className="text-[11px] text-stone-400 ml-2.5">
                        · Overextension <span className={projectedOverextension >= 40 ? 'text-rose-300 font-semibold' : 'text-amber-300'}>+{projectedOverextension}</span>
                        {' '}· Aggression <span className={projectedAE >= 35 ? 'text-rose-300 font-semibold' : 'text-amber-300'}>+{projectedAE} AE</span>
                      </span>
                    )}
                  </div>
                  {!withinBudget && (
                    <div className="text-[10px] text-rose-400">
                      Demands exceed warscore leverage. Deselect clauses to proceed.
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleSealTreaty}
                  disabled={!withinBudget && totalDemandCost > 0}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-45 disabled:cursor-not-allowed text-stone-950 font-semibold text-xs transition-colors cursor-pointer"
                >
                  {totalDemandCost === 0 ? <Shield className="w-3.5 h-3.5" /> : <Swords className="w-3.5 h-3.5" />}
                  <span>{totalDemandCost === 0 ? 'Conclude White Peace' : 'Seal Peace Treaty'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
};
