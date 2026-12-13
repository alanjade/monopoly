import type { Action, GameState } from './types';
import type { GameOptions } from './engine';
import type { LobbyErrorCode, PublicLobby } from './lobby';
import type { ChatMsg } from './chat';
import type { LimitInfo } from './gate';

/** Messages a browser sends to a room. */
export type ClientMsg =
  | { t: 'hello'; name: string; color?: string; token?: string; create?: boolean; /** With create: list the room in the public room list. */ public?: boolean; /** Data saver: send me only the newest log lines with each state (see `slimState`). */ saver?: boolean; /** The player's sign-in token (Supabase access token), so the room can count their finished games. Guests send none. */ auth?: string }
  | { t: 'ready'; ready: boolean }
  | { t: 'start'; options?: Pick<GameOptions, 'startCash' | 'jackpot' | 'auctionOnDecline' | 'buildEvenly' | 'turnSeconds'> }
  | { t: 'act'; action: Action }
  /** Leave the game for good, on or off your turn. Your streets go back to the bank. */
  | { t: 'resign' }
  /** Say one of the quick replies (index into QUICK_CHATS) to the table. */
  | { t: 'chat'; q: number }
  /** Take your seat back from a bot that took over after missed turns. */
  | { t: 'back' }
  /** Host only: let a bot play an offline player's seat now. */
  | { t: 'bot'; id: number };

/** Who sits where once the game has started: index in this list is the engine seat. */
export interface RoomSeat { id: number; name: string; color: string; connected: boolean; bot: boolean; /** ms of seat hold left when offline, else null */ holdLeft: number | null }

/** Messages a room sends to browsers. */
export type ServerMsg =
  | { t: 'welcome'; id: number; token: string }
  | { t: 'lobby'; lobby: PublicLobby }
  /** With `logFrom` (Data saver) `state.log` holds only the newest lines; that many came before. */
  | { t: 'state'; state: GameState; seats: RoomSeat[]; hostId: number | null; logFrom?: number }
  | { t: 'host'; id: number; name: string }
  | { t: 'chat'; msg: ChatMsg }
  /** The recent messages, sent to a player who has just joined or rejoined a game. */
  | { t: 'chats'; list: ChatMsg[] }
  /** `limit` comes with code `limit`: the player has used the day's free online games. */
  | { t: 'error'; code: LobbyErrorCode | 'bad_request' | 'not_your_turn' | 'no_game' | 'not_found' | 'limit'; message: string; limit?: LimitInfo };
