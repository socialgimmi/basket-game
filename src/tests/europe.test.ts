import { beforeAll, describe, expect, it } from 'vitest';
import { EUROPE, INTL, TEAM_TRAINING } from '../engine/config';
import { EURO_FORMATS, euroTies, groupTables, leaguePhaseTable, qualifyEurope, teamEuroComp } from '../engine/europe/europe';
import { distributeTv, emptyLedger, rollLedgers, tvIncome } from '../engine/finance/finance';
import { callUp, internationalBreak, summerTournaments } from '../engine/intl/intl';
import { createGame, squadOf, youthOf } from '../engine/league/game';
import { nextUserFixture, playDay, playRound, playToEnd, recover } from '../engine/league/round';
import { computeStandings } from '../engine/league/standings';
import { europeanTeams } from '../engine/leagues/leagues';
import { endLoan, transferPlayer } from '../engine/market/transfers';
import { Rng } from '../engine/rng';
import { finishSeason, startSeason } from '../engine/season/offseason';
import { familiarity, practiseFormation, setTeamTraining, unitBoost } from '../engine/training/training';
import type { GameState } from '../engine/types';
import { academyIntake, loanYouth, setScouting } from '../engine/youth/academy';

const small = (seed: string) => createGame({ seed, managerName: 'Test', userTeamId: 0, saveId: 'test', now: 0, leagues: ['it1', 'it2'] });
const COMPS = ['el', 'ec', 'bcl'];

describe('European competitions (full world)', () => {
  let g: GameState;
  let after: GameState;
  beforeAll(() => {
    g = createGame({ seed: 'coppe', managerName: 'Test', userTeamId: 0, saveId: 'test', now: 0 });
    g.teams[0].tactics.autoLineup = true;
    after = structuredClone(g);
    playToEnd(after);
  }, 240_000);

  it('qualifies different clubs for each competition following the country allocation', () => {
    const comps = g.competitions.filter((c) => c.type === 'europe');
    expect(comps.map((c) => c.id).sort()).toEqual([...COMPS].sort());
    const all = comps.flatMap((c) => c.teamIds);
    expect(new Set(all).size).toBe(all.length);
    for (const c of comps) {
      expect(c.teamIds, c.id).toHaveLength(EURO_FORMATS[c.id].size);
      const total = Object.values(EUROPE.allocation[c.id]).reduce((a, b) => a + b, 0);
      expect(total, c.id).toBe(EURO_FORMATS[c.id].size);
    }
    const italians = comps.find((c) => c.id === 'el')!.teamIds.filter((id) => g.teams[id].leagueId === 'it1');
    expect(italians).toHaveLength(EUROPE.allocation.el.it);
    // No club from outside Europe: every participant plays in a European league.
    for (const id of all) expect(g.teams[id].leagueId).toMatch(/^(it|es|fr|de|tr|gr|lt|rs)/);
    for (const id of all) expect(g.teams[id].finances.ledger.uefa).toBeGreaterThan(0);
  });

  it('schedules the regular season on European nights, between clubs of different countries', () => {
    for (const c of g.competitions.filter((x) => x.type === 'europe')) {
      const fmt = EURO_FORMATS[c.id];
      const fx = g.fixtures.filter((f) => f.competitionId === c.id);
      const perGroup = fmt.size / fmt.groups;
      const games = (perGroup - 1) * 2;
      expect(fx).toHaveLength((fmt.size / 2) * games);
      for (const id of c.teamIds) expect(fx.filter((f) => f.homeId === id || f.awayId === id)).toHaveLength(games);
      expect(fx.every((f) => !Number.isInteger(f.day))).toBe(true);
      if (fmt.groups > 1) expect(c.groups).toHaveLength(fmt.groups);
    }
    // Eurolega: 18 clubs, everyone plays everyone home and away (34 rounds).
    expect(g.fixtures.filter((f) => f.competitionId === 'el' && f.homeId === g.competitions.find((c) => c.id === 'el')!.teamIds[0])).toHaveLength(17);
    expect(g.fixtures.filter((f) => f.competitionId === 'it1').every((f) => Number.isInteger(f.day))).toBe(true);
  });

  it('plays play-in, playoffs and Final Four and pays prize money', () => {
    expect(after.meta.phase).toBe('seasonOver');
    // Eurolega: 1-6 to the quarter-finals, 7-10 play-in, 11-18 out.
    const table = leaguePhaseTable(after, 'el');
    expect(table).toHaveLength(18);
    expect(table.every((r) => r.played === 34)).toBe(true);
    const ties = euroTies(after, 'el');
    const pi = ties.filter((t) => t.round === 'Play-in');
    expect(pi.length).toBeGreaterThanOrEqual(3);
    const top6 = new Set(table.slice(0, 6).map((r) => r.teamId));
    const playIn = new Set(table.slice(6, 10).map((r) => r.teamId));
    const out = new Set(table.slice(10).map((r) => r.teamId));
    expect(pi.every((t) => playIn.has(t.homeId) && playIn.has(t.awayId))).toBe(true);
    expect(ties.some((t) => out.has(t.homeId) || out.has(t.awayId))).toBe(false);
    const qf = ties.filter((t) => t.round === 'Quarti');
    expect(qf).toHaveLength(4);
    for (const id of top6) expect(qf.some((t) => t.homeId === id || t.awayId === id)).toBe(true);
    // Best of five: the winner has three wins, two to five games played.
    for (const t of qf) {
      const winsA = t.legs.filter(([a, b]) => a > b).length;
      const winsB = t.legs.length - winsA;
      expect(Math.max(winsA, winsB)).toBe(3);
      expect(t.legs.length).toBeGreaterThanOrEqual(3);
      expect(t.legs.length).toBeLessThanOrEqual(5);
    }
    // Final Four: two semi-finals, third-place game and final, single games.
    expect(ties.filter((t) => t.round === 'Semifinali')).toHaveLength(2);
    expect(ties.filter((t) => t.round === 'Finale')).toHaveLength(1);
    expect(ties.filter((t) => t.round === 'Finale 3º posto')).toHaveLength(1);
    expect(ties.filter((t) => t.round === 'Finale')[0].legs).toHaveLength(1);

    for (const comp of COMPS) {
      const all = euroTies(after, comp);
      expect(all.every((t) => t.winnerId >= 0), comp).toBe(true);
      expect(all.some((t) => t.round === 'Finale'), comp).toBe(true);
      // No draws in basketball.
      expect(all.every((t) => t.legs.every(([a, b]) => a !== b))).toBe(true);
    }
    expect(groupTables(after, 'bcl')).toHaveLength(8);
    expect(groupTables(after, 'ec')).toHaveLength(2);

    // League tables are not affected by European games: 30 games in Serie A.
    expect(computeStandings(after.teams, after.fixtures, 'it1', after.meta.season).every((r) => r.played === 30)).toBe(true);
    const uefa = after.teams.map((t) => t.finances.ledger.uefa);
    expect(Math.max(...uefa)).toBeGreaterThan(EUROPE.prizes.el.start * 2);
  });

  it('archives the winners, qualifies the next season and records each club season', () => {
    const s = structuredClone(after);
    finishSeason(s);
    expect(s.europe).toHaveLength(3);
    const next = qualifyEurope(s, s.meta.season);
    for (const comp of COMPS) expect(next.get(comp)?.length, comp).toBe(EURO_FORMATS[comp].size);
    expect(s.teams.find((t) => t.leagueId === 'it1')!.record?.at(-1)?.position).toBeGreaterThan(0);
    startSeason(s);
    expect(s.competitions.filter((c) => c.type === 'europe' && c.season === s.meta.season)).toHaveLength(3);
    expect(europeanTeams(s.teams).every((t) => (t.finances.years?.length ?? 0) === 1)).toBe(true);
  }, 120_000);

  it('stops "play" at the user\'s next game, European nights included', () => {
    const s = structuredClone(g);
    const comp = teamEuroComp(s, 0);
    let euroSeen = false;
    for (let i = 0; i < 12; i++) {
      const target = nextUserFixture(s)!;
      const id = playRound(s);
      expect(id).toBe(target.id);
      expect(s.fixtures.find((f) => f.id === id)!.result).not.toBeNull();
      expect(s.results[id!]).toBeDefined();
      if (target.competitionId === comp) euroSeen = true;
    }
    if (comp) expect(euroSeen).toBe(true);
  }, 120_000);
});

