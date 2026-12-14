/**
 * The NBA: 30 CPU clubs (not playable) outside the European calendar.
 *
 * - Season: 82 games per club decided by team strength (no box scores),
 *   conference playoffs (best 8, best of 7) and the final. Standings during
 *   the European season are shown in proportion to the days played.
 * - Summer: contracts, draft, European players signed by NBA clubs (buyout
 *   paid to their club; offers to the user's club go to his inbox) and NBA
 *   players released who sign in Europe accepting a lower salary.
 *
 * These functions MUTATE the state they receive (except the read helpers).
 */

import { FREE_AGENCY, GENERATION, NBA } from '../config';
import { generatePlayer } from '../generator/player';
import { REGIONS } from '../generator/regions';
import { valueFactor, wageFactor } from '../leagues/economy';
import { europeanTeams, isNbaLeague, LEAGUE_BY_ID, NBA_LEAGUE, SEASON_DAYS } from '../leagues/leagues';
import { squadOf } from '../league/game';
import { addPlayer } from '../league/roster';
import { addOffer } from '../market/negotiation';
import { canAfford, joiningSalary, transferPlayer } from '../market/transfers';
import { ageOf, marketValue, playerOvr, roundMoney, salaryDemand } from '../ratings';
import { Rng } from '../rng';
import { ROLES, type GameState, type NbaSeasonRecord, type NbaStandingRow, type Player, type Role, type Team } from '../types';
import { salaryFromNba } from './salary';

const fullName = (p: Player) => `${p.firstName} ${p.lastName}`;

export function emptyNba(): GameState['nba'] {
  return { history: [] };
}

export function nbaTeams(state: Pick<GameState, 'teams'>): Team[] {
  return state.teams.filter((t) => isNbaLeague(t.leagueId));
}

export function isNbaTeamId(state: Pick<GameState, 'teams'>, teamId: number | null | undefined): boolean {
  return teamId !== null && teamId !== undefined && isNbaLeague(state.teams[teamId]?.leagueId);
}

/** NBA salaries and values (the league economy is far richer than the European ones). */
const NBA_WAGE = wageFactor(NBA_LEAGUE.econ);
const NBA_VALUE = valueFactor(NBA_LEAGUE.econ);

// ---------------------------------------------------------------------------
// Season simulation
// ---------------------------------------------------------------------------

/** Team strength: weighted OVR of the 8-man rotation. */
export function nbaStrength(state: Pick<GameState, 'players' | 'teams'>, teamId: number): number {
  const ovrs = squadOf(state, teamId)
    .filter((p) => !p.injury || p.injury.matchesRemaining < 10)
    .map(playerOvr)
    .sort((a, b) => b - a);
  const w = [1, 1, 1, 1, 1, 0.7, 0.5, 0.35];
  let sum = 0;
  let tot = 0;
  w.forEach((x, i) => {
    sum += (ovrs[i] ?? 60) * x;
    tot += x;
  });
  return sum / tot;
}

function winProb(home: number, away: number): number {
  return 1 / (1 + Math.exp(-(home - away + NBA.homeAdvantage) / NBA.strengthScale));
}

interface NbaGame {
  home: number;
  away: number;
  /** When it is played, as a share of the season (0-1). */
  t: number;
  /** Random draw deciding the result. */
  u: number;
}

/**
 * The 82-game schedule of a season: 4 games against 10 clubs of the same
 * conference, 3 against the other 4, 2 against every club of the other
 * conference.
 */
function nbaSchedule(state: GameState, season: number): NbaGame[] {
  const rng = Rng.fromSeed(`${state.meta.seed}:nba-calendario:${season}`);
  const teams = nbaTeams(state);
  const games: NbaGame[] = [];
  const add = (home: number, away: number) => games.push({ home, away, t: rng.float(0, 1), u: rng.float(0, 1) });
  const confs = (['Est', 'Ovest'] as const).map((c) => rng.shuffle(teams.filter((t) => t.conference === c).map((t) => t.id)));
  for (const ids of confs) {
    const n = ids.length;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const d = Math.min(j - i, n - (j - i));
        const count = n >= 15 && d <= 2 ? 3 : 4;
        for (let k = 0; k < count; k++) {
          if (k % 2 === 0) add(ids[i], ids[j]);
          else add(ids[j], ids[i]);
        }
      }
    }
  }
  for (const a of confs[0]) for (const b of confs[1]) {
    add(a, b);
    add(b, a);
  }
  return games;
}

