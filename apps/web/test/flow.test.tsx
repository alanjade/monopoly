// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyCard, createGame, reduce } from '@lagos/engine';
import type { GameState } from '@lagos/engine';
import type { Session } from '@/lib/session';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import Game from '@/components/Game';
import Setup from '@/app/setup/page';

const KEY = 'lagos-tycoon:session:v1';
const read = (): Session => JSON.parse(window.localStorage.getItem(KEY)!);

beforeEach(() => { window.localStorage.clear(); push.mockClear(); vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('pass and play flow', () => {
  it('Setup saves a 4-player game and goes to /play', () => {
    render(<Setup />);
    fireEvent.click(screen.getByText('Start game'));
    const s = read();
    expect(s.seats.map((x) => x.name)).toEqual(['Tunde', 'Amaka', 'Chidi', 'Bisi']);
    expect(s.seats.map((x) => x.bot)).toEqual([null, null, 'cautious', 'balanced']);
    expect(s.state.players[0]!.cash).toBe(1500);
    expect(push).toHaveBeenCalledWith('/play');
  });

  it('hands the phone between two humans before each turn', () => {
    window.localStorage.setItem(KEY, JSON.stringify({ seats: [{ name: 'Tunde', color: '#0B6B3A', bot: null }, { name: 'Amaka', color: '#D4468B', bot: null }], state: createGame(['Tunde', 'Amaka'], 4) }));
    render(<Game />);
    expect(screen.getByText('Pass the phone to Tunde')).toBeTruthy();
    fireEvent.click(screen.getByText('I’m Tunde'));
    fireEvent.click(screen.getByText('Roll dice'));
    // The outcome waits until the dice have settled and the token has reached its last tile.
    expect(screen.queryAllByText(/Tunde rolled/).length).toBe(0);
    expect(read().state.log.some((l) => /Tunde rolled/.test(l))).toBe(true);
    act(() => { vi.advanceTimersByTime(6000); });
    // By now the token has landed, so the next screen (a purchase, rent, or the hand-over) has taken the board.
    expect(screen.queryByText('Roll dice')).toBeNull();
  });

  it('plays several rounds with a human and a bot, with no errors', () => {
    window.localStorage.setItem(KEY, JSON.stringify({ seats: [{ name: 'Tunde', color: '#0B6B3A', bot: null }, { name: 'Bisi', color: '#D4468B', bot: 'balanced' }], state: createGame(['Tunde', 'Bisi'], 11) }));
    render(<Game />);
    const click = (re: RegExp): boolean => {
      const b = screen.queryAllByRole('button').find((x) => re.test(x.textContent ?? '') && !(x as HTMLButtonElement).disabled);
      if (b) { fireEvent.click(b); return true; }
      return false;
    };
    for (let n = 0; n < 400 && read().state.round < 4 && read().state.phase !== 'over'; n++) {
      const acted = click(/^(Okay|Keep card|Continue|Collect ₦|Pay rent|Watch the rest)/) || click(/^(Roll|Wait)/) || click(/^(Buy|Send to auction|Auction)/) || click(/^End turn/) || click(/^Pass$/) || click(/^Pay ₦/) || click(/^Reject/) || click(/^Declare/) || click(/^Mortgage$/);
      if (!acted) act(() => { vi.advanceTimersByTime(900); });
      expect(screen.queryByRole('alert')).toBeNull();
    }
    const s = read().state;
    expect(s.round >= 4 || s.phase === 'over').toBe(true);
    expect(s.log.some((l) => l.startsWith('Bisi'))).toBe(true); // the bot really played
  });

  it('shows the move clock and rolls for the player when it runs out', () => {
    window.localStorage.setItem(KEY, JSON.stringify({ seats: [{ name: 'Tunde', color: '#0B6B3A', bot: null }, { name: 'Bisi', color: '#D4468B', bot: 'balanced' }], state: createGame(['Tunde', 'Bisi'], 11, { turnSeconds: 30 }) }));
    render(<Game />);
    expect(screen.getByRole('timer').textContent).toContain('0:30');
    expect(read().state.log.some((l) => l.startsWith('Tunde rolled'))).toBe(false);
    act(() => { vi.advanceTimersByTime(31_000); });
    expect(read().state.log.some((l) => l.startsWith('Tunde rolled'))).toBe(true);
  });

  it('shows no clock when no time per move is set', () => {
    window.localStorage.setItem(KEY, JSON.stringify({ seats: [{ name: 'Tunde', color: '#0B6B3A', bot: null }, { name: 'Bisi', color: '#D4468B', bot: 'balanced' }], state: createGame(['Tunde', 'Bisi'], 11) }));
    render(<Game />);
    expect(screen.queryByRole('timer')).toBeNull();
  });

  const tradeSession = () => {
    const state = createGame(['Tunde', 'Bisi'], 21);
    state.holdings[1] = { owner: 0, houses: 0, mortgaged: false };
    window.localStorage.setItem(KEY, JSON.stringify({ seats: [{ name: 'Tunde', color: '#0B6B3A', bot: null }, { name: 'Bisi', color: '#D4468B', bot: 'balanced' }], state }));
  };
  const offer = () => {
    render(<Game />);
    fireEvent.click(screen.getByText('Trade'));
    fireEvent.click(screen.getByLabelText('You give: Mushin'));
    fireEvent.change(screen.getByLabelText('You get: cash from Bisi'), { target: { value: '300' } });
    fireEvent.click(screen.getByText('Send offer'));
    fireEvent.click(screen.getByText('Yes, send'));
  };

  it('a human can offer a trade to a bot and the bot answers it', () => {
    tradeSession(); offer();
    expect(read().state.phase).toBe('trade');
    expect(screen.getByText(/Bisi is reviewing/)).toBeTruthy();
    act(() => { vi.advanceTimersByTime(900); });
    expect(read().state.phase).toBe('trade'); // still thinking
    act(() => { vi.advanceTimersByTime(1700); });
    expect(screen.getByRole('dialog').textContent).toMatch(/Bisi (accepted|declined) the offer/);
    const s = read().state;
    expect(s.phase).toBe('roll');
    expect(s.log.some((l) => /accepted the trade|declined the trade/.test(l))).toBe(true);
  });

  it('asks before sending, and Back keeps the offer', () => {
    tradeSession(); render(<Game />);
    fireEvent.click(screen.getByText('Trade'));
    fireEvent.click(screen.getByLabelText('You give: Mushin'));
    fireEvent.click(screen.getByText('Send offer'));
    expect(screen.getByText('Send this offer to Bisi?')).toBeTruthy();
    fireEvent.click(screen.getByText('Back'));
    expect(read().state.phase).toBe('roll');
    expect((screen.getByLabelText('You give: Mushin') as HTMLInputElement).checked).toBe(true);
  });

  it('asks a human to confirm before an offer is accepted', () => {
    let state = createGame(['Tunde', 'Bisi'], 3);
    state.holdings[1] = { owner: 0, houses: 0, mortgaged: false };
    state = reduce(state, { type: 'PROPOSE_TRADE', to: 1, give: { cash: 0, squares: [1], jailCards: 0 }, get: { cash: 100, squares: [], jailCards: 0 } });
    save(state, false);
    render(<Game />);
    fireEvent.click(screen.getByText('I’m Bisi'));
    fireEvent.click(screen.getByText('Accept'));
    expect(read().state.phase).toBe('trade');
    fireEvent.click(screen.getByText('Yes, accept'));
    expect(read().state.holdings[1]!.owner).toBe(1);
    expect(screen.getByRole('dialog').textContent).toContain('Bisi accepted the offer');
  });

  it('the proposer can cancel while the bot is still thinking', () => {
    tradeSession(); offer();
    fireEvent.click(screen.getByText('Cancel offer'));
    const s = read().state;
    expect(s.phase).toBe('roll');
    expect(s.log.at(-1)).toBe('Tunde cancelled the trade');
  });

  it('shows the engine’s reason when an offer is not allowed', () => {
    tradeSession();
    render(<Game />);
    fireEvent.click(screen.getByText('Trade'));
    fireEvent.change(screen.getByLabelText('You give: cash from Tunde'), { target: { value: '99999' } });
    fireEvent.click(screen.getByText('Send offer'));
    fireEvent.click(screen.getByText('Yes, send'));
    expect(screen.getByRole('alert').textContent).toMatch(/does not have that much cash/);
    expect(read().state.phase).toBe('roll');
  });

  const save = (state: GameState, bot = true) => window.localStorage.setItem(KEY, JSON.stringify({
    seats: [{ name: 'Tunde', color: '#0B6B3A', bot: null }, { name: 'Bisi', color: '#D4468B', bot: bot ? 'balanced' : null }], state,
  }));
  const landing = (square: number) => {
    for (let seed = 1; seed < 4000; seed++) {
      if (reduce(createGame(['Tunde', 'Bisi'], seed), { type: 'ROLL' }).players[0]!.pos === square) return createGame(['Tunde', 'Bisi'], seed);
    }
    throw new Error('no seed');
  };

  /** Roll, then wait for the dice to settle and the token to walk there before the next screen appears. One act per tile. */
  const roll = () => { fireEvent.click(screen.getByText('Roll dice')); for (let n = 0; n < 30; n++) act(() => { vi.advanceTimersByTime(200); }); };

  it('asks how to pay income tax, then carries on', () => {
    save(landing(4));
    render(<Game />);
    roll();
    fireEvent.click(screen.getByText('Pay ₦150 (cheaper)'));
    expect(read().state.players[0]!.cash).toBe(1350);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('End turn')).toBeTruthy();
  });

  it('turns a drawn card over on the board, beside its deck, instead of covering the screen', () => {
    let start: GameState | undefined;
    for (let seed = 1; seed < 4000 && !start; seed++) {
      const g = createGame(['Tunde', 'Bisi'], seed);
      const r = reduce(g, { type: 'ROLL' });
      if (r.log.some((l) => l.startsWith('Tunde drew "')) && r.phase !== 'goslow' && !r.players[0]!.bankrupt) start = g;
    }
    save(start!);
    render(<Game />);
    expect(document.querySelectorAll('.deck')).toHaveLength(2);
    roll();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.querySelector('.drawn')).not.toBeNull();
    fireEvent.click(screen.getByText(/^(Okay|Keep card)$/));
    expect(document.querySelector('.drawn')).toBeNull();
  });

  it('when "Go back 3" from Go-Slow lands on Owambe, shows the Go-Slow card first and then the Owambe card, never just the second', () => {
    let start: GameState | undefined;
    for (let seed = 1; seed < 600 && !start; seed++) {
      for (let from = 24; from <= 35 && !start; from++) {
        const g = createGame(['Tunde', 'Bisi'], seed); g.players[0]!.pos = from;
        const r = reduce(g, { type: 'ROLL' });
        if (r.players[0]!.pos === 33 && r.log.some((l) => l === 'Tunde drew "Third Mainland jam"') && r.phase === 'end') start = g;
      }
    }
    expect(start).toBeDefined();
    save(start!);
    render(<Game />);
    roll();
    const card = () => document.querySelector('.drawn');
    expect(card()?.textContent).toMatch(/Third Mainland jam/);
    expect(card()?.classList.contains('goslow')).toBe(true);
    fireEvent.click(screen.getByText(/^(Okay|Keep card)$/));
    for (let n = 0; n < 40; n++) act(() => { vi.advanceTimersByTime(200); });   // the token walks back to Owambe
    expect(card()).not.toBeNull();
    expect(card()?.textContent).not.toMatch(/Third Mainland jam/);
    expect(card()?.classList.contains('owambe')).toBe(true);
    fireEvent.click(screen.getByText(/^(Okay|Keep card)$/));
    expect(card()).toBeNull();
  });

  it('shows a card a bot drew to everyone, with nothing to tap, then lets it go', () => {
    let start: GameState | undefined;
    for (let seed = 1; seed < 4000 && !start; seed++) {
      const g = createGame(['Tunde', 'Bisi'], seed);
      const r = reduce(g, { type: 'ROLL' });
      if (r.log.some((l) => l.startsWith('Tunde drew "')) && r.phase !== 'goslow' && !r.players[0]!.bankrupt) start = g;
    }
    window.localStorage.setItem(KEY, JSON.stringify({ seats: [{ name: 'Tunde', color: '#0B6B3A', bot: 'balanced' }, { name: 'Bisi', color: '#D4468B', bot: null }], state: start }));
    render(<Game />);
    for (let n = 0; n < 80 && !document.querySelector('.drawn'); n++) act(() => { vi.advanceTimersByTime(200); });
    expect(document.querySelector('.drawn')).not.toBeNull();
    expect(screen.queryByText(/^(Okay|Keep card)$/)).toBeNull();
    for (let n = 0; n < 40 && document.querySelector('.drawn'); n++) act(() => { vi.advanceTimersByTime(200); });
    expect(document.querySelector('.drawn')).toBeNull();
  });

  it('lets the player pay for an okada out of a go-slow', () => {
    save(applyCard(createGame(['Tunde', 'Bisi'], 5), 'goslow:10'));
    render(<Game />);
    fireEvent.click(screen.getByText('Pay ₦50 for okada'));
    expect(read().state.players[0]!.cash).toBe(1450);
    expect(read().state.phase).toBe('end');
  });

  it('shows the rent that was just paid', () => {
    const state = landing(6);
    state.holdings[6] = { owner: 1, houses: 0, mortgaged: false };
    save(state);
    render(<Game />);
    roll();
    expect(screen.getByRole('dialog').textContent).toContain('Paid to Bisi');
    fireEvent.click(screen.getByText('Pay rent'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('passes for a human who lets the auction clock run out', () => {
    const state = createGame(['Tunde', 'Bisi'], 3);
    state.phase = 'auction';
    state.auction = { square: 31, high: 0, highBidder: null, passed: [], toAct: 0 };
    save(state);
    render(<Game />);
    expect(screen.getByRole('timer').textContent).toBe('0:12 left');
    act(() => { vi.advanceTimersByTime(12500); });
    expect(read().state.log).toContain('Tunde passes');
  });

  it('cancels a trade offer that is not answered in 60 seconds', () => {
    let state = createGame(['Tunde', 'Bisi'], 3);
    state.holdings[1] = { owner: 0, houses: 0, mortgaged: false };
    state = reduce(state, { type: 'PROPOSE_TRADE', to: 1, give: { cash: 0, squares: [1], jailCards: 0 }, get: { cash: 100, squares: [], jailCards: 0 } });
    save(state, false);
    render(<Game />);
    fireEvent.click(screen.getByText('I’m Bisi'));
    act(() => { vi.advanceTimersByTime(60500); });
    expect(read().state.phase).toBe('roll');
    expect(read().state.log).toContain('Tunde cancelled the trade');
  });

  it('reopens the offer with its contents when the proposer edits it', () => {
    tradeSession(); offer();
    fireEvent.click(screen.getByText('Edit offer'));
    expect(read().state.phase).toBe('roll');
    expect((screen.getByLabelText('You give: Mushin') as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText('You get: cash from Bisi') as HTMLInputElement).value).toBe('300');
  });

  it('builds a house from My properties', () => {
    const state = createGame(['Tunde', 'Bisi'], 3);
    for (const i of [1, 3]) state.holdings[i] = { owner: 0, houses: 0, mortgaged: false };
    save(state);
    render(<Game />);
    fireEvent.click(screen.getByText('My properties'));
    fireEvent.click(screen.getByLabelText('Build on Mushin'));
    fireEvent.click(screen.getByText('Build on Mushin', { selector: 'button' }));
    expect(read().state.holdings[1]!.houses).toBe(1);
    expect(screen.getByText('Build on Oshodi', { selector: 'button' })).toBeTruthy();
  });

  it('does not interrupt the human for a bot’s events', () => {
    window.localStorage.setItem(KEY, JSON.stringify({ seats: [{ name: 'Tunde', color: '#0B6B3A', bot: null }, { name: 'Bisi', color: '#D4468B', bot: 'aggressive' }], state: createGame(['Tunde', 'Bisi'], 8) }));
    render(<Game />);
    const click = (re: RegExp) => { const b = screen.queryAllByRole('button').find((x) => re.test(x.textContent ?? '') && !(x as HTMLButtonElement).disabled); if (b) { fireEvent.click(b); return true; } return false; };
    for (let n = 0; n < 600 && read().state.round < 6 && read().state.phase !== 'over'; n++) {
      const dlg = screen.queryByRole('dialog');
      if (dlg) { expect(dlg.textContent).toMatch(/Tunde/); click(/^(Okay|Keep card|Continue|Collect ₦|Pay rent|Watch the rest|End turn)/); continue; }
      if (!(click(/^(Okay|Keep card)$/) || click(/^(Roll|Wait)/) || click(/^(Buy|Send to auction|Auction)/) || click(/^End turn/) || click(/^Pass$/) || click(/^Pay ₦/) || click(/^Reject/) || click(/^Declare/) || click(/^Mortgage$/))) act(() => { vi.advanceTimersByTime(900); });
    }
    expect(read().state.round >= 6 || read().state.phase === 'over').toBe(true);
  });
});
