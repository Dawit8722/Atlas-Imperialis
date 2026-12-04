import type { Burg, Character, HistoricalEvent, WorldState } from '../types/world';
import type { ScriptoriumFictionOptions } from '../types/compendium';
import type {
  ChapterMood,
  ChapterSceneType,
  ChapterSpec,
  CharacterPronouns,
  FocalHubResult,
  POVRole,
  StoryBlueprint,
  StoryCastMember,
} from './types';
import { getCharacterRankTitle } from '../engine/fantasyTables';
import { formatTraitDisplayName } from '../engine/namingEngine';

export function resolveCharacterPronouns(char: Character | undefined): CharacterPronouns {
  if (!char) {
    return {
      subj: 'they',
      obj: 'them',
      poss: 'their',
      possIndep: 'theirs',
      refl: 'themselves',
      honorific: 'Lord',
    };
  }
  if (char.gender === 'female') {
    return {
      subj: 'she',
      obj: 'her',
      poss: 'her',
      possIndep: 'hers',
      refl: 'herself',
      honorific: 'Lady',
    };
  }
  return {
    subj: 'he',
    obj: 'him',
    poss: 'his',
    possIndep: 'his',
    refl: 'himself',
    honorific: 'Lord',
  };
}

export function getAllCharacterTraitNames(c: Character): string[] {
  const out = new Set<string>();
  for (const t of c.personalityTraits || []) out.add(t);
  for (const t of c.v17Traits || []) out.add(t);
  for (const t of c.lifestyleTraits || []) out.add(t);
  for (const t of c.commanderTraits || []) out.add(t);
  for (const t of c.congenitalTraits || []) out.add(t);
  for (const t of c.physicalHealthTraits || []) out.add(t);
  if (c.educationTrait) out.add(c.educationTrait);
  if (c.statusTrait) out.add(c.statusTrait);
  return Array.from(out);
}

function getCharacterEpigraphQuote(c: Character): string {
  const ensurePunct = (s: string): string => (/[.!?]$/.test(s) ? s : `${s}.`);
  if (c.houseMotto && c.houseMotto.trim().length > 4) {
    return ensurePunct(c.houseMotto.trim());
  }
  if (c.sacredOath && c.sacredOath.trim().length > 6) {
    const raw = c.sacredOath.trim();
    if (/^to\s+/i.test(raw)) {
      return ensurePunct(`I swore ${raw.charAt(0).toLowerCase()}${raw.slice(1)}`);
    }
    return ensurePunct(raw);
  }
  if (c.tragicFlaw && c.tragicFlaw.trim().length > 4) {
    return `Every crown yields sooner or later to ${c.tragicFlaw.toLowerCase()}.`;
  }
  return 'Steel settles what parchment only delays.';
}

function isCharAliveInYear(c: Character | undefined, year: number): boolean {
  if (!c) return false;
  if (c.birthYear !== undefined && c.birthYear > year) return false;
  if (c.deathYear !== undefined && c.deathYear < year) return false;
  if (c.deathYear === undefined && c.isAlive === false) return false;
  return true;
}

function isCharActiveInSpan(
  c: Character | undefined,
  startYear: number,
  endYear: number
): boolean {
  if (!c) return false;
  if (c.birthYear !== undefined && c.birthYear > endYear) return false;
  if (c.deathYear !== undefined && c.deathYear < startYear) return false;
  if (c.deathYear === undefined && c.isAlive === false) return false;
  return true;
}

