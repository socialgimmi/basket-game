import type { Fixture, StandingRow, Team } from '../types';

const FORM_LENGTH = 5;

function emptyRow(teamId: number): StandingRow {
  return { teamId, played: 0, won: 0, lost: 0, pointsFor: 0, pointsAgainst: 0, points: 0, form: [] };
}

/**
 * League table from played fixtures of one competition and season (also a
 * group of a European competition, with `group`).
 * Two points per win. Ties: head-to-head wins among the tied clubs, then
 * head-to-head point difference, overall point difference, points scored,
 * then name (FIBA rules).
 */
export function computeStandings(teams: Team[], fixtures: Fixture[], competitionId: string, season: number, group?: number): StandingRow[] {
  const rows = new Map<number, StandingRow>();
  const relevant = fixtures.filter(
    (f) => f.competitionId === competitionId && f.season === season && (group === undefined || f.group === group) && f.leg === undefined,
  );
  for (const f of relevant) {
    if (!rows.has(f.homeId)) rows.set(f.homeId, emptyRow(f.homeId));
    if (!rows.has(f.awayId)) rows.set(f.awayId, emptyRow(f.awayId));
  }
  const played = relevant.filter((f) => f.result !== null).sort((a, b) => a.day - b.day || a.round - b.round || a.id - b.id);
  for (const f of played) {
    const { homeScore: hs, awayScore: as } = f.result!;
    const h = rows.get(f.homeId)!;
    const a = rows.get(f.awayId)!;
    h.played++;
    a.played++;
    h.pointsFor += hs;
    h.pointsAgainst += as;
    a.pointsFor += as;
    a.pointsAgainst += hs;
    const homeWon = hs > as;
    const w = homeWon ? h : a;
    const l = homeWon ? a : h;
    w.won++;
    w.points += 2;
    l.lost++;
    w.form.push('W');
    l.form.push('L');
  }
  const nameOf = new Map(teams.map((t) => [t.id, t.name]));
  const table = [...rows.values()];
  for (const r of table) r.form = r.form.slice(-FORM_LENGTH);

  // Head-to-head among clubs level on points.
  const h2h = new Map<number, { wins: number; diff: number }>();
  const byPoints = new Map<number, number[]>();
  for (const r of table) byPoints.set(r.points, [...(byPoints.get(r.points) ?? []), r.teamId]);
  for (const ids of byPoints.values()) {
    if (ids.length < 2) continue;
    const set = new Set(ids);
    for (const id of ids) h2h.set(id, { wins: 0, diff: 0 });
    for (const f of played) {
      if (!set.has(f.homeId) || !set.has(f.awayId)) continue;
      const d = f.result!.homeScore - f.result!.awayScore;
      const h = h2h.get(f.homeId)!;
      const a = h2h.get(f.awayId)!;
      h.diff += d;
      a.diff -= d;
      if (d > 0) h.wins++;
      else a.wins++;
    }
  }
  const hw = (id: number) => h2h.get(id)?.wins ?? 0;
  const hd = (id: number) => h2h.get(id)?.diff ?? 0;
  return table.sort(
    (x, y) =>
      y.points - x.points ||
      hw(y.teamId) - hw(x.teamId) ||
      hd(y.teamId) - hd(x.teamId) ||
      y.pointsFor - y.pointsAgainst - (x.pointsFor - x.pointsAgainst) ||
      y.pointsFor - x.pointsFor ||
      (nameOf.get(x.teamId) ?? '').localeCompare(nameOf.get(y.teamId) ?? ''),
  );
}
