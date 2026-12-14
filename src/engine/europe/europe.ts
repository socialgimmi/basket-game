/**
 * European club competitions on the model of the real ones (generic names).
 *
 *  Eurolega (el), 18 licensed clubs:
 *    regular season, double round robin (34 rounds, midweek nights)
 *    1-6 → playoffs; 7-10 → play-in (7v8: winner seed 7; 9v10: loser out;
 *    loser 7v8 v winner 9v10 for seed 8)
 *    playoffs best of 5 (2-2-1, home court to the better seed): 1v8, 4v5, 2v7, 3v6
 *    Final Four on neutral ground: semi-finals, final and third-place game
 *
 *  Eurocoppa (ec), 20 clubs: two groups of 10 (double round robin), the first
 *    8 of each group to single-game eighth-finals, quarter-finals and
 *    semi-finals (hosted by the better seed), best-of-3 final.
 *
 *  Champions (bcl), 32 clubs: eight groups of 4 (double round robin), the
 *    first two to best-of-3 eighth-finals and quarter-finals, then a Final
 *    Four on neutral ground.
 *
 * Eurolega places go to licensed clubs (the biggest clubs of each country,
 * per EUROPE.allocation) plus the last Eurocoppa winner; the other two
 * competitions take the next clubs of last season's tables. European nights
 * are midweek days (x.5) of the shared calendar; series games are created
 * one at a time.
 *
 * These functions MUTATE the state they receive.
 */

import { EUROPE } from '../config';
import { attendance, formFactor, ticketDemand } from '../finance/finance';
import { LEAGUES } from '../leagues/leagues';
import { buildFixtures, roundRobin } from '../league/schedule';
import { nextGameSides, seriesStatus, type SeriesStatus } from '../league/series';
import { computeStandings } from '../league/standings';
import { Rng } from '../rng';
import type { EuroStage, EuroSummary, Fixture, GameState, PlayoffTie, StandingRow, Team } from '../types';

export interface EuroCompDef {
  id: string;
  name: string;
  short: string;
  /** Accent colour for badges. */
  color: string;
}

/** Names evoke the real competitions without using their trademarks. */
export const EURO_COMPS: readonly EuroCompDef[] = [
  { id: 'el', name: 'Eurolega', short: 'Eurolega', color: '#e05a00' },
  { id: 'ec', name: 'Eurocoppa', short: 'Eurocoppa', color: '#1d5fa8' },
  { id: 'bcl', name: 'Champions di basket', short: 'Champions', color: '#2b2b52' },
];
export const EURO_BY_ID: Record<string, EuroCompDef> = Object.fromEntries(EURO_COMPS.map((c) => [c.id, c]));

export function isEuroComp(competitionId: string): boolean {
  return competitionId in EURO_BY_ID;
}

export const STAGE_LABEL: Record<EuroStage | 'w', string> = {
  lp: 'Stagione regolare',
  pi: 'Play-in',
  r16: 'Ottavi',
  qf: 'Quarti',
  sf: 'Semifinali',
  f: 'Finale',
  w: 'Vincitrice',
};

// ---------------------------------------------------------------------------
// Formats
// ---------------------------------------------------------------------------

interface KoStage {
  stage: EuroStage;
  ties: number;
  bestOf: number;
  /** Day of each game of the series. */
  days: number[];
  neutral?: boolean;
}

export interface EuroFormat {
  size: number;
  groups: number;
  /** Day of each regular-season / group round. */
  lpDays: number[];
  /** Places to the knockout rounds per group. */
  qualifiers: number;
  playIn?: { days: [number, number] };
  ko: KoStage[];
  /** Final Four: a third-place game is played with the final. */
  thirdPlace?: boolean;
}

