import type { GrammarExpanderApi } from './types';
import { GRAMMAR_BANK } from './dictionaries/grammarBank';

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function needsAnArticle(word: string): boolean {
  const clean = word.trim().toLowerCase();
  if (!clean) return false;
  // Exceptions with consonant glide onset ("you" or "w" sound)
  if (/^(?:one|once|uni|use|usu|ut[ei]|eur|ewe|uk)/.test(clean)) {
    return false;
  }
  return /^[aeiou]/.test(clean) || /^h(?:onest|onor|our|eir)/.test(clean);
}

function pluralizeWord(text: string): string {
  const s = text.trim();
  if (!s) return s;
  if (/(?:s|x|z|ch|sh)$/i.test(s)) return `${s}es`;
  if (/[^aeiou]y$/i.test(s)) return `${s.slice(0, -1)}ies`;
  return `${s}s`;
}

function pastTenseWord(text: string): string {
  const s = text.trim();
  if (!s) return s;
  if (s.endsWith('e')) return `${s}d`;
  if (/[^aeiou]y$/i.test(s)) return `${s.slice(0, -1)}ied`;
  return `${s}ed`;
}

function applyTokenModifier(value: string, mod: string): string {
  switch (mod.toLowerCase()) {
    case 'a':
    case 'an':
      return `${needsAnArticle(value) ? 'an' : 'a'} ${value}`;
    case 'cap':
    case 'capitalize':
      return value ? value.charAt(0).toUpperCase() + value.slice(1) : value;
    case 'lower':
    case 'lowercase':
      return value.toLowerCase();
    case 'upper':
    case 'uppercase':
      return value.toUpperCase();
    case 's':
    case 'plural':
      return pluralizeWord(value);
    case 'ed':
      return pastTenseWord(value);
    default:
      return value;
  }
}

