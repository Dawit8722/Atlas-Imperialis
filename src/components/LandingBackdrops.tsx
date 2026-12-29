import React from 'react';
import realmBackdropUrl from '../assets/images/landing_backdrop_realm_1798537237170.webp';
import hearthBackdropUrl from '../assets/images/landing_backdrop_hearth_1798537583597.webp';
import cabinBackdropUrl from '../assets/images/landing_backdrop_cabin_1798537584444.webp';
import orreryBackdropUrl from '../assets/images/landing_backdrop_orrery_1798537584978.webp';

export type LandingBackdropId = 'realm' | 'hearth' | 'cabin' | 'orrery';

export interface LandingBackdropSpec {
  id: LandingBackdropId;
  label: string;
  src: string;
  renderOverlay: () => React.ReactNode;
}

interface FlameDef {
  id: string;
  cx: number;
  baseY: number;
  w: number;
  h: number;
  variant: 'a' | 'b';
  duration: string;
  delay: string;
  haloR: number;
}

interface EmberDef {
  id: string;
  cx: number;
  cy: number;
  r: number;
  duration: string;
  delay: string;
}

// Verified pixel coordinates against each 1376x768 backdrop image.
const REALM_FLAMES: FlameDef[] = [
  { id: 'r1', cx: 1127, baseY: 74, w: 17, h: 35, variant: 'a', duration: '2.1s', delay: '-0.3s', haloR: 38 },
  { id: 'r2', cx: 1176, baseY: 107, w: 20, h: 35, variant: 'b', duration: '2.65s', delay: '-1.1s', haloR: 42 },
  { id: 'r3', cx: 1185, baseY: 55, w: 18, h: 31, variant: 'a', duration: '1.95s', delay: '-0.7s', haloR: 36 },
  { id: 'r4', cx: 1232, baseY: 60, w: 22, h: 50, variant: 'b', duration: '2.95s', delay: '-1.8s', haloR: 54 },
  { id: 'r5', cx: 1280, baseY: 56, w: 15, h: 34, variant: 'a', duration: '2.4s', delay: '-0.9s', haloR: 38 },
  { id: 'r6', cx: 1287, baseY: 117, w: 21, h: 36, variant: 'b', duration: '2.25s', delay: '-1.5s', haloR: 42 },
  { id: 'r7', cx: 1328, baseY: 97, w: 19, h: 40, variant: 'a', duration: '2.8s', delay: '-0.4s', haloR: 44 },
];

const REALM_EMBERS: EmberDef[] = [
  { id: 're1', cx: 1230, cy: 26, r: 1.5, duration: '4.2s', delay: '-0.6s' },
  { id: 're2', cx: 1182, cy: 36, r: 1.2, duration: '4.9s', delay: '-2.1s' },
  { id: 're3', cx: 1290, cy: 86, r: 1.3, duration: '3.9s', delay: '-1.3s' },
  { id: 're4', cx: 1326, cy: 62, r: 1.1, duration: '4.6s', delay: '-3.0s' },
];

const HEARTH_TONGUES: FlameDef[] = [
  { id: 'h1', cx: 1013, baseY: 427, w: 50, h: 90, variant: 'a', duration: '1.65s', delay: '-0.2s', haloR: 92 },
  { id: 'h2', cx: 1073, baseY: 422, w: 78, h: 128, variant: 'b', duration: '1.9s', delay: '-0.9s', haloR: 120 },
  { id: 'h3', cx: 1128, baseY: 434, w: 56, h: 92, variant: 'a', duration: '1.45s', delay: '-1.3s', haloR: 96 },
  { id: 'h4', cx: 1042, baseY: 440, w: 40, h: 64, variant: 'b', duration: '2.1s', delay: '-0.5s', haloR: 68 },
  { id: 'h5', cx: 1102, baseY: 442, w: 42, h: 68, variant: 'a', duration: '1.75s', delay: '-1.1s', haloR: 72 },
];

