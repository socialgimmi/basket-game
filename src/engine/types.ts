/**
 * Data model of the game. Everything here is plain, JSON-serialisable data:
 * the whole GameState can be stored in IndexedDB or exported to a file as is.
 *
 * Extension points for later features (cups, several leagues, promotion):
 * - every fixture, match and stat line carries a `competitionId`;
 * - competitions are a list, with a `type` and their own team list;
 * - teams carry a `leagueId`, so several leagues can coexist.
 */

import type { RngState } from './rng';

// ---------------------------------------------------------------------------
// Players
// ---------------------------------------------------------------------------

/** Macro role: G = esterni (playmaker e guardie), F = ali (piccole e grandi), C = centri. */
export type Role = 'G' | 'F' | 'C';
export const ROLES: readonly Role[] = ['G', 'F', 'C'];

/**
 * Playing position (finer than Role). Internal ids are the usual English
 * abbreviations; Italian labels live in positions.ts:
 * PG playmaker, SG guardia, SF ala piccola, PF ala grande, C centro.
 */
export type Position = 'PG' | 'SG' | 'SF' | 'PF' | 'C';
export const POSITIONS: readonly Position[] = ['PG', 'SG', 'SF', 'PF', 'C'];

export type AttributeKey =
  // Fisici
  | 'speed' // velocità
  | 'athleticism' // atletismo / elevazione
  | 'stamina' // resistenza
  | 'strength' // forza
  // Tiro
  | 'finishing' // conclusione al ferro
  | 'post' // gioco in post basso
  | 'midRange' // tiro dalla media
  | 'threePoint' // tiro da tre
  | 'freeThrow' // tiri liberi
  // Regia
  | 'ballHandling' // palleggio
  | 'passing' // passaggio
  // Difesa
  | 'perimeterDef' // difesa sul perimetro
  | 'interiorDef' // difesa in area
  | 'steal' // recuperi
  | 'block' // stoppate
  | 'rebounding' // rimbalzi
  // Mentale
  | 'iq' // intelligenza cestistica / letture
  | 'composure'; // freddezza nei finali

export const ATTRIBUTE_KEYS: readonly AttributeKey[] = [
  'speed',
  'athleticism',
  'stamina',
  'strength',
  'finishing',
  'post',
  'midRange',
  'threePoint',
  'freeThrow',
  'ballHandling',
  'passing',
  'perimeterDef',
  'interiorDef',
  'steal',
  'block',
  'rebounding',
  'iq',
  'composure',
];

/** Attribute groups, for display. */
export const ATTRIBUTE_GROUPS: readonly { id: string; keys: readonly AttributeKey[] }[] = [
  { id: 'Fisico', keys: ['speed', 'athleticism', 'stamina', 'strength'] },
  { id: 'Tiro', keys: ['finishing', 'post', 'midRange', 'threePoint', 'freeThrow'] },
  { id: 'Regia', keys: ['ballHandling', 'passing'] },
  { id: 'Difesa', keys: ['perimeterDef', 'interiorDef', 'steal', 'block', 'rebounding'] },
  { id: 'Mentalità', keys: ['iq', 'composure'] },
];

/** All attributes are integers in 0-100. */
export type Attributes = Record<AttributeKey, number>;

export interface Contract {
  /** Yearly salary, in currency units. */
  salary: number;
  /** Last season covered by the contract (inclusive). */
  expiresSeason: number;
}

export interface Injury {
  type: string;
  /** Matches the player will still miss. */
  matchesRemaining: number;
}

/** Box-score counters shared by match lines and season totals. */
export interface BoxCounts {
  minutes: number;
  points: number;
  /** Field goals made / attempted (twos and threes). */
  fgm: number;
  fga: number;
  /** Three-pointers made / attempted. */
  tpm: number;
  tpa: number;
  /** Free throws made / attempted. */
  ftm: number;
  fta: number;
  /** Offensive and defensive rebounds. */
  oreb: number;
  dreb: number;
  assists: number;
  steals: number;
  blocks: number;
  turnovers: number;
  /** Personal fouls committed and drawn. */
  fouls: number;
  foulsDrawn: number;
  /** Point differential while on the court. */
  plusMinus: number;
}

