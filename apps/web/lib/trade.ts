import { BOARD, groupMembers } from '@lagos/engine';
import type { GameState, TradeSide } from '@lagos/engine';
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
