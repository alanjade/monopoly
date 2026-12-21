// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { whot } from '@lagos/engine';
import type { PublicLobby, RoomSeat } from '@lagos/engine';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import WhotGame from '@/components/WhotGame';
import WhotOnline from '@/components/WhotOnline';
import { LobbyScreen } from '@/components/screens/Online';
import { defaultConfig, loadWhot } from '@/lib/whot-session';
import type { RoomWhot } from '@/lib/online';

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); window.localStorage.clear(); });

const KNOCKOUT: whot.WhotRules = { ...whot.CLASSIC, mode: 'knockout' };
const FINISH: whot.WhotRules = { ...whot.CLASSIC, mode: 'finish' };
const mode = (name: string) => screen.getByRole('button', { name });

describe('Whot! game modes: one phone', () => {
  it('has Classic, Knockout rounds and Finish order on the setup screen, and explains the one picked', () => {
    render(<WhotGame />);
    fireEvent.click(screen.getByRole('button', { name: '3 players' }));
    expect(mode('Classic').getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByText(/need 3 or more players/)).toBeNull();
    expect(screen.getByText(/Play your last card to win/)).toBeTruthy();
    fireEvent.click(mode('Knockout rounds'));
    expect(mode('Knockout rounds').getAttribute('aria-pressed')).toBe('true');
    expect(mode('Classic').getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByText(/The player holding the most is knocked out/)).toBeTruthy();
    expect(screen.queryByText(/Play your last card to win/)).toBeNull();
    fireEvent.click(mode('Finish order'));
    expect(screen.getByText(/last player still holding cards comes last/)).toBeTruthy();
    fireEvent.click(mode('Classic'));
    expect(screen.getByText(/Play your last card to win/)).toBeTruthy();
  });

  it('cannot pick Knockout rounds or Finish order below three players, and going down to two puts Classic back', () => {
    render(<WhotGame />);
    expect((mode('Knockout rounds') as HTMLButtonElement).disabled).toBe(true);
    expect((mode('Finish order') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/need 3 or more players/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '4 players' }));
    expect((mode('Knockout rounds') as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByText(/need 3 or more players/)).toBeNull();
    fireEvent.click(mode('Knockout rounds'));
    fireEvent.click(screen.getByRole('button', { name: '2 players' }));
    expect(mode('Classic').getAttribute('aria-pressed')).toBe('true');
    expect((mode('Knockout rounds') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Start game' }));
    expect(loadWhot()!.g.rules).toEqual(whot.CLASSIC);
  });

  it('starts a Knockout game with three players, and a classic one with two', () => {
    render(<WhotGame />);
    fireEvent.click(screen.getByRole('button', { name: '3 players' }));
    fireEvent.click(mode('Knockout rounds'));
    fireEvent.click(screen.getByRole('button', { name: 'Start game' }));
    expect(loadWhot()!.g.rules).toEqual(KNOCKOUT);
    expect(loadWhot()!.g.round).toBe(1);
    expect(document.querySelector('.wround')!.textContent).toBe('Round 1');
    cleanup(); window.localStorage.clear();

    render(<WhotGame />);
    expect((mode('Finish order') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Start game' })); // two players: nobody to place
    expect(loadWhot()!.g.rules).toEqual(whot.CLASSIC);
    expect(document.querySelector('.wround')).toBeNull();
  });

  /** A saved Knockout game whose first round has just ended on a closed market (every card is in a hand or the pile). */
  const saveRoundEnd = (cfg: { name: string; bot: boolean }[], wantKnocked?: number) => {
    for (let seed = 1; seed < 80; seed++) {
      const g0 = whot.newGame(3, seed, KNOCKOUT);
      const ended = whot.draw({ ...g0, pile: [...g0.market, ...g0.pile], market: [] });
      if (wantKnocked !== undefined && ended.knocked![0] !== wantKnocked) continue;
      window.localStorage.setItem('lagos-tycoon:whot', JSON.stringify({ id: 1, g: ended, cfg, level: 'balanced', moveSeconds: 0, savedAt: Date.now() }));
      return ended;
    }
    throw new Error('no seed fits');
  };
  const people = (...names: string[]) => names.map((name) => ({ name, bot: false }));

  it('shows the round summary and deals the next round when a person taps Next round', () => {
    const ended = saveRoundEnd(people('Tunde', 'Amaka', 'Bisi'));
    render(<WhotGame />);
    fireEvent.click(screen.getByRole('button', { name: 'Continue game' }));
    const knocked = ['Tunde', 'Amaka', 'Bisi'][ended.knocked![0]!]!;
    expect(screen.getByRole('dialog', { name: 'Round 1 is over' })).toBeTruthy();
    expect(screen.getByText(/The market is empty, so the lowest hand wins\./)).toBeTruthy();
    expect(screen.getByText(new RegExp(`${knocked} is knocked out, holding ${ended.roundEnd!.totals[ended.knocked![0]!]}`))).toBeTruthy();
    expect(document.querySelectorAll('.wstandings li')).toHaveLength(3); // everyone who played the round
    fireEvent.click(screen.getByRole('button', { name: 'Next round' }));
    expect(screen.queryByRole('dialog', { name: 'Round 1 is over' })).toBeNull();
    const saved = loadWhot()!.g;
    expect(saved.round).toBe(2);
    expect(saved.roundEnd).toBeNull();
    expect(saved.hands.map((h) => h.length).sort()).toEqual([0, 6, 6]);
    expect(saved.hands[ended.knocked![0]!]).toHaveLength(0);
  });

  it('with only bots left in, the next round is dealt on its own after a moment', () => {
    saveRoundEnd([{ name: 'Tunde', bot: false }, { name: 'Bisi', bot: true }, { name: 'Emeka', bot: true }], 0); // Tunde is knocked out
    render(<WhotGame />);
    fireEvent.click(screen.getByRole('button', { name: 'Continue game' }));
    expect(screen.getByRole('dialog', { name: 'Round 1 is over' })).toBeTruthy();
    expect(screen.getByText('The next round starts in a moment…')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Next round' })).toBeNull();
    act(() => { vi.advanceTimersByTime(2600); });
    expect(loadWhot()!.g.round).toBe(2);
    expect(screen.queryByRole('dialog', { name: 'Round 1 is over' })).toBeNull();
  });

  it('a knocked out person watches the bots play on, and the game ends with every place', () => {
    saveRoundEnd([{ name: 'Tunde', bot: false }, { name: 'Bisi', bot: true }, { name: 'Emeka', bot: true }], 0);
    render(<WhotGame />);
    fireEvent.click(screen.getByRole('button', { name: 'Continue game' }));
    act(() => { vi.advanceTimersByTime(2600); });
    expect(document.querySelector('.lg-status')!.textContent).toBe('You are knocked out. Watching the others play on.');
    expect(document.querySelectorAll('.whand .wcard')).toHaveLength(0);
    for (let i = 0; i < 400 && !screen.queryByRole('dialog', { name: /champion/ }); i++) act(() => { vi.advanceTimersByTime(1000); });
    const done = screen.getByRole('dialog', { name: /is the champion!/ });
    const rows = Array.from(done.querySelectorAll('.wstandings li')).map((li) => li.textContent);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatch(/^1st/);
    expect(rows[2]).toMatch(/^3rd.*Tunde.*Knocked out in round 1/);
  });
});

describe('Whot! game modes: online', () => {
  const seat = (id: number, name: string): RoomSeat => ({ id, name, color: '#000', connected: true, bot: false, holdLeft: null });
  const seats = [seat(1, 'Tunde'), seat(2, 'Amaka'), seat(3, 'Bisi')];
  const noop = () => {};
  const props = { problem: null, onPlay: noop, onDraw: noop, onRematch: noop, onTakeBack: noop, onBot: noop, onResign: noop, onLeave: noop };
  const c = (id: number, shape: whot.Card['shape'], n: number): whot.Card => ({ id, shape, n });
  const hands = [[c(1, 'circle', 4), c(2, 'cross', 9), c(3, 'whot', 20)], [c(4, 'star', 7)], [c(5, 'star', 2), c(6, 'star', 5)]];
  const top = c(50, 'circle', 10);
  function room(seatNo: number, over: Partial<whot.Whot> = {}, h: whot.Card[][] = hands): RoomWhot {
    const g = { ...whot.newGame(h.length, 3), hands: h, pile: [top], market: [c(90, 'star', 3)], turn: 0, want: null, pick: 0, pickN: null, ...over };
    return { v: whot.viewFor(g, seatNo), seats, hostId: 1, rematch: [] };
  }
  const status = () => document.querySelector('.lg-status')!.textContent;

  it('Finish order: a player who finished shows their place, and the one who finished sees it in their own status', () => {
    const r = (seatNo: number) => room(seatNo, { rules: FINISH, placed: [1], turn: 2 }, [hands[0]!, [], hands[2]!]);
    render(<WhotOnline {...props} room={r(0)} me={1} />);
    expect(screen.getByText('Amaka').closest('.wplayer')!.textContent).toContain('Finished: 1st');
    expect(screen.getByText('Amaka').closest('.wplayer')!.className).toContain('wout');
    cleanup();
    render(<WhotOnline {...props} room={r(1)} me={2} />);
    expect(status()).toBe('You finished 1st. The others are still playing.');
    expect(screen.queryByRole('button', { name: 'Resign' })).toBeNull();
    expect((screen.getByRole('button', { name: /Pick from the market/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('Knockout: the round is shown, a knocked out player leaves the table, and they are told', () => {
    const r = (seatNo: number) => room(seatNo, { rules: KNOCKOUT, knocked: [2], round: 2 }, [hands[0]!, hands[1]!, []]);
    render(<WhotOnline {...props} room={r(0)} me={1} />);
    expect(document.querySelector('.wround')!.textContent).toBe('Round 2');
    const opps = document.querySelector('.wopps')!.textContent!;
    expect(opps).toContain('Amaka'); // still playing
    expect(opps).not.toContain('Bisi'); // knocked out: no longer at the table
    cleanup();
    render(<WhotOnline {...props} room={r(2)} me={3} />);
    expect(status()).toBe('You are knocked out. Watching the others play on.');
    expect(screen.queryByRole('button', { name: 'Resign' })).toBeNull();
  });

  it('Knockout: between rounds everyone sees the hands, who was knocked out, and that the next round is coming', () => {
    const roundEnd = { round: 1, winner: 0, eliminated: 2, totals: [0, 7, 9], closed: false };
    render(<WhotOnline {...props} room={room(1, { rules: KNOCKOUT, knocked: [2], roundEnd }, [[], hands[1]!, hands[2]!])} me={2} />);
    const dlg = screen.getByRole('dialog', { name: 'Round 1 is over' });
    expect(dlg.textContent).toContain('Tunde won the round.');
    expect(dlg.textContent).toContain('Bisi is knocked out, holding 9.');
    expect(dlg.textContent).toContain('The next round starts in a moment…');
    expect(Array.from(dlg.querySelectorAll('.wstandings li')).map((li) => li.querySelector('.wname')!.textContent)).toEqual(['Tunde', 'Amaka', 'Bisi']);
    expect(dlg.querySelector('li.knock .wname')!.textContent).toBe('Bisi');
    expect(dlg.querySelector('button')).toBeNull(); // the room deals the next round, nobody taps
    expect(document.querySelectorAll('.whand button.wcard:not([disabled])')).toHaveLength(0);
  });

  it('a closed market is said in the round summary', () => {
    const roundEnd = { round: 3, winner: 1, eliminated: 0, totals: [20, 4, 0], closed: true };
    render(<WhotOnline {...props} room={room(0, { rules: KNOCKOUT, knocked: [2, 1, 0].slice(0, 1), roundEnd }, hands)} me={1} />);
    expect(screen.getByRole('dialog', { name: 'Round 3 is over' }).textContent).toContain('The market is empty, so the lowest hand wins.');
  });

  it('shows every place when the game is over, in every mode', () => {
    const done = room(1, { winner: 1 }); // classic: Amaka (seat 1) won; Bisi holds 7, Tunde holds 33
    render(<WhotOnline {...props} room={done} me={2} />);
    act(() => { vi.advanceTimersByTime(800); });
    const dlg = screen.getByRole('dialog', { name: 'Amaka wins!' });
    const rows = Array.from(dlg.querySelectorAll('.wstandings li')).map((li) => li.textContent);
    expect(rows).toEqual(['1stAmaka14 in hand', '2ndBisi14 in hand', '3rdTunde33 in hand']);
    expect(dlg.querySelector('li.me .wname')!.textContent).toBe('Amaka');
    cleanup();

    const knock = room(1, { rules: KNOCKOUT, winner: 1, knocked: [2, 0], roundEnd: { round: 2, winner: 1, eliminated: 0, totals: [9, 0, 0], closed: false } }, [hands[0]!, [], []]);
    render(<WhotOnline {...props} room={knock} me={2} />);
    act(() => { vi.advanceTimersByTime(800); });
    const k = screen.getByRole('dialog', { name: 'Amaka is the champion!' });
    expect(Array.from(k.querySelectorAll('.wstandings li')).map((li) => li.textContent)).toEqual(['1stAmakaHand empty', '2ndTundeKnocked out in round 2', '3rdBisiKnocked out in round 1']);
    cleanup();

    const finish = room(0, { rules: FINISH, winner: 2, placed: [2, 0] }, [[], hands[1]!, []]);
    render(<WhotOnline {...props} room={finish} me={1} />);
    act(() => { vi.advanceTimersByTime(800); });
    const f = screen.getByRole('dialog', { name: 'Bisi wins!' });
    expect(Array.from(f.querySelectorAll('.wstandings li')).map((li) => li.textContent)).toEqual(['1stBisiHand empty', '2ndTundeHand empty', '3rdAmaka14 in hand']);
  });
});

describe('Whot! game modes: the online lobby', () => {
  const lobby = (w?: whot.WhotRules): PublicLobby => ({ code: 'KQ7M2X', game: 'whot', max: 4, started: false, ...(w ? { whot: w } : {}), members: [
    { id: 1, name: 'Tunde', color: '#0B6B3A', ready: true, connected: true, host: true },
    { id: 2, name: 'Amaka', color: '#D4468B', ready: true, connected: true, host: false },
    { id: 3, name: 'Bisi', color: '#1B6BD0', ready: true, connected: true, host: false },
  ] });
  const base = { passOn: true, defend3: true, replenish: false, lastCard: false };

  it('the host picks the mode and the room is told; picking Classic again leaves the mode out', () => {
    const onWhotRules = vi.fn();
    const { rerender } = render(<LobbyScreen lobby={lobby()} me={1} reconnecting={false} problem={null} onReady={() => {}} onStart={() => {}} onWhotRules={onWhotRules} onLeave={() => {}} />);
    expect(mode('Classic').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(mode('Knockout rounds'));
    expect(onWhotRules).toHaveBeenLastCalledWith({ ...base, mode: 'knockout' });
    rerender(<LobbyScreen lobby={lobby({ ...base, mode: 'knockout' })} me={1} reconnecting={false} problem={null} onReady={() => {}} onStart={() => {}} onWhotRules={onWhotRules} onLeave={() => {}} />);
    expect(mode('Knockout rounds').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(mode('Defend Pick three with a 5')); // house rules keep the mode
    expect(onWhotRules).toHaveBeenLastCalledWith({ ...base, defend3: false, mode: 'knockout' });
    fireEvent.click(mode('Classic'));
    expect(onWhotRules).toHaveBeenLastCalledWith(base);
    expect(Object.keys(onWhotRules.mock.calls.at(-1)![0])).not.toContain('mode');
  });

  it('a guest reads the mode but gets no switches', () => {
    render(<LobbyScreen lobby={lobby({ ...base, mode: 'finish' })} me={2} reconnecting={false} problem={null} onReady={() => {}} onStart={() => {}} onLeave={() => {}} />);
    expect(screen.queryByRole('button', { name: 'Finish order' })).toBeNull();
    expect(screen.getByText(/Finish order: play your last card to take a place/)).toBeTruthy();
    expect(screen.queryByText('Classic rules: nothing changed.')).toBeNull();
    cleanup();
    render(<LobbyScreen lobby={lobby()} me={2} reconnecting={false} problem={null} onReady={() => {}} onStart={() => {}} onLeave={() => {}} />);
    expect(screen.getByText('Classic rules: nothing changed.')).toBeTruthy();
  });
});

describe('Whot! game modes: saved games', () => {
  it('a saved Knockout game with nonsense places is not offered for resuming', () => {
    const g = { ...whot.newGame(3, 4, KNOCKOUT), knocked: [7] };
    window.localStorage.setItem('lagos-tycoon:whot', JSON.stringify({ id: 1, g, cfg: defaultConfig(), level: 'balanced', moveSeconds: 0, savedAt: Date.now() }));
    expect(loadWhot()).toBeNull();
    const ok = { ...whot.newGame(3, 4, KNOCKOUT), knocked: [2] };
    window.localStorage.setItem('lagos-tycoon:whot', JSON.stringify({ id: 1, g: ok, cfg: defaultConfig(), level: 'balanced', moveSeconds: 0, savedAt: Date.now() }));
    expect(loadWhot()!.g.knocked).toEqual([2]);
  });
});
