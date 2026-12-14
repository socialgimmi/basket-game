/**
 * League definitions, playoff formats and promotion/relegation rules of the
 * European basketball leagues in the game.
 *
 * League names are generic descriptions of the divisions (no sponsor names).
 * Every number that shapes a league (strength, reputation, economy) lives in
 * this file, next to the rules.
 */

export interface PlayoffFormat {
  /** Clubs qualified from the regular season (seeded by position). */
  teams: number;
  /** Best-of-N of each round: quarter-finals, semi-finals, final. */
  bestOf: number[];
  /** Play-in for places 7-10 (7v8: winner seed 7; 9v10: loser out; loser 7v8 v winner 9v10 for seed 8). */
  playIn?: boolean;
  /** First position of the playoff seeds (2 when the first place is promoted directly). */
  from?: number;
  /** What the winner gets: the title or a promotion. */
  prize: 'titolo' | 'promozione';
  name: string;
}

export interface LeagueDef {
  id: string;
  name: string;
  /** Short label for tables and chips. */
  short: string;
  /** Country (region id). */
  country: string;
  /** Italian adjective for titles ("Campione d'Italia"). */
  titleOf: string;
  /** 1 = top flight. */
  level: number;
  /** Teams per group. */
  teams: number;
  /** Number of parallel groups. */
  groups: number;
  /** Times each pair meets (2 = home and away, 4 = Lithuanian format). */
  cycles: number;
  /** Average starting-five OVR of the weakest and strongest club at creation. */
  strength: [number, number];
  /** Reputation (0-100) of the smallest and biggest club at creation. */
  reputation: [number, number];
  /**
   * Economic weight of the league (1 = Serie A). TV money, tickets, sponsors,
   * prizes and costs scale with it; wages and values follow it too (with a
   * softer curve, see ECONOMY in config.ts).
   */
  econ: number;
  /** Share of players from the home country. */
  homeShare: number;
  /** Multinational leagues: nationalities of the "home" players and their weights. */
  homeMix?: Record<string, number>;
  /** Playoffs at the end of the regular season (title or promotion). */
  playoff?: PlayoffFormat;
}

