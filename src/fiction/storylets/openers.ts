import type { GrammarExpanderApi, Storylet, StoryletContext } from '../types';
import { renderBurgSetting } from '../dictionaries/burgAtmosphere';
import { pickSacredProp } from '../dictionaries/cultureReligion';
import { pickTraitGesture, pickTraitThought } from '../dictionaries/traitProse';
import { lowercaseLeadingWord } from '../../engine/namingEngine';

function childFrameNote(ctx: StoryletContext): string {
  if (ctx.pov.id === ctx.narrator.id) return '';
  return `Across the high oak chair, [[lore_char_${ctx.pov.id}|${ctx.pov.name}]] sat with ankles scarcely brushing the rushes while [[lore_char_${ctx.narrator.id}|${ctx.narrator.name}]] stood half a pace behind the velvet shoulder, measuring every baron’s bow on the young sovereign’s behalf.`;
}

export const OPENER_STORYLETS: Storylet[] = [
  // BEAT 1: THE TABLEAU
  {
    id: 'tableau_court_crisis',
    beat: 1,
    priority: 10,
    condition: (ctx) => ctx.chapter.sceneType === 'court_crisis',
    render: (ctx, g) => {
      const setting = renderBurgSetting(ctx.locationBurg, g);
      const prop = pickSacredProp(
        ctx.povRealm?.religion,
        ctx.povRealm?.culture,
        { religions: ctx.allReligions, cultures: ctx.allCultures },
        g
      );
      const gesture = pickTraitGesture(ctx.narrator, g);
      const regent = childFrameNote(ctx);
      return [
        `${ctx.chapter.timeframeLabel}. Beyond the narrow embrasures lay ${g.expand('#opening_weather#')}. ${setting}`,
        `Inside the timbered hall, ${g.expand('#light_source#')} guttered beside ${g.expand('#court_prop#')} and ${prop}. [[lore_char_${ctx.narrator.id}|${ctx.narrator.name}]] ${gesture}. ${regent}`.trim(),
      ].join('\n\n');
    },
  },
  {
    id: 'tableau_war_march',
    beat: 1,
    priority: 15,
    condition: (ctx) => ctx.chapter.sceneType === 'war_march',
    render: (ctx, g) => {
      const setting = renderBurgSetting(ctx.locationBurg, g);
      const gesture = pickTraitGesture(ctx.narrator, g);
      return [
        `${ctx.chapter.timeframeLabel}. Half a league below the baggage ridge, ${g.expand('#camp_detail#')} beneath ${g.expand('#opening_weather#')}. ${setting}`,
        `Under a damp canvas pavilion lit by ${g.expand('#light_source#')}, [[lore_char_${ctx.narrator.id}|${ctx.narrator.name}]] bent over charred route-slates and ${gesture}.`.trim(),
      ].join('\n\n');
    },
  },
  {
    id: 'tableau_battle_aftermath',
    beat: 1,
    priority: 16,
    condition: (ctx) => ctx.chapter.sceneType === 'battle_aftermath',
    render: (ctx, g) => {
      const setting = renderBurgSetting(ctx.locationBurg, g);
      const gesture = pickTraitGesture(ctx.narrator, g);
      return [
        `${ctx.chapter.timeframeLabel}. Dusk crept slowly over churned mud under ${g.expand('#opening_weather#')}. ${setting}`,
        `Smoke still smelled of damp horsehair and blistered alder shields when [[lore_char_${ctx.narrator.id}|${ctx.narrator.name}]] leaned against a dinted cartwheel and ${gesture}.`,
      ].join('\n\n');
    },
  },
  {
    id: 'tableau_shadow_intrigue',
    beat: 1,
    priority: 14,
    condition: (ctx) => ctx.chapter.sceneType === 'shadow_intrigue',
    render: (ctx, g) => {
      const setting = renderBurgSetting(ctx.locationBurg, g);
      const gesture = pickTraitGesture(ctx.narrator, g);
      return [
        `${ctx.chapter.timeframeLabel}. Only two narrow tallow sconces burned in the back passage despite ${g.expand('#opening_weather#')}. ${setting}`,
        `Behind bolted shutters, [[lore_char_${ctx.narrator.id}|${ctx.narrator.name}]] spread ${g.expand('#court_prop#')} across a low cedar bench and ${gesture}.`,
      ].join('\n\n');
    },
  },
  {
    id: 'tableau_exile_camp',
    beat: 1,
    priority: 15,
    condition: (ctx) => ctx.chapter.sceneType === 'exile_camp',
    render: (ctx, g) => {
      const gesture = pickTraitGesture(ctx.narrator, g);
      return [
        `${ctx.chapter.timeframeLabel}. Far from ancestral stone, ${g.expand('#opening_weather#')} swept across a borrowed river ferry and three hired sumpter mules.`,
        `By ${g.expand('#light_source#')} that threatened to die in every draft, [[lore_char_${ctx.narrator.id}|${ctx.narrator.name}]] tightened a mud-caked cloak-clasp and ${gesture}.`,
      ].join('\n\n');
    },
  },

  // BEAT 2: THE BURDEN
  {
    id: 'burden_ambition_and_vault',
    beat: 2,
    priority: 10,
    condition: (ctx) => ctx.chapter.sceneType !== 'epilogue_ensemble',
    render: (ctx, g) => {
      const thought = pickTraitThought(ctx.narrator, g);
      const debt = Math.round(ctx.povRealm?.budget?.domesticDebtOwed || 0);
      const treasury = Math.round(ctx.povRealm?.treasury || 0);
      const fiscalSentence =
        debt > 150
          ? `On the ledger’s crimson column sat ${debt.toLocaleString()} marks of domestic bonds against a shrinking ${treasury.toLocaleString()}-mark chest.`
          : treasury < 80
            ? `Scarcely ${treasury.toLocaleString()} marks lingered in the iron chest—barely enough to quiet one mutinous banner past the new moon.`
            : `Even with ${treasury.toLocaleString()} marks tallied in the coffers, every silver penny carried a baron’s tacit condition.`;

      const ambitionLine = ctx.pov.ambition
        ? `${ctx.povFirstName}’s own compass remained stubbornly fixed: *${lowercaseLeadingWord(ctx.pov.ambition, 'dynastic resolve').replace(/[.]+$/, '')}.*`
        : `${ctx.povFirstName} had bled too long to settle for half-measures.`;

      const secretLine =
        !ctx.respectPlayerSafeMode && ctx.pov.darkSecret && ctx.pov.darkSecret.trim().length > 6
          ? ` Beneath the mail and velvet, one private dread never loosened its grip—the whispered truth of ${lowercaseLeadingWord(ctx.pov.darkSecret)}.`
          : '';

      return `${ctx.narratorFirstName} knew well enough that ${thought}. ${fiscalSentence} ${ambitionLine}${secretLine}`;
    },
  },
];

