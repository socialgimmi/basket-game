/**
 * Nationalities: real countries. Player names are generated: common first
 * names of each language area plus surnames built from syllables, so full
 * names are invented and do not belong to real players.
 */

import type { Rng } from '../rng';

/** Name style of a language area. */
export interface NameStyle {
  id: string;
  firstNames: readonly string[];
  surnameStarts: readonly string[];
  surnameEnds: readonly string[];
}

/** Simplified flag: stripes plus an optional symbol (drawn by the UI). */
export interface FlagSpec {
  dir: 'h' | 'v';
  stripes: readonly string[];
  ratios?: readonly number[];
  symbol?: 'circle' | 'cross' | 'nordic' | 'diamond' | 'star' | 'sun' | 'checker' | 'stgeorge' | 'canton' | 'crescent' | 'stars';
  symbolColor?: string;
  symbolColor2?: string;
}

export interface Region {
  id: string;
  /** Country name shown in the UI (Italian). */
  name: string;
  /** Three-letter code shown in tables. */
  code: string;
  style: string;
  /** Relative frequency among foreign players. */
  weight: number;
  flag: FlagSpec;
}

const STYLES: readonly NameStyle[] = [
  {
    id: 'italian',
    firstNames: [
      'Marco', 'Luca', 'Andrea', 'Matteo', 'Lorenzo', 'Alessandro', 'Davide', 'Simone', 'Federico', 'Riccardo',
      'Gabriele', 'Tommaso', 'Nicolò', 'Filippo', 'Giacomo', 'Edoardo', 'Stefano', 'Daniele', 'Emanuele', 'Pietro',
      'Leonardo', 'Michele', 'Samuele', 'Mattia', 'Giorgio', 'Fabio', 'Paolo', 'Antonio', 'Francesco', 'Vincenzo',
      'Salvatore', 'Giuseppe', 'Alberto', 'Claudio', 'Raffaele', 'Cristian',
    ],
    surnameStarts: [
      'Bar', 'Cav', 'Dor', 'Fal', 'Gar', 'Lom', 'Mar', 'Nerv', 'Orl', 'Pell', 'Ros', 'Sab', 'Tarv', 'Vel', 'Zan',
      'Brav', 'Cerv', 'Folg', 'Gual', 'Mosc', 'Pazz', 'Sorb', 'Trev', 'Bon', 'Cap', 'Fer', 'Gal', 'Mor', 'Ser',
    ],
    surnameEnds: ['etti', 'aroni', 'ucci', 'ardini', 'ozzi', 'engo', 'atelli', 'isani', 'ovese', 'elli', 'anti', 'orio', 'acchi', 'ugno', 'ini', 'one'],
  },
  {
    id: 'french',
    firstNames: [
      'Antoine', 'Hugo', 'Lucas', 'Théo', 'Maxime', 'Julien', 'Nicolas', 'Mathis', 'Clément', 'Baptiste', 'Adrien',
      'Romain', 'Florian', 'Benjamin', 'Yanis', 'Rayan', 'Enzo', 'Louis', 'Raphaël', 'Quentin', 'Axel', 'Sacha',
    ],
    surnameStarts: ['Dub', 'Lef', 'Mar', 'Ber', 'Gir', 'Lau', 'Fau', 'Rou', 'Mor', 'Bla', 'Cha', 'Del', 'Gau', 'Pel', 'Ver', 'Bou'],
    surnameEnds: ['ois', 'ier', 'and', 'eau', 'ard', 'elle', 'ot', 'ault', 'et', 'on', 'in', 'ac'],
  },
  {
    id: 'spanish',
    firstNames: [
      'Javier', 'Pablo', 'Sergio', 'Diego', 'Álvaro', 'Iker', 'Rodrigo', 'Mateo', 'Adrián', 'Marcos', 'Rubén',
      'Gonzalo', 'Nicolás', 'Joaquín', 'Santiago', 'Facundo', 'Tomás', 'Agustín', 'Emiliano', 'Bruno', 'Camilo',
      'Andrés', 'Felipe', 'Franco',
    ],
    surnameStarts: ['Alba', 'Bel', 'Carv', 'Duer', 'Esp', 'Gal', 'Lor', 'Mend', 'Ner', 'Quint', 'Sar', 'Tov', 'Riv', 'Ver', 'Cor'],
    surnameEnds: ['ández', 'eira', 'osa', 'ales', 'uero', 'illa', 'anes', 'ido', 'arro', 'ejo', 'ez', 'ano'],
  },
  {
    id: 'portuguese',
    firstNames: [
      'João', 'Rafael', 'Gonçalo', 'Diogo', 'Tiago', 'Rúben', 'Bruno', 'André', 'Pedro', 'Gabriel', 'Lucas', 'Matheus',
      'Vinícius', 'Thiago', 'Guilherme', 'Felipe', 'Rodrigo', 'Caio', 'Danilo', 'Éverton', 'Wesley', 'Igor', 'Murilo',
    ],
    surnameStarts: ['Albu', 'Bra', 'Cor', 'Fer', 'Gou', 'Lim', 'Mou', 'Per', 'Ribe', 'Sou', 'Tei', 'Val', 'Mac', 'Nas'],
    surnameEnds: ['quino', 'ndão', 'reira', 'lho', 'tinho', 'rão', 'eiro', 'ssa', 'lves', 'nho', 'cedo'],
  },
  {
    id: 'german',
    firstNames: [
      'Lukas', 'Jonas', 'Leon', 'Niklas', 'Felix', 'Tim', 'Jan', 'Maximilian', 'Florian', 'Tobias', 'Kevin', 'Julian',
      'Moritz', 'Fabian', 'Simon', 'David', 'Elias', 'Noah', 'Robin', 'Nico',
    ],
    surnameStarts: ['Bau', 'Schm', 'Kel', 'Wag', 'Hof', 'Brau', 'Lang', 'Kraus', 'Wolf', 'Zim', 'Hart', 'Stein', 'Rich', 'Vogt'],
    surnameEnds: ['er', 'mann', 'ling', 'berg', 'hardt', 'ner', 'bach', 'inger', 'ke', 'feld'],
  },
  {
    id: 'dutch',
    firstNames: ['Daan', 'Sem', 'Lars', 'Bram', 'Jesse', 'Thijs', 'Ruben', 'Stijn', 'Joris', 'Niels', 'Teun', 'Wout', 'Jasper', 'Milan', 'Koen', 'Arne', 'Siebe'],
    surnameStarts: ['Vries', 'Bak', 'Jans', 'Vis', 'Mol', 'Berg', 'Dijk', 'Hout', 'Kamp', 'Bos', 'Wil', 'Meer'],
    surnameEnds: ['ser', 'ma', 'en', 'stra', 'huis', 'ink', 'kens', 'ers', 'man', 'hof'],
  },
  {
    id: 'slavic',
    firstNames: [
      'Luka', 'Ivan', 'Marko', 'Josip', 'Mateo', 'Nikola', 'Filip', 'Stefan', 'Dušan', 'Lazar', 'Milan', 'Petar',
      'Jakub', 'Kacper', 'Mateusz', 'Piotr', 'Bartosz', 'Kamil', 'Damian', 'Igor',
    ],
    surnameStarts: ['Brod', 'Draz', 'Hor', 'Kov', 'Lisn', 'Mrav', 'Nov', 'Pet', 'Rad', 'Stoj', 'Vel', 'Zub', 'Kraw', 'Wis'],
    surnameEnds: ['ić', 'ović', 'ski', 'enko', 'ak', 'evic', 'inski', 'ov', 'czyk', 'ek'],
  },
  {
    id: 'nordic',
    firstNames: ['Erik', 'Oscar', 'Viktor', 'Emil', 'Anton', 'Gustav', 'Jesper', 'Mikkel', 'Rasmus', 'Andreas', 'Kasper', 'Mathias', 'Sander', 'Magnus', 'Henrik', 'Tobias', 'Joakim'],
    surnameStarts: ['Ask', 'Berg', 'Dahl', 'Fjell', 'Grim', 'Hal', 'Lund', 'Mork', 'Ny', 'Strom', 'Vik', 'Ulf', 'Holm'],
    surnameEnds: ['heim', 'stad', 'vold', 'rud', 'gaard', 'sen', 'lie', 'nes', 'by', 'mo', 'qvist', 'ström'],
  },
  {
    id: 'westafrican',
    firstNames: [
      'Abdou', 'Ibrahima', 'Cheikh', 'Moussa', 'Lamine', 'Sekou', 'Kwame', 'Kofi', 'Yaw', 'Emmanuel', 'Samuel', 'Victor',
      'Chidi', 'Obinna', 'Tunde', 'Issa', 'Youssouf', 'Wilfried', 'Serge', 'Franck', 'Ismaël',
    ],
    surnameStarts: ['Ade', 'Ban', 'Dia', 'Eko', 'Kam', 'Kon', 'Mba', 'Nda', 'Oka', 'Sow', 'Tra', 'Yeb', 'Ous', 'Kou'],
    surnameEnds: ['ra', 'ye', 'oko', 'mbe', 'wale', 'ssa', 'oré', 'nde', 'aba', 'uwa', 'kité', 'ssi'],
  },
  {
    id: 'arabic',
    firstNames: ['Youssef', 'Hamza', 'Ayoub', 'Ilias', 'Bilal', 'Amine', 'Soufiane', 'Zakaria', 'Mehdi', 'Nabil', 'Adam', 'Anas', 'Karim', 'Walid', 'Sami'],
    surnameStarts: ['Ben', 'El', 'Al', 'Bou', 'Zia', 'Mou', 'Ham', 'Ouah', 'Lah', 'Tah'],
    surnameEnds: ['ali', 'aoui', 'idi', 'ani', 'iri', 'ouni', 'adi', 'oussi', 'ari'],
  },
  {
    id: 'greek',
    firstNames: ['Giorgos', 'Dimitris', 'Kostas', 'Nikos', 'Giannis', 'Christos', 'Panagiotis', 'Vasilis', 'Thanasis', 'Stelios', 'Manolis', 'Petros', 'Lefteris', 'Andreas', 'Michalis', 'Fotis'],
    surnameStarts: ['Papa', 'Kara', 'Niko', 'Geor', 'Kon', 'Dimi', 'Vlach', 'Mavro', 'Stav', 'Chris', 'Theo', 'Kal'],
    surnameEnds: ['poulos', 'idis', 'akis', 'opoulos', 'iou', 'atos', 'elis', 'oglou', 'aris', 'tsis'],
  },
  {
    id: 'turkish',
    firstNames: ['Emre', 'Burak', 'Mert', 'Arda', 'Kerem', 'Ozan', 'Cengiz', 'Hakan', 'Yusuf', 'Okay', 'Berkan', 'Kaan', 'Semih', 'Baris', 'Umut', 'Cenk', 'Irfan', 'Efe'],
    surnameStarts: ['Yil', 'Kay', 'Demir', 'Ak', 'Kara', 'Ozt', 'Cel', 'Sahin', 'Ars', 'Gun', 'Tek', 'Bas'],
    surnameEnds: ['maz', 'dag', 'kaya', 'soy', 'turk', 'oglu', 'can', 'han', 'er', 'ci'],
  },
  {
    id: 'baltic',
    firstNames: [
      'Jonas', 'Mantas', 'Tomas', 'Lukas', 'Arnas', 'Rokas', 'Marius', 'Paulius', 'Domantas', 'Ignas', 'Edgaras', 'Deividas',
      'Gytis', 'Martynas', 'Karolis', 'Kristaps', 'Rolands', 'Dairis', 'Artūrs', 'Rihards', 'Andris', 'Mārtiņš',
    ],
    surnameStarts: ['Sab', 'Kaz', 'Vai', 'Jok', 'Mot', 'Grig', 'Jas', 'Lek', 'Brazd', 'Ulan', 'Kurt', 'Stel', 'Bert', 'Zag'],
    surnameEnds: ['auskas', 'ėnas', 'aitis', 'ius', 'onis', 'evičius', 'iūnas', 'ovs', 'ins', 'ulis', 'kus', 'ens'],
  },
  {
    id: 'balkan',
    firstNames: [
      'Nikola', 'Stefan', 'Vasilije', 'Aleksa', 'Ognjen', 'Nemanja', 'Bogdan', 'Vladimir', 'Dejan', 'Miloš', 'Luka', 'Marko',
      'Dario', 'Ante', 'Mario', 'Žiga', 'Jaka', 'Klemen', 'Edin', 'Amar', 'Džanan', 'Nikolče', 'Vojislav', 'Uroš',
    ],
    surnameStarts: ['Bog', 'Mic', 'Jov', 'Pet', 'Mark', 'Bjel', 'Rad', 'Vuj', 'Dobr', 'Pop', 'Kal', 'Gord', 'Hrv', 'Dra', 'Sim'],
    surnameEnds: ['ić', 'ović', 'ević', 'anović', 'ac', 'ar', 'ič', 'ovski', 'eski', 'ašević'],
  },
  {
    id: 'english',
    firstNames: ['Jack', 'Harry', 'Callum', 'Mason', 'Jordan', 'Ryan', 'Connor', 'Liam', 'Kyle', 'Jamie', 'Declan', 'Ben', 'Joe', 'Tom', 'Luke', 'Sean', 'Aidan', 'Cian'],
    surnameStarts: ['Ash', 'Brad', 'Carr', 'Dun', 'Glen', 'Har', 'Kil', 'Mor', 'Pen', 'Tre', 'Whit', 'Fair'],
    surnameEnds: ['ley', 'ton', 'ford', 'wood', 'more', 'ham', 'well', 'by', 'son', 'gan'],
  },
  {
    id: 'american',
    firstNames: ['Jalen', 'Tyrese', 'Darius', 'Marcus', 'Brandon', 'Devin', 'Malik', 'Trey', 'Isaiah', 'Josh', 'Cameron', 'Zion', 'Kendrick', 'Austin', 'Tyler', 'Andre', 'Jamal', 'Terrell', 'Cody', 'Derrick', 'Keegan', 'Jaylen', 'DeShawn', 'Caleb'],
    surnameStarts: ['John', 'Will', 'Jack', 'Robin', 'Thomp', 'Harr', 'Wash', 'Bark', 'Cole', 'Mitch', 'Brook', 'Hay', 'Gil', 'Simm', 'Cart', 'Hold', 'Ell', 'Morr'],
    surnameEnds: ['son', 'iams', 'ington', 'er', 'ell', 'man', 'en', 'ley', 'ins', 'ton', 'ard', 'ock'],
  },
];

