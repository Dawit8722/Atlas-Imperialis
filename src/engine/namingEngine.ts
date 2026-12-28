import { PRNG } from '../utils/proceduralNoise';
import { counterUnit } from './proceduralDepthCore';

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
  | 'maritime'
  | 'alpine'
  | 'estuary'
  | 'sunsteppe'
  | 'insular'
  | 'fenland'
  | 'taiga';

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
  'alpine',
  'estuary',
  'sunsteppe',
  'insular',
  'fenland',
  'taiga',
] as const;

export const DEFAULT_MAX_TWO_CONSONANT_RATIO = 0.2;

interface RandomSource {
  next(): number;
}

const FAMILY_DISPLAY_LABELS: Record<CulturalLinguisticFamily, string> = {
  valorian: 'Chivalric Chancery-Tongue',
  skaldic: 'Fjordic & Boreal Sea-Speech',
  qadiri: 'Caliphal & Oasis Classical',
  sylvathi: 'Brythonic & Woodland-Tongue',
  kharaz: 'Deep-Forge & Runic Speech',
  byzantion: 'Archonate & Hellenic-Tongue',
  steppic: 'Ordu & Steppe-Rider Speech',
  ostlandic: 'Boyar & River-Slavonic',
  iberan: 'Sierra & Castellan Romance',
  maritime: 'Lagoon & Mercantile-Tongue',
  alpine: 'Canton & High-Pass Alemannic',
  estuary: 'Hanseatic & Tidal-Lowland',
  sunsteppe: 'Sogdian & Silk-Caravan Speech',
  insular: 'Pelagic & Archipelago-Tongue',
  fenland: 'Mireland & Reed-Delta Speech',
  taiga: 'Kalevan & Pine-Taiga Tongue',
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
  subStyles?: PersonalNameStyle[];
  housePrefixes: string[];
  houseSuffixes: string[];
  housePrefixParticle?: string;
  houseParticleStems?: string[];
  placeOnsets: string[];
  placeMiddles: string[];
  placeEndings: string[];
  compoundRoots: string[];
  compoundSuffixes: string[];
  coastalSuffixes: string[];
  mountainSuffixes: string[];
  forestSuffixes: string[];
  realmEndings: string[];
  burgQualifiers: string[];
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
        maleOnsets: ['Val', 'Cas', 'Luc', 'Mar', 'Jul', 'Aur', 'Flor', 'Cor', 'Lor', 'Had', 'Oct', 'Seb', 'Rom', 'Claud', 'Fab', 'Max', 'Silv', 'Cael', 'Dom', 'Adr'],
        maleMiddles: ['er', 'ar', 'or', 'an', 'el', 'is', 'ol'],
        maleEndings: ['ian', 'ius', 'us', 'an', 'en', 'on', 'or', 'ic', 'as', 'el', 'ar'],
        femaleOnsets: ['Aur', 'Val', 'Clar', 'Luc', 'Cel', 'Viv', 'Jul', 'Mir', 'Ser', 'Lyr', 'Ros', 'Cam', 'Silv', 'Cor', 'Flav', 'Sab', 'Marc', 'Em', 'Hel', 'Oph'],
        femaleMiddles: ['el', 'er', 'an', 'ar', 'in', 'is', 'or'],
        femaleEndings: ['a', 'ia', 'ina', 'elle', 'ette', 'ara', 'ora', 'ene', 'isa', 'is', 'ea'],
      },
      {
        maleOnsets: ['Al', 'Edm', 'God', 'Bald', 'Gar', 'Row', 'Ced', 'Osw', 'Bram', 'Ber', 'Rod', 'Leo', 'Theo', 'Reyn', 'Gerv', 'Trist', 'Perc', 'Lan', 'Hugh', 'Wul', 'Ken', 'Har', 'Evr'],
        maleMiddles: ['er', 'en', 'ar', 'al', 'or', 'em'],
        maleEndings: ['ric', 'win', 'frey', 'ard', 'und', 'mund', 'ald', 'an', 'en', 'on', 'bert', 'hart', 'mont', 'stan'],
        femaleOnsets: ['El', 'Gwen', 'Adel', 'Hel', 'Is', 'Ros', 'Alis', 'Mat', 'Ev', 'Syb', 'Marg', 'Emm', 'Am', 'Cat', 'Cec', 'Jul', 'Clar', 'Viv', 'Beat', 'Isol'],
        femaleMiddles: ['el', 'en', 'ar', 'al', 'or', 'in'],
        femaleEndings: ['a', 'lyn', 'ith', 'ice', 'ette', 'elle', 'ine', 'anne', 'ilde', 'ona', 'ora', 'ara', 'ena'],
      },
    ],
    housePrefixes: ['Val', 'Mont', 'Bel', 'Cor', 'Aur', 'Lor', 'Mar', 'Ver', 'Sol', 'Dor', 'Ash', 'Thorn', 'Hart', 'Bram', 'Crest', 'High', 'Raven', 'Gild', 'Silver', 'Iron', 'Oak', 'Stone', 'Grey', 'Fair', 'Dawn', 'Vane', 'Clare', 'Hawk', 'Stag', 'Rose', 'Beau', 'Lang', 'Alder', 'Flint', 'Wren', 'Lark'],
    houseSuffixes: ['mont', 'fort', 'gard', 'crest', 'ward', 'mere', 'vale', 'hart', 'spire', 'croft', 'ley', 'ford', 'wood', 'moor', 'well', 'wick', 'gate', 'hall', 'brook', 'ridge', 'holm', 'helm', 'born', 'stone', 'bourne', 'stead'],
    placeOnsets: ['Val', 'Cor', 'Mont', 'Bel', 'Cast', 'Aur', 'Sol', 'Clar', 'Mar', 'Ver', 'Dor', 'Lor', 'Roch', 'Cal', 'Fau', 'Ser', 'Taur', 'Brin', 'Cael', 'Edr', 'Gal', 'Lir', 'Nor', 'Pel', 'Riv', 'Tal', 'Ald', 'Bram', 'Est', 'Fen', 'Avel', 'Camber', 'Caron', 'Elver', 'Falin', 'Laven', 'Rav', 'Vesper', 'Chil', 'Glast', 'Hen', 'Ken', 'Mal', 'Win', 'Dun', 'Arl', 'Beren', 'Morl', 'Taren'],
    placeMiddles: ['en', 'ar', 'or', 'al', 'is', 'er', 'an', 'el', 'ol', 'in', 'et'],
    placeEndings: ['ia', 'or', 'on', 'um', 'is', 'en', 'as', 'ar', 'el', 'os', 'a', 'ham', 'bury', 'wick', 'ford', 'ton', 'ville'],
    compoundRoots: ['Amber', 'Alder', 'Ash', 'Barley', 'Bay', 'Beech', 'Bell', 'Birch', 'Briar', 'Bramble', 'Broom', 'Cairn', 'Cedar', 'Chalk', 'Cinder', 'Clover', 'Copper', 'Coral', 'Crown', 'Dawn', 'Dusk', 'Elder', 'Elm', 'Fallow', 'Fawn', 'Fern', 'Flint', 'Fox', 'Gale', 'Garnet', 'Gild', 'Gorse', 'Granite', 'Grey', 'Hart', 'Hawk', 'Hazel', 'Heather', 'Heron', 'Hollow', 'Holly', 'Hound', 'Ivory', 'Jasper', 'Kestrel', 'King', 'Lark', 'Laurel', 'Linden', 'Mallow', 'Maple', 'Meadow', 'Mist', 'Moss', 'Myrtle', 'Nettle', 'Ochre', 'Orchard', 'Osprey', 'Oak', 'Pale', 'Pearl', 'Pine', 'Plum', 'Red', 'Reed', 'Roan', 'Robin', 'Rook', 'Rose', 'Rowan', 'Russet', 'Rye', 'Sable', 'Saffron', 'Sage', 'Scarlet', 'Shale', 'Silver', 'Slate', 'Sorrel', 'Stag', 'Star', 'Stone', 'Swan', 'Tansy', 'Thistle', 'Thorn', 'Thyme', 'Vesper', 'Violet', 'Wheat', 'White', 'Willow', 'Wren', 'Yarrow', 'Yew', 'Iron', 'Fair', 'Gold', 'Bright', 'Swift', 'Twin'],
    compoundSuffixes: ['ford', 'burg', 'haven', 'spire', 'vale', 'cross', 'watch', 'hall', 'keep', 'wick', 'dell', 'holm', 'glen', 'reach', 'stead', 'crest', 'gate', 'hurst', 'leigh', 'mere', 'moor', 'ridge', 'shire', 'ton', 'well', 'wood', 'worth', 'bury', 'bridge', 'field', 'croft', 'stow', 'brook', 'green', 'minster'],
    coastalSuffixes: ['port', 'bay', 'haven', 'cove', 'quay', 'mouth', 'point', 'strand', 'tide', 'wharf', 'head', 'ness', 'landing', 'bar'],
    mountainSuffixes: ['crag', 'peak', 'tor', 'pass', 'hold', 'eyrie', 'cairn', 'cliff', 'ridge', 'spire', 'scar', 'fell', 'watch', 'saddle'],
    forestSuffixes: ['wood', 'glade', 'grove', 'hurst', 'holt', 'shaw', 'bough', 'frith', 'copse', 'chase', 'lea', 'bower'],
    realmEndings: [
          // Classical & Imperial Sovereignties (e.g. Valoria, Aurelia, Cascadia)
          'ia', 'oria', 'ea', 'aine', 'en', 'or', 'on', 'um', 'a', 'ana',
          'ania', 'ara', 'aria', 'ance', 'ence', 'enne', 'ica', 'inia', 'ois', 'eia',
          'ion', 'onia', 'uria', 'elia', 'itia', 'al', 'ar',

          // Feudal & Marcher Jurisdictions (e.g. Valmark, Corwald, Westmarch)
          'land', 'mark', 'march', 'gard', 'mont', 'burg', 'burgh', 'heim',
          'wald', 'berg', 'stein', 'reich', 'gau', 'mar', 'dor', 'stead', 'hold',
          'fief', 'tract', 'bawn',

          // Natural Topography & Territory (e.g. Ashvale, Highreach, Ravenmoor)
          'reach', 'vale', 'dale', 'weald', 'moor', 'mere', 'ford', 'haven',
          'strand', 'ridge', 'crest', 'glen', 'fell', 'dell', 'down', 'fold',
          'fen', 'coast', 'shore', 'gate', 'spire', 'basin',

          // Archaic & High Chivalric Roots (e.g. Valenor, Mordor, Elenyr)
          'tir', 'nor', 'mor', 'ath', 'eth', 'yr', 'iel', 'wyn', 'ton', 'tier',
        ],    
    burgQualifiers: ['Old', 'New', 'High', 'Low', 'East', 'West', 'North', 'South', 'Port', 'Fort', 'Saint', 'Fair', 'Upper', 'Lower'],
  },
  skaldic: {
    maleOnsets: ['Rag', 'Tor', 'Bjor', 'Eir', 'Sig', 'Hal', 'Sven', 'Ulf', 'Ivar', 'Styr', 'Har', 'Knut', 'Leif', 'Olav', 'Skal', 'Gunn', 'Jor', 'Sten', 'Vig', 'Asg', 'Dag', 'Frey', 'Grim', 'Hak', 'Magn', 'Orm', 'Rolf', 'Arn', 'Bal', 'Egil', 'Fin', 'Geir', 'Hjal', 'Ket', 'Odd', 'Snor', 'Thor', 'Tryg'],
    maleMiddles: ['ar', 'or', 'ur', 'en', 'al', 'ir', 'an', 'ol'],
    maleEndings: ['stein', 'orn', 'ik', 'urd', 'var', 'gar', 'ald', 'ulf', 'rik', 'en', 'mund', 'son', 'brand', 'dir', 'grim', 'vald', 'olf', 'mar', 'sten', 'fast', 'ar'],
    femaleOnsets: ['Ast', 'Frey', 'Sig', 'Hil', 'Ing', 'Thyr', 'Bryn', 'Gud', 'Gunn', 'Siv', 'Run', 'Helg', 'Skad', 'Alv', 'Dag', 'Eir', 'Frid', 'Hall', 'Jor', 'Kar', 'Liv', 'Nan', 'Rag', 'Solv', 'Tov', 'Unn', 'Vig', 'Ber', 'Dis', 'Gyd', 'Ida', 'Thor', 'Ulf'],
    femaleMiddles: ['a', 'i', 'e', 'ar', 'or', 'ul', 'en'],
    femaleEndings: ['id', 'a', 'da', 'sa', 'rid', 'hild', 'run', 'dis', 'gerd', 'veig', 'borg', 'ny', 'la', 'vor', 'lin', 'unn', 'frid', 'heid'],
    housePrefixes: ['Hrim', 'Storm', 'Hrafn', 'Ulf', 'Sjo', 'Skald', 'Fjord', 'Bryn', 'Snjo', 'Skjold', 'Jarn', 'Nord', 'Furu', 'Birki', 'Raud', 'Svart', 'Hvit', 'Kald', 'Gull', 'Silfr', 'Vind', 'Krag', 'Hauk', 'Skar', 'Varg', 'Eik', 'Rune', 'Rav', 'Jarl', 'Tind', 'Kjol', 'Svane', 'Alv'],
    houseSuffixes: ['son', 'skjold', 'hjelm', 'spyd', 'bryn', 'brand', 'vik', 'mark', 'borg', 'fjell', 'horn', 'vakt', 'kjol', 'krone', 'gard', 'ulv', 'grim', 'hjerte', 'klo'],
    placeOnsets: ['Skal', 'Fjor', 'Hrim', 'Norr', 'Valk', 'Sval', 'Kald', 'Drak', 'Bryn', 'Gunn', 'Hauk', 'Ragn', 'Skag', 'Ulv', 'Vind', 'Berg', 'Dyr', 'Glim', 'Hval', 'Kjol', 'Bir', 'Eid', 'Foss', 'Grim', 'Lind', 'Rost', 'Skir', 'Halv', 'Knar', 'Sol', 'Torn', 'Vester', 'Oster', 'Hjel', 'Stor', 'Eld', 'Sker', 'Krag', 'Alv', 'Birk', 'Dal', 'Eik', 'Fisk', 'Haf', 'Kaup', 'Lang', 'Mjol', 'Nid', 'Svart'],
    placeMiddles: ['a', 'o', 'e', 'i', 'u', 'ar', 'or', 'en', 'al'],
    placeEndings: ['vik', 'fjord', 'heim', 'gard', 'nes', 'dal', 'holm', 'stad', 'mark', 'berg', 'sund', 'by', 'ey', 'vann', 'fell', 'havn', 'foss', 'borg', 'strand'],
    compoundRoots: ['Hrim', 'Snjo', 'Skar', 'Furu', 'Birki', 'Varg', 'Bjorn', 'Elg', 'Hval', 'Sel', 'Hrafn', 'Lom', 'Sule', 'Lunde', 'Tind', 'Kjol', 'Seil', 'Hagl', 'Is', 'Krag', 'Skifer', 'Or', 'Mist', 'Storm', 'Flo', 'Salt', 'Kald', 'Hvit', 'Gra', 'Svart', 'Nord', 'Skald', 'Rune', 'Rav', 'Svane', 'Silfr', 'Jarn', 'Flint', 'Mose', 'Sjo', 'Lang', 'Djup', 'Vill'],
    compoundSuffixes: ['vik', 'heim', 'gard', 'dal', 'holm', 'stad', 'by', 'nes', 'mark', 'fjell', 'vakt', 'havn', 'borg', 'torg', 'lund', 'foss', 'strand', 'ey', 'sund'],
    coastalSuffixes: ['vik', 'fjord', 'sund', 'nes', 'havn', 'strand', 'ey', 'holm', 'brygge', 'skjaer'],
    mountainSuffixes: ['fjell', 'berg', 'tind', 'horn', 'pass', 'skar', 'borg', 'kamm', 'rygg'],
    forestSuffixes: ['skov', 'holt', 'lund', 'mo', 'myr', 'hage'],
    realmEndings: [
      'mark', 'heim', 'gard', 'land', 'fjord', 'vik', 'rike', 'stein', 'berg',
      'dal', 'nes', 'sund', 'holm', 'havn', 'ey', 'stad', 'skov', 'by', 'ia', 'ar',
      'vang', 'fjell', 'borg', 'strand', 'myr', 'lund', 'mork', 'voll', 'kyst', 'skard',
    ],
    burgQualifiers: ['Norr', 'Suder', 'Vester', 'Oster', 'Gamle', 'Ny', 'Hoy', 'Kald', 'Hvit', 'Salt'],
  },
  qadiri: {
    maleOnsets: ['Tar', 'Mal', 'Ziy', 'Sul', 'Far', 'Rash', 'Har', 'Niz', 'Ibr', 'Sel', 'Qad', 'Zam', 'Jaf', 'Hak', 'Kar', 'Nas', 'Om', 'Raf', 'Sal', 'Waz', 'Yus', 'Zah', 'Am', 'Bas', 'Daw', 'Fad', 'Ghal', 'Ham', 'Az', 'Bar', 'Fais', 'Ghaz', 'Hish', 'Idr', 'Khal', 'Marw', 'Mun', 'Shaf', 'Wal'],
    maleMiddles: ['a', 'i', 'u', 'ar', 'al', 'im', 'an', 'ir', 'az'],
    maleEndings: ['iq', 'ik', 'ad', 'an', 'id', 'un', 'ar', 'im', 'ur', 'is', 'eem', 'ah', 'ir', 'al', 'ud', 'in', 'ib', 'am', 'uf', 'ith'],
    femaleOnsets: ['Sor', 'Yas', 'Fat', 'Lay', 'Zah', 'Sam', 'Noor', 'Am', 'Ran', 'Dal', 'Az', 'Far', 'Hab', 'Jam', 'Kal', 'Lub', 'Mar', 'Nad', 'Qam', 'Saf', 'Tah', 'Waf', 'Zay', 'Lat', 'Mun', 'Naf', 'Sal', 'Shad', 'Zul', 'Aish', 'Bas', 'Dun', 'Hal', 'Khad', 'Lail', 'Nis', 'Suh'],
    femaleMiddles: ['a', 'i', 'ay', 'ir', 'al', 'an', 'im', 'ur'],
    femaleEndings: ['a', 'ya', 'in', 'ah', 'ra', 'ia', 'een', 'ila', 'ima', 'iya', 'an', 'isa', 'ida', 'aya', 'min', 'ma', 'yam'],
    housePrefixes: ['Miraj', 'Sina', 'Rashid', 'Mansur', 'Qadir', 'Zahir', 'Kamil', 'Nasir', 'Farid', 'Tariq', 'Hakim', 'Jafar', 'Karim', 'Latif', 'Majid', 'Nadir', 'Qasim', 'Rafiq', 'Sadiq', 'Tahir', 'Wahid', 'Yasin', 'Zafar', 'Badr', 'Fajr', 'Hilal', 'Murad', 'Sabr', 'Shams', 'Qamar', 'Najm', 'Rimal', 'Saqr', 'Asad'],
    houseSuffixes: ['zadeh', 'dar', 'khan', 'burj', 'badr', 'najm', 'noor', 'bab', 'qasr', 'saqr', 'shams', 'din', 'malik', 'shah', 'mir', 'bek'],
    housePrefixParticle: 'Al-',
    houseParticleStems: ['Mansur', 'Rashid', 'Qadir', 'Zahir', 'Kamil', 'Nasir', 'Farid', 'Tariq', 'Hakim', 'Jafar', 'Karim', 'Latif', 'Majid', 'Nadir', 'Qasim', 'Rafiq', 'Sadiq', 'Tahir', 'Wahid', 'Yasin', 'Zafar', 'Badr', 'Murad', 'Aziz', 'Harith', 'Ziyad', 'Marwan', 'Hamid', 'Ghalib', 'Salim', 'Walid', 'Fadil', 'Khatib', 'Sharik'],
    placeOnsets: ['Qad', 'Zir', 'Mar', 'Sam', 'Tar', 'Kar', 'Nas', 'Shab', 'Dar', 'Khaz', 'Mahr', 'Sab', 'Tad', 'Wad', 'Zah', 'Bahr', 'Fay', 'Ghad', 'Hadr', 'Jaz', 'Kuf', 'Naf', 'Qasr', 'Riy', 'Tab', 'Yab', 'Zuf', 'Harr', 'Khor', 'Zab', 'Amir', 'Azr', 'Bahir', 'Faris', 'Ghal', 'Hamr', 'Jafar', 'Murad', 'Najm', 'Qamar', 'Sahl', 'Zafar', 'Asad', 'Bakr', 'Fajr', 'Has', 'Jabal', 'Misk', 'Noor', 'Rawd'],
    placeMiddles: ['a', 'i', 'u', 'ar', 'al', 'an', 'ir', 'ay', 'as', 'ad'],
    placeEndings: ['a', 'ah', 'an', 'ar', 'at', 'id', 'in', 'ir', 'iya', 'un', 'ur', 'abad', 'qasr', 'ayn', 'stan', 'pur', 'iyya'],
    compoundRoots: ['Shams', 'Qamar', 'Hilal', 'Najm', 'Rimal', 'Milh', 'Harir', 'Murr', 'Saqr', 'Ghazal', 'Jamal', 'Aqiq', 'Fayruz', 'Nuhas', 'Dhahab', 'Fidda', 'Zaytun', 'Tamar', 'Lawz', 'Lulu', 'Burj', 'Ayn', 'Wadi', 'Sahl', 'Hamra', 'Bayda', 'Khadra', 'Zarqa', 'Misk', 'Zafaran', 'Nakhla', 'Qasr', 'Bahr'],
    compoundSuffixes: ['abad', 'qasr', 'shahr', 'bandar', 'marsa', 'kala', 'burj', 'ayn', 'wadi', 'bazar', 'suq', 'sarai', 'stan', 'gah', 'bab', 'bir'],
    coastalSuffixes: ['bandar', 'marsa', 'bahr', 'sahel', 'mina', 'khaliq', 'ras', 'jazira'],
    mountainSuffixes: ['jabal', 'kuh', 'darband', 'qasr', 'kala', 'shakh', 'aqaba'],
    forestSuffixes: ['bustan', 'janna', 'nakhil', 'rawda', 'bagh', 'ghaba'],
    realmEndings: [
      'iya', 'iyya', 'iyah', 'a', 'ah', 'at', 'an', 'ayn', 'ia', 'al',
      'in', 'un', 'ar', 'ir', 'ur', 'wan', 'ran', 'dan', 'ad', 'id',
      'ud', 'dar', 'een', 'ana', 'iyat', 'oon', 'man',
      'stan', 'istan', 'abad', 'shahr', 'gan', 'kan', 'zar', 'gah', 'van',
      'sar', 'marz', 'ian', 'shan', 'jan', 'zan', 'ban',
      'qasr', 'rud', 'kuh', 'dasht', 'bahr', 'wadi', 'bandar', 'kand',
      'pur', 'nahar', 'jabal', 'burj', 'marsa',
    ],
    burgQualifiers: ['Al-', 'Qasr', 'Bab', 'Ayn', 'Wadi', 'Bir', 'Bandar', 'Jabal', 'Ras', 'Medinat'],
  },
  sylvathi: {
    maleOnsets: ['Cael', 'Fael', 'Aer', 'Silv', 'Bran', 'Row', 'Eam', 'Gar', 'Kael', 'Ther', 'Lir', 'Or', 'Tad', 'Corm', 'Dair', 'Fin', 'Gwyn', 'Ior', 'Lor', 'Mael', 'Nial', 'Ois', 'Rian', 'Sor', 'Tal', 'Vael', 'Bryn', 'Cian', 'Darr', 'Ail', 'Cad', 'Con', 'Decl', 'Ferg', 'Geth', 'Ow'],
    maleMiddles: ['a', 'e', 'i', 'o', 'an', 'ar', 'el', 'or', 'al'],
    maleEndings: ['um', 'an', 'on', 'oc', 'en', 'in', 'ach', 'yr', 'yn', 'eth', 'ir', 'orn', 'as', 'iel', 'aid', 'wyn', 'wen', 'ac'],
    femaleOnsets: ['Maev', 'Rhian', 'Mor', 'Elow', 'Niam', 'Bri', 'Lyr', 'Fion', 'Syl', 'Ais', 'Bron', 'Ciar', 'Deir', 'Eil', 'Fael', 'Gwen', 'Iol', 'Keir', 'Lian', 'Mair', 'Orl', 'Rois', 'Tam', 'Ygr', 'Cer', 'Elv', 'Luth', 'Vael', 'Ari', 'Catr', 'En', 'Mab', 'Ser', 'Teg'],
    femaleMiddles: ['a', 'e', 'i', 'ia', 'el', 'en', 'an', 'ir', 'or'],
    femaleEndings: ['e', 'a', 'en', 'an', 'yn', 'ia', 'ith', 'wen', 'lin', 'na', 'ra', 'is', 'eth', 'ara', 'wyn', 'id', 'elle', 'in'],
    housePrefixes: ['Gwern', 'Derw', 'Eithin', 'Rhedyn', 'Bedw', 'Celyn', 'Criafol', 'Llwyn', 'Dail', 'Carw', 'Dryw', 'Alarch', 'Bronwen', 'Seren', 'Lloer', 'Gwlith', 'Niwl', 'Gwyrdd', 'Arian', 'Glas', 'Nant', 'Glyn', 'Coed', 'Mael', 'Cael', 'Telyn', 'Ael', 'Bri', 'Bryn', 'Gwen', 'Morv'],
    houseSuffixes: ['coed', 'glyn', 'nant', 'llwyd', 'bren', 'dwr', 'gwyn', 'glas', 'rhos', 'maen', 'caer', 'llys', 'awel', 'seren', 'ffrwd', 'garn', 'bryn', 'aber', 'llan'],
    placeOnsets: ['Syl', 'Ael', 'Bri', 'Cael', 'Dor', 'Eir', 'Fael', 'Glyn', 'Hyr', 'Ily', 'Kael', 'Lir', 'Mael', 'Nym', 'Oir', 'Pry', 'Rhi', 'Syr', 'Tir', 'Vael', 'Wyn', 'Arb', 'Bryn', 'Caer', 'Gwen', 'Llan', 'Rath', 'Aber', 'Ard', 'Carn', 'Glan', 'Nant', 'Tref', 'Aven', 'Elan', 'Loth', 'Morv', 'Thal', 'Vyr', 'Brech', 'Corw', 'Deri', 'Eryn', 'Fron', 'Gwern', 'Kilm', 'Llyn', 'Maen', 'Ros', 'Taly'],
    placeMiddles: ['a', 'e', 'i', 'o', 'ae', 'an', 'el', 'ir', 'or', 'yn'],
    placeEndings: ['is', 'en', 'ar', 'on', 'yr', 'ael', 'yn', 'eth', 'or', 'ia', 'ell', 'an', 'och', 'wy', 'glas', 'more', 'wen', 'coed'],
    compoundRoots: ['Derw', 'Gwern', 'Bedw', 'Celyn', 'Eithin', 'Rhedyn', 'Cennin', 'Grug', 'Lili', 'Gwlith', 'Niwl', 'Lloer', 'Seren', 'Gwawr', 'Arian', 'Gwyrdd', 'Glas', 'Carw', 'Hydd', 'Dryw', 'Alarch', 'Nant', 'Ffynnon', 'Meillion', 'Llwyn', 'Cadno', 'Broch', 'Eryn', 'Maen', 'Ros'],
    compoundSuffixes: ['glyn', 'coed', 'nant', 'aber', 'caer', 'llan', 'bryn', 'maen', 'llyn', 'ffrwd', 'ddol', 'rhos', 'llys', 'garn', 'dinas', 'porth', 'tref', 'gwern'],
    coastalSuffixes: ['porth', 'aber', 'traeth', 'ynys', 'morfa', 'cwm', 'bae', 'glan'],
    mountainSuffixes: ['carn', 'ben', 'pen', 'moel', 'craig', 'bwlch', 'mynydd', 'cefn'],
    forestSuffixes: ['coed', 'llwyn', 'ffridd', 'glyn', 'eryn', 'gwern'],
    realmEndings: [
      'ed', 'wyd', 'gwyn', 'llan', 'caer', 'coed', 'mor', 'tir', 'dwr', 'nant',
      'glyn', 'yn', 'ia', 'eth', 'on', 'wen', 'ael', 'rath', 'dinas', 'llys',
      'bro', 'rhos', 'maen', 'bryn', 'aber', 'garn', 'ffrwd', 'ar', 'en', 'or',
    ],
    burgQualifiers: ['Caer', 'Llan', 'Dun', 'Glyn', 'Llyn', 'Aber', 'Tref', 'Hen', 'Gwyn', 'Gwyrdd'],
  },
  kharaz: {
    maleOnsets: ['Krag', 'Tor', 'Bar', 'Durg', 'Kaz', 'Grom', 'Thor', 'Gim', 'Balth', 'Brok', 'Dain', 'Dwal', 'Far', 'Fund', 'Gror', 'Khor', 'Mor', 'Nain', 'Nor', 'Or', 'Rur', 'Skar', 'Ulf', 'Vorn', 'Zul', 'Drak', 'Khar', 'Bof', 'Bom', 'Bur', 'Dor', 'Dur', 'Gund', 'Hal', 'Karg', 'Mur', 'Oin', 'Urg'],
    maleMiddles: ['a', 'o', 'u', 'ar', 'or', 'ur', 'in', 'im', 'al'],
    maleEndings: ['ak', 'ek', 'in', 'or', 'un', 'ar', 'im', 'il', 'din', 'grim', 'dur', 'gar', 'rik', 'mar', 'ik', 'und', 'kar', 'bar', 'drin'],
    femaleOnsets: ['Helg', 'Kar', 'Dag', 'Val', 'Borg', 'Thor', 'Ber', 'Sig', 'Brun', 'Astr', 'Bryn', 'Dis', 'Frid', 'Gerd', 'Grim', 'Hild', 'Ing', 'Jor', 'Katr', 'Mag', 'Nann', 'Orl', 'Run', 'Skad', 'Tov', 'Ulv', 'Yrs', 'Beld', 'Gund', 'Huld', 'Kor', 'Ragn'],
    femaleMiddles: ['a', 'i', 'o', 'u', 'ar', 'or', 'il', 'un', 'al'],
    femaleEndings: ['a', 'i', 'na', 'da', 'hild', 'ra', 'run', 'ka', 'ga', 'dis', 'la', 'va', 'ma', 'grid'],
    housePrefixes: ['Khar', 'Durn', 'Grim', 'Kaz', 'Thar', 'Grom', 'Balg', 'Drak', 'Hrok', 'Krag', 'Malg', 'Norg', 'Ralg', 'Thrag', 'Gund', 'Kadr', 'Morn', 'Narg', 'Zorn', 'Dorg', 'Hald', 'Kald', 'Varg', 'Bhor', 'Dwal', 'Ghor', 'Khor', 'Mhor', 'Thul', 'Zhal', 'Skar', 'Tarn'],
    houseSuffixes: ['drin', 'grim', 'gor', 'bar', 'kar', 'rak', 'zul', 'durn', 'thrum', 'kadr', 'vorn', 'khaz', 'gund', 'morn', 'zorn', 'ak', 'ek', 'ik', 'ok', 'uk', 'helm', 'hold'],
    placeOnsets: ['Khar', 'Durn', 'Grim', 'Kaz', 'Thar', 'Bar', 'Grom', 'Nul', 'Ruk', 'Skar', 'Tor', 'Urz', 'Vorn', 'Zul', 'Balg', 'Drak', 'Falg', 'Gald', 'Hrok', 'Krag', 'Malg', 'Norg', 'Ralg', 'Thrag', 'Gund', 'Kadr', 'Morn', 'Narg', 'Zorn', 'Bram', 'Dorg', 'Hald', 'Kald', 'Tarn', 'Varg', 'Bhor', 'Dwal', 'Ghor', 'Khor', 'Mhor', 'Thul', 'Zhal'],
    placeMiddles: ['a', 'o', 'u', 'ar', 'or', 'ur', 'az', 'ak', 'al'],
    placeEndings: ['az', 'ak', 'un', 'or', 'im', 'ul', 'ar', 'ek', 'ok', 'ur', 'dum', 'hold', 'delve', 'hall', 'crag', 'gate', 'peak', 'kar', 'ung'],
    compoundRoots: ['Khar', 'Durn', 'Kaz', 'Balg', 'Drak', 'Krag', 'Malg', 'Norg', 'Thrag', 'Gund', 'Kadr', 'Morn', 'Zorn', 'Bhor', 'Dwal', 'Ghor', 'Khor', 'Thul', 'Zhal', 'Skar', 'Tarn', 'Brak', 'Gral', 'Hrak', 'Krum', 'Snor', 'Vrak', 'Gror', 'Thror', 'Nain'],
    compoundSuffixes: ['dum', 'kar', 'hold', 'delve', 'kadr', 'gund', 'zorn', 'khaz', 'durn', 'gate', 'vault', 'forge', 'cairn', 'crag', 'tor', 'ung', 'bar', 'ak'],
    coastalSuffixes: ['havn', 'quay', 'dock', 'skerry', 'fjord', 'port', 'vik'],
    mountainSuffixes: ['dum', 'kadr', 'kar', 'crag', 'delve', 'hold', 'peak', 'tor', 'vault', 'zorn'],
    forestSuffixes: ['holt', 'timber', 'pine', 'larch', 'skov'],
    realmEndings: [
      'kar', 'az', 'dum', 'hold', 'kadr', 'gund', 'ung', 'zorn', 'bar', 'gor',
      'grim', 'vorn', 'khaz', 'durn', 'orn', 'ak', 'ul', 'rak', 'tor', 'drin',
      'zul', 'morn', 'thrum', 'crag', 'delve', 'burg', 'mark', 'heim', 'stan', 'ar',
    ],
    burgQualifiers: ['Karak', 'Kazad', 'Durn', 'High', 'Deep', 'Old', 'Upper', 'Lower', 'Outer', 'Inner'],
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
    placeOnsets: ['Akr', 'Alth', 'Amas', 'Ambr', 'Anax', 'Arch', 'Argyr', 'Astr', 'Athan', 'Chrys', 'Dal', 'Demet', 'Dion', 'Dor', 'Dyrr', 'Edess', 'Elen', 'Euch', 'Evr', 'Heli', 'Herak', 'Ikar', 'Kal', 'Kast', 'Kall', 'Kyr', 'Laod', 'Leon', 'Lyk', 'Mak', 'Mel', 'Myst', 'Nea', 'Olymp', 'Orest', 'Porph', 'Sel', 'Serd', 'Strat', 'Thal', 'Theod', 'Zeno', 'Kor', 'Nik', 'Perg', 'Rhod', 'Sard', 'Smyr', 'Tars'],
    placeMiddles: ['a', 'e', 'o', 'al', 'an', 'ar', 'en', 'ol', 'on', 'is'],
    placeEndings: ['polis', 'kastron', 'ia', 'on', 'ion', 'eia', 'ous', 'os', 'aia', 'eion', 'liman', 'is', 'a'],
    compoundRoots: ['Chryso', 'Porphyro', 'Argyro', 'Leuko', 'Melan', 'Helio', 'Thalasso', 'Daphno', 'Kestro', 'Pharo', 'Marmaro', 'Kallo', 'Agio', 'Stauro', 'Basili', 'Theodo', 'Nikepho', 'Stephano', 'Kyro', 'Palo', 'Neo', 'Proto', 'Makro', 'Akro', 'Xantho', 'Kyano', 'Rhodo', 'Petro', 'Pyro', 'Kyr'],
    compoundSuffixes: ['polis', 'kastron', 'liman', 'agora', 'pyrgos', 'petra', 'tholos', 'chora', 'kome', 'skala', 'nesos', 'pharos'],
    coastalSuffixes: ['liman', 'polis', 'pharos', 'skala', 'nesos', 'aktia', 'ormos'],
    mountainSuffixes: ['kastron', 'oros', 'petra', 'pyrgos', 'kleisoura', 'akron'],
    forestSuffixes: ['alsos', 'daphne', 'drymos', 'chora', 'kome'],
    realmEndings: [
      'ia', 'eia', 'aia', 'ea', 'on', 'ion', 'os', 'as', 'is', 'alia',
      'ania', 'eria', 'oria', 'uria', 'itis', 'atis', 'ika', 'ikon', 'ada', 'ena',
      'eion', 'aion', 'ateia', 'atea', 'issa', 'essa', 'ina', 'inos', 'ous', 'ounta',
      'polis', 'opolis', 'oupolis', 'kastron', 'pyrgos', 'petra', 'kome', 'chora',
      'tholos', 'bourgo', 'nesos', 'liman', 'limen', 'akti', 'skala', 'aktia', 'oros', 'nisi',
    ],
    burgQualifiers: ['Nea', 'Palaia', 'Agia', 'Liman', 'Oros', 'Megas', 'Ano', 'Kato'],
  },
  steppic: {
    maleOnsets: ['Tem', 'Bat', 'Alt', 'Sub', 'Ber', 'Jeb', 'Kub', 'Oged', 'Chag', 'Tol', 'Bay', 'Kha', 'Teng', 'Hul', 'Noy', 'Sar', 'Tim', 'Yek', 'Khas', 'Tog', 'Bur', 'Mung', 'Qad', 'Suld', 'Abag', 'Algh', 'Argh', 'Baid', 'Ghaz', 'Joch', 'Kaid', 'Kuch', 'Meng', 'Nog', 'Ord', 'Sart', 'Toqt'],
    maleMiddles: ['u', 'a', 'o', 'ar', 'ur', 'ul', 'an', 'ei', 'al'],
    maleEndings: ['ur', 'ai', 'an', 'khan', 'tai', 'tu', 'gu', 'chi', 'ge', 'luk', 'bei', 'ar', 'ok', 'in', 'gun', 'buqa', 'temur', 'bayan'],
    femaleOnsets: ['Bort', 'Sorg', 'Alt', 'Khot', 'Chab', 'Mand', 'Oel', 'Tor', 'Yel', 'Sar', 'Nerg', 'Esen', 'Khut', 'Gho', 'Bul', 'Al', 'Tset', 'Munk', 'Bol', 'Ul', 'Aiy', 'Bay', 'Chich', 'Doq', 'Erd', 'Gol', 'Khor', 'Nar', 'Orq', 'Qut', 'Sain', 'Zay'],
    femaleMiddles: ['a', 'e', 'u', 'i', 'ul', 'an', 'or', 'al'],
    femaleEndings: ['e', 'a', 'ui', 'un', 'in', 'khai', 'tan', 'jin', 'lan', 'dai', 'cheg', 'gol', 'ni'],
    housePrefixes: ['Altan', 'Borj', 'Qara', 'Bay', 'Naim', 'Ker', 'Merk', 'Oir', 'Jalay', 'Suld', 'Khor', 'Tatar', 'Orkh', 'Chag', 'Ong', 'Qong', 'Torg', 'Barl', 'Durb', 'Mang', 'Qip', 'Tum', 'Yek', 'Tengri', 'Shonqor', 'Bayan', 'Temur', 'Arslan'],
    houseSuffixes: ['gin', 'khai', 'tai', 'urdu', 'baatar', 'mergen', 'chi', 'kor', 'yurt', 'dar', 'bek', 'noyan', 'ar', 'an'],
    placeOnsets: ['Orkh', 'Sar', 'Balk', 'Tar', 'Khot', 'Ul', 'Teng', 'Bat', 'Kyz', 'Otr', 'Sigh', 'Bal', 'Khov', 'Sel', 'Tuv', 'Aks', 'Besh', 'Chach', 'Jend', 'Kerk', 'Qar', 'Shash', 'Suy', 'Urg', 'Altan', 'Argh', 'Bayan', 'Chag', 'Dar', 'Erden', 'Khaid', 'Khas', 'Noyan', 'Ordu', 'Qagan', 'Tem', 'Tog', 'Baid', 'Kip', 'Kub', 'Oged', 'Sart', 'Sub', 'Tul'],
    placeMiddles: ['a', 'o', 'u', 'ar', 'al', 'or', 'ul', 'as', 'an'],
    placeEndings: ['ordu', 'bulak', 'kum', 'kent', 'su', 'kol', 'tagh', 'nor', 'qala', 'tepe', 'azar', 'ar', 'ai', 'un'],
    compoundRoots: ['Altan', 'Qara', 'Ak', 'Kyzyl', 'Kok', 'Ulan', 'Tengri', 'Boran', 'Yel', 'Shonqor', 'Bori', 'Qaplan', 'Tulp', 'Su', 'Qamish', 'Tuz', 'Kun', 'Qash', 'Bulgun', 'Qum', 'Temur', 'Bayan', 'Sain', 'Arslan', 'Orkhon', 'Sary', 'Ching', 'Tumen'],
    compoundSuffixes: ['ordu', 'bulak', 'kum', 'kent', 'kol', 'tagh', 'nor', 'qala', 'tepe', 'kurgan', 'su', 'balyq', 'sarai', 'yurt'],
    coastalSuffixes: ['liman', 'su', 'kol', 'nor', 'bandar', 'qala'],
    mountainSuffixes: ['tagh', 'daban', 'kurgan', 'qaya', 'bel'],
    forestSuffixes: ['urman', 'qara', 'taiga', 'tugai'],
    realmEndings: [
      'ordu', 'stan', 'ulus', 'kagan', 'yurt', 'at', 'kar', 'khan', 'ar', 'sarai',
      'el', 'bay', 'kum', 'kent', 'bulak', 'tagh', 'nor', 'qala', 'il', 'az',
      'steppe', 'su', 'gol', 'muren', 'dar', 'baatar', 'tepe', 'kurgan', 'land', 'ia',
    ],
    burgQualifiers: ['Qara', 'Ak', 'Kyzyl', 'Altan', 'Ulan', 'Ordu', 'Bay', 'Kök'],
  },
  ostlandic: {
    maleOnsets: ['Vlad', 'Mir', 'Boles', 'Jar', 'Cas', 'Rost', 'Kaz', 'Vse', 'Drag', 'Rad', 'Bor', 'Ol', 'Ig', 'Stan', 'Prem', 'Lesz', 'Dob', 'Voj', 'Bog', 'Bron', 'Dan', 'Gleb', 'Korn', 'Lub', 'Prok', 'Rat', 'Slav', 'Sob', 'Vacl', 'Vel', 'Yur', 'Zbyg'],
    maleMiddles: ['o', 'i', 'a', 'is', 'os', 'em', 'av', 'ov', 'ol'],
    maleEndings: ['slav', 'mir', 'bor', 'mil', 'rad', 'ek', 'ik', 'ko', 'an', 'ov', 'en', 'gost', 'dar', 'eg', 'or'],
    femaleOnsets: ['Yar', 'Mil', 'Lud', 'Ol', 'Zof', 'Dan', 'Dob', 'Bron', 'Vlast', 'Ruz', 'Kras', 'Boh', 'Vlad', 'Jadw', 'Ksen', 'Mar', 'Vesn', 'Zlat', 'Anast', 'Boz', 'Drag', 'Evd', 'Hals', 'Ir', 'Kal', 'Lad', 'Nad', 'Rad', 'Stan', 'Ver', 'Zor'],
    femaleMiddles: ['a', 'o', 'i', 'is', 'an', 'il', 'av', 'os'],
    femaleEndings: ['slava', 'mila', 'na', 'ka', 'a', 'ina', 'ova', 'ya', 'enka', 'mira', 'rada', 'ica', 'ga'],
    housePrefixes: ['Rur', 'Piast', 'Prem', 'Vol', 'Gal', 'Mor', 'Chern', 'Nov', 'Bel', 'Kras', 'Zlat', 'Dubr', 'Ostr', 'Vilk', 'Medv', 'Sok', 'Ber', 'Tver', 'Suzd', 'Pol', 'Biel', 'Czart', 'Gol', 'Jabl', 'Kal', 'Lub', 'Obol', 'Pot', 'Radz', 'Sap', 'Trub', 'Zam'],
    houseSuffixes: ['ovich', 'sky', 'ov', 'ev', 'grad', 'mir', 'ek', 'in', 'ski', 'enko', 'chuk', 'ich', 'ak'],
    placeOnsets: ['Bel', 'Ber', 'Bog', 'Bor', 'Boz', 'Bron', 'Chern', 'Chelm', 'Dob', 'Dol', 'Drag', 'Dubr', 'Gal', 'Gnez', 'Gor', 'Grod', 'Hal', 'Jar', 'Kal', 'Kholm', 'Kras', 'Lad', 'Lub', 'Lut', 'Mir', 'Mor', 'Olm', 'Ostr', 'Pol', 'Rad', 'Rost', 'Slav', 'Sob', 'Stan', 'Tor', 'Vel', 'Vol', 'Vrat', 'Zlat', 'Zor', 'Bres', 'Gdan', 'Minsk', 'Plock', 'Psk', 'Ryaz', 'Smol', 'Suz', 'Tver', 'Viln', 'Vyb'],
    placeMiddles: ['o', 'a', 'i', 'og', 'es', 'or', 'ov', 'is', 'an'],
    placeEndings: ['grad', 'gorod', 'mir', 'ovo', 'ice', 'sk', 'ec', 'ov', 'law', 'pol', 'in', 'bor', 'no', 'ow', 'cz'],
    compoundRoots: ['Bely', 'Chern', 'Kras', 'Zlat', 'Serebr', 'Dub', 'Berez', 'Sosn', 'Volk', 'Medved', 'Sokol', 'Orel', 'Sneg', 'Moroz', 'Tuman', 'Brod', 'Kamen', 'Slav', 'Rad', 'Mir', 'Lipa', 'Klen', 'Yasen', 'Bor', 'Ozer', 'Nov', 'Star', 'Vel'],
    compoundSuffixes: ['grad', 'bor', 'mir', 'ov', 'ev', 'sk', 'pole', 'ostrog', 'kreml', 'most', 'gora', 'sloboda', 'holm', 'gorod'],
    coastalSuffixes: ['gdan', 'pristan', 'zalew', 'brzeg', 'port', 'most', 'kosa'],
    mountainSuffixes: ['gora', 'versh', 'skar', 'kamen', 'vrch', 'grod'],
    forestSuffixes: ['bor', 'dubrava', 'les', 'puszcza', 'gay', 'bereza'],
    realmEndings: [
      'ia', 'gard', 'grad', 'mor', 'ovia', 'ynia', 'sk', 'mir', 'zem', 'rus',
      'ania', 'land', 'mark', 'gorod', 'pol', 'slav', 'bor', 'ov', 'in', 'ec',
      'ina', 'ava', 'oria', 'en', 'or', 'ostrog', 'kraj', 'vel', 'holme', 'gora',
    ],
    burgQualifiers: ['Novy', 'Stary', 'Bely', 'Krasny', 'Veliky', 'Maly', 'Vysoky', 'Dolny'],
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
    placeOnsets: ['Alba', 'Alvar', 'Aran', 'Ast', 'Beltr', 'Cal', 'Cam', 'Cast', 'Castr', 'Cer', 'Clar', 'Coron', 'Est', 'Ferr', 'Flor', 'Garc', 'Gom', 'Har', 'Herr', 'Jer', 'Lar', 'Lor', 'Mend', 'Mir', 'Mont', 'Nav', 'Oliv', 'Osor', 'Pal', 'Plas', 'Ponc', 'Rib', 'Rond', 'Sant', 'Serr', 'Silv', 'Sor', 'Tar', 'Truj', 'Val', 'Veg', 'Villar', 'Avil', 'Burg', 'Cart', 'Cuen', 'Gran', 'Hues', 'Jaen', 'Logr', 'Mer', 'Mur', 'Pam', 'Sal', 'Seg', 'Zam'],
    placeMiddles: ['a', 'e', 'o', 'ar', 'al', 'on', 'or', 'el', 'as'],
    placeEndings: ['oza', 'edo', 'oba', 'illa', 'encia', 'os', 'ia', 'on', 'ar', 'al', 'azar', 'cruz', 'ena', 'era', 'iz', 'orca'],
    compoundRoots: ['Sierra', 'Monte', 'Rio', 'Valle', 'Sol', 'Luna', 'Estrella', 'Oro', 'Hierro', 'Piedra', 'Blanca', 'Roja', 'Negra', 'Verde', 'Azul', 'Cruz', 'Torre', 'Puente', 'Lobo', 'Halcon', 'Aguila', 'Ciervo', 'Olivo', 'Vega', 'Campo', 'Alba', 'Plata', 'Pino', 'Roble', 'Villa', 'Fuente', 'Viento', 'Rosa', 'Sal'],
    compoundSuffixes: ['castro', 'alcazar', 'puente', 'monte', 'valle', 'torre', 'real', 'vega', 'port', 'campo', 'mayor', 'nueva', 'alta', 'seca', 'villa', 'cruz'],
    coastalSuffixes: ['puerto', 'cala', 'bahia', 'mar', 'costa', 'faro', 'isla', 'playa', 'rada'],
    mountainSuffixes: ['sierra', 'pico', 'paso', 'pena', 'cerro', 'roca', 'alto', 'cumbres'],
    forestSuffixes: ['bosque', 'encinar', 'soto', 'selva', 'pinar', 'alameda'],
    realmEndings: [
      'ia', 'ona', 'erra', 'ar', 'al', 'leon', 'illa', 'uria', 'icia', 'ara',
      'oza', 'edo', 'encia', 'castro', 'monte', 'valle', 'vega', 'oria', 'en', 'or',
      'ana', 'ania', 'ierra', 'marca', 'sol', 'cruz', 'alcazar', 'era', 'az',
    ],
    burgQualifiers: ['San', 'Santa', 'Villa', 'Puerto', 'Monte', 'Sierra', 'Nueva', 'Vieja', 'Alta', 'Real'],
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
    placeOnsets: ['Alb', 'Anc', 'Aqu', 'Ard', 'Bar', 'Bel', 'Cand', 'Cap', 'Cast', 'Catt', 'Chiog', 'Cor', 'Dand', 'Dor', 'Fal', 'Fam', 'Fiesc', 'Fium', 'Fosc', 'Gaet', 'Grad', 'Grim', 'Laur', 'Lor', 'Mar', 'Mess', 'Mir', 'Moc', 'Mor', 'Ors', 'Orv', 'Otr', 'Pes', 'Port', 'Priul', 'Quer', 'Riv', 'Ros', 'Sal', 'San', 'Sir', 'Spal', 'Spin', 'Stroz', 'Tar', 'Torn', 'Tran', 'Val', 'Zor', 'Berg', 'Bres', 'Cag', 'Ferr', 'Mant', 'Pad', 'Parm', 'Rim', 'Sav', 'Sien', 'Ver'],
    placeMiddles: ['e', 'a', 'o', 'ar', 'al', 'en', 'or', 'es', 'an'],
    placeEndings: ['ia', 'oa', 'osa', 'ara', 'ona', 'porto', 'mare', 'isola', 'lido', 'enza', 'etto', 'ano', 'ella', 'ina', 'azzo', 'a', 'i'],
    compoundRoots: ['Porto', 'Bella', 'Vera', 'Alta', 'Bassa', 'Bianca', 'Rossa', 'Nera', 'Verde', 'Azzurra', 'Oro', 'Argento', 'Sale', 'Vento', 'Mare', 'Isola', 'Galea', 'Faro', 'Torre', 'San', 'Corallo', 'Perla', 'Onda', 'Seta', 'Vela', 'Riva', 'Ponte', 'Monte', 'Sole', 'Stella', 'Luna', 'Aquila', 'Leone', 'Rosa', 'Ulivo'],
    compoundSuffixes: ['porto', 'mare', 'lido', 'faro', 'scala', 'piazza', 'borgo', 'isola', 'forte', 'riva', 'molo', 'ponte', 'villa', 'rocca'],
    coastalSuffixes: ['porto', 'lido', 'faro', 'mare', 'rada', 'molo', 'isola', 'cala', 'baia'],
    mountainSuffixes: ['monte', 'rocca', 'passo', 'cima', 'torre', 'castello', 'colle'],
    forestSuffixes: ['bosco', 'selva', 'pineta', 'ombra', 'valle', 'frasca'],
    realmEndings: [
      'ia', 'oa', 'mare', 'terra', 'lido', 'enza', 'ona', 'aria', 'etto', 'ora',
      'porto', 'ara', 'ania', 'isola', 'osa', 'ano', 'ella', 'ina', 'rocca', 'monte',
      'faro', 'riva', 'scala', 'lago', 'borgo', 'citta', 'onda', 'coro', 'al', 'ia',
    ],
    burgQualifiers: ['San', 'Porto', 'Monte', 'Villa', 'Castel', 'Nuova', 'Vecchia', 'Alta', 'Bella'],
  },
  alpine: {
    maleOnsets: ['Ul', 'Kas', 'Mein', 'Burk', 'Diet', 'Con', 'Hein', 'Wer', 'Berth', 'Fried', 'Lud', 'Ot', 'Ru', 'Sieg', 'Wal', 'Al', 'Ger', 'Har', 'Kuno', 'Lutz', 'Rudi'],
    maleMiddles: ['r', 'er', 'en', 'el', 'ar', 'ol'],
    maleEndings: ['rich', 'hart', 'bold', 'rad', 'mar', 'bert', 'olf', 'fried', 'man', 'wald', 'hold', 'wig'],
    femaleOnsets: ['Adel', 'Brun', 'Ger', 'Hil', 'Kun', 'Luit', 'Mech', 'Ott', 'Ros', 'Sig', 'Wal', 'Ver', 'Urs', 'Bett', 'El', 'Frid', 'Hed', 'Irm', 'Kl', 'Reg'],
    femaleMiddles: ['a', 'e', 'i', 'el', 'en', 'un'],
    femaleEndings: ['heid', 'gard', 'lind', 'trud', 'hild', 'burg', 'a', 'is', 'run', 'ilde', 'ina', 'ola'],
    housePrefixes: ['Stein', 'Hoch', 'Edel', 'Berg', 'Tannen', 'Felsen', 'Gletsch', 'Adler', 'Gems', 'Kamm', 'Firn', 'Kalt', 'Schnee', 'Grau', 'Horn', 'Zinn', 'Ahorn', 'Larch', 'Bann', 'Rot', 'Weiss'],
    houseSuffixes: ['stein', 'berg', 'horn', 'eck', 'tal', 'wald', 'bach', 'fels', 'burg', 'heim', 'wart', 'au', 'alm', 'kamm'],
    placeOnsets: ['Bern', 'Zuri', 'Bas', 'Chur', 'Sion', 'Brig', 'Thun', 'Aar', 'Inns', 'Breg', 'Glar', 'Zug', 'Luc', 'Dav', 'Eng', 'Stans', 'Sarn', 'Altd', 'Schwyz', 'Sol', 'Lind', 'Vad', 'Brix', 'Meran'],
    placeMiddles: ['a', 'e', 'en', 'er', 'al', 'el', 'ol'],
    placeEndings: ['berg', 'tal', 'horn', 'stein', 'bach', 'egg', 'ikon', 'wil', 'ach', 'heim', 'wald', 'dorf', 'au', 'en'],
    compoundRoots: ['Hoch', 'Stein', 'Adler', 'Firn', 'Tann', 'Gams', 'Larch', 'Kupfer', 'Silber', 'Nebel', 'Kalt', 'Rot', 'Weiss', 'Grau', 'Fels', 'Bann', 'Eis', 'Glock', 'Pass', 'Ahorn'],
    compoundSuffixes: ['tal', 'horn', 'berg', 'bach', 'stein', 'bruck', 'egg', 'dorf', 'heim', 'alm', 'fluh', 'ried', 'wald', 'pass'],
    coastalSuffixes: ['see', 'horn', 'bucht', 'gestade', 'bruck', 'hafen'],
    mountainSuffixes: ['horn', 'spitz', 'joch', 'pass', 'fluh', 'kamm', 'stock', 'grat', 'firn'],
    forestSuffixes: ['tann', 'wald', 'holz', 'forst', 'forch', 'boden'],
    realmEndings: ['land', 'gau', 'mark', 'bund', 'tal', 'berg', 'reich', 'heim', 'au', 'stein', 'gard', 'stein'],
    burgQualifiers: ['Ober', 'Unter', 'Alt', 'Neu', 'Hoch', 'Gross', 'Klein', 'Sankt'],
  },
  estuary: {
    maleOnsets: ['Hend', 'Jan', 'Wim', 'Klaas', 'Dirk', 'Bram', 'Gert', 'Joost', 'Maart', 'Pieter', 'Rein', 'Ties', 'Arend', 'Flor', 'Gys', 'Harm', 'Jor', 'Kas', 'Meind', 'Rutg', 'Sander'],
    maleMiddles: ['e', 'en', 'er', 'ar', 'al', 'o'],
    maleEndings: ['rik', 'ert', 'aan', 'en', 'is', 'ard', 'out', 'eer', 'ald', 's', 'man', 'olf'],
    femaleOnsets: ['An', 'Breg', 'Cat', 'Diew', 'Els', 'Fenn', 'Griet', 'Hend', 'Jant', 'Klaar', 'Lies', 'Maaik', 'Neelt', 'Pet', 'Rian', 'Sann', 'Trijn', 'Veerl', 'Willem', 'Ymk'],
    femaleMiddles: ['e', 'a', 'i', 'el', 'er', 'en'],
    femaleEndings: ['ke', 'je', 'a', 'ine', 'beth', 'ien', 'te', 'ra', 'da', 'e'],
    housePrefixes: ['Vliet', 'Dijk', 'Brug', 'Sloot', 'Waal', 'Pold', 'Zeed', 'Schip', 'Haan', 'Kroon', 'Vink', 'Meer', 'Scheld', 'Maas', 'Rijn', 'Hoek', 'Kade', 'Veer', 'Sluis', 'Zand', 'Kogge'],
    houseSuffixes: ['dijk', 'wijk', 'dam', 'sluis', 'vliet', 'brug', 'haven', 'kerk', 'veen', 'veld', 'beek', 'bos', 'waarde', 'meer'],
    placeOnsets: ['Amst', 'Rot', 'Dord', 'Delft', 'Haar', 'Leid', 'Utr', 'Goud', 'Alk', 'Hoorn', 'Enk', 'Bred', 'Tilb', 'Zwol', 'Kamp', 'Deven', 'Gron', 'Leeuw', 'Vliss', 'Midd', 'Lube', 'Brem', 'Hamb'],
    placeMiddles: ['e', 'er', 'en', 'a', 'el', 'or'],
    placeEndings: ['dam', 'haven', 'drecht', 'veen', 'wijk', 'kerk', 'sluis', 'stad', 'borg', 'beek', 'zand', 'mond', 'werf', 'oort'],
    compoundRoots: ['Zout', 'Zand', 'Kogge', 'Goud', 'Dijk', 'Vliet', 'Wind', 'Molen', 'Riet', 'Schelp', 'Storm', 'Vissch', 'Lood', 'Kade', 'Sluis', 'Hoek', 'Rijn', 'Waal', 'Bred', 'Nieuw'],
    compoundSuffixes: ['dam', 'haven', 'drecht', 'sluis', 'veer', 'brug', 'vliet', 'stad', 'wijk', 'dijk', 'werf', 'mond', 'borg', 'veen'],
    coastalSuffixes: ['haven', 'veer', 'diep', 'zand', 'mond', 'strand', 'plaat', 'rak'],
    mountainSuffixes: ['berg', 'heuvel', 'duin', 'bult', 'rug'],
    forestSuffixes: ['bos', 'woud', 'horst', 'hout', 'haar'],
    realmEndings: ['land', 'drecht', 'veen', 'mark', 'sticht', 'waal', 'zeeland', 'vliet', 'borg', 'rijk', 'havn', 'ia'],
    burgQualifiers: ['Nieuw', 'Oud', 'Groot', 'Klein', 'Hoog', 'Laag', 'Noord', 'Zuid'],
  },
  sunsteppe: {
    maleOnsets: ['Bah', 'Far', 'Jam', 'Khos', 'Mehr', 'Nush', 'Par', 'Rost', 'Sohr', 'Tah', 'Vah', 'Zar', 'Ard', 'Boz', 'Dar', 'Esf', 'Giv', 'Horm', 'Kaveh', 'Mard', 'Peym', 'Shap', 'Siyav'],
    maleMiddles: ['a', 'u', 'i', 'ar', 'an', 'ah', 'or'],
    maleEndings: ['am', 'id', 'ad', 'oz', 'ash', 'in', 'ud', 'an', 'eh', 'ar', 'ush', 'yar', 'dad'],
    femaleOnsets: ['Anah', 'Azad', 'Ban', 'Dary', 'Far', 'Goli', 'Lale', 'Mah', 'Narg', 'Par', 'Rosh', 'Shahr', 'Shir', 'Sor', 'Tahm', 'Yas', 'Zar', 'Mehr', 'Nil', 'Set'],
    femaleMiddles: ['a', 'i', 'u', 'ar', 'an', 'eh'],
    femaleEndings: ['eh', 'a', 'in', 'an', 'ash', 'i', 'oo', 'ar', 'az', 'ita', 'dokht'],
    housePrefixes: ['Sogd', 'Bactr', 'Sasan', 'Mehr', 'Rostam', 'Farhad', 'Zarrin', 'Simurgh', 'Khor', 'Merv', 'Balkh', 'Samark', 'Shahr', 'Bahram', 'Pahlav', 'Turan', 'Ardash', 'Shir', 'Siyav', 'Giv'],
    houseSuffixes: ['pur', 'yar', 'dast', 'band', 'zadeh', 'shahr', 'kan', 'kand', 'gird', 'merd', 'far', 'shah', 'ban'],
    placeOnsets: ['Sam', 'Bukh', 'Merv', 'Balkh', 'Her', 'Nish', 'Ray', 'Shir', 'Yazd', 'Kerm', 'Qaz', 'Tabr', 'Tus', 'Gorg', 'Zabul', 'Kabul', 'Fergh', 'Khiva', 'Ter', 'Khot', 'Panj', 'Chach'],
    placeMiddles: ['a', 'i', 'ar', 'an', 'or', 'az'],
    placeEndings: ['kand', 'shahr', 'abad', 'gird', 'stan', 'zar', 'gan', 'rud', 'dasht', 'bagh', 'tepe', 'dar'],
    compoundRoots: ['Zarrin', 'Sorkh', 'Sabz', 'Sefid', 'Siyah', 'Mehr', 'Mah', 'Anar', 'Bostan', 'Simurgh', 'Abrish', 'Zafar', 'Laleh', 'Ganj', 'Panj', 'Chashm', 'Koh', 'Rud', 'Shahr', 'Bad'],
    compoundSuffixes: ['kand', 'shahr', 'abad', 'gird', 'bagh', 'dasht', 'zar', 'tepe', 'darband', 'sarai', 'bazar', 'rud'],
    coastalSuffixes: ['bandar', 'darya', 'lab', 'sahil', 'rud'],
    mountainSuffixes: ['kuh', 'darband', 'qulla', 'qaf', 'tepe', 'sang'],
    forestSuffixes: ['bagh', 'bostan', 'golzar', 'jangal', 'besheh'],
    realmEndings: ['stan', 'shahr', 'turan', 'kand', 'abad', 'dasht', 'iran', 'gan', 'gird', 'rud', 'zar', 'sar'],
    burgQualifiers: ['Kuh', 'Bala', 'Paien', 'Naw', 'Kohneh', 'Shahr', 'Deh', 'Bagh'],
  },
  insular: {
    maleOnsets: ['Kal', 'Mal', 'Nal', 'Pal', 'Tal', 'Val', 'Cor', 'Del', 'Fer', 'Hal', 'Lon', 'Mor', 'Nor', 'Or', 'Pel', 'Quil', 'Ral', 'Sel', 'Thal', 'Vel', 'Zel'],
    maleMiddles: ['a', 'e', 'i', 'o', 'an', 'al', 'or'],
    maleEndings: ['os', 'on', 'ar', 'is', 'an', 'es', 'or', 'en', 'ias', 'ul', 'em'],
    femaleOnsets: ['Cal', 'Cor', 'Del', 'El', 'Hal', 'Is', 'Lar', 'Mar', 'Ner', 'Or', 'Pel', 'Sal', 'Sel', 'Thal', 'Val', 'Zef', 'Aur', 'Mir', 'Sil'],
    femaleMiddles: ['a', 'e', 'i', 'o', 'ia', 'al'],
    femaleEndings: ['a', 'ea', 'ia', 'is', 'one', 'are', 'ola', 'ina', 'essa', 'yss'],
    housePrefixes: ['Pelag', 'Coral', 'Zephyr', 'Thalas', 'Nere', 'Brine', 'Kestrel', 'Albatr', 'Tide', 'Shoal', 'Atoll', 'Sirene', 'Halcy', 'Naut', 'Calyx', 'Vesper', 'Solst', 'Opal'],
    houseSuffixes: ['cay', 'mere', 'tide', 'reef', 'crest', 'wake', 'sail', 'gal', 'skerry', 'haven', 'bay', 'is', 'on'],
    placeOnsets: ['Pelag', 'Caly', 'Nere', 'Cor', 'Halc', 'Zef', 'Orty', 'Syr', 'Del', 'Thal', 'Keph', 'Milos', 'Paros', 'Nax', 'Andr', 'Lem', 'Skyr', 'Sif', 'Kyth', 'Ith', 'Zak'],
    placeMiddles: ['a', 'e', 'i', 'o', 'ar', 'al', 'on'],
    placeEndings: ['os', 'is', 'ea', 'ara', 'cay', 'bay', 'mere', 'nesos', 'atoll', 'shoal', 'ia', 'ora'],
    compoundRoots: ['Pearl', 'Coral', 'Salt', 'Brine', 'Amber', 'Azure', 'Tide', 'Swell', 'Gull', 'Tern', 'Foam', 'Reef', 'Wind', 'Sun', 'Shell', 'Drift', 'Star', 'Deep'],
    compoundSuffixes: ['cay', 'bay', 'haven', 'atoll', 'shoal', 'reef', 'isle', 'sound', 'reach', 'point', 'tide', 'cove'],
    coastalSuffixes: ['cay', 'atoll', 'shoal', 'bay', 'cove', 'head', 'strait', 'anchorage'],
    mountainSuffixes: ['crag', 'cone', 'caldera', 'spine', 'bluff'],
    forestSuffixes: ['palm', 'grove', 'frond', 'copse', 'glade'],
    realmEndings: ['nesos', 'ia', 'ea', 'pelago', 'isles', 'cays', 'reach', 'sound', 'mare', 'ora', 'ona'],
    burgQualifiers: ['Port', 'Outer', 'Inner', 'High', 'Lee', 'Windward', 'Old', 'New'],
  },
  fenland: {
    maleOnsets: ['Ald', 'Brack', 'Cuth', 'Dun', 'Ead', 'Fen', 'Guth', 'Here', 'Ken', 'Leo', 'Marsh', 'Osg', 'Pym', 'Reed', 'Sedge', 'Thur', 'Wig', 'Wulf', 'Aelf', 'Bede'],
    maleMiddles: ['a', 'e', 'i', 'o', 'u', 'al', 'er'],
    maleEndings: ['red', 'ric', 'win', 'wald', 'ward', 'lac', 'mere', 'stan', 'helm', 'gar', 'mund'],
    femaleOnsets: ['Aethel', 'Bega', 'Cyne', 'Ead', 'El', 'Frith', 'God', 'Hild', 'Mild', 'Os', 'Seax', 'Sun', 'Wer', 'Wynn', 'Ald', 'Ed', 'Guth', 'Hera'],
    femaleMiddles: ['a', 'e', 'i', 'o', 'u', 'en'],
    femaleEndings: ['burh', 'flaed', 'gyth', 'hild', 'swith', 'thryth', 'wen', 'wyn', 'burg', 'leda'],
    housePrefixes: ['Sedge', 'Reed', 'Bram', 'Mire', 'Fen', 'Rush', 'Heron', 'Bittern', 'Peat', 'Willow', 'Alder', 'Bog', 'Wren', 'Eel', 'Marsh', 'Silt', 'Toad', 'Cran', 'Gad'],
    houseSuffixes: ['mere', 'fen', 'holt', 'ey', 'wick', 'lode', 'wash', 'ford', 'stead', 'dyke', 'bank', 'croft'],
    placeOnsets: ['Ely', 'Crow', 'Thorn', 'Ram', 'Spald', 'Wals', 'March', 'Whitt', 'Chatt', 'Stunt', 'Streth', 'Soham', 'Bury', 'Holk', 'Beccl', 'Bung', 'Wrox', 'Hor', 'Lud', 'Oult'],
    placeMiddles: ['a', 'e', 'i', 'o', 'en', 'el', 'er'],
    placeEndings: ['mere', 'fen', 'ey', 'wick', 'lode', 'wash', 'stead', 'ham', 'ton', 'ford', 'hythe', 'hithe'],
    compoundRoots: ['Sedge', 'Reed', 'Peat', 'Heron', 'Bittern', 'Rush', 'Alder', 'Willow', 'Mire', 'Fen', 'Otter', 'Swan', 'Crane', 'Gorse', 'Bog', 'Woad', 'Silt', 'Brack'],
    compoundSuffixes: ['mere', 'fen', 'lode', 'wash', 'ey', 'hythe', 'dyke', 'wick', 'ford', 'holt', 'bank', 'causeway'],
    coastalSuffixes: ['wash', 'hythe', 'ness', 'creek', 'saltings', 'sands'],
    mountainSuffixes: ['knoll', 'tor', 'ridge', 'mound', 'rise'],
    forestSuffixes: ['carr', 'alder', 'holt', 'willow', 'thicket'],
    realmEndings: ['fen', 'mere', 'levels', 'wash', 'marsh', 'lode', 'land', 'mark', 'ey', 'hythe'],
    burgQualifiers: ['East', 'West', 'Low', 'Fen', 'Broad', 'High', 'Old', 'New'],
  },
  taiga: {
    maleOnsets: ['Aht', 'Eer', 'Ilm', 'Juh', 'Kal', 'Kau', 'Lah', 'Mik', 'Ont', 'Pek', 'Rai', 'Samp', 'Tap', 'Urh', 'Vain', 'Vil', 'Yrk', 'Aar', 'Otso', 'Turo'],
    maleMiddles: ['a', 'i', 'o', 'u', 'e', 'al', 'ar'],
    maleEndings: ['o', 'i', 'ainen', 'mo', 'ri', 'va', 'ko', 'to', 'kka', 'la', 'po'],
    femaleOnsets: ['Aino', 'Hel', 'Ilm', 'Kaar', 'Lem', 'Mar', 'Orv', 'Pih', 'Rau', 'Sirk', 'Tuul', 'Vell', 'Kyll', 'Louh', 'Miel', 'Saan', 'Suv', 'Terh'],
    femaleMiddles: ['a', 'i', 'u', 'o', 'e', 'il'],
    femaleEndings: ['a', 'i', 'ikki', 'tar', 'la', 'na', 'ia', 'kka', 'mo', 'ra'],
    housePrefixes: ['Kalev', 'Otso', 'Kuus', 'Kallio', 'Savu', 'Koski', 'Tuuli', 'Halla', 'Korp', 'Tunt', 'Lumi', 'Paju', 'Honka', 'Terva', 'Rauta', 'Kulta', 'Sini', 'Karhu'],
    houseSuffixes: ['nen', 'la', 'koski', 'jarvi', 'salmi', 'vuori', 'metsa', 'kangas', 'niemi', 'saari', 'vaara'],
    placeOnsets: ['Kal', 'Sav', 'Kar', 'Tav', 'Pohj', 'Oul', 'Tam', 'Tur', 'Vii', 'Kuo', 'Rov', 'Kem', 'Joen', 'Jyv', 'Mik', 'Laht', 'Kaj', 'Sod', 'Inar', 'Imat'],
    placeMiddles: ['a', 'i', 'o', 'u', 'e', 'al', 'ar'],
    placeEndings: ['la', 'jarvi', 'koski', 'salmi', 'niemi', 'linna', 'maa', 'vaara', 'joki', 'kangas', 'saari'],
    compoundRoots: ['Lumi', 'Kuusi', 'Honka', 'Kallio', 'Rauta', 'Halla', 'Korpi', 'Karhu', 'Susi', 'Haukka', 'Joutsen', 'Kulta', 'Hopea', 'Terva', 'Savu', 'Sini', 'Musta', 'Valko'],
    compoundSuffixes: ['jarvi', 'koski', 'linna', 'niemi', 'salmi', 'joki', 'vaara', 'maa', 'la', 'ranta', 'saari', 'kangas'],
    coastalSuffixes: ['salmi', 'lahti', 'niemi', 'saari', 'ranta', 'luoto'],
    mountainSuffixes: ['tunturi', 'vaara', 'kallio', 'vuori', 'harju'],
    forestSuffixes: ['korpi', 'kangas', 'metsa', 'salo', 'lehto'],
    realmEndings: ['maa', 'la', 'land', 'jarvi', 'linna', 'korpi', 'pohja', 'savo', 'karel', 'vaara'],
    burgQualifiers: ['Yla', 'Ala', 'Uusi', 'Vanha', 'Pohjois', 'Etela', 'Musta', 'Valko'],
  },
};

