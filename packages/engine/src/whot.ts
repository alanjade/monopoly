import { nextRandom } from './rng';
import type { BotLevel } from './bots';

/**
 * Whot!: the Nigerian card game. Pure functions and a seeded shuffle, so a room server can run a game and every
 * client sees the same thing (same shape as `ludo.ts`).
 *
 * The deck has 54 cards: five shapes numbered 1 to 14 (not every number in every shape) and five Whot cards (20).
 * Play a card that matches the top card's shape or number. Whot is wild: the player names the shape that must follow.
 *
 *   1  Hold on          play again
 *   2  Pick two         the next player picks 2, or plays a 2 to pass it on (the pile grows to 4, 6, ...)
 *   5  Pick three       the same with 5 (3 cards, then 6, ...)
 *   8  Suspension       the next player misses a turn
 *   14 General market   every other player picks one card, then you play again
 *   20 Whot             wild; name the shape that must follow
 *
 * House rules (`WhotRules`, chosen when the game starts; the default is the classic game described above):
 *   passOn   off: a 2 or a 5 cannot be passed on, whoever is hit picks the whole pile
 *   defend3  on: a 5 played on Pick three defends: nobody picks and play goes on to the next player, instead of passing it on
 *   replenish     on: when the market runs out, the played cards (all but the top one) are shuffled back into it, and the game
 *                 only ends when a player wins (if every card is in a hand, a player picks what there is). Off: the market closes
 *                 the game (see below)
 *   lastCard  on: a play that leaves you with one card must be called ("Last card!"), or you pick two at once
 *
 * Always on: the last card cannot be 1, 2, 5, 8, 14 or Whot. A player left with one of those must pick instead.
 *
 * The first to play their last card wins. Without `replenish`, when someone has to pick more cards than the market has left (one card, the
 * whole Pick two or Pick three owed, or a General market for everyone), the market is closed: the game ends at once,
 * nobody picks, and the player with the lowest total in hand wins (Whot counts 20).
 */
export type Shape = 'circle' | 'triangle' | 'cross' | 'square' | 'star';
export const SHAPES: readonly Shape[] = ['circle', 'triangle', 'cross', 'square', 'star'];

export interface Card { id: number; shape: Shape | 'whot'; n: number }

export interface WhotRules {
  /** A player owing Pick two or Pick three may play the same number to pass it on (true unless switched off). */
  passOn: boolean;
  /** Pick three can be defended with another 5: nobody picks (false unless switched on). */
  defend3: boolean;
  /** An empty market is refilled from the played cards instead of closing the game (false unless switched on). */
  replenish: boolean;
  /** A play that leaves one card must be called, or the player picks two (false unless switched on). */
  lastCard: boolean;
}
export const CLASSIC: WhotRules = { passOn: true, defend3: false, replenish: false, lastCard: false };
/** Whatever a client or an old save sent, as a complete set of rules. */
export const cleanRules = (r: unknown): WhotRules => {
  const x = (r && typeof r === 'object' ? r : {}) as Partial<WhotRules>;
  return { passOn: typeof x.passOn === 'boolean' ? x.passOn : CLASSIC.passOn, defend3: typeof x.defend3 === 'boolean' ? x.defend3 : CLASSIC.defend3,
    replenish: typeof x.replenish === 'boolean' ? x.replenish : CLASSIC.replenish,
    lastCard: typeof x.lastCard === 'boolean' ? x.lastCard : CLASSIC.lastCard };
};

/** The numbers each shape has in a standard Whot deck. */
export const NUMBERS: Record<Shape, readonly number[]> = {
  circle: [1, 2, 3, 4, 5, 7, 8, 10, 11, 12, 13, 14],
  triangle: [1, 2, 3, 4, 5, 7, 8, 10, 11, 12, 13, 14],
  cross: [1, 2, 3, 5, 7, 10, 11, 13, 14],
  square: [1, 2, 3, 5, 7, 10, 11, 13, 14],
  star: [1, 2, 3, 4, 5, 7, 8],
};
export const WHOT = 20;
export const WHOT_COUNT = 5;
export const DEAL = 6;
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 4;

export const buildDeck = (): Card[] => {
  const cards: Card[] = [];
  for (const shape of SHAPES) for (const n of NUMBERS[shape]) cards.push({ id: cards.length, shape, n });
  for (let i = 0; i < WHOT_COUNT; i++) cards.push({ id: cards.length, shape: 'whot', n: WHOT });
  return cards;
};

/** Numbers that do something when played. The first card turned over is never one of these. */
export const isSpecial = (c: Card): boolean => c.n === 1 || c.n === 2 || c.n === 5 || c.n === 8 || c.n === 14 || c.shape === 'whot';
/** Cards you cannot go out on (a rule of every game): Hold on, Pick two, Pick three, Suspension, General market and Whot. */
export const noOut = (c: Card): boolean => c.shape === 'whot' || c.n === 1 || c.n === 2 || c.n === 5 || c.n === 8 || c.n === 14;
export const isPick = (c: Card): boolean => c.shape !== 'whot' && (c.n === 2 || c.n === 5);

export interface LastEvent {
  seat: number;
  kind: 'play' | 'draw' | 'penalty' | 'market' | 'resign' | 'defend';
  card?: Card;
  /** play of Whot: the shape asked for. penalty: cards picked. */
  shape?: Shape;
  n?: number;
  /** Cards picked for not calling "Last card" with this play. */
  missed?: number;
}

export interface Whot {
  players: number;
  hands: Card[][];
  /** Draw pile: cards are taken from the end. */
  market: Card[];
  /** Played cards: the top is the last. */
  pile: Card[];
  turn: number;
  /** After a Whot card: the shape that must be played. */
  want: Shape | null;
  /** Cards the player on turn owes the market unless they pass the pick on. 0 when none. */
  pick: number;
  /** The number that started the pick (2 or 5): only that number passes it on. */
  pickN: number | null;
  winner: number | null;
  /** The house rules this game is played by. Absent in older saves: the classic game. */
  rules?: WhotRules;
  /** Seats that have left the game (their cards went back to the market). Absent in older saves: nobody has left. */
  out?: boolean[];
  seed: number;
  last: LastEvent | null;
}

export type Action = { type: 'play'; card: number; want?: Shape; /** "Last card!" said with this play. */ call?: boolean } | { type: 'draw' };

const shuffle = (cards: Card[], seed: number): [Card[], number] => {
  const a = [...cards];
  let s = seed;
  for (let i = a.length - 1; i > 0; i--) {
    const [v, next] = nextRandom(s);
    s = next;
    const j = Math.floor(v * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return [a, s];
};

export function newGame(players = 2, seed = 1, rules: WhotRules = CLASSIC): Whot {
  if (!Number.isInteger(players) || players < MIN_PLAYERS || players > MAX_PLAYERS) throw new Error('players');
  const [market, s] = shuffle(buildDeck(), seed);
  const hands: Card[][] = Array.from({ length: players }, () => []);
  for (let r = 0; r < DEAL; r++) for (let p = 0; p < players; p++) hands[p]!.push(market.pop()!);
  // Turn over a plain card to start: specials go back under the market.
  let top = market.pop()!;
  while (isSpecial(top)) { market.unshift(top); top = market.pop()!; }
  return { players, hands, market, pile: [top], turn: 0, want: null, pick: 0, pickN: null, winner: null, rules: cleanRules(rules), out: Array.from({ length: players }, () => false), seed: s, last: null };
}

export const clone = (g: Whot): Whot => ({ ...g, hands: g.hands.map((h) => [...h]), market: [...g.market], pile: [...g.pile], ...(g.out ? { out: [...g.out] } : {}) });

export const topCard = (g: Whot): Card => g.pile[g.pile.length - 1]!;

/** What decides whether a card can be played: the same in the full game and in one player's view of it. */
interface Table { /** Cards the player holds, including this one. */ size: number; winner: number | null; pick: number; pickN: number | null; want: Shape | null; top: Card; rules?: WhotRules }

const fits = (t: Table, c: Card): boolean => {
  if (t.winner !== null) return false;
  // Going out on a special card is not allowed: with one card left, a special one cannot be played.
  if (t.size === 1 && noOut(c)) return false;
  // Owing cards: only the same number passes it on (Whot does not), unless the rules take that away. A 5 may still defend Pick three.
  if (t.pick > 0) {
    const r = cleanRules(t.rules);
    return c.shape !== 'whot' && c.n === t.pickN && (r.passOn || (r.defend3 && t.pickN === 5));
  }
  if (c.shape === 'whot') return true;
  if (t.want) return c.shape === t.want;
  return c.shape === t.top.shape || c.n === t.top.n;
};

/** Can the player on turn play this card now? */
export const canPlay = (g: Whot, c: Card): boolean => fits({ size: g.hands[g.turn]!.length, winner: g.winner, pick: g.pick, pickN: g.pickN, want: g.want, top: topCard(g), rules: g.rules }, c);

export const playable = (g: Whot): Card[] => g.hands[g.turn]!.filter((c) => canPlay(g, c));

export const score = (hand: readonly Card[]): number => hand.reduce((s, c) => s + c.n, 0);

/** The shape a player holds most of (ties go to the first in SHAPES): the best shape to ask for. */
export function bestShape(hand: readonly Card[]): Shape {
  let best: Shape = 'circle';
  let most = -1;
  for (const s of SHAPES) {
    const n = hand.filter((c) => c.shape === s).length;
    if (n > most) { most = n; best = s; }
  }
  return best;
}

/** With `replenish` on and the market empty: shuffle the played cards, all but the top one, back into it. */
function refill(g: Whot): void {
  if (g.market.length > 0 || g.pile.length < 2 || !cleanRules(g.rules).replenish) return;
  const top = g.pile.pop()!;
  const [cards, seed] = shuffle(g.pile, g.seed);
  g.market = cards; g.pile = [top]; g.seed = seed;
}

/** Cards that can still be picked: what is in the market, plus (with `replenish`) the played cards below the top one. */
const supply = (g: Whot): number => g.market.length + (cleanRules(g.rules).replenish ? Math.max(0, g.pile.length - 1) : 0);

/** The market is closed: the game ends and the lowest hand wins. */
function close(g: Whot, seat: number): Whot {
  g.winner = blockedWinner(g); g.pick = 0; g.pickN = null; g.last = { seat, kind: 'draw', n: 0 };
  return g;
}

/** Take up to `n` cards from the market for a seat. Returns how many were taken. */
function take(g: Whot, seat: number, n: number): number {
  let got = 0;
  for (let i = 0; i < n; i++) {
    refill(g);
    const c = g.market.pop();
    if (!c) break;
    g.hands[seat]!.push(c);
    got++;
  }
  return got;
}

const isOut = (g: Whot, p: number): boolean => g.out?.[p] === true;
/** The seat `by` steps on from the one on turn, skipping seats that have left. */
function next(g: Whot, by = 1): number {
  let t = g.turn;
  for (let i = 0; i < by; i++) { do { t = (t + 1) % g.players; } while (isOut(g, t) && t !== g.turn); }
  return t;
}
/** Seats still in the game. */
export const active = (g: Whot): number[] => Array.from({ length: g.players }, (_, p) => p).filter((p) => !isOut(g, p));

/** The player with the lowest hand wins when the market closes (ties: the earliest seat). */
function blockedWinner(g: Whot): number {
  const left = active(g);
  let best = left[0]!;
  for (const p of left) if (score(g.hands[p]!) < score(g.hands[best]!)) best = p;
  return best;
}

/** Play a card, with `call` when the player says "Last card!". Throws on an illegal move. */
export function play(g: Whot, cardId: number, want?: Shape, call = false): Whot {
  const seat = g.turn;
  const x = playCard(g, cardId, want);
  if (call || !cleanRules(x.rules).lastCard || x.winner !== null || x.hands[seat]!.length !== 1) return x;
  // Forgot to call: pick two (or what is left). This never closes the game.
  const got = take(x, seat, 2);
  if (got > 0) x.last = { ...x.last!, missed: got };
  return x;
}

/** What the card itself does. */
function playCard(g: Whot, cardId: number, want?: Shape): Whot {
  const x = clone(g);
  const seat = x.turn;
  const card = x.hands[seat]!.find((c) => c.id === cardId);
  if (!card || !canPlay(x, card)) throw new Error('illegal play');
  x.hands[seat] = x.hands[seat]!.filter((c) => c.id !== cardId);
  x.pile.push(card);
  x.want = null;
  x.last = { seat, kind: 'play', card };

  if (card.shape === 'whot') {
    x.want = want && SHAPES.includes(want) ? want : bestShape(x.hands[seat]!);
    x.last.shape = x.want;
  }
  if (x.hands[seat]!.length === 0) { x.winner = seat; x.pick = 0; x.pickN = null; return x; }

  if (card.shape === 'whot') { x.pick = 0; x.pickN = null; x.turn = next(x); return x; }
  if (card.n === 1) { return x; } // hold on: the same player plays again
  if (card.n === 8) { x.turn = next(x, 2); return x; } // suspension: the next player misses a turn
  if (card.n === 14) {
    // General market: everyone else picks one card, then the player plays again. Too few cards left: the market closes.
    if (!cleanRules(x.rules).replenish && supply(x) < active(x).length - 1) return close(x, seat);
    for (let p = 0; p < x.players; p++) if (p !== seat && !isOut(x, p)) take(x, p, 1);
    x.last = { seat, kind: 'market', card };
    return x;
  }
  // Pick three defended: the 5 cancels what was owed, and play moves on with nothing to pick.
  if (card.n === 5 && g.pick > 0 && cleanRules(x.rules).defend3) { x.pick = 0; x.pickN = null; x.last = { seat, kind: 'defend', card }; x.turn = next(x); return x; }
  if (isPick(card)) { x.pick += card.n === 2 ? 2 : 3; x.pickN = card.n; x.turn = next(x); return x; }
  x.turn = next(x);
  return x;
}

/** Pick from the market: the whole pick owed, or one card when nothing is owed. Ends the turn. An empty market closes the game. */
export function draw(g: Whot): Whot {
  if (g.winner !== null) throw new Error('game over');
  const x = clone(g);
  const seat = x.turn;
  const owed = x.pick > 0;
  // With `replenish` the game only ends when someone wins: if every card is in a hand, the player picks what there is (maybe nothing).
  if (!cleanRules(x.rules).replenish && supply(x) < (owed ? x.pick : 1)) return close(x, seat);
  const got = take(x, seat, owed ? x.pick : 1);
  x.last = { seat, kind: owed ? 'penalty' : 'draw', n: got };
  x.pick = 0; x.pickN = null;
  x.turn = next(x);
  return x;
}

/** A player leaves the game: their cards go back under the market, they are skipped, and the last one left wins. */
export function resign(g: Whot, seat: number): Whot {
  if (g.winner !== null || !Number.isInteger(seat) || seat < 0 || seat >= g.players || isOut(g, seat)) return g;
  const x = clone(g);
  x.out = x.out ?? Array.from({ length: x.players }, () => false);
  x.out[seat] = true;
  x.market.unshift(...x.hands[seat]!);
  x.hands[seat] = [];
  x.last = { seat, kind: 'resign' };
  const left = active(x);
  if (left.length === 1) { x.winner = left[0]!; x.pick = 0; x.pickN = null; return x; }
  if (x.turn === seat) { x.pick = 0; x.pickN = null; x.turn = next(x); }
  return x;
}

/**
 * What one player may see: their own cards, how many the others hold, how many are in the market and the top of the
 * played pile. Everything is shown once the game is over. The room sends this, never the full game.
 */
export interface WhotView {
  players: number;
  /** The viewer's seat, or -1 for someone who is not playing. */
  seat: number;
  hand: Card[];
  counts: number[];
  marketN: number;
  pileN: number;
  top: Card;
  turn: number;
  want: Shape | null;
  pick: number;
  pickN: number | null;
  winner: number | null;
  /** The house rules of this game. Absent from older servers: the classic game. */
  rules?: WhotRules;
  out: boolean[];
  last: LastEvent | null;
  /** Every hand, once the game is over. */
  hands: Card[][] | null;
}

export function viewFor(g: Whot, seat: number): WhotView {
  return {
    players: g.players, seat, hand: seat >= 0 && seat < g.players ? [...g.hands[seat]!] : [], counts: g.hands.map((h) => h.length),
    marketN: g.market.length, pileN: g.pile.length, top: topCard(g), turn: g.turn, want: g.want, pick: g.pick, pickN: g.pickN, winner: g.winner, rules: cleanRules(g.rules),
    out: Array.from({ length: g.players }, (_, p) => isOut(g, p)), last: g.last, hands: g.winner !== null ? g.hands.map((h) => [...h]) : null,
  };
}

/** Can this card be played on the table the view shows? (Only the player on turn may, and the room checks that.) */
export const canPlayView = (v: WhotView, c: Card): boolean => fits({ ...v, size: v.hand.length }, c);

export function reduce(g: Whot, a: Action): Whot {
  return a.type === 'play' ? play(g, a.card, a.want, a.call) : draw(g);
}

/** What a bot does: play the card it values most, or pick when it cannot play. */
export function botPick(g: Whot, level: BotLevel = 'balanced'): Action {
  const hand = g.hands[g.turn]!;
  const options = playable(g);
  if (options.length === 0) return { type: 'draw' };
  const style = { cautious: { attack: 0, keep: 40 }, balanced: { attack: 10, keep: 25 }, aggressive: { attack: 30, keep: 10 } }[level];
  const nextHand = g.hands[next(g)]!;
  let best = options[0]!;
  let bestScore = -Infinity;
  for (const c of options) {
    let v = c.shape === 'whot' ? 0 : c.n; // get rid of the heavy cards first
    if (c.shape === 'whot') v -= hand.length <= 2 ? -50 : style.keep; // keep Whot for the end unless it wins now
    else if (c.n === 1 || c.n === 8 || c.n === 14 || isPick(c)) {
      v += style.attack;
      if (nextHand.length <= 2) v += style.attack; // hit the player about to win
    }
    // A card whose number we hold again can be played next turn however the shape changes.
    if (c.shape !== 'whot' && hand.filter((o) => o.id !== c.id && o.n === c.n).length > 0) v += 3;
    if (v > bestScore) { bestScore = v; best = c; }
  }
  const rest = hand.filter((c) => c.id !== best.id);
  // Bots never forget to call.
  return { type: 'play', card: best.id, call: true, ...(best.shape === 'whot' ? { want: bestShape(rest) } : {}) };
}
