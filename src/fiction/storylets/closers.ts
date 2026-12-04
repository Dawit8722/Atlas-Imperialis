import type { Character } from '../../types/world';
import type { Storylet, StoryletContext } from '../types';
import { pickTraitGesture } from '../dictionaries/traitProse';

function describeCharacterOutcome(c: Character, endYear: number, ctx: StoryletContext): string {
  const alive = c.deathYear === undefined ? c.isAlive !== false : c.deathYear >= endYear;
  const realm = ctx.allRealms.find((r) => r.id === c.realmId);
  const charLink = `[[lore_char_${c.id}|${c.name}]]`;
  if (!alive) {
    const cause = c.causeOfDeath ? c.causeOfDeath.toLowerCase() : 'cold iron and winter fever';
    return `Stone silence now claimed **${charLink}**, carried off in ${c.deathYear || endYear} AC by ${cause}; above the crypt hung the tarnished banner of House ${c.houseName || 'Unbroken'}, leaving the living to divide what oaths remained.`;
  }
  if (c.isImprisoned) {
    return `Behind bolted dungeon grates, **${charLink}** counted dripping water through winter—stripped of steel, yet still whispered of in tavern corners across ${realm?.name || 'the march'}.`;
  }
  if (c.isBanished) {
    return `Across the outer border ferries, **${charLink}** rode into grey exile, carrying little besides an old signet ring and an unforgiven ledger of grievances.`;
  }
  const ruler = realm && realm.rulerId === c.id;
  if (ruler) {
    const capBurg = ctx.allBurgs.find((b) => b.id === realm?.capitalBurgId) || ctx.locationBurg;
    const seatLink = capBurg
      ? `[[lore_burg_${capBurg.id}|${capBurg.name}]]`
      : `[[lore_state_${realm.id}|${realm.name}]]`;
    const debt = Math.round(realm.budget?.domesticDebtOwed || 0);
    const treasury = Math.round(realm.treasury || 0);
    const fiscalClause =
      debt > 0
        ? `scarred by ${debt.toLocaleString()} marks of debt and watchful vassals`
        : `balanced above ${treasury.toLocaleString()} marks in the royal chest and watchful vassals`;
    return `In the drafty high hall of ${seatLink}, **${charLink}** kept a guarded crown ${fiscalClause}.`;
  }
  const realmOrLocLink = realm
    ? `[[lore_state_${realm.id}|${realm.name}]]`
    : ctx.locationBurg
      ? `[[lore_burg_${ctx.locationBurg.id}|${ctx.locationBurg.name}]]`
      : 'the realm';
  return `Neither wholly broken nor at rest, **${charLink}** watched the frost thaw over ${realmOrLocLink}, sharpening new tallies for the spring thaw.`;
}

export const CLOSER_STORYLETS: Storylet[] = [
  {
    id: 'epilogue_ensemble',
    beat: 5,
    priority: 40,
    condition: (ctx) => ctx.chapter.sceneType === 'epilogue_ensemble',
    render: (ctx) => {
      const inc = ctx.blueprint.cast.incumbent.char;
      const ch = ctx.blueprint.cast.challenger.char;
      const sh = ctx.blueprint.cast.shadow.char;
      const endYear = ctx.blueprint.focalHub.endYear || ctx.year;
      const hubLink = ctx.locationBurg
        ? `[[lore_burg_${ctx.locationBurg.id}|${ctx.locationBurg.name}]]`
        : ctx.blueprint.focalHub.hubRealm
          ? `[[lore_state_${ctx.blueprint.focalHub.hubRealm.id}|${ctx.blueprint.focalHub.hubRealm.name}]]`
          : 'the realm';

      return [
        `### Reckoning at Year ${endYear} AC`,
        `By the close of ${endYear} AC, the winter rains fell alike over ${hubLink} and every broken border tower.`,
        `**I. The Crown’s Seat.** ${describeCharacterOutcome(inc, endYear, ctx)}`,
        `**II. The Rival Standard.** ${describeCharacterOutcome(ch, endYear, ctx)}`,
        `**III. Behind the Arras.** ${describeCharacterOutcome(sh, endYear, ctx)}`,
        `*History closed the parchment on ${endYear} AC—leaving the next spear-stroke to whoever first broke salt in spring.*`,
      ].join('\n\n');
    },
  },
  {
    id: 'closer_active_scheme',
    beat: 5,
    priority: 25,
    condition: (ctx) =>
      !ctx.respectPlayerSafeMode &&
      Boolean(ctx.narrator.activeScheme) &&
      ctx.chapter.sceneType !== 'epilogue_ensemble',
    render: (ctx, g) => {
      const scheme = ctx.narrator.activeScheme!;
      const gesture = pickTraitGesture(ctx.narrator, g);
      const targetChar = ctx.allCharacters.find((c) => c.id === scheme.targetId || c.name === scheme.targetName);
      const targetLink = targetChar ? `[[lore_char_${targetChar.id}|${scheme.targetName}]]` : `[[${scheme.targetName}]]`;
      return `When the chamberlain pulled the heavy door shut behind the guards, ${ctx.narratorFirstName} stayed alone beside the embers and ${gesture}. Elsewhere across the dark courtyard, the thread of *${scheme.type}* against ${targetLink} (${Math.round(scheme.progress || 0)}% spun) drew another silent notch tighter. ${g.expand('#turning_resolve#')}`;
    },
  },
  {
    id: 'closer_standard_turn',
    beat: 5,
    priority: 5,
    condition: (ctx) => ctx.chapter.sceneType !== 'epilogue_ensemble',
    render: (ctx, g) => {
      const gesture = pickTraitGesture(ctx.narrator, g);
      const nextChapter = ctx.blueprint.chapters[ctx.chapterIndex + 1];
      const nextTargetBurg = nextChapter
        ? ctx.allBurgs.find((b) => b.id === nextChapter.locationBurgId)
        : undefined;
      const horizon = nextTargetBurg && nextTargetBurg.id !== ctx.locationBurg?.id
        ? ` Before first cockcrow, fresh outriders would already be galloping toward [[lore_burg_${nextTargetBurg.id}|${nextTargetBurg.name}]].`
        : '';
      return `${ctx.narratorFirstName} pressed warm scarlet wax onto the final writ and ${gesture}.${horizon} ${g.expand('#turning_resolve#')}`;
    },
  },
];
