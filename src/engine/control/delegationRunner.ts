// src/engine/control/delegationRunner.ts
// P4: Executes opt-in, reversible council delegation mandates through the exact same
// Command Bus and invariant registry used by players — respecting reserves and anti-spam cadence.

import type { WorldState } from '../../types/world';
import { createCommandEnvelope, resolvePlayerCommandQueue, type CommandEnvelope } from './commandBus';
import { getEffectiveSimTuning } from './simTuning';

export interface DelegationStepResult {
  executed: string[];
  lapsed: Array<{ id: string; verb: string; reason: string }>;
}

/**
 * Evaluates all realms with active 'delegated' council mandates and runs at most one
 * conservative action per portfolio per call through the Command Bus.
 * Safe to invoke quarterly inside advanceTimelineMonths or annually inside advanceTimeline.
 */
export function stepDelegatedCouncilPortfolios(world: WorldState): DelegationStepResult {
  const tuning = getEffectiveSimTuning(world);
  if (!tuning.allowDelegationOnJump) {
    return { executed: [], lapsed: [] };
  }
  const reserveMult = tuning.ministerReserveMult;
  const queue: CommandEnvelope[] = [];
  const realms = world.realms || [];

  for (const realm of realms) {
    const tasks = realm.councilTasks;
    if (!tasks) continue;

    const stewardOn = tasks.steward_fiscal === 'delegated';
    const justiciarOn = tasks.justiciar_peace === 'delegated';
    const marshalOn = tasks.marshal_levies === 'delegated';
    const chancellorOn = tasks.chancellor_pacts === 'delegated';
    if (!stewardOn && !justiciarOn && !marshalOn && !chancellorOn) continue;

    const treasury = realm.treasury || 0;
    const realmBurgs = (world.burgs || []).filter((b) => b.stateId === realm.id);
    const maxUnrest = realmBurgs.reduce((m, b) => Math.max(m, b.unrest || 0), 0);
    const monarch = world.characters?.find((c) => c.id === realm.rulerId && c.isAlive !== false);
    if (!monarch) continue;

    const isAtWar = (world.activeWars || []).some(
      (w) => w.attackerRealmId === realm.id || w.defenderRealmId === realm.id
    );

    if (stewardOn) {
      const debt = realm.budget?.domesticDebtOwed || 0;
      if (debt > 0 && treasury >= Math.round(250 * reserveMult)) {
        queue.push(
          createCommandEnvelope(
            world,
            {
              verb: 'service_domestic_debt',
              realmId: realm.id,
              amountGold: Math.min(100, debt),
            },
            'minister:steward'
          )
        );
      } else if (!isAtWar && treasury < 60 && (realm.budget?.taxPolicy || 'Normal') === 'Low') {
        queue.push(
          createCommandEnvelope(
            world,
            {
              verb: 'adjust_tax_policy',
              realmId: realm.id,
              taxPolicy: 'Normal',
            },
            'minister:steward'
          )
        );
      }
    }

    if (justiciarOn) {
      const assizesCost = Math.round(Math.max(70, realmBurgs.length * 14));
      if (maxUnrest >= 55 && treasury >= assizesCost + Math.round(80 * reserveMult)) {
        queue.push(
          createCommandEnvelope(
            world,
            {
              verb: 'issue_royal_assizes',
              realmId: realm.id,
            },
            'minister:justiciar'
          )
        );
      }
    }

    if (marshalOn && isAtWar) {
      const levyCost = Math.round(Math.max(55, realmBurgs.length * 10));
      if ((monarch.menAtArms || 0) < 800 && treasury >= levyCost + Math.round(120 * reserveMult)) {
        queue.push(
          createCommandEnvelope(
            world,
            {
              verb: 'conscript_royal_levies',
              realmId: realm.id,
            },
            'minister:marshal'
          )
        );
      }
    }

    if (chancellorOn && !isAtWar) {
      const pactsCount = realm.tradePactRealmIds?.length || 0;
      if (pactsCount < 2 && treasury >= Math.round(160 * reserveMult)) {
        queue.push(
          createCommandEnvelope(
            world,
            {
              verb: 'propose_trade_pact',
              realmId: realm.id,
            },
            'minister:chancellor'
          )
        );
      }
    }
  }

  if (queue.length === 0) {
    return { executed: [], lapsed: [] };
  }
  return resolvePlayerCommandQueue(world, queue);
}
