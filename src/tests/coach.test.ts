import { beforeAll, describe, expect, it } from 'vitest';
import { COACH } from '../engine/config';
import {
  chooseStyle,
  coachBoost,
  coachCards,
  coachGrowth,
  coachOvr,
  coachTactics,
  formationPreference,
  freeCoaches,
  styleFit,
  teamCoach,
} from '../engine/coach/coach';
import { coachTerms, hireCoach, renewCoach, sackCoach } from '../engine/coach/market';
import { cupFixtures, cupRounds, cupTieState } from '../engine/cup/cup';
import { createGame, squadOf } from '../engine/league/game';
import { playToEnd } from '../engine/league/round';
import { finishSeason, startSeason } from '../engine/season/offseason';
import { checkCelebrations } from '../engine/season/review';
import { COACH_STYLES, type GameState } from '../engine/types';

const italy = (seed: string) => createGame({ seed, managerName: 'Test', userTeamId: 0, saveId: 'test', now: 0, leagues: ['it1', 'it2'] });
const serieA = (seed: string) => createGame({ seed, managerName: 'Test', userTeamId: 0, saveId: 'test', now: 0, leagues: ['it1'] });

describe('coaches', () => {
  it('gives every club a coach and keeps a market of free coaches', () => {
    const g = italy('panchine');
    for (const t of g.teams) {
      const c = teamCoach(g, t.id)!;
      expect(c).toBeTruthy();
      expect(c.teamId).toBe(t.id);
      expect(c.contract.salary).toBeGreaterThan(0);
      expect(c.contract.expiresSeason).toBeGreaterThanOrEqual(g.meta.season);
      expect(c.formations.length).toBeGreaterThanOrEqual(1);
      expect(t.tactics.style).toBeDefined();
    }
    expect(freeCoaches(g).length).toBeGreaterThanOrEqual(COACH.freePoolMin);
    // Big clubs have better coaches.
    const avg = (ids: number[]) => ids.reduce((s, id) => s + coachOvr(teamCoach(g, id)!), 0) / ids.length;
    const a = g.teams.filter((t) => t.leagueId === 'it1').map((t) => t.id);
    const c = g.teams.filter((t) => t.leagueId === 'it2').map((t) => t.id);
    expect(avg(a)).toBeGreaterThan(avg(c) + 5);
  });

  it('plays his favourite formation if stubborn, adapts if flexible', () => {
    const g = serieA('moduli');
    const team = g.teams[3];
    const coach = teamCoach(g, team.id)!;
    const squad = squadOf(g, team.id);
    coach.formations = ['jumbo'];
    coach.attrs.adaptability = 5;
    team.familiarity = {};
    expect(coachTactics(g, team, squad).formation).toBe('jumbo');
    // An adaptable coach gives his favourites much less weight than the squad's strengths.
    const stubborn = formationPreference(coach, 'jumbo');
    coach.attrs.adaptability = 100;
    expect(formationPreference(coach, 'jumbo')).toBeLessThan(stubborn / 4);
    expect(formationPreference(coach, 'smallball')).toBe(0);
  });

  it('adapts the style to the squad only when adaptable', () => {
    const g = serieA('stili');
    const team = g.teams[5];
    const coach = teamCoach(g, team.id)!;
    const xi = squadOf(g, team.id).filter((p) => team.tactics.lineup.includes(p.id));
    const fits = COACH_STYLES.map((s) => ({ s, f: styleFit(s, xi) }));
    const worst = fits.reduce((a, b) => (b.f < a.f ? b : a));
    const best = fits.reduce((a, b) => (b.f > a.f ? b : a));
    coach.style = worst.s;
    coach.attrs.adaptability = 5;
    // A stubborn coach keeps his style unless it is far worse than the best one.
    const loyalty = COACH.ownStyleBonus * 0.95 + 0.05;
    if (best.f - worst.f < loyalty) expect(chooseStyle(coach, xi)).toBe(worst.s);
    else expect(styleFit(chooseStyle(coach, xi), xi)).toBeGreaterThan(worst.f + loyalty - 1e-9);
    coach.attrs.adaptability = 100;
    if (best.f - worst.f > 0.2) expect(chooseStyle(coach, xi)).not.toBe(worst.s);
  });

  it('turns attributes into match, card and growth effects', () => {
    const g = serieA('effetti');
    const coach = teamCoach(g, 0)!;
    const xi = squadOf(g, 0).slice(0, 5);
    coach.attrs = { tactics: 90, motivation: 90, fitness: 90, youth: 90, discipline: 90, adaptability: 50 };
    coach.style = 'equilibrato';
    const strong = coachBoost(coach, 'equilibrato', xi);
    expect(strong.attack).toBeGreaterThan(1.02);
    expect(coachCards(coach)).toBeLessThan(1);
    expect(coachGrowth(coach)).toBeGreaterThan(1);
    coach.attrs = { tactics: 30, motivation: 30, fitness: 30, youth: 30, discipline: 30, adaptability: 50 };
    expect(coachBoost(coach, 'equilibrato', xi).attack).toBeLessThan(1);
    expect(coachCards(coach)).toBeGreaterThan(1);
    // Perimeter style: more attack, less defence.
    const off = coachBoost({ ...coach, attrs: { ...coach.attrs, tactics: 60, motivation: 60 } }, 'perimetro', xi);
    expect(off.attack).toBeGreaterThan(off.defense);
  });

  it('hires a free coach, paying off the current one', () => {
    const g = serieA('ingaggio');
    const old = teamCoach(g, 0)!;
    const free = freeCoaches(g).filter((c) => coachTerms(g, c.id, 0).willing).sort((a, b) => coachOvr(b) - coachOvr(a))[0];
    const terms = coachTerms(g, free.id, 0);
    const cash = g.teams[0].finances.cash;
    hireCoach(g, free.id, 0, 2);
    expect(teamCoach(g, 0)!.id).toBe(free.id);
    expect(free.contract.salary).toBe(terms.salary);
    expect(free.contract.expiresSeason).toBe(g.meta.season + 2);
    expect(old.teamId).toBeNull();
    expect(g.teams[0].finances.cash).toBeCloseTo(cash - terms.severance, 0);
    expect(g.teams[0].finances.ledger.staff ?? 0).toBeCloseTo(terms.severance, 0);
    expect(g.news.some((n) => n.kind === 'coach')).toBe(true);
  });

  it('pays a compensation to take a coach under contract, only from a smaller club', () => {
    const g = italy('indennizzo');
    const big = g.teams.filter((t) => t.leagueId === 'it1').sort((a, b) => b.reputation - a.reputation)[0];
    const small = g.teams.filter((t) => t.leagueId === 'it2').sort((a, b) => a.reputation - b.reputation)[0];
    g.meta.userTeamId = small.id;
    const bigCoach = teamCoach(g, big.id)!;
    expect(coachTerms(g, bigCoach.id, small.id).willing).toBe(false);
    // The other way round: the big club takes the small club's coach.
    g.meta.userTeamId = big.id;
    const smallCoach = teamCoach(g, small.id)!;
    smallCoach.reputation = Math.min(smallCoach.reputation, big.reputation - 10);
    g.meta.phase = 'offseason';
    const terms = coachTerms(g, smallCoach.id, big.id);
    expect(terms.willing).toBe(true);
    expect(terms.compensation).toBeGreaterThan(0);
    const smallCash = small.finances.cash;
    hireCoach(g, smallCoach.id, big.id, 3);
    expect(teamCoach(g, big.id)!.id).toBe(smallCoach.id);
    expect(small.finances.cash).toBeCloseTo(smallCash + terms.compensation, 0);
    // The small club appointed someone else at once.
    const replacement = teamCoach(g, small.id)!;
    expect(replacement).toBeTruthy();
    expect(replacement.id).not.toBe(smallCoach.id);
  });

  it('sacks the coach (caretaker on the bench) and renews contracts', () => {
    const g = serieA('esonero');
    const old = teamCoach(g, 0)!;
    const interim = sackCoach(g, 0);
    expect(interim.interim).toBe(true);
    expect(teamCoach(g, 0)!.id).toBe(interim.id);
    expect(old.teamId).toBeNull();
    expect(old.career.at(-1)!.left).toBe('esonerato');
    expect(() => sackCoach(g, 0)).toThrow();
    // Confirming the caretaker makes him a proper coach.
    renewCoach(g, 0, 2);
    expect(teamCoach(g, 0)!.interim).toBeUndefined();
    expect(teamCoach(g, 0)!.contract.expiresSeason).toBe(g.meta.season + 2);
  });

});

