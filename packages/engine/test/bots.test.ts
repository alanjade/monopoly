import { describe, expect, it } from 'vitest';
import { BOARD, botAction, createGame, playBots, reduce, waitingFor } from '../src';
import type { BotLevel, GameState } from '../src';

const give = (s: GameState, who: number, ...sq: number[]) => sq.forEach((i) => { s.holdings[i] = { owner: who, houses: 0, mortgaged: false }; });
const two = (): GameState => createGame(['Bot', 'Other'], 5);

function checkInvariants(s: GameState): void {
  for (const [k, h] of Object.entries(s.holdings)) {
    expect(BOARD[Number(k)]!.price).toBeDefined();
    expect(s.players[h.owner]).toBeDefined();
    expect(h.houses).toBeGreaterThanOrEqual(0);
    expect(h.houses).toBeLessThanOrEqual(5);
    if (h.mortgaged) expect(h.houses).toBe(0);
  }
  for (const p of s.players) {
    expect(Number.isInteger(p.cash)).toBe(true);
    expect(p.cash).toBeGreaterThanOrEqual(0);
    if (p.bankrupt) expect(Object.values(s.holdings).some((h) => s.players[h.owner] === p)).toBe(false);
  }
}

describe('bot decisions', () => {
  it('buys when it can afford the reserve and declines when it cannot', () => {
    const s = two(); s.phase = 'buy'; s.players[0]!.pos = 31; // Lekki, ₦300
    s.players[0]!.cash = 1000;
    expect(botAction(s, 0, 'balanced')).toEqual({ type: 'BUY' });
    s.players[0]!.cash = 400;
    expect(botAction(s, 0, 'cautious')).toEqual({ type: 'DECLINE' });
    expect(botAction(s, 0, 'aggressive')).toEqual({ type: 'BUY' });
  });

  it('ignores its reserve to complete a colour set', () => {
    const s = two(); s.phase = 'buy'; s.players[0]!.pos = 3; s.players[0]!.cash = 80; give(s, 0, 1);
    expect(botAction(s, 0, 'cautious')).toEqual({ type: 'BUY' });
  });

  it('only moves when it is its turn to act', () => {
    const s = two();
    expect(botAction(s, 1, 'balanced')).toBeNull();
    expect(botAction(s, 0, 'balanced')).toEqual({ type: 'ROLL' });
    expect(waitingFor(s)).toBe(0);
  });

  it('bids more aggressively than cautiously and stops at its limit', () => {
    let s = createGame(['A', 'B'], 1); s.phase = 'auction';
    s.auction = { square: 31, high: 330, highBidder: 1, passed: [], toAct: 0 };
    expect(botAction(s, 0, 'cautious')!.type).toBe('PASS_BID');          // limit 0.8 x 300 = 240
    expect(botAction(s, 0, 'aggressive')!.type).toBe('BID');             // limit 420
    s.auction.high = 500;
    expect(botAction(s, 0, 'aggressive')!.type).toBe('PASS_BID');
  });

  it('uses a jail card before anything else', () => {
    const s = two(); s.players[0]!.inJail = true; s.players[0]!.jailCards = ['goslow'];
    expect(botAction(s, 0, 'cautious')).toEqual({ type: 'USE_JAIL_CARD' });
  });

  it('builds on a full set only above its cash reserve, one level at a time', () => {
    const s = two(); s.phase = 'end'; give(s, 0, 16, 18, 19);
    s.players[0]!.cash = 2000;
    expect(botAction(s, 0, 'balanced')).toMatchObject({ type: 'BUILD' });
    s.players[0]!.cash = 350;
    expect(botAction(s, 0, 'balanced')).toEqual({ type: 'END_TURN' });
  });

  it('builds past its house cap once it is rich, so games can end', () => {
    const s = two(); s.phase = 'end'; give(s, 0, 16, 18, 19);
    for (const i of [16, 18, 19]) s.holdings[i]!.houses = 1;       // cautious cap is 3 houses
    s.players[0]!.cash = 1500;
    expect(botAction(s, 0, 'cautious')).toEqual({ type: 'END_TURN' });
    s.players[0]!.cash = 2500;
    expect(botAction(s, 0, 'cautious')).toMatchObject({ type: 'BUILD' });
  });

  it('raises cash in a debt by mortgaging, then pays, or declares bankruptcy when nothing is left', () => {
    const s = two(); s.phase = 'debt'; s.debt = { to: 1, amount: 100, resume: 'end' }; give(s, 0, 1);
    s.players[0]!.cash = 10;
    expect(botAction(s, 0, 'balanced')).toEqual({ type: 'MORTGAGE', square: 1 });
    s.players[0]!.cash = 120;
    expect(botAction(s, 0, 'balanced')).toEqual({ type: 'PAY_DEBT' });
    s.holdings = {}; s.players[0]!.cash = 0;
    expect(botAction(s, 0, 'balanced')).toEqual({ type: 'DECLARE_BANKRUPT' });
  });

  it('rejects a lowball offer for the square that completes the other player\u2019s set, and accepts a generous one', () => {
    const s = two(); give(s, 0, 14); give(s, 1, 11, 13);       // giving Ikeja would hand player 1 the whole pink set
    s.phase = 'trade';
    const offer = (cash: number) => ({ from: 1, to: 0, give: { cash, squares: [] as number[], jailCards: 0 }, get: { cash: 0, squares: [14], jailCards: 0 }, resume: 'roll' as const });
    s.trade = offer(100);                                      // nowhere near: no point haggling
    expect(botAction(s, 0, 'balanced')).toEqual({ type: 'REJECT_TRADE' });
    s.trade = offer(700);
    expect(botAction(s, 0, 'balanced')).toEqual({ type: 'ACCEPT_TRADE' });
    expect(botAction(s, 0, 'cautious')).toEqual({ type: 'ACCEPT_TRADE' });
  });

  it('counters a close offer by asking for the missing cash, and takes back cash it was going to give', () => {
    const s = two(); give(s, 0, 14); give(s, 1, 11, 13); s.phase = 'trade';
    const offer = (cash: number) => ({ from: 1, to: 0, give: { cash, squares: [] as number[], jailCards: 0 }, get: { cash: 0, squares: [14], jailCards: 0 }, resume: 'roll' as const });
    s.trade = offer(400);                                      // below the ~3x it values a set-completing square at, but close
    const a = botAction(s, 0, 'balanced');
    expect(a).toMatchObject({ type: 'COUNTER_TRADE', give: { squares: [14] } });
    const cash = (a as Extract<typeof a, { type: 'COUNTER_TRADE' }>).get.cash;
    expect(cash).toBeGreaterThan(400); expect(cash % 10).toBe(0);
    const countered = reduce(s, a!);
    expect(countered.trade).toMatchObject({ from: 0, to: 1, counters: 1 });
    expect(botAction(countered, 0, 'balanced')).toBeNull();    // the first proposer now answers, not the bot
    expect(['ACCEPT_TRADE', 'REJECT_TRADE', 'COUNTER_TRADE']).toContain(botAction(countered, 1, 'balanced')!.type); // a bot on the other side answers it

    // A bot that was going to pay cash asks to pay less instead.
    const t = two(); give(t, 0, 6); give(t, 1, 8); t.phase = 'trade';
    t.trade = { from: 1, to: 0, give: { cash: 0, squares: [8], jailCards: 0 }, get: { cash: 100, squares: [6], jailCards: 0 }, resume: 'roll' };
    const b = botAction(t, 0, 'cautious');
    if (b?.type === 'COUNTER_TRADE') { expect(b.give.cash).toBeLessThan(100); expect(b.give.squares).toEqual([6]); }
  });

  it('stops haggling after two counters of its own', () => {
    const s = two(); give(s, 0, 14); give(s, 1, 11, 13); s.phase = 'trade';
    s.trade = { from: 1, to: 0, give: { cash: 400, squares: [], jailCards: 0 }, get: { cash: 0, squares: [14], jailCards: 0 }, resume: 'roll', counters: 2 };
    expect(botAction(s, 0, 'balanced')).toEqual({ type: 'REJECT_TRADE' });
  });

  it('accepts a free gift and a fair swap of unrelated squares', () => {
    const s = two(); give(s, 0, 6); give(s, 1, 8); s.phase = 'trade';
    s.trade = { from: 1, to: 0, give: { cash: 50, squares: [], jailCards: 0 }, get: { cash: 0, squares: [], jailCards: 0 }, resume: 'roll' };
    expect(botAction(s, 0, 'cautious')).toEqual({ type: 'ACCEPT_TRADE' });
    s.trade = { from: 1, to: 0, give: { cash: 0, squares: [8], jailCards: 0 }, get: { cash: 0, squares: [6], jailCards: 0 }, resume: 'roll' };
    expect(botAction(s, 0, 'balanced')).toEqual({ type: 'ACCEPT_TRADE' });
  });

  it('proposes a set-completing trade once per round, and not before round 4', () => {
    const s = two(); give(s, 0, 1); give(s, 1, 3); s.players[0]!.cash = 2000;
    expect(botAction(s, 0, 'balanced')).toEqual({ type: 'ROLL' });          // round 1: too early
    s.round = 5;
    const a = botAction(s, 0, 'balanced');
    expect(a).toMatchObject({ type: 'PROPOSE_TRADE', to: 1, get: { squares: [3] } });
    const t = reduce(s, a!);
    const back = reduce(t, { type: 'REJECT_TRADE' });
    expect(botAction(back, 0, 'balanced')).toEqual({ type: 'ROLL' });       // already asked this round
  });

  describe('negotiating', () => {
    const LEVELS: BotLevel[] = ['cautious', 'balanced', 'aggressive'];
    const RANGE: Record<BotLevel, [number, number]> = { cautious: [2.5, 3.4], balanced: [2.9, 3.7], aggressive: [3.2, 3.9] };
    // Seat 0 holds Brown 1; seat 1 holds Brown 3 (₦60), the square that completes the set.
    const asking = (): GameState => { const s = two(); give(s, 0, 1); give(s, 1, 3); s.players[0]!.cash = 5000; s.round = 5; return s; };
    const price = BOARD[3]!.price!;

    it('opens at a different amount each time, inside its own level\u2019s range, and the same state always gives the same offer', () => {
      for (const level of LEVELS) {
        const amounts = new Set<number>();
        for (let rng = 1; rng <= 60; rng++) {
          const s = asking(); s.rng = rng * 7919;
          const a = botAction(s, 0, level);
          expect(a).toMatchObject({ type: 'PROPOSE_TRADE', to: 1, get: { squares: [3] } });
          const cash = (a as Extract<typeof a, { type: 'PROPOSE_TRADE' }>).give.cash;
          expect(cash % 10).toBe(0);
          expect(cash).toBeGreaterThanOrEqual(Math.floor(price * RANGE[level][0]));
          expect(cash).toBeLessThanOrEqual(Math.ceil((price * RANGE[level][1]) / 10) * 10);
          expect(botAction(s, 0, level)).toEqual(a);           // asking again changes nothing
          amounts.add(cash);
        }
        expect(amounts.size, level).toBeGreaterThanOrEqual(4);
      }
    });

    it('cautious bots open lower than aggressive ones on average', () => {
      const mean = (level: BotLevel) => { let sum = 0; for (let rng = 1; rng <= 80; rng++) { const s = asking(); s.rng = rng * 104729; sum += (botAction(s, 0, level) as { give: { cash: number } }).give.cash; } return sum / 80; };
      expect(mean('cautious')).toBeLessThan(mean('balanced'));
      expect(mean('balanced')).toBeLessThan(mean('aggressive'));
    });

    // Seat 0 is asked to give Brown 14 (completes seat 1's set), so it wants 3 x price for it.
    const OFFER = 250;                                   // a real gap to haggle over (the bot wants about 420)
    const lowball = (counters?: number, rng = 1): GameState => {
      const s = two(); give(s, 0, 14); give(s, 1, 11, 13); s.phase = 'trade'; s.rng = rng;
      s.trade = { from: 1, to: 0, give: { cash: OFFER, squares: [], jailCards: 0 }, get: { cash: 0, squares: [14], jailCards: 0 }, resume: 'roll', ...(counters === undefined ? {} : { counters }) };
      return s;
    };
    const wanted = Math.ceil((3 * BOARD[14]!.price!) / 10) * 10;
    const askOf = (s: GameState) => { const a = botAction(s, 0, 'balanced'); expect(a).toMatchObject({ type: 'COUNTER_TRADE' }); return (a as Extract<typeof a, { type: 'COUNTER_TRADE' }>).get.cash; };

    it('the first counter asks for more than the bare minimum, by a different amount each time, and never more than 50% of the gap on top', () => {
      const asks = new Set<number>();
      for (let rng = 1; rng <= 60; rng++) {
        const ask = askOf(lowball(undefined, rng * 31337));
        expect(ask).toBeGreaterThanOrEqual(wanted);
        expect(ask).toBeLessThanOrEqual(OFFER + Math.ceil(((wanted - OFFER) * 1.5) / 10) * 10);
        asks.add(ask);
      }
      expect(asks.size).toBeGreaterThanOrEqual(4);
      expect([...asks].some((a) => a > wanted)).toBe(true);
    });

    it('the next counter asks for exactly what is missing, so two bots settle', () => {
      for (let rng = 1; rng <= 20; rng++) expect(askOf(lowball(1, rng * 31337))).toBe(wanted);
    });

    it('a bot that has made an offer will pay up to the top of its range when countered, and not beyond', () => {
      const s = two(); give(s, 0, 1); give(s, 1, 3); s.phase = 'trade';
      const counter = (cash: number) => { s.trade = { from: 1, to: 0, give: { cash: 0, squares: [3], jailCards: 0 }, get: { cash, squares: [], jailCards: 0 }, resume: 'roll' }; return botAction(s, 0, 'balanced'); };
      expect(counter(Math.floor((price * 3.9) / 10) * 10)).toEqual({ type: 'ACCEPT_TRADE' });
      expect(counter(Math.ceil((price * 4.4) / 10) * 10)?.type).not.toBe('ACCEPT_TRADE');
    });

    it('bots of every level settle with each other: a set-completing proposal ends in a deal far more often than not', () => {
      let deals = 0, tries = 0;
      for (const a of LEVELS) for (const b of LEVELS) for (let rng = 1; rng <= 25; rng++) {
        let s = two(); give(s, 0, 1); give(s, 1, 3); s.players[0]!.cash = 5000; s.round = 5; s.rng = rng * 6007;
        const levels = [a, b];
        const before = s.holdings[3]!.owner;
        s = reduce(s, botAction(s, 0, a)!);
        for (let n = 0; n < 6 && s.phase === 'trade'; n++) s = reduce(s, botAction(s, waitingFor(s), levels[waitingFor(s)]!)!);
        tries++; if (s.holdings[3]!.owner !== before) deals++;
      }
      expect(deals / tries).toBeGreaterThan(0.8);
    });
  });

  it('a bankrupt player on their own turn just ends it', () => {
    const s = two(); s.players[0]!.bankrupt = true; s.phase = 'end';
    expect(botAction(s, 0, 'balanced')).toEqual({ type: 'END_TURN' });
  });
});

