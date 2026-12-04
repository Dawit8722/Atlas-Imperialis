import {
  Character,
  Realm,
  Burg,
  SagaStory,
  LoreEntity,
  WorldState,
} from '../types/world';
import { PRNG } from '../utils/proceduralNoise';
import { isElectronDesktop } from '../utils/runtimeEnv';
import {
  CulturalLinguisticFamily,
  formatCharacterWithHouseSafe,
  resolveLinguisticFamily,
  sanitizeChronicleText,
  sanitizeHouseName,
} from './namingEngine';

export type SagaGenre =
  | 'Tragedy'
  | 'Betrayal'
  | 'Succession Crisis'
  | 'Forbidden Love'
  | 'Dynastic Feud'
  | 'Religious Inquisitor'
  | "Bastard's Revenge"
  | 'Heroic Defense'
  | 'Blackmail & Intrigue';

export interface StoryPromptOptions {
  genre?: SagaGenre;
  protagonistId?: string;
  antagonistId?: string;
  burgId?: string;
  customPremise?: string;
}

interface CulturalFlavor {
  hall: string;
  drink: string;
  weapon: string;
  oathSubject: string;
  courtyard: string;
}

const CULTURAL_FLAVORS: Record<CulturalLinguisticFamily, CulturalFlavor> = {
  valorian: {
    hall: 'vaulted stone banquet hall',
    drink: 'spiced Arbor vintage',
    weapon: 'longsword',
    oathSubject: 'the tombs of the old kings',
    courtyard: 'flagstone bailey',
  },
  skaldic: {
    hall: 'smoke-blackened timber longhall',
    drink: 'honeyed horn-mead',
    weapon: 'bearded war-axe',
    oathSubject: 'the rune-carved sea stones',
    courtyard: 'frost-rimed stockade yard',
  },
  qadiri: {
    hall: 'alabaster colonnade hall',
    drink: 'chilled pomegranate sherbet and date-wine',
    weapon: 'curved shamshir',
    oathSubject: 'the sacred desert stars',
    courtyard: 'tiled fountain courtyard',
  },
  sylvathi: {
    hall: 'silver-bough timber pavilion',
    drink: 'moonlit elderflower wine',
    weapon: 'leaf-bladed glaive',
    oathSubject: 'the ancient heart-trees',
    courtyard: 'moss-carpeted glade',
  },
  kharaz: {
    hall: 'pillared basalt forge-hall',
    drink: 'dark fire-brewed stout',
    weapon: 'runed battle-hammer',
    oathSubject: 'the living bedrock and ancestral anvil',
    courtyard: 'iron-gated lower delve',
  },
  byzantion: {
    hall: 'porphyry and gold-mosaic aula',
    drink: 'resinated imperial wine',
    weapon: 'gilded spatha',
    oathSubject: 'the purple seal of the ancients',
    courtyard: 'marble cistern peristyle',
  },
  steppic: {
    hall: 'silk-hung khaganate pavilion',
    drink: 'fermented mare’s kumis',
    weapon: 'horn-bow and sabre',
    oathSubject: 'the Eternal Blue Sky',
    courtyard: 'banner-ringed encampment',
  },
  ostlandic: {
    hall: 'carved birchwood terem',
    drink: 'warm spiced medovukha',
    weapon: 'heavy broad-sabre',
    oathSubject: 'the old river icons',
    courtyard: 'palisaded kremlin square',
  },
  iberan: {
    hall: 'alcazar gallery of carved cedar',
    drink: 'aged ruby Rioja',
    weapon: 'toledo-forged estoc',
    oathSubject: 'the consecrated iron cross',
    courtyard: 'orange-scented cloister',
  },
  maritime: {
    hall: 'frescoed palatine loggia',
    drink: 'sweet lagoon malvasia',
    weapon: 'basket-hilted rapier',
    oathSubject: 'the ancient maritime charters and harbor bells',
    courtyard: 'lantern-lit marble quay',
  },
};

function getSeasonAtmosphere(month?: number): {
  season: string;
  weatherOpening: string;
} {
  const m = month || 10;
  if (m === 12 || m <= 2) {
    return {
      season: 'Winter',
      weatherOpening: 'Biting winter sleet rattled the shutters and glazed the parapets in pale ice',
    };
  }
  if (m >= 3 && m <= 5) {
    return {
      season: 'Spring',
      weatherOpening: 'Cold spring rains churned the outer roads to mud as swollen rivers roared past the bridge-piers',
    };
  }
  if (m >= 6 && m <= 8) {
    return {
      season: 'Summer',
      weatherOpening: 'Stifling summer heat lingered beneath torchlit eaves while thunderheads gathered over the horizon',
    };
  }
  return {
    season: 'Autumn',
    weatherOpening: 'Autumn gales howled through the narrow arrow-slits as hearth-fires snapped against the chill',
  };
}

function getAllCharacterTraits(char: Character): Set<string> {
  return new Set([
    ...(char.personalityTraits || []),
    ...(char.v17Traits || []),
    ...(char.lifestyleTraits || []),
    ...(char.statusTrait ? [char.statusTrait] : []),
  ]);
}

function areCloseKin(a: Character, b: Character): boolean {
  if (a.id === b.id) return true;
  const aa = a as any;
  const bb = b as any;
  if (aa.fatherId && (aa.fatherId === b.id || aa.fatherId === bb.fatherId)) return true;
  if (aa.motherId && (aa.motherId === b.id || aa.motherId === bb.motherId)) return true;
  if (bb.fatherId === a.id || bb.motherId === a.id) return true;
  return false;
}

function safeLowerPhrase(raw: string | undefined | null, fallback: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed || /^none$/i.test(trimmed)) return fallback;
  return trimmed.charAt(0).toLowerCase() + trimmed.slice(1);
}

function safeAmbitionPhrase(raw: string | undefined | null): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed || /^none$/i.test(trimmed)) return 'a hunger for boundless power';
  const lower = trimmed.charAt(0).toLowerCase() + trimmed.slice(1);
  if (/^to\s+/i.test(lower)) return `the ambition ${lower}`;
  if (/^(?:the|a|an)\s+/i.test(lower)) return lower;
  return `the ambition for ${lower}`;
}

