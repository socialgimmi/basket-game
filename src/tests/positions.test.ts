import { describe, expect, it } from 'vitest';
import { pickLineup, positionRating } from '../engine/ai/lineup';
import { PHYSICAL, POSITION_FIT, POSITION_WEIGHTS } from '../engine/config';
import { FORMATIONS, FORMATION_IDS, roleCounts } from '../engine/formations';
import { generatePlayer } from '../engine/generator/player';
import { generateSquad } from '../engine/generator/world';
import { createGame, squadOf } from '../engine/league/game';
import { invalidateRoster } from '../engine/league/roster';
import { addPlayerForRole } from '../engine/market/squad';
import { neededPosition, POSITION_ROLE, positionFit } from '../engine/positions';
import { computeOvr, effectiveAttrs, physicalBonus, playerOvr, positionOvr, typicalWeight } from '../engine/ratings';
import { Rng } from '../engine/rng';
import { POSITIONS, type AttributeKey, type Player, type Position } from '../engine/types';

const small = (seed: string) => createGame({ seed, managerName: 'Test', userTeamId: 0, saveId: 'test', now: 0, leagues: ['it1', 'it2'] });

describe('playing positions', () => {
  it('has OVR weights summing to 1 and a fit matrix with 1 on the diagonal', () => {
    for (const pos of POSITIONS) {
      const sum = Object.values(POSITION_WEIGHTS[pos]).reduce((a, b) => a + (b ?? 0), 0);
      expect(sum).toBeCloseTo(1, 6);
      expect(POSITION_FIT[pos][pos]).toBe(1);
      for (const q of POSITIONS) expect(POSITION_FIT[pos][q]).toBeLessThanOrEqual(1);
    }
    // Neighbouring positions cost little, opposite ends of the court a lot.
    expect(POSITION_FIT.PG.SG).toBeGreaterThan(0.85);
    expect(POSITION_FIT.PF.C).toBeGreaterThan(0.85);
    expect(POSITION_FIT.PG.C).toBeLessThan(0.6);
    expect(POSITION_FIT.C.PG).toBeLessThan(0.6);
  });

  it('gives every starting five a ball handler and coherent roles', () => {
    for (const f of FORMATION_IDS) {
      const slots = FORMATIONS[f];
      expect(slots).toHaveLength(5);
      expect(slots[0].pos, f).toBe('PG');
      for (const s of slots) expect(POSITION_ROLE[s.pos]).toBe(s.role);
      const c = roleCounts(f);
      expect(c.G + c.F + c.C).toBe(5);
    }
    expect(FORMATIONS.classico.map((s) => s.pos)).toEqual(['PG', 'SG', 'SF', 'PF', 'C']);
    expect(FORMATIONS.smallball.some((s) => s.pos === 'C')).toBe(false);
    expect(FORMATIONS.duecentri.filter((s) => s.pos === 'C')).toHaveLength(2);
  });

  it('generates players whose attributes and height fit their position', () => {
    const rng = Rng.fromSeed('posizioni');
    let id = 1;
    const make = (position: Position) =>
      Array.from({ length: 40 }, () => generatePlayer(rng, { id: id++, role: POSITION_ROLE[position], position, age: 26, targetOvr: 75, season: 2027, teamId: null }));
    const [pg, sg, pf, c] = (['PG', 'SG', 'PF', 'C'] as const).map(make);
    const mean = (ps: Player[], f: (p: Player) => number) => ps.reduce((s, p) => s + f(p), 0) / ps.length;
    const attr = (ps: Player[], k: AttributeKey) => mean(ps, (p) => p.attrs[k]);
    expect(pg[0].role).toBe('G');
    expect(c[0].role).toBe('C');
    for (const p of [...pg, ...sg, ...pf, ...c]) expect(Math.abs(playerOvr(p) - 75)).toBeLessThanOrEqual(1);
    expect(attr(pg, 'passing')).toBeGreaterThan(attr(c, 'passing') + 10);
    expect(attr(pg, 'ballHandling')).toBeGreaterThan(attr(pf, 'ballHandling') + 10);
    expect(attr(sg, 'threePoint')).toBeGreaterThan(attr(c, 'threePoint') + 15);
    expect(attr(c, 'rebounding')).toBeGreaterThan(attr(pg, 'rebounding') + 15);
    expect(attr(c, 'block')).toBeGreaterThan(attr(sg, 'block') + 15);
    expect(mean(c, (p) => p.height)).toBeGreaterThan(mean(pg, (p) => p.height) + 15);
    // The same attributes rate differently in another position.
    expect(mean(c, (p) => computeOvr(p.attrs, 'PG'))).toBeLessThan(mean(c, (p) => computeOvr(p.attrs, 'C')) - 10);
  });

  it('gives realistic heights by position', () => {
    let id = 1;
    const players = Array.from({ length: 30 }, (_, i) => generateSquad(Rng.fromSeed(`alt${i}`), 1, 70, 2027, () => id++)).flat();
    const mean = (pos: Position) => {
      const xs = players.filter((p) => p.position === pos).map((p) => p.height);
      return xs.reduce((a, b) => a + b, 0) / xs.length;
    };
    expect(mean('PG')).toBeGreaterThan(180);
    expect(mean('PG')).toBeLessThan(195);
    expect(mean('C')).toBeGreaterThan(203);
    expect(mean('C')).toBeLessThan(220);
    expect(mean('PG')).toBeLessThan(mean('SG'));
    expect(mean('SF')).toBeLessThan(mean('PF'));
    expect(mean('PF')).toBeLessThan(mean('C'));
  });

  it('builds squads covering every position', () => {
    let id = 1;
    const squad = generateSquad(Rng.fromSeed('rosa-posizioni'), 1, 70, 2027, () => id++);
    expect(squad.length).toBeGreaterThanOrEqual(12);
    expect(squad.length).toBeLessThanOrEqual(15);
    const count = (pos: Position) => squad.filter((p) => p.position === pos).length;
    expect(count('C')).toBeGreaterThanOrEqual(2);
    for (const pos of POSITIONS) expect(count(pos), pos).toBeGreaterThanOrEqual(1);
    for (const p of squad) expect(POSITION_ROLE[p.position]).toBe(p.role);
  });

  it('penalises players out of position and rewards learned positions', () => {
    let id = 1;
    const squad = generateSquad(Rng.fromSeed('fuori-ruolo'), 1, 70, 2027, () => id++);
    const c = squad.find((p) => p.position === 'C')!;
    expect(positionFit(c, 'C')).toBe(1);
    expect(positionFit(c, 'PG')).toBeLessThan(0.7);
    expect(positionRating(c, 'PG')).toBeLessThan(positionRating(c, 'C') * 0.8);
    const plain = { ...c, altPositions: [] as Position[] };
    const learned = { ...c, altPositions: ['SF'] as Position[] };
    expect(positionFit(learned, 'SF')).toBeGreaterThan(positionFit(plain, 'SF'));
  });

  it('puts players in their natural positions when the squad allows it', () => {
    let id = 1;
    const squad = generateSquad(Rng.fromSeed('schieramento'), 1, 72, 2027, () => id++);
    const byId = new Map(squad.map((p) => [p.id, p]));
    const { lineup } = pickLineup('classico', squad);
    const natural = lineup.filter((pid, i) => positionFit(byId.get(pid!)!, FORMATIONS.classico[i].pos) >= 0.9).length;
    expect(natural).toBeGreaterThanOrEqual(4);
  });

  it('makes CPU clubs replace the position they are missing', () => {
    const g = small('rinforzi');
    const team = g.teams[3];
    for (const p of squadOf(g, team.id).filter((x) => x.position === 'PG')) p.teamId = null;
    invalidateRoster(g);
    expect(neededPosition(squadOf(g, team.id), 'G')).toBe('PG');
    const added = addPlayerForRole(g, team.id, 'G', Rng.fromSeed('pg'));
    expect(added.position === 'PG' || added.altPositions?.includes('PG')).toBe(true);
  });
});

