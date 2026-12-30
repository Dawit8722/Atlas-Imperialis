import { WorldState, Army } from '../../types/world';
import { SIEGE_GARRISON_MIN_RATIO } from '../../engine/warfareEngine';
import { isPersonalOrCivicEvent, shouldReportScopedEvent } from '../../engine/eventScope';
import { getUnifiedHistory } from '../../engine/historyReadModel';

export type InboxPriority = 'urgent' | 'notable' | 'digest';
export type InboxCategory =
  | 'court'
  | 'war'
  | 'siege'
  | 'finance'
  | 'succession'
  | 'diplomacy'
  | 'calamity';

export interface InboxTargetRef {
  type: 'realm' | 'burg' | 'army' | 'character';
  id: string;
}

export interface InboxItem {
  id: string;
  year: number;
  month?: number;
  priority: InboxPriority;
  category: InboxCategory;
  title: string;
  summary: string;
  meta: string;
  target?: InboxTargetRef;
  actionLabel?: string;
  actionKind?: 'court_event' | 'budget' | 'war_panel' | 'chronicles' | 'inspect';
  read: boolean;
}

export interface SiegeReadinessInfo {
  siegeId: string;
  holdingId: string;
  holdingName: string;
  besiegerCount: number;
  garrisonCount: number;
  requiredCount: number;
  ratio: number;
  isReady: boolean;
  monthsActive: number;
  logisticsStrain: number;
}

export function getArmyTroopCount(army?: Army | null): number {
  if (!army) return 0;
  return (army.regiments || []).reduce((sum, r) => sum + Math.max(0, r.count || 0), 0);
}

export function computeSiegeReadiness(world: WorldState): SiegeReadinessInfo[] {
  const armiesById = new Map((world.armies || []).map((a) => [a.id, a]));
  return (world.activeSieges || []).map((siege) => {
    const army = armiesById.get(siege.besiegerArmyId);
    const besiegerCount = getArmyTroopCount(army);
    const garrisonCount = Math.max(1, siege.garrisonCount || 0);
    const requiredCount = Math.ceil(garrisonCount * SIEGE_GARRISON_MIN_RATIO);
    const ratio = besiegerCount / garrisonCount;
    return {
      siegeId: siege.id,
      holdingId: siege.holdingId,
      holdingName: siege.holdingName || 'Fortress',
      besiegerCount,
      garrisonCount,
      requiredCount,
      ratio,
      isReady: besiegerCount >= requiredCount,
      monthsActive: siege.monthsActive || 0,
      logisticsStrain: Math.max(0, Math.min(1, army?.logisticsStrain || 0)),
    };
  });
}

export function resolveBurgForHoldingId(world: WorldState, holdingId?: string) {
  if (!holdingId) return undefined;
  const cleanId = holdingId.replace(/^holding_/, '');
  return (world.burgs || []).find((b) => b.id === holdingId || b.id === cleanId);
}

