import type { ReligionMechanics, TabooDomain } from '../../types/religion';

// ============================================================================
// EXHAUSTIVE PROCEDURAL RELIGION DICTIONARIES (V17.5)
// ============================================================================

export interface TheismDef {
  id: string;
  name: string;
  deityCount: 'single' | 'dual' | 'pantheon' | 'animist' | 'none';
  deityTitleTemplate: (deityName: string, domainEpithet: string) => string;
  mythGrammar: { creationVerb: string; divineRealm: string; transgressionNoun: string };
  forbiddenTenets?: string[];
  forbiddenRituals?: string[];
  mechanics: ReligionMechanics;
}

export const THEISM_DICTIONARY: TheismDef[] = [
  {
    id: 'monotheism',
    name: 'Strict Monotheism',
    deityCount: 'single',
    deityTitleTemplate: (d, e) => `${d}, ${e}`,
    mythGrammar: {
      creationVerb: 'spoke the cosmic firmament into being',
      divineRealm: 'the Unapproachable Light',
      transgressionNoun: 'apostasy',
    },
    forbiddenTenets: ['ancestor_shrines', 'omen_divination', 'sacred_endogamy'],
    forbiddenRituals: ['equinox_hearth_rite', 'temple_cantors'],
    mechanics: { heresyRateMult: 1.25, opinionVsOtherFaith: -15, allowsHolyReclamation: true },
  },
  {
    id: 'cosmic_dualism',
    name: 'Cosmic Dualism',
    deityCount: 'dual',
    deityTitleTemplate: (d, e) => `${d}, ${e.replace(/^the\s+/i, '')} & Counter-Light`,
    mythGrammar: {
      creationVerb: 'wrestled the primal shadow across the firmament',
      divineRealm: 'the Light Above the Stars',
      transgressionNoun: 'corruption',
    },
    forbiddenRituals: ['lantern_mysteries'],
    mechanics: { battleZealBonus: 1, heresyRateMult: 1.2, opinionVsOtherFaith: -20 },
  },
  {
    id: 'polytheism',
    name: 'Polytheistic Pantheon',
    deityCount: 'pantheon',
    deityTitleTemplate: (d, _e) => `${d}, Sovereign of the High Council`,
    mythGrammar: {
      creationVerb: 'shaped the continents through celestial labor and wars',
      divineRealm: 'the Sky-Vault Citadel',
      transgressionNoun: 'hubris',
    },
    forbiddenTenets: ['strict_iconoclasm'],
    mechanics: { syncretismLevel: 1, heresyRateMult: 0.65, opinionVsOtherFaith: -5 },
  },
  {
    id: 'henotheism',
    name: 'Henotheism & Patronage',
    deityCount: 'single',
    deityTitleTemplate: (d, _e) => `${d}, Guardian of Our Banners`,
    mythGrammar: {
      creationVerb: 'struck an unbreakable covenant with the first kings of our soil',
      divineRealm: 'the Throne of Pillars',
      transgressionNoun: 'covenant-breaking',
    },
    mechanics: { siegeDefenseBonus: 8, warDesireMult: 1.1 },
  },
  {
    id: 'animism',
    name: 'Animist World-Soul',
    deityCount: 'animist',
    deityTitleTemplate: (_d, e) => `The Great Spirits of ${e}`,
    mythGrammar: {
      creationVerb: 'breathed life into every river, root, and stone',
      divineRealm: 'the Unseen Mist',
      transgressionNoun: 'desecration',
    },
    forbiddenTenets: ['strict_iconoclasm', 'inquisitorial_purge', 'royal_divine_right'],
    mechanics: {
      carryingCapMult: 1.05,
      syncretismLevel: 2,
      warDesireMult: 0.75,
      opinionVsOtherFaith: 5,
      femaleClergyAllowed: true,
    },
  },
  {
    id: 'ancestor_deification',
    name: 'Heroic Ancestor Veneration',
    deityCount: 'pantheon',
    deityTitleTemplate: (d, _e) => `The First Ancestors of ${d}`,
    mythGrammar: {
      creationVerb: 'cleared the wilderness with iron and bequeathed the hearth-fires',
      divineRealm: 'the Hall of Founders',
      transgressionNoun: 'dishonor',
    },
    forbiddenTenets: ['strict_iconoclasm', 'oath_of_nonviolence'],
    mechanics: { siegeDefenseBonus: 10, opinionVsOtherFaith: -8, pietyGainMult: 1.15 },
  },
  {
    id: 'nontheistic_dharma',
    name: 'Non-Theistic Cosmic Way',
    deityCount: 'none',
    deityTitleTemplate: (_d, _e) => `The Eternal Logos & Unbroken Way`,
    mythGrammar: {
      creationVerb: 'unfolded across endless turning aeons without beginning or end',
      divineRealm: 'the Stillness Beyond Form',
      transgressionNoun: 'delusion',
    },
    forbiddenTenets: [
      'armed_pilgrimage',
      'sanctified_feuds',
      'royal_divine_right',
      'captive_tribute_mandate',
    ],
    mechanics: {
      pietyGainMult: 1.25,
      warDesireMult: 0.6,
      heresyRateMult: 0.5,
      corruptionDetectionBonus: 0.08,
    },
  },
  {
    id: 'mystery_cult',
    name: 'Chthonic Mystery Pact',
    deityCount: 'single',
    deityTitleTemplate: (d, _e) => `${d}, Keeper of the Veiled Threshold`,
    mythGrammar: {
      creationVerb: 'concealed the sacred embers deep beneath the primordial crust',
      divineRealm: 'the Silent Sunken Court',
      transgressionNoun: 'profanation',
    },
    forbiddenTenets: ['strict_iconoclasm', 'missionary_zeal'],
    mechanics: {
      corruptionDetectionBonus: 0.15,
      trialBribeDcBonus: 2,
      opinionVsOtherFaith: -10,
      femaleClergyAllowed: true,
      pilgrimagePullMult: 1.1,
    },
  },
  {
    id: 'emanation_monism',
    name: 'Celestial Emanationism',
    deityCount: 'single',
    deityTitleTemplate: (d, e) => `${d}, Fountain of the ${e.replace(/^the\s+/i, '')}`,
    mythGrammar: {
      creationVerb: 'poured cascading spheres of light into matter',
      divineRealm: 'the First Sphere Above Intellect',
      transgressionNoun: 'forgetting',
    },
    forbiddenTenets: ['sanctified_feuds'],
    mechanics: {
      techResearchMult: 1.14,
      pietyGainMult: 1.15,
      syncretismLevel: 1,
      heresyRateMult: 1.1,
    },
  },
  {
    id: 'triadic_mystery',
    name: 'Triadic Sacred Covenant',
    deityCount: 'pantheon',
    deityTitleTemplate: (d, e) => `${d} in Three Aspects (${e})`,
    mythGrammar: {
      creationVerb: 'wove breath, word, and ash into living covenants',
      divineRealm: 'the Tri-Columned Sanctuary',
      transgressionNoun: 'schism',
    },
    mechanics: {
      heresySuppressionBonus: 0.1,
      investitureTensionBonus: 1,
      opinionVsOtherFaith: -10,
      pilgrimagePullMult: 1.12,
    },
  },
  {
    id: 'syncretic_imperial_cult',
    name: 'Imperial Consecrated Pantheon',
    deityCount: 'pantheon',
    deityTitleTemplate: (d, _e) => `${d}, Sovereign of Concord`,
    mythGrammar: {
      creationVerb: 'crowned the mortal provinces under one celestial law',
      divineRealm: 'the Hall of Concordant Stars',
      transgressionNoun: 'sedition',
    },
    forbiddenTenets: ['strict_iconoclasm', 'mendicant_poverty'],
    mechanics: {
      syncretismLevel: 2,
      investitureTensionBonus: -2,
      taxIncomeMult: 1.04,
      opinionVsOtherFaith: 2,
    },
  },
  {
    id: 'astral_fatalism',
    name: 'Sidereal Determinism',
    deityCount: 'none',
    deityTitleTemplate: (_d, e) => `The Unbending Astrolabe of ${e}`,
    mythGrammar: {
      creationVerb: 'inscribed every hour and dynasty onto the brass spheres',
      divineRealm: 'the Pole of Fixed Stars',
      transgressionNoun: 'presumption',
    },
    forbiddenTenets: ['armed_pilgrimage'],
    mechanics: {
      techResearchMult: 1.12,
      heresyRateMult: 0.75,
      corruptionDetectionBonus: 0.08,
    },
  },
];

export interface SacredDomainDef {
  id: string;
  name: string;
  nouns: string[];
  adjectives: string[];
  epithets: string[];
  icons: string[];
  colors: string[];
  terrainBias: {
    coast?: number;
    river?: number;
    highland?: number;
    forestOrWet?: number;
    arid?: number;
  };
  pilgrimageRites: string[];
  mechanics: ReligionMechanics;
}

