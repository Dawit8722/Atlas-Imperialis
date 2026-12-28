import { jsPDF } from 'jspdf';
import {
  getArticlesByCategory,
  getResolvedArticleSections,
  WIKI_ARTICLES,
  WIKI_CATEGORIES,
  WikiArticle,
  WikiSectionBlock,
} from '../data/wikiArticles';
import { getLiveCatalogCounts } from '../data/wikiDynamicTables';

const WIKI_LINK_REGEX = /\[\[([a-z0-9_]+)(?:\|([^\]]+))?\]\]/gi;

function stripWikiMarkup(raw: string): string {
  return raw
    .replace(WIKI_LINK_REGEX, (_, id: string, label?: string) => label || id.replace(/_/g, ' '))
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\u2192/g, '->')
    .replace(/\u2014/g, '-')
    .replace(/\u2013/g, '-')
    .replace(/\u00d7/g, 'x')
    .replace(/\u2265/g, '>=')
    .replace(/\u2264/g, '<=')
    .replace(/\u2318/g, 'Cmd')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, '');
}

function sanitizeFileSlug(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 60) || 'article'
  );
}

interface PdfCursor {
  doc: jsPDF;
  pageW: number;
  pageH: number;
  marginX: number;
  marginTop: number;
  marginBottom: number;
  usableW: number;
  y: number;
  runningTitle: string;
}

function addPageWithHeader(cursor: PdfCursor, runningTitle?: string): void {
  cursor.doc.addPage();
  cursor.y = cursor.marginTop;
  if (runningTitle !== undefined) {
    cursor.runningTitle = runningTitle;
  }
}

function ensureSpace(cursor: PdfCursor, neededH: number): void {
  if (cursor.y + neededH > cursor.pageH - cursor.marginBottom) {
    addPageWithHeader(cursor);
  }
}

function computeColWidths(headers: string[], rows: string[][], totalW: number): number[] {
  const n = headers.length;
  if (n <= 0) return [];
  const weights = headers.map((h, i) => {
    const sampleLens = rows.slice(0, 24).map((r) => stripWikiMarkup(r[i] || '').length);
    const avg =
      sampleLens.length > 0
        ? sampleLens.reduce((a, b) => a + b, 0) / sampleLens.length
        : h.length;
    const maxSample = Math.max(h.length, Math.min(avg * 1.15, 48));
    // Clamp extremes so tiny numeric columns stay readable and prose columns breathe
    return Math.max(10, Math.min(maxSample, i === 0 ? 30 : 48));
  });
  const sum = weights.reduce((a, b) => a + b, 0) || 1;
  return weights.map((w) => (w / sum) * totalW);
}

function drawTable(cursor: PdfCursor, headers: string[], rows: string[][]): void {
  const { doc, marginX, usableW, pageH, marginBottom } = cursor;
  const colCount = headers.length;
  if (colCount === 0) return;
  const colWidths = computeColWidths(headers, rows, usableW);
  const fontSize = colCount >= 7 ? 6.2 : colCount >= 5 ? 6.8 : 7.6;
  const lineH = fontSize * 0.46;
  const padX = 1.6;
  const padY = 1.5;

  const drawHeaderRow = () => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(fontSize);
    const wrappedHeaders = headers.map((h, i) =>
      doc.splitTextToSize(stripWikiMarkup(h), Math.max(6, colWidths[i] - padX * 2)) as string[]
    );
    const maxLines = Math.max(1, ...wrappedHeaders.map((w) => w.length));
    const hHeight = maxLines * lineH + padY * 2;
    if (cursor.y + hHeight > pageH - marginBottom) {
      addPageWithHeader(cursor);
    }
    doc.setFillColor(41, 37, 36); // stone-800
    doc.rect(marginX, cursor.y, usableW, hHeight, 'F');
    doc.setTextColor(253, 230, 138); // amber-200
    let cx = marginX;
    wrappedHeaders.forEach((lines, i) => {
      doc.text(lines, cx + padX, cursor.y + padY + lineH * 0.78);
      cx += colWidths[i];
    });
    cursor.y += hHeight;
  };

  ensureSpace(cursor, 14);
  drawHeaderRow();

  rows.forEach((row, rIdx) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(fontSize);
    const wrappedCells = headers.map((_, i) =>
      doc.splitTextToSize(stripWikiMarkup(row[i] || ''), Math.max(6, colWidths[i] - padX * 2)) as string[]
    );
    const maxLines = Math.max(1, ...wrappedCells.map((w) => w.length));
    const rowH = Math.min(maxLines * lineH + padY * 2, pageH - cursor.marginTop - marginBottom - 10);

    if (cursor.y + rowH > pageH - marginBottom) {
      addPageWithHeader(cursor);
      drawHeaderRow();
    }

    if (rIdx % 2 === 1) {
      doc.setFillColor(245, 243, 238); // soft parchment alt row
      doc.rect(marginX, cursor.y, usableW, rowH, 'F');
    }
    doc.setDrawColor(214, 211, 209); // stone-300 hairline
    doc.setLineWidth(0.15);
    doc.line(marginX, cursor.y + rowH, marginX + usableW, cursor.y + rowH);

    let cx = marginX;
    wrappedCells.forEach((lines, i) => {
      if (i === 0) {
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(28, 25, 23);
      } else {
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(68, 64, 60);
      }
      doc.text(lines, cx + padX, cursor.y + padY + lineH * 0.78);
      cx += colWidths[i];
    });
    cursor.y += rowH;
  });

  cursor.y += 4;
}

