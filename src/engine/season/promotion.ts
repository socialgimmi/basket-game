/**
 * Promotion and relegation between divisions, following MOVEMENTS
 * (leagues/leagues.ts): the last clubs of the top division go down; the
 * regular-season winner of the second division and the winner of its
 * playoffs go up. The playoffs themselves are real games of the calendar
 * (league/playoffs.ts).
 */

import { FINANCE } from '../config';
import { tvIncome } from '../finance/finance';
import { GROUP_LABELS, LEAGUE_BY_ID, LEAGUES, MOVEMENTS } from '../leagues/leagues';
import { playoffRecord, playoffWinner } from '../league/playoffs';
import type { GameState, PlayoffRecord, StandingRow } from '../types';

export interface MovementResult {
  /** team id -> new league id */
  moves: Map<number, string>;
  promoted: Map<string, number[]>;
  relegated: Map<string, number[]>;
  /** Playoff records by league id (shown in that league's history). */
  playoffs: Map<string, PlayoffRecord[]>;
}

/** Final tables of every competition of the season, keyed by competition id. */
export type Tables = Map<string, StandingRow[]>;

export function resolveMovements(state: GameState, tables: Tables): MovementResult {
  const res: MovementResult = { moves: new Map(), promoted: new Map(), relegated: new Map(), playoffs: new Map() };
  const present = new Set(state.teams.map((t) => t.leagueId));
  for (const l of LEAGUES) {
    if (!present.has(l.id)) continue;
    const rec = playoffRecord(state, l.id);
    if (rec) res.playoffs.set(l.id, [rec]);
  }
  for (const rule of MOVEMENTS) {
    if (!present.has(rule.upper) || !present.has(rule.lower)) continue;
    const upper = (tables.get(rule.upper) ?? []).map((r) => r.teamId);
    const lower = (tables.get(rule.lower) ?? []).map((r) => r.teamId);
    if (!upper.length || !lower.length) continue;
    const down = upper.slice(-rule.relegateDirect);
    const up = lower.slice(0, rule.promoteDirect);
    if (rule.playoffPromotes) {
      const w = playoffWinner(state, rule.lower);
      const extra = w !== null && !up.includes(w) ? w : lower.find((id) => !up.includes(id));
      if (extra !== undefined) up.push(extra);
    }
    // Keep the league sizes: as many go up as come down.
    while (up.length > down.length) up.pop();
    for (const id of down) res.moves.set(id, rule.lower);
    for (const id of up) res.moves.set(id, rule.upper);
    res.relegated.set(rule.upper, down);
    res.promoted.set(rule.lower, up);
  }
  return res;
}

export function applyMovements(state: GameState, res: MovementResult): void {
  for (const [teamId, leagueId] of res.moves) {
    const t = state.teams[teamId];
    const from = LEAGUE_BY_ID[t.leagueId];
    const to = LEAGUE_BY_ID[leagueId];
    if (!from || !to) continue;
    const promoted = to.level < from.level;
    t.finances.parachute = promoted ? 0 : Math.round(tvIncome(t) * FINANCE.parachuteShare);
    t.leagueId = leagueId;
    t.group = null;
    const mid = (to.reputation[0] + to.reputation[1]) / 2;
    t.reputation = Math.round(Math.max(1, Math.min(100, t.reputation + (promoted ? 1 : -1) * FINANCE.promotionReputation)));
    t.baseReputation = Math.round((t.baseReputation + mid) / 2);
  }
  // Parachutes last one season.
  for (const t of state.teams) if (!res.moves.has(t.id)) t.finances.parachute = 0;
  regroup(state);
}

const ZONE_ORDER = { N: 0, C: 1, S: 2 } as const;

/** Splits grouped leagues into groups: by zone (north to south), then keeping old groups when possible. */
export function regroup(state: GameState): void {
  for (const l of Object.values(LEAGUE_BY_ID)) {
    if (l.groups <= 1) continue;
    const teams = state.teams.filter((t) => t.leagueId === l.id);
    teams.sort(
      (a, b) =>
        ZONE_ORDER[a.zone ?? 'C'] - ZONE_ORDER[b.zone ?? 'C'] ||
        (a.group ?? 'Z').localeCompare(b.group ?? 'Z') ||
        a.id - b.id,
    );
    const per = Math.ceil(teams.length / l.groups);
    teams.forEach((t, i) => (t.group = GROUP_LABELS[Math.min(l.groups - 1, Math.floor(i / per))]));
  }
}