export const SACRED_DOMAINS: SacredDomainDef[] = [
  {
    id: 'solar_fire',
    name: 'Solar & Sacred Fire',
    nouns: ['Sun', 'Flame', 'Noon', 'Dawn', 'Lantern'],
    adjectives: ['Crimson', 'Radiant', 'Unquenched', 'Golden'],
    epithets: ['Lord of Sacred Fire', 'Keeper of the Noon-Lance', 'The Undimmed Eye'],
    icons: ['☀️', '🔥', '🌅'],
    colors: ['#EAB308', '#D97706', '#F59E0B'],
    terrainBias: { arid: 1.5, highland: 1.2 },
    pilgrimageRites: [
      'Lighting Votive Tapers at the Solstice Vigil',
      'Walking the Noon-Sun Processional Barefoot',
      'Carrying Embers from the Undying Brazier',
      'Fasting Between Dawn Chorus and High Noon',
    ],
    mechanics: { battleZealBonus: 1, heresyRateMult: 1.1, liturgicalGoods: ['Beeswax Candles', 'Incense'] },
  },
  {
    id: 'sea_tempest',
    name: 'Sea & Tempest',
    nouns: ['Tide', 'Gale', 'Deep', 'Shoal', 'Anchor'],
    adjectives: ['Salt-Worn', 'Storm-Crowned', 'Brine', 'Uncharted'],
    epithets: ['Warden of the Abyssal Tide', 'Steersman of Gales', 'The Salt Sovereign'],
    icons: ['🌊', '⚓', '⛈️'],
    colors: ['#0284C7', '#0E7490', '#1D4ED8'],
    terrainBias: { coast: 2.8, river: 1.3 },
    pilgrimageRites: [
      'Casting Iron Offerings Beyond the Reef',
      'Rowing Oarless Skiffs to the Sea-Stack Chapel',
      'Blessing Anchor-Chains with Brine and Salt',
      'Singing the Storm-Litany at Low Spring Tide',
    ],
    mechanics: { tradeIncomeMult: 1.06, warDesireMult: 1.05, liturgicalGoods: ['Salt', 'Amber'] },
  },
  {
    id: 'sylvan_cycle',
    name: 'Sylvan & Verdant Cycle',
    nouns: ['Grove', 'Bough', 'Moss', 'Antler', 'Mist'],
    adjectives: ['Verdant', 'Rootbound', 'Elder', 'Wild'],
    epithets: ['Lord of Antlers & Moss', 'Weaver of the Green Rain', 'The Root-Mother'],
    icons: ['🌿', '🦌', '🌳'],
    colors: ['#16A34A', '#15803D', '#4D7C0F'],
    terrainBias: { forestOrWet: 2.2, river: 1.3 },
    pilgrimageRites: [
      'Wreathing Ancient Oaks with Woven Reeds',
      'Pouring Wild Honey over Boundary Cairn-Stones',
      'Keeping Silent Canopy Watch at the Vernal Moon',
      'Planting Sapling Votive Groves Along Pilgrimage Trails',
    ],
    mechanics: { carryingCapMult: 1.05, fertilityMult: 1.08, syncretismLevel: 1, liturgicalGoods: ['Herbs', 'Honey'] },
  },
  {
    id: 'forge_stone',
    name: 'Forge & Living Stone',
    nouns: ['Anvil', 'Crag', 'Hammer', 'Iron', 'Arch'],
    adjectives: ['Chiseled', 'Tempered', 'Granite', 'Unbroken'],
    epithets: ['Shaper of Peaks', 'Master of the Cosmic Anvil', 'The Keystone'],
    icons: ['⚒️', '🪨', '🛡️'],
    colors: ['#DC2626', '#991B1B', '#78350F'],
    terrainBias: { highland: 2.5 },
    pilgrimageRites: [
      'Forging a Pilgrimage Nail at the Mother Anvil',
      'Carrying Dressed Quarry-Stone to the Sanctuary Ramparts',
      'Quenching Pilgrim Badges in Mountain Hearth-Water',
      'Chiseling Lineage Marks into the Basalt Threshold',
    ],
    mechanics: { siegeDefenseBonus: 8, carryingCapMult: 1.04, liturgicalGoods: ['Iron', 'Coal'] },
  },
  {
    id: 'hearth_harvest',
    name: 'Hearth & Harvest',
    nouns: ['Sheaf', 'Hearth', 'Bread', 'Furrow', 'Spring'],
    adjectives: ['Bountiful', 'Warm', 'Golden-Grain', 'Abiding'],
    epithets: ['Keeper of the First Furrow', 'Mother of the Full Granary', 'The Hearth-Light'],
    icons: ['🌾', '🍞', '🕯️'],
    colors: ['#CA8A04', '#B45309', '#65A30D'],
    terrainBias: { river: 1.8, forestOrWet: 1.4 },
    pilgrimageRites: [
      'Sharing Unsalted First-Fruits at the Mother Granary',
      'Carrying Braided Wheat-Dolls to the Parish Hearth',
      'Blessing Ploughshares in Sanctuary Courtyard Water',
      'Distributing Tithe-Loaves at the Autumnal Gate',
    ],
    mechanics: { carryingCapMult: 1.08, fertilityMult: 1.1, warDesireMult: 0.9, liturgicalGoods: ['Grain', 'Olive Oil'] },
  },
  {
    id: 'astral_fate',
    name: 'Stars & Celestial Fate',
    nouns: ['Star', 'Veil', 'Wheel', 'Bell', 'Horizon'],
    adjectives: ['Astral', 'Silver', 'Nocturnal', 'Foreseen'],
    epithets: ['Mistress of Bells & Stars', 'Spinner of the Silver Thread', 'The Watchful Vault'],
    icons: ['✨', '🌙', '🔭'],
    colors: ['#9333EA', '#6366F1', '#4F46E5'],
    terrainBias: { highland: 1.4, coast: 1.2 },
    pilgrimageRites: [
      'Keeping the Midnight Astrolabe Vigil',
      'Ringing Seven Silver Handbells Before Eclipse Rise',
      'Charting Birth-Stars on Sanctuary Slate Tablets',
      'Ascending Watchtower Steps in White Linen',
    ],
    mechanics: { pietyGainMult: 1.1, corruptionDetectionBonus: 0.05, techResearchMult: 1.08, liturgicalGoods: ['Glassware', 'Silver'] },
  },
  {
    id: 'valor_iron',
    name: 'Valor & Trial of Iron',
    nouns: ['Banner', 'Lance', 'Shield', 'Oath', 'Vanguard'],
    adjectives: ['Ironclad', 'Victorious', 'Oath-Sworn', 'Dauntless'],
    epithets: ['Lord of the Red Field', 'Judge of Broken Shields', 'The War-Horn'],
    icons: ['⚔️', '🦅', '🛡️'],
    colors: ['#E11D48', '#B91C1C', '#EA580C'],
    terrainBias: { highland: 1.3 },
    pilgrimageRites: [
      'Leaving a Notched Blade at the Frontier Cairn',
      'Holding All-Night Shield-Vigil Before High Altars',
      'Hanging Tattered Campaign Pennants Beneath the Nave',
      'Marching Three Leagues in Full Mail to the Shrine',
    ],
    mechanics: { warDesireMult: 1.2, battleZealBonus: 1, liturgicalGoods: ['Steel Arms & Armor', 'Incense'] },
  },
  {
    id: 'law_covenant',
    name: 'Law, Scales & Covenant',
    nouns: ['Scale', 'Seal', 'Charter', 'Key', 'Pillar'],
    adjectives: ['Conciliar', 'Unwritten', 'Sovereign', 'True'],
    epithets: ['Keeper of the Keys', 'Author of the First Ledger', 'The Unbribable Scale'],
    icons: ['⚖️', '🗝️', '📜'],
    colors: ['#0D9488', '#059669', '#0F766E'],
    terrainBias: { river: 1.4, coast: 1.3 },
    pilgrimageRites: [
      'Swearing Annual Oaths at the Stone Pillar',
      'Depositing Sealed Tally-Sticks Before the High Judges',
      'Reciting the Twelve Clauses of the Mother Charter',
      'Measuring Pilgrim Coin Against the Temple Brass Standard',
    ],
    mechanics: { trialBribeDcBonus: 2, corruptionDetectionBonus: 0.08, liturgicalGoods: ['Parchment & Vellum', 'Beeswax Candles'] },
  },
  {
    id: 'shadow_silence',
    name: 'Shadow, Dream & Silence',
    nouns: ['Shroud', 'Whisper', 'Hollow', 'Dusk', 'Mirror'],
    adjectives: ['Veiled', 'Hushed', 'Umbral', 'Unseen'],
    epithets: ['Watcher Behind the Veil', 'Lord of Quiet Thresholds', 'The Dream-Keeper'],
    icons: ['🌑', '🦉', '🕯️'],
    colors: ['#475569', '#64748B', '#7E22CE'],
    terrainBias: { forestOrWet: 1.4, arid: 1.3 },
    pilgrimageRites: [
      'Observing Three Days of Mute Solitude',
      'Gazing into Black Obsidian Basins at Dusk',
      'Laying Silver Coins Under Threshold Lintels',
      'Walking Lanternless Crypt Paths on New Moons',
    ],
    mechanics: { corruptionDetectionBonus: 0.1, opinionVsOtherFaith: -5, liturgicalGoods: ['Myrrh & Resins', 'Silk'] },
  },
  {
    id: 'frost_endurance',
    name: 'Frost, Crag & Endurance',
    nouns: ['Rime', 'Glacier', 'Wolf', 'Cairn', 'Northwind'],
    adjectives: ['Frostbound', 'Ashen-Sky', 'Enduring', 'Hoar'],
    epithets: ['Father of the Long Winter', 'Wolf of the Ice-Pass', 'The Unyielding'],
    icons: ['❄️', '🐺', '🏔️'],
    colors: ['#0EA5E9', '#38BDF8', '#0369A1'],
    terrainBias: { highland: 2.0 },
    pilgrimageRites: [
      'Bathing in Snowmelt Springs at Midwinter',
      'Stacking Seven Frost-Stones Along the Glacier Ridge',
      'Fasting Beside Unlit Hearths Through Gale Nights',
      'Carving Wolf-Oaths into Exposed Pine Timbers',
    ],
    mechanics: { siegeDefenseBonus: 6, warDesireMult: 1.05, liturgicalGoods: ['Furs', 'Salt'] },
  },
  {
    id: 'wisdom_ink',
    name: 'Wisdom, Ink & Memory',
    nouns: ['Scroll', 'Quill', 'Archive', 'Lamp', 'Word'],
    adjectives: ['Illuminated', 'Learned', 'Chronicle', 'Scribe'],
    epithets: ['Architect of Memory', 'Scribe of the First Age', 'The Living Archive'],
    icons: ['📖', '🖋️', '🪔'],
    colors: ['#8B5CF6', '#2563EB', '#10B981'],
    terrainBias: { river: 1.3, coast: 1.2 },
    pilgrimageRites: [
      'Copying a Sacred Folio at the Mother Scriptorium',
      'Donating Fresh Calfskin Vellum to the Abbey Library',
      'Debating Three Canonical Riddles Before the Lectern',
      'Trimming Sanctuary Oil Lamps for Night Scholars',
    ],
    mechanics: { pietyGainMult: 1.1, trialBribeDcBonus: 1, techResearchMult: 1.15, liturgicalGoods: ['Paper & Codices', 'Parchment & Vellum'] },
  },
  {
    id: 'ash_rebirth',
    name: 'Ash, Pyre & Rebirth',
    nouns: ['Pyre', 'Phoenix', 'Ember', 'Cinder', 'Chalice'],
    adjectives: ['Ashen', 'Risen', 'Purified', 'Undying'],
    epithets: ['Lord of the Cleansing Pyre', 'She Who Rises from Cinders', 'The Renewer'],
    icons: ['🔥', '🏺', '🪶'],
    colors: ['#F97316', '#EA580C', '#DC2626'],
    terrainBias: { arid: 1.8 },
    pilgrimageRites: [
      'Scattering Ancestral Ashes into Sacred Rivers',
      'Passing Votive Vessels Through Cinnamon Smoke',
      'Keeping Charcoal Marks on the Forehead for Nine Days',
      'Breaking Clay Alms-Jars at the Rebirth Gate',
    ],
    mechanics: { heresyRateMult: 1.15, battleZealBonus: 1, liturgicalGoods: ['Myrrh & Resins', 'Clay & Pottery'] },
  },
  {
    id: 'plague_mercy',
    name: 'Balm, Plague & Mercy',
    nouns: ['Balm', 'Chalice', 'Hospice', 'Spring', 'Linen'],
    adjectives: ['Compassionate', 'Restorative', 'Pure-Spring', 'Mending'],
    epithets: ['Physician of Wounded Realms', 'Keeper of the Bitter Cup', 'The Healer'],
    icons: ['⚕️', '💧', '🕊️'],
    colors: ['#10B981', '#14B8A6', '#047857'],
    terrainBias: { river: 1.6, forestOrWet: 1.5 },
    pilgrimageRites: [
      'Washing Feet at the Lazaretto Courtyard',
      'Tending Pilgrims with Distilled Bitter-Herbs',
      'Bringing Clean Linen Shrouds to the Shrine Infirmary',
      'Drinking Three Cups from the Mineral Healing Well',
    ],
    mechanics: { epidemicResistanceBonus: 0.14, carryingCapMult: 1.04, pilgrimagePullMult: 1.15, liturgicalGoods: ['Apothecary Remedies', 'Herbs'] },
  },
  {
    id: 'viniculture_feast',
    name: 'Vine, Revel & Sacred Chalice',
    nouns: ['Vine', 'Chalice', 'Song', 'Arbor', 'Nectar'],
    adjectives: ['Ripe', 'Jubilant', 'Purple-Crowned', 'Festal'],
    epithets: ['Lord of the Living Vine', 'Pourer of the Golden Cup', 'The Joy-Giver'],
    icons: ['🍇', '🍷', '🎶'],
    colors: ['#9333EA', '#BE123C', '#7E22CE'],
    terrainBias: { river: 1.4, coast: 1.3 },
    pilgrimageRites: [
      'Treading First-Harvest Grapes in Sanctuary Vats',
      'Procession of Singing Choirs Through Terraced Vineyards',
      'Sharing Spiced Sacramental Wine from One Brass Cup',
      'Hung Ivy Garlands Across Market Crosses',
    ],
    mechanics: { tradeIncomeMult: 1.08, unrestOffset: -2, fertilityMult: 1.06, liturgicalGoods: ['Wine', 'Orchard Fruit'] },
  },
  {
    id: 'hunt_wilderness',
    name: 'Horn, Stag & Unbroken Wild',
    nouns: ['Horn', 'Stag', 'Arrow', 'Thorn', 'Ridge'],
    adjectives: ['Untamed', 'Fleet', 'Antlered', 'Feral'],
    epithets: ['Master of the Endless Chase', 'Archer of the High Moor', 'The Wild Huntsman'],
    icons: ['🏹', '🦌', '🌲'],
    colors: ['#3F6212', '#15803D', '#78350F'],
    terrainBias: { forestOrWet: 2.0, highland: 1.5 },
    pilgrimageRites: [
      'Sounding Curved Bone Horns from the Sacred Tor',
      'Hanging shed Antlers Inside the Timber Porch',
      'Tracking Deer-Paths Unshod for Three Dawns',
      'Sharing Roasted Venison at the Hunters’ Shrine',
    ],
    mechanics: { warDesireMult: 1.08, carryingCapMult: 1.03, liturgicalGoods: ['Furs', 'Tanned Leather'] },
  },
  {
    id: 'clockwork_order',
    name: 'Measure, Compass & Cosmic Frame',
    nouns: ['Compass', 'Gear', 'Plumbline', 'Dome', 'Chime'],
    adjectives: ['Measured', 'Harmonic', 'Architectonic', 'Ordered'],
    epithets: ['Grand Geometer of Spheres', 'Master of the Plumbline', 'The Prime Architect'],
    icons: ['🧭', '📐', '🏛️'],
    colors: ['#1D4ED8', '#0F766E', '#4338CA'],
    terrainBias: { river: 1.5, highland: 1.2 },
    pilgrimageRites: [
      'Auditing the Water-Clock at the Cathedral Nave',
      'Tracing Sacred Geometry in White Chalk Courtyard Grids',
      'Gifting Brass Dividers to the Mother Guild-Chapel',
      'Synchronizing Bell-Chimes Across Neighboring Parishes',
    ],
    mechanics: { techResearchMult: 1.18, tradeIncomeMult: 1.05, taxIncomeMult: 1.04, liturgicalGoods: ['Tools & Ironware', 'Bronze & Brassware'] },
  },
  {
    id: 'blood_lineage',
    name: 'Hearth-Blood & Ancestral Crown',
    nouns: ['Root', 'Sceptre', 'Tomb', 'Banner', 'Cradle'],
    adjectives: ['Sovereign', 'Venerable', 'Dynastic', 'Elder-Born'],
    epithets: ['Guardian of the First Cradle', 'Keeper of Royal Tombs', 'The Undivided Line'],
    icons: ['👑', '🏺', '🦁'],
    colors: ['#991B1B', '#B45309', '#7C2D12'],
    terrainBias: { river: 1.2, highland: 1.2 },
    pilgrimageRites: [
      'Polishing Ancestral Effigies with Spiced Oil',
      'Inscribing Heir Names in the Brass Lineage Roll',
      'Pouring Libations Before Royal Crypt Doors',
      'Carrying Family Standard-Poles to the Mother Cathedral',
    ],
    mechanics: { siegeDefenseBonus: 6, pietyGainMult: 1.08, investitureTensionBonus: -1, liturgicalGoods: ['Tapestries', 'Jewelry & Regalia'] },
  },
  {
    id: 'wind_sky_nomad',
    name: 'Endless Sky & Thunder-Steppe',
    nouns: ['Sky', 'Thunder', 'Steed', 'Gale', 'Eagle'],
    adjectives: ['Azure', 'Boundless', 'Wind-Borne', 'High-Vaulted'],
    epithets: ['Eternal Blue Heaven', 'Rider of the Storm-Plains', 'The High Wind'],
    icons: ['🦅', '⚡', '🐎'],
    colors: ['#0284C7', '#2563EB', '#4F46E5'],
    terrainBias: { arid: 1.7, highland: 1.2 },
    pilgrimageRites: [
      'Tying Silk Ribbons to High Steppe Cairns',
      'Sprinkling Mare-Milk Toward the Four Cardinal Winds',
      'Riding Three Circuits Around the Sacred Obo-Stone',
      'Hanging Horsetail Standards Above the Mountain Pass',
    ],
    mechanics: { warDesireMult: 1.15, carryingCapMult: 1.03, liturgicalGoods: ['Warhorses', 'Silk'] },
  },
];

