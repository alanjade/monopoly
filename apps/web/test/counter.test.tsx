// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_COUNTERS, createGame, reduce } from '@lagos/engine';
import type { GameState } from '@lagos/engine';
import type { Session } from '@/lib/session';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import Game from '@/components/Game';
import { TradeBuilder } from '@/components/TradeBuilder';
import { OfferBalance, OfferSide, SetNotes } from '@/components/TradeParts';
import { TradeReviewScreen } from '@/components/screens/Decisions';
import { counterDraft } from '@/lib/trade';
import { translateLog } from '@/lib/log-i18n';
import { makeT } from '@/lib/i18n';

const KEY = 'lagos-tycoon:session:v1';
const read = (): Session => JSON.parse(window.localStorage.getItem(KEY)!);
const none = { cash: 0, squares: [] as number[], jailCards: 0 };
const side = (o: Partial<typeof none>) => ({ ...none, ...o });

beforeEach(() => { window.localStorage.clear(); push.mockClear(); vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

const save = (state: GameState, bot: boolean) => window.localStorage.setItem(KEY, JSON.stringify({
  seats: [{ name: 'Tunde', color: '#0B6B3A', bot: null }, { name: 'Bisi', color: '#D4468B', bot: bot ? 'balanced' : null }], state,
}));

/** Tunde owns Mushin (square 1, ₦60) and offers it to Bisi for ₦100 cash. */
const offered = (): GameState => {
  const s = createGame(['Tunde', 'Bisi'], 3);
  s.holdings[1] = { owner: 0, houses: 0, mortgaged: false };
  return reduce(s, { type: 'PROPOSE_TRADE', to: 1, give: side({ squares: [1] }), get: side({ cash: 100 }) });
};

describe('counter-offers in the app', () => {
  it('two people on one phone: the invited one counters, the first one then accepts the new terms', () => {
    save(offered(), false);
    render(<Game />);
    fireEvent.click(screen.getByText('I’m Bisi'));
    fireEvent.click(screen.getByText('Counter'));
    expect(screen.getByRole('heading', { name: 'Counter-offer to Tunde' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('You give: cash from Bisi'), { target: { value: '70' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send counter-offer' }));
    fireEvent.click(screen.getByText('Yes, counter'));

    // The phone goes back to Tunde, who sees what moved and decides.
    fireEvent.click(screen.getByText('I’m Tunde'));
    expect(screen.getByText('Counter-offer 1 of 4')).toBeTruthy();
    expect(screen.getByText('−₦30 cash')).toBeTruthy();
    fireEvent.click(screen.getByText('Accept'));
    fireEvent.click(screen.getByText('Yes, accept'));
    const s = read().state;
    expect(s.phase).toBe('roll'); expect(s.trade).toBeNull();
    expect(s.holdings[1]!.owner).toBe(1);
    expect(s.players[0]!.cash).toBe(1570); expect(s.players[1]!.cash).toBe(1430);
  });

  it('opens with the asked-for terms ticked and refuses to send an unchanged counter', () => {
    save(offered(), false);
    render(<Game />);
    fireEvent.click(screen.getByText('I’m Bisi'));
    fireEvent.click(screen.getByText('Counter'));
    const send = screen.getByRole('button', { name: 'Send counter-offer' }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    expect(screen.getByText('Change something to send a counter-offer.')).toBeTruthy();
    // Bisi was asked for ₦100 and offered Mushin: lower the ask by moving the cash down.
    fireEvent.change(screen.getByLabelText('You give: cash from Bisi'), { target: { value: '60' } });
    expect(send.disabled).toBe(false);
    fireEvent.click(send);
    expect(screen.getByRole('heading', { name: 'Send this counter-offer to Tunde?' })).toBeTruthy();
    fireEvent.click(screen.getByText('Yes, counter'));

    const s = read().state;
    expect(s.phase).toBe('trade');
    expect(s.trade).toMatchObject({ from: 1, to: 0, counters: 1, give: { cash: 60 }, get: { squares: [1] } });
    expect(s.log.at(-1)).toBe('Bisi counter-offers Tunde');
  });

  it('shows the round, what changed since the last offer, and the face-value balance to the player who is answering', () => {
    let s = offered();
    s = reduce(s, { type: 'COUNTER_TRADE', give: side({ cash: 60 }), get: side({ squares: [1] }) }); // Bisi pays ₦60 instead of ₦100
    const html = renderToStaticMarkup(<TradeReviewScreen state={s} bots={[false, false]} send={() => {}} onEdit={() => {}} onCounter={() => {}} />);
    expect(html).toContain('Trade with Bisi');
    expect(html).toContain('Counter-offer 1 of 4');
    expect(html).toContain('−₦40 cash');           // Bisi's cash side is ₦40 lower than before
    expect(html).toContain('Earlier offers');
    expect(html).toContain('Even on paper');       // Mushin (₦60) for ₦60
    expect(html).toContain('>Counter<');
  });

  it('takes the Counter button away on the last round, and says so', () => {
    let s = offered();
    for (let i = 0; i < MAX_COUNTERS; i++) {
      s = i % 2 === 0
        ? reduce(s, { type: 'COUNTER_TRADE', give: side({ cash: 90 - 10 * i }), get: side({ squares: [1] }) })
        : reduce(s, { type: 'COUNTER_TRADE', give: side({ squares: [1] }), get: side({ cash: 90 - 10 * i }) });
    }
    const html = renderToStaticMarkup(<TradeReviewScreen state={s} bots={[false, false]} send={() => {}} onEdit={() => {}} onCounter={() => {}} />);
    expect(html).toContain('Counter-offer 4 of 4');
    expect(html).toContain('last round: accept or reject');
    expect(html).not.toContain('>Counter<');
    expect(html).toContain('Accept'); expect(html).toContain('Reject');
  });

  it('a bot that thinks an offer is close answers with a counter, and the human can accept it', () => {
    save(offered(), true);                                   // Bisi is a bot; Tunde asked ₦100 for a ₦60 street
    render(<Game />);
    expect(read().state.phase).toBe('trade');
    act(() => { vi.advanceTimersByTime(2600); });            // the bot thinks, then answers
    const s = read().state;
    // Bisi values Mushin at about its price, so she asks to pay less than ₦100 rather than turn it down.
    expect(s.trade).toMatchObject({ from: 1, to: 0, counters: 1 });
    expect(s.trade!.give.cash).toBeLessThan(100);
    expect(s.trade!.get.squares).toEqual([1]);
    expect(screen.getByText('Counter-offer 1 of 4')).toBeTruthy();
    fireEvent.click(screen.getByText('Accept'));
    fireEvent.click(screen.getByText('Yes, accept'));
    const done = read().state;
    expect(done.holdings[1]!.owner).toBe(1);
    expect(done.players[0]!.cash).toBe(1500 + s.trade!.give.cash);
  });

  it('a counter being written is dropped when the offer it answers goes away', () => {
    save(offered(), false);
    render(<Game />);
    fireEvent.click(screen.getByText('I’m Bisi'));
    fireEvent.click(screen.getByText('Counter'));
    expect(screen.getByRole('heading', { name: 'Counter-offer to Tunde' })).toBeTruthy();
    act(() => { vi.advanceTimersByTime(61_000); });          // the offer lapses
    expect(read().state.phase).toBe('roll');
    expect(screen.queryByRole('heading', { name: 'Counter-offer to Tunde' })).toBeNull();
  });
});

describe('counter-offer log line', () => {
  it('is translated, and English is left exactly as the engine wrote it', () => {
    expect(translateLog(makeT('en'), 'Bisi counter-offers Tunde')).toBe('Bisi counter-offers Tunde');
    expect(translateLog(makeT('pcm'), 'Bisi counter-offers Tunde')).toBe('Bisi counter-offer Tunde');
    expect(translateLog(makeT('ha'), 'Bisi counter-offers Tunde')).toBe('Bisi ya amsa Tunde da wani tayi');
  });
});

describe('offer parts', () => {
  const state = (): GameState => {
    const s = createGame(['Tunde', 'Bisi'], 3);
    s.holdings[1] = { owner: 0, houses: 0, mortgaged: false };      // Mushin, brown
    s.holdings[3] = { owner: 1, houses: 0, mortgaged: false };      // Oshodi, brown: the other half of the set
    return s;
  };

  it('weighs the two sides at face value', () => {
    const s = state();
    const html = renderToStaticMarkup(<OfferBalance state={s} give={side({ squares: [1] })} get={side({ cash: 200 })} />);
    expect(html).toContain('You get ₦140 more on paper');
    expect(renderToStaticMarkup(<OfferBalance state={s} give={side({ cash: 300 })} get={side({ squares: [3] })} />)).toContain('You give');
  });

  it('says when an offer completes a colour set for you, or hands one to the other player', () => {
    const s = state();
    expect(renderToStaticMarkup(<SetNotes state={s} seat={0} give={side({ cash: 100 })} get={side({ squares: [3] })} />)).toContain('Completes your brown set');
    // The same offer from the other side of the table: it would hand Tunde the whole brown set.
    expect(renderToStaticMarkup(<SetNotes state={s} seat={0} give={side({ cash: 100 })} get={side({ squares: [3] })} name="Tunde" />)).toContain('Gives Tunde a full brown set');
  });

  it('marks new and removed items on a side that moved', () => {
    const s = state();
    const html = renderToStaticMarkup(<OfferSide title="You give" tone="give" state={s} who="Tunde" side={side({ cash: 150, squares: [1] })}
      change={{ cash: 50, jailCards: 0, added: [1], removed: [3] }} />);
    expect(html).toContain('+₦50 cash'); expect(html).toContain('Mushin added'); expect(html).toContain('Oshodi removed');
  });

  it('the builder starts from the offer on the table when countering, and sends COUNTER_TRADE', () => {
    const s = offered();
    const send = vi.fn();
    render(<TradeBuilder state={s} seat={1} colors={['#000', '#111']} send={send} onClose={() => {}} draft={counterDraft(s.trade!)} counter />);
    expect((screen.getByLabelText('You get: Mushin') as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText('You give: cash from Bisi') as HTMLInputElement).value).toBe('100');
    fireEvent.click(screen.getByRole('button', { name: 'You give: add ₦50' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send counter-offer' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, counter' }));
    expect(send).toHaveBeenCalledWith({ type: 'COUNTER_TRADE', give: side({ cash: 150 }), get: side({ squares: [1] }) });
  });
});