export function buildInboxItems(
  world: WorldState,
  dismissedIds: Set<string>,
  readIds: Set<string>,
  isObserver: boolean
): InboxItem[] {
  const items: InboxItem[] = [];
  const playerRealmId = !isObserver && world.appMode === 'game' ? world.playerRealmId : null;
  const realmById = new Map((world.realms || []).map((r) => [r.id, r]));
  const playerRealm = playerRealmId ? realmById.get(playerRealmId) : undefined;

  // 1. Pending Court Decisions (Urgent for player ruler)
  if (playerRealm) {
    for (const ev of world.pendingWorldEvents || []) {
      if (ev.realmId !== playerRealm.id) continue;
      const id = `pending_${ev.id}`;
      if (dismissedIds.has(id)) continue;
      items.push({
        id,
        year: ev.year || world.currentYear,
        month: world.month,
        priority: 'urgent',
        category: 'court',
        title: ev.title || 'Court Decision Awaits',
        summary: ev.description || 'Your council awaits your ruling.',
        meta: `${playerRealm.name} · Year ${ev.year || world.currentYear}`,
        target: { type: 'realm', id: playerRealm.id },
        actionLabel: 'Decide Now',
        actionKind: 'court_event',
        read: readIds.has(id),
      });
    }

    // 2. Crown Bankruptcy
    const untilYear = playerRealm.budget?.bankruptcyUntilYear || 0;
    if (untilYear > world.currentYear) {
      const id = `bankrupt_${playerRealm.id}_${untilYear}`;
      if (!dismissedIds.has(id)) {
        items.push({
          id,
          year: world.currentYear,
          priority: 'urgent',
          category: 'finance',
          title: 'Crown Bankruptcy Active',
          summary: `Credit is suspended and army morale ceilings are halved until Year ${untilYear}.`,
          meta: `${playerRealm.name} · Until ${untilYear} AC`,
          target: { type: 'realm', id: playerRealm.id },
          actionLabel: 'Open Budget',
          actionKind: 'budget',
          read: readIds.has(id),
        });
      }
    }
  }

  // 3. Active Wars
  for (const war of world.activeWars || []) {
    const isPlayerInvolved =
      Boolean(playerRealmId) &&
      (war.attackerRealmId === playerRealmId || war.defenderRealmId === playerRealmId);
    if (!isObserver && playerRealmId && !isPlayerInvolved) continue;
    const id = `war_${war.id}`;
    if (dismissedIds.has(id)) continue;
    const atk = realmById.get(war.attackerRealmId);
    const def = realmById.get(war.defenderRealmId);
    const warTitle = `${atk?.name || 'Aggressor'} vs. ${def?.name || 'Defender'}`;
    const months = Math.max(0, war.monthsActive || 0);
    items.push({
      id,
      year: world.currentYear,
      priority: isPlayerInvolved ? 'urgent' : 'notable',
      category: 'war',
      title: warTitle,
      summary:
        months >= 7
          ? `Active campaign (${months} months). Invading forces past 7 months suffer rising logistics strain and treasury drag.`
          : `Active conflict${war.casusBelli ? ` — ${war.casusBelli}` : ''}.`,
      meta: `${atk?.name || 'Unknown'} · ${def?.name || 'Unknown'} · Month ${months}`,
      target: atk ? { type: 'realm', id: atk.id } : undefined,
      actionLabel: isPlayerInvolved ? 'War Room' : 'Focus Map',
      actionKind: isPlayerInvolved ? 'war_panel' : 'inspect',
      read: readIds.has(id),
    });
  }

  // 4. Active Sieges & 2.2x readiness
  for (const sr of computeSiegeReadiness(world)) {
    const burg = resolveBurgForHoldingId(world, sr.holdingId);
    const id = `siege_${sr.siegeId}`;
    if (dismissedIds.has(id)) continue;
    const needsReinforce = !sr.isReady;
    items.push({
      id,
      year: world.currentYear,
      priority: needsReinforce ? 'notable' : 'digest',
      category: 'siege',
      title: needsReinforce
        ? `Siege Understrength: ${sr.holdingName}`
        : `Siege Active: ${sr.holdingName}`,
      summary: needsReinforce
        ? `${sr.besiegerCount.toLocaleString()} besiegers vs. ${sr.garrisonCount.toLocaleString()} garrison (${sr.ratio.toFixed(1)}×). Needs ${sr.requiredCount.toLocaleString()} troops (${SIEGE_GARRISON_MIN_RATIO}×) to maintain siege.`
        : `${sr.besiegerCount.toLocaleString()} besiegers (${sr.ratio.toFixed(1)}× garrison) active for ${sr.monthsActive} mo.${sr.logisticsStrain > 0.05 ? ` Supply strain ${Math.round(sr.logisticsStrain * 100)}%.` : ''}`,
      meta: `Siege · Month ${sr.monthsActive}`,
      target: burg ? { type: 'burg', id: burg.id } : undefined,
      actionLabel: 'Focus Map',
      actionKind: 'inspect',
      read: readIds.has(id),
    });
  }

  // 5. Armies with Extended-Campaign Supply Strain (7-month logistics constraint)
  for (const army of world.armies || []) {
    const strain = army.logisticsStrain || 0;
    if (strain < 0.08) continue;
    if (!isObserver && playerRealmId && army.realmId !== playerRealmId) continue;
    const id = `supply_${army.id}`;
    if (dismissedIds.has(id)) continue;
    const realm = army.realmId ? realmById.get(army.realmId) : undefined;
    items.push({
      id,
      year: world.currentYear,
      priority: strain >= 0.35 ? 'urgent' : 'notable',
      category: 'siege',
      title: `Supply Strain: ${army.name || 'Field Army'}`,
      summary: `Campaign logistics strain is ${Math.round(strain * 100)}% after prolonged operations past 7 months. Expect slower sieges, higher upkeep, and attrition.`,
      meta: `${realm?.name || 'Realm'} · ${getArmyTroopCount(army).toLocaleString()} troops`,
      target: { type: 'army', id: army.id },
      actionLabel: 'Inspect Army',
      actionKind: 'inspect',
      read: readIds.has(id),
    });
  }

  // 6. Recent Chronicle Digest (last 2 years, capped; domestic/coming-of-age/construction scoped to player realm & royal/selected house)
  const charById = new Map((world.characters || []).map((c) => [c.id, c]));
  const recent = getUnifiedHistory(world, { minYear: world.currentYear - 2, ledgerLimit: 1000 })
    .filter((ev) => {
      if (ev.year < world.currentYear - 2) return false;
      if (isPersonalOrCivicEvent(ev)) {
        const isCivicNoActor = /^(hist_build_start_|hist_build_done_|hist_upgrade|hist_ship_launch_)/.test(
          String(ev.id || '')
        );
        return shouldReportScopedEvent(world, {
          realmId: ev.realmId,
          primaryActorId: ev.primaryActorId,
          secondaryActorId: ev.secondaryActorId,
          allowNoActorIfSelectedRealm: isCivicNoActor,
          charById,
        });
      }
      return true;
    })
    .slice(0, isObserver ? 10 : 6);

  for (const ev of recent) {
    const id = `hist_${ev.id}`;
    if (dismissedIds.has(id)) continue;
    const isMajor =
      ev.category === 'Coronation' ||
      ev.category === 'War & Conquest' ||
      ev.category === 'Religious Schism' ||
      ev.category === 'Great Cataclysm';
    const cat: InboxCategory =
      ev.category === 'Coronation' || ev.category === 'Death'
        ? 'succession'
        : ev.category === 'War & Conquest' || ev.category === 'Battle'
        ? 'war'
        : ev.category === 'Diplomacy'
        ? 'diplomacy'
        : ev.category === 'Great Cataclysm'
        ? 'calamity'
        : 'court';
    items.push({
      id,
      year: ev.year,
      priority: isMajor ? 'notable' : 'digest',
      category: cat,
      title: ev.title,
      summary: ev.description,
      meta: `${ev.category} · ${ev.year} AC`,
      target: ev.realmId
        ? { type: 'realm', id: ev.realmId }
        : ev.primaryActorId
        ? { type: 'character', id: ev.primaryActorId }
        : undefined,
      actionLabel: 'Read Annals',
      actionKind: 'chronicles',
      read: readIds.has(id),
    });
  }

  const weight: Record<InboxPriority, number> = { urgent: 0, notable: 1, digest: 2 };
  return items.sort((a, b) => {
    if (weight[a.priority] !== weight[b.priority]) return weight[a.priority] - weight[b.priority];
    return (b.year || 0) - (a.year || 0);
  });
}