export interface ClergyStructureDef {
  id: string;
  name: string;
  clergyTitle: string;
  clergyPlural: string;
  headTitle: string;
  sanctuaryNoun: string;
  pluralSanctuary: string;
  trialHeading: string;
  sealNoun: string;
  mechanics: ReligionMechanics;
}

export const CLERGY_STRUCTURES: ClergyStructureDef[] = [
  {
    id: 'hierarchical_curia',
    name: 'Hierarchical Curia',
    clergyTitle: 'Cardinal-Legate',
    clergyPlural: 'Cardinal-Legates',
    headTitle: 'Supreme Pontiff',
    sanctuaryNoun: 'grand cathedral',
    pluralSanctuary: 'grand cathedrals',
    trialHeading: 'Curial',
    sealNoun: 'leaden curial seals',
    mechanics: {
      clericalShareBonus: 0.03,
      taxIncomeMult: 0.97,
      sanctuaryProtectionBonus: 15,
      clericalCelibacy: true,
    },
  },
  {
    id: 'autocephalous_church',
    name: 'Crown-Allied Prelacy',
    clergyTitle: 'Archbishop',
    clergyPlural: 'Archbishops',
    headTitle: 'Patriarch-Primate',
    sanctuaryNoun: 'high cathedral',
    pluralSanctuary: 'high cathedrals',
    trialHeading: 'Prelatical',
    sealNoun: 'archiepiscopal seals',
    mechanics: {
      clericalShareBonus: 0.02,
      taxIncomeMult: 1.03,
      heresyRateMult: 0.9,
    },
  },
  {
    id: 'cloistered_orders',
    name: 'Cloistered Monastic Orders',
    clergyTitle: 'Cloister Elder',
    clergyPlural: 'Cloister Elders',
    headTitle: 'Arch-Abbot',
    sanctuaryNoun: 'mother scriptorium',
    pluralSanctuary: 'abbey scriptoria',
    trialHeading: 'Monastic',
    sealNoun: 'illuminated abbey seals',
    mechanics: {
      clericalShareBonus: 0.04,
      pietyGainMult: 1.15,
      sanctuaryProtectionBonus: 20,
      clericalCelibacy: true,
    },
  },
  {
    id: 'mendicant_circles',
    name: 'Wandering & Mendicant Circles',
    clergyTitle: 'Elder Bard',
    clergyPlural: 'Elder Bards',
    headTitle: 'First Speaker',
    sanctuaryNoun: 'sacred grove',
    pluralSanctuary: 'sacred groves',
    trialHeading: 'Conclave',
    sealNoun: 'carved wood-tallies',
    mechanics: {
      clericalShareBonus: -0.01,
      corruptionDetectionBonus: 0.08,
      syncretismLevel: 1,
      heresyRateMult: 0.8,
      femaleClergyAllowed: true,
    },
  },
  {
    id: 'inquisitorial_tribunal',
    name: 'Inquisitorial Tribunal',
    clergyTitle: 'High Inquisitor',
    clergyPlural: 'High Inquisitors',
    headTitle: 'Grand Censor',
    sanctuaryNoun: 'bastion-temple',
    pluralSanctuary: 'bastion-temples',
    trialHeading: 'Inquisitorial',
    sealNoun: 'iron-stamped edicts',
    mechanics: {
      heresyRateMult: 1.4,
      corruptionDetectionBonus: 0.14,
      trialBribeDcBonus: 3,
      opinionVsOtherFaith: -10,
    },
  },
  {
    id: 'hereditary_priesthood',
    name: 'Hereditary Priestly Caste',
    clergyTitle: 'Mufti-Jurist',
    clergyPlural: 'Mufti-Jurists',
    headTitle: 'Grand Custodian',
    sanctuaryNoun: 'high sanctuary',
    pluralSanctuary: 'high sanctuaries',
    trialHeading: 'Jurist',
    sealNoun: 'sapphire-inked writs',
    mechanics: {
      trialBribeDcBonus: 2,
      pietyGainMult: 1.1,
      clericalCelibacy: false,
    },
  },
  {
    id: 'guild_priesthood',
    name: 'Civic & Guild Priesthood',
    clergyTitle: 'Stone-Hierophant',
    clergyPlural: 'Stone-Hierophants',
    headTitle: 'Master of Oaths',
    sanctuaryNoun: 'great hearth-hall',
    pluralSanctuary: 'hearth-halls',
    trialHeading: 'Oath-Court',
    sealNoun: 'copper guild-stamps',
    mechanics: {
      tradeIncomeMult: 1.07,
      taxIncomeMult: 1.04,
      corruptionDetectionBonus: 0.08,
      clericalCelibacy: false,
    },
  },
  {
    id: 'shamanic_oracles',
    name: 'Oracular Cairn Circles',
    clergyTitle: 'High Seer',
    clergyPlural: 'High Seers',
    headTitle: 'Sky-Oracle',
    sanctuaryNoun: 'sacred cairn',
    pluralSanctuary: 'sacred cairns',
    trialHeading: 'Oracular',
    sealNoun: 'bone-runes',
    mechanics: {
      warDesireMult: 1.1,
      syncretismLevel: 1,
      clericalShareBonus: -0.01,
      clericalCelibacy: false,
      femaleClergyAllowed: true,
    },
  },
  {
    id: 'synod_elders',
    name: 'Conciliar Synod of Elders',
    clergyTitle: 'Synod Elder',
    clergyPlural: 'Synod Elders',
    headTitle: 'Moderator-Primate',
    sanctuaryNoun: 'reformed kirk',
    pluralSanctuary: 'reformed kirks',
    trialHeading: 'Synodal',
    sealNoun: 'brass presbytery seals',
    mechanics: {
      heresySuppressionBonus: 0.14,
      investitureTensionBonus: -1,
      corruptionDetectionBonus: 0.1,
      clericalCelibacy: false,
      techResearchMult: 1.06,
    },
  },
  {
    id: 'abbey_chancelleries',
    name: 'University Abbeys & Chapters',
    clergyTitle: 'Dean-Scholastic',
    clergyPlural: 'Deans-Scholastic',
    headTitle: 'Grand Chancellor',
    sanctuaryNoun: 'collegial minster',
    pluralSanctuary: 'collegial minsters',
    trialHeading: 'Scholastic',
    sealNoun: 'crimson doctor-seals',
    mechanics: {
      techResearchMult: 1.18,
      pilgrimagePullMult: 1.15,
      clericalShareBonus: 0.02,
      clericalCelibacy: true,
    },
  },
  {
    id: 'temple_treasurers',
    name: 'Sacred Treasury & Prebendaries',
    clergyTitle: 'High Prebendary',
    clergyPlural: 'High Prebendaries',
    headTitle: 'Arch-Bursar',
    sanctuaryNoun: 'gilded basilica',
    pluralSanctuary: 'gilded basilicas',
    trialHeading: 'Prebendal',
    sealNoun: 'stamped silver bullae',
    mechanics: {
      tradeIncomeMult: 1.08,
      taxIncomeMult: 1.05,
      investitureTensionBonus: 2,
      pilgrimagePullMult: 1.2,
    },
  },
  {
    id: 'apostolic_missions',
    name: 'Apostolic Pilgrim Confraternities',
    clergyTitle: 'Mission-Prior',
    clergyPlural: 'Mission-Priors',
    headTitle: 'Apostolic Servant',
    sanctuaryNoun: 'pilgrim hostel-chapel',
    pluralSanctuary: 'pilgrim hostels',
    trialHeading: 'Apostolic',
    sealNoun: 'stamped pilgrim shells',
    mechanics: {
      pilgrimagePullMult: 1.35,
      heresySuppressionBonus: 0.1,
      sanctuaryProtectionBonus: 12,
      femaleClergyAllowed: true,
    },
  },
];

