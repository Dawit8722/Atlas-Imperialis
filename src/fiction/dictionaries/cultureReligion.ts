import type { Culture, Religion, WorldState } from '../../types/world';
import type { GrammarExpanderApi } from '../types';

export interface CultureReligionFlavor {
  sacredProps: string[];
  oaths: string[];
  liturgicalNotes: string[];
}

const RELIGION_PRESETS: Array<{ match: RegExp; flavor: CultureReligionFlavor }> = [
  {
    match: /haqq|qadi|crescent|star|al-haqq/i,
    flavor: {
      sacredProps: [
        'sapphire prayer-stones clicking beside an astronomical hourglass',
        'brass jurist bells and indigo-ruled commentary scrolls',
      ],
      oaths: [
        'By the Balance of Al-Haqq, no ink dries unseen.',
        'Truth outweighs steel when the stars turn cold.',
      ],
      liturgicalNotes: [
        'from the courtyard minaret, the evening call threaded through the chill stone arches',
      ],
    },
  },
  {
    match: /ormazd|flame|fire|ash|sun|hearth/i,
    flavor: {
      sacredProps: [
        'everburning cedar hearth-embers and bronze truth-scales',
        'ash-darkened fire-braziers casting orange ribs across the mortar',
      ],
      oaths: [
        'Before the Undying Ember, crooked oaths rot in the throat.',
        'May the Sacred Flame scorch the hand that breaks salt.',
      ],
      liturgicalNotes: [
        'priests fed dry resin onto the courtyard brazier until sparks climbed toward the eaves',
      ],
    },
  },
  {
    match: /aurelius|saint|fellowship|cross|cathedral|abbey|church/i,
    flavor: {
      sacredProps: [
        'cracked bronze matins bells, mendicant oak staves, and reliquary wax',
        'iron-bound psalters dripping beeswax onto the flagstones',
      ],
      oaths: [
        'By Saint Aurelius’s broken staff, mercy costs dearer than vengeance.',
        'Keep faith with the bells, though every wall fall inward.',
      ],
      liturgicalNotes: [
        'the abbey vesper bell tolled slow and flat across the wet roofs',
      ],
    },
  },
  {
    match: /varang|norr|rune|sea|yule|odin|storm|sky/i,
    flavor: {
      sacredProps: [
        'carved whalebone Yule blot horns and salt-grey oar-thole tallies',
        'basalt runestones bound in twisted bog-iron wire',
      ],
      oaths: [
        'By oar-thole and cold tide, a broken oath drowns its speaker.',
        'No shieldwall lasts if kinship cracks behind the lines.',
      ],
      liturgicalNotes: [
        'skalds murmured stave-oaths over horn cups dark with bog-myrtle ale',
      ],
    },
  },
];

const FALLBACK_FLAVOR: CultureReligionFlavor = {
  sacredProps: [
    'stained vellum chronicles and brass sanctuary candlesticks',
    'carved ancestral boundary stones and oiled leather hymnals',
  ],
  oaths: [
    'An oath sworn over iron binds deeper than gold.',
    'Heaven keeps longer ledgers than any chancery clerk.',
  ],
  liturgicalNotes: [
    'distant sanctuary chimes marked the changing of the watch',
  ],
};

export function resolveCultureReligionFlavor(
  realmReligionName: string | undefined,
  realmCultureName: string | undefined,
  world: Pick<WorldState, 'religions' | 'cultures'>
): CultureReligionFlavor {
  const religion: Religion | undefined = (world.religions || []).find(
    (r) => r.name.toLowerCase() === (realmReligionName || '').toLowerCase()
  );
  const culture: Culture | undefined = (world.cultures || []).find(
    (c) => c.name.toLowerCase() === (realmCultureName || '').toLowerCase()
  );

  const probe = `${religion?.name || ''} ${religion?.deity || ''} ${religion?.sacredText || ''} ${religion?.theologyFamily || ''} ${culture?.heritage || ''} ${culture?.martialTradition || ''}`;
  for (const preset of RELIGION_PRESETS) {
    if (preset.match.test(probe)) {
      return preset.flavor;
    }
  }

  if (religion || culture) {
    return {
      sacredProps: [
        religion?.sacredText
          ? `brass-clasped copies of the *${religion.sacredText}* beside guttering tallow`
          : FALLBACK_FLAVOR.sacredProps[0],
        culture?.martialTradition
          ? `heraldic standards steeped in ${culture.martialTradition} tradition`
          : FALLBACK_FLAVOR.sacredProps[1],
      ],
      oaths: [
        religion?.deity
          ? `By ${religion.deity}, no crown stands unweighed.`
          : FALLBACK_FLAVOR.oaths[0],
        FALLBACK_FLAVOR.oaths[1],
      ],
      liturgicalNotes: [
        religion?.pilgrimageRite
          ? `pilgrims outside murmured the rites of ${religion.pilgrimageRite.toLowerCase()}`
          : FALLBACK_FLAVOR.liturgicalNotes[0],
      ],
    };
  }

  return FALLBACK_FLAVOR;
}

export function pickSacredProp(
  religionName: string | undefined,
  cultureName: string | undefined,
  world: Pick<WorldState, 'religions' | 'cultures'>,
  g: GrammarExpanderApi
): string {
  const fl = resolveCultureReligionFlavor(religionName, cultureName, world);
  return g.pick(fl.sacredProps, 'sacred_prop');
}

export function pickCulturalOath(
  religionName: string | undefined,
  cultureName: string | undefined,
  world: Pick<WorldState, 'religions' | 'cultures'>,
  g: GrammarExpanderApi
): string {
  const fl = resolveCultureReligionFlavor(religionName, cultureName, world);
  return g.pick(fl.oaths, 'cultural_oath');
}
