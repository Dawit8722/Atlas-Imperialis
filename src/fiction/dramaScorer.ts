import type { Burg, HistoricalEvent, Realm, WorldState } from '../types/world';
import type { ScriptoriumFictionOptions } from '../types/compendium';
import type { FocalHubResult, ScoredHistoricalEvent } from './types';

export const DRAMA_WEIGHTS: Record<string, number> = {
  hist_exclave_rebel: 95,      // City breaks away
  hist_palace_coup: 92,        // Crown seizure / coup
  hist_merc_mutiny: 90,        // Unpaid sellswords revolt
  hist_interstate_succ: 85,    // Foreign ruler inherits across borders
  hist_resist: 85,             // Baron refuses summons (>40% crown strength)
  hist_plot_murder: 80,        // Assassination succeeds
  hist_siege_fall: 78,         // Citadel falls to siege
  hist_bankruptcy: 75,         // Sovereign default
  hist_sanct_storm: 72,        // Sanctuary breached by arms
  hist_war_decl: 70,           // War outbreak
  hist_interdict: 68,          // Ecclesiastical interdict
  hist_claimant: 66,           // Claimant war threat
  hist_naval: 65,              // Sea battle (especially with weather anomaly)
  hist_blackmail: 64,          // Coerced blackmail leverage
  hist_famine_riot: 62,        // Starvation uprising
  hist_siege_start: 62,        // Besieging armies encircle walls
  hist_battle: 60,             // Pitched battle / Garrison sally
  hist_secret_exposed: 60,     // Spymaster exposes scandal
  hist_scandal: 58,            // Court scandal erupts
  hist_war_cb: 58,             // Pressed casus belli dispute
  hist_unrest_riot: 56,        // Urban riot
  hist_trial: 55,              // Execution or dramatic judgement
  hist_duel: 54,               // Honor duel
  hist_war_end: 52,            // Peace settlement / conquest cession
  hist_flee: 50,               // Fugitive escapes into exile
  hist_peace: 48,              // Formal peace treaty
  hist_tourney: 40,            // Great tournament / charter fair
  hist_tradefair: 35,          // Grand trade charter fair
  hist_tax_protest: 28,        // Tax resistance
  hist_ai_austerity: 5,        // Background color only
  hist_looted_caravan: 3,      // Background color only (unless huge gold > 500g)
};

const CATEGORY_FALLBACK_WEIGHTS: Record<HistoricalEvent['category'], number> = {
  Assassination: 78,
  'Religious Schism': 70,
  'Great Cataclysm': 68,
  'War & Conquest': 62,
  'Dynastic Drama': 58,
  Battle: 55,
  'Justice & Trials': 52,
  Coronation: 42,
  Diplomacy: 30,
  Death: 25,
};

function matchWeightKey(ev: HistoricalEvent): string {
  const id = (ev.id || '').toLowerCase();
  const prefixes = Object.keys(DRAMA_WEIGHTS).sort((a, b) => b.length - a.length);
  for (const prefix of prefixes) {
    if (id.startsWith(prefix)) return prefix;
  }
  const titleLower = (ev.title || '').toLowerCase();
  if (titleLower.includes('exclave') || titleLower.includes('seced')) return 'hist_exclave_rebel';
  if (titleLower.includes('mutiny')) return 'hist_merc_mutiny';
  if (titleLower.includes('bankruptcy')) return 'hist_bankruptcy';
  if (titleLower.includes('murder') || titleLower.includes('assassin')) return 'hist_plot_murder';
  if (titleLower.includes('naval') || titleLower.includes('sea')) return 'hist_naval';
  if (titleLower.includes('siege') && titleLower.includes('fall')) return 'hist_siege_fall';
  if (titleLower.includes('battle')) return 'hist_battle';
  if (titleLower.includes('trial') || titleLower.includes('execut')) return 'hist_trial';
  if (titleLower.includes('flee') || titleLower.includes('exile')) return 'hist_flee';
  if (titleLower.includes('tournament') || titleLower.includes('tourney')) return 'hist_tourney';
  return `cat_${ev.category}`;
}

