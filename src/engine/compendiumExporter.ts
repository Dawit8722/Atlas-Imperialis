import { jsPDF } from 'jspdf';
import type { LoreEntity, WorldState } from '../types/world';
import type {
  CompiledCompendiumBook,
  CompendiumChapter,
  CompendiumExportOptions,
  CompendiumExportPlateMode,
  CompendiumExportPresetId,
  CompendiumExportStats,
  CompendiumPlate,
  CompendiumVolumeId,
} from '../types/compendium';
import { resolveCompendiumPlate } from './compendiumPlates';
import { COMPENDIUM_VOICE_META, resolveCrossLinkTargetId } from './narrativeCompendiumEngine';

const RASTER_PLATE_TYPES = new Set<CompendiumPlate['type']>(['region_map', 'city_plan']);

export function isRasterCompendiumPlate(plate: CompendiumPlate): boolean {
  return RASTER_PLATE_TYPES.has(plate.type);
}

export function formatExportByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.max(1, Math.round(kb))} KB`;
  const mb = kb / 1024;
  return `${mb >= 10 ? mb.toFixed(0) : mb.toFixed(1)} MB`;
}

export function getDefaultCompendiumExportOptions(
  book: CompiledCompendiumBook,
  activeChapterId?: string
): CompendiumExportOptions {
  return {
    scope: 'custom_volumes',
    activeChapterId: activeChapterId || book.chapters[0]?.id,
    includedVolumes: book.volumes
      .filter((v) => (book.chaptersByVolume[v.id]?.length || 0) > 0)
      .map((v) => v.id),
    notableEntitiesOnly: false,
    plateMode: book.config.includeVisualPlates ? 'all' : 'none',
    includeBacklinks: true,
    includeSpoilers: !book.config.playerSafeMode,
  };
}

export function getCompendiumExportPreset(
  preset: CompendiumExportPresetId,
  book: CompiledCompendiumBook,
  activeChapterId?: string
): CompendiumExportOptions {
  const allVolumes = book.volumes
    .filter((v) => (book.chaptersByVolume[v.id]?.length || 0) > 0)
    .map((v) => v.id);

  switch (preset) {
    case 'lightweight':
      return {
        scope: 'custom_volumes',
        activeChapterId: activeChapterId || book.chapters[0]?.id,
        includedVolumes: allVolumes,
        notableEntitiesOnly: true,
        plateMode: 'vectors_only',
        includeBacklinks: true,
        includeSpoilers: !book.config.playerSafeMode,
      };
    case 'text_only':
      return {
        scope: 'custom_volumes',
        activeChapterId: activeChapterId || book.chapters[0]?.id,
        includedVolumes: allVolumes,
        notableEntitiesOnly: false,
        plateMode: 'none',
        includeBacklinks: false,
        includeSpoilers: !book.config.playerSafeMode,
      };
    case 'summary_chronicle_20p':
      return {
        scope: 'custom_volumes',
        activeChapterId: activeChapterId || book.chapters[0]?.id,
        includedVolumes: ['summary_chronicle'],
        notableEntitiesOnly: false,
        plateMode: 'vectors_only',
        includeBacklinks: false,
        includeSpoilers: !book.config.playerSafeMode,
      };
    case 'active_chapter':
      return {
        scope: 'active_chapter',
        activeChapterId: activeChapterId || book.chapters[0]?.id,
        includedVolumes: allVolumes,
        notableEntitiesOnly: false,
        plateMode: 'all',
        includeBacklinks: true,
        includeSpoilers: !book.config.playerSafeMode,
      };
    case 'full':
    default:
      return {
        scope: 'custom_volumes',
        activeChapterId: activeChapterId || book.chapters[0]?.id,
        includedVolumes: allVolumes,
        notableEntitiesOnly: false,
        plateMode: 'all',
        includeBacklinks: true,
        includeSpoilers: !book.config.playerSafeMode,
      };
  }
}

interface NotableEntityLookup {
  charById: Map<string, WorldState['characters'][number]>;
  burgById: Map<string, WorldState['burgs'][number]>;
  topBurgIds: Set<string>;
  sagaIds: Set<string>;
  warActorIds: Set<string>;
  warCommanderNames: Set<string>;
  realmRulerIds: Set<string>;
}

function buildNotableEntityLookup(world: WorldState): NotableEntityLookup {
  const charById = new Map((world.characters || []).map((c) => [c.id, c]));
  const burgs = world.burgs || [];
  const burgById = new Map(burgs.map((b) => [b.id, b]));
  const topBurgIds = new Set(
    [...burgs]
      .sort((a, b) => (b.population || 0) - (a.population || 0))
      .slice(0, 35)
      .map((b) => b.id)
  );
  const sagaIds = new Set<string>();
  for (const s of world.sagas || []) {
    if (s.locationBurgId) sagaIds.add(s.locationBurgId);
    if (s.protagonistId) sagaIds.add(s.protagonistId);
  }
  const warActorIds = new Set<string>();
  const warCommanderNames = new Set<string>();
  for (const ev of world.history || []) {
    if (ev.warRecord?.attackerLeaderName) {
      warCommanderNames.add(ev.warRecord.attackerLeaderName.toLowerCase());
    }
    if (ev.warRecord?.defenderLeaderName) {
      warCommanderNames.add(ev.warRecord.defenderLeaderName.toLowerCase());
    }
    if (ev.primaryActorId) warActorIds.add(ev.primaryActorId);
    if (ev.secondaryActorId) warActorIds.add(ev.secondaryActorId);
  }
  const realmRulerIds = new Set<string>();
  for (const r of world.realms || []) {
    if (r.rulerId) realmRulerIds.add(r.rulerId);
  }
  return {
    charById,
    burgById,
    topBurgIds,
    sagaIds,
    warActorIds,
    warCommanderNames,
    realmRulerIds,
  };
}

function isNotableChapter(ch: CompendiumChapter, lookup: NotableEntityLookup): boolean {
  if (ch.isLocked && !ch.isSynthesized) return true;
  if (
    ch.volumeId === 'genesis' ||
    ch.volumeId === 'realms' ||
    ch.volumeId === 'eras' ||
    ch.volumeId === 'tales' ||
    ch.volumeId === 'fiction' ||
    ch.volumeId === 'summary_chronicle'
  ) {
    return true;
  }

  if (ch.volumeId === 'houses') {
    if (ch.characterId && !ch.tags.includes('House')) {
      const char = lookup.charById.get(ch.characterId);
      if (!char) return true;
      if (
        lookup.realmRulerIds.has(char.id) ||
        lookup.sagaIds.has(char.id) ||
        lookup.warActorIds.has(char.id) ||
        (char.name && lookup.warCommanderNames.has(char.name.toLowerCase()))
      ) {
        return true;
      }
      if (
        char.role === 'Monarch' ||
        char.role === 'Crown Heir' ||
        char.role === 'Vassal Duke' ||
        char.role === 'Chancellor' ||
        char.role === 'Marshal' ||
        char.role === 'Steward' ||
        char.role === 'Spymaster'
      ) {
        return true;
      }
      if (char.title && /\b(king|queen|emperor|empress|grand duke|archduke|prince|princess)\b/i.test(char.title)) {
        return true;
      }
      return false;
    }

    const tierTag = ch.tags.find((t) =>
      /royal|imperial|great|sovereign|ducal|major/i.test(t)
    );
    return Boolean(tierTag) || (ch.characterId ? lookup.realmRulerIds.has(ch.characterId) : false);
  }

  if (ch.volumeId === 'settlements') {
    if (!ch.burgId) return true;
    const burg = lookup.burgById.get(ch.burgId);
    if (!burg) return true;
    return (
      Boolean(burg.isCapital) ||
      Boolean(burg.isHolySite) ||
      burg.tier === 'citadel' ||
      burg.tier === 'metropolis' ||
      burg.tier === 'port' ||
      (burg.population || 0) >= 4500 ||
      lookup.topBurgIds.has(burg.id) ||
      lookup.sagaIds.has(burg.id)
    );
  }

  return true;
}

function filterPlatesByMode(
  plates: CompendiumPlate[],
  plateMode: CompendiumExportPlateMode
): CompendiumPlate[] {
  if (plateMode === 'none') return [];
  if (plateMode === 'vectors_only') {
    return plates.filter((p) => !isRasterCompendiumPlate(p));
  }
  return plates;
}

export function filterBookForExport(
  world: WorldState,
  book: CompiledCompendiumBook,
  partialOptions?: Partial<CompendiumExportOptions>
): CompiledCompendiumBook {
  if (!partialOptions) return book;

  const opts: CompendiumExportOptions = {
    ...getDefaultCompendiumExportOptions(book, partialOptions.activeChapterId),
    ...partialOptions,
  };

  const allowedVolumes = new Set<CompendiumVolumeId>(opts.includedVolumes);
  let selectedChapters: CompendiumChapter[];

  if (opts.scope === 'active_chapter') {
    const target =
      (opts.activeChapterId
        ? book.chapters.find((c) => c.id === opts.activeChapterId)
        : undefined) || book.chapters[0];
    selectedChapters = target ? [target] : [];
  } else {
    const lookup = opts.notableEntitiesOnly ? buildNotableEntityLookup(world) : null;
    selectedChapters = book.chapters.filter((ch) => {
      if (!allowedVolumes.has(ch.volumeId)) return false;
      if (lookup && !isNotableChapter(ch, lookup)) return false;
      return true;
    });
  }

  const includedIds = new Set(selectedChapters.map((c) => c.id));
  const keepSpoilers = opts.includeSpoilers && !book.config.playerSafeMode;

  const transformedChapters: CompendiumChapter[] = selectedChapters.map((ch) => ({
    ...ch,
    plates: filterPlatesByMode(ch.plates, opts.plateMode),
    backlinks: opts.includeBacklinks
      ? ch.backlinks.filter((bl) => includedIds.has(bl.sourceId))
      : [],
    spoilerBlocks: keepSpoilers ? ch.spoilerBlocks : undefined,
  }));

  const chaptersByVolume: Record<CompendiumVolumeId, CompendiumChapter[]> = {
    genesis: [],
    realms: [],
    houses: [],
    settlements: [],
    eras: [],
    tales: [],
    fiction: [],
    summary_chronicle: [],
  };
  for (const ch of transformedChapters) {
    chaptersByVolume[ch.volumeId].push(ch);
  }

  return {
    ...book,
    config: {
      ...book.config,
      includeVisualPlates: opts.plateMode !== 'none',
      playerSafeMode: book.config.playerSafeMode || !opts.includeSpoilers,
    },
    chapters: transformedChapters,
    chaptersByVolume,
  };
}

export function estimateCompendiumExportStats(
  world: WorldState,
  book: CompiledCompendiumBook,
  partialOptions?: Partial<CompendiumExportOptions>
): CompendiumExportStats {
  const filtered = filterBookForExport(world, book, partialOptions);
  let rasterPlateCount = 0;
  let vectorPlateCount = 0;
  let rawTextBytes = 0;
  const uniqueVectorKeys = new Set<string>();
  const activeVolumes = new Set<CompendiumVolumeId>();

  for (const ch of filtered.chapters) {
    activeVolumes.add(ch.volumeId);
    rawTextBytes +=
      (ch.name?.length || 0) +
      (ch.summary?.length || 0) +
      (ch.body_markdown?.length || 0) +
      (ch.epigraph?.length || 0) +
      ch.backlinks.length * 40;
    if (ch.spoilerBlocks && !filtered.config.playerSafeMode) {
      for (const sp of ch.spoilerBlocks) {
        rawTextBytes += (sp.title?.length || 0) + (sp.markdown?.length || 0);
      }
    }
    if (filtered.config.includeVisualPlates) {
      for (const pl of ch.plates) {
        if (isRasterCompendiumPlate(pl)) {
          rasterPlateCount += 1;
        } else {
          vectorPlateCount += 1;
          uniqueVectorKeys.add(`${pl.type}:${pl.targetId}`);
        }
      }
    }
  }

  const chapterCount = filtered.chapters.length;
  const totalPlates = rasterPlateCount + vectorPlateCount;
  const uniqueVectorCount = uniqueVectorKeys.size;

  const markdownBytes = Math.round(rawTextBytes * 1.04 + 1_200);
  const jsonBytes = Math.round(rawTextBytes * 1.35 + chapterCount * 320 + filtered.eras.length * 900);
  const htmlBytes = Math.round(
    rawTextBytes * 1.45 +
      chapterCount * 420 +
      rasterPlateCount * 285_000 +
      vectorPlateCount * 5_500 +
      8_500
  );
  const obsidianBytes = Math.round(
    rawTextBytes * 0.42 +
      chapterCount * 280 +
      rasterPlateCount * 235_000 +
      vectorPlateCount * 2_400 +
      2_000
  );
  const pdfBytes = Math.round(
    rawTextBytes * 0.65 +
      chapterCount * 1_400 +
      rasterPlateCount * 250_000 +
      uniqueVectorCount * 28_000 +
      25_000
  );

  return {
    totalChapters: book.chapters.length,
    selectedChapters: chapterCount,
    selectedVolumesCount: activeVolumes.size,
    totalPlates,
    rasterPlateCount,
    vectorPlateCount,
    estimatedBytesByFormat: {
      pdf: pdfBytes,
      html: htmlBytes,
      obsidian: obsidianBytes,
      markdown: markdownBytes,
      json: jsonBytes,
    },
  };
}

export const WEASYPRINT_CSS = `
@page { size: A4; margin: 2.2cm 2cm; }
body {
  font-family: 'Georgia', 'Lora', serif;
  line-height: 1.72;
  color: #1c1917;
  background: #fbf9f5;
  margin: 0;
  padding: 0;
}
.book-cover {
  text-align: center;
  padding: 3.5rem 2rem;
  border-bottom: 2px solid #78350f;
  margin-bottom: 2.5rem;
}
.book-cover h1 {
  font-size: 26pt;
  color: #1c1917;
  margin: 0 0 0.5rem 0;
  letter-spacing: 0.04em;
}
.book-cover .subtitle {
  font-style: italic;
  color: #57534e;
  font-size: 11.5pt;
  margin-bottom: 1rem;
}
.book-cover .meta {
  font-family: system-ui, sans-serif;
  font-size: 8.5pt;
  text-transform: uppercase;
  letter-spacing: 0.14em;
  color: #78350f;
}
.toc-page {
  page-break-after: always;
  break-after: page;
  margin-bottom: 2rem;
}
.toc-volume {
  font-family: system-ui, sans-serif;
  font-size: 9pt;
  text-transform: uppercase;
  letter-spacing: 0.12em;
  color: #78350f;
  margin: 1.2rem 0 0.4rem;
  border-bottom: 1px solid #d6cebe;
  padding-bottom: 0.2rem;
}
.toc-list {
  list-style: none;
  margin: 0;
  padding: 0;
}
.toc-list li {
  font-size: 10pt;
  margin: 0.25rem 0;
}
.volume-divider {
  page-break-before: always;
  break-before: page;
  border-bottom: 1px solid #d6cebe;
  padding-bottom: 0.8rem;
  margin-bottom: 1.8rem;
}
.volume-kicker {
  font-family: system-ui, sans-serif;
  font-size: 8.5pt;
  text-transform: uppercase;
  letter-spacing: 0.16em;
  color: #78350f;
}
.pdf-chapter {
  margin-bottom: 2.4em;
  border-bottom: 1px solid #e7e0d2;
  padding-bottom: 1.8em;
}
.category-tag {
  font-family: system-ui, sans-serif;
  font-size: 8pt;
  text-transform: uppercase;
  color: #78716c;
  display: block;
  margin-bottom: 0.35em;
  letter-spacing: 0.1em;
}
h2, h3 { break-after: avoid; page-break-after: avoid; }
h2 { color: #1c1917; font-size: 17pt; margin: 0.15em 0 0.35em; }
h3 { color: #44403c; font-size: 11.5pt; margin: 1.1em 0 0.35em; border-bottom: 1px solid #ece5d8; padding-bottom: 0.15em; }
p.summary { font-style: italic; color: #57534e; margin-bottom: 0.9em; }
.epigraph, blockquote {
  margin: 0.9em 0 1.2em;
  padding: 0.7em 1.1em;
  border-top: 1px solid #d6cebe;
  border-bottom: 1px solid #d6cebe;
  font-style: italic;
  color: #44403c;
  font-size: 10pt;
}
blockquote {
  border-top: none;
  border-bottom: none;
  border-left: 3px solid #78350f;
  background: #f7f4ee;
}
.entity-body > p:first-of-type::first-letter {
  font-size: 2.8em;
  font-weight: bold;
  float: left;
  line-height: 0.9;
  margin: 0.08em 0.18em 0 0;
  color: #78350f;
}
.plates-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 1rem;
  margin: 1.1rem 0;
  break-inside: avoid;
}
.plate-figure {
  border: 1px solid #d6cebe;
  background: #f7f4ee;
  padding: 0.65rem;
  margin: 0;
  max-width: 100%;
  break-inside: avoid;
}
.plate-figure img,
.plate-figure svg {
  display: block;
  max-width: 100%;
  height: auto;
  margin: 0 auto;
}
.plate-caption {
  font-size: 8.5pt;
  font-style: italic;
  color: #57534e;
  margin-top: 0.45rem;
  text-align: center;
}
.wikilink {
  color: #9a3412;
  text-decoration: underline;
  text-decoration-style: dotted;
}
.backlinks {
  margin-top: 1rem;
  padding-top: 0.6rem;
  border-top: 1px dashed #d6cebe;
  font-size: 8.5pt;
  color: #57534e;
}
table { width: 100%; border-collapse: collapse; margin: 1em 0; }
tr { break-inside: avoid; page-break-inside: avoid; }
th, td { border: 1px solid #d6cebe; padding: 6px 10px; text-align: left; font-size: 9pt; }
th { background-color: #f4efe4; }
ul, ol { margin-left: 1.5em; margin-bottom: 1em; }
li { margin-bottom: 0.3em; }
`;

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function renderInlineFormatting(text: string, chapters?: CompendiumChapter[]): string {
  let out = escapeHtml(text);
  out = out.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/\*(.*?)\*/g, '<em>$1</em>');
  if (chapters) {
    out = out.replace(/\[\[([^\]]+)\]\]/g, (_m, rawInner: string) => {
      const pipeIdx = rawInner.indexOf('|');
      const targetKey = pipeIdx >= 0 ? rawInner.slice(0, pipeIdx).trim() : rawInner.trim();
      const displayLabel = pipeIdx >= 0 ? rawInner.slice(pipeIdx + 1).trim() : rawInner.trim();
      const targetId = resolveCrossLinkTargetId(targetKey, chapters);
      if (targetId) {
        return `<a href="#chapter-${escapeHtml(targetId)}" class="wikilink" data-target="${escapeHtml(targetId)}">${escapeHtml(displayLabel)}</a>`;
      }
      return `<span class="wikilink">${escapeHtml(displayLabel)}</span>`;
    });
  } else {
    out = out.replace(/\[\[([^\]]+)\]\]/g, (_m, rawInner: string) => {
      const pipeIdx = rawInner.indexOf('|');
      const displayLabel = pipeIdx >= 0 ? rawInner.slice(pipeIdx + 1).trim() : rawInner.trim();
      return `<span class="wikilink">${escapeHtml(displayLabel)}</span>`;
    });
  }
  return out;
}

type TableAlignment = 'left' | 'right' | 'center';

function isMarkdownTableRow(line: string): boolean {
  const t = line.trim();
  return t.startsWith('|') && t.endsWith('|') && t.length >= 3;
}

function isMarkdownTableSeparator(line: string): boolean {
  const t = line.trim();
  return /^\|(?:\s*:?-{2,}:?\s*\|)+\s*$/.test(t);
}

function splitMarkdownTableRow(line: string): string[] {
  const trimmed = line.trim();
  const inner = trimmed.startsWith('|') ? trimmed.slice(1) : trimmed;
  const clean = inner.endsWith('|') ? inner.slice(0, -1) : inner;
  const cells: string[] = [];
  let cur = '';
  let bracketDepth = 0;
  for (let i = 0; i < clean.length; i++) {
    if (clean[i] === '\\' && clean[i + 1] === '|') {
      cur += '|';
      i++;
      continue;
    }
    if (clean[i] === '[' && clean[i + 1] === '[') {
      bracketDepth += 1;
      cur += '[[';
      i++;
      continue;
    }
    if (clean[i] === ']' && clean[i + 1] === ']' && bracketDepth > 0) {
      bracketDepth -= 1;
      cur += ']]';
      i++;
      continue;
    }
    if (clean[i] === '|' && bracketDepth === 0) {
      cells.push(cur.trim());
      cur = '';
      continue;
    }
    cur += clean[i];
  }
  cells.push(cur.trim());
  return cells;
}

function parseTableAlignments(sepLine: string | undefined, colCount: number): TableAlignment[] {
  if (!sepLine) return Array.from({ length: colCount }, () => 'left');
  const rawCols = splitMarkdownTableRow(sepLine);
  const out: TableAlignment[] = [];
  for (let i = 0; i < colCount; i++) {
    const token = (rawCols[i] || '').trim();
    const startsColon = token.startsWith(':');
    const endsColon = token.endsWith(':');
    if (startsColon && endsColon) out.push('center');
    else if (endsColon) out.push('right');
    else out.push('left');
  }
  return out;
}

function normalizeRowCells(cells: string[], colCount: number): string[] {
  if (cells.length === colCount) return cells;
  if (cells.length < colCount) {
    return [...cells, ...Array.from({ length: colCount - cells.length }, () => '—')];
  }
  return [...cells.slice(0, colCount - 1), cells.slice(colCount - 1).join(' | ')];
}

export function convertMarkdownToHtml(md: string, chapters?: CompendiumChapter[]): string {
  const lines = md.split('\n');
  const out: string[] = [];
  let inList = false;
  let tableBuf: string[] = [];

  const flushList = () => {
    if (inList) {
      out.push('</ul>');
      inList = false;
    }
  };
  const flushTable = () => {
    if (tableBuf.length === 0) return;
    const rawLines = tableBuf;
    tableBuf = [];

    const hasSep = rawLines.length >= 2 && isMarkdownTableSeparator(rawLines[1]);
    const headerCells = splitMarkdownTableRow(rawLines[0]);
    const colCount = headerCells.length;
    if (colCount === 0) return;

    const alignments = parseTableAlignments(hasSep ? rawLines[1] : undefined, colCount);
    const bodyRaw = (hasSep ? rawLines.slice(2) : rawLines.slice(1)).filter(
      (l) => !isMarkdownTableSeparator(l)
    );
    if (bodyRaw.length === 0) return;

    const thHtml = headerCells
      .map(
        (c, idx) =>
          `<th style="text-align:${alignments[idx]}">${renderInlineFormatting(c, chapters)}</th>`
      )
      .join('');
    const bodyRowsHtml = bodyRaw
      .map((rowLine) => {
        const rowCells = normalizeRowCells(splitMarkdownTableRow(rowLine), colCount);
        const tds = rowCells
          .map(
            (c, idx) =>
              `<td style="text-align:${alignments[idx]}">${renderInlineFormatting(c, chapters)}</td>`
          )
          .join('');
        return `<tr>${tds}</tr>`;
      })
      .join('');

    out.push(`<table><thead><tr>${thHtml}</tr></thead><tbody>${bodyRowsHtml}</tbody></table>`);
  };

  let paraBuf: string[] = [];
  const flushPara = () => {
    if (paraBuf.length > 0) {
      out.push(`<p>${renderInlineFormatting(paraBuf.join(' '), chapters)}</p>`);
      paraBuf = [];
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushPara();
      flushList();
      flushTable();
      continue;
    }
    if (isMarkdownTableRow(line)) {
      flushPara();
      flushList();
      tableBuf.push(line);
      continue;
    }
    flushTable();

    if (line.startsWith('#### ')) {
      flushPara();
      flushList();
      out.push(`<h4>${renderInlineFormatting(line.slice(5), chapters)}</h4>`);
    } else if (line.startsWith('### ')) {
      flushPara();
      flushList();
      out.push(`<h3>${renderInlineFormatting(line.slice(4), chapters)}</h3>`);
    } else if (line.startsWith('## ')) {
      flushPara();
      flushList();
      out.push(`<h2>${renderInlineFormatting(line.slice(3), chapters)}</h2>`);
    } else if (line.startsWith('# ')) {
      flushPara();
      flushList();
      out.push(`<h2>${renderInlineFormatting(line.slice(2), chapters)}</h2>`);
    } else if (line.startsWith('> ')) {
      flushPara();
      flushList();
      out.push(`<blockquote>${renderInlineFormatting(line.slice(2), chapters)}</blockquote>`);
    } else if (line.startsWith('- ') || line.startsWith('* ') || /^\d+\.\s/.test(line)) {
      flushPara();
      if (!inList) {
        inList = true;
        out.push('<ul>');
      }
      const content = line.replace(/^(?:- |\* |\d+\.\s)/, '');
      out.push(`<li>${renderInlineFormatting(content, chapters)}</li>`);
    } else {
      flushList();
      paraBuf.push(line);
    }
  }

  flushPara();
  flushList();
  flushTable();
  return out.join('\n');
}

/**
 * Interactive Offline HTML5 Codex Export:
 * - Self-contained single-file HTML5 manuscript with live sidebar search & TOC
 * - Clickable [[Cross-Links]] and Backlinks
 * - Embedded PNG Atlas/City Plan plates & inline SVG Heraldry/Pedigrees
 * - Collapsible Spoiler Boxes (automatically omitted in Player-Safe Edition)
 */
export function buildInteractiveCodexHTML(
  world: WorldState,
  book: CompiledCompendiumBook,
  exportOptions?: Partial<CompendiumExportOptions>
): string {
  const effectiveBook = exportOptions ? filterBookForExport(world, book, exportOptions) : book;
  const voiceLabel = COMPENDIUM_VOICE_META[effectiveBook.config.activeVoice].label;
  const sidebarVolumesHtml = effectiveBook.volumes
    .map((vol) => {
      const list = effectiveBook.chaptersByVolume[vol.id];
      if (list.length === 0) return '';
      const links = list
        .map(
          (ch) =>
            `<a href="#chapter-${escapeHtml(ch.id)}" class="nav-item" data-search="${escapeHtml(
              `${ch.name} ${ch.summary} ${ch.category}`.toLowerCase()
            )}">${escapeHtml(ch.name)}</a>`
        )
        .join('');
      return `<div class="nav-vol"><div class="nav-vol-title">${escapeHtml(vol.roman)}. ${escapeHtml(vol.title)}</div>${links}</div>`;
    })
    .join('');

  const chaptersHtml = effectiveBook.volumes
    .map((vol) => {
      const list = effectiveBook.chaptersByVolume[vol.id];
      if (list.length === 0) return '';
      const volHeader = `<section class="volume-divider"><span class="volume-kicker">Volume ${escapeHtml(
        vol.roman
      )}</span><h2>${escapeHtml(vol.title)}</h2><p class="summary">${escapeHtml(vol.subtitle)}</p></section>`;

      const articles = list
        .map((ch) => {
          const bodyHtml = convertMarkdownToHtml(ch.body_markdown, effectiveBook.chapters);
          const epigraphHtml = ch.epigraph
            ? `<div class="epigraph">${escapeHtml(ch.epigraph)}</div>`
            : '';

          let platesHtml = '';
          if (effectiveBook.config.includeVisualPlates && ch.plates.length > 0) {
            const items: string[] = [];
            for (const pl of ch.plates) {
              const rendered = resolveCompendiumPlate(world, pl);
              if (!rendered) continue;
              if (rendered.dataUrl) {
                const legendHtml =
                  rendered.legendItems && rendered.legendItems.length > 0
                    ? `<div class="plate-legend">${rendered.legendItems
                        .map((li) => `<span><strong>${li.number}.</strong> ${escapeHtml(li.title)}</span>`)
                        .join(' · ')}</div>`
                    : '';
                items.push(
                  `<figure class="plate-figure"><img src="${rendered.dataUrl}" alt="${escapeHtml(
                    rendered.caption
                  )}" />${legendHtml}<figcaption class="plate-caption">${escapeHtml(
                    rendered.caption
                  )}</figcaption></figure>`
                );
              } else if (rendered.svg) {
                items.push(
                  `<figure class="plate-figure">${rendered.svg}<figcaption class="plate-caption">${escapeHtml(
                    rendered.caption
                  )}${rendered.blazon ? ` — <em>${escapeHtml(rendered.blazon)}</em>` : ''}</figcaption></figure>`
                );
              }
            }
            if (items.length > 0) {
              platesHtml = `<div class="plates-grid">${items.join('')}</div>`;
            }
          }

          let spoilersHtml = '';
          if (!effectiveBook.config.playerSafeMode && ch.spoilerBlocks && ch.spoilerBlocks.length > 0) {
            spoilersHtml = ch.spoilerBlocks
              .map(
                (sp) =>
                  `<details class="spoiler-box"><summary>${escapeHtml(sp.title)}</summary><div>${convertMarkdownToHtml(
                    sp.markdown,
                    effectiveBook.chapters
                  )}</div></details>`
              )
              .join('');
          }

          const backlinksHtml =
            ch.backlinks.length > 0
              ? `<div class="backlinks"><strong>Referenced By:</strong> ${ch.backlinks
                  .map(
                    (bl) =>
                      `<a href="#chapter-${escapeHtml(bl.sourceId)}" class="wikilink">${escapeHtml(
                        bl.sourceName
                      )}</a>`
                  )
                  .join(' · ')}</div>`
              : '';

          return `<article id="chapter-${escapeHtml(ch.id)}" class="pdf-chapter">
            <span class="category-tag">${escapeHtml(ch.category)}</span>
            <h2>${escapeHtml(ch.name)}</h2>
            <p class="summary">${escapeHtml(ch.summary)}</p>
            ${epigraphHtml}
            ${platesHtml}
            <div class="entity-body">${bodyHtml}</div>
            ${spoilersHtml}
            ${backlinksHtml}
          </article>`;
        })
        .join('\n');

      return volHeader + articles;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(effectiveBook.config.bookTitle)}</title>
  <style>
    ${WEASYPRINT_CSS}
    * { box-sizing: border-box; }
    body { display: flex; min-height: 100vh; background: #efe9dc; }
    .codex-sidebar {
      width: 290px; flex-shrink: 0; background: #1c1917; color: #e7e5e4;
      padding: 1.25rem; position: sticky; top: 0; height: 100vh; overflow-y: auto;
      font-family: system-ui, sans-serif; border-right: 1px solid #44403c;
    }
    .codex-sidebar h1 { font-family: Georgia, serif; font-size: 13pt; color: #fde68a; margin: 0 0 0.25rem; text-align: left; }
    .codex-meta { font-size: 8pt; color: #a8a29e; margin-bottom: 1rem; }
    .codex-search {
      width: 100%; padding: 0.45rem 0.65rem; border-radius: 6px; border: 1px solid #44403c;
      background: #292524; color: #f5f5f4; font-size: 9pt; margin-bottom: 1rem;
    }
    .nav-vol { margin-bottom: 1rem; }
    .nav-vol-title { font-size: 7.5pt; text-transform: uppercase; letter-spacing: 0.12em; color: #d97706; margin-bottom: 0.35rem; font-weight: 700; }
    .nav-item {
      display: block; padding: 0.3rem 0.45rem; color: #d6d3d1; text-decoration: none;
      font-size: 8.5pt; border-radius: 4px; margin-bottom: 2px;
    }
    .nav-item:hover { background: #292524; color: #fef3c7; }
    .codex-main { flex: 1; padding: 2.5rem; overflow-y: auto; }
    .codex-sheet {
      max-width: 820px; margin: 0 auto; background: #fbf9f5; padding: 3rem 3.5rem;
      border: 1px solid #d6cebe; box-shadow: 0 12px 35px rgba(28, 25, 23, 0.14);
    }
    .plate-legend { font-family: system-ui, sans-serif; font-size: 8pt; color: #44403c; margin-top: 0.4rem; line-height: 1.45; }
    .spoiler-box {
      margin-top: 1rem; border: 1px solid #d6cebe; background: #f3ede1; padding: 0.65rem 0.9rem; font-size: 9.5pt;
    }
    .spoiler-box summary { cursor: pointer; font-weight: 600; color: #7c2d12; font-family: system-ui, sans-serif; font-size: 8.5pt; text-transform: uppercase; letter-spacing: 0.08em; }
    @media print {
      .codex-sidebar { display: none; }
      body { display: block; background: #fff; }
      .codex-main { padding: 0; }
      .codex-sheet { box-shadow: none; border: none; padding: 0; max-width: none; }
    }
    @media (max-width: 860px) {
      body { flex-direction: column; }
      .codex-sidebar { width: 100%; height: auto; position: static; }
      .codex-sheet { padding: 1.5rem; }
    }
  </style>
</head>
<body>
  <aside class="codex-sidebar">
    <h1>${escapeHtml(effectiveBook.config.bookTitle)}</h1>
    <div class="codex-meta">${escapeHtml(voiceLabel)} · ${
      effectiveBook.config.playerSafeMode ? 'Player-Safe Edition' : 'Full Edition'
    }</div>
    <input id="codexSearch" class="codex-search" type="search" placeholder="Filter chapters..." />
    <nav id="codexNav">${sidebarVolumesHtml}</nav>
  </aside>
  <main class="codex-main">
    <div class="codex-sheet">
      <div class="book-cover">
        <div class="meta">${escapeHtml(voiceLabel)} · Year ${world.currentYear} AC</div>
        <h1>${escapeHtml(effectiveBook.config.bookTitle)}</h1>
        <p class="subtitle">${escapeHtml(effectiveBook.config.subtitle)}</p>
        <div class="meta">${escapeHtml(effectiveBook.config.authorCredit)}</div>
      </div>
      ${chaptersHtml}
    </div>
  </main>
  <script>
    const input = document.getElementById('codexSearch');
    const items = Array.from(document.querySelectorAll('.nav-item'));
    if (input) {
      input.addEventListener('input', () => {
        const q = input.value.trim().toLowerCase();
        for (const el of items) {
          const hay = el.getAttribute('data-search') || '';
          el.style.display = !q || hay.includes(q) ? 'block' : 'none';
        }
      });
    }
  </script>
</body>
</html>`;
}

/**
 * Legacy-compatible single-argument HTML exporter for backwards callers.
 */
export function buildCompendiumHTML(entities: LoreEntity[]): string {
  const sortedEntities = [...entities].sort((a, b) => a.category.localeCompare(b.category));
  let chaptersHtml = '';
  for (const e of sortedEntities) {
    const formattedBody = convertMarkdownToHtml(e.body_markdown);
    chaptersHtml += `
    <div class="pdf-chapter">
        <span class="category-tag">${escapeHtml(e.category)}</span>
        <h2>${escapeHtml(e.name)}</h2>
        <p class="summary">${escapeHtml(e.summary)}</p>
        <div class="entity-body">${formattedBody}</div>
    </div>`;
  }
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Compendium of the Realm</title><style>${WEASYPRINT_CSS}</style></head>
<body><h1>Compendium of the Realm</h1>${chaptersHtml}</body></html>`;
}

export function buildCompiledCompendiumMarkdown(
  book: CompiledCompendiumBook,
  currentYear: number,
  world?: WorldState,
  exportOptions?: Partial<CompendiumExportOptions>
): string {
  const effectiveBook =
    exportOptions && world ? filterBookForExport(world, book, exportOptions) : book;
  const voiceLabel = COMPENDIUM_VOICE_META[effectiveBook.config.activeVoice].label;
  const parts: string[] = [
    `# ${effectiveBook.config.bookTitle}`,
    `*${effectiveBook.config.subtitle}*`,
    '',
    `**Compiled By**: ${effectiveBook.config.authorCredit}  `,
    `**Lens**: ${voiceLabel} | **Year**: ${currentYear} AC | **Edition**: ${
      effectiveBook.config.playerSafeMode ? 'Player-Safe' : 'Complete'
    }`,
    '',
    '---',
    '',
  ];

  for (const vol of effectiveBook.volumes) {
    const list = effectiveBook.chaptersByVolume[vol.id];
    if (list.length === 0) continue;
    parts.push(`# Volume ${vol.roman}: ${vol.title}`, `*${vol.subtitle}*`, '');
    for (const ch of list) {
      parts.push(`## ${ch.name}`, '');
      parts.push(`**[${ch.category}]** *${ch.summary}*`, '');
      if (ch.epigraph) {
        parts.push(`> ${ch.epigraph}`, '');
      }
      parts.push(ch.body_markdown, '');
      if (
        !effectiveBook.config.playerSafeMode &&
        ch.spoilerBlocks &&
        ch.spoilerBlocks.length > 0
      ) {
        for (const sp of ch.spoilerBlocks) {
          parts.push(`> **${sp.title}**`, `> ${sp.markdown.replace(/\n/g, '\n> ')}`, '');
        }
      }
      if (ch.backlinks.length > 0) {
        parts.push(`*Referenced by: ${ch.backlinks.map((b) => `[[${b.sourceName}]]`).join(', ')}*`, '');
      }
      parts.push('---', '');
    }
  }
  return parts.join('\n');
}

export function buildCompendiumMarkdown(entities: LoreEntity[], currentYear: number): string {
  const sortedEntities = [...entities].sort((a, b) => a.category.localeCompare(b.category));
  let md = `# Compendium of the Realm\n\n*Compiled in Year ${currentYear} of the Sovereign Era*\n\n---\n\n`;
  let currentCat = '';
  for (const e of sortedEntities) {
    if (e.category !== currentCat) {
      currentCat = e.category;
      md += `\n# Category: ${currentCat}\n\n`;
    }
    md += `## ${e.name}\n\n**[${e.category}]** *${e.summary}*\n\n${e.body_markdown}\n\n---\n\n`;
  }
  return md;
}

export function generatePythonExporterScript(entities: LoreEntity[]): string {
  const jsonPayload = JSON.stringify(entities, null, 2);
  return `# Standalone Python Exporter Script
# Run via: pip install weasyprint
# python export_realm.py

import json
from weasyprint import HTML, CSS

entities = ${jsonPayload}

html_content = "<h1>The Imperial Scriptorium</h1>"
for e in sorted(entities, key=lambda x: (x.get("chapterOrder", 999), x["category"])):
    html_content += f"""
    <div class="pdf-chapter">
        <span class="category-tag">{e['category']}</span>
        <h2>{e['name']}</h2>
        <p>{e['summary']}</p>
        <div>{e['body_markdown'].replace('\\n', '<br/>')}</div>
    </div>
    """

pdf_css = CSS(string="""
    @page { size: A4; margin: 2cm; }
    body { font-family: 'Georgia', serif; line-height: 1.6; }
    h1 { text-align: center; color: #2c3e50; }
    .pdf-chapter { page-break-inside: avoid; margin-bottom: 2em; border-bottom: 1px solid #ccc; }
    .category-tag { font-size: 0.8em; text-transform: uppercase; color: #7f8c8d; }
""")

HTML(string=html_content).write_pdf("WorldLoreBook.pdf", stylesheets=[pdf_css])
print("Successfully generated WorldLoreBook.pdf!")
`;
}

export function downloadTextFile(filename: string, content: string, mimeType = 'text/plain') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function sanitizePdfTextKeepSpaces(raw: string): string {
  return (raw || '')
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/\.[ \t]*[\u2013\u2014][ \t]+/g, '. ')
    .replace(/[\u2013\u2014]/g, ' - ')
    .replace(/\u2026/g, '...')
    // Keep Latin-1 middle dot '\u00B7' (0xB7); normalize '\u2022' bullet to middle dot
    .replace(/\u2022/g, '\u00B7')
    .replace(/\u00D7/g, 'x')
    .replace(/[\u2192\u279C]/g, '->')
    .replace(/[\u2190]/g, '<-')
    .replace(/\u00A0/g, ' ')
    // Strip characters outside printable Latin-1 range so standard jsPDF fonts render cleanly
    .replace(/[^\x09\x0A\x0D\x20-\xFF]/g, '');
}

function sanitizePdfText(raw: string): string {
  return sanitizePdfTextKeepSpaces(raw)
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function unwrapLinksAndCode(raw: string): string {
  let out = raw || '';
  out = out.replace(/\[\[([^\]]+)\]\]/g, (_m, inner: string) => {
    const idx = inner.indexOf('|');
    return idx >= 0 ? inner.slice(idx + 1).trim() : inner.trim();
  });
  out = out.replace(/`([^`]+)`/g, '$1');
  return out;
}

function stripLinksAndInlineMarkdown(raw: string): string {
  let out = unwrapLinksAndCode(raw);
  out = out.replace(/\*\*(.*?)\*\*/g, '$1');
  out = out.replace(/\*(.*?)\*/g, '$1');
  return sanitizePdfText(out);
}

type PdfInlineFontStyle = 'normal' | 'bold' | 'italic';

interface PdfInlineToken {
  text: string;
  style: PdfInlineFontStyle;
}

function parseInlinePdfSegments(raw: string): PdfInlineToken[] {
  const unwrapped = unwrapLinksAndCode(raw);
  const parts = unwrapped.split(/(\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g);
  const tokens: PdfInlineToken[] = [];
  for (const part of parts) {
    if (!part) continue;
    let style: PdfInlineFontStyle = 'normal';
    let inner = part;
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      style = 'bold';
      inner = part.slice(2, -2);
    } else if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      style = 'italic';
      inner = part.slice(1, -1);
    }
    const clean = sanitizePdfTextKeepSpaces(inner).replace(/[ \t]{2,}/g, ' ');
    if (clean) {
      tokens.push({ text: clean, style });
    }
  }
  return tokens;
}

interface RasterizedSvgPlate {
  dataUrl: string;
  aspect: number;
}

function parseSvgDimensions(svg: string): { width: number; height: number } {
  const vbMatch = svg.match(/viewBox\s*=\s*["']\s*[\d.-]+\s+[\d.-]+\s+([\d.]+)\s+([\d.]+)\s*["']/i);
  if (vbMatch) {
    const w = Number(vbMatch[1]);
    const h = Number(vbMatch[2]);
    if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
      return { width: w, height: h };
    }
  }
  const wMatch = svg.match(/\bwidth\s*=\s*["']([\d.]+)/i);
  const hMatch = svg.match(/\bheight\s*=\s*["']([\d.]+)/i);
  const w = wMatch ? Number(wMatch[1]) : 560;
  const h = hMatch ? Number(hMatch[1]) : 220;
  return {
    width: Number.isFinite(w) && w > 0 ? w : 560,
    height: Number.isFinite(h) && h > 0 ? h : 220,
  };
}

let sharedRasterCanvas: HTMLCanvasElement | null = null;
let sharedRasterCtx: CanvasRenderingContext2D | null = null;

function getSharedRasterSurface(outW: number, outH: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} | null {
  if (typeof document === 'undefined') return null;
  if (!sharedRasterCanvas) {
    sharedRasterCanvas = document.createElement('canvas');
    sharedRasterCtx = sharedRasterCanvas.getContext('2d');
  }
  if (!sharedRasterCtx) return null;
  if (sharedRasterCanvas.width !== outW) sharedRasterCanvas.width = outW;
  if (sharedRasterCanvas.height !== outH) sharedRasterCanvas.height = outH;
  return { canvas: sharedRasterCanvas, ctx: sharedRasterCtx };
}

async function rasterizeSvgToPng(svg: string): Promise<RasterizedSvgPlate | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return null;
  const { width, height } = parseSvgDimensions(svg);
  const aspect = Math.max(0.4, Math.min(3.4, width / Math.max(1, height)));
  const scale = Math.min(1.45, Math.max(1.05, 680 / width));
  const outW = Math.max(1, Math.round(width * scale));
  const outH = Math.max(1, Math.round(height * scale));

  const normalizedSvg = svg.includes('xmlns=')
    ? svg
    : svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  const dataUri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(normalizedSvg)}`;

  return new Promise<RasterizedSvgPlate | null>((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, 1800);

    img.onload = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        const surface = getSharedRasterSurface(outW, outH);
        if (!surface) {
          resolve(null);
          return;
        }
        surface.ctx.fillStyle = '#fbf9f5';
        surface.ctx.fillRect(0, 0, outW, outH);
        surface.ctx.drawImage(img, 0, 0, outW, outH);
        resolve({ dataUrl: surface.canvas.toDataURL('image/jpeg', 0.8), aspect });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(null);
    };
    img.src = dataUri;
  });
}

type ResolvedPlateCache = Map<string, ReturnType<typeof resolveCompendiumPlate>>;

export function buildCompendiumPdfDocument(
  world: WorldState,
  book: CompiledCompendiumBook,
  includeVisualPlates = Boolean(book.config?.includeVisualPlates),
  preRasterizedSvgPlates?: Map<string, RasterizedSvgPlate>,
  exportOptions?: Partial<CompendiumExportOptions>,
  resolvedPlateCache?: ResolvedPlateCache
): { pdf: jsPDF; pageCount: number; filename: string } {
  const effectiveBook = exportOptions ? filterBookForExport(world, book, exportOptions) : book;
  const effectiveIncludePlates = exportOptions
    ? effectiveBook.config.includeVisualPlates
    : includeVisualPlates;
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  let curFont = '';
  let curSize = -1;
  let curColor = '';
  const textWidthCache = new Map<string, number>();
  const getCachedTextWidth = (text: string): number => {
    if (!text) return 0;
    const cacheKey = `${curFont}|${curSize}|${text}`;
    const hit = textWidthCache.get(cacheKey);
    if (hit !== undefined) return hit;
    const w = pdf.getTextWidth(text);
    if (textWidthCache.size < 12000) {
      textWidthCache.set(cacheKey, w);
    }
    return w;
  };
  const setPdfTextStyle = (font: string, style: string, size: number, r: number, g: number, b: number) => {
    const fk = `${font}|${style}`;
    if (curFont !== fk) {
      pdf.setFont(font, style);
      curFont = fk;
    }
    if (curSize !== size) {
      pdf.setFontSize(size);
      curSize = size;
    }
    const ck = `${r},${g},${b}`;
    if (curColor !== ck) {
      pdf.setTextColor(r, g, b);
      curColor = ck;
    }
  };

  const pageW = 210;
  const pageH = 297;
  const marginL = 18;
  const marginR = 18;
  const marginTop = 22;
  const marginBottom = 20;
  const contentW = pageW - marginL - marginR;
  const maxY = pageH - marginBottom;

  const year = world.currentYear || 1042;
  const voiceLabel = sanitizePdfText(COMPENDIUM_VOICE_META[effectiveBook.config.activeVoice].label);
  const editionLabel = effectiveBook.config.playerSafeMode ? 'Player-Safe Edition' : 'Complete Imperial Edition';
  const titleText = sanitizePdfText(effectiveBook.config.bookTitle || 'Imperial Scriptorium');
  const subtitleText = sanitizePdfText(effectiveBook.config.subtitle || 'Chronicles & Gazetteer of the Known World');
  const authorText = sanitizePdfText(effectiveBook.config.authorCredit || 'Imperial Chancery');

  const nonEmptyVolumes = effectiveBook.volumes.filter(
    (v) => (effectiveBook.chaptersByVolume[v.id]?.length || 0) > 0
  );
  const chapterCount = effectiveBook.chapters.length;
  const volumeCount = nonEmptyVolumes.length;

  // 1. Cover Page
  pdf.setFillColor(251, 249, 245);
  pdf.rect(0, 0, pageW, pageH, 'F');
  pdf.setDrawColor(120, 53, 15);
  pdf.setLineWidth(0.7);
  pdf.rect(14, 14, pageW - 28, pageH - 28);
  pdf.setLineWidth(0.25);
  pdf.rect(16.5, 16.5, pageW - 33, pageH - 33);

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9);
  pdf.setTextColor(120, 53, 15);
  pdf.text(`${voiceLabel.toUpperCase()}  |  YEAR ${year} AC`, pageW / 2, 72, { align: 'center' });

  pdf.setFont('times', 'bold');
  pdf.setFontSize(26);
  pdf.setTextColor(28, 25, 23);
  const titleLines = pdf.splitTextToSize(titleText, contentW - 20) as string[];
  pdf.text(titleLines, pageW / 2, 98, { align: 'center', lineHeightFactor: 1.25 });

  const afterTitleY = 98 + titleLines.length * 11;
  pdf.setDrawColor(120, 53, 15);
  pdf.setLineWidth(0.5);
  pdf.line(marginL + 35, afterTitleY + 4, pageW - marginR - 35, afterTitleY + 4);

  pdf.setFont('times', 'italic');
  pdf.setFontSize(13);
  pdf.setTextColor(87, 83, 78);
  const subLines = pdf.splitTextToSize(subtitleText, contentW - 24) as string[];
  pdf.text(subLines, pageW / 2, afterTitleY + 18, { align: 'center', lineHeightFactor: 1.35 });

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9.5);
  pdf.setTextColor(120, 53, 15);
  pdf.text(authorText, pageW / 2, 236, { align: 'center' });
  pdf.setFontSize(8.5);
  pdf.setTextColor(100, 95, 90);
  pdf.text(
    `${editionLabel}  |  ${chapterCount} ${chapterCount === 1 ? 'Chapter' : 'Chapters'} across ${volumeCount} ${volumeCount === 1 ? 'Volume' : 'Volumes'}`,
    pageW / 2,
    244,
    { align: 'center' }
  );

  // 2. Reserve exact height-matched Table of Contents pages
  type TocEntry = { type: 'vol'; label: string } | { type: 'ch'; id: string; label: string };
  const tocEntries: TocEntry[] = [];
  for (const vol of nonEmptyVolumes) {
    tocEntries.push({
      type: 'vol',
      label: sanitizePdfText(`Volume ${vol.roman} - ${vol.title}`),
    });
    for (const ch of effectiveBook.chaptersByVolume[vol.id]) {
      tocEntries.push({
        type: 'ch',
        id: ch.id,
        label: sanitizePdfText(ch.name),
      });
    }
  }

  const tocPages: TocEntry[][] = [[]];
  let simTocY = marginTop + 2 + 4 + 8; // Matches TOC page 1 header offset
  for (const item of tocEntries) {
    const rowHeight = item.type === 'vol' ? 7.4 : 5.1;
    if (simTocY + rowHeight > maxY && tocPages[tocPages.length - 1].length > 0) {
      tocPages.push([]);
      simTocY = marginTop + 2 + 8; // Matches continuation TOC header offset
    }
    tocPages[tocPages.length - 1].push(item);
    simTocY += rowHeight;
  }

  const tocPageCount = Math.max(1, tocPages.length);
  const tocStartPage = 2;
  for (let i = 0; i < tocPageCount; i++) {
    pdf.addPage();
  }

  // 3. Render Volumes & Chapters
  const chapterPageMap = new Map<string, number>();
  let y = marginTop;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > maxY) {
      pdf.addPage();
      y = marginTop;
    }
  };

  const renderStyledTokens = (
    tokens: PdfInlineToken[],
    fontFamily: 'times' | 'helvetica',
    fontSize: number,
    color: [number, number, number],
    firstLineX: number,
    contLineX: number,
    firstLineMaxW: number,
    contLineMaxW: number,
    lineHeight: number
  ) => {
    // Tokenize into word/space pieces while preserving inline style
    const wordPieces: PdfInlineToken[] = [];
    for (const seg of tokens) {
      const chunks = seg.text.match(/\s+|\S+/g) || [];
      for (const ch of chunks) {
        wordPieces.push({ text: ch, style: seg.style });
      }
    }

    const lines: PdfInlineToken[][] = [];
    let currentLine: PdfInlineToken[] = [];
    let currentLineW = 0;
    let activeMaxW = firstLineMaxW;

    const pushLine = () => {
      // Trim trailing whitespace from completed line
      while (currentLine.length > 0 && /^\s+$/.test(currentLine[currentLine.length - 1].text)) {
        currentLine.pop();
      }
      if (currentLine.length > 0) {
        lines.push(currentLine);
      }
      currentLine = [];
      currentLineW = 0;
      activeMaxW = contLineMaxW;
    };

    const getStyleTransitionGap = (
      prevSeg: PdfInlineToken | undefined,
      nextSeg: PdfInlineToken | undefined
    ): number => {
      if (!prevSeg || !nextSeg || prevSeg.style === nextSeg.style) return 0;
      const hasBoundarySpace = /\s$/.test(prevSeg.text) || /^\s/.test(nextSeg.text);
      if (!hasBoundarySpace) return 0;
      return prevSeg.style === 'italic' ? 0.55 : prevSeg.style === 'bold' ? 0.42 : 0.28;
    };

    for (const piece of wordPieces) {
      const isSpace = /^\s+$/.test(piece.text);
      if (isSpace && currentLine.length === 0) {
        continue;
      }
      setPdfTextStyle(fontFamily, piece.style, fontSize, color[0], color[1], color[2]);
      const pieceW = getCachedTextWidth(piece.text);
      const transGap = getStyleTransitionGap(currentLine[currentLine.length - 1], piece);

      if (!isSpace && pieceW > activeMaxW && currentLine.length === 0) {
        // Long unbreakable token: split cleanly across lines
        const parts = pdf.splitTextToSize(piece.text, activeMaxW) as string[];
        for (let pi = 0; pi < parts.length; pi++) {
          if (pi > 0) pushLine();
          currentLine.push({ text: parts[pi], style: piece.style });
          currentLineW = getCachedTextWidth(parts[pi]);
        }
        continue;
      }

      if (!isSpace && currentLineW + transGap + pieceW > activeMaxW && currentLine.length > 0) {
        pushLine();
      }

      const prev = currentLine[currentLine.length - 1];
      const appliedGap = getStyleTransitionGap(prev, piece);
      if (prev && prev.style === piece.style) {
        prev.text += piece.text;
      } else {
        currentLine.push({ text: piece.text, style: piece.style });
      }
      currentLineW += appliedGap + pieceW;
    }
    pushLine();

    for (let li = 0; li < lines.length; li++) {
      ensureSpace(lineHeight + 0.3);
      let cx = li === 0 ? firstLineX : contLineX;
      for (let si = 0; si < lines[li].length; si++) {
        const seg = lines[li][si];
        if (si > 0) {
          cx += getStyleTransitionGap(lines[li][si - 1], seg);
        }
        setPdfTextStyle(fontFamily, seg.style, fontSize, color[0], color[1], color[2]);
        pdf.text(seg.text, cx, y);
        cx += getCachedTextWidth(seg.text);
      }
      y += lineHeight;
    }
  };

  const computeTableColumnWidths = (
    headers: string[],
    bodyRows: string[][],
    totalWidth: number,
    cellPadX: number
  ): number[] => {
    const colCount = headers.length;
    if (colCount === 0) return [];
    if (colCount === 1) return [totalWidth];

    const padTotal = cellPadX * 2;
    const minWidths: number[] = [];
    const idealWidths: number[] = [];

    for (let c = 0; c < colCount; c++) {
      setPdfTextStyle('helvetica', 'bold', 7.6, 56, 44, 30);
      const headerText = headers[c] || '';
      const headerW = getCachedTextWidth(headerText) + padTotal;

      setPdfTextStyle('helvetica', 'normal', 7.9, 41, 37, 36);
      const cellWidths: number[] = [];
      let maxWordW = 0;
      for (const word of headerText.split(/\s+/)) {
        maxWordW = Math.max(maxWordW, getCachedTextWidth(word));
      }
      for (const row of bodyRows) {
        const txt = row[c] || '';
        cellWidths.push(getCachedTextWidth(txt) + padTotal);
        for (const word of txt.split(/\s+/)) {
          if (word.length <= 24) {
            maxWordW = Math.max(maxWordW, getCachedTextWidth(word));
          }
        }
      }
      cellWidths.sort((a, b) => a - b);
      const p85W =
        cellWidths.length > 0
          ? cellWidths[Math.min(cellWidths.length - 1, Math.floor(cellWidths.length * 0.85))]
          : headerW;

      const minW = Math.max(
        10.5,
        Math.min(28, Math.max(Math.min(headerW, 25), maxWordW + padTotal))
      );
      const idealW = Math.max(minW, Math.min(88, Math.max(headerW, p85W)));
      minWidths.push(minW);
      idealWidths.push(idealW);
    }

    const sumMin = minWidths.reduce((s, w) => s + w, 0);
    if (sumMin >= totalWidth) {
      const scale = totalWidth / sumMin;
      return minWidths.map((w) => w * scale);
    }

    const sumIdeal = idealWidths.reduce((s, w) => s + w, 0);
    if (sumIdeal <= totalWidth) {
      const extra = totalWidth - sumIdeal;
      const weightSum = idealWidths.reduce((s, w) => s + Math.sqrt(w), 0) || 1;
      return idealWidths.map((w) => w + extra * (Math.sqrt(w) / weightSum));
    }

    const remaining = totalWidth - sumMin;
    const excesses = idealWidths.map((iw, idx) => Math.max(0.5, iw - minWidths[idx]));
    const totalExcess = excesses.reduce((s, e) => s + e, 0) || 1;
    return minWidths.map((mw, idx) => mw + remaining * (excesses[idx] / totalExcess));
  };

  const drawPdfMarkdownTable = (tableLines: string[]) => {
    if (tableLines.length === 0) return;
    const hasSep = tableLines.length >= 2 && isMarkdownTableSeparator(tableLines[1]);
    const headers = splitMarkdownTableRow(tableLines[0]).map((c) =>
      stripLinksAndInlineMarkdown(c)
    );
    const colCount = headers.length;
    if (colCount === 0) return;

    const alignments = parseTableAlignments(hasSep ? tableLines[1] : undefined, colCount);
    const bodyRows = (hasSep ? tableLines.slice(2) : tableLines.slice(1))
      .filter((l) => !isMarkdownTableSeparator(l))
      .map((l) =>
        normalizeRowCells(splitMarkdownTableRow(l), colCount).map((c) =>
          stripLinksAndInlineMarkdown(c)
        )
      );

    if (bodyRows.length === 0) return;

    const tableW = contentW;
    const tableX = marginL;
    const cellPadX = 1.8;
    const headerPadY = 1.7;
    const headerLineH = 3.4;
    const bodyPadY = 1.5;
    const bodyLineH = 3.4;

    const colWidths = computeTableColumnWidths(headers, bodyRows, tableW, cellPadX);

    setPdfTextStyle('helvetica', 'bold', 7.6, 56, 44, 30);
    const wrappedHeaders = headers.map((h, c) =>
      pdf.splitTextToSize(h || ' ', Math.max(6, colWidths[c] - cellPadX * 2)) as string[]
    );
    const maxHeaderLines = Math.max(1, ...wrappedHeaders.map((w) => w.length));
    const headerH = Math.max(6.2, maxHeaderLines * headerLineH + headerPadY * 2);

    setPdfTextStyle('helvetica', 'normal', 7.9, 41, 37, 36);
    const wrappedBodyRows = bodyRows.map((row) => {
      const cellLines = row.map((cell, c) =>
        pdf.splitTextToSize(cell || '—', Math.max(6, colWidths[c] - cellPadX * 2)) as string[]
      );
      const maxLines = Math.max(1, ...cellLines.map((w) => w.length));
      const rowH = Math.max(5.8, maxLines * bodyLineH + bodyPadY * 2);
      return { cellLines, rowH };
    });

    const drawHeaderRow = () => {
      pdf.setFillColor(244, 239, 228);
      pdf.rect(tableX, y, tableW, headerH, 'F');

      pdf.setDrawColor(214, 206, 190);
      pdf.setLineWidth(0.2);
      pdf.rect(tableX, y, tableW, headerH);

      setPdfTextStyle('helvetica', 'bold', 7.6, 56, 44, 30);
      let cx = tableX;
      for (let c = 0; c < colCount; c++) {
        const cw = colWidths[c];
        if (c > 0) {
          pdf.setDrawColor(214, 206, 190);
          pdf.setLineWidth(0.18);
          pdf.line(cx, y, cx, y + headerH);
        }
        const align = alignments[c];
        const textX =
          align === 'right'
            ? cx + cw - cellPadX
            : align === 'center'
            ? cx + cw / 2
            : cx + cellPadX;
        const lines = wrappedHeaders[c];
        for (let li = 0; li < lines.length; li++) {
          const lineY = y + headerPadY + 2.25 + li * headerLineH;
          pdf.text(lines[li], textX, lineY, { align });
        }
        cx += cw;
      }

      pdf.setDrawColor(168, 138, 104);
      pdf.setLineWidth(0.32);
      pdf.line(tableX, y + headerH, tableX + tableW, y + headerH);
      y += headerH;
    };

    // Never strand the table header alone at the bottom of a page
    const firstRowH = wrappedBodyRows[0]?.rowH || 6.5;
    if (y + headerH + firstRowH > maxY) {
      pdf.addPage();
      y = marginTop;
    }

    y += 0.8;
    drawHeaderRow();

    for (let rIdx = 0; rIdx < wrappedBodyRows.length; rIdx++) {
      const { cellLines, rowH } = wrappedBodyRows[rIdx];
      if (y + rowH > maxY) {
        pdf.addPage();
        y = marginTop;
        drawHeaderRow();
      }

      if (rIdx % 2 === 1) {
        pdf.setFillColor(249, 246, 239);
      } else {
        pdf.setFillColor(254, 253, 250);
      }
      pdf.rect(tableX, y, tableW, rowH, 'F');

      pdf.setDrawColor(220, 212, 196);
      pdf.setLineWidth(0.18);
      pdf.rect(tableX, y, tableW, rowH);

      setPdfTextStyle('helvetica', 'normal', 7.9, 41, 37, 36);
      let cx = tableX;
      for (let c = 0; c < colCount; c++) {
        const cw = colWidths[c];
        if (c > 0) {
          pdf.setDrawColor(228, 222, 209);
          pdf.setLineWidth(0.15);
          pdf.line(cx, y, cx, y + rowH);
        }
        const align = alignments[c];
        const textX =
          align === 'right'
            ? cx + cw - cellPadX
            : align === 'center'
            ? cx + cw / 2
            : cx + cellPadX;
        const lines = cellLines[c];
        for (let li = 0; li < lines.length; li++) {
          const lineY = y + bodyPadY + 2.3 + li * bodyLineH;
          pdf.text(lines[li], textX, lineY, { align });
        }
        cx += cw;
      }

      y += rowH;
    }

    y += 3.5;
  };

  const renderMarkdownBlock = (md: string) => {
    curFont = '';
    curSize = -1;
    curColor = '';
    const rawLines = (md || '').split('\n');
    let paraBuf: string[] = [];
    let tableBuf: string[] = [];

    const flushTable = () => {
      if (tableBuf.length === 0) return;
      const collected = tableBuf;
      tableBuf = [];
      drawPdfMarkdownTable(collected);
    };

    const flushParagraph = () => {
      if (paraBuf.length === 0) return;
      const joined = paraBuf.join(' ').trim();
      paraBuf = [];
      if (!joined) return;
      const tokens = parseInlinePdfSegments(joined);
      if (tokens.length === 0) return;
      renderStyledTokens(
        tokens,
        'times',
        10.5,
        [35, 32, 29],
        marginL,
        marginL,
        contentW,
        contentW,
        5.0
      );
      y += 2.2;
    };

    for (const raw of rawLines) {
      const line = raw.trim();
      if (!line) {
        flushParagraph();
        flushTable();
        continue;
      }

      if (isMarkdownTableRow(line)) {
        flushParagraph();
        tableBuf.push(line);
        continue;
      }
      flushTable();

      if (line.startsWith('#### ')) {
        flushParagraph();
        if (y > marginTop + 2) y += 1.8;
        ensureSpace(16);
        const hText = stripLinksAndInlineMarkdown(line.slice(5));
        setPdfTextStyle('times', 'bold', 10.2, 87, 83, 78);
        const wrapped = pdf.splitTextToSize(hText, contentW) as string[];
        for (const wl of wrapped) {
          ensureSpace(5.2);
          pdf.text(wl, marginL, y);
          y += 4.8;
        }
        y += 1.2;
      } else if (line.startsWith('### ')) {
        flushParagraph();
        if (y > marginTop + 2) y += 2.5;
        ensureSpace(22);
        const hText = stripLinksAndInlineMarkdown(line.slice(4));
        setPdfTextStyle('times', 'bold', 11.5, 68, 64, 60);
        const wrapped = pdf.splitTextToSize(hText, contentW) as string[];
        for (const wl of wrapped) {
          ensureSpace(6);
          pdf.text(wl, marginL, y);
          y += 5.5;
        }
        pdf.setDrawColor(224, 216, 200);
        pdf.setLineWidth(0.2);
        pdf.line(marginL, y - 2.3, pageW - marginR, y - 2.3);
        y += 2.2;
      } else if (line.startsWith('## ') || line.startsWith('# ')) {
        flushParagraph();
        if (y > marginTop + 2) y += 3.0;
        ensureSpace(24);
        const hText = stripLinksAndInlineMarkdown(line.replace(/^#+\s*/, ''));
        setPdfTextStyle('times', 'bold', 13, 28, 25, 23);
        const wrapped = pdf.splitTextToSize(hText, contentW) as string[];
        for (const wl of wrapped) {
          ensureSpace(6.5);
          pdf.text(wl, marginL, y);
          y += 6;
        }
        y += 2.2;
      } else if (line.startsWith('> ')) {
        flushParagraph();
        const qText = stripLinksAndInlineMarkdown(line.slice(2));
        setPdfTextStyle('times', 'italic', 10, 87, 83, 78);
        const wrapped = pdf.splitTextToSize(qText, contentW - 10) as string[];
        const blockH = wrapped.length * 4.8 + 4;
        ensureSpace(blockH);
        pdf.setDrawColor(120, 53, 15);
        pdf.setLineWidth(0.8);
        pdf.line(marginL + 2, y - 2.5, marginL + 2, y - 2.5 + wrapped.length * 4.8);
        for (const wl of wrapped) {
          pdf.text(wl, marginL + 6, y);
          y += 4.8;
        }
        y += 2.5;
      } else if (
        line.startsWith('- ') ||
        line.startsWith('* ') ||
        line.startsWith('\u2022 ') ||
        /^\d+\.\s/.test(line)
      ) {
        flushParagraph();
        const itemContent = line.replace(/^(?:- |\* |\u2022 |\d+\.\s)/, '');
        const tokens = parseInlinePdfSegments(itemContent);
        const bulletPrefix: PdfInlineToken = { text: '- ', style: 'normal' };
        renderStyledTokens(
          [bulletPrefix, ...tokens],
          'times',
          10,
          [35, 32, 29],
          marginL + 4,
          marginL + 6.5,
          contentW - 5,
          contentW - 7.5,
          4.7
        );
        y += 0.9;
      } else {
        paraBuf.push(line);
      }
    }
    flushParagraph();
    flushTable();
  };

  for (const vol of nonEmptyVolumes) {
    const list = effectiveBook.chaptersByVolume[vol.id];
    pdf.addPage();
    y = marginTop + 6;

    // Volume Banner
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.5);
    pdf.setTextColor(120, 53, 15);
    pdf.text(`VOLUME ${vol.roman.toUpperCase()}`, marginL, y);
    y += 6.5;

    pdf.setFont('times', 'bold');
    pdf.setFontSize(19);
    pdf.setTextColor(28, 25, 23);
    pdf.text(sanitizePdfText(vol.title), marginL, y);
    y += 6.5;

    pdf.setFont('times', 'italic');
    pdf.setFontSize(10.5);
    pdf.setTextColor(87, 83, 78);
    const volSub = pdf.splitTextToSize(sanitizePdfText(vol.subtitle), contentW) as string[];
    pdf.text(volSub, marginL, y);
    y += volSub.length * 5 + 3;

    pdf.setDrawColor(120, 53, 15);
    pdf.setLineWidth(0.5);
    pdf.line(marginL, y, pageW - marginR, y);
    y += 10;

    for (let chIdx = 0; chIdx < list.length; chIdx++) {
      const ch = list[chIdx];
      if (vol.id === 'summary_chronicle') {
        const usableH = maxY - marginTop;
        if (chIdx > 0 && y > marginTop + usableH * 0.52) {
          pdf.addPage();
          y = marginTop;
        } else if (chIdx > 0 && y > marginTop + 8) {
          y += 7;
        }
      } else if (y > maxY - 52) {
        pdf.addPage();
        y = marginTop;
      }

      chapterPageMap.set(ch.id, pdf.getNumberOfPages());

      // Chapter Kicker & Title
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8);
      pdf.setTextColor(120, 113, 108);
      pdf.text(sanitizePdfText(ch.category.toUpperCase()), marginL, y);
      y += 5;

      pdf.setFont('times', 'bold');
      pdf.setFontSize(15.5);
      pdf.setTextColor(28, 25, 23);
      const chTitleLines = pdf.splitTextToSize(sanitizePdfText(ch.name), contentW) as string[];
      for (const tl of chTitleLines) {
        ensureSpace(7);
        pdf.text(tl, marginL, y);
        y += 6.5;
      }

      if (ch.summary) {
        pdf.setFont('times', 'italic');
        pdf.setFontSize(10.5);
        pdf.setTextColor(87, 83, 78);
        const sumLines = pdf.splitTextToSize(sanitizePdfText(ch.summary), contentW) as string[];
        for (const sl of sumLines) {
          ensureSpace(5);
          pdf.text(sl, marginL, y);
          y += 4.8;
        }
        y += 2;
      }

      if (ch.epigraph) {
        const epLines = pdf.splitTextToSize(sanitizePdfText(ch.epigraph), contentW - 14) as string[];
        ensureSpace(epLines.length * 4.8 + 6);
        pdf.setDrawColor(214, 206, 190);
        pdf.setLineWidth(0.35);
        pdf.line(marginL + 6, y - 1, pageW - marginR - 6, y - 1);
        y += 3.5;
        pdf.setFont('times', 'italic');
        pdf.setFontSize(9.5);
        pdf.setTextColor(68, 64, 60);
        for (const el of epLines) {
          pdf.text(el, marginL + 8, y);
          y += 4.6;
        }
        pdf.line(marginL + 6, y - 1, pageW - marginR - 6, y - 1);
        y += 4;
      }

      // Visual Plates (raster PNG/JPEG & pre-rasterized SVG emblems/diagrams)
      if (effectiveIncludePlates && ch.plates.length > 0 && typeof document !== 'undefined') {
        for (const pl of ch.plates) {
          try {
            const cacheKey = `${pl.type}:${pl.targetId}`;
            const preRaster = preRasterizedSvgPlates?.get(cacheKey);
            let rendered = resolvedPlateCache?.get(cacheKey);
            if (rendered === undefined) {
              rendered = resolveCompendiumPlate(world, pl);
              if (resolvedPlateCache) resolvedPlateCache.set(cacheKey, rendered);
            }
            const imgDataUrl =
              rendered?.dataUrl && rendered.dataUrl.startsWith('data:image/')
                ? rendered.dataUrl
                : preRaster?.dataUrl;
            if (imgDataUrl && imgDataUrl.startsWith('data:image/')) {
              const aspect = preRaster ? preRaster.aspect : 108 / 66;
              const maxBoxW = aspect < 1.3 ? 66 : Math.min(contentW * 0.9, 148);
              const imgH = Math.min(92, maxBoxW / aspect);
              const imgW = imgH * aspect;
              const capLines = rendered?.caption
                ? (pdf.splitTextToSize(sanitizePdfText(rendered.caption), contentW - 10) as string[])
                : [];
              ensureSpace(imgH + 10 + capLines.length * 4.3);
              const imgX = marginL + (contentW - imgW) / 2;
              const fmt = imgDataUrl.includes('image/jpeg') ? 'JPEG' : 'PNG';
              pdf.addImage(imgDataUrl, fmt, imgX, y, imgW, imgH, undefined, 'FAST');
              y += imgH + 4;
              if (capLines.length > 0) {
                pdf.setFont('times', 'italic');
                pdf.setFontSize(8.5);
                pdf.setTextColor(87, 83, 78);
                for (const cl of capLines) {
                  pdf.text(cl, pageW / 2, y, { align: 'center' });
                  y += 4.3;
                }
                y += 1.2;
              }
            }
          } catch {
            // Skip plate if canvas conversion is unavailable
          }
        }
      }

      renderMarkdownBlock(ch.body_markdown);

      if (!effectiveBook.config.playerSafeMode && ch.spoilerBlocks && ch.spoilerBlocks.length > 0) {
        for (const sp of ch.spoilerBlocks) {
          ensureSpace(16);
          y += 1.5;
          pdf.setDrawColor(124, 45, 18);
          pdf.setLineWidth(0.6);
          pdf.line(marginL, y - 3.2, marginL, y + 1.2);
          pdf.setFont('helvetica', 'bold');
          pdf.setFontSize(8.5);
          pdf.setTextColor(124, 45, 18);
          pdf.text(sanitizePdfText(`[CHRONICLER SECRET NOTE] ${sp.title}`), marginL + 2.5, y);
          y += 4.8;
          renderMarkdownBlock(sp.markdown);
        }
      }

      if (ch.backlinks.length > 0) {
        const blText = sanitizePdfText(
          `Referenced By: ${ch.backlinks.slice(0, 10).map((b) => b.sourceName).join(' \u00B7 ')}`
        );
        pdf.setFont('times', 'italic');
        pdf.setFontSize(8.5);
        pdf.setTextColor(120, 113, 108);
        const blLines = pdf.splitTextToSize(blText, contentW) as string[];
        ensureSpace(blLines.length * 4 + 4);
        for (const bl of blLines) {
          pdf.text(bl, marginL, y);
          y += 4;
        }
      }

      // Chapter separator
      y += 3;
      if (y < maxY - 12) {
        pdf.setDrawColor(214, 206, 190);
        pdf.setLineWidth(0.25);
        pdf.line(marginL, y, pageW - marginR, y);
        y += 8;
      }
    }
  }

  // 4. Populate Table of Contents into reserved pages (with clickable links & measured clipping)
  for (let pIdx = 0; pIdx < tocPageCount; pIdx++) {
    pdf.setPage(tocStartPage + pIdx);
    let tocY = marginTop + 2;
    if (pIdx === 0) {
      pdf.setFont('times', 'bold');
      pdf.setFontSize(18);
      pdf.setTextColor(28, 25, 23);
      pdf.text('Table of Contents', marginL, tocY);
      tocY += 4;
      pdf.setDrawColor(120, 53, 15);
      pdf.setLineWidth(0.45);
      pdf.line(marginL, tocY, pageW - marginR, tocY);
      tocY += 8;
    } else {
      pdf.setFont('times', 'italic');
      pdf.setFontSize(11);
      pdf.setTextColor(100, 95, 90);
      pdf.text('Table of Contents (continued)', marginL, tocY);
      tocY += 8;
    }

    const slice = tocPages[pIdx] || [];
    for (const item of slice) {
      if (item.type === 'vol') {
        tocY += 2.2;
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(8.5);
        pdf.setTextColor(120, 53, 15);
        pdf.text(item.label.toUpperCase(), marginL, tocY);
        tocY += 5.2;
      } else {
        const pgNum = chapterPageMap.get(item.id) ?? 0;
        const labelX = marginL + 3;
        const pageStr = pgNum > 0 ? String(pgNum) : '';

        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(9);
        const pageNumW = pageStr ? pdf.getTextWidth(pageStr) : 0;

        pdf.setFont('times', 'normal');
        pdf.setFontSize(10);
        pdf.setTextColor(41, 37, 36);

        const maxLabelW = contentW - 3 - pageNumW - 8;
        let clipped = item.label;
        if (pdf.getTextWidth(clipped) > maxLabelW) {
          while (clipped.length > 8 && pdf.getTextWidth(`${clipped}...`) > maxLabelW) {
            clipped = clipped.slice(0, -1).trimEnd();
          }
          clipped = `${clipped}...`;
        }
        pdf.text(clipped, labelX, tocY);

        const labelEndX = labelX + pdf.getTextWidth(clipped);
        if (pgNum > 0) {
          const leaderStart = labelEndX + 2;
          const leaderEnd = pageW - marginR - pageNumW - 2.5;
          if (leaderEnd - leaderStart > 4) {
            pdf.setDrawColor(180, 172, 158);
            pdf.setLineWidth(0.22);
            pdf.setLineDashPattern([0.35, 1.25], 0);
            pdf.line(leaderStart, tocY - 0.55, leaderEnd, tocY - 0.55);
            pdf.setLineDashPattern([], 0);
          }

          pdf.setFont('helvetica', 'normal');
          pdf.setFontSize(9);
          pdf.setTextColor(120, 113, 108);
          pdf.text(pageStr, pageW - marginR, tocY, { align: 'right' });

          pdf.link(marginL, tocY - 3.6, contentW, 4.8, { pageNumber: pgNum });
        }
        tocY += 5.1;
      }
    }
  }

  // 5. Stamp running headers and page numbers across all content pages
  const totalPages = pdf.getNumberOfPages();
  for (let p = 2; p <= totalPages; p++) {
    pdf.setPage(p);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.5);
    pdf.setTextColor(120, 113, 108);
    pdf.text(titleText, marginL, 12);
    pdf.text(`Year ${year} AC`, pageW - marginR, 12, { align: 'right' });
    pdf.setDrawColor(228, 222, 210);
    pdf.setLineWidth(0.2);
    pdf.line(marginL, 14.5, pageW - marginR, 14.5);

    pdf.line(marginL, pageH - 14, pageW - marginR, pageH - 14);
    pdf.text(authorText, marginL, pageH - 9.5);
    pdf.text(`Page ${p} of ${totalPages}`, pageW - marginR, pageH - 9.5, { align: 'right' });
  }

  const slugTitle = (effectiveBook.config.bookTitle || 'imperial-scriptorium')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'imperial-scriptorium';
  const isOnlySummaryChronicle =
    nonEmptyVolumes.length === 1 && nonEmptyVolumes[0].id === 'summary_chronicle';
  const filename = isOnlySummaryChronicle
    ? `${slugTitle}-summary-chronicle-year-${year}.pdf`
    : `${slugTitle}-year-${year}.pdf`;

  return { pdf, pageCount: totalPages, filename };
}

