// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { PublicLobby } from '@lagos/engine';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import WhotGame from '@/components/WhotGame';
import { LobbyScreen } from '@/components/screens/Online';
import { loadWhot } from '@/lib/whot-session';

beforeEach(() => { vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} })); vi.useFakeTimers(); });
afterEach(() => { vi.unstubAllGlobals(); cleanup(); vi.useRealTimers(); window.localStorage.clear(); });

it('the setup screen starts the classic game, and the two house rules can be switched', () => {
  render(<WhotGame />);
  const pass = screen.getByRole('button', { name: 'Pass on Pick two and Pick three' });
  const defend = screen.getByRole('button', { name: 'Defend Pick three with a 5' });
  expect(pass.getAttribute('aria-pressed')).toBe('true');
  expect(defend.getAttribute('aria-pressed')).toBe('false');
  fireEvent.click(pass); fireEvent.click(defend);
  expect(screen.queryByText(/cannot be passed on/)).toBeTruthy();
  expect(screen.queryByText(/defends it/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /Start game/ }));
  expect(loadWhot()!.g.rules).toEqual({ passOn: false, defend3: true });
});

it('the host picks the rules in the lobby and they go to the room with Start', () => {
  const lobby: PublicLobby = { code: 'KQ7M2X', game: 'whot', max: 4, started: false, members: [
    { id: 1, name: 'Tunde', color: '#0B6B3A', ready: true, connected: true, host: true },
    { id: 2, name: 'Amaka', color: '#D4468B', ready: true, connected: true, host: false },
  ] };
  const onStart = vi.fn();
  render(<LobbyScreen lobby={lobby} me={1} reconnecting={false} problem={null} onReady={() => {}} onStart={onStart} onLeave={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: 'Defend Pick three with a 5' }));
  fireEvent.click(screen.getByRole('button', { name: 'Start game' }));
  expect(onStart).toHaveBeenCalledWith(undefined, undefined, { passOn: true, defend3: true });
});

it('a guest does not get the switches', () => {
  const lobby: PublicLobby = { code: 'KQ7M2X', game: 'whot', max: 4, started: false, members: [
    { id: 1, name: 'Tunde', color: '#0B6B3A', ready: true, connected: true, host: true },
    { id: 2, name: 'Amaka', color: '#D4468B', ready: true, connected: true, host: false },
  ] };
  render(<LobbyScreen lobby={lobby} me={2} reconnecting={false} problem={null} onReady={() => {}} onStart={() => {}} onLeave={() => {}} />);
  expect(screen.queryByRole('button', { name: 'Defend Pick three with a 5' })).toBeNull();
});
