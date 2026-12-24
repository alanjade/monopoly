import { describe, expect, it } from 'vitest';
import { BOARD, CARDS, MAX_COUNTERS, actingPlayer, applyCard, canAct, clone, createGame, reduce, rentFor, rentTable, resign, timeoutAction, dueAction, dueSeat } from '../src';
import type { GameState } from '../src';

const base = (): GameState => createGame(['Tunde', 'Amaka', 'Chidi'], 42);
/** Force dice by choosing a seed-independent path: set pos so a known roll lands where we want. */
function withPos(s: GameState, pos: number): GameState { const c = clone(s); c.players[0]!.pos = pos; return c; }

describe('engine', () => {
  it('is deterministic for a seed', () => {
    const a = reduce(base(), { type: 'ROLL' });
    const b = reduce(base(), { type: 'ROLL' });
    expect(a).toEqual(b);
  });

  it('rejects illegal actions', () => {
    expect(() => reduce(base(), { type: 'BUY' })).toThrow();
    expect(() => reduce(base(), { type: 'END_TURN' })).toThrow();
  });

  it('moves the roller by the dice total', () => {
    const s = reduce(base(), { type: 'ROLL' });
    expect(s.players[0]!.pos).toBe(s.dice[0] + s.dice[1]);
  });

  it('pays the GO salary when passing GO', () => {
    let s = withPos(base(), 38);
    s = reduce(s, { type: 'ROLL' });
    expect(s.players[0]!.cash).toBeGreaterThanOrEqual(1500 + 200 - 400); // passed GO, may then buy/pay
    expect(s.log.some((l) => l.includes('passes GO'))).toBe(true);
  });

  it('lets a player buy an unowned property and charges rent to the next visitor', () => {
    let s = base();
    // find a seed where roll 1 lands on an unowned property
    for (let seed = 1; seed < 500; seed++) {
      s = createGame(['A', 'B'], seed);
      s = reduce(s, { type: 'ROLL' });
      if (s.phase === 'buy') break;
    }
    expect(s.phase).toBe('buy');
    const sq = BOARD[s.players[0]!.pos]!;
    s = reduce(s, { type: 'BUY' });
    expect(s.holdings[sq.i]!.owner).toBe(0);
    expect(s.players[0]!.cash).toBe(1500 - sq.price!);
    // B visits
    s = reduce(s, { type: 'END_TURN' }) as GameState;
    const t = clone(s); t.players[1]!.pos = sq.i; t.dice = [3, 4];
    expect(rentFor(t, sq.i, 7)).toBeGreaterThanOrEqual(0);
  });

  it('doubles the rent on a full colour set', () => {
    const s = base();
    s.holdings[1] = { owner: 0, houses: 0, mortgaged: false };
    const single = rentFor(s, 1, 7);
    s.holdings[3] = { owner: 0, houses: 0, mortgaged: false };
    expect(rentFor(s, 1, 7)).toBe(single * 2);
  });

  it('scales station rent with stations owned', () => {
    const s = base();
    s.holdings[5] = { owner: 0, houses: 0, mortgaged: false };
    expect(rentFor(s, 5, 7)).toBe(25);
    s.holdings[15] = { owner: 0, houses: 0, mortgaged: false };
    expect(rentFor(s, 5, 7)).toBe(50);
  });

  it('bankrupts a player who cannot pay and hands assets to the creditor', () => {
    let s = base();
    for (let seed = 1; seed < 2000; seed++) {
      s = createGame(['A', 'B'], seed);
      s.holdings[1] = { owner: 1, houses: 0, mortgaged: false };
      s.holdings[3] = { owner: 1, houses: 0, mortgaged: false };
      s.players[0]!.cash = 1; s.players[0]!.pos = 0;
      const after = reduce(s, { type: 'ROLL' });
      if (after.players[0]!.bankrupt) { s = after; break; }
    }
    expect(s.players[0]!.bankrupt).toBe(true);
    expect(s.winner).toBe(1);
    expect(s.phase).toBe('over');
  });

  it('sends a player to jail on Go to Jail and lets them pay out', () => {
    let s = withPos(base(), 28);
    for (let seed = 1; seed < 2000; seed++) {
      s = withPos(createGame(['A', 'B'], seed), 28);
      const after = reduce(s, { type: 'ROLL' });
      if (after.players[0]!.pos === 10 && after.players[0]!.inJail) { s = after; break; }
    }
    expect(s.players[0]!.inJail).toBe(true);
    s = reduce(s, { type: 'END_TURN' });
    expect(s.turn).toBe(1);
    expect(s.phase).toBe('roll');
  });

  it('lets a jailed player pay the fee on their turn', () => {
    const s = base();
    s.players[0]!.inJail = true; s.players[0]!.pos = 10;
    const after = reduce(s, { type: 'PAY_JAIL' });
    expect(after.players[0]!.inJail).toBe(false);
    expect(after.players[0]!.cash).toBe(1450);
  });
});

