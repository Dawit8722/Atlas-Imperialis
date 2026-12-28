import { zipSync, strToU8 } from 'fflate';
import type { WorldState } from '../types/world';
import type {
  CompiledCompendiumBook,
  CompendiumChapter,
  CompendiumExportOptions,
} from '../types/compendium';
import { resolveCompendiumPlate } from './compendiumPlates';
import { filterBookForExport } from './compendiumExporter';
import { COMPENDIUM_VOICE_META, resolveCrossLinkTargetId } from './narrativeCompendiumEngine';

function sanitizeFileSlug(name: string): string {
  return (
    name
      .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 72) || 'Untitled_Entry'
  );
}

function dataUrlToBytes(dataUrl: string): Uint8Array | null {
  const comma = dataUrl.indexOf(',');
  if (comma < 0) return null;
  const base64 = dataUrl.slice(comma + 1);
  try {
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function chapterFolder(ch: CompendiumChapter): string {
  switch (ch.volumeId) {
    case 'realms':
      return '01_Realms';
    case 'settlements':
      return '02_Settlements';
    case 'houses':
      return ch.characterId ? '04_Characters' : '03_Houses';
    case 'eras':
      return '05_Eras';
    case 'tales':
      return '06_Tales';
    case 'fiction':
      return '07_Dramatized_Novel';
    case 'genesis':
    default:
      return '00_Genesis';
  }
}

function escapeYaml(val: string): string {
  return `"${val.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, ' ')}"`;
}

export function buildObsidianVaultFiles(
  world: WorldState,
  book: CompiledCompendiumBook,
  exportOptions?: Partial<CompendiumExportOptions>
): Record<string, Uint8Array> {
  const effectiveBook = exportOptions ? filterBookForExport(world, book, exportOptions) : book;
  const files: Record<string, Uint8Array> = {};
  const voiceLabel = COMPENDIUM_VOICE_META[effectiveBook.config.activeVoice].label;
  const usedSlugs = new Set<string>();
  const slugByChapterId = new Map<string, string>();

  // Assign deterministic unique note names matching [[Entity]] wiki links where possible
  for (const ch of effectiveBook.chapters) {
    const base = sanitizeFileSlug(ch.name);
    let candidate = base;
    let n = 2;
    while (usedSlugs.has(candidate.toLowerCase())) {
      candidate = `${base} (${n++})`;
    }
    usedSlugs.add(candidate.toLowerCase());
    slugByChapterId.set(ch.id, candidate);
  }

  // Build 03_Houses dynasty hub notes connecting Characters
  const charsByHouse = new Map<string, CompendiumChapter[]>();
  for (const ch of effectiveBook.chapters) {
    if (!ch.characterId) continue;
    const charObj = world.characters.find((c) => c.id === ch.characterId);
    const houseName = charObj?.houseName;
    if (houseName) {
      const list = charsByHouse.get(houseName) || [];
      list.push(ch);
      charsByHouse.set(houseName, list);
    }
  }

  for (const [houseName, members] of charsByHouse.entries()) {
    const houseSlug = sanitizeFileSlug(`House ${houseName}`);
    const firstChar = world.characters.find((c) => c.id === members[0].characterId);
    const motto = firstChar?.houseMotto || 'Honor endures through winter.';
    const realm = firstChar ? world.realms.find((r) => r.id === firstChar.realmId) : undefined;
    const yaml = [
      '---',
      `title: ${escapeYaml(`House ${houseName}`)}`,
      `category: "Noble House"`,
      `realm: ${escapeYaml(realm?.name || 'Independent')}`,
      `year: ${world.currentYear}`,
      `tags: [house, dynasty]`,
      '---',
      '',
    ].join('\n');

    const md = [
      yaml,
      `# House ${houseName}`,
      '',
      `> *"${motto}"*`,
      '',
      realm ? `**Allegiance**: [[${realm.name}]]` : '',
      '',
      '## Recorded Members & Scions',
      ...members.map((m) => `- [[${slugByChapterId.get(m.id) || m.name}]] — ${m.summary}`),
      '',
    ]
      .filter((line) => line !== undefined)
      .join('\n');

    files[`03_Houses/${houseSlug}.md`] = strToU8(md);
  }

  // Export every chapter & its lazy-rendered attachments
  for (const ch of effectiveBook.chapters) {
    const folder = chapterFolder(ch);
    const noteSlug = slugByChapterId.get(ch.id) || sanitizeFileSlug(ch.name);
    const volDef = effectiveBook.volumes.find((v) => v.id === ch.volumeId);

    const yamlLines = [
      '---',
      `title: ${escapeYaml(ch.name)}`,
      `volume: ${escapeYaml(volDef ? `${volDef.roman}. ${volDef.title}` : ch.volumeId)}`,
      `category: ${escapeYaml(ch.category)}`,
      `voice: ${escapeYaml(voiceLabel)}`,
      `year: ${world.currentYear}`,
      `locked: ${ch.isLocked}`,
      `secret: ${ch.isSecret}`,
      `tags: [${(ch.tags || []).map((t) => escapeYaml(t.toLowerCase())).join(', ')}]`,
      '---',
      '',
    ];

    const sections: string[] = [
      yamlLines.join('\n'),
      `# ${ch.name}`,
      '',
      `*${ch.summary}*`,
      '',
    ];

    if (ch.epigraph) {
      sections.push(`> ${ch.epigraph}`, '');
    }

    // Rewrite [[Target]] or [[targetId|Display]] links to matched note slugs when aliases differ
    const rewrittenBody = ch.body_markdown.replace(/\[\[([^\]]+)\]\]/g, (full, rawLabel: string) => {
      const pipeIdx = rawLabel.indexOf('|');
      const targetKey = pipeIdx >= 0 ? rawLabel.slice(0, pipeIdx).trim() : rawLabel.trim();
      const displayAlias = pipeIdx >= 0 ? rawLabel.slice(pipeIdx + 1).trim() : rawLabel.trim();
      const targetId = resolveCrossLinkTargetId(targetKey, effectiveBook.chapters);
      if (!targetId) return full;
      const targetSlug = slugByChapterId.get(targetId);
      if (!targetSlug) return full;
      return targetSlug === displayAlias ? `[[${targetSlug}]]` : `[[${targetSlug}|${displayAlias}]]`;
    });

    sections.push(rewrittenBody, '');

    if (ch.spoilerBlocks && ch.spoilerBlocks.length > 0 && !effectiveBook.config.playerSafeMode) {
      sections.push('## Confidential Intelligence & Secrets', '');
      for (const sp of ch.spoilerBlocks) {
        sections.push(`> [!secret] ${sp.title}`);
        for (const l of sp.markdown.split('\n')) {
          sections.push(`> ${l}`);
        }
        sections.push('');
      }
    }

    if (effectiveBook.config.includeVisualPlates && ch.plates.length > 0) {
      sections.push('## Archival Plates & Survey Figures', '');
      ch.plates.forEach((plate, pIdx) => {
        const rendered = resolveCompendiumPlate(world, plate);
        if (!rendered) return;
        const attBase = sanitizeFileSlug(`${ch.id}_${plate.type}_${pIdx + 1}`);
        if (rendered.dataUrl) {
          const bytes = dataUrlToBytes(rendered.dataUrl);
          if (bytes) {
            const fname = `${attBase}.png`;
            files[`attachments/${fname}`] = bytes;
            sections.push(`![[attachments/${fname}]]`, `*${rendered.caption}*`, '');
          }
        } else if (rendered.svg) {
          const fname = `${attBase}.svg`;
          files[`attachments/${fname}`] = strToU8(rendered.svg);
          sections.push(`![[attachments/${fname}]]`, `*${rendered.caption}*`, '');
          if (rendered.blazon) {
            sections.push(`- **Blazon**: *${rendered.blazon}*`, '');
          }
        }
        if (rendered.legendItems && rendered.legendItems.length > 0) {
          sections.push('| # | District / Landmark | Notes |', '| --- | --- | --- |');
          for (const item of rendered.legendItems) {
            sections.push(`| ${item.number} | ${item.title} | ${item.subtitle} |`);
          }
          sections.push('');
        }
      });
    }

    if (ch.backlinks.length > 0) {
      sections.push('## Referenced By (Backlinks)', '');
      for (const bl of ch.backlinks) {
        const srcSlug = slugByChapterId.get(bl.sourceId) || bl.sourceName;
        sections.push(`- [[${srcSlug}]]`);
      }
      sections.push('');
    }

    files[`${folder}/${noteSlug}.md`] = strToU8(sections.join('\n'));
  }

  // Root Index Note
  const indexLines: string[] = [
    '---',
    `title: ${escapeYaml(effectiveBook.config.bookTitle)}`,
    `voice: ${escapeYaml(voiceLabel)}`,
    `player_safe: ${effectiveBook.config.playerSafeMode}`,
    `year: ${world.currentYear}`,
    '---',
    '',
    `# ${effectiveBook.config.bookTitle}`,
    `*${effectiveBook.config.subtitle}*`,
    '',
    `**Compiled By**: ${effectiveBook.config.authorCredit}`,
    `**Narrative Lens**: ${voiceLabel} · **Edition**: ${
      effectiveBook.config.playerSafeMode ? 'Player-Safe Edition' : 'Complete Unredacted Codex'
    }`,
    '',
    '---',
    '',
  ];

  for (const vol of effectiveBook.volumes) {
    const list = effectiveBook.chaptersByVolume[vol.id];
    if (list.length === 0) continue;
    indexLines.push(`## Volume ${vol.roman}: ${vol.title}`, `*${vol.subtitle}*`, '');
    for (const ch of list) {
      const slug = slugByChapterId.get(ch.id) || ch.name;
      indexLines.push(`- [[${slug}]] — *${ch.summary}*`);
    }
    indexLines.push('');
  }

  files['00_Index.md'] = strToU8(indexLines.join('\n'));
  return files;
}

export function exportObsidianVaultZip(
  world: WorldState,
  book: CompiledCompendiumBook,
  filename?: string,
  exportOptions?: Partial<CompendiumExportOptions>
): { filename: string; fileCount: number } {
  const files = buildObsidianVaultFiles(world, book, exportOptions);
  const zipped = zipSync(files, { level: 6 });
  const copy = new Uint8Array(zipped.byteLength);
  copy.set(zipped);
  const blob = new Blob([copy], { type: 'application/zip' });
  const safeName =
    filename || `${sanitizeFileSlug(book.config.bookTitle).replace(/\s+/g, '_')}_Obsidian_Vault_Year_${world.currentYear}.zip`;

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  return { filename: safeName, fileCount: Object.keys(files).length };
}
