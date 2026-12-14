import { describe, expect, it } from 'vitest';
import { createGame, SAVE_VERSION } from '../engine/league/game';
import { migrate, SaveFormatError } from '../engine/save';
import { ATTRIBUTE_KEYS, type GameState } from '../engine/types';

describe('player attributes', () => {
  it('has at least 15 attributes, all in range, and a realistic height', () => {
    expect(ATTRIBUTE_KEYS.length).toBeGreaterThanOrEqual(15);
    const g = createGame({ seed: 'attributi', managerName: 'T', userTeamId: 0, saveId: 'x', now: 0, leagues: ['it1'] });
    for (const p of Object.values(g.players)) {
      for (const k of ATTRIBUTE_KEYS) {
        expect(p.attrs[k]).toBeGreaterThanOrEqual(1);
        expect(p.attrs[k]).toBeLessThanOrEqual(99);
      }
      expect(p.height).toBeGreaterThanOrEqual(170);
      expect(p.height).toBeLessThanOrEqual(230);
    }
  });

  it('keeps current saves and rejects the football saves', () => {
    const g = createGame({ seed: 'migrazione', managerName: 'T', userTeamId: 0, saveId: 'x', now: 0, leagues: ['it1'] });
    expect(migrate(structuredClone(g)).meta.version).toBe(SAVE_VERSION);
    const old = structuredClone(g) as GameState;
    old.meta.version = 40;
    expect(() => migrate(old)).toThrow(SaveFormatError);
  });
});
