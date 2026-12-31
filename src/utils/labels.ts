// src/utils/labels.ts
// Phase 1 Original IP Display-Name Layer:
// Internal trait/stat/currency IDs stay untouched for 100% save & audit compatibility.
// All player-visible UI, wiki tables, and chronicles render these original labels.

export const STAT_LABELS = {
  MARTIAL: 'Command',
  DIPLOMACY: 'Counsel',
  STEWARDSHIP: 'Provision',
  INTRIGUE: 'Guile',
  LEARNING: 'Lore',
  PROWESS: 'Valor',
  martial: 'Command',
  diplomacy: 'Counsel',
  stewardship: 'Provision',
  intrigue: 'Guile',
  learning: 'Lore',
  prowess: 'Valor',
} as const;

export const CURRENCY_LABELS = {
  prestige: 'Renown',
  piety: 'Devotion',
  dread: 'Awe',
  gravitas: 'Gravitas',
} as const;

export const JARGON_LABELS = {
  hook: 'leverage',
  hooks: 'bonds',
  scheme: 'plot',
  schemes: 'plots',
} as const;

export const COURT_ROLE_LABELS: Record<string, string> = {
  'Court Jester': 'Motley Fool',
  'Court Physician': 'Physicker',
  'Royal Cupbearer': 'Crown Taster',
  'Grand Antiquarian': 'Keeper of Relics',
};

/**
 * Original display labels for distinctive traits (internal IDs remain immutable).
 * Generic English words (Brave, Greedy, Genius, Calm, Beautiful, Scarred, Wounded)
 * are preserved as-is, and RealmSmith coinages (*_Blood) are preserved.
 */
export const TRAIT_DISPLAY_NAMES: Record<string, string> = {
  // Distinctive physical / congenital / health renames
  Hashishiyah: 'Lotus-Eater',
  Hastiluder: 'Lists Champion',
  Forder: 'Ford Crosser',
  'Born in the Purple': 'Cradle-Crowned',
  'Whole of Body': 'Iron Constitution',
  'Pure-Blooded': 'Unbroken Line',
  Herculean: 'Iron-Sinewed',
  Herculean_Blood: 'Iron-Sinewed Blood',
  Fecund: 'Prolific',
  Inbred: 'Kin-Tainted',
  Bleeder: 'Thin-Blooded',
  Scaly: 'Scale-Skinned',
  Spindly: 'Reed-Limbed',
  Wheezing: 'Wind-Broken',
  'Great Pox': 'Crimson Pox',
  'Lovers Pox': 'Amorous Blight',
  'Lover’s Pox': 'Amorous Blight',
  "Lover's Pox": 'Amorous Blight',
  August: 'Crown-Anointed',
  Kinslayer: 'Blood-Guilty',
  'Familial Kinslayer': 'House-Guilty',
  'Paragon of Virtue': 'Virtue-Exemplar',
  'Religious Icon': 'Living Saint',
  'Miracle Worker': 'Wonder-Worker',
  Heresiarch: 'Schism-Bringer',
  'Court Jester': 'Motley Fool',
  'Court Physician': 'Physicker',
  'Royal Cupbearer': 'Crown Taster',
  'Grand Antiquarian': 'Keeper of Relics',
  'Comfort Eater': 'Hearth-Grazer',
  Journaller: 'Ink-Confessor',
  Confider: 'Whisper-Friend',
  Inappetetic: 'Pickless',
  Contrite: 'Penitent',
  Profligate: 'Spendthrift',
  Rakish: 'Libertine',
  Flagellant: 'Self-Scourge',
  'Legitimated Bastard': 'Recognized Natural',
  Legitimized_Bastard: 'Recognized Natural',
  'Disinherited Bastard': 'Disavowed Natural',
  Bastard: 'Natural-Born',
  Dreaded: 'Awe-Struck',

  // Original 5 × 4 Education Trait Set (Command / Provision / Guile / Counsel / Lore)
  'Misguided Warrior': 'Squire-at-Arms',
  'Tough Soldier': 'Banner-Sergeant',
  'Skilled Tactician': 'Field-Captain',
  'Brilliant Strategist': 'War-Mind',

  'Indulgent Wastrel': 'Tally-Clerk',
  'Thrifty Clerk': 'Ledger-Keeper',
  'Fortune Builder': 'Purse-Master',
  'Midas Touched': 'Gilded Hand',

  'Amateurish Plotter': 'Whisper-Novice',
  'Flamboyant Trickster': 'Seal-Breaker',
  'Intrepid Shadow': 'Shadow-Broker',
  'Flamboyant Schemer': 'Shadow-Broker',
  'Suspicious Flunkey': 'Whisper-Novice',
  'Elusive Shadow': 'The Unseen',

  'Charismatic Negotiator': 'Concord-Weaver',
  'Grey Eminence': 'Silver Tongue',

  'Conscientious Scribe': 'Scriptorium Novice',
  'Insightful Thinker': 'Marginalia Scholar',
  'Astute Intellectual': 'Canon-Doctor',
  'Mastermind Philosopher': 'Arch-Scholar',
};

export function traitLabel(idOrName: string | undefined | null): string {
  if (!idOrName) return '';
  const exact = TRAIT_DISPLAY_NAMES[idOrName];
  if (exact) return exact;
  return idOrName.replace(/_/g, ' ');
}

export function statLabel(key: string): string {
  return (STAT_LABELS as Record<string, string>)[key] ?? key;
}

/**
 * IP-hygiene blocklist enforced by scripts/engineAudit.ts.
 * Zero player-visible displayNames, label maps, or wiki articles may contain these terms.
 */
export const CK3_BLOCKLIST: readonly string[] = [
  'hashishiyah',
  'hastiluder',
  'born in the purple',
  'whole of body',
  'pure-blooded',
  'herculean',
  'fecund',
  'inbred',
  'bleeder',
  'scaly',
  'spindly',
  'wheezing',
  'great pox',
  'lovers pox',
  "lover's pox",
  'lover’s pox',
  'august',
  'kinslayer',
  'paragon of virtue',
  'religious icon',
  'miracle worker',
  'heresiarch',
  'court jester',
  'royal cupbearer',
  'grand antiquarian',
  'comfort eater',
  'journaller',
  'confider',
  'inappetetic',
  'contrite',
  'profligate',
  'rakish',
  'flagellant',
  'grey eminence',
  'midas touched',
  'elusive shadow',
  'mastermind philosopher',
  'brilliant strategist',
  'fortune builder',
  'thrifty clerk',
  'indulgent wastrel',
  'misguided warrior',
  'tough soldier',
  'skilled tactician',
  'conscientious scribe',
  'insightful thinker',
  'astute intellectual',
  'charismatic negotiator',
  'ck3',
  'crusader kings',
  'paradox',
];
