import { beforeAll, describe, expect, it } from 'vitest';
import { createGame, squadOf } from '../engine/league/game';
import { playoffCompId, playoffWinner } from '../engine/league/playoffs';
import { nextRound, playRound, playToEnd, seasonFixtures, totalRounds } from '../engine/league/round';
import { doubleRoundRobin } from '../engine/league/schedule';
import { computeStandings } from '../engine/league/standings';
import { playerSeasonTotals, topScorers } from '../engine/league/stats';
import { playerOvr } from '../engine/ratings';
import { Rng } from '../engine/rng';
import type { Fixture, GameState, Team } from '../engine/types';

const newGame = (seed = 'stagione') =>
  createGame({ seed, managerName: 'Test', userTeamId: 0, saveId: 'test', now: 0, leagues: ['it1'] });
const COMP = 'it1';

describe('schedule', () => {
  const ids = Array.from({ length: 16 }, (_, i) => i);
  const pairings = doubleRoundRobin(ids, Rng.fromSeed('cal'));

  it('has 30 rounds of 8 games, each team once per round', () => {
    expect(pairings).toHaveLength(240);
    for (let r = 1; r <= 30; r++) {
      const round = pairings.filter((p) => p.round === r);
      expect(round).toHaveLength(8);
      expect(new Set(round.flatMap((p) => [p.homeId, p.awayId])).size).toBe(16);
    }
  });

  it('makes every pair meet twice, once at home each, one per half', () => {
    for (const a of ids) {
      for (const b of ids) {
        if (a === b) continue;
        const ab = pairings.filter((p) => p.homeId === a && p.awayId === b);
        expect(ab).toHaveLength(1);
        const ba = pairings.find((p) => p.homeId === b && p.awayId === a)!;
        expect(ab[0].round <= 15).not.toBe(ba.round <= 15);
      }
    }
  });

  it('depends on the seed', () => {
    const other = doubleRoundRobin(ids, Rng.fromSeed('altro'));
    expect(other.slice(0, 8)).not.toEqual(pairings.slice(0, 8));
  });
});

describe('standings', () => {
  const teams = [0, 1, 2].map((id) => ({ id, name: `T${id}` }) as Team);
  const fx = (id: number, round: number, homeId: number, awayId: number, hs: number | null, as = 0): Fixture => ({
    id,
    competitionId: 'c',
    season: 1,
    round,
    homeId,
    awayId,
    result: hs === null ? null : { homeScore: hs, awayScore: as },
    day: round,
  });

  it('gives 2 points per win and counts points scored and allowed', () => {
    const fixtures = [fx(1, 1, 0, 1, 80, 70), fx(2, 2, 1, 2, 90, 85), fx(3, 3, 2, 0, 77, 75), fx(4, 4, 0, 2, null)];
    const table = computeStandings(teams, fixtures, 'c', 1);
    for (const r of table) expect(r).toMatchObject({ played: 2, won: 1, lost: 1, points: 2 });
    const t0 = table.find((r) => r.teamId === 0)!;
    expect(t0).toMatchObject({ pointsFor: 155, pointsAgainst: 147, form: ['W', 'L'] });
  });

  it('breaks ties on head-to-head before point difference', () => {
    // T0 beats T1 by 1, T1 crushes T2, T2 beats T0: all 1-1; head-to-head is circular, so point difference decides.
    const circular = [fx(1, 1, 0, 1, 71, 70), fx(2, 2, 1, 2, 100, 60), fx(3, 3, 2, 0, 80, 78)];
    expect(computeStandings(teams, circular, 'c', 1).map((r) => r.teamId)).toEqual([1, 0, 2]);
    // Level on points: head-to-head first, even against a much better point difference.
    const four = [0, 1, 2, 3].map((id) => ({ id, name: `T${id}` }) as Team);
    const games = [fx(1, 1, 0, 1, 71, 70), fx(2, 2, 1, 3, 120, 60), fx(3, 3, 2, 0, 61, 60)];
    expect(computeStandings(four, games, 'c', 1).map((r) => r.teamId)).toEqual([2, 0, 1, 3]);
  });
});

