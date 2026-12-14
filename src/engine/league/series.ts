/**
 * Playoff series shared by domestic playoffs and European competitions:
 * best-of-N with the higher seed at home in the deciding game.
 *
 * Home court: best of 3 → 1-1-1 (higher seed hosts games 1 and 3);
 * best of 5 → 2-2-1; best of 7 → 2-2-1-1-1. A single game is hosted by the
 * higher seed (or played on neutral ground).
 */

import type { Fixture } from '../types';

const PATTERNS: Record<number, boolean[]> = {
  1: [true],
  3: [true, false, true],
  5: [true, true, false, false, true],
  7: [true, true, false, false, true, false, true],
};

/** True when the higher seed hosts game `game` (1-based) of a best-of-`bestOf` series. */
export function higherSeedHosts(game: number, bestOf: number): boolean {
  const p = PATTERNS[bestOf] ?? PATTERNS[1];
  return p[(game - 1) % p.length];
}

export interface SeriesStatus {
  /** Higher seed and lower seed. */
  a: number;
  b: number;
  winsA: number;
  winsB: number;
  bestOf: number;
  winner: number | null;
  loser: number | null;
  /** Games played. */
  played: number;
  /** An unplayed game is already scheduled. */
  pending: boolean;
}

/** Status of a series from its games (in any order). */
export function seriesStatus(games: readonly Fixture[], a: number, b: number, bestOf: number): SeriesStatus {
  let winsA = 0;
  let winsB = 0;
  let played = 0;
  let pending = false;
  for (const f of games) {
    if (!f.result) {
      pending = true;
      continue;
    }
    played++;
    const homeWon = f.result.homeScore > f.result.awayScore;
    const winner = homeWon ? f.homeId : f.awayId;
    if (winner === a) winsA++;
    else if (winner === b) winsB++;
  }
  const need = Math.floor(bestOf / 2) + 1;
  const winner = winsA >= need ? a : winsB >= need ? b : null;
  return { a, b, winsA, winsB, bestOf, winner, loser: winner === null ? null : winner === a ? b : a, played, pending };
}

/** Home and away of the next game of a series. */
export function nextGameSides(status: SeriesStatus): { homeId: number; awayId: number; game: number } {
  const game = status.played + 1;
  return higherSeedHosts(game, status.bestOf) ? { homeId: status.a, awayId: status.b, game } : { homeId: status.b, awayId: status.a, game };
}

/** "3-1" style score of a series from the point of view of `teamId` (or the higher seed). */
export function seriesScore(s: SeriesStatus, teamId?: number): string {
  return teamId === s.b ? `${s.winsB}-${s.winsA}` : `${s.winsA}-${s.winsB}`;
}
