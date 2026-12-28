import {
  buildCommodityModifierRows,
  buildCrimeModifierRows,
  buildMasteryModifierRows,
  buildShipModifierRows,
  buildTechModifierRows,
  buildTraitModifierRows,
  getLiveCatalogCounts,
} from './wikiDynamicTables';

export type WikiCategoryId =
  | 'getting_started'
  | 'systems_modifiers'
  | 'geography'
  | 'governance'
  | 'economy'
  | 'warfare'
  | 'society'
  | 'chronicles_tools';

export interface WikiCategory {
  id: WikiCategoryId;
  title: string;
  description: string;
}

export interface WikiInfoboxRow {
  label: string;
  value: string;
}

export interface WikiSectionBlock {
  type: 'paragraph' | 'bullets' | 'steps' | 'table' | 'callout';
  text?: string;
  items?: string[];
  headers?: string[];
  rows?: string[][];
  tone?: 'info' | 'tip' | 'warning';
  title?: string;
}

export interface WikiSection {
  id: string;
  heading: string;
  blocks: WikiSectionBlock[];
}

export type WikiActionKind =
  | 'open_settings'
  | 'open_shortcuts'
  | 'open_ledger'
  | 'open_compendium'
  | 'open_mods'
  | 'open_new_world'
  | 'open_saves'
  | 'enter_builder'
  | 'open_chronicles';

export interface WikiArticle {
  id: string;
  category: WikiCategoryId;
  title: string;
  subtitle: string;
  summary: string;
  keywords: string[];
  infoboxTitle?: string;
  infobox: WikiInfoboxRow[];
  sections: WikiSection[];
  /** Optional lazy builder returning live engine-derived sections (keeps modifier catalogs 100% exact). */
  dynamicSections?: () => WikiSection[];
  /** Renders an interactive architecture diagram at the top of the article. */
  diagram?: 'system_interconnections';
  /** Enables instant row-filtering above large reference tables. */
  filterableTables?: boolean;
  relatedIds: string[];
  action?: {
    label: string;
    kind: WikiActionKind;
  };
}

export const WIKI_CATEGORIES: WikiCategory[] = [
  {
    id: 'getting_started',
    title: 'Getting Started',
    description: 'Core loop, playstyles, workspaces, and keyboard controls.',
  },
  {
    id: 'systems_modifiers',
    title: 'Systems & Modifiers',
    description: 'Cross-system interconnections, feedback loops, and exhaustive live modifier tables.',
  },
  {
    id: 'geography',
    title: 'Geography & Atlas',
    description: 'Procedural world generation, map styles, layers, weather, and city maps.',
  },
  {
    id: 'governance',
    title: 'Realm & Governance',
    description: 'Feudal titles, courts, dynasties, heraldry, and lifestyle mastery trees.',
  },
  {
    id: 'economy',
    title: 'Economy & Trade',
    description: 'Fiscal plumbing, markets, trade routes, banking, mining, and industry.',
  },
  {
    id: 'warfare',
    title: 'Warfare & Diplomacy',
    description: 'Wars, personal unions, land armies, sieges, naval fleets, and revolts.',
  },
  {
    id: 'society',
    title: 'Society & Belief',
    description: 'Justice, crime catalogs, cultures, religions, schisms, and technology.',
  },
  {
    id: 'chronicles_tools',
    title: 'Chronicles & Tools',
    description: 'Historical annals, compendium, world builder, modding, and saves.',
  },
];

