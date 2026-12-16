// @vitest-environment jsdom
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import LudoGame from '@/components/LudoGame';
import { defaultConfig, saveLudo } from '@/lib/ludo-session';
import { HOME, newGame } from '@/lib/ludo';
import { loadProfile } from '@/lib/profile';
import { screen, fireEvent } from '@testing-library/react';

beforeEach(() => { vi.stubGlobal('matchMedia', () => ({ matches: true })); });
afterEach(() => { vi.unstubAllGlobals(); cleanup(); window.localStorage.clear(); });

it('a Ludo game on one phone goes on the profile when it is won, once', async () => {
  const g = newGame(4, 1, 'flex');
  const near = { ...g, pieces: g.pieces.map((r, s) => (s === 0 ? [HOME, HOME, HOME, HOME - 1] : r)), dice: [1], left: [1] };
  saveLudo({ g: near, cfg: defaultConfig('Ada'), level: 'balanced', moveSeconds: 0 });
  render(<LudoGame />);
  fireEvent.click(screen.getByRole('button', { name: 'Continue game' }));
  await waitFor(() => expect(loadProfile().by.ludo).toEqual({ games: 1, wins: 1 }), { timeout: 3000 });
  expect(loadProfile().games).toBe(1);
});
