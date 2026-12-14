import { describe, expect, it } from 'vitest';
import { autoTactics } from '../engine/ai/lineup';
import { FINANCE } from '../engine/config';
import {
  attendance,
  chooseSponsor,
  loanCapacity,
  repayLoan,
  seasonTicketDemand,
  takeLoan,
  upgradeTraining,
} from '../engine/finance/finance';
import { generateSquad } from '../engine/generator/world';
import { createGame, squadOf } from '../engine/league/game';
import { playDay, playToEnd } from '../engine/league/round';
import { computeStandings } from '../engine/league/standings';
import { playoffSeries, playoffWinner } from '../engine/league/playoffs';
import { leagueEcon, wageFactor } from '../engine/leagues/economy';
import { dayOfRound, LEAGUE_BY_ID, LEAGUES, leagueRounds, MOVEMENTS, SEASON_DAYS, zonesOf } from '../engine/leagues/leagues';
import { offerRenewal, renewalAsk } from '../engine/market/contracts';
import { joiningSalary } from '../engine/market/transfers';
import { sideFromTactics } from '../engine/match/prepare';
import { quickSimulateMatch } from '../engine/match/quick';
import { simulateMatch } from '../engine/match/simulate';
import { playerOvr } from '../engine/ratings';
import { Rng } from '../engine/rng';
import { finishSeason, startSeason } from '../engine/season/offseason';
import type { GameState, StandingRow } from '../engine/types';

const game = (seed: string, leagues: string[]) => {
  const g = createGame({ seed, managerName: 'Test', userTeamId: 0, saveId: 'test', now: 0, leagues });
  g.teams[0].tactics.autoLineup = true;
  return g;
};

function finalTables(g: GameState): Map<string, StandingRow[]> {
  const m = new Map<string, StandingRow[]>();
  for (const c of g.competitions.filter((x) => x.season === g.meta.season)) m.set(c.id, computeStandings(g.teams, g.fixtures, c.id, g.meta.season));
  return m;
}

describe('calendar', () => {
  it('spreads every league over the shared matchdays, ending on the same day', () => {
    for (const id of ['it1', 'es1', 'lt1', 'gr1']) {
      const l = LEAGUE_BY_ID[id];
      const days = Array.from({ length: leagueRounds(l) }, (_, i) => dayOfRound(l, i + 1));
      expect(new Set(days).size, id).toBe(days.length);
      expect(days[0]).toBe(1);
      expect(days[days.length - 1]).toBe(SEASON_DAYS);
    }
  });

  it('plays the real number of rounds (Lithuania meets four times)', () => {
    const g = game('giri', ['lt1', 'gr1']);
    playToEnd(g);
    const t = finalTables(g);
    expect(t.get('lt1')![0].played).toBe(36);
    expect(t.get('gr1')![0].played).toBe(22);
  }, 60_000);
});

