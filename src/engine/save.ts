import { SAVE_VERSION } from './league/game';
import { type GameState } from './types';

export class SaveFormatError extends Error {}

/**
 * First compatible save version. Versions below 100 belong to the football
 * game; version 100 is the first basketball release (before the NBA, the new
 * divisions and the players' weight): its world cannot be converted.
 */
export const FIRST_COMPATIBLE_VERSION = 101;

export function isCompatible(version: number): boolean {
  return version >= FIRST_COMPATIBLE_VERSION && version <= SAVE_VERSION;
}

/** Brings a save up to the current format (older formats are rejected). */
export function migrate(raw: GameState): GameState {
  if (raw.meta.version === 100) {
    throw new SaveFormatError('Salvataggio della prima versione di Basket GM: il mondo di gioco è cambiato (NBA, nuovi campionati, peso dei giocatori) e non può essere convertito. Inizia una nuova carriera.');
  }
  if (raw.meta.version < FIRST_COMPATIBLE_VERSION) {
    throw new SaveFormatError('Salvataggio di una versione precedente del gioco (calcio): non è compatibile con Basket GM. Inizia una nuova carriera.');
  }
  raw.meta.version = SAVE_VERSION;
  return raw;
}

/** Parses and validates an exported save (JSON text). */
export function parseSave(json: string): GameState {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new SaveFormatError('Il file non è un JSON valido.');
  }
  const g = data as Partial<GameState> | null;
  const ok =
    !!g &&
    typeof g === 'object' &&
    !!g.meta &&
    typeof g.meta.version === 'number' &&
    typeof g.meta.season === 'number' &&
    typeof g.meta.userTeamId === 'number' &&
    Array.isArray(g.teams) &&
    g.teams.length > 0 &&
    !!g.players &&
    typeof g.players === 'object' &&
    Array.isArray(g.fixtures) &&
    Array.isArray(g.rngState);
  if (!ok) throw new SaveFormatError('Il file non sembra un salvataggio di Basket GM.');
  if (g.meta!.version > SAVE_VERSION) throw new SaveFormatError('Salvataggio creato da una versione più recente del gioco.');
  return migrate(g as GameState);
}

export function serializeSave(game: GameState): string {
  return JSON.stringify(game);
}
