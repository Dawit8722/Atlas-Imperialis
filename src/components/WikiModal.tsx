import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Search,
  Home,
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  ChevronDown,
  BookOpen,
  ExternalLink,
  List,
  Compass,
  Info,
  Lightbulb,
  AlertTriangle,
  Menu,
  Download,
  FileDown,
  Filter,
} from 'lucide-react';
import {
  getArticlesByCategory,
  getResolvedArticleSections,
  getWikiArticleById,
  searchWikiArticles,
  WIKI_ARTICLES,
  WIKI_CATEGORIES,
  WikiActionKind,
  WikiArticle,
  WikiCategoryId,
  WikiSectionBlock,
} from '../data/wikiArticles';
import type { ReaderFontSize, ReaderMeasure } from '../utils/uxPreferences';

export interface WikiModalProps {
  isOpen: boolean;
  initialArticleId?: string | null;
  onClose: () => void;
  readerMeasure?: ReaderMeasure;
  readerFontSize?: ReaderFontSize;
  onAction?: (action: WikiActionKind) => void;
}

const WIKI_LINK_REGEX = /\[\[([a-z0-9_]+)(?:\|([^\]]+))?\]\]/gi;

const DIAGRAM_NODES: Array<{
  id: string;
  label: string;
  sub: string;
  x: number;
  y: number;
}> = [
  { id: 'world_generation', label: 'Geography', sub: 'Biomes · Rivers', x: 85, y: 55 },
  { id: 'weather_seasons', label: 'Weather', sub: 'Seasons · Crises', x: 265, y: 55 },
  { id: 'commodities_markets', label: 'Markets & Mines', sub: 'Goods · Prices', x: 445, y: 55 },
  { id: 'fiscal_budget', label: 'Treasury & Banks', sub: 'Taxes · Loans', x: 625, y: 55 },
  { id: 'technology', label: 'Technology', sub: '23 Innovations', x: 85, y: 155 },
  { id: 'lifestyle_trees', label: 'Lifestyle', sub: '40 Masteries', x: 265, y: 155 },
  { id: 'feudal_hierarchy', label: 'Feudal & Loyalty', sub: 'Vassals · Factions', x: 445, y: 155 },
  { id: 'diplomacy_wars', label: 'War & Diplomacy', sub: 'Sieges · Fleets', x: 625, y: 155 },
  { id: 'cultures_languages', label: 'Culture & Faith', sub: 'Schisms · Print', x: 145, y: 255 },
  { id: 'dynasties_heraldry', label: 'Dynasties & Traits', sub: 'Heirs · Hooks', x: 355, y: 255 },
  { id: 'justice_crime', label: 'Justice & Crime', sub: 'Trials · Gravity', x: 565, y: 255 },
  { id: 'chronicles_ledger', label: 'Canonical Ledger', sub: 'Annals · Exports', x: 355, y: 345 },
];

const DIAGRAM_EDGES: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [0, 4], [2, 4], [3, 5], [5, 4], [3, 7],
  [5, 6], [6, 7], [2, 6], [4, 7], [4, 8], [8, 9], [9, 6], [9, 10],
  [10, 6], [7, 2], [6, 11], [7, 11], [9, 11], [10, 11], [3, 11],
];

