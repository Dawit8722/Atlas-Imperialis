import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Info } from 'lucide-react';

export interface TooltipBreakdownLine {
  label: string;
  value: string;
  tone?: 'positive' | 'negative' | 'warning' | 'neutral';
}

export interface RichTooltipContent {
  label: string;
  value?: string;
  summary: string;
  breakdown?: TooltipBreakdownLine[];
  related?: {
    term: string;
    explanation: string;
  };
}

interface RichTooltipProps {
  content: RichTooltipContent;
  children: React.ReactNode;
  placement?: 'bottom' | 'top';
  align?: 'start' | 'center' | 'end';
  delayMs?: number;
  className?: string;
}

const TONE_CLASS: Record<NonNullable<TooltipBreakdownLine['tone']>, string> = {
  positive: 'text-emerald-400',
  negative: 'text-rose-400',
  warning: 'text-amber-300',
  neutral: 'text-stone-200',
};

export const RichTooltip: React.FC<RichTooltipProps> = ({
  content,
  children,
  placement = 'bottom',
  align = 'start',
  delayMs = 150,
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const [showRelated, setShowRelated] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; actualPlacement: 'bottom' | 'top' }>({
    top: 0,
    left: 0,
    actualPlacement: placement,
  });
  const triggerRef = useRef<HTMLSpanElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);
  const openTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  const clearTimers = () => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const popW = popRef.current?.offsetWidth ?? 276;
    const popH = popRef.current?.offsetHeight ?? 140;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 10;

    let actualPlacement: 'bottom' | 'top' = placement;
    if (placement === 'bottom' && rect.bottom + popH + margin > vh && rect.top - popH - margin > 0) {
      actualPlacement = 'top';
    } else if (placement === 'top' && rect.top - popH - margin < 0 && rect.bottom + popH + margin < vh) {
      actualPlacement = 'bottom';
    }

    const top =
      actualPlacement === 'bottom'
        ? Math.min(vh - popH - margin, rect.bottom + 8)
        : Math.max(margin, rect.top - popH - 8);

    let left = rect.left;
    if (align === 'center') left = rect.left + rect.width / 2 - popW / 2;
    else if (align === 'end') left = rect.right - popW;

    left = Math.max(margin, Math.min(vw - popW - margin, left));
    setCoords({ top, left, actualPlacement });
  }, [placement, align]);

  useEffect(() => {
    if (!open) {
      setShowRelated(false);
      return;
    }
    updatePosition();
    const raf = window.requestAnimationFrame(updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    window.addEventListener('resize', updatePosition);
    const onOutside = (e: Event) => {
      const target = e.target as Node | null;
      if (
        triggerRef.current &&
        !triggerRef.current.contains(target) &&
        popRef.current &&
        !popRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('scroll', updatePosition, true);
      window.removeEventListener('resize', updatePosition);
      document.removeEventListener('pointerdown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, showRelated, updatePosition]);

  useEffect(() => () => clearTimers(), []);

  const scheduleOpen = () => {
    clearTimers();
    openTimerRef.current = window.setTimeout(() => setOpen(true), delayMs);
  };

  const scheduleClose = () => {
    clearTimers();
    closeTimerRef.current = window.setTimeout(() => setOpen(false), 120);
  };

  return (
    <>
      <span
        ref={triggerRef}
        onMouseEnter={scheduleOpen}
        onMouseLeave={scheduleClose}
        onFocus={scheduleOpen}
        onBlur={scheduleClose}
        onTouchStart={() => {
          clearTimers();
          setOpen((v) => !v);
        }}
        className={`inline-flex items-center ${className}`}
      >
        {children}
      </span>
      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popRef}
            role="tooltip"
            onMouseEnter={clearTimers}
            onMouseLeave={scheduleClose}
            style={{ top: coords.top, left: coords.left }}
            className="fixed z-[120] w-[276px] max-w-[calc(100vw-20px)] rounded-xl border border-white/[0.12] bg-stone-950/97 px-3.5 py-3 shadow-2xl backdrop-blur-xl text-left transition-opacity duration-150"
          >
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-xs font-semibold text-amber-100">{content.label}</span>
              {content.value && (
                <span className="font-mono text-xs tabular-nums text-amber-300 shrink-0">
                  {content.value}
                </span>
              )}
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-stone-300">{content.summary}</p>
            {content.breakdown && content.breakdown.length > 0 && (
              <div className="mt-2.5 pt-2 border-t border-white/[0.08] space-y-1">
                {content.breakdown.map((row, i) => (
                  <div key={`${row.label}_${i}`} className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-stone-400 truncate">{row.label}</span>
                    <span
                      className={`font-mono tabular-nums shrink-0 ${TONE_CLASS[row.tone || 'neutral']}`}
                    >
                      {row.value}
                    </span>
                  </div>
                ))}
              </div>
            )}
            {content.related && (
              <div className="mt-2.5 pt-2 border-t border-white/[0.08]">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowRelated((v) => !v);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-300/90 hover:text-amber-200 cursor-pointer"
                >
                  <Info className="w-3 h-3 shrink-0" />
                  <span>{showRelated ? 'Hide note' : `About ${content.related.term}`}</span>
                </button>
                {showRelated && (
                  <p className="mt-1 text-[11px] leading-relaxed text-stone-400">
                    {content.related.explanation}
                  </p>
                )}
              </div>
            )}
          </div>,
          document.body
        )}
    </>
  );
};