function resolveEffectiveNarrator(
  pov: Character,
  year: number,
  world: WorldState,
  excludeIds: Set<string>
): { pov: Character; effectiveNarrator: Character; isChildRegency: boolean } {
  const chars = world.characters || [];
  const charById = new Map(chars.map((c) => [c.id, c]));

  let livePov = pov;
  // Pass baton if POV died before or was not yet born in this chapter year
  if (!isCharAliveInYear(livePov, year)) {
    const heir = livePov.heirId ? charById.get(livePov.heirId) : undefined;
    const spouse = livePov.spouseId ? charById.get(livePov.spouseId) : undefined;
    const realmMonarch = chars.find(
      (c) =>
        c.realmId === livePov.realmId &&
        c.role === 'Monarch' &&
        isCharAliveInYear(c, year) &&
        !excludeIds.has(c.id)
    );
    const realmMarshal = chars.find(
      (c) =>
        c.realmId === livePov.realmId &&
        c.role === 'Marshal' &&
        isCharAliveInYear(c, year) &&
        !excludeIds.has(c.id)
    );
    const realmFallback = chars.find(
      (c) =>
        c.realmId === livePov.realmId &&
        isCharAliveInYear(c, year) &&
        !excludeIds.has(c.id)
    );
    const anyAliveFallback = chars.find(
      (c) => isCharAliveInYear(c, year) && !excludeIds.has(c.id)
    );

    const candidates = [
      heir,
      realmMonarch,
      realmMarshal,
      spouse,
      realmFallback,
      anyAliveFallback,
    ];
    livePov =
      candidates.find((c) => isCharAliveInYear(c, year) && !excludeIds.has(c!.id)) ||
      livePov;
  }

  // Compute approximate age at chapter year
  const approxAge =
    livePov.birthYear !== undefined
      ? Math.max(1, year - livePov.birthYear)
      : Math.max(1, (livePov.age || 25) - ((world.currentYear || year) - year));

  if (approxAge < 16) {
    const regentFromId = livePov.regentId ? charById.get(livePov.regentId) : undefined;
    const guardianFromId = livePov.guardianId ? charById.get(livePov.guardianId) : undefined;
    const councilRegent = chars.find(
      (c) =>
        c.realmId === livePov.realmId &&
        c.id !== livePov.id &&
        !excludeIds.has(c.id) &&
        (c.role === 'Marshal' || c.role === 'Steward' || c.role === 'Chancellor') &&
        isCharAliveInYear(c, year)
    );
    const fallbackRegent = chars.find(
      (c) =>
        c.realmId === livePov.realmId &&
        c.id !== livePov.id &&
        !excludeIds.has(c.id) &&
        isCharAliveInYear(c, year)
    );

    const regent = [regentFromId, guardianFromId, councilRegent, fallbackRegent].find(
      (c) => c && c.id !== livePov.id && isCharAliveInYear(c, year) && !excludeIds.has(c.id)
    );

    if (regent) {
      return {
        pov: livePov,
        effectiveNarrator: regent,
        isChildRegency: true,
      };
    }
  }

  return {
    pov: livePov,
    effectiveNarrator: livePov,
    isChildRegency: false,
  };
}

function buildCastMember(
  role: POVRole,
  rawChar: Character,
  world: WorldState,
  targetYear: number,
  usedIds: Set<string>
): StoryCastMember {
  const { pov, effectiveNarrator, isChildRegency } = resolveEffectiveNarrator(
    rawChar,
    targetYear,
    world,
    usedIds
  );
  const realm = (world.realms || []).find((r) => r.id === pov.realmId);
  const rankTitle = getCharacterRankTitle(pov, world);
  const firstName = pov.name.trim().split(/\s+/)[0] || pov.name;

  return {
    role,
    char: pov,
    effectiveNarrator,
    isChildRegency,
    childMonarch: isChildRegency ? pov : undefined,
    realm,
    pronouns: resolveCharacterPronouns(pov),
    narratorPronouns: resolveCharacterPronouns(effectiveNarrator),
    firstName,
    displayName: `${rankTitle} ${pov.name}`,
    traits: getAllCharacterTraitNames(effectiveNarrator).map((t) => formatTraitDisplayName(t)),
    epigraphQuote: getCharacterEpigraphQuote(pov),
  };
}

