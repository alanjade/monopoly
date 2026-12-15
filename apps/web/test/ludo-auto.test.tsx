// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import LudoGame from '@/components/LudoGame';
import { loadLudo } from '@/lib/ludo-session';
import { HOME, autoMove, newGame, roll, trackIndex } from '@/lib/ludo';

beforeEach(() => { vi.stubGlobal('matchMedia', () => ({ matches: true })); vi.useFakeTimers(); });
afterEach(() => { vi.unstubAllGlobals(); cleanup(); vi.useRealTimers(); window.localStorage.clear(); });

/** Green's pieces (the rest in the yard), with opponents optionally on green's squares `rivals`. */
const game = (pieces: number[], dice: [number, number], rivals: number[] = []) => {
  const g = newGame(4, 1, 'naija');
  g.pieces[0] = [...pieces];
  rivals.forEach((rival, i) => { g.pieces[1]![i] = Array.from({ length: 51 }, (_, p) => p).find((p) => trackIndex(1, p) === trackIndex(0, rival))!; });
  return roll(g, ...dice);
};
const lone = (pos: number) => [pos, -1, -1, -1];

describe('playing for you when only one piece can move', () => {
  it.each([
    ['two different numbers', lone(10), [2, 3], 15],
    ['a double', lone(10), [3, 3], 16],
    ['the last piece on the board', [30, HOME, HOME, HOME], [2, 5], 37],
    ['a six with every piece in the yard', lone(-1), [6, 3], 3],
    ['only one die fitting, which finishes the piece', [53, HOME, HOME, HOME], [3, 2], HOME],
  ] as const)('plays both dice out on %s', (_, pieces, dice, lands) => {
    window.localStorage.setItem('lagos-tycoon:ludo', JSON.stringify({
      g: game([...pieces], [...dice]), cfg: ['You', 'Bisi', 'Emeka', 'Zainab'].map((name, i) => ({ name, bot: i > 0 })), level: 'balanced', savedAt: 1,
    }));
    render(<LudoGame />);
    fireEvent.click(screen.getByRole('button', { name: 'Continue game' }));
    for (let n = 0; n < 2; n++) act(() => { vi.advanceTimersByTime(600); });
    // A finished game is not kept, so the winning move leaves nothing saved.
    if (pieces[1] === HOME && lands === HOME) expect(loadLudo()).toBeNull();
    else expect(loadLudo()!.g.pieces[0]![0]).toBe(lands);
  });

  it('waits when there is something to capture on the way', () => {
    // Either die alone lands on someone and goes home; both together passes the two of them.
    expect(autoMove(game(lone(5), [2, 3], [7, 8]))).toBeNull();
  });

  it('waits when another piece can move instead', () => {
    expect(autoMove(game([10, 20, -1, -1], [2, 3]))).toBeNull();
  });
});
