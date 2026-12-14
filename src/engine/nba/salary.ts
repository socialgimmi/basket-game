/**
 * Salaries of players moving from the NBA to Europe. Kept apart from
 * nba/nba.ts so that the market code can use it without import cycles.
 */

import { NBA } from '../config';
import { ageOf, playerOvr, roundMoney, salaryDemand } from '../ratings';
import { Rng } from '../rng';
import type { Player } from '../types';

/** Share of his NBA salary a player accepts to play in Europe (fixed per player). */
export function nbaSalaryCut(seed: string, playerId: number): number {
  return Rng.fromSeed(`${seed}:nba-cut:${playerId}`).float(...NBA.salaryCut);
}

/**
 * Salary an NBA player (or one just released by an NBA club) asks to play
 * in Europe: a fraction of his NBA salary, never less than what his level is
 * worth in the buyer's league plus a small premium.
 */
export function salaryFromNba(seed: string, season: number, p: Player, nbaSalary: number, buyerWageFactor: number): number {
  const european = salaryDemand(playerOvr(p), ageOf(p, season), buyerWageFactor) * NBA.europePremium;
  return roundMoney(Math.min(nbaSalary, Math.max(european, nbaSalary * nbaSalaryCut(seed, p.id))));
}
