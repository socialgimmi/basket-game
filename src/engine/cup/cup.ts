/**
 * National cups, one per country (Coppa Italia, Copa del Rey…), on the
 * Final Eight model: the best 8 clubs of the top division at the end of the
 * first half of the regular season (4 in countries with a Final Four) play a
 * knockout weekend at a neutral venue: quarter-finals 1v8, 4v5, 2v7, 3v6,
 * semi-finals and final, single games (overtime decides, no draws).
 *
 * The draw is made once CUP.drawAfterDay has been played; the games are on
 * dedicated days of the shared calendar (21.2, 21.3, 21.4).
 *
 * These functions MUTATE the state they receive.
 */

import { CUP } from '../config';
import { LEAGUE_BY_ID, LEAGUES } from '../leagues/leagues';
import { leagueEcon } from '../leagues/economy';
import { seriesStatus } from '../league/series';
import { computeStandings } from '../league/standings';
import type { Competition, CupSummary, Fixture, GameState, PlayoffTie } from '../types';

export function cupId(country: string): string {
  return `cup-${country}`;
}

export function isCupComp(competitionId: string): boolean {
  return competitionId.startsWith('cup-');
}

export function cupName(country: string): string {
  return CUP.names[country] ?? `Coppa nazionale (${country})`;
}

/** Countries with a cup and a top division in the game. */
export function cupCountries(state: Pick<GameState, 'teams'>): string[] {
  const present = new Set(state.teams.map((t) => t.leagueId));
  return LEAGUES.filter((l) => l.level === 1 && present.has(l.id) && CUP.names[l.country]).map((l) => l.country);
}

/** Number of rounds of a cup (3 for a Final Eight, 2 for a Final Four). */
export function cupRounds(comp: Competition): number {
  return Math.round(Math.log2(Math.max(2, comp.teamIds.length)));
}

const ROUND_NAMES = ['Finale', 'Semifinali', 'Quarti di finale'];

/** Name of round r (0-based) of a cup with `rounds` rounds. */
export function cupRoundName(rounds: number, r: number): string {
  return ROUND_NAMES[rounds - 1 - r] ?? `Turno ${r + 1}`;
}

/** Nothing to do when the season is created: the draw is made at mid-season (see advanceCups). */
export function scheduleCups(state: GameState, season: number): void {
  state.competitions = state.competitions.filter((c) => !(c.type === 'cup' && c.season === season));
}

export function cupFixtures(state: Pick<GameState, 'fixtures'>, compId: string, season: number): Fixture[] {
  return state.fixtures.filter((f) => f.competitionId === compId && f.season === season);
}

export interface CupTieState {
  firstId: number;
  secondId: number;
  legs: Fixture[];
  done: boolean;
  winnerId: number | null;
}

export function cupTieState(fixtures: Fixture[], round: number, tie: number): CupTieState | null {
  const legs = fixtures.filter((f) => f.cupRound === round && f.tie === tie);
  if (!legs.length) return null;
  const s = seriesStatus(legs, legs[0].homeId, legs[0].awayId, 1);
  return { firstId: s.a, secondId: s.b, legs, done: s.winner !== null, winnerId: s.winner };
}

function payCup(state: GameState, teamId: number, amount: number): void {
  const f = state.teams[teamId].finances;
  f.cash += amount;
  f.ledger.cup = (f.ledger.cup ?? 0) + amount;
}

function countryEcon(country: string | undefined): number {
  const top = LEAGUES.find((l) => l.country === country && l.level === 1);
  return leagueEcon(top?.id);
}

function dayOf(rounds: number, r: number): number {
  return CUP.days[rounds - 1 - r]?.[0] ?? 21.2 + r * 0.1;
}

/** Quarter-final pairs by seed (0-based): 1v8, 4v5, 2v7, 3v6 (semi-finals 1v4, 2v3 in a Final Four). */
function firstPairs(n: number): [number, number][] {
  return n >= 8
    ? [
        [0, 7],
        [3, 4],
        [1, 6],
        [2, 5],
      ]
    : [
        [0, 3],
        [1, 2],
      ];
}