export function castThreePOVs(
  world: WorldState,
  focalHub: FocalHubResult
): Record<POVRole, StoryCastMember> | null {
  const chars = world.characters || [];
  if (chars.length === 0) return null;

  const realms = world.realms || [];
  const charById = new Map(chars.map((c) => [c.id, c]));
  const realmById = new Map(realms.map((r) => [r.id, r]));
  const hubRealm = focalHub.hubRealm || realms[0];
  const hubBurg = focalHub.hubBurg;
  const startYear = focalHub.startYear || world.currentYear || 1042;
  const endYear = focalHub.endYear || world.currentYear || 1042;

  const usedIds = new Set<string>();

  // 1. POV 1 — THE INCUMBENT / DEFENDER
  const hubOwner = hubBurg?.ownerId ? charById.get(hubBurg.ownerId) : undefined;
  const hubRuler = hubRealm?.rulerId ? charById.get(hubRealm.rulerId) : undefined;
  const hubMarshal = chars.find(
    (c) => c.realmId === hubRealm?.id && c.role === 'Marshal' && isCharAliveInYear(c, endYear)
  );
  const incumbentCand =
    (isCharAliveInYear(hubRuler, endYear) ? hubRuler : undefined) ||
    (isCharAliveInYear(hubOwner, endYear) ? hubOwner : undefined) ||
    hubMarshal ||
    chars.find((c) => c.realmId === hubRealm?.id && isCharAliveInYear(c, endYear)) ||
    chars.find((c) => c.realmId === hubRealm?.id && isCharActiveInSpan(c, startYear, endYear)) ||
    chars.find((c) => isCharAliveInYear(c, endYear)) ||
    chars[0];

  const incumbent = buildCastMember('incumbent', incumbentCand, world, endYear, usedIds);
  usedIds.add(incumbent.char.id);
  usedIds.add(incumbent.effectiveNarrator.id);

  // 2. POV 2 — THE CHALLENGER / USURPER
  const hubEnemyIds = new Set(hubRealm?.enemyRealmIds || []);
  for (const w of world.activeWars || []) {
    if (w.attackerRealmId === hubRealm?.id) hubEnemyIds.add(w.defenderRealmId);
    if (w.defenderRealmId === hubRealm?.id) hubEnemyIds.add(w.attackerRealmId);
  }

  let challengerCand: Character | undefined;
  // A) Enemy sovereign or war leader from scored hub events (preferring those active in the span)
  for (const se of focalHub.hubEvents) {
    for (const cId of se.involvedCharIds) {
      if (usedIds.has(cId)) continue;
      const c = charById.get(cId);
      if (!isCharActiveInSpan(c, startYear, endYear)) continue;
      if (
        c!.realmId !== hubRealm?.id ||
        (incumbent.char.rivalId && c!.id === incumbent.char.rivalId)
      ) {
        challengerCand = c;
        break;
      }
    }
    if (challengerCand) break;
  }

  // B) Sovereign of enemy realm
  if (!challengerCand) {
    for (const eId of hubEnemyIds) {
      const er = realmById.get(eId);
      const erRuler = er?.rulerId ? charById.get(er.rulerId) : undefined;
      if (erRuler && isCharActiveInSpan(erRuler, startYear, endYear) && !usedIds.has(erRuler.id)) {
        challengerCand = erRuler;
        break;
      }
    }
  }

  // C) Foreign ruler or rival claimant with highest salience score
  if (!challengerCand) {
    const candidates = chars
      .filter((c) => isCharActiveInSpan(c, startYear, endYear) && !usedIds.has(c.id))
      .sort((a, b) => {
        const aScore =
          (isCharAliveInYear(a, endYear) ? 20 : 0) +
          (a.realmId !== hubRealm?.id ? 40 : 0) +
          (a.role === 'Monarch' ? 25 : 0) +
          (focalHub.charScores.get(a.id) || 0);
        const bScore =
          (isCharAliveInYear(b, endYear) ? 20 : 0) +
          (b.realmId !== hubRealm?.id ? 40 : 0) +
          (b.role === 'Monarch' ? 25 : 0) +
          (focalHub.charScores.get(b.id) || 0);
        return bScore - aScore;
      });
    challengerCand = candidates[0];
  }

  const challenger = buildCastMember(
    'challenger',
    challengerCand || chars.find((c) => !usedIds.has(c.id)) || incumbentCand,
    world,
    endYear,
    usedIds
  );
  usedIds.add(challenger.char.id);
  usedIds.add(challenger.effectiveNarrator.id);

  // 3. POV 3 — THE SHADOW / WILDCARD
  const shadowCandidates = chars
    .filter((c) => isCharActiveInSpan(c, startYear, endYear) && !usedIds.has(c.id))
    .map((c) => {
      let score = focalHub.charScores.get(c.id) || 0;
      if (isCharAliveInYear(c, endYear)) score += 15;
      if (c.role === 'Spymaster') score += 75;
      if (c.activeScheme) score += 65;
      if ((c.hooksHeld?.length || 0) > 0) score += 55;
      if ((c.hooksOnMe?.length || 0) > 0) score += 40;
      if (c.darkSecret && c.darkSecret.trim().length > 6) score += 20;
      if (c.isBanished || c.judicialStigmas?.length) score += 35;
      if (c.realmId === hubRealm?.id || c.realmId === challenger.realm?.id) score += 30;
      return { c, score };
    })
    .sort((a, b) => b.score - a.score);

  const shadowCand =
    shadowCandidates[0]?.c || chars.find((c) => !usedIds.has(c.id)) || incumbentCand;
  const shadow = buildCastMember('shadow', shadowCand, world, endYear, usedIds);

  return {
    incumbent,
    challenger,
    shadow,
  };
}

