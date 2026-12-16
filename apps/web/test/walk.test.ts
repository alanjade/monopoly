import { describe, expect, it } from 'vitest';
import { route } from '@/lib/walk';

const squares = (from: number, to: number, roll: number, jailed = false) => route(from, to, roll, jailed).filter((s) => s.kind !== 'rest' && s.kind !== 'hold').map((s) => s.to);

describe('token walk', () => {
  it('steps through every tile, past GO', () => {
    expect(squares(38, 3, 5)).toEqual([39, 0, 1, 2, 3]);
  });
  it('walks back for "go back 3 spaces" after landing on the card', () => {
    expect(squares(2, 4, 5)).toEqual([3, 4, 5, 6, 7, 6, 5, 4]);
  });
  it('walks a full lap, not back 2, when a card sends a token round the board to just behind it', () => {
    const s = squares(2, 5, 5); // lands on Go-Slow at 7, the card says "Take the BRT" and the engine goes forward 38 squares
    expect(s.slice(0, 5)).toEqual([3, 4, 5, 6, 7]);
    expect(s.slice(5, 8)).toEqual([8, 9, 10]);
    expect(s.at(-1)).toBe(5);
    expect(s).toContain(0);
  });
  it('walks to Go to jail, then slides to jail', () => {
    expect(squares(26, 10, 4, true)).toEqual([27, 28, 29, 30, 10]);
  });
  it('slides straight to jail after three doubles', () => {
    expect(squares(15, 10, 0, true)).toEqual([10]);
  });
  it('keeps long card moves short and does nothing when the token stays put', () => {
    const steps = route(8, 5, 4, false);
    expect(steps.reduce((ms, s) => ms + s.wait, 0)).toBeLessThan(3600);
    expect(route(7, 7, 6, false)).toEqual([]);
  });
  it('parks on the Chance tile to read the card, then carries on to where it sends the token', () => {
    const steps = route(0, 15, 7, false);
    const at = steps.findIndex((x) => x.kind === 'hold');
    expect(steps[at]!.to).toBe(7);
    expect(steps.slice(0, at).map((x) => x.to)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(steps[at + 1]!.to).toBe(8);
    expect(steps.filter((x) => x.kind === 'hold')).toHaveLength(1);
  });
  it('does not park for an ordinary landing or for Go to jail', () => {
    expect(route(0, 6, 6, false).some((x) => x.kind === 'hold')).toBe(false);
    expect(route(26, 10, 4, true).some((x) => x.kind === 'hold')).toBe(false);
  });
});