describe('revenues', () => {
  it('shares TV money: equal part, merit and audience', () => {
    const g = small('tv');
    const league = g.teams.filter((t) => t.leagueId === 'it1');
    const pool = league.reduce((s, t) => s + tvIncome(t), 0);
    distributeTv(g);
    const total = league.reduce((s, t) => s + (t.finances.tvDeal ?? 0), 0);
    expect(total).toBeGreaterThan(pool * 0.9);
    expect(total).toBeLessThan(pool * 1.1);
    const t = league[5];
    t.record = [{ season: 2026, leagueId: 'it1', level: 1, position: 1, size: 16 }];
    distributeTv(g);
    const first = t.finances.tvDeal!;
    t.record = [{ season: 2026, leagueId: 'it1', level: 1, position: 16, size: 16 }];
    distributeTv(g);
    expect(first).toBeGreaterThan(t.finances.tvDeal!);
  });

  it('fines clubs in Europe that spend too much on wages', () => {
    const g = small('ffp');
    const a = g.teams[1];
    const b = g.teams[2];
    for (const t of [a, b]) t.finances.ledger = { ...emptyLedger(), tv: 10_000_000, wages: 12_000_000 };
    rollLedgers(g, new Set([a.id]));
    expect(a.finances.years!.at(-1)!.fine).toBeGreaterThan(0);
    expect(a.finances.ledger.fines).toBeGreaterThan(0);
    expect(b.finances.years!.at(-1)!.fine).toBe(0);
  });
});

