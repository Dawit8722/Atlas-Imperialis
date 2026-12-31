import React, { useEffect, useRef, useState } from 'react';

type LoadingEmblemId = 'astrolabe' | 'compass' | 'orrery' | 'horizon';

const LOADING_EMBLEMS: readonly LoadingEmblemId[] = [
  'astrolabe',
  'compass',
  'orrery',
  'horizon',
];

let lastEmblemId: LoadingEmblemId | null = null;

function pickRandomEmblemId(exclude?: LoadingEmblemId | null): LoadingEmblemId {
  const skip = exclude ?? lastEmblemId;
  const pool = skip ? LOADING_EMBLEMS.filter((id) => id !== skip) : LOADING_EMBLEMS;
  const chosen = pool[Math.floor(Math.random() * pool.length)] ?? 'astrolabe';
  lastEmblemId = chosen;
  return chosen;
}

const LoadingEmblemVisual: React.FC<{ variant: LoadingEmblemId }> = ({ variant }) => {
  switch (variant) {
    case 'compass':
      return (
        <>
          {/* Outer fixed degree ring */}
          <svg
            aria-hidden="true"
            viewBox="0 0 240 240"
            className="pointer-events-none absolute inset-0 w-full h-full"
          >
            <circle
              cx="120"
              cy="120"
              r="108"
              fill="none"
              stroke="rgba(245, 190, 96, 0.24)"
              strokeWidth="1.2"
            />
            <circle
              cx="120"
              cy="120"
              r="98"
              fill="none"
              stroke="rgba(217, 155, 56, 0.2)"
              strokeWidth="0.9"
              strokeDasharray="2 7"
            />
            {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => {
              const isCardinal = deg % 90 === 0;
              return (
                <line
                  key={deg}
                  x1="120"
                  y1={isCardinal ? '7' : '15'}
                  x2="120"
                  y2="24"
                  stroke={isCardinal ? 'rgba(251, 191, 36, 0.78)' : 'rgba(217, 165, 75, 0.42)'}
                  strokeWidth={isCardinal ? '1.8' : '1.1'}
                  strokeLinecap="round"
                  transform={`rotate(${deg} 120 120)`}
                />
              );
            })}
          </svg>

          {/* Gently seeking compass needle ring */}
          <svg
            aria-hidden="true"
            viewBox="0 0 240 240"
            className="realmsmith-compass-seek pointer-events-none absolute inset-0 w-full h-full"
          >
            <polygon
              points="120,16 126,34 120,30 114,34"
              fill="rgba(253, 224, 145, 0.92)"
            />
            <polygon
              points="120,224 125,208 120,212 115,208"
              fill="rgba(217, 155, 56, 0.55)"
            />
            <circle
              cx="120"
              cy="120"
              r="86"
              fill="none"
              stroke="rgba(251, 191, 36, 0.28)"
              strokeWidth="1"
              strokeDasharray="12 16"
            />
            {[90, 270].map((deg) => (
              <polygon
                key={deg}
                points="120,24 124,36 116,36"
                fill="rgba(245, 178, 72, 0.55)"
                transform={`rotate(${deg} 120 120)`}
              />
            ))}
          </svg>
        </>
      );

    case 'orrery':
      return (
        <>
          {/* Static brass meridian cage */}
          <svg
            aria-hidden="true"
            viewBox="0 0 240 240"
            className="pointer-events-none absolute inset-0 w-full h-full"
          >
            <circle
              cx="120"
              cy="120"
              r="109"
              fill="none"
              stroke="rgba(245, 190, 96, 0.2)"
              strokeWidth="1"
            />
            <ellipse
              cx="120"
              cy="120"
              rx="104"
              ry="42"
              fill="none"
              stroke="rgba(217, 155, 56, 0.22)"
              strokeWidth="1"
              transform="rotate(-24 120 120)"
            />
            <ellipse
              cx="120"
              cy="120"
              rx="98"
              ry="52"
              fill="none"
              stroke="rgba(251, 191, 36, 0.2)"
              strokeWidth="1"
              transform="rotate(32 120 120)"
            />
          </svg>

          {/* Three planetary orbiters at distinct speeds */}
          <svg
            aria-hidden="true"
            viewBox="0 0 240 240"
            className="realmsmith-sweep-slow pointer-events-none absolute inset-0 w-full h-full"
          >
            <circle
              cx="120"
              cy="120"
              r="102"
              fill="none"
              stroke="rgba(251, 191, 36, 0.14)"
              strokeWidth="0.9"
              strokeDasharray="4 10"
            />
            <circle cx="120" cy="18" r="3.4" fill="rgba(253, 230, 138, 0.92)" />
          </svg>

          <svg
            aria-hidden="true"
            viewBox="0 0 240 240"
            className="realmsmith-sweep-mid pointer-events-none absolute inset-0 w-full h-full"
          >
            <circle
              cx="120"
              cy="120"
              r="88"
              fill="none"
              stroke="rgba(217, 155, 56, 0.24)"
              strokeWidth="1"
            />
            <circle cx="208" cy="120" r="2.8" fill="rgba(245, 178, 72, 0.9)" />
          </svg>

          <svg
            aria-hidden="true"
            viewBox="0 0 240 240"
            className="realmsmith-sweep-fast pointer-events-none absolute inset-0 w-full h-full"
          >
            <circle cx="120" cy="44" r="2.1" fill="rgba(254, 243, 199, 0.85)" />
            <circle cx="120" cy="196" r="1.6" fill="rgba(251, 191, 36, 0.65)" />
          </svg>
        </>
      );

    case 'horizon':
      return (
        <>
          {/* Expanding concentric brass chart ripples */}
          <div
            aria-hidden="true"
            className="realmsmith-ripple-a pointer-events-none absolute inset-1 rounded-full border border-amber-400/40"
          />
          <div
            aria-hidden="true"
            className="realmsmith-ripple-b pointer-events-none absolute inset-1 rounded-full border border-amber-300/35"
          />
          <div
            aria-hidden="true"
            className="realmsmith-ripple-c pointer-events-none absolute inset-1 rounded-full border border-amber-500/30"
          />

          {/* Subtle meridian frame + rotating sextant arc */}
          <svg
            aria-hidden="true"
            viewBox="0 0 240 240"
            className="pointer-events-none absolute inset-0 w-full h-full"
          >
            <line
              x1="120"
              y1="6"
              x2="120"
              y2="34"
              stroke="rgba(251, 191, 36, 0.48)"
              strokeWidth="1.2"
              strokeLinecap="round"
            />
            <line
              x1="120"
              y1="206"
              x2="120"
              y2="234"
              stroke="rgba(251, 191, 36, 0.48)"
              strokeWidth="1.2"
              strokeLinecap="round"
            />
            <line
              x1="6"
              y1="120"
              x2="34"
              y2="120"
              stroke="rgba(251, 191, 36, 0.48)"
              strokeWidth="1.2"
              strokeLinecap="round"
            />
            <line
              x1="206"
              y1="120"
              x2="234"
              y2="120"
              stroke="rgba(251, 191, 36, 0.48)"
              strokeWidth="1.2"
              strokeLinecap="round"
            />
          </svg>
          <svg
            aria-hidden="true"
            viewBox="0 0 240 240"
            className="realmsmith-sweep-mid pointer-events-none absolute inset-0 w-full h-full"
          >
            <circle
              cx="120"
              cy="120"
              r="96"
              fill="none"
              stroke="rgba(253, 224, 145, 0.36)"
              strokeWidth="1.3"
              strokeDasharray="48 160"
              strokeLinecap="round"
            />
          </svg>
        </>
      );

    case 'astrolabe':
    default:
      return (
        <>
          {/* Outer Rotating Brass Astrolabe Ring */}
          <svg
            aria-hidden="true"
            viewBox="0 0 240 240"
            className="realmsmith-ring-spin pointer-events-none absolute inset-0 w-full h-full"
          >
            <circle
              cx="120"
              cy="120"
              r="108"
              fill="none"
              stroke="rgba(245, 190, 96, 0.24)"
              strokeWidth="1.2"
              strokeDasharray="6 7"
            />
            <circle
              cx="120"
              cy="120"
              r="100"
              fill="none"
              stroke="rgba(217, 155, 56, 0.18)"
              strokeWidth="0.9"
            />
            {[0, 90, 180, 270].map((deg) => (
              <g key={deg} transform={`rotate(${deg} 120 120)`}>
                <line
                  x1="120"
                  y1="6"
                  x2="120"
                  y2="20"
                  stroke="rgba(251, 191, 36, 0.72)"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
                <circle cx="120" cy="12" r="2.2" fill="rgba(253, 224, 145, 0.85)" />
              </g>
            ))}
            {[45, 135, 225, 315].map((deg) => (
              <line
                key={deg}
                x1="120"
                y1="14"
                x2="120"
                y2="22"
                stroke="rgba(217, 165, 75, 0.45)"
                strokeWidth="1.2"
                strokeLinecap="round"
                transform={`rotate(${deg} 120 120)`}
              />
            ))}
          </svg>

          {/* Inner Counter-Rotating Arc Ring */}
          <svg
            aria-hidden="true"
            viewBox="0 0 240 240"
            className="realmsmith-ring-spin-reverse pointer-events-none absolute inset-0 w-full h-full"
          >
            <circle
              cx="120"
              cy="120"
              r="84"
              fill="none"
              stroke="rgba(251, 191, 36, 0.34)"
              strokeWidth="1.2"
              strokeDasharray="68 38 18 38"
              strokeLinecap="round"
            />
            <circle
              cx="120"
              cy="36"
              r="3"
              fill="rgba(253, 230, 138, 0.9)"
            />
          </svg>
        </>
      );
  }
};

