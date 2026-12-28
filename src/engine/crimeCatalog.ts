import {
  Burg,
  Character,
  CourtJurisdiction,
  CrimeRecord,
  EvidenceStrength,
  Realm,
  SocialTier,
  WorldState,
} from '../types/world';
import { buildWorldIndex, type WorldTickIndex } from '../utils/worldIndex';
import { collectAllCharacterTraits } from './v17TraitDB';
import { getDepthFlag, nextDeterministicId, worldRand } from './proceduralDepthCore';

export type CrimeCatalogSection =
  | 'Universal Cross-Class'
  | 'Sovereign & Dynastic'
  | 'Military & Gentry'
  | 'Civic, Mercantile & Guild'
  | 'Ecclesiastical'
  | 'Commoner, Rural & Outcast';

export interface CrimeDefinition {
  id: string;
  label: string;
  section: CrimeCatalogSection;
  eligibleTiers: readonly SocialTier[];
  courtType: CourtJurisdiction;
  gravity: number; // 1..10
  isCapital: boolean;
  capitalIfEcclesiasticalOrZealous?: boolean;
  capitalIfRepeat3Plus?: boolean;
  capitalUnderMilitaryLaw?: boolean;
  capitalIfFatal?: boolean;
  isKinslaying?: boolean;
  hasVictim: boolean;
  description: string;
  triggerHints: readonly string[];
}

const ALL_TIERS: readonly SocialTier[] = ['high_noble', 'gentry', 'civic_clergy', 'commoner'];

