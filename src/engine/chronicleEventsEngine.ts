import { Character, HistoricalEvent, Realm, WorldState } from '../types/world';
import { cloneWorldState } from '../utils/cloneWorldState';
import { isLandmarkHistoryEntry, recordEvictedHistoryCounts } from '../utils/historyArchive';
export { isLandmarkHistoryEntry, recordEvictedHistoryCounts };
import { computeCharacterStats } from './fantasyTables';
import { DiceRollMode, DiceRollResult, rollDiceCheck } from './diceEngine';
import {
  collectAllCharacterTraits,
  computeAIStrategyWeight,
  grantCharacterTrait,
  syncCharacterTraits,
} from './v17TraitDB';
import { RealmDiplomacyEngine } from './v17GrandStrategyEngine';
import { recordRealmBudgetExtra, recordRealmJournalEntry } from './economyEngine';
import { recordCharacterMemory } from './personalityEngine';
import { getActiveOptionalPlugins } from './optionalModules/pluginHost';
import { ReligionEngine } from './religion/religionEngine';
import { CultureEngine } from './culture/cultureEngine';
import { evaluatePersonalDecisionAlignment, type DecisionAxis } from './religion/religionDynamicsEngine';
import type { CommodityType } from '../types/economy';
import { nextDeterministicId } from './proceduralDepthCore';
import { appendToLedger, getChronicleFromLedger } from './canonicalLedgerEngine';
import type { LedgerQueryFilter } from '../types/depth';

export type ChronicleEventCategory =
  | 'Intrigue'
  | 'Warfare'
  | 'Romance'
  | 'Faith'
  | 'Mental Break'
  | 'Dynasty'
  | 'Stewardship'
  | 'Diplomacy';

export interface EventDiceCheck {
  statName: string;
  modifier: number;
  dc: number;
}

export interface EventOption {
  label: string;
  flavor: string;
  traitRequirements?: string[];
  traitConflicts?: string[];   // +35..+55 Stress if character owns any matching trait
  traitRelief?: string[];      // -20..-35 Stress if acting in character
  requiredAnyTrait?: string[]; // Locks option unless character owns at least one
  goldCost?: number;           // Minimum treasury (Crown or personal) required to choose this option
  diceCheck: EventDiceCheck;
  consequencesSummary: string[];
  execute: (
    char: Character,
    world: WorldState,
    roll: DiceRollResult
  ) => { outcomeText: string; updatedWorld: WorldState };
}

export function getCharacterAvailableGold(char: Character, world?: WorldState): number {
  const realm = world?.realms?.find((r) => r.id === char.realmId && r.rulerId === char.id);
  return Math.max(0, realm ? (realm.treasury ?? 0) : (char.treasury ?? 0));
}

export function canAffordEventOption(char: Character, option: EventOption, world?: WorldState): boolean {
  if (!option.goldCost || option.goldCost <= 0) return true;
  return getCharacterAvailableGold(char, world) >= option.goldCost;
}

export interface OptionTraitAlignment {
  isUnlocked: boolean;
  missingTraits: string[];
  matchedRequired: string[];
  matchedSynergy: string[];
  synergyBonus: number;
  matchedRelief: string[];
  reliefAmount: number;
  matchedConflicts: string[];
  conflictStress: number;
  netStressDelta: number;
}

export interface ChronicleEvent {
  id: string;
  title: string;
  category: ChronicleEventCategory;
  illustration: string;
  body: string;
  options: EventOption[];
}

export function collectAllTraitNamesLower(char: Character): Set<string> {
  const buckets = [
    ...(char.personalityTraits || []),
    ...(char.congenitalTraits || []),
    ...(char.lifestyleTraits || []),
    ...(char.commanderTraits || []),
    ...(char.physicalHealthTraits || []),
    ...(char.v17Traits || []),
    char.educationTrait || '',
    char.statusTrait || '',
  ];
  const out = new Set<string>();
  for (const t of buckets) {
    const clean = (t || '').trim().toLowerCase();
    if (clean) out.add(clean);
  }
  return out;
}

export function countMatchingTraits(
  char: Character,
  reqs?: string[]
): { matched: string[]; bonus: number } {
  if (!reqs || reqs.length === 0) return { matched: [], bonus: 0 };
  const owned = collectAllTraitNamesLower(char);
  const matched = reqs.filter((r) => owned.has(r.trim().toLowerCase()));
  const bonus = matched.length >= 2 ? 3 : matched.length === 1 ? 2 : 0;
  return { matched, bonus };
}

export function evaluateOptionTraitAlignment(
  char: Character,
  option: EventOption
): OptionTraitAlignment {
  const owned = collectAllTraitNamesLower(char);
  const reqAny = option.requiredAnyTrait || [];
  const matchedRequired = reqAny.filter((r) => owned.has(r.trim().toLowerCase()));
  const isUnlocked = reqAny.length === 0 || matchedRequired.length > 0;
  const missingTraits = isUnlocked ? [] : reqAny;

  const { matched: matchedSynergy, bonus: synergyBonus } = countMatchingTraits(
    char,
    option.traitRequirements
  );

  const reliefList = option.traitRelief || option.traitRequirements || [];
  const matchedRelief = reliefList.filter((r) => owned.has(r.trim().toLowerCase()));
  const reliefAmount =
    matchedRelief.length >= 2 ? 30 : matchedRelief.length === 1 ? 22 : 0;

  const conflictList = option.traitConflicts || [];
  const matchedConflicts = conflictList.filter((c) => owned.has(c.trim().toLowerCase()));
  const conflictStress =
    matchedConflicts.length >= 2 ? 55 : matchedConflicts.length === 1 ? 40 : 0;

  const netStressDelta = conflictStress - reliefAmount;
  return {
    isUnlocked,
    missingTraits,
    matchedRequired,
    matchedSynergy,
    synergyBonus,
    matchedRelief,
    reliefAmount,
    matchedConflicts,
    conflictStress,
    netStressDelta,
  };
}

/**
 * Translates trait synergy/conflict into tabletop roll mode for chronicle event checks.
 * Strong alignment (2+ matching traits with no conflict) grants Advantage (3d10 drop lowest).
 * Acting against nature (conflict with no synergy) imposes Disadvantage (3d10 drop highest).
 */
export function computeChronicleOptionRollMode(alignment: OptionTraitAlignment): DiceRollMode {
  if (alignment.matchedSynergy.length >= 2 && alignment.matchedConflicts.length === 0) {
    return 'advantage';
  }
  if (alignment.matchedConflicts.length >= 1 && alignment.matchedSynergy.length === 0) {
    return 'disadvantage';
  }
  return 'normal';
}

export function scoreEventOptionForAI(char: Character, option: EventOption, world?: WorldState): number {
  const alignment = evaluateOptionTraitAlignment(char, option);
  if (!alignment.isUnlocked || !canAffordEventOption(char, option, world)) return -9999;

  const allTraits = collectAllCharacterTraits(char);
  const gravitasW = computeAIStrategyWeight(allTraits, 'SOVEREIGN_GRAVITAS');
  const dynastyW = computeAIStrategyWeight(allTraits, 'ROMANCE_AND_DYNASTY');

  let score = 20 + alignment.synergyBonus * 8 + alignment.reliefAmount * 0.85 - alignment.conflictStress * 1.9;
  const text = `${option.label} ${option.flavor}`.toLowerCase();
  const hasCompassionate = allTraits.some((t) => t === 'Compassionate' || t === 'Forgiving' || t === 'Just');
  const hasCruel = allTraits.some((t) => t === 'Sadistic' || t === 'Callous' || t === 'Arbitrary');

  if (hasCompassionate && /(blackmail|extort|torture|cruel|inquisitor|seize|redirect|excise|slam)/.test(text)) {
    score -= 90;
  }
  if (hasCruel && /(forgive|burn the parchment|mercy|toleration|bread to the commons)/.test(text)) {
    score -= 45;
  }
  const isMonarchActor =
    char.role === 'Monarch' || char.titleTier === 'King' || char.titleTier === 'Emperor';
  if (isMonarchActor && option.label.toLowerCase().includes('accept the duel in person')) {
    const martialKing = allTraits.some(
      (t) => t === 'Brave' || t === 'Wrathful' || t === 'Legendary Blademaster'
    );
    score -= martialKing ? 18 : 60;
  }
  if (isMonarchActor && option.label.toLowerCase().includes('command champion')) {
    score += 22;
  }
  score += Math.round((gravitasW + dynastyW) * 5);

  if (world) {
    const axes: Partial<Record<DecisionAxis, number>> = {};
    if (/(pray|shrine|tithe|clergy|abbot|monastery|pilgrim|sanctuary|votive|blessing|penance)/.test(text)) axes.piety = 1;
    if (/(mercy|forgive|pardon|clemency|alms|spare|relief|hospital|charity)/.test(text)) axes.mercy = 1;
    if (/(inquisit|heresy|purge|crusade|smite|infidel|zeal|burn|excommun)/.test(text)) axes.zeal = 1;
    if (/(bribe|tax|coin|gold|tariff|mint|confiscate|seize|exchequer|toll|loan|usury)/.test(text)) axes.avarice = 1;
    if (/(duel|champion|honor|chival|gauntlet|sword|lance|combat)/.test(text)) axes.honor_duel = 1;
    if (/(assize|court|verdict|judge|law|statute|wergild|charter|fair)/.test(text)) axes.justice_fairness = 1;
    if (/(scholar|codex|library|academy|press|treatise|astronom|apothecary|chronicle)/.test(text)) axes.scholarship = 1;
    if (/(tolerat|syncret|plural|stranger|foreign|minority|welcome|asylum)/.test(text)) axes.tolerance = 1;
    if (/(fast|austere|frugal|humble|renounce|ascetic)/.test(text)) axes.austerity = 1;
    if (/(envoy|treaty|embassy|parley|reconcile|concil|marry|betroth)/.test(text)) axes.diplomacy = 1;
    if (/(usurp|ambition|crown|dominion|claim|subjugate|expand)/.test(text)) axes.ambition = 1;

    const commodityKeywords: Array<[RegExp, CommodityType]> = [
      [/\bwine\b|vineyard/, 'Wine'],
      [/\bale\b|\bbeer\b|tavern/, 'Ale & Beer'],
      [/spirit|brandy|liquor/, 'Distilled Spirits'],
      [/\bsilk\b/, 'Silk'],
      [/\bspice/, 'Spices'],
      [/\biron\b|forge/, 'Iron'],
      [/\bsilver\b/, 'Silver'],
      [/\bgold\b|bullion/, 'Gold'],
      [/incense|myrrh/, 'Incense'],
      [/relic/, 'Holy Relics'],
      [/paper|codex|codices|book|press/, 'Paper & Codices'],
      [/blackpowder|gunpowder|bombard/, 'Blackpowder'],
    ];
    const mentionedGoods: CommodityType[] = [];
    for (const [rx, comm] of commodityKeywords) {
      if (rx.test(text)) mentionedGoods.push(comm);
    }

    if (Object.keys(axes).length > 0 || mentionedGoods.length > 0) {
      const align = evaluatePersonalDecisionAlignment(char, world, axes, mentionedGoods);
      score += Math.round(align.score * 0.65);
    }
  }

  return score;
}

function removeTrait(arr: string[] | undefined, trait: string): string[] {
  return Array.isArray(arr) ? arr.filter((t) => t !== trait) : [];
}

function formatHouseOrActor(char: Character, fallback?: string): string {
  const clean = (char.houseName || '').trim();
  if (!clean) return fallback || char.name;
  return /^(?:House|Guildhouse|Syndicate|Yeomanry|Order of|League of|The\s+)\b/i.test(clean)
    ? clean
    : `House ${clean}`;
}



export function pruneHistoryWithLandmarks(
  combined: HistoricalEvent[],
  maxLen = 4500,
  world?: WorldState
): HistoricalEvent[] {
  const ordered = [...combined].sort((a, b) => (b.year || 0) - (a.year || 0));
  if (ordered.length <= maxLen) return ordered;

  // Keep the newest 65% intact, and trim routine chatter from older years first
  const keepRecentCount = Math.floor(maxLen * 0.65);
  const recent = ordered.slice(0, keepRecentCount);
  const older = ordered.slice(keepRecentCount);

  const pinned = older.filter((ev) => {
    const id = (ev.id || '').toLowerCase();
    return id === 'hist_1' || id === 'hist_2';
  });
  const pinnedIds = new Set(pinned.map((ev) => ev.id));

  const otherLandmarks = older.filter((ev) => !pinnedIds.has(ev.id) && isLandmarkHistoryEntry(ev));
  const routine = older.filter((ev) => !pinnedIds.has(ev.id) && !isLandmarkHistoryEntry(ev));
  const remainingSlots = Math.max(0, maxLen - recent.length);

  let keptLandmarks: HistoricalEvent[] = [...pinned.slice(0, remainingSlots)];
  const slotsAfterPinned = Math.max(0, remainingSlots - keptLandmarks.length);

  if (otherLandmarks.length <= slotsAfterPinned) {
    keptLandmarks = [...keptLandmarks, ...otherLandmarks];
  } else if (slotsAfterPinned > 0) {
    // Preserve both earliest founding-era landmarks (tail of newest-first list) and newest landmarks
    const oldestQuota = Math.max(1, Math.floor(slotsAfterPinned * 0.35));
    const newestQuota = Math.max(0, slotsAfterPinned - oldestQuota);
    const newestLandmarks = otherLandmarks.slice(0, newestQuota);
    const oldestLandmarks = otherLandmarks.slice(
      Math.max(newestQuota, otherLandmarks.length - oldestQuota)
    );
    keptLandmarks = [...keptLandmarks, ...newestLandmarks, ...oldestLandmarks];
  }

  const routineSlots = Math.max(0, remainingSlots - keptLandmarks.length);
  const keptOlder = [...keptLandmarks, ...routine.slice(0, routineSlots)].sort((a, b) => b.year - a.year);
  if (world) {
    const keptSet = new Set(keptOlder);
    const evicted = older.filter((ev) => !keptSet.has(ev));
    recordEvictedHistoryCounts(world, evicted);
  }
  return [...recent, ...keptOlder];
}

function pushHistoryEntry(world: WorldState, entry: HistoricalEvent): void {
  appendToLedger(world, {
    id: entry.id,
    year: entry.year,
    month: (entry.meta?.month as number | undefined) ?? world.month ?? 1,
    category: entry.category,
    title: entry.title,
    description: entry.description,
    primaryActorId: entry.primaryActorId,
    secondaryActorId: entry.secondaryActorId,
    realmId: entry.realmId,
    tags: entry.tags,
    chainId: entry.chainId,
    causeEventId: entry.causeEventId,
    rootCauseTag: entry.rootCauseTag as Parameters<typeof appendToLedger>[1]['rootCauseTag'],
    sourceSystem: entry.sourceSystem || 'chronicle_events',
    warRecord: entry.warRecord,
    meta: entry.meta,
    mirrorToHistory: true,
    evaluateCausation: true,
  });
  if (world.history && world.history.length > 4500) {
    world.history = pruneHistoryWithLandmarks(world.history, 4500, world);
  }
}

export function getChronicleEntries(
  world: WorldState,
  filter?: LedgerQueryFilter
): HistoricalEvent[] {
  return getChronicleFromLedger(world, filter);
}

export function computeChronicleEventWealthScale(char: Character, realm?: Realm): number {
  if (realm && realm.rulerId === char.id) {
    const rep = realm.budget?.lastReport;
    const monthlyRev = rep
      ? (rep.domainTax || 0) + (rep.vassalTax || 0) + (rep.customsTariffs || 0) + (rep.mintingIncome || 0)
      : Math.max(25, (realm.treasury || 100) * 0.15);
    return Math.max(0.75, Math.min(4.0, monthlyRev / 60));
  }
  const personalTreasury = char.treasury ?? 50;
  return Math.max(0.75, Math.min(3.5, personalTreasury / 60));
}