export interface CoreDoctrineDef {
  id: string;
  name: string;
  summary: string;
  incompatibleDomains?: string[];
  mechanics: ReligionMechanics;
}

export const CORE_DOCTRINES: CoreDoctrineDef[] = [
  {
    id: 'universal_orthodoxy',
    name: 'Universal Orthodoxy',
    summary: 'Proclaims one indivisible truth binding all peoples under sacred canon.',
    mechanics: {
      warDesireMult: 1.1,
      allowsHolyReclamation: true,
      syncretismLevel: 0,
      heresyRateMult: 1.25,
      opinionVsOtherFaith: -18,
      laborPolicy: 'captive_tribute',
      unwedCourtshipPolicy: 'sanctioned_fine',
      hearthVowPolicy: 'restricted',
    },
  },
  {
    id: 'syncretic_pluralism',
    name: 'Syncretic Tolerance',
    summary: 'Recognizes foreign deities and customs as local faces of cosmic order.',
    mechanics: {
      warDesireMult: 0.85,
      syncretismLevel: 2,
      heresyRateMult: 0.35,
      tradeIncomeMult: 1.06,
      opinionVsOtherFaith: 0,
      laborPolicy: 'indentured_service',
      unwedCourtshipPolicy: 'unregulated',
      companionshipPolicy: 'recognized',
    },
  },
  {
    id: 'legalistic_covenant',
    name: 'Legalistic Covenant',
    summary: 'Treats written vows, fair trials, and tribute contracts as sacred law.',
    mechanics: {
      corruptionDetectionBonus: 0.12,
      trialBribeDcBonus: 3,
      taxIncomeMult: 1.05,
      opinionVsOtherFaith: -8,
      laborPolicy: 'indentured_service',
      unwedCourtshipPolicy: 'sanctioned_fine',
      hearthVowPolicy: 'restricted',
      sanctuaryBreachMult: 1.5,
    },
  },
  {
    id: 'ascetic_renunciation',
    name: 'Ascetic Renunciation',
    summary: 'Preaches humility, fasting, and contempt for worldly luxury and excess.',
    mechanics: {
      pietyGainMult: 1.25,
      corruptionDetectionBonus: 0.08,
      taxIncomeMult: 0.94,
      warDesireMult: 0.8,
      opinionVsOtherFaith: -6,
      laborPolicy: 'free_citizenry',
      unwedCourtshipPolicy: 'restricted',
      hearthVowPolicy: 'restricted',
      fertilityMult: 0.9,
    },
  },
  {
    id: 'militant_righteousness',
    name: 'Militant Righteousness',
    summary: 'Commands the faithful to defend altars, punish wicked kings, and expand by steel.',
    incompatibleDomains: ['hearth_harvest'],
    mechanics: {
      warDesireMult: 1.35,
      allowsHolyReclamation: true,
      battleZealBonus: 2,
      opinionVsOtherFaith: -22,
      laborPolicy: 'captive_tribute',
    },
  },
  {
    id: 'pacifist_sanctuary',
    name: 'Pacifist Sanctuary',
    summary: 'Holds aggressive warfare and forced servitude as spiritual stain, shielding refugees.',
    incompatibleDomains: ['valor_iron'],
    mechanics: {
      warDesireMult: 0.3,
      sanctuaryProtectionBonus: 25,
      carryingCapMult: 1.06,
      opinionVsOtherFaith: 4,
      laborPolicy: 'free_citizenry',
      allowsLiberationCB: false,
      sanctuaryBreachMult: 2.0,
    },
  },
  {
    id: 'mercantile_stewardship',
    name: 'Mercantile Stewardship',
    summary: 'Sanctifies honest craft, clear weights, and thriving markets as worship.',
    mechanics: {
      tradeIncomeMult: 1.12,
      taxIncomeMult: 1.06,
      carryingCapMult: 1.05,
      syncretismLevel: 1,
      opinionVsOtherFaith: -2,
      laborPolicy: 'bonded_labor',
    },
  },
  {
    id: 'mystical_fatalism',
    name: 'Mystical Fatalism',
    summary: 'Reads omens, stars, and dreams to discern the unalterable weave of fate.',
    mechanics: {
      pietyGainMult: 1.15,
      siegeDefenseBonus: 5,
      heresyRateMult: 0.85,
      opinionVsOtherFaith: -10,
      unwedCourtshipPolicy: 'unregulated',
    },
  },
  {
    id: 'scholastic_rationalism',
    name: 'Scholastic Natural Philosophy',
    summary: 'Teaches that geometry, medicine, and logic reveal the Creator’s design rather than threatening dogma.',
    mechanics: {
      techResearchMult: 1.2,
      tradeIncomeMult: 1.04,
      heresyRateMult: 1.15,
      opinionVsOtherFaith: 2,
      syncretismLevel: 1,
    },
  },
  {
    id: 'reformed_sola_scriptura',
    name: 'Vernacular Sola Scriptura',
    summary: 'Strips curial privilege, mandates printed vernacular scriptures, and subordinates clergy to lay synods.',
    mechanics: {
      techResearchMult: 1.12,
      heresySuppressionBonus: 0.12,
      investitureTensionBonus: -3,
      taxIncomeMult: 1.06,
      opinionVsOtherFaith: -14,
      clericalCelibacy: false,
    },
  },
  {
    id: 'apocalyptic_millenarianism',
    name: 'Millenarian Urgency',
    summary: 'Proclaims the world’s final trial at hand, stirring fervent penitence, witch-hunts, and crusading haste.',
    mechanics: {
      heresyRateMult: 1.45,
      warDesireMult: 1.25,
      pietyGainMult: 1.25,
      battleZealBonus: 2,
      opinionVsOtherFaith: -20,
    },
  },
  {
    id: 'ritual_orthopraxy',
    name: 'Sacred Orthopraxy',
    summary: 'Values exact festival calendars, clean water rites, and grand processions above abstract disputes.',
    mechanics: {
      pilgrimagePullMult: 1.25,
      epidemicResistanceBonus: 0.1,
      heresyRateMult: 0.7,
      opinionVsOtherFaith: -4,
    },
  },
];

export interface TenetDef {
  id: string;
  label: string;
  category: 'martial' | 'justice' | 'economy_labor' | 'kinship_courtship' | 'ritual';
  description: string;
  conflictsWith?: string[];
  excludesDoctrines?: string[];
  mechanics: ReligionMechanics;
}