describe('national cups and season review', () => {
  let g: GameState;
  let done: GameState;
  beforeAll(() => {
    g = italy('coppa');
    done = structuredClone(g);
    playToEnd(done);
  }, 120_000);

  it('has no cup before mid-season, then a Final Eight with the top 8 of the first half', () => {
    expect(g.competitions.some((c) => c.type === 'cup')).toBe(false);
    const comp = done.competitions.find((c) => c.type === 'cup')!;
    expect(comp.name).toBe('Coppa Italia');
    expect(comp.teamIds).toHaveLength(8);
    for (const id of comp.teamIds) expect(done.teams[id].leagueId).toBe('it1');
  });

  it('plays quarter-finals, semi-finals and final in one neutral-venue weekend', () => {
    const comp = done.competitions.find((c) => c.type === 'cup')!;
    const fixtures = cupFixtures(done, comp.id, comp.season);
    const rounds = cupRounds(comp);
    expect(rounds).toBe(3);
    expect(fixtures).toHaveLength(7);
    expect(fixtures.every((f) => f.result !== null && f.neutral)).toBe(true);
    for (let r = 0; r < rounds; r++) {
      for (const tie of new Set(fixtures.filter((f) => f.cupRound === r).map((f) => f.tie!))) {
        expect(cupTieState(fixtures, r, tie)!.winnerId).not.toBeNull();
      }
    }
    expect(new Set(fixtures.map((f) => Math.floor(f.day))).size).toBe(1);
    // No day has two matches for the same club.
    const seen = new Set<string>();
    for (const f of done.fixtures.filter((x) => x.season === comp.season)) {
      for (const id of [f.homeId, f.awayId]) {
        const key = `${id}:${f.day}`;
        expect(seen.has(key)).toBe(false);
        seen.add(key);
      }
    }
  });

  it('archives the cup and builds the season review', () => {
    const g2 = structuredClone(done);
    finishSeason(g2);
    const cup = g2.cups.at(-1)!;
    expect(cup.name).toBe('Coppa Italia');
    const review = g2.reviews.at(-1)!;
    expect(review.leagues).toHaveLength(2);
    expect(review.cups[0].winnerId).toBe(cup.winnerId);
    expect(review.user.size).toBe(16);
    expect(review.user.position).toBeGreaterThan(0);
    expect(review.user.won + review.user.lost).toBe(30);
    startSeason(g2);
    for (const t of g2.teams) expect(teamCoach(g2, t.id)).toBeTruthy();
  });

  it('does not celebrate first place when the title is decided in the playoffs', () => {
    const s = serieA('festa');
    const league = s.fixtures.filter((f) => f.competitionId === 'it1');
    const lastDay = Math.max(...league.map((f) => f.day));
    for (const f of league) {
      if (f.day >= lastDay) continue;
      const user = f.homeId === 0 ? 'home' : f.awayId === 0 ? 'away' : null;
      f.result = user === 'home' ? { homeScore: 90, awayScore: 70 } : user === 'away' ? { homeScore: 70, awayScore: 90 } : { homeScore: 80, awayScore: 78 };
    }
    checkCelebrations(s, [league.find((f) => f.homeId === 0)!]);
    expect(s.celebrations ?? []).toHaveLength(0);
  });
});