const SystemsInterconnectionDiagram: React.FC<{ onNavigate: (id: string) => void }> = ({
  onNavigate,
}) => (
  <div className="rounded-xl border border-white/[0.1] bg-stone-900/55 p-3 sm:p-4">
    <div className="mb-2 flex items-center justify-between gap-2 text-[11px] text-stone-400">
      <span className="font-semibold uppercase tracking-wider text-amber-200/90">
        Interactive System Graph
      </span>
      <span>Click any node to open its article</span>
    </div>
    <div className="overflow-x-auto">
      <svg
        viewBox="0 0 710 392"
        className="w-full min-w-[540px] h-auto select-none"
        role="img"
        aria-label="RealmSmith system interconnection diagram"
      >
        <defs>
          <marker
            id="wiki-arrow"
            viewBox="0 0 8 8"
            refX="7"
            refY="4"
            markerWidth="5"
            markerHeight="5"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 7 4 L 0 7 z" fill="rgba(217,179,108,0.48)" />
          </marker>
        </defs>
        {DIAGRAM_EDGES.map(([a, b], idx) => {
          const from = DIAGRAM_NODES[a];
          const to = DIAGRAM_NODES[b];
          const dx = to.x - from.x;
          const dy = to.y - from.y;
          const dist = Math.hypot(dx, dy) || 1;
          const ox = (dx / dist) * 56;
          const oy = (dy / dist) * 23;
          return (
            <line
              key={idx}
              x1={from.x + ox * 0.85}
              y1={from.y + oy * 0.85}
              x2={to.x - ox * 0.92}
              y2={to.y - oy * 0.92}
              stroke="rgba(217,179,108,0.34)"
              strokeWidth="1.25"
              markerEnd="url(#wiki-arrow)"
            />
          );
        })}
        {DIAGRAM_NODES.map((node) => {
          const isLedger = node.id === 'chronicles_ledger';
          return (
            <g
              key={node.id}
              onClick={() => onNavigate(node.id)}
              className="cursor-pointer group"
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onNavigate(node.id);
                }
              }}
            >
              <rect
                x={node.x - 66}
                y={node.y - 24}
                width={132}
                height={48}
                rx={8}
                fill={isLedger ? 'rgba(120,76,22,0.35)' : 'rgba(28,25,23,0.92)'}
                stroke={isLedger ? 'rgba(245,158,11,0.75)' : 'rgba(255,255,255,0.16)'}
                strokeWidth="1.2"
                className="transition-colors group-hover:stroke-amber-400"
              />
              <text
                x={node.x}
                y={node.y - 3}
                textAnchor="middle"
                fill="#fde68a"
                fontSize="11.5"
                fontWeight="700"
                fontFamily="Cinzel, serif"
              >
                {node.label}
              </text>
              <text
                x={node.x}
                y={node.y + 12}
                textAnchor="middle"
                fill="#a8a29e"
                fontSize="9.2"
              >
                {node.sub}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  </div>
);

export const WikiModal: React.FC<WikiModalProps> = ({
  isOpen,
  initialArticleId = null,
  onClose,
  readerMeasure = 'comfortable',
  readerFontSize = 'base',
  onAction,
}) => {
  // Navigation history stack: null = Wiki Home Hub
  const [history, setHistory] = useState<Array<string | null>>([initialArticleId || null]);
  const [historyIdx, setHistoryIdx] = useState<number>(0);
  const [query, setQuery] = useState<string>('');
  const [tableFilter, setTableFilter] = useState<string>('');
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [mobileNavOpen, setMobileNavOpen] = useState<boolean>(false);
  const [expandedCats, setExpandedCats] = useState<Record<WikiCategoryId, boolean>>({
    getting_started: true,
    systems_modifiers: true,
    geography: true,
    governance: true,
    economy: true,
    warfare: true,
    society: true,
    chronicles_tools: true,
  });

  const contentRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (initialArticleId) {
      setHistory([initialArticleId]);
      setHistoryIdx(0);
    }
    setQuery('');
    setMobileNavOpen(false);
  }, [isOpen, initialArticleId]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const currentId = history[historyIdx] ?? null;
  const activeArticle: WikiArticle | undefined = currentId
    ? getWikiArticleById(currentId)
    : undefined;

  const resolvedSections = useMemo(
    () => (activeArticle ? getResolvedArticleSections(activeArticle) : []),
    [activeArticle]
  );

  const searchResults = useMemo(() => searchWikiArticles(query), [query]);

  const showExportToast = (msg: string) => {
    setExportNotice(msg);
    window.setTimeout(() => {
      setExportNotice((prev) => (prev === msg ? null : prev));
    }, 3400);
  };

  const handleExportFullPdf = () => {
    if (isExporting) return;
    setIsExporting(true);
    void import('../utils/wikiPdfExporter')
      .then(({ exportFullWikiToPdf }) => {
        const filename = exportFullWikiToPdf();
        showExportToast(`Saved ${filename}`);
      })
      .catch((err) => {
        showExportToast(
          err instanceof Error ? `PDF export failed: ${err.message}` : 'PDF export failed.'
        );
      })
      .finally(() => {
        setIsExporting(false);
      });
  };

  const handleExportArticlePdf = (art: WikiArticle) => {
    if (isExporting) return;
    setIsExporting(true);
    void import('../utils/wikiPdfExporter')
      .then(({ exportWikiArticleToPdf }) => {
        const filename = exportWikiArticleToPdf(art);
        showExportToast(`Saved ${filename}`);
      })
      .catch((err) => {
        showExportToast(
          err instanceof Error ? `PDF export failed: ${err.message}` : 'PDF export failed.'
        );
      })
      .finally(() => {
        setIsExporting(false);
      });
  };

  if (!isOpen) return null;

  const navigateTo = (targetId: string | null) => {
    const resolvedId = targetId ? getWikiArticleById(targetId)?.id ?? null : null;
    if (resolvedId === currentId && !query.trim()) {
      contentRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      setMobileNavOpen(false);
      return;
    }
    const nextHist = history.slice(0, historyIdx + 1);
    nextHist.push(resolvedId);
    setHistory(nextHist);
    setHistoryIdx(nextHist.length - 1);
    setQuery('');
    setTableFilter('');
    setMobileNavOpen(false);
    if (resolvedId) {
      const art = getWikiArticleById(resolvedId);
      if (art) {
        setExpandedCats((prev) => ({ ...prev, [art.category]: true }));
      }
    }
    window.requestAnimationFrame(() => {
      contentRef.current?.scrollTo({ top: 0, behavior: 'auto' });
    });
  };

  const goBack = () => {
    if (historyIdx <= 0) return;
    setHistoryIdx((i) => i - 1);
    setQuery('');
    window.requestAnimationFrame(() => {
      contentRef.current?.scrollTo({ top: 0, behavior: 'auto' });
    });
  };

  const goForward = () => {
    if (historyIdx >= history.length - 1) return;
    setHistoryIdx((i) => i + 1);
    setQuery('');
    window.requestAnimationFrame(() => {
      contentRef.current?.scrollTo({ top: 0, behavior: 'auto' });
    });
  };

  const scrollToSection = (sectionId: string) => {
    const el = contentRef.current?.querySelector(`[data-wiki-section="${sectionId}"]`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const renderRichText = (text: string) => {
    const parts: React.ReactNode[] = [];
    let lastIndex = 0;
    WIKI_LINK_REGEX.lastIndex = 0;
    let match: RegExpExecArray | null;
    let keySeq = 0;

    while ((match = WIKI_LINK_REGEX.exec(text)) !== null) {
      if (match.index > lastIndex) {
        parts.push(text.slice(lastIndex, match.index));
      }
      const targetId = match[1];
      const customLabel = match[2];
      const targetArticle = getWikiArticleById(targetId);
      const label = customLabel || targetArticle?.title || targetId;

      if (targetArticle) {
        parts.push(
          <button
            key={`wl-${keySeq++}`}
            type="button"
            onClick={() => navigateTo(targetArticle.id)}
            className="inline font-medium text-amber-300 underline decoration-amber-500/45 underline-offset-2 transition-colors hover:text-amber-200 hover:decoration-amber-300 cursor-pointer"
          >
            {label}
          </button>
        );
      } else {
        parts.push(label);
      }
      lastIndex = match.index + match[0].length;
    }

    if (lastIndex < text.length) {
      parts.push(text.slice(lastIndex));
    }
    return parts;
  };

  const textSizeClass =
    readerFontSize === 'sm' ? 'text-xs' : readerFontSize === 'lg' ? 'text-[15px]' : 'text-[13.5px]';
  const measureClass =
    readerMeasure === 'narrow'
      ? 'max-w-[60ch]'
      : readerMeasure === 'wide'
      ? 'max-w-none'
      : 'max-w-[78ch]';

  const renderBlock = (block: WikiSectionBlock, idx: number) => {
    if (block.type === 'paragraph' && block.text) {
      return (
        <p key={idx} className={`${textSizeClass} leading-relaxed text-stone-300`}>
          {renderRichText(block.text)}
        </p>
      );
    }

    if (block.type === 'bullets' && block.items) {
      return (
        <ul key={idx} className={`list-disc space-y-1.5 pl-5 ${textSizeClass} leading-relaxed text-stone-300`}>
          {block.items.map((item, i) => (
            <li key={i}>{renderRichText(item)}</li>
          ))}
        </ul>
      );
    }

    if (block.type === 'steps' && block.items) {
      return (
        <ol key={idx} className={`list-decimal space-y-1.5 pl-5 ${textSizeClass} leading-relaxed text-stone-300`}>
          {block.items.map((item, i) => (
            <li key={i}>{renderRichText(item)}</li>
          ))}
        </ol>
      );
    }

    if (block.type === 'table' && block.headers && block.rows) {
      const canFilter = Boolean(activeArticle?.filterableTables) && block.rows.length > 8;
      const ft = tableFilter.trim().toLowerCase();
      const visibleRows =
        canFilter && ft
          ? block.rows.filter((row) => row.some((cell) => cell.toLowerCase().includes(ft)))
          : block.rows;

      return (
        <div key={idx} className="space-y-2">
          {canFilter && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-400">
              <div className="relative w-full max-w-xs">
                <Filter className="pointer-events-none absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-stone-500" />
                <input
                  type="text"
                  value={tableFilter}
                  onChange={(e) => setTableFilter(e.target.value)}
                  placeholder="Filter rows in this table..."
                  className="w-full rounded-md border border-white/[0.1] bg-stone-950/90 py-1 pl-7 pr-6 text-[11px] text-stone-100 placeholder:text-stone-500 focus:border-amber-500/60 focus:outline-none"
                />
                {tableFilter && (
                  <button
                    type="button"
                    onClick={() => setTableFilter('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-stone-500 hover:text-stone-200 cursor-pointer"
                    aria-label="Clear filter"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
              <span className="font-mono tabular-nums text-stone-500">
                Showing {visibleRows.length} of {block.rows.length} rows
              </span>
            </div>
          )}
          <div className="overflow-x-auto rounded-lg border border-white/[0.1] bg-stone-900/45">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.1] bg-stone-900/90 text-amber-200/90">
                  {block.headers.map((h, i) => (
                    <th key={i} className="px-3 py-2 font-semibold whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {visibleRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={block.headers.length}
                      className="px-3 py-4 text-center text-stone-500"
                    >
                      No rows match &ldquo;{tableFilter}&rdquo;.
                    </td>
                  </tr>
                ) : (
                  visibleRows.map((row, rIdx) => (
                    <tr key={rIdx} className="hover:bg-white/[0.02]">
                      {row.map((cell, cIdx) => (
                        <td
                          key={cIdx}
                          className={`px-3 py-2 align-top leading-relaxed ${
                            cIdx === 0
                              ? 'font-medium text-stone-100 whitespace-nowrap'
                              : 'text-stone-300'
                          }`}
                        >
                          {renderRichText(cell)}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    if (block.type === 'callout' && block.text) {
      const tone = block.tone || 'info';
      const Icon = tone === 'tip' ? Lightbulb : tone === 'warning' ? AlertTriangle : Info;
      const boxTone =
        tone === 'warning'
          ? 'border-rose-700/45 bg-rose-950/25 text-rose-100'
          : tone === 'tip'
          ? 'border-amber-600/35 bg-amber-950/20 text-amber-100'
          : 'border-white/[0.1] bg-stone-900/60 text-stone-200';
      const iconTone =
        tone === 'warning' ? 'text-rose-400' : tone === 'tip' ? 'text-amber-400' : 'text-sky-400';

      return (
        <div key={idx} className={`flex items-start gap-3 rounded-lg border px-3.5 py-3 text-xs leading-relaxed ${boxTone}`}>
          <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconTone}`} />
          <div className="space-y-0.5">
            {block.title && <div className="font-semibold">{block.title}</div>}
            <p className="text-stone-300">{renderRichText(block.text)}</p>
          </div>
        </div>
      );
    }

    return null;
  };

  const activeCategory = activeArticle
    ? WIKI_CATEGORIES.find((c) => c.id === activeArticle.category)
    : undefined;

  const isSearching = query.trim().length > 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="RealmSmith Wiki"
      onClick={onClose}
      className="fixed inset-0 z-[88] flex items-center justify-center bg-black/78 p-2 sm:p-5 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex h-[min(860px,92vh)] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-white/[0.12] bg-stone-950 text-stone-100 shadow-2xl"
      >
        {/* Wiki Browser Bar */}
        <header className="flex shrink-0 items-center gap-2 sm:gap-3 border-b border-white/[0.08] bg-stone-900/75 px-3 sm:px-4 py-2.5">
          <button
            type="button"
            onClick={() => setMobileNavOpen((v) => !v)}
            className="rounded-md p-1.5 text-stone-300 hover:bg-white/[0.06] md:hidden cursor-pointer"
            aria-label="Toggle wiki index"
          >
            <Menu className="h-4 w-4" />
          </button>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => navigateTo(null)}
              title="Wiki Home"
              className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-amber-200 transition-colors hover:bg-white/[0.06] cursor-pointer"
            >
              <BookOpen className="h-4 w-4 text-amber-400" />
              <span className="hidden sm:inline font-cinzel text-sm font-bold tracking-wide">
                Atlas Wiki
              </span>
            </button>
            <button
              type="button"
              onClick={goBack}
              disabled={historyIdx <= 0}
              title="Back"
              className="rounded-md p-1.5 text-stone-300 transition-colors hover:bg-white/[0.06] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={goForward}
              disabled={historyIdx >= history.length - 1}
              title="Forward"
              className="rounded-md p-1.5 text-stone-300 transition-colors hover:bg-white/[0.06] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
            >
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => navigateTo(null)}
              title="Home Hub"
              className="rounded-md p-1.5 text-stone-300 transition-colors hover:bg-white/[0.06] cursor-pointer"
            >
              <Home className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="relative flex-1 min-w-0 max-w-md ml-auto">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-500" />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search mechanics, tech, ships, controls..."
              className="w-full rounded-lg border border-white/[0.1] bg-stone-950/90 py-1.5 pl-8 pr-7 text-xs text-stone-100 placeholder:text-stone-500 focus:border-amber-500/60 focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-stone-500 hover:text-stone-200 cursor-pointer"
                aria-label="Clear search"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={handleExportFullPdf}
            disabled={isExporting}
            title="Export complete Atlas Wiki to PDF"
            className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-600/15 px-2.5 py-1.5 text-[11px] font-medium text-amber-200 transition-colors hover:bg-amber-600/25 disabled:opacity-50 cursor-pointer shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{isExporting ? 'Exporting...' : 'Export Full PDF'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close wiki"
            className="rounded-md p-1.5 text-stone-400 transition-colors hover:bg-white/[0.06] hover:text-white cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        {exportNotice && (
          <div className="shrink-0 border-b border-amber-500/30 bg-amber-950/35 px-4 py-1.5 text-center text-[11px] font-medium text-amber-200">
            {exportNotice}
          </div>
        )}

        {/* Main Split: Sidebar Tree + Content Pane */}
        <div className="relative flex flex-1 min-h-0 overflow-hidden">
          {/* Category Tree Sidebar */}
          <aside
            className={`${
              mobileNavOpen ? 'flex absolute inset-y-0 left-0 z-20 w-72 shadow-2xl' : 'hidden'
            } md:flex md:static md:w-64 md:shadow-none shrink-0 flex-col overflow-y-auto border-r border-white/[0.08] bg-stone-950 p-3`}
          >
            <button
              type="button"
              onClick={() => navigateTo(null)}
              className={`mb-2 flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                !currentId && !isSearching
                  ? 'bg-amber-600/18 text-amber-200'
                  : 'text-stone-300 hover:bg-white/[0.04] hover:text-white'
              }`}
            >
              <Compass className="h-3.5 w-3.5 text-amber-400 shrink-0" />
              <span>Encyclopedia Home</span>
            </button>

            <div className="space-y-1">
              {WIKI_CATEGORIES.map((cat) => {
                const articles = getArticlesByCategory(cat.id);
                const open = expandedCats[cat.id];
                return (
                  <div key={cat.id} className="space-y-0.5">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedCats((prev) => ({ ...prev, [cat.id]: !prev[cat.id] }))
                      }
                      className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-[11px] font-semibold uppercase tracking-wider text-stone-400 transition-colors hover:bg-white/[0.03] hover:text-stone-200 cursor-pointer"
                    >
                      <span className="truncate">{cat.title}</span>
                      {open ? (
                        <ChevronDown className="h-3 w-3 shrink-0 text-stone-500" />
                      ) : (
                        <ChevronRight className="h-3 w-3 shrink-0 text-stone-500" />
                      )}
                    </button>
                    {open && (
                      <div className="space-y-0.5 pl-2">
                        {articles.map((art) => {
                          const isCurrent = activeArticle?.id === art.id && !isSearching;
                          return (
                            <button
                              key={art.id}
                              type="button"
                              onClick={() => navigateTo(art.id)}
                              className={`block w-full rounded-md px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                                isCurrent
                                  ? 'bg-amber-600/15 text-amber-200 font-medium'
                                  : 'text-stone-400 hover:bg-white/[0.04] hover:text-stone-100'
                              }`}
                            >
                              {art.title}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="mt-auto border-t border-white/[0.06] pt-3 px-2 text-[11px] text-stone-500 font-mono tabular-nums">
              {WIKI_ARTICLES.length} articles · {WIKI_CATEGORIES.length} sections
            </div>
          </aside>

          {/* Main Reader Pane */}
          <main ref={contentRef} className="flex-1 overflow-y-auto px-5 py-6 sm:px-9 sm:py-8">
            {isSearching ? (
              <div className="mx-auto max-w-3xl space-y-5">
                <div className="border-b border-white/[0.08] pb-3">
                  <div className="text-[11px] uppercase tracking-[0.2em] text-stone-500">
                    Search Results
                  </div>
                  <h2 className="mt-1 font-cinzel text-2xl font-bold text-amber-100">
                    &ldquo;{query.trim()}&rdquo;
                  </h2>
                  <p className="mt-1 text-xs text-stone-400 font-mono tabular-nums">
                    {searchResults.length}{' '}
                    {searchResults.length === 1 ? 'matching article' : 'matching articles'}
                  </p>
                </div>

                {searchResults.length === 0 ? (
                  <div className="rounded-lg border border-white/[0.08] bg-stone-900/40 p-6 text-center text-xs text-stone-400">
                    No encyclopedia entries matched that query. Try searching for{' '}
                    <span className="text-amber-200">siege</span>,{' '}
                    <span className="text-amber-200">lifestyle</span>,{' '}
                    <span className="text-amber-200">banking</span>,{' '}
                    <span className="text-amber-200">technology</span>, or{' '}
                    <span className="text-amber-200">builder</span>.
                  </div>
                ) : (
                  <div className="divide-y divide-white/[0.06] rounded-xl border border-white/[0.08] bg-stone-900/35">
                    {searchResults.map((art) => {
                      const cat = WIKI_CATEGORIES.find((c) => c.id === art.category);
                      return (
                        <button
                          key={art.id}
                          type="button"
                          onClick={() => navigateTo(art.id)}
                          className="block w-full p-4 text-left transition-colors hover:bg-white/[0.03] cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-cinzel text-sm font-semibold text-amber-200">
                              {art.title}
                            </span>
                            <span className="text-[11px] text-stone-500 whitespace-nowrap">
                              {cat?.title}
                            </span>
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-stone-400">
                            {art.summary}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : !activeArticle ? (
              /* Wiki Home Hub */
              <div className="mx-auto max-w-4xl space-y-8">
                <div className="border-b border-white/[0.1] pb-6 space-y-2.5">
                  <div className="flex items-center gap-2.5 text-[11px] uppercase tracking-[0.24em] text-amber-300/80">
                    <img
                      src="/realmsmith-logo.png?v=2"
                      alt=""
                      className="h-6 w-6 object-contain"
                      draggable={false}
                    />
                    <span>Official In-App Reference</span>
                  </div>
                  <h1 className="font-cinzel text-3xl sm:text-4xl font-bold text-amber-100">
                    RealmSmith Wiki
                  </h1>
                  <p className="max-w-2xl text-sm leading-relaxed text-stone-300">
                    Complete operational guide covering world generation, feudal statecraft, dynasties, lifestyle mastery trees, double-entry economics, land and naval warfare, justice, religions, technology diffusion, chronicles, and modding.
                  </p>
                  <div className="pt-2 flex flex-wrap items-center gap-3 text-xs text-stone-400">
                    <button
                      type="button"
                      onClick={() => navigateTo('system_interconnections')}
                      className="rounded-lg border border-amber-500/50 bg-amber-600/20 px-3.5 py-2 font-medium text-amber-100 transition-colors hover:bg-amber-600/30 cursor-pointer"
                    >
                      System Interconnections
                    </button>
                    <button
                      type="button"
                      onClick={handleExportFullPdf}
                      disabled={isExporting}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-stone-900 px-3.5 py-2 font-medium text-stone-200 transition-colors hover:border-amber-400/50 hover:text-amber-100 disabled:opacity-50 cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5 text-amber-400" />
                      <span>{isExporting ? 'Exporting PDF...' : 'Export Full Wiki PDF'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateTo('overview')}
                      className="text-stone-300 underline decoration-white/25 underline-offset-4 hover:text-amber-200 cursor-pointer"
                    >
                      Start with Overview
                    </button>
                    <span className="font-mono text-[11px] text-stone-500 tabular-nums">
                      {WIKI_ARTICLES.length} articles · {WIKI_CATEGORIES.length} categories
                    </span>
                  </div>
                </div>

                {/* Category Grid */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {WIKI_CATEGORIES.map((cat) => {
                    const articles = getArticlesByCategory(cat.id);
                    return (
                      <section
                        key={cat.id}
                        className="rounded-xl border border-white/[0.08] bg-stone-900/40 p-4 space-y-3"
                      >
                        <div>
                          <h2 className="font-cinzel text-sm font-semibold text-amber-100">
                            {cat.title}
                          </h2>
                          <p className="mt-0.5 text-xs text-stone-400 leading-relaxed">
                            {cat.description}
                          </p>
                        </div>
                        <ul className="divide-y divide-white/[0.05] text-xs">
                          {articles.map((art) => (
                            <li key={art.id}>
                              <button
                                type="button"
                                onClick={() => navigateTo(art.id)}
                                className="flex w-full items-center justify-between gap-2 py-1.5 text-left text-stone-300 transition-colors hover:text-amber-200 cursor-pointer"
                              >
                                <span>{art.title}</span>
                                <ChevronRight className="h-3 w-3 text-stone-600 shrink-0" />
                              </button>
                            </li>
                          ))}
                        </ul>
                      </section>
                    );
                  })}
                </div>
              </div>
            ) : (
              /* Full Article View with Encyclopedia Infobox & TOC */
              <article className="mx-auto max-w-5xl">
                {/* Breadcrumb */}
                <nav className="mb-3 flex flex-wrap items-center gap-1.5 text-[11px] text-stone-500">
                  <button
                    type="button"
                    onClick={() => navigateTo(null)}
                    className="hover:text-amber-200 cursor-pointer"
                  >
                    Wiki
                  </button>
                  <span>/</span>
                  <span>{activeCategory?.title}</span>
                  <span>/</span>
                  <span className="text-stone-300">{activeArticle.title}</span>
                </nav>

                {/* Header */}
                <div className="mb-6 flex flex-wrap items-start justify-between gap-4 border-b border-white/[0.1] pb-4">
                  <div className="min-w-0">
                    <h1 className="font-cinzel text-2xl sm:text-3xl font-bold text-amber-100">
                      {activeArticle.title}
                    </h1>
                    <p className="mt-1 text-sm text-stone-400">{activeArticle.subtitle}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleExportArticlePdf(activeArticle)}
                      disabled={isExporting}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-stone-900 px-3 py-1.5 text-xs font-medium text-stone-200 transition-colors hover:border-amber-400/50 hover:text-amber-100 disabled:opacity-50 cursor-pointer shrink-0"
                    >
                      <FileDown className="h-3.5 w-3.5 text-amber-400" />
                      <span>Export Page PDF</span>
                    </button>
                    {activeArticle.action && onAction && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onAction(activeArticle.action!.kind);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/45 bg-amber-600/15 px-3 py-1.5 text-xs font-medium text-amber-200 transition-colors hover:bg-amber-600/25 cursor-pointer shrink-0"
                      >
                        <span>{activeArticle.action.label}</span>
                        <ExternalLink className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Content + Right Infobox Grid */}
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_270px] lg:items-start">
                  {/* Lead & Sections */}
                  <div className={`space-y-6 ${measureClass}`}>
                    <p className={`${textSizeClass} leading-relaxed text-stone-200`}>
                      {renderRichText(activeArticle.summary)}
                    </p>

                    {activeArticle.diagram === 'system_interconnections' && (
                      <SystemsInterconnectionDiagram onNavigate={(id) => navigateTo(id)} />
                    )}

                    {/* Auto TOC when >= 2 sections */}
                    {resolvedSections.length >= 2 && (
                      <div className="rounded-lg border border-white/[0.08] bg-stone-900/45 p-3.5 text-xs">
                        <div className="mb-2 flex items-center gap-1.5 font-semibold text-stone-300">
                          <List className="h-3.5 w-3.5 text-amber-400" />
                          <span>Contents</span>
                        </div>
                        <ol className="space-y-1 pl-4 list-decimal text-stone-400">
                          {resolvedSections.map((sec) => (
                            <li key={sec.id}>
                              <button
                                type="button"
                                onClick={() => scrollToSection(sec.id)}
                                className="text-left text-amber-300/90 hover:text-amber-200 hover:underline cursor-pointer"
                              >
                                {sec.heading}
                              </button>
                            </li>
                          ))}
                        </ol>
                      </div>
                    )}

                    {/* Sections */}
                    {resolvedSections.map((sec) => (
                      <section
                        key={sec.id}
                        data-wiki-section={sec.id}
                        className="scroll-mt-4 space-y-3"
                      >
                        <h2 className="border-b border-white/[0.08] pb-1.5 font-cinzel text-lg font-semibold text-amber-100">
                          {sec.heading}
                        </h2>
                        <div className="space-y-3">
                          {sec.blocks.map((block, bIdx) => renderBlock(block, bIdx))}
                        </div>
                      </section>
                    ))}

                    {/* Related / See Also */}
                    {activeArticle.relatedIds.length > 0 && (
                      <section className="border-t border-white/[0.08] pt-5 space-y-3">
                        <h2 className="font-cinzel text-sm font-semibold uppercase tracking-wider text-stone-300">
                          See Also
                        </h2>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {activeArticle.relatedIds.map((rid) => {
                            const rel = getWikiArticleById(rid);
                            if (!rel) return null;
                            return (
                              <button
                                key={rel.id}
                                type="button"
                                onClick={() => navigateTo(rel.id)}
                                className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.08] bg-stone-900/45 px-3 py-2 text-left text-xs text-stone-200 transition-colors hover:border-amber-500/40 hover:text-amber-100 cursor-pointer"
                              >
                                <span className="truncate font-medium">{rel.title}</span>
                                <ChevronRight className="h-3.5 w-3.5 text-stone-500 shrink-0" />
                              </button>
                            );
                          })}
                        </div>
                      </section>
                    )}
                  </div>

                  {/* Encyclopedia Infobox */}
                  <aside className="rounded-xl border border-white/[0.1] bg-stone-900/60 overflow-hidden lg:sticky lg:top-0">
                    <div className="border-b border-white/[0.08] bg-stone-900 px-3.5 py-2.5 text-center font-cinzel text-xs font-bold tracking-wide text-amber-200">
                      {activeArticle.infoboxTitle || activeArticle.title}
                    </div>
                    <dl className="divide-y divide-white/[0.06] text-xs">
                      {activeArticle.infobox.map((row, idx) => (
                        <div key={idx} className="grid grid-cols-[105px_1fr] gap-2 px-3 py-2">
                          <dt className="font-medium text-stone-400">{row.label}</dt>
                          <dd className="text-stone-100 font-mono text-[11px] leading-snug">
                            {row.value}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </aside>
                </div>
                <footer className="mt-8 border-t border-white/[0.08] pt-4 text-[11px] text-stone-500 flex flex-wrap items-center justify-between gap-2">
                  <span>Credits &amp; NOTICE: Original simulation chronicle &amp; procedural cartography engine.</span>
                  <span>Fonts: Cinzel &amp; Lora (SIL Open Font License) · Icons: Lucide (ISC License).</span>
                </footer>
              </article>
            )}
          </main>
        </div>
      </div>
    </div>
  );
};