export const CRIME_CATALOG: readonly CrimeDefinition[] = [
  // ============================================================================
  // A. UNIVERSAL CROSS-CLASS CRIMES (14)
  // ============================================================================
  {
    id: 'kinslaying',
    label: 'Kinslaying',
    section: 'Universal Cross-Class',
    eligibleTiers: ALL_TIERS,
    courtType: 'Royal',
    gravity: 10,
    isCapital: true,
    isKinslaying: true,
    hasVictim: true,
    description: 'Murdered spouse, sibling, parent, or child over inheritance or cottage plot.',
    triggerHints: ['rival_kin', 'inheritance_dispute', 'Sadistic', 'Wrathful'],
  },
  {
    id: 'premeditated_murder',
    label: 'Premeditated Murder',
    section: 'Universal Cross-Class',
    eligibleTiers: ALL_TIERS,
    courtType: 'Ducal',
    gravity: 10,
    isCapital: true,
    hasVictim: true,
    description: 'Cold-blooded slaying driven by vendetta, blood feud, or lethal ambition.',
    triggerHints: ['Wrathful', 'Sadistic', 'Vengeful', 'blood_feud', 'grudge_50'],
  },
  {
    id: 'poisoning',
    label: 'Poisoning & Secret Murder',
    section: 'Universal Cross-Class',
    eligibleTiers: ALL_TIERS,
    courtType: 'Royal',
    gravity: 10,
    isCapital: true,
    hasVictim: true,
    description: 'Covert assassination by nightshade, alchemical mercury, or tainted wine.',
    triggerHints: ['Deceitful', 'high_intrigue', 'mercury_stock'],
  },
  {
    id: 'manslaughter',
    label: 'Manslaughter / Fatal Tavern Brawl',
    section: 'Universal Cross-Class',
    eligibleTiers: ALL_TIERS,
    courtType: 'Manorial',
    gravity: 7,
    isCapital: false,
    hasVictim: true,
    description: 'Unintended fatal violence erupted in drunken brawls or heated disputes.',
    triggerHints: ['Drunkard', 'Wrathful', 'tavern_brawl'],
  },
  {
    id: 'maiming',
    label: 'Maiming & Grievous Assault',
    section: 'Universal Cross-Class',
    eligibleTiers: ALL_TIERS,
    courtType: 'Manorial',
    gravity: 5,
    isCapital: false,
    hasVictim: true,
    description: 'Brutal assault leaving limbs broken or faces scarred.',
    triggerHints: ['Wrathful', 'Irritable', 'Drunkard'],
  },
  {
    id: 'arson',
    label: 'Arson & Malicious Destruction',
    section: 'Universal Cross-Class',
    eligibleTiers: ALL_TIERS,
    courtType: 'Ducal',
    gravity: 7,
    isCapital: false,
    hasVictim: true,
    description: 'Deliberately firing barns, guild workshops, or noble manors.',
    triggerHints: ['Vengeful', 'Irritable', 'high_unrest'],
  },
  {
    id: 'heresy',
    label: 'Heresy & Apostasy',
    section: 'Universal Cross-Class',
    eligibleTiers: ALL_TIERS,
    courtType: 'Ecclesiastical',
    gravity: 6,
    isCapital: false,
    capitalIfEcclesiasticalOrZealous: true,
    hasVictim: false,
    description: 'Preaching heterodox doctrines or renouncing sacred state orthodoxy.',
    triggerHints: ['Cynical', 'Scholar', 'religious_crisis'],
  },
  {
    id: 'witchcraft',
    label: 'Witchcraft, Necromancy & Maleficium',
    section: 'Universal Cross-Class',
    eligibleTiers: ALL_TIERS,
    courtType: 'Ecclesiastical',
    gravity: 7,
    isCapital: false,
    capitalIfEcclesiasticalOrZealous: true,
    hasVictim: false,
    description: 'Accusations of dark sorcery, curses, or forbidden necromantic rites.',
    triggerHints: ['Eccentric', 'plague_panic', 'herbalist'],
  },
  {
    id: 'blasphemy',
    label: 'Blasphemy & Desecrating Shrines',
    section: 'Universal Cross-Class',
    eligibleTiers: ALL_TIERS,
    courtType: 'Ecclesiastical',
    gravity: 5,
    isCapital: false,
    hasVictim: false,
    description: 'Profaning holy altars or uttering sacrilege in consecrated ground.',
    triggerHints: ['Cynical', 'Drunkard'],
  },
  {
    id: 'sacrilege',
    label: 'Sacrilege & Relic Theft (Furta Sacra)',
    section: 'Universal Cross-Class',
    eligibleTiers: ALL_TIERS,
    courtType: 'Ecclesiastical',
    gravity: 6,
    isCapital: false,
    hasVictim: false,
    description: 'Theft or smuggling of sacred relics and consecrated temple vessels.',
    triggerHints: ['Greedy', 'zealous_rivalry', 'holy_site'],
  },
  {
    id: 'perjury',
    label: 'Perjury & Suborning False Witnesses',
    section: 'Universal Cross-Class',
    eligibleTiers: ALL_TIERS,
    courtType: 'Ducal',
    gravity: 5,
    isCapital: false,
    hasVictim: true,
    description: 'Swearing false oaths before a magistrate or bribing perjured witnesses.',
    triggerHints: ['Deceitful', 'Arbitrary', 'Paranoid'],
  },
  {
    id: 'smuggling',
    label: 'Smuggling & Contraband Running',
    section: 'Universal Cross-Class',
    eligibleTiers: ALL_TIERS,
    courtType: 'Ducal',
    gravity: 5,
    isCapital: false,
    capitalIfRepeat3Plus: true,
    hasVictim: false,
    description: 'Moving embargoed steel, grain, or taxed luxuries past royal customs.',
    triggerHints: ['Smuggler King', 'Greedy', 'embargo', 'high_tariff'],
  },
  {
    id: 'bribery',
    label: 'Bribery & Corrupting Officers',
    section: 'Universal Cross-Class',
    eligibleTiers: ALL_TIERS,
    courtType: 'Ducal',
    gravity: 5,
    isCapital: false,
    hasVictim: false,
    description: 'Purchasing verdicts, customs exemptions, or bailiff blind eyes.',
    triggerHints: ['Greedy', 'Deceitful'],
  },
  {
    id: 'aiding_treason',
    label: 'Aiding & Abetting Treason / Harboring Fugitives',
    section: 'Universal Cross-Class',
    eligibleTiers: ALL_TIERS,
    courtType: 'Royal',
    gravity: 9,
    isCapital: true,
    hasVictim: false,
    description: 'Cross-class conspiracy sheltering rebel lords or outlaws of the crown.',
    triggerHints: ['civil_war', 'rebellion', 'Deceitful'],
  },

  // ============================================================================
  // B. SOVEREIGN, DYNASTIC & HIGH STATE CRIMES (10)
  // ============================================================================
  {
    id: 'high_treason',
    label: 'High Treason & Armed Rebellion',
    section: 'Sovereign & Dynastic',
    eligibleTiers: ['high_noble', 'gentry', 'civic_clergy'],
    courtType: 'Royal',
    gravity: 10,
    isCapital: true,
    hasVictim: true,
    description: 'Levying war against the sovereign or raising banners in open revolt.',
    triggerHints: ['Ambitious', 'faction_threat', 'Disloyal'],
  },
  {
    id: 'plot_regicide',
    label: 'Plot of Regicide',
    section: 'Sovereign & Dynastic',
    eligibleTiers: ['high_noble'],
    courtType: 'Royal',
    gravity: 10,
    isCapital: true,
    hasVictim: true,
    description: 'Conspiring to compass or imagine the death of the anointed monarch.',
    triggerHints: ['Ambitious', 'Deceitful', 'murder_scheme'],
  },
  {
    id: 'treasonable_correspondence',
    label: 'Treasonable Correspondence With Foreign Crown',
    section: 'Sovereign & Dynastic',
    eligibleTiers: ['high_noble'],
    courtType: 'Royal',
    gravity: 10,
    isCapital: true,
    hasVictim: false,
    description: 'Secret dispatches inviting rival crowns to invade or partition the realm.',
    triggerHints: ['Deceitful', 'active_war', 'border_rival'],
  },
  {
    id: 'usurpation',
    label: 'Usurpation & Forging Dynastic Charters',
    section: 'Sovereign & Dynastic',
    eligibleTiers: ['high_noble'],
    courtType: 'Royal',
    gravity: 7,
    isCapital: false,
    hasVictim: true,
    description: 'Forging ancestral patents of nobility or seizing contested county seals.',
    triggerHints: ['Ambitious', 'claim_scheme', 'Deceitful'],
  },
  {
    id: 'corrupt_regency',
    label: 'Corrupt Regency & Embezzling Crown Wards',
    section: 'Sovereign & Dynastic',
    eligibleTiers: ['high_noble'],
    courtType: 'Royal',
    gravity: 8,
    isCapital: false,
    hasVictim: true,
    description: 'Plundering estates entrusted in wardship or defrauding a minor heir.',
    triggerHints: ['Greedy', 'Arbitrary', 'regency'],
  },
  {
    id: 'crown_fisc_embezzlement',
    label: 'Crown Fisc Embezzlement',
    section: 'Sovereign & Dynastic',
    eligibleTiers: ['high_noble'],
    courtType: 'Royal',
    gravity: 7,
    isCapital: false,
    hasVictim: false,
    description: 'Diverting royal scutage, mint bullion, or crown rents into private coffers.',
    triggerHints: ['Greedy', 'low_treasury'],
  },
  {
    id: 'illegal_private_war',
    label: 'Illegal Private War & Truce-Breaking',
    section: 'Sovereign & Dynastic',
    eligibleTiers: ['high_noble'],
    courtType: 'Royal',
    gravity: 6,
    isCapital: false,
    hasVictim: true,
    description: 'Waging unauthorized private feuds in defiance of royal truce decrees.',
    triggerHints: ['Wrathful', 'Ambitious', 'high_crown_authority'],
  },
  {
    id: 'refusing_summons',
    label: 'Refusing Royal Summons / Withholding Scutage',
    section: 'Sovereign & Dynastic',
    eligibleTiers: ['high_noble'],
    courtType: 'Royal',
    gravity: 5,
    isCapital: false,
    hasVictim: false,
    description: 'Defying feudal summons to host or withholding owed crown scutage.',
    triggerHints: ['Stubborn', 'Arrogant', 'active_war'],
  },
  {
    id: 'harboring_pretender',
    label: 'Harboring an Exiled Pretender',
    section: 'Sovereign & Dynastic',
    eligibleTiers: ['high_noble'],
    courtType: 'Royal',
    gravity: 7,
    isCapital: false,
    hasVictim: false,
    description: 'Sheltering an attainted claimant or financing their mercenary retinue.',
    triggerHints: ['exiled_claimant', 'Disloyal'],
  },
  {
    id: 'abducting_hostage',
    label: 'Abducting a Noble Hostage / Ward',
    section: 'Sovereign & Dynastic',
    eligibleTiers: ['high_noble'],
    courtType: 'Royal',
    gravity: 8,
    isCapital: true,
    hasVictim: true,
    description: 'Seizing a noble heir or royal ward by ambush outside lawful custody.',
    triggerHints: ['Callous', 'abduct_scheme'],
  },

  // ============================================================================
  // C. MILITARY, KNIGHTLY & GENTRY CRIMES (9)
  // ============================================================================
  {
    id: 'surrendering_fortress',
    label: 'Surrendering / Selling a Royal Fortress',
    section: 'Military & Gentry',
    eligibleTiers: ['gentry'],
    courtType: 'Military',
    gravity: 9,
    isCapital: true,
    hasVictim: false,
    description: 'Yielding a fortified keep without siege breach or accepting enemy gold.',
    triggerHints: ['Craven', 'Greedy', 'active_war'],
  },
  {
    id: 'cowardice_desertion',
    label: 'Cowardice & Desertion Under Banner',
    section: 'Military & Gentry',
    eligibleTiers: ['gentry'],
    courtType: 'Military',
    gravity: 7,
    isCapital: false,
    capitalUnderMilitaryLaw: true,
    hasVictim: false,
    description: 'Fleeing the field before battle lines engage or abandoning muster.',
    triggerHints: ['Craven', 'active_war'],
  },
  {
    id: 'mutiny',
    label: 'Mutiny & Inciting Garrison Revolt',
    section: 'Military & Gentry',
    eligibleTiers: ['gentry'],
    courtType: 'Military',
    gravity: 9,
    isCapital: true,
    hasVictim: false,
    description: 'Raising mutinous arms against a marshaled commander or castellan.',
    triggerHints: ['Wrathful', 'Arbitrary', 'low_maintenance'],
  },
  {
    id: 'war_atrocities',
    label: 'War Atrocities & Unchecked Pillaging',
    section: 'Military & Gentry',
    eligibleTiers: ['gentry', 'high_noble'],
    courtType: 'Military',
    gravity: 7,
    isCapital: false,
    hasVictim: true,
    description: 'Wanton slaughter of non-combatants and burning surrendered burgs.',
    triggerHints: ['Sadistic', 'Callous', 'unchecked_pillaging'],
  },
  {
    id: 'embezzling_garrison',
    label: 'Embezzling Garrison Pay & Steel Arms',
    section: 'Military & Gentry',
    eligibleTiers: ['gentry'],
    courtType: 'Military',
    gravity: 6,
    isCapital: false,
    hasVictim: false,
    description: 'Pocketing soldier wages and selling fortress steel arms on black markets.',
    triggerHints: ['Greedy', 'arms_deficit'],
  },
  {
    id: 'illegal_tolls',
    label: 'Extorting Illegal Road Tolls & Corvée',
    section: 'Military & Gentry',
    eligibleTiers: ['gentry'],
    courtType: 'Ducal',
    gravity: 5,
    isCapital: false,
    hasVictim: true,
    description: 'Levying unauthorized bridge tolls and forced peasant labor.',
    triggerHints: ['Greedy', 'Arbitrary'],
  },
  {
    id: 'dishonorable_ambush',
    label: 'Dishonorable Ambush / Poisoning a Duel',
    section: 'Military & Gentry',
    eligibleTiers: ['gentry'],
    courtType: 'Military',
    gravity: 8,
    isCapital: true,
    hasVictim: true,
    description: 'Violating chivalric peace or anointing tourney blades with venom.',
    triggerHints: ['Deceitful', 'Callous', 'Vengeful'],
  },
  {
    id: 'harboring_highwaymen',
    label: 'Harboring Highwaymen & Border Raiders',
    section: 'Military & Gentry',
    eligibleTiers: ['gentry'],
    courtType: 'Ducal',
    gravity: 5,
    isCapital: false,
    hasVictim: false,
    description: 'Taking protection silver from marcher brigands preying on caravans.',
    triggerHints: ['Greedy', 'Deceitful'],
  },
  {
    id: 'illegal_enclosures',
    label: 'Illegal Enclosures & Seizing Common Pastures',
    section: 'Military & Gentry',
    eligibleTiers: ['gentry'],
    courtType: 'Ducal',
    gravity: 4,
    isCapital: false,
    hasVictim: true,
    description: 'Fencing common village grazing lands and displacing tenant yeomen.',
    triggerHints: ['Greedy', 'high_unrest'],
  },

  // ============================================================================
  // D. CIVIC, MERCANTILE, CHANCERY & GUILD CRIMES (9)
  // ============================================================================
  {
    id: 'grain_hoarding',
    label: 'Grain Hoarding & Price Gouging During Famine',
    section: 'Civic, Mercantile & Guild',
    eligibleTiers: ['civic_clergy'],
    courtType: 'Ducal',
    gravity: 8,
    isCapital: false,
    hasVictim: true,
    description: 'Locking granaries during famine to force desperate smallfolk into ruin.',
    triggerHints: ['FAMINE', 'RATIONED', 'Greedy'],
  },
  {
    id: 'mint_clipping',
    label: 'Mint Clipping, Debasement & Counterfeiting',
    section: 'Civic, Mercantile & Guild',
    eligibleTiers: ['civic_clergy'],
    courtType: 'Royal',
    gravity: 8,
    isCapital: true,
    hasVictim: false,
    description: 'Clipping silver coin edges or striking false royal dies.',
    triggerHints: ['Greedy', 'Deceitful'],
  },
  {
    id: 'selling_state_secrets',
    label: 'Selling State Secrets & Diplomatic Ciphers',
    section: 'Civic, Mercantile & Guild',
    eligibleTiers: ['civic_clergy'],
    courtType: 'Royal',
    gravity: 9,
    isCapital: true,
    hasVictim: false,
    description: 'Bartering chancery codes or garrison strengths to hostile envoys.',
    triggerHints: ['Deceitful', 'Greedy', 'active_war'],
  },
  {
    id: 'apothecary_malpractice',
    label: 'Apothecary Malpractice & Tainted Remedies',
    section: 'Civic, Mercantile & Guild',
    eligibleTiers: ['civic_clergy'],
    courtType: 'Ducal',
    gravity: 8,
    isCapital: false,
    capitalIfFatal: true,
    hasVictim: true,
    description: 'Administering lethal quicksilver draughts or adulterated tonics.',
    triggerHints: ['plague', 'physician', 'Cynical'],
  },
  {
    id: 'adulterating_goods',
    label: 'Adulterating Wine, Ale & Guild Goods',
    section: 'Civic, Mercantile & Guild',
    eligibleTiers: ['civic_clergy', 'commoner'],
    courtType: 'Manorial',
    gravity: 4,
    isCapital: false,
    hasVictim: true,
    description: 'Cutting merchant casks with chalk, vinegar, or short weights.',
    triggerHints: ['Greedy', 'trade_hub'],
  },
  {
    id: 'customs_fraud',
    label: 'Customs Fraud & Evading Port Tariffs',
    section: 'Civic, Mercantile & Guild',
    eligibleTiers: ['civic_clergy'],
    courtType: 'Ducal',
    gravity: 5,
    isCapital: false,
    hasVictim: false,
    description: 'Falsifying harbor manifests to evade crown port duties.',
    triggerHints: ['Greedy', 'embargo', 'port'],
  },
  {
    id: 'usury',
    label: 'Predatory Interest & Debt Bondage',
    section: 'Civic, Mercantile & Guild',
    eligibleTiers: ['civic_clergy'],
    courtType: 'Ducal',
    gravity: 4,
    isCapital: false,
    hasVictim: true,
    description: 'Charging forbidden compound interest to seize artisan workshops.',
    triggerHints: ['Greedy', 'high_tax'],
  },
  {
    id: 'rigging_guild_elections',
    label: 'Rigging Guild Elections & Monopoly Coercion',
    section: 'Civic, Mercantile & Guild',
    eligibleTiers: ['civic_clergy'],
    courtType: 'Ducal',
    gravity: 4,
    isCapital: false,
    hasVictim: false,
    description: 'Intimidating guildmasters and stuffing alderman ballots.',
    triggerHints: ['Ambitious', 'Deceitful'],
  },
  {
    id: 'forging_merchant_bills',
    label: 'Forging Merchant Bills & Deeds',
    section: 'Civic, Mercantile & Guild',
    eligibleTiers: ['civic_clergy'],
    courtType: 'Ducal',
    gravity: 5,
    isCapital: false,
    hasVictim: true,
    description: 'Falsifying letters of credit, wharf deeds, and guild tallies.',
    triggerHints: ['Deceitful', 'Greedy'],
  },

  // ============================================================================
  // E. ECCLESIASTICAL CRIMES (5)
  // ============================================================================
  {
    id: 'simony',
    label: 'Simony & Selling Sacred Offices',
    section: 'Ecclesiastical',
    eligibleTiers: ['high_noble', 'civic_clergy'],
    courtType: 'Ecclesiastical',
    gravity: 6,
    isCapital: false,
    hasVictim: false,
    description: 'Auctioning bishoprics, abbacies, parish benefices, or ecclesiastical dispensations.',
    triggerHints: ['Greedy', 'Cynical'],
  },
  {
    id: 'adultery',
    label: 'Adultery & Conjugal Betrayal',
    section: 'Ecclesiastical',
    eligibleTiers: ['high_noble', 'gentry', 'civic_clergy', 'commoner'],
    courtType: 'Ecclesiastical',
    gravity: 5,
    isCapital: false,
    hasVictim: true,
    description: 'Breaking sacred marriage vows through an illicit affair or scandalous liaison.',
    triggerHints: ['Lustful', 'Deceitful', 'scandal'],
  },
  {
    id: 'embezzling_tithes',
    label: 'Embezzling Temple Tithes & Alms',
    section: 'Ecclesiastical',
    eligibleTiers: ['civic_clergy'],
    courtType: 'Ecclesiastical',
    gravity: 6,
    isCapital: false,
    hasVictim: false,
    description: 'Siphoning poor-box alms and cathedral grain tithes.',
    triggerHints: ['Greedy', 'Gluttonous'],
  },
  {
    id: 'violating_sanctuary',
    label: 'Violating Sanctuary / Storming an Altar',
    section: 'Ecclesiastical',
    eligibleTiers: ['high_noble', 'gentry', 'civic_clergy'],
    courtType: 'Ecclesiastical',
    gravity: 7,
    isCapital: false,
    hasVictim: true,
    description: 'Dragging supplicants from consecrated altars by force of arms.',
    triggerHints: ['Callous', 'Wrathful', 'Arbitrary'],
  },
  {
    id: 'clerical_oath_breaking',
    label: 'Clerical Oath-Breaking & Secret Apostasy',
    section: 'Ecclesiastical',
    eligibleTiers: ['civic_clergy'],
    courtType: 'Ecclesiastical',
    gravity: 5,
    isCapital: false,
    hasVictim: false,
    description: 'Breaching monastic vows or keeping secret heterodox rites.',
    triggerHints: ['Lustful', 'Cynical'],
  },
  {
    id: 'false_inquisition',
    label: 'False Inquisitorial Accusation',
    section: 'Ecclesiastical',
    eligibleTiers: ['civic_clergy'],
    courtType: 'Ecclesiastical',
    gravity: 6,
    isCapital: false,
    hasVictim: true,
    description: 'Weaponizing heresy tribunals to seize rival lands or settle vendettas.',
    triggerHints: ['Vengeful', 'Deceitful', 'Zealous'],
  },
  {
    id: 'courtship_offense',
    label: 'Breach of Unwed Wardship & Courtship',
    section: 'Ecclesiastical',
    eligibleTiers: ALL_TIERS,
    courtType: 'Ecclesiastical',
    gravity: 3,
    isCapital: false,
    hasVictim: false,
    description: 'Unsanctioned unwed cohabitation or handfasting outside canonical banns.',
    triggerHints: ['Lustful', 'handfasting', 'courtship'],
  },
  {
    id: 'vow_breach',
    label: 'Breaking Sacred Hearth or Clerical Vows',
    section: 'Ecclesiastical',
    eligibleTiers: ALL_TIERS,
    courtType: 'Ecclesiastical',
    gravity: 5,
    isCapital: false,
    hasVictim: false,
    description: 'Violating celibate clerical vows or sworn marital hearth covenants.',
    triggerHints: ['Lustful', 'Deceitful', 'clergy'],
  },
  {
    id: 'ward_seizure',
    label: 'Unlawful Ward Seizure (Lex Custodia)',
    section: 'Ecclesiastical',
    eligibleTiers: ['high_noble', 'gentry'],
    courtType: 'Ecclesiastical',
    gravity: 7,
    isCapital: false,
    hasVictim: true,
    description: 'Seizing consecrated wards, refugees, or unwilling subjects outside lawful custom.',
    triggerHints: ['Callous', 'Wrathful', 'raid'],
  },
  {
    id: 'contempt_of_court',
    label: 'Contempt of Canonical & Royal Assize',
    section: 'Civic, Mercantile & Guild',
    eligibleTiers: ALL_TIERS,
    courtType: 'Ducal',
    gravity: 4,
    isCapital: false,
    hasVictim: false,
    description: 'Violating court sumptuary decrees, battlefield truces, or magistrate summons.',
    triggerHints: ['Arrogant', 'Stubborn', 'Wrathful'],
  },

  // ============================================================================
  // F. COMMONER, RURAL & OUTCAST CRIMES (8)
  // ============================================================================
  {
    id: 'highway_robbery',
    label: 'Highway Robbery & Caravan Brigandage',
    section: 'Commoner, Rural & Outcast',
    eligibleTiers: ['commoner'],
    courtType: 'Ducal',
    gravity: 6,
    isCapital: false,
    hasVictim: true,
    description: 'Waylaying merchant wagons along king’s roads and forest passes.',
    triggerHints: ['high_unrest', 'active_war', 'Greedy'],
  },
  {
    id: 'grave_robbing',
    label: 'Grave Robbing & Battlefield Looting',
    section: 'Commoner, Rural & Outcast',
    eligibleTiers: ['commoner'],
    courtType: 'Manorial',
    gravity: 4,
    isCapital: false,
    hasVictim: false,
    description: 'Stripping cairns, parish graves, and fresh battlefields at night.',
    triggerHints: ['active_war', 'Greedy', 'Cynical'],
  },
  {
    id: 'royal_forest_poaching',
    label: 'Royal Forest Poaching',
    section: 'Commoner, Rural & Outcast',
    eligibleTiers: ['commoner'],
    courtType: 'Manorial',
    gravity: 3,
    isCapital: false,
    hasVictim: false,
    description: 'Taking king’s venison and timber in protected royal chases.',
    triggerHints: ['forest', 'RATIONED', 'FAMINE'],
  },
  {
    id: 'bread_grain_theft',
    label: 'Bread & Grain Theft',
    section: 'Commoner, Rural & Outcast',
    eligibleTiers: ['commoner'],
    courtType: 'Manorial',
    gravity: 2,
    isCapital: false,
    hasVictim: true,
    description: 'Pilfering loaves or seed corn from mills during dearth and hunger.',
    triggerHints: ['FAMINE', 'RATIONED', 'destitute'],
  },
  {
    id: 'livestock_rustling',
    label: 'Livestock Rustling',
    section: 'Commoner, Rural & Outcast',
    eligibleTiers: ['commoner'],
    courtType: 'Manorial',
    gravity: 4,
    isCapital: false,
    hasVictim: true,
    description: 'Driving away cattle, sheep, or plow oxen from neighboring pastures.',
    triggerHints: ['FAMINE', 'Greedy'],
  },
  {
    id: 'peasant_tax_evasion',
    label: 'Peasant Tax Evasion & Concealing Harvest',
    section: 'Commoner, Rural & Outcast',
    eligibleTiers: ['commoner'],
    courtType: 'Manorial',
    gravity: 3,
    isCapital: false,
    hasVictim: false,
    description: 'Hiding grain sacks from bailiffs under punitive crown taxation.',
    triggerHints: ['High', 'Extortionate'],
  },
  {
    id: 'guild_sabotage',
    label: 'Guild Workshop Sabotage / Artisan Riot',
    section: 'Commoner, Rural & Outcast',
    eligibleTiers: ['commoner'],
    courtType: 'Manorial',
    gravity: 5,
    isCapital: false,
    hasVictim: true,
    description: 'Smashing looms, forges, and guild storefronts during civic unrest.',
    triggerHints: ['high_unrest', 'Wrathful'],
  },
  {
    id: 'unlicensed_peddling',
    label: 'Unlicensed Peddling & Curfew Breaking',
    section: 'Commoner, Rural & Outcast',
    eligibleTiers: ['commoner'],
    courtType: 'Manorial',
    gravity: 2,
    isCapital: false,
    hasVictim: false,
    description: 'Hawking wares outside market hours or violating watch curfew.',
    triggerHints: ['high_tax', 'low_sol'],
  },

  // ============================================================================
  // G. EXPANDED FEUDAL, POLITICAL, MARTIAL, CIVIC & RURAL CRIMES (24)
  // ============================================================================
  {
    id: 'lese_majeste',
    label: 'Lèse-Majesté & Royal Defamation',
    section: 'Sovereign & Dynastic',
    eligibleTiers: ['high_noble', 'gentry', 'civic_clergy'],
    courtType: 'Royal',
    gravity: 7,
    isCapital: false,
    hasVictim: true,
    description: 'Publicly slandering the Crown, mocking royal edicts, or impugning the sovereign’s legitimacy.',
    triggerHints: ['Arrogant', 'Wrathful', 'Ambitious', 'high_unrest'],
  },
  {
    id: 'illegal_fortification',
    label: 'Unlicensed Castle Fortification',
    section: 'Sovereign & Dynastic',
    eligibleTiers: ['high_noble', 'gentry'],
    courtType: 'Royal',
    gravity: 7,
    isCapital: false,
    hasVictim: false,
    description: 'Crenellating keeps and raising earthworks without a royal license to defy Crown authority.',
    triggerHints: ['Ambitious', 'Paranoid', 'Stubborn'],
  },
  {
    id: 'private_warfare',
    label: 'Private Warfare & Breach of King’s Peace',
    section: 'Sovereign & Dynastic',
    eligibleTiers: ['high_noble'],
    courtType: 'Royal',
    gravity: 8,
    isCapital: false,
    hasVictim: true,
    description: 'Launching unauthorized raids and sieges against a fellow vassal within the realm.',
    triggerHints: ['Wrathful', 'Ambitious', 'rival'],
  },
  {
    id: 'foreign_pension',
    label: 'Accepting Foreign Crown Pensions',
    section: 'Sovereign & Dynastic',
    eligibleTiers: ['high_noble', 'civic_clergy'],
    courtType: 'Royal',
    gravity: 8,
    isCapital: true,
    hasVictim: false,
    description: 'Secretly taking gold stipends from a rival monarch in exchange for court counsel and leaks.',
    triggerHints: ['Greedy', 'Deceitful', 'active_war'],
  },
  {
    id: 'heir_abduction',
    label: 'Abduction of a Noble Heir',
    section: 'Sovereign & Dynastic',
    eligibleTiers: ['high_noble', 'gentry'],
    courtType: 'Royal',
    gravity: 9,
    isCapital: true,
    hasVictim: true,
    description: 'Seizing a rival house’s child or ward by force to extort marriages, ransom, or land concessions.',
    triggerHints: ['Callous', 'Arbitrary', 'Deceitful', 'rival'],
  },
  {
    id: 'succession_fraud',
    label: 'Forging Royal Succession Charters',
    section: 'Sovereign & Dynastic',
    eligibleTiers: ['high_noble', 'civic_clergy'],
    courtType: 'Royal',
    gravity: 9,
    isCapital: true,
    hasVictim: true,
    description: 'Counterfeiting wills, wax seals, or birthrolls to redirect an earldom or barony.',
    triggerHints: ['Deceitful', 'Ambitious', 'Greedy'],
  },
  {
    id: 'unlawful_enclosure',
    label: 'Unlawful Commons Enclosure',
    section: 'Sovereign & Dynastic',
    eligibleTiers: ['high_noble', 'gentry'],
    courtType: 'Ducal',
    gravity: 5,
    isCapital: false,
    hasVictim: true,
    description: 'Fencing off village grazing commons and timber rights against customary peasant charters.',
    triggerHints: ['Greedy', 'Arbitrary', 'Callous'],
  },
  {
    id: 'ransom_betrayal',
    label: 'Breach of Knightly Ransom Parole',
    section: 'Military & Gentry',
    eligibleTiers: ['high_noble', 'gentry'],
    courtType: 'Military',
    gravity: 6,
    isCapital: false,
    hasVictim: true,
    description: 'Returning to arms after swearing parole, or withholding a captured lord’s pledged ransom.',
    triggerHints: ['Deceitful', 'Greedy', 'active_war'],
  },
  {
    id: 'banner_desertion',
    label: 'Abandoning the Royal Standard',
    section: 'Military & Gentry',
    eligibleTiers: ['high_noble', 'gentry'],
    courtType: 'Military',
    gravity: 8,
    isCapital: false,
    capitalUnderMilitaryLaw: true,
    hasVictim: false,
    description: 'Pulling retinues off the field or refusing to rally to the king’s banner during battle.',
    triggerHints: ['Craven', 'Cynical', 'active_war'],
  },
  {
    id: 'plundering_allies',
    label: 'Sacking Friendly or Truce Lands',
    section: 'Military & Gentry',
    eligibleTiers: ['gentry', 'high_noble'],
    courtType: 'Military',
    gravity: 6,
    isCapital: false,
    hasVictim: true,
    description: 'Foraging ruthlessly and burning hamlets belonging to sworn allies or under formal truce.',
    triggerHints: ['Sadistic', 'Wrathful', 'Greedy', 'active_war'],
  },
  {
    id: 'unlawful_dueling',
    label: 'Illegal Trial by Steel / Blood Duel',
    section: 'Military & Gentry',
    eligibleTiers: ['high_noble', 'gentry'],
    courtType: 'Ducal',
    gravity: 6,
    isCapital: false,
    capitalIfFatal: true,
    hasVictim: true,
    description: 'Slaying or maiming a rival in a forbidden private duel outside royal lists.',
    triggerHints: ['Wrathful', 'Brave', 'Arrogant', 'rival'],
  },
  {
    id: 'mercenary_treachery',
    label: 'Double-Dealing with Free Companies',
    section: 'Military & Gentry',
    eligibleTiers: ['high_noble', 'gentry'],
    courtType: 'Military',
    gravity: 8,
    isCapital: true,
    hasVictim: false,
    description: 'Bribing contracted sellswords to stand idle, switch sides, or raid rival estates.',
    triggerHints: ['Deceitful', 'Greedy', 'active_war'],
  },
  {
    id: 'border_raiding',
    label: 'Unauthorized Border Reiving',
    section: 'Military & Gentry',
    eligibleTiers: ['high_noble', 'gentry'],
    courtType: 'Ducal',
    gravity: 6,
    isCapital: false,
    hasVictim: true,
    description: 'Leading night-riders across a march to burn steads and drive off cattle, risking war.',
    triggerHints: ['Wrathful', 'Greedy', 'Brave'],
  },
  {
    id: 'monastic_scandal',
    label: 'Breaking Cloister Vows & Debauchery',
    section: 'Ecclesiastical',
    eligibleTiers: ['civic_clergy', 'high_noble'],
    courtType: 'Ecclesiastical',
    gravity: 5,
    isCapital: false,
    hasVictim: false,
    description: 'Public drunkenness, illicit affairs, or gambling inside consecrated abbey walls.',
    triggerHints: ['Lustful', 'Drunkard', 'Cynical'],
  },
  {
    id: 'relic_forgery',
    label: 'Forging Sacred Relics & Indulgences',
    section: 'Ecclesiastical',
    eligibleTiers: ['civic_clergy', 'commoner'],
    courtType: 'Ecclesiastical',
    gravity: 6,
    isCapital: false,
    capitalIfEcclesiasticalOrZealous: true,
    hasVictim: false,
    description: 'Peddling painted bones and counterfeit pardons to gullible pilgrims for silver.',
    triggerHints: ['Deceitful', 'Greedy', 'Cynical'],
  },
  {
    id: 'usury_predation',
    label: 'Illegal Usury & Debt Bondage',
    section: 'Civic, Mercantile & Guild',
    eligibleTiers: ['civic_clergy', 'high_noble', 'gentry'],
    courtType: 'Ducal',
    gravity: 5,
    isCapital: false,
    hasVictim: true,
    description: 'Charging ruinous forbidden interest and seizing peasant holdings for small debts.',
    triggerHints: ['Greedy', 'Callous'],
  },
  {
    id: 'false_weights',
    label: 'Rigged Market Weights & Adulteration',
    section: 'Civic, Mercantile & Guild',
    eligibleTiers: ['civic_clergy', 'commoner'],
    courtType: 'Manorial',
    gravity: 4,
    isCapital: false,
    hasVictim: true,
    description: 'Cutting flour with chalk, watering ale, and using shaved balance weights at market.',
    triggerHints: ['Greedy', 'Deceitful'],
  },
  {
    id: 'seditious_libel',
    label: 'Seditious Pamphleteering & Libel',
    section: 'Civic, Mercantile & Guild',
    eligibleTiers: ['civic_clergy', 'gentry', 'commoner'],
    courtType: 'Royal',
    gravity: 6,
    isCapital: false,
    hasVictim: true,
    description: 'Spreading broadsheets and tavern ballads inciting burghers to reject royal taxes.',
    triggerHints: ['Cynical', 'Wrathful', 'high_unrest'],
  },
  {
    id: 'harbor_wrecking',
    label: 'False Beacon Wrecking & Salvage Piracy',
    section: 'Civic, Mercantile & Guild',
    eligibleTiers: ['civic_clergy', 'commoner', 'gentry'],
    courtType: 'Ducal',
    gravity: 7,
    isCapital: false,
    capitalIfFatal: true,
    hasVictim: true,
    description: 'Lighting deceptive cliff fires to lure merchant cogs onto shoals and loot their cargo.',
    triggerHints: ['Greedy', 'Callous', 'embargo'],
  },
  {
    id: 'bridge_toll_fraud',
    label: 'Illegal Roadblocks & Toll Extortion',
    section: 'Commoner, Rural & Outcast',
    eligibleTiers: ['commoner', 'gentry'],
    courtType: 'Manorial',
    gravity: 4,
    isCapital: false,
    hasVictim: true,
    description: 'Chaining fords and bridges to wring coin from travelers without a guild or royal patent.',
    triggerHints: ['Greedy', 'Arbitrary'],
  },
  {
    id: 'well_poisoning',
    label: 'Poisoning Village Wells & Granaries',
    section: 'Commoner, Rural & Outcast',
    eligibleTiers: ['high_noble', 'gentry', 'commoner'],
    courtType: 'Royal',
    gravity: 9,
    isCapital: true,
    hasVictim: true,
    description: 'Fouling communal wells or tainting grain stores during bitter feuds or plague panic.',
    triggerHints: ['Sadistic', 'Vengeful', 'plague'],
  },
  {
    id: 'corpse_desecration',
    label: 'Desecrating Shrines & Battlefields',
    section: 'Commoner, Rural & Outcast',
    eligibleTiers: ['commoner', 'gentry'],
    courtType: 'Ecclesiastical',
    gravity: 6,
    isCapital: false,
    hasVictim: false,
    description: 'Defacing roadside chapels, stripping corpses of consecrated tokens, or violating graves.',
    triggerHints: ['Cynical', 'Sadistic', 'active_war'],
  },
  {
    id: 'counterfeiting_script',
    label: 'Passing Clipped & Base Coinage',
    section: 'Civic, Mercantile & Guild',
    eligibleTiers: ['civic_clergy', 'commoner'],
    courtType: 'Royal',
    gravity: 6,
    isCapital: false,
    capitalIfRepeat3Plus: true,
    hasVictim: false,
    description: 'Circulating lead-cored silver pennies and shaved florins across local market fairs.',
    triggerHints: ['Greedy', 'Deceitful'],
  },
];