export function getCulturalBurgPools(cultureName?: string, explicitFamily?: string): {
  family: CulturalLinguisticFamily;
  prefixes: string[];
  suffixes: string[];
  qualifiers: string[];
} {
  const family = resolveLinguisticFamily(cultureName, explicitFamily);
  const g = GRAMMARS[family];
  const suffixes = Array.from(
    new Set([
      ...g.compoundSuffixes,
      ...g.coastalSuffixes,
      ...g.mountainSuffixes,
      ...g.forestSuffixes,
    ])
  );
  return {
    family,
    prefixes: [...g.compoundRoots],
    suffixes,
    qualifiers: [...g.burgQualifiers],
  };
}

export function getCulturalGrammarLexemes(family: CulturalLinguisticFamily): {
  placeOnsets: string[];
  placeEndings: string[];
  compoundRoots: string[];
  compoundSuffixes: string[];
  coastalSuffixes: string[];
  houseSuffixes: string[];
  realmEndings: string[];
} {
  const g = GRAMMARS[family] || GRAMMARS.valorian;
  return {
    placeOnsets: [...g.placeOnsets],
    placeEndings: [...g.placeEndings],
    compoundRoots: [...g.compoundRoots],
    compoundSuffixes: [...g.compoundSuffixes],
    coastalSuffixes: [...g.coastalSuffixes],
    houseSuffixes: [...g.houseSuffixes],
    realmEndings: [...g.realmEndings],
  };
}

