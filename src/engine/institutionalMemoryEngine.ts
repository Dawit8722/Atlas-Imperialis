// institutionalMemoryEngine.ts
import type { Character, Faction, Realm, WorldState } from '../types/world';
import { getEffectiveDisposition, getOrCreateDisposition } from './dispositionEngine';
import { clamp, clamp01, getDepthFlag, recordShadowDisagreement } from './proceduralDepthCore';

export interface RealmPersonaEMA {
  litigiousness: number;  // [0, 1] tendency to resolve disputes in court
  mercy: number;          // [0, 1] tendency toward clemency / restitution
  centralization: number; // [0, 1] crown prerogative vs devolution
  mercantile: number;     // [0, 1] commercial & tariff focus
  martial: number;        // [0, 1] coercive / expansionist posture
}

export interface PrecedentEntry {
  key: string;            // `${domain}:${subjectKey}`
  count: number;
  avgSeverity: number;    // [0, 1] normalized punishment/policy intensity
  mercifulShare: number;  // [0, 1]
  lastYear: number;
}

export interface RealmInstitutionalMemory {
  realmId: string;
  persona: RealmPersonaEMA;
  precedents: Record<string, PrecedentEntry>;
  lastUpdatedYear: number;
}

export type UnrestChannelKey =
  | 'subsistence'
  | 'extraction'
  | 'dignity'
  | 'autonomy'
  | 'fairness';

export interface FactionProgram {
  factionId: string;
  channel: UnrestChannelKey;
  targetDomain: 'taxPolicy' | 'authority' | 'justice' | 'trade';
  desiredDirection: -1 | 1;
  urgency: number; // [0, 1]
  computedYear: number;
}

type WorldWithInstMemory = WorldState & {
  institutionalMemoryByRealm?: Record<string, RealmInstitutionalMemory>;
  factionProgramsById?: Record<string, FactionProgram>;
};

const EMA_ALPHA = 0.16;

function defaultPersona(): RealmPersonaEMA {
  return {
    litigiousness: 0.5,
    mercy: 0.5,
    centralization: 0.5,
    mercantile: 0.5,
    martial: 0.5,
  };
}

export function getOrCreateRealmMemory(
  realm: Realm,
  world: WorldState
): RealmInstitutionalMemory {
  const host = world as WorldWithInstMemory;
  if (!host.institutionalMemoryByRealm) host.institutionalMemoryByRealm = {};
  let mem = host.institutionalMemoryByRealm[realm.id];
  if (!mem) {
    mem = {
      realmId: realm.id,
      persona: defaultPersona(),
      precedents: {},
      lastUpdatedYear: world.currentYear || 1042,
    };
    host.institutionalMemoryByRealm[realm.id] = mem;
  }
  return mem;
}

/**
 * Updates realm institutional persona EMA toward target values in [0, 1].
 * Strictly dimensionless and content-free.
 */
export function updateRealmPersonaEMA(
  realm: Realm | undefined,
  targets: Partial<RealmPersonaEMA>,
  world: WorldState
): RealmPersonaEMA | null {
  const mode = getDepthFlag(world, 'institutional_memory');
  if (mode === 'OFF' || !realm) return null;

  const mem = getOrCreateRealmMemory(realm, world);
  const next: RealmPersonaEMA = { ...mem.persona };
  let totalDelta = 0;

  (Object.keys(targets) as Array<keyof RealmPersonaEMA>).forEach((k) => {
    const t = targets[k];
    if (t === undefined) return;
    const clampedT = clamp01(t);
    const updated = clamp01(next[k] * (1 - EMA_ALPHA) + clampedT * EMA_ALPHA);
    totalDelta += Math.abs(updated - next[k]);
    next[k] = Math.round(updated * 1000) / 1000;
  });

  if (mode === 'SHADOW') {
    recordShadowDisagreement(world, {
      module: 'institutional_memory',
      tick: (world.currentYear || 1042) * 12 + (world.month || 1),
      year: world.currentYear || 1042,
      entityId: realm.id,
      seam: 'updateRealmPersonaEMA',
      baseline: 0,
      proposed: totalDelta,
      delta: totalDelta,
    });
    return mem.persona;
  }

  mem.persona = next;
  mem.lastUpdatedYear = world.currentYear || 1042;
  return next;
}