export const CRIME_BY_ID: ReadonlyMap<string, CrimeDefinition> = new Map(
  CRIME_CATALOG.map((c) => [c.id, c])
);

export const CRIME_BY_LABEL: ReadonlyMap<string, CrimeDefinition> = new Map(
  CRIME_CATALOG.map((c) => [c.label.toLowerCase(), c])
);

const LEGACY_CRIME_ALIAS: Record<string, string> = {
  'high treason': 'high_treason',
  treason: 'high_treason',
  'sedition & conspiracy': 'aiding_treason',
  'plot against liege': 'plot_regicide',
  'tax evasion & embezzlement': 'crown_fisc_embezzlement',
  'tax evasion': 'peasant_tax_evasion',
  embezzlement: 'crown_fisc_embezzlement',
  'murder & bloodshed': 'premeditated_murder',
  murder: 'premeditated_murder',
  kingsblood: 'kinslaying',
  'refusal of feudal levy': 'refusing_summons',
  'refuse levy': 'refusing_summons',
  'heresy & blasphemy': 'heresy',
  heresy: 'heresy',
  'poaching & forest trespass': 'royal_forest_poaching',
  'defamation of the liege': 'lese_majeste',
  'lèse-majesté': 'lese_majeste',
  'lese majeste': 'lese_majeste',
  'illegal fortification': 'illegal_fortification',
  'private warfare': 'private_warfare',
  'foreign pension': 'foreign_pension',
  'heir abduction': 'heir_abduction',
  'succession fraud': 'succession_fraud',
  'unlawful enclosure': 'unlawful_enclosure',
  'ransom betrayal': 'ransom_betrayal',
  'banner desertion': 'banner_desertion',
  'plundering allies': 'plundering_allies',
  'unlawful dueling': 'unlawful_dueling',
  'border raiding': 'border_raiding',
  simony: 'simony',
  'usury predation': 'usury_predation',
  'false weights': 'false_weights',
  'relic forgery': 'relic_forgery',
  'seditious libel': 'seditious_libel',
  'harbor wrecking': 'harbor_wrecking',
  smuggling: 'smuggling',
  arson: 'arson',
  witchcraft: 'witchcraft',
  poaching: 'royal_forest_poaching',
  bribery: 'bribery',
  perjury: 'perjury',
  poisoning: 'poisoning',
  adultery: 'adultery',
  sorcery: 'witchcraft',
  contempt: 'contempt_of_court',
  courtship: 'courtship_offense',
  ward: 'ward_seizure',
};

