import type {
  Burg,
  Character,
  HistoricalEvent,
  JudicialSentenceRecord,
  Realm,
  SagaStory,
  WarChronicleData,
  WorldState,
} from '../types/world';
import type {
  CompendiumChapter,
  CompendiumPlate,
  CompendiumVoice,
  HistoricalEraCluster,
  SummaryChronicleOptions,
} from '../types/compendium';
import type { BankInstitution, CommodityMarket, CommodityType } from '../types/economy';
import {
  buildAllRealmsFinancialOverview,
  buildConsolidatedRealmsStatements,
  buildConsolidatedTwoDecadeArchive,
  type RealmFinancialOverviewRow,
  type RealmFinancialStatements,
} from './realmAccountingEngine';
import { getChronicleFromLedger } from './canonicalLedgerEngine';
import { getRealmGDP } from './economyEngine';
import { getAllHouseProfiles, type HouseProfile } from './houseEngine';
import { getSettlementBlueprint } from './settlementDevelopmentEngine';
import { countTotalShips, formatFleetComposition } from './navalEngine';
import {
  COUNCIL_OFFICE_DEFS,
  getCouncilTaskLabel,
  getRealmCouncilConfiguration,
} from './childhoodAndCouncilEngine';
import { computeRealmConstitutionalRegime } from './governanceEngine';
import { renderLivesOfTheEraMarkdown, selectLivesOfTheEra } from './livesOfTheEra';
import {
  buildNarrativeScoringBundle,
  evaluateNarrativeSalienceBonus,
  renderNarrativeIntelligenceAppendix,
} from './narrativeIntelligenceEngine';
import { formatSmartFingerprint } from './religion/beliefSystemEngine';
import { alignTitleToGender, formatCharacterDisplayName } from './personalityEngine';
import { getCharacterRankTitle } from './fantasyTables';
import {
  formatHouseLabel,
  isValidNobleHouseName,
  sanitizeChronicleText,
  sanitizeHouseName,
} from './namingEngine';
import { synthesizePostGenesisSagasForCompendium } from './storyGenerator';
import {
  buildDynamicFolioEpigraph,
  getCulturalTexture,
  joinOxford,
  ordinal,
} from './compendiumProseEngine';
import {
  MASTERY_BY_ID,
  evaluateRealmCouncilPolitics,
} from './lifestyleEngine';
import { TECH_BY_ID } from './techEngine';

// ============================================================================
// INTERNAL FORMATTING, PROSE CLEANUP & EVENT CLASSIFICATION HELPERS
// ============================================================================

/**
 * Set to `true` if your Markdown renderer resolves `[[id|label]]` BEFORE
 * parsing GFM tables, or splits table rows with a raw `line.split('|')`.
 */
const UNWRAP_WIKILINKS_IN_TABLES = false;

type TableAlign = 'left' | 'right' | 'center';

interface MarkdownTableColumn {
  header: string;
  align?: TableAlign;
}

function sanitizeTableCell(value: unknown): string {
  let str = String(value ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (!str) return '—';

  if (UNWRAP_WIKILINKS_IN_TABLES) {
    str = str.replace(/\[\[[^|\]]+\|([^\]]+)\]\]/g, '$1');
  }

  // Escape any unescaped '|' (including inside [[id|label]]) without double-escaping '\|'
  return str
    .replace(/\\\|/g, '\u0000ESCAPED_PIPE\u0000')
    .replace(/\|/g, '\\|')
    .replace(/\u0000ESCAPED_PIPE\u0000/g, '\\|');
}

function truncateProseForTable(raw: string | undefined, maxLen = 120): string {
  if (!raw) return '—';
  // Unwrap wikilinks before truncating so slicing can never bisect [[id|label]]
  const plain = raw
    .replace(/\[\[[^|\]]+\|([^\]]+)\]\]/g, '$1')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (!plain) return '—';
  if (plain.length <= maxLen) return plain;

  const sliced = plain.slice(0, Math.max(1, maxLen - 1));
  const lastSpace = sliced.lastIndexOf(' ');
  let trimmed = (lastSpace > maxLen * 0.5 ? sliced.slice(0, lastSpace) : sliced)
    .replace(/[.,;:\-—\s]+$/, '')
    .trim();

  // Close or strip dangling emphasis markers if truncation cut inside **bold** or *italic*
  const boldCount = (trimmed.match(/\*\*/g) || []).length;
  if (boldCount % 2 !== 0) {
    trimmed = trimmed.replace(/\*\*[^*]*$/, '').trim() || trimmed;
  }

  return `${trimmed}…`;
}

function buildMarkdownTable(
  columns: MarkdownTableColumn[],
  rows: Array<Array<string | number | undefined | null>>,
  emptyFallback = ''
): string {
  if (rows.length === 0 || columns.length === 0) {
    return emptyFallback;
  }

  const colCount = columns.length;
  const alignToken = (align: TableAlign = 'left'): string => {
    if (align === 'right') return '---:';
    if (align === 'center') return ':---:';
    return ':---';
  };

  const headerLine = `| ${columns.map((c) => sanitizeTableCell(c.header)).join(' | ')} |`;
  const sepLine = `| ${columns.map((c) => alignToken(c.align)).join(' | ')} |`;

  const bodyLines = rows.map((row) => {
    const cells: string[] = [];
    for (let i = 0; i < colCount; i += 1) {
      cells.push(sanitizeTableCell(row[i]));
    }
    return `| ${cells.join(' | ')} |`;
  });

  return [headerLine, sepLine, ...bodyLines].join('\n');
}

const TASK_LABEL_MAP: Record<string, string> = (() => {
  const m: Record<string, string> = {};
  for (const def of Object.values(COUNCIL_OFFICE_DEFS)) {
    for (const t of def.tasks) {
      m[t.id.toLowerCase()] = t.label;
    }
  }
  return m;
})();

function plural(n: number, singular: string, pluralForm?: string): string {
  if (n === 1) return `${n} ${singular}`;
  if (pluralForm) return `${n} ${pluralForm}`;
  if (/crisis$/i.test(singular)) return `${n} ${singular.slice(0, -2)}ses`;
  if (/man-at-arms$/i.test(singular)) return `${n} ${singular.replace(/man-at-arms$/i, 'men-at-arms')}`;
  if (/[aeiou]y$/i.test(singular)) return `${n} ${singular}s`;
  if (/y$/i.test(singular)) return `${n} ${singular.slice(0, -1)}ies`;
  if (/epoch$/i.test(singular)) return `${n} ${singular}s`;
  if (/(s|ss|sh|ch|x|z)$/i.test(singular)) return `${n} ${singular}es`;
  return `${n} ${singular}s`;
}

function fmtNum(n: number | undefined): string {
  const val = Number.isFinite(n) ? Math.round(n as number) : 0;
  return val.toLocaleString();
}

function fmtSignedGold(n: number | undefined): string {
  const val = Number.isFinite(n) ? Math.round(n as number) : 0;
  return `${val >= 0 ? '+' : ''}${val.toLocaleString()}g`;
}

function fmtPct(n: number | undefined, decimals = 1): string {
  const val = Number.isFinite(n) ? (n as number) : 0;
  return `${val >= 0 ? '+' : ''}${val.toFixed(decimals)}%`;
}

