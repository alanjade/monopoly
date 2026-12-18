// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import LudoGame from '@/components/LudoGame';
import { defaultConfig, loadLudo, saveLudo } from '@/lib/ludo-session';
import { LAST_TRACK, HOME, YARD, newGame } from '@/lib/ludo';
import type { Mode } from '@/lib/ludo';
import { makeT } from '@/lib/i18n';
import { DEFAULT_SETTINGS, saveSettings } from '@/lib/settings';
import type { Lang } from '@/lib/settings';

beforeEach(() => { vi.stubGlobal('matchMedia', () => ({ matches: true })); });
afterEach(() => { vi.unstubAllGlobals(); cleanup(); vi.restoreAllMocks(); window.localStorage.clear(); });

const status = () => document.querySelector('.lg-status')!.textContent;
const rollBtn = () => screen.getByRole('button', { name: 'Roll' }) as HTMLButtonElement;
const dice = () => screen.queryAllByRole('button', { name: /^Die showing/ });
const chip = (name: string) => screen.getByRole('button', { name });
const startMode = (mode: string, players?: string) => {
  render(<LudoGame />);
  fireEvent.click(chip(mode));
  if (players) fireEvent.click(chip(players));
  fireEvent.click(chip('Start game'));
};
const saveGame = (mode: Mode, players: number, edit: (g: ReturnType<typeof newGame>) => void) => {
  const g = newGame(players, 1, mode);
  edit(g);
  saveLudo({ g, cfg: defaultConfig(), level: 'balanced' });
};

describe('Ludo setup: modes', () => {
  it('offers Naija, Flex and Fasttrack, starts on Naija, and shows the rules of the one chosen', () => {
    render(<LudoGame />);
    const group = screen.getByRole('group', { name: 'Game mode' });
    expect(group.textContent).toBe('NaijaFlexFasttrack');
    expect(chip('Naija').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Two dice are rolled, and each die is one move.')).toBeTruthy();
    expect(screen.getByText('Roll again when both dice show 6.')).toBeTruthy();
    fireEvent.click(chip('Flex'));
    expect(screen.getByText('One die is rolled each turn.')).toBeTruthy();
    expect(screen.getByText('Roll again when you roll a 6, reach home or capture a piece.')).toBeTruthy();
    expect(screen.queryByText(/barrier/)).toBeNull();
    fireEvent.click(chip('Fasttrack'));
    expect(screen.getByText('Win by moving one piece home before your opponents.')).toBeTruthy();
    expect(screen.getByText(/cannot pass the barrier/)).toBeTruthy();
  });

  it('offers two or four players only, so the colours share out evenly, and says "two colours each" only where it is true', () => {
    render(<LudoGame />);
    expect(screen.getAllByRole('textbox')).toHaveLength(4);
    expect(screen.queryByRole('button', { name: '3 players' })).toBeNull();
    expect(screen.getAllByRole('button', { name: /^\d players$/ }).map((b) => b.textContent)).toEqual(['2 players', '4 players']);
    fireEvent.click(chip('2 players'));
    expect(screen.getAllByRole('textbox')).toHaveLength(2);
    expect(screen.getByText('Each player gets two colours')).toBeTruthy();
    fireEvent.click(chip('Flex'));
    expect(screen.queryByText('Each player gets two colours')).toBeNull();
    expect(screen.getAllByRole('textbox')).toHaveLength(2);
  });
});

describe('Ludo modes in play', () => {
  it('Naija rolls two dice; Flex and Fasttrack roll one', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    startMode('Naija');
    fireEvent.click(rollBtn());
    expect(dice()).toHaveLength(2);
    cleanup(); window.localStorage.clear();
    startMode('Flex');
    expect(dice()).toHaveLength(1);
    fireEvent.click(rollBtn());
    expect(dice()).toHaveLength(1);
    cleanup(); window.localStorage.clear();
    startMode('Fasttrack', '2 players');
    fireEvent.click(rollBtn());
    expect(dice()).toHaveLength(1);
  });

  it('Flex: a six brings a piece out and says "Six! Roll again."', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    startMode('Flex');
    fireEvent.click(rollBtn());
    expect(status()).toBe('Tap a die, then a glowing piece');
    fireEvent.click(screen.getAllByRole('button', { name: /piece/ })[0]!);
    expect(status()).toBe('Six! Roll again.');
    expect(rollBtn().disabled).toBe(false);
  });

  it('shows the mode name, and Fasttrack counts the one piece that wins', () => {
    startMode('Fasttrack');
    expect(screen.getByLabelText('Game mode').textContent).toBe('Fasttrack');
    expect(screen.getAllByText(/0 of 1 home/).length).toBeGreaterThan(0);
  });

  it('Fasttrack draws the barrier on each home column until that player captures', () => {
    startMode('Fasttrack', '2 players');
    expect(document.querySelectorAll('.lg-lock')).toHaveLength(2);
    cleanup();
    saveGame('fasttrack', 4, (g) => { g.caps = [1, 0, 0, 0]; });
    render(<LudoGame />);
    fireEvent.click(screen.getByRole('button', { name: 'Continue game' }));
    expect(document.querySelectorAll('.lg-lock')).toHaveLength(3);
  });

  it('Fasttrack: a piece at the barrier with no capture yet is told to capture first', () => {
    saveGame('fasttrack', 4, (g) => { g.pieces[0] = [LAST_TRACK, YARD, YARD, YARD]; });
    vi.spyOn(Math, 'random').mockReturnValue(0); // a 1
    render(<LudoGame />);
    fireEvent.click(chip('Continue game'));
    fireEvent.click(rollBtn());
    expect(status()).toBe('Your piece is waiting at the barrier. Capture an opponent’s piece to go through.');
  });

  it('keeps the mode in a saved game, and reads an old save without one as Naija', () => {
    startMode('Flex', '2 players');
    expect(loadLudo()!.g.mode).toBe('flex');
    cleanup();
    render(<LudoGame />);
    fireEvent.click(chip('Continue game'));
    expect(screen.getByLabelText('Game mode').textContent).toBe('Flex');
    expect(dice()).toHaveLength(1);
    cleanup(); window.localStorage.clear();

    const old = newGame(4) as unknown as Record<string, unknown>;
    delete old.mode; delete old.caps; delete old.stall; delete old.lifted;
    window.localStorage.setItem('lagos-tycoon:ludo', JSON.stringify({ g: old, cfg: defaultConfig(), level: 'balanced', savedAt: 1 }));
    expect(loadLudo()!.g).toMatchObject({ mode: 'naija', caps: [0, 0, 0, 0], stall: 0, lifted: false });
  });

  it('ignores a save whose dice do not fit its mode', () => {
    const g = newGame(4, 1, 'flex');
    window.localStorage.setItem('lagos-tycoon:ludo', JSON.stringify({ g: { ...g, dice: [3, 4], left: [3, 4] }, cfg: defaultConfig(), level: 'balanced', savedAt: 1 }));
    expect(loadLudo()).toBeNull();
  });
});