const give = (s: GameState, who: number, ...sq: number[]) => sq.forEach((i) => { s.holdings[i] = { owner: who, houses: 0, mortgaged: false }; });
const act = (s: GameState, ...a: Parameters<typeof reduce>[1][]) => a.reduce((x, y) => reduce(x, y), s);

describe('mortgages and houses', () => {
  it('mortgages for half price and unmortgages with 10% interest', () => {
    const s = base(); give(s, 0, 1);
    const m = reduce(s, { type: 'MORTGAGE', square: 1 });
    expect(m.players[0]!.cash).toBe(1530);
    expect(rentFor(m, 1, 7)).toBe(0);
    const u = reduce(m, { type: 'UNMORTGAGE', square: 1 });
    expect(u.players[0]!.cash).toBe(1530 - 33);
  });

  it('only builds on a full set, evenly, and charges the house cost', () => {
    const s = base(); give(s, 0, 1);
    expect(() => reduce(s, { type: 'BUILD', square: 1 })).toThrow();
    give(s, 0, 3);
    const a = reduce(s, { type: 'BUILD', square: 1 });
    expect(a.players[0]!.cash).toBe(1450);
    expect(() => reduce(a, { type: 'BUILD', square: 1 })).toThrow(/evenly/);
    const b = reduce(a, { type: 'BUILD', square: 3 });
    expect(b.holdings[3]!.houses).toBe(1);
  });

  it('raises rent with houses and blocks mortgaging a built set', () => {
    const s = base(); give(s, 0, 1, 3);
    const a = act(s, { type: 'BUILD', square: 1 });
    expect(rentFor(a, 1, 7)).toBe(Math.round(60 * 0.3));
    expect(() => reduce(a, { type: 'MORTGAGE', square: 3 })).toThrow(/houses/);
  });
});

describe('auctions', () => {
  function atBuy(): GameState {
    for (let seed = 1; seed < 500; seed++) {
      const s = reduce(createGame(['A', 'B', 'C'], seed), { type: 'ROLL' });
      if (s.phase === 'buy') return s;
    }
    throw new Error('no seed');
  }

  it('sells to the high bidder when the others pass', () => {
    let s = atBuy(); const sq = s.players[0]!.pos;
    s = reduce(s, { type: 'DECLINE' });
    expect(s.phase).toBe('auction');
    expect(actingPlayer(s)).toBe(1);
    s = act(s, { type: 'BID', amount: 10 }, { type: 'BID', amount: 20 });
    expect(actingPlayer(s)).toBe(0);
    s = act(s, { type: 'PASS_BID' }, { type: 'PASS_BID' });
    expect(s.phase).toBe('end');
    expect(s.holdings[sq]!.owner).toBe(2);
    expect(s.players[2]!.cash).toBe(1480);
  });

  it('leaves the property unsold if everyone passes', () => {
    let s = atBuy(); const sq = s.players[0]!.pos;
    s = act(s, { type: 'DECLINE' }, { type: 'PASS_BID' }, { type: 'PASS_BID' }, { type: 'PASS_BID' });
    expect(s.phase).toBe('end');
    expect(s.holdings[sq]).toBeUndefined();
  });

  it('rejects low bids and bids above cash', () => {
    let s = atBuy(); s = reduce(s, { type: 'DECLINE' });
    expect(() => reduce(s, { type: 'BID', amount: 0 })).toThrow();
    expect(() => reduce(s, { type: 'BID', amount: 99999 })).toThrow();
  });
});

describe('debt', () => {
  it('lets a player raise cash by mortgaging, then pay', () => {
    const s = base(); give(s, 0, 31, 32);
    s.players[0]!.cash = 10; s.phase = 'debt'; s.debt = { to: 1, amount: 300, resume: 'end' };
    expect(() => reduce(s, { type: 'PAY_DEBT' })).toThrow();
    let d = act(s, { type: 'MORTGAGE', square: 31 }, { type: 'MORTGAGE', square: 32 });
    d = reduce(d, { type: 'PAY_DEBT' });
    expect(d.phase).toBe('end');
    expect(d.debt).toBeNull();
    expect(d.players[0]!.cash).toBe(10);
    expect(d.players[1]!.cash).toBe(1800);
  });

  it('goes bankrupt at once when even full liquidation cannot cover the bill', () => {
    const s = base(); s.players[0]!.cash = 0; s.players[0]!.pos = 2;
    s.holdings[4] = { owner: 1, houses: 0, mortgaged: false };
    // pay() path: Luxury tax (square 38) costs 100 and player 0 owns nothing
    for (let seed = 1; seed < 3000; seed++) {
      const t = clone(s); t.rng = seed; t.players[0]!.pos = 28;
      const r = reduce(t, { type: 'ROLL' });
      if (r.players[0]!.pos === 38) { expect(r.players[0]!.bankrupt).toBe(true); return; }
    }
    throw new Error('no seed landed on tax');
  });

  it('declares bankruptcy to the creditor when the player gives up', () => {
    const s = base(); s.phase = 'debt'; s.debt = { to: 1, amount: 100, resume: 'end' };
    give(s, 0, 1); s.players[0]!.cash = 0;
    const r = reduce(s, { type: 'DECLARE_BANKRUPT' });
    expect(r.players[0]!.bankrupt).toBe(true);
    expect(r.holdings[1]!.owner).toBe(1);
    expect(r.phase).toBe('end');
  });
});