describe('training', () => {
  it('makes a practised starting five more effective and an unknown one weaker', () => {
    const g = small('allenamento');
    const t = g.teams[0];
    const f = t.tactics.formation;
    const other = f === 'jumbo' ? 'smallball' : 'jumbo';
    expect(familiarity(t, f)).toBe(100);
    expect(unitBoost(t, other).attack).toBeLessThan(unitBoost(t, f).attack);
    const before = familiarity(t, other);
    practiseFormation(t, other);
    expect(familiarity(t, other)).toBeGreaterThan(before);
    setTeamTraining(g, 0, { focus: 'attacco' });
    expect(unitBoost(t, f).attack).toBeGreaterThan(1);
    expect(unitBoost(t, f).defense).toBeLessThan(1);
    setTeamTraining(g, 0, { focus: 'rimbalzi' });
    expect(unitBoost(t, f).rebound).toBeGreaterThan(1);
  });

  it('changes recovery with the intensity', () => {
    const tired = (intensity: 'bassa' | 'alta') => {
      const g = small('fatica');
      setTeamTraining(g, 0, { intensity });
      // Tired players (as after a run of games) rest for one round.
      const sq = squadOf(g, 0);
      for (const p of sq) p.fitness = 70;
      recover(g);
      return sq.reduce((s, p) => s + p.fitness, 0) / sq.length;
    };
    expect(tired('bassa')).toBeGreaterThan(tired('alta'));
    expect(TEAM_TRAINING.recovery.bassa).toBeGreaterThan(TEAM_TRAINING.recovery.alta);
  });
});

describe('national teams', () => {
  it('calls up 12 players at the FIBA windows and plays games with basketball scores', () => {
    const g = small('nazionali');
    const it = callUp(g, 'it');
    expect(it).toHaveLength(INTL.squadSize);
    const day = INTL.breaks[0];
    // The window is played after the first league day on or past it (here the calendar skips day 7).
    let played = 0;
    while (played < day) played = playDay(g) ?? 99;
    expect(g.intl.matches.length).toBeGreaterThan(10);
    for (const m of g.intl.matches) {
      expect(m.homeGoals).not.toBe(m.awayGoals);
      expect(Math.min(m.homeGoals, m.awayGoals)).toBeGreaterThan(35);
      expect(Math.max(m.homeGoals, m.awayGoals)).toBeLessThan(140);
    }
    const capped = Object.values(g.players).filter((p) => (p.caps ?? 0) > 0);
    expect(capped.length).toBeGreaterThan(50);
    expect(internationalBreak(g, 999)).toEqual([]);
  });

  it('plays the summer tournaments on the FIBA cycle', () => {
    const g = small('mondiale');
    const ids = [2026, 2027, 2028, 2029].map((season) => {
      g.meta.season = season;
      return summerTournaments(g).map((t) => t.id);
    });
    expect(ids.flat().sort()).toEqual(['euro', 'oly', 'wc']);
    const t = g.intl.tournaments.at(-1) ?? g.intl.tournaments[0];
    expect(t.winnerId).toBeTruthy();
    expect(g.intl.nations[t.winnerId].titles?.length).toBeGreaterThan(0);
  });
});

describe('youth management', () => {
  it('scouts the chosen country and role', () => {
    const g = small('osservatori');
    setScouting(g, 0, { regionId: 'lt', role: 'C' });
    const before = new Set(youthOf(g, 0).map((p) => p.id));
    for (let i = 0; i < 6; i++) academyIntake(g, Rng.fromSeed(`intake${i}`));
    const fresh = youthOf(g, 0).filter((p) => !before.has(p.id));
    expect(fresh.length).toBeGreaterThan(5);
    expect(fresh.filter((p) => p.regionId === 'lt').length).toBeGreaterThan(fresh.length * 0.4);
    expect(fresh.filter((p) => p.role === 'C').length).toBeGreaterThan(fresh.length * 0.5);
  });

  it('sends academy players on development loans and gets them back', () => {
    const g = small('prestito');
    const kid = youthOf(g, 0).sort((a, b) => a.birthYear - b.birthYear)[0];
    kid.birthYear = g.meta.season - 18;
    const r = loanYouth(g, kid.id);
    expect(r.ok).toBe(true);
    expect(kid.teamId).not.toBe(0);
    expect(kid.squad).toBe('senior');
    expect(kid.loan?.youth).toBe(true);
    endLoan(g, kid);
    expect(kid.teamId).toBe(0);
    expect(kid.squad).toBe('youth');
  });
});

describe('transfer history', () => {
  it('keeps every move in the player history', () => {
    const g = small('storia');
    const p = squadOf(g, 3)[0];
    transferPlayer(g, p, 4, 1_000_000);
    transferPlayer(g, p, null, 0);
    expect(p.moves).toHaveLength(2);
    expect(p.moves![0]).toMatchObject({ fromTeamId: 3, toTeamId: 4, fee: 1_000_000 });
    expect(p.moves![1].toTeamId).toBeNull();
  });
});
