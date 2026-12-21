// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import AyoGame, { loadAyo } from '@/components/AyoGame';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
afterEach(() => { cleanup(); vi.useRealTimers(); window.localStorage.clear(); });

const wait = (ms: number) => { for (let t = 0; t < ms; t += 300) act(() => { vi.advanceTimersByTime(300); }); };

it('keeps the bot waiting while the pause menu is open', () => {
  vi.useFakeTimers();
  render(<AyoGame />);
  fireEvent.click(screen.getByRole('button', { name: 'Start game' }));
  fireEvent.click(screen.getByRole('button', { name: /^House 1 of You/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
  expect(screen.getByRole('dialog', { name: 'Paused' })).toBeTruthy();
  wait(20000);
  expect(loadAyo()!.g.turn).toBe(1); // still the bot's turn
  fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
  wait(20000);
  expect(loadAyo()!.g.turn).toBe(0);
});
