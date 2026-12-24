import { BOARD, GO_SALARY, GOTOJAIL_INDEX, HOUSE_COST, JAIL_FEE, JAIL_INDEX, MAX_HOUSES, INCOME_TAX_INDEX, incomeTaxShare, groupMembers, mortgageValue, unmortgageCost } from './board';
import { CARD_BY_ID, deckIds } from './cards';
import type { Card, DeckName } from './cards';
import { nextRandom, rollDie } from './rng';
import type { Action, GameState, Phase, Player, Trade, TradeSide } from './types';

function shuffle<T>(items: T[], rng: number): [T[], number] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const [v, next] = nextRandom(rng); rng = next;
    const j = Math.floor(v * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return [a, rng];
}

/** State is plain JSON, so a JSON clone is safe and works in every runtime (no DOM or Node typings needed). */
export const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));

const cur = (s: GameState): Player => s.players[s.turn]!;

export interface GameOptions { startCash?: number; jackpot?: boolean; auctionOnDecline?: boolean; buildEvenly?: boolean; turnSeconds?: number }

export function createGame(names: string[], seed: number, opts: GameOptions = {}): GameState {
  if (names.length < 2 || names.length > 6) throw new Error('2 to 6 players');
  let rng = seed | 0;
  let owambe: string[]; let goslow: string[];
  [owambe, rng] = shuffle(deckIds('owambe'), rng);
  [goslow, rng] = shuffle(deckIds('goslow'), rng);
  return {
    players: names.map((name, n) => ({ id: `p${n}`, name, cash: opts.startCash ?? 1500, pos: 0, inJail: false, jailTurns: 0, bankrupt: false, jailCards: [] })),
    holdings: {}, turn: 0, phase: 'roll', dice: [1, 1], doublesInRow: 0, lastRollDouble: false,
    rng, round: 1, log: [], winner: null, auction: null, debt: null, trade: null, lastProposalRound: names.map(() => 0),
    rules: { jackpot: opts.jackpot ?? false, auctionOnDecline: opts.auctionOnDecline ?? true, buildEvenly: opts.buildEvenly ?? true, ...(opts.turnSeconds ? { turnSeconds: opts.turnSeconds } : {}) }, jackpot: 0,
    decks: { owambe: { draw: owambe, discard: [] }, goslow: { draw: goslow, discard: [] } }, lastCard: null,
  };
}

/**
 * What to play for a player who ran out of time on their move: the cautious choice for each decision
 * (roll, decline to buy, pay the percentage tax, wait out the go-slow, end the turn). Null for phases that
 * have their own clocks (auction, trade) or where giving up would be too harsh (debt).
 */
export function timeoutAction(s: GameState): Action | null {
  switch (s.phase) {
    case 'roll': return { type: 'ROLL' };
    case 'buy': return { type: 'DECLINE' };
    case 'tax': return { type: 'PAY_TAX', choice: 'percent' };
    case 'goslow': return { type: 'WAIT_IT_OUT' };
    case 'end': return { type: 'END_TURN' };
    default: return null;
  }
}

/** Whose input the game is waiting for. The server must check the socket's seat against this. */
export function actingPlayer(s: GameState): number {
  return s.phase === 'auction' && s.auction ? s.auction.toAct : s.turn;
}

/**
 * Whether `seat` may send `action` right now. Trades are the one case where two seats are involved:
 * only the invited player can accept or reject, and only the proposer can cancel.
 */
export function canAct(s: GameState, seat: number, action: Action): boolean {
  if (s.phase === 'trade' && s.trade) {
    if (action.type === 'ACCEPT_TRADE' || action.type === 'REJECT_TRADE' || action.type === 'COUNTER_TRADE') return seat === s.trade.to;
    if (action.type === 'CANCEL_TRADE') return seat === s.trade.from;
    return false;
  }
  return seat === actingPlayer(s);
}

const groupOf = (sq: number): string | undefined => BOARD[sq]!.group;
const ownedInGroup = (s: GameState, owner: number, group: string): number =>
  groupMembers(group).filter((i) => s.holdings[i]?.owner === owner).length;
const hasFullSet = (s: GameState, owner: number, group: string): boolean =>
  ownedInGroup(s, owner, group) === groupMembers(group).length;

// Rent as a share of the street price, by house level: [unbuilt, 1, 2, 3, 4 houses, hotel].
// Taken from the Lekki Phase 1 deed in the design (₦300: ₦24, ₦90, ₦250, then ₦450 and ₦625 for 3 and 4 houses, ₦750 hotel).
// An unbuilt street charges double when its owner holds the whole colour set.
const RENT_SHARE = [0.08, 0.3, 250 / 300, 1.5, 625 / 300, 2.5];

/** Rent on a street by house level: [unbuilt, 1, 2, 3, 4 houses, hotel]. */
export function rentTable(square: number): number[] {
  const price = BOARD[square]!.price ?? 0;
  return RENT_SHARE.map((f) => Math.round(price * f));
}

export function rentFor(s: GameState, square: number, diceTotal: number): number {
  const sq = BOARD[square]!;
  const h = s.holdings[square];
  if (!h || h.mortgaged) return 0;
  if (sq.kind === 'station') {
    const n = BOARD.filter((b) => b.kind === 'station' && s.holdings[b.i]?.owner === h.owner && !s.holdings[b.i]!.mortgaged).length;
    return 25 * 2 ** (n - 1);
  }
  if (sq.kind === 'utility') {
    const n = BOARD.filter((b) => b.kind === 'utility' && s.holdings[b.i]?.owner === h.owner && !s.holdings[b.i]!.mortgaged).length;
    return (n === 2 ? 10 : 4) * diceTotal;
  }
  const table = rentTable(square);
  const base = table[0]!;
  if (h.houses > 0) return table[h.houses]!;
  return sq.group && hasFullSet(s, h.owner, sq.group) ? base * 2 : base;
}

function checkWinner(s: GameState): void {
  const alive = s.players.map((p, i) => ({ p, i })).filter((x) => !x.p.bankrupt);
  if (alive.length === 1) { s.winner = alive[0]!.i; s.phase = 'over'; s.log.push(`${alive[0]!.p.name} wins`); }
}

/** Money paid to the bank; with the jackpot rule on it feeds the Free Parking pot instead of vanishing. */
function toBank(s: GameState, amount: number): void { if (s.rules.jackpot) s.jackpot += amount; }

function bankrupt(s: GameState, from: number, to: number | null, owed: number): void {
  const p = s.players[from]!;
  // Standings count rent that actually changed hands, so take back what this player could not pay.
  if (to !== null) { const o = s.players[to]!; o.rentCollected = Math.max(0, (o.rentCollected ?? 0) - Math.max(0, owed - p.cash)); }
  s.lastBankruptcy = { seat: from, to, owed, cash: p.cash, properties: Object.values(s.holdings).filter((h) => h.owner === from).length };
  p.bankruptRound = s.round;
  if (to !== null) s.players[to]!.cash += p.cash;
  p.cash = 0; p.bankrupt = true;
  for (const [k, h] of Object.entries(s.holdings)) {
    if (h.owner !== from) continue;
    if (to !== null) s.holdings[Number(k)] = { owner: to, houses: 0, mortgaged: h.mortgaged }; // houses are sold back to the bank
    else delete s.holdings[Number(k)];
  }
  s.debt = null; s.auction = null;
  s.log.push(`${p.name} is bankrupt`);
  checkWinner(s);
}

/**
 * A player leaves the game for good, on or off their own turn. Their cash vanishes, their streets go back to
 * the bank (houses sold), and the game carries on without them: a pending trade with them is cancelled, an
 * auction goes on without their bids, and if it was their turn play moves to the next player.
 */
export function resign(prev: GameState, seat: number): GameState {
  const s = clone(prev);
  const p = s.players[seat];
  if (!p || p.bankrupt || s.phase === 'over') return s;
  const wasTurn = s.turn === seat;
  if (s.trade && (s.trade.from === seat || s.trade.to === seat)) {
    const t = s.trade; s.trade = null; s.phase = t.resume;
    s.log.push(`The trade with ${p.name} was cancelled`);
  }
  const auction = s.auction; const debt = s.debt;
  for (const deck of p.jailCards.splice(0)) s.decks[deck].discard.push(`${deck}:${deck === 'owambe' ? 6 : 8}`);
  bankrupt(s, seat, null, 0);
  s.log.push(`${p.name} resigned`);
  if (s.winner !== null) return s;
  if (wasTurn) {
    s.doublesInRow = 0; s.lastRollDouble = false;
    let next = s.turn;
    do { next = (next + 1) % s.players.length; if (next === 0) s.round++; } while (s.players[next]!.bankrupt);
    s.turn = next; s.phase = 'roll';
    return s;
  }
  // Someone else's turn: bankrupt() cleared the auction and debt, which belong to the game, not to the resigner.
  if (debt) s.debt = debt.to === seat ? { ...debt, to: null } : debt;
  if (auction) {
    s.auction = auction;
    if (auction.highBidder === seat) { auction.highBidder = null; auction.high = 0; }
    auction.passed.push(seat);
    if (auction.toAct === seat) advanceAuction(s, seat);
  }
  return s;
}

/** Cash a player could raise by mortgaging everything and selling every house. */
function liquidationValue(s: GameState, who: number): number {
  let v = 0;
  for (const [k, h] of Object.entries(s.holdings)) {
    if (h.owner !== who) continue;
    const sq = BOARD[Number(k)]!;
    if (!h.mortgaged) v += mortgageValue(sq.price!);
    if (h.houses > 0) v += h.houses * Math.floor(HOUSE_COST[sq.group!]! / 2);
  }
  return v;
}

/**
 * Pay `amount` from `from` to `to` (or the bank). If short but able to raise the money by mortgaging
 * and selling houses, enter the 'debt' phase; if not, the payer is bankrupt immediately.
 */
function pay(s: GameState, from: number, to: number | null, amount: number, resume: 'roll' | 'end'): void {
  const p = s.players[from]!;
  if (p.cash >= amount) { p.cash -= amount; if (to !== null) s.players[to]!.cash += amount; else toBank(s, amount); return; }
  if (p.cash + liquidationValue(s, from) >= amount) {
    s.debt = { to, amount, resume }; s.phase = 'debt';
    s.log.push(`${p.name} owes ₦${amount} and must raise cash`);
    return;
  }
  bankrupt(s, from, to, amount);
}

function goToJail(s: GameState): void {
  const p = cur(s);
  p.pos = JAIL_INDEX; p.inJail = true; p.jailTurns = 0; p.skipNext = false;
  s.lastRollDouble = false; s.doublesInRow = 0;
  s.log.push(`${p.name} goes to jail`);
}

function moveBy(s: GameState, steps: number): void {
  const p = cur(s);
  if (p.pos + steps >= 40) { p.cash += GO_SALARY; s.log.push(`${p.name} passes GO (+₦${GO_SALARY})`); }
  p.pos = (p.pos + steps) % 40;
}

function land(s: GameState): void {
  const p = cur(s);
  const sq = BOARD[p.pos]!;
  s.phase = 'end';
  switch (sq.kind) {
    case 'gotojail': goToJail(s); break;
    case 'tax':
      if (sq.i === INCOME_TAX_INDEX) { s.phase = 'tax'; break; }
      s.log.push(`${p.name} pays ₦${sq.amount} ${sq.name}`); pay(s, s.turn, null, sq.amount!, 'end'); break;
    case 'card': drawCard(s, sq.deck!); break;
    case 'park':
      if (s.rules.jackpot && s.jackpot > 0) { p.cash += s.jackpot; s.log.push(`${p.name} wins the ₦${s.jackpot} Free Parking jackpot`); s.jackpot = 0; }
      break;
    case 'prop': case 'station': case 'utility': {
      const h = s.holdings[sq.i];
      if (!h) { s.phase = 'buy'; break; }
      if (h.owner !== s.turn) {
        const rent = rentFor(s, sq.i, s.dice[0] + s.dice[1]);
        if (rent > 0) {
          const owner = s.players[h.owner]!;
          s.log.push(`${p.name} pays ₦${rent} rent to ${owner.name}`);
          owner.rentCollected = (owner.rentCollected ?? 0) + rent;
          pay(s, s.turn, h.owner, rent, 'end');
        }
      }
      break;
    }
    default: break; // go, jail (visiting)
  }
}

/* ---------- cards ---------- */

function takeCard(s: GameState, deck: DeckName): Card {
  const d = s.decks[deck];
  if (d.draw.length === 0) { [d.draw, s.rng] = shuffle(d.discard, s.rng); d.discard = []; }
  return CARD_BY_ID[d.draw.shift()!]!;
}

function drawCard(s: GameState, deck: DeckName): void {
  applyEffect(s, takeCard(s, deck));
}

function applyEffect(s: GameState, card: Card): void {
  const p = cur(s); const e = card.effect;
  s.lastCard = card.id;
  s.log.push(`${p.name} drew "${card.title}"`);
  if (e.k !== 'keep') s.decks[card.deck].discard.push(card.id);
  switch (e.k) {
    case 'collect': p.cash += e.n; break;
    case 'pay': pay(s, s.turn, null, e.n, 'end'); break;
    case 'collectEach':
      for (let i = 0; i < s.players.length; i++) {
        if (i === s.turn || s.players[i]!.bankrupt) continue;
        const take = Math.min(e.n, s.players[i]!.cash); // simplification: others pay what they can
        s.players[i]!.cash -= take; p.cash += take;
      }
      break;
    case 'moveTo': moveBy(s, (e.sq - p.pos + 40) % 40); land(s); break;
    case 'back': p.pos = (p.pos - e.n + 40) % 40; land(s); break;
    case 'jail': goToJail(s); break;
    case 'keep': p.jailCards.push(card.deck); break;
    case 'stuck': s.phase = 'goslow'; break;
    case 'repairs': {
      let total = 0;
      for (const h of Object.values(s.holdings)) if (h.owner === s.turn) total += h.houses === MAX_HOUSES ? e.hotel : h.houses * e.house;
      if (total > 0) pay(s, s.turn, null, total, 'end');
      break;
    }
  }
}

/** Applies a specific card to the current player as if they had drawn it. For tests and tooling. */
export function applyCard(prev: GameState, cardId: string): GameState {
  const s = clone(prev);
  s.phase = 'end';
  const card = CARD_BY_ID[cardId];
  if (!card) throw new Error(`Unknown card ${cardId}`);
  const d = s.decks[card.deck];
  d.draw = d.draw.filter((id) => id !== cardId); d.discard = d.discard.filter((id) => id !== cardId);
  applyEffect(s, card);
  return s;
}

/** The okada fare on the go-slow card the current player is stuck on. */
export function stuckFee(s: GameState): number {
  const e = s.lastCard ? CARD_BY_ID[s.lastCard]?.effect : undefined;
  return e?.k === 'stuck' ? e.fee : 0;
}

function assertPhase(s: GameState, ...ok: Phase[]): void {
  if (!ok.includes(s.phase)) throw new Error(`Illegal action in phase ${s.phase}`);
}

function recordBuy(s: GameState, square: number, price: number, by: number): void {
  if (!s.biggestBuy || price > s.biggestBuy.price) s.biggestBuy = { square, price, by };
}

/* ---------- auctions ---------- */

function nextBidder(s: GameState, from: number): number | null {
  const a = s.auction!;
  for (let k = 1; k <= s.players.length; k++) {
    const i = (from + k) % s.players.length;
    if (!s.players[i]!.bankrupt && !a.passed.includes(i) && i !== a.highBidder) return i;
  }
  return null;
}

function startAuction(s: GameState, square: number): void {
  s.auction = { square, high: 0, highBidder: null, passed: [], toAct: s.turn };
  s.phase = 'auction';
  s.auction.toAct = nextBidder(s, s.turn) ?? s.turn;
  s.log.push(`Auction started for ${BOARD[square]!.name}`);
}

/** Close the auction if it is decided; otherwise move to the next bidder. */
function advanceAuction(s: GameState, from: number): void {
  const a = s.auction!;
  const next = nextBidder(s, from);
  if (a.highBidder !== null && next === null) {
    const w = s.players[a.highBidder]!;
    w.cash -= a.high;
    s.holdings[a.square] = { owner: a.highBidder, houses: 0, mortgaged: false };
    recordBuy(s, a.square, a.high, a.highBidder);
    s.log.push(`${w.name} won ${BOARD[a.square]!.name} for ₦${a.high}`);
    s.auction = null; s.phase = 'end';
  } else if (a.highBidder === null && next === null) {
    s.log.push(`${BOARD[a.square]!.name} went unsold`);
    s.auction = null; s.phase = 'end';
  } else a.toAct = next!;
}

/* ---------- houses and mortgages ---------- */

function ownedHolding(s: GameState, square: number) {
  const h = s.holdings[square];
  if (!h || h.owner !== s.turn) throw new Error('You do not own that property');
  return h;
}

function groupHouses(s: GameState, group: string): number[] {
  return groupMembers(group).map((i) => s.holdings[i]?.houses ?? 0);
}

/* ---------- trades ---------- */

function validateSide(s: GameState, who: number, side: TradeSide): void {
  if (!Number.isInteger(side.cash) || side.cash < 0) throw new Error('Cash must be a whole number of naira');
  if (side.cash > s.players[who]!.cash) throw new Error(`${s.players[who]!.name} does not have that much cash`);
  if (side.jailCards < 0 || side.jailCards > s.players[who]!.jailCards.length) throw new Error('Not enough Get out of jail free cards');
  for (const sq of new Set(side.squares)) {
    const h = s.holdings[sq];
    if (!h || h.owner !== who) throw new Error(`${s.players[who]!.name} does not own ${BOARD[sq]?.name ?? 'that square'}`);
    const g = BOARD[sq]!.group;
    if (g && groupHouses(s, g).some((n) => n > 0)) throw new Error('Sell the houses in that colour set before trading it');
  }
  if (new Set(side.squares).size !== side.squares.length) throw new Error('Duplicate property in offer');
}

const sideEmpty = (x: TradeSide): boolean => x.cash === 0 && x.squares.length === 0 && x.jailCards === 0;
const sameSide = (a: TradeSide, b: TradeSide): boolean =>
  a.cash === b.cash && a.jailCards === b.jailCards && a.squares.length === b.squares.length && a.squares.every((sq) => b.squares.includes(sq));

/** How many times an offer can be countered before the last player has to accept or reject it. */
export const MAX_COUNTERS = 4;

function moveSide(s: GameState, from: number, to: number, side: TradeSide): void {
  s.players[from]!.cash -= side.cash; s.players[to]!.cash += side.cash;
  for (const sq of side.squares) s.holdings[sq] = { ...s.holdings[sq]!, owner: to, houses: 0 }; // mortgage status travels with the property
  s.players[to]!.jailCards.push(...s.players[from]!.jailCards.splice(0, side.jailCards));
}

/** Pure reducer. Throws on illegal actions; the server should catch and reject the intent. */
export function reduce(prev: GameState, action: Action): GameState {
  const s = clone(prev);
  const p = cur(s);
  const manage: Phase[] = ['roll', 'end', 'debt'];
  switch (action.type) {
    case 'ROLL': {
      assertPhase(s, 'roll');
      if (p.skipNext) {
        p.skipNext = false; s.doublesInRow = 0; s.lastRollDouble = false; s.phase = 'end';
        s.log.push(`${p.name} sits in the go-slow and misses a move`);
        return s;
      }
      const [d1, r1] = rollDie(s.rng); const [d2, r2] = rollDie(r1);
      s.rng = r2; s.dice = [d1, d2];
      const isDouble = d1 === d2;
      s.log.push(`${p.name} rolled ${d1} + ${d2}`);
      if (p.inJail) {
        if (isDouble) { p.inJail = false; p.jailTurns = 0; }
        else if (p.jailTurns + 1 >= 3) {
          // Third turn without doubles: the fee is compulsory. A player short of cash raises it or goes bankrupt.
          s.lastRollDouble = false;
          if (p.cash >= JAIL_FEE) { p.cash -= JAIL_FEE; toBank(s, JAIL_FEE); p.inJail = false; p.jailTurns = 0; }
          else if (p.cash + liquidationValue(s, s.turn) >= JAIL_FEE) {
            s.debt = { to: null, amount: JAIL_FEE, resume: 'end', moveBy: d1 + d2 }; s.phase = 'debt';
            s.log.push(`${p.name} owes the ₦${JAIL_FEE} jail fee and must raise cash`);
            return s;
          } else { bankrupt(s, s.turn, null, JAIL_FEE); if (s.phase !== 'over') s.phase = 'end'; return s; }
        }
        else { p.jailTurns++; s.lastRollDouble = false; s.phase = 'end'; return s; }
        s.lastRollDouble = false; // leaving jail never grants another roll
        moveBy(s, d1 + d2); land(s); return s;
      }
      s.doublesInRow = isDouble ? s.doublesInRow + 1 : 0;
      if (s.doublesInRow >= 3) { s.log.push(`${p.name} rolled three doubles`); s.phase = 'end'; goToJail(s); return s; }
      s.lastRollDouble = isDouble;
      moveBy(s, d1 + d2); land(s);
      return s;
    }
    case 'BUY': {
      assertPhase(s, 'buy');
      const sq = BOARD[p.pos]!;
      if (p.cash < sq.price!) throw new Error('Not enough cash');
      p.cash -= sq.price!;
      s.holdings[sq.i] = { owner: s.turn, houses: 0, mortgaged: false };
      recordBuy(s, sq.i, sq.price!, s.turn);
      s.log.push(`${p.name} bought ${sq.name} for ₦${sq.price}`);
      s.phase = 'end';
      return s;
    }
    case 'DECLINE': {
      assertPhase(s, 'buy');
      s.log.push(`${p.name} declined ${BOARD[p.pos]!.name}`);
      if (s.rules.auctionOnDecline === false) { s.phase = 'end'; s.log.push(`${BOARD[p.pos]!.name} stays unsold`); return s; }
      startAuction(s, p.pos);
      return s;
    }
    case 'PAY_TAX': {
      assertPhase(s, 'tax');
      const sq = BOARD[INCOME_TAX_INDEX]!;
      const amount = action.choice === 'percent' ? incomeTaxShare(p.cash) : sq.amount!;
      s.phase = 'end';
      s.log.push(`${p.name} paid ₦${amount} ${sq.name}`);
      pay(s, s.turn, null, amount, 'end');
      return s;
    }
    case 'PAY_OKADA': {
      assertPhase(s, 'goslow');
      const fee = stuckFee(s);
      if (p.cash < fee) throw new Error('Not enough cash');
      p.cash -= fee; toBank(s, fee); s.phase = 'end';
      s.log.push(`${p.name} paid ₦${fee} for an okada and beat the go-slow`);
      return s;
    }
    case 'WAIT_IT_OUT': {
      assertPhase(s, 'goslow');
      p.skipNext = true; s.lastRollDouble = false; s.doublesInRow = 0; s.phase = 'end';
      s.log.push(`${p.name} will wait out the go-slow`);
      return s;
    }
    case 'BID': {
      assertPhase(s, 'auction');
      const a = s.auction!; const me = s.players[a.toAct]!;
      if (!Number.isInteger(action.amount) || action.amount <= a.high) throw new Error('Bid must beat the current high bid');
      if (action.amount > me.cash) throw new Error('Not enough cash');
      a.high = action.amount; a.highBidder = a.toAct;
      s.log.push(`${me.name} bids ₦${a.high}`);
      advanceAuction(s, a.toAct);
      return s;
    }
    case 'PASS_BID': {
      assertPhase(s, 'auction');
      const a = s.auction!;
      const who = a.toAct;
      a.passed.push(who);
      s.log.push(`${s.players[who]!.name} passes`);
      advanceAuction(s, who);
      return s;
    }
    case 'PAY_JAIL': {
      assertPhase(s, 'roll');
      if (!p.inJail) throw new Error('Not in jail');
      if (p.cash < JAIL_FEE) throw new Error('Not enough cash');
      p.cash -= JAIL_FEE; toBank(s, JAIL_FEE); p.inJail = false; p.jailTurns = 0;
      s.log.push(`${p.name} paid ₦${JAIL_FEE} to leave jail`);
      return s;
    }
    case 'USE_JAIL_CARD': {
      assertPhase(s, 'roll');
      if (!p.inJail) throw new Error('Not in jail');
      const deck = p.jailCards.pop();
      if (!deck) throw new Error('No Get out of jail free card');
      s.decks[deck].discard.push(`${deck}:${deck === 'owambe' ? 6 : 8}`);
      p.inJail = false; p.jailTurns = 0;
      s.log.push(`${p.name} used a Get out of jail free card`);
      return s;
    }
    case 'MORTGAGE': {
      assertPhase(s, ...manage);
      const h = ownedHolding(s, action.square); const sq = BOARD[action.square]!;
      if (h.mortgaged) throw new Error('Already mortgaged');
      if (sq.group && groupHouses(s, sq.group).some((n) => n > 0)) throw new Error('Sell the houses in this set first');
      h.mortgaged = true; p.cash += mortgageValue(sq.price!);
      s.log.push(`${p.name} mortgaged ${sq.name}`);
      return s;
    }
    case 'UNMORTGAGE': {
      assertPhase(s, 'roll', 'end');
      const h = ownedHolding(s, action.square); const sq = BOARD[action.square]!;
      if (!h.mortgaged) throw new Error('Not mortgaged');
      const cost = unmortgageCost(sq.price!);
      if (p.cash < cost) throw new Error('Not enough cash');
      p.cash -= cost; h.mortgaged = false;
      s.log.push(`${p.name} unmortgaged ${sq.name}`);
      return s;
    }
    case 'BUILD': {
      assertPhase(s, 'roll', 'end');
      const h = ownedHolding(s, action.square); const sq = BOARD[action.square]!;
      if (sq.kind !== 'prop') throw new Error('Cannot build here');
      if (!hasFullSet(s, s.turn, sq.group!)) throw new Error('You need the whole colour set');
      if (groupMembers(sq.group!).some((i) => s.holdings[i]!.mortgaged)) throw new Error('Unmortgage the set first');
      if (h.houses >= MAX_HOUSES) throw new Error('Already a hotel');
      if (s.rules.buildEvenly !== false && h.houses > Math.min(...groupHouses(s, sq.group!))) throw new Error('Build evenly across the set');
      const cost = HOUSE_COST[sq.group!]!;
      if (p.cash < cost) throw new Error('Not enough cash');
      p.cash -= cost; h.houses++;
      s.log.push(`${p.name} built on ${sq.name} (${h.houses === MAX_HOUSES ? 'hotel' : h.houses + ' house(s)'})`);
      return s;
    }
    case 'SELL_HOUSE': {
      assertPhase(s, ...manage);
      const h = ownedHolding(s, action.square); const sq = BOARD[action.square]!;
      if (h.houses === 0) throw new Error('No houses here');
      if (s.rules.buildEvenly !== false && h.houses < Math.max(...groupHouses(s, sq.group!))) throw new Error('Sell evenly across the set');
      h.houses--; p.cash += Math.floor(HOUSE_COST[sq.group!]! / 2);
      s.log.push(`${p.name} sold a house on ${sq.name}`);
      return s;
    }
    case 'PROPOSE_TRADE': {
      assertPhase(s, 'roll', 'end');
      const { to, give, get } = action;
      if (!Number.isInteger(to) || !s.players[to] || to === s.turn || s.players[to]!.bankrupt) throw new Error('Pick another active player');
      if (sideEmpty(give) && sideEmpty(get)) throw new Error('The offer is empty');
      validateSide(s, s.turn, give); validateSide(s, to, get);
      s.trade = { from: s.turn, to, give, get, resume: s.phase as 'roll' | 'end' };
      s.lastProposalRound[s.turn] = s.round;
      s.phase = 'trade';
      s.log.push(`${p.name} offers a trade to ${s.players[to]!.name}`);
      return s;
    }
    case 'COUNTER_TRADE': {
      assertPhase(s, 'trade');
      const t = s.trade as Trade; const { give, get } = action;
      const n = t.counters ?? 0;
      if (n >= MAX_COUNTERS) throw new Error('No more counter-offers. Accept or reject this one');
      if (sideEmpty(give) && sideEmpty(get)) throw new Error('The offer is empty');
      if (sameSide(give, t.get) && sameSide(get, t.give)) throw new Error('Change something to make a counter-offer');
      validateSide(s, t.to, give); validateSide(s, t.from, get);
      // The seats swap: the player who was invited now proposes, and the first proposer is the one who answers.
      s.trade = { from: t.to, to: t.from, give, get, resume: t.resume, counters: n + 1, history: [...(t.history ?? []), { from: t.from, to: t.to, give: t.give, get: t.get }] };
      s.log.push(`${s.players[t.to]!.name} counter-offers ${s.players[t.from]!.name}`);
      return s;
    }
    case 'ACCEPT_TRADE': {
      assertPhase(s, 'trade');
      const t = s.trade as Trade;
      validateSide(s, t.from, t.give); validateSide(s, t.to, t.get); // nothing can change while pending, but never trust that
      moveSide(s, t.from, t.to, t.give); moveSide(s, t.to, t.from, t.get);
      s.log.push(`${s.players[t.to]!.name} accepted the trade with ${s.players[t.from]!.name}`);
      s.trade = null; s.phase = t.resume;
      return s;
    }
    case 'REJECT_TRADE': case 'CANCEL_TRADE': {
      assertPhase(s, 'trade');
      const t = s.trade as Trade;
      s.log.push(action.type === 'REJECT_TRADE' ? `${s.players[t.to]!.name} declined the trade` : `${s.players[t.from]!.name} cancelled the trade`);
      s.trade = null; s.phase = t.resume;
      return s;
    }
    case 'PAY_DEBT': {
      assertPhase(s, 'debt');
      const d = s.debt!;
      if (p.cash < d.amount) throw new Error('Raise more cash first');
      p.cash -= d.amount; if (d.to !== null) s.players[d.to]!.cash += d.amount; else toBank(s, d.amount);
      s.debt = null; s.phase = d.resume;
      s.log.push(`${p.name} paid the ₦${d.amount} debt`);
      if (d.moveBy !== undefined) { p.inJail = false; p.jailTurns = 0; moveBy(s, d.moveBy); land(s); } // the compulsory jail fee: out, and move
      return s;
    }
    case 'DECLARE_BANKRUPT': {
      assertPhase(s, 'debt');
      bankrupt(s, s.turn, s.debt!.to, s.debt!.amount);
      if (s.phase !== 'over') s.phase = 'end';
      return s;
    }
    case 'END_TURN': {
      assertPhase(s, 'end');
      if (s.lastRollDouble && !p.bankrupt && !p.inJail) { s.phase = 'roll'; s.lastRollDouble = false; return s; }
      s.doublesInRow = 0; s.lastRollDouble = false;
      let next = s.turn;
      do { next = (next + 1) % s.players.length; if (next === 0) s.round++; } while (s.players[next]!.bankrupt);
      s.turn = next; s.phase = 'roll';
      return s;
    }
  }
}
