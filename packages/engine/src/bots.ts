import { BOARD, HOUSE_COST, INCOME_TAX_INDEX, MAX_HOUSES, incomeTaxShare, groupMembers, unmortgageCost } from './board';
import { MAX_COUNTERS, actingPlayer, reduce, stuckFee } from './engine';
import { nextRandom } from './rng';
import type { Action, GameState, Trade, TradeSide } from './types';

/** The three levels offered on the Bot difficulty screen. */
export type BotLevel = 'cautious' | 'balanced' | 'aggressive';

interface Style {
  buyReserve: number;      // cash to keep after buying a normal property
  bidFactor: number;       // max bid as a multiple of price
  buildReserve: number;    // cash to keep after building
  houseCap: number;        // most houses the bot will own in total, until it is rich
  unmortgageReserve: number;
  payJailAbove: number | null; // pay the fee to leave jail when cash is above this (null = always roll)
  tradeThreshold: number;  // accept when value received >= value given * threshold
  setOpen: readonly [number, number]; // opening offer for a square that completes its set, as a multiple of the price (somewhere in this range)
  setReach: number;        // the most it will pay for such a square, as a multiple of the price. Every level keeps this above what the strictest bot (cautious: 3 x 1.2 = 3.6) asks for such a square, so two bots can always close a deal
}

const STYLES: Record<BotLevel, Style> = {
  cautious:   { buyReserve: 300, bidFactor: 0.8, buildReserve: 600, houseCap: 3,   unmortgageReserve: 400, payJailAbove: null, tradeThreshold: 1.2, setOpen: [2.5, 3.4], setReach: 3.8 },
  balanced:   { buyReserve: 150, bidFactor: 1.0, buildReserve: 300, houseCap: 10,  unmortgageReserve: 300, payJailAbove: 600,  tradeThreshold: 1.0, setOpen: [2.9, 3.7], setReach: 3.9 },
  aggressive: { buyReserve: 0,   bidFactor: 1.4, buildReserve: 100, houseCap: 100, unmortgageReserve: 200, payJailAbove: 300,  tradeThreshold: 0.9, setOpen: [3.2, 3.9], setReach: 4.0 },
};

/** Above this much cash a bot ignores its house cap, or rich bots would hoard forever and the game never end. */
const RICH = 2000;

const BUILD_ORDER = ['orange', 'red', 'pink', 'yellow', 'lblue', 'green', 'blue', 'brown'];

const price = (sq: number): number => BOARD[sq]!.price ?? 0;
const owner = (s: GameState, sq: number): number | undefined => s.holdings[sq]?.owner;

/**
 * A repeatable pseudo-random number in [0, 1) for this moment of the game, so bots do not make the same offer every time.
 * It depends only on the game state and the keys, so asking twice gives the same answer and a phone, the room server and a
 * replay all agree.
 */
function jitter(s: GameState, ...keys: number[]): number {
  let h = s.rng | 0;
  for (const k of keys) h = Math.imul(h ^ (k | 0), 0x9e3779b1) ^ (h >>> 15);
  return nextRandom(h)[0];
}

/** Would owning `sq` give `seat` the whole colour set? */
function completesSet(s: GameState, seat: number, sq: number): boolean {
  const g = BOARD[sq]!.group;
  if (!g) return false;
  return groupMembers(g).every((i) => i === sq || owner(s, i) === seat);
}

/** Does buying `sq` stop someone else from getting a set (they own every other square of it)? */
function deniesSet(s: GameState, seat: number, sq: number): boolean {
  const g = BOARD[sq]!.group;
  if (!g) return false;
  const others = groupMembers(g).filter((i) => i !== sq).map((i) => owner(s, i));
  return others.length > 0 && others[0] !== undefined && others[0] !== seat && others.every((o) => o === others[0]);
}

/** How much a bot values getting `sq`. */
function worth(s: GameState, seat: number, sq: number): number {
  let v = price(sq);
  if (completesSet(s, seat, sq)) v *= 2;
  else if (deniesSet(s, seat, sq)) v *= 1.5;
  return v;
}

/**
 * Value of what a bot receives (`side` goes to `seat`). A square that completes one of its own sets is worth up to its
 * `setReach` times the price in cash, the same ceiling its own offers stay under, so it can be haggled with.
 */
function valueIn(s: GameState, seat: number, side: TradeSide, st: Style): number {
  const square = (sq: number): number => (completesSet(s, seat, sq) ? Math.max(worth(s, seat, sq), price(sq) * st.setReach * st.tradeThreshold) : worth(s, seat, sq));
  return side.cash + side.jailCards * 50 + side.squares.reduce((a, sq) => a + square(sq), 0);
}

/** Value of what a bot gives up. Handing the other player a full set is very costly. */
function valueOut(s: GameState, seat: number, other: number, side: TradeSide): number {
  let v = side.cash + side.jailCards * 50;
  for (const sq of side.squares) {
    const mult = completesSet(s, other, sq) ? 3 : 1;
    const g = BOARD[sq]!.group;
    const breaksOwnSet = g ? groupMembers(g).every((i) => owner(s, i) === seat) : false;
    v += price(sq) * mult * (breaksOwnSet ? 2 : 1);
  }
  return v;
}

/** A bot only haggles twice in one negotiation, and only when the offer is at least this share of what it wants. */
const BOT_COUNTERS = 2;
const COUNTER_FLOOR = 0.5;

function respondToTrade(s: GameState, seat: number, t: Trade, st: Style): Action {
  const gain = valueIn(s, seat, t.give, st);              // what the proposer gives the bot
  const loss = valueOut(s, seat, t.from, t.get);      // what the bot gives the proposer
  const need = loss * st.tradeThreshold;
  if (gain >= need && gain > 0) return { type: 'ACCEPT_TRADE' };
  return counterTrade(s, seat, t, gain, need) ?? { type: 'REJECT_TRADE' };
}

/**
 * Haggle instead of walking away when the offer is close: ask the proposer for the missing cash, or take back some
 * of the cash the bot was going to hand over. Cash counts one for one, so the new offer clears the bot's own bar.
 * The first counter asks for more than the bare minimum (15 to 50% on top of the gap, a different amount each time);
 * the one after it asks for exactly what is missing and no more, like someone who has made their point, so two bots
 * always settle instead of passing the same demand back and forth.
 */
function counterTrade(s: GameState, seat: number, t: Trade, gain: number, need: number): Action | null {
  const used = t.counters ?? 0;
  if (used >= BOT_COUNTERS || used >= MAX_COUNTERS) return null;
  if (gain < need * COUNTER_FLOOR) return null;
  const gap = need - gain;
  if (gap <= 0) return null;
  const min = Math.ceil(gap / 10) * 10;
  const room = used === 0 ? 0.15 + 0.35 * jitter(s, s.round, seat, t.from, 1) : 0;
  const ask = Math.ceil((gap * (1 + room)) / 10) * 10;
  if (t.get.cash >= min) return { type: 'COUNTER_TRADE', give: { ...t.get, cash: t.get.cash - Math.min(ask, t.get.cash) }, get: t.give };
  const spare = s.players[t.from]!.cash - t.give.cash;
  if (spare >= min) return { type: 'COUNTER_TRADE', give: t.get, get: { ...t.give, cash: t.give.cash + Math.min(ask, spare) } };
  return null;
}

function ownedSquares(s: GameState, seat: number): number[] {
  return Object.keys(s.holdings).map(Number).filter((i) => s.holdings[i]!.owner === seat);
}
const hasHouses = (s: GameState, sq: number): boolean => {
  const g = BOARD[sq]!.group;
  return !!g && groupMembers(g).some((i) => (s.holdings[i]?.houses ?? 0) > 0);
};

/** Pick the next step toward raising `need` cash: mortgage plain properties first, then sell houses. */
function raiseCash(s: GameState, seat: number): Action | null {
  const mortgageable = ownedSquares(s, seat)
    .filter((i) => !s.holdings[i]!.mortgaged && !hasHouses(s, i))
    .sort((a, b) => price(a) - price(b));
  if (mortgageable.length) return { type: 'MORTGAGE', square: mortgageable[0]! };
  const built = ownedSquares(s, seat).filter((i) => s.holdings[i]!.houses > 0);
  if (!built.length) return null;
  const mostHouses = Math.max(...built.map((i) => s.holdings[i]!.houses));
  return { type: 'SELL_HOUSE', square: built.find((i) => s.holdings[i]!.houses === mostHouses)! };
}

function tryBuild(s: GameState, seat: number, st: Style): Action | null {
  const me = s.players[seat]!;
  const total = ownedSquares(s, seat).reduce((a, i) => a + s.holdings[i]!.houses, 0);
  if (total >= st.houseCap && me.cash < RICH) return null;
  for (const g of BUILD_ORDER) {
    const members = groupMembers(g);
    if (!members.every((i) => owner(s, i) === seat && !s.holdings[i]!.mortgaged)) continue;
    const cost = HOUSE_COST[g]!;
    if (me.cash - cost < st.buildReserve) continue;
    const levels = members.map((i) => s.holdings[i]!.houses);
    const min = Math.min(...levels);
    if (min >= MAX_HOUSES) continue;
    return { type: 'BUILD', square: members[levels.indexOf(min)]! };
  }
  return null;
}

function bid(s: GameState, seat: number, st: Style): Action {
  const a = s.auction!; const me = s.players[seat]!;
  const sq = a.square;
  const reserve = st.buyReserve / 3;
  const max = Math.min(Math.floor(worth(s, seat, sq) * st.bidFactor), me.cash - reserve);
  const step = Math.max(10, Math.round((price(sq) * 0.05) / 10) * 10);
  const next = a.high === 0 ? Math.min(max, Math.max(10, Math.round((price(sq) * 0.3) / 10) * 10)) : a.high + step;
  if (next > a.high && next <= max && next <= me.cash) return { type: 'BID', amount: next };
  if (a.high < max && max > a.high && max <= me.cash) return { type: 'BID', amount: max }; // last small raise up to the limit
  return { type: 'PASS_BID' };
}

/**
 * Offer cash for a square that would complete one of the bot's colour sets. Only one offer per round, and only
 * after the opening buy-up. The offer is a different share of the price each time, inside the bot's own range
 * (`setOpen`), so it leaves room to haggle up to `setReach`: cautious bots open low, aggressive ones open high.
 */
function proposeTrade(s: GameState, seat: number, st: Style): Action | null {
  const me = s.players[seat]!;
  if (s.round < 4 || s.lastProposalRound[seat] === s.round) return null;
  const wanted = Object.keys(s.holdings).map(Number)
    .filter((sq) => {
      const h = s.holdings[sq]!;
      return h.owner !== seat && !s.players[h.owner]!.bankrupt && !h.mortgaged && completesSet(s, seat, sq) && !hasHouses(s, sq);
    })
    .sort((a, b) => price(a) - price(b))[0];
  if (wanted === undefined) return null;
  const [lo, hi] = st.setOpen;
  const share = lo + (hi - lo) * jitter(s, s.round, seat, wanted);
  const afford = Math.floor((me.cash - st.buyReserve) / 10) * 10;
  const cash = Math.min(Math.ceil((price(wanted) * share) / 10) * 10, afford);
  if (cash < Math.ceil((price(wanted) * lo) / 10) * 10) return null;
  return { type: 'PROPOSE_TRADE', to: s.holdings[wanted]!.owner, give: { cash, squares: [], jailCards: 0 }, get: { cash: 0, squares: [wanted], jailCards: 0 } };
}

/** Who the game is waiting on (differs from the turn player in auctions and trades). */
export function waitingFor(s: GameState): number {
  return s.phase === 'trade' && s.trade ? s.trade.to : actingPlayer(s);
}

/** The next action a bot at `seat` would take, or null if it isn't that seat's move. */
export function botAction(s: GameState, seat: number, level: BotLevel): Action | null {
  if (s.phase === 'over' || waitingFor(s) !== seat) return null;
  if (s.players[seat]!.bankrupt) return s.phase === 'end' ? { type: 'END_TURN' } : null; // bankrupt on their own turn: just pass it on
  const st = STYLES[level]; const me = s.players[seat]!;
  switch (s.phase) {
    case 'trade': return respondToTrade(s, seat, s.trade!, st);
    case 'auction': return bid(s, seat, st);
    case 'debt': {
      if (me.cash >= s.debt!.amount) return { type: 'PAY_DEBT' };
      return raiseCash(s, seat) ?? { type: 'DECLARE_BANKRUPT' };
    }
    case 'buy': {
      const sq = me.pos;
      const reserve = completesSet(s, seat, sq) ? 0 : st.buyReserve;
      return me.cash - price(sq) >= reserve ? { type: 'BUY' } : { type: 'DECLINE' };
    }
    case 'tax': return { type: 'PAY_TAX', choice: incomeTaxShare(me.cash) <= BOARD[INCOME_TAX_INDEX]!.amount! ? 'percent' : 'flat' };
    case 'goslow': return me.cash - stuckFee(s) >= st.buyReserve ? { type: 'PAY_OKADA' } : { type: 'WAIT_IT_OUT' };
    case 'roll':
      if (me.inJail) {
        if (me.jailCards.length) return { type: 'USE_JAIL_CARD' };
        if (st.payJailAbove !== null && me.cash > st.payJailAbove && s.round < 25) return { type: 'PAY_JAIL' };
      }
      return proposeTrade(s, seat, st) ?? { type: 'ROLL' };
    case 'end': {
      const mortgaged = ownedSquares(s, seat).filter((i) => s.holdings[i]!.mortgaged)
        .sort((a, b) => price(b) - price(a));
      const un = mortgaged.find((i) => me.cash - unmortgageCost(price(i)) >= st.unmortgageReserve);
      if (un !== undefined) return { type: 'UNMORTGAGE', square: un };
      return tryBuild(s, seat, st) ?? { type: 'END_TURN' };
    }
  }
}

/** Safe fallback if a bot ever proposes something illegal, so a game can never get stuck. */
function fallback(s: GameState): Action {
  switch (s.phase) {
    case 'roll': return { type: 'ROLL' };
    case 'buy': return { type: 'DECLINE' };
    case 'tax': return { type: 'PAY_TAX', choice: 'percent' };
    case 'goslow': return { type: 'WAIT_IT_OUT' };
    case 'auction': return { type: 'PASS_BID' };
    case 'debt': return { type: 'DECLARE_BANKRUPT' };
    case 'trade': return { type: 'REJECT_TRADE' };
    default: return { type: 'END_TURN' };
  }
}

/**
 * Let bots play until a human is needed or the game ends.
 * `bots` maps seat number to level. Returns the new state and the actions taken (so a UI can animate them).
 */
export function playBots(state: GameState, bots: Record<number, BotLevel>, maxSteps = 500): { state: GameState; actions: Action[] } {
  let s = state; const actions: Action[] = [];
  for (let n = 0; n < maxSteps; n++) {
    const seat = waitingFor(s);
    const level = bots[seat];
    if (s.phase === 'over' || level === undefined) break;
    let a = botAction(s, seat, level);
    if (!a) break;
    let next: GameState;
    try { next = reduce(s, a); } catch { a = fallback(s); next = reduce(s, a); }
    s = next; actions.push(a);
  }
  return { state: s, actions };
}
