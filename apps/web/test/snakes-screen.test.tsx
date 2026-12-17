// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import SnakesGame from '@/components/SnakesGame';
import { loadSnakes } from '@/lib/snakes-session';

afterEach(() => { vi.useRealTimers(); cleanup(); window.localStorage.clear(); });

describe('Snakes and Ladders screen', () => {
  it('starts a game, rolls, and saves it', () => {
    render(<SnakesGame />);
    fireEvent.click(screen.getByRole('button', { name: 'Start game' }));
    fireEvent.click(screen.getByRole('button', { name: 'Roll the die' }));
    expect(loadSnakes()!.g.last).toMatchObject({ seat: 0, from: 0 });
  });

  it('shows the die: blank before the first roll, tumbling, then the number rolled', () => {
    vi.useFakeTimers();
    render(<SnakesGame />);
    fireEvent.click(screen.getByRole('button', { name: 'Start game' }));
    expect(screen.getByRole('img', { name: 'Roll the die' }).querySelectorAll('i.on')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Roll the die' }));
    const die = loadSnakes()!.g.last!.die;
    act(() => { vi.advanceTimersByTime(100); });
    expect(document.querySelector('.snakes-die')!.className).toContain('rolling');
    act(() => { vi.advanceTimersByTime(600); });
    const settled = screen.getByRole('img', { name: `Die showing ${die}` });
    expect(document.querySelector('.snakes-die')!.className).not.toContain('rolling');
    expect(settled.querySelectorAll('i.on')).toHaveLength(die);
  });
});