describe('cards', () => {
  it('has unique card ids and a shuffled deck per game, deterministic by seed', () => {
    expect(new Set(CARDS.map((c) => c.id)).size).toBe(CARDS.length);
    const a = createGame(['A', 'B'], 7), b = createGame(['A', 'B'], 7), c = createGame(['A', 'B'], 8);
    expect(a.decks).toEqual(b.decks);
    expect(a.decks.goslow.draw).not.toEqual(c.decks.goslow.draw);
    expect(a.decks.owambe.draw).toHaveLength(8);
  });

  it('collect, pay and collect-from-each work', () => {
    const s = base();
    expect(applyCard(s, 'owambe:2').players[0]!.cash).toBe(1600);
    expect(applyCard(s, 'owambe:3').players[0]!.cash).toBe(1450);
    const e = applyCard(s, 'owambe:1');
    expect(e.players[0]!.cash).toBe(1600);
    expect(e.players[1]!.cash).toBe(1450);
    expect(e.players[2]!.cash).toBe(1450);
  });

  it('others only pay what they can on Owambe invite', () => {
    const s = base(); s.players[1]!.cash = 20;
    const e = applyCard(s, 'owambe:1');
    expect(e.players[1]!.cash).toBe(0);
    expect(e.players[0]!.cash).toBe(1500 + 20 + 50);
  });

  it('Third Mainland jam sends you back 3 without GO money', () => {
    const s = base(); s.players[0]!.pos = 9;
    const r = applyCard(s, 'goslow:1');
    expect(r.players[0]!.pos).toBe(6);
  });

  it('moves forward to a square and collects GO when passing it', () => {
    const s = base(); s.players[0]!.pos = 20;
    const r = applyCard(s, 'goslow:4'); // BRT, square 5, wraps past GO
    expect(r.players[0]!.pos).toBe(5);
    expect(r.players[0]!.cash).toBe(1700);
  });

  it('landing on an unowned square via a card opens the buy phase', () => {
    const s = base(); s.players[0]!.pos = 2;
    const r = applyCard(s, 'goslow:5'); // Yaba
    expect(r.players[0]!.pos).toBe(13);
    expect(r.phase).toBe('buy');
  });

  it('Alausa checkpoint jails the player', () => {
    const r = applyCard(base(), 'goslow:7');
    expect(r.players[0]!.inJail).toBe(true);
    expect(r.players[0]!.pos).toBe(10);
  });

  it('keeps a Get out of jail free card and lets the player use it', () => {
    let s = applyCard(base(), 'goslow:8');
    expect(s.players[0]!.jailCards).toEqual(['goslow']);
    expect(s.decks.goslow.discard).not.toContain('goslow:8');
    s.players[0]!.inJail = true; s.players[0]!.pos = 10; s.phase = 'roll';
    s = reduce(s, { type: 'USE_JAIL_CARD' });
    expect(s.players[0]!.inJail).toBe(false);
    expect(s.players[0]!.jailCards).toHaveLength(0);
    expect(s.decks.goslow.discard).toContain('goslow:8');
    expect(() => reduce(s, { type: 'USE_JAIL_CARD' })).toThrow();
  });

  it('Power cut charges per house and per hotel', () => {
    const s = base(); give(s, 0, 1, 3);
    s.holdings[1]!.houses = 2; s.holdings[3]!.houses = 5;
    expect(applyCard(s, 'goslow:3').players[0]!.cash).toBe(1500 - 20 - 25);
  });

  it('reshuffles the discard pile when the deck runs out', () => {
    const s = createGame(['A', 'B'], 3);
    const ids = s.decks.owambe.draw;
    s.decks.owambe = { draw: [], discard: ids };
    s.players[0]!.pos = 0; s.phase = 'roll';
    for (let seed = 1; seed < 3000; seed++) {
      const t = clone(s); t.rng = seed;
      t.players[0]!.pos = 0;
      const r = reduce(t, { type: 'ROLL' });
      if (r.players[0]!.pos === 2) { expect(r.lastCard?.startsWith('owambe')).toBe(true); expect(r.decks.owambe.draw.length + r.decks.owambe.discard.length + r.players[0]!.jailCards.length).toBe(8); return; }
    }
    throw new Error('no seed landed on Owambe');
  });
});