function safeHouseLabel(char: Character, realmName: string): string {
  const clean = sanitizeHouseName(char.houseName);
  if (!clean) return `the court of ${realmName}`;
  return /^(?:Guildhouse|Guild of|Syndicate|Yeomanry|Order of|League of|Citadel Watch|House|The\s+)\b/i.test(clean)
    ? clean
    : `House ${clean}`;
}

function safeHouseMotto(char: Character): string {
  const motto = String(char.houseMotto || '').trim();
  return motto && !/^(undefined|null|none)$/i.test(motto)
    ? motto
    : 'Honor Before Iron';
}

function pickTraitDrivenGenre(
  protagonist: Character,
  antagonist: Character,
  prng: PRNG
): SagaGenre {
  const pTraits = getAllCharacterTraits(protagonist);
  const aTraits = getAllCharacterTraits(antagonist);

  const scores: Record<SagaGenre, number> = {
    Betrayal: 1,
    'Succession Crisis': 1,
    'Forbidden Love': 1,
    'Dynastic Feud': 1,
    'Religious Inquisitor': 1,
    "Bastard's Revenge": 1,
    'Heroic Defense': 1,
    'Blackmail & Intrigue': 1,
    Tragedy: 1.5,
  };

  if (
    aTraits.has('Deceitful') ||
    aTraits.has('Sadistic') ||
    aTraits.has('Callous') ||
    antagonist.aiArchetype === 'Ruthless Schemer'
  ) {
    scores['Betrayal'] += 5;
    scores['Blackmail & Intrigue'] += 5;
  }
  if (
    pTraits.has('Honest') ||
    pTraits.has('Just') ||
    protagonist.aiArchetype === 'Honorable Paragon'
  ) {
    scores['Heroic Defense'] += 3;
    scores['Betrayal'] += 2;
    scores['Tragedy'] += 1.5;
  }
  if (
    aTraits.has('Zealous') ||
    pTraits.has('Zealous') ||
    antagonist.aiArchetype === 'Religious Zealot' ||
    protagonist.aiArchetype === 'Religious Zealot'
  ) {
    scores['Religious Inquisitor'] += 6;
  }
  if (
    pTraits.has('Brave') ||
    pTraits.has('Stubborn') ||
    protagonist.aiArchetype === 'Warmonger Vanguard'
  ) {
    scores['Heroic Defense'] += 5;
    scores['Dynastic Feud'] += 3;
  }
  if (
    aTraits.has('Ambitious') ||
    pTraits.has('Ambitious') ||
    aTraits.has('Arrogant')
  ) {
    scores['Succession Crisis'] += 5;
    scores['Dynastic Feud'] += 3;
  }
  if (
    aTraits.has('Vengeful') ||
    pTraits.has('Vengeful') ||
    aTraits.has('Wrathful') ||
    antagonist.aiArchetype === 'Vengeful Bastard'
  ) {
    scores['Dynastic Feud'] += 4;
    scores["Bastard's Revenge"] += 3;
    scores['Tragedy'] += 2;
  }
  if (
    aTraits.has('Bastard') ||
    aTraits.has('Disinherited Bastard') ||
    pTraits.has('Bastard') ||
    antagonist.aiArchetype === 'Vengeful Bastard'
  ) {
    scores["Bastard's Revenge"] += 7;
  }
  if ((protagonist.stress || 0) >= 120 || pTraits.has('Melancholic') || pTraits.has('Drunkard')) {
    scores['Tragedy'] += 4;
  }

  const canRomance =
    protagonist.id !== antagonist.id &&
    (protagonist.age ?? 24) >= 18 &&
    (antagonist.age ?? 24) >= 18 &&
    !areCloseKin(protagonist, antagonist) &&
    !pTraits.has('Chaste') &&
    !aTraits.has('Chaste') &&
    !pTraits.has('Celibate') &&
    !aTraits.has('Celibate');

  if (!canRomance) {
    scores['Forbidden Love'] = 0;
  } else if (
    pTraits.has('Lustful') ||
    aTraits.has('Lustful') ||
    pTraits.has('Gregarious') ||
    protagonist.aiArchetype === 'Tragic Romantic' ||
    protagonist.loverId === antagonist.id
  ) {
    scores['Forbidden Love'] += 5.5;
  }

  if (pTraits.has('Paranoid') || aTraits.has('Paranoid')) {
    scores['Blackmail & Intrigue'] += 4;
    scores['Betrayal'] += 3;
  }

  const entries = (Object.entries(scores) as [SagaGenre, number][]).filter(
    ([, w]) => w > 0
  );
  const totalWeight = entries.reduce((sum, [, w]) => sum + w, 0);
  let roll = prng.next() * totalWeight;
  for (const [g, w] of entries) {
    roll -= w;
    if (roll <= 0) return g;
  }
  return entries[0][0];
}

interface ResolvedSagaCast {
  protagonist: Character;
  antagonist: Character;
  locationBurg: Burg | undefined;
  protRealm: Realm | undefined;
  antRealm: Realm | undefined;
  genre: SagaGenre;
}

