import type { GameKind } from './online';

/** The start screen of a game: where Back leads from that game's online screens. */
export const gameHome = (game: GameKind): string => (game === 'monopoly' ? '/tycoon' : `/${game}`);

/** The online screen with that game already picked. */
export const onlineHome = (game: GameKind): string => (game === 'monopoly' ? '/online' : `/online#${game}`);
