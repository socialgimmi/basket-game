import { describe, expect, it } from 'vitest';
import { FREE_AGENCY } from '../engine/config';
import { createGame, squadOf } from '../engine/league/game';
import { playToEnd } from '../engine/league/round';
import { europeanTeams } from '../engine/leagues/leagues';
import { cpuSignFreeAgents } from '../engine/market/freeAgents';
import { freeAgentDiscount, joiningSalary, transferPlayer } from '../engine/market/transfers';
import { leaveNba, nbaFreeAgency, nbaTeams } from '../engine/nba/nba';
import { ageOf, playerOvr } from '../engine/ratings';
import { Rng } from '../engine/rng';
import { finishSeason, startSeason } from '../engine/season/offseason';
import type { GameState, Player } from '../engine/types';

const game = (seed: string, leagues: string[]) => createGame({ seed, managerName: 'Test', userTeamId: 0, saveId: 'test', now: 0, leagues });
const freeAgents = (g: GameState) => Object.values(g.players).filter((p) => !p.retired && p.teamId === null && p.squad === 'senior');

/** The best player of a CPU club (not the user's), released. */
function releaseStar(g: GameState): Player {
  const team = europeanTeams(g.teams).find((t) => t.id !== g.meta.userTeamId)!;
  const star = squadOf(g, team.id).sort((a, b) => playerOvr(b) - playerOvr(a))[0];
  transferPlayer(g, star, null, 0);
  return star;
}

describe('free agency', () => {
  it('asks less the longer a player stays without a club', () => {
    const g = game('svincolati-prezzo', ['it1']);
    const p = releaseStar(g);
    g.meta.phase = 'offseason';
    g.meta.marketDay = 0;
    expect(freeAgentDiscount(g, p)).toBe(FREE_AGENCY.summerStart);
    g.meta.marketDay = 4;
    const lateSummer = freeAgentDiscount(g, p);
    expect(lateSummer).toBeLessThan(1);
    g.meta.phase = 'regular';
    g.meta.marketDay = 1;
    const seasonStart = freeAgentDiscount(g, p);
    g.meta.marketDay = 25;
    const midSeason = freeAgentDiscount(g, p);
    expect(seasonStart).toBeLessThan(lateSummer);
    expect(midSeason).toBeLessThan(seasonStart);
    expect(midSeason).toBeGreaterThanOrEqual(FREE_AGENCY.inSeasonFloor);
    // A free agent's demand follows the buyer's league, not his last salary.
    const buyer = europeanTeams(g.teams).find((t) => t.id !== g.meta.userTeamId)!;
    expect(joiningSalary(g, p, buyer.id)).toBeLessThan(p.contract.salary);
  });

  it('a strong free agent finds a club by the first weeks of the season', () => {
    const g = game('svincolati-firma', ['it1', 'it2']);
    g.meta.phase = 'offseason';
    const star = releaseStar(g);
    const formerClub = g.transfers.at(-1)!.fromTeamId;
    const rng = Rng.fromSeed('firma');
    // Five summer days, then league days with his demands falling.
    for (let d = 0; d < 5 && star.teamId === null; d++) {
      g.meta.marketDay = d;
      cpuSignFreeAgents(g, rng);
    }
    g.meta.phase = 'regular';
    for (let d = 1; d <= 12 && star.teamId === null; d++) {
      g.meta.marketDay = d;
      cpuSignFreeAgents(g, rng);
    }
    expect(star.teamId).not.toBeNull();
    expect(star.teamId).not.toBe(formerClub);
    expect(star.teamId).not.toBe(g.meta.userTeamId);
    for (const t of europeanTeams(g.teams)) expect(squadOf(g, t.id).length).toBeLessThanOrEqual(15);
  });

  it('NBA clubs sign free agents better than their weakest player', () => {
    const g = game('svincolati-nba', ['it1', 'nba']);
    g.meta.phase = 'offseason';
    // A good NBA player released by his club.
    const club = nbaTeams(g)[0];
    const p = squadOf(g, club.id).sort((a, b) => playerOvr(b) - playerOvr(a))[2];
    leaveNba(g, p);
    expect(p.teamId).toBeNull();
    nbaFreeAgency(g, Rng.fromSeed('nba-fa'));
    expect(p.teamId).not.toBeNull();
    expect(p.teamId).not.toBe(club.id);
    expect(p.exNba).toBeUndefined();
  });

  it('good players do not stay unsigned and free agents do not pile up', () => {
    const g = game('svincolati-anni', ['it1', 'it2', 'it3', 'es1', 'nba']);
    const counts: number[] = [];
    for (let s = 0; s < 3; s++) {
      playToEnd(g);
      const season = g.meta.season;
      const fa = freeAgents(g);
      counts.push(fa.length);
      // At the end of a season nobody really good is still at home...
      // (veterans past 33 may be left to retire)
      const strong = fa.filter((p) => playerOvr(p) >= 78 && ageOf(p, season) <= 33);
      expect(strong.map((p) => `${playerOvr(p)}/${ageOf(p, season)}/${p.contract.expiresSeason}/${p.exNba ? 'nba' : ''}`)).toEqual([]);
      expect(fa.filter((p) => playerOvr(p) >= 70 && ageOf(p, season) <= 25).length).toBeLessThanOrEqual(2);
      finishSeason(g);
      // ...and nobody stays without a club for more than a season.
      expect(freeAgents(g).filter((p) => p.contract.expiresSeason < g.meta.season - 2).length).toBe(0);
      startSeason(g);
    }
    // The pool stays about the same size instead of growing every year.
    const clubs = europeanTeams(g.teams).length;
    for (const n of counts) expect(n).toBeLessThan(clubs * 3);
    expect(counts[2]).toBeLessThan(counts[1] * 1.5 + clubs / 2);
  }, 240_000);
});
