import { pushHistoricalEvent } from "./canonicalLedgerEngine";
import { makeUniqueId } from '../utils/uniqueId';
import type {
  Character,
  CharacterMemory,
  MoodThought,
  OpinionFactor,
  SkillPassionKey,
  SkillPassionTier,
  WorldState,
} from '../types/world';
import {
  collectAllCharacterTraits,
  computeAIStrategyWeight,
  getV17Trait,
} from './v17TraitDB';
import { resolveLinguisticFamily, sanitizeChronicleText, sanitizeHouseName } from './namingEngine';
import { recordRealmBudgetExtra } from './economyEngine';
import { worldRand } from './proceduralDepthCore';

export interface PersonalityProfile {
  headline: string;
  quirk: string;
  voiceQuote: string;
}

const OPPOSITE_PAIRS_FOR_RECEIPTS: Array<[string, string]> = [
  ['Just', 'Arbitrary'],
  ['Honest', 'Deceitful'],
  ['Compassionate', 'Sadistic'],
  ['Compassionate', 'Callous'],
  ['Brave', 'Craven'],
  ['Generous', 'Greedy'],
  ['Forgiving', 'Vengeful'],
  ['Humble', 'Arrogant'],
  ['Zealous', 'Cynical'],
  ['Patient', 'Impatient'],
  ['Temperate', 'Gluttonous'],
  ['Chaste', 'Lustful'],
  ['Content', 'Ambitious'],
  ['Trusting', 'Paranoid'],
];

const OFFICE_TO_PASSION_KEYS: Record<string, SkillPassionKey[]> = {
  Chancellor: ['diplomacy'],
  Marshal: ['martial', 'prowess'],
  'Court Champion': ['prowess', 'martial'],
  'Captain of the Guard': ['prowess', 'martial'],
  Steward: ['stewardship'],
  'Lord Mayor': ['stewardship'],
  Portmaster: ['stewardship'],
  Spymaster: ['intrigue'],
  'Smuggler King': ['intrigue'],
  'Court Chaplain': ['learning'],
  'Court Physician': ['learning'],
  'Grand Admiral': ['martial', 'stewardship'],
  'Master of the Mint': ['stewardship', 'learning'],
  'High Archivist': ['learning', 'diplomacy'],
  'Lord Constable': ['martial', 'prowess'],
  'Caravan Warden': ['stewardship', 'martial'],
  'Grand Inquisitor': ['intrigue', 'learning'],
  'High Almoner': ['diplomacy', 'learning'],
  'Keeper of Rites': ['learning', 'diplomacy'],
};

const SKILL_KEYS: readonly SkillPassionKey[] = [
  'diplomacy',
  'martial',
  'stewardship',
  'intrigue',
  'learning',
  'prowess',
];

