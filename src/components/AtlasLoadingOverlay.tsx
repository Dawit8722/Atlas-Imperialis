import React from 'react';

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
  title = 'Forging Atlas Imperialis',
  subtitle = 'Simulating pre-history before the chronicle opens',
  percent = 0,
  currentYear,
  targetYear,
  completedYears,
  totalYears,
  indeterminate = false,
}) => {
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
      {/* Animated Astrolabe Emblem Stage */}
      <div className="relative flex items-center justify-center w-56 h-56 sm:w-64 sm:h-64">
        {/* Soft Pulsing Radial Halo */}
        <div
          aria-hidden="true"
          className="atlas-glow-pulse pointer-events-none absolute inset-6 rounded-full"
          style={{
            background:
              'radial-gradient(circle, rgba(245, 178, 72, 0.32) 0%, rgba(217, 119, 6, 0.08) 55%, rgba(0,0,0,0) 75%)',
          }}
        />

        {/* Outer Rotating Brass Astrolabe Ring */}
        <svg
          aria-hidden="true"
          viewBox="0 0 240 240"
          className="atlas-ring-spin pointer-events-none absolute inset-0 w-full h-full"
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
          {/* Cardinal markers */}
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
          {/* Ordinal tick marks */}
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
          className="atlas-ring-spin-reverse pointer-events-none absolute inset-0 w-full h-full"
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

        {/* Animated Crest Logo */}
        <img
          src="/atlas-imperialis-logo.png"
          alt="Atlas Imperialis"
          draggable={false}
          className="atlas-logo-breathe relative z-10 w-36 h-36 sm:w-40 sm:h-40 object-contain drop-shadow-[0_12px_32px_rgba(0,0,0,0.85)]"
        />
      </div>

      {/* Title & Status Copy */}
      <div className="mt-4 flex flex-col items-center text-center px-6 max-w-md">
        <p className="font-cinzel text-lg sm:text-xl font-bold tracking-[0.16em] uppercase text-amber-200">
          Atlas Imperialis
        </p>

        <div className="mt-2.5 flex items-center gap-1.5 text-xs sm:text-sm font-medium tracking-wide text-stone-200">
          <span>{title}</span>
          <span className="inline-flex items-center gap-0.5 ml-0.5" aria-hidden="true">
            <span className="atlas-dot-1 w-1 h-1 rounded-full bg-amber-400 inline-block" />
            <span className="atlas-dot-2 w-1 h-1 rounded-full bg-amber-400 inline-block" />
            <span className="atlas-dot-3 w-1 h-1 rounded-full bg-amber-400 inline-block" />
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
                className="atlas-progress-shimmer absolute inset-y-0 left-0 w-2/5 rounded-full"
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
                  className="atlas-progress-shimmer absolute inset-y-0 left-0 w-1/2"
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
