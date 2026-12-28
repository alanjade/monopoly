import type { Action, GameState } from './types';
import type { Ayo } from './ayo';
import type { Mode as TicTacToeMode, TicTacToe } from './tictactoe';
import type { Snakes } from './snakes';
import type { Ludo } from './ludo';
import type { Draughts, Mode } from './draughts';
import type { Shape, WhotRules, WhotView } from './whot';
import type { DraughtsRules } from './lobby';
import type { GameOptions } from './engine';
import type { LobbyErrorCode, LobbySetup, PublicLobby } from './lobby';
import type { ChatMsg } from './chat';
import type { LimitInfo } from './gate';

/** Messages a browser sends to a room. */
export type ClientMsg =
  | { t: 'hello'; name: string; color?: string; token?: string; create?: boolean; /** With create: which game the room plays (default Monopoly). */ game?: 'monopoly' | 'ludo' | 'draughts' | 'whot' | 'ayo' | 'snakes' | 'tictactoe'; /** With create: list the room in the public room list. */ public?: boolean; /** Data saver: send me only the newest log lines with each state (see `slimState`). */ saver?: boolean; /** The player's sign-in token (Supabase access token), so the room can count their finished games. Guests send none. */ auth?: string }
  | { t: 'ready'; ready: boolean }
  /** Host only, Whot! rooms: set the house rules before the game starts; everyone in the lobby sees them. */
  | { t: 'wrules'; rules: WhotRules }
  /** Host only, Draughts rooms: pick the mode before the start. */
  | { t: 'dmode'; mode: Mode }
  | { t: 'xmode'; mode: TicTacToeMode }
  | { t: 'xmove'; cell: number }
  /** Host only, Draughts rooms: switch the local rules (classic mode) before the start. */
  | { t: 'drules'; rules: DraughtsRules }
  /** Host only, Monopoly and Ludo: set the game settings before the start; everyone in the lobby sees them. */
  | { t: 'setup'; setup: LobbySetup }
  | { t: 'start'; /** Ludo: how the game is played (default Naija). */ mode?: 'naija' | 'flex' | 'fasttrack'; /** Whot!: the house rules (default: the classic game). */ whot?: WhotRules; options?: Pick<GameOptions, 'startCash' | 'jackpot' | 'auctionOnDecline' | 'buildEvenly' | 'turnSeconds'> }
  | { t: 'act'; action: Action }
  /** Ludo: roll the die on your turn. */
  | { t: 'lroll' }
  /** Ludo: use one die on one piece of the colour `seat`. */
  | { t: 'lmove'; seat: number; piece: number; die: number }
  /** Ludo (Naija): move one piece by both dice at once. */
  | { t: 'lsum'; seat: number; piece: number }
  /** Draughts: take one step (a slide, or one jump of a capture) with the piece on `from`. */
  | { t: 'dmove'; from: number; to: number }
  /** Snakes and Ladders: roll the die on your turn (the room rolls it, so nobody can pick a number). */
  | { t: 'sroll' }
  /** Ayò: sow the house `pit` (0 to 11) on your turn. */
  | { t: 'amove'; pit: number }
  /** Whot!: play a card on your turn. A Whot card says which shape comes next in `want`. */
  | { t: 'wplay'; card: number; want?: Shape }
  /** Whot!: pick from the market (the whole pick owed, or one card). Ends your turn. */
  | { t: 'wdraw' }
  /** Draughts, Whot! and Ayò: ask to play again with the same table. It starts once everyone at the table has asked. */
  | { t: 'rematch' }
  /** Leave the game for good, on or off your turn. Your streets go back to the bank. */
  | { t: 'resign' }
  /** Leave the lobby before the game starts, giving up the place at once. */
  | { t: 'leave' }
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
  /** Ludo rooms send this instead of `state`. */
  /** Names the game now on the table; a rematch gets a new one. */
  | { t: 'gid'; id: string }
  | { t: 'lstate'; g: Ludo; seats: RoomSeat[]; hostId: number | null; /** Ids of the players who have asked for a rematch of a finished game. */ rematch?: number[] }
  /** Draughts rooms send this instead of `state`. `seats[0]` plays side 0 (Green, moves first), `seats[1]` side 1. */
  | { t: 'dstate'; g: Draughts; seats: RoomSeat[]; hostId: number | null; /** Ids of the players who have asked for a rematch of a finished game. */ rematch?: number[] }
  /** Snakes and Ladders rooms send this instead of `state`. `seats[i]` plays counter `i`. */
  | { t: 'sstate'; g: Snakes; seats: RoomSeat[]; hostId: number | null; /** Ids of the players who have asked for a rematch of a finished game. */ rematch?: number[] }
  /** Ayò rooms send this instead of `state`. `seats[0]` plays side 0 (moves first), `seats[1]` side 1. */
  | { t: 'xstate'; g: TicTacToe; seats: RoomSeat[]; hostId: number | null; /** Ids of the players who have asked for a rematch of a finished game. */ rematch?: number[] }
  | { t: 'astate'; g: Ayo; seats: RoomSeat[]; hostId: number | null; /** Ids of the players who have asked for a rematch of a finished game. */ rematch?: number[] }
  /** Whot! rooms send this: the game as this player may see it (their own cards, counts for the rest), never the full game. */
  | { t: 'wstate'; v: WhotView; seats: RoomSeat[]; hostId: number | null; /** Ids of the players who have asked for a rematch of a finished game. */ rematch?: number[] }
  | { t: 'host'; id: number; name: string }
  | { t: 'chat'; msg: ChatMsg }
  /** The recent messages, sent to a player who has just joined or rejoined a game. */
  | { t: 'chats'; list: ChatMsg[] }
  /** `limit` comes with code `limit`: the player has used the day's free online games. */
  /** Sent to a signed-in player right after their finished game was counted, when that was the last free one today. The game on their screen is not interrupted. */
  | { t: 'limit'; limit: LimitInfo }
  | { t: 'error'; code: LobbyErrorCode | 'bad_request' | 'not_your_turn' | 'no_game' | 'not_found' | 'limit' | 'sign_in'; message: string; limit?: LimitInfo; /** With `limit`: the room's game, which a player who joined by code alone does not know. */ game?: 'monopoly' | 'ludo' | 'draughts' | 'whot' | 'ayo' | 'snakes' | 'tictactoe' };