describe('promotion, relegation and playoffs', () => {
  it('Italy: title decided in the playoffs; 2 down from A, the winner and the playoff winner of A2 up', () => {
    const g = game('italia', ['it1', 'it2']);
    playToEnd(g);
    const tables = finalTables(g);
    const a = tables.get('it1')!;
    const b = tables.get('it2')!;
    const champion = playoffWinner(g, 'it1')!;
    const promoted = playoffWinner(g, 'it2')!;
    // The champion comes from the top 8 of the regular season.
    expect(a.slice(0, 8).map((r) => r.teamId)).toContain(champion);
    expect(b.slice(1, 9).map((r) => r.teamId)).toContain(promoted);
    finishSeason(g);
    const league = (id: number) => g.teams[id].leagueId;
    for (const r of a.slice(-2)) expect(league(r.teamId)).toBe('it2');
    for (const r of a.slice(0, 14)) expect(league(r.teamId)).toBe('it1');
    expect(league(b[0].teamId)).toBe('it1');
    expect(league(promoted)).toBe('it1');
    expect(g.teams.filter((t) => t.leagueId === 'it1')).toHaveLength(16);
    expect(g.teams.filter((t) => t.leagueId === 'it2')).toHaveLength(20);
    const aSummary = g.history.find((h) => h.competitionId === 'it1')!;
    expect(aSummary.awards.championId).toBe(champion);
    const scudetto = aSummary.playoffs.find((p) => p.name === 'Playoff scudetto')!;
    expect(scudetto.winnerId).toBe(champion);
    // Quarter-finals and semi-finals best of 5, final best of 7.
    const final = scudetto.ties.find((t) => t.round === 'Finale')!;
    expect(final.legs.length).toBeGreaterThanOrEqual(4);
    expect(final.legs.length).toBeLessThanOrEqual(7);
    for (const t of scudetto.ties.filter((x) => x.round === 'Quarti')) {
      expect(t.legs.length).toBeGreaterThanOrEqual(3);
      expect(t.legs.length).toBeLessThanOrEqual(5);
      // No draws in basketball.
      for (const [x, y] of t.legs) expect(x).not.toBe(y);
    }
    const bSummary = g.history.find((h) => h.competitionId === 'it2')!;
    expect(bSummary.promoted).toHaveLength(2);
    // Relegated clubs get a parachute payment.
    expect(g.teams[a[15].teamId].finances.parachute).toBeGreaterThan(0);
  }, 120_000);

  it('Germany: play-in between 7th and 10th before the quarter-finals', () => {
    const g = game('germania', ['de1']);
    playToEnd(g);
    const top = finalTables(g).get('de1')!;
    const series = playoffSeries(g, 'de1');
    const playIn = series.filter((s) => s.round === 0);
    expect(playIn).toHaveLength(3);
    const ids = new Set(playIn.flatMap((s) => [s.status.a, s.status.b]));
    for (const id of ids) expect(top.slice(6, 10).map((r) => r.teamId)).toContain(id);
    expect(series.filter((s) => s.round === 1)).toHaveLength(4);
    expect(playoffWinner(g, 'de1')).not.toBeNull();
  }, 60_000);

  it('colours the table zones from the rules', () => {
    const z = zonesOf('it2');
    expect(z(1, 16)).toBe('promotion');
    expect(z(5, 16)).toBe('playoff');
    const top = zonesOf('it1');
    expect(top(1, 16)).toBe('playoff');
    expect(top(8, 16)).toBe('playoff');
    expect(top(9, 16)).toBeNull();
    expect(top(16, 16)).toBe('relegation');
    const de = zonesOf('de1'); // play-in: 7th-10th
    expect(de(6, 18)).toBe('playoff');
    expect(de(9, 18)).toBe('playin');
  });
});

describe('quick simulation', () => {
  it('matches the full engine statistics', () => {
    const run = (sim: typeof simulateMatch) => {
      const rng = Rng.fromSeed('confronto');
      let goals = 0;
      let home = 0;
      let n = 0;
      for (let s = 0; s < 5; s++) {
        let id = 1;
        const a = generateSquad(Rng.fromSeed(`qa${s}`), 1, 64 + s * 3, 2027, () => id++);
        const b = a.map((p) => ({ ...p, id: p.id + 10_000, teamId: 2 }));
        const all = Object.fromEntries([...a, ...b].map((p) => [p.id, p]));
        const A = sideFromTactics(1, autoTactics(a, 'classico', false), all);
        const B = sideFromTactics(2, autoTactics(b, 'classico', false), all);
        for (let k = 0; k < 60; k++) {
          const m = sim(A, B, rng.fork(n), { fixtureId: 1, competitionId: 'x', season: 2027, round: 1 });
          goals += m.homeScore + m.awayScore;
          if (m.homeScore > m.awayScore) home++;
          n++;
        }
      }
      return { goals: goals / n, home: home / n };
    };
    const full = run(simulateMatch);
    const quick = run(quickSimulateMatch);
    expect(Math.abs(full.goals - quick.goals)).toBeLessThan(2);
    expect(Math.abs(full.home - quick.home)).toBeLessThan(0.08);
  });

  it('keeps detailed reports only for the user league', () => {
    const g = game('resoconti', ['it1', 'it2']);
    playDay(g);
    const ids = Object.keys(g.results).map(Number);
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) expect(g.fixtures.find((f) => f.id === id)!.competitionId).toBe('it1');
    expect(g.fixtures.filter((f) => f.competitionId === 'it2' && f.result !== null).length).toBeGreaterThan(0);
  });
});

