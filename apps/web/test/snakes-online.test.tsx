// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { snakes } from '@lagos/engine';
import SnakesOnline from '@/components/SnakesOnline';
import type { RoomSnakes } from '@/lib/online';

afterEach(() => { cleanup(); window.localStorage.clear(); });

const seats = [1, 2, 3].map((id) => ({ id, name: ['Tunde', 'Amaka', 'Chidi'][id - 1]!, color: '#000', connected: true, bot: false, holdLeft: null }));
const room = (g: snakes.Snakes, rematch: number[] = []): RoomSnakes => ({ g, seats, hostId: 1, rematch });
const props = { problem: null, onRoll: vi.fn(), onRematch: vi.fn(), onBot: vi.fn(), onResign: vi.fn(), onLeave: vi.fn() };
const roll = () => screen.getByRole('button', { name: 'Roll the die' }) as HTMLButtonElement;

it('lets you roll only on your turn', () => {
  const onRoll = vi.fn();
  const g = snakes.newGame(3, 1);
  const view = render(<SnakesOnline {...props} onRoll={onRoll} room={room(g)} me={1} />);
  expect(roll().disabled).toBe(false);
  fireEvent.click(roll());
  expect(onRoll).toHaveBeenCalledTimes(1);
  view.rerender(<SnakesOnline {...props} onRoll={onRoll} room={room(g)} me={2} />);
  expect(roll().disabled).toBe(true);
  expect(screen.getAllByRole('status')[0]!.textContent).toContain('Tunde');
});

it('dims a player who left and does not let them roll or resign', () => {
  const g = { ...snakes.newGame(3, 1), out: [false, false, true] };
  render(<SnakesOnline {...props} room={room(g)} me={3} />);
  expect(roll().disabled).toBe(true);
  expect(screen.queryByRole('button', { name: 'Resign' })).toBeNull();
});

it('asks before resigning, and offers a rematch once the game is won', () => {
  const onResign = vi.fn(), onRematch = vi.fn();
  const view = render(<SnakesOnline {...props} onResign={onResign} room={room(snakes.newGame(3, 1))} me={2} />);
  fireEvent.click(screen.getByRole('button', { name: 'Resign' }));
  fireEvent.click(screen.getByRole('button', { name: 'Yes, resign' }));
  expect(onResign).toHaveBeenCalled();

  const won = { ...snakes.newGame(3, 1), winner: 1 };
  view.rerender(<SnakesOnline {...props} onRematch={onRematch} room={room(won, [3])} me={2} />);
  expect(screen.getAllByRole('status')[0]!.textContent).toMatch(/Amaka/);
  expect(screen.getAllByRole('status').some((e) => /Chidi/.test(e.textContent ?? '') && /rematch/i.test(e.textContent ?? ''))).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Play again' }));
  expect(onRematch).toHaveBeenCalled();
});

it('the Snakes start screen links to online play', async () => {
  const { default: SnakesGame } = await import('@/components/SnakesGame');
  render(<SnakesGame />);
  expect((screen.getByRole('link', { name: /online/i }) as HTMLAnchorElement).getAttribute('href')).toBe('/online#snakes');
});
