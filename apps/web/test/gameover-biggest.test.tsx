// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BOARD, createGame } from '@lagos/engine';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import { GameOverScreen } from '@/components/screens/GameOver';

afterEach(cleanup);

function over(by: number | undefined) {
  const s = createGame(['Tunde', 'Amaka'], 3);
  s.phase = 'over'; s.winner = 0;
  const eko = BOARD.find((q) => q.name.startsWith('Eko Atlantic'))!;
  s.biggestBuy = { square: eko.i, price: eko.price!, ...(by === undefined ? {} : { by }) };
  return s;
}

describe('Game over: biggest buy', () => {
  it('says who made it, so another player\'s buy is not shown as yours', () => {
    render(<GameOverScreen state={over(1)} colors={['#0B6B3A', '#D4468B']} bots={[false, true]} />);
    expect(screen.getByText(/Eko Atlantic.*\(Amaka\)/)).toBeTruthy();
  });

  it('still renders for older saves that did not record the buyer', () => {
    render(<GameOverScreen state={over(undefined)} colors={['#0B6B3A', '#D4468B']} bots={[false, true]} />);
    const line = screen.getByText(/Eko Atlantic/);
    expect(line.textContent).not.toMatch(/\(/);
  });
});