function toRoman(n: number): string {
  const romans = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
  return romans[n - 1] || String(n);
}

function pickSeasonForChapter(chapterNum: number): string {
  const seasons = ['Spring', 'Summer', 'Autumn', 'Winter'];
  return seasons[(chapterNum - 1) % seasons.length];
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function truncateAtWord(text: string, maxLen: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= maxLen) return trimmed;
  const slice = trimmed.slice(0, maxLen);
  const lastSpace = slice.lastIndexOf(' ');
  return (lastSpace > 12 ? slice.slice(0, lastSpace) : slice).trim();
}

function inferMoodAndSceneType(
  ev: HistoricalEvent | undefined,
  role: POVRole,
  chapterNum: number,
  totalChapters: number
): { mood: ChapterMood; sceneType: ChapterSceneType } {
  if (chapterNum === totalChapters && totalChapters > 3) {
    return { mood: 'grim', sceneType: 'epilogue_ensemble' };
  }
  const text = `${ev?.title || ''} ${ev?.description || ''}`.toLowerCase();
  const id = (ev?.id || '').toLowerCase();

  if (id.startsWith('hist_flee') || text.includes('fled') || text.includes('exile')) {
    return { mood: 'desperate', sceneType: 'exile_camp' };
  }
  if (
    id.startsWith('hist_plot_') ||
    id.startsWith('hist_secret_') ||
    id.startsWith('hist_blackmail') ||
    id.startsWith('hist_scandal') ||
    role === 'shadow'
  ) {
    return { mood: 'conspiratorial', sceneType: 'shadow_intrigue' };
  }
  if (
    id.startsWith('hist_battle') ||
    id.startsWith('hist_naval') ||
    id.startsWith('hist_siege_fall')
  ) {
    return {
      mood: text.includes('victory') ? 'triumphant' : 'desperate',
      sceneType: 'battle_aftermath',
    };
  }
  if (id.startsWith('hist_war') || id.startsWith('hist_siege_start') || id.startsWith('hist_merc')) {
    return { mood: 'tense', sceneType: 'war_march' };
  }
  return {
    mood: role === 'challenger' ? 'tense' : 'grim',
    sceneType: 'court_crisis',
  };
}