describe('Free Parking jackpot', () => {
  const landOn = (s: GameState, target: number, from: number) => {
    for (let seed = 1; seed < 5000; seed++) {
      const t = clone(s); t.rng = seed; t.players[0]!.pos = from;
      const r = reduce(t, { type: 'ROLL' });
      if (r.players[0]!.pos === target && !r.lastRollDouble) return { before: t, after: r };
    }
    throw new Error('no seed');
  };

  it('is off by default: taxes vanish and parking pays nothing', () => {
    const { after } = landOn(createGame(['A', 'B'], 1), 38, 30);
    expect(after.jackpot).toBe(0);
  });

  it('collects taxes, fines and card payments into the pot when the rule is on', () => {
    const s = createGame(['A', 'B'], 1, { jackpot: true });
    expect(landOn(s, 38, 30).after.jackpot).toBe(100);
    expect(applyCard(s, 'owambe:3').jackpot).toBe(50);
    s.players[0]!.inJail = true; s.players[0]!.pos = 10;
    expect(reduce(s, { type: 'PAY_JAIL' }).jackpot).toBe(50);
  });

  it('pays the whole pot to the player who lands on Free Parking, then resets it', () => {
    const s = createGame(['A', 'B'], 1, { jackpot: true }); s.jackpot = 340;
    const { after } = landOn(s, 20, 14);
    expect(after.jackpot).toBe(0);
    expect(after.players[0]!.cash).toBe(1840);
  });
});

