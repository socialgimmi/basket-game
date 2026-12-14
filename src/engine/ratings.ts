import { ECONOMY, POSITION_WEIGHTS } from './config';
import type { Attributes, Player, Position } from './types';

export function clampRating(x: number): number {
  return Math.max(1, Math.min(99, Math.round(x)));
}

/** OVR weights as arrays (faster than walking the object every time). */
const WEIGHT_LIST = Object.fromEntries(
  (Object.keys(POSITION_WEIGHTS) as Position[]).map((r) => [r, Object.entries(POSITION_WEIGHTS[r]) as [keyof Attributes, number][]]),
) as Record<Position, [keyof Attributes, number][]>;

/** Overall rating for a set of attributes played in a given position. */
export function computeOvr(attrs: Attributes, pos: Position): number {
  let sum = 0;
  for (const [key, w] of WEIGHT_LIST[pos]) sum += attrs[key] * w;
  return Math.round(sum);
}

/** Overall scoring ability (who takes the shots). */
export function scoringSkill(a: Attributes): number {
  return 0.28 * Math.max(a.threePoint, a.finishing) + 0.2 * a.finishing + 0.16 * a.threePoint + 0.12 * a.midRange + 0.1 * a.post + 0.08 * a.ballHandling + 0.06 * a.composure;
}

/** Kept for compatibility with the shared helpers: scoring ability. */
export function shotSkill(a: Attributes): number {
  return scoringSkill(a);
}

/** Skill on each shot type. */
export function rimSkill(a: Attributes): number {
  return 0.45 * a.finishing + 0.2 * a.athleticism + 0.15 * a.post + 0.1 * a.strength + 0.1 * a.composure;
}
export function midSkill(a: Attributes): number {
  return 0.65 * a.midRange + 0.15 * a.composure + 0.1 * a.ballHandling + 0.1 * a.iq;
}
export function threeSkill(a: Attributes): number {
  return 0.8 * a.threePoint + 0.12 * a.composure + 0.08 * a.iq;
}

/** Free-throw shooting. */
export function penaltySkill(a: Attributes): number {
  return a.freeThrow;
}

/** Chance of providing the assist. */
export function assistSkill(a: Attributes): number {
  return 0.55 * a.passing + 0.25 * a.iq + 0.2 * a.ballHandling;
}

/** Ball security (fewer turnovers). */
export function handlingSkill(a: Attributes): number {
  return 0.45 * a.ballHandling + 0.35 * a.passing + 0.2 * a.iq;
}

export function reboundSkill(a: Attributes): number {
  return 0.6 * a.rebounding + 0.2 * a.strength + 0.2 * a.athleticism;
}

export function perimeterDefSkill(a: Attributes): number {
  return 0.6 * a.perimeterDef + 0.15 * a.steal + 0.15 * a.speed + 0.1 * a.iq;
}

export function interiorDefSkill(a: Attributes): number {
  return 0.5 * a.interiorDef + 0.25 * a.block + 0.15 * a.strength + 0.1 * a.athleticism;
}

/** Kept for compatibility: rim protection. */
export function goalkeeping(a: Attributes): number {
  return interiorDefSkill(a);
}

export function playerOvr(p: Player): number {
  return computeOvr(p.attrs, p.position);
}

export function ageOf(p: Pick<Player, 'birthYear'>, season: number): number {
  return season - p.birthYear;
}

/** Rounds money to 2 significant-ish digits, to look like real figures. */
export function roundMoney(x: number): number {
  if (x <= 0) return 0;
  const magnitude = Math.pow(10, Math.max(3, Math.floor(Math.log10(x)) - 1));
  return Math.round(x / magnitude) * magnitude;
}

function ageFactor(age: number): number {
  for (const b of ECONOMY.valueAgeFactors) if (age <= b.maxAge) return b.factor;
  return ECONOMY.valueAgeFactors[ECONOMY.valueAgeFactors.length - 1].factor;
}

/** Market value (buyout); `factor` reflects the economy of the player's league (1 = Serie A). */
export function marketValue(ovr: number, potential: number, age: number, factor = 1): number {
  const base = ECONOMY.valueAt60 * Math.exp(ECONOMY.valueGrowthPerPoint * (ovr - 60));
  const upside = age <= 24 ? Math.max(0, potential - ovr) : 0;
  const v = base * ageFactor(age) * (1 + ECONOMY.valuePotentialPerPoint * upside) * factor;
  return roundMoney(Math.max(ECONOMY.minValue * Math.min(1, factor), v));
}

/** Yearly salary a player expects for his level and age; `factor` = league wage factor. */
export function salaryDemand(ovr: number, age: number, factor = 1): number {
  let s = ECONOMY.salaryAt60 * Math.exp(ECONOMY.salaryGrowthPerPoint * (ovr - 60));
  if (age >= 30) s *= 1 + ECONOMY.salaryVeteranBonus;
  if (age <= 19) s *= 0.6;
  s *= factor;
  return roundMoney(Math.max(ECONOMY.absoluteMinSalary, ECONOMY.minSalary * factor, s));
}

export function updateValue(p: Player, season: number, factor = 1): void {
  p.value = marketValue(playerOvr(p), p.potential, ageOf(p, season), factor);
}

/** Height shown as 2,05 m. */
export function formatHeight(cm: number): string {
  return `${(cm / 100).toFixed(2).replace('.', ',')} m`;
}