export function resolveLinguisticFamily(
  cultureName?: string,
  explicitFamily?: string
): CulturalLinguisticFamily {
  const hint = (explicitFamily || '').toLowerCase().trim();
  if ((CULTURAL_LINGUISTIC_FAMILIES as readonly string[]).includes(hint)) {
    return hint as CulturalLinguisticFamily;
  }

  const c = (cultureName || '').toLowerCase();
  if (/alpine|canton|chur|zuri|bern|innsbruck|alemann|glacier|gams/.test(c)) return 'alpine';
  if (/estuar|hanse|drecht|vliet|dijk|polder|sluis|kogge/.test(c)) return 'estuary';
  if (/sunsteppe|sogd|bactr|sasan|samark|bukh|merv|zarrin|simurgh|parth/.test(c)) return 'sunsteppe';
  if (/insular|pelag|atoll|archipel|lagoon-isle|nere|halcy/.test(c)) return 'insular';
  if (/fenland|sedge|mire|bittern|hythe|crowland|bog-/.test(c)) return 'fenland';
  if (/taiga|kalev|otso|kuus|jarvi|koski|tunturi|boreal/.test(c)) return 'taiga';
  if (/skald|fjord|\bnord|\brime\b|varang|hrim|jotun|valkyr|oarsmen|longship|seafarer|reaver/.test(c)) return 'skaldic';
  if (/qadir|oasis|caliph|desert|sultan|\bal-|zirid|saffron|kufic|marid|tarim|shabaz|qasr|caravaneer|astronomer/.test(c)) return 'qadiri';
  if (/steppe|\bkhan|horde|tenger|nomad|altan|\bordu\b|orkhon|kipchak|batu|suldus|naiman|khazar|oirat|sarai|kurultai/.test(c)) return 'steppic';
  if (/sylv|forest|arbor|\bglen\b|briar|\bcaer\b|brython|druid|elowen|fael|rhian|glyn|warden|stalker/.test(c)) return 'sylvathi';
  if (/kharaz|iron|\bclan\b|crag|anvil|delve|durn|karak|kazad|balgor|granite|basalt|stonewarden|smith/.test(c)) return 'kharaz';
  if (/byzant|archon|basil|porphyr|\btheme\b|hellen|thessal|nikae|trapez|komnen|chalkid|mystr|rhodian|exarch|logothete/.test(c)) return 'byzantion';
  if (/ostland|\bgrad\b|boyar|birch|kiev|\bslav|\brus\b|volyn|galic|novgorod|polotsk|morav|chernigov|smolen|brest|voivode|druzhina/.test(c)) return 'ostlandic';
  if (/iber|castel|sierra|alcaz|marq|hidalgo|navarr|toled|zarag|alcantar|cabrer|zamor|cordob|leones|aragor|caballero/.test(c)) return 'iberan';
  if (/maritim|lagoon|serene|corsair|doge|thalass|pelag|venedr|genov|ragus|amalfi|zaran|candian|corall|dalmat|pisan|patrician|mariner/.test(c)) return 'maritime';
  if (/val|aurel|imperi|chivalr|corv|crown|solari/.test(c)) return 'valorian';

  // Deterministically hash unrecognized names across all families
  if (!c) {
    return CULTURAL_LINGUISTIC_FAMILIES[0];
  }
  let h = 0;
  for (let i = 0; i < c.length; i++) h = (h * 31 + c.charCodeAt(i)) >>> 0;
  return CULTURAL_LINGUISTIC_FAMILIES[h % CULTURAL_LINGUISTIC_FAMILIES.length];
}

const VOWEL_RE = /[aeiouy]/i;

const VALID_PHONETIC_TRI_CONSONANTS = new Set([
  'str', 'ntr', 'ndr', 'ngr', 'nch', 'nth', 'nst', 'rch', 'rth', 'rsh', 'rst',
  'lth', 'lch', 'lph', 'mph', 'mpl', 'mpr', 'mbr', 'skl', 'skr', 'phr', 'thr',
  'chr', 'ght', 'rnh', 'ldw', 'skv', 'skj', 'stf', 'rnv', 'rdv', 'shk', 'chk',
  'zhd', 'szk', 'czk', 'kht', 'rkh', 'lkh', 'nkh', 'tgr', 'dgr', 'nsk', 'tsk',
  'rsk', 'lsk', 'vsk', 'msk', 'stv', 'thm', 'khm', 'psk',
]);

const VALID_ONSET_DIGRAPHS = new Set([
  'bj', 'bl', 'br', 'ch', 'cl', 'cr', 'cz', 'dn', 'dr', 'dw', 'fj', 'fl', 'fr',
  'gd', 'gh', 'gl', 'gn', 'gr', 'gw', 'hj', 'hr', 'hv', 'kh', 'kj', 'kl', 'kn',
  'kr', 'ks', 'll', 'mj', 'ph', 'pl', 'pr', 'ps', 'qu', 'rh', 'sc', 'sh', 'sk',
  'sl', 'sm', 'sn', 'sp', 'st', 'sv', 'sw', 'th', 'tr', 'ts', 'tw', 'tz', 'vl',
  'vr', 'vs', 'wh', 'wr', 'zb', 'zh', 'zl',
]);

// Single-phoneme digraphs that shouldn't be penalized as harsh 2-consonant clusters
const SINGLE_PHONEME_ONSET_DIGRAPHS = new Set([
  'ch', 'gh', 'kh', 'ph', 'qu', 'sh', 'th', 'wh', 'zh',
]);

const BAD_CODA_DIGRAPHS = new Set([
  'bm', 'bn', 'cn', 'dm', 'dn', 'fn', 'gd', 'gm', 'gn', 'km', 'kn', 'pn',
  'tl', 'tm', 'tn', 'vl', 'vn', 'zr', 'zb', 'zd', 'zg', 'kz', 'pz', 'bg',
  'dk', 'gk', 'kb', 'kd', 'kg', 'kp', 'pb', 'pd', 'pg', 'pk', 'tb', 'td', 'tg',
]);

const BAD_MEDIAL_DIGRAPHS = new Set([
  'kv', 'kf', 'kb', 'kd', 'kg', 'kp', 'kz',
  'gv', 'gb', 'gf', 'gk', 'gp', 'gt', 'gz',
  'bv', 'bg', 'bd', 'bf', 'bk', 'bp', 'bt', 'bz',
  'pv', 'pb', 'pd', 'pf', 'pg', 'pk', 'pm', 'pn', 'pz',
  'tv', 'tb', 'td', 'tf', 'tg', 'tk', 'tp',
  'dv', 'db', 'df', 'dg', 'dk', 'dp', 'dt',
  'fv', 'fb', 'fd', 'fg', 'fk', 'fm', 'fn', 'fp', 'fz',
  'vb', 'vd', 'vf', 'vg', 'vk', 'vm', 'vn', 'vp', 'vt', 'vz',
  'mw', 'nw', 'zk', 'zp', 'zf', 'zv',
  'wq', 'kq', 'vq', 'bq', 'fq', 'pq', 'tq', 'dq', 'gq', 'xq', 'jq', 'qj', 'jx', 'xj',
]);

const BLOCKED_EXACT_NAMES = new Set([
  'asgard', 'midgard', 'alfheim', 'vanaheim', 'jotunheim', 'niflheim', 'helheim', 'valhalla',
  'island', 'iceland', 'greenland', 'vinland', 'england', 'scotland', 'ireland', 'finland',
  'poland', 'russia', 'prussia', 'france', 'spain', 'italy', 'greece', 'austria', 'sweden',
  'norway', 'denmark', 'byzantion', 'byzantium', 'constantinople', 'thessaloniki',
  'genoa', 'venice', 'venetia', 'amalfi', 'pisa', 'cordoba', 'toledo', 'sevilla', 'zaragoza',
  'krakow', 'novgorod', 'kiev', 'prague', 'karakorum', 'samarkand', 'baghdad', 'damascus',
  'basra', 'shiraz', 'camelot', 'avalon', 'moria', 'mordor', 'gondor', 'rohan', 'skyrim',
  'westeros', 'essos', 'killand', 'oral', 'anal', 'anus', 'penis', 'badia', 'badon', 'madia',
  'sinland', 'helland', 'fatia', 'damia', 'ass', 'cock', 'dick', 'cunt', 'fuck', 'shit',
]);

const BLOCKED_NAME_SUBSTRINGS = [
  'killand', 'penis', 'vagina', 'fuck', 'shit', 'cunt', 'whore', 'bitch', 'nazi', 'porn',
];

const PHONETIC_HOUSE_SUFFIXES = new Set([
  'enos', 'as', 'ites', 'oulos', 'akis', 'ides', 'ianos', 'otes', 'ikos', 'atos',
  'ini', 'aro', 'oni', 'elli', 'ieri', 'ato', 'olo', 'esi', 'ano', 'eri', 'azzi',
  'etti', 'ardo', 'otti', 'ovich', 'sky', 'ski', 'enko', 'chuk', 'ov', 'ev', 'ich',
]);

