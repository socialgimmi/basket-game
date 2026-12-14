/**
 * Possession-by-possession basketball simulation (FIBA rules: four 10-minute
 * periods, 5-minute overtimes, team-foul bonus from the 5th foul, 5 personal
 * fouls to foul out).
 *
 * Each possession:
 *  1. the offense may lose the ball (turnover, often a steal) depending on its
 *     ball security against the defensive pressure;
 *  2. a non-shooting foul may stop play (two free throws once in the bonus);
 *  3. otherwise a shooter is chosen (stars take more shots) and a shot type
 *     (at the rim, mid-range, three) following his skills and the team's
 *     style; the make probability compares his skill with the defense;
 *  4. a shot may be fouled (free throws, and-one), blocked, and missed shots
 *     are rebounded: an offensive rebound extends the possession;
 *  5. made baskets may be assisted; scores update the plus/minus.
 *
 * Players tire on the court and recover on the bench: the coach rotates them
 * when a fresher substitute is better, fouled-out and injured players leave,
 * and in garbage time the bench plays. Late in close games the trailing team
 * fouls on purpose.
 *
 * The function is pure: it does not modify the players it receives. Applying
 * the result (stats, injuries, bans, fitness) is done by the league module.
 */

import { positionRating } from '../ai/lineup';
import { COACH, INJURIES, MATCH } from '../config';
import { FORMATIONS, FORMATION_STYLE } from '../formations';
import { POSITION_ROLE, positionFit } from '../positions';
import {
  assistSkill,
  effectiveAttrs,
  handlingSkill,
  interiorDefSkill,
  midSkill,
  perimeterDefSkill,
  reboundSkill,
  rimSkill,
  scoringSkill,
  threeSkill,
} from '../ratings';
import type { Rng } from '../rng';
import type { CoachStyle, FormationId, MatchEvent, MatchResult, Player, PlayerMatchLine, Position, Role, TeamMatchStats } from '../types';

export interface MatchSideInput {
  teamId: number;
  formation: FormationId;
  /** One entry per slot of the starting five (null = empty slot). */
  lineup: (Player | null)[];
  /** Reserves on the game sheet (up to 7). */
  bench: Player[];
  /** Multiplier on in-game injury risk (training centre, fitness coach), default 1. */
  injuryFactor?: number;
  /** Multipliers on the team's play (lineup familiarity, training focus, coach), default 1. */
  boost?: UnitBoost;
  /** Multiplier on ejections (coach discipline), default 1. */
  cardFactor?: number;
  /** Playing style: pace, share of threes, fatigue. */
  style?: CoachStyle;
}

/** Team multipliers: shooting/creation, defense, rebounding. */
export interface UnitBoost {
  attack: number;
  defense: number;
  rebound: number;
}

export interface MatchContext {
  fixtureId: number;
  competitionId: string;
  season: number;
  round: number;
  /** Neutral venue (Final Four, cup Final Eight): no home advantage. */
  neutral?: boolean;
  /** Skip the play-by-play (background games). */
  noEvents?: boolean;
}

type ShotType = 'rim' | 'mid' | 'three';

/** A player of the game sheet. */
export interface OnPitch {
  p: Player;
  /** Position he plays when on the court (his slot, or his own for reserves). */
  pos: Position;
  energy: number;
  onCourt: boolean;
  out: boolean;
  /** Seconds played. */
  seconds: number;
  line: PlayerMatchLine;
  /** Cached skills (before energy). */
  sk: Skills;
  /** Rating in each position, for the rotation. */
  posRating: Partial<Record<Position, number>>;
  starter: boolean;
}

interface Skills {
  fit: number;
  scoring: number;
  rim: number;
  mid: number;
  three: number;
  handling: number;
  assist: number;
  rebound: number;
  perimDef: number;
  intDef: number;
  steal: number;
  block: number;
  ft: number;
  drain: number;
}