export const BOX_KEYS: readonly (keyof BoxCounts)[] = [
  'minutes', 'points', 'fgm', 'fga', 'tpm', 'tpa', 'ftm', 'fta', 'oreb', 'dreb', 'assists', 'steals', 'blocks', 'turnovers', 'fouls', 'foulsDrawn', 'plusMinus',
];

/** One stat line per player, season, competition and team. */
export interface PlayerSeasonStats extends BoxCounts {
  season: number;
  competitionId: string;
  teamId: number;
  appearances: number;
  starts: number;
  /** Sum of the match "valutazione" (PIR); divide by appearances for the average. */
  ratingSum: number;
}

/** Snapshot taken at the end of each season, for the player's history page. */
export interface RatingSnapshot {
  season: number;
  age: number;
  ovr: number;
  teamId: number | null;
}

/** First team or youth academy ("Primavera"). */
export type SquadType = 'senior' | 'youth';

/** Training emphasis for youth players. */
export type TrainingFocus = 'bilanciato' | 'regia' | 'tiro' | 'difesa' | 'fisico' | 'lunghi';
export const TRAINING_FOCUSES: readonly TrainingFocus[] = ['bilanciato', 'regia', 'tiro', 'difesa', 'fisico', 'lunghi'];

export interface Loan {
  /** Club that owns the player and gets him back at the end of the loan. */
  fromTeamId: number;
  /** Last season of the loan (he returns when it ends). */
  untilSeason: number;
  /** Academy player sent out to play first-team football: he returns to the academy. */
  youth?: boolean;
}

export interface Player {
  id: number;
  firstName: string;
  lastName: string;
  /** Fictional nationality (see generator/regions.ts). */
  regionId: string;
  birthYear: number;
  /** Macro role (always the role of `position`). */
  role: Role;
  /** Natural playing position. */
  position: Position;
  /** Last NBA contract of a player who left the NBA (he accepted a lower salary in Europe). */
  exNba?: { salary: number; season: number; teamId: number };
  /** Height in centimetres. */
  height: number;
  /** Weight in kilograms. Height and weight change what he shows on the court (see ratings.ts, physicalBonus). */
  weight: number;
  /** Other positions he can play almost as well (0-2). */
  altPositions?: Position[];
  attrs: Attributes;
  /** Hidden: the OVR the player can reach at his peak. Never shown in the UI. */
  potential: number;
  /** Team id, or null for free agents. */
  teamId: number | null;
  contract: Contract;
  /** Market value, recomputed after rating changes. */
  value: number;
  /** 0-100, 100 = fully rested. */
  fitness: number;
  injury: Injury | null;
  /** Matches left to serve after a disqualification. */
  suspension: number;
  /** Unsportsmanlike fouls collected this season (2 = one-match ban). */
  yellowAccum: number;
  stats: PlayerSeasonStats[];
  history: RatingSnapshot[];
  retired: boolean;
  retiredSeason?: number;
  /** Season in which the player entered the game world (youth intake etc.). */
  joinedSeason: number;
  /** First team or youth academy. */
  squad: SquadType;
  /** Put on the transfer list by his club (cheaper, attracts offers). */
  transferListed?: boolean;
  /** Set while the player is on loan at `teamId`. */
  loan?: Loan | null;
  /** Youth players: training emphasis. */
  trainingFocus?: TrainingFocus;
  /** Career moves (transfers, loans, releases), oldest first. */
  moves?: PlayerMove[];
  /** National team appearances and points scored. */
  caps?: number;
  intlGoals?: number;
  /** Away with the national team at a mid-season tournament (not available). */
  intlAway?: boolean;
  /** Played a summer tournament: starts the next season a little tired. */
  intlTired?: boolean;
}