function spendOrEarnRealmOrPersonalGold(
  char: Character,
  realm: Realm | undefined,
  world: WorldState,
  delta: number,
  budgetKey?: 'diplomacyAndPatronage' | 'religiousPatronage' | 'administrationAndJustice' | 'scutageAndAidsIncome' | 'militaryCapex'
): boolean {
  const scale = computeChronicleEventWealthScale(char, realm);
  const scaledDelta = Math.round(delta * scale * 10) / 10;
  const effectiveKey = scaledDelta > 0 ? 'scutageAndAidsIncome' : budgetKey;

  if (realm && realm.rulerId === char.id) {
    const avail = Math.max(0, realm.treasury || 0);
    if (scaledDelta < 0 && avail < Math.abs(scaledDelta)) return false;
    realm.treasury = Math.max(0, Math.round((avail + scaledDelta) * 10) / 10);
    if (effectiveKey) {
      recordRealmBudgetExtra(realm, world, effectiveKey, Math.abs(scaledDelta));
    }
    recordRealmJournalEntry(realm, world, {
      statementScope: 'Operating',
      debitAccount: scaledDelta > 0 ? 'Crown Fisc Cash Vault' : (effectiveKey || 'General Court Expense'),
      creditAccount: scaledDelta > 0 ? 'Feudal Incidentals & Aids' : 'Crown Fisc Cash Vault',
      amount: Math.abs(scaledDelta),
      memo: `Chronicle event resolution (${char.name})`,
      counterparty: char.name,
    });
    return true;
  } else {
    const avail = Math.max(0, char.treasury || 0);
    if (scaledDelta < 0 && avail < Math.abs(scaledDelta)) return false;
    char.treasury = Math.max(0, Math.round((avail + scaledDelta) * 10) / 10);
    return true;
  }
}

function statMod(val: number): number {
  return Math.round((val - 10) * 0.5);
}