function drawBlock(cursor: PdfCursor, block: WikiSectionBlock): void {
  const { doc, marginX, usableW, pageH, marginBottom } = cursor;
  const bodySize = 9.0;
  const lineH = 4.2;

  if (block.type === 'paragraph' && block.text) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(bodySize);
    doc.setTextColor(41, 37, 36);
    const lines = doc.splitTextToSize(stripWikiMarkup(block.text), usableW) as string[];
    for (const line of lines) {
      if (cursor.y + lineH > pageH - marginBottom) addPageWithHeader(cursor);
      doc.text(line, marginX, cursor.y + 3);
      cursor.y += lineH;
    }
    cursor.y += 2.5;
    return;
  }

  if ((block.type === 'bullets' || block.type === 'steps') && block.items) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.7);
    doc.setTextColor(41, 37, 36);
    block.items.forEach((item, idx) => {
      const marker = block.type === 'steps' ? `${idx + 1}. ` : '- ';
      const lines = doc.splitTextToSize(stripWikiMarkup(item), usableW - 5) as string[];
      if (cursor.y + lineH > pageH - marginBottom) addPageWithHeader(cursor);
      doc.text(marker, marginX + 1, cursor.y + 3);
      lines.forEach((line) => {
        if (cursor.y + lineH > pageH - marginBottom) addPageWithHeader(cursor);
        doc.text(line, marginX + 5.5, cursor.y + 3);
        cursor.y += 3.9;
      });
      cursor.y += 1.0;
    });
    cursor.y += 2;
    return;
  }

  if (block.type === 'callout' && block.text) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.3);
    const lines = doc.splitTextToSize(stripWikiMarkup(block.text), usableW - 8) as string[];
    const boxH = lines.length * 3.8 + (block.title ? 7.5 : 4.5);
    ensureSpace(cursor, boxH + 2);
    if (block.tone === 'warning') {
      doc.setFillColor(254, 242, 242);
      doc.setDrawColor(185, 28, 28);
    } else if (block.tone === 'tip') {
      doc.setFillColor(254, 249, 231);
      doc.setDrawColor(180, 120, 24);
    } else {
      doc.setFillColor(245, 245, 244);
      doc.setDrawColor(120, 113, 108);
    }
    doc.setLineWidth(0.25);
    doc.rect(marginX, cursor.y, usableW, boxH, 'FD');
    let ty = cursor.y + 4.2;
    if (block.title) {
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(28, 25, 23);
      doc.text(stripWikiMarkup(block.title), marginX + 4, ty);
      ty += 4;
    }
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(55, 50, 46);
    doc.text(lines, marginX + 4, ty);
    cursor.y += boxH + 3.5;
    return;
  }

  if (block.type === 'table' && block.headers && block.rows) {
    drawTable(cursor, block.headers, block.rows);
  }
}