function addGame(state: GameState, comp: Competition, r: number, tie: number, a: number, b: number, id: number): void {
  const rounds = cupRounds(comp);
  state.fixtures.push({
    id,
    competitionId: comp.id,
    season: comp.season,
    round: r + 1,
    day: dayOf(rounds, r),
    homeId: a,
    awayId: b,
    result: null,
    cupRound: r,
    tie,
    leg: 1,
    neutral: true,
  });
}

/** True once every league game up to the draw day has been played. */
function drawReady(state: GameState): boolean {
  let any = false;
  for (const f of state.fixtures) {
    if (f.season !== state.meta.season || f.day > CUP.drawAfterDay || !Number.isInteger(f.day)) continue;
    any = true;
    if (!f.result) return false;
  }
  return any;
}

/**
 * Mid-season draw of the cups (top of the first-half tables), then the next
 * rounds as results come in, with the prize for reaching each round.
 * Called after every matchday.
 */
export function advanceCups(state: GameState): void {
  const season = state.meta.season;
  let id = state.fixtures.reduce((m, f) => Math.max(m, f.id), 0) + 1;
  const existing = state.competitions.filter((c) => c.season === season && c.type === 'cup');
  if (!existing.length && drawReady(state)) {
    for (const country of cupCountries(state)) {
      const league = LEAGUES.find((l) => l.country === country && l.level === 1)!;
      const n = Math.min(CUP.maxEntrants[country] ?? CUP.defaultMaxEntrants, state.teams.filter((t) => t.leagueId === league.id).length >= 8 ? 8 : 4);
      const seeds = computeStandings(state.teams, state.fixtures, league.id, season)
        .slice(0, n)
        .map((r) => r.teamId);
      if (seeds.length < n) continue;
      const comp: Competition = { id: cupId(country), name: cupName(country), type: 'cup', season, teamIds: seeds, country };
      state.competitions.push(comp);
      const econ = countryEcon(country);
      firstPairs(n).forEach(([i, j], tie) => addGame(state, comp, 0, tie, seeds[i], seeds[j], id++));
      const rounds = cupRounds(comp);
      for (const t of seeds) payCup(state, t, (CUP.prizes[rounds - 1] ?? 0) * econ);
    }
    return;
  }
  for (const comp of existing) {
    const fixtures = cupFixtures(state, comp.id, season);
    if (fixtures.some((f) => !f.result)) continue;
    const rounds = cupRounds(comp);
    const last = fixtures.reduce((m, f) => Math.max(m, f.cupRound ?? 0), 0);
    if (last >= rounds - 1) continue;
    const ties = fixtures.filter((f) => f.cupRound === last).length;
    const winners: number[] = [];
    for (let k = 0; k < ties; k++) {
      const w = cupTieState(fixtures, last, k)?.winnerId;
      if (w === null || w === undefined) break;
      winners.push(w);
    }
    if (winners.length < ties) continue;
    const econ = countryEcon(comp.country);
    for (let k = 0; k < ties / 2; k++) {
      const [a, b] = [winners[2 * k], winners[2 * k + 1]];
      // The better seed is listed first.
      const first = comp.teamIds.indexOf(a) <= comp.teamIds.indexOf(b) ? [a, b] : [b, a];
      addGame(state, comp, last + 1, k, first[0], first[1], id++);
      const prize = (CUP.prizes[rounds - 2 - last] ?? 0) * econ;
      payCup(state, a, prize);
      payCup(state, b, prize);
    }
  }
}

/** Gate money of a cup game at the neutral venue: each club gets a share. */
export function cupMatchMoney(state: GameState, f: Fixture, _formOf: (teamId: number) => number = () => 1): void {
  if (!f.result || !isCupComp(f.competitionId)) return;
  const comp = state.competitions.find((c) => c.id === f.competitionId && c.season === f.season);
  const amount = CUP.finalGate * countryEcon(comp?.country);
  payCup(state, f.homeId, amount);
  payCup(state, f.awayId, amount);
}

