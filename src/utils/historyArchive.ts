import type {
  ArchivedHistoryHighlight,
  ArchivedHistoryRealmStats,
  ArchivedHistoryYearBucket,
  HistoricalEvent,
  WorldState,
} from '../types/world';

const MAX_HIGHLIGHTS_PER_YEAR = 8;
const MAX_NOTABLE_ACTORS_PER_YEAR = 10;
const MAX_HIGHLIGHT_SUMMARY_LEN = 180;

export function isLandmarkHistoryEntry(ev: HistoricalEvent): boolean {
  if (ev.warRecord) return true;
  if (ev.meta?.isSovereign === true) return true;
  if (
    ev.category === 'Coronation' ||
    ev.category === 'Great Cataclysm' ||
    ev.category === 'Assassination' ||
    ev.category === 'Battle' ||
    ev.category === 'Justice & Trials' ||
    ev.category === 'Religious Schism'
  ) {
    return true;
  }
  const id = (ev.id || '').toLowerCase();
  if (
    id === 'hist_1' ||
    id === 'hist_2' ||
    id.startsWith('hist_war_decl') ||
    id.startsWith('hist_war_end') ||
    id.startsWith('hist_peace') ||
    id.startsWith('hist_custom_peace') ||
    id.startsWith('hist_cw_') ||
    id.startsWith('hist_battle') ||
    id.startsWith('hist_clash') ||
    id.startsWith('hist_naval') ||
    id.startsWith('hist_siege') ||
    id.startsWith('hist_sack') ||
    id.startsWith('hist_liberate') ||
    id.startsWith('hist_reconq') ||
    id.startsWith('hist_succ') ||
    id.startsWith('hist_coron') ||
    id.startsWith('hist_palace_coup') ||
    id.startsWith('hist_regency') ||
    id.startsWith('hist_union') ||
    id.startsWith('hist_trial') ||
    id.startsWith('hist_exec') ||
    id.startsWith('hist_plot') ||
    id.startsWith('hist_assass') ||
    id.startsWith('hist_founding') ||
    id.startsWith('hist_abd') ||
    id.startsWith('hist_seced') ||
    id.startsWith('hist_elev') ||
    id.startsWith('hist_schism') ||
    id.startsWith('hist_reformation') ||
    id.startsWith('hist_ecum') ||
    id.startsWith('hist_relic') ||
    id.startsWith('hist_concordat') ||
    id.startsWith('hist_ally') ||
    id.startsWith('hist_oathbreak') ||
    id.startsWith('hist_coalition') ||
    id.startsWith('hist_plague') ||
    id.startsWith('hist_famine') ||
    id.startsWith('hist_merc_mutiny') ||
    id.startsWith('hist_hybrid_cult') ||
    id.startsWith('hist_era_mod')
  ) {
    return true;
  }
  return /\b(civil war|liberty league|separatist|uprising|rebellion|bread riot|tax protest|grain riot|schism|reformation|excommunicat|interdict|great treaty|coalition)\b/i.test(
    `${ev.title || ''} ${ev.description || ''}`
  );
}

function getHighlightPriority(ev: HistoricalEvent): number {
  if (ev.warRecord) return 100;
  if (ev.meta?.isSovereign === true) return 95;
  switch (ev.category) {
    case 'Great Cataclysm': return 92;
    case 'Religious Schism': return 88;
    case 'Coronation': return 85;
    case 'Assassination': return 82;
    case 'Battle': return 78;
    case 'War & Conquest': return 75;
    case 'Justice & Trials': return 68;
    case 'Diplomacy': return 62;
    case 'Dynastic Drama': return 50;
    default: return 35;
  }
}

function extractCasualtyEstimate(ev: HistoricalEvent): number {
  if (ev.warRecord && typeof ev.warRecord.totalCasualties === 'number' && ev.warRecord.totalCasualties > 0) {
    return Math.round(ev.warRecord.totalCasualties);
  }
  const text = `${ev.title || ''} ${ev.description || ''}`;
  const m = text.match(/(\d[\d,]*)\s*(?:casualties|lost at sea|lost|slain|killed|perished|dead|fell)/i);
  if (!m) return 0;
  const parsed = parseInt(m[1].replace(/,/g, ''), 10);
  return Number.isFinite(parsed) && parsed > 0 && parsed < 5_000_000 ? parsed : 0;
}