/** Share of the NBA regular season played, following the European calendar. */
export function nbaProgress(state: GameState): number {
  if (state.meta.phase !== 'regular') return 1;
  const played = state.fixtures.reduce((m, f) => (f.season === state.meta.season && f.result && Number.isInteger(f.day) && f.day <= SEASON_DAYS && f.day > m ? f.day : m), 0);
  return played / SEASON_DAYS;
}

/** NBA standings of the current season after a share `upTo` of the games (1 = full season). */
export function nbaStandings(state: GameState, upTo = nbaProgress(state), season = state.meta.season): NbaStandingRow[] {
  const teams = nbaTeams(state);
  if (!teams.length) return [];
  const strength = new Map(teams.map((t) => [t.id, nbaStrength(state, t.id)]));
  const rows = new Map<number, NbaStandingRow>(teams.map((t) => [t.id, { teamId: t.id, won: 0, lost: 0, conference: t.conference ?? 'Est' }]));
  for (const g of nbaSchedule(state, season)) {
    if (g.t >= upTo) continue;
    const homeWins = g.u < winProb(strength.get(g.home)!, strength.get(g.away)!);
    rows.get(homeWins ? g.home : g.away)!.won++;
    rows.get(homeWins ? g.away : g.home)!.lost++;
  }
  return sortStandings([...rows.values()], strength);
}

function sortStandings(rows: NbaStandingRow[], strength: Map<number, number>): NbaStandingRow[] {
  const pct = (r: NbaStandingRow) => (r.won + r.lost ? r.won / (r.won + r.lost) : 0);
  return rows.sort((a, b) => pct(b) - pct(a) || b.won - a.won || (strength.get(b.teamId) ?? 0) - (strength.get(a.teamId) ?? 0) || a.teamId - b.teamId);
}

/** End of the season: playoffs, champion, archive and news. */
export function closeNbaSeason(state: GameState, season = state.meta.season): NbaSeasonRecord | null {
  const teams = nbaTeams(state);
  if (!teams.length) return null;
  state.nba ??= emptyNba();
  const standings = nbaStandings(state, 1, season);
  const strength = new Map(teams.map((t) => [t.id, nbaStrength(state, t.id)]));
  const rng = Rng.fromSeed(`${state.meta.seed}:nba-playoff:${season}`);
  const series: NbaSeasonRecord['series'] = [];
  const winsTarget = Math.ceil(NBA.bestOf / 2);
  const play = (a: number, b: number, round: number): number => {
    // a has home advantage (games 1, 2, 5, 7).
    let wa = 0;
    let wb = 0;
    for (let g = 0; wa < winsTarget && wb < winsTarget; g++) {
      const aHome = [0, 1, 4, 6].includes(g);
      const p = aHome ? winProb(strength.get(a)!, strength.get(b)!) : 1 - winProb(strength.get(b)!, strength.get(a)!);
      if (rng.chance(p)) wa++;
      else wb++;
    }
    series.push({ a, b, winsA: wa, winsB: wb, round });
    return wa > wb ? a : b;
  };
  const seedOf = new Map(standings.map((r, i) => [r.teamId, i]));
  const better = (x: number, y: number) => ((seedOf.get(x) ?? 0) <= (seedOf.get(y) ?? 0) ? [x, y] : [y, x]);
  const finalists: number[] = [];
  for (const conf of ['Est', 'Ovest'] as const) {
    let alive = standings.filter((r) => r.conference === conf).slice(0, NBA.playoffTeamsPerConference).map((r) => r.teamId);
    // Bracket 1-8, 4-5, 3-6, 2-7.
    alive = [alive[0], alive[7], alive[3], alive[4], alive[2], alive[5], alive[1], alive[6]].filter((x) => x !== undefined);
    let round = 1;
    while (alive.length > 1) {
      const next: number[] = [];
      for (let i = 0; i + 1 < alive.length; i += 2) {
        const [a, b] = better(alive[i], alive[i + 1]);
        next.push(play(a, b, round));
      }
      alive = next;
      round++;
    }
    if (alive[0] !== undefined) finalists.push(alive[0]);
  }
  const [a, b] = better(finalists[0], finalists[1] ?? finalists[0]);
  const championId = finalists.length > 1 ? play(a, b, 4) : a;
  const runnerUpId = championId === a ? b : a;
  // Best player: highest OVR, with a bonus for the team's wins.
  const winsOf = new Map(standings.map((r) => [r.teamId, r.won]));
  let mvp: { id: number; score: number } | null = null;
  for (const t of teams) {
    for (const p of squadOf(state, t.id)) {
      const score = playerOvr(p) + (winsOf.get(t.id) ?? 0) / 12;
      if (!mvp || score > mvp.score) mvp = { id: p.id, score };
    }
  }
  const rec: NbaSeasonRecord = { season, standings, series, championId, runnerUpId, mvpId: mvp?.id ?? null };
  state.nba.history = [...state.nba.history.filter((h) => h.season !== season), rec].slice(-30);
  const final = series.at(-1);
  const score = final ? `${Math.max(final.winsA, final.winsB)}-${Math.min(final.winsA, final.winsB)}` : '';
  state.news.push({
    season,
    kind: 'award',
    text: `NBA ${season}/${String(season + 1).slice(2)}: vince ${state.teams[championId].name} (finale ${score} contro ${state.teams[runnerUpId].name})`,
    teamIds: [championId],
  });
  return rec;
}