function drawArticleContent(cursor: PdfCursor, article: WikiArticle, categoryTitle: string): void {
  const { doc, marginX, usableW } = cursor;
  cursor.runningTitle = `${categoryTitle} - ${stripWikiMarkup(article.title)}`;

  // Breadcrumb
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(146, 64, 14); // amber-800
  doc.text(stripWikiMarkup(categoryTitle.toUpperCase()), marginX, cursor.y + 2.5);
  cursor.y += 5;

  // Title
  doc.setFont('times', 'bold');
  doc.setFontSize(19);
  doc.setTextColor(28, 25, 23);
  const titleLines = doc.splitTextToSize(stripWikiMarkup(article.title), usableW) as string[];
  doc.text(titleLines, marginX, cursor.y + 5.5);
  cursor.y += titleLines.length * 7.2 + 1;

  // Subtitle
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(9.2);
  doc.setTextColor(87, 83, 78);
  const subLines = doc.splitTextToSize(stripWikiMarkup(article.subtitle), usableW) as string[];
  doc.text(subLines, marginX, cursor.y + 2.5);
  cursor.y += subLines.length * 4 + 2;

  doc.setDrawColor(180, 120, 24);
  doc.setLineWidth(0.45);
  doc.line(marginX, cursor.y, marginX + usableW, cursor.y);
  cursor.y += 4.5;

  // Infobox summary bar (2-column compact grid)
  if (article.infobox.length > 0) {
    const infoRows = article.infobox.map((r) => [r.label, r.value]);
    drawTable(cursor, [article.infoboxTitle || 'Quick Facts', 'Value'], infoRows);
  }

  // Lead summary
  drawBlock(cursor, { type: 'paragraph', text: article.summary });

  // Sections (including live dynamic modifier catalogs)
  const sections = getResolvedArticleSections(article);
  for (const sec of sections) {
    ensureSpace(cursor, 14);
    doc.setFont('times', 'bold');
    doc.setFontSize(12.5);
    doc.setTextColor(41, 37, 36);
    doc.text(stripWikiMarkup(sec.heading), marginX, cursor.y + 4);
    cursor.y += 5.4;
    doc.setDrawColor(214, 211, 209);
    doc.setLineWidth(0.25);
    doc.line(marginX, cursor.y, marginX + usableW, cursor.y);
    cursor.y += 3.5;

    for (const block of sec.blocks) {
      drawBlock(cursor, block);
    }
    cursor.y += 2;
  }
}

function drawCoverPage(cursor: PdfCursor, title: string, subtitle: string): void {
  const { doc, pageW, pageH } = cursor;
  const counts = getLiveCatalogCounts();

  // Warm parchment-toned cover background
  doc.setFillColor(24, 21, 18); // deep stone charcoal
  doc.rect(0, 0, pageW, pageH, 'F');

  // Double gold rule border
  doc.setDrawColor(180, 134, 60);
  doc.setLineWidth(0.8);
  doc.rect(12, 12, pageW - 24, pageH - 24);
  doc.setLineWidth(0.25);
  doc.rect(15, 15, pageW - 30, pageH - 30);

  doc.setTextColor(217, 179, 108);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('ATLAS IMPERIALIS  -  OFFICIAL ENCYCLOPEDIA', pageW / 2, 54, { align: 'center' });

  doc.setTextColor(253, 243, 214);
  doc.setFont('times', 'bold');
  doc.setFontSize(34);
  const tLines = doc.splitTextToSize(stripWikiMarkup(title), pageW - 60) as string[];
  doc.text(tLines, pageW / 2, 82, { align: 'center' });

  const afterTitleY = 82 + tLines.length * 13;
  doc.setDrawColor(180, 134, 60);
  doc.setLineWidth(0.5);
  doc.line(pageW / 2 - 42, afterTitleY - 2, pageW / 2 + 42, afterTitleY - 2);

  doc.setTextColor(214, 206, 192);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(12);
  const sLines = doc.splitTextToSize(stripWikiMarkup(subtitle), pageW - 76) as string[];
  doc.text(sLines, pageW / 2, afterTitleY + 9, { align: 'center' });

  const statsY = pageH - 48;
  doc.setTextColor(217, 179, 108);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text(
    `${WIKI_ARTICLES.length} Articles  |  ${WIKI_CATEGORIES.length} Categories  |  ${counts.traits} Traits  |  ${counts.masteries} Masteries  |  ${counts.techs} Techs  |  ${counts.crimes} Crimes  |  ${counts.commodities} Goods`,
    pageW / 2,
    statsY,
    { align: 'center' }
  );

  doc.setTextColor(168, 162, 158);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    `Generated ${new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })}`,
    pageW / 2,
    pageH - 36,
    { align: 'center' }
  );
}

function applyHeadersAndFooters(
  doc: jsPDF,
  pageTitles: Map<number, string>,
  skipCover: boolean
): void {
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    if (skipCover && p === 1) continue;
    doc.setPage(p);
    const pw = doc.internal.pageSize.getWidth();
    const ph = doc.internal.pageSize.getHeight();
    const label = pageTitles.get(p) || 'Atlas Imperialis Wiki';

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(120, 113, 108);
    doc.text('Atlas Imperialis Wiki', 14, 9.5);
    doc.text(stripWikiMarkup(label).slice(0, 72), pw - 14, 9.5, { align: 'right' });

    doc.setDrawColor(214, 211, 209);
    doc.setLineWidth(0.2);
    doc.line(14, 11.2, pw - 14, 11.2);
    doc.line(14, ph - 11.5, pw - 14, ph - 11.5);

    doc.text(`Page ${p} of ${totalPages}`, pw / 2, ph - 7.5, { align: 'center' });
  }
}

