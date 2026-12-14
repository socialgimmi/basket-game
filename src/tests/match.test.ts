import { describe, expect, it } from 'vitest';
import { autoTactics, isAvailable, pickLineup, repairTactics } from '../engine/ai/lineup';
import { LINEUP } from '../engine/config';
import { FORMATIONS, FORMATION_IDS } from '../engine/formations';
import { generateSquad, generateWorld } from '../engine/generator/world';
import { sideFromTactics } from '../engine/match/prepare';
import { simulateMatch, type MatchSideInput } from '../engine/match/simulate';
import { positionFit } from '../engine/positions';
import { Rng } from '../engine/rng';
import type { FormationId, MatchResult, Player } from '../engine/types';

const SEASON = 2027;

/** Builds a squad of the given strength; ids start at `firstId`. */
function makeSquad(seed: string, teamId: number, strength: number, firstId: number): Player[] {
  let id = firstId;
  return generateSquad(Rng.fromSeed(seed), teamId, strength, SEASON, () => id++);
}

/** An exact copy of a squad under another team and other ids: a perfectly equivalent opponent. */
function cloneSquad(squad: Player[], teamId: number, idOffset: number): Player[] {
  return squad.map((p) => ({ ...structuredClone(p), id: p.id + idOffset, teamId }));
}

function side(squad: Player[], teamId: number, formation: FormationId, choose = false): MatchSideInput {
  const tactics = autoTactics(squad, formation, choose);
  const byId = Object.fromEntries(squad.map((p) => [p.id, p]));
  return sideFromTactics(teamId, tactics, byId);
}

const ctx = (i: number) => ({ fixtureId: i, competitionId: 'test', season: SEASON, round: 1 });

function simulateMany(home: MatchSideInput, away: MatchSideInput, n: number, seed: string): MatchResult[] {
  const rng = Rng.fromSeed(seed);
  return Array.from({ length: n }, (_, i) => simulateMatch(home, away, rng.fork(i), ctx(i)));
}

const avg = (rs: MatchResult[], f: (m: MatchResult) => number) => rs.reduce((s, m) => s + f(m), 0) / rs.length;
const pct = (made: number, att: number) => (att ? made / att : 0);

describe('lineup AI', () => {
  const squad = makeSquad('lineup', 1, 70, 1);

  it('fills every starting five with no duplicates, mostly in natural positions', () => {
    for (const f of FORMATION_IDS) {
      const { lineup } = pickLineup(f, squad);
      expect(lineup).toHaveLength(5);
      expect(lineup.every((id) => id !== null)).toBe(true);
      expect(new Set(lineup).size).toBe(5);
      const natural = lineup.filter((id, i) => positionFit(squad.find((p) => p.id === id)!, FORMATIONS[f][i].pos) >= 0.9);
      expect(natural.length, f).toBeGreaterThanOrEqual(3);
    }
  });

  it('never picks injured or suspended players and builds a bench with a backup centre', () => {
    const hurt = structuredClone(squad);
    const best = autoTactics(hurt, 'classico', false).lineup;
    const injured = hurt.find((p) => p.id === best[0])!;
    injured.injury = { type: 'Distorsione alla caviglia', matchesRemaining: 3 };
    const banned = hurt.find((p) => p.id === best[3])!;
    banned.suspension = 1;
    const t = autoTactics(hurt, 'classico', true);
    expect(t.lineup).not.toContain(injured.id);
    expect(t.lineup).not.toContain(banned.id);
    expect(t.bench).not.toContain(injured.id);
    expect(t.bench.length).toBeLessThanOrEqual(LINEUP.benchSize);
    expect(t.bench.length).toBeGreaterThanOrEqual(5);
    expect(t.bench.some((id) => hurt.find((p) => p.id === id)!.role === 'C')).toBe(true);
    for (const id of t.bench) expect(t.lineup).not.toContain(id);
  });

  it('repairs a manual lineup with unavailable players', () => {
    const copy = structuredClone(squad);
    const t = autoTactics(copy, 'smallball', false);
    const out = copy.find((p) => p.id === t.lineup[2])!;
    out.injury = { type: 'Frattura', matchesRemaining: 10 };
    const fixed = repairTactics({ ...t, autoLineup: false }, copy);
    expect(fixed.lineup).not.toContain(out.id);
    expect(fixed.lineup.every((id) => id !== null && isAvailable(copy.find((p) => p.id === id)!))).toBe(true);
    expect(new Set([...fixed.lineup, ...fixed.bench]).size).toBe(5 + fixed.bench.length);
  });
});