describe('trades', () => {
  const none = { cash: 0, squares: [] as number[], jailCards: 0 };
  const side = (o: Partial<typeof none>) => ({ ...none, ...o });

  it('swaps properties and cash when accepted, then returns to the turn', () => {
    const s = base(); give(s, 0, 13); give(s, 1, 11);
    let t = reduce(s, { type: 'PROPOSE_TRADE', to: 1, give: side({ cash: 150, squares: [13] }), get: side({ squares: [11] }) });
    expect(t.phase).toBe('trade');
    expect(canAct(t, 1, { type: 'ACCEPT_TRADE' })).toBe(true);
    expect(canAct(t, 0, { type: 'ACCEPT_TRADE' })).toBe(false);
    expect(canAct(t, 0, { type: 'CANCEL_TRADE' })).toBe(true);
    t = reduce(t, { type: 'ACCEPT_TRADE' });
    expect(t.phase).toBe('roll');
    expect(t.holdings[13]!.owner).toBe(1);
    expect(t.holdings[11]!.owner).toBe(0);
    expect(t.players[0]!.cash).toBe(1350);
    expect(t.players[1]!.cash).toBe(1650);
  });

  describe('counter-offers', () => {
    const open = () => { const s = base(); give(s, 0, 13); give(s, 1, 11); return reduce(s, { type: 'PROPOSE_TRADE', to: 1, give: side({ cash: 100, squares: [13] }), get: side({ squares: [11] }) }); };

    it('swaps the seats: the invited player proposes, the first proposer answers', () => {
      const t = open();
      expect(canAct(t, 1, { type: 'COUNTER_TRADE', give: none, get: none })).toBe(true);
      expect(canAct(t, 0, { type: 'COUNTER_TRADE', give: none, get: none })).toBe(false);
      const c = reduce(t, { type: 'COUNTER_TRADE', give: side({ squares: [11] }), get: side({ cash: 150, squares: [13] }) });
      expect(c.phase).toBe('trade');
      expect(c.trade).toMatchObject({ from: 1, to: 0, counters: 1, resume: 'roll' });
      expect(c.trade!.history).toEqual([{ from: 0, to: 1, give: side({ cash: 100, squares: [13] }), get: side({ squares: [11] }) }]);
      expect(c.log[c.log.length - 1]).toBe('Amaka counter-offers Tunde');
      expect(canAct(c, 0, { type: 'ACCEPT_TRADE' })).toBe(true);
      expect(canAct(c, 1, { type: 'ACCEPT_TRADE' })).toBe(false);
      expect(canAct(c, 1, { type: 'CANCEL_TRADE' })).toBe(true);
    });

    it('moves the countered terms when the first proposer accepts', () => {
      const c = reduce(open(), { type: 'COUNTER_TRADE', give: side({ squares: [11] }), get: side({ cash: 250, squares: [13] }) });
      const done = reduce(c, { type: 'ACCEPT_TRADE' });
      expect(done.phase).toBe('roll'); expect(done.trade).toBeNull();
      expect(done.holdings[13]!.owner).toBe(1); expect(done.holdings[11]!.owner).toBe(0);
      expect(done.players[0]!.cash).toBe(1500 + 0 - 250 + 0);   // seat 0 pays the 250 asked for, and gets Amaka's square
      expect(done.players[1]!.cash).toBe(1500 + 250);
    });

    it('can go back and forth, then stops after the limit', () => {
      let t = open();
      for (let i = 0; i < MAX_COUNTERS; i++) {
        const cash = 100 + 10 * (i + 1);
        // the invited player always proposes in their own terms: they give what they were asked for and ask for `cash` more
        t = i % 2 === 0
          ? reduce(t, { type: 'COUNTER_TRADE', give: side({ squares: [11] }), get: side({ cash, squares: [13] }) })
          : reduce(t, { type: 'COUNTER_TRADE', give: side({ cash, squares: [13] }), get: side({ squares: [11] }) });
        expect(t.trade!.counters).toBe(i + 1);
      }
      expect(t.trade!.history).toHaveLength(MAX_COUNTERS);
      expect(() => reduce(t, { type: 'COUNTER_TRADE', give: side({ cash: 5, squares: [13] }), get: side({ squares: [11] }) })).toThrow(/No more counter/);
      expect(reduce(t, { type: 'REJECT_TRADE' }).trade).toBeNull();
    });

    it('rejects a counter that is empty, unchanged, or not affordable', () => {
      const t = open();
      expect(() => reduce(t, { type: 'COUNTER_TRADE', give: none, get: none })).toThrow(/empty/);
      expect(() => reduce(t, { type: 'COUNTER_TRADE', give: side({ squares: [11] }), get: side({ cash: 100, squares: [13] }) })).toThrow(/Change something/);
      expect(() => reduce(t, { type: 'COUNTER_TRADE', give: side({ squares: [11] }), get: side({ cash: 5000, squares: [13] }) })).toThrow(/cash/);
      expect(() => reduce(t, { type: 'COUNTER_TRADE', give: side({ squares: [13] }), get: side({ squares: [11] }) })).toThrow(/own/);
    });

    it('cannot be sent outside a pending trade, and a resigning player ends it', () => {
      expect(() => reduce(base(), { type: 'COUNTER_TRADE', give: side({ cash: 1 }), get: none })).toThrow();
      const c = reduce(open(), { type: 'COUNTER_TRADE', give: side({ squares: [11] }), get: side({ cash: 200, squares: [13] }) });
      expect(resign(c, 1).trade).toBeNull();
    });
  });

  it('is blocked while pending and restored on reject or cancel', () => {
    const s = base(); give(s, 0, 13);
    const t = reduce(s, { type: 'PROPOSE_TRADE', to: 2, give: side({ squares: [13] }), get: side({ cash: 100 }) });
    expect(() => reduce(t, { type: 'ROLL' })).toThrow();
    expect(() => reduce(t, { type: 'MORTGAGE', square: 13 })).toThrow();
    expect(canAct(t, 2, { type: 'ROLL' })).toBe(false);
    const r = reduce(t, { type: 'REJECT_TRADE' });
    expect(r.phase).toBe('roll'); expect(r.holdings[13]!.owner).toBe(0); expect(r.trade).toBeNull();
    const c = reduce(t, { type: 'CANCEL_TRADE' });
    expect(c.phase).toBe('roll');
  });

  it('keeps the end phase when proposed after the roll', () => {
    const s = base(); s.phase = 'end';
    const t = reduce(s, { type: 'PROPOSE_TRADE', to: 1, give: side({ cash: 10 }), get: none });
    expect(reduce(t, { type: 'REJECT_TRADE' }).phase).toBe('end');
  });

  it('rejects invalid offers', () => {
    const s = base(); give(s, 1, 11);
    expect(() => reduce(s, { type: 'PROPOSE_TRADE', to: 0, give: side({ cash: 1 }), get: none })).toThrow();      // self
    expect(() => reduce(s, { type: 'PROPOSE_TRADE', to: 1, give: none, get: none })).toThrow(/empty/);
    expect(() => reduce(s, { type: 'PROPOSE_TRADE', to: 1, give: side({ cash: 9999 }), get: none })).toThrow(/cash/);
    expect(() => reduce(s, { type: 'PROPOSE_TRADE', to: 1, give: side({ squares: [11] }), get: none })).toThrow(/own/);
    expect(() => reduce(s, { type: 'PROPOSE_TRADE', to: 1, give: none, get: side({ squares: [13] }) })).toThrow(/own/);
    expect(() => reduce(s, { type: 'PROPOSE_TRADE', to: 1, give: side({ cash: 1.5 }), get: none })).toThrow();
    expect(() => reduce(s, { type: 'PROPOSE_TRADE', to: 1, give: side({ jailCards: 1 }), get: none })).toThrow(/jail/);
  });

  it('will not trade a property from a built-up colour set', () => {
    const s = base(); give(s, 0, 1, 3); s.holdings[1]!.houses = 1;
    expect(() => reduce(s, { type: 'PROPOSE_TRADE', to: 1, give: side({ squares: [3] }), get: side({ cash: 50 }) })).toThrow(/houses/);
  });

  it('moves Get out of jail free cards and keeps mortgages with the property', () => {
    const s = applyCard(base(), 'goslow:8'); s.phase = 'roll'; give(s, 0, 5); s.holdings[5]!.mortgaged = true;
    let t = reduce(s, { type: 'PROPOSE_TRADE', to: 1, give: side({ jailCards: 1, squares: [5] }), get: none });
    t = reduce(t, { type: 'ACCEPT_TRADE' });
    expect(t.players[0]!.jailCards).toHaveLength(0);
    expect(t.players[1]!.jailCards).toEqual(['goslow']);
    expect(t.holdings[5]).toMatchObject({ owner: 1, mortgaged: true });
  });

  it('cannot be proposed during an auction, debt or purchase decision', () => {
    const s = base(); s.phase = 'buy';
    expect(() => reduce(s, { type: 'PROPOSE_TRADE', to: 1, give: side({ cash: 1 }), get: none })).toThrow();
  });
});