export function getCrimeDefinition(idOrLabel?: string): CrimeDefinition | undefined {
  if (!idOrLabel) return undefined;
  const trimmed = idOrLabel.trim();
  const byId = CRIME_BY_ID.get(trimmed);
  if (byId) return byId;
  const lower = trimmed.toLowerCase();
  const byLabel = CRIME_BY_LABEL.get(lower);
  if (byLabel) return byLabel;
  const aliasId = LEGACY_CRIME_ALIAS[lower];
  if (aliasId) return CRIME_BY_ID.get(aliasId);
  // Fuzzy fallback
  for (const def of CRIME_CATALOG) {
    if (def.label.toLowerCase().includes(lower) || lower.includes(def.id.replace(/_/g, ' '))) {
      return def;
    }
  }
  return undefined;
}

const rulerSetCache = new WeakMap<NonNullable<WorldState['realms']>, { len: number; set: Set<string> }>();
const cmdSetCache = new WeakMap<NonNullable<WorldState['armies']>, { len: number; set: Set<string> }>();

function getRulerIdSet(realms?: WorldState['realms']): Set<string> | undefined {
  if (!realms || realms.length === 0) return undefined;
  let cached = rulerSetCache.get(realms);
  if (!cached || cached.len !== realms.length) {
    const set = new Set<string>();
    for (let i = 0; i < realms.length; i++) {
      if (realms[i].rulerId) set.add(realms[i].rulerId);
    }
    cached = { len: realms.length, set };
    rulerSetCache.set(realms, cached);
  }
  return cached.set;
}