/** One line of a player's transfer history. */
export interface PlayerMove {
  season: number;
  fromTeamId: number | null;
  toTeamId: number | null;
  fee: number;
  /** 'start' = loan to toTeamId, 'end' = back from loan. */
  loan?: 'start' | 'end';
}

// ---------------------------------------------------------------------------
// Teams and tactics
// ---------------------------------------------------------------------------

/** Starting five ("quintetto"): which positions take the floor. See formations.ts. */
export type FormationId = 'classico' | 'treguardie' | 'doppioplay' | 'smallball' | 'jumbo' | 'duecentri';

export interface Tactics {
  formation: FormationId;
  /**
   * Starting five: one player id per slot (same order as the slots in
   * formations.ts), null if the slot is empty.
   */
  lineup: (number | null)[];
  /** Players of the rotation, in order of preference (12 on the game sheet). */
  bench: number[];
  /** If true the AI picks the lineup before each match (always on: the coach picks it). */
  autoLineup: boolean;
  /** Playing style used by the coach in the last match (his own, adapted to the squad). */
  style?: CoachStyle;
}

// ---------------------------------------------------------------------------
// Coaches
// ---------------------------------------------------------------------------

/** Playing styles: each one strengthens some team units and suits some player profiles. */
export type CoachStyle = 'equilibrato' | 'perimetro' | 'interno' | 'difensivo' | 'transizione' | 'pressing';
export const COACH_STYLES: readonly CoachStyle[] = ['equilibrato', 'perimetro', 'interno', 'difensivo', 'transizione', 'pressing'];

/**
 * Coach attributes (1-100): tattica (match effect), motivazione (match
 * effect), preparazione atletica (recovery, injuries), sviluppo giovani
 * (growth of young players), disciplina (cards), adattabilità (how much he
 * adapts formation and style to the squad instead of imposing his own).
 */
export type CoachAttributeKey = 'tactics' | 'motivation' | 'fitness' | 'youth' | 'discipline' | 'adaptability';
export const COACH_ATTRIBUTE_KEYS: readonly CoachAttributeKey[] = ['tactics', 'motivation', 'fitness', 'youth', 'discipline', 'adaptability'];

/** One season (or part of it) of a coach at a club. */
export interface CoachSpell {
  season: number;
  teamId: number;
  leagueId: string;
  /** Final league position (unknown for spells cut short). */
  position?: number;
  size?: number;
  /** League games managed and wins (stored as points: 1 per win). */
  played: number;
  points: number;
  /** Took over during the season. */
  midSeason?: boolean;
  /** Left during the season (sacked or moved). */
  left?: 'esonerato' | 'dimesso' | 'scadenza';
}

export interface Coach {
  id: number;
  firstName: string;
  lastName: string;
  regionId: string;
  birthYear: number;
  attrs: Record<CoachAttributeKey, number>;
  /** 0-100: how wanted he is (clubs, salary demands). */
  reputation: number;
  style: CoachStyle;
  /** Favourite formations (1-3), the first is his preferred one. */
  formations: FormationId[];
  /** Club, or null when free. */
  teamId: number | null;
  contract: Contract;
  retired: boolean;
  /** Caretaker from the youth staff, appointed after a sacking. */
  interim?: boolean;
  career: CoachSpell[];
  trophies: { season: number; name: string; teamId: number }[];
}

/** Income and expenses of one season, all positive numbers. */
export interface Ledger {
  tickets: number;
  /** European prize money (participation, results, rounds reached). */
  uefa: number;
  /** Financial fair play fines. */
  fines: number;
  seasonTickets: number;
  merch: number;
  tv: number;
  sponsor: number;
  prizes: number;
  transfersIn: number;
  loanIn: number;
  wages: number;
  maintenance: number;
  youth: number;
  training: number;
  interest: number;
  loanRepaid: number;
  investments: number;
  transfersOut: number;
  homeGames: number;
  /** Total spectators of the home games. */
  attendance: number;
  /** Coach wages, severance and compensation paid for coaches. */
  staff?: number;
  /** Compensation received for coaches who left. */
  staffIn?: number;
  /** National cup: gate receipts and prize money. */
  cup?: number;
  /** Owner's contribution (patron, main shareholder). */
  owner?: number;
}

