import type { GameKind } from './online';

/** The start screen of a game: where Back leads from that game's online screens. */
export const gameHome = (game: GameKind): string => (game === 'monopoly' ? '/tycoon' : `/${game}`);

/** The online screen with that game already picked. */
export const onlineHome = (game: GameKind): string => (game === 'monopoly' ? '/online' : `/online#${game}`);

/** The join screen, remembering the game and, when it isn't the online screen, where the visit came from. */
export const joinPath = (game: GameKind | null, from?: 'home' | 'host'): string => `/join?${[game && `game=${game}`, from && `from=${from}`].filter(Boolean).join('&')}`;

/** Where Back on the join screen leads. A scanned QR code carries neither, so it goes to the online screen. */
export function joinBack(game: GameKind | null, from?: string | null): string {
  if (from === 'home') return gameHome(game ?? 'monopoly');
  if (from === 'host') return game && game !== 'monopoly' ? `/host?game=${game}` : '/host';
  return onlineHome(game ?? 'monopoly');
}
