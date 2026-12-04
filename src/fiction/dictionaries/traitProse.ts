import type { Character } from '../../types/world';
import type { GrammarExpanderApi } from '../types';

export interface TraitProseEntry {
  gestures: string[];
  thoughts: string[];
  dialogueTone: string;
}

export const TRAIT_PROSE: Record<string, TraitProseEntry> = {
  Scarred: {
    gestures: [
      'traced the pale ridge dividing jaw from brow',
      'rubbed a stiff, scar-drawn knuckle across the pommel',
    ],
    thoughts: [
      'old steel never quite stops aching when the wind shifts north',
    ],
    dialogueTone: 'with a gravelly rasp honed by old campaign dust',
  },
  Scaly: {
    gestures: [
      'drew a linen sleeve down over dry, flaking wrists',
      'touched two fingers uneasily to a chalky patch along the throat',
    ],
    thoughts: [
      'court lanterns always burned too bright near disfigurement',
    ],
    dialogueTone: 'keeping one shoulder turned from the torchlight',
  },
  Gluttonous: {
    gestures: [
      'tore gristle from a cold shank of salted mutton',
      'wiped roast grease from a damp sleeve before speaking',
    ],
    thoughts: [
      'lean winters made a fool of men who refused an extra trencher',
    ],
    dialogueTone: 'between heavy swallows of spiced wine',
  },
  Drunkard: {
    gestures: [
      'tipped another measure of sour vintage before noon',
      'steadied a trembling pewter cup with both thumbs',
    ],
    thoughts: [
      'the first flagon blunted the ledger’s arithmetic; the third silenced the ghosts',
    ],
    dialogueTone: 'with wet, deliberate slowness',
  },
  One_Eyed: {
    gestures: [
      'adjusted the oiled black calfskin patch over an empty socket',
      'turned the blind side away from the tall lancet window',
    ],
    thoughts: [
      'one good eye sufficed to count traitors in any council chamber',
    ],
    dialogueTone: 'tilting the chin to fix the speaker with a single unblinking stare',
  },
  Journaller: {
    gestures: [
      'dipped a frost-stiff quill into a brass-clasped field ledger',
      'blotted fresh iron-gall ink with fine grey sand',
    ],
    thoughts: [
      'every whispered promise vanished unless anchored in nib and margin',
    ],
    dialogueTone: 'without lifting eyes from the ruled parchment',
  },
  Flagellant: {
    gestures: [
      'winced as coarse wool rubbed fresh crimson welts beneath the collar',
      'pressed scarred knuckles flat against the cold stone sill',
    ],
    thoughts: [
      'pain was the only coin heaven still honored at par',
    ],
    dialogueTone: 'in a taut, penitent whisper',
  },
  Pregnant: {
    gestures: [
      'rested a protective palm lightly against the swell beneath a heavy wool mantle',
      'shifted slowly on the cushioned oak settle to ease the weight',
    ],
    thoughts: [
      'every treaty signed today bought or stole the air a child would breathe tomorrow',
    ],
    dialogueTone: 'with fierce, measured stillness',
  },
  Madness_Cosmetics: {
    gestures: [
      'smoothed cold chalk-and-lead paste over dry skin before the silvered glass',
      'tapped painted fingertips impatiently against the goblet rim',
    ],
    thoughts: [
      'if the court demanded a mask, let it glare back white as limestone',
    ],
    dialogueTone: 'with bright, unsettling precision',
  },
  Brave: {
    gestures: [
      'squared mail-clad shoulders toward the windward battlements',
      'slapped a bare palm over the map beside the exposed river ford',
    ],
    thoughts: [
      'hesitation bled more men dry than any winter ambush',
    ],
    dialogueTone: 'flatly, without sparing a glance for retreat routes',
  },
  Craven: {
    gestures: [
      'measured the distance between the hearth bench and the postern door',
      'folded damp hands tight inside heavy fur cuffs',
    ],
    thoughts: [
      'heroes filled barrow-mounds while cautious men kept warm sheets',
    ],
    dialogueTone: 'lowering the voice whenever guards crossed the gallery',
  },
  Greedy: {
    gestures: [
      'weighed a clipped silver groat idly between thumb and forefinger',
      'ran one knuckle down the column of customs arrears',
    ],
    thoughts: [
      'banners rotted in rain; only mint-stamped silver held the mercenaries past Michaelmas',
    ],
    dialogueTone: 'clipping every phrase like a cautious banker',
  },
  Zealous: {
    gestures: [
      'kissed the worn bronze reliquary pinned at the collarbone',
      'drew an ash-smeared thumb across the breastplate before answering',
    ],
    thoughts: [
      'earthly compacts bent to dust if severed from sacred law',
    ],
    dialogueTone: 'as though pronouncing judgment before an unseen altar',
  },
  Paranoid: {
    gestures: [
      'checked the wax lip of every flagon before letting it touch the cup',
      'angled the chair so no tapestry fell behind the spine',
    ],
    thoughts: [
      'smiling kinsmen always hid the sharpest bodkins under their sleeves',
    ],
    dialogueTone: 'testing each syllable as if expecting a scribe behind the screen',
  },
  Sadistic: {
    gestures: [
      'turned a dull ivory dagger point over and over against the tabletop',
      'watched the envoy’s throat swallow before offering a seat',
    ],
    thoughts: [
      'a public example purchased three seasons of quiet from the lesser barons',
    ],
    dialogueTone: 'with chilly, unhurried amusement',
  },
  Deceitful: {
    gestures: [
      'slipped an unsealed draft beneath a heap of grain tallies',
      'held a warm, practiced smile that never quite reached the eyes',
    ],
    thoughts: [
      'truth belonged in the treasury vault—spent rarely and never in full coin',
    ],
    dialogueTone: 'folding a half-truth neatly inside courtly courtesy',
  },
  Ambitious: {
    gestures: [
      'drew a fingernail along the ink border separating duchy from kingdom',
      'paced the length of the trestle like steel trapped in a scabbard',
    ],
    thoughts: [
      'second place in the herald’s roll was merely another word for forgotten',
    ],
    dialogueTone: 'with crisp, restless certainty',
  },
  Just: {
    gestures: [
      'laid both open palms flat upon the charter stone',
      'aligned the wax weights squarely beside the balance pan',
    ],
    thoughts: [
      'a crown that twisted its own writs forfeited the right to summon spears',
    ],
    dialogueTone: 'in calm, unhurried cadence',
  },
  Wrathful: {
    gestures: [
      'brought a clenched gauntlet down hard enough to rattle the pewter',
      'bit back a curse as blood darkened the lower lip',
    ],
    thoughts: [
      'every diplomatic delay felt like mud flung upon drawn steel',
    ],
    dialogueTone: 'through clenched teeth',
  },
  Calm: {
    gestures: [
      'folded the dispatch slowly along its original creases',
      'watched tallow smoke curl upward without blinking',
    ],
    thoughts: [
      'panic ruined more sieges than battering rams ever did',
    ],
    dialogueTone: 'at an even, unhurried pitch that quieted the room',
  },
  Strategist: {
    gestures: [
      'shifted carved wooden lance-markers three leagues upstream on the vellum chart',
      'tapped the contour lines around the frost-bound bridge',
    ],
    thoughts: [
      'forage wagons decided campaigns weeks before horsemen met in the mud',
    ],
    dialogueTone: 'crisply, counting rations and horse-flesh by breath',
  },
  Recluse: {
    gestures: [
      'pulled the heavy curtain half-shut against the courtyard glare',
      'stepped back toward the shadow of the pillar',
    ],
    thoughts: [
      'crowds smelled of garlic, ambition, and bad faith',
    ],
    dialogueTone: 'from the darker edge of the hearthlight',
  },
};

