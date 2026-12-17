import type { Key, T } from './i18n';

const ROOM: Partial<Record<string, Key>> = {
  not_your_turn: 'err.notYourTurn', not_host: 'err.notHost', need_players: 'err.needPlayers', unknown_member: 'err.notInRoom', limit: 'err.limit',
};

/**
 * The player's-language text for an error the rooms server sent. The server's own English message is never shown:
 * it can only say what the code says, and a code we do not know gets a plain "something went wrong".
 * `started` is used by the server for both "already started" and "not started yet", so what the phone knows decides.
 */
export function roomErrorText(t: T, code: string, o: { waiting?: string; gameRunning?: boolean } = {}): string {
  if (code === 'started') return t(o.gameRunning ? 'err.started' : 'err.noGame');
  if (code === 'not_ready') return t('err.notReady', { name: o.waiting ?? '' });
  const key = ROOM[code];
  return key ? t(key) : t('err.generic');
}
