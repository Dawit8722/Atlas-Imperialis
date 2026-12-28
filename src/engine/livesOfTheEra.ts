import type { Character, HistoricalEvent, JudicialSentenceRecord, Realm, WorldState } from '../types/world';
import type { CompendiumVoice } from '../types/compendium';
import { getMonarchPersonality } from './monarchPersonality';
import { getOrCreateDisposition } from './dispositionEngine';
import { getDepthFlag } from './proceduralDepthCore';

export interface EraActorArcSnapshot {
  battlesWon: number;
  wounds: number;
  secretsHeld: number;
  priorTrials: number;
  pardonsOrFines: number;
  monumentsBuilt: number;
  exposedYear?: number;
  plotYear?: number;
  duelsCount: number;
}

export interface LifeOfTheEraEntry {
  archetype:
    | 'Greatest Marshal'
    | 'Most Infamous Tyrant & Schemer'
    | 'Greatest Builder & Reformer'
    | 'Most Tragic Fall'
    | 'Faith Icon & Living Legend';
  character: Character;
  lifespanLabel: string;
  titleHeader: string;
  biography: string;
  highlights: string[];
}

export interface LivesOfTheEraInput {
  world: WorldState;
  voice: CompendiumVoice;
  playerSafe: boolean;
  startYear: number;
  endYear: number;
  focusRealm?: Realm;
  realmById: Map<string, Realm>;
  actorArcs: Map<string, EraActorArcSnapshot>;
  allEvents: HistoricalEvent[];
  sentences: JudicialSentenceRecord[];
  linkChar: (c: Character | undefined) => string;
  linkRealm: (r: Realm | undefined) => string;
  linkHouse: (houseName: string | undefined) => string;
}

function getPronouns(c: Character): { subj: string; obj: string; poss: string; capSubj: string; capPoss: string } {
  if (c.gender === 'female') {
    return { subj: 'she', obj: 'her', poss: 'her', capSubj: 'She', capPoss: 'Her' };
  }
  return { subj: 'he', obj: 'him', poss: 'his', capSubj: 'He', capPoss: 'His' };
}

function formatLifespan(c: Character, endYear: number): string {
  const birth = c.birthYear ?? Math.max(1, (c.deathYear ?? endYear) - (c.age || 30));
  if (c.isAlive === false) {
    return `${birth}–${c.deathYear ?? endYear} AC`;
  }
  return `b. ${birth} AC · age ${c.age ?? Math.max(0, endYear - birth)}`;
}

function collectWoundTraits(c: Character): string[] {
  return (c.physicalHealthTraits || []).filter((t) =>
    /wound|maimed|scarred|blind|crippled|one-eyed|one-handed|disfigured|infirm/i.test(t)
  );
}

function isSecretExposed(c: Character, arc?: EraActorArcSnapshot): boolean {
  return Boolean(arc?.exposedYear || c.darkSecretRevealed);
}

