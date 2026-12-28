import React from 'react';
import { Crown, Eye, Map as MapIcon, X, Check, ArrowRight } from 'lucide-react';
import { FirstStepsProgress } from '../../utils/uxPreferences';

interface OnboardingPromptProps {
  visible: boolean;
  onChooseRuler: () => void;
  onChooseObserver: () => void;
  onChooseBuilder: () => void;
  onDismiss: () => void;
}

export const OnboardingPrompt: React.FC<OnboardingPromptProps> = ({
  visible,
  onChooseRuler,
  onChooseObserver,
  onChooseBuilder,
  onDismiss,
}) => {
  if (!visible) return null;

  return (
    <div
      role="region"
      aria-label="Choose your playstyle"
      className="fixed bottom-16 left-1/2 -translate-x-1/2 z-[45] w-[calc(100vw-24px)] max-w-[660px] rounded-2xl border border-white/[0.12] bg-stone-950/95 backdrop-blur-xl shadow-2xl px-5 py-4 text-stone-100"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-cinzel text-sm sm:text-base font-semibold text-amber-100">
            Choose Your Path
          </h2>
          <p className="text-xs text-stone-400 mt-0.5">
            Switch anytime from the realm badge or top menu.
          </p>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss welcome prompt"
          className="p-1 rounded-lg text-stone-500 hover:text-stone-200 hover:bg-white/[0.05] cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="mt-3.5 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <button
          type="button"
          onClick={onChooseRuler}
          className="flex flex-col items-start gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/[0.08] hover:bg-amber-500/[0.14] px-3.5 py-3 text-left transition-colors cursor-pointer"
        >
          <Crown className="w-4 h-4 text-amber-400" />
          <span className="text-xs font-semibold text-amber-100">Rule a Realm</span>
          <span className="text-[11px] text-stone-400 leading-snug">
            Auto-pauses on wars, court decisions, and succession.
          </span>
        </button>

        <button
          type="button"
          onClick={onChooseObserver}
          className="flex flex-col items-start gap-1.5 rounded-xl border border-white/[0.08] bg-stone-900/70 hover:bg-stone-900 px-3.5 py-3 text-left transition-colors cursor-pointer"
        >
          <Eye className="w-4 h-4 text-sky-400" />
          <span className="text-xs font-semibold text-stone-100">Observe &amp; Read</span>
          <span className="text-[11px] text-stone-400 leading-snug">
            Smooth time flow with non-blocking chronicle notices.
          </span>
        </button>

        <button
          type="button"
          onClick={onChooseBuilder}
          className="flex flex-col items-start gap-1.5 rounded-xl border border-white/[0.08] bg-stone-900/70 hover:bg-stone-900 px-3.5 py-3 text-left transition-colors cursor-pointer"
        >
          <MapIcon className="w-4 h-4 text-emerald-400" />
          <span className="text-xs font-semibold text-stone-100">Shape the Map</span>
          <span className="text-[11px] text-stone-400 leading-snug">
            Edit terrain, borders, rivers, and settlements freely.
          </span>
        </button>
      </div>
    </div>
  );
};

interface FirstStepsChecklistProps {
  visible: boolean;
  realmName: string;
  progress: FirstStepsProgress;
  onOpenBudget: () => void;
  onInspectCapital: () => void;
  onOpenDecision: () => void;
  onDismiss: () => void;
}

export const FirstStepsChecklist: React.FC<FirstStepsChecklistProps> = ({
  visible,
  realmName,
  progress,
  onOpenBudget,
  onInspectCapital,
  onOpenDecision,
  onDismiss,
}) => {
  if (!visible) return null;

  const steps = [
    {
      key: 'budget',
      label: 'Review Royal Budget',
      done: progress.reviewedBudget,
      onClick: onOpenBudget,
    },
    {
      key: 'capital',
      label: 'Inspect Your Capital',
      done: progress.inspectedCapital,
      onClick: onInspectCapital,
    },
    {
      key: 'decision',
      label: 'Open a Court Decision',
      done: progress.resolvedDecision,
      onClick: onOpenDecision,
    },
  ];
  const doneCount = steps.filter((s) => s.done).length;

  return (
    <div className="hidden sm:block fixed bottom-16 left-3 z-[35] w-60 rounded-xl border border-white/[0.1] bg-stone-950/94 backdrop-blur-xl shadow-2xl p-3.5 text-xs">
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/[0.08]">
        <div className="min-w-0">
          <p className="font-cinzel text-[11px] font-semibold text-amber-200 truncate">
            First Steps · {realmName}
          </p>
          <p className="font-mono text-[10px] tabular-nums text-stone-500">
            {doneCount}/3 completed
          </p>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss first steps"
          className="p-0.5 text-stone-500 hover:text-stone-200 cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="mt-2 space-y-1">
        {steps.map((s) => (
          <button
            key={s.key}
            type="button"
            onClick={s.onClick}
            className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg hover:bg-white/[0.05] text-left transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2 min-w-0">
              <span
                className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 border ${
                  s.done
                    ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-300'
                    : 'border-white/[0.15] text-transparent'
                }`}
              >
                <Check className="w-2.5 h-2.5" />
              </span>
              <span className={`truncate ${s.done ? 'text-stone-500 line-through' : 'text-stone-200'}`}>
                {s.label}
              </span>
            </span>
            {!s.done && <ArrowRight className="w-3 h-3 text-stone-500 shrink-0" />}
          </button>
        ))}
      </div>
    </div>
  );
};