export const RELIGION_TENETS: TenetDef[] = [
  // ── 1. MARTIAL & DIPLOMACY ───────────────────────────────────────────────
  {
    id: 'armed_pilgrimage',
    label: 'Armed Pilgrimage',
    category: 'martial',
    description: 'Blesses hosts marching to liberate captured sacred sites.',
    conflictsWith: ['oath_of_nonviolence'],
    excludesDoctrines: ['pacifist_sanctuary'],
    mechanics: { allowsHolyReclamation: true, battleZealBonus: 1, warDesireMult: 1.15 },
  },
  {
    id: 'defensive_bulwark',
    label: 'Wardens of the Hearth',
    category: 'martial',
    description: 'Swears militias to unyielding defense of ancestral borders.',
    mechanics: { siegeDefenseBonus: 12, warDesireMult: 0.85 },
  },
  {
    id: 'sanctified_feuds',
    label: 'Sanctified Honor-Oaths',
    category: 'martial',
    description: 'Obligates kin to avenge insults with blade rather than coin.',
    conflictsWith: ['oath_of_nonviolence', 'wergild_redemption'],
    excludesDoctrines: ['pacifist_sanctuary'],
    mechanics: { battleZealBonus: 1, warDesireMult: 1.15 },
  },
  {
    id: 'oath_of_nonviolence',
    label: 'Vow of Peace',
    category: 'martial',
    description: 'Condemns offensive conquest as grievous sin against creation.',
    conflictsWith: ['armed_pilgrimage', 'sanctified_feuds', 'trial_by_ordeal', 'captive_tribute_mandate'],
    excludesDoctrines: ['militant_righteousness'],
    mechanics: { warDesireMult: 0.45, pietyGainMult: 1.15, opinionVsOtherFaith: 6 },
  },
  {
    id: 'missionary_zeal',
    label: 'Proselytizing Zeal',
    category: 'martial',
    description: 'Commands preachers to convert foreign courts and frontier shires.',
    excludesDoctrines: ['syncretic_pluralism'],
    mechanics: { opinionVsOtherFaith: -10, heresyRateMult: 1.15, pietyGainMult: 1.1 },
  },
  {
    id: 'sacred_hospitality',
    label: 'Hospitality of Bread & Salt',
    category: 'martial',
    description: 'Protects travelers and envoys under unbreakable divine truce.',
    mechanics: { tradeIncomeMult: 1.06, opinionVsOtherFaith: 6, sanctuaryProtectionBonus: 10 },
  },
  {
    id: 'diplomatic_immunity',
    label: 'Cloistered Neutrality',
    category: 'martial',
    description: 'Sanctifies shrines as neutral parley ground above mortal crowns.',
    mechanics: { sanctuaryProtectionBonus: 15, warDesireMult: 0.8 },
  },
  {
    id: 'sacred_band_brotherhood',
    label: 'Sacred Band Companionship',
    category: 'martial',
    description: 'Honors devoted sworn-shield pairs who vow to fight side by side in the vanguard.',
    conflictsWith: ['strict_dualist_order'],
    mechanics: { battleZealBonus: 1, companionshipPolicy: 'sworn_brotherhood', femaleCommandersAllowed: false },
  },

  // ── 2. LAW & JUSTICE ─────────────────────────────────────────────────────
  {
    id: 'jurist_courts',
    label: 'Jurist Courts',
    category: 'justice',
    description: 'Requires written evidence and canonists before sentencing.',
    mechanics: { trialBribeDcBonus: 3, corruptionDetectionBonus: 0.1 },
  },
  {
    id: 'trial_by_ordeal',
    label: 'Trial by Combat & Ordeal',
    category: 'justice',
    description: 'Leaves disputed guilt to steel and divine judgment.',
    conflictsWith: ['oath_of_nonviolence', 'jurist_courts'],
    mechanics: { battleZealBonus: 1, trialBribeDcBonus: -1 },
  },
  {
    id: 'inquisitorial_purge',
    label: 'Inquisitorial Purges',
    category: 'justice',
    description: 'Empowers tribunals to root out secret cults, oath-breakers, and heretics.',
    conflictsWith: ['wergild_redemption', 'sanctuary_asylum'],
    excludesDoctrines: ['syncretic_pluralism', 'pacifist_sanctuary'],
    mechanics: {
      heresyRateMult: 1.35,
      corruptionDetectionBonus: 0.12,
      opinionVsOtherFaith: -12,
      unwedCourtshipPolicy: 'restricted',
      hearthVowPolicy: 'restricted',
    },
  },
  {
    id: 'wergild_redemption',
    label: 'Wergild Redemption',
    category: 'justice',
    description: 'Allows restitution fines and public penance to commute heavy sentences.',
    conflictsWith: ['inquisitorial_purge', 'sanctified_feuds'],
    mechanics: { taxIncomeMult: 1.03, syncretismLevel: 1 },
  },
  {
    id: 'sanctuary_asylum',
    label: 'Inviolable Altar Asylum',
    category: 'justice',
    description: 'Grants fugitives, debtors, and runaway wards forty days of safety inside consecrated walls.',
    conflictsWith: ['inquisitorial_purge', 'captive_tribute_mandate'],
    mechanics: { sanctuaryProtectionBonus: 15, pietyGainMult: 1.05 },
  },
  {
    id: 'oath_slates',
    label: 'Unbreakable Oath-Slates',
    category: 'justice',
    description: 'Brands treaty-breakers and perjurers as cursed outcasts.',
    mechanics: { trialBribeDcBonus: 2, corruptionDetectionBonus: 0.08, sanctuaryBreachMult: 1.35 },
  },
  {
    id: 'royal_divine_right',
    label: 'Divine Right of Anointed Rulers',
    category: 'justice',
    description: 'Declares rebellion against a crowned sovereign an offense against heaven.',
    mechanics: { taxIncomeMult: 1.04, warDesireMult: 1.05 },
  },

  // ── 3. ECONOMY, LABOR & SERVITUDE ────────────────────────────────────────
  {
    id: 'craft_as_worship',
    label: 'Craft as Worship',
    category: 'economy_labor',
    description: 'Honors masonry, smithwork, and guild mastery as sacred devotion.',
    mechanics: { carryingCapMult: 1.06, tradeIncomeMult: 1.05 },
  },
  {
    id: 'charity_alms',
    label: 'Granary Alms & Tithes',
    category: 'economy_labor',
    description: 'Obligates temples to store emergency barley for famine winters.',
    mechanics: { carryingCapMult: 1.07, taxIncomeMult: 0.97, pietyGainMult: 1.1 },
  },
  {
    id: 'mendicant_poverty',
    label: 'Mendicant Poverty',
    category: 'economy_labor',
    description: 'Forbids clergy from owning estates, gold mines, or bonded retainers.',
    conflictsWith: ['mercantile_blessings', 'captive_tribute_mandate'],
    excludesDoctrines: ['mercantile_stewardship'],
    mechanics: { corruptionDetectionBonus: 0.1, pietyGainMult: 1.15, taxIncomeMult: 0.96 },
  },
  {
    id: 'usury_ban',
    label: 'Prohibition of Predatory Interest',
    category: 'economy_labor',
    description: 'Condemns interest-bearing loans among believers as spiritual theft.',
    conflictsWith: ['mercantile_blessings'],
    excludesDoctrines: ['mercantile_stewardship'],
    mechanics: { tradeIncomeMult: 0.95, pietyGainMult: 1.1 },
  },
  {
    id: 'mercantile_blessings',
    label: 'Sanctified Contracts & Credit',
    category: 'economy_labor',
    description: 'Seals merchant bills, debt deeds, and maritime insurance before temple witnesses.',
    conflictsWith: ['mendicant_poverty', 'usury_ban'],
    excludesDoctrines: ['ascetic_renunciation'],
    mechanics: { tradeIncomeMult: 1.1, taxIncomeMult: 1.04 },
  },
  {
    id: 'universal_civic_freedom',
    label: 'Universal Free-Soul Charter',
    category: 'economy_labor',
    description: 'Declares every mortal sovereign in spirit; hereditary bonded labor is forbidden.',
    conflictsWith: ['captive_tribute_mandate'],
    excludesDoctrines: ['militant_righteousness'],
    mechanics: {
      laborPolicy: 'free_citizenry',
      allowsLiberationCB: true,
      carryingCapMult: 1.05,
      tradeIncomeMult: 0.97,
      pietyGainMult: 1.1,
    },
  },
  {
    id: 'grace_of_release',
    label: 'Jubilee Grace of Release',
    category: 'economy_labor',
    description: 'Rewards patrons with spiritual merit for releasing indentured servants on jubilee years.',
    conflictsWith: ['universal_civic_freedom'],
    mechanics: { laborPolicy: 'indentured_service', pietyGainMult: 1.12, unrestOffset: -2 },
  },
  {
    id: 'captive_tribute_mandate',
    label: 'Dominion Over Defeated Captives',
    category: 'economy_labor',
    description: 'Sanctifies binding defeated foes and rebels into temple and estate labor service.',
    conflictsWith: ['universal_civic_freedom', 'oath_of_nonviolence', 'sanctuary_asylum', 'mendicant_poverty'],
    excludesDoctrines: ['pacifist_sanctuary', 'ascetic_renunciation'],
    mechanics: {
      laborPolicy: 'bonded_labor',
      allowsCaptiveRaids: true,
      taxIncomeMult: 1.06,
      tradeIncomeMult: 1.05,
      opinionVsOtherFaith: -15,
      unrestOffset: 2,
    },
  },

  // ── 4. HOUSEHOLD, KINSHIP & COURTSHIP LAW ────────────────────────────────
  {
    id: 'clerical_celibacy',
    label: 'Vows of Celibacy',
    category: 'kinship_courtship',
    description: 'Separates priesthood from dynastic inheritance and household attachment.',
    conflictsWith: ['dynastic_consorts', 'plural_hearth_canon'],
    mechanics: { clericalCelibacy: true, clericalShareBonus: 0.02, corruptionDetectionBonus: 0.05 },
  },
  {
    id: 'dynastic_consorts',
    label: 'Sanctioned Consorts & Heirs',
    category: 'kinship_courtship',
    description: 'Permits recognized secondary consorts to ensure unbroken noble succession.',
    conflictsWith: ['clerical_celibacy', 'iron_restraint_vows'],
    excludesDoctrines: ['ascetic_renunciation'],
    mechanics: {
      householdCharter: 'patron_hearth',
      allowsSecondaryConsorts: true,
      clericalCelibacy: false,
      fertilityMult: 1.12,
      unwedLineagePolicy: 'legitimizable',
    },
  },
  {
    id: 'plural_hearth_canon',
    label: 'Plural Hearth Covenant',
    category: 'kinship_courtship',
    description: 'Blesses house lords to maintain up to four lawful hearth-marriages.',
    conflictsWith: ['clerical_celibacy', 'iron_restraint_vows'],
    excludesDoctrines: ['ascetic_renunciation'],
    mechanics: {
      householdCharter: 'plural_hearth',
      maxSpouses: 4,
      fertilityMult: 1.18,
      allowsSecondaryConsorts: true,
    },
  },
  {
    id: 'iron_restraint_vows',
    label: 'Iron Vows of Restraint',
    category: 'kinship_courtship',
    description: 'Prohibits all unwed cohabitation, secondary consorts, and unchaperoned courtship.',
    conflictsWith: ['dynastic_consorts', 'plural_hearth_canon', 'handfasting_blessing', 'hearth_liberty'],
    mechanics: {
      unwedCourtshipPolicy: 'restricted',
      hearthVowPolicy: 'restricted',
      unwedLineagePolicy: 'disinherited',
      corruptionDetectionBonus: 0.05,
      fertilityMult: 0.92,
    },
  },
  {
    id: 'handfasting_blessing',
    label: 'Blessed Year-and-a-Day Handfasting',
    category: 'kinship_courtship',
    description: 'Sanctions unwed trial cohabitation between betrothed youths prior to formal altar vows.',
    conflictsWith: ['iron_restraint_vows'],
    excludesDoctrines: ['ascetic_renunciation'],
    mechanics: {
      unwedCourtshipPolicy: 'chartered',
      unwedLineagePolicy: 'legitimizable',
      fertilityMult: 1.1,
      unrestOffset: -2,
    },
  },
  {
    id: 'hearth_liberty',
    label: 'Unfettered Hearth Companionship',
    category: 'kinship_courtship',
    description: 'Treats consensual unwed bonds as private household custom rather than court crime.',
    conflictsWith: ['iron_restraint_vows', 'strict_dualist_order'],
    excludesDoctrines: ['ascetic_renunciation'],
    mechanics: {
      unwedCourtshipPolicy: 'unregulated',
      hearthVowPolicy: 'sanctioned_fine',
      companionshipPolicy: 'recognized',
      unwedLineagePolicy: 'equal_heir',
      fertilityMult: 1.08,
    },
  },
  {
    id: 'sacred_endogamy',
    label: 'Sacred Lineage Union',
    category: 'kinship_courtship',
    description: 'Reveres close-kin royal alliances to preserve pure dynastic standing.',
    conflictsWith: ['strict_exogamy_degrees'],
    mechanics: { minKinshipDegrees: 1, pietyGainMult: 1.1, opinionVsOtherFaith: -12 },
  },
  {
    id: 'strict_exogamy_degrees',
    label: 'Fourfold Kinship Barrier',
    category: 'kinship_courtship',
    description: 'Strictly prohibits marriage within four degrees of kin or sponsor affinity.',
    conflictsWith: ['sacred_endogamy'],
    mechanics: { minKinshipDegrees: 4, tradeIncomeMult: 1.03 },
  },
  {
    id: 'strict_dualist_order',
    label: 'Strict Dualist Household Order',
    category: 'kinship_courtship',
    description: 'Enforces traditional hearth pairings and separate civic spheres for men and women.',
    conflictsWith: ['hearth_liberty', 'sacred_band_brotherhood'],
    mechanics: { companionshipPolicy: 'prohibited', unwedCourtshipPolicy: 'restricted', femaleCommandersAllowed: false },
  },

  // ── 5. RITES & SYMBOLISM ─────────────────────────────────────────────────
  {
    id: 'reliquary_veneration',
    label: 'Reliquary Veneration',
    category: 'ritual',
    description: 'Draws pilgrims to venerated shrines, gilded icons, and founder tombs.',
    conflictsWith: ['strict_iconoclasm'],
    mechanics: { tradeIncomeMult: 1.04, pietyGainMult: 1.1 },
  },
  {
    id: 'strict_iconoclasm',
    label: 'Strict Iconoclasm',
    category: 'ritual',
    description: 'Bans graven idols, painted figures, and gilded statues from worship.',
    conflictsWith: ['reliquary_veneration', 'ancestor_shrines'],
    mechanics: { heresyRateMult: 1.1, corruptionDetectionBonus: 0.06 },
  },
  {
    id: 'ancestor_shrines',
    label: 'Ancestor Shrines',
    category: 'ritual',
    description: 'Honors house founders with household tablets and lineage chants.',
    conflictsWith: ['strict_iconoclasm'],
    mechanics: { siegeDefenseBonus: 5, pietyGainMult: 1.08 },
  },
  {
    id: 'omen_divination',
    label: 'Augury & Divination',
    category: 'ritual',
    description: 'Consults flight of birds, bone-cracks, and stars before battle.',
    mechanics: { pietyGainMult: 1.08, warDesireMult: 0.95 },
  },
  {
    id: 'monastic_universities',
    label: 'Cloistered Cathedral Schools',
    category: 'ritual',
    description: 'Funds cathedral scriptoria and astronomy chairs out of temple prebends.',
    conflictsWith: ['strict_iconoclasm'],
    mechanics: { techResearchMult: 1.18, pietyGainMult: 1.06, liturgicalGoods: ['Paper & Codices'] },
  },
  {
    id: 'vernacular_sermons',
    label: 'Vernacular Pulpit Preaching',
    category: 'ritual',
    description: 'Delivers sermons and printed homilies in everyday regional speech.',
    conflictsWith: ['mendicant_poverty'],
    mechanics: { heresySuppressionBonus: 0.14, techResearchMult: 1.08, liturgicalGoods: ['Paper & Codices'] },
  },
  {
    id: 'clerical_investiture_defense',
    label: 'Gregorian Curial Autonomy',
    category: 'justice',
    description: 'Forbids lay kings from investing abbots or taxing cathedral lands without pontifical assent.',
    conflictsWith: ['royal_divine_right'],
    mechanics: { investitureTensionBonus: 3, clericalShareBonus: 0.03, sanctuaryProtectionBonus: 10 },
  },
  {
    id: 'lay_investiture_accord',
    label: 'Royal Concordat of Altars',
    category: 'justice',
    description: 'Recognizes the sovereign’s ancient right to nominate bishoprics and collect church aids.',
    conflictsWith: ['clerical_investiture_defense'],
    mechanics: { investitureTensionBonus: -3, taxIncomeMult: 1.05 },
  },
  {
    id: 'crusading_vow_orders',
    label: 'Consecrated Militant Chapters',
    category: 'martial',
    description: 'Charters vowed knightly brotherhoods to escort pilgrims and hold frontier castles.',
    conflictsWith: ['oath_of_nonviolence'],
    excludesDoctrines: ['pacifist_sanctuary'],
    mechanics: { battleZealBonus: 1, pilgrimagePullMult: 1.15, allowsHolyReclamation: true, liturgicalGoods: ['Steel Arms & Armor'] },
  },
  {
    id: 'relic_translation_guilds',
    label: 'Reliquary Guild Patronage',
    category: 'economy_labor',
    description: 'Sanctifies licensed relic-shrines, wax-chandlers, and pilgrim ferry charters.',
    conflictsWith: ['strict_iconoclasm'],
    mechanics: { pilgrimagePullMult: 1.28, tradeIncomeMult: 1.06, liturgicalGoods: ['Holy Relics', 'Beeswax Candles'] },
  },
  {
    id: 'heresy_disputation_inquest',
    label: 'Public Disputation Tribunals',
    category: 'justice',
    description: 'Confronts heterodox preachers in open market debates backed by archival scripture.',
    mechanics: { heresySuppressionBonus: 0.22, corruptionDetectionBonus: 0.08, techResearchMult: 1.04 },
  },
  {
    id: 'sacred_music_polyphony',
    label: 'Sacred Polyphony & Bell-Foundries',
    category: 'ritual',
    description: 'Casts monumental bronze cathedral bells and composes polyphonic masses.',
    mechanics: { unrestOffset: -2, pilgrimagePullMult: 1.1, liturgicalGoods: ['Bronze & Brassware'] },
  },
  {
    id: 'heretical_printing_ban',
    label: 'Index of Prohibited Codices',
    category: 'justice',
    description: 'Subjects presses and foreign codices to clerical censorship before public sale.',
    conflictsWith: ['vernacular_sermons', 'monastic_universities'],
    excludesDoctrines: ['scholastic_rationalism'],
    mechanics: { heresySuppressionBonus: 0.12, techResearchMult: 0.85, corruptionDetectionBonus: 0.05 },
  },
  {
    id: 'pilgrim_hospitaler_vows',
    label: 'Hospitaller Waystation Vows',
    category: 'economy_labor',
    description: 'Maintains stone bridges, alpine hospices, and boiled-herb wards along pilgrimage roads.',
    mechanics: { pilgrimagePullMult: 1.2, epidemicResistanceBonus: 0.1, carryingCapMult: 1.04, liturgicalGoods: ['Apothecary Remedies'] },
  },
];