describe('league economies', () => {
  it('scales wages with the league: the same player asks more to join a richer league', () => {
    const g = game('stipendi', ['it1', 'it2']);
    const p = squadOf(g, 25).sort((a, b) => playerOvr(b) - playerOvr(a))[0];
    const seriaA = g.teams.find((t) => t.leagueId === 'it1')!.id;
    const serieB = g.teams.find((t) => t.leagueId === 'it2' && t.id !== p.teamId)!.id;
    expect(joiningSalary(g, p, seriaA)).toBeGreaterThan(joiningSalary(g, p, serieB));
    expect(wageFactor(leagueEcon('es1'))).toBeGreaterThan(wageFactor(leagueEcon('it1')));
    expect(wageFactor(leagueEcon('it2'))).toBeLessThan(0.6);
  });

  it('sells season tickets, pays sponsors, lends money with interest, improves training', () => {
    const g = game('finanza', ['it1']);
    const t = g.teams[0];
    const f = t.finances;
    // Loans: capacity, money in, repaid daily with interest.
    const cap = loanCapacity(t);
    expect(cap).toBeGreaterThan(0);
    expect(takeLoan(g, 0, cap * 2).ok).toBe(false);
    const cash = f.cash;
    expect(takeLoan(g, 0, Math.round(cap / 2)).ok).toBe(true);
    expect(f.cash).toBeGreaterThan(cash);
    const remaining = f.bankLoan!.remaining;
    playDay(g);
    expect(f.bankLoan!.remaining).toBeLessThan(remaining);
    expect(f.ledger.interest).toBeGreaterThan(0);
    f.cash += 1e9;
    expect(repayLoan(g, 0).ok).toBe(true);
    expect(f.bankLoan).toBeNull();
    // Training centre.
    const level = f.trainingLevel;
    if (level < 5) {
      expect(upgradeTraining(g, 0).ok).toBe(true);
      expect(f.trainingLevel).toBe(level + 1);
    }
    // Next season: sponsor offers, season tickets sold at the start.
    playToEnd(g);
    finishSeason(g);
    expect(f.sponsorOffers.length).toBe(FINANCE.sponsorOffers);
    expect(chooseSponsor(g, 0, 1).ok).toBe(true);
    expect(f.sponsor).not.toBeNull();
    const demand = seasonTicketDemand(t);
    startSeason(g);
    expect(f.seasonTicketHolders).toBeGreaterThan(0);
    expect(f.seasonTicketHolders).toBeLessThanOrEqual(f.stadiumCapacity * FINANCE.seasonTicketMaxShare);
    expect(Math.abs(f.seasonTicketHolders - demand)).toBeLessThan(demand * 0.5 + 10);
    expect(f.ledger.seasonTickets).toBeGreaterThan(0);
    expect(attendance(t)).toBeGreaterThanOrEqual(f.seasonTicketHolders * 0.99);
  }, 60_000);

  it('players walk away from renewal talks after too many lowball offers', () => {
    const g = game('rinnovi', ['it1']);
    const p = squadOf(g, 0)[2];
    p.contract.expiresSeason = g.meta.season;
    g.teams[0].finances.wageBudget = 1e9;
    const ask = renewalAsk(g, p);
    let res;
    for (let i = 0; i < 6; i++) res = offerRenewal(g, p.id, Math.round(ask * 0.3), 2);
    expect(res).toMatchObject({ ok: false, reason: 'refused' });
    expect(offerRenewal(g, p.id, ask * 2, 2)).toMatchObject({ ok: false, reason: 'refused' });
  });
});

describe('league structure', () => {
  it('has the main European basketball countries with their lower divisions; Italy keeps three levels', () => {
    const byCountry = new Map<string, number[]>();
    for (const l of LEAGUES) byCountry.set(l.country, [...(byCountry.get(l.country) ?? []), l.level]);
    expect([...byCountry.keys()].sort()).toEqual(['de', 'es', 'fr', 'gr', 'it', 'lt', 'rs', 'tr']);
    expect(byCountry.get('it')).toEqual([1, 2, 3]);
    for (const [c, levels] of byCountry) if (c !== 'it') expect(levels, c).toEqual([1, 2]);
    // Every lower division is linked to the one above by promotion and relegation.
    for (const l of LEAGUES.filter((x) => x.level > 1)) {
      const upper = LEAGUES.find((x) => x.country === l.country && x.level === l.level - 1)!;
      expect(MOVEMENTS.some((m) => m.upper === upper.id && m.lower === l.id), l.id).toBe(true);
      expect(l.playoff?.prize, l.id).toBe('promozione');
    }
    // The calendar fits every league.
    for (const l of LEAGUES) expect(leagueRounds(l), l.id).toBeLessThanOrEqual(SEASON_DAYS);
    // The NBA is not one of the playable leagues.
    expect(LEAGUES.some((l) => l.id === 'nba')).toBe(false);
  });
});