describe('simulateMatch', () => {
  const squadA = makeSquad('equal', 1, 70, 1);
  const squadB = cloneSquad(squadA, 2, 10_000);
  const home = side(squadA, 1, 'classico');
  const away = side(squadB, 2, 'classico');

  it('is deterministic for a given seed', () => {
    const a = simulateMatch(home, away, Rng.fromSeed('m'), ctx(1));
    const b = simulateMatch(home, away, Rng.fromSeed('m'), ctx(1));
    expect(a).toEqual(b);
  });

  it('does not modify the input players', () => {
    const before = JSON.stringify(squadA);
    simulateMany(home, away, 20, 'pure');
    expect(JSON.stringify(squadA)).toBe(before);
  });

  it('produces consistent box scores and play-by-play', () => {
    for (const m of simulateMany(home, away, 200, 'consistency')) {
      // Never a draw: overtime until there is a winner.
      expect(m.homeScore).not.toBe(m.awayScore);
      expect(m.home.periods).toHaveLength(4 + m.ot);
      expect(m.home.periods.reduce((a, b) => a + b, 0)).toBe(m.homeScore);
      expect(m.away.periods.reduce((a, b) => a + b, 0)).toBe(m.awayScore);
      expect(m.home.points).toBe(m.homeScore);
      for (const [teamId, t, score] of [
        [1, m.home, m.homeScore],
        [2, m.away, m.awayScore],
      ] as const) {
        const lines = m.players.filter((l) => l.teamId === teamId);
        // Points = 2 × twos + 3 × threes + free throws, players add up to the team.
        expect(2 * (t.fgm - t.tpm) + 3 * t.tpm + t.ftm).toBe(score);
        expect(lines.reduce((s, l) => s + l.points, 0)).toBe(score);
        expect(lines.reduce((s, l) => s + l.oreb + l.dreb, 0)).toBe(t.oreb + t.dreb);
        expect(lines.reduce((s, l) => s + l.assists, 0)).toBe(t.assists);
        expect(t.tpm).toBeLessThanOrEqual(t.tpa);
        expect(t.fgm).toBeLessThanOrEqual(t.fga);
        expect(t.ftm).toBeLessThanOrEqual(t.fta);
        expect(t.assists).toBeLessThanOrEqual(t.fgm);
        // Five starters; 200 minutes in regulation (25 per overtime period).
        expect(lines.filter((l) => l.started)).toHaveLength(5);
        const minutes = lines.reduce((s, l) => s + l.minutes, 0);
        expect(Math.abs(minutes - (200 + 25 * m.ot))).toBeLessThanOrEqual(3);
        // Plus/minus of the five on the court sums to five times the margin.
        const margin = teamId === 1 ? m.homeScore - m.awayScore : m.awayScore - m.homeScore;
        expect(lines.reduce((s, l) => s + l.plusMinus, 0)).toBe(5 * margin);
        for (const l of lines) {
          expect(l.fouls).toBeLessThanOrEqual(5);
          expect(l.minutes).toBeLessThanOrEqual(40 + 5 * m.ot);
        }
      }
      // Events are in chronological order and scores match the result.
      for (let i = 1; i < m.events.length; i++) expect(m.events[i - 1].time).toBeLessThanOrEqual(m.events[i].time);
      const last = m.events.at(-1)!;
      expect(last.score).toEqual([m.homeScore, m.awayScore]);
      const baskets = m.events.filter((e) => e.type === 'basket' && e.teamId === 1);
      expect(baskets).toHaveLength(m.home.fgm);
    }
  });

  /**
   * Statistical test: 2000 games between equivalent teams (10 squads of
   * strength 62-78, each against an exact copy of itself). Targets from
   * European basketball (Eurolega and the national leagues): about 80 points
   * per team, 70-75 possessions, 35-37% from three, home teams win ~58%.
   * If this fails after changing config.ts, retune MATCH.
   */
  it('produces realistic results between equivalent teams (2000 games)', () => {
    const results: MatchResult[] = [];
    for (let s = 0; s < 10; s++) {
      const a = makeSquad(`eq-${s}`, 1, 62 + s * 1.8, 1);
      const b = cloneSquad(a, 2, 10_000);
      results.push(...simulateMany(side(a, 1, 'classico'), side(b, 2, 'classico'), 200, `stats-${s}`));
    }
    const points = avg(results, (m) => (m.homeScore + m.awayScore) / 2);
    const possessions = avg(results, (m) => (m.home.possessions + m.away.possessions) / 2);
    const homeWins = results.filter((m) => m.homeScore > m.awayScore).length / results.length;
    const overtime = results.filter((m) => m.ot > 0).length / results.length;
    const tot = (f: (t: MatchResult['home']) => number) => results.reduce((s, m) => s + f(m.home) + f(m.away), 0);
    const three = pct(tot((t) => t.tpm), tot((t) => t.tpa));
    const two = pct(tot((t) => t.fgm - t.tpm), tot((t) => t.fga - t.tpa));
    const ft = pct(tot((t) => t.ftm), tot((t) => t.fta));
    const per = (f: (t: MatchResult['home']) => number) => tot(f) / (2 * results.length);
    const margin = avg(results, (m) => Math.abs(m.homeScore - m.awayScore));

    console.info('[match stats]', { points, possessions, homeWins, overtime, three, two, ft, reb: per((t) => t.oreb + t.dreb), ast: per((t) => t.assists), tov: per((t) => t.turnovers), fta: per((t) => t.fta), margin });

    expect(points).toBeGreaterThan(76);
    expect(points).toBeLessThan(90);
    expect(possessions).toBeGreaterThan(66);
    expect(possessions).toBeLessThan(80);
    expect(three).toBeGreaterThan(0.32);
    expect(three).toBeLessThan(0.4);
    expect(two).toBeGreaterThan(0.48);
    expect(two).toBeLessThan(0.6);
    expect(ft).toBeGreaterThan(0.7);
    expect(ft).toBeLessThan(0.82);
    expect(homeWins).toBeGreaterThan(0.52);
    expect(homeWins).toBeLessThan(0.65);
    expect(overtime).toBeGreaterThan(0.02);
    expect(overtime).toBeLessThan(0.1);
    expect(per((t) => t.oreb + t.dreb)).toBeGreaterThan(30);
    expect(per((t) => t.oreb + t.dreb)).toBeLessThan(42);
    expect(per((t) => t.turnovers)).toBeGreaterThan(9);
    expect(per((t) => t.turnovers)).toBeLessThan(16);
    expect(per((t) => t.fta)).toBeGreaterThan(14);
    expect(per((t) => t.fta)).toBeLessThan(26);
    expect(margin).toBeGreaterThan(7);
    expect(margin).toBeLessThan(15);
  }, 120_000);

  it('lets the stronger team win much more often', () => {
    const strong = makeSquad('strong', 1, 78, 1);
    const weak = makeSquad('weak', 2, 64, 10_000);
    const results = simulateMany(side(strong, 1, 'classico', true), side(weak, 2, 'classico', true), 300, 'gap');
    const strongWins = results.filter((m) => m.homeScore > m.awayScore).length / results.length;
    expect(strongWins).toBeGreaterThan(0.8);
    expect(strongWins).toBeLessThan(1); // upsets still happen
    expect(avg(results, (m) => m.homeScore - m.awayScore)).toBeGreaterThan(8);
  });

  it('keeps every starting five within a reasonable scoring range, none dominant', () => {
    for (const f of FORMATION_IDS) {
      const results = simulateMany(side(squadA, 1, f), side(squadB, 2, 'classico'), 150, `form-${f}`);
      const points = avg(results, (m) => (m.homeScore + m.awayScore) / 2);
      expect(points, f).toBeGreaterThan(70);
      expect(points, f).toBeLessThan(95);
      const wins = results.filter((m) => m.homeScore > m.awayScore).length / results.length;
      expect(wins, f).toBeGreaterThan(0.3);
      expect(wins, f).toBeLessThan(0.85);
    }
  }, 60_000);

  it('gives realistic scores across a generated league', () => {
    const world = generateWorld('league-avg', ['it1']);
    const sides = world.teams.map((t) => {
      const squad = Object.values(world.players).filter((p) => p.teamId === t.id && p.squad === 'senior');
      return side(squad, t.id, 'classico', true);
    });
    const rng = Rng.fromSeed('league');
    const all: MatchResult[] = [];
    for (let h = 0; h < sides.length; h++) {
      for (let a = 0; a < sides.length; a++) {
        if (h !== a) all.push(simulateMatch(sides[h], sides[a], rng.fork(all.length), ctx(all.length)));
      }
    }
    const points = avg(all, (m) => (m.homeScore + m.awayScore) / 2);
    expect(points).toBeGreaterThan(74);
    expect(points).toBeLessThan(90);
    // Blowouts and close games both happen.
    expect(all.some((m) => Math.abs(m.homeScore - m.awayScore) >= 25)).toBe(true);
    expect(all.filter((m) => Math.abs(m.homeScore - m.awayScore) <= 5).length / all.length).toBeGreaterThan(0.15);
    for (const m of all) {
      expect(Math.min(m.homeScore, m.awayScore)).toBeGreaterThan(40);
      expect(Math.max(m.homeScore, m.awayScore)).toBeLessThan(140);
    }
  });
});