export const WIKI_ARTICLES: WikiArticle[] = [
  // =========================================================================
  // GETTING STARTED
  // =========================================================================
  {
    id: 'overview',
    category: 'getting_started',
    title: 'Atlas Imperialis Overview',
    subtitle: 'Grand strategy sandbox and living world-chronicle simulator',
    summary:
      'Atlas Imperialis combines a real-time monthly grand strategy simulation with a deterministic procedural atlas, living dynasties, closed-loop economics, and long-form chronicle generation.',
    keywords: ['overview', 'introduction', 'what is', 'simulation', 'sandbox', 'guide', 'home'],
    infoboxTitle: 'Atlas Imperialis',
    infobox: [
      { label: 'Genre', value: 'Grand Strategy & World Sim' },
      { label: 'Time Step', value: 'Monthly (with sub-month progress)' },
      { label: 'Sim Speeds', value: '0.5× · 1× · 2× · 4×' },
      { label: 'Entry Modes', value: 'Ruler · Observer · Builder' },
      { label: 'Pre-History', value: '10-year deterministic warmup' },
      { label: 'Workspaces', value: 'Atlas · Realm · World · Chronicles' },
    ],
    sections: [
      {
        id: 'core-loop',
        heading: 'The Core Loop',
        blocks: [
          {
            type: 'paragraph',
            text: 'Every campaign begins on a freshly generated deterministic map shaped from a world seed and a [[world_generation|terrain template]]. Before control is handed to you, the engine runs a 10-year pre-history warmup so realms begin with established lineages, diplomatic rivalries, active workshops, trade routes, and recorded chronicles.',
          },
          {
            type: 'bullets',
            items: [
              'Choose how to engage from the main menu: take a throne via [[game_modes|Play as Ruler]], watch history unfold in [[game_modes|Observe World]], or sculpt geography and borders in [[world_builder|World Builder]].',
              'Advance time monthly using the timeline bar or Spacebar while responding to [[court_and_council|court decisions]], wars, succession handoffs, and fiscal pressures.',
              'Inspect every ruler, house, town, guild, war, and treaty through the [[ui_workspaces|four primary workspaces]] or bind them into an archival folio using the [[compendium_sagas|Compendium & Saga Studio]].',
            ],
          },
        ],
      },
      {
        id: 'simulation-pillars',
        heading: 'Core Simulation Pillars',
        blocks: [
          {
            type: 'table',
            headers: ['Pillar', 'What It Tracks', 'Primary Reference'],
            rows: [
              ['Cartography', 'Voronoi dual-mesh continents, rivers, biomes, weather, and 6 map styles', '[[map_styles_layers|Map Styles & Layers]]'],
              ['Statecraft', 'Feudal tiers, council politics, court events, loyalty, and gravitas', '[[feudal_hierarchy|Feudal Hierarchy & Titles]]'],
              ['Dynasties', 'Family trees, marriages, births, house caps, heraldry, and lifestyle perks', '[[dynasties_heraldry|Dynasties & Heraldry]]'],
              ['Economy', 'Double-entry realm ledgers, liquid coin pools, markets, banks, and mines', '[[fiscal_budget|Fiscal Plumbing & Budget]]'],
              ['Warfare', 'Pathfinding armies, sieges, battle tactics, naval fleets, and war weariness', '[[armies_sieges|Armies, Tactics & Sieges]]'],
              ['Society', 'Law & crime records, evolving cultures, faiths, schisms, and tech diffusion', '[[justice_crime|Justice, Crimes & Trials]]'],
              ['Memory', 'Canonical event ledger, historical annals, high sagas, and printed folios', '[[chronicles_ledger|Annals & Grand Ledger]]'],
            ],
          },
          {
            type: 'callout',
            tone: 'tip',
            title: 'Background Simulation',
            text: 'The simulation clock uses a background worker loop so campaigns keep advancing smoothly when switching tabs or minimizing the window (until an auto-pause rule triggers).',
          },
        ],
      },
    ],
    relatedIds: ['game_modes', 'ui_workspaces', 'controls_shortcuts', 'world_generation'],
  },
  {
    id: 'game_modes',
    category: 'getting_started',
    title: 'Game Modes & Playstyles',
    subtitle: 'Ruler, Observer, and World Builder modes',
    summary:
      'Switch seamlessly between ruling a single dynasty, observing autonomous kingdoms across centuries, or pausing time to sculpt continents, borders, and heraldry.',
    keywords: ['ruler', 'observer', 'builder', 'playstyle', 'auto-pause', 'succession', 'main menu'],
    infobox: [
      { label: 'Modes', value: 'Game (Ruler) · Observer · Builder' },
      { label: 'Ruler Auto-Pause', value: 'All 6 alerts enabled by default' },
      { label: 'Observer Auto-Pause', value: 'All 6 alerts disabled by default' },
      { label: 'Builder Simulation', value: 'Always paused for editing' },
      { label: 'Switch Anytime', value: 'Menu · Settings · Realm Picker' },
    ],
    sections: [
      {
        id: 'three-modes',
        heading: 'Three Ways to Play',
        blocks: [
          {
            type: 'table',
            headers: ['Mode', 'Control Scope', 'Time & Auto-Pause Behavior'],
            rows: [
              [
                'Play as Ruler',
                'Assumes sovereignty over one chosen realm and its reigning house. Succession hands control automatically to your heir when your sovereign dies.',
                'Runs with the Ruler auto-pause profile. Events like court decisions, wars, sieges involving your realm, succession, bankruptcy, and prolonged campaign strain can pause the clock.',
              ],
              [
                'Observe World',
                'Clears player realm ownership so every kingdom, vassal, and court acts strictly via AI autonomy.',
                'Uses the Observer auto-pause profile (off by default) so centuries can run uninterrupted without foreign decisions or sieges halting the timeline.',
              ],
              [
                'World Builder',
                'Unlocks terrain sculpting brushes, biome painters, border/river/route pens, settlement stamps, religion painting, and Heraldry Studio.',
                'Simulation is locked paused. Entering Game mode from Builder automatically bookmarks a Day-1 Creation Baseline if none exists for that seed.',
              ],
            ],
          },
        ],
      },
      {
        id: 'auto-pause-rules',
        heading: 'Auto-Pause Profiles',
        blocks: [
          {
            type: 'paragraph',
            text: 'Auto-pause rules are stored independently for Ruler and Observer profiles inside Settings. Even when playing as a Ruler, siege pauses are strictly scoped to sieges involving your realm or allied forces so distant wars never interrupt your pacing.',
          },
          {
            type: 'bullets',
            items: [
              'Court Decisions: Pauses when a pending decision awaits your reigning monarch.',
              'War Declared: Pauses when a conflict erupts involving your realm or allies.',
              'Siege Outcomes: Pauses when a relevant fortress falls or its siege is lifted.',
              'Succession: Pauses when a crown passes to a new heir.',
              'Crown Bankruptcy: Pauses when domestic debt defaults suspend sovereign credit.',
              'Supply Strain: Pauses when an active campaign stretches beyond 7 months.',
            ],
          },
        ],
      },
    ],
    relatedIds: ['overview', 'world_builder', 'court_and_council', 'controls_shortcuts'],
    action: { label: 'Open Settings', kind: 'open_settings' },
  },
  {
    id: 'ui_workspaces',
    category: 'getting_started',
    title: 'User Interface & Workspaces',
    subtitle: 'Top navigation, contextual ribbon, inspector, and inbox',
    summary:
      'The interface divides all game systems into four top-level workspaces—Atlas, Realm, World, and Chronicles—backed by global search, an event inbox, an optional map outliner, and a unified Settings modal.',
    keywords: ['ui', 'workspace', 'hud', 'top bar', 'ribbon', 'inspector', 'inbox', 'outliner', 'menu'],
    infobox: [
      { label: 'Atlas', value: 'Shortcut: 1' },
      { label: 'Realm', value: 'Shortcut: 2 (remembers sub-tab)' },
      { label: 'World', value: 'Shortcut: 3 (remembers sub-tab)' },
      { label: 'Chronicles', value: 'Shortcut: 4' },
      { label: 'Command Palette', value: '⌘/Ctrl + K' },
    ],
    sections: [
      {
        id: 'four-workspaces',
        heading: 'The Four Workspaces',
        blocks: [
          {
            type: 'table',
            headers: ['Workspace', 'Sub-Views Included', 'Purpose'],
            rows: [
              ['Atlas', 'Interactive map canvas, Floating Toolbar, Adaptive Inspector, Timeline Bar, Builder Palette (in Builder mode)', 'Spatial map exploration, territory selection, army marching, layer toggles, and terrain sculpting.'],
              ['Realm', 'Court Dossier, Feudal Domain, Grand Strategy & Wars (v17), Noble Houses', 'Ruler portrait, lifestyle mastery, council consensus, vassals, laws, diplomacy, factions, and active campaigns.'],
              ['World', 'Trade & Economy, Peoples & Faiths', 'Global commodity prices, market nodes, banks, extraction, cultures, languages, religions, and schisms.'],
              ['Chronicles', 'Historical Annals, Saga Studio, Embedded Compendium', 'Canonical timeline browsing, narrative saga generation, and full illustrated archival book export.'],
            ],
          },
        ],
      },
      {
        id: 'global-tools',
        heading: 'Global Header & Drawers',
        blocks: [
          {
            type: 'bullets',
            items: [
              'Sovereign Ribbon: Shown in Atlas view while ruling a realm. Displays heraldry, reigning sovereign prestige/stress, treasury balance, pending decisions, and active war count.',
              'Command Palette (⌘/Ctrl+K): Fuzzy search across realms, characters, noble houses, and settlements to jump straight to them.',
              'Event Inbox (I): Collects urgent alerts, pending actions, and digest entries, with focus links that pan the map or open the relevant panel.',
              'World Outliner (O): Optional pinned side strip for rapid monitoring of your realm during play.',
              'Grand World Ledger (⌘/Ctrl+L): Tabular comparison of every realm, economy, army, house, and town.',
              'Menu & Settings: Save/Load, seed controls, Royal Budget, PNG/SVG map export, Mod Manager, Optional Modules, Atlas Wiki, and Main Menu return.',
            ],
          },
        ],
      },
    ],
    relatedIds: ['controls_shortcuts', 'chronicles_ledger', 'compendium_sagas', 'overview'],
    action: { label: 'Open Grand Ledger', kind: 'open_ledger' },
  },
  {
    id: 'controls_shortcuts',
    category: 'getting_started',
    title: 'Controls & Shortcuts',
    subtitle: 'Keyboard hotkeys for navigation, pacing, and world editing',
    summary:
      'Every core workspace, modal drawer, and timeline control responds to single-key shortcuts for rapid grand-strategy play.',
    keywords: ['keyboard', 'hotkeys', 'shortcuts', 'controls', 'space', 'escape', 'f1'],
    infobox: [
      { label: 'Help Sheet', value: '?' },
      { label: 'Open Wiki', value: 'F1' },
      { label: 'Play / Pause', value: 'Space' },
      { label: 'Undo / Redo Brush', value: '⌘/Ctrl+Z · Shift+Z / Y' },
    ],
    sections: [
      {
        id: 'hotkey-table',
        heading: 'Global Keyboard Reference',
        blocks: [
          {
            type: 'table',
            headers: ['Keys', 'Action', 'Context'],
            rows: [
              ['1', 'Open Atlas map', 'Global (outside text inputs & menus)'],
              ['2', 'Open Realm workspace', 'Restores last Realm sub-tab'],
              ['3', 'Open World workspace', 'Restores last World sub-tab'],
              ['4', 'Open Chronicles reader', 'Global'],
              ['Space', 'Play or pause timeline', 'Game & Observer modes when no modal is open'],
              ['⌘/Ctrl + K', 'Open Command Palette search', 'Global'],
              ['⌘/Ctrl + L', 'Open Grand World Ledger', 'Global'],
              ['I', 'Toggle Event Inbox drawer', 'Global'],
              ['O', 'Pin / unpin World Outliner', 'Global'],
              ['F1', 'Toggle Atlas Wiki', 'Global'],
              ['?', 'Show compact shortcut sheet', 'Global'],
              ['Esc', 'Close active overlay, drawer, or cancel draft stroke', 'Global & Builder'],
              ['Enter', 'Commit draft river, route, or border polyline', 'World Builder mode'],
              ['⌘/Ctrl + Z / Y', 'Undo / Redo terrain brush stroke', 'World Builder mode'],
            ],
          },
        ],
      },
    ],
    relatedIds: ['ui_workspaces', 'world_builder', 'game_modes'],
    action: { label: 'Show Shortcut Sheet', kind: 'open_shortcuts' },
  },

  // =========================================================================
  // SYSTEMS & MODIFIERS (INTERCONNECTIONS + EXHAUSTIVE LIVE TABLES)
  // =========================================================================
  {
    id: 'system_interconnections',
    category: 'systems_modifiers',
    title: 'System Interconnections & Loops',
    subtitle: 'How every simulation engine feeds, amplifies, and balances every other engine',
    summary:
      'Atlas Imperialis operates as a coupled grand-strategy ecosystem rather than isolated panels. Geography dictates climate and mines; harvests drive food security and unrest; wealth funds armies, scholars, and diplomacy; warfare causes devastation, secrets, and technology leaks; and every outcome is sealed into the single canonical event ledger.',
    keywords: ['interconnect', 'architecture', 'feedback loop', 'pipeline', 'dependencies', 'simulation', 'systems', 'matrix'],
    diagram: 'system_interconnections',
    infoboxTitle: 'Simulation Architecture',
    infobox: [
      { label: 'Tick Cadence', value: 'Monthly (+ seasonal sub-steps)' },
      { label: 'Ledger Source', value: 'Canonical Event Ledger' },
      { label: 'Money Conservation', value: 'Double-entry realm accounting' },
      { label: 'Core Feedbacks', value: 'Economy · Politics · War · Faith · Tech' },
    ],
    sections: [
      {
        id: 'causal-matrix',
        heading: 'Upstream-to-Downstream Causal Matrix',
        blocks: [
          {
            type: 'table',
            headers: ['Subsystem', 'Primary Inputs (Driven By)', 'Outputs & Downstream Systems Affected'],
            rows: [
              [
                '[[world_generation|Geography & Hydrology]]',
                'Seed, landmass template, sea level, raininess, wind angle, Builder brush diffs',
                'Biomes, river DAG, coastal ports, ore seams ([[mining_infrastructure|Mines]]), terrain travel costs ([[armies_sieges|Armies]]), carrying capacity',
              ],
              [
                '[[weather_seasons|Weather & Seasons]]',
                'World month (1–12), climate preset, spontaneous anomaly rolls',
                'Harvest/livestock/trade flow multipliers ([[commodities_markets|Markets]]), winter march attrition, sea pack ice harbor slows, famine risk',
              ],
              [
                '[[commodities_markets|Markets, Mines & Guilds]]',
                'Mines, local workshops, weather modifiers, caravan routes, tech bonuses',
                'Local prices, food security, [[factions_revolts|bread riots]], guild taxes, material gates for [[technology|Tech]] and [[naval_warfare|Ships]]',
              ],
              [
                '[[fiscal_budget|Treasury & Banking]]',
                'Tax policy, chancery efficiency, trade tolls, domestic/bank loans, war upkeep',
                'Crown coin vs. town purses, bank liquidity, [[banking_credit|bankruptcy defaults]], army morale ceiling, scholar stipends, royal patronage',
              ],
              [
                '[[lifestyle_trees|Lifestyle & Scholars]]',
                'Focus domain, ruler stats, court scholar stipends, deeds, health/captivity',
                '40 masteries modifying stats, tax efficiency, siege breach, spycraft, diplomacy, loan spreads, and tech speed',
              ],
              [
                '[[feudal_hierarchy|Feudal & Loyalty]]',
                'Titles, laws, tax policy, ruler gravitas, personality traits, opinion',
                'Tax & levy yields, council consensus, [[factions_revolts|faction ultimatums]], civil wars, secession ambitions',
              ],
              [
                '[[diplomacy_wars|Diplomacy & Warfare]]',
                'Power balance, logical reach, claims, alliances, personal unions, peace grace',
                'Army marching, battles, sieges, [[settlements_cities|devastation]], territorial transfer, war casualties, guild secret leaks',
              ],
              [
                '[[justice_crime|Justice & Crime]]',
                'Character traits, secrets, social tier, court jurisdiction, realm law, Cathedral Law tech',
                'Trials, imprisonment, capital punishment, prestige/gravitas hits, kinslaying penalties, dynastic succession triggers',
              ],
              [
                '[[cultures_languages|Culture & Faith]]',
                'Starting dictionaries, doctrines, corruption, printing press, events',
                'Procedural naming, tech affinity tags, heresies & schisms, ecclesiastical capital law, unrest agitation',
              ],
              [
                '[[technology|Technology & Diffusion]]',
                'Prerequisites, sustained commodity supply, universities, trade routes, conquests',
                '23 innovations boosting yields, mining, finance, siege breach/defense, quarantines, and spatial diffusion speed',
              ],
              [
                '[[dynasties_heraldry|Dynasties & Traits]]',
                'Marriages, births (38/55 house caps), genetics, education, stress breaks',
                'Heir succession, trait hooks (fertility, health, economy, populism), AI weights, disposition multipliers',
              ],
              [
                '[[chronicles_ledger|Canonical Ledger & Compendium]]',
                'All emitted war, treaty, death, succession, trial, crisis, and saga records',
                'Historical Annals, contiguous Epoch Matrix, Grand Ledger, Battle Plates, and Compendium PDF/Obsidian exports',
              ],
            ],
          },
        ],
      },
      {
        id: 'major-loops',
        heading: 'Key Feedback Loops to Watch',
        blocks: [
          {
            type: 'bullets',
            items: [
              'The Famine–Riot–Collapse Spiral: Blizzard/Heatwave → lower harvest (0.65×–0.75×) → Grain price crosses famine threshold → Bread Riots (24 mo cooldown) & falling taxes → borrowing from banks → insolvency or Crown Bankruptcy (halved army morale).',
              'The Siege–Tech Arms Race: Blast Furnaces + Trebuchets → Hooped Bronze Bombards (+45% breach, -30% keep bonus) → triggers necessity unlock of Star-Fort Trace Italienne (-35% breach, +40% wall resilience) in nearby realms.',
              'The Print–Schism Loop: Guild Universities + Blast Furnaces → Moveable-Type Printing Press → doubles spatial tech diffusion, **but** fuels heresy and Liberty League agitation unless checked by Crown policy.',
              'The Knowledge–Treasury Flywheel: Double-Entry Ledgers + Letters of Credit → higher chancery tax efficiency and lower loan spreads → funds Court Scholar stipends → faster Lifestyle Mastery unlocks → stronger realms.',
              'The Conquest–Leak Loop: Winning sieges transfers territory and can leak guild secrets to the conqueror, while sacking scholarly hubs risks brain drain that stalls local innovation.',
              'The Dynasty–Stability Loop: Traits adjust disposition multipliers (Ambition, Loyalty, Paranoia, Contentment) and stat modifiers, directly shifting council consensus, faction rebellion risk, and succession handoffs.',
            ],
          },
        ],
      },
    ],
    relatedIds: ['modifiers_traits', 'modifiers_lifestyle', 'modifiers_technology', 'modifiers_economy_war', 'modifiers_crimes'],
  },
  {
    id: 'modifiers_traits',
    category: 'systems_modifiers',
    title: 'Exhaustive Trait Modifiers',
    subtitle: 'Every live V17 trait, stat delta, system hook, disposition multiplier, and AI weight',
    summary:
      'Complete reference pulled directly from the live character trait registry. Every trait can alter the five primary stats, eight simulation hooks, four psychological disposition multipliers, and four AI strategy weights.',
    keywords: ['traits', 'modifiers', 'stats', 'hooks', 'disposition', 'ai weights', 'genetic', 'congenital', 'personality', 'opposites'],
    filterableTables: true,
    infoboxTitle: 'Trait Engine Reference',
    infobox: [
      { label: 'Registry', value: 'Live V17 Trait DB' },
      { label: 'Total Traits', value: `${getLiveCatalogCounts().traits} registered` },
      { label: 'System Hooks', value: '8 multiplier hooks' },
      { label: 'Dispositions', value: 'Amb · Loy · Par · Con' },
    ],
    sections: [
      {
        id: 'hook-glossary',
        heading: 'How Trait Multipliers Stack & Apply',
        blocks: [
          {
            type: 'table',
            headers: ['Hook / Field', 'Default', 'What It Directly Affects'],
            rows: [
              ['Stats (MAR / DIP / STE / INT / LEA)', '0', 'Added to character base stats, affecting battles, diplomacy, chancery/economy, plots, and scholarship.'],
              ['FERTILITY', '×1.0', 'Multiplies annual conception probability during marriage/childbirth simulation.'],
              ['HEALTH / MORTALITY_RISK', '×1.0', 'Mortality/illness hazard multiplier (lower = healthier & longer-lived, higher = deadlier; e.g. Whole of Body ×0.65, Bubonic Plague ×2.0).'],
              ['STRESS_RESIST', '×1.0', 'Reduces or amplifies stress accumulation toward stress breaks.'],
              ['ECONOMY', '×1.0', 'Scales personal/realm stewardship and economic efficiency bonuses.'],
              ['POPULISM', '×1.0', 'Modifies popular opinion, unrest dampening, and peasant/commoner appeal.'],
              ['SECRET_GEN', '×1.0', 'Scales rate at which character accumulates hidden secrets & scandals.'],
              ['ORBIT_DECAY', '×1.0', 'Adjusts how quickly courtly attention, romance, or proximity fades over time.'],
              ['Dispositions (Amb / Loy / Par / Con)', '×1.0', 'Multiplies core Ambition, Loyalty, Paranoia, and Contentment AI drives affecting factions and plots.'],
            ],
          },
        ],
      },
    ],
    dynamicSections: () => [
      {
        id: 'all-traits',
        heading: `Complete Trait Modifier Table (${getLiveCatalogCounts().traits} Traits)`,
        blocks: [
          {
            type: 'table',
            headers: ['Trait', 'Category · Rarity', 'Stat Deltas', 'System Hooks', 'Dispositions', 'AI Weights', 'Opposites'],
            rows: buildTraitModifierRows(),
          },
        ],
      },
    ],
    relatedIds: ['system_interconnections', 'court_and_council', 'dynasties_heraldry', 'modifiers_lifestyle'],
  },
  {
    id: 'modifiers_lifestyle',
    category: 'systems_modifiers',
    title: 'Lifestyle Mastery Modifiers',
    subtitle: 'All 40 ruler masteries across 5 domains with XP costs, cooldowns, and effects',
    summary:
      'Complete live catalog of every lifestyle mastery available to monarchs and rulers, detailing tier XP costs, unlock cooldowns, stat bonuses, branch prerequisites, and exact realm-level effects.',
    keywords: ['lifestyle', 'mastery', 'perks', 'modifiers', 'xp', 'cooldown', 'martial', 'stewardship', 'intrigue', 'diplomacy', 'learning'],
    filterableTables: true,
    infoboxTitle: 'Mastery Catalog',
    infobox: [
      { label: 'Total Masteries', value: `${getLiveCatalogCounts().masteries} (8 per domain)` },
      { label: 'XP Curve', value: 'T1: 100 · T2: 220 · T3: 380 · T4: 600' },
      { label: 'Cooldowns', value: 'T1: 0y · T2: 2y · T3: 3y · T4: 5y' },
      { label: 'Focus Switch CD', value: '3 years' },
    ],
    sections: [],
    dynamicSections: () => [
      {
        id: 'all-masteries',
        heading: `Complete Lifestyle Mastery Table (${getLiveCatalogCounts().masteries} Masteries)`,
        blocks: [
          {
            type: 'table',
            headers: ['Mastery', 'Domain · Tier', 'Cost · Cooldown', 'Stat Deltas', 'Prerequisites', 'Effect'],
            rows: buildMasteryModifierRows(),
          },
        ],
      },
    ],
    relatedIds: ['lifestyle_trees', 'system_interconnections', 'modifiers_traits', 'modifiers_technology'],
  },
  {
    id: 'modifiers_technology',
    category: 'systems_modifiers',
    title: 'Technology & Diffusion Modifiers',
    subtitle: 'All 23 innovations, prerequisites, commodity gates, upkeep, and effects',
    summary:
      'Every innovation pulled live from the technology engine—showing tier, branch, prerequisite technologies, minimum physical commodity supply requirements, quarterly consumption upkeep, and exact gameplay modifiers.',
    keywords: ['technology', 'tech', 'modifiers', 'diffusion', 'prerequisites', 'goods', 'upkeep', 'bombard', 'star fort', 'printing press'],
    filterableTables: true,
    infoboxTitle: 'Technology Catalog',
    infobox: [
      { label: 'Total Techs', value: `${getLiveCatalogCounts().techs} innovations` },
      { label: 'Branches', value: '5 categories (Tiers 1–4)' },
      { label: 'Gate Model', value: 'Prereqs + Physical Goods Supply' },
      { label: 'Necessity Trigger', value: 'Star-Fort vs. Bombards' },
    ],
    sections: [],
    dynamicSections: () => [
      {
        id: 'all-techs',
        heading: `Complete Technology Modifier Table (${getLiveCatalogCounts().techs} Innovations)`,
        blocks: [
          {
            type: 'table',
            headers: ['Technology', 'Branch · Tier', 'Prerequisites', 'Required Goods & Upkeep', 'Modifier / Effect'],
            rows: buildTechModifierRows(),
          },
        ],
      },
    ],
    relatedIds: ['technology', 'system_interconnections', 'modifiers_economy_war', 'modifiers_lifestyle'],
  },
  {
    id: 'modifiers_economy_war',
    category: 'systems_modifiers',
    title: 'Economy, Climate, Terrain & Naval Modifiers',
    subtitle: 'Tax policies, weather curves, travel costs, stability constants, commodities, and ships',
    summary:
      'Single consolidated sheet of every global macroeconomic multiplier, seasonal weather modifier, terrain marching factor, riot/bankruptcy constant, commodity price band, and naval vessel specification.',
    keywords: ['tax', 'weather', 'terrain', 'bankruptcy', 'riot', 'cooldown', 'house cap', 'commodity', 'price', 'elasticity', 'spoilage', 'ships', 'naval', 'modifiers'],
    filterableTables: true,
    infoboxTitle: 'World Constants',
    infobox: [
      { label: 'Commodities', value: `${getLiveCatalogCounts().commodities} goods` },
      { label: 'Ship Classes', value: `${getLiveCatalogCounts().ships} classes` },
      { label: 'Workshop Floor', value: '5% emergency min' },
      { label: 'Foraging Dev Cap', value: '55% max (no home cap)' },
    ],
    sections: [
      {
        id: 'tax-policy',
        heading: 'Tax Policy Multipliers',
        blocks: [
          {
            type: 'table',
            headers: ['Tax Policy', 'Tax Revenue Mult', 'Unrest Delta', 'Vassal Opinion Delta'],
            rows: [
              ['Low', '0.72×', '-1.6', '+0.8'],
              ['Normal', '1.00×', '0.0', '0.0'],
              ['High', '1.24×', '+2.2', '-1.4'],
              ['Extortionate', '1.45×', '+6.0', '-3.8'],
            ],
          },
        ],
      },
      {
        id: 'weather-terrain',
        heading: 'Weather Economy & Terrain Travel Modifiers',
        blocks: [
          {
            type: 'table',
            headers: ['Weather Event', 'Harvest Mult', 'Livestock Mult', 'Trade Flow Mult'],
            rows: [
              ['Sea Pack Ice', '0.72×', '0.78×', '0.65×'],
              ['Alpine Whiteout', '0.65×', '0.72×', '0.58×'],
              ['Heavy Blizzard', '0.75×', '0.80×', '0.68×'],
              ['Scorching Heatwave', '0.68×', '0.74×', '0.86×'],
              ['Spring Thaw & Deluge', '1.08×', '1.02×', '1.12×'],
              ['Autumn Gale & Tempest', '0.92×', '0.95×', '0.82×'],
              ['Fair Season / Clear', '1.12×', '1.08×', '1.14×'],
            ],
          },
          {
            type: 'table',
            headers: ['Terrain Type', 'Army Travel Cost Mult', 'Operational Impact'],
            rows: [
              ['Plains', '1.0×', 'Baseline marching velocity'],
              ['Coastal', '1.1×', 'Slight march friction along inlets & dunes'],
              ['Forest', '1.3×', 'Slowed column & wagon movement'],
              ['Mountains', '1.8×', 'Heavy pass traversal penalty & winter hazard'],
            ],
          },
        ],
      },
      {
        id: 'stability-constants',
        heading: 'Core Stability, Crisis & Demographic Constants',
        blocks: [
          {
            type: 'table',
            headers: ['Rule / Constant', 'Value', 'What It Affects'],
            rows: [
              ['Bread Riot Cooldown', '24 months', 'Prevents repeat bread riots in the same burg'],
              ['Tax Protest Cooldown', '18 months', 'Prevents back-to-back tax protests in the same burg'],
              ['Campaign Supply Strain Alert', '7 months', 'Triggers optional Ruler auto-pause alert'],
              ['Foraging Devastation Cap', '55% max (+2 hit)', 'Excludes army home capital; logs quarterly/initial'],
              ['Active Workshop Capacity Floor', '5% minimum', 'Prevents permanent 0% workshop collapse on brief shortages'],
              ['Noble House Carrying Cap', '38 living', 'Enforced on both maternal & paternal houses at birth, fertility, and NPC spouse spawns'],
              ['Royal House Carrying Cap', '55 living', 'Enforced on both maternal & paternal houses at birth, fertility, and NPC spouse spawns'],
              ['Crown Bankruptcy Effect', 'Multi-year default', 'Credit suspended, army morale ceiling halved, discipline hit'],
              ['Ruler Stress Thresholds', '≥35 warn · ≥60 severe', 'Flags strain in Sovereign Ribbon & risks stress breaks'],
              ['Canonical Ledger Save Policy', 'Uncapped Macro + 2,000 Micro', 'Wars, treaties, epochs, coronations, schisms, and monuments are never dropped; only routine micro entries compact to 2,000'],
            ],
          },
        ],
      },
    ],
    dynamicSections: () => [
      {
        id: 'all-commodities',
        heading: `Complete Commodity Price & Market Table (${getLiveCatalogCounts().commodities} Goods)`,
        blocks: [
          {
            type: 'table',
            headers: ['Commodity', 'Category', 'Base Price', 'Floor–Ceiling', 'Elasticity', 'Spoilage', 'Weight'],
            rows: buildCommodityModifierRows(),
          },
        ],
      },
      {
        id: 'all-ships',
        heading: `Naval Vessel Class Modifiers (${getLiveCatalogCounts().ships} Classes)`,
        blocks: [
          {
            type: 'table',
            headers: ['Vessel', 'Power', 'Gold Cost', 'Upkeep', 'Build Time', 'Crew', 'Materials'],
            rows: buildShipModifierRows(),
          },
        ],
      },
    ],
    relatedIds: ['system_interconnections', 'fiscal_budget', 'commodities_markets', 'naval_warfare'],
  },
  {
    id: 'modifiers_crimes',
    category: 'systems_modifiers',
    title: 'Crime, Gravity & Court Jurisdictions',
    subtitle: 'Exhaustive crime catalog across all 6 social-tier sections with capital law flags',
    summary:
      'Every offense registered in the justice engine—including section, eligible social tiers, presiding court jurisdiction, gravity score (1–10), and every conditional capital-punishment trigger.',
    keywords: ['crime', 'justice', 'trial', 'modifiers', 'gravity', 'capital', 'kinslaying', 'court', 'tiers', 'ecclesiastical', 'military'],
    filterableTables: true,
    infoboxTitle: 'Crime Catalog',
    infobox: [
      { label: 'Total Crimes', value: `${getLiveCatalogCounts().crimes} registered` },
      { label: 'Sections', value: '6 social-tier groups' },
      { label: 'Gravity Range', value: '1 (minor) to 10 (capital)' },
      { label: 'Courts', value: 'Royal · Military · Civic · Ecclesiastical' },
    ],
    sections: [],
    dynamicSections: () => [
      {
        id: 'all-crimes',
        heading: `Complete Crime & Jurisdiction Table (${getLiveCatalogCounts().crimes} Offenses)`,
        blocks: [
          {
            type: 'table',
            headers: ['Crime', 'Section', 'Court', 'Gravity', 'Eligible Tiers', 'Capital Law Rule'],
            rows: buildCrimeModifierRows(),
          },
        ],
      },
    ],
    relatedIds: ['justice_crime', 'system_interconnections', 'court_and_council', 'religions_schisms'],
  },

  // =========================================================================
  // GEOGRAPHY & ATLAS
  // =========================================================================
  {
    id: 'world_generation',
    category: 'geography',
    title: 'World Generation & Seeds',
    subtitle: 'Deterministic DualMesh continents, climates, and pre-history',
    summary:
      'Worlds are deterministically generated from a string seed, landmass template, climate preset, and configurable realm, duchy, county, and culture counts.',
    keywords: ['seed', 'generation', 'templates', 'continents', 'climate', 'voronoi', 'dualmesh', 'new world'],
    infobox: [
      { label: 'Land Templates', value: '12 presets' },
      { label: 'Climate Presets', value: '8 presets' },
      { label: 'Hydrology', value: 'DAG river & basin carving' },
      { label: 'Shareable', value: 'Seed string & URL parameter' },
    ],
    sections: [
      {
        id: 'land-templates',
        heading: 'Landmass Templates',
        blocks: [
          {
            type: 'paragraph',
            text: 'The New World dialog supports 12 distinct structural templates built over a Voronoi dual-mesh heightfield and hydrological drainage graph:',
          },
          {
            type: 'bullets',
            items: [
              'Continents, Pangaea, Shattered Realm',
              'Archipelago, Atoll, High Island, Low Island, Volcano',
              'Mediterranean, Inland Sea, Peninsula, Isthmus',
            ],
          },
          {
            type: 'paragraph',
            text: 'Per-continent mode lets you customize individual landmass count, scale, relief bias, realm count, duchies per realm, and counties per realm before generating.',
          },
        ],
      },
      {
        id: 'climate-presets',
        heading: 'Climate Presets & Lore Themes',
        blocks: [
          {
            type: 'table',
            headers: ['Category', 'Available Options'],
            rows: [
              [
                'Climate Templates (8)',
                'Temperate Hearth, Whole World, Northern Hemisphere, Southern Hemisphere, Equatorial, Nordic Boreal, Arid Steppe, Glacial Age',
              ],
              [
                'Lore Themes (4)',
                'High Fantasy, Gritty Medieval, Renaissance, Ancient Imperial',
              ],
              [
                'Terrain Simulation',
                'Wind angle (deg), raininess, sea level, and minimum river flow threshold',
              ],
            ],
          },
          {
            type: 'callout',
            tone: 'info',
            title: 'Deterministic Seeds',
            text: 'Two worlds generated with the same seed and settings produce matching coastlines, rivers, biomes, cultures, and opening history. Seeds can be copied from the Main Menu or top-bar Menu.',
          },
        ],
      },
    ],
    relatedIds: ['map_styles_layers', 'weather_seasons', 'world_builder', 'saves_baselines'],
    action: { label: 'Open New World', kind: 'open_new_world' },
  },
  {
    id: 'map_styles_layers',
    category: 'geography',
    title: 'Map Styles & Layers',
    subtitle: 'Six cartographic themes and toggleable data overlays',
    summary:
      'Switch between six hand-crafted cartographic rendering styles and stack over twenty live overlays covering politics, feudal vassals, trade, weather, epidemics, relief, and devastation.',
    keywords: ['map', 'layers', 'atlas', 'parchment', 'vintage', 'ink', 'hand-drawn', 'relief', 'overlays', 'zoom'],
    infobox: [
      { label: 'Cartography Styles', value: '6 themes' },
      { label: 'Renderer', value: 'Clipped native-DPR HTML5 Canvas' },
      { label: 'Layer Categories', value: 'Political · Terrain · Economy · Crisis' },
      { label: 'Export Formats', value: 'PNG & SVG' },
    ],
    sections: [
      {
        id: 'styles',
        heading: 'Cartography Styles',
        blocks: [
          {
            type: 'table',
            headers: ['Style', 'Visual Character'],
            rows: [
              ['Atlas', 'Balanced colored political borders over tinted terrain and oceanic bathymetry.'],
              ['Parchment', 'Warm aged vellum chart surface suited for historical screenshots and roleplay.'],
              ['Vintage', 'Muted archival folio palette inspired by printed imperial atlases.'],
              ['Ink', 'Crisp engraved monochrome linework highlighting coastlines, rivers, and borders.'],
              ['Hand-Drawn', 'Illustrated cartographer ink strokes with organic coastal emphasis.'],
              ['Relief', 'Topographical elevation shading emphasizing mountain ranges, basins, and valleys.'],
            ],
          },
        ],
      },
      {
        id: 'layers',
        heading: 'Toggleable Map Layers',
        blocks: [
          {
            type: 'bullets',
            items: [
              'Political & Administrative: Political Realms, Feudal Vassals, Provinces, Settlements (burgs).',
              'Terrain & Climate: Heightmap, Biomes, Rainfall, Wind, Rivers, Water Names, Contours, Textures, and Relief icons (Mountains, Hills, Forests, Trees, Swamps).',
              'Economy & Logistics: Trade Routes, moving Caravans, Population Density.',
              'Living World & Crisis: Weather & Seasons, Epidemics, Armies & Banners, and War Devastation.',
            ],
          },
          {
            type: 'callout',
            tone: 'tip',
            title: 'Crisp Frame & Zoom',
            text: 'The map renderer strictly clips every layer inside the viewport frame bounds and renders at native device pixel ratio when zooming in or out.',
          },
        ],
      },
    ],
    relatedIds: ['world_generation', 'weather_seasons', 'settlements_cities', 'world_builder'],
    action: { label: 'Open Settings', kind: 'open_settings' },
  },
  {
    id: 'weather_seasons',
    category: 'geography',
    title: 'Weather, Seasons & Climate',
    subtitle: 'Seasonal cycles, anomalies, harvests, and campaign hazards',
    summary:
      'Every world advances through Spring, Summer, Autumn, and Winter continuously, driving harvest modifiers, trade velocity, pack ice, blizzards, droughts, and army attrition.',
    keywords: ['weather', 'seasons', 'winter', 'blizzard', 'drought', 'famine', 'pack ice', 'harvest', 'climate'],
    infobox: [
      { label: 'Seasons', value: 'Spring · Summer · Autumn · Winter' },
      { label: 'Season Drift', value: 'Synced to canonical world month (1–12)' },
      { label: 'Economic Links', value: 'Harvest · Livestock · Trade Flow' },
    ],
    sections: [
      {
        id: 'seasonal-effects',
        heading: 'Weather Anomalies & Modifiers',
        blocks: [
          {
            type: 'table',
            headers: ['Weather Event', 'Harvest Mod', 'Livestock Mod', 'Trade Flow Mod'],
            rows: [
              ['Sea Pack Ice', '0.72×', '0.78×', '0.65×'],
              ['Alpine Whiteout', '0.65×', '0.72×', '0.58×'],
              ['Heavy Blizzard', '0.75×', '0.80×', '0.68×'],
              ['Scorching Heatwave', '0.68×', '0.74×', '0.86×'],
              ['Spring Thaw & Deluge', '1.08×', '1.02×', '1.12×'],
              ['Autumn Gale & Tempest', '0.92×', '0.95×', '0.82×'],
              ['Fair Season / Clear', '1.12×', '1.08×', '1.14×'],
            ],
          },
          {
            type: 'paragraph',
            text: 'Seasonal shifts directly influence food security, grain prices, river shipping, and winter marching attrition for armies operating in exposed regions.',
          },
        ],
      },
    ],
    relatedIds: ['map_styles_layers', 'fiscal_budget', 'armies_sieges', 'world_generation'],
  },
  {
    id: 'settlements_cities',
    category: 'geography',
    title: 'Settlements & City Maps',
    subtitle: 'Carrying capacity, devastation, blueprints, and street-level city views',
    summary:
      'Every burg has a population, economic tier, fortification level, carrying capacity, workshops, and a procedurally rendered street-level city map with resident telemetry.',
    keywords: ['settlement', 'burg', 'city', 'town', 'port', 'capital', 'city map', 'devastation', 'carrying capacity'],
    infobox: [
      { label: 'Burg Roles', value: 'Capital · Market Town · Trade Port · Fishing Port · Fortress' },
      { label: 'City View', value: 'Procedural street & district map' },
      { label: 'Recovery Limits', value: 'Food, mines, biome habitability & devastation' },
    ],
    sections: [
      {
        id: 'city-features',
        heading: 'Settlement Mechanics',
        blocks: [
          {
            type: 'bullets',
            items: [
              'Carrying Capacity: Determined by local biome habitability, agricultural output, water/coastal access, and adopted technologies such as Heavy Moldboard Plow or Polder Drainage.',
              'Devastation: Raised by sieges, sacks, and heavy foraging. Capitals cannot be casually ravaged past foraging caps by their own armies; recovery progresses steadily during peace.',
              'City Map Modal: Inspect any settlement at street scale to view districts, harbors, walls, markets, and resident activity telemetry.',
              'Workshops & Extraction: Active urban workshops scale with raw material supply and maintain a minimum emergency operating capacity floor so supply dips slow output instead of permanently zeroing workshops.',
            ],
          },
        ],
      },
    ],
    relatedIds: ['mining_infrastructure', 'commodities_markets', 'armies_sieges', 'technology'],
  },

  // =========================================================================
  // REALM & GOVERNANCE
  // =========================================================================
  {
    id: 'feudal_hierarchy',
    category: 'governance',
    title: 'Feudal Hierarchy & Titles',
    subtitle: 'Realms, duchies, counties, baronies, vassals, and loyalty',
    summary:
      'Political authority flows through a structured feudal pyramid where monarchs rely on dukes, counts, and barons for taxes, levies, council votes, and internal stability.',
    keywords: ['feudal', 'realm', 'duchy', 'county', 'barony', 'vassal', 'liege', 'loyalty', 'demesne', 'laws'],
    infobox: [
      { label: 'Hierarchy', value: 'Realm → Duchy → County → Holding' },
      { label: 'Key Vassal Metric', value: 'Dynamic Loyalty & Gravitas' },
      { label: 'Reconciled On', value: 'Mode switch, succession, conquest' },
    ],
    sections: [
      {
        id: 'structure',
        heading: 'Tiers & Authority',
        blocks: [
          {
            type: 'bullets',
            items: [
              'Realms & Sovereigns: Top-level polities ruled by monarchs with sovereign titles determined by realm rank, culture, and gender.',
              'Duchies & Counties: Intermediate territorial titles mapped directly to DualMesh Voronoi cells and land-neighbor graphs (including exclave detection).',
              'Demesne & Holdings: Individual towns, castles, and ports yield annual tax and military levies based on development, workshops, and unrest.',
              'Dynamic Loyalty & Gravitas: Noble loyalty continuously gravitates toward a calculated target factoring personality traits, laws, taxation, titles, opinion, and ruler gravitas.',
            ],
          },
          {
            type: 'paragraph',
            text: 'Unlanded nobles who lose their holdings are demoted to claimants rather than holding phantom vassal seats, keeping feudal rosters clean and coherent after conquests.',
          },
        ],
      },
    ],
    relatedIds: ['court_and_council', 'factions_revolts', 'diplomacy_wars', 'dynasties_heraldry'],
  },
  {
    id: 'court_and_council',
    category: 'governance',
    title: 'Court, Council & Decisions',
    subtitle: 'Monarch dossiers, council consensus, schemes, and court events',
    summary:
      'The Court Dossier surfaces your sovereign’s stats, traits, stress, prestige, secrets, council consensus, active plots, and interactive court decisions.',
    keywords: ['court', 'council', 'advisor', 'decisions', 'events', 'schemes', 'plots', 'secrets', 'stress', 'prestige'],
    infobox: [
      { label: 'Primary Stats', value: 'Martial · Stewardship · Intrigue · Diplomacy · Learning · Prowess' },
      { label: 'Secondary Metrics', value: 'Prestige · Stress (0–100) · Gravitas' },
      { label: 'Counsel System', value: 'Council Consensus Panel & Advisor' },
    ],
    sections: [
      {
        id: 'court-systems',
        heading: 'Living Court Systems',
        blocks: [
          {
            type: 'bullets',
            items: [
              'Interactive Decisions: World and court events present branching choices (or let your council deliberate autonomously) with real fiscal, opinion, trait, or diplomatic consequences.',
              'Council Politics & Scholars: Councilors influence policy consensus, realm law approval, and annual scholar stipends that fuel discovery and [[lifestyle_trees|mastery progress]].',
              'Organic Secrets & Plots: Characters accumulate real secrets, leverage, rivalries, and active schemes that can be uncovered or escalated over time.',
              'Mental Load & Stress: High stress (≥35 warning, ≥60 severe) strains decision quality and monarch health, echoing CK3-style ruler pressure.',
            ],
          },
        ],
      },
    ],
    relatedIds: ['lifestyle_trees', 'feudal_hierarchy', 'justice_crime', 'dynasties_heraldry'],
  },
  {
    id: 'dynasties_heraldry',
    category: 'governance',
    title: 'Dynasties, Houses & Heraldry',
    subtitle: 'Lineages, births, house caps, cadet continuity, and coat-of-arms design',
    summary:
      'Every noble and royal line is tracked through living family trees with marriages, inheritance, organic house prestige, carrying-capacity birth checks, and customizable SVG heraldry.',
    keywords: ['dynasty', 'house', 'lineage', 'family tree', 'heraldry', 'coat of arms', 'birth', 'marriage', 'succession'],
    infobox: [
      { label: 'Noble House Cap', value: '38 living members' },
      { label: 'Royal House Cap', value: '55 living members' },
      { label: 'Heraldry Studio', value: 'Available in World Builder mode' },
      { label: 'Succession', value: 'Automatic heir handoff for Ruler' },
    ],
    sections: [
      {
        id: 'dynastic-rules',
        heading: 'Demographic & House Continuity',
        blocks: [
          {
            type: 'paragraph',
            text: 'House populations remain realistic over long multi-century campaigns because carrying-capacity caps (38 for noble houses, 55 for royal houses) are enforced across fertility checks, both maternal and paternal lineages at birth, and NPC spouse fallback spawns (overflow routes to fresh minor houses).',
          },
          {
            type: 'bullets',
            items: [
              'House Dynasty Modal: Inspect full generational trees, living counts, prominent titles, heraldic shields, and historical deeds.',
              'Succession Handoff: When a player-ruled monarch dies, a succession dialog introduces your new reigning heir with their title and age, keeping play unbroken.',
              'Heraldry Studio: In World Builder mode, customize coats of arms for realms, counties, settlements, and noble houses with procedural charges, tinctures, and clean vector shields.',
            ],
          },
        ],
      },
    ],
    relatedIds: ['feudal_hierarchy', 'court_and_council', 'lifestyle_trees', 'world_builder'],
  },
  {
    id: 'lifestyle_trees',
    category: 'governance',
    title: 'Lifestyle & Mastery Trees',
    subtitle: 'Five ruler domains, 4-tier masteries, XP costs, and deed gates',
    summary:
      'Rulers earn monthly lifestyle XP from their chosen focus, stats, and court scholars to unlock 40 masteries across five domains—culminating in powerful Tier 4 capstones.',
    keywords: ['lifestyle', 'perks', 'mastery', 'xp', 'martial', 'stewardship', 'intrigue', 'diplomacy', 'learning', 'focus'],
    infobox: [
      { label: 'Domains', value: '5 (Martial · Stewardship · Intrigue · Diplomacy · Learning)' },
      { label: 'Masteries', value: '40 total (8 per domain)' },
      { label: 'XP Costs', value: 'T1: 100 · T2: 220 · T3: 380 · T4: 600' },
      { label: 'Focus Switch Cooldown', value: '3 years' },
    ],
    sections: [
      {
        id: 'tiers-cooldowns',
        heading: 'Progression Tiers & Cooldowns',
        blocks: [
          {
            type: 'table',
            headers: ['Tier', 'XP Cost', 'Cooldown After Prior Unlock'],
            rows: [
              ['Tier 1', '100 XP', '0 years (immediate)'],
              ['Tier 2', '220 XP', '2 years'],
              ['Tier 3', '380 XP', '3 years'],
              ['Tier 4 (Capstone)', '600 XP', '5 years (may require either branch prerequisite)'],
            ],
          },
        ],
      },
      {
        id: 'domains-list',
        heading: 'The Five Mastery Domains',
        blocks: [
          {
            type: 'table',
            headers: ['Domain', 'Tier 1 Entry', 'Notable High-Tier Masteries'],
            rows: [
              ['Martial', 'Field Drillmaster', 'Master of Logistics, Siege Sapper Captain, Iron Bastion Marshal, Sovereign Warlord, Master of Ordnance, Warden of the Marches, Grand Strategist of the Realm'],
              ['Stewardship', 'Cadastral Auditor', 'Royal Mint Director, Guild Factor, Granary & Polder Warden, High Exchequer Architect, Bullion Assayer General, Royal Estate Surveyor, Architect of the Golden Ledger'],
              ['Intrigue', 'Cipher Clerk', 'Turncoat Paymaster, Iron Gaoler, Patron of the Whisper-Knife, Shadow Chancellor, Lord Inquisitor of Seals, Nightwatch Spymaster, Sovereign of Whispers'],
              ['Diplomacy', 'Herald of Concord', 'Maritime Treaty Envoy, Keeper of Royal Wards, Dual-Crown Chancellor, Imperial Lawgiver, Consul of Free Leagues, Arbiter of Vassal Oaths, Sovereign of Perpetual Peace'],
              ['Learning', 'Scriptorium Abbot', 'Cathedral Canonist, Physic Almoner, Archival Polymath, Royal Academy Patron, Supreme Canon Jurist, Grand Chirurgeon Warden, Enlightened Polymath'],
            ],
          },
        ],
      },
    ],
    relatedIds: ['court_and_council', 'technology', 'dynasties_heraldry'],
  },

  // =========================================================================
  // ECONOMY & TRADE
  // =========================================================================
  {
    id: 'fiscal_budget',
    category: 'economy',
    title: 'Fiscal Plumbing & Royal Budget',
    subtitle: 'Double-entry realm accounting, liquid coin pools, and taxation',
    summary:
      'Every realm balances a reconciled treasury ledger tying together Crown coin, town treasuries, non-liquid assets, loans, chancery efficiency, tax policy, and annual budget statements.',
    keywords: ['economy', 'treasury', 'gold', 'budget', 'tax', 'ledger', 'drift', 'fiscal', 'gdp', 'accounting'],
    infobox: [
      { label: 'Accounting Model', value: 'Journalized double-entry realm sheets' },
      { label: 'Key Aggregates', value: 'Crown · Town · Non-Liquid · Debt' },
      { label: 'Key Panel', value: 'Royal Budget & Financial Statements' },
    ],
    sections: [
      {
        id: 'closed-loop',
        heading: 'Reconciled Coin Conservation',
        blocks: [
          {
            type: 'paragraph',
            text: 'Atlas Imperialis tracks every coin across Crown treasuries, municipal town purses, bank vaults, merchant caravans, and non-liquid infrastructure so wealth totals stay reconciled across balance sheets, economy panels, and compendium trajectory ledgers.',
          },
          {
            type: 'bullets',
            items: [
              'Chancery Efficiency: Governs how much tax revenue reaches the Crown versus administrative loss and embezzlement. Improved by [[technology|Double-Entry Chancery Ledgers]] and Stewardship masteries.',
              'Tax Policy: Higher rates increase short-term income at the cost of unrest and vassal opinion; lower rates soothe discontent and aid recovery.',
              'Personal Gold Contribution: Sovereigns may inject personal vault wealth directly into the Crown fisc to avert deficits or finance campaigns.',
              'Royal Budget Actions: Disburse stipends, repay debt, adjust crown spending, or inspect line-by-line revenue and expense journals.',
            ],
          },
        ],
      },
    ],
    relatedIds: ['commodities_markets', 'banking_credit', 'mining_infrastructure', 'factions_revolts'],
  },
  {
    id: 'commodities_markets',
    category: 'economy',
    title: 'Commodities, Markets & Guilds',
    subtitle: 'Supply, demand, dynamic prices, caravans, and estates trade',
    summary:
      'Settlements maintain local structural markets where agricultural harvests, raw ores, timber, and artisan goods respond dynamically to regional supply, demand, weather, and trade caravans.',
    keywords: ['commodities', 'trade', 'goods', 'market', 'prices', 'caravans', 'guilds', 'grain', 'iron', 'famine'],
    infobox: [
      { label: 'Price Driver', value: 'Structural Supply vs. Demand' },
      { label: 'Transport', value: 'Overland Merchant Roads & Sea Lanes' },
      { label: 'Food Crisis Trigger', value: 'Famine grain price threshold' },
    ],
    sections: [
      {
        id: 'trade-loop',
        heading: 'How Markets & Caravans Operate',
        blocks: [
          {
            type: 'bullets',
            items: [
              'Local Extraction & Workshops: Burgs produce primary goods (Grain, Livestock, Timber, Wool, Iron, Coal, Stone, Herbs, Tar & Pitch, Silver, and more) and refine higher-tier products (Steel Arms & Armor, Paper & Codices, Parchment & Vellum, Fine Woolen Cloth, Bronze & Brassware, Bricks & Mortar).',
              'Dynamic Pricing: Each burg’s market calculates commodity prices from structural supply, demand, barter friction, and trade route throughput.',
              'Trade Hubs & Caravans: Merchant caravans move physically along roads and sea lanes, transferring surplus goods and profits between connected hubs.',
              'Food Security: When Grain prices spike above the famine threshold during blizzards, droughts, or blockades, settlements experience food insecurity and heightened riot risk.',
            ],
          },
        ],
      },
    ],
    relatedIds: ['fiscal_budget', 'mining_infrastructure', 'weather_seasons', 'technology'],
  },
  {
    id: 'banking_credit',
    category: 'economy',
    title: 'Banking, Credit & Bankruptcy',
    subtitle: 'Regional banking houses, liquidity ratios, loans, and sovereign defaults',
    summary:
      'Major merchant banks and domestic creditors extend loans to realms, calculating liquidity ratios and loan spreads—with real insolvency freezes and crown bankruptcy penalties when debts default.',
    keywords: ['bank', 'loan', 'debt', 'credit', 'interest', 'insolvency', 'bankruptcy', 'liquidity', 'bourse'],
    infobox: [
      { label: 'Credit Sources', value: 'World Banks & Domestic Crown Loans' },
      { label: 'Risk Metric', value: 'Bank Liquidity Ratio' },
      { label: 'Failure States', value: 'Bank Insolvency Freeze · Crown Bankruptcy' },
    ],
    sections: [
      {
        id: 'credit-rules',
        heading: 'Lending & Default Mechanics',
        blocks: [
          {
            type: 'bullets',
            items: [
              'Bank Liquidity: Calculated from cash reserves versus active loan exposure. Over-extended banks can become insolvent and freeze operations until recapitalized.',
              'Sovereign Loans: Realms may take bank loans or domestic loans during wartime or famine. Active loans reconcile directly against realm debt totals and bank records.',
              'Tech & Interest Spreads: Adopting [[technology|Letters of Credit & Exchange]] reduces sovereign loan spreads by 20%, while Chartered Joint-Stock Guilds expands lending capital.',
              'Crown Bankruptcy: Defaulting on domestic obligations triggers a multi-year bankruptcy alert—suspending credit, halving army morale ceilings, and penalizing combat discipline until the declared recovery year.',
            ],
          },
        ],
      },
    ],
    relatedIds: ['fiscal_budget', 'commodities_markets', 'armies_sieges'],
  },
  {
    id: 'mining_infrastructure',
    category: 'economy',
    title: 'Mining, Extraction & Infrastructure',
    subtitle: 'Geographic ore seams, biome habitability, and industrial scaling',
    summary:
      'Settlement mines derive directly from underlying terrain elevation, geology, and climate habitability, feeding metallurgy and advanced construction across the world.',
    keywords: ['mining', 'ore', 'iron', 'coal', 'silver', 'stone', 'extraction', 'workshops', 'infrastructure'],
    infobox: [
      { label: 'Extraction Driver', value: 'Elevation, biome & coastal flags' },
      { label: 'Key Hazard', value: 'Mine collapse (mitigated by Timber Shoring)' },
      { label: 'Minimum Workshop Floor', value: '5% active capacity floor' },
    ],
    sections: [
      {
        id: 'mining-overview',
        heading: 'Seams & Industrial Inputs',
        blocks: [
          {
            type: 'paragraph',
            text: 'Geographic mines attach deterministically to burgs situated in suitable mountain, hill, or coastal terrain. Output scales annually with labor, realm capital, and mining innovations such as Deep-Shaft Timber Shoring (-50% collapse hazard, +18% seam output) and High-Draft Blast Furnaces.',
          },
          {
            type: 'paragraph',
            text: 'Active urban workshops require sustained commodity supply to operate at full throughput, and retain a 5% emergency baseline floor so supply shocks throttle output smoothly rather than permanently shutting down guild capacity.',
          },
        ],
      },
    ],
    relatedIds: ['commodities_markets', 'settlements_cities', 'technology', 'fiscal_budget'],
  },

  // =========================================================================
  // WARFARE & DIPLOMACY
  // =========================================================================
  {
    id: 'diplomacy_wars',
    category: 'warfare',
    title: 'Diplomacy, Wars & Personal Unions',
    subtitle: 'Logical war reach, power balance, alliances, and union crowns',
    summary:
      'Kingdoms evaluate diplomatic reach, power balance, allies, claims, and peace grace periods before declaring war, and may forge enduring personal unions through dynasty ties.',
    keywords: ['diplomacy', 'war', 'peace', 'alliance', 'claims', 'personal union', 'cb', 'treaty', 'reach'],
    infobox: [
      { label: 'Claim Logic', value: 'Proximity & logical reach filtering' },
      { label: 'Dynastic State', value: 'Monthly Personal Union tracking' },
      { label: 'War Tracking', value: 'Canonical ledger + War Room modal' },
    ],
    sections: [
      {
        id: 'war-decisions',
        heading: 'How AI & Players Conduct War',
        blocks: [
          {
            type: 'bullets',
            items: [
              'Initial Peace Grace: Newly generated worlds honor a brief opening grace period before major AI invasions erupt.',
              'Logical War Reach & Power Balance: AI realms verify geographic reach and evaluate combined allied military strength before launching offensive wars.',
              'Seceded Realms & Ambitions: Breakaway states retain political ambitions and diplomatic grievances after independence.',
              'Personal Unions: Shared monarchies update monthly, tracking union cohesion, succession alignment, and chancellor bonuses such as the Dual-Crown Chancellor mastery.',
              'War Records: Both active and concluded wars—along with casualties, participants, and outcomes—feed directly into the [[chronicles_ledger|Canonical Ledger]] and [[compendium_sagas|Compendium]].',
            ],
          },
        ],
      },
    ],
    relatedIds: ['armies_sieges', 'naval_warfare', 'factions_revolts', 'feudal_hierarchy'],
  },
  {
    id: 'armies_sieges',
    category: 'warfare',
    title: 'Armies, Tactics & Sieges',
    subtitle: 'Pathfinding campaigns, terrain modifiers, battles, and wall breaches',
    summary:
      'Command marching armies across real terrain using pathfinding, recruit specialized units, fight tactical multi-phase battles, and prosecute fortress sieges with artillery and fortifications.',
    keywords: ['army', 'battle', 'siege', 'tactics', 'attrition', 'foraging', 'supply', 'morale', 'levy', 'recruitment'],
    infobox: [
      { label: 'Command Interface', value: 'Click army → order march on map' },
      { label: 'Supply Strain Alert', value: 'Triggers after 7 campaign months' },
      { label: 'Siege Tech', value: 'Trebuchets → Bombards → Star Forts' },
    ],
    sections: [
      {
        id: 'land-war',
        heading: 'Campaigns, Battles & Sieges',
        blocks: [
          {
            type: 'bullets',
            items: [
              'Terrain & Pathfinding: Armies navigate land neighbor graphs and terrain costs, taking seasonal attrition during winter or alpine marches.',
              'Foraging Limits: Forced foraging impacts local devastation gently (capped at 55% from foraging alone) and never pillages an army’s own home capital.',
              'Multi-Phase Battles: Engagements simulate tactical maneuvers, shock phases, heroic deeds, retreat hazards, and battle diagram plates inside the Compendium.',
              'Fortress Siege Race: Counterweight Trebuchets (+28% breach) and Hooped Bronze Bombards (+45% breach, -30% keep fort bonus) accelerate captures, while Star-Fort Trace Italienne counters bombards (-35% breach velocity, +40% wall resilience).',
              'Unit Recruitment: Raise levies and men-at-arms from the Unit Recruitment panel using crown coin and available regional steel and horses.',
            ],
          },
        ],
      },
    ],
    relatedIds: ['naval_warfare', 'diplomacy_wars', 'weather_seasons', 'technology'],
  },
  {
    id: 'naval_warfare',
    category: 'warfare',
    title: 'Naval Warfare & Fleets',
    subtitle: 'Shipyards, four warship classes, material costs, and fleet power',
    summary:
      'Coastal Trade and Fishing Ports construct and maintain fleets across four distinct vessel classes using Timber, Tar & Pitch, Rope & Cordage, and Iron.',
    keywords: ['navy', 'fleet', 'ship', 'galley', 'cog', 'carrack', 'fireship', 'port', 'shipyard', 'maritime'],
    infobox: [
      { label: 'Ship Classes', value: '4 classes' },
      { label: 'Required Ports', value: 'Coastal Trade / Fishing Ports' },
      { label: 'Core Materials', value: 'Timber · Tar & Pitch · Rope · Iron' },
    ],
    sections: [
      {
        id: 'ship-classes',
        heading: 'Warship Class Specifications',
        blocks: [
          {
            type: 'table',
            headers: ['Vessel', 'Power', 'Gold Cost', 'Monthly Upkeep', 'Build Time', 'Crew', 'Materials'],
            rows: [
              ['War Galley', '22', '38g', '1.4g', '4 mo', '65', '12 Timber, 4 Tar, 4 Rope'],
              ['Armed Cog', '15', '30g', '1.0g', '5 mo', '45', '14 Timber, 3 Tar, 3 Rope'],
              ['Royal Carrack', '45', '85g', '3.2g', '10 mo', '140', '26 Timber, 10 Tar, 8 Rope, 8 Iron'],
              ['Fire-Ship', '16', '28g', '0.9g', '3 mo', '18', '8 Timber, 10 Tar, 3 Rope (Expendable · ≤20% fleet cap)'],
            ],
          },
        ],
      },
    ],
    relatedIds: ['armies_sieges', 'commodities_markets', 'diplomacy_wars'],
  },
  {
    id: 'factions_revolts',
    category: 'warfare',
    title: 'Factions, Revolts & Unrest',
    subtitle: 'Charter leagues, popular uprisings, bread riots, and cooldowns',
    summary:
      'Disgruntled nobles organize political factions and ultimatums, while hungry or over-taxed populations erupt into bread riots and tax protests governed by fair cooldown timers.',
    keywords: ['faction', 'revolt', 'rebellion', 'riot', 'bread riot', 'tax protest', 'unrest', 'ultimatum', 'charter'],
    infobox: [
      { label: 'Bread Riot Cooldown', value: '24 months' },
      { label: 'Tax Protest Cooldown', value: '18 months' },
      { label: 'Leadership Rule', value: 'Reigning monarchs excluded from own-realm factions' },
    ],
    sections: [
      {
        id: 'internal-threats',
        heading: 'Internal Stability Mechanics',
        blocks: [
          {
            type: 'bullets',
            items: [
              'Noble Factions: Vassals dissatisfied with laws, taxes, or liege gravitas form leagues that can press ultimatums. A reigning monarch can never lead or belong to an opposition faction inside their own realm.',
              'Bread Riots & Tax Protests: Triggered by severe grain prices, famine conditions, or heavy taxes. Cooldowns (24 months for bread riots, 18 months for tax protests) prevent back-to-back riot loops in the same town.',
              'Print & Dissent: Late-game [[technology|Moveable-Type Printing Press]] accelerates tech diffusion but fuels heresy and Liberty League agitation unless checked by Crown policy.',
            ],
          },
        ],
      },
    ],
    relatedIds: ['feudal_hierarchy', 'fiscal_budget', 'justice_crime', 'diplomacy_wars'],
  },

  // =========================================================================
  // SOCIETY & BELIEF
  // =========================================================================
  {
    id: 'justice_crime',
    category: 'society',
    title: 'Justice, Crimes & Trials',
    subtitle: 'Six social-tier crime catalogs, jurisdictions, evidence, and capital law',
    summary:
      'Characters across every social rank—from monarchs to commoners—commit, investigate, and face trial for crimes routed through Royal, Military, Civic, or Ecclesiastical courts.',
    keywords: ['justice', 'crime', 'trial', 'court', 'kinslaying', 'punishment', 'law', 'evidence', 'capital'],
    infobox: [
      { label: 'Catalog Sections', value: '6 crime sections' },
      { label: 'Social Tiers', value: 'High Noble · Gentry · Civic/Clergy · Commoner' },
      { label: 'Gravity Scale', value: '1 (minor) to 10 (capital crime)' },
    ],
    sections: [
      {
        id: 'crime-sections',
        heading: 'Crime Catalog Categories',
        blocks: [
          {
            type: 'bullets',
            items: [
              'Universal Cross-Class (includes gravity-10 capital crimes such as Kinslaying)',
              'Sovereign & Dynastic offenses',
              'Military & Gentry breaches (including capital offenses under military law)',
              'Civic, Mercantile & Guild fraud',
              'Ecclesiastical offenses (may become capital under zealous or clerical rule)',
              'Commoner, Rural & Outcast crimes',
            ],
          },
          {
            type: 'paragraph',
            text: 'Evidence strength, social tier, repeat offenses, and realm law (plus tech such as Cathedral Canon & Law Schools, +15% judicial fairness) determine verdicts and punishment severity.',
          },
        ],
      },
    ],
    relatedIds: ['court_and_council', 'factions_revolts', 'religions_schisms', 'technology'],
  },
  {
    id: 'cultures_languages',
    category: 'society',
    title: 'Cultures & Languages',
    subtitle: 'Procedural naming, cultural affinities, evolution, and heritage',
    summary:
      'Every culture drives naming dictionaries for towns, realms, houses, and people, while imparting affinity tags that shape technology adoption, governance style, and historical evolution.',
    keywords: ['culture', 'language', 'naming', 'evolution', 'peoples', 'traditions', 'affinity'],
    infobox: [
      { label: 'Workspace', value: 'World → Peoples & Faiths' },
      { label: 'Coupled Systems', value: 'Naming · Tech Affinity · Evolution' },
    ],
    sections: [
      {
        id: 'culture-role',
        heading: 'Cultural Role in Simulation',
        blocks: [
          {
            type: 'bullets',
            items: [
              'Procedural Onomastics: Cultural dictionaries synthesize authentic realm names, settlement names, dynastic houses, and personal names tailored to each region.',
              'Tech Affinity Tags: Traits such as agrarian, maritime, scholastic, industrious, or martial accelerate corresponding [[technology|technology trees]].',
              'Cultural Evolution: Over decades of conquest, trade contact, and coexistence, cultures evolve and branch organically.',
            ],
          },
        ],
      },
    ],
    relatedIds: ['religions_schisms', 'technology', 'world_generation'],
  },
  {
    id: 'religions_schisms',
    category: 'society',
    title: 'Religions, Schisms & Heresies',
    subtitle: 'Belief systems, doctrinal corruption, heresies, and Religion Builder',
    summary:
      'Dynamic faiths track doctrines, corruption, religious affinities, clerical authority, and emergent heresies—and can be freely painted or reshaped inside the Religion Builder.',
    keywords: ['religion', 'faith', 'belief', 'heresy', 'schism', 'corruption', 'doctrine', 'religion builder'],
    infobox: [
      { label: 'Workspace', value: 'World → Peoples & Faiths' },
      { label: 'Editor', value: 'Religion Builder & Faith Brush' },
      { label: 'Interactions', value: 'Justice · Tech · Unrest · Naming' },
    ],
    sections: [
      {
        id: 'faith-dynamics',
        heading: 'Faith Mechanics',
        blocks: [
          {
            type: 'bullets',
            items: [
              'Doctrines & Corruption: Faiths accumulate or curb corruption through clergy, scholars, and events. Severe corruption or late-game printing presses can spark heresies and reform movements.',
              'Ecclesiastical Justice: Religious law can elevate specific offenses to capital status inside church courts.',
              'Religious Tech Affinities: Tags like monastic, literacy, sea, forge, law, charity, and healing shape how fast settlements adopt related innovations.',
              'Religion Builder: Open the Religion Builder from the Peoples & Faiths workspace or World Builder to design doctrines and paint faith directly onto counties and realms.',
            ],
          },
        ],
      },
    ],
    relatedIds: ['cultures_languages', 'justice_crime', 'technology', 'world_builder'],
  },
  {
    id: 'technology',
    category: 'society',
    title: 'Technology & Diffusion',
    subtitle: '23 innovations across 5 branches, material gates, and spatial spread',
    summary:
      'Technology spreads organically from burg to burg along trade routes, universities, and conquests—requiring sustained access to physical raw materials rather than abstract mana.',
    keywords: ['technology', 'tech tree', 'innovation', 'diffusion', 'printing press', 'bombard', 'star fort', 'guild secret'],
    infobox: [
      { label: 'Catalog Size', value: '23 innovations (Tiers 1–4)' },
      { label: 'Categories', value: '5 branches' },
      { label: 'Unlock Gate', value: 'Prerequisites + sustained material supply' },
      { label: 'Special Events', value: 'Guild secrets · Sack brain drain' },
    ],
    sections: [
      {
        id: 'tech-branches',
        heading: 'All Five Technology Branches',
        blocks: [
          {
            type: 'table',
            headers: ['Branch', 'Innovations (Tier 1 → Tier 4)'],
            rows: [
              ['Agriculture & Ecology (5)', 'Heavy Moldboard Plow (T1), Three-Field Crop Rotation (T1), Selective Herd Breeding (T2), Polder Dykes & Drainage (T2), Empirical Agronomy Treatises (T3)'],
              ['Metallurgy & Industry (5)', 'Watermill Trip-Hammers (T1), Deep-Shaft Timber Shoring (T2), Vertical Fulling Looms (T2), High-Draft Blast Furnaces (T3), Precision Brass Clockwork (T4)'],
              ['Commerce & Finance (4)', 'Carvel-Rigged Merchant Hulls (T1), Double-Entry Chancery Ledgers (T2), Letters of Credit & Exchange (T3), Chartered Joint-Stock Guilds (T4)'],
              ['Military & Siege (4)', 'Counterweight Trebuchets (T1), Articulated Plate & Windlass (T2), Hooped Bronze Bombards (T3), Star-Fort Trace Italienne (T4, necessity defense vs. bombards)'],
              ['Civic & Scholastic (5)', 'Monastic Scriptoria (T1), Cathedral Canon & Law Schools (T2), Municipal Lazarettos & Quarantine (T2), Chartered Guild Universities (T3), Moveable-Type Printing Press (T4)'],
            ],
          },
        ],
      },
      {
        id: 'diffusion-rules',
        heading: 'Diffusion & Necessity',
        blocks: [
          {
            type: 'bullets',
            items: [
              'Material Access: Higher tiers require sustained commodity supply (e.g., Coal, Paper & Codices, Blackpowder, Bronze & Brassware) and may consume quarterly upkeep units.',
              'Spatial Spread & Brain Drain: Guild secrets can leak upon conquest, while sacking a learned city risks brain drain. The Moveable-Type Printing Press doubles spatial tech diffusion.',
              'Necessity Unlock: Star-Fort Trace Italienne can trigger directly as a defensive necessity when bombard breaches occur within 2 hops or inside the realm.',
            ],
          },
        ],
      },
    ],
    relatedIds: ['commodities_markets', 'armies_sieges', 'lifestyle_trees', 'cultures_languages'],
  },

  // =========================================================================
  // CHRONICLES & TOOLS
  // =========================================================================
  {
    id: 'chronicles_ledger',
    category: 'chronicles_tools',
    title: 'Historical Annals & Grand Ledger',
    subtitle: 'Canonical event ledger, contiguous epochs, and searchable history',
    summary:
      'Every war, treaty, birth, death, succession, trial, famine, and discovery flows through a single canonical event ledger that powers Historical Annals, epoch matrices, and the Grand World Ledger.',
    keywords: ['chronicles', 'annals', 'ledger', 'history', 'epochs', 'search', 'archive', 'pruning', 'canonical'],
    infobox: [
      { label: 'Workspace', value: 'Chronicles (4) · Ledger (⌘/Ctrl+L)' },
      { label: 'Compaction Policy', value: 'Uncapped Macro Canon · 2,000 Micro Buffer' },
      { label: 'Epochs', value: 'Strictly contiguous, gap-free spans' },
    ],
    sections: [
      {
        id: 'canonical-memory',
        heading: 'How History Is Preserved',
        blocks: [
          {
            type: 'bullets',
            items: [
              'Canonical Ledger: Indexes events by ID, causal chain, and tag so folios, war tables, and battle diagrams all read the same authoritative source of truth.',
              'Contiguous Epoch Matrix: Historical eras span continuously from the opening year through the present year with zero dropped gap years.',
              'History Pruning & Digests: When archiving older events to save RAM and storage, summaries remain preserved so historical continuity and long-term totals stay coherent.',
              'Reader Preferences: Adjust chronicle column width (Narrow, Comfortable, Wide) and text size (Compact, Standard, Large) inside Settings → Reader.',
            ],
          },
        ],
      },
    ],
    relatedIds: ['compendium_sagas', 'ui_workspaces', 'saves_baselines'],
    action: { label: 'Open Chronicles', kind: 'open_chronicles' },
  },
  {
    id: 'compendium_sagas',
    category: 'chronicles_tools',
    title: 'Compendium & Saga Studio',
    subtitle: 'Illustrated world encyclopedia, high sagas, plates, and exports',
    summary:
      'Weave procedural character sagas and compile your living campaign into an illustrated multi-folio Compendium complete with SVG battle plates, heraldry, balance sheets, and export tools.',
    keywords: ['compendium', 'saga', 'export', 'book', 'folio', 'plates', 'obsidian', 'print', 'lore'],
    infobox: [
      { label: 'Access', value: 'Chronicles tab · Menu → Open Compendium' },
      { label: 'Visual Plates', value: 'Battle diagrams & continental atlas plates' },
      { label: 'Exports', value: 'Printable Folios & Obsidian Vault export' },
    ],
    sections: [
      {
        id: 'compendium-features',
        heading: 'Inside the Compendium & Saga Studio',
        blocks: [
          {
            type: 'bullets',
            items: [
              'Embedded Workspace: Opens directly inside the Chronicles workspace or as a modal from Menu, keeping navigation instant without heavy page reloads.',
              'Saga Weaver: Generate narrative sagas for any living or deceased character, automatically registering new lore chapters into the Compendium.',
              'Canonical Folios: Export stats, war tables (expanded with clear truncation notices), balance sheets, dynasty rosters, and campaign plates all stay synchronized with the canonical ledger.',
              'Pagination Hygiene: Smart folio breaks avoid orphan pages and preserve crisp markdown bullet formatting across every chapter.',
            ],
          },
        ],
      },
    ],
    relatedIds: ['chronicles_ledger', 'dynasties_heraldry', 'diplomacy_wars'],
    action: { label: 'Open Compendium', kind: 'open_compendium' },
  },
  {
    id: 'world_builder',
    category: 'chronicles_tools',
    title: 'World Builder & Sculpting',
    subtitle: 'Terrain brushes, vector pens, settlement stamps, and heraldry editing',
    summary:
      'Pause simulation and reshape continents using soft/medium/hard sculpting brushes, biome painters, border/river/route polyline pens, custom pins, Heraldry Studio, and Religion Builder.',
    keywords: ['builder', 'sculpt', 'brush', 'mountain', 'ocean', 'forest', 'river pen', 'route pen', 'border pen', 'heraldry', 'pin'],
    infobox: [
      { label: 'Undo / Redo', value: '⌘/Ctrl+Z · ⌘/Ctrl+Shift+Z / Y' },
      { label: 'Falloff Modes', value: 'Soft · Medium · Hard' },
      { label: 'Baseline Safety', value: 'Day-1 Creation Baseline rewind' },
    ],
    sections: [
      {
        id: 'brush-tools',
        heading: 'Sculpting & Painting Tools',
        blocks: [
          {
            type: 'table',
            headers: ['Group', 'Available Brushes & Pens'],
            rows: [
              ['Elevation', 'Mountain, Hill, Valley, Plateau, Smooth, Ocean'],
              ['Biomes & Relief', 'Forest, Tree, Desert, Snow, Swamp, Clear Biome, Clear Relief'],
              ['Political & Faith', 'Realm, Duchy, County, Religion painters'],
              ['Vector Pens (Enter to finish)', 'Draw Border (inter-duchy, county, barony, march, disputed, ecclesiastical), Clear Border, Draw Route (with pathfinding & burg snapping), Draw River'],
              ['Stamps & Studios', 'Place Settlement (burg), Place Map Pin, Heraldry Studio, Religion Builder'],
            ],
          },
          {
            type: 'callout',
            tone: 'tip',
            title: 'Save a Baseline First',
            text: 'Use Settings → Controls & Data or the Builder Menu to bookmark a Day-1 Creation Baseline before major sculpting so you can rewind anytime.',
          },
        ],
      },
    ],
    relatedIds: ['world_generation', 'dynasties_heraldry', 'religions_schisms', 'saves_baselines'],
    action: { label: 'Enter World Builder', kind: 'enter_builder' },
  },
  {
    id: 'mods_saves',
    category: 'chronicles_tools',
    title: 'Modding, Optional Modules & Saves',
    subtitle: 'Registry patches, optional simulation plugins, save slots, and baselines',
    summary:
      'Extend Atlas Imperialis with custom mods and PNG relief stamp packs, toggle optional simulation modules, and persist campaigns cleanly in dehydrated save slots or JSON archives.',
    keywords: ['mods', 'modding', 'plugins', 'optional modules', 'save', 'load', 'baseline', 'storage', 'archive', 'json', 'electron'],
    infobox: [
      { label: 'Max Save Slots', value: '12 local slots (plus Electron disk saves)' },
      { label: 'Max Baselines', value: '4 cached Day-1 baselines' },
      { label: 'Archive Format', value: 'Dehydrated v2 JSON (brush diffs kept)' },
    ],
    sections: [
      {
        id: 'saves-storage',
        heading: 'Dehydrated Saves & Baselines',
        blocks: [
          {
            type: 'paragraph',
            text: 'To keep browser and desktop saves fast and compact, saving strips reconstructible Voronoi polygons, DualMesh geometry, and float grids—preserving all history, dynasties, uncapped macro canon (plus the latest 2,000 routine micro records), sparse sculpting brush diffs, and a pinned generatorVersion for deterministic reconstruction.',
          },
          {
            type: 'bullets',
            items: [
              'Continue Button: The Main Menu detects your most recently saved slot automatically so you can jump back into a campaign in one click.',
              'JSON Import / Export: Share or back up full chronicle archives as standalone .json files via Save / Load.',
              'Day-1 Baselines: Up to 4 baselines are cached per seed so you can rewind a simulated campaign back to its starting state.',
            ],
          },
        ],
      },
      {
        id: 'modding-plugins',
        heading: 'Mods & Optional World Modules',
        blocks: [
          {
            type: 'bullets',
            items: [
              'Mod Manager: Loads installed mod packages, applies data patches to vanilla registries, and refreshes map stamp packs cleanly.',
              'Optional World Modules: Isolated simulation plugins that begin disabled by default and can be toggled per world through Settings → Modules & Mods (with explicit confirmation gates when required).',
            ],
          },
        ],
      },
    ],
    relatedIds: ['world_generation', 'world_builder', 'chronicles_ledger'],
    action: { label: 'Open Mod Manager', kind: 'open_mods' },
  },
];

