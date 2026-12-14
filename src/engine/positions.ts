import { ALT_POSITION_CHANCE, ALT_POSITION_FIT, GENERATION, POSITION_FIT, POSITION_SHARE } from './config';
import type { Rng } from './rng';
import { POSITIONS, type Player, type Position, type Role } from './types';

/** Short Italian label of each position (as in Italian basketball). */
export const POSITION_LABEL: Record<Position, string> = {
  PG: 'PM',
  SG: 'G',
  SF: 'AP',
  PF: 'AG',
  C: 'C',
};

/** Full Italian name of each position. */
export const POSITION_NAME: Record<Position, string> = {
  PG: 'Playmaker',
  SG: 'Guardia',
  SF: 'Ala piccola',
  PF: 'Ala grande',
  C: 'Centro',
};

/** Macro role of each position (used for squad depth and filters). */
export const POSITION_ROLE: Record<Position, Role> = {
  PG: 'G',
  SG: 'G',
  SF: 'F',
  PF: 'F',
  C: 'C',
};

/** Italian names of the roles. */
export const ROLE_NAME: Record<Role, string> = { G: 'Esterni', F: 'Ali', C: 'Centri' };
export const ROLE_LABEL: Record<Role, string> = { G: 'EST', F: 'ALI', C: 'CEN' };

export function positionsOfRole(role: Role): Position[] {
  return POSITIONS.filter((p) => POSITION_ROLE[p] === role);
}

export function isPosition(x: string): x is Position {
  return (POSITIONS as readonly string[]).includes(x);
}

/** How well a player fits a position (1 = natural position). */
export function positionFit(p: Pick<Player, 'position' | 'altPositions'>, pos: Position): number {
  if (p.position === pos) return 1;
  const base = POSITION_FIT[p.position][pos];
  return p.altPositions?.includes(pos) ? Math.max(base, ALT_POSITION_FIT) : base;
}

/** Random position within a role, following POSITION_SHARE. */
export function randomPosition(rng: Rng, role: Role): Position {
  return rng.weighted(positionsOfRole(role), (p) => POSITION_SHARE[p]);
}

/**
 * The position of a role a squad is shortest of: target = role template ×
 * position share. Used to keep playmakers and guards, small and power
 * forwards balanced in every club.
 */
export function neededPosition(squad: readonly Pick<Player, 'position'>[], role: Role): Position {
  let best = positionsOfRole(role)[0];
  let gap = -Infinity;
  for (const pos of positionsOfRole(role)) {
    const target = GENERATION.rosterTemplate[role] * POSITION_SHARE[pos];
    const have = squad.filter((p) => p.position === pos).length;
    const g = (target - have) / target;
    if (g > gap) {
      gap = g;
      best = pos;
    }
  }
  return best;
}

/**
 * Order in which a generated squad fills a role, so that the starters cover
 * the five positions, then depth alternates.
 */
export const SQUAD_POSITION_ORDER: Record<Role, Position[]> = {
  G: ['PG', 'SG', 'SG', 'PG', 'SG', 'PG'],
  F: ['SF', 'PF', 'SF', 'PF', 'PF', 'SF'],
  C: ['C'],
};

export function squadPosition(role: Role, index: number): Position {
  const order = SQUAD_POSITION_ORDER[role];
  return order[index % order.length];
}

/** Closely related positions (fit ≥ 0.9), candidates for a second position. */
function relatedPositions(pos: Position): Position[] {
  return POSITIONS.filter((q) => q !== pos && POSITION_FIT[pos][q] >= 0.9);
}

/** Up to two learned positions for a new player. */
export function randomAltPositions(rng: Rng, pos: Position): Position[] {
  const out: Position[] = [];
  for (const q of rng.shuffle(relatedPositions(pos))) {
    if (out.length >= 2) break;
    if (rng.chance(ALT_POSITION_CHANCE)) out.push(q);
  }
  return out;
}

/** Positions sorted from natural to learned, for display. */
export function playerPositions(p: Pick<Player, 'position' | 'altPositions'>): Position[] {
  return [p.position, ...(p.altPositions ?? [])];
}