export const LEAGUES: readonly LeagueDef[] = [
  {
    id: 'it1', name: 'Serie A', short: 'ITA 1', country: 'it', titleOf: "d'Italia", level: 1, teams: 16, groups: 1, cycles: 2,
    strength: [66, 80], reputation: [50, 88], econ: 1, homeShare: 0.45,
    playoff: { teams: 8, bestOf: [5, 5, 7], prize: 'titolo', name: 'Playoff scudetto' },
  },
  {
    id: 'it2', name: 'Serie A2', short: 'ITA 2', country: 'it', titleOf: 'di Serie A2', level: 2, teams: 20, groups: 1, cycles: 2,
    strength: [57, 66], reputation: [26, 50], econ: 0.3, homeShare: 0.75,
    playoff: { teams: 8, from: 2, bestOf: [5, 5, 5], prize: 'promozione', name: 'Playoff promozione' },
  },
  {
    id: 'it3', name: 'Serie B Nazionale', short: 'ITA 3', country: 'it', titleOf: 'di Serie B Nazionale', level: 3, teams: 18, groups: 1, cycles: 2,
    strength: [50, 58], reputation: [14, 30], econ: 0.1, homeShare: 0.9,
    playoff: { teams: 8, from: 2, bestOf: [3, 3, 5], prize: 'promozione', name: 'Playoff promozione B' },
  },
  {
    id: 'es1', name: 'Liga ACB', short: 'ESP 1', country: 'es', titleOf: 'di Spagna', level: 1, teams: 18, groups: 1, cycles: 2,
    strength: [67, 84], reputation: [52, 97], econ: 1.25, homeShare: 0.4,
    playoff: { teams: 8, bestOf: [3, 5, 5], prize: 'titolo', name: 'Playoff ACB' },
  },
  {
    id: 'es2', name: 'Primera FEB', short: 'ESP 2', country: 'es', titleOf: 'della Primera FEB', level: 2, teams: 18, groups: 1, cycles: 2,
    strength: [57, 66], reputation: [26, 48], econ: 0.3, homeShare: 0.65,
    playoff: { teams: 8, from: 2, bestOf: [3, 3, 3], prize: 'promozione', name: 'Playoff de ascenso' },
  },
  {
    id: 'fr1', name: 'Élite', short: 'FRA 1', country: 'fr', titleOf: 'di Francia', level: 1, teams: 16, groups: 1, cycles: 2,
    strength: [64, 80], reputation: [44, 86], econ: 0.8, homeShare: 0.5,
    playoff: { teams: 8, bestOf: [3, 5, 5], prize: 'titolo', name: 'Playoff Élite' },
  },
  {
    id: 'fr2', name: 'Élite 2', short: 'FRA 2', country: 'fr', titleOf: "dell'Élite 2", level: 2, teams: 18, groups: 1, cycles: 2,
    strength: [56, 64], reputation: [24, 44], econ: 0.22, homeShare: 0.65,
    playoff: { teams: 8, from: 2, bestOf: [3, 3, 3], prize: 'promozione', name: 'Playoff Élite 2' },
  },
  {
    id: 'de1', name: 'Bundesliga', short: 'GER 1', country: 'de', titleOf: 'di Germania', level: 1, teams: 18, groups: 1, cycles: 2,
    strength: [63, 80], reputation: [42, 86], econ: 0.9, homeShare: 0.4,
    playoff: { teams: 8, playIn: true, bestOf: [5, 5, 5], prize: 'titolo', name: 'Playoff Bundesliga' },
  },
  {
    id: 'de2', name: 'ProA', short: 'GER 2', country: 'de', titleOf: 'della ProA', level: 2, teams: 18, groups: 1, cycles: 2,
    strength: [56, 64], reputation: [24, 44], econ: 0.22, homeShare: 0.55,
    playoff: { teams: 8, from: 2, bestOf: [3, 3, 3], prize: 'promozione', name: 'Playoff ProA' },
  },
  {
    id: 'tr1', name: 'Super Lig', short: 'TUR 1', country: 'tr', titleOf: 'di Turchia', level: 1, teams: 16, groups: 1, cycles: 2,
    strength: [63, 83], reputation: [44, 94], econ: 1.05, homeShare: 0.4,
    playoff: { teams: 8, bestOf: [3, 5, 7], prize: 'titolo', name: 'Playoff Super Lig' },
  },
  {
    id: 'tr2', name: 'TBL', short: 'TUR 2', country: 'tr', titleOf: 'della TBL', level: 2, teams: 16, groups: 1, cycles: 2,
    strength: [55, 64], reputation: [22, 42], econ: 0.25, homeShare: 0.7,
    playoff: { teams: 8, from: 2, bestOf: [3, 3, 3], prize: 'promozione', name: 'Playoff TBL' },
  },
  {
    id: 'gr1', name: 'Basket League', short: 'GRE 1', country: 'gr', titleOf: 'di Grecia', level: 1, teams: 12, groups: 1, cycles: 2,
    strength: [60, 83], reputation: [38, 94], econ: 0.75, homeShare: 0.5,
    playoff: { teams: 8, bestOf: [3, 5, 5], prize: 'titolo', name: 'Playoff Basket League' },
  },
  {
    id: 'gr2', name: 'Elite League', short: 'GRE 2', country: 'gr', titleOf: "dell'Elite League", level: 2, teams: 12, groups: 1, cycles: 2,
    strength: [52, 60], reputation: [18, 36], econ: 0.12, homeShare: 0.85,
    playoff: { teams: 8, bestOf: [3, 3, 3], prize: 'promozione', name: 'Playoff Elite League' },
  },
  {
    id: 'lt1', name: 'LKL', short: 'LTU 1', country: 'lt', titleOf: 'di Lituania', level: 1, teams: 10, groups: 1, cycles: 4,
    strength: [59, 80], reputation: [36, 86], econ: 0.45, homeShare: 0.6,
    playoff: { teams: 8, bestOf: [3, 5, 5], prize: 'titolo', name: 'Playoff LKL' },
  },
  {
    id: 'lt2', name: 'NKL', short: 'LTU 2', country: 'lt', titleOf: 'della NKL', level: 2, teams: 12, groups: 1, cycles: 2,
    strength: [50, 58], reputation: [14, 30], econ: 0.08, homeShare: 0.9,
    playoff: { teams: 8, bestOf: [3, 3, 3], prize: 'promozione', name: 'Playoff NKL' },
  },
  {
    id: 'rs1', name: 'Lega Adriatica', short: 'ADR 1', country: 'rs', titleOf: 'della Lega Adriatica', level: 1, teams: 16, groups: 1, cycles: 2,
    strength: [61, 82], reputation: [40, 90], econ: 0.6, homeShare: 0.7,
    homeMix: { rs: 0.4, hr: 0.15, si: 0.12, me: 0.13, ba: 0.12, mk: 0.08 },
    playoff: { teams: 8, bestOf: [3, 3, 5], prize: 'titolo', name: 'Playoff Lega Adriatica' },
  },
  {
    id: 'rs2', name: 'Lega Adriatica 2', short: 'ADR 2', country: 'rs', titleOf: 'della Lega Adriatica 2', level: 2, teams: 14, groups: 1, cycles: 2,
    strength: [53, 61], reputation: [18, 36], econ: 0.12, homeShare: 0.85,
    homeMix: { rs: 0.35, hr: 0.15, si: 0.14, me: 0.12, ba: 0.14, mk: 0.1 },
    playoff: { teams: 8, bestOf: [3, 3, 3], prize: 'promozione', name: 'Playoff Lega Adriatica 2' },
  },
];

/**
 * The North American professional league: 30 clubs in two conferences,
 * controlled by the CPU only (not playable). Its season is simulated in
 * summary (results, standings, playoffs: see nba/nba.ts), and its clubs
 * trade players with the European ones every summer. Not part of LEAGUES:
 * it has no fixtures in the European calendar, no cups and no promotion.
 */