export interface SacredRitualDef {
  id: string;
  label: string;
  description: string;
  excludesDoctrines?: string[];
  mechanics: ReligionMechanics;
}

export const SACRED_RITUALS_DICT: SacredRitualDef[] = [
  {
    id: 'equinox_hearth_rite',
    label: 'Equinox Hearth-Union Rite',
    description:
      'The sovereign or high priestess performs a seasonal union ceremony at the mother sanctuary to bless harvest and lineage.',
    excludesDoctrines: ['ascetic_renunciation'],
    mechanics: { carryingCapMult: 1.07, fertilityMult: 1.15, opinionVsOtherFaith: -12 },
  },
  {
    id: 'temple_cantors',
    label: 'Consecrated Temple Cantors & Dancers',
    description:
      'Sanctuaries maintain consecrated musicians, dancers, and court companions funded by pilgrim tithes.',
    excludesDoctrines: ['ascetic_renunciation', 'universal_orthodoxy'],
    mechanics: { tradeIncomeMult: 1.06, pietyGainMult: 1.08, clericalCelibacy: false },
  },
  {
    id: 'lantern_mysteries',
    label: 'Torchlit Lantern Mysteries',
    description:
      'Nocturnal festival rites of spiced wine, drumming, and masked processions that ease rigid caste tension.',
    excludesDoctrines: ['ascetic_renunciation', 'legalistic_covenant'],
    mechanics: { unrestOffset: -3, heresyRateMult: 1.2, corruptionDetectionBonus: -0.04 },
  },
  {
    id: 'penitential_vigil',
    label: 'Penitential Fasting & Stone Vigil',
    description:
      'Devout adherents keep sleepless vigils and strict bread-and-water fasts during famine and war.',
    excludesDoctrines: ['syncretic_pluralism'],
    mechanics: { pietyGainMult: 1.22, battleZealBonus: 1, fertilityMult: 0.94 },
  },
  {
    id: 'trial_of_majority',
    label: 'Rite of Majority & Endurance',
    description: 'Youths endure wilderness exposure or ritual sparring to claim full adult civic standing.',
    excludesDoctrines: ['pacifist_sanctuary'],
    mechanics: { battleZealBonus: 1, carryingCapMult: 0.98 },
  },
  {
    id: 'ablution_purification',
    label: 'Sevenfold Water & Smoke Lustration',
    description: 'Mandates ritual bathing after combat, childbirth, funerary duties, and long journeys.',
    mechanics: { epidemicResistanceBonus: 0.16, carryingCapMult: 1.03 },
  },
  {
    id: 'votive_steward_orders',
    label: 'Votive Non-Dynastic Stewards',
    description:
      'Senior temple treasurers and palace chamberlains take irreversible vows severing all house claims to curb greed.',
    excludesDoctrines: ['pacifist_sanctuary'],
    mechanics: { allowVotiveStewardOffice: true, clericalCelibacy: true, corruptionDetectionBonus: 0.12 },
  },
  {
    id: 'solstice_vigil',
    label: 'Solstice Hearth Libations',
    description: 'Communal winter feasts, ale-horns, and truce-pledges resolving year-old house grudges.',
    mechanics: { unrestOffset: -2, tradeIncomeMult: 1.03, syncretismLevel: 1 },
  },
  {
    id: 'canonical_jubilee_indulgences',
    label: 'Jubilee Shrine Processions',
    description: 'Grants ceremonial remission of civic penance to pilgrims reaching consecrated cathedrals.',
    excludesDoctrines: ['ascetic_renunciation'],
    mechanics: { pilgrimagePullMult: 1.3, tradeIncomeMult: 1.05, investitureTensionBonus: 1 },
  },
  {
    id: 'incense_censing_vigil',
    label: 'Frankincense & Myrrh Censing',
    description: 'Fills basilicas with aromatic resin clouds before high synods and royal coronations.',
    mechanics: { pietyGainMult: 1.1, epidemicResistanceBonus: 0.05, liturgicalGoods: ['Incense', 'Myrrh & Resins'] },
  },
  {
    id: 'sacred_bread_chalice',
    label: 'Consecrated Chalice & Loaf',
    description: 'Breaks leavened wheat bread and pours vintage altar wine for every parishioner.',
    mechanics: { unrestOffset: -1, pietyGainMult: 1.08, liturgicalGoods: ['Wine', 'Grain'] },
  },
  {
    id: 'scholarly_disputation_synod',
    label: 'Annual Quodlibet Disputation',
    description: 'Masters and bishops debate theology, astronomy, and canon law before open town squares.',
    mechanics: { techResearchMult: 1.14, heresySuppressionBonus: 0.08, liturgicalGoods: ['Paper & Codices'] },
  },
  {
    id: 'chivalric_vigil_of_arms',
    label: 'Night Vigil of Consecrated Steel',
    description: 'Squires kneel beside lit tapers over unsheathed blades until dawn mass.',
    excludesDoctrines: ['pacifist_sanctuary'],
    mechanics: { battleZealBonus: 1, pietyGainMult: 1.06, liturgicalGoods: ['Beeswax Candles', 'Steel Arms & Armor'] },
  },
];

