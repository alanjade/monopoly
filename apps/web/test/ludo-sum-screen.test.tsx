// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import LudoGame from '@/components/LudoGame';
import { loadLudo } from '@/lib/ludo-session';

beforeEach(() => { vi.stubGlobal('matchMedia', () => ({ matches: true })); vi.useFakeTimers(); });
afterEach(() => { vi.unstubAllGlobals(); cleanup(); vi.useRealTimers(); window.localStorage.clear(); });

const resume = (first: number, dice: number[]) => {
  window.localStorage.setItem('lagos-tycoon:ludo', JSON.stringify({
    g: { pieces: [[first, -1, -1, -1], [-1, -1, -1, -1], [-1, -1, -1, -1], [-1, -1, -1, -1]], seats: [0, 1, 2, 3], hands: [[0], [1], [2], [3]], turn: 0, dice, left: dice, bonus: false, doubles: 0, winner: null, rng: 1, event: { kind: 'none', seat: 0 } },
    cfg: ['You', 'Bisi', 'Emeka', 'Zainab'].map((name, i) => ({ name, bot: i > 0 })), level: 'balanced', savedAt: 1,
  }));
  render(<LudoGame />);
  fireEvent.click(screen.getByRole('button', { name: 'Continue game' }));
  act(() => { vi.advanceTimersByTime(2000); });
};

// When both dice give the same result however the piece is played, the game plays it (see `autoMove`), so there is no
// Both button to tap and the piece still ends up in the same place.
describe('a piece that lands in the same place either way is moved for you', () => {
  it.each([
    ['a six with every piece in the yard', -1, [6, 3], 3],
    ['a double with one piece out', 10, [3, 3], 16],
  ])('%s', (_, first, dice, lands) => {
    resume(first, dice);
    act(() => { vi.advanceTimersByTime(6000); });
    expect(screen.queryByRole('button', { name: /Both dice together/ })).toBeNull();
    expect(loadLudo()!.g.pieces[0]).toContain(lands);
  });
});