export const EURO_FORMATS: Record<string, EuroFormat> = {
  el: {
    size: 18,
    groups: 1,
    lpDays: Array.from({ length: 34 }, (_, r) => r + 0.5),
    qualifiers: 6,
    playIn: { days: [34.5, 35.5] },
    ko: [
      { stage: 'qf', ties: 4, bestOf: 5, days: [36.5, 37.5, 38.5, 39.5, 40.5] },
      { stage: 'sf', ties: 2, bestOf: 1, days: [41.5], neutral: true },
      { stage: 'f', ties: 1, bestOf: 1, days: [42.5], neutral: true },
    ],
    thirdPlace: true,
  },
  ec: {
    size: 20,
    groups: 2,
    lpDays: Array.from({ length: 18 }, (_, r) => Math.floor(r * 1.8) + 0.5),
    qualifiers: 8,
    ko: [
      { stage: 'r16', ties: 8, bestOf: 1, days: [34.5] },
      { stage: 'qf', ties: 4, bestOf: 1, days: [35.5] },
      { stage: 'sf', ties: 2, bestOf: 1, days: [36.5] },
      { stage: 'f', ties: 1, bestOf: 3, days: [38.5, 39.5, 40.5] },
    ],
  },
  bcl: {
    size: 32,
    groups: 8,
    lpDays: [2.5, 5.5, 8.5, 11.5, 14.5, 17.5],
    qualifiers: 2,
    ko: [
      { stage: 'r16', ties: 8, bestOf: 3, days: [22.5, 24.5, 26.5] },
      { stage: 'qf', ties: 4, bestOf: 3, days: [29.5, 31.5, 33.5] },
      { stage: 'sf', ties: 2, bestOf: 1, days: [36.5], neutral: true },
      { stage: 'f', ties: 1, bestOf: 1, days: [37.5], neutral: true },
    ],
    thirdPlace: true,
  },
};

const STAGE_ORDER: Record<EuroStage, number> = { lp: 0, pi: 1, r16: 2, qf: 3, sf: 4, f: 5 };

// ---------------------------------------------------------------------------
// Coefficients and qualification
// ---------------------------------------------------------------------------

/** Club coefficient: European points of the last five seasons. */
export function clubCoefficient(team: Team): number {
  return (team.record ?? []).slice(-5).reduce((s, r) => s + (r.euro?.points ?? 0), 0);
}

function seedOrder(state: GameState, ids: number[]): number[] {
  return [...ids].sort((a, b) => {
    const ta = state.teams[a];
    const tb = state.teams[b];
    return clubCoefficient(tb) - clubCoefficient(ta) || tb.reputation - ta.reputation || a - b;
  });
}

/**
 * Top-flight clubs of a country in qualification order: last season's final
 * table (the champion first), then clubs that were not in it by reputation.
 */
function countryOrder(state: GameState, leagueId: string, season: number): number[] {
  const current = state.teams.filter((t) => t.leagueId === leagueId);
  const inLeague = new Set(current.map((t) => t.id));
  const last = state.history.find((h) => h.season === season - 1 && h.competitionId === leagueId);
  const fromTable = last ? last.table.map((r) => r.teamId).filter((id) => inLeague.has(id)) : [];
  const champ = last?.awards?.championId;
  if (champ !== undefined && fromTable.includes(champ)) {
    fromTable.splice(fromTable.indexOf(champ), 1);
    fromTable.unshift(champ);
  }
  const seen = new Set(fromTable);
  const rest = current
    .filter((t) => !seen.has(t.id))
    .sort((a, b) => b.reputation - a.reputation || a.id - b.id)
    .map((t) => t.id);
  return [...fromTable, ...rest];
}

/** Winner of a European competition last season. */
function holder(state: GameState, compId: string, season: number): number | null {
  return state.europe.find((e) => e.season === season - 1 && e.compId === compId)?.winnerId ?? null;
}