function extractCrimeLabel(ev: HistoricalEvent, text: string): string | null {
  const metaCrime =
    (typeof ev.meta?.crimeType === 'string' && ev.meta.crimeType.trim()) ||
    (typeof ev.meta?.crimeLabel === 'string' && ev.meta.crimeLabel.trim()) ||
    (typeof ev.meta?.offense === 'string' && ev.meta.offense.trim());
  if (metaCrime) return metaCrime;
  const patterns: Array<[RegExp, string]> = [
    [/high treason|treason|rebellion|sedition/i, 'Treason & Sedition'],
    [/heresy|blasphemy|apostasy|sacrilege|sorcery|witchcraft/i, 'Heresy & Sacrilege'],
    [/murder|assassin|poison|kinslay|regicide/i, 'Murder & Poisoning'],
    [/embezzl|defalcat|treasury|fraud|forger|counterfeit/i, 'Fraud & Embezzlement'],
    [/smuggl|contraband|piracy|bandit|brigand/i, 'Smuggling & Piracy'],
    [/briber|extortion|corrupt/i, 'Corruption & Bribery'],
    [/adulter|bigam|slander|libel|scandal/i, 'Scandal & Dishonor'],
    [/espionage|spying|cipher/i, 'Espionage'],
    [/deserter|desertion|mutiny|coward/i, 'Military Offense'],
  ];
  for (const [rx, label] of patterns) {
    if (rx.test(text)) return label;
  }
  return null;
}

function compactSummary(text: string | undefined): string | undefined {
  if (!text) return undefined;
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return undefined;
  if (cleaned.length <= MAX_HIGHLIGHT_SUMMARY_LEN) return cleaned;
  return `${cleaned.slice(0, MAX_HIGHLIGHT_SUMMARY_LEN - 1).trimEnd()}…`;
}

export function cloneArchivedHistoryCountsByYear(
  src: WorldState['archivedHistoryCountsByYear']
): NonNullable<WorldState['archivedHistoryCountsByYear']> {
  const out: NonNullable<WorldState['archivedHistoryCountsByYear']> = {};
  if (!src) return out;
  for (const [k, v] of Object.entries(src)) {
    if (!v) continue;
    const byRealm: Record<string, ArchivedHistoryRealmStats> | undefined = v.byRealm
      ? Object.fromEntries(Object.entries(v.byRealm).map(([rk, rv]) => [rk, { ...rv }]))
      : undefined;
    out[Number(k)] = {
      ...v,
      ...(byRealm ? { byRealm } : {}),
      ...(v.crimesByType ? { crimesByType: { ...v.crimesByType } } : {}),
      ...(v.notableActors ? { notableActors: { ...v.notableActors } } : {}),
      ...(v.highlights ? { highlights: v.highlights.map((h) => ({ ...h })) } : {}),
    };
  }
  return out;
}

function trimActorMap(actors: Record<string, number>): Record<string, number> {
  const entries = Object.entries(actors);
  if (entries.length <= MAX_NOTABLE_ACTORS_PER_YEAR) return actors;
  entries.sort((a, b) => b[1] - a[1]);
  return Object.fromEntries(entries.slice(0, MAX_NOTABLE_ACTORS_PER_YEAR));
}