interface Side {
  teamId: number;
  isHome: boolean;
  formation: FormationId;
  slots: Position[];
  /** Player in each of the five court slots (null = nobody available). */
  court: (OnPitch | null)[];
  roster: OnPitch[];
  boost: UnitBoost;
  threes: number;
  pace: number;
  fatigue: number;
  injuryFactor: number;
  cardFactor: number;
  teamFouls: number;
  periods: number[];
  possessions: number;
}

export function newLine(p: Player, teamId: number, role: Role, started: boolean, pos?: Position): PlayerMatchLine {
  return {
    playerId: p.id,
    teamId,
    role,
    ...(pos ? { pos } : {}),
    started,
    minutes: 0,
    points: 0,
    fgm: 0,
    fga: 0,
    tpm: 0,
    tpa: 0,
    ftm: 0,
    fta: 0,
    oreb: 0,
    dreb: 0,
    assists: 0,
    steals: 0,
    blocks: 0,
    turnovers: 0,
    fouls: 0,
    foulsDrawn: 0,
    plusMinus: 0,
    rating: 0,
  };
}

function skillsOf(p: Player, pos: Position): Skills {
  // The body counts for the position he plays on the court.
  const a = effectiveAttrs(p, pos);
  return {
    fit: Math.sqrt(positionFit(p, pos)),
    scoring: scoringSkill(a),
    rim: rimSkill(a),
    mid: midSkill(a),
    three: threeSkill(a),
    handling: handlingSkill(a),
    assist: assistSkill(a),
    rebound: reboundSkill(a),
    perimDef: perimeterDefSkill(a),
    intDef: interiorDefSkill(a),
    steal: a.steal,
    block: a.block,
    ft: a.freeThrow,
    drain: MATCH.energyDrainPerMinute * (1 - (a.stamina - 50) * 0.008),
  };
}

function makeEntry(p: Player, teamId: number, pos: Position, starter: boolean, role: Role): OnPitch {
  return {
    p,
    pos,
    energy: p.fitness,
    onCourt: false,
    out: false,
    seconds: 0,
    line: newLine(p, teamId, role, starter, pos),
    sk: skillsOf(p, pos),
    posRating: {},
    starter,
  };
}

function ratingAt(o: OnPitch, pos: Position): number {
  let r = o.posRating[pos];
  if (r === undefined) {
    r = positionRating(o.p, pos);
    o.posRating[pos] = r;
  }
  return r;
}

/** In-game performance multiplier from energy. */
function energyFactor(energy: number): number {
  return 1 - (MATCH.energyImpact * (100 - Math.max(0, Math.min(100, energy)))) / 100;
}

function perf(o: OnPitch): number {
  return o.sk.fit * energyFactor(o.energy);
}

function buildSide(input: MatchSideInput, isHome: boolean): Side {
  const slots = FORMATIONS[input.formation].map((s) => s.pos);
  const roster: OnPitch[] = [];
  const court: (OnPitch | null)[] = slots.map(() => null);
  const seen = new Set<number>();
  input.lineup.forEach((p, i) => {
    if (!p || i >= slots.length || seen.has(p.id)) return;
    seen.add(p.id);
    const e = makeEntry(p, input.teamId, slots[i], true, FORMATIONS[input.formation][i].role);
    e.onCourt = true;
    court[i] = e;
    roster.push(e);
  });
  for (const p of input.bench) {
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    roster.push(makeEntry(p, input.teamId, p.position, false, POSITION_ROLE[p.position]));
  }
  const style = input.style ?? 'equilibrato';
  const fs = FORMATION_STYLE[input.formation];
  const b = input.boost ?? { attack: 1, defense: 1, rebound: 1 };
  const side: Side = {
    teamId: input.teamId,
    isHome,
    formation: input.formation,
    slots,
    court,
    roster,
    boost: { attack: b.attack * fs.attack, defense: b.defense * fs.defense, rebound: b.rebound * fs.rebound },
    threes: fs.threes * COACH.styleThrees[style],
    pace: COACH.stylePace[style],
    fatigue: style === 'pressing' || style === 'transizione' ? COACH.pressingFatigue : 1,
    injuryFactor: input.injuryFactor ?? 1,
    cardFactor: input.cardFactor ?? 1,
    teamFouls: 0,
    periods: [],
    possessions: 0,
  };
  // Empty starting slots are filled from the bench.
  for (let i = 0; i < court.length; i++) if (!court[i]) fillSlot(side, i, false);
  return side;
}