function resolveSagaCast(
  world: WorldState,
  options: StoryPromptOptions,
  prng: PRNG
): ResolvedSagaCast {
  const aliveCharacters = world.characters.filter((c) => c.isAlive !== false);
  const pool = aliveCharacters.length > 0 ? aliveCharacters : world.characters;

  const protagonist =
    (options.protagonistId &&
      world.characters.find((c) => c.id === options.protagonistId)) ||
    prng.pick(pool);

  if (!protagonist) {
    throw new Error(
      'Cannot generate saga chapter without at least one character in the world.'
    );
  }

  const otherAlive = pool.filter((c) => c.id !== protagonist.id);
  const otherAny = world.characters.filter((c) => c.id !== protagonist.id);
  const antCandidates = otherAlive.length > 0 ? otherAlive : otherAny;

  let antagonist =
    options.antagonistId &&
    world.characters.find((c) => c.id === options.antagonistId);

  if (!antagonist) {
    if (options.genre === 'Forbidden Love') {
      const romancePool = antCandidates.filter(
        (c) => (c.age ?? 24) >= 18 && !areCloseKin(protagonist, c)
      );
      antagonist =
        (protagonist.loverId &&
          romancePool.find((c) => c.id === protagonist.loverId)) ||
        (romancePool.length > 0 ? prng.pick(romancePool) : undefined);
    } else if (protagonist.rivalId) {
      antagonist = antCandidates.find((c) => c.id === protagonist.rivalId);
    }
    if (!antagonist) {
      antagonist = prng.pick(antCandidates) || protagonist;
    }
  }

  const locationBurg =
    (options.burgId && world.burgs.find((b) => b.id === options.burgId)) ||
    world.burgs.find((b) => b.id === protagonist.homeBurgId) ||
    world.burgs.find((b) => b.id === protagonist.countyId) ||
    world.burgs.find((b) => b.stateId === protagonist.realmId) ||
    world.burgs[0];

  const protRealm =
    world.realms.find((r) => r.id === protagonist.realmId) || world.realms[0];
  const antRealm =
    world.realms.find((r) => r.id === antagonist.realmId) || protRealm;

  const genre: SagaGenre =
    options.genre || pickTraitDrivenGenre(protagonist, antagonist, prng);

  return {
    protagonist,
    antagonist,
    locationBurg,
    protRealm,
    antRealm,
    genre,
  };
}

function addSecretIfNew(char: Character, secret: string): void {
  const existing = char.knownSecrets || [];
  if (!existing.includes(secret)) {
    char.knownSecrets = [...existing, secret].slice(-8);
  }
}

function addHookIfNew(
  target: Character,
  holder: Character,
  reason: string
): void {
  const existing = target.hooksOnMe || [];
  if (existing.some((h) => h.holderId === holder.id && h.reason === reason)) {
    return;
  }
  target.hooksOnMe = [
    ...existing,
    {
      targetId: target.id,
      targetName: target.name,
      holderId: holder.id,
      holderName: holder.name,
      type: 'Weak' as const,
      reason,
    },
  ].slice(-10);
}

function shiftStress(char: Character, delta: number): void {
  const next = Math.max(0, Math.round((char.stress || 0) + delta));
  char.stress = next;
  char.stressLevel = next >= 200 ? 3 : next >= 100 ? 2 : next >= 50 ? 1 : 0;
}