describe('height and weight', () => {
  const base = (position: Position, height: number, weight: number) => {
    const p = generatePlayer(Rng.fromSeed(`fisico-${position}`), { id: 1, role: POSITION_ROLE[position], position, age: 26, targetOvr: 75, season: 2027, teamId: null });
    return { ...p, height, weight };
  };

  it('weighs players realistically by position', () => {
    let id = 1;
    const players = Array.from({ length: 30 }, (_, i) => generateSquad(Rng.fromSeed(`peso${i}`), 1, 70, 2027, () => id++)).flat();
    const mean = (pos: Position) => {
      const xs = players.filter((p) => p.position === pos).map((p) => p.weight);
      return xs.reduce((a, b) => a + b, 0) / xs.length;
    };
    expect(mean('PG')).toBeGreaterThan(78);
    expect(mean('PG')).toBeLessThan(92);
    expect(mean('C')).toBeGreaterThan(105);
    expect(mean('C')).toBeLessThan(122);
    expect(mean('SF')).toBeLessThan(mean('PF'));
  });

  it('makes a taller centre rebound and protect the rim better, with the same skills', () => {
    const tall = base('C', 218, typicalWeight(218, 'C'));
    const short = base('C', 204, typicalWeight(204, 'C'));
    const a = effectiveAttrs(tall);
    const b = effectiveAttrs(short);
    expect(a.rebounding).toBeGreaterThan(b.rebounding + 8);
    expect(a.block).toBeGreaterThan(b.block + 8);
    expect(playerOvr(tall)).toBeGreaterThan(playerOvr(short) + 3);
    // Height matters much less for a playmaker.
    const pgTall = base('PG', 198, typicalWeight(198, 'PG'));
    const pgShort = base('PG', 184, typicalWeight(184, 'PG'));
    expect(Math.abs(playerOvr(pgTall) - playerOvr(pgShort))).toBeLessThan(playerOvr(tall) - playerOvr(short));
  });

  it('slows down a heavy guard and makes a heavy centre stronger in the post', () => {
    const lean = base('PG', 190, 82);
    const heavy = base('PG', 190, 100);
    expect(effectiveAttrs(heavy).speed).toBeLessThan(effectiveAttrs(lean).speed - 5);
    expect(playerOvr(heavy)).toBeLessThan(playerOvr(lean));
    const c = base('C', 211, 105);
    const bigC = base('C', 211, 125);
    expect(effectiveAttrs(bigC).strength).toBeGreaterThan(effectiveAttrs(c).strength + 5);
    expect(effectiveAttrs(bigC).post).toBeGreaterThan(effectiveAttrs(c).post);
    // Every effect is capped.
    const giant = base('C', 240, 160);
    for (const v of Object.values(physicalBonus(giant.height, giant.weight, 'C'))) expect(Math.abs(v!)).toBeLessThanOrEqual(PHYSICAL.cap);
  });

  it('counts the body for the position played: a guard is undersized at centre', () => {
    const guard = base('SG', 196, typicalWeight(196, 'SG'));
    const asGuard = physicalBonus(guard.height, guard.weight, 'SG');
    const asCentre = physicalBonus(guard.height, guard.weight, 'C');
    expect(asCentre.rebounding!).toBeLessThan(-5);
    expect(Math.abs(asGuard.rebounding ?? 0)).toBeLessThan(1);
    expect(positionOvr(guard, 'C')).toBeLessThan(computeOvr(guard.attrs, 'C'));
  });
});