function normalizeTraitKey(raw: string): string {
  const cleaned = raw.trim().replace(/[\s-]+/g, '_');
  if (TRAIT_PROSE[cleaned]) return cleaned;
  const lower = cleaned.toLowerCase();
  if (lower.includes('one_eye') || lower.includes('oneeye')) return 'One_Eyed';
  if (lower.includes('scar')) return 'Scarred';
  if (lower.includes('scaly') || lower.includes('leper')) return 'Scaly';
  if (lower.includes('glutton')) return 'Gluttonous';
  if (lower.includes('drunk')) return 'Drunkard';
  if (lower.includes('journal') || lower.includes('chronicl') || lower.includes('scholar')) return 'Journaller';
  if (lower.includes('flagel')) return 'Flagellant';
  if (lower.includes('pregnan')) return 'Pregnant';
  if (lower.includes('lunatic') || lower.includes('mad') || lower.includes('cosmetic')) return 'Madness_Cosmetics';
  if (lower.includes('brave') || lower.includes('gallant')) return 'Brave';
  if (lower.includes('craven') || lower.includes('coward')) return 'Craven';
  if (lower.includes('greed') || lower.includes('avaric')) return 'Greedy';
  if (lower.includes('zeal') || lower.includes('pious')) return 'Zealous';
  if (lower.includes('paranoi')) return 'Paranoid';
  if (lower.includes('sadist') || lower.includes('cruel')) return 'Sadistic';
  if (lower.includes('deceit') || lower.includes('schem') || lower.includes('shrewd')) return 'Deceitful';
  if (lower.includes('ambiti')) return 'Ambitious';
  if (lower.includes('just') || lower.includes('honest')) return 'Just';
  if (lower.includes('wrath') || lower.includes('fierce')) return 'Wrathful';
  if (lower.includes('calm') || lower.includes('patient')) return 'Calm';
  if (lower.includes('strateg') || lower.includes('tactic') || lower.includes('organizer')) return 'Strategist';
  if (lower.includes('reclus') || lower.includes('shy')) return 'Recluse';
  return 'Calm';
}

export function getCharacterTraitKeys(char: Character): string[] {
  const raw = [
    ...(char.personalityTraits || []),
    ...(char.v17Traits || []),
    ...(char.congenitalTraits || []),
    ...(char.physicalHealthTraits || []),
    ...(char.lifestyleTraits || []),
    ...(char.commanderTraits || []),
  ];
  const keys = raw.map(normalizeTraitKey);
  if ((char.monthsPregnant || 0) > 0 && !keys.includes('Pregnant')) {
    keys.unshift('Pregnant');
  }
  return Array.from(new Set(keys.length > 0 ? keys : ['Calm']));
}

export function pickTraitGesture(char: Character, g: GrammarExpanderApi): string {
  const keys = getCharacterTraitKeys(char);
  const chosenKey = g.pick(keys, `trait_key_${char.id}`);
  const entry = TRAIT_PROSE[chosenKey] || TRAIT_PROSE.Calm;
  return g.pick(entry.gestures, `trait_gesture_${chosenKey}`);
}

export function pickTraitThought(char: Character, g: GrammarExpanderApi): string {
  const keys = getCharacterTraitKeys(char);
  const chosenKey = keys[0] || 'Calm';
  const entry = TRAIT_PROSE[chosenKey] || TRAIT_PROSE.Calm;
  return g.pick(entry.thoughts, `trait_thought_${chosenKey}`);
}

export function pickTraitDialogueTone(char: Character): string {
  const keys = getCharacterTraitKeys(char);
  const entry = TRAIT_PROSE[keys[0] || 'Calm'] || TRAIT_PROSE.Calm;
  return entry.dialogueTone;
}