export function exportWikiArticleToPdf(article: WikiArticle): string {
  const category = WIKI_CATEGORIES.find((c) => c.id === article.category);
  const categoryTitle = category?.title || 'Encyclopedia';
  const useLandscape = article.category === 'systems_modifiers';

  const doc = new jsPDF({
    orientation: useLandscape ? 'landscape' : 'portrait',
    unit: 'mm',
    format: 'a4',
  });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const cursor: PdfCursor = {
    doc,
    pageW,
    pageH,
    marginX: 14,
    marginTop: 16,
    marginBottom: 15,
    usableW: pageW - 28,
    y: 16,
    runningTitle: `${categoryTitle} - ${article.title}`,
  };

  drawArticleContent(cursor, article, categoryTitle);

  const pageTitles = new Map<number, string>();
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    pageTitles.set(p, `${categoryTitle} - ${article.title}`);
  }
  applyHeadersAndFooters(doc, pageTitles, false);

  const filename = `Atlas_Wiki_${sanitizeFileSlug(article.title)}.pdf`;
  doc.save(filename);
  return filename;
}

export function exportFullWikiToPdf(): string {
  // Landscape A4 gives exhaustive 5–7 column modifier tables generous breathing room
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const cursor: PdfCursor = {
    doc,
    pageW,
    pageH,
    marginX: 14,
    marginTop: 16,
    marginBottom: 15,
    usableW: pageW - 28,
    y: 16,
    runningTitle: 'Table of Contents',
  };

  drawCoverPage(
    cursor,
    'Atlas Imperialis Complete Wiki',
    'Operational Manual, Cross-System Interconnections, and Exhaustive Live Modifier Reference'
  );

  // Reserve TOC page(s) — 34 articles fits comfortably on 1 landscape page in 2 columns!
  doc.addPage();
  const tocPageNum = doc.getNumberOfPages();
  const pageTitles = new Map<number, string>();
  pageTitles.set(tocPageNum, 'Table of Contents');

  const tocEntries: Array<{ title: string; category: string; page: number }> = [];

  for (const cat of WIKI_CATEGORIES) {
    const arts = getArticlesByCategory(cat.id);
    for (const art of arts) {
      addPageWithHeader(cursor, `${cat.title} - ${art.title}`);
      const startPage = doc.getNumberOfPages();
      tocEntries.push({ title: art.title, category: cat.title, page: startPage });
      drawArticleContent(cursor, art, cat.title);
      const endPage = doc.getNumberOfPages();
      for (let p = startPage; p <= endPage; p++) {
        pageTitles.set(p, `${cat.title} - ${art.title}`);
      }
    }
  }

  // Backfill real Table of Contents onto tocPageNum
  doc.setPage(tocPageNum);
  doc.setFont('times', 'bold');
  doc.setFontSize(20);
  doc.setTextColor(28, 25, 23);
  doc.text('Table of Contents', 14, 24);
  doc.setDrawColor(180, 120, 24);
  doc.setLineWidth(0.45);
  doc.line(14, 27, pageW - 14, 27);

  const colW = (pageW - 38) / 2;
  const colPositions = [14, 14 + colW + 10];
  let colIdx = 0;
  let ty = 34;

  for (const cat of WIKI_CATEGORIES) {
    const catEntries = tocEntries.filter((e) => e.category === cat.title);
    const needed = 6 + catEntries.length * 4.5 + 3;
    if (ty + needed > pageH - 18 && colIdx === 0) {
      colIdx = 1;
      ty = 34;
    }
    const x = colPositions[colIdx];
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(146, 64, 14);
    doc.text(stripWikiMarkup(cat.title.toUpperCase()), x, ty);
    ty += 4.5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    for (const entry of catEntries) {
      doc.setTextColor(41, 37, 36);
      const label = stripWikiMarkup(entry.title);
      doc.text(label, x + 2, ty);
      doc.setTextColor(100, 95, 90);
      doc.text(String(entry.page), x + colW - 2, ty, { align: 'right' });
      doc.setDrawColor(231, 229, 228);
      doc.setLineWidth(0.15);
      doc.line(x + 2, ty + 1, x + colW - 2, ty + 1);
      ty += 4.4;
    }
    ty += 3.5;
  }

  applyHeadersAndFooters(doc, pageTitles, true);

  const filename = 'Atlas_Imperialis_Complete_Wiki.pdf';
  doc.save(filename);
  return filename;
}