function findOtherRealm(world: WorldState, currentRealmId: string, seedKey = ''): Realm | undefined {
  const others = world.realms.filter((r) => r.id !== currentRealmId);
  if (others.length === 0) return undefined;
  let h = 2166136261;
  for (let i = 0; i < seedKey.length; i++) {
    h ^= seedKey.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return others[(h >>> 0) % others.length];
}

function findCourtierFallback(
  world: WorldState,
  char: Character,
  realmId: string,
  preferred?: Character
): Character {
  if (preferred && preferred.id !== char.id && preferred.isAlive !== false) return preferred;
  const sameRealm = world.characters.find(
    (c) => c.isAlive !== false && c.realmId === realmId && c.id !== char.id
  );
  if (sameRealm) return sameRealm;
  const anyLiving = world.characters.find((c) => c.isAlive !== false && c.id !== char.id);
  return anyLiving || char;
}

export function generateChronicleEvent(
  character: Character,
  world: WorldState,
  options?: { seedOffset?: number; excludeIds?: string[] }
): ChronicleEvent {
  const stats = computeCharacterStats(character);
  const realm = world.realms.find((r) => r.id === character.realmId) || world.realms[0];
  const realmId = realm?.id || character.realmId;
  const realmName = realm?.name || 'the Realm';
  const capitalBurg =
    world.burgs.find((b) => b.id === realm?.capitalBurgId) ||
    world.burgs.find((b) => b.stateId === realmId) ||
    world.burgs[0];
  const charRel = ReligionEngine.getCompiledReligion(world, character.religionId || realm?.religionId || realm?.religion);
  const charCult = CultureEngine.getCompiledCulture(world, character.cultureId || character.realmCultureId || realm?.cultureId || realm?.culture);
  const clergyNoun = charRel?.clergyTitle || 'Prelate';
  const clergyPlural = charRel?.clergyPlural || 'clergy';
  const sanctuaryNoun = charRel?.sanctuaryNoun || 'sanctuary';
  const pluralSanctuary = charRel?.pluralSanctuary || 'sanctuaries';
  const sacredText = charRel?.sacredText || 'Sacred Writ';
  const sealNoun = charRel?.sealNoun || 'synod seal';

  const rival = world.characters.find((c) => c.id === character.rivalId && c.isAlive !== false);
  const spouse = world.characters.find((c) => c.id === character.spouseId && c.isAlive !== false);
  const lover = world.characters.find((c) => c.id === character.loverId && c.isAlive !== false);
  const friend = world.characters.find((c) => c.id === character.friendId && c.isAlive !== false);
  const heir =
    world.characters.find((c) => c.id === character.heirId && c.isAlive !== false) ||
    world.characters.find(
      (c) =>
        c.isAlive !== false &&
        c.id !== character.id &&
        (c.knownFatherId === character.id || c.motherId === character.id)
    );
  const spymaster = world.characters.find(
    (c) => c.realmId === realmId && c.role === 'Spymaster' && c.isAlive !== false && c.id !== character.id
  );
  const champion = world.characters.find(
    (c) => c.realmId === realmId && c.role === 'Court Champion' && c.isAlive !== false && c.id !== character.id
  );
  const courtier = findCourtierFallback(world, character, realmId, rival || spymaster);
  const duelRival =
    rival ||
    world.characters.find((c) => c.realmId !== realmId && c.isAlive !== false) ||
    courtier;
  const foreignRealm = findOtherRealm(world, realmId, `${character.id}_${world.currentYear}`);
  const foreignRuler = foreignRealm
    ? world.characters.find((c) => c.id === foreignRealm.rulerId && c.isAlive !== false)
    : undefined;

  const isExpectant =
    character.physicalHealthTraits?.includes('Pregnant') ||
    typeof character.monthsPregnant === 'number' ||
    Boolean(spouse?.physicalHealthTraits?.includes('Pregnant')) ||
    typeof spouse?.monthsPregnant === 'number';

  const ownedTraits = collectAllTraitNamesLower(character);
  const actorHouse = formatHouseOrActor(character);
  const uid = nextDeterministicId(world, 'ce');

  const candidates: Array<{ weight: number; build: () => ChronicleEvent }> = [
    // 1. Mental Break (rare priority only at stress >= 100 with 5-year cooldown)
    {
      weight:
        character.stress >= 100 && (character.stressCooldownUntilYear ?? -999) <= world.currentYear
          ? 5
          : 0,
      build: () => ({
        id: 'mental_break_event',
        title: 'Mental Break: The Burden of Feudal Rule',
        category: 'Mental Break',
        illustration: '⚡',
        body: `The relentless demands of governance, whispered conspiracies behind velvet hangings, and the dread of betrayal have frayed ${character.name}'s composure. Tension throbs behind the temples like a siege battering ram against oak gates. The mind seeks an outlet before judgment gives way.`,
        options: [
          {
            label: 'Drown the turmoil in spiced vintage and sweet cellar barrels',
            flavor: '"Just one more goblet before the dawn councils begin..."',
            traitRequirements: ['Gregarious', 'Gluttonous'],
            traitRelief: ['Gluttonous', 'Gregarious', 'Drunkard'],
            traitConflicts: ['Temperate', 'Zealous'],
            diceCheck: { statName: 'Stewardship', modifier: statMod(stats.stewardship), dc: 11 },
            consequencesSummary: [
              'Success: -90 Stress, gain Drunkard',
              'Critical: -110 Stress without scandal',
              'Failure: -55 Stress & -80 Prestige',
            ],
            execute: (char, w, roll) => {
              const updated = cloneWorldState(w);
              const targetChar = updated.characters.find((c) => c.id === char.id)!;
              const stressDrop =
                roll.tier === 'critical_success' ? 110 : roll.tier === 'success' ? 90 : roll.tier === 'partial' ? 75 : 55;
              targetChar.stress = Math.max(0, targetChar.stress - stressDrop);
              targetChar.stressCooldownUntilYear = updated.currentYear + 5;
              if (roll.tier !== 'critical_success') {
                const drankRes = grantCharacterTrait(targetChar, 'Drunkard', 'lifestyleTraits');
                if (drankRes.added) {
                  targetChar.stressCopingMechanism = 'Drunkard';
                }
              }
              if (roll.tier === 'failure' || roll.tier === 'critical_failure') {
                targetChar.prestige = Math.max(0, targetChar.prestige - 80);
              }
              pushHistoryEntry(updated, {
                id: `hist_coping_${uid}`,
                year: updated.currentYear,
                title: `${char.name} Embraced the Cask`,
                category: 'Dynastic Drama',
                description: `${char.name} sought solace in the wine vaults (${roll.tierLabel}).`,
                primaryActorId: char.id,
                realmId: char.realmId,
              });
              const outcomeText =
                roll.tier === 'critical_success'
                  ? `Quiet respite in the vaults! ${char.name} relieved ${stressDrop} Stress without losing court composure.`
                  : roll.tier === 'failure' || roll.tier === 'critical_failure'
                  ? `A drunken scene echoed through the hall! Relieved ${stressDrop} Stress, gained Drunkard, and lost 80 Prestige.`
                  : `${char.name} sought solace in wine. Relieved ${stressDrop} Stress and gained the Drunkard trait.`;
              return { outcomeText, updatedWorld: updated };
            },
          },
          {
            label: 'Bar the oak chamber doors and refuse all audiences',
            flavor: '"Leave me in peace! Grant me silence and candlelight."',
            traitRequirements: ['Shy', 'Calm', 'Scholar'],
            traitRelief: ['Shy', 'Calm', 'Reclusive', 'Scholar'],
            traitConflicts: ['Gregarious', 'Ambitious'],
            diceCheck: { statName: 'Learning', modifier: statMod(stats.learning), dc: 12 },
            consequencesSummary: [
              'Success: -75 Stress, gain Reclusive',
              'Critical: -95 Stress & +60 Piety',
              'Failure: -45 Stress & rumors spread',
            ],
            execute: (char, w, roll) => {
              const updated = cloneWorldState(w);
              const targetChar = updated.characters.find((c) => c.id === char.id)!;
              const stressDrop =
                roll.tier === 'critical_success' ? 95 : roll.tier === 'success' ? 75 : roll.tier === 'partial' ? 60 : 45;
              targetChar.stress = Math.max(0, targetChar.stress - stressDrop);
              targetChar.stressCooldownUntilYear = updated.currentYear + 5;
              const recluseRes = grantCharacterTrait(targetChar, 'Reclusive', 'lifestyleTraits');
              if (recluseRes.added) {
                targetChar.stressCopingMechanism = 'Reclusive';
              }
              if (roll.tier === 'critical_success') targetChar.piety += 60;
              syncCharacterTraits(targetChar);
              pushHistoryEntry(updated, {
                id: `hist_recluse_${uid}`,
                year: updated.currentYear,
                title: `${char.name} Withdrew Into Solitude`,
                category: 'Dynastic Drama',
                description: `${char.name} sealed the inner chambers to weather courtly strain (${roll.tierLabel}).`,
                primaryActorId: char.id,
                realmId: char.realmId,
              });
              return {
                outcomeText:
                  roll.tier === 'critical_success'
                    ? `${char.name} turned solitude into serene contemplation. Relieved ${stressDrop} Stress and gained +60 Piety.`
                    : `${char.name} retreated behind barred doors. Relieved ${stressDrop} Stress and gained Reclusive.`,
                updatedWorld: updated,
              };
            },
          },
          {
            label: 'Channel manic anxiety into dawn blade drills',
            flavor: '"Iron does not lie. Sweat and steel will purge this weakness."',
            traitRequirements: ['Brave', 'Diligent', 'Skilled Tactician'],
            traitRelief: ['Brave', 'Diligent', 'Athletic', 'Wrathful'],
            traitConflicts: ['Craven', 'Lazy'],
            diceCheck: { statName: 'Martial', modifier: statMod(stats.martial), dc: 13 },
            consequencesSummary: [
              'Success: Gain Athletic, -80 Stress, +3 Prowess',
              'Critical: -100 Stress, +4 Prowess & +80 Prestige',
              'Failure: -35 Stress & bruised sword-arm',
            ],
            execute: (char, w, roll) => {
              const updated = cloneWorldState(w);
              const targetChar = updated.characters.find((c) => c.id === char.id)!;
              targetChar.stressCooldownUntilYear = updated.currentYear + 5;
              if (roll.tier === 'failure' || roll.tier === 'critical_failure') {
                targetChar.stress = Math.max(0, targetChar.stress - 35);
                pushHistoryEntry(updated, {
                  id: `hist_drillfail_${uid}`,
                  year: updated.currentYear,
                  title: `Grueling Yard Drills for ${char.name}`,
                  category: 'Dynastic Drama',
                  description: `${char.name} pushed hard in the training yard to shake off courtly dread (${roll.tierLabel}).`,
                  primaryActorId: char.id,
                  realmId: char.realmId,
                });
                return {
                  outcomeText: `Exhausting drills left ${char.name} bruised and winded. Relieved 35 Stress, though discipline faltered.`,
                  updatedWorld: updated,
                };
              }
              const stressDrop = roll.tier === 'critical_success' ? 100 : roll.tier === 'success' ? 80 : 60;
              const prowessGain = roll.tier === 'critical_success' ? 4 : 3;
              targetChar.stress = Math.max(0, targetChar.stress - stressDrop);
              const athRes = grantCharacterTrait(targetChar, 'Athletic', 'lifestyleTraits');
              if (athRes.added) {
                targetChar.stressCopingMechanism = 'Athletic';
              }
              targetChar.baseProwess = (targetChar.baseProwess || 8) + prowessGain;
              if (roll.tier === 'critical_success') targetChar.prestige += 80;
              syncCharacterTraits(targetChar);
              pushHistoryEntry(updated, {
                id: `hist_athletic_${uid}`,
                year: updated.currentYear,
                title: `${char.name} Forged Iron Discipline`,
                category: 'Dynastic Drama',
                description: `${char.name} mastered inner turmoil through relentless martial training (${roll.tierLabel}).`,
                primaryActorId: char.id,
                realmId: char.realmId,
              });
              return {
                outcomeText: `${char.name} mastered inner panic through martial discipline! Relieved ${stressDrop} Stress, gained Athletic and +${prowessGain} Prowess.`,
                updatedWorld: updated,
              };
            },
          },
        ],
      }),
    },

    // 2. Expectant Cradle & Midwife's Omen (Dynasty, boosted if pregnant)
    {
      weight: isExpectant ? 14 : 0,
      build: () => {
        const expectantName =
          character.physicalHealthTraits?.includes('Pregnant') || typeof character.monthsPregnant === 'number'
            ? character.name
            : spouse?.name || 'the expectant lady';
        return {
          id: 'expectant_cradle_omen',
          title: 'Vigil of the Expected Cradle',
          category: 'Dynasty',
          illustration: '🕯️',
          body: `As the ninth-month reckoning approaches for ${expectantName}, midwives gather dried yarrow and silver basins in the solar. An elderly abbess claims the alignment of winter stars portends great destiny—or peril—for ${actorHouse}'s coming child.`,
          options: [
            {
              label: 'Commission the finest court physicians and herbalists (-30g)',
              flavor: '"No coin shall be spared for mother and child."',
              goldCost: 30,
              traitRequirements: ['Compassionate', 'Generous', 'Scholar'],
              traitRelief: ['Compassionate', 'Generous', 'Court Physician'],
              traitConflicts: ['Greedy', 'Callous', 'Sadistic'],
              diceCheck: { statName: 'Learning', modifier: statMod(stats.learning), dc: 11 },
              consequencesSummary: [
                'Success: -35 Stress, +70 Prestige, vigor bolstered',
                'Critical: +120 Prestige & +1 Learning',
                'Failure: Remedies soothe nerves (-15 Stress)',
              ],
              execute: (char, w, roll) => {
                const updated = cloneWorldState(w);
                const cur = updated.characters.find((c) => c.id === char.id)!;
                const rlm = updated.realms.find((r) => r.id === cur.realmId);
                if (!spendOrEarnRealmOrPersonalGold(cur, rlm, updated, -30, 'administrationAndJustice')) {
                  return {
                    outcomeText: `Insufficient coin (30g required) to retain the court apothecaries.`,
                    updatedWorld: updated,
                  };
                }
                const stressDrop = roll.tier === 'failure' || roll.tier === 'critical_failure' ? 15 : 35;
                cur.stress = Math.max(0, cur.stress - stressDrop);
                if (roll.tier === 'critical_success') {
                  cur.prestige += 120;
                  cur.baseLearning = (cur.baseLearning || 8) + 1;
                } else if (roll.tier === 'success' || roll.tier === 'partial') {
                  cur.prestige += 70;
                }
                pushHistoryEntry(updated, {
                  id: `hist_cradle_${uid}`,
                  year: updated.currentYear,
                  title: `Royal Physicians Summoned for ${formatHouseOrActor(cur)}`,
                  category: 'Dynastic Drama',
                  description: `${cur.name} retained master apothecaries during the vigil of ${expectantName} (${roll.tierLabel}).`,
                  primaryActorId: cur.id,
                  realmId: cur.realmId,
                });
                return {
                  outcomeText: `Physicians attended the solar round the clock (-30g, -${stressDrop} Stress${
                    roll.tier === 'critical_success' ? ', +120 Prestige, +1 Learning' : ', +70 Prestige'
                  }).`,
                  updatedWorld: updated,
                };
              },
            },
            {
              label: 'Lead a candlelit vigil and endowment for safe deliverance',
              flavor: '"May the heavens smile upon this branch of our line."',
              traitRequirements: ['Zealous', 'Chaste', 'Theologian'],
              diceCheck: { statName: 'Diplomacy', modifier: statMod(stats.diplomacy), dc: 11 },
              consequencesSummary: [
                'Success: +120 Piety & -25 Stress',
                'Critical: +200 Piety & +90 Prestige',
                'Failure: Modest solace (+45 Piety)',
              ],
              execute: (char, w, roll) => {
                const updated = cloneWorldState(w);
                const cur = updated.characters.find((c) => c.id === char.id)!;
                const pietyGain =
                  roll.tier === 'critical_success' ? 200 : roll.tier === 'success' ? 120 : roll.tier === 'partial' ? 80 : 45;
                cur.piety += pietyGain;
                cur.stress = Math.max(0, cur.stress - 25);
                if (roll.tier === 'critical_success') cur.prestige += 90;
                pushHistoryEntry(updated, {
                  id: `hist_vigil_${uid}`,
                  year: updated.currentYear,
                  title: `Chapel Vigil of ${formatHouseOrActor(cur)}`,
                  category: 'Religious Schism',
                  description: `${cur.name} led prayers for the House's lineage (${roll.tierLabel}).`,
                  primaryActorId: cur.id,
                  realmId: cur.realmId,
                });
                return {
                  outcomeText: `Hymns echoed through the abbey until dawn (+${pietyGain} Piety, -25 Stress).`,
                  updatedWorld: updated,
                };
              },
            },
          ],
        };
      },
    },

    // 3. Whispers in the Stone Gallery (Intrigue)
    {
      weight:
        character.knownSecrets.length > 0 || ownedTraits.has('deceitful') || ownedTraits.has('paranoid') || character.role === 'Spymaster'
          ? 12
          : 5,
      build: () => {
        const victim = courtier;
        return {
          id: 'whispers_in_the_gallery',
          title: 'Whispers in the Stone Gallery',
          category: 'Intrigue',
          illustration: '🗡️',
          body: `Late in the evening, a hooded courier delivers a cracked wax seal bearing the mark of ${formatHouseOrActor(victim)}. Inside lies parchment detailing an illicit secret: ${victim.name} is entangled in "${victim.darkSecret && victim.darkSecret !== 'None' ? victim.darkSecret : 'clandestine correspondence with border agents'}". In the courts of ${realmName}, knowledge cuts deeper than steel.`,
          options: [
            {
              label: `Blackmail ${victim.name} for a binding Court Hook`,
              flavor: '"They shall dance to my tune upon the council, or face ruin."',
              traitRequirements: ['Ambitious', 'Deceitful', 'Elusive Shadow'],
              traitRelief: ['Deceitful', 'Sadistic', 'Ambitious', 'Schemer'],
              traitConflicts: ['Compassionate', 'Honest', 'Just', 'Forgiving'],
              diceCheck: { statName: 'Intrigue', modifier: statMod(stats.intrigue), dc: 14 },
              consequencesSummary: [
                `Success: Strong Hook on ${victim.name}, +15 Dread`,
                'Critical: Strong Hook + +25 Dread & +75 Prestige',
                'Failure: Plot leaks! -100 Prestige & +30 Stress',
              ],
              execute: (char, w, roll) => {
                const updated = cloneWorldState(w);
                const cur = updated.characters.find((c) => c.id === char.id)!;
                const vic = updated.characters.find((c) => c.id === victim.id) || cur;
                if (roll.tier === 'failure' || roll.tier === 'critical_failure') {
                  cur.prestige = Math.max(0, cur.prestige - 100);
                  cur.stress = Math.min(300, cur.stress + 30);
                  if (vic.id !== cur.id) vic.opinions[cur.id] = (vic.opinions[cur.id] || 0) - 55;
                  pushHistoryEntry(updated, {
                    id: `hist_blackmail_fail_${uid}`,
                    year: updated.currentYear,
                    title: `Foiled Intrigue at ${realmName}`,
                    category: 'Dynastic Drama',
                    description: `${cur.name}'s covert attempt to leverage ${vic.name} misfired in court (${roll.tierLabel}).`,
                    primaryActorId: cur.id,
                    secondaryActorId: vic.id,
                    realmId: cur.realmId,
                  });
                  return {
                    outcomeText: `The blackmail courier was intercepted! ${vic.name} burned the proof and denounced ${cur.name} (-100 Prestige, +30 Stress).`,
                    updatedWorld: updated,
                  };
                }
                const hookType = roll.tier === 'partial' ? 'Weak' : 'Strong';
                const reason = `Possesses proof of: ${vic.darkSecret || 'court conspiracy'}`;
                if (vic.id !== cur.id) {
                  cur.hooksHeld.push({ targetId: vic.id, targetName: vic.name, type: hookType, reason });
                  vic.hooksOnMe.push({
                    targetId: vic.id,
                    targetName: vic.name,
                    holderId: cur.id,
                    holderName: cur.name,
                    type: hookType,
                    reason,
                  });
                  vic.opinions[cur.id] = (vic.opinions[cur.id] || 0) - 40;
                }
                cur.dread = Math.min(100, cur.dread + (roll.tier === 'critical_success' ? 25 : 15));
                if (roll.tier === 'critical_success') cur.prestige += 75;
                pushHistoryEntry(updated, {
                  id: `hist_blackmail_${uid}`,
                  year: updated.currentYear,
                  title: `Silent Leverage Over ${vic.name}`,
                  category: 'Dynastic Drama',
                  description: `${cur.name} secured quiet mastery over ${vic.name} behind closed doors (${roll.tierLabel}).`,
                  primaryActorId: cur.id,
                  secondaryActorId: vic.id,
                  realmId: cur.realmId,
                });
                return {
                  outcomeText: `Extorted a ${hookType} Hook over ${vic.name}! (${roll.tierLabel}).`,
                  updatedWorld: updated,
                };
              },
            },
            {
              label: 'Expose the scandal to the High Priests and Crown Council',
              flavor: '"The light of truth must scorch this festering corruption!"',
              traitRequirements: ['Just', 'Honest', 'Zealous'],
              traitRelief: ['Just', 'Honest', 'Zealous', 'Vengeful'],
              traitConflicts: ['Deceitful', 'Compassionate', 'Arbitrary'],
              diceCheck: { statName: 'Diplomacy', modifier: statMod(stats.diplomacy), dc: 12 },
              consequencesSummary: [
                'Success: +150 Piety, +100 Prestige, rival disgraced',
                'Critical: +240 Piety, +180 Prestige',
                'Failure: Accusation dismissed (-60 Prestige)',
              ],
              execute: (char, w, roll) => {
                const updated = cloneWorldState(w);
                const cur = updated.characters.find((c) => c.id === char.id)!;
                const vic = updated.characters.find((c) => c.id === victim.id) || cur;
                if (vic.id !== cur.id) {
                  cur.rivalId = vic.id;
                  vic.rivalId = cur.id;
                  vic.opinions[cur.id] = -100;
                }
                if (roll.tier === 'failure' || roll.tier === 'critical_failure') {
                  cur.prestige = Math.max(0, cur.prestige - 60);
                  return {
                    outcomeText: `The council doubted the parchment's seal! ${vic.name} escaped censure and swore vengeance (-60 Prestige).`,
                    updatedWorld: updated,
                  };
                }
                const pietyGain = roll.tier === 'critical_success' ? 240 : roll.tier === 'partial' ? 90 : 150;
                const prestigeGain = roll.tier === 'critical_success' ? 180 : roll.tier === 'partial' ? 60 : 100;
                cur.piety += pietyGain;
                cur.prestige += prestigeGain;
                if (vic.darkSecret && vic.darkSecret !== 'None') {
                  vic.darkSecretRevealed = true;
                  if (!vic.knownSecrets) vic.knownSecrets = [];
                  if (!vic.knownSecrets.includes(vic.darkSecret)) vic.knownSecrets.push(vic.darkSecret);
                }
                pushHistoryEntry(updated, {
                  id: `hist_scandal_${uid}`,
                  year: updated.currentYear,
                  title: `The Great Scandal of ${vic.name}`,
                  category: 'Dynastic Drama',
                  description: `${cur.name} publicly unmasked ${vic.name}'s secret before the court (${roll.tierLabel}).`,
                  primaryActorId: cur.id,
                  secondaryActorId: vic.id,
                  realmId: cur.realmId,
                });
                return {
                  outcomeText: `Exposed ${vic.name} before the High Priests! Gained +${pietyGain} Piety and +${prestigeGain} Prestige.`,
                  updatedWorld: updated,
                };
              },
            },
            {
              label: 'Burn the parchment and let sleeping dragons lie',
              flavor: '"A sovereign’s honor does not feed on court scavenging."',
              traitRequirements: ['Honest', 'Compassionate', 'Forgiving'],
              traitRelief: ['Compassionate', 'Forgiving', 'Honest'],
              traitConflicts: ['Sadistic', 'Vengeful', 'Paranoid', 'Deceitful'],
              diceCheck: { statName: 'Learning', modifier: statMod(stats.learning), dc: 10 },
              consequencesSummary: [
                'Success: -30 Stress, +30 Opinion, +50 Piety',
                'Critical: -45 Stress, +45 Opinion, +100 Piety',
                'Failure: -15 Stress (whispers linger)',
              ],
              execute: (char, w, roll) => {
                const updated = cloneWorldState(w);
                const cur = updated.characters.find((c) => c.id === char.id)!;
                const vic = updated.characters.find((c) => c.id === victim.id) || cur;
                const stressDrop =
                  roll.tier === 'critical_success' ? 45 : roll.tier === 'failure' || roll.tier === 'critical_failure' ? 15 : 30;
                const pietyGain =
                  roll.tier === 'critical_success' ? 100 : roll.tier === 'failure' || roll.tier === 'critical_failure' ? 20 : 50;
                cur.stress = Math.max(0, cur.stress - stressDrop);
                cur.piety += pietyGain;
                if (vic.id !== cur.id) {
                  vic.opinions[cur.id] = (vic.opinions[cur.id] || 0) + (roll.tier === 'critical_success' ? 45 : 30);
                }
                pushHistoryEntry(updated, {
                  id: `hist_forgave_${uid}`,
                  year: updated.currentYear,
                  title: `Mercy in ${realmName}`,
                  category: 'Dynastic Drama',
                  description: `${cur.name} burned compromising letters rather than ruin ${vic.name} (${roll.tierLabel}).`,
                  primaryActorId: cur.id,
                  secondaryActorId: vic.id,
                  realmId: cur.realmId,
                });
                return {
                  outcomeText: `Consigned the parchment to ashes. Upheld feudal honor (-${stressDrop} Stress, +${pietyGain} Piety).`,
                  updatedWorld: updated,
                };
              },
            },
            {
              label: `Spin a double-agent counter-cipher around ${victim.name}`,
              flavor: '"Why merely blackmail a fool when we can write their next treasonous letter?"',
              requiredAnyTrait: ['Deceitful', 'Schemer', 'Elusive Shadow', 'Paranoid'],
              traitRequirements: ['Deceitful', 'Elusive Shadow', 'Paranoid'],
              traitRelief: ['Deceitful', 'Elusive Shadow'],
              diceCheck: { statName: 'Intrigue', modifier: statMod(stats.intrigue) + 2, dc: 13 },
              consequencesSummary: [
                'Exclusive: Strong Hook + +120 Prestige + +1 Intrigue',
                'Failure: Rumors recoil (+20 Stress)',
              ],
              execute: (char, w, roll) => {
                const updated = cloneWorldState(w);
                const cur = updated.characters.find((c) => c.id === char.id)!;
                const vic = updated.characters.find((c) => c.id === victim.id) || cur;
                if (roll.tier === 'failure' || roll.tier === 'critical_failure') {
                  cur.stress = Math.min(300, cur.stress + 20);
                  return { outcomeText: `Counter-agents burned the double-cipher (+20 Stress).`, updatedWorld: updated };
                }
                if (vic.id !== cur.id) {
                  cur.hooksHeld.push({ targetId: vic.id, targetName: vic.name, type: 'Strong', reason: 'Entrapped in counter-cipher web' });
                }
                cur.baseIntrigue = (cur.baseIntrigue || 8) + 1;
                cur.prestige += 120;
                recordCharacterMemory(cur, {
                  year: updated.currentYear,
                  type: 'pride',
                  label: `Outwitted ${vic.name} with Double Ciphers`,
                  detail: `Turned clandestine parchment into total court leverage.`,
                  otherCharacterId: vic.id,
                  otherCharacterName: vic.name,
                });
                return { outcomeText: `A masterpiece of whispercraft! Secured Strong Hook, +1 Intrigue, and +120 Prestige.`, updatedWorld: updated };
              },
            },
          ],
        };
      },
    },

    // 4. Challenge at the Grand Melee (Warfare - very rare trial by combat; champions always permitted)
    {
      weight: world.currentYear % 4 === 0 && (Boolean(character.rivalId) || stats.prowess >= 14) ? 1 : 0,
      build: () => ({
        id: 'tourney_trial_by_combat',
        title: 'Challenge at the Grand Melee',
        category: 'Warfare',
        illustration: '⚔️',
        body: `During the grand feast, heralds sound bronze trumpets across the tilting yard. ${duelRival.name} steps into the chalk circle, casting an iron gauntlet before ${character.name}! They accuse ${actorHouse} of boundary encroachments and demand judicial trial by combat.`,
        options: [
          {
            label: 'Accept the duel in person and enter the list with bare steel!',
            flavor: '"My ancestors look down upon this ring. I answer with cold iron."',
            traitRequirements: ['Brave', 'Wrathful', 'Legendary Blademaster'],
            traitRelief: ['Brave', 'Wrathful', 'Hastiluder', 'Legendary Blademaster'],
            traitConflicts: ['Craven', 'Shy'],
            diceCheck: {
              statName: 'Prowess',
              modifier: statMod(stats.prowess),
              dc: Math.max(10, Math.min(18, 11 + statMod(duelRival.baseProwess || 12))),
            },
            consequencesSummary: [
              'Success: +300 Prestige, +25 Dread, gain Brave',
              'Critical: +450 Prestige, +35 Dread',
              'Failure: +40 Stress & risk Scarred wound',
            ],
            execute: (char, w, roll) => {
              const updated = cloneWorldState(w);
              const cur = updated.characters.find((c) => c.id === char.id)!;
              const opp = updated.characters.find((c) => c.id === duelRival.id) || cur;
              if (roll.tier === 'critical_success' || roll.tier === 'success') {
                const prestigeGain = roll.tier === 'critical_success' ? 450 : 300;
                const dreadGain = roll.tier === 'critical_success' ? 35 : 25;
                cur.prestige += prestigeGain;
                cur.dread = Math.min(100, cur.dread + dreadGain);
                grantCharacterTrait(cur, 'Brave', 'personalityTraits', { replaceConflicts: true });
                pushHistoryEntry(updated, {
                  id: `hist_duel_${uid}`,
                  year: updated.currentYear,
                  title: `${cur.name} Triumphs in Trial by Combat`,
                  category: 'War & Conquest',
                  description: `${cur.name} defeated ${opp.name} in a ferocious melee duel (${roll.tierLabel}).`,
                  primaryActorId: cur.id,
                  secondaryActorId: opp.id,
                  realmId: cur.realmId,
                });
                return {
                  outcomeText: `VICTORY! ${char.name} shattered the challenger's blade and triumphed! +${prestigeGain} Prestige, +${dreadGain} Dread!`,
                  updatedWorld: updated,
                };
              } else if (roll.tier === 'partial') {
                cur.prestige += 110;
                cur.stress = Math.min(300, cur.stress + 15);
                return {
                  outcomeText: `A bloody draw! Both combatants staggered from the chalk circle with honor intact (+110 Prestige, +15 Stress).`,
                  updatedWorld: updated,
                };
              } else {
                cur.stress = Math.min(300, cur.stress + 40);
                grantCharacterTrait(cur, 'Scarred', 'physicalHealthTraits');
                pushHistoryEntry(updated, {
                  id: `hist_duelloss_${uid}`,
                  year: updated.currentYear,
                  title: `${cur.name} Wounded in the Lists`,
                  category: 'Battle',
                  description: `${opp.name} scarred ${cur.name} in a heated trial by combat (${roll.tierLabel}).`,
                  primaryActorId: cur.id,
                  secondaryActorId: opp.id,
                  realmId: cur.realmId,
                });
                return {
                  outcomeText: `A fierce setback! ${char.name} took a hard wound across the brow (+40 Stress, gained Scarred trait).`,
                  updatedWorld: updated,
                };
              }
            },
          },
          {
            label: `Command Champion ${champion?.name || 'the Sworn Knight'} to fight for the Crown`,
            flavor: '"A sovereign does not bicker with every barking hound in the field."',
            traitRelief: ['Arrogant', 'Calm', 'Content', 'Just', 'Shrewd'],
            diceCheck: {
              statName: 'Champion Prowess',
              modifier: statMod(champion?.baseProwess || 16),
              dc: Math.max(10, Math.min(18, 11 + statMod(duelRival.baseProwess || 12))),
            },
            consequencesSummary: [
              'Success: +120 Prestige, ruler unharmed',
              'Critical: +200 Prestige & champion acclaimed',
              'Failure: -60 Prestige as champion yields',
            ],
            execute: (char, w, roll) => {
              const updated = cloneWorldState(w);
              const cur = updated.characters.find((c) => c.id === char.id)!;
              if (roll.tier === 'failure' || roll.tier === 'critical_failure') {
                cur.prestige = Math.max(0, cur.prestige - 60);
                return {
                  outcomeText: `The challenger bested the Court Champion in the ring! House honor suffered (-60 Prestige).`,
                  updatedWorld: updated,
                };
              }
              const gain = roll.tier === 'critical_success' ? 200 : roll.tier === 'partial' ? 75 : 120;
              cur.prestige += gain;
              pushHistoryEntry(updated, {
                id: `hist_champ_${uid}`,
                year: updated.currentYear,
                title: `Crown Champion Prevailed at ${realmName}`,
                category: 'War & Conquest',
                description: `${cur.name}'s sworn champion defeated ${duelRival.name} before the court (${roll.tierLabel}).`,
                primaryActorId: cur.id,
                secondaryActorId: duelRival.id,
                realmId: cur.realmId,
              });
              return {
                outcomeText: `The Court Champion drove the challenger into the dust! Realm honor upheld (+${gain} Prestige).`,
                updatedWorld: updated,
              };
            },
          },
          {
            label: 'Offer bloodless mediation and boundary restitution',
            flavor: '"Blood spilled over pride is silver wasted that could feed the realm."',
            traitRequirements: ['Craven', 'Calm', 'Content'],
            traitRelief: ['Calm', 'Content', 'Forgiving', 'Craven'],
            traitConflicts: ['Brave', 'Wrathful', 'Arrogant'],
            diceCheck: { statName: 'Diplomacy', modifier: statMod(stats.diplomacy), dc: 11 },
            consequencesSummary: [
              'Success: -100 Prestige, -30 Stress, peace kept',
              'Critical: -40 Prestige, -40 Stress, graceful accord',
              'Failure: -180 Prestige, courtiers murmur',
            ],
            execute: (char, w, roll) => {
              const updated = cloneWorldState(w);
              const cur = updated.characters.find((c) => c.id === char.id)!;
              const loss =
                roll.tier === 'critical_success' ? 40 : roll.tier === 'failure' || roll.tier === 'critical_failure' ? 180 : 100;
              cur.prestige = Math.max(0, cur.prestige - loss);
              cur.stress = Math.max(0, cur.stress - (roll.tier === 'critical_success' ? 40 : 30));
              return {
                outcomeText: `${char.name} negotiated a bloodless settlement (-${loss} Prestige, relieved Stress).`,
                updatedWorld: updated,
              };
            },
          },
          {
            label: 'Humiliate the challenger with biting verse before the bleachers',
            flavor: '"Sheathe your blunt iron—my quills cut sharper than your squire’s bodkin!"',
            requiredAnyTrait: ['Poet', 'Gregarious', 'Eccentric', 'Court Jester'],
            traitRequirements: ['Poet', 'Gregarious', 'Eccentric'],
            traitRelief: ['Poet', 'Court Jester'],
            diceCheck: { statName: 'Diplomacy', modifier: statMod(stats.diplomacy) + 2, dc: 12 },
            consequencesSummary: [
              'Exclusive: +220 Prestige, -25 Stress, challenger laughed off field',
              'Failure: Crowd jeers (-45 Prestige)',
            ],
            execute: (char, w, roll) => {
              const updated = cloneWorldState(w);
              const cur = updated.characters.find((c) => c.id === char.id)!;
              if (roll.tier === 'failure' || roll.tier === 'critical_failure') {
                cur.prestige = Math.max(0, cur.prestige - 45);
                return { outcomeText: `The jests fell flat beneath clashing trumpets (-45 Prestige).`, updatedWorld: updated };
              }
              cur.prestige += 220;
              cur.stress = Math.max(0, cur.stress - 25);
              return { outcomeText: `Laughter shook the pavilions as ${duelRival.name} withdrew red-faced (+220 Prestige, -25 Stress)!`, updatedWorld: updated };
            },
          },
        ],
      }),
    },

    // 5. Cloister Midnight Rendezvous (Romance)
    {
      weight: 5,
      build: () => {
        const romanticTarget =
          lover ||
          spouse ||
          world.characters.find(
            (c) =>
              c.isAlive !== false &&
              c.id !== character.id &&
              c.age >= 18 &&
              c.age <= 55 &&
              c.realmId === realmId
          ) ||
          courtier;
        return {
          id: 'cloister_midnight_rendezvous',
          title: 'Moonlight in the Herb Cloister',
          category: 'Romance',
          illustration: '🌹',
          body: `Past vespers, moonbeams silver the rosemary hedges of the keep garden. ${romanticTarget.name} lingers beside the stone fountain, holding a sprig of white hawthorn and speaking softly of longing, poetry, and stolen hours away from the council's prying eyes.`,
          options: [
            {
              label: `Keep the clandestine rendezvous with ${romanticTarget.name}`,
              flavor: '"Let the court keep its ledgers; tonight belongs to us."',
              traitRequirements: ['Lustful', 'Gregarious', 'Poet'],
              diceCheck: { statName: 'Diplomacy', modifier: statMod(stats.diplomacy), dc: 11 },
              consequencesSummary: [
                'Success: -45 Stress, +35 Opinion, romantic bond',
                'Critical: -65 Stress, +50 Opinion & +1 Diplomacy',
                'Failure: Rumors ripple (-50 Prestige, +15 Stress)',
              ],
              execute: (char, w, roll) => {
                const updated = cloneWorldState(w);
                const cur = updated.characters.find((c) => c.id === char.id)!;
                const tgt = updated.characters.find((c) => c.id === romanticTarget.id);
                if (roll.tier === 'failure' || roll.tier === 'critical_failure') {
                  cur.prestige = Math.max(0, cur.prestige - 50);
                  cur.stress = Math.min(300, cur.stress + 15);
                  return {
                    outcomeText: `Watchmen spotted shadows beneath the arches! Whispers spread through the hall (-50 Prestige, +15 Stress).`,
                    updatedWorld: updated,
                  };
                }
                const stressDrop = roll.tier === 'critical_success' ? 65 : 45;
                cur.stress = Math.max(0, cur.stress - stressDrop);
                if (tgt && tgt.id !== cur.id) {
                  tgt.opinions[cur.id] = Math.min(100, (tgt.opinions[cur.id] || 0) + (roll.tier === 'critical_success' ? 50 : 35));
                  if (!cur.loverId && tgt.id !== cur.spouseId) {
                    cur.loverId = tgt.id;
                    tgt.loverId = cur.id;
                  }
                }
                if (roll.tier === 'critical_success') {
                  cur.baseDiplomacy = (cur.baseDiplomacy || 8) + 1;
                }
                pushHistoryEntry(updated, {
                  id: `hist_romance_${uid}`,
                  year: updated.currentYear,
                  title: `Sonnets in the Cloister of ${realmName}`,
                  category: 'Dynastic Drama',
                  description: `Warm affection blossomed between ${cur.name} and ${romanticTarget.name} (${roll.tierLabel}).`,
                  primaryActorId: cur.id,
                  secondaryActorId: romanticTarget.id,
                  realmId: cur.realmId,
                });
                return {
                  outcomeText: `A tender night beneath the cloister vines! Relieved ${stressDrop} Stress and deepened the bond with ${romanticTarget.name}.`,
                  updatedWorld: updated,
                };
              },
            },
            {
              label: 'Exchange courteous verses and uphold strict vows of propriety',
              flavor: '"Duty is the highest ornament of our House."',
              traitRequirements: ['Chaste', 'Honest', 'Temperate'],
              diceCheck: { statName: 'Learning', modifier: statMod(stats.learning), dc: 11 },
              consequencesSummary: [
                'Success: +110 Piety & +65 Prestige',
                'Critical: +170 Piety, +100 Prestige & gain Chaste',
                'Failure: Awkward parting (-10 Opinion)',
              ],
              execute: (char, w, roll) => {
                const updated = cloneWorldState(w);
                const cur = updated.characters.find((c) => c.id === char.id)!;
                const tgt = updated.characters.find((c) => c.id === romanticTarget.id);
                if (roll.tier === 'failure' || roll.tier === 'critical_failure') {
                  if (tgt && tgt.id !== cur.id) tgt.opinions[cur.id] = (tgt.opinions[cur.id] || 0) - 10;
                  return {
                    outcomeText: `Cold formality wounded pride beneath the lanternlight (-10 Opinion).`,
                    updatedWorld: updated,
                  };
                }
                const pietyGain = roll.tier === 'critical_success' ? 170 : 110;
                const presGain = roll.tier === 'critical_success' ? 100 : 65;
                cur.piety += pietyGain;
                cur.prestige += presGain;
                if (roll.tier === 'critical_success') {
                  grantCharacterTrait(cur, 'Chaste', 'personalityTraits');
                }
                return {
                  outcomeText: `Chivalric restraint earned admiration across the chapel (+${pietyGain} Piety, +${presGain} Prestige).`,
                  updatedWorld: updated,
                };
              },
            },
          ],
        };
      },
    },

    // 6. Clerical Reliquary (Faith)
    {
      weight: 5,
      build: () => ({
        id: 'abbots_sacred_relic',
        title: `The Traveling ${clergyNoun}'s Reliquary`,
        category: 'Faith',
        illustration: '⛪',
        body: `A dust-stained ${clergyNoun.toLowerCase()} arrives at ${capitalBurg?.name || 'the royal gates'} cradling a gilded cedar box, swearing it holds an anointed relic of ${charRel?.name || 'the Old Faith'} and claiming pilgrims already flock to touch its clasp and cure winter fevers.`,
        options: [
          {
            label: `Endow a stone shrine at the ${sanctuaryNoun} (-45g)`,
            flavor: '"If faith binds the realm together, gold is well spent."',
            goldCost: 45,
            traitRequirements: ['Zealous', 'Generous', 'Theologian'],
            diceCheck: { statName: 'Learning', modifier: statMod(stats.learning), dc: 11 },
            consequencesSummary: [
              'Success: +180 Piety, +75 Prestige, pilgrims flock',
              'Critical: +280 Piety & heals minor illness',
              'Failure: Crowds disperse quickly (+60 Piety)',
            ],
            execute: (char, w, roll) => {
              const updated = cloneWorldState(w);
              const cur = updated.characters.find((c) => c.id === char.id)!;
              const rlm = updated.realms.find((r) => r.id === cur.realmId);
              if (!spendOrEarnRealmOrPersonalGold(cur, rlm, updated, -45, 'religiousPatronage')) {
                return {
                  outcomeText: `Insufficient coin (45g required) to endow the ${sanctuaryNoun} shrine.`,
                  updatedWorld: updated,
                };
              }
              const pietyGain = roll.tier === 'critical_success' ? 280 : roll.tier === 'failure' || roll.tier === 'critical_failure' ? 60 : 180;
              cur.piety += pietyGain;
              if (roll.tier === 'success' || roll.tier === 'critical_success') cur.prestige += 75;
              if (roll.tier === 'critical_success') {
                cur.physicalHealthTraits = removeTrait(cur.physicalHealthTraits, 'Ill');
                cur.stress = Math.max(0, cur.stress - 30);
                syncCharacterTraits(cur);
              }
              pushHistoryEntry(updated, {
                id: `hist_relic_${uid}`,
                year: updated.currentYear,
                title: `Reliquary Shrine Dedicated in ${realmName}`,
                category: 'Religious Schism',
                description: `${cur.name} endowed a new reliquary shrine at the ${sanctuaryNoun} in ${capitalBurg?.name || realmName} (${roll.tierLabel}).`,
                primaryActorId: cur.id,
                realmId: cur.realmId,
              });
              return {
                outcomeText: `Dedicated a gilded shrine! Gained +${pietyGain} Piety${
                  roll.tier === 'critical_success' ? ' and serene renewal (-30 Stress)' : ''
                }.`,
                updatedWorld: updated,
              };
            },
          },
          {
            label: `Inspect the ${sealNoun} and expose any clerical forgery`,
            flavor: '"Truth needs no counterfeited relics."',
            traitRequirements: ['Cynical', 'Scholar', 'Diligent'],
            diceCheck: { statName: 'Intrigue', modifier: statMod(stats.intrigue), dc: 12 },
            consequencesSummary: [
              'Success: Unmask fraud! +130 Prestige & +1 Learning',
              'Critical: +190 Prestige & seize 65g illicit alms',
              'Failure: Clergy offended (-90 Piety)',
            ],
            execute: (char, w, roll) => {
              const updated = cloneWorldState(w);
              const cur = updated.characters.find((c) => c.id === char.id)!;
              const rlm = updated.realms.find((r) => r.id === cur.realmId);
              if (roll.tier === 'failure' || roll.tier === 'critical_failure') {
                cur.piety = Math.max(0, cur.piety - 90);
                return {
                  outcomeText: `The ${clergyPlural} condemned the skeptical inquiry as impious (-90 Piety).`,
                  updatedWorld: updated,
                };
              }
              const pres = roll.tier === 'critical_success' ? 190 : 130;
              cur.prestige += pres;
              cur.baseLearning = (cur.baseLearning || 8) + 1;
              if (roll.tier === 'critical_success') {
                spendOrEarnRealmOrPersonalGold(cur, rlm, updated, 65, 'scutageAndAidsIncome');
              }
              pushHistoryEntry(updated, {
                id: `hist_fraud_${uid}`,
                year: updated.currentYear,
                title: `Counterfeit Relic Exposed in ${realmName}`,
                category: 'Religious Schism',
                description: `${cur.name} uncovered forged ${sealNoun}s before the ${sanctuaryNoun} chapter (${roll.tierLabel}).`,
                primaryActorId: cur.id,
                realmId: cur.realmId,
              });
              return {
                outcomeText: `Exposed the false seals! Gained +${pres} Prestige and +1 Learning${
                  roll.tier === 'critical_success' ? ' plus 65g in confiscated alms' : ''
                }.`,
                updatedWorld: updated,
              };
            },
          },
          {
            label: 'Tax the pilgrim booths for the royal treasury',
            flavor: '"Every miracle crossing a Crown bridge pays toll."',
            traitRequirements: ['Greedy', 'Arbitrary', 'Avaricious'],
            traitRelief: ['Greedy', 'Callous', 'Cynical'],
            traitConflicts: ['Zealous', 'Generous', 'Compassionate'],
            diceCheck: { statName: 'Stewardship', modifier: statMod(stats.stewardship), dc: 11 },
            consequencesSummary: [
              'Success: +85g Treasury, +10 Dread, -60 Piety',
              'Critical: +130g Treasury without riot',
              'Failure: Pilgrims boo (-80 Piety, -50 Prestige)',
            ],
            execute: (char, w, roll) => {
              const updated = cloneWorldState(w);
              const cur = updated.characters.find((c) => c.id === char.id)!;
              const rlm = updated.realms.find((r) => r.id === cur.realmId);
              if (roll.tier === 'failure' || roll.tier === 'critical_failure') {
                cur.piety = Math.max(0, cur.piety - 80);
                cur.prestige = Math.max(0, cur.prestige - 50);
                return {
                  outcomeText: `Pilgrims overturned the toll tables! (-80 Piety, -50 Prestige).`,
                  updatedWorld: updated,
                };
              }
              const goldGain = roll.tier === 'critical_success' ? 130 : 85;
              spendOrEarnRealmOrPersonalGold(cur, rlm, updated, goldGain, 'scutageAndAidsIncome');
              cur.dread = Math.min(100, cur.dread + 10);
              cur.piety = Math.max(0, cur.piety - 60);
              return {
                outcomeText: `Collected ${goldGain}g in shrine gate tolls (+10 Dread, -60 Piety).`,
                updatedWorld: updated,
              };
            },
          },
        ],
      }),
    },

    // 7. Merchant Guild Monopoly Charter (Stewardship)
    {
      weight: 5,
      build: () => ({
        id: 'merchant_guild_monopoly',
        title: `Guild Charter of ${capitalBurg?.name || 'the Capital'}`,
        category: 'Stewardship',
        illustration: '⚖️',
        body: `Aldermen of the Cloth & Salt Guild kneel before the dais with heavy coffer-keys. They offer a handsome charter fee for exclusive weighing rights in ${capitalBurg?.name || realmName}—though smaller yeomen warn prices for bread and wool will climb.`,
        options: [
          {
            label: 'Seal the Guild Monopoly in exchange for immediate coin',
            flavor: '"Orderly guilds yield predictable tolls."',
            traitRequirements: ['Greedy', 'Administrator', 'Avaricious'],
            traitRelief: ['Greedy', 'Avaricious'],
            traitConflicts: ['Just', 'Compassionate', 'Generous'],
            diceCheck: { statName: 'Stewardship', modifier: statMod(stats.stewardship), dc: 12 },
            consequencesSummary: [
              'Success: +120g Treasury, +1 Burg Dev',
              'Critical: +180g Treasury & +60 Prestige',
              'Failure: Bakers strike (+20 Stress, +8 Unrest)',
            ],
            execute: (char, w, roll) => {
              const updated = cloneWorldState(w);
              const cur = updated.characters.find((c) => c.id === char.id)!;
              const rlm = updated.realms.find((r) => r.id === cur.realmId);
              const burg = capitalBurg ? updated.burgs.find((b) => b.id === capitalBurg.id) : undefined;
              if (roll.tier === 'failure' || roll.tier === 'critical_failure') {
                cur.stress = Math.min(300, cur.stress + 20);
                if (burg) burg.unrest = Math.min(100, (burg.unrest || 0) + 8);
                return {
                  outcomeText: `Market apprentices barred their shutters in protest! (+20 Stress, +8 Unrest).`,
                  updatedWorld: updated,
                };
              }
              const gold = roll.tier === 'critical_success' ? 180 : 120;
              spendOrEarnRealmOrPersonalGold(cur, rlm, updated, gold, 'scutageAndAidsIncome');
              if (burg) burg.developmentLevel = Math.min(100, (burg.developmentLevel || 1) + 1);
              if (roll.tier === 'critical_success') cur.prestige += 60;
              pushHistoryEntry(updated, {
                id: `hist_guild_${uid}`,
                year: updated.currentYear,
                title: `Merchant Charter Sealed at ${burg?.name || realmName}`,
                category: 'Diplomacy',
                description: `${cur.name} granted royal weighing privileges for ${gold}g (${roll.tierLabel}).`,
                primaryActorId: cur.id,
                realmId: cur.realmId,
              });
              return {
                outcomeText: `Charter sealed! Treasury gained +${gold}g and ${burg?.name || 'the capital'} grew in commerce.`,
                updatedWorld: updated,
              };
            },
          },
          {
            label: 'Audit their ledgers and keep markets open to free craftsmen',
            flavor: '"Competition fattens the town far better than cartel locks."',
            traitRequirements: ['Just', 'Diligent', 'Architect'],
            diceCheck: { statName: 'Stewardship', modifier: statMod(stats.stewardship), dc: 13 },
            consequencesSummary: [
              'Success: +1 Stewardship, -5 Burg Unrest, +90 Prestige',
              'Critical: +150 Prestige, +65g fines recovered',
              'Failure: Aldermen stall tax assessments (+15 Stress)',
            ],
            execute: (char, w, roll) => {
              const updated = cloneWorldState(w);
              const cur = updated.characters.find((c) => c.id === char.id)!;
              const rlm = updated.realms.find((r) => r.id === cur.realmId);
              const burg = capitalBurg ? updated.burgs.find((b) => b.id === capitalBurg.id) : undefined;
              if (roll.tier === 'failure' || roll.tier === 'critical_failure') {
                cur.stress = Math.min(300, cur.stress + 15);
                return {
                  outcomeText: `Guild scribes buried the auditors in endless parchment rolls (+15 Stress).`,
                  updatedWorld: updated,
                };
              }
              cur.baseStewardship = (cur.baseStewardship || 8) + 1;
              cur.prestige += roll.tier === 'critical_success' ? 150 : 90;
              if (burg) {
                burg.unrest = Math.max(0, (burg.unrest || 0) - 5);
                burg.population = Math.round((burg.population || 500) * 1.03);
              }
              if (roll.tier === 'critical_success') {
                spendOrEarnRealmOrPersonalGold(cur, rlm, updated, 65, 'scutageAndAidsIncome');
              }
              pushHistoryEntry(updated, {
                id: `hist_freemarket_${uid}`,
                year: updated.currentYear,
                title: `Open Markets Proclaimed in ${burg?.name || realmName}`,
                category: 'Diplomacy',
                description: `${cur.name} struck down guild price-fixing and fostered free town trade (${roll.tierLabel}).`,
                primaryActorId: cur.id,
                realmId: cur.realmId,
              });
              return {
                outcomeText: `Free markets flourished! +1 Stewardship, +${
                  roll.tier === 'critical_success' ? 150 : 90
                } Prestige, and calmer streets.`,
                updatedWorld: updated,
              };
            },
          },
        ],
      }),
    },

    // 8. Foreign Envoy's Secret Pact (Diplomacy)
    {
      weight: foreignRealm ? 5 : 0,
      build: () => ({
        id: 'foreign_envoy_secret_pact',
        title: `Envoy from ${foreignRealm?.name || 'Beyond the Frontier'}`,
        category: 'Diplomacy',
        illustration: '🕊️',
        body: `An unmarked barge moors beneath the postern tower carrying a chancellor from ${foreignRealm?.name || 'a neighboring state'}. Speaking for ${foreignRuler?.name || 'their sovereign'}, the envoy proposes quiet border guarantees—or discreet intelligence against mutual rivals.`,
        options: [
          {
            label: 'Sign a Frontier Accord & border tariff reduction',
            flavor: '"Peaceful borders let caravans double our customs."',
            traitRequirements: ['Gregarious', 'Diplomat', 'Calm'],
            diceCheck: { statName: 'Diplomacy', modifier: statMod(stats.diplomacy), dc: 11 },
            consequencesSummary: [
              `Success: +22 Relations with ${foreignRealm?.name || 'neighbor'}, +90 Prestige`,
              'Critical: +35 Relations, 4-yr Truce & +1 Diplomacy',
              'Failure: Envoy departs unconvinced (+10 Stress)',
            ],
            execute: (char, w, roll) => {
              const updated = cloneWorldState(w);
              const cur = updated.characters.find((c) => c.id === char.id)!;
              if (roll.tier === 'failure' || roll.tier === 'critical_failure') {
                cur.stress = Math.min(300, cur.stress + 10);
                return {
                  outcomeText: `Hard bargaining over river tolls stalled the accord (+10 Stress).`,
                  updatedWorld: updated,
                };
              }
              if (foreignRealm) {
                const delta = roll.tier === 'critical_success' ? 35 : 22;
                RealmDiplomacyEngine.adjustRealmRelation(cur.realmId, foreignRealm.id, delta, updated);
                if (roll.tier === 'critical_success') {
                  RealmDiplomacyEngine.setRealmTruce(cur.realmId, foreignRealm.id, 4, updated);
                  cur.baseDiplomacy = (cur.baseDiplomacy || 8) + 1;
                }
              }
              cur.prestige += 90;
              pushHistoryEntry(updated, {
                id: `hist_accord_${uid}`,
                year: updated.currentYear,
                title: `Frontier Accord: ${realmName} & ${foreignRealm?.name || 'Neighbors'}`,
                category: 'Diplomacy',
                description: `${cur.name} concluded quiet border assurances with ${foreignRealm?.name || 'foreign envoys'} (${roll.tierLabel}).`,
                primaryActorId: cur.id,
                secondaryActorId: foreignRuler?.id,
                realmId: cur.realmId,
              });
              return {
                outcomeText: `Accord sealed! Relations with ${foreignRealm?.name || 'the neighbor'} warmed sharply (+90 Prestige).`,
                updatedWorld: updated,
              };
            },
          },
          {
            label: 'Ply the envoy with wine to extract foreign cipher keys',
            flavor: '"Diplomacy is merely espionage wearing velvet gloves."',
            traitRequirements: ['Deceitful', 'Schemer', 'Elusive Shadow'],
            diceCheck: { statName: 'Intrigue', modifier: statMod(stats.intrigue), dc: 13 },
            consequencesSummary: [
              'Success: +1 Intrigue & Weak Hook abroad',
              'Critical: Strong Hook on foreign ruler + +100 Prestige',
              'Failure: Diplomatic insult! -25 Relations',
            ],
            execute: (char, w, roll) => {
              const updated = cloneWorldState(w);
              const cur = updated.characters.find((c) => c.id === char.id)!;
              if (roll.tier === 'failure' || roll.tier === 'critical_failure') {
                if (foreignRealm) RealmDiplomacyEngine.adjustRealmRelation(cur.realmId, foreignRealm.id, -25, updated);
                return {
                  outcomeText: `The envoy realized his satchel was searched! Relations plunged (-25 Relations).`,
                  updatedWorld: updated,
                };
              }
              cur.baseIntrigue = (cur.baseIntrigue || 8) + 1;
              if (foreignRuler) {
                const fr = updated.characters.find((c) => c.id === foreignRuler.id);
                if (fr) {
                  cur.hooksHeld.push({
                    targetId: fr.id,
                    targetName: fr.name,
                    type: roll.tier === 'critical_success' ? 'Strong' : 'Weak',
                    reason: 'Copied diplomatic ciphers during secret parley',
                  });
                }
              }
              if (roll.tier === 'critical_success') cur.prestige += 100;
              pushHistoryEntry(updated, {
                id: `hist_ciphers_${uid}`,
                year: updated.currentYear,
                title: `Stolen Ciphers from ${foreignRealm?.name || 'Abroad'}`,
                category: 'Diplomacy',
                description: `${cur.name}'s agents copied secret dispatches during an incognito parley (${roll.tierLabel}).`,
                primaryActorId: cur.id,
                secondaryActorId: foreignRuler?.id,
                realmId: cur.realmId,
              });
              return {
                outcomeText: `Copied the foreign cipher book without a trace! (+1 Intrigue & foreign Hook).`,
                updatedWorld: updated,
              };
            },
          },
        ],
      }),
    },

    // 9. Heir's Audacious Petition (Dynasty)
    {
      weight: heir ? 5 : 0,
      build: () => {
        const targetHeir = heir || courtier;
        return {
          id: 'heirs_audacious_petition',
          title: `Petition of ${targetHeir.name}`,
          category: 'Dynasty',
          illustration: '👑',
          body: `${targetHeir.name} kneels before the council table, eyes alight with youthful resolve, requesting an independent retinue and household stipend to patrol the frontier marches and prove worthy of ${character.houseName?.trim() ? actorHouse : realmName}.`,
          options: [
            {
              label: `Outfit ${targetHeir.name}'s retinue with silver and lances (-40g)`,
              flavor: '"A blade only learns its edge in the field."',
              goldCost: 40,
              traitRequirements: ['Generous', 'Proud', 'Brave'],
              diceCheck: { statName: 'Martial', modifier: statMod(stats.martial), dc: 11 },
              consequencesSummary: [
                `Success: ${targetHeir.name} +2 Prowess & +1 Martial, +35 Opinion`,
                'Critical: +140 House Prestige & +3 Prowess',
                'Failure: Youthful misadventure (-20 Prestige)',
              ],
              execute: (char, w, roll) => {
                const updated = cloneWorldState(w);
                const cur = updated.characters.find((c) => c.id === char.id)!;
                const h = updated.characters.find((c) => c.id === targetHeir.id);
                const rlm = updated.realms.find((r) => r.id === cur.realmId);
                if (!spendOrEarnRealmOrPersonalGold(cur, rlm, updated, -40, 'diplomacyAndPatronage')) {
                  return {
                    outcomeText: `Insufficient coin (40g required) to outfit ${targetHeir.name}'s retinue.`,
                    updatedWorld: updated,
                  };
                }
                if (roll.tier === 'failure' || roll.tier === 'critical_failure') {
                  cur.prestige = Math.max(0, cur.prestige - 20);
                  return {
                    outcomeText: `The young retinue squandered coin at border taverns (-40g, -20 Prestige).`,
                    updatedWorld: updated,
                  };
                }
                if (h) {
                  h.baseProwess = (h.baseProwess || 8) + (roll.tier === 'critical_success' ? 3 : 2);
                  h.baseMartial = (h.baseMartial || 8) + 1;
                  h.opinions[cur.id] = Math.min(100, (h.opinions[cur.id] || 0) + 35);
                }
                if (roll.tier === 'critical_success') cur.prestige += 140;
                pushHistoryEntry(updated, {
                  id: `hist_heir_${uid}`,
                  year: updated.currentYear,
                  title: `${targetHeir.name} Takes the Frontier Banners`,
                  category: 'Dynastic Drama',
                  description: `${cur.name} outfitted ${targetHeir.name} with a household lance (-40g, ${roll.tierLabel}).`,
                  primaryActorId: cur.id,
                  secondaryActorId: targetHeir.id,
                  realmId: cur.realmId,
                });
                return {
                  outcomeText: `${targetHeir.name} rode out to acclaim! Gained martial skill and deep loyalty.`,
                  updatedWorld: updated,
                };
              },
            },
            {
              label: 'Keep them beside the throne to study royal statecraft',
              flavor: '"Rule is won at the ledger and council bench first."',
              traitRequirements: ['Diligent', 'Patient', 'Administrator'],
              diceCheck: { statName: 'Stewardship', modifier: statMod(stats.stewardship), dc: 11 },
              consequencesSummary: [
                `Success: ${targetHeir.name} +1 Stewardship & +1 Diplomacy`,
                'Critical: +2 Stewardship, +15 Opinion & -20 Stress',
                'Failure: Heir chafes under restraint (-20 Opinion)',
              ],
              execute: (char, w, roll) => {
                const updated = cloneWorldState(w);
                const cur = updated.characters.find((c) => c.id === char.id)!;
                const h = updated.characters.find((c) => c.id === targetHeir.id);
                if (roll.tier === 'failure' || roll.tier === 'critical_failure') {
                  if (h) h.opinions[cur.id] = (h.opinions[cur.id] || 0) - 20;
                  return {
                    outcomeText: `${targetHeir.name} resented being kept inside the chancery (-20 Opinion).`,
                    updatedWorld: updated,
                  };
                }
                if (h) {
                  h.baseStewardship = (h.baseStewardship || 8) + (roll.tier === 'critical_success' ? 2 : 1);
                  h.baseDiplomacy = (h.baseDiplomacy || 8) + 1;
                  h.opinions[cur.id] = Math.min(100, (h.opinions[cur.id] || 0) + 15);
                }
                if (roll.tier === 'critical_success') cur.stress = Math.max(0, cur.stress - 20);
                return {
                  outcomeText: `Patient tutelage shaped ${targetHeir.name} into an able administrator.`,
                  updatedWorld: updated,
                };
              },
            },
          ],
        };
      },
    },

    // 10. Border Bandit Ambush (Warfare)
    {
      weight: 4,
      build: () => ({
        id: 'border_bandit_ambush',
        title: 'Wolves Along the King’s Road',
        category: 'Warfare',
        illustration: '🏹',
        body: `Battered carters limp into ${capitalBurg?.name || realmName} reporting that an organized band of disgraced sellswords has seized a forested ravine, plundering spice wagons and demanding silver passes from travelers.`,
        options: [
          {
            label: 'Lead a dawn cavalry sortie to scatter the brigands',
            flavor: '"Sound the horn—hang their captain from his own watch-oak."',
            traitRequirements: ['Brave', 'Rough Terrain Expert', 'Aggressive Attacker'],
            diceCheck: { statName: 'Martial', modifier: statMod(stats.martial), dc: 12 },
            consequencesSummary: [
              'Success: +95g Loot, +110 Prestige, safer roads',
              'Critical: +140g Loot, +1 Martial & +15 Dread',
              'Failure: Skirmish bloodied (+25 Stress)',
            ],
            execute: (char, w, roll) => {
              const updated = cloneWorldState(w);
              const cur = updated.characters.find((c) => c.id === char.id)!;
              const rlm = updated.realms.find((r) => r.id === cur.realmId);
              const burg = capitalBurg ? updated.burgs.find((b) => b.id === capitalBurg.id) : undefined;
              if (roll.tier === 'failure' || roll.tier === 'critical_failure') {
                cur.stress = Math.min(300, cur.stress + 25);
                return {
                  outcomeText: `Brigand archers vanished into the mist after wounding two outriders (+25 Stress).`,
                  updatedWorld: updated,
                };
              }
              const loot = roll.tier === 'critical_success' ? 140 : 95;
              spendOrEarnRealmOrPersonalGold(cur, rlm, updated, loot, 'scutageAndAidsIncome');
              cur.prestige += 110;
              if (burg) burg.devastation = Math.max(0, (burg.devastation || 0) - 5);
              if (roll.tier === 'critical_success') {
                cur.baseMartial = (cur.baseMartial || 8) + 1;
                cur.dread = Math.min(100, cur.dread + 15);
              }
              pushHistoryEntry(updated, {
                id: `hist_bandits_${uid}`,
                year: updated.currentYear,
                title: `Highways Cleared Around ${burg?.name || realmName}`,
                category: 'Battle',
                description: `${cur.name} routed ravine brigands and recovered ${loot}g of plundered coin (${roll.tierLabel}).`,
                primaryActorId: cur.id,
                realmId: cur.realmId,
              });
              return {
                outcomeText: `Brigands routed! Recovered ${loot}g in stolen bullion and won +110 Prestige.`,
                updatedWorld: updated,
              };
            },
          },
          {
            label: 'Pay quiet silver to redirect them across a rival’s border',
            flavor: '"Why slaughter hungry wolves when a neighbor leaves sheep unguarded?"',
            goldCost: 25,
            traitRequirements: ['Deceitful', 'Arbitrary', 'Schemer'],
            diceCheck: { statName: 'Intrigue', modifier: statMod(stats.intrigue), dc: 12 },
            consequencesSummary: [
              'Success: -25g Cost, +20 Dread, rivals harassed',
              'Critical: +1 Intrigue & foreign roads disrupted',
              'Failure: Brigands pocket coin & raid anyway (-60 Prestige)',
            ],
            execute: (char, w, roll) => {
              const updated = cloneWorldState(w);
              const cur = updated.characters.find((c) => c.id === char.id)!;
              const rlm = updated.realms.find((r) => r.id === cur.realmId);
              if (!spendOrEarnRealmOrPersonalGold(cur, rlm, updated, -25, 'diplomacyAndPatronage')) {
                return {
                  outcomeText: `Insufficient coin (25g required) to bribe the brigands across the frontier.`,
                  updatedWorld: updated,
                };
              }
              if (roll.tier === 'failure' || roll.tier === 'critical_failure') {
                cur.prestige = Math.max(0, cur.prestige - 60);
                return {
                  outcomeText: `The mercenaries took the coin and still burned two granaries (-25g, -60 Prestige).`,
                  updatedWorld: updated,
                };
              }
              cur.dread = Math.min(100, cur.dread + 20);
              if (roll.tier === 'critical_success') cur.baseIntrigue = (cur.baseIntrigue || 8) + 1;
              return {
                outcomeText: `The sellswords slipped across the border to trouble neighboring taxmen (+20 Dread).`,
                updatedWorld: updated,
              };
            },
          },
        ],
      }),
    },

    // 11. Alchemist Elixir Consultation (Faith / Learning)
    {
      weight: 4,
      build: () => ({
        id: 'alchemist_elixir_consultation',
        title: 'The Alchemist’s Sapphire Phial',
        category: 'Faith',
        illustration: '⚗️',
        body: `An exiled physician from the eastern universities presents a shimmering phial distilled from saffron, quicksilver, and spring dew. He claims a single draught restores youthful vigor—though court chaplains mutter darkly of forbidden arts.`,
        options: [
          {
            label: 'Drink the sapphire elixir personally',
            flavor: '"Let scholars tremble—fortune favors those who test the unknown."',
            traitRequirements: ['Brave', 'Whole of Body', 'Eccentric'],
            traitRelief: ['Brave', 'Eccentric', 'Whole of Body'],
            traitConflicts: ['Paranoid', 'Craven', 'Zealous'],
            diceCheck: { statName: 'Learning', modifier: statMod(stats.learning), dc: 12 },
            consequencesSummary: [
              'Success: -40 Stress, +2 Prowess, purges Ill/Wounded',
              'Critical: +1 Learning, +3 Prowess, Whole of Body',
              'Failure: Violent fever (+35 Stress, gain Ill)',
            ],
            execute: (char, w, roll) => {
              const updated = cloneWorldState(w);
              const cur = updated.characters.find((c) => c.id === char.id)!;
              if (roll.tier === 'failure' || roll.tier === 'critical_failure') {
                cur.stress = Math.min(300, cur.stress + 35);
                grantCharacterTrait(cur, 'Ill', 'physicalHealthTraits', { replaceConflicts: true });
                return {
                  outcomeText: `Bitter quicksilver churned like fire! ${cur.name} fell Ill (+35 Stress).`,
                  updatedWorld: updated,
                };
              }
              cur.stress = Math.max(0, cur.stress - 40);
              cur.baseProwess = (cur.baseProwess || 8) + (roll.tier === 'critical_success' ? 3 : 2);
              cur.physicalHealthTraits = removeTrait(cur.physicalHealthTraits, 'Ill');
              cur.physicalHealthTraits = removeTrait(cur.physicalHealthTraits, 'Wounded');
              if (roll.tier === 'critical_success') {
                cur.baseLearning = (cur.baseLearning || 8) + 1;
                grantCharacterTrait(cur, 'Whole of Body', 'lifestyleTraits', { replaceConflicts: true });
              }
              syncCharacterTraits(cur);
              pushHistoryEntry(updated, {
                id: `hist_elixir_${uid}`,
                year: updated.currentYear,
                title: `Wondrous Draught at ${realmName}`,
                category: 'Dynastic Drama',
                description: `${cur.name} drank a rare botanical elixir and emerged invigorated (${roll.tierLabel}).`,
                primaryActorId: cur.id,
                realmId: cur.realmId,
              });
              return {
                outcomeText: `Warm vitality coursed through ${cur.name}'s veins! (-40 Stress, +Prowess, cleansed ailments).`,
                updatedWorld: updated,
              };
            },
          },
          {
            label: 'Shatter the phial and expel the dabbler for heresy',
            flavor: '"God alone grants breath and years."',
            traitRequirements: ['Zealous', 'Chaste', 'Temperate'],
            diceCheck: { statName: 'Piety/Diplomacy', modifier: statMod(stats.diplomacy), dc: 10 },
            consequencesSummary: [
              'Success: +140 Piety & +60 Prestige',
              'Critical: +210 Piety & clergy acclaim',
              'Failure: +50 Piety',
            ],
            execute: (char, w, roll) => {
              const updated = cloneWorldState(w);
              const cur = updated.characters.find((c) => c.id === char.id)!;
              const piety = roll.tier === 'critical_success' ? 210 : roll.tier === 'failure' ? 50 : 140;
              cur.piety += piety;
              if (roll.tier !== 'failure') cur.prestige += 60;
              return {
                outcomeText: `The ${sanctuaryNoun} chapter lauded ${cur.name}'s orthodoxy (+${piety} Piety).`,
                updatedWorld: updated,
              };
            },
          },
        ],
      }),
    },

    // 12. Solstice Feast Precedence Feud (Dynasty)
    {
      weight: 4,
      build: () => {
        const vassalA = world.characters.find((c) => c.isAlive !== false && c.realmId === realmId && c.id !== character.id) || courtier;
        const vassalB =
          world.characters.find(
            (c) => c.isAlive !== false && c.realmId === realmId && c.id !== character.id && c.id !== vassalA.id
          ) || friend || duelRival;
        return {
          id: 'solstice_feast_feud',
          title: 'Brawl at the High Table',
          category: 'Dynasty',
          illustration: '🍷',
          body: `Midway through the roast swan course, ${vassalA.name} and ${vassalB.name} rise with hands on sword-hilts, each insisting their lineage merits the seat nearest the salt cellar. The hall freezes as spilled claret darkens the rush floor.`,
          options: [
            {
              label: 'Invoke royal precedent and toast both Houses equally',
              flavor: '"Both shields guard this hearth; neither shall sit in shadow."',
              traitRequirements: ['Gregarious', 'Diplomat', 'Just'],
              diceCheck: { statName: 'Diplomacy', modifier: statMod(stats.diplomacy), dc: 12 },
              consequencesSummary: [
                'Success: +25 Opinion both nobles, +100 Prestige',
                'Critical: +35 Opinion both, -30 Stress & +150 Prestige',
                'Failure: Mocked behind cups (-40 Prestige)',
              ],
              execute: (char, w, roll) => {
                const updated = cloneWorldState(w);
                const cur = updated.characters.find((c) => c.id === char.id)!;
                const a = updated.characters.find((c) => c.id === vassalA.id);
                const b = updated.characters.find((c) => c.id === vassalB.id);
                if (roll.tier === 'failure' || roll.tier === 'critical_failure') {
                  cur.prestige = Math.max(0, cur.prestige - 40);
                  return {
                    outcomeText: `Halfhearted platitudes satisfied neither banner (-40 Prestige).`,
                    updatedWorld: updated,
                  };
                }
                const op = roll.tier === 'critical_success' ? 35 : 25;
                if (a && a.id !== cur.id) a.opinions[cur.id] = Math.min(100, (a.opinions[cur.id] || 0) + op);
                if (b && b.id !== cur.id) b.opinions[cur.id] = Math.min(100, (b.opinions[cur.id] || 0) + op);
                cur.prestige += roll.tier === 'critical_success' ? 150 : 100;
                if (roll.tier === 'critical_success') cur.stress = Math.max(0, cur.stress - 30);
                return {
                  outcomeText: `Graceful statecraft turned daggers into raised goblets! (+${op} Opinion, +Prestige).`,
                  updatedWorld: updated,
                };
              },
            },
            {
              label: 'Slam the iron goblet down and demand silent submission',
              flavor: '"Sit where I bid you, or feast inside the undercroft."',
              traitRequirements: ['Wrathful', 'Intimidating', 'Callous'],
              diceCheck: { statName: 'Prowess/Dread', modifier: statMod(stats.prowess), dc: 12 },
              consequencesSummary: [
                'Success: +20 Dread & +75 Prestige',
                'Critical: +30 Dread & immediate obedience',
                'Failure: Vassals nurse resentment (-25 Opinion)',
              ],
              execute: (char, w, roll) => {
                const updated = cloneWorldState(w);
                const cur = updated.characters.find((c) => c.id === char.id)!;
                const a = updated.characters.find((c) => c.id === vassalA.id);
                if (roll.tier === 'failure' || roll.tier === 'critical_failure') {
                  if (a && a.id !== cur.id) a.opinions[cur.id] = (a.opinions[cur.id] || 0) - 25;
                  return {
                    outcomeText: `Sullen silence fell, and half the guests departed early (-25 Opinion).`,
                    updatedWorld: updated,
                  };
                }
                const dreadGain = roll.tier === 'critical_success' ? 30 : 20;
                cur.dread = Math.min(100, cur.dread + dreadGain);
                cur.prestige += 75;
                return {
                  outcomeText: `Stone silence obeyed the iron voice of the Crown (+${dreadGain} Dread, +75 Prestige).`,
                  updatedWorld: updated,
                };
              },
            },
          ],
        };
      },
    },

    // 13. Winter Granary Hoarding (Stewardship)
    {
      weight: world.currentSeason === 'Winter' || world.currentSeason === 'Autumn' ? 7 : 3,
      build: () => ({
        id: 'winter_granary_hoarding',
        title: 'Hoarded Granaries of the Frost',
        category: 'Stewardship',
        illustration: '🌾',
        body: `Frostbite locks the mill-streams around ${capitalBurg?.name || realmName}. Bailiffs uncover locked storehouses bulging with salted barley held back by speculators hoping to triple flour prices before spring thaw.`,
        options: [
          {
            label: 'Confiscate the hoarded grain and distribute bread to the commons',
            flavor: '"None shall starve beneath my banner for a merchant’s ledger."',
            traitRequirements: ['Just', 'Compassionate', 'Generous'],
            traitRelief: ['Compassionate', 'Generous', 'Just'],
            traitConflicts: ['Greedy', 'Callous', 'Sadistic'],
            diceCheck: { statName: 'Stewardship', modifier: statMod(stats.stewardship), dc: 11 },
            consequencesSummary: [
              'Success: -10 Burg Unrest, +90 Piety, +80 Prestige',
              'Critical: +140 Prestige, +60g fine from hoarders',
              'Failure: Granary scuffles (-30 Prestige)',
            ],
            execute: (char, w, roll) => {
              const updated = cloneWorldState(w);
              const cur = updated.characters.find((c) => c.id === char.id)!;
              const rlm = updated.realms.find((r) => r.id === cur.realmId);
              const burg = capitalBurg ? updated.burgs.find((b) => b.id === capitalBurg.id) : undefined;
              if (roll.tier === 'failure' || roll.tier === 'critical_failure') {
                cur.prestige = Math.max(0, cur.prestige - 30);
                return {
                  outcomeText: `Crowds mobbed the doors before bailiffs could organize rations (-30 Prestige).`,
                  updatedWorld: updated,
                };
              }
              if (burg) burg.unrest = Math.max(0, (burg.unrest || 0) - 10);
              cur.piety += 90;
              cur.prestige += roll.tier === 'critical_success' ? 140 : 80;
              if (roll.tier === 'critical_success') {
                spendOrEarnRealmOrPersonalGold(cur, rlm, updated, 60, 'scutageAndAidsIncome');
              }
              pushHistoryEntry(updated, {
                id: `hist_granary_${uid}`,
                year: updated.currentYear,
                title: `Winter Relief in ${burg?.name || realmName}`,
                category: 'Diplomacy',
                description: `${cur.name} broke grain speculators and fed the commons (${roll.tierLabel}).`,
                primaryActorId: cur.id,
                realmId: cur.realmId,
              });
              return {
                outcomeText: `Ovens blazed through the night! Unrest fell and the populace blessed ${cur.name}.`,
                updatedWorld: updated,
              };
            },
          },
          {
            label: 'Levy an emergency royal grain excise instead',
            flavor: '"If silver changes hands, the Crown claims its tenth."',
            traitRequirements: ['Greedy', 'Callous', 'Avaricious'],
            traitRelief: ['Greedy', 'Callous'],
            traitConflicts: ['Compassionate', 'Generous', 'Just'],
            diceCheck: { statName: 'Stewardship', modifier: statMod(stats.stewardship), dc: 12 },
            consequencesSummary: [
              'Success: +95g Treasury, +8 Burg Unrest',
              'Critical: +145g Treasury, +10 Dread',
              'Failure: Bread riots! (+14 Unrest, +25 Stress)',
            ],
            execute: (char, w, roll) => {
              const updated = cloneWorldState(w);
              const cur = updated.characters.find((c) => c.id === char.id)!;
              const rlm = updated.realms.find((r) => r.id === cur.realmId);
              const burg = capitalBurg ? updated.burgs.find((b) => b.id === capitalBurg.id) : undefined;
              if (roll.tier === 'failure' || roll.tier === 'critical_failure') {
                cur.stress = Math.min(300, cur.stress + 25);
                if (burg) burg.unrest = Math.min(100, (burg.unrest || 0) + 14);
                return {
                  outcomeText: `Angry bakers pelted tax-collectors with frozen loaves! (+14 Unrest, +25 Stress).`,
                  updatedWorld: updated,
                };
              }
              const gold = roll.tier === 'critical_success' ? 145 : 95;
              spendOrEarnRealmOrPersonalGold(cur, rlm, updated, gold, 'scutageAndAidsIncome');
              if (burg) burg.unrest = Math.min(100, (burg.unrest || 0) + 8);
              if (roll.tier === 'critical_success') cur.dread = Math.min(100, cur.dread + 10);
              return {
                outcomeText: `Collected ${gold}g in winter grain excises, though grumbling echoed in the wards.`,
                updatedWorld: updated,
              };
            },
          },
          {
            label: 'Make an example of the ringleaders in the High Keep dungeons',
            flavor: '"Let their winter bones warn every merchant in the guildhall."',
            requiredAnyTrait: ['Sadistic', 'Wrathful', 'High Inquisitor', 'Callous'],
            traitRequirements: ['Sadistic', 'High Inquisitor', 'Wrathful'],
            traitRelief: ['Sadistic', 'Wrathful'],
            traitConflicts: ['Compassionate', 'Forgiving'],
            diceCheck: { statName: 'Prowess/Dread', modifier: statMod(stats.prowess) + 1, dc: 11 },
            consequencesSummary: [
              'Exclusive: +110g Seized + +22 Dread + -5 Burg Unrest',
            ],
            execute: (char, w, roll) => {
              const updated = cloneWorldState(w);
              const cur = updated.characters.find((c) => c.id === char.id)!;
              const rlm = updated.realms.find((r) => r.id === cur.realmId);
              const burg = capitalBurg ? updated.burgs.find((b) => b.id === capitalBurg.id) : undefined;
              const gold = roll.tier === 'failure' ? 50 : 110;
              spendOrEarnRealmOrPersonalGold(cur, rlm, updated, gold, 'scutageAndAidsIncome');
              cur.dread = Math.min(100, cur.dread + 22);
              if (burg) burg.unrest = Math.max(0, (burg.unrest || 0) - 5);
              return {
                outcomeText: `Iron chains silenced the profiteers overnight (+${gold}g seized, +22 Dread).`,
                updatedWorld: updated,
              };
            },
          },
        ],
      }),
    },

    // 14. Frontier Heresy Synod (Faith)
    {
      weight: 4,
      build: () => ({
        id: 'frontier_heresy_synod',
        title: 'The Charcoal Preacher of the Marches',
        category: 'Faith',
        illustration: '🔥',
        body: `A charismatic mendicant draws hundreds to open hillside sermons across ${realmName}, condemning gilded ${pluralSanctuary} and preaching austerity. Local ${clergyPlural} clamor for iron chains, while town artisans applaud the call for fair tithes.`,
        options: [
          {
            label: `Convene a public theological disputation at the ${sanctuaryNoun}`,
            flavor: `"Sharp words from ${sacredText} refute error better than cold iron."`,
            traitRequirements: ['Theologian', 'Scholar', 'Patient'],
            diceCheck: { statName: 'Learning', modifier: statMod(stats.learning), dc: 12 },
            consequencesSummary: [
              'Success: +160 Piety, +1 Learning, preacher reconciles',
              'Critical: +240 Piety & +120 Prestige',
              'Failure: Crowd swells in defiance (-50 Piety)',
            ],
            execute: (char, w, roll) => {
              const updated = cloneWorldState(w);
              const cur = updated.characters.find((c) => c.id === char.id)!;
              if (roll.tier === 'failure' || roll.tier === 'critical_failure') {
                cur.piety = Math.max(0, cur.piety - 50);
                return {
                  outcomeText: `The mendicant out-quoted the presiding ${clergyNoun.toLowerCase()} before cheering crowds (-50 Piety).`,
                  updatedWorld: updated,
                };
              }
              const piety = roll.tier === 'critical_success' ? 240 : 160;
              cur.piety += piety;
              cur.baseLearning = (cur.baseLearning || 8) + 1;
              if (roll.tier === 'critical_success') cur.prestige += 120;
              pushHistoryEntry(updated, {
                id: `hist_synod_${uid}`,
                year: updated.currentYear,
                title: `Great Synod of ${realmName}`,
                category: 'Religious Schism',
                description: `${cur.name} chaired a learned synod reconciling frontier dissenters (${roll.tierLabel}).`,
                primaryActorId: cur.id,
                realmId: cur.realmId,
              });
              return {
                outcomeText: `Eloquence carried the synod! Gained +${piety} Piety and +1 Learning.`,
                updatedWorld: updated,
              };
            },
          },
          {
            label: 'Grant quiet toleration in exchange for artisan hearth-tax',
            flavor: '"Hardworking weavers matter more than sermon wording."',
            traitRequirements: ['Cynical', 'Temperate', 'Administrator'],
            diceCheck: { statName: 'Diplomacy', modifier: statMod(stats.diplomacy), dc: 11 },
            consequencesSummary: [
              'Success: +80g Treasury, calmer towns, -75 Piety',
              'Critical: +115g Treasury & +1 Burg Dev',
              `Failure: ${clergyPlural} furious (-120 Piety)`,
            ],
            execute: (char, w, roll) => {
              const updated = cloneWorldState(w);
              const cur = updated.characters.find((c) => c.id === char.id)!;
              const rlm = updated.realms.find((r) => r.id === cur.realmId);
              const burg = capitalBurg ? updated.burgs.find((b) => b.id === capitalBurg.id) : undefined;
              cur.piety = Math.max(0, cur.piety - (roll.tier === 'failure' ? 120 : 75));
              if (roll.tier === 'failure' || roll.tier === 'critical_failure') {
                return {
                  outcomeText: `Leading ${clergyPlural} thundered from every ${sanctuaryNoun} against royal laxity (-120 Piety).`,
                  updatedWorld: updated,
                };
              }
              const gold = roll.tier === 'critical_success' ? 115 : 80;
              spendOrEarnRealmOrPersonalGold(cur, rlm, updated, gold, 'scutageAndAidsIncome');
              if (roll.tier === 'critical_success' && burg) {
                burg.developmentLevel = Math.min(100, (burg.developmentLevel || 1) + 1);
              }
              return {
                outcomeText: `Quiet toleration swelled guild rolls (+${gold}g Treasury, -75 Piety).`,
                updatedWorld: updated,
              };
            },
          },
        ],
      }),
    },

    // 15. Ancient Vault Excavation (Dynasty / Heritage)
    {
      weight: 4,
      build: () => ({
        id: 'ancient_vault_excavation',
        title: 'Sunken Vaults Beneath the Keep',
        category: 'Dynasty',
        illustration: '🏛️',
        body: `Masons repairing cellar foundations strike a bronze-bound lintel carved with archaic runes. Lanternlight reveals tarnished silver chalices, stone tablets, and an ancient royal grant older than ${realmName} itself.`,
        options: [
          {
            label: 'Proclaim the charter as proof of ancestral sovereignty',
            flavor: '"By stone and seal, our House held these hills before memory!"',
            traitRequirements: ['Ambitious', 'Proud', 'August'],
            diceCheck: { statName: 'Diplomacy', modifier: statMod(stats.diplomacy), dc: 12 },
            consequencesSummary: [
              'Success: +210 Prestige & +15 House Renown',
              'Critical: +320 Prestige & +1 Diplomacy',
              'Failure: Antiquarians scoff (-30 Prestige)',
            ],
            execute: (char, w, roll) => {
              const updated = cloneWorldState(w);
              const cur = updated.characters.find((c) => c.id === char.id)!;
              if (roll.tier === 'failure' || roll.tier === 'critical_failure') {
                cur.prestige = Math.max(0, cur.prestige - 30);
                return {
                  outcomeText: `Rival scribes dismissed the tablets as crude frontier stonework (-30 Prestige).`,
                  updatedWorld: updated,
                };
              }
              const pres = roll.tier === 'critical_success' ? 320 : 210;
              cur.prestige += pres;
              if (roll.tier === 'critical_success') cur.baseDiplomacy = (cur.baseDiplomacy || 8) + 1;
              pushHistoryEntry(updated, {
                id: `hist_vault_${uid}`,
                year: updated.currentYear,
                title: `Ancient Charter Unearthed by ${cur.name}`,
                category: 'Coronation',
                description: `Subterranean vaults yielded antique royal seals affirming ${formatHouseOrActor(cur)}'s lineage (${roll.tierLabel}).`,
                primaryActorId: cur.id,
                realmId: cur.realmId,
              });
              return {
                outcomeText: `Bards sang of the sunken tablets! Gained +${pres} Prestige.`,
                updatedWorld: updated,
              };
            },
          },
          {
            label: 'Mint the tarnished silver plate into realm coinage',
            flavor: '"Dead kings have no further use for bullion; living garrisons do."',
            traitRequirements: ['Greedy', 'Cynical', 'Avaricious'],
            diceCheck: { statName: 'Stewardship', modifier: statMod(stats.stewardship), dc: 10 },
            consequencesSummary: [
              'Success: +115g Treasury',
              'Critical: +170g Treasury & clean minting',
              'Failure: Plate mostly lead (+40g, -20 Prestige)',
            ],
            execute: (char, w, roll) => {
              const updated = cloneWorldState(w);
              const cur = updated.characters.find((c) => c.id === char.id)!;
              const rlm = updated.realms.find((r) => r.id === cur.realmId);
              const gold = roll.tier === 'critical_success' ? 170 : roll.tier === 'failure' ? 40 : 115;
              spendOrEarnRealmOrPersonalGold(cur, rlm, updated, gold, 'scutageAndAidsIncome');
              if (roll.tier === 'failure') cur.prestige = Math.max(0, cur.prestige - 20);
              return {
                outcomeText: `Melted the vault silver into bright coin (+${gold}g Treasury).`,
                updatedWorld: updated,
              };
            },
          },
        ],
      }),
    },

    // 16. Border Hearth-Rite Scandal (Religion)
    {
      weight: 4,
      build: () => ({
        id: 'border_hearth_rite_scandal',
        title: `Hearth-Rites Outside the ${sanctuaryNoun}`,
        category: 'Faith',
        illustration: '🕯️',
        body: `Shire bailiffs report villages along ${realmName}'s marches weaving solstice garlands and pouring milk upon threshold stones, blending old ${charCult?.name || 'folk'} devotion with ${charRel?.name || 'state worship'}. Local ${clergyPlural} demand an example.`,
        options: [
          {
            label: 'Harmonize the custom within canonical blessings',
            flavor: '"Let old hearths kneel beneath new rafters."',
            traitRequirements: ['Compassionate', 'Diplomat', 'Gregarious'],
            diceCheck: { statName: 'Diplomacy', modifier: statMod(stats.diplomacy), dc: 11 },
            consequencesSummary: [
              'Success: Lower local unrest, +65 Prestige',
              'Failure: Zelots murmur (-60 Piety)',
            ],
            execute: (char, w, roll) => {
              const updated = cloneWorldState(w);
              const cur = updated.characters.find((c) => c.id === char.id)!;
              const burg = capitalBurg ? updated.burgs.find((b) => b.id === capitalBurg.id) : undefined;
              if (roll.tier === 'failure' || roll.tier === 'critical_failure') {
                cur.piety = Math.max(0, cur.piety - 60);
                return { outcomeText: `Strict ${clergyPlural} condemned the compromise (-60 Piety).`, updatedWorld: updated };
              }
              cur.prestige += 65;
              if (burg) burg.unrest = Math.max(burg.unrestFloor || 0, (burg.unrest || 0) - 5);
              return { outcomeText: `Villagers cheered the tolerant charter (+65 Prestige, calmer shires).`, updatedWorld: updated };
            },
          },
          {
            label: `Enforce ${sacredText} and seize pagan tokens`,
            flavor: '"One altar, one creed, one crown."',
            traitRequirements: ['Zealous', 'Just', 'Stubborn'],
            diceCheck: { statName: 'Learning', modifier: statMod(stats.learning), dc: 11 },
            consequencesSummary: [
              'Success: +140 Piety, +4 Unrest',
              'Failure: Defiant marches (+8 Unrest)',
            ],
            execute: (char, w, roll) => {
              const updated = cloneWorldState(w);
              const cur = updated.characters.find((c) => c.id === char.id)!;
              const burg = capitalBurg ? updated.burgs.find((b) => b.id === capitalBurg.id) : undefined;
              cur.piety += roll.tier === 'failure' ? 40 : 140;
              if (burg) burg.unrest = Math.min(100, (burg.unrest || 0) + (roll.tier === 'failure' ? 8 : 4));
              return { outcomeText: `${clergyNoun} enforcers burned the solstice tokens (+Piety, rising border grumbling).`, updatedWorld: updated };
            },
          },
        ],
      }),
    },

    // 17. Unwed Handfasting Dispute (Religion & Kinship)
    {
      weight: 3,
      build: () => ({
        id: 'unwed_handfasting_dispute',
        title: 'Contested Handfasting Vows',
        category: 'Dynasty',
        illustration: '💍',
        body: `Two border scions pledged hearth-vows by ${charCult?.name || 'ancestral'} handfasting without ${/^[aeiou]/i.test(clergyNoun) ? 'an' : 'a'} ${clergyNoun}'s blessing. Now an elder kinsman petitions your bench to bar the union under ${sacredText}.`,
        options: [
          {
            label: 'Recognize the ancestral handfasting oath',
            flavor: '"A vow sworn before kin binds honor."',
            traitRequirements: ['Compassionate', 'Forgiving', 'Gregarious'],
            diceCheck: { statName: 'Diplomacy', modifier: statMod(stats.diplomacy), dc: 11 },
            consequencesSummary: ['Success: +80 Prestige & +15 Dynasty goodwill', 'Failure: Clergy displeasure (-45 Piety)'],
            execute: (char, w, roll) => {
              const updated = cloneWorldState(w);
              const cur = updated.characters.find((c) => c.id === char.id)!;
              if (roll.tier === 'failure' || roll.tier === 'critical_failure') {
                cur.piety = Math.max(0, cur.piety - 45);
                return { outcomeText: `Ecclesiastical scribes entered a protest (-45 Piety).`, updatedWorld: updated };
              }
              cur.prestige += 80;
              return { outcomeText: `Kinfolk praised the merciful ruling (+80 Prestige).`, updatedWorld: updated };
            },
          },
          {
            label: 'Levy statutory marriage fine for the sanctuary',
            flavor: '"Custom bows to canon registry."',
            traitRequirements: ['Just', 'Greedy', 'Zealous'],
            diceCheck: { statName: 'Stewardship', modifier: statMod(stats.stewardship), dc: 10 },
            consequencesSummary: ['Success: +50g Treasury & +85 Piety'],
            execute: (char, w) => {
              const updated = cloneWorldState(w);
              const cur = updated.characters.find((c) => c.id === char.id)!;
              const rlm = updated.realms.find((r) => r.id === cur.realmId);
              spendOrEarnRealmOrPersonalGold(cur, rlm, updated, 50, 'scutageAndAidsIncome');
              cur.piety += 85;
              return { outcomeText: `Collected canonical registry dues (+50g Treasury, +85 Piety).`, updatedWorld: updated };
            },
          },
        ],
      }),
    },

    // 18. Runaway Wards at the Sanctuary Gate (Religion & Labor)
    {
      weight: 3,
      build: () => ({
        id: 'runaway_wards_at_the_gate',
        title: `Runaways Knocking at the ${sanctuaryNoun}`,
        category: 'Faith',
        illustration: '🚪',
        body: `Bonded laborers fleeing a frontier manor claim sanctuary inside the ${sanctuaryNoun} of ${capitalBurg?.name || realmName}. Their lord's bailiffs hammer at the doors demanding surrender.`,
        options: [
          {
            label: `Shield the fugitives behind the ${sealNoun} of Sanctuary`,
            flavor: `"No sword crosses the threshold of the ${sanctuaryNoun.toLowerCase()}."`,
            traitRequirements: ['Just', 'Zealous', 'Compassionate'],
            diceCheck: { statName: 'Learning', modifier: statMod(stats.learning), dc: 11 },
            consequencesSummary: ['Success: +120 Piety, Clergy pleased', 'Failure: -30 Prestige'],
            execute: (char, w, roll) => {
              const updated = cloneWorldState(w);
              const cur = updated.characters.find((c) => c.id === char.id)!;
              if (roll.tier === 'failure' || roll.tier === 'critical_failure') {
                cur.prestige = Math.max(0, cur.prestige - 30);
                return { outcomeText: `Magnates grumbled at protected runaways (-30 Prestige).`, updatedWorld: updated };
              }
              cur.piety += 120;
              return { outcomeText: `${clergyPlural} acclaimed the defense of sanctuary (+120 Piety).`, updatedWorld: updated };
            },
          },
          {
            label: 'Return them to their lord for a bailiff bounty (+45g)',
            flavor: '"Order requires fields to be tilled."',
            traitRequirements: ['Callous', 'Greedy', 'Arbitrary'],
            diceCheck: { statName: 'Stewardship', modifier: statMod(stats.stewardship), dc: 10 },
            consequencesSummary: ['Success: +45g Treasury, -80 Piety, +3 Tyranny'],
            execute: (char, w) => {
              const updated = cloneWorldState(w);
              const cur = updated.characters.find((c) => c.id === char.id)!;
              const rlm = updated.realms.find((r) => r.id === cur.realmId);
              spendOrEarnRealmOrPersonalGold(cur, rlm, updated, 45, 'scutageAndAidsIncome');
              cur.piety = Math.max(0, cur.piety - 80);
              if (rlm) rlm.tyranny = Math.min(100, (rlm.tyranny || 0) + 3);
              return { outcomeText: `Delivered the captives to their lord (+45g, -80 Piety, +3 Tyranny).`, updatedWorld: updated };
            },
          },
        ],
      }),
    },

    // 19. City Air Frees Charter Asylum (Culture)
    {
      weight: charCult?.allowsFreeCityAsylum ? 6 : 3,
      build: () => ({
        id: 'city_air_asylum',
        title: '"City Air Makes Free" — Guild Charter Dispute',
        category: 'Stewardship',
        illustration: '🏙️',
        body: `Master artisans of ${capitalBurg?.name || realmName} invoke ancient ${charCult?.name || 'burgher'} franchise, sheltering bonded migrants who have worked within the city walls for a year and a day.`,
        options: [
          {
            label: 'Confirm the Free-Burg Guild Franchise',
            flavor: '"Looms and kilns make the crown richer than iron collars."',
            traitRequirements: ['Diligent', 'Just', 'Generous'],
            diceCheck: { statName: 'Stewardship', modifier: statMod(stats.stewardship), dc: 11 },
            consequencesSummary: ['Success: +1 Burg Dev, +55 Prestige', 'Failure: Rural lords grumble'],
            execute: (char, w, roll) => {
              const updated = cloneWorldState(w);
              const cur = updated.characters.find((c) => c.id === char.id)!;
              const burg = capitalBurg ? updated.burgs.find((b) => b.id === capitalBurg.id) : undefined;
              cur.prestige += 55;
              if (burg && roll.tier !== 'failure' && roll.tier !== 'critical_failure') {
                burg.developmentLevel = Math.min(100, (burg.developmentLevel || 20) + 1);
              }
              return { outcomeText: `Artisan workshops swelled with free apprentices (+1 Burg Dev, +55 Prestige).`, updatedWorld: updated };
            },
          },
          {
            label: 'Uphold rural lordship warrants (+60g)',
            flavor: '"Manor rolls precede guild wax."',
            traitRequirements: ['Callous', 'Greedy', 'Arbitrary'],
            diceCheck: { statName: 'Intrigue', modifier: statMod(stats.intrigue), dc: 10 },
            consequencesSummary: ['Success: +60g Treasury, +4 Burg Unrest'],
            execute: (char, w) => {
              const updated = cloneWorldState(w);
              const cur = updated.characters.find((c) => c.id === char.id)!;
              const rlm = updated.realms.find((r) => r.id === cur.realmId);
              const burg = capitalBurg ? updated.burgs.find((b) => b.id === capitalBurg.id) : undefined;
              spendOrEarnRealmOrPersonalGold(cur, rlm, updated, 60, 'scutageAndAidsIncome');
              if (burg) burg.unrest = Math.min(100, (burg.unrest || 0) + 4);
              return { outcomeText: `Guildhalls closed shutters in quiet protest (+60g Treasury, +4 Unrest).`, updatedWorld: updated };
            },
          },
        ],
      }),
    },

    // 20. Cross-Border Ransom Courtship (Culture & Romance)
    {
      weight: charCult?.allowsRansomCourtship ? 6 : 3,
      build: () => ({
        id: 'cross_border_ransom_courtship',
        title: `Mock Abduction & Bride-Ransom in ${realmName}`,
        category: 'Romance',
        illustration: '🐎',
        body: `A dashing border rider galloped off with a noble ward by mutual glance, offering ceremonial silver and cattle to seal a ${charCult?.name || 'traditional'} ransom-courtship—while the guardian cries ward-seizure!`,
        options: [
          {
            label: 'Seal the Bride-Ransom Charter (-40g)',
            flavor: '"Where silver pays pride, feuds end in wedding songs."',
            goldCost: 40,
            traitRequirements: ['Gregarious', 'Diplomat', 'Generous'],
            diceCheck: { statName: 'Diplomacy', modifier: statMod(stats.diplomacy), dc: 11 },
            consequencesSummary: ['Success: +110 Prestige, feud averted'],
            execute: (char, w) => {
              const updated = cloneWorldState(w);
              const cur = updated.characters.find((c) => c.id === char.id)!;
              const rlm = updated.realms.find((r) => r.id === cur.realmId);
              if (!spendOrEarnRealmOrPersonalGold(cur, rlm, updated, -40, 'diplomacyAndPatronage')) {
                return { outcomeText: `Insufficient coin (40g) for the ceremonial bride-ransom.`, updatedWorld: updated };
              }
              cur.prestige += 110;
              return { outcomeText: `Silver goblets clinked instead of steel (+110 Prestige, house honor mended).`, updatedWorld: updated };
            },
          },
          {
            label: 'Indict the rider for Ward Seizure',
            flavor: '"Noble wards are no outlaw spoils."',
            traitRequirements: ['Just', 'Wrathful', 'Zealous'],
            diceCheck: { statName: 'Stewardship', modifier: statMod(stats.stewardship), dc: 11 },
            consequencesSummary: ['Success: +90 Prestige & +15 Guardian goodwill'],
            execute: (char, w) => {
              const updated = cloneWorldState(w);
              const cur = updated.characters.find((c) => c.id === char.id)!;
              cur.prestige += 90;
              return { outcomeText: `Bailiffs issued writs defending strict wardship law (+90 Prestige).`, updatedWorld: updated };
            },
          },
        ],
      }),
    },

    // 21. Ward Guard Stipend Crisis (Culture & Warfare)
    {
      weight: 4,
      build: () => ({
        id: 'ward_guard_stipend_crisis',
        title: `${charCult?.unitNoun || 'Household'} Muster Stipends`,
        category: 'Warfare',
        illustration: '🛡️',
        body: `Veteran ${charCult?.unitNoun || 'household retainers'} clang spears outside the courtyard in ${capitalBurg?.name || realmName}, protesting salt-tax arrears before the spring campaign muster.`,
        options: [
          {
            label: `Pay the ${charCult?.unitNoun || 'retainer'} silver bonus (-45g)`,
            flavor: '"Warm hearths buy iron shields."',
            goldCost: 45,
            traitRequirements: ['Generous', 'Brave', 'Strategist'],
            diceCheck: { statName: 'Martial', modifier: statMod(stats.martial), dc: 10 },
            consequencesSummary: ['Success: +25 Men-at-Arms, +70 Prestige'],
            execute: (char, w) => {
              const updated = cloneWorldState(w);
              const cur = updated.characters.find((c) => c.id === char.id)!;
              const rlm = updated.realms.find((r) => r.id === cur.realmId);
              if (!spendOrEarnRealmOrPersonalGold(cur, rlm, updated, -45, 'militaryCapex')) {
                return { outcomeText: `Insufficient coin (45g) to settle the muster arrears.`, updatedWorld: updated };
              }
              cur.menAtArms = (cur.menAtArms || 0) + 25;
              cur.prestige += 70;
              return { outcomeText: `The ${charCult?.unitNoun || 'guards'} roared loyalty (+25 Men-at-Arms, +70 Prestige)!`, updatedWorld: updated };
            },
          },
          {
            label: `Rally them by ${charCult?.name || 'ancestral'} war-oath`,
            flavor: '"Glory awaits those who keep faith without coin!"',
            traitRequirements: ['Brave', 'Proud', 'August'],
            diceCheck: { statName: 'Diplomacy', modifier: statMod(stats.diplomacy), dc: 12 },
            consequencesSummary: ['Success: +95 Prestige & free muster', 'Failure: -20 Men-at-Arms'],
            execute: (char, w, roll) => {
              const updated = cloneWorldState(w);
              const cur = updated.characters.find((c) => c.id === char.id)!;
              if (roll.tier === 'failure' || roll.tier === 'critical_failure') {
                cur.menAtArms = Math.max(0, (cur.menAtArms || 0) - 20);
                return { outcomeText: `Grumbling ${charCult?.unitNoun || 'retainers'} deserted the watch (-20 Men-at-Arms).`, updatedWorld: updated };
              }
              cur.prestige += 95;
              return { outcomeText: `Shields hammered stone in roaring accord (+95 Prestige)!`, updatedWorld: updated };
            },
          },
        ],
      }),
    },
  ];

  // Merge dynamic events from enabled optional world plugins (if any)
  for (const plugin of getActiveOptionalPlugins(world)) {
    const pluginCards = plugin.getDynamicEvents?.(world, character) || [];
    for (const card of pluginCards) {
      if (card.minStress !== undefined && (character.stress || 0) < card.minStress) continue;
      candidates.push({
        weight: Math.max(1, card.weight ?? 4),
        build: () => ({
          id: card.id,
          title: card.title,
          category: card.category,
          illustration: card.illustration || '📜',
          body: card.body,
          options: card.options.map((opt) => {
            const statKey = (opt.diceStatName || 'Intrigue').toLowerCase() as keyof typeof stats;
            const rawStat = typeof stats[statKey] === 'number' ? (stats[statKey] as number) : stats.intrigue;
            return {
              label: opt.label,
              flavor: opt.flavor || '',
              goldCost: opt.goldCost,
              traitRequirements: opt.traitRequirements,
              traitRelief: opt.traitRelief,
              traitConflicts: opt.traitConflicts,
              diceCheck: {
                statName: opt.diceStatName || 'Intrigue',
                modifier: statMod(rawStat),
                dc: opt.diceDc ?? 10,
              },
              consequencesSummary: opt.consequencesSummary || [],
              execute: (char, w, roll) => {
                const updated = cloneWorldState(w);
                const actor = updated.characters.find((c) => c.id === char.id) || char;
                const outcomeText = opt.onSelect(updated, actor, roll.tier);
                return { outcomeText, updatedWorld: updated };
              },
            };
          }),
        }),
      });
    }
  }

  // Filter out empty-weight scenarios and already-seen IDs if possible
  const excluded = new Set(options?.excludeIds || []);
  let eligible = candidates.filter((c) => c.weight > 0);
  if (eligible.length === 0) eligible = candidates;

  // Build once and filter excluded unless everything is excluded
  const builtPool = eligible.map((entry) => ({
    weight: entry.weight,
    ev: entry.build(),
  }));
  const freshPool = builtPool.filter((item) => !excluded.has(item.ev.id));
  const pool = freshPool.length > 0 ? freshPool : builtPool;

  // Deterministic yet varied selection using character id, currentYear, history length, and seedOffset
  const offset = options?.seedOffset ?? 0;
  let hash = (world.currentYear * 31 + (world.history?.length || 0) * 17 + offset * 97) >>> 0;
  for (let i = 0; i < character.id.length; i++) {
    hash = (hash * 33 + character.id.charCodeAt(i)) >>> 0;
  }

  // Select proportionally; only rarely prioritize Mental Break when stress >= 120 and off cooldown
  let selectedEvent: ChronicleEvent = pool[0].ev;
  if (
    character.stress >= 120 &&
    (character.stressCooldownUntilYear ?? -999) <= world.currentYear &&
    offset === 0 &&
    !excluded.has('mental_break_event') &&
    hash % 4 === 0
  ) {
    const mb = pool.find((p) => p.ev.id === 'mental_break_event');
    if (mb) selectedEvent = mb.ev;
  } else {
    const totalWeight = pool.reduce((sum, p) => sum + p.weight, 0);
    let cursor = hash % Math.max(1, totalWeight);
    for (const item of pool) {
      cursor -= item.weight;
      if (cursor < 0) {
        selectedEvent = item.ev;
        break;
      }
    }
  }

const wScale = computeChronicleEventWealthScale(character, realm);
    // Wrap every option.execute so traitRelief (-Stress) & traitConflicts (+Stress) automatically apply consistently
    return {
      ...selectedEvent,
      options: selectedEvent.options.map((opt) => {
        const scaledGoldCost = opt.goldCost ? Math.round(opt.goldCost * wScale) : undefined;
        const scaledSummary = opt.consequencesSummary.map((s) =>
          s.replace(/([+-]?)(\d+)g\b/g, (_m, sign: string, num: string) => `${sign}${Math.round(Number(num) * wScale)}g`)
        );
        const scaledLabel = opt.label.replace(
          /([+-]?)(\d+)g\b/g,
          (_m, sign: string, num: string) => `${sign}${Math.round(Number(num) * wScale)}g`
        );
              const baseExecute = opt.execute;
      return {
        ...opt,
        label: scaledLabel,
        goldCost: scaledGoldCost,
        consequencesSummary: scaledSummary,
        execute: (char, w, roll) => {
          const alignment = evaluateOptionTraitAlignment(char, opt);
          const res = baseExecute(char, w, roll);
          const updatedChar = res.updatedWorld.characters.find((c) => c.id === char.id);
          let note = '';
          if (updatedChar && alignment.netStressDelta !== 0) {
            updatedChar.stress = Math.max(0, Math.min(300, Math.round((updatedChar.stress || 0) + alignment.netStressDelta)));
            updatedChar.stressLevel =
              updatedChar.stress >= 200 ? 3 : updatedChar.stress >= 100 ? 2 : updatedChar.stress >= 50 ? 1 : 0;
            if (alignment.matchedConflicts.length > 0) {
              note = ` [Against Nature (${alignment.matchedConflicts.join(', ')}): +${alignment.conflictStress} Stress]`;
            } else if (alignment.matchedRelief.length > 0) {
              note = ` [In Character (${alignment.matchedRelief.join(', ')}): -${alignment.reliefAmount} Stress]`;
            }
          }
          const scaledOutcome = res.outcomeText.replace(
            /([+-]?)(\d+)g\b/g,
            (_m, sign: string, num: string) => `${sign}${Math.round(Number(num) * wScale)}g`
          );
          return {
            outcomeText: note ? `${scaledOutcome}${note}` : scaledOutcome,
            updatedWorld: res.updatedWorld,
          };
        },
      };
    }),
  };
}

/**
 * Resolves a background chronicle event autonomously for an AI noble using
 * computeAIStrategyWeight + traitConflicts so Compassionate lords never pick cruel options.
 */
export function resolveBackgroundChronicleEvent(
  char: Character,
  world: WorldState,
  rollFn: () => number = Math.random
): { eventTitle: string; chosenLabel: string; outcomeText: string; updatedWorld: WorldState } | null {
  if (!char.isAlive) return null;
  const ev = generateChronicleEvent(char, world, { seedOffset: world.currentYear });
  if (!ev.options || ev.options.length === 0) return null;

  const ranked = [...ev.options]
    .map((opt) => ({ opt, score: scoreEventOptionForAI(char, opt, world) }))
    .filter((x) => x.score > -1000)
    .sort((a, b) => b.score - a.score);

  const chosen = ranked[0]?.opt || ev.options[0];
  const alignment = evaluateOptionTraitAlignment(char, chosen);
  const rollMode = computeChronicleOptionRollMode(alignment);
  const statLabel =
    alignment.synergyBonus > 0
      ? `${chosen.diceCheck.statName} + Trait`
      : chosen.diceCheck.statName;
  const roll = rollDiceCheck({
    sides: 10,
    count: 2,
    modifier: chosen.diceCheck.modifier + alignment.synergyBonus,
    statName: statLabel,
    dc: chosen.diceCheck.dc,
    rollMode,
    rng: rollFn,
  });

  const res = chosen.execute(char, world, roll);
  return {
    eventTitle: ev.title,
    chosenLabel: chosen.label,
    outcomeText: res.outcomeText,
    updatedWorld: res.updatedWorld,
  };
}

