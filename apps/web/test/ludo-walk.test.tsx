// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import LudoGame from '@/components/LudoGame';
import { plan } from '@/lib/ludo-walk';

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); vi.unstubAllGlobals(); window.localStorage.clear(); });

const board = (a: number[], b = [-1, -1, -1, -1]) => [a, b];

describe('ludo walk', () => {
  it('hops a square at a time, then sends the captured piece home', () => {
    const frames = plan(board([3, -1, -1, -1], [45, -1, -1, -1]), board([6, -1, -1, -1]))!;
    expect(frames.map((f) => f.pieces[0]![0])).toEqual([4, 5, 6, 6]);
    expect(frames.map((f) => f.cue)).toEqual(['hop', 'hop', 'hop', 'jail']);
    expect(frames[2]!.pieces[1]![0]).toBe(45); // still there until the mover arrives
  });
  it('ends with the right sound for reaching home and winning', () => {
    expect(plan(board([54, -1, -1, -1]), board([56, -1, -1, -1]))!.at(-1)!.cue).toBe('cash');
    expect(plan(board([54, 56, 56, 56]), board([56, 56, 56, 56]))!.at(-1)!.cue).toBe('win');
  });
  it('jumps straight there for a new or resumed game', () => {
    expect(plan(board([10, 12, -1, -1]), board([-1, -1, -1, -1]))).toBeNull();
    expect(plan(board([-1, -1, -1, -1]), board([30, -1, -1, -1]))).toBeNull();
    expect(plan(board([-1, -1, -1, -1]), board([0, -1, -1, -1]))).toHaveLength(1);
    expect(plan(board([2, -1, -1, -1]), board([20, -1, -1, -1]))).toBeNull();
  });
  it('holds Roll until the piece has finished walking', () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    vi.spyOn(Math, 'random').mockReturnValue(0.99); // double six
    render(<LudoGame />);
    fireEvent.click(screen.getByRole('button', { name: 'Start game' }));
    const roll = () => screen.getByRole('button', { name: 'Roll' }) as HTMLButtonElement;
    const tap = () => fireEvent.click(screen.getAllByRole('button', { name: /piece/ })[0]!);
    fireEvent.click(roll());
    tap(); act(() => { vi.advanceTimersByTime(200); });
    tap(); // six squares
    expect(roll().disabled).toBe(true);
    for (let i = 0; i < 6; i++) act(() => { vi.advanceTimersByTime(150); });
    expect(roll().disabled).toBe(false);
  });
});
