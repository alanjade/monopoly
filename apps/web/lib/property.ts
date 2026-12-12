import { BOARD, HOUSE_COST, MAX_HOUSES, groupMembers, mortgageValue, rentFor } from '@lagos/engine';
import type { GameState, Square } from '@lagos/engine';
import { GROUP_COLOR, naira } from './geo';
import { ownedBy } from './trade';
import { makeT } from './i18n';
import type { Key, T } from './i18n';

export const GROUP_NAME: Record<string, string> = {
  brown: 'brown', lblue: 'light blue', pink: 'pink', orange: 'orange', red: 'red', yellow: 'yellow', green: 'green', blue: 'blue',
};

/** A colour group's name in the chosen language ("pink", "light blue"). */
export const groupName = (group: string, t: T = makeT('en')): string => t(`group.${group}` as Key);

export const squareColor = (sq: Square): string => (sq.group ? GROUP_COLOR[sq.group]! : sq.kind === 'station' ? '#14201A' : '#F2C230');

/** Title text on a deed's colour band: light on the dark colours, so it stays readable. */
export const bandInk = (sq: Square): string => (sq.kind === 'station' || sq.group === 'blue' || sq.group === 'brown' ? '#fff' : '#14201A');

export const hasFullSet = (state: GameState, seat: number, group: string): boolean =>
  groupMembers(group).every((i) => state.holdings[i]?.owner === seat);

export const levelText = (houses: number, t: T = makeT('en')): string =>
  houses === MAX_HOUSES ? t('level.hotel') : houses === 0 ? t('level.none') : houses === 1 ? t('level.one') : t('level.many', { n: houses });

/** The line under a property's name in the lists. */
export function holdingSummary(state: GameState, i: number, t: T = makeT('en')): string {
  const sq = BOARD[i]!; const h = state.holdings[i]!;
  if (h.mortgaged) return t('sum.mortgaged');
  if (sq.kind === 'utility') {
    const both = BOARD.filter((b) => b.kind === 'utility').every((b) => state.holdings[b.i]?.owner === h.owner && !state.holdings[b.i]!.mortgaged);
    return t('sum.rentDice', { mult: both ? 10 : 4 });
  }
  const rent = t('buy.rentLine', { amount: naira(rentFor(state, i, 0)) });
  if (sq.kind === 'station') return rent;
  const full = hasFullSet(state, h.owner, sq.group!);
  return `${rent} · ${h.houses === 0 && full ? t('sum.fullSet') : levelText(h.houses, t)}`;
}

/** Cash, plus what the player's land and buildings cost, less what is still owed on mortgages. */
export function netWorth(state: GameState, seat: number): number {
  return ownedBy(state, seat).reduce((total, i) => {
    const sq = BOARD[i]!; const h = state.holdings[i]!;
    return total + sq.price! - (h.mortgaged ? mortgageValue(sq.price!) : 0) + (h.houses ? h.houses * HOUSE_COST[sq.group!]! : 0);
  }, state.players[seat]!.cash);
}