export function renderBeatWithFallback(
  beat: 1 | 2 | 3 | 4 | 5,
  storylets: Storylet[],
  ctx: StoryletContext,
  g: GrammarExpanderApi
): string {
  const matches = storylets
    .filter((s) => s.beat === beat && s.condition(ctx))
    .sort((a, b) => (b.priority || 0) - (a.priority || 0));
  const pool = matches.slice(0, 4);
  if (pool.length === 0) {
    const fallback = storylets.find((s) => s.beat === beat);
    return fallback ? fallback.render(ctx, g) : '';
  }
  if (pool.length === 1) {
    return pool[0].render(ctx, g);
  }
  // Phase 4.6: Deterministic seeded weighted pick among top-N matches for storylet variety
  const seedKey = `${beat}|${ctx.pov?.id || ''}|${ctx.povRealm?.id || ''}|${ctx.primaryEvent?.year ?? ctx.chapter?.title ?? ''}`;
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedKey.length; i++) {
    h ^= seedKey.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const weights = pool.map((s, idx) => Math.max(1, (s.priority || 1) + (pool.length - idx)));
  const totalW = weights.reduce((a, b) => a + b, 0);
  let r = (h >>> 0) % totalW;
  let picked = pool[0];
  for (let i = 0; i < pool.length; i++) {
    r -= weights[i];
    if (r < 0) {
      picked = pool[i];
      break;
    }
  }
  return picked.render(ctx, g);
}