function enumPhrase(raw: string | undefined): string {
  if (!raw) return '';
  return raw
    .trim()
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function cleanEventProse(raw: string | undefined, voice: CompendiumVoice): string {
  if (!raw) return '';
  let out = raw
    .replace(/\s*->\s*Insolvent\s*\((indentured_service|bonded_labor)\)/gi, (_m, pol) =>
      ` · Insolvent, commuted to ${enumPhrase(pol)}`
    )
    .replace(/\[Cold Case:([^\]]+)\]\s*/gi, (_m, id) => `Unsolved ${enumPhrase(id)}: `)
    .replace(
      /\b(indentured_service|bonded_labor|customs_fraud|illegal_enclosures|tax_evasion|grain_hoarding|coin_clipping|court_embezzlement|suppress_unrest|collect_taxes|disrupt_schemes|domestic_harmony|tutor_youths|train_levies|patrol_roads|promote_development|gather_secrets|spiritual_guidance|foreign_affairs|crown_prestige)\b/gi,
      (m) => TASK_LABEL_MAP[m.toLowerCase()] || enumPhrase(m)
    )
    .replace(/\b(\d+)\s+([a-zA-Z][a-zA-Z\s-]{0,24}?)\(s\)/g, (_m, numStr, word) => {
      const n = Number(numStr);
      const w = word.trim();
      return `${numStr} ${n === 1 ? w : `${w}s`}`;
    })
    .replace(/\bHouse\s+House(?:\s+of)?\s+/gi, 'House ')
    .replace(/\bof\s+House\s+([A-Z][a-zA-Z'-]+)\s+of\s+House\s+\1\b/g, 'of House $1')
    .replace(/\b([Tt]he)\s+the\b/g, '$1')
    .replace(/\b1\s+wars\b/gi, '1 war')
    .replace(/\b1\s+ongoing\s+wars\b/gi, '1 ongoing war')
    .replace(/\b1\s+active\s+sieges\b/gi, '1 active siege')
    .replace(/\b1\s+coalitions\b/gi, '1 coalition')
    .replace(/\b1\s+battles\b/gi, '1 battle')
    .replace(/\b1\s+sieges\b/gi, '1 siege')
    .replace(/\b1\s+coronations\b/gi, '1 coronation')
    .replace(/\b1\s+claims\b/gi, '1 claim');

  if (voice !== 'dm_gazetteer') {
    // Strip bracketed court traditions & trailing dice formulas
    out = out
      .replace(/\s*\[[^\]]*(?:Tradition|Restitution|Severity|Custom|Bench|Severity vs DC)[^\]]*\]/gi, '')
      .replace(/\s*(?:[·•|:—-]\s*)?(?:2d10|\[[^\]]+\])\s*(?:\([^)]*\)\s*)?(?:\[[^\]]*\]\s*)?(?:[+-]\s*\d+\s*)?(?:\([^)]*\)\s*)?=\s*-?\d+\s*vs\s*DC\s*\d+(?:\s*[·•]\s*[^.\n]+)?/gi, '')
      .replace(/\s*\(\s*(?:Dice\s+)?2d10[^()]*(?:\([^()]*\)[^()]*)*\)/gi, '')
      .replace(/\s*(?:[·•|:—-]\s*)?Dice\s+2d10:[^.\n)]+\.?/gi, '')
      .replace(/\s*(?:[·•|:—-]\s*)?2d10\s+Clash:[^.\n)]+\.?/gi, '')
      .replace(/\s*(?:[·•|:—-]\s*)?\[2d10:[^\]]+\]/gi, '')
      .replace(/\s*\([+-]?\d+\s*DC\)/gi, '')
      .replace(/\s*\(0 Tyranny(?:\s*·\s*0 Unrest)?\)/gi, '')
      .replace(/\s*->\s*/g, ' — ');
  }

  return sanitizeChronicleText(
    out
      // Strip stray closing bracket math debris like "]) = 18"
      .replace(/\]\)\s*=\s*-?\d+/g, '')
      // Fix missing space before opening paren or after closing paren and collapse nested double parens
      .replace(/\(\(+/g, '(')
      .replace(/\)\)+/g, ')')
      .replace(/([A-Za-z0-9])\(([A-Za-z])/g, '$1 ($2')
      .replace(/\)([A-Za-z])/g, ') $1')
      .replace(/\)\(/g, ') (')
      .replace(/\(\s+/g, '(')
      .replace(/\s+\)/g, ')')
      // Fix missing space between lowercase words and digits or colon-digit ("governing568", "Voted2-0", "Vegacruz:59%")
      .replace(/\b(governing|commanding|Voted|targets|totaling|aged|claimed)\s*([0-9])/g, '$1 $2')
      .replace(/([A-Za-z]+)\s*\n\s*\./g, '$1.')
      .replace(/\b(targets)([A-Z])/g, '$1 $2')
      .replace(/([A-Za-z]):(\d)/g, '$1: $2')
      // Fix singular/plural verb agreement
      .replace(/\b1\s+(active\s+conflict)\s+remind\b/gi, '1 $1 reminds')
      // Fix article & double-"the" grammar ("a orle" -> "an orle", "the The Living Archive" -> "the Living Archive")
      .replace(/\b([Aa])\s+(orle|orb|owl|eagle|oak|anchor|antler|escutcheon|annulet|estoile)\b/g, '$1n $2')
      .replace(/\b(the)\s+The\s+/g, '$1 ')
      .replace(/\bof\s+The\s+/g, 'of the ')
      // Ensure space between "Expiring Truces" and following realm name
      .replace(/(Expiring Truces)(?=[A-Z])/g, '$1: ')
      // Ensure clean sentence break after bracketed/parenthesized modifiers before next sentence
      .replace(/(\]|\((?:Critical\s+Blunder|Decisive\s+Success|Critical\s+Triumph|Partial\s+Success|Narrow\s+Escape)\))\s+(?=[A-Z])/g, '$1. ')
      // Collapse duplicate parenthetical locality prefix e.g. "Porto Spinlido (Porto Spinlido..."
      .replace(/\b([A-Z][A-Za-z'’ -]{2,28})\s*\(\1\b(?=[, ·)—-])?/g, '$1')
      // Collapse duplicated title prefix e.g. "Baroness of Villa Salselva Juriz ... Baroness of Villa Salselva"
      .replace(/\b((?:Baroness|Duchess|Countess|Princess|Archduke|Archduchess|Marchioness|Marquis|Earl|Duke|Count|Baron|Prince|King|Queen|Emperor|Empress)\s+of\s+[A-Z][A-Za-z'’ -]{2,28})\s+([^.,]{2,40}?)\s+\1\b/g, '$1 $2')
      // Scrub raw slot codes "(fv parish)", "(fp beacon)", "(mt guilds)", "(bf keep)" into human-readable names
      .replace(/\(\s*(?:fv|fp|mt|tp|bf|mh|cc|rm|as)[\s_]+([a-z0-9 _-]+)\s*\)/gi, (_m, name) => {
        const clean = String(name).trim().toLowerCase();
        const MAP: Record<string, string> = {
          tillage: 'Model Tillage',
          parish: 'Parish Granary',
          pasture: 'Pasture Grange',
          guilds: 'Guild Hall',
          boatyard: 'Shipwright Yard',
          beacon: 'Harbor Beacon',
          beacons: 'Watchtower Beacons',
          keep: 'Frontier Keep',
          walls: 'Curtain Walls',
          barracks: 'Garrison Barracks',
          arsenal: 'Royal Arsenal',
          cistern: 'Citadel Cistern',
          harbor: 'Great Harbor',
          emporium: 'Trade Emporium',
        };
        return `(${MAP[clean] || clean.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())})`;
      })
      // Clean awkward punctuation sequences like "., - " or "., formerly" (never swallow newlines before bullet items)
      .replace(/\.,[ \t]*[-—–][ \t]*/g, '. — ')
      .replace(/\.,[ \t]*(?=[a-z])/g, ', ')
      // Ensure space after colon before capital word (avoid breaking URLs or clock times)
      .replace(/([A-Za-z]):([A-Z])/g, '$1: $2')
      // Clean stray punctuation collisions
      .replace(/\.,+/g, '.')
      .replace(/!-/g, '—')
      .replace(/\.[ \t]*-[ \t]+/g, '. ')
      .replace(/[ \t]*[·•][ \t]*(?=[.,;!?]|$)/g, '')
      .replace(/[ \t]*\(\s*\)/g, '')
      .replace(/[ \t]*\([ \t]*(?=[.!?\n]|$)/g, '')
      .replace(/\.[ \t]*\./g, '.')
      .replace(/[ \t]+([.,;!?])/g, '$1')
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/^\(+([^()]*\([^()]*\)[^()]*)\)$/, '$1')
      .replace(/\(\s*([A-Za-z][^()]*\([^()]*\))\)\)/g, '($1)')
      .trim()
  );
}

function isFormalWarEvent(ev: HistoricalEvent): boolean {
  if (ev.warRecord) return true;
  const id = (ev.id || '').toLowerCase();
  if (
    id.startsWith('hist_war_decl') ||
    id.startsWith('hist_war_end') ||
    id.startsWith('hist_war_cb') ||
    id.startsWith('hist_cw_') ||
    id.startsWith('hist_inv_')
  ) {
    return true;
  }
  return /^(?:War for|War Concluded:|War Escalated:|Civil War|Invasion)/i.test(ev.title || '');
}

function isBattleOrSiegeEvent(ev: HistoricalEvent): boolean {
  if (ev.category === 'Battle') return true;
  const id = (ev.id || '').toLowerCase();
  if (id.startsWith('hist_battle') || id.startsWith('hist_siege') || id.startsWith('hist_sack')) return true;
  return /^(?:Battle of|Siege of|Fall of|Storming of|Assault on|Clash at|Skirmish at|Sack of|Capture of|Defense of|Defence of|Relief of|Naval Battle|Naval Clash|Field Battle|Relief Battle|Heroic Last Stand|Occupied:|Sacked & Ravaged:|Pillaged:)/i.test(
    ev.title || ''
  );
}

export function isRoyalCoronationEvent(ev: HistoricalEvent, world: WorldState): boolean {
  const title = (ev.title || '').trim();
  const id = (ev.id || '').toLowerCase();
  if (
    /^(?:Civic Expansion|Seat of .* Relocated|Charter Promotion|Fief Succession|Fief Partition|Market Charter|Guild Charter|De Jure Petition Opened|Royal Petition Opened|Elevation Petition Collapsed|Royal Charter Proclaimed|Imperial Charter)/i.test(
      title
    ) ||
    id.startsWith('hist_upgrade') ||
    id.startsWith('hist_cap_reloc') ||
    id.startsWith('hist_elev_pet') ||
    id.startsWith('hist_elev_fail') ||
    id.startsWith('hist_charter')
  ) {
    return false;
  }
  if (ev.category === 'Death') return false;
  if (ev.meta && typeof ev.meta.transitionKind === 'string' && ev.meta.transitionKind.length > 0) {
    return ev.meta.transitionKind !== 'elevation_petition' && ev.meta.transitionKind !== 'elevation_failed';
  }
  if (
    id.startsWith('hist_elev') ||
    id.startsWith('hist_exclave_rebel') ||
    id.startsWith('hist_republic_charter') ||
    id.startsWith('hist_abdicate') ||
    id.startsWith('hist_depose')
  ) {
    return true;
  }
  if (ev.meta && typeof ev.meta.isSovereign === 'boolean') return ev.meta.isSovereign;
  const looksLikeSuccession =
    ev.category === 'Coronation' ||
    /^(?:Coronation|Enthronement|Interregnum Ended|Crown Claimed|Usurpation|Partition Coronation|Regency Proclaimed|Pragmatic Council Succession|Pragmatic Seniority|Dissolution League|Succession Crisis|Personal Union Sealed|Crown Union Crisis|Sovereign Investiture|Royal Election|Imperial Coronation|Secularization|Exclave Secession|Dogeship Proclaimed|Republic Proclaimed|Abdication|Deposed|Elevated to|Province Elevated|Buffer State|Charter Proclaimed|Imperial Charter)|Proclaimed:/i.test(
      title
    );
  if (!looksLikeSuccession) return false;
  if (ev.primaryActorId) {
    const actor = (world.characters || []).find((c) => c.id === ev.primaryActorId);
    if (actor) {
      const isRealmRuler = (world.realms || []).some((r) => r.rulerId === actor.id);
      const isMonarchRank =
        actor.role === 'Monarch' ||
        actor.titleTier === 'Emperor' ||
        actor.titleTier === 'King' ||
        (actor.titleTier === 'Duke' && !actor.liegeId) ||
        (actor.titleTier === 'Count' && !actor.liegeId) ||
        /^(?:Emperor|Empress|King|Queen|High King|High Queen|Grand Duke|Grand Duchess|Archduke|Archduchess|Sultan|Sultana|Caliph|Shah|Khan|Dogessa|Doge|Consul|Archon|Syndic|Stadtholder|Lord Protector|Elector|Prince|Princess|Grand Master|Grand Mistress|Hierophant|High Priest|Archpriest|Prince-Bishop|Exarch|Tribune|Burgomaster|Chieftain)\b/i.test(
          `${actor.title || ''} ${actor.formerTitle || ''}`.trim()
        );
      return isRealmRuler || isMonarchRank;
    }
  }
  return /^(?:Coronation|Enthronement|Interregnum Ended|Usurpation|Pragmatic Council Succession|Dissolution League|Succession Crisis|Personal Union Sealed|Crown Union Crisis|Secularization|Exclave Secession|Dogeship Proclaimed|Republic Proclaimed|Abdication|Deposed|Elevated to|Charter Proclaimed|Imperial Charter)|Proclaimed:/i.test(
    title
  );
}

interface ActorArcMemory {
  charId: string;
  battlesWon: number;
  monumentsBuilt: number;
  secretsHeld: number;
  priorTrials: number;
  wounds: number;
  exposedYear?: number;
  plotYear?: number;
  pardonsOrFines: number;
  duelsCount: number;
}

const DOCTRINE_SHORTHAND: Record<string, string> = {
  'Standard Line': 'disciplined three-rank battle line',
  Shieldwall: 'interlocked spear-bristling shieldwall',
  'Schiltron Hedgehog': 'concentric pike hedgehog',
  'Tercio Pike & Shot': 'pike-and-shot bastion square',
  'Testudo Tortoise': 'overhead shield tortoise',
  'Vanguard Shock': 'heavy-infantry shock column',
  "Boar's Snout Wedge": 'armored triangular wedge',
  'Echelon / Refused Flank': 'stepped oblique echelon',
  'Pincer Envelopment': 'twin-horn flanking vise',
  'Night Escalade Assault': 'pre-dawn stealth escalade',
  'Armored Shock Breakthrough': 'pavise-led breakthrough column',
  'Bastion Entrenchment': 'spiked palisade redoubt',
  'Hold-the-Bridge Anchor': 'anchored halberdier chokepoint wall',
  'Defense in Depth & Counter-Strike': 'elastic checker-board counter-line',
  'Cavalry Envelopment': 'sweeping twin-wing cavalry',
  'Couched Lance Charge': 'full-gallop lance shock',
  'Cantabrian Circle': 'wheeling horse-archer carousel',
  'Feigned Retreat': 'baited false-rout trap',
  'Interlocking Crossfire': 'converging pavise crossbow batteries',
  'Caracole & Skirmish': 'rotating volley counter-march',
  'Ambush & Skirmish': 'concealed flank volley ambush',
  'Wagenburg Tabor': 'chained war-wagon ring-fort',
  'Fabian Attrition': 'forage-burning attrition screen',
};

function compactDoctrinePhrase(label: string): string {
  return DOCTRINE_SHORTHAND[label] || label.toLowerCase();
}

function computeEventSalience(
  ev: HistoricalEvent,
  ctx: { charById: Map<string, Character>; realmById: Map<string, Realm> }
): number {
  let score = 10;
  const text = `${ev.title || ''} ${ev.description || ''}`;
  const actor = ev.primaryActorId ? ctx.charById.get(ev.primaryActorId) : undefined;
  const isRulerOrVeteran =
    actor &&
    (actor.role === 'Monarch' ||
      actor.titleTier === 'Emperor' ||
      actor.titleTier === 'King' ||
      /consort|regent/i.test(actor.role || '') ||
      (actor.battlesWon || 0) >= 3 ||
      (ctx.realmById.get(ev.realmId || '')?.rulerId === actor.id));
  if (isRulerOrVeteran) score += 100;
  if (
    /capital.*(?:annex|fallen|captured|seized)|extinguished|hanged|beheaded|drawn and quartered|executed|burning at the stake/i.test(
      text
    )
  ) {
    score += 60;
  }
  const cas = extractCasualties(ev);
  if (
    cas > 1000 ||
    /bread riot|grain riot|famine|border|annex|ceded|seced|independence|republic proclaimed/i.test(text)
  ) {
    score += 40;
  }
  if (/judicial duel|trial by combat|duel|sanctuary|blood feud|sacrilege/i.test(text)) {
    score += 25;
  }
  if (/fine\b|house arrest|granary\b/i.test(text) && score < 60) {
    score = Math.max(score, 10);
  }
  return score;
}

function selectChronicleEvents(
  events: HistoricalEvent[],
  maxTotal: number,
  ctx: {
    eras: HistoricalEraCluster[];
    startYear: number;
    endYear: number;
    charById: Map<string, Character>;
    realmById: Map<string, Realm>;
    world?: WorldState;
  },
  maxPerRealm = Math.max(2, Math.ceil(maxTotal * 0.35))
): HistoricalEvent[] {
  if (events.length <= maxTotal) {
    return [...events].sort((a, b) => a.year - b.year);
  }
  const buckets: Array<{ start: number; end: number; items: Array<{ ev: HistoricalEvent; score: number }> }> =
    ctx.eras.length > 0
      ? ctx.eras.map((er) => ({ start: er.startYear, end: er.endYear, items: [] }))
      : [
          {
            start: ctx.startYear,
            end: Math.floor((ctx.startYear + ctx.endYear) / 2),
            items: [],
          },
          {
            start: Math.floor((ctx.startYear + ctx.endYear) / 2) + 1,
            end: ctx.endYear,
            items: [],
          },
        ];

  const d7Bundle = buildNarrativeScoringBundle(ctx.world, ctx.charById);
  for (const ev of events) {
    const baseScore = computeEventSalience(ev, ctx);
    const score = baseScore + evaluateNarrativeSalienceBonus(ev, ctx.world, baseScore, d7Bundle);
    let placed = false;
    for (const b of buckets) {
      if (ev.year >= b.start && ev.year <= b.end) {
        b.items.push({ ev, score });
        placed = true;
        break;
      }
    }
    if (!placed) buckets[buckets.length - 1].items.push({ ev, score });
  }

  for (const b of buckets) {
    b.items.sort((a, c) => c.score - a.score || a.ev.year - c.ev.year);
  }

  const picked: HistoricalEvent[] = [];
  const used = new Set<string>();
  const realmCount = new Map<string, number>();
  const quotaPerBucket = Math.max(1, Math.floor(maxTotal / Math.max(1, buckets.length)));

  for (const b of buckets) {
    let taken = 0;
    for (const { ev } of b.items) {
      if (taken >= quotaPerBucket || picked.length >= maxTotal) break;
      const rk = ev.realmId || '__global__';
      if ((realmCount.get(rk) || 0) >= maxPerRealm) continue;
      const key = ev.id || `${ev.year}:${ev.title}`;
      if (used.has(key)) continue;
      used.add(key);
      picked.push(ev);
      realmCount.set(rk, (realmCount.get(rk) || 0) + 1);
      taken++;
    }
  }

  if (picked.length < maxTotal) {
    const remaining = events
      .map((ev) => ({ ev, score: computeEventSalience(ev, ctx) }))
      .sort((a, b) => b.score - a.score || a.ev.year - b.ev.year);
    for (const { ev } of remaining) {
      if (picked.length >= maxTotal) break;
      const key = ev.id || `${ev.year}:${ev.title}`;
      if (used.has(key)) continue;
      used.add(key);
      picked.push(ev);
    }
  }

  return picked.sort((a, b) => a.year - b.year);
}

function formatYearGroupedBullets(
  items: Array<{ year: number; text: string }>,
  bridgeForYear?: (year: number, count: number) => string | undefined
): string {
  if (items.length === 0) return '';
  const groups = new Map<number, string[]>();
  const sorted = [...items].sort((a, b) => a.year - b.year);
  for (const it of sorted) {
    let arr = groups.get(it.year);
    if (!arr) {
      arr = [];
      groups.set(it.year, arr);
    }
    arr.push(it.text);
  }
  const chunks: string[] = [];
  for (const [yr, lines] of groups.entries()) {
    const bridge = bridgeForYear?.(yr, lines.length);
    chunks.push(
      `#### ${yr} AC${bridge ? ` — *${bridge}*` : ''}\n${lines.map((l) => (l.startsWith('- ') ? l : `- ${l}`)).join('\n')}`
    );
  }
  return chunks.join('\n\n');
}

function formatActorCallbackClause(
  arc: ActorArcMemory | undefined,
  context: 'trial' | 'battle' | 'intrigue',
  usedActorsInFolio?: Set<string>
): string {
  if (!arc) return '';
  if (usedActorsInFolio) {
    if (usedActorsInFolio.has(arc.charId)) return '';
    usedActorsInFolio.add(arc.charId);
  }
  if (context === 'trial') {
    if (arc.battlesWon >= 2) return ` (once celebrated for ${plural(arc.battlesWon, 'field victory', 'field victories')})`;
    if (arc.priorTrials >= 2) return ` (appearance #${arc.priorTrials} before the magistrate's bench)`;
    if (arc.pardonsOrFines >= 2) return ` (having previously bought mercy in coin)`;
    if (arc.monumentsBuilt >= 1) return ` (formerly patron of ${plural(arc.monumentsBuilt, 'civic work')})`;
  } else if (context === 'intrigue') {
    if (arc.exposedYear && arc.plotYear && arc.exposedYear === arc.plotYear) {
      return ` (unmasked the same year the conspiracy surfaced)`;
    }
    if (arc.secretsHeld >= 1 && arc.battlesWon >= 2) {
      return ` (a veteran concealing older court secrets)`;
    }
    if (arc.wounds >= 1) return ` (still scarred from earlier campaigns)`;
  } else if (context === 'battle') {
    if (arc.wounds >= 1) return ` (pressing forward despite prior campaign wounds)`;
    if (arc.duelsCount >= 2) return ` (fought as a seasoned duellist)`;
  }
  return '';
}

function extractCasualties(ev: HistoricalEvent): number {
  if (ev.meta && typeof ev.meta === 'object') {
    const metaCas =
      typeof ev.meta.totalCasualties === 'number'
        ? ev.meta.totalCasualties
        : Number(ev.meta.attackerLosses || 0) +
          Number(ev.meta.defenderLosses || 0) +
          Number(ev.meta.civilianLosses || 0);
    if (metaCas > 0) return metaCas;
  }
  const desc = ev.description || '';
  const parenMatch = desc.match(/\((\d[\d,]*)\s+civilian\s*&\s*(\d[\d,]*)\s+levy losses/i);
  if (parenMatch) {
    return Number(parenMatch[1].replace(/,/g, '')) + Number(parenMatch[2].replace(/,/g, ''));
  }
  const lostMatch = desc.match(/\b(\d[\d,]*)\s+(?:men|casualties|troops|soldiers|citizens|lives|lost)/i);
  if (lostMatch) {
    const parsed = Number(lostMatch[1].replace(/,/g, ''));
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return 0;
}

function linkRealm(r: Realm | undefined, fallbackName?: string): string {
  if (!r) return fallbackName ? `**${fallbackName}**` : 'a rival court';
  return `[[lore_${r.id}|${r.name}]]`;
}

function linkBurg(b: Burg | undefined): string {
  if (!b) return 'the frontier';
  return `[[lore_${b.id}|${b.name}]]`;
}

function formatCharRoleLabel(c: Character, world: WorldState): string {
  const isHereditary =
    c.role === 'Monarch' ||
    c.role === 'Vassal Duke' ||
    c.role === 'Vassal Count' ||
    c.role === 'Vassal Baron' ||
    c.role === 'Crown Heir' ||
    c.role === 'Heir' ||
    c.role === 'Exiled Claimant';
  if ((c.age ?? 99) < 16 && !isHereditary) {
    return (c.age ?? 0) <= 2 ? 'Infant' : 'Child';
  }
  if (
    c.role === 'Monarch' ||
    c.role === 'Vassal Duke' ||
    c.role === 'Vassal Count' ||
    c.role === 'Vassal Baron' ||
    c.role === 'Lord Mayor' ||
    c.role === 'Exiled Claimant'
  ) {
    return alignTitleToGender(getCharacterRankTitle(c, world), c.gender);
  }
  return alignTitleToGender(c.role || c.title || 'Noble', c.gender);
}

function linkChar(c: Character | undefined): string {
  if (!c) return 'an unnamed noble';
  return `[[lore_${c.id}|${formatCharacterDisplayName(c)}]]`;
}

function linkCharWithTitle(c: Character | undefined, world: WorldState): string {
  if (!c) return 'an unnamed noble';
  const rank = formatCharRoleLabel(c, world);
  const display = formatCharacterDisplayName(c);
  if (rank && !new RegExp(`^${rank.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(display)) {
    return `${rank} [[lore_${c.id}|${display}]]`;
  }
  return `[[lore_${c.id}|${display}]]`;
}

function getSummaryHouseId(houseName: string): string {
  const clean = sanitizeHouseName(houseName) || houseName.trim();
  const slug = clean
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `lore_house_${slug || 'dynasty'}`;
}

function linkHouse(houseName: string | undefined): string {
  const clean = sanitizeHouseName(houseName);
  if (!clean) return 'an untitled line';
  return `[[${getSummaryHouseId(clean)}|${formatHouseLabel(clean)}]]`;
}

function getHouseMaxDeathYear(h: HouseProfile, fallback: number): number {
  let maxY = -9999;
  for (const a of h.ancestors) {
    const dy = a.deathYear ?? (a.birthYear !== undefined ? a.birthYear + (a.age || 0) : fallback);
    if (dy > maxY) maxY = dy;
  }
  return maxY;
}

function inferHouseExtinctionReason(h: HouseProfile, world?: WorldState): string {
  const sorted = [...h.ancestors].sort((a, b) => (b.deathYear ?? 0) - (a.deathYear ?? 0));
  const last = sorted[0];
  if (!last) return 'failure of living heirs';
  if (last.deathCategory === 'Execution' || /execution|impaled|behead|hanged/i.test(last.causeOfDeath || '')) {
    const matchedSentence = (world?.judicialSentences || []).find((s) => s.subjectId === last.id);
    const charge = matchedSentence?.crime ? enumPhrase(matchedSentence.crime) : '';
    const baseCause = last.causeOfDeath || 'Judicial Execution';
    return `${baseCause} upon the condemnation of ${formatCharacterDisplayName(last)}${charge ? ` for ${charge}` : ''}`;
  }
  if (last.causeOfDeath) return last.causeOfDeath;
  if (last.deathCategory === 'War & Violence') return 'fallen in war';
  if (last.deathCategory === 'Disease & Illness') return 'pestilence & illness';
  return 'natural decline without issue';
}

function voiceFraming(
  voice: CompendiumVoice,
  variants: Record<CompendiumVoice, string>
): string {
  return variants[voice];
}

function epigraphFor(ctx: ChronicleContext, folioNum: number): string {
  const topBurg = [...(ctx.world.burgs || [])].sort(
    (a, b) => (b.population || 0) - (a.population || 0)
  )[0];
  return buildDynamicFolioEpigraph(folioNum, ctx.world, {
    topRealm: ctx.financialRows[0]?.realm,
    topBankName: ctx.world.economy?.bankInstitutions?.[0]?.name,
    topBurg,
    leadWarTitle: ctx.warRecords[0]?.warTitle,
    extinctHouse: ctx.extinguishedHouses[0]?.houseName,
    plagueName: ctx.world.epidemics?.[0]?.name,
    year: ctx.endYear,
  });
}

// ============================================================================
// CONTEXT AGGREGATOR (SINGLE SOURCE OF TRUTH OVER WORLDSTATE)
// ============================================================================

interface ChronicleContext {
  world: WorldState;
  voice: CompendiumVoice;
  playerSafe: boolean;
  startYear: number;
  endYear: number;
  genesisYear: number;
  spanYears: number;
  focusRealm?: Realm;
  spanLabel: string;
  completeDecadeCoverage?: boolean;
  decadeVolume?: DecadeVolumeRange;

  realms: Realm[];
  realmById: Map<string, Realm>;
  burgById: Map<string, Burg>;
  charById: Map<string, Character>;

  windowEvents: HistoricalEvent[];
  allEvents: HistoricalEvent[];
  eras: HistoricalEraCluster[];
  warRecords: WarChronicleData[];
  battleEvents: HistoricalEvent[];
  civilWarEvents: HistoricalEvent[];
  coronationEvents: HistoricalEvent[];
  trialEvents: HistoricalEvent[];
  assassinationEvents: HistoricalEvent[];
  diplomacyEvents: HistoricalEvent[];
  cataclysmEvents: HistoricalEvent[];
  foundingAndUpgradeEvents: HistoricalEvent[];
  borderTransferEvents: HistoricalEvent[];

  financialRows: RealmFinancialOverviewRow[];
  financialByRealmId: Map<string, RealmFinancialOverviewRow>;
  consolidatedStatements: RealmFinancialStatements;
  archive: ReturnType<typeof buildConsolidatedTwoDecadeArchive>;
  houses: HouseProfile[];
  extinguishedHouses: HouseProfile[];
  sentences: JudicialSentenceRecord[];
  archivedSentenceTotal: number;
  archivedExecutionTotal: number;
  archivedHistoryTotals: {
    wars: number;
    battles: number;
    rebellions: number;
    coronations: number;
    trials: number;
    plots: number;
    diplomacy: number;
    cataclysms: number;
    foundings: number;
  };
  sagas: SagaStory[];

  totalPop: number;
  urbanPop: number;
  urbanSharePct: number;
  totalAssets: number;
  totalCrownCash: number;
  totalMunicipalCash: number;
  totalDebt: number;
  totalGdpAnnual: number;
  totalBattlesCount: number;
  totalWarCasualties: number;
  actorArcs: Map<string, ActorArcMemory>;
  realmArcs: Map<string, { warsWon: number; crises: number; charters: number }>;
}

export interface DecadeVolumeRange {
  index: number;
  roman: string;
  label: string;
  startYear: number;
  endYear: number;
}

const DECADE_ROMANS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

export function getDecadeVolumeRanges(world: WorldState): DecadeVolumeRange[] {
  const genesisYear = world.settings?.year ?? 1042;
  const curYear = Math.max(genesisYear, world.currentYear || genesisYear);
  const ranges: DecadeVolumeRange[] = [];
  let idx = 0;
  for (let start = genesisYear; start <= curYear; start += 10) {
    const end = Math.min(curYear, start + 9);
    const roman = DECADE_ROMANS[idx] || String(idx + 1);
    ranges.push({
      index: idx,
      roman,
      label: `Vol. ${roman}: ${start}–${end} AC`,
      startYear: start,
      endYear: end,
    });
    idx += 1;
  }
  if (ranges.length === 0) {
    ranges.push({
      index: 0,
      roman: 'I',
      label: `Vol. I: ${genesisYear}–${curYear} AC`,
      startYear: genesisYear,
      endYear: curYear,
    });
  }
  return ranges;
}

function buildChronicleContext(
  world: WorldState,
  voice: CompendiumVoice,
  options: SummaryChronicleOptions | undefined,
  eras: HistoricalEraCluster[],
  playerSafe: boolean
): ChronicleContext {
  const genesisYear = world.settings?.year ?? 1042;
  const curYear = world.currentYear || genesisYear;
  const scope = options?.scope || 'full_history';

  let startYear = genesisYear;
  let endYear = curYear;
  let decadeVolume: DecadeVolumeRange | undefined;
  let completeDecadeCoverage = Boolean(options?.completeDecadeCoverage);
  if (scope === 'recent_20_years') {
    startYear = Math.max(genesisYear, curYear - 19);
  } else if (scope === 'decade_volumes') {
    const ranges = getDecadeVolumeRanges(world);
    const idx = Math.max(0, Math.min(ranges.length - 1, options?.decadeVolumeIndex ?? ranges.length - 1));
    decadeVolume = ranges[idx];
    startYear = decadeVolume.startYear;
    endYear = decadeVolume.endYear;
    completeDecadeCoverage = true;
  } else if (scope === 'custom_window') {
    startYear = Math.max(genesisYear, options?.startYear ?? genesisYear);
    endYear = Math.min(curYear, Math.max(startYear, options?.endYear ?? curYear));
  }
  const spanYears = Math.max(1, endYear - startYear + 1);
  const spanLabel = decadeVolume
    ? `${decadeVolume.label}`
    : startYear === endYear
    ? `Year ${startYear} AC`
    : `${startYear}–${endYear} AC`;

  const focusRealm = options?.focusRealmId
    ? (world.realms || []).find((r) => r.id === options.focusRealmId)
    : undefined;

  const realms = world.realms || [];
  const realmById = new Map(realms.map((r) => [r.id, r]));
  const burgById = new Map((world.burgs || []).map((b) => [b.id, b]));
  const charById = new Map((world.characters || []).map((c) => [c.id, c]));

  const rawAllEvents = getChronicleFromLedger(world);
  // Hard future-year cutoff so no post-snapshot events can leak into an earlier report edition
  const allEvents = rawAllEvents.filter((ev) => (ev.year || 0) <= endYear);
  const clampedEras = eras
    .filter((er) => er.startYear <= endYear)
    .map((er) => ({
      ...er,
      endYear: Math.min(er.endYear, endYear),
    }));
  const windowEvents = allEvents.filter((ev) => {
    if (ev.year < startYear || ev.year > endYear) return false;
    if (!focusRealm) return true;
    if (ev.realmId === focusRealm.id) return true;
    if (
      ev.warRecord &&
      (ev.warRecord.attackerRealmId === focusRealm.id ||
        ev.warRecord.defenderRealmId === focusRealm.id)
    ) {
      return true;
    }
    return Boolean(
      (ev.title && ev.title.includes(focusRealm.name)) ||
        (ev.description && ev.description.includes(focusRealm.name))
    );
  });

  // Deduplicate WarChronicleData by warId AND canonical conflict signature, reconciling stale Ongoing zombies
  const liveActiveWarIds = new Set((world.activeWars || []).map((w) => w.id));
  const warById = new Map<string, WarChronicleData>();
  for (const ev of windowEvents) {
    if (!ev.warRecord) continue;
    const prev = warById.get(ev.warRecord.warId);
    if (!prev || (!prev.endYear && ev.warRecord.endYear) || (ev.warRecord.totalCasualties || 0) >= (prev.totalCasualties || 0)) {
      warById.set(ev.warRecord.warId, ev.warRecord);
    }
  }
  const canonicalWarMap = new Map<string, WarChronicleData>();
  const rankWarDedup = (w: WarChronicleData): number =>
    (w.endYear && w.status !== 'Ongoing' ? 1_000_000 : 0) +
    (w.treatySummary ? 200_000 : 0) +
    (w.totalCasualties || 0) +
    (w.battlesFought || 0) * 500;
  for (const raw of warById.values()) {
    const pairKey = [raw.attackerRealmId || raw.attackerRealmName || '', raw.defenderRealmId || raw.defenderRealmName || '']
      .map((s) => String(s).toLowerCase().trim())
      .sort()
      .join('::');
    const titleKey = (raw.warTitle || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
    const sigKey = `${raw.startYear}::${pairKey}::${titleKey}`;
    const existing = canonicalWarMap.get(sigKey);
    if (!existing || rankWarDedup(raw) > rankWarDedup(existing)) {
      // Reconcile future endYear or zombie Ongoing status against live activeWars
      const isActuallyActive = liveActiveWarIds.has(raw.warId);
      let reconciled: WarChronicleData = raw;
      if (raw.endYear && raw.endYear > endYear) {
        reconciled = {
          ...reconciled,
          endYear: undefined,
          status: 'Ongoing',
        };
      } else if ((reconciled.status === 'Ongoing' || !reconciled.endYear) && !isActuallyActive) {
        const lastChapterYear = (reconciled.chapters || []).reduce(
          (mx, c) => Math.max(mx, c.year && c.year <= endYear ? c.year : 0),
          reconciled.startYear
        );
        reconciled = {
          ...reconciled,
          endYear: Math.min(endYear, Math.max(reconciled.startYear, lastChapterYear)),
          status: reconciled.endYear ? reconciled.status : 'White Peace',
        };
      }
      canonicalWarMap.set(sigKey, reconciled);
    }
  }
  const warRecords = Array.from(canonicalWarMap.values()).sort((a, b) => a.startYear - b.startYear);

  const battleEvents = windowEvents.filter((ev) => isBattleOrSiegeEvent(ev));
  const civilWarEvents = windowEvents.filter(
    (ev) =>
      ev.category !== 'Justice & Trials' &&
      !/^(?:Royal|Ducal|Manorial|Ecclesiastical|Military) Trial:/i.test(ev.title || '') &&
      ((ev.id || '').toLowerCase().startsWith('hist_cw_') ||
        /\b(civil war|liberty league|separatist|uprising|rebellion|bread riot|tax protest|grain riot|armed defiance)\b/i.test(
          `${ev.title} ${ev.description}`
        ))
  );
  // Folio XIV & Folio I coronation totals read full genesis–endYear history so rolling windows never drop earlier transitions
  const seenAccessionKeys = new Set<string>();
  const coronationEvents = allEvents.filter((ev) => {
    if (ev.year > endYear) return false;
    if (/State Enmity Proclaimed/i.test(ev.title || '')) return false;
    if (!isRoyalCoronationEvent(ev, world)) return false;
    const inScope =
      !focusRealm ||
      ev.realmId === focusRealm.id ||
      Boolean(ev.title?.includes(focusRealm.name)) ||
      Boolean(ev.description?.includes(focusRealm.name));
    if (!inScope) return false;
    const dedupeKey = ev.primaryActorId
      ? `${ev.realmId || 'none'}::${ev.primaryActorId}`
      : `${ev.realmId || 'none'}::${ev.title || 'x'}::${ev.year}`;
    if (seenAccessionKeys.has(dedupeKey)) return false;
    seenAccessionKeys.add(dedupeKey);
    return true;
  });
  const trialEvents = windowEvents.filter(
    (ev) =>
      ev.category === 'Justice & Trials' ||
      /\b(trial|executed|hanged|beheaded|embezzl|forged claim|banished|interdict|insolvent|imprisoned)\b/i.test(
        `${ev.title} ${ev.description}`
      )
  );
  const assassinationEvents = windowEvents.filter(
    (ev) =>
      ev.sourceSystem !== 'construction' &&
      !/^hist_(?:build|ship|upgrade|ruin)/i.test(ev.id || '') &&
      !/^(?:Construction Begun|Grand Project|Monument Ruined|Warship Launched|Free Municipal Guild Charter)|\b(?:outer bailey|drydock|harbor quay|pharos|watchtower beacon|granary complex|citadel built)\b/i.test(ev.title || '') &&
      (ev.category === 'Assassination' ||
        (/\b(plot|murder|assassination|poison|blackmail|treasonous scheme|foiled)\b/i.test(
          `${ev.title} ${ev.description}`
        ) &&
          ev.category !== 'Justice & Trials'))
  );
  const diplomacyEvents = windowEvents.filter(
    (ev) =>
      !/^hist_(?:build|ship|cadet|marriage|upgrade|ruin)/i.test(ev.id || '') &&
      !/^(?:Construction Begun|Grand Project|Warship Launched|Cadet Branch Founded|Dynastic Marriage|New Continental Tide|Free Municipal Guild Charter|Royal Charter Proclaimed|Fief Succession|Monument Ruined)/i.test(ev.title || '') &&
      (ev.category === 'Diplomacy' ||
        /\b(treaty|alliance|tributary|coalition|trade pact|embargo|truce|sovereignty|embassy|envoy|State Enmity Proclaimed)\b/i.test(
          `${ev.title} ${ev.description}`
        ))
  );
  const cataclysmEvents = windowEvents.filter(
    (ev) =>
      ev.category === 'Great Cataclysm' ||
      /\b(black death|plague|pestilence|famine|blight|earthquake|flood|hurricane)\b/i.test(
        `${ev.title} ${ev.description}`
      )
  );
  const foundingAndUpgradeEvents = windowEvents.filter(
    (ev) =>
      (ev.id || '').toLowerCase().startsWith('hist_founding') ||
      (ev.id || '').toLowerCase().startsWith('hist_upgrade') ||
      /\b(founded|chartered|elevated|grand bourse|cathedral|citadel|harbor|monument|wonders|rebuilt|civic expansion)\b/i.test(
        `${ev.title} ${ev.description}`
      )
  );
  const borderTransferEvents = windowEvents.filter(
    (ev) =>
      Boolean(ev.warRecord?.territoryChanged) ||
      (ev.id || '').toLowerCase().startsWith('hist_cap_reloc') ||
      /\b(annex|ceded|seced|independence|breakaway|relocated|vassalized|tributary|partition)\b/i.test(
        `${ev.title} ${ev.description}`
      )
  );

  const financialRows = buildAllRealmsFinancialOverview(world);
  const financialByRealmId = new Map(financialRows.map((row) => [row.realm.id, row]));
  const consolidatedStatements = buildConsolidatedRealmsStatements(world);
  const archive = buildConsolidatedTwoDecadeArchive(world, focusRealm?.id);
  const houses = getAllHouseProfiles(world);
  const extinguishedHouses = houses
    .filter((h) => {
      if (!isValidNobleHouseName(h.houseName)) return false;
      if (h.livingMembers.length > 0 || h.ancestors.length < 1) return false;
      const dy = getHouseMaxDeathYear(h, curYear);
      return dy >= startYear && dy <= endYear;
    })
    .sort((a, b) => b.totalPrestige - a.totalPrestige);

  const sentences = (world.judicialSentences || [])
    .filter((s) => {
      if (s.year < startYear || s.year > endYear) return false;
      if (focusRealm && s.realmId !== focusRealm.id) return false;
      return true;
    })
    .sort((a, b) => a.year - b.year);

  const existingSagas = world.sagas || [];
  const retroSagas = synthesizePostGenesisSagasForCompendium(world);
  const sagas = [...existingSagas, ...retroSagas]
    .filter((s) => (s.year || genesisYear) >= startYear && (s.year || genesisYear) <= endYear)
    .filter((s) => !focusRealm || s.realmId === focusRealm.id)
    .sort((a, b) => (a.year || 0) - (b.year || 0));

  const targetBurgs = focusRealm
    ? (world.burgs || []).filter((b) => b.stateId === focusRealm.id)
    : world.burgs || [];
  let totalPop = 0;
  let urbanPop = 0;
  for (const b of targetBurgs) {
    const p = b.population || 0;
    totalPop += p;
    if (b.demographics) {
      urbanPop += (b.demographics.artisans || 0) + (b.demographics.clergy || 0) + (b.demographics.soldiery || 0);
    } else if (
      b.isCapital ||
      b.type === 'Capital Citadel' ||
      b.type === 'Royal Metropolis' ||
      b.type === 'Trade Port' ||
      p >= 6000
    ) {
      urbanPop += Math.round(p * 0.42);
    }
  }
  const urbanSharePct = totalPop > 0 ? (urbanPop / totalPop) * 100 : 0;

  const relevantFinRows = focusRealm
    ? financialRows.filter((r) => r.realm.id === focusRealm.id)
    : financialRows;
  const totalAssets = relevantFinRows.reduce((s, r) => s + r.totalAssets, 0);
  const totalCrownCash = relevantFinRows.reduce((s, r) => s + r.crownCash, 0);
  const totalMunicipalCash = relevantFinRows.reduce((s, r) => s + r.municipalCash, 0);
  const totalDebt = relevantFinRows.reduce((s, r) => s + r.totalDebt, 0);
  const totalGdpAnnual = (focusRealm ? [focusRealm] : realms).reduce(
    (s, r) => s + getRealmGDP(r.id, world) * 12,
    0
  );

  // Archived overflow tallies (only populated if world exceeded archival buffer sizes)
  let archivedSentenceTotal = 0;
  let archivedExecutionTotal = 0;
  const archivedHistoryTotals = {
    wars: 0,
    battles: 0,
    rebellions: 0,
    coronations: 0,
    trials: 0,
    plots: 0,
    diplomacy: 0,
    cataclysms: 0,
    foundings: 0,
  };
  let archivedCasualties = 0;
  if (!focusRealm) {
    for (const [yrStr, st] of Object.entries(world.archivedJudicialStatsByYear || {})) {
      const yr = Number(yrStr);
      if (yr >= startYear && yr <= endYear) {
        archivedSentenceTotal += st.total || 0;
        archivedExecutionTotal += st.executions || 0;
      }
    }
    for (const [yrStr, hStats] of Object.entries(world.archivedHistoryCountsByYear || {})) {
      const yr = Number(yrStr);
      if (yr >= startYear && yr <= endYear) {
        archivedHistoryTotals.wars += hStats.wars || 0;
        archivedHistoryTotals.battles += hStats.battles || 0;
        archivedHistoryTotals.rebellions += hStats.rebellions || 0;
        archivedHistoryTotals.coronations += hStats.coronations || 0;
        archivedHistoryTotals.trials += hStats.trials || 0;
        archivedHistoryTotals.plots += hStats.plots || 0;
        archivedHistoryTotals.diplomacy += hStats.diplomacy || 0;
        archivedHistoryTotals.cataclysms += hStats.cataclysms || 0;
        archivedHistoryTotals.foundings += hStats.foundings || 0;
        archivedCasualties += hStats.casualties || 0;
      }
    }
  } else {
    for (const [yrStr, hStats] of Object.entries(world.archivedHistoryCountsByYear || {})) {
      const yr = Number(yrStr);
      const rStat = hStats.byRealm?.[focusRealm.id];
      if (yr >= startYear && yr <= endYear && rStat) {
        archivedHistoryTotals.wars += rStat.wars || 0;
        archivedHistoryTotals.battles += rStat.battles || 0;
        archivedHistoryTotals.rebellions += rStat.rebellions || 0;
        archivedHistoryTotals.trials += rStat.trials || 0;
        archivedHistoryTotals.diplomacy += rStat.diplomacy || 0;
        archivedHistoryTotals.cataclysms += rStat.cataclysms || 0;
        archivedHistoryTotals.foundings += rStat.foundings || 0;
        archivedCasualties += rStat.casualties || 0;
      }
    }
  }

  // Reconciled battle & casualty counts across warRecords + battleEvents + archived
  let totalBattlesCount = battleEvents.length + archivedHistoryTotals.battles;
  for (const wr of warRecords) {
    const warLogged = battleEvents.filter(
      (be) =>
        be.year >= wr.startYear &&
        be.year <= (wr.endYear ?? endYear) &&
        (be.realmId === wr.attackerRealmId || be.realmId === wr.defenderRealmId)
    ).length;
    if ((wr.battlesFought || 0) > warLogged) {
      totalBattlesCount += (wr.battlesFought || 0) - warLogged;
    }
  }

  // Canonical ledger retains landmark warRecords across history pruning, so do NOT add
  // archivedCasualties on top of warRecords (that double-counts evicted battle events).
  let totalWarCasualties = warRecords.reduce((s, wr) => s + (wr.totalCasualties || 0), 0);
  if (totalWarCasualties === 0) {
    totalWarCasualties = battleEvents.reduce((s, be) => s + extractCasualties(be), 0) || archivedCasualties;
  }

  // Build in-memory actor & realm narrative memory for causal callbacks across Folios VII–XIX
  const actorArcs = new Map<string, ActorArcMemory>();
  const ensureArc = (charId: string): ActorArcMemory => {
    let a = actorArcs.get(charId);
    if (!a) {
      a = {
        charId,
        battlesWon: 0,
        monumentsBuilt: 0,
        secretsHeld: 0,
        priorTrials: 0,
        wounds: 0,
        pardonsOrFines: 0,
        duelsCount: 0,
      };
      actorArcs.set(charId, a);
    }
    return a;
  };
  for (const c of world.characters || []) {
    const woundsCount = (c.physicalHealthTraits || []).filter((t) =>
      /wound|maimed|scarred|blind|crippled|one-eyed|one-handed|disfigured/i.test(t)
    ).length;
    const hasSecret = Boolean(c.darkSecret && c.darkSecret !== 'None');
    if ((c.battlesWon || 0) > 0 || woundsCount > 0 || hasSecret) {
      const a = ensureArc(c.id);
      a.battlesWon = c.battlesWon || 0;
      a.wounds = woundsCount;
      a.secretsHeld = hasSecret ? 1 : 0;
    }
  }
  for (const s of sentences) {
    if (!s.subjectId) continue;
    const a = ensureArc(s.subjectId);
    a.priorTrials += 1;
    if (/fine|pardon|commut/i.test(s.sentence || '')) a.pardonsOrFines += 1;
  }
  for (const ev of windowEvents) {
    const txt = `${ev.title || ''} ${ev.description || ''}`;
    if (ev.primaryActorId) {
      if (/monument|cathedral|grand bourse|wonder|built|founded/i.test(txt)) {
        ensureArc(ev.primaryActorId).monumentsBuilt += 1;
      }
      if (/secret.*(?:light|exposed|revealed)/i.test(txt)) {
        ensureArc(ev.primaryActorId).exposedYear = ev.year;
      }
      if (/plot|assassination|poison|conspiracy/i.test(txt)) {
        ensureArc(ev.primaryActorId).plotYear = ev.year;
      }
      if (/duel|trial by combat/i.test(txt)) {
        ensureArc(ev.primaryActorId).duelsCount += 1;
      }
    }
  }
  const realmArcs = new Map<string, { warsWon: number; crises: number; charters: number }>();
  for (const r of realms) {
    const warsWon = warRecords.filter(
      (w) =>
        (w.attackerRealmId === r.id && w.status === 'Attacker Victory') ||
        (w.defenderRealmId === r.id && w.status === 'Defender Victory')
    ).length;
    const crises = civilWarEvents.filter((e) => e.realmId === r.id).length;
    const charters = r.sovereigntyCharter ? 1 : 0;
    realmArcs.set(r.id, { warsWon, crises, charters });
  }

  return {
    world,
    voice,
    playerSafe,
    startYear,
    endYear,
    genesisYear,
    spanYears,
    focusRealm,
    spanLabel,
    completeDecadeCoverage,
    decadeVolume,
    realms,
    realmById,
    burgById,
    charById,
    windowEvents,
    allEvents,
    eras: clampedEras,
    warRecords,
    battleEvents,
    civilWarEvents,
    coronationEvents,
    trialEvents,
    assassinationEvents,
    diplomacyEvents,
    cataclysmEvents,
    foundingAndUpgradeEvents,
    borderTransferEvents,
    financialRows,
    financialByRealmId,
    consolidatedStatements,
    archive,
    houses,
    extinguishedHouses,
    sentences,
    archivedSentenceTotal,
    archivedExecutionTotal,
    archivedHistoryTotals,
    sagas,
    totalPop,
    urbanPop,
    urbanSharePct,
    totalAssets,
    totalCrownCash,
    totalMunicipalCash,
    totalDebt,
    totalGdpAnnual,
    totalBattlesCount,
    totalWarCasualties,
    actorArcs,
    realmArcs,
  };
}

// ============================================================================
// THE 20 EXPANDED CHRONICLE FOLIOS (PAGES I – XX)
// ============================================================================

function makeFolio(
  num: number,
  slug: string,
  title: string,
  summary: string,
  body: string,
  opts?: {
    epigraph?: string;
    plates?: CompendiumPlate[];
    tags?: string[];
    isSecret?: boolean;
    spoilerBlocks?: Array<{ title: string; markdown: string }>;
  }
): CompendiumChapter {
  const romans = [
    'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X',
    'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX',
  ];
  const roman = romans[num - 1] || String(num);
  return {
    id: `lore_summary_folio_${String(num).padStart(2, '0')}_${slug}`,
    volumeId: 'summary_chronicle',
    category: 'Chronicles & Historical Eras',
    name: `Folio ${roman}: ${title}`,
    summary: sanitizeChronicleText(summary),
    body_markdown: sanitizeChronicleText(body),
    epigraph: opts?.epigraph ? sanitizeChronicleText(opts.epigraph) : undefined,
    plates: opts?.plates || [],
    linkedIds: [],
    backlinks: [],
    chapterOrder: num,
    isLocked: false,
    isSecret: Boolean(opts?.isSecret),
    isSynthesized: true,
    tags: ['Master Chronicle', `Folio ${roman}`, ...(opts?.tags || [])],
    spoilerBlocks: opts?.spoilerBlocks,
  };
}

function buildFolio01ExecutiveAudit(ctx: ChronicleContext): CompendiumChapter {
  const { world, voice, spanLabel, spanYears, focusRealm } = ctx;
  const worldName = world.settings?.name || 'the Known World';
  const scopeSubject = focusRealm ? linkRealm(focusRealm) : `the continent of **${worldName}**`;
  const activeWarsCount = (world.activeWars || []).filter(
    (w) => !focusRealm || w.attackerRealmId === focusRealm.id || w.defenderRealmId === focusRealm.id
  ).length;
  const sortedAnnual = [...ctx.archive.annualRows].sort((a, b) => a.year - b.year);
  const firstPeriod = sortedAnnual[0];
  const lastPeriod = sortedAnnual[sortedAnnual.length - 1];

  const assetGrowthClause =
    firstPeriod && lastPeriod && firstPeriod.totalAssets > 0 && sortedAnnual.length >= 2
      ? ` Over the tracked fiscal archive (${firstPeriod.year}–${lastPeriod.year} AC), total sovereign assets moved from **${fmtNum(firstPeriod.totalAssets)}g** to **${fmtNum(lastPeriod.totalAssets)}g** (**${fmtPct(((lastPeriod.totalAssets - firstPeriod.totalAssets) / firstPeriod.totalAssets) * 100)}**).`
      : '';

  const lead = voiceFraming(voice, {
    royal_chronicler: `### Executive State of ${focusRealm ? focusRealm.name : worldName}\nPrepared by order of the Imperial Scriptorium for the period **${spanLabel}** (${plural(spanYears, 'recorded year')}), this Master Summary Chronicle synthesizes every military campaign, royal succession, fiscal ledger, municipal survey, and courtly verdict across ${scopeSubject}. Across ${plural(ctx.realms.length, 'sovereign polity', 'sovereign polities')} and ${plural((world.burgs || []).length, 'chartered settlement')}, the realm roster now sustains **${fmtNum(ctx.totalPop)} subjects** backed by **${fmtNum(ctx.totalAssets)} gold** in sovereign and municipal balance-sheet assets.${assetGrowthClause}`,
    spymaster_dossier: `### Shadow Audit of ${focusRealm ? focusRealm.name : worldName}\nCovering **${spanLabel}**, this consolidated intelligence dossier strips away court ceremony to measure raw crown solvency, contested borders, judicial bloodletting, and hidden vulnerability across ${scopeSubject}. Behind ${plural(ctx.coronationEvents.length + ctx.archivedHistoryTotals.coronations, 'crown transition')} and ${plural(ctx.warRecords.length, 'concluded war')}, sovereign debts have climbed to **${fmtNum(ctx.totalDebt)}g** while **${activeWarsCount}** active conflicts still bleed frontier garrisons.${assetGrowthClause}`,
    guild_almanac: `### Consolidated Continental Audit (${spanLabel})\nCompiled from municipal grain tallies, mint assays, customs posts, and crown exchequers across ${scopeSubject}, this audit tracks ${plural(ctx.spanYears, 'fiscal year')} ending in **Year ${ctx.endYear} AC**. Aggregate balance-sheet wealth stands at **${fmtNum(ctx.totalAssets)}g** against **${fmtNum(ctx.totalDebt)}g** in domestic and bank liabilities, sustaining an annualized continental GDP of **${fmtNum(ctx.totalGdpAnnual)}g** across **${fmtNum(ctx.totalPop)}** producers and consumers.${assetGrowthClause}`,
    dm_gazetteer: `### Campaign Overview & World Pulse (${spanLabel})\nWelcome to the master state of ${scopeSubject} entering **Year ${ctx.endYear} AC**. Across ${plural(ctx.spanYears, 'year')} of living history, the world has weathered ${plural(ctx.warRecords.length, 'formal war')}, ${plural(ctx.totalBattlesCount, 'battle and siege', 'battles and sieges')}, ${plural(ctx.trialEvents.length + ctx.sentences.length, 'recorded trial')}, and ${plural(ctx.sagas.length, 'high saga')}. **${activeWarsCount}** wars burn across the frontier right now—prime tinder for mercenaries, spies, and reluctant heroes.${assetGrowthClause}`,
  });

  const topRealmByAssets = ctx.financialRows[0];
  const topBurgByPop = [...(world.burgs || [])].sort((a, b) => (b.population || 0) - (a.population || 0))[0];

  const vitalsTable = `\n\n### Master Simulation Vitals (${spanLabel})\n${buildMarkdownTable(
    [
      { header: 'Domain Metric', align: 'left' },
      { header: 'Audited Figure', align: 'right' },
      { header: 'Analytical Note', align: 'left' },
    ],
    [
      [
        'Active Sovereign Realms',
        ctx.realms.length,
        `${ctx.realms.filter((r) => (r.countyIds || []).length === 0).length} courts in exile · ${ctx.realms.filter((r) => Boolean(r.suzerainRealmId)).length} tributaries`,
      ],
      [
        'Chartered Counties & Settlements',
        `${(world.counties || []).length} / ${(world.burgs || []).length}`,
        `Largest seat: ${topBurgByPop ? `${linkBurg(topBurgByPop)} (${fmtNum(topBurgByPop.population)})` : 'N/A'}`,
      ],
      [
        'Aggregate Subject Population',
        fmtNum(ctx.totalPop),
        `Urban share: ${ctx.urbanSharePct.toFixed(1)}% (${fmtNum(ctx.urbanPop)} non-peasant)`,
      ],
      [
        'Sovereign Assets & Treasury',
        `${fmtNum(ctx.totalAssets)}g`,
        `Crown vaults: ${fmtNum(ctx.totalCrownCash)}g · Town coffers: ${fmtNum(ctx.totalMunicipalCash)}g`,
      ],
      [
        'Sovereign Liabilities (Debt)',
        `${fmtNum(ctx.totalDebt)}g`,
        `Debt-to-Asset ratio: ${
          ctx.totalAssets <= 0 || ctx.totalDebt <= 0
            ? '0.0%'
            : (ctx.totalDebt / ctx.totalAssets) * 100 < 0.1
            ? '<0.1%'
            : `${((ctx.totalDebt / ctx.totalAssets) * 100).toFixed(1)}%`
        }`,
      ],
      [
        'Estimated Annualized GDP',
        `${fmtNum(ctx.totalGdpAnnual)}g`,
        `Highest asset crown: ${topRealmByAssets ? `${linkRealm(topRealmByAssets.realm)} (${fmtNum(topRealmByAssets.totalAssets)}g)` : 'N/A'}`,
      ],
      [
        'Concluded & Active Wars',
        `${ctx.warRecords.length} / ${activeWarsCount}`,
        `${plural(ctx.totalBattlesCount, 'battle & siege', 'battles & sieges')} · ${fmtNum(ctx.totalWarCasualties)} casualties`,
      ],
      [
        'Coronations, Trials & Sagas',
        `${ctx.coronationEvents.length + ctx.archivedHistoryTotals.coronations} / ${Math.max(ctx.trialEvents.length + ctx.archivedHistoryTotals.trials, ctx.sentences.length + ctx.archivedSentenceTotal)} / ${ctx.sagas.length}`,
        `${ctx.extinguishedHouses.length} extinguished noble houses in window`,
      ],
    ]
  )}`;

  const historicalArcSummary =
    ctx.eras.length > 0
      ? `\n\n### Macro-Historical Trajectory\nAcross **${plural(ctx.eras.length, 'distinct epoch')}**, the continent evolved from its ${ctx.genesisYear} AC settlement compact into a fiercely contested state system. Early consolidation gave way to ${
          ctx.warRecords.length > 0
            ? `protracted dynastic and territorial conflicts (${[...ctx.warRecords].sort((a, b) => (b.totalCasualties || 0) - (a.totalCasualties || 0)).slice(0, 3).map((w) => w.warTitle).join(', ')})`
            : 'measured diplomatic competition and urban chartering'
        }, culminating by **Year ${ctx.endYear} AC** in ${
          activeWarsCount > 0
            ? `${plural(activeWarsCount, 'active campaign')} reshaping the frontier`
            : 'an armed truce guarded by anxious councils and heavily fortified capitals'
        }.`
      : '';

  const verdictSpotlight = topRealmByAssets
    ? `\n\n> **Continental Verdict:** As Year ${ctx.endYear} AC closes, **${topRealmByAssets.realm.name}** leads the continent in sovereign reserves (**${fmtNum(topRealmByAssets.totalAssets)}g**), yet ${
        activeWarsCount > 0
          ? ctx.totalDebt > 0
            ? `${plural(activeWarsCount, 'active conflict')} and **${fmtNum(ctx.totalDebt)}g** in cumulative crown debt prove how swiftly steel can outpace bullion.`
            : `${plural(activeWarsCount, 'active conflict')} ${activeWarsCount === 1 ? 'reminds' : 'remind'} every sovereign how swiftly campaigns strain even debt-free treasuries.`
          : ctx.totalDebt > 0
          ? `elevated debt (**${fmtNum(ctx.totalDebt)}g**) ensures the truce remains a test of treasurers rather than spears alone.`
          : `armed frontiers and grain-supply pressures ensure the truce remains a test of statecraft rather than spears alone.`
      }`
    : '';

  const spotlightEntries = selectLivesOfTheEra({
    world: ctx.world,
    voice: ctx.voice,
    playerSafe: ctx.playerSafe,
    startYear: ctx.startYear,
    endYear: ctx.endYear,
    focusRealm: ctx.focusRealm,
    realmById: ctx.realmById,
    actorArcs: ctx.actorArcs,
    allEvents: ctx.allEvents,
    sentences: ctx.sentences,
    linkChar,
    linkRealm,
    linkHouse,
  });
  const dramatisIndex =
    spotlightEntries.length > 0
      ? `\n\n### Notable Figures of the Era (*see Folio XV*)\n${spotlightEntries
          .map((e) => `- **${e.archetype}:** ${linkChar(e.character)} (${e.lifespanLabel})${e.highlights.length > 0 ? ` — *${e.highlights.slice(0, 2).join(', ')}*` : ''}`)
          .join('\n')}`
      : '';

  const eraMod = ctx.world.activeEraModulator;
  const eraModBanner = eraMod
    ? `\n\n### Prevailing Continental Tide\n**${eraMod.name}** (${eraMod.startYear}–${eraMod.endYear} AC) — *${eraMod.description}*`
    : '';
  const volumeRecapBlock = ctx.decadeVolume
    ? `\n\n> **${ctx.decadeVolume.label} — World State Recap:** Full, non-truncated coverage of **${ctx.decadeVolume.startYear}–${ctx.decadeVolume.endYear} AC** across **${ctx.realms.length} realms**, **${plural(ctx.warRecords.length, 'war')}**, **${plural(ctx.sentences.length, 'judicial sentence')}**, and **${plural(ctx.windowEvents.length, 'recorded event')}**.`
    : '';

  return makeFolio(
    1,
    'executive_audit',
    ctx.decadeVolume
      ? `${ctx.decadeVolume.label} — Executive World State & Master Audit`
      : 'Executive State of the World & Master Audit',
    `Continental baseline & multi-year synthesis for ${spanLabel}: ${ctx.realms.length} realms, ${fmtNum(ctx.totalPop)} subjects, ${fmtNum(ctx.totalAssets)}g assets.`,
    `${volumeRecapBlock}${lead}${eraModBanner}${vitalsTable}${historicalArcSummary}${dramatisIndex}${verdictSpotlight}`,
    {
      epigraph: epigraphFor(ctx, 1),
      plates: [],
      tags: ['Executive Audit', 'Vitals'],
    }
  );
}

function buildFolio02BalanceSheets(ctx: ChronicleContext): CompendiumChapter {
  const { world, voice, consolidatedStatements, financialRows, archive } = ctx;
  const curYear = world.currentYear || ctx.endYear;
  const debasedMints = Object.values(world.economy?.realmCurrencies || {}).filter(
    (c) => c.coinPurity < 0.95
  );
  const bankruptRealms = financialRows.filter((r) => r.isBankrupt);
  const deficitRealms = financialRows.filter((r) => r.netIncome < -5);
  const banks: BankInstitution[] = world.economy?.bankInstitutions || [];
  const activeLoans = (() => {
    const seen = new Set<string>();
    const out: BankInstitution['activeLoans'] = [];
    for (const bk of banks) {
      for (const ln of bk.activeLoans || []) {
        if (ln.isDefaulted || ln.remainingBalance <= 1 || seen.has(ln.id)) continue;
        seen.add(ln.id);
        out.push(ln);
      }
    }
    for (const ln of world.bankLoans || []) {
      if (ln.isDefaulted || ln.remainingBalance <= 1 || seen.has(ln.id)) continue;
      seen.add(ln.id);
      out.push(ln);
    }
    return out;
  })();

  let totalPeriodUnreconciled = 0;
  let periodCount = 0;
  for (const st of archive.realmStatements) {
    for (const p of st.periodHistory || []) {
      periodCount += 1;
      totalPeriodUnreconciled += Math.abs(p.unreconciledMovement || 0);
    }
  }

  const intro = voiceFraming(voice, {
    royal_chronicler: `### Sovereign Balance Sheets & Crown Solvency\nThe fiscal endurance of any dynasty rests upon the discipline of its exchequer. Across **${financialRows.length} reporting crowns**, combined crown cash reserves stand at **${fmtNum(consolidatedStatements.crownCash)}g** alongside **${fmtNum(consolidatedStatements.municipalCash)}g** held inside town coffers and **${fmtNum(consolidatedStatements.totalAssets)}g** in gross sovereign assets. Monthly consolidated revenue totals **${fmtNum(consolidatedStatements.totalRevenue)}g** against **${fmtNum(consolidatedStatements.totalRevenue - consolidatedStatements.netIncome)}g** in defense, justice, administration, and interest outlays (net **${fmtSignedGold(consolidatedStatements.netIncome)}/mo**).`,
    spymaster_dossier: `### Follow the Coin: Sovereign Debts & Debasement\nNothing exposes a desperate monarch faster than clipped silver and patrician promissory notes. While consolidated balance sheets show **${fmtNum(consolidatedStatements.totalEquity)}g** in net equity, **${plural(deficitRealms.length, 'realm')}** currently bleed gold every month, **${plural(debasedMints.length, 'royal mint')}** circulate debased coinage below 95% fineness, and **${plural(bankruptRealms.length, 'crown')}** have been forced into formal bankruptcy decrees.`,
    guild_almanac: `### Ledger Integrity, Mint Purity & Patrician Credit\nAcross **${periodCount}** archived monthly realm-periods (${archive.fromYear}–${archive.toYear} AC), cumulative unreconciled ledger drift measures **${totalPeriodUnreconciled.toFixed(1)}g** (${totalPeriodUnreconciled < 5 ? 'confirming closed-circuit double-entry integrity' : 'reflecting extraordinary wartime confiscations and indemnities'}). Consolidated sovereign debt stands at **${fmtNum(ctx.totalDebt)}g** across domestic merchant bonds and **${plural(activeLoans.length, 'patrician bank loan')}** issued by **${plural(banks.length, 'merchant bank')}**.`,
    dm_gazetteer: `### Treasuries, Usurers & Clipped Coin\nFor adventurers following mercenaries or smuggling bullion, watch the royal mints. **${debasedMints.length > 0 ? `${joinOxford(debasedMints.map((c) => c.currencyName).slice(0, 3))} trade below pure silver weight` : 'Most royal coinage holds pure silver fineness'}**, while ${
      deficitRealms.length > 0
        ? `tax-collectors in ${joinOxford(deficitRealms.slice(0, 3).map((r) => r.realm.name))} squeeze every hearth to service monthly deficits`
        : 'treasuries presently balance without desperate tax farming'
    }.`,
  });

  const displayFinRows = [...financialRows];
  if (ctx.focusRealm && !displayFinRows.some((r) => r.realm.id === ctx.focusRealm!.id)) {
    const focused = ctx.financialByRealmId.get(ctx.focusRealm.id);
    if (focused) displayFinRows.push(focused);
  }

  const realmTableRows = displayFinRows.map((row) => {
    const runwayMonths = row.netIncome < 0 ? row.crownCash / Math.abs(row.netIncome) : Infinity;
    const debtRatio = row.totalDebt / Math.max(1, row.totalAssets);
    const status = row.isBankrupt
      ? 'Bankrupt'
      : debtRatio > 0.25 || runwayMonths < 6
      ? 'Critical Deficit'
      : debtRatio > 0.1 || runwayMonths < 18
      ? 'Heavy Deficit'
      : row.netIncome < 0
      ? 'Operating Deficit'
      : 'Solvent';
    return [
      linkRealm(row.realm),
      `${fmtNum(row.crownCash)}g`,
      `${fmtNum(row.totalAssets)}g`,
      `${fmtNum(row.totalDebt)}g`,
      `${fmtSignedGold(row.netIncome)}/mo`,
      `${Math.round(row.coinPurityPct)}%`,
      status,
    ];
  });

  const balanceSheetSection = `\n\n### Comparative Sovereign Balance Sheets (${curYear} AC)\n${buildMarkdownTable(
    [
      { header: 'Realm', align: 'left' },
      { header: 'Crown Cash', align: 'right' },
      { header: 'Total Assets', align: 'right' },
      { header: 'Total Debt', align: 'right' },
      { header: 'Monthly Net', align: 'right' },
      { header: 'Coin Purity', align: 'right' },
      { header: 'Standing', align: 'left' },
    ],
    realmTableRows,
    '*No sovereign balance sheets recorded for this audit period.*'
  )}`;

  const archiveDataRows = [...archive.annualRows]
    .sort((a, b) => a.year - b.year)
    .slice(-10)
    .map((a) => [
      `${a.year} AC`,
      `${fmtNum(a.closingCrownCash)}g`,
      `${fmtNum(a.totalAssets)}g`,
      `${fmtNum(a.totalLiabilities)}g`,
      fmtSignedGold(a.netIncome),
    ]);

  const archiveSection =
    archiveDataRows.length >= 2
      ? `\n\n### Multi-Year Consolidated Exchequer Trajectory\n${buildMarkdownTable(
          [
            { header: 'Fiscal Year', align: 'left' },
            { header: 'Closing Cash', align: 'right' },
            { header: 'Total Assets', align: 'right' },
            { header: 'Liabilities', align: 'right' },
            { header: 'Annual Operating Net', align: 'right' },
          ],
          archiveDataRows
        )}`
      : '';

  const bankSpecLabel = (bk: (typeof banks)[number]) =>
    bk.specialty === 'military_order' || bk.isMilitaryOrder
      ? 'Sacred Order'
      : bk.specialty === 'mining_consortium'
      ? 'Mining Syndicate'
      : bk.specialty === 'maritime_exchange'
      ? 'Maritime Exchange'
      : bk.specialty === 'merchant_bourse'
      ? 'Merchant Bourse'
      : bk.specialty === 'lombard_broker'
      ? 'Lombard Broker'
      : bk.specialty === 'regional_clearinghouse'
      ? 'Regional House'
      : 'Patrician House';

  const bankBullets =
    banks.length > 0
      ? `\n\n### Patrician Banks, Syndicates & Sacred Credit Orders\n${banks
          .slice(0, 10)
          .map((bk) => {
            const hq = ctx.burgById.get(bk.headquartersBurgId);
            const activeCount = (bk.activeLoans || []).filter((l) => l.remainingBalance > 1).length;
            const liqNote = bk.liquidityRatio !== undefined ? ` · **${Math.round(bk.liquidityRatio * 100)}%** liquidity` : '';
            const partnersNote = bk.syndicateShares?.length ? ` · ${plural(bk.syndicateShares.length, 'syndicate partner')}` : '';
            const statusNote =
              bk.isSolvent === false
                ? 'Insolvent'
                : bk.creditFreezeUntilYear && bk.creditFreezeUntilYear >= curYear
                ? `Credit Frozen until ${bk.creditFreezeUntilYear} AC`
                : 'Solvent';
            return `- **${bk.name}** (*${bankSpecLabel(bk)}*, ${hq ? linkBurg(hq) : 'Free Charter'}): Reserves **${fmtNum(bk.treasury)}g** at **${(bk.baseInterestRate * 100).toFixed(1)}%** base rate${liqNote}${partnersNote} · ${plural(activeCount, 'active loan')} · ${statusNote}`;
          })
          .join('\n')}`
      : '';

  const mintBullets =
    debasedMints.length > 0
      ? `\n\n### Monetary Debasement & Inflation Watch\n${debasedMints
          .slice(0, 6)
          .map((m) => {
            const r = ctx.realmById.get(m.realmId);
            return `- **${m.currencyName}** (${r ? linkRealm(r) : 'Crown Mint'}): Purity degraded to **${Math.round(m.coinPurity * 100)}%**, driving **${m.inflationRate.toFixed(1)}%** price drift across ${fmtNum(m.circulatingSupply)}g circulating supply.`;
          })
          .join('\n')}`
      : `\n\n### Monetary Stability\nAll active royal mints maintained coinage purity at or above **95%** through Year ${curYear} AC, preventing runaway debasement inflation.`;

  const strainedCrown = bankruptRealms[0] || deficitRealms[0];
  const strainedRunway = strainedCrown && strainedCrown.netIncome < 0
    ? Math.round(strainedCrown.crownCash / Math.abs(strainedCrown.netIncome))
    : Infinity;
  const strainedDebtRatio = strainedCrown ? strainedCrown.totalDebt / Math.max(1, strainedCrown.totalAssets) : 0;
  const strainedClause = strainedCrown
    ? strainedCrown.totalDebt > 0 && strainedDebtRatio >= 0.01
      ? `${linkRealm(strainedCrown.realm)} illustrates the price of overextension—carrying **${fmtNum(strainedCrown.totalDebt)}g** in liabilities against **${fmtSignedGold(strainedCrown.netIncome)}/mo** cash flow`
      : strainedCrown.netIncome < 0 && strainedRunway >= 36
      ? `${linkRealm(strainedCrown.realm)} runs a manageable operating deficit of **${fmtSignedGold(strainedCrown.netIncome)}/mo**, cushioned by roughly **${strainedRunway} months** of treasury reserves`
      : strainedCrown.netIncome < 0
      ? `${linkRealm(strainedCrown.realm)} faces tightening fiscal pressure—bleeding **${fmtSignedGold(strainedCrown.netIncome)}/mo** with roughly **${strainedRunway} months** of cash runway`
      : `${linkRealm(strainedCrown.realm)} carries minor bonded debt (**${fmtNum(strainedCrown.totalDebt)}g**, under 1% of gross assets)`
    : 'Continental treasuries avoided acute default';
  const mintSpotlight =
    strainedCrown || debasedMints[0]
      ? `\n\n> **Exchequer Flashpoint:** ${strainedClause}${
          debasedMints[0]
            ? `; meanwhile, **${debasedMints[0].currencyName}** circulates at **${Math.round(debasedMints[0].coinPurity * 100)}% fineness**, baking inflation directly into urban bread prices.`
            : '.'
        }`
      : '';

  const institutionalTreasuries = (world.religions || [])
    .filter((rl) => rl.beliefSystem && rl.beliefSystem.institutional.treasuryGold > 0)
    .map(
      (rl) =>
        `${rl.name} **${fmtNum(Math.round(rl.beliefSystem!.institutional.treasuryGold))}g** (corr. ${Math.round(
          rl.beliefSystem!.institutional.corruptionLevel * 100
        )}%)`
    );
  const institutionalTreasuryLine =
    institutionalTreasuries.length > 0
      ? `\n\n### Institutional Belief Treasuries\n- ${institutionalTreasuries.join(' · ')}`
      : '';

  // Closed-Loop Monetary & Fiscal Reconciliation
  const bankVaultTotal = Math.round(banks.reduce((s, bk) => s + Math.max(0, bk.treasury || 0), 0));
  const faithVaultTotal = Math.round(
    (world.religions || []).reduce((s, rl) => s + Math.max(0, rl.beliefSystem?.institutional?.treasuryGold || 0), 0)
  );
  const noblePrivyTotal = Math.round(
    (world.characters || [])
      .filter((c) => c.isAlive && (!ctx.focusRealm || c.realmId === ctx.focusRealm.id))
      .reduce((s, c) => s + Math.max(0, c.treasury || 0), 0)
  );
  const crownLiquid = Math.round(consolidatedStatements.crownCash || 0);
  const municipalLiquid = Math.round(consolidatedStatements.municipalCash || 0);
  const accountedLiquid = crownLiquid + municipalLiquid + bankVaultTotal + faithVaultTotal + noblePrivyTotal;
  const fixedAndNonCashAssets = Math.max(0, Math.round((consolidatedStatements.totalAssets || 0) - crownLiquid - municipalLiquid));
  const latestAnnualRow = [...archive.annualRows].sort((a, b) => b.year - a.year)[0];
  const prevAnnualRow = [...archive.annualRows].sort((a, b) => b.year - a.year)[1];
  const closingCashDelta =
    latestAnnualRow && prevAnnualRow
      ? Math.round((latestAnnualRow.closingCrownCash || 0) - (prevAnnualRow.closingCrownCash || 0))
      : undefined;
  const monthlyAnnualized = Math.round((consolidatedStatements.netIncome || 0) * 12);
  const trailingYearNet = latestAnnualRow ? Math.round(latestAnnualRow.netIncome || 0) : monthlyAnnualized;
  const netDelta = trailingYearNet - monthlyAnnualized;
  const reconciliationBlock = `\n\n### Closed-Loop Wealth & Fiscal Reconciliation (${curYear} AC)\n- **Sovereign Balance Sheet:** Crown Vaults **${fmtNum(crownLiquid)}g** + Town Coffers **${fmtNum(municipalLiquid)}g** + Non-Liquid Sovereign Capital & Estates **${fmtNum(fixedAndNonCashAssets)}g** = **${fmtNum(consolidatedStatements.totalAssets)}g** Sovereign Gross Assets\n- **Continental Liquid Coin Pool (Memo):** **${fmtNum(accountedLiquid)}g** = Crown Vaults **${fmtNum(crownLiquid)}g** + Town Coffers **${fmtNum(municipalLiquid)}g** + Bank Reserves **${fmtNum(bankVaultTotal)}g** + Faith Treasuries **${fmtNum(faithVaultTotal)}g** + Noble & Privy Purse **${fmtNum(noblePrivyTotal)}g**\n- **Run-Rate Check:** Monthly Operating Net (**${fmtSignedGold(consolidatedStatements.netIncome)}/mo**) × 12 = **${fmtSignedGold(monthlyAnnualized)}/yr** vs. trailing archived year (${latestAnnualRow ? `Y${latestAnnualRow.year}` : `Y${curYear}`}) operating net of **${fmtSignedGold(trailingYearNet)}** (variance **${fmtSignedGold(netDelta)}** reflecting war outlays, confiscations, and partial-year reporting)${closingCashDelta !== undefined ? ` · **Closing Cash Δ:** **${fmtSignedGold(closingCashDelta)}**` : ''}.\n- **Cumulative Period Ledger Drift:** **${totalPeriodUnreconciled.toFixed(1)}g** across **${periodCount}** archived realm-months.`;

  return makeFolio(
    2,
    'balance_sheets_monetary',
    'Sovereign Balance Sheets, Debt & Monetary Purity',
    `Fiscal balance sheet audit across ${financialRows.length} realms: ${fmtNum(consolidatedStatements.totalAssets)}g assets, ${fmtNum(ctx.totalDebt)}g debt, ${debasedMints.length} debased currencies.`,
    `${intro}${mintSpotlight}${balanceSheetSection}${reconciliationBlock}${archiveSection}${bankBullets}${institutionalTreasuryLine}${mintBullets}`,
    {
      epigraph: epigraphFor(ctx, 2),
      plates: [{ type: 'economy_chart', targetId: 'world', caption: `Sovereign Fiscal Reserves (${curYear} AC)` }],
      tags: ['Exchequer', 'Debt', 'Monetary Policy'],
    }
  );
}

function buildFolio03Demographics(ctx: ChronicleContext): CompendiumChapter {
  const { world, voice } = ctx;
  const burgs = ctx.focusRealm
    ? (world.burgs || []).filter((b) => b.stateId === ctx.focusRealm!.id)
    : world.burgs || [];

  let peasants = 0;
  let artisans = 0;
  let clergy = 0;
  let soldiery = 0;
  let solSum = 0;
  let devSum = 0;
  let overCrowded = 0;
  const starvingBurgs: Burg[] = [];
  const devastatedBurgs: Burg[] = [];

  for (const b of burgs) {
    if (b.demographics) {
      peasants += b.demographics.peasantry || 0;
      artisans += b.demographics.artisans || 0;
      clergy += b.demographics.clergy || 0;
      soldiery += b.demographics.soldiery || 0;
    } else {
      peasants += Math.round((b.population || 0) * 0.72);
      artisans += Math.round((b.population || 0) * 0.2);
      clergy += Math.round((b.population || 0) * 0.04);
      soldiery += Math.round((b.population || 0) * 0.04);
    }
    solSum += b.standardOfLiving ?? 1.0;
    devSum += b.devastation || 0;
    if ((b.overcrowdingRatio || 0) > 1.0) overCrowded += 1;
    if (b.isStarving || b.foodSecurity === 'FAMINE' || b.foodSecurity === 'RATIONED') {
      starvingBurgs.push(b);
    }
    if ((b.devastation || 0) >= 15) {
      devastatedBurgs.push(b);
    }
  }

  const avgSoL = burgs.length > 0 ? solSum / burgs.length : 1.0;
  const avgDev = burgs.length > 0 ? devSum / burgs.length : 0;
  const topBurgs = [...burgs].sort((a, b) => (b.population || 0) - (a.population || 0)).slice(0, 12);

  const plagueEvents = ctx.cataclysmEvents.filter((e) =>
    /\b(plague|black death|pestilence|sweating|pox|fever|epidemic)\b/i.test(`${e.title} ${e.description}`)
  );

  const lead = voiceFraming(voice, {
    royal_chronicler: `### Continental Demographics, Metropolises & Carrying Capacity\nA sovereign's true treasury is the endurance of ${plural(burgs.length, 'hearth and wall', 'hearths and walls')}. Across **${fmtNum(ctx.totalPop)} subjects**, agricultural peasantry comprises **${fmtNum(peasants)}** souls while **${fmtNum(artisans)}** guild artisans, **${fmtNum(clergy)}** clergy, and **${fmtNum(soldiery)}** garrisoned soldiers sustain urban trade, shrines, and ramparts. Average Standard of Living registers at **${avgSoL.toFixed(2)}**.`,
    spymaster_dossier: `### Population Pressure, Starvation & Unrest Fault Lines\nFamine and war devastation breed sharper daggers than rival courts. Today, **${plural(starvingBurgs.length, 'settlement')}** suffer rationed granaries or outright famine, **${plural(devastatedBurgs.length, 'burg')}** bear **15%+ war devastation**, and **${plural(overCrowded, 'overcrowded seat')}** strain past local agricultural carrying capacity—prime tinder for riots and clandestine recruitment.`,
    guild_almanac: `### Labor Strata, Urbanization & Granary Security\nGuild output draws upon **${fmtNum(artisans)}** specialized urban artisans out of **${fmtNum(ctx.totalPop)}** total inhabitants (**${ctx.urbanSharePct.toFixed(1)}%** non-peasant share). Across **${burgs.length}** surveyed settlements, mean devastation stands at **${avgDev.toFixed(1)}%** and mean Standard of Living at **${avgSoL.toFixed(2)}**. ${starvingBurgs.length > 0 ? `Granary shortages depress labor efficiency in ${starvingBurgs.slice(0, 5).map((b) => linkBurg(b)).join(', ')}.` : 'Municipal granaries currently hold secure seasonal buffers across major hubs.'}`,
    dm_gazetteer: `### Cities, Refuges & Ravaged Quarters\nFrom towering metropolises above ten thousand souls to ash-scarred border towns, settlement health governs every road encounter. **${topBurgs[0] ? linkBurg(topBurgs[0]) : 'The premier metropolis'}** anchors continental life at **${topBurgs[0] ? fmtNum(topBurgs[0].population) : '0'} inhabitants**, while scarred cities like ${
      devastatedBurgs.length > 0 ? devastatedBurgs.slice(0, 3).map((b) => linkBurg(b)).join(', ') : 'frontier toll-gates'
    } teem with displaced refugees and scavengers.`,
  });

  const burgTableRows = topBurgs.map((b) => {
    const r = ctx.realmById.get(b.stateId);
    const capPct = b.carryingCapacity ? `${Math.round(((b.population || 0) / b.carryingCapacity) * 100)}%` : '—';
    return [
      `${linkBurg(b)}${b.isCapital ? ' (Capital)' : ''}`,
      r ? linkRealm(r) : 'Independent',
      b.type,
      fmtNum(b.population),
      capPct,
      (b.standardOfLiving ?? 1).toFixed(2),
      b.foodSecurity || 'SECURE',
      `${Math.round(b.devastation || 0)}%`,
    ];
  });

  const burgTable = buildMarkdownTable(
    [
      { header: 'Settlement', align: 'left' },
      { header: 'Realm', align: 'left' },
      { header: 'Class', align: 'left' },
      { header: 'Population', align: 'right' },
      { header: 'Cap Load', align: 'right' },
      { header: 'SoL', align: 'right' },
      { header: 'Granary', align: 'left' },
      { header: 'Devastation', align: 'right' },
    ],
    burgTableRows,
    '*No chartered settlements recorded within this scope.*'
  );

  const plagueSet = new Set(plagueEvents);
  const nonPlagueCataclysms = selectChronicleEvents(
    ctx.cataclysmEvents.filter(
      (e) =>
        !plagueSet.has(e) &&
        !/grain[- ]hoarding\s+trial|embezzl|arraigned|hanged/i.test(`${e.title} ${e.description}`)
    ),
    8,
    ctx
  );

  const plagueTides = [
    ...(world.eraModulatorHistory || []),
    ...(world.activeEraModulator ? [world.activeEraModulator] : []),
  ].filter(
    (m) =>
      m.startYear <= ctx.endYear &&
      m.endYear >= ctx.startYear &&
      /plague|pestilence|pox|blight|fever/i.test(`${m.name} ${m.description}`)
  );

  const plagueNote =
    plagueEvents.length > 0 || (world.epidemics || []).length > 0 || plagueTides.length > 0
      ? `\n\n### Pestilence & Demographic Scars\n${[
          ...plagueTides.map(
            (m) =>
              `- **Continental Tide — ${m.name}** (${m.startYear}–${m.endYear} AC): ${cleanEventProse(m.description, voice)}`
          ),
          ...(world.epidemics || []).map(
            (ep) =>
              `- **Active Outbreak — ${ep.name}**: Spreading across **${plural(ep.infectedProvinceIds.length, 'province')}** (lethality rating ${(ep.lethality * 100).toFixed(0)}%, ~${ep.monthsRemaining} months projected).`
          ),
          ...selectChronicleEvents(plagueEvents, 6, ctx).map(
            (e) => `- **Year ${e.year} AC — ${e.title}**: ${cleanEventProse(e.description, voice)}`
          ),
        ].join('\n')}`
      : `\n\n### Public Health & Mortality Drivers\nZero plague outbreaks or epidemic waves appear in the canonical ledger during ${ctx.spanLabel}. Population shifts across this span primarily reflect **${fmtNum(ctx.totalWarCasualties)}** recorded war casualties, **${plural(starvingBurgs.length, 'burg')}** experiencing rationed or famine granaries, **${plural(devastatedBurgs.length, 'settlement')}** bearing >=15% war devastation (continental mean **${avgDev.toFixed(1)}%**), and ongoing migration toward higher-SoL capitals.`;

  const cataclysmSection =
    nonPlagueCataclysms.length > 0
      ? `\n\n### Environmental, Mining & Civic Cataclysms\n${formatYearGroupedBullets(
          nonPlagueCataclysms.map((e) => {
            const r = e.realmId ? ctx.realmById.get(e.realmId) : undefined;
            const metaBurgId =
              e.meta && typeof e.meta.burgId === 'string' ? e.meta.burgId : undefined;
            const b = metaBurgId ? ctx.burgById.get(metaBurgId) : undefined;
            const locBits = [b ? linkBurg(b) : undefined, r ? linkRealm(r) : undefined].filter(Boolean);
            const locStr = locBits.length > 0 ? ` (${locBits.join(' · ')})` : '';
            return {
              year: e.year,
              text: `**${e.title}**${locStr}: ${cleanEventProse(e.description, voice)}`,
            };
          }),
          (_yr, cnt) => (cnt >= 2 ? 'Compounding calamities' : undefined)
        )}`
      : '';

  const topBurgTex = topBurgs[0] ? getCulturalTexture(topBurgs[0].culture, world, topBurgs[0].cultureId) : undefined;
  const urbanSpotlight = topBurgs[0]
    ? `\n\n> **Urban Pulse:** ${linkBurg(topBurgs[0])} stands out as the continent's demographic anchor (**${fmtNum(topBurgs[0].population)} inhabitants**)${
        topBurgTex ? `, defined by ${topBurgTex.masonry}` : ''
      }${
        starvingBurgs[0]
          ? `, even as granary stress inside ${linkBurg(starvingBurgs[0])} reminds magistrates how thin the margin remains between harvest and unrest.`
          : '.'
      }`
    : '';

  const veneratedList = (world.veneratedFigures || []).slice(-4);
  const canonNote =
    veneratedList.length > 0
      ? `\n\n### Venerated Figures & Burial Cohesion\n- ${veneratedList
          .map((vf) => `**${vf.name}** (${vf.systemName}, ${vf.yearCanonized} AC — ${vf.reason})`)
          .join(' · ')}`
      : '';

  return makeFolio(
    3,
    'demographics_urbanization',
    'Continental Demographics, Metropolises & Carrying Capacity',
    `Population strata across ${fmtNum(ctx.totalPop)} subjects: ${fmtNum(artisans)} artisans, ${starvingBurgs.length} food-distressed burgs, ${devastatedBurgs.length} war-scarred towns${nonPlagueCataclysms.length > 0 ? `, ${plural(nonPlagueCataclysms.length, 'cataclysm')}` : ''}.`,
    `${lead}${urbanSpotlight}\n\n### Social Strata Breakdown\n- **Agricultural Peasantry**: ${fmtNum(peasants)} (${ctx.totalPop > 0 ? ((peasants / ctx.totalPop) * 100).toFixed(1) : '0.0'}%)\n- **Guild Artisans & Burghers**: ${fmtNum(artisans)} (${ctx.totalPop > 0 ? ((artisans / ctx.totalPop) * 100).toFixed(1) : '0.0'}%)\n- **Clergy & Monastic Orders**: ${fmtNum(clergy)} (${ctx.totalPop > 0 ? ((clergy / ctx.totalPop) * 100).toFixed(1) : '0.0'}%)\n- **Garrisons & Men-at-Arms**: ${fmtNum(soldiery)} (${ctx.totalPop > 0 ? ((soldiery / ctx.totalPop) * 100).toFixed(1) : '0.0'}%)\n\n### Principal Metropolises & Seats\n${burgTable}${plagueNote}${cataclysmSection}${canonNote}`,
    {
      epigraph: epigraphFor(ctx, 3),
      tags: ['Demographics', 'Urbanization', 'Carrying Capacity'],
    }
  );
}

function buildFolio04TradeAndGuilds(ctx: ChronicleContext): CompendiumChapter {
  const { world, voice } = ctx;
  const nodes = [...(world.tradeNodes || [])].sort((a, b) => (b.totalValue || 0) - (a.totalValue || 0));
  const routes = world.tradeNetwork?.routes || [];
  const maritimeCount = routes.filter((r) => r.isMaritime).length;
  const burgMarkets = world.economy?.burgMarkets || world.burgMarkets || {};

  const bottleneckCounts = new Map<CommodityType, number>();
  let toolsSamples = 0;
  let toolsSum = 0;
  const starvedWorkshops: Array<{ burg: Burg; commodity: CommodityType; input?: CommodityType; rate: number }> = [];

  for (const b of world.burgs || []) {
    if (ctx.focusRealm && b.stateId !== ctx.focusRealm.id) continue;
    const bm = burgMarkets[b.id];
    if (!bm?.markets) continue;
    const tools = bm.markets['Tools & Ironware'];
    if (tools) {
      toolsSamples += 1;
      toolsSum += tools.throughputRate ?? 1;
    }
    for (const mk of Object.values(bm.markets) as CommodityMarket[]) {
      if ((mk.monthlyProduction || 0) <= 0) continue;
      if ((mk.throughputRate ?? 1) < 0.65 || mk.bottleneckInput) {
        const missing = mk.bottleneckInput || mk.commodity;
        bottleneckCounts.set(missing, (bottleneckCounts.get(missing) || 0) + 1);
        const forThisBurg = starvedWorkshops.filter((w) => w.burg.id === b.id).length;
        if (starvedWorkshops.length < 8 && forThisBurg < 2 && (mk.throughputRate ?? 1) < 0.6) {
          starvedWorkshops.push({
            burg: b,
            commodity: mk.commodity,
            input: mk.bottleneckInput,
            rate: Math.round((mk.throughputRate ?? 0.5) * 100),
          });
        }
      }
    }
  }
  const avgToolsPct = toolsSamples > 0 ? Math.round((toolsSum / toolsSamples) * 100) : 100;
  const topBottlenecks = Array.from(bottleneckCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);

  const allMines: Array<{ burg: Burg; mine: NonNullable<Burg['mines']>[number] }> = [];
  for (const b of world.burgs || []) {
    if (ctx.focusRealm && b.stateId !== ctx.focusRealm.id) continue;
    for (const mn of b.mines || []) {
      allMines.push({ burg: b, mine: mn });
    }
  }
  const topMines = [...allMines]
    .filter((m) => !m.mine.exhausted)
    .sort((a, b) => (b.mine.royaltyGoldMo || 0) - (a.mine.royaltyGoldMo || 0))
    .slice(0, 10);
  const exhaustedMinesCount = allMines.filter((m) => m.mine.exhausted).length;
  const extractionMethodsSummary = (() => {
    const counts = new Map<string, number>();
    for (const { mine } of allMines) {
      if (mine.exhausted) continue;
      const m = mine.extractionMethod || 'Deep Shaft';
      counts.set(m, (counts.get(m) || 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => `${k} (${v})`)
      .join(', ');
  })();

  const embargoPairs: string[] = [];
  for (const r of ctx.realms) {
    for (const eid of r.embargoedRealmIds || []) {
      const target = ctx.realmById.get(eid);
      if (target && r.id < target.id) {
        embargoPairs.push(`${linkRealm(r)} ↔ ${linkRealm(target)}`);
      }
    }
  }

  const lead = voiceFraming(voice, {
    royal_chronicler: `### Trade Corridors, Customs Nodes & Royal Mines\nRoyal highways and sea-lanes bind the continent's fortunes together across **${plural(routes.length, 'charted trade corridor')}** (${maritimeCount} maritime sea lanes and ${routes.length - maritimeCount} overland roads), feeding **${plural(nodes.length, 'major Trade Node')}**. Guild workshops nationwide average **${avgToolsPct}%** Tools & Ironware fulfillment, drawing raw ore and fuel from **${allMines.length - exhaustedMinesCount}** active mining concessions${extractionMethodsSummary ? ` (${extractionMethodsSummary})` : ''}.`,
    spymaster_dossier: `### Contraband, Embargoes & Strategic Choke Points\nEvery halted smithy and embargoed harbor breeds smugglers willing to sell ciphered cargo manifests. Today, **${embargoPairs.length > 0 ? `${plural(embargoPairs.length, 'bilateral trade embargo')} (${embargoPairs.slice(0, 3).join('; ')})` : 'few overt trade embargoes'}** fracture merchant traffic, while guild bottlenecks in **${topBottlenecks.map(([k]) => k).join(', ') || 'ironware and timber'}** force desperate factors onto black-market river barges.`,
    guild_almanac: `### Trade Node Liquidity, Workshops & Extraction Balance\nContinental trade clears through **${nodes.length}** primary customs nodes generating **${fmtNum(nodes.reduce((s, n) => s + n.totalValue, 0))}g** in node turnover. Tools & Ironware operates at **${avgToolsPct}%** capacity across surveyed burgs. ${topBottlenecks.length > 0 ? `The acute supply constraints are led by **${topBottlenecks.map(([k, v]) => `${k} (${v} hubs)`).join(', ')}**.` : 'Supply chains show minimal input starvation.'} Active mining concessions (${allMines.length - exhaustedMinesCount} open, ${exhaustedMinesCount} exhausted${extractionMethodsSummary ? `: ${extractionMethodsSummary}` : ''}) anchor bullion, clayworks, and metallurgy.`,
    dm_gazetteer: `### Caravans, Smuggler Routes & Deep Delvings\nPatrons in waterfront taverns talk constantly of halted shipments and fresh mineral strikes. Along **${plural(routes.length, 'trade route')}**, merchants whisper of **${starvedWorkshops[0] ? `${starvedWorkshops[0].commodity} shortages in ${starvedWorkshops[0].burg.name}` : 'contested customs tolls'}** and rich seams at **${topMines[0] ? `${topMines[0].mine.name} near ${topMines[0].burg.name}` : 'borderland quarries'}**.`,
  });

  const nodeTable =
    nodes.length > 0
      ? `\n\n### Principal Trade Nodes\n${buildMarkdownTable(
          [
            { header: 'Trade Node', align: 'left' },
            { header: 'Hub City', align: 'left' },
            { header: 'Local Value', align: 'right' },
            { header: 'Steered In', align: 'right' },
            { header: 'Total Value', align: 'right' },
            { header: 'Dominant Charter', align: 'left' },
          ],
          nodes.slice(0, 8).map((n) => {
            const hub = ctx.burgById.get(n.hubBurgId);
            const topShare = [...(n.shares || [])].sort((a, b) => b.sharePct - a.sharePct)[0];
            return [
              n.name,
              hub ? linkBurg(hub) : 'Regional',
              `${fmtNum(n.localValue)}g`,
              `${fmtNum(n.incomingValue)}g`,
              `${fmtNum(n.totalValue)}g`,
              topShare ? `${topShare.realmName} (${Math.round(topShare.sharePct)}%)` : 'Contested',
            ];
          })
        )}`
      : '';

  const mineTable =
    topMines.length > 0
      ? `\n\n### Premier Mining, Placer & Quarry Concessions\n${buildMarkdownTable(
          [
            { header: 'Mine / Vein', align: 'left' },
            { header: 'Settlement', align: 'left' },
            { header: 'Commodity', align: 'left' },
            { header: 'Method', align: 'left' },
            { header: 'Byproduct', align: 'left' },
            { header: 'Grade', align: 'left' },
            { header: 'Output/mo', align: 'right' },
            { header: 'Reserves', align: 'right' },
            { header: 'Crown Royalty', align: 'right' },
          ],
          topMines.map(({ burg, mine }) => [
            mine.name,
            linkBurg(burg),
            mine.commodity,
            mine.extractionMethod || 'Deep Shaft',
            mine.byproductCommodity ? `${mine.byproductCommodity} (+${(mine.byproductOutput || 0).toFixed(1)})` : '—',
            mine.grade,
            mine.monthlyOutput.toFixed(1),
            `${Math.round(mine.reservesRemaining)}%`,
            `${mine.royaltyGoldMo.toFixed(1)}g/mo`,
          ])
        )}`
      : '';

  const workshopBullets =
    starvedWorkshops.length > 0
      ? `\n\n### Acute Workshop Bottlenecks\n${starvedWorkshops
          .map(
            (w) =>
              `- ${linkBurg(w.burg)}: **${w.commodity}** running at **${w.rate}%** capacity${w.input ? ` (starved of ${w.input})` : ''}.`
          )
          .join('\n')}`
      : '';

  const supplySpotlight =
    starvedWorkshops[0] || topMines[0]
      ? `\n\n> **Caravan & Guild Signal:** ${
          topMines[0]
            ? `**${topMines[0].mine.name}** near ${linkBurg(topMines[0].burg)} leads royal mineral concessions (**${topMines[0].mine.royaltyGoldMo.toFixed(1)}g/mo** in crown royalties)`
            : 'Regional extraction steadies guild ledgers'
        }${
          starvedWorkshops[0]
            ? `, yet supply friction leaves **${starvedWorkshops[0].commodity}** in ${linkBurg(starvedWorkshops[0].burg)} running at **${starvedWorkshops[0].rate}%** output${starvedWorkshops[0].input ? ` for lack of ${starvedWorkshops[0].input}` : ''}.`
            : '.'
        }`
      : '';

  const riteGoodsLine = (world.religions || [])
    .filter((rl) => rl.beliefSystem)
    .slice(0, 5)
    .map((rl) => {
      const bs = rl.beliefSystem!;
      const fest = bs.ritual.calendarRites.find((c) => c.kind === 'FESTIVAL');
      const forb = bs.material.forbiddenGoods.slice(0, 2).join('/');
      return `${rl.name}: ${fest ? `${fest.name} (M${fest.month}${fest.targetGoodId ? `, +${fest.targetGoodId}` : ''})` : 'regular rites'}${forb ? `, forbids ${forb}` : ''}`;
    });
  const sacredGoodsNote =
    riteGoodsLine.length > 0 ? `\n\n### Ritual Calendars & Forbidden Goods\n- ${riteGoodsLine.join(' · ')}` : '';

  return makeFolio(
    4,
    'trade_guilds_mines',
    'Trade Nodes, Guild Bottlenecks & Mining Concessions',
    `${nodes.length} Trade Nodes clearing ${routes.length} corridors · Tools & Ironware ${avgToolsPct}% · ${allMines.length} mines surveyed.`,
    `${lead}${supplySpotlight}${nodeTable}${mineTable}${workshopBullets}${sacredGoodsNote}`,
    {
      epigraph: epigraphFor(ctx, 4),
      tags: ['Trade Nodes', 'Guilds', 'Mines'],
    }
  );
}

function buildFolio05Infrastructure(ctx: ChronicleContext): CompendiumChapter {
  const { world, voice } = ctx;
  const burgs = ctx.focusRealm
    ? (world.burgs || []).filter((b) => b.stateId === ctx.focusRealm!.id)
    : world.burgs || [];

  let totalBuildingLevels = 0;
  let dilapidatedCount = 0;
  const grandWorks: Array<{ burg: Burg; building: string; level: number; category: string }> = [];
  const tierCounts = new Map<string, number>();

  for (const b of burgs) {
    tierCounts.set(b.type, (tierCounts.get(b.type) || 0) + 1);
    const bp = getSettlementBlueprint(b.type);
    for (const slot of bp.slots) {
      const st = b.buildingSlots?.[slot.id];
      if (st && st.level > 0) {
        totalBuildingLevels += st.level;
        if (st.dilapidated) dilapidatedCount += 1;
        const def = slot.levels[Math.min(st.level - 1, slot.levels.length - 1)];
        if (
          def &&
          (st.level >= 2 ||
            slot.category === 'wonder' ||
            slot.category === 'economic' ||
            slot.category === 'ecclesiastical')
        ) {
          grandWorks.push({
            burg: b,
            building: `${def.name}${st.dilapidated ? ' (Dilapidated)' : ''}`,
            level: st.level,
            category: slot.category,
          });
        }
      }
    }
  }

  grandWorks.sort((a, b) => b.level - a.level || (b.burg.population || 0) - (a.burg.population || 0));

  const newFoundings = ctx.foundingAndUpgradeEvents.filter((e) =>
    /\b(founded|new settlement|border fort|frontier|chartered.*burg|new town|hamlet)\b/i.test(
      `${e.title} ${e.description}`
    )
  );
  const majorBuilds = ctx.foundingAndUpgradeEvents.filter(
    (e) =>
      !newFoundings.includes(e) &&
      /\b(bourse|cathedral|citadel|harbor|granary|palace|university|monument|upgraded|built|expansion)\b/i.test(
        `${e.title} ${e.description}`
      )
  );

  const avgDevLevel =
    burgs.length > 0
      ? burgs.reduce((s, b) => s + (b.developmentLevel || 0), 0) / burgs.length
      : 0;

  const economicWorksCount = grandWorks.filter(
    (g) => g.category === 'economic' || g.category === 'maritime' || g.category === 'wonder'
  ).length;
  const leadTex = grandWorks[0]
    ? getCulturalTexture(grandWorks[0].burg.culture, world, grandWorks[0].burg.cultureId)
    : undefined;

  const lead = voiceFraming(voice, {
    royal_chronicler: `### Civic Architecture, Wonders & Settlement Founding\nStone and timber testify to a crown's ambition long after speeches fade. Across **${burgs.length}** surveyed settlements (averaging **Level ${avgDevLevel.toFixed(1)}** municipal development), sovereigns and burghers have raised **${fmtNum(totalBuildingLevels)} cumulative civic & fortification tiers**${
      leadTex ? `—crowned by ${leadTex.masonry}` : ''
    }—including **${plural(newFoundings.length, 'new frontier settlement or fort')}** and **${plural(majorBuilds.length, 'recorded grand works project')}** during ${ctx.spanLabel}.`,
    spymaster_dossier: `### Fortifications, Dilapidation & Crown Patronage\nMasons and treasury clerks know which walls are freshly mortared and which crumble from unpaid arrears. Out of **${fmtNum(totalBuildingLevels)}** built structural tiers across ${burgs.length} hubs, **${plural(dilapidatedCount, 'structure')}** currently stand dilapidated—blind spots in watchtowers, silted quays, and cracked postern gates ripe for infiltration.`,
    guild_almanac: `### Capital Formation, Bourses & Urban Expansion\nMunicipal productivity depends on granaries, paved trade yards, port quays, and guild bourses. Across **${burgs.length}** chartered centers, development averages **${avgDevLevel.toFixed(1)}**, anchored by **${plural(economicWorksCount, 'high-tier commercial or maritime exchange')}** and **${plural(dilapidatedCount, 'under-maintained civic slot')}** needing guild investment.`,
    dm_gazetteer: `### Monuments, Frontier Forts & Cracked Foundations\nEvery grand bourse or sky-piercing cathedral casts long shadows in the alleyways beneath. Travelers encounter freshly chartered frontier strongholds alongside **${plural(dilapidatedCount, 'crumbling ward')}** where unpaid masons abandoned half-sealed crypts.`,
  });

  const worksTable =
    grandWorks.length > 0
      ? `\n\n### Premier Edifices, Citadels & Bourses\n${buildMarkdownTable(
          [
            { header: 'Settlement', align: 'left' },
            { header: 'Edifice', align: 'left' },
            { header: 'Domain', align: 'left' },
            { header: 'Tier', align: 'right' },
          ],
          grandWorks.slice(0, 12).map((g) => [
            linkBurg(g.burg),
            g.building,
            enumPhrase(g.category),
            `Lv.${g.level}`,
          ])
        )}`
      : '';

  const buildLogLines = [...newFoundings, ...majorBuilds]
    .sort((a, b) => b.year - a.year)
    .slice(0, 10)
    .map((ev) => `- **Year ${ev.year} AC — ${ev.title}**: ${cleanEventProse(ev.description, voice)}`);

  const techCounts = new Map<string, number>();
  for (const b of burgs) {
    for (const tid of b.adoptedTechIds || []) {
      techCounts.set(tid, (techCounts.get(tid) || 0) + 1);
    }
  }
  const topTechs = Array.from(techCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([tid, cnt]) => {
      const def = TECH_BY_ID[tid];
      const fm = world.techState?.firstMoverByTech?.[tid];
      const pioneerRealm = fm ? ctx.realmById.get(fm.realmId) : undefined;
      const secretNote =
        fm && fm.monopolyUntilYear > ctx.endYear && pioneerRealm
          ? ` (Guild Secret held by ${linkRealm(pioneerRealm)} until ${fm.monopolyUntilYear} AC)`
          : '';
      return `- **${def?.name || enumPhrase(tid)}** (*${def?.category || 'Guild Craft'}*): adopted across **${plural(cnt, 'settlement')}**${secretNote}.`;
    });

  const activeProjects: Array<{ burg: Burg; project: NonNullable<Burg['constructionQueue']>[number] }> = [];
  for (const b of burgs) {
    for (const p of b.constructionQueue || []) {
      const pct = Math.min(100, Math.round((((p.totalMonths || 1) - (p.monthsRemaining || 0)) / Math.max(1, p.totalMonths || 1)) * 100));
      if ((p.monthsRemaining || 0) <= 0 || pct >= 100) continue; // Module 3.5: exclude completed works
      activeProjects.push({ burg: b, project: p });
    }
  }
  activeProjects.sort((a, b) => (b.project.totalMonths || 0) - (a.project.totalMonths || 0));
  const activeWorksSection =
    activeProjects.length > 0
      ? `\n\n### Active Construction Queues & Grand Projects\n${buildMarkdownTable(
          [
            { header: 'Settlement', align: 'left' },
            { header: 'Project', align: 'left' },
            { header: 'Type', align: 'left' },
            { header: 'Progress', align: 'right' },
            { header: 'Status', align: 'left' },
          ],
          activeProjects.slice(0, 10).map(({ burg, project }) => {
            const pct = Math.min(100, Math.round(((project.totalMonths - project.monthsRemaining) / Math.max(1, project.totalMonths)) * 100));
            const kindLabel =
              project.kind === 'ship'
                ? 'Shipyard'
                : project.kind === 'rebuild'
                ? 'Rebuild'
                : project.totalMonths >= 48
                ? 'Grand Project'
                : 'Development';
            return [
              linkBurg(burg),
              project.name,
              kindLabel,
              `${pct}% (${Math.ceil(project.monthsRemaining)} mo left)`,
              project.pausedReason || 'Under Way',
            ];
          })
        )}`
      : '';

  const literacyLine = (world.religions || [])
    .filter((rl) => rl.beliefSystem)
    .slice(0, 5)
    .map(
      (rl) =>
        `${rl.name} (Mat. ${Math.round(rl.beliefSystem!.material.materialInvestment * 100)}%, Script Gate ${Math.round(
          rl.beliefSystem!.institutional.literacyGate * 100
        )}%)`
    );
  const materialNote =
    literacyLine.length > 0 ? `\n\n### Institutional Materiality & Script Access\n- ${literacyLine.join(' · ')}` : '';

  return makeFolio(
    5,
    'infrastructure_foundings',
    'Infrastructure, Grand Architecture & Guild Innovation',
    `${fmtNum(totalBuildingLevels)} built municipal tiers (avg Dev ${avgDevLevel.toFixed(1)}) · ${newFoundings.length} new foundings · ${activeProjects.length} active works · ${techCounts.size} active technologies.`,
    `${lead}${worksTable}${activeWorksSection}${
      topTechs.length > 0
        ? `\n\n### Technological Diffusion & First-Mover Guild Secrets\n${topTechs.join('\n')}`
        : ''
    }${materialNote}${
      buildLogLines.length > 0
        ? `\n\n### Recorded Foundations & Construction Annals (${ctx.spanLabel})\n${buildLogLines.join('\n')}`
        : `\n\n### Municipal Construction Standing\nExisting burgs consolidated infrastructure organically around traditional plazas, docks, and curtain walls through Year ${ctx.endYear} AC.`
    }`,
    {
      epigraph: epigraphFor(ctx, 5),
      tags: ['Infrastructure', 'Architecture', 'Foundations'],
    }
  );
}

function buildFolio06GeopoliticsAndBorders(ctx: ChronicleContext): CompendiumChapter {
  const { voice } = ctx;
  const breakaways = ctx.realms.filter((r) => r.foundedBySecession);
  const elevated = ctx.realms.filter((r) => (r.elevatedTierCount || 0) > 0);
  const tributaries = ctx.realms.filter((r) => Boolean(r.suzerainRealmId));
  const chartered = ctx.realms.filter((r) => Boolean(r.sovereigntyCharter));
  const exiled = ctx.realms.filter((r) => (r.countyIds || []).length === 0);

  const warTransfers = ctx.warRecords.filter(
    (w) =>
      Boolean(w.territoryChanged) &&
      !w.isCivilConflict &&
      (!w.attackerRealmId || !w.defenderRealmId || w.attackerRealmId !== w.defenderRealmId)
  );

  const lead = voiceFraming(voice, {
    royal_chronicler: `### Geopolitical Order, Charters & Border Transformations\nThe map of **${ctx.endYear} AC** bears the deep imprint of ${plural(warTransfers.length, 'territorial peace treaty', 'territorial peace treaties')}, **${plural(breakaways.length, 'breakaway polity', 'breakaway polities')}**, and **${plural(tributaries.length, 'sworn tributary compact')}**. **${plural(chartered.length, 'frontier realm')}** endure behind formal Sovereignty Charters backed by great-power deterrence, while **${plural(elevated.length, 'crown')}** expanded to claim higher de jure standing.`,
    spymaster_dossier: `### Shifting Borders, Breakaways & Exiled Courts\nTreaty parchment masks raw coercion. Across ${ctx.spanLabel}, **${plural(warTransfers.length, 'conquered county or duchy transfer')}** redrew tax rolls, **${plural(exiled.length, 'dispossessed court')}** operates in exile nursing revanchist claims, and **${plural(tributaries.length, 'subjugated state')}** pays monthly gold to avoid annexation.`,
    guild_almanac: `### Customs Redistricting, Vassal Tributes & Free Ports\nEvery border shift alters toll gates, coin acceptance, and caravan escorts. **${plural(warTransfers.length, 'post-war annexation')}** and **${plural(tributaries.length, 'tributary agreement')}** redirected municipal revenues, while **${plural(chartered.length, 'sovereignty charter')}** shield strategic passes, alpine bastions, and maritime free ports.`,
    dm_gazetteer: `### Contested Marches, Fallen Capitals & Refugee Courts\nBorders across ${ctx.spanLabel} are anything but settled. Exiled princes plot reclamation, newly forged breakaway dukes guard fragile boundary stones, and tributary borderers grumble under foreign tax-collectors.`,
  });

  const seenTransferKeys = new Set<string>();
  const transferLines: string[] = [];
  for (const w of warTransfers) {
    const yr = w.endYear || ctx.endYear;
    const normTerr = String(w.territoryChanged || '').toLowerCase().split(/[,;]/).map((s) => s.trim()).sort().join('|');
    const key = `${yr}::${(w.warTitle || '').toLowerCase().trim()}::${normTerr}`;
    if (seenTransferKeys.has(key)) continue;
    seenTransferKeys.add(key);
    transferLines.push(
      `- **${yr} AC — ${w.warTitle}** (*${w.status}*): ${w.territoryChanged} (${linkRealm(ctx.realmById.get(w.attackerRealmId), w.attackerRealmName)} vs. ${linkRealm(ctx.realmById.get(w.defenderRealmId), w.defenderRealmName)}).`
    );
  }
  for (const e of ctx.borderTransferEvents.filter((ev) => !ev.warRecord)) {
    const normTitle = String(e.title || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const key = `${e.year}::${normTitle}`;
    if (seenTransferKeys.has(key)) continue;
    seenTransferKeys.add(key);
    transferLines.push(`- **Year ${e.year} AC — ${e.title}**: ${cleanEventProse(e.description, voice)}`);
    if (transferLines.length >= warTransfers.length + 12) break;
  }

  const charterDataRows = chartered.slice(0, 8).map((r) => {
    const ch = r.sovereigntyCharter!;
    const guarantors = ch.guarantorRealmIds
      .map((id) => ctx.realmById.get(id)?.name)
      .filter(Boolean)
      .join(', ');
    return [linkRealm(r), ch.archetype, `+${ch.defenseBonusPct}%`, guarantors || 'Self-Sustained'];
  });

  const charterSection =
    charterDataRows.length > 0
      ? `\n\n### Sovereignty Charters & Protected Buffer Polities\n${buildMarkdownTable(
          [
            { header: 'Polity', align: 'left' },
            { header: 'Charter Archetype', align: 'left' },
            { header: 'Deterrence Bonus', align: 'right' },
            { header: 'Guarantors', align: 'left' },
          ],
          charterDataRows
        )}`
      : '';

  const tribDataRows = tributaries.slice(0, 8).map((r) => {
    const suz = r.suzerainRealmId ? ctx.realmById.get(r.suzerainRealmId) : undefined;
    const rate =
      r.tributaryRatePct && r.tributaryRatePct <= 1
        ? Math.round(r.tributaryRatePct * 100)
        : Math.round(r.tributaryRatePct || 20);
    return [
      linkRealm(r),
      linkRealm(suz),
      `${rate}%`,
      r.tributaryUntilYear ? `Through ${r.tributaryUntilYear} AC` : 'Perpetual Pact',
    ];
  });

  const tribSection =
    tribDataRows.length > 0
      ? `\n\n### Tributary & Feudal Subjugation Compacts\n${buildMarkdownTable(
          [
            { header: 'Tributary Polity', align: 'left' },
            { header: 'Suzerain Crown', align: 'left' },
            { header: 'Tribute Rate', align: 'right' },
            { header: 'Treaty Horizon', align: 'left' },
          ],
          tribDataRows
        )}`
      : '';

  return makeFolio(
    6,
    'geopolitics_borders',
    'Geopolitical Map, Sovereignty Charters & Territorial Transfers',
    `${warTransfers.length} treaty border shifts · ${tributaries.length} tributaries · ${chartered.length} Sovereignty Charters · ${breakaways.length} breakaways.`,
    `${lead}${
      transferLines.length > 0
        ? `\n\n### Chronicle of Territorial Shifts & Annexations\n${transferLines.join('\n')}`
        : '\n\n### Border Stability\nNo major inter-state county annexations reshaped continental borders within this chronicle window.'
    }${charterSection}${tribSection}${
      exiled.length > 0
        ? `\n\n### Courts in Exile\nDispossessed dynasties maintaining sovereign claims without settled counties: ${exiled.map((r) => linkRealm(r)).join(', ')}.`
        : ''
    }`,
    {
      epigraph: epigraphFor(ctx, 6),
      plates: [
        {
          type: 'continental_atlas',
          targetId: ctx.focusRealm?.id || 'world',
          caption: ctx.focusRealm
            ? `Geopolitical Survey — ${ctx.focusRealm.name} & Neighbors (${ctx.endYear} AC)`
            : `Continental Geopolitical & Trade Corridor Atlas (${ctx.endYear} AC)`,
        },
      ],
      tags: ['Geopolitics', 'Treaties', 'Tributaries', 'Borders', 'Atlas'],
    }
  );
}

function buildFolio07EpochalSynthesis(ctx: ChronicleContext): CompendiumChapter {
  const { eras, voice } = ctx;
  const intro = voiceFraming(voice, {
    royal_chronicler: `### Epoch-by-Epoch Historical Synthesis\nDividing living history into coherent epochs exposes the deeper rhythm beneath individual sieges and coronations. Across **${plural(eras.length, 'chronicled epoch')}**, crises of ambition, succession, and scarcity periodically converged to remake the balance of power.`,
    spymaster_dossier: `### Era Patterns: When Courts Break Open\nTrained analysts read history in cycles: prolonged wars bankrupt crowns, bankrupt crowns provoke trials or debasements, and succession transitions invite the sharpest daggers. Each epoch below marks a shift in the continental leverage ledger.`,
    guild_almanac: `### Macro-Historical Cycles of War & Commerce\nEvery epoch altered shipping insurance, credit rates, and urban growth. Years of frontier fighting drove up ironware and horse costs, whereas brief intervals of locked-council peace permitted capital accumulation and bourse expansion.`,
    dm_gazetteer: `### Timeline of Living Memory\nKnowing which epoch shaped an NPC's youth unlocks instant worldbuilding: veterans remember scarred border campaigns, while younger townsfolk recall famine winters or sudden royal coronations.`,
  });

  const epochTable = buildMarkdownTable(
    [
      { header: 'Epoch', align: 'left' },
      { header: 'Span', align: 'left' },
      { header: 'Wars', align: 'right' },
      { header: 'Casualties', align: 'right' },
      { header: 'Coronations', align: 'right' },
      { header: 'Primary Catalyst', align: 'left' },
    ],
    eras.map((er) => {
      // If the era cluster object zeroed out past coronations due to window slicing, recalculate from the full ledger
      const coronations =
        er.coronationsCount > 0
          ? er.coronationsCount
          : ctx.allEvents.filter(
              (ev) =>
                ev.year >= er.startYear &&
                ev.year <= er.endYear &&
                isRoyalCoronationEvent(ev, ctx.world)
            ).length;
      return [
        `${er.roman}. ${er.title.replace(/^Epoch\s+[IVXLCDM]+:\s*/i, '')}`,
        `${er.startYear}–${er.endYear} AC`,
        er.warsCount,
        fmtNum(er.totalCasualties),
        coronations,
        er.triggerReason,
      ];
    }),
    '*No historical era clusters have been recorded yet.*'
  );

  const epochSummaries = eras
    .map((er, eraIdx) => {
      const isLastEra = eraIdx === eras.length - 1;
      const inEpoch = (y: number) =>
        isLastEra ? y >= er.startYear && y <= er.endYear : y >= er.startYear && y < er.endYear;
      const liveActiveIds = new Set((ctx.world.activeWars || []).map((aw) => aw.id));
      const topWar = [...ctx.warRecords]
        .filter((w) => {
          const warEnd = w.endYear ?? (liveActiveIds.has(w.warId) ? ctx.endYear : w.startYear);
          const startedOrEndedInEpoch =
            (isLastEra ? w.startYear <= er.endYear : w.startYear < er.endYear) &&
            warEnd >= er.startYear;
          if (!startedOrEndedInEpoch) return false;
          // Prevent long-running or stale wars from hijacking every subsequent epoch digest unless active in this epoch
          if (w.startYear >= er.startYear) return true;
          if (w.endYear && w.endYear >= er.startYear && w.endYear <= er.endYear) return true;
          return (w.chapters || []).some((ch) => inEpoch(ch.year));
        })
        .sort((a, b) => (b.totalCasualties || 0) - (a.totalCasualties || 0))[0];
      const topSecession = ctx.borderTransferEvents.find(
        (e) => inEpoch(e.year) && /seced|independence|republic|elevat/i.test(`${e.title} ${e.description}`)
      );
      const topCrisis = [...ctx.cataclysmEvents, ...ctx.civilWarEvents]
        .filter((e) => inEpoch(e.year))
        .sort((a, b) => computeEventSalience(b, ctx) - computeEventSalience(a, ctx))[0];
      const topCivic = ctx.foundingAndUpgradeEvents.find((e) => inEpoch(e.year));
      const topCourt = [...ctx.coronationEvents, ...ctx.trialEvents]
        .filter((e) => inEpoch(e.year))
        .sort((a, b) => computeEventSalience(b, ctx) - computeEventSalience(a, ctx))[0];
      const topSaga = ctx.sagas.find((s) => inEpoch(s.year || 0));

      const s1 = topWar
        ? `Across **${er.startYear}–${er.endYear} AC**, arms turned around **${topWar.warTitle}** (${fmtNum(topWar.totalCasualties)} dead, *${topWar.status}*)${topSecession ? `, alongside political realignment in **${topSecession.title}**` : ''}.`
        : topSecession
        ? `Across **${er.startYear}–${er.endYear} AC**, diplomacy shifted with **${topSecession.title}** (${topSecession.year} AC)${er.totalCasualties > 0 ? ` amidst **${fmtNum(er.totalCasualties)}** recorded dead` : ''}.`
        : er.totalCasualties >= 1000
        ? `Across **${er.startYear}–${er.endYear} AC**, heavy frontier fighting, raids, and turmoil exacted **${fmtNum(er.totalCasualties)}** lives despite no single treaty ending the bloodshed.`
        : er.totalCasualties > 0
        ? `Across **${er.startYear}–${er.endYear} AC**, border skirmishes and local clashes claimed **${fmtNum(er.totalCasualties)}** lives while realms jockeyed for leverage.`
        : `Across **${er.startYear}–${er.endYear} AC**, frontier lines held largely intact between rival crowns.`;
      const s2 = topCrisis
        ? `At home, hardship crested with **${topCrisis.title}** (${topCrisis.year} AC)${topCivic ? `, even as civic investment answered with **${topCivic.title}**` : ''}.`
        : topCivic
        ? `On the domestic front, prosperity left its mark through **${topCivic.title}** (${topCivic.year} AC).`
        : er.totalCasualties >= 1000 || er.warsCount >= 2
        ? `War requisitions and displaced households strained granaries and roads across the frontiers throughout this span.`
        : `Granaries and roads endured without a major recorded disaster during this span.`;
      const s3 = topCourt
        ? `Within the courts, **${topCourt.title}** (${topCourt.year} AC) set the tone of power${topSaga ? `, echoed in balladry as *[[lore_${topSaga.id}|${topSaga.title}]]*` : ''}.`
        : topSaga
        ? `Popular memory anchored the age around the High Saga *[[lore_${topSaga.id}|${topSaga.title}]]* (${topSaga.year} AC).`
        : `${er.summary.trim().replace(/\.+$/, '')}.`;
      const extText =
        er.extinguishedHouses.length > 0
          ? ` Extinguished lines: ${er.extinguishedHouses.map((h) => linkHouse(h)).join(', ')}.`
          : '';
      const titleHasSpan = /\(\s*\d{3,4}\s*[–-]\s*\d{3,4}\s*AC\s*\)/i.test(er.title);
      return `#### [[lore_${er.id}|${er.title}]]${titleHasSpan ? '' : ` (${er.startYear}–${er.endYear} AC)`}\n${s1} ${s2} ${s3}${extText}`;
    })
    .join('\n\n');

  const deadliestEra = [...eras].sort((a, b) => b.totalCasualties - a.totalCasualties)[0];
  const deadliestHasSpan = deadliestEra ? /\(\s*\d{3,4}\s*[–-]\s*\d{3,4}\s*AC\s*\)/i.test(deadliestEra.title) : false;
  const eraPivot = deadliestEra
    ? `\n\n> **Historiographical Pivot:** **${deadliestEra.title}**${deadliestHasSpan ? '' : ` (${deadliestEra.startYear}–${deadliestEra.endYear} AC)`} stands as the hinge of recent memory, claiming **${fmtNum(deadliestEra.totalCasualties)} casualties** across **${plural(deadliestEra.warsCount, 'campaign')}** (*${deadliestEra.triggerReason}*).`
    : '';

  const seenEraMods = new Set<string>();
  const eraModRows = [
    ...(ctx.world.eraModulatorHistory || []),
    ...(ctx.world.activeEraModulator ? [ctx.world.activeEraModulator] : []),
  ].filter((m) => {
    if (!m || m.startYear > ctx.endYear) return false;
    const key = `${(m.name || '').toLowerCase().trim()}::${m.startYear}::${m.endYear}`;
    if (seenEraMods.has(key)) return false;
    seenEraMods.add(key);
    return true;
  });
  const eraModSection =
    eraModRows.length > 0
      ? `\n\n### Macro-Historical Tides & Climate/Economic Cycles\n${eraModRows
          .map((m) => `- **${m.name}** (${m.startYear}–${m.endYear} AC): ${m.description}`)
          .join('\n')}`
      : '';

  const d7Appendix = renderNarrativeIntelligenceAppendix(
    ctx.world,
    ctx.windowEvents,
    ctx.startYear,
    ctx.endYear
  );

  return makeFolio(
    7,
    'epochal_synthesis',
    'Epochal Chronology: Era-by-Era Narrative Synthesis',
    `Comparative synthesis of ${eras.length} historical epochs spanning ${ctx.genesisYear}–${ctx.endYear} AC.`,
    `${intro}${eraPivot}${eraModSection}\n\n### Continental Epoch Matrix\n${epochTable}${
      epochSummaries ? `\n\n### Epochal Digest\n${epochSummaries}` : ''
    }${d7Appendix}`,
    {
      epigraph: epigraphFor(ctx, 7),
      plates: ctx.world.history?.length
        ? [{ type: 'timeline', targetId: 'world', caption: `Clustered Epochs (${ctx.genesisYear}–${ctx.endYear} AC)` }]
        : [],
      tags: ['Epochs', 'Chronology'],
    }
  );
}

function buildRealmDossierBlock(r: Realm, ctx: ChronicleContext): string {
  const { world, voice } = ctx;
  const fin = ctx.financialByRealmId.get(r.id);
  const sov = ctx.charById.get(r.rulerId);
  const cap = ctx.burgById.get(r.capitalBurgId);
  const realmBurgs = (world.burgs || []).filter((b) => b.stateId === r.id);
  const realmPop = realmBurgs.reduce((s, b) => s + (b.population || 0), 0);
  const armyForce = (world.armies || [])
    .filter((a) => a.realmId === r.id)
    .reduce((s, a) => s + (a.regiments?.reduce((rs, rg) => rs + (rg.count || 0), 0) || 0), 0);
  const totalGarrison = realmBurgs.reduce((s, b) => s + (b.garrisonCount || 0), 0);
  const isInterstateWar = (w: WarChronicleData) =>
    w.attackerRealmId !== w.defenderRealmId &&
    !w.isCivilConflict &&
    !/commons uprising|charter secession|liberty rebellion|peasant/i.test(w.casusBelli || '');
  const warsFought = ctx.warRecords.filter(
    (w) => isInterstateWar(w) && (w.attackerRealmId === r.id || w.defenderRealmId === r.id)
  );
  const warsWon = warsFought.filter(
    (w) =>
      (w.attackerRealmId === r.id && w.status === 'Attacker Victory') ||
      (w.defenderRealmId === r.id && w.status === 'Defender Victory')
  ).length;
  const allies = (r.alliedRealmIds || [])
    .map((id) => ctx.realmById.get(id)?.name)
    .filter((n): n is string => Boolean(n));
  const enemies = (r.enemyRealmIds || [])
    .map((id) => ctx.realmById.get(id)?.name)
    .filter((n): n is string => Boolean(n));
  const councilCfg = getRealmCouncilConfiguration(r, world);

  const tex = getCulturalTexture(r.culture, world, r.cultureId);

  const policyNote = voiceFraming(voice, {
    royal_chronicler: `Ruled by ${linkCharWithTitle(sov, world)} (${r.government}, ${councilCfg.traditionLabel}), governing **${fmtNum(realmPop)} subjects** across ${plural(realmBurgs.length, 'burg')} from ${cap ? `the ${tex.hallImage} of ${linkBurg(cap)}` : 'its Court in Exile'}.`,
    spymaster_dossier: `Governed by ${linkCharWithTitle(sov, world)} (Tyranny ${Math.round(r.tyranny || 0)}, Exhaustion ${Math.round(r.warExhaustion || 0)}), leaning on ${enemies.length > 0 ? `active rivalries with ${joinOxford(enemies.slice(0, 2))}` : 'cautious border diplomacy'} behind ${tex.bannerTone}.`,
    guild_almanac: `GDP ~**${fmtNum(getRealmGDP(r.id, world) * 12)}g/yr** (${tex.guildCraft}) · Tax **${r.budget?.taxPolicy || 'Normal'}** · Crown Cash **${fmtNum(fin?.crownCash ?? r.treasury)}g** · Debt **${fmtNum(fin?.totalDebt ?? r.budget?.domesticDebtOwed)}g** (${fin ? fmtSignedGold(fin.netIncome) : '0g'}/mo).`,
    dm_gazetteer: `Centered on ${cap ? linkBurg(cap) : 'the road'} amid ${tex.masonry}, fielding **${fmtNum(armyForce + totalGarrison)}** field and garrison troops across ${plural(realmBurgs.length, 'settlement')} under ${linkCharWithTitle(sov, world)}.`,
  });

  return `### ${linkRealm(r)} (${r.culture} · ${r.religion})\n${policyNote} Fiscal standing shows **${fmtNum(fin?.totalAssets ?? r.treasury)}g** total assets, **${fmtNum(fin?.totalDebt ?? 0)}g** liabilities, **${fin ? Math.round(fin.coinPurityPct) : 100}%** coinage purity, and **${fmtNum(armyForce)}** field troops (+**${fmtNum(totalGarrison)}** municipal garrison). Recorded **${warsWon}/${warsFought.length}** wars won in window${allies.length > 0 ? `; allied to ${joinOxford(allies.slice(0, 3))}` : ''}.`;
}

function buildFolio08GreatPowers(ctx: ChronicleContext): CompendiumChapter {
  const ranked = [...ctx.financialRows]
    .sort((a, b) => b.totalAssets - a.totalAssets)
    .map((row) => row.realm);
  const selected = ctx.focusRealm
    ? [ctx.focusRealm, ...ranked.filter((r) => r.id !== ctx.focusRealm!.id)].slice(0, 6)
    : ranked.slice(0, 6);

  const hegemon = selected[0];
  const hegemonFin = hegemon ? ctx.financialByRealmId.get(hegemon.id) : undefined;
  const hegemonIntro = voiceFraming(ctx.voice, {
    royal_chronicler: `### Hegemonic Balance of Power\nContinental statecraft pivots around the treasury depth, demographic base, and military endurance of its premier crowns. Below stand the audited strategic dossiers of the **${plural(selected.length, 'leading polity', 'leading polities')}** entering Year ${ctx.endYear} AC.`,
    spymaster_dossier: `### Shadow Audit of the Great Powers\nTo outsiders, great crowns project marble permanence; inside council chambers, every hegemon juggles debt, war exhaustion, and rival spies. Here sit the raw structural vulnerabilities of the continent's **${selected.length}** foremost powers.`,
    guild_almanac: `### Sovereign Credit & Commercial Giants\nBulk caravan charters and royal bond syndicates orbit the **${selected.length}** largest treasuries listed below, led by **${hegemon ? hegemon.name : 'the foremost seat'}** (${hegemonFin ? `${fmtNum(hegemonFin.totalAssets)}g assets` : 'leading reserve'}).`,
    dm_gazetteer: `### Thrones That Cast Long Shadows\nWhether your party enters gilded capital halls or avoids royal tax-riders along border turnpikes, these **${selected.length}** dominant crowns set the political weather of Year ${ctx.endYear} AC.`,
  });

  const blocks = selected.map((r) => buildRealmDossierBlock(r, ctx)).join('\n\n');

  return makeFolio(
    8,
    'great_powers',
    'Strategic Dossiers: The Premier Powers',
    `In-depth fiscal, military, and diplomatic profiles of the ${selected.length} leading realms at Year ${ctx.endYear} AC.`,
    `${hegemonIntro}\n\n${blocks || 'No sovereign realms recorded.'}`,
    {
      epigraph: epigraphFor(ctx, 8),
      plates: selected[0]
        ? [
            { type: 'heraldry', targetId: selected[0].id, caption: `Sovereign Arms of Leading Power: ${selected[0].name}` },
            { type: 'realm_diplomacy', targetId: `realm:${selected[0].id}`, caption: `Diplomatic Web of ${selected[0].name}` },
          ]
        : [],
      tags: ['Great Powers', 'Realm Dossiers'],
    }
  );
}

function buildFolio09SecondaryPowers(ctx: ChronicleContext): CompendiumChapter {
  const ranked = [...ctx.financialRows]
    .sort((a, b) => b.totalAssets - a.totalAssets)
    .map((row) => row.realm);
  const secondary = ranked.slice(6, 16);

  const secLead = voiceFraming(ctx.voice, {
    royal_chronicler: `### Survival Among Giants\nBuffer marches, breakaway duchies, maritime free ports, and tributary earldoms navigate razor-thin margins between expanding neighbors. Below stands the audited roster of **${plural(secondary.length, 'secondary polity', 'secondary polities')}**.`,
    spymaster_dossier: `### Buffer States, Satellites & Exiled Courts\nSmaller courts survive by selling border access, harboring claimants, or hiding behind Sovereignty Charters. Every diplomatic upset begins in a frontier chancery listed here.`,
    guild_almanac: `### Regional Exchanges & Free-Port Factors\nThough dwarfed by premier treasuries, secondary marches control vital mountain toll-gates, timber reaches, and shallow-draft river harbors essential to overland trade.`,
    dm_gazetteer: `### Marcher Dukes, Free Ports & Desperate Principalities\nSecondary realms offer the richest adventure soil on the map: local rulers actually notice five armed strangers at the gate and trade charters or sanctuary freely.`,
  });

  const blocks =
    secondary.length > 0
      ? secondary.map((r) => buildRealmDossierBlock(r, ctx)).join('\n\n')
      : `### Consolidated State Roster\nAll active realms (**${ctx.realms.length}** total) are fully covered among the Premier Powers dossier in Folio VIII.`;

  return makeFolio(
    9,
    'regional_principalities',
    'Regional Principalities, Marches & Tributary States',
    `Strategic survey of ${secondary.length} secondary duchies, free ports, tributaries, and marcher realms.`,
    `${secLead}\n\n${blocks}`,
    {
      epigraph: epigraphFor(ctx, 9),
      tags: ['Buffer States', 'Principalities'],
    }
  );
}

function formatWarSection(w: WarChronicleData, ctx: ChronicleContext): string {
  const att = ctx.realmById.get(w.attackerRealmId);
  const def = ctx.realmById.get(w.defenderRealmId);
  const isDistinctRebelFaction =
    Boolean(w.isCivilConflict) ||
    w.attackerRealmId === w.defenderRealmId ||
    Boolean(att && w.attackerRealmName && w.attackerRealmName !== att.name);
  const attLabel = isDistinctRebelFaction
    ? `**${w.attackerRealmName || `${w.attackerLeaderName}'s Rebels`}**`
    : linkRealm(att, w.attackerRealmName);
  const span = w.endYear ? `${w.startYear}–${w.endYear} AC` : `${w.startYear}–Ongoing`;
  const seenChapterKeys = new Set<string>();
  const dedupedChapters = (w.chapters || [])
    .filter((c) => {
      if (c.year && c.year > ctx.endYear) return false;
      const key = `${c.year}::${String(c.title || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()}`;
      if (seenChapterKeys.has(key)) return false;
      seenChapterKeys.add(key);
      return true;
    })
    .sort((a, b) => {
      if (a.year !== b.year) return a.year - b.year;
      const aTreaty = /treaty of peace/i.test(a.title || '') ? 1 : 0;
      const bTreaty = /treaty of peace/i.test(b.title || '') ? 1 : 0;
      return aTreaty - bTreaty;
    });
  const chapterBullets = dedupedChapters
    .slice(0, 14)
    .map((c) => {
      const firstPara = String(c.summary || '').split(/\r?\n/)[0] || '';
      const isBattleOrSiegeChapter =
        /^(?:Battle of|Siege|Storming|Assault|Clash|Relief|Naval|Fall of|Capture of)/i.test(c.title) ||
        /\bAt the center shock\b/i.test(c.summary || '');
      let concise = cleanEventProse(firstPara, ctx.voice).replace(/\s+/g, ' ').trim();
      if (isBattleOrSiegeChapter) {
        const tacticalBoundary = concise.search(/\s+(?:Under\s+[a-z]+\s+with|At the center shock)\b/i);
        if (tacticalBoundary > 30) {
          concise = concise.slice(0, tacticalBoundary).trim();
        }
        const sentences = concise.match(/[^.!?]+[.!?]+/g);
        if (sentences && sentences.length > 2) {
          concise = sentences.slice(0, 2).join(' ').trim();
        }
      }
      return `- **${c.year} AC · ${c.title}**: ${concise}`;
    })
    .join('\n');
  const treatyLine = w.treatySummary
    ? `\n*Peace Terms:* ${cleanEventProse(w.treatySummary, ctx.voice)}`
    : '';
  const territoryLine = w.territoryChanged ? ` **Territorial Shift:** ${w.territoryChanged}.` : '';
  return `### ${w.warTitle} (${span})\n**Belligerents:** ${attLabel} (*${w.attackerLeaderName}*) vs. ${linkRealm(def, w.defenderRealmName)} (*${w.defenderLeaderName}*) · **Casus Belli:** ${w.casusBelli} · **Outcome:** **${w.status}** (${plural(w.battlesFought, 'battle')}, **${fmtNum(w.totalCasualties)}** casualties).${territoryLine}${treatyLine}${
    chapterBullets ? `\n${chapterBullets}` : ''
  }`;
}

function rankWarSalience(w: WarChronicleData): number {
  const cas = Math.max(0, w.totalCasualties || 0);
  const battles = Math.max(0, w.battlesFought || 0);
  const borderShift = w.territoryChanged && !/status quo|no territory/i.test(w.territoryChanged) ? 1200 : 0;
  const interstate = w.isCivilConflict ? 0 : 600;
  const archivedDetail = w.battleLog && w.battleLog.length > 0 ? 400 : 0;
  return cas + battles * 350 + borderShift + interstate + archivedDetail;
}

function buildFolio10WarsPart1(ctx: ChronicleContext): CompendiumChapter {
  const wars = ctx.warRecords;
  const rankedWars = [...wars].sort(
    (a, b) => rankWarSalience(b) - rankWarSalience(a) || a.startYear - b.startYear
  );
  const tableWars = rankedWars
    .slice(0, 32)
    .sort((a, b) => a.startYear - b.startYear || rankWarSalience(b) - rankWarSalience(a));
  const splitIdx = Math.ceil(wars.length / 2);
  const firstHalf = wars.slice(0, Math.max(splitIdx, Math.min(wars.length, 6)));

  const warTable =
    wars.length > 0
      ? `\n\n### Master Register of Formal Wars (${ctx.spanLabel}${
          wars.length > tableWars.length ? ` · Top ${tableWars.length} of ${wars.length} wars` : ''
        })\n${buildMarkdownTable(
          [
            { header: 'Conflict', align: 'left' },
            { header: 'Span', align: 'left' },
            { header: 'Aggressor vs. Defender', align: 'left' },
            { header: 'Battles', align: 'right' },
            { header: 'Casualties', align: 'right' },
            { header: 'Verdict', align: 'left' },
          ],
          tableWars.map((w) => [
            w.warTitle,
            `${w.startYear}–${w.endYear ?? 'Active'}`,
            `${w.attackerRealmName} vs. ${w.defenderRealmName}`,
            w.battlesFought,
            fmtNum(w.totalCasualties),
            w.status,
          ])
        )}`
      : '';

  const narrative =
    firstHalf.length > 0
      ? firstHalf.map((w) => formatWarSection(w, ctx)).join('\n\n')
      : '### Diplomatic Equilibrium\nNo formal inter-state declarations of war have erupted during the opening window of this chronicle.';

  const bloodiestWar = [...wars].sort((a, b) => (b.totalCasualties || 0) - (a.totalCasualties || 0))[0];
  const warIntro = voiceFraming(ctx.voice, {
    royal_chronicler: `### The Crucible of Arms\nAcross **${ctx.spanLabel}**, **${plural(wars.length, 'formal campaign')}** tested treaties, depleted treasuries, and shifted feudal allegiances, accounting for **${plural(ctx.totalBattlesCount, 'recorded clash and siege', 'recorded clashes and sieges')}** and **${fmtNum(ctx.totalWarCasualties)} total fallen**.`,
    spymaster_dossier: `### War Chests, Pretexts & Bloodshed\nBehind lofty claims of ancient title sit cold calculations of succession weakness and treasury fatigue. Across **${plural(wars.length, 'declared conflict')}**, **${fmtNum(ctx.totalWarCasualties)}** soldiers and burghers paid the butcher's bill for border ambitions.`,
    guild_almanac: `### Wartime Disruption & Contraction\nEvery formal declaration of war spikes iron prices, disrupts toll clearances, and drains municipal treasuries. Over **${ctx.spanLabel}**, **${plural(wars.length, 'conflict')}** shook overland roads across **${plural(ctx.totalBattlesCount, 'siege and field clash', 'sieges and field clashes')}**.`,
    dm_gazetteer: `### Banners Raised & Scarred Marches\nBroken siege towers, unpaid pike companies, and disputed peace treaties linger along every road crossed during these **${plural(wars.length, 'documented war')}**.`,
  });
  const warSpotlight = bloodiestWar
    ? `\n\n> **Costliest Struggle:** **${bloodiestWar.warTitle}** (${bloodiestWar.startYear}–${bloodiestWar.endYear ?? 'Active'} AC, *${bloodiestWar.casusBelli}*) claimed **${fmtNum(bloodiestWar.totalCasualties)} dead** across **${plural(bloodiestWar.battlesFought, 'battle')}**, concluding in **${bloodiestWar.status}**.`
    : '';

  return makeFolio(
    10,
    'wars_campaigns_i',
    'Major Wars & Military Campaigns (Part I)',
    `Opening register and campaign narratives across ${wars.length} recorded wars (${fmtNum(ctx.totalWarCasualties)} cumulative casualties).`,
    `${warIntro}${warSpotlight}${warTable}\n\n${narrative}`,
    {
      epigraph: epigraphFor(ctx, 10),
      plates: firstHalf[0]
        ? [{ type: 'battle_diagram', targetId: `war:${firstHalf[0].warId}`, caption: `Campaign Plate — ${firstHalf[0].warTitle}` }]
        : [],
      tags: ['Wars', 'Campaigns'],
    }
  );
}

function buildFolio11WarsPart2AndActive(ctx: ChronicleContext): CompendiumChapter {
  const { world } = ctx;
  const wars = ctx.warRecords;
  const splitIdx = Math.ceil(wars.length / 2);
  const firstHalfIds = new Set(wars.slice(0, Math.max(splitIdx, Math.min(wars.length, 6))).map((w) => w.warId));
  const secondHalf = wars.filter((w) => !firstHalfIds.has(w.warId));

  const activeWars = (world.activeWars || []).filter(
    (w) =>
      !ctx.focusRealm ||
      w.attackerRealmId === ctx.focusRealm.id ||
      w.defenderRealmId === ctx.focusRealm.id
  );
  const activeSieges = world.activeSieges || [];
  const coalitions = world.coalitions || [];

  const selectedSecondHalf = [...secondHalf]
    .sort((a, b) => rankWarSalience(b) - rankWarSalience(a) || a.startYear - b.startYear)
    .slice(0, 24)
    .sort((a, b) => a.startYear - b.startYear);
  const secondHalfTruncatedNote =
    secondHalf.length > selectedSecondHalf.length
      ? `\n\n*Showing ${selectedSecondHalf.length} of ${secondHalf.length} campaigns in this register (summarized in Master Register, Folio X).*`
      : '';
  const secondHalfText =
    selectedSecondHalf.length > 0
      ? `\n\n${selectedSecondHalf.map((w) => formatWarSection(w, ctx)).join('\n\n')}${secondHalfTruncatedNote}`
      : '';

  const activeWarsSection =
    activeWars.length > 0
      ? `\n\n### Active Wars Burning at Year ${ctx.endYear} AC\n${activeWars
          .map((w) => {
            const att = ctx.realmById.get(w.attackerRealmId);
            const def = ctx.realmById.get(w.defenderRealmId);
            const targetBurg =
              w.targetHoldingIds?.[0] ? ctx.burgById.get(w.targetHoldingIds[0]) : undefined;
            const warTitle =
              targetBurg
                ? `War for ${targetBurg.name}`
                : `${att?.name || 'Aggressor'}–${def?.name || 'Defender'} ${w.casusBelli}`;
            const approxStartYear = Math.max(
              1,
              ctx.endYear - Math.floor((w.monthsActive || 0) / 12)
            );
            const siegePct = Math.round(w.warScore || 0);
            const latestBattle = w.battleLog?.[0];
            const latestLine = latestBattle
              ? ` Latest engagement at **${latestBattle.holdingName}** (${latestBattle.year} AC): ${latestBattle.attackerCommanderName} (*${latestBattle.attackerTactic}*) vs. ${latestBattle.defenderCommanderName} (*${latestBattle.defenderTactic}*)${latestBattle.turningPoint ? ` — ${cleanEventProse(latestBattle.turningPoint, ctx.voice)}` : ''}`
              : '';
            const isCivilRebellion =
              w.attackerRealmId === w.defenderRealmId ||
              (att?.name && def?.name && att.name === def.name) ||
              /uprising|revolt|rebellion|commons|peasant/i.test(`${w.casusBelli || ''} ${warTitle}`);
            const sidesLabel = isCivilRebellion
              ? `${w.casusBelli || 'Rebel Levy'} vs. ${linkRealm(def)}`
              : `${linkRealm(att)} vs. ${linkRealm(def)}`;
            return `- **${warTitle}** (Began ~${approxStartYear} AC, ${plural(w.monthsActive || 0, 'month')} active): ${sidesLabel} — *${w.casusBelli}*, Warscore **${siegePct > 0 ? `+${siegePct}` : siegePct}%**, ${plural(w.battlesFought || 0, 'battle')}.${latestLine}`;
          })
          .join('\n')}`
      : `\n\n### Active Campaigns at Year ${ctx.endYear} AC\nNo declared international wars remain active at the close of Year ${ctx.endYear} AC, leaving exhausted hosts in frontier winter quarters.`;

  const siegeLines =
    activeSieges.length > 0
      ? `\n\n### Active Sieges in Progress\n${activeSieges
          .slice(0, 8)
          .map((s) => {
            const b = ctx.burgById.get(s.holdingId);
            const cmd = ctx.charById.get(s.attackerCommanderId);
            const attRealm = cmd?.realmId ? ctx.realmById.get(cmd.realmId) : undefined;
            const besiegerArmy = (world.armies || []).find((a) => a.id === s.besiegerArmyId);
            const besiegerCount =
              besiegerArmy?.regiments?.reduce((acc, r) => acc + (r.count || 0), 0) || 0;
            return `- **Siege of ${b ? linkBurg(b) : s.holdingName}**${attRealm ? ` by ${linkRealm(attRealm)}` : ''}${cmd ? ` under ${linkChar(cmd)}` : ''}: Wall Integrity **${Math.round(s.wallIntegrity)}%**, Garrison **${fmtNum(s.garrisonCount)}**${besiegerCount > 0 ? ` vs. Besiegers **${fmtNum(besiegerCount)}**` : ''}, Provisions **${Math.round(s.provisionsMonths)}m**.`;
          })
          .join('\n')}`
      : '';

  const coalitionLines =
    coalitions.length > 0
      ? `\n\n### Defensive Coalitions & Containment Blocs\n${coalitions
          .map((co) => {
            const tgt = ctx.realmById.get(co.targetRealmId);
            const mems = co.memberRealmIds
              .map((id) => ctx.realmById.get(id)?.name)
              .filter(Boolean)
              .join(', ');
            return `- **Coalition Against ${linkRealm(tgt)}** (Formed ${co.formedYear} AC): Bound by ${mems || 'regional signatories'}.`;
          })
          .join('\n')}`
      : '';

  const lateLead = voiceFraming(ctx.voice, {
    royal_chronicler: `### Contested Frontiers & Unfinished Wars\nWhile earlier campaigns carved out present borders, late-era hostilities, **${plural(activeSieges.length, 'active siege')}**, and **${plural(coalitions.length, 'defensive coalition')}** define the strategic horizon entering **Year ${ctx.endYear + 1} AC**.`,
    spymaster_dossier: `### Live Fronts, Encircling Leagues & Siege Attrition\nActive sieges drain loyalty faster than peace treaties ever can. Intelligence officers watch **${plural(activeWars.length, 'ongoing campaign')}** and **${plural(coalitions.length, 'anti-hegemonic bloc')}** for signs of defection inside besieged walls.`,
    guild_almanac: `### Blockaded Corridors & War Risk\nWith **${plural(activeWars.length, 'active war')}** and **${plural(activeSieges.length, 'investment')}** still underway at Year ${ctx.endYear} AC, prudent factors hedge routes away from contested river crossings.`,
    dm_gazetteer: `### Active Sieges & Marching Banners\nIf your campaign starts tomorrow morning, ${
      activeWars.length > 0
        ? `**${plural(activeWars.length, 'live front')}** and **${plural(activeSieges.length, 'encircled fortress')}** offer immediate blockade-running, parley escorts, and siege relief quests`
        : 'disbanded mercenary lances crowding crossroads taverns seek fresh employment before truces crack'
    }.`,
  });

  return makeFolio(
    11,
    'wars_campaigns_ii',
    'Later Campaigns, Active Wars & Defensive Coalitions',
    `${plural(secondHalf.length, 'later concluded war')} · ${plural(activeWars.length, 'ongoing war')} · ${plural(activeSieges.length, 'active siege')} · ${plural(coalitions.length, 'coalition')}.`,
    `${lateLead}${secondHalfText}${activeWarsSection}${siegeLines}${coalitionLines}`,
    {
      epigraph: epigraphFor(ctx, 11),
      tags: ['Active Wars', 'Coalitions', 'Sieges'],
    }
  );
}

function buildFolio12BattlesAndSieges(ctx: ChronicleContext): CompendiumChapter {
  const { world, voice } = ctx;
  const seenRankedBattleKeys = new Set<string>();
  const rankedBattles = [...ctx.battleEvents]
    .map((ev) => ({ ev, casualties: extractCasualties(ev) }))
    .sort((a, b) => b.casualties - a.casualties || b.ev.year - a.ev.year)
    .filter(({ ev }) => {
      const key = `${ev.year}::${(ev.title || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()}`;
      if (seenRankedBattleKeys.has(key)) return false;
      seenRankedBattleKeys.add(key);
      return true;
    });

  const warDeaths = (world.characters || [])
    .filter(
      (c) =>
        c.isAlive === false &&
        c.deathCategory === 'War & Violence' &&
        (c.deathYear ?? ctx.endYear) >= ctx.startYear &&
        (c.deathYear ?? ctx.endYear) <= ctx.endYear &&
        (!ctx.focusRealm || c.realmId === ctx.focusRealm.id)
    )
    .sort((a, b) => (b.prestige || 0) - (a.prestige || 0));

  const topCommanders = (world.characters || [])
    .filter(
      (c) =>
        ((c.battlesWon || 0) > 0 || (c.siegesWon || 0) > 0) &&
        (!ctx.focusRealm || c.realmId === ctx.focusRealm.id)
    )
    .sort((a, b) => (b.battlesWon || 0) + (b.siegesWon || 0) * 2 - ((a.battlesWon || 0) + (a.siegesWon || 0) * 2))
    .slice(0, 8);

  const battleTable =
    rankedBattles.length > 0
      ? `\n\n### Bloodiest Pitched Battles & Sieges\n${buildMarkdownTable(
          [
            { header: 'Year', align: 'left' },
            { header: 'Engagement / Siege', align: 'left' },
            { header: 'Realm Theater', align: 'left' },
            { header: 'Recorded Losses', align: 'right' },
          ],
          rankedBattles.slice(0, 12).map(({ ev, casualties }) => {
            const meta = ev.meta as Record<string, unknown> | undefined;
            const theaterBurg = typeof meta?.burgId === 'string' ? ctx.burgById.get(meta.burgId) : undefined;
            const theaterRealmId =
              (typeof meta?.defenderRealmId === 'string' && meta.defenderRealmId) ||
              (typeof meta?.provinceOwnerRealmId === 'string' && meta.provinceOwnerRealmId) ||
              theaterBurg?.stateId ||
              ev.realmId;
            const r = theaterRealmId ? ctx.realmById.get(theaterRealmId) : undefined;
            return [
              `${ev.year} AC`,
              ev.title,
              r ? linkRealm(r) : 'Frontier',
              casualties > 0 ? fmtNum(casualties) : '—',
            ];
          })
        )}`
      : `\n\n### Battlefield Record\nNo pitched field battles or fortified assaults were logged within ${ctx.spanLabel}.`;

  const usedBattleCallbackActors = new Set<string>();
  const selectedBattleChronicles = selectChronicleEvents(ctx.battleEvents, 16, ctx);
  const battleChronicles = selectedBattleChronicles
    .map((ev) => {
      const cleaned = cleanEventProse(ev.description, voice).replace(/\n+/g, ' ');
      const isSiegeOrIntercept = /\b(siege laid|transports? intercepted|blockade)\b/i.test(`${ev.title} ${cleaned}`);
      const cb = isSiegeOrIntercept
        ? ''
        : formatActorCallbackClause(
            ev.primaryActorId ? ctx.actorArcs.get(ev.primaryActorId) : undefined,
            'battle',
            usedBattleCallbackActors
          );
      return `- **Year ${ev.year} AC — ${ev.title}**: ${cleaned}${cb}`;
    })
    .join('\n');

  const rawDispatches: Array<{
    rec: NonNullable<NonNullable<WorldState['activeWars']>[number]['battleLog']>[number];
    score: number;
  }> = [];
  const seenBattleIds = new Set<string>();
  const collectBattleRecords = (
    battleLog: NonNullable<NonNullable<WorldState['activeWars']>[number]['battleLog']> | undefined
  ) => {
    for (const rec of battleLog || []) {
      if (rec.year < ctx.startYear || rec.year > ctx.endYear) continue;
      if (seenBattleIds.has(rec.id)) continue;
      seenBattleIds.add(rec.id);
      const totalCas = Math.abs(rec.attackerCasualties || 0) + Math.abs(rec.defenderCasualties || 0);
      const score =
        totalCas +
        (rec.roundReport?.duelReport ? 1200 : 0) +
        (totalCas >= 1500 ? 800 : 0) +
        (/capital|citadel|keep/i.test(rec.holdingName || '') ? 600 : 0);
      rawDispatches.push({ rec, score });
    }
  };
  for (const aw of world.activeWars || []) {
    if (ctx.focusRealm && aw.attackerRealmId !== ctx.focusRealm.id && aw.defenderRealmId !== ctx.focusRealm.id) {
      continue;
    }
    collectBattleRecords(aw.battleLog);
  }
  for (const wr of ctx.warRecords || []) {
    if (ctx.focusRealm && wr.attackerRealmId !== ctx.focusRealm.id && wr.defenderRealmId !== ctx.focusRealm.id) {
      continue;
    }
    collectBattleRecords(wr.battleLog);
  }
  rawDispatches.sort((a, b) => b.score - a.score || a.rec.year - b.rec.year);
  const landmarkIds = new Set(rawDispatches.slice(0, 6).map((d) => d.rec.id));
  const selectedDispatches = rawDispatches.slice(0, 12).sort((a, b) => a.rec.year - b.rec.year);
  const seenDoctrines = new Set<string>();
  let fullNavalShown = false;

  const compressDoctrineMentions = (prose: string, atkTactic: string, defTactic: string): string => {
    let out = prose;
    for (const tactic of [atkTactic, defTactic]) {
      if (!tactic) continue;
      const short = compactDoctrinePhrase(tactic);
      if (seenDoctrines.has(tactic)) {
        const escaped = tactic.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        out = out.replace(new RegExp(`(${escaped}\\s*—\\s*)[^.—]+(?=\\s*(?:—|while|\\.))`, 'gi'), `$1${short}`);
      } else {
        seenDoctrines.add(tactic);
      }
    }
    return out;
  };

  const tacticalDispatches: string[] = [];
  for (const { rec } of selectedDispatches) {
    const nr = rec.navalReport;
    const rr = rec.roundReport;
    const isLandmark = landmarkIds.has(rec.id);
    const atkCas = fmtNum(Math.abs(rec.attackerCasualties || 0));
    const defCas = fmtNum(Math.abs(rec.defenderCasualties || 0));
    if (nr) {
      const winnerLabel = rec.attackerWon ? rec.attackerCommanderName : rec.defenderCommanderName;
      const fireshipNote =
        nr.fireshipImpact && !(nr.boardingActionSummary || '').includes(nr.fireshipImpact)
          ? ` ${cleanEventProse(nr.fireshipImpact, voice)}`
          : '';
      const cleanDecisive = cleanEventProse(nr.decisiveTurnSummary, voice);
      const extraFlagship =
        nr.flagshipEvent && !cleanDecisive.toLowerCase().includes(cleanEventProse(nr.flagshipEvent, voice).toLowerCase().slice(0, 32))
          ? ` ${cleanEventProse(nr.flagshipEvent, voice)}`
          : '';
      const seaBody = fullNavalShown
        ? `${cleanDecisive}${extraFlagship}`
        : `${cleanEventProse(nr.openingVolleySummary, voice)} ${cleanEventProse(nr.boardingActionSummary, voice)} ${cleanDecisive}${fireshipNote}${extraFlagship}`;
      fullNavalShown = true;
      tacticalDispatches.push(
        `- **${rec.year} AC · Naval Engagement at ${rec.holdingName}** (*${nr.weatherCondition || rec.weatherCondition || 'Open Sea'}*): **${rec.attackerCommanderName}** (${nr.attackerComposition}) engaged **${rec.defenderCommanderName}** (${nr.defenderComposition}). **${winnerLabel}** held the line. ${seaBody} *(Ships lost: ${nr.shipsLostAttacker} atk, ${nr.shipsLostDefender} def · Drowned/lost: ${atkCas} atk, ${defCas} def)*`
      );
      continue;
    }
    if (!isLandmark) {
      const winnerLabel = rec.attackerWon ? rec.attackerCommanderName : rec.defenderCommanderName;
      const shortTp = rr?.turningPointSummary ? ` ${cleanEventProse(rr.turningPointSummary, voice)}` : '';
      tacticalDispatches.push(
        `- **${rec.year} AC · ${rec.holdingName}** (*${rec.terrain}*): **${rec.attackerCommanderName}** (${compactDoctrinePhrase(rec.attackerTactic)}) met **${rec.defenderCommanderName}** (${compactDoctrinePhrase(rec.defenderTactic)}). **${winnerLabel}** carried the field.${shortTp} *(Losses: ${atkCas} atk, ${defCas} def)*`
      );
      continue;
    }
    const p1Text = rr?.phase1Narrative
      ? compressDoctrineMentions(cleanEventProse(rr.phase1Narrative, voice), rec.attackerTactic, rec.defenderTactic)
      : '';
    const p2Text = rr?.phase2Narrative
      ? compressDoctrineMentions(cleanEventProse(rr.phase2Narrative, voice), rec.attackerTactic, rec.defenderTactic)
      : '';
    const rawTurningPoint = rr?.turningPointSummary || rec.turningPoint || '';
    const turningPointText = rawTurningPoint ? cleanEventProse(rawTurningPoint, voice) : '';
    const isDuplicateTurningPoint =
      Boolean(turningPointText) &&
      p2Text.toLowerCase().includes(turningPointText.toLowerCase());
    const p3Text = rr?.phase3Narrative
      ? compressDoctrineMentions(cleanEventProse(rr.phase3Narrative, voice), rec.attackerTactic, rec.defenderTactic)
      : '';
    const uniqueDeeds = (rr?.heroicDeeds || []).filter((deed) => {
      const dKey = deed.toLowerCase().slice(0, 28);
      return (
        (!turningPointText || !turningPointText.toLowerCase().includes(dKey)) &&
        (!p1Text || !p1Text.toLowerCase().includes(dKey)) &&
        (!p2Text || !p2Text.toLowerCase().includes(dKey)) &&
        (!p3Text || !p3Text.toLowerCase().includes(dKey))
      );
    });
    const bodyParts = [
      `**${rec.year} AC · Landmark Clash at ${rec.holdingName}** (*${rec.terrain}*, ${rec.weatherCondition || 'Clear Skies'}): **${rec.attackerCommanderName}** (*${rec.attackerTactic}*) engaged **${rec.defenderCommanderName}** (*${rec.defenderTactic}*).`,
      p1Text,
      p2Text,
      turningPointText && !isDuplicateTurningPoint ? `**Turning Point:** ${turningPointText}` : '',
      p3Text,
      uniqueDeeds.length ? `**Deeds & Crisis:** ${uniqueDeeds.join('; ')}.` : '',
      `*(Losses: ${atkCas} attackers, ${defCas} defenders)*`,
    ]
      .filter(Boolean)
      .join(' ');
    tacticalDispatches.push(`- ${bodyParts}`);
  }

  const fallenSection =
    warDeaths.length > 0
      ? `\n\n### Nobles & Monarchs Slain in Arms\n${warDeaths
          .slice(0, 8)
          .map(
            (c) =>
              `- ${linkChar(c)} (${formatCharRoleLabel(c, world)}, ${linkRealm(ctx.realmById.get(c.realmId))}, †${c.deathYear ?? '?'} AC): ${c.causeOfDeath || 'Killed in action'}.`
          )
          .join('\n')}`
      : '';

  const commandersSection =
    topCommanders.length > 0
      ? `\n\n### Veteran Field Marshals & Siege Masters\n${topCommanders
          .map(
            (c) =>
              `- ${linkChar(c)} (${linkRealm(ctx.realmById.get(c.realmId))}): **${plural(c.battlesWon || 0, 'battle won', 'battles won')}**, **${plural(c.siegesWon || 0, 'siege won', 'sieges won')}**${c.commanderTraits?.length ? ` · *${c.commanderTraits.slice(0, 2).join(', ')}*` : ''}.`
          )
          .join('\n')}`
      : '';

  const battleIntro = voiceFraming(voice, {
    royal_chronicler: `### Field Engagements & Siege Storms\nWars turn where pike squares hold under arrow-storm and trebuchets hammer curtain walls. Across **${ctx.spanLabel}**, chronicles preserve **${plural(ctx.battleEvents.length, 'named battle and siege dispatch')}** alongside **${plural(warDeaths.length, 'noble or royal fatality', 'noble or royal fatalities')}** sustained beneath raised banners.`,
    spymaster_dossier: `### Butcher's Bill & Broken Dynasts\nDead generals rewrite succession lines faster than chancery ink. Across **${plural(ctx.battleEvents.length, 'logged clash')}**, **${plural(warDeaths.length, 'titled leader')}** fell in battle—leaving bereaved heirs, disputed fiefs, and shaken command councils.`,
    guild_almanac: `### Siege Scars & Veteran Companies\nEvery stormed gate and ravaged suburb leaves wrecked mills, looted warehouses, and widows' arrears. Chronicles record **${plural(ctx.battleEvents.length, 'siege and field battle', 'sieges and field battles')}** shaping provincial recovery.`,
    dm_gazetteer: `### Fields of Iron & Bloodstained Breaches\nWalk any ridge cited below and rusted arrowheads still turn up beneath the plow. **${topCommanders[0] ? `${formatCharacterDisplayName(topCommanders[0])} commands tavern awe` : 'Hardened marshals trade scars'}** while ghosts of **${warDeaths[0] ? formatCharacterDisplayName(warDeaths[0]) : 'fallen captains'}** haunt scarred bastions.`,
  });

  const battleSpotlight =
    rankedBattles[0] || warDeaths[0]
      ? `\n\n> **Steel & Cost:** ${
          rankedBattles[0]
            ? `**${rankedBattles[0].ev.title}** (${rankedBattles[0].ev.year} AC) stands as the deadliest logged engagement (**${rankedBattles[0].casualties > 0 ? `${fmtNum(rankedBattles[0].casualties)} casualties` : 'heavy contested losses'}**)`
            : 'Frontier garrisons endured grinding attrition'
        }${
          warDeaths[0]
            ? `, while the fall of ${linkChar(warDeaths[0])} (${warDeaths[0].deathYear ?? '?'} AC) left an unmistakable scar upon ${linkRealm(ctx.realmById.get(warDeaths[0].realmId))}.`
            : '.'
        }`
      : '';

  const mercCompanies = (world.mercenaryCompanies || []).filter(
    (mc) => !ctx.focusRealm || mc.contractedRealmId === ctx.focusRealm.id || ctx.burgById.get(mc.homeBurgId)?.stateId === ctx.focusRealm.id
  );
  const mercSection =
    mercCompanies.length > 0
      ? `\n\n### Chartered Free Companies & Sellsword Banners\n${buildMarkdownTable(
          [
            { header: 'Company', align: 'left' },
            { header: 'Arm & Specialty', align: 'left' },
            { header: 'Captain', align: 'left' },
            { header: 'Home Base', align: 'left' },
            { header: 'Strength', align: 'right' },
            { header: 'Retainer', align: 'right' },
            { header: 'Status', align: 'left' },
          ],
          mercCompanies.map((mc) => {
            const employer = mc.contractedRealmId ? ctx.realmById.get(mc.contractedRealmId) : undefined;
            const baseBurg = ctx.burgById.get(mc.homeBurgId);
            const armLabel =
              mc.regimentType === 'CulturalSpecial' ? 'Household Guard' : mc.regimentType;
            const status = mc.isMutinous
              ? 'Mutinous'
              : mc.contractedRealmId
              ? employer
                ? `Hired by ${linkRealm(employer)}`
                : 'Under Contract'
              : (mc.strength || 0) < 25
              ? 'Rebuilding'
              : 'Free Lance';
            return [
              mc.name,
              mc.specialtyTag ? `${armLabel} (${mc.specialtyTag})` : armLabel,
              mc.captainName,
              baseBurg ? linkBurg(baseBurg) : 'Frontier',
              `${fmtNum(mc.strength)}/${fmtNum(mc.maxStrength)}`,
              `${mc.upkeepPerMonth}g/mo`,
              status,
            ];
          })
        )}`
      : '';

  const activeFleets = (world.fleets || [])
    .filter((f) => countTotalShips(f.ships) > 0 && (!ctx.focusRealm || f.realmId === ctx.focusRealm.id))
    .sort((a, b) => countTotalShips(b.ships) - countTotalShips(a.ships));
  const fleetSection =
    activeFleets.length > 0
      ? `\n\n### Admiralty & Standing Fleets\n${buildMarkdownTable(
          [
            { header: 'Fleet', align: 'left' },
            { header: 'Realm', align: 'left' },
            { header: 'Admiral', align: 'left' },
            { header: 'Vessels', align: 'left' },
            { header: 'Status', align: 'left' },
          ],
          activeFleets.slice(0, 10).map((f) => {
            const r = ctx.realmById.get(f.realmId);
            const adm = f.commanderId ? ctx.charById.get(f.commanderId) : undefined;
            return [
              f.name,
              r ? linkRealm(r) : 'Independent',
              adm ? linkChar(adm) : f.commanderName || 'Senior Captain',
              formatFleetComposition(f.ships),
              enumPhrase(f.status),
            ];
          })
        )}`
      : '';

  // Merge Tactical Doctrines & Field/Siege Dispatches into one deduplicated chronological section (Module 4.2)
  const normalizeBattlePlace = (raw: string): string =>
    raw
      .toLowerCase()
      .replace(
        /\b(castle|city|keep|fort|citadel|battle of|siege of|storming of|assault on|fall of|relief of|clash at|field battle near|relief battle & garrison sally at|heroic last stand near|occupied|sacked & ravaged|pillaged|defense of|defence of|attacker victory|defender repulse)\b/g,
        ''
      )
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();

  const seenBattleKeys = new Set(
    selectedDispatches.map((d) => `${d.rec.year}::${normalizeBattlePlace(d.rec.holdingName || '')}`)
  );
  const seenDispatchTitles = new Set<string>();
  const extraDispatches = selectedBattleChronicles
    .filter((ev) => {
      const place = normalizeBattlePlace(ev.title || '');
      const titleKey = `${ev.year}::${String(ev.title || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()}`;
      if (seenDispatchTitles.has(titleKey)) return false;
      for (const key of seenBattleKeys) {
        const [yrStr, hNorm] = key.split('::');
        if (String(ev.year) === yrStr && hNorm && place && (place.includes(hNorm) || hNorm.includes(place))) {
          return false;
        }
      }
      seenDispatchTitles.add(titleKey);
      if (place) seenBattleKeys.add(`${ev.year}::${place}`);
      return true;
    })
    .map((ev) => {
      const cleaned = cleanEventProse(ev.description, voice).replace(/\n+/g, ' ');
      const isSiegeOrIntercept = /\b(siege laid|transports? intercepted|blockade)\b/i.test(`${ev.title} ${cleaned}`);
      const cb = isSiegeOrIntercept
        ? ''
        : formatActorCallbackClause(
            ev.primaryActorId ? ctx.actorArcs.get(ev.primaryActorId) : undefined,
            'battle',
            usedBattleCallbackActors
          );
      return `- **${ev.year} AC · ${ev.title}**: ${cleaned}${cb}`;
    });
  const seenFinalLineKeys = new Set<string>();
  const mergedDispatchLines = [...tacticalDispatches, ...extraDispatches]
    .filter((line) => {
      const sig = line.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 96);
      if (seenFinalLineKeys.has(sig)) return false;
      seenFinalLineKeys.add(sig);
      return true;
    })
    .sort((a, b) => {
      const ya = Number((a.match(/\*\*(\d+)\s+AC/) || [])[1] || 0);
      const yb = Number((b.match(/\*\*(\d+)\s+AC/) || [])[1] || 0);
      return ya - yb;
    });

  return makeFolio(
    12,
    'battles_sieges',
    'Siegecraft, Pitched Battles & Battlefield Fatalities',
    `${ctx.battleEvents.length} logged battle & siege dispatches · ${warDeaths.length} notable war deaths · ${topCommanders.length} veteran commanders · ${activeFleets.length} standing fleets · ${mercCompanies.length} free companies.`,
    `${battleIntro}${battleSpotlight}${battleTable}${
      mergedDispatchLines.length > 0
        ? `\n\n### Chronological Field, Siege & Naval Dispatches${
            ctx.totalBattlesCount > mergedDispatchLines.length
              ? ` (Selected ${mergedDispatchLines.length} of ${ctx.totalBattlesCount} total engagements)`
              : ''
          }\n${mergedDispatchLines.join('\n')}`
        : ''
    }${fallenSection}${commandersSection}${fleetSection}${mercSection}`,
    {
      epigraph: epigraphFor(ctx, 12),
      tags: ['Battles', 'Sieges', 'Commanders', 'Navies', 'Mercenaries'],
    }
  );
}

function buildFolio13CivilWarsAndUnrest(ctx: ChronicleContext): CompendiumChapter {
  const { world, voice } = ctx;
  const activeFactions = world.factions || [];
  const unrestBurgs = (world.burgs || [])
    .filter((b) => (b.unrest || 0) >= 20 && (!ctx.focusRealm || b.stateId === ctx.focusRealm.id))
    .sort((a, b) => (b.unrest || 0) - (a.unrest || 0));

  const selectedCwEvents = selectChronicleEvents(ctx.civilWarEvents, 12, ctx);
  const cwSectionText = formatYearGroupedBullets(
    selectedCwEvents.map((e) => ({
      year: e.year,
      text: `**${e.title}**: ${cleanEventProse(e.description, voice)}`,
    })),
    (_yr, cnt) => (cnt >= 2 ? 'Spreading unrest across multiple jurisdictions' : undefined)
  );

  const factionDataRows = [...activeFactions]
    .sort((a, b) => (b.ultimatumIssued ? 1 : 0) - (a.ultimatumIssued ? 1 : 0) || b.members.length - a.members.length)
    .slice(0, 10)
    .map((f) => {
    const ldr = ctx.charById.get(f.leaderId);
    const r = ldr ? ctx.realmById.get(ldr.realmId) : undefined;
    return [
      f.name,
      linkChar(ldr),
      r ? linkRealm(r) : 'Regional',
      f.members.length,
      f.ultimatumIssued ? 'Ultimatum Issued' : 'Organizing',
    ];
  });

  const factionSection =
    factionDataRows.length > 0
      ? `\n\n### Active Noble Factions & Leagues\n${buildMarkdownTable(
          [
            { header: 'Faction', align: 'left' },
            { header: 'Leader', align: 'left' },
            { header: 'Realm', align: 'left' },
            { header: 'Members', align: 'right' },
            { header: 'Status', align: 'left' },
          ],
          factionDataRows
        )}`
      : '';

  const lead = voiceFraming(voice, {
    royal_chronicler: `### Civil Wars, Factions & Domestic Rebellions\nExternal rivals are not the sole peril to royal authority. Across **${ctx.spanLabel}**, crowns confronted **${plural(ctx.civilWarEvents.length, 'domestic uprising, separatist rising, or bread/tax riot')}** and **${plural(activeFactions.length, 'active noble faction')}** contesting taxation, succession, or crown centralization.`,
    spymaster_dossier: `### Internal Fault Lines & Seditious Leagues\nA crown rotting from within needs no foreign invader. Intelligence files track **${plural(activeFactions.length, 'organized aristocratic faction')}** (with **${activeFactions.filter((f) => f.ultimatumIssued).length}** at the ultimatum threshold) alongside **${plural(unrestBurgs.length, 'restive burg')}** hovering above 20% municipal unrest.`,
    guild_almanac: `### Riots, Work Stoppages & Exclave Friction\nWhen taxes surge or grain prices spike, burghers bolt their shutters and crowds storm customhouses. **${plural(unrestBurgs.length, 'high-unrest city')}** currently threaten guild credit and caravan deliveries.`,
    dm_gazetteer: `### Rebels, Pretenders & Bread Riots\nLiberty leagues, peasant tax revolts, and disgruntled dukes fill roadside inns with hushed manifestos. Any party entering **${unrestBurgs[0] ? linkBurg(unrestBurgs[0]) : 'restive marches'}** walks straight into active sedition.`,
  });

  return makeFolio(
    13,
    'civil_wars_rebellions',
    'Civil Wars, Factions, Rebellions & Popular Unrest',
    `${ctx.civilWarEvents.length} internal rebellions & riots · ${activeFactions.length} noble factions · ${unrestBurgs.length} high-unrest burgs.`,
    `${lead}${
      cwSectionText
        ? `\n\n### Recorded Civil Strife & Riots\n${cwSectionText}`
        : '\n\n### Domestic Peace Record\nNo formal civil wars or urban bread riots escalated into armed clashes during this period.'
    }${factionSection}${
      unrestBurgs.length > 0
        ? `\n\n### Volatile Municipalities (>=20% Unrest)\n${unrestBurgs
            .slice(0, 8)
            .map((b) => `- ${linkBurg(b)} (${linkRealm(ctx.realmById.get(b.stateId))}): **${Math.round(b.unrest || 0)}%** unrest · Granary **${b.foodSecurity || 'SECURE'}**.`)
            .join('\n')}`
        : ''
    }`,
    {
      epigraph: epigraphFor(ctx, 13),
      tags: ['Civil War', 'Factions', 'Unrest'],
    }
  );
}

function buildFolio14SuccessionsAndCoups(ctx: ChronicleContext): CompendiumChapter {
  const { voice } = ctx;
  const regencyEntries = ctx.realms
    .map((r) => {
      const sov = ctx.charById.get(r.rulerId);
      if (!sov) return null;
      const traits = [
        ...(sov.personalityTraits || []),
        ...(sov.physicalHealthTraits || []),
        ...(sov.v17Traits || []),
      ];
      const isMinor = sov.age < 16;
      const isUnionViceroy = Boolean(r.personalUnionWithRealmId && r.regentId);
      const isCaptive = Boolean(sov.isImprisoned);
      const isIncapable = traits.includes('Incapable') || traits.includes('Infirm');
      const isCrisis = (sov.stressLevel ?? 0) >= 3;
      if (!isMinor && !sov.regentId && !isUnionViceroy) return null;

      let kind: 'Minority' | 'Incapacitated' | 'Royal Captivity' | 'Crisis Regency' | 'Personal Union Viceroy' =
        isMinor
          ? 'Minority'
          : isCaptive
          ? 'Royal Captivity'
          : isIncapable
          ? 'Incapacitated'
          : isUnionViceroy
          ? 'Personal Union Viceroy'
          : isCrisis || sov.regencyReason === 'Nervous Collapse'
          ? 'Crisis Regency'
          : sov.regencyReason === 'Incapacitated'
          ? 'Incapacitated'
          : 'Incapacitated';
      const regentId = sov.regentId || (isUnionViceroy ? r.regentId : undefined);
      return { realm: r, sov, regentId, kind, isMinor };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  const minorityCount = regencyEntries.filter((x) => x.isMinor).length;
  const adultRegencyCount = regencyEntries.length - minorityCount;
  const totalTransitions = ctx.coronationEvents.length + ctx.archivedHistoryTotals.coronations;

  const coupsAndInterregna = ctx.coronationEvents.filter((e) =>
    /\b(coup|usurp|interregnum|regency|seized|overthrow|deposed)\b/i.test(`${e.title} ${e.description}`)
  );

  const succDataRows = ctx.coronationEvents
    .sort((a, b) => a.year - b.year)
    .map((e) => {
      const r = e.realmId ? ctx.realmById.get(e.realmId) : undefined;
      const actor = e.primaryActorId ? ctx.charById.get(e.primaryActorId) : undefined;
      return [
        `${e.year} AC`,
        r ? linkRealm(r) : 'Sovereign Court',
        actor ? linkChar(actor) : e.title,
        truncateProseForTable(cleanEventProse(e.description, voice), 220),
      ];
    });

  const lawCounts = new Map<string, number>();
  for (const r of ctx.realms) {
    const law = r.realmLaws?.succession || r.successionLaw || 'Primogeniture';
    lawCounts.set(law, (lawCounts.get(law) || 0) + 1);
  }

  const lawSummary =
    Array.from(lawCounts.entries())
      .map(([k, v]) => `**${k}** (${v})`)
      .join(', ') || 'traditional hereditary custom';

  const regencySummaryClause = regencyEntries.length > 0
    ? minorityCount > 0 && adultRegencyCount > 0
      ? `**${plural(minorityCount, 'minority regency', 'minority regencies')}** and **${plural(adultRegencyCount, 'adult incapacity or viceroyalty regency', 'adult incapacity or viceroyalty regencies')}**`
      : minorityCount > 0
      ? `**${plural(minorityCount, 'active minority regency', 'active minority regencies')}**`
      : `**${plural(adultRegencyCount, 'adult incapacity or viceroyalty regency', 'adult incapacity or viceroyalty regencies')}**`
    : '**0 active regencies**';

  const totalCoupsAndRegencyCrises = coupsAndInterregna.length + regencyEntries.length;
  const succLead = voiceFraming(voice, {
    royal_chronicler: `### Crowns Passed, Seized & Guarded\nSuccession decides whether decades of state-building endure or splinter overnight. Across **${ctx.spanLabel}**, **${plural(totalTransitions, 'sovereign investiture or transition')}** reshaped royal courts—including **${plural(totalCoupsAndRegencyCrises, 'palace coup, usurpation, or regency crisis', 'palace coups, usurpations, or regency crises')}** (${regencySummaryClause}). Continental realms govern succession by ${lawSummary}.`,
    spymaster_dossier: `### Fragile Regencies & Throne-Room Treachery\nEvery minority throne or incapacitated monarch lowers the drawbridge to rival bribes. Behind **${plural(totalTransitions, 'crown transition')}**, watchers count **${plural(coupsAndInterregna.length, 'irregular seizure or interregnum')}** and ${regencySummaryClause} governed by ambitious guardians.`,
    guild_almanac: `### Continuity of Charter & Crown Debt\nMerchants price sovereign debt by inheritance law (${lawSummary}): smooth transitions protect tax charters, whereas **${plural(totalCoupsAndRegencyCrises, 'coup or regency crisis', 'coups or regency crises')}** force customs collectors into chaotic re-negotiation.`,
    dm_gazetteer: `### Empty Thrones & Regent Shadows\n**${regencyEntries.length > 0 ? `${plural(regencyEntries.length, 'regency court')} currently govern through guarded advisors` : 'Incumbent crowns presently hold their seats directly'}**—rich soil for forged wills, hidden bastards, and disputed seal-rings.`,
  });

  const succSection =
    succDataRows.length > 0
      ? `### Register of Sovereign Transitions\n${buildMarkdownTable(
          [
            { header: 'Year', align: 'left' },
            { header: 'Crown', align: 'left' },
            { header: 'Event / Ascending Sovereign', align: 'left' },
            { header: 'Particulars', align: 'left' },
          ],
          succDataRows
        )}`
      : '### Unbroken Reigns\nIncumbent monarchs held their thrones continuously throughout the audited span.';

  const apexLines = (ctx.world.religions || [])
    .filter((rl) => rl.beliefSystem?.institutional.apexActorId)
    .slice(0, 6)
    .map((rl) => {
      const bs = rl.beliefSystem!;
      const rawApex = ctx.charById.get(bs.institutional.apexActorId!);
      const apex = rawApex && rawApex.isAlive !== false ? rawApex : undefined;
      const rawRival = bs.institutional.rivalApexActorId ? ctx.charById.get(bs.institutional.rivalApexActorId) : undefined;
      const rival = rawRival && rawRival.isAlive !== false ? rawRival : undefined;
      return `- **${rl.name}**: ${apex ? linkChar(apex) : 'Vacant see (awaiting conclave)'} (${bs.institutional.successionLaw})${
        rival ? ` · Rival claimant: ${linkChar(rival)}` : ''
      }.`;
    });

  return makeFolio(
    14,
    'successions_coups',
    'Crown Transitions, Palace Coups & Regencies',
    `${totalTransitions} royal transitions (${coupsAndInterregna.length} coups/crises) · ${minorityCount} minority, ${adultRegencyCount} incapacity/viceroy regencies.`,
    `${succLead}\n\n${succSection}${
      apexLines.length > 0 ? `\n\n### Hierarchic Apex Heads & Rival Claimants\n${apexLines.join('\n')}` : ''
    }${
      regencyEntries.length > 0
        ? `\n\n### Active Regencies, Minority Thrones & Royal Incapacities (${ctx.endYear} AC)\n${regencyEntries
            .map(({ realm: r, sov, regentId, kind }) => {
              const regent = regentId ? ctx.charById.get(regentId) : undefined;
              const ageStr = sov.age !== undefined ? `age ${sov.age}` : 'age unknown';
              return `- ${linkRealm(r)}: ${linkChar(sov)} (**${kind}**, ${ageStr})${regent ? ` governed under Regent ${linkChar(regent)}` : ' under privy council regency'}.`;
            })
            .join('\n')}`
        : ''
    }`,
    {
      epigraph: epigraphFor(ctx, 14),
      tags: ['Succession', 'Coups', 'Regencies'],
    }
  );
}

function buildFolio15DynastiesAndExtinctions(ctx: ChronicleContext): CompendiumChapter {
  const { world } = ctx;
  const allLivingHouses = ctx.houses.filter((h) => h.livingMembers.length > 0);
  const topHouses = allLivingHouses.slice(0, 12);
  const cadets = Object.values(world.cadetHouses || {});

  const dynLead = voiceFraming(ctx.voice, {
    royal_chronicler: `### Heraldic Endurance & Dynastic Attrition\nNoble bloodlines climb through marriage pacts and battle renown, yet plague, siege shrapnel, and royal axes swiftly prune ancient trees. Out of **${ctx.houses.length}** recorded lineages, **${plural(ctx.extinguishedHouses.length, 'noble house')}** suffered total extinction within **${ctx.spanLabel}**.`,
    spymaster_dossier: `### Bloodlines, Vendettas & Vacant Estates\nWhen **${plural(ctx.extinguishedHouses.length, 'lineage')}** dies out, surviving houses scramble like wolves over unclaimed titles and concealed debt-notes—while **${plural(cadets.length, 'cadet branch', 'cadet branches')}** sharpen knives over senior claims.`,
    guild_almanac: `### Patrician Credit & Inherited Lands\nForemost dynasties like **${topHouses[0] ? formatHouseLabel(topHouses[0].houseName) : 'leading noble lines'}** anchor urban ground-rents and cathedral endowments across generations; extinctions force rapid property redistributions across local manors.`,
    dm_gazetteer: `### Banners Extinguished & Cadet Feuds\nEmpty keeps carry old crests above mossy gates. Adventurers stumble quickly into **${ctx.extinguishedHouses[0] ? formatHouseLabel(ctx.extinguishedHouses[0].houseName) : 'lost family tombs'}** or bitter vendettas fought by ambitious cadet branches.`,
  });

  const houseTable = buildMarkdownTable(
    [
      { header: 'Noble House', align: 'left' },
      { header: 'Standing', align: 'left' },
      { header: 'Primary Realm', align: 'left' },
      { header: 'Living Scions', align: 'right' },
      { header: 'Collective Prestige', align: 'right' },
      { header: 'Influence', align: 'right' },
    ],
    topHouses.map((h) => [
      linkHouse(h.houseName),
      h.powerTier,
      h.primaryRealmName || 'Independent',
      h.livingMembers.length,
      fmtNum(h.totalPrestige),
      `${h.influenceScore}/100`,
    ]),
    '*No living noble dynasties recorded in the heraldic register.*'
  );

  const extBullets = ctx.extinguishedHouses
    .slice(0, 12)
    .map((h) => {
      const reason = inferHouseExtinctionReason(h, ctx.world);
      let execDetail = '';
      if (/execut/i.test(reason) && !/upon the condemnation of/i.test(reason)) {
        const ancestorIds = new Set(h.ancestors.map((a) => a.id));
        const execRec = (ctx.world.judicialSentences || []).find(
          (s) => s.sentence === 'Execution' && ancestorIds.has(s.subjectId)
        );
        if (execRec) {
          execDetail = ` (${execRec.subjectName}, ${enumPhrase(execRec.crime)})`;
        }
      }
      return `- ${linkHouse(h.houseName)} (*"${h.motto}"*, former ${h.powerTier} in ${h.primaryRealmName || 'the marches'}): Extinguished ca. **${getHouseMaxDeathYear(h, ctx.endYear)} AC** via **${reason}**${execDetail} (${fmtNum(h.totalPrestige)} historical prestige).`;
    });

  const seenCadetNames = new Set<string>();
  const selectedCadets = [...cadets]
    .sort((a, b) => {
      const scoreA =
        (a.prestige || 0) + (a.feudTargetDynasty ? 350 : 0) + (a.connectedHouse ? 200 : 0);
      const scoreB =
        (b.prestige || 0) + (b.feudTargetDynasty ? 350 : 0) + (b.connectedHouse ? 200 : 0);
      return scoreB - scoreA || (b.foundedYear || 0) - (a.foundedYear || 0);
    })
    .filter((cd) => {
      const key = (cd.name || '').trim().toLowerCase();
      if (!key || seenCadetNames.has(key)) return false;
      seenCadetNames.add(key);
      return true;
    })
    .slice(0, 12)
    .sort((a, b) => (a.foundedYear || 0) - (b.foundedYear || 0));

  const cadetBullets = selectedCadets
    .map((cd) => {
      const fdr = ctx.charById.get(cd.founderId);
      const lineageStr = cd.connectedHouse
        ? `Cadet branch uniting ${linkHouse(cd.parentDynasty)} & ${linkHouse(cd.connectedHouse)}`
        : `Cadet branch of ${linkHouse(cd.parentDynasty)}`;
      const causeTag = cd.formationCause ? ` via **${cd.formationCause}**` : '';
      const yearTag = cd.foundedYear ? ` in **${cd.foundedYear} AC**` : '';
      const feudClause = cd.feudTargetDynasty
        ? ` — locked in blood feud with ${linkHouse(cd.feudTargetDynasty)}`
        : '';
      const prestigeNote = ` (${fmtNum(cd.prestige)} prestige)`;
      if (cd.formationSummary) {
        const cleanSummary = cd.formationSummary
          .replace(/\b(of\s+House\s+[A-Za-z'’ -]+?)\s+\1\b/gi, '$1')
          .replace(/\.\s*$/, '');
        return `- ${linkHouse(cd.name)} (${lineageStr}): ${cleanSummary}${prestigeNote}${feudClause}.`;
      }
      return `- ${linkHouse(cd.name)} (${lineageStr}): Chartered${yearTag} by ${linkChar(fdr)}${cd.seatName ? ` at ${cd.seatName}` : ''}${causeTag}${prestigeNote}${feudClause}.`;
    });

  const livesEntries = selectLivesOfTheEra({
    world: ctx.world,
    voice: ctx.voice,
    playerSafe: ctx.playerSafe,
    startYear: ctx.startYear,
    endYear: ctx.endYear,
    focusRealm: ctx.focusRealm,
    realmById: ctx.realmById,
    actorArcs: ctx.actorArcs,
    allEvents: ctx.allEvents,
    sentences: ctx.sentences,
    linkChar,
    linkRealm,
    linkHouse,
  });
  const livesSection = renderLivesOfTheEraMarkdown(livesEntries, ctx.spanLabel);

  const folio15Plates: CompendiumPlate[] = [];
  if (topHouses[0]?.head) {
    folio15Plates.push({
      type: 'pedigree',
      targetId: topHouses[0].head.id,
      caption: `Dynastic Stem — ${formatHouseLabel(topHouses[0].houseName)}`,
    });
  }
  // Include heraldic achievements for up to 2 spotlighted era figures
  for (const entry of livesEntries.slice(0, 2)) {
    folio15Plates.push({
      type: 'heraldry',
      targetId: entry.character.id,
      caption: `${entry.archetype}: ${entry.character.name}`,
    });
  }

  return makeFolio(
    15,
    'dynasties_extinctions',
    'Lives of the Era, Great Dynasties & Extinguished Houses',
    `${livesEntries.length} spotlight biographies · ${allLivingHouses.length} living Great Houses · ${ctx.extinguishedHouses.length} extinguished lines · ${cadets.length} cadet branches.`,
    `${livesSection ? `${livesSection}\n\n` : ''}${dynLead}\n\n### Leading Living Dynasties\n${houseTable}${
      extBullets.length > 0
        ? `\n\n### Extinguished Noble Lines (${ctx.spanLabel})\n${extBullets.join('\n')}`
        : '\n\n### Extinguished Noble Lines\nNo major noble houses suffered total extinction during this period.'
    }${
      cadetBullets.length > 0
        ? `\n\n### Newly Chartered Cadet Houses\n${cadetBullets.join('\n')}`
        : ''
    }`,
    {
      epigraph: epigraphFor(ctx, 15),
      plates: folio15Plates,
      tags: ['Lives of the Era', 'Dramatis Personae', 'Dynasties', 'Extinguished Houses', 'Cadet Branches'],
    }
  );
}

function buildFolio16JusticeAndTrials(ctx: ChronicleContext): CompendiumChapter {
  const { voice } = ctx;
  const sentences = ctx.sentences;
  const executions = sentences.filter((s) => s.sentence === 'Execution');
  const totalSentencesCount = sentences.length + ctx.archivedSentenceTotal;
  const totalExecutionsCount = executions.length + ctx.archivedExecutionTotal;
  const totalTrialEventsCount = ctx.trialEvents.length + ctx.archivedHistoryTotals.trials;
  const interdicts = ctx.realms.filter((r) => (r.interdictUntilYear || 0) >= ctx.endYear);
  const tyrannical = ctx.realms.filter((r) => (r.tyranny || 0) >= 35).sort((a, b) => (b.tyranny || 0) - (a.tyranny || 0));

  const formatSentenceVictim = (s: JudicialSentenceRecord): string => {
    if (s.victimId && s.subjectId && s.victimId === s.subjectId) return '';
    if (s.victimName && s.subjectName && s.victimName.trim().toLowerCase() === s.subjectName.trim().toLowerCase()) {
      return '';
    }
    const vChar = s.victimId ? ctx.charById.get(s.victimId) : undefined;
    const victimLabel = vChar ? linkChar(vChar) : s.victimName;
    return victimLabel ? ` (Victim: ${victimLabel})` : '';
  };

  const maxDocketRows = ctx.completeDecadeCoverage ? 60 : 18;
  const maxExtraTrials = ctx.completeDecadeCoverage ? 25 : 8;
  const selectedSentences: JudicialSentenceRecord[] = [];
  const usedSentenceIds = new Set<string>();
  const seenSentenceSigs = new Set<string>();
  const byDecade = new Map<number, JudicialSentenceRecord[]>();
  for (const s of sentences) {
    const sig = `${s.year}::${s.subjectId}::${s.crime}`;
    if (seenSentenceSigs.has(sig)) continue;
    seenSentenceSigs.add(sig);
    const dec = Math.floor(s.year / 10) * 10;
    const arr = byDecade.get(dec) || [];
    arr.push(s);
    byDecade.set(dec, arr);
  }
  const perDecadeQuota = Math.max(2, Math.floor(maxDocketRows / Math.max(1, byDecade.size)));
  for (const dec of [...byDecade.keys()].sort((a, b) => a - b)) {
    const bucket = (byDecade.get(dec) || []).sort((a, b) => {
      const aExec = a.sentence === 'Execution' ? 1 : 0;
      const bExec = b.sentence === 'Execution' ? 1 : 0;
      return bExec - aExec || b.year - a.year;
    });
    for (const s of bucket.slice(0, perDecadeQuota)) {
      if (selectedSentences.length >= maxDocketRows) break;
      selectedSentences.push(s);
      usedSentenceIds.add(s.id);
    }
  }
  if (selectedSentences.length < maxDocketRows) {
    const remainder = [...sentences]
      .filter((s) => !usedSentenceIds.has(s.id))
      .sort((a, b) => {
        const aExec = a.sentence === 'Execution' ? 1 : 0;
        const bExec = b.sentence === 'Execution' ? 1 : 0;
        return bExec - aExec || b.year - a.year;
      });
    for (const s of remainder) {
      if (selectedSentences.length >= maxDocketRows) break;
      selectedSentences.push(s);
    }
  }
  const sentenceDataRows = selectedSentences
    .sort((a, b) => a.year - b.year)
    .map((s) => {
      const r = ctx.realmById.get(s.realmId);
      const subj = ctx.charById.get(s.subjectId);
      const subjDisplay = subj ? linkCharWithTitle(subj, ctx.world) : s.subjectName;
      return [
        `${s.year} AC`,
        subjDisplay,
        r ? linkRealm(r) : 'Royal Court',
        `${enumPhrase(s.crime)}${formatSentenceVictim(s)}`,
        `**${s.sentence}**${s.executionMethod ? ` (${s.executionMethod})` : ''}`,
        s.legalityVerdict || 'Lawful',
      ];
    });

  const extraTrialEvents = selectChronicleEvents(
    ctx.trialEvents.filter(
      (e) => !sentences.some((s) => s.year === e.year && e.description?.includes(s.subjectName))
    ),
    maxExtraTrials,
    ctx
  );
  const usedTrialCallbackActors = new Set<string>();
  const extraTrialSection = formatYearGroupedBullets(
    extraTrialEvents.map((e) => {
      const cb = formatActorCallbackClause(
        e.primaryActorId ? ctx.actorArcs.get(e.primaryActorId) : undefined,
        'trial',
        usedTrialCallbackActors
      );
      return {
        year: e.year,
        text: `**${e.title}**: ${cleanEventProse(e.description, voice)}${cb}`,
      };
    })
  );

  const jusLead = voiceFraming(voice, {
    royal_chronicler: `### Crown Tribunals & The Gallows\nLaw binds subjects together when royal justice strikes evenly and falters when tyrants rule by fear. Across **${ctx.spanLabel}**, royal, ducal, and ecclesiastical courts rendered **${plural(totalSentencesCount, 'recorded judicial verdict')}**—including **${plural(totalExecutionsCount, 'capital execution')}**—alongside **${plural(totalTrialEventsCount, 'logged trial and forged-claim scandal')}**.`,
    spymaster_dossier: `### Purge Lists, Forfeited Estates & Scandal Sheets\nRoyal benches are seldom disinterested: embezzlement arrests replenish lean vaults, and forged-claim trials shatter dangerous rivals. **${plural(totalSentencesCount, 'adjudicated sentence')}** (${plural(totalExecutionsCount, 'execution')}) redrew loyalty across **${ctx.spanLabel}**.`,
    guild_almanac: `### Contract Enforcement, Confiscations & Interdicts\nMerchants watch royal assizes as closely as tariff boards: fair trials for customs fraud steady commerce, whereas **${interdicts.length > 0 ? 'active ecclesiastical interdicts' : tyrannical.length > 0 ? 'sovereign tyranny' : 'sudden confiscations'}** rattle credit.`,
    dm_gazetteer: `### Scaffolds, Pillories & Forged Parchment\nEvery public gallows crowd whispers two stories—the official crime read by the bailiff and the buried grievance nobody dares shout aloud.`,
  });

  const notableSentence = executions[executions.length - 1] || sentences[sentences.length - 1];
  const notableSubject = notableSentence ? ctx.charById.get(notableSentence.subjectId) : undefined;
  const justiceSpotlight = notableSentence
    ? `\n\n> **Bench Precedent:** In **${notableSentence.year} AC**, ${notableSubject ? linkCharWithTitle(notableSubject, ctx.world) : `**${notableSentence.subjectName}**`} faced judgment in ${linkRealm(ctx.realmById.get(notableSentence.realmId))} for **${enumPhrase(notableSentence.crime)}**${formatSentenceVictim(notableSentence)}, drawing **${notableSentence.sentence}** (${notableSentence.legalityVerdict || 'Lawful'}).`
    : '';

  const sentenceTable =
    sentenceDataRows.length > 0
      ? `\n\n### Docket of Royal & Ducal Sentences\n${buildMarkdownTable(
          [
            { header: 'Year', align: 'left' },
            { header: 'Accused', align: 'left' },
            { header: 'Jurisdiction', align: 'left' },
            { header: 'Charge', align: 'left' },
            { header: 'Sentence', align: 'left' },
            { header: 'Legality', align: 'left' },
          ],
          sentenceDataRows
        )}`
      : '';

  const childExecutions = executions.filter((s) => {
    const subj = ctx.charById.get(s.subjectId);
    return (subj && /Child, age/i.test(subj.causeOfDeath || '')) || (subj && (subj.age ?? 99) < 16);
  });

  return makeFolio(
    16,
    'justice_trials',
    'High Justice, Royal Trials, Executions & Scandals',
    `${totalSentencesCount} adjudicated sentences (${totalExecutionsCount} executions) · ${totalTrialEventsCount} justice & scandal chronicles.`,
    `${jusLead}${justiceSpotlight}${
      childExecutions.length > 0
        ? `\n\n> **Outrage at the Scaffold:** **${plural(childExecutions.length, 'minor defendant')}** went to the block or gallows in this span, provoking fierce condemnation and dynastic blood feuds.`
        : ''
    }${
      interdicts.length > 0 ? `\n\nEcclesiastical interdicts presently weigh upon ${interdicts.map((r) => linkRealm(r)).join(', ')}.` : ''
    }${
      tyrannical.length > 0 ? `\n\nElevated judicial tyranny sparks resentment in ${tyrannical.slice(0, 3).map((r) => `${linkRealm(r)} (${Math.round(r.tyranny || 0)})`).join(', ')}.` : ''
    }${sentenceTable}${
      extraTrialSection
        ? `\n\n### Additional Trials & Judicial Scandals\n${extraTrialSection}`
        : sentences.length === 0
        ? '\n\n### Quiet Courts\nNo major criminal trials, hangings, or claim-forging scandals reached the royal docket in this window.'
        : ''
    }`,
    {
      epigraph: epigraphFor(ctx, 16),
      tags: ['Justice', 'Trials', 'Executions'],
    }
  );
}

function buildFolio17IntrigueAndDiplomacy(ctx: ChronicleContext): CompendiumChapter {
  const { world, voice, playerSafe } = ctx;
  const revealedSecrets = (world.characters || []).filter(
    (c) => c.isAlive !== false && c.darkSecret && c.darkSecret !== 'None' && c.darkSecretRevealed
  );
  const covertSecrets = !playerSafe
    ? (world.characters || []).filter((c) => c.isAlive !== false && c.darkSecret && c.darkSecret !== 'None' && !c.darkSecretRevealed)
    : [];
  const activeSchemes = !playerSafe
    ? (world.characters || []).filter(
        (c) =>
          c.isAlive !== false &&
          Boolean(c.activeScheme) &&
          c.activeScheme!.targetId !== c.id
      )
    : [];

  // Deduplicate rebellion/uprising reports already covered in Folio XIII
  const isRebellionOverlap = (ev: HistoricalEvent): boolean =>
    /rebellion\s+crushed|commons\s+uprising|peasant\s+revolt|bread\s+riot/i.test(`${ev.title} ${ev.description}`);

  const selectedAssass = selectChronicleEvents(
    ctx.assassinationEvents.filter((e) => !isRebellionOverlap(e)),
    10,
    ctx
  );
  const usedIntrigueCallbackActors = new Set<string>();
  const assassSection = formatYearGroupedBullets(
    selectedAssass.map((e) => {
      const skipCb = /blackmail|contraband|smuggl|extort|debt-note|construction|fine\b|25g|tax|bribe/i.test(
        `${e.title || ''} ${e.description || ''}`
      );
      const cb = skipCb
        ? ''
        : formatActorCallbackClause(
            e.primaryActorId ? ctx.actorArcs.get(e.primaryActorId) : undefined,
            'intrigue',
            usedIntrigueCallbackActors
          );
      return {
        year: e.year,
        text: `**${e.title}**: ${cleanEventProse(e.description, voice)}${cb}`,
      };
    })
  );

  const selectedDip = selectChronicleEvents(
    ctx.diplomacyEvents.filter((e) => !isRebellionOverlap(e)),
    10,
    ctx
  );
  const dipSection = formatYearGroupedBullets(
    selectedDip.map((e) => ({
      year: e.year,
      text: `**${e.title}**: ${cleanEventProse(e.description, voice)}`,
    }))
  );

  const spyMasterActors = !playerSafe
    ? (world.characters || []).filter(
        (c) =>
          c.isAlive !== false &&
          ((c.infiltratedRealmIds?.length || 0) > 0 ||
            (c.knownCharacterSecrets?.length || 0) > 0 ||
            c.counterEspionageActive)
      )
    : [];
  const totalHoardedSecrets = spyMasterActors.reduce((s, c) => s + (c.knownCharacterSecrets?.length || 0), 0);
  const totalSpyRings = spyMasterActors.reduce((s, c) => s + (c.infiltratedRealmIds?.length || 0), 0);

  const spoilerBlocks =
    !playerSafe && (covertSecrets.length > 0 || activeSchemes.length > 0 || spyMasterActors.length > 0)
      ? [
          {
            title: 'Unmasked Spymaster Ledger (Active Schemes & Concealed Secrets)',
            markdown: [
              ...activeSchemes.slice(0, 6).map(
                (c) =>
                  `- **Active ${c.activeScheme!.type} Plot**: ${linkChar(c)} targets **${c.activeScheme!.targetName}** (*${c.activeScheme!.motive}*, ${Math.round(c.activeScheme!.progress)}% prepared).`
              ),
              ...spyMasterActors.slice(0, 5).map((c) => {
                const details: string[] = [];
                if (c.infiltratedRealmIds?.length) details.push(plural(c.infiltratedRealmIds.length, 'spy ring'));
                if (c.knownCharacterSecrets?.length) details.push(plural(c.knownCharacterSecrets.length, 'hoarded secret'));
                if (c.counterEspionageActive) details.push('counter-espionage active');
                return `- **Intelligence Network**: ${linkChar(c)} maintains ${details.join(', ')}.`;
              }),
              ...covertSecrets
                .filter((c, i, arr) => arr.findIndex((o) => o.id === c.id) === i)
                .slice(0, 6)
                .map(
                  (c) => `- **Unrevealed Secret**: ${linkChar(c)} conceals *${c.darkSecret}*.`
                ),
            ].join('\n'),
          },
        ]
      : undefined;

  const editionNote = playerSafe
    ? `\n\n*Player-Safe Edition Active: Unexposed court plots and private dark secrets have been redacted from this public folio; only exposed conspiracies and public diplomatic accords appear below.*`
    : `\n\n### Current Intelligence Posture (${ctx.endYear} AC)\nWatchers track **${plural(activeSchemes.length, 'active covert scheme')}** in preparation, **${plural(totalSpyRings, 'infiltrated court ring')}**, **${plural(totalHoardedSecrets, 'hoarded blackmail dossier')}**, and **${plural(covertSecrets.length, 'unrevealed noble secret')}**.`;

  const totalPlotCount = ctx.assassinationEvents.length + ctx.archivedHistoryTotals.plots;
  const totalDipCount = ctx.diplomacyEvents.length + ctx.archivedHistoryTotals.diplomacy;

  const clLead = voiceFraming(voice, {
    royal_chronicler: `### Embassies by Day, Whisperers by Night\nBeneath formal banquets and marriage pacts run poison phials, bribed chamberlains, and forged signets. Across **${ctx.spanLabel}**, chronicles record **${plural(totalPlotCount, 'assassination or exposed conspiracy')}** alongside **${plural(totalDipCount, 'diplomatic treaty, pact, or envoy mission')}**.`,
    spymaster_dossier: `### Shadow Chanceries & Compromised Envoys\nEvery public ambassador travels beside a quiet purse-bearer buying gatehouse rumors. Across **${ctx.spanLabel}**, **${plural(totalPlotCount, 'exposed dagger or poison strike')}** surfaced beside **${plural(totalDipCount, 'diplomatic accord')}**—leaving **${plural(revealedSecrets.length, 'ruined reputation')}** on public view.`,
    guild_almanac: `### Envoys, Embargoes & Sovereign Risk\nA murdered heir or torn trade pact changes credit spreads faster than storm season. Across **${ctx.spanLabel}**, factors tracked **${plural(totalDipCount, 'formal pact or embassy')}** against **${plural(totalPlotCount, 'court conspiracy')}** rattling crown continuity.`,
    dm_gazetteer: `### Poisoned Goblets & Ciphered Treaties\nBehind velvet curtains, couriers race between embassies and apothecaries. Use these exposed scandals and public treaties to anchor espionage missions without guessing who crossed whom.`,
  });

  const seenNumKeys = new Set<string>();
  const numEvents = [...(world.numinousEvents || [])]
    .filter((ne) => ne.year <= ctx.endYear)
    .reverse()
    .filter((ne) => {
      const k = `${ne.year}::${ne.kind}::${(ne.summary || '').slice(0, 60).toLowerCase()}`;
      if (seenNumKeys.has(k)) return false;
      seenNumKeys.add(k);
      return true;
    })
    .slice(0, 5)
    .reverse();
  const numinousSection =
    numEvents.length > 0
      ? `\n\n### Numinous Moments, Quiet Doubt & Relic Transfers\n${numEvents
          .map((ne) => `- **${ne.year} AC** (*${ne.kind.replace(/_/g, ' ')}*): ${ne.summary}`)
          .join('\n')}`
      : '';

  return makeFolio(
    17,
    'clandestine_diplomacy',
    'Clandestine Annals: Assassinations, Plots & Diplomatic Envoys',
    `${totalPlotCount} plot/assassination chronicles · ${totalDipCount} diplomatic accords${playerSafe ? ' (Player-Safe redacted)' : ''}.`,
    `${clLead}${editionNote}${
      assassSection
        ? `\n\n### Exposed Plots, Poisonings & Assassinations\n${assassSection}`
        : '\n\n### Exposed Plots\nNo major assassinations or unmasked murder conspiracies fractured the public annals in this span.'
    }${
      revealedSecrets.length > 0
        ? `\n\n### Publicly Exposed Court Secrets\n${(() => {
            // Round-robin per realm so no single kingdom dominates the exposed secrets list
            const buckets = new Map<string, typeof revealedSecrets>();
            for (const c of revealedSecrets) {
              const key = c.realmId || 'unaligned';
              const list = buckets.get(key) || [];
              list.push(c);
              buckets.set(key, list);
            }
            const picked: typeof revealedSecrets = [];
            let round = 0;
            while (picked.length < 6) {
              let addedInRound = false;
              for (const list of buckets.values()) {
                if (round < list.length && picked.length < 6) {
                  picked.push(list[round]);
                  addedInRound = true;
                }
              }
              if (!addedInRound) break;
              round++;
            }
            return picked
              .map((c) => `- ${linkChar(c)} (${linkRealm(ctx.realmById.get(c.realmId))}): *${c.darkSecret}*.`)
              .join('\n');
          })()}`
        : ''
    }${numinousSection}${
      dipSection
        ? `\n\n### Treaties, Envoys & Diplomatic Milestones\n${dipSection}`
        : ''
    }`,
    {
      epigraph: epigraphFor(ctx, 17),
      tags: ['Intrigue', 'Diplomacy', 'Plots'],
      spoilerBlocks,
    }
  );
}

function buildFolio18CouncilsAndLaws(ctx: ChronicleContext): CompendiumChapter {
  const { world } = ctx;
  const councilLogs: Array<{ realm: Realm; entry: NonNullable<Realm['councilLog']>[number] }> = [];
  let archivedCouncilDispatches = 0;
  for (const r of ctx.realms) {
    if (ctx.focusRealm && r.id !== ctx.focusRealm.id) continue;
    for (const entry of r.councilLog || []) {
      if (entry.year >= ctx.startYear && entry.year <= ctx.endYear) {
        councilLogs.push({ realm: r, entry });
      }
    }
    for (const [yrStr, cnt] of Object.entries(r.archivedCouncilLogsByYear || {})) {
      const yr = Number(yrStr);
      if (yr >= ctx.startYear && yr <= ctx.endYear) {
        archivedCouncilDispatches += cnt || 0;
      }
    }
  }
  const totalCouncilDispatches = councilLogs.length + archivedCouncilDispatches;
  councilLogs.sort((a, b) => b.entry.year - a.entry.year);

  const enactedBills = (world.legislativeHistory || []).filter(
    (b) => b.proposedYear >= ctx.startYear && b.proposedYear <= ctx.endYear
  );
  const pendingBills = world.pendingBills || [];
  const gov = world.governanceHealth;

  const councilRealms = ctx.focusRealm ? [ctx.focusRealm] : ctx.realms.slice(0, 10);
  const councilTable = buildMarkdownTable(
    [
      { header: 'Realm', align: 'left' },
      { header: 'Constitutional Regime', align: 'left' },
      { header: 'Council Tradition', align: 'left' },
      { header: 'Crown Authority', align: 'left' },
      { header: 'Active Law Codes & Priorities', align: 'left' },
    ],
    councilRealms.map((r) => {
      const cfg = getRealmCouncilConfiguration(r, world);
      const regimeLbl = computeRealmConstitutionalRegime(r, world);
      const lawCodes = r.realmLaws?.activeLawCodes || [];
      const activeTasks = cfg.seats
        .map((s) => {
          const tId = r.councilTasks?.[s.office];
          const lbl = getCouncilTaskLabel(s.office, tId);
          return lbl ? `${s.localizedTitle}: ${lbl}` : null;
        })
        .filter(Boolean)
        .slice(0, 2)
        .join(' · ');
      const lawSummary = lawCodes.length > 0 ? `[${lawCodes.join(' · ')}]` : '';
      return [
        linkRealm(r),
        regimeLbl,
        cfg.traditionLabel,
        r.realmLaws?.authority || 'Limited',
        [lawSummary, activeTasks].filter(Boolean).join(' · ') || 'Standard Watch',
      ];
    }),
    '*No royal councils recorded within this scope.*'
  );

  // Diversify Privy Council Operations across realms (complete coverage inside Decade Volumes)
  const maxCouncilLogs = ctx.completeDecadeCoverage ? 40 : 14;
  const realmLogCounts = new Map<string, number>();
  const diverseLogs: typeof councilLogs = [];
  const overflowLogs: typeof councilLogs = [];
  for (const item of councilLogs) {
    const cnt = realmLogCounts.get(item.realm.id) || 0;
    if (cnt < (ctx.completeDecadeCoverage ? 6 : 2) && diverseLogs.length < maxCouncilLogs) {
      diverseLogs.push(item);
      realmLogCounts.set(item.realm.id, cnt + 1);
    } else {
      overflowLogs.push(item);
    }
  }
  while (diverseLogs.length < maxCouncilLogs && overflowLogs.length > 0) {
    diverseLogs.push(overflowLogs.shift()!);
  }

  const logItems = diverseLogs
    .sort((a, b) => a.entry.year - b.entry.year)
    .map(({ realm, entry }) => {
      const co =
        (entry.councillorId ? ctx.charById.get(entry.councillorId) : undefined) ||
        ctx.world.characters.find(
          (c) => c.realmId === realm.id && c.name.toLowerCase() === entry.councillorName.toLowerCase()
        );
      const coRef = co ? linkChar(co) : entry.councillorName;
      return {
        year: entry.year,
        text: `**${linkRealm(realm)}** (*${entry.localizedTitle}* ${coRef} · ${entry.taskLabel}): ${cleanEventProse(entry.summary, ctx.voice)}`,
      };
    });
  const logSection = formatYearGroupedBullets(logItems);

  // legislativeHistory is stored newest-first (unshift); show recent diverse bills deduplicated by (realm, title)
  const seenBillKeys = new Set<string>();
  const dedupEnacted = [...enactedBills]
    .sort((a, b) => (b.proposedYear || 0) - (a.proposedYear || 0))
    .filter((b) => {
      const key = `${b.realmId || b.realmName || 'all'}::${b.title.toLowerCase()}`;
      if (seenBillKeys.has(key)) return false;
      seenBillKeys.add(key);
      return true;
    });
  const billLimit = ctx.completeDecadeCoverage ? 24 : 15;
  const billRealmCounts = new Map<string, number>();
  const diverseBills: typeof dedupEnacted = [];
  const overflowBills: typeof dedupEnacted = [];
  for (const b of dedupEnacted) {
    const rk = b.realmId || b.realmName || 'all';
    const cnt = billRealmCounts.get(rk) || 0;
    if (cnt < 3 && diverseBills.length < billLimit) {
      diverseBills.push(b);
      billRealmCounts.set(rk, cnt + 1);
    } else {
      overflowBills.push(b);
    }
  }
  while (diverseBills.length < billLimit && overflowBills.length > 0) {
    diverseBills.push(overflowBills.shift()!);
  }
  const billWindow = diverseBills.sort((a, b) => (b.proposedYear || 0) - (a.proposedYear || 0));
  const billBullets = [...billWindow, ...pendingBills.slice(0, 4)].map((b) => {
    const proposer = b.proposerId ? ctx.charById.get(b.proposerId) : undefined;
    const bRealm = (b.realmId ? ctx.realmById.get(b.realmId) : undefined) || (proposer?.realmId ? ctx.realmById.get(proposer.realmId) : undefined);
    const realmLabel = b.realmName || bRealm?.name;
    const realmTag = realmLabel ? ` · ${b.status === 'Enacted' ? 'Enacted by' : 'Before'} ${bRealm ? linkRealm(bRealm) : realmLabel}` : '';
    const propTag = proposer ? ` · Sponsored by ${linkChar(proposer)}` : '';
    return `- **${b.title}**${realmTag} (${b.proposedYear} AC · **${b.status}**, ${Math.round(b.ayePct * 100)}% Aye${propTag}): ${cleanEventProse(b.summary, ctx.voice)}`;
  });

  const regimeTallies = new Map<string, number>();
  for (const r of councilRealms) {
    const reg = computeRealmConstitutionalRegime(r, world);
    regimeTallies.set(reg, (regimeTallies.get(reg) || 0) + 1);
  }
  const majorityRegime =
    [...regimeTallies.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || gov?.regimeType || 'Feudal Monarchy';

  const govClause = gov
    ? ` Continental governance health trends toward **${majorityRegime}** (Democratic Index **${gov.democraticIndex}/100**, Civic Trust **${gov.civicTrust}/100**, Admin Efficiency **${gov.administrativeEfficiency}/100**).`
    : '';

  const councilLead = voiceFraming(ctx.voice, {
    royal_chronicler: `### Council Agency & Constitutional Evolution\nCouncillors do far more than fill parchment rosters: marshals drill levies, stewards audit tax rolls, spymasters dismantle plots, and culturally tailored high seats anchor sovereign legitimacy.${govClause}`,
    spymaster_dossier: `### Behind Closed Council Doors\nWhere monarchs lean on culturally distinct privy councils, real statecraft migrates into committee minutes: every decree below marks which minister actually held the seal when silver or steel moved.${govClause}`,
    guild_almanac: `### Tax Mandates, Charters & Administrative Reach\nGuilds judge government not by royal titles, but by **Administrative Efficiency** (${gov?.administrativeEfficiency ?? '—'}/100), predictable tariff charters, and whether council stewards curb graft or compound it.${govClause}`,
    dm_gazetteer: `### Who Actually Holds the Crown Seal\nPlayers arriving with petitions rarely meet the monarch first—they face the chancellor, bailiff, or culturally titled councillor executing the decrees catalogued below.${govClause}`,
  });

  const allMatchingScholars = (world.courtScholars || []).filter(
    (s) => !ctx.focusRealm || s.realmId === ctx.focusRealm.id
  );
  const scholarRows = allMatchingScholars
    .slice(0, 10)
    .map((s) => {
      const r = ctx.realmById.get(s.realmId);
      const sc = s.characterId ? ctx.charById.get(s.characterId) : undefined;
      return `- ${sc ? linkChar(sc) : `**${s.name}**`} (${s.discipline} · Learning ${s.learning}, Stipend ${s.annualStipend.toFixed(0)}g/yr) serving ${r ? linkRealm(r) : 'a foreign court'}${s.unpaidYears >= 1 ? ` — *${s.unpaidYears}y unpaid arrears*` : ''}.`;
    });

  const meritNoteLines = councilRealms
    .map((r) => {
      const pol = evaluateRealmCouncilPolitics(r, world);
      const monarch = r.rulerId ? ctx.charById.get(r.rulerId) : undefined;
      const masteries = (monarch?.lifestyleState?.masteries || monarch?.lifestylePerks || [])
        .map((id) => MASTERY_BY_ID[id]?.name)
        .filter(Boolean)
        .slice(0, 3);
      const hasMeritLaw = Boolean(r.realmLaws?.activeLawCodes?.includes('Meritocratic Chancery Reform'));
      if (pol.meritocraticCouncilors === 0 && !hasMeritLaw && masteries.length === 0 && !r.realmLaws?.censorship) return null;
      return `- ${linkRealm(r)}: ${
        pol.meritocraticCouncilors > 0
          ? `${plural(pol.meritocraticCouncilors, 'meritocratic councilor')} (+${pol.adminEfficiencyBonusPct}% Admin, Friction ${pol.aristocraticFrictionScore}/40)`
          : hasMeritLaw
          ? 'Meritocratic bench enacted (awaiting vacancy)'
          : 'Traditional aristocratic bench'
      }${r.realmLaws?.censorship ? ' · Royal Press Censorship' : ''}${
        masteries.length > 0 ? ` · Crown Masteries: ${masteries.join(', ')}` : ''
      }.`;
    })
    .filter(Boolean);

  const filteredSynods = (world.ecumenicalSynods || [])
    .filter((sy) => sy.year <= ctx.endYear && (!ctx.decadeVolume || (sy.year >= ctx.startYear && sy.year <= ctx.endYear)))
    .sort((a, b) => a.year - b.year);
  const synodBullets = (ctx.completeDecadeCoverage ? filteredSynods : filteredSynods.slice(-6))
    .map((sy) => `- **${sy.year} AC — ${sy.systemName}** (${sy.seatBurgName}): Voted **${sy.ayes}-${sy.nays}** on *${sy.axisProposed}* (*${sy.direction}*).`);

  return makeFolio(
    18,
    'councils_legislation',
    'Privy Councils, Court Scholars & Law Codes',
    `${plural(totalCouncilDispatches, 'council dispatch', 'council dispatches')} · ${plural(enactedBills.length, 'legislative bill')} · ${plural(allMatchingScholars.length, 'retained court scholar')}.`,
    `${councilLead}\n\n### Royal Council Traditions & Crown Authority\n${councilTable}${
      meritNoteLines.length > 0
        ? `\n\n### Meritocracy, Sovereign Masteries & Press Edicts\n${meritNoteLines.join('\n')}`
        : ''
    }${
      scholarRows.length > 0
        ? `\n\n### Retained Court Scholars & Stipendiary Patronage\n${scholarRows.join('\n')}`
        : ''
    }${
      logSection
        ? `\n\n### Privy Council Operations by Year\n${logSection}`
        : ''
    }${
      billBullets.length > 0
        ? `\n\n### Parliamentary Bills & Legal Reforms\n${billBullets.join('\n')}`
        : ''
    }${
      synodBullets.length > 0
        ? `\n\n### Ecumenical Synods & Doctrinal Votes\n${synodBullets.join('\n')}`
        : ''
    }`,
    {
      epigraph: epigraphFor(ctx, 18),
      tags: ['Privy Council', 'Governance', 'Laws', 'Court Scholars'],
    }
  );
}

function buildFolio19FaithCulturesSagas(ctx: ChronicleContext): CompendiumChapter {
  const { world } = ctx;
  const religions = world.religions || [];
  const cultures = world.cultures || [];

  const relDataRows = [...religions]
    .sort((a, b) => {
      const aR = ctx.realms.filter((r) => r.religionId === a.id || r.religion === a.name).length;
      const bR = ctx.realms.filter((r) => r.religionId === b.id || r.religion === b.name).length;
      return bR - aR || (b.followerBurgsCount || 0) - (a.followerBurgsCount || 0);
    })
    .slice(0, 12)
    .map((rl) => {
    const holy = ctx.burgById.get(rl.holySiteBurgId);
    const adherents = ctx.realms.filter((r) => r.religionId === rl.id || r.religion === rl.name).length;
    const burgCount =
      rl.followerBurgsCount ??
      (world.burgs || []).filter((b) => b.religionId === rl.id || b.minorityReligionId === rl.id).length;
    const patronageLabel =
      adherents > 0
        ? `${plural(adherents, 'realm')}${rl.zealTension && rl.zealTension >= 25 ? ` (Zeal ${rl.zealTension})` : ''}`
        : burgCount > 0
        ? `0 realms · Minority creed in ${plural(burgCount, 'burg')}`
        : '0 realms · Dormant creed';
    const docSummary = rl.beliefSystem
      ? formatSmartFingerprint(rl.beliefSystem)
      : rl.doctrine;
    return [
      rl.beliefSystem?.isNonTheisticCivic ? `${rl.name} *(Civic)*` : rl.name,
      rl.deity,
      docSummary,
      holy ? linkBurg(holy) : 'Sacred Shrine',
      patronageLabel,
    ];
  });

  const relSection =
    relDataRows.length > 0
      ? `\n\n### Belief Systems & 7-Dimension Register\n${buildMarkdownTable(
          [
            { header: 'Belief System', align: 'left' },
            { header: 'Center / Ideal', align: 'left' },
            { header: '7-Dimension Fingerprint', align: 'left' },
            { header: 'Sacred Seat', align: 'left' },
            { header: 'Footprint', align: 'right' },
          ],
          relDataRows
        )}`
      : '';

  const seenMythMotifs = new Set<string>();
  const liveMythLines = religions
    .flatMap((rl) =>
      (rl.beliefSystem?.centralMyths || [])
        .filter((m) => m.sourceEventId)
        .slice(-2)
        .map((m) => ({ rl, m }))
    )
    .filter(({ m }) => {
      const key = String(m.motif || 'OTHER').toUpperCase();
      if (seenMythMotifs.has(key)) return false;
      seenMythMotifs.add(key);
      return true;
    })
    .slice(0, 5)
    .map(({ rl, m }) => `- **${rl.name}** (*${m.motif}*, ${m.yearRecorded} AC): ${m.summaryText}`);
  const boundaryLines = religions
    .filter((rl) => rl.beliefSystem)
    .slice(0, 5)
    .map((rl) => {
      const bs = rl.beliefSystem!;
      const topB = bs.sacredBoundaries.slice(0, 3).map((b) => `${b.status}:${b.label || b.targetId}`).join(', ');
      return `**${rl.name}** (${topB})`;
    });
  const promotedMythsSection =
    liveMythLines.length > 0
      ? `\n\n### Promoted Historical Myths\n${liveMythLines.join('\n')}`
      : '';
  const sacredBoundsLine =
    boundaryLines.length > 0
      ? `\n- **Sacred Boundaries**: ${boundaryLines.join(' · ')}.`
      : '';

  const cultPopByKey = new Map<string, number>();
  for (const b of world.burgs || []) {
    if (b.cultureId) cultPopByKey.set(b.cultureId, (cultPopByKey.get(b.cultureId) || 0) + (b.population || 0));
    if (b.culture) cultPopByKey.set(b.culture, (cultPopByKey.get(b.culture) || 0) + (b.population || 0));
  }
  const cultBullets = [...cultures]
    .sort((a, b) => {
      const pa = (cultPopByKey.get(a.id) || 0) + (cultPopByKey.get(a.name) || 0);
      const pb = (cultPopByKey.get(b.id) || 0) + (cultPopByKey.get(b.name) || 0);
      return pb - pa;
    })
    .slice(0, 14)
    .map((cu) => {
      const contact = (cu.languageInteractions || [])[0];
      return `- **${cu.name}** (${cu.languageGroup} · ${cu.architectureStyle || 'Traditional Masonry'}): ${cu.ethos}${contact ? ` Shares ${contact.relation} exchange with ${contact.targetCultureName}.` : ''}`;
    });

  const sagaBullets = ctx.sagas.map(
    (s) =>
      `- **Year ${s.year} AC — [[lore_${s.id}|${s.title}]]** (*${s.genre}*): ${cleanEventProse(s.premise, ctx.voice)} *Consequence:* ${cleanEventProse(s.consequences, ctx.voice)}`
  );

  const faithLead = voiceFraming(ctx.voice, {
    royal_chronicler: `### Sanctuaries, Tongues & Living Legend\nBehind coin and steel lie the stories, prayers, and building stones that bind peoples across conquest. **${plural(religions.length, 'recognized faith')}** and **${plural(cultures.length, 'distinct cultural heritage')}** anchor the spiritual and linguistic map of Year ${ctx.endYear} AC.`,
    spymaster_dossier: `### Pilgrim Roads, Cultural Grievances & Ballad Lore\nZealots, linguistic minorities, and tavern bards shape unrest faster than tax collectors can measure. Beneath **${plural(religions.length, 'creed')}** and **${plural(cultures.length, 'cultural tongue')}**, **${plural(ctx.sagas.length, 'canonized High Saga')}** now steers popular memory.`,
    guild_almanac: `### Sanctuary Pilgrimage & Craft Traditions\nPilgrimage fairs swell innkeeper rents around Holy Sites, while distinct architectural and craft heritages across **${plural(cultures.length, 'culture')}** define regional guild specialties.`,
    dm_gazetteer: `### Hymns, Accents & Fireside Legends\nUse these creeds, cultural architectural motifs, and **${plural(ctx.sagas.length, 'living High Saga')}** to give every innkeeper, shrine-warden, and bard an unmistakable voice at the table.`,
  });

  const leadSaga = ctx.sagas[0];
  const sagaEcho =
    leadSaga && leadSaga.dialogueSnippet
      ? `\n\n> **Echo of Legend ([[lore_${leadSaga.id}|${leadSaga.title}]], ${leadSaga.year} AC):** ${cleanEventProse(leadSaga.dialogueSnippet, ctx.voice)}`
      : '';

  const relicsCount = (world.sacredRelics || []).length;
  const routesCount = (world.pilgrimageRoutes || []).length;
  const pilgrimGoldTotal = (world.pilgrimageRoutes || []).reduce((s, pr) => s + pr.tradeSurgeGold, 0);
  const allOrders = world.sacredOrders || [];
  const ordersList = allOrders.slice(0, 8);
  const heresyBurgs = (world.burgs || []).filter((b) => b.hasHeresy);
  const emergentCultures = cultures.filter(
    (c) => c.proceduralSpec?.originType === 'hybrid' || c.proceduralSpec?.originType === 'divergent'
  );
  const schismReligions = religions.filter(
    (r) => r.proceduralSpec?.originType === 'reformed' || r.proceduralSpec?.originType === 'schismatic'
  );

  const livingDynamicsLines: string[] = [];
  const cultureNameById = new Map(cultures.map((c) => [c.id, c.name]));
  if (emergentCultures.length > 0) {
    livingDynamicsLines.push(
      `- **Emergent Peoples**: ${emergentCultures
        .map((c) => {
          const parentNames = (c.proceduralSpec?.parentCultureIds || [])
            .map((pid) => cultureNameById.get(pid))
            .filter((n): n is string => Boolean(n));
          const originTag =
            c.proceduralSpec?.originType === 'hybrid'
              ? parentNames.length >= 2
                ? `Hybrid synthesis of ${parentNames[0]} & ${parentNames[1]}`
                : parentNames.length === 1
                ? `Hybrid synthesis rooted in ${parentNames[0]}`
                : 'Hybrid synthesis'
              : parentNames.length >= 1
              ? `Regional divergence from ${parentNames[0]}${c.proceduralSpec?.hybridizationRegion ? ` in ${c.proceduralSpec.hybridizationRegion}` : ''}`
              : 'Regional divergence';
          return `**${c.name}** (${originTag})`;
        })
        .join(', ')}.`
    );
  }
  if (schismReligions.length > 0) {
    livingDynamicsLines.push(
      `- **Reformed & Schismatic Creeds**: ${schismReligions
        .map((r) => `**${r.name}** (Est. ${r.proceduralSpec?.reformationYear || ctx.endYear} AC)`)
        .join(', ')}.`
    );
  }
  if (relicsCount > 0 || routesCount > 0) {
    livingDynamicsLines.push(
      `- **Relics & Pilgrimage Commerce**: **${plural(relicsCount, 'consecrated relic')}** and **${plural(
        routesCount,
        'active pilgrimage road'
      )}** drawing **+${pilgrimGoldTotal.toFixed(1)}g** in seasonal shrine trade.`
    );
  }
  if (ordersList.length > 0) {
    livingDynamicsLines.push(
      `- **Sacred Military Orders**: ${ordersList
        .map((o) => `**${o.name}** (${o.strength.toLocaleString()} sworn blades)`)
        .join(', ')}.`
    );
  }
  if (heresyBurgs.length > 0) {
    livingDynamicsLines.push(
      `- **Ecclesiastical Dissent**: Active conventicles reported in ${heresyBurgs
        .slice(0, 5)
        .map((b) => `${linkBurg(b)} (*${b.heresySectName || 'Dissidents'}*)`)
        .join(', ')}.`
    );
  }

  return makeFolio(
    19,
    'faith_cultures_sagas',
    'Faiths, Cultural Mosaic & Emergent High Sagas',
    `${plural(religions.length, 'creed')} · ${plural(cultures.length, 'culture')} · ${plural(allOrders.length, 'sacred order')} · ${plural(ctx.sagas.length, 'canonical High Saga')}.`,
    `${faithLead}${sagaEcho}${relSection}${promotedMythsSection}${
      livingDynamicsLines.length > 0 || sacredBoundsLine
        ? `\n\n### Living Faiths, Orders & Cultural Evolution\n${livingDynamicsLines.join('\n')}${sacredBoundsLine}`
        : ''
    }${
      cultBullets.length > 0 ? `\n\n### Cultural Heritages & Architectural Traditions\n${cultBullets.join('\n')}` : ''
    }${
      sagaBullets.length > 0
        ? `\n\n### Emergent High Sagas Woven From History\n${sagaBullets.join('\n')}`
        : '\n\n### Oral Traditions\nLocal taverns preserve martial ballads and frontier legends awaiting synthesis into canon sagas.'
    }`,
    {
      epigraph: epigraphFor(ctx, 19),
      tags: ['Religions', 'Cultures', 'Sacred Orders', 'High Sagas'],
    }
  );
}

function buildFolio20ClosingScorecard(ctx: ChronicleContext): CompendiumChapter {
  const { world } = ctx;
  const curYear = ctx.endYear;

  const rankedEntries = ctx.financialRows.map((row, idx) => ({ row, rank: idx + 1 }));
  const displayEntries = [...rankedEntries];
  if (ctx.focusRealm && !displayEntries.some((e) => e.row.realm.id === ctx.focusRealm!.id)) {
    const focused = rankedEntries.find((e) => e.row.realm.id === ctx.focusRealm!.id);
    if (focused) displayEntries.push(focused);
  }

  const scorecardTable = buildMarkdownTable(
    [
      { header: 'Rank', align: 'right' },
      { header: 'Realm', align: 'left' },
      { header: 'Subjects', align: 'right' },
      { header: 'Annual GDP', align: 'right' },
      { header: 'Total Assets', align: 'right' },
      { header: 'Field Army', align: 'right' },
      { header: 'Key Risk', align: 'left' },
    ],
    displayEntries.map(({ row, rank }) => {
      const r = row.realm;
      const rBurgs = (world.burgs || []).filter((b) => b.stateId === r.id);
      const pop = rBurgs.reduce((s, b) => s + (b.population || 0), 0);
      const gdpAnn = getRealmGDP(r.id, world) * 12;
      const troops = (world.armies || [])
        .filter((a) => a.realmId === r.id)
        .reduce((s, a) => s + (a.regiments?.reduce((rs, rg) => rs + (rg.count || 0), 0) || 0), 0);
      const risk = row.isBankrupt
        ? 'Bankruptcy'
        : (r.warExhaustion || 0) >= 45
        ? 'High War Exhaustion'
        : row.netIncome < -20
        ? 'Fiscal Strain'
        : rBurgs.some((b) => b.foodSecurity === 'FAMINE')
        ? 'Famine Distress'
        : 'Stable';
      return [
        rank,
        linkRealm(r),
        fmtNum(pop),
        `${fmtNum(gdpAnn)}g`,
        `${fmtNum(row.totalAssets)}g`,
        fmtNum(troops),
        risk,
      ];
    }),
    '*No sovereign realms available for comparative scoring.*'
  );

  const expiringTruces: string[] = [];
  for (const r of ctx.realms) {
    for (const [otherId, untilY] of Object.entries(r.truceUntilYearByRealm || {})) {
      if (untilY >= curYear && untilY <= curYear + 3 && r.id < otherId) {
        const other = ctx.realmById.get(otherId);
        if (other) expiringTruces.push(`${linkRealm(r)} – ${linkRealm(other)} (expires ${untilY} AC)`);
      }
    }
  }

  const activeWarsCount = (world.activeWars || []).length;
  const flashpoints: string[] = [];
  if (activeWarsCount > 0) {
    flashpoints.push(`**${plural(activeWarsCount, 'active military campaign')}** ${activeWarsCount === 1 ? 'remains' : 'remain'} unresolved entering Year ${curYear + 1} AC.`);
  }
  if (expiringTruces.length > 0) {
    flashpoints.push(`**Expiring Truces**: ${expiringTruces.slice(0, 4).join('; ')}.`);
  }
  const famineCount = (world.burgs || []).filter((b) => b.foodSecurity === 'FAMINE').length;
  if (famineCount > 0) {
    flashpoints.push(`**Acute Food Shortages**: ${plural(famineCount, 'burg')} ${famineCount === 1 ? 'faces' : 'face'} famine-tier rationing, risking bread riots.`);
  }
  const debtRisk = ctx.financialRows.filter((r) => r.isBankrupt || r.debtToGdpPct > 150);
  if (debtRisk.length > 0) {
    flashpoints.push(`**Sovereign Debt Overhang**: ${debtRisk.slice(0, 4).map((d) => linkRealm(d.realm)).join(', ')} carry elevated solvency risk.`);
  }
  if (flashpoints.length === 0) {
    flashpoints.push(`Borders hold in uneasy equilibrium entering Year ${curYear + 1} AC, with wealthy powers consolidating bourses and succession lines.`);
  }

  const topRanked = ctx.financialRows[0]?.realm;
  const closingLead = voiceFraming(ctx.voice, {
    royal_chronicler: `### Strategic Horizon Entering Year ${curYear + 1} AC\nStanding atop the comparative ledger at **Year ${curYear} AC**, ${topRanked ? linkRealm(topRanked) : 'the leading power'} sets the continental measure—yet history rarely lets any first-ranked throne rest unchallenged while truces tick down and border fortresses repair cracked walls.`,
    spymaster_dossier: `### Horizon Assessment (${curYear + 1} AC)\nRankings invite hubris; debt ratios, starvation pockets, and expiring truces invite crises. Beneath the numbers below lie the exact seams where alliances will fracture in the next five years.`,
    guild_almanac: `### Capital & Caravan Outlook (${curYear + 1} AC)\nUnderwriters and merchant factors enter **Year ${curYear + 1} AC** balancing sovereign credit risk against high-volume customs hubs across **${plural(ctx.financialRows.length, 'reporting realm')}**.`,
    dm_gazetteer: `### Where Your Next Chapter Begins\nUse the flashpoints below as your immediate campaign compass: expiring truces trigger fresh mobilization, famine seats spark escort drama, and debt-ridden crowns hire bold opportunists without asking questions.`,
  });

  return makeFolio(
    20,
    'closing_scorecard',
    'Closing Continental Scorecard & Strategic Outlook',
    `Comparative ranking of ${ctx.financialRows.length} realms and strategic flashpoints entering Year ${curYear + 1} AC.`,
    `${closingLead}\n\n### Final Comparative Scorecard (Year ${curYear} AC)\n${scorecardTable}\n\n### Strategic Flashpoints Entering Year ${curYear + 1} AC\n${flashpoints.map((f) => `- ${f}`).join('\n')}\n\n### Archivist's Colophon\nCompiled over **${ctx.spanLabel}** (${plural(ctx.spanYears, 'simulated year')}) directly from live treasury ledgers, garrison rolls, council logs, judicial dockets, and treaty archives of **${world.settings?.name || 'the Known World'}**.`,
    {
      epigraph: epigraphFor(ctx, 20),
      tags: ['Scorecard', 'Outlook', 'Colophon'],
    }
  );
}