export const NBA_LEAGUE: LeagueDef = {
  id: 'nba', name: 'NBA', short: 'NBA', country: 'us', titleOf: 'NBA', level: 0, teams: 30, groups: 1, cycles: 2,
  strength: [81, 89], reputation: [90, 99], econ: 7, homeShare: 0.72,
};

export const NBA_ID = NBA_LEAGUE.id;

/** True for the NBA (CPU-only league outside the European calendar). */
export function isNbaLeague(leagueId: string | null | undefined): boolean {
  return leagueId === NBA_ID;
}

/** Clubs of the European leagues (everyone but the NBA). */
export function europeanTeams<T extends { leagueId: string }>(teams: readonly T[]): T[] {
  return teams.filter((t) => !isNbaLeague(t.leagueId));
}

export const LEAGUE_BY_ID: Record<string, LeagueDef> = Object.fromEntries([...LEAGUES, NBA_LEAGUE].map((l) => [l.id, l]));

/** Group labels for leagues split in groups. */
export const GROUP_LABELS = ['A', 'B', 'C', 'D'];

/** Competition id of a league (and group). */
export function competitionIdOf(leagueId: string, group?: string | null): string {
  return group ? `${leagueId}-${group}` : leagueId;
}

/** League id of a competition id (also for playoff competitions, "it1-po"). */
export function leagueOfCompetition(competitionId: string): string {
  return competitionId.split('-')[0];
}

/** Rounds of a league's regular season. */
export function leagueRounds(l: LeagueDef): number {
  return (l.teams - 1) * l.cycles;
}

/**
 * Global matchdays of the regular season, shared by every league: rounds are
 * spread over them (a league with fewer rounds has some free days). The
 * European competitions play on the midweek days in between (x.5).
 */
export const SEASON_DAYS = 40;

/** First global day of the domestic playoffs (after the European Final Four). */
export const PLAYOFF_START_DAY = 44;

/** Global matchday of a league round: rounds are spread evenly over the season. */
export function dayOfRound(l: LeagueDef, round: number): number {
  const R = leagueRounds(l);
  if (R <= 1) return 1;
  return Math.round(1 + ((round - 1) * (SEASON_DAYS - 1)) / (R - 1));
}

// ---------------------------------------------------------------------------
// Promotion and relegation
// ---------------------------------------------------------------------------

export interface MovementRule {
  upper: string;
  lower: string;
  /** Bottom N of the upper league go down directly. */
  relegateDirect: number;
  /** Top N of the lower league go up directly. */
  promoteDirect: number;
  /** The winner of the lower league's playoffs goes up too. */
  playoffPromotes: boolean;
}

/**
 * Real-world formats (simplified). The lowest simulated division of each
 * country has no relegation: the leagues below it are not part of the game.
 * Greece, Lithuania and the Lega Adriatica send down one club and promote
 * the winner of the second division's playoffs.
 */
export const MOVEMENTS: readonly MovementRule[] = [
  { upper: 'it1', lower: 'it2', relegateDirect: 2, promoteDirect: 1, playoffPromotes: true },
  { upper: 'it2', lower: 'it3', relegateDirect: 2, promoteDirect: 1, playoffPromotes: true },
  { upper: 'es1', lower: 'es2', relegateDirect: 2, promoteDirect: 1, playoffPromotes: true },
  { upper: 'fr1', lower: 'fr2', relegateDirect: 2, promoteDirect: 1, playoffPromotes: true },
  { upper: 'de1', lower: 'de2', relegateDirect: 2, promoteDirect: 1, playoffPromotes: true },
  { upper: 'tr1', lower: 'tr2', relegateDirect: 2, promoteDirect: 1, playoffPromotes: true },
  { upper: 'gr1', lower: 'gr2', relegateDirect: 1, promoteDirect: 0, playoffPromotes: true },
  { upper: 'lt1', lower: 'lt2', relegateDirect: 1, promoteDirect: 0, playoffPromotes: true },
  { upper: 'rs1', lower: 'rs2', relegateDirect: 1, promoteDirect: 0, playoffPromotes: true },
];

export type Zone = 'promotion' | 'playoff' | 'playin' | 'playout' | 'relegation' | null;

/** Table zone of each position (1-based) of a league, for colouring tables. */
export function zonesOf(leagueId: string): (pos: number, size: number) => Zone {
  const down = MOVEMENTS.find((m) => m.upper === leagueId);
  const up = MOVEMENTS.find((m) => m.lower === leagueId);
  const po = LEAGUE_BY_ID[leagueId]?.playoff;
  return (pos, size) => {
    if (up && pos <= up.promoteDirect) return 'promotion';
    if (po) {
      const from = po.from ?? 1;
      const direct = from + po.teams - 1 - (po.playIn ? 2 : 0);
      if (pos >= from && pos <= direct) return 'playoff';
      if (po.playIn && pos > direct && pos <= direct + 4) return 'playin';
    }
    if (down && pos > size - down.relegateDirect) return 'relegation';
    return null;
  };
}
