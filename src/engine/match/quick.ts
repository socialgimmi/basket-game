/**
 * Background games (leagues the user is not watching): the same possession
 * engine as simulate.ts, without the play-by-play. Injuries and ejections are
 * still recorded because the league applies them.
 */

import type { Rng } from '../rng';
import type { MatchResult } from '../types';
import { simulateMatch, type MatchContext, type MatchSideInput } from './simulate';

export function quickSimulateMatch(homeIn: MatchSideInput, awayIn: MatchSideInput, rng: Rng, ctx: MatchContext): MatchResult {
  return simulateMatch(homeIn, awayIn, rng, { ...ctx, noEvents: true });
}