export interface TeamFinances {
  /** Cash in hand: transfers are paid from here, income and wages flow in and out. */
  cash: number;
  /** Maximum total of yearly salaries allowed by the board. */
  wageBudget: number;
  /** Supporter base: drives attendance and merchandising. */
  fans: number;
  stadiumCapacity: number;
  /** Expansion under construction: extra seats available from `readySeason`. */
  stadiumExpansion: { seats: number; readySeason: number } | null;
  /** Average ticket price. */
  ticketPrice: number;
  /** Merchandising (club shops, online store): level 1-5. */
  merchLevel: number;
  /** Youth academy facilities: level 1-5. */
  youthLevel: number;
  /** Training centre (recovery, fewer injuries): level 1-5. */
  trainingLevel: number;
  /** Season-ticket price and holders for the current season. */
  seasonTicketPrice: number;
  seasonTicketHolders: number;
  /** Main sponsor contract and the offers on the table (off-season). */
  sponsor: SponsorDeal | null;
  sponsorOffers: SponsorDeal[];
  /** Bank loan being repaid. */
  bankLoan: BankLoan | null;
  /** Extra TV money for a recently relegated club. */
  parachute: number;
  ledger: Ledger;
  lastLedger: Ledger | null;
  /** TV rights of the current season (league distribution: equal share, merit, history). */
  tvDeal?: number;
  /** European income expected this season (for the board's budgets). */
  euroExpected?: number;
  /** Share of expected revenue the club gives to wages (board default 0.95 of operating margin). */
  wageShare?: number;
  /** Season-by-season accounts (most recent last). */
  years?: FinanceYear[];
}

/** Summary of one season's accounts. */
export interface FinanceYear {
  season: number;
  revenue: number;
  expenses: number;
  wages: number;
  transfersIn: number;
  transfersOut: number;
  cashEnd: number;
  /** Wages / operating revenue. */
  wageRatio: number;
  /** Fine paid for breaking the financial fair play rules (0 = none). */
  fine: number;
}

export interface SponsorDeal {
  name: string;
  /** Guaranteed money per season. */
  perSeason: number;
  /** Bonus if the club finishes at or above `bonusPosition`. */
  bonus: number;
  bonusPosition: number;
  /** Last season covered. */
  untilSeason: number;
}

export interface BankLoan {
  principal: number;
  /** Amount still to repay (principal). */
  remaining: number;
  /** Yearly interest rate on the remaining amount. */
  rate: number;
  /** Principal repaid at every matchday. */
  perDay: number;
}

/** Crest layout, drawn with the club colours. */
export type CrestPattern = 'plain' | 'stripes' | 'halves' | 'hoops' | 'sash' | 'cross';

export interface Team {
  id: number;
  name: string;
  city: string;
  abbrev: string;
  /** Primary and secondary colour (CSS). */
  colors: [string, string];
  leagueId: string;
  /** 0-100: drives budget and, for CPU teams, ambitions. */
  reputation: number;
  /** 1 = top club ... 4 = small club within its league at creation. */
  tier: number;
  crest: CrestPattern;
  /** Long-term reputation the club tends to return to. */
  baseReputation: number;
  /** Group within a league split in groups, else null. */
  group: string | null;
  /** Zone used to form the groups of a league split in groups. */
  zone?: 'N' | 'C' | 'S';
  /** NBA clubs: conference. */
  conference?: 'Est' | 'Ovest';
  /** Club owner's yearly contribution (most European basketball clubs live on it). */
  ownerFunding?: number;
  finances: TeamFinances;
  tactics: Tactics;
  /** Results of the last seasons (most recent last), for TV money, budgets and European seeding. */
  record?: TeamSeasonRecord[];
  /** First-team training plan. */
  training?: TeamTraining;
  /** Formation familiarity ("affiatamento"), 0-100 per formation used. */
  familiarity?: Partial<Record<FormationId, number>>;
  /** Youth scouting preferences. */
  scouting?: YouthScouting;
  /** Head coach (every club always has one, possibly a caretaker). */
  coachId?: number | null;
}

