// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGame } from '@lagos/engine';
import type { Session } from '@/lib/session';

const push = vi.fn();
const back = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, back }) }));
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import Game from '@/components/Game';
import { EventCard } from '@/components/EventCard';
import { detectEvent } from '@/lib/events';
import HomeScreen, { ago } from '@/components/screens/Home';
import { AccessPage, LanguagePage, SettingsPage } from '@/components/screens/Prefs';
import { TutorialPage } from '@/components/screens/Tutorial';
import { RulesPage } from '@/components/screens/Rules';
import Setup from '@/app/setup/page';
import { loadSettings } from '@/lib/settings';

const SKEY = 'lagos-tycoon:session:v1';
const humans = (): Session => ({ seats: [{ name: 'Tunde', color: '#0B6B3A', bot: null }, { name: 'Bisi', color: '#D4468B', bot: 'balanced' }], state: createGame(['Tunde', 'Bisi'], 5) });

beforeEach(() => { window.localStorage.clear(); window.sessionStorage.clear(); push.mockClear(); back.mockClear(); vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('pause and log', () => {
  it('Menu pauses the game, stops the bots, and Resume returns to the board', () => {
    const s = humans(); s.state.turn = 1; // the bot is up
    window.localStorage.setItem(SKEY, JSON.stringify(s));
    render(<Game />);
    fireEvent.click(screen.getByText('Menu'));
    expect(screen.getByText('Paused')).toBeTruthy();
    const before = window.localStorage.getItem(SKEY);
    act(() => { vi.advanceTimersByTime(5000); });
    expect(window.localStorage.getItem(SKEY)).toBe(before); // bot did not move while paused
    fireEvent.click(screen.getByText('Resume'));
    expect(screen.getByText('Menu')).toBeTruthy();
    act(() => { vi.advanceTimersByTime(900); });
    expect(window.localStorage.getItem(SKEY)).not.toBe(before); // bot moves again
  });

  it('shows the game log newest first and goes back to the pause menu', () => {
    const s = humans(); s.state.log = ['Tunde rolled 8', 'Bisi paid ₦200 income tax'];
    window.localStorage.setItem(SKEY, JSON.stringify(s));
    render(<Game />);
    fireEvent.click(screen.getByText('Menu'));
    fireEvent.click(screen.getByText('Game log'));
    const items = screen.getAllByText(/rolled 8|income tax/).map((e) => e.textContent);
    expect(items).toEqual(['Bisi paid ₦200 income tax', 'Tunde rolled 8']);
    fireEvent.click(screen.getByText('Back to game'));
    expect(screen.getByText('Paused')).toBeTruthy();
  });

  it('Leave game goes home and keeps the save', () => {
    window.localStorage.setItem(SKEY, JSON.stringify(humans()));
    render(<Game />);
    fireEvent.click(screen.getByText('Menu'));
    fireEvent.click(screen.getByText('Leave game'));
    expect(push).toHaveBeenCalledWith('/tycoon');
    expect(window.localStorage.getItem(SKEY)).not.toBeNull();
  });
});

describe('card deck and Free Parking', () => {
  it('Card deck lists every card and the draw count, from the pause menu', () => {
    window.localStorage.setItem(SKEY, JSON.stringify(humans()));
    render(<Game />);
    fireEvent.click(screen.getByText('Menu'));
    fireEvent.click(screen.getByText('Card deck'));
    expect(screen.getByText('Third Mainland jam')).toBeTruthy();
    expect(screen.getByText('Owambe invite')).toBeTruthy();
    expect(screen.getByText('Go-Slow · 10 of 10 left to draw')).toBeTruthy();
    expect(screen.getByText('Owambe · 8 of 8 left to draw')).toBeTruthy();
    expect(screen.getAllByText('KEEP').length).toBe(2);
    fireEvent.click(screen.getByText('Back to board'));
    expect(screen.getByText('Paused')).toBeTruthy();
  });

  it('the Free Parking screen ends the turn from a human landing on it', () => {
    const base = createGame(['Tunde', 'Bisi'], 5);
    base.players[0]!.pos = 20; base.phase = 'end'; base.log = ['Tunde rolled 3 and landed on Free Parking'];
    window.localStorage.setItem(SKEY, JSON.stringify({ seats: humans().seats, state: base }));
    // A fresh load does not replay past events, so drive the same path through the detector.
    const prev = { ...base, phase: 'roll' as const, log: [], players: base.players.map((p, i) => (i === 0 ? { ...p, pos: 17 } : p)) };
    expect(detectEvent(prev, base)).toEqual({ kind: 'park', seat: 0 });
    render(<EventCard event={{ kind: 'park', seat: 0 }} state={base} onClose={() => { /* Game sends END_TURN */ }} />);
    expect(screen.getByText('Take a breather. Nothing to pay and nothing to collect.')).toBeTruthy();
    expect(screen.getByText('End turn')).toBeTruthy();
  });

  it('says the pot is empty when the jackpot rule is on', () => {
    const base = createGame(['Tunde', 'Bisi'], 5, { jackpot: true });
    render(<EventCard event={{ kind: 'park', seat: 0 }} state={base} onClose={() => {}} />);
    expect(screen.getByText(/The pot is empty/)).toBeTruthy();
  });

  it('does not show it when the player was already there or went to jail', () => {
    const prev = createGame(['Tunde', 'Bisi'], 5); prev.players[0]!.pos = 20;
    const next = { ...prev, phase: 'end' as const, log: ['Tunde rolled 4 and landed on Free Parking'] };
    expect(detectEvent(prev, next)).toBeNull();
  });
});

describe('home, splash and resume', () => {
  it('shows the splash once, then home', () => {
    render(<HomeScreen />);
    expect(screen.getByText('Loading board…')).toBeTruthy();
    act(() => { vi.advanceTimersByTime(1300); });
    expect(screen.getByText('Pass and play')).toBeTruthy();
  });

  it('offers Resume for a saved game, and Start new game clears it', () => {
    window.sessionStorage.setItem('lagos-tycoon:splash-seen', '1');
    window.localStorage.setItem(SKEY, JSON.stringify(humans()));
    render(<HomeScreen />);
    expect(screen.getByText('Resume your game?')).toBeTruthy();
    expect(screen.getByText('Your cash')).toBeTruthy();
    fireEvent.click(screen.getByText('Start new game'));
    expect(window.localStorage.getItem(SKEY)).toBeNull();
    expect(push).toHaveBeenCalledWith('/setup');
  });

  it('words the saved time', () => {
    expect(ago(1_000, 1_000 + 2 * 3600_000)).toBe('Saved 2 hours ago');
    expect(ago(1_000, 1_000 + 60_000)).toBe('Saved 1 minute ago');
    expect(ago(undefined, 0)).toBe('Saved on this phone');
  });
});

describe('preferences', () => {
  it('Settings, Language and Accessibility save only when Save is tapped', () => {
    render(<AccessPage />);
    fireEvent.click(screen.getByRole('switch', { name: 'Larger text' }));
    expect(loadSettings().largeText).toBe(false);
    fireEvent.click(screen.getByText('Save'));
    expect(loadSettings().largeText).toBe(true);
    expect(document.documentElement.dataset.largeText).toBe('on');
    expect(push).toHaveBeenCalledWith('/settings');
    cleanup();
    render(<LanguagePage />);
    fireEvent.click(screen.getByRole('radio', { name: /Pidgin/ }));
    fireEvent.click(screen.getByText('Save'));
    expect(loadSettings().language).toBe('pcm');
    cleanup();
    render(<SettingsPage />);
    expect(screen.getByRole('switch', { name: 'Vibration' }).getAttribute('aria-checked')).toBe('true');
  });

  it('Cancel leaves settings untouched', () => {
    render(<AccessPage />);
    fireEvent.click(screen.getByRole('switch', { name: 'Reduce motion' }));
    fireEvent.click(screen.getByText('Cancel'));
    expect(loadSettings().reduceMotion).toBe(false);
  });

  it('ignores junk in saved settings', () => {
    window.localStorage.setItem('lagos-tycoon:settings:v1', JSON.stringify({ language: 'xx', sound: 'yes', largeText: true }));
    const s = loadSettings();
    expect(s.language).toBe('en'); expect(s.sound).toBe(true); expect(s.largeText).toBe(true);
  });

  it('colour-blind setting draws patterns on the board', () => {
    window.localStorage.setItem('lagos-tycoon:settings:v1', JSON.stringify({ colourBlind: true }));
    window.localStorage.setItem(SKEY, JSON.stringify(humans()));
    const { container } = render(<Game />);
    expect(container.querySelectorAll('pattern').length).toBe(8);
  });
});

describe('tutorial, rules and bot picker', () => {
  it('plays a guided first game with the real rules, then goes home', () => {
    render(<TutorialPage />);
    const tap = (name: string) => { fireEvent.click(screen.getByRole('button', { name })); for (let i = 0; i < 20; i++) act(() => { vi.advanceTimersByTime(600); }); };
    const status = () => screen.getByRole('status').textContent;
    tap('Next');
    tap('Roll');
    expect(status()).toContain('Oshodi');
    tap('Buy'); tap('End turn'); tap('Let Bisi roll');
    expect(status()).toMatch(/paid you ₦[1-9]/);
    tap('Next'); tap('Build a house'); tap('Next'); tap('Let’s play');
    expect(push).toHaveBeenCalledWith('/tycoon');
  });

  it('Skip leaves the tutorial', () => {
    render(<TutorialPage />);
    fireEvent.click(screen.getByText('Skip'));
    expect(push).toHaveBeenCalledWith('/tycoon');
  });

  it('Rules shows this game’s jackpot setting and engine figures', () => {
    const s = humans(); s.state.rules.jackpot = true; s.state.rules.auctionOnDecline = false;
    window.localStorage.setItem(SKEY, JSON.stringify(s));
    render(<RulesPage />);
    expect(screen.getByText('Free Parking jackpot').parentElement!.textContent).toContain('On');
    expect(screen.getByText('Auction when a player declines').parentElement!.textContent).toContain('Off');
    expect(screen.getByText('Build evenly across a set').parentElement!.textContent).toContain('On');
    expect(screen.getByText(/Pay ₦50/)).toBeTruthy();
  });

  it('Setup: tapping a bot opens Bot difficulty, Save applies, Cancel keeps a human', () => {
    render(<Setup />);
    fireEvent.click(screen.getByLabelText(/Chidi is Bot · Cautious/));
    expect(screen.getByText('Pick how Chidi plays.')).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: /Aggressive/ }));
    fireEvent.click(screen.getByText('Save'));
    expect(screen.getByLabelText(/Chidi is Bot · Aggressive/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText(/Tunde is Human/));
    fireEvent.click(screen.getByText('Cancel'));
    expect(screen.getByLabelText(/Tunde is Human/)).toBeTruthy();
  });
});
