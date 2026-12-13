import { BOARD, groupMembers, mortgageValue } from '@lagos/engine';
import type { GameState, Trade, TradeSide } from '@lagos/engine';
import { naira } from './geo';

export function describeSide(s: TradeSide): string {
  const parts: string[] = [];
  if (s.cash) parts.push(naira(s.cash));
  for (const sq of s.squares) parts.push(BOARD[sq]!.name);
  if (s.jailCards) parts.push(`${s.jailCards} Get out of jail card${s.jailCards > 1 ? 's' : ''}`);
  return parts.join(', ') || 'nothing';
}

/** The engine refuses to trade a colour set that has houses on it. */
export function hasHouses(state: GameState, sq: number): boolean {
  const g = BOARD[sq]!.group;
  return !!g && groupMembers(g).some((i) => (state.holdings[i]?.houses ?? 0) > 0);
}

/** Board highlights for an offer, seen by the player who gives `give` and gets `get`. */
export const tradeMarks = (give: number[], get: number[]): Record<number, 'give' | 'get'> =>
  Object.fromEntries([...give.map((i) => [i, 'give'] as const), ...get.map((i) => [i, 'get'] as const)]);

export const ownedBy = (state: GameState, seat: number): number[] =>
  BOARD.filter((s) => state.holdings[s.i]?.owner === seat).map((s) => s.i);

export const tradePartners = (state: GameState, seat: number): number[] =>
  state.players.map((_, i) => i).filter((i) => i !== seat && !state.players[i]!.bankrupt);

export const emptySide = (): TradeSide => ({ cash: 0, squares: [], jailCards: 0 });

/** What a Get out of jail free card counts for when two sides are weighed (the bots use the same figure). */
export const JAIL_CARD_VALUE = 50;

/** Face value of one side: cash, street prices (half for a mortgaged street) and jail cards. A guide for the eye, not a rule. */
export function sideValue(state: GameState, side: TradeSide): number {
  const squares = side.squares.reduce((sum, i) => {
    const price = BOARD[i]!.price ?? 0;
    return sum + (state.holdings[i]?.mortgaged ? mortgageValue(price) : price);
  }, 0);
  return side.cash + side.jailCards * JAIL_CARD_VALUE + squares;
}

/** What `seat` gives in this trade. */
export const givenBy = (trade: { from: number; to: number; give: TradeSide; get: TradeSide }, seat: number): TradeSide =>
  seat === trade.from ? trade.give : trade.get;

/**
 * What the trade does to `seat`'s colour sets: sets that `incoming` would complete for them, and sets they own in
 * full that `outgoing` would break up. Group names, as on the board.
 */
export function setEffects(state: GameState, seat: number, outgoing: number[], incoming: number[]): { completes: string[]; breaks: string[] } {
  const groups = (sqs: number[]) => [...new Set(sqs.map((i) => BOARD[i]!.group).filter((g): g is string => !!g))];
  const owns = (i: number) => state.holdings[i]?.owner === seat && !outgoing.includes(i);
  const completes = groups(incoming).filter((g) => groupMembers(g).every((i) => owns(i) || incoming.includes(i)));
  const breaks = groups(outgoing).filter((g) => groupMembers(g).every((i) => state.holdings[i]?.owner === seat));
  return { completes, breaks };
}

export interface SideChange { cash: number; jailCards: number; added: number[]; removed: number[] }

/** How `next` differs from `prev` (the same player's side of an earlier offer). */
export function diffSide(prev: TradeSide, next: TradeSide): SideChange {
  return {
    cash: next.cash - prev.cash,
    jailCards: next.jailCards - prev.jailCards,
    added: next.squares.filter((i) => !prev.squares.includes(i)),
    removed: prev.squares.filter((i) => !next.squares.includes(i)),
  };
}
export const changed = (c: SideChange): boolean => c.cash !== 0 || c.jailCards !== 0 || c.added.length > 0 || c.removed.length > 0;

/** The offer that came just before this one in the same negotiation, if any. */
export const previousOffer = (trade: Trade) => trade.history?.[trade.history.length - 1] ?? null;

/** A counter-offer starts from the offer on the table, written from the point of view of the player answering it. */
export const counterDraft = (t: Trade): Trade => ({ ...t, from: t.to, to: t.from, give: t.get, get: t.give });

/** Balance in naira from `seat`'s side: positive means they get more face value than they give. */
export const balanceFor = (state: GameState, give: TradeSide, get: TradeSide): number => sideValue(state, get) - sideValue(state, give);
