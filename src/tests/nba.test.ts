import { describe, expect, it } from 'vitest';
import { NBA } from '../engine/config';
import { createGame, squadOf } from '../engine/league/game';
import { playToEnd } from '../engine/league/round';
import { finishSeason, startSeason } from '../engine/season/offseason';
import { europeanTeams } from '../engine/leagues/leagues';
import { askingPrice } from '../engine/market/negotiation';
import { joiningSalary, rankInSquad } from '../engine/market/transfers';
import { closeNbaSeason, leaveNba, nbaOffseason, nbaPayCut, nbaStandings, nbaStrength, nbaTeams } from '../engine/nba/nba';
import { ageOf, playerOvr, salaryDemand } from '../engine/ratings';
import { Rng } from '../engine/rng';
import { wageFactor, teamEcon } from '../engine/leagues/economy';
import type { GameState, Player } from '../engine/types';

const world = (seed: string) => createGame({ seed, managerName: 'Test', userTeamId: 0, saveId: 'test', now: 0, leagues: ['it1', 'es1', 'nba'] });
const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const players = (g: GameState, nba: boolean) =>
  Object.values(g.players).filter((p) => !p.retired && p.teamId !== null && p.squad === 'senior' && (g.teams[p.teamId].leagueId === 'nba') === nba);

