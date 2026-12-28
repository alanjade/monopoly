// @vitest-environment jsdom
import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { useMatchScore } from '@/components/MatchScore';

afterEach(cleanup);

it('counts each finished game once and clears on the setup screen', () => {
  const { result, rerender } = renderHook(({ active, over, winner }) => useMatchScore(active, over, winner), {
    initialProps: { active: true, over: false, winner: null as number | null },
  });
  rerender({ active: true, over: true, winner: 1 });
  rerender({ active: true, over: true, winner: 1 });
  rerender({ active: true, over: false, winner: null });
  rerender({ active: true, over: true, winner: null });
  expect(result.current).toEqual({ wins: { 1: 1 }, draws: 1 });
  rerender({ active: false, over: true, winner: null });
  expect(result.current).toEqual({ wins: {}, draws: 0 });
});
