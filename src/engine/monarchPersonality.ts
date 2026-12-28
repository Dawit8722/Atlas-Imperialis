import type { Character, Realm, WorldState } from '../types/world';

export type MonarchPersonalityArchetype =
  | 'Thrifty Builder'
  | 'Ruthless Tyrant'
  | 'Zealous Reformer'
  | 'Reckless Conqueror'
  | 'Balanced Sovereign';

export interface MonarchPersonalityWeights {
  ambition: number;      // 0..1 — territorial expansion, claims, grand standing
  ruthlessness: number;  // 0..1 — purges, executions, sanctuary breaches, plots
  piety: number;         // 0..1 — synods, heresy trials, Holy Site devotion
  thrift: number;        // 0..1 — treasury building, Emporiums, avoiding debt
  archetypeLabel: MonarchPersonalityArchetype;
}

function clamp01(v: number): number {
  return Math.max(0.08, Math.min(0.98, Math.round(v * 100) / 100));
}

function seedHash(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 1000) / 1000;
}

/**
 * Deterministically derives 4 behavioral weights (ambition, ruthlessness, piety, thrift)
 * and a readable monarch archetype from existing traits, education, devotion, and AI archetype.
 */
export function computeMonarchPersonalityWeights(c: Character): MonarchPersonalityWeights {
  const allTraits = [...(c.personalityTraits || []), ...(c.v17Traits || [])].map((t) => t.toLowerCase());
  const has = (re: RegExp) => allTraits.some((t) => re.test(t));
  const jitter = (salt: string) => (seedHash(`${c.id}_${salt}`) - 0.5) * 0.22;

  let ambition = 0.48 + jitter('amb');
  let ruthlessness = 0.42 + jitter('ruth');
  let piety = (c.devotion ?? 0.48) * 0.72 + 0.14 + jitter('piety');
  let thrift = 0.48 + jitter('thrift');

  if (has(/ambitious|arrogant|proud|bold|brave|greedy/)) ambition += 0.24;
  if (has(/content|humble|craven|shy|lazy/)) ambition -= 0.20;

  if (has(/cruel|sadist|wrathful|vengeful|callous|deceitful|arbitrary|tyran/)) ruthlessness += 0.28;
  if (has(/just|compassionate|forgiving|kind|honest|mercy|gentle/)) ruthlessness -= 0.22;

  if (has(/zealous|pious|devout|chaste|temperate|monk|faithful/)) piety += 0.28;
  if (has(/cynical|skeptic|heretic|hedonist|lustful|excommunicat/)) piety -= 0.24;

  if (has(/diligent|temperate|patient|steward|frugal|prudent|scholar/)) thrift += 0.26;
  if (has(/reckless|profligate|glutton|greedy|spendthrift|extravagant|impatient|wrathful/)) thrift -= 0.24;

  switch (c.aiArchetype) {
    case 'Warmonger Vanguard':
      ambition += 0.20;
      ruthlessness += 0.12;
      thrift -= 0.14;
      break;
    case 'Ruthless Schemer':
      ruthlessness += 0.24;
      ambition += 0.10;
      break;
    case 'Religious Zealot':
      piety += 0.26;
      break;
    case 'Benevolent Builder':
      thrift += 0.24;
      ruthlessness -= 0.14;
      ambition -= 0.06;
      break;
    case 'Honorable Paragon':
      piety += 0.14;
      ruthlessness -= 0.18;
      thrift += 0.10;
      break;
    case 'Hedonistic Tyrant':
      ruthlessness += 0.18;
      thrift -= 0.22;
      break;
    case 'Gluttonous Usurper':
      ambition += 0.18;
      ruthlessness += 0.14;
      thrift -= 0.18;
      break;
    case 'Vengeful Bastard':
      ruthlessness += 0.20;
      ambition += 0.12;
      break;
    case 'Scholarly Hermit':
      piety += 0.10;
      thrift += 0.16;
      ambition -= 0.14;
      break;
    default:
      break;
  }

  ambition = clamp01(ambition);
  ruthlessness = clamp01(ruthlessness);
  piety = clamp01(piety);
  thrift = clamp01(thrift);

  let archetypeLabel: MonarchPersonalityArchetype = 'Balanced Sovereign';
  if (thrift >= 0.68 && ambition < 0.72 && ruthlessness < 0.64) {
    archetypeLabel = 'Thrifty Builder';
  } else if (ruthlessness >= 0.68) {
    archetypeLabel = 'Ruthless Tyrant';
  } else if (piety >= 0.70) {
    archetypeLabel = 'Zealous Reformer';
  } else if (ambition >= 0.70 && thrift <= 0.48) {
    archetypeLabel = 'Reckless Conqueror';
  }

  return { ambition, ruthlessness, piety, thrift, archetypeLabel };
}

export function getMonarchPersonality(world: WorldState, realm?: Realm, actor?: Character): MonarchPersonalityWeights {
  const target = actor || (realm?.rulerId ? (world.characters || []).find((c) => c.id === realm.rulerId) : undefined);
  if (!target) {
    return { ambition: 0.5, ruthlessness: 0.45, piety: 0.5, thrift: 0.5, archetypeLabel: 'Balanced Sovereign' };
  }
  if (!target.personalityWeights) {
    target.personalityWeights = computeMonarchPersonalityWeights(target);
  }
  return target.personalityWeights;
}

export function ensureAllMonarchPersonalities(world: WorldState): void {
  for (const c of world.characters || []) {
    if (!c.personalityWeights) {
      c.personalityWeights = computeMonarchPersonalityWeights(c);
    }
  }
}

export function getMonarchWarAppetite(pw: MonarchPersonalityWeights): number {
  return Math.max(0.45, Math.min(1.65, 0.75 + pw.ambition * 0.65 + pw.ruthlessness * 0.25 - pw.thrift * 0.35));
}

export function getMonarchBuildPriority(pw: MonarchPersonalityWeights): number {
  return Math.max(0.6, Math.min(1.7, 0.7 + pw.thrift * 0.75 + (1 - pw.ambition) * 0.2));
}

export function getMonarchBorrowDebaseMult(pw: MonarchPersonalityWeights): number {
  return Math.max(0.35, Math.min(1.8, 0.6 + pw.ambition * 0.55 + (1 - pw.thrift) * 0.65));
}

export function getMonarchTyrannyMultiplier(pw: MonarchPersonalityWeights): number {
  return Math.max(0.5, Math.min(1.65, 0.65 + pw.ruthlessness * 0.85));
}

export function getMonarchPietySynodMult(pw: MonarchPersonalityWeights): number {
  return Math.max(0.5, Math.min(1.7, 0.6 + pw.piety * 0.95));
}