export const NAME_STYLES: Record<string, NameStyle> = Object.fromEntries(STYLES.map((s) => [s.id, s]));

const v = (...stripes: string[]): FlagSpec => ({ dir: 'v', stripes });
const h = (...stripes: string[]): FlagSpec => ({ dir: 'h', stripes });

export const REGIONS: readonly Region[] = [
  { id: 'it', name: 'Italia', code: 'ITA', style: 'italian', weight: 2, flag: v('#009246', '#ffffff', '#ce2b37') },
  { id: 'es', name: 'Spagna', code: 'ESP', style: 'spanish', weight: 3, flag: { ...h('#aa151b', '#f1bf00', '#aa151b'), ratios: [1, 2, 1] } },
  { id: 'fr', name: 'Francia', code: 'FRA', style: 'french', weight: 6, flag: v('#0055a4', '#ffffff', '#ef4135') },
  { id: 'de', name: 'Germania', code: 'GER', style: 'german', weight: 3, flag: h('#000000', '#dd0000', '#ffce00') },
  { id: 'gr', name: 'Grecia', code: 'GRE', style: 'greek', weight: 2, flag: { ...h('#0d5eaf', '#ffffff', '#0d5eaf', '#ffffff', '#0d5eaf', '#ffffff', '#0d5eaf', '#ffffff', '#0d5eaf'), symbol: 'canton', symbolColor: '#ffffff' } },
  { id: 'tr', name: 'Turchia', code: 'TUR', style: 'turkish', weight: 2, flag: { ...h('#e30a17'), symbol: 'crescent', symbolColor: '#ffffff' } },
  { id: 'rs', name: 'Serbia', code: 'SRB', style: 'balkan', weight: 7, flag: h('#c6363c', '#0c4076', '#ffffff') },
  { id: 'hr', name: 'Croazia', code: 'CRO', style: 'balkan', weight: 4, flag: { ...h('#ff0000', '#ffffff', '#171796'), symbol: 'checker', symbolColor: '#ff0000' } },
  { id: 'si', name: 'Slovenia', code: 'SLO', style: 'balkan', weight: 3, flag: h('#ffffff', '#0000ff', '#ff0000') },
  { id: 'me', name: 'Montenegro', code: 'MNE', style: 'balkan', weight: 3, flag: { ...h('#c40308'), symbol: 'circle', symbolColor: '#d3ae3b' } },
  { id: 'ba', name: 'Bosnia ed Erzegovina', code: 'BIH', style: 'balkan', weight: 3, flag: { ...h('#002395'), symbol: 'diamond', symbolColor: '#fecb00', symbolColor2: '#002395' } },
  { id: 'mk', name: 'Macedonia del Nord', code: 'MKD', style: 'balkan', weight: 1, flag: { ...h('#d20000'), symbol: 'sun', symbolColor: '#ffe600' } },
  { id: 'lt', name: 'Lituania', code: 'LTU', style: 'baltic', weight: 5, flag: h('#fdb913', '#006a44', '#c1272d') },
  { id: 'lv', name: 'Lettonia', code: 'LAT', style: 'baltic', weight: 3, flag: { ...h('#9e3039', '#ffffff', '#9e3039'), ratios: [2, 1, 2] } },
  { id: 'pl', name: 'Polonia', code: 'POL', style: 'slavic', weight: 2, flag: h('#ffffff', '#dc143c') },
  { id: 'cz', name: 'Repubblica Ceca', code: 'CZE', style: 'slavic', weight: 2, flag: { ...h('#ffffff', '#d7141a'), symbol: 'canton', symbolColor: '#11457e' } },
  { id: 'ge', name: 'Georgia', code: 'GEO', style: 'slavic', weight: 2, flag: { ...h('#ffffff'), symbol: 'stgeorge', symbolColor: '#ff0000' } },
  { id: 'fi', name: 'Finlandia', code: 'FIN', style: 'nordic', weight: 2, flag: { ...h('#ffffff'), symbol: 'nordic', symbolColor: '#002f6c' } },
  { id: 'be', name: 'Belgio', code: 'BEL', style: 'french', weight: 2, flag: v('#000000', '#fdda24', '#ef3340') },
  { id: 'nl', name: 'Paesi Bassi', code: 'NED', style: 'dutch', weight: 1, flag: h('#ae1c28', '#ffffff', '#21468b') },
  { id: 'gb', name: 'Gran Bretagna', code: 'GBR', style: 'english', weight: 2, flag: { ...h('#012169'), symbol: 'cross', symbolColor: '#c8102e' } },
  { id: 'pt', name: 'Portogallo', code: 'POR', style: 'portuguese', weight: 1, flag: { ...v('#046a38', '#da291c'), ratios: [2, 3], symbol: 'circle', symbolColor: '#ffe900' } },
  // Americans: almost all in the NBA, a few in European clubs (as in reality, but fewer).
  { id: 'us', name: 'Stati Uniti', code: 'USA', style: 'american', weight: 6, flag: { ...h('#b22234', '#ffffff', '#b22234', '#ffffff', '#b22234', '#ffffff', '#b22234', '#ffffff', '#b22234', '#ffffff', '#b22234', '#ffffff', '#b22234'), symbol: 'stars', symbolColor: '#ffffff' } },
  { id: 'ca', name: 'Canada', code: 'CAN', style: 'english', weight: 5, flag: { ...v('#d52b1e', '#ffffff', '#d52b1e'), ratios: [1, 2, 1] } },
  { id: 'au', name: 'Australia', code: 'AUS', style: 'english', weight: 4, flag: { ...h('#012169'), symbol: 'canton', symbolColor: '#c8102e' } },
  { id: 'ar', name: 'Argentina', code: 'ARG', style: 'spanish', weight: 3, flag: { ...h('#74acdf', '#ffffff', '#74acdf'), symbol: 'sun', symbolColor: '#f6b40e' } },
  { id: 'br', name: 'Brasile', code: 'BRA', style: 'portuguese', weight: 3, flag: { ...h('#009c3b'), symbol: 'diamond', symbolColor: '#ffdf00', symbolColor2: '#002776' } },
  { id: 'do', name: 'Rep. Dominicana', code: 'DOM', style: 'spanish', weight: 2, flag: { ...h('#002d62', '#ce1126'), symbol: 'cross', symbolColor: '#ffffff' } },
  { id: 'ng', name: 'Nigeria', code: 'NGA', style: 'westafrican', weight: 4, flag: v('#008751', '#ffffff', '#008751') },
  { id: 'sn', name: 'Senegal', code: 'SEN', style: 'westafrican', weight: 4, flag: { ...v('#00853f', '#fdef42', '#e31b23'), symbol: 'star', symbolColor: '#00853f' } },
  { id: 'ml', name: 'Mali', code: 'MLI', style: 'westafrican', weight: 2, flag: v('#14b53a', '#fcd116', '#ce1126') },
  { id: 'cm', name: 'Camerun', code: 'CMR', style: 'westafrican', weight: 2, flag: { ...v('#007a5e', '#ce1126', '#fcd116'), symbol: 'star', symbolColor: '#fcd116' } },
];

