// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import LudoGame from '@/components/LudoGame';

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });

describe('Ludo screen', () => {
  it('shows the board, four players, and a Roll button for you', () => {
    render(<LudoGame />);
    expect(screen.getByRole('group', { name: 'Ludo board' })).toBeTruthy();
    expect(screen.getByText('Bisi')).toBeTruthy();
    expect(screen.getByText('Emeka')).toBeTruthy();
    expect(screen.getByText('Zainab')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Roll' }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByRole('status').textContent).toBe('Your turn: roll the die');
  });

  it('a six lets you tap a piece to leave the yard', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99); // always a 6
    render(<LudoGame />);
    fireEvent.click(screen.getByRole('button', { name: 'Roll' }));
    expect(screen.getByRole('status').textContent).toBe('Tap a glowing piece to move it');
    const pieces = screen.getAllByRole('button', { name: /piece/ });
    expect(pieces).toHaveLength(4);
    fireEvent.click(pieces[0]!);
    expect(screen.getByRole('status').textContent).toBe('A six! Roll again.');
    expect((screen.getByRole('button', { name: 'Roll' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('a roll with no move is shown, then the turn passes to a bot', () => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0); // always a 1: nothing can leave the yard
    render(<LudoGame />);
    fireEvent.click(screen.getByRole('button', { name: 'Roll' }));
    expect(screen.getByRole('status').textContent).toBe('No move possible. The turn passes.');
    act(() => { vi.advanceTimersByTime(1200); });
    expect(screen.getByRole('status').textContent).toContain('Bisi');
    expect((screen.getByRole('button', { name: 'Roll' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('lets you pick the bot level', () => {
    render(<LudoGame />);
    const balanced = screen.getByRole('button', { name: 'Balanced' });
    expect(balanced.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Aggressive' }));
    expect(screen.getByRole('button', { name: 'Aggressive' }).getAttribute('aria-pressed')).toBe('true');
    expect(balanced.getAttribute('aria-pressed')).toBe('false');
  });
});
