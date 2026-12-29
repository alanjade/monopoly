// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { StatsCard } from '@/components/screens/Profile';
import type { Stats } from '@/lib/history';

it('names Tic-tac-toe under Most played', () => {
  const stats: Stats = { form: [true], total: 1, streak: null, bestWins: 0, week: 1, seconds: 0, favourite: 'tictactoe', online: 0 };
  render(<StatsCard stats={stats} />);
  expect(screen.getByText('Tic-tac-toe')).toBeTruthy();
});