export interface AtlasLoadingOverlayProps {
  visible: boolean;
  fading?: boolean;
  title?: string;
  subtitle?: string;
  percent?: number;
  currentYear?: number;
  targetYear?: number;
  completedYears?: number;
  totalYears?: number;
  indeterminate?: boolean;
}

export const AtlasLoadingOverlay: React.FC<AtlasLoadingOverlayProps> = ({
  visible,
  fading = false,
  title = 'Forging RealmSmith',
  subtitle = 'Simulating pre-history before the chronicle opens',
  percent = 0,
  currentYear,
  targetYear,
  completedYears,
  totalYears,
  indeterminate = false,
}) => {
  const [emblemVariant, setEmblemVariant] = useState<LoadingEmblemId>(() =>
    pickRandomEmblemId()
  );
  const prevVisibleRef = useRef(visible);

  useEffect(() => {
    const justOpened = visible && !prevVisibleRef.current;
    prevVisibleRef.current = visible;
    if (justOpened) {
      setEmblemVariant((prev) => pickRandomEmblemId(prev));
    }
  }, [visible]);

  if (!visible) return null;

  const clampedPercent = Math.max(0, Math.min(100, Math.round(percent)));
  const showYearMeta =
    typeof currentYear === 'number' &&
    typeof targetYear === 'number' &&
    targetYear >= currentYear;
  const showStepMeta =
    typeof completedYears === 'number' &&
    typeof totalYears === 'number' &&
    totalYears > 0;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label={title}
      className={`fixed inset-0 z-[120] flex flex-col items-center justify-center bg-[#090807]/96 backdrop-blur-md select-none transition-opacity duration-300 ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      style={{
        backgroundImage:
          'radial-gradient(circle at 50% 44%, rgba(217, 155, 56, 0.12) 0%, rgba(12, 10, 9, 0.96) 52%, rgba(7, 6, 5, 0.99) 100%)',
      }}
    >
      {/* Randomized Animated Emblem Stage */}
      <div className="relative flex items-center justify-center w-56 h-56 sm:w-64 sm:h-64">
        {/* Soft Pulsing Radial Halo */}
        <div
          aria-hidden="true"
          className="realmsmith-glow-pulse pointer-events-none absolute inset-6 rounded-full"
          style={{
            background:
              'radial-gradient(circle, rgba(245, 178, 72, 0.32) 0%, rgba(217, 119, 6, 0.08) 55%, rgba(0,0,0,0) 75%)',
          }}
        />

        <LoadingEmblemVisual variant={emblemVariant} />

        {/* Animated Crest Logo */}
        <img
          src="/realmsmith-logo.png?v=2"
          alt="RealmSmith"
          draggable={false}
          className="realmsmith-logo-breathe relative z-10 w-36 h-36 sm:w-40 sm:h-40 object-contain drop-shadow-[0_12px_32px_rgba(0,0,0,0.85)]"
        />
      </div>

      {/* Title & Status Copy */}
      <div className="mt-4 flex flex-col items-center text-center px-6 max-w-md">
        <p className="font-cinzel text-lg sm:text-xl font-bold tracking-[0.16em] uppercase text-amber-200">
          RealmSmith
        </p>

        <div className="mt-2.5 flex items-center gap-1.5 text-xs sm:text-sm font-medium tracking-wide text-stone-200">
          <span>{title}</span>
          <span className="inline-flex items-center gap-0.5 ml-0.5" aria-hidden="true">
            <span className="realmsmith-dot-1 w-1 h-1 rounded-full bg-amber-400 inline-block" />
            <span className="realmsmith-dot-2 w-1 h-1 rounded-full bg-amber-400 inline-block" />
            <span className="realmsmith-dot-3 w-1 h-1 rounded-full bg-amber-400 inline-block" />
          </span>
        </div>

        <p className="mt-1 text-[11px] sm:text-xs text-stone-400">
          {subtitle}
        </p>

        {/* Progress Track */}
        <div className="mt-5 w-64 sm:w-80">
          <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-stone-800/90 border border-amber-500/20">
            {indeterminate ? (
              <div
                className="realmsmith-progress-shimmer absolute inset-y-0 left-0 w-2/5 rounded-full"
                style={{
                  background:
                    'linear-gradient(90deg, rgba(217,119,6,0) 0%, rgba(245,158,11,0.9) 50%, rgba(253,230,138,0) 100%)',
                }}
              />
            ) : (
              <div
                className="relative h-full overflow-hidden rounded-full transition-[width] duration-200 ease-out"
                style={{
                  width: `${Math.max(4, clampedPercent)}%`,
                  background:
                    'linear-gradient(90deg, #b45309 0%, #f59e0b 65%, #fde68a 100%)',
                }}
              >
                <div
                  className="realmsmith-progress-shimmer absolute inset-y-0 left-0 w-1/2"
                  style={{
                    background:
                      'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.45) 50%, rgba(255,255,255,0) 100%)',
                  }}
                />
              </div>
            )}
          </div>

          <div className="mt-2 flex items-center justify-between text-[11px] font-mono text-stone-400">
            <span>
              {showYearMeta
                ? `${currentYear} / ${targetYear} AC`
                : showStepMeta
                ? `Year ${completedYears} of ${totalYears}`
                : 'Preparing realm'}
            </span>
            <span className="text-amber-300/90">
              {indeterminate ? 'Working' : `${clampedPercent}%`}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