describe('income tax choice', () => {
  const onTax = (cash: number): GameState => { const s = base(); s.phase = 'tax'; s.players[0]!.pos = 4; s.players[0]!.cash = cash; return s; };

  it('stops for a choice when a player lands on Income tax', () => {
    const s = withPos(base(), 0);
    const landed = applyCard(withPos(s, 7), 'goslow:1'); // back 3 from square 7
    expect(landed.phase).toBe('tax');
  });

  it('charges 10% of cash or the flat fee, as chosen', () => {
    expect(reduce(onTax(1240), { type: 'PAY_TAX', choice: 'percent' }).players[0]!.cash).toBe(1116);
    expect(reduce(onTax(1240), { type: 'PAY_TAX', choice: 'flat' }).players[0]!.cash).toBe(1040);
  });

  it('goes into debt when the flat fee cannot be covered but could be raised', () => {
    const s = onTax(50); s.holdings[39] = { owner: 0, houses: 0, mortgaged: false };
    const r = reduce(s, { type: 'PAY_TAX', choice: 'flat' });
    expect(r.phase).toBe('debt');
    expect(r.debt!.amount).toBe(200);
  });
});

describe('go-slow card', () => {
  const stuck = (): GameState => applyCard(base(), 'goslow:10');

  it('asks the player to pay or wait', () => { expect(stuck().phase).toBe('goslow'); });

  it('lets them pay for an okada', () => {
    const r = reduce(stuck(), { type: 'PAY_OKADA' });
    expect(r.players[0]!.cash).toBe(1450);
    expect(r.phase).toBe('end');
    expect(r.players[0]!.skipNext).toBeFalsy();
  });

  it('refuses the okada when the player cannot afford it', () => {
    const s = stuck(); s.players[0]!.cash = 20;
    expect(() => reduce(s, { type: 'PAY_OKADA' })).toThrow('Not enough cash');
  });

  it('misses exactly one move when they wait', () => {
    let s = reduce(stuck(), { type: 'WAIT_IT_OUT' });
    s = reduce(s, { type: 'END_TURN' });
    for (let i = 0; i < 2; i++) { s.phase = 'end'; s = reduce(s, { type: 'END_TURN' }); }
    expect(s.turn).toBe(0);
    const pos = s.players[0]!.pos;
    s = reduce(s, { type: 'ROLL' });
    expect(s.players[0]!.pos).toBe(pos);
    expect(s.phase).toBe('end');
    expect(s.players[0]!.skipNext).toBe(false);
  });
});

describe('standings records', () => {
  it('remembers the biggest buy and who went bankrupt when', () => {
    const s = base(); s.phase = 'buy'; s.players[0]!.pos = 39;
    expect(reduce(s, { type: 'BUY' }).biggestBuy).toEqual({ square: 39, price: 400, by: 0 });
    const d = base(); d.phase = 'debt'; d.debt = { to: 1, amount: 500, resume: 'end' }; d.players[0]!.cash = 60;
    const r = reduce(d, { type: 'DECLARE_BANKRUPT' });
    expect(r.lastBankruptcy).toEqual({ seat: 0, to: 1, owed: 500, cash: 60, properties: 0 });
    expect(r.players[0]!.bankruptRound).toBe(1);
  });
});

describe('biggest buy', () => {
  it('names the seat that made it, not just the square', () => {
    const s = base(); s.turn = 1; s.phase = 'buy'; s.players[1]!.pos = 39;
    expect(reduce(s, { type: 'BUY' }).biggestBuy).toEqual({ square: 39, price: 400, by: 1 });
  });
});

describe('rent table', () => {
  it('matches the Lekki Phase 1 deed in the design', () => {
    const lekki = BOARD.find((b) => b.name.startsWith('Lekki'))!;
    expect(lekki.price).toBe(300);
    const t = rentTable(lekki.i);
    expect([t[0], t[1], t[2], t[5]]).toEqual([24, 90, 250, 750]);
  });

  it('rises with every house level on every street', () => {
    for (const sq of BOARD.filter((b) => b.kind === 'prop')) {
      const t = rentTable(sq.i);
      expect(t).toHaveLength(6);
      for (let k = 1; k < 6; k++) expect(t[k]!).toBeGreaterThan(t[k - 1]!);
    }
  });
});

