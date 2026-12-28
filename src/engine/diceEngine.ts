import { counterUnit } from './proceduralDepthCore';

export type DiceOutcomeTier =
  | 'critical_success'
  | 'success'
  | 'partial'
  | 'failure'
  | 'critical_failure';

export type DiceRollMode = 'normal' | 'advantage' | 'disadvantage';

export interface DiceRollResult {
  diceLabel: string; // e.g. "2d10"
  sides: number;
  rolls: number[];
  droppedRolls?: number[];
  rollMode?: DiceRollMode;
  rawSum: number;
  modifier: number;
  statName: string;
  total: number;
  dc: number;
  tier: DiceOutcomeTier;
  tierLabel: string;
  summary: string;
}

export interface OpposedBattleDiceResult {
  attackerRolls: [number, number];
  defenderRolls: [number, number];
  attackerSum: number;
  defenderSum: number;
  attackerMultiplier: number;
  defenderMultiplier: number;
  diceSwingPct: number;
  attackerCrit: boolean;
  defenderCrit: boolean;
  attackerFumble?: boolean;
  defenderFumble?: boolean;
  summary: string;
}

export interface DiceCheckOdds {
  criticalSuccessPct: number;
  successPct: number; // Includes critical_success
  partialPct: number;
  failurePct: number;
  criticalFailurePct: number;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

let _fallbackDieSeq = 0;
function rollDie(sides: number, rng?: () => number): number {
  const safeSides = Math.max(2, Math.floor(sides));
  const raw = rng
    ? rng()
    : counterUnit('dice_fallback', 'roll_die', safeSides, _fallbackDieSeq++, 'd');
  const safeR = Number.isFinite(raw) ? clamp(raw, 0, 0.999999999) : 0.5;
  return Math.floor(safeR * safeSides) + 1;
}

/**
 * Creates a lightweight deterministic PRNG function compatible with `rng?: () => number`.
 */
export function createDiceRng(seed: string | number): () => number {
  const str = String(seed);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  let state = (h || 0x9e3779b9) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getTierLabel(tier: DiceOutcomeTier): string {
  switch (tier) {
    case 'critical_success':
      return 'Critical Triumph';
    case 'success':
      return 'Success';
    case 'partial':
      return 'Mixed Fortune';
    case 'failure':
      return 'Setback';
    case 'critical_failure':
      return 'Critical Blunder';
  }
}

export function formatDiceOutcomeNarrative(tier: DiceOutcomeTier): string {
  switch (tier) {
    case 'critical_success':
      return 'with extraordinary distinction';
    case 'success':
      return 'with steady competence';
    case 'partial':
      return 'by a narrow margin';
    case 'failure':
      return 'falling short of expectations';
    case 'critical_failure':
      return 'in a grave setback';
  }
}

function evaluateDiceCheckTier(
  rawSum: number,
  total: number,
  dc: number,
  minRaw: number,
  maxRaw: number
): DiceOutcomeTier {
  // Natural minimum (e.g. snake eyes) can never be a critical triumph
  if (rawSum <= minRaw) {
    return total >= dc ? 'partial' : 'critical_failure';
  }
  // Natural maximum (e.g. double 10s) is a critical triumph unless hopelessly outmatched
  if (rawSum >= maxRaw) {
    return total >= dc - 4 ? 'critical_success' : 'success';
  }
  if (total >= dc + 6) {
    return 'critical_success';
  }
  if (total <= dc - 7) {
    return 'critical_failure';
  }
  if (total >= dc) {
    return 'success';
  }
  if (total >= dc - 3) {
    return 'partial';
  }
  return 'failure';
}

/**
 * Tabletop-style dice check for court decisions, schemes, duels, and realm events.
 * Uses 2d10 (bell curve 2..20) + stat modifier against a Difficulty Class (DC).
 * Supports optional advantage/disadvantage (rolls 1 extra die and drops lowest/highest).
 */
export function rollDiceCheck(params: {
  sides?: number;
  count?: number;
  modifier: number;
  statName: string;
  dc: number;
  rng?: () => number;
  rollMode?: DiceRollMode;
}): DiceRollResult {
  const sides = Math.max(2, Math.floor(params.sides ?? 10));
  const count = Math.max(1, Math.floor(params.count ?? 2));
  const rollMode: DiceRollMode = params.rollMode ?? 'normal';

  const totalDiceToRoll = rollMode === 'normal' ? count : count + 1;
  const allRolls: number[] = [];
  for (let i = 0; i < totalDiceToRoll; i++) {
    allRolls.push(rollDie(sides, params.rng));
  }

  let rolls = allRolls;
  let droppedRolls: number[] | undefined;

  if (rollMode !== 'normal') {
    const indexed = allRolls.map((v, idx) => ({ v, idx }));
    indexed.sort((a, b) => (rollMode === 'advantage' ? a.v - b.v : b.v - a.v));
    const droppedIdx = indexed[0].idx;
    droppedRolls = [allRolls[droppedIdx]];
    rolls = allRolls.filter((_, idx) => idx !== droppedIdx);
  }

  const rawSum = rolls.reduce((a, b) => a + b, 0);
  const modifier = Math.round(params.modifier);
  const total = rawSum + modifier;
  const dc = Math.round(params.dc);
  const maxRaw = sides * count;
  const minRaw = count;

  const tier = evaluateDiceCheckTier(rawSum, total, dc, minRaw, maxRaw);

  const diceLabel = `${count}d${sides}`;
  const modSign = modifier >= 0 ? `+${modifier}` : `${modifier}`;
  const modeTag =
    rollMode === 'advantage'
      ? ' (Adv)'
      : rollMode === 'disadvantage'
      ? ' (Dis)'
      : '';
  const tierLabel = getTierLabel(tier);
  const summary = `${diceLabel}${modeTag} [${rolls.join(', ')}] ${modSign} (${params.statName}) = ${total} vs DC ${dc} · ${tierLabel}`;

  return {
    diceLabel,
    sides,
    rolls,
    ...(droppedRolls ? { droppedRolls, rollMode } : {}),
    rawSum,
    modifier,
    statName: params.statName,
    total,
    dc,
    tier,
    tierLabel,
    summary,
  };
}

/**
 * Computes exact outcome probabilities (0..100%) for a dice check,
 * useful for UI difficulty badges and AI decision weighting.
 */
export function getDiceCheckProbabilities(params: {
  sides?: number;
  count?: number;
  modifier: number;
  dc: number;
  rollMode?: DiceRollMode;
}): DiceCheckOdds {
  const sides = Math.max(2, Math.floor(params.sides ?? 10));
  const count = Math.max(1, Math.floor(params.count ?? 2));
  const modifier = Math.round(params.modifier);
  const dc = Math.round(params.dc);
  const rollMode: DiceRollMode = params.rollMode ?? 'normal';
  const minRaw = count;
  const maxRaw = sides * count;

  // Build exact distribution over rawSum
  const dist = new Map<number, number>();

  if (rollMode === 'normal') {
    let dp = new Map<number, number>([[0, 1]]);
    for (let d = 0; d < count; d++) {
      const next = new Map<number, number>();
      for (const [sum, ways] of dp.entries()) {
        for (let face = 1; face <= sides; face++) {
          next.set(sum + face, (next.get(sum + face) || 0) + ways);
        }
      }
      dp = next;
    }
    const totalWays = Math.pow(sides, count);
    for (const [sum, ways] of dp.entries()) {
      dist.set(sum, ways / totalWays);
    }
  } else {
    // Advantage/disadvantage: roll count + 1 dice and drop min/max
    // Use exact enumeration when small (<= 10^4), else deterministic stratified approximation
    const totalOutcomes = Math.pow(sides, count + 1);
    if (totalOutcomes <= 15000) {
      const counts = new Map<number, number>();
      const cur = new Array<number>(count + 1).fill(1);
      const walk = (depth: number) => {
        if (depth === count + 1) {
          let sum = 0;
          let ext = cur[0];
          for (let i = 0; i < cur.length; i++) {
            sum += cur[i];
            if (rollMode === 'advantage' ? cur[i] < ext : cur[i] > ext) {
              ext = cur[i];
            }
          }
          const kept = sum - ext;
          counts.set(kept, (counts.get(kept) || 0) + 1);
          return;
        }
        for (let f = 1; f <= sides; f++) {
          cur[depth] = f;
          walk(depth + 1);
        }
      };
      walk(0);
      for (const [sum, ways] of counts.entries()) {
        dist.set(sum, ways / totalOutcomes);
      }
    } else {
      const rng = createDiceRng(`${sides}_${count}_${rollMode}`);
      const samples = 4000;
      for (let i = 0; i < samples; i++) {
        const res = rollDiceCheck({
          sides,
          count,
          modifier,
          statName: '',
          dc,
          rollMode,
          rng,
        });
        dist.set(res.rawSum, (dist.get(res.rawSum) || 0) + 1 / samples);
      }
    }
  }

  let critSuccess = 0;
  let success = 0;
  let partial = 0;
  let failure = 0;
  let critFailure = 0;

  for (const [rawSum, prob] of dist.entries()) {
    const tier = evaluateDiceCheckTier(rawSum, rawSum + modifier, dc, minRaw, maxRaw);
    if (tier === 'critical_success') {
      critSuccess += prob;
      success += prob;
    } else if (tier === 'success') {
      success += prob;
    } else if (tier === 'partial') {
      partial += prob;
    } else if (tier === 'failure') {
      failure += prob;
    } else {
      critFailure += prob;
    }
  }

  const pct = (p: number) => Math.round(p * 1000) / 10;
  return {
    criticalSuccessPct: pct(critSuccess),
    successPct: pct(success),
    partialPct: pct(partial),
    failurePct: pct(failure),
    criticalFailurePct: pct(critFailure),
  };
}

/**
 * Opposed 2d10 battlefield dice roll for engagements and sieges.
 * Translates natural rolls into symmetric combat power multipliers and a transparent log entry.
 */
export function rollOpposedBattleDice(rng?: () => number): OpposedBattleDiceResult {
  const a1 = rollDie(10, rng);
  const a2 = rollDie(10, rng);
  const d1 = rollDie(10, rng);
  const d2 = rollDie(10, rng);

  const attackerSum = a1 + a2; // 2..20, avg 11
  const defenderSum = d1 + d2; // 2..20, avg 11

  const attackerCrit = attackerSum >= 19;
  const defenderCrit = defenderSum >= 19;
  const attackerFumble = attackerSum <= 3;
  const defenderFumble = defenderSum <= 3;

  // Centered at 11 -> 1.00x; ranges 0.78x..1.24x symmetrically with crit (+0.06) and fumble (-0.04)
  const attackerMultiplier = clamp(
    Math.round(
      (1.0 +
        (attackerSum - 11) * 0.02 +
        (attackerCrit ? 0.06 : 0) -
        (attackerFumble ? 0.04 : 0)) *
        1000
    ) / 1000,
    0.78,
    1.26
  );
  const defenderMultiplier = clamp(
    Math.round(
      (1.0 +
        (defenderSum - 11) * 0.02 +
        (defenderCrit ? 0.06 : 0) -
        (defenderFumble ? 0.04 : 0)) *
        1000
    ) / 1000,
    0.78,
    1.26
  );

  const diceSwingPct = Math.round((attackerMultiplier - defenderMultiplier) * 100);
  const atkTag = attackerCrit ? ' CRIT!' : attackerFumble ? ' FUMBLE!' : '';
  const defTag = defenderCrit ? ' CRIT!' : defenderFumble ? ' FUMBLE!' : '';
  const summary = `Dice 2d10: Atk [${a1}+${a2}=${attackerSum}${atkTag}] vs Def [${d1}+${d2}=${defenderSum}${defTag}]`;

  return {
    attackerRolls: [a1, a2],
    defenderRolls: [d1, d2],
    attackerSum,
    defenderSum,
    attackerMultiplier,
    defenderMultiplier,
    diceSwingPct,
    attackerCrit,
    defenderCrit,
    attackerFumble,
    defenderFumble,
    summary,
  };
}

export type BattleDiceTier =
  | 'critical_triumph'
  | 'tactical_victory'
  | 'narrow_stalemate'
  | 'tactical_defeat'
  | 'critical_blunder';

export interface OpposedBattleRollResult {
  attRoll: [number, number];
  defRoll: [number, number];
  attTotal: number;
  defTotal: number;
  attMod: number;
  defMod: number;
  margin: number;
  tier: BattleDiceTier;
  tierLabel: string;
  attCrit: boolean;
  defCrit: boolean;
  attFumble: boolean;
  defFumble: boolean;
  attDamageMult: number;
  defDamageMult: number;
  attCasualtyRatio: number;
  defCasualtyRatio: number;
  summary: string;
}

const ORDERED_BATTLE_TIERS: readonly BattleDiceTier[] = [
  'critical_blunder',
  'tactical_defeat',
  'narrow_stalemate',
  'tactical_victory',
  'critical_triumph',
];

export function getBattleDiceTierLabel(tier: BattleDiceTier): string {
  switch (tier) {
    case 'critical_triumph':
      return 'Critical Triumph';
    case 'tactical_victory':
      return 'Tactical Victory';
    case 'narrow_stalemate':
      return 'Narrow Stalemate';
    case 'tactical_defeat':
      return 'Tactical Defeat';
    case 'critical_blunder':
      return 'Critical Blunder';
  }
}

/**
 * Resolves an opposed 2d10 Fate Dice combat check with commander, terrain,
 * weather, and formation modifiers cleanly translating into symmetric tiered casualty ratios.
 */
export function rollOpposedBattleDice2d10(
  attMod: number,
  defMod: number,
  rng?: () => number,
  options?: { attMode?: DiceRollMode; defMode?: DiceRollMode }
): OpposedBattleRollResult {
  const pickPair = (mode: DiceRollMode = 'normal'): [number, number] => {
    if (mode === 'normal') return [rollDie(10, rng), rollDie(10, rng)];
    const trio = [rollDie(10, rng), rollDie(10, rng), rollDie(10, rng)].sort((a, b) => a - b);
    return mode === 'advantage' ? [trio[1], trio[2]] : [trio[0], trio[1]];
  };

  const [a1, a2] = pickPair(options?.attMode);
  const [d1, d2] = pickPair(options?.defMode);

  const attNat = a1 + a2;
  const defNat = d1 + d2;
  const attCrit = a1 === 10 && a2 === 10;
  const defCrit = d1 === 10 && d2 === 10;
  const attFumble = a1 === 1 && a2 === 1;
  const defFumble = d1 === 1 && d2 === 1;

  const roundedAttMod = Math.round(attMod);
  const roundedDefMod = Math.round(defMod);
  const attTotal = attNat + roundedAttMod + (attCrit ? 4 : 0) - (attFumble ? 3 : 0);
  const defTotal = defNat + roundedDefMod + (defCrit ? 4 : 0) - (defFumble ? 3 : 0);
  const margin = attTotal - defTotal;

  // Base tier from margin (0..4)
  let tierIdx =
    margin >= 8
      ? 4
      : margin >= 3
      ? 3
      : margin <= -8
      ? 0
      : margin <= -3
      ? 1
      : 2;

  // Apply symmetric +/-1 tier shifts for unopposed natural crits/fumbles
  const netShift =
    (attCrit ? 1 : 0) -
    (defCrit ? 1 : 0) -
    (attFumble ? 1 : 0) +
    (defFumble ? 1 : 0);
  tierIdx = clamp(tierIdx + netShift, 0, 4);

  const tier = ORDERED_BATTLE_TIERS[tierIdx];

  let attDamageMult = 1.0;
  let defDamageMult = 1.0;
  let attCasualtyRatio = 0.16;
  let defCasualtyRatio = 0.16;

  if (tier === 'critical_triumph') {
    const extra = clamp((margin - 8) * 0.005, 0, 0.04);
    attDamageMult = 1.45;
    defDamageMult = 0.7;
    attCasualtyRatio = Math.round((0.08 - extra * 0.5) * 1000) / 1000;
    defCasualtyRatio = Math.round((0.34 + extra) * 1000) / 1000;
  } else if (tier === 'critical_blunder') {
    const extra = clamp((-margin - 8) * 0.005, 0, 0.04);
    attDamageMult = 0.7;
    defDamageMult = 1.45;
    attCasualtyRatio = Math.round((0.34 + extra) * 1000) / 1000;
    defCasualtyRatio = Math.round((0.08 - extra * 0.5) * 1000) / 1000;
  } else if (tier === 'tactical_victory') {
    attDamageMult = 1.22;
    defDamageMult = 0.85;
    attCasualtyRatio = 0.11;
    defCasualtyRatio = 0.24;
  } else if (tier === 'tactical_defeat') {
    attDamageMult = 0.85;
    defDamageMult = 1.22;
    attCasualtyRatio = 0.24;
    defCasualtyRatio = 0.11;
  } else {
    attDamageMult = 1.02;
    defDamageMult = 1.02;
    attCasualtyRatio = 0.16;
    defCasualtyRatio = 0.16;
  }

  const tierLabel = getBattleDiceTierLabel(tier);
  const aSign = roundedAttMod >= 0 ? `+${roundedAttMod}` : `${roundedAttMod}`;
  const dSign = roundedDefMod >= 0 ? `+${roundedDefMod}` : `${roundedDefMod}`;
  const aExtra = attCrit ? ' +4 (NAT 20!)' : attFumble ? ' -3 (FUMBLE!)' : '';
  const dExtra = defCrit ? ' +4 (NAT 20!)' : defFumble ? ' -3 (FUMBLE!)' : '';
  const summary = `2d10 Clash: Atk [${a1}+${a2}] ${aSign}${aExtra} = ${attTotal} vs Def [${d1}+${d2}] ${dSign}${dExtra} = ${defTotal} · Margin ${margin >= 0 ? `+${margin}` : margin} (${tierLabel})`;

  return {
    attRoll: [a1, a2],
    defRoll: [d1, d2],
    attTotal,
    defTotal,
    attMod: roundedAttMod,
    defMod: roundedDefMod,
    margin,
    tier,
    tierLabel,
    attCrit,
    defCrit,
    attFumble,
    defFumble,
    attDamageMult,
    defDamageMult,
    attCasualtyRatio,
    defCasualtyRatio,
    summary,
  };
}

/**
 * Converts a standard character attribute (typically 1..25, average 10) into a balanced 2d10 modifier.
 */
export function statToDiceModifier(statValue: number | undefined, baseline = 10): number {
  const safe = Number.isFinite(statValue) ? (statValue as number) : baseline;
  return clamp(Math.round((safe - baseline) / 2), -6, 12);
}

export interface OpposedSkillCheckResult {
  diceLabel: string;
  sides: number;
  actorRolls: number[];
  actorDroppedRolls?: number[];
  actorMode: DiceRollMode;
  actorRawSum: number;
  actorMod: number;
  actorTotal: number;
  actorStatName: string;
  opponentRolls: number[];
  opponentDroppedRolls?: number[];
  opponentMode: DiceRollMode;
  opponentRawSum: number;
  opponentMod: number;
  opponentTotal: number;
  opponentStatName: string;
  margin: number;
  actorWon: boolean;
  actorCrit: boolean;
  opponentCrit: boolean;
  actorFumble: boolean;
  opponentFumble: boolean;
  tier: DiceOutcomeTier;
  tierLabel: string;
  summary: string;
}

/**
 * Contested 2d10 skill check between two actors (e.g. Intrigue vs Intrigue,
 * Trial by Combat Prowess vs Champion, Admiral Seamanship vs Admiral, Fugitive vs Bailiff).
 * Supports advantage/disadvantage on either side, bell-curve distribution, and symmetric nat crit/fumble shifts.
 */
export function rollOpposedSkillCheck(params: {
  actorStatName: string;
  actorMod: number;
  actorMode?: DiceRollMode;
  opponentStatName: string;
  opponentMod: number;
  opponentMode?: DiceRollMode;
  sides?: number;
  count?: number;
  tieFavorsActor?: boolean;
  rng?: () => number;
}): OpposedSkillCheckResult {
  const sides = Math.max(2, Math.floor(params.sides ?? 10));
  const count = Math.max(1, Math.floor(params.count ?? 2));
  const actorMode: DiceRollMode = params.actorMode ?? 'normal';
  const opponentMode: DiceRollMode = params.opponentMode ?? 'normal';

  const rollSide = (mode: DiceRollMode) => {
    const totalToRoll = mode === 'normal' ? count : count + 1;
    const all: number[] = [];
    for (let i = 0; i < totalToRoll; i++) all.push(rollDie(sides, params.rng));
    if (mode === 'normal') return { kept: all, dropped: undefined as number[] | undefined };
    const indexed = all.map((v, idx) => ({ v, idx }));
    indexed.sort((a, b) => (mode === 'advantage' ? a.v - b.v : b.v - a.v));
    const dropIdx = indexed[0].idx;
    return {
      kept: all.filter((_, idx) => idx !== dropIdx),
      dropped: [all[dropIdx]],
    };
  };

  const act = rollSide(actorMode);
  const opp = rollSide(opponentMode);
  const minRaw = count;
  const maxRaw = sides * count;

  const actorRawSum = act.kept.reduce((a, b) => a + b, 0);
  const opponentRawSum = opp.kept.reduce((a, b) => a + b, 0);
  const actorCrit = actorRawSum >= maxRaw;
  const opponentCrit = opponentRawSum >= maxRaw;
  const actorFumble = actorRawSum <= minRaw;
  const opponentFumble = opponentRawSum <= minRaw;

  const actorMod = Math.round(params.actorMod);
  const opponentMod = Math.round(params.opponentMod);
  const actorTotal = actorRawSum + actorMod + (actorCrit ? 3 : 0) - (actorFumble ? 3 : 0);
  const opponentTotal = opponentRawSum + opponentMod + (opponentCrit ? 3 : 0) - (opponentFumble ? 3 : 0);
  const margin = actorTotal - opponentTotal;

  const tieFavorsActor = params.tieFavorsActor ?? false;
  let actorWon = margin > 0 || (margin === 0 && tieFavorsActor);

  let tier: DiceOutcomeTier;
  if (actorCrit && !opponentCrit) {
    tier = margin >= -2 ? 'critical_success' : 'success';
    actorWon = margin >= -2;
  } else if (actorFumble && !opponentFumble) {
    tier = margin <= 2 ? 'critical_failure' : 'failure';
    actorWon = margin > 2;
  } else if (opponentCrit && !actorCrit) {
    tier = margin <= 2 ? 'critical_failure' : 'partial';
    actorWon = margin > 2;
  } else if (margin >= 6) {
    tier = 'critical_success';
  } else if (margin >= 1 || (margin === 0 && tieFavorsActor)) {
    tier = 'success';
  } else if (margin >= -2) {
    tier = 'partial';
  } else if (margin <= -7) {
    tier = 'critical_failure';
  } else {
    tier = 'failure';
  }

  const diceLabel = `${count}d${sides}`;
  const tierLabel = getTierLabel(tier);
  const fmtMod = (m: number) => (m >= 0 ? `+${m}` : `${m}`);
  const actTag = actorMode === 'advantage' ? ' Adv' : actorMode === 'disadvantage' ? ' Dis' : '';
  const oppTag = opponentMode === 'advantage' ? ' Adv' : opponentMode === 'disadvantage' ? ' Dis' : '';
  const actCritTag = actorCrit ? ' CRIT!' : actorFumble ? ' FUMBLE!' : '';
  const oppCritTag = opponentCrit ? ' CRIT!' : opponentFumble ? ' FUMBLE!' : '';
  const summary = `${diceLabel} Contested: [${act.kept.join('+')}${actTag}] ${fmtMod(actorMod)} (${params.actorStatName})${actCritTag} = ${actorTotal} vs [${opp.kept.join('+')}${oppTag}] ${fmtMod(opponentMod)} (${params.opponentStatName})${oppCritTag} = ${opponentTotal} · ${tierLabel}`;

  return {
    diceLabel,
    sides,
    actorRolls: act.kept,
    ...(act.dropped ? { actorDroppedRolls: act.dropped } : {}),
    actorMode,
    actorRawSum,
    actorMod,
    actorTotal,
    actorStatName: params.actorStatName,
    opponentRolls: opp.kept,
    ...(opp.dropped ? { opponentDroppedRolls: opp.dropped } : {}),
    opponentMode,
    opponentRawSum,
    opponentMod,
    opponentTotal,
    opponentStatName: params.opponentStatName,
    margin,
    actorWon,
    actorCrit,
    opponentCrit,
    actorFumble,
    opponentFumble,
    tier,
    tierLabel,
    summary,
  };
}