export const REGION_BY_ID: Record<string, Region> = Object.fromEntries(REGIONS.map((r) => [r.id, r]));

export function generateName(rng: Rng, region: Region): { firstName: string; lastName: string } {
  const style = NAME_STYLES[region.style];
  const firstName = rng.pick(style.firstNames);
  const lastName = rng.pick(style.surnameStarts) + rng.pick(style.surnameEnds);
  return { firstName, lastName };
}

/**
 * Picks the birth country of a new player: the home country with probability
 * `homeShare` (for multinational leagues one of the `homeMix` countries),
 * otherwise a foreign country by weight.
 */
export function pickRegion(rng: Rng, homeRegionId: string, homeShare: number, homeMix?: Record<string, number>): Region {
  if (rng.chance(homeShare)) {
    if (homeMix) {
      const ids = Object.keys(homeMix).filter((id) => REGION_BY_ID[id]);
      if (ids.length) return REGION_BY_ID[rng.weighted(ids, (id) => homeMix[id])];
    }
    return REGION_BY_ID[homeRegionId] ?? REGIONS[0];
  }
  const home = new Set([homeRegionId, ...Object.keys(homeMix ?? {})]);
  const foreign = REGIONS.filter((r) => !home.has(r.id));
  return rng.weighted(foreign, (r) => r.weight);
}