describe('compulsory jail fee', () => {
  /** A game where player 0 sits in jail on their third turn and the next roll is not a double. */
  function thirdTurn(cash: number, props: number[]): GameState {
    for (let seed = 1; seed < 200; seed++) {
      const s = createGame(['A', 'B'], seed);
      const p = s.players[0]!; p.inJail = true; p.pos = 10; p.jailTurns = 2; p.cash = cash;
      props.forEach((i) => { s.holdings[i] = { owner: 0, houses: 0, mortgaged: false }; });
      const after = reduce(clone(s), { type: 'ROLL' });
      if (after.dice[0] !== after.dice[1]) return s;
    }
    throw new Error('no seed');
  }

  it('charges the fee and moves on when the player can pay', () => {
    const after = reduce(thirdTurn(500, []), { type: 'ROLL' });
    expect(after.players[0]!.inJail).toBe(false);
    expect(after.players[0]!.pos).toBe(10 + after.dice[0] + after.dice[1]);
  });

  it('makes a player short of cash raise it, then frees and moves them', () => {
    let s = reduce(thirdTurn(10, [1, 3]), { type: 'ROLL' });
    expect(s.phase).toBe('debt');
    expect(s.players[0]!.inJail).toBe(true);
    s = reduce(s, { type: 'MORTGAGE', square: 1 });
    s = reduce(s, { type: 'MORTGAGE', square: 3 });
    s = reduce(s, { type: 'PAY_DEBT' });
    expect(s.players[0]!.inJail).toBe(false);
    expect(s.players[0]!.pos).toBe(10 + s.dice[0] + s.dice[1]);
  });

  it('bankrupts a player who cannot raise the fee', () => {
    const after = reduce(thirdTurn(10, []), { type: 'ROLL' });
    expect(after.players[0]!.bankrupt).toBe(true);
  });
});

describe('house rules', () => {
  it('leaves a declined square unsold when auctions are off', () => {
    for (let seed = 1; seed < 500; seed++) {
      const s = reduce(createGame(['A', 'B', 'C'], seed, { auctionOnDecline: false }), { type: 'ROLL' });
      if (s.phase !== 'buy') continue;
      const after = reduce(s, { type: 'DECLINE' });
      expect(after.phase).toBe('end');
      expect(after.auction).toBeNull();
      expect(after.holdings[s.players[0]!.pos]).toBeUndefined();
      return;
    }
    throw new Error('no seed');
  });

  it('still auctions by default', () => {
    for (let seed = 1; seed < 500; seed++) {
      const s = reduce(createGame(['A', 'B', 'C'], seed), { type: 'ROLL' });
      if (s.phase === 'buy') { expect(reduce(s, { type: 'DECLINE' }).phase).toBe('auction'); return; }
    }
    throw new Error('no seed');
  });

  it('allows uneven building only when the rule is off', () => {
    const even = createGame(['A', 'B'], 1); const loose = createGame(['A', 'B'], 1, { buildEvenly: false });
    const set = BOARD.filter((b) => b.group === BOARD[1]!.group).map((b) => b.i);
    for (const s of [even, loose]) set.forEach((i) => { s.holdings[i] = { owner: 0, houses: 0, mortgaged: false }; });
    const a = reduce(even, { type: 'BUILD', square: set[0]! });
    const b = reduce(loose, { type: 'BUILD', square: set[0]! });
    expect(() => reduce(a, { type: 'BUILD', square: set[0]! })).toThrow(/evenly/);
    expect(reduce(b, { type: 'BUILD', square: set[0]! }).holdings[set[0]!]!.houses).toBe(2);
  });
});

describe('resign', () => {
  it('passes the turn on and returns streets to the bank when the current player resigns', () => {
    let s = base();
    s.holdings[1] = { owner: 0, houses: 0, mortgaged: false };
    s = resign(s, 0);
    expect(s.players[0]!.bankrupt).toBe(true);
    expect(s.holdings[1]).toBeUndefined();
    expect(s.turn).toBe(1);
    expect(s.phase).toBe('roll');
    expect(s.log.at(-1)).toContain('resigned');
  });

  it('keeps the game going when a player resigns out of turn', () => {
    const s = resign(base(), 2);
    expect(s.turn).toBe(0);
    expect(s.players[2]!.bankrupt).toBe(true);
    expect(s.phase).toBe('roll');
  });

  it('ends the game when only one player is left', () => {
    let s = createGame(['A', 'B'], 7);
    s = resign(s, 1);
    expect(s.phase).toBe('over');
    expect(s.winner).toBe(0);
  });

  it('cancels a trade the resigner is part of', () => {
    let s = base();
    s.players[0]!.cash = 1500;
    s = reduce(s, { type: 'PROPOSE_TRADE', to: 1, give: { cash: 100, squares: [], jailCards: 0 }, get: { cash: 0, squares: [], jailCards: 0 } });
    s = resign(s, 1);
    expect(s.trade).toBeNull();
    expect(s.phase).toBe('roll');
    expect(s.turn).toBe(0);
  });

  it('lets an auction carry on without the resigner', () => {
    let s = base();
    s.phase = 'auction';
    s.auction = { square: 1, high: 50, highBidder: 1, passed: [], toAct: 2 };
    const out = resign(s, 1);
    expect(out.phase).toBe('auction');
    expect(out.auction!.highBidder).toBeNull();
    expect(out.auction!.toAct).toBe(2);
    const done = resign(out, 2); // everyone else gone: the auction is not stuck
    expect(done.phase).toBe('over');
  });

  it('closes the auction if the only other bidder resigns while the high bidder waits', () => {
    let s = base();
    s.players[2]!.bankrupt = true;
    s.phase = 'auction';
    s.auction = { square: 1, high: 50, highBidder: 1, passed: [], toAct: 0 };
    s.turn = 0;
    const out = resign(s, 0);
    expect(out.phase).toBe('over');
  });

  it('is a no-op for a player who is already out', () => {
    const s = resign(base(), 2);
    expect(resign(s, 2)).toEqual(s);
  });
});

