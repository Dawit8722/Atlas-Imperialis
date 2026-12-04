import type { Character, HistoricalEvent, WorldState } from '../types/world';
import type { CompendiumChapter, ScriptoriumFictionOptions } from '../types/compendium';
import { extractDramaAndFocalHub } from './dramaScorer';
import { buildStoryBlueprint, resolveCharacterPronouns } from './castingDirector';
import { BookGrammarExpander } from './grammarExpander';
import { OPENER_STORYLETS, renderBeatWithFallback } from './storylets/openers';
import { CATALYST_STORYLETS } from './storylets/eventAdapters';
import { DIALOGUE_FRICTION_STORYLETS } from './storylets/dialogueFriction';
import { CLOSER_STORYLETS } from './storylets/closers';
import type {
  ChapterCanonBrief,
  ChapterSpec,
  OptionalLLMProseHook,
  StoryBlueprint,
  StoryletContext,
} from './types';

function resolveIncomingClaimNames(
  povRealmId: string | undefined,
  allCharacters: Character[],
  realmById: Map<string, WorldState['realms'][number]>,
  burgIdsByRealm: Map<string, Set<string>>
): string[] {
  if (!povRealmId) return [];
  const realmBurgIds = burgIdsByRealm.get(povRealmId) || new Set<string>();
  const names: string[] = [];

  for (const ch of allCharacters) {
    if (ch.isAlive === false) continue;
    if (ch.realmId === povRealmId) continue;
    if (
      (ch.claims || []).some(
        (cl) =>
          !cl.revokedByDecree &&
          (cl.holdingId === povRealmId || realmBurgIds.has(cl.holdingId))
      )
    ) {
      const realm = ch.realmId ? realmById.get(ch.realmId) : undefined;
      const charName = ch.name || 'An unnamed claimant';
      names.push(realm ? `${charName} of ${realm.name}` : charName);
    }
  }
  return names;
}

function buildHookSummary(pov: Character, foil: Character): string | null {
  const held = (pov.hooksHeld || []).find((h) => h.targetId === foil.id);
  if (held) {
    const kind = (held.type || 'sworn').toLowerCase();
    return held.reason || `a sworn ${kind} obligation`;
  }
  const onFoil = (foil.hooksOnMe || []).find((h) => h.holderId === pov.id);
  if (onFoil) {
    const kind = (onFoil.type || 'sealed').toLowerCase();
    return onFoil.reason || `a sealed ${kind} bond`;
  }
  const heldAgainstPov = (pov.hooksOnMe || []).find((h) => h.holderId === foil.id);
  if (heldAgainstPov) {
    return heldAgainstPov.reason || `leverage held by ${foil.name}`;
  }
  return null;
}

function resolveWarName(
  world: WorldState,
  povRealmId: string | undefined,
  foilRealmId: string | undefined,
  realmById: Map<string, WorldState['realms'][number]>,
  primaryEvent?: HistoricalEvent
): string | null {
  const wars = world.activeWars || [];
  if (povRealmId && wars.length > 0) {
    // Prefer an active war directly between POV's realm and Foil's realm
    const directWar =
      (foilRealmId &&
        foilRealmId !== povRealmId &&
        wars.find(
          (w) =>
            (w.attackerRealmId === povRealmId && w.defenderRealmId === foilRealmId) ||
            (w.defenderRealmId === povRealmId && w.attackerRealmId === foilRealmId)
        )) ||
      wars.find(
        (w) => w.attackerRealmId === povRealmId || w.defenderRealmId === povRealmId
      );

    if (directWar) {
      const named = (directWar as { name?: string }).name;
      if (named && named.trim()) return named.trim();
      const oppId =
        directWar.attackerRealmId === povRealmId
          ? directWar.defenderRealmId
          : directWar.attackerRealmId;
      const oppRealm = oppId ? realmById.get(oppId) : undefined;
      if (oppRealm && directWar.casusBelli) {
        return `The ${directWar.casusBelli} against ${oppRealm.name}`;
      }
      if (oppRealm) return `The War with ${oppRealm.name}`;
      if (directWar.casusBelli) return `The ${directWar.casusBelli}`;
    }
  }

  if (primaryEvent && /war|siege|battle|conquest/i.test(`${primaryEvent.category} ${primaryEvent.title}`)) {
    return primaryEvent.title;
  }
  return null;
}