function getCommanderIdSet(armies?: WorldState['armies']): Set<string> | undefined {
  if (!armies || armies.length === 0) return undefined;
  let cached = cmdSetCache.get(armies);
  if (!cached || cached.len !== armies.length) {
    const set = new Set<string>();
    for (let i = 0; i < armies.length; i++) {
      if (armies[i].commanderId) set.add(armies[i].commanderId!);
    }
    cached = { len: armies.length, set };
    cmdSetCache.set(armies, cached);
  }
  return cached.set;
}

export function getCharacterSocialTier(char: Character, world?: WorldState): SocialTier {
  const role = char.role;
  const tier = char.titleTier;

  if (
    tier === 'Emperor' ||
    tier === 'King' ||
    tier === 'Duke' ||
    tier === 'Count' ||
    role === 'Monarch' ||
    role === 'Consort' ||
    role === 'Crown Heir' ||
    role === 'Heir' ||
    role === 'Vassal Duke' ||
    role === 'Vassal Count' ||
    role === 'Dowager Regent' ||
    role === 'Royal Uncle' ||
    role === 'Cadet Prince' ||
    role === 'Cadet Princess' ||
    role === 'Noble Scion' ||
    Boolean(world?.realms && getRulerIdSet(world.realms)?.has(char.id))
  ) {
    return 'high_noble';
  }

  if (
    tier === 'Baron' ||
    role === 'Vassal Baron' ||
    role === 'Marshal' ||
    role === 'Court Champion' ||
    role === 'Grand Equerry' ||
    role === 'Hedge Knight' ||
    role === 'Captain of the Guard' ||
    Boolean(world?.armies && getCommanderIdSet(world.armies)?.has(char.id))
  ) {
    return 'gentry';
  }

  if (
    tier === 'Mayor' ||
    char.isMonk ||
    role === 'Lord Mayor' ||
    role === 'Portmaster' ||
    role === 'Merchant Guildmaster' ||
    role === 'Guildmaster' ||
    role === 'Steward' ||
    role === 'Spymaster' ||
    role === 'Chancellor' ||
    role === 'Court Chaplain' ||
    role === 'High Inquisitor' ||
    role === 'Court Physician' ||
    role === 'Court Antiquarian' ||
    role === 'Smuggler King' ||
    role === 'Court Noble'
  ) {
    return 'civic_clergy';
  }

  return 'commoner';
}

export function resolveCrimeIsCapital(
  def: CrimeDefinition,
  accused: Character,
  courtType: CourtJurisdiction,
  world: WorldState
): boolean {
  if (def.isCapital) return true;
  if (def.capitalIfRepeat3Plus && (accused.crimes?.length || 0) >= 3) return true;
  const accusedRealm = world.realms?.find((r) => r.id === accused.realmId);
  const justiceLaw = accusedRealm?.realmLaws?.justice || world.realmLaws?.justice;
  if (def.capitalUnderMilitaryLaw && (courtType === 'Military' || justiceLaw === 'Draconian')) {
    return true;
  }
  if (def.capitalIfEcclesiasticalOrZealous && courtType === 'Ecclesiastical') {
    return true;
  }
  if (def.capitalIfFatal && accused.role === 'Court Physician') {
    return true;
  }
  return false;
}

export function createCrimeRecord(params: {
  def: CrimeDefinition;
  accused: Character;
  evidenceStrength: EvidenceStrength;
  world: WorldState;
  victim?: Character;
  patron?: Character;
  framer?: Character;
  burgId?: string;
  courtOverride?: CourtJurisdiction;
}): CrimeRecord {
  const { def, accused, evidenceStrength, world, victim, patron, framer, burgId, courtOverride } = params;
  const offenderTier = getCharacterSocialTier(accused, world);
  const victimTier = victim ? getCharacterSocialTier(victim, world) : undefined;
  const courtType = courtOverride || def.courtType;
  const isCapital = resolveCrimeIsCapital(def, accused, courtType, world);

  return {
    id: nextDeterministicId(world, 'cr'),
    crimeId: def.id,
    label: def.label,
    gravity: def.gravity,
    isCapital,
    isKinslaying: def.isKinslaying,
    offenderTier,
    evidenceStrength,
    victimId: victim?.id,
    victimTier,
    patronId: patron?.id,
    framerId: framer?.id,
    year: world.currentYear,
    resolved: false,
    courtType,
    burgId: burgId || accused.homeBurgId || accused.heldHoldingIds?.[0],
    crimeType: def.label,
    perpetratorId: accused.id,
    monthRecorded: world.month || 1,
    discoveredById: framer?.id,
  };
}

// ============================================================================
// BOUNDED COMMONER POOL & QUARTERLY CRIME EMERGENCE + FRAMING
// ============================================================================

const COMMONER_FIRST_NAMES_M = ['Wat', 'Hob', 'Piers', 'Giles', 'Tomlin', 'Alden', 'Bram', 'Oswin', 'Hodge', 'Col'] as const;
const COMMONER_FIRST_NAMES_F = ['Meg', 'Cicely', 'Maud', 'Avice', 'Nell', 'Bess', 'Tamsin', 'Rohesia', 'Edith', 'Joan'] as const;
const COMMONER_SURNAMES = ['Miller', 'Thatcher', 'Tanner', 'Cooper', 'Fletcher', 'Carter', 'Baker', 'Smith', 'Forester', 'Reeve'] as const;

function pickDeterministic<T>(arr: readonly T[], seed: number): T {
  return arr[Math.abs(Math.floor(seed)) % arr.length] ?? arr[0];
}

/**
 * Ensures each Burg has at most 1-2 persistent named commoners/burghers (plus optional nuclear kin link),
 * or spawns a transient trial actor flagged `isTransientTrialActor` so `world.characters` never bloats.
 */
export function acquireBurgCommonerForCrime(
  burg: Burg,
  world: WorldState,
  livingInRealm: Character[],
  asTransient: boolean = false
): Character | undefined {
  const existing = livingInRealm.filter(
    (c) =>
      c.isAlive !== false &&
      !c.isImprisoned &&
      !c.isBanished &&
      getCharacterSocialTier(c, world) === 'commoner' &&
      (c.homeBurgId === burg.id || c.countyId === burg.countyId)
  );
  if (existing.length > 0) {
    return existing[Math.floor(worldRand(world, 'crime_commoner', burg.id, 'reuse') * existing.length)];
  }

  // Respect bounded commoner ceiling across the entire world so fast-forward stays crisp
  const maxPool = Math.max(40, Math.min(260, (world.burgs?.length || 20) * 2));
  let totalCommoners = 0;
  const allChars = world.characters || [];
  for (let i = 0; i < allChars.length; i++) {
    const c = allChars[i];
    if (c.isAlive !== false && getCharacterSocialTier(c, world) === 'commoner') {
      totalCommoners++;
      if (totalCommoners >= maxPool) break;
    }
  }
  if (totalCommoners >= maxPool) {
    const anyCommoner = livingInRealm.find(
      (c) => c.isAlive !== false && !c.isImprisoned && getCharacterSocialTier(c, world) === 'commoner'
    );
    if (anyCommoner) return anyCommoner;
  }

  const gender: 'male' | 'female' =
    worldRand(world, 'crime_commoner', burg.id, 'gender') < 0.65 ? 'male' : 'female';
  const seed = Math.floor(worldRand(world, 'crime_commoner', burg.id, 'seed') * 9999);
  const firstRaw =
    gender === 'male'
      ? pickDeterministic(COMMONER_FIRST_NAMES_M, seed)
      : pickDeterministic(COMMONER_FIRST_NAMES_F, seed);
  const first = firstRaw.charAt(0).toUpperCase() + firstRaw.slice(1);
  const surname = pickDeterministic(COMMONER_SURNAMES, seed * 7 + burg.population);
  const roles: Character['role'][] = ['Yeoman Miller', 'Master Artisan', 'Village Herbalist', 'Village Bailiff', 'Wandering Bard'];
  const role = pickDeterministic(roles, seed + 3);
  const id = nextDeterministicId(world, `char_cmn_${burg.id}`);

  const char: Character = {
    id,
    name: `${first} ${surname}`,
    houseName: '',
    houseMotto: 'Labor & Hearth',
    title: `${role} of ${burg.name}`,
    role,
    titleTier: 'Commoner',
    gender,
    age: 20 + (seed % 32),
    birthYear: world.currentYear - (20 + (seed % 32)),
    isAlive: true,
    realmId: burg.stateId,
    countyId: burg.countyId,
    liegeId: burg.ownerId,
    homeBurgId: burg.id,
    isNobleHouse: false,
    isTransientTrialActor: asTransient,
    baseDiplomacy: 5 + (seed % 5),
    baseMartial: 6 + (seed % 6),
    baseStewardship: 6 + (seed % 6),
    baseIntrigue: 5 + (seed % 7),
    baseLearning: 4 + (seed % 6),
    baseProwess: 6 + (seed % 7),
    personalityTraits: [seed % 2 === 0 ? 'Stubborn' : 'Greedy', seed % 3 === 0 ? 'Wrathful' : 'Diligent'],
    congenitalTraits: [],
    physicalHealthTraits: [],
    commanderTraits: [],
    lifestyleTraits: [],
    v17Traits: [seed % 2 === 0 ? 'Stubborn' : 'Greedy', seed % 3 === 0 ? 'Wrathful' : 'Diligent'],
    aiArchetype: 'Benevolent Builder',
    stress: 25,
    stressLevel: 0,
    dread: 0,
    prestige: 10,
    piety: 20,
    treasury: 6 + (seed % 18),
    ambition: 'Feed the household through winter',
    tragicFlaw: 'Desperation in lean times',
    darkSecret: 'Hid a sack of untaxed rye beneath the hearth',
    sacredOath: 'Stand by kith and kin',
    knownSecrets: [],
    hooksHeld: [],
    hooksOnMe: [],
    opinions: {},
    crimes: [],
  };

  if (!world.characters) world.characters = [];
  world.characters.push(char);
  return char;
}

/**
 * Quarterly Crime Emergence & Detection Roll (Prompt 1):
 * - Samples 3-6 crimes globally per quarter biased by live conditions (Famine, War, Embargoes, Taxes, Feuds, Traits)
 * - Allows Deceitful Spymasters / rivals to launch Frame Target plots (`isFabricated: true`)
 * - Runs Watch + Spymaster Intrigue vs Criminal Intrigue detection rolls
 * - Uncaught crimes become unsolved `[Cold Case]` entries for Spymasters to uncover later.
 */
export function stepCrimeEmergence(
  world: WorldState,
  sharedIdx?: WorldTickIndex
): { spawned: number; caught: number; coldCases: number; framed: number } {
  const idx = sharedIdx || buildWorldIndex(world);
  const realms = world.realms || [];
  if (realms.length === 0) return { spawned: 0, caught: 0, coldCases: 0, framed: 0 };

  const markets = world.economy?.burgMarkets || world.burgMarkets || {};
  const targetSampleCount = 3 + Math.floor(worldRand(world, 'crime_emerge', 'global', 'count') * 4); // 3..6 crimes globally per quarter
  let spawned = 0;
  let caught = 0;
  let coldCases = 0;
  let framed = 0;

  const isAtWarRealm = new Set<string>();
  for (const war of world.activeWars || []) {
    isAtWarRealm.add(war.attackerRealmId);
    isAtWarRealm.add(war.defenderRealmId);
  }

  for (let s = 0; s < targetSampleCount; s++) {
    const realm = realms[Math.floor(worldRand(world, 'crime_emerge', 'realm', s) * realms.length)];
    if (!realm) continue;
    const realmChars = (idx.livingByRealm.get(realm.id) || []).filter(
      (c) => c.isAlive !== false && !c.isImprisoned && !c.isBanished && c.age >= 16
    );
    const realmBurgs = idx.burgsByRealm.get(realm.id) || [];
    if (realmChars.length === 0 || realmBurgs.length === 0) continue;

    // Pick a stressed/troubled burg first if one exists
    const troubledBurg =
      realmBurgs.find((b) => b.foodSecurity === 'FAMINE' || (b.unrest || 0) >= 40 || (b.devastation || 0) >= 20) ||
      realmBurgs[Math.floor(worldRand(world, 'crime_emerge', realm.id, `burg_${s}`) * realmBurgs.length)];
    const burgMarket = markets[troubledBurg.id];
    const isFamine = troubledBurg.foodSecurity === 'FAMINE' || troubledBurg.foodSecurity === 'RATIONED' || troubledBurg.isStarving;
    const taxPolicy = realm.budget?.taxPolicy || 'Normal';
    const hasEmbargo = (realm.embargoedRealmIds?.length || 0) > 0;
    const isAtWar = isAtWarRealm.has(realm.id);
    const hasPlague = (world.epidemics || []).some((e) => e.infectedProvinceIds.includes(troubledBurg.countyId));
    const burgCell = troubledBurg.cellIndex !== undefined ? idx.cellByIndex.get(troubledBurg.cellIndex) : undefined;
    const isForest = Boolean(
      troubledBurg.tradeGood === 'Venison & Game' ||
        (burgCell && (burgCell.reliefType === 'forest' || burgCell.biome?.includes('Forest') || burgCell.biome?.includes('Taiga')))
    );

    const spymaster = realmChars.find((c) => c.role === 'Spymaster');
    const marshal = realmChars.find((c) => c.role === 'Marshal');
    const monarch = idx.charById.get(realm.rulerId);

    // Check for Frame Target plot by Deceitful Spymaster or rival
    const framers = realmChars.filter((c) => {
      const ts = collectAllCharacterTraits(c);
      return (
        c.id !== monarch?.id &&
        (c.role === 'Spymaster' || ts.includes('Deceitful') || ts.includes('Vengeful') || ts.includes('Arbitrary')) &&
        (c.baseIntrigue || 8) >= 11
      );
    });
    if (framers.length > 0 && worldRand(world, 'crime_frame', realm.id, `roll_${s}`) < 0.16) {
      const framer = framers[Math.floor(worldRand(world, 'crime_frame', realm.id, `framer_${s}`) * framers.length)];
      const frameTarget = realmChars.find(
        (c) =>
          c.id !== framer.id &&
          c.id !== monarch?.id &&
          ((framer.rivalId === c.id) || (framer.opinions?.[c.id] ?? 0) <= -20)
      );
      if (frameTarget) {
        const targetTier = getCharacterSocialTier(frameTarget, world);
        const candidates = CRIME_CATALOG.filter((cd) => cd.eligibleTiers.includes(targetTier) && cd.gravity >= 5);
        const pickedDef =
          candidates[Math.floor(worldRand(world, 'crime_frame', frameTarget.id, `def_${s}`) * candidates.length)] ||
          CRIME_BY_ID.get('treasonable_correspondence')!;
        const frameRecord = createCrimeRecord({
          def: pickedDef,
          accused: frameTarget,
          evidenceStrength: 'Fabricated',
          world,
          framer,
          burgId: troubledBurg.id,
        });
        if (!frameTarget.crimes) frameTarget.crimes = [];
        frameTarget.crimes.push(frameRecord);
        spawned++;
        caught++;
        framed++;
        continue;
      }
    }

    // Choose context-driven offender & crime
    let accused: Character | undefined;
    let crimeDef: CrimeDefinition | undefined;
    let victim: Character | undefined;
    let patron: Character | undefined;

    const triggerRoll = worldRand(world, 'crime_emerge', troubledBurg.id, `trig_${s}`);
    if (isFamine && triggerRoll < 0.45) {
      if (worldRand(world, 'crime_emerge', troubledBurg.id, `famine_${s}`) < 0.55) {
        // Commoner bread theft (only during FAMINE/RATIONED or destitute)
        accused = acquireBurgCommonerForCrime(troubledBurg, world, realmChars, true);
        crimeDef = CRIME_BY_ID.get('bread_grain_theft');
      } else {
        // Civic merchant/mayor grain hoarding
        const fallbackOwner = idx.charById.get(troubledBurg.ownerId || '');
        accused =
          realmChars.find((c) => getCharacterSocialTier(c, world) === 'civic_clergy') ||
          (fallbackOwner && (fallbackOwner.age ?? 0) >= 16 ? fallbackOwner : undefined);
        if (accused && getCharacterSocialTier(accused, world) !== 'civic_clergy') {
          accused = realmChars.find((c) => c.role === 'Steward' || c.role === 'Lord Mayor' || c.role === 'Guildmaster');
        }
        crimeDef = CRIME_BY_ID.get('grain_hoarding');
      }
    } else if ((taxPolicy === 'High' || taxPolicy === 'Extortionate') && triggerRoll < 0.38) {
      accused = acquireBurgCommonerForCrime(troubledBurg, world, realmChars, true);
      crimeDef = CRIME_BY_ID.get('peasant_tax_evasion');
    } else if (hasEmbargo && triggerRoll < 0.35) {
      accused =
        realmChars.find((c) => c.role === 'Smuggler King' || c.role === 'Portmaster' || getCharacterSocialTier(c, world) === 'civic_clergy') ||
        acquireBurgCommonerForCrime(troubledBurg, world, realmChars, true);
      crimeDef = CRIME_BY_ID.get(getCharacterSocialTier(accused!, world) === 'civic_clergy' && worldRand(world, 'crime_emerge', troubledBurg.id, `emb_${s}`) < 0.5 ? 'customs_fraud' : 'smuggling');
      patron = realmChars.find((c) => getCharacterSocialTier(c, world) === 'high_noble' && collectAllCharacterTraits(c).includes('Greedy'));
    } else if (hasPlague && triggerRoll < 0.3) {
      accused = realmChars.find((c) => c.role === 'Village Herbalist' || c.role === 'Court Physician') || acquireBurgCommonerForCrime(troubledBurg, world, realmChars, true);
      crimeDef = accused && accused.role === 'Court Physician' ? CRIME_BY_ID.get('apothecary_malpractice') : CRIME_BY_ID.get('witchcraft');
    } else if (isForest && triggerRoll < 0.25) {
      accused = acquireBurgCommonerForCrime(troubledBurg, world, realmChars, true);
      crimeDef = CRIME_BY_ID.get('royal_forest_poaching');
    } else if ((troubledBurg.unrest || 0) >= 45 && triggerRoll < 0.4) {
      accused = acquireBurgCommonerForCrime(troubledBurg, world, realmChars, true);
      crimeDef = CRIME_BY_ID.get(worldRand(world, 'crime_emerge', troubledBurg.id, `unrest_${s}`) < 0.45 ? 'arson' : 'guild_sabotage');
    } else if (isAtWar && triggerRoll < 0.35) {
      const knights = realmChars.filter((c) => getCharacterSocialTier(c, world) === 'gentry');
      if (knights.length > 0 && worldRand(world, 'crime_emerge', troubledBurg.id, `war_k_${s}`) < 0.65) {
        accused = knights[Math.floor(worldRand(world, 'crime_emerge', troubledBurg.id, `knight_${s}`) * knights.length)];
        const steelDeficit = (burgMarket?.markets?.['Steel Arms & Armor']?.stockpile || 0) <= 0.5;
        const warCrimePool = steelDeficit
          ? ['embezzling_garrison', 'plundering_allies', 'border_raiding', 'ransom_betrayal', 'mercenary_treachery']
          : ['banner_desertion', 'cowardice_desertion', 'unlawful_dueling', 'plundering_allies', 'border_raiding', 'ransom_betrayal'];
        const pickedWarId = warCrimePool[Math.floor(worldRand(world, 'crime_emerge', troubledBurg.id, `wcp_${s}`) * warCrimePool.length)];
        crimeDef = CRIME_BY_ID.get(pickedWarId);
      } else {
        accused = acquireBurgCommonerForCrime(troubledBurg, world, realmChars, true);
        crimeDef = CRIME_BY_ID.get(worldRand(world, 'crime_emerge', troubledBurg.id, `war_c_${s}`) < 0.5 ? 'grave_robbing' : 'corpse_desecration');
      }
    } else {
      // Trait & grudge-driven crime across nobles, clergy, gentry, or commoners
      const criminalCandidates = realmChars.filter((c) => {
        const ts = collectAllCharacterTraits(c);
        return (
          ts.includes('Greedy') ||
          ts.includes('Sadistic') ||
          ts.includes('Wrathful') ||
          ts.includes('Deceitful') ||
          ts.includes('Vengeful') ||
          ts.includes('Drunkard') ||
          ts.includes('Cynical') ||
          ts.includes('Arbitrary') ||
          Boolean(c.rivalId)
        );
      });
      accused =
        criminalCandidates.length > 0
          ? criminalCandidates[Math.floor(worldRand(world, 'crime_emerge', realm.id, `acc_c_${s}`) * criminalCandidates.length)]
          : realmChars[Math.floor(worldRand(world, 'crime_emerge', realm.id, `acc_r_${s}`) * realmChars.length)];

      if (accused) {
        const tier = getCharacterSocialTier(accused, world);
        const ts = collectAllCharacterTraits(accused);
        const hasMercury = (burgMarket?.markets?.['Alchemical Mercury']?.stockpile || 0) > 0;
        const hasTavern = Boolean(troubledBurg.taverns && troubledBurg.taverns.length > 0);
        const eligible = CRIME_CATALOG.filter((cd) => {
          if (!cd.eligibleTiers.includes(tier)) return false;
          if (cd.id === 'bread_grain_theft' && !isFamine && (accused!.treasury || 0) >= 5) return false;
          if (cd.id === 'grain_hoarding' && troubledBurg.foodSecurity !== 'FAMINE' && troubledBurg.foodSecurity !== 'RATIONED') return false;
          if (cd.id === 'peasant_tax_evasion' && taxPolicy !== 'High' && taxPolicy !== 'Extortionate') return false;
          if (cd.id === 'royal_forest_poaching' && !isForest) return false;
          return true;
        });
        // Bias selection by traits & live local triggers (broad, balanced pool instead of defaulting to embezzlement)
        const pickFromIds = (ids: readonly string[], tag: string) => {
          const valid = ids.map((id) => CRIME_BY_ID.get(id)).filter((d): d is CrimeDefinition => Boolean(d && d.eligibleTiers.includes(tier)));
          if (valid.length === 0) return undefined;
          return valid[Math.floor(worldRand(world, 'crime_trait', accused!.id, `${tag}_${s}`) * valid.length)];
        };
        if ((ts.includes('Deceitful') || hasMercury) && (accused.baseIntrigue || 8) >= 12 && worldRand(world, 'crime_trait', accused.id, `poison_${s}`) < (hasMercury ? 0.30 : 0.18)) {
          crimeDef = CRIME_BY_ID.get('poisoning');
        } else if ((ts.includes('Sadistic') || ts.includes('Wrathful')) && accused.rivalId && worldRand(world, 'crime_trait', accused.id, `rival_${s}`) < 0.25) {
          const riv = idx.charById.get(accused.rivalId);
          if (riv && riv.isAlive && riv.realmId === realm.id && (riv.age ?? 0) >= 16) {
            victim = riv;
            const isKin =
              (accused.houseName && riv.houseName && accused.houseName === riv.houseName) ||
              accused.spouseId === riv.id ||
              accused.knownFatherId === riv.id ||
              riv.knownFatherId === accused.id;
            crimeDef = CRIME_BY_ID.get(isKin ? 'kinslaying' : 'premeditated_murder');
          }
        } else if ((ts.includes('Drunkard') || (hasTavern && ts.includes('Wrathful'))) && worldRand(world, 'crime_trait', accused.id, `mansl_${s}`) < 0.28) {
          crimeDef = pickFromIds(['manslaughter', 'unlawful_dueling', 'monastic_scandal', 'lese_majeste'], 'drunk');
        } else if (ts.includes('Ambitious') && worldRand(world, 'crime_trait', accused.id, `amb_${s}`) < 0.34) {
          crimeDef = pickFromIds(['illegal_fortification', 'succession_fraud', 'private_warfare', 'foreign_pension', 'lese_majeste', 'heir_abduction'], 'amb_p');
        } else if ((ts.includes('Wrathful') || ts.includes('Arrogant')) && worldRand(world, 'crime_trait', accused.id, `wrath_${s}`) < 0.32) {
          crimeDef = pickFromIds(['unlawful_dueling', 'border_raiding', 'private_warfare', 'lese_majeste', 'plundering_allies', 'seditious_libel'], 'wrath_p');
        } else if (ts.includes('Deceitful') && worldRand(world, 'crime_trait', accused.id, `dec_${s}`) < 0.34) {
          crimeDef = pickFromIds(['foreign_pension', 'succession_fraud', 'mercenary_treachery', 'relic_forgery', 'false_weights', 'counterfeiting_script', 'seditious_libel'], 'dec_p');
        } else if (ts.includes('Cynical') && worldRand(world, 'crime_trait', accused.id, `heresy_${s}`) < 0.30) {
          crimeDef = pickFromIds(['heresy', 'blasphemy', 'simony', 'relic_forgery', 'corpse_desecration'], 'cyn_p');
        } else if (ts.includes('Lustful') && worldRand(world, 'crime_trait', accused.id, `lust_${s}`) < 0.28) {
          crimeDef = pickFromIds(['monastic_scandal', 'vow_breach', 'heir_abduction'], 'lust_p');
        } else if ((ts.includes('Arbitrary') || ts.includes('Callous')) && worldRand(world, 'crime_trait', accused.id, `arb_${s}`) < 0.30) {
          crimeDef = pickFromIds(['unlawful_enclosure', 'usury_predation', 'bridge_toll_fraud', 'harbor_wrecking', 'well_poisoning'], 'arb_p');
        } else if (ts.includes('Greedy') && worldRand(world, 'crime_trait', accused.id, `greedy_${s}`) < 0.34) {
          crimeDef = pickFromIds(
            ['unlawful_enclosure', 'usury_predation', 'foreign_pension', 'customs_fraud', 'ransom_betrayal', 'simony', 'false_weights', 'harbor_wrecking', 'counterfeiting_script', 'bribery', 'bridge_toll_fraud', 'crown_fisc_embezzlement'],
            'greedy_p'
          );
        }

        if (!crimeDef && eligible.length > 0) {
          if (getDepthFlag(world, 'affordance_generator') === 'LIVE') {
            const slotKeys = Object.keys(troubledBurg.buildingSlots || {}).filter(
              (k) => (troubledBurg.buildingSlots?.[k]?.level || 0) > 0
            );
            const hasMint = slotKeys.some((k) => /mint|bank/i.test(k));
            const hasScriptorium = slotKeys.some((k) => /scriptor|chancery|university|archive/i.test(k));
            const hasHarbor = slotKeys.some((k) => /harbor|jetty|shipyard|customs/i.test(k));
            const weighted = eligible.filter(
              (cd) =>
                (hasMint && cd.id === 'mint_clipping') ||
                (hasScriptorium && (cd.id === 'forging_merchant_bills' || cd.id === 'usurpation')) ||
                (hasHarbor && (cd.id === 'customs_fraud' || cd.id === 'smuggling'))
            );
            const activePool = weighted.length > 0 ? weighted : eligible;
            crimeDef = activePool[Math.floor(worldRand(world, 'crime_emerge', accused.id, `aff_${s}`) * activePool.length)];
          } else {
            crimeDef = eligible[Math.floor(worldRand(world, 'crime_emerge', accused.id, `elig_${s}`) * eligible.length)];
          }
        }
      }
    }

    if (!accused || (accused.age ?? 0) < 16 || !crimeDef) continue;

    // Assign a realistic victim when hasVictim is true (or Crown embezzlement against local monarch)
    if ((crimeDef.id === 'crown_fisc_embezzlement' || crimeDef.id === 'crown_embezzlement') && monarch && monarch.id !== accused.id) {
      victim = monarch;
    } else if (crimeDef.hasVictim && !victim) {
      if (crimeDef.isKinslaying) {
        const kin = realmChars.find(
          (c) =>
            c.id !== accused!.id &&
            c.isAlive &&
            (c.age ?? 0) >= 16 &&
            (c.id === accused!.spouseId ||
              c.id === accused!.knownFatherId ||
              c.id === accused!.motherId ||
              (Boolean(accused!.houseName) && c.houseName === accused!.houseName))
        );
        victim = kin;
        if (!victim) {
          crimeDef = CRIME_BY_ID.get('premeditated_murder') || crimeDef;
        }
      }
      if (!victim) {
        const openFatalVictimIds = new Set<string>();
        for (const ch of realmChars) {
          for (const cr of ch.crimes || []) {
            if (!cr.resolved && cr.victimId && (cr.isCapital || (cr.gravity ?? 0) >= 9)) {
              openFatalVictimIds.add(cr.victimId);
            }
          }
        }
        const pool = realmChars.filter(
          (c) =>
            c.id !== accused!.id &&
            c.isAlive &&
            (c.age ?? 0) >= 16 &&
            !openFatalVictimIds.has(c.id)
        );
        victim = pool.length > 0 ? pool[Math.floor(worldRand(world, 'crime_victim', accused.id, `v_${s}`) * pool.length)] : undefined;
      }
    }

    // Avoid duplicating identical unresolved crime in the same year
    if ((accused.crimes || []).some((cr) => !cr.resolved && cr.crimeId === crimeDef!.id)) continue;

    // Detection Roll: (Burg Watch + Spymaster Intrigue) vs (Criminal Intrigue)
    const watchScore =
      8 +
      Math.min(8, Math.floor((troubledBurg.garrisonCount || 60) / 35)) +
      (marshal ? Math.floor((marshal.baseMartial || 8) * 0.25) : 0) +
      (spymaster ? Math.floor((spymaster.baseIntrigue || 8) * 0.55) : 2) +
      ((troubledBurg.unrest || 0) >= 60 ? -2 : 0);
    const criminalSneak = 6 + (accused.baseIntrigue || 7) + (collectAllCharacterTraits(accused).includes('Deceitful') ? 3 : 0);
    const detectRoll = Math.floor(worldRand(world, 'crime_detect', accused.id, `det_${s}`) * 12) + 2 + (watchScore - criminalSneak);

    if (detectRoll >= 10) {
      const evidenceStrength: EvidenceStrength = detectRoll >= 16 ? 'Proven' : 'Circumstantial';
      const rec = createCrimeRecord({
        def: crimeDef,
        accused,
        evidenceStrength,
        world,
        victim,
        patron,
        burgId: troubledBurg.id,
      });
      if (!accused.crimes) accused.crimes = [];
      accused.crimes.push(rec);
      spawned++;
      caught++;
    } else {
      // Uncaught: record unsolved cold case in knownSecrets for Spymasters to uncover months later
      const secretTag = `[Cold Case:${crimeDef.id}] Unsolved ${crimeDef.label} in ${troubledBurg.name} (Yr ${world.currentYear})`;
      if (!accused.knownSecrets) accused.knownSecrets = [];
      if (accused.knownSecrets.length < 6 && !accused.knownSecrets.some((sk) => sk.includes(crimeDef!.id))) {
        accused.knownSecrets.push(secretTag);
      }
      spawned++;
      coldCases++;
    }
  }

  return { spawned, caught, coldCases, framed };
}