export interface CanonFormDef {
  id: string;
  prefix: string;
  medium: string;
  preservationSite: string;
}

export const CANON_FORMS: CanonFormDef[] = [
  { id: 'epistles', prefix: 'Epistles', medium: 'illuminated vellum', preservationSite: 'preserved in chancel arks' },
  { id: 'ledger', prefix: 'Sacred Ledger', medium: 'waxed linen and ink', preservationSite: 'audited annually by sworn stewards' },
  { id: 'chants', prefix: 'Oral Lays & Chants', medium: 'memory and song', preservationSite: 'passed from masters to acolytes by firelight' },
  { id: 'annals', prefix: 'Chronicles & Annals', medium: 'bound calfskin', preservationSite: 'locked within the mother archives' },
  { id: 'codex', prefix: 'Mystic Codex', medium: 'blackened parchment', preservationSite: 'hidden beneath velvet draperies' },
  { id: 'tablets', prefix: 'Oath-Tablets', medium: 'carved porphyry and bronze', preservationSite: 'embedded in foundation keystones' },
  { id: 'sutras', prefix: 'Seven-Fold Sutras', medium: 'silk scrolls', preservationSite: 'unrolled only during the high solstices' },
  { id: 'psalters', prefix: 'Choral Psalter', medium: 'gilt-edged sheepskin', preservationSite: 'chained to cathedral choir lecterns' },
  { id: 'commentaries', prefix: 'Scholastic Glosses', medium: 'cotton-rag folios', preservationSite: 'debated inside abbey chapter houses' },
  { id: 'liturgies', prefix: 'Book of Rites', medium: 'crimson-inked vellum', preservationSite: 'carried in ivory reliquary cases' },
  { id: 'edicts', prefix: 'Canonical Decretals', medium: 'sealed chancery rolls', preservationSite: 'stored inside lead-lined cathedral vaults' },
  { id: 'hymnals', prefix: 'Covenant Hymnal', medium: 'stitched birch-bark and linen', preservationSite: 'sung aloud at parish thresholds' },
];

export interface SacredTabooDef {
  id: string;
  domain: TabooDomain;
  label: string;
  crimeIdEquivalent: string;
  scandalTriggerDescription: string;
  unrestPenaltyOnViolation: number;
  pietyPenaltyOnViolation: number;
  grantsCasusBelli?: string;
  mechanics?: ReligionMechanics;
}