export function recordEvictedHistoryCounts(world: WorldState | undefined, evicted: HistoricalEvent[]): void {
  if (!world || evicted.length === 0) return;
  if (!world.archivedHistoryCountsByYear) world.archivedHistoryCountsByYear = {};

  for (const ev of evicted) {
    const y = ev.year || world.currentYear || 1042;
    const bucket: ArchivedHistoryYearBucket = world.archivedHistoryCountsByYear[y] || {
      wars: 0,
      battles: 0,
      rebellions: 0,
      coronations: 0,
      trials: 0,
      plots: 0,
      diplomacy: 0,
      cataclysms: 0,
      foundings: 0,
      totalEvents: 0,
      successions: 0,
      religious: 0,
      dynastic: 0,
      cultural: 0,
      economic: 0,
      casualties: 0,
      byRealm: {},
      crimesByType: {},
      notableActors: {},
      highlights: [],
    };

    const text = `${ev.title || ''} ${ev.description || ''}`;
    const id = (ev.id || '').toLowerCase();

    bucket.totalEvents = (bucket.totalEvents || 0) + 1;

    const isWar = Boolean(ev.warRecord) || id.startsWith('hist_war_') || id.startsWith('hist_cw_');
    const isBattle =
      ev.category === 'Battle' ||
      id.startsWith('hist_battle') ||
      id.startsWith('hist_clash') ||
      id.startsWith('hist_naval') ||
      id.startsWith('hist_siege') ||
      id.startsWith('hist_sack');
    const isRebellion =
      id.startsWith('hist_cw_') ||
      /\b(civil war|liberty league|separatist|uprising|rebellion|pretender|bread riot|tax protest|grain riot)\b/i.test(text);
    const isSovereignCor =
      ev.meta?.isSovereign === true ||
      (ev.category === 'Coronation' &&
        ev.meta?.isSovereign !== false &&
        !id.startsWith('hist_banner') &&
        !id.startsWith('hist_charter') &&
        !id.startsWith('hist_vault') &&
        !id.startsWith('hist_upgrade'));
    const isTrial =
      ev.category === 'Justice & Trials' ||
      /\b(trial|executed|hanged|beheaded|embezzl|forged claim|banished|interdict|insolvent|imprisoned)\b/i.test(text);
    const isPlot =
      ev.category === 'Assassination' ||
      (/\b(plot|murder|assassination|poison|blackmail|treasonous scheme|foiled)\b/i.test(text) &&
        ev.category !== 'Justice & Trials');
    const isDiplomacy =
      ev.category === 'Diplomacy' ||
      /\b(treaty|alliance|tributary|vassal|coalition|trade pact|embargo|charter|sovereignty)\b/i.test(text);
    const isCataclysm =
      ev.category === 'Great Cataclysm' ||
      /\b(black death|plague|pestilence|famine|blight|earthquake|flood|hurricane)\b/i.test(text);
    const isFounding =
      id.startsWith('hist_founding') ||
      id.startsWith('hist_upgrade') ||
      /\b(founded|chartered|elevated|grand bourse|cathedral|citadel|harbor|monument|wonders|rebuilt|civic expansion)\b/i.test(text);
    const isSuccession =
      isSovereignCor ||
      id.startsWith('hist_succ') ||
      id.startsWith('hist_abd') ||
      id.startsWith('hist_regency') ||
      id.startsWith('hist_palace_coup') ||
      id.startsWith('hist_heir_loss');
    const isReligious =
      ev.category === 'Religious Schism' ||
      id.startsWith('hist_schism') ||
      id.startsWith('hist_synod') ||
      id.startsWith('hist_reformation') ||
      id.startsWith('hist_ecum') ||
      id.startsWith('hist_relic') ||
      id.startsWith('hist_conv') ||
      /\b(schism|heresy|synod|reformation|excommunicat|interdict|crusade|conversion|canoniz)\b/i.test(text);
    const isCultural =
      id.startsWith('hist_hybrid_cult') ||
      id.startsWith('hist_assim') ||
      id.startsWith('hist_div_') ||
      id.startsWith('hist_tech') ||
      id.startsWith('hist_insp_art') ||
      /\b(hybrid culture|cultural|masterwork|codex|chronicle|innovation|academy|university)\b/i.test(text);
    const isEconomic =
      id.startsWith('hist_tradefair') ||
      id.startsWith('hist_mine_') ||
      id.startsWith('hist_insp_trade') ||
      /\b(trade fair|tariff|embargo|mine |gold vein|treasury|loan|debt|bankrupt|default|guild|caravan)\b/i.test(text);
    const isDynastic = ev.category === 'Dynastic Drama' || id.startsWith('hist_birth') || id.startsWith('hist_coming_of_age');

    if (isWar) bucket.wars += 1;
    if (isBattle) bucket.battles += 1;
    if (isRebellion) bucket.rebellions += 1;
    if (isSovereignCor) bucket.coronations += 1;
    if (isTrial) bucket.trials += 1;
    if (isPlot) bucket.plots += 1;
    if (isDiplomacy) bucket.diplomacy += 1;
    if (isCataclysm) bucket.cataclysms += 1;
    if (isFounding) bucket.foundings += 1;
    if (isSuccession) bucket.successions = (bucket.successions || 0) + 1;
    if (isReligious) bucket.religious = (bucket.religious || 0) + 1;
    if (isCultural) bucket.cultural = (bucket.cultural || 0) + 1;
    if (isEconomic) bucket.economic = (bucket.economic || 0) + 1;
    if (isDynastic) bucket.dynastic = (bucket.dynastic || 0) + 1;

    const casualties = isBattle || isWar ? extractCasualtyEstimate(ev) : 0;
    if (casualties > 0) {
      bucket.casualties = (bucket.casualties || 0) + casualties;
    }

    // Per-realm rollup so single-realm chronicles retain accurate archived totals
    if (ev.realmId) {
      if (!bucket.byRealm) bucket.byRealm = {};
      const rStat = bucket.byRealm[ev.realmId] || {
        total: 0,
        wars: 0,
        battles: 0,
        rebellions: 0,
        trials: 0,
        diplomacy: 0,
        cataclysms: 0,
        foundings: 0,
        religious: 0,
        casualties: 0,
      };
      rStat.total += 1;
      if (isWar) rStat.wars += 1;
      if (isBattle) rStat.battles += 1;
      if (isRebellion) rStat.rebellions += 1;
      if (isTrial) rStat.trials += 1;
      if (isDiplomacy) rStat.diplomacy += 1;
      if (isCataclysm) rStat.cataclysms += 1;
      if (isFounding) rStat.foundings += 1;
      if (isReligious) rStat.religious += 1;
      if (casualties > 0) rStat.casualties += casualties;
      bucket.byRealm[ev.realmId] = rStat;
    }

    // Crime-type distribution for evicted trials
    if (isTrial) {
      const crimeLabel = extractCrimeLabel(ev, text);
      if (crimeLabel) {
        if (!bucket.crimesByType) bucket.crimesByType = {};
        bucket.crimesByType[crimeLabel] = (bucket.crimesByType[crimeLabel] || 0) + 1;
      }
    }

    // Track notable actors involved in evicted events
    if (ev.primaryActorId || ev.secondaryActorId) {
      if (!bucket.notableActors) bucket.notableActors = {};
      if (ev.primaryActorId) {
        bucket.notableActors[ev.primaryActorId] = (bucket.notableActors[ev.primaryActorId] || 0) + 1;
      }
      if (ev.secondaryActorId && ev.secondaryActorId !== ev.primaryActorId) {
        bucket.notableActors[ev.secondaryActorId] = (bucket.notableActors[ev.secondaryActorId] || 0) + 1;
      }
    }

    // Preserve concise highlights for the most significant evicted events
    if (ev.title) {
      if (!bucket.highlights) bucket.highlights = [];
      const alreadyStored = bucket.highlights.some(
        (h) => (ev.id && h.id === ev.id) || h.title === ev.title
      );
      if (!alreadyStored) {
        const candidate: ArchivedHistoryHighlight = {
          id: ev.id || `arch_${y}_${bucket.highlights.length}`,
          title: ev.title.length > 96 ? `${ev.title.slice(0, 95).trimEnd()}…` : ev.title,
          category: ev.category,
          ...(ev.realmId ? { realmId: ev.realmId } : {}),
          ...(ev.primaryActorId ? { primaryActorId: ev.primaryActorId } : {}),
          ...(compactSummary(ev.description) ? { summary: compactSummary(ev.description) } : {}),
        };
        if (bucket.highlights.length < MAX_HIGHLIGHTS_PER_YEAR) {
          bucket.highlights.push(candidate);
        } else {
          // Replace the lowest-priority stored highlight if this evicted event is more important
          const candPrio = getHighlightPriority(ev);
          let worstIdx = -1;
          let worstPrio = candPrio;
          for (let i = 0; i < bucket.highlights.length; i++) {
            const p = getHighlightPriority({
              id: bucket.highlights[i].id,
              year: y,
              title: bucket.highlights[i].title,
              category: bucket.highlights[i].category as HistoricalEvent['category'],
              description: bucket.highlights[i].summary || '',
            });
            if (p < worstPrio) {
              worstPrio = p;
              worstIdx = i;
            }
          }
          if (worstIdx >= 0) {
            bucket.highlights[worstIdx] = candidate;
          }
        }
      }
    }

    world.archivedHistoryCountsByYear[y] = bucket;
  }

  // Keep notableActors maps compact
  for (const bucket of Object.values(world.archivedHistoryCountsByYear)) {
    if (bucket?.notableActors) {
      bucket.notableActors = trimActorMap(bucket.notableActors);
    }
  }
}