// ---------------------------------------------------------------------------
// Summer: contracts, draft, moves between the NBA and Europe
// ---------------------------------------------------------------------------

function nbaSalary(p: Player, season: number): number {
  return salaryDemand(playerOvr(p), ageOf(p, season), NBA_WAGE);
}

/** A player leaves his NBA club and becomes a free agent ready to play in Europe at a lower salary. */
export function leaveNba(state: GameState, p: Player): void {
  const from = p.teamId;
  if (from === null || !isNbaTeamId(state, from)) return;
  const nbaPay = p.contract.salary;
  transferPlayer(state, p, null, 0);
  p.exNba = { salary: nbaPay, season: state.meta.season, teamId: from };
  // What he asks in Europe (Serie A level; richer leagues pay more, see joiningSalary).
  p.contract = { salary: salaryFromNba(state.meta.seed, state.meta.season, p, nbaPay, 1), expiresSeason: state.meta.season - 1 };
  p.value = marketValue(playerOvr(p), p.potential, ageOf(p, state.meta.season), 1);
}

/** Salary cut accepted by a player who came from the NBA (share, 0-1). */
export function nbaPayCut(p: Player): number | null {
  if (!p.exNba || p.exNba.salary <= 0) return null;
  return Math.max(0, 1 - p.contract.salary / p.exNba.salary);
}

/** How much an NBA club wants to keep a player: his level, and for the young what they can become. */
function keepScore(p: Player, season: number): number {
  return playerOvr(p) + (ageOf(p, season) <= 23 ? Math.max(0, p.potential - playerOvr(p)) * 0.6 : 0);
}

function signForNba(state: GameState, p: Player, teamId: number, fee: number): void {
  const season = state.meta.season;
  const roster = squadOf(state, teamId).sort((a, b) => keepScore(a, season) - keepScore(b, season));
  if (roster.length >= NBA.rosterMax) leaveNba(state, roster[0]);
  transferPlayer(state, p, teamId, fee, nbaSalary(p, season));
  p.contract.expiresSeason = season + 2 + (ageOf(p, season) <= 23 ? 1 : 0);
  delete p.exNba;
}

function makeNbaPlayer(state: GameState, rng: Rng, teamId: number | null, role: Role, age: number, ovr: number, regionId: string): Player {
  const season = state.meta.season;
  const p = generatePlayer(rng, {
    id: state.nextPlayerId++,
    role,
    age,
    targetOvr: ovr,
    season,
    teamId,
    regionId,
    wageFactor: NBA_WAGE,
    valueFactor: NBA_VALUE,
    potentialBonus: age <= 21 ? 4 : 0,
  });
  addPlayer(state, p);
  return p;
}

function draftRegion(rng: Rng): string {
  if (rng.chance(NBA.rookieUsShare)) return 'us';
  return rng.weighted(
    REGIONS.filter((r) => r.id !== 'us'),
    (r) => r.weight,
  ).id;
}

/** Role a roster needs most (relative to the squad template). */
function neededRole(squad: Player[]): Role {
  let best: Role = 'G';
  let gap = -Infinity;
  for (const role of ROLES) {
    const g = GENERATION.rosterTemplate[role] - squad.filter((p) => p.role === role).length;
    if (g > gap) {
      gap = g;
      best = role;
    }
  }
  return best;
}