const MANAGED_THOUGHT_IDS = new Set([
  'rank_luxury_satisfied',
  'rank_luxury_unmet',
  'rank_expectation_base',
  'modest_rank_ease',
  'market_famine_shock',
  'winter_fuel_shock',
  'chronic_health_pain',
  'passion_office_fulfillment',
  'court_active_rival',
  'trait_equanimity',
  'court_trusted_bond',
  'court_blackmail_dread',
  'court_imprisoned_strain',
  'court_treasury_ruin',
  'court_recent_grief',
  'court_ambition_restless',
  'court_sensual_indulgence',
  'realm_at_war',
]);

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function deterministicHash(seed: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function pickBySeed<T>(items: T[], seed: string): T {
  return items[deterministicHash(seed) % items.length];
}

export function formatCharacterDisplayName(
  char: Pick<Character, 'name' | 'epithet'> | undefined | null
): string {
  if (!char) return 'Unknown Noble';
  const cleanName = (char.name || 'Unknown Noble').trim();
  const cleanEp = (char.epithet || '').trim();
  if (!cleanEp) return cleanName;
  if (cleanName.toLowerCase().endsWith(cleanEp.toLowerCase())) return cleanName;
  return `${cleanName} ${cleanEp}`;
}

/**
 * Ensures any gendered noble/civic honorific agrees with the character's gender
 * (e.g. preventing "Count of Misksahel Layra", "Baroness of Volow Igoslav", "Lady Mayor Carlanzo").
 */
export function alignTitleToGender(
  title: string | undefined | null,
  gender: 'male' | 'female' | undefined | null
): string {
  if (!title) return '';
  const trimmed = title.trim();
  if (!trimmed || (gender !== 'male' && gender !== 'female')) return trimmed;

  const isFem = gender === 'female';
  const pairs: Array<[RegExp, string, string]> = [
    [/\b(Empress|Emperor)\b/gi, 'Emperor', 'Empress'],
    [/\b(Queen|King)\b/gi, 'King', 'Queen'],
    [/\b(Grand\s+Duchess|Grand\s+Duke)\b/gi, 'Grand Duke', 'Grand Duchess'],
    [/\b(Archduchess|Archduke)\b/gi, 'Archduke', 'Archduchess'],
    [/\b(Duchess|Duke)\b/gi, 'Duke', 'Duchess'],
    [/\b(Margravine|Margrave)\b/gi, 'Margrave', 'Margravine'],
    [/\b(Viscountess|Viscount)\b/gi, 'Viscount', 'Viscountess'],
    [/\b(Countess|Count)\b/gi, 'Count', 'Countess'],
    [/\bEarl\b/gi, 'Earl', 'Countess'],
    [/\b(Baroness|Baron)\b/gi, 'Baron', 'Baroness'],
    [/\b(Lady\s+Mayor|Lord\s+Mayor)\b/gi, 'Lord Mayor', 'Lady Mayor'],
    [/\b(Crown\s+Princess|Crown\s+Prince)\b/gi, 'Crown Prince', 'Crown Princess'],
    [/\b(Princess|Prince)\b/gi, 'Prince', 'Princess'],
    [/\b(Heiress|Heir)\b/gi, 'Heir', 'Heiress'],
    [/\b(Lady|Lord)\b/gi, 'Lord', 'Lady'],
  ];

  // Match only the leading/title honorific phrases, avoiding mangling place names after "of "
  const ofIdx = trimmed.search(/\s+of\s+/i);
  const head = ofIdx >= 0 ? trimmed.slice(0, ofIdx) : trimmed;
  const tail = ofIdx >= 0 ? trimmed.slice(ofIdx) : '';

  let alignedHead = head;
  for (const [rx, maleForm, femForm] of pairs) {
    alignedHead = alignedHead.replace(rx, isFem ? femForm : maleForm);
  }
  return `${alignedHead}${tail}`;
}

/**
 * Derives a crisp 2-word Archetype Headline, 1-line Behavioral Quirk, and spoken Voice Quote
 * directly from V17_TRAIT_DB aiWeights + char.aiArchetype + owned traits.
 */
export function getPersonalityProfile(char: Character): PersonalityProfile {
  const traits = collectAllCharacterTraits(char);
  const lowerSet = new Set(traits.map((t) => t.toLowerCase()));
  const seedBase = `${char.id}_${char.name}`;

  // Juvenile / Ward profile for young characters (< 15)
  if ((char.age ?? 18) < 15) {
    if (lowerSet.has('brave') || lowerSet.has('wrathful') || lowerSet.has('rowdy')) {
      return {
        headline: 'Fierce Youth',
        quirk: 'Prefers wooden practice swords in the bailey over Latin primers.',
        voiceQuote: '"Let the scribes keep their ink—give me a shield and a horse!"',
      };
    }
    if (lowerSet.has('shy') || lowerSet.has('pensive') || lowerSet.has('curious')) {
      return {
        headline: 'Quiet Ward',
        quirk: 'Watches elder courtiers from behind pillars and remembers every slight.',
        voiceQuote: '"People talk loudest when they forget a child is listening."',
      };
    }
    return {
      headline: 'Restless Heir',
      quirk: 'Tests tutors and stewards alike while growing into a noble name.',
      voiceQuote: '"Wait until I hold the seal—everything in this keep will answer to me."',
    };
  }

  const gravitasW = computeAIStrategyWeight(traits, 'SOVEREIGN_GRAVITAS');
  const rebellionW = computeAIStrategyWeight(traits, 'FACTION_REBELLION');
  const courtW = computeAIStrategyWeight(traits, 'COURT_PROXIMITY');
  const dynastyW = computeAIStrategyWeight(traits, 'ROMANCE_AND_DYNASTY');

  if (lowerSet.has('sadistic') || lowerSet.has('callous')) {
    if (lowerSet.has('greedy') || lowerSet.has('avaricious')) {
      return {
        headline: 'Rapacious Villain',
        quirk: 'Treats vassal petitions as coinage to be wrung dry.',
        voiceQuote: pickBySeed(
          [
            '"Mercy yields zero silver; fear keeps the ledger full."',
            '"Every weeping petitioner has another purse sewn into their cloak."',
          ],
          seedBase
        ),
      };
    }
    if (lowerSet.has('zealous') || lowerSet.has('high inquisitor')) {
      return {
        headline: 'Ruthless Zealot',
        quirk: 'Purges heresy and dissent with unblinking severity.',
        voiceQuote: pickBySeed(
          [
            '"Iron and ash cleanse what sermons cannot reach."',
            '"Doubt is a weed; pull it by the root or burn the field."',
          ],
          seedBase
        ),
      };
    }
    return {
      headline: 'Cruel Autocrat',
      quirk: 'Prefers chains and fear over negotiated loyalty.',
      voiceQuote: pickBySeed(
        [
          '"Let them tremble first; devotion can follow in the dark."',
          '"A soft hand invites knives; an iron boot keeps the floor clean."',
        ],
        seedBase
      ),
    };
  }

  if (lowerSet.has('deceitful') || lowerSet.has('elusive shadow') || lowerSet.has('schemer')) {
    return {
      headline: rebellionW >= 1.1 ? 'Shadow Conspirator' : 'Whispering Viper',
      quirk: 'Never states their true design until every pawn is placed.',
      voiceQuote: pickBySeed(
        [
          '"Two sealed letters settle what ten thousand lances cannot."',
          '"Smile warmly at the banquet, and count the doors behind their backs."',
          '"Everyone in this hall hides a price; one only needs the right whisper."',
        ],
        seedBase
      ),
    };
  }

  if (
    lowerSet.has('brave') &&
    (lowerSet.has('brilliant strategist') || lowerSet.has('skilled tactician') || lowerSet.has('calm'))
  ) {
    return {
      headline: 'Stoic Strategist',
      quirk: 'Leads from the front banner while keeping ice-cold tactical discipline.',
      voiceQuote: pickBySeed(
        [
          '"Hold the ford till dusk; panic breaks armies faster than iron."',
          '"Measure the ground before drawing steel, and victory is half won."',
        ],
        seedBase
      ),
    };
  }

  if (lowerSet.has('zealous') || lowerSet.has('theologian') || lowerSet.has('high inquisitor')) {
    return {
      headline: lowerSet.has('compassionate') ? 'Pious Shepherd' : 'Zealous Inquisitor',
      quirk: 'Measures every treaty and tax against sacred scripture.',
      voiceQuote: pickBySeed(
        [
          '"A realm built without the blessing of Heaven stands on sand."',
          '"No earthly crown outranks the covenant sworn before the altar."',
        ],
        seedBase
      ),
    };
  }

  if (lowerSet.has('greedy') || lowerSet.has('midas touched') || lowerSet.has('avaricious')) {
    return {
      headline: 'Gilded Broker',
      quirk: 'Prices every oath, caravan charter, and ransom to the last groat.',
      voiceQuote: pickBySeed(
        [
          '"Steel rusts and oaths fade; pure silver alone obeys every age."',
          '"Friendship is charming, yet a signed bond pays interest through winter."',
        ],
        seedBase
      ),
    };
  }

  if (lowerSet.has('just') && (lowerSet.has('compassionate') || lowerSet.has('honorable') || lowerSet.has('honest'))) {
    return {
      headline: 'Righteous Sovereign',
      quirk: 'Binds their own house to the same charter as the humblest bailiff.',
      voiceQuote: pickBySeed(
        [
          '"Law that spares the strong is no law—it is merely a truce."',
          '"Keep faith with the commons, and no usurper will ever sleep soundly."',
        ],
        seedBase
      ),
    };
  }

  if (lowerSet.has('lustful') || lowerSet.has('hedonist') || lowerSet.has('seductive')) {
    return {
      headline: lowerSet.has('gregarious') ? 'Velvet Libertine' : 'Passionate Sybarite',
      quirk: 'Trades dry council ledgers for spiced wine, silk curtains, and late-night trysts.',
      voiceQuote: pickBySeed(
        [
          '"Crowns grow heavy by noon; only midnight whispers make them worth bearing."',
          '"Why hoard vintage in the cellar when tonight’s candles still burn?"',
          '"A stolen kiss behind velvet drapes wins more allies than a cold decree."',
        ],
        seedBase
      ),
    };
  }

  if (lowerSet.has('drunkard') || lowerSet.has('gluttonous')) {
    return {
      headline: 'Riotous Reveler',
      quirk: 'Measures every treaty by the richness of the banquet and depth of the cask.',
      voiceQuote: pickBySeed(
        [
          '"Fill the flagon again—tomorrow’s troubles can wait for tomorrow’s sun."',
          '"A lean table breeds sour councilors; bring out the boar and spiced ale!"',
        ],
        seedBase
      ),
    };
  }

  if (lowerSet.has('vengeful') || lowerSet.has('wrathful') || char.aiArchetype === 'Warmonger Vanguard') {
    return {
      headline: lowerSet.has('vengeful') ? 'Relentless Avenger' : 'Iron Warlord',
      quirk: lowerSet.has('vengeful')
        ? 'Keeps every insult etched in memory until repaid with interest.'
        : 'Answers diplomatic slights with mustered horns and drawn gauntlets.',
      voiceQuote: pickBySeed(
        [
          '"Send heralds if you like, so long as the vanguard rides behind them."',
          '"We forgive nothing, forget nothing, and collect every debt in iron."',
        ],
        seedBase
      ),
    };
  }

  if (lowerSet.has('paranoid') || char.aiArchetype === 'Craven Sycophant') {
    return {
      headline: 'Watchful Fox',
      quirk: 'Checks every wine cup twice and trusts no unsealed parchment.',
      voiceQuote: pickBySeed(
        [
          '"Every smiling cousin is a dagger waiting for a corridor."',
          '"Trust is a lantern held by someone hoping to blind you."',
        ],
        seedBase
      ),
    };
  }

  if (lowerSet.has('ambitious')) {
    return {
      headline: 'Restless Climber',
      quirk: 'Eyes higher titles, richer marches, and every vacant seat at court.',
      voiceQuote: pickBySeed(
        [
          '"Contentment is the virtue of men born too timid to reach for a crown."',
          '"Give me a county today, and by winter I will bargain for a duchy."',
        ],
        seedBase
      ),
    };
  }

  if (lowerSet.has('scholar') || lowerSet.has('mastermind philosopher') || char.aiArchetype === 'Scholarly Hermit') {
    return {
      headline: 'Cloistered Sage',
      quirk: 'Finds greater clarity in old chronicles than in court banquets.',
      voiceQuote: pickBySeed(
        [
          '"Chronicles remember what kings built, not the wine they spilled."',
          '"Every crisis in this council happened twice before—had anyone read the annals."',
        ],
        seedBase
      ),
    };
  }

  if (lowerSet.has('compassionate') || lowerSet.has('generous') || lowerSet.has('forgiving')) {
    return {
      headline: 'Merciful Steward',
      quirk: 'Answers bitterness with open granaries and quiet clemency.',
      voiceQuote: pickBySeed(
        [
          '"A pardon given at the right hour binds a house tighter than chains."',
          '"Bread shared in winter buys loyalty no gold can purchase in spring."',
        ],
        seedBase
      ),
    };
  }

  if (dynastyW >= 1.25 || lowerSet.has('gregarious') || lowerSet.has('poet')) {
    return {
      headline: 'Courtly Luminary',
      quirk: 'Turns feasts, tournaments, and marriage pacts into soft power.',
      voiceQuote: pickBySeed(
        [
          '"Songs outlive fortresses, and loyalty grows warmest round the table."',
          '"A well-placed toast achieves what three garrisons cannot."',
        ],
        seedBase
      ),
    };
  }

  if (gravitasW >= 1.25 && courtW >= 1.1) {
    return {
      headline: 'August Statesman',
      quirk: 'Commands council chambers through ancestral dignity and precedent.',
      voiceQuote: pickBySeed(
        [
          '"Speak plainly before the dais, and honor the ancient seals."',
          '"Tradition is the anchor that keeps a realm whole in tempestuous times."',
        ],
        seedBase
      ),
    };
  }

  if (char.aiArchetype === 'Benevolent Builder') {
    return {
      headline: 'Civic Architect',
      quirk: 'Invests crown surpluses into granaries, stone bridges, and guilds.',
      voiceQuote: '"A full granary silences ten rebellions before a sword is drawn."',
    };
  }

  if (char.aiArchetype === 'Tragic Romantic') {
    return {
      headline: 'Melancholic Idealist',
      quirk: 'Carries sworn oaths and old heartbreaks heavier than crown gold.',
      voiceQuote: '"Even if fortune betrays us, our house will not betray its word."',
    };
  }

  if (lowerSet.has('shy')) {
    return {
      headline: 'Guarded Recluse',
      quirk: 'Prefers quiet solars and written dispatches over crowded banquet halls.',
      voiceQuote: '"Write what you ask of me; the noise of court clarifies nothing."',
    };
  }

  return {
    headline: 'Measured Regent',
    quirk: 'Weighs counsel carefully before committing seal or steel.',
    voiceQuote: pickBySeed(
      [
        '"A crown is kept by balance, not by noise."',
        '"Steady ledgers and watchful borders outlast every sudden storm."',
      ],
      seedBase
    ),
  };
}

/**
 * Produces itemized OpinionFactor[] receipts explaining exactly why `observer` feels as they do toward `target`.
 */
export function computeOpinionBreakdown(
  observer: Character,
  target: Character,
  world: WorldState
): { total: number; factors: OpinionFactor[] } {
  if (observer.id === target.id) {
    return { total: 100, factors: [{ label: 'Self-regard', value: 100 }] };
  }

  const factors: OpinionFactor[] = [];
  const tObs = collectAllCharacterTraits(observer);
  const tTgt = collectAllCharacterTraits(target);
  const obsLower = new Map(tObs.map((t) => [t.toLowerCase(), t]));
  const tgtLower = new Map(tTgt.map((t) => [t.toLowerCase(), t]));

  // Shared traits
  let sharedCount = 0;
  for (const [k, label] of obsLower.entries()) {
    if (tgtLower.has(k) && sharedCount < 3) {
      if (k === 'ambitious') {
        factors.push({ label: 'Both Ambitious (Rival Sparks)', value: -14 });
      } else {
        factors.push({ label: `Both ${label}`, value: 10 });
      }
      sharedCount++;
    }
  }

  // Opposite trait clashes
  let oppCount = 0;
  for (const [a, b] of OPPOSITE_PAIRS_FOR_RECEIPTS) {
    if (oppCount >= 3) break;
    const al = a.toLowerCase();
    const bl = b.toLowerCase();
    if (obsLower.has(al) && tgtLower.has(bl)) {
      factors.push({ label: `${a} vs. ${b}`, value: -18 });
      oppCount++;
    } else if (obsLower.has(bl) && tgtLower.has(al)) {
      factors.push({ label: `${b} vs. ${a}`, value: -18 });
      oppCount++;
    }
  }

  // Dynastic & intimate ties (strictly sanitized to avoid "House Lowborn" / "House Guildhouse")
  const obsHouse = sanitizeHouseName(observer.houseName);
  const tgtHouse = sanitizeHouseName(target.houseName);
  if (
    obsHouse &&
    tgtHouse &&
    obsHouse.toLowerCase() === tgtHouse.toLowerCase()
  ) {
    const isCivic = /^(Guildhouse|Syndicate|Yeomanry of|Order of|League of)\b/i.test(obsHouse);
    factors.push({
      label: isCivic ? `Same Order (${obsHouse})` : `Same Dynasty (House ${obsHouse})`,
      value: isCivic ? 12 : 16,
    });
  }

  if (observer.spouseId === target.id) {
    factors.push({ label: 'Wedded Spouse', value: 30 });
  }
  if (observer.loverId === target.id || observer.trueLoveId === target.id) {
    factors.push({ label: 'Beloved / Romantic Bond', value: 35 });
  }
  if (observer.friendId === target.id) {
    factors.push({ label: 'Sworn Friend', value: 35 });
  }
  if (observer.rivalId === target.id) {
    factors.push({ label: 'Declared Mortal Rival', value: -60 });
  }

  // Active blackmail hooks held by target over observer
  const heldHooks = (observer.hooksOnMe || []).filter((h) => h.holderId === target.id);
  if (heldHooks.length > 0) {
    factors.push({
      label: `Holds Leverage (${heldHooks[0].reason})`,
      value: -16,
    });
  }

  // Target trait prestige / dread / moral modifiers
  if (tgtLower.has('drunkard') && obsLower.has('temperate')) {
    factors.push({ label: 'Temperate Distaste for Drunkard', value: -12 });
  }
  if ((tgtLower.has('lustful') || tgtLower.has('hedonist')) && obsLower.has('zealous') && !obsLower.has('lustful')) {
    factors.push({ label: 'Pious Disapproval of Libertine Ways', value: -12 });
  }
  if (
    (tgtLower.has('kinslayer') || target.epithet === 'the Kin-Slayer') &&
    !obsLower.has('callous') &&
    !obsLower.has('sadistic')
  ) {
    factors.push({ label: 'Revulsion at Kin-Slaying', value: -30 });
  }

  // Recorded grudges matching target
  const matchingGrudges = (observer.grudges || []).filter(
    (g) => g.targetId === target.id || g.reason.toLowerCase().includes(target.name.toLowerCase())
  );
  for (const g of matchingGrudges.slice(0, 3)) {
    factors.push({ label: `Grudge: ${g.reason}`, value: g.value });
  }

  // Recorded memories mentioning target
  const matchingMemories = (observer.memories || []).filter((m) => m.otherCharacterId === target.id);
  for (const mem of matchingMemories.slice(0, 3)) {
    const val =
      mem.type === 'joy' || mem.type === 'pride'
        ? 15
        : mem.type === 'vendetta'
        ? -28
        : mem.type === 'grief' || mem.type === 'trauma'
        ? -20
        : 0;
    if (val !== 0) {
      factors.push({ label: `Memory: ${mem.label}`, value: val });
    }
  }

  // Realm war / alliance modifier
  if (observer.realmId && target.realmId && observer.realmId !== target.realmId) {
    const atWar = (world.activeWars || []).some(
      (war) =>
        (war.attackerRealmId === observer.realmId && war.defenderRealmId === target.realmId) ||
        (war.defenderRealmId === observer.realmId && war.attackerRealmId === target.realmId)
    );
    if (atWar) {
      factors.push({ label: 'Realms at Open War', value: -45 });
    } else {
      const obsRealm = world.realms.find((r) => r.id === observer.realmId);
      if (obsRealm?.alliedRealmIds?.includes(target.realmId)) {
        factors.push({ label: 'Allied Realms', value: 18 });
      }
    }
  }

  // Reconcile against stored raw opinion value if drifted
  const rawStored = observer.opinions?.[target.id];
  const itemizedSum = factors.reduce((s, f) => s + f.value, 0);
  if (typeof rawStored === 'number' && Math.abs(rawStored - itemizedSum) >= 4) {
    factors.push({
      label: 'Deeds, Rumors & Court History',
      value: Math.round(rawStored - itemizedSum),
    });
  }

  const total = clamp(
    typeof rawStored === 'number' ? Math.round(rawStored) : Math.round(itemizedSum),
    -100,
    100
  );
  return { total, factors };
}

export function recordCharacterMemory(
  char: Character | undefined,
  memory: Omit<CharacterMemory, 'id'> & { id?: string }
): void {
  if (!char) return;
  if (!char.memories) char.memories = [];
  const suffix = deterministicHash(`${char.id}_${memory.year}_${memory.label}`).toString(36).slice(0, 5);
  const id =
    memory.id ||
    `mem_${memory.year}_${memory.type}_${char.memories.length}_${suffix}`;
  const duplicate = char.memories.some(
    (m) => m.year === memory.year && m.label.toLowerCase() === memory.label.toLowerCase()
  );
  if (duplicate) return;
  char.memories.unshift({
    id,
    year: memory.year,
    type: memory.type,
    label: sanitizeChronicleText(memory.label),
    detail: sanitizeChronicleText(memory.detail),
    otherCharacterId: memory.otherCharacterId,
    otherCharacterName: memory.otherCharacterName,
    opinionDelta: memory.opinionDelta,
  });
  if (char.memories.length > 16) {
    char.memories = char.memories.slice(0, 16);
  }
}

/**
 * Ensures 1–3 deterministic Skill Passions (🔥 = 1.75×, 🔥🔥 = 2.5×) on a character.
 */
export function ensureCharacterPassions(
  char: Character
): Partial<Record<SkillPassionKey, SkillPassionTier>> {
  if (char.skillPassions && Object.keys(char.skillPassions).length > 0) {
    return char.skillPassions;
  }

  const h = deterministicHash(char.id + '_' + char.name);
  const baseBySkill: Record<SkillPassionKey, number> = {
    diplomacy: (char.baseDiplomacy || 8) + (char.childhoodFocus === 'diplomacy' ? 5 : 0),
    martial: (char.baseMartial || 8) + (char.childhoodFocus === 'martial' ? 5 : 0),
    stewardship: (char.baseStewardship || 8) + (char.childhoodFocus === 'stewardship' ? 5 : 0),
    intrigue: (char.baseIntrigue || 8) + (char.childhoodFocus === 'intrigue' ? 5 : 0),
    learning: (char.baseLearning || 8) + (char.childhoodFocus === 'learning' ? 5 : 0),
    prowess:
      (char.baseProwess || 6) +
      (char.role === 'Court Champion' || char.role === 'Hedge Knight' ? 6 : 0),
  };

  const lowerTraits = new Set(collectAllCharacterTraits(char).map((t) => t.toLowerCase()));
  if (lowerTraits.has('brave') || lowerTraits.has('wrathful') || lowerTraits.has('hastiluder')) {
    baseBySkill.prowess += 3;
    baseBySkill.martial += 2;
  }
  if (lowerTraits.has('deceitful') || lowerTraits.has('paranoid') || lowerTraits.has('schemer')) {
    baseBySkill.intrigue += 4;
  }
  if (lowerTraits.has('scholar') || lowerTraits.has('theologian') || lowerTraits.has('poet')) {
    baseBySkill.learning += 4;
  }
  if (lowerTraits.has('greedy') || lowerTraits.has('architect') || lowerTraits.has('diligent')) {
    baseBySkill.stewardship += 3;
  }
  if (lowerTraits.has('gregarious') || lowerTraits.has('diplomat') || lowerTraits.has('just') || lowerTraits.has('lustful')) {
    baseBySkill.diplomacy += 3;
  }

  const scored = SKILL_KEYS.map((key) => ({ key, score: baseBySkill[key] }));
  scored.sort((a, b) => b.score - a.score);

  const count = 1 + (h % 3); // 1 to 3 passions
  const passions: Partial<Record<SkillPassionKey, SkillPassionTier>> = {};

  for (let i = 0; i < count && i < scored.length; i++) {
    // Bias secondary passions toward the top 4 strengths rather than the lowest dump skill
    const windowSize = Math.min(scored.length - 1, 3);
    const rawIdx = i === 0 ? 0 : 1 + ((h >>> (i * 3)) % windowSize);
    const safeIdx = clamp(rawIdx, 0, scored.length - 1);
    let pickKey = scored[safeIdx]?.key ?? scored[0].key;
    if (passions[pickKey]) {
      const fallback = scored.find((s) => !passions[s.key]);
      if (fallback) pickKey = fallback.key;
    }
    passions[pickKey] = i === 0 && h % 5 <= 2 ? 2 : 1;
  }

  char.skillPassions = passions;
  return passions;
}

export function getSkillPassionMultiplier(char: Character, key: SkillPassionKey): number {
  const tier = ensureCharacterPassions(char)[key];
  if (tier === 2) return 2.5;
  if (tier === 1) return 1.75;
  return 1.0;
}

export function doesRoleMatchPassion(
  char: Character
): { matched: boolean; key?: SkillPassionKey; tier?: SkillPassionTier } {
  const passions = ensureCharacterPassions(char);
  const officeKeys = OFFICE_TO_PASSION_KEYS[char.role] || [];
  for (const k of officeKeys) {
    const tier = passions[k];
    if (tier) return { matched: true, key: k, tier };
  }
  return { matched: false };
}

/**
 * Evaluates trait-filtered MoodThought[] (capped at 14) and maps net mood strain directly
 * onto existing char.stress (0..300) and char.stressLevel (0|1|2|3).
 * Preserves externally injected thoughts (such as tavern dry-cellar alerts) while refreshing managed ones.
 * Optionally triggers Low-Stress Sovereign Inspirations when char.stress <= 15.
 */
export function refreshCharacterMoodAndStress(
  char: Character,
  world: WorldState,
  options?: { triggerInspirations?: boolean; applyStressShift?: boolean }
): MoodThought[] {
  if (char.isAlive === false) return [];
  ensureCharacterPassions(char);

  const traits = collectAllCharacterTraits(char);
  const lowerTraits = new Set(traits.map((t) => t.toLowerCase()));
  const thoughts: MoodThought[] = [];

  const realm = world.realms?.find((r) => r.id === char.realmId);
  const homeBurg =
    (char.homeBurgId && world.burgs?.find((b) => b.id === char.homeBurgId)) ||
    world.burgs?.find((b) => b.ownerId === char.id) ||
    world.burgs?.find((b) => b.id === realm?.capitalBurgId) ||
    world.burgs?.find((b) => b.stateId === char.realmId);

  const burgMarkets = world.economy?.burgMarkets || world.burgMarkets || {};
  const homeMarket = homeBurg ? burgMarkets[homeBurg.id] : undefined;
  const stockOf = (good: string): number =>
    (homeMarket?.markets as Record<string, { stockpile?: number }> | undefined)?.[good]?.stockpile ?? 0;

  // 1. Rank Expectations & Luxury Fulfillment in Home/Capital BurgMarket
  const isMonarch = Boolean(realm && realm.rulerId === char.id) || char.role === 'Monarch';
  const rankBasePressure = isMonarch
    ? 25
    : char.titleTier === 'Duke' || char.role === 'Vassal Duke'
    ? 12
    : char.titleTier === 'Count' || char.role === 'Vassal Count'
    ? 4
    : -10;

  const luxuryGoods = ['Wine', 'Tapestries', 'Jewelry & Regalia', 'Fine Saffron'] as const;
  const stockedLuxuries = luxuryGoods.filter((g) => stockOf(g) >= 3);
  if (isMonarch || char.titleTier === 'Duke') {
    if (stockedLuxuries.length >= 3) {
      thoughts.push({
        id: 'rank_luxury_satisfied',
        label: `Splendid Court Table (${stockedLuxuries.slice(0, 3).join(', ')})`,
        source: homeBurg?.name || 'Capital Market',
        stressDelta: lowerTraits.has('greedy') || lowerTraits.has('arrogant') ? -22 : -18,
        tone: 'positive',
        category: 'Rank',
      });
    } else if (stockedLuxuries.length === 0 && homeMarket) {
      thoughts.push({
        id: 'rank_luxury_unmet',
        label: 'Unbecoming Court Scarcity (Wine/Tapestries/Regalia/Saffron short)',
        source: homeBurg?.name || 'Capital Market',
        stressDelta: rankBasePressure,
        tone: 'negative',
        category: 'Rank',
      });
    } else {
      thoughts.push({
        id: 'rank_expectation_base',
        label: `${isMonarch ? 'Sovereign' : 'Ducal'} Dignity Pressure`,
        source: `${char.titleTier || char.role} Rank`,
        stressDelta: Math.round(rankBasePressure * (stockedLuxuries.length >= 1 ? 0.45 : 0.85)),
        tone: 'mixed',
        category: 'Rank',
      });
    }
  } else if (rankBasePressure < 0) {
    thoughts.push({
      id: 'modest_rank_ease',
      label: 'Lighter Household Expectations',
      source: char.titleTier || char.role,
      stressDelta: rankBasePressure,
      tone: 'positive',
      category: 'Rank',
    });
  }

  // 2. Economy Shocks: Famine (filtered by Gluttonous / Temperate)
  if (homeBurg && (homeBurg.foodSecurity === 'FAMINE' || homeBurg.isStarving)) {
    const famineStress =
      lowerTraits.has('gluttonous') || lowerTraits.has('comfort eater')
        ? 65
        : lowerTraits.has('temperate')
        ? 12
        : 35;
    thoughts.push({
      id: 'market_famine_shock',
      label: `Famine Stalks ${homeBurg.name}`,
      source: lowerTraits.has('gluttonous')
        ? 'Gluttonous dread of bare boards'
        : lowerTraits.has('temperate')
        ? 'Temperate restraint eases hunger'
        : 'Grain shortage',
      stressDelta: famineStress,
      tone: 'negative',
      category: 'Market',
    });
  }

  // 3. Winter Fuel & Fur Deficit (0 stress if Winter Soldier / Whole of Body)
  if (world.currentSeason === 'Winter' && homeMarket) {
    const fuelDeficit = stockOf('Coal') < 4 && stockOf('Timber') < 6 && stockOf('Furs') < 3;
    if (fuelDeficit) {
      const immuneToFrost = lowerTraits.has('winter soldier') || lowerTraits.has('whole of body');
      thoughts.push({
        id: 'winter_fuel_shock',
        label: immuneToFrost ? 'Hardened Against Winter Frost' : `Bitter Frost & Coal/Furs Shortage`,
        source: homeBurg?.name || 'Winter Hearth',
        stressDelta: immuneToFrost ? 0 : 28,
        tone: immuneToFrost ? 'positive' : 'negative',
        category: 'Market',
      });
    }
  }

  // 4. Apothecary Remedies Halving Chronic Wounds / Illness Stress
  const chronicAilments = [
    'Wounded',
    'Severely Injured',
    'Maimed',
    'Brutally Maimed',
    'Ill',
    'Leprous',
    'Infirm',
  ].filter((a) => lowerTraits.has(a.toLowerCase()));
  if (chronicAilments.length > 0) {
    const hasApothecary = stockOf('Apothecary Remedies') >= 2;
    const rawPain = chronicAilments.length * 16;
    const finalPain = hasApothecary ? Math.round(rawPain * 0.5) : rawPain;
    thoughts.push({
      id: 'chronic_health_pain',
      label: hasApothecary
        ? `${chronicAilments[0]} Soothed by Apothecary Remedies`
        : `Untreated Pain (${chronicAilments[0]})`,
      source: hasApothecary ? 'Apothecary Care (-50%)' : 'Physical Affliction',
      stressDelta: finalPain,
      tone: 'negative',
      category: 'Health',
    });
  }

  // 5. Skill Passion Office Fulfillment (-15 Stress)
  const passionFit = doesRoleMatchPassion(char);
  if (passionFit.matched && passionFit.key) {
    const flames = passionFit.tier === 2 ? '🔥🔥' : '🔥';
    thoughts.push({
      id: 'passion_office_fulfillment',
      label: `${flames} Thriving in ${char.role} Office (${passionFit.key})`,
      source: 'Skill Passion',
      stressDelta: -15,
      tone: 'positive',
      category: 'Passion',
    });
  }

  // 6. Courtly Bonds, Imprisonment, Blackmail, Debt, Grief & Traits
  if (char.isImprisoned) {
    const dungeonPain = lowerTraits.has('patient') || lowerTraits.has('calm') ? 18 : 34;
    thoughts.push({
      id: 'court_imprisoned_strain',
      label: 'Confined Behind Iron Bars',
      source: 'Imprisonment',
      stressDelta: dungeonPain,
      tone: 'negative',
      category: 'Court',
    });
  }

  if ((char.hooksOnMe?.length || 0) > 0) {
    const hookStress = Math.min(28, (char.hooksOnMe?.length || 0) * 10);
    thoughts.push({
      id: 'court_blackmail_dread',
      label: `Compromised by Blackmail (${char.hooksOnMe?.length})`,
      source: char.hooksOnMe?.[0]?.holderName || 'Court Leverage',
      stressDelta: hookStress,
      tone: 'negative',
      category: 'Court',
    });
  }

  if ((char.treasury ?? 0) < 0) {
    const debtStress = lowerTraits.has('greedy') ? 26 : 14;
    thoughts.push({
      id: 'court_treasury_ruin',
      label: 'Insolvent Personal Purse',
      source: 'Creditors & Debts',
      stressDelta: debtStress,
      tone: 'negative',
      category: 'Market',
    });
  }

  const recentGrief = (char.memories || []).find(
    (m) => (m.type === 'grief' || m.type === 'trauma') && world.currentYear - m.year <= 2
  );
  if (recentGrief) {
    thoughts.push({
      id: 'court_recent_grief',
      label: `Haunted by ${recentGrief.label}`,
      source: `Year ${recentGrief.year}`,
      stressDelta: lowerTraits.has('callous') ? 5 : 16,
      tone: 'negative',
      category: 'Court',
    });
  }

  if (char.rivalId) {
    thoughts.push({
      id: 'court_active_rival',
      label: lowerTraits.has('paranoid') ? 'Shadow of Rival Conspiracies' : 'Ongoing Court Rivalry',
      source: 'Court Intrigue',
      stressDelta: lowerTraits.has('paranoid') ? 18 : 11,
      tone: 'negative',
      category: 'Court',
    });
  }
  if (lowerTraits.has('calm') || lowerTraits.has('content')) {
    thoughts.push({
      id: 'trait_equanimity',
      label: 'Inner Equanimity',
      source: lowerTraits.has('calm') ? 'Calm' : 'Content',
      stressDelta: -12,
      tone: 'positive',
      category: 'Court',
    });
  }
  if (char.friendId || char.trueLoveId || char.loverId) {
    thoughts.push({
      id: 'court_trusted_bond',
      label: char.trueLoveId || char.loverId ? 'Solace in Intimate Affection' : 'Steadfast Friendship',
      source: 'Personal Bond',
      stressDelta: -10,
      tone: 'positive',
      category: 'Court',
    });
  }
  if (lowerTraits.has('ambitious') && char.titleTier === 'Commoner' && !isMonarch) {
    thoughts.push({
      id: 'court_ambition_restless',
      label: 'Restless Hunger for Titles & Land',
      source: 'Ambitious',
      stressDelta: 12,
      tone: 'negative',
      category: 'Rank',
    });
  }
  if (
    (lowerTraits.has('lustful') || lowerTraits.has('hedonist')) &&
    (char.loverId || char.trueLoveId || char.spouseId)
  ) {
    thoughts.push({
      id: 'court_sensual_indulgence',
      label: 'Warm Nights & Sated Desires',
      source: 'Sensual Bond',
      stressDelta: -8,
      tone: 'positive',
      category: 'Court',
    });
  }

  if (
    realm &&
    (world.activeWars || []).some(
      (w) => w.attackerRealmId === realm.id || w.defenderRealmId === realm.id
    )
  ) {
    const warStress =
      lowerTraits.has('brave') || lowerTraits.has('aggressive attacker')
        ? 4
        : lowerTraits.has('craven')
        ? 24
        : 12;
    thoughts.push({
      id: 'realm_at_war',
      label: lowerTraits.has('craven') ? 'Dread of Field Campaigns' : 'Weight of Wartime Command',
      source: 'Active War',
      stressDelta: warStress,
      tone: warStress > 6 ? 'negative' : 'mixed',
      category: 'War',
    });
  }

  // Preserve external event thoughts (e.g. dry_cellars_*, tournament, tavern) alongside managed thoughts
  const externalThoughts = (char.activeThoughts || []).filter(
    (t) => !MANAGED_THOUGHT_IDS.has(t.id)
  );
  const combinedThoughts = [...thoughts, ...externalThoughts].slice(0, 14);

  // Filter any V17 STRESS_RESIST hook scaling
  const v17StressMods = traits
    .map((t) => getV17Trait(t)?.hooks?.STRESS_RESIST)
    .filter((v): v is number => typeof v === 'number');
  const stressResistMult =
    v17StressMods.length > 0
      ? Math.max(0.5, 2 - v17StressMods.reduce((a, b) => a * b, 1))
      : 1.0;

  const netThoughtDelta = Math.round(
    combinedThoughts.reduce(
      (s, t) => s + (t.stressDelta > 0 ? t.stressDelta * stressResistMult : t.stressDelta),
      0
    )
  );

  char.activeThoughts = combinedThoughts;

  if (options?.applyStressShift) {
    // Gently pull char.stress toward natural equilibrium + acute shocks while staying strictly within 0..300
    const nextStress = clamp(Math.round((char.stress || 0) + netThoughtDelta * 0.28), 0, 300);
    char.stress = nextStress;
  } else {
    char.stress = clamp(Math.round(char.stress || 0), 0, 300);
  }
  char.stressLevel =
    char.stress >= 200 ? 3 : char.stress >= 100 ? 2 : char.stress >= 50 ? 1 : 0;

  // 7. High-Fulfillment Sovereign Inspiration (char.stress <= 15)
  if (
    options?.triggerInspirations &&
    isMonarch &&
    realm &&
    char.stress <= 15 &&
    (char.lastInspirationYear === undefined || world.currentYear - char.lastInspirationYear >= 4)
  ) {
    const roll = deterministicHash(`${char.id}_${world.currentYear}_insp`) % 3;
    char.lastInspirationYear = world.currentYear;
    if (!world.history) world.history = [];

    if (roll === 0) {
      const gain = 65;
      const prevT = realm.treasury || 0;
      realm.treasury = Math.round((prevT + gain) * 10) / 10;
      const actualGain = Math.round((realm.treasury - prevT) * 10) / 10;
      if (actualGain > 0) {
        recordRealmBudgetExtra(realm, world, 'customsTariffs', actualGain);
      }
      if (homeBurg) {
        homeBurg.tradeVolume = Math.round((homeBurg.tradeVolume || 40) + 18);
      }
      recordCharacterMemory(char, {
        year: world.currentYear,
        type: 'pride',
        label: 'Sovereign Trade Inspiration',
        detail: `Serene clarity inspired a royal merchant charter in ${homeBurg?.name || realm.name} (+${gain}g).`,
      });
      pushHistoricalEvent(world, {
        id: makeUniqueId(`hist_insp_trade_${char.id}_${world.currentYear}`),
        year: world.currentYear,
        title: `Sovereign Inspiration: Royal Trade Charter`,
        category: 'Diplomacy',
        description: sanitizeChronicleText(
          `With a clear mind (Stress ${char.stress}/300), ${formatCharacterDisplayName(char)} chartered a prosperous trade caravan ring through ${homeBurg?.name || realm.name} (+${gain}g).`
        ),
        primaryActorId: char.id,
        realmId: realm.id,
      });
    } else if (roll === 1) {
      char.inspirationDiscountPct = 25;
      recordCharacterMemory(char, {
        year: world.currentYear,
        type: 'pride',
        label: 'Martial Quartermaster Reform',
        detail: `Streamlined musters cut professional regiment recruitment costs by 25%.`,
      });
      const drillTitles = [
        'Quartermaster Drill',
        'Supply-Train Charter',
        'Garrison Muster Ledger',
        'Arsenal Standardization',
        'Marching-Pack Reform',
        'Baggage-Wagon Ordinance',
      ];
      const dTitle = drillTitles[(char.id.length + (world.currentYear || 1042) + (char.baseMartial || 0)) % drillTitles.length];
      pushHistoricalEvent(world, {
        id: makeUniqueId(`hist_insp_arms_${char.id}_${world.currentYear}`),
        year: world.currentYear,
        title: `Sovereign Inspiration: ${dTitle}`,
        category: 'War & Conquest',
        description: sanitizeChronicleText(
          `${formatCharacterDisplayName(char)} devised an efficient muster table, cutting next regiment recruitment costs by 25%.`
        ),
        primaryActorId: char.id,
        realmId: realm.id,
      });
    } else {
      char.prestige = (char.prestige || 0) + 40;
      recordCharacterMemory(char, {
        year: world.currentYear,
        type: 'joy',
        label: 'Patron of a Crown Masterwork',
        detail: `Commissioned an enduring chronicle & illuminated regalia (+40 Prestige).`,
      });
      pushHistoricalEvent(world, {
        id: makeUniqueId(`hist_insp_art_${char.id}_${world.currentYear}`),
        year: world.currentYear,
        title: `Sovereign Inspiration: Royal Masterwork`,
        category: 'Dynastic Drama',
        description: sanitizeChronicleText(
          `${formatCharacterDisplayName(char)} endowed an illuminated chronicle & masterwork regalia in ${realm.name} (+40 Prestige).`
        ),
        primaryActorId: char.id,
        realmId: realm.id,
      });
    }
  }

  return char.activeThoughts;
}

export type EpithetTrigger =
  | 'one_eyed'
  | 'scarred'
  | 'kinslayer'
  | 'siege_victor'
  | 'bankruptcy'
  | 'plague_survivor'
  | 'spymaster'
  | 'lawgiver'
  | 'pious'
  | 'tourney'
  | 'king_slayer'
  | 'gatekeeper'
  | 'hare'
  | 'scourge'
  | 'seducer'
  | 'duelist'
  | 'builder'
  | 'peacemaker'
  | 'scholar'
  | 'reveler';

const EPITHET_VARIANT_POOLS: Record<EpithetTrigger, readonly string[]> = {
  one_eyed: [
    'the One-Eyed',
    'Half-Sight',
    'the Cyclops',
    'of the Black Patch',
    'Glass-Eye',
    'the Blind-Side',
    'the Watchful',
    'Ravens-Eye',
    'the Grim-Eyed',
    'Single-Gaze',
  ],
  scarred: [
    'the Scarred',
    'Iron-Brow',
    'the Cleft-Cheek',
    'Battle-Marked',
    'of the Red Seam',
    'Grey-Scar',
    'the Twice-Struck',
    'the Grim-Visaged',
    'the Sundered',
    'Steel-Bitten',
  ],
  kinslayer: [
    'the Kin-Slayer',
    'the Fratricide',
    'Blood-Cursed',
    'of the Red Hearth',
    'the Hearth-Breaker',
    'the Accursed',
    'Blood-Handed',
    'the Oath-Blighted',
  ],
  siege_victor: [
    'the Siege-Breaker',
    'Wall-Shatterer',
    'Gate-Render',
    'Bastion-Bane',
    'the Battering Ram',
    'Stone-Breaker',
    'Tower-Feller',
    'the Stormer',
    'Iron-Trench',
    'Keep-Crusher',
  ],
  bankruptcy: [
    'the Penniless',
    'Empty-Coffers',
    'the Debt-Crowned',
    'Copper-Crown',
    'the Ruined',
    'Lack-Gold',
    'the Spendthrift',
    'Hollow-Purse',
    'the Beggar-Lord',
    'of the Bare Vault',
  ],
  plague_survivor: [
    'the Undying',
    'Pale-Breathed',
    'Plague-Born',
    'the Spared',
    'Death-Cheater',
    'Ash-Lungs',
    'the Pale-Marked',
    'Grave-Spurned',
    'the Blight-Proof',
    'the Unclaimed',
  ],
  spymaster: [
    'the Spider',
    'the Whisperer',
    'Velvet-Dagger',
    'of the Hundred Ears',
    'the Shadow-Hand',
    'Night-Scribe',
    'the Rook',
    'Keyhole-Lord',
    'the Veiled',
    'the Quiet Blade',
  ],
  lawgiver: [
    'the Lawgiver',
    'the Codifier',
    'of the Iron Charter',
    'the Arbiter',
    'the Scales-Keeper',
    'the Justiciar',
    'the Upright',
    'the Charter-Maker',
    'the Fair-Handed',
    'of the High Assize',
  ],
  pious: [
    'the Pious',
    'the Confessor',
    'the Devout',
    'Candle-Bearer',
    'the Pilgrim-Lord',
    'the Anointed',
    'the Vesper-Kept',
    'the Penitent',
    'the Sanctified',
    'of the Hairshirt',
  ],
  tourney: [
    'of the Golden Lance',
    'the Tilt-Master',
    'the Unhorsed-None',
    'Silver-Spur',
    'the Lists-King',
    'Splinter-Lance',
    'the Laurel-Crowned',
    'the Pavise-Breaker',
    'of the Red Plume',
    'the Gallant',
  ],
  king_slayer: [
    'the King-Slayer',
    'Crown-Breaker',
    'the Regicide',
    'Throne-Feller',
    'Sceptre-Bane',
    'the Sovereign-Slayer',
    'Anointed-Bane',
    'the Crown-Reaver',
  ],
  gatekeeper: [
    'the Gatekeeper',
    'the Bulwark',
    'Shield of the Marches',
    'the Unyielding',
    'Wall-Warden',
    'the Iron-Gate',
    'Pass-Holder',
    'the Bastion',
    'the Steadfast',
    'the Warden',
  ],
  hare: [
    'the Hare',
    'Swift-Heel',
    'the Faint-Heart',
    'Turn-Cloak',
    'the Wind-Fleeing',
    'the Craven',
    'Fleet-Foot',
    'the Pale-Spur',
    'the Shy-Blade',
    'the Retreat-Maker',
  ],
  scourge: [
    'the Scourge',
    'the Ash-Maker',
    'Torch-Bearer',
    'the Ravager',
    'Red-Winter',
    'the Dread',
    'Hearth-Burner',
    'the Ruin-Bringer',
    'the Black-Banner',
    'the Ruthless',
  ],
  seducer: [
    'the Heartbreaker',
    'the Silver-Tongued',
    'the Rose-Thief',
    'the Enchanting',
    'of the Silk Bower',
    'the Wanton',
    'the Charmer',
    'Sweet-Vow',
    'the Gallant-Rogue',
    'the Love-Struck',
  ],
  duelist: [
    'the Blade',
    'Steel-Hand',
    'the Red-Point',
    'Quick-Edge',
    'the Duelist',
    'Iron-Wrist',
    'the First-Blood',
    'the Unscathed',
    'Sword-Saint',
    'the Keen',
  ],
  builder: [
    'the Builder',
    'the Mason-Lord',
    'Stone-Raiser',
    'the Founder',
    'of the High Towers',
    'the Architect',
    'Bridge-Maker',
    'the Quarrier',
    'the Spire-Crowned',
    'the Steward-King',
  ],
  peacemaker: [
    'the Peacemaker',
    'the Olive-Crowned',
    'the Conciliator',
    'Truce-Weaver',
    'the Gentle',
    'the Accord-Keeper',
    'the Pacific',
    'the Mender',
    'the Calm',
    'the Covenant-Maker',
  ],
  scholar: [
    'the Wise',
    'the Chronicler',
    'the Learned',
    'Ink-Stained',
    'the Philosopher',
    'Star-Gazer',
    'the Polymath',
    'the Archivist',
    'the Sage',
    'of the Great Library',
  ],
  reveler: [
    'the Merry',
    'the Feast-Maker',
    'Golden-Cup',
    'the Jovial',
    'the Wine-Crowned',
    'Mirth-Bringer',
    'the Open-Handed',
    'the Reveler',
    'the Song-Lover',
    'the Banquet-Lord',
  ],
};

const CULTURAL_TRIGGER_EPITHETS: Partial<
  Record<string, Partial<Record<EpithetTrigger, readonly string[]>>>
> = {
  skaldic: {
    siege_victor: ['Shield-Splitter', 'Oar-Breaker', 'Timber-Burner'],
    scourge: ['Bloodaxe', 'the Red-Sailed', 'Raven-Feeder'],
    lawgiver: ['Law-Speaker', 'Thing-Holder', 'the Oath-Keeper'],
    duelist: ['the Holmgang-Victor', 'Iron-Sark', 'Wolf-Fang'],
    gatekeeper: ['Fjord-Ward', 'Ice-Shield'],
  },
  qadiri: {
    siege_victor: ['Al-Mansur', 'Gate-of-Bronze', 'the Victorious'],
    lawgiver: ['Al-Adil', 'Al-Rashid', 'the Rightly-Guided'],
    scholar: ['Star-Reader', 'the Astrolabe-Sage', 'the Illuminator'],
    pious: ['the Crescent-Keeper', 'of the Minaret'],
    builder: ['the Cistern-Maker', 'of the Marble Dome'],
  },
  byzantion: {
    siege_victor: ['the Poliorcetes', 'the Strategos', 'the Unconquered'],
    lawgiver: ['the Nomothete', 'the Basilike', 'the Codifier'],
    scholar: ['the Philosopher', 'the Porphyrogenitus', 'the Rhetor'],
    spymaster: ['of the Purple Ink', 'the Logothete of Shadows'],
  },
  steppic: {
    siege_victor: ['Wall-Trampler', 'Thunder-Hoof', 'Sky-Arrow'],
    scourge: ['the Steppe-Fire', 'Wolf-Bane', 'the Iron-Stirrup'],
    duelist: ['Bow-Master', 'Hawk-Eye'],
  },
  kharaz: {
    siege_victor: ['Stonehammer', 'Anvil-Fist', 'Delve-Breaker'],
    builder: ['Deepdelver', 'the Keystone-Maker', 'Runesmith'],
    gatekeeper: ['Ironbeard', 'Pass-Warden'],
  },
  ostlandic: {
    siege_victor: ['the Iron Boyar', 'Grad-Breaker'],
    scourge: ['the Terrible', 'Winter-Wolf'],
    lawgiver: ['the Fair Sun', 'the Grand-Arbitrator'],
    builder: ['the Grad-Builder', 'Timber-Lord'],
  },
  iberan: {
    siege_victor: ['el Campeador', 'the Reconqueror', 'Iron-Lance'],
    pious: ['the Crusade-Vowed', 'of the Silver Cross'],
    lawgiver: ['el Sabio', 'the Fuero-Maker'],
  },
  maritime: {
    builder: ['the Doge-Builder', 'of the Arsenal'],
    peacemaker: ['the Serene', 'the Treaty-Broker'],
    siege_victor: ['the Corsair-Bane', 'Sea-Lord'],
  },
};

const EPITHET_RARITY_CHANCE: Record<EpithetTrigger, number> = {
  kinslayer: 0.42,
  king_slayer: 0.36,
  scourge: 0.05,
  siege_victor: 0.045,
  gatekeeper: 0.04,
  bankruptcy: 0.045,
  lawgiver: 0.025,
  pious: 0.025,
  peacemaker: 0.03,
  builder: 0.025,
  scholar: 0.02,
  spymaster: 0.025,
  duelist: 0.025,
  tourney: 0.015,
  one_eyed: 0.025,
  scarred: 0.01,
  plague_survivor: 0.01,
  hare: 0.02,
  seducer: 0.015,
  reveler: 0.01,
};

const EPITHET_GLOBAL_COOLDOWN_YEARS = 8;
const EPITHET_PER_REALM_COOLDOWN_YEARS = 20;

function getEpithetAwardYear(char: Character): number | undefined {
  const stamped = (char as Character & { epithetYear?: number }).epithetYear;
  if (typeof stamped === 'number' && Number.isFinite(stamped)) return stamped;
  if (char.memories && char.epithet) {
    for (let i = char.memories.length - 1; i >= 0; i--) {
      const m = char.memories[i];
      if (m.label?.startsWith('Known as "') && typeof m.year === 'number') {
        return m.year;
      }
    }
  }
  return undefined;
}

export function maybeAwardEpithet(
  char: Character | undefined,
  trigger: EpithetTrigger,
  world?: WorldState
): string | undefined {
  if (!char) return undefined;
  // Children/juveniles (< 16) cannot earn adult epithets
  if ((char.age ?? 18) < 16) {
    return char.epithet;
  }
  // Don't overwrite dramatic historical infamies like Kin-Slayer unless upgrading
  if (
    char.epithet &&
    EPITHET_VARIANT_POOLS.kinslayer.includes(char.epithet) &&
    trigger !== 'kinslayer'
  ) {
    return char.epithet;
  }

  const overrideTriggers: EpithetTrigger[] = ['kinslayer', 'king_slayer'];
  const isExtremeInfamyOrGlory = trigger === 'kinslayer' || trigger === 'king_slayer';

  // Keep existing epithet unless superseded by legendary regicide/kinslaying
  if (char.epithet && !overrideTriggers.includes(trigger)) {
    return char.epithet;
  }

  // Strict rarity gating: only monarchs, sovereign dukes, or truly legendary figures earn epithets
  const isMonarch =
    char.role === 'Monarch' || char.titleTier === 'Emperor' || char.titleTier === 'King';
  const isNotable =
    isMonarch ||
    (char.titleTier === 'Duke' && (char.prestige || 0) >= 550) ||
    (char.prestige || 0) >= 750 ||
    (char.battlesWon || 0) >= 8;
  if (!isNotable && !isExtremeInfamyOrGlory) {
    return char.epithet;
  }

  // Trigger-specific achievement bars so epithets reflect extraordinary deeds
  if (trigger === 'siege_victor' && (char.siegesWon || 0) < 6 && (char.battlesWon || 0) < 8) {
    return char.epithet;
  }
  if (trigger === 'gatekeeper' && (char.battlesWon || 0) < 5) {
    return char.epithet;
  }
  if (trigger === 'scourge' && (char.battlesWon || 0) < 5 && (char.dread || 0) < 65) {
    return char.epithet;
  }
  if (trigger === 'lawgiver' && (!isMonarch || (char.prestige || 0) < 500)) {
    return char.epithet;
  }
  if (trigger === 'tourney' && (char.battlesWon || 0) < 3 && (char.prestige || 0) < 500) {
    return char.epithet;
  }

  // Enforce strict world-wide cap, per-realm limit, and award cooldowns
  const usedLiving = new Set<string>();
  const usedRecent = new Set<string>();
  const curYear = world?.currentYear ?? 1042;
  if (world?.characters) {
    let livingWithEpithet = 0;
    let livingMonarchs = 0;
    let realmLivingWithEpithet = 0;
    let lastGlobalAwardYear = -Infinity;
    let lastRealmAwardYear = -Infinity;

    for (const other of world.characters) {
      if (other.epithet) {
        const awardYr = getEpithetAwardYear(other);
        if (typeof awardYr === 'number') {
          if (awardYr > lastGlobalAwardYear) lastGlobalAwardYear = awardYr;
          if (other.realmId && other.realmId === char.realmId && awardYr > lastRealmAwardYear) {
            lastRealmAwardYear = awardYr;
          }
        }
      }

      if (other.isAlive !== false) {
        if (
          other.role === 'Monarch' ||
          other.titleTier === 'Emperor' ||
          other.titleTier === 'King'
        ) {
          livingMonarchs++;
        }
        if (other.epithet) {
          livingWithEpithet++;
          usedLiving.add(other.epithet.toLowerCase());
          usedRecent.add(other.epithet.toLowerCase());
          if (other.realmId && other.realmId === char.realmId) {
            realmLivingWithEpithet++;
          }
        }
      } else if (other.epithet && curYear - (other.deathYear ?? curYear) <= 100) {
        usedRecent.add(other.epithet.toLowerCase());
      }
    }

    if (!isExtremeInfamyOrGlory && !char.epithet) {
      // Strictly cap living epithets (~25% of living monarchs, clamped to 2–8 worldwide)
      const worldCap = Math.min(8, Math.max(2, Math.round(livingMonarchs * 0.25)));
      if (livingWithEpithet >= worldCap) {
        return char.epithet;
      }
      // At most 1 living epithet per realm
      if (realmLivingWithEpithet >= 1) {
        return char.epithet;
      }
      // Global & per-realm cooldowns prevent clusters of epithets in the same era
      if (curYear - lastGlobalAwardYear < EPITHET_GLOBAL_COOLDOWN_YEARS) {
        return char.epithet;
      }
      if (char.realmId && curYear - lastRealmAwardYear < EPITHET_PER_REALM_COOLDOWN_YEARS) {
        return char.epithet;
      }
    }
  }

  // Probabilistic rarity roll (Monarchs have modestly higher chronicle visibility)
  const baseChance = EPITHET_RARITY_CHANCE[trigger] ?? 0.02;
  const effectiveChance =
    trigger === 'kinslayer' && isMonarch
      ? 0.55
      : isMonarch
      ? Math.min(0.45, baseChance * 1.35)
      : baseChance;
  if (worldRand(world, 'epithet_award', char.id, trigger) > effectiveChance) {
    return char.epithet;
  }

  // Build diversified candidate pool combining universal + cultural variants
  const realmObj = world?.realms?.find((r) => r.id === char.realmId);
  const family = resolveLinguisticFamily(char.cultureId || realmObj?.culture);
  const culturalExtras = CULTURAL_TRIGGER_EPITHETS[family]?.[trigger] || [];
  const basePool = EPITHET_VARIANT_POOLS[trigger] || [];
  const combinedPool: string[] = [];
  const seenCand = new Set<string>();
  for (const ep of [...culturalExtras, ...basePool]) {
    const key = ep.toLowerCase();
    if (!seenCand.has(key)) {
      seenCand.add(key);
      combinedPool.push(ep);
    }
  }

  // Strictly avoid repeating any epithet held by living or recently deceased characters
  const completelyFresh = combinedPool.filter((ep) => !usedRecent.has(ep.toLowerCase()));
  const livingFresh = combinedPool.filter((ep) => !usedLiving.has(ep.toLowerCase()));
  const candidatePool =
    completelyFresh.length > 0
      ? completelyFresh
      : livingFresh.length > 0
      ? livingFresh
      : isExtremeInfamyOrGlory
      ? combinedPool
      : [];

  if (candidatePool.length === 0) {
    return char.epithet;
  }

  // Prefer cultural variants ~40% of the time when available in the fresh pool
  const freshCultural = candidatePool.filter((ep) => culturalExtras.includes(ep));
  const pickPool =
    freshCultural.length > 0 && worldRand(world, 'epithet_culture', char.id, trigger) < 0.42
      ? freshCultural
      : candidatePool;
  const nextEp =
    pickPool[Math.floor(worldRand(world, 'epithet_pick', char.id, trigger) * pickPool.length)];
  if (!nextEp || char.epithet === nextEp) return char.epithet;

  char.epithet = nextEp;
  (char as Character & { epithetYear?: number }).epithetYear = curYear;
  if (world) {
    recordCharacterMemory(char, {
      year: curYear,
      type:
        trigger === 'bankruptcy' || trigger === 'hare'
          ? 'trauma'
          : trigger === 'kinslayer'
          ? 'vendetta'
          : 'pride',
      label: `Known as "${nextEp}"`,
      detail: `Chroniclers across the realm bestowed the rare epithet "${nextEp}".`,
    });
  }
  return nextEp;
}

/**
 * Generates an evocative 2-line historical epitaph for deceased ancestors in HouseDynastyModal.
 */
export function generateAncestorEpitaph(
  char: Character,
  world: WorldState
): [string, string] {
  const displayName = formatCharacterDisplayName(char);
  const death = char.deathYear ?? world.currentYear;
  const inferredBirth =
    char.birthYear ??
    (typeof char.age === 'number' && typeof death === 'number' ? death - char.age : undefined);
  const birthLabel = inferredBirth ?? '?';
  const traits = collectAllCharacterTraits(char);
  const battlesWon = char.battlesWon || 0;
  const prestige = Math.round(char.prestige || 0);

  const safeHouse = sanitizeHouseName(char.houseName);
  const houseBanner = safeHouse
    ? /^(Guildhouse|Syndicate|Yeomanry of|Order of|League of|House)\b/i.test(safeHouse)
      ? safeHouse
      : `House ${safeHouse}`
    : 'the realm';

  let line1 = `${displayName} (${birthLabel}–${death} AC) served ${houseBanner} as ${char.title || char.role}.`;
  if (char.role === 'Monarch' || char.titleTier === 'King' || char.titleTier === 'Emperor') {
    line1 = `${displayName} (${birthLabel}–${death} AC) held the high crown for ${houseBanner}.`;
  } else if (battlesWon >= 2) {
    line1 = `${displayName} (${birthLabel}–${death} AC) won ${battlesWon} victories under the banner of ${houseBanner}.`;
  } else if (traits.includes('Whole of Body') || (char.age || 0) >= 72) {
    line1 = `${displayName} (${birthLabel}–${death} AC) endured through ${char.age ?? 'many'} winters as a pillar of ${houseBanner}.`;
  }

  const proudMem = (char.memories || []).find((m) => m.type === 'pride' || m.type === 'joy');
  const traitSummary =
    traits.slice(0, 2).join(' and ') ||
    `${(char.aiArchetype || 'steadfast').toLowerCase()} temperament`;
  const agePhrase = typeof char.age === 'number' ? `at age ${char.age}` : 'in time';
  let line2 = `Remembered for ${traitSummary} (${prestige.toLocaleString()} Prestige); claimed by ${char.causeOfDeath || 'the years'}.`;
  if (proudMem) {
    line2 = `${proudMem.detail} Fallen ${agePhrase} to ${char.causeOfDeath || 'mortality'}.`;
  }

  return [sanitizeChronicleText(line1), sanitizeChronicleText(line2)];
}