describe('bot-only games', () => {
  const levels: BotLevel[] = ['cautious', 'balanced', 'aggressive', 'balanced'];

  it('run to a winner without throwing, across seeds and rule options', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const s0 = createGame(['A', 'B', 'C', 'D'], seed, { jackpot: seed % 2 === 0 });
      const { state, actions } = playBots(s0, { 0: levels[0]!, 1: levels[1]!, 2: levels[2]!, 3: levels[3]! }, 6000);
      expect(state.phase).toBe('over');
      expect(state.winner).not.toBeNull();
      expect(state.players.filter((p) => !p.bankrupt)).toHaveLength(1);
      expect(actions.length).toBeGreaterThan(50);
      checkInvariants(state);
    }
  });

  it('is deterministic for a seed', () => {
    const run = () => playBots(createGame(['A', 'B', 'C'], 9), { 0: 'balanced', 1: 'balanced', 2: 'balanced' }, 6000).state;
    expect(run()).toEqual(run());
  });

  it('stops when a human is needed and resumes after they act', () => {
    for (let seed = 1; seed < 80; seed++) {
      let s = createGame(['Human', 'Bot'], seed);
      expect(playBots(s, { 1: 'balanced' }).actions).toHaveLength(0);   // the human rolls first
      s = reduce(s, { type: 'ROLL' });
      if (s.phase === 'buy') s = reduce(s, { type: 'BUY' });
      if (s.phase !== 'end' || s.lastRollDouble) continue;
      s = reduce(s, { type: 'END_TURN' });
      const r = playBots(s, { 1: 'balanced' });
      expect(r.actions.length).toBeGreaterThan(0);
      expect(r.actions[0]).toEqual({ type: 'ROLL' });
      expect(waitingFor(r.state)).toBe(0);                              // back to the human
      return;
    }
    throw new Error('no suitable seed');
  });
});