export function generateSagaChapter(
  world: WorldState,
  options: StoryPromptOptions,
  prng: PRNG
): { story: SagaStory; loreEntity: LoreEntity; updatedCharacters: Character[] } {
  const {
    protagonist,
    antagonist: safeAntagonist,
    locationBurg,
    protRealm,
    antRealm,
    genre,
  } = resolveSagaCast(world, options, prng);

  const locationName = locationBurg?.name || 'the Borderlands';
  const locationId = locationBurg?.id || 'borderlands';
  const localTavern = locationBurg?.taverns?.[0]?.name || `the high inn of ${locationName}`;
  const localTradeGood = locationBurg?.tradeGood || 'silver and grain';

  const protRealmName = protRealm?.name || 'the Frontier Marches';
  const protRealmId = protRealm?.id || 'realm_borderlands';
  const protRealmReligion = protRealm?.religion || 'the Old Faith';
  const antRealmName = antRealm?.name || protRealmName;

  const cultureFamily = resolveLinguisticFamily(protRealm?.culture);
  const flavor = CULTURAL_FLAVORS[cultureFamily];
  const { season, weatherOpening } = getSeasonAtmosphere(world.month);

  const year = world.currentYear;
  const storyId = `saga_${Date.now()}_${prng.range(100, 999)}`;

  const protHouseLabel = safeHouseLabel(protagonist, protRealmName);
  const antHouseLabel = safeHouseLabel(safeAntagonist, antRealmName);
  const protFullLineage = formatCharacterWithHouseSafe(
    protagonist.name,
    protagonist.houseName,
    locationName
  );
  const antFullLineage = formatCharacterWithHouseSafe(
    safeAntagonist.name,
    safeAntagonist.houseName,
    locationName
  );

  const protMotto = safeHouseMotto(protagonist);
  const protFlaw = safeLowerPhrase(protagonist.tragicFlaw, 'unyielding pride');
  const antAmbition = safeAmbitionPhrase(safeAntagonist.ambition);
  const antFlaw = safeLowerPhrase(safeAntagonist.tragicFlaw, 'corrosive ruthlessness');
  const protSecret = safeLowerPhrase(
    protagonist.darkSecret,
    'secret succession bargains in the chancery'
  );
  const antSecret = safeLowerPhrase(
    safeAntagonist.darkSecret,
    'clandestine oaths sealed in foreign gold'
  );

  const variant = prng.range(0, 1);

  let title = '';
  let premise = '';
  let fullProse = '';
  let dialogueSnippet = '';
  let consequences = '';

  if (genre === 'Betrayal') {
    if (variant === 0) {
      title = `The Poisoned Chalice of ${locationName}`;
      premise = `${protagonist.name} unveiled a deadly conspiracy within the privy council, orchestrated under the banner of ${antHouseLabel}.`;
      dialogueSnippet = `"${protMotto}," spat ${protagonist.name}, shattering the silver goblet upon the stones. "You swore upon ${flavor.oathSubject}, yet you served nightshade with ${flavor.drink}."`;
      fullProse = `
${weatherOpening} at ${locationName}. Within the ${flavor.hall}, banners of silk and iron swayed in the drafts as the nobility of ${protRealmName} gathered to mark the turning of ${season}.

Yet behind minstrel songs and clinking cups, tension hung thick as hearth-smoke. For months, rumors had swirled around ${safeAntagonist.name}, whose courtly smiles masked ${antAmbition}. Driven by a fatal bent toward ${antFlaw}, the conspirator had secretly bought mercenaries along the borders of ${antRealmName}.

When the cupbearer approached the dais, ${protagonist.name} caught the faint, bitter-almond scent rising from the ${flavor.drink}. Without hesitation, the ruler dashed the vessel across the dais, where the liquid hissed against cold stone.

${dialogueSnippet}

Steel rang as household guards sealed the doors. Though ${safeAntagonist.name} slipped through a hidden postern into the dark, the covenant between ${protHouseLabel} and ${antHouseLabel} lay shattered beyond repair.
      `.trim();
      consequences = `${protHouseLabel} issued an imperial writ of treason against ${safeAntagonist.name}. Garrisons across ${locationName} were placed on war footing.`;
    } else {
      title = `The Night of the Open Postern`;
      premise = `Trusted watchmen betrayed the inner gate of ${locationName} to ${safeAntagonist.name}, forcing ${protagonist.name} to fight out of a burning keep.`;
      dialogueSnippet = `"Keep your blood-silver," roared ${protagonist.name}, leveling a ${flavor.weapon} across the smoke-filled stair. "Even betrayed in my own house, ${protHouseLabel} does not kneel!"`;
      fullProse = `
${weatherOpening} over ${locationName} when the watch-bell failed to ring the third hour. Down in the ${flavor.courtyard}, hooded riders filed silently through a sally port left unbarred by bribed sergeants.

At their head rode ${safeAntagonist.name}, guided by ${antAmbition} and whispering that ${protSecret} had forfeited the loyalty of the realm. Before the alarm horns sounded, torches kissed the timber stables and alarm cries tore the night.

Cornered in the upper gallery with only a handful of loyal retainers, ${protagonist.name} met the turncoat beneath blazing rafters.

${dialogueSnippet}

Cutting a path through the traitor's vanguard, ${protagonist.name} reached the citadel keep and dropped the inner portcullis, trapping half the conspirators in the killing ground below and turning a planned coup into a bitter vendetta.
      `.trim();
      consequences = `Three captains of the guard were hanged from the ramparts of ${locationName}, and ${safeAntagonist.name} was branded an oathbreaker across ${protRealmName}.`;
    }
  } else if (genre === 'Succession Crisis') {
    if (variant === 0) {
      title = `The War of the Two Crowns`;
      premise = `Upon the disputed passing of the elder sovereign, ${protagonist.name} and ${safeAntagonist.name} both claimed rightful succession to ${protRealmName}.`;
      dialogueSnippet = `"A crown is not an heirloom to be passed like a silver spoon," declared ${protagonist.name}, unsheathing an ancestral ${flavor.weapon}. "It belongs to the sovereign whose iron will upholds the realm."`;
      fullProse = `
The bells of ${locationName} tolled three hundred times, announcing the passing of the elder monarch. Yet before the funeral embers cooled, ${protRealmName} split along ancient fault lines.

${protagonist.name}, bearing the royal signet, claimed the throne by law and covenant. But ${safeAntagonist.name}, backed by restless marcher lords, denounced the chancery testament as forged ink. Driven by ${antAmbition}, the rival raised a host outside the city walls.

In taverns like ${localTavern} and high galleries alike, factions traded whispers of ${protSecret}. Before the sanctuary of ${protRealmReligion}, both claimants met ringed by drawn steel and pale clerics.

${dialogueSnippet}

No mediator could bridge the chasm. By nightfall, couriers galloped across every province bearing calls to arms, plunging ${protRealmName} into civil war.
      `.trim();
      consequences = `The lords of ${protRealmName} divided into warring camps, draining royal coffers to raise rival hosts.`;
    } else {
      title = `The Torn Testament of ${locationName}`;
      premise = `A contested deathbed charter set ${protagonist.name} against ${safeAntagonist.name} for mastery over ${protHouseLabel} and the crown.`;
      dialogueSnippet = `"Read the wax again, Chancellor," snapped ${safeAntagonist.name}, tossing the parchment onto the council table. "A seal pressed by a dying hand binds no living sword."`;
      fullProse = `
In the hush following the royal funeral at ${locationName}, the Privy Council convened inside the ${flavor.hall}. Two rival parchments lay upon the table—one naming ${protagonist.name} regent and heir, the other bearing the counter-signature of ${safeAntagonist.name}.

Outside in the ${flavor.courtyard}, rival bannermen watched each other over naked steel while merchants halted caravans of ${localTradeGood} at the gates. Guided by ${antAmbition}, ${safeAntagonist.name} refused to yield an inch.

${dialogueSnippet}

When ${protagonist.name} ordered the marshal to arrest the challenger, half the council rose in defiance. Within the hour, ${locationName} became an armed camp divided street by street.
      `.trim();
      consequences = `A provisional regency collapsed within days, sparking sieges across the border counties of ${protRealmName}.`;
    }
  } else if (genre === 'Forbidden Love') {
    if (variant === 0) {
      title = `The Secret of the Willow Bower`;
      premise = `A clandestine romance between ${protagonist.name} and ${safeAntagonist.name}, defying the blood feuds dividing their dynasties.`;
      dialogueSnippet = `"Let the councils rage and the war-horns blow," whispered ${protagonist.name} into the dark. "Between your hand and mine, there are neither frontiers nor crowns."`;
      fullProse = `
Beyond the outer barbicans of ${locationName}, where the river bent through weeping willows, stood a ruined water-mill forgotten by all save wandering hermits. Here, beneath moonless skies, ${protagonist.name} risked crown and name to meet ${safeAntagonist.name}.

Their houses had bled one another across generations of border raids. Priests of ${protRealmReligion} preached that fraternization was a stain upon bloodline and honor. Yet away from heralds and spies, all titles fell away in candlelit quiet.

${dialogueSnippet}

Peace in court, however, rarely endures. A falconer loyal to the Chancellor spotted fresh hoofprints along the river path and recovered a signet ribbon bearing the colors of ${antHouseLabel}, setting an inquiry in motion that threatened both lovers with ruin.
      `.trim();
      consequences = `Both courts tightened surveillance, while the lovers maintained coded letters and secret protection oaths through trusted couriers.`;
    } else {
      title = `Lanterns Above ${locationName}`;
      premise = `Masked nocturnal trysts between ${protagonist.name} and ${safeAntagonist.name} in ${localTavern} threatened to ignite a courtly scandal.`;
      dialogueSnippet = `"If the watch breaks that door before dawn, we hang or wed," murmured ${safeAntagonist.name}, pouring two cups of ${flavor.drink}. "Tonight, I care for neither."`;
      fullProse = `
${weatherOpening}, yet behind the shuttered upper gallery of ${localTavern} in ${locationName}, two cloaked figures lingered beside a dying brazier. None of the carters drinking below guessed that ${protagonist.name} and ${safeAntagonist.name}—sworn rivals in public council—shared velvet cushions and whispered vows above.

Each carried the weight of ${protHouseLabel} and ${antHouseLabel} upon their shoulders. By day they traded icy barbs over taxes on ${localTradeGood}; by night they shed their heraldry behind bolted oak doors.

${dialogueSnippet}

Before first light, a scullery maid recognized ${protagonist.name}'s ring upon the stair landing, planting a dangerous rumor that soon reached the ears of the spymaster.
      `.trim();
      consequences = `Hush-money quieted the tavern staff for a season, yet whispered ballads of the masked lovers began circulating across ${protRealmName}.`;
    }
  } else if (genre === 'Religious Inquisitor') {
    if (variant === 0) {
      title = `The Anathema of ${locationName}`;
      premise = `An austere zealot initiated a terrifying inquisition into heresy, threatening the crown with excommunication.`;
      dialogueSnippet = `"Your earthly scepter is kindling before the eternal fire," proclaimed ${safeAntagonist.name}, raising the sacred writ. "Repent, or your name shall be struck from the living annals."`;
      fullProse = `
The sky above ${locationName} hung like tarnished lead as prelates of ${protRealmReligion} processed through the cobbled squares chanting dirges of judgment. At their head marched ${safeAntagonist.name}, an unbending inquisitor whose austerity struck fear into manor and tavern alike.

Word had reached the High Temple that ${protagonist.name} sheltered unorthodox scholars and tolerated whispers of ${protSecret}. Convening a tribunal upon the temple steps, the prelate demanded royal penance before the assembled burghers.

When ${protagonist.name} rode alone into the square and refused to kneel before the iron altar, the crowd held its breath.

${dialogueSnippet}

Instead of yielding, ${protagonist.name} unrolled royal charters exempting the guilds of ${locationName} from clerical tithes, fracturing the priesthood's authority and sparking an ideological schism across ${protRealmName}.
      `.trim();
      consequences = `The High Prelate declared a conditional interdict upon ${locationName}, while reformist nobles rallied behind ${protagonist.name}.`;
    } else {
      title = `The Trial of Cinders`;
      premise = `${safeAntagonist.name} accused ${protagonist.name}'s household of forbidden sorcery and heresy during a tense winter tribunal.`;
      dialogueSnippet = `"Faith is forged in light, not in pyres," answered ${protagonist.name} before the iron brazier. "Burn my books if you dare, inquisitor—you cannot burn the memory of this city."`;
      fullProse = `
${weatherOpening}, yet the square outside the cathedral of ${locationName} glowed hot with iron braziers. Accusations of forbidden lore and ${protSecret} had brought ${safeAntagonist.name} to the gates with armed temple wardens.

Bound treatises lay piled beside the steps while citizens watched from shuttered windows. Summoned to answer before ${protRealmReligion}, ${protagonist.name} stepped forward carrying only a signet ring and a calm gaze.

${dialogueSnippet}

Moved by the ruler's composure—and fearing riots among the guilds—the city elders refused to surrender the keys of the citadel, forcing the inquisitor into a bitter stalemate.
      `.trim();
      consequences = `Clerical agents were barred from arresting burghers without a crown writ, deepening the rift between throne and temple.`;
    }
  } else if (genre === "Bastard's Revenge") {
    if (variant === 0) {
      title = `The Blood of the Disinherited`;
      premise = `A repudiated bastard returned from exile with hardened sellswords to reclaim the ancestral seat of ${protHouseLabel}.`;
      dialogueSnippet = `"You gave me neither title nor land," said ${safeAntagonist.name}, gazing up at the high ramparts, "so I have returned to take them by the red law of the ${flavor.weapon}."`;
      fullProse = `
For ten years, the name of ${safeAntagonist.name} had been spoken only in border taverns and mercenary camps. Cast out in youth by dynastic intrigue, the exile survived foreign wars to forge a feared company known as the Iron Vanguard.

Now, at the approaches to ${locationName}, their tattered banners snapped in the ${season.toLowerCase()} wind. From the battlements, ${protagonist.name} watched the siege trenches creep closer, haunted by the memory of old family sins.

When heralds sounded a parley before the gatehouse, kin met kin across iron bars.

${dialogueSnippet}

After weeks of nocturnal sorties and shattered towers, a bloodied truce granted the claimant a border barony—rewriting the inheritance of ${protHouseLabel} forever.
      `.trim();
      consequences = `${safeAntagonist.name} was formally legitimized by decree of the High Council, carving a permanent lordship out of the frontier marches.`;
    } else {
      title = `The Uninvited Heir`;
      premise = `At a high feast in ${locationName}, ${safeAntagonist.name} crashed the hall to expose a hidden birthright and challenge ${protagonist.name}.`;
      dialogueSnippet = `"Look upon the ring your father swore was lost!" cried ${safeAntagonist.name}, slamming it beside the trenchers. "The blood in my veins is older than your parchment!"`;
      fullProse = `
Lanterns burned bright inside the ${flavor.hall} of ${locationName} as ${protagonist.name} toasted the prosperity of ${protHouseLabel}. Then the heavy oak doors boomed inward, and ${safeAntagonist.name} strode down the center aisle cloaked in travel dust and mail.

Long dismissed as a nameless rumor from ${localTavern}, the claimant carried notarized letters and a tarnished crest matching the bloodline of ${protRealmName}.

${dialogueSnippet}

Before retainers could draw steel, elder vassals murmured in recognition. Though expelled from the hall at spearpoint, the bastard's claim split the loyalty of the barons overnight.
      `.trim();
      consequences = `Whispered doubts over legitimate succession forced ${protagonist.name} to double garrison pay across ${locationName}.`;
    }
  } else if (genre === 'Heroic Defense') {
    if (variant === 0) {
      title = `The Shield of ${locationName}`;
      premise = `Surrounded by overwhelming forces from ${antRealmName}, ${protagonist.name} rallied exhausted defenders in an unforgettable last stand.`;
      dialogueSnippet = `"Stand fast upon these stones!" cried ${protagonist.name}, raising the torn standard. "Though walls may crumble into dust, the honor of ${protRealmName} shall not yield!"`;
      fullProse = `
For forty days, siege smoke had darkened the sun above ${locationName}. The engines of ${safeAntagonist.name} had battered the outer curtain into splintered timber and shattered masonry. Granaries stood empty, and cistern water was measured by the cup.

In the ${flavor.courtyard}, captains urged surrender to spare the town from sack. Yet ${protagonist.name}, armor scarred from a dozen assaults, climbed onto the broken parapet in full view of the besiegers.

${dialogueSnippet}

Frayed bowstrings were knotted anew; smiths hammered plowshares into pikes. When the grand assault surged at dawn, defenders held the breach shoulder to shoulder until relief horsemen crested the eastern ridge.
      `.trim();
      consequences = `${locationName} earned the title 'The Unvanquished Citadel', and ${protagonist.name}'s renown echoed through every court.`;
    } else {
      title = `The Redoubt of the Last Banner`;
      premise = `Outnumbered three to one at the river approach to ${locationName}, ${protagonist.name} broke the vanguard of ${safeAntagonist.name}.`;
      dialogueSnippet = `"Let them count our numbers when they count their dead," called ${protagonist.name}, planting the banner beside the bridgehead. "Hold the timber until dusk!"`;
      fullProse = `
${weatherOpening} as the vanguard of ${antRealmName} massed across the ford outside ${locationName}. ${safeAntagonist.name} expected an easy crossing against a bruised provincial levy.

Instead, ${protagonist.name} had felled ancient oaks to choke the approaches and stationed crossbowmen along the stone abutments. When heavy horse plunged into the mire, bolts tore through their ranks at point-blank range.

${dialogueSnippet}

Three times the attackers surged across the planks, and three times ${protagonist.name} led the counter-stroke with a notched ${flavor.weapon}, forcing ${safeAntagonist.name} to sound retreat before nightfall.
      `.trim();
      consequences = `The shattered crossing halted ${antRealmName}'s campaign for the season and secured the trade road of ${locationName}.`;
    }
  } else if (genre === 'Blackmail & Intrigue') {
    if (variant === 0) {
      title = `The Whispers of the Silk Chamber`;
      premise = `A stolen cipher detailing ${protSecret} was wielded by ${safeAntagonist.name} to extort the crown's richest privileges.`;
      dialogueSnippet = `"Power does not dwell in crowns of gold," murmured ${safeAntagonist.name}, holding the wax-sealed letter above a candle. "It dwells in the secrets rulers would burn kingdoms to hide."`;
      fullProse = `
In the shadowy alcoves of ${locationName}, real authority was measured not in lances, but in stolen ink. ${safeAntagonist.name}, whose informants reached from ${localTavern} to the royal sculleries, had uncovered damning proof of ${protSecret}.

Summoned to a candlelit study after midnight, ${protagonist.name} was confronted with letters bearing unmistakable seals. To defy the blackmailer risked public ruin; to pay meant surrendering customs monopolies on ${localTradeGood}.

${dialogueSnippet}

Across the table unfolded a quiet duel of nerves. Feigning compliance, ${protagonist.name} signed a provisional trade warrant while dispatching trusted blades to burn the extortioner's cipher-den before dawn.
      `.trim();
      consequences = `A shadow war erupted between rival agents in ${locationName}, ending with two clerks missing and sealed chests dumped in the river.`;
    } else {
      title = `The Ledger of Ash`;
      premise = `${protagonist.name} uncovered forged debt-ledgers and quiet bribes linking ${safeAntagonist.name} to foreign spies.`;
      dialogueSnippet = `"Every coin leaves a scar on parchment," said ${protagonist.name} coldly, tapping the cipher book. "Tell me whose gold bought your silence—or spend the winter in chains."`;
      fullProse = `
For months, treasury revenues from ${localTradeGood} in ${locationName} had thinned without explanation. Behind closed doors, ${protagonist.name} ordered loyal auditors to trace every tallies-mark back to the docks.

The trail led straight to ${safeAntagonist.name}'s private counting-house, where coded dispatches revealed ${antSecret} alongside bribes paid to silence port wardens.

${dialogueSnippet}

Rather than strike openly and scatter the network, ${protagonist.name} trapped the conspirator in a silent web of counter-leverage—turning extortion into an unspoken leash inside the council.
      `.trim();
      consequences = `Port tariffs in ${locationName} were quietly restored, while ${safeAntagonist.name} fell under constant crown surveillance.`;
    }
  } else if (genre === 'Tragedy') {
    if (variant === 0) {
      title = `The Ashes of ${locationName}`;
      premise = `Blinded by ${protFlaw}, ${protagonist.name} won a hollow victory over ${safeAntagonist.name} at unbearable personal cost.`;
      dialogueSnippet = `"We called it justice," whispered ${protagonist.name}, standing alone amidst cooling embers. "Yet look upon the hall—not one living voice remains to cheer our triumph."`;
      fullProse = `
${weatherOpening} across ${locationName}, yet no hearth-fire warmed the silence inside the ${flavor.hall}. What had begun as a proud reckoning between ${protagonist.name} and ${safeAntagonist.name} had spiraled past every counsel of mercy.

Driven by ${protFlaw}, ${protagonist.name} refused three offers of mediated truce—convinced that yielding an inch would stain ${protHouseLabel}. In desperation, ${safeAntagonist.name} set fire to the storehouses of ${localTradeGood} and launched a doomed midnight breakout.

By dawn, the challenger's banners lay trampled in the mud of the ${flavor.courtyard}, yet half the quarter burned, loyal companions lay slain, and the victory tasted of cold ash.

${dialogueSnippet}

Chroniclers recorded the triumph in gilded ink, though none in ${locationName} dared sing of it when ${protagonist.name} was near.
      `.trim();
      consequences = `${locationName} mourned heavy losses of blood and wealth, leaving ${protagonist.name} burdened by lasting grief and unrest.`;
    } else {
      title = `A Crown of Cold Iron`;
      premise = `A fatal misunderstanding between ${protagonist.name} and ${safeAntagonist.name} turned former trust into irreversible ruin.`;
      dialogueSnippet = `"Had you spoken one honest word before steel was drawn," breathed ${protagonist.name} over the fallen banner, "half this realm would still stand unbroken."`;
      fullProse = `
In the quiet years before the storm, ${protagonist.name} and ${safeAntagonist.name} had shared ${flavor.drink} inside ${localTavern} and sworn to keep the peace of ${protRealmName}. Yet courtly whispers of ${antSecret} and ${protagonist.name}'s own ${protFlaw} poisoned every message passed between them.

When forged dispatches arrived in ${season}, neither sent an envoy to verify the seal. Riders clashed in the fog outside ${locationName} before the truth of the deception reached the field.

${dialogueSnippet}

Though ${protHouseLabel} retained the field, the trust that once bound the marches died in the mud—leaving only cold iron where fellowship had stood.
      `.trim();
      consequences = `Sorrows hung over ${protRealmName} for years, deepening ${protagonist.name}'s distrust of councilors and envoys alike.`;
    }
  } else {
    // Dynastic Feud
    if (variant === 0) {
      title = `The Blood Oath of the Contested Marches`;
      premise = `An ancestral grudge between ${protHouseLabel} and ${antHouseLabel} erupted into open bloodshed over border tithes.`;
      dialogueSnippet = `"You claim this valley by forged ink," roared ${protagonist.name}. "We hold it by the bone and iron of seven hundred winters!"`;
      fullProse = `
Dawn broke over the craggy highlands outside ${locationName} like spilled brass across an anvil. Mounted atop barded warhorses, the retainers of ${protHouseLabel} stood rank upon rank against the host of ${antHouseLabel}.

For generations, both houses had claimed the rich passes feeding ${locationName}'s trade in ${localTradeGood}. Every truce proved fragile, broken by cattle raids and toppled boundary stones. Now ${safeAntagonist.name}, spurred by ${antAmbition}, had crossed the ford at midnight with three hundred spears.

${dialogueSnippet}

The crash of shields and ${flavor.weapon}s echoed down the pass. Though ${protHouseLabel} held the ridge at sundown, the blood spilled into the heather guaranteed the vendetta would outlive them both.
      `.trim();
      consequences = `An eternal blood feud was sworn between ${protHouseLabel} and ${antHouseLabel}, forbidding peace parleys for a generation.`;
    } else {
      title = `The Red Parley of ${locationName}`;
      premise = `A truce banquet hosted by ${protagonist.name} in ${locationName} collapsed into steel and shattered cups when ${safeAntagonist.name} struck over old blood.`;
      dialogueSnippet = `"No salt or bread washes clean what your bloodline did at the ford!" shouted ${safeAntagonist.name}, overturning the oak board as blades cleared leather.`;
      fullProse = `
Under white truce-pennants, envoys of ${protHouseLabel} and ${antHouseLabel} took seats across the ${flavor.hall} of ${locationName}. For one tense hour, ${flavor.drink} flowed while scribes read boundary clauses by candlelight.

Yet old wounds fester beneath polite toast-making. Hearing a slight against fallen kinsmen, ${safeAntagonist.name}—long ruled by ${antFlaw}—hurled a flagon across the hearth.

${dialogueSnippet}

Tables overturned, torches scattered across rushes, and household knights fought from pillar to pillar before the watch separated the bleeding factions into the night.
      `.trim();
      consequences = `Hospitality law was declared broken in ${locationName}, sparking seasonal raids across every shared border march.`;
    }
  }

  // Weave user customPremise naturally into chronicle framing when present
  if (options.customPremise && options.customPremise.trim().length > 0) {
    const cleanPremise = options.customPremise.trim().replace(/\.+$/, '');
    premise = `${cleanPremise}. ${premise}`;
    fullProse = `Chroniclers note at the outset of Year ${year} that ${cleanPremise.charAt(0).toLowerCase() + cleanPremise.slice(1)}.\n\n${fullProse}`;
  }

  title = sanitizeChronicleText(title);
  premise = sanitizeChronicleText(premise);
  fullProse = sanitizeChronicleText(fullProse);
  dialogueSnippet = sanitizeChronicleText(dialogueSnippet);
  consequences = sanitizeChronicleText(consequences);

  // Update character relationships, secrets, hooks, and stress immutably
  const updatedCharacters = world.characters.map((c) => {
    if (c.id === protagonist.id || c.id === safeAntagonist.id) {
      return {
        ...c,
        opinions: { ...(c.opinions || {}) },
        knownSecrets: [...(c.knownSecrets || [])],
        hooksOnMe: [...(c.hooksOnMe || [])],
      };
    }
    return c;
  });
  const pChar = updatedCharacters.find((c) => c.id === protagonist.id);
  const aChar = updatedCharacters.find((c) => c.id === safeAntagonist.id);

  if (pChar && aChar && pChar.id !== aChar.id) {
    if (genre === 'Forbidden Love') {
      pChar.opinions[aChar.id] = Math.min(100, (pChar.opinions[aChar.id] || 0) + 45);
      aChar.opinions[pChar.id] = Math.min(100, (aChar.opinions[pChar.id] || 0) + 45);
      pChar.loverId = aChar.id;
      aChar.loverId = pChar.id;
      shiftStress(pChar, -15);
      shiftStress(aChar, -15);
      addSecretIfNew(pChar, `Clandestine romance with ${aChar.name} near ${locationName}`);
      addSecretIfNew(aChar, `Clandestine romance with ${pChar.name} near ${locationName}`);
    } else if (genre === 'Blackmail & Intrigue') {
      pChar.opinions[aChar.id] = Math.max(-100, (pChar.opinions[aChar.id] || 0) - 55);
      aChar.opinions[pChar.id] = Math.max(-100, (aChar.opinions[pChar.id] || 0) - 45);
      pChar.rivalId = aChar.id;
      aChar.rivalId = pChar.id;
      shiftStress(pChar, 25);
      addHookIfNew(pChar, aChar, `Compromising cipher held in ${locationName}`);
    } else if (genre === 'Tragedy') {
      pChar.opinions[aChar.id] = Math.max(-100, (pChar.opinions[aChar.id] || 0) - 35);
      aChar.opinions[pChar.id] = Math.max(-100, (aChar.opinions[pChar.id] || 0) - 35);
      shiftStress(pChar, 35);
      shiftStress(aChar, 25);
    } else if (genre === 'Heroic Defense') {
      pChar.opinions[aChar.id] = Math.max(-100, (pChar.opinions[aChar.id] || 0) - 35);
      aChar.opinions[pChar.id] = Math.max(-100, (aChar.opinions[pChar.id] || 0) - 35);
      pChar.rivalId = aChar.id;
      aChar.rivalId = pChar.id;
      shiftStress(pChar, -10);
      shiftStress(aChar, 15);
    } else {
      pChar.opinions[aChar.id] = Math.max(-100, (pChar.opinions[aChar.id] || 0) - 45);
      aChar.opinions[pChar.id] = Math.max(-100, (aChar.opinions[pChar.id] || 0) - 45);
      pChar.rivalId = aChar.id;
      aChar.rivalId = pChar.id;
      shiftStress(pChar, 20);
      shiftStress(aChar, 15);
    }
  } else if (pChar && genre === 'Tragedy') {
    shiftStress(pChar, 30);
  }

  const story: SagaStory = {
    id: storyId,
    title,
    year,
    genre,
    protagonistId: protagonist.id,
    antagonistId: safeAntagonist.id,
    locationBurgId: locationId,
    realmId: protRealmId,
    premise,
    fullProse,
    dialogueSnippet,
    consequences,
  };

  // Compile matching LoreEntity for the WeasyPrint Lore Book
  const loreEntity: LoreEntity = {
    id: `lore_${storyId}`,
    category: 'The High Sagas & Epics',
    name: `${title} (Year ${year})`,
    summary: `[${genre}] ${premise}`,
    body_markdown: sanitizeChronicleText(
      `
### Dramatis Personae & Setting
- **Protagonist**: ${protFullLineage}
- **Antagonist / Counterpart**: ${antFullLineage}
- **Seat of Conflict**: ${locationBurg ? `Citadel of ${locationName}` : locationName}, ${protRealmName}
- **Recorded Season & Year**: ${season}, Year ${year} of the Sovereign Era

### The High Saga
${fullProse}

### Historical Consequences
*${consequences}*
      `.trim()
    ),
    tags: [
      'Saga',
      genre,
      sanitizeHouseName(protagonist.houseName) || protRealmName,
      sanitizeHouseName(safeAntagonist.houseName) || antRealmName,
    ],
  };

  return { story, loreEntity, updatedCharacters };
}