const HEARTH_EMBERS: EmberDef[] = [
  { id: 'he1', cx: 1030, cy: 360, r: 1.9, duration: '3.4s', delay: '-0.2s' },
  { id: 'he2', cx: 1068, cy: 332, r: 2.1, duration: '3.9s', delay: '-1.4s' },
  { id: 'he3', cx: 1104, cy: 348, r: 1.6, duration: '3.1s', delay: '-0.8s' },
  { id: 'he4', cx: 1138, cy: 374, r: 1.5, duration: '4.2s', delay: '-2.2s' },
  { id: 'he5', cx: 1054, cy: 392, r: 1.4, duration: '3.7s', delay: '-2.8s' },
  { id: 'he6', cx: 1088, cy: 315, r: 1.3, duration: '4.5s', delay: '-1.9s' },
];

const ORRERY_FLAMES: FlameDef[] = [
  { id: 'o1', cx: 659, baseY: 379, w: 16, h: 36, variant: 'a', duration: '2.25s', delay: '-0.4s', haloR: 38 },
  { id: 'o2', cx: 700, baseY: 379, w: 18, h: 37, variant: 'b', duration: '2.55s', delay: '-1.2s', haloR: 42 },
  { id: 'o3', cx: 730, baseY: 336, w: 16, h: 34, variant: 'a', duration: '2.05s', delay: '-0.8s', haloR: 46 },
  { id: 'o4', cx: 761, baseY: 380, w: 16, h: 38, variant: 'b', duration: '2.75s', delay: '-1.6s', haloR: 40 },
  { id: 'o5', cx: 796, baseY: 384, w: 17, h: 40, variant: 'a', duration: '2.35s', delay: '-0.2s', haloR: 42 },
];

const ORRERY_EMBERS: EmberDef[] = [
  { id: 'oe1', cx: 730, cy: 302, r: 1.4, duration: '4.4s', delay: '-0.7s' },
  { id: 'oe2', cx: 699, cy: 342, r: 1.2, duration: '4.8s', delay: '-2.4s' },
  { id: 'oe3', cx: 762, cy: 344, r: 1.2, duration: '4.1s', delay: '-1.5s' },
];

const ORRERY_STARS: Array<{ id: string; cx: number; cy: number; r: number; duration: string; delay: string }> = [
  { id: 's1', cx: 1030, cy: 130, r: 1.8, duration: '3.6s', delay: '-0.4s' },
  { id: 's2', cx: 1072, cy: 142, r: 1.4, duration: '4.5s', delay: '-1.9s' },
  { id: 's3', cx: 1044, cy: 172, r: 1.2, duration: '3.1s', delay: '-2.6s' },
  { id: 's4', cx: 958, cy: 256, r: 1.6, duration: '4.2s', delay: '-0.9s' },
  { id: 's5', cx: 1026, cy: 248, r: 1.9, duration: '3.8s', delay: '-1.5s' },
  { id: 's6', cx: 1068, cy: 288, r: 1.5, duration: '4.9s', delay: '-2.2s' },
  { id: 's7', cx: 1138, cy: 242, r: 1.7, duration: '3.4s', delay: '-0.2s' },
  { id: 's8', cx: 1152, cy: 312, r: 1.4, duration: '4.3s', delay: '-3.1s' },
  { id: 's9', cx: 1018, cy: 344, r: 1.3, duration: '3.9s', delay: '-1.2s' },
  { id: 's10', cx: 966, cy: 332, r: 1.5, duration: '5.1s', delay: '-2.8s' },
];

