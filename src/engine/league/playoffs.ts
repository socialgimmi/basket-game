/**
 * Domestic playoffs: after the regular season the best clubs of every league
 * play best-of-N series (quarter-finals 1v8, 4v5, 2v7, 3v6, then semi-finals
 * and final) for the title, or for promotion in the second divisions. Some
 * leagues first play a play-in for places 7 and 8.
 *
 * Series games are created one at a time, on consecutive whole-number days
 * after the regular season: game N of every series of a round is played on
 * the same day.
 *
 * These functions MUTATE the state they receive.
 */

import { EUROPE, FINANCE } from '../config';
import { attendance } from '../finance/finance';
import { LEAGUE_BY_ID, LEAGUES, PLAYOFF_START_DAY, type LeagueDef } from '../leagues/leagues';
import type { Competition, Fixture, GameState, PlayoffRecord, PlayoffTie } from '../types';
import { nextGameSides, seriesStatus, type SeriesStatus } from './series';
import { computeStandings } from './standings';

/** Competition id of a league's playoffs. */
export function playoffCompId(leagueId: string): string {
  return `${leagueId}-po`;
}

export function isPlayoffComp(competitionId: string): boolean {
  return competitionId.endsWith('-po');
}

/** Name of a playoff round (round 0 is the play-in). */
export function playoffRoundName(round: number): string {
  return ['Play-in', 'Quarti di finale', 'Semifinali', 'Finale'][round] ?? `Turno ${round}`;
}

/** Pairings of the quarter-finals by seed index (0-based): 1v8, 4v5, 2v7, 3v6. */
const QF_PAIRS: [number, number][] = [
  [0, 7],
  [3, 4],
  [1, 6],
  [2, 5],
];

function compFixtures(state: GameState, compId: string): Fixture[] {
  return state.fixtures.filter((f) => f.competitionId === compId && f.season === state.meta.season);
}

function regularSeasonOver(state: GameState, leagueId: string): boolean {
  let any = false;
  for (const f of state.fixtures) {
    if (f.season !== state.meta.season || f.competitionId !== leagueId) continue;
    any = true;
    if (!f.result) return false;
  }
  return any;
}

/** Final table of the regular season. */
function table(state: GameState, leagueId: string): number[] {
  return computeStandings(state.teams, state.fixtures, leagueId, state.meta.season).map((r) => r.teamId);
}

/** Creates the playoff competition of a league (seeds from the final table). */
function createPlayoffs(state: GameState, league: LeagueDef): Competition {
  const po = league.playoff!;
  const order = table(state, league.id);
  const from = (po.from ?? 1) - 1;
  const n = po.teams + (po.playIn ? 2 : 0);
  const comp: Competition = {
    id: playoffCompId(league.id),
    name: po.name,
    type: 'playoff',
    season: state.meta.season,
    teamIds: order.slice(from, from + n),
    leagueId: league.id,
  };
  state.competitions.push(comp);
  return comp;
}

interface PlayInStatus {
  /** Seeds 7 and 8 once decided. */
  seeds: [number | null, number | null];
  games: { a: number; b: number; status: SeriesStatus; tie: number }[];
}

function playIn(comp: Competition, fixtures: Fixture[]): PlayInStatus {
  const t = comp.teamIds;
  const games = fixtures.filter((f) => f.cupRound === 0);
  const g = (tie: number, a: number, b: number) => ({ a, b, tie, status: seriesStatus(games.filter((f) => f.tie === tie), a, b, 1) });
  const g0 = g(0, t[6], t[7]);
  const g1 = g(1, t[8], t[9]);
  const list = [g0, g1];
  let seed8: number | null = null;
  if (g0.status.loser !== null && g1.status.winner !== null) {
    const g2 = g(2, g0.status.loser, g1.status.winner);
    list.push(g2);
    seed8 = g2.status.winner;
  }
  return { seeds: [g0.status.winner, seed8], games: list };
}

/** Seeds of the bracket (8 clubs), or null while the play-in is being played. */
function bracketSeeds(comp: Competition, fixtures: Fixture[], league: LeagueDef): number[] | null {
  if (!league.playoff?.playIn) return comp.teamIds.slice(0, league.playoff?.teams ?? 8);
  const pi = playIn(comp, fixtures);
  if (pi.seeds[0] === null || pi.seeds[1] === null) return null;
  return [...comp.teamIds.slice(0, 6), pi.seeds[0], pi.seeds[1]];
}

