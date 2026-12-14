import { REGION_BY_ID } from '../engine/generator/regions';
import type { AttributeKey, MatchEvent, Player, Role } from '../engine/types';

export const ROLE_LABEL: Record<Role, string> = { G: 'Esterno', F: 'Ala', C: 'Centro' };

export const ATTRIBUTE_LABEL: Record<AttributeKey, string> = {
  speed: 'Velocità',
  athleticism: 'Atletismo',
  stamina: 'Resistenza',
  strength: 'Forza',
  finishing: 'Conclusione al ferro',
  post: 'Gioco in post',
  midRange: 'Tiro dalla media',
  threePoint: 'Tiro da tre',
  freeThrow: 'Tiri liberi',
  ballHandling: 'Palleggio',
  passing: 'Passaggio',
  perimeterDef: 'Difesa sul perimetro',
  interiorDef: 'Difesa in area',
  steal: 'Recuperi',
  block: 'Stoppate',
  rebounding: 'Rimbalzi',
  iq: 'Intelligenza cestistica',
  composure: 'Freddezza',
};

export const ATTRIBUTE_SHORT: Record<AttributeKey, string> = {
  speed: 'VEL',
  athleticism: 'ATL',
  stamina: 'RES',
  strength: 'FOR',
  finishing: 'FER',
  post: 'PST',
  midRange: 'MED',
  threePoint: 'TRE',
  freeThrow: 'TL',
  ballHandling: 'PAL',
  passing: 'PAS',
  perimeterDef: 'DPE',
  interiorDef: 'DIN',
  steal: 'REC',
  block: 'STO',
  rebounding: 'RIM',
  iq: 'QI',
  composure: 'FRE',
};

export function money(x: number): string {
  const sign = x < 0 ? '−' : '';
  const a = Math.abs(x);
  if (a >= 1_000_000) return `${sign}€${(a / 1_000_000).toFixed(a >= 10_000_000 ? 0 : 1).replace('.', ',')} mln`;
  if (a >= 1_000) return `${sign}€${Math.round(a / 1_000)}k`;
  return `${sign}€${Math.round(a)}`;
}

export function fullName(p: Player): string {
  return `${p.firstName} ${p.lastName}`;
}

export function shortName(p: Player): string {
  return `${p.firstName[0]}. ${p.lastName}`;
}

export function regionName(id: string): string {
  return REGION_BY_ID[id]?.name ?? id;
}

export function regionCode(id: string): string {
  return REGION_BY_ID[id]?.code ?? id;
}

/** Game clock of an event: "Q2 04:31" (time left in the period), "OT1 01:12". */
export function minuteLabel(e: Pick<MatchEvent, 'time' | 'period'>): string {
  const start = e.period <= 4 ? (e.period - 1) * 600 : 2400 + (e.period - 5) * 300;
  const len = e.period <= 4 ? 600 : 300;
  const left = Math.max(0, start + len - e.time);
  const mm = String(Math.floor(left / 60)).padStart(2, '0');
  const ss = String(Math.round(left % 60)).padStart(2, '0');
  return `${periodLabel(e.period)} ${mm}:${ss}`;
}

/** "Q1"... "Q4", then "OT1", "OT2"... */
export function periodLabel(period: number): string {
  return period <= 4 ? `Q${period}` : `OT${period - 4}`;
}

/** "84-79", with "d.t.s." after overtime. */
export function scoreLabel(r: { homeScore: number; awayScore: number; ot?: number }): string {
  return `${r.homeScore} - ${r.awayScore}`;
}

/** Overtime note: "d.t.s." or "2 t.s.". */
export function otLabel(ot: number | undefined): string {
  return !ot ? '' : ot === 1 ? 'd.t.s.' : `${ot} t.s.`;
}

/** Height in metres, "2,05 m". */
export function heightLabel(cm: number | undefined): string {
  return cm ? `${(cm / 100).toFixed(2).replace('.', ',')} m` : '—';
}

/** One decimal with a comma. */
export function dec(x: number, digits = 1): string {
  return x.toFixed(digits).replace('.', ',');
}

export function textRatingClass(x: number): string {
  return ratingClass(x).replace('r-', 't-');
}

export const FOCUS_LABEL: Record<string, string> = {
  bilanciato: 'Bilanciato',
  regia: 'Regia',
  tiro: 'Tiro',
  difesa: 'Difesa',
  fisico: 'Fisico',
  lunghi: 'Lunghi (post e rimbalzi)',
};

export function seasonLabel(s: number): string {
  return `${s}/${String(s + 1).slice(2)}`;
}

export function signedMoney(x: number): string {
  return `${x >= 0 ? '+' : '−'}${money(Math.abs(x))}`;
}

/** CSS class for a 0-100 rating. */
export function ratingClass(x: number): string {
  if (x >= 80) return 'r-top';
  if (x >= 70) return 'r-good';
  if (x >= 60) return 'r-ok';
  if (x >= 50) return 'r-low';
  return 'r-bad';
}

/** "Direttore sportivo Rossi", or just the title when no real name was chosen. */
export function directorLabel(name: string): string {
  return ['Allenatore', 'Direttore sportivo', ''].includes(name.trim()) ? 'Direttore sportivo' : `Direttore sportivo ${name}`;
}

/** "18,4 pt/partita" from total points and games played. */
export function ppgLabel(points: number, games: number | undefined): string {
  return `${dec(games ? points / games : points)} pt/partita`;
}