function pickFoilCharacter(
  pov: StoryCastMember,
  cast: Record<POVRole, StoryCastMember>,
  world: WorldState,
  chapterYear: number,
  ev?: HistoricalEvent
): Character {
  const chars = world.characters || [];
  const charById = new Map(chars.map((c) => [c.id, c]));
  const selfIds = new Set([pov.char.id, pov.effectiveNarrator.id]);

  // 1. Secondary actor on event (alive in this chapter's year)
  if (ev) {
    const otherId =
      ev.primaryActorId === pov.char.id ? ev.secondaryActorId : ev.primaryActorId;
    const evActor = otherId ? charById.get(otherId) : undefined;
    if (evActor && !selfIds.has(evActor.id) && isCharAliveInYear(evActor, chapterYear)) {
      return evActor;
    }
  }

  // 2. Hook target, scheme target, rival, councilor, spouse, or fellow POV
  const candidates = [
    pov.char.hooksHeld?.[0]?.targetId ? charById.get(pov.char.hooksHeld[0].targetId) : undefined,
    pov.char.activeScheme?.targetId ? charById.get(pov.char.activeScheme.targetId) : undefined,
    pov.char.rivalId ? charById.get(pov.char.rivalId) : undefined,
    chars.find(
      (c) =>
        c.realmId === pov.char.realmId &&
        !selfIds.has(c.id) &&
        (c.role === 'Spymaster' || c.role === 'Marshal' || c.role === 'Chancellor') &&
        isCharAliveInYear(c, chapterYear)
    ),
    pov.char.spouseId ? charById.get(pov.char.spouseId) : undefined,
    pov.role === 'incumbent' ? cast.shadow.char : cast.incumbent.char,
  ];

  for (const cand of candidates) {
    if (cand && !selfIds.has(cand.id) && isCharAliveInYear(cand, chapterYear)) {
      return cand;
    }
  }

  return (
    chars.find((c) => !selfIds.has(c.id) && isCharAliveInYear(c, chapterYear)) ||
    chars.find((c) => !selfIds.has(c.id)) ||
    cast.challenger.char
  );
}

function pickChapterLocation(
  pov: StoryCastMember,
  focalHub: FocalHubResult,
  world: WorldState,
  sortedBurgsByNameLen: Burg[],
  ev?: HistoricalEvent,
  chapterNum = 1,
  totalChapters = 8
): Burg | undefined {
  const burgs = world.burgs || [];
  if (burgs.length === 0) return undefined;

  if (chapterNum === totalChapters && focalHub.hubBurg) {
    return focalHub.hubBurg;
  }

  if (ev) {
    const text = `${ev.title || ''} ${ev.description || ''}`;
    const matched = sortedBurgsByNameLen.find((b) => {
      if (!b.name || b.name.length < 3) return false;
      const re = new RegExp(`\\b${escapeRegex(b.name)}\\b`, 'i');
      return re.test(text);
    });
    if (matched) return matched;
  }

  if (pov.char.homeBurgId) {
    const home = burgs.find((b) => b.id === pov.char.homeBurgId);
    if (home) return home;
  }

  if (pov.realm?.capitalBurgId) {
    const cap = burgs.find((b) => b.id === pov.realm!.capitalBurgId);
    if (cap) return cap;
  }

  return focalHub.hubBurg || burgs[0];
}

function buildChapterTitle(
  chapterNum: number,
  act: 1 | 2 | 3,
  castMember: StoryCastMember,
  location: Burg | undefined,
  sceneType: ChapterSceneType,
  ev?: HistoricalEvent
): string {
  const roman = toRoman(chapterNum);
  if (sceneType === 'epilogue_ensemble') {
    return `Chapter ${roman}: Ashes & Reckoning at ${location?.name || 'the Capital'}`;
  }
  if (ev && ev.title) {
    const stripped = ev.title.replace(/^(Battle of|Siege of|Victory at|Defeat at)\s+/i, '');
    const cleaned = truncateAtWord(stripped, 46);
    if (act === 3 && chapterNum > 3) {
      const noLeadingThe = cleaned.replace(/^the\s+/i, '');
      return `Chapter ${roman}: The Reckoning of ${noLeadingThe}`;
    }
    return `Chapter ${roman}: ${castMember.firstName} — ${cleaned}`;
  }
  const suffixByScene: Record<ChapterSceneType, string> = {
    court_crisis: `Council of ${location?.name || 'Crowns'}`,
    war_march: `Standards Beyond ${location?.name || 'the March'}`,
    battle_aftermath: `Red Fields Before ${location?.name || 'the Gate'}`,
    shadow_intrigue: `Whispers in ${location?.name || 'the Keep'}`,
    exile_camp: `Rain Upon the Exile Road`,
    epilogue_ensemble: `Reckoning at ${location?.name || 'the Capital'}`,
  };
  return `Chapter ${roman}: ${castMember.firstName} & the ${suffixByScene[sceneType]}`;
}

