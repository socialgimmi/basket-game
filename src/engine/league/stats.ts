import { BOX_KEYS, type BoxCounts, type GameState, type Player, type PlayerSeasonStats } from '../types';

export interface StatTotals extends BoxCounts {
  appearances: number;
  starts: number;
  /** Average "valutazione" (PIR) per game (0 if no appearances). */
  avgRating: number;
}

export function emptyBox(): BoxCounts {
  return Object.fromEntries(BOX_KEYS.map((k) => [k, 0])) as unknown as BoxCounts;
}

export function sumStats(lines: PlayerSeasonStats[]): StatTotals {
  const t: StatTotals = { ...emptyBox(), appearances: 0, starts: 0, avgRating: 0 };
  let ratingSum = 0;
  for (const s of lines) {
    t.appearances += s.appearances;
    t.starts += s.starts;
    for (const k of BOX_KEYS) t[k] += s[k] ?? 0;
    ratingSum += s.ratingSum;
  }
  t.avgRating = t.appearances > 0 ? Math.round((ratingSum / t.appearances) * 10) / 10 : 0;
  return t;
}

/** Per-game average of a total (one decimal). */
export function perGame(total: number, games: number): number {
  return games > 0 ? Math.round((total / games) * 10) / 10 : 0;
}

/** Shooting percentage (0-100, one decimal), 0 without attempts. */
export function pct(made: number, attempts: number): number {
  return attempts > 0 ? Math.round((made / attempts) * 1000) / 10 : 0;
}

/** Totals of a player for a season (all teams), optionally one competition. */
export function playerSeasonTotals(p: Player, season: number, competitionId?: string): StatTotals {
  return sumStats(p.stats.filter((s) => s.season === season && (!competitionId || s.competitionId === competitionId)));
}

export interface LeaderRow {
  player: Player;
  /** Team he last played for in that season. */
  teamId: number;
  totals: StatTotals;
}

/** Matches a competition filter: the league id also covers its playoffs ("it1" → "it1-po"). */
export function inCompetition(statComp: string, competitionId?: string): boolean {
  return !competitionId || statComp === competitionId || statComp === `${competitionId}-po`;
}

/** All players with at least one appearance in the season. */
export function seasonLeaders(state: GameState, season: number, competitionId?: string, exact = false): LeaderRow[] {
  const rows: LeaderRow[] = [];
  for (const p of Object.values(state.players)) {
    const lines = p.stats.filter((s) => s.season === season && (exact ? !competitionId || s.competitionId === competitionId : inCompetition(s.competitionId, competitionId)));
    if (lines.length === 0) continue;
    rows.push({ player: p, teamId: lines[lines.length - 1].teamId, totals: sumStats(lines) });
  }
  return rows;
}

/** Minimum games for the per-game leaderboards: 40% of the games of the most used player. */
export function minGames(rows: LeaderRow[]): number {
  const max = rows.reduce((m, r) => Math.max(m, r.totals.appearances), 0);
  return Math.max(1, Math.ceil(max * 0.4));
}

/** Leaders of a per-game statistic (points by default). */
export function statLeaders(
  state: GameState,
  season: number,
  competitionId: string | undefined,
  value: (t: StatTotals) => number = (t) => t.points,
  limit = 20,
  exact = false,
): LeaderRow[] {
  const rows = seasonLeaders(state, season, competitionId, exact);
  const min = minGames(rows);
  return rows
    .filter((r) => r.totals.appearances >= min && value(r.totals) > 0)
    .sort((a, b) => value(b.totals) / b.totals.appearances - value(a.totals) / a.totals.appearances || a.player.id - b.player.id)
    .slice(0, limit);
}

/** Top scorers: points per game (with a minimum of games). */
export function topScorers(state: GameState, season: number, competitionId?: string, limit = 20, exact = false): LeaderRow[] {
  return statLeaders(state, season, competitionId, (t) => t.points, limit, exact);
}

/** Best player of a season by average PIR (with a minimum of games). */
export function mvpCandidates(state: GameState, season: number, competitionId?: string, limit = 10, exact = false): LeaderRow[] {
  return statLeaders(state, season, competitionId, (t) => t.avgRating * t.appearances, limit, exact);
}