export function scoreHistoricalEvent(ev: HistoricalEvent): { score: number; weightKey: string } {
  const weightKey = matchWeightKey(ev);
  let score = DRAMA_WEIGHTS[weightKey] ?? CATEGORY_FALLBACK_WEIGHTS[ev.category] ?? 20;

  // Special boost if looted caravan carried a huge fortune > 500g
  if (weightKey === 'hist_looted_caravan') {
    const metaGold = Number(ev.meta?.goldValue || ev.meta?.cargoValue || 0);
    const goldMatch = (ev.description || '').match(/(\d[\d,]*)\s*(?:g|gold|marks)/i);
    const parsedGold = goldMatch ? Number(goldMatch[1].replace(/,/g, '')) : 0;
    if (Math.max(metaGold, parsedGold) > 500) {
      score = 48;
    }
  }

  // Contextual dramatic modifiers (multi-death, high casualties, storm/squall, garrison sally)
  const descLower = `${ev.title || ''} ${ev.description || ''}`.toLowerCase();
  const totalCas = Number(ev.meta?.totalCasualties || 0);
  if (totalCas >= 1000) score += 10;
  else if (totalCas >= 400) score += 5;
  if (descLower.includes('squall') || descLower.includes('tempest') || descLower.includes('garrison sallied')) {
    score += 8;
  }
  if (ev.warRecord && (ev.warRecord.battlesFought || 0) >= 2) {
    score += 6;
  }

  return { score, weightKey };
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function extractDramaAndFocalHub(
  world: WorldState,
  options?: Partial<ScriptoriumFictionOptions>
): FocalHubResult {
  const allEvents = world.history || [];
  const endYear = options?.endYear ?? (world.currentYear || 1042);
  const startYear = options?.startYear ?? Math.max(0, endYear - 40);

  const windowEvents = allEvents.filter(
    (ev) => (ev.year || 0) >= startYear && (ev.year || 0) <= endYear
  );
  const effectiveEvents = windowEvents.length > 0 ? windowEvents : allEvents;

  const burgs = world.burgs || [];
  const realms = world.realms || [];
  const characters = world.characters || [];

  const burgMatchers = burgs
    .filter((b) => b.name && b.name.length >= 4)
    .map((b) => ({
      burg: b,
      re: new RegExp(`\\b${escapeRegex(b.name)}\\b`, 'i'),
    }));

  const realmMatchers = realms
    .filter((r) => r.name && r.name.length >= 4)
    .map((r) => ({
      realm: r,
      re: new RegExp(`\\b${escapeRegex(r.name)}\\b`, 'i'),
    }));

  const charMatchers = characters
    .filter((c) => c.name && c.name.trim().split(/\s+/).length >= 2)
    .map((c) => ({
      char: c,
      re: new RegExp(`\\b${escapeRegex(c.name.trim())}\\b`, 'i'),
    }));

  const realmById = new Map<string, Realm>(realms.map((r) => [r.id, r]));
  const charById = new Map(characters.map((c) => [c.id, c]));

  const realmScores = new Map<string, number>();
  const burgScores = new Map<string, number>();
  const charScores = new Map<string, number>();

  const bump = (map: Map<string, number>, id: string | undefined, delta: number) => {
    if (!id || delta <= 0) return;
    map.set(id, (map.get(id) || 0) + delta);
  };

  const scoredEvents: ScoredHistoricalEvent[] = effectiveEvents.map((ev) => {
    const { score, weightKey } = scoreHistoricalEvent(ev);
    const involvedChars = new Set<string>();
    const involvedRealms = new Set<string>();
    const involvedBurgs = new Set<string>();

    if (ev.primaryActorId && charById.has(ev.primaryActorId)) {
      involvedChars.add(ev.primaryActorId);
      const actor = charById.get(ev.primaryActorId);
      if (actor?.realmId) involvedRealms.add(actor.realmId);
    }
    if (ev.secondaryActorId && charById.has(ev.secondaryActorId)) {
      involvedChars.add(ev.secondaryActorId);
      const actor = charById.get(ev.secondaryActorId);
      if (actor?.realmId) involvedRealms.add(actor.realmId);
    }
    if (ev.realmId && realmById.has(ev.realmId)) {
      involvedRealms.add(ev.realmId);
    }
    if (ev.warRecord) {
      if (ev.warRecord.attackerRealmId) involvedRealms.add(ev.warRecord.attackerRealmId);
      if (ev.warRecord.defenderRealmId) involvedRealms.add(ev.warRecord.defenderRealmId);
    }

    const text = `${ev.title || ''} ${ev.description || ''}`;
    for (const bm of burgMatchers) {
      if (bm.re.test(text)) {
        involvedBurgs.add(bm.burg.id);
        if (bm.burg.stateId) involvedRealms.add(bm.burg.stateId);
      }
    }
    for (const rm of realmMatchers) {
      if (rm.re.test(text)) {
        involvedRealms.add(rm.realm.id);
      }
    }
    for (const cm of charMatchers) {
      if (cm.re.test(text)) {
        involvedChars.add(cm.char.id);
        if (cm.char.realmId) involvedRealms.add(cm.char.realmId);
      }
    }

    // If no burg directly mentioned, attribute half weight to focal realm's capital
    if (involvedBurgs.size === 0) {
      for (const rId of involvedRealms) {
        const r = realmById.get(rId);
        if (r?.capitalBurgId) involvedBurgs.add(r.capitalBurgId);
      }
    }

    for (const cId of involvedChars) bump(charScores, cId, score);
    for (const rId of involvedRealms) bump(realmScores, rId, score);
    for (const bId of involvedBurgs) bump(burgScores, bId, score);

    return {
      event: ev,
      score,
      weightKey,
      involvedCharIds: Array.from(involvedChars),
      involvedRealmIds: Array.from(involvedRealms),
      involvedBurgIds: Array.from(involvedBurgs),
    };
  });

  // Also inject live simulation friction weights (active wars, sieges, famines, plots, blackmail hooks)
  for (const war of world.activeWars || []) {
    bump(realmScores, war.attackerRealmId, 85);
    bump(realmScores, war.defenderRealmId, 95);
    const defRealm = realmById.get(war.defenderRealmId);
    if (defRealm?.capitalBurgId) bump(burgScores, defRealm.capitalBurgId, 70);
  }
  for (const siege of world.activeSieges || []) {
    const burg = burgs.find((b) => b.name === siege.holdingName || b.id === siege.holdingId);
    if (burg) {
      bump(burgScores, burg.id, 110);
      if (burg.stateId) bump(realmScores, burg.stateId, 80);
    }
  }
  for (const b of burgs) {
    let localTension = 0;
    if (b.isStarving) localTension += 35;
    if ((b.devastation || 0) >= 25) localTension += 30;
    if ((b.unrest || 0) >= 35) localTension += 25;
    if (b.isCapital) localTension += 20;
    bump(burgScores, b.id, localTension);
    if (b.stateId) bump(realmScores, b.stateId, Math.round(localTension * 0.6));
  }
  for (const c of characters) {
    if (c.isAlive === false) continue;
    let intrigueWeight = 0;
    if (c.activeScheme) intrigueWeight += 55;
    if ((c.hooksHeld?.length || 0) > 0) intrigueWeight += 35;
    if ((c.hooksOnMe?.length || 0) > 0) intrigueWeight += 30;
    if (c.role === 'Monarch') intrigueWeight += 25;
    if (c.rivalId) intrigueWeight += 15;
    bump(charScores, c.id, intrigueWeight);
    if (c.realmId) bump(realmScores, c.realmId, Math.round(intrigueWeight * 0.4));
  }

  // Pick Focal Hub (honoring player_selected_realm if set)
  const focusRealmId =
    options?.focusMode === 'player_selected_realm' && options.focusRealmId
      ? options.focusRealmId
      : options?.focusMode === 'player_selected_realm' && world.playerRealmId
        ? world.playerRealmId
        : undefined;

  let hubRealm: Realm | undefined = focusRealmId ? realmById.get(focusRealmId) : undefined;
  let hubBurg: Burg | undefined;
  let hubScore = 0;

  if (hubRealm) {
    const realmBurgs = burgs.filter((b) => b.stateId === hubRealm!.id);
    realmBurgs.sort((a, b) => (burgScores.get(b.id) || 0) - (burgScores.get(a.id) || 0));
    hubBurg = realmBurgs[0] || burgs.find((b) => b.id === hubRealm!.capitalBurgId) || burgs[0];
    hubScore = (realmScores.get(hubRealm.id) || 0) + (hubBurg ? burgScores.get(hubBurg.id) || 0 : 0);
  } else {
    // Pick highest-scoring settlement hub, breaking ties with its realm's combined dramatic intensity
    let bestBurg: Burg | undefined;
    let bestCombined = -1;
    for (const b of burgs) {
      const bScore = burgScores.get(b.id) || 0;
      const rScore = b.stateId ? realmScores.get(b.stateId) || 0 : 0;
      const combined = bScore * 1.15 + rScore * 0.45 + (b.population || 0) * 0.001;
      if (combined > bestCombined) {
        bestCombined = combined;
        bestBurg = b;
      }
    }
    hubBurg = bestBurg || burgs[0];
    hubRealm = (hubBurg?.stateId ? realmById.get(hubBurg.stateId) : undefined) || realms[0];
    hubScore = Math.round(bestCombined > 0 ? bestCombined : 0);
  }

  // Gather events touching this Focal Hub or its Sovereign Realm, ranked by salience
  const hubEvents = scoredEvents
    .filter((se) => {
      if (hubBurg && se.involvedBurgIds.includes(hubBurg.id)) return true;
      if (hubRealm && se.involvedRealmIds.includes(hubRealm.id)) return true;
      return false;
    })
    .sort((a, b) => b.score - a.score || a.event.year - b.event.year);

  const fallbackSorted = scoredEvents
    .slice()
    .sort((a, b) => b.score - a.score || a.event.year - b.event.year);

  return {
    hubBurg,
    hubRealm,
    hubScore,
    startYear,
    endYear,
    scoredEvents: fallbackSorted,
    hubEvents: hubEvents.length >= 3 ? hubEvents : fallbackSorted,
    realmScores,
    burgScores,
    charScores,
  };
}