export interface NbaSummerReport {
  toNba: number;
  toEurope: number;
  offersToUser: number;
  /** Free agents signed by NBA clubs in place of a weaker player. */
  nbaFreeAgents: number;
}

/** NBA clubs sign the free agents better than their weakest player. Returns the signings. */
export function nbaFreeAgency(state: GameState, rng: Rng): number {
  const season = state.meta.season;
  const teams = nbaTeams(state);
  const agents = Object.values(state.players)
    .filter((p) => !p.retired && p.teamId === null && p.squad === 'senior' && ageOf(p, season) <= FREE_AGENCY.nbaMaxAge)
    .map((p) => ({ p, ovr: playerOvr(p) }))
    .filter((a) => a.ovr >= FREE_AGENCY.nbaMinOvr)
    .sort((a, b) => b.ovr - a.ovr);
  let signed = 0;
  for (const { p, ovr } of agents) {
    // A club he would improve: room on the roster, or a weaker player to let go.
    const clubs = teams.filter((t) => {
      if (p.exNba?.teamId === t.id && p.exNba.season === season) return false;
      const squad = squadOf(state, t.id);
      if (squad.length < NBA.rosterMax) return true;
      const weakest = Math.min(...squad.map((x) => keepScore(x, season)));
      return ovr >= weakest + FREE_AGENCY.nbaUpgradeMargin;
    });
    if (!clubs.length) continue;
    signForNba(state, p, rng.pick(clubs).id, 0);
    signed++;
  }
  return signed;
}

/**
 * The NBA summer, called by finishSeason after development and retirements
 * (the new season has already started: state.meta.season is the new one).
 */