export interface AutoPauseDetection {
  reason: string;
  category: keyof import('../../utils/uxPreferences').AutoPauseRules;
}

export function detectAutoPauseTrigger(
  prev: WorldState,
  next: WorldState,
  rules: import('../../utils/uxPreferences').AutoPauseRules
): AutoPauseDetection | null {
  const playerRealmId = next.appMode === 'game' ? next.playerRealmId : null;

  if (rules.courtDecision && playerRealmId) {
    const prevIds = new Set((prev.pendingWorldEvents || []).filter((e) => e.realmId === playerRealmId).map((e) => e.id));
    const hasNew = (next.pendingWorldEvents || []).some((e) => e.realmId === playerRealmId && !prevIds.has(e.id));
    if (hasNew) return { reason: 'Court decision awaiting', category: 'courtDecision' };
  }

  if (rules.warDeclared) {
    const prevWarIds = new Set((prev.activeWars || []).map((w) => w.id));
    const newWar = (next.activeWars || []).find(
      (w) =>
        !prevWarIds.has(w.id) &&
        (!playerRealmId ||
          w.attackerRealmId === playerRealmId ||
          w.defenderRealmId === playerRealmId ||
          (w.attackerAlliedRealmIds || []).includes(playerRealmId) ||
          (w.defenderAlliedRealmIds || []).includes(playerRealmId))
    );
    if (newWar) return { reason: 'War declared', category: 'warDeclared' };
  }

  if (rules.siegeEnded) {
    const nextSiegeIds = new Set((next.activeSieges || []).map((s) => s.id));
    const ended = (prev.activeSieges || []).find((s) => {
      if (nextSiegeIds.has(s.id)) return false;
      if (!playerRealmId) return true;
      if (prev.armies?.some((a) => a.id === s.besiegerArmyId && a.realmId === playerRealmId)) {
        return true;
      }
      if (
        prev.characters?.some(
          (c) =>
            (c.id === s.attackerCommanderId || c.id === s.defenderLeaderId) &&
            c.realmId === playerRealmId
        )
      ) {
        return true;
      }
      if (prev.burgs?.some((b) => b.id === s.holdingId && b.stateId === playerRealmId)) {
        return true;
      }
      if (prev.counties?.some((co) => co.id === s.provinceId && co.realmId === playerRealmId)) {
        return true;
      }
      return false;
    });
    if (ended) return { reason: `Siege ended · ${ended.holdingName}`, category: 'siegeEnded' };
  }

  if (rules.succession && playerRealmId) {
    const prevRuler = prev.realms?.find((r) => r.id === playerRealmId)?.rulerId;
    const nextRuler = next.realms?.find((r) => r.id === playerRealmId)?.rulerId;
    if (prevRuler && nextRuler && prevRuler !== nextRuler) {
      return { reason: 'Succession occurred', category: 'succession' };
    }
  }

  if (rules.bankruptcy && playerRealmId) {
    const prevB = prev.realms?.find((r) => r.id === playerRealmId)?.budget?.bankruptcyUntilYear || 0;
    const nextB = next.realms?.find((r) => r.id === playerRealmId)?.budget?.bankruptcyUntilYear || 0;
    if (nextB > next.currentYear && nextB > prevB) {
      return { reason: 'Crown bankruptcy declared', category: 'bankruptcy' };
    }
  }

  if (rules.logisticsStrain) {
    const crossed = (next.armies || []).find((a) => {
      if (playerRealmId && a.realmId !== playerRealmId) return false;
      const old = (prev.armies || []).find((pa) => pa.id === a.id);
      if (!old) return false;
      return (old.logisticsStrain || 0) < 0.15 && (a.logisticsStrain || 0) >= 0.15;
    });
    if (crossed) {
      return { reason: `Supply strain · ${crossed.name || 'Army'}`, category: 'logisticsStrain' };
    }
  }

  return null;
}
