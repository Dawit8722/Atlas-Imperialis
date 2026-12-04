import type { LoreEntity, WorldState } from '../types/world';
import type { CompiledCompendiumBook, CompendiumChapter } from '../types/compendium';
import { resolveCompendiumPlate } from './compendiumPlates';
import { COMPENDIUM_VOICE_META, resolveCrossLinkTargetId } from './narrativeCompendiumEngine';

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
  break-inside: avoid-page;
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
.plate-figure img {
  display: block;
  max-width: 100%;
  height: auto;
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

export function convertMarkdownToHtml(md: string, chapters?: CompendiumChapter[]): string {
  const lines = md.split('\n');
  const out: string[] = [];
  let inList = false;
  let inTable = false;
  let tableHeaderDone = false;

  const flushList = () => {
    if (inList) {
      out.push('</ul>');
      inList = false;
    }
  };
  const flushTable = () => {
    if (inTable) {
      out.push('</table>');
      inTable = false;
      tableHeaderDone = false;
    }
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
    if (line.startsWith('|') && line.endsWith('|')) {
      flushPara();
      flushList();
      if (/^\|[\s-|:]+\|$/.test(line)) continue;
      if (!inTable) {
        inTable = true;
        tableHeaderDone = false;
        out.push('<table>');
      }
      const cells = line.split('|').slice(1, -1).map((c) => c.trim());
      const tag = !tableHeaderDone ? 'th' : 'td';
      tableHeaderDone = true;
      out.push(`<tr>${cells.map((c) => `<${tag}>${renderInlineFormatting(c, chapters)}</${tag}>`).join('')}</tr>`);
      continue;
    }
    flushTable();

    if (line.startsWith('### ')) {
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
  book: CompiledCompendiumBook
): string {
  const voiceLabel = COMPENDIUM_VOICE_META[book.config.activeVoice].label;
  const sidebarVolumesHtml = book.volumes
    .map((vol) => {
      const list = book.chaptersByVolume[vol.id];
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

  const chaptersHtml = book.volumes
    .map((vol) => {
      const list = book.chaptersByVolume[vol.id];
      if (list.length === 0) return '';
      const volHeader = `<section class="volume-divider"><span class="volume-kicker">Volume ${escapeHtml(
        vol.roman
      )}</span><h2>${escapeHtml(vol.title)}</h2><p class="summary">${escapeHtml(vol.subtitle)}</p></section>`;

      const articles = list
        .map((ch) => {
          const bodyHtml = convertMarkdownToHtml(ch.body_markdown, book.chapters);
          const epigraphHtml = ch.epigraph
            ? `<div class="epigraph">${escapeHtml(ch.epigraph)}</div>`
            : '';

          let platesHtml = '';
          if (book.config.includeVisualPlates && ch.plates.length > 0) {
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
          if (!book.config.playerSafeMode && ch.spoilerBlocks && ch.spoilerBlocks.length > 0) {
            spoilersHtml = ch.spoilerBlocks
              .map(
                (sp) =>
                  `<details class="spoiler-box"><summary>${escapeHtml(sp.title)}</summary><div>${convertMarkdownToHtml(
                    sp.markdown,
                    book.chapters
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
  <title>${escapeHtml(book.config.bookTitle)}</title>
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
    <h1>${escapeHtml(book.config.bookTitle)}</h1>
    <div class="codex-meta">${escapeHtml(voiceLabel)} · ${
      book.config.playerSafeMode ? 'Player-Safe Edition' : 'Full Edition'
    }</div>
    <input id="codexSearch" class="codex-search" type="search" placeholder="Filter chapters..." />
    <nav id="codexNav">${sidebarVolumesHtml}</nav>
  </aside>
  <main class="codex-main">
    <div class="codex-sheet">
      <div class="book-cover">
        <div class="meta">${escapeHtml(voiceLabel)} · Year ${world.currentYear} AC</div>
        <h1>${escapeHtml(book.config.bookTitle)}</h1>
        <p class="subtitle">${escapeHtml(book.config.subtitle)}</p>
        <div class="meta">${escapeHtml(book.config.authorCredit)}</div>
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
  currentYear: number
): string {
  const voiceLabel = COMPENDIUM_VOICE_META[book.config.activeVoice].label;
  const parts: string[] = [
    `# ${book.config.bookTitle}`,
    `*${book.config.subtitle}*`,
    '',
    `**Compiled By**: ${book.config.authorCredit}  `,
    `**Lens**: ${voiceLabel} | **Year**: ${currentYear} AC | **Edition**: ${
      book.config.playerSafeMode ? 'Player-Safe' : 'Complete'
    }`,
    '',
    '---',
    '',
  ];

  for (const vol of book.volumes) {
    const list = book.chaptersByVolume[vol.id];
    if (list.length === 0) continue;
    parts.push(`# Volume ${vol.roman}: ${vol.title}`, `*${vol.subtitle}*`, '');
    for (const ch of list) {
      parts.push(`## ${ch.name}`, '');
      parts.push(`**[${ch.category}]** *${ch.summary}*`, '');
      if (ch.epigraph) {
        parts.push(`> ${ch.epigraph}`, '');
      }
      parts.push(ch.body_markdown, '');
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
