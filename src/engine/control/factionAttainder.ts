// Bridges defeated factions into the REAL judicial bench. Every confederate is
// adjudicated individually (dice/legality/sanctuary/inheritance), then attainted.
import type { WorldState, Character, Faction } from '../../types/world';
import { worldRand, nextDeterministicId } from '../proceduralDepthCore';
import { pushHistoricalEvent } from '../canonicalLedgerEngine';
import { adjudicateTrialWithTraitsAndDice } from '../deathAndJusticeEngine';
import { killCharacter } from '../v17GrandStrategyEngine';
import { recalculateFeudalDemesne } from '../feudalEngine';
import { recordRealmBudgetExtra, recordRealmJournalEntry } from '../economyEngine';

export function resolveDefeatedFaction(w: WorldState, faction: Faction): number {
  const yr = w.currentYear || 1042;
  const roster = [faction.leaderId, ...(faction.members || [])].filter(Boolean);
  const chars = roster
    .map((id) => w.characters.find((c) => c.id === id))
    .filter((c): c is Character => Boolean(c));
  if (chars.length === 0) return 0;

  const realmId = chars.find((c) => c.realmId)?.realmId;
  const realm = realmId ? w.realms.find((r) => r.id === realmId) : undefined;
  const monarch = realm?.rulerId
    ? w.characters.find((c) => c.id === realm.rulerId && c.isAlive !== false)
    : undefined;
  if (!realm || !monarch) return 0;

  let attainted = 0;
  let finesCu = 0;

  for (const lord of chars) {
    if (lord.isAlive === false || lord.id === monarch.id) continue;
    const isRingleader = lord.id === faction.leaderId;

    // 1. REAL bench — writes its own sentence, legality verdict and consequences.
    adjudicateTrialWithTraitsAndDice({
      judge: monarch,
      accused: lord,
      crimeIdOrLabel: isRingleader
        ? 'High Treason & Armed Rebellion'
        : 'Plot Against Liege',
      evidenceStrength: 'Proven',
      allowBribe: !isRingleader,
      sanctuaryChoice: 'auto',
      world: w,
      onKillCharacter: killCharacter,
    });

    if (lord.isAlive === false) continue; // executed — heirs inherit, no attainder

    // 2. Forfeiture. Ringleader always; confederates on a deterministic roll.
    const roll = worldRand(w, 'faction_attainder', faction.id, `${lord.id}_${yr}`);
    const seize = isRingleader || roll < 0.45;

    if (seize) {
      for (const h of w.holdings || []) {
        if (h.ownerId === lord.id) { h.ownerId = monarch.id; h.occupiedByRealmId = undefined; }
      }
      for (const b of w.burgs || []) {
        if (b.ownerId === lord.id) {
          b.ownerId = monarch.id;
          b.unrest = Math.min(100, (b.unrest || 0) + 18);
        }
      }
      for (const ct of w.counties || []) {
        if (ct.rulerId === lord.id) ct.rulerId = monarch.id;
      }
      lord.formerTitle = lord.title;
      lord.title = `Attainted Scion of ${lord.houseName || 'the Reach'}`;
      lord.titleTier = 'Commoner';
      lord.isBanished = !isRingleader && roll < 0.18;
      if (lord.isBanished) lord.realmId = '';
      attainted++;
    } else {
      // 3. Punitive wergild — journaled, so no 8999 bridge drift.
      const fine = Math.round((lord.treasury || 0) * 0.4 * 10) / 10;
      if (fine > 0) {
        lord.treasury = Math.round(((lord.treasury || 0) - fine) * 10) / 10;
        realm.treasury = Math.round(((realm.treasury || 0) + fine) * 10) / 10;
        finesCu += fine;
        recordRealmBudgetExtra(realm, w, 'scutageAndAidsIncome', fine);
        recordRealmJournalEntry(realm, w, {
          statementScope: 'Operating',
          debitAccount: 'Crown Fisc Cash Vault',
          creditAccount: 'Judicial Fines & Confiscations',
          amount: fine,
          memo: `Rebel league wergild levied upon ${lord.name} (${faction.name})`,
          counterparty: lord.name,
        });
      }
      lord.isImprisoned = true;
    }

    lord.loyalty = Math.max(0, (lord.loyalty ?? 55) - 30);
  }

  if (attainted > 0) {
    realm.tyranny = Math.min(100, (realm.tyranny || 0) + attainted * 2);
    recalculateFeudalDemesne(w);
  }

  pushHistoricalEvent(w, {
    id: nextDeterministicId(w, 'hist_attainder'),
    year: yr,
    title: `Attainder of ${faction.name}`,
    category: 'Justice & Trials',
    description: `The Crown broke ${faction.name}: ${chars.length} confederates tried before ${monarch.name}, ${attainted} attainted of their lands, ${Math.round(finesCu)}g in punitive wergild paid into the royal fisc.`,
    realmId: realm.id,
    primaryActorId: monarch.id,
    rootCauseTag: 'coercion',
    tags: ['attainder', 'rebellion'],
  });

  // Dissolve so this can never re-fire.
  w.factions = (w.factions || []).filter((f) => f.id !== faction.id);
  return chars.length;
}

/** Monthly sweep: a faction whose leader is dead, jailed, banished or exiled is broken. */
export function stepFactionAttainder(w: WorldState): number {
  let n = 0;
  for (const f of [...(w.factions || [])]) {
    if (!f.ultimatumIssued) continue;
    const leader = w.characters.find((c) => c.id === f.leaderId);
    const broken =
      !leader || leader.isAlive === false || leader.isImprisoned ||
      leader.isBanished || !leader.realmId;
    if (!broken) continue;
    n += resolveDefeatedFaction(w, f);
  }
  return n;
}