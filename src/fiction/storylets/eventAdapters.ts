import type { HistoricalEvent } from '../../types/world';
import type { GrammarExpanderApi, Storylet, StoryletContext } from '../types';
import { sanitizeChronicleText } from '../../engine/namingEngine';

function stripRawDiceAndCaps(text: string): string {
  return sanitizeChronicleText(text)
    .replace(/\[[^\]]*\][+-]?\d*=\d+/g, '')
    .replace(/\b(?:Atk|Def)\s+vs\s+/gi, '')
    .replace(/⚡/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function narrateBattleEvent(ev: HistoricalEvent, g: GrammarExpanderApi): string {
  const desc = stripRawDiceAndCaps(ev.description || ev.title || '');
  const lower = desc.toLowerCase();

  const anomalyMatch = desc.match(/(Boreal Glacial Squall|Scorching Heatwave|Heavy Blizzard|Autumn Gale|Sea Pack Ice|Alpine Whiteout)/i);
  const weatherPhrase = anomalyMatch
    ? `amid a blinding ${anomalyMatch[1].toLowerCase()}`
    : `under ${g.expand('#opening_weather#').split(' ')[0]} storm clouds`;

  const sallyMatch = desc.match(/(\d+)\s+(?:men|garrison|defenders)\s+sallied/i);
  const opener =
    sallyMatch || lower.includes('sallied')
      ? `When the besieged garrison${sallyMatch ? ` of ${sallyMatch[1]} men` : ''} burst through the postern gate in a desperate sally,`
      : lower.includes('naval') || lower.includes('sea')
        ? `As oar-banks churned white spray across steep swells,`
        : `As the two shieldwalls ground together along the blood-slick approaches,`;

  const atkLoss = Number(ev.meta?.attackerLosses || 0);
  const defLoss = Number(ev.meta?.defenderLosses || 0);
  const civLoss = Number(ev.meta?.civilianLosses || 0);
  const totalCas = atkLoss + defLoss || Number(ev.meta?.totalCasualties || 0);

  const clashFlavor =
    totalCas >= 800
      ? 'both flanks buckled beneath pike and billhook until flight turned into slaughter'
      : totalCas >= 250
        ? 'superior discipline slowly stove in the opposing center spear by spear'
        : 'neither banner yielded more than a spear’s length before failing light parted the lines';

  const plunderLine =
    civLoss > 0
      ? `Exhausted and starved of coin, stragglers broke ranks to torch the outer wards, leaving ${civLoss.toLocaleString()} townsfolk dead in the embers.`
      : totalCas > 0
        ? `When horns sounded the recall, ${totalCas.toLocaleString()} fighting men lay cold along the ditches.`
        : 'Outriders brought word before dusk had settled across the towers.';

  return `${opener} ${weatherPhrase}, ${clashFlavor}. ${plunderLine}`;
}

function narrateHistoricalCatalyst(ctx: StoryletContext, g: GrammarExpanderApi): string {
  const ev = ctx.primaryEvent;
  if (!ev) {
    const locLink = ctx.locationBurg
      ? `[[lore_burg_${ctx.locationBurg.id}|${ctx.locationBurg.name}]]`
      : ctx.povRealm
        ? `[[lore_state_${ctx.povRealm.id}|${ctx.povRealm.name}]]`
        : 'the capital';
    return `${g.expand('#courier_arrival#')}. Dispatches confirmed that tax-wagons bound for ${locLink} had been halted at the river barrier, leaving barons and burghers murmuring of an empty treasury.`;
  }

  const id = (ev.id || '').toLowerCase();
  const titleLower = (ev.title || '').toLowerCase();
  const cleanDesc = stripRawDiceAndCaps(ev.description || ev.title);

  if (id.startsWith('hist_battle') || id.startsWith('hist_naval') || ev.category === 'Battle') {
    return `${g.expand('#courier_arrival#')}. ${narrateBattleEvent(ev, g)} Word of **${ev.title}** reached ${ctx.narratorFirstName} before the mud had dried upon the messenger’s boots.`;
  }

  if (id.startsWith('hist_plot_murder') || ev.category === 'Assassination') {
    if (ctx.respectPlayerSafeMode && ctx.pov.id !== ev.primaryActorId) {
      return `${g.expand('#courier_arrival#')}, pale to the hairline. Word ran through the galleries like cold draughts: **${ev.title}**. ${cleanDesc}`;
    }
    return `Silent steel moved faster than heraldry in ${ev.year} AC: **${ev.title}**. ${cleanDesc}`;
  }

  if (id.startsWith('hist_bankruptcy') || titleLower.includes('bankruptcy')) {
    return `At noon the counting-house bells rang only once before falling mute. **${ev.title}** had laid bare the Crown’s hollow credit: ${cleanDesc}`;
  }

  if (id.startsWith('hist_exclave') || id.startsWith('hist_merc') || id.startsWith('hist_resist')) {
    return `${g.expand('#courier_arrival#')} carrying a torn wax seal. **${ev.title}**: ${cleanDesc}`;
  }

  if (id.startsWith('hist_trial') || id.startsWith('hist_flee') || ev.category === 'Justice & Trials') {
    return `Before silent benches and iron-halberd guards, the clerk unrolled the docket for **${ev.title}**. ${cleanDesc}`;
  }

  return `${g.expand('#courier_arrival#')}. Across the vellum lay stark news of **${ev.title}** (${ev.year} AC): ${cleanDesc}`;
}

export const CATALYST_STORYLETS: Storylet[] = [
  {
    id: 'catalyst_event_driven',
    beat: 3,
    priority: 10,
    condition: (ctx) => ctx.chapter.sceneType !== 'epilogue_ensemble',
    render: (ctx, g) => {
      const mainPara = narrateHistoricalCatalyst(ctx, g);
      const bg = ctx.backgroundEvents[0];
      if (!bg) return mainPara;
      const bgClean = stripRawDiceAndCaps(bg.description || bg.title);
      return `${mainPara}\n\nNor did trouble ride alone: word drifted up from the outer shires of *${bg.title}* — ${bgClean}`;
    },
  },
];
