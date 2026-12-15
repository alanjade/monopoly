// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGame } from '@lagos/engine';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

import Game from '@/components/Game';
import LudoGame from '@/components/LudoGame';
import { PauseScreen } from '@/components/screens/Menu';
import { newGame } from '@/lib/ludo';
import { loadLudo } from '@/lib/ludo-session';

beforeEach(() => { push.mockClear(); vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} })); vi.useFakeTimers(); });
afterEach(() => { vi.unstubAllGlobals(); cleanup(); vi.useRealTimers(); window.localStorage.clear(); });

describe('the pause menu of a game on one phone', () => {
  const props = { state: createGame(['Tunde', 'Bisi'], 3), seat: 0, canManage: false, onResume: () => {}, onLog: () => {}, onDeck: () => {}, onManage: () => {} };
  it('offers Leave (saved) and Resign, and asks before resigning', () => {
    const onResign = vi.fn(); const onLeave = vi.fn();
    render(<PauseScreen {...props} onLeave={onLeave} onResign={onResign} saved />);
    expect(screen.getByRole('button', { name: 'Leave game' }) ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Resign and leave' }));
    expect(onResign).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Leave game' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, resign' }));
    expect(onResign).toHaveBeenCalledTimes(1);
  });
  it('online games keep only Resign', () => {
    render(<PauseScreen {...props} onLeave={() => {}} onResign={() => {}} />);
    expect(screen.queryByRole('button', { name: 'Leave game' })).toBeNull();
  });
});

const save = (humans: boolean[]) => {
  const g = newGame(4, 1, 'flex');
  window.localStorage.setItem('lagos-tycoon:ludo', JSON.stringify({ g, cfg: ['You', 'Bisi', 'Emeka', 'Zainab'].map((name, i) => ({ name, bot: !humans[i] })), level: 'balanced', savedAt: 1 }));
  render(<LudoGame />);
  fireEvent.click(screen.getByRole('button', { name: 'Continue game' }));
};

describe('resigning from Ludo on one phone', () => {
  it('the player whose turn it is leaves and the others play on', () => {
    save([true, true, false, false]);
    fireEvent.click(screen.getByRole('button', { name: 'Resign' }));
    expect(screen.getByRole('dialog').textContent).toContain('You');
    fireEvent.click(screen.getByRole('button', { name: 'Yes, resign' }));
    act(() => { vi.advanceTimersByTime(100); });
    expect(loadLudo()!.g.hands).toHaveLength(3);
    expect(loadLudo()!.g.winner).toBeNull();
  });
  it('staying keeps the game as it was', () => {
    save([true, false, false, false]);
    fireEvent.click(screen.getByRole('button', { name: 'Resign' }));
    fireEvent.click(screen.getByRole('button', { name: 'Stay in the game' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(loadLudo()!.g.hands).toHaveLength(4);
  });
  it('when nobody is left to play, the game ends and you are back at setup', () => {
    save([true, false, false, false]);
    fireEvent.click(screen.getByRole('button', { name: 'Resign' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, resign' }));
    expect(screen.getByRole('button', { name: /Start game/ })).toBeTruthy();
    expect(loadLudo()).toBeNull();
  });
});

describe('resigning from Lagos Tycoon on one phone', () => {
  const KEY = 'lagos-tycoon:session:v1';
  const seats = (bots: (string | null)[]) => ['Tunde', 'Amaka', 'Chidi'].slice(0, bots.length).map((name, i) => ({ name, color: ['#0B6B3A', '#D4468B', '#F28C28'][i]!, bot: bots[i] }));
  const open = (bots: (string | null)[]) => {
    window.localStorage.setItem(KEY, JSON.stringify({ seats: seats(bots), state: createGame(seats(bots).map((s) => s.name), 4) }));
    render(<Game />);
    if (bots[0] === null && bots.filter((b) => b === null).length > 1) fireEvent.click(screen.getByText('I’m Tunde'));
    fireEvent.click(screen.getByText('Menu'));
    fireEvent.click(screen.getByRole('button', { name: 'Resign and leave' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, resign' }));
  };
  it('two people: one resigns and the other wins', () => {
    open([null, null]);
    const s = JSON.parse(window.localStorage.getItem(KEY)!);
    expect(s.state.phase).toBe('over');
    expect(s.state.winner).toBe(1);
  });
  it('the only person resigns among bots: the game ends and you go home', () => {
    open([null, 'balanced', 'cautious']);
    expect(window.localStorage.getItem(KEY)).toBeNull();
    expect(push).toHaveBeenCalledWith('/tycoon');
  });
});
