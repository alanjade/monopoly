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
 *   passOn   off: a 2 cannot be passed on, whoever is hit picks the whole pile (a 5 is never passed on)
 *   defend3  on (the classic default): a 5 played on Pick three defends it: nobody picks and play goes on to the next player. off: Pick three can only be picked
 *   replenish     on: when the market runs out, the played cards (all but the top one) are shuffled back into it, but only
 *                 REFILLS_MAX times in a game or round: after that the market closes like an unrefilled one. Off: the market closes
 *                 the game (see below)
 *   lastCard  on: a play that leaves you with one card must be called ("Last card!"), or you pick two at once
 *
 * Always on: the last card cannot be 1, 2, 5, 8, 14 or Whot. A player left with one of those must pick instead.
 *
 * The first to play their last card wins. Without `replenish`, when someone has to pick more cards than the market has left (one card, the
 * whole Pick two or Pick three owed, or a General market for everyone), the market is closed: the game ends at once,
 * nobody picks, and the player with the lowest total in hand wins (Whot counts 20, and stars count double).
 *
 * Game modes (`WhotRules.mode`, for 3 or 4 players; with 2 the game is always classic):
 *   classic   one game, the first to go out wins. Everyone else is placed by the total they still hold. (When the market closes the lowest
 *             total wins; a tie goes to the player with fewer cards, then to a pick seeded by the game, so no seat has an edge.)
 *   knockout  rounds. A round ends when someone goes out (or the market closes and the lowest hand wins); the player holding
 *             the highest total is knocked out, the rest are dealt again, until one player is left: the champion.
 *   finish    one game played to the end. Whoever goes out is placed 1st, 2nd, ... and play goes on among the rest until all but
 *             one player (n-1) have emptied their hands; the last player still holding cards comes last. The market is always
 *             refilled from the played cards (no cap, `replenish` or not). If nobody can move at all, the player on turn puts a card down.
 * In every mode, `standings` gives the places from first to last once the game is over. Players who resign are placed last
 * (the first to leave is last of all).
 */
export type Shape = 'circle' | 'triangle' | 'cross' | 'square' | 'star';
export const SHAPES: readonly Shape[] = ['circle', 'triangle', 'cross', 'square', 'star'];

export interface Card { id: number; shape: Shape | 'whot'; n: number }

export type Mode = 'classic' | 'knockout' | 'finish';
export const MODES: readonly Mode[] = ['classic', 'knockout', 'finish'];
/** Knockout and Finish order need at least this many players. */
export const ELIMINATION_MIN_PLAYERS = 3;

export interface WhotRules {
  /** A player owing Pick two or Pick three may play the same number to pass it on (true unless switched off). */
  passOn: boolean;
  /** Pick three can be defended with another 5: nobody picks (on in the classic game). */
  defend3: boolean;
  /** An empty market is refilled from the played cards instead of closing the game (false unless switched on). */
  replenish: boolean;
  /** A play that leaves one card must be called, or the player picks two (false unless switched on). */
  lastCard: boolean;
  /** How the game is played. Absent means classic: `cleanRules` leaves it out for classic, so the classic rules look as they always did. */
  mode?: Mode;
}
export const CLASSIC: WhotRules = { passOn: true, defend3: true, replenish: false, lastCard: false };
/** Whatever a client or an old save sent, as a complete set of rules. */
export const cleanRules = (r: unknown): WhotRules => {
  const x = (r && typeof r === 'object' ? r : {}) as Partial<WhotRules>;
  const mode = MODES.find((m) => m === x.mode) ?? 'classic';
  return { passOn: typeof x.passOn === 'boolean' ? x.passOn : CLASSIC.passOn, defend3: typeof x.defend3 === 'boolean' ? x.defend3 : CLASSIC.defend3,
    replenish: typeof x.replenish === 'boolean' ? x.replenish : CLASSIC.replenish,
    lastCard: typeof x.lastCard === 'boolean' ? x.lastCard : CLASSIC.lastCard,
    ...(mode !== 'classic' ? { mode } : {}) };
};
/** The game mode of a set of rules (classic when none is set). */
export const modeOf = (r: unknown): Mode => cleanRules(r).mode ?? 'classic';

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
export const MAX_PLAYERS = 8;
/** Cards dealt to each player: fewer at a big table, so the market is never emptied by the deal (8 players: 32 cards dealt of 54). */
export const dealSize = (players: number): number => (players <= 4 ? DEAL : players <= 6 ? 5 : 4);

export const buildDeck = (): Card[] => {
  const cards: Card[] = [];
  for (const shape of SHAPES) for (const n of NUMBERS[shape]) cards.push({ id: cards.length, shape, n });
  for (let i = 0; i < WHOT_COUNT; i++) cards.push({ id: cards.length, shape: 'whot', n: WHOT });
  return cards;
};

/** Numbers that do something when played. The first card turned over is never one of these. */
export const isSpecial = (c: Card): boolean => c.n === 1 || c.n === 2 || c.n === 5 || c.n === 8 || c.n === 14 || c.shape === 'whot';
/** Cards you cannot go out on: Hold on, Pick two, Pick three, Suspension, General market and Whot. Played as the last card, one is allowed but does not win: the player picks one more from the market. */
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
  /** Cards picked from the market because the card played was the player's last and a special card (so it did not go out). */
  extra?: number;
}

/** How a knockout round ended. */
export interface RoundEnd {
  round: number;
  /** The seat that went out, or held the lowest hand when the market closed. Safe from knockout. */
  winner: number;
  /** The seat knocked out: the highest hand. */
  eliminated: number;
  /** The total each seat held when the round ended (0 for seats that were not playing). */
  totals: number[];
  /** The market closed, so the lowest hand won. */
  closed: boolean;
}

export interface Whot {
  players: number;
  hands: Card[][];
  /** Draw pile: cards are taken from the end. */
  market: Card[];
  /** Times the market has been refilled so far (see `REFILLS_MAX`). Absent: none. */
  refills?: number;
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
  /** The seats that resigned, in the order they left. */
  quit?: number[];
  /** Finish order: the seats that played their last card, first to last. */
  placed?: number[];
  /** Finish order: players in a row who could not pick a card from an empty market. When everyone left is stuck, the player on turn puts a card down (`breakStall`). */
  stall?: number;
  /** Knockout: the seats knocked out, first to last (the first is knocked out in round 1, and so on). */
  knocked?: number[];
  /** Knockout: the round being played, from 1. */
  round?: number;
  /** Knockout: the seat that began the round. The next round begins on the next seat still in. */
  starter?: number;
  /** Knockout: how the round that just ended went. While `winner` is still null the next round has not been dealt (`nextRound`). */
  roundEnd?: RoundEnd | null;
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
  for (let r = 0; r < dealSize(players); r++) for (let p = 0; p < players; p++) hands[p]!.push(market.pop()!);
  // Turn over a plain card to start: specials go back under the market.
  let top = market.pop()!;
  while (isSpecial(top)) { market.unshift(top); top = market.pop()!; }
  // With two players there is nobody to place or knock out: the game is classic.
  const clean = cleanRules(rules);
  if (players < ELIMINATION_MIN_PLAYERS) delete clean.mode;
  return { players, hands, market, pile: [top], turn: 0, want: null, pick: 0, pickN: null, winner: null, rules: clean, out: Array.from({ length: players }, () => false), ...(clean.mode === 'knockout' ? { round: 1, starter: 0 } : {}), seed: s, last: null };
}

export const clone = (g: Whot): Whot => ({ ...g, hands: g.hands.map((h) => [...h]), market: [...g.market], pile: [...g.pile], ...(g.out ? { out: [...g.out] } : {}) });

export const topCard = (g: Whot): Card => g.pile[g.pile.length - 1]!;

/** What decides whether a card can be played: the same in the full game and in one player's view of it. */
interface Table { /** Cards the player holds, including this one. */ size: number; winner: number | null; /** A knockout round has ended and the next is not dealt. */ between?: boolean; pick: number; pickN: number | null; want: Shape | null; top: Card; rules?: WhotRules }

const fits = (t: Table, c: Card): boolean => {
  if (t.winner !== null || t.between) return false;
  // Owing cards: a 2 passes Pick two on (unless the rules take that away). Pick three is never passed on: only the "defend three" rule lets a 5 answer it. Whot never does.
  if (t.pick > 0) {
    const r = cleanRules(t.rules);
    return c.shape !== 'whot' && c.n === t.pickN && (t.pickN === 2 ? r.passOn : r.defend3);
  }
  if (c.shape === 'whot') return true;
  if (t.want) return c.shape === t.want;
  return c.shape === t.top.shape || c.n === t.top.n;
};

/** Can the player on turn play this card now? */
export const canPlay = (g: Whot, c: Card): boolean => fits({ size: g.hands[g.turn]!.length, winner: g.winner, between: !!g.roundEnd, pick: g.pick, pickN: g.pickN, want: g.want, top: topCard(g), rules: g.rules }, c);

export const playable = (g: Whot): Card[] => g.hands[g.turn]!.filter((c) => canPlay(g, c));

/** What a hand is worth when the market closes or a round ends: the numbers added up, stars counting double (Whot counts 20). */
export const cardValue = (c: Card): number => (c.shape === 'star' ? c.n * 2 : c.n);
export const score = (hand: readonly Card[]): number => hand.reduce((s, c) => s + cardValue(c), 0);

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

/** Times the market is refilled in a game (or a Knockout round), so that a game cannot go on for ever. After that it closes. */
export const REFILLS_MAX = 2;
/** Finish order always refills (no cap, whatever `replenish` says), so the game runs until all but one player have gone out. */
const mayRefill = (g: Whot): boolean => modeOf(g.rules) === 'finish' || (cleanRules(g.rules).replenish === true && (g.refills ?? 0) < REFILLS_MAX);

/** With `replenish` on and the market empty: shuffle the played cards, all but the top one, back into it (up to `REFILLS_MAX` times). */
function refill(g: Whot): void {
  if (g.market.length > 0 || g.pile.length < 2 || !mayRefill(g)) return;
  g.refills = (g.refills ?? 0) + 1;
  const top = g.pile.pop()!;
  const [cards, seed] = shuffle(g.pile, g.seed);
  g.market = cards; g.pile = [top]; g.seed = seed;
}

/**
 * Finish order only: once the market has been refilled `REFILLS_MAX` times, the attack cards (Pick two, Pick three, General market) stop
 * making anyone pick, so hands can only shrink and the game is sure to end with all but one player out. Refilling never stops.
 */
export const attacksOff = (g: Whot): boolean => modeOf(g.rules) === 'finish' && (g.refills ?? 0) >= REFILLS_MAX;

/** Cards that can still be picked: what is in the market, plus (when it may refill) the played cards below the top one. */
const supply = (g: Whot): number => g.market.length + (mayRefill(g) ? Math.max(0, g.pile.length - 1) : 0);

/**
 * The market is closed: the lowest hand wins. Classic: the game ends. Knockout: the round ends (the highest hand is knocked out).
 * Finish order: the game ends only when nobody left can play (see `draw`); whoever went out already keeps their place and the rest are
 * placed by the total they hold.
 */
function close(g: Whot, seat: number): Whot {
  g.pick = 0; g.pickN = null; g.last = { seat, kind: 'draw', n: 0 };
  const lowest = blockedWinner(g);
  const mode = modeOf(g.rules);
  if (mode === 'knockout') return endRound(g, lowest, true);
  g.winner = mode === 'finish' && g.placed?.length ? g.placed[0]! : lowest;
  return g;
}

/** A player played their last card: the game, the round or the player's place is settled. */
function goOut(x: Whot, seat: number): Whot {
  x.pick = 0; x.pickN = null;
  const mode = modeOf(x.rules);
  if (mode === 'knockout') return endRound(x, seat, false);
  if (mode === 'finish') {
    x.placed = [...(x.placed ?? []), seat];
    if (active(x).length <= 1) { x.winner = x.placed[0]!; return x; }
    x.turn = next(x);
    return x;
  }
  x.winner = seat;
  return x;
}

/** Knockout: the round is over. The highest hand is knocked out (a tie: the one with more cards, then a draw from the seed). */
function endRound(x: Whot, roundWinner: number, closed: boolean): Whot {
  const totals = x.hands.map((h) => score(h));
  const others = active(x).filter((p) => p !== roundWinner);
  const worst = Math.max(...others.map((p) => totals[p]!));
  let tied = others.filter((p) => totals[p] === worst);
  if (tied.length > 1) { const most = Math.max(...tied.map((p) => x.hands[p]!.length)); tied = tied.filter((p) => x.hands[p]!.length === most); }
  let eliminated = tied[0]!;
  if (tied.length > 1) { const [v, s] = nextRandom(x.seed); x.seed = s; eliminated = tied[Math.floor(v * tied.length)]!; }
  x.knocked = [...(x.knocked ?? []), eliminated];
  x.roundEnd = { round: x.round ?? 1, winner: roundWinner, eliminated, totals, closed };
  if (active(x).length === 1) x.winner = roundWinner; // the champion
  return x;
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

/** The market has nothing left: a random card from the played ones under the top card goes to the seat. Returns how many were taken. */
function takeRandom(g: Whot, seat: number): number {
  if (g.pile.length < 2) return 0;
  const [v, s] = nextRandom(g.seed); g.seed = s;
  const i = Math.floor(v * (g.pile.length - 1));
  g.hands[seat]!.push(g.pile.splice(i, 1)[0]!);
  return 1;
}

/** The seat resigned. */
const isOut = (g: Whot, p: number): boolean => g.out?.[p] === true;
/** The seat is no longer playing: it resigned, went out (Finish order) or was knocked out (Knockout). */
const isGone = (g: Whot, p: number): boolean => isOut(g, p) || g.placed?.includes(p) === true || g.knocked?.includes(p) === true;
/** The seat `by` steps on from the one on turn, skipping seats that are no longer playing. */
function next(g: Whot, by = 1): number {
  let t = g.turn;
  for (let i = 0; i < by; i++) { do { t = (t + 1) % g.players; } while (isGone(g, t) && t !== g.turn); }
  return t;
}
/** Seats still playing. */
export const active = (g: Whot): number[] => Array.from({ length: g.players }, (_, p) => p).filter((p) => !isGone(g, p));

/** A fixed pick between seats that are tied: it comes from the game's seed, so it is the same every time it is asked and no seat is favoured. */
const tieDraw = (g: Whot, p: number): number => {
  let t = Math.imul((g.seed | 0) ^ Math.imul(p + 1, 0x9e3779b1), 0x85ebca6b);
  t ^= t >>> 13; t = Math.imul(t, 0xc2b2ae35); t ^= t >>> 16;
  return t >>> 0;
};

/** Better hand first: the lower total, a tie to the player with fewer cards, then the seeded pick. The same order for the winner and the standings. */
const betterHand = (g: Whot) => (a: number, b: number): number =>
  score(g.hands[a] ?? []) - score(g.hands[b] ?? []) || (g.hands[a]?.length ?? 0) - (g.hands[b]?.length ?? 0) || tieDraw(g, a) - tieDraw(g, b) || a - b;

/** The player with the lowest hand wins when the market closes (ties: fewer cards, then the seeded pick). */
function blockedWinner(g: Whot): number {
  return [...active(g)].sort(betterHand(g))[0]!;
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
  delete x.stall;
  x.last = { seat, kind: 'play', card };

  // A special card may be the last card played, but it does not win: the player picks one more from the market and plays on.
  // (If there is nothing left to pick, the player goes out.)
  let extra = 0;
  if (x.hands[seat]!.length === 0 && noOut(card)) { extra = take(x, seat, 1) || takeRandom(x, seat); if (extra > 0) x.last.extra = extra; }

  if (card.shape === 'whot') {
    x.want = want && SHAPES.includes(want) ? want : bestShape(x.hands[seat]!);
    x.last.shape = x.want;
  }
  if (x.hands[seat]!.length === 0) return goOut(x, seat);

  if (card.shape === 'whot') { x.pick = 0; x.pickN = null; x.turn = next(x); return x; }
  if (card.n === 1) { return x; } // hold on: the same player plays again
  if (card.n === 8) { x.turn = next(x, 2); return x; } // suspension: the next player misses a turn
  if (card.n === 14 && attacksOff(x)) { x.turn = next(x); return x; } // plain card once the attacks are off
  if (card.n === 14) {
    // General market: everyone else picks one card, then the player plays again. Too few cards left: the market closes.
    if (supply(x) < active(x).length - 1 && modeOf(x.rules) !== 'finish') return close(x, seat);
    for (let p = 0; p < x.players; p++) if (p !== seat && !isGone(x, p)) take(x, p, 1);
    x.last = { seat, kind: 'market', card, ...(extra ? { extra } : {}) };
    return x;
  }
  // Pick three defended: the 5 cancels what was owed, and play moves on with nothing to pick.
  if (card.n === 5 && g.pick > 0 && cleanRules(x.rules).defend3) { x.pick = 0; x.pickN = null; x.last = { seat, kind: 'defend', card, ...(extra ? { extra } : {}) }; x.turn = next(x); return x; }
  if (isPick(card) && !attacksOff(x)) { x.pick += card.n === 2 ? 2 : 3; x.pickN = card.n; x.turn = next(x); return x; }
  x.turn = next(x);
  return x;
}

/**
 * Finish order, deadlock: every player still in has had to pass because the market is empty and no played card is left to refill it.
 * The player on turn puts their heaviest card down as the new top (a plain card if they have one), which clears any shape asked for and
 * gives the market cards to refill from. Going out this way is allowed: it is the only way to be sure the game can finish.
 */
function breakStall(x: Whot, seat: number): Whot {
  const hand = x.hands[seat]!;
  const plain = hand.filter((c) => !noOut(c));
  const pool = plain.length > 0 ? plain : hand;
  const card = pool.reduce((best, c) => (cardValue(c) > cardValue(best) || (cardValue(c) === cardValue(best) && c.id < best.id) ? c : best));
  x.hands[seat] = hand.filter((c) => c.id !== card.id);
  x.pile.push(card);
  x.want = null; x.pick = 0; x.pickN = null; x.stall = 0;
  x.last = { seat, kind: 'play', card };
  if (x.hands[seat]!.length === 0) return goOut(x, seat);
  x.turn = next(x);
  return x;
}

/** Pick from the market: the whole pick owed, or one card when nothing is owed. Ends the turn. An empty market closes the game. */
export function draw(g: Whot): Whot {
  if (g.winner !== null) throw new Error('game over');
  if (g.roundEnd) throw new Error('round over');
  const x = clone(g);
  const seat = x.turn;
  const owed = x.pick > 0;
  // Not enough cards left to pick, even after the refills allowed: the market closes.
  if (supply(x) < (owed ? x.pick : 1)) {
    if (modeOf(x.rules) !== 'finish') return close(x, seat);
    // Finish order never closes the market: the market is refilled from the played cards, so this only happens when almost every card is
    // in a hand. The player takes what is there, or passes, and the others play on. If everyone still in has had to pass, nobody can
    // move, so the player on turn must put a card down to start the play again (`breakStall`). The game ends only when all but one have gone out.
    const got = take(x, seat, owed ? x.pick : 1);
    x.last = { seat, kind: owed ? 'penalty' : 'draw', n: got };
    x.pick = 0; x.pickN = null;
    x.stall = got > 0 ? 0 : (x.stall ?? 0) + 1;
    if (x.stall >= active(x).length) return breakStall(x, seat);
    x.turn = next(x);
    return x;
  }
  const got = take(x, seat, owed ? x.pick : 1);
  x.last = { seat, kind: owed ? 'penalty' : 'draw', n: got };
  x.pick = 0; x.pickN = null;
  x.turn = next(x);
  return x;
}

/**
 * Knockout: deal the next round to the players still in. The round's first player is the next seat after the one who began the
 * last round. Does nothing unless a round has just ended and the game is not over.
 */
export function nextRound(g: Whot): Whot {
  if (g.winner !== null || !g.roundEnd) return g;
  const x = clone(g);
  const [market, s] = shuffle(buildDeck(), x.seed);
  const hands: Card[][] = Array.from({ length: x.players }, () => []);
  const seats = active(x);
  for (let r = 0; r < dealSize(x.players); r++) for (const p of seats) hands[p]!.push(market.pop()!);
  let top = market.pop()!;
  while (isSpecial(top)) { market.unshift(top); top = market.pop()!; }
  let starter = x.starter ?? 0;
  do { starter = (starter + 1) % x.players; } while (isGone(x, starter));
  return { ...x, hands, market, pile: [top], turn: starter, starter, want: null, pick: 0, pickN: null, roundEnd: null, round: (x.round ?? 1) + 1, refills: 0, seed: s, last: null };
}

/**
 * A player leaves the game: their cards go back under the market, they are skipped, and the last one left wins.
 * A player who has already gone out or been knocked out has nothing to leave.
 */
export function resign(g: Whot, seat: number): Whot {
  if (g.winner !== null || !Number.isInteger(seat) || seat < 0 || seat >= g.players || isGone(g, seat)) return g;
  const x = clone(g);
  x.out = x.out ?? Array.from({ length: x.players }, () => false);
  x.out[seat] = true;
  x.quit = [...(x.quit ?? []), seat];
  x.market.unshift(...x.hands[seat]!);
  x.hands[seat] = [];
  x.last = { seat, kind: 'resign' };
  const left = active(x);
  if (left.length === 1) { x.winner = modeOf(x.rules) === 'finish' ? (x.placed?.[0] ?? left[0]!) : left[0]!; x.pick = 0; x.pickN = null; return x; }
  if (x.turn === seat) { x.pick = 0; x.pickN = null; x.turn = next(x); }
  return x;
}

/**
 * The places, from first to last. Meaningful once the game is over.
 * Classic: the winner, then the rest by the total they hold (fewest first; a tie goes to the player with fewer cards, then to a pick seeded by the game, as when the market closes). Finish order: in the order they went out, then
 * the rest by the total they hold. Knockout: the champion, then the last player knocked out, back to the first.
 * Players who resigned come after everyone else, the first to leave last of all.
 */
export function standings(g: Whot): number[] {
  const mode = modeOf(g.rules);
  const all = Array.from({ length: g.players }, (_, p) => p);
  const quit = g.quit ?? all.filter((p) => isOut(g, p));
  const left = new Set(quit);
  const byHand = betterHand(g);
  const head = mode === 'finish' ? (g.placed ?? []) : mode === 'knockout' ? (g.winner !== null ? [g.winner, ...[...(g.knocked ?? [])].reverse()] : []) : (g.winner !== null ? [g.winner] : []);
  const order: number[] = [];
  for (const p of head) if (!left.has(p) && !order.includes(p)) order.push(p);
  order.push(...all.filter((p) => !left.has(p) && !order.includes(p)).sort(byHand));
  return [...order, ...[...quit].reverse()];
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
  /** Seats that resigned. */
  out: boolean[];
  last: LastEvent | null;
  /** Every hand, once the game is over or a knockout round has ended. */
  hands: Card[][] | null;
  /** Finish order: the seats that have gone out, first to last. Absent from older servers. */
  placed?: number[];
  /** Knockout: the seats knocked out, first to last. Absent from older servers. */
  knocked?: number[];
  /** Knockout: the round being played. */
  round?: number;
  /** Knockout: how the round that just ended went (also kept when the game is over). */
  roundEnd?: RoundEnd | null;
  /** The places from first to last, once the game is over. */
  standings?: number[] | null;
}

export function viewFor(g: Whot, seat: number): WhotView {
  return {
    players: g.players, seat, hand: seat >= 0 && seat < g.players ? [...g.hands[seat]!] : [], counts: g.hands.map((h) => h.length),
    marketN: g.market.length, pileN: g.pile.length, top: topCard(g), turn: g.turn, want: g.want, pick: g.pick, pickN: g.pickN, winner: g.winner, rules: cleanRules(g.rules),
    out: Array.from({ length: g.players }, (_, p) => isOut(g, p)), last: g.last, hands: g.winner !== null || g.roundEnd ? g.hands.map((h) => [...h]) : null,
    placed: [...(g.placed ?? [])], knocked: [...(g.knocked ?? [])], round: g.round ?? 1, roundEnd: g.roundEnd ?? null,
    standings: g.winner !== null ? standings(g) : null,
  };
}

/** Can this card be played on the table the view shows? (Only the player on turn may, and the room checks that.) */
export const canPlayView = (v: WhotView, c: Card): boolean => fits({ ...v, size: v.hand.length, between: !!v.roundEnd }, c);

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