function onCourt(s: Side): OnPitch[] {
  return s.court.filter((o): o is OnPitch => o !== null);
}

/** Puts the best available reserve in slot i (or leaves it empty). */
function fillSlot(s: Side, i: number, garbage: boolean): void {
  const pos = s.slots[i];
  let best: OnPitch | null = null;
  let bestScore = -Infinity;
  for (const o of s.roster) {
    if (o.onCourt || o.out) continue;
    const score = garbage ? -ratingAt(o, pos) : ratingAt(o, pos) * energyFactor(o.energy);
    if (score > bestScore) {
      bestScore = score;
      best = o;
    }
  }
  s.court[i] = best;
  if (best) {
    best.onCourt = true;
    best.pos = pos;
    best.sk.fit = Math.sqrt(positionFit(best.p, pos));
  }
}

/** Coach's rotation at a dead ball: tired players rest when a reserve is better. */
function rotate(s: Side, garbage: boolean, period: number): void {
  for (let i = 0; i < s.court.length; i++) {
    const cur = s.court[i];
    if (!cur) {
      fillSlot(s, i, garbage);
      continue;
    }
    const pos = s.slots[i];
    if (garbage) {
      // Starters sit, the deep bench plays.
      if (!cur.starter) continue;
      const sub = s.roster.find((o) => !o.onCourt && !o.out && !o.starter);
      if (!sub) continue;
      swap(s, i, sub);
      continue;
    }
    // Players in foul trouble are protected (3 fouls in the first half, 4 before the last minutes).
    const trouble = (period <= 2 && cur.line.fouls >= 3) || (period === 3 && cur.line.fouls >= 4);
    const curScore = ratingAt(cur, pos) * energyFactor(cur.energy) * (cur.energy < MATCH.restEnergy ? MATCH.tiredPenalty : 1) * (trouble ? 0.8 : 1);
    let best: OnPitch | null = null;
    let bestScore = curScore * MATCH.subMargin;
    for (const o of s.roster) {
      if (o.onCourt || o.out) continue;
      const ready = o.energy >= Math.min(MATCH.readyEnergy, o.p.fitness - 3);
      const sc = ratingAt(o, pos) * energyFactor(o.energy) * (ready ? 1 : MATCH.tiredPenalty);
      if (sc > bestScore) {
        bestScore = sc;
        best = o;
      }
    }
    if (best) swap(s, i, best);
  }
}

function swap(s: Side, i: number, sub: OnPitch): void {
  const cur = s.court[i];
  if (cur) cur.onCourt = false;
  s.court[i] = sub;
  sub.onCourt = true;
  sub.pos = s.slots[i];
  sub.sk.fit = Math.sqrt(positionFit(sub.p, sub.pos));
}

function removeFromCourt(s: Side, o: OnPitch, garbage: boolean): void {
  const i = s.court.indexOf(o);
  o.onCourt = false;
  o.out = true;
  if (i >= 0) fillSlot(s, i, garbage);
}

function pickWeighted<T>(rng: Rng, items: readonly T[], weight: (t: T) => number): T {
  let total = 0;
  for (const it of items) total += Math.max(0, weight(it));
  if (total <= 0) return items[Math.floor(rng.next() * items.length)];
  let r = rng.next() * total;
  for (const it of items) {
    r -= Math.max(0, weight(it));
    if (r <= 0) return it;
  }
  return items[items.length - 1];
}