/** Winner of a cup this season, if the final has been played. */
export function cupWinner(state: Pick<GameState, 'fixtures' | 'competitions'>, comp: Competition): number | null {
  return cupTieState(cupFixtures(state, comp.id, comp.season), cupRounds(comp) - 1, 0)?.winnerId ?? null;
}

/** Games of a cup as bracket records (first round to final), for the UI. */
export function cupTies(state: Pick<GameState, 'fixtures'>, comp: Competition): PlayoffTie[] {
  const fixtures = cupFixtures(state, comp.id, comp.season);
  const rounds = cupRounds(comp);
  const out: PlayoffTie[] = [];
  for (let r = 0; r < rounds; r++) {
    for (let k = 0; k < 2 ** (rounds - 1 - r); k++) {
      const t = cupTieState(fixtures, r, k);
      if (!t) continue;
      const legs: [number, number][] = t.legs.filter((f) => f.result).map((f) => [f.result!.homeScore, f.result!.awayScore]);
      const ot = t.legs[0].result?.ot;
      out.push({
        round: cupRoundName(rounds, r),
        homeId: t.firstId,
        awayId: t.secondId,
        legs,
        winnerId: t.winnerId ?? -1,
        note: ot ? (ot > 1 ? `${ot} supplementari` : 'dopo un supplementare') : undefined,
      });
    }
  }
  return out;
}

/** National cup a club plays this season. */
export function teamCup(state: Pick<GameState, 'competitions' | 'meta'>, teamId: number, season = state.meta.season): Competition | null {
  return state.competitions.find((c) => c.season === season && c.type === 'cup' && c.teamIds.includes(teamId)) ?? null;
}

/** How far a club went: 'Vincitrice', a round name, or null if it did not qualify. */
export function cupRun(state: Pick<GameState, 'competitions' | 'fixtures' | 'meta'>, teamId: number, season = state.meta.season): string | null {
  const comp = teamCup(state, teamId, season);
  if (!comp) return null;
  const rounds = cupRounds(comp);
  if (cupWinner(state, comp) === teamId) return 'Vincitrice';
  const all = cupFixtures(state, comp.id, season);
  const mine = all.filter((f) => f.homeId === teamId || f.awayId === teamId);
  const r = mine.reduce((m, f) => Math.max(m, f.cupRound ?? 0), -1);
  if (r < 0) return 'In attesa del debutto';
  const t = cupTieState(all, r, mine.find((f) => f.cupRound === r)?.tie ?? 0);
  if (!t?.done) return `In corsa (${cupRoundName(rounds, r)})`;
  if (t.winnerId === teamId) return `In corsa (${cupRoundName(rounds, r + 1)})`;
  return cupRoundName(rounds, r);
}

/** End of season: archive of every cup and the winner's prize (call before fixtures are pruned). */
export function closeCups(state: GameState, season: number, topScorerOf: (compId: string) => CupSummary['topScorer']): CupSummary[] {
  const out: CupSummary[] = [];
  state.cups ??= [];
  for (const comp of state.competitions.filter((c) => c.season === season && c.type === 'cup')) {
    const winner = cupWinner(state, comp);
    if (winner === null) continue;
    const final = cupTieState(cupFixtures(state, comp.id, season), cupRounds(comp) - 1, 0)!;
    const summary: CupSummary = {
      season,
      compId: comp.id,
      country: comp.country ?? '',
      name: comp.name,
      winnerId: winner,
      runnerUpId: winner === final.firstId ? final.secondId : final.firstId,
      ties: cupTies(state, comp),
      topScorer: topScorerOf(comp.id),
    };
    state.cups.push(summary);
    out.push(summary);
    payCup(state, winner, CUP.winnerPrize * countryEcon(comp.country));
  }
  return out;
}

/** Last season's cup winner of a country. */
export function cupHolder(state: Pick<GameState, 'cups'>, country: string, season: number): number | null {
  return state.cups?.find((c) => c.season === season - 1 && c.country === country)?.winnerId ?? null;
}

/** League of a country's top division (helper for the UI). */
export function cupLeague(country: string): string | null {
  return LEAGUES.find((l) => l.country === country && l.level === 1)?.id ?? (LEAGUE_BY_ID[country] ? country : null);
}