/**
 * Evaluates dimensionless deviation cost when a court departs from prior rulings on the same subject.
 * Returns [0, 1] scaled cost (0 = matches precedent or no precedent yet).
 */
export function evaluatePrecedentDeviationCost(
  realm: Realm | undefined,
  domain: string,
  subjectKey: string,
  proposedSeverityNorm: number,
  world: WorldState
): { cost: number; citedCount: number; priorAvgSeverity: number } {
  const mode = getDepthFlag(world, 'institutional_memory');
  if (mode === 'OFF' || !realm) return { cost: 0, citedCount: 0, priorAvgSeverity: proposedSeverityNorm };

  const mem = getOrCreateRealmMemory(realm, world);
  const key = `${domain}:${subjectKey}`;
  const prior = mem.precedents[key];
  if (!prior || prior.count < 1) {
    return { cost: 0, citedCount: 0, priorAvgSeverity: proposedSeverityNorm };
  }

  const dist = Math.abs(clamp01(proposedSeverityNorm) - prior.avgSeverity);
  const maturity = clamp01(prior.count / 5);
  const cost = Math.round(clamp01(dist * maturity) * 1000) / 1000;

  if (mode === 'SHADOW' && cost >= 0.15) {
    recordShadowDisagreement(world, {
      module: 'institutional_memory',
      tick: (world.currentYear || 1042) * 12 + (world.month || 1),
      year: world.currentYear || 1042,
      entityId: realm.id,
      seam: `precedent:${key}`,
      baseline: prior.avgSeverity,
      proposed: proposedSeverityNorm,
      delta: cost,
      note: `count=${prior.count}`,
    });
    return { cost: 0, citedCount: prior.count, priorAvgSeverity: prior.avgSeverity };
  }

  return { cost, citedCount: prior.count, priorAvgSeverity: prior.avgSeverity };
}

/**
 * Commits a ruling/decree precedent and updates litigiousness + mercy EMA.
 */
export function recordCourtPrecedentAndPersona(
  realm: Realm | undefined,
  domain: string,
  subjectKey: string,
  severityNorm: number,
  isMerciful: boolean,
  world: WorldState
): void {
  const mode = getDepthFlag(world, 'institutional_memory');
  if (mode === 'OFF' || !realm) return;

  const mem = getOrCreateRealmMemory(realm, world);
  const key = `${domain}:${subjectKey}`;
  const sev = clamp01(severityNorm);

  if (mode === 'LIVE') {
    const prev = mem.precedents[key];
    if (!prev) {
      mem.precedents[key] = {
        key,
        count: 1,
        avgSeverity: sev,
        mercifulShare: isMerciful ? 1 : 0,
        lastYear: world.currentYear || 1042,
      };
    } else {
      const n = prev.count + 1;
      prev.count = n;
      prev.avgSeverity = Math.round(((prev.avgSeverity * (n - 1) + sev) / n) * 1000) / 1000;
      prev.mercifulShare = Math.round(((prev.mercifulShare * (n - 1) + (isMerciful ? 1 : 0)) / n) * 1000) / 1000;
      prev.lastYear = world.currentYear || 1042;
    }
  }

  updateRealmPersonaEMA(
    realm,
    {
      litigiousness: 0.72,
      mercy: isMerciful ? 0.85 : 0.15,
    },
    world
  );
}

/**
 * Exact Blueprint II decayed grudge score:
 * grudge(target) = Σ harm × e^(−λΔt) / capability
 */