describe('NBA (CPU only)', () => {
  it('has 30 richer, stronger clubs in two conferences, mostly American players', () => {
    const g = world('nba-mondo');
    const teams = nbaTeams(g);
    expect(teams).toHaveLength(30);
    expect(teams.filter((t) => t.conference === 'Ovest')).toHaveLength(15);
    const nba = players(g, true);
    const eu = players(g, false);
    expect(avg(nba.map(playerOvr))).toBeGreaterThan(avg(eu.map(playerOvr)) + 5);
    expect(avg(nba.map((p) => p.contract.salary))).toBeGreaterThan(avg(eu.map((p) => p.contract.salary)) * 5);
    expect(nba.filter((p) => p.regionId === 'us').length / nba.length).toBeGreaterThan(0.6);
    // No coach, no academy, no European calendar.
    for (const t of teams) {
      expect(t.coachId ?? null).toBeNull();
      expect(Object.values(g.players).some((p) => p.teamId === t.id && p.squad === 'youth')).toBe(false);
    }
    expect(g.fixtures.some((f) => g.teams[f.homeId].leagueId === 'nba')).toBe(false);
    // The user cannot pick an NBA club: it is not among the playable leagues.
    expect(europeanTeams(g.teams)).toHaveLength(16 + 18);
  });

  it('simulates an 82-game season, playoffs and a champion', () => {
    const g = world('nba-stagione');
    const half = nbaStandings(g, 0.5);
    const full = nbaStandings(g, 1);
    for (const r of full) expect(r.won + r.lost).toBe(NBA.games);
    expect(full.reduce((s, r) => s + r.won, 0)).toBe(full.reduce((s, r) => s + r.lost, 0));
    expect(avg(half.map((r) => r.won + r.lost))).toBeGreaterThan(35);
    expect(avg(half.map((r) => r.won + r.lost))).toBeLessThan(47);
    // Stronger rosters win more.
    const strongest = [...nbaTeams(g)].sort((a, b) => nbaStrength(g, b.id) - nbaStrength(g, a.id))[0];
    expect(full.findIndex((r) => r.teamId === strongest.id)).toBeLessThan(8);
    expect(full[0].won).toBeGreaterThan(55);
    expect(full.at(-1)!.won).toBeLessThan(28);
    const rec = closeNbaSeason(g)!;
    expect(rec.series).toHaveLength(8 + 4 + 2 + 1);
    const final = rec.series.at(-1)!;
    expect(Math.max(final.winsA, final.winsB)).toBe(4);
    expect([final.a, final.b]).toContain(rec.championId);
    expect(g.nba.history).toHaveLength(1);
    expect(g.news.at(-1)!.text).toContain('NBA');
  });

  it('lets only bench players go, for a buyout, at a much lower salary', () => {
    const g = world('nba-mercato');
    const club = nbaTeams(g)[3];
    const ranked = squadOf(g, club.id).sort((a, b) => playerOvr(b) - playerOvr(a));
    const star = ranked[0];
    const bench = ranked.at(-1)!;
    expect(rankInSquad(g, bench)).toBeGreaterThanOrEqual(NBA.sellableFromRank);
    expect(askingPrice(g, star)).toBeGreaterThan(star.value * 2);
    expect(askingPrice(g, bench)).toBeLessThan(bench.value * 0.5);
    // Moving to Europe he accepts a fraction of his NBA salary, but never less than a European salary for his level.
    const madrid = europeanTeams(g.teams).sort((a, b) => b.reputation - a.reputation)[0];
    const ask = joiningSalary(g, bench, madrid.id);
    expect(ask).toBeLessThanOrEqual(bench.contract.salary);
    expect(ask).toBeGreaterThanOrEqual(salaryDemand(playerOvr(bench), ageOf(bench, g.meta.season), wageFactor(teamEcon(madrid))) * NBA.europePremium * 0.98);
    // Released, he keeps the memory of his NBA salary.
    leaveNba(g, bench);
    expect(bench.teamId).toBeNull();
    expect(bench.exNba?.teamId).toBe(club.id);
    expect(nbaPayCut(bench)).toBeGreaterThan(0.3);
  });

  it('moves players both ways in the summer and makes offers for the user\'s stars', () => {
    const g = world('nba-estate');
    const userStar: Player = squadOf(g, 0).sort((a, b) => playerOvr(b) - playerOvr(a))[0];
    for (const k of Object.keys(userStar.attrs) as (keyof Player['attrs'])[]) userStar.attrs[k] = Math.min(99, userStar.attrs[k] + 12);
    userStar.birthYear = g.meta.season - 23;
    // A few other European stars.
    for (const p of players(g, false).sort((a, b) => playerOvr(b) - playerOvr(a)).slice(0, 12)) p.birthYear = Math.max(p.birthYear, g.meta.season - 27);
    // NBA contracts end: some players leave.
    for (const p of players(g, true)) if (p.contract.expiresSeason <= g.meta.season) p.contract.expiresSeason = g.meta.season - 1;
    g.meta.phase = 'offseason';
    let toNba = 0;
    let toEurope = 0;
    let offers = 0;
    for (let i = 0; i < 3; i++) {
      const r = nbaOffseason(g, Rng.fromSeed(`estate${i}`));
      toNba += r.toNba;
      toEurope += r.toEurope;
      offers += r.offersToUser;
    }
    expect(toNba).toBeGreaterThan(0);
    expect(toEurope).toBeGreaterThan(0);
    expect(offers).toBeGreaterThan(0);
    const offer = g.offers.find((o) => o.playerId === userStar.id || o.sellerId === 0)!;
    expect(g.teams[offer.buyerId].leagueId).toBe('nba');
    expect(offer.fee).toBeGreaterThan(0);
    // Rosters stay within the limits; players from the NBA in Europe accepted a lower salary.
    for (const t of nbaTeams(g)) {
      expect(squadOf(g, t.id).length).toBeGreaterThanOrEqual(NBA.rosterTarget);
      expect(squadOf(g, t.id).length).toBeLessThanOrEqual(NBA.rosterMax);
    }
    const arrived = players(g, false).filter((p) => p.exNba);
    expect(arrived.length).toBeGreaterThan(0);
    for (const p of arrived) expect(p.contract.salary).toBeLessThan(p.exNba!.salary);
  });

  it('plays full seasons with the NBA alongside', () => {
    const g = createGame({ seed: 'nba-anni', managerName: 'Test', userTeamId: 0, saveId: 'test', now: 0, leagues: ['it1', 'nba'] });
    for (let s = 0; s < 2; s++) {
      playToEnd(g);
      finishSeason(g);
      startSeason(g);
    }
    expect(g.nba.history.map((h) => h.season)).toEqual([2027, 2028]);
    for (const t of nbaTeams(g)) {
      expect(squadOf(g, t.id).length).toBeGreaterThanOrEqual(NBA.rosterTarget);
      expect(squadOf(g, t.id).length).toBeLessThanOrEqual(NBA.rosterMax + 2);
    }
    // Moves were recorded in both directions.
    const nbaIds = new Set(nbaTeams(g).map((t) => t.id));
    expect(g.transfers.some((t) => t.toTeamId !== null && nbaIds.has(t.toTeamId) && t.fromTeamId !== null && !nbaIds.has(t.fromTeamId))).toBe(true);
    expect(Object.values(g.players).some((p) => p.exNba && p.teamId !== null && !nbaIds.has(p.teamId))).toBe(true);
  }, 120_000);
});