function sanitizeCompiledProse(raw: string): string {
  return raw
    .replace(/\[[^\]]*\][+-]?\d*=\d+/g, '')
    .replace(/\bHouse\s+Lowborn\b/gi, 'the Commoners')
    .replace(/\bthe\s+Lowborn\b/gi, 'Commoner')
    .replace(/\bLowborn\b/gi, 'Commoner')
    .replace(/\bof\s+House\s+(?=[.,;:!?)\]\n]|$)/gi, '')
    .replace(/[ \t]+([,.;:!?])/g, '$1')
    .replace(/,,+/g, ',')
    .replace(/([^.])\.\.(?!\.)/g, '$1.')
    .replace(/ {2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function joinUniqueParagraphs(parts: Array<string | undefined | null>): string {
  const deduped: string[] = [];
  for (const part of parts) {
    const clean = (part || '').trim();
    if (!clean) continue;
    if (deduped.length === 0 || deduped[deduped.length - 1] !== clean) {
      deduped.push(clean);
    }
  }
  return deduped.join('\n\n');
}

function renderEpilogueBody(ctx: StoryletContext, g: BookGrammarExpander): string {
  const beat1 = renderBeatWithFallback(1, OPENER_STORYLETS, ctx, g);
  const beat5 = renderBeatWithFallback(5, CLOSER_STORYLETS, ctx, g);
  return joinUniqueParagraphs([beat1, beat5]);
}

function normalizeOptionalSecret(raw?: string | null): string | undefined {
  const clean = (raw || '').trim();
  if (!clean || /^(none|undefined|null|n\/a)$/i.test(clean)) return undefined;
  return clean;
}

export function buildChapterCanonBrief(
  spec: ChapterSpec,
  ctx: StoryletContext,
  proceduralDraftMarkdown: string
): ChapterCanonBrief {
  return {
    chapterNum: spec.chapterNum,
    act: spec.act,
    title: spec.title,
    timeframeLabel: spec.timeframeLabel,
    mood: spec.mood,
    sceneType: spec.sceneType,
    locationName: ctx.locationBurg?.name || ctx.povRealm?.name || 'the Capital',
    povCharacter: {
      id: ctx.narrator.id,
      name: ctx.narrator.name,
      title: ctx.narrator.title,
      traits: [
        ...(ctx.narrator.personalityTraits || []),
        ...(ctx.narrator.v17Traits || []),
      ].slice(0, 5),
      ambition: normalizeOptionalSecret(ctx.pov.ambition),
      tragicFlaw: normalizeOptionalSecret(ctx.pov.tragicFlaw),
      darkSecret: ctx.respectPlayerSafeMode
        ? undefined
        : normalizeOptionalSecret(ctx.pov.darkSecret),
    },
    foilCharacter: {
      id: ctx.foil.id,
      name: ctx.foil.name,
      title: ctx.foil.title,
      role: ctx.foil.role,
    },
    primaryEvent: ctx.primaryEvent
      ? {
          id: ctx.primaryEvent.id,
          year: ctx.primaryEvent.year,
          title: ctx.primaryEvent.title,
          description: ctx.primaryEvent.description,
        }
      : undefined,
    backgroundNotes: ctx.backgroundEvents
      .filter((e) => Boolean(e.title || e.description))
      .map((e) => `${e.title} (${e.year} AC): ${e.description}`),
    proceduralDraftMarkdown,
  };
}

/**
 * Main 4-Stage Deterministic Fiction Generator Pipeline.
 * Returns normalized CompendiumChapters tagged with volumeId: 'fiction'.
 */
export function compileFictionChapters(
  world: WorldState,
  options?: Partial<ScriptoriumFictionOptions>,
  respectPlayerSafeGlobal = false,
  _llmHook?: OptionalLLMProseHook
): { blueprint: StoryBlueprint | null; chapters: CompendiumChapter[] } {
  const effectiveOptions: ScriptoriumFictionOptions = {
    length: options?.length || 'novella_8',
    focusMode: options?.focusMode || 'auto_highest_drama',
    focusRealmId: options?.focusRealmId,
    proseEngine: options?.proseEngine || 'procedural',
    respectPlayerSafeMode: options?.respectPlayerSafeMode ?? respectPlayerSafeGlobal,
    startYear: options?.startYear,
    endYear: options?.endYear ?? world.currentYear,
  };

  const safeMode = effectiveOptions.respectPlayerSafeMode || respectPlayerSafeGlobal;
  const focalHub = extractDramaAndFocalHub(world, effectiveOptions);
  const blueprint = buildStoryBlueprint(world, focalHub, effectiveOptions);
  if (!blueprint) {
    return { blueprint: null, chapters: [] };
  }

  const chars = world.characters || [];
  const realms = world.realms || [];
  const burgs = world.burgs || [];
  const charById = new Map(chars.map((c) => [c.id, c]));
  const realmById = new Map(realms.map((r) => [r.id, r]));
  const burgById = new Map(burgs.map((b) => [b.id, b]));
  const eventById = new Map<string, HistoricalEvent>(
    (world.history || []).map((h) => [h.id, h])
  );

  // Pre-index burgs by realm and memoize incoming claims per realm across chapters
  const burgIdsByRealm = new Map<string, Set<string>>();
  for (const b of burgs) {
    if (!b.stateId) continue;
    let set = burgIdsByRealm.get(b.stateId);
    if (!set) {
      set = new Set<string>();
      burgIdsByRealm.set(b.stateId, set);
    }
    set.add(b.id);
  }
  const incomingClaimsCache = new Map<string, string[]>();
  const getIncomingClaims = (realmId?: string): string[] => {
    if (!realmId) return [];
    let cached = incomingClaimsCache.get(realmId);
    if (!cached) {
      cached = resolveIncomingClaimNames(realmId, chars, realmById, burgIdsByRealm);
      incomingClaimsCache.set(realmId, cached);
    }
    return cached;
  };

  const grammar = new BookGrammarExpander(
    `${world.settings?.seed || 'atlas'}-${blueprint.focalHub.hubBurg?.id || 'hub'}-${effectiveOptions.length}`
  );

  const chapters: CompendiumChapter[] = blueprint.chapters.map((spec, idx) => {
    grammar.advanceChapterStep(spec.chapterNum);

    const pov = charById.get(spec.povCharId) || blueprint.cast[spec.povRole].char;
    const narrator = charById.get(spec.effectiveNarratorId) || pov;
    const foil = charById.get(spec.foilCharId) || blueprint.cast.challenger.char;
    const povRealm = pov.realmId ? realmById.get(pov.realmId) : blueprint.focalHub.hubRealm;
    const foilRealm = foil.realmId ? realmById.get(foil.realmId) : undefined;
    const locationBurg = spec.locationBurgId
      ? burgById.get(spec.locationBurgId)
      : blueprint.focalHub.hubBurg;
    const primaryEvent = spec.primaryEventId ? eventById.get(spec.primaryEventId) : undefined;
    const backgroundEvents = spec.backgroundEventIds
      .map((id) => eventById.get(id))
      .filter((e): e is HistoricalEvent => Boolean(e));

    const povName = (pov.name || 'Unnamed').trim();
    const narratorName = (narrator.name || 'Unnamed').trim();
    const foilName = (foil.name || 'Unnamed').trim();

    const ctx: StoryletContext = {
      chapter: spec,
      blueprint,
      pov,
      narrator,
      foil,
      povPronouns: resolveCharacterPronouns(pov),
      narratorPronouns: resolveCharacterPronouns(narrator),
      foilPronouns: resolveCharacterPronouns(foil),
      povFirstName: povName.split(/\s+/)[0] || povName,
      narratorFirstName: narratorName.split(/\s+/)[0] || narratorName,
      foilFirstName: foilName.split(/\s+/)[0] || foilName,
      povRealm,
      foilRealm,
      locationBurg,
      primaryEvent,
      backgroundEvents,
      respectPlayerSafeMode: safeMode,
      incomingClaimNames: getIncomingClaims(povRealm?.id),
      activeHookSummary: buildHookSummary(narrator, foil) || buildHookSummary(pov, foil),
      warName: resolveWarName(world, povRealm?.id, foilRealm?.id, realmById, primaryEvent),
      allCharacters: chars,
      allBurgs: burgs,
      allRealms: realms,
      allReligions: world.religions || [],
      allCultures: world.cultures || [],
      year: spec.year,
      chapterIndex: idx,
      totalChapters: blueprint.chapters.length,
    };

    let bodyMarkdown = '';
    if (spec.sceneType === 'epilogue_ensemble') {
      bodyMarkdown = renderEpilogueBody(ctx, grammar);
    } else {
      const b1 = renderBeatWithFallback(1, OPENER_STORYLETS, ctx, grammar);
      const b2 = renderBeatWithFallback(2, OPENER_STORYLETS, ctx, grammar);
      const b3 = renderBeatWithFallback(3, CATALYST_STORYLETS, ctx, grammar);
      const b4 = renderBeatWithFallback(4, DIALOGUE_FRICTION_STORYLETS, ctx, grammar);
      const b5 = renderBeatWithFallback(5, CLOSER_STORYLETS, ctx, grammar);
      bodyMarkdown = joinUniqueParagraphs([b1, b2, b3, b4, b5]);
    }

    // Stage 4 Coherence Check: sanitize artifacts and guarantee non-empty prose
    let sanitizedBody = sanitizeCompiledProse(bodyMarkdown);
    if (!sanitizedBody) {
      const place = locationBurg?.name || povRealm?.name || 'the realm';
      sanitizedBody = primaryEvent?.description
        ? `${primaryEvent.description}\n\nIn ${place}, ${narratorName} and ${foilName} stood at the turning of ${spec.timeframeLabel}.`
        : `In ${spec.timeframeLabel}, ${narratorName} confronted ${foilName} within ${place}, reshaping the fate of ${povRealm?.name || 'the realm'}.`;
    }

    const rawEpigraph = blueprint.cast[spec.povRole]?.epigraphQuote;
    const castEpigraph = rawEpigraph && rawEpigraph.trim() ? rawEpigraph.trim() : undefined;

    const linkedIds = Array.from(
      new Set([
        `lore_char_${pov.id}`,
        ...(narrator.id !== pov.id ? [`lore_char_${narrator.id}`] : []),
        `lore_char_${foil.id}`,
        ...(locationBurg ? [`lore_burg_${locationBurg.id}`] : []),
        ...(povRealm ? [`lore_state_${povRealm.id}`] : []),
        ...(foilRealm && foilRealm.id !== povRealm?.id ? [`lore_state_${foilRealm.id}`] : []),
      ])
    );

    const summary = `Act ${spec.act} · POV: ${narratorName}${
      narrator.id !== pov.id ? ` (Regent for ${povName})` : ''
    } · ${spec.timeframeLabel}${locationBurg ? ` at ${locationBurg.name}` : ''}`;

    return {
      id: `lore_fiction_ch_${spec.chapterNum}`,
      volumeId: 'fiction',
      category: 'The High Sagas & Epics',
      name: spec.title,
      summary,
      body_markdown: sanitizedBody,
      epigraph: castEpigraph,
      plates: povRealm
        ? [
            {
              type: 'heraldry',
              targetId: povRealm.id,
              caption: `Standard of ${povRealm.name} (${spec.timeframeLabel})`,
            },
          ]
        : [],
      linkedIds,
      backlinks: [],
      chapterOrder: spec.chapterNum,
      isLocked: false,
      isSecret: false,
      isSynthesized: true,
      stateId: povRealm?.id,
      burgId: locationBurg?.id,
      characterId: narrator.id,
      tags: [
        'Novel',
        `Act ${spec.act}`,
        spec.sceneType.replace(/_/g, ' '),
        ...(povRealm ? [povRealm.name] : []),
      ],
    };
  });

  return { blueprint, chapters };
}