export type TrainingIntensity = 'bassa' | 'normale' | 'alta';
export type TeamTrainingFocus = 'bilanciato' | 'attacco' | 'difesa' | 'rimbalzi' | 'fisico' | 'tattica';
export const TRAINING_INTENSITIES: readonly TrainingIntensity[] = ['bassa', 'normale', 'alta'];
export const TEAM_TRAINING_FOCUSES: readonly TeamTrainingFocus[] = ['bilanciato', 'attacco', 'difesa', 'rimbalzi', 'fisico', 'tattica'];

export interface TeamTraining {
  intensity: TrainingIntensity;
  focus: TeamTrainingFocus;
}

export interface YouthScouting {
  /** Country scouted ('any' = everywhere, weighted to the home country). */
  regionId: string;
  /** Role looked for ('any' = all). */
  role: Role | 'any';
}

/**
 * How far a club went in a European competition: regular season / groups
 * ('lp'), play-in ('po'), first knockout round ('r16': eighth-finals or
 * top-16), quarter-finals / playoffs ('qf'), semi-finals ('sf'), final ('f').
 */
/** European stages: regular season / groups, play-in, eighth-finals, quarter-finals (playoffs), semi-finals, final. */
export type EuroStage = 'lp' | 'pi' | 'r16' | 'qf' | 'sf' | 'f';
export const EURO_STAGES: readonly EuroStage[] = ['lp', 'pi', 'r16', 'qf', 'sf', 'f'];

export interface TeamSeasonRecord {
  season: number;
  leagueId: string;
  level: number;
  position: number;
  size: number;
  /** European competition played and last stage reached ('w' = won). */
  euro?: { compId: string; stage: EuroStage | 'w'; points: number };
}

// ---------------------------------------------------------------------------
// Competitions, fixtures, matches
// ---------------------------------------------------------------------------

export type CompetitionType = 'league' | 'cup' | 'europe' | 'playoff';

export interface Competition {
  id: string;
  name: string;
  type: CompetitionType;
  season: number;
  teamIds: number[];
  /** National cups: country and first-round bracket (pairs; null = bye). */
  country?: string;
  bracket?: (number | null)[];
  /** Groups of a group phase (European cups): team ids per group. */
  groups?: number[][];
  /** Playoffs: league whose title / promotion they decide. */
  leagueId?: string;
}

export interface Fixture {
  id: number;
  competitionId: string;
  season: number;
  /** 1-based round ("giornata") of its competition. */
  round: number;
  /** Global matchday shared by all leagues (x.5 = midweek, European nights). */
  day: number;
  homeId: number;
  awayId: number;
  /** Set once the game is played (overtime periods played, if any). */
  result: { homeScore: number; awayScore: number; ot?: number } | null;
  /** European competitions: phase ('lp' = regular season / groups) and knockout series. */
  stage?: EuroStage;
  /** Knockout series: 0-based index of the series in its stage, and game number (1, 2, 3...). */
  tie?: number;
  leg?: number;
  /** Group of a group phase (0-based). */
  group?: number;
  /** Neutral venue (Final Four, cup finals). */
  neutral?: boolean;
  /** Unused in basketball (no shoot-outs): kept for the shared bracket helpers. */
  shootout?: [number, number];
  /** National cups and playoffs: round index (0 = first round). */
  cupRound?: number;
}

/**
 * Play-by-play events: baskets (2 or 3 points, with the assist), free-throw
 * trips, big plays (blocks, steals), foul-outs, injuries, ejections and the
 * end of each period.
 */
export type MatchEventType = 'basket' | 'freeThrows' | 'block' | 'steal' | 'foulOut' | 'ejection' | 'injury' | 'period';