function stripDiacritics(str: string): string {
  return str.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/**
 * Checks whether a name begins with a true 2-consonant cluster (excluding single-phoneme digraphs like Th, Kh, Ch, Sh).
 */
export function startsWithTwoConsonants(word: string): boolean {
  const clean = stripDiacritics(word).toLowerCase().replace(/^[^a-z]+/, '');
  if (!/^[^aeiouy]{2}/.test(clean)) return false;
  if (SINGLE_PHONEME_ONSET_DIGRAPHS.has(clean.slice(0, 2))) return false;
  return true;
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
  const clean = stripDiacritics(word)
    .toLowerCase()
    .replace(/[^a-z]/g, '')
    .replace(/y(?=[aeiou])/g, 'j');
  const groups = clean.match(/[aeiouy]+/g);
  return groups ? groups.length : 1;
}

function isAwkwardOrClonedName(lower: string): boolean {
  if (BLOCKED_EXACT_NAMES.has(lower)) return true;
  for (const sub of BLOCKED_NAME_SUBSTRINGS) {
    if (lower.includes(sub)) return true;
  }
  return false;
}

export function hasHarshCluster(word: string, isCompound = false): boolean {
  const lower = stripDiacritics(word).toLowerCase().replace(/[\s'-]/g, '');
  if (!lower) return true;
  if (isAwkwardOrClonedName(lower)) return true;

  if (/[^aeiouy]{4,}/.test(lower)) return true;

  const vowelNormalized = lower.replace(/y(?=[aeiou])/g, 'j');
  const triVowels = vowelNormalized.match(/[aeiouy]{3,}/g);
  if (triVowels) {
    for (const tv of triVowels) {
      if (!/^(aia|eia|oia|ioa|iou|aya|eya|iya|oya)$/.test(tv)) return true;
    }
  }

  if (/([bcdfghjklmnpqrstvwxz])\1\1/.test(lower)) return true;

  if (/([aeiouy][bcdfghjklmnpqrstvwxz])\1/.test(lower)) return true;
  if (/([bcdfghjklmnpqrstvwxz][aeiouy])\1/.test(lower) && !/^(?:vivi|lili)/.test(lower)) return true;
  if (/([bcdfghjklmnpqrstvwxz][aeiouy][bcdfghjklmnpqrstvwxz])\1/.test(lower)) return true;

  if (/^[^aeiouy]{2}/.test(lower)) {
    const start2 = lower.slice(0, 2);
    if (!VALID_ONSET_DIGRAPHS.has(start2)) return true;
  }

  if (/[^aeiouy]{2}$/.test(lower)) {
    const end2 = lower.slice(-2);
    if (BAD_CODA_DIGRAPHS.has(end2)) return true;
  }

  if (!isCompound) {
    for (let i = 1; i < lower.length - 2; i++) {
      const pair = lower.slice(i, i + 2);
      if (/^[^aeiouy]{2}$/.test(pair) && BAD_MEDIAL_DIGRAPHS.has(pair)) {
        return true;
      }
    }
    const matches = lower.matchAll(/(?=([^aeiouy]{3}))/g);
    for (const m of matches) {
      if (!VALID_PHONETIC_TRI_CONSONANTS.has(m[1])) return true;
    }
    if (/(aa|ii|uu)/.test(lower)) return true;
  }

  return false;
}

export function cleanEuphony(raw: string): string {
  const collapsed = raw
    .replace(/(\p{L})\1\1+/gu, '$1$1')
    .replace(/--+/g, '-');

  const parts = collapsed.split(/(\s|-|'|’)/);
  return parts
    .map((part, idx) => {
      if (idx === 0 && /^(de|da|del|la|van|von)$/i.test(part)) {
        return part.toLowerCase();
      }
      if (idx >= 2 && (parts[idx - 1] === "'" || parts[idx - 1] === '’') && /^(s|t|d)$/i.test(part)) {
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

  if (!isCompound) {
    if (al === bl) return a;
    if (al.length >= 3 && bl.length > 3 && bl.startsWith(al.slice(-3))) {
      return a + b.slice(3);
    }
    if (al.length >= 2 && bl.length > 2 && al.slice(-2) === bl.slice(0, 2)) {
      return a + b.slice(2);
    }
  } else if (al === bl) {
    return a;
  }

  const lastA = al[al.length - 1];
  const firstB = bl[0];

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

  if (
    al.length >= 2 &&
    al[al.length - 1] === al[al.length - 2] &&
    !VOWEL_RE.test(lastA) &&
    !VOWEL_RE.test(firstB)
  ) {
    return a.slice(0, -1) + b;
  }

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
const REALM_MAX_LEN = 11;

function normalizeNameCore(name: string): string {
  return stripDiacritics(name)
    .toLowerCase()
    .replace(
      /^(?:al-|de\s+|da\s+|del\s+|old\s+|new\s+|high\s+|low\s+|great\s+|grand\s+|san\s+|santa\s+|caer\s+|llan\s+|karak\s+|kazad\s+|porto\s+|port\s+|saint\s+|river\s+|mount\s+)/i,
      ''
    )
    .replace(/[^a-z]/g, '');
}

function getPhoneticSkeleton(core: string): string {
  return core.replace(/[aeiouy]+/g, '');
}

function shuffleWithRng<T>(items: readonly T[], nextRand: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function pickFromPool(
  pool: string[],
  nextRand: () => number,
  usageMap?: Map<string, number>,
  poolKey?: string
): string {
  if (pool.length === 0) return '';
  if (!usageMap || !poolKey) {
    return pool[Math.floor(nextRand() * pool.length)];
  }
  let minCount = Infinity;
  for (const item of pool) {
    const c = usageMap.get(`${poolKey}::${item.toLowerCase()}`) || 0;
    if (c < minCount) minCount = c;
  }
  const tier = pool.filter((item) => (usageMap.get(`${poolKey}::${item.toLowerCase()}`) || 0) <= minCount);
  return tier[Math.floor(nextRand() * tier.length)];
}

function pickWithConsonantLimitDiverse(
  pool: string[],
  nextRand: () => number,
  allowTwoConsonants: boolean,
  usageMap?: Map<string, number>,
  poolKey?: string
): string {
  const filtered = allowTwoConsonants
    ? pool
    : pool.filter((item) => !startsWithTwoConsonants(item));
  const activePool = filtered.length > 0 ? filtered : pool;
  return pickFromPool(activePool, nextRand, usageMap, poolKey);
}

function pickPersonalStyle(
  g: PhoneticGrammar,
  nextRand: () => number
): PersonalNameStyle {
  if (g.subStyles && g.subStyles.length > 0) {
    // Allow full cross-style variety within houses & realms rather than locking a scope to 50% of its pool
    return g.subStyles[Math.floor(nextRand() * g.subStyles.length)];
  }
  return g;
}

function synthesizeFirstNameCandidate(
  g: PhoneticGrammar,
  isMale: boolean,
  nextRand: () => number,
  maxLen: number,
  allowTwoConsonants = nextRand() < DEFAULT_MAX_TWO_CONSONANT_RATIO,
  usageMap?: Map<string, number>,
  scopeTag = 'fn'
): string {
  const style = pickPersonalStyle(g, nextRand);
  const onsets = isMale ? style.maleOnsets : style.femaleOnsets;
  const middles = isMale ? style.maleMiddles : style.femaleMiddles;
  const endings = isMale ? style.maleEndings : style.femaleEndings;

  const onset = pickWithConsonantLimitDiverse(
    onsets,
    nextRand,
    allowTwoConsonants,
    usageMap,
    `${scopeTag}_onset_${isMale ? 'm' : 'f'}`
  );
  const ending = pickFromPool(endings, nextRand, usageMap, `${scopeTag}_end_${isMale ? 'm' : 'f'}`);

  const canInsertMiddle =
    countSyllables(onset) === 1 &&
    onset.length <= 4 &&
    onset.length + ending.length <= 8 &&
    middles.length > 0 &&
    nextRand() < 0.38;

  let candidate = canInsertMiddle
    ? cleanEuphony(
        joinParts(
          joinParts(onset, middles[Math.floor(nextRand() * middles.length)]),
          ending
        )
      )
    : cleanEuphony(joinParts(onset, ending));

  if (candidate.length > maxLen) {
    candidate = cleanEuphony(joinParts(onset, ending));
  }
  return candidate;
}

function findUnusedFirstNameDeterministically(
  g: PhoneticGrammar,
  isMale: boolean,
  excluded: Set<string>,
  maxLen: number,
  nextRand: () => number = Math.random
): string | null {
  const styles = shuffleWithRng(g.subStyles && g.subStyles.length > 0 ? g.subStyles : [g], nextRand);

  for (const allowCC of [false, true]) {
    for (const style of styles) {
      const onsets = shuffleWithRng(isMale ? style.maleOnsets : style.femaleOnsets, nextRand);
      const endings = shuffleWithRng(isMale ? style.maleEndings : style.femaleEndings, nextRand);
      for (const onset of onsets) {
        if (!allowCC && startsWithTwoConsonants(onset)) continue;
        for (const ending of endings) {
          const cand = cleanEuphony(joinParts(onset, ending));
          const key = cand.toLowerCase();
          if (
            cand.length >= 3 &&
            cand.length <= maxLen &&
            countSyllables(cand) <= 3 &&
            !hasHarshCluster(cand, false) &&
            !excluded.has(key)
          ) {
            return cand;
          }
        }
      }
    }
  }

  for (const style of styles) {
    const onsets = shuffleWithRng(isMale ? style.maleOnsets : style.femaleOnsets, nextRand);
    const middles = shuffleWithRng(isMale ? style.maleMiddles : style.femaleMiddles, nextRand);
    const endings = shuffleWithRng(isMale ? style.maleEndings : style.femaleEndings, nextRand);
    for (const onset of onsets) {
      if (countSyllables(onset) !== 1 || onset.length > 4) continue;
      for (const mid of middles) {
        for (const ending of endings) {
          const cand = cleanEuphony(joinParts(joinParts(onset, mid), ending));
          const key = cand.toLowerCase();
          if (
            cand.length >= 3 &&
            cand.length <= maxLen &&
            countSyllables(cand) <= 3 &&
            !hasHarshCluster(cand, false) &&
            !excluded.has(key)
          ) {
            return cand;
          }
        }
      }
    }
  }

  return null;
}

function synthesizeHouseNameCandidate(
  g: PhoneticGrammar,
  nextRand: () => number,
  allowTwoConsonants = nextRand() < DEFAULT_MAX_TWO_CONSONANT_RATIO,
  usageMap?: Map<string, number>,
  familyTag = 'global'
): { name: string; isCompound: boolean; partsUsed: Array<[string, string]> } {
  const roll = nextRand();

  // Reduced particle dominance (0.28 instead of 0.52) so Qadiri/Iberan aren't overloaded with Al- / de
  if (g.housePrefixParticle && roll < 0.28) {
    let stem = '';
    const partsUsed: Array<[string, string]> = [];
    if (g.houseParticleStems && g.houseParticleStems.length > 0 && nextRand() < 0.72) {
      stem = pickWithConsonantLimitDiverse(
        g.houseParticleStems,
        nextRand,
        allowTwoConsonants,
        usageMap,
        `${familyTag}_hpart`
      );
      partsUsed.push([`${familyTag}_hpart`, stem]);
    } else {
      const onset = pickWithConsonantLimitDiverse(
        g.placeOnsets,
        nextRand,
        allowTwoConsonants,
        usageMap,
        `${familyTag}_ponset`
      );
      const ending = pickFromPool(g.maleEndings, nextRand, usageMap, `${familyTag}_hmaleEnd`);
      stem = cleanEuphony(joinParts(onset, ending));
      partsUsed.push([`${familyTag}_ponset`, onset], [`${familyTag}_hmaleEnd`, ending]);
    }
    return { name: `${g.housePrefixParticle}${stem}`, isCompound: false, partsUsed };
  }

  if (roll < 0.68) {
    const prefix = pickWithConsonantLimitDiverse(
      g.housePrefixes,
      nextRand,
      allowTwoConsonants,
      usageMap,
      `${familyTag}_hpref`
    );
    const suffix = pickFromPool(g.houseSuffixes, nextRand, usageMap, `${familyTag}_hsuf`);
    const isComp =
      prefix.length >= 3 &&
      suffix.length >= 4 &&
      !PHONETIC_HOUSE_SUFFIXES.has(suffix.toLowerCase());
    return {
      name: cleanEuphony(joinParts(prefix, suffix, isComp)),
      isCompound: isComp,
      partsUsed: [
        [`${familyTag}_hpref`, prefix],
        [`${familyTag}_hsuf`, suffix],
      ],
    };
  }

  const onset = pickWithConsonantLimitDiverse(
    g.placeOnsets,
    nextRand,
    allowTwoConsonants,
    usageMap,
    `${familyTag}_ponset`
  );
  const suffix = pickFromPool(g.houseSuffixes, nextRand, usageMap, `${familyTag}_hsuf`);
  const isComp = suffix.length >= 4 && !PHONETIC_HOUSE_SUFFIXES.has(suffix.toLowerCase());
  if (countSyllables(onset) === 1 && onset.length + suffix.length <= 8 && nextRand() < 0.42) {
    const mid = g.placeMiddles[Math.floor(nextRand() * g.placeMiddles.length)];
    return {
      name: cleanEuphony(joinParts(joinParts(onset, mid), suffix, isComp)),
      isCompound: isComp,
      partsUsed: [
        [`${familyTag}_ponset`, onset],
        [`${familyTag}_hsuf`, suffix],
      ],
    };
  }
  return {
    name: cleanEuphony(joinParts(onset, suffix, isComp)),
    isCompound: isComp,
    partsUsed: [
      [`${familyTag}_ponset`, onset],
      [`${familyTag}_hsuf`, suffix],
    ],
  };
}

function isValidHouseCandidate(
  candidate: string,
  maxCoreLen: number,
  isCompound = false
): boolean {
  if (/\d/.test(candidate)) return false;
  const core = candidate.replace(/^(?:Al-|de\s+)/i, '');
  return (
    core.length >= 4 &&
    core.length <= maxCoreLen &&
    countSyllables(core) <= 3 &&
    !hasHarshCluster(core, isCompound)
  );
}

interface CultureInteractionBinding {
  targetCultureName: string;
  targetFamily: CulturalLinguisticFamily;
  relation: 'superstrate' | 'substrate' | 'adstrate' | 'liturgical';
  loanPrefixes: string[];
  loanSuffixes: string[];
}

interface CultureDialectCacheEntry {
  family: CulturalLinguisticFamily;
  grammar: PhoneticGrammar;
  loanPrefixes: string[];
  loanSuffixes: string[];
  interactions: CultureInteractionBinding[];
}

function stableHashStr(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function sliceDeterministicPool(items: string[], seedKey: string, ratio = 0.65, minKeep = 6): string[] {
  if (items.length <= minKeep) return [...items];
  const keepCount = Math.max(minKeep, Math.min(items.length, Math.round(items.length * ratio)));
  const scored = items.map((item, idx) => ({
    item,
    score: stableHashStr(`${seedKey}::${item}::${idx}`),
  }));
  scored.sort((a, b) => a.score - b.score);
  return scored.slice(0, keepCount).map((s) => s.item);
}

/**
 * Per-world procedural naming registry that synthesizes fresh, culturally cohesive names,
 * enforces regional dialect uniformity per culture, models cross-cultural language contact,
 * limits two-consonant-initial clusters, and guarantees zero repeated names across the world.
 */
export class WorldNameRegistry {
  private prng: RandomSource;
  private maxTwoConsonantRatio: number;
  private usedSettlements = new Set<string>();
  private usedRealms = new Set<string>();
  private usedHouses = new Set<string>();
  private usedFeatures = new Set<string>();
  private recentFirstNames = new Map<string, Set<string>>();
  private explicitFamilies = new Map<string, CulturalLinguisticFamily>();
  private dialectProfiles = new Map<string, CultureDialectCacheEntry>();

  // Cross-world & per-category anti-repetition trackers
  private morphemeUsage = new Map<string, number>();
  private prefix3Usage = new Map<string, number>();
  private prefix4Usage = new Map<string, number>();
  private ending3Usage = new Map<string, number>();
  private skeletonUsage = new Map<string, number>();
  private particleCount = new Map<string, number>();
  private globalFirstNameFreq = new Map<string, number>();
  private realmFirstNameSets = new Map<string, Set<string>>();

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

    if (prng && typeof (prng as RandomSource).next === 'function') {
      this.prng = prng as RandomSource;
    } else if (typeof prng === 'function') {
      this.prng = { next: prng };
    } else {
      const seed =
        prng !== undefined && prng !== null && String(prng).trim().length > 0
          ? String(prng)
          : `world_${Date.now()}`;
      this.prng = new PRNG(seed);
    }
  }

  private incCount(map: Map<string, number>, key: string): void {
    if (!key) return;
    map.set(key, (map.get(key) || 0) + 1);
  }

  private recordNameMorphology(
    name: string,
    category: 'settlement' | 'realm' | 'house' | 'feature' | 'firstName'
  ): void {
    const core = normalizeNameCore(name);
    if (!core) return;
    const p3 = core.slice(0, 3);
    const p4 = core.slice(0, 4);
    const e3 = core.length >= 3 ? core.slice(-3) : core;
    const skel = getPhoneticSkeleton(core);

    this.incCount(this.prefix3Usage, `global::${p3}`);
    this.incCount(this.prefix3Usage, `${category}::${p3}`);
    if (p4.length >= 4) {
      this.incCount(this.prefix4Usage, `global::${p4}`);
      this.incCount(this.prefix4Usage, `${category}::${p4}`);
    }
    this.incCount(this.ending3Usage, `${category}::${e3}`);
    if (skel.length >= 3) {
      this.incCount(this.skeletonUsage, `${category}::${skel}`);
      this.incCount(this.skeletonUsage, `global::${skel}`);
    }
    if (/^(al-|de\s+|san\s+|santa\s+|porto\s+|port\s+|old\s+|new\s+|high\s+|caer\s+)/i.test(name.trim())) {
      const part = name.trim().split(/[-\s]/)[0].toLowerCase();
      this.incCount(this.particleCount, `${category}::${part}`);
    }
  }

  private recordTokens(tokens?: Array<[string, string]>): void {
    if (!tokens) return;
    for (const [poolKey, tok] of tokens) {
      this.incCount(this.morphemeUsage, `${poolKey}::${tok.toLowerCase()}`);
    }
  }

  private scoreCandidateSimilarity(
    name: string,
    category: 'settlement' | 'realm' | 'house' | 'feature' | 'firstName',
    realmScopeKey?: string
  ): number {
    const core = normalizeNameCore(name);
    if (!core) return 1000;
    const p3 = core.slice(0, 3);
    const p4 = core.slice(0, 4);
    const e3 = core.length >= 3 ? core.slice(-3) : core;
    const skel = getPhoneticSkeleton(core);

    let penalty = 0;
    // Strong penalty for repeating exact same 4-letter stem or consonant skeleton inside category or globally
    penalty += (this.prefix4Usage.get(`${category}::${p4}`) || 0) * 18;
    penalty += (this.prefix4Usage.get(`global::${p4}`) || 0) * 6;
    penalty += (this.prefix3Usage.get(`${category}::${p3}`) || 0) * 8;
    penalty += (this.prefix3Usage.get(`global::${p3}`) || 0) * 2.5;
    penalty += (this.ending3Usage.get(`${category}::${e3}`) || 0) * 4.5;
    penalty += (this.skeletonUsage.get(`${category}::${skel}`) || 0) * 20;
    penalty += (this.skeletonUsage.get(`global::${skel}`) || 0) * 7;

    if (/^(al-|de\s+|san\s+|santa\s+|porto\s+|port\s+|old\s+|new\s+|high\s+|caer\s+)/i.test(name.trim())) {
      const part = name.trim().split(/[-\s]/)[0].toLowerCase();
      penalty += (this.particleCount.get(`${category}::${part}`) || 0) * 7;
    }

    if (category === 'firstName') {
      const lower = name.trim().toLowerCase();
      penalty += (this.globalFirstNameFreq.get(lower) || 0) * 16;
      if (realmScopeKey) {
        const rSet = this.realmFirstNameSets.get(realmScopeKey.toLowerCase());
        if (rSet && rSet.has(lower)) {
          penalty += 45;
        }
      }
    }

    return penalty;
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

    if (stats.total < 4) {
      return this.prng.next() < this.maxTwoConsonantRatio;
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
    features?: Array<{ name?: string }>;
  }): void {
    for (const b of world.burgs || []) {
      if (b.name && !this.usedSettlements.has(b.name.toLowerCase())) {
        this.usedSettlements.add(b.name.toLowerCase());
        this.recordTwoConsonantStat(b.name, 'settlement');
        this.recordNameMorphology(b.name, 'settlement');
      }
    }
    for (const r of world.realms || []) {
      if (r.name && !this.usedRealms.has(r.name.toLowerCase())) {
        this.usedRealms.add(r.name.toLowerCase());
        this.recordTwoConsonantStat(r.name, 'realm');
        this.recordNameMorphology(r.name, 'realm');
      }
    }
    for (const f of world.features || []) {
      if (f.name && !this.usedFeatures.has(f.name.toLowerCase())) {
        this.usedFeatures.add(f.name.toLowerCase());
        this.recordTwoConsonantStat(f.name, 'feature');
        this.recordNameMorphology(f.name, 'feature');
      }
    }
    for (const c of world.characters || []) {
      if (c.houseName && !this.usedHouses.has(c.houseName.toLowerCase())) {
        this.usedHouses.add(c.houseName.toLowerCase());
        this.recordTwoConsonantStat(c.houseName, 'house');
        this.recordNameMorphology(c.houseName, 'house');
      }
      if (c.name) {
        const first = c.name.trim().split(/\s+of\s+/i)[0].split(/\s+/)[0];
        if (first) {
          const fl = first.toLowerCase();
          this.incCount(this.globalFirstNameFreq, fl);
          this.recordNameMorphology(first, 'firstName');
          if (c.realmId) {
            const rk = c.realmId.toLowerCase();
            let rSet = this.realmFirstNameSets.get(rk);
            if (!rSet) {
              rSet = new Set<string>();
              this.realmFirstNameSets.set(rk, rSet);
            }
            rSet.add(fl);
          }
          const scope = (c.houseName || c.realmId || 'global').toLowerCase();
          let set = this.recentFirstNames.get(scope);
          if (!set) {
            set = new Set<string>();
            this.recentFirstNames.set(scope, set);
          }
          if (!set.has(fl)) {
            set.add(fl);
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
        this.recordNameMorphology(name, 'settlement');
      }
    } else if (category === 'realm') {
      if (!this.usedRealms.has(key)) {
        this.usedRealms.add(key);
        this.recordTwoConsonantStat(name, 'realm');
        this.recordNameMorphology(name, 'realm');
      }
    } else if (category === 'house') {
      if (!this.usedHouses.has(key)) {
        this.usedHouses.add(key);
        this.recordTwoConsonantStat(name, 'house');
        this.recordNameMorphology(name, 'house');
      }
    } else if (!this.usedFeatures.has(key)) {
      this.usedFeatures.add(key);
      this.recordTwoConsonantStat(name, 'feature');
      this.recordNameMorphology(name, 'feature');
    }
  }

  public registerCultureFamily(cultureName: string, family?: string): void {
    if (!cultureName || !family) return;
    const resolved = resolveLinguisticFamily(cultureName, family);
    this.explicitFamilies.set(cultureName.toLowerCase(), resolved);
    if (!this.dialectProfiles.has(cultureName.toLowerCase())) {
      this.registerCultureDialect(cultureName, { family: resolved });
    }
  }

  public registerCultureDialect(
    cultureName: string,
    opts?: {
      family?: string;
      interactions?: Array<{
        targetCultureName: string;
        targetFamily?: string;
        relation: 'superstrate' | 'substrate' | 'adstrate' | 'liturgical';
        loanPrefixes?: string[];
        loanSuffixes?: string[];
      }>;
    }
  ): void {
    if (!cultureName) return;
    const key = cultureName.toLowerCase();
    const family = resolveLinguisticFamily(cultureName, opts?.family || this.explicitFamilies.get(key));
    this.explicitFamilies.set(key, family);

    const base = GRAMMARS[family];
    const dKey = `${family}::${key}`;

    const interactions: CultureInteractionBinding[] = (opts?.interactions || []).map((it) => ({
      targetCultureName: it.targetCultureName,
      targetFamily: resolveLinguisticFamily(it.targetCultureName, it.targetFamily),
      relation: it.relation,
      loanPrefixes: (it.loanPrefixes || []).filter(Boolean),
      loanSuffixes: (it.loanSuffixes || []).filter(Boolean),
    }));

    const loanPrefixes = Array.from(new Set(interactions.flatMap((i) => i.loanPrefixes)));
    const loanSuffixes = Array.from(new Set(interactions.flatMap((i) => i.loanSuffixes)));

    // Keep deep combinatorial variety (~86-90% of endings, minKeep >= 12) so smaller dialects don't over-recycle stems
    const dialectGrammar: PhoneticGrammar = {
      ...base,
      placeEndings: sliceDeterministicPool(base.placeEndings, `${dKey}:placeEnd`, 0.86, 12),
      compoundSuffixes: sliceDeterministicPool(base.compoundSuffixes, `${dKey}:compSuf`, 0.88, 12),
      realmEndings: sliceDeterministicPool(base.realmEndings, `${dKey}:realmEnd`, 0.88, 14),
      houseSuffixes: sliceDeterministicPool(base.houseSuffixes, `${dKey}:houseSuf`, 0.88, 12),
      maleEndings: sliceDeterministicPool(base.maleEndings, `${dKey}:maleEnd`, 0.9, 12),
      femaleEndings: sliceDeterministicPool(base.femaleEndings, `${dKey}:femEnd`, 0.9, 12),
      subStyles: base.subStyles?.map((st, idx) => ({
        ...st,
        maleEndings: sliceDeterministicPool(st.maleEndings, `${dKey}:subM_${idx}`, 0.9, 10),
        femaleEndings: sliceDeterministicPool(st.femaleEndings, `${dKey}:subF_${idx}`, 0.9, 10),
      })),
    };

    this.dialectProfiles.set(key, {
      family,
      grammar: dialectGrammar,
      loanPrefixes,
      loanSuffixes,
      interactions,
    });
  }

  private getFamilyForCulture(cultureName?: string): CulturalLinguisticFamily {
    if (cultureName) {
      const registered = this.explicitFamilies.get(cultureName.toLowerCase());
      if (registered) return registered;
    }
    return resolveLinguisticFamily(cultureName);
  }

  private getDialectForCulture(cultureName?: string): CultureDialectCacheEntry {
    const family = this.getFamilyForCulture(cultureName);
    if (cultureName) {
      const existing = this.dialectProfiles.get(cultureName.toLowerCase());
      if (existing) return existing;
      this.registerCultureDialect(cultureName, { family });
      return this.dialectProfiles.get(cultureName.toLowerCase())!;
    }
    return {
      family,
      grammar: GRAMMARS[family],
      loanPrefixes: [],
      loanSuffixes: [],
      interactions: [],
    };
  }

  private pick<T>(arr: T[]): T {
    return arr[Math.floor(this.prng.next() * arr.length)];
  }

  private synthesizePhoneticPlaceWithTokens(
    g: PhoneticGrammar,
    family: CulturalLinguisticFamily,
    maxLen = BURG_MAX_LEN,
    allowTwoConsonants = true
  ): { name: string; tokens: Array<[string, string]> } {
    const nextRand = () => this.prng.next();
    for (let i = 0; i < 24; i++) {
      const onset = pickWithConsonantLimitDiverse(
        g.placeOnsets,
        nextRand,
        i < 18 ? allowTwoConsonants : false,
        this.morphemeUsage,
        `${family}_ponset`
      );
      const ending = pickFromPool(g.placeEndings, nextRand, this.morphemeUsage, `${family}_pend`);
      const useMiddle =
        countSyllables(onset) === 1 &&
        onset.length <= 4 &&
        onset.length + ending.length <= 8 &&
        this.prng.next() < 0.42;

      const mid = useMiddle ? this.pick(g.placeMiddles) : '';
      const cand = useMiddle
        ? cleanEuphony(joinParts(joinParts(onset, mid), ending))
        : cleanEuphony(joinParts(onset, ending));

      if (
        cand.length >= 4 &&
        cand.length <= maxLen &&
        countSyllables(cand) <= 3 &&
        !hasHarshCluster(cand, false)
      ) {
        return {
          name: cand,
          tokens: [
            [`${family}_ponset`, onset],
            [`${family}_pend`, ending],
          ],
        };
      }
    }
    for (const onset of shuffleWithRng(g.placeOnsets, nextRand)) {
      if (startsWithTwoConsonants(onset)) continue;
      for (const ending of shuffleWithRng(g.placeEndings, nextRand)) {
        const cand = cleanEuphony(joinParts(onset, ending));
        if (cand.length >= 4 && cand.length <= maxLen && !hasHarshCluster(cand, false)) {
          return {
            name: cand,
            tokens: [
              [`${family}_ponset`, onset],
              [`${family}_pend`, ending],
            ],
          };
        }
      }
    }
    const fallbackOnset = pickWithConsonantLimitDiverse(
      g.placeOnsets,
      nextRand,
      false,
      this.morphemeUsage,
      `${family}_ponset`
    );
    const fallbackEnd = pickFromPool(g.placeEndings, nextRand, this.morphemeUsage, `${family}_pend`);
    return {
      name: cleanEuphony(joinParts(fallbackOnset, fallbackEnd)),
      tokens: [
        [`${family}_ponset`, fallbackOnset],
        [`${family}_pend`, fallbackEnd],
      ],
    };
  }

  private synthesizePhoneticPlace(
    g: PhoneticGrammar,
    maxLen = BURG_MAX_LEN,
    allowTwoConsonants = true
  ): string {
    return this.synthesizePhoneticPlaceWithTokens(g, 'valorian', maxLen, allowTwoConsonants).name;
  }

  private synthesizeCompoundPlaceWithTokens(
    g: PhoneticGrammar,
    family: CulturalLinguisticFamily,
    siteHint?: 'coastal' | 'mountain' | 'forest' | 'inland',
    maxLen = BURG_MAX_LEN,
    allowTwoConsonants = true,
    dialect?: CultureDialectCacheEntry
  ): { name: string; tokens: Array<[string, string]> } {
    const nextRand = () => this.prng.next();
    let suffixPool = g.compoundSuffixes;
    let suffixPoolKey = `${family}_csuf`;
    if (siteHint === 'coastal' && this.prng.next() < 0.72) {
      suffixPool = g.coastalSuffixes;
      suffixPoolKey = `${family}_coastsuf`;
    } else if (siteHint === 'mountain' && this.prng.next() < 0.72) {
      suffixPool = g.mountainSuffixes;
      suffixPoolKey = `${family}_mntsuf`;
    } else if (siteHint === 'forest' && this.prng.next() < 0.72) {
      suffixPool = g.forestSuffixes;
      suffixPoolKey = `${family}_forsuf`;
    }

    const hasLoans = Boolean(dialect && (dialect.loanSuffixes.length > 0 || dialect.loanPrefixes.length > 0));

    for (let i = 0; i < 18; i++) {
      const useLoanPrefix = hasLoans && dialect!.loanPrefixes.length > 0 && i < 6 && this.prng.next() < 0.12;
      const useLoanSuffix = hasLoans && dialect!.loanSuffixes.length > 0 && !useLoanPrefix && i < 6 && this.prng.next() < 0.12;

      const root = useLoanPrefix
        ? pickWithConsonantLimitDiverse(dialect!.loanPrefixes, nextRand, allowTwoConsonants, this.morphemeUsage, `${family}_lroot`)
        : pickWithConsonantLimitDiverse(g.compoundRoots, nextRand, allowTwoConsonants, this.morphemeUsage, `${family}_croot`);
      const suffix = useLoanSuffix
        ? pickFromPool(dialect!.loanSuffixes, nextRand, this.morphemeUsage, `${family}_lsuf`)
        : pickFromPool(suffixPool, nextRand, this.morphemeUsage, suffixPoolKey);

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
        return {
          name: cand,
          tokens: [
            [useLoanPrefix ? `${family}_lroot` : `${family}_croot`, root],
            [useLoanSuffix ? `${family}_lsuf` : suffixPoolKey, suffix],
          ],
        };
      }
    }
    return this.synthesizePhoneticPlaceWithTokens(g, family, maxLen, allowTwoConsonants);
  }

  private synthesizeQualifiedPlaceWithTokens(
    g: PhoneticGrammar,
    family: CulturalLinguisticFamily,
    siteHint?: 'coastal' | 'mountain' | 'forest' | 'inland',
    allowTwoConsonants = true,
    dialect?: CultureDialectCacheEntry
  ): { name: string; tokens: Array<[string, string]> } {
    const nextRand = () => this.prng.next();
    const qual =
      siteHint === 'coastal' && this.prng.next() < 0.4
        ? g.burgQualifiers.find((q) => /port|porto|bandar|marsa|cape/i.test(q)) ||
          pickFromPool(g.burgQualifiers, nextRand, this.morphemeUsage, `${family}_bqual`)
        : pickFromPool(g.burgQualifiers, nextRand, this.morphemeUsage, `${family}_bqual`);

    const coreRes = this.prng.next() < 0.55
      ? this.synthesizePhoneticPlaceWithTokens(g, family, 8, allowTwoConsonants)
      : this.synthesizeCompoundPlaceWithTokens(g, family, siteHint, 9, allowTwoConsonants, dialect);

    if (!coreRes.name || coreRes.name.toLowerCase().startsWith(qual.toLowerCase().replace(/[-\s]/g, ''))) {
      return this.synthesizePhoneticPlaceWithTokens(g, family, BURG_MAX_LEN, allowTwoConsonants);
    }
    const formatted = qual.endsWith('-') ? `${qual}${coreRes.name}` : `${qual} ${coreRes.name}`;
    return {
      name: formatted,
      tokens: [[`${family}_bqual`, qual], ...coreRes.tokens],
    };
  }

  /**
   * Generates a globally unique settlement/burg name tailored to culture, dialect & terrain,
   * strongly avoiding shared stems, prefixes, skeletons, or repetitive morphemes.
   */
  public nextBurgName(
    cultureName?: string,
    siteHint?: 'coastal' | 'mountain' | 'forest' | 'inland'
  ): string {
    const dialect = this.getDialectForCulture(cultureName);
    const g = dialect.grammar;
    const family = dialect.family;
    const allowCC = this.canUseTwoConsonantStart('settlement');

    let best: { name: string; penalty: number; tokens: Array<[string, string]> } | null = null;
    for (let attempt = 0; attempt < 48; attempt++) {
      const targetMax = attempt < 28 ? 10 : BURG_MAX_LEN;
      const allowNow = attempt < 36 ? allowCC : true;
      const roll = this.prng.next();
      let res: { name: string; tokens: Array<[string, string]> };
      let isCompound = false;

      if (roll < 0.44) {
        isCompound = true;
        res = this.synthesizeCompoundPlaceWithTokens(g, family, siteHint, targetMax, allowNow, dialect);
      } else if (roll < 0.88) {
        res = this.synthesizePhoneticPlaceWithTokens(g, family, targetMax, allowNow);
      } else {
        res = this.synthesizeQualifiedPlaceWithTokens(g, family, siteHint, allowNow, dialect);
      }

      const candidate = res.name;
      const key = candidate.toLowerCase();
      const singleWordCheck = candidate.includes(' ') || candidate.includes('-')
        ? candidate.length <= 15
        : candidate.length <= targetMax && countSyllables(candidate) <= 3;

      if (
        candidate.length >= 4 &&
        singleWordCheck &&
        !hasHarshCluster(candidate, isCompound) &&
        (attempt >= 36 || allowCC || !startsWithTwoConsonants(candidate)) &&
        !this.usedSettlements.has(key) &&
        !this.usedRealms.has(key) &&
        !this.usedHouses.has(key)
      ) {
        const penalty = this.scoreCandidateSimilarity(candidate, 'settlement');
        if (!best || penalty < best.penalty) {
          best = { name: candidate, penalty, tokens: res.tokens };
        }
        if (penalty === 0) break;
      }
    }

    if (best) {
      this.usedSettlements.add(best.name.toLowerCase());
      this.recordTwoConsonantStat(best.name, 'settlement');
      this.recordNameMorphology(best.name, 'settlement');
      this.recordTokens(best.tokens);
      return best.name;
    }

    const qualifiers = g.burgQualifiers.length > 0 ? g.burgQualifiers : ['Old', 'New', 'High', 'Low', 'East', 'West'];
    for (let i = 0; i < 48; i++) {
      const base = this.synthesizePhoneticPlaceWithTokens(g, family, 9, false);
      const q = pickFromPool(qualifiers, () => this.prng.next(), this.morphemeUsage, `${family}_bqual`);
      const qualified = q.endsWith('-') ? `${q}${base.name}` : `${q} ${base.name}`;
      const key = qualified.toLowerCase();
      if (!this.usedSettlements.has(key) && !this.usedRealms.has(key)) {
        this.usedSettlements.add(key);
        this.recordTwoConsonantStat(qualified, 'settlement');
        this.recordNameMorphology(qualified, 'settlement');
        this.recordTokens([[`${family}_bqual`, q], ...base.tokens]);
        return qualified;
      }
    }

    const altQuals = ['Upper', 'Lower', 'Greater', 'Lesser', 'Far', 'Near', 'Old', 'New', 'High', 'Low', 'North', 'South', 'East', 'West'];
    for (let i = 0; i < 60; i++) {
      const p1 = this.synthesizePhoneticPlaceWithTokens(g, family, 8, false);
      const p2 = this.synthesizePhoneticPlace(g, 6, false);
      const q = altQuals[(i + this.usedSettlements.size) % altQuals.length];
      const fallback = i % 2 === 0 ? `${q} ${p1.name}` : `${p1.name}${p2.toLowerCase()}`;
      const fKey = fallback.toLowerCase();
      if (!this.usedSettlements.has(fKey) && !this.usedRealms.has(fKey)) {
        this.usedSettlements.add(fKey);
        this.recordTwoConsonantStat(fallback, 'settlement');
        this.recordNameMorphology(fallback, 'settlement');
        return fallback;
      }
    }

    const lastResort = `${this.synthesizePhoneticPlace(g, 7, false)} ${this.synthesizePhoneticPlace(g, 6, false)}`;
    this.usedSettlements.add(lastResort.toLowerCase());
    this.recordTwoConsonantStat(lastResort, 'settlement');
    this.recordNameMorphology(lastResort, 'settlement');
    return lastResort;
  }

  /**
   * Generates a globally unique Realm / Kingdom name (distinct from settlements & houses,
   * repelling repeated prefixes, consonant skeletons, and endings).
   */
  public nextRealmName(cultureName?: string): string {
    const dialect = this.getDialectForCulture(cultureName);
    const g = dialect.grammar;
    const family = dialect.family;
    const nextRand = () => this.prng.next();
    const allowCC = this.canUseTwoConsonantStart('realm');

    let best: { name: string; penalty: number; tokens: Array<[string, string]> } | null = null;
    for (let attempt = 0; attempt < 48; attempt++) {
      const targetMax = attempt < 30 ? 10 : REALM_MAX_LEN;
      const allowNow = attempt < 36 ? allowCC : true;
      const onset = pickWithConsonantLimitDiverse(
        g.placeOnsets,
        nextRand,
        allowNow,
        this.morphemeUsage,
        `${family}_ponset`
      );
      const ending = pickFromPool(g.realmEndings, nextRand, this.morphemeUsage, `${family}_rend`);
      const useMiddle =
        countSyllables(onset) === 1 &&
        onset.length <= 4 &&
        onset.length + ending.length <= 8 &&
        this.prng.next() < 0.42;

      const candidate = useMiddle
        ? cleanEuphony(joinParts(joinParts(onset, this.pick(g.placeMiddles)), ending))
        : cleanEuphony(joinParts(onset, ending));

      const key = candidate.toLowerCase();
      if (
        candidate.length >= 5 &&
        candidate.length <= targetMax &&
        countSyllables(candidate) <= 4 &&
        !hasHarshCluster(candidate, false) &&
        (attempt >= 36 || allowCC || !startsWithTwoConsonants(candidate)) &&
        !this.usedRealms.has(key) &&
        !this.usedSettlements.has(key) &&
        !this.usedHouses.has(key)
      ) {
        const penalty = this.scoreCandidateSimilarity(candidate, 'realm');
        if (!best || penalty < best.penalty) {
          best = {
            name: candidate,
            penalty,
            tokens: [
              [`${family}_ponset`, onset],
              [`${family}_rend`, ending],
            ],
          };
        }
        if (penalty === 0) break;
      }
    }

    if (best) {
      this.usedRealms.add(best.name.toLowerCase());
      this.recordTwoConsonantStat(best.name, 'realm');
      this.recordNameMorphology(best.name, 'realm');
      this.recordTokens(best.tokens);
      return best.name;
    }

    const qualifiers = ['High', 'Grand', 'Upper', 'Outer', 'New'];
    for (let i = 0; i < 30; i++) {
      const base = this.synthesizePhoneticPlaceWithTokens(g, family, 8, false);
      const q = this.pick(qualifiers);
      const qualified = `${q} ${base.name}`;
      const key = qualified.toLowerCase();
      if (!this.usedRealms.has(key) && !this.usedSettlements.has(key)) {
        this.usedRealms.add(key);
        this.recordTwoConsonantStat(qualified, 'realm');
        this.recordNameMorphology(qualified, 'realm');
        this.recordTokens(base.tokens);
        return qualified;
      }
    }

    const altRealmQuals = ['High', 'Grand', 'Upper', 'Outer', 'Greater', 'Crown', 'Arch', 'March'];
    for (let i = 0; i < 40; i++) {
      const p1 = this.synthesizePhoneticPlace(g, 7, false);
      const q = altRealmQuals[(i + this.usedRealms.size) % altRealmQuals.length];
      const candidate = i % 2 === 0 ? `${q} ${p1}` : `${p1}${pickFromPool(g.realmEndings, nextRand, this.morphemeUsage, `${family}_rend`)}`;
      const rKey = candidate.toLowerCase();
      if (!this.usedRealms.has(rKey) && !this.usedSettlements.has(rKey)) {
        this.usedRealms.add(rKey);
        this.recordTwoConsonantStat(candidate, 'realm');
        this.recordNameMorphology(candidate, 'realm');
        return candidate;
      }
    }

    const lastResort = `${this.synthesizePhoneticPlace(g, 7, false)} ${this.synthesizePhoneticPlace(g, 6, false)}`;
    this.usedRealms.add(lastResort.toLowerCase());
    this.recordTwoConsonantStat(lastResort, 'realm');
    this.recordNameMorphology(lastResort, 'realm');
    return lastResort;
  }

  /**
   * Generates a globally unique Noble House surname for Monarchs, Dukes, Counts, Barons & Courtiers,
   * rotating house prefixes, suffixes, particles, and phonetic stems across the world.
   */
  public nextHouseName(cultureName?: string, excludeHouses?: Set<string>): string {
    const dialect = this.getDialectForCulture(cultureName);
    const g = dialect.grammar;
    const family = dialect.family;
    const nextRand = () => this.prng.next();
    const allowCC = this.canUseTwoConsonantStart('house');

    let best: { name: string; penalty: number; partsUsed: Array<[string, string]> } | null = null;
    for (let attempt = 0; attempt < 48; attempt++) {
      const maxCore = attempt < 30 ? 9 : HOUSE_CORE_MAX_LEN;
      const allowNow = attempt < 36 ? allowCC : true;
      const { name: candidate, isCompound, partsUsed } = synthesizeHouseNameCandidate(
        g,
        nextRand,
        allowNow,
        this.morphemeUsage,
        family
      );
      const key = candidate.toLowerCase();
      if (
        isValidHouseCandidate(candidate, maxCore, isCompound) &&
        (attempt >= 36 || allowCC || !startsWithTwoConsonants(candidate)) &&
        !this.usedHouses.has(key) &&
        !this.usedRealms.has(key) &&
        !this.usedSettlements.has(key) &&
        !(excludeHouses && excludeHouses.has(key))
      ) {
        const penalty = this.scoreCandidateSimilarity(candidate, 'house');
        if (!best || penalty < best.penalty) {
          best = { name: candidate, penalty, partsUsed };
        }
        if (penalty === 0) break;
      }
    }

    if (best) {
      this.usedHouses.add(best.name.toLowerCase());
      this.recordTwoConsonantStat(best.name, 'house');
      this.recordNameMorphology(best.name, 'house');
      this.recordTokens(best.partsUsed);
      return best.name;
    }

    for (let i = 0; i < 40; i++) {
      const root = pickWithConsonantLimitDiverse(
        g.compoundRoots,
        nextRand,
        false,
        this.morphemeUsage,
        `${family}_croot`
      );
      const suffix = pickFromPool(g.houseSuffixes, nextRand, this.morphemeUsage, `${family}_hsuf`);
      const fallback = cleanEuphony(joinParts(root, suffix, true));
      const key = fallback.toLowerCase();
      if (
        fallback.length <= 12 &&
        !hasHarshCluster(fallback, true) &&
        !this.usedHouses.has(key) &&
        !this.usedRealms.has(key) &&
        !(excludeHouses && excludeHouses.has(key))
      ) {
        this.usedHouses.add(key);
        this.recordTwoConsonantStat(fallback, 'house');
        this.recordNameMorphology(fallback, 'house');
        this.recordTokens([
          [`${family}_croot`, root],
          [`${family}_hsuf`, suffix],
        ]);
        return fallback;
      }
    }

    for (let i = 0; i < 60; i++) {
      const p1 = this.synthesizePhoneticPlace(g, 7, false).replace(/[-\s]+/g, '');
      const suffix = pickFromPool(g.houseSuffixes, nextRand, this.morphemeUsage, `${family}_hsuf`).replace(/[-\s]+/g, '');
      const compound = cleanEuphony(joinParts(p1, suffix, true));
      const cKey = compound.toLowerCase();
      if (
        compound.length >= 4 &&
        !this.usedHouses.has(cKey) &&
        !this.usedRealms.has(cKey) &&
        !(excludeHouses && excludeHouses.has(cKey))
      ) {
        this.usedHouses.add(cKey);
        this.recordTwoConsonantStat(compound, 'house');
        this.recordNameMorphology(compound, 'house');
        return compound;
      }
    }

    const uniqueHouse =
      sanitizeHouseName(
        `${this.synthesizePhoneticPlace(g, 6, false).replace(/[-\s0-9]+/g, '')}${this.synthesizePhoneticPlace(g, 5, false).replace(/[-\s0-9]+/g, '').toLowerCase()}`
      ) || 'Aldercrest';
    this.usedHouses.add(uniqueHouse.toLowerCase());
    this.recordTwoConsonantStat(uniqueHouse, 'house');
    this.recordNameMorphology(uniqueHouse, 'house');
    return uniqueHouse;
  }

  /**
   * Generates a culturally authentic, non-repeating character first name.
   * Ensures zero duplicates within a house and strongly avoids repeating first names
   * or identical opening stems within the same realm and across neighboring courts.
   */
  public nextFirstName(
    cultureName: string | undefined,
    gender: 'Male' | 'Female',
    scopeKey = 'global',
    realmScopeKey?: string
  ): string {
    const dialect = this.getDialectForCulture(cultureName);
    const g = dialect.grammar;
    const family = dialect.family;
    const normScope = scopeKey.toLowerCase();
    let scopeSet = this.recentFirstNames.get(normScope);
    if (!scopeSet) {
      scopeSet = new Set<string>();
      this.recentFirstNames.set(normScope, scopeSet);
    }

    const normRealmScope = realmScopeKey?.toLowerCase();
    let realmSet = normRealmScope ? this.realmFirstNameSets.get(normRealmScope) : undefined;
    if (normRealmScope && !realmSet) {
      realmSet = new Set<string>();
      this.realmFirstNameSets.set(normRealmScope, realmSet);
    }

    const isMale = gender === 'Male';
    const nextRand = () => this.prng.next();
    const allowCC = this.canUseTwoConsonantStart('firstName', normScope);

    let best: { name: string; penalty: number } | null = null;
    for (let attempt = 0; attempt < 36; attempt++) {
      const maxLen = attempt < 24 ? 9 : FIRST_NAME_MAX_LEN;
      const allowNow = attempt < 28 ? allowCC : true;
      const candidate = synthesizeFirstNameCandidate(
        g,
        isMale,
        nextRand,
        maxLen,
        allowNow,
        this.morphemeUsage,
        family
      );
      const key = candidate.toLowerCase();
      if (
        candidate.length >= 3 &&
        candidate.length <= maxLen &&
        countSyllables(candidate) <= 3 &&
        !hasHarshCluster(candidate, false) &&
        (attempt >= 28 || allowCC || !startsWithTwoConsonants(candidate)) &&
        !scopeSet.has(key)
      ) {
        const penalty = this.scoreCandidateSimilarity(candidate, 'firstName', realmScopeKey);
        if (!best || penalty < best.penalty) {
          best = { name: candidate, penalty };
        }
        if (penalty === 0) break;
      }
    }

    if (best) {
      const key = best.name.toLowerCase();
      scopeSet.add(key);
      if (realmSet) realmSet.add(key);
      this.incCount(this.globalFirstNameFreq, key);
      this.recordTwoConsonantStat(best.name, 'firstName', normScope);
      this.recordNameMorphology(best.name, 'firstName');
      this.incCount(this.morphemeUsage, `${family}_onset_${isMale ? 'm' : 'f'}::${key.slice(0, 3)}`);
      return best.name;
    }

    const deterministic = findUnusedFirstNameDeterministically(
      g,
      isMale,
      scopeSet,
      FIRST_NAME_MAX_LEN,
      nextRand
    );
    if (deterministic) {
      const key = deterministic.toLowerCase();
      scopeSet.add(key);
      if (realmSet) realmSet.add(key);
      this.incCount(this.globalFirstNameFreq, key);
      this.recordTwoConsonantStat(deterministic, 'firstName', normScope);
      this.recordNameMorphology(deterministic, 'firstName');
      return deterministic;
    }

    const fallback = synthesizeFirstNameCandidate(g, isMale, nextRand, FIRST_NAME_MAX_LEN, false);
    const fKey = fallback.toLowerCase();
    scopeSet.add(fKey);
    if (realmSet) realmSet.add(fKey);
    this.incCount(this.globalFirstNameFreq, fKey);
    this.recordTwoConsonantStat(fallback, 'firstName', normScope);
    this.recordNameMorphology(fallback, 'firstName');
    return fallback;
  }

  private usedWaterBodyRoots = new Set<string>();

  /**
   * Generates a globally unique geographic feature name (river, mountain range, forest, water body, or region).
   */
  public nextFeatureName(
    cultureName: string | undefined,
    kind: 'river' | 'mountain' | 'forest' | 'ocean' | 'sea' | 'bay' | 'strait' | 'lake' | 'region'
  ): string {
    const family = this.getFamilyForCulture(cultureName);
    const seedPrefix = `${family}_${kind}_${this.usedFeatures.size}`;
    const allowCC = this.canUseTwoConsonantStart('feature');
    const ccChance = allowCC ? 0.5 : 0;
    const isWaterKind =
      kind === 'ocean' ||
      kind === 'sea' ||
      kind === 'bay' ||
      kind === 'strait' ||
      kind === 'lake' ||
      kind === 'river';

    const extractWaterTokens = (label: string): string[] =>
      label
        .toLowerCase()
        .replace(/[^a-z\s'-]/g, ' ')
        .split(/[\s'-]+/)
        .filter(
          (tok) =>
            tok.length >= 4 &&
            ![
              'ocean', 'sea', 'bay', 'gulf', 'sound', 'bight', 'firth', 'fjord', 'inlet', 'cove',
              'strait', 'straits', 'narrows', 'channel', 'passage', 'reach', 'deep', 'deeps',
              'expanse', 'waters', 'lake', 'loch', 'llyn', 'mere', 'tarn', 'vatn', 'lago', 'ozero',
              'river', 'water', 'stream', 'brook', 'fiume', 'mare', 'golfo', 'baia', 'bahia',
              'bahr', 'khalij', 'nahr', 'wadi', 'buhayrat', 'birkat', 'estrecho', 'bocca',
              'pelagos', 'kolpos', 'limne', 'potamos', 'zaliv', 'proliv', 'tengiz', 'more',
              'great', 'outer', 'inner', 'upper', 'lower', 'north', 'south', 'east', 'west',
              'from', 'into', 'over', 'with',
            ].includes(tok)
        );

    let best: { name: string; penalty: number } | null = null;
    for (let attempt = 0; attempt < 36; attempt++) {
      const seed = `${seedPrefix}_${attempt}_${Math.floor(this.prng.next() * 1e6)}`;
      const chance = attempt < 24 ? ccChance : DEFAULT_MAX_TWO_CONSONANT_RATIO;
      let candidate = '';
      if (kind === 'river') candidate = generateRiverName(cultureName, seed, chance);
      else if (kind === 'mountain') candidate = generateMountainRangeName(cultureName, seed, chance);
      else if (kind === 'forest') candidate = generateForestName(cultureName, seed, chance);
      else if (
        kind === 'ocean' ||
        kind === 'sea' ||
        kind === 'bay' ||
        kind === 'strait' ||
        kind === 'lake'
      ) {
        candidate = generateWaterBodyName(kind, cultureName, seed, chance);
      } else {
        candidate = generateRegionName(cultureName, undefined, seed, chance);
      }

      const key = candidate.toLowerCase();
      if (
        (attempt >= 24 || allowCC || !startsWithTwoConsonants(candidate)) &&
        !this.usedFeatures.has(key) &&
        !this.usedRealms.has(key) &&
        !this.usedSettlements.has(key)
      ) {
        let penalty = this.scoreCandidateSimilarity(candidate, 'feature');
        if (isWaterKind) {
          const toks = extractWaterTokens(candidate);
          for (const t of toks) {
            if (this.usedWaterBodyRoots.has(t)) penalty += 6;
          }
        }
        if (!best || penalty < best.penalty) {
          best = { name: candidate, penalty };
        }
        if (penalty === 0) break;
      }
    }

    if (best) {
      this.usedFeatures.add(best.name.toLowerCase());
      if (isWaterKind) {
        for (const t of extractWaterTokens(best.name)) {
          this.usedWaterBodyRoots.add(t);
        }
      }
      this.recordTwoConsonantStat(best.name, 'feature');
      this.recordNameMorphology(best.name, 'feature');
      return best.name;
    }

    const fallback = `${generateRegionName(cultureName, undefined, `${seedPrefix}_fb`, 0)} ${this.usedFeatures.size + 1}`;
    this.usedFeatures.add(fallback.toLowerCase());
    this.recordTwoConsonantStat(fallback, 'feature');
    this.recordNameMorphology(fallback, 'feature');
    return fallback;
  }

  /**
   * Generates a globally unique, culturally authentic water-body name
   * (ocean, sea, bay, strait, lake, or river) with cross-body root deduplication.
   */
  public nextWaterBodyName(
    cultureName: string | undefined,
    kind: WaterBodyNameKind
  ): string {
    return this.nextFeatureName(cultureName, kind);
  }
}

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
  const excludedPrefixes = new Map<string, number>();
  if (excludeFirstNames) {
    for (const raw of excludeFirstNames) {
      const first = String(raw || '').trim().split(/\s+of\s+House\s+/i)[0].split(/\s+/)[0].toLowerCase();
      if (first) {
        excluded.add(first);
        const p3 = stripDiacritics(first).slice(0, 3);
        excludedPrefixes.set(p3, (excludedPrefixes.get(p3) || 0) + 1);
      }
    }
  }

  const rng = seed !== undefined ? new PRNG(String(seed)) : null;
  let _fnSeq = 0;
  const nextRand = () =>
    rng ? rng.next() : counterUnit('naming_first', isMale ? 'm' : 'f', String(cultureName || ''), _fnSeq++, 'n');
  const allowCC = nextRand() < maxTwoConsonantChance;

  let best: { name: string; pen: number } | null = null;
  for (let attempt = 0; attempt < 36; attempt++) {
    const maxLen = attempt < 24 ? 9 : FIRST_NAME_MAX_LEN;
    const allowNow = attempt < 28 ? allowCC : true;
    const candidate = synthesizeFirstNameCandidate(g, isMale, nextRand, maxLen, allowNow);
    const key = candidate.toLowerCase();
    if (
      candidate.length >= 3 &&
      candidate.length <= maxLen &&
      countSyllables(candidate) <= 3 &&
      !hasHarshCluster(candidate, false) &&
      (attempt >= 28 || allowCC || !startsWithTwoConsonants(candidate)) &&
      !excluded.has(key)
    ) {
      const p3 = stripDiacritics(key).slice(0, 3);
      const pen = excludedPrefixes.get(p3) || 0;
      if (!best || pen < best.pen) best = { name: candidate, pen };
      if (pen === 0) break;
    }
  }
  if (best) return best.name;

  return (
    findUnusedFirstNameDeterministically(g, isMale, excluded, FIRST_NAME_MAX_LEN, nextRand) ||
    synthesizeFirstNameCandidate(g, isMale, nextRand, FIRST_NAME_MAX_LEN, false)
  );
}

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
  const excludedStems = new Map<string, number>();
  if (excludeHouses) {
    for (const h of excludeHouses) {
      const k = String(h || '').trim().toLowerCase();
      if (k) {
        excluded.add(k);
        const core = normalizeNameCore(k);
        if (core.length >= 3) {
          excludedStems.set(core.slice(0, 3), (excludedStems.get(core.slice(0, 3)) || 0) + 1);
        }
      }
    }
  }
  if (fallbackSeatName) {
    const seatKey = fallbackSeatName.trim().toLowerCase();
    if (seatKey) excluded.add(seatKey);
  }

  const rng = seed !== undefined ? new PRNG(String(seed)) : null;
  let _hnSeq = 0;
  const nextRand = () =>
    rng ? rng.next() : counterUnit('naming_house', String(fallbackSeatName || ''), String(cultureName || ''), _hnSeq++, 'h');
  const allowCC = nextRand() < maxTwoConsonantChance;

  let best: { name: string; pen: number } | null = null;
  for (let attempt = 0; attempt < 42; attempt++) {
    const maxCore = attempt < 28 ? 9 : HOUSE_CORE_MAX_LEN;
    const allowNow = attempt < 34 ? allowCC : true;
    const { name: candidate, isCompound } = synthesizeHouseNameCandidate(
      g,
      nextRand,
      allowNow
    );
    const key = candidate.toLowerCase();
    if (
      isValidHouseCandidate(candidate, maxCore, isCompound) &&
      (attempt >= 34 || allowCC || !startsWithTwoConsonants(candidate)) &&
      !excluded.has(key)
    ) {
      const core = normalizeNameCore(key);
      const pen = (excludedStems.get(core.slice(0, 3)) || 0) * 5 + (fallbackSeatName && core.startsWith(normalizeNameCore(fallbackSeatName).slice(0, 4)) ? 4 : 0);
      if (!best || pen < best.pen) best = { name: candidate, pen };
      if (pen === 0) break;
    }
  }
  if (best) return best.name;

  for (const root of shuffleWithRng(g.compoundRoots, nextRand)) {
    if (startsWithTwoConsonants(root)) continue;
    for (const suf of shuffleWithRng(g.houseSuffixes, nextRand)) {
      const cand = sanitizeHouseName(cleanEuphony(joinParts(root, suf, true)));
      if (cand && !/\d/.test(cand) && !hasHarshCluster(cand, true) && !excluded.has(cand.toLowerCase())) {
        return cand;
      }
    }
  }
  const root = pickWithConsonantLimit(g.compoundRoots, nextRand, false);
  const suf = g.houseSuffixes[Math.floor(nextRand() * g.houseSuffixes.length)];
  return sanitizeHouseName(cleanEuphony(joinParts(root, suf, true))) || 'Aldercrest';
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
  alpine: ['Senner', 'Schmied', 'Zimmermann', 'Steinmetz', 'Jager', 'Gerber', 'Muller', 'Holzer', 'Sager'],
  estuary: ['Bakker', 'Smit', 'Kuiper', 'Timmerman', 'Schipper', 'Visser', 'Molenaar', 'Wever', 'Dijkman'],
  sunsteppe: ['Zargar', 'Kafshgar', 'Bazzaz', 'Ahangar', 'Najjar', 'Bafandeh', 'Attar', 'Karvan', 'Mimar'],
  insular: ['Pearler', 'Sailmaker', 'Ropewright', 'Pilot', 'Caulker', 'Salter', 'Netter', 'Shipwright'],
  fenland: ['Reeder', 'Fowler', 'Eel-Catcher', 'Ditcher', 'Turf-Cutter', 'Ferryman', 'Thatcher', 'Osiersmith'],
  taiga: ['Seppa', 'Puuseppa', 'Metsastaja', 'Kalastaja', 'Nahkuri', 'Tervanpolttaja', 'Myllymies', 'Suutari'],
};

const COMMONER_TOPOGRAPHIC_BYNAMES: Record<CulturalLinguisticFamily, string[]> = {
  valorian: ['Brook', 'Hill', 'Ford', 'Marsh', 'Wood', 'Ash', 'Thorn', 'Green', 'Stone', 'Wells'],
  skaldic: ['Fjell', 'Vik', 'Holm', 'Strand', 'Lund', 'Dal', 'Berg', 'Moss'],
  qadiri: ['Al-Bahr', 'Al-Jabal', 'Al-Raml', 'Al-Wadi', 'Al-Nahr', 'Al-Qasr'],
  sylvathi: ['Glen', 'Moss', 'Briar', 'Fern', 'Brook', 'Alder', 'Rowan', 'Heath'],
  kharaz: ['Crag', 'Slate', 'Flint', 'Coal', 'Cairn', 'Ridge', 'Deep', 'Vein'],
  byzantion: ['Limani', 'Kastri', 'Nisi', 'Vouno', 'Potami', 'Dafni'],
  steppic: ['Tagh', 'Gol', 'Steppe', 'Boran', 'Bulak', 'Chul'],
  ostlandic: ['Bor', 'Reka', 'Gora', 'Les', 'Most', 'Pole', 'Dub'],
  iberan: ['del Rio', 'del Monte', 'de la Vega', 'del Valle', 'de la Peña', 'del Pino'],
  maritime: ['da Ponte', 'dal Lido', 'del Mare', 'da Riva', 'del Porto', 'da Costa'],
  alpine: ['am Bach', 'vom Horn', 'im Tal', 'ab der Fluh', 'zu Stein', 'im Wald'],
  estuary: ['van Dijk', 'aan Zee', 'van der Vliet', 'op de Kade', 'van Brug', 'uit het Veen'],
  sunsteppe: ['Kuhestani', 'Rudbari', 'Dashti', 'Chashmeh', 'Darbandi', 'Shahraki'],
  insular: ['of the Cay', 'by the Reef', 'Tidewater', 'Salt-Spray', 'Shoalsman', 'Harborhead'],
  fenland: ['by the Lode', 'of the Sedge', 'Mireford', 'Reedbank', 'Fenner', 'Willow-Holt'],
  taiga: ['Jarvinen', 'Koskinen', 'Maki', 'Niemi', 'Salmi', 'Korpela', 'Vuori'],
};

const HERBALIST_BYNAME: Record<CulturalLinguisticFamily, string> = {
  valorian: 'the Herbalist',
  skaldic: 'Herb-Wife',
  qadiri: 'Al-Attar',
  sylvathi: 'the Herbalist',
  kharaz: 'Moss-Brewer',
  byzantion: 'Myrepsos',
  steppic: 'Root-Seeker',
  ostlandic: 'Znachar',
  iberan: 'Herbolario',
  maritime: 'Speziale',
  alpine: 'Krautner',
  estuary: 'Kruidenier',
  sunsteppe: 'Hakim-Darugheh',
  insular: 'Kelp-Brewer',
  fenland: 'Leech-Gatherer',
  taiga: 'Rohtolainen',
};

const BARD_BYNAME: Record<CulturalLinguisticFamily, string> = {
  valorian: 'the Harper',
  skaldic: 'the Skald',
  qadiri: 'the Oud-Singer',
  sylvathi: 'the Harper',
  kharaz: 'the Saga-Chanter',
  byzantion: 'the Hymnographer',
  steppic: 'the Horsehead-Fiddler',
  ostlandic: 'the Guslar',
  iberan: 'the Trovador',
  maritime: 'the Cantastorie',
  alpine: 'the Minnesinger',
  estuary: 'the Rederijker',
  sunsteppe: 'the Chang-Player',
  insular: 'the Conch-Chanter',
  fenland: 'the Reed-Piper',
  taiga: 'the Runo-Singer',
};

/**
 * Generates an authentic non-noble commoner name with an occupational, topographic,
 * patronymic, or origin byname without inventing a fake noble House.
 */
export function generateCommonerFullName(
  firstName: string,
  cultureName: string | undefined,
  burgName?: string,
  roleHint?: string,
  seed?: string | number
): string {
  const family = resolveLinguisticFamily(cultureName);
  const g = GRAMMARS[family] || GRAMMARS.valorian;
  const rng = new PRNG(String(seed ?? `${firstName}_${burgName ?? ''}`));
  const trades = COMMONER_TRADE_BYNAMES[family] || COMMONER_TRADE_BYNAMES.valorian;
  const topos = COMMONER_TOPOGRAPHIC_BYNAMES[family] || COMMONER_TOPOGRAPHIC_BYNAMES.valorian;

  const rLower = (roleHint || '').toLowerCase();
  if (rLower.includes('miller')) {
    return burgName && rng.next() < 0.5 ? `${firstName} the Miller of ${burgName}` : `${firstName} Miller`;
  }
  if (rLower.includes('herbalist')) {
    const label = HERBALIST_BYNAME[family] || 'the Herbalist';
    return burgName && rng.next() < 0.5
      ? `${firstName} ${label} of ${burgName}`
      : `${firstName} ${label}`;
  }
  if (rLower.includes('bard') || rLower.includes('minstrel')) {
    const label = BARD_BYNAME[family] || 'the Harper';
    return burgName && rng.next() < 0.5
      ? `${firstName} ${label} of ${burgName}`
      : `${firstName} ${label}`;
  }

  const roll = rng.next();
  if (roll < 0.28 && burgName) {
    return `${firstName} of ${burgName}`;
  }
  if (roll < 0.56) {
    const byname = trades[Math.floor(rng.next() * trades.length)];
    return `${firstName} ${byname}`;
  }
  if (roll < 0.80) {
    const topo = topos[Math.floor(rng.next() * topos.length)];
    return `${firstName} ${topo}`;
  }

  // Cultural patronymic
  const dadRoot = synthesizeFirstNameCandidate(g, true, () => rng.next(), 8, false);
  if (family === 'skaldic') return `${firstName} ${dadRoot}sson`;
  if (family === 'qadiri') return `${firstName} ibn ${dadRoot}`;
  if (family === 'ostlandic') return `${firstName} ${dadRoot}ovich`;
  if (family === 'sylvathi') return `${firstName} ap ${dadRoot}`;
  if (family === 'iberan') return `${firstName} ${dadRoot.replace(/[aeiou]$/, '')}ez`;
  return `${firstName} ${trades[Math.floor(rng.next() * trades.length)]}`;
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
  alpine: ['Ache', 'Bach', 'Rhein', 'Schmelz'],
  estuary: ['Vliet', 'Vaart', 'Maas', 'Diep'],
  sunsteppe: ['Rud', 'Darya', 'Juy', 'Chashmeh'],
  insular: ['Channel', 'Tideway', 'Flow', 'Creek'],
  fenland: ['Lode', 'Ouse', 'Eau', 'Beck'],
  taiga: ['Joki', 'Virta', 'Koski', 'Puro'],
};

const MOUNTAIN_RANGE_SUFFIXES: Record<CulturalLinguisticFamily, string[]> = {
  valorian: ['crag', 'peak', 'tor', 'ridge', 'fell', 'cliff'],
  skaldic: ['fjell', 'tind', 'berg', 'horn', 'kamm'],
  qadiri: ['ridge', 'mesa', 'crag'],
  sylvathi: ['tor', 'crag', 'ridge', 'ben', 'pen'],
  kharaz: ['peak', 'crag', 'spine', 'horn', 'ridge'],
  byzantion: ['ridge', 'cliff', 'peak', 'mount'],
  steppic: ['tagh', 'ridge', 'crag', 'peak'],
  ostlandic: ['gora', 'crag', 'ridge', 'versh'],
  iberan: ['pico', 'cerro', 'roca'],
  maritime: ['monte', 'cima', 'colle'],
  alpine: ['horn', 'spitz', 'grat', 'fluh', 'joch'],
  estuary: ['duin', 'rug', 'heuvel'],
  sunsteppe: ['kuh', 'band', 'qaf', 'tepe'],
  insular: ['cone', 'caldera', 'bluff', 'spine'],
  fenland: ['knoll', 'tor', 'ridge'],
  taiga: ['tunturi', 'vaara', 'vuori', 'harju'],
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

  for (let attempt = 0; attempt < 24; attempt++) {
    const allowNow = attempt < 16 ? allowCC : false;
    if (family === 'qadiri' || family === 'iberan' || family === 'maritime') {
      const prefix = pick(RIVER_SUFFIXES[family]);
      const onset = pickWithConsonantLimit(g.placeOnsets, nextRand, allowNow);
      const stem = cleanEuphony(joinParts(onset, pick(g.placeEndings)));
      if (!hasHarshCluster(stem, false)) {
        return family === 'qadiri' ? `${prefix} Al-${stem}` : `${prefix} ${stem}`;
      }
      continue;
    }
    if (family === 'byzantion') {
      const onset = pickWithConsonantLimit(g.placeOnsets, nextRand, allowNow);
      const stem = cleanEuphony(joinParts(onset, pick(g.maleEndings)));
      if (!hasHarshCluster(stem, false)) {
        return `${stem} ${pick(RIVER_SUFFIXES.byzantion)}`;
      }
      continue;
    }

    if (nextRand() < 0.52) {
      const root = pickWithConsonantLimit(g.compoundRoots, nextRand, allowNow);
      const suf = pick(RIVER_SUFFIXES[family]);
      const cand = cleanEuphony(joinParts(root, suf, true));
      if (!hasHarshCluster(cand, true)) return cand;
      continue;
    }
    const onset = pickWithConsonantLimit(g.placeOnsets, nextRand, allowNow);
    const phonetic = cleanEuphony(joinParts(onset, pick(g.placeEndings)));
    if (!hasHarshCluster(phonetic, false)) return `River ${phonetic}`;
  }

  const onset = pickWithConsonantLimit(g.placeOnsets, nextRand, false);
  return `River ${cleanEuphony(joinParts(onset, pick(g.placeEndings)))}`;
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
    return nextRand() < 0.5 ? `Jabal Al-${stem}` : `Jabal ${stem}`;
  }
  if (family === 'iberan') {
    if (nextRand() < 0.6) {
      const root = pick(['Roja', 'Blanca', 'Negra', 'Alta', 'Nevada', 'Fierro', 'Morena', 'Dorada']);
      return `Sierra ${root}`;
    }
    for (let i = 0; i < 16; i++) {
      const onset = pickWithConsonantLimit(g.placeOnsets, nextRand, i < 10 ? allowCC : false);
      const stem = cleanEuphony(joinParts(onset, pick(g.placeEndings)));
      if (!hasHarshCluster(stem, false)) return `Cordillera de ${stem}`;
    }
  }
  if (family === 'maritime') {
    for (let i = 0; i < 16; i++) {
      const onset = pickWithConsonantLimit(g.placeOnsets, nextRand, i < 10 ? allowCC : false);
      const stem = cleanEuphony(joinParts(onset, 'i'));
      if (!hasHarshCluster(stem, false)) return `Monti ${stem}`;
    }
  }

  const rangeSufPool = MOUNTAIN_RANGE_SUFFIXES[family] || MOUNTAIN_RANGE_SUFFIXES.valorian;
  for (let attempt = 0; attempt < 24; attempt++) {
    const allowNow = attempt < 16 ? allowCC : false;
    if (nextRand() < 0.55) {
      const root = pickWithConsonantLimit(g.compoundRoots, nextRand, allowNow);
      const suf = pick(rangeSufPool);
      const base = cleanEuphony(joinParts(root, suf, true));
      if (!hasHarshCluster(base, true)) {
        if (family === 'steppic' && suf === 'tagh') return `${base} Range`;
        if (family === 'ostlandic' && suf === 'gora') return `${base} Heights`;
        return nextRand() < 0.5 ? `The ${base}s` : `${base} Range`;
      }
      continue;
    }
    const onset = pickWithConsonantLimit(g.placeOnsets, nextRand, allowNow);
    const stem = cleanEuphony(joinParts(onset, pick(g.placeEndings)));
    if (!hasHarshCluster(stem, false)) {
      if (family === 'steppic') return `${stem} Tagh`;
      if (family === 'ostlandic') return `${stem} Gory`;
      if (family === 'byzantion') return `Mount ${stem}`;
      const plural = pick(['Peaks', 'Crags', 'Heights', 'Mountains']);
      return `${stem} ${plural}`;
    }
  }

  const onset = pickWithConsonantLimit(g.placeOnsets, nextRand, false);
  return `${cleanEuphony(joinParts(onset, pick(g.placeEndings)))} Mountains`;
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
    for (let i = 0; i < 16; i++) {
      const onset = pickWithConsonantLimit(g.placeOnsets, nextRand, i < 10 ? allowCC : false);
      const stem = cleanEuphony(joinParts(onset, pick(g.placeEndings)));
      if (!hasHarshCluster(stem, false)) return `Bosque de ${stem}`;
    }
  }
  if (family === 'maritime') {
    return `Selva ${pick(['Oscura', 'Verde', 'Antica', 'Sacra', 'Alta'])}`;
  }
  if (family === 'qadiri') {
    const stem = pickWithConsonantLimit(g.houseParticleStems || g.compoundRoots, nextRand, allowCC);
    return `Bustan Al-${stem}`;
  }

  for (let attempt = 0; attempt < 20; attempt++) {
    const allowNow = attempt < 14 ? allowCC : false;
    if (nextRand() < 0.65) {
      const root = pickWithConsonantLimit(g.compoundRoots, nextRand, allowNow);
      const suf = pick(g.forestSuffixes);
      const cand = cleanEuphony(joinParts(root, suf, true));
      if (!hasHarshCluster(cand, true)) return cand;
      continue;
    }
    break;
  }

  const adj = pick(['Whispering', 'Ancient', 'Deep', 'Silver', 'Misty', 'Elder', 'Wild', 'Sable']);
  const noun = pick(['Weald', 'Wood', 'Thicket', 'Forest', 'Timberland']);
  return `The ${adj} ${noun}`;
}

export type WaterBodyNameKind = 'ocean' | 'sea' | 'bay' | 'strait' | 'lake' | 'river';

function synthesizeWaterStem(
  g: (typeof GRAMMARS)[CulturalLinguisticFamily],
  nextRand: () => number,
  allowCC: boolean,
  preferRealmEnding = false
): string {
  const pick = <T>(arr: T[]) => arr[Math.floor(nextRand() * arr.length)];
  for (let i = 0; i < 24; i++) {
    const allowNow = i < 16 ? allowCC : false;
    const onset = pickWithConsonantLimit(g.placeOnsets, nextRand, allowNow);
    const endings = preferRealmEnding && nextRand() < 0.65 ? g.realmEndings : g.placeEndings;
    const stem = cleanEuphony(joinParts(onset, pick(endings)));
    if (stem.length >= 4 && !hasHarshCluster(stem, false)) {
      return stem;
    }
  }
  const fallbackOnset = pickWithConsonantLimit(g.placeOnsets, nextRand, false);
  return cleanEuphony(joinParts(fallbackOnset, pick(g.placeEndings)));
}

const OCEAN_ADJECTIVES = [
  'Sapphire', 'Cobalt', 'Tempest', 'Sundered', 'Rimebound', 'Celadon',
  'Ochre', 'Gilded', 'Abyssal', 'Maelstrom', 'Stormborn', 'Sable',
  'Halcyon', 'Verdant', 'Vesper', 'Solstice', 'Westering', 'Dawning',
  'Cinder', 'Pearl', 'Iron', 'Amber', 'Mistral', 'Boundless',
];

const SEA_ADJECTIVES = [
  'Sapphire', 'Storm', 'Azure', 'Shattered', 'Gilded', 'Rime',
  'Amber', 'Iron', 'Whispering', 'Crescent', 'Glass', 'Salt',
  'Saffron', 'Coral', 'Sunken', 'Misty', 'Silver', 'Sunlit',
  'Shoal', 'Ashen', 'Emerald', 'Windward',
];

const BAY_ADJECTIVES = [
  'Crescent', 'Sheltered', 'Amber', 'Pearl', 'Foggy', 'Gilded',
  'Heron', 'Sable', 'Coral', 'Driftwood', 'Calm', 'Rime',
  'Redcliff', 'Oyster', 'Smuggler', 'Lantern', 'Chalk', 'Saffron',
];

const LAKE_ADJECTIVES = [
  'Mirror', 'Silver', 'Reed', 'Still', 'Bitter', 'Sunken',
  'Misty', 'Swan', 'Frost', 'Emerald', 'Sable', 'Glassy',
  'Willow', 'Cinder', 'Rime', 'Salt', 'Clear', 'High',
];

export function generateOceanName(
  cultureName?: string,
  seed?: string | number,
  maxTwoConsonantChance = DEFAULT_MAX_TWO_CONSONANT_RATIO
): string {
  const family = resolveLinguisticFamily(cultureName);
  const g = GRAMMARS[family];
  const rng = new PRNG(String(seed ?? `${family}_ocean`));
  const nextRand = () => rng.next();
  const pick = <T>(arr: T[]) => arr[Math.floor(nextRand() * arr.length)];
  const allowCC = nextRand() < maxTwoConsonantChance;
  const stem = synthesizeWaterStem(g, nextRand, allowCC, true);

  const roll = nextRand();
  if (family === 'qadiri') {
    const qStem = pickWithConsonantLimit(g.houseParticleStems || [stem], nextRand, allowCC);
    return roll < 0.52 ? `Bahr Al-${qStem}` : `The ${pick(OCEAN_ADJECTIVES)} Ocean`;
  }
  if (family === 'maritime') {
    return roll < 0.55 ? `Mare ${stem}` : `Oceano ${stem}`;
  }
  if (family === 'iberan') {
    return roll < 0.55 ? `Mar Océano de ${stem}` : `Océano de ${stem}`;
  }
  if (family === 'byzantion') {
    return roll < 0.55 ? `${stem} Pelagos` : `The ${stem} Ocean`;
  }
  if (family === 'skaldic') {
    return roll < 0.45 ? `${stem}hav` : roll < 0.78 ? `The ${pick(OCEAN_ADJECTIVES)} Ocean` : `${stem} Ocean`;
  }
  if (family === 'ostlandic') {
    return roll < 0.45 ? `Velikoye ${stem} More` : `${stem} Ocean`;
  }

  if (roll < 0.45) {
    return `The ${pick(OCEAN_ADJECTIVES)} ${pick(['Ocean', 'Ocean', 'Deep', 'Expanse'])}`;
  }
  if (roll < 0.80) {
    return `${stem} ${pick(['Ocean', 'Ocean', 'Reach'])}`;
  }
  return `Ocean of ${stem}`;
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
    ? pick(['Bay', 'Gulf', 'Sound', 'Bight', 'Firth', 'Cove', 'Inlet'])
    : pick(['Sea', 'Sea', 'Sea', 'Reach', 'Waters']);

  if (family === 'qadiri') {
    const stem = pickWithConsonantLimit(
      g.houseParticleStems || ['Zahir', 'Qadir', 'Mansur'],
      nextRand,
      allowCC
    );
    const pStem = nextRand() < 0.55 ? stem : synthesizeWaterStem(g, nextRand, allowCC, false);
    return `${isBay ? pick(['Khalij', 'Marsa']) : 'Bahr'} Al-${pStem}`;
  }
  if (family === 'maritime') {
    const stem = synthesizeWaterStem(g, nextRand, allowCC, false);
    return `${isBay ? pick(['Golfo di', 'Baia di']) : 'Mare'} ${stem}`;
  }
  if (family === 'iberan') {
    const stem = synthesizeWaterStem(g, nextRand, allowCC, false);
    return `${isBay ? pick(['Golfo', 'Bahía']) : 'Mar'} de ${stem}`;
  }
  if (family === 'byzantion') {
    const stem = synthesizeWaterStem(g, nextRand, allowCC, true);
    return isBay
      ? (nextRand() < 0.55 ? `Gulf of ${stem}` : `${stem} Kolpos`)
      : (nextRand() < 0.55 ? `${stem} Sea` : `${stem} Pelagos`);
  }
  if (family === 'skaldic') {
    const stem = synthesizeWaterStem(g, nextRand, allowCC, false);
    if (isBay) {
      return nextRand() < 0.55 ? `${stem} Fjord` : `${stem} ${pick(['Sound', 'Bay', 'Vik'])}`;
    }
    return nextRand() < 0.5 ? `${stem} Sea` : `The ${pick(SEA_ADJECTIVES)} Sea`;
  }
  if (family === 'sylvathi') {
    const stem = synthesizeWaterStem(g, nextRand, allowCC, false);
    return isBay
      ? (nextRand() < 0.5 ? `Firth of ${stem}` : `${stem} ${pick(['Bay', 'Sound', 'Inlet'])}`)
      : `${stem} Sea`;
  }
  if (family === 'ostlandic') {
    const stem = synthesizeWaterStem(g, nextRand, allowCC, false);
    return isBay
      ? (nextRand() < 0.5 ? `${stem} Zaliv` : `Bay of ${stem}`)
      : (nextRand() < 0.5 ? `${stem} More` : `${stem} Sea`);
  }
  if (family === 'steppic') {
    const stem = synthesizeWaterStem(g, nextRand, allowCC, false);
    return isBay ? `${stem} Bay` : (nextRand() < 0.55 ? `${stem} Tengiz` : `${stem} Sea`);
  }

  if (nextRand() < 0.38) {
    const adj = pick(isBay ? BAY_ADJECTIVES : SEA_ADJECTIVES);
    return isBay ? `${adj} ${waterTitle}` : `The ${adj} ${waterTitle}`;
  }

  const stem = synthesizeWaterStem(g, nextRand, allowCC, !isBay);
  if (isBay) {
    return nextRand() < 0.55 ? `${waterTitle} of ${stem}` : `${stem} ${waterTitle}`;
  }
  return nextRand() < 0.65 ? `${stem} ${waterTitle}` : `Sea of ${stem}`;
}

export function generateStraitName(
  cultureName?: string,
  seed?: string | number,
  maxTwoConsonantChance = DEFAULT_MAX_TWO_CONSONANT_RATIO
): string {
  const family = resolveLinguisticFamily(cultureName);
  const g = GRAMMARS[family];
  const rng = new PRNG(String(seed ?? `${family}_strait`));
  const nextRand = () => rng.next();
  const pick = <T>(arr: T[]) => arr[Math.floor(nextRand() * arr.length)];
  const allowCC = nextRand() < maxTwoConsonantChance;
  const stem = synthesizeWaterStem(g, nextRand, allowCC, false);

  if (family === 'qadiri') {
    const qStem = nextRand() < 0.55
      ? pickWithConsonantLimit(g.houseParticleStems || [stem], nextRand, allowCC)
      : stem;
    return `Bab Al-${qStem}`;
  }
  if (family === 'maritime') {
    return nextRand() < 0.55 ? `Stretto di ${stem}` : `Bocca di ${stem}`;
  }
  if (family === 'iberan') {
    return `Estrecho de ${stem}`;
  }
  if (family === 'skaldic') {
    return nextRand() < 0.55 ? `${stem} Sund` : `${stem} Narrows`;
  }
  if (family === 'byzantion') {
    return nextRand() < 0.5 ? `Strait of ${stem}` : `${stem} Bosporos`;
  }
  if (family === 'ostlandic') {
    return nextRand() < 0.5 ? `${stem} Proliv` : `Strait of ${stem}`;
  }
  if (family === 'kharaz') {
    return `${stem} ${pick(['Gate', 'Narrows', 'Channel', 'Strait'])}`;
  }

  const roll = nextRand();
  if (roll < 0.45) return `Strait of ${stem}`;
  if (roll < 0.78) return `${stem} ${pick(['Narrows', 'Channel', 'Sound', 'Straits'])}`;
  return `The ${pick(['Iron', 'Narrow', 'Tide', 'Shattered', 'Fog', 'Riptide', 'Twin'])} ${pick(['Straits', 'Narrows', 'Channel'])}`;
}

export function generateLakeName(
  cultureName?: string,
  seed?: string | number,
  maxTwoConsonantChance = DEFAULT_MAX_TWO_CONSONANT_RATIO
): string {
  const family = resolveLinguisticFamily(cultureName);
  const g = GRAMMARS[family];
  const rng = new PRNG(String(seed ?? `${family}_lake`));
  const nextRand = () => rng.next();
  const pick = <T>(arr: T[]) => arr[Math.floor(nextRand() * arr.length)];
  const allowCC = nextRand() < maxTwoConsonantChance;
  const stem = synthesizeWaterStem(g, nextRand, allowCC, false);

  if (family === 'qadiri') {
    const qStem = nextRand() < 0.5
      ? pickWithConsonantLimit(g.houseParticleStems || [stem], nextRand, allowCC)
      : stem;
    return `${pick(['Buhayrat', 'Birkat'])} Al-${qStem}`;
  }
  if (family === 'maritime') {
    return nextRand() < 0.6 ? `Lago di ${stem}` : `Lago ${stem}`;
  }
  if (family === 'iberan') {
    return nextRand() < 0.6 ? `Lago de ${stem}` : `Laguna de ${stem}`;
  }
  if (family === 'sylvathi') {
    return nextRand() < 0.58 ? `Loch ${stem}` : `Llyn ${stem}`;
  }
  if (family === 'skaldic') {
    return nextRand() < 0.55 ? `${stem} Vatn` : `Lake ${stem}`;
  }
  if (family === 'ostlandic') {
    return nextRand() < 0.55 ? `Ozero ${stem}` : `Lake ${stem}`;
  }
  if (family === 'byzantion') {
    return nextRand() < 0.55 ? `Lake ${stem}` : `Limne ${stem}`;
  }
  if (family === 'steppic') {
    return nextRand() < 0.6 ? `${stem} ${pick(['Nor', 'Kul'])}` : `Lake ${stem}`;
  }
  if (family === 'kharaz') {
    return nextRand() < 0.55 ? `${stem} Tarn` : `Lake ${stem}`;
  }

  const roll = nextRand();
  if (roll < 0.45) return `Lake ${stem}`;
  if (roll < 0.72) {
    const root = pickWithConsonantLimit(g.compoundRoots, nextRand, allowCC);
    const suf = pick(['mere', 'tarn', 'water', 'loch']);
    const compound = cleanEuphony(joinParts(root, suf, true));
    if (!hasHarshCluster(compound, true)) return compound;
  }
  return `${pick(LAKE_ADJECTIVES)} ${pick(['Lake', 'Mere', 'Tarn'])}`;
}

export function generateWaterBodyName(
  kind: WaterBodyNameKind,
  cultureName?: string,
  seed?: string | number,
  maxTwoConsonantChance = DEFAULT_MAX_TWO_CONSONANT_RATIO
): string {
  switch (kind) {
    case 'ocean':
      return generateOceanName(cultureName, seed, maxTwoConsonantChance);
    case 'sea':
      return generateSeaOrBayName(cultureName, false, seed, maxTwoConsonantChance);
    case 'bay':
      return generateSeaOrBayName(cultureName, true, seed, maxTwoConsonantChance);
    case 'strait':
      return generateStraitName(cultureName, seed, maxTwoConsonantChance);
    case 'lake':
      return generateLakeName(cultureName, seed, maxTwoConsonantChance);
    case 'river':
    default:
      return generateRiverName(cultureName, seed, maxTwoConsonantChance);
  }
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

  let stem = '';
  for (let i = 0; i < 24; i++) {
    const onset = pickWithConsonantLimit(g.placeOnsets, nextRand, i < 16 ? allowCC : false);
    const cand = cleanEuphony(joinParts(onset, pick(g.placeEndings)));
    if (cand.length >= 4 && !hasHarshCluster(cand, false)) {
      stem = cand;
      break;
    }
  }
  if (!stem) {
    stem = cleanEuphony(joinParts(pickWithConsonantLimit(g.placeOnsets, nextRand, false), pick(g.placeEndings)));
  }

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
  alpine: ['Snowy', 'Ringing', 'Gabled', 'High', 'Copper', 'Pine', 'Alpine'],
  estuary: ['Tarred', 'Sluice', 'Brackish', 'Clockwork', 'Brick', 'Golden', 'Tilted'],
  sunsteppe: ['Pomegranate', 'Caravan', 'Amber', 'Silk', 'Lapis', 'Saffron', 'Starlit'],
  insular: ['Barnacle', 'Driftwood', 'Coral', 'Pelagic', 'Windward', 'Pearl', 'Lantern'],
  fenland: ['Misty', 'Bog', 'Sedge', 'Lantern', 'Willow', 'Smoked', 'Dry'],
  taiga: ['Birch', 'Smoky', 'Frosted', 'Amber', 'Pine', 'Resin', 'Hearth'],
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
  alpine: ['Chamois', 'Cowbell', 'Edelweiss', 'Halberd', 'Glacier', 'Horn', 'Pinecone'],
  estuary: ['Kogge', 'Herring', 'Windmill', 'Sluice', 'Tulip', 'Rudder', 'Dyke'],
  sunsteppe: ['Simurgh', 'Pomegranate', 'Tea-Kettle', 'Dromedary', 'Bazaar', 'Lute'],
  insular: ['Conch', 'Albatross', 'Outrigger', 'Coral', 'Astrolabe', 'Tern', 'Trident'],
  fenland: ['Bittern', 'Heron', 'Punt', 'Wicker-Trap', 'Eel', 'Reed-Pipe', 'Sedge'],
  taiga: ['Elk', 'Spruce', 'Sauna', 'Lynx', 'Kantele', 'Capercaillie', 'Sled'],
};

export function generateTavernName(cultureName?: string, seed?: string | number): string {
  const family = resolveLinguisticFamily(cultureName);
  const rng = new PRNG(String(seed ?? `${family}_tavern`));
  const pick = <T>(arr: T[]) => arr[Math.floor(rng.next() * arr.length)];
  const adj = pick(TAVERN_ADJECTIVES[family] || TAVERN_ADJECTIVES.valorian);
  const noun = pick(TAVERN_NOUNS[family] || TAVERN_NOUNS.valorian);

  if (family === 'qadiri' && rng.next() < 0.45) {
    return `Caravanserai of the ${adj} ${noun}`;
  }
  if (family === 'maritime' && rng.next() < 0.45) {
    return pick([
      'Locanda dell’Ancora',
      'Locanda del Delfino',
      'Locanda del Corallo',
      'Locanda della Sirena',
      'Osteria della Vela',
      'Locanda del Gabbiano',
    ]);
  }
  if (family === 'iberan' && rng.next() < 0.45) {
    return pick([
      'Posada del Toro',
      'Posada del Olivo',
      'Posada de la Torre',
      'Mesón del Laúd',
      'Posada de la Espuela',
      'Venta del Sol',
    ]);
  }
  if (family === 'skaldic' && rng.next() < 0.4) {
    return `The ${adj} ${noun} Meadhall`;
  }
  if (family === 'ostlandic' && rng.next() < 0.4) {
    return `${adj} ${noun} Korczma`;
  }
  if (family === 'steppic' && rng.next() < 0.35) {
    return `${adj} ${noun} Yurt-Hearth`;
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
    merchant:
      family === 'maritime'
        ? ['Scuola', 'Fondaco', 'Consortium', 'Guild', 'Syndicate']
        : family === 'qadiri'
        ? ['Caravan-Guild', 'Wakala', 'Syndicate', 'Consortium']
        : ['League', 'Syndicate', 'Consortium', 'Guild', 'Charter'],
    mercenary:
      family === 'steppic'
        ? ['Tumen', 'Free Riders', 'Banner', 'Brotherhood']
        : family === 'skaldic'
        ? ['Shield-Band', 'Varangian Guard', 'Free Company', 'Brotherhood']
        : ['Free Company', 'Legion', 'Band', 'Brotherhood', 'Spears'],
    knightly:
      family === 'qadiri'
        ? ['Order', 'Furusiyya', 'Wardens', 'Vanguard']
        : family === 'byzantion'
        ? ['Tagma', 'Order', 'Wardens', 'Scholae']
        : ['Order', 'Knights', 'Wardens', 'Templars', 'Vanguard'],
    scholar:
      family === 'qadiri'
        ? ['House of Wisdom', 'Madrasa', 'Conclave', 'Circle']
        : family === 'byzantion'
        ? ['Magnaura', 'Collegium', 'Academy', 'Archive']
        : ['Collegium', 'Conclave', 'Academy', 'Archive', 'Circle'],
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
    if (!hasHarshCluster(place, false)) {
      return `${groupWord} of ${place}`;
    }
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
    const nounByFamily: Partial<Record<CulturalLinguisticFamily, string[]>> = {
      skaldic: ['Longship', 'Sea-Serpent', 'Wave-Steed', 'Kraken', 'Valkyrie', 'Drakkar'],
      qadiri: ['Dhow', 'Xebec', 'Falcon', 'Scimitar', 'Sunburst', 'Corsair'],
      byzantion: ['Dromon', 'Chelandion', 'Porphyry', 'Basilisk', 'Trident', 'Eagle'],
      maritime: ['Galley', 'Galleass', 'Bucentaur', 'Lion', 'Trident', 'Dogana'],
      iberan: ['Galleon', 'Carrack', 'Soberano', 'Conquistador', 'Trident', 'Furia'],
    };
    const adj = pick(['Iron', 'Relentless', 'Sovereign', 'Fierce', 'Storm', 'Crimson', 'Undaunted']);
    const noun = pick(
      nounByFamily[family] || ['Trident', 'Vengeance', 'Vanguard', 'Valkyrie', 'Bastion', 'Wyrm', 'Sword']
    );
    if (nextRand() < 0.45) {
      return `The ${adj} ${noun}`;
    }
    const onset = pickWithConsonantLimit(
      g.placeOnsets,
      nextRand,
      nextRand() < DEFAULT_MAX_TWO_CONSONANT_RATIO
    );
    const realm = cleanEuphony(joinParts(onset, pick(g.realmEndings)));
    if (!hasHarshCluster(realm, false)) {
      return `${noun} of ${realm}`;
    }
    return `The ${adj} ${noun}`;
  }
  if (role === 'merchant') {
    const adj = pick(['Golden', 'Fortunate', 'Swift', 'Fair', 'Serene', 'Prosperous']);
    const noun =
      family === 'qadiri'
        ? pick(['Dhow', 'Saffron', 'Caravan', 'Pearl', 'Sambuk'])
        : family === 'skaldic'
        ? pick(['Knarr', 'Amber', 'Herring', 'Trade-Keel', 'Firth-Runner'])
        : family === 'maritime'
        ? pick(['Argosy', 'Carrack', 'Galleass', 'Levante', 'Fortuna'])
        : pick(['Venture', 'Galleon', 'Meridian', 'Dolphin', 'Albatross', 'Caravel']);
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
    if (family === 'qadiri') {
      const stem = pickWithConsonantLimit(g.houseParticleStems || g.compoundRoots, nextRand, false);
      return nextRand() < 0.5 ? `Shamshir of ${stem}` : `Zulfiqar-${pick(['Edge', 'Flame', 'Crescent', 'Fang'])}`;
    }
    if (family === 'skaldic') {
      return `${pick(['Shield', 'Helm', 'Leg', 'Mail', 'Oath', 'Wyrm'])}${pick(['biter', 'cleaver', 'splitter', 'bane'])}`;
    }
    if (family === 'iberan') {
      return nextRand() < 0.5 ? `Espada de ${pick(['Sol', 'Castilla', 'Fuego', 'Plata'])}` : `Tizona-${pick(['song', 'edge', 'light'])}`;
    }
    const first = pick(['Dawn', 'Frost', 'Oath', 'Shadow', 'Iron', 'Star', 'Blood', 'Storm', 'Sun']);
    const second = pick(['fang', 'breaker', 'keeper', 'edge', 'thorn', 'cleaver', 'reaver', 'song']);
    return cleanEuphony(joinParts(first, second, true));
  }
  const nounByKind: Record<Exclude<typeof kind, 'blade'>, string[]> = {
    crown:
      family === 'byzantion'
        ? ['Stemmata', 'Diadem', 'Imperial Crown']
        : family === 'qadiri'
        ? ['Turban-Jewel', 'Signet', 'Diadem']
        : ['Diadem', 'Crown', 'Circlet', 'Coronet'],
    tome:
      family === 'qadiri'
        ? ['Kitab', 'Diwan', 'Chronicle', 'Almanac']
        : family === 'skaldic'
        ? ['Saga', 'Runestone-Codex', 'Edda', 'Annals']
        : ['Codex', 'Chronicle', 'Grimoire', 'Annals'],
    banner:
      family === 'byzantion'
        ? ['Labarum', 'Imperial Standard', 'Draconarius']
        : family === 'steppic'
        ? ['Tug-Banner', 'Horse-Tail Standard', 'Khan-Banner']
        : ['Standard', 'Banner', 'Gonfalon', 'Ensign'],
  };
  const onset = pickWithConsonantLimit(
    g.placeOnsets,
    nextRand,
    nextRand() < DEFAULT_MAX_TWO_CONSONANT_RATIO
  );
  const placeOrRoot = cleanEuphony(joinParts(onset, pick(g.realmEndings)));
  const adj = pick(['Ashen', 'Gilded', 'Iron', 'Sacred', 'Lost', 'Imperial', 'Sovereign']);
  return nextRand() < 0.5 && !hasHarshCluster(placeOrRoot, false)
    ? `${pick(nounByKind[kind])} of ${placeOrRoot}`
    : `The ${adj} ${pick(nounByKind[kind])}`;
}

const CULTURAL_EPITHETS: Partial<Record<CulturalLinguisticFamily, Partial<Record<'martial' | 'wise' | 'cunning' | 'pious' | 'tragic', string[]>>>> = {
  valorian: {
    martial: ['Lionheart', 'the Black-Plumed', 'Iron-Lance', 'the March-Warden', 'Shield-Breaker'],
    wise: ['the Charter-Maker', 'the Fair-Spoken', 'the Justiciar', 'the Chronicler'],
    cunning: ['the Rook', 'Velvet-Dagger', 'of the Hundred Ears', 'the Quiet-Tongued'],
    pious: ['the Confessor', 'the Candle-Bearer', 'the Pilgrim-King'],
    tragic: ['the Lackland', 'the Winter-Crowned', 'the Forsaken'],
  },
  skaldic: {
    martial: ['Bloodaxe', 'Forkbeard', 'Bluetooth', 'Oar-Breaker', 'Skull-Splitter', 'Wolfskin', 'Raven-Feeder'],
    wise: ['Law-Speaker', 'the Far-Sailed', 'Runewise', 'the Peace-Binder', 'Thing-Holder'],
    cunning: ['the Grey-Cloak', 'Frost-Fox', 'Riddle-Maker'],
    pious: ['the Hearth-Keeper', 'Ash-Sworn', 'Skald-Blessed'],
    tragic: ['the Ice-Bound', 'Oarless', 'the Drift-Exile'],
  },
  qadiri: {
    martial: ['Al-Mansur', 'the Falcon', 'Desert-Lion', 'Sword of the Oasis', 'Lance of the Dunes'],
    wise: ['Al-Rashid', 'Star-Reader', 'the Munificent', 'the Astrolabe-Sage', 'Al-Adil'],
    cunning: ['the Mirage', 'Silk-Scorpion', 'the Veiled-Vizier'],
    pious: ['the Crescent-Keeper', 'of the Sacred Lamp', 'the Devout'],
    tragic: ['the Sun-Scorched', 'the Dry-Well', 'the Wandering Emir'],
  },
  byzantion: {
    martial: ['the Strategos', 'the Akrites', 'the Hammer of the Theme', 'the Unconquered', 'the Poliorcetes'],
    wise: ['Porphyrogenitus', 'the Nomothete', 'the Chronicler', 'the Philosopher', 'the Rhetor'],
    cunning: ['of the Purple Ink', 'the Logothete', 'the Silentiarius'],
    pious: ['the Iconodule', 'the Stylite-Patron', 'the Confessor', 'the Vesper-Kept'],
    tragic: ['the Uncrowned', 'the Blinded', 'the Last Purple'],
  },
  steppic: {
    martial: ['the Great Khan', 'Wolf-Bane', 'Sky-Arrow', 'Thunder-Hoof', 'the Iron-Stirrup'],
    wise: ['the Yassa-Keeper', 'Horizon-Watcher', 'the Horse-Sage'],
    cunning: ['the Steppe-Fox', 'Swift-Eye', 'Shadow-Rider', 'the Wind-Listener'],
    pious: ['Sky-Chosen', 'the Eternal-Blue'],
    tragic: ['the Unhorsed', 'the Ash-Tumen', 'the Broken-Bow'],
  },
  kharaz: {
    martial: ['Stonehammer', 'Ironbeard', 'Anvil-Fist', 'Wyrm-Slayer', 'Crag-Breaker'],
    wise: ['Deepdelver', 'Runesmith', 'the Master-Mason', 'the Keystone'],
    cunning: ['the Vein-Finder', 'Silver-Scale', 'the Deep-Watcher'],
    pious: ['Hearth-Anointed', 'Oath-Carver'],
    tragic: ['the Delve-Lost', 'Cinder-Beard', 'the Unforged'],
  },
  sylvathi: {
    martial: ['Oak-Shield', 'Bough-Strider', 'Silver-Bow', 'Thorn-Warden'],
    wise: ['Star-Singer', 'Greenmantle', 'Lore-Keeper', 'Root-Speaker'],
    cunning: ['the Mist-Walker', 'Owl-Eyed', 'Briar-Tongue'],
    pious: ['the Grove-Sworn', 'Dawn-Touched'],
    tragic: ['the Autumn-Born', 'Wither-Bough', 'the Leaf-Fallen'],
  },
  ostlandic: {
    martial: ['the Terrible', 'Bear-Slayer', 'the Iron Boyar', 'Winter-Wolf', 'Grad-Breaker'],
    wise: ['the Fair Sun', 'the Wise', 'the Grad-Builder', 'the Grand-Arbitrator'],
    cunning: ['the Sable-Cloak', 'Snow-Fox', 'the Night-Boyar'],
    pious: ['the Bell-Founder', 'the Icon-Bearer'],
    tragic: ['the Frost-Taken', 'the Steppe-Ransomed', 'the Snow-Exile'],
  },
  iberan: {
    martial: ['el Campeador', 'the Reconqueror', 'Iron-Lance', 'the Border-Hawk'],
    wise: ['the Navigator', 'el Sabio', 'the Fuero-Maker', 'the Chart-Maker'],
    cunning: ['the Alcazar-Shadow', 'the Velvet-Blade'],
    pious: ['the Crusade-Vowed', 'of the Silver Cross', 'the Pilgrim'],
    tragic: ['the Disinherited', 'the Unmourned', 'of the Fallen Keep'],
  },
  maritime: {
    martial: ['Sea-Lord', 'the Corsair-Bane', 'Lion of the Lagoon', 'the Ram-Breaker'],
    wise: ['the Serene', 'the Merchant-Prince', 'the Doge-Builder', 'the Ledger-Wise'],
    cunning: ['the Gondola-Shadow', 'the Cipher-Broker', 'the Coin-Weigher'],
    pious: ['the Cathedral-Patron', 'of the Salt-Vow'],
    tragic: ['the Shipwrecked', 'the Empty-Hold', 'the Tide-Lost'],
  },
  alpine: {
    martial: ['Pass-Holder', 'the Halberdier', 'Avalanche-Born', 'the Canton-Shield'],
    wise: ['the Pact-Binder', 'Peak-Judge', 'the Toll-Keeper', 'Snow-Wise'],
    cunning: ['the Ridge-Fox', 'Mist-Climber', 'the Hidden-Gorge'],
    pious: ['of the High Hermitage', 'Stone-Crossed'],
    tragic: ['the Snow-Buried', 'of the Broken Pass', 'the Frost-Shattered'],
  },
  estuary: {
    martial: ['Fleet-Admiral', 'the Dyke-Breaker', 'Iron-Kogge', 'the Sluice-Warden'],
    wise: ['the Stadtholder', 'Bourse-Founder', 'the Canal-Builder', 'Water-Master'],
    cunning: ['Smuggler’s-Bane', 'the Fog-Pilot', 'Cipher-Ledger'],
    pious: ['the Flood-Spared', 'of the Brick Spire'],
    tragic: ['the Drowned-Polder', 'the Bankrupt', 'Storm-Broke'],
  },
  sunsteppe: {
    martial: ['the Simurgh-Banner', 'of the Iron Satrapy', 'Silk-Breaker', 'the Lance-Wind'],
    wise: ['the Star-Astronomer', 'Caravan-Patron', 'the Qanat-Maker'],
    cunning: ['the Jade-Scorpion', 'Bazaar-Fox', 'of the Sealed Satchel'],
    pious: ['of the Sacred Fire', 'the Dawn-Vowed'],
    tragic: ['the Salt-Exile', 'the Sand-Swallowed', 'of the Ruined Caravanserai'],
  },
  insular: {
    martial: ['Tide-Reaver', 'the Reef-Breaker', 'Tempest-Helm', 'Fleet-King'],
    wise: ['the Star-Pilot', 'Pearl-Giver', 'the Archipelago-Binder'],
    cunning: ['the Shoal-Runner', 'Fog-Corsair', 'of the Hidden Cove'],
    pious: ['the Wave-Blessed', 'Beacon-Keeper'],
    tragic: ['the Marooned', 'Reef-Wrecked', 'the Sunless-Sail'],
  },
  fenland: {
    martial: ['the Mire-Stalker', 'Pike-Warden', 'Causeway-Hold', 'the Fen-Reaver'],
    wise: ['the Sluice-Reeve', 'Herb-Lore', 'the Reed-Arbiter'],
    cunning: ['Will-o’-the-Wisp', 'the Fog-Guide', 'Marsh-Adder'],
    pious: ['the Abbey-Hermit', 'of the Peat-Cross'],
    tragic: ['the Bog-Taken', 'Flood-Stricken', 'Mire-Lost'],
  },
  taiga: {
    martial: ['Bear-Coat', 'Ski-Hunter', 'the Frost-Axe', 'Pine-Shield'],
    wise: ['the Runo-Master', 'Taiga-Elder', 'the Birch-Scribe'],
    cunning: ['Lynx-Eye', 'Snow-Shadow', 'the Silent-Trap'],
    pious: ['of the Sacred Grove', 'Dawn-Hearth'],
    tragic: ['the Winter-Starved', 'Ice-Broken', 'the Hearthless'],
  },
};

export function generateEpithet(
  cultureName?: string,
  archetype: 'martial' | 'wise' | 'cunning' | 'pious' | 'tragic' = 'martial',
  seed?: string | number,
  excludeEpithets?: Set<string>
): string {
  const family = resolveLinguisticFamily(cultureName);
  const rng = new PRNG(String(seed ?? `${family}_epithet_${archetype}`));
  const pickFresh = (arr: string[]): string | undefined => {
    const filtered = excludeEpithets
      ? arr.filter((ep) => !excludeEpithets.has(ep.toLowerCase()))
      : arr;
    if (filtered.length === 0) return undefined;
    return filtered[Math.floor(rng.next() * filtered.length)];
  };

  const culturalPool = CULTURAL_EPITHETS[family]?.[archetype];
  if (culturalPool && culturalPool.length > 0 && rng.next() < 0.58) {
    const pickedCultural = pickFresh(culturalPool);
    if (pickedCultural) return pickedCultural;
  }

  const pools: Record<typeof archetype, string[]> = {
    martial: [
      'the Bold', 'Ironside', 'the Conqueror', 'Stormborn', 'the Unbroken',
      'Lionheart', 'the Hammer', 'the Steadfast', 'Red-Spear', 'Bastion-Bane',
      'the Undaunted', 'the Vanguard', 'Steel-Brow', 'the Fierce',
    ],
    wise: [
      'the Wise', 'the Lawgiver', 'the Builder', 'the Just', 'the Far-Sighted',
      'the Peacemaker', 'the Codifier', 'the Arbiter', 'the Polymath', 'the Prudent',
      'the Steward-King', 'the Archivist', 'the Conciliator',
    ],
    cunning: [
      'the Fox', 'the Whisperer', 'the Shadow', 'Silk-Tongue', 'the Watcher',
      'the Red-Handed', 'the Spider', 'the Rook', 'the Veiled', 'Night-Scribe',
      'the Calculating', 'the Double-Edged',
    ],
    pious: [
      'the Pious', 'the Confessor', 'the Blessed', 'the Pilgrim', 'the Anointed',
      'Dawn-Bringer', 'the Devout', 'the Penitent', 'the Sanctified', 'Candle-Bearer',
      'the Almsgiver', 'the Hermit-Friend',
    ],
    tragic: [
      'the Exiled', 'the Ill-Starred', 'the Hollow', 'the Last', 'the Sorrowful',
      'the Oath-Broken', 'the Unready', 'the Ash-Crowned', 'the Mourner',
      'the Twice-Betrayed', 'the Winter-Born', 'the Short-Reigned',
    ],
  };

  return pickFresh(pools[archetype]) || pools[archetype][Math.floor(rng.next() * pools[archetype].length)];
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
  valorian: ['King’s', 'Silver', 'Chandlers’', 'Bakers’', 'Crown', 'Old Timber', 'High', 'Copper', 'Weavers’', 'Bell', 'Alder', 'Saffron', 'Lantern', 'Pilgrim', 'Fletcher’s', 'Tanners’'],
  skaldic: ['Longship', 'Rune', 'Saltfish', 'Skald’s', 'Jarls’', 'Frostgate', 'Whalebone', 'Shield', 'Pine', 'Amber', 'Oar', 'Meadhall'],
  qadiri: ['Saffron', 'Perfumers’', 'Caravan', 'Brass', 'Crescent', 'Cistern', 'Silk', 'Myrrh', 'Copper', 'Lantern', 'Pomegranate', 'Pearl'],
  sylvathi: ['Moonwell', 'Rowan', 'Briar', 'Larkspur', 'Silverleaf', 'Harpsong', 'Mossgate', 'Elder', 'Greenbough', 'Fletcher’s'],
  kharaz: ['Anvil', 'Iron', 'Coal', 'Deepvault', 'Runegate', 'Copper', 'Quarry', 'Smelters’', 'Hammer', 'Granite'],
  byzantion: ['Imperial', 'Porphyry', 'Silver', 'Archon’s', 'Chalke', 'Cypress', 'Marble', 'Basilica', 'Pharos', 'Laurel'],
  steppic: ['Banner', 'Saddlers’', 'Falcon', 'Tumen', 'Horsefair', 'Bowmakers’', 'Caravan', 'Silver-Bit', 'Windgate'],
  ostlandic: ['Boyar', 'Birch', 'Amber', 'Kowal’s', 'Kreml', 'Falcon', 'Mead', 'Tanners’', 'Sable', 'Belltower'],
  iberan: ['Real', 'Herreros', 'Caballeros', 'Alba', 'Olivo', 'Plata', 'Puente', 'Cruz', 'Alcazar', 'Sol'],
  maritime: ['Mercanti', 'Vetrari', 'Fondaco', 'Corallo', 'Seta', 'Onda', 'Dogana', 'San Marco', 'Rialto', 'Vela'],
  alpine: ['Rathaus', 'Adler', 'Stein', 'Tannen', 'Pass', 'Schmied', 'Edel', 'Glocken', 'Brunnen'],
  estuary: ['Heren', 'Kade', 'Molen', 'Bourse', 'Vissers', 'Sluis', 'Laken', 'Waag', 'Nieuw'],
  sunsteppe: ['Caravan', 'Silk', 'Pomegranate', 'Lapis', 'Bazaar', 'Copper', 'Saffron', 'Gate'],
  insular: ['Harbor', 'Coral', 'Beacon', 'Tradewind', 'Sailmakers’', 'Pearlers’', 'Tide', 'Star'],
  fenland: ['Causeway', 'Sedge', 'Abbey', 'Eel-Weir', 'Turf', 'Heron', 'Mill', 'Reed'],
  taiga: ['Birch', 'Resin', 'Frost', 'Sled', 'Foundry', 'Lake', 'Pine', 'Sauna'],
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
  alpine: {
    artery: ['Talstrasse', 'Passweg', 'Hochweg'],
    street: ['Gasse', 'Markt', 'Zeile'],
    quayside: ['Lande', 'Quai', 'Ufer'],
    lane: ['Gasslein', 'Stiege', 'Winkel'],
    canal: ['Gewerbekanal', 'Bachbett', 'Wehr'],
  },
  estuary: {
    artery: ['Hoogstraat', 'Dijkweg', 'Steenweg'],
    street: ['Straat', 'Markt', 'Steeg'],
    quayside: ['Kade', 'Havenhoofd', 'Werf'],
    lane: ['Steegje', 'Poort', 'Gang'],
    canal: ['Gracht', 'Vaart', 'Sluis'],
  },
  sunsteppe: {
    artery: ['Shahrah', 'Caravan Road', 'Chahar-Su'],
    street: ['Bazar', 'Rasteh', 'Kucheh'],
    quayside: ['Bandar', 'Wharf', 'Embankment'],
    lane: ['Kucheh', 'Alley', 'Passage'],
    canal: ['Juy', 'Qanat Cut', 'Water-Race'],
  },
  insular: {
    artery: ['Harborway', 'King’s Pier', 'Strand Road'],
    street: ['Lane', 'Market Quay', 'Row'],
    quayside: ['Slipway', 'Jetty', 'Coral Wharf'],
    lane: ['Alley', 'Steps', 'Narrow'],
    canal: ['Tide-Cut', 'Lock', 'Channel'],
  },
  fenland: {
    artery: ['Causeway', 'High Bank', 'Drove'],
    street: ['Row', 'Gate', 'Fen-Way'],
    quayside: ['Hythe', 'Staith', 'Landing'],
    lane: ['Loke', 'Track', 'Alley'],
    canal: ['Lode', 'Drain', 'Leat'],
  },
  taiga: {
    artery: ['Valtatie', 'Harjutie', 'Great Track'],
    street: ['Katu', 'Row', 'Tori'],
    quayside: ['Satama', 'Laituri', 'Landing'],
    lane: ['Kuja', 'Polku', 'Lane'],
    canal: ['Kanava', 'Uitto', 'Mill-Cut'],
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
    prefix = family === 'maritime' ? 'Mercanti' : family === 'qadiri' ? 'Gold-Scales' : 'Mercers’';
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
  const pick = <T>(arr: T[]) => arr[Math.floor(rng.next() * arr.length)];

  if (family === 'maritime') {
    return idx === 0
      ? 'Ponte Maggiore'
      : `Ponte ${pick(['Vecchio', 'Nuovo', 'd’Oro', 'Alto', 'dei Mercanti', 'di Pietra', 'del Doge'])}`;
  }
  if (family === 'iberan') {
    return idx === 0
      ? 'Puente Mayor'
      : `Puente ${pick(['Viejo', 'Nuevo', 'Real', 'Alto', 'de Piedra', 'del Molino', 'de Hierro'])}`;
  }
  if (family === 'qadiri') {
    return idx === 0
      ? 'Al-Qantara Arch'
      : `${pick(['Saffron', 'Crescent', 'Old Stone', 'Caravan', 'Brass', 'Pearl'])} Qantara`;
  }
  if (family === 'skaldic') {
    return idx === 0
      ? 'Highfjell Span'
      : `${pick(['Salt-Timber', 'Longship', 'Runestone', 'Gale', 'Iron', 'King’s'])} Bridge`;
  }
  if (family === 'byzantion') {
    return idx === 0
      ? 'Great Aqueduct Span'
      : `${pick(['Imperial', 'Marble', 'Porphyry', 'Saint’s', 'Chalke'])} Bridge`;
  }
  if (family === 'ostlandic') {
    return idx === 0
      ? 'Great Timber Most'
      : `${pick(['Boyar', 'Birch', 'Amber', 'Kreml', 'Iron'])} Most`;
  }

  const adjectives = ['Old Stone', 'Higharch', 'Three-Span', 'Toll', 'Saint’s', 'Mill', 'Gilded', 'Iron', 'King’s', 'Redwater'];
  const adj = pick(adjectives);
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
  const dirIdx =
    normAng < Math.PI * 0.25 || normAng >= Math.PI * 1.75
      ? 0
      : normAng < Math.PI * 0.75
      ? 1
      : normAng < Math.PI * 1.25
      ? 2
      : 3;

  const cleanDest = (destLabel || '').replace(/^To\s+/i, '').trim();
  const hasDest = Boolean(cleanDest && cleanDest.length <= 16 && !cleanDest.includes('Road'));

  if (family === 'maritime') {
    const dirs = ['Levante', 'Mezzogiorno', 'Ponente', 'Tramontana'];
    return hasDest ? `Porta ${cleanDest}` : `Porta ${dirs[dirIdx]}`;
  }
  if (family === 'iberan') {
    const dirs = ['del Este', 'del Sur', 'del Oeste', 'del Norte'];
    return hasDest ? `Puerta de ${cleanDest}` : `Puerta ${dirs[dirIdx]}`;
  }
  if (family === 'qadiri') {
    const dirs = ['Al-Sharq', 'Al-Janub', 'Al-Gharb', 'Al-Shamal'];
    return hasDest ? `Bab ${cleanDest}` : `Bab ${dirs[dirIdx]}`;
  }

  const compass = ['East', 'South', 'West', 'North'][dirIdx];
  const rng = new PRNG(String(seed));
  const gateWord =
    family === 'ostlandic'
      ? 'Brama'
      : family === 'byzantion'
      ? 'Pyle'
      : family === 'kharaz'
      ? 'Vault-Gate'
      : rng.next() < 0.45
      ? 'Barbican'
      : 'Gate';

  if (hasDest) {
    return `${cleanDest} ${gateWord}`;
  }
  return gateWord === 'Brama' || gateWord === 'Pyle'
    ? `${compass} ${gateWord}`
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
    if (family === 'iberan') return tierNum >= 3 ? 'Plaza Mayor & Lonja' : 'Mercadillo Square';
    if (family === 'skaldic') return tierNum >= 3 ? 'Great Kaupang Torg' : 'Saltfish Market';
    if (family === 'steppic') return 'Caravan Bazaar & Horsefair';
    if (family === 'kharaz') return tierNum >= 3 ? 'Great Assay Hall & Exchange' : 'Ore & Gem Mart';
    if (family === 'sylvathi') return 'Greenmarket & Fairground';
    return tierNum >= 3 ? 'Great Guildhall Square' : 'Market Cross';
  }
  if (kind === 'citadel') {
    if (family === 'qadiri') return 'High Qasr & Diwan';
    if (family === 'byzantion') return 'Palatine Acropolis';
    if (family === 'ostlandic') return 'Detinets Kremlin';
    if (family === 'skaldic') return 'Jarlshof Keep';
    if (family === 'iberan') return 'Alcázar & Inner Patio';
    if (family === 'maritime') return 'Rocca & Palazzo Ducale';
    if (family === 'kharaz') return 'High Vault & Throne Hall';
    if (family === 'steppic') return 'Khan’s Ordu & Citadel';
    if (family === 'sylvathi') return 'High Warden-Keep';
    return tierNum >= 3 ? 'High Citadel & Inner Bailey' : 'Keep Ward';
  }
  if (kind === 'harbor') {
    if (family === 'maritime') return 'Arsenale & Darsena';
    if (family === 'qadiri') return 'Marsa Harbor & Fondaco';
    if (family === 'skaldic') return 'Longship Strand & Quay';
    if (family === 'byzantion') return 'Imperial Liman & Neorion';
    if (family === 'iberan') return 'Muelle & Atarazanas';
    if (family === 'ostlandic') return 'Pristan & River Wharf';
    return tierNum >= 3 ? 'Deepwater Quay & Customs' : 'Fishermen’s Slip';
  }
  if (kind === 'temple') {
    if (family === 'qadiri') return 'Great Mosque & Madrasa';
    if (family === 'byzantion') return 'Patriarchal Close';
    if (family === 'skaldic') return 'Hof & Sacred Rune-Yard';
    if (family === 'steppic') return 'Sky-Altar & Oracle Court';
    if (family === 'kharaz') return 'Ancestor-Shrine & Hall';
    if (family === 'sylvathi') return 'Sacred Grove & Moonwell';
    if (family === 'ostlandic') return 'Sobor & Belltower Close';
    if (family === 'maritime') return 'Basilica & Campo';
    if (family === 'iberan') return 'Catedral & Cloister';
    return tierNum >= 3 ? 'Cathedral Minster Close' : 'Abbey & Parish Yard';
  }
  if (kind === 'artisan') {
    if (family === 'maritime') return pick(['Botteghe & Arsenals', 'Glassblowers’ Quarter']);
    if (family === 'kharaz') return pick(['Smelters’ & Forge Ward', 'Foundry Row']);
    if (family === 'qadiri') return pick(['Coppersmiths’ Suq', 'Silk-Dyers’ & Carpet Ward']);
    if (family === 'steppic') return pick(['Saddlers’ & Bowyers’ Row', 'Feltmakers’ Camp']);
    if (family === 'sylvathi') return pick(['Bowmakers’ & Carvers’ Glade', 'Dyers’ & Weavers’ Row']);
    return pick(['Foundries & Tannery Ward', 'Guildcrafters’ Quarter', 'Weavers’ & Smiths’ Ward']);
  }
  if (kind === 'noble_quarters') {
    if (family === 'maritime') return 'Palazzi & Patrician Ward';
    if (family === 'byzantion') return 'Dynatoi Mansions';
    if (family === 'ostlandic') return 'Boyar Estates';
    if (family === 'qadiri') return 'Amirs’ & Viziers’ Quarter';
    if (family === 'iberan') return 'Hidalgos’ & Mansions';
    if (family === 'skaldic') return 'Thanes’ & Hersirs’ Hall-Ward';
    if (family === 'steppic') return 'Noyans’ & Golden Yurt-Court';
    if (family === 'kharaz') return 'Thane-Clans’ High Galleries';
    if (family === 'sylvathi') return 'Elder Houses & Bower-Courts';
    return 'Noble Manors & Courts';
  }
  if (kind === 'commons') {
    if (family === 'steppic') return 'Outer Yurt-Camp & Corrals';
    if (family === 'qadiri') return 'Outer Clay-Brick Suburb';
    return pick(['Lower Timber Suburb', 'Outgate Commons', 'Carters’ & Cottagers’ Quarter']);
  }
  if (kind === 'parish_rural') {
    if (family === 'steppic') return 'Outlying Horse-Pastures';
    if (family === 'qadiri') return 'Date Groves & Irrigated Plots';
    return pick(['Outlying Glebe & Croftlands', 'Parish Orchards & Pasture']);
  }
  return pick(['Burgher Tenements', 'Old Guildsmen’s Ward', 'Clocktower Quarter']);
}

const CULTURAL_MOTTOS: Record<CulturalLinguisticFamily, string[]> = {
  valorian: [
    'Honor & Steadfast Shield', 'By Crown, Hearth & Chivalry', 'Unbroken Beneath the Gale', 'Justice Before Steel',
    'Truth Outlives the Sword', 'Steadfast in Watch and War', 'Gold Tested in the Furnace', 'Guard Well the Ancient Gate',
  ],
  skaldic: [
    'Oar, Axe & Undaunted Keel', 'No Winter Breaks the Iron-Born', 'Storm-Tested, Oath-Bound', 'Stand Fast as Sea-Crags',
    'Salt Wind and Unbent Ash', 'Through Ice and Black Water', 'Sharp Steel Keeps the Fjord', 'Bold Prow, True Kinsman',
  ],
  qadiri: [
    'Wisdom Outlasts the Shifting Dune', 'Salt, Gold & Sacred Word', 'From Desert Oasis, Sovereign Might', 'By Crescent & Clear Well',
    'Starlight Guides the Caravan', 'Patient as the Sunlit Stone', 'Clear Water, Keen Sabre', 'Order Above the Mirage',
  ],
  sylvathi: [
    'Deep Roots Fear No Tempest', 'Verdant, Watchful & Unyielding', 'Whispered Oaths, True Arrows', 'Under Bough & Starlight',
    'Silent Step, Unbroken Glade', 'Green Mantle, Ancient Memory', 'From Moss and Ash, Renewal', 'The Woods Remember Every Vow',
  ],
  kharaz: [
    'Hammered in Fire, Enduring as Stone', 'Deep Delve & Unbroken Vein', 'Anvil Above Crown', 'True Measure, Cold Steel',
    'Born of Granite and Hearth-Flame', 'No Fault in the Bedrock', 'Carved Deep, Held Fast', 'Oath Graven in Iron',
  ],
  byzantion: [
    'Order Endures Through the Ages', 'Purple Seal & Imperial Vigil', 'In Wisdom & Marble Majesty', 'Light Upon the Straits',
    'Law Keeps What Valor Wins', 'Ever Watchful on the Walls', 'One Crown, Unbroken Tradition', 'By Chart, Flame & Eagle',
  ],
  steppic: [
    'Swift as Sky-Wind, Keen as Falcon', 'Where the Hooves Ride, Borders Yield', 'Bound by Banner & Open Steppe', 'Iron Stirrup, Golden Bow',
    'No Horizon Holds the Herd', 'Strike Like Lightning, Vanish Like Smoke', 'Beneath the Eternal Blue', 'Brotherhood of Bow and Bridle',
  ],
  ostlandic: [
    'Birch & Iron Guard the North', 'Blood, Frost & Boyar Pride', 'Stand Firm at the River-Ford', 'From Dark Timber, Dawn Rises',
    'Deep Snow, Deeper Loyalty', 'Strong Palings Hold the March', 'Faithful in Famine and Feast', 'With Shield Against the Steppe',
  ],
  iberan: [
    'Neither Yield nor Forget', 'Sun, Steel & Sovereign Faith', 'High Tower on Bedrock', 'Faithful in Siege & Song',
    'No Retreat From the Pass', 'Born of Crag and Crusade', 'Honor Higher Than Gold', 'Watchful Upon the Sierra',
  ],
  maritime: [
    'Fortune Favors the Bold Keel', 'Ledger, Sail & Serene Harbor', 'Gold Flows Where Peace Anchors', 'Sea-Borne & Self-Governed',
    'Calm Hand on Stormy Tiller', 'Every Shore Knows Our Ensign', 'Chartered by Oar and Salt', 'Sharp Reckoning, True Compass',
  ],
  alpine: [
    'One Oath, High Peaks, Free Valleys', 'No Tyrant Climbs the Ice-Pass', 'Granite Roots & Canton Faith', 'Hold the Defile Against All Crowns',
    'Iron Halberd, Clear Alpine Spring', 'Steadfast as the Eternal Snowline',
  ],
  estuary: [
    'Against Sea and Lord, We Endure', 'Dyke, Ledger & Golden Herring', 'Wrestle Land From the Flood', 'Guild-Sworn, Charter-Kept',
    'Open the Sluices Before Surrender', 'True Weight, Fair Measure, Safe Harbor',
  ],
  sunsteppe: [
    'Silk, Steel & Caravans Without End', 'Even the Desert Yields to Patient Water', 'From Balkh’s Gates to the High Pass', 'Golden Scales & Unbroken Roads',
    'Flame-Forged & Star-Guided', 'By Qanat, Lute & Heavy Lance',
  ],
  insular: [
    'Every Strait Is Our Highway', 'Coral Wall, Living Reef, Unbroken Sail', 'Read the Swell, Outsail the Storm', 'Charted by Stars & Salt',
    'Freedom Anchors in Deep Water', 'True Compass Through Shifting Shoals',
  ],
  fenland: [
    'Who Knows the Causeway Holds the Shire', 'From Peat and Sedge, Unyielding Kin', 'No Cavalry Crosses Our Mire', 'Quiet Reed, Sharp Billhook',
    'Wait in the Mist Until the Tide Turns', 'Rooted Deeper Than the Flood',
  ],
  taiga: [
    'Pine, Iron & Silent Snow', 'Warm Hearth Beneath Northern Stars', 'Bend Never Before the Frost', 'Sharp Axe, True Ski, Deep Wood',
    'Singing Steel in the Quiet Taiga', 'By Birch, Bear & Winter Vigil',
  ],
};

const MOTTO_VERTUES: Record<CulturalLinguisticFamily, string[]> = {
  valorian: ['Honor', 'Chivalry', 'Valor', 'Justice', 'Fealty', 'Vigilance'],
  skaldic: ['Oath', 'Iron', 'Timber', 'Thunder', 'Kinsblood', 'Seafire'],
  qadiri: ['Wisdom', 'Mercy', 'Learning', 'Starlight', 'Prudence', 'Hospitality'],
  sylvathi: ['Memory', 'Silence', 'Verdure', 'Grace', 'Roots', 'Dawn'],
  kharaz: ['Granite', 'Anvil', 'Craft', 'Measure', 'Endurance', 'Fire'],
  byzantion: ['Law', 'Vigil', 'Order', 'Tradition', 'Wisdom', 'Majesty'],
  steppic: ['Swiftness', 'Sky-Wind', 'Brotherhood', 'Arrows', 'Freedom', 'Thunder'],
  ostlandic: ['Frost', 'Timber', 'Endurance', 'Faith', 'Shield', 'Hearth'],
  iberan: ['Faith', 'Steel', 'Fortitude', 'Pride', 'Chivalry', 'Vigil'],
  maritime: ['Compass', 'Fortune', 'Sail', 'Ledger', 'Concord', 'Harbor'],
  alpine: ['Liberty', 'Granite', 'Oath', 'Courage', 'Defiance', 'Vigil'],
  estuary: ['Industry', 'Concord', 'Prudence', 'Freedom', 'Commerce', 'Endurance'],
  sunsteppe: ['Prosperity', 'Radiance', 'Hospitality', 'Craft', 'Starlight', 'Resolve'],
  insular: ['Sovereignty', 'Horizon', 'Venture', 'Navigation', 'Liberty', 'Concord'],
  fenland: ['Patience', 'Silence', 'Resilience', 'Cunning', 'Kinship', 'Steadfastness'],
  taiga: ['Endurance', 'Hearth', 'Timber', 'Silence', 'Iron', 'Resolve'],
};

const MOTTO_EMBLEMS: Record<CulturalLinguisticFamily, string[]> = {
  valorian: ['the Crown', 'the Sword', 'the Rampart', 'the Shield', 'the Torch', 'the Oak'],
  skaldic: ['the Longship', 'the Fjord', 'the Raven', 'the Blade', 'the Gale', 'the Stone'],
  qadiri: ['the Well', 'the Crescent', 'the Caravan', 'the Astrolabe', 'the Dune', 'the Ink'],
  sylvathi: ['the Bough', 'the Glen', 'the Bow', 'the River', 'the Fern', 'the Stag'],
  kharaz: ['the Delve', 'the Mountain', 'the Hammer', 'the Vein', 'the Gate', 'the Forge'],
  byzantion: ['the Straits', 'the Purple', 'the Basilica', 'the Eagle', 'the Wall', 'the Scroll'],
  steppic: ['the Steppe', 'the Stirrup', 'the Banner', 'the Falcon', 'the Ford', 'the Wolf'],
  ostlandic: ['the Palisade', 'the Birch', 'the Ford', 'the Kremlin', 'the Wolf', 'the Bell'],
  iberan: ['the Sierra', 'the Alcazar', 'the Cross', 'the Lance', 'the Tower', 'the Bridge'],
  maritime: ['the Lagoon', 'the Gale', 'the Anchor', 'the Lighthouse', 'the Galley', 'the Quay'],
  alpine: ['the Pass', 'the Halberd', 'the Eagle', 'the Horn', 'the Glacier', 'the Canton'],
  estuary: ['the Dyke', 'the Sluice', 'the Kogge', 'the Windmill', 'the Tide', 'the Scales'],
  sunsteppe: ['the Silk-Road', 'the Simurgh', 'the Qanat', 'the Gate', 'the Brazier', 'the Star'],
  insular: ['the Reef', 'the Outrigger', 'the Compass', 'the Tide', 'the Coral', 'the Horizon'],
  fenland: ['the Causeway', 'the Heron', 'the Reed', 'the Mire', 'the Lode', 'the Mist'],
  taiga: ['the Pine', 'the Bear', 'the Snowline', 'the Lake', 'the Hearth', 'the Birch'],
};

export function generateHouseMotto(cultureName?: string, seed?: string | number): string {
  const family = resolveLinguisticFamily(cultureName);
  const pool = CULTURAL_MOTTOS[family] || CULTURAL_MOTTOS.valorian;
  const rng = new PRNG(String(seed ?? cultureName ?? 'motto'));
  if (rng.next() < 0.52) {
    return pool[Math.floor(rng.next() * pool.length)];
  }
  const virtues = MOTTO_VERTUES[family] || MOTTO_VERTUES.valorian;
  const emblems = MOTTO_EMBLEMS[family] || MOTTO_EMBLEMS.valorian;
  const v1 = virtues[Math.floor(rng.next() * virtues.length)];
  let v2 = virtues[Math.floor(rng.next() * virtues.length)];
  if (v2 === v1) v2 = virtues[(virtues.indexOf(v1) + 1) % virtues.length];
  const emb = emblems[Math.floor(rng.next() * emblems.length)];
  const pattern = rng.next();
  if (pattern < 0.34) return `By ${v1} & ${emb}`;
  if (pattern < 0.68) return `${v1}, ${v2} & ${emb}`;
  return `${v1} Guards ${emb}`;
}

// ============================================================================
// PROSE & HOUSE FORMATTING HELPERS
// ============================================================================

const SANITIZE_HOUSE_CACHE = new Map<string, string>();
const INVALID_HOUSE_RE = /^(?:(?:of\s+)?house\s+)?(undefined|null|none|n\/a|lowborn|commoner|commoners)$/i;

export function sanitizeHouseName(houseName?: string | null): string {
  if (!houseName) return '';
  const cached = SANITIZE_HOUSE_CACHE.get(houseName);
  if (cached !== undefined) return cached;
  let trimmed = String(houseName).trim();
  if (!trimmed || INVALID_HOUSE_RE.test(trimmed)) {
    if (SANITIZE_HOUSE_CACHE.size < 4096) SANITIZE_HOUSE_CACHE.set(houseName, '');
    return '';
  }
  // Strip ALL numeric IDs, digits, and dangling hyphens (e.g. "Rukalung-75", "Dorgok2", "Vane 12")
  if (/\d/.test(trimmed) || trimmed.startsWith('-') || trimmed.endsWith('-') || trimmed.includes('  ')) {
    trimmed = trimmed
      .replace(/\s*-\s*\d+\b/g, '')
      .replace(/\d+/g, '')
      .replace(/-+$/g, '')
      .replace(/^-+/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }
  // Deduplicate repeated hyphenated segments (e.g. "Skaghjelm-Derwqaya-Derwqaya" -> "Skaghjelm-Derwqaya")
  if (trimmed.includes('-')) {
    const parts = trimmed.split('-').map((p) => p.trim()).filter(Boolean);
    const deduped: string[] = [];
    const seen = new Set<string>();
    for (const part of parts) {
      const k = part.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        deduped.push(part);
      }
    }
    trimmed = deduped.join('-');
  }
  if (SANITIZE_HOUSE_CACHE.size < 4096) SANITIZE_HOUSE_CACHE.set(houseName, trimmed);
  return trimmed;
}

const LOWERCASE_LEAD_STARTERS = new Set([
  'to', 'the', 'a', 'an', 'for', 'of', 'in', 'on', 'by', 'with',
  'reclaim', 'seize', 'secure', 'expand', 'protect', 'defend', 'usurp',
  'forge', 'accumulate', 'avenge', 'preserve', 'master', 'build', 'crush',
  'win', 'marry', 'rule', 'live', 'survive', 'restore', 'claim', 'find',
  'keep', 'take', 'gain', 'become', 'make', 'break', 'prove', 'elevate',
  'unite', 'outlive', 'dynastic', 'quiet', 'secret', 'lasting', 'establish',
  'consolidate', 'dominate', 'inherit', 'rebuild', 'fortify', 'subjugate',
  'suppress', 'amass', 'earn', 'guard', 'serve', 'uphold', 'destroy',
  'overthrow', 'murder', 'assassinate', 'bribe', 'betray', 'flee',
  'conceal', 'hide', 'cover', 'pursue', 'seek', 'hold', 'win',
]);

/**
 * Lowercases only the leading non-proper starter word of a phrase (e.g. "To seize Hildova of House Rukalung")
 * while keeping embedded proper nouns and house names capitalized.
 */
export function lowercaseLeadingWord(
  phrase: string | undefined | null,
  fallback = ''
): string {
  const clean = sanitizeChronicleSegment(String(phrase ?? '').trim());
  if (!clean) return fallback;
  const firstSpace = clean.indexOf(' ');
  const firstWord = firstSpace >= 0 ? clean.slice(0, firstSpace) : clean;
  if (LOWERCASE_LEAD_STARTERS.has(firstWord.toLowerCase())) {
    return `${firstWord.toLowerCase()}${firstSpace >= 0 ? clean.slice(firstSpace) : ''}`;
  }
  return clean;
}

export function formatTraitDisplayName(traitId: string): string {
  return String(traitId || '').replace(/_/g, ' ').trim();
}

export function isCivicEntityHouseName(houseName?: string | null): boolean {
  const clean = sanitizeHouseName(houseName);
  return /^(Guildhouse|Syndicate|Yeomanry of|Order of|League of)\b/i.test(clean);
}

export const NON_NOBLE_PLACEHOLDER_RE =
  /^(?:Guildhouse|Guild\s+of|Syndicate|Yeomanry|Order\s+of|League\s+of|Brotherhood\s+of|Free\s+Company|Knights?\s+Errant|Mercenar[a-z]*|Citadel\s+Watch|Town\s+Watch|Town\s+Guard|City\s+Watch|Harbor\s+Watch|Border\s+Watch|Night\s+Watch|Common\s+Folk|Commoner|Commoners|Lowborn|Peasantry|Burghers?|Militia|Garrison|Unknown|Unnamed|House|The\s+(?:Common\s+Folk|Night\s+Syndicate|Crown\s+Yeomanry))\b/i;

export function isValidNobleHouseName(houseName?: string | null): boolean {
  const clean = sanitizeHouseName(houseName);
  if (!clean || clean.length < 2) return false;
  if (isCivicEntityHouseName(clean)) return false;
  if (NON_NOBLE_PLACEHOLDER_RE.test(clean)) return false;
  if (/^(?:the\s+)?common\s+folk$/i.test(clean)) return false;
  if (/^(?:citadel|town|city|harbor|border)\s+(?:watch|guard)$/i.test(clean)) return false;
  return true;
}

export function formatHouseLabel(houseName?: string | null): string {
  const clean = sanitizeHouseName(houseName);
  if (!clean) return '';
  if (
    isCivicEntityHouseName(clean) ||
    /^(?:Guildhouse|Guild\s+of|Syndicate|Yeomanry|Order\s+of|League\s+of|Brotherhood\s+of|Free\s+Company|Citadel\s+Watch|House|The\s+)\b/i.test(
      clean
    )
  ) {
    return clean;
  }
  return `House ${clean}`;
}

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

const CHRONICLE_ENUM_PHRASE_MAP: Record<string, string> = {
  suppress_unrest: 'Suppress Unrest',
  collect_taxes: 'Collect Taxes',
  disrupt_schemes: 'Disrupt Schemes',
  domestic_harmony: 'Domestic Harmony',
  tutor_youths: 'Tutor Royal Youths',
  train_levies: 'Train Levies',
  patrol_roads: 'Patrol Roads',
  promote_development: 'Promote Development',
  gather_secrets: 'Gather Secrets',
  spiritual_guidance: 'Spiritual Guidance',
  foreign_affairs: 'Foreign Affairs',
  crown_prestige: 'Magnify Crown Prestige',
  build_roads: 'Build Royal Highways',
  audit_accounts: 'Audit Exchequer Accounts',
  fortify_marches: 'Fortify the Marches',
  hunt_heretics: 'Root Out Heresy',
  tend_sick: 'Tend the Sick',
  forge_claims: 'Fabricate Claims',
  indentured_service: 'indentured service',
  bonded_labor: 'bonded labor',
  customs_fraud: 'customs fraud',
  illegal_enclosures: 'illegal enclosures',
  tax_evasion: 'tax evasion',
  grain_hoarding: 'grain hoarding',
  coin_clipping: 'coin clipping',
  court_embezzlement: 'court embezzlement',
  high_treason: 'high treason',
  heretical_doctrine: 'heretical doctrine',
};

const CHRONICLE_IRREGULAR_SINGULAR_MAP: Record<string, string> = {
  wars: 'war',
  battles: 'battle',
  sieges: 'siege',
  victories: 'victory',
  counties: 'county',
  duchies: 'duchy',
  treaties: 'treaty',
  engagements: 'engagement',
  burgs: 'burg',
  holdings: 'holding',
  shires: 'shire',
  settlements: 'settlement',
  subjects: 'subject',
  souls: 'soul',
  schemes: 'scheme',
  hooks: 'hook',
  offenses: 'offense',
  coronations: 'coronation',
  claims: 'claim',
  months: 'month',
  years: 'year',
  fiefs: 'fief',
  nobles: 'noble',
  houses: 'house',
  'men-at-arms': 'man-at-arms',
  allies: 'ally',
  knights: 'knight',
  crowns: 'crown',
  routes: 'route',
  caravans: 'caravan',
  contracts: 'contract',
  quest_hubs: 'quest hub',
};

function sanitizeChronicleSegment(seg: string): string {
  if (!seg) return seg;
  return seg
    .replace(/\bHouse\s+House(?:\s+of)?\s+/gi, 'House ')
    .replace(/\bHouse\s+Lowborn\b/gi, 'the Commoners')
    .replace(/\bthe\s+Lowborn\b/gi, 'Commoner')
    .replace(/\bLowborn\b/gi, 'Commoner')
    .replace(/\bHouse\s+and\s+House\b/gi, 'House')
    .replace(/\bof\s+House\s+(?=(?:Guildhouse|Syndicate|Yeomanry of|Order of|League of)\b)/gi, 'of ')
    .replace(/\bHouse\s+(?=(?:Guildhouse|Syndicate|Yeomanry of|Order of|League of)\b)/gi, '')
    .replace(/\bof\s+House\s*(?=[.,;:!?)\]\n]|$)/gi, '')
    .replace(/(?<!\b(?:the|a|an|this|that|his|her|their|our|my|your|great|noble|guild|manor|long|counting)\s+)\bHouse\s+(?=[.,;:!?)\]\n]|$)/g, 'the realm')
    // Strip numeric-hyphen artifacts (e.g. "Rukalung-75" -> "Rukalung") and dangling hyphens ("Dorgok-" -> "Dorgok")
    .replace(/\b([A-Z][a-zA-Z'’-]{2,})-\d+\b/g, '$1')
    .replace(/\b(House\s+[A-Z][a-zA-Z'’-]{2,})-(?=[\s.,;:!?)\]\n]|$)/g, '$1')
    .replace(/\b([A-Z][a-zA-Z'’-]{2,})-(?=[.,;:!?)\]\n]|$)/g, '$1')
    // Deduplicate doubled hyphenated house stems (e.g. "Skaghjelm-Derwqaya-Derwqaya" -> "Skaghjelm-Derwqaya")
    .replace(/\b([A-Z][a-zA-Z'’-]{2,})(?:-\1)+\b/gi, '$1')
    // Restore proper casing when prose accidentally lowercased "<name> of house <surname>"
    .replace(/\b([a-z]{3,})\s+of\s+house\s+([a-z]{3,}(?:-[a-z]{3,})*)\b/g, (_m, n, h) => {
      const capName = n.charAt(0).toUpperCase() + n.slice(1);
      const capHouse = String(h)
        .split('-')
        .map((p: string) => p.charAt(0).toUpperCase() + p.slice(1))
        .join('-');
      return `${capName} of House ${capHouse}`;
    })
    .replace(/\s*->\s*Insolvent\s*\((indentured_service|bonded_labor)\)/gi, (_m, pol) => {
      const key = String(pol).toLowerCase();
      return ` · Insolvent, commuted to ${CHRONICLE_ENUM_PHRASE_MAP[key] || key.replace(/_/g, ' ')}`;
    })
    .replace(/\[Cold Case:([^\]]+)\]\s*/gi, (_m, id) => {
      const key = String(id).trim().toLowerCase();
      const nice = CHRONICLE_ENUM_PHRASE_MAP[key] || key.replace(/_/g, ' ');
      return `Unsolved ${nice}: `;
    })
    .replace(
      /\b(indentured_service|bonded_labor|customs_fraud|illegal_enclosures|tax_evasion|grain_hoarding|coin_clipping|court_embezzlement|high_treason|heretical_doctrine|suppress_unrest|collect_taxes|disrupt_schemes|domestic_harmony|tutor_youths|train_levies|patrol_roads|promote_development|gather_secrets|spiritual_guidance|foreign_affairs|crown_prestige|build_roads|audit_accounts|fortify_marches|hunt_heretics|tend_sick|forge_claims)\b/gi,
      (m) => {
        const key = m.toLowerCase();
        return CHRONICLE_ENUM_PHRASE_MAP[key] || key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
      }
    )
    .replace(/\b([a-z]{3,}(?:_[a-z]{2,})+)\b/g, (m) => {
      const key = m.toLowerCase();
      return CHRONICLE_ENUM_PHRASE_MAP[key] || m.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    })
    .replace(/\brealm_\d+\s*\|\s*/gi, '')
    .replace(/\brealm_\d+\b/gi, 'a Former Realm')
    .replace(/\s*->\s*/g, ' — ')
    .replace(/\b(\d[\d,]*)\s+([a-zA-Z][a-zA-Z\s-]{0,28}?)\(s\)/g, (_m, numStr, word) => {
      const n = Number(String(numStr).replace(/,/g, ''));
      const trimmedWord = word.trim();
      if (n === 1) return `${numStr} ${trimmedWord}`;
      if (/crisis$/i.test(trimmedWord)) return `${numStr} ${trimmedWord.slice(0, -2)}ses`;
      if (/y$/i.test(trimmedWord) && !/[aeiou]y$/i.test(trimmedWord)) {
        return `${numStr} ${trimmedWord.slice(0, -1)}ies`;
      }
      if (/(s|x|z|ch|sh)$/i.test(trimmedWord)) {
        return `${numStr} ${trimmedWord}es`;
      }
      return `${numStr} ${trimmedWord}s`;
    })
    .replace(/\bcrisiss\b/gi, 'crises')
    .replace(/\bconspiracys\b/gi, 'conspiracies')
    .replace(/\bbranchs\b/gi, 'branches')
    .replace(/\bdispatchs\b/gi, 'dispatches')
    .replace(/\bclashs\b/gi, 'clashes')
    .replace(/\b1\s+crises\b/gi, '1 crisis')
    .replace(/\b1\s+quest\s+hubs\b/gi, '1 quest hub')
    .replace(/\b1\s+pitched\s+engagements\b/gi, '1 pitched engagement')
    .replace(/\b1\s+recorded\s+engagements\b/gi, '1 recorded engagement')
    .replace(/\b1\s+battles\s*&\s*sieges\b/gi, '1 battle & siege')
    .replace(/\b1\s+battles\/sieges\b/gi, '1 battle/siege')
    .replace(
      /\b1\s+(wars|battles|sieges|victories|counties|duchies|treaties|engagements|burgs|holdings|shires|settlements|subjects|souls|schemes|hooks|offenses|coronations|claims|months|years|fiefs|nobles|houses|men-at-arms|allies|knights|crowns|routes|caravans|contracts)\b/gi,
      (_m, noun) => {
        const sing = CHRONICLE_IRREGULAR_SINGULAR_MAP[String(noun).toLowerCase()] || String(noun).replace(/s$/i, '');
        return `1 ${sing}`;
      }
    )
    .replace(/([A-Za-z0-9])\(([A-Za-z])/g, '$1 ($2')
    .replace(/([.!?])([A-Z][a-z]+:)/g, '$1 $2')
    .replace(/\.,[ \t]*[-—–][ \t]*/g, '. ')
    .replace(/\.[ \t]*-[ \t]+/g, '. ')
    .replace(/\s*[·•]\s*(?=[.,;!?])/g, '')
    .replace(/,,+/g, ',')
    .replace(/([^.])\.\.(?!\.)/g, '$1.')
    .replace(/^\.\.(?!\.)/g, '.');
}

export function sanitizeChronicleText(text: string): string {
  if (!text) return text;
  if (!text.includes('[[')) {
    return sanitizeChronicleSegment(text).replace(/\s*[·•]\s*$/gm, '');
  }
  const parts = text.split(/(\[\[[^\]]+\]\])/g);
  return parts
    .map((part) => {
      if (part.startsWith('[[') && part.endsWith(']]')) {
        const inner = part.slice(2, -2);
        const pipeIdx = inner.indexOf('|');
        if (pipeIdx >= 0) {
          const targetId = inner.slice(0, pipeIdx);
          const label = sanitizeChronicleSegment(inner.slice(pipeIdx + 1));
          return `[[${targetId}|${label}]]`;
        }
        return part;
      }
      return sanitizeChronicleSegment(part);
    })
    .join('')
    .replace(/\s*[·•]\s*(?=[.,;!?])/g, '')
    .replace(/\s*[·•]\s*$/gm, '');
}