export async function generateSagaChapterAsync(
  world: WorldState,
  options: StoryPromptOptions,
  prng: PRNG
): Promise<{
  story: SagaStory;
  loreEntity: LoreEntity;
  updatedCharacters: Character[];
  aiAuthored: boolean;
}> {
  // Lock cast & genre once so AI prose and deterministic state updates match 100%
  const {
    protagonist,
    antagonist,
    locationBurg,
    protRealm,
    genre: resolvedGenre,
  } = resolveSagaCast(world, options, prng);

  const lockedOptions: StoryPromptOptions = {
    ...options,
    genre: resolvedGenre,
    protagonistId: protagonist.id,
    antagonistId: antagonist.id,
    burgId: locationBurg?.id || options.burgId,
  };

  if (locationBurg && protRealm && !isElectronDesktop()) {
    try {
      const resp = await fetch('/api/ai/saga', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          protagonistName: protagonist.name,
          protagonistTitle: protagonist.title,
          houseName: sanitizeHouseName(protagonist.houseName),
          traits: [
            ...(protagonist.personalityTraits || []),
            ...(protagonist.v17Traits || []),
          ],
          tragicFlaw: protagonist.tragicFlaw,
          darkSecret: antagonist.darkSecret || protagonist.darkSecret,
          antagonistName: antagonist.name,
          antagonistTitle: antagonist.title,
          antagonistHouse: sanitizeHouseName(antagonist.houseName),
          antagonistTraits: [
            ...(antagonist.personalityTraits || []),
            ...(antagonist.v17Traits || []),
          ],
          realmName: protRealm.name,
          culture: protRealm.culture,
          religion: protRealm.religion,
          burgName: locationBurg.name,
          season: getSeasonAtmosphere(world.month).season,
          genre: resolvedGenre,
          year: world.currentYear,
          customPremise: options.customPremise?.trim() || '',
        }),
      });
      if (resp.ok) {
        const payload = await resp.json();
        if (payload?.ok && payload?.saga?.fullProse) {
          const base = generateSagaChapter(world, lockedOptions, prng);
          const aiTitle = sanitizeChronicleText(
            String(payload.saga.title || base.story.title)
          );
          const aiPremise = sanitizeChronicleText(
            String(payload.saga.premise || base.story.premise)
          );
          const aiProse = sanitizeChronicleText(
            String(payload.saga.fullProse || base.story.fullProse)
          );
          const aiDialogue = sanitizeChronicleText(
            String(payload.saga.dialogueSnippet || base.story.dialogueSnippet)
          );
          const aiConseq = sanitizeChronicleText(
            String(payload.saga.consequences || base.story.consequences)
          );

          const story: SagaStory = {
            ...base.story,
            title: aiTitle,
            premise: aiPremise,
            fullProse: aiProse,
            dialogueSnippet: aiDialogue,
            consequences: aiConseq,
          };
          const loreEntity: LoreEntity = {
            ...base.loreEntity,
            name: `${aiTitle} (Year ${story.year})`,
            summary: `[${story.genre}] ${aiPremise}`,
            body_markdown: sanitizeChronicleText(
              `### Dramatis Personae & Setting\n- **Protagonist**: ${formatCharacterWithHouseSafe(protagonist.name, protagonist.houseName, locationBurg.name)}\n- **Counterpart**: ${formatCharacterWithHouseSafe(antagonist.name, antagonist.houseName, locationBurg.name)}\n- **Seat of Conflict**: ${locationBurg.name}, ${protRealm.name}\n\n### The High Saga\n${aiProse}\n\n### Historical Consequences\n*${aiConseq}*`
            ),
          };
          return {
            story,
            loreEntity,
            updatedCharacters: base.updatedCharacters,
            aiAuthored: true,
          };
        }
      }
    } catch {
      // Fallback cleanly to deterministic generator
    }
  }

  const fallback = generateSagaChapter(world, lockedOptions, prng);
  return { ...fallback, aiAuthored: false };
}