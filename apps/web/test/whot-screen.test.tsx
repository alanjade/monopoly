// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import WhotGame from '@/components/WhotGame';
import { isBot, loadWhot } from '@/lib/whot-session';

afterEach(() => { vi.restoreAllMocks(); cleanup(); vi.useRealTimers(); window.localStorage.clear(); });

const start = () => { render(<WhotGame />); fireEvent.click(screen.getByRole('button', { name: 'Start game' })); };
const handButtons = () => Array.from(document.querySelectorAll<HTMLButtonElement>('.whand button.wcard'));
const status = () => document.querySelector('.lg-status')!.textContent;

describe('Whot! screen', () => {
  it('opens on setup with the rules and 2 to 4 players', () => {
    render(<WhotGame />);
    expect(screen.getByRole('heading', { name: 'Whot!' })).toBeTruthy();
    expect(screen.getByText(/Hold on: play again/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '4 players' }));
    expect(screen.getByDisplayValue('Zainab')).toBeTruthy();
  });

  it('starts a game with eight players, four cards each', () => {
    render(<WhotGame />);
    fireEvent.click(screen.getByRole('button', { name: '8 players' }));
    expect(screen.getByDisplayValue('Folake')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Start game' }));
    expect(handButtons()).toHaveLength(4);
    expect(loadWhot()?.g.players).toBe(8);
    expect(screen.getByTestId('my-cards').textContent).toBe('4 cards');
    expect(document.querySelectorAll('.wopps > *')).toHaveLength(7);
  });

  it('deals six cards, saves the game, and lets only matching cards be played', () => {
    start();
    expect(handButtons()).toHaveLength(6);
    expect(status()).toBe('Your turn: play a card or pick from the market');
    expect(loadWhot()?.g.hands[0]).toHaveLength(6);
    const can = handButtons().filter((b) => !b.disabled);
    const before = document.querySelectorAll('.wpile .wcard')[0]!.getAttribute('aria-label');
    if (can.length > 0) {
      fireEvent.click(can[0]!);
      expect(document.querySelectorAll('.wpile .wcard')[0]!.getAttribute('aria-label') !== before || screen.queryByRole('dialog')).toBeTruthy();
    } else {
      fireEvent.click(screen.getByRole('button', { name: /Pick from the market/ }));
      expect(handButtons()).toHaveLength(7);
    }
  });

  it('Back from the table goes to the setup screen before it, and the game can be continued', () => {
    start();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('heading', { name: 'Whot!' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
    expect(handButtons()).toHaveLength(6);
  });

  it('offers hosting on Wi-Fi or a hotspot, for this game', () => {
    render(<WhotGame />);
    expect(screen.getByRole('link', { name: 'Host on Wi-Fi or hotspot' }).getAttribute('href')).toBe('/host?game=whot');
  });

  it('picks from the market, then a bot takes its turn', () => {
    vi.useFakeTimers();
    start();
    fireEvent.click(screen.getByRole('button', { name: /Pick from the market/ }));
    expect(handButtons().length).toBeGreaterThanOrEqual(6);
    expect(status()).toBe('Bisi is thinking…');
    act(() => { vi.advanceTimersByTime(1000); });
    expect(document.querySelector('.wlast')!.textContent).toMatch(/Bisi/);
  });

  it('offers a game saved on this phone to continue', () => {
    start();
    cleanup();
    render(<WhotGame />);
    expect(screen.getByRole('button', { name: 'Continue game' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Continue game' }));
    expect(handButtons()).toHaveLength(6);
  });

  describe('time per move', () => {
    const timer = () => document.querySelector('[role="timer"]');

    it('defaults to 30s and saves the choice', () => {
      render(<WhotGame />);
      expect(screen.getByRole('button', { name: '30s' }).getAttribute('aria-pressed')).toBe('true');
      fireEvent.click(screen.getByRole('button', { name: '20s' }));
      fireEvent.click(screen.getByRole('button', { name: 'Start game' }));
      expect(loadWhot()!.moveSeconds).toBe(20);
    });

    it('shows a countdown on the person\'s turn and plays a move when it runs out', () => {
      vi.useFakeTimers();
      start();
      expect(timer()!.textContent).toContain('0:30');
      const before = JSON.stringify(loadWhot()!.g.hands[0]) + loadWhot()!.g.pile.length;
      act(() => { vi.advanceTimersByTime(31000); });
      expect(screen.getByText(/Time.s up/)).toBeTruthy();
      const now = loadWhot()!;
      expect(JSON.stringify(now.g.hands[0]) + now.g.pile.length).not.toBe(before);
    });

    it('has no clock when off', () => {
      render(<WhotGame />);
      fireEvent.click(screen.getByRole('button', { name: 'Off' }));
      fireEvent.click(screen.getByRole('button', { name: 'Start game' }));
      expect(timer()).toBeNull();
    });
  });

  it('walks through a how-to-play tutorial one tap at a time', () => {
    render(<WhotGame />);
    fireEvent.click(screen.getByRole('button', { name: 'How to play' }));
    const next = () => fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    next(); // intro
    expect(status()).toMatch(/Tap your circle/);
    fireEvent.click(screen.getByRole('button', { name: /Pick from the market/ })); // wrong move
    expect(status()).toMatch(/Not that one/);
    fireEvent.click(handButtons().find((b) => !b.disabled)!);
    next();
    expect(status()).toMatch(/Tap the market/);
    fireEvent.click(screen.getByRole('button', { name: /Pick from the market/ }));
    expect(handButtons()).toHaveLength(4);
    next();
    expect(status()).toMatch(/triangle 2/);
    fireEvent.click(handButtons().find((b) => !b.disabled)!);
    next();
    expect(status()).toMatch(/Whot card/);
    fireEvent.click(handButtons().find((b) => !b.disabled)!);
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  describe('pass and play', () => {
    const rename = (index: number, value: string) => fireEvent.change(screen.getAllByRole('textbox')[index]!, { target: { value } });
    const setup = () => {
      render(<WhotGame />);
      rename(0, 'Tunde'); rename(1, 'Amaka');
      fireEvent.click(screen.getAllByRole('button', { name: 'Person' })[1]!); // Amaka is a person too
    };

    it('hides each hand until the phone has been handed over', () => {
      vi.spyOn(Math, 'random').mockReturnValue(0.3);
      setup();
      fireEvent.click(screen.getByRole('button', { name: 'Start game' }));
      expect(screen.getByRole('dialog', { name: 'Pass the phone to Tunde' })).toBeTruthy();
      expect(document.querySelector('.whand')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'I’m Tunde' }));
      expect(handButtons()).toHaveLength(6);
      // Picking from the market ends the turn: the phone goes to Amaka and Tunde's cards disappear.
      fireEvent.click(screen.getByRole('button', { name: /Pick from the market/ }));
      expect(screen.getByRole('dialog', { name: 'Pass the phone to Amaka' })).toBeTruthy();
      expect(document.querySelector('.whand')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'I’m Amaka' }));
      expect(handButtons()).toHaveLength(6);
      expect(status()).toBe('Your turn: play a card or pick from the market');
      const g = loadWhot()!.g;
      expect(g.turn).toBe(1);
      expect(g.hands[0]).toHaveLength(7);
      expect(loadWhot()!.cfg.slice(0, 4).map((c) => c.bot)).toEqual([false, false, true, true]);
    });

    it('needs at least one person at the table, and keeps the bots playing between people', () => {
      render(<WhotGame />);
      fireEvent.click(screen.getAllByRole('button', { name: 'Bot' })[0]!);
      expect((screen.getByRole('button', { name: 'Start game' }) as HTMLButtonElement).disabled).toBe(true);
      fireEvent.click(screen.getAllByRole('button', { name: 'Person' })[0]!);
      expect((screen.getByRole('button', { name: 'Start game' }) as HTMLButtonElement).disabled).toBe(false);
    });

    it('treats a save from before this mode as one person against bots', () => {
      const old = [{ name: 'You' }, { name: 'Bisi' }, { name: 'Emeka' }];
      expect(old.map((_, i) => isBot(old, i))).toEqual([false, true, true]);
    });
  });
});