function avg(list: OnPitch[], f: (o: OnPitch) => number): number {
  if (!list.length) return 30;
  let s = 0;
  for (const o of list) s += f(o);
  // Missing players count as zero: a team short of players really is weaker.
  return s / Math.max(list.length, 5);
}

function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

export function pickInjury(rng: Rng): { type: string; matchesRemaining: number } {
  const inj = rng.weighted(INJURIES, (i) => i.weight);
  return { type: inj.type, matchesRemaining: rng.int(inj.min, inj.max) };
}

/**
 * PIR ("valutazione"): points + rebounds + assists + steals + blocks + fouls
 * drawn − missed shots − missed free throws − turnovers − fouls.
 */
export function rateLine(l: PlayerMatchLine): number {
  return (
    l.points +
    l.oreb +
    l.dreb +
    l.assists +
    l.steals +
    l.blocks +
    l.foulsDrawn -
    (l.fga - l.fgm) -
    (l.fta - l.ftm) -
    l.turnovers -
    l.fouls
  );
}

export function simulateMatch(homeInput: MatchSideInput, awayInput: MatchSideInput, rng: Rng, ctx: MatchContext): MatchResult {
  const home = buildSide(homeInput, true);
  const away = buildSide(awayInput, false);
  const events: MatchEvent[] = [];
  const score: [number, number] = [0, 0];
  const withEvents = !ctx.noEvents;
  const homeBonus = ctx.neutral ? 0 : 1;
  const biggest: [number, number] = [0, 0];
  let period = 1;
  let elapsedBefore = 0; // seconds of the previous periods
  let clock = 0; // seconds elapsed in the current period
  let periodLength = MATCH.periodSeconds;
  const paceFactor = 2 / (home.pace + away.pace);

  const now = () => Math.round(elapsedBefore + clock);
  const push = (e: Omit<MatchEvent, 'time' | 'period'>) => {
    // Injuries and ejections are always recorded: the league applies them.
    if (!withEvents && e.type !== 'injury' && e.type !== 'ejection') return;
    events.push({ time: now(), period, ...e, score: [score[0], score[1]] });
  };

  const garbageTime = (): boolean => {
    if (period < 4) return false;
    const left = periodLength - clock;
    return left <= MATCH.garbageSeconds && Math.abs(score[0] - score[1]) >= MATCH.garbageMargin;
  };

  const addPoints = (side: Side, o: OnPitch, pts: number) => {
    o.line.points += pts;
    const idx = side === home ? 0 : 1;
    score[idx] += pts;
    side.periods[period - 1] = (side.periods[period - 1] ?? 0) + pts;
    const other = side === home ? away : home;
    for (const x of onCourt(side)) x.line.plusMinus += pts;
    for (const x of onCourt(other)) x.line.plusMinus -= pts;
    const lead = score[idx] - score[1 - idx];
    if (lead > biggest[idx]) biggest[idx] = lead;
  };

  const commitFoul = (def: Side, fouler: OnPitch, fouled: OnPitch | null) => {
    fouler.line.fouls++;
    if (fouled) fouled.line.foulsDrawn++;
    def.teamFouls++;
    if (fouler.line.fouls >= MATCH.foulOut) {
      fouler.line.fouledOut = true;
      push({ type: 'foulOut', teamId: def.teamId, playerId: fouler.p.id });
      removeFromCourt(def, fouler, garbageTime());
    }
  };

  /** Free throws; returns true if the last one was missed (live rebound). */
  const freeThrows = (off: Side, shooter: OnPitch, n: number): boolean => {
    const pct = clamp(MATCH.freeThrowBase + MATCH.freeThrowPerPoint * shooter.sk.ft * (0.85 + 0.15 * energyFactor(shooter.energy)), 0.35, 0.95);
    let made = 0;
    let lastMissed = false;
    for (let k = 0; k < n; k++) {
      shooter.line.fta++;
      if (rng.next() < pct) {
        shooter.line.ftm++;
        made++;
        lastMissed = false;
      } else lastMissed = true;
    }
    if (made) addPoints(off, shooter, made);
    push({ type: 'freeThrows', teamId: off.teamId, playerId: shooter.p.id, points: made, attempts: n });
    return lastMissed;
  };

  /** Rebound battle after a miss: returns true for an offensive rebound. */
  const rebound = (off: Side, def: Side, fromFreeThrow: boolean): boolean => {
    const offC = onCourt(off);
    const defC = onCourt(def);
    const offR = avg(offC, (o) => o.sk.rebound * perf(o) * (MATCH.reboundWeight[o.pos] ?? 1)) * off.boost.rebound;
    const defR = avg(defC, (o) => o.sk.rebound * perf(o) * (MATCH.reboundWeight[o.pos] ?? 1)) * def.boost.rebound;
    let p = MATCH.offRebBase + MATCH.offRebPerPoint * (offR - defR);
    if (fromFreeThrow) p *= 0.45;
    p = clamp(p, 0.08, 0.5);
    if (rng.next() < p && offC.length) {
      const r = pickWeighted(rng, offC, (o) => o.sk.rebound ** 2 * (MATCH.reboundWeight[o.pos] ?? 1));
      r.line.oreb++;
      return true;
    }
    if (defC.length) {
      const r = pickWeighted(rng, defC, (o) => o.sk.rebound ** 2 * (MATCH.reboundWeight[o.pos] ?? 1));
      r.line.dreb++;
    }
    return false;
  };

  /**
   * One possession of `off`. Returns the seconds it used.
   */
  const possession = (off: Side, def: Side, maxSeconds: number): number => {
    off.possessions++;
    const offC = onCourt(off);
    const defC = onCourt(def);
    if (!offC.length || !defC.length) return maxSeconds;
    const isHome = off.isHome;
    const lateGame = period >= 4 && periodLength - clock <= 35;
    const offIdx = off === home ? 0 : 1;
    const deficit = score[offIdx] - score[1 - offIdx]; // > 0: offense leads

    let used = Math.max(4, (MATCH.possessionSeconds + (rng.next() * 2 - 1) * MATCH.possessionSpread) * paceFactor);

    // Intentional fouls: the trailing defense stops the clock.
    if (lateGame && deficit >= 1 && deficit <= 8 && rng.next() < 0.8) {
      used = Math.min(used, 2 + rng.next() * 4);
      const handler = pickWeighted(rng, offC, (o) => o.sk.handling * (MATCH.assistWeight[o.pos] ?? 1));
      const fouler = pickWeighted(rng, defC, (o) => 100 - o.line.fouls * 15);
      commitFoul(def, fouler, handler);
      const missed = freeThrows(off, handler, 2);
      if (missed && rebound(off, def, true)) return used + possessionTail(off, def);
      return used;
    }

    // 1. Turnover.
    const security = avg(offC, (o) => o.sk.handling * perf(o)) * off.boost.attack;
    const pressure = avg(defC, (o) => (0.6 * o.sk.perimDef + 0.4 * o.sk.steal) * perf(o)) * def.boost.defense;
    const pressing = def.pace > 1.03 ? 0.012 : 0;
    const toP = clamp(MATCH.turnoverBase - MATCH.turnoverPerPoint * (security - pressure) - (isHome ? MATCH.homeTurnoverBonus * homeBonus : 0) + pressing, 0.06, 0.24);
    if (rng.next() < toP) {
      const loser = pickWeighted(rng, offC, (o) => (MATCH.usageWeight[o.pos] ?? 1) * (o.sk.scoring / 65) ** 2 * (120 - o.sk.handling));
      loser.line.turnovers++;
      if (rng.next() < MATCH.stealShare) {
        const thief = pickWeighted(rng, defC, (o) => o.sk.steal ** 2);
        thief.line.steals++;
        push({ type: 'steal', teamId: def.teamId, playerId: thief.p.id, otherPlayerId: loser.p.id });
        // Steals often lead to quick possessions: the defense gets the ball fast.
        used *= 0.75;
      }
      return Math.min(used, maxSeconds);
    }

    // 2. Non-shooting foul.
    if (rng.next() < MATCH.nonShootingFoul) {
      const fouler = pickWeighted(rng, defC, (o) => (o.pos === 'C' || o.pos === 'PF' ? 1.2 : 1) * (6 - o.line.fouls));
      const fouled = pickWeighted(rng, offC, (o) => (MATCH.usageWeight[o.pos] ?? 1) * o.sk.scoring);
      commitFoul(def, fouler, fouled);
      if (def.teamFouls > MATCH.teamFoulBonus) {
        const missed = freeThrows(off, fouled, 2);
        if (missed && rebound(off, def, true)) return Math.min(used * 0.6, maxSeconds) + possessionTail(off, def);
        return Math.min(used * 0.6, maxSeconds);
      }
    }

    return Math.min(used, maxSeconds) + shot(off, def, false);
  };

  /** Continuation after an offensive rebound: a new shot attempt. */
  const possessionTail = (off: Side, def: Side): number => {
    return shot(off, def, true);
  };

  /** A shot attempt (and its consequences). Returns extra seconds used by putbacks. */
  const shot = (off: Side, def: Side, putback: boolean): number => {
    const offC = onCourt(off);
    const defC = onCourt(def);
    if (!offC.length || !defC.length) return 0;
    const isHome = off.isHome;
    const shooter = pickWeighted(
      rng,
      offC,
      (o) => (MATCH.usageWeight[o.pos] ?? 1) * (o.sk.scoring / 65) ** MATCH.usagePower * energyFactor(o.energy) * (putback ? o.sk.rebound / 60 : 1),
    );
    const mix = MATCH.shotMix;
    let type: ShotType;
    if (putback && rng.next() < 0.6) type = 'rim';
    else {
      const w = {
        rim: mix.rim.base * (shooter.sk.rim / 60) ** mix.rim.power,
        mid: mix.mid.base * (shooter.sk.mid / 60) ** mix.mid.power,
        three: mix.three.base * (shooter.sk.three / 60) ** mix.three.power * off.threes,
      };
      const total = w.rim + w.mid + w.three;
      const r = rng.next() * total;
      type = r < w.rim ? 'rim' : r < w.rim + w.mid ? 'mid' : 'three';
    }
    const skill = (type === 'rim' ? shooter.sk.rim : type === 'mid' ? shooter.sk.mid : shooter.sk.three) * perf(shooter) * off.boost.attack;
    // Rim shots are contested by the best rim protector, jump shots by the perimeter defense.
    let defense: number;
    if (type === 'rim') {
      let best = 0;
      for (const o of defC) best = Math.max(best, o.sk.intDef * perf(o));
      defense = 0.5 * best + 0.5 * avg(defC, (o) => o.sk.intDef * perf(o));
    } else {
      defense = avg(defC, (o) => o.sk.perimDef * perf(o));
    }
    defense *= def.boost.defense;
    // Ball movement: good passers create better shots.
    const creation = avg(offC, (o) => o.sk.assist * perf(o));
    let p = MATCH.makeBase[type] + MATCH.makePerPoint[type] * (skill - defense + 0.25 * (creation - 60));
    if (isHome) p += MATCH.homeMakeBonus * homeBonus;
    if (putback) p += 0.05;
    p = clamp(p, 0.12, 0.85);
    const pts = type === 'three' ? 3 : 2;

    // Shooting foul.
    if (rng.next() < MATCH.shootingFoul[type] * (putback ? 1.3 : 1)) {
      const fouler = pickWeighted(rng, defC, (o) =>
        type === 'rim' ? (o.pos === 'C' || o.pos === 'PF' ? 2 : 1) * (6 - o.line.fouls) : (o.pos === 'C' ? 0.6 : 1.2) * (6 - o.line.fouls),
      );
      commitFoul(def, fouler, shooter);
      if (rng.next() < p * MATCH.andOneFactor) {
        shooter.line.fga++;
        shooter.line.fgm++;
        if (type === 'three') {
          shooter.line.tpa++;
          shooter.line.tpm++;
        }
        addPoints(off, shooter, pts);
        const assister = assist(off, shooter, type);
        push({ type: 'basket', teamId: off.teamId, playerId: shooter.p.id, otherPlayerId: assister?.p.id, points: pts, andOne: true });
        const missed = freeThrows(off, shooter, 1);
        if (missed && rebound(off, def, true)) return MATCH.putbackSeconds + possessionTail(off, def);
        return 0;
      }
      const missed = freeThrows(off, shooter, pts);
      if (missed && rebound(off, def, true)) return MATCH.putbackSeconds + possessionTail(off, def);
      return 0;
    }

    shooter.line.fga++;
    if (type === 'three') shooter.line.tpa++;
    if (rng.next() < p) {
      shooter.line.fgm++;
      if (type === 'three') shooter.line.tpm++;
      addPoints(off, shooter, pts);
      const assister = assist(off, shooter, type);
      push({ type: 'basket', teamId: off.teamId, playerId: shooter.p.id, otherPlayerId: assister?.p.id, points: pts });
      return 0;
    }
    // Missed: maybe blocked.
    const blockAvg = avg(defC, (o) => o.sk.block * perf(o));
    if (rng.next() < MATCH.blockOnMiss[type] * (blockAvg / 55)) {
      const blocker = pickWeighted(rng, defC, (o) => o.sk.block ** 3 * (type === 'rim' ? (o.pos === 'C' || o.pos === 'PF' ? 2 : 0.7) : 1));
      blocker.line.blocks++;
      push({ type: 'block', teamId: def.teamId, playerId: blocker.p.id, otherPlayerId: shooter.p.id });
    }
    if (rebound(off, def, false)) return MATCH.putbackSeconds + possessionTail(off, def);
    return 0;
  };

  const assist = (off: Side, shooter: OnPitch, type: ShotType): OnPitch | null => {
    const mates = onCourt(off).filter((o) => o !== shooter);
    if (!mates.length) return null;
    const quality = avg(mates, (o) => o.sk.assist) / 60;
    if (rng.next() >= MATCH.assistShare[type] * clamp(quality, 0.75, 1.2)) return null;
    const a = pickWeighted(rng, mates, (o) => (MATCH.assistWeight[o.pos] ?? 1) * (o.sk.assist / 60) ** 3);
    a.line.assists++;
    return a;
  };

  /** Energy, minutes and injuries for `dt` seconds of play. */
  const tick = (dt: number) => {
    const minutes = dt / 60;
    for (const s of [home, away]) {
      for (const o of s.roster) {
        if (o.out) continue;
        if (o.onCourt) {
          o.seconds += dt;
          o.energy = Math.max(0, o.energy - o.sk.drain * s.fatigue * minutes);
          if (rng.next() < (MATCH.injuryPer40 * s.injuryFactor * dt) / 2400) {
            const inj = pickInjury(rng);
            push({ type: 'injury', teamId: s.teamId, playerId: o.p.id, injury: inj });
            removeFromCourt(s, o, garbageTime());
          }
        } else {
          o.energy = Math.min(o.p.fitness, o.energy + MATCH.energyRecoveryPerMinute * minutes);
        }
      }
      // Rare ejections (disqualifying or second unsportsmanlike foul).
      if (rng.next() < (MATCH.ejectionsPerTeam * s.cardFactor * dt) / 2400) {
        const list = onCourt(s);
        if (list.length) {
          const o = list[Math.floor(rng.next() * list.length)];
          o.line.fouls++;
          push({ type: 'ejection', teamId: s.teamId, playerId: o.p.id });
          removeFromCourt(s, o, garbageTime());
        }
      }
    }
  };

  // Alternating possession at the jump ball: home starts with 50%.
  let offense: Side = rng.next() < 0.5 ? home : away;
  const firstOffense = offense;
  let sinceRotation = 0;

  for (;;) {
    // Period loop.
    home.teamFouls = period <= 4 ? 0 : home.teamFouls;
    away.teamFouls = period <= 4 ? 0 : away.teamFouls;
    // Overtime team fouls continue from the 4th period (FIBA).
    home.periods[period - 1] = home.periods[period - 1] ?? 0;
    away.periods[period - 1] = away.periods[period - 1] ?? 0;
    clock = 0;
    periodLength = period <= MATCH.periods ? MATCH.periodSeconds : MATCH.overtimeSeconds;
    // Periods 2-4 start with the alternating possession.
    if (period > 1 && period <= 4) offense = period % 2 === 0 ? (firstOffense === home ? away : home) : firstOffense;
    rotate(home, false, period);
    rotate(away, false, period);
    while (clock < periodLength - 0.5) {
      const def = offense === home ? away : home;
      const left = periodLength - clock;
      let used = possession(offense, def, left);
      used = Math.min(used, left);
      tick(used);
      clock += used;
      sinceRotation += used;
      offense = def;
      if (sinceRotation >= 45) {
        sinceRotation = 0;
        const g = garbageTime();
        rotate(home, g, period);
        rotate(away, g, period);
      }
    }
    elapsedBefore += periodLength;
    if (withEvents) events.push({ time: Math.round(elapsedBefore), period, type: 'period', teamId: home.teamId, playerId: 0, score: [score[0], score[1]] });
    // Breaks: players catch their breath (half-time more).
    const rest = period === 2 ? 25 : 6;
    for (const s of [home, away]) for (const o of s.roster) o.energy = Math.min(o.p.fitness, o.energy + rest);
    if (period >= MATCH.periods && score[0] !== score[1]) break;
    period++;
    if (period > MATCH.periods + 6) {
      // Safety net (never reached in practice): a last basket decides.
      const s = rng.next() < 0.5 ? home : away;
      const list = onCourt(s);
      if (list.length) addPoints(s, list[0], 2);
      if (score[0] !== score[1]) break;
    }
  }

  const players: PlayerMatchLine[] = [];
  const teamStats = (s: Side): TeamMatchStats => {
    const t: TeamMatchStats = {
      points: 0,
      fgm: 0,
      fga: 0,
      tpm: 0,
      tpa: 0,
      ftm: 0,
      fta: 0,
      oreb: 0,
      dreb: 0,
      assists: 0,
      steals: 0,
      blocks: 0,
      turnovers: 0,
      fouls: 0,
      periods: s.periods.map((x) => x ?? 0),
      possessions: s.possessions,
      biggestLead: biggest[s === home ? 0 : 1],
    };
    for (const o of s.roster) {
      if (o.seconds <= 0 && !o.line.started) continue;
      const l = o.line;
      l.minutes = Math.round(o.seconds / 60);
      l.rating = rateLine(l);
      players.push(l);
      t.points += l.points;
      t.fgm += l.fgm;
      t.fga += l.fga;
      t.tpm += l.tpm;
      t.tpa += l.tpa;
      t.ftm += l.ftm;
      t.fta += l.fta;
      t.oreb += l.oreb;
      t.dreb += l.dreb;
      t.assists += l.assists;
      t.steals += l.steals;
      t.blocks += l.blocks;
      t.turnovers += l.turnovers;
      t.fouls += l.fouls;
    }
    return t;
  };
  const homeStats = teamStats(home);
  const awayStats = teamStats(away);

  return {
    fixtureId: ctx.fixtureId,
    competitionId: ctx.competitionId,
    season: ctx.season,
    round: ctx.round,
    homeId: home.teamId,
    awayId: away.teamId,
    homeScore: score[0],
    awayScore: score[1],
    ot: Math.max(0, period - MATCH.periods),
    events,
    home: homeStats,
    away: awayStats,
    players,
  };
}
