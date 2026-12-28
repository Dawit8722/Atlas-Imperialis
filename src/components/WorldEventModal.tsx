import React, { useEffect, useMemo, useState } from 'react';
import { Dices, CheckCircle2, AlertTriangle, Sparkles } from 'lucide-react';
import { PendingWorldEvent, WorldState } from '../types/world';
import { DiceRollResult, rollDiceCheck } from '../engine/diceEngine';
import { computeWorldEventChoiceCheck } from '../engine/naturalEventsEngine';

interface WorldEventModalProps {
  event: PendingWorldEvent | null;
  world?: WorldState;
  onSelectChoice: (eventId: string, choiceId: string, preRolled?: DiceRollResult) => void;
  onDeferToCouncil: (eventId: string) => void;
}

export const WorldEventModal: React.FC<WorldEventModalProps> = ({
  event,
  world,
  onSelectChoice,
  onDeferToCouncil,
}) => {
  const [selectedChoiceId, setSelectedChoiceId] = useState<string | null>(null);
  const [rolledResult, setRolledResult] = useState<{
    choiceId: string;
    choiceLabel: string;
    choiceSummary: string;
    consequencesLabel: string;
    roll: DiceRollResult;
    matchedTraits: string[];
    traitBonus: number;
  } | null>(null);

  useEffect(() => {
    setSelectedChoiceId(null);
    setRolledResult(null);
  }, [event?.id]);

  const monarch = useMemo(() => {
    if (!event || !world) return undefined;
    const realm = world.realms?.find((r) => r.id === event.realmId);
    return world.characters?.find((c) => c.id === (event.actorId || realm?.rulerId));
  }, [event, world]);

  if (!event) return null;

  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];
  const monthLabel = monthNames[((event.month || 1) - 1) % 12] || 'January';

  const handleRollSelected = () => {
    const chosen = event.choices.find((c) => c.id === selectedChoiceId);
    if (!chosen) return;
    const check = computeWorldEventChoiceCheck(event, chosen, monarch);
    const roll = rollDiceCheck({
      sides: 10,
      count: 2,
      modifier: check.totalModifier,
      statName: check.traitBonus > 0 ? `${check.statName} + Trait` : check.statName,
      dc: check.dc,
      rollMode: check.rollMode,
    });
    setRolledResult({
      choiceId: chosen.id,
      choiceLabel: chosen.label,
      choiceSummary: chosen.summary,
      consequencesLabel: chosen.consequencesLabel,
      roll,
      matchedTraits: check.matchedTraits,
      traitBonus: check.traitBonus,
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="world-event-title"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
    >
      <div className="w-full max-w-2xl bg-[#141210] border border-stone-700/80 shadow-2xl text-stone-100 max-h-[90vh] flex flex-col">
        {/* Curatorial Editorial Header */}
        <div className="px-7 pt-6 pb-5 border-b border-stone-800 shrink-0">
          <p className="text-[11px] uppercase tracking-[0.22em] font-sans text-stone-400">
            {event.realmName} · {monthLabel} {event.year} AC · {event.season} · {event.category}
          </p>
          <h2
            id="world-event-title"
            className="mt-2 font-cinzel text-2xl sm:text-[28px] font-semibold tracking-tight text-[#F3EFE6] leading-snug"
          >
            {event.title}
          </h2>
          {(event.actorName || event.burgName) && (
            <p className="mt-1.5 text-xs font-sans text-amber-300/85 tracking-wide">
              {event.actorName ? `Before ${event.actorName}` : 'Chancery Dispatch'}
              {event.burgName ? ` · Seat of ${event.burgName}` : ''}
            </p>
          )}
        </div>

        {/* Scrollable Body + Choices / Roll Outcome */}
        <div className="overflow-y-auto flex-1">
          <div className="px-7 py-5 border-b border-stone-800">
            <p className="text-sm sm:text-[15px] font-serif leading-relaxed text-stone-300 first-letter:text-4xl first-letter:font-cinzel first-letter:font-semibold first-letter:float-left first-letter:mr-2.5 first-letter:leading-none first-letter:text-amber-300">
              {event.description}
            </p>
          </div>

          {rolledResult ? (
            <div className="px-7 py-5 space-y-4">
              <div className="p-4 border border-amber-600/50 bg-stone-900/80 space-y-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Dices className="w-4 h-4 text-amber-400 shrink-0" />
                    <span className="text-[11px] font-sans uppercase tracking-[0.18em] text-amber-300 font-semibold">
                      Fate Check · {rolledResult.roll.diceLabel} + {rolledResult.roll.statName}
                    </span>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 text-[11px] font-sans font-semibold uppercase tracking-wider border ${
                      rolledResult.roll.tier === 'critical_success'
                        ? 'bg-emerald-950/80 border-emerald-600/60 text-emerald-300'
                        : rolledResult.roll.tier === 'success'
                        ? 'bg-sky-950/80 border-sky-600/60 text-sky-300'
                        : rolledResult.roll.tier === 'partial'
                        ? 'bg-amber-950/80 border-amber-600/60 text-amber-300'
                        : 'bg-rose-950/80 border-rose-600/60 text-rose-300'
                    }`}
                  >
                    {rolledResult.roll.tierLabel}
                  </span>
                </div>

                {rolledResult.traitBonus > 0 && (
                  <div className="flex items-center gap-2 px-3 py-1.5 border border-emerald-700/50 bg-emerald-950/35 text-xs text-emerald-300">
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Trait Synergy (+{rolledResult.traitBonus}
                      {rolledResult.roll.rollMode === 'advantage' ? ' · Advantage' : ''}):{' '}
                      <strong>{rolledResult.matchedTraits.join(', ')}</strong>
                    </span>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-4 p-3.5 border border-stone-800 bg-stone-950/85">
                  <div className="flex items-center gap-2">
                    {rolledResult.roll.rolls.map((face, i) => (
                      <div
                        key={i}
                        className="w-10 h-10 bg-stone-900 border-2 border-amber-500/70 flex items-center justify-center text-lg font-bold font-mono tabular-nums text-amber-200"
                      >
                        {face}
                      </div>
                    ))}
                    {rolledResult.roll.droppedRolls && rolledResult.roll.droppedRolls.length > 0 && (
                      <div
                        className="w-8 h-8 bg-stone-950 border border-stone-700 flex items-center justify-center text-xs font-mono tabular-nums text-stone-500 line-through"
                        title="Dropped lowest die (Advantage)"
                      >
                        {rolledResult.roll.droppedRolls[0]}
                      </div>
                    )}
                  </div>
                  <div className="text-sm font-mono tabular-nums text-stone-300">
                    <span className="text-stone-400">
                      ({rolledResult.roll.rawSum}) {rolledResult.roll.modifier >= 0 ? '+' : ''}
                      {rolledResult.roll.modifier}
                    </span>
                    <span className="mx-2 text-stone-600">=</span>
                    <span className="text-lg font-bold text-amber-300">{rolledResult.roll.total}</span>
                    <span className="ml-2 text-xs text-stone-400">vs DC {rolledResult.roll.dc}</span>
                  </div>
                </div>

                <div className="flex items-start gap-2.5 p-3 border border-stone-800 bg-stone-950/60 text-xs sm:text-sm text-stone-200 font-serif leading-relaxed">
                  {rolledResult.roll.tier === 'failure' || rolledResult.roll.tier === 'critical_failure' ? (
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div className="font-cinzel text-amber-200 font-semibold mb-0.5">
                      {rolledResult.choiceLabel}
                    </div>
                    <p className="text-stone-300">{rolledResult.choiceSummary}</p>
                    <p className="mt-1.5 text-[11px] font-mono tabular-nums text-stone-400">
                      Expected Baseline: {rolledResult.consequencesLabel} (Scaled to {rolledResult.roll.tierLabel})
                    </p>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="px-7 py-5 space-y-2.5">
              <p className="text-[10px] uppercase tracking-[0.2em] text-stone-500 font-sans mb-2">
                Sovereign Resolutions (Select &amp; Roll 2d10 Fate Check)
              </p>
              {event.choices.map((choice, idx) => {
                const check = computeWorldEventChoiceCheck(event, choice, monarch);
                const modSign = check.totalModifier >= 0 ? `+${check.totalModifier}` : `${check.totalModifier}`;
                const isSelected = selectedChoiceId === choice.id;
                const successChance = Math.round(check.probabilities.successPct);
                return (
                  <button
                    key={choice.id}
                    type="button"
                    onClick={() => setSelectedChoiceId(choice.id)}
                    className={`w-full text-left px-4 py-3.5 border transition-colors cursor-pointer group ${
                      isSelected
                        ? 'border-amber-500 bg-amber-950/35'
                        : 'border-stone-800 bg-stone-900/60 hover:bg-stone-800/80 hover:border-amber-600/60'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-4 flex-wrap">
                      <span
                        className={`font-cinzel text-sm font-semibold transition-colors ${
                          isSelected ? 'text-amber-200' : 'text-stone-100 group-hover:text-amber-200'
                        }`}
                      >
                        {String(idx + 1).padStart(2, '0')} / {choice.label}
                      </span>
                      <span className="text-[11px] font-mono tabular-nums text-stone-300 shrink-0">
                        2d10 {modSign} {check.statName} · DC {check.dc} ·{' '}
                        <span
                          className={
                            successChance >= 65
                              ? 'text-emerald-300'
                              : successChance >= 45
                              ? 'text-amber-300'
                              : 'text-rose-300'
                          }
                        >
                          {successChance}% Success
                        </span>
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-stone-400 leading-relaxed">
                      {choice.summary}
                    </p>
                    <div className="mt-2 flex items-center justify-between gap-2 flex-wrap text-[11px] font-mono tabular-nums">
                      <span className="text-amber-300/90">{choice.consequencesLabel}</span>
                      {check.matchedTraits.length > 0 && (
                        <span className="text-emerald-300/90">
                          Trait Synergy +{check.traitBonus} ({check.matchedTraits.join(', ')})
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer Utility */}
        <div className="px-7 py-4 border-t border-stone-800 flex items-center justify-between gap-4 bg-stone-950/60 shrink-0">
          {rolledResult ? (
            <>
              <span className="text-[11px] font-mono text-stone-400 truncate">
                {rolledResult.roll.summary}
              </span>
              <button
                type="button"
                onClick={() =>
                  onSelectChoice(event.id, rolledResult.choiceId, rolledResult.roll)
                }
                className="px-4 py-2 border border-emerald-600/70 bg-emerald-700 hover:bg-emerald-600 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Seal &amp; Accept Outcome
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onDeferToCouncil(event.id)}
                className="px-3.5 py-1.5 border border-stone-700 bg-stone-900 hover:bg-stone-800 text-xs text-stone-300 hover:text-stone-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Defer to Privy Council
              </button>
              <button
                type="button"
                disabled={!selectedChoiceId}
                onClick={handleRollSelected}
                className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  selectedChoiceId
                    ? 'bg-amber-600 hover:bg-amber-500 text-white cursor-pointer'
                    : 'bg-stone-800 text-stone-500 cursor-not-allowed'
                }`}
              >
                <Dices className="w-3.5 h-3.5" />
                <span>Roll Fate &amp; Enact Decree</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
