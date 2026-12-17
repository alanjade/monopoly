// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import AyoGame, { loadAyo } from '@/components/AyoGame';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
afterEach(() => { cleanup(); vi.useRealTimers(); window.localStorage.clear(); });

it('plays a move, lets the bot answer and saves the game', () => {
  vi.useFakeTimers();
  render(<AyoGame />);
  fireEvent.click(screen.getByRole('button', { name: 'Start game' }));
  fireEvent.click(screen.getByRole('button', { name: /^House 1 of You/ }));
  // Each timer is set after the last render, so step through the sowing and the bot's turn.
  for (let i = 0; i < 60; i++) act(() => { vi.advanceTimersByTime(300); });
  expect(loadAyo()!.g.turn).toBe(0);
});
