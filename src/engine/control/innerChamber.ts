// src/engine/control/innerChamber.ts
// IC1–IC6: Privy Council roster, portfolio competence, oversight gaps, and delegation health.

import type { Character, Realm, WorldState } from '../../types/world';
import { getControlProfile, getEffectiveSimTuning, type ControlProfileMeta, type SimTuning } from './simTuning';

export type CouncilPortfolioKey =
  | 'steward_fiscal'
  | 'marshal_levies'
  | 'chancellor_pacts'
  | 'justiciar_peace';

export interface CouncilSeatReport {
  portfolio: CouncilPortfolioKey;
  officeTitle: string;
  roleMatches: string[];
  holder?: Character;
  competence: number; // 0-100
  loyalty: number; // 0-100
  delegated: boolean;
  oversightGap: 'none' | 'minor' | 'critical';
  recommendation: string;
}

export interface InnerChamberSnapshot {
  realmId: string;
  profile: ControlProfileMeta;
  tuning: SimTuning;
  seats: CouncilSeatReport[];
  vacantSeats: number;
  delegatedSeats: number;
  criticalGaps: number;
  tyrannyLevel: number;
  consensusScore: number; // 0-100
}

const SEAT_DEFS: Array<{
  portfolio: CouncilPortfolioKey;
  officeTitle: string;
  roleMatches: string[];
  statField: keyof Pick<Character, 'baseStewardship' | 'baseMartial' | 'baseDiplomacy' | 'baseIntrigue' | 'baseLearning'>;
}> = [
  {
    portfolio: 'steward_fiscal',
    officeTitle: 'Lord Steward',
    roleMatches: ['Steward', 'Treasurer', 'Lord Steward'],
    statField: 'baseStewardship',
  },
  {
    portfolio: 'marshal_levies',
    officeTitle: 'High Marshal',
    roleMatches: ['Marshal', 'High Marshal', 'Captain of the Guard', 'Court Champion'],
    statField: 'baseMartial',
  },
  {
    portfolio: 'chancellor_pacts',
    officeTitle: 'Royal Chancellor',
    roleMatches: ['Chancellor', 'Royal Chancellor', 'Diplomat', 'Herald'],
    statField: 'baseDiplomacy',
  },
  {
    portfolio: 'justiciar_peace',
    officeTitle: 'Lord Justiciar',
    roleMatches: ['Spymaster', 'High Judge', 'Magistrate', 'Lord Justiciar', 'Court Chaplain'],
    statField: 'baseLearning',
  },
];

export function evaluateInnerChamber(world: WorldState, realm: Realm): InnerChamberSnapshot {
  const profile = getControlProfile(world);
  const tuning = getEffectiveSimTuning(world);
  const court = (world.characters || []).filter(
    (c) => c.realmId === realm.id && c.isAlive !== false && c.id !== realm.rulerId
  );

  const seats: CouncilSeatReport[] = SEAT_DEFS.map((def) => {
    const holder =
      court.find((c) => def.roleMatches.includes(String(c.role || ''))) ||
      [...court].sort((a, b) => Number(b[def.statField] || 0) - Number(a[def.statField] || 0))[0];
    const statVal = holder ? Number(holder[def.statField] || 8) : 0;
    const competence = holder ? Math.min(100, Math.max(10, Math.round(statVal * 5))) : 0;
    const loyalty = holder ? Math.min(100, Math.max(0, Math.round(holder.loyalty ?? 55))) : 0;
    const delegated = realm.councilTasks?.[def.portfolio] === 'delegated';

    let oversightGap: CouncilSeatReport['oversightGap'] = 'none';
    let recommendation = 'Seat steady under Crown watch.';

    if (!holder) {
      oversightGap = 'critical';
      recommendation = `Appoint a ${def.officeTitle} to restore Privy Council counsel.`;
    } else if (delegated && loyalty < 35) {
      oversightGap = 'critical';
      recommendation = `${holder.name}'s loyalty (${loyalty}) is dangerously low for delegated authority — consider recalling.`;
    } else if (delegated && competence < 45) {
      oversightGap = 'minor';
      recommendation = `${holder.name} holds modest skill (${competence}); review mandates regularly.`;
    } else if (!delegated && profile.defaultAutoDelegate && competence >= 65 && loyalty >= 60) {
      oversightGap = 'minor';
      recommendation = `${holder.name} is well suited to hold a delegated ${def.officeTitle} mandate.`;
    } else if (delegated) {
      recommendation = `Reversible mandate active under ${holder.name} (${competence} skill, ${loyalty} loyalty).`;
    }

    return {
      portfolio: def.portfolio,
      officeTitle: def.officeTitle,
      roleMatches: def.roleMatches,
      holder,
      competence,
      loyalty,
      delegated,
      oversightGap,
      recommendation,
    };
  });

  const vacantSeats = seats.filter((s) => !s.holder).length;
  const delegatedSeats = seats.filter((s) => s.delegated).length;
  const criticalGaps = seats.filter((s) => s.oversightGap === 'critical').length;
  const tyrannyLevel = Math.round(realm.tyranny || 0);
  const avgLoyalty = seats.length > 0 ? seats.reduce((acc, s) => acc + s.loyalty, 0) / seats.length : 50;
  const consensusScore = Math.max(
    0,
    Math.min(100, Math.round(avgLoyalty * 0.75 + (4 - vacantSeats) * 8 - tyrannyLevel * 0.45))
  );

  return {
    realmId: realm.id,
    profile,
    tuning,
    seats,
    vacantSeats,
    delegatedSeats,
    criticalGaps,
    tyrannyLevel,
    consensusScore,
  };
}
