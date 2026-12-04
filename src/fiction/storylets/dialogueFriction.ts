import type { Storylet, StoryletContext } from '../types';
import { pickCulturalOath } from '../dictionaries/cultureReligion';
import { pickTraitDialogueTone, pickTraitGesture } from '../dictionaries/traitProse';

function getCharEpigraph(ctx: StoryletContext): string {
  const raw = ctx.blueprint.cast[ctx.chapter.povRole]?.epigraphQuote || 'Gold buys spears; blood keeps them.';
  return raw.replace(/^["']|["']$/g, '');
}

export const DIALOGUE_FRICTION_STORYLETS: Storylet[] = [
  {
    id: 'blackmail_confrontation',
    beat: 4,
    priority: 30,
    condition: (ctx) => !ctx.respectPlayerSafeMode && Boolean(ctx.activeHookSummary),
    render: (ctx, g) => {
      const gesture = pickTraitGesture(ctx.foil, g);
      const tone = pickTraitDialogueTone(ctx.narrator);
      return [
        `Without raising a voice, [[lore_char_${ctx.narrator.id}|${ctx.narrator.name}]] slid a folded linen packet across the hearth-table—${ctx.activeHookSummary}. [[lore_char_${ctx.foil.id}|${ctx.foil.name}]] went rigid and ${gesture}, the color draining down beneath ${ctx.foilPronouns.poss} collar.`,
        `"You swore that ink was burned," ${ctx.foilFirstName} whispered.`,
        `"Nothing is buried while I still hold the spade," ${ctx.narratorFirstName} replied ${tone}. "${getCharEpigraph(ctx)}"`,
      ].join('\n\n');
    },
  },
  {
    id: 'spymaster_warns_of_claim',
    beat: 4,
    priority: 25,
    condition: (ctx) =>
      ctx.foil.role === 'Spymaster' && ctx.incomingClaimNames.length > 0,
    render: (ctx, g) => {
      const gesture = pickTraitGesture(ctx.foil, g);
      const reaction =
        ctx.narrator.personalityTraits.includes('Wrathful')
          ? g.expand('#reaction_sharp#')
          : g.expand('#reaction_calm#');
      const claimants = ctx.incomingClaimNames.slice(0, 3).join(', ');
      const placeLink = ctx.locationBurg
        ? `[[lore_burg_${ctx.locationBurg.id}|${ctx.locationBurg.name}]]`
        : ctx.povRealm
          ? `[[lore_state_${ctx.povRealm.id}|${ctx.povRealm.name}]]`
          : 'the Crown';
      return [
        `[[lore_char_${ctx.foil.id}|${ctx.foil.name}]] laid ${ctx.incomingClaimNames.length} wax-sealed dispatches across the slate board. "${g.expand('#warning_opener#')}," the Spymaster murmured, and ${gesture}. "${claimants} are already crying forged charters against ${placeLink} before the mud even stiffens."`,
        `${ctx.narratorFirstName} ${reaction}. "${getCharEpigraph(ctx)}"`,
      ].join('\n\n');
    },
  },
  {
    id: 'marshal_or_war_dispute',
    beat: 4,
    priority: 20,
    condition: (ctx) =>
      ctx.chapter.sceneType === 'war_march' ||
      ctx.chapter.sceneType === 'battle_aftermath' ||
      ctx.foil.role === 'Marshal',
    render: (ctx, g) => {
      const foilGesture = pickTraitGesture(ctx.foil, g);
      const oath = pickCulturalOath(
        ctx.povRealm?.religion,
        ctx.povRealm?.culture,
        { religions: ctx.allReligions, cultures: ctx.allCultures },
        g
      );
      const povTone = pickTraitDialogueTone(ctx.narrator);
      return [
        `[[lore_char_${ctx.foil.id}|${ctx.foil.name}]] tapped an iron gauntlet against the supply tallies and ${foilGesture}. "Half the levy spears have seen neither silver nor dry boots since harvest. Ask them to cross one more flooded ford on promises, and they will melt back into the hedgerows by dawn."`,
        `${ctx.narratorFirstName} answered ${povTone}. "${oath} Hold the crossings till sunrise—the coin will follow the banner, not lead it."`,
      ].join('\n\n');
    },
  },
  {
    id: 'court_counsel_friction',
    beat: 4,
    priority: 5,
    condition: (ctx) => ctx.chapter.sceneType !== 'epilogue_ensemble',
    render: (ctx, g) => {
      const foilGesture = pickTraitGesture(ctx.foil, g);
      const reaction = g.expand('#reaction_calm#');
      const tone = pickTraitDialogueTone(ctx.narrator);
      return [
        `[[lore_char_${ctx.foil.id}|${ctx.foil.name}]] leaned closer over the candles and ${foilGesture}. "${g.expand('#warning_opener#')}. Even loyal houses wait to see whose seal hardens first before they risk another spear."`,
        `${ctx.narratorFirstName} ${reaction}, then spoke ${tone}. "${getCharEpigraph(ctx)}"`,
      ].join('\n\n');
    },
  },
];
