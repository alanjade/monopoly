// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AyoTutorial, AYO_STEPS } from '@/components/AyoTutorial';
import { ayo } from '@lagos/engine';

afterEach(() => { cleanup(); vi.useRealTimers(); window.localStorage.clear(); });

it('every step that asks for a move allows it, and the captures teach what they say', () => {
  for (const s of AYO_STEPS) if (s.house !== undefined) expect(ayo.legalMoves(s.start())).toContain(s.house);
  expect(ayo.play(AYO_STEPS[2]!.start(), 5).store[0]).toBe(2);
  expect(ayo.play(AYO_STEPS[3]!.start(), 5).store[0]).toBe(7);
  expect(ayo.legalMoves(AYO_STEPS[4]!.start())).toEqual([5]);
});

it('walks through every step to the end', () => {
  vi.useFakeTimers();
  const done = vi.fn();
  render(<AyoTutorial onDone={done} />);
  for (const s of AYO_STEPS) {
    if (s.house !== undefined) {
      expect(screen.queryByRole('button', { name: /^(Next|Close)$/ })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: new RegExp(`^House ${s.house + 1} of You`) }));
      for (let i = 0; i < 20; i++) act(() => { vi.advanceTimersByTime(300); });
    }
    fireEvent.click(screen.getByRole('button', { name: /^(Next|Close)$/ }));
  }
  expect(done).toHaveBeenCalledOnce();
});