export function buildCompendiumPdfArrayBuffer(
  world: WorldState,
  book: CompiledCompendiumBook,
  includeVisualPlates = Boolean(book.config?.includeVisualPlates),
  exportOptions?: Partial<CompendiumExportOptions>
): { buffer: ArrayBuffer; pageCount: number; filename: string } {
  const { pdf, pageCount, filename } = buildCompendiumPdfDocument(
    world,
    book,
    includeVisualPlates,
    undefined,
    exportOptions
  );
  return {
    buffer: pdf.output('arraybuffer'),
    pageCount,
    filename,
  };
}

export async function exportCompendiumAsPdf(
  world: WorldState,
  book: CompiledCompendiumBook,
  includeVisualPlates = Boolean(book.config?.includeVisualPlates),
  exportOptions?: Partial<CompendiumExportOptions>
): Promise<{ pageCount: number; filename: string }> {
  const effectiveBook = exportOptions ? filterBookForExport(world, book, exportOptions) : book;
  const effectiveIncludePlates = exportOptions
    ? effectiveBook.config.includeVisualPlates
    : includeVisualPlates;
  const preRasterized = new Map<string, RasterizedSvgPlate>();
  const resolvedPlateCache: ResolvedPlateCache = new Map();

  if (effectiveIncludePlates && typeof document !== 'undefined') {
    const svgJobs: Array<{ key: string; svg: string }> = [];
    for (const ch of effectiveBook.chapters) {
      for (const pl of ch.plates) {
        const key = `${pl.type}:${pl.targetId}`;
        if (resolvedPlateCache.has(key)) continue;
        const rendered = resolveCompendiumPlate(world, pl);
        if (rendered?.svg && !rendered.dataUrl) {
          svgJobs.push({ key, svg: rendered.svg });
          // Drop heavy SVG text from the cache once queued; PDF assembly only needs caption/aspect
          resolvedPlateCache.set(key, { ...rendered, svg: '' });
        } else {
          resolvedPlateCache.set(key, rendered);
        }
      }
    }

    const BATCH_SIZE = 10;
    for (let i = 0; i < svgJobs.length; i += BATCH_SIZE) {
      const batch = svgJobs.slice(i, i + BATCH_SIZE);
      const results = await Promise.all(
        batch.map(async (job) => {
          const raster = await rasterizeSvgToPng(job.svg);
          return { key: job.key, raster };
        })
      );
      for (const { key, raster } of results) {
        if (raster) preRasterized.set(key, raster);
      }
      if (i + BATCH_SIZE < svgJobs.length) {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
      }
    }
  }

  const { pdf, pageCount, filename } = buildCompendiumPdfDocument(
    world,
    effectiveBook,
    effectiveIncludePlates,
    preRasterized,
    undefined,
    resolvedPlateCache
  );
  pdf.save(filename);
  return { pageCount, filename };
}