function SharedFlameDefs() {
  return (
    <defs>
      <radialGradient id="warroom-ambient-glow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#ffcf78" stopOpacity="0.65" />
        <stop offset="35%" stopColor="#f59e0b" stopOpacity="0.28" />
        <stop offset="72%" stopColor="#b45309" stopOpacity="0.08" />
        <stop offset="100%" stopColor="#b45309" stopOpacity="0" />
      </radialGradient>
      <radialGradient id="candle-halo-grad" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#fff4d6" stopOpacity="0.88" />
        <stop offset="34%" stopColor="#fbbf24" stopOpacity="0.46" />
        <stop offset="70%" stopColor="#d97706" stopOpacity="0.12" />
        <stop offset="100%" stopColor="#d97706" stopOpacity="0" />
      </radialGradient>
      <radialGradient id="hearth-fire-wash" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#ffedd5" stopOpacity="0.58" />
        <stop offset="32%" stopColor="#f97316" stopOpacity="0.3" />
        <stop offset="70%" stopColor="#9a3412" stopOpacity="0.1" />
        <stop offset="100%" stopColor="#9a3412" stopOpacity="0" />
      </radialGradient>
      <radialGradient id="cabin-mist-grad" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#cbd5e1" stopOpacity="0.24" />
        <stop offset="55%" stopColor="#64748b" stopOpacity="0.1" />
        <stop offset="100%" stopColor="#334155" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="candle-flame-outer" x1="50%" y1="100%" x2="50%" y2="0%">
        <stop offset="0%" stopColor="#ea580c" stopOpacity="0.88" />
        <stop offset="38%" stopColor="#f59e0b" stopOpacity="0.95" />
        <stop offset="78%" stopColor="#fde047" stopOpacity="0.92" />
        <stop offset="100%" stopColor="#fffbeb" stopOpacity="0.4" />
      </linearGradient>
      <linearGradient id="candle-flame-core" x1="50%" y1="100%" x2="50%" y2="0%">
        <stop offset="0%" stopColor="#fde68a" stopOpacity="0.95" />
        <stop offset="65%" stopColor="#ffffff" stopOpacity="0.98" />
        <stop offset="100%" stopColor="#fef9c3" stopOpacity="0.7" />
      </linearGradient>
      <filter id="candle-soft-blur" x="-60%" y="-60%" width="220%" height="220%">
        <feGaussianBlur stdDeviation="2.6" />
      </filter>
      <filter id="hearth-soft-blur" x="-60%" y="-60%" width="220%" height="220%">
        <feGaussianBlur stdDeviation="5.2" />
      </filter>
    </defs>
  );
}

function renderFlameGroup(f: FlameDef, blurId: string, outerOpacity = 0.72) {
  const halfW = f.w * 0.5;
  const outerPath = `M ${f.cx} ${f.baseY} C ${f.cx - halfW} ${f.baseY - f.h * 0.28}, ${f.cx - halfW * 0.62} ${f.baseY - f.h * 0.72}, ${f.cx} ${f.baseY - f.h} C ${f.cx + halfW * 0.62} ${f.baseY - f.h * 0.72}, ${f.cx + halfW} ${f.baseY - f.h * 0.28}, ${f.cx} ${f.baseY} Z`;
  const coreW = halfW * 0.48;
  const corePath = `M ${f.cx} ${f.baseY - 2} C ${f.cx - coreW} ${f.baseY - f.h * 0.24}, ${f.cx - coreW * 0.55} ${f.baseY - f.h * 0.52}, ${f.cx} ${f.baseY - f.h * 0.68} C ${f.cx + coreW * 0.55} ${f.baseY - f.h * 0.52}, ${f.cx + coreW} ${f.baseY - f.h * 0.24}, ${f.cx} ${f.baseY - 2} Z`;
  return (
    <g key={f.id}>
      <circle
        cx={f.cx}
        cy={f.baseY - f.h * 0.48}
        r={f.haloR}
        fill="url(#candle-halo-grad)"
        className="candle-halo"
        style={{ animationDuration: `${parseFloat(f.duration) + 0.9}s`, animationDelay: f.delay }}
      />
      <g
        className={f.variant === 'a' ? 'candle-flame-a' : 'candle-flame-b'}
        style={{ animationDuration: f.duration, animationDelay: f.delay }}
      >
        <path d={outerPath} fill="url(#candle-flame-outer)" filter={`url(#${blurId})`} />
        <path d={outerPath} fill="url(#candle-flame-outer)" opacity={outerOpacity} />
        <path d={corePath} fill="url(#candle-flame-core)" />
      </g>
    </g>
  );
}