/** Participants of each competition in `season`. Competitions that cannot be filled are left out. */
export function qualifyEurope(state: GameState, season: number): Map<string, number[]> {
  const out = new Map<string, number[]>();
  const tops = LEAGUES.filter((l) => l.level === 1 && state.teams.some((t) => t.leagueId === l.id));
  const topIds = new Set(state.teams.filter((t) => tops.some((l) => l.id === t.leagueId)).map((t) => t.id));
  const lists: Record<string, number[]> = { el: [], ec: [], bcl: [] };
  // Eurolega licences: the biggest clubs of each country (base reputation).
  for (const league of tops) {
    const n = EUROPE.allocation.el[league.country] ?? 0;
    const clubs = state.teams
      .filter((t) => t.leagueId === league.id)
      .sort((a, b) => b.baseReputation - a.baseReputation || a.id - b.id)
      .slice(0, n)
      .map((t) => t.id);
    lists.el.push(...clubs);
  }
  // Wildcard: last Eurocoppa winner, instead of the smallest licensed club.
  const ecWinner = holder(state, 'ec', season);
  if (ecWinner !== null && topIds.has(ecWinner) && !lists.el.includes(ecWinner) && lists.el.length >= EURO_FORMATS.el.size) {
    const weakest = [...lists.el].sort((a, b) => state.teams[a].baseReputation - state.teams[b].baseReputation || b - a)[0];
    lists.el = lists.el.filter((x) => x !== weakest);
    lists.el.push(ecWinner);
  }
  const taken = new Set(lists.el);
  for (const league of tops) {
    const order = countryOrder(state, league.id, season).filter((id) => !taken.has(id));
    const nEc = EUROPE.allocation.ec[league.country] ?? 0;
    const nBcl = EUROPE.allocation.bcl[league.country] ?? 0;
    lists.ec.push(...order.slice(0, nEc));
    lists.bcl.push(...order.slice(nEc, nEc + nBcl));
  }
  for (const comp of EURO_COMPS) {
    const size = EURO_FORMATS[comp.id].size;
    if (lists[comp.id].length === size) out.set(comp.id, lists[comp.id]);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Scheduling
// ---------------------------------------------------------------------------

/** Splits clubs in groups by pots (seeded), avoiding two clubs of the same country where possible. */
function drawGroups(state: GameState, ids: number[], groups: number, rng: Rng): number[][] {
  const country = (id: number) => LEAGUES.find((l) => l.id === state.teams[id].leagueId)?.country ?? '';
  const seeded = seedOrder(state, ids);
  const size = ids.length / groups;
  let best: number[][] = [];
  let bestScore = Infinity;
  for (let attempt = 0; attempt < 60; attempt++) {
    const out: number[][] = Array.from({ length: groups }, () => []);
    for (let pot = 0; pot < size; pot++) {
      const potIds = rng.shuffle(seeded.slice(pot * groups, pot * groups + groups));
      // Snake order so the groups stay balanced.
      potIds.forEach((id, k) => out[pot % 2 === 0 ? k : groups - 1 - k].push(id));
    }
    let score = 0;
    for (const g of out) {
      const cs = g.map(country);
      score += cs.length - new Set(cs).size;
    }
    if (score < bestScore) {
      best = out;
      bestScore = score;
      if (score === 0) break;
    }
  }
  return best;
}

/** Creates this season's European competitions and their regular-season / group fixtures. Returns the next free fixture id. */
export function scheduleEurope(state: GameState, season: number, firstId: number): number {
  let nextId = firstId;
  const qualified = qualifyEurope(state, season);
  for (const comp of EURO_COMPS) {
    const ids = qualified.get(comp.id);
    if (!ids) continue;
    const fmt = EURO_FORMATS[comp.id];
    const rng = Rng.fromSeed(`${state.meta.seed}:europe:${season}:${comp.id}`);
    const groups = fmt.groups > 1 ? drawGroups(state, ids, fmt.groups, rng) : [ids];
    state.competitions.push({ id: comp.id, name: comp.name, type: 'europe', season, teamIds: ids, ...(fmt.groups > 1 ? { groups } : {}) });
    groups.forEach((g, gi) => {
      const fixtures = buildFixtures(roundRobin(g, rng, 2), comp.id, season, nextId, (r) => fmt.lpDays[r - 1]);
      for (const f of fixtures) {
        f.stage = 'lp';
        if (fmt.groups > 1) f.group = gi;
      }
      nextId += fixtures.length;
      state.fixtures.push(...fixtures);
    });
    // Participation fee.
    for (const id of ids) payEuro(state, id, EUROPE.prizes[comp.id].start);
  }
  return nextId;
}

function payEuro(state: GameState, teamId: number, amount: number): void {
  const f = state.teams[teamId].finances;
  f.cash += amount;
  f.ledger.uefa = (f.ledger.uefa ?? 0) + amount;
}

// ---------------------------------------------------------------------------
// Tables, series and progression
// ---------------------------------------------------------------------------

export function euroFixtures(state: GameState, compId: string, season = state.meta.season): Fixture[] {
  return state.fixtures.filter((f) => f.competitionId === compId && f.season === season);
}

/** Regular-season table, or the table of one group. */
export function leaguePhaseTable(state: GameState, compId: string, season = state.meta.season, group?: number): StandingRow[] {
  return computeStandings(
    state.teams,
    state.fixtures.filter((f) => f.stage === 'lp' && f.competitionId === compId && f.season === season),
    compId,
    season,
    group,
  );
}

/** Group tables of a competition with groups (empty for a single table). */
export function groupTables(state: GameState, compId: string, season = state.meta.season): StandingRow[][] {
  const comp = state.competitions.find((c) => c.id === compId && c.season === season);
  if (!comp?.groups) return [];
  return comp.groups.map((_, g) => leaguePhaseTable(state, compId, season, g));
}

export interface EuroSeries {
  stage: EuroStage;
  tie: number;
  status: SeriesStatus;
  games: Fixture[];
  neutral: boolean;
  /** Day of each possible game. */
  days: number[];
}

/** Knockout series of a competition (play-in included), in bracket order; later rounds appear once known. */
export function euroSeries(state: GameState, compId: string, season = state.meta.season): EuroSeries[] {
  const fmt = EURO_FORMATS[compId];
  const comp = state.competitions.find((c) => c.id === compId && c.season === season);
  if (!fmt || !comp) return [];
  const fixtures = euroFixtures(state, compId, season);
  const lp = fixtures.filter((f) => f.stage === 'lp');
  if (!lp.length || lp.some((f) => !f.result)) return [];
  const out: EuroSeries[] = [];
  const gamesOf = (stage: EuroStage, tie: number) => fixtures.filter((f) => f.stage === stage && f.tie === tie).sort((a, b) => (a.leg ?? 0) - (b.leg ?? 0));
  const make = (stage: EuroStage, tie: number, a: number, b: number, bestOf: number, days: number[], neutral = false): EuroSeries => {
    const games = gamesOf(stage, tie);
    return { stage, tie, status: seriesStatus(games, a, b, bestOf), games, neutral, days };
  };
  const sorted = () => out.sort((x, y) => STAGE_ORDER[x.stage] - STAGE_ORDER[y.stage] || x.tie - y.tie);

  // Seeds: rank in the table (single table) or group rank then record (groups).
  let seeds: number[];
  let firstPairs: [number, number][];
  if (fmt.groups === 1) {
    const table = leaguePhaseTable(state, compId, season).map((r) => r.teamId);
    seeds = table;
    if (fmt.playIn) {
      const [d1, d2] = fmt.playIn.days;
      const p0 = make('pi', 0, table[6], table[7], 1, [d1]);
      const p1 = make('pi', 1, table[8], table[9], 1, [d1]);
      out.push(p0, p1);
      if (p0.status.loser === null || p1.status.winner === null) return sorted();
      const p2 = make('pi', 2, p0.status.loser, p1.status.winner, 1, [d2]);
      out.push(p2);
      if (p2.status.winner === null) return sorted();
      seeds = [...table.slice(0, 6), p0.status.winner!, p2.status.winner];
    }
    firstPairs = [
      [seeds[0], seeds[7]],
      [seeds[3], seeds[4]],
      [seeds[1], seeds[6]],
      [seeds[2], seeds[5]],
    ];
  } else {
    const tables = groupTables(state, compId, season);
    const ranked: { id: number; rank: number; row: StandingRow }[] = [];
    tables.forEach((t) => t.slice(0, fmt.qualifiers).forEach((row, rank) => ranked.push({ id: row.teamId, rank, row })));
    ranked.sort(
      (x, y) =>
        x.rank - y.rank ||
        y.row.won / Math.max(1, y.row.played) - x.row.won / Math.max(1, x.row.played) ||
        y.row.pointsFor - y.row.pointsAgainst - (x.row.pointsFor - x.row.pointsAgainst) ||
        x.id - y.id,
    );
    seeds = ranked.map((r) => r.id);
    const at = (g: number, rank: number) => tables[g][rank].teamId;
    if (fmt.groups === 2) {
      // A1-B8, B4-A5, A2-B7, B3-A6, B1-A8, A4-B5, B2-A7, A3-B6.
      firstPairs = [
        [at(0, 0), at(1, 7)],
        [at(1, 3), at(0, 4)],
        [at(0, 1), at(1, 6)],
        [at(1, 2), at(0, 5)],
        [at(1, 0), at(0, 7)],
        [at(0, 3), at(1, 4)],
        [at(1, 1), at(0, 6)],
        [at(0, 2), at(1, 5)],
      ];
    } else {
      // Group winners meet the runners-up of the paired group: A1-B2, B1-A2, C1-D2...
      firstPairs = [];
      for (let g = 0; g < fmt.groups; g += 2) firstPairs.push([at(g, 0), at(g + 1, 1)], [at(g + 1, 0), at(g, 1)]);
    }
  }
  const seedIdx = (id: number) => {
    const i = seeds.indexOf(id);
    return i < 0 ? 99 : i;
  };
  const order = (x: number, y: number): [number, number] => (seedIdx(x) <= seedIdx(y) ? [x, y] : [y, x]);

  let pairs = firstPairs.map(([a, b]) => order(a, b));
  for (const ko of fmt.ko) {
    const round = pairs.map(([a, b], tie) => make(ko.stage, tie, a, b, ko.bestOf, ko.days, ko.neutral));
    out.push(...round);
    if (ko.stage === 'f') break;
    if (round.some((s) => s.status.winner === null)) break;
    if (ko.stage === 'sf' && fmt.thirdPlace) {
      const last = fmt.ko[fmt.ko.length - 1];
      out.push(make('f', 1, ...order(round[0].status.loser!, round[1].status.loser!), 1, last.days, last.neutral));
    }
    const next: [number, number][] = [];
    for (let i = 0; i < round.length; i += 2) next.push(order(round[i].status.winner!, round[i + 1].status.winner!));
    pairs = next;
  }
  return sorted();
}

/** Compact view of a series (archive and UI). */
export interface TieState {
  stage: EuroStage;
  tie: number;
  firstId: number;
  secondId: number;
  legs: Fixture[];
  /** Series wins [firstId, secondId]. */
  aggregate: [number, number];
  done: boolean;
  winnerId: number | null;
}

export function tieState(state: GameState, compId: string, stage: EuroStage, tie: number, season = state.meta.season): TieState | null {
  const s = euroSeries(state, compId, season).find((x) => x.stage === stage && x.tie === tie);
  if (!s || !s.games.length) return null;
  return {
    stage,
    tie,
    firstId: s.status.a,
    secondId: s.status.b,
    legs: s.games,
    aggregate: [s.status.winsA, s.status.winsB],
    done: s.status.winner !== null,
    winnerId: s.status.winner,
  };
}

/** Stage-reached money (paid when the club's first game of the stage is created). */
function stagePrize(compId: string, stage: EuroStage, tie: number): number {
  if (stage === 'f' && tie === 1) return 0;
  return EUROPE.prizes[compId][stage] ?? 0;
}

/**
 * Creates the next games of open series of every European competition (and
 * pays the money for reaching a stage, and the ranking share at the end of
 * the regular season). Called after every matchday.
 */
export function advanceEurope(state: GameState): void {
  const season = state.meta.season;
  let id = state.fixtures.reduce((m, f) => Math.max(m, f.id), 0) + 1;
  for (const comp of state.competitions.filter((c) => c.season === season && c.type === 'europe')) {
    const fixtures = euroFixtures(state, comp.id, season);
    if (fixtures.some((f) => !f.result)) continue;
    const series = euroSeries(state, comp.id, season);
    if (!series.length) continue;
    // End of the regular season: ranking share (more for the better placed).
    if (!fixtures.some((f) => f.stage !== 'lp')) {
      const prizes = EUROPE.prizes[comp.id];
      const table = leaguePhaseTable(state, comp.id, season);
      const n = table.length;
      const units = (n * (n + 1)) / 2;
      table.forEach((r, i) => payEuro(state, r.teamId, (prizes.rankPool * (n - i)) / units));
    }
    for (const s of series) {
      if (s.status.winner !== null || s.status.pending) continue;
      const { homeId, awayId, game } = nextGameSides(s.status);
      const day = s.days[game - 1];
      if (day === undefined) continue;
      if (game === 1) {
        const prize = stagePrize(comp.id, s.stage, s.tie);
        if (prize) {
          payEuro(state, homeId, prize);
          payEuro(state, awayId, prize);
        }
      }
      state.fixtures.push({
        id: id++,
        competitionId: comp.id,
        season,
        round: 100 + STAGE_ORDER[s.stage] * 10 + game,
        day,
        homeId,
        awayId,
        result: null,
        stage: s.stage,
        tie: s.tie,
        leg: game,
        ...(s.neutral ? { neutral: true } : {}),
      });
    }
  }
}

/** Money for one European game: win bonus (regular season) and gate receipts for the home club. */
export function euroMatchMoney(state: GameState, f: Fixture, formOf: (teamId: number) => number = () => 1): void {
  if (!f.result || !isEuroComp(f.competitionId)) return;
  const prizes = EUROPE.prizes[f.competitionId];
  if (f.stage === 'lp') payEuro(state, f.result.homeScore > f.result.awayScore ? f.homeId : f.awayId, prizes.win);
  if (f.neutral) return;
  const team = state.teams[f.homeId];
  const fin = team.finances;
  const crowd = Math.min(fin.stadiumCapacity, Math.round(Math.max(attendance(team, formOf(team.id)), ticketDemand(team, formOf(team.id)) * EUROPE.demandFactor)));
  const gate = crowd * fin.ticketPrice * EUROPE.ticketPriceFactor;
  fin.cash += gate;
  fin.ledger.tickets += gate;
  fin.ledger.homeGames++;
  fin.ledger.attendance += crowd;
}

/** Furthest stage a club reached (or 'w' if it won) in a competition. */
export function stageReached(fixtures: Fixture[], teamId: number): EuroStage | 'w' {
  let best: EuroStage = 'lp';
  for (const f of fixtures) {
    if (f.homeId !== teamId && f.awayId !== teamId) continue;
    const st: EuroStage = f.stage === 'f' && f.tie === 1 ? 'sf' : (f.stage ?? 'lp');
    if (STAGE_ORDER[st] > STAGE_ORDER[best]) best = st;
  }
  if (best === 'f') {
    const games = fixtures.filter((f) => f.stage === 'f' && f.tie !== 1 && f.result);
    const fmt = EURO_FORMATS[fixtures[0]?.competitionId ?? ''];
    const bestOf = fmt?.ko[fmt.ko.length - 1].bestOf ?? 1;
    let won = 0;
    for (const g of games) if ((g.result!.homeScore > g.result!.awayScore ? g.homeId : g.awayId) === teamId) won++;
    if (won >= Math.floor(bestOf / 2) + 1) return 'w';
  }
  return best;
}

/** Coefficient points earned by a club this season. */
export function euroPoints(fixtures: Fixture[], teamId: number): number {
  let pts = 0;
  for (const f of fixtures) {
    if (!f.result || (f.homeId !== teamId && f.awayId !== teamId)) continue;
    const mine = f.homeId === teamId ? f.result.homeScore : f.result.awayScore;
    const theirs = f.homeId === teamId ? f.result.awayScore : f.result.homeScore;
    if (mine > theirs) pts += EUROPE.coeffWin;
  }
  return pts + (EUROPE.coeffStage[stageReached(fixtures, teamId)] ?? 0);
}

/** Knockout series of a competition, as bracket records for the UI and the archive. */
export function euroTies(state: GameState, compId: string, season = state.meta.season): PlayoffTie[] {
  const out: PlayoffTie[] = [];
  for (const s of euroSeries(state, compId, season)) {
    if (!s.games.length) continue;
    const legs: [number, number][] = s.games
      .filter((f) => f.result)
      .map((f) => (f.homeId === s.status.a ? [f.result!.homeScore, f.result!.awayScore] : [f.result!.awayScore, f.result!.homeScore]));
    const round = s.stage === 'f' && s.tie === 1 ? 'Finale 3º posto' : STAGE_LABEL[s.stage];
    const note = [s.status.bestOf > 1 ? `serie ${s.status.winsA}-${s.status.winsB}` : '', s.neutral ? 'campo neutro' : ''].filter(Boolean).join(' · ');
    out.push({ round, homeId: s.status.a, awayId: s.status.b, legs, winnerId: s.status.winner ?? -1, ...(note ? { note } : {}) });
  }
  return out;
}

/**
 * European competition a club plays this season, if any. In the off-season,
 * the one it qualified for (the draw is made when the season starts).
 */
export function teamEuroComp(state: GameState, teamId: number, season = state.meta.season): string | null {
  const comp = state.competitions.find((c) => c.season === season && c.type === 'europe' && c.teamIds.includes(teamId));
  if (comp) return comp.id;
  if (state.meta.phase !== 'offseason' || season !== state.meta.season) return null;
  for (const [id, ids] of qualifyEurope(state, season)) if (ids.includes(teamId)) return id;
  return null;
}

/** End of season: archive of each competition (called before fixtures are pruned). */
export function closeEurope(state: GameState, season: number, topScorerOf: (compId: string) => EuroSummary['topScorer']): EuroSummary[] {
  const out: EuroSummary[] = [];
  for (const comp of state.competitions.filter((c) => c.season === season && c.type === 'europe')) {
    const final = euroSeries(state, comp.id, season).find((s) => s.stage === 'f' && s.tie === 0);
    if (!final || final.status.winner === null) continue;
    const groups = groupTables(state, comp.id, season);
    const summary: EuroSummary = {
      season,
      compId: comp.id,
      winnerId: final.status.winner,
      runnerUpId: final.status.loser!,
      table: groups.length ? [] : leaguePhaseTable(state, comp.id, season),
      ...(groups.length ? { groups } : {}),
      ties: euroTies(state, comp.id, season),
      topScorer: topScorerOf(comp.id),
    };
    state.europe.push(summary);
    out.push(summary);
    payEuro(state, summary.winnerId, EUROPE.prizes[comp.id].champion);
  }
  return out;
}

/** Form multiplier for European gate receipts (league form). */
export function euroForm(row: StandingRow | undefined): number {
  return formFactor(row);
}