export function computeDecayedGrudgeScore(
  harms: Array<{ magnitude: number; ageYears: number }>,
  capabilityRatio: number,
  lambda = 0.08
): number {
  const cap = Math.max(0.25, capabilityRatio);
  let sum = 0;
  for (const h of harms) {
    sum += Math.max(0, h.magnitude) * Math.exp(-lambda * Math.max(0, h.ageYears));
  }
  return Math.round((sum / cap) * 1000) / 1000;
}

/**
 * Synthesizes a structured, content-free faction program from member D1 dispositions
 * and numeric realm strain metrics.
 */
export function synthesizeFactionProgram(
  faction: Faction,
  realm: Realm,
  members: Character[],
  world: WorldState
): FactionProgram | null {
  const mode = getDepthFlag(world, 'institutional_memory');
  if (mode === 'OFF') return null;

  const avgThreat =
    members.length > 0
      ? members.reduce((s, m) => s + getEffectiveDisposition(getOrCreateDisposition(m, world)).threat_bias, 0) /
        members.length
      : 0.5;
  const avgReward =
    members.length > 0
      ? members.reduce((s, m) => s + getEffectiveDisposition(getOrCreateDisposition(m, world)).reward_drive, 0) /
        members.length
      : 0.5;

  const burgs = (world.burgs || []).filter((b) => b.stateId === realm.id);
  const famineShare =
    burgs.length > 0
      ? burgs.filter((b) => b.isStarving || b.foodSecurity === 'FAMINE' || b.foodSecurity === 'RATIONED').length /
        burgs.length
      : 0;
  const tyrannyNorm = clamp01((realm.tyranny || 0) / 60);
  const taxStrain =
    realm.budget?.taxPolicy === 'Extortionate'
      ? 1.0
      : realm.budget?.taxPolicy === 'High'
      ? 0.65
      : 0.2;
  const authStrain =
    realm.realmLaws?.authority === 'Absolute'
      ? 1.0
      : realm.realmLaws?.authority === 'High'
      ? 0.65
      : 0.25;

  const channelScores: Record<UnrestChannelKey, number> = {
    subsistence: famineShare * 1.15,
    extraction: taxStrain * (0.6 + avgReward * 0.6),
    dignity: tyrannyNorm * (0.65 + avgThreat * 0.55),
    autonomy: authStrain * (0.55 + avgReward * 0.5),
    fairness: (tyrannyNorm * 0.5 + taxStrain * 0.5) * 0.9,
  };

  let bestChannel: UnrestChannelKey = 'autonomy';
  let bestScore = -1;
  for (const ch of Object.keys(channelScores) as UnrestChannelKey[]) {
    if (channelScores[ch] > bestScore) {
      bestScore = channelScores[ch];
      bestChannel = ch;
    }
  }

  const targetDomain: FactionProgram['targetDomain'] =
    bestChannel === 'subsistence' || bestChannel === 'extraction'
      ? 'taxPolicy'
      : bestChannel === 'dignity' || bestChannel === 'fairness'
      ? 'justice'
      : 'authority';

  const program: FactionProgram = {
    factionId: faction.id,
    channel: bestChannel,
    targetDomain,
    desiredDirection: -1,
    urgency: Math.round(clamp01(bestScore) * 1000) / 1000,
    computedYear: world.currentYear || 1042,
  };

  if (mode === 'LIVE') {
    const host = world as WorldWithInstMemory;
    if (!host.factionProgramsById) host.factionProgramsById = {};
    host.factionProgramsById[faction.id] = program;
  } else if (mode === 'SHADOW') {
    recordShadowDisagreement(world, {
      module: 'institutional_memory',
      tick: (world.currentYear || 1042) * 12 + (world.month || 1),
      year: world.currentYear || 1042,
      entityId: faction.id,
      seam: `factionProgram:${bestChannel}`,
      baseline: 0,
      proposed: program.urgency,
      delta: program.urgency,
      note: `domain=${targetDomain}`,
    });
  }

  return program;
}