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
 * The first to play their last card wins. When the market is empty and someone has to pick, the market is closed: the
 * game ends and the player with the lowest total in hand wins (Whot counts 20).
 */
export type Shape = 'circle' | 'triangle' | 'cross' | 'square' | 'star';
export const SHAPES: readonly Shape[] = ['circle', 'triangle', 'cross', 'square', 'star'];

export interface Card { id: number; shape: Shape | 'whot'; n: number }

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
export const isPick = (c: Card): boolean => c.shape !== 'whot' && (c.n === 2 || c.n === 5);

export interface LastEvent {
  seat: number;
  kind: 'play' | 'draw' | 'penalty' | 'market';
  card?: Card;
  /** play of Whot: the shape asked for. penalty: cards picked. */
  shape?: Shape;
  n?: number;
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
  seed: number;
  last: LastEvent | null;
}

export type Action = { type: 'play'; card: number; want?: Shape } | { type: 'draw' };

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

export function newGame(players = 2, seed = 1): Whot {
  if (!Number.isInteger(players) || players < MIN_PLAYERS || players > MAX_PLAYERS) throw new Error('players');
  const [market, s] = shuffle(buildDeck(), seed);
  const hands: Card[][] = Array.from({ length: players }, () => []);
  for (let r = 0; r < DEAL; r++) for (let p = 0; p < players; p++) hands[p]!.push(market.pop()!);
  // Turn over a plain card to start: specials go back under the market.
  let top = market.pop()!;
  while (isSpecial(top)) { market.unshift(top); top = market.pop()!; }
  return { players, hands, market, pile: [top], turn: 0, want: null, pick: 0, pickN: null, winner: null, seed: s, last: null };
}

export const clone = (g: Whot): Whot => ({ ...g, hands: g.hands.map((h) => [...h]), market: [...g.market], pile: [...g.pile] });

export const topCard = (g: Whot): Card => g.pile[g.pile.length - 1]!;

/** Can the player on turn play this card now? */
export function canPlay(g: Whot, c: Card): boolean {
  if (g.winner !== null) return false;
  // Owing cards: only the same number passes it on (Whot does not).
  if (g.pick > 0) return c.shape !== 'whot' && c.n === g.pickN;
  if (c.shape === 'whot') return true;
  if (g.want) return c.shape === g.want;
  const top = topCard(g);
  return c.shape === top.shape || c.n === top.n;
}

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

/** Take up to `n` cards from the market for a seat. Returns how many were taken. */
function take(g: Whot, seat: number, n: number): number {
  let got = 0;
  for (let i = 0; i < n; i++) {
    const c = g.market.pop();
    if (!c) break;
    g.hands[seat]!.push(c);
    got++;
  }
  return got;
}

const next = (g: Whot, by = 1): number => (g.turn + by) % g.players;

/** The player with the lowest hand wins when the market closes (ties: the earliest seat). */
function blockedWinner(g: Whot): number {
  let best = 0;
  for (let p = 1; p < g.players; p++) if (score(g.hands[p]!) < score(g.hands[best]!)) best = p;
  return best;
}

/** Play a card. Throws on an illegal move. */
export function play(g: Whot, cardId: number, want?: Shape): Whot {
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
    // General market: everyone else picks one card, then the player plays again.
    for (let p = 0; p < x.players; p++) if (p !== seat) take(x, p, 1);
    x.last = { seat, kind: 'market', card };
    return x;
  }
  if (isPick(card)) { x.pick += card.n === 2 ? 2 : 3; x.pickN = card.n; x.turn = next(x); return x; }
  x.turn = next(x);
  return x;
}

/** Pick from the market: the whole pick owed, or one card when nothing is owed. Ends the turn. An empty market closes the game. */
export function draw(g: Whot): Whot {
  if (g.winner !== null) throw new Error('game over');
  const x = clone(g);
  const seat = x.turn;
  if (x.market.length === 0) { x.winner = blockedWinner(x); x.last = { seat, kind: 'draw', n: 0 }; return x; }
  const owed = x.pick > 0;
  const got = take(x, seat, owed ? x.pick : 1);
  x.last = { seat, kind: owed ? 'penalty' : 'draw', n: got };
  x.pick = 0; x.pickN = null;
  x.turn = next(x);
  return x;
}

export function reduce(g: Whot, a: Action): Whot {
  return a.type === 'play' ? play(g, a.card, a.want) : draw(g);
}

/** What a bot does: play the card it values most, or pick when it cannot play. */
export function botPick(g: Whot, level: BotLevel = 'balanced'): Action {
  const hand = g.hands[g.turn]!;
  const options = playable(g);
  if (options.length === 0) return { type: 'draw' };
  const style = { cautious: { attack: 0, keep: 40 }, balanced: { attack: 10, keep: 25 }, aggressive: { attack: 30, keep: 10 } }[level];
  const nextHand = g.hands[(g.turn + 1) % g.players]!;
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
  return best.shape === 'whot' ? { type: 'play', card: best.id, want: bestShape(rest) } : { type: 'play', card: best.id };
}