export interface MatchEvent {
  /** Seconds elapsed since tip-off (overtime periods follow the 40 minutes). */
  time: number;
  /** Period: 1-4, 5 = first overtime... */
  period: number;
  type: MatchEventType;
  teamId: number;
  playerId: number;
  /** Assist for baskets, the player stopped for blocks and steals. */
  otherPlayerId?: number;
  /** Points of the event (2 or 3 for baskets, free throws made). */
  points?: number;
  /** Free throws attempted (freeThrows events); and-one baskets. */
  attempts?: number;
  andOne?: boolean;
  /** Score after the event [home, away] (useful for the replay). */
  score?: [number, number];
  /** Injuries: type and matches missed. */
  injury?: Injury;
}

export interface TeamMatchStats extends Omit<BoxCounts, 'minutes' | 'plusMinus' | 'foulsDrawn'> {
  /** Points per period. */
  periods: number[];
  /** Possessions played (about 70-75 in a European game). */
  possessions: number;
  /** Biggest lead during the game. */
  biggestLead: number;
}

export interface PlayerMatchLine extends BoxCounts {
  playerId: number;
  teamId: number;
  /** Role of the slot he started in (or of his position for bench players). */
  role: Role;
  /** Position of that slot. */
  pos?: Position;
  started: boolean;
  /** Match "valutazione" (PIR, Performance Index Rating). */
  rating: number;
  /** Fouled out (5 fouls). */
  fouledOut?: boolean;
}

export interface MatchResult {
  fixtureId: number;
  competitionId: string;
  season: number;
  round: number;
  homeId: number;
  awayId: number;
  homeScore: number;
  awayScore: number;
  /** Overtime periods played. */
  ot: number;
  events: MatchEvent[];
  home: TeamMatchStats;
  away: TeamMatchStats;
  players: PlayerMatchLine[];
}

export interface StandingRow {
  teamId: number;
  played: number;
  won: number;
  lost: number;
  pointsFor: number;
  pointsAgainst: number;
  /** Table points: 2 per win (European leagues). */
  points: number;
  /** Last results, most recent last. */
  form: ('W' | 'L')[];
}

// ---------------------------------------------------------------------------
// History and save
// ---------------------------------------------------------------------------

/** Leader of a statistic: total and games played (averages are shown). */
export interface StatLeader {
  playerId: number;
  teamId: number;
  /** Total points (topScorer) or total of the stat. */
  goals: number;
  games: number;
}

export interface SeasonAwards {
  /** Champion: winner of the playoffs (or first of the table where there are none). */
  championId: number;
  /** First of the regular season. */
  regularSeasonId?: number;
  /** Best scorer by points per game (stored as total points + games). */
  topScorer: StatLeader | null;
  /** MVP: best average "valutazione" (PIR). */
  bestPlayer: { playerId: number; teamId: number } | null;
  /** Finals MVP (best PIR of the champion in the final series). */
  finalsMvp?: { playerId: number; teamId: number } | null;
}

export interface PlayoffTie {
  round: string;
  homeId: number;
  awayId: number;
  /** Scores of each game [first team, second team], from the first team's point of view. */
  legs: [number, number][];
  winnerId: number;
  note?: string;
}

export interface PlayoffRecord {
  name: string;
  leagueId: string;
  ties: PlayoffTie[];
  winnerId: number;
  /** What the winner gets (promotion, staying up...). */
  outcome: string;
}

export interface SeasonSummary {
  season: number;
  competitionId: string;
  leagueId: string;
  awards: SeasonAwards;
  table: StandingRow[];
  userTeamId: number;
  promoted: number[];
  relegated: number[];
  playoffs: PlayoffRecord[];
}

export interface TransferRecord {
  season: number;
  playerId: number;
  fromTeamId: number | null;
  toTeamId: number | null;
  fee: number;
  /** A loan (toTeamId borrows the player from fromTeamId), or its end. */
  loan?: 'start' | 'end';
}

export type OfferKind = 'transfer' | 'loan' | 'renewal' | 'free';
export type OfferStatus = 'pending' | 'countered' | 'accepted' | 'rejected' | 'expired' | 'withdrawn';