function buildChronicleTitle(hubName: string, hubEvents: FocalHubResult['hubEvents']): string {
  let warCount = 0;
  let intrigueCount = 0;
  let navalCount = 0;

  for (const se of hubEvents) {
    const id = (se.event.id || '').toLowerCase();
    if (id.startsWith('hist_naval')) navalCount++;
    if (id.startsWith('hist_siege') || id.startsWith('hist_battle') || id.startsWith('hist_war')) {
      warCount++;
    }
    if (
      id.startsWith('hist_plot_') ||
      id.startsWith('hist_secret_') ||
      id.startsWith('hist_blackmail') ||
      id.startsWith('hist_scandal')
    ) {
      intrigueCount++;
    }
  }

  if (navalCount >= 2 && navalCount >= warCount / 2) {
    return `Tides & Iron of ${hubName}`;
  }
  if (intrigueCount > warCount) {
    return `Crowns & Whispers of ${hubName}`;
  }
  return `The Siege & Shadow of ${hubName}`;
}

export function buildStoryBlueprint(
  world: WorldState,
  focalHub: FocalHubResult,
  options: ScriptoriumFictionOptions
): StoryBlueprint | null {
  const cast = castThreePOVs(world, focalHub);
  if (!cast) return null;

  const totalChapters =
    options.length === 'opening_3' ? 3 : options.length === 'epic_11' ? 11 : 8;

  const candidateEvents = focalHub.hubEvents.slice();
  const backgroundPool = focalHub.scoredEvents.filter((se) => se.score <= 45);
  const usedPrimaryIds = new Set<string>();
  const usedBgIds = new Set<string>();

  const roleSchedule: POVRole[] =
    totalChapters === 3
      ? ['incumbent', 'challenger', 'shadow']
      : totalChapters === 11
        ? [
            'incumbent', 'challenger', 'shadow',
            'incumbent', 'shadow', 'challenger', 'incumbent', 'shadow',
            'challenger', 'incumbent', 'incumbent',
          ]
        : [
            'incumbent', 'challenger', 'shadow',
            'incumbent', 'challenger', 'shadow',
            'incumbent', 'incumbent',
          ];

  const startY = focalHub.startYear || world.currentYear || 1042;
  const endY = Math.max(startY, focalHub.endYear || world.currentYear || 1042);

  // For multi-act novels, pick the climax event preferring high salience in the latter half of the timeline
  let climaxEvent: (typeof candidateEvents)[number] | undefined;
  if (totalChapters > 3 && candidateEvents.length > 0) {
    const midY = startY + (endY - startY) * 0.45;
    const lateHighScore = candidateEvents.find((se) => (se.event.year || endY) >= midY);
    climaxEvent = lateHighScore || candidateEvents[0];
    usedPrimaryIds.add(climaxEvent.event.id);
  }

  const climaxYear = climaxEvent?.event.year ?? endY;

  // Keep pre-climax events chronological and <= climaxYear so the narrative doesn't jump backwards
  const actEvents = candidateEvents
    .filter((se) => !usedPrimaryIds.has(se.event.id))
    .filter((se) => totalChapters === 3 || (se.event.year || startY) <= climaxYear)
    .sort((a, b) => (a.event.year || 0) - (b.event.year || 0));

  const postClimaxEvent =
    totalChapters > 3
      ? candidateEvents.find(
          (se) => !usedPrimaryIds.has(se.event.id) && (se.event.year || startY) > climaxYear
        )
      : undefined;

  const sortedBurgsByNameLen = (world.burgs || [])
    .slice()
    .sort((a, b) => (b.name?.length || 0) - (a.name?.length || 0));

  let eventCursor = 0;
  let lastYear = startY;

  const chapters: ChapterSpec[] = [];
  for (let i = 0; i < totalChapters; i++) {
    const chapterNum = i + 1;
    const act: 1 | 2 | 3 =
      chapterNum <= 3
        ? 1
        : chapterNum >= totalChapters - (totalChapters > 3 ? 1 : 0)
          ? 3
          : 2;
    const povRole = roleSchedule[i] || 'incumbent';
    const baseMember = cast[povRole];

    const isClimaxChapter = totalChapters > 3 && chapterNum === totalChapters - 1;
    const isEpilogue = totalChapters > 3 && chapterNum === totalChapters;

    let chosenEvent = isClimaxChapter
      ? climaxEvent
      : isEpilogue
        ? postClimaxEvent
        : undefined;

    if (!chosenEvent && !isEpilogue && eventCursor < actEvents.length) {
      chosenEvent = actEvents[eventCursor++];
    }

    const maxBoundYear = isEpilogue ? endY : totalChapters > 3 ? climaxYear : endY;
    const remainingSteps = Math.max(1, totalChapters - i - (totalChapters > 3 && !isEpilogue ? 1 : 0));
    const interpolatedYear = Math.round(
      lastYear + Math.max(0, maxBoundYear - lastYear) / Math.max(1, remainingSteps)
    );

    const rawChapterYear = chosenEvent?.event.year ?? (isEpilogue ? endY : interpolatedYear);
    const chapterYear = Math.max(lastYear, Math.min(endY, rawChapterYear));
    lastYear = chapterYear;

    // Exclude the other two cast POVs when resolving replacement narrators for dead/child actors
    const otherPovIds = new Set<string>(
      (['incumbent', 'challenger', 'shadow'] as POVRole[])
        .filter((r) => r !== povRole)
        .map((r) => cast[r].char.id)
    );

    const chapterCast = buildCastMember(
      povRole,
      baseMember.char,
      world,
      chapterYear,
      otherPovIds
    );
    const { mood, sceneType } = inferMoodAndSceneType(
      chosenEvent?.event,
      povRole,
      chapterNum,
      totalChapters
    );
    const foilChar = pickFoilCharacter(chapterCast, cast, world, chapterYear, chosenEvent?.event);
    const locationBurg = pickChapterLocation(
      chapterCast,
      focalHub,
      world,
      sortedBurgsByNameLen,
      chosenEvent?.event,
      chapterNum,
      totalChapters
    );
    const seasonLabel = pickSeasonForChapter(chapterNum);

    // Pick up to 2 contemporaneous, non-repeating background events
    const bgEvents = backgroundPool
      .filter((b) => !usedBgIds.has(b.event.id))
      .sort(
        (a, b) =>
          Math.abs((a.event.year ?? chapterYear) - chapterYear) -
          Math.abs((b.event.year ?? chapterYear) - chapterYear)
      )
      .slice(0, 2)
      .map((b) => {
        usedBgIds.add(b.event.id);
        return b.event.id;
      });

    chapters.push({
      chapterNum,
      roman: toRoman(chapterNum),
      title: buildChapterTitle(chapterNum, act, chapterCast, locationBurg, sceneType, chosenEvent?.event),
      act,
      povRole,
      povCharId: chapterCast.char.id,
      effectiveNarratorId: chapterCast.effectiveNarrator.id,
      foilCharId: foilChar.id,
      locationBurgId: locationBurg?.id || '',
      year: chapterYear,
      seasonLabel,
      timeframeLabel: `${seasonLabel}, ${chapterYear} AC`,
      mood,
      primaryEventId: chosenEvent?.event.id || '',
      backgroundEventIds: bgEvents,
      sceneType,
    });
  }

  const hubName = focalHub.hubBurg?.name || focalHub.hubRealm?.name || 'the Crown';
  const realmTitle = focalHub.hubRealm?.name || 'Sovereign Annals';
  const spanLabel = startY === endY ? `${startY} AC` : `${startY}–${endY} AC`;

  return {
    title: buildChronicleTitle(hubName, focalHub.hubEvents),
    subtitle: `A ${totalChapters}-Chapter Historical Chronicle of ${realmTitle} (${spanLabel})`,
    focalHub,
    cast,
    chapters,
    options,
  };
}