import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { WorldState, Character, LifestyleDomain } from '../types/world';
import {
  LifestylePerksEngine,
  LIFESTYLE_AMBITIONS,
} from '../engine/grandStatecraftEngine';
import {
  FOCUS_SWITCH_COOLDOWN_YEARS,
  MASTERY_CATALOG,
  MasteryTier,
  TIER_COOLDOWN_YEARS,
  TIER_XP_COSTS,
  computeLifestyleXpBreakdown,
  ensureCharacterLifestyle,
  evaluateRealmCouncilPolitics,
  getMasteryEffectivenessFactor,
  getMasteryUnlockStatus,
  getRealmEffectiveMasteries,
  getRealmLifestyleModifierSummary,
  isCharacterCapableForMastery,
  setCharacterLifestyleFocus,
  unlockMasteryForCharacter,
} from '../engine/lifestyleEngine';
import { cloneWorldState } from '../utils/cloneWorldState';
import {
  X,
  Award,
  Compass,
  Swords,
  Coins,
  Eye,
  HeartHandshake,
  BookOpen,
  GraduationCap,
  ShieldAlert,
  Clock,
  ChevronDown,
  ChevronUp,
  Sparkles,
  CheckCircle2,
  Lock,
} from 'lucide-react';

interface LifestylePerksModalProps {
  isOpen: boolean;
  onClose: () => void;
  world: WorldState;
  monarch: Character;
  onUpdateWorld: (next: WorldState) => void;
}

const DOMAINS: readonly LifestyleDomain[] = [
  'Martial',
  'Stewardship',
  'Intrigue',
  'Diplomacy',
  'Learning',
];

const TIERS: readonly MasteryTier[] = [1, 2, 3, 4];

const TIER_META: Record<MasteryTier, { label: string; subtitle: string }> = {
  1: { label: 'Tier I · Foundation', subtitle: 'Core discipline & court baseline' },
  2: { label: 'Tier II · Adept Branches', subtitle: 'Three specialized paths of statecraft' },
  3: { label: 'Tier III · Master Specializations', subtitle: 'Proven deeds & seasoned doctrine' },
  4: { label: 'Tier IV · Grandmaster Capstone', subtitle: 'Lifetime sovereign legacy' },
};

const DOMAIN_META: Record<
  LifestyleDomain,
  { label: string; icon: React.ComponentType<{ className?: string }> }
> = {
  Martial: { label: 'Martial Command', icon: Swords },
  Stewardship: { label: 'Royal Stewardship', icon: Coins },
  Intrigue: { label: 'Court Intrigue', icon: Eye },
  Diplomacy: { label: 'State Diplomacy', icon: HeartHandshake },
  Learning: { label: 'Scholarly Learning', icon: BookOpen },
};

function resolveInitialDomain(focus?: Character['lifestyleFocus']): LifestyleDomain {
  return DOMAINS.includes(focus as LifestyleDomain) ? (focus as LifestyleDomain) : 'Martial';
}