export const SACRED_TABOOS: SacredTabooDef[] = [
  // ── 1. WARFARE, ARMS & SACRED TRUCES ─────────────────────────────────────
  { id: 'sacred_season_war', domain: 'warfare', label: 'Breaking the Truce of Holy Seasons', crimeIdEquivalent: 'sacrilege', scandalTriggerDescription: 'waged war during the consecrated Truce Season', unrestPenaltyOnViolation: 8, pietyPenaltyOnViolation: 300 },
  { id: 'tainted_arms', domain: 'warfare', label: 'Tainted Arms & Forbidden Alchemical Fire', crimeIdEquivalent: 'treason', scandalTriggerDescription: 'deployed tainted shafts and prohibited pitch-fire', unrestPenaltyOnViolation: 6, pietyPenaltyOnViolation: 150, mechanics: { tabooGoods: ['Alchemical Mercury', 'Saltpeter'] } },
  { id: 'missile_dishonor', domain: 'warfare', label: 'Unchivalric Missile Weapons', crimeIdEquivalent: 'contempt_of_court', scandalTriggerDescription: 'relied on crossbows and ambush bows over noble shieldlines', unrestPenaltyOnViolation: 5, pietyPenaltyOnViolation: 100, mechanics: { battleZealBonus: 1, tabooGoods: ['Crossbow Bolts'] } },
  { id: 'scorched_wells', domain: 'warfare', label: 'Defiling Wells & Salting Fields', crimeIdEquivalent: 'treason', scandalTriggerDescription: 'fouled county wells and salted arable soil', unrestPenaltyOnViolation: 14, pietyPenaltyOnViolation: 250, grantsCasusBelli: 'Punitive_Coalition' },
  { id: 'night_battle', domain: 'warfare', label: 'Dishonorable Night Combat', crimeIdEquivalent: 'contempt_of_court', scandalTriggerDescription: 'struck an enemy camp under cover of midnight darkness', unrestPenaltyOnViolation: 4, pietyPenaltyOnViolation: 90 },

  // ── 2. FUNERARY & ANCESTRAL ──────────────────────────────────────────────
  { id: 'earth_interment_taboo', domain: 'funerary', label: 'Subterranean Interment in Pure Soil', crimeIdEquivalent: 'sacrilege', scandalTriggerDescription: 'interred the fallen underground instead of sky-cairns or pyres', unrestPenaltyOnViolation: 9, pietyPenaltyOnViolation: 140 },
  { id: 'pyre_rite_taboo', domain: 'funerary', label: 'Use of Funerary Pyres', crimeIdEquivalent: 'sacrilege', scandalTriggerDescription: 'used pyres for the fallen, violating traditional interment law', unrestPenaltyOnViolation: 10, pietyPenaltyOnViolation: 180, mechanics: { epidemicResistanceBonus: -0.25 } },
  { id: 'funerary_contact', domain: 'funerary', label: 'Unpurified Funerary Contact', crimeIdEquivalent: 'sacrilege', scandalTriggerDescription: 'entered a consecrated hall without thirty-day lustration after funerary duties', unrestPenaltyOnViolation: 6, pietyPenaltyOnViolation: 80 },
  { id: 'banner_spoils', domain: 'funerary', label: 'Grim Battlefield Trophies', crimeIdEquivalent: 'treason', scandalTriggerDescription: 'took grim personal trophies from fallen commanders for standards', unrestPenaltyOnViolation: 7, pietyPenaltyOnViolation: 120 },
  { id: 'desecration_remains', domain: 'funerary', label: 'Disturbing Ancestral Cairns', crimeIdEquivalent: 'sacrilege', scandalTriggerDescription: 'looted sacred cairns and left fallen warriors unconsecrated', unrestPenaltyOnViolation: 9, pietyPenaltyOnViolation: 160 },

  // ── 3. DIETARY, CORPOREAL & PURITY ───────────────────────────────────────
  { id: 'carnivore_scavenger', domain: 'dietary_corporeal', label: 'Tasting of Scavengers & Swine', crimeIdEquivalent: 'sacrilege', scandalTriggerDescription: 'consumed prohibited swine or bottom-dwelling scavengers', unrestPenaltyOnViolation: 7, pietyPenaltyOnViolation: 100 },
  { id: 'unblessed_feast', domain: 'dietary_corporeal', label: 'Unblessed & Improperly Prepared Meats', crimeIdEquivalent: 'sacrilege', scandalTriggerDescription: 'partook of uncertified banquet meats outside temple inspection', unrestPenaltyOnViolation: 9, pietyPenaltyOnViolation: 130, mechanics: { carryingCapMult: 0.97 } },
  { id: 'herbivorous_sanctity', domain: 'dietary_corporeal', label: 'Strict Herbivorous Sanctity', crimeIdEquivalent: 'sacrilege', scandalTriggerDescription: 'served livestock dishes at noble banquets in breach of sanctuary vows', unrestPenaltyOnViolation: 8, pietyPenaltyOnViolation: 150, mechanics: { carryingCapMult: 0.96, pietyGainMult: 1.08, tabooGoods: ['Livestock', 'Dried Fish'] } },
  { id: 'strong_drink', domain: 'dietary_corporeal', label: 'Carousing & Fermented Mash', crimeIdEquivalent: 'contempt_of_court', scandalTriggerDescription: 'imbibed strong spirits during sacred silence', unrestPenaltyOnViolation: 4, pietyPenaltyOnViolation: 70, mechanics: { corruptionDetectionBonus: 0.05, tabooGoods: ['Wine', 'Distilled Spirits', 'Ale & Beer'] } },
  { id: 'vanity_markings', domain: 'dietary_corporeal', label: 'Ornamental Ink & Vanity Markings', crimeIdEquivalent: 'contempt_of_court', scandalTriggerDescription: 'altered natural appearance with prohibited cosmetic dyes or marks', unrestPenaltyOnViolation: 5, pietyPenaltyOnViolation: 90, mechanics: { tabooGoods: ['Dyes'] } },
  { id: 'unshorn_hair', domain: 'dietary_corporeal', label: 'Shearing of Sacred Hair or Beard', crimeIdEquivalent: 'treason', scandalTriggerDescription: 'forcibly sheared a captive peer’s consecrated hair', unrestPenaltyOnViolation: 6, pietyPenaltyOnViolation: 110, grantsCasusBelli: 'Vengeance_of_Honor' },

  // ── 4. ECOLOGY, WILDERNESS & SACRED BEASTS ───────────────────────────────
  { id: 'slaying_totem_beast', domain: 'ecology', label: 'Hunting the Sacred Totem Beast', crimeIdEquivalent: 'sacrilege', scandalTriggerDescription: 'hunted the realm’s consecrated heraldic beast during a royal chase', unrestPenaltyOnViolation: 10, pietyPenaltyOnViolation: 200, mechanics: { tabooGoods: ['Furs', 'Ivory'] } },
  { id: 'felling_sacred_timber', domain: 'ecology', label: 'Clearing Ancient Boundary Groves', crimeIdEquivalent: 'sacrilege', scandalTriggerDescription: 'sent woodcutters into protected elder groves', unrestPenaltyOnViolation: 12, pietyPenaltyOnViolation: 180 },
  { id: 'damming_living_water', domain: 'ecology', label: 'Obstructing Living River Arteries', crimeIdEquivalent: 'customs_fraud', scandalTriggerDescription: 'erected mill-weirs that choked sacred downstream currents', unrestPenaltyOnViolation: 8, pietyPenaltyOnViolation: 110 },
  { id: 'deep_quarry_ban', domain: 'ecology', label: 'Deep Delving & Wounding Sacred Peaks', crimeIdEquivalent: 'sacrilege', scandalTriggerDescription: 'opened deep iron and silver shafts beneath sacred peaks', unrestPenaltyOnViolation: 9, pietyPenaltyOnViolation: 150, mechanics: { taxIncomeMult: 0.95 } },

  // ── 5. KNOWLEDGE, LANGUAGE & CANON ───────────────────────────────────────
  { id: 'vernacular_scripture', domain: 'knowledge_canon', label: 'Translating the Sacred Tongue', crimeIdEquivalent: 'heresy', scandalTriggerDescription: 'rendered holy writ into vulgar commoners’ speech', unrestPenaltyOnViolation: 11, pietyPenaltyOnViolation: 220, mechanics: { heresyRateMult: 1.2, techResearchMult: 0.92 } },
  { id: 'writing_oral_lore', domain: 'knowledge_canon', label: 'Inscribing Oral Mystery Lays', crimeIdEquivalent: 'sacrilege', scandalTriggerDescription: 'committed secret bardic chants onto perishable parchment', unrestPenaltyOnViolation: 7, pietyPenaltyOnViolation: 140, mechanics: { tabooGoods: ['Parchment & Vellum', 'Paper & Codices'], techResearchMult: 0.9 } },
  { id: 'naming_the_divine', domain: 'knowledge_canon', label: 'Uttering the Hidden True Name', crimeIdEquivalent: 'heresy', scandalTriggerDescription: 'spoke the unutterable Divine Name outside the inner sanctum', unrestPenaltyOnViolation: 9, pietyPenaltyOnViolation: 200 },
  { id: 'anatomical_study_taboo', domain: 'knowledge_canon', label: 'Prohibited Anatomical Study', crimeIdEquivalent: 'sorcery', scandalTriggerDescription: 'permitted court chirurgeons to conduct forbidden anatomical inquiries', unrestPenaltyOnViolation: 8, pietyPenaltyOnViolation: 130, mechanics: { epidemicResistanceBonus: -0.05, techResearchMult: 0.92 } },
  { id: 'forbidden_augury', domain: 'knowledge_canon', label: 'Midnight Augury & Scrying', crimeIdEquivalent: 'sorcery', scandalTriggerDescription: 'discovered practicing midnight scrying with prohibited mirrors', unrestPenaltyOnViolation: 14, pietyPenaltyOnViolation: 250 },

  // ── 6. SOCIAL HIERARCHY, CASTE & SUMPTUARY ───────────────────────────────
  { id: 'usury', domain: 'social_caste', label: 'Lending at Compound Interest', crimeIdEquivalent: 'customs_fraud', scandalTriggerDescription: 'extracted compound usury from co-religionists', unrestPenaltyOnViolation: 6, pietyPenaltyOnViolation: 100 },
  { id: 'oathbreaking', domain: 'social_caste', label: 'Violation of Sealed Assizes', crimeIdEquivalent: 'treason', scandalTriggerDescription: 'trampled upon sworn sanctuary oaths', unrestPenaltyOnViolation: 12, pietyPenaltyOnViolation: 220 },
  { id: 'sumptuary_purple', domain: 'social_caste', label: 'Usurping Sacred Fur & High Purple', crimeIdEquivalent: 'customs_fraud', scandalTriggerDescription: 'common burghers paraded in royal ermine and Tyrian dye', unrestPenaltyOnViolation: 5, pietyPenaltyOnViolation: 60, mechanics: { tabooGoods: ['Silk', 'Jewelry & Regalia'] } },
  { id: 'noble_manual_labor', domain: 'social_caste', label: 'Noble Taint of Trade & Soil (Dérogeance)', crimeIdEquivalent: 'contempt_of_court', scandalTriggerDescription: 'landed peers demeaned their house in counting-house commerce', unrestPenaltyOnViolation: 4, pietyPenaltyOnViolation: 80, mechanics: { tradeIncomeMult: 0.96 } },
  { id: 'hearth_table_rank', domain: 'social_caste', label: 'Breaching Rank at the Banquet Table', crimeIdEquivalent: 'sacrilege', scandalTriggerDescription: 'dined from shared platters across strictly segregated estate ranks', unrestPenaltyOnViolation: 7, pietyPenaltyOnViolation: 110 },
  { id: 'simony_sale_of_offices', domain: 'social_caste', label: 'Simony & Sale of Sacred Sees', crimeIdEquivalent: 'customs_fraud', scandalTriggerDescription: 'purchased ecclesiastical prelacies and benefices with coin', unrestPenaltyOnViolation: 9, pietyPenaltyOnViolation: 180, mechanics: { corruptionDetectionBonus: 0.08, investitureTensionBonus: 2 } },

  // ── 7. KINSHIP, GENDER & LIFE-CYCLE ──────────────────────────────────────
  { id: 'remarrying_widow', domain: 'kinship_lifecycle', label: 'Widow Remarriage', crimeIdEquivalent: 'contempt_of_court', scandalTriggerDescription: 'violated perpetual widow-mourning to transfer dower lands', unrestPenaltyOnViolation: 5, pietyPenaltyOnViolation: 90 },
  { id: 'unilateral_repudiation', domain: 'kinship_lifecycle', label: 'Casting Aside a Lawful Spouse', crimeIdEquivalent: 'treason', scandalTriggerDescription: 'unilaterally repudiated an anointed spouse without pontifical decree', unrestPenaltyOnViolation: 7, pietyPenaltyOnViolation: 160 },
  { id: 'role_boundary_breach', domain: 'kinship_lifecycle', label: 'Crossing Traditional Civic & Martial Roles', crimeIdEquivalent: 'contempt_of_court', scandalTriggerDescription: 'assumed martial or priestly offices reserved by custom', unrestPenaltyOnViolation: 6, pietyPenaltyOnViolation: 100, mechanics: { femaleCommandersAllowed: false } },

  // ── 8. COURTSHIP ETHICS, HOUSEHOLD VOWS & BONDED LABOR ───────────────────
  { id: 'sanctuary_ward_breach', domain: 'courtship_labor', label: 'Unlawful Seizure & Breach of Wardship (Lex Custodia)', crimeIdEquivalent: 'treason', scandalTriggerDescription: 'violated sanctuary wardship or seized unwilling citizens during raids', unrestPenaltyOnViolation: 15, pietyPenaltyOnViolation: 320, grantsCasusBelli: 'Vengeance_for_Ward_Breach', mechanics: { sanctuaryBreachMult: 2.0 } },
  { id: 'unwed_wardship_breach', domain: 'courtship_labor', label: 'Breach of Unwed Wardship', crimeIdEquivalent: 'courtship_offense', scandalTriggerDescription: 'entered an unsanctioned unwed liaison, dishonoring house wardship', unrestPenaltyOnViolation: 5, pietyPenaltyOnViolation: 110, mechanics: { unwedCourtshipPolicy: 'restricted', unwedLineagePolicy: 'disinherited' } },
  { id: 'hearth_vow_breach', domain: 'courtship_labor', label: 'Breaking the Marital Hearth-Vow', crimeIdEquivalent: 'vow_breach', scandalTriggerDescription: 'betrayed sworn wedlock through secret court intrigue', unrestPenaltyOnViolation: 8, pietyPenaltyOnViolation: 160, mechanics: { hearthVowPolicy: 'restricted' } },
  { id: 'unlicensed_companionship', domain: 'courtship_labor', label: 'Prohibited Private Companionship', crimeIdEquivalent: 'heresy', scandalTriggerDescription: 'exposed in a non-traditional private bond contrary to canon', unrestPenaltyOnViolation: 6, pietyPenaltyOnViolation: 140, mechanics: { companionshipPolicy: 'prohibited' } },
  { id: 'clerical_vow_breach', domain: 'courtship_labor', label: 'Breaking the Cloister Vow', crimeIdEquivalent: 'sacrilege', scandalTriggerDescription: 'kept a secret household while holding celibate office', unrestPenaltyOnViolation: 10, pietyPenaltyOnViolation: 200, mechanics: { clericalCelibacy: true } },
  { id: 'bonded_servitude_ban', domain: 'courtship_labor', label: 'Prohibition of Bonded Servitude', crimeIdEquivalent: 'heresy', scandalTriggerDescription: 'traded or held human beings in hereditary bonded labor', unrestPenaltyOnViolation: 14, pietyPenaltyOnViolation: 280, grantsCasusBelli: 'Liberation_of_Wards', mechanics: { laborPolicy: 'free_citizenry', allowsLiberationCB: true } },
  { id: 'conscripting_faithful', domain: 'courtship_labor', label: 'Bonding of Co-Religionists', crimeIdEquivalent: 'sacrilege', scandalTriggerDescription: 'bound fellow believers into forced labor after a siege', unrestPenaltyOnViolation: 13, pietyPenaltyOnViolation: 240, grantsCasusBelli: 'Rescue_of_the_Faithful', mechanics: { laborPolicy: 'captive_tribute' } },
  { id: 'ward_mistreatment', domain: 'courtship_labor', label: 'Harming Bonded Wards Without Assize', crimeIdEquivalent: 'treason', scandalTriggerDescription: 'mistreated indentured wards or split families without magistrate review', unrestPenaltyOnViolation: 6, pietyPenaltyOnViolation: 95 },
];