// Alias helper so cross-links like [[saves_baselines|...]] resolve cleanly
const WIKI_ALIASES: Record<string, string> = {
  saves_baselines: 'mods_saves',
};

export function getWikiArticleById(id: string): WikiArticle | undefined {
  const canonicalId = WIKI_ALIASES[id] || id;
  return WIKI_ARTICLES.find((a) => a.id === canonicalId);
}

/** Returns static + lazily materialized live engine sections for an article. */
export function getResolvedArticleSections(article: WikiArticle): WikiSection[] {
  if (!article.dynamicSections) return article.sections;
  return [...article.sections, ...article.dynamicSections()];
}

export function getArticlesByCategory(categoryId: WikiCategoryId): WikiArticle[] {
  return WIKI_ARTICLES.filter((a) => a.category === categoryId);
}

export function searchWikiArticles(rawQuery: string): WikiArticle[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return [];
  const terms = q.split(/\s+/).filter(Boolean);

  const scored: Array<{ article: WikiArticle; score: number }> = [];
  for (const article of WIKI_ARTICLES) {
    const titleLower = article.title.toLowerCase();
    const subtitleLower = article.subtitle.toLowerCase();
    const summaryLower = article.summary.toLowerCase();
    const kwLower = article.keywords.join(' ').toLowerCase();
    const bodyText = getResolvedArticleSections(article)
      .map((s) =>
        [
          s.heading,
          ...s.blocks.flatMap((b) => [
            b.text || '',
            b.title || '',
            ...(b.items || []),
            ...(b.headers || []),
            ...(b.rows ? b.rows.flat() : []),
          ]),
        ].join(' ')
      )
      .join(' ')
      .toLowerCase();

    let matchedAll = true;
    let score = 0;
    for (const term of terms) {
      let termHit = false;
      if (titleLower.includes(term)) {
        score += titleLower.startsWith(term) ? 30 : 20;
        termHit = true;
      }
      if (kwLower.includes(term)) {
        score += 14;
        termHit = true;
      }
      if (subtitleLower.includes(term) || summaryLower.includes(term)) {
        score += 10;
        termHit = true;
      }
      if (bodyText.includes(term)) {
        score += 4;
        termHit = true;
      }
      if (!termHit) {
        matchedAll = false;
        break;
      }
    }
    if (matchedAll && score > 0) {
      scored.push({ article, score });
    }
  }

  return scored.sort((a, b) => b.score - a.score).map((s) => s.article);
}
