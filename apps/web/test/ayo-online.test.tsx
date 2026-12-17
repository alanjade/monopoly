// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ayo } from '@lagos/engine';
import AyoOnline from '@/components/AyoOnline';
import type { RoomAyo } from '@/lib/online';

afterEach(() => { cleanup(); vi.useRealTimers(); window.localStorage.clear(); });

const seats = [1, 2].map((id) => ({ id, name: id === 1 ? 'Tunde' : 'Amaka', color: '#000', connected: true, bot: false, holdLeft: null }));
const room = (g: ayo.Ayo): RoomAyo => ({ g, seats, hostId: 1, rematch: [] });
const props = { problem: null, onRematch: vi.fn(), onTakeBack: vi.fn(), onBot: vi.fn(), onResign: vi.fn(), onLeave: vi.fn() };
const house = (who: string, n: number) => screen.getByRole('button', { name: new RegExp(`^House ${n} of ${who},`) }) as HTMLButtonElement;

it('sends your move, then drops the seeds before letting the other player answer', () => {
  vi.useFakeTimers();
  const onMove = vi.fn();
  const start = ayo.newGame();
  const view = render(<AyoOnline {...props} room={room(start)} me={1} onMove={onMove} />);
  fireEvent.click(house('Tunde', 3));
  expect(onMove).toHaveBeenCalledWith(2);

  const after = ayo.play(start, 2);
  const guest = <AyoOnline {...props} room={room(start)} me={2} onMove={onMove} />;
  view.rerender(<AyoOnline {...props} room={room(after)} me={1} onMove={onMove} />);
  expect(house('Tunde', 3).textContent).toBe('0');
  expect(house('Tunde', 4).textContent).toBe('4'); // not dropped yet
  for (let i = 0; i < 10; i++) act(() => { vi.advanceTimersByTime(300); });
  expect(house('Tunde', 4).textContent).toBe('5');

  cleanup();
  const theirs = render(guest);
  expect(house('Amaka', 1).disabled).toBe(true);
  theirs.rerender(<AyoOnline {...props} room={room(after)} me={2} onMove={onMove} />);
  expect(house('Amaka', 1).disabled).toBe(true); // still dropping
  for (let i = 0; i < 10; i++) act(() => { vi.advanceTimersByTime(300); });
  expect(house('Amaka', 1).disabled).toBe(false);
});