function seedIndex(seeds: number[], id: number): number {
  const i = seeds.indexOf(id);
  return i < 0 ? 99 : i;
}

/** Orders a pair so that the better seed comes first. */
function bySeed(seeds: number[], x: number, y: number): [number, number] {
  return seedIndex(seeds, x) <= seedIndex(seeds, y) ? [x, y] : [y, x];
}

export interface PlayoffSeries {
  round: number;
  tie: number;
  status: SeriesStatus;
  /** Games of the series, in order. */
  games: Fixture[];
}

/** Every series of a league's playoffs this season (play-in games included as round 0), for the UI and the engine. */
export function playoffSeries(state: GameState, leagueId: string): PlayoffSeries[] {
  const league = LEAGUE_BY_ID[leagueId];
  const comp = state.competitions.find((c) => c.id === playoffCompId(leagueId) && c.season === state.meta.season);
  if (!league?.playoff || !comp) return [];
  return seriesOf(comp, compFixtures(state, comp.id), league);
}

function seriesOf(comp: Competition, fixtures: Fixture[], league: LeagueDef): PlayoffSeries[] {
  const po = league.playoff!;
  const out: PlayoffSeries[] = [];
  const gamesOf = (round: number, tie: number) => fixtures.filter((f) => f.cupRound === round && f.tie === tie).sort((x, y) => (x.leg ?? 0) - (y.leg ?? 0));
  if (po.playIn) {
    for (const g of playIn(comp, fixtures).games) out.push({ round: 0, tie: g.tie, status: g.status, games: gamesOf(0, g.tie) });
  }
  const seeds = bracketSeeds(comp, fixtures, league);
  if (!seeds) return out;
  let pairs: [number, number][] = QF_PAIRS.map(([i, j]) => [seeds[i], seeds[j]]);
  for (let round = 1; round <= po.bestOf.length; round++) {
    const bestOf = po.bestOf[round - 1];
    const winners: (number | null)[] = [];
    pairs.forEach(([a, b], tie) => {
      const status = seriesStatus(gamesOf(round, tie), a, b, bestOf);
      out.push({ round, tie, status, games: gamesOf(round, tie) });
      winners.push(status.winner);
    });
    if (winners.some((w) => w === null) || winners.length < 2) break;
    const next: [number, number][] = [];
    for (let i = 0; i < winners.length; i += 2) next.push(bySeed(seeds, winners[i]!, winners[i + 1]!));
    pairs = next;
  }
  return out;
}

/** Plan of the round that is being played (series still open), or null if the playoffs are over. */
function currentRound(series: PlayoffSeries[]): PlayoffSeries[] {
  const open = series.filter((s) => s.status.winner === null);
  if (!open.length) return [];
  const round = Math.min(...open.map((s) => s.round));
  return open.filter((s) => s.round === round);
}

/** Winner of a league's playoffs (null while they are being played or if there are none). */
export function playoffWinner(state: GameState, leagueId: string, season = state.meta.season): number | null {
  const league = LEAGUE_BY_ID[leagueId];
  if (!league?.playoff) return null;
  const comp = state.competitions.find((c) => c.id === playoffCompId(leagueId) && c.season === season);
  if (!comp) return null;
  const series = seriesOf(comp, state.fixtures.filter((f) => f.competitionId === comp.id && f.season === season), league);
  const final = series.find((s) => s.round === league.playoff!.bestOf.length);
  return final?.status.winner ?? null;
}

/** Losing finalist of a league's playoffs. */
export function playoffRunnerUp(state: GameState, leagueId: string, season = state.meta.season): number | null {
  const league = LEAGUE_BY_ID[leagueId];
  if (!league?.playoff) return null;
  const comp = state.competitions.find((c) => c.id === playoffCompId(leagueId) && c.season === season);
  if (!comp) return null;
  const series = seriesOf(comp, state.fixtures.filter((f) => f.competitionId === comp.id && f.season === season), league);
  return series.find((s) => s.round === league.playoff!.bestOf.length)?.status.loser ?? null;
}