function pickVariant(variants: string[], seedKey: string): string {
  let h = 2166136261;
  for (let i = 0; i < seedKey.length; i++) {
    h ^= seedKey.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return variants[(h >>> 0) % variants.length];
}

function computeEraScores(c: Character, input: LivesOfTheEraInput) {
  const { world, actorArcs, sentences, realmById, playerSafe } = input;
  const arc = actorArcs.get(c.id);
  const realm = c.realmId ? realmById.get(c.realmId) : undefined;
  const wounds = collectWoundTraits(c);

  // Split suffered sentences (as defendant) from presided sentences (as judge)
  const mySufferedSentences = sentences.filter((s) => s.subjectId === c.id);
  const myPresidedSentences = sentences.filter((s) => s.judgeId === c.id);

  const wasExecuted =
    mySufferedSentences.some((s) => s.sentence === 'Execution') || /execut|behead|hang|burn/i.test(c.causeOfDeath || '');
  const wasExiled =
    Boolean(c.isBanished) ||
    mySufferedSentences.some((s) => s.sentence === 'Banishment' || s.sentence === 'Outlawry');
  const wasImprisoned = Boolean(c.isImprisoned) || mySufferedSentences.some((s) => s.sentence === 'Imprisonment');
  const wasAssassinated = /poison|assassin|murder/i.test(c.causeOfDeath || '');
  const sufferedTyranny = mySufferedSentences.some((s) => /tyran|civic_abuse|arbitrary/i.test(s.legalityVerdict || ''));
  const wasDeposedOrStripped = Boolean(
    c.formerTitle ||
      c.role === 'Exiled Claimant' ||
      mySufferedSentences.some((s) => s.sentence === 'Title Revocation' || s.sentence === 'Stocks / Strip Title')
  );

  const tyrannicalRulingsGiven = myPresidedSentences.filter((s) =>
    /tyran|civic_abuse|arbitrary/i.test(s.legalityVerdict || '')
  ).length;

  const isVenerated = (world.veneratedFigures || []).some((v) => v.actorId === c.id);
  const isApexHead = (world.religions || []).some(
    (rl) =>
      rl.beliefSystem?.institutional.apexActorId === c.id ||
      rl.beliefSystem?.institutional.rivalApexActorId === c.id
  );
  const isSagaHero = (world.sagas || []).some(
    (sg) =>
      sg.protagonistId === c.id ||
      (sg.title && sg.title.includes(c.name)) ||
      (sg.premise && sg.premise.includes(c.name))
  );
  const isMonarch = Boolean(realm && realm.rulerId === c.id);
  const isLastHouseScion = Boolean(
    c.houseName &&
      c.isAlive === false &&
      !(world.characters || []).some((other) => other.isAlive !== false && other.houseName === c.houseName)
  );
  const exposedSecret = isSecretExposed(c, arc);
  const visibleSecret = Boolean(c.darkSecret && c.darkSecret !== 'None' && (!playerSafe || exposedSecret));
  const prestige = c.prestige || 0;

  const marshalScore =
    (c.battlesWon || 0) * 18 +
    (c.siegesWon || 0) * 24 +
    (arc?.duelsCount || 0) * 14 +
    wounds.length * 9 +
    (c.commanderTraits?.length || 0) * 10 +
    (c.role === 'Marshal' ? 14 : 0) +
    (/battle|siege|combat/i.test(c.causeOfDeath || '') ? 14 : 0) +
    Math.min(20, prestige / 80);

  const d7PersonaBoost =
    getDepthFlag(world, 'narrative_editor') === 'LIVE'
      ? Math.round(getOrCreateDisposition(c, world).personaGap * 22)
      : 0;

  // Tyrant score strictly rewards tyrannical acts committed by the character, NOT suffered by them
  const tyrantScore =
    d7PersonaBoost +
    (isMonarch ? (realm?.tyranny || 0) * 1.25 : 0) +
    (arc?.plotYear ? 28 : 0) +
    (exposedSecret ? 26 : visibleSecret ? 16 : 0) +
    tyrannicalRulingsGiven * 28 +
    (c.dread ? (c.dread / 100) * 25 : 0) +
    (c.role === 'Spymaster' ? 14 : 0) +
    ((c.personalityTraits || []).some((t) => /cruel|sadist|deceitful|arbitrary|vengeful|callous/i.test(t)) ? 20 : 0) +
    ((c.v17Traits || []).some((t) => /cruel|sadist|deceitful|arbitrary|excommunicat|oathbreak/i.test(t)) ? 22 : 0);

  const builderScore =
    (arc?.monumentsBuilt || 0) * 30 +
    (c.famineReliefActions || 0) * 24 +
    (c.role === 'Steward' || c.role === 'Chancellor' ? 15 : 0) +
    ((c.baseStewardship || 0) >= 13 ? 14 : 0) +
    ((c.baseLearning || 0) >= 13 ? 12 : 0) +
    ((world.legislativeHistory || []).filter((b) => b.proposerId === c.id).length * 26) +
    ((world.courtScholars || []).some((sc) => sc.characterId === c.id) ? 20 : 0) +
    (isMonarch && (realm?.treasury || 0) >= 200 ? 12 : 0) +
    Math.min(18, prestige / 90);

  // Tragic score directly factors in being victimized by tyranny, dethroned, or losing everything
  const tragicScore =
    (wasExecuted ? 40 : 0) +
    (wasAssassinated ? 36 : 0) +
    (sufferedTyranny ? 28 : 0) +
    (wasDeposedOrStripped ? 26 : 0) +
    (wasExiled ? 22 : 0) +
    (isLastHouseScion ? 32 : 0) +
    wounds.length * 10 +
    (wasImprisoned ? 12 : 0) +
    mySufferedSentences.length * 8 +
    (isMonarch || c.titleTier === 'Duke' || c.titleTier === 'King' || c.titleTier === 'Emperor' ? 18 : 0) +
    Math.min(22, prestige / 75);

  const legendScore =
    (isVenerated ? 68 : 0) +
    (isApexHead ? 46 : 0) +
    (isSagaHero ? 32 : 0) +
    ((c.piety || 0) >= 150 ? 24 : Math.max(0, (c.piety || 0) / 10)) +
    ((c.devotion ?? 0.4) >= 0.72 ? 18 : 0) +
    (c.famineReliefActions || 0) * 15 +
    (c.isAlive === false && /battle|holy|martyr/i.test(c.causeOfDeath || '') ? 20 : 0) +
    Math.min(28, prestige / 60);

  return {
    arc,
    realm,
    wounds,
    mySufferedSentences,
    myPresidedSentences,
    wasExecuted,
    wasExiled,
    wasImprisoned,
    wasAssassinated,
    sufferedTyranny,
    wasDeposedOrStripped,
    isVenerated,
    isApexHead,
    isSagaHero,
    isMonarch,
    isLastHouseScion,
    exposedSecret,
    visibleSecret,
    marshalScore,
    tyrantScore,
    builderScore,
    tragicScore,
    legendScore,
  };
}

function buildBiographyParagraph(
  c: Character,
  archetype: LifeOfTheEraEntry['archetype'],
  scores: ReturnType<typeof computeEraScores>,
  input: LivesOfTheEraInput
): { biography: string; highlights: string[] } {
  const { world, voice, linkChar, linkRealm, linkHouse, allEvents } = input;
  const p = getPronouns(c);
  const realmRef = scores.realm ? linkRealm(scores.realm) : 'the marches';
  const nameAlreadyHasHouse = Boolean(
    c.houseName && c.name.toLowerCase().includes(c.houseName.toLowerCase())
  );
  const houseRef =
    c.houseName && c.houseName.toLowerCase() !== 'commoners' && !nameAlreadyHasHouse
      ? ` of ${linkHouse(c.houseName)}`
      : '';
  const roleLabel = c.title || c.role || 'Notable';
  const life = formatLifespan(c, input.endYear);
  const highlights: string[] = [];

  const sentences: string[] = [];
  const seedKey = `${world.settings?.seed || 'era'}_${c.id}_${archetype}`;

  // Multi-variant openings per archetype (eliminates single-sentence template fatigue)
  const isMinorLife = (c.age ?? 99) < 16;
  if (isMinorLife) {
    const minorStage = (c.age ?? 0) <= 2 ? 'in infancy' : `at age ${c.age}`;
    sentences.push(
      `${linkChar(c)}${houseRef} (${life}) belonged to ${realmRef} and died ${minorStage}, before coming of age or entering any adult office.`
    );
  } else if (archetype === 'Greatest Marshal') {
    const marshalOpeners = [
      `${linkChar(c)}${houseRef} (${life}) stood as the foremost sword of ${realmRef}, rising as **${roleLabel}** across the fiercest campaigns of the era.`,
      `Across decades of frontier bloodshed, few commanders cast a longer shadow over ${realmRef} than ${linkChar(c)}${houseRef} (${life}), hailed as **${roleLabel}**.`,
      `The battlefields of the era belonged to ${linkChar(c)}${houseRef} (${life}), whose resolute leadership as **${roleLabel}** anchored the military fortunes of ${realmRef}.`,
      `Forged in spear-clashes and winter sieges, ${linkChar(c)}${houseRef} (${life}) became the iron shield of ${realmRef}, serving with distinction as **${roleLabel}**.`,
    ];
    sentences.push(pickVariant(marshalOpeners, `${seedKey}_op`));
  } else if (archetype === 'Most Infamous Tyrant & Schemer') {
    const tyrantOpeners = [
      `${linkChar(c)}${houseRef} (${life}) left a shadowed mark upon ${realmRef}, remembered at court as **${roleLabel}** whose methods tested crown law and noble loyalty.`,
      `Whispers of dark ambition and ruthless statecraft followed ${linkChar(c)}${houseRef} (${life}), who dominated the council chambers of ${realmRef} as **${roleLabel}**.`,
      `Few figures stirred deeper dread across the halls of ${realmRef} than ${linkChar(c)}${houseRef} (${life}), wielding authority as **${roleLabel}** through severity and covert design.`,
      `Feared in the galleries and notorious among the estates, ${linkChar(c)}${houseRef} (${life}) governed ${realmRef} as **${roleLabel}** by intimidation and unyielding prerogative.`,
    ];
    sentences.push(pickVariant(tyrantOpeners, `${seedKey}_op`));
  } else if (archetype === 'Greatest Builder & Reformer') {
    const builderOpeners = [
      `${linkChar(c)}${houseRef} (${life}) shaped the civic spine of ${realmRef}, serving as **${roleLabel}** during a pivotal stretch of lawmaking and urban growth.`,
      `While rival lords marched to war, ${linkChar(c)}${houseRef} (${life}) transformed the prosperity of ${realmRef}, dedicating ${p.poss} tenure as **${roleLabel}** to monuments, charters, and economic renewal.`,
      `The enduring stonework, grand quays, and statute rolls of ${realmRef} bear the indelible stamp of ${linkChar(c)}${houseRef} (${life}), remembered as a tireless **${roleLabel}**.`,
      `A steward of long-term vision, ${linkChar(c)}${houseRef} (${life}) anchored the recovery of ${realmRef}, presiding as **${roleLabel}** over an era of monumental expansion.`,
    ];
    sentences.push(pickVariant(builderOpeners, `${seedKey}_op`));
  } else if (archetype === 'Most Tragic Fall') {
    const tragicOpeners = [
      `Few reversals proved sharper than that of ${linkChar(c)}${houseRef} (${life}), once celebrated as **${roleLabel}** of ${realmRef}.`,
      `The capricious turns of feudal fortune claimed none more dramatically than ${linkChar(c)}${houseRef} (${life}), who plummeted from the heights of **${roleLabel}** in ${realmRef} to ruin and eclipse.`,
      `From sovereign authority to bitter exile, the undoing of ${linkChar(c)}${houseRef} (${life}) stood as the era's starkest cautionary tale across ${realmRef}.`,
      `Destiny proved unyielding to ${linkChar(c)}${houseRef} (${life}), whose early promise as **${roleLabel}** unravelled beneath court intrigue, defeat, and tragedy in ${realmRef}.`,
    ];
    sentences.push(pickVariant(tragicOpeners, `${seedKey}_op`));
  } else {
    const legendOpeners = [
      `${linkChar(c)}${houseRef} (${life}) became a lodestar of public memory in ${realmRef}, venerated in chronicle and song as **${roleLabel}**.`,
      `A beacon of spiritual authority and popular devotion, ${linkChar(c)}${houseRef} (${life}) guided the faithful of ${realmRef} in the mantle of **${roleLabel}**.`,
      `Neither time nor conquest could dim the reverence surrounding ${linkChar(c)}${houseRef} (${life}), enshrined across ${realmRef} as a righteous **${roleLabel}**.`,
      `Revered across shires and sanctuaries alike, ${linkChar(c)}${houseRef} (${life}) embodied the spiritual conviction of ${realmRef} throughout ${p.poss} years as **${roleLabel}**.`,
    ];
    sentences.push(pickVariant(legendOpeners, `${seedKey}_op`));
  }

  if (scores.isMonarch) {
    const pw = getMonarchPersonality(world, scores.realm, c);
    if (pw.archetypeLabel !== 'Balanced Sovereign') {
      sentences.push(`Courtiers classified ${p.poss} reign as that of a **${pw.archetypeLabel}**.`);
      highlights.push(pw.archetypeLabel);
    }
  }

  // Military deeds & scars (varied phrasing)
  const bWon = c.battlesWon || 0;
  const sWon = c.siegesWon || 0;
  if (bWon > 0 || sWon > 0 || (scores.arc?.duelsCount || 0) > 0) {
    const parts: string[] = [];
    if (bWon > 0) parts.push(`${bWon} pitched ${bWon === 1 ? 'victory' : 'victories'}`);
    if (sWon > 0) parts.push(`${sWon} successful ${sWon === 1 ? 'siege' : 'sieges'}`);
    if ((scores.arc?.duelsCount || 0) > 0) parts.push(`${scores.arc!.duelsCount} judicial ${scores.arc!.duelsCount === 1 ? 'duel' : 'duels'}`);
    const traitTag = c.commanderTraits?.length ? ` (*${c.commanderTraits.slice(0, 2).join(', ')}*)` : '';

    const milVariants = [
      `${p.capSubj} claimed ${parts.join(', ')}${traitTag}.`,
      `In active campaign command, ${p.subj} amassed ${parts.join(', ')}${traitTag}.`,
      `Warfare yielded ${p.obj} ${parts.join(', ')}${traitTag}.`,
    ];
    sentences.push(pickVariant(milVariants, `${seedKey}_mil`));
    highlights.push(parts.join(' · '));
  }

  if (scores.wounds.length > 0) {
    const wList = scores.wounds.slice(0, 2).join(', ');
    const woundVariants = [
      `Campaigns left ${p.obj} marked (*${wList}*).`,
      `${p.capSubj} bore the scars of active warfare, marked by *${wList}*.`,
      `Years beneath shield-walls exacted a physical toll (*${wList}*).`,
    ];
    sentences.push(pickVariant(woundVariants, `${seedKey}_wounds`));
    highlights.push(wList);
  }

  // Civic / legislative / famine relief / monuments
  const enactedByActor = (world.legislativeHistory || []).filter((b) => b.proposerId === c.id);
  if (enactedByActor.length > 0) {
    const uniqueTitles = Array.from(new Set(enactedByActor.map((b) => b.title)));
    const billTitles = uniqueTitles.slice(0, 2).map((t) => `*${t}*`).join(' and ');
    sentences.push(`${p.capSubj} championed ${billTitles} before the realm council.`);
    highlights.push(`${uniqueTitles.length} bill${uniqueTitles.length === 1 ? '' : 's'} sponsored`);
  }
  if ((scores.arc?.monumentsBuilt || 0) > 0) {
    sentences.push(
      `Under ${p.poss} patronage, **${scores.arc!.monumentsBuilt}** notable ${scores.arc!.monumentsBuilt === 1 ? 'work was' : 'works were'} raised or chartered.`
    );
    highlights.push(`${scores.arc!.monumentsBuilt} civic ${scores.arc!.monumentsBuilt === 1 ? 'work' : 'works'}`);
  }
  if ((c.famineReliefActions || 0) > 0) {
    sentences.push(
      `${p.capSubj} opened relief stores during scarcity (**${c.famineReliefActions}** relief ${c.famineReliefActions === 1 ? 'act' : 'acts'}).`
    );
    highlights.push('Famine relief');
  }

  // Faith & veneration
  const ven = (world.veneratedFigures || []).find((v) => v.actorId === c.id);
  if (ven) {
    sentences.push(`${ven.systemName} later enshrined ${p.obj} at **${ven.burgName}** (${ven.reason}).`);
    highlights.push(`Venerated (${ven.burgName})`);
  } else if (scores.isApexHead) {
    const rel = (world.religions || []).find(
      (rl) =>
        rl.beliefSystem?.institutional.apexActorId === c.id ||
        rl.beliefSystem?.institutional.rivalApexActorId === c.id
    );
    if (rel) {
      const isRival = rel.beliefSystem?.institutional.rivalApexActorId === c.id;
      sentences.push(`${p.capSubj} held the ${isRival ? 'rival claimant seat' : 'apex office'} of **${rel.name}**.`);
      highlights.push(isRival ? 'Rival hierarch' : 'Apex hierarch');
    }
  }

  // Intrigue / Secrets
  if (scores.visibleSecret && c.darkSecret) {
    const note = scores.exposedSecret
      ? `Court exposure in ${scores.arc?.exposedYear || 'open session'} laid bare ${p.poss} secret: *${c.darkSecret}*.`
      : voice === 'spymaster_dossier'
      ? `Intercepted dispatches tie ${p.obj} to an unadjudicated scandal: *${c.darkSecret}*.`
      : `Persistent rumors followed ${p.obj} concerning *${c.darkSecret}*.`;
    sentences.push(note);
    highlights.push(scores.exposedSecret ? 'Exposed scandal' : 'Rumored secret');
  } else if (scores.arc?.plotYear) {
    sentences.push(`Archive dispatches tie ${p.obj} to court intrigue during Year ${scores.arc.plotYear} AC.`);
    highlights.push(`Intrigue (${scores.arc.plotYear} AC)`);
  }

  // Trials, Downfall & Exile
  if (scores.mySufferedSentences.length > 0) {
    const last = scores.mySufferedSentences[scores.mySufferedSentences.length - 1];
    const verdict = last.legalityVerdict ? `, *${last.legalityVerdict}*` : '';
    sentences.push(
      `In ${last.year} AC ${p.subj} faced royal judgment for ${String(last.crime).replace(/_/g, ' ')} (**${last.sentence}**${verdict}).`
    );
    highlights.push(`${last.sentence} (${last.year} AC)`);
  } else if (scores.wasExiled) {
    sentences.push(`Stripped of favor, ${p.subj} entered exile beyond the realm's gates.`);
    highlights.push('Exiled');
  }

  if (scores.isLastHouseScion) {
    sentences.push(`${p.capPoss} passing extinguished **${linkHouse(c.houseName)}** in the direct line.`);
    highlights.push('Last of line');
  }

  // Closing status & dignified cause of death (eliminates the ": natural causes" colon artifact)
  if (c.isAlive === false) {
    const causeRaw = c.causeOfDeath ? c.causeOfDeath.replace(/\s+/g, ' ').trim() : 'natural causes';
    const isAlreadyPrefixed = /^(?:slain|died|killed|felled|perished|executed)\b/i.test(causeRaw);
    const deathVariants = [
      `${p.capSubj} died in **${c.deathYear ?? input.endYear} AC** (${causeRaw}).`,
      `${p.capSubj} passed away in **${c.deathYear ?? input.endYear} AC**${isAlreadyPrefixed ? `, ${causeRaw.toLowerCase()}` : `, felled by ${causeRaw}`}.`,
      `${p.capPoss} life concluded in **${c.deathYear ?? input.endYear} AC** (${causeRaw}).`,
    ];
    sentences.push(pickVariant(deathVariants, `${seedKey}_death`));
  } else {
    const notablePrestige = (c.prestige || 0) >= 120 ? ` commanding **${Math.round(c.prestige || 0)}** prestige` : '';
    const aliveVariants = [
      `By Year ${input.endYear} AC, ${p.subj} still moves through court politics${notablePrestige}.`,
      `Entering Year ${input.endYear} AC, ${p.subj} continues to hold counsel${notablePrestige}.`,
    ];
    sentences.push(pickVariant(aliveVariants, `${seedKey}_alive`));
  }

  return {
    biography: sentences.join(' '),
    highlights: highlights.slice(0, 4),
  };
}

export function selectLivesOfTheEra(input: LivesOfTheEraInput): LifeOfTheEraEntry[] {
  const { world, focusRealm, startYear, endYear } = input;
  const pool = (world.characters || []).filter((c) => {
    if (focusRealm && c.realmId !== focusRealm.id) return false;
    // Exclude characters who died before the chronicle window began
    if (c.isAlive === false && c.deathYear !== undefined && c.deathYear < startYear) return false;
    // Exclude infants and children (< 16) with no extraordinary judicial/historical record
    if ((c.age ?? 0) < 16 && !input.sentences.some((s) => s.subjectId === c.id)) return false;
    return true;
  });

  if (pool.length === 0) return [];

  const scored = pool.map((c) => ({ c, s: computeEraScores(c, input) }));
  const chosenIds = new Set<string>();
  const entries: LifeOfTheEraEntry[] = [];

  const slotDefs: Array<{
    archetype: LifeOfTheEraEntry['archetype'];
    getScore: (item: (typeof scored)[number]) => number;
    minScore: number;
  }> = [
    { archetype: 'Greatest Marshal', getScore: (x) => x.s.marshalScore, minScore: 18 },
    { archetype: 'Most Infamous Tyrant & Schemer', getScore: (x) => x.s.tyrantScore, minScore: 16 },
    { archetype: 'Greatest Builder & Reformer', getScore: (x) => x.s.builderScore, minScore: 14 },
    { archetype: 'Most Tragic Fall', getScore: (x) => x.s.tragicScore, minScore: 22 },
    { archetype: 'Faith Icon & Living Legend', getScore: (x) => x.s.legendScore, minScore: 16 },
  ];

  const span = Math.max(1, endYear - startYear);
  for (const slot of slotDefs) {
    const weighted = (item: (typeof scored)[number]) => {
      const activeYr = item.c.isAlive === false ? (item.c.deathYear ?? startYear) : endYear;
      const mult = 0.65 + 0.35 * Math.max(0, Math.min(1, (activeYr - startYear) / span));
      return slot.getScore(item) * mult;
    };

    const isDisqualifiedFaithIcon = (c: Character): boolean => {
      if (slot.archetype !== 'Faith Icon & Living Legend') return false;
      if ((c.piety ?? 0) < 0) return true;
      const criminalText = `${(c.judicialStigmas || []).join(' ')} ${c.causeOfDeath || ''} ${c.darkSecretRevealed ? c.darkSecret || '' : ''}`;
      if (/\b(murder|poison|embezzl|regicide|kinslay|heretic|excommunicat|treason)\b/i.test(criminalText)) return true;
      const hasSeriousSentence = [...(input.sentences || []), ...(input.world.judicialSentences || [])].some(
        (s) => s.subjectId === c.id && /\b(murder|poison|embezzl|regicide|kinslay|treason|heresy)\b/i.test(`${s.crime || ''} ${s.sentence || ''}`)
      );
      return hasSeriousSentence;
    };

    const candidate = scored
      .filter((item) => !chosenIds.has(item.c.id) && !isDisqualifiedFaithIcon(item.c))
      .sort((a, b) => weighted(b) - weighted(a))[0];

    if (!candidate) continue;
    if (slot.getScore(candidate) < slot.minScore && entries.length >= 3) continue;

    chosenIds.add(candidate.c.id);
    const { biography, highlights } = buildBiographyParagraph(candidate.c, slot.archetype, candidate.s, input);
    entries.push({
      archetype: slot.archetype,
      character: candidate.c,
      lifespanLabel: formatLifespan(candidate.c, endYear),
      titleHeader: candidate.c.title || candidate.c.role || 'Notable Figure',
      biography,
      highlights,
    });
  }

  return entries;
}

export function renderLivesOfTheEraMarkdown(entries: LifeOfTheEraEntry[], spanLabel: string): string {
  if (entries.length === 0) return '';
  const blocks = entries.map((e) => {
    const tagLine = e.highlights.length > 0 ? ` *(${e.highlights.join(' · ')})*` : '';
    return `#### ${e.archetype} — ${e.character.name} (${e.lifespanLabel})${tagLine}\n${e.biography}`;
  });
  return `### Lives of the Era (*Dramatis Personae* · ${spanLabel})\n${blocks.join('\n\n')}`;
}