/**
 * A transfer negotiation. `buyerId` wants `playerId`, owned by `sellerId`.
 * Offers involving the user (as buyer or seller) are kept for the inbox;
 * CPU-to-CPU deals are concluded immediately and not stored here.
 */
export interface TransferOffer {
  id: number;
  season: number;
  kind: OfferKind;
  playerId: number;
  buyerId: number;
  sellerId: number;
  fee: number;
  /** Yearly salary offered to the player (transfers). */
  salary: number;
  status: OfferStatus;
  /** Price asked back by the other side. */
  counterFee?: number;
  /** A CPU club offering one of its players to the user. */
  proposal?: boolean;
  /** Market "day" counter when it was made; pending offers expire after a few. */
  day: number;
  /** Short explanation shown in the inbox (why rejected, etc.). */
  note?: string;
  /** Contract length proposed (transfers and renewals). */
  years?: number;
  /** Hidden: the other side's walk-away price (minimum to sell, maximum to buy). */
  reserve?: number;
  /** Hidden: the player's minimum acceptable salary. */
  salaryReserve?: number;
  /** Salary the player currently asks (shown). */
  salaryAsk?: number;
  /** Hidden: how many more rounds of haggling they accept. */
  patience?: number;
  /** Rounds of negotiation so far. */
  rounds?: number;
}

export type SeasonPhase = 'regular' | 'seasonOver' | 'offseason';

export type NewsKind = 'award' | 'retirement' | 'transfer' | 'contract' | 'youth' | 'progression' | 'info' | 'finance' | 'offer' | 'coach';

/** A line of the club news feed (end of season summary, market moves...). */
export interface NewsItem {
  season: number;
  kind: NewsKind;
  text: string;
  /** Teams and players involved (used to filter and link). */
  teamIds?: number[];
  playerIds?: number[];
}

export interface GameMeta {
  /** Save format version, for future migrations. */
  version: number;
  saveId: string;
  saveName: string;
  managerName: string;
  userTeamId: number;
  seed: string;
  season: number;
  phase: SeasonPhase;
  /** Market days elapsed (rounds in the season, market days in the off-season). */
  marketDay: number;
  createdAt: number;
  updatedAt: number;
  /**
   * Incremented on every save. Several browser tabs can play the same save:
   * a tab whose copy is older than the stored revision reloads it first.
   */
  revision?: number;
}

export interface GameState {
  meta: GameMeta;
  rngState: RngState;
  teams: Team[];
  players: Record<number, Player>;
  nextPlayerId: number;
  competitions: Competition[];
  fixtures: Fixture[];
  /** Results of the current season, keyed by fixture id. */
  results: Record<number, MatchResult>;
  history: SeasonSummary[];
  transfers: TransferRecord[];
  news: NewsItem[];
  offers: TransferOffer[];
  nextOfferId: number;
  /** Players the user is following. */
  shortlist: number[];
  /** Past European competitions (most recent last). */
  europe: EuroSummary[];
  /** National teams, their matches and tournaments. */
  intl: IntlState;
  /** Coaches (employed, free and retired). */
  coaches: Record<number, Coach>;
  nextCoachId: number;
  /** Past national cups (most recent last). */
  cups: CupSummary[];
  /** NBA: archive of the simulated seasons. */
  nba: NbaState;
  /** End-of-season reviews (most recent last). */
  reviews: SeasonReview[];
  /** Trophies won by the user's club waiting to be celebrated in the UI. */
  celebrations: Celebration[];
}

/** Final record of one national cup. */
export interface CupSummary {
  season: number;
  compId: string;
  country: string;
  name: string;
  winnerId: number;
  runnerUpId: number;
  /** Ties from the first round to the final. */
  ties: PlayoffTie[];
  topScorer: StatLeader | null;
}

/** A trophy to celebrate (user's club). */
export interface Celebration {
  id: number;
  season: number;
  kind: 'league' | 'cup' | 'europe';
  name: string;
  teamId: number;
  /** Already shown to the user. */
  shown?: boolean;
}