export const LANDING_BACKDROPS: readonly LandingBackdropSpec[] = [
  {
    id: 'realm',
    label: 'War Room',
    src: realmBackdropUrl,
    renderOverlay: () => (
      <svg
        viewBox="0 0 1376 768"
        className="pointer-events-none absolute inset-0 h-full w-full mix-blend-screen"
        aria-hidden="true"
      >
        <SharedFlameDefs />
        <ellipse
          cx="1215"
          cy="185"
          rx="390"
          ry="290"
          fill="url(#warroom-ambient-glow)"
          className="candle-room-glow"
        />
        <ellipse
          cx="1020"
          cy="390"
          rx="340"
          ry="230"
          fill="url(#warroom-ambient-glow)"
          className="candle-room-glow"
          style={{ animationDuration: '4.9s', animationDelay: '-1.6s', opacity: 0.22 }}
        />
        {REALM_FLAMES.map((f) => renderFlameGroup(f, 'candle-soft-blur'))}
        {REALM_EMBERS.map((e) => (
          <circle
            key={e.id}
            cx={e.cx}
            cy={e.cy}
            r={e.r}
            fill="#fde68a"
            className="candle-ember"
            style={{ animationDuration: e.duration, animationDelay: e.delay }}
          />
        ))}
      </svg>
    ),
  },
  {
    id: 'hearth',
    label: 'Hearthside Study',
    src: hearthBackdropUrl,
    renderOverlay: () => (
      <svg
        viewBox="0 0 1376 768"
        className="pointer-events-none absolute inset-0 h-full w-full mix-blend-screen"
        aria-hidden="true"
      >
        <SharedFlameDefs />
        {/* Warm firelight dancing across the stone mantle, map, and pewter goblet */}
        <ellipse
          cx="1075"
          cy="390"
          rx="420"
          ry="280"
          fill="url(#hearth-fire-wash)"
          className="candle-room-glow"
          style={{ animationDuration: '2.7s' }}
        />
        <ellipse
          cx="920"
          cy="565"
          rx="380"
          ry="190"
          fill="url(#warroom-ambient-glow)"
          className="candle-room-glow"
          style={{ animationDuration: '3.3s', animationDelay: '-1.2s', opacity: 0.26 }}
        />
        {HEARTH_TONGUES.map((f) => renderFlameGroup(f, 'hearth-soft-blur', 0.48))}
        {HEARTH_EMBERS.map((e) => (
          <circle
            key={e.id}
            cx={e.cx}
            cy={e.cy}
            r={e.r}
            fill="#fdba74"
            className="candle-ember"
            style={{ animationDuration: e.duration, animationDelay: e.delay }}
          />
        ))}
      </svg>
    ),
  },
  {
    id: 'cabin',
    label: "Admiral's Cabin",
    src: cabinBackdropUrl,
    renderOverlay: () => (
      <svg
        viewBox="0 0 1376 768"
        className="pointer-events-none absolute inset-0 h-full w-full mix-blend-screen"
        aria-hidden="true"
      >
        <SharedFlameDefs />
        {/* Drifting sea-mist across the moonlit stern windows */}
        <ellipse
          cx="1160"
          cy="265"
          rx="210"
          ry="58"
          fill="url(#cabin-mist-grad)"
          className="cabin-mist-drift"
        />
        <ellipse
          cx="1230"
          cy="325"
          rx="185"
          ry="42"
          fill="url(#cabin-mist-grad)"
          className="cabin-mist-drift"
          style={{ animationDuration: '14s', animationDelay: '-5s', opacity: 0.7 }}
        />
        {/* Warm gimbaled lantern glow over the sea chart and spyglass */}
        <ellipse
          cx="972"
          cy="235"
          rx="290"
          ry="240"
          fill="url(#warroom-ambient-glow)"
          className="candle-room-glow"
          style={{ animationDuration: '3.6s' }}
        />
        <ellipse
          cx="970"
          cy="525"
          rx="320"
          ry="165"
          fill="url(#warroom-ambient-glow)"
          className="candle-room-glow"
          style={{ animationDuration: '4.4s', animationDelay: '-1.4s', opacity: 0.24 }}
        />
        {renderFlameGroup(
          {
            id: 'cb1',
            cx: 972,
            baseY: 222,
            w: 28,
            h: 36,
            variant: 'b',
            duration: '2.5s',
            delay: '-0.6s',
            haloR: 62,
          },
          'hearth-soft-blur',
          0.55
        )}
        <circle cx="972" cy="202" r="24" fill="url(#candle-halo-grad)" className="candle-halo" />
      </svg>
    ),
  },
  {
    id: 'orrery',
    label: 'Royal Observatory',
    src: orreryBackdropUrl,
    renderOverlay: () => (
      <svg
        viewBox="0 0 1376 768"
        className="pointer-events-none absolute inset-0 h-full w-full mix-blend-screen"
        aria-hidden="true"
      >
        <SharedFlameDefs />
        {/* Twinkling stars visible through the gothic tower window */}
        {ORRERY_STARS.map((s) => (
          <g
            key={s.id}
            className="star-twinkle"
            style={{ animationDuration: s.duration, animationDelay: s.delay }}
          >
            <circle cx={s.cx} cy={s.cy} r={s.r * 2.4} fill="#bfdbfe" opacity="0.28" />
            <circle cx={s.cx} cy={s.cy} r={s.r} fill="#eff6ff" />
          </g>
        ))}
        {/* Warm candlelight washing over the brass armillary sphere & chronicle tomes */}
        <ellipse
          cx="730"
          cy="395"
          rx="320"
          ry="230"
          fill="url(#warroom-ambient-glow)"
          className="candle-room-glow"
          style={{ animationDuration: '3.9s' }}
        />
        <ellipse
          cx="980"
          cy="565"
          rx="310"
          ry="165"
          fill="url(#warroom-ambient-glow)"
          className="candle-room-glow"
          style={{ animationDuration: '5.1s', animationDelay: '-1.9s', opacity: 0.2 }}
        />
        {ORRERY_FLAMES.map((f) => renderFlameGroup(f, 'candle-soft-blur'))}
        {ORRERY_EMBERS.map((e) => (
          <circle
            key={e.id}
            cx={e.cx}
            cy={e.cy}
            r={e.r}
            fill="#fde68a"
            className="candle-ember"
            style={{ animationDuration: e.duration, animationDelay: e.delay }}
          />
        ))}
      </svg>
    ),
  },
];

export function pickRandomLandingBackdropId(excludeId?: LandingBackdropId): LandingBackdropId {
  const candidates = excludeId
    ? LANDING_BACKDROPS.filter((b) => b.id !== excludeId)
    : [...LANDING_BACKDROPS];
  const idx = Math.floor(Math.random() * candidates.length);
  return candidates[idx]?.id ?? 'realm';
}

export function getNextLandingBackdropId(currentId: LandingBackdropId): LandingBackdropId {
  const idx = LANDING_BACKDROPS.findIndex((b) => b.id === currentId);
  return LANDING_BACKDROPS[(idx + 1) % LANDING_BACKDROPS.length].id;
}

export function getLandingBackdropSpec(id: LandingBackdropId): LandingBackdropSpec {
  return LANDING_BACKDROPS.find((b) => b.id === id) ?? LANDING_BACKDROPS[0];
}
