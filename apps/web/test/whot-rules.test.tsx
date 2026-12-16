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
  expect(loadWhot()!.g.rules).toEqual({ passOn: false, defend3: true, noSpecialOut: true, replenish: false });
});

const lobby = (whot?: { passOn: boolean; defend3: boolean; noSpecialOut: boolean; replenish: boolean }): PublicLobby => ({ code: 'KQ7M2X', game: 'whot', max: 4, started: false, ...(whot ? { whot } : {}), members: [
  { id: 1, name: 'Tunde', color: '#0B6B3A', ready: true, connected: true, host: true },
  { id: 2, name: 'Amaka', color: '#D4468B', ready: true, connected: true, host: false },
] });

it('the host switches the rules in the lobby and the room is told (Start itself sends nothing extra)', () => {
  const onStart = vi.fn(); const onWhotRules = vi.fn();
  render(<LobbyScreen lobby={lobby()} me={1} reconnecting={false} problem={null} onReady={() => {}} onStart={onStart} onWhotRules={onWhotRules} onLeave={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: 'Defend Pick three with a 5' }));
  expect(onWhotRules).toHaveBeenCalledWith({ passOn: true, defend3: true, noSpecialOut: true, replenish: false });
  fireEvent.click(screen.getByRole('button', { name: 'Start game' }));
  expect(onStart).toHaveBeenCalledWith();
});

it('the switches show what the room has: the host’s choice comes back from the server', () => {
  render(<LobbyScreen lobby={lobby({ passOn: false, defend3: true, noSpecialOut: true, replenish: false })} me={1} reconnecting={false} problem={null} onReady={() => {}} onStart={() => {}} onWhotRules={() => {}} onLeave={() => {}} />);
  expect(screen.getByRole('button', { name: 'Pass on Pick two and Pick three' }).getAttribute('aria-pressed')).toBe('false');
  expect(screen.getByRole('button', { name: 'Defend Pick three with a 5' }).getAttribute('aria-pressed')).toBe('true');
});

it('a guest sees the rules but gets no switches', () => {
  const guest = (w?: { passOn: boolean; defend3: boolean; noSpecialOut: boolean; replenish: boolean }) => render(<LobbyScreen lobby={lobby(w)} me={2} reconnecting={false} problem={null} onReady={() => {}} onStart={() => {}} onLeave={() => {}} />);
  guest({ passOn: false, defend3: true, noSpecialOut: true, replenish: false });
  expect(screen.queryByRole('button', { name: 'Defend Pick three with a 5' })).toBeNull();
  expect(screen.getByText(/cannot be passed on/)).toBeTruthy();
  expect(screen.getByText(/defends it/)).toBeTruthy();
  cleanup();
  guest();
  expect(screen.getByText(/cannot play your last card/)).toBeTruthy();
  expect(screen.queryByText(/shuffled back in/)).toBeNull();
});

it('the setup screen has a Play online button that opens the Whot! rooms', () => {
  render(<WhotGame />);
  expect(screen.getByRole('link', { name: 'Play online' }).getAttribute('href')).toBe('/online#whot');
});