describe('new game', () => {
  it('creates a full season calendar and lineups', () => {
    const g = newGame();
    expect(g.meta.phase).toBe('regular');
    expect(seasonFixtures(g)).toHaveLength(240);
    expect(totalRounds(g)).toBe(30);
    expect(nextRound(g)).toBe(1);
    // The cup and the playoffs are drawn during the season.
    expect(g.competitions.map((c) => c.type)).toEqual(['league']);
    for (const t of g.teams) {
      expect(t.tactics.lineup).toHaveLength(5);
      expect(t.tactics.lineup.every((id) => id !== null)).toBe(true);
    }
    expect(JSON.parse(JSON.stringify(g))).toEqual(g); // fully serialisable
  });
});

describe('full season', () => {
  let g: GameState;
  let firstRound: GameState;
  beforeAll(() => {
    g = newGame();
    playRound(g);
    firstRound = structuredClone(g);
    playToEnd(g);
  }, 120_000);

  it('plays one round at a time', () => {
    expect(seasonFixtures(firstRound).filter((f) => f.result !== null)).toHaveLength(8);
    expect(nextRound(firstRound)).toBe(2);
    expect(Object.keys(firstRound.results)).toHaveLength(8);
  });

  it('plays the regular season, the cup and the playoffs, then ends', () => {
    expect(seasonFixtures(g).every((f) => f.result !== null)).toBe(true);
    expect(nextRound(g)).toBeNull();
    expect(g.meta.phase).toBe('seasonOver');
    expect(playRound(g)).toBeNull();
    expect(g.competitions.some((c) => c.type === 'cup')).toBe(true);
    expect(g.competitions.some((c) => c.id === playoffCompId(COMP))).toBe(true);
    expect(playoffWinner(g, COMP)).not.toBeNull();
  });

  it('produces a coherent table with realistic scores', () => {
    const table = computeStandings(g.teams, g.fixtures, COMP, g.meta.season);
    expect(table).toHaveLength(16);
    let pf = 0;
    let pa = 0;
    for (const r of table) {
      expect(r.played).toBe(30);
      expect(r.won + r.lost).toBe(30);
      expect(r.points).toBe(r.won * 2);
      pf += r.pointsFor;
      pa += r.pointsAgainst;
    }
    expect(pf).toBe(pa);
    const perTeam = pf / 480;
    expect(perTeam).toBeGreaterThan(74);
    expect(perTeam).toBeLessThan(92);
    expect(table[0].won).toBeGreaterThanOrEqual(20);
    expect(table[15].won).toBeLessThanOrEqual(11);
    // No draws.
    for (const f of seasonFixtures(g)) expect(f.result!.homeScore).not.toBe(f.result!.awayScore);
  });

  it('rewards the strongest squads', () => {
    const table = computeStandings(g.teams, g.fixtures, COMP, g.meta.season);
    const strength = (teamId: number) => squadOf(g, teamId).map(playerOvr).sort((a, b) => b - a).slice(0, 8).reduce((s, x) => s + x, 0);
    const byStrength = [...g.teams].sort((a, b) => strength(b.id) - strength(a.id));
    const pos = (id: number) => table.findIndex((r) => r.teamId === id) + 1;
    const top4 = byStrength.slice(0, 4).reduce((s, t) => s + pos(t.id), 0) / 4;
    const bottom4 = byStrength.slice(-4).reduce((s, t) => s + pos(t.id), 0) / 4;
    expect(top4).toBeLessThan(7);
    expect(bottom4).toBeGreaterThan(10);
  });

  it('keeps player stats consistent with results', () => {
    const season = g.meta.season;
    const table = computeStandings(g.teams, g.fixtures, COMP, season);
    for (const team of g.teams) {
      const row = table.find((r) => r.teamId === team.id)!;
      const lines = Object.values(g.players).flatMap((p) => p.stats.filter((x) => x.season === season && x.teamId === team.id && x.competitionId === COMP));
      expect(lines.reduce((a, x) => a + x.points, 0)).toBe(row.pointsFor);
      // 5 starters in each of the 30 games; 200 minutes a game (more with overtime).
      expect(lines.reduce((a, x) => a + x.starts, 0)).toBe(30 * 5);
      const minutes = lines.reduce((a, x) => a + x.minutes, 0);
      expect(minutes).toBeGreaterThanOrEqual(30 * 200 - 30);
      expect(minutes).toBeLessThan(30 * 200 * 1.05);
      // Points = 2 × twos + 3 × threes + free throws.
      const made = lines.reduce((a, x) => a + 2 * (x.fgm - x.tpm) + 3 * x.tpm + x.ftm, 0);
      expect(made).toBe(row.pointsFor);
    }
  });

  it('has a realistic top scorer list', () => {
    const top = topScorers(g, g.meta.season, COMP, 20, true);
    const ppg = (i: number) => top[i].totals.points / top[i].totals.appearances;
    expect(ppg(0)).toBeGreaterThan(15);
    expect(ppg(0)).toBeLessThan(32);
    expect(ppg(19)).toBeGreaterThan(10);
  });

  it('rotates players: 9-11 players get real minutes', () => {
    const season = g.meta.season;
    for (const t of g.teams) {
      const mpg = squadOf(g, t.id)
        .map((p) => playerSeasonTotals(p, season, COMP))
        .map((s) => (s.appearances ? s.minutes / 30 : 0));
      const rotation = mpg.filter((m) => m >= 8).length;
      expect(rotation, t.name).toBeGreaterThanOrEqual(7);
      expect(rotation, t.name).toBeLessThanOrEqual(12);
      expect(Math.max(...mpg), t.name).toBeLessThan(38);
    }
  });

  it('applies injuries, fouls, ejections and fitness', () => {
    const all = Object.values(g.players);
    for (const p of all) {
      expect(p.fitness).toBeGreaterThanOrEqual(0);
      expect(p.fitness).toBeLessThanOrEqual(100);
      expect(p.suspension).toBeGreaterThanOrEqual(0);
      if (p.injury) expect(p.injury.matchesRemaining).toBeGreaterThan(0);
    }
    const results = Object.values(g.results);
    const injuries = results.reduce((s, m) => s + m.events.filter((e) => e.type === 'injury').length, 0);
    expect(injuries).toBeGreaterThan(10);
    // Fouls: about 18-24 per team and game; nobody commits more than 5.
    const fouls = results.reduce((s, m) => s + m.home.fouls + m.away.fouls, 0) / (2 * results.length);
    expect(fouls).toBeGreaterThan(15);
    expect(fouls).toBeLessThan(26);
    for (const m of results) for (const l of m.players) expect(l.fouls).toBeLessThanOrEqual(5);
    // An ejected player misses his team's next game.
    const dayOf = new Map(g.fixtures.map((f) => [f.id, f.day]));
    for (const m of results) {
      for (const e of m.events.filter((x) => x.type === 'ejection')) {
        const day = dayOf.get(m.fixtureId)!;
        const nextFixture = g.fixtures
          .filter((f) => f.season === g.meta.season && (f.homeId === e.teamId || f.awayId === e.teamId) && f.day > day)
          .sort((a, b) => a.day - b.day)[0];
        const next = nextFixture && g.results[nextFixture.id];
        if (!next || g.players[e.playerId].teamId !== e.teamId) continue;
        expect(next.players.some((l) => l.playerId === e.playerId)).toBe(false);
      }
    }
  });

  it('is deterministic', () => {
    const again = newGame();
    playToEnd(again);
    expect(again.fixtures.map((f) => f.result)).toEqual(g.fixtures.map((f) => f.result));
    expect(again.players).toEqual(g.players);
  }, 120_000);
});

describe('user team', () => {
  it('lets the coach pick the starting five, also for the user', () => {
    const g = newGame('manuale');
    const team = g.teams[0];
    const coach = g.coaches[team.coachId!];
    expect(coach).toBeDefined();
    expect(coach.teamId).toBe(0);
    // A lineup forced by hand is replaced by the coach's choice before the game.
    const squad = squadOf(g, 0);
    const worst = squad.filter((p) => !team.tactics.lineup.includes(p.id)).sort((a, b) => playerOvr(a) - playerOvr(b))[0];
    team.tactics = { ...team.tactics, lineup: [worst.id, ...team.tactics.lineup.slice(1)] };
    playRound(g);
    expect(g.teams[0].tactics.lineup).not.toContain(worst.id);
    expect(g.teams[0].tactics.style).toBeDefined();
  });
});