export const LifestylePerksModal: React.FC<LifestylePerksModalProps> = ({
  isOpen,
  onClose,
  world,
  monarch,
  onUpdateWorld,
}) => {
  const [domain, setDomain] = useState<LifestyleDomain>(() =>
    resolveInitialDomain(monarch.lifestyleFocus)
  );
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (isOpen) {
      setDomain(resolveInitialDomain(monarch.lifestyleFocus));
      setFeedback(null);
      setShowBreakdown(false);
    }
  }, [isOpen, monarch.id, monarch.lifestyleFocus]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  if (!isOpen) return null;

  const liveMonarch =
    world.characters.find((c) => c.id === monarch.id && c.isAlive !== false) || monarch;
  const isForeignMonarch =
    world.appMode !== 'builder' &&
    Boolean(world.playerRealmId) &&
    liveMonarch.realmId !== world.playerRealmId;

  const lifestyleState = ensureCharacterLifestyle(liveMonarch, world.currentYear);
  const activeFocus: LifestyleDomain =
    lifestyleState?.activeDomain || (liveMonarch.lifestyleFocus as LifestyleDomain) || 'Diplomacy';
  const unlocked = lifestyleState?.masteries || liveMonarch.lifestylePerks || [];
  const xp = Math.round(liveMonarch.lifestyleXp ?? 0);
  const domainXp = Math.round(lifestyleState?.domainXp?.[domain] ?? xp);
  const completedAmbitions = liveMonarch.completedAmbitions || [];
  const capable = isCharacterCapableForMastery(liveMonarch);

  const monarchRealm = world.realms.find((r) => r.id === liveMonarch.realmId);
  const xpBreakdown = computeLifestyleXpBreakdown(liveMonarch, monarchRealm, world, domain);
  const isViewingActiveFocus = domain === activeFocus;
  const effectiveDomainRate = isViewingActiveFocus
    ? xpBreakdown.monthlyRate
    : Math.round(xpBreakdown.monthlyRate * 0.15 * 100) / 100;

  const focusChangedYear = lifestyleState?.focusChangedYear ?? liveMonarch.lastLifestyleFocusYear;
  const focusCooldownRemaining =
    focusChangedYear !== undefined
      ? Math.max(0, FOCUS_SWITCH_COOLDOWN_YEARS - (world.currentYear - focusChangedYear))
      : 0;

  const realmEffective = monarchRealm ? getRealmEffectiveMasteries(monarchRealm, world) : null;
  const realmModifiers = monarchRealm ? getRealmLifestyleModifierSummary(monarchRealm, world) : [];
  const councilPolitics = monarchRealm
    ? evaluateRealmCouncilPolitics(monarchRealm, world)
    : null;
  const realmScholars = (world.courtScholars || []).filter(
    (s) => s.realmId === liveMonarch.realmId
  );

  const notify = (msg: string) => {
    setFeedback(msg);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setFeedback(null);
      timerRef.current = null;
    }, 4500);
  };

  const handleSetFocus = (targetDomain: LifestyleDomain) => {
    if (isForeignMonarch) return;
    const updated = cloneWorldState(world);
    const targetChar = updated.characters.find(
      (c) => c.id === liveMonarch.id && c.isAlive !== false
    );
    if (!targetChar) return;
    const res = setCharacterLifestyleFocus(targetChar, targetDomain, updated);
    if (res.success) {
      onUpdateWorld(updated);
    }
    notify(res.summary);
  };

  const handleUnlockMastery = (masteryId: string) => {
    if (isForeignMonarch) return;
    const updated = cloneWorldState(world);
    const targetChar = updated.characters.find(
      (c) => c.id === liveMonarch.id && c.isAlive !== false
    );
    if (!targetChar) return;
    const res = unlockMasteryForCharacter(targetChar, masteryId, updated);
    if (res.success) {
      onUpdateWorld(updated);
    }
    notify(res.summary);
  };

  const handleSelectAmbition = (ambitionId: string) => {
    if (isForeignMonarch) return;
    const updated = cloneWorldState(world);
    const targetChar = updated.characters.find(
      (c) => c.id === liveMonarch.id && c.isAlive !== false
    );
    if (!targetChar) return;
    const res = LifestylePerksEngine.setMonarchAmbition(targetChar, ambitionId) as {
      success?: boolean;
      summary: string;
    };
    if (res.success !== false) {
      onUpdateWorld(updated);
    }
    notify(res.summary);
  };

  const domainMasteries = MASTERY_CATALOG.filter((m) => m.domain === domain);
  const domainUnlockedCount = domainMasteries.filter((m) => unlocked.includes(m.id)).length;
  const domainMasteryStatuses = new Map(
    domainMasteries.map((m) => [m.id, getMasteryUnlockStatus(liveMonarch, m, world)])
  );

  // Pick next milestone mastery (lowest-tier locked node whose prereqs are met, or lowest-tier locked)
  const nextMilestone =
    domainMasteries.find((m) => {
      const st = domainMasteryStatuses.get(m.id);
      return st && !st.unlocked && st.reqMet;
    }) || domainMasteries.find((m) => !unlocked.includes(m.id));
  const nextStatus = nextMilestone ? domainMasteryStatuses.get(nextMilestone.id) : undefined;

  const recentDeeds = (lifestyleState?.deedsLog || []).slice(0, 5);

  const modalNode = (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-4 select-none"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="lifestyle-modal-title"
        className="w-full max-w-5xl max-h-[90vh] flex flex-col bg-stone-950 border border-stone-800 rounded-xl shadow-2xl overflow-hidden text-stone-100"
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-stone-800 flex items-center justify-between gap-4 bg-stone-900/70">
          <div className="min-w-0">
            <h2
              id="lifestyle-modal-title"
              className="text-base font-serif font-bold text-amber-200 truncate"
            >
              {liveMonarch.name} — Lifestyle &amp; Learning Tree
            </h2>
            <div className="text-xs text-stone-400 font-mono tabular-nums mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="text-amber-300">Focus: {activeFocus}</span>
              <span>·</span>
              <span>Pool XP: {xp}</span>
              <span>·</span>
              <span>{domain} XP: {domainXp}</span>
              <span>·</span>
              <span>
                Mastered: {unlocked.length}/{MASTERY_CATALOG.length}
              </span>
              <span>·</span>
              <span>Age {liveMonarch.age}</span>
              {!capable && (
                <span className="text-rose-400 font-semibold">· Captive / Incapacitated</span>
              )}
            </div>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="p-2 rounded-lg text-stone-400 hover:text-white hover:bg-stone-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Domain Tabs */}
        <div className="px-5 py-2.5 border-b border-stone-800 flex flex-wrap items-center justify-between gap-2 bg-stone-950">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-stone-900 rounded-lg border border-stone-800/80">
            {DOMAINS.map((b) => {
              const Icon = DOMAIN_META[b].icon;
              const list = MASTERY_CATALOG.filter((m) => m.domain === b);
              const count = list.filter((m) => unlocked.includes(m.id)).length;
              const isFocus = b === activeFocus;
              const pct = Math.round((count / list.length) * 100);
              return (
                <button
                  key={b}
                  type="button"
                  onClick={() => setDomain(b)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium cursor-pointer flex flex-col gap-1 transition-colors ${
                    domain === b
                      ? 'bg-amber-600 text-white'
                      : 'text-stone-400 hover:text-stone-200 hover:bg-stone-800/60'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <Icon className="w-3.5 h-3.5" />
                    <span>{b}</span>
                    {isFocus && (
                      <span
                        title="Active Study Focus"
                        className={`w-1.5 h-1.5 rounded-full ${
                          domain === b ? 'bg-amber-100' : 'bg-amber-400'
                        }`}
                      />
                    )}
                    <span
                      className={`font-mono text-[10px] tabular-nums ${
                        domain === b ? 'text-amber-100' : 'text-stone-500'
                      }`}
                    >
                      {count}/{list.length}
                    </span>
                  </div>
                  <div className="w-full h-1 rounded-full bg-black/30 overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        domain === b ? 'bg-amber-100' : 'bg-emerald-500/80'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
          {feedback && (
            <span role="status" className="text-xs text-amber-300 font-medium">
              {feedback}
            </span>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {isForeignMonarch && (
            <div className="p-3 rounded-lg bg-stone-900 border border-amber-700/40 text-xs text-amber-200/90">
              Inspecting foreign ruler {liveMonarch.name}. Switch Playing As in the top bar (or use
              Observer mode) to change study focus or unlock masteries.
            </div>
          )}

          {/* Active Study Progress Bar & XP Rate Breakdown */}
          <div className="p-4 rounded-xl bg-stone-900/75 border border-stone-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-serif font-bold text-amber-200">
                    {DOMAIN_META[domain].label}
                  </h3>
                  <span className="font-mono text-[11px] text-stone-400 tabular-nums">
                    {domainUnlockedCount}/{domainMasteries.length} Mastered
                  </span>
                  {isViewingActiveFocus ? (
                    <span className="text-[11px] font-medium text-emerald-300 flex items-center gap-1">
                      <Sparkles className="w-3 h-3" /> Active Focus
                    </span>
                  ) : (
                    <span className="text-[11px] font-medium text-stone-400">
                      Passive Trickle (15% pace)
                    </span>
                  )}
                </div>
                {nextMilestone && nextStatus ? (
                  <p className="text-xs text-stone-400">
                    Next milestone: <span className="text-stone-200 font-medium">{nextMilestone.name}</span>{' '}
                    (Tier {nextMilestone.tier}) ·{' '}
                    <span className="font-mono text-amber-300 tabular-nums">
                      {nextStatus.etaLabel}
                    </span>
                  </p>
                ) : (
                  <p className="text-xs text-emerald-300">
                    All masteries in {DOMAIN_META[domain].label} have been unlocked.
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2">
                <div className="text-right font-mono tabular-nums">
                  <div className="text-xs font-semibold text-amber-300">
                    +{effectiveDomainRate.toFixed(2)} XP/mo
                  </div>
                  <div className="text-[10px] text-stone-400">
                    +{(effectiveDomainRate * 12).toFixed(1)} XP/yr
                  </div>
                </div>
                {!isViewingActiveFocus && (
                  <button
                    type="button"
                    disabled={isForeignMonarch || focusCooldownRemaining > 0 || !capable}
                    onClick={() => handleSetFocus(domain)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      !isForeignMonarch && focusCooldownRemaining <= 0 && capable
                        ? 'bg-amber-600 hover:bg-amber-500 text-white cursor-pointer'
                        : 'bg-stone-800 text-stone-500 cursor-not-allowed'
                    }`}
                  >
                    {focusCooldownRemaining > 0
                      ? `Focus CD (${focusCooldownRemaining}y)`
                      : 'Set Active Focus'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowBreakdown((v) => !v)}
                  className="px-2.5 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-xs text-stone-300 flex items-center gap-1 cursor-pointer"
                >
                  <span>Modifiers</span>
                  {showBreakdown ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            {/* Domain Milestone Progress Bar */}
            {nextMilestone && nextStatus && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                  <span className="text-stone-400">
                    Progress to {nextMilestone.name}
                  </span>
                  <span className="text-stone-200">
                    {nextStatus.xpCurrent} / {nextStatus.xpCost} XP ({nextStatus.xpPercent}%)
                  </span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-stone-950 border border-stone-800 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      nextStatus.canUnlock
                        ? 'bg-emerald-500'
                        : nextStatus.xpPercent >= 100
                        ? 'bg-sky-500'
                        : 'bg-amber-500'
                    }`}
                    style={{ width: `${nextStatus.xpPercent}%` }}
                  />
                </div>
              </div>
            )}

            {/* Expandable Modifier Breakdown */}
            {showBreakdown && (
              <div className="pt-3 border-t border-stone-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {xpBreakdown.factors.map((fac, idx) => (
                  <div
                    key={`${fac.label}_${idx}`}
                    className="px-2.5 py-1.5 rounded-md bg-stone-950/70 border border-stone-800/80 flex items-center justify-between gap-2 text-[11px]"
                  >
                    <span className="text-stone-300 truncate">{fac.label}</span>
                    <span
                      className={`font-mono tabular-nums shrink-0 ${
                        fac.kind === 'penalty' || fac.delta < 0
                          ? 'text-rose-400'
                          : fac.kind === 'base'
                          ? 'text-stone-300'
                          : 'text-emerald-400'
                      }`}
                    >
                      {fac.kind === 'mult'
                        ? `${fac.delta >= 0 ? '+' : ''}${fac.delta}%`
                        : `${fac.delta >= 0 ? '+' : ''}${fac.delta.toFixed(2)}/mo`}
                    </span>
                  </div>
                ))}
                {!isViewingActiveFocus && (
                  <div className="px-2.5 py-1.5 rounded-md bg-stone-950/70 border border-amber-800/40 flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-amber-300/90">Non-Focus Domain</span>
                    <span className="font-mono text-amber-300 tabular-nums">×0.15</span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Active Realm-Wide Modifier Summary */}
          {realmModifiers.length > 0 && (
            <div className="p-3 rounded-lg bg-stone-900/50 border border-stone-800/80 space-y-2">
              <div className="text-[10px] uppercase font-bold tracking-wider text-stone-400">
                Active Realm Modifiers (Sovereign + Council 50% + Scholars 35%)
              </div>
              <div className="flex flex-wrap gap-2">
                {realmModifiers.map((mod) => (
                  <div
                    key={mod.label}
                    className="px-2.5 py-1 rounded-md bg-stone-950 border border-stone-800 text-[11px] flex items-center gap-1.5"
                  >
                    <span className="text-stone-400">{mod.label}:</span>
                    <span className="font-mono font-semibold text-emerald-300 tabular-nums">
                      {mod.value}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 4-Tier Visual Progression Tree */}
          <div className="space-y-4">
            {TIERS.map((tier, tierIdx) => {
              const tierNodes = domainMasteries.filter((m) => m.tier === tier);
              if (tierNodes.length === 0) return null;
              const meta = TIER_META[tier];
              const cdYears = TIER_COOLDOWN_YEARS[tier];

              return (
                <div key={tier} className="space-y-2">
                  {tierIdx > 0 && (
                    <div className="flex justify-center py-0.5">
                      <div className="w-px h-4 bg-stone-700" />
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs uppercase font-bold tracking-wider text-amber-400">
                        {meta.label}
                      </span>
                      <span className="text-[11px] text-stone-500 hidden sm:inline">
                        — {meta.subtitle}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-stone-400 tabular-nums flex items-center gap-2">
                      <span>Cost: {TIER_XP_COSTS[tier]} XP</span>
                      {cdYears > 0 && (
                        <>
                          <span>·</span>
                          <span>Min {cdYears}y consolidation</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div
                    className={`grid gap-3 ${
                      tierNodes.length === 1
                        ? 'grid-cols-1 max-w-xl mx-auto'
                        : 'grid-cols-1 md:grid-cols-3'
                    }`}
                  >
                    {tierNodes.map((mastery) => {
                      const status = domainMasteryStatuses.get(mastery.id)!;
                      const effectiveness = getMasteryEffectivenessFactor(liveMonarch, mastery.id);
                      const councilStrength = realmEffective?.strength(mastery.id) || 0;

                      return (
                        <div
                          key={mastery.id}
                          className={`p-3.5 rounded-xl border flex flex-col justify-between gap-3 transition-colors ${
                            status.unlocked
                              ? 'bg-emerald-950/25 border-emerald-700/60'
                              : status.canUnlock
                              ? 'bg-amber-950/25 border-amber-600/70'
                              : councilStrength > 0
                              ? 'bg-sky-950/20 border-sky-800/50'
                              : 'bg-stone-900 border-stone-800'
                          }`}
                        >
                          <div className="space-y-1.5">
                            <div className="flex items-start justify-between gap-2">
                              <div className="text-sm font-semibold text-stone-100 leading-snug">
                                {mastery.name}
                              </div>
                              {status.unlocked ? (
                                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                              ) : !status.reqMet ? (
                                <Lock className="w-3.5 h-3.5 text-stone-500 shrink-0 mt-1" />
                              ) : (
                                <Clock className="w-3.5 h-3.5 text-amber-400/80 shrink-0 mt-1" />
                              )}
                            </div>

                            <p className="text-xs text-stone-400 leading-relaxed">
                              {mastery.description}
                            </p>

                            {!status.unlocked && status.reqNames.length > 0 && (
                              <p
                                className={`text-[11px] ${
                                  status.reqMet ? 'text-emerald-400/80' : 'text-stone-500'
                                }`}
                              >
                                Requires {status.reqMode === 'any' ? 'any 1 of' : ''}:{' '}
                                {status.reqNames.join(status.reqMode === 'any' ? ' / ' : ', ')}
                              </p>
                            )}

                            {!status.unlocked && mastery.deedHint && (
                              <p
                                className={`text-[11px] ${
                                  status.deedMet ? 'text-emerald-400/90' : 'text-amber-300/80'
                                }`}
                              >
                                Deed: {mastery.deedHint} {status.deedMet ? '(Met)' : '(Pending)'}
                              </p>
                            )}

                            {!status.unlocked && councilStrength > 0 && (
                              <p className="text-[11px] text-sky-300">
                                Active via Council / Scholar ({Math.round(councilStrength * 100)}%)
                              </p>
                            )}
                          </div>

                          <div className="space-y-2 pt-2 border-t border-stone-800/70">
                            {!status.unlocked && (
                              <div className="space-y-1">
                                <div className="flex items-center justify-between text-[10px] font-mono tabular-nums">
                                  <span className="text-stone-400">
                                    {status.xpCurrent}/{status.xpCost} XP ({status.xpPercent}%)
                                  </span>
                                  <span
                                    className={
                                      status.canUnlock
                                        ? 'text-emerald-300 font-semibold'
                                        : status.cooldownRemainingYears > 0
                                        ? 'text-sky-300'
                                        : 'text-amber-300/90'
                                    }
                                  >
                                    {status.etaLabel}
                                  </span>
                                </div>
                                <div className="w-full h-1.5 rounded-full bg-stone-950 overflow-hidden">
                                  <div
                                    className={`h-full transition-all ${
                                      status.canUnlock
                                        ? 'bg-emerald-500'
                                        : status.cooldownRemainingYears > 0 && status.xpPercent >= 100
                                        ? 'bg-sky-500'
                                        : 'bg-amber-500/85'
                                    }`}
                                    style={{ width: `${status.xpPercent}%` }}
                                  />
                                </div>
                              </div>
                            )}

                            {status.unlocked ? (
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-medium text-emerald-300">Mastered</span>
                                <span className="text-[10px] font-mono text-stone-400 tabular-nums">
                                  {Math.round(effectiveness * 100)}% Active
                                </span>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={isForeignMonarch || !status.canUnlock}
                                onClick={() => handleUnlockMastery(mastery.id)}
                                className={`w-full py-1.5 rounded-lg text-xs font-semibold tabular-nums transition-colors ${
                                  !isForeignMonarch && status.canUnlock
                                    ? 'bg-amber-600 hover:bg-amber-500 text-white cursor-pointer'
                                    : 'bg-stone-800 text-stone-500 cursor-not-allowed'
                                }`}
                              >
                                {status.cooldownRemainingYears > 0 && status.xpCurrent >= status.xpCost
                                  ? `Consolidating (${status.cooldownRemainingYears}y left)`
                                  : `Unlock (${mastery.xpCost} XP)`}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Council Delegation, Meritocracy Friction & Court Scholars */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-stone-800">
            <div className="p-3.5 rounded-lg bg-stone-900/70 border border-stone-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="text-xs uppercase font-bold tracking-wider text-amber-400 flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>Council Delegation &amp; Birthright</span>
                </h4>
                {councilPolitics && (
                  <span className="text-[11px] font-mono text-stone-300 tabular-nums">
                    +{councilPolitics.adminEfficiencyBonusPct}% Admin
                  </span>
                )}
              </div>
              {councilPolitics ? (
                <div className="space-y-1.5 text-xs text-stone-300">
                  <div className="flex justify-between font-mono text-[11px]">
                    <span className="text-stone-400">Meritocratic Commoner Seats:</span>
                    <span className="text-sky-300">{councilPolitics.meritocraticCouncilors}</span>
                  </div>
                  <div className="flex justify-between font-mono text-[11px]">
                    <span className="text-stone-400">Snubbed High Dukes:</span>
                    <span
                      className={
                        councilPolitics.snubbedDukes > 0 ? 'text-rose-300' : 'text-emerald-300'
                      }
                    >
                      {councilPolitics.snubbedDukes}
                    </span>
                  </div>
                  <div className="flex justify-between font-mono text-[11px]">
                    <span className="text-stone-400">Aristocratic Friction:</span>
                    <span
                      className={
                        councilPolitics.aristocraticFrictionScore >= 12
                          ? 'text-rose-400 font-semibold'
                          : 'text-stone-300'
                      }
                    >
                      {councilPolitics.aristocraticFrictionScore}/40
                    </span>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-stone-500">No active council roster recorded.</p>
              )}
              {realmEffective && realmEffective.activeContributors.length > 0 && (
                <div className="pt-2 border-t border-stone-800 space-y-1">
                  <div className="text-[10px] uppercase tracking-wider text-stone-400">
                    Active Mastery Contributors
                  </div>
                  {realmEffective.activeContributors.slice(0, 5).map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between text-[11px] text-stone-300"
                    >
                      <span className="truncate">
                        {c.name} ({c.role})
                      </span>
                      <span className="font-mono text-amber-300 shrink-0 tabular-nums">
                        {Math.round(c.factor * 100)}% · {c.masteries.length}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="p-3.5 rounded-lg bg-stone-900/70 border border-stone-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="text-xs uppercase font-bold tracking-wider text-sky-400 flex items-center gap-1.5">
                  <GraduationCap className="w-3.5 h-3.5" />
                  <span>Retained Court Scholars ({realmScholars.length})</span>
                </h4>
                <span className="text-[11px] font-mono text-stone-400 tabular-nums">
                  {realmScholars.reduce((s, x) => s + (x.annualStipend || 0), 0).toFixed(1)}g/yr
                </span>
              </div>
              {realmScholars.length > 0 ? (
                <div className="space-y-2">
                  {realmScholars.map((sch) => (
                    <div
                      key={sch.id}
                      className="p-2 rounded bg-stone-950/70 border border-stone-800/80 text-xs space-y-0.5"
                    >
                      <div className="flex items-center justify-between font-semibold text-stone-100">
                        <span>{sch.name}</span>
                        <span className="font-mono text-[11px] text-amber-300 tabular-nums">
                          {sch.annualStipend.toFixed(0)}g/yr
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-stone-400 font-mono">
                        <span>
                          {sch.discipline} · Learning {sch.learning}
                        </span>
                        <span
                          className={
                            sch.unpaidYears >= 1 ? 'text-rose-400 font-semibold' : 'text-emerald-300'
                          }
                        >
                          {sch.unpaidYears >= 1
                            ? `Unpaid ${sch.unpaidYears}y (Poach Risk)`
                            : `Loyalty ${sch.loyalty}`}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-stone-500">
                  No Court Scholars retained yet; solvent courts attract magisters on the annual turn.
                </p>
              )}
              {recentDeeds.length > 0 && (
                <div className="pt-2 border-t border-stone-800 space-y-1">
                  <div className="text-[10px] uppercase tracking-wider text-stone-400">
                    Recent Recorded Deeds
                  </div>
                  {recentDeeds.map((d, idx) => (
                    <div key={`${d.year}_${idx}`} className="text-[11px] text-stone-400 truncate">
                      <span className="font-mono text-amber-300/80">{d.year} AC</span> · {d.deed} (+
                      {d.xp} XP)
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Sovereign Ambitions */}
          <div className="space-y-2.5 pt-3 border-t border-stone-800">
            <h3 className="text-xs uppercase font-bold tracking-wider text-amber-400 flex items-center gap-1.5">
              <Compass className="w-3.5 h-3.5" />
              <span>Sovereign Ambition Objective</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {LIFESTYLE_AMBITIONS.map((amb) => {
                const isActive = liveMonarch.activeAmbition === amb.id;
                const isCompleted = completedAmbitions.includes(amb.id);
                return (
                  <div
                    key={amb.id}
                    className={`p-3 rounded-lg border space-y-2 ${
                      isCompleted
                        ? 'bg-emerald-950/25 border-emerald-800/50'
                        : isActive
                        ? 'bg-amber-950/30 border-amber-700/60'
                        : 'bg-stone-900 border-stone-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-stone-100">{amb.name}</span>
                      <span className="text-[11px] text-stone-400 font-mono">{amb.branch}</span>
                    </div>
                    <p className="text-[11px] text-stone-400">{amb.description}</p>
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[11px] text-amber-300 font-mono tabular-nums">
                        +{amb.rewardPrestige} Prestige · +{amb.rewardXp} XP
                      </span>
                      {isCompleted ? (
                        <span className="text-[11px] font-medium text-emerald-300 flex items-center gap-1">
                          <Award className="w-3 h-3" /> Completed
                        </span>
                      ) : isActive ? (
                        <span className="text-[11px] font-medium text-amber-300">Active</span>
                      ) : (
                        <button
                          type="button"
                          disabled={isForeignMonarch}
                          onClick={() => handleSelectAmbition(amb.id)}
                          className={`px-2.5 py-1 rounded text-[11px] font-medium ${
                            isForeignMonarch
                              ? 'bg-stone-800/50 text-stone-500 cursor-not-allowed'
                              : 'bg-stone-800 hover:bg-stone-700 text-stone-200 cursor-pointer'
                          }`}
                        >
                          Select Ambition
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-stone-800 bg-stone-900/50 flex items-center justify-between gap-2">
          <span className="text-[11px] text-stone-500 font-mono">
            4-Tier Progression · {TIER_XP_COSTS[1]} / {TIER_XP_COSTS[2]} / {TIER_XP_COSTS[3]} / {TIER_XP_COSTS[4]} XP
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-stone-800 hover:bg-stone-700 text-xs font-medium text-stone-200 cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
};