// ============================================================================
// PUBLIC BUILDER: RETURNS ALL 20 COHESIVE FOLIOS
// ============================================================================

export function buildExpandedSummaryChronicleChapters(
  world: WorldState,
  voice: CompendiumVoice,
  options: SummaryChronicleOptions | undefined,
  eras: HistoricalEraCluster[],
  playerSafe: boolean
): CompendiumChapter[] {
  const ctx = buildChronicleContext(world, voice, options, eras, playerSafe);

  return [
    buildFolio01ExecutiveAudit(ctx),
    buildFolio02BalanceSheets(ctx),
    buildFolio03Demographics(ctx),
    buildFolio04TradeAndGuilds(ctx),
    buildFolio05Infrastructure(ctx),
    buildFolio06GeopoliticsAndBorders(ctx),
    buildFolio07EpochalSynthesis(ctx),
    buildFolio08GreatPowers(ctx),
    buildFolio09SecondaryPowers(ctx),
    buildFolio10WarsPart1(ctx),
    buildFolio11WarsPart2AndActive(ctx),
    buildFolio12BattlesAndSieges(ctx),
    buildFolio13CivilWarsAndUnrest(ctx),
    buildFolio14SuccessionsAndCoups(ctx),
    buildFolio15DynastiesAndExtinctions(ctx),
    buildFolio16JusticeAndTrials(ctx),
    buildFolio17IntrigueAndDiplomacy(ctx),
    buildFolio18CouncilsAndLaws(ctx),
    buildFolio19FaithCulturesSagas(ctx),
    buildFolio20ClosingScorecard(ctx),
  ];
}