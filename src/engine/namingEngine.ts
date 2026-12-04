import { PRNG } from '../utils/proceduralNoise';

export type CulturalLinguisticFamily =
  | 'valorian'
  | 'skaldic'
  | 'qadiri'
  | 'sylvathi'
  | 'kharaz'
  | 'byzantion'
  | 'steppic'
  | 'ostlandic'
  | 'iberan'
  | 'maritime';

export const CULTURAL_LINGUISTIC_FAMILIES: readonly CulturalLinguisticFamily[] = [
  'valorian',
  'skaldic',
  'qadiri',
  'sylvathi',
  'kharaz',
  'byzantion',
  'steppic',
  'ostlandic',
  'iberan',
  'maritime',
] as const;

export const DEFAULT_MAX_TWO_CONSONANT_RATIO = 0.2;

const FAMILY_DISPLAY_LABELS: Record<CulturalLinguisticFamily, string> = {
  valorian: 'Valorian (Imperial & Feudal)',
  skaldic: 'Skaldic (Nordic & Fjord)',
  qadiri: 'Qadiri (Oasis & Caliphate)',
  sylvathi: 'Sylvathi (Sylvan & Brythonic)',
  kharaz: 'Kharaz (Mountain & Forge-Clan)',
  byzantion: 'Byzantion (Hellenic & Archonate)',
  steppic: 'Steppic (Nomadic & Ordu)',
  ostlandic: 'Ostlandic (Slavic & Boyar)',
  iberan: 'Iberan (Castellan & Sierra)',
  maritime: 'Maritime (Thalassocracy & Lagoon)',
};

export function getLinguisticFamilyLabel(family: CulturalLinguisticFamily): string {
  return FAMILY_DISPLAY_LABELS[family] || FAMILY_DISPLAY_LABELS.valorian;
}

interface PersonalNameStyle {
  maleOnsets: string[];
  maleMiddles: string[];
  maleEndings: string[];
  femaleOnsets: string[];
  femaleMiddles: string[];
  femaleEndings: string[];
}

interface PhoneticGrammar extends PersonalNameStyle {
  // Optional cohesive sub-styles for personal names (prevents cross-register clashes)
  subStyles?: PersonalNameStyle[];
  // Noble house patterns
  housePrefixes: string[];
  houseSuffixes: string[];
  housePrefixParticle?: string; // e.g. 'Al-' or 'de '
  houseParticleStems?: string[];
  // Place / settlement / realm patterns
  placeOnsets: string[];
  placeMiddles: string[];
  placeEndings: string[];
  compoundRoots: string[];
  compoundSuffixes: string[];
  coastalSuffixes: string[];
  mountainSuffixes: string[];
  forestSuffixes: string[];
  realmEndings: string[];
}

const GRAMMARS: Record<CulturalLinguisticFamily, PhoneticGrammar> = {
  valorian: {
    maleOnsets: ['Val', 'Cas', 'Luc', 'Mar', 'Jul', 'Aur', 'Flor', 'Cor', 'Lor', 'Had', 'Oct', 'Seb', 'Rom', 'Claud', 'Fab', 'Max', 'Silv', 'Cael', 'Dom', 'Adr'],
    maleMiddles: ['er', 'ar', 'or', 'an', 'el', 'is', 'ol'],
    maleEndings: ['ian', 'ius', 'us', 'an', 'en', 'on', 'or', 'ic', 'as', 'el', 'ar'],
    femaleOnsets: ['Aur', 'Val', 'Clar', 'Luc', 'Cel', 'Viv', 'Jul', 'Mir', 'Ser', 'Lyr', 'Ros', 'Cam', 'Silv', 'Cor', 'Flav', 'Sab', 'Marc', 'Em', 'Hel', 'Oph'],
    femaleMiddles: ['el', 'er', 'an', 'ar', 'in', 'is', 'or'],
    femaleEndings: ['a', 'ia', 'ina', 'elle', 'ette', 'ara', 'ora', 'ene', 'isa', 'is', 'ea'],
    subStyles: [
      {
        // High Imperial / Chivalric Latinate
        maleOnsets: ['Val', 'Cas', 'Luc', 'Mar', 'Jul', 'Aur', 'Flor', 'Cor', 'Lor', 'Had', 'Oct', 'Seb', 'Rom', 'Claud', 'Fab', 'Max', 'Silv', 'Cael', 'Dom', 'Adr'],
        maleMiddles: ['er', 'ar', 'or', 'an', 'el', 'is', 'ol'],
        maleEndings: ['ian', 'ius', 'us', 'an', 'en', 'on', 'or', 'ic', 'as', 'el', 'ar'],
        femaleOnsets: ['Aur', 'Val', 'Clar', 'Luc', 'Cel', 'Viv', 'Jul', 'Mir', 'Ser', 'Lyr', 'Ros', 'Cam', 'Silv', 'Cor', 'Flav', 'Sab', 'Marc', 'Em', 'Hel', 'Oph'],
        femaleMiddles: ['el', 'er', 'an', 'ar', 'in', 'is', 'or'],
        femaleEndings: ['a', 'ia', 'ina', 'elle', 'ette', 'ara', 'ora', 'ene', 'isa', 'is', 'ea'],
      },
      {
        // Feudal / Arthurian
        maleOnsets: ['Al', 'Edm', 'God', 'Bald', 'Gar', 'Row', 'Ced', 'Osw', 'Bram', 'Ber', 'Rod', 'Leo', 'Theo', 'Reyn', 'Gerv', 'Trist', 'Perc', 'Lan', 'Hugh', 'Wul', 'Ken', 'Har', 'Evr'],
        maleMiddles: ['er', 'en', 'ar', 'al', 'or', 'em'],
        maleEndings: ['ric', 'win', 'frey', 'ard', 'und', 'mund', 'ald', 'an', 'en', 'on', 'bert', 'hart', 'mont', 'stan'],
        femaleOnsets: ['El', 'Gwen', 'Adel', 'Hel', 'Is', 'Ros', 'Alis', 'Mat', 'Ev', 'Syb', 'Marg', 'Emm', 'Am', 'Cat', 'Cec', 'Jul', 'Clar', 'Viv', 'Beat', 'Isol'],
        femaleMiddles: ['el', 'en', 'ar', 'al', 'or', 'in'],
        femaleEndings: ['a', 'lyn', 'ith', 'ice', 'ette', 'elle', 'ine', 'anne', 'ilde', 'ona', 'ora', 'ara', 'ena'],
      },
    ],
    housePrefixes: ['Val', 'Mont', 'Bel', 'Cor', 'Aur', 'Lor', 'Mar', 'Ver', 'Sol', 'Dor', 'Ash', 'Thorn', 'Hart', 'Bram', 'Crest', 'High', 'Raven', 'Gild', 'Silver', 'Iron', 'Oak', 'Stone', 'Grey', 'Fair', 'Dawn', 'Vane', 'Clare', 'Hawk', 'Stag', 'Rose', 'Beau', 'Lang'],
    houseSuffixes: ['mont', 'fort', 'gard', 'crest', 'ward', 'mere', 'vale', 'hart', 'spire', 'croft', 'ley', 'ford', 'wood', 'moor', 'well', 'wick', 'gate', 'hall', 'brook', 'ridge', 'holm', 'helm', 'born', 'stone'],
    placeOnsets: ['Val', 'Cor', 'Mont', 'Bel', 'Cast', 'Aur', 'Sol', 'Clar', 'Mar', 'Ver', 'Dor', 'Lor', 'Roch', 'Cal', 'Fau', 'Ser', 'Taur', 'Al', 'Brin', 'Cael', 'Edr', 'Gal', 'Lir', 'Nor', 'Ost', 'Pel', 'Riv', 'Tal', 'Ald', 'Bram', 'Dun', 'Est', 'Fen', 'Hen', 'Ken', 'Mal', 'Pen', 'Win'],
    placeMiddles: ['en', 'ar', 'or', 'al', 'is', 'er', 'an', 'el', 'ol', 'in', 'et'],
    placeEndings: ['ia', 'or', 'on', 'um', 'is', 'en', 'as', 'ar', 'el', 'os', 'a', 'ham', 'bury', 'wick', 'ford'],
    compoundRoots: ['Amber', 'Alder', 'Ash', 'Bell', 'Birch', 'Briar', 'Cairn', 'Cedar', 'Cinder', 'Copper', 'Crown', 'Dawn', 'Dusk', 'Elder', 'Elm', 'Fawn', 'Fern', 'Flint', 'Gale', 'Gild', 'Grey', 'Hart', 'Hawk', 'Hazel', 'Hollow', 'Ivory', 'Lark', 'Laurel', 'Linden', 'Mist', 'Moss', 'Ochre', 'Pine', 'Red', 'Reed', 'Roan', 'Rose', 'Rowan', 'Sable', 'Sage', 'Shale', 'Stag', 'Swan', 'Thorn', 'White', 'Willow', 'Wren', 'Yew', 'Silver', 'Iron', 'Fair', 'Oak', 'Stone'],
    compoundSuffixes: ['ford', 'burg', 'haven', 'spire', 'vale', 'cross', 'watch', 'hall', 'keep', 'wick', 'dell', 'holm', 'glen', 'reach', 'stead', 'crest', 'gate', 'hurst', 'leigh', 'mere', 'moor', 'ridge', 'shire', 'ton', 'well', 'wood', 'worth'],
    coastalSuffixes: ['port', 'bay', 'haven', 'cove', 'quay', 'mouth', 'point', 'strand', 'tide', 'wharf', 'head', 'ness'],
    mountainSuffixes: ['crag', 'peak', 'tor', 'pass', 'hold', 'eyrie', 'cairn', 'cliff', 'ridge', 'spire', 'scar', 'fell', 'watch'],
    forestSuffixes: ['wood', 'glade', 'grove', 'hurst', 'holt', 'shaw', 'bough', 'frith', 'copse', 'chase', 'lea'],
    realmEndings: ['ia', 'land', 'mark', 'reach', 'gard', 'or', 'ea', 'aine', 'oria', 'en', 'mont', 'vale', 'shire'],
  },
  skaldic: {
    maleOnsets: ['Rag', 'Tor', 'Bjor', 'Eir', 'Sig', 'Hal', 'Sven', 'Ulf', 'Ivar', 'Styr', 'Har', 'Knut', 'Leif', 'Olav', 'Skal', 'Gunn', 'Jor', 'Sten', 'Vig', 'Asg', 'Dag', 'Frey', 'Grim', 'Hak', 'Magn', 'Orm', 'Rolf', 'Arn', 'Bal', 'Egil', 'Fin', 'Geir', 'Hjal', 'Ket', 'Odd', 'Snor', 'Thor', 'Tryg'],
    maleMiddles: ['ar', 'or', 'ur', 'en', 'al', 'ir', 'an', 'ol'],
    maleEndings: ['stein', 'orn', 'ik', 'urd', 'var', 'gar', 'ald', 'ulf', 'rik', 'en', 'mund', 'son', 'brand', 'dir', 'grim', 'vald', 'olf', 'mar', 'sten', 'fast', 'ar'],
    femaleOnsets: ['Ast', 'Frey', 'Sig', 'Hil', 'Ing', 'Thyr', 'Bryn', 'Gud', 'Gunn', 'Siv', 'Run', 'Helg', 'Skad', 'Alv', 'Dag', 'Eir', 'Frid', 'Hall', 'Jor', 'Kar', 'Liv', 'Nan', 'Rag', 'Solv', 'Tov', 'Unn', 'Vig', 'Ber', 'Dis', 'Gyd', 'Ida', 'Thor', 'Ulf'],
    femaleMiddles: ['a', 'i', 'e', 'ar', 'or', 'ul', 'en'],
    femaleEndings: ['id', 'a', 'da', 'sa', 'rid', 'hild', 'run', 'dis', 'gerd', 'veig', 'borg', 'ny', 'la', 'vor', 'lin', 'unn', 'frid', 'heid'],
    housePrefixes: ['Frost', 'Storm', 'Raven', 'Wolf', 'Sea', 'Rime', 'Ice', 'Skald', 'Fjord', 'Gale', 'Bear', 'Elk', 'Whale', 'Ash', 'Drift', 'Crag', 'Skjold', 'Flint', 'Nord', 'Sleet', 'Tide', 'Wyrm', 'Oar', 'Keel', 'Fang', 'Snow', 'Iron', 'Pine', 'Swan', 'Boar', 'Rune', 'Hail', 'Thane', 'Amber'],
    houseSuffixes: ['fang', 'scar', 'born', 'axe', 'shield', 'helm', 'claw', 'heart', 'blood', 'spear', 'bane', 'ward', 'son', 'fell', 'vik', 'mark', 'hold', 'crest', 'grim', 'keel', 'blade', 'horn', 'watch'],
    placeOnsets: ['Skal', 'Fjor', 'Hrim', 'Norr', 'Valk', 'Sval', 'Kald', 'Drak', 'Jot', 'Bryn', 'Gunn', 'Hauk', 'Is', 'Krak', 'Lof', 'Mjol', 'Ostr', 'Ragn', 'Skag', 'Torv', 'Ulv', 'Vind', 'Ymir', 'Asg', 'Berg', 'Dyr', 'Eik', 'Glim', 'Hval', 'Kjol', 'Alf', 'Bir', 'Eid', 'Foss', 'Grim', 'Hov', 'Lind', 'Mid', 'Nid', 'Rost', 'Skir', 'Trond'],
    placeMiddles: ['a', 'o', 'e', 'i', 'u', 'ar', 'or', 'en', 'al'],
    placeEndings: ['vik', 'fjord', 'heim', 'gard', 'nes', 'dal', 'holm', 'stad', 'mark', 'berg', 'sund', 'by', 'ey', 'vann', 'fell', 'havn', 'foss', 'borg'],
    compoundRoots: ['Frost', 'Rime', 'Drift', 'Gale', 'Pine', 'Wolf', 'Bear', 'Elk', 'Whale', 'Seal', 'Raven', 'Oar', 'Keel', 'Sleet', 'Crag', 'Slate', 'Birch', 'Alder', 'Mist', 'Storm', 'Tide', 'Cold', 'White', 'Grey', 'Nord', 'Skald', 'Amber', 'Swan', 'Silver', 'Iron', 'Flint', 'Moss', 'Sea'],
    compoundSuffixes: ['vik', 'heim', 'gard', 'dal', 'holm', 'stad', 'by', 'nes', 'mark', 'fell', 'watch', 'haven', 'hold', 'stead', 'cross', 'borg', 'havn', 'torg'],
    coastalSuffixes: ['vik', 'fjord', 'sund', 'nes', 'haven', 'port', 'strand', 'ey', 'holm', 'cove', 'quay', 'havn', 'sound'],
    mountainSuffixes: ['fell', 'berg', 'crag', 'tind', 'horn', 'pass', 'peak', 'scar', 'hold', 'kamm', 'ridge'],
    forestSuffixes: ['skov', 'holt', 'wood', 'grove', 'glade', 'hurst', 'lund'],
    realmEndings: ['mark', 'land', 'heim', 'gard', 'rike', 'vik', 'fjord', 'dal', 'var', 'trond'],
  },
  qadiri: {
    maleOnsets: ['Tar', 'Mal', 'Ziy', 'Sul', 'Far', 'Rash', 'Har', 'Niz', 'Ibr', 'Sel', 'Qad', 'Zam', 'Jaf', 'Hak', 'Kar', 'Nas', 'Om', 'Raf', 'Sal', 'Waz', 'Yus', 'Zah', 'Am', 'Bas', 'Daw', 'Fad', 'Ghal', 'Ham', 'Az', 'Bar', 'Fais', 'Ghaz', 'Hish', 'Idr', 'Khal', 'Marw', 'Mun', 'Shaf', 'Wal'],
    maleMiddles: ['a', 'i', 'u', 'ar', 'al', 'im', 'an', 'ir', 'az'],
    maleEndings: ['iq', 'ik', 'ad', 'an', 'id', 'un', 'ar', 'im', 'ur', 'is', 'eem', 'ah', 'ir', 'al', 'ud', 'in', 'ib', 'am', 'uf', 'ith'],
    femaleOnsets: ['Sor', 'Yas', 'Fat', 'Lay', 'Zah', 'Sam', 'Noor', 'Am', 'Ran', 'Dal', 'Az', 'Far', 'Hab', 'Jam', 'Kal', 'Lub', 'Mar', 'Nad', 'Qam', 'Saf', 'Tah', 'Waf', 'Zay', 'Lat', 'Mun', 'Naf', 'Sal', 'Shad', 'Zul', 'Aish', 'Bas', 'Dun', 'Hal', 'Khad', 'Lail', 'Nis', 'Suh'],
    femaleMiddles: ['a', 'i', 'ay', 'ir', 'al', 'an', 'im', 'ur'],
    femaleEndings: ['a', 'ya', 'in', 'ah', 'ra', 'ia', 'een', 'ila', 'ima', 'iya', 'an', 'isa', 'ida', 'aya', 'min', 'ma', 'yam'],
    housePrefixes: ['Miraj', 'Sina', 'Rashid', 'Mansur', 'Qadir', 'Zahir', 'Kamil', 'Nasir', 'Farid', 'Tariq', 'Hakim', 'Jafar', 'Karim', 'Latif', 'Majid', 'Nadir', 'Qasim', 'Rafiq', 'Sadiq', 'Tahir', 'Wahid', 'Yasin', 'Zafar', 'Dune', 'Sun', 'Oasis', 'Star', 'Badr', 'Fajr', 'Hilal', 'Murad', 'Sabr', 'Gold'],
    houseSuffixes: ['veil', 'guard', 'crest', 'spire', 'well', 'star', 'sand', 'wind', 'shade', 'sun', 'moon', 'palm', 'ridge', 'gate', 'pearl', 'lamp', 'hawk'],
    housePrefixParticle: 'Al-',
    houseParticleStems: ['Mansur', 'Rashid', 'Qadir', 'Zahir', 'Kamil', 'Nasir', 'Farid', 'Tariq', 'Hakim', 'Jafar', 'Karim', 'Latif', 'Majid', 'Nadir', 'Qasim', 'Rafiq', 'Sadiq', 'Tahir', 'Wahid', 'Yasin', 'Zafar', 'Badr', 'Murad', 'Aziz', 'Harith', 'Ziyad', 'Marwan', 'Hamid', 'Ghalib', 'Salim', 'Walid', 'Fadil', 'Khatib', 'Sharik'],
    placeOnsets: ['Qad', 'Zir', 'Mar', 'Sam', 'Tar', 'Kar', 'Nas', 'Shab', 'Dar', 'Khaz', 'Mahr', 'Sab', 'Tad', 'Wad', 'Zah', 'Bahr', 'Fay', 'Ghad', 'Hadr', 'Jaz', 'Kuf', 'Mad', 'Naf', 'Qasr', 'Riy', 'Suf', 'Tab', 'Yab', 'Zuf', 'Bagh', 'Basr', 'Dam', 'Fust', 'Harr', 'Jidd', 'Khor', 'Mek', 'Nish', 'Qair', 'Shir', 'Zab'],
    placeMiddles: ['a', 'i', 'u', 'ar', 'al', 'an', 'ir', 'ay', 'as', 'ad'],
    placeEndings: ['a', 'ah', 'an', 'ar', 'at', 'id', 'in', 'ir', 'iya', 'un', 'ur', 'abad', 'qasr', 'ayn', 'stan', 'pur', 'iyya'],
    compoundRoots: ['Amber', 'Saffron', 'Dune', 'Oasis', 'Palm', 'Mirage', 'Star', 'Sun', 'Ochre', 'Sand', 'Salt', 'Spice', 'Silk', 'Myrrh', 'Falcon', 'Jackal', 'Onyx', 'Topaz', 'Copper', 'Brass', 'Shade', 'Well', 'Spring', 'Mesa', 'Red', 'Pearl', 'Ivory', 'Cedar', 'Jasper'],
    compoundSuffixes: ['wells', 'oasis', 'spire', 'gate', 'qasr', 'shade', 'haven', 'cross', 'watch', 'reach', 'court', 'market', 'hold', 'bazaar'],
    coastalSuffixes: ['port', 'harbor', 'bay', 'bandar', 'cove', 'quay', 'point', 'strand', 'pearl', 'marsa'],
    mountainSuffixes: ['jabal', 'crag', 'pass', 'peak', 'mesa', 'canyon', 'ridge', 'tor', 'kala'],
    forestSuffixes: ['palm', 'grove', 'garden', 'oasis', 'shade', 'glade', 'bustan'],
    realmEndings: ['a', 'ia', 'istan', 'at', 'an', 'ar', 'iya', 'ah', 'abad', 'al'],
  },
  sylvathi: {
    maleOnsets: ['Cael', 'Fael', 'Aer', 'Silv', 'Bran', 'Row', 'Eam', 'Gar', 'Kael', 'Ther', 'Lir', 'Or', 'Tad', 'Corm', 'Dair', 'Fin', 'Gwyn', 'Ior', 'Lor', 'Mael', 'Nial', 'Ois', 'Rian', 'Sor', 'Tal', 'Vael', 'Bryn', 'Cian', 'Darr', 'Ail', 'Cad', 'Con', 'Decl', 'Ferg', 'Geth', 'Ow'],
    maleMiddles: ['a', 'e', 'i', 'o', 'an', 'ar', 'el', 'or', 'al'],
    maleEndings: ['um', 'an', 'on', 'oc', 'en', 'in', 'ach', 'yr', 'yn', 'eth', 'ir', 'orn', 'as', 'iel', 'aid', 'wyn', 'wen', 'ac'],
    femaleOnsets: ['Maev', 'Rhian', 'Mor', 'Elow', 'Niam', 'Bri', 'Lyr', 'Fion', 'Syl', 'Ais', 'Bron', 'Ciar', 'Deir', 'Eil', 'Fael', 'Gwen', 'Iol', 'Keir', 'Lian', 'Mair', 'Orl', 'Rois', 'Tam', 'Ygr', 'Cer', 'Elv', 'Luth', 'Vael', 'Ari', 'Catr', 'En', 'Mab', 'Ser', 'Teg'],
    femaleMiddles: ['a', 'e', 'i', 'ia', 'el', 'en', 'an', 'ir', 'or'],
    femaleEndings: ['e', 'a', 'en', 'an', 'yn', 'ia', 'ith', 'wen', 'lin', 'na', 'ra', 'is', 'eth', 'ara', 'wyn', 'id', 'elle', 'in'],
    housePrefixes: ['Willow', 'Green', 'Oak', 'Briar', 'Deep', 'Thorn', 'Moon', 'Fern', 'Moss', 'Alder', 'Rowan', 'Birch', 'Aspen', 'Cedar', 'Elm', 'Hazel', 'Ivy', 'Linden', 'Maple', 'Pine', 'Yew', 'Dew', 'Mist', 'Shade', 'Leaf', 'Bough', 'Stag', 'Wren', 'Owl', 'Silver', 'Star', 'Glen', 'Swan', 'Reed', 'Brook', 'Clover'],
    houseSuffixes: ['brow', 'mantle', 'shield', 'wood', 'root', 'vale', 'bough', 'leaf', 'grove', 'song', 'glen', 'brook', 'fern', 'moss', 'thorn', 'bloom', 'shade', 'ward', 'crest', 'hart', 'well', 'pool', 'mere', 'bower'],
    placeOnsets: ['Syl', 'Ael', 'Bri', 'Cael', 'Dor', 'Eir', 'Fael', 'Glyn', 'Hyr', 'Ily', 'Kael', 'Lir', 'Mael', 'Nym', 'Oir', 'Pry', 'Rhi', 'Syr', 'Tir', 'Vael', 'Wyn', 'Yew', 'Arb', 'Bryn', 'Caer', 'Dun', 'Gwen', 'Llan', 'Rath', 'Tor', 'Aber', 'Ard', 'Carn', 'Glan', 'Kil', 'Nant', 'Pen', 'Tref'],
    placeMiddles: ['a', 'e', 'i', 'o', 'ae', 'an', 'el', 'ir', 'or', 'yn'],
    placeEndings: ['is', 'en', 'ar', 'on', 'yr', 'ael', 'yn', 'eth', 'or', 'ia', 'ell', 'an', 'och', 'wy', 'glas', 'more', 'wen', 'coed'],
    compoundRoots: ['Willow', 'Oak', 'Briar', 'Thorn', 'Fern', 'Moss', 'Alder', 'Rowan', 'Birch', 'Aspen', 'Cedar', 'Elm', 'Hazel', 'Ivy', 'Linden', 'Maple', 'Pine', 'Yew', 'Dew', 'Mist', 'Moon', 'Star', 'Silver', 'Green', 'Amber', 'Stag', 'Fawn', 'Wren', 'Owl', 'Brook', 'Clover', 'Lark', 'Reed', 'Fox'],
    compoundSuffixes: ['glade', 'grove', 'glen', 'vale', 'brook', 'hollow', 'wood', 'holt', 'bower', 'dell', 'mere', 'ford', 'haven', 'reach', 'watch', 'spire', 'green', 'pool', 'cairn'],
    coastalSuffixes: ['cove', 'bay', 'haven', 'strand', 'mouth', 'point', 'tide', 'port', 'isle', 'loch', 'sound'],
    mountainSuffixes: ['tor', 'crag', 'ridge', 'peak', 'cairn', 'pass', 'cliff', 'ben', 'pen'],
    forestSuffixes: ['glade', 'grove', 'bower', 'wood', 'holt', 'frith', 'bough', 'glen', 'shaw'],
    realmEndings: ['ia', 'or', 'en', 'yr', 'wood', 'vale', 'glade', 'reach', 'mark', 'tir', 'land'],
  },
  kharaz: {
    maleOnsets: ['Krag', 'Tor', 'Bar', 'Durg', 'Kaz', 'Grom', 'Thor', 'Gim', 'Balth', 'Brok', 'Dain', 'Dwal', 'Far', 'Fund', 'Gror', 'Khor', 'Mor', 'Nain', 'Nor', 'Or', 'Rur', 'Skar', 'Ulf', 'Vorn', 'Zul', 'Drak', 'Khar', 'Bof', 'Bom', 'Bur', 'Dor', 'Dur', 'Gund', 'Hal', 'Karg', 'Mur', 'Oin', 'Urg'],
    maleMiddles: ['a', 'o', 'u', 'ar', 'or', 'ur', 'in', 'im', 'al'],
    maleEndings: ['ak', 'ek', 'in', 'or', 'un', 'ar', 'im', 'il', 'din', 'grim', 'dur', 'gar', 'rik', 'mar', 'ik', 'und', 'kar', 'bar', 'drin'],
    femaleOnsets: ['Helg', 'Kar', 'Dag', 'Val', 'Borg', 'Thor', 'Ber', 'Sig', 'Brun', 'Astr', 'Bryn', 'Dis', 'Frid', 'Gerd', 'Grim', 'Hild', 'Ing', 'Jor', 'Katr', 'Mag', 'Nann', 'Orl', 'Run', 'Skad', 'Tov', 'Ulv', 'Yrs', 'Beld', 'Gund', 'Huld', 'Kor', 'Ragn'],
    femaleMiddles: ['a', 'i', 'o', 'u', 'ar', 'or', 'il', 'un', 'al'],
    femaleEndings: ['a', 'i', 'na', 'da', 'hild', 'ra', 'run', 'ka', 'ga', 'dis', 'la', 'va', 'ma', 'grid'],
    housePrefixes: ['Iron', 'Copper', 'Stone', 'Anvil', 'Deep', 'Gold', 'Rime', 'Steel', 'Flint', 'Coal', 'Ember', 'Forge', 'Ore', 'Pick', 'Quartz', 'Ruby', 'Shale', 'Silver', 'Slate', 'Crag', 'Cairn', 'Delve', 'Vault', 'Hearth', 'Spire', 'Onyx', 'Bronze', 'Gilt', 'Runic', 'Black', 'Red'],
    houseSuffixes: ['forge', 'vein', 'guard', 'delve', 'crest', 'peak', 'hearth', 'helm', 'beard', 'shield', 'axe', 'fist', 'brow', 'pick', 'vault', 'stone', 'crag', 'hold', 'hall', 'grip', 'maul', 'gate', 'shaft'],
    placeOnsets: ['Khar', 'Durn', 'Grim', 'Kaz', 'Thar', 'Bar', 'Grom', 'Karak', 'Khaz', 'Mor', 'Nul', 'Ruk', 'Skar', 'Tor', 'Urz', 'Vorn', 'Zul', 'Balg', 'Cairn', 'Drak', 'Falg', 'Gald', 'Hrok', 'Krag', 'Malg', 'Norg', 'Ralg', 'Thrag', 'Dwar', 'Gund', 'Kadr', 'Morn', 'Narg', 'Zorn'],
    placeMiddles: ['a', 'o', 'u', 'ar', 'or', 'ur', 'az', 'ak', 'al'],
    placeEndings: ['az', 'ak', 'un', 'or', 'im', 'ul', 'ar', 'ek', 'ok', 'ur', 'dum', 'hold', 'delve', 'hall', 'crag', 'gate', 'peak', 'kar', 'ung'],
    compoundRoots: ['Iron', 'Copper', 'Bronze', 'Tin', 'Coal', 'Ember', 'Cinder', 'Flint', 'Quartz', 'Shale', 'Slate', 'Onyx', 'Garnet', 'Anvil', 'Forge', 'Crag', 'Cairn', 'Vault', 'Deep', 'Dark', 'Cold', 'Rime', 'Stone', 'Ore', 'Silver', 'Gold', 'Lead', 'Steel', 'Ruby'],
    compoundSuffixes: ['hold', 'delve', 'hall', 'forge', 'gate', 'crag', 'peak', 'pass', 'cairn', 'vault', 'mine', 'hearth', 'keep', 'watch', 'burg', 'step'],
    coastalSuffixes: ['port', 'quay', 'dock', 'haven', 'cove', 'bay', 'strand', 'pier'],
    mountainSuffixes: ['peak', 'crag', 'hold', 'delve', 'pass', 'cairn', 'spire', 'gate', 'vault', 'tor', 'ridge', 'gorge', 'ledge'],
    forestSuffixes: ['timber', 'holt', 'wood', 'grove', 'glen', 'pine'],
    realmEndings: ['az', 'un', 'hold', 'mark', 'gard', 'dum', 'kar', 'or', 'land', 'crag'],
  },
  byzantion: {
    maleOnsets: ['Alex', 'Bas', 'Nik', 'Theod', 'Ioan', 'Man', 'Andr', 'Leon', 'Mich', 'Georg', 'Greg', 'Rom', 'Phok', 'Dem', 'Chrys', 'Zen', 'Stav', 'Ath', 'Cyr', 'Dam', 'Eust', 'Her', 'Isid', 'Kal', 'Laz', 'Mak', 'Phot', 'Prok', 'Steph', 'Sym', 'Just', 'Const'],
    maleMiddles: ['an', 'en', 'or', 'el', 'is', 'ar', 'em', 'ol', 'ad', 'il'],
    maleEndings: ['ios', 'ius', 'os', 'as', 'es', 'on', 'in', 'or', 'inos', 'ates', 'ikos', 'ides'],
    femaleOnsets: ['Theod', 'Eud', 'Zoe', 'Ir', 'Soph', 'Anast', 'Hel', 'Ag', 'Kass', 'Pulch', 'Ath', 'Euph', 'Xen', 'Mel', 'Phot', 'Chry', 'Evd', 'Bas', 'Kyr', 'Ari', 'Call', 'Desp', 'Georg', 'Ioul', 'Kle', 'Lyd', 'Matr', 'Olymp', 'Theoph'],
    femaleMiddles: ['a', 'e', 'i', 'o', 'an', 'el', 'or', 'is', 'ad', 'en'],
    femaleEndings: ['a', 'ia', 'ene', 'ora', 'ina', 'eis', 'andra', 'ope', 'onia', 'issa', 'dora', 'anthe'],
    housePrefixes: ['Komn', 'Pal', 'Douk', 'Ang', 'Lask', 'Kant', 'Phok', 'Tzim', 'Vat', 'Bry', 'Dal', 'Mel', 'Torn', 'Syn', 'Mon', 'Diog', 'Kour', 'Rhal', 'Phil', 'Strat', 'Arg', 'Bot', 'Chon', 'Kast', 'Not', 'Pach', 'Psel', 'Skler', 'Xiph'],
    houseSuffixes: ['enos', 'as', 'ites', 'oulos', 'akis', 'ides', 'ianos', 'otes', 'ikos', 'atos', 'os', 'aris'],
    placeOnsets: ['Thess', 'Nik', 'Trap', 'Adr', 'Ant', 'Byz', 'Chalk', 'Dyrr', 'Eph', 'Kor', 'Myst', 'Perg', 'Phil', 'Rhod', 'Sard', 'Smyr', 'Tars', 'Amas', 'Her', 'Sel', 'Amor', 'Att', 'Chrys', 'Edess', 'Kast', 'Laod', 'Mil', 'Patr', 'Serd', 'Sin', 'Treb'],
    placeMiddles: ['a', 'e', 'o', 'al', 'an', 'ar', 'en', 'ol', 'on', 'is'],
    placeEndings: ['polis', 'kastron', 'ia', 'on', 'ion', 'eia', 'ous', 'os', 'aia', 'eion', 'liman', 'is', 'a'],
    compoundRoots: ['Gold', 'Purple', 'Marble', 'Basil', 'Cedar', 'Olive', 'Silver', 'Laurel', 'Ivory', 'Sun', 'Sea', 'Arch', 'Crown', 'Saint', 'Bronze', 'Chalk', 'Jasper', 'Myrrh', 'Pharos', 'Ochre'],
    compoundSuffixes: ['polis', 'port', 'spire', 'gate', 'haven', 'arch', 'agora', 'tower', 'keep', 'forum'],
    coastalSuffixes: ['liman', 'port', 'polis', 'bay', 'haven', 'quay', 'cove', 'pharos', 'scala'],
    mountainSuffixes: ['kastron', 'mount', 'pass', 'cliff', 'tor', 'ridge', 'peak', 'watch'],
    forestSuffixes: ['grove', 'laurel', 'olive', 'glade', 'hurst', 'alsos'],
    realmEndings: ['ia', 'on', 'as', 'eia', 'polis', 'oria', 'atea', 'is', 'ion'],
  },
  steppic: {
    maleOnsets: ['Tem', 'Bat', 'Alt', 'Sub', 'Ber', 'Jeb', 'Kub', 'Oged', 'Chag', 'Tol', 'Bay', 'Kha', 'Teng', 'Hul', 'Noy', 'Sar', 'Tim', 'Yek', 'Khas', 'Tog', 'Bur', 'Mung', 'Qad', 'Suld', 'Abag', 'Algh', 'Argh', 'Baid', 'Ghaz', 'Joch', 'Kaid', 'Kuch', 'Meng', 'Nog', 'Ord', 'Sart', 'Toqt'],
    maleMiddles: ['u', 'a', 'o', 'ar', 'ur', 'ul', 'an', 'ei', 'al'],
    maleEndings: ['ur', 'ai', 'an', 'khan', 'tai', 'tu', 'gu', 'chi', 'ge', 'luk', 'bei', 'ar', 'ok', 'in', 'gun', 'buqa', 'temur', 'bayan'],
    femaleOnsets: ['Bort', 'Sorg', 'Alt', 'Khot', 'Chab', 'Mand', 'Oel', 'Tor', 'Yel', 'Sar', 'Nerg', 'Esen', 'Khut', 'Gho', 'Bul', 'Al', 'Tset', 'Munk', 'Bol', 'Ul', 'Aiy', 'Bay', 'Chich', 'Doq', 'Erd', 'Gol', 'Khor', 'Nar', 'Orq', 'Qut', 'Sain', 'Zay'],
    femaleMiddles: ['a', 'e', 'u', 'i', 'ul', 'an', 'or', 'al'],
    femaleEndings: ['e', 'a', 'ui', 'un', 'in', 'khai', 'tan', 'jin', 'lan', 'dai', 'cheg', 'gol', 'ni'],
    housePrefixes: ['Altan', 'Borj', 'Qara', 'Bay', 'Naim', 'Ker', 'Merk', 'Oir', 'Jalay', 'Suld', 'Khor', 'Tatar', 'Orkh', 'Iron', 'Sky', 'Wolf', 'Falcon', 'Wind', 'Chag', 'Ong', 'Qong', 'Torg', 'Barl', 'Durb', 'Mang', 'Qip', 'Tum', 'Yek'],
    houseSuffixes: ['gin', 'khai', 'tai', 'urdu', 'rider', 'bow', 'ban', 'kor', 'yurt', 'dar', 'bek', 'noyan', 'ar', 'an'],
    placeOnsets: ['Kar', 'Orkh', 'Alm', 'Sar', 'Balk', 'Sam', 'Tar', 'Khot', 'Ul', 'Teng', 'Bat', 'Kyz', 'Otr', 'Sigh', 'Tash', 'Yark', 'Bal', 'Khov', 'Sel', 'Tuv', 'Aks', 'Besh', 'Buk', 'Chach', 'Fer', 'Jend', 'Kash', 'Kerk', 'Merv', 'Osh', 'Qar', 'Shash', 'Suy', 'Urg'],
    placeMiddles: ['a', 'o', 'u', 'ar', 'al', 'or', 'ul', 'as', 'an'],
    placeEndings: ['orum', 'ordu', 'bulak', 'kum', 'kent', 'su', 'köl', 'tagh', 'nor', 'qala', 'tepe', 'azar', 'ar', 'ai'],
    compoundRoots: ['Gold', 'Black', 'White', 'Blue', 'Red', 'Iron', 'Wind', 'Sky', 'Falcon', 'Horse', 'Steppe', 'Wolf', 'Eagle', 'River', 'Reed', 'Salt', 'Grass', 'Sun', 'Ash', 'Silver', 'Jade', 'Sable', 'Arrow', 'Mare', 'Frost'],
    compoundSuffixes: ['ordu', 'bulak', 'ford', 'camp', 'gate', 'watch', 'well', 'post', 'tagh', 'kum', 'kent'],
    coastalSuffixes: ['port', 'bay', 'haven', 'lagoon', 'mouth', 'shore', 'su'],
    mountainSuffixes: ['tagh', 'pass', 'crag', 'ridge', 'peak', 'watch', 'gap'],
    forestSuffixes: ['birch', 'taiga', 'grove', 'larch', 'aspen'],
    realmEndings: ['ordu', 'ia', 'stan', 'ar', 'ulus', 'kagan', 'yurt', 'at', 'kar'],
  },
  ostlandic: {
    maleOnsets: ['Vlad', 'Mir', 'Boles', 'Jar', 'Cas', 'Rost', 'Kaz', 'Vse', 'Drag', 'Rad', 'Bor', 'Ol', 'Ig', 'Stan', 'Prem', 'Lesz', 'Dob', 'Voj', 'Bog', 'Bron', 'Dan', 'Gleb', 'Korn', 'Lub', 'Prok', 'Rat', 'Slav', 'Sob', 'Vacl', 'Vel', 'Yur', 'Zbyg'],
    maleMiddles: ['o', 'i', 'a', 'is', 'os', 'em', 'av', 'ov', 'ol'],
    maleEndings: ['slav', 'mir', 'bor', 'mil', 'rad', 'ek', 'ik', 'ko', 'an', 'ov', 'en', 'gost', 'dar', 'eg', 'or'],
    femaleOnsets: ['Yar', 'Mil', 'Lud', 'Ol', 'Zof', 'Dan', 'Dob', 'Bron', 'Vlast', 'Ruz', 'Kras', 'Boh', 'Vlad', 'Jadw', 'Ksen', 'Mar', 'Vesn', 'Zlat', 'Anast', 'Boz', 'Drag', 'Evd', 'Hals', 'Ir', 'Kal', 'Lad', 'Nad', 'Rad', 'Stan', 'Ver', 'Zor'],
    femaleMiddles: ['a', 'o', 'i', 'is', 'an', 'il', 'av', 'os'],
    femaleEndings: ['slava', 'mila', 'na', 'ka', 'a', 'ina', 'ova', 'ya', 'enka', 'mira', 'rada', 'ica', 'ga'],
    housePrefixes: ['Rur', 'Piast', 'Prem', 'Vol', 'Gal', 'Mor', 'Chern', 'Nov', 'Bel', 'Kras', 'Zlat', 'Dubr', 'Ostr', 'Vilk', 'Medv', 'Sok', 'Ber', 'Tver', 'Suzd', 'Pol', 'Biel', 'Czart', 'Gol', 'Jabl', 'Kal', 'Lub', 'Obol', 'Pot', 'Radz', 'Sap', 'Trub', 'Zam'],
    houseSuffixes: ['ovich', 'sky', 'ov', 'ev', 'grad', 'mir', 'ek', 'in', 'ski', 'enko', 'chuk', 'burg', 'ich', 'ak'],
    placeOnsets: ['Nov', 'Krak', 'Bres', 'Kiev', 'Vlad', 'Prag', 'Gdan', 'Smol', 'Pol', 'Tver', 'Rost', 'Psk', 'Lviv', 'Hal', 'Vrat', 'Lub', 'Tor', 'Poz', 'Chern', 'Bel', 'Berd', 'Chelm', 'Dnip', 'Gnez', 'Grod', 'Jar', 'Kal', 'Kholm', 'Lut', 'Minsk', 'Mogh', 'Olm', 'Plock', 'Ryaz', 'Suz', 'Viln', 'Vyb'],
    placeMiddles: ['o', 'a', 'i', 'og', 'es', 'or', 'ov', 'is', 'an'],
    placeEndings: ['grad', 'gorod', 'mir', 'ovo', 'ice', 'sk', 'ec', 'ov', 'law', 'pol', 'in', 'bor', 'no', 'ow', 'cz'],
    compoundRoots: ['Birch', 'Amber', 'Oak', 'Wolf', 'Falcon', 'Bear', 'Snow', 'Pine', 'Silver', 'White', 'Black', 'Red', 'Gold', 'Marsh', 'Reed', 'River', 'Dawn', 'Frost', 'Stag', 'Linden', 'Boar', 'Rowan', 'Ash', 'Bison', 'Crane', 'Elk', 'Hazel'],
    compoundSuffixes: ['grad', 'bor', 'mir', 'ford', 'watch', 'pole', 'grove', 'ostrog', 'keep', 'most', 'kreml'],
    coastalSuffixes: ['port', 'gdan', 'bay', 'haven', 'lagoon', 'mouth', 'quay', 'strand'],
    mountainSuffixes: ['gora', 'crag', 'pass', 'peak', 'ridge', 'skar', 'versh'],
    forestSuffixes: ['bor', 'grove', 'birch', 'linden', 'wood', 'dubrava'],
    realmEndings: ['ia', 'land', 'gard', 'grad', 'rus', 'mor', 'mark', 'ovia', 'ynia', 'sk'],
  },
  iberan: {
    maleOnsets: ['Alf', 'Rod', 'Sanc', 'Fern', 'Gonz', 'Ram', 'Pel', 'Dieg', 'Enr', 'Jim', 'Alv', 'Ber', 'Gar', 'Lop', 'Mart', 'Ord', 'Pedr', 'Tell', 'Vasc', 'Xim', 'Azn', 'Beltr', 'Esteb', 'Fort', 'Gom', 'Hern', 'Inig', 'Mat', 'Ruiz', 'Suer', 'Tom'],
    maleMiddles: ['on', 'er', 'an', 'i', 'o', 'ar', 'al', 'eg'],
    maleEndings: ['so', 'igo', 'o', 'ando', 'ez', 'az', 'ique', 'aldo', 'in', 'io', 'ero', 'uel', 'an', 'e', 'ro'],
    femaleOnsets: ['Isab', 'Urr', 'Leon', 'Elv', 'Sanc', 'Jim', 'Blan', 'Ines', 'Viol', 'Catal', 'Ald', 'Menc', 'Beat', 'Sol', 'Const', 'Ter', 'Estef', 'Aur', 'Clar', 'Dol', 'Ju', 'Mar', 'Luc', 'Val', 'Nun', 'Tod'],
    femaleMiddles: ['a', 'e', 'i', 'al', 'or', 'an', 'el', 'ol'],
    femaleEndings: ['a', 'ia', 'or', 'ina', 'el', 'ona', 'isa', 'ita', 'erra', 'anza', 'riz', 'es'],
    housePrefixes: ['Cast', 'Arag', 'Nav', 'Mont', 'Vega', 'Mend', 'Guzm', 'Ponc', 'Lar', 'Har', 'Silv', 'Vald', 'Cord', 'Tol', 'Sant', 'Vill', 'Cabr', 'Aguil', 'Alv', 'Borj', 'Enr', 'Faj', 'Fig', 'Gir', 'Manr', 'Med', 'Osor', 'Pach', 'Rib', 'Sal', 'Zun'],
    houseSuffixes: ['zar', 'monte', 'roca', 'valle', 'campo', 'verde', 'sol', 'vega', 'rio', 'cruz', 'castro', 'erra', 'al', 'ar', 'illo', 'ez', 'oza'],
    housePrefixParticle: 'de ',
    houseParticleStems: ['Vega', 'Castro', 'Mendoza', 'Velasco', 'Guzman', 'Aragon', 'Navarra', 'Toledo', 'Cordoba', 'Segovia', 'Burgos', 'Valdez', 'Silva', 'Pacheco', 'Salazar', 'Osorio', 'Ribera', 'Giron', 'Aguilar', 'Molina', 'Rojas', 'Campos', 'Vargas', 'Montoya', 'Ayala', 'Alba', 'Montoro', 'Soria', 'Avila', 'Zamora', 'Valdor', 'Serral'],
    placeOnsets: ['Zar', 'Tol', 'Cord', 'Sev', 'Val', 'Burg', 'Seg', 'Avil', 'Sal', 'Zam', 'Pam', 'Leon', 'Sor', 'Bad', 'Mur', 'Gran', 'Alm', 'Cart', 'Ast', 'Bilb', 'Cuen', 'Gij', 'Hues', 'Jaen', 'Jer', 'Logr', 'Lug', 'Mal', 'Mer', 'Or', 'Pal', 'Plas', 'Rond', 'Sant', 'Tar', 'Truj', 'Vall', 'Vig'],
    placeMiddles: ['a', 'e', 'o', 'ar', 'al', 'on', 'or', 'el', 'as'],
    placeEndings: ['oza', 'edo', 'oba', 'illa', 'encia', 'os', 'ia', 'on', 'ar', 'al', 'azar', 'cruz', 'ena', 'era', 'iz', 'orca'],
    compoundRoots: ['Sierra', 'Monte', 'Rio', 'Valle', 'Sol', 'Oro', 'Hierro', 'Piedra', 'Blanca', 'Roja', 'Cruz', 'Torre', 'Puente', 'Lobo', 'Olivo', 'Vega', 'Campo', 'Alba', 'Plata', 'Pino', 'Roble', 'Villa'],
    compoundSuffixes: ['castro', 'alcazar', 'puente', 'monte', 'valle', 'torre', 'real', 'vega', 'port', 'campo', 'mayor', 'nueva', 'alta', 'seca'],
    coastalSuffixes: ['puerto', 'cala', 'bahia', 'mar', 'costa', 'faro', 'isla', 'playa', 'rada'],
    mountainSuffixes: ['sierra', 'pico', 'paso', 'pena', 'cerro', 'roca', 'alto', 'cumbres'],
    forestSuffixes: ['bosque', 'encinar', 'soto', 'selva', 'pinar', 'alameda'],
    realmEndings: ['ia', 'ona', 'erra', 'ar', 'al', 'leon', 'illa', 'uria', 'icia', 'ara'],
  },
  maritime: {
    maleOnsets: ['Lor', 'Marc', 'Dand', 'Cont', 'Mor', 'Zor', 'Fosc', 'Grim', 'Moc', 'Ven', 'Piet', 'Giov', 'Nicc', 'Batt', 'Andr', 'Bart', 'Carl', 'Dom', 'Filip', 'Gasp', 'Alv', 'Ang', 'Ant', 'Bern', 'Ces', 'Cris', 'Erc', 'Fab', 'Fed', 'Fran', 'Gab', 'Giac', 'Gugl', 'Jac', 'Leon', 'Lod', 'Luc', 'Matt', 'Mich', 'Ott', 'Paol', 'Raff', 'Seb', 'Tom', 'Guid'],
    maleMiddles: ['en', 'an', 'ar', 'o', 'i', 'ol', 'el', 'av', 'al'],
    maleEndings: ['zo', 'o', 'olo', 'i', 'ano', 'eri', 'ardo', 'oni', 'ino', 'io', 'ello', 'etto', 'asco', 'ini', 'ro', 'eo', 'anni', 'ista'],
    femaleOnsets: ['Beat', 'Catar', 'Lucr', 'Bianc', 'Fiam', 'Elis', 'Clar', 'Chiar', 'Ginev', 'Lav', 'Vitt', 'Viol', 'Ors', 'Margh', 'Don', 'Alv', 'Paol', 'Ser', 'Val', 'Agn', 'Aless', 'Ang', 'Cam', 'Cec', 'Cost', 'Diam', 'Eleon', 'Emil', 'Fed', 'Flor', 'Giul', 'Isab', 'Laur', 'Liv', 'Madd', 'Mar', 'Ottav', 'Ros', 'Silv'],
    femaleMiddles: ['a', 'i', 'e', 'an', 'ar', 'ol', 'el', 'or'],
    femaleEndings: ['a', 'ina', 'etta', 'zia', 'ora', 'ia', 'ice', 'ella', 'essa', 'iola', 'otta', 'ma', 'ra'],
    housePrefixes: ['Dand', 'Cont', 'Moros', 'Fosc', 'Moc', 'Grim', 'Lor', 'Ors', 'Brag', 'Ven', 'Spin', 'Dor', 'Fiesc', 'Vis', 'Stroz', 'Med', 'Bemb', 'Zen', 'Priul', 'Alb', 'Bad', 'Barb', 'Cap', 'Corn', 'Don', 'Eriz', 'Fal', 'Giust', 'Mal', 'Mich', 'Nav', 'Pes', 'Quer', 'Ruz', 'Sag', 'Sor', 'Tiep', 'Tron', 'Val'],
    houseSuffixes: ['ini', 'aro', 'oni', 'elli', 'ieri', 'ato', 'olo', 'esi', 'ano', 'eri', 'azzi', 'etti', 'ardo', 'otti', 'o', 'i'],
    placeOnsets: ['Ven', 'Gen', 'Rag', 'Pis', 'Amalf', 'Zar', 'Cand', 'Fam', 'Mod', 'Kor', 'Chio', 'Liv', 'Anc', 'Bar', 'Spal', 'Catt', 'Tran', 'Otr', 'Mess', 'Pal', 'Alb', 'Aqu', 'Berg', 'Bres', 'Brind', 'Cag', 'Chiog', 'Com', 'Ferr', 'Fium', 'Gaet', 'Grad', 'Luc', 'Mant', 'Nap', 'Orv', 'Pad', 'Parm', 'Rim', 'Sal', 'Sav', 'Sien', 'Sir', 'Tar', 'Torn', 'Tri', 'Ud', 'Ver'],
    placeMiddles: ['e', 'a', 'o', 'ar', 'al', 'en', 'or', 'es', 'an'],
    placeEndings: ['ia', 'oa', 'osa', 'ara', 'ona', 'porto', 'mare', 'isola', 'lido', 'enza', 'etto', 'ano', 'ella', 'ina', 'azzo', 'a', 'i'],
    compoundRoots: ['Porto', 'Bella', 'Vera', 'Alta', 'Bianca', 'Rossa', 'Oro', 'Sale', 'Vento', 'Mare', 'Isola', 'Galea', 'Faro', 'Torre', 'San', 'Corallo', 'Perla', 'Onda', 'Seta', 'Vela', 'Riva', 'Ponte', 'Monte'],
    compoundSuffixes: ['porto', 'mare', 'lido', 'faro', 'scala', 'piazza', 'borgo', 'isola', 'forte', 'riva', 'molo', 'ponte'],
    coastalSuffixes: ['porto', 'lido', 'faro', 'mare', 'rada', 'molo', 'isola', 'cala', 'baia'],
    mountainSuffixes: ['monte', 'rocca', 'passo', 'cima', 'torre', 'castello', 'colle'],
    forestSuffixes: ['bosco', 'selva', 'pineta', 'ombra', 'valle', 'frasca'],
    realmEndings: ['ia', 'oa', 'mare', 'terra', 'lido', 'enza', 'ona', 'aria', 'etto', 'ora'],
  },
};

export function resolveLinguisticFamily(
  cultureName?: string,
  explicitFamily?: string
): CulturalLinguisticFamily {
  const hint = (explicitFamily || '').toLowerCase().trim();
  if ((CULTURAL_LINGUISTIC_FAMILIES as readonly string[]).includes(hint)) {
    return hint as CulturalLinguisticFamily;
  }

  const c = (cultureName || '').toLowerCase();
  if (c.includes('skald') || c.includes('fjord') || c.includes('nord') || c.includes('rime') || c.includes('varang')) return 'skaldic';
  if (c.includes('qadir') || c.includes('oasis') || c.includes('caliph') || c.includes('desert') || c.includes('sultan') || c.includes('al-')) return 'qadiri';
  if (c.includes('sylv') || c.includes('forest') || c.includes('arbor') || c.includes('glen') || c.includes('briar') || c.includes('caer')) return 'sylvathi';
  if (c.includes('kharaz') || c.includes('iron') || c.includes('clan') || c.includes('crag') || c.includes('anvil') || c.includes('delve')) return 'kharaz';
  if (c.includes('byzant') || c.includes('archon') || c.includes('basil') || c.includes('porphyr') || c.includes('theme') || c.includes('hellen')) return 'byzantion';
  if (c.includes('steppe') || c.includes('khan') || c.includes('horde') || c.includes('tenger') || c.includes('nomad') || c.includes('altan') || c.includes('ordu')) return 'steppic';
  if (c.includes('ostland') || c.includes('grad') || c.includes('boyar') || c.includes('birch') || c.includes('kiev') || c.includes('slav') || c.includes('rus')) return 'ostlandic';
  if (c.includes('iber') || c.includes('castel') || c.includes('sierra') || c.includes('alcaz') || c.includes('marq') || c.includes('hidalgo')) return 'iberan';
  if (c.includes('maritim') || c.includes('lagoon') || c.includes('serene') || c.includes('corsair') || c.includes('doge') || c.includes('thalass') || c.includes('pelag')) return 'maritime';
  return 'valorian';
}

const VOWEL_RE = /[aeiouy]/i;

const VALID_PHONETIC_TRI_CONSONANTS = new Set([
  'str', 'ntr', 'ndr', 'ngr', 'nch', 'nth', 'nst', 'rch', 'rth', 'rsh', 'rst',
  'lth', 'lch', 'lph', 'mph', 'mpl', 'mpr', 'mbr', 'skl', 'skr', 'phr', 'thr',
  'chr', 'ght', 'rnh', 'ldw', 'skv', 'skj', 'stf', 'rnv', 'rdv', 'shk', 'chk',
  'zhd', 'szk', 'czk', 'kht', 'rkh', 'lkh', 'nkh', 'tgr', 'dgr', 'nsk', 'tsk',
  'rsk', 'lsk', 'vsk', 'msk', 'stv', 'thm', 'khm',
]);

// Curated smooth two-consonant onsets (drops jarring/rare clusters)
const VALID_ONSET_DIGRAPHS = new Set([
  'bl', 'br', 'ch', 'cl', 'cr', 'dr', 'dw', 'fl', 'fr', 'gh', 'gl', 'gr',
  'gw', 'hr', 'kh', 'kl', 'kn', 'kr', 'll', 'ph', 'pl', 'pr', 'qu', 'rh',
  'sc', 'sh', 'sk', 'sl', 'sm', 'sn', 'sp', 'st', 'sv', 'sw', 'th', 'tr',
  'tw', 'vl', 'vr', 'wh', 'wr', 'zh', 'zl',
]);

const BAD_CODA_DIGRAPHS = new Set([
  'bm', 'bn', 'cn', 'dm', 'dn', 'fn', 'gd', 'gm', 'gn', 'km', 'kn', 'pn',
  'tl', 'tm', 'tn', 'vl', 'vn', 'zr', 'zb', 'zd', 'zg', 'kz', 'pz', 'bg',
  'dk', 'gk', 'kb', 'kd', 'kg', 'kp', 'pb', 'pd', 'pg', 'pk', 'tb', 'td', 'tg',
]);

const PHONETIC_HOUSE_SUFFIXES = new Set([
  'enos', 'as', 'ites', 'oulos', 'akis', 'ides', 'ianos', 'otes', 'ikos', 'atos',
  'ini', 'aro', 'oni', 'elli', 'ieri', 'ato', 'olo', 'esi', 'ano', 'eri', 'azzi',
  'etti', 'ardo', 'otti', 'ovich', 'sky', 'ski', 'enko', 'chuk', 'ov', 'ev', 'ich',
]);

function stripDiacritics(str: string): string {
  return str.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export function startsWithTwoConsonants(word: string): boolean {
  const clean = stripDiacritics(word).toLowerCase().replace(/^[^a-z]+/, '');
  return /^[^aeiouy]{2}/.test(clean);
}

function pickWithConsonantLimit(
  pool: string[],
  nextRand: () => number,
  allowTwoConsonants: boolean
): string {
  if (!allowTwoConsonants) {
    const filtered = pool.filter((item) => !startsWithTwoConsonants(item));
    if (filtered.length > 0) {
      return filtered[Math.floor(nextRand() * filtered.length)];
    }
  }
  return pool[Math.floor(nextRand() * pool.length)];
}

function countSyllables(word: string): number {
  const clean = stripDiacritics(word).toLowerCase().replace(/[^a-z]/g, '');
  const groups = clean.match(/[aeiouy]+/g);
  return groups ? groups.length : 1;
}

function hasHarshCluster(word: string, isCompound = false): boolean {
  const lower = stripDiacritics(word).toLowerCase().replace(/[\s'-]/g, '');
  if (!lower) return true;

  // Reject 4+ consecutive consonants anywhere
  if (/[^aeiouy]{4,}/.test(lower)) return true;

  // Reject 3+ consecutive vowels unless it's a natural Hellenic/Latinate hiatus
  const triVowels = lower.match(/[aeiouy]{3,}/g);
  if (triVowels) {
    for (const tv of triVowels) {
      if (!/^(aia|eia|oia|aya|eya|iya|oya)$/.test(tv)) return true;
    }
  }

  // Reject triple identical letters
  if (/([bcdfghjklmnpqrstvwxz])\1\1/.test(lower)) return true;

  // Reject immediate stutter/echo like arar, oror, alal, enen, vikvik
  if (/([aeiouy][bcdfghjklmnpqrstvwxz])\1/.test(lower)) return true;
  if (/([bcdfghjklmnpqrstvwxz][aeiouy])\1/.test(lower)) return true;
  if (/([bcdfghjklmnpqrstvwxz][aeiouy][bcdfghjklmnpqrstvwxz])\1/.test(lower)) return true;

  // Reject unpronounceable initial 2-consonant clusters
  if (/^[^aeiouy]{2}/.test(lower)) {
    const start2 = lower.slice(0, 2);
    if (!VALID_ONSET_DIGRAPHS.has(start2)) return true;
  }

  // Reject unpronounceable final 2-consonant codas
  if (/[^aeiouy]{2}$/.test(lower)) {
    const end2 = lower.slice(-2);
    if (BAD_CODA_DIGRAPHS.has(end2)) return true;
  }

  // For phonetic (non-compound) names, validate every 3-consonant cluster
  if (!isCompound) {
    const matches = lower.matchAll(/(?=([^aeiouy]{3}))/g);
    for (const m of matches) {
      if (!VALID_PHONETIC_TRI_CONSONANTS.has(m[1])) return true;
    }
    if (/(aa|ii|uu)/.test(lower)) return true;
  }

  return false;
}

function cleanEuphony(raw: string): string {
  const collapsed = raw
    .replace(/([a-zA-Z])\1\1+/g, '$1$1')
    .replace(/([aeiouy])\1\1+/gi, '$1$1')
    .replace(/--+/g, '-');

  const parts = collapsed.split(/(\s|-|')/);
  return parts
    .map((part, idx) => {
      if (idx === 0 && /^(de|da|del|la|van|von)$/i.test(part)) {
        return part.toLowerCase();
      }
      if (idx >= 2 && parts[idx - 1] === "'" && /^(s|t|d)$/i.test(part)) {
        return part.toLowerCase();
      }
      return part.length > 0 && /\p{L}/u.test(part[0])
        ? part[0].toUpperCase() + part.slice(1).toLowerCase()
        : part;
    })
    .join('');
}

function joinParts(a: string, b: string, isCompound = false): string {
  if (!a) return b;
  if (!b) return a;
  const al = stripDiacritics(a).toLowerCase();
  const bl = stripDiacritics(b).toLowerCase();

  // Avoid stuttering doubled token halves like "Markmark", "Thororn", "Valal"
  if (al === bl || (al.length >= 3 && bl.startsWith(al.slice(-3)))) {
    return a + (b.length > 3 ? b.slice(3) : '');
  }
  if (al.length >= 2 && bl.length >= 3 && al.slice(-2) === bl.slice(0, 2)) {
    return a + b.slice(2);
  }

  const lastA = al[al.length - 1];
  const firstB = bl[0];

  // Drop exact seam letter collisions (allow geminates like 'll', 'nn', 'ss', 'rr' only between vowels in phonetic joins)
  if (lastA === firstB) {
    const prevA = al.length >= 2 ? al[al.length - 2] : '';
    const nextB = bl.length >= 2 ? bl[1] : '';
    const allowGeminate =
      !isCompound &&
      ['l', 'r', 'n', 's'].includes(lastA) &&
      VOWEL_RE.test(prevA) &&
      VOWEL_RE.test(nextB);
    if (!allowGeminate) {
      return a + b.slice(1);
    }
  }

  // Smooth trailing consonant geminate before another consonant (e.g. Gunn + hild -> Gunhild)
  if (
    al.length >= 2 &&
    al[al.length - 1] === al[al.length - 2] &&
    !VOWEL_RE.test(lastA) &&
    !VOWEL_RE.test(firstB)
  ) {
    return a.slice(0, -1) + b;
  }

  // Smooth awkward vowel-to-vowel collisions in phonetic joins
  if (!isCompound && VOWEL_RE.test(lastA) && VOWEL_RE.test(firstB)) {
    const pair = lastA + firstB;
    const allowedDiphthongs = new Set(['ia', 'io', 'ie', 'ea', 'eo', 'ae', 'ai', 'au', 'ei', 'oa', 'oe']);
    if (!allowedDiphthongs.has(pair)) {
      return a.slice(0, -1) + b;
    }
  }

  return a + b;
}

const FIRST_NAME_MAX_LEN = 10;
const HOUSE_CORE_MAX_LEN = 10;
const BURG_MAX_LEN = 11;
const REALM_MAX_LEN = 10;

function pickPersonalStyle(
  g: PhoneticGrammar,
  nextRand: () => number
): PersonalNameStyle {
  if (g.subStyles && g.subStyles.length > 0) {
    return g.subStyles[Math.floor(nextRand() * g.subStyles.length)];
  }
  return g;
}

function synthesizeFirstNameCandidate(
  g: PhoneticGrammar,
  isMale: boolean,
  nextRand: () => number,
  maxLen: number,
  allowTwoConsonants = nextRand() < DEFAULT_MAX_TWO_CONSONANT_RATIO
): string {
  const pickRand = <T>(arr: T[]): T => arr[Math.floor(nextRand() * arr.length)];
  const style = pickPersonalStyle(g, nextRand);
  const onsets = isMale ? style.maleOnsets : style.femaleOnsets;
  const middles = isMale ? style.maleMiddles : style.femaleMiddles;
  const endings = isMale ? style.maleEndings : style.femaleEndings;

  const onset = pickWithConsonantLimit(onsets, nextRand, allowTwoConsonants);
  const ending = pickRand(endings);

  const canInsertMiddle =
    countSyllables(onset) === 1 &&
    onset.length <= 4 &&
    onset.length + ending.length <= 6 &&
    middles.length > 0 &&
    nextRand() < 0.34;

  let candidate = canInsertMiddle
    ? cleanEuphony(joinParts(joinParts(onset, pickRand(middles)), ending))
    : cleanEuphony(joinParts(onset, ending));

  if (candidate.length > maxLen) {
    candidate = cleanEuphony(joinParts(onset, ending));
  }
  return candidate;
}

function synthesizeHouseNameCandidate(
  g: PhoneticGrammar,
  nextRand: () => number,
  maxCoreLen: number,
  allowTwoConsonants = nextRand() < DEFAULT_MAX_TWO_CONSONANT_RATIO
): { name: string; isCompound: boolean } {
  const pickRand = <T>(arr: T[]): T => arr[Math.floor(nextRand() * arr.length)];
  const roll = nextRand();

  if (g.housePrefixParticle && roll < 0.52) {
    let stem = '';
    if (g.houseParticleStems && g.houseParticleStems.length > 0 && nextRand() < 0.78) {
      stem = pickWithConsonantLimit(g.houseParticleStems, nextRand, allowTwoConsonants);
    } else {
      const onset = pickWithConsonantLimit(g.placeOnsets, nextRand, allowTwoConsonants);
      stem = cleanEuphony(joinParts(onset, pickRand(g.maleEndings)));
    }
    if (stem.length > maxCoreLen) {
      stem = stem.slice(0, maxCoreLen);
    }
    return { name: `${g.housePrefixParticle}${stem}`, isCompound: false };
  }

  if (roll < 0.78) {
    const prefix = pickWithConsonantLimit(g.housePrefixes, nextRand, allowTwoConsonants);
    const suffix = pickRand(g.houseSuffixes);
    const isComp =
      prefix.length >= 3 &&
      suffix.length >= 4 &&
      !PHONETIC_HOUSE_SUFFIXES.has(suffix.toLowerCase());
    return { name: cleanEuphony(joinParts(prefix, suffix, isComp)), isCompound: isComp };
  }

  const onset = pickWithConsonantLimit(g.placeOnsets, nextRand, allowTwoConsonants);
  const suffix = pickRand(g.houseSuffixes);
  const isComp = suffix.length >= 4 && !PHONETIC_HOUSE_SUFFIXES.has(suffix.toLowerCase());
  if (countSyllables(onset) === 1 && onset.length + suffix.length <= 7 && nextRand() < 0.35) {
    return {
      name: cleanEuphony(joinParts(joinParts(onset, pickRand(g.placeMiddles)), suffix, isComp)),
      isCompound: isComp,
    };
  }
  return { name: cleanEuphony(joinParts(onset, suffix, isComp)), isCompound: isComp };
}

function isValidHouseCandidate(
  candidate: string,
  maxCoreLen: number,
  isCompound = false
): boolean {
  const core = candidate.replace(/^(?:Al-|de\s+)/i, '');
  return (
    core.length >= 4 &&
    core.length <= maxCoreLen &&
    countSyllables(core) <= 3 &&
    !hasHarshCluster(core, isCompound)
  );
}

/**
 * Per-world procedural naming registry that synthesizes fresh, culturally cohesive names,
 * limits two-consonant-initial names, and guarantees zero repeated settlement, realm,
 * noble house, or feature names across the world.
 */
export class WorldNameRegistry {
  private prng: PRNG;
  private maxTwoConsonantRatio: number;
  private usedSettlements = new Set<string>();
  private usedRealms = new Set<string>();
  private usedHouses = new Set<string>();
  private usedFeatures = new Set<string>();
  private usedFullCharacterNames = new Set<string>();
  private recentFirstNames = new Map<string, Set<string>>();
  private explicitFamilies = new Map<string, CulturalLinguisticFamily>();

  private ccStats = {
    settlement: { total: 0, cc: 0 },
    realm: { total: 0, cc: 0 },
    house: { total: 0, cc: 0 },
    feature: { total: 0, cc: 0 },
  };
  private scopeCcStats = new Map<string, { total: number; cc: number }>();

  constructor(
    prng?: PRNG | (() => number) | string | number,
    options?: { maxTwoConsonantRatio?: number }
  ) {
    this.maxTwoConsonantRatio = Math.max(
      0,
      Math.min(1, options?.maxTwoConsonantRatio ?? DEFAULT_MAX_TWO_CONSONANT_RATIO)
    );

    if (prng && typeof (prng as any).next === 'function') {
      this.prng = prng as PRNG;
    } else if (typeof prng === 'function') {
      this.prng = { next: prng } as unknown as PRNG;
    } else {
      const seed =
        prng !== undefined && prng !== null && String(prng).trim().length > 0
          ? String(prng)
          : `world_${Date.now()}`;
      this.prng = new PRNG(seed);
    }
  }

  private canUseTwoConsonantStart(
    category: 'settlement' | 'realm' | 'house' | 'feature' | 'firstName',
    scopeKey = 'global'
  ): boolean {
    if (this.maxTwoConsonantRatio <= 0) return false;

    const stats =
      category === 'firstName'
        ? this.scopeCcStats.get(scopeKey) || { total: 0, cc: 0 }
        : this.ccStats[category];

    // Before 4 items exist, allow at most 1 CC-initial name at the target probability
    if (stats.total < 4) {
      return stats.cc === 0 && this.prng.next() < this.maxTwoConsonantRatio;
    }
    return (
      stats.cc / stats.total < this.maxTwoConsonantRatio &&
      this.prng.next() < Math.min(1, this.maxTwoConsonantRatio * 1.5)
    );
  }

  private recordTwoConsonantStat(
    name: string,
    category: 'settlement' | 'realm' | 'house' | 'feature' | 'firstName',
    scopeKey = 'global'
  ): void {
    const isCC = startsWithTwoConsonants(name);
    if (category === 'firstName') {
      const stats = this.scopeCcStats.get(scopeKey) || { total: 0, cc: 0 };
      stats.total += 1;
      if (isCC) stats.cc += 1;
      this.scopeCcStats.set(scopeKey, stats);
      return;
    }
    this.ccStats[category].total += 1;
    if (isCC) this.ccStats[category].cc += 1;
  }

  public seedExistingNames(world: {
    burgs?: Array<{ name?: string }>;
    realms?: Array<{ name?: string }>;
    characters?: Array<{ houseName?: string; name?: string; realmId?: string }>;
  }): void {
    for (const b of world.burgs || []) {
      if (b.name && !this.usedSettlements.has(b.name.toLowerCase())) {
        this.usedSettlements.add(b.name.toLowerCase());
        this.recordTwoConsonantStat(b.name, 'settlement');
      }
    }
    for (const r of world.realms || []) {
      if (r.name && !this.usedRealms.has(r.name.toLowerCase())) {
        this.usedRealms.add(r.name.toLowerCase());
        this.recordTwoConsonantStat(r.name, 'realm');
      }
    }
    for (const c of world.characters || []) {
      if (c.houseName && !this.usedHouses.has(c.houseName.toLowerCase())) {
        this.usedHouses.add(c.houseName.toLowerCase());
        this.recordTwoConsonantStat(c.houseName, 'house');
      }
      if (c.name) {
        const first = c.name.trim().split(/\s+of\s+/i)[0].split(/\s+/)[0];
        if (first) {
          const scope = (c.houseName || c.realmId || 'global').toLowerCase();
          let set = this.recentFirstNames.get(scope);
          if (!set) {
            set = new Set<string>();
            this.recentFirstNames.set(scope, set);
          }
          if (!set.has(first.toLowerCase())) {
            set.add(first.toLowerCase());
            this.usedFullCharacterNames.add(`${scope}|${first.toLowerCase()}`);
            this.recordTwoConsonantStat(first, 'firstName', scope);
          }
        }
      }
    }
  }

  public isNameUsed(
    name: string,
    category: 'settlement' | 'realm' | 'house' | 'feature' = 'settlement'
  ): boolean {
    const key = name.trim().toLowerCase();
    if (!key) return false;
    if (category === 'settlement') return this.usedSettlements.has(key);
    if (category === 'realm') return this.usedRealms.has(key);
    if (category === 'house') return this.usedHouses.has(key);
    return this.usedFeatures.has(key);
  }

  public reserveName(
    name: string,
    category: 'settlement' | 'realm' | 'house' | 'feature' = 'settlement'
  ): void {
    const key = name.trim().toLowerCase();
    if (!key) return;
    if (category === 'settlement') {
      if (!this.usedSettlements.has(key)) {
        this.usedSettlements.add(key);
        this.recordTwoConsonantStat(name, 'settlement');
      }
    } else if (category === 'realm') {
      if (!this.usedRealms.has(key)) {
        this.usedRealms.add(key);
        this.recordTwoConsonantStat(name, 'realm');
      }
    } else if (category === 'house') {
      if (!this.usedHouses.has(key)) {
        this.usedHouses.add(key);
        this.recordTwoConsonantStat(name, 'house');
      }
    } else if (!this.usedFeatures.has(key)) {
      this.usedFeatures.add(key);
      this.recordTwoConsonantStat(name, 'feature');
    }
  }

  public registerCultureFamily(cultureName: string, family?: string): void {
    if (!cultureName || !family) return;
    this.explicitFamilies.set(cultureName.toLowerCase(), resolveLinguisticFamily(cultureName, family));
  }

  private getFamilyForCulture(cultureName?: string): CulturalLinguisticFamily {
    if (cultureName) {
      const registered = this.explicitFamilies.get(cultureName.toLowerCase());
      if (registered) return registered;
    }
    return resolveLinguisticFamily(cultureName);
  }

  private pick<T>(arr: T[]): T {
    return arr[Math.floor(this.prng.next() * arr.length)];
  }

  private synthesizePhoneticPlace(
    g: PhoneticGrammar,
    maxLen = BURG_MAX_LEN,
    allowTwoConsonants = true
  ): string {
    const nextRand = () => this.prng.next();
    for (let i = 0; i < 14; i++) {
      const onset = pickWithConsonantLimit(g.placeOnsets, nextRand, allowTwoConsonants);
      const ending = this.pick(g.placeEndings);
      const useMiddle =
        countSyllables(onset) === 1 &&
        onset.length <= 4 &&
        onset.length + ending.length <= 6 &&
        this.prng.next() < 0.35;

      const cand = useMiddle
        ? cleanEuphony(joinParts(joinParts(onset, this.pick(g.placeMiddles)), ending))
        : cleanEuphony(joinParts(onset, ending));

      if (
        cand.length >= 4 &&
        cand.length <= maxLen &&
        countSyllables(cand) <= 3 &&
        !hasHarshCluster(cand, false)
      ) {
        return cand;
      }
    }
    const fallbackOnset = pickWithConsonantLimit(g.placeOnsets, nextRand, allowTwoConsonants);
    return cleanEuphony(joinParts(fallbackOnset, this.pick(g.placeEndings)));
  }

  private synthesizeCompoundPlace(
    g: PhoneticGrammar,
    siteHint?: 'coastal' | 'mountain' | 'forest' | 'inland',
    maxLen = BURG_MAX_LEN,
    allowTwoConsonants = true
  ): string {
    const nextRand = () => this.prng.next();
    let suffixPool = g.compoundSuffixes;
    if (siteHint === 'coastal' && this.prng.next() < 0.72) {
      suffixPool = g.coastalSuffixes;
    } else if (siteHint === 'mountain' && this.prng.next() < 0.72) {
      suffixPool = g.mountainSuffixes;
    } else if (siteHint === 'forest' && this.prng.next() < 0.72) {
      suffixPool = g.forestSuffixes;
    }

    for (let i = 0; i < 14; i++) {
      const root = pickWithConsonantLimit(g.compoundRoots, nextRand, allowTwoConsonants);
      const suffix = this.pick(suffixPool);
      const rl = root.toLowerCase();
      const sl = suffix.toLowerCase();
      if (rl === sl || sl.startsWith(rl) || rl.startsWith(sl)) continue;
      const cand = cleanEuphony(joinParts(root, suffix, true));
      if (
        cand.length >= 5 &&
        cand.length <= maxLen &&
        countSyllables(cand) <= 3 &&
        !hasHarshCluster(cand, true)
      ) {
        return cand;
      }
    }
    return this.synthesizePhoneticPlace(g, maxLen, allowTwoConsonants);
  }

  /**
   * Generates a globally unique settlement/burg name tailored to culture & terrain.
   */
  public nextBurgName(
    cultureName?: string,
    siteHint?: 'coastal' | 'mountain' | 'forest' | 'inland'
  ): string {
    const family = this.getFamilyForCulture(cultureName);
    const g = GRAMMARS[family];
    const allowCC = this.canUseTwoConsonantStart('settlement');

    for (let attempt = 0; attempt < 56; attempt++) {
      const targetMax = attempt < 36 ? 10 : BURG_MAX_LEN;
      const allowNow = attempt < 44 ? allowCC : true;
      const useCompound = this.prng.next() < 0.46;
      const candidate = useCompound
        ? this.synthesizeCompoundPlace(g, siteHint, targetMax, allowNow)
        : this.synthesizePhoneticPlace(g, targetMax, allowNow);
      const key = candidate.toLowerCase();
      if (
        candidate.length >= 4 &&
        candidate.length <= targetMax &&
        countSyllables(candidate) <= 3 &&
        !hasHarshCluster(candidate, useCompound) &&
        (attempt >= 44 || allowCC || !startsWithTwoConsonants(candidate)) &&
        !this.usedSettlements.has(key) &&
        !this.usedRealms.has(key)
      ) {
        this.usedSettlements.add(key);
        this.recordTwoConsonantStat(candidate, 'settlement');
        return candidate;
      }
    }

    const qualifiers = ['Old', 'New', 'High', 'Low', 'East', 'West', 'North', 'South'];
    for (let i = 0; i < 40; i++) {
      const base = this.synthesizePhoneticPlace(g, 8, false);
      const qualified = `${this.pick(qualifiers)} ${base}`;
      const key = qualified.toLowerCase();
      if (!this.usedSettlements.has(key) && !this.usedRealms.has(key)) {
        this.usedSettlements.add(key);
        this.recordTwoConsonantStat(qualified, 'settlement');
        return qualified;
      }
    }

    const fallback = `${this.synthesizePhoneticPlace(g, 8, false)}-${this.usedSettlements.size + 1}`;
    this.usedSettlements.add(fallback.toLowerCase());
    this.recordTwoConsonantStat(fallback, 'settlement');
    return fallback;
  }

  /**
   * Generates a globally unique Realm / Kingdom name (distinct from settlements & houses).
   */
  public nextRealmName(cultureName?: string): string {
    const family = this.getFamilyForCulture(cultureName);
    const g = GRAMMARS[family];
    const nextRand = () => this.prng.next();
    const allowCC = this.canUseTwoConsonantStart('realm');

    for (let attempt = 0; attempt < 64; attempt++) {
      const targetMax = attempt < 40 ? REALM_MAX_LEN : 11;
      const allowNow = attempt < 48 ? allowCC : true;
      const onset = pickWithConsonantLimit(g.placeOnsets, nextRand, allowNow);
      const ending = this.pick(g.realmEndings);
      const useMiddle =
        countSyllables(onset) === 1 &&
        onset.length <= 4 &&
        onset.length + ending.length <= 6 &&
        this.prng.next() < 0.36;

      const candidate = useMiddle
        ? cleanEuphony(joinParts(joinParts(onset, this.pick(g.placeMiddles)), ending))
        : cleanEuphony(joinParts(onset, ending));

      const key = candidate.toLowerCase();
      if (
        candidate.length >= 5 &&
        candidate.length <= targetMax &&
        countSyllables(candidate) <= 4 &&
        !hasHarshCluster(candidate, false) &&
        (attempt >= 48 || allowCC || !startsWithTwoConsonants(candidate)) &&
        !this.usedRealms.has(key) &&
        !this.usedSettlements.has(key) &&
        !this.usedHouses.has(key)
      ) {
        this.usedRealms.add(key);
        this.recordTwoConsonantStat(candidate, 'realm');
        return candidate;
      }
    }

    const qualifiers = ['High', 'Grand', 'Upper', 'Outer', 'New'];
    for (let i = 0; i < 30; i++) {
      const base = this.synthesizePhoneticPlace(g, 8, false);
      const qualified = `${this.pick(qualifiers)} ${base}`;
      const key = qualified.toLowerCase();
      if (!this.usedRealms.has(key) && !this.usedSettlements.has(key)) {
        this.usedRealms.add(key);
        this.recordTwoConsonantStat(qualified, 'realm');
        return qualified;
      }
    }

    const fallback = `${this.synthesizePhoneticPlace(g, 8, false)}-${this.usedRealms.size + 1}`;
    this.usedRealms.add(fallback.toLowerCase());
    this.recordTwoConsonantStat(fallback, 'realm');
    return fallback;
  }

  /**
   * Generates a globally unique Noble House surname for Monarchs, Dukes, Counts, Barons & Courtiers.
   */
  public nextHouseName(cultureName?: string, excludeHouses?: Set<string>): string {
    const family = this.getFamilyForCulture(cultureName);
    const g = GRAMMARS[family];
    const nextRand = () => this.prng.next();
    const allowCC = this.canUseTwoConsonantStart('house');

    for (let attempt = 0; attempt < 64; attempt++) {
      const maxCore = attempt < 40 ? 9 : HOUSE_CORE_MAX_LEN;
      const allowNow = attempt < 48 ? allowCC : true;
      const { name: candidate, isCompound } = synthesizeHouseNameCandidate(
        g,
        nextRand,
        maxCore,
        allowNow
      );
      const key = candidate.toLowerCase();
      if (
        isValidHouseCandidate(candidate, maxCore, isCompound) &&
        (attempt >= 48 || allowCC || !startsWithTwoConsonants(candidate)) &&
        !this.usedHouses.has(key) &&
        !this.usedRealms.has(key) &&
        !(excludeHouses && excludeHouses.has(key))
      ) {
        this.usedHouses.add(key);
        this.recordTwoConsonantStat(candidate, 'house');
        return candidate;
      }
    }

    for (let i = 0; i < 40; i++) {
      const root = pickWithConsonantLimit(g.compoundRoots, nextRand, false);
      const fallback = cleanEuphony(joinParts(root, this.pick(g.houseSuffixes), true));
      const key = fallback.toLowerCase();
      if (
        fallback.length <= 12 &&
        !this.usedHouses.has(key) &&
        !(excludeHouses && excludeHouses.has(key))
      ) {
        this.usedHouses.add(key);
        this.recordTwoConsonantStat(fallback, 'house');
        return fallback;
      }
    }

    const uniqueSuffix = `${cleanEuphony(joinParts(pickWithConsonantLimit(g.placeOnsets, nextRand, false), this.pick(g.houseSuffixes)))}-${this.usedHouses.size + 1}`;
    this.usedHouses.add(uniqueSuffix.toLowerCase());
    this.recordTwoConsonantStat(uniqueSuffix, 'house');
    return uniqueSuffix;
  }

  /**
   * Generates a culturally authentic, non-repeating character first name.
   * Ensures no two characters in the same house (or realm scope) receive the same first name.
   */
  public nextFirstName(
    cultureName: string | undefined,
    gender: 'Male' | 'Female',
    scopeKey = 'global'
  ): string {
    const family = this.getFamilyForCulture(cultureName);
    const g = GRAMMARS[family];
    const normScope = scopeKey.toLowerCase();
    let scopeSet = this.recentFirstNames.get(normScope);
    if (!scopeSet) {
      scopeSet = new Set<string>();
      this.recentFirstNames.set(normScope, scopeSet);
    }

    const isMale = gender === 'Male';
    const nextRand = () => this.prng.next();
    const allowCC = this.canUseTwoConsonantStart('firstName', normScope);

    for (let attempt = 0; attempt < 56; attempt++) {
      const maxLen = attempt < 36 ? 9 : FIRST_NAME_MAX_LEN;
      const allowNow = attempt < 42 ? allowCC : true;
      const candidate = synthesizeFirstNameCandidate(g, isMale, nextRand, maxLen, allowNow);
      const key = candidate.toLowerCase();
      const fullKey = `${normScope}|${key}`;
      if (
        candidate.length >= 3 &&
        candidate.length <= maxLen &&
        countSyllables(candidate) <= 3 &&
        !hasHarshCluster(candidate, false) &&
        (attempt >= 42 || allowCC || !startsWithTwoConsonants(candidate)) &&
        !scopeSet.has(key) &&
        !this.usedFullCharacterNames.has(fullKey)
      ) {
        scopeSet.add(key);
        this.usedFullCharacterNames.add(fullKey);
        this.recordTwoConsonantStat(candidate, 'firstName', normScope);
        return candidate;
      }
    }

    const fallback = synthesizeFirstNameCandidate(g, isMale, nextRand, FIRST_NAME_MAX_LEN, false);
    scopeSet.add(fallback.toLowerCase());
    this.usedFullCharacterNames.add(`${normScope}|${fallback.toLowerCase()}`);
    this.recordTwoConsonantStat(fallback, 'firstName', normScope);
    return fallback;
  }

  /**
   * Generates a globally unique geographic feature name (river, mountain range, forest, sea/bay, or region).
   */
  public nextFeatureName(
    cultureName: string | undefined,
    kind: 'river' | 'mountain' | 'forest' | 'sea' | 'bay' | 'region'
  ): string {
    const family = this.getFamilyForCulture(cultureName);
    const seedPrefix = `${family}_${kind}_${this.usedFeatures.size}`;
    const allowCC = this.canUseTwoConsonantStart('feature');
    const ccChance = allowCC ? 0.5 : 0;

    for (let attempt = 0; attempt < 32; attempt++) {
      const seed = `${seedPrefix}_${attempt}_${Math.floor(this.prng.next() * 1e6)}`;
      const chance = attempt < 24 ? ccChance : DEFAULT_MAX_TWO_CONSONANT_RATIO;
      let candidate = '';
      if (kind === 'river') candidate = generateRiverName(cultureName, seed, chance);
      else if (kind === 'mountain') candidate = generateMountainRangeName(cultureName, seed, chance);
      else if (kind === 'forest') candidate = generateForestName(cultureName, seed, chance);
      else if (kind === 'sea' || kind === 'bay') {
        candidate = generateSeaOrBayName(cultureName, kind === 'bay', seed, chance);
      } else {
        candidate = generateRegionName(cultureName, undefined, seed, chance);
      }

      const key = candidate.toLowerCase();
      if (
        (attempt >= 24 || allowCC || !startsWithTwoConsonants(candidate)) &&
        !this.usedFeatures.has(key) &&
        !this.usedRealms.has(key)
      ) {
        this.usedFeatures.add(key);
        this.recordTwoConsonantStat(candidate, 'feature');
        return candidate;
      }
    }

    const fallback = `${generateRegionName(cultureName, undefined, `${seedPrefix}_fb`, 0)} ${this.usedFeatures.size + 1}`;
    this.usedFeatures.add(fallback.toLowerCase());
    this.recordTwoConsonantStat(fallback, 'feature');
    return fallback;
  }
}

/**
 * Generates a culturally authentic first name using the exact phonetic grammar
 * of the provided culture string, avoiding names already used by siblings or court peers.
 */
export function generateCultureAwareFirstName(
  cultureName: string | undefined,
  gender: 'male' | 'female' | 'Male' | 'Female',
  excludeFirstNames?: Iterable<string>,
  seed?: string | number,
  maxTwoConsonantChance = DEFAULT_MAX_TWO_CONSONANT_RATIO
): string {
  const family = resolveLinguisticFamily(cultureName);
  const g = GRAMMARS[family] || GRAMMARS.valorian;
  const isMale = gender === 'male' || gender === 'Male';

  const excluded = new Set<string>();
  if (excludeFirstNames) {
    for (const raw of excludeFirstNames) {
      const first = String(raw || '').trim().split(/\s+of\s+House\s+/i)[0].split(/\s+/)[0].toLowerCase();
      if (first) excluded.add(first);
    }
  }

  const rng = seed !== undefined ? new PRNG(String(seed)) : null;
  const nextRand = () => (rng ? rng.next() : Math.random());
  const allowCC = nextRand() < maxTwoConsonantChance;

  for (let attempt = 0; attempt < 56; attempt++) {
    const maxLen = attempt < 36 ? 9 : FIRST_NAME_MAX_LEN;
    const allowNow = attempt < 42 ? allowCC : true;
    const candidate = synthesizeFirstNameCandidate(g, isMale, nextRand, maxLen, allowNow);
    const key = candidate.toLowerCase();
    if (
      candidate.length >= 3 &&
      candidate.length <= maxLen &&
      countSyllables(candidate) <= 3 &&
      !hasHarshCluster(candidate, false) &&
      (attempt >= 42 || allowCC || !startsWithTwoConsonants(candidate)) &&
      !excluded.has(key)
    ) {
      return candidate;
    }
  }

  return synthesizeFirstNameCandidate(g, isMale, nextRand, FIRST_NAME_MAX_LEN, false);
}

/**
 * Generates a culturally faithful noble house surname when a commoner or blank-house
 * character is enfeoffed or founds a dynasty.
 */
export function generateCultureAwareHouseName(
  cultureName: string | undefined,
  excludeHouses?: Iterable<string>,
  fallbackSeatName?: string,
  seed?: string | number,
  maxTwoConsonantChance = DEFAULT_MAX_TWO_CONSONANT_RATIO
): string {
  const family = resolveLinguisticFamily(cultureName);
  const g = GRAMMARS[family] || GRAMMARS.valorian;
  const excluded = new Set<string>();
  if (excludeHouses) {
    for (const h of excludeHouses) {
      const k = String(h || '').trim().toLowerCase();
      if (k) excluded.add(k);
    }
  }

  const rng = seed !== undefined ? new PRNG(String(seed)) : null;
  const nextRand = () => (rng ? rng.next() : Math.random());
  const allowCC = nextRand() < maxTwoConsonantChance;

  if (fallbackSeatName && fallbackSeatName.trim().length >= 3) {
    const tokens = fallbackSeatName.trim().split(/\s+/);
    const rawSeat = tokens.length > 1 ? tokens[tokens.length - 1] : tokens[0];
    const cleanSeat = rawSeat.replace(/[^\p{L}]/gu, '');
    if (
      cleanSeat.length >= 3 &&
      cleanSeat.length <= 10 &&
      (allowCC || !startsWithTwoConsonants(cleanSeat)) &&
      !excluded.has(cleanSeat.toLowerCase())
    ) {
      return cleanSeat.charAt(0).toUpperCase() + cleanSeat.slice(1).toLowerCase();
    }
  }

  for (let attempt = 0; attempt < 56; attempt++) {
    const maxCore = attempt < 36 ? 9 : HOUSE_CORE_MAX_LEN;
    const allowNow = attempt < 42 ? allowCC : true;
    const { name: candidate, isCompound } = synthesizeHouseNameCandidate(
      g,
      nextRand,
      maxCore,
      allowNow
    );
    if (
      isValidHouseCandidate(candidate, maxCore, isCompound) &&
      (attempt >= 42 || allowCC || !startsWithTwoConsonants(candidate)) &&
      !excluded.has(candidate.toLowerCase())
    ) {
      return candidate;
    }
  }

  const root = pickWithConsonantLimit(g.compoundRoots, nextRand, false);
  const pickRand = <T>(arr: T[]): T => arr[Math.floor(nextRand() * arr.length)];
  return cleanEuphony(joinParts(root, pickRand(g.houseSuffixes), true));
}

const COMMONER_TRADE_BYNAMES: Record<CulturalLinguisticFamily, string[]> = {
  valorian: ['Miller', 'Tanner', 'Cooper', 'Fletcher', 'Wainwright', 'Thatcher', 'Chandler', 'Carter', 'Smith', 'Brewer', 'Weaver', 'Mason', 'Sawyer', 'Fuller', 'Woodward', 'Shepherd'],
  skaldic: ['Skinner', 'Oarwright', 'Smith', 'Whaler', 'Salter', 'Skald', 'Boatwright', 'Tanner', 'Fletcher', 'Miller', 'Sawyer', 'Trapper'],
  qadiri: ['Al-Attar', 'Al-Haddad', 'Al-Khabbaz', 'Al-Saffar', 'Al-Najjar', 'Al-Khayyat', 'Al-Sabbagh', 'Al-Jazzar', 'Al-Mallah', 'Al-Qattan'],
  sylvathi: ['Forrester', 'Weaver', 'Thatcher', 'Fletcher', 'Herbalist', 'Woodward', 'Harper', 'Dyer', 'Shepherd', 'Miller'],
  kharaz: ['Smelter', 'Quarryman', 'Tinker', 'Stonecutter', 'Delver', 'Bellows', 'Wright', 'Collier', 'Mason', 'Brewer'],
  byzantion: ['Chalkeus', 'Kerameus', 'Naupagos', 'Porphyro', 'Sideras', 'Myrepsos', 'Limenites', 'Grammatikos', 'Psaras'],
  steppic: ['Saddler', 'Fletcher', 'Tanner', 'Herdsman', 'Farrier', 'Feltmaker', 'Falconer', 'Bowyer', 'Caravanner'],
  ostlandic: ['Kowal', 'Mlynarz', 'Tkacz', 'Garbarz', 'Bednarz', 'Rybak', 'Ciesla', 'Zdun', 'Krawiec', 'Miodar'],
  iberan: ['Herrero', 'Molinero', 'Tejedor', 'Carpintero', 'Curtidor', 'Zapatero', 'Pastor', 'Marinero', 'Cantero'],
  maritime: ['Ferrari', 'Marinaro', 'Tessitore', 'Vetrario', 'Calafato', 'Mugnaio', 'Pescatore', 'Merciaio', 'Tintore'],
};

/**
 * Generates an authentic non-noble commoner name with an occupational or origin byname
 * without inventing a fake noble House.
 */
export function generateCommonerFullName(
  firstName: string,
  cultureName: string | undefined,
  burgName?: string,
  roleHint?: string,
  seed?: string | number
): string {
  const family = resolveLinguisticFamily(cultureName);
  const rng = new PRNG(String(seed ?? `${firstName}_${burgName ?? ''}`));
  const trades = COMMONER_TRADE_BYNAMES[family] || COMMONER_TRADE_BYNAMES.valorian;
  const rLower = (roleHint || '').toLowerCase();
  if (rLower.includes('miller') && family === 'valorian') {
    return burgName ? `${firstName} the Miller of ${burgName}` : `${firstName} Miller`;
  }
  if (rLower.includes('herbalist')) {
    return burgName ? `${firstName} the Herbalist of ${burgName}` : `${firstName} of the Woods`;
  }
  if (rLower.includes('bard') || rLower.includes('minstrel')) {
    return burgName ? `${firstName} the Harper of ${burgName}` : `${firstName} the Harper`;
  }
  if (rng.next() < 0.55 && burgName) {
    return `${firstName} of ${burgName}`;
  }
  const byname = trades[Math.floor(rng.next() * trades.length)];
  return byname.startsWith('Al-') ? `${firstName} ${byname}` : `${firstName} ${byname}`;
}

// ============================================================================
// GEOGRAPHIC FEATURES (Rivers, Mountains, Forests, Seas, Regions)
// ============================================================================

const RIVER_SUFFIXES: Record<CulturalLinguisticFamily, string[]> = {
  valorian: ['water', 'wash', 'bourne', 'brook', 'flow', 'mere'],
  skaldic: ['elv', 'water', 'stream', 'flod', 'foss'],
  qadiri: ['Nahr', 'Wadi', 'Ayn'],
  sylvathi: ['brook', 'rill', 'bourne', 'stream', 'avon'],
  kharaz: ['wash', 'flume', 'run', 'tor', 'deep'],
  byzantion: ['Potamos', 'Rhea', 'Stream'],
  steppic: ['su', 'gol', 'darya', 'mur'],
  ostlandic: ['reka', 'voda', 'don', 'bystra'],
  iberan: ['Río', 'Arroyo', 'Guada'],
  maritime: ['Fiume', 'Rio', 'Acqua'],
};

export function generateRiverName(
  cultureName?: string,
  seed?: string | number,
  maxTwoConsonantChance = DEFAULT_MAX_TWO_CONSONANT_RATIO
): string {
  const family = resolveLinguisticFamily(cultureName);
  const g = GRAMMARS[family];
  const rng = new PRNG(String(seed ?? `${family}_river`));
  const nextRand = () => rng.next();
  const pick = <T>(arr: T[]) => arr[Math.floor(nextRand() * arr.length)];
  const allowCC = nextRand() < maxTwoConsonantChance;

  if (family === 'qadiri' || family === 'iberan' || family === 'maritime') {
    const prefix = pick(RIVER_SUFFIXES[family]);
    const onset = pickWithConsonantLimit(g.placeOnsets, nextRand, allowCC);
    const stem = cleanEuphony(joinParts(onset, pick(g.placeEndings)));
    return family === 'qadiri' ? `${prefix} Al-${stem}` : `${prefix} ${stem}`;
  }
  if (family === 'byzantion') {
    const onset = pickWithConsonantLimit(g.placeOnsets, nextRand, allowCC);
    const stem = cleanEuphony(joinParts(onset, pick(g.maleEndings)));
    return `${stem} ${pick(RIVER_SUFFIXES.byzantion)}`;
  }

  if (nextRand() < 0.52) {
    const root = pickWithConsonantLimit(g.compoundRoots, nextRand, allowCC);
    const suf = pick(RIVER_SUFFIXES[family]);
    return cleanEuphony(joinParts(root, suf, true));
  }
  const onset = pickWithConsonantLimit(g.placeOnsets, nextRand, allowCC);
  const phonetic = cleanEuphony(joinParts(onset, pick(g.placeEndings)));
  return `River ${phonetic}`;
}

export function generateMountainRangeName(
  cultureName?: string,
  seed?: string | number,
  maxTwoConsonantChance = DEFAULT_MAX_TWO_CONSONANT_RATIO
): string {
  const family = resolveLinguisticFamily(cultureName);
  const g = GRAMMARS[family];
  const rng = new PRNG(String(seed ?? `${family}_mountains`));
  const nextRand = () => rng.next();
  const pick = <T>(arr: T[]) => arr[Math.floor(nextRand() * arr.length)];
  const allowCC = nextRand() < maxTwoConsonantChance;

  if (family === 'qadiri') {
    const stem = pickWithConsonantLimit(g.houseParticleStems || g.compoundRoots, nextRand, allowCC);
    return `Jabal ${stem}`;
  }
  if (family === 'iberan') {
    const root = pick(['Roja', 'Blanca', 'Negra', 'Alta', 'Nevada', 'Fierro']);
    return `Sierra ${root}`;
  }
  if (family === 'maritime') {
    const onset = pickWithConsonantLimit(g.placeOnsets, nextRand, allowCC);
    return `Monti ${cleanEuphony(joinParts(onset, 'i'))}`;
  }
  if (nextRand() < 0.55) {
    const root = pickWithConsonantLimit(g.compoundRoots, nextRand, allowCC);
    const suf = pick(g.mountainSuffixes);
    const base = cleanEuphony(joinParts(root, suf, true));
    return nextRand() < 0.5 ? `The ${base}s` : `${base} Range`;
  }
  const onset = pickWithConsonantLimit(g.placeOnsets, nextRand, allowCC);
  const stem = cleanEuphony(joinParts(onset, pick(g.placeEndings)));
  const plural = pick(['Peaks', 'Crags', 'Heights', 'Mountains']);
  return `${stem} ${plural}`;
}

export function generateForestName(
  cultureName?: string,
  seed?: string | number,
  maxTwoConsonantChance = DEFAULT_MAX_TWO_CONSONANT_RATIO
): string {
  const family = resolveLinguisticFamily(cultureName);
  const g = GRAMMARS[family];
  const rng = new PRNG(String(seed ?? `${family}_forest`));
  const nextRand = () => rng.next();
  const pick = <T>(arr: T[]) => arr[Math.floor(nextRand() * arr.length)];
  const allowCC = nextRand() < maxTwoConsonantChance;

  if (family === 'iberan') {
    const onset = pickWithConsonantLimit(g.placeOnsets, nextRand, allowCC);
    return `Bosque de ${cleanEuphony(joinParts(onset, pick(g.placeEndings)))}`;
  }
  if (family === 'maritime') {
    return `Selva ${pick(['Oscura', 'Verde', 'Antica', 'Sacra', 'Alta'])}`;
  }
  if (nextRand() < 0.65) {
    const root = pickWithConsonantLimit(g.compoundRoots, nextRand, allowCC);
    const suf = pick(g.forestSuffixes);
    return cleanEuphony(joinParts(root, suf, true));
  }
  const adj = pick(['Whispering', 'Ancient', 'Deep', 'Silver', 'Misty', 'Elder', 'Wild', 'Sable']);
  const noun = pick(['Weald', 'Wood', 'Thicket', 'Forest', 'Timberland']);
  return `The ${adj} ${noun}`;
}

export function generateSeaOrBayName(
  cultureName?: string,
  isBay = false,
  seed?: string | number,
  maxTwoConsonantChance = DEFAULT_MAX_TWO_CONSONANT_RATIO
): string {
  const family = resolveLinguisticFamily(cultureName);
  const g = GRAMMARS[family];
  const rng = new PRNG(String(seed ?? `${family}_${isBay ? 'bay' : 'sea'}`));
  const nextRand = () => rng.next();
  const pick = <T>(arr: T[]) => arr[Math.floor(nextRand() * arr.length)];
  const allowCC = nextRand() < maxTwoConsonantChance;

  const waterTitle = isBay
    ? pick(['Bay', 'Gulf', 'Sound', 'Bight', 'Firth'])
    : pick(['Sea', 'Ocean', 'Reach', 'Straits', 'Deeps']);

  if (family === 'qadiri') {
    const stem = pickWithConsonantLimit(
      g.houseParticleStems || ['Zahir', 'Qadir', 'Mansur'],
      nextRand,
      allowCC
    );
    return `${isBay ? 'Khaliq' : 'Bahr'} Al-${stem}`;
  }
  if (family === 'maritime') {
    const onset = pickWithConsonantLimit(g.placeOnsets, nextRand, allowCC);
    return `${isBay ? 'Golfo' : 'Mare'} ${cleanEuphony(joinParts(onset, 'o'))}`;
  }

  if (nextRand() < 0.5) {
    const adj = pick(['Sapphire', 'Storm', 'Azure', 'Shattered', 'Gilded', 'Rime', 'Amber', 'Iron', 'Whispering', 'Crescent']);
    return isBay ? `${adj} ${waterTitle}` : `The ${adj} ${waterTitle}`;
  }
  const onset = pickWithConsonantLimit(g.placeOnsets, nextRand, allowCC);
  const stem = cleanEuphony(joinParts(onset, pick(g.realmEndings)));
  return isBay ? `${waterTitle} of ${stem}` : `${stem} ${waterTitle}`;
}

export function generateRegionName(
  cultureName?: string,
  terrainHint?: 'highland' | 'lowland' | 'steppe' | 'marsh' | 'arid',
  seed?: string | number,
  maxTwoConsonantChance = DEFAULT_MAX_TWO_CONSONANT_RATIO
): string {
  const family = resolveLinguisticFamily(cultureName);
  const g = GRAMMARS[family];
  const rng = new PRNG(String(seed ?? `${family}_region_${terrainHint || 'any'}`));
  const nextRand = () => rng.next();
  const pick = <T>(arr: T[]) => arr[Math.floor(nextRand() * arr.length)];
  const allowCC = nextRand() < maxTwoConsonantChance;

  const nounByTerrain: Record<string, string[]> = {
    highland: ['Highlands', 'Uplands', 'Craglands', 'March'],
    lowland: ['Lowlands', 'Vale', 'Heartlands', 'Plains'],
    steppe: ['Steppe', 'Wastes', 'Expanses', 'Grasslands'],
    marsh: ['Fens', 'Mires', 'Marshes', 'Sunken Reach'],
    arid: ['Wastes', 'Sands', 'Badlands', 'Dunes'],
  };

  const onset = pickWithConsonantLimit(g.placeOnsets, nextRand, allowCC);
  const stem = cleanEuphony(joinParts(onset, pick(g.placeEndings)));
  if (terrainHint && nounByTerrain[terrainHint]) {
    return `${stem} ${pick(nounByTerrain[terrainHint])}`;
  }
  const qualifiers = ['Upper', 'Lower', 'Old', 'Eastern', 'Western', 'Inner', 'Outer'];
  return nextRand() < 0.5
    ? `${pick(qualifiers)} ${stem}`
    : `${stem} ${pick(['March', 'Reach', 'Wilds', 'Pale', 'Province'])}`;
}

// ============================================================================
// TAVERNS, FACTIONS, SHIPS, RELICS & REGNAL EPITHETS
// ============================================================================

const TAVERN_ADJECTIVES: Record<CulturalLinguisticFamily, string[]> = {
  valorian: ['Gilded', 'Prancing', 'Crimson', 'Silver', 'Weary', 'Golden', 'Brazen', 'Merry', 'Rusty', 'Broken'],
  skaldic: ['Frozen', 'Drunken', 'Salty', 'Iron', 'Bearded', 'Roaring', 'Horned', 'Bloody', 'Stormy'],
  qadiri: ['Saffron', 'Crescent', 'Jade', 'Singing', 'Silver', 'Perfumed', 'Pomegranate', 'Velvet'],
  sylvathi: ['Mossy', 'Whispering', 'Moonlit', 'Hollow', 'Verdant', 'Wandering', 'Silver', 'Briar'],
  kharaz: ['Smoky', 'Sunken', 'Iron', 'Molten', 'Stout', 'Glowing', 'Copper', 'Deep'],
  byzantion: ['Porphyry', 'Imperial', 'Brass', 'Gilded', 'Marble', 'Laurel', 'Sainted'],
  steppic: ['Galloping', 'Windy', 'Copper', 'Sable', 'Skyward', 'Swift', 'Golden'],
  ostlandic: ['Warm', 'Birch', 'Dancing', 'Amber', 'Bearskin', 'Frosted', 'Stout'],
  iberan: ['Solitary', 'Crowned', 'Fiery', 'Red', 'Sunny', 'Noble', 'Singing'],
  maritime: ['Salty', 'Blind', 'Golden', 'Anchored', 'Floating', 'Crimson', 'Serene'],
};

const TAVERN_NOUNS: Record<CulturalLinguisticFamily, string[]> = {
  valorian: ['Stag', 'Tankard', 'Griffin', 'Boar', 'Lantern', 'Crown', 'Hound', 'Flagon', 'Shield'],
  skaldic: ['Oar', 'Walrus', 'Mead-Horn', 'Raven', 'Longship', 'Axe', 'Kraken', 'Bear'],
  qadiri: ['Falcon', 'Caravanserai', 'Lamp', 'Oasis', 'Camel', 'Dinar', 'Cymbal', 'Lute'],
  sylvathi: ['Oak', 'Owl', 'Fox', 'Harp', 'Thorn', 'Acorn', 'Wren', 'Bough'],
  kharaz: ['Anvil', 'Keg', 'Pickaxe', 'Mug', 'Bellows', 'Furnace', 'Gem', 'Hammer'],
  byzantion: ['Chalice', 'Griffin', 'Amphora', 'Eagle', 'Cypress', 'Lyre', 'Dome'],
  steppic: ['Mare', 'Arrow', 'Yurt', 'Hawk', 'Stirrup', 'Wolf', 'Drum'],
  ostlandic: ['Bear', 'Samovar', 'Sable', 'Wolf', 'Goblet', 'Stove', 'Birch'],
  iberan: ['Bull', 'Lute', 'Wineskin', 'Sword', 'Olive', 'Tower', 'Spur'],
  maritime: ['Anchor', 'Dolphin', 'Gondola', 'Mermaid', 'Compass', 'Gull', 'Lantern'],
};

export function generateTavernName(cultureName?: string, seed?: string | number): string {
  const family = resolveLinguisticFamily(cultureName);
  const rng = new PRNG(String(seed ?? `${family}_tavern`));
  const pick = <T>(arr: T[]) => arr[Math.floor(rng.next() * arr.length)];
  const adj = pick(TAVERN_ADJECTIVES[family] || TAVERN_ADJECTIVES.valorian);
  const noun = pick(TAVERN_NOUNS[family] || TAVERN_NOUNS.valorian);
  if (family === 'qadiri' && rng.next() < 0.35) {
    return `Caravanserai of the ${adj} ${noun}`;
  }
  if (family === 'maritime' && rng.next() < 0.35) {
    return `Locanda del ${noun}`;
  }
  if (family === 'iberan' && rng.next() < 0.35) {
    return `Posada del ${noun}`;
  }
  return `The ${adj} ${noun}`;
}

export function generateGuildOrCompanyName(
  cultureName?: string,
  kind: 'merchant' | 'mercenary' | 'knightly' | 'scholar' = 'merchant',
  seed?: string | number
): string {
  const family = resolveLinguisticFamily(cultureName);
  const g = GRAMMARS[family];
  const rng = new PRNG(String(seed ?? `${family}_guild_${kind}`));
  const nextRand = () => rng.next();
  const pick = <T>(arr: T[]) => arr[Math.floor(nextRand() * arr.length)];

  const prefixByKind: Record<typeof kind, string[]> = {
    merchant: ['League', 'Syndicate', 'Consortium', 'Guild', 'Charter'],
    mercenary: ['Free Company', 'Legion', 'Band', 'Brotherhood', 'Spears'],
    knightly: ['Order', 'Knights', 'Wardens', 'Templars', 'Vanguard'],
    scholar: ['Collegium', 'Conclave', 'Academy', 'Archive', 'Circle'],
  };

  const emblemAdj = pick(['Golden', 'Iron', 'Crimson', 'Silver', 'Sable', 'Azure', 'Ashen', 'Verdant']);
  const emblemNoun =
    kind === 'merchant'
      ? pick(['Scale', 'Coin', 'Sail', 'Compass', 'Key', 'Ledger'])
      : kind === 'mercenary'
        ? pick(['Blade', 'Wolf', 'Pike', 'Raven', 'Gauntlet', 'Banner'])
        : kind === 'knightly'
          ? pick(['Shield', 'Crown', 'Dawn', 'Oak', 'Grail', 'Lance'])
          : pick(['Quill', 'Astrolabe', 'Lantern', 'Owl', 'Scroll', 'Star']);

  const groupWord = pick(prefixByKind[kind]);
  if (nextRand() < 0.3) {
    const onset = pickWithConsonantLimit(
      g.placeOnsets,
      nextRand,
      nextRand() < DEFAULT_MAX_TWO_CONSONANT_RATIO
    );
    const place = cleanEuphony(joinParts(onset, pick(g.placeEndings)));
    return `${groupWord} of ${place}`;
  }
  return `${groupWord} of the ${emblemAdj} ${emblemNoun}`;
}

export function generateShipName(
  cultureName?: string,
  role: 'warship' | 'merchant' | 'explorer' = 'warship',
  seed?: string | number
): string {
  const family = resolveLinguisticFamily(cultureName);
  const g = GRAMMARS[family];
  const rng = new PRNG(String(seed ?? `${family}_ship_${role}`));
  const nextRand = () => rng.next();
  const pick = <T>(arr: T[]) => arr[Math.floor(nextRand() * arr.length)];

  if (role === 'warship') {
    const adj = pick(['Iron', 'Relentless', 'Sovereign', 'Fierce', 'Storm', 'Crimson', 'Undaunted']);
    const noun = pick(['Trident', 'Vengeance', 'Vanguard', 'Valkyrie', 'Bastion', 'Wyrm', 'Sword']);
    if (nextRand() < 0.45) {
      return `The ${adj} ${noun}`;
    }
    const onset = pickWithConsonantLimit(
      g.placeOnsets,
      nextRand,
      nextRand() < DEFAULT_MAX_TWO_CONSONANT_RATIO
    );
    return `${noun} of ${cleanEuphony(joinParts(onset, pick(g.realmEndings)))}`;
  }
  if (role === 'merchant') {
    const adj = pick(['Golden', 'Fortunate', 'Swift', 'Fair', 'Serene', 'Prosperous']);
    const noun = pick(['Venture', 'Galleon', 'Meridian', 'Dolphin', 'Albatross', 'Caravel']);
    return `The ${adj} ${noun}`;
  }
  const adj = pick(['Dawn', 'Star', 'Horizon', 'Far', 'Wandering', 'Silver']);
  const noun = pick(['Seeker', 'Voyager', 'Astrolabe', 'Compass', 'Gull', 'Tide']);
  return `The ${adj} ${noun}`;
}

export function generateArtifactName(
  cultureName?: string,
  kind: 'blade' | 'crown' | 'tome' | 'banner' = 'blade',
  seed?: string | number
): string {
  const family = resolveLinguisticFamily(cultureName);
  const g = GRAMMARS[family];
  const rng = new PRNG(String(seed ?? `${family}_artifact_${kind}`));
  const nextRand = () => rng.next();
  const pick = <T>(arr: T[]) => arr[Math.floor(nextRand() * arr.length)];

  if (kind === 'blade') {
    const first = pick(['Dawn', 'Frost', 'Oath', 'Shadow', 'Iron', 'Star', 'Blood', 'Storm', 'Sun']);
    const second = pick(['fang', 'breaker', 'keeper', 'edge', 'thorn', 'cleaver', 'reaver', 'song']);
    return `${first}${second}`;
  }
  const nounByKind: Record<Exclude<typeof kind, 'blade'>, string[]> = {
    crown: ['Diadem', 'Crown', 'Circlet', 'Coronet'],
    tome: ['Codex', 'Chronicle', 'Grimoire', 'Annals'],
    banner: ['Standard', 'Banner', 'Gonfalon', 'Ensign'],
  };
  const onset = pickWithConsonantLimit(
    g.placeOnsets,
    nextRand,
    nextRand() < DEFAULT_MAX_TWO_CONSONANT_RATIO
  );
  const placeOrRoot = cleanEuphony(joinParts(onset, pick(g.realmEndings)));
  const adj = pick(['Ashen', 'Gilded', 'Iron', 'Sacred', 'Lost', 'Imperial', 'Sovereign']);
  return nextRand() < 0.5
    ? `${pick(nounByKind[kind])} of ${placeOrRoot}`
    : `The ${adj} ${pick(nounByKind[kind])}`;
}

export function generateEpithet(
  cultureName?: string,
  archetype: 'martial' | 'wise' | 'cunning' | 'pious' | 'tragic' = 'martial',
  seed?: string | number
): string {
  const family = resolveLinguisticFamily(cultureName);
  const rng = new PRNG(String(seed ?? `${family}_epithet_${archetype}`));
  const pick = <T>(arr: T[]) => arr[Math.floor(rng.next() * arr.length)];

  const pools: Record<typeof archetype, string[]> = {
    martial: ['the Bold', 'Ironside', 'the Conqueror', 'Stormborn', 'the Unbroken', 'Lionheart', 'the Hammer'],
    wise: ['the Wise', 'the Lawgiver', 'the Builder', 'the Just', 'the Far-Sighted', 'the Peacemaker'],
    cunning: ['the Fox', 'the Whisperer', 'the Shadow', 'Silk-Tongue', 'the Watcher', 'the Red-Handed'],
    pious: ['the Pious', 'the Confessor', 'the Blessed', 'the Pilgrim', 'the Anointed', 'Dawn-Bringer'],
    tragic: ['the Exiled', 'the Ill-Starred', 'the Hollow', 'the Last', 'the Sorrowful', 'the Oath-Broken'],
  };

  if (family === 'skaldic' && archetype === 'martial' && rng.next() < 0.45) {
    return pick(['Bloodaxe', 'Forkbeard', 'Bluetooth', 'Oar-Breaker', 'Skull-Splitter', 'Wolfskin']);
  }
  if (family === 'qadiri' && rng.next() < 0.4) {
    return pick(['Al-Mansur', 'Al-Rashid', 'the Falcon', 'Star-Reader', 'Desert-Lion', 'the Munificent']);
  }
  return pick(pools[archetype]);
}

export function formatRegnalNumeral(num: number): string {
  const n = Math.max(1, Math.min(3999, Math.floor(num)));
  const table: Array<[number, string]> = [
    [1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'],
    [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'],
    [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I'],
  ];
  let rem = n;
  let out = '';
  for (const [val, sym] of table) {
    while (rem >= val) {
      out += sym;
      rem -= val;
    }
  }
  return out;
}

// ============================================================================
// URBAN STREETS, BRIDGES, GATES, DISTRICTS & MOTTOS
// ============================================================================

const URBAN_STREET_PREFIXES: Record<CulturalLinguisticFamily, string[]> = {
  valorian: ["King's", 'Silver', 'Chandlers’', 'Bakers’', 'Crown', 'Old Timber', 'High', 'Copper', 'Weavers’', 'Bell', 'Alder', 'Saffron', 'Lantern', 'Pilgrim', 'Fletcher’s', 'Tanners’'],
  skaldic: ['Longship', 'Rune', 'Saltfish', 'Skald’s', 'Jarls’', 'Frostgate', 'Whalebone', 'Shield', 'Pine', 'Amber', 'Oar', 'Meadhall'],
  qadiri: ['Saffron', 'Perfumers’', 'Caravan', 'Brass', 'Crescent', 'Cistern', 'Silk', 'Myrrh', 'Copper', 'Lantern', 'Pomegranate', 'Pearl'],
  sylvathi: ['Moonwell', 'Rowan', 'Briar', 'Larkspur', 'Silverleaf', 'Harpsong', 'Mossgate', 'Elder', 'Greenbough', 'Fletcher’s'],
  kharaz: ['Anvil', 'Iron', 'Coal', 'Deepvault', 'Runegate', 'Copper', 'Quarry', 'Smelters’', 'Hammer', 'Granite'],
  byzantion: ['Imperial', 'Porphyry', 'Silver', 'Archon’s', 'Chalke', 'Cypress', 'Marble', 'Basilica', 'Pharos', 'Laurel'],
  steppic: ['Banner', 'Saddlers’', 'Falcon', 'Tumen', 'Horsefair', 'Bowmakers’', 'Caravan', 'Silver-Bit', 'Windgate'],
  ostlandic: ['Boyar', 'Birch', 'Amber', 'Kowal’s', 'Kreml', 'Falcon', 'Mead', 'Tanners’', 'Sable', 'Belltower'],
  iberan: ['Plaza Real', 'Herreros', 'Caballeros', 'Alba', 'Olivo', 'Plata', 'Puente', 'Cruz', 'Alcazar', 'Sol'],
  maritime: ['Mercanti', 'Vetrari', 'Fondaco', 'Corallo', 'Seta', 'Onda', 'Dogana', 'San Marco', 'Rialto', 'Vela'],
};

const URBAN_STREET_TYPES: Record<
  CulturalLinguisticFamily,
  Record<'artery' | 'street' | 'quayside' | 'lane' | 'canal', string[]>
> = {
  valorian: {
    artery: ['Highroad', 'Causeway', 'Way', 'Thoroughfare'],
    street: ['Street', 'Row', 'Marketway', 'Gate'],
    quayside: ['Quay', 'Wharf', 'Embankment', 'Strand'],
    lane: ['Wynde', 'Alley', 'Lane', 'Mews', 'Close'],
    canal: ['Mill-Race', 'Lockside', 'Canal Cut'],
  },
  skaldic: {
    artery: ['Kongevei', 'Highroad', 'Causeway'],
    street: ['Gata', 'Row', 'Strait'],
    quayside: ['Brygge', 'Quay', 'Landing'],
    lane: ['Smug', 'Lane', 'Passage'],
    canal: ['Mill-Race', 'Timber Cut', 'Sluice'],
  },
  qadiri: {
    artery: ['Shari', 'Caravan Way', 'Royal Avenue'],
    street: ['Suq', 'Bazaar', 'Street'],
    quayside: ['Marsa Quay', 'Wharf', 'Harbor Walk'],
    lane: ['Zuqaq', 'Alley', 'Passage'],
    canal: ['Qanat Channel', 'Cistern Cut', 'Waterway'],
  },
  sylvathi: {
    artery: ['Highwalk', 'Bridleway', 'Causeway'],
    street: ['Walk', 'Row', 'Greenway'],
    quayside: ['Landing', 'Strand', 'Bank'],
    lane: ['Path', 'Dell-Lane', 'Track'],
    canal: ['Mill-Stream', 'Lade', 'Canal'],
  },
  kharaz: {
    artery: ['Great Haulway', 'Causeway', 'Ramp'],
    street: ['Gallery', 'Row', 'Cross'],
    quayside: ['Barge Wharf', 'Quay', 'Dock'],
    lane: ['Step-Lane', 'Passage', 'Close'],
    canal: ['Forge Flume', 'Sluiceway', 'Mill-Race'],
  },
  byzantion: {
    artery: ['Mese', 'Embolos', 'Processional Way'],
    street: ['Plateia', 'Colonnade', 'Street'],
    quayside: ['Scala', 'Liman Quay', 'Embankment'],
    lane: ['Stegastos', 'Alley', 'Lane'],
    canal: ['Aqueduct Cut', 'Cistern Channel', 'Mill-Race'],
  },
  steppic: {
    artery: ['Ordu Trail', 'Highroad', 'Ride'],
    street: ['Row', 'Bazaar Track', 'Way'],
    quayside: ['Landing', 'Ford Quay', 'Bank'],
    lane: ['Yurt-Lane', 'Passage', 'Alley'],
    canal: ['Irrigated Cut', 'Sluice', 'Channel'],
  },
  ostlandic: {
    artery: ['Prospekt', 'Trakt', 'Great Way'],
    street: ['Ulica', 'Row', 'Sloboda Street'],
    quayside: ['Pristan', 'Naberezhnaya', 'Wharf'],
    lane: ['Pereulok', 'Lane', 'Byway'],
    canal: ['Rov Canal', 'Mill-Race', 'Cut'],
  },
  iberan: {
    artery: ['Calzada', 'Carrera', 'Avenida'],
    street: ['Calle', 'Rúa', 'Cuesta'],
    quayside: ['Muelle', 'Ribera', 'Embarcadero'],
    lane: ['Callejón', 'Pasaje', 'Rincón'],
    canal: ['Acequia', 'Canal', 'Molino'],
  },
  maritime: {
    artery: ['Strada Nuova', 'Via Maggiore', 'Corso'],
    street: ['Calle', 'Ruga', 'Salizada'],
    quayside: ['Riva', 'Fondamenta', 'Molo'],
    lane: ['Calletta', 'Sottoportico', 'Ramo'],
    canal: ['Rio', 'Canale', 'Ramo d’Acqua'],
  },
};

export function generateCityStreetName(
  cultureName: string | undefined,
  kind: 'artery' | 'street' | 'quayside' | 'lane' | 'canal',
  seed: string | number,
  districtHint?: string
): string {
  const family = resolveLinguisticFamily(cultureName);
  const rng = new PRNG(String(seed));
  const prefixes = URBAN_STREET_PREFIXES[family] || URBAN_STREET_PREFIXES.valorian;
  const suffixes =
    (URBAN_STREET_TYPES[family] && URBAN_STREET_TYPES[family][kind]) ||
    URBAN_STREET_TYPES.valorian[kind];

  let prefix = prefixes[Math.floor(rng.next() * prefixes.length)];
  if (districtHint === 'market' && rng.next() < 0.45) {
    prefix = family === 'maritime' ? 'Merceria' : family === 'qadiri' ? 'Gold-Scales' : 'Mercers’';
  } else if (districtHint === 'temple' && rng.next() < 0.45) {
    prefix = family === 'maritime' ? 'San Marco' : family === 'qadiri' ? 'Minaret' : 'Abbey';
  } else if (districtHint === 'harbor' && kind === 'quayside' && rng.next() < 0.45) {
    prefix = family === 'maritime' ? 'Dogana' : family === 'skaldic' ? 'Longship' : 'Customs';
  } else if (districtHint === 'citadel' && rng.next() < 0.45) {
    prefix = family === 'byzantion' ? 'Palatine' : family === 'qadiri' ? 'Qasr' : 'Citadel';
  }
  const suffix = suffixes[Math.floor(rng.next() * suffixes.length)];
  const raw = `${prefix} ${suffix}`;
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export function generateCityBridgeName(
  cultureName: string | undefined,
  waterLabel: string | undefined,
  idx: number,
  seed: string | number
): string {
  const family = resolveLinguisticFamily(cultureName);
  const rng = new PRNG(`${seed}_bridge_${idx}`);
  const adjectives = ['Old Stone', 'Higharch', 'Three-Span', 'Toll', 'Saint’s', 'Mill', 'Gilded', 'Iron', 'King’s', 'Redwater'];
  const adj = adjectives[Math.floor(rng.next() * adjectives.length)];
  if (family === 'maritime') return idx === 0 ? 'Ponte Maggiore' : `Ponte ${adj.split(' ')[0]}`;
  if (family === 'iberan') return idx === 0 ? 'Puente Mayor' : `Puente ${adj.split(' ')[0]}`;
  if (family === 'qadiri') return idx === 0 ? 'Al-Qantara Arch' : `${adj.split(' ')[0]} Qantara`;
  if (family === 'skaldic') return idx === 0 ? 'Highfjell Span' : `${adj.split(' ')[0]} Bridge`;
  if (idx === 0 && waterLabel && waterLabel.length < 18) {
    return `${adj} ${waterLabel} Bridge`.replace(/\s+Bridge\s+Bridge/i, ' Bridge');
  }
  return `${adj} Bridge`;
}

export function generateCityGateName(
  cultureName: string | undefined,
  destLabel: string | undefined,
  angle: number,
  seed: string | number
): string {
  const family = resolveLinguisticFamily(cultureName);
  const normAng = ((angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const compass =
    normAng < Math.PI * 0.25 || normAng >= Math.PI * 1.75
      ? 'East'
      : normAng < Math.PI * 0.75
      ? 'South'
      : normAng < Math.PI * 1.25
      ? 'West'
      : 'North';
  const cleanDest = (destLabel || '').replace(/^To\s+/i, '').trim();
  const rng = new PRNG(String(seed));
  const gateWord =
    family === 'maritime'
      ? 'Porta'
      : family === 'iberan'
      ? 'Puerta'
      : family === 'qadiri'
      ? 'Bab'
      : family === 'ostlandic'
      ? 'Brama'
      : rng.next() < 0.45
      ? 'Barbican'
      : 'Gate';
  if (cleanDest && cleanDest.length <= 16 && !cleanDest.includes('Road')) {
    return gateWord === 'Porta' || gateWord === 'Puerta' || gateWord === 'Bab'
      ? `${gateWord} ${cleanDest}`
      : `${cleanDest} ${gateWord}`;
  }
  return gateWord === 'Porta' || gateWord === 'Puerta' || gateWord === 'Bab'
    ? `${gateWord} ${compass}`
    : `${compass}mark ${gateWord}`;
}

export function generateCityDistrictName(
  cultureName: string | undefined,
  kind:
    | 'citadel'
    | 'market'
    | 'harbor'
    | 'temple'
    | 'artisan'
    | 'commons'
    | 'noble_quarters'
    | 'living_quarters'
    | 'parish_rural',
  tierNum: number,
  seed: string | number
): string {
  const family = resolveLinguisticFamily(cultureName);
  const rng = new PRNG(`${seed}_dist_${kind}`);
  const pick = <T>(arr: T[]) => arr[Math.floor(rng.next() * arr.length)];

  if (kind === 'market') {
    if (family === 'qadiri') return tierNum >= 3 ? 'Grand Souk & Caravanserai' : 'Spice Bazaar';
    if (family === 'maritime') return tierNum >= 3 ? 'Piazza dei Mercanti' : 'Rialto Market';
    if (family === 'byzantion') return tierNum >= 3 ? 'Forum & Mese' : 'Brass Agora';
    if (family === 'ostlandic') return tierNum >= 3 ? 'Torgovy Square' : 'Gostiny Yard';
    return tierNum >= 3 ? 'Great Guildhall Square' : 'Market Cross';
  }
  if (kind === 'citadel') {
    if (family === 'qadiri') return 'High Qasr & Diwan';
    if (family === 'byzantion') return 'Palatine Acropolis';
    if (family === 'ostlandic') return 'Detinets Kremlin';
    if (family === 'skaldic') return 'Jarlshof Keep';
    return tierNum >= 3 ? 'High Citadel & Inner Bailey' : 'Keep Ward';
  }
  if (kind === 'harbor') {
    if (family === 'maritime') return 'Arsenale & Darsena';
    if (family === 'qadiri') return 'Marsa Harbor & Fondaco';
    if (family === 'skaldic') return 'Longship Strand & Quay';
    return tierNum >= 3 ? 'Deepwater Quay & Customs' : 'Fishermen’s Slip';
  }
  if (kind === 'temple') {
    if (family === 'qadiri') return 'Great Mosque & Madrasa';
    if (family === 'byzantion') return 'Patriarchal Close';
    return tierNum >= 3 ? 'Cathedral Minster Close' : 'Abbey & Parish Yard';
  }
  if (kind === 'artisan') {
    return pick(
      family === 'maritime'
        ? ['Botteghe & Arsenals', 'Glassblowers’ Quarter']
        : family === 'kharaz'
        ? ['Smelters’ & Forge Ward', 'Foundry Row']
        : ['Foundries & Tannery Ward', 'Guildcrafters’ Quarter', 'Weavers’ & Smiths’ Ward']
    );
  }
  if (kind === 'noble_quarters') {
    if (family === 'maritime') return 'Palazzi & Patrician Ward';
    if (family === 'byzantion') return 'Dynatoi Mansions';
    if (family === 'ostlandic') return 'Boyar Estates';
    return 'Noble Manors & Courts';
  }
  if (kind === 'commons') {
    return pick(['Lower Timber Suburb', 'Outgate Commons', 'Carters’ & Cottagers’ Quarter']);
  }
  if (kind === 'parish_rural') {
    return pick(['Outlying Glebe & Croftlands', 'Parish Orchards & Pasture']);
  }
  return pick(['Burgher Tenements', 'Old Guildsmen’s Ward', 'Clocktower Quarter']);
}

const CULTURAL_MOTTOS: Record<CulturalLinguisticFamily, string[]> = {
  valorian: ['Honor & Steadfast Shield', 'By Crown, Hearth & Chivalry', 'Unbroken Beneath the Gale', 'Justice Before Steel'],
  skaldic: ['Oar, Axe & Undaunted Keel', 'No Winter Breaks the Iron-Born', 'Storm-Tested, Oath-Bound', 'Stand Fast as Sea-Crags'],
  qadiri: ['Wisdom Outlasts the Shifting Dune', 'Salt, Gold & Sacred Word', 'From Desert Oasis, Sovereign Might', 'By Crescent & Clear Well'],
  sylvathi: ['Deep Roots Fear No Tempest', 'Verdant, Watchful & Unyielding', 'Whispered Oaths, True Arrows', 'Under Bough & Starlight'],
  kharaz: ['Hammered in Fire, Enduring as Stone', 'Deep Delve & Unbroken Vein', 'Anvil Above Crown', 'True Measure, Cold Steel'],
  byzantion: ['Order Endures Through the Ages', 'Purple Seal & Imperial Vigil', 'In Wisdom & Marble Majesty', 'Light Upon the Straits'],
  steppic: ['Swift as Sky-Wind, Keen as Falcon', 'Where the Hooves Ride, Borders Yield', 'Bound by Banner & Open Steppe', 'Iron Stirrup, Golden Bow'],
  ostlandic: ['Birch & Iron Guard the North', 'Blood, Frost & Boyar Pride', 'Stand Firm at the River-Ford', 'From Dark Timber, Dawn Rises'],
  iberan: ['Neither Yield nor Forget', 'Sun, Steel & Sovereign Faith', 'High Tower on Bedrock', 'Faithful in Siege & Song'],
  maritime: ['Fortune Favors the Bold Keel', 'Ledger, Sail & Serene Harbor', 'Gold Flows Where Peace Anchors', 'Sea-Borne & Self-Governed'],
};

export function generateHouseMotto(cultureName?: string, seed?: string | number): string {
  const family = resolveLinguisticFamily(cultureName);
  const pool = CULTURAL_MOTTOS[family] || CULTURAL_MOTTOS.valorian;
  const rng = new PRNG(String(seed ?? cultureName ?? 'motto'));
  return pool[Math.floor(rng.next() * pool.length)];
}

// ============================================================================
// PROSE & HOUSE FORMATTING HELPERS
// ============================================================================

/**
 * Normalizes a house name string, rejecting empty/whitespace/"undefined"/"null"/"lowborn" tokens.
 */
export function sanitizeHouseName(houseName?: string | null): string {
  const trimmed = String(houseName ?? '').trim();
  if (!trimmed || /^(?:(?:of\s+)?house\s+)?(undefined|null|none|n\/a|lowborn|commoner|commoners)$/i.test(trimmed)) return '';
  return trimmed;
}

export function formatTraitDisplayName(traitId: string): string {
  return String(traitId || '').replace(/_/g, ' ').trim();
}

export function isCivicEntityHouseName(houseName?: string | null): boolean {
  const clean = sanitizeHouseName(houseName);
  return /^(Guildhouse|Syndicate|Yeomanry of|Order of|League of)\b/i.test(clean);
}

export function formatHouseLabel(houseName?: string | null): string {
  const clean = sanitizeHouseName(houseName);
  if (!clean) return '';
  if (isCivicEntityHouseName(clean) || /^House\s+/i.test(clean)) return clean;
  return `House ${clean}`;
}

/**
 * Displays a noble house label, civic syndicate label, or 'Commoner' / 'Commoners' cleanly.
 * Never returns 'Lowborn' or 'House Lowborn'.
 */
export function formatHouseDisplayName(
  houseName?: string | null,
  isNobleHouse?: boolean,
  plural = false
): string {
  const clean = sanitizeHouseName(houseName);
  if (!clean) return plural ? 'Commoners' : 'Commoner';
  if (isCivicEntityHouseName(clean)) return clean;
  if (isNobleHouse === false) return plural ? 'Commoners' : 'Commoner';
  return /^House\s+/i.test(clean) ? clean : `House ${clean}`;
}

/**
 * Formats a character display clause with optional House or origin without ever emitting
 * trailing empty "of House ", "of House Guildhouse X", or "the Lowborn".
 */
export function formatCharacterWithHouseSafe(
  name: string,
  houseName?: string | null,
  originBurgName?: string | null
): string {
  const cleanName =
    String(name || 'Unnamed')
      .replace(/\s+of House\s*$/i, '')
      .replace(/\s+the Lowborn\b/gi, '')
      .trim() || 'Unnamed';
  const cleanHouse = sanitizeHouseName(houseName);
  if (cleanHouse) {
    const escaped = cleanHouse.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`of\\s+(?:House\\s+)?${escaped}`, 'i').test(cleanName)) {
      return cleanName.replace(/\bof\s+House\s+(?=(?:Guildhouse|Syndicate|Yeomanry of|Order of|League of)\b)/gi, 'of ');
    }
    if (isCivicEntityHouseName(cleanHouse)) {
      return `${cleanName} of ${cleanHouse}`;
    }
    return `${cleanName} of House ${cleanHouse}`;
  }
  const cleanOrigin = String(originBurgName || '').trim();
  if (
    cleanOrigin &&
    !/\bof\s+House\b/i.test(cleanName) &&
    !new RegExp(`\\bof\\s+${cleanOrigin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').test(cleanName)
  ) {
    return `${cleanName} of ${cleanOrigin}`;
  }
  return cleanName;
}

export function pluralizeTroopCount(
  count: number,
  singular = 'man-at-arms',
  plural = 'men-at-arms',
  useLocale = false
): string {
  const n = Math.max(0, Math.round(count));
  const numStr = useLocale ? n.toLocaleString() : String(n);
  return `${numStr} ${n === 1 ? singular : plural}`;
}

/**
 * Cleans recurring prose glitches in generated chronicle/compendium strings.
 */
export function sanitizeChronicleText(text: string): string {
  if (!text) return text;
  return text
    .replace(/\bHouse\s+Lowborn\b/gi, 'the Commoners')
    .replace(/\bthe\s+Lowborn\b/gi, 'Commoner')
    .replace(/\bLowborn\b/gi, 'Commoner')
    .replace(/\bHouse\s+and\s+House\b/gi, 'House')
    .replace(/\bof\s+House\s+(?=(?:Guildhouse|Syndicate|Yeomanry of|Order of|League of)\b)/gi, 'of ')
    .replace(/\bHouse\s+(?=(?:Guildhouse|Syndicate|Yeomanry of|Order of|League of)\b)/gi, '')
    .replace(/\bof\s+House\s+(?=[.,;:!?)\]\n]|$)/gi, '')
    .replace(/\bHouse\s+(?=[.,;:!?)\]\n]|$)/g, 'the realm')
    .replace(/\b1\s+men-at-arms\b/gi, '1 man-at-arms')
    .replace(/,,+/g, ',')
    .replace(/([^.])\.\.(?!\.)/g, '$1.')
    .replace(/^\.\.(?!\.)/g, '.');
}