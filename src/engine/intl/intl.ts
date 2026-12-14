/**
 * National teams. They are managed and played by the computer only, but they
 * affect the clubs: the best players of each country are called up during
 * the FIBA windows (fatigue, injury risk), and summer tournaments leave the
 * players who took part a little tired at the start of the next season.
 *
 * Calendar on a four-year cycle (season S ends in the summer of S+1):
 *   - Olympic tournament when S+1 ≡ 0 (mod 4);
 *   - EuroBasket when S+1 ≡ 1 (mod 4), qualifiers in the season before;
 *   - World Cup when S+1 ≡ 3 (mod 4), qualifiers in the season before.
 * The FIBA windows host qualifiers (two games each) or friendlies.
 *
 * National games use a simple normal model on the strength of the called-up
 * players (average OVR of the rotation), with points credited to players.
 */

import { INTL } from '../config';
import { REGIONS, REGION_BY_ID } from '../generator/regions';
import { doubleRoundRobin } from '../league/schedule';
import { pickInjury } from '../match/simulate';
import { playerOvr, scoringSkill } from '../ratings';
import { Rng } from '../rng';
import type { GameState, IntlMatch, IntlState, IntlTournament, NationState, Player, Role } from '../types';

export type Confederation = 'Europa' | 'Americhe' | 'Africa' | 'Oceania';

const AMERICAS = new Set(['us', 'ca', 'ar', 'br', 'do']);
const AFRICA = new Set(['ng', 'sn', 'ml', 'cm']);
const OCEANIA = new Set(['au']);

export function confederationOf(nationId: string): Confederation {
  return AMERICAS.has(nationId) ? 'Americhe' : AFRICA.has(nationId) ? 'Africa' : OCEANIA.has(nationId) ? 'Oceania' : 'Europa';
}

export const NATION_IDS: readonly string[] = REGIONS.map((r) => r.id);

export interface IntlCompDef {
  id: string;
  name: string;
  short: string;
}

export const INTL_COMPS: Record<string, IntlCompDef> = {
  wc: { id: 'wc', name: 'Coppa del Mondo', short: 'Mondiale' },
  euro: { id: 'euro', name: 'EuroBasket', short: 'EuroBasket' },
  oly: { id: 'oly', name: 'Torneo olimpico', short: 'Olimpiadi' },
  wcq: { id: 'wcq', name: 'Qualificazioni Mondiali', short: 'Qual. Mondiali' },
  eurq: { id: 'eurq', name: 'Qualificazioni EuroBasket', short: 'Qual. EuroBasket' },
  friendly: { id: 'friendly', name: 'Amichevole', short: 'Amichevole' },
};

/** Summer of the year after `season`. */
export const isOlympicSeason = (season: number) => (season + 1) % 4 === 0;
export const isEuroSeason = (season: number) => (season + 1) % 4 === 1;
export const isWorldCupSeason = (season: number) => (season + 1) % 4 === 3;

export function nationName(id: string): string {
  return REGION_BY_ID[id]?.name ?? id;
}

/** Name of the next summer tournament after `season` (or null in the year without one). */
export function nextTournamentName(season: number): string | null {
  if (isOlympicSeason(season)) return INTL_COMPS.oly.name;
  if (isEuroSeason(season)) return INTL_COMPS.euro.name;
  if (isWorldCupSeason(season)) return INTL_COMPS.wc.name;
  return null;
}

// ---------------------------------------------------------------------------
// State, call-ups and strength
// ---------------------------------------------------------------------------

export function emptyIntl(): IntlState {
  return { nations: {}, matches: [], tournaments: [], qualifiers: [], nextMatchId: 1 };
}

/** Twelve players: five guards, four forwards, three centres. */
const QUOTAS: Record<Role, number> = { G: 5, F: 4, C: 3 };

/** Players of a nationality who play for a club, best first. */
function eligible(state: GameState, nationId: string): Player[] {
  return Object.values(state.players)
    .filter((p) => !p.retired && p.regionId === nationId && p.teamId !== null && p.squad === 'senior')
    .sort((a, b) => playerOvr(b) - playerOvr(a) || a.id - b.id);
}

/** The best available players by role (12): what a coach would call. */
export function callUp(state: GameState, nationId: string, quotas: Record<Role, number> = QUOTAS): Player[] {
  const pool = eligible(state, nationId).filter((p) => !p.injury);
  const out: Player[] = [];
  for (const role of Object.keys(quotas) as Role[]) out.push(...pool.filter((p) => p.role === role).slice(0, quotas[role]));
  // Short of a role: the best of the others fill the squad.
  for (const p of pool) {
    if (out.length >= INTL.squadSize) break;
    if (!out.includes(p)) out.push(p);
  }
  return out.slice(0, INTL.squadSize);
}

/** Strength of a squad: average OVR of the best eight (the rotation); missing places count as INTL.fillerOvr. */
export function nationStrength(squad: Player[]): number {
  const best = squad.map(playerOvr).sort((a, b) => b - a);
  let sum = 0;
  for (let i = 0; i < 8; i++) sum += (best[i] ?? INTL.fillerOvr) * (i < 5 ? 1.2 : 0.7);
  return sum / (5 * 1.2 + 3 * 0.7);
}

function ensureNations(state: GameState): void {
  for (const id of NATION_IDS) {
    if (state.intl.nations[id]) continue;
    const strength = nationStrength(callUp(state, id));
    state.intl.nations[id] = { id, elo: Math.round(1500 + (strength - 70) * 25), squad: [], titles: [] };
  }
}

/** Nations ordered by rating (the "world ranking"). */
export function intlRanking(state: GameState): NationState[] {
  ensureNations(state);
  return Object.values(state.intl.nations).sort((a, b) => b.elo - a.elo || a.id.localeCompare(b.id));
}

// ---------------------------------------------------------------------------
// Matches
// ---------------------------------------------------------------------------

interface Side {
  id: string;
  squad: Player[];
  strength: number;
}

function side(state: GameState, id: string, squads: Map<string, Player[]>): Side {
  let squad = squads.get(id);
  if (!squad) {
    squad = callUp(state, id);
    squads.set(id, squad);
  }
  return { id, squad, strength: nationStrength(squad) };
}

/** Splits a team's points among its players (stars score more); returns the best three [id, points]. */
function scorers(state: GameState, s: Side, points: number, rng: Rng): [number, number][] {
  const players = s.squad.slice(0, 10);
  if (!players.length) return [];
  const pts = new Map<number, number>();
  let left = points;
  while (left > 0) {
    const p = rng.weighted(players, (x) => Math.pow(scoringSkill(x.attrs) / 60, 3) * (s.squad.indexOf(x) < 5 ? 1.6 : 1));
    const v = Math.min(left, rng.chance(0.3) ? 3 : 2);
    pts.set(p.id, (pts.get(p.id) ?? 0) + v);
    left -= v;
  }
  for (const [id, v] of pts) {
    const p = state.players[id];
    if (p) p.intlGoals = (p.intlGoals ?? 0) + v;
  }
  return [...pts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 3);
}

function updateElo(state: GameState, m: IntlMatch): void {
  const h = state.intl.nations[m.homeId];
  const a = state.intl.nations[m.awayId];
  if (!h || !a) return;
  const exp = 1 / (1 + Math.pow(10, (a.elo - h.elo - (m.neutral ? 0 : 60)) / 400));
  const res = m.homeGoals > m.awayGoals ? 1 : 0;
  const k = INTL.eloK * (m.compId === 'friendly' ? 0.5 : 1) * (1 + Math.min(20, Math.abs(m.homeGoals - m.awayGoals)) * 0.025);
  h.elo = Math.round(h.elo + k * (res - exp));
  a.elo = Math.round(a.elo - k * (res - exp));
}

/** Plays one national game (caps and points to the players). Overtime decides ties. */
function playMatch(
  state: GameState,
  rng: Rng,
  squads: Map<string, Player[]>,
  compId: string,
  stage: string,
  homeId: string,
  awayId: string,
  opts: { neutral?: boolean } = {},
): IntlMatch {
  const H = side(state, homeId, squads);
  const A = side(state, awayId, squads);
  const diff = (H.strength - A.strength) * INTL.strengthScale;
  const adv = opts.neutral ? 0 : INTL.homeAdvantage;
  let hs = Math.max(45, Math.round(rng.normal(INTL.baseGoals + diff / 2 + adv / 2, INTL.scoreSd)));
  let as = Math.max(45, Math.round(rng.normal(INTL.baseGoals - diff / 2 - adv / 2, INTL.scoreSd)));
  let ot = 0;
  while (hs === as) {
    ot++;
    hs += Math.max(0, Math.round(rng.normal(9 + diff / 16, 3)));
    as += Math.max(0, Math.round(rng.normal(9 - diff / 16, 3)));
  }
  const m: IntlMatch = {
    id: state.intl.nextMatchId++,
    compId,
    season: state.meta.season,
    stage,
    homeId,
    awayId,
    homeGoals: hs,
    awayGoals: as,
    ...(opts.neutral ? { neutral: true } : {}),
    homeScorers: scorers(state, H, hs, rng),
    awayScorers: scorers(state, A, as, rng),
  };
  if (ot) m.ot = ot;
  for (const s of [H, A]) for (const p of s.squad) p.caps = (p.caps ?? 0) + 1;
  updateElo(state, m);
  state.intl.matches.push(m);
  return m;
}

export function matchWinner(m: IntlMatch): string {
  return m.homeGoals > m.awayGoals ? m.homeId : m.awayId;
}

export interface IntlRow {
  nationId: string;
  played: number;
  won: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  points: number;
}

/** Group table from games (2 points per win, then point difference). */
export function intlTable(matches: IntlMatch[], teams: string[]): IntlRow[] {
  const rows = new Map<string, IntlRow>(teams.map((t) => [t, { nationId: t, played: 0, won: 0, lost: 0, goalsFor: 0, goalsAgainst: 0, points: 0 }]));
  for (const m of matches) {
    const h = rows.get(m.homeId);
    const a = rows.get(m.awayId);
    if (!h || !a) continue;
    h.played++;
    a.played++;
    h.goalsFor += m.homeGoals;
    h.goalsAgainst += m.awayGoals;
    a.goalsFor += m.awayGoals;
    a.goalsAgainst += m.homeGoals;
    const [w, l] = m.homeGoals > m.awayGoals ? [h, a] : [a, h];
    w.won++;
    w.points += 2;
    l.lost++;
  }
  return [...rows.values()].sort(
    (x, y) =>
      y.points - x.points ||
      y.goalsFor - y.goalsAgainst - (x.goalsFor - x.goalsAgainst) ||
      y.goalsFor - x.goalsFor ||
      x.nationId.localeCompare(y.nationId),
  );
}

// ---------------------------------------------------------------------------
// Qualifiers and FIBA windows
// ---------------------------------------------------------------------------

function byElo(state: GameState, ids: readonly string[]): string[] {
  return [...ids].sort((a, b) => (state.intl.nations[b]?.elo ?? 0) - (state.intl.nations[a]?.elo ?? 0) || a.localeCompare(b));
}

/** Groups of `size` drawn from pots (one team per pot in each group). */
function drawGroups(state: GameState, ids: readonly string[], size: number, rng: Rng, firstLabel = 'A'): { name: string; teams: string[] }[] {
  const ordered = byElo(state, ids);
  const n = Math.ceil(ordered.length / size);
  const groups = Array.from({ length: n }, (_, i) => ({ name: String.fromCharCode(firstLabel.charCodeAt(0) + i), teams: [] as string[] }));
  for (let pot = 0; pot < size; pot++) {
    const members = rng.shuffle(ordered.slice(pot * n, pot * n + n));
    members.forEach((id, i) => groups[i].teams.push(id));
  }
  return groups;
}

const EUROPE_IDS = () => NATION_IDS.filter((id) => confederationOf(id) === 'Europa');

/**
 * Start of a season: qualifying groups for the next summer's tournament
 * (World Cup or EuroBasket), drawn on the current ratings.
 */
export function scheduleIntl(state: GameState, season: number): void {
  ensureNations(state);
  state.intl.qualifiers = state.intl.qualifiers.filter((q) => q.season >= season - 1);
  const rng = Rng.fromSeed(`${state.meta.seed}:intl-draw:${season}`);
  if (isWorldCupSeason(season)) {
    state.intl.qualifiers.push({
      compId: 'wcq',
      season,
      groups: [
        ...drawGroups(state, EUROPE_IDS(), 4, rng),
        { name: 'AM', teams: NATION_IDS.filter((id) => AMERICAS.has(id)) },
        { name: 'AF', teams: NATION_IDS.filter((id) => AFRICA.has(id)) },
      ],
    });
  } else if (isEuroSeason(season)) {
    state.intl.qualifiers.push({ compId: 'eurq', season, groups: drawGroups(state, EUROPE_IDS(), 4, rng) });
  }
}

/** Pairings of a group for qualifying slot `slot` (0-based; double round robin, single for odd groups). */
function groupSlot(state: GameState, season: number, compId: string, group: { name: string; teams: string[] }, slot: number): { homeId: string; awayId: string }[] {
  const idx = group.teams.map((_, i) => i);
  const rr = doubleRoundRobin(idx, Rng.fromSeed(`${state.meta.seed}:intl-rr:${season}:${compId}:${group.name}`));
  const rounds = Math.max(...rr.map((p) => p.round));
  const single = group.teams.length % 2 === 1;
  const use = single ? rounds / 2 : rounds;
  if (slot >= use) return [];
  return rr.filter((p) => p.round === slot + 1 && p.homeId >= 0 && p.awayId >= 0).map((p) => ({ homeId: group.teams[p.homeId], awayId: group.teams[p.awayId] }));
}

/** Index of a FIBA window after global matchday `day` (or -1). */
export function breakIndex(day: number): number {
  return INTL.breaks.indexOf(day);
}

/**
 * FIBA window after matchday `day`: call-ups (fatigue, injury risk), two
 * rounds of qualifiers, friendlies for the others. Returns the user's
 * called-up players.
 */
export function internationalBreak(state: GameState, day: number): Player[] {
  const b = breakIndex(day);
  if (b < 0) return [];
  ensureNations(state);
  const season = state.meta.season;
  const rng = Rng.fromSeed(`${state.meta.seed}:intl:${season}:${day}`);
  const squads = new Map<string, Player[]>();
  for (const id of NATION_IDS) {
    const squad = callUp(state, id);
    squads.set(id, squad);
    state.intl.nations[id].squad = squad.map((p) => p.id);
  }
  const quals = state.intl.qualifiers.find((q) => q.season === season);
  for (const slot of [2 * b, 2 * b + 1]) {
    const busy = new Set<string>();
    if (quals) {
      for (const g of quals.groups) {
        for (const p of groupSlot(state, season, quals.compId, g, slot)) {
          playMatch(state, rng, squads, quals.compId, g.name, p.homeId, p.awayId);
          busy.add(p.homeId);
          busy.add(p.awayId);
        }
      }
    }
    // Friendlies between the nations without a qualifier.
    const free = rng.shuffle(NATION_IDS.filter((id) => !busy.has(id)));
    for (let i = 0; i + 1 < free.length; i += 2) playMatch(state, rng, squads, 'friendly', 'Amichevole', free[i], free[i + 1]);
  }
  // Consequences for the clubs.
  const userPlayers: Player[] = [];
  for (const squad of squads.values()) {
    for (const p of squad) {
      p.fitness = Math.max(50, p.fitness - INTL.breakFatigue);
      if (!p.injury && rng.chance(INTL.breakInjury)) {
        p.injury = pickInjury(rng);
        if (p.teamId === state.meta.userTeamId) {
          state.news.push({ season, kind: 'info', text: `${p.firstName} ${p.lastName} si infortuna in nazionale (${p.injury.type}, ${p.injury.matchesRemaining} partite)`, teamIds: [p.teamId], playerIds: [p.id] });
        }
      }
      if (p.teamId === state.meta.userTeamId) userPlayers.push(p);
    }
  }
  if (userPlayers.length > 0) {
    state.news.push({
      season,
      kind: 'info',
      text: `Convocati in nazionale: ${userPlayers.map((p) => `${p.firstName} ${p.lastName} (${REGION_BY_ID[p.regionId]?.code ?? p.regionId})`).join(', ')}`,
      teamIds: [state.meta.userTeamId],
      playerIds: userPlayers.map((p) => p.id),
    });
  }
  return userPlayers;
}

// ---------------------------------------------------------------------------
// Tournaments
// ---------------------------------------------------------------------------

/** Qualifying tables of this season. */
export function qualifierTables(state: GameState, season = state.meta.season): { compId: string; group: string; rows: IntlRow[] }[] {
  const q = state.intl.qualifiers.find((x) => x.season === season);
  if (!q) return [];
  return q.groups.map((g) => ({
    compId: q.compId,
    group: g.name,
    rows: intlTable(
      state.intl.matches.filter((m) => m.season === season && m.compId === q.compId && m.stage === g.name),
      g.teams,
    ),
  }));
}

/** Who plays the summer tournament (qualifiers, or the ratings if none were played). */
function qualified(state: GameState, compId: 'wc' | 'euro' | 'oly', season: number): string[] {
  if (compId === 'oly') return byElo(state, NATION_IDS).slice(0, 12);
  const tables = qualifierTables(state, season);
  if (tables.length === 0) return byElo(state, compId === 'euro' ? EUROPE_IDS() : NATION_IDS).slice(0, 16);
  const out: string[] = [];
  const thirds: IntlRow[] = [];
  for (const t of tables) {
    const n = t.group === 'AM' ? 2 : t.group === 'AF' ? 1 : 2;
    out.push(...t.rows.slice(0, n).map((r) => r.nationId));
    if (t.group !== 'AM' && t.group !== 'AF' && t.rows[2]) thirds.push(t.rows[2]);
  }
  if (compId === 'wc') out.push(...NATION_IDS.filter((id) => OCEANIA.has(id)));
  thirds.sort((a, b) => b.points - a.points || b.goalsFor - b.goalsAgainst - (a.goalsFor - a.goalsAgainst) || b.goalsFor - a.goalsFor);
  out.push(...thirds.map((r) => r.nationId));
  return [...new Set(out)].slice(0, 16);
}

/**
 * One tournament at a neutral venue (the host plays at home): groups of four,
 * then quarter-finals (top two of each group; with three groups the two best
 * thirds too), semi-finals and final.
 */
function playTournament(state: GameState, compId: string, teams: string[], rng: Rng): IntlTournament {
  const season = state.meta.season;
  const squads = new Map<string, Player[]>();
  for (const id of teams) {
    const squad = callUp(state, id);
    squads.set(id, squad);
    state.intl.nations[id].squad = squad.map((p) => p.id);
  }
  const host = rng.pick(teams);
  const groups = drawGroups(state, teams, 4, rng);
  const neutral = (h: string, a: string) => h !== host && a !== host;
  for (const g of groups) {
    for (let i = 0; i < g.teams.length; i++) {
      for (let j = i + 1; j < g.teams.length; j++) {
        const [h, a] = g.teams[j] === host ? [g.teams[j], g.teams[i]] : [g.teams[i], g.teams[j]];
        playMatch(state, rng, squads, compId, g.name, h, a, { neutral: neutral(h, a) });
      }
    }
  }
  const tables = groups.map((g) => intlTable(state.intl.matches.filter((m) => m.season === season && m.compId === compId && m.stage === g.name), g.teams));
  let round: string[];
  if (tables.length >= 4) {
    // A1-B2, B1-A2, C1-D2, D1-C2.
    round = [tables[0][0], tables[1][1], tables[1][0], tables[0][1], tables[2][0], tables[3][1], tables[3][0], tables[2][1]].map((r) => r.nationId);
  } else {
    const thirds = tables
      .map((t) => t[2])
      .filter((r): r is IntlRow => !!r)
      .sort((a, b) => b.points - a.points || b.goalsFor - b.goalsAgainst - (a.goalsFor - a.goalsAgainst));
    const firsts = tables.map((t) => t[0].nationId);
    const seconds = tables.map((t) => t[1].nationId);
    const q = [...firsts, ...seconds, ...thirds.slice(0, 2).map((r) => r.nationId)];
    round = [q[0], q[7] ?? q[q.length - 1], q[3], q[4], q[1], q[6], q[2], q[5]].filter((x): x is string => !!x);
  }
  const names: Record<number, string> = { 8: 'Quarti', 4: 'Semifinale', 2: 'Finale' };
  let final: IntlMatch | null = null;
  while (round.length >= 2) {
    const next: string[] = [];
    for (let i = 0; i + 1 < round.length; i += 2) {
      const [h, a] = round[i + 1] === host ? [round[i + 1], round[i]] : [round[i], round[i + 1]];
      const m = playMatch(state, rng, squads, compId, names[round.length] ?? 'Turno', h, a, { neutral: neutral(h, a) });
      next.push(matchWinner(m));
      if (round.length === 2) final = m;
    }
    round = next;
  }
  const winnerId = round[0];
  const runnerUpId = final ? (final.homeId === winnerId ? final.awayId : final.homeId) : winnerId;
  state.intl.nations[winnerId].titles.push({ compId, season });
  // Top scorer of the tournament (points per game).
  const pts = new Map<number, number>();
  const games = new Map<number, number>();
  for (const m of state.intl.matches.filter((x) => x.season === season && x.compId === compId)) {
    for (const [id, v] of [...m.homeScorers, ...m.awayScorers]) pts.set(id, (pts.get(id) ?? 0) + v);
    for (const nation of [m.homeId, m.awayId]) for (const id of squads.get(nation)?.map((p) => p.id) ?? []) games.set(id, (games.get(id) ?? 0) + 1);
  }
  const top = [...pts.entries()].sort((a, b) => b[1] / (games.get(b[0]) ?? 1) - a[1] / (games.get(a[0]) ?? 1) || a[0] - b[0])[0];
  const t: IntlTournament = {
    id: compId,
    season,
    name: INTL_COMPS[compId].name,
    hostId: host,
    groups,
    winnerId,
    runnerUpId,
    topScorer: top ? { playerId: top[0], nationId: state.players[top[0]]?.regionId ?? '', goals: top[1], games: games.get(top[0]) ?? 1 } : null,
  };
  state.intl.tournaments.push(t);
  for (const squad of squads.values()) for (const p of squad) p.intlTired = true;
  const userPlayers = [...squads.values()].flat().filter((p) => p.teamId === state.meta.userTeamId);
  const topName = t.topScorer ? state.players[t.topScorer.playerId]?.lastName ?? '' : '';
  state.news.push({
    season,
    kind: 'award',
    text: `${t.name} ${season + 1}: vince ${nationName(winnerId)} (finale contro ${nationName(runnerUpId)})${t.topScorer ? `; miglior marcatore ${topName} con ${(t.topScorer.goals / (t.topScorer.games ?? 1)).toFixed(1)} punti a partita` : ''}${userPlayers.length ? `. I tuoi convocati: ${userPlayers.length}` : ''}`,
    playerIds: userPlayers.map((p) => p.id),
  });
  return t;
}

/** Summer tournament at the end of `season` (called by finishSeason). */
export function summerTournaments(state: GameState): IntlTournament[] {
  ensureNations(state);
  const season = state.meta.season;
  const rng = Rng.fromSeed(`${state.meta.seed}:intl-summer:${season}`);
  const out: IntlTournament[] = [];
  if (isWorldCupSeason(season)) out.push(playTournament(state, 'wc', qualified(state, 'wc', season), rng));
  if (isEuroSeason(season)) out.push(playTournament(state, 'euro', qualified(state, 'euro', season), rng));
  if (isOlympicSeason(season)) out.push(playTournament(state, 'oly', qualified(state, 'oly', season), rng));
  return out;
}

/** Keeps the matches of the current and previous season. */
export function pruneIntl(state: GameState): void {
  state.intl.matches = state.intl.matches.filter((m) => m.season >= state.meta.season - 1);
}