/** Furthest round reached by a club ("Finale", "Semifinali"...), or null if it did not qualify. */
export function playoffRun(state: GameState, leagueId: string, teamId: number, season = state.meta.season): string | null {
  const league = LEAGUE_BY_ID[leagueId];
  const comp = state.competitions.find((c) => c.id === playoffCompId(leagueId) && c.season === season);
  if (!league?.playoff || !comp || !comp.teamIds.includes(teamId)) return null;
  const series = seriesOf(comp, state.fixtures.filter((f) => f.competitionId === comp.id && f.season === season), league);
  let best: PlayoffSeries | null = null;
  for (const s of series) if ((s.status.a === teamId || s.status.b === teamId) && (!best || s.round > best.round)) best = s;
  if (!best) return null;
  if (best.round === league.playoff.bestOf.length && best.status.winner === teamId) return league.playoff.prize === 'titolo' ? 'Campione' : 'Promossa';
  return playoffRoundName(best.round);
}

/**
 * Creates the playoffs of leagues whose regular season is over and the next
 * games of open series. Called after every day.
 */
export function advancePlayoffs(state: GameState): void {
  const season = state.meta.season;
  const present = new Set(state.teams.map((t) => t.leagueId));
  let nextId = state.fixtures.reduce((m, f) => Math.max(m, f.id), 0) + 1;
  for (const league of LEAGUES) {
    if (!league.playoff || !present.has(league.id)) continue;
    let comp = state.competitions.find((c) => c.id === playoffCompId(league.id) && c.season === season);
    if (!comp) {
      if (!regularSeasonOver(state, league.id)) continue;
      comp = createPlayoffs(state, league);
    }
    const fixtures = compFixtures(state, comp.id);
    if (fixtures.some((f) => !f.result)) continue;
    const lastDay = fixtures.reduce((m, f) => Math.max(m, f.day), 0);
    const open = currentRound(seriesOf(comp, fixtures, league));
    if (!open.length) continue;
    const round = open[0].round;
    // A new round starts after a day of rest; games of a series follow day after day.
    const roundStarted = fixtures.some((f) => f.cupRound === round);
    const day = lastDay === 0 ? PLAYOFF_START_DAY : lastDay + (roundStarted ? 1 : 2);
    for (const s of open) {
      const { homeId, awayId, game } = nextGameSides(s.status);
      state.fixtures.push({
        id: nextId++,
        competitionId: comp.id,
        season,
        round: day - PLAYOFF_START_DAY + 1,
        day,
        homeId,
        awayId,
        result: null,
        cupRound: round,
        tie: s.tie,
        leg: game,
      });
    }
  }
}

/** Gate receipts of a playoff game for the home club (higher prices than in the regular season). */
export function playoffMatchMoney(state: GameState, f: Fixture, formOf: (teamId: number) => number): void {
  if (!isPlayoffComp(f.competitionId) || !f.result) return;
  const team = state.teams[f.homeId];
  const fin = team.finances;
  const crowd = Math.min(fin.stadiumCapacity, Math.round(attendance(team, formOf(team.id)) * EUROPE.demandFactor));
  const gate = crowd * fin.ticketPrice * FINANCE.playoffGateFactor;
  fin.cash += gate;
  fin.ledger.tickets += gate;
  fin.ledger.homeGames++;
  fin.ledger.attendance += crowd;
}

/** Series of the playoffs as bracket records (archive and UI). */
export function playoffTies(series: PlayoffSeries[]): PlayoffTie[] {
  return series
    .filter((s) => s.games.length)
    .map((s) => ({
      round: playoffRoundName(s.round),
      homeId: s.status.a,
      awayId: s.status.b,
      legs: s.games
        .filter((f) => f.result)
        .map((f) => (f.homeId === s.status.a ? [f.result!.homeScore, f.result!.awayScore] : [f.result!.awayScore, f.result!.homeScore]) as [number, number]),
      winnerId: s.status.winner ?? -1,
      ...(s.status.bestOf > 1 ? { note: `serie ${s.status.winsA}-${s.status.winsB}` } : {}),
    }));
}

/** Archive record of a league's playoffs (series as bracket records). */
export function playoffRecord(state: GameState, leagueId: string): PlayoffRecord | null {
  const league = LEAGUE_BY_ID[leagueId];
  if (!league?.playoff) return null;
  const series = playoffSeries(state, leagueId);
  const winner = playoffWinner(state, leagueId);
  if (winner === null) return null;
  const ties = playoffTies(series);
  return {
    name: league.playoff.name,
    leagueId,
    ties,
    winnerId: winner,
    outcome: league.playoff.prize === 'titolo' ? 'Campione' : 'Promossa',
  };
}
