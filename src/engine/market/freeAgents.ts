/**
 * Free agency for CPU clubs. A player without a club is not left at home if
 * he is good enough to play somewhere: every day (summer market days and
 * league days, free agents can be signed outside the transfer windows) clubs
 * look at the free agents who would play in their rotation and can afford
 * them. The player picks the most prestigious club among those who want him.
 * His demands fall the longer he stays unsigned (see freeAgentDiscount).
 */

import { CONTRACTS, FREE_AGENCY, GENERATION } from '../config';
import { clubPayroll } from '../finance/finance';
import { europeanTeams, LEAGUE_BY_ID } from '../leagues/leagues';
import { squadOf } from '../league/game';
import { ageOf, playerOvr } from '../ratings';
import type { Rng } from '../rng';
import type { GameState, Player, Team } from '../types';
import { MIN_PER_ROLE } from './squad';
import { joiningSalary, transferPlayer } from './transfers';

interface ClubView {
  team: Team;
  /** First-team players, best first, with their OVR. */
  squad: { p: Player; ovr: number }[];
}

function viewOf(state: GameState, team: Team): ClubView {
  const squad = squadOf(state, team.id)
    .map((p) => ({ p, ovr: playerOvr(p) }))
    .sort((a, b) => b.ovr - a.ovr);
  return { team, squad };
}

/** Weakest player a full squad could release to make room (role minimums kept, never loanees). */
function releasable(view: ClubView): { p: Player; ovr: number } | null {
  for (let i = view.squad.length - 1; i >= 0; i--) {
    const c = view.squad[i];
    if (c.p.loan) continue;
    if (view.squad.filter((x) => x.p.role === c.p.role).length <= MIN_PER_ROLE[c.p.role]) continue;
    return c;
  }
  return null;
}

const fullName = (p: Player) => `${p.firstName} ${p.lastName}`;

/** One day of free agency for the CPU clubs. Returns the number of signings. */
export function cpuSignFreeAgents(state: GameState, rng: Rng): number {
  const season = state.meta.season;
  const userId = state.meta.userTeamId;
  const summer = state.meta.phase === 'offseason';
  const activity = summer ? FREE_AGENCY.activityOffseason : FREE_AGENCY.activitySeason;
  const agents = Object.values(state.players)
    .filter((p) => !p.retired && p.teamId === null && p.squad === 'senior' && ageOf(p, season) <= FREE_AGENCY.maxAge)
    .map((p) => {
      const ovr = playerOvr(p);
      // What clubs see in him: his level, and for the young what they can become.
      const young = ageOf(p, season) <= FREE_AGENCY.youngMaxAge;
      const worth = ovr + (young ? Math.max(0, p.potential - ovr) * FREE_AGENCY.youngPotentialWeight : 0);
      return { p, ovr, worth };
    })
    .sort((a, b) => b.worth - a.worth);
  if (agents.length === 0) return 0;
  // Clubs that let him go this season do not take him back at once.
  const releasedBy = new Map<number, Set<number>>();
  for (const t of state.transfers) {
    if (t.season !== season || t.toTeamId !== null || t.fromTeamId === null) continue;
    const set = releasedBy.get(t.playerId) ?? new Set<number>();
    set.add(t.fromTeamId);
    releasedBy.set(t.playerId, set);
  }
  const views = new Map<number, ClubView>();
  const view = (t: Team) => {
    let v = views.get(t.id);
    if (!v) views.set(t.id, (v = viewOf(state, t)));
    return v;
  };
  const clubs = europeanTeams(state.teams).filter((t) => t.id !== userId);
  let signed = 0;

  for (const { p, ovr, worth } of agents) {
    if (!rng.chance(activity)) continue;
    const exclude = releasedBy.get(p.id);
    const options: { team: Team; salary: number; release: Player | null }[] = [];
    for (const team of clubs) {
      if (exclude?.has(team.id)) continue;
      const v = view(team);
      // He wants to play: a place in the club's rotation.
      const bar = v.squad[FREE_AGENCY.rotationRank - 1]?.ovr ?? 0;
      if (worth <= bar) continue;
      const sameRole = v.squad.filter((x) => x.p.role === p.role).length;
      if (sameRole >= GENERATION.rosterTemplate[p.role] + FREE_AGENCY.roleExcess) continue;
      // Wages: what he asks, or what the club can still pay if he accepts it.
      const asked = joiningSalary(state, p, team.id);
      // A club in debt only swaps (the wage bill must not grow); one with cash
      // stretches its budget a little for a player who would be among its best.
      const inDebt = team.finances.cash < 0;
      const key = !inDebt && ovr > (v.squad[FREE_AGENCY.keyPlayerRank - 1]?.ovr ?? 0);
      const budget = team.finances.wageBudget * FREE_AGENCY.budgetShare * (key ? CONTRACTS.keyPlayerBudgetSlack : 1);
      let room = inDebt ? 0 : budget - clubPayroll(state, team.id);
      const minShare = key ? FREE_AGENCY.keyMinShareAccepted : FREE_AGENCY.minShareAccepted;
      // A full squad, or one without room in the wage budget, lets its weakest
      // player go to make space for a clearly better one.
      let release: Player | null = null;
      if (v.squad.length >= GENERATION.maxRoster || room < asked * minShare) {
        const weakest = releasable(v);
        if (!weakest || weakest.ovr > ovr - FREE_AGENCY.releaseMargin) continue;
        release = weakest.p;
        room += release.contract.salary;
      }
      // It fits in the budget, or the swap barely raises the wage bill (not at all for a club in debt).
      const fits = room >= asked * minShare;
      const extra = inDebt ? 0 : team.finances.wageBudget * FREE_AGENCY.swapExtra;
      if (!fits && !(release && asked <= release.contract.salary + extra)) continue;
      const salary = fits ? Math.min(asked, Math.floor(room / 1000) * 1000) : asked;
      options.push({ team, salary, release });
    }
    if (options.length === 0) continue;
    // The player chooses: prestige above all.
    const pick = rng.weighted(options, (o) => Math.pow(o.team.reputation, 3));
    if (pick.release) transferPlayer(state, pick.release, null, 0);
    transferPlayer(state, p, pick.team.id, 0, pick.salary);
    const start = summer ? season : season + 1;
    p.contract.expiresSeason = start + rng.int(1, FREE_AGENCY.maxYears) - 1;
    views.delete(pick.team.id);
    signed++;
    if (ovr >= 76 || LEAGUE_BY_ID[pick.team.leagueId]?.level === 1) {
      const cut = p.exNba && p.exNba.salary > 0 ? Math.round((1 - p.contract.salary / p.exNba.salary) * 100) : 0;
      state.news.push({
        season,
        kind: 'transfer',
        text: p.exNba
          ? `Dalla NBA all'Europa: ${fullName(p)} firma con ${pick.team.name}${cut > 0 ? ` accettando un ingaggio ridotto del ${cut}%` : ''}`
          : `Lo svincolato ${fullName(p)} (OVR ${ovr}) firma con ${pick.team.name}`,
        playerIds: [p.id],
        teamIds: [pick.team.id],
      });
    }
  }
  return signed;
}