describe('after a game ends', () => {
  it('Back goes to Ludo’s own start screen, not to the list of games', async () => {
    saveGame('naija', 4, (g) => { g.pieces[0] = [HOME, HOME, HOME, 55]; });
    vi.spyOn(Math, 'random').mockReturnValue(0); // a 1 and a 1
    render(<LudoGame />);
    fireEvent.click(chip('Continue game'));
    fireEvent.click(rollBtn());
    await act(async () => { fireEvent.click(screen.getAllByRole('button', { name: /piece/ })[0]!); });
    const over = screen.getByRole('dialog');
    expect(over.textContent).toContain('You wins!');
    expect(over.querySelector('a')).toBeNull();          // no link out to the games list
    expect(Array.from(over.querySelectorAll('button')).map((b) => b.textContent)).toEqual(['Play again', 'Back']);
    fireEvent.click(within(over).getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('heading', { name: 'Set up Ludo' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back' }).getAttribute('href')).toBe('/'); // the games list is one more Back from here
  });

  it('Play again keeps the same mode', async () => {
    saveGame('flex', 4, (g) => { g.pieces[0] = [HOME, HOME, HOME, 55]; });
    vi.spyOn(Math, 'random').mockReturnValue(0);
    render(<LudoGame />);
    fireEvent.click(chip('Continue game'));
    fireEvent.click(rollBtn());
    await act(async () => { fireEvent.click(screen.getAllByRole('button', { name: /piece/ })[0]!); });
    fireEvent.click(screen.getByRole('button', { name: 'Play again' }));
    expect(screen.getByLabelText('Game mode').textContent).toBe('Flex');
    expect(dice()).toHaveLength(1);
  });
});

describe.each(['pcm', 'yo', 'ig', 'ha'] as Lang[])('Ludo modes in %s', (lang) => {
  it('the setup screen shows the rules of every mode in the player’s language', () => {
    saveSettings({ ...DEFAULT_SETTINGS, language: lang });
    const t = makeT(lang);
    render(<LudoGame />);
    for (const k of ['ludo.r.dice2', 'ludo.r.winAll', 'ludo.r.pieces8', 'ludo.r.exit', 'ludo.r.captureHome', 'ludo.r.againNaija'] as const) expect(screen.getByText(t(k))).toBeTruthy();
    fireEvent.click(chip('Fasttrack'));
    for (const k of ['ludo.r.dice1', 'ludo.r.winOne', 'ludo.r.pieces4', 'ludo.r.againFast', 'ludo.r.barrier'] as const) expect(screen.getByText(t(k))).toBeTruthy();
    expect(screen.getByRole('group', { name: t('ludo.mode') })).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/\bludo\.(r|mode)\./);
  });
});