/** End-of-season review: every winner and the user's season. */
export interface SeasonReview {
  season: number;
  leagues: { leagueId: string; competitionId: string; name: string; championId: number; runnerUpId: number | null; topScorer: SeasonAwards['topScorer'] }[];
  cups: { compId: string; name: string; winnerId: number; runnerUpId: number }[];
  europe: { compId: string; name: string; winnerId: number; runnerUpId: number }[];
  intl: { id: string; name: string; winnerId: string; runnerUpId: string }[];
  user: {
    teamId: number;
    competitionId: string;
    leagueName: string;
    position: number;
    size: number;
    won: number;
    lost: number;
    pointsFor: number;
    pointsAgainst: number;
    points: number;
    outcome: string;
    /** Playoff run ("Campione d'Italia", "Semifinale"...). */
    playoff: string | null;
    cup: string | null;
    europe: string | null;
    trophies: string[];
    topScorer: { playerId: number; goals: number; games: number } | null;
    bestPlayer: { playerId: number; rating: number } | null;
    coachId: number | null;
    revenue: number;
    expenses: number;
    cashEnd: number;
    arrivals: number;
    departures: number;
  };
}

/** Final record of one European competition. */
export interface EuroSummary {
  season: number;
  compId: string;
  winnerId: number;
  runnerUpId: number;
  /** Regular-season / group tables. */
  table: StandingRow[];
  groups?: StandingRow[][];
  /** Knockout series, in bracket order (play-in, eighth-finals, quarters, semis, final). */
  ties: PlayoffTie[];
  topScorer: StatLeader | null;
  /** Final Four MVP. */
  finalMvp?: { playerId: number; teamId: number } | null;
}

// ---------------------------------------------------------------------------
// National teams (CPU only)
// ---------------------------------------------------------------------------

export interface IntlMatch {
  id: number;
  /** 'friendly', qualifiers ('wcq', 'eurq') or a tournament id ('wc', 'euro', 'copa', 'afcon'). */
  compId: string;
  season: number;
  /** Group label for group matches; knockout stage name otherwise ('QF', 'SF', 'F'...). */
  stage: string;
  homeId: string;
  awayId: string;
  homeGoals: number;
  awayGoals: number;
  /** Overtime periods played. */
  ot?: number;
  neutral?: boolean;
  /** Best scorers of each side: [player id, points]. */
  homeScorers: [number, number][];
  awayScorers: [number, number][];
}

export interface IntlTournament {
  id: string;
  season: number;
  name: string;
  hostId: string;
  groups: { name: string; teams: string[] }[];
  winnerId: string;
  runnerUpId: string;
  topScorer: { playerId: number; nationId: string; goals: number; games?: number } | null;
}

export interface NationState {
  id: string;
  /** Elo-like strength rating, updated after every match. */
  elo: number;
  /** Players of the last call-up. */
  squad: number[];
  titles: { compId: string; season: number }[];
}

export interface IntlState {
  nations: Record<string, NationState>;
  /** Matches of the current and previous season. */
  matches: IntlMatch[];
  tournaments: IntlTournament[];
  /** Qualifying groups (current and previous season). */
  qualifiers: { compId: string; season: number; groups: { name: string; teams: string[] }[] }[];
  nextMatchId: number;
}

// ---------------------------------------------------------------------------
// NBA (CPU only)
// ---------------------------------------------------------------------------

export interface NbaStandingRow {
  teamId: number;
  won: number;
  lost: number;
  conference: 'Est' | 'Ovest';
}

export interface NbaSeasonRecord {
  season: number;
  standings: NbaStandingRow[];
  /** Playoff series: [higher seed, lower seed, wins of each, round 1-4]. */
  series: { a: number; b: number; winsA: number; winsB: number; round: number }[];
  championId: number;
  runnerUpId: number;
  /** Best player of the season (highest OVR of the champion's rivals included). */
  mvpId: number | null;
}

export interface NbaState {
  history: NbaSeasonRecord[];
}