export function nbaOffseason(state: GameState, rng: Rng): NbaSummerReport {
  const report: NbaSummerReport = { toNba: 0, toEurope: 0, offersToUser: 0, nbaFreeAgents: 0 };
  const teams = nbaTeams(state);
  if (!teams.length) return report;
  const season = state.meta.season;
  const userId = state.meta.userTeamId;
  for (const t of teams) t.finances.cash = Math.max(t.finances.cash, NBA.minCash);

  // 1. Contracts: the best re-sign, the others are released.
  for (const t of teams) {
    const ranked = squadOf(state, t.id).sort((a, b) => playerOvr(b) - playerOvr(a));
    ranked.forEach((p, i) => {
      if (p.contract.expiresSeason >= season) return;
      if (i < NBA.resignTopN && ageOf(p, season) <= NBA.resignMaxAge && rng.chance(NBA.resignChance)) {
        p.contract = { salary: nbaSalary(p, season), expiresSeason: season + rng.int(1, 4) - 1 };
      } else {
        leaveNba(state, p);
      }
    });
  }

  // 2. The draft: young Americans and international prospects.
  for (const t of rng.shuffle(teams)) {
    for (let k = 0; k < NBA.rookiesPerTeam; k++) {
      const role = neededRole(squadOf(state, t.id));
      makeNbaPlayer(state, rng, t.id, role, rng.int(...NBA.rookieAge), rng.float(...NBA.rookieOvr), draftRegion(rng));
    }
  }

  // 3. NBA clubs sign players from European clubs (stars and young prospects).
  const candidates = Object.values(state.players)
    .filter((p) => !p.retired && p.squad === 'senior' && p.teamId !== null && !p.loan && !isNbaTeamId(state, p.teamId))
    .filter((p) => {
      const age = ageOf(p, season);
      const ovr = playerOvr(p);
      return (age <= 29 && ovr >= NBA.europeMinOvr) || (age <= NBA.prospectMaxAge && p.potential >= NBA.prospectMinPotential && ovr >= 70);
    })
    .map((p) => ({ p, score: playerOvr(p) + Math.max(0, p.potential - playerOvr(p)) * 0.5 + rng.normal(0, 2) }))
    .sort((a, b) => b.score - a.score);
  const wanted = rng.int(...NBA.europeSignings);
  for (const { p } of candidates) {
    if (report.toNba + report.offersToUser >= wanted) break;
    if (!rng.chance(0.6)) continue;
    // The club with the most room under its rotation level.
    const club = rng.pick(teams);
    const seller = p.teamId!;
    const fee = roundMoney(p.value * rng.float(...NBA.europeFee));
    if (seller === userId) {
      addOffer(state, {
        kind: 'transfer',
        playerId: p.id,
        buyerId: club.id,
        sellerId: userId,
        fee,
        salary: joiningSalary(state, p, club.id),
        status: 'pending',
        reserve: roundMoney(fee * 1.15),
        patience: rng.int(1, 2),
      });
      state.news.push({
        season,
        kind: 'offer',
        text: `NBA: ${club.name} offre ${Math.round(fee / 100_000) / 10} mln di buyout per ${fullName(p)}. Il giocatore sogna l'America: rispondi nel mercato.`,
        playerIds: [p.id],
        teamIds: [userId],
      });
      report.offersToUser++;
    } else {
      const from = state.teams[seller].name;
      signForNba(state, p, club.id, fee);
      if (playerOvr(p) >= 80 || LEAGUE_BY_ID[state.teams[seller].leagueId]?.level === 1) {
        state.news.push({ season, kind: 'transfer', text: `${fullName(p)} lascia ${from} per la NBA (${club.name}), buyout di ${Math.round(fee / 100_000) / 10} mln`, playerIds: [p.id], teamIds: [seller] });
      }
      report.toNba++;
    }
  }

  // 4. Rosters: trim to the maximum, fill to the target with the best free agents or new players.
  // Young players are kept for what they can become.
  for (const t of teams) {
    let squad = squadOf(state, t.id).sort((a, b) => keepScore(a, season) - keepScore(b, season));
    while (squad.length > NBA.rosterMax) {
      leaveNba(state, squad[0]);
      squad = squad.slice(1);
    }
  }
  const freeAgents = Object.values(state.players)
    .filter((p) => !p.retired && p.teamId === null && p.squad === 'senior' && playerOvr(p) >= 74 && ageOf(p, season) <= 33)
    .sort((a, b) => playerOvr(b) - playerOvr(a));
  for (const t of rng.shuffle(teams)) {
    while (squadOf(state, t.id).length < NBA.rosterTarget) {
      const role = neededRole(squadOf(state, t.id));
      const i = freeAgents.findIndex((p) => p.role === role && p.teamId === null);
      if (i >= 0) {
        const [p] = freeAgents.splice(i, 1);
        signForNba(state, p, t.id, 0);
      } else {
        const p = makeNbaPlayer(state, rng, t.id, role, rng.int(23, 30), rng.float(74, 79), draftRegion(rng));
        p.contract.expiresSeason = season + rng.int(0, 2);
      }
    }
  }

  // 4b. NBA free agency: a free agent clearly better than a club's weakest
  // player takes his place (good players released by one club are signed by
  // another instead of staying at home).
  report.nbaFreeAgents = nbaFreeAgency(state, rng);

  // 5. Released NBA players sign in Europe, accepting a lower salary.
  const exNba = Object.values(state.players)
    .filter((p) => !p.retired && p.teamId === null && p.exNba?.season === season && playerOvr(p) >= NBA.toEuropeMinOvr)
    .sort((a, b) => playerOvr(b) - playerOvr(a));
  const europe = europeanTeams(state.teams).filter((t) => t.id !== userId);
  for (const p of exNba) {
    const ovr = playerOvr(p);
    const clubs = europe.filter((t) => {
      const squad = squadOf(state, t.id).map(playerOvr).sort((a, b) => b - a);
      // He wants to play: a club where he would be in the rotation.
      if (squad.length >= GENERATION.maxRoster || ovr < (squad[5] ?? 0)) return false;
      return canAfford(state, t.id, 0, joiningSalary(state, p, t.id)).ok;
    });
    if (!clubs.length) continue;
    const club = rng.weighted(clubs, (t) => Math.pow(t.reputation, 2));
    transferPlayer(state, p, club.id, 0, joiningSalary(state, p, club.id));
    p.contract.expiresSeason = season + rng.int(1, 3) - 1;
    const cut = p.exNba ? Math.round((1 - p.contract.salary / p.exNba.salary) * 100) : 0;
    if (ovr >= 76 || LEAGUE_BY_ID[club.leagueId]?.level === 1) {
      state.news.push({
        season,
        kind: 'transfer',
        text: `Dalla NBA all'Europa: ${fullName(p)} firma con ${club.name}${cut > 0 ? ` accettando un ingaggio ridotto del ${cut}%` : ''}`,
        playerIds: [p.id],
        teamIds: [club.id],
      });
    }
    report.toEurope++;
  }
  return report;
}