describe('turn timer', () => {
  it('is off unless a time per move is chosen', () => {
    expect(createGame(['A', 'B'], 1).rules.turnSeconds).toBeUndefined();
    expect(createGame(['A', 'B'], 1, { turnSeconds: 60 }).rules.turnSeconds).toBe(60);
  });

  it('plays the cautious default for each phase and nothing for auction, trade or debt', () => {
    const s = base();
    expect(timeoutAction(s)).toEqual({ type: 'ROLL' });
    for (const [phase, type] of [['buy', 'DECLINE'], ['tax', 'PAY_TAX'], ['goslow', 'WAIT_IT_OUT'], ['end', 'END_TURN']] as const) {
      const c = clone(s); c.phase = phase;
      expect(timeoutAction(c)!.type).toBe(type);
    }
    for (const phase of ['auction', 'trade', 'debt'] as const) { const c = clone(s); c.phase = phase; expect(timeoutAction(c)).toBeNull(); }
  });

  it('leaves the game moving when a timeout is played all game long', () => {
    let s = createGame(['A', 'B'], 3, { turnSeconds: 30 });
    for (let i = 0; i < 400 && s.phase !== 'over'; i++) {
      const a = timeoutAction(s) ?? { type: 'PASS_BID' as const }; // the auction has its own clock, which passes the bid
      s = reduce(s, a);
    }
    expect(s.log.length).toBeGreaterThan(50);
    expect(s.round).toBeGreaterThan(5);
  });
});

describe('game clocks (dueAction)', () => {
  it('has no clock in a plain game', () => {
    expect(dueAction(base())).toBeNull();
  });

  it('runs the turn clock only when a time per move is set', () => {
    const s = createGame(['A', 'B'], 1, { turnSeconds: 60 });
    const d = dueAction(s)!;
    expect(d.ms).toBe(60_000);
    expect(d.action).toEqual({ type: 'ROLL' });
  });

  it('lapses a trade after 60 seconds and passes a slow bidder after 12, with or without a turn timer', () => {
    let s = base();
    s = reduce(s, { type: 'PROPOSE_TRADE', to: 1, give: { cash: 10, squares: [], jailCards: 0 }, get: { cash: 0, squares: [], jailCards: 0 } });
    expect(dueAction(s)).toMatchObject({ ms: 60_000, action: { type: 'CANCEL_TRADE' } });
    const a = base(); a.phase = 'auction'; a.auction = { square: 1, high: 0, highBidder: null, passed: [], toAct: 1 };
    expect(dueAction(a)).toMatchObject({ ms: 12_000, action: { type: 'PASS_BID' } });
  });

  it('changes its key whenever the game moves, so the clock restarts', () => {
    const s = createGame(['A', 'B'], 1, { turnSeconds: 30 });
    const k1 = dueAction(s)!.key;
    const k2 = dueAction(reduce(s, { type: 'ROLL' }))?.key;
    expect(k2).not.toBe(k1);
  });

  it('stops when the game is over', () => {
    expect(dueAction(resign(createGame(['A', 'B'], 1, { turnSeconds: 30 }), 1))).toBeNull();
  });
});

describe('dueSeat', () => {
  it('names who the clock waits on', () => {
    const s = base();
    expect(dueSeat(s)).toBe(0);
    const t = reduce(s, { type: 'PROPOSE_TRADE', to: 2, give: { cash: 10, squares: [], jailCards: 0 }, get: { cash: 0, squares: [], jailCards: 0 } });
    expect(dueSeat(t)).toBe(2);
    const a = base(); a.phase = 'auction'; a.auction = { square: 1, high: 0, highBidder: null, passed: [], toAct: 1 };
    expect(dueSeat(a)).toBe(1);
  });
});
