import { POSITION_LABEL, POSITION_ROLE } from './positions';
import type { FormationId, Position, Role } from './types';

/**
 * A "quintetto" (starting five) is a list of 5 slots. Each slot asks for a
 * position and has a place on a half court drawn with the basket on the left:
 * x = 0 (baseline) .. 100 (half-court line), y = 0 (top) .. 100 (bottom).
 *
 * The classic five plays the five positions; the others are the usual
 * variants of European basketball: three guards, two playmakers, small ball
 * (power forward at centre), a big lineup with two forwards and two centres.
 * Each shape has a small effect on the team (spacing and pace against size
 * and rebounds, see FORMATION_STYLE) and changes the shot mix; no lineup is
 * better than the others for the same squad.
 */
export interface FormationSlot {
  /** Macro role of the slot. */
  role: Role;
  /** Position the slot asks for: decides the player's rating and out-of-position penalty. */
  pos: Position;
  /** Short Italian label of the position, shown on the court. */
  label: string;
  x: number;
  y: number;
}

/** Court spots of each position (two players of the same position use the second spot). */
const SPOTS: Record<Position, [number, number][]> = {
  PG: [[78, 50], [62, 22]],
  SG: [[58, 15], [58, 85]],
  SF: [[40, 86], [40, 14]],
  PF: [[24, 30], [26, 72]],
  C: [[13, 56], [16, 38]],
};

function five(...positions: Position[]): FormationSlot[] {
  const used: Partial<Record<Position, number>> = {};
  return positions.map((pos) => {
    const k = used[pos] ?? 0;
    used[pos] = k + 1;
    const [x, y] = SPOTS[pos][Math.min(k, SPOTS[pos].length - 1)];
    return { role: POSITION_ROLE[pos], pos, label: POSITION_LABEL[pos], x, y };
  });
}

export const FORMATIONS: Record<FormationId, FormationSlot[]> = {
  classico: five('PG', 'SG', 'SF', 'PF', 'C'),
  treguardie: five('PG', 'SG', 'SG', 'SF', 'C'),
  doppioplay: five('PG', 'PG', 'SF', 'PF', 'C'),
  smallball: five('PG', 'SG', 'SF', 'SF', 'PF'),
  jumbo: five('PG', 'SF', 'SF', 'PF', 'C'),
  duecentri: five('PG', 'SG', 'SF', 'C', 'C'),
};

export const FORMATION_IDS = Object.keys(FORMATIONS) as FormationId[];

/** Italian names of the starting fives. */
export const FORMATION_NAME: Record<FormationId, string> = {
  classico: 'Quintetto classico',
  treguardie: 'Tre esterni',
  doppioplay: 'Doppio playmaker',
  smallball: 'Small ball',
  jumbo: 'Quintetto alto',
  duecentri: 'Due centri',
};

/** Short description of each starting five. */
export const FORMATION_INFO: Record<FormationId, string> = {
  classico: 'Playmaker, guardia, ala piccola, ala grande e centro.',
  treguardie: 'Una guardia in più al posto dell’ala grande: più tiro e ritmo, meno rimbalzi.',
  doppioplay: 'Due playmaker in campo: palla più sicura, meno tiro dall’angolo.',
  smallball: 'Ala grande da centro: spaziature e velocità, area più scoperta.',
  jumbo: 'Ala piccola al posto della guardia: centimetri e rimbalzi, meno palleggio.',
  duecentri: 'Due lunghi veri: dominio in area e a rimbalzo, poco tiro da fuori.',
};

export function isFormation(id: string): id is FormationId {
  return Object.prototype.hasOwnProperty.call(FORMATIONS, id);
}

export function roleCounts(formation: FormationId): Record<Role, number> {
  const c: Record<Role, number> = { G: 0, F: 0, C: 0 };
  for (const s of FORMATIONS[formation]) c[s.role]++;
  return c;
}

/**
 * Style of a starting five, derived from its shape: more guards = more
 * spacing, pace and ball security but fewer rebounds and weaker rim
 * protection; more bigs = the opposite. Kept small: a 1% change is about one
 * point of rating.
 */
export function formationStyle(formation: FormationId): { attack: number; defense: number; rebound: number; threes: number } {
  const c = roleCounts(formation);
  const small = c.G - 2; // extra guards
  const big = c.C - 1; // extra centres
  return {
    attack: 1 + 0.008 * small - 0.006 * big,
    defense: 1 - 0.004 * small + 0.006 * big,
    rebound: 1 - 0.02 * small + 0.025 * big - (c.C === 0 ? 0.02 : 0),
    threes: 1 + 0.12 * small - 0.12 * big + (c.C === 0 ? 0.1 : 0),
  };
}

export const FORMATION_STYLE = Object.fromEntries(FORMATION_IDS.map((f) => [f, formationStyle(f)])) as Record<
  FormationId,
  { attack: number; defense: number; rebound: number; threes: number }
>;

/** Starting fives grouped for menus. */
export function formationGroups(): { label: string; ids: FormationId[] }[] {
  return [
    { label: 'Tradizionali', ids: ['classico', 'jumbo', 'duecentri'] },
    { label: 'Piccoli', ids: ['treguardie', 'doppioplay', 'smallball'] },
  ];
}