function fixIndefiniteArticles(prose: string): string {
  return prose.replace(/\b(a|A)\s+([a-zA-Z][a-zA-Z'-]*)/g, (full, art: string, nextWord: string) => {
    if (needsAnArticle(nextWord)) {
      return `${art === 'A' ? 'An' : 'an'} ${nextWord}`;
    }
    return full;
  });
}

interface PoolHistory {
  lastChapter: number[];
  lastSeq: number[];
}

export class BookGrammarExpander implements GrammarExpanderApi {
  private seedState: number;
  private recentByKey = new Map<string, PoolHistory>();
  private currentStep = 0;
  private pickSeq = 0;
  private extraRules: Record<string, string[]>;

  constructor(seedKey: string, extraRules: Record<string, string[]> = {}) {
    this.seedState = hashStr(seedKey) || 1337;
    this.extraRules = extraRules;
  }

  public advanceChapterStep(chapterNum: number): void {
    this.currentStep = chapterNum;
  }

  public resetHistory(): void {
    this.recentByKey.clear();
    this.pickSeq = 0;
  }

  private nextRand(): number {
    // Mulberry32 deterministic step
    this.seedState = (this.seedState + 0x6d2b79f5) | 0;
    let t = Math.imul(this.seedState ^ (this.seedState >>> 15), 1 | this.seedState);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  public chance(probability: number): boolean {
    if (probability <= 0) return false;
    if (probability >= 1) return true;
    return this.nextRand() < probability;
  }

  /**
   * Selects an item from pool using a 3-chapter anti-repetition LRU cooldown window,
   * breaking intra-chapter ties by least-recently-picked sequence rather than index 0.
   */
  public pick<T>(pool: readonly T[], categoryKey = 'default'): T {
    if (pool.length === 0) {
      throw new Error(`BookGrammarExpander.pick called with empty pool (${categoryKey})`);
    }
    if (pool.length === 1) return pool[0];

    let history = this.recentByKey.get(categoryKey);
    if (!history) {
      history = {
        lastChapter: new Array(pool.length).fill(-99),
        lastSeq: new Array(pool.length).fill(0),
      };
      this.recentByKey.set(categoryKey, history);
    }
    while (history.lastChapter.length < pool.length) {
      history.lastChapter.push(-99);
      history.lastSeq.push(0);
    }

    const eligibleIndices: number[] = [];
    for (let i = 0; i < pool.length; i++) {
      if (this.currentStep - history.lastChapter[i] >= 3) {
        eligibleIndices.push(i);
      }
    }

    let chosenIdx: number;
    if (eligibleIndices.length > 0) {
      chosenIdx = eligibleIndices[Math.floor(this.nextRand() * eligibleIndices.length)];
    } else {
      // Fallback: pick among items with oldest (lastChapter, lastSeq)
      let oldestChapter = Infinity;
      let oldestSeq = Infinity;
      let tiedOldest: number[] = [];

      for (let i = 0; i < pool.length; i++) {
        const ch = history.lastChapter[i];
        const sq = history.lastSeq[i];
        if (ch < oldestChapter || (ch === oldestChapter && sq < oldestSeq)) {
          oldestChapter = ch;
          oldestSeq = sq;
          tiedOldest = [i];
        } else if (ch === oldestChapter && sq === oldestSeq) {
          tiedOldest.push(i);
        }
      }

      chosenIdx =
        tiedOldest.length > 0
          ? tiedOldest[Math.floor(this.nextRand() * tiedOldest.length)]
          : 0;
    }

    this.pickSeq += 1;
    history.lastChapter[chosenIdx] = this.currentStep;
    history.lastSeq[chosenIdx] = this.pickSeq;
    return pool[chosenIdx];
  }

  public pickMany<T>(
    pool: readonly T[],
    count: number,
    categoryKey = 'default'
  ): T[] {
    if (count <= 0 || pool.length === 0) return [];
    const target = Math.min(count, pool.length);
    const chosen: T[] = [];
    const seen = new Set<T>();

    for (let i = 0; i < target * 3 && chosen.length < target; i++) {
      const item = this.pick(pool, categoryKey);
      if (!seen.has(item)) {
        seen.add(item);
        chosen.push(item);
      }
    }
    if (chosen.length < target) {
      for (const item of pool) {
        if (!seen.has(item)) {
          seen.add(item);
          chosen.push(item);
          if (chosen.length >= target) break;
        }
      }
    }
    return chosen;
  }

  public pickWeighted<T>(
    entries: ReadonlyArray<{ item: T; weight: number }>,
    _categoryKey = 'weighted'
  ): T {
    if (entries.length === 0) {
      throw new Error('BookGrammarExpander.pickWeighted called with empty entries');
    }
    const valid = entries.filter((e) => e.weight > 0);
    const pool = valid.length > 0 ? valid : entries;
    const total = pool.reduce((sum, e) => sum + Math.max(0, e.weight), 0);
    if (total <= 0) return pool[Math.floor(this.nextRand() * pool.length)].item;

    let roll = this.nextRand() * total;
    for (const entry of pool) {
      roll -= Math.max(0, entry.weight);
      if (roll <= 0) return entry.item;
    }
    return pool[pool.length - 1].item;
  }

  public maybe(
    probability: number,
    template: string,
    localVars: Record<string, string | number> = {}
  ): string {
    return this.chance(probability) ? this.expand(template, localVars) : '';
  }

  public expand(
    template: string,
    localVars: Record<string, string | number> = {},
    depth = 0
  ): string {
    if (!template) return '';
    if (depth > 8) {
      // Strip unresolved token delimiters rather than leaking raw #token# tags
      return template.replace(/#([a-zA-Z0-9_]+)(?:\.[a-zA-Z0-9_]+)*#/g, '$1');
    }

    const expanded = template.replace(
      /#([a-zA-Z0-9_]+)((?:\.[a-zA-Z0-9_]+)*)#/g,
      (_full, token: string, modChain: string) => {
        let resolved: string;

        if (Object.prototype.hasOwnProperty.call(localVars, token)) {
          const rawVal = localVars[token];
          const strVal = rawVal === undefined || rawVal === null ? '' : String(rawVal);
          resolved = strVal.includes('#')
            ? this.expand(strVal, localVars, depth + 1)
            : strVal;
        } else {
          const pool = this.extraRules[token] || GRAMMAR_BANK[token];
          if (!pool || pool.length === 0) {
            resolved = token;
          } else {
            const chosen = this.pick(pool, `rule_${token}`);
            resolved = this.expand(chosen, localVars, depth + 1);
          }
        }

        if (modChain) {
          const mods = modChain.split('.').filter(Boolean);
          for (const mod of mods) {
            resolved = applyTokenModifier(resolved, mod);
          }
        }
        return resolved;
      }
    );

    return depth === 0 ? fixIndefiniteArticles(expanded) : expanded